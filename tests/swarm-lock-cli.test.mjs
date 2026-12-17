/**
 * Direct process-level tests for plugin/hooks/swarm-lock-cli.mjs:
 * set / list / check / clear / freeze-session / unfreeze-session, prototype-pollution safe flag parsing,
 * and Phase 1 `--host` state-root alignment + `APS_SESSION_ID` / `CLAUDE_SESSION_ID` session fallback.
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, test } from 'node:test';
import { LOCK_CLI, PLUGIN_DIR, SLUG, isolatedHookEnv, makeTmpDir, rmrf } from './helpers/swarm-fixtures.mjs';

const CLI_REL_REF = '../plugin/hooks/swarm-lock-cli.mjs';

function runLockCli(args, stateDir, cwd, extraEnv = {}) {
  return spawnSync(process.execPath, [LOCK_CLI, ...args], {
    cwd,
    encoding: 'utf8',
    env: isolatedHookEnv({ PLUGIN_ROOT: PLUGIN_DIR, PLUGIN_DATA: stateDir, ...extraEnv }),
  });
}

describe(`swarm-lock-cli (${CLI_REL_REF})`, () => {
  test('set, list, check and clear explicit conversation locks', () => {
    const tmp = makeTmpDir('aps-lockcli-');
    const stateDir = path.join(tmp, 'state');
    const cwd = path.join(tmp, 'proj');
    fs.mkdirSync(cwd, { recursive: true });
    try {
      const set = runLockCli(
        ['set', '--id', 'conv-1', '--worker', 'draft-writer-1', '--allow', 'work/06-drafts/sections/**', '--deny', 'work/**/audit/**', '--cwd', cwd],
        stateDir,
        cwd
      );
      assert.equal(set.status, 0, set.stderr);
      assert.match(set.stdout, /SWARM_LOCK_SET/);

      const list = runLockCli(['list'], stateDir, cwd);
      assert.equal(list.status, 0);
      assert.match(list.stdout, /conv-1\s+worker=draft-writer-1/);

      const okCheck = runLockCli(['check', '--id', 'conv-1', '--file', path.join(cwd, 'work/06-drafts/sections/sec-01.tex'), '--cwd', cwd], stateDir, cwd);
      assert.equal(okCheck.status, 0);
      assert.equal(JSON.parse(okCheck.stdout.trim()).allowed, true);

      const badCheck = runLockCli(['check', '--id', 'conv-1', '--file', path.join(cwd, 'work/06-drafts/audit/check.md'), '--cwd', cwd], stateDir, cwd);
      assert.equal(badCheck.status, 1);
      assert.equal(JSON.parse(badCheck.stdout.trim()).allowed, false);

      const clear = runLockCli(['clear', '--id', 'conv-1'], stateDir, cwd);
      assert.equal(clear.status, 0);
      assert.match(clear.stdout, /SWARM_LOCK_CLEARED/);

      const emptyList = runLockCli(['list'], stateDir, cwd);
      assert.match(emptyList.stdout, /none/);
    } finally {
      rmrf(tmp);
    }
  });

  test('--host aligns non-Antigravity hosts to neutralStateRoot, preserves Antigravity PLUGIN_DATA, rejects unknown host, and supports APS_SESSION_ID/CLAUDE_SESSION_ID fallback', () => {
    const tmp = makeTmpDir('aps-lockcli-host-');
    const agyData = path.join(tmp, 'agy-data');
    const fakeHome = path.join(tmp, 'home');
    const cwd = path.join(tmp, 'proj');
    fs.mkdirSync(fakeHome, { recursive: true });
    fs.mkdirSync(cwd, { recursive: true });
    try {
      // Unknown --host exits 2
      const badHost = runLockCli(['list', '--host', 'kimi'], agyData, cwd, { HOME: fakeHome, USERPROFILE: fakeHome });
      assert.equal(badHost.status, 2);
      assert.match(badHost.stderr, /unknown --host/);

      // Non-Antigravity host (--host claude-code) writes to neutralStateRoot (~/.accept-paper-swarm/state/<slug>/locks)
      // and honors CLAUDE_SESSION_ID when --id is omitted
      const ccSet = runLockCli(
        ['set', '--host', 'claude-code', '--allow', 'work/06-drafts/sections/**', '--cwd', cwd],
        agyData,
        cwd,
        { HOME: fakeHome, USERPROFILE: fakeHome, CLAUDE_SESSION_ID: 'cc-sess-42' }
      );
      assert.equal(ccSet.status, 0, ccSet.stderr);
      const expectedNeutral = path.join(fakeHome, '.accept-paper-swarm', 'state', SLUG, 'locks', 'cc-sess-42.json');
      assert.ok(fs.existsSync(expectedNeutral), `lock written to neutralStateRoot: ${expectedNeutral}`);
      assert.ok(!fs.existsSync(path.join(agyData, 'locks', 'cc-sess-42.json')), 'Antigravity PLUGIN_DATA untouched');

      // APS_SESSION_ID fallback with --host codex
      const cxSet = runLockCli(
        ['set', '--host', 'codex', '--allow', 'work/04-literature/**', '--cwd', cwd],
        agyData,
        cwd,
        { HOME: fakeHome, USERPROFILE: fakeHome, APS_SESSION_ID: 'aps-sess-99' }
      );
      assert.equal(cxSet.status, 0, cxSet.stderr);
      assert.ok(fs.existsSync(path.join(fakeHome, '.accept-paper-swarm', 'state', SLUG, 'locks', 'aps-sess-99.json')));

      // --host antigravity preserves PLUGIN_DATA (zero regression)
      const agSet = runLockCli(
        ['set', '--host', 'antigravity', '--id', 'ag-1', '--allow', 'work/**', '--cwd', cwd],
        agyData,
        cwd,
        { HOME: fakeHome, USERPROFILE: fakeHome }
      );
      assert.equal(agSet.status, 0, agSet.stderr);
      assert.ok(fs.existsSync(path.join(agyData, 'locks', 'ag-1.json')));
    } finally {
      rmrf(tmp);
    }
  });

  test('parseSafeFlags ignores __proto__, constructor and prototype flags without crashing or polluting', () => {
    const tmp = makeTmpDir('aps-lockcli-safe-');
    const stateDir = path.join(tmp, 'state');
    try {
      const res = runLockCli(
        ['freeze-session', '--session', 'sess-safe', '--dir', tmp, '--__proto__', 'evil', '--constructor', 'bad', '--prototype', 'worse'],
        stateDir,
        tmp
      );
      assert.equal(res.status, 0, res.stderr);
      assert.match(res.stdout, /SESSION_FREEZE_SET/);

      const unfreeze = runLockCli(['unfreeze-session', '--all'], stateDir, tmp);
      assert.equal(unfreeze.status, 0);
      assert.match(unfreeze.stdout, /SESSION_FREEZE_CLEARED/);
    } finally {
      rmrf(tmp);
    }
  });

  test('missing required flags exit with code 2', () => {
    const tmp = makeTmpDir('aps-lockcli-err-');
    const stateDir = path.join(tmp, 'state');
    try {
      assert.equal(runLockCli(['set'], stateDir, tmp).status, 2);
      assert.equal(runLockCli(['clear'], stateDir, tmp).status, 2);
      assert.equal(runLockCli(['freeze-session'], stateDir, tmp).status, 2);
      assert.equal(runLockCli(['unfreeze-session'], stateDir, tmp).status, 2);
    } finally {
      rmrf(tmp);
    }
  });
});
