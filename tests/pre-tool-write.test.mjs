/**
 * Direct process-level tests for plugin/hooks/pre-tool-write.mjs:
 * argument key variants (Path / path / TargetFile / file_path / quoted path), empty-path fast allow,
 * Append flag forwarding, and fail-closed vs fail-open behavior on malformed stdin JSON.
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import * as path from 'node:path';
import { describe, test } from 'node:test';
import {
  PLUGIN_DIR,
  PRE_TOOL_HOOK,
  SLUG,
  isolatedHookEnv,
  makeTmpDir,
  rmrf,
  runNodeHook,
  workerSteps,
  writeRel,
  writeTranscript,
} from './helpers/swarm-fixtures.mjs';

const HOOK_REL_REF = '../plugin/hooks/pre-tool-write.mjs';

function runRawStdin(rawStdin, envExtra = {}) {
  const r = spawnSync(process.execPath, [PRE_TOOL_HOOK], {
    input: rawStdin,
    encoding: 'utf8',
    env: isolatedHookEnv(envExtra),
  });
  assert.equal(r.status, 0, `pre-tool-write exited ${r.status}: ${r.stderr}`);
  return JSON.parse((r.stdout || '{}').trim());
}

describe(`PreToolUse hook (${HOOK_REL_REF})`, () => {
  test('extracts target path across Path, path, TargetFile, file_path and strips surrounding quotes', () => {
    const tmp = makeTmpDir('aps-ptw-keys-');
    const stateDir = path.join(tmp, 'state');
    try {
      const t = writeTranscript(path.join(tmp, 'dc.jsonl'), workerSteps('draft-checker'));
      const env = { PLUGIN_ROOT: PLUGIN_DIR, PLUGIN_DATA: stateDir };
      const forbidden = path.join(tmp, 'work', '06-drafts', 'sections', 'sec-01-intro.tex');

      for (const args of [
        { Path: forbidden },
        { path: forbidden },
        { TargetFile: forbidden },
        { file_path: `"${forbidden}"` },
      ]) {
        const res = runNodeHook(
          PRE_TOOL_HOOK,
          { conversationId: 'conv-ptw-1', transcriptPath: t, cwd: tmp, toolCall: { name: 'write_file', args } },
          env
        );
        assert.equal(res.decision, 'deny', `expected deny for args=${JSON.stringify(args)}`);
      }
    } finally {
      rmrf(tmp);
    }
  });

  test('allows empty or missing target path without crashing', () => {
    const tmp = makeTmpDir('aps-ptw-empty-');
    const stateDir = path.join(tmp, 'state');
    try {
      const env = { PLUGIN_ROOT: PLUGIN_DIR, PLUGIN_DATA: stateDir };
      const r1 = runNodeHook(PRE_TOOL_HOOK, { conversationId: 'conv-e1', cwd: tmp, toolCall: { name: 'write_file', args: {} } }, env);
      assert.equal(r1.decision, 'allow');
      const r2 = runRawStdin('', env);
      assert.equal(r2.decision, 'allow');
    } finally {
      rmrf(tmp);
    }
  });

  test('forwards Append: true on progress-ledger.jsonl writes and denies non-owners', () => {
    const tmp = makeTmpDir('aps-ptw-append-');
    const stateDir = path.join(tmp, 'state');
    try {
      const env = { PLUGIN_ROOT: PLUGIN_DIR, PLUGIN_DATA: stateDir };
      writeRel(tmp, `.${SLUG}/ownership.json`, {
        'critic-checker': { allow: ['work/blackboard/progress-ledger.jsonl'], deny: [] },
        'draft-writer': { allow: ['work/06-drafts/sections/**'], deny: [] },
      });
      const ledger = path.join(tmp, 'work', 'blackboard', 'progress-ledger.jsonl');

      const okT = writeTranscript(path.join(tmp, 'cc.jsonl'), workerSteps('critic-checker'));
      const ok = runNodeHook(
        PRE_TOOL_HOOK,
        {
          conversationId: 'conv-cc',
          transcriptPath: okT,
          cwd: tmp,
          tool_call: { name: 'write_file', arguments: { Path: ledger, Append: true } },
        },
        env
      );
      assert.equal(ok.decision, 'allow');

      const badT = writeTranscript(path.join(tmp, 'dw.jsonl'), workerSteps('draft-writer-1'));
      const bad = runNodeHook(
        PRE_TOOL_HOOK,
        {
          conversationId: 'conv-dw',
          transcriptPath: badT,
          cwd: tmp,
          tool_call: { name: 'write_file', arguments: { Path: ledger, Append: true } },
        },
        env
      );
      assert.equal(bad.decision, 'deny');
    } finally {
      rmrf(tmp);
    }
  });

  test('malformed JSON fails open when no guard is active, fails closed when ownership.json exists in cwd', () => {
    const tmp = makeTmpDir('aps-ptw-failclosed-');
    const stateDir = path.join(tmp, 'state');
    try {
      const env = { PLUGIN_ROOT: PLUGIN_DIR, PLUGIN_DATA: stateDir };
      const openRes = spawnSync(process.execPath, [PRE_TOOL_HOOK], {
        cwd: tmp,
        input: '{ broken json',
        encoding: 'utf8',
        env: isolatedHookEnv(env),
      });
      assert.equal(openRes.status, 0);
      assert.equal(JSON.parse(openRes.stdout.trim()).decision, 'allow');

      writeRel(tmp, `.${SLUG}/ownership.json`, '{}');
      const closedRes = spawnSync(process.execPath, [PRE_TOOL_HOOK], {
        cwd: tmp,
        input: '{ broken json',
        encoding: 'utf8',
        env: isolatedHookEnv(env),
      });
      assert.equal(closedRes.status, 0);
      const parsed = JSON.parse(closedRes.stdout.trim());
      assert.equal(parsed.decision, 'deny');
      assert.match(parsed.reason, /fail closed/i);
    } finally {
      rmrf(tmp);
    }
  });

  test('JSON-serialized string arguments (CSO #70): intercepts forbidden paths and fails closed on malformed strings for active workers', () => {
    const tmp = makeTmpDir('aps-ptw-strargs-');
    const stateDir = path.join(tmp, 'state');
    try {
      const env = { PLUGIN_ROOT: PLUGIN_DIR, PLUGIN_DATA: stateDir };
      const checkerT = writeTranscript(path.join(tmp, 'dc.jsonl'), workerSteps('draft-checker'));
      const forbidden = path.join(tmp, 'work', '06-drafts', 'sections', 'sec-01-intro.tex');
      const allowedAudit = path.join(tmp, 'work', '06-drafts', 'audit', 'sec-01-check.md');

      // 1. Valid JSON string in `arguments` targeting a forbidden path -> MUST deny (never slip through pickPath!)
      const denyStr = runNodeHook(
        PRE_TOOL_HOOK,
        {
          conversationId: 'conv-str-1',
          transcriptPath: checkerT,
          cwd: tmp,
          toolCall: { name: 'edit_file', arguments: JSON.stringify({ Path: forbidden }) },
        },
        env
      );
      assert.equal(denyStr.decision, 'deny');
      assert.match(denyStr.reason, /draft-checker/);

      // 2. Valid JSON string in `args` targeting an allowed audit path -> allow
      const allowStr = runNodeHook(
        PRE_TOOL_HOOK,
        {
          conversationId: 'conv-str-1',
          transcriptPath: checkerT,
          cwd: tmp,
          toolCall: { name: 'write_file', args: JSON.stringify({ Path: allowedAudit }) },
        },
        env
      );
      assert.equal(allowStr.decision, 'allow');

      // 3. Malformed / non-object JSON string in `arguments` for an active worker transcript (even without ownership.json) -> fail closed deny!
      for (const badArgs of ['{not-valid-json', '[1, 2, 3]', '"just-a-string"']) {
        const res = runNodeHook(
          PRE_TOOL_HOOK,
          {
            conversationId: 'conv-str-bad',
            transcriptPath: checkerT,
            cwd: tmp,
            toolCall: { name: 'write_file', arguments: badArgs },
          },
          env
        );
        assert.equal(res.decision, 'deny', `expected fail-closed deny for arguments=${badArgs}`);
        assert.match(res.reason, /fail closed/i);
      }

      // 4. Malformed JSON string in `arguments` for an unrelated non-swarm session -> fail open allow
      const openUnrelated = runNodeHook(
        PRE_TOOL_HOOK,
        { conversationId: 'conv-unrelated', cwd: tmp, toolCall: { name: 'write_file', arguments: '{not-valid-json' } },
        env
      );
      assert.equal(openUnrelated.decision, 'allow');
    } finally {
      rmrf(tmp);
    }
  });
});
