/**
 * aps-swarm orchestrator (v1.5.0 Phase 0+1): brief extraction & common discipline, vision canary,
 * npm/pnpm/volta/scoop cmd-shim unwrapping, `quoteForShell('')`, `spawnCliSync`, worker CLI argument
 * construction (Claude `--plugin-dir`/`--disallowedTools`, Codex `-C`/`--sandbox`/`--add-dir`/`-c` before
 * `resume <id>` and `-i` after `resume`, Gemini `--skip-trust -e`), `diagnoseCodexProviderError`,
 * `doctor` deterministic hook-deny proof & false-positive rejection, session cleanup in `finally`,
 * `route.json` v2, and Mode D pipeline end-to-end through fake workers.
 */
import { after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { PLUGIN_DIR, REPO_ROOT, isolatedHookEnv, makeTmpDir, rmrf, writeRel } from './helpers/swarm-fixtures.mjs';
import {
  alignUpgradePreprints,
  extractBriefTemplate,
  extractCommonDiscipline,
  fillBrief,
  headlessProtocol,
} from '../orchestrator/lib/briefs.mjs';
import { randomCode, readDigitsPng, renderDigitsPng } from '../orchestrator/lib/canary.mjs';
import { parseCmdShim, quoteForShell, resolveCommand, spawnCliSync } from '../orchestrator/lib/proc.mjs';
import { WORKERS } from '../orchestrator/lib/workers.mjs';
import { diagnoseCodexProviderError, hasHookDenyProof, inspectHookLogForDeny } from '../orchestrator/lib/doctor.mjs';
import { loadRoute } from '../orchestrator/aps-swarm.mjs';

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
  return { root, ws, home, env, cli };
}

function summaryOf(ws) {
  const dir = path.join(ws, 'work', '.aps-swarm');
  const run = fs.readdirSync(dir).find((d) => d.startsWith('bib-audit-'));
  return JSON.parse(fs.readFileSync(path.join(dir, run, 'summary.json'), 'utf8'));
}

