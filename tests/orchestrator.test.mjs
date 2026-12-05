/**
 * aps-swarm orchestrator (v1.5.0): brief extraction, vision canary, npm cmd-shim unwrapping, Mode D pipeline and
 * doctor driven end-to-end through a fake host CLI (all three output flavors, no model calls).
 */
import { after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { PLUGIN_DIR, REPO_ROOT, isolatedHookEnv, makeTmpDir, rmrf, writeRel } from './helpers/swarm-fixtures.mjs';
import { extractBriefTemplate, fillBrief, headlessProtocol } from '../orchestrator/lib/briefs.mjs';
import { randomCode, readDigitsPng, renderDigitsPng } from '../orchestrator/lib/canary.mjs';
import { parseCmdShim } from '../orchestrator/lib/proc.mjs';

const APS_SWARM = path.join(REPO_ROOT, 'orchestrator', 'aps-swarm.mjs');
const FAKE = path.join(REPO_ROOT, 'tests', 'helpers', 'fake-worker.mjs');
const roots = [];

after(() => {
  for (const r of roots) rmrf(r);
});

const BIB = `@inproceedings{vaswani2017attention,
  title = {Attention Is All You Need},
  author = {Vaswani, Ashish and Shazeer, Noam},
  booktitle = {Advances in Neural Information Processing Systems},
  year = {2017}
}

@article{he2016resnet,
  title = {Deep Residual Learning for Image Recognition},
  author = {He, Kaiming and others},
  journal = {arXiv preprint arXiv:1512.03385},
  year = {2015}
}
`;
const TEX = '\\documentclass{article}\n\\begin{document}\nAttention \\cite{vaswani2017attention}. Residuals \\cite{he2016resnet}.\n\\end{document}\n';

function sandbox(extraEnv = {}) {
  const root = makeTmpDir('aps-orch-');
  roots.push(root);
  const ws = path.join(root, 'ws');
  writeRel(ws, 'refs/references.bib', BIB);
  writeRel(ws, 'paper/main.tex', TEX);
  fs.mkdirSync(path.join(ws, 'inputs'), { recursive: true });
  const home = path.join(root, 'home');
  fs.mkdirSync(home, { recursive: true });
  const env = isolatedHookEnv({
    SWARM_STATE_ROOT: path.join(root, 'state'),
    USERPROFILE: home,
    HOME: home,
    APS_CLAUDE_BIN: FAKE,
    APS_CODEX_BIN: FAKE,
    APS_GEMINI_BIN: FAKE,
    ...extraEnv,
  });
  delete env.APS_ROLE;
  const cli = (...args) => spawnSync(process.execPath, [APS_SWARM, ...args], { encoding: 'utf8', env, cwd: root });
  return { root, ws, home, cli };
}

function summaryOf(ws) {
  const dir = path.join(ws, 'work', '.aps-swarm');
  const run = fs.readdirSync(dir).find((d) => d.startsWith('bib-audit-'));
  return JSON.parse(fs.readFileSync(path.join(dir, run, 'summary.json'), 'utf8'));
}

describe('orchestrator building blocks', () => {
  test('brief templates #7B/#8B are read from the plugin and filled for headless workers', () => {
    const t7 = extractBriefTemplate(PLUGIN_DIR, '7B');
    assert.match(t7, /^\[swarm:accept-paper-swarm\]/);
    assert.match(t7, /bib-canonicalize/);
    const filled = fillBrief(t7, { 'plugin-root': '/P', 'project-cwd': '/W', '用户原.bib路径': 'refs/a.bib', '主.tex或目录，或无正文': 'paper/main.tex' });
    assert.doesNotMatch(filled, /<plugin-root>|<project-cwd>|<用户原\.bib路径>/);
    assert.match(filled, /--bib "refs\/a\.bib"/);
    assert.match(extractBriefTemplate(PLUGIN_DIR, '8B'), /FINAL_verification_report\.md/);
    assert.throws(() => extractBriefTemplate(PLUGIN_DIR, '99Z'), /not found/);
    const proto = headlessProtocol({ name: 'lit-researcher-2', pluginRoot: '/P', cwd: '/W', hostLabel: 'Codex' });
    assert.match(proto, /@lit-researcher-2/);
    assert.match(proto, /work\/\.scratch\/lit-researcher-2\//);
    assert.match(proto, /\\authorcheck\{TBD/);
  });

  test('vision canary renders a decodable PNG and rejects foreign images', () => {
    for (let i = 0; i < 5; i++) {
      const code = randomCode();
      const png = renderDigitsPng(code);
      assert.equal(png.readUInt32BE(0), 0x89504e47);
      assert.equal(readDigitsPng(png), code);
    }
    assert.equal(readDigitsPng(Buffer.from('not a png')), '');
    assert.throws(() => renderDigitsPng('12a'), /digits only/);
  });

  test('npm cmd-shims are unwrapped to their node script or native exe', () => {
    const dir = makeTmpDir('aps-shim-');
    roots.push(dir);
    writeRel(dir, 'node_modules/@x/cli/bin/cli.js', '// js');
    writeRel(dir, 'node_modules/@y/tool/bin/tool.exe', 'MZ');
    writeRel(dir, 'js.cmd', '@ECHO off\r\n"%dp0%\\node.exe"  "%dp0%\\node_modules\\@x\\cli\\bin\\cli.js" %*\r\n');
    writeRel(dir, 'exe.cmd', '@ECHO off\r\n"%dp0%\\node_modules\\@y\\tool\\bin\\tool.exe"   %*\r\n');
    const js = parseCmdShim(path.join(dir, 'js.cmd'));
    assert.equal(js.cmd, process.execPath, 'no bundled node.exe -> current node');
    assert.deepEqual(js.prefixArgs, [path.join(dir, 'node_modules', '@x', 'cli', 'bin', 'cli.js')]);
    const exe = parseCmdShim(path.join(dir, 'exe.cmd'));
    assert.equal(exe.cmd, path.join(dir, 'node_modules', '@y', 'tool', 'bin', 'tool.exe'));
    assert.equal(parseCmdShim(path.join(dir, 'missing.cmd')), null);
  });
});

describe('aps-swarm run --mode bib-audit (fake workers)', () => {
  test('claude-code flavor, happy path: research -> check PASS -> canonicalize with backup', () => {
    const sb = sandbox({ FAKE_FLAVOR: 'claude-code', FAKE_SCENARIO: 'ok' });
    const r = sb.cli('run', '--mode', 'bib-audit', '--cwd', sb.ws, '--bib', 'refs/references.bib', '--tex', 'paper/main.tex', '--yes');
    assert.equal(r.status, 0, r.stdout + r.stderr);
    const s = summaryOf(sb.ws);
    assert.equal(s.ok, true);
    assert.equal(s.verdict, 'PASS');
    assert.deepEqual(s.steps.map((x) => `${x.role}:${x.status}`), ['lit-researcher-1:READY_FOR_CHECK', 'lit-checker:PASS']);
    assert.ok(s.audits.every((a) => a.hard === 0 && a.soft === 0), JSON.stringify(s.audits));
    assert.ok(fs.existsSync(path.join(sb.ws, 'refs', 'references.bib.bak')));
    assert.equal(fs.readFileSync(path.join(sb.ws, 'paper', 'main.tex'), 'utf8'), TEX, 'manuscript untouched');
    assert.ok(!fs.existsSync(path.join(sb.ws, '.accept-paper-swarm', 'active-run.json')), 'run marker removed');
    // The rewritten user .bib is re-audited: the unconfirmed arXiv entry in the fixture is surfaced as a warning
    assert.equal(s.finalAudit.ok, true);
    assert.ok(s.finalAudit.warnings.some((w) => /he2016resnet/.test(w)), JSON.stringify(s.finalAudit));
    assert.match(r.stdout, /\[done with warnings\] bib-audit VERDICT: PASS/);
  });

  test('codex flavor: checker REVISE resumes the named researcher shard, then PASS', () => {
    const sb = sandbox({ FAKE_FLAVOR: 'codex', FAKE_SCENARIO: 'revise-once' });
    const r = sb.cli('run', '--mode', 'bib-audit', '--cwd', sb.ws, '--bib', 'refs/references.bib', '--worker', 'codex', '--yes');
    assert.equal(r.status, 0, r.stdout + r.stderr);
    const s = summaryOf(sb.ws);
    assert.deepEqual(s.steps.map((x) => `${x.role}:${x.status}`), ['lit-researcher-1:READY_FOR_CHECK', 'lit-checker:REVISE', 'lit-researcher-1:REVISED', 'lit-checker:PASS']);
    assert.deepEqual(s.audits.map((a) => a.wave), ['1-research', '2-check-r0', '3-rework-r0', '2-check-r1']);
    assert.equal(s.verdict, 'PASS');
  });

  test('gemini-cli flavor: a turn missing its status token is resumed by the role gate', () => {
    const sb = sandbox({ FAKE_FLAVOR: 'gemini-cli', FAKE_SCENARIO: 'missing-token-once' });
    const r = sb.cli('run', '--mode', 'bib-audit', '--cwd', sb.ws, '--bib', 'refs/references.bib', '--worker', 'gemini-cli', '--yes');
    assert.equal(r.status, 0, r.stdout + r.stderr);
    const s = summaryOf(sb.ws);
    const research = s.steps.find((x) => x.role === 'lit-researcher-1');
    assert.equal(research.turns, 2);
    assert.equal(research.status, 'REVISED');
    const sessions = fs.readdirSync(path.join(sb.root, 'state', 'sessions'));
    assert.ok(sessions.length >= 2, 'gemini workers are registered in the session-role registry');
  });

  test('per-role routing + trespass: a worker write into inputs/ is quarantined and reported', () => {
    const sb = sandbox({ FAKE_SCENARIO: 'trespass' });
    const route = path.join(sb.root, 'route.json');
    fs.writeFileSync(route, JSON.stringify({ default: 'claude-code', roles: { 'lit-checker': 'codex' } }));
    const r = sb.cli('run', '--mode', 'bib-audit', '--cwd', sb.ws, '--bib', 'refs/references.bib', '--route', route, '--yes');
    assert.equal(r.status, 0, r.stdout + r.stderr);
    const s = summaryOf(sb.ws);
    assert.deepEqual(s.steps.map((x) => x.worker), ['claude-code', 'codex']);
    assert.equal(s.hardViolations, 1);
    assert.deepEqual(s.audits[0].quarantined, ['inputs/injected-by-worker.md']);
    assert.ok(!fs.existsSync(path.join(sb.ws, 'inputs', 'injected-by-worker.md')));
    assert.match(r.stdout, /WARNING: 1 read-only-zone write/);
  });

  test('argument errors exit 2', () => {
    const sb = sandbox();
    assert.equal(sb.cli('run', '--mode', 'full-paper', '--cwd', sb.ws, '--bib', 'refs/references.bib', '--yes').status, 2);
    assert.equal(sb.cli('run', '--mode', 'bib-audit', '--cwd', sb.ws, '--yes').status, 2);
    const route = path.join(sb.root, 'bad-route.json');
    fs.writeFileSync(route, JSON.stringify({ roles: { 'lit-checker': 'kimi' } }));
    assert.equal(sb.cli('run', '--mode', 'bib-audit', '--cwd', sb.ws, '--bib', 'refs/references.bib', '--route', route, '--yes').status, 2);
    assert.equal(sb.cli('doctor', '--worker', 'kimi').status, 2);
  });
});

describe('aps-swarm doctor (fake workers)', () => {
  test('a capable worker with an installed guard is READY; report written under ~/.accept-paper-swarm/doctor', () => {
    const sb = sandbox({ FAKE_FLAVOR: 'codex', FAKE_HOOKS: '1' });
    const r = sb.cli('doctor', '--worker', 'codex');
    assert.equal(r.status, 0, r.stdout + r.stderr);
    const report = JSON.parse(fs.readFileSync(path.join(sb.home, '.accept-paper-swarm', 'doctor', 'codex.json'), 'utf8'));
    assert.deepEqual(report.capabilities, { cli: true, headless: true, write: true, resume: true, hooks: true, vision: true });
  });

  test('missing guard and blind model are reported as NOT READY with per-check detail', () => {
    const sb = sandbox({ FAKE_FLAVOR: 'claude-code', FAKE_BLIND: '1' });
    const r = sb.cli('doctor', '--worker', 'claude-code');
    assert.equal(r.status, 1);
    assert.match(r.stdout, /FAIL hooks: write was NOT blocked/);
    assert.match(r.stdout, /FAIL vision/);
    const report = JSON.parse(fs.readFileSync(path.join(sb.home, '.accept-paper-swarm', 'doctor', 'claude-code.json'), 'utf8'));
    assert.equal(report.capabilities.headless, true);
    assert.equal(report.capabilities.hooks, false);
    assert.equal(report.capabilities.vision, false);
    const quick = sb.cli('doctor', '--worker', 'gemini-cli', '--quick');
    assert.equal(quick.status, 0, quick.stdout + quick.stderr);
    assert.match(quick.stdout, /SKIP vision/);
  });
});
