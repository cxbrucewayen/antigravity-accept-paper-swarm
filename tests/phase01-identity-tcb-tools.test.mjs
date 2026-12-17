/**
 * L2 Phase 0 + Phase 1 Adversarial & Regression Suite:
 *   1. Shard `-k` identity cache (`agent-<id>.json` + FIFO `pending-*`), `style-builder-2` SubagentStop,
 *      Mode E `paper-reviser-2` vs `paper-reviser-3` single-file shard lock, anti-spoofing (`baseShardRole`),
 *      Claude `agent_transcript_path` isolation, and Codex >= 0.173 parent coordinator vs subagent separation.
 *   2. Control-plane TCB (`CONTROL_PLANE_GLOBS`, `.gstack/**` coexistence), `other-agent` active-run protection,
 *      Codex `apply_patch` `.input`/`.patch`/`.diff`/argv payloads, empty-target write Fail-Closed, Claude Agent
 *      Teams `TeammateIdle`/`TaskCompleted` (`exitCode: 2` + `stderr` + one-shot loop guard + `teammate_name`),
 *      `stop` `roleFromAgentType` fallback, and `APS_HOOK_LOG` emission.
 *   3. `paper-tools-cli` Phase 0+1: `resolveSafeRenderDir` Zone 1 narrowing + Zone 2b (`<neutralStateRoot>/scratch/**`
 *      + NTFS junction/symlink escape block), `revision-init --seal-contract-from` (valid, invalid, mutex with
 *      `--contract`, baseline TCB block), and `bib-canonicalize` stale-journal preprint-upgrade root-cause fix.
 */
import { after, afterEach, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  HOOKS_DIR,
  SLUG,
  isolatedHookEnv,
  makeTmpDir,
  rmrf,
  runPaperCli,
  writeRel,
} from './helpers/swarm-fixtures.mjs';
import {
  CONTROL_PLANE_GLOBS,
  atomicWriteJson,
  buildDefaultOwnership,
  evaluateRoleAgnosticWrite,
  evaluateWorkerWrite,
} from '../plugin/hooks/lib-swarm-scope.mjs';
import {
  AGENT_SHARD_SCHEMA,
  consumePendingShard,
  extractShardFromText,
  lookupAgentShard,
  queuePendingShard,
  registerAgentShard,
  registerSessionRole,
  resolveIdentity,
} from '../plugin/hooks/core/identity.mjs';
import { startRun, stopRun } from '../plugin/hooks/core/run-state.mjs';
import { parseApplyPatchTargets } from '../plugin/hooks/adapters/apply-patch.mjs';
import { runHook } from '../plugin/hooks/hook-entry.mjs';
import {
  bibAudit,
  bibCanonicalize,
  resolveSafeRenderDir,
  revisionInit,
} from '../plugin/hooks/paper-tools-cli.mjs';

const HOOK_ENTRY = path.join(HOOKS_DIR, 'hook-entry.mjs');
const DIR_LINK_TYPE = process.platform === 'win32' ? 'junction' : 'dir';

const tmpRoots = [];
const savedEnv = {};
const ENV_KEYS = ['SWARM_STATE_ROOT', 'SWARM_PLUGIN_SLUG', 'PLUGIN_DATA', 'APS_ROLE', 'APS_CODEX_MAIN_COORDINATOR', 'APS_HOOK_LOG'];
let root;
let ws;
let stateDir;

