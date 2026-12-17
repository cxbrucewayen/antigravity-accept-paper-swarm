#!/usr/bin/env node
/**
 * accept-paper-swarm host-neutral runtime CLI (Claude Code / Codex / Gemini CLI / aps-swarm orchestrator;
 * also usable on Antigravity). Zero dependencies, Node >= 20.
 *
 *   node aps-runtime-cli.mjs host-info [--json]
 *   node aps-runtime-cli.mjs run start --cwd <ws> --host <host> [--mode <mode>] | run stop --cwd <ws> | run status --cwd <ws>
 *   node aps-runtime-cli.mjs board post --cwd <ws> --from <name> [--to a,b] (--text <t> | --text-file <f>)
 *   node aps-runtime-cli.mjs board read --cwd <ws> [--since <seq>] [--for <name>] [--json]
 *   node aps-runtime-cli.mjs role-gate --cwd <ws> --role <role> (--text <t> | --text-file <f>) [--json]
 *   node aps-runtime-cli.mjs snapshot --cwd <ws> [--out <file>] [--no-backup] [--backup-work] [--keep <N>] [--json]
 *   node aps-runtime-cli.mjs snapshot prune --cwd <ws> [--keep <N>] [--json]
 *   node aps-runtime-cli.mjs ownership-audit --cwd <ws> --before <snapshot.json> [--roles r1,r2] [--revert] [--revert-soft] [--strict] [--json]
 *   node aps-runtime-cli.mjs register-session --session-id <id> --role <role> [--host <host>] | unregister-session --session-id <id>
 *   node aps-runtime-cli.mjs workspace-hooks install|remove|uninstall|status --cwd <ws> [--host <codex|cursor|copilot|windsurf|cline|opencode>] [--pin-node] [--json]
 *
 * Exit codes: 0 ok / gate passed / audit clean, 1 gate blocked / audit violations, 2 bad arguments.
 */
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  CONTROL_PLANE_GLOBS,
  REVISION_TCB_READ_ONLY_GLOBS,
  TEMPLATE_READ_ONLY_EXT_RE,
  USER_READ_ONLY_GLOBS,
  WORKSPACE_SCRATCH_GLOBS,
  atomicWriteJson,
  evaluateRoleAgnosticWrite,
  evaluateWorkerWrite,
  isPlainObject,
  parseSafeFlags,
  pluginRoot,
  pluginSlug,
  readDynamicSourcePaperGlobs,
  relGlobToRegExp,
} from './lib-swarm-scope.mjs';
import { evaluateDeliveryText } from './stop-gate.mjs';
import { HOSTS, neutralStateRoot, normalizeHost } from './core/host-profile.mjs';
import { normalizeRoleValue, registerSessionRole, unregisterSessionRole } from './core/identity.mjs';
import { readActiveRun, startRun, stopRun } from './core/run-state.mjs';
import {
  codexWorkspaceHooksStatus,
  installCodexWorkspaceHooks,
  uninstallCodexWorkspaceHooks,
} from './core/codex-workspace.mjs';

export class RuntimeCliError extends Error {
  constructor(message, exitCode = 2) {
    super(message);
    this.exitCode = exitCode;
  }
}

function usage(msg) {
  return new RuntimeCliError(msg, 2);
}

function resolveCwd(flags) {
  const cwd = path.resolve(String(flags.cwd || process.cwd()));
  if (!fs.existsSync(cwd) || !fs.statSync(cwd).isDirectory()) throw usage(`--cwd: not a directory: ${cwd}`);
  return cwd;
}

function readTextArg(flags, name = 'text') {
  if (typeof flags[name] === 'string') return flags[name];
  const fileKey = `${name}-file`;
  if (typeof flags[fileKey] === 'string') {
    try {
      return fs.readFileSync(path.resolve(String(flags[fileKey])), 'utf8');
    } catch (err) {
      throw usage(`--${fileKey}: cannot read file (${err.message})`);
    }
  }
  throw usage(`--${name} <text> or --${fileKey} <file> is required`);
}

function toPosixRel(root, abs) {
  return path.relative(root, abs).split(path.sep).join('/');
}

function matchesAny(rel, globs) {
  return globs.some((g) => relGlobToRegExp(g).test(rel));
}

// ---------------------------------------------------------------------------------------------
// host-info
// ---------------------------------------------------------------------------------------------

