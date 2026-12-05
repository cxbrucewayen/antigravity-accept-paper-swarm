/**
 * Multi-host core (v1.5.0): host profiles, identity chain, Codex apply_patch parsing, host-neutral write
 * decisions, text delivery gate, unified hook entry for Claude Code / Codex / Gemini CLI, and the v1.5.0
 * kernel fixes (per-transcript stop-gate records, role-cache-safe `clear --all`, bundle slug fallback).
 */
import { after, afterEach, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  EXPECTED_ROLES,
  HOOKS_DIR,
  LOCK_CLI,
  ROLE_DELIVERY_FIXTURES,
  SLUG,
  isolatedHookEnv,
  makeTmpDir,
  materialize,
  rmrf,
  step,
  workerSteps,
  writeRel,
  writeTranscript,
} from './helpers/swarm-fixtures.mjs';
import { parseApplyPatchTargets } from '../plugin/hooks/adapters/apply-patch.mjs';
import { agentNameForRole, normalizeHost, roleFromAgentType } from '../plugin/hooks/core/host-profile.mjs';
import {
  lookupSessionRole,
  normalizeRoleValue,
  registerSessionRole,
  resolveIdentity,
  unregisterSessionRole,
} from '../plugin/hooks/core/identity.mjs';
import { isRunActive, startRun, stopRun } from '../plugin/hooks/core/run-state.mjs';
import {
  atomicWriteJson,
  buildDefaultOwnership,
  evaluateRoleAgnosticWrite,
  evaluateSessionGuards,
  evaluateWorkerWrite,
} from '../plugin/hooks/lib-swarm-scope.mjs';
import { ROLE_CONTRACTS, evaluateDeliveryText, evaluateStopContract } from '../plugin/hooks/stop-gate.mjs';
import { runHook } from '../plugin/hooks/hook-entry.mjs';

const HOOK_ENTRY = path.join(HOOKS_DIR, 'hook-entry.mjs');
const LIB_URL = new URL('../plugin/hooks/lib-swarm-scope.mjs', import.meta.url).href;

const tmpRoots = [];
const savedEnv = {};
const ENV_KEYS = ['SWARM_STATE_ROOT', 'SWARM_PLUGIN_SLUG', 'PLUGIN_DATA', 'APS_ROLE'];
let ws;
let stateDir;

function makeWorkspace({ ownership = true } = {}) {
  const root = makeTmpDir('aps-mh-');
  tmpRoots.push(root);
  const w = path.join(root, 'ws');
  fs.mkdirSync(path.join(w, 'inputs'), { recursive: true });
  if (ownership) atomicWriteJson(path.join(w, `.${SLUG}`, 'ownership.json'), buildDefaultOwnership());
  return { root, ws: w, state: path.join(root, 'state') };
}

beforeEach(() => {
  for (const k of ENV_KEYS) savedEnv[k] = process.env[k];
  const fx = makeWorkspace();
  ws = fx.ws;
  stateDir = fx.state;
  process.env.SWARM_STATE_ROOT = stateDir;
  delete process.env.SWARM_PLUGIN_SLUG;
  delete process.env.PLUGIN_DATA;
  delete process.env.APS_ROLE;
});

afterEach(() => {
  for (const k of ENV_KEYS) {
    if (savedEnv[k] === undefined) delete process.env[k];
    else process.env[k] = savedEnv[k];
  }
});

after(() => {
  for (const r of tmpRoots) rmrf(r);
});

function hook(host, event, payload) {
  const out = runHook({ host, event, payload, env: process.env });
  assert.equal(out.exitCode, 0);
  return out.stdout ? JSON.parse(out.stdout) : {};
}

