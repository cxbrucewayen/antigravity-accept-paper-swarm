/**
 * Gemini CLI hook adapter (extension `hooks/hooks.json`).
 *
 * BeforeTool stdin: { session_id, transcript_path, cwd, hook_event_name, timestamp, tool_name, tool_input,
 *                     agent_name?, agent_type?, agent_id? }
 *            - `write_file|replace` -> `op: 'write'`
 *            - `read_file`          -> `op: 'read'`
 *            - `grep_search|glob`   -> `op: 'search'`
 *            - `run_shell_command`  -> `op: 'shell'`
 *            deny : { decision: 'deny', reason }
 * AfterAgent stdin: { session_id, cwd, prompt, prompt_response, stop_hook_active, agent_name?, agent_type? }
 *            retry: { decision: 'deny', reason }  (the reason becomes a new prompt and the turn retries)
 * Forward-compatible with future Gemini CLI subagent identity fields (`agent_name || agent_type`).
 */
import * as path from 'node:path';
import { isSwarmToolName } from '../lib-swarm-scope.mjs';

function str(v) {
  return typeof v === 'string' ? v : '';
}

const WRITE_TOOL_RE = /^(write_file|replace)$/i;
const READ_TOOL_RE = /^read_file$/i;
const SEARCH_TOOL_RE = /^(grep_search|glob)$/i;
const SHELL_TOOL_RE = /^run_shell_command$/i;
const TRAVERSAL_SEG_RE = /(?:^|[/\\])\.\.(?:$|[/\\])/;
const ABS_GLOB_RE = /^(?:[A-Za-z]:[/\\]|[/\\]|~(?:[/\\]|$))/;

function collectSearchTargets(toolName, input) {
  const basePath = str(input.path) || str(input.dir_path) || str(input.directory);
  const targets = [{ path: basePath, op: 'search' }];
  const globFields = /^glob$/i.test(toolName)
    ? [str(input.pattern), str(input.glob), str(input.include)]
    : [str(input.glob), str(input.include)];
  for (const pat of globFields) {
    if (!pat) continue;
    const hasTraversal = TRAVERSAL_SEG_RE.test(pat);
    const isAbs = ABS_GLOB_RE.test(pat);
    if (!hasTraversal && !isAbs) continue;
    const prefix = pat.replace(/[*?[\]{}].*$/, '').replace(/[/\\]+$/, '');
    if (isAbs) {
      targets.push({ path: prefix || pat, op: 'search' });
    } else {
      const joined = basePath ? path.posix.normalize(path.posix.join(basePath.replace(/\\/g, '/'), prefix.replace(/\\/g, '/'))) : prefix;
      targets.push({ path: joined === '.' ? '' : joined, op: 'search' });
      targets.push({ path: '', op: 'search' });
    }
  }
  return targets;
}

export const geminiCliAdapter = Object.freeze({
  host: 'gemini-cli',
  parsePreTool(payload) {
    const toolName = str(payload?.tool_name);
    const input = payload?.tool_input && typeof payload.tool_input === 'object' ? payload.tool_input : {};
    let op = 'unknown';
    let command = '';
    let targets = [];

    if (WRITE_TOOL_RE.test(toolName)) {
      op = 'write';
      const p = str(input.file_path) || str(input.absolute_path) || str(input.path);
      if (p) targets = [{ path: p, op: 'write' }];
    } else if (READ_TOOL_RE.test(toolName)) {
      op = 'read';
      const p = str(input.file_path) || str(input.absolute_path) || str(input.path);
      targets = [{ path: p, op: 'read' }];
    } else if (SEARCH_TOOL_RE.test(toolName)) {
      op = 'search';
      targets = collectSearchTargets(toolName, input);
    } else if (SHELL_TOOL_RE.test(toolName)) {
      op = 'shell';
      command = str(input.command);
    } else if (isSwarmToolName(toolName)) {
      op = 'swarm';
    }

    return {
      sessionId: str(payload?.session_id),
      transcriptPath: str(payload?.transcript_path),
      agentTranscriptPath: '',
      cwd: str(payload?.cwd) || str(process.env.GEMINI_CWD) || str(process.env.GEMINI_PROJECT_DIR),
      toolName,
      rawToolInput: payload?.tool_input,
      agentId: str(payload?.agent_id),
      agentType: str(payload?.agent_name) || str(payload?.agent_type),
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
      cwd: str(payload?.cwd) || str(process.env.GEMINI_CWD) || str(process.env.GEMINI_PROJECT_DIR),
      agentId: str(payload?.agent_id),
      agentType: str(payload?.agent_name) || str(payload?.agent_type),
      teammateName: '',
      transcriptPath: str(payload?.transcript_path),
      agentTranscriptPath: '',
    };
  },
  parseStop(payload) {
    return {
      sessionId: str(payload?.session_id),
      cwd: str(payload?.cwd) || str(process.env.GEMINI_CWD) || str(process.env.GEMINI_PROJECT_DIR),
      agentId: str(payload?.agent_id),
      agentType: str(payload?.agent_name) || str(payload?.agent_type),
      teammateName: '',
      transcriptPath: str(payload?.transcript_path),
      agentTranscriptPath: '',
      finalText:
        typeof payload?.prompt_response === 'string'
          ? payload.prompt_response
          : typeof payload?.last_assistant_message === 'string'
            ? payload.last_assistant_message
            : null,
      stopHookActive: payload?.stop_hook_active === true,
    };
  },
  allow() {
    return { stdout: '{}', stderr: '', exitCode: 0 };
  },
  deny(reason) {
    return { stdout: JSON.stringify({ decision: 'deny', reason }), stderr: '', exitCode: 0 };
  },
  block(reason) {
    return { stdout: JSON.stringify({ decision: 'deny', reason }), stderr: '', exitCode: 0 };
  },
});