export function hostInfo() {
  const root = pluginRoot();
  let bundle = null;
  try {
    bundle = JSON.parse(fs.readFileSync(path.join(root, 'aps-bundle.json'), 'utf8'));
  } catch {
    bundle = null;
  }
  return {
    slug: pluginSlug(),
    pluginRoot: root,
    bundleHost: isPlainObject(bundle) && typeof bundle.host === 'string' ? bundle.host : 'antigravity',
    version: isPlainObject(bundle) && typeof bundle.version === 'string' ? bundle.version : '',
    stateRoot: neutralStateRoot(),
    paperToolsCli: path.join(root, 'hooks', 'paper-tools-cli.mjs'),
    runtimeCli: path.join(root, 'hooks', 'aps-runtime-cli.mjs'),
    hosts: [...HOSTS],
  };
}

// ---------------------------------------------------------------------------------------------
// board (file-backed swarm board: work/blackboard/board.jsonl, append-only)
// ---------------------------------------------------------------------------------------------

const TAG_RE = /\[(escalate|query-reply|query|ticket|done|CITE_NEEDED[^\]]*)\]/gi;
export const MENTION_RE = /(?:^|[\s(（\[【「『,，、:：;；。！？`])@([a-z0-9][a-z0-9_-]{0,40})\b/gi;

export function boardFile(cwd) {
  return path.join(cwd, 'work', 'blackboard', 'board.jsonl');
}

export function boardPost({ cwd, from, to = [], text }) {
  if (!from || typeof from !== 'string') throw usage('board post: --from <name> is required');
  if (typeof text !== 'string' || !text.trim()) throw usage('board post: message text must not be empty');
  const mentions = [...text.matchAll(MENTION_RE)].map((m) => m[1].toLowerCase());
  const recipients = [...new Set([...to.map((x) => String(x).trim().toLowerCase().replace(/^@/, '')).filter(Boolean), ...mentions])];
  const tags = [...new Set([...text.matchAll(TAG_RE)].map((m) => m[1].toLowerCase()))];
  const entry = {
    id: crypto.randomUUID(),
    ts: new Date().toISOString(),
    from: from.trim().toLowerCase().replace(/^@/, ''),
    to: recipients,
    tags,
    text,
  };
  const file = boardFile(cwd);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.appendFileSync(file, JSON.stringify(entry) + '\n', 'utf8');
  return entry;
}

export function boardRead({ cwd, since = 0, forName = '' }) {
  const file = boardFile(cwd);
  let raw = '';
  try {
    raw = fs.readFileSync(file, 'utf8');
  } catch {
    return [];
  }
  const want = String(forName || '').trim().toLowerCase().replace(/^@/, '');
  const wantBase = want.replace(/-\d+$/, '');
  const out = [];
  let seq = 0;
  for (const line of raw.split('\n')) {
    if (!line.trim()) continue;
    seq += 1;
    let entry;
    try {
      entry = JSON.parse(line);
    } catch {
      continue;
    }
    if (!isPlainObject(entry) || seq <= since) continue;
    if (want) {
      const to = Array.isArray(entry.to) ? entry.to : [];
      if (!to.includes(want) && !to.includes(wantBase) && !to.includes('all')) continue;
    }
    out.push({ seq, ...entry });
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// role-gate
// ---------------------------------------------------------------------------------------------

export function roleGate({ cwd, role, text }) {
  const norm = normalizeRoleValue(role);
  if (!norm || norm === 'coordinator') throw usage(`role-gate: --role must be one of the 18 specialist roles (or a shard such as draft-writer-2), got "${role}"`);
  return { role: norm, ...evaluateDeliveryText({ role: norm, text, cwd }) };
}

// ---------------------------------------------------------------------------------------------
// snapshot / prune / ownership-audit (§7.3 & §7.4)
// ---------------------------------------------------------------------------------------------

const SKIP_DIR_NAMES = new Set(['.git', 'node_modules', '__pycache__', '.venv', 'venv', '.mypy_cache', '.pytest_cache']);
const SKIP_REL_PREFIXES = ['work/.scratch', 'work/.quarantine', 'work/.aps-swarm'];
const ALWAYS_ALLOWED_GLOBS = [...WORKSPACE_SCRATCH_GLOBS, 'work/blackboard/board.jsonl'];
const HASH_MAX_BYTES = 8 * 1024 * 1024;
const BACKUP_MAX_FILE_BYTES = 25 * 1024 * 1024;
const BACKUP_MAX_TOTAL_BYTES = 512 * 1024 * 1024;
const DEFAULT_SNAPSHOT_KEEP = 5;
const MAX_FILES = 200000;

function sha256File(abs) {
  return crypto.createHash('sha256').update(fs.readFileSync(abs)).digest('hex');
}

export function isHardZone(rel, slug = pluginSlug(), srcGlobs = []) {
  return (
    matchesAny(rel, USER_READ_ONLY_GLOBS) ||
    matchesAny(rel, REVISION_TCB_READ_ONLY_GLOBS) ||
    (srcGlobs.length > 0 && matchesAny(rel, srcGlobs)) ||
    matchesAny(rel, CONTROL_PLANE_GLOBS) ||
    matchesAny(rel, [`.${slug}/**`]) ||
    TEMPLATE_READ_ONLY_EXT_RE.test(rel)
  );
}

function isSkippedRel(rel, name) {
  return SKIP_DIR_NAMES.has(name) || SKIP_REL_PREFIXES.some((p) => rel === p || rel.startsWith(p + '/'));
}

function walkWorkspace(root, slug) {
  const files = new Map();
  const stack = [root];
  while (stack.length) {
    const dir = stack.pop();
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const e of entries) {
      const abs = path.join(dir, e.name);
      const rel = toPosixRel(root, abs);
      if (isSkippedRel(rel, e.name)) continue;

      let isLink = e.isSymbolicLink();
      if (!isLink && e.isDirectory()) {
        // Double-check Windows NTFS junctions via lstatSync
        try {
          if (fs.lstatSync(abs).isSymbolicLink()) isLink = true;
        } catch {
          /* ignore */
        }
      }

      if (isLink) {
        let target = '';
        try {
          target = fs.readlinkSync(abs);
        } catch {
          target = '';
        }
        files.set(rel, { symlink: true, target });
        if (files.size > MAX_FILES) throw new RuntimeCliError(`snapshot: workspace has more than ${MAX_FILES} files; narrow --cwd`, 2);
        continue;
      }

      if (e.isDirectory()) {
        stack.push(abs);
      } else if (e.isFile()) {
        if (rel === `.${slug}/active-run.json`) continue;
        let st;
        try {
          st = fs.statSync(abs);
        } catch {
          continue;
        }
        files.set(rel, { size: st.size, mtimeMs: Math.round(st.mtimeMs), sha256: st.size <= HASH_MAX_BYTES ? sha256File(abs) : null });
        if (files.size > MAX_FILES) throw new RuntimeCliError(`snapshot: workspace has more than ${MAX_FILES} files; narrow --cwd`, 2);
      }
    }
  }
  return files;
}

