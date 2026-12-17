/**
 * Host-neutral identity resolution and shard `-k` caching for accept-paper-swarm hooks and CLIs.
 *
 * Resolution precedence (§7.2 + CSO BLOCKING-05 hardened, first hit wins):
 *   1. `APS_ROLE` environment variable             — set by the aps-swarm orchestrator for headless workers
 *   2. session-role registry                       — `<neutralStateRoot>/sessions/<sessionId>.json`
 *   3. persisted `agent-<agentId>.json` shard      — immutable once verified (ground-truth `transcript` may
 *                                                    supersede a provisional `pre-tool-agent` FIFO guess)
 *   4. subagent initial user prompt (24 KB head)   — Claude `agentTranscriptPath` / Codex `transcriptPath`
 *                                                    (strictly initial user/brief turns; NEVER assistant turns)
 *   5. `PreToolUse(Agent)` + `SubagentStart` FIFO  — lock-free per-enqueue atomic files claimed via `renameSync`
 *   6. host `agent_type` or `teammate_name`        — base role (`[plugin:]aps-<role>` / `<role>`)
 *   7. host main thread / Antigravity transcript   — Claude main thread = coordinator; Antigravity transcript
 *
 * Security invariant (BLOCKING-05): model-controlled `last_assistant_message` and assistant transcript turns are
 * NEVER trusted to upgrade/downgrade shard identity or poison `agent-<agentId>.json`.
 */
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  PAPER_SWARM_ROLES,
  atomicWriteJson,
  baseShardRole,
  detectSwarmWorkerRole,
  escapeRegExp,
  isPlainObject,
  pluginSlug,
  readTranscriptHead,
  sanitizeId,
} from '../lib-swarm-scope.mjs';
import { neutralStateRoot, normalizeHost, roleFromAgentType } from './host-profile.mjs';

export const COORDINATOR = 'coordinator';
export const AGENT_SHARD_SCHEMA = 'aps-agent-shard/1';
export const PENDING_SHARD_TTL_MS = 120 * 1000;
const SHARD_SUFFIX_RE = /-\d+$/;
const TRANSCRIPT_HEAD_BYTES = 24576;
let pendingSeq = 0;

/** Normalizes a role value: `@draft-writer-2` -> `draft-writer-2`; `coordinator` stays; invalid -> null. */
export function normalizeRoleValue(value) {
  if (typeof value !== 'string') return null;
  const v = value.trim().toLowerCase().replace(/^@/, '');
  if (!v) return null;
  if (v === COORDINATOR) return COORDINATOR;
  if (!/^[a-z0-9][a-z0-9-]{0,40}$/.test(v)) return null;
  return PAPER_SWARM_ROLES.includes(baseShardRole(v)) ? v : null;
}

/** Recovers a paper-swarm role from an Agent Teams `teammate_name` (`aps-draft-writer-2`, `draft-writer-2`, etc.). */
export function roleFromTeammateName(teammateName) {
  if (typeof teammateName !== 'string') return null;
  const trimmed = teammateName.trim();
  if (!trimmed) return null;
  const fromAgent = roleFromAgentType(trimmed);
  if (fromAgent) return fromAgent;
  const norm = normalizeRoleValue(trimmed.replace(/_/g, '-'));
  return norm && norm !== COORDINATOR ? norm : null;
}

export function isConcreteShardRole(role) {
  return typeof role === 'string' && SHARD_SUFFIX_RE.test(role) && PAPER_SWARM_ROLES.includes(baseShardRole(role));
}

export function sessionRegistryDir(env = process.env) {
  return path.join(neutralStateRoot(env), 'sessions');
}

function sessionRegistryFile(sessionId, env) {
  return path.join(sessionRegistryDir(env), `${sanitizeId(sessionId)}.json`);
}

function agentShardFile(agentId, env) {
  return path.join(sessionRegistryDir(env), `agent-${sanitizeId(agentId)}.json`);
}

