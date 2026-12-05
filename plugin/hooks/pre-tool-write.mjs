#!/usr/bin/env node
/**
 * Antigravity `PreToolUse` hook (`write_file|edit_file`) for accept-paper-swarm.
 * Enforces coexistence-safe ownership boundaries, the 5 symmetric Hard Kernel Invariants,
 * NTFS ADS interception and session-scoped freezes strictly for sessions belonging to THIS plugin.
 * Supports both object and JSON-serialized `toolCall.args` / `toolCall.arguments`, and forwards
 * `toolName` and the `Append` flag to the ownership engine.
 *
 * Other hosts (Claude Code, Codex, Gemini CLI) use `hook-entry.mjs --host <host> --event pre-tool`, which shares
 * the same host-neutral ownership core.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  checkSwarmOwnership,
  initialSwarmTag,
  isPlainObject,
  ownershipFilePath,
  pluginSlug,
  readTranscriptHead,
  sanitizeId,
  stateRoot,
  transcriptMatchesThisPlugin,
} from './lib-swarm-scope.mjs';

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
export function evaluateAntigravityPreTool(payloadOrRaw) {
  let payload = {};
  try {
    payload = typeof payloadOrRaw === 'string' ? JSON.parse(payloadOrRaw || '{}') : payloadOrRaw || {};
    const toolCall = payload?.toolCall || payload?.tool_call || {};
    const rawArgs = toolCall.args ?? toolCall.arguments;
    const argsObj = parseToolArgs(rawArgs);
    const filePath = pickPath(argsObj);
    if (!filePath) return { decision: 'allow' };
    const res = checkSwarmOwnership({
      conversationId: payload?.conversationId || '',
      transcriptPath: payload?.transcriptPath || '',
      filePath,
      cwd: payload?.cwd || process.cwd(),
      toolName: String(toolCall.name || ''),
      appendMode: Boolean(argsObj.Append),
    });
    if (!res.allowed) return { decision: 'deny', reason: res.reason };
    return { decision: 'allow' };
  } catch (err) {
    const cwd = payload?.cwd || process.cwd();
    const convId = payload?.conversationId || '';
    const transcriptPath = payload?.transcriptPath || '';
    let hasActiveGuard = false;
    try {
      const slug = pluginSlug();
      const head = readTranscriptHead(transcriptPath);
      const foreignTag = initialSwarmTag(head);
      const inThisTranscript = (!foreignTag || foreignTag === slug.toLowerCase()) && transcriptMatchesThisPlugin(head, slug);
      hasActiveGuard =
        inThisTranscript ||
        fs.existsSync(ownershipFilePath(cwd)) ||
        (convId && fs.existsSync(path.join(stateRoot(), 'locks', `${sanitizeId(convId)}.json`))) ||
        (convId && fs.existsSync(path.join(stateRoot(), 'freeze-sessions', `${sanitizeId(convId)}.txt`)));
    } catch {
      hasActiveGuard = true;
    }
    if (hasActiveGuard) {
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