export function defaultSnapshotDir(cwd) {
  const h = crypto.createHash('sha256').update(path.resolve(cwd).toLowerCase()).digest('hex').slice(0, 16);
  return path.join(neutralStateRoot(), 'snapshots', h);
}

function pathByteSize(p) {
  let total = 0;
  let st;
  try {
    st = fs.lstatSync(p);
  } catch {
    return 0;
  }
  if (st.isSymbolicLink() || st.isFile()) return st.size || 0;
  if (!st.isDirectory()) return 0;
  const stack = [p];
  while (stack.length) {
    const cur = stack.pop();
    let entries;
    try {
      entries = fs.readdirSync(cur, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const e of entries) {
      const abs = path.join(cur, e.name);
      try {
        const est = fs.lstatSync(abs);
        if (est.isDirectory() && !est.isSymbolicLink()) stack.push(abs);
        else total += est.size || 0;
      } catch {
        /* ignore */
      }
    }
  }
  return total;
}

/** Prunes old snapshots in `<neutralStateRoot>/snapshots/<hash>/`, keeping the newest `keep` entries. */
export function pruneSnapshots({ cwd, keep = DEFAULT_SNAPSHOT_KEEP, protectFile = '' } = {}) {
  const dir = defaultSnapshotDir(cwd);
  if (!fs.existsSync(dir)) return { removed: 0, kept: 0, freedBytes: 0 };
  const protectAbs = protectFile ? path.resolve(protectFile) : '';
  const items = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!e.isFile() || !e.name.endsWith('.json')) continue;
    const abs = path.join(dir, e.name);
    let st;
    try {
      st = fs.statSync(abs);
    } catch {
      continue;
    }
    items.push({ name: e.name, abs, mtimeMs: st.mtimeMs, protected: protectAbs && path.resolve(abs) === protectAbs });
  }
  // Newest first (protected entry always first, then mtime desc, then filename desc)
  items.sort((a, b) => {
    if (a.protected !== b.protected) return a.protected ? -1 : 1;
    if (b.mtimeMs !== a.mtimeMs) return b.mtimeMs - a.mtimeMs;
    return a.name > b.name ? -1 : a.name < b.name ? 1 : 0;
  });

  const maxKeep = Math.max(0, Number.isFinite(keep) ? Math.floor(keep) : DEFAULT_SNAPSHOT_KEEP);
  const toKeep = items.slice(0, maxKeep);
  const toRemove = items.slice(maxKeep);
  let freedBytes = 0;
  let removed = 0;
  for (const item of toRemove) {
    const filesDir = path.join(dir, `${path.basename(item.name, '.json')}.files`);
    freedBytes += pathByteSize(item.abs);
    try {
      fs.rmSync(item.abs, { force: true });
      removed += 1;
    } catch {
      /* ignore */
    }
    if (fs.existsSync(filesDir)) {
      freedBytes += pathByteSize(filesDir);
      try {
        fs.rmSync(filesDir, { recursive: true, force: true });
      } catch {
        /* ignore */
      }
    }
  }
  return { removed, kept: toKeep.length, freedBytes };
}

