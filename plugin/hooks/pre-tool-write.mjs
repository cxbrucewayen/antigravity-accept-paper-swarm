#!/usr/bin/env node
/**
 * Antigravity `PreToolUse` hook (`write_file|edit_file|swarm`) for accept-paper-swarm.
 * Enforces coexistence-safe ownership boundaries, the Hard Kernel Invariants (including Invariant V
 * `swarm{action:"model"}` physical lock for non-coordinator workers), NTFS ADS interception and
 * session-scoped freezes strictly for sessions belonging to THIS plugin.
 * Supports both object and JSON-serialized `toolCall.args` / `toolCall.arguments`, and forwards
 * `toolName` and the `Append` flag to the ownership engine.
 *
 * Other hosts (Claude Code, Codex, Gemini CLI) use `hook-entry.mjs --host <host> --event pre-tool`, which shares
 * the same host-neutral ownership and model-switch lock core.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  checkSwarmModelSwitch,
  checkSwarmOwnership,
  initialSwarmTag,
  isPaperSwarmRole,
  isPlainObject,
  isSwarmToolName,
  ownershipFilePath,
  pluginSlug,
  readTranscriptHead,
  sanitizeId,
  stateRoot,
  transcriptMatchesThisPlugin,
} from './lib-swarm-scope.mjs';
import { recordGuardDenial, recordHookException, recordHostProtocolDrift } from './lib-swarm-diagnostics.mjs';

function parseToolArgs(rawArgs) {
  if (rawArgs === undefined || rawArgs === null) return {};
  if (typeof rawArgs === 'string') {
    const trimmed = rawArgs.trim();
    if (!trimmed) return {};
    const parsed = JSON.parse(trimmed);
    if (!isPlainObject(parsed)) {
      throw new Error('Malformed toolCall arguments JSON (expected plain object)');
    }
    return parsed;
  }
  if (isPlainObject(rawArgs)) return rawArgs;
  throw new Error('Malformed toolCall arguments (expected object or JSON string)');
}

function pickPath(args) {
  if (!isPlainObject(args)) return '';
  const p = args.Path ?? args.path ?? args.TargetFile ?? args.file_path ?? '';
  return typeof p === 'string' ? p.trim().replace(/^"(.*)"$/s, '$1') : '';
}

/**
 * Evaluates one Antigravity PreToolUse payload (object, or the raw stdin JSON string). Returns the hook decision
 * object (`{ decision: 'allow' }` or `{ decision: 'deny', reason }`). Fails closed on internal errors (including
 * unparseable stdin) ONLY when a guard or worker transcript for THIS plugin is actually active.
 */
