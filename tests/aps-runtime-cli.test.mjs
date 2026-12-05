/**
 * aps-runtime-cli.mjs (v1.5.0): file-backed board, role-gate, snapshot / ownership-audit (hard vs soft,
 * revert + quarantine), active-run marker, session registry, host-info, and CLI exit codes.
 */
import { after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { HOOKS_DIR, SLUG, isolatedHookEnv, makeTmpDir, rmrf, writeRel } from './helpers/swarm-fixtures.mjs';
import { atomicWriteJson, buildDefaultOwnership } from '../plugin/hooks/lib-swarm-scope.mjs';

const CLI = path.join(HOOKS_DIR, 'aps-runtime-cli.mjs');
const roots = [];

after(() => {
  for (const r of roots) rmrf(r);
});

function fixture() {
  const root = makeTmpDir('aps-rt-');
  roots.push(root);
  const ws = path.join(root, 'ws');
  fs.mkdirSync(ws, { recursive: true });
  atomicWriteJson(path.join(ws, `.${SLUG}`, 'ownership.json'), buildDefaultOwnership());
  writeRel(ws, 'inputs/review-comments.md', 'R1: please clarify\n');
  writeRel(ws, 'src/train.py', 'print(1)\n');
  const env = isolatedHookEnv({ SWARM_STATE_ROOT: path.join(root, 'state') });
  delete env.APS_ROLE;
  const cli = (...args) => {
    const r = spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8', env, cwd: root });
    let json = null;
    try {
      json = JSON.parse(r.stdout);
    } catch {
      json = null;
    }
    return { status: r.status, stdout: r.stdout, stderr: r.stderr, json };
  };
  return { root, ws, cli };
}

describe('aps-runtime-cli', () => {
  test('board post/read: append-only seq, @mention routing, tag extraction, --since and --for filters', () => {
    const { ws, cli } = fixture();
    assert.equal(cli('board', 'read', '--cwd', ws).stdout.trim(), 'APS_BOARD_EMPTY');
    const p1 = cli('board', 'post', '--cwd', ws, '--from', 'lit-researcher-2', '--text', '@lit-checker LIT_STATUS: READY_FOR_CHECK [ticket] batch 2', '--json');
    assert.equal(p1.status, 0, p1.stderr);
    assert.deepEqual(p1.json.to, ['lit-checker']);
    assert.deepEqual(p1.json.tags, ['ticket']);
    cli('board', 'post', '--cwd', ws, '--from', 'lit-checker', '--to', 'coordinator', '--text', 'VERDICT: PASS [done]');
    const msgFile = path.join(ws, 'msg.txt');
    fs.writeFileSync(msgFile, '[escalate] NEEDS_INPUT @coordinator 预印本升格?');
    cli('board', 'post', '--cwd', ws, '--from', 'lit-checker', '--text-file', msgFile);
    const all = cli('board', 'read', '--cwd', ws, '--json').json;
    assert.deepEqual(all.map((e) => e.seq), [1, 2, 3]);
    assert.equal(all[2].text.includes('预印本'), true);
    assert.deepEqual(cli('board', 'read', '--cwd', ws, '--since', '1', '--json').json.map((e) => e.seq), [2, 3]);
    assert.deepEqual(cli('board', 'read', '--cwd', ws, '--for', 'coordinator', '--json').json.map((e) => e.seq), [2, 3]);
    assert.deepEqual(cli('board', 'read', '--cwd', ws, '--for', 'lit-checker-1', '--json').json.map((e) => e.seq), [1]);
    assert.equal(cli('board', 'post', '--cwd', ws, '--from', 'x', '--text', '  ').status, 2);
  });

  test('role-gate: exit 1 with reason on unmet contract, exit 0 once artifacts exist, exit 2 on bad role', () => {
    const { ws, cli } = fixture();
    const blocked = cli('role-gate', '--cwd', ws, '--role', 'lit-checker', '--text', 'VERDICT: PASS');
    assert.equal(blocked.status, 1);
    assert.match(blocked.stdout, /APS_GATE_BLOCK[\s\S]*work\/04-literature\/audit/);
    writeRel(ws, 'work/04-literature/audit/FINAL_verification_report.md', '# Report\n');
    const ok = cli('role-gate', '--cwd', ws, '--role', 'lit-checker', '--text', 'VERDICT: PASS', '--json');
    assert.equal(ok.status, 0);
    assert.equal(ok.json.ok, true);
    assert.equal(ok.json.status, 'PASS');
    assert.equal(cli('role-gate', '--cwd', ws, '--role', 'coordinator', '--text', 'x').status, 2);
    assert.equal(cli('role-gate', '--cwd', ws, '--role', 'lit-checker').status, 2);
  });

  test('snapshot + ownership-audit: hard violations (read-only zones) vs soft (outside role allowlist), revert and quarantine', () => {
    const { ws, cli } = fixture();
    const snap = cli('snapshot', '--cwd', ws, '--json');
    assert.equal(snap.status, 0, snap.stderr);
    assert.ok(snap.json.backedUp >= 3, 'read-only zone files are backed up');

    // Simulated shell-bypass writes during a lit-researcher wave
    writeRel(ws, 'inputs/review-comments.md', 'TAMPERED\n');
    fs.rmSync(path.join(ws, 'src', 'train.py'));
    writeRel(ws, 'inputs/injected.md', 'new\n');
    writeRel(ws, 'work/04-literature/cards/c1.json', '{"key":"c1"}');
    writeRel(ws, 'work/06-drafts/sections/sec-01.tex', 'oops\n');
    writeRel(ws, 'work/.scratch/tmp.txt', 'scratch\n');
    cli('board', 'post', '--cwd', ws, '--from', 'lit-researcher-1', '--text', 'LIT_STATUS: READY_FOR_CHECK');

    const audit = cli('ownership-audit', '--cwd', ws, '--before', snap.json.file, '--roles', 'lit-researcher-1', '--json');
    assert.equal(audit.status, 1);
    const hard = audit.json.hardViolations.map((v) => `${v.change}:${v.rel}`).sort();
    assert.deepEqual(hard, ['added:inputs/injected.md', 'deleted:src/train.py', 'modified:inputs/review-comments.md']);
    assert.deepEqual(audit.json.softViolations.map((v) => v.rel), ['work/06-drafts/sections/sec-01.tex']);

    const fixed = cli('ownership-audit', '--cwd', ws, '--before', snap.json.file, '--roles', 'lit-researcher', '--revert', '--json');
    assert.equal(fixed.status, 1, 'the run that reverts still reports the violations it found');
    assert.deepEqual(fixed.json.reverted.sort(), ['inputs/review-comments.md', 'src/train.py']);
    assert.deepEqual(fixed.json.quarantined, ['inputs/injected.md']);
    assert.equal(fs.readFileSync(path.join(ws, 'inputs', 'review-comments.md'), 'utf8'), 'R1: please clarify\n');
    assert.equal(fs.readFileSync(path.join(ws, 'src', 'train.py'), 'utf8'), 'print(1)\n');
    assert.ok(!fs.existsSync(path.join(ws, 'inputs', 'injected.md')));

    const after = cli('ownership-audit', '--cwd', ws, '--before', snap.json.file, '--roles', 'lit-researcher', '--json');
    assert.equal(after.json.hardViolations.length, 0);
    assert.equal(after.status, 0, 'soft violations alone do not fail the audit');
    assert.equal(cli('ownership-audit', '--cwd', ws, '--before', snap.json.file, '--roles', 'lit-researcher', '--strict').status, 1);
    assert.equal(cli('ownership-audit', '--cwd', ws).status, 2);
  });

  test('run start/stop/status, register-session, host-info', () => {
    const { ws, cli } = fixture();
    assert.match(cli('run', 'status', '--cwd', ws).stdout, /APS_RUN_NOT_ACTIVE/);
    assert.equal(cli('run', 'start', '--cwd', ws, '--host', 'kimi').status, 2);
    assert.match(cli('run', 'start', '--cwd', ws, '--host', 'gpt', '--mode', 'bib-audit').stdout, /APS_RUN_STARTED host=codex/);
    const status = cli('run', 'status', '--cwd', ws, '--json').json;
    assert.equal(status.active, true);
    assert.equal(status.run.mode, 'bib-audit');
    assert.match(cli('run', 'stop', '--cwd', ws).stdout, /APS_RUN_STOPPED/);

    assert.match(cli('register-session', '--session-id', 'abc-123', '--role', 'lit-researcher-2', '--host', 'gemini').stdout, /role=lit-researcher-2/);
    assert.equal(cli('register-session', '--session-id', 'abc', '--role', 'root').status, 2);
    assert.match(cli('unregister-session', '--session-id', 'abc-123').stdout, /APS_SESSION_UNREGISTERED/);

    const info = cli('host-info', '--json').json;
    assert.equal(info.slug, SLUG);
    assert.equal(info.bundleHost, 'antigravity');
    assert.ok(info.paperToolsCli.endsWith(path.join('hooks', 'paper-tools-cli.mjs')));
    assert.equal(cli('no-such-command').status, 2);
  });
});