function pendingShardPrefix(sessionId, baseRole) {
  return `pending-${sanitizeId(sessionId)}-${sanitizeId(baseShardRole(baseRole))}-`;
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

// ---------------------------------------------------------------------------------------------
// Shard `-k` cache (`agent-<agentId>.json`) & atomic per-file FIFO pending queue (§7.2, BLOCKING-05)
// ---------------------------------------------------------------------------------------------

/** Reads `<neutralStateRoot>/sessions/agent-<sanitizeId(agentId)>.json`. Returns the validated record or null. */
export function lookupAgentShard(agentId, env = process.env) {
  if (!agentId || typeof agentId !== 'string' || !agentId.trim()) return null;
  try {
    const rec = JSON.parse(fs.readFileSync(agentShardFile(agentId, env), 'utf8'));
    if (!isPlainObject(rec)) return null;
    if (rec.schema && rec.schema !== AGENT_SHARD_SCHEMA) return null;
    const role = normalizeRoleValue(rec.role);
    if (!role || role === COORDINATOR) return null;
    const baseRole = baseShardRole(role);
    return {
      schema: AGENT_SHARD_SCHEMA,
      agentId: typeof rec.agentId === 'string' && rec.agentId ? rec.agentId : agentId,
      role,
      baseRole,
      host: typeof rec.host === 'string' ? rec.host : '',
      sessionId: typeof rec.sessionId === 'string' ? rec.sessionId : '',
      source: typeof rec.source === 'string' ? rec.source : 'agent-cache',
      updatedAt: typeof rec.updatedAt === 'string' ? rec.updatedAt : '',
    };
  } catch {
    return null;
  }
}

/**
 * Persists an agent's resolved role/shard to `<neutralStateRoot>/sessions/agent-<sanitizeId(agentId)>.json`.
 * Concrete `-k` shards are immutable, EXCEPT ground-truth `source: 'transcript'` may supersede a provisional
 * `pre-tool-agent` FIFO entry for the same `baseRole` (preventing out-of-order FIFO lock-in).
 */
export function registerAgentShard({ agentId, role, host = '', sessionId = '', source = 'subagent-start', env = process.env } = {}) {
  if (!agentId || typeof agentId !== 'string' || !agentId.trim()) {
    throw new Error('registerAgentShard: agentId is required');
  }
  const normRole = normalizeRoleValue(role);
  if (!normRole || normRole === COORDINATOR) {
    throw new Error(`registerAgentShard: invalid worker role "${role}"`);
  }
  const normSource = typeof source === 'string' && source ? source : 'subagent-start';
  const file = agentShardFile(agentId, env);
  const existing = lookupAgentShard(agentId, env);
  if (existing && isConcreteShardRole(existing.role)) {
    const canSupersedeFifo =
      existing.source === 'pre-tool-agent' &&
      normSource === 'transcript' &&
      isConcreteShardRole(normRole) &&
      baseShardRole(normRole) === existing.baseRole;
    if (!canSupersedeFifo) {
      return { file, role: existing.role, baseRole: existing.baseRole, record: existing, preserved: true };
    }
  }
  const record = {
    schema: AGENT_SHARD_SCHEMA,
    agentId: agentId.trim(),
    role: normRole,
    baseRole: baseShardRole(normRole),
    host: normalizeHost(host) || String(host || ''),
    sessionId: typeof sessionId === 'string' ? sessionId : '',
    source: normSource,
    updatedAt: new Date().toISOString(),
  };
  atomicWriteJson(file, record);
  return { file, role: record.role, baseRole: record.baseRole, record, preserved: false };
}

function listPendingFiles(sessionId, baseRole, env) {
  const dir = sessionRegistryDir(env);
  if (!fs.existsSync(dir)) return [];
  const prefix = pendingShardPrefix(sessionId, baseRole);
  let entries;
  try {
    entries = fs.readdirSync(dir);
  } catch {
    return [];
  }
  return entries
    .filter((name) => name.startsWith(prefix) && name.endsWith('.json') && !name.includes('.claimed.') && !name.includes('.tmp.'))
    .sort()
    .map((name) => path.join(dir, name));
}

function isLiveTimestamp(createdAt, nowMs) {
  const ts = Date.parse(String(createdAt || ''));
  return Number.isFinite(ts) && nowMs - ts <= PENDING_SHARD_TTL_MS && ts - nowMs <= PENDING_SHARD_TTL_MS;
}

/**
 * Enqueues a concrete shard role from coordinator `PreToolUse(Agent)` as an atomic unique file
 * `pending-<sessionId>-<baseRole>-<tsPadded>-<seq>-<rand>.json` (TTL 120s).
 * Per-enqueue unique files eliminate concurrent RMW races across parallel Agent dispatches.
 */
export function queuePendingShard({ sessionId, baseRole = '', role, env = process.env, nowMs = Date.now() } = {}) {
  if (!sessionId || typeof sessionId !== 'string' || !sessionId.trim()) return null;
  const normRole = normalizeRoleValue(role);
  if (!normRole || normRole === COORDINATOR) return null;
  const base = baseRole ? baseShardRole(baseRole) : baseShardRole(normRole);
  if (!base || baseShardRole(normRole) !== base) return null;

  pendingSeq = (pendingSeq + 1) % 100000;
  const tsPart = String(Math.max(0, Math.floor(nowMs))).padStart(15, '0');
  const seqPart = String(pendingSeq).padStart(5, '0');
  const randPart = crypto.randomBytes(4).toString('hex');
  const file = path.join(
    sessionRegistryDir(env),
    `${pendingShardPrefix(sessionId, base)}${tsPart}-${seqPart}-${randPart}.json`
  );
  atomicWriteJson(file, {
    role: normRole,
    baseRole: base,
    createdAt: new Date(nowMs).toISOString(),
  });

  // Best-effort cap at 32 pending files per (session, baseRole)
  const all = listPendingFiles(sessionId, base, env);
  while (all.length > 32) {
    const oldest = all.shift();
    try {
      fs.unlinkSync(oldest);
    } catch {
      /* ignore */
    }
  }
  return { file, role: normRole, baseRole: base, queueLength: all.length };
}

/**
 * Atomically claims the oldest live pending shard file (FIFO, TTL 120s) via `fs.renameSync` so two
 * concurrent `SubagentStart` hook processes can never receive the same shard entry.
 */
export function consumePendingShard({ sessionId, baseRole, env = process.env, nowMs = Date.now() } = {}) {
  if (!sessionId || typeof sessionId !== 'string' || !sessionId.trim()) return null;
  const base = baseShardRole(baseRole);
  if (!base || !PAPER_SWARM_ROLES.includes(base)) return null;

  const files = listPendingFiles(sessionId, base, env);
  for (const file of files) {
    const claimed = `${file}.claimed.${process.pid}.${crypto.randomBytes(3).toString('hex')}`;
    try {
      fs.renameSync(file, claimed);
    } catch {
      // Lost claim race to a concurrent hook process or file already removed; try next oldest
      continue;
    }
    let rec = null;
    try {
      rec = JSON.parse(fs.readFileSync(claimed, 'utf8'));
    } catch {
      rec = null;
    } finally {
      try {
        fs.unlinkSync(claimed);
      } catch {
        /* ignore */
      }
    }
    if (!isPlainObject(rec) || typeof rec.role !== 'string') continue;
    if (!isLiveTimestamp(rec.createdAt, nowMs)) continue;
    const norm = normalizeRoleValue(rec.role);
    if (norm && norm !== COORDINATOR && baseShardRole(norm) === base) return norm;
  }
  return null;
}

// ---------------------------------------------------------------------------------------------
// Anti-spoofing shard extraction from initial user/coordinator brief ONLY (BLOCKING-05)
// ---------------------------------------------------------------------------------------------

function isAssistantTranscriptEntry(obj) {
  if (!isPlainObject(obj)) return false;
  const role = String(obj.role || '').toLowerCase();
  const type = String(obj.type || '').toLowerCase();
  const source = String(obj.source || '').toUpperCase();
  if (role === 'assistant' || role === 'model') return true;
  if (type === 'assistant' || type === 'planner_response' || type === 'agent_message') return true;
  if (source === 'MODEL') return true;
  if (Array.isArray(obj.tool_calls) && obj.tool_calls.length > 0) return true;
  if (isPlainObject(obj.message)) {
    const mRole = String(obj.message.role || '').toLowerCase();
    if (mRole === 'assistant' || mRole === 'model') return true;
    if (Array.isArray(obj.message.tool_calls) && obj.message.tool_calls.length > 0) return true;
  }
  if (isPlainObject(obj.payload)) {
    const pRole = String(obj.payload.role || '').toLowerCase();
    const pType = String(obj.payload.type || '').toLowerCase();
    if (pRole === 'assistant' || pRole === 'model') return true;
    if (pType === 'agent_message' || pType === 'assistant_message' || pType === 'function_call') return true;
  }
  if (isPlainObject(obj.item)) {
    const iRole = String(obj.item.role || '').toLowerCase();
    const iType = String(obj.item.type || '').toLowerCase();
    if (iRole === 'assistant' || iRole === 'model' || iType === 'agent_message') return true;
  }
  return false;
}

const TRUNCATED_ASSISTANT_LINE_RE = /"(?:role|type|source)"\s*:\s*"(?:assistant|model|PLANNER_RESPONSE|MODEL|agent_message|assistant_message)"/i;

function collectTextNodes(node, out, depth = 0) {
  if (depth > 5 || node === null || node === undefined) return;
  if (typeof node === 'string') {
    if (node.trim()) out.push(node);
    return;
  }
  if (Array.isArray(node)) {
    for (const item of node) collectTextNodes(item, out, depth + 1);
    return;
  }
  if (isPlainObject(node)) {
    if (isAssistantTranscriptEntry(node)) return;
    for (const key of ['content', 'text', 'message', 'prompt', 'payload', 'input']) {
      if (Object.hasOwn(node, key)) collectTextNodes(node[key], out, depth + 1);
    }
  }
}

/**
 * Extracts initial coordinator/user prompt texts ONLY (stopping before the first assistant/model turn
 * so model outputs inside a JSONL transcript can never spoof shard identity).
 */
function decodeCandidateTexts(rawText) {
  if (typeof rawText !== 'string' || !rawText.trim()) return [];
  const trimmed = rawText.trim();
  if (trimmed.startsWith('{')) {
    const out = [];
    const lines = rawText.split('\n');
    let sawJson = false;
    for (const line of lines) {
      const t = line.trim();
      if (!t || !t.startsWith('{')) continue;
      let obj = null;
      try {
        obj = JSON.parse(t);
        sawJson = true;
      } catch {
        // Truncated >24 KB line: only extract if it is NOT an assistant/model turn
        if (!TRUNCATED_ASSISTANT_LINE_RE.test(t)) {
          const m = /"(?:content|text|prompt|message)"\s*:\s*"((?:\\.|[^"\\])*)/.exec(t);
          if (m && m[1]) {
            try {
              out.push(JSON.parse(`"${m[1]}"`));
            } catch {
              out.push(m[1].replace(/\\n/g, '\n').replace(/\\"/g, '"').replace(/\\\\/g, '\\'));
            }
          }
        }
        break;
      }
      if (!isPlainObject(obj)) continue;
      if (isAssistantTranscriptEntry(obj)) break;
      collectTextNodes(obj, out, 0);
      if (out.length >= 24) break;
    }
    if (sawJson || out.length > 0) return out;
    // JSONL started with an assistant/model record or unparseable JSON — never fall back to raw text
    return [];
  }
  return [rawText];
}