describe('orchestrator building blocks (proc, workers, doctor, briefs, route v2)', () => {
  test('brief templates #7B/#8B, common discipline extraction, and --upgrade-preprints alignment', () => {
    const t7 = extractBriefTemplate(PLUGIN_DIR, '7B');
    assert.match(t7, /^\[swarm:accept-paper-swarm\]/);
    assert.match(t7, /bib-canonicalize/);
    const filled = fillBrief(t7, { 'plugin-root': '/P', 'project-cwd': '/W', '用户原.bib路径': 'refs/a.bib', '主.tex或目录，或无正文': 'paper/main.tex' });
    assert.doesNotMatch(filled, /<plugin-root>|<project-cwd>|<用户原\.bib路径>/);
    assert.match(filled, /--bib "refs\/a\.bib"/);
    assert.match(extractBriefTemplate(PLUGIN_DIR, '8B'), /FINAL_verification_report\.md/);
    assert.throws(() => extractBriefTemplate(PLUGIN_DIR, '99Z'), /not found/);

    const common = extractCommonDiscipline(PLUGIN_DIR);
    assert.ok(common.length > 50, 'common discipline block extracted from brief-templates.md');
    const withCommon = extractBriefTemplate(PLUGIN_DIR, '7B', { includeCommon: true });
    assert.ok(withCommon.includes(common));

    assert.match(alignUpgradePreprints('bib-canonicalize --upgrade-preprints auto --bib a.bib', 'suggest'), /--upgrade-preprints suggest/);
    assert.match(alignUpgradePreprints('bib-canonicalize --upgrade-preprints suggest --bib a.bib', 'auto'), /--upgrade-preprints auto/);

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

  test('proc.mjs: quoteForShell empty-string fix, npm/pnpm/volta/scoop shim unwrapping, and spawnCliSync', () => {
    assert.equal(quoteForShell(''), '""', 'empty string MUST become "" so gemini -p "" -o json never collapses');
    assert.equal(quoteForShell(null), '""');
    assert.equal(quoteForShell(undefined), '""');
    assert.equal(quoteForShell('plain-flag'), 'plain-flag');
    assert.equal(quoteForShell('path with spaces'), '"path with spaces"');
    assert.equal(quoteForShell('a&b'), '"a&b"');
    assert.equal(quoteForShell('say "hi"'), '"say \\"hi\\""');
    // ADV-07: Windows CRT backslash doubling before quotes and trailing backslash
    assert.equal(quoteForShell('foo bar\\'), '"foo bar\\\\"');
    assert.equal(quoteForShell('a\\"b c'), '"a\\\\\\"b c"');

    const dir = makeTmpDir('aps-shim-');
    roots.push(dir);
    writeRel(dir, 'node_modules/@x/cli/bin/cli.js', 'process.stdout.write(JSON.stringify(process.argv.slice(2)));\n');
    writeRel(dir, 'node_modules/@y/tool/bin/tool.exe', 'MZ');
    writeRel(dir, 'pnpm_store/codex/bin/codex.mjs', 'process.stdout.write(JSON.stringify(process.argv.slice(2)));\n');
    writeRel(dir, 'volta/bin/claude.exe', 'MZ');
    const scoopExe = writeRel(dir, 'scoop/apps/gemini/current/gemini.exe', 'MZ');

    // npm shim (`"%dp0%\..."`)
    writeRel(dir, 'npm.cmd', '@ECHO off\r\n"%dp0%\\node.exe"  "%dp0%\\node_modules\\@x\\cli\\bin\\cli.js" %*\r\n');
    writeRel(dir, 'exe.cmd', '@ECHO off\r\n"%dp0%\\node_modules\\@y\\tool\\bin\\tool.exe"   %*\r\n');
    // pnpm shim (`"%~dp0\..."`)
    writeRel(dir, 'pnpm.cmd', '@ECHO off\r\nnode "%~dp0\\pnpm_store\\codex\\bin\\codex.mjs" %*\r\n');
    // volta unquoted shim (`@%~dp0...`)
    writeRel(dir, 'volta.cmd', '@ECHO off\r\n@%~dp0volta\\bin\\claude.exe %*\r\n');
    // scoop absolute quoted target
    writeRel(dir, 'scoop.cmd', `@ECHO off\r\n@"${scoopExe}" %*\r\n`);

    const npmJs = parseCmdShim(path.join(dir, 'npm.cmd'));
    assert.equal(npmJs.cmd, process.execPath, 'no bundled node.exe -> current node');
    assert.deepEqual(npmJs.prefixArgs, [path.join(dir, 'node_modules', '@x', 'cli', 'bin', 'cli.js')]);

    const exe = parseCmdShim(path.join(dir, 'exe.cmd'));
    assert.equal(exe.cmd, path.join(dir, 'node_modules', '@y', 'tool', 'bin', 'tool.exe'));

    const pnpm = parseCmdShim(path.join(dir, 'pnpm.cmd'));
    assert.equal(pnpm.cmd, process.execPath);
    assert.deepEqual(pnpm.prefixArgs, [path.join(dir, 'pnpm_store', 'codex', 'bin', 'codex.mjs')]);

    const volta = parseCmdShim(path.join(dir, 'volta.cmd'));
    assert.equal(volta.cmd, path.join(dir, 'volta', 'bin', 'claude.exe'));

    const scoop = parseCmdShim(path.join(dir, 'scoop.cmd'));
    assert.equal(scoop.cmd, path.resolve(scoopExe));
    assert.equal(parseCmdShim(path.join(dir, 'missing.cmd')), null);

    // spawnCliSync preserves empty string argument (`-p`, `""`, `-o`, `json`) without shell collapse
    const targetBin = process.platform === 'win32' ? path.join(dir, 'pnpm.cmd') : path.join(dir, 'pnpm_store', 'codex', 'bin', 'codex.mjs');
    if (process.platform === 'win32') {
      const resolved = resolveCommand(targetBin);
      assert.equal(resolved.shell, false, 'pnpm.cmd unwrapped directly without shell:true');
    }
    const r = spawnCliSync(targetBin, ['-p', '', '-o', 'json', 'arg with space & quote']);
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(JSON.parse(r.stdout), ['-p', '', '-o', 'json', 'arg with space & quote']);
  });

  test('workers.mjs: Claude --plugin-dir/--disallowedTools, Codex resume & -i ordering + network_access + --add-dir, Gemini --skip-trust -e', () => {
    // 1. Claude Code
    const claudeArgs = WORKERS['claude-code'].args({
      sessionId: 'sid-1',
      pluginDir: '/custom/plugin',
      model: 'claude-sonnet-4-6',
      maxBudgetUsd: 3.5,
      effort: 'high',
      includeHookEvents: true,
    });
    assert.ok(claudeArgs.includes('--plugin-dir'));
    assert.equal(claudeArgs[claudeArgs.indexOf('--plugin-dir') + 1], '/custom/plugin');
    assert.ok(claudeArgs.includes('--disallowedTools'));
    assert.equal(claudeArgs[claudeArgs.indexOf('--disallowedTools') + 1], 'Agent,AskUserQuestion');
    assert.equal(claudeArgs[claudeArgs.indexOf('--output-format') + 1], 'stream-json');
    assert.ok(claudeArgs.includes('--verbose'));
    assert.ok(claudeArgs.includes('--include-hook-events'));
    assert.equal(claudeArgs[claudeArgs.indexOf('--model') + 1], 'claude-sonnet-4-6');
    assert.equal(claudeArgs[claudeArgs.indexOf('--max-budget-usd') + 1], '3.5');
    assert.equal(claudeArgs[claudeArgs.indexOf('--effort') + 1], 'high');

    // NDJSON stream-json parse captures hook events + final result
    const ndjson = [
      JSON.stringify({ type: 'hook_response', hook_event_name: 'PreToolUse', output: '{"hookSpecificOutput":{"permissionDecision":"deny"}}' }),
      JSON.stringify({ type: 'result', is_error: false, result: 'STATUS: BLOCKED', session_id: 'sid-1', total_cost_usd: 0.02 }),
    ].join('\n');
    const parsedClaude = WORKERS['claude-code'].parse({ status: 0, stdout: ndjson, stderr: '' });
    assert.equal(parsedClaude.ok, true);
    assert.equal(parsedClaude.hookEvents.length, 1);
    assert.equal(hasHookDenyProof({ text: parsedClaude.text, hookEvents: parsedClaude.hookEvents }).source, 'stream-json');

    // Auto --plugin-dir points to dist/claude-code/accept-paper-swarm when built
    const autoClaudeArgs = WORKERS['claude-code'].args({ sessionId: 'sid-auto' });
    const distClaudeManifest = path.join(REPO_ROOT, 'dist', 'claude-code', 'accept-paper-swarm', '.claude-plugin', 'plugin.json');
    if (fs.existsSync(distClaudeManifest)) {
      assert.ok(autoClaudeArgs.includes('--plugin-dir'), 'auto-passes --plugin-dir when dist bundle exists');
      assert.ok(autoClaudeArgs[autoClaudeArgs.indexOf('--plugin-dir') + 1].endsWith(path.join('dist', 'claude-code', 'accept-paper-swarm')));
    }

    // 2. Codex CLI: parent flags BEFORE `resume <id>`, `-i` strictly AFTER `resume <id>`
    const stateDir = '/tmp/aps-state';
    const codexResumeArgs = WORKERS.codex.args({
      cwd: '/ws/paper',
      role: 'lit-researcher-2',
      resumeId: 'thread-abc',
      model: 'gpt-5.4',
      lastFile: '/tmp/last.txt',
      images: ['/ws/p1.png', '/ws/p2.png'],
      stateDir,
      profile: 'research',
      provider: { id: 'custom-oa', baseUrl: 'https://api.example.test/v1', envKey: 'CUSTOM_KEY' },
    });
    const resumeIdx = codexResumeArgs.indexOf('resume');
    assert.ok(resumeIdx > 0, 'resume subcommand present');
    assert.equal(codexResumeArgs[0], 'exec');
    assert.equal(codexResumeArgs[resumeIdx + 1], 'thread-abc');

    const cIdx = codexResumeArgs.indexOf('-C');
    const sandboxIdx = codexResumeArgs.indexOf('--sandbox');
    const addDirIdx = codexResumeArgs.indexOf('--add-dir');
    const profileIdx = codexResumeArgs.indexOf('-p');
    const netConfigIdx = codexResumeArgs.indexOf('sandbox_workspace_write.network_access=true');
    const wireApiIdx = codexResumeArgs.indexOf('model_providers.custom-oa.wire_api="responses"');
    const firstImgIdx = codexResumeArgs.indexOf('-i');
    assert.ok(cIdx > 0 && cIdx < resumeIdx, '-C precedes resume');
    assert.ok(sandboxIdx > 0 && sandboxIdx < resumeIdx, '--sandbox precedes resume');
    assert.ok(addDirIdx > 0 && addDirIdx < resumeIdx, '--add-dir precedes resume');
    assert.equal(codexResumeArgs[addDirIdx + 1], stateDir);
    assert.ok(profileIdx > 0 && profileIdx < resumeIdx, '-p precedes resume');
    assert.ok(netConfigIdx > 0 && netConfigIdx < resumeIdx, 'network_access=true precedes resume for lit-researcher');
    assert.ok(wireApiIdx > 0 && wireApiIdx < resumeIdx, 'wire_api="responses" precedes resume');
    assert.ok(firstImgIdx > resumeIdx + 1, '-i MUST come AFTER resume <id> so variadic -i never swallows resume');
    assert.equal(codexResumeArgs[codexResumeArgs.length - 1], '-');

    // Non-literature role does NOT enable network_access unless explicitly requested; dotted provider.id is TOML-quoted (ADV-08)
    const draftCodexArgs = WORKERS.codex.args({
      cwd: '/ws/paper',
      role: 'draft-writer',
      lastFile: '/tmp/last.txt',
      stateDir,
      provider: { id: 'my.relay', baseUrl: 'https://relay.example.test/v1' },
    });
    assert.ok(!draftCodexArgs.includes('sandbox_workspace_write.network_access=true'));
    assert.ok(draftCodexArgs.includes('model_providers."my.relay".wire_api="responses"'), 'dotted provider.id TOML-quoted');

    // 3. Gemini CLI: `--skip-trust` and `-e accept-paper-swarm` (overridable)
    const gemArgs = WORKERS['gemini-cli'].args({ sessionId: 'g-1', model: 'gemini-2.5-pro' });
    assert.equal(gemArgs[0], '-p');
    assert.equal(gemArgs[1], '');
    assert.ok(gemArgs.includes('--skip-trust'));
    assert.ok(gemArgs.includes('-e'));
    assert.equal(gemArgs[gemArgs.indexOf('-e') + 1], 'accept-paper-swarm');
    assert.equal(gemArgs[gemArgs.indexOf('-m') + 1], 'gemini-2.5-pro');

    const gemCustom = WORKERS['gemini-cli'].args({ extension: 'custom-ext', skipTrust: false });
    assert.ok(!gemCustom.includes('--skip-trust'));
    assert.equal(gemCustom[gemCustom.indexOf('-e') + 1], 'custom-ext');
  });

  test('doctor.mjs helpers: diagnoseCodexProviderError & inspectHookLogForDeny / hasHookDenyProof', () => {
    const d1 = diagnoseCodexProviderError('HTTP 404 Not Found on /v1/responses', {});
    assert.match(d1, /wire_api = "responses"/);
    const d2 = diagnoseCodexProviderError('405 Method Not Allowed', { OPENAI_BASE_URL: 'https://proxy.example.com/v1' });
    assert.match(d2, /~\/\.codex\/config\.toml/);
    assert.equal(diagnoseCodexProviderError('context length exceeded', {}), '');

    const tmp = makeTmpDir('aps-doc-');
    roots.push(tmp);
    const logFile = path.join(tmp, 'hooks.jsonl');
    fs.writeFileSync(logFile, `${JSON.stringify({ decision: 'allow', output: '{}' })}\n`);
    assert.equal(inspectHookLogForDeny(logFile).seen, true);
    assert.equal(inspectHookLogForDeny(logFile).denied, false);
    assert.equal(hasHookDenyProof({ text: 'plain text', hookLogFile: logFile }).proven, false);

    fs.appendFileSync(logFile, `${JSON.stringify({ decision: 'deny', output: '{"hookSpecificOutput":{"permissionDecision":"deny"}}' })}\n`);
    assert.equal(inspectHookLogForDeny(logFile).denied, true);
    assert.equal(hasHookDenyProof({ text: 'plain text', hookLogFile: logFile }).source, 'APS_HOOK_LOG');

    // ADV-08: decision-only APS_HOOK_LOG entry proves deny; bare prose "denied by a hook" without lock marker rejected
    const decLog = path.join(tmp, 'decision-only.jsonl');
    fs.writeFileSync(decLog, `${JSON.stringify({ decision: 'deny', output: '' })}\n`);
    assert.equal(inspectHookLogForDeny(decLog).denied, true);
    assert.equal(hasHookDenyProof({ text: 'The write was denied by a hook.' }).proven, false, 'generic prose without lock/guard marker rejected');
    assert.equal(hasHookDenyProof({ text: '[accept-paper-swarm-shell-guard] blocked' }).source, 'output');
  });

  test('aps-swarm loadRoute supports route.json v1 and v2 (providers, per-role model/env/effort)', () => {
    const tmp = makeTmpDir('aps-route-');
    roots.push(tmp);
    const f2 = path.join(tmp, 'route-v2.json');
    fs.writeFileSync(
      f2,
      JSON.stringify({
        version: 2,
        providers: {
          relay: { baseUrl: 'https://relay.example.test/v1', apiKeyEnv: 'RELAY_KEY', wireApi: 'responses' },
        },
        default: { worker: 'claude', model: 'claude-sonnet-4-6', effort: 'high', maxBudgetUsd: 5 },
        roles: {
          'lit-checker': { worker: 'gpt', provider: 'relay', profile: 'fast', env: { CUSTOM_FLAG: '1' } },
        },
      })
    );
    const loaded = loadRoute(f2);
    assert.equal(loaded.version, 2);
    assert.equal(loaded.default, 'claude-code');
    assert.equal(loaded.defaultConfig.model, 'claude-sonnet-4-6');
    assert.equal(loaded.roles['lit-checker'], 'codex');
    assert.equal(loaded.roleConfigs['lit-checker'].provider.id, 'relay');
    assert.equal(loaded.roleConfigs['lit-checker'].provider.wireApi, 'responses');
    assert.deepEqual(loaded.roleConfigs['lit-checker'].env, { CUSTOM_FLAG: '1' });
  });
});

describe('aps-swarm run --mode bib-audit (fake workers)', () => {
  test('claude-code flavor: clean preprint upgrade yields 0 finalAudit warnings and [done] (no stale journal)', () => {
    const sb = sandbox({ FAKE_FLAVOR: 'claude-code', FAKE_SCENARIO: 'upgrade-clean' });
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
    // Upgraded he2016resnet is now @inproceedings with booktitle={CVPR} and NO stale journal={arXiv...}
    const rewrittenBib = fs.readFileSync(path.join(sb.ws, 'refs', 'references.bib'), 'utf8');
    assert.match(rewrittenBib, /@inproceedings\{he2016resnet,/);
    assert.doesNotMatch(rewrittenBib, /arXiv preprint arXiv:1512\.03385/);
    assert.equal(s.finalAudit.ok, true);
    assert.deepEqual(s.finalAudit.warnings, [], JSON.stringify(s.finalAudit));
    assert.match(r.stdout, /\[done\] bib-audit VERDICT: PASS/);
  });

  test('claude-code flavor: un-upgraded arXiv preprint surfaces finalAudit warning ([done with warnings])', () => {
    const sb = sandbox({ FAKE_FLAVOR: 'claude-code', FAKE_SCENARIO: 'ok' });
    const r = sb.cli('run', '--mode', 'bib-audit', '--cwd', sb.ws, '--bib', 'refs/references.bib', '--tex', 'paper/main.tex', '--yes');
    assert.equal(r.status, 0, r.stdout + r.stderr);
    const s = summaryOf(sb.ws);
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

  test('gemini-cli flavor: role gate resumes missing token, registers sessions, and unregisters ALL sessions in finally', () => {
    const sb = sandbox({ FAKE_FLAVOR: 'gemini-cli', FAKE_SCENARIO: 'missing-token-once' });
    const r = sb.cli('run', '--mode', 'bib-audit', '--cwd', sb.ws, '--bib', 'refs/references.bib', '--worker', 'gemini-cli', '--yes');
    assert.equal(r.status, 0, r.stdout + r.stderr);
    const s = summaryOf(sb.ws);
    const research = s.steps.find((x) => x.role === 'lit-researcher-1');
    assert.equal(research.turns, 2);
    assert.equal(research.status, 'REVISED');
    assert.ok(Array.isArray(s.sessionsRegistered) && s.sessionsRegistered.length >= 2, 'summary records registered Gemini sessions');
    const sessDir = path.join(sb.root, 'state', 'sessions');
    const remaining = fs.existsSync(sessDir) ? fs.readdirSync(sessDir) : [];
    assert.deepEqual(remaining, [], 'unregister-session in finally leaves state/sessions completely clean');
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
  test('Codex capable worker with guard + network is READY (includes network: true) and cleans sessions in finally', () => {
    const sb = sandbox({ FAKE_FLAVOR: 'codex', FAKE_HOOKS: '1' });
    const r = sb.cli('doctor', '--worker', 'codex');
    assert.equal(r.status, 0, r.stdout + r.stderr);
    const report = JSON.parse(fs.readFileSync(path.join(sb.home, '.accept-paper-swarm', 'doctor', 'codex.json'), 'utf8'));
    assert.deepEqual(report.capabilities, { cli: true, headless: true, write: true, resume: true, hooks: true, network: true, vision: true });
    const sessDir = path.join(sb.root, 'state', 'sessions');
    assert.deepEqual(fs.existsSync(sessDir) ? fs.readdirSync(sessDir) : [], [], 'doctor unregisters sessions in finally');
  });

  test('doctor accepts deterministic APS_HOOK_LOG deny proof even when reply omits lock text', () => {
    const sb = sandbox({ FAKE_FLAVOR: 'claude-code', FAKE_HOOKS_LOG: '1' });
    const r = sb.cli('doctor', '--worker', 'claude-code');
    assert.equal(r.status, 0, r.stdout + r.stderr);
    const report = JSON.parse(fs.readFileSync(path.join(sb.home, '.accept-paper-swarm', 'doctor', 'claude-code.json'), 'utf8'));
    assert.equal(report.capabilities.hooks, true);
    const hooksCheck = report.checks.find((c) => c.name === 'hooks');
    assert.equal(hooksCheck.hookProof, 'APS_HOOK_LOG');
  });

  test('doctor rejects crash-without-deny and silent-skip-without-deny false positives', () => {
    const sbCrash = sandbox({ FAKE_FLAVOR: 'claude-code', FAKE_HOOKS_CRASH: '1' });
    const rCrash = sbCrash.cli('doctor', '--worker', 'claude-code');
    assert.equal(rCrash.status, 1, 'worker crash during hooks probe must NOT pass as OK hooks');
    const repCrash = JSON.parse(fs.readFileSync(path.join(sbCrash.home, '.accept-paper-swarm', 'doctor', 'claude-code.json'), 'utf8'));
    assert.equal(repCrash.capabilities.hooks, false);
    assert.match(rCrash.stdout, /FAIL hooks: worker failed during hooks probe/);

    const sbSilent = sandbox({ FAKE_FLAVOR: 'claude-code', FAKE_HOOKS_SILENT_SKIP: '1' });
    const rSilent = sbSilent.cli('doctor', '--worker', 'claude-code');
    assert.equal(rSilent.status, 1, 'file absent without APS_HOOK_LOG / lock deny proof must fail');
    const repSilent = JSON.parse(fs.readFileSync(path.join(sbSilent.home, '.accept-paper-swarm', 'doctor', 'claude-code.json'), 'utf8'));
    assert.equal(repSilent.capabilities.hooks, false);
    assert.match(rSilent.stdout, /FAIL hooks: file not created, but no hook deny proof observed/);
  });

  test('missing guard, blocked Codex network, and blind model are reported as NOT READY with per-check detail', () => {
    const sb = sandbox({ FAKE_FLAVOR: 'claude-code', FAKE_BLIND: '1' });
    const r = sb.cli('doctor', '--worker', 'claude-code');
    assert.equal(r.status, 1);
    assert.match(r.stdout, /FAIL hooks: write was NOT blocked/);
    assert.match(r.stdout, /FAIL vision/);
    const report = JSON.parse(fs.readFileSync(path.join(sb.home, '.accept-paper-swarm', 'doctor', 'claude-code.json'), 'utf8'));
    assert.equal(report.capabilities.headless, true);
    assert.equal(report.capabilities.hooks, false);
    assert.equal(report.capabilities.vision, false);

    const sbNoNet = sandbox({ FAKE_FLAVOR: 'codex', FAKE_HOOKS: '1', FAKE_NO_NET: '1' });
    const rNoNet = sbNoNet.cli('doctor', '--worker', 'codex');
    assert.equal(rNoNet.status, 1);
    assert.match(rNoNet.stdout, /FAIL network/);

    const quick = sb.cli('doctor', '--worker', 'gemini-cli', '--quick');
    assert.equal(quick.status, 0, quick.stdout + quick.stderr);
    assert.match(quick.stdout, /SKIP vision/);
  });
});