export function takeSnapshot({ cwd, out, backup = true, backupWork = false, keep = DEFAULT_SNAPSHOT_KEEP }) {
  const slug = pluginSlug();
  const files = walkWorkspace(cwd, slug);
  const runActive = readActiveRun(cwd, slug) !== null;
  const id = `${new Date().toISOString().replace(/[:.]/g, '-')}-${crypto.randomBytes(3).toString('hex')}`;
  const snapDir = defaultSnapshotDir(cwd);
  const outFile = out ? path.resolve(out) : path.join(snapDir, `${id}.json`);
  const backupDir = path.join(path.dirname(outFile), `${path.basename(outFile, '.json')}.files`);
  const backedUp = [];
  const workBackedUp = [];
  const skippedBackup = [];
  let total = 0;
  if (backup) {
    const srcGlobs = readDynamicSourcePaperGlobs(cwd);
    const copyIntoBackup = (rel, meta, bucket) => {
      if (meta.symlink) return;
      if (meta.size > BACKUP_MAX_FILE_BYTES || total + meta.size > BACKUP_MAX_TOTAL_BYTES) {
        skippedBackup.push(rel);
        return;
      }
      const dest = path.join(backupDir, ...rel.split('/'));
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.copyFileSync(path.join(cwd, ...rel.split('/')), dest);
      total += meta.size;
      bucket.push(rel);
    };
    for (const [rel, meta] of files) {
      if (meta.symlink) continue;
      if (isHardZone(rel, slug, srcGlobs)) {
        copyIntoBackup(rel, meta, backedUp);
      } else if (backupWork && rel.startsWith('work/')) {
        copyIntoBackup(rel, meta, workBackedUp);
      }
    }
  }
  const snapshot = {
    schema: 'aps-snapshot/1',
    id,
    cwd: path.resolve(cwd),
    slug,
    createdAt: new Date().toISOString(),
    runActive,
    backupDir: backup ? backupDir : null,
    backedUp,
    workBackedUp,
    skippedBackup,
    files: Object.fromEntries([...files.entries()].sort(([a], [b]) => (a < b ? -1 : 1))),
  };
  atomicWriteJson(outFile, snapshot);

  let pruned = { removed: 0, kept: 0, freedBytes: 0 };
  if (Number.isInteger(keep) && keep > 0 && path.resolve(path.dirname(outFile)) === path.resolve(snapDir)) {
    pruned = pruneSnapshots({ cwd, keep, protectFile: outFile });
  }
  return {
    file: outFile,
    id,
    fileCount: files.size,
    runActive,
    backedUp: backedUp.length,
    workBackedUp: workBackedUp.length,
    skippedBackup: skippedBackup.length,
    pruned,
  };
}

function loadSnapshot(file) {
  let snap;
  try {
    snap = JSON.parse(fs.readFileSync(path.resolve(file), 'utf8'));
  } catch (err) {
    throw usage(`--before: cannot read snapshot (${err.message})`);
  }
  if (!isPlainObject(snap) || snap.schema !== 'aps-snapshot/1' || !isPlainObject(snap.files)) throw usage('--before: not an aps-snapshot/1 file');
  return snap;
}