function matchShardInPlainText(text, expectedBase, slug) {
  if (typeof text !== 'string' || !text) return null;
  const tagRe = new RegExp(`\\[swarm:${escapeRegExp(slug)}\\]\\s+@([a-z0-9][a-z0-9-]*-\\d+)\\b`, 'gi');
  for (const m of text.matchAll(tagRe)) {
    const norm = normalizeRoleValue(m[1]);
    if (norm && norm !== COORDINATOR && baseShardRole(norm) === expectedBase) return norm;
  }
  const lineRe = /(?:^|\r?\n)\s*(?:<[^>]+>\s*)*@([a-z0-9][a-z0-9-]*-\d+)\b/gi;
  for (const m of text.matchAll(lineRe)) {
    const norm = normalizeRoleValue(m[1]);
    if (norm && norm !== COORDINATOR && baseShardRole(norm) === expectedBase) return norm;
  }
  return null;
}

/**
 * Extracts a concrete `-k` shard role from coordinator brief or initial user transcript text.
 * Matches `[swarm:<slug>] @<role>-<k>` first, then line-start `@<role>-<k>`, strictly requiring
 * `baseShardRole(matched) === baseShardRole(expectedBaseRole)` and never inspecting assistant turns.
 */
export function extractShardFromText(text, expectedBaseRole, slug = pluginSlug()) {
  const expectedBase = baseShardRole(expectedBaseRole);
  if (!expectedBase || !PAPER_SWARM_ROLES.includes(expectedBase)) return null;
  if (typeof text !== 'string' || !text.trim()) return null;
  for (const candidate of decodeCandidateTexts(text)) {
    const matched = matchShardInPlainText(candidate, expectedBase, slug);
    if (matched) return matched;
  }
  return null;
}

