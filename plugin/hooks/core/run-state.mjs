/**
 * Workspace "active run" marker for hosts whose pre-write hooks cannot identify the writing subagent
 * (Codex, Gemini CLI in native interactive mode).
 *
 * While `<cwd>/.<slug>/active-run.json` exists, role-agnostic invariants (read-only user source/data, frozen
 * revision TCB, plugin control dir, official templates) are enforced for every agent in that workspace. Outside a
 * run the hooks stay silent, so ordinary coding sessions in the same project (e.g. editing src/ experiment code)
 * are never blocked. The coordinator starts/stops a run with `aps-runtime-cli run start|stop`.
 */
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  COORDINATOR_LEDGER_GLOBS,
  FORBIDDEN_OBJECT_KEYS,
  RETRO_PROPOSAL_REL,
  atomicWriteJson,
  isPlainObject,
  pluginSlug,
} from '../lib-swarm-scope.mjs';
import { normalizeHost, resolveApsUserHome, workspaceStateKey } from './host-profile.mjs';

export function activeRunFile(cwd, slug = pluginSlug()) {
  return path.join(path.resolve(cwd || process.cwd()), `.${slug}`, 'active-run.json');
}

export function readActiveRun(cwd, slug = pluginSlug()) {
  try {
    const rec = JSON.parse(fs.readFileSync(activeRunFile(cwd, slug), 'utf8'));
    return isPlainObject(rec) ? rec : { corrupt: true };
  } catch (err) {
    if (err && err.code === 'ENOENT') return null;
    // Unreadable marker: treat as active (fail closed toward enforcement)
    return { corrupt: true };
  }
}

export function isRunActive(cwd, slug = pluginSlug()) {
  return readActiveRun(cwd, slug) !== null;
}

export function startRun({ cwd, host = '', mode = '', slug = pluginSlug() } = {}) {
  const file = activeRunFile(cwd, slug);
  const record = {
    plugin: slug,
    host: normalizeHost(host) || String(host || ''),
    mode: String(mode || ''),
    startedAt: new Date().toISOString(),
  };
  atomicWriteJson(file, record);
  return { file, record };
}

export function stopRun({ cwd, slug = pluginSlug() } = {}) {
  const file = activeRunFile(cwd, slug);
  try {
    fs.unlinkSync(file);
    return { file, stopped: true };
  } catch {
    return { file, stopped: false };
  }
}

// ---------------------------------------------------------------------------------------------
// v1.7.0 coordinator ledger seals + coordinator turn-end marker (arch §2.3, decisions K5/K6).
// Both live under the TCB state root (outside the workspace, worker-write-protected).
// ---------------------------------------------------------------------------------------------

const LEDGER_SEAL_SCHEMA = 'aps-ledger-seals/1';
const TURN_END_SCHEMA = 'aps-turn-end/1';
const TURN_END_SOURCES = Object.freeze(['stop-hook', 'host-stop']);

function normalizeLedgerRel(rel) {
  const r = String(rel || '').replace(/\\/g, '/').replace(/^(?:\.\/)+/, '');
  return COORDINATOR_LEDGER_GLOBS.includes(r) ? r : null;
}

function stateFile(sub, cwd, env) {
  return path.join(resolveApsUserHome({ kind: 'state', env }), sub, `${workspaceStateKey(cwd)}.json`);
}

function readJsonObject(file) {
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    return isPlainObject(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function fileSha256(abs) {
  const st = fs.lstatSync(abs);
  if (!st.isFile()) return null;
  return crypto.createHash('sha256').update(fs.readFileSync(abs)).digest('hex');
}

function readSeals(file) {
  const rec = readJsonObject(file);
  const out = {};
  if (!rec || rec.schema !== LEDGER_SEAL_SCHEMA || !isPlainObject(rec.seals)) return out;
  for (const [rel, seal] of Object.entries(rec.seals)) {
    if (FORBIDDEN_OBJECT_KEYS.has(rel) || !normalizeLedgerRel(rel) || !isPlainObject(seal)) continue;
    if (typeof seal.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(seal.sha256)) continue;
    out[rel] = { sha256: seal.sha256, sealedAt: typeof seal.sealedAt === 'string' ? seal.sealedAt : '' };
  }
  return out;
}

/** Called by the CLI after writing a coordinator ledger; ignores non-ledger rels (null). Never throws. */
export function sealLedgerWrite({ cwd, rel, env = process.env } = {}) {
  try {
    const r = normalizeLedgerRel(rel);
    if (!r || !cwd) return null;
    const sha256 = fileSha256(path.join(path.resolve(cwd), ...r.split('/')));
    if (!sha256) return null;
    const file = stateFile('ledger-seals', cwd, env);
    const seals = readSeals(file);
    seals[r] = { sha256, sealedAt: new Date().toISOString() };
    atomicWriteJson(file, { schema: LEDGER_SEAL_SCHEMA, seals });
    return { rel: r, sha256 };
  } catch {
    return null;
  }
}

/** True only when the ledger file's current sha256 equals its seal; missing/corrupt file or seal → false. */
export function isLedgerWriteSealed({ cwd, rel, env = process.env } = {}) {
  try {
    const r = normalizeLedgerRel(rel);
    if (!r || !cwd) return false;
    const seal = readSeals(stateFile('ledger-seals', cwd, env))[r];
    if (!seal) return false;
    return fileSha256(path.join(path.resolve(cwd), ...r.split('/'))) === seal.sha256;
  } catch {
    return false;
  }
}

/** Stop-type hooks call this when the coordinator's turn ends; writes only if a retro proposal exists. Never throws. */
export function recordCoordinatorTurnEnd({ cwd, env = process.env, source = 'stop-hook' } = {}) {
  try {
    if (!cwd || typeof cwd !== 'string') return false;
    if (!fs.existsSync(path.join(path.resolve(cwd), ...RETRO_PROPOSAL_REL.split('/')))) return false;
    atomicWriteJson(stateFile('turn-ends', cwd, env), {
      schema: TURN_END_SCHEMA,
      lastTurnEndAt: new Date().toISOString(),
      source: TURN_END_SOURCES.includes(source) ? source : 'stop-hook',
    });
    return true;
  } catch {
    return false;
  }
}

/** ISO timestamp of the coordinator's last recorded turn end in this workspace, or null. */
export function readLastCoordinatorTurnEnd({ cwd, env = process.env } = {}) {
  try {
    if (!cwd) return null;
    const rec = readJsonObject(stateFile('turn-ends', cwd, env));
    if (!rec || rec.schema !== TURN_END_SCHEMA || typeof rec.lastTurnEndAt !== 'string') return null;
    return Number.isNaN(Date.parse(rec.lastTurnEndAt)) ? null : rec.lastTurnEndAt;
  } catch {
    return null;
  }
}