describe('host profiles & identity', () => {
  test('normalizeHost accepts canonical ids and aliases', () => {
    assert.equal(normalizeHost('claude'), 'claude-code');
    assert.equal(normalizeHost('GPT'), 'codex');
    assert.equal(normalizeHost('gemini'), 'gemini-cli');
    assert.equal(normalizeHost('agy'), 'antigravity');
    assert.equal(normalizeHost('kimi'), null);
  });

  test('roleFromAgentType recovers roles from every agent_type spelling and rejects foreign agents', () => {
    for (const role of EXPECTED_ROLES) {
      assert.equal(roleFromAgentType(agentNameForRole(role)), role);
      assert.equal(roleFromAgentType(`${SLUG}:${agentNameForRole(role)}`), role);
    }
    assert.equal(roleFromAgentType('plugin:sub:aps-draft-writer-2'), 'draft-writer-2');
    assert.equal(roleFromAgentType('aps_draft_writer'), 'draft-writer', 'Codex-style underscore agent names');
    assert.equal(roleFromAgentType('Explore'), null);
    assert.equal(roleFromAgentType('aps-not-a-role'), null);
    assert.equal(roleFromAgentType(undefined), null);
  });

  test('normalizeRoleValue validates roles, shards and coordinator', () => {
    assert.equal(normalizeRoleValue('@Draft-Writer-2'), 'draft-writer-2');
    assert.equal(normalizeRoleValue('coordinator'), 'coordinator');
    assert.equal(normalizeRoleValue('pm-lead'), null);
    assert.equal(normalizeRoleValue('../etc'), null);
  });

  test('resolveIdentity precedence: APS_ROLE > session registry > agent_type > Claude main thread > unknown', () => {
    registerSessionRole({ sessionId: 's-reg', role: 'lit-checker', host: 'gemini' });
    assert.equal(lookupSessionRole('s-reg'), 'lit-checker');

    const env = { ...process.env, APS_ROLE: 'draft-writer-3' };
    assert.deepEqual(resolveIdentity({ host: 'codex', env, sessionId: 's-reg', agentType: 'aps-lit-checker' }), {
      kind: 'worker',
      role: 'draft-writer-3',
      source: 'env',
    });
    assert.equal(resolveIdentity({ host: 'gemini-cli', sessionId: 's-reg' }).role, 'lit-checker');
    assert.equal(resolveIdentity({ host: 'claude-code', sessionId: 'other', agentType: 'aps-sim-critic' }).role, 'sim-critic');
    assert.equal(resolveIdentity({ host: 'claude-code', sessionId: 'other', agentType: 'Explore' }).kind, 'other-agent');
    assert.equal(resolveIdentity({ host: 'claude-code', sessionId: 'other' }).kind, 'coordinator');
    assert.equal(resolveIdentity({ host: 'codex', sessionId: 'other' }).kind, 'unknown');
    assert.equal(resolveIdentity({ host: 'codex', env: { ...process.env, APS_ROLE: 'coordinator' } }).kind, 'coordinator');

    assert.equal(unregisterSessionRole({ sessionId: 's-reg' }), true);
    assert.equal(lookupSessionRole('s-reg'), null);
    assert.throws(() => registerSessionRole({ sessionId: 'x', role: 'hacker' }), /invalid role/);
  });

  test('active-run marker lifecycle', () => {
    assert.equal(isRunActive(ws), false);
    const { file } = startRun({ cwd: ws, host: 'codex', mode: 'bib-audit' });
    assert.ok(fs.existsSync(file));
    assert.equal(isRunActive(ws), true);
    assert.equal(stopRun({ cwd: ws }).stopped, true);
    assert.equal(isRunActive(ws), false);
  });
});

describe('Codex apply_patch parsing', () => {
  test('extracts add/update/move/delete targets in order from string and argv forms', () => {
    const patch = [
      '*** Begin Patch',
      '*** Add File: work/04-literature/cards/a.json',
      '+{}',
      '*** Update File: src/model.py',
      '*** Move to: src/model_v2.py',
      '@@',
      '-x',
      '+y',
      '*** Delete File: inputs/old.md',
      '*** End Patch',
    ].join('\n');
    const expected = [
      { path: 'work/04-literature/cards/a.json', op: 'write' },
      { path: 'src/model.py', op: 'write' },
      { path: 'src/model_v2.py', op: 'write' },
      { path: 'inputs/old.md', op: 'delete' },
    ];
    assert.deepEqual(parseApplyPatchTargets(patch), expected);
    assert.deepEqual(parseApplyPatchTargets(['apply_patch', patch]), expected);
    assert.deepEqual(parseApplyPatchTargets('echo hello'), []);
  });
});

