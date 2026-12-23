/**
 * Coexistence-safe Swarm Scope, Role Detection & Symmetric Zero-Trust File-Ownership Engine
 * for `accept-paper-swarm` v1.0.0 (zero external dependencies, Node.js >= 20).
 *
 * Guarantees:
 *   1. Uses Antigravity's injected `PLUGIN_ROOT` / `PLUGIN_DATA` environment variables.
 *   2. Fast-path isolation (< 5 ms): returns `{ allowed: true, skipped: true }` for any conversation
 *      or workspace that does not belong to THIS plugin (gstack-swarm, eureka-research-swarm and
 *      ordinary chats are never blocked).
 *   3. Worker `@role` extraction from `transcriptPath` (first-line `@<role>` brief or the native
 *      `Your assignment (recorded on the board as #N for @<role>)` wrapper), > 24 KB truncated-line
 *      tolerance, prototype-pollution-safe dictionaries, and absolute Coordinator immunity.
 *   4. `enforceHardKernelInvariants` (5 symmetric invariants) runs BEFORE `.accept-paper-swarm/ownership.json`
 *      so a misconfigured manifest can never grant checkers write access to production artifacts.
 *   5. `PAPER_SWARM_ROLES` + `DEFAULT_OWNERSHIP` are the single source of truth for the 17 specialist roles
 *      (consumed by stop-gate.mjs, paper-tools-cli.mjs init-workspace and scripts/validate-plugin.mjs).
 */
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

// ---------------------------------------------------------------------------------------------
// Single source of truth: 18 specialist roles + default ownership matrix
// ---------------------------------------------------------------------------------------------

export const PAPER_SWARM_ROLES = Object.freeze([
  'pdf-reader', 'pdf-checker',
  'style-builder', 'style-checker',
  'asset-organizer', 'asset-checker',
  'lit-researcher', 'lit-checker',
  'outline-planner',
  'draft-writer', 'draft-checker',
  'latex-typesetter', 'latex-checker',
  'sim-critic', 'critic-checker',
  'paper-reviser', 'revision-checker',
  'deai-checker',
]);

function deepFreeze(obj) {
  for (const v of Object.values(obj)) {
    if (v && typeof v === 'object' && !Object.isFrozen(v)) deepFreeze(v);
  }
  return Object.freeze(obj);
}

/** Default `.accept-paper-swarm/ownership.json` (architecture spec sections 4.1 & 8.1.1). */
export const DEFAULT_OWNERSHIP = deepFreeze({
  'pdf-reader': {
    allow: ['work/01-exemplars/parsed/**', 'work/blackboard/tickets/pdf-reader*.json'],
    deny: ['work/**/audit/**', 'src/**', 'data/**', 'inputs/**'],
  },
  'pdf-checker': {
    allow: ['work/01-exemplars/audit/**', 'work/blackboard/state.json', 'work/blackboard/tickets/pdf-checker*.json'],
    deny: ['work/01-exemplars/parsed/**', 'work/deliverables/**', 'deliverables/**'],
  },
  'style-builder': {
    allow: ['work/02-style/output/**', 'work/02-style/process/**', 'work/blackboard/tickets/style-builder*.json'],
    deny: ['work/**/audit/**', 'src/**', 'data/**'],
  },
  'style-checker': {
    allow: ['work/02-style/audit/**', 'work/blackboard/state.json', 'work/blackboard/tickets/style-checker*.json'],
    deny: ['work/02-style/output/**', 'work/02-style/process/**', 'work/deliverables/**', 'deliverables/**'],
  },
  'asset-organizer': {
    allow: ['work/03-assets/output/**', 'work/blackboard/tickets/asset-organizer*.json'],
    deny: ['work/**/audit/**', 'src/**', 'data/**', 'inputs/**', 'results/**'],
  },
  'asset-checker': {
    allow: [
      'work/03-assets/audit/**',
      'work/blackboard/hitl-wave1-questions.json',
      'work/blackboard/assumption-ledger.json',
      'work/blackboard/state.json',
      'work/blackboard/tickets/asset-checker*.json',
    ],
    deny: ['work/03-assets/output/**', 'src/**', 'data/**'],
  },
  'lit-researcher': {
    allow: ['work/04-literature/cards/**', 'work/04-literature/references.bib', 'work/blackboard/tickets/lit-researcher*.json'],
    deny: ['work/**/audit/**', 'work/06-drafts/**', 'work/09-revisions/**'],
  },
  'lit-checker': {
    allow: ['work/04-literature/audit/**', 'work/blackboard/state.json', 'work/blackboard/tickets/lit-checker*.json'],
    deny: ['work/04-literature/cards/**', 'work/04-literature/references.bib'],
  },
  'outline-planner': {
    allow: ['work/05-outline/output/**', 'work/blackboard/state.json', 'work/blackboard/tickets/outline-planner*.json'],
    deny: ['work/**/audit/**', 'work/06-drafts/**', 'work/09-revisions/**', 'work/deliverables/**', 'deliverables/**'],
  },
  'draft-writer': {
    allow: ['work/06-drafts/sections/**', 'work/blackboard/tickets/draft-writer*.json'],
    deny: ['work/**/audit/**', '**/references.bib', 'work/09-revisions/**', 'work/deliverables/**', 'deliverables/**'],
  },
  'draft-checker': {
    allow: ['work/06-drafts/audit/**', 'work/blackboard/state.json', 'work/blackboard/tickets/draft-checker*.json'],
    deny: ['work/06-drafts/sections/**', 'work/deliverables/**', 'deliverables/**'],
  },
  'latex-typesetter': {
    allow: [
      'work/07-latex/venue-profile.json',
      'work/07-latex/pass-a/build/**',
      'work/07-latex/pass-b/build/**',
      'work/07-latex/pass-marked/build/**',
      'work/07-latex/response-letter/build/**',
      'deliverables/**',
      'work/deliverables/**',
      'work/blackboard/tickets/latex-typesetter*.json',
      'work/blackboard/tickets/latex-overflow*.json',
    ],
    deny: ['work/**/audit/**', '**/references.bib', '**/*.cls', '**/*.sty', '**/*.bst', 'work/06-drafts/**', 'work/09-revisions/**'],
  },
  'latex-checker': {
    allow: [
      'work/07-latex/pass-a/audit/**',
      'work/07-latex/pass-b/audit/**',
      'work/07-latex/pass-marked/audit/**',
      'work/07-latex/response-letter/audit/**',
      'work/blackboard/state.json',
      'work/blackboard/tickets/latex-checker*.json',
    ],
    deny: [
      'work/07-latex/pass-a/build/**',
      'work/07-latex/pass-b/build/**',
      'work/07-latex/pass-marked/build/**',
      'work/07-latex/response-letter/build/**',
      'work/deliverables/**',
      'deliverables/**',
    ],
  },
  'sim-critic': {
    allow: ['work/08-reviews/critics/**', 'work/blackboard/tickets/sim-critic*.json'],
    deny: ['work/**/audit/**', 'work/06-drafts/**', 'work/07-latex/**', 'work/09-revisions/**', 'work/deliverables/**', 'deliverables/**'],
  },
  'critic-checker': {
    allow: [
      'work/05-outline/audit/**',
      'work/08-reviews/audit/**',
      'work/09-revisions/hitl-revision-questions.json',
      'work/blackboard/hitl-wave3-questions.json',
      'work/blackboard/progress-ledger.jsonl',
      'work/blackboard/state.json',
      'work/blackboard/tickets/critic-checker*.json',
    ],
    deny: [
      'work/08-reviews/critics/**',
      'work/09-revisions/sections/**',
      'work/09-revisions/working-copy/**',
      'work/09-revisions/response-letter/**',
      'work/09-revisions/reports/**',
      'work/09-revisions/trace/**',
      'work/09-revisions/baseline/**',
      'work/09-revisions/revision-contract.json',
      'deliverables/**',
      'work/deliverables/**',
    ],
  },
  'paper-reviser': {
    allow: [
      'work/09-revisions/sections/**',
      'work/09-revisions/working-copy/**',
      'work/09-revisions/response-letter/**',
      'work/09-revisions/reports/**',
      'work/09-revisions/trace/**',
      'work/blackboard/tickets/paper-reviser*.json',
    ],
    deny: [
      'work/**/audit/**',
      '**/references.bib',
      'work/09-revisions/baseline/**',
      'work/09-revisions/revision-contract.json',
      '**/*.cls',
      '**/*.sty',
      '**/*.bst',
      'work/06-drafts/**',
      'work/deliverables/**',
      'deliverables/**',
    ],
  },
  'revision-checker': {
    allow: [
      'work/09-revisions/audit/**',
      'work/blackboard/progress-ledger.jsonl',
      'work/blackboard/state.json',
      'work/blackboard/tickets/revision-checker*.json',
    ],
    deny: [
      'work/09-revisions/sections/**',
      'work/09-revisions/working-copy/**',
      'work/09-revisions/response-letter/**',
      'work/09-revisions/reports/**',
      'work/09-revisions/trace/**',
      'work/deliverables/**',
      'deliverables/**',
    ],
  },
  'deai-checker': {
    allow: [
      'work/06-drafts/audit/deai-*.md',
      'work/09-revisions/audit/deai-*.md',
      'work/blackboard/state.json',
      'work/blackboard/tickets/deai-checker*.json',
    ],
    deny: [
      'work/06-drafts/sections/**',
      'work/09-revisions/sections/**',
      'work/09-revisions/working-copy/**',
      'work/09-revisions/response-letter/**',
      'work/09-revisions/reports/**',
      'work/09-revisions/trace/**',
      'work/05-outline/**',
      'work/08-reviews/**',
      'deliverables/**',
      'work/deliverables/**',
    ],
  },
});