export function evaluateAntigravityPreTool(payloadOrRaw, env = process.env) {
  let payload = {};
  try {
    payload = typeof payloadOrRaw === 'string' ? JSON.parse(payloadOrRaw || '{}') : payloadOrRaw || {};
    const toolCall = payload?.toolCall || payload?.tool_call || {};
    const rawToolName = String(toolCall.name ?? payload?.tool_name ?? payload?.toolName ?? '').trim();
    const rawArgs = toolCall.args ?? toolCall.arguments ?? payload?.tool_input ?? payload?.toolInput;
    const argsObj = parseToolArgs(rawArgs);

    // Invariant V (`AC-160-02`): O(1) memory-only short-circuit when `swarm` action !== 'model' (< 1 ms, 0 disk I/O)
    if (isSwarmToolName(rawToolName)) {
      const action =
        isPlainObject(argsObj) && Object.hasOwn(argsObj, 'action')
          ? String(argsObj.action ?? '').trim().toLowerCase()
          : '';
      if (action !== 'model') {
        return { decision: 'allow' };
      }
      const cwd = payload?.cwd || process.cwd();
      const modelRes = checkSwarmModelSwitch({
        conversationId:
          payload?.conversationId || payload?.conversation_id || payload?.session_id || payload?.sessionId || '',
        transcriptPath:
          payload?.transcriptPath ||
          payload?.transcript_path ||
          payload?.agent_transcript_path ||
          payload?.agentTranscriptPath ||
          '',
        cwd,
        agentType: payload?.agent_type || payload?.agentType || payload?.agent_name || payload?.agentName || '',
        teammateName: payload?.teammate_name || payload?.teammateName || '',
        env,
      });
      if (!modelRes.allowed) {
        try {
          recordGuardDenial(cwd, { reason: modelRes.reason, tool: rawToolName, host: 'antigravity', env });
        } catch { /* silent */ }
        return { decision: 'deny', reason: modelRes.reason };
      }
      return { decision: 'allow' };
    }

    const filePath = pickPath(argsObj);
    if (!filePath) return { decision: 'allow' };
    const cwd = payload?.cwd || process.cwd();
    const res = checkSwarmOwnership({
      conversationId: payload?.conversationId || payload?.conversation_id || payload?.session_id || '',
      transcriptPath: payload?.transcriptPath || payload?.transcript_path || '',
      filePath,
      cwd,
      toolName: rawToolName,
      appendMode: Boolean(argsObj.Append),
    });
    if (!res.allowed) {
      try {
        recordGuardDenial(cwd, { reason: res.reason, tool: rawToolName, host: 'antigravity', env });
      } catch { /* silent */ }
      return { decision: 'deny', reason: res.reason };
    }
    return { decision: 'allow' };
  } catch (err) {
    const cwd = payload?.cwd || process.cwd();
    const convId = payload?.conversationId || payload?.conversation_id || payload?.session_id || '';
    const transcriptPath = payload?.transcriptPath || payload?.transcript_path || '';
    let hasActiveGuard = false;
    try {
      const slug = pluginSlug();
      const sRoot = stateRoot(env);
      const rawEnvRole = String(env?.APS_ROLE || env?.APS_AGENT_ROLE || '').trim().toLowerCase().replace(/^@+/, '');
      const hasEnvWorker = Boolean(rawEnvRole) && rawEnvRole !== 'coordinator' && isPaperSwarmRole(rawEnvRole);
      const head = readTranscriptHead(transcriptPath);
      const foreignTag = initialSwarmTag(head);
      const inThisTranscript = (!foreignTag || foreignTag === slug.toLowerCase()) && transcriptMatchesThisPlugin(head, slug);
      hasActiveGuard =
        hasEnvWorker ||
        inThisTranscript ||
        fs.existsSync(ownershipFilePath(cwd)) ||
        fs.existsSync(path.join(path.resolve(cwd), `.${slug}`, 'active-run.json')) ||
        (convId && fs.existsSync(path.join(sRoot, 'locks', `${sanitizeId(convId)}.json`))) ||
        (convId && fs.existsSync(path.join(sRoot, 'freeze-sessions', `${sanitizeId(convId)}.txt`)));
    } catch {
      hasActiveGuard = true;
    }
    if (hasActiveGuard) {
      try {
        const msg = err instanceof Error ? err.message : String(err);
        if (/Malformed toolCall arguments/i.test(msg)) {
          recordHostProtocolDrift(cwd, { host: 'antigravity', event: 'pre-tool', payload, reason: 'TOOL_PAYLOAD_SKELETON_DRIFT', env });
        } else if (typeof payloadOrRaw === 'string' && err instanceof SyntaxError) {
          recordHostProtocolDrift(cwd, { host: 'antigravity', event: 'pre-tool', raw: payloadOrRaw, reason: 'UNPARSEABLE_HOOK_JSON', env });
        } else {
          recordHookException(cwd, { hook: 'pre-tool-write.mjs', host: 'antigravity', event: 'pre-tool', err, env });
        }
      } catch { /* silent */ }
      return {
        decision: 'deny',
        reason: `[swarm-hook] Hook error while active guard is present (fail closed): ${err instanceof Error ? err.message : String(err)}`,
      };
    }
    return { decision: 'allow' };
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename);
if (isMain) {
  let raw = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (chunk) => {
    raw += chunk;
  });
  process.stdin.on('end', () => {
    const res = evaluateAntigravityPreTool(raw);
    process.stdout.write((res.decision === 'allow' ? '{"decision":"allow"}' : JSON.stringify(res)) + '\n');
  });
}