describe('host-neutral write decisions', () => {
  test('evaluateWorkerWrite enforces invariants and ownership.json, allows the workspace scratch area', () => {
    assert.equal(evaluateWorkerWrite({ role: 'draft-writer-2', filePath: 'work/06-drafts/sections/sec-02.tex', cwd: ws }).allowed, true);
    const checker = evaluateWorkerWrite({ role: 'draft-checker', filePath: 'work/06-drafts/sections/sec-02.tex', cwd: ws });
    assert.equal(checker.allowed, false);
    assert.match(checker.reason, /Invariant III/);
    const bib = evaluateWorkerWrite({ role: 'draft-writer', filePath: 'work/06-drafts/refs.bib', cwd: ws });
    assert.match(bib.reason, /Invariant II/);
    const outside = evaluateWorkerWrite({ role: 'lit-researcher', filePath: 'work/06-drafts/sections/x.tex', cwd: ws });
    assert.equal(outside.allowed, false);
    for (const role of ['pdf-checker', 'deai-checker', 'lit-researcher']) {
      assert.equal(evaluateWorkerWrite({ role, filePath: 'work/.scratch/pdf-verify/page_001.png', cwd: ws }).allowed, true, role);
    }
    const state = evaluateWorkerWrite({ role: 'lit-researcher', filePath: path.join(stateDir, 'locks', 'x.json'), cwd: ws });
    assert.match(state.reason, /control-plane state/);
  });

  test('evaluateRoleAgnosticWrite binds every agent to Invariant I and the template guard only', () => {
    for (const rel of ['inputs/review.md', 'src/train.py', 'data/x.csv', `.${SLUG}/ownership.json`, 'work/09-revisions/baseline/a.tex']) {
      assert.equal(evaluateRoleAgnosticWrite({ filePath: rel, cwd: ws }).allowed, false, rel);
    }
    assert.match(evaluateRoleAgnosticWrite({ filePath: 'work/07-latex/pass-a/build/neurips.sty', cwd: ws }).reason, /Template Guard/);
    for (const rel of ['work/06-drafts/sections/a.tex', 'work/04-literature/references.bib', 'work/.scratch/a.png']) {
      assert.equal(evaluateRoleAgnosticWrite({ filePath: rel, cwd: ws }).allowed, true, rel);
    }
  });

  test('evaluateSessionGuards honors freezes and explicit locks keyed by host session id', () => {
    fs.mkdirSync(path.join(stateDir, 'freeze-sessions'), { recursive: true });
    fs.writeFileSync(path.join(stateDir, 'freeze-sessions', 'sess-f.txt'), path.join(ws, 'work') + '\n');
    assert.equal(evaluateSessionGuards({ conversationId: 'sess-f', filePath: 'work/a.md', cwd: ws }), null);
    assert.match(evaluateSessionGuards({ conversationId: 'sess-f', filePath: 'README.md', cwd: ws }).reason, /session-freeze/);
    fs.mkdirSync(path.join(stateDir, 'locks'), { recursive: true });
    fs.writeFileSync(path.join(stateDir, 'locks', 'sess-l.json'), JSON.stringify({ worker: 'w', cwd: ws, allow: ['notes/**'], deny: [] }));
    assert.equal(evaluateSessionGuards({ conversationId: 'sess-l', filePath: 'notes/a.md', cwd: ws }).allowed, true);
    assert.equal(evaluateSessionGuards({ conversationId: 'sess-l', filePath: 'work/a.md', cwd: ws }).allowed, false);
    assert.equal(evaluateSessionGuards({ conversationId: 'no-such', filePath: 'work/a.md', cwd: ws }), null);
  });
});