/** Returns a mutable deep copy of the default ownership matrix (for init-workspace / examples). */
export function buildDefaultOwnership() {
  return JSON.parse(JSON.stringify(DEFAULT_OWNERSHIP));
}

// ---------------------------------------------------------------------------------------------
// Prototype-pollution-safe helpers
// ---------------------------------------------------------------------------------------------

export const FORBIDDEN_OBJECT_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

export function safeOwnGet(obj, key) {
  if (!isPlainObject(obj) || typeof key !== 'string' || FORBIDDEN_OBJECT_KEYS.has(key)) return undefined;
  return Object.hasOwn(obj, key) ? obj[key] : undefined;
}

export function parseSafeFlags(argv) {
  const out = Object.create(null);
  const positionals = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (typeof a !== 'string') continue;
    if (a.startsWith('--')) {
      const eqIdx = a.indexOf('=');
      if (eqIdx > 2) {
        const k = a.slice(2, eqIdx);
        if (k && !FORBIDDEN_OBJECT_KEYS.has(k)) out[k] = a.slice(eqIdx + 1);
        continue;
      }
      const k = a.slice(2);
      const next = argv[i + 1];
      const hasValue = typeof next === 'string' && !next.startsWith('--');
      if (!k || FORBIDDEN_OBJECT_KEYS.has(k)) {
        if (hasValue) i++;
        continue;
      }
      if (hasValue) {
        out[k] = next;
        i++;
      } else {
        out[k] = true;
      }
    } else {
      positionals.push(a);
    }
  }
  Object.defineProperty(out, '_', { value: positionals, enumerable: false });
  return out;
}

// ---------------------------------------------------------------------------------------------
// Role predicates
// ---------------------------------------------------------------------------------------------

export function baseShardRole(role) {
  if (!role) return '';
  return String(role).toLowerCase().replace(/-\d+$/, '');
}

export function isPaperSwarmRole(role) {
  return PAPER_SWARM_ROLES.includes(baseShardRole(role));
}

/** True for all 8 `*-checker` roles (pdf/style/asset/lit/draft/latex/critic/revision). */
export function isCheckerRole(role, baseRole = baseShardRole(role)) {
  const b = String(baseRole || '');
  return b.endsWith('-checker') && PAPER_SWARM_ROLES.includes(b);
}

export function isCriticRole(role, baseRole = baseShardRole(role)) {
  return String(baseRole || '') === 'sim-critic';
}

export function isCheckerOrCriticRole(role, baseRole = baseShardRole(role)) {
  return isCheckerRole(role, baseRole) || isCriticRole(role, baseRole);
}

// ---------------------------------------------------------------------------------------------
// Plugin identity, state, atomic writes
// ---------------------------------------------------------------------------------------------

let cachedPluginSlugRoot = null;
let cachedPluginSlug = null;

export function pluginRoot() {
  return (
    process.env.PLUGIN_ROOT ||
    process.env.CLAUDE_PLUGIN_ROOT ||
    process.env.GEMINI_EXTENSION_PATH ||
    path.resolve(import.meta.dirname, '..')
  );
}

/**
 * Bundle manifests probed (in order) to resolve the plugin slug. `plugin.json` is the Antigravity / Codex
 * manifest; generated Claude Code and Gemini CLI bundles carry their own manifests plus `aps-bundle.json`
 * (see scripts/build-targets.mjs), so a host's versioned cache directory name is never mistaken for the slug.
 */
const SLUG_MANIFEST_CANDIDATES = Object.freeze([
  ['plugin.json'],
  ['.claude-plugin', 'plugin.json'],
  ['gemini-extension.json'],
  ['aps-bundle.json'],
]);

export function pluginSlug() {
  if (process.env.SWARM_PLUGIN_SLUG) return process.env.SWARM_PLUGIN_SLUG.trim();
  const root = pluginRoot();
  if (cachedPluginSlug && cachedPluginSlugRoot === root) return cachedPluginSlug;
  for (const segs of SLUG_MANIFEST_CANDIDATES) {
    try {
      const manifest = JSON.parse(fs.readFileSync(path.join(root, ...segs), 'utf8'));
      const name = typeof manifest?.slug === 'string' && manifest.slug.trim() ? manifest.slug : manifest?.name;
      if (typeof name === 'string' && name.trim()) {
        cachedPluginSlugRoot = root;
        cachedPluginSlug = name.trim();
        return cachedPluginSlug;
      }
    } catch {
      /* try next manifest */
    }
  }
  cachedPluginSlugRoot = root;
  cachedPluginSlug = path.basename(root) === 'plugin' ? 'accept-paper-swarm' : path.basename(root) || 'accept-paper-swarm';
  return cachedPluginSlug;
}

export function homeDir() {
  return process.env.USERPROFILE || process.env.HOME || os.homedir();
}

/** Persistent state directory isolated strictly to THIS plugin. */
export function stateRoot(env = process.env) {
  if (env?.SWARM_STATE_ROOT) return env.SWARM_STATE_ROOT;
  if (env?.PLUGIN_DATA) return env.PLUGIN_DATA;
  return path.join(homeDir(), '.antigravity-swarms', pluginSlug());
}

export function locksDir(env = process.env) {
  const d = path.join(stateRoot(env), 'locks');
  fs.mkdirSync(d, { recursive: true });
  return d;
}

export function freezeSessionsDir(env = process.env) {
  const d = path.join(stateRoot(env), 'freeze-sessions');
  fs.mkdirSync(d, { recursive: true });
  return d;
}

export function ownershipFilePath(cwd) {
  return path.join(cwd, `.${pluginSlug()}`, 'ownership.json');
}

export function sanitizeId(id) {
  return String(id || 'unknown').replace(/[^a-zA-Z0-9._-]/g, '_');
}

/** Cross-platform atomic writer (`tmp + rename`, Windows lock fallback `copyFileSync + unlinkSync`). */
export function atomicWriteFile(targetPath, content) {
  const dir = path.dirname(targetPath);
  fs.mkdirSync(dir, { recursive: true });
  const tmpPath = `${targetPath}.tmp.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}`;
  try {
    fs.writeFileSync(tmpPath, content, 'utf8');
    try {
      fs.renameSync(tmpPath, targetPath);
    } catch {
      fs.copyFileSync(tmpPath, targetPath);
    }
  } finally {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {
      /* ignore cleanup failure */
    }
  }
}

export function atomicWriteJson(targetPath, data) {
  atomicWriteFile(targetPath, JSON.stringify(data, null, 2) + '\n');
}

// ---------------------------------------------------------------------------------------------
// Path normalization, NTFS ADS detection, glob matching
// ---------------------------------------------------------------------------------------------

export function resolveDeepestRealPath(absPath) {
  const tail = [];
  let cur = absPath;
  while (true) {
    const base = path.basename(cur);
    const parent = path.dirname(cur);
    if (!/[*?]/.test(base) && fs.existsSync(cur)) {
      try {
        const realCur = fs.realpathSync.native ? fs.realpathSync.native(cur) : fs.realpathSync(cur);
        return tail.length > 0 ? path.join(realCur, ...tail) : realCur;
      } catch {
        return tail.length > 0 ? path.join(cur, ...tail) : cur;
      }
    }
    if (parent === cur) return absPath;
    tail.unshift(base);
    cur = parent;
  }
}

/** Detects Windows NTFS Alternate Data Stream syntax (`file.txt:stream`) after the drive letter. */
export function hasWindowsAdsStream(rawPath, resolvedPath = '') {
  const rawStripped = String(rawPath || '').replace(/^\\\\\?\\/, '').replace(/^[a-zA-Z]:/, '');
  if (rawStripped.includes(':')) return true;
  const resStripped = String(resolvedPath || '').replace(/^\\\\\?\\/, '').replace(/^[a-zA-Z]:/, '');
  return resStripped.includes(':');
}

export function normalizePosix(p, baseDir = process.cwd()) {
  const abs = path.resolve(baseDir, p);
  const realResolved = resolveDeepestRealPath(abs).replace(/\\/g, '/');
  return process.platform === 'win32' ? realResolved.toLowerCase() : realResolved;
}

export function globToRegExp(globPattern, baseDir = process.cwd()) {
  let g = String(globPattern || '').trim().replace(/\\/g, '/');
  if (!path.isAbsolute(g) && !/^[a-zA-Z]:\//.test(g)) {
    g = normalizePosix(path.join(baseDir, g), baseDir);
  } else {
    g = normalizePosix(g, baseDir);
  }
  if (g.endsWith('/')) g += '**';
  const escaped = g
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\/\*\*\//g, '___GLOBSTAR_SLASH___')
    .replace(/\*\*/g, '___GLOBSTAR___')
    .replace(/\*/g, '[^/]*')
    .replace(/\?/g, '[^/]')
    .replace(/___GLOBSTAR_SLASH___/g, '/(?:.+/)?')
    .replace(/___GLOBSTAR___/g, '.*');
  return new RegExp(`^${escaped}$`);
}

const relGlobCache = new Map();