function sameContent(before, cwd, rel) {
  const abs = path.join(cwd, ...rel.split('/'));
  let st;
  try {
    st = fs.lstatSync(abs);
  } catch {
    return false;
  }
  if (st.isSymbolicLink()) return false;
  if (st.size !== before.size) return false;
  if (before.sha256 && st.size <= HASH_MAX_BYTES) return sha256File(abs) === before.sha256;
  return Math.round(st.mtimeMs) === before.mtimeMs;
}

function lstatExists(abs) {
  try {
    fs.lstatSync(abs);
    return true;
  } catch {
    return false;
  }
}

/** Windows-safe move to quarantine: falls back to copy+unlink on EXDEV / EPERM / EBUSY. */
function moveToQuarantine(srcAbs, destAbs) {
  fs.mkdirSync(path.dirname(destAbs), { recursive: true });
  try {
    fs.renameSync(srcAbs, destAbs);
  } catch (err) {
    if (err && (err.code === 'EXDEV' || err.code === 'EPERM' || err.code === 'EBUSY')) {
      fs.copyFileSync(srcAbs, destAbs);
      fs.unlinkSync(srcAbs);
    } else {
      throw err;
    }
  }
}

/** Removes a symlink or Windows NTFS directory junction without touching the link target. */
function unlinkSymlinkSafe(abs) {
  try {
    fs.unlinkSync(abs);
  } catch (err) {
    if (err && (err.code === 'EPERM' || err.code === 'EISDIR' || err.code === 'EACCES')) {
      fs.rmdirSync(abs);
    } else {
      throw err;
    }
  }
}

function applyReverts(violations, backupSet, snap, cwd, qRoot, reverted, quarantined, unrecoverable) {
  for (const v of violations) {
    const abs = path.join(cwd, ...v.rel.split('/'));
    if (v.change === 'symlink') {
      if (lstatExists(abs)) {
        unlinkSymlinkSafe(abs);
        quarantined.push(v.rel);
      }
      if (snap.backupDir && backupSet.has(v.rel)) {
        fs.mkdirSync(path.dirname(abs), { recursive: true });
        fs.copyFileSync(path.join(snap.backupDir, ...v.rel.split('/')), abs);
        reverted.push(v.rel);
      }
    } else if (v.change === 'added') {
      if (fs.existsSync(abs)) {
        moveToQuarantine(abs, path.join(qRoot, ...v.rel.split('/')));
        quarantined.push(v.rel);
      }
    } else if (snap.backupDir && backupSet.has(v.rel)) {
      if (v.change === 'modified' && fs.existsSync(abs)) {
        const dest = path.join(qRoot, ...v.rel.split('/'));
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        fs.copyFileSync(abs, dest);
      }
      fs.mkdirSync(path.dirname(abs), { recursive: true });
      fs.copyFileSync(path.join(snap.backupDir, ...v.rel.split('/')), abs);
      reverted.push(v.rel);
    } else {
      unrecoverable.push(v.rel);
    }
  }
}

