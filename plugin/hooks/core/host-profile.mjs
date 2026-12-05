/**
 * Host profiles for accept-paper-swarm (Antigravity + Claude Code + OpenAI Codex CLI + Gemini CLI).
 *
 * One place that knows each host's write-tool names, how a subagent's identity reaches the hooks, and where
 * host-neutral runtime state lives. Everything else in core/ stays host-agnostic.
 */
import * as path from 'node:path';
import { PAPER_SWARM_ROLES, baseShardRole, homeDir, pluginSlug } from '../lib-swarm-scope.mjs';

export const HOSTS = Object.freeze(['antigravity', 'claude-code', 'codex', 'gemini-cli']);

const HOST_ALIASES = Object.freeze({
  antigravity: 'antigravity',
  agy: 'antigravity',
  'claude-code': 'claude-code',
  claude: 'claude-code',
  codex: 'codex',
  'codex-cli': 'codex',
  gpt: 'codex',
  'gemini-cli': 'gemini-cli',
  gemini: 'gemini-cli',
});

/** Canonical host id, or null for unknown input. */
export function normalizeHost(value) {
  const key = String(value || '').trim().toLowerCase();
  return Object.hasOwn(HOST_ALIASES, key) ? HOST_ALIASES[key] : null;
}

/** Prefix of every generated role subagent name (`aps-<role>`), used to recover identity from `agent_type`. */
export const AGENT_NAME_PREFIX = 'aps-';

export function agentNameForRole(role) {
  return `${AGENT_NAME_PREFIX}${baseShardRole(role)}`;
}

export const HOST_PROFILES = Object.freeze({
  antigravity: Object.freeze({
    id: 'antigravity',
    label: 'Google Antigravity',
    writeTools: Object.freeze(['write_file', 'edit_file']),
    readTools: Object.freeze(['read_file']),
    /** Worker identity comes from the native /swarm transcript (brief header / board assignment). */
    preToolIdentity: 'transcript',
    subagentStop: false,
  }),
  'claude-code': Object.freeze({
    id: 'claude-code',
    label: 'Claude Code',
    writeTools: Object.freeze(['Write', 'Edit', 'MultiEdit', 'NotebookEdit']),
    readTools: Object.freeze(['Read']),
    /** PreToolUse inside a subagent carries `agent_type` (`[plugin:]aps-<role>`). */
    preToolIdentity: 'agent_type',
    subagentStop: true,
  }),
  codex: Object.freeze({
    id: 'codex',
    label: 'OpenAI Codex CLI',
    writeTools: Object.freeze(['apply_patch', 'Edit', 'Write']),
    readTools: Object.freeze([]),
    /**
     * Observed on codex-cli 0.173: PreToolUse and SubagentStop inside a subagent carry `agent_id` + `agent_type`
     * (the docs only list them for SubagentStart/Stop). Older builds without them fall back to role-agnostic rules.
     */
    preToolIdentity: 'agent_type',
    subagentStop: true,
  }),
  'gemini-cli': Object.freeze({
    id: 'gemini-cli',
    label: 'Gemini CLI',
    writeTools: Object.freeze(['write_file', 'replace']),
    readTools: Object.freeze(['read_file']),
    /** Hook input carries no subagent identity and there is no SubagentStop event. */
    preToolIdentity: 'none',
    subagentStop: false,
  }),
});

export function hostProfile(host) {
  const id = normalizeHost(host);
  return id ? HOST_PROFILES[id] : null;
}

/**
 * Recovers the paper-swarm role from a host `agent_type` / subagent name. Accepts `aps-draft-writer`,
 * `aps-draft-writer-2`, `accept-paper-swarm:aps-draft-writer` and `plugin:sub:aps-draft-writer` forms.
 * Returns the (possibly sharded) role name, or null when the agent is not one of ours.
 */
export function roleFromAgentType(agentType) {
  if (typeof agentType !== 'string') return null;
  // Codex agent names conventionally use underscores (`aps_draft_writer`); normalize them to the role spelling
  const last = agentType.trim().split(':').pop().toLowerCase().replace(/_/g, '-');
  if (!last.startsWith(AGENT_NAME_PREFIX)) return null;
  const role = last.slice(AGENT_NAME_PREFIX.length);
  return PAPER_SWARM_ROLES.includes(baseShardRole(role)) ? role : null;
}

/**
 * Host-neutral runtime state root shared by hooks and by agents' shell-invoked CLIs on Claude Code, Codex and
 * Gemini CLI (session-role registry, stop-gate records). Antigravity keeps its historical `stateRoot()`.
 * Host plugin-data variables (PLUGIN_DATA, CLAUDE_PLUGIN_DATA) are deliberately ignored here: they are only set
 * for hook processes, so honoring them would split state between hooks and CLI invocations.
 */
export function neutralStateRoot(env = process.env) {
  if (env.SWARM_STATE_ROOT) return env.SWARM_STATE_ROOT;
  return path.join(homeDir(), '.accept-paper-swarm', 'state', pluginSlug());
}
