/**
 * OpenAI Codex CLI hook adapter (plugin `hooks/hooks.json`, Claude-compatible output schema).
 *
 * PreToolUse  stdin: { session_id, transcript_path, cwd, hook_event_name, turn_id, tool_name, tool_use_id, tool_input }
 *             `apply_patch` (matched as apply_patch|Edit|Write) carries the patch in `tool_input.command`.
 *             No subagent identity is available here (session_id is the parent session for subagent calls).
 *             deny : { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason } }
 * SubagentStop/Stop stdin: { session_id, cwd, stop_hook_active, last_assistant_message, agent_id?, agent_type? }
 *             block: { decision: 'block', reason }
 */
import { parseApplyPatchTargets } from './apply-patch.mjs';

function str(v) {
  return typeof v === 'string' ? v : '';
}

export const codexAdapter = Object.freeze({
  host: 'codex',
  parsePreTool(payload) {
    const toolName = str(payload?.tool_name);
    const input = payload?.tool_input;
    let targets = [];
    if (/^apply_patch$/i.test(toolName) || (input && typeof input === 'object' && 'command' in input && /\*\*\*\s+(Add|Update|Delete)\s+File:/i.test(JSON.stringify(input.command)))) {
      targets = parseApplyPatchTargets(input && typeof input === 'object' ? input.command : input);
    } else if (input && typeof input === 'object') {
      const p = str(input.file_path) || str(input.path);
      if (p) targets = [{ path: p, op: 'write' }];
    }
    return {
      sessionId: str(payload?.session_id),
      transcriptPath: str(payload?.transcript_path),
      cwd: str(payload?.cwd),
      toolName,
      agentType: str(payload?.agent_type),
      targets,
    };
  },
  parseStop(payload) {
    return {
      sessionId: str(payload?.session_id),
      cwd: str(payload?.cwd),
      agentType: str(payload?.agent_type),
      finalText: typeof payload?.last_assistant_message === 'string' ? payload.last_assistant_message : null,
      stopHookActive: payload?.stop_hook_active === true,
    };
  },
  allow() {
    return { stdout: '', exitCode: 0 };
  },
  deny(reason) {
    return {
      stdout: JSON.stringify({
        hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: reason },
      }),
      exitCode: 0,
    };
  },
  block(reason) {
    return { stdout: JSON.stringify({ decision: 'block', reason }), exitCode: 0 };
  },
});