/** Compiles a workspace-relative glob (no filesystem access) for the hot path. */
export function relGlobToRegExp(glob) {
  const key = String(glob);
  let re = relGlobCache.get(key);
  if (re) return re;
  let g = key.trim().replace(/\\/g, '/').replace(/^\.\//, '');
  if (g.endsWith('/')) g += '**';
  const src = g
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/^\*\*\//, '___LEAD_GLOBSTAR___')
    .replace(/\/\*\*$/, '___TAIL_GLOBSTAR___')
    .replace(/\/\*\*\//g, '___MID_GLOBSTAR___')
    .replace(/\*\*/g, '___GLOBSTAR___')
    .replace(/\*/g, '[^/]*')
    .replace(/\?/g, '[^/]')
    .replace(/___LEAD_GLOBSTAR___/g, '(?:.*/)?')
    .replace(/___TAIL_GLOBSTAR___/g, '(?:/.*)?')
    .replace(/___MID_GLOBSTAR___/g, '/(?:.*/)?')
    .replace(/___GLOBSTAR___/g, '.*');
  re = new RegExp(`^${src}$`, process.platform === 'win32' ? 'i' : '');
  relGlobCache.set(key, re);
  return re;
}

function matchesAnyRel(rel, globs) {
  if (rel === null) return false;
  return globs.some((g) => relGlobToRegExp(g).test(rel));
}

// ---------------------------------------------------------------------------------------------
// Transcript parsing & role detection
// ---------------------------------------------------------------------------------------------

const SHARED_HEAD_BUF_BYTES = 24576;
const SHARED_HEAD_BUF = Buffer.allocUnsafe(SHARED_HEAD_BUF_BYTES);
const transcriptHeadCache = new Map();
const slugRegexCache = new Map();
const swarmTagCache = new Map();

export function readTranscriptHead(transcriptPath, maxBytes = SHARED_HEAD_BUF_BYTES) {
  if (!transcriptPath || typeof transcriptPath !== 'string') return '';
  const st = fs.statSync(transcriptPath, { bigint: true, throwIfNoEntry: false });
  if (!st || !st.isFile()) return '';

  const cached = transcriptHeadCache.get(transcriptPath);
  if (cached && cached.mtimeNs === st.mtimeNs && cached.size === st.size && cached.maxBytes >= maxBytes) {
    return cached.maxBytes === maxBytes ? cached.head : cached.head.slice(0, maxBytes);
  }

  let fd;
  try {
    fd = fs.openSync(transcriptPath, 'r');
    const buf = maxBytes <= SHARED_HEAD_BUF_BYTES ? SHARED_HEAD_BUF : Buffer.allocUnsafe(maxBytes);
    const bytes = fs.readSync(fd, buf, 0, maxBytes, 0);
    const head = buf.subarray(0, bytes).toString('utf8');
    if (transcriptHeadCache.size >= 128) {
      transcriptHeadCache.delete(transcriptHeadCache.keys().next().value);
    }
    transcriptHeadCache.set(transcriptPath, { mtimeNs: st.mtimeNs, size: st.size, maxBytes, head });
    return head;
  } catch {
    return '';
  } finally {
    if (fd !== undefined) {
      try {
        fs.closeSync(fd);
      } catch {
        /* ignore */
      }
    }
  }
}

export function escapeRegExp(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function getSlugRegexes(slug) {
  let entry = slugRegexCache.get(slug);
  if (entry) return entry;
  const escaped = escapeRegExp(slug);
  entry = {
    markerRe: new RegExp(`\\[swarm:${escaped}\\]`, 'i'),
    skillRe: new RegExp(`[/\\\\]skills[/\\\\]${escaped}(?:-[a-z0-9-]+)?[/\\\\]SKILL\\.md`, 'i'),
    orchSkillRe: new RegExp(`[/\\\\]skills[/\\\\]${escaped}[/\\\\]SKILL\\.md`, 'i'),
    specialistSkillRe: new RegExp(`[/\\\\]skills[/\\\\]${escaped}-[a-z0-9-]+[/\\\\]SKILL\\.md`, 'i'),
    specialistNameRe: new RegExp(`\\b${escaped}-[a-z0-9-]+\\b`, 'i'),
  };
  if (slugRegexCache.size >= 32) slugRegexCache.delete(slugRegexCache.keys().next().value);
  slugRegexCache.set(slug, entry);
  return entry;
}

/** Checks whether a transcript belongs to THIS plugin (`[swarm:<slug>]` marker or `skills/<slug>[-role]/SKILL.md`). */
export function transcriptMatchesThisPlugin(head, slug = pluginSlug()) {
  if (!head) return false;
  const { markerRe, skillRe } = getSlugRegexes(slug);
  return markerRe.test(head) || skillRe.test(head);
}

/**
 * Coordinator transcripts: `/swarm` user command, `# You are the swarm coordinator` / `native_swarm/SKILL.md`,
 * orchestrator `skills/<slug>/SKILL.md`, or `swarm{action:"title"}` — PROVIDED the session was NOT born as a Worker.
 */
export function isCoordinatorTranscript(head, slug = pluginSlug()) {
  if (!head) return false;
  if (extractWorkerRoleFromHead(head, slug) !== null) return false;
  const { orchSkillRe } = getSlugRegexes(slug);
  if (orchSkillRe.test(head)) return true;
  if (/# You are the swarm coordinator|[/\\]native_swarm[/\\]SKILL\.md/i.test(head)) return true;
  if (/"name"\s*:\s*"swarm"[^\n]{0,400}?"action"\s*:\s*"\\?"?title/i.test(head)) return true;
  return false;
}

function decodePartialJsonString(fragment) {
  try {
    return JSON.parse(`"${fragment}"`);
  } catch {
    return fragment.replace(/\\n/g, '\n').replace(/\\"/g, '"').replace(/\\\\/g, '\\');
  }
}

/**
 * Returns the textual contents of the initial input steps (everything before the first model step),
 * tolerating a truncated > 24 KB final line. Plain-text heads are returned as a single item.
 */
export function extractInitialContents(head) {
  const out = [];
  if (!head) return out;
  const lines = head.split('\n');
  let sawJson = false;
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    if (!trimmed.startsWith('{')) {
      if (!sawJson) return [head];
      continue;
    }
    let obj = null;
    try {
      obj = JSON.parse(trimmed);
    } catch {
      const partial = /"content"\s*:\s*"((?:\\.|[^"\\])*)/.exec(trimmed);
      if (partial && partial[1]) out.push(decodePartialJsonString(partial[1]));
      break;
    }
    sawJson = true;
    if (!isPlainObject(obj)) continue;
    const type = String(obj.type || '');
    const source = String(obj.source || '');
    if (type === 'PLANNER_RESPONSE' || source === 'MODEL' || Array.isArray(obj.tool_calls)) break;
    if (typeof obj.content === 'string' && obj.content.trim()) out.push(obj.content);
  }
  return out;
}

const RESERVED_ROSTER_NAMES = new Set(['coordinator', 'all', 'narrator', 'monitor', 'here', 'everyone']);
const BOARD_HEADER_RE = /Your assignment\b[^\n]{0,160}?\bfor @([a-z0-9][a-z0-9_-]{0,23})\b/i;
const BOARD_HEADER_ALT_RE = /recorded on the board as #\d+ for @([a-z0-9][a-z0-9_-]{0,23})\b/i;
const LINE_MENTION_RE = /(?:^|\n)\s*(?:<[^>]+>\s*)*@([a-z0-9][a-z0-9_-]{0,23})\b/i;

/** Returns `[swarm:<tag>]` found in the initial input (or null). */
export function initialSwarmTag(head) {
  if (!head) return null;
  if (swarmTagCache.has(head)) return swarmTagCache.get(head);
  let found = null;
  for (const c of extractInitialContents(head)) {
    const m = /\[swarm:([a-z0-9][a-z0-9-]*)\]/i.exec(c);
    if (m) {
      found = m[1].toLowerCase();
      break;
    }
  }
  if (swarmTagCache.size >= 128) swarmTagCache.delete(swarmTagCache.keys().next().value);
  swarmTagCache.set(head, found);
  return found;
}

function loadRoleCache(cacheFile) {
  const cache = Object.create(null);
  try {
    const parsed = JSON.parse(fs.readFileSync(cacheFile, 'utf8'));
    if (isPlainObject(parsed)) {
      for (const [k, v] of Object.entries(parsed)) {
        if (!FORBIDDEN_OBJECT_KEYS.has(k) && (v === null || typeof v === 'string')) cache[k] = v;
      }
    }
  } catch {
    /* empty cache */
  }
  return cache;
}

function persistRoleCache(cacheFile, cache) {
  try {
    const keys = Object.keys(cache);
    while (keys.length > 300) delete cache[keys.shift()];
    fs.writeFileSync(cacheFile, JSON.stringify(cache));
  } catch {
    /* non-fatal */
  }
}

const WORKER_BRIEF_CUES_RE = /swarm_worker|read_board|post_message|swarm_wait|【任务目标】|【必读技能】|You own /i;
const TITLE_CALL_RE = /"name"\s*:\s*"swarm"[^\n]{0,400}?"action"\s*:\s*"\\?"?title/i;
const TITLE_REJECTED_RE = /only the coordinator|coordinator's alone|not allowed|permission denied/i;

function isValidWorkerCandidate(candidate) {
  return Boolean(
    candidate &&
      candidate.length >= 2 &&
      !RESERVED_ROSTER_NAMES.has(candidate) &&
      !FORBIDDEN_OBJECT_KEYS.has(candidate)
  );
}

/**
 * Pure (cache-free) role extraction from a transcript head.
 * Birth-identity precedence: once initial inputs identify a session as a spawned Worker (via native board
 * assignment header, worker brief cues, specialist `<slug>-<role>` skill, or `[swarm:<slug>]` `@<role>` brief),
 * later reads of top-level `skills/<slug>/SKILL.md` or failed `swarm{action:"title"}` attempts NEVER escalate
 * the Worker to Coordinator (`null`).
 */
export function extractWorkerRoleFromHead(head, slug = pluginSlug()) {
  if (!head) return null;
  const contents = extractInitialContents(head);
  if (contents.length === 0) return null;
  if (/^\s*(?:<[^>]+>\s*)*\/swarm\b/i.test(contents[0])) return null;
  const joined = contents.join('\n');
  if (/# You are the swarm coordinator/i.test(joined)) return null;

  // 1. Native Antigravity `/swarm` board assignment wrapper -> 100% spawned Worker
  for (const c of contents) {
    const m = BOARD_HEADER_RE.exec(c) || BOARD_HEADER_ALT_RE.exec(c);
    if (m) {
      const candidate = m[1].toLowerCase();
      return isValidWorkerCandidate(candidate) ? candidate : null;
    }
  }

  // 2. First-line `@<role>` brief
  let candidate = null;
  for (const c of contents) {
    const m = LINE_MENTION_RE.exec(c);
    if (m) {
      candidate = m[1].toLowerCase();
      break;
    }
  }
  if (!isValidWorkerCandidate(candidate)) return null;

  const { specialistSkillRe, specialistNameRe } = getSlugRegexes(slug);
  const hasExplicitWorkerCue =
    WORKER_BRIEF_CUES_RE.test(joined) || specialistNameRe.test(joined) || specialistSkillRe.test(head);
  if (hasExplicitWorkerCue) {
    return candidate;
  }

  // Coordinator-only `native_swarm` or unrejected `swarm{action:"title"}` without worker cues (`viaTitle` flow)
  if (/[/\\]native_swarm[/\\]SKILL\.md/i.test(head)) return null;
  if (TITLE_CALL_RE.test(head) && !TITLE_REJECTED_RE.test(head)) return null;

  const looksLikeSwarm = transcriptMatchesThisPlugin(head, slug) || /\[swarm:/i.test(joined);
  return looksLikeSwarm ? candidate : null;
}

/**
 * Extracts the `/swarm` worker roster name from the worker's initial message, never misclassifying
 * the Coordinator and NEVER allowing a cached Worker to self-escalate to Coordinator (`null`).
 */
export function detectSwarmWorkerRole(conversationId, transcriptPath, preloadedHead = null, env = process.env) {
  if (!conversationId || !transcriptPath || typeof transcriptPath !== 'string' || !fs.existsSync(transcriptPath)) return null;
  const slug = pluginSlug();
  const cacheFile = path.join(locksDir(env), '.role-cache.json');
  const cache = loadRoleCache(cacheFile);
  const cacheKey = `id:${conversationId}`;

  // Immutable Worker identity: once recorded as a non-empty Worker role, never downgrade to null
  if (Object.hasOwn(cache, cacheKey) && typeof cache[cacheKey] === 'string' && cache[cacheKey].length > 0) {
    return cache[cacheKey];
  }

  const head = preloadedHead ?? readTranscriptHead(transcriptPath);
  if (!head) return null;

  const detected = extractWorkerRoleFromHead(head, slug);
  if (detected !== null) {
    cache[cacheKey] = detected;
    persistRoleCache(cacheFile, cache);
    return detected;
  }

  if (isCoordinatorTranscript(head, slug)) {
    if (cache[cacheKey] !== null) {
      cache[cacheKey] = null;
      persistRoleCache(cacheFile, cache);
    }
    return null;
  }
  if (Object.hasOwn(cache, cacheKey)) return cache[cacheKey];

  if (head.length >= 4096) {
    cache[cacheKey] = null;
    persistRoleCache(cacheFile, cache);
  }
  return null;
}

// ---------------------------------------------------------------------------------------------
// Symmetric Zero-Trust Hard Kernel Invariants (run BEFORE ownership.json)
// ---------------------------------------------------------------------------------------------

export const USER_READ_ONLY_GLOBS = Object.freeze([
  'src/**', 'data/**', 'inputs/**', 'results/**', 'raw/**', 'code/**', 'datasets/**',
]);
export const CONTROL_PLANE_GLOBS = Object.freeze([
  '.codex/**',
  '.claude/**',
  '.gemini/**',
  '.cursor/**',
  '.opencode/**',
  '.github/hooks/**',
]);
/** v1.7.0 coordinator-only ledgers (style lock, author feedback, retro proposal/card); written only via the CLI. */
export const ACTIVE_STYLE_JSON_REL = 'work/00-intake/active-style-profile.json';
export const ACTIVE_STYLE_MD_REL = 'work/00-intake/active-style-profile.md';
export const AUTHOR_FEEDBACK_REL = 'work/blackboard/author-feedback.jsonl';
export const RETRO_PROPOSAL_REL = 'work/blackboard/retro-proposal.json';
export const RETRO_CARD_REL = 'work/blackboard/RETRO_CARD.md';
export const COORDINATOR_LEDGER_GLOBS = Object.freeze([
  ACTIVE_STYLE_JSON_REL, ACTIVE_STYLE_MD_REL, AUTHOR_FEEDBACK_REL, RETRO_PROPOSAL_REL, RETRO_CARD_REL,
]);
/** The single read pinhole for the blind deai-checker: the locked, spoiler-free style rules (read-only). */
export const DEAI_STYLE_PINHOLE_GLOBS = Object.freeze([ACTIVE_STYLE_MD_REL]);
export const REVISION_TCB_READ_ONLY_GLOBS = Object.freeze([
  'work/09-revisions/baseline/**',
  'work/09-revisions/revision-contract.json',
  'work/09-revisions/consistency-lock.json',
  'work/blackboard/author-decisions.json',
  'work/00-intake/author-decisions.json',
  ...COORDINATOR_LEDGER_GLOBS,
]);
export const TEMPLATE_READ_ONLY_EXT_RE = /\.(cls|sty|bst)$/i;

export const PRODUCTION_OUTPUT_GLOBS = Object.freeze([
  'work/01-exemplars/parsed/**',
  'work/02-style/output/**',
  'work/02-style/process/**',
  'work/03-assets/output/**',
  'work/04-literature/cards/**',
  'work/04-literature/references.bib',
  'work/05-outline/output/**',
  'work/06-drafts/sections/**',
  'work/07-latex/venue-profile.json',
  'work/07-latex/pass-a/build/**',
  'work/07-latex/pass-b/build/**',
  'work/07-latex/pass-marked/build/**',
  'work/07-latex/response-letter/build/**',
  'work/09-revisions/sections/**',
  'work/09-revisions/working-copy/**',
  'work/09-revisions/response-letter/**',
  'work/09-revisions/reports/**',
  'work/09-revisions/trace/**',
  'work/deliverables/**',
  'deliverables/**',
]);
export const AUDIT_GLOBS = Object.freeze(['work/*/audit/**', 'work/07-latex/*/audit/**']);
export const DEAI_AUDIT_GLOBS = Object.freeze([
  'work/06-drafts/audit/deai-*.md',
  'work/09-revisions/audit/deai-*.md',
]);
export const DEAI_BLIND_ISOLATION_GLOBS = Object.freeze([
  'work/01-style/**',
  'work/02-style/process/**',
  'work/03-assets/**',
  'work/05-outline/**',
  'work/08-reviews/**',
  'work/08-reviews/consistency-lock.json',
  'work/09-revisions/revision-contract.json',
  'work/09-revisions/consistency-lock.json',
  'work/09-revisions/hitl-revision-questions.json',
  'work/09-revisions/baseline/**',
  'work/09-revisions/response-letter/**',
  'work/09-revisions/reports/**',
  'work/09-revisions/trace/**',
  '**/baseline-profile.json',
  '**/baseline-style-profile.json',
  '**/consistency-lock.json',
]);
export const DEAI_BLIND_READ_EXTRA_GLOBS = Object.freeze([
  'src/**',
  'data/**',
  'results/**',
  'raw/**',
  'code/**',
  'datasets/**',
  'work/07-latex/pass-marked/**',
  'work/07-latex/response-letter/**',
  'work/.aps-swarm/**',
  'work/.quarantine/**',
  '.accept-paper-swarm/**',
  ...CONTROL_PLANE_GLOBS,
  'work/blackboard/board.jsonl',
  'work/blackboard/hitl-*.json',
  'work/blackboard/author-decisions.json',
  'work/00-intake/author-decisions.json',
  'work/blackboard/assumption-ledger.json',
  'work/blackboard/progress-ledger.jsonl',
  'work/blackboard/resources-manifest.json',
  ACTIVE_STYLE_JSON_REL,
  AUTHOR_FEEDBACK_REL,
  RETRO_PROPOSAL_REL,
  RETRO_CARD_REL,
  '**/handoffs/**',
  '**/update-state.json',
  '**/install-receipt.json',
  '**/update-sessions/**',
]);

const DEAI_SEARCH_BROAD_ANCESTOR_RELS = new Set([
  '',
  'work',
  'inputs',
  'work/00-intake',
  'work/01-exemplars',
  'work/02-style',
  'work/04-literature',
  'work/06-drafts',
  'work/06-drafts/audit',
  'work/07-latex',
  'work/07-latex/pass-a',
  'work/07-latex/pass-b',
  'work/09-revisions',
  'work/09-revisions/audit',
  'work/blackboard',
  'work/blackboard/tickets',
  'work/.scratch',
]);

const READ_TOOL_NAME_RE = /^(read_file|read|grep|glob|grep_search)$/i;
const SEARCH_TOOL_NAME_RE = /^(grep|glob|grep_search)$/i;

/** Host-neutral read/search operation predicate (preserves Antigravity `toolName: 'read_file'` compatibility). */
export function isReadOperation(op = '', toolName = '') {
  const o = String(op || '').trim().toLowerCase();
  if (o === 'read' || o === 'search') return true;
  if (o === 'write' || o === 'delete' || o === 'shell' || o === 'agent') return false;
  return READ_TOOL_NAME_RE.test(String(toolName || '').trim());
}

function isSearchOperation(op = '', toolName = '') {
  const o = String(op || '').trim().toLowerCase();
  if (o === 'search') return true;
  if (o && o !== 'unknown') return false;
  return SEARCH_TOOL_NAME_RE.test(String(toolName || '').trim());
}
export const CRITIC_RAW_GLOBS = Object.freeze(['work/08-reviews/critics/**']);
export const PHASE_ISOLATION = deepFreeze({
  'draft-writer': ['work/09-revisions/**', 'work/deliverables/**', 'deliverables/**'],
  'paper-reviser': ['work/06-drafts/**', 'work/deliverables/**', 'deliverables/**'],
  'outline-planner': ['work/06-drafts/**', 'work/07-latex/*/build/**', 'work/09-revisions/**', 'work/deliverables/**', 'deliverables/**'],
});

const dynamicSourcePaperCache = new Map();
const dynamicDeaiBlindCache = new Map();

function pushManifestRelGlob(out, rawVal) {
  if (typeof rawVal !== 'string' || !rawVal.trim()) return;
  const cleaned = rawVal.trim().replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/+$/, '');
  if (cleaned && !cleaned.startsWith('..') && !path.isAbsolute(cleaned) && !/^[A-Za-z]:\//.test(cleaned)) {
    out.push(cleaned, `${cleaned}/**`);
  }
}

/** Workspace-relative globs of the in-workspace `<source_paper_dir>` recorded in resources-manifest.json (Mode E). */
export function readDynamicSourcePaperGlobs(baseDir) {
  if (!baseDir || typeof baseDir !== 'string') return [];
  const manifestPath = path.join(baseDir, 'work', 'blackboard', 'resources-manifest.json');
  const st = fs.statSync(manifestPath, { bigint: true, throwIfNoEntry: false });
  if (!st || !st.isFile()) return [];
  const cached = dynamicSourcePaperCache.get(manifestPath);
  if (cached && cached.mtimeNs === st.mtimeNs && cached.size === st.size) {
    return cached.globs;
  }
  let globs = [];
  try {
    const parsed = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    if (isPlainObject(parsed) && parsed.source_paper_external !== true) {
      pushManifestRelGlob(globs, parsed.source_paper_dir);
    }
  } catch {
    globs = [];
  }
  if (dynamicSourcePaperCache.size >= 64) {
    dynamicSourcePaperCache.delete(dynamicSourcePaperCache.keys().next().value);
  }
  dynamicSourcePaperCache.set(manifestPath, { mtimeNs: st.mtimeNs, size: st.size, globs });
  return globs;
}

function readDynamicDeaiBlindGlobs(baseDir) {
  if (!baseDir || typeof baseDir !== 'string') return [];
  const manifestPath = path.join(baseDir, 'work', 'blackboard', 'resources-manifest.json');
  const st = fs.statSync(manifestPath, { bigint: true, throwIfNoEntry: false });
  if (!st || !st.isFile()) return [];
  const cached = dynamicDeaiBlindCache.get(manifestPath);
  if (cached && cached.mtimeNs === st.mtimeNs && cached.size === st.size) {
    return cached.globs;
  }
  let globs = [];
  try {
    const parsed = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    if (isPlainObject(parsed)) {
      const blindFields = [
        'source_paper_dir',
        'review_comments_source',
        'review_comments_path',
        'reviewer_comments_source',
        'reviewer_comments_path',
        'advisor_notes_source',
        'advisor_notes_path',
        'editor_letter_source',
        'editor_letter_path',
        'survey_doc_path',
        'experiment_design_path',
        'method_material_path',
        'experiment_material_path',
        'code_path',
        'author_info_path',
      ];
      for (const k of blindFields) {
        const val = safeOwnGet(parsed, k);
        if (typeof val === 'string') {
          pushManifestRelGlob(globs, val);
        } else if (Array.isArray(val)) {
          for (const item of val) pushManifestRelGlob(globs, item);
        }
      }
    }
  } catch {
    globs = [];
  }
  if (dynamicDeaiBlindCache.size >= 64) {
    dynamicDeaiBlindCache.delete(dynamicDeaiBlindCache.keys().next().value);
  }
  dynamicDeaiBlindCache.set(manifestPath, { mtimeNs: st.mtimeNs, size: st.size, globs });
  return globs;
}

function deny(slug, reason) {
  return { allowed: false, reason: `[${slug}-lock] ${reason}` };
}

/**
 * Five symmetric invariants. `rel` is the workspace-relative posix path (or null when outside the workspace).
 * Returns a denial object or null.
 */
export function enforceHardKernelInvariants({
  role,
  baseRole,
  rel,
  normFile,
  filePath,
  baseDir = null,
  toolName = '',
  op = '',
  slug = pluginSlug(),
}) {
  const r = role;
  const b = baseRole || baseShardRole(role);

  // Host-neutral read/search blind isolation check (Antigravity `read_file`, Claude `Read`/`Grep`/`Glob`, Gemini `read_file`/`grep_search`/`glob`)
  if (isReadOperation(op, toolName)) {
    if (b === 'deai-checker') {
      const isSearch = isSearchOperation(op, toolName);
      if (!filePath || !String(filePath).trim()) {
        return deny(
          slug,
          isSearch
            ? `Invariant IV (Blind De-AI Search Isolation Guard): "@${r}" cannot run an unscoped/rootless search; restrict search path to an allowed subdirectory (e.g., work/06-drafts/sections, work/09-revisions/sections, work/09-revisions/working-copy, work/02-style/output).`
            : `Invariant IV (Blind De-AI Read Isolation Guard): "@${r}" cannot run a read with an empty/unparseable path (fail closed).`
        );
      }
      if (rel === null) {
        const pRootCandidates = [
          normalizePosix(pluginRoot()).replace(/\/+$/, ''),
          normalizePosix(path.resolve(import.meta.dirname, '..')).replace(/\/+$/, ''),
        ].filter(Boolean);
        const brainNorm = normalizePosix(path.join(homeDir(), '.gemini', 'antigravity', 'brain')).replace(/\/+$/, '');
        const neutralRootBase = process.env.SWARM_STATE_ROOT || path.join(homeDir(), '.accept-paper-swarm', 'state', slug);
        const neutralScratchNorm = normalizePosix(path.join(neutralRootBase, 'scratch')).replace(/\/+$/, '');
        const inAllowedExternal =
          pRootCandidates.some((pr) => normFile === pr || normFile.startsWith(pr + '/')) ||
          (Boolean(brainNorm) && (normFile === brainNorm || normFile.startsWith(brainNorm + '/'))) ||
          (Boolean(neutralScratchNorm) && (normFile === neutralScratchNorm || normFile.startsWith(neutralScratchNorm + '/')));
        if (!inAllowedExternal) {
          return deny(
            slug,
            `Invariant IV (Blind De-AI External Read Isolation Guard): "@${r}" cannot read external files outside the workspace ("${filePath}").`
          );
        }
        return null;
      }
      const relClean = String(rel).replace(/\/+$/, '');
      if (isSearch) {
        if (DEAI_SEARCH_BROAD_ANCESTOR_RELS.has(relClean.toLowerCase())) {
          return deny(
            slug,
            `Invariant IV (Blind De-AI Search Isolation Guard): "@${r}" cannot search broad/root path "${filePath || '.'}"; restrict search to an allowed subdirectory (e.g., work/06-drafts/sections, work/09-revisions/sections, work/09-revisions/working-copy, work/02-style/output).`
          );
        }
      }
      const dynBlindGlobs = readDynamicDeaiBlindGlobs(baseDir);
      const relCandidates = isSearch && relClean ? [relClean, `${relClean}/__dir_probe__`] : [rel];
      const isAllowedScratch = (cand) =>
        matchesAnyRel(cand, [
          'work/.scratch/deai-checker',
          'work/.scratch/deai-checker/**',
          'work/.scratch/deai-checker-*',
          'work/.scratch/deai-checker-*/**',
        ]);
      const isAllowedInputs = (cand) =>
        matchesAnyRel(cand, [
          'inputs/writing-standards',
          'inputs/writing-standards/**',
          'inputs/template',
          'inputs/template/**',
        ]);
      const isBlockedDeaiRel = (cand) => {
        if (matchesAnyRel(cand, DEAI_STYLE_PINHOLE_GLOBS)) return false;
        const isPartnerAudit = matchesAnyRel(cand, AUDIT_GLOBS) && !matchesAnyRel(cand, DEAI_AUDIT_GLOBS);
        const isForeignTicket =
          matchesAnyRel(cand, ['work/blackboard/tickets/**']) &&
          !matchesAnyRel(cand, ['work/blackboard/tickets/deai-checker*.json']);
        const isForeignScratch = matchesAnyRel(cand, ['work/.scratch/**']) && !isAllowedScratch(cand);
        return (
          matchesAnyRel(cand, DEAI_BLIND_ISOLATION_GLOBS) ||
          matchesAnyRel(cand, DEAI_BLIND_READ_EXTRA_GLOBS) ||
          matchesAnyRel(cand, [`.${slug}/**`]) ||
          isPartnerAudit ||
          isForeignTicket ||
          isForeignScratch ||
          (dynBlindGlobs.length > 0 && matchesAnyRel(cand, dynBlindGlobs)) ||
          (matchesAnyRel(cand, ['inputs/**']) && !isAllowedInputs(cand))
        );
      };
      if (relCandidates.some((cand) => isBlockedDeaiRel(cand))) {
        return deny(
          slug,
          `Invariant IV (Blind De-AI Read Isolation Guard): "@${r}" cannot read review comments, revision contract, traces, partner audits, board log, foreign scratch, style process, metrics, or response letter ("${filePath}").`
        );
      }
    }
    return null;
  }

  // Invariant I: user code/data, official templates, revision TCB (baseline & contract), host control-plane dirs, and plugin manifest dir are read-only for every worker
  const dynSrcGlobs = readDynamicSourcePaperGlobs(baseDir);
  if (
    matchesAnyRel(rel, USER_READ_ONLY_GLOBS) ||
    matchesAnyRel(rel, REVISION_TCB_READ_ONLY_GLOBS) ||
    (dynSrcGlobs.length > 0 && matchesAnyRel(rel, dynSrcGlobs)) ||
    matchesAnyRel(rel, CONTROL_PLANE_GLOBS) ||
    matchesAnyRel(rel, [`.${slug}/**`])
  ) {
    return deny(slug, `Invariant I (Read-Only Source & TCB Guard): worker "@${r}" cannot modify user source/data, frozen revision baseline/contract, or plugin/host control-plane files ("${filePath}").`);
  }
  if (TEMPLATE_READ_ONLY_EXT_RE.test(normFile)) {
    return deny(slug, `Invariant I (Official Template Guard): worker "@${r}" cannot write .cls/.sty/.bst files ("${filePath}"). Never patch official venue templates.`);
  }

  // Invariant II: `.bib` files are written exclusively by lit-researcher inside work/04-literature/
  if (/\.bib$/i.test(normFile)) {
    if (b !== 'lit-researcher' || !matchesAnyRel(rel, ['work/04-literature/**'])) {
      return deny(slug, `Invariant II (Sole .bib Writer Guard): only "@lit-researcher" may write BibTeX under work/04-literature/ (blocked "@${r}" targeting "${filePath}"). Use paper-tools-cli.mjs bib-canonicalize or stage-deliverable for deliverable copies, or file a [ticket] to @lit-researcher.`);
    }
  }

  // Invariant III: checkers and blind critics never touch production outputs
  if (isCheckerOrCriticRole(r, b)) {
    if (matchesAnyRel(rel, PRODUCTION_OUTPUT_GLOBS)) {
      return deny(slug, `Invariant III (Checker/Critic No-Output Guard): "@${r}" is an independent checker/critic and cannot edit production artifact "${filePath}". Report defects on the board and @mention the owning producer.`);
    }
    if (isCheckerRole(r, b) && matchesAnyRel(rel, CRITIC_RAW_GLOBS)) {
      return deny(slug, `Invariant III (Blind Review Integrity Guard): checker "@${r}" cannot tamper with raw blind critiques ("${filePath}").`);
    }
  }

  // Invariant IV: only *-checker roles write audit reports (anti self-audit + deai-checker blind isolation)
  if (matchesAnyRel(rel, AUDIT_GLOBS)) {
    if (!isCheckerRole(r, b)) {
      return deny(slug, `Invariant IV (Anti-Self-Audit Guard): only *-checker roles may write under audit/ (blocked "@${r}" targeting "${filePath}").`);
    }
    if (b === 'deai-checker' && !matchesAnyRel(rel, DEAI_AUDIT_GLOBS)) {
      return deny(slug, `Invariant IV (Blind De-AI Audit Guard): "@${r}" may only write "work/{06-drafts,09-revisions}/audit/deai-*.md" (blocked "${filePath}").`);
    }
    if (b !== 'deai-checker' && matchesAnyRel(rel, DEAI_AUDIT_GLOBS)) {
      return deny(slug, `Invariant IV (Blind De-AI Audit Guard): only "@deai-checker" may write "deai-*.md" audit reports (blocked "@${r}" targeting "${filePath}").`);
    }
  }
  if (b === 'deai-checker' && matchesAnyRel(rel, DEAI_BLIND_ISOLATION_GLOBS)) {
    return deny(slug, `Invariant IV (Blind De-AI Isolation Guard): "@${r}" cannot touch outline, review, revision contract, or response-letter artifacts ("${filePath}").`);
  }

  // Invariant V: drafting vs revision physical isolation
  const isolation = Object.hasOwn(PHASE_ISOLATION, b) ? PHASE_ISOLATION[b] : null;
  if (isolation && matchesAnyRel(rel, isolation)) {
    return deny(slug, `Invariant V (Phase Isolation Guard): "@${r}" cannot write "${filePath}" (drafting, revision and delivery stages are physically isolated).`);
  }
  return null;
}

// ---------------------------------------------------------------------------------------------
// Ownership evaluation
// ---------------------------------------------------------------------------------------------

function applyRule(rule, workerLabel, normFile, rawPath, baseDir, slug, options = {}) {
  const { trustRuleCwd = false, enforceInsideBase = true } = options;
  const ruleBase = trustRuleCwd && typeof rule.cwd === 'string' && rule.cwd.trim() ? rule.cwd : baseDir;
  const normBase = normalizePosix(ruleBase, ruleBase).replace(/\/+$/, '');
  if (enforceInsideBase && normFile !== normBase && !normFile.startsWith(normBase + '/')) {
    return deny(slug, `Blocked: "${rawPath}" resolves outside workspace root "${baseDir}".`);
  }
  const denies = Array.isArray(rule.deny) ? rule.deny.filter((x) => typeof x === 'string') : [];
  for (const d of denies) {
    if (globToRegExp(d, ruleBase).test(normFile)) {
      return deny(slug, `Blocked: "@${workerLabel}" is forbidden from editing "${rawPath}" (matches deny "${d}"). Coordinate on the swarm board with the owning worker or @coordinator.`);
    }
  }
  const allows = Array.isArray(rule.allow) ? rule.allow.filter((x) => typeof x === 'string') : [];
  if (allows.length > 0 && !allows.some((a) => globToRegExp(a, ruleBase).test(normFile))) {
    return deny(slug, `Blocked: "${rawPath}" is outside "@${workerLabel}"'s allowed paths [${allows.join(', ')}]. Coordinate via @coordinator on the swarm board.`);
  }
  return { allowed: true };
}

function workspaceRelative(normFile, baseDir) {
  const normBase = normalizePosix(baseDir, baseDir).replace(/\/+$/, '');
  if (normFile === normBase) return '';
  if (normFile.startsWith(normBase + '/')) return normFile.slice(normBase.length + 1);
  return null;
}

/**
 * Workspace-internal scratch area every role may write on hosts that have no private per-agent scratch
 * directory (Claude Code, Codex, Gemini CLI). It plays the role of Antigravity's `<appData>/brain/<id>/scratch`.
 */
export const WORKSPACE_SCRATCH_GLOBS = Object.freeze(['work/.scratch/**']);

function isUnderNormDir(normFile, normDir) {
  return Boolean(normDir) && (normFile === normDir || normFile.startsWith(normDir + '/'));
}

function probeSessionGuardFiles(conversationId, sRoot) {
  const out = { hasFreeze: false, hasLock: false, sessFreeze: '', lockFile: '' };
  if (conversationId && fs.existsSync(sRoot)) {
    const cleanConv = sanitizeId(conversationId);
    out.sessFreeze = path.join(sRoot, 'freeze-sessions', `${cleanConv}.txt`);
    out.lockFile = path.join(sRoot, 'locks', `${cleanConv}.json`);
    out.hasFreeze = fs.existsSync(out.sessFreeze);
    out.hasLock = fs.existsSync(out.lockFile);
  }
  return out;
}

/**
 * Applies the session freeze (may only narrow; returns null to continue evaluation) and the explicit lock
 * (always settles the decision). Returns a decision object or null.
 */
function applySessionGuards({ guards, conversationId, normFile, filePath, baseDir, slug, isOwnStateTarget }) {
  if (guards.hasFreeze) {
    if (isOwnStateTarget) return deny(slug, `Zero-Trust TCB Guard: frozen session cannot modify plugin state "${filePath}".`);
    let rawFreeze = '';
    try {
      rawFreeze = fs.readFileSync(guards.sessFreeze, 'utf8').trim();
    } catch {
      rawFreeze = '';
    }
    const frozenDir = rawFreeze ? normalizePosix(rawFreeze, baseDir).replace(/\/+$/, '') : '';
    if (!frozenDir || (normFile !== frozenDir && !normFile.startsWith(frozenDir + '/'))) {
      return { allowed: false, reason: `[${slug} session-freeze] Blocked: "${filePath}" is outside this session's frozen directory "${frozenDir || '<empty>'}".` };
    }
  }
  if (guards.hasLock) {
    if (isOwnStateTarget) return deny(slug, `Zero-Trust TCB Guard: locked session cannot modify plugin state "${filePath}".`);
    let rule;
    try {
      rule = JSON.parse(fs.readFileSync(guards.lockFile, 'utf8'));
    } catch {
      return deny(slug, `Corrupt lock file ${guards.lockFile} (fail closed).`);
    }
    if (!isPlainObject(rule)) return deny(slug, `Corrupt lock file ${guards.lockFile}: root must be a JSON object (fail closed).`);
    const workerName = typeof rule.worker === 'string' && rule.worker.trim() ? rule.worker.trim() : conversationId;
    return applyRule(rule, workerName, normFile, filePath, baseDir, slug, { trustRuleCwd: true, enforceInsideBase: false });
  }
  return null;
}

/**
 * Host-neutral session guard entry point (used by hook-entry.mjs for Claude Code / Codex / Gemini CLI, where the
 * host's session id plays the role of Antigravity's conversationId). Returns a decision object, or null when no
 * freeze/lock exists for the session or the freeze allows the write to continue to role evaluation.
 */
export function evaluateSessionGuards({ conversationId, filePath, cwd } = {}) {
  if (!conversationId || !filePath || typeof filePath !== 'string') return null;
  const slug = pluginSlug();
  const baseDir = cwd || process.cwd();
  const sRoot = stateRoot();
  const guards = probeSessionGuardFiles(conversationId, sRoot);
  if (!guards.hasFreeze && !guards.hasLock) return null;
  const normFile = normalizePosix(filePath, baseDir);
  const isOwnStateTarget = isUnderNormDir(normFile, normalizePosix(sRoot).replace(/\/+$/, ''));
  return applySessionGuards({ guards, conversationId, normFile, filePath, baseDir, slug, isOwnStateTarget });
}

/**
 * Host-neutral write/read decision for a KNOWN worker role (identity already resolved by the caller):
 * NTFS ADS fail-closed -> control-plane state guard -> workspace scratch allowance -> 5 hard kernel invariants
 * -> `.accept-paper-swarm/ownership.json` (fail closed on corruption) -> allow.
 */
export function evaluateWorkerWrite({ role, filePath, cwd, toolName = '', op = '', slug = pluginSlug() } = {}) {
  if (!role) return { allowed: true, skipped: true };
  const baseDir = cwd || process.cwd();
  const baseRole = baseShardRole(role);
  const isRead = isReadOperation(op, toolName);
  const isSearch = isSearchOperation(op, toolName);
  if (!filePath || typeof filePath !== 'string' || !filePath.trim()) {
    if ((isRead || isSearch) && baseRole === 'deai-checker') {
      return deny(
        slug,
        isSearch
          ? `Invariant IV (Blind De-AI Search Isolation Guard): "@${role}" cannot run an unscoped/rootless search; restrict search path to an allowed subdirectory (e.g., work/06-drafts/sections, work/09-revisions/sections, work/09-revisions/working-copy, work/02-style/output).`
          : `Invariant IV (Blind De-AI Read Isolation Guard): "@${role}" cannot run a read with an empty/unparseable path (fail closed).`
      );
    }
    return { allowed: true, skipped: true };
  }
  const absCandidate = path.resolve(baseDir, filePath);
  if (hasWindowsAdsStream(filePath, absCandidate)) {
    return deny(slug, `Blocked NTFS Alternate Data Stream path "${filePath}" (fail closed).`);
  }
  const normFile = normalizePosix(filePath, baseDir);
  const ownStateNorms = [
    normalizePosix(stateRoot()).replace(/\/+$/, ''),
    normalizePosix(path.join(homeDir(), '.accept-paper-swarm', 'state', slug)).replace(/\/+$/, ''),
  ];
  if (!isRead && ownStateNorms.some((s) => isUnderNormDir(normFile, s))) {
    return deny(slug, `Zero-Trust TCB Guard: worker "@${role}" cannot modify plugin control-plane state "${filePath}".`);
  }

  const rel = workspaceRelative(normFile, baseDir);
  if (!isRead && matchesAnyRel(rel, WORKSPACE_SCRATCH_GLOBS)) {
    if (matchesAnyRel(rel, ['work/.scratch/coordinator/**'])) {
      return deny(slug, `Zero-Trust TCB Guard: worker "@${role}" cannot modify coordinator scratch "${filePath}".`);
    }
    return { allowed: true };
  }

  // Hard Kernel Invariants (cannot be overridden by ownership.json)
  const hard = enforceHardKernelInvariants({ role, baseRole, rel, normFile, filePath, baseDir, slug, toolName, op });
  if (hard) return hard;
  if (isRead) return { allowed: true };

  // Declarative ownership matrix (`.accept-paper-swarm/ownership.json`), fail-closed on corruption
  const repoOwnership = ownershipFilePath(baseDir);
  if (fs.existsSync(repoOwnership)) {
    let map;
    try {
      map = JSON.parse(fs.readFileSync(repoOwnership, 'utf8'));
    } catch {
      return deny(slug, `Corrupt ownership manifest ${repoOwnership} (fail closed). Re-run: node "<plugin-root>/hooks/paper-tools-cli.mjs" init-workspace --cwd "<project-cwd>" --force`);
    }
    if (!isPlainObject(map)) {
      return deny(slug, `Corrupt ownership manifest ${repoOwnership}: root must be a JSON object (fail closed).`);
    }
    for (const candidateKey of [role, `@${role}`, baseRole, `@${baseRole}`]) {
      if (FORBIDDEN_OBJECT_KEYS.has(candidateKey) || !Object.hasOwn(map, candidateKey)) continue;
      const roleRule = map[candidateKey];
      if (!isPlainObject(roleRule)) {
        return deny(slug, `Corrupt ownership rule for "${candidateKey}" in ${repoOwnership} (fail closed).`);
      }
      let effectiveRule = roleRule;
      if (
        baseRole === 'critic-checker' &&
        Array.isArray(roleRule.allow) &&
        roleRule.allow.includes('work/08-reviews/audit/**') &&
        !roleRule.allow.includes('work/08-reviews/consistency-lock.json')
      ) {
        effectiveRule = { ...roleRule, allow: [...roleRule.allow, 'work/08-reviews/consistency-lock.json'] };
      }
      return applyRule(effectiveRule, role, normFile, filePath, baseDir, slug, { trustRuleCwd: false, enforceInsideBase: true });
    }
  }
  return { allowed: true };
}

/**
 * Role-agnostic write decision for hosts whose pre-write hook cannot tell which subagent is writing (Codex,
 * Gemini CLI) or for non-plugin subagents during an active run. Enforces only the invariants that bind EVERY
 * agent regardless of role: NTFS ADS fail-closed, control-plane state, Invariant I (user source/data, frozen
 * revision TCB, host/plugin control-plane dirs, dynamic source paper dir) and the official-template guard.
 */
export function evaluateRoleAgnosticWrite({ filePath, cwd, slug = pluginSlug() } = {}) {
  if (!filePath || typeof filePath !== 'string') return { allowed: true, skipped: true };
  const baseDir = cwd || process.cwd();
  const absCandidate = path.resolve(baseDir, filePath);
  if (hasWindowsAdsStream(filePath, absCandidate)) {
    return deny(slug, `Blocked NTFS Alternate Data Stream path "${filePath}" (fail closed).`);
  }
  const normFile = normalizePosix(filePath, baseDir);
  const ownStateNorms = [
    normalizePosix(stateRoot()).replace(/\/+$/, ''),
    normalizePosix(path.join(homeDir(), '.accept-paper-swarm', 'state', slug)).replace(/\/+$/, ''),
  ];
  if (ownStateNorms.some((s) => isUnderNormDir(normFile, s))) {
    return deny(slug, `Zero-Trust TCB Guard: swarm agents cannot modify plugin control-plane state "${filePath}".`);
  }
  const rel = workspaceRelative(normFile, baseDir);
  if (matchesAnyRel(rel, WORKSPACE_SCRATCH_GLOBS)) {
    if (matchesAnyRel(rel, ['work/.scratch/coordinator/**'])) {
      return deny(slug, `Zero-Trust TCB Guard: non-coordinator agents cannot modify coordinator scratch "${filePath}".`);
    }
    return { allowed: true };
  }
  const dynSrcGlobs = readDynamicSourcePaperGlobs(baseDir);
  if (
    matchesAnyRel(rel, USER_READ_ONLY_GLOBS) ||
    matchesAnyRel(rel, REVISION_TCB_READ_ONLY_GLOBS) ||
    (dynSrcGlobs.length > 0 && matchesAnyRel(rel, dynSrcGlobs)) ||
    matchesAnyRel(rel, CONTROL_PLANE_GLOBS) ||
    matchesAnyRel(rel, [`.${slug}/**`])
  ) {
    return deny(slug, `Invariant I (Read-Only Source & TCB Guard): while an ${slug} run is active, agents cannot modify user source/data, the frozen revision baseline/contract, or plugin/host control-plane files ("${filePath}"). Ask the coordinator to obtain the author's decision instead.`);
  }
  if (TEMPLATE_READ_ONLY_EXT_RE.test(normFile)) {
    return deny(slug, `Invariant I (Official Template Guard): agents cannot write .cls/.sty/.bst files ("${filePath}"). Never patch official venue templates.`);
  }
  return { allowed: true };
}

/**
 * Evaluates whether a `write_file` / `edit_file` target is allowed under THIS plugin's rules.
 * Unrelated conversations exit through the fast path so multiple Swarm plugins coexist safely.
 */
export function checkSwarmOwnership({ conversationId, transcriptPath, filePath, cwd, toolName = '', appendMode = false } = {}) {
  if (!filePath || typeof filePath !== 'string') return { allowed: true, skipped: true };
  void appendMode; // accepted for payload compatibility; append writes are evaluated like any other write
  const slug = pluginSlug();
  const baseDir = cwd || process.cwd();
  const sRoot = stateRoot();

  // --- Fast path (< 5 ms): no session lock/freeze, no ownership manifest, transcript not ours ---
  const guards = probeSessionGuardFiles(conversationId, sRoot);
  const { hasFreeze, hasLock } = guards;
  const head = readTranscriptHead(transcriptPath);
  const foreignTag = initialSwarmTag(head);
  const isForeignSwarm = Boolean(foreignTag) && foreignTag !== slug.toLowerCase();
  if (!hasFreeze && !hasLock && isForeignSwarm) {
    return { allowed: true, skipped: true };
  }
  const repoOwnership = ownershipFilePath(baseDir);
  const hasOwnershipFile = fs.existsSync(repoOwnership);
  const inThisTranscript = !isForeignSwarm && transcriptMatchesThisPlugin(head, slug);

  if (!hasFreeze && !hasLock && (!hasOwnershipFile && !inThisTranscript)) {
    return { allowed: true, skipped: true };
  }

  const absCandidate = path.resolve(baseDir, filePath);
  const normFile = normalizePosix(filePath, baseDir);
  const brainDir = normalizePosix(path.join(homeDir(), '.gemini', 'antigravity', 'brain')).replace(/\/+$/, '');
  const ownStateDir = normalizePosix(sRoot).replace(/\/+$/, '');
  const isOwnStateTarget = isUnderNormDir(normFile, ownStateDir);
  const hasAdsStream = hasWindowsAdsStream(filePath, absCandidate);

  if (hasAdsStream) {
    return deny(slug, `Blocked NTFS Alternate Data Stream path "${filePath}" (fail closed).`);
  }
  // Brain/artifact writes (screenshots, scratch) are always allowed
  if (!isOwnStateTarget && (normFile === brainDir || normFile.startsWith(brainDir + '/'))) {
    return { allowed: true };
  }

  // 1. Session-scoped freeze (narrows) and 2. explicit per-conversation lock (settles)
  const guardDecision = applySessionGuards({ guards, conversationId, normFile, filePath, baseDir, slug, isOwnStateTarget });
  if (guardDecision) return guardDecision;

  if (isForeignSwarm || (!hasOwnershipFile && !inThisTranscript)) return { allowed: true, skipped: true };

  // 3. Role detection (Coordinator => null => never locked)
  const role = detectSwarmWorkerRole(conversationId, transcriptPath, head);
  if (!role) return { allowed: true };

  // 4. Hard kernel invariants + 5. declarative ownership matrix (host-neutral core)
  return evaluateWorkerWrite({ role, filePath, cwd: baseDir, toolName, slug });
}

// ---------------------------------------------------------------------------------------------
// Invariant V: Model-Switch Physical Lock (`swarm{action:"model"}` · AC-160-02)
// ---------------------------------------------------------------------------------------------

/** O(1) zero-regex recognizer for native `swarm` and MCP-namespaced `mcp__*__swarm` tool names. */
export function isSwarmToolName(toolName) {
  if (typeof toolName !== 'string') return false;
  const t = toolName.trim().toLowerCase();
  if (!t) return false;
  return t === 'swarm' || t.endsWith('__swarm');
}

/** Formats the Invariant V model-switch lock denial string (§2.2, AC-160-02). */
export function buildModelSwitchDenyReason(slug, roleLabel) {
  const cleanRole = String(roleLabel || 'worker').trim().replace(/^@+/, '') || 'worker';
  return `[${slug}-lock] Invariant V (Model-Switch Lock): worker "@${cleanRole}" is forbidden from calling swarm{action:"model"}. Model routing is controlled exclusively by @coordinator to prevent unauthorized third-party model 429 deadlocks; continue on your assigned model or report quota status on the board.`;
}

function recoverApsRoleHint(rawHint) {
  if (typeof rawHint !== 'string' || !rawHint.trim()) return null;
  const last = rawHint.trim().split(':').pop().toLowerCase().replace(/^@+/, '').replace(/_/g, '-');
  const stripped = last.startsWith('aps-') ? last.slice(4) : last;
  if (!stripped) return null;
  if (stripped === 'coordinator') return 'coordinator';
  return PAPER_SWARM_ROLES.includes(baseShardRole(stripped)) ? stripped : null;
}

/**
 * Evaluates Invariant V (Model-Switch Lock, AC-160-02) when `swarm{action:"model"}` is invoked.
 * Callers MUST short-circuit `action !== 'model'` in memory before invoking this function.
 *
 * Unrelated conversations and foreign swarms (e.g., `[swarm:gstack-swarm]`) exit via the `< 5 ms` fast path.
 * Within an active `accept-paper-swarm` session, `@coordinator` is allowed and every non-coordinator worker
 * (including `-k` shards, `APS_ROLE`/`APS_AGENT_ROLE` workers, locked worker sessions, and `active-run` unknown
 * callers) is denied.
 */
export function checkSwarmModelSwitch({
  conversationId = '',
  transcriptPath = '',
  cwd = process.cwd(),
  agentType = '',
  teammateName = '',
  env = process.env,
} = {}) {
  const slug = pluginSlug();
  const baseDir = cwd || process.cwd();
  const sRoot = stateRoot(env);

  // 1. Explicit APS_ROLE / APS_AGENT_ROLE environment variable
  const rawEnvRole = String(env?.APS_ROLE || env?.APS_AGENT_ROLE || '').trim().toLowerCase().replace(/^@+/, '');
  if (rawEnvRole === 'coordinator') return { allowed: true };
  if (rawEnvRole && isPaperSwarmRole(rawEnvRole)) {
    return { allowed: false, reason: buildModelSwitchDenyReason(slug, rawEnvRole) };
  }

  // 2. Fast-path session isolation (< 5 ms): skip unrelated sessions and foreign swarms
  const head = readTranscriptHead(transcriptPath);
  const foreignTag = initialSwarmTag(head);
  const isForeignSwarm = Boolean(foreignTag) && foreignTag !== slug.toLowerCase();
  if (isForeignSwarm) {
    const foreignLockFile = conversationId ? path.join(sRoot, 'locks', `${sanitizeId(conversationId)}.json`) : '';
    if (!foreignLockFile || !fs.existsSync(foreignLockFile)) {
      return { allowed: true, skipped: true };
    }
  }
  const guards = probeSessionGuardFiles(conversationId, sRoot);
  const { hasFreeze, hasLock } = guards;
  if (!hasFreeze && !hasLock && isForeignSwarm) {
    return { allowed: true, skipped: true };
  }
  const hasOwnershipFile = fs.existsSync(ownershipFilePath(baseDir));
  const hasActiveRunFile = fs.existsSync(path.join(path.resolve(baseDir), `.${slug}`, 'active-run.json'));
  const inThisTranscript = !isForeignSwarm && transcriptMatchesThisPlugin(head, slug);
  const hintedRole = !isForeignSwarm ? (recoverApsRoleHint(agentType) || recoverApsRoleHint(teammateName)) : null;

  if (!hasFreeze && !hasLock && !hasOwnershipFile && !hasActiveRunFile && !inThisTranscript && !hintedRole) {
    return { allowed: true, skipped: true };
  }

  // 3. Explicit per-conversation lock file
  if (hasLock) {
    let rule;
    try {
      rule = JSON.parse(fs.readFileSync(guards.lockFile, 'utf8'));
    } catch {
      return deny(slug, `Corrupt lock file ${guards.lockFile} (fail closed).`);
    }
    if (!isPlainObject(rule)) {
      return deny(slug, `Corrupt lock file ${guards.lockFile}: root must be a JSON object (fail closed).`);
    }
    const lockedWorker =
      typeof rule.worker === 'string' && rule.worker.trim()
        ? rule.worker.trim().replace(/^@+/, '')
        : conversationId || 'locked-worker';
    if (lockedWorker.toLowerCase() !== 'coordinator') {
      return { allowed: false, reason: buildModelSwitchDenyReason(slug, lockedWorker) };
    }
    return { allowed: true };
  }

  if (isForeignSwarm) return { allowed: true, skipped: true };

  // 4. Hinted subagent role (`aps-<role>` / `teammate_name`)
  if (hintedRole) {
    if (hintedRole === 'coordinator') return { allowed: true };
    return { allowed: false, reason: buildModelSwitchDenyReason(slug, hintedRole) };
  }

  // 5. Transcript worker role detection (works both with and without conversationId)
  const detectedRole =
    conversationId && transcriptPath
      ? detectSwarmWorkerRole(conversationId, transcriptPath, head, env)
      : extractWorkerRoleFromHead(head, slug);
  if (detectedRole) {
    return { allowed: false, reason: buildModelSwitchDenyReason(slug, detectedRole) };
  }

  // 6. Active-run unknown caller without any coordinator transcript
  if (hasActiveRunFile && !head) {
    return { allowed: false, reason: buildModelSwitchDenyReason(slug, 'unknown-worker') };
  }

  return { allowed: true };
}
