/**
 * Claude Code hook adapter (plugin `hooks/hooks.json`, Claude Code >= 2.1.139).
 *
 * PreToolUse   stdin: { session_id, transcript_path, agent_transcript_path?, cwd, hook_event_name,
 *                       tool_name, tool_input, agent_id?, agent_type?, teammate_name? }
 *              deny : { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason } }
 * SubagentStart stdin: { session_id, cwd, agent_id?, agent_type?, teammate_name?, transcript_path?, agent_transcript_path? }
 * SubagentStop/Stop stdin: { session_id, cwd, stop_hook_active, last_assistant_message, agent_id?, agent_type?,
 *                            teammate_name?, transcript_path?, agent_transcript_path? }
 *              block: { decision: 'block', reason } (exitCode: 0)
 * TeammateIdle/TaskCompleted (Agent Teams):
 *              block: stderr = reason, stdout = '', exitCode: 2
 */
import * as path from 'node:path';
import { isSwarmToolName } from '../lib-swarm-scope.mjs';

function str(v) {
  return typeof v === 'string' ? v : '';
}

function finalTextOf(payload, event) {
  if (typeof payload?.last_assistant_message === 'string') return payload.last_assistant_message;
  if (event === 'teammate-idle' || event === 'task-completed') {
    for (const k of ['task_result', 'result', 'output', 'summary', 'message']) {
      if (typeof payload?.[k] === 'string') return payload[k];
    }
  }
  return null;
}

const WRITE_TOOL_RE = /^(Write|Edit|MultiEdit|NotebookEdit)$/i;
const READ_TOOL_RE = /^Read$/i;
const SEARCH_TOOL_RE = /^(Grep|Glob)$/i;
const SHELL_TOOL_RE = /^(Bash|PowerShell)$/i;
const AGENT_TOOL_RE = /^Agent$/i;
const TRAVERSAL_SEG_RE = /(?:^|[/\\])\.\.(?:$|[/\\])/;
const ABS_GLOB_RE = /^(?:[A-Za-z]:[/\\]|[/\\]|~(?:[/\\]|$))/;

function collectSearchTargets(toolName, input) {
  const basePath = str(input.path);
  const targets = [{ path: basePath, op: 'search' }];
  // Inspect glob/include (and `pattern` for Glob) so `../` traversal or absolute patterns cannot escape `path`
  const globFields = /^Glob$/i.test(toolName)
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
      // Traversal in search globs is always treated as escaping the scoped subtree for blind checkers
      targets.push({ path: '', op: 'search' });
    }
  }
  return targets;
}

export const claudeCodeAdapter = Object.freeze({
  host: 'claude-code',
  parsePreTool(payload) {
    const toolName = str(payload?.tool_name);
    const input = payload?.tool_input && typeof payload.tool_input === 'object' ? payload.tool_input : {};
    let op = 'unknown';
    let command = '';
    let promptText = '';
    let targetAgentType = '';
    let targets = [];

    if (WRITE_TOOL_RE.test(toolName)) {
      op = 'write';
      const p = str(input.file_path) || str(input.notebook_path) || str(input.path);
      if (p) targets = [{ path: p, op: 'write' }];
    } else if (READ_TOOL_RE.test(toolName)) {
      op = 'read';
      const p = str(input.file_path) || str(input.path);
      // Preserve empty target so blind checkers fail closed on empty/unparseable Read payloads (ADV-09)
      targets = [{ path: p, op: 'read' }];
    } else if (SEARCH_TOOL_RE.test(toolName)) {
      op = 'search';
      targets = collectSearchTargets(toolName, input);
    } else if (SHELL_TOOL_RE.test(toolName)) {
      op = 'shell';
      command = str(input.command) || str(input.cmd);
    } else if (AGENT_TOOL_RE.test(toolName)) {
      op = 'agent';
      promptText = str(input.prompt);
      targetAgentType = str(input.subagent_type) || str(input.agent_type) || str(input.name);
    } else if (isSwarmToolName(toolName)) {
      op = 'swarm';
    }

    return {
      sessionId: str(payload?.session_id),
      transcriptPath: str(payload?.transcript_path),
      agentTranscriptPath: str(payload?.agent_transcript_path),
      cwd: str(payload?.cwd),
      toolName,
      rawToolInput: payload?.tool_input,
      agentId: str(payload?.agent_id),
      agentType: str(payload?.agent_type),
      teammateName: str(payload?.teammate_name),
      op,
      command,
      promptText,
      targetAgentType,
      targets,
    };
  },
  parseSubagentStart(payload) {
    return {
      sessionId: str(payload?.session_id),
      cwd: str(payload?.cwd),
      agentId: str(payload?.agent_id),
      agentType: str(payload?.agent_type),
      teammateName: str(payload?.teammate_name),
      transcriptPath: str(payload?.transcript_path),
      agentTranscriptPath: str(payload?.agent_transcript_path),
    };
  },
  parseStop(payload, event = 'stop') {
    return {
      sessionId: str(payload?.session_id),
      cwd: str(payload?.cwd),
      agentId: str(payload?.agent_id),
      agentType: str(payload?.agent_type),
      teammateName: str(payload?.teammate_name),
      transcriptPath: str(payload?.transcript_path),
      agentTranscriptPath: str(payload?.agent_transcript_path),
      finalText: finalTextOf(payload, event),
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
  block(reason, event = 'stop') {
    if (event === 'teammate-idle' || event === 'task-completed') {
      return { stdout: '', stderr: String(reason || ''), exitCode: 2 };
    }
    return { stdout: JSON.stringify({ decision: 'block', reason }), stderr: '', exitCode: 0 };
  },
});