/** Fallback extractor when a subagent has an `agent_id` + initial user transcript but no `agent_type` (requires explicit `[swarm:<slug>]`). */
function extractAnyTaggedRoleFromText(text, slug = pluginSlug()) {
  if (typeof text !== 'string' || !text.trim()) return null;
  const tagRe = new RegExp(`\\[swarm:${escapeRegExp(slug)}\\]\\s+@([a-z0-9][a-z0-9-]*)\\b`, 'gi');
  for (const candidate of decodeCandidateTexts(text)) {
    for (const m of candidate.matchAll(tagRe)) {
      const norm = normalizeRoleValue(m[1]);
      if (norm && norm !== COORDINATOR) return norm;
    }
  }
  return null;
}

/**
 * Resolves the concrete worker role (upgrading static `aps-<role>` to `<role>-<k>` whenever verified
 * from coordinator/host sources). Model-controlled `lastMessage` is NEVER trusted to alter shard identity.
 * Returns `{ role, source }` or `null`.
 */
export function resolveShardRole({
  host = '',
  env = process.env,
  sessionId = '',
  agentId = '',
  agentType = '',
  teammateName = '',
  transcriptPath = '',
  agentTranscriptPath = '',
  head = null,
  slug = pluginSlug(),
  allowConsumePending = true,
} = {}) {
  const hostId = normalizeHost(host);

  // 1. APS_ROLE / APS_AGENT_ROLE env var
  const envRole = normalizeRoleValue(env?.APS_ROLE || env?.APS_AGENT_ROLE);
  if (envRole === COORDINATOR) return null;
  if (envRole) return { role: envRole, source: 'env' };

  // 2. Session registry `<neutralStateRoot>/sessions/<sessionId>.json`
  const registered = lookupSessionRole(sessionId, env);
  if (registered && registered !== COORDINATOR) return { role: registered, source: 'registry' };

  const typeRole = roleFromAgentType(agentType);
  const teamRole = roleFromTeammateName(teammateName);
  const hintedRole = typeRole || teamRole;
  const expectedBase = hintedRole ? baseShardRole(hintedRole) : '';

  // 3. Persisted `agent-<agentId>.json` cache: immutable once verified; provisional `pre-tool-agent` FIFO
  //    entries may be superseded by ground-truth initial user prompt in `agentTranscriptPath` / `transcriptPath`.
  const cached = agentId ? lookupAgentShard(agentId, env) : null;
  if (cached && (!expectedBase || cached.baseRole === expectedBase) && isConcreteShardRole(cached.role) && cached.source !== 'pre-tool-agent') {
    return { role: cached.role, source: 'agent-cache' };
  }

  // If host already supplied a concrete shard in agent_type or teammate_name, persist & return
  if (hintedRole && isConcreteShardRole(hintedRole)) {
    if (agentId) {
      try {
        registerAgentShard({ agentId, role: hintedRole, host: hostId || host, sessionId, source: typeRole ? 'agent_type' : 'teammate_name', env });
      } catch {
        /* non-fatal */
      }
    }
    return { role: hintedRole, source: typeRole ? 'agent_type' : 'teammate_name' };
  }

  // 4. Subagent initial user transcript head (Claude Code uses `agentTranscriptPath` ONLY — never parent `transcriptPath`;
  //    Codex / other hosts may use `transcriptPath` which points to the subagent rollout JSONL).
  let transcriptHead = typeof head === 'string' ? head : '';
  if (!transcriptHead) {
    const candidatePath = agentTranscriptPath || (hostId !== 'claude-code' ? transcriptPath : '');
    if (candidatePath) transcriptHead = readTranscriptHead(candidatePath, TRANSCRIPT_HEAD_BYTES);
  }
  if (transcriptHead && expectedBase) {
    const fromTranscript = extractShardFromText(transcriptHead, expectedBase, slug);
    if (fromTranscript) {
      if (agentId) {
        try {
          registerAgentShard({ agentId, role: fromTranscript, host: hostId || host, sessionId, source: 'transcript', env });
        } catch {
          /* non-fatal */
        }
      }
      return { role: fromTranscript, source: 'transcript' };
    }
  } else if (transcriptHead && !expectedBase && agentId) {
    const tagged = extractAnyTaggedRoleFromText(transcriptHead, slug);
    if (tagged) {
      try {
        registerAgentShard({ agentId, role: tagged, host: hostId || host, sessionId, source: 'transcript', env });
      } catch {
        /* non-fatal */
      }
      return { role: tagged, source: 'transcript' };
    }
  }

  // If a provisional FIFO concrete shard was already cached and transcript had no override, use it
  if (cached && (!expectedBase || cached.baseRole === expectedBase) && isConcreteShardRole(cached.role)) {
    return { role: cached.role, source: 'agent-cache' };
  }

  // 5. Fallback FIFO pending queue (only when `SubagentStart` didn't fire before first tool call)
  if (allowConsumePending && agentId && sessionId && expectedBase) {
    const pending = consumePendingShard({ sessionId, baseRole: expectedBase, env });
    if (pending) {
      try {
        registerAgentShard({ agentId, role: pending, host: hostId || host, sessionId, source: 'pre-tool-agent', env });
      } catch {
        /* non-fatal */
      }
      return { role: pending, source: 'pre-tool-agent' };
    }
  }

  // 6. Cached unsharded role or base `agent_type` / `teammate_name`
  if (cached && (!expectedBase || cached.baseRole === expectedBase)) {
    return { role: cached.role, source: 'agent-cache' };
  }
  if (hintedRole) {
    return { role: hintedRole, source: typeRole ? 'agent_type' : 'teammate_name' };
  }
  return null;
}

