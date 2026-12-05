/**
 * Gemini CLI hook adapter (extension `hooks/hooks.json`).
 *
 * BeforeTool stdin: { session_id, transcript_path, cwd, hook_event_name, timestamp, tool_name, tool_input }
 *            (`write_file` / `replace` carry `tool_input.file_path`). No subagent identity is available.
 *            deny : { decision: 'deny', reason }
 * AfterAgent stdin: { session_id, cwd, prompt, prompt_response, stop_hook_active }
 *            retry: { decision: 'deny', reason }  (the reason becomes a new prompt and the turn retries)
 * There is no SubagentStop event on Gemini CLI.
 */
function str(v) {
  return typeof v === 'string' ? v : '';
}

export const geminiCliAdapter = Object.freeze({
  host: 'gemini-cli',
  parsePreTool(payload) {
    const input = payload?.tool_input && typeof payload.tool_input === 'object' ? payload.tool_input : {};
    const p = str(input.file_path) || str(input.absolute_path) || str(input.path);
    return {
      sessionId: str(payload?.session_id),
      transcriptPath: str(payload?.transcript_path),
      cwd: str(payload?.cwd) || str(process.env.GEMINI_CWD) || str(process.env.GEMINI_PROJECT_DIR),
      toolName: str(payload?.tool_name),
      agentType: '',
      targets: p ? [{ path: p, op: 'write' }] : [],
    };
  },
  parseStop(payload) {
    return {
      sessionId: str(payload?.session_id),
      cwd: str(payload?.cwd) || str(process.env.GEMINI_CWD) || str(process.env.GEMINI_PROJECT_DIR),
      agentType: '',
      finalText: typeof payload?.prompt_response === 'string' ? payload.prompt_response : null,
      stopHookActive: payload?.stop_hook_active === true,
    };
  },
  allow() {
    return { stdout: '{}', exitCode: 0 };
  },
  deny(reason) {
    return { stdout: JSON.stringify({ decision: 'deny', reason }), exitCode: 0 };
  },
  block(reason) {
    return { stdout: JSON.stringify({ decision: 'deny', reason }), exitCode: 0 };
  },
});
