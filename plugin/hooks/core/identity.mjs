/**
 * Host-neutral identity resolution for accept-paper-swarm hooks and CLIs.
 *
 * Resolution chain (first hit wins):
 *   1. `APS_ROLE` environment variable          — set by the aps-swarm orchestrator for headless workers
 *   2. session-role registry                     — `<state>/sessions/<sessionId>.json`, written by
 *                                                  `aps-runtime-cli register-session` (hosts that filter env)
 *   3. host `agent_type` (`[plugin:]aps-<role>`) — Claude Code PreToolUse/SubagentStop, Codex SubagentStop
 *   4. host main thread                          — Claude Code tool calls without `agent_type` = coordinator
 *   5. Antigravity native /swarm transcript      — existing `detectSwarmWorkerRole`
 * Anything else is `unknown` (Codex / Gemini CLI pre-write hooks in native interactive mode).
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  PAPER_SWARM_ROLES,
  atomicWriteJson,
  baseShardRole,
  detectSwarmWorkerRole,
  isPlainObject,
  sanitizeId,
} from '../lib-swarm-scope.mjs';
import { neutralStateRoot, normalizeHost, roleFromAgentType } from './host-profile.mjs';

export const COORDINATOR = 'coordinator';

/** Normalizes a role value: `@draft-writer-2` -> `draft-writer-2`; `coordinator` stays; invalid -> null. */
export function normalizeRoleValue(value) {
  if (typeof value !== 'string') return null;
  const v = value.trim().toLowerCase().replace(/^@/, '');
  if (!v) return null;
  if (v === COORDINATOR) return COORDINATOR;
  if (!/^[a-z0-9][a-z0-9-]{0,40}$/.test(v)) return null;
  return PAPER_SWARM_ROLES.includes(baseShardRole(v)) ? v : null;
}

export function sessionRegistryDir(env = process.env) {
  return path.join(neutralStateRoot(env), 'sessions');
}

function sessionRegistryFile(sessionId, env) {
  return path.join(sessionRegistryDir(env), `${sanitizeId(sessionId)}.json`);
}

export function registerSessionRole({ sessionId, role, host = '', env = process.env } = {}) {
  const normRole = normalizeRoleValue(role);
  if (!sessionId || typeof sessionId !== 'string') throw new Error('register-session: --session-id is required');
  if (!normRole) throw new Error(`register-session: invalid role "${role}" (expected one of the 18 roles, a shard like draft-writer-2, or coordinator)`);
  const file = sessionRegistryFile(sessionId, env);
  atomicWriteJson(file, {
    sessionId,
    role: normRole,
    host: normalizeHost(host) || '',
    registeredAt: new Date().toISOString(),
  });
  return { file, role: normRole };
}

export function unregisterSessionRole({ sessionId, env = process.env } = {}) {
  if (!sessionId) return false;
  const file = sessionRegistryFile(sessionId, env);
  try {
    fs.unlinkSync(file);
    return true;
  } catch {
    return false;
  }
}

export function lookupSessionRole(sessionId, env = process.env) {
  if (!sessionId || typeof sessionId !== 'string') return null;
  try {
    const rec = JSON.parse(fs.readFileSync(sessionRegistryFile(sessionId, env), 'utf8'));
    return isPlainObject(rec) ? normalizeRoleValue(rec.role) : null;
  } catch {
    return null;
  }
}

function worker(role, source) {
  return { kind: 'worker', role, source };
}

/**
 * Resolves who is acting. Returns `{ kind: 'worker'|'coordinator'|'other-agent'|'unknown', role, source }`.
 * `other-agent` = a host subagent that is not one of ours (e.g. Claude Code's built-in Explore agent): it is
 * treated like an ordinary agent and never bound by role rules.
 */
export function resolveIdentity({ host, env = process.env, sessionId, agentType, conversationId, transcriptPath, head } = {}) {
  const hostId = normalizeHost(host);

  const envRole = normalizeRoleValue(env?.APS_ROLE);
  if (envRole === COORDINATOR) return { kind: 'coordinator', role: null, source: 'env' };
  if (envRole) return worker(envRole, 'env');

  const registered = lookupSessionRole(sessionId, env);
  if (registered === COORDINATOR) return { kind: 'coordinator', role: null, source: 'registry' };
  if (registered) return worker(registered, 'registry');

  if (typeof agentType === 'string' && agentType.trim()) {
    const fromAgent = roleFromAgentType(agentType);
    if (fromAgent) return worker(fromAgent, 'agent_type');
    return { kind: 'other-agent', role: null, source: 'agent_type' };
  }

  if (hostId === 'claude-code') return { kind: 'coordinator', role: null, source: 'main-thread' };

  if (hostId === 'antigravity' && transcriptPath) {
    const role = detectSwarmWorkerRole(conversationId || transcriptPath, transcriptPath, head ?? null);
    return role ? worker(role, 'transcript') : { kind: 'coordinator', role: null, source: 'transcript' };
  }

  return { kind: 'unknown', role: null, source: 'none' };
}