describe('text delivery gate (evaluateDeliveryText)', () => {
  test('matches ROLE_CONTRACTS for all 18 roles: token + artifacts pass, missing artifacts block', () => {
    assert.equal(Object.keys(ROLE_CONTRACTS).length, 18);
    for (const role of EXPECTED_ROLES) {
      const fx = ROLE_DELIVERY_FIXTURES[role];
      const empty = makeWorkspace({ ownership: false });
      const blocked = evaluateDeliveryText({ role, text: `${fx.token} delivered`, cwd: empty.ws });
      assert.equal(blocked.ok, false, `${role} must block without artifacts`);
      assert.match(blocked.reason, /DELIVERY_CONTRACT_UNMET/);
      materialize(empty.ws, fx.files);
      const ok = evaluateDeliveryText({ role, text: `${fx.token} delivered`, cwd: empty.ws });
      assert.equal(ok.ok, true, `${role}: ${ok.reason || ''}`);
    }
  });

  test('missing token blocks; escalation, BLOCKED and questions pass; [ticket] requires a ticket file', () => {
    assert.match(evaluateDeliveryText({ role: 'lit-checker', text: 'done', cwd: ws }).reason, /missing explicit status token/);
    assert.equal(evaluateDeliveryText({ role: 'lit-checker', text: '[escalate] NEEDS_INPUT', cwd: ws }).ok, true);
    assert.equal(evaluateDeliveryText({ role: 'draft-writer', text: 'DRAFT_STATUS: BLOCKED', cwd: ws }).ok, true);
    assert.equal(evaluateDeliveryText({ role: 'draft-writer', text: 'Which venue should I target?', cwd: ws }).ok, true);
    assert.equal(evaluateDeliveryText({ role: 'draft-writer', text: '[ticket] @lit-researcher missing cite', cwd: ws }).ok, false);
    writeRel(ws, 'work/blackboard/tickets/draft-writer-1-t1.json', '{"ticket_id":"t1"}');
    assert.equal(evaluateDeliveryText({ role: 'draft-writer', text: '[ticket] @lit-researcher missing cite', cwd: ws }).ok, true);
    assert.equal(evaluateDeliveryText({ role: 'monitor', text: '', cwd: ws }).ok, true);
  });
});

