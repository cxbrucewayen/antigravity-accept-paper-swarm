#!/usr/bin/env node
/**
 * Antigravity `PreToolUse` hook (`write_file|edit_file`) for accept-paper-swarm.
 * Enforces coexistence-safe ownership boundaries, the 5 symmetric Hard Kernel Invariants,
 * NTFS ADS interception and session-scoped freezes strictly for sessions belonging to THIS plugin.
 * Supports both object and JSON-serialized `toolCall.args` / `toolCall.arguments`, and forwards
 * `toolName` and the `Append` flag to the ownership engine.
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

let raw = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => {
  raw += chunk;
});
process.stdin.on('end', () => {
  let payload = {};
  try {
    payload = JSON.parse(raw || '{}');
    const toolCall = payload?.toolCall || payload?.tool_call || {};
    const rawArgs = toolCall.args ?? toolCall.arguments;
    const argsObj = parseToolArgs(rawArgs);
    const filePath = pickPath(argsObj);
    if (!filePath) {
      process.stdout.write('{"decision":"allow"}\n');
      return;
    }
    const res = checkSwarmOwnership({
      conversationId: payload?.conversationId || '',
      transcriptPath: payload?.transcriptPath || '',
      filePath,
      cwd: payload?.cwd || process.cwd(),
      toolName: String(toolCall.name || ''),
      appendMode: Boolean(argsObj.Append),
    });
    if (!res.allowed) {
      process.stdout.write(JSON.stringify({ decision: 'deny', reason: res.reason }) + '\n');
      return;
    }
    process.stdout.write('{"decision":"allow"}\n');
  } catch (err) {
    // Fail closed ONLY when a guard or worker transcript for THIS plugin is actually active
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
      process.stdout.write(
        JSON.stringify({
          decision: 'deny',
          reason: `[swarm-hook] Hook error while active guard is present (fail closed): ${err instanceof Error ? err.message : String(err)}`,
        }) + '\n'
      );
    } else {
      process.stdout.write('{"decision":"allow"}\n');
    }
  }
});
