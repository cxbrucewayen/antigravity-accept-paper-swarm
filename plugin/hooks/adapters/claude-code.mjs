/**
 * Claude Code hook adapter (plugin `hooks/hooks.json`).
 *
 * PreToolUse  stdin: { session_id, transcript_path, cwd, hook_event_name, tool_name, tool_input, agent_id?, agent_type? }
 *             deny : { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason } }
 * SubagentStop/Stop stdin: { session_id, cwd, stop_hook_active, last_assistant_message, agent_type?, agent_transcript_path? }
 *             block: { decision: 'block', reason }
 * Allowing prints nothing, so Claude Code's normal permission flow (incl. bypass mode) continues unchanged.
 */
function str(v) {
  return typeof v === 'string' ? v : '';
}

function finalTextOf(payload) {
  return typeof payload?.last_assistant_message === 'string' ? payload.last_assistant_message : null;
}

export const claudeCodeAdapter = Object.freeze({
  host: 'claude-code',
  parsePreTool(payload) {
    const input = payload?.tool_input && typeof payload.tool_input === 'object' ? payload.tool_input : {};
    const p = str(input.file_path) || str(input.notebook_path) || str(input.path);
    return {
      sessionId: str(payload?.session_id),
      transcriptPath: str(payload?.transcript_path),
      cwd: str(payload?.cwd),
      toolName: str(payload?.tool_name),
      agentType: str(payload?.agent_type),
      targets: p ? [{ path: p, op: 'write' }] : [],
    };
  },
  parseStop(payload) {
    return {
      sessionId: str(payload?.session_id),
      cwd: str(payload?.cwd),
      agentType: str(payload?.agent_type),
      finalText: finalTextOf(payload),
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