describe('unified hook entry (runHook)', () => {
  test('Claude Code: role write lock via agent_type, coordinator untouched, deny uses permissionDecision', () => {
    const base = { session_id: 'c1', cwd: ws, hook_event_name: 'PreToolUse', tool_name: 'Write' };
    const denied = hook('claude-code', 'pre-tool', { ...base, tool_input: { file_path: 'work/06-drafts/sections/a.tex' }, agent_type: `${SLUG}:aps-draft-checker` });
    assert.equal(denied.hookSpecificOutput.permissionDecision, 'deny');
    assert.match(denied.hookSpecificOutput.permissionDecisionReason, /Invariant III/);
    assert.deepEqual(hook('claude-code', 'pre-tool', { ...base, tool_input: { file_path: 'work/06-drafts/sections/a.tex' }, agent_type: 'aps-draft-writer' }), {});
    assert.deepEqual(hook('claude-code', 'pre-tool', { ...base, tool_input: { file_path: 'inputs/notes.md' } }), {});
    assert.deepEqual(hook('claude-code', 'pre-tool', { ...base, tool_input: { file_path: 'inputs/notes.md' }, agent_type: 'Explore' }), {});
    const nb = hook('claude-code', 'pre-tool', { ...base, tool_name: 'NotebookEdit', tool_input: { notebook_path: 'src/a.ipynb' }, agent_type: 'aps-asset-organizer' });
    assert.match(nb.hookSpecificOutput.permissionDecisionReason, /Invariant I/);
  });

  test('Claude Code: SubagentStop delivery gate blocks once, honors stop_hook_active, ignores foreign agents', () => {
    const p = { session_id: 'c1', cwd: ws, hook_event_name: 'SubagentStop', agent_type: 'aps-lit-checker', stop_hook_active: false, last_assistant_message: 'checked everything' };
    const blocked = hook('claude-code', 'subagent-stop', p);
    assert.equal(blocked.decision, 'block');
    assert.match(blocked.reason, /VERDICT: PASS\|REVISE/);
    assert.deepEqual(hook('claude-code', 'subagent-stop', { ...p, stop_hook_active: true }), {});
    assert.deepEqual(hook('claude-code', 'subagent-stop', { ...p, agent_type: 'general-purpose' }), {});
    writeRel(ws, 'work/04-literature/audit/lit-check.md', '# report\n');
    assert.deepEqual(hook('claude-code', 'subagent-stop', { ...p, last_assistant_message: 'VERDICT: PASS' }), {});
    // Main-thread Stop is the coordinator unless the orchestrator registered a worker role
    assert.deepEqual(hook('claude-code', 'stop', { ...p, agent_type: undefined, last_assistant_message: 'done' }), {});
    process.env.APS_ROLE = 'lit-researcher';
    assert.equal(hook('claude-code', 'stop', { session_id: 'c1', cwd: ws, stop_hook_active: false, last_assistant_message: 'done' }).decision, 'block');
  });

  test('Codex: apply_patch guarded by role-agnostic invariants only while a run is active', () => {
    const patch = '*** Begin Patch\n*** Add File: inputs/evil.md\n+x\n*** Update File: work/06-drafts/sections/a.tex\n*** End Patch';
    const payload = { session_id: 'x1', cwd: ws, hook_event_name: 'PreToolUse', tool_name: 'apply_patch', tool_input: { command: patch } };
    assert.deepEqual(hook('codex', 'pre-tool', payload), {});
    startRun({ cwd: ws, host: 'codex' });
    const denied = hook('codex', 'pre-tool', payload);
    assert.equal(denied.hookSpecificOutput.permissionDecision, 'deny');
    assert.match(denied.hookSpecificOutput.permissionDecisionReason, /inputs\/evil\.md/);
    const ok = { ...payload, tool_input: { command: '*** Begin Patch\n*** Update File: work/06-drafts/sections/a.tex\n*** End Patch' } };
    assert.deepEqual(hook('codex', 'pre-tool', ok), {});
    // Orchestrator workers carry APS_ROLE -> full per-role rules even on Codex
    process.env.APS_ROLE = 'draft-checker';
    assert.equal(hook('codex', 'pre-tool', ok).hookSpecificOutput.permissionDecision, 'deny');
    stopRun({ cwd: ws });
  });

  test('Codex: subagent PreToolUse carrying agent_type gets full per-role rules (observed on codex-cli 0.173)', () => {
    // Real payload shape captured from codex exec (subagent apply_patch)
    const payload = {
      session_id: '01a2470d-f6cf-7b61-830f-9f8adfebf166',
      agent_id: '01a2470f-26ab-7c73-8b7e-0bb5183c9297',
      agent_type: 'aps-draft-checker',
      cwd: ws,
      hook_event_name: 'PreToolUse',
      tool_name: 'apply_patch',
      tool_input: { command: '*** Begin Patch\n*** Update File: work/06-drafts/sections/sec-01.tex\n*** End Patch' },
    };
    const denied = hook('codex', 'pre-tool', payload); // no active run needed: identity is known
    assert.match(denied.hookSpecificOutput.permissionDecisionReason, /Invariant III.*@draft-checker/);
    assert.deepEqual(hook('codex', 'pre-tool', { ...payload, agent_type: 'aps-draft-writer' }), {});
  });

  test('Codex: SubagentStop gate via agent_type', () => {
    const p = { session_id: 'x1', cwd: ws, hook_event_name: 'SubagentStop', agent_type: 'aps-draft-writer', stop_hook_active: false, last_assistant_message: 'DRAFT_STATUS: READY_FOR_CHECK' };
    assert.equal(hook('codex', 'subagent-stop', p).decision, 'block');
    writeRel(ws, 'work/06-drafts/sections/sec-01-intro.tex', '\\section{Intro}\n');
    assert.deepEqual(hook('codex', 'subagent-stop', p), {});
  });

  test('Gemini CLI: BeforeTool deny format; AfterAgent gate only for registered workers', () => {
    startRun({ cwd: ws, host: 'gemini-cli' });
    const denied = hook('gemini-cli', 'pre-tool', { session_id: 'g1', cwd: ws, hook_event_name: 'BeforeTool', tool_name: 'write_file', tool_input: { file_path: 'data/raw.csv' } });
    assert.equal(denied.decision, 'deny');
    assert.match(denied.reason, /Invariant I/);
    assert.deepEqual(hook('gemini-cli', 'pre-tool', { session_id: 'g1', cwd: ws, tool_name: 'replace', tool_input: { file_path: 'work/.scratch/a.md' } }), {});
    const after = { session_id: 'g-worker', cwd: ws, hook_event_name: 'AfterAgent', prompt: 'p', prompt_response: 'all done', stop_hook_active: false };
    assert.deepEqual(hook('gemini-cli', 'stop', after), {});
    registerSessionRole({ sessionId: 'g-worker', role: 'lit-checker', host: 'gemini' });
    const retry = hook('gemini-cli', 'stop', after);
    assert.equal(retry.decision, 'deny');
    assert.match(retry.reason, /DELIVERY_CONTRACT_UNMET/);
    stopRun({ cwd: ws });
  });

  test('rejects unknown hosts/events and delegates Antigravity unchanged', () => {
    assert.throws(() => runHook({ host: 'kimi', event: 'pre-tool', payload: {} }), /unknown --host/);
    assert.throws(() => runHook({ host: 'codex', event: 'post-tool', payload: {} }), /unknown --event/);
    const ag = runHook({ host: 'antigravity', event: 'pre-tool', payload: { toolCall: { name: 'write_file', args: {} } } });
    assert.equal(ag.stdout, '{"decision":"allow"}');
  });

  test('hook-entry.mjs process: exit 0 and host-specific stdout for each host', () => {
    const env = isolatedHookEnv({ SWARM_STATE_ROOT: stateDir });
    const run = (args, payload) => spawnSync(process.execPath, [HOOK_ENTRY, ...args], { input: JSON.stringify(payload), encoding: 'utf8', env });
    const claude = run(['--host', 'claude-code', '--event', 'pre-tool'], { session_id: 'p1', cwd: ws, tool_name: 'Edit', tool_input: { file_path: 'src/x.py' }, agent_type: 'aps-asset-organizer' });
    assert.equal(claude.status, 0, claude.stderr);
    assert.equal(JSON.parse(claude.stdout).hookSpecificOutput.permissionDecision, 'deny');
    const gem = run(['--host', 'gemini-cli', '--event', 'pre-tool'], { session_id: 'p2', cwd: ws, tool_name: 'write_file', tool_input: { file_path: 'work/a.md' } });
    assert.equal(gem.status, 0, gem.stderr);
    assert.deepEqual(JSON.parse(gem.stdout), {});
    const bad = run(['--host', 'nope', '--event', 'pre-tool'], {});
    assert.equal(bad.status, 0);
    assert.match(bad.stderr, /unknown --host/);
  });
});

