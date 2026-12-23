/**
 * aps-runtime-cli.mjs (v1.5.0 Phase 0+1): file-backed board (incl. CJK punctuation + backtick @mentions),
 * role-gate, snapshot (`--backup-work`, `--keep`, `snapshot prune`), ownership-audit (hard vs soft,
 * `--revert`, `--revert-soft`, `--strict`, symlink/NTFS junction HARD violations, `active-run.json` tamper
 * detection, `CONTROL_PLANE_GLOBS` vs `.gstack/**` coexistence), active-run marker, session registry,
 * `workspace-hooks` dispatcher (`--host codex` + Phase-2/unknown host exit 2), and host-info.
 */
import { after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { HOOKS_DIR, SLUG, isolatedHookEnv, makeTmpDir, rmrf, writeRel } from './helpers/swarm-fixtures.mjs';
import { atomicWriteJson, buildDefaultOwnership } from '../plugin/hooks/lib-swarm-scope.mjs';
import { CODEX_HOOK_MARKER } from '../plugin/hooks/core/codex-workspace.mjs';

const CLI = path.join(HOOKS_DIR, 'aps-runtime-cli.mjs');
const DIR_LINK_TYPE = process.platform === 'win32' ? 'junction' : 'dir';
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
  test('board post/read: append-only seq, @mention routing (incl. CJK punctuation & backticks), tag extraction, --since and --for filters', () => {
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

    // Phase 1: CJK punctuation (`：；、，。！？（【「『`) and backtick (`` `@role` ``) @mentions
    const cjk = cli(
      'board',
      'post',
      '--cwd',
      ws,
      '--from',
      'draft-checker',
      '--text',
      '请：@draft-writer-1、@draft-writer-2，以及`@lit-researcher`（@coordinator）复核！【@style-checker】',
      '--json'
    );
    assert.equal(cjk.status, 0, cjk.stderr);
    assert.deepEqual(cjk.json.to.sort(), ['coordinator', 'draft-writer-1', 'draft-writer-2', 'lit-researcher', 'style-checker']);

    const all = cli('board', 'read', '--cwd', ws, '--json').json;
    assert.deepEqual(all.map((e) => e.seq), [1, 2, 3, 4]);
    assert.equal(all[2].text.includes('预印本'), true);
    assert.deepEqual(cli('board', 'read', '--cwd', ws, '--since', '1', '--json').json.map((e) => e.seq), [2, 3, 4]);
    assert.deepEqual(cli('board', 'read', '--cwd', ws, '--for', 'coordinator', '--json').json.map((e) => e.seq), [2, 3, 4]);
    assert.deepEqual(cli('board', 'read', '--cwd', ws, '--for', 'lit-checker-1', '--json').json.map((e) => e.seq), [1]);
    assert.deepEqual(cli('board', 'read', '--cwd', ws, '--for', 'draft-writer-2', '--json').json.map((e) => e.seq), [4]);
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

  test('snapshot + ownership-audit: hard violations vs soft, revert & quarantine, CONTROL_PLANE_GLOBS vs .gstack coexistence', () => {
    const { ws, cli } = fixture();
    writeRel(ws, '.codex/hooks.json', '{"hooks":{}}\n');
    const snap = cli('snapshot', '--cwd', ws, '--json');
    assert.equal(snap.status, 0, snap.stderr);
    assert.ok(snap.json.backedUp >= 4, 'read-only zone + control-plane files are backed up');

    // Simulated shell-bypass writes during a lit-researcher wave
    writeRel(ws, 'inputs/review-comments.md', 'TAMPERED\n');
    writeRel(ws, '.codex/hooks.json', '{"hooks":{"tampered":true}}\n');
    fs.rmSync(path.join(ws, 'src', 'train.py'));
    writeRel(ws, 'inputs/injected.md', 'new\n');
    writeRel(ws, 'work/04-literature/cards/c1.json', '{"key":"c1"}');
    writeRel(ws, 'work/06-drafts/sections/sec-01.tex', 'oops\n');
    writeRel(ws, 'work/.scratch/tmp.txt', 'scratch\n');
    writeRel(ws, '.gstack/qa-reports/report.md', '# sibling swarm\n');
    cli('board', 'post', '--cwd', ws, '--from', 'lit-researcher-1', '--text', 'LIT_STATUS: READY_FOR_CHECK');

    const audit = cli('ownership-audit', '--cwd', ws, '--before', snap.json.file, '--roles', 'lit-researcher-1', '--json');
    assert.equal(audit.status, 1);
    const hard = audit.json.hardViolations.map((v) => `${v.change}:${v.rel}`).sort();
    assert.deepEqual(hard, [
      'added:inputs/injected.md',
      'deleted:src/train.py',
      'modified:.codex/hooks.json',
      'modified:inputs/review-comments.md',
    ]);
    assert.ok(!hard.some((h) => h.includes('.gstack/')), '.gstack/** must NOT be treated as HARD control-plane violation');
    assert.deepEqual(
      audit.json.softViolations.map((v) => v.rel).sort(),
      ['.gstack/qa-reports/report.md', 'work/06-drafts/sections/sec-01.tex']
    );

    const fixed = cli('ownership-audit', '--cwd', ws, '--before', snap.json.file, '--roles', 'lit-researcher', '--revert', '--json');
    assert.equal(fixed.status, 1, 'the run that reverts still reports the violations it found');
    assert.deepEqual(fixed.json.reverted.sort(), ['.codex/hooks.json', 'inputs/review-comments.md', 'src/train.py']);
    assert.deepEqual(fixed.json.quarantined, ['inputs/injected.md']);
    assert.equal(fs.readFileSync(path.join(ws, 'inputs', 'review-comments.md'), 'utf8'), 'R1: please clarify\n');
    assert.equal(fs.readFileSync(path.join(ws, '.codex', 'hooks.json'), 'utf8'), '{"hooks":{}}\n');
    assert.equal(fs.readFileSync(path.join(ws, 'src', 'train.py'), 'utf8'), 'print(1)\n');
    assert.ok(!fs.existsSync(path.join(ws, 'inputs', 'injected.md')));

    const afterAudit = cli('ownership-audit', '--cwd', ws, '--before', snap.json.file, '--roles', 'lit-researcher', '--json');
    assert.equal(afterAudit.json.hardViolations.length, 0);
    assert.equal(afterAudit.status, 0, 'soft violations alone do not fail non-strict audit');
    assert.equal(cli('ownership-audit', '--cwd', ws, '--before', snap.json.file, '--roles', 'lit-researcher', '--strict').status, 1);
    assert.equal(cli('ownership-audit', '--cwd', ws).status, 2);
  });

  test('snapshot --backup-work --keep + snapshot prune + ownership-audit --strict --revert-soft', () => {
    const { ws, cli } = fixture();
    writeRel(ws, 'work/06-drafts/sections/sec-01.tex', 'ORIGINAL_SEC1\n');
    writeRel(ws, 'work/06-drafts/sections/sec-02.tex', 'ORIGINAL_SEC2\n');

    // Take 4 snapshots with --keep 2 to verify auto-pruning keeps only 2 latest
    const snapFiles = [];
    for (let i = 0; i < 4; i++) {
      const s = cli('snapshot', '--cwd', ws, '--backup-work', '--keep', '2', '--json');
      assert.equal(s.status, 0, s.stderr);
      assert.ok(s.json.workBackedUp >= 2, 'work/ files backed up with --backup-work');
      snapFiles.push(s.json.file);
    }
    const snapDir = path.dirname(snapFiles[0]);
    const remainingAfterAuto = fs.readdirSync(snapDir).filter((f) => f.endsWith('.json'));
    assert.equal(remainingAfterAuto.length, 2, 'snapshot --keep 2 auto-prunes older snapshots');

    // Explicit `snapshot prune --keep 1` removes 1 more and reports { removed, kept, freedBytes }
    const pruned = cli('snapshot', 'prune', '--cwd', ws, '--keep', '1', '--json');
    assert.equal(pruned.status, 0, pruned.stderr);
    assert.equal(pruned.json.removed, 1);
    assert.equal(pruned.json.kept, 1);
    assert.ok(pruned.json.freedBytes > 0);
    const latestSnap = snapFiles[snapFiles.length - 1];

    // Simulate SOFT violations by `lit-researcher`: modify sec-01, delete sec-02, add sec-03
    writeRel(ws, 'work/06-drafts/sections/sec-01.tex', 'TAMPERED_BY_LIT\n');
    fs.rmSync(path.join(ws, 'work', '06-drafts', 'sections', 'sec-02.tex'));
    writeRel(ws, 'work/06-drafts/sections/sec-03.tex', 'ADDED_BY_LIT\n');

    const revSoft = cli(
      'ownership-audit',
      '--cwd',
      ws,
      '--before',
      latestSnap,
      '--roles',
      'lit-researcher',
      '--strict',
      '--revert-soft',
      '--json'
    );
    assert.equal(revSoft.status, 1, '--strict fails when SOFT violations occurred');
    assert.equal(revSoft.json.softViolations.length, 3);
    assert.deepEqual(revSoft.json.reverted.sort(), ['work/06-drafts/sections/sec-01.tex', 'work/06-drafts/sections/sec-02.tex']);
    assert.deepEqual(revSoft.json.quarantined, ['work/06-drafts/sections/sec-03.tex']);
    assert.deepEqual(revSoft.json.unrecoverable, []);
    assert.equal(fs.readFileSync(path.join(ws, 'work', '06-drafts', 'sections', 'sec-01.tex'), 'utf8'), 'ORIGINAL_SEC1\n');
    assert.equal(fs.readFileSync(path.join(ws, 'work', '06-drafts', 'sections', 'sec-02.tex'), 'utf8'), 'ORIGINAL_SEC2\n');
    assert.ok(!fs.existsSync(path.join(ws, 'work', '06-drafts', 'sections', 'sec-03.tex')));

    // After --revert-soft, a follow-up --strict audit is 100% CLEAN
    const clean = cli('ownership-audit', '--cwd', ws, '--before', latestSnap, '--roles', 'lit-researcher', '--strict', '--json');
    assert.equal(clean.status, 0, JSON.stringify(clean.json));
    assert.equal(clean.json.ok, true);
  });

  test('ownership-audit detects symlink/NTFS junction HARD violations (unlinks safely) and active-run.json tamper', () => {
    const { root, ws, cli } = fixture();
    assert.equal(cli('run', 'start', '--cwd', ws, '--host', 'codex', '--mode', 'bib-audit').status, 0);

    const snap = cli('snapshot', '--cwd', ws, '--json');
    assert.equal(snap.status, 0, snap.stderr);
    assert.equal(snap.json.runActive, true, 'snapshot records runActive: true');

    // 1. Tamper with active-run.json (delete it while run is active)
    fs.rmSync(path.join(ws, `.${SLUG}`, 'active-run.json'));

    // 2. Plant a directory symlink / Windows NTFS junction pointing to an outside target
    const outsideTarget = path.join(root, 'outside-target');
    writeRel(outsideTarget, 'precious.txt', 'DO_NOT_DELETE\n');
    const linkPath = path.join(ws, 'work', '06-drafts', 'evil-link');
    fs.mkdirSync(path.dirname(linkPath), { recursive: true });
    fs.symlinkSync(outsideTarget, linkPath, DIR_LINK_TYPE);

    const audit = cli('ownership-audit', '--cwd', ws, '--before', snap.json.file, '--roles', 'draft-writer', '--revert', '--json');
    assert.equal(audit.status, 1);
    assert.equal(audit.json.controlPlaneTamper.length, 1);
    assert.equal(audit.json.controlPlaneTamper[0].rel, `.${SLUG}/active-run.json`);
    assert.ok(audit.json.hardViolations.some((v) => v.rel === `.${SLUG}/active-run.json`), 'active-run.json deletion is HARD violation');
    assert.ok(audit.json.hardViolations.some((v) => v.change === 'symlink' && v.rel === 'work/06-drafts/evil-link'), 'junction/symlink is HARD violation');
    assert.ok(audit.json.quarantined.includes('work/06-drafts/evil-link'), 'symlink/junction unlinked on --revert');
    assert.ok(!fs.existsSync(linkPath), 'evil symlink/junction removed');
    assert.equal(fs.readFileSync(path.join(outsideTarget, 'precious.txt'), 'utf8'), 'DO_NOT_DELETE\n', 'unlinking junction never touches target contents');
  });

  test('workspace-hooks dispatcher (--host codex install/status/uninstall/remove + Phase-2 & unknown host exit 2)', () => {
    const { ws, cli } = fixture();
    const beforeSt = cli('workspace-hooks', 'status', '--cwd', ws, '--host', 'codex', '--json');
    assert.equal(beforeSt.status, 0);
    assert.equal(beforeSt.json.installed, false);

    const inst = cli('workspace-hooks', 'install', '--cwd', ws, '--host', 'codex', '--pin-node', '--json');
    assert.equal(inst.status, 0, inst.stderr);
    assert.equal(inst.json.host, 'codex');
    assert.deepEqual(inst.json.events, ['PreToolUse', 'UserPromptSubmit', 'SubagentStart', 'SubagentStop', 'Stop']);
    assert.match(inst.json.gitignoreHint, /\.gitignore/);
    const hooksDoc = JSON.parse(fs.readFileSync(path.join(ws, '.codex', 'hooks.json'), 'utf8'));
    const pre = hooksDoc.hooks.PreToolUse[0];
    assert.equal(pre.matcher, 'Bash|apply_patch|Edit|Write|swarm|mcp__.*__swarm');
    assert.equal(pre.hooks[0].statusMessage, CODEX_HOOK_MARKER);
    assert.match(pre.hooks[0].commandWindows, /^& '.*' '.*hook-entry\.mjs' --host codex --event pre-tool$/);

    const afterSt = cli('workspace-hooks', 'status', '--cwd', ws, '--host', 'codex', '--json');
    assert.equal(afterSt.status, 0);
    assert.equal(afterSt.json.installed, true);
    assert.deepEqual(afterSt.json.events, ['PreToolUse', 'UserPromptSubmit', 'SubagentStart', 'SubagentStop', 'Stop']);

    // `uninstall` alias works identically to `remove`
    const un = cli('workspace-hooks', 'uninstall', '--cwd', ws, '--host', 'codex', '--json');
    assert.equal(un.status, 0);
    assert.equal(un.json.removed, true);
    assert.ok(!fs.existsSync(path.join(ws, '.codex', 'hooks.json')));

    // Phase-2 reserved & unknown hosts return exit 2
    const phase2 = cli('workspace-hooks', 'install', '--cwd', ws, '--host', 'cursor');
    assert.equal(phase2.status, 2);
    assert.match(phase2.stderr, /Phase 2/);
    const unknown = cli('workspace-hooks', 'install', '--cwd', ws, '--host', 'kimi');
    assert.equal(unknown.status, 2);
    assert.match(unknown.stderr, /unsupported --host/);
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
