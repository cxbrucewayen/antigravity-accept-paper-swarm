/**
 * OpenAI Codex CLI hook adapter (workspace `<ws>/.codex/hooks.json`, Claude-compatible output schema).
 *
 * PreToolUse   stdin: { session_id, transcript_path, cwd, hook_event_name, turn_id, tool_name, tool_use_id,
 *                       tool_input, agent_id?, agent_type? }
 *              - On codex-cli >= 0.173, subagent calls carry `agent_id` + `agent_type` (main thread omits both).
 *              - `apply_patch` passes the full `tool_input` object/string/array to `parseApplyPatchTargets(input)`
 *                (supporting `.command`, `.patch`, `.input`, string, and argv array).
 *              - `Bash` / `shell` / `exec_command` / `shell_command` normalize to `op: 'shell'`.
 *              deny : { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason } }
 * SubagentStart/SubagentStop/Stop stdin: { session_id, cwd, transcript_path?, stop_hook_active?,
 *                                          last_assistant_message?, agent_id?, agent_type? }
 *              block: { decision: 'block', reason }
 */
import { isSwarmToolName } from '../lib-swarm-scope.mjs';
import { parseApplyPatchTargets } from './apply-patch.mjs';

function str(v) {
  return typeof v === 'string' ? v : '';
}

const APPLY_PATCH_TOOL_RE = /^apply_patch$/i;
const DIRECT_WRITE_TOOL_RE = /^(Edit|Write)$/i;
const SHELL_TOOL_RE = /^(Bash|shell|exec_command|shell_command)$/i;

function extractShellCommand(input) {
  if (typeof input === 'string') return input;
  if (Array.isArray(input)) return input.filter((x) => typeof x === 'string').join(' ');
  if (input && typeof input === 'object') {
    if (typeof input.command === 'string') return input.command;
    if (Array.isArray(input.command)) return input.command.filter((x) => typeof x === 'string').join(' ');
    if (typeof input.cmd === 'string') return input.cmd;
    if (Array.isArray(input.cmd)) return input.cmd.filter((x) => typeof x === 'string').join(' ');
  }
  return '';
}

export const codexAdapter = Object.freeze({
  host: 'codex',
  parsePreTool(payload) {
    const toolName = str(payload?.tool_name);
    const input = payload?.tool_input;
    let op = 'unknown';
    let command = '';
    let targets = [];

    if (APPLY_PATCH_TOOL_RE.test(toolName)) {
      op = 'write';
      // Always pass the entire `input` so `.command`, `.patch`, `.input`, string, and argv forms all work
      targets = parseApplyPatchTargets(input);
    } else if (DIRECT_WRITE_TOOL_RE.test(toolName)) {
      op = 'write';
      if (input && typeof input === 'object') {
        const p = str(input.file_path) || str(input.path);
        if (p) targets = [{ path: p, op: 'write' }];
      }
    } else if (SHELL_TOOL_RE.test(toolName)) {
      op = 'shell';
      command = extractShellCommand(input);
    } else if (isSwarmToolName(toolName)) {
      op = 'swarm';
    } else {
      const inferredPatch = parseApplyPatchTargets(input);
      if (inferredPatch.length > 0) {
        op = 'write';
        targets = inferredPatch;
      }
    }

    return {
      sessionId: str(payload?.session_id),
      transcriptPath: str(payload?.transcript_path),
      agentTranscriptPath: '',
      cwd: str(payload?.cwd),
      toolName,
      rawToolInput: payload?.tool_input,
      agentId: str(payload?.agent_id),
      agentType: str(payload?.agent_type),
      teammateName: '',
      op,
      command,
      promptText: '',
      targets,
    };
  },
  parseSubagentStart(payload) {
    return {
      sessionId: str(payload?.session_id),
      cwd: str(payload?.cwd),
      agentId: str(payload?.agent_id),
      agentType: str(payload?.agent_type),
      teammateName: '',
      transcriptPath: str(payload?.transcript_path),
      agentTranscriptPath: '',
    };
  },
  parseStop(payload) {
    return {
      sessionId: str(payload?.session_id),
      cwd: str(payload?.cwd),
      agentId: str(payload?.agent_id),
      agentType: str(payload?.agent_type),
      teammateName: '',
      transcriptPath: str(payload?.transcript_path),
      agentTranscriptPath: '',
      finalText: typeof payload?.last_assistant_message === 'string' ? payload.last_assistant_message : null,
      stopHookActive: payload?.stop_hook_active === true,
    };
  },
  allow() {
    return { stdout: '', stderr: '', exitCode: 0 };
  },
  deny(reason) {
    return {
      stdout: JSON.stringify({
        hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: reason },
      }),
      stderr: '',
      exitCode: 0,
    };
  },
  block(reason) {
    return { stdout: JSON.stringify({ decision: 'block', reason }), stderr: '', exitCode: 0 };
  },
});