describe('v1.5.0 kernel fixes', () => {
  test('stop-gate keeps separate per-turn records for sessions without a conversationId', () => {
    const t1 = writeTranscript(path.join(ws, 't', 'a.jsonl'), workerSteps('lit-checker', [step.planner('VERDICT: PASS')]));
    const t2 = writeTranscript(path.join(ws, 't', 'b.jsonl'), workerSteps('lit-checker', [step.planner('VERDICT: PASS')]));
    const payload = (tp) => ({ transcriptPath: tp, terminationReason: 'NO_TOOL_CALL', fullyIdle: true, cwd: ws });
    assert.equal(evaluateStopContract(payload(t1)).decision, 'continue');
    assert.equal(evaluateStopContract(payload(t2)).decision, 'continue', 'second session must not inherit the first one\'s record');
    assert.ok(!fs.existsSync(path.join(stateDir, 'stop-gate', 'unknown.json')));
  });

  test('swarm-lock-cli clear --all never wipes the worker role cache', () => {
    const locks = path.join(stateDir, 'locks');
    fs.mkdirSync(locks, { recursive: true });
    fs.writeFileSync(path.join(locks, '.role-cache.json'), '{"id:a":"draft-writer"}');
    fs.writeFileSync(path.join(locks, 'conv-1.json'), '{"id":"conv-1","allow":[]}');
    const r = spawnSync(process.execPath, [LOCK_CLI, 'clear', '--all'], { encoding: 'utf8', env: isolatedHookEnv({ PLUGIN_DATA: stateDir }) });
    assert.equal(r.status, 0, r.stderr);
    assert.ok(fs.existsSync(path.join(locks, '.role-cache.json')));
    assert.ok(!fs.existsSync(path.join(locks, 'conv-1.json')));
  });

  test('pluginSlug falls back to Claude / Gemini / aps-bundle manifests instead of a versioned cache dir name', () => {
    const cases = [
      [['.claude-plugin', 'plugin.json'], { name: SLUG }],
      [['gemini-extension.json'], { name: SLUG, version: '1.5.0' }],
      [['aps-bundle.json'], { slug: SLUG, host: 'codex' }],
    ];
    for (const [segs, manifest] of cases) {
      const root = path.join(makeTmpDir('aps-slug-'), '1.5.0');
      tmpRoots.push(path.dirname(root));
      writeRel(root, segs.join('/'), JSON.stringify(manifest));
      const r = spawnSync(process.execPath, ['--input-type=module', '-e', `import(${JSON.stringify(LIB_URL)}).then((m) => process.stdout.write(m.pluginSlug()))`], {
        encoding: 'utf8',
        env: isolatedHookEnv({ PLUGIN_ROOT: root }),
      });
      assert.equal(r.status, 0, r.stderr);
      assert.equal(r.stdout, SLUG, segs.join('/'));
    }
  });
});