function worker(role, source) {
  return { kind: 'worker', role, source };
}

/**
 * Resolves who is acting. Returns `{ kind: 'worker'|'coordinator'|'other-agent'|'unknown', role, source }`.
 * `other-agent` = a host subagent that is not one of ours (e.g. Claude Code's built-in Explore agent).
 */
export function resolveIdentity({
  host,
  env = process.env,
  sessionId,
  agentId,
  agentType,
  teammateName,
  conversationId,
  transcriptPath,
  agentTranscriptPath,
  head,
} = {}) {
  const hostId = normalizeHost(host);

  // 1. APS_ROLE / APS_AGENT_ROLE env var
  const envRole = normalizeRoleValue(env?.APS_ROLE || env?.APS_AGENT_ROLE);
  if (envRole === COORDINATOR) return { kind: 'coordinator', role: null, source: 'env' };
  if (envRole) return worker(envRole, 'env');

  const hasAgentType = typeof agentType === 'string' && agentType.trim().length > 0;
  const hasTeammate = typeof teammateName === 'string' && teammateName.trim().length > 0;
  const hasAgentId = typeof agentId === 'string' && agentId.trim().length > 0;
  const isSubagentCall = hasAgentType || hasTeammate || hasAgentId;

  // 2. Session registry — note: if parent session is registered as `coordinator`, a child subagent carrying
  //    `agent_id`/`agent_type`/`teammate_name` must NOT inherit coordinator immunity.
  const registered = lookupSessionRole(sessionId, env);
  if (registered === COORDINATOR && !isSubagentCall) {
    return { kind: 'coordinator', role: null, source: 'registry' };
  }
  if (registered && registered !== COORDINATOR) {
    return worker(registered, 'registry');
  }

  // 3-6. Subagent / teammate shard resolution (cache -> initial transcript -> pending FIFO -> base role)
  if (isSubagentCall) {
    const resolved = resolveShardRole({
      host: hostId || host,
      env,
      sessionId,
      agentId,
      agentType,
      teammateName,
      transcriptPath,
      agentTranscriptPath,
      head,
    });
    if (resolved) return worker(resolved.role, resolved.source);
    const otherSource = hasAgentType ? 'agent_type' : hasTeammate ? 'teammate_name' : 'agent_id';
    return { kind: 'other-agent', role: null, source: otherSource };
  }

  // 7. Host main-thread & Antigravity transcript
  if (hostId === 'claude-code') return { kind: 'coordinator', role: null, source: 'main-thread' };
  if (hostId === 'codex' && /^(1|true)$/i.test(String(env?.APS_CODEX_MAIN_COORDINATOR || '').trim())) {
    return { kind: 'coordinator', role: null, source: 'main-thread' };
  }

  if (hostId === 'antigravity' && transcriptPath) {
    const role = detectSwarmWorkerRole(conversationId || transcriptPath, transcriptPath, head ?? null);
    return role ? worker(role, 'transcript') : { kind: 'coordinator', role: null, source: 'transcript' };
  }

  return { kind: 'unknown', role: null, source: 'none' };
}