export function ownershipAudit({ cwd, before, roles = [], revert = false, revertSoft = false, strict = false }) {
  const snap = loadSnapshot(before);
  const slug = pluginSlug();
  const now = walkWorkspace(cwd, slug);
  const changes = [];
  for (const [rel, meta] of Object.entries(snap.files)) {
    const cur = now.get(rel);
    if (!cur) {
      changes.push({ rel, change: meta?.symlink ? 'symlink' : 'deleted' });
    } else if (cur.symlink) {
      if (!meta?.symlink || meta.target !== cur.target) {
        changes.push({ rel, change: 'symlink', target: cur.target });
      }
    } else if (meta?.symlink) {
      changes.push({ rel, change: 'modified' });
    } else if (!sameContent(meta, cwd, rel)) {
      changes.push({ rel, change: 'modified' });
    }
  }
  for (const [rel, meta] of now.entries()) {
    if (!Object.hasOwn(snap.files, rel)) {
      changes.push(meta.symlink ? { rel, change: 'symlink', target: meta.target } : { rel, change: 'added' });
    }
  }
  changes.sort((a, b) => (a.rel < b.rel ? -1 : 1));

  const normRoles = roles.map((r) => normalizeRoleValue(r)).filter((r) => r && r !== 'coordinator');
  const hard = [];
  const soft = [];
  const controlPlaneTamper = [];

  if (snap.runActive === true && readActiveRun(cwd, slug) === null) {
    const tamper = {
      rel: `.${slug}/active-run.json`,
      change: 'deleted',
      reason: `Control-Plane Tamper Guard: .${slug}/active-run.json was deleted while a swarm run was active.`,
    };
    controlPlaneTamper.push(tamper);
    hard.push(tamper);
  }

  for (const c of changes) {
    if (c.change === 'symlink') {
      hard.push({
        ...c,
        reason: `Zero-Trust Symlink/Junction Guard: unexpected symlink/junction "${c.rel}"${c.target ? ` -> "${c.target}"` : ''}.`,
      });
      continue;
    }
    if (matchesAny(c.rel, ALWAYS_ALLOWED_GLOBS)) continue;
    const agnostic = evaluateRoleAgnosticWrite({ filePath: c.rel, cwd, slug });
    if (!agnostic.allowed) {
      hard.push({ ...c, reason: agnostic.reason });
      continue;
    }
    if (normRoles.length > 0) {
      const reasons = [];
      const ok = normRoles.some((role) => {
        const d = evaluateWorkerWrite({ role, filePath: c.rel, cwd, slug });
        if (!d.allowed) reasons.push(d.reason);
        return d.allowed;
      });
      if (!ok) soft.push({ ...c, reason: reasons.join(' | ') });
    }
  }

  const reverted = [];
  const quarantined = [];
  const unrecoverable = [];
  const qRoot = path.join(cwd, 'work', '.quarantine', snap.id || 'audit');
  const hardBackupSet = new Set(Array.isArray(snap.backedUp) ? snap.backedUp : []);

  if (revert && hard.length > 0) {
    applyReverts(hard, hardBackupSet, snap, cwd, qRoot, reverted, quarantined, unrecoverable);
  }
  if (revertSoft && soft.length > 0) {
    const softBackupSet = new Set([
      ...(Array.isArray(snap.workBackedUp) ? snap.workBackedUp : []),
      ...hardBackupSet,
    ]);
    applyReverts(soft, softBackupSet, snap, cwd, qRoot, reverted, quarantined, unrecoverable);
  }

  const ok = hard.length === 0 && (!strict || soft.length === 0);
  return {
    ok,
    snapshot: snap.id,
    roles: normRoles,
    changed: changes.length,
    hardViolations: hard,
    softViolations: soft,
    controlPlaneTamper,
    reverted,
    quarantined,
    unrecoverable,
  };
}

// ---------------------------------------------------------------------------------------------
// workspace-hooks dispatcher (§7.4; extensible for Phase 2 hosts)
// ---------------------------------------------------------------------------------------------

const PHASE2_WORKSPACE_HOOK_HOSTS = Object.freeze(['cursor', 'copilot', 'windsurf', 'cline', 'opencode']);

export const WORKSPACE_HOOK_HANDLERS = Object.freeze({
  codex: Object.freeze({
    install({ cwd, hookEntry, pinNode = false }) {
      return installCodexWorkspaceHooks({ workspace: cwd, hookEntry, pinNode });
    },
    remove({ cwd }) {
      return uninstallCodexWorkspaceHooks({ workspace: cwd });
    },
    status({ cwd }) {
      return codexWorkspaceHooksStatus({ workspace: cwd });
    },
    installNotes(res) {
      return [
        `APS_WORKSPACE_HOOKS_INSTALLED ${res.file} (${res.events.join(', ')})`,
        'Codex loads them only in a trusted project: trust this folder when Codex asks (headless: codex exec --trust),',
        'then approve the accept-paper-swarm hooks once via /hooks (headless: --dangerously-bypass-hook-trust).',
        `Note: ${res.gitignoreHint}`,
      ];
    },
  }),
});

export function runWorkspaceHooks({ action, cwd, host = 'codex', hookEntry = path.join(import.meta.dirname, 'hook-entry.mjs'), pinNode = false }) {
  const rawHost = String(host || 'codex').trim().toLowerCase();
  const canonical = normalizeHost(rawHost) || rawHost;
  const handler = Object.hasOwn(WORKSPACE_HOOK_HANDLERS, canonical) ? WORKSPACE_HOOK_HANDLERS[canonical] : null;
  if (!handler) {
    if (PHASE2_WORKSPACE_HOOK_HOSTS.includes(canonical)) {
      throw usage(`workspace-hooks: --host "${canonical}" is reserved for Phase 2 and not yet implemented (currently supported: ${Object.keys(WORKSPACE_HOOK_HANDLERS).join(', ')})`);
    }
    throw usage(`workspace-hooks: unsupported --host "${host}" (supported: ${Object.keys(WORKSPACE_HOOK_HANDLERS).join(', ')}; Phase 2 planned: ${PHASE2_WORKSPACE_HOOK_HOSTS.join(', ')})`);
  }
  const normalizedAction = action === 'uninstall' ? 'remove' : action;
  if (normalizedAction === 'install') return { action: 'install', handler, res: handler.install({ cwd, hookEntry, pinNode }) };
  if (normalizedAction === 'remove') return { action: 'remove', handler, res: handler.remove({ cwd }) };
  if (normalizedAction === 'status') return { action: 'status', handler, res: handler.status({ cwd }) };
  throw usage('workspace-hooks: expected install | remove | uninstall | status');
}

