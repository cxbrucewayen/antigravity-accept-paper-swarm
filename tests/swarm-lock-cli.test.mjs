/**
 * Direct process-level tests for plugin/hooks/swarm-lock-cli.mjs:
 * set / list / check / clear / freeze-session / unfreeze-session and prototype-pollution safe flag parsing.
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, test } from 'node:test';
import { LOCK_CLI, PLUGIN_DIR, isolatedHookEnv, makeTmpDir, rmrf } from './helpers/swarm-fixtures.mjs';

const CLI_REL_REF = '../plugin/hooks/swarm-lock-cli.mjs';

function runLockCli(args, stateDir, cwd) {
  return spawnSync(process.execPath, [LOCK_CLI, ...args], {
    cwd,
    encoding: 'utf8',
    env: isolatedHookEnv({ PLUGIN_ROOT: PLUGIN_DIR, PLUGIN_DATA: stateDir }),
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