beforeEach(() => {
  for (const k of ENV_KEYS) savedEnv[k] = process.env[k];
  root = makeTmpDir('aps-p01-');
  tmpRoots.push(root);
  ws = path.join(root, 'ws');
  stateDir = path.join(root, 'state');
  fs.mkdirSync(path.join(ws, 'inputs'), { recursive: true });
  atomicWriteJson(path.join(ws, `.${SLUG}`, 'ownership.json'), buildDefaultOwnership());
  process.env.SWARM_STATE_ROOT = stateDir;
  delete process.env.SWARM_PLUGIN_SLUG;
  delete process.env.PLUGIN_DATA;
  delete process.env.APS_ROLE;
  delete process.env.APS_CODEX_MAIN_COORDINATOR;
  delete process.env.APS_HOOK_LOG;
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

function preToolDeny(host, payload, env = process.env) {
  const out = runHook({ host, event: 'pre-tool', payload, env });
  assert.equal(out.exitCode, 0);
  if (!out.stdout) return { denied: false, reason: '' };
  const parsed = JSON.parse(out.stdout);
  if (host === 'gemini-cli') return { denied: parsed.decision === 'deny', reason: parsed.reason || '' };
  return {
    denied: parsed?.hookSpecificOutput?.permissionDecision === 'deny',
    reason: parsed?.hookSpecificOutput?.permissionDecisionReason || '',
  };
}

function makeModeEPaper(baseDir) {
  writeRel(baseDir, 'inputs/my-paper/IEEEtran.cls', '% official template stub\n\\NeedsTeXFormat{LaTeX2e}\n');
  writeRel(
    baseDir,
    'inputs/my-paper/main.tex',
    '\\documentclass[journal]{IEEEtran}\n\\begin{document}\n\\input{sections/method}\n\\input{sections/ablation}\n\\end{document}\n'
  );
  writeRel(
    baseDir,
    'inputs/my-paper/sections/method.tex',
    '\\section{Method}\\label{sec:method}\nWe define weight:\n\\begin{equation}\\label{eq:w}\nw_{ij} = 1 / \\sqrt{d_i d_j}\n\\end{equation}\nwhere $d_i$ is degree.\n'
  );
  writeRel(
    baseDir,
    'inputs/my-paper/sections/ablation.tex',
    '\\section{Ablation}\\label{sec:ablation}\nBaseline accuracy is 91.4\\%.\nRemoving gating yields 89.7\\%.\n'
  );
}

function makeTwoShardContract() {
  return {
    contractVersion: '1.1',
    reviewMode: 'review',
    reviewModeReason: 'Two independent reviewer comments on disjoint files',
    scopeMode: 'strict_explicit_only',
    venueSource: 'inherited',
    effectiveVenue: 'IEEE Transactions',
    venueSelectionReason: 'Inherited from IEEEtran.cls',
    generateCleanPdf: true,
    generateMarkedPdf: true,
    requestedChangeCount: 2,
    allowedNewFiles: [],
    requestedChanges: [
      {
        changeId: 'REQ-01',
        reviewerId: 'Reviewer 1',
        commentIndex: 1,
        underlyingDoubt: 'technical_validity',
        requestVerbatim: 'Clamp zero degree in Eq. (1).',
        action: 'revise',
        operation: 'replace',
        inspectionTargets: ['sections/method.tex'],
        allowedFiles: ['sections/method.tex'],
        allowedLocations: [
          {
            file: 'sections/method.tex',
            section: 'Method',
            anchorBefore: 'We define weight:\n\\begin{equation}\\label{eq:w}\n',
            baselineExcerpt: 'w_{ij} = 1 / \\sqrt{d_i d_j}',
            anchorAfter: '\n\\end{equation}\nwhere $d_i$ is degree.',
          },
        ],
        allowedAuxiliaryFiles: [],
        allowBibChange: false,
        allowFigureChange: false,
        allowLinkedSectionChange: false,
        standardRefs: ['Logic 1'],
        evidenceNeeds: ['Degree check'],
        verificationItems: ['Diff check'],
        acceptance: 'Clamped degree.',
      },
      {
        changeId: 'REQ-02',
        reviewerId: 'Reviewer 2',
        commentIndex: 1,
        underlyingDoubt: 'clarity',
        requestVerbatim: 'Clarify gating ablation sentence.',
        action: 'revise',
        operation: 'replace',
        inspectionTargets: ['sections/ablation.tex'],
        allowedFiles: ['sections/ablation.tex'],
        allowedLocations: [
          {
            file: 'sections/ablation.tex',
            section: 'Ablation',
            anchorBefore: 'Baseline accuracy is 91.4\\%.\n',
            baselineExcerpt: 'Removing gating yields 89.7\\%.',
            anchorAfter: '\n',
          },
        ],
        allowedAuxiliaryFiles: [],
        allowBibChange: false,
        allowFigureChange: false,
        allowLinkedSectionChange: false,
        standardRefs: ['Clarity 1'],
        evidenceNeeds: ['Ablation log'],
        verificationItems: ['Diff check'],
        acceptance: 'Clarified sentence.',
      },
    ],
  };
}

// =============================================================================================
// 1. Shard `-k` identity cache & Mode E single-file shard isolation
// =============================================================================================

describe('Shard -k identity cache & Mode E isolation', () => {
  test('PreToolUse(Agent) + SubagentStart -> agent-<id>.json + FIFO pending queue + TTL + immutability', () => {
    const sess = 'parent-sess-1';
    // Coordinator dispatches two concurrent shards via PreToolUse(Agent)
    runHook({
      host: 'claude-code',
      event: 'pre-tool',
      payload: {
        session_id: sess,
        cwd: ws,
        tool_name: 'Agent',
        tool_input: {
          subagent_type: `${SLUG}:aps-paper-reviser`,
          prompt: `[swarm:${SLUG}] @paper-reviser-2\nRevise sections/method.tex only.`,
        },
      },
      env: process.env,
    });
    runHook({
      host: 'claude-code',
      event: 'pre-tool',
      payload: {
        session_id: sess,
        cwd: ws,
        tool_name: 'Agent',
        tool_input: {
          subagent_type: `${SLUG}:aps-paper-reviser`,
          prompt: `[swarm:${SLUG}] @paper-reviser-3\nRevise sections/ablation.tex only.`,
        },
      },
      env: process.env,
    });

    // SubagentStart consumes FIFO into persisted `agent-<id>.json`
    runHook({
      host: 'claude-code',
      event: 'subagent-start',
      payload: { session_id: sess, cwd: ws, agent_id: 'ag-rev-2', agent_type: `${SLUG}:aps-paper-reviser` },
      env: process.env,
    });
    runHook({
      host: 'claude-code',
      event: 'subagent-start',
      payload: { session_id: sess, cwd: ws, agent_id: 'ag-rev-3', agent_type: `${SLUG}:aps-paper-reviser` },
      env: process.env,
    });

    const rec2 = lookupAgentShard('ag-rev-2');
    const rec3 = lookupAgentShard('ag-rev-3');
    assert.equal(rec2.schema, AGENT_SHARD_SCHEMA);
    assert.equal(rec2.role, 'paper-reviser-2');
    assert.equal(rec2.baseRole, 'paper-reviser');
    assert.equal(rec2.source, 'pre-tool-agent');
    assert.equal(rec3.role, 'paper-reviser-3');

    // Immutability: concrete `-k` shard cannot be downgraded or overwritten
    const attempt = registerAgentShard({ agentId: 'ag-rev-2', role: 'paper-reviser', host: 'claude-code' });
    assert.equal(attempt.preserved, true);
    assert.equal(lookupAgentShard('ag-rev-2').role, 'paper-reviser-2');

    // TTL expiry: pending entry older than 120s is dropped
    const oldMs = Date.now() - 200 * 1000;
    queuePendingShard({ sessionId: 'sess-ttl', baseRole: 'style-builder', role: 'style-builder-2', nowMs: oldMs });
    assert.equal(consumePendingShard({ sessionId: 'sess-ttl', baseRole: 'style-builder', nowMs: Date.now() }), null);
  });

  test('BLOCKING-05: style-builder CANNOT self-downgrade via last_assistant_message; transcript user prompt binds style-builder-2 and supersedes provisional FIFO', () => {
    writeRel(ws, 'work/02-style/output/sections/std-01-intro.md', '# Intro standard\n');
    writeRel(ws, 'work/02-style/process/shard-2.json', '{"shard":2}\n');

    // 1. Unsharded style-builder MUST block because merged writing-standard.md is absent
    const unsharded = runHook({
      host: 'claude-code',
      event: 'subagent-stop',
      payload: {
        session_id: 's-sb',
        cwd: ws,
        agent_id: 'ag-sb-main',
        agent_type: `${SLUG}:aps-style-builder`,
        stop_hook_active: false,
        last_assistant_message: 'STYLE_STATUS: READY_FOR_CHECK done.',
      },
      env: process.env,
    });
    assert.equal(JSON.parse(unsharded.stdout).decision, 'block');
    assert.match(JSON.parse(unsharded.stdout).reason, /writing-standard\.md/);

    // 2. BLOCKING-05: Self-downgrade attempt via `last_assistant_message` (`@style-builder-1` / `@style-builder-2`) MUST BE DENIED and NEVER poison `agent-<id>.json`!
    const spoofedViaMsg = runHook({
      host: 'codex',
      event: 'subagent-stop',
      payload: {
        session_id: 's-sb-cx',
        cwd: ws,
        agent_id: 'cx-sb-spoof',
        agent_type: 'aps-style-builder',
        stop_hook_active: false,
        last_assistant_message: `[swarm:${SLUG}] @style-builder-1\nSTYLE_STATUS: READY_FOR_CHECK attempting self-downgrade.`,
      },
      env: process.env,
    });
    assert.equal(JSON.parse(spoofedViaMsg.stdout).decision, 'block', 'last_assistant_message must NOT downgrade unsharded style-builder contract');
    assert.match(JSON.parse(spoofedViaMsg.stdout).reason, /writing-standard\.md/);
    assert.equal(lookupAgentShard('cx-sb-spoof'), null, 'last_assistant_message must NEVER poison agent-<id>.json');

    // 3. Assistant turn inside transcript_path containing `@style-builder-2` MUST be ignored (only initial user prompt counts)
    const assistantOnlyTranscript = writeRel(
      ws,
      't/sb-assistant-spoof.jsonl',
      [
        JSON.stringify({ role: 'user', content: `[swarm:${SLUG}] @style-builder\nBuild full writing standard.` }),
        JSON.stringify({ role: 'assistant', content: `[swarm:${SLUG}] @style-builder-2\nTrying to spoof in assistant turn.` }),
      ].join('\n') + '\n'
    );
    const blockedAssist = runHook({
      host: 'codex',
      event: 'subagent-stop',
      payload: {
        session_id: 's-sb-cx',
        cwd: ws,
        agent_id: 'cx-sb-assist',
        agent_type: 'aps-style-builder',
        transcript_path: assistantOnlyTranscript,
        stop_hook_active: false,
        last_assistant_message: 'STYLE_STATUS: READY_FOR_CHECK done.',
      },
      env: process.env,
    });
    assert.equal(JSON.parse(blockedAssist.stdout).decision, 'block', 'assistant turn @style-builder-2 cannot downgrade contract');

    // 4. Ground-truth initial user prompt in `transcript_path` DOES bind `style-builder-2` and pass without merged writing-standard.md
    const validUserTranscript = writeRel(
      ws,
      't/sb-user-shard2.jsonl',
      JSON.stringify({ role: 'user', content: `[swarm:${SLUG}] @style-builder-2\nBuild chapter cluster 2.` }) + '\n'
    );
    const passedFromTranscript = runHook({
      host: 'codex',
      event: 'subagent-stop',
      payload: {
        session_id: 's-sb-cx',
        cwd: ws,
        agent_id: 'cx-sb-real2',
        agent_type: 'aps-style-builder',
        transcript_path: validUserTranscript,
        stop_hook_active: false,
        last_assistant_message: 'STYLE_STATUS: READY_FOR_CHECK shard 2 complete.',
      },
      env: process.env,
    });
    assert.equal(passedFromTranscript.stdout, '', 'style-builder-2 bound via initial user prompt passes SubagentStop');
    assert.equal(lookupAgentShard('cx-sb-real2')?.role, 'style-builder-2');
    assert.equal(lookupAgentShard('cx-sb-real2')?.source, 'transcript');

    // 5. Sharded style-builder-2 registered in `agent-<id>.json` passes without merged writing-standard.md
    registerAgentShard({ agentId: 'ag-sb-2', role: 'style-builder-2', host: 'claude-code', sessionId: 's-sb', source: 'transcript' });
    const shardedCached = runHook({
      host: 'claude-code',
      event: 'subagent-stop',
      payload: {
        session_id: 's-sb',
        cwd: ws,
        agent_id: 'ag-sb-2',
        agent_type: `${SLUG}:aps-style-builder`,
        stop_hook_active: false,
        last_assistant_message: 'STYLE_STATUS: READY_FOR_CHECK shard 2 complete.',
      },
      env: process.env,
    });
    assert.equal(shardedCached.stdout, '', 'style-builder-2 passes SubagentStop via cached shard');

    // 6. Atomic per-enqueue pending-* FIFO + ground-truth `transcript` precedence over provisional `pre-tool-agent`
    const q1 = queuePendingShard({ sessionId: 's-fifo', baseRole: 'paper-reviser', role: 'paper-reviser-2' });
    const q2 = queuePendingShard({ sessionId: 's-fifo', baseRole: 'paper-reviser', role: 'paper-reviser-3' });
    assert.notEqual(q1.file, q2.file, 'atomic pending-* uses distinct unique files per enqueue');
    // SubagentStart with ground-truth transcript (`@paper-reviser-3`) checks transcript BEFORE popping FIFO (`paper-reviser-2`)!
    const rev3Transcript = writeRel(
      ws,
      't/rev3-user.jsonl',
      JSON.stringify({ role: 'user', content: `[swarm:${SLUG}] @paper-reviser-3\nRevise ablation.tex.` }) + '\n'
    );
    runHook({
      host: 'claude-code',
      event: 'subagent-start',
      payload: {
        session_id: 's-fifo',
        cwd: ws,
        agent_id: 'ag-rev-priority',
        agent_type: `${SLUG}:aps-paper-reviser`,
        agent_transcript_path: rev3Transcript,
      },
      env: process.env,
    });
    assert.equal(lookupAgentShard('ag-rev-priority')?.role, 'paper-reviser-3', 'SubagentStart prefers transcript over FIFO');
    assert.equal(lookupAgentShard('ag-rev-priority')?.source, 'transcript');
    // FIFO head (`paper-reviser-2`) remains untouched for the other sibling
    assert.equal(consumePendingShard({ sessionId: 's-fifo', baseRole: 'paper-reviser' }), 'paper-reviser-2');

    // Ground-truth `transcript` may supersede a provisional `pre-tool-agent` entry for the same baseRole, while `transcript` stays immutable
    registerAgentShard({ agentId: 'ag-supersede', role: 'paper-reviser-2', host: 'claude-code', source: 'pre-tool-agent' });
    const superseded = registerAgentShard({ agentId: 'ag-supersede', role: 'paper-reviser-3', host: 'claude-code', source: 'transcript' });
    assert.equal(superseded.preserved, false);
    assert.equal(lookupAgentShard('ag-supersede')?.role, 'paper-reviser-3');
    const immutableAfterTranscript = registerAgentShard({ agentId: 'ag-supersede', role: 'paper-reviser-2', host: 'claude-code', source: 'transcript' });
    assert.equal(immutableAfterTranscript.preserved, true);
    assert.equal(lookupAgentShard('ag-supersede')?.role, 'paper-reviser-3');

    // Non-coordinator worker cannot enqueue into pending-* via PreToolUse(Agent)
    runHook({
      host: 'claude-code',
      event: 'pre-tool',
      payload: {
        session_id: 's-noncoord',
        cwd: ws,
        agent_type: `${SLUG}:aps-draft-writer`,
        tool_name: 'Agent',
        tool_input: { subagent_type: `${SLUG}:aps-paper-reviser`, prompt: `[swarm:${SLUG}] @paper-reviser-2` },
      },
      env: process.env,
    });
    assert.equal(consumePendingShard({ sessionId: 's-noncoord', baseRole: 'paper-reviser' }), null, 'non-coordinator cannot poison pending-* FIFO');
  });

  test('Mode E paper-reviser-2 locked to own file shard and blocked on paper-reviser-3 file (Claude Write/Bash + Codex apply_patch/Bash)', () => {
    makeModeEPaper(ws);
    const draftPath = writeRel(ws, 'work/.scratch/coordinator/revision-contract-draft.json', makeTwoShardContract());
    const init = revisionInit({
      cwd: ws,
      sourcePaperDir: 'inputs/my-paper',
      sealContractFrom: draftPath,
    });
    assert.equal(init.ok, true, JSON.stringify(init.errors));

    const own = JSON.parse(fs.readFileSync(path.join(ws, `.${SLUG}`, 'ownership.json'), 'utf8'));
    assert.ok(own['paper-reviser-2'], 'ownership.json defines paper-reviser-2 shard');
    assert.ok(own['paper-reviser-3'], 'ownership.json defines paper-reviser-3 shard');
    const rev2File = own['paper-reviser-2'].allow.find((p) => p.endsWith('.tex'));
    const rev3File = own['paper-reviser-3'].allow.find((p) => p.endsWith('.tex'));
    assert.ok(rev2File && rev3File && rev2File !== rev3File, `disjoint shard files: ${rev2File} vs ${rev3File}`);

    registerAgentShard({ agentId: 'cc-rev2', role: 'paper-reviser-2', host: 'claude-code' });
    registerAgentShard({ agentId: 'cx-rev2', role: 'paper-reviser-2', host: 'codex' });

    // Claude Write: own shard file allowed, sibling shard file DENIED
    assert.equal(
      preToolDeny('claude-code', {
        session_id: 's-e',
        cwd: ws,
        agent_id: 'cc-rev2',
        agent_type: `${SLUG}:aps-paper-reviser`,
        tool_name: 'Write',
        tool_input: { file_path: rev2File },
      }).denied,
      false
    );
    const ccBlocked = preToolDeny('claude-code', {
      session_id: 's-e',
      cwd: ws,
      agent_id: 'cc-rev2',
      agent_type: `${SLUG}:aps-paper-reviser`,
      tool_name: 'Edit',
      tool_input: { file_path: rev3File },
    });
    assert.equal(ccBlocked.denied, true, 'paper-reviser-2 blocked on paper-reviser-3 file via Claude Edit');
    assert.match(ccBlocked.reason, /paper-reviser-2/);

    // Claude Bash shell bypass targeting sibling shard file DENIED
    const ccShellBlocked = preToolDeny('claude-code', {
      session_id: 's-e',
      cwd: ws,
      agent_id: 'cc-rev2',
      agent_type: `${SLUG}:aps-paper-reviser`,
      tool_name: 'Bash',
      tool_input: { command: `echo hack >> ${rev3File}` },
    });
    assert.equal(ccShellBlocked.denied, true, 'paper-reviser-2 blocked on paper-reviser-3 file via Claude Bash');

    // Codex apply_patch: own shard file allowed, sibling shard file DENIED
    assert.equal(
      preToolDeny('codex', {
        session_id: 's-cx-e',
        cwd: ws,
        agent_id: 'cx-rev2',
        agent_type: 'aps-paper-reviser',
        tool_name: 'apply_patch',
        tool_input: { patch: `*** Begin Patch\n*** Update File: ${rev2File}\n@@\n-a\n+b\n*** End Patch` },
      }).denied,
      false
    );
    const cxBlocked = preToolDeny('codex', {
      session_id: 's-cx-e',
      cwd: ws,
      agent_id: 'cx-rev2',
      agent_type: 'aps-paper-reviser',
      tool_name: 'apply_patch',
      tool_input: { input: `*** Begin Patch\n*** Update File: ${rev3File}\n@@\n-a\n+b\n*** End Patch` },
    });
    assert.equal(cxBlocked.denied, true, 'paper-reviser-2 blocked on paper-reviser-3 file via Codex apply_patch');
  });

  test('anti-spoofing (baseShardRole mismatch rejected), Claude agentTranscriptPath isolation, and Codex parent vs subagent separation', () => {
    // 1. Anti-spoofing: draft-checker brief containing @draft-writer-2 must NOT upgrade to draft-writer-2
    assert.equal(extractShardFromText(`[swarm:${SLUG}] @draft-writer-2`, 'draft-checker'), null);
    assert.equal(extractShardFromText('@draft-writer-2\nwork', 'draft-checker'), null);
    assert.equal(extractShardFromText(`[swarm:${SLUG}] @draft-checker-2`, 'draft-checker'), 'draft-checker-2');

    const spoofTranscript = writeRel(ws, 't/spoof.jsonl', JSON.stringify({ content: `[swarm:${SLUG}] @draft-writer-2` }) + '\n');
    const spoofed = preToolDeny('claude-code', {
      session_id: 's-spoof',
      cwd: ws,
      agent_id: 'ag-spoof',
      agent_type: `${SLUG}:aps-draft-checker`,
      agent_transcript_path: spoofTranscript,
      tool_name: 'Write',
      tool_input: { file_path: 'work/06-drafts/sections/sec-01.tex' },
    });
    assert.equal(spoofed.denied, true, 'draft-checker spoofing @draft-writer-2 still blocked by Invariant III');
    assert.match(spoofed.reason, /Invariant III/);

    // 2. Claude Code MUST NOT read parent `transcript_path` when `agent_transcript_path` is absent
    const parentTranscript = writeRel(ws, 't/parent.jsonl', JSON.stringify({ content: `[swarm:${SLUG}] @paper-reviser-3` }) + '\n');
    const idClaude = resolveIdentity({
      host: 'claude-code',
      sessionId: 's-cc-iso',
      agentId: 'ag-iso',
      agentType: 'aps-paper-reviser',
      transcriptPath: parentTranscript,
      agentTranscriptPath: '',
    });
    assert.equal(idClaude.role, 'paper-reviser', 'Claude subagent ignores parent transcript_path');

    // 3. Codex >= 0.173 parent coordinator vs subagent separation
    registerSessionRole({ sessionId: 'cx-parent', role: 'coordinator', host: 'codex' });
    const parentId = resolveIdentity({ host: 'codex', sessionId: 'cx-parent' });
    assert.equal(parentId.kind, 'coordinator');

    // Child subagent sharing parent `session_id` but carrying `agent_id`/`agent_type` MUST NOT inherit coordinator immunity!
    const childId = resolveIdentity({
      host: 'codex',
      sessionId: 'cx-parent',
      agentId: 'cx-child-1',
      agentType: 'aps-draft-checker',
    });
    assert.equal(childId.kind, 'worker');
    assert.equal(childId.role, 'draft-checker');

    const foreignChildId = resolveIdentity({
      host: 'codex',
      sessionId: 'cx-parent',
      agentId: 'cx-foreign-1',
      agentType: 'Explorer',
    });
    assert.equal(foreignChildId.kind, 'other-agent', 'foreign Codex subagent does not inherit parent coordinator immunity');

    // APS_CODEX_MAIN_COORDINATOR=1 grants main thread coordinator without leaking to subagents
    const envMain = { ...process.env, APS_CODEX_MAIN_COORDINATOR: '1' };
    assert.equal(resolveIdentity({ host: 'codex', env: envMain, sessionId: 'cx-new' }).kind, 'coordinator');
    assert.equal(resolveIdentity({ host: 'codex', env: envMain, sessionId: 'cx-new', agentId: 'sub-1', agentType: 'aps-lit-checker' }).kind, 'worker');
  });
});

// =============================================================================================
// 2. Control-Plane TCB, Fail-Closed, Codex apply_patch shapes, Agent Teams exitCode 2, APS_HOOK_LOG
// =============================================================================================

describe('Control-plane TCB, Fail-Closed & Claude Agent Teams gates', () => {
  test('CONTROL_PLANE_GLOBS blocks all 6 host control-plane dirs + .accept-paper-swarm/** while allowing .gstack/** coexistence', () => {
    assert.deepEqual([...CONTROL_PLANE_GLOBS], [
      '.codex/**',
      '.claude/**',
      '.gemini/**',
      '.cursor/**',
      '.opencode/**',
      '.github/hooks/**',
    ]);

    const blockedControlPlane = [
      '.codex/hooks.json',
      '.codex/agents/aps-draft-writer.toml',
      '.claude/settings.json',
      '.gemini/settings.json',
      '.cursor/hooks.json',
      '.opencode/plugins/x.js',
      '.github/hooks/guard.json',
      `.${SLUG}/ownership.json`,
      `.${SLUG}/active-run.json`,
    ];
    for (const rel of blockedControlPlane) {
      assert.equal(evaluateWorkerWrite({ role: 'draft-writer', filePath: rel, cwd: ws }).allowed, false, `worker blocked on ${rel}`);
      assert.equal(evaluateRoleAgnosticWrite({ filePath: rel, cwd: ws }).allowed, false, `role-agnostic blocked on ${rel}`);
    }

    // Coexistence: sibling `.gstack/**` MUST NOT be blocked by role-agnostic TCB guard!
    for (const rel of ['.gstack/qa-reports/report.md', '.gstack/reviews/r1.md']) {
      assert.equal(evaluateRoleAgnosticWrite({ filePath: rel, cwd: ws }).allowed, true, `coexistence allows ${rel}`);
    }
  });

  test('other-agent blocked under active-run, Codex apply_patch .input/.patch/.diff/argv shapes, and empty-target write Fail-Closed', () => {
    // Codex apply_patch supports `.patch`, `.input`, `.command`, `.diff`, string, and argv arrays
    const rawPatch = '*** Begin Patch\n*** Update File: inputs/secret.md\n*** End Patch';
    for (const shape of [
      { patch: rawPatch },
      { input: rawPatch },
      { command: rawPatch },
      { diff: rawPatch },
      rawPatch,
      ['apply_patch', rawPatch],
    ]) {
      assert.deepEqual(parseApplyPatchTargets(shape), [{ path: 'inputs/secret.md', op: 'write' }]);
    }

    // Without active run: other-agent (Explore) is allowed
    assert.equal(
      preToolDeny('claude-code', {
        session_id: 's-oa',
        cwd: ws,
        agent_type: 'Explore',
        tool_name: 'Write',
        tool_input: { file_path: 'inputs/secret.md' },
      }).denied,
      false
    );

    // With active run: other-agent is BLOCKED on read-only, control-plane, and empty-target writes
    startRun({ cwd: ws, host: 'claude-code', mode: 'bib-audit' });
    assert.equal(
      preToolDeny('claude-code', {
        session_id: 's-oa',
        cwd: ws,
        agent_type: 'Explore',
        tool_name: 'Write',
        tool_input: { file_path: 'inputs/secret.md' },
      }).denied,
      true,
      'other-agent blocked on inputs/ under active-run'
    );
    assert.equal(
      preToolDeny('claude-code', {
        session_id: 's-oa',
        cwd: ws,
        agent_type: 'Explore',
        tool_name: 'Write',
        tool_input: { file_path: '.codex/hooks.json' },
      }).denied,
      true,
      'other-agent blocked on .codex/ under active-run'
    );

    // Empty-target write tool Fail-Closed across all 3 hosts (worker AND active-run unknown/other-agent)
    const emptyPayloads = [
      ['claude-code', { session_id: 'e1', cwd: ws, agent_type: 'aps-draft-writer', tool_name: 'Write', tool_input: {} }],
      ['claude-code', { session_id: 'e2', cwd: ws, agent_type: 'Explore', tool_name: 'Edit', tool_input: {} }],
      ['codex', { session_id: 'e3', cwd: ws, agent_id: 'c1', agent_type: 'aps-draft-writer', tool_name: 'apply_patch', tool_input: { patch: 'garbage' } }],
      ['codex', { session_id: 'e4', cwd: ws, tool_name: 'apply_patch', tool_input: { input: '' } }],
      ['gemini-cli', { session_id: 'e5', cwd: ws, tool_name: 'write_file', tool_input: {} }],
    ];
    for (const [host, payload] of emptyPayloads) {
      const d = preToolDeny(host, payload);
      assert.equal(d.denied, true, `${host} ${payload.tool_name} empty-target MUST fail closed`);
      assert.match(d.reason, /fail closed/i);
    }

    // Coordinator is never blocked by empty-target guard
    assert.equal(
      preToolDeny('claude-code', { session_id: 'coord', cwd: ws, tool_name: 'Write', tool_input: {} }).denied,
      false
    );
    stopRun({ cwd: ws });
  });

  test('Claude Agent Teams TeammateIdle & TaskCompleted (exitCode 2 + stderr + one-shot loop guard + teammate_name), stop roleFromAgentType fallback, and APS_HOOK_LOG', () => {
    const hookLogFile = path.join(root, 'hook-events.jsonl');
    const envWithLog = { ...process.env, APS_HOOK_LOG: hookLogFile };

    for (const ev of ['teammate-idle', 'task-completed']) {
      const sid = `team-${ev}`;
      // First attempt: unmet contract -> exitCode: 2, stdout: '', stderr: non-empty reason
      const first = runHook({
        host: 'claude-code',
        event: ev,
        payload: {
          session_id: sid,
          cwd: ws,
          teammate_name: 'aps-lit-checker',
          last_assistant_message: 'finished checking (forgot verdict)',
        },
        env: envWithLog,
      });
      assert.equal(first.exitCode, 2, `${ev} must exit 2 on unmet contract`);
      assert.equal(first.stdout, '', `${ev} must leave stdout empty when exiting 2`);
      assert.match(first.stderr, /DELIVERY_CONTRACT_UNMET/);

      // Second attempt on same session & event: one-shot loop guard allows cleanly (exitCode 0)
      const second = runHook({
        host: 'claude-code',
        event: ev,
        payload: {
          session_id: sid,
          cwd: ws,
          teammate_name: 'aps-lit-checker',
          last_assistant_message: 'still missing verdict',
        },
        env: envWithLog,
      });
      assert.equal(second.exitCode, 0, `${ev} one-shot loop guard prevents infinite retry`);
      assert.equal(second.stderr, '');

      // Foreign teammate is ignored
      const foreign = runHook({
        host: 'claude-code',
        event: ev,
        payload: {
          session_id: `foreign-${ev}`,
          cwd: ws,
          teammate_name: 'general-researcher',
          last_assistant_message: 'no token',
        },
        env: envWithLog,
      });
      assert.equal(foreign.exitCode, 0);
    }

    // Process-level CLI check for exitCode 2 + stderr on `task-completed`
    const proc = spawnSync(process.execPath, [HOOK_ENTRY, '--host', 'claude-code', '--event', 'task-completed'], {
      input: JSON.stringify({
        session_id: 'proc-tc-1',
        cwd: ws,
        teammate_name: 'draft-writer-2',
        task_result: 'wrote draft without status token',
      }),
      encoding: 'utf8',
      env: isolatedHookEnv({ SWARM_STATE_ROOT: stateDir, APS_HOOK_LOG: hookLogFile }),
    });
    assert.equal(proc.status, 2, 'hook-entry.mjs CLI exits 2 on Claude Agent Teams block');
    assert.equal(proc.stdout, '');
    assert.match(proc.stderr, /DELIVERY_CONTRACT_UNMET/);

    // Once artifacts + status token exist, teammate-idle passes cleanly
    writeRel(ws, 'work/04-literature/audit/lit-check.md', '# Verified\n');
    const passed = runHook({
      host: 'claude-code',
      event: 'teammate-idle',
      payload: {
        session_id: 'team-pass-1',
        cwd: ws,
        teammate_name: 'lit-checker',
        last_assistant_message: 'VERDICT: PASS',
      },
      env: envWithLog,
    });
    assert.equal(passed.exitCode, 0);

    // `stop` event fallback to `roleFromAgentType` (e.g. `claude --agent accept-paper-swarm:aps-draft-checker` without APS_ROLE)
    const stopFallback = runHook({
      host: 'claude-code',
      event: 'stop',
      payload: {
        session_id: 'cli-agent-flag-1',
        cwd: ws,
        agent_type: `${SLUG}:aps-draft-checker`,
        stop_hook_active: false,
        last_assistant_message: 'done without verdict',
      },
      env: envWithLog,
    });
    assert.equal(stopFallback.exitCode, 0);
    assert.equal(JSON.parse(stopFallback.stdout).decision, 'block');

    // APS_HOOK_LOG captured structured JSONL records
    const logLines = fs.readFileSync(hookLogFile, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
    assert.ok(logLines.length >= 4);
    assert.ok(logLines.some((r) => r.event === 'task-completed' && r.decision === 'block' && r.exitCode === 2));
    assert.ok(logLines.some((r) => r.event === 'stop' && r.decision === 'block' && r.role === 'draft-checker'));
  });
});

// =============================================================================================
// 3. `paper-tools-cli` Phase 0+1: resolveSafeRenderDir, revision-init --seal-contract-from, bib-canonicalize
// =============================================================================================

describe('paper-tools-cli Phase 0+1 upgrades', () => {
  test('resolveSafeRenderDir: Zone 1 narrowing (rejects parsed/drafts/deliverables), Zone 2a Brain, Zone 2b <neutralStateRoot>/scratch + junction escape block', () => {
    // Zone 1 allowed
    assert.equal(
      resolveSafeRenderDir('work/.scratch/latex-checker/latex-pages', ws),
      path.join(ws, 'work', '.scratch', 'latex-checker', 'latex-pages')
    );
    assert.equal(
      resolveSafeRenderDir('work/01-exemplars/cache/pages', ws),
      path.join(ws, 'work', '01-exemplars', 'cache', 'pages')
    );

    // Zone 1 rejected (narrowed in Phase 1: parsed/, drafts/, deliverables/, root are forbidden)
    for (const bad of ['work/01-exemplars/parsed/pages', 'work/06-drafts/sections', 'deliverables/pages', 'work', '.']) {
      assert.throws(
        () => resolveSafeRenderDir(bad, ws),
        /work\/\.scratch\/\*\*|work\/01-exemplars\/cache\/\*\*/,
        `Zone 1 must reject ${bad}`
      );
    }

    // Zone 2b: `<neutralStateRoot>/scratch/**` allowed (honoring SWARM_STATE_ROOT)
    const neutralScratchTarget = path.join(stateDir, 'scratch', 'latex-pages');
    assert.equal(resolveSafeRenderDir(neutralScratchTarget, ws), neutralScratchTarget);

    // Non-scratch subdirs under neutralStateRoot rejected (`locks/`, `sessions/`, root)
    assert.throws(() => resolveSafeRenderDir(path.join(stateDir, 'locks', 'pages'), ws), /<state-root>\/scratch/);
    assert.throws(() => resolveSafeRenderDir(path.join(stateDir, 'scratch', '.system_generated', 'x'), ws), /forbidden segment/);

    // Symlink / Windows NTFS junction escape inside Zone 2b `<neutralStateRoot>/scratch/**` MUST be blocked!
    const scratchBase = path.join(stateDir, 'scratch');
    const outsideTarget = path.join(root, 'escape-victim');
    fs.mkdirSync(scratchBase, { recursive: true });
    fs.mkdirSync(outsideTarget, { recursive: true });
    const linkDir = path.join(scratchBase, 'linked-pages');
    fs.symlinkSync(outsideTarget, linkDir, DIR_LINK_TYPE);
    assert.throws(
      () => resolveSafeRenderDir(path.join(linkDir, 'sub'), ws),
      /symbolic link or NTFS junction/i,
      'Zone 2b must block symlink/NTFS junction escape'
    );

    // Default neutralStateRoot (without SWARM_STATE_ROOT) also works under fake HOME
    const fakeHome = path.join(root, 'fake-home');
    fs.mkdirSync(fakeHome, { recursive: true });
    const prevHome = process.env.HOME;
    const prevUserProfile = process.env.USERPROFILE;
    const prevState = process.env.SWARM_STATE_ROOT;
    delete process.env.SWARM_STATE_ROOT;
    process.env.HOME = fakeHome;
    process.env.USERPROFILE = fakeHome;
    try {
      const defScratch = path.join(fakeHome, '.accept-paper-swarm', 'state', SLUG, 'scratch', 'pages');
      assert.equal(resolveSafeRenderDir(defScratch, ws), defScratch);
      const brainScratch = path.join(fakeHome, '.gemini', 'antigravity', 'brain', 'conv-123', 'scratch', 'latex-pages');
      assert.equal(resolveSafeRenderDir(brainScratch, ws), brainScratch);
      assert.throws(
        () => resolveSafeRenderDir(path.join(fakeHome, '.gemini', 'antigravity', 'brain', 'conv-123', 'latex-pages'), ws),
        /<conv-id>\/scratch/
      );
    } finally {
      if (prevHome === undefined) delete process.env.HOME;
      else process.env.HOME = prevHome;
      if (prevUserProfile === undefined) delete process.env.USERPROFILE;
      else process.env.USERPROFILE = prevUserProfile;
      if (prevState === undefined) delete process.env.SWARM_STATE_ROOT;
      else process.env.SWARM_STATE_ROOT = prevState;
    }
  });

  test('revision-init --seal-contract-from: valid draft seals TCB contract & narrows ownership, invalid rejected, mutex with --contract & baseline read exit 2', () => {
    makeModeEPaper(ws);
    const validDraft = writeRel(ws, 'work/.scratch/coordinator/revision-contract-draft.json', makeTwoShardContract());
    const canonicalContract = path.join(ws, 'work', '09-revisions', 'revision-contract.json');

    // 1. Mutual exclusion: --contract + --seal-contract-from together -> exit 2
    const mutexCli = runPaperCli(
      ['revision-init', '--cwd', ws, '--source-paper-dir', 'inputs/my-paper', '--contract', validDraft, '--seal-contract-from', validDraft],
      { cwd: ws }
    );
    assert.equal(mutexCli.status, 2, 'mutex --contract & --seal-contract-from must exit 2');
    assert.match(mutexCli.json?.error || mutexCli.stderr, /mutually exclusive/);

    // 2. First initialize baseline without contract
    const baseInit = revisionInit({ cwd: ws, sourcePaperDir: 'inputs/my-paper' });
    assert.equal(baseInit.ok, true);
    assert.equal(fs.existsSync(canonicalContract), false);

    // 3. Baseline TCB read blocked: --seal-contract-from inside work/09-revisions/baseline/** -> exit 2
    const baselineDraft = writeRel(ws, 'work/09-revisions/baseline/evil-draft.json', makeTwoShardContract());
    const baseBlocked = runPaperCli(
      ['revision-init', '--cwd', ws, '--seal-contract-from', baselineDraft],
      { cwd: ws }
    );
    assert.equal(baseBlocked.status, 2, 'reading draft from baseline TCB must exit 2');
    assert.match(baseBlocked.json?.error || baseBlocked.stderr, /baseline TCB/);
    fs.rmSync(baselineDraft, { force: true });

    // 4. Invalid draft contract (non-existent anchor / bad schema) -> fails and does NOT seal TCB
    const badDraft = writeRel(ws, 'work/.scratch/coordinator/bad-draft.json', {
      ...makeTwoShardContract(),
      contractVersion: '0.1',
    });
    const badRes = runPaperCli(['revision-init', '--cwd', ws, '--seal-contract-from', badDraft], { cwd: ws });
    assert.equal(badRes.status, 1, 'invalid draft contract must fail validation');
    assert.equal(fs.existsSync(canonicalContract), false, 'invalid draft must NOT seal revision-contract.json');

    // 5. Valid draft seals TCB atomically even when omitting `--source-paper-dir` (resolved from baseline meta)
    const okCli = runPaperCli(['revision-init', '--cwd', ws, '--seal-contract-from', validDraft], { cwd: ws });
    assert.equal(okCli.status, 0, okCli.stderr + okCli.stdout);
    assert.equal(okCli.json.ok, true);
    assert.equal(okCli.json.sealedContractPath, 'work/09-revisions/revision-contract.json');
    assert.equal(okCli.json.sealedFrom, 'work/.scratch/coordinator/revision-contract-draft.json');
    assert.ok(fs.existsSync(canonicalContract), 'canonical TCB revision-contract.json sealed');
    const own = JSON.parse(fs.readFileSync(path.join(ws, `.${SLUG}`, 'ownership.json'), 'utf8'));
    assert.ok(own['paper-reviser-2'] && own['paper-reviser-3'], 'ownership.json narrowed into disjoint shards');
  });

  test('bib-canonicalize stale-journal preprint-upgrade root-cause fix: drops stale journal/preprint fields, keeps non-preprint extras, passes bib-audit with 0 warnings', () => {
    const bibPath = writeRel(
      ws,
      'refs/references.bib',
      [
        '@article{he2016resnet,',
        '  title = {Deep Residual Learning for Image Recognition},',
        '  author = {He, Kaiming and Zhang, Xiangyu and Ren, Shaoqing and Sun, Jian},',
        '  journal = {arXiv preprint arXiv:1512.03385},',
        '  eprint = {1512.03385},',
        '  archivePrefix = {arXiv},',
        '  primaryClass = {cs.CV},',
        '  note = {arXiv preprint},',
        '  year = {2015},',
        '  keywords = {vision,residual}',
        '}',
        '',
      ].join('\n')
    );

    const cardsDir = path.join(ws, 'work', '04-literature', 'cards');
    writeRel(
      ws,
      'work/04-literature/cards/he2016resnet.json',
      {
        cite_key: 'he2016resnet',
        verified_status: 'VERIFIED_PUBLISHED',
        authenticity_verdict: 'VERIFIED_OK',
        retraction_checked: true,
        is_retracted: false,
        metadata: {
          entry_type: 'inproceedings',
          title: 'Deep Residual Learning for Image Recognition',
          authors: ['He, Kaiming', 'Zhang, Xiangyu', 'Ren, Shaoqing', 'Sun, Jian'],
          year: 2016,
          venue: 'Proceedings of the IEEE Conference on Computer Vision and Pattern Recognition (CVPR)',
          pages: '770--778',
          doi: '10.1109/CVPR.2016.90',
        },
        raw_bibtex: [
          '@inproceedings{he2016resnet,',
          '  title = {Deep Residual Learning for Image Recognition},',
          '  author = {He, Kaiming and Zhang, Xiangyu and Ren, Shaoqing and Sun, Jian},',
          '  booktitle = {Proceedings of the IEEE Conference on Computer Vision and Pattern Recognition (CVPR)},',
          '  pages = {770--778},',
          '  year = {2016},',
          '  doi = {10.1109/CVPR.2016.90}',
          '}',
        ].join('\n'),
        evidence_quotes: [{ location: 'Abstract', summary: 'ResNet', source_excerpt: 'residual learning', source_url: 'https://doi.org/10.1109/CVPR.2016.90' }],
        citation_verdicts: [],
        overall_citation_verdict: 'UNCITED',
      }
    );

    const outPath = path.join(ws, 'refs', 'canonical.bib');
    const res = bibCanonicalize({
      cwd: ws,
      bibPath,
      cardsDir,
      outPath,
      preserveKeys: true,
      preserveOrder: true,
      upgradePreprints: 'auto',
      style: 'infer',
    });
    assert.equal(res.ok, true);
    assert.equal(res.upgradedFromArxivCount, 1);

    const outBib = fs.readFileSync(outPath, 'utf8');
    assert.match(outBib, /@inproceedings\{he2016resnet,/);
    assert.match(outBib, /booktitle\s*=\s*\{Proceedings of the IEEE Conference on Computer Vision and Pattern Recognition \(CVPR\)\}/);
    assert.doesNotMatch(outBib, /\bjournal\s*=/i, 'stale preprint journal MUST NOT be merged back');
    assert.doesNotMatch(outBib, /\beprint\s*=/i, 'stale eprint MUST NOT be merged back');
    assert.doesNotMatch(outBib, /\barchiveprefix\s*=/i, 'stale archivePrefix MUST NOT be merged back');
    assert.doesNotMatch(outBib, /\bprimaryclass\s*=/i, 'stale primaryClass MUST NOT be merged back');
    assert.doesNotMatch(outBib, /arXiv preprint/i, 'stale preprint note MUST NOT be merged back');
    assert.match(outBib, /keywords\s*=\s*\{vision,residual\}/, 'non-preprint user extra field preserved');

    const audit = bibAudit({ cwd: ws, bibPath: outPath, cardsDir, keyPolicy: 'preserve' });
    assert.equal(audit.ok, true, JSON.stringify(audit.errors));
    assert.deepEqual(audit.errors, []);
    assert.deepEqual(audit.warnings, [], `upgraded entry must pass bib-audit with 0 warnings: ${JSON.stringify(audit.warnings)}`);
  });

  test('BLOCKING-02 paper-tools-cli defense-in-depth: rejects CONTROL_PLANE_GLOBS output targets (allows .gstack) & blocks non-coordinator APS_ROLE on init-workspace/revision-init', () => {
    const cleanWs = path.join(root, 'pcli-tcb');
    fs.mkdirSync(cleanWs, { recursive: true });
    makeModeEPaper(cleanWs);

    // Control-plane targets MUST be rejected with exit 2 across init-workspace / stage-deliverable / citation-map / template-probe
    for (const badRoot of ['.codex', '.claude', '.gemini', '.cursor', '.opencode', '.github/hooks', `.${SLUG}`]) {
      const rInit = runPaperCli(['init-workspace', '--cwd', cleanWs, '--paper-output-root', badRoot], { cwd: cleanWs });
      assert.equal(rInit.status, 2, `init-workspace --paper-output-root ${badRoot} must exit 2`);
      assert.match(rInit.json?.error || rInit.stderr, /control-plane|protected/i);
    }

    // Coexistence: .gstack/deliverables is ALLOWED
    const rGstack = runPaperCli(['init-workspace', '--cwd', cleanWs, '--paper-output-root', '.gstack/deliverables'], { cwd: cleanWs });
    assert.equal(rGstack.status, 0, rGstack.stdout + rGstack.stderr);

    // template-probe --out .claude/probe.json & citation-map --out-dir .codex rejected with exit 2
    writeRel(cleanWs, 'refs/r.bib', '@article{a, title={T}, author={A}, year={2024}}\n');
    assert.equal(runPaperCli(['template-probe', '--cwd', cleanWs, '--out', '.claude/probe.json'], { cwd: cleanWs }).status, 2);
    assert.equal(runPaperCli(['citation-map', '--cwd', cleanWs, '--bib', 'refs/r.bib', '--out-dir', '.codex'], { cwd: cleanWs }).status, 2);

    // Defense-in-depth: non-coordinator APS_ROLE worker blocked from init-workspace & revision-init (coordinator allowed)
    const workerEnv = isolatedHookEnv({ SWARM_STATE_ROOT: stateDir, APS_ROLE: 'draft-writer-1' });
    const coordEnv = isolatedHookEnv({ SWARM_STATE_ROOT: stateDir, APS_ROLE: 'coordinator' });
    const wInit = runPaperCli(['init-workspace', '--cwd', cleanWs, '--force'], { cwd: cleanWs, env: workerEnv });
    assert.equal(wInit.status, 2, 'APS_ROLE worker blocked from init-workspace');
    const wRev = runPaperCli(['revision-init', '--cwd', cleanWs, '--source-paper-dir', 'inputs/my-paper'], { cwd: cleanWs, env: workerEnv });
    assert.equal(wRev.status, 2, 'APS_ROLE worker blocked from revision-init');
    const cRev = runPaperCli(['revision-init', '--cwd', cleanWs, '--source-paper-dir', 'inputs/my-paper'], { cwd: cleanWs, env: coordEnv });
    assert.equal(cRev.status, 0, `APS_ROLE=coordinator allowed on revision-init: ${cRev.stdout + cRev.stderr}`);
  });
});