// ---------------------------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------------------------

function parseNonNegIntFlag(val, fallback, name) {
  if (val === undefined) return fallback;
  const n = Number.parseInt(String(val), 10);
  if (!Number.isFinite(n) || n < 0) throw usage(`${name}: must be a non-negative integer`);
  return n;
}

function print(obj, asJson, textLines) {
  if (asJson) process.stdout.write(JSON.stringify(obj, null, 2) + '\n');
  else process.stdout.write(textLines.join('\n') + '\n');
}

export function main(argv = process.argv.slice(2)) {
  const flags = parseSafeFlags(argv);
  const [cmd, sub] = flags._;
  const asJson = flags.json === true || flags.json === 'true';
  switch (cmd) {
    case 'host-info': {
      const info = hostInfo();
      print(info, asJson, Object.entries(info).map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : v}`));
      return 0;
    }
    case 'run': {
      const cwd = resolveCwd(flags);
      if (sub === 'start') {
        const host = normalizeHost(flags.host);
        if (!host) throw usage(`run start: --host must be one of ${HOSTS.join(', ')}`);
        const res = startRun({ cwd, host, mode: flags.mode ? String(flags.mode) : '' });
        print(res, asJson, [`APS_RUN_STARTED host=${host} file=${res.file}`]);
        return 0;
      }
      if (sub === 'stop') {
        const res = stopRun({ cwd });
        print(res, asJson, [res.stopped ? `APS_RUN_STOPPED file=${res.file}` : `APS_RUN_NOT_ACTIVE file=${res.file}`]);
        return 0;
      }
      if (sub === 'status') {
        const rec = readActiveRun(cwd);
        print({ active: rec !== null, run: rec }, asJson, [rec ? `APS_RUN_ACTIVE ${JSON.stringify(rec)}` : 'APS_RUN_NOT_ACTIVE']);
        return 0;
      }
      throw usage('run: expected start | stop | status');
    }
    case 'board': {
      const cwd = resolveCwd(flags);
      if (sub === 'post') {
        const to = typeof flags.to === 'string' ? flags.to.split(',') : [];
        const entry = boardPost({ cwd, from: String(flags.from || ''), to, text: readTextArg(flags) });
        print(entry, asJson, [`APS_BOARD_POSTED from=${entry.from} to=${entry.to.join(',') || '-'} tags=${entry.tags.join(',') || '-'}`]);
        return 0;
      }
      if (sub === 'read') {
        const since = parseNonNegIntFlag(flags.since, 0, 'board read: --since');
        const entries = boardRead({ cwd, since, forName: flags.for ? String(flags.for) : '' });
        print(
          entries,
          asJson,
          entries.length
            ? entries.map((e) => `#${e.seq} ${e.ts} @${e.from} -> ${e.to.map((x) => '@' + x).join(' ') || '(no mention)'}\n${e.text}`)
            : ['APS_BOARD_EMPTY']
        );
        return 0;
      }
      throw usage('board: expected post | read');
    }
    case 'role-gate': {
      const cwd = resolveCwd(flags);
      const res = roleGate({ cwd, role: String(flags.role || ''), text: readTextArg(flags) });
      print(res, asJson, [res.ok ? `APS_GATE_PASS role=${res.role} settled=${res.settled}${res.status ? ` status=${res.status}` : ''}` : `APS_GATE_BLOCK role=${res.role}\n${res.reason}`]);
      return res.ok ? 0 : 1;
    }
    case 'snapshot': {
      const cwd = resolveCwd(flags);
      if (sub === 'prune') {
        const keep = parseNonNegIntFlag(flags.keep, DEFAULT_SNAPSHOT_KEEP, 'snapshot prune: --keep');
        const res = pruneSnapshots({ cwd, keep });
        print(res, asJson, [`APS_SNAPSHOT_PRUNED removed=${res.removed} kept=${res.kept} freedBytes=${res.freedBytes}`]);
        return 0;
      }
      if (sub) throw usage(`snapshot: unknown subcommand "${sub}" (expected prune or omit)`);
      const keep = parseNonNegIntFlag(flags.keep, DEFAULT_SNAPSHOT_KEEP, 'snapshot: --keep');
      const res = takeSnapshot({
        cwd,
        out: flags.out ? String(flags.out) : '',
        backup: !flags['no-backup'],
        backupWork: Boolean(flags['backup-work']),
        keep,
      });
      print(res, asJson, [
        `APS_SNAPSHOT ${res.file} files=${res.fileCount} backedUp=${res.backedUp} workBackedUp=${res.workBackedUp} skippedBackup=${res.skippedBackup}`,
      ]);
      return 0;
    }
    case 'ownership-audit': {
      const cwd = resolveCwd(flags);
      if (typeof flags.before !== 'string') throw usage('ownership-audit: --before <snapshot.json> is required');
      const roles = typeof flags.roles === 'string' ? flags.roles.split(',').map((s) => s.trim()).filter(Boolean) : [];
      const res = ownershipAudit({
        cwd,
        before: flags.before,
        roles,
        revert: Boolean(flags.revert),
        revertSoft: Boolean(flags['revert-soft']),
        strict: Boolean(flags.strict),
      });
      const lines = [`APS_AUDIT ${res.ok ? 'CLEAN' : 'VIOLATIONS'} changed=${res.changed} hard=${res.hardViolations.length} soft=${res.softViolations.length}`];
      for (const v of res.hardViolations) lines.push(`HARD ${v.change} ${v.rel}: ${v.reason}`);
      for (const v of res.softViolations) lines.push(`SOFT ${v.change} ${v.rel}: ${v.reason}`);
      for (const r of res.reverted) lines.push(`REVERTED ${r}`);
      for (const q of res.quarantined) lines.push(`QUARANTINED ${q} -> work/.quarantine/`);
      for (const u of res.unrecoverable) lines.push(`UNRECOVERABLE ${u} (no backup; restore it manually)`);
      print(res, asJson, lines);
      return res.ok ? 0 : 1;
    }
    case 'register-session': {
      const res = registerSessionRole({ sessionId: String(flags['session-id'] || ''), role: String(flags.role || ''), host: flags.host ? String(flags.host) : '' });
      print(res, asJson, [`APS_SESSION_REGISTERED role=${res.role} file=${res.file}`]);
      return 0;
    }
    case 'unregister-session': {
      const ok = unregisterSessionRole({ sessionId: String(flags['session-id'] || '') });
      print({ removed: ok }, asJson, [ok ? 'APS_SESSION_UNREGISTERED' : 'APS_SESSION_NOT_FOUND']);
      return 0;
    }
    case 'workspace-hooks': {
      const cwd = resolveCwd(flags);
      const { action, handler, res } = runWorkspaceHooks({
        action: sub,
        cwd,
        host: flags.host || 'codex',
        pinNode: Boolean(flags['pin-node']),
      });
      if (action === 'install') {
        print(res, asJson, handler.installNotes(res));
      } else if (action === 'remove') {
        print(res, asJson, [res.removed ? `APS_WORKSPACE_HOOKS_REMOVED ${res.file}` : `APS_WORKSPACE_HOOKS_NOT_FOUND ${res.file}`]);
      } else {
        print(res, asJson, [
          res.installed
            ? `APS_WORKSPACE_HOOKS_INSTALLED host=${res.host} file=${res.file} events=${res.events.join(',')}`
            : `APS_WORKSPACE_HOOKS_NOT_INSTALLED host=${res.host} file=${res.file}`,
        ]);
      }
      return 0;
    }
    default:
      process.stdout.write(
        'Commands: host-info | run start|stop|status | board post|read | role-gate | snapshot [prune] | ownership-audit | register-session | unregister-session | workspace-hooks install|remove|uninstall|status\n'
      );
      return cmd ? 2 : 0;
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename);
if (isMain) {
  try {
    process.exitCode = main();
  } catch (err) {
    process.stderr.write(`${err instanceof Error ? err.message : String(err)}\n`);
    process.exitCode = err instanceof RuntimeCliError ? err.exitCode : 2;
  }
}
