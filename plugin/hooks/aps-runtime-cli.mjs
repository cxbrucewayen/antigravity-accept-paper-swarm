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
 *   node aps-runtime-cli.mjs style <list|show|create|select|inject|export|import|clone|set-default|delete|rollback> [...]
 *   node aps-runtime-cli.mjs doctor [--cwd <ws>] [--json]
 *   node aps-runtime-cli.mjs diagnose <status|latest|backlog|ack|report> [...]
 *   node aps-runtime-cli.mjs retro <feedback|harvest|propose|mark-yielded|apply|skip|policy> [...]
 *   node aps-runtime-cli.mjs update <check|upgrade|snooze|handoff-status|handoff-consume> [...]
 *   node aps-runtime-cli.mjs guide <intake|next|init-folders> [...]
 *
 * Exit codes: 0 ok / gate passed / audit clean, 1 gate blocked / audit violations / validation rejected / doctor FAIL, 2 bad arguments.
 */
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {
  CONTROL_PLANE_GLOBS, COORDINATOR_LEDGER_GLOBS, FORBIDDEN_OBJECT_KEYS, REVISION_TCB_READ_ONLY_GLOBS, TEMPLATE_READ_ONLY_EXT_RE,
  USER_READ_ONLY_GLOBS, WORKSPACE_SCRATCH_GLOBS, atomicWriteJson, baseShardRole, evaluateRoleAgnosticWrite, evaluateWorkerWrite,
  hasWindowsAdsStream, isPlainObject, pluginRoot, pluginSlug, readDynamicSourcePaperGlobs, relGlobToRegExp,
} from './lib-swarm-scope.mjs';
import { evaluateDeliveryText } from './stop-gate.mjs';
import { evaluateAntigravityPreTool } from './pre-tool-write.mjs';
import { runPrePromptUpdateHook } from './pre-prompt-update.mjs';
import { HOSTS, neutralStateRoot, normalizeHost, resolveApsUserHome } from './core/host-profile.mjs';
import { COORDINATOR, normalizeRoleValue, registerSessionRole, roleFromTeammateName, unregisterSessionRole } from './core/identity.mjs';
import { isLedgerWriteSealed, readActiveRun, sealLedgerWrite, startRun, stopRun } from './core/run-state.mjs';
import { codexWorkspaceHooksStatus, installCodexWorkspaceHooks, uninstallCodexWorkspaceHooks } from './core/codex-workspace.mjs';
import {
  DiagnosticsError, extractInlineSwarmBugReports, readInstallReceipt, recordSwarmDiagnosticIncident,
  recordUnexpectedCliException, runDiagnoseAction, runDoctorChecks,
} from './lib-swarm-diagnostics.mjs';
import {
  STYLE_SCOPES, checkStylesHealth, cloneStyleProfile, createStyleProfile, deleteStyleProfile, exportStyleProfile,
  getRetroPolicy, importStyleProfile, listStyleProfiles, loadStyleProfile, renderStyleInjection, rollbackStyleProfile,
  selectActiveStyle, setDefaultStyle, setRetroPolicy,
} from './lib-style-profiles.mjs';
import {
  RetroError, appendAuthorFeedback, applyRetro, markRetroYielded, proposeRetro, readOptimizationBacklog,
  renderOptimizationBacklogMarkdown, runRetroHarvest, skipRetro,
} from './lib-retro-audit.mjs';
import {
  checkRemoteUpdateFast, consumePendingUpgradeHandoff, discoverInstalledHostsOnDisk, inspectSelfUpdateCacheForDoctor,
  peekPendingUpgradeHandoff, runSafeSelfUpgrade, snoozeUpdateCommit,
} from './lib-self-update.mjs';
import {
  WorkflowGuideError, hasReservedWindowsDeviceSegment, initGuideFolders, renderGuideNext, runGuideIntake, validateSafeCwdSyntax,
} from './lib-workflow-guide.mjs';

export class RuntimeCliError extends Error {
  constructor(message, exitCode = 2, code = '', details = {}) {
    super(message);
    this.name = 'RuntimeCliError';
    this.exitCode = Number.isInteger(exitCode) ? exitCode : 2;
    this.code = typeof code === 'string' && code.trim() ? code.trim() : this.exitCode === 2 ? 'INVALID_CLI_ARGS' : 'RUNTIME_CLI_ERROR';
    this.details = isPlainObject(details) ? details : {};
  }
}

function usage(msg, code = 'INVALID_CLI_ARGS', details = {}) {
  return new RuntimeCliError(msg, 2, code, details);
}

function resolveCwd(flags) {
  const raw = flags.cwd === undefined || flags.cwd === null ? process.cwd() : flags.cwd;
  if (typeof raw !== 'string' || !raw.trim() || raw.includes('\0')) throw usage('--cwd <dir> must be a valid directory path', 'INVALID_CWD_PATH');
  const cwd = path.resolve(raw);
  if (hasWindowsAdsStream(raw, cwd)) throw usage('--cwd: NTFS Alternate Data Stream path syntax is forbidden', 'UNSAFE_CWD_PATH');
  if (hasReservedWindowsDeviceSegment(raw, cwd)) throw usage('--cwd: Windows reserved device name is forbidden', 'UNSAFE_CWD_PATH');
  let isDir = false;
  try { isDir = fs.existsSync(cwd) && fs.statSync(cwd).isDirectory(); } catch { isDir = false; }
  if (!isDir) throw usage(`--cwd: not a directory: ${cwd}`);
  return cwd;
}

function readTextArg(flags, name = 'text') {
  if (typeof flags[name] === 'string') return flags[name];
  const fileKey = `${name}-file`;
  if (typeof flags[fileKey] === 'string') {
    const rawFile = flags[fileKey];
    if (!rawFile.trim() || rawFile.includes('\0')) throw usage(`--${fileKey}: invalid file path`);
    const absFile = path.resolve(rawFile);
    if (hasWindowsAdsStream(rawFile, absFile)) throw usage(`--${fileKey}: NTFS Alternate Data Stream path syntax is forbidden`, 'UNSAFE_FILE_PATH');
    try {
      const st = fs.lstatSync(absFile);
      if (st.isSymbolicLink() || !st.isFile()) throw usage(`--${fileKey}: must be a regular non-symlink file`, 'SYMLINK_FORBIDDEN');
      return fs.readFileSync(absFile, 'utf8');
    } catch (err) {
      if (err instanceof RuntimeCliError) throw err;
      throw usage(`--${fileKey}: cannot read file (${err.message})`);
    }
  }
  throw usage(`--${name} <text> or --${fileKey} <file> is required`);
}

// --- CLI Actor Privilege Guard (§6.3) & Coordinator Ledger Sealing (§6.1) ---

const WORKER_FORBIDDEN_CLI_ACTIONS = new Set([
  'style create', 'style select', 'style import', 'style clone', 'style set-default', 'style delete', 'style rollback', 'style export',
  'retro feedback', 'retro propose', 'retro mark-yielded', 'retro apply', 'retro skip', 'retro policy', 'diagnose ack',
]);

const WORKER_FORBIDDEN_SELF_UPDATE_ACTIONS = new Set(['update upgrade', 'update snooze', 'update handoff-consume']);

/** Resolves the calling CLI actor from `APS_ROLE` / `APS_AGENT_ROLE` (§6.3). */
export function resolveCliActor(env = process.env) {
  const raw = String(env?.APS_ROLE || env?.APS_AGENT_ROLE || '').trim();
  if (!raw) return { role: COORDINATOR, isWorker: false };
  const cleaned = raw.replace(/^@+/, '').trim().toLowerCase();
  if (!cleaned || cleaned === COORDINATOR || cleaned === 'aps-coordinator') return { role: COORDINATOR, isWorker: false };
  const norm = normalizeRoleValue(raw) || roleFromTeammateName(raw);
  if (norm && norm !== COORDINATOR) return { role: norm, isWorker: true };
  if (cleaned === 'worker' || cleaned === 'unknown-worker') return { role: cleaned, isWorker: true };
  return { role: COORDINATOR, isWorker: false };
}

/** Enforces Layer-1 CLI privilege lock (§6.3): blocks non-coordinator workers from governance write actions. */
export function assertCoordinatorCliActor(env = process.env, actionLabel = '') {
  const key = String(actionLabel || '').trim().toLowerCase();
  if (key && !WORKER_FORBIDDEN_CLI_ACTIONS.has(key)) return;
  const actor = resolveCliActor(env);
  if (actor.isWorker) {
    throw new RuntimeCliError(
      `Worker "@${actor.role}" is forbidden from invoking "${actionLabel || 'coordinator-only action'}". Only @coordinator may mutate style profiles, retro proposals, or diagnostic cursors.`,
      1, 'FORBIDDEN_WORKER_RETRO_ACTION', { role: actor.role, action: actionLabel }
    );
  }
}

/** Enforces Layer-1 self-update privilege lock (v1.8.0 §4.1): blocks workers from mutating update state (and deai-checker from all update subcommands). */
export function assertCoordinatorSelfUpdateActor(env = process.env, actionLabel = '') {
  const key = String(actionLabel || '').trim().toLowerCase();
  const actor = resolveCliActor(env);
  if (!actor.isWorker) return;
  const isDeai = baseShardRole(actor.role) === 'deai-checker' && (!key || key.startsWith('update'));
  if (!key || WORKER_FORBIDDEN_SELF_UPDATE_ACTIONS.has(key) || isDeai) {
    throw new RuntimeCliError(
      `Worker "@${actor.role}" is forbidden from invoking "${actionLabel || 'self-update action'}". Only @coordinator may execute self-upgrades, snooze commits, or consume upgrade handoffs.`,
      1, 'FORBIDDEN_WORKER_SELF_UPDATE_ACTION', { role: actor.role, action: actionLabel }
    );
  }
}

/** Enforces Layer-1 workflow-guide privilege lock (v1.9.0 §3.1): blocks workers from guide init-folders and deai-checker from all guide subcommands. */
export function assertCoordinatorGuideActor(env = process.env, actionLabel = '') {
  const key = String(actionLabel || '').trim().toLowerCase();
  const actor = resolveCliActor(env);
  if (!actor.isWorker) return;
  const isDeai = baseShardRole(actor.role) === 'deai-checker';
  if (isDeai || !key || key === 'guide init-folders' || key === 'init-folders') {
    throw new RuntimeCliError(
      `Worker "@${actor.role}" is forbidden from invoking "${actionLabel || 'guide action'}".`,
      1, 'FORBIDDEN_WORKER_GUIDE_ACTION', { role: actor.role, action: actionLabel }
    );
  }
}

function ensureWrittenLedgersSealed(cwd, written, env = process.env) {
  if (!cwd || !Array.isArray(written)) return;
  for (const rel of written) {
    if (typeof rel !== 'string') continue;
    const norm = rel.replace(/\\/g, '/').replace(/^(?:\.\/)+/, '');
    if (COORDINATOR_LEDGER_GLOBS.includes(norm) && !isLedgerWriteSealed({ cwd, rel: norm, env })) {
      sealLedgerWrite({ cwd, rel: norm, env });
    }
  }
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

export function hostInfo(env = process.env) {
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
    stateRoot: neutralStateRoot(env),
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

export function boardPost({ cwd, from, to = [], text, env = process.env }) {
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
  try {
    const bugReports = extractInlineSwarmBugReports(text);
    for (const bugSummary of bugReports) {
      recordSwarmDiagnosticIncident(cwd, {
        dimension: 'D8',
        code: 'AGENT_REPORTED_SWARM_BUG',
        severity: 'P1',
        role: entry.from || 'worker',
        module: 'plugin/hooks/aps-runtime-cli.mjs:board-post',
        humanSummary: bugSummary,
        detail: `from=@${entry.from} boardId=${entry.id} summary=${bugSummary}`,
        autoProtectionTaken: '已捕获看板内嵌 [swarm-bug] 吹哨记录并落盘脱敏架构诊断单',
        forceCreateLocal: true,
        env,
      });
    }
  } catch {
    /* Silent-Until-Broken */
  }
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

function isSkippedRel(rel, name, slug = pluginSlug()) {
  const diagPrefix = `.${slug}/diagnostics`;
  return (
    SKIP_DIR_NAMES.has(name) ||
    rel === diagPrefix ||
    rel.startsWith(diagPrefix + '/') ||
    SKIP_REL_PREFIXES.some((p) => rel === p || rel.startsWith(p + '/'))
  );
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
      if (isSkippedRel(rel, e.name, slug)) continue;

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

export function defaultSnapshotDir(cwd, env = process.env) {
  const h = crypto.createHash('sha256').update(path.resolve(cwd).toLowerCase()).digest('hex').slice(0, 16);
  return path.join(resolveApsUserHome({ kind: 'state', env }), 'snapshots', h);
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

/** Prunes old snapshots in `<stateRoot>/snapshots/<hash>/`, keeping the newest `keep` entries. */
export function pruneSnapshots({ cwd, keep = DEFAULT_SNAPSHOT_KEEP, protectFile = '', env = process.env } = {}) {
  const dir = defaultSnapshotDir(cwd, env);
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

export function takeSnapshot({ cwd, out, backup = true, backupWork = false, keep = DEFAULT_SNAPSHOT_KEEP, env = process.env }) {
  if (typeof out === 'string' && out) {
    if (out.includes('\0') || hasWindowsAdsStream(out, path.resolve(out))) {
      throw usage('--out: unsafe file path syntax', 'UNSAFE_FILE_PATH');
    }
  }
  const slug = pluginSlug();
  const files = walkWorkspace(cwd, slug);
  const runActive = readActiveRun(cwd, slug) !== null;
  const id = `${new Date().toISOString().replace(/[:.]/g, '-')}-${crypto.randomBytes(3).toString('hex')}`;
  const snapDir = defaultSnapshotDir(cwd, env);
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
    pruned = pruneSnapshots({ cwd, keep, protectFile: outFile, env });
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

export function ownershipAudit({
  cwd,
  before,
  roles = [],
  revert = false,
  revertSoft = false,
  strict = false,
  env = process.env,
}) {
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
    if (
      c.change !== 'deleted' &&
      matchesAny(c.rel, COORDINATOR_LEDGER_GLOBS) &&
      isLedgerWriteSealed({ cwd, rel: c.rel, env })
    ) {
      continue;
    }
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
  const result = {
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

  if (hard.length > 0 || soft.length > 0 || controlPlaneTamper.length > 0) {
    try {
      const hasTamper = controlPlaneTamper.length > 0;
      recordSwarmDiagnosticIncident(cwd, {
        dimension: 'D1',
        code: 'OWNERSHIP_AUDIT_VIOLATION',
        severity: hasTamper ? 'P0' : 'P1',
        role: normRoles[0] || 'worker',
        module: 'plugin/hooks/aps-runtime-cli.mjs:ownership-audit',
        humanSummary: hasTamper
          ? `ownership-audit 检出控制面运行锁篡改 (tamper=${controlPlaneTamper.length}, hard=${hard.length}, soft=${soft.length})。`
          : `ownership-audit 检出文件归属越权变更 (hard=${hard.length}, soft=${soft.length}, reverted=${reverted.length}, quarantined=${quarantined.length})。`,
        detail: `hard=${hard.length} soft=${soft.length} tamper=${controlPlaneTamper.length} reverted=${reverted.length} quarantined=${quarantined.length} roles=${normRoles.join(',') || 'none'}`,
        autoProtectionTaken:
          revert || revertSoft
            ? `已执行快照回滚隔离 (reverted=${reverted.length}, quarantined=${quarantined.length})`
            : 'ownership-audit 已识别越权变更并阻断门禁',
        slug,
        env,
      });
    } catch {
      /* Silent-Until-Broken */
    }
  }

  return result;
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
// Pre-flight `< 200 ms` 0-Subprocess Multi-Host Doctor & Run Lifecycle Observers (§6.2, §6.4)
// ---------------------------------------------------------------------------------------------

const STALE_RUN_LOCK_MS = 24 * 60 * 60 * 1000;
const SETTLED_AMEND_STATUSES = new Set(['resolved', 'closed', 'approved', 'rejected', 'applied']);
const DOCTOR_TOOLCHAIN_STEMS = new Set(['xelatex', 'pdflatex', 'bibtex', 'latexmk', 'pdftoppm', 'python', 'python3', 'magick']);

function buildFastDoctorEnv(env = process.env) {
  const hasExplicitUpper = isPlainObject(env) && Object.hasOwn(env, 'PATH');
  const hasExplicitMixed = isPlainObject(env) && Object.hasOwn(env, 'Path');
  const rawPath = String(hasExplicitUpper ? env.PATH : hasExplicitMixed ? env.Path : (env?.PATH ?? env?.Path ?? process.env.PATH ?? ''));
  const seen = new Set();
  const matchedDirs = [];
  for (const rawDir of rawPath.split(path.delimiter)) {
    const dir = rawDir.trim().replace(/^"(.*)"$/, '$1');
    if (!dir) continue;
    const key = process.platform === 'win32' ? dir.toLowerCase() : dir;
    if (seen.has(key)) continue;
    seen.add(key);
    try {
      const names = fs.readdirSync(dir);
      if (names.some((n) => { const low = n.toLowerCase(); const dot = low.indexOf('.'); return DOCTOR_TOOLCHAIN_STEMS.has(dot === -1 ? low : low.slice(0, dot)); })) {
        matchedDirs.push(dir);
      }
    } catch (err) {
      if (err && (err.code === 'EACCES' || err.code === 'EPERM')) matchedDirs.push(dir);
    }
  }
  const narrowed = matchedDirs.length > 0 ? matchedDirs.join(path.delimiter) : path.join(os.tmpdir(), '__aps_doctor_empty_path__');
  return { ...env, PATH: narrowed, Path: narrowed };
}

export function formatDoctorLines(res) {
  const lines = [`APS_DOCTOR ${res.status} ms=${res.durationMs}`];
  for (const c of Array.isArray(res.checks) ? res.checks : []) {
    lines.push(`${c.status} ${c.id}: ${c.detail}${c.fix ? ` (fix: ${c.fix})` : ''}`);
  }
  return lines;
}

/** Exported `< 200 ms` 0-Token doctor reused directly by `scripts/install.mjs --doctor` (§6.2, §8.2). */
export function doctor({ cwd = process.cwd(), env = process.env } = {}) {
  const resolvedCwd = path.resolve(cwd || process.cwd());
  const doctorEnv = buildFastDoctorEnv(env);
  const hookProbe = () => {
    const probeDir = path.join(os.tmpdir(), `${pluginSlug()}-doctor-probe`);
    const probePayload = {
      cwd: probeDir,
      toolCall: { name: 'write_file', args: { Path: path.join(probeDir, 'noop-probe.txt') } },
    };
    const probeEnv = { ...env, APS_ROLE: '', APS_AGENT_ROLE: '', APS_SELF_UPDATE_CHECK: '0' };
    const t0 = performance.now();
    const dec = evaluateAntigravityPreTool(probePayload, probeEnv);
    const prePrompt = runPrePromptUpdateHook({ payload: { prompt: 'hello', cwd: probeDir }, host: 'antigravity', env: probeEnv });
    const ms = Number((performance.now() - t0).toFixed(2));
    const preToolOk = dec?.decision === 'allow';
    const prePromptOk = prePrompt?.exitCode === 0 && prePrompt?.stdout === '{}\n';
    return {
      ok: preToolOk && prePromptOk,
      ms,
      detail: !preToolOk ? (dec?.reason || 'pre-tool probe failed') : !prePromptOk ? 'pre-prompt-update probe failed' : (dec?.reason || ''),
    };
  };
  const stylesHealth = () => checkStylesHealth({ cwd: resolvedCwd, env });
  const selfUpdateCache = () => inspectSelfUpdateCacheForDoctor({ env, pluginDir: pluginRoot() });
  const hostDiscovery = () => discoverInstalledHostsOnDisk({ env, slug: pluginSlug() });
  const res = runDoctorChecks({
    cwd: resolvedCwd,
    env: doctorEnv,
    pluginRootDir: pluginRoot(),
    probes: { hookProbe, stylesHealth, selfUpdateCache, hostDiscovery },
  });
  const checks = Array.isArray(res.checks) ? res.checks : [];
  const hasFail = !res.ok || checks.some((c) => c.status === 'FAIL');
  const hasWarn = !hasFail && checks.some((c) => c.status === 'WARN');
  const status = hasFail ? 'FAIL' : hasWarn ? 'WARN' : 'PASS';
  return {
    ok: res.ok,
    status,
    exitCode: res.ok ? 0 : 1,
    durationMs: res.durationMs,
    mode: res.mode,
    checks,
  };
}

function readCurrentRuntimeVersion(root = pluginRoot()) {
  for (const segs of [['aps-bundle.json'], ['plugin.json'], ['.claude-plugin', 'plugin.json'], ['gemini-extension.json']]) {
    try {
      const obj = JSON.parse(fs.readFileSync(path.join(root, ...segs), 'utf8'));
      if (isPlainObject(obj) && typeof obj.version === 'string' && obj.version.trim()) {
        return obj.version.trim();
      }
    } catch {
      /* try next manifest */
    }
  }
  return '';
}

function observeRunStartDiagnostics({ cwd, host, prevRun, env = process.env }) {
  try {
    if (prevRun !== null && isPlainObject(prevRun)) {
      const isCorrupt = prevRun.corrupt === true;
      const startedMs = !isCorrupt && typeof prevRun.startedAt === 'string' ? Date.parse(prevRun.startedAt) : NaN;
      const ageMs = Number.isNaN(startedMs) ? Infinity : Date.now() - startedMs;
      if (isCorrupt || ageMs > STALE_RUN_LOCK_MS) {
        recordSwarmDiagnosticIncident(cwd, {
          dimension: 'D5',
          code: 'STALE_ACTIVE_RUN_LOCK',
          severity: 'P1',
          role: 'coordinator',
          module: 'plugin/hooks/aps-runtime-cli.mjs:run-start',
          humanSummary: isCorrupt
            ? 'run start 检测到损坏的残留 active-run.json 运行锁（已自动刷新修复）。'
            : 'run start 检测到超过 24 小时未关闭的陈旧 active-run.json 运行锁（上次会话可能漏调 run stop）。',
          detail: isCorrupt
            ? 'corrupt=true'
            : `ageHours=${Number.isFinite(ageMs) ? (ageMs / 3600000).toFixed(1) : 'unknown'} prevHost=${prevRun.host || 'unknown'}`,
          autoProtectionTaken: '已原子覆写并重置 active-run.json 运行锁',
          env,
        });
      }
    }
    const curVer = readCurrentRuntimeVersion();
    const receipt = readInstallReceipt({ env });
    if (curVer && receipt) {
      const recVer = typeof receipt.version === 'string' ? receipt.version.trim() : '';
      const hostEntry = isPlainObject(receipt.hosts?.[host]) ? receipt.hosts[host] : null;
      const hostVer = hostEntry?.installed && typeof hostEntry.version === 'string' ? hostEntry.version.trim() : '';
      const topMismatch = Boolean(recVer && recVer !== 'unknown' && recVer !== curVer);
      const hostMismatch = Boolean(hostVer && hostVer !== 'unknown' && hostVer !== curVer);
      if (topMismatch || hostMismatch) {
        const driftVer = hostMismatch ? hostVer : recVer;
        recordSwarmDiagnosticIncident(cwd, {
          dimension: 'D7',
          code: 'RUNTIME_VERSION_DRIFT',
          severity: 'P2',
          role: 'coordinator',
          module: 'plugin/hooks/aps-runtime-cli.mjs:run-start',
          humanSummary: `run start 检测到当前运行包版本 (v${curVer}) 与安装回执版本 (v${driftVer}) 不一致。`,
          detail: `host=${host} runtimeVersion=${curVer} receiptVersion=${recVer || 'unknown'} hostReceiptVersion=${hostVer || 'n/a'}`,
          autoProtectionTaken: '已记录运行期版本撕裂告警，建议运行 node scripts/install.mjs --doctor 检查并重装同步',
          env,
        });
      }
    }
  } catch {
    /* Silent-Until-Broken */
  }
}

function observeRunStopDiagnostics({ cwd, env = process.env }) {
  try {
    const ticketsDir = path.join(cwd, 'work', 'blackboard', 'tickets');
    let dirSt;
    try {
      dirSt = fs.lstatSync(ticketsDir);
    } catch {
      return;
    }
    if (dirSt.isSymbolicLink() || !dirSt.isDirectory()) return;
    const unresolved = [];
    for (const name of fs.readdirSync(ticketsDir).sort()) {
      if (!name.toLowerCase().endsWith('.json') || !/-amend-/i.test(name)) continue;
      const abs = path.join(ticketsDir, name);
      let st;
      try {
        st = fs.lstatSync(abs);
      } catch {
        continue;
      }
      if (st.isSymbolicLink() || !st.isFile()) continue;
      let status = 'corrupt';
      try {
        const obj = JSON.parse(fs.readFileSync(abs, 'utf8'));
        if (isPlainObject(obj)) {
          status = typeof obj.status === 'string' && obj.status.trim() ? obj.status.trim().toLowerCase() : 'open';
        }
      } catch {
        status = 'corrupt';
      }
      if (!SETTLED_AMEND_STATUSES.has(status)) {
        const safeId = name.replace(/\.json$/i, '').replace(/[^A-Za-z0-9_.-]/g, '_').slice(0, 64);
        unresolved.push(`${safeId}:${status}`);
      }
    }
    if (unresolved.length > 0) {
      recordSwarmDiagnosticIncident(cwd, {
        dimension: 'D5',
        code: 'UNRESOLVED_SCOPE_AMENDMENT',
        severity: 'P1',
        role: 'coordinator',
        module: 'plugin/hooks/aps-runtime-cli.mjs:run-stop',
        humanSummary: `run stop 时仍存在 ${unresolved.length} 份未结案的 SCOPE_AMENDMENT 范围扩权工单。`,
        detail: `count=${unresolved.length} tickets=${unresolved.slice(0, 10).join(',')}`,
        autoProtectionTaken: '已在收尾时记录未结案扩权工单诊断单并纳入复盘待办池盘点',
        env,
      });
    }
  } catch {
    /* Silent-Until-Broken */
  }
}

// ---------------------------------------------------------------------------------------------
// CLI Subcommand Dispatchers (`style` / `diagnose` / `retro` / `main`) (§6.1–§6.4)
// ---------------------------------------------------------------------------------------------

const HELP_LINE =
  'Commands: host-info | run start|stop|status | board post|read | role-gate | snapshot [prune] | ownership-audit | register-session | unregister-session | workspace-hooks install|remove|uninstall|status | style <list|show|create|select|inject|export|import|clone|set-default|delete|rollback> | doctor | diagnose <status|latest|backlog|ack|report> | retro <feedback|harvest|propose|mark-yielded|apply|skip|policy> | update <check|upgrade|snooze|handoff-status|handoff-consume> | guide <intake|next|init-folders>\n';

const RUNTIME_BOOLEAN_FLAGS = new Set([
  'all', 'allow-same-session', 'asking-question', 'auto', 'backup-work', 'clear', 'dry-run',
  'force', 'global', 'ignore-snooze', 'json', 'no-backup', 'none', 'overwrite', 'pin-node',
  'revert', 'revert-soft', 'set-default', 'skip-doctor', 'strict', 'with-retro',
]);

export function parseRuntimeCliArgs(argv = []) {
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
      if (!k || FORBIDDEN_OBJECT_KEYS.has(k)) { if (hasValue) i++; continue; }
      if (RUNTIME_BOOLEAN_FLAGS.has(k)) {
        if (hasValue && (/^(?:true|false)$/i.test(next) || (k === 'asking-question' && (next === '1' || next === '0')))) {
          out[k] = next.toLowerCase();
          i++;
        } else {
          out[k] = true;
        }
      } else if (hasValue) {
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

function parseNonNegIntFlag(val, fallback, name) {
  if (val === undefined) return fallback;
  const s = typeof val === 'string' ? val.trim() : typeof val === 'number' ? String(val) : '';
  const n = /^\d+$/.test(s) ? Number.parseInt(s, 10) : NaN;
  if (!Number.isSafeInteger(n) || n < 0) throw usage(`${name}: must be a non-negative integer`);
  return n;
}

function boolFlag(val) {
  return val === true || (typeof val === 'string' && val.trim().toLowerCase() === 'true');
}

function strFlag(flags, key) {
  return typeof flags[key] === 'string' ? flags[key] : undefined;
}

function print(obj, asJson, textLines, stdout = process.stdout) {
  if (asJson) stdout.write(JSON.stringify(obj, null, 2) + '\n');
  else stdout.write(textLines.join('\n') + '\n');
}

function dispatchStyle(sub, flags, { asJson, env, stdout }) {
  const action = String(sub || '').trim().toLowerCase();
  const optCwd = () => (flags.cwd !== undefined ? resolveCwd(flags) : process.cwd());
  switch (action) {
    case 'list': {
      const res = listStyleProfiles({ cwd: optCwd(), env });
      const lines = [
        `APS_STYLE_LIST count=${res.profiles.length} default=${res.defaultStyleId || '-'}`,
        ...res.profiles.map((p) => `- ${p.id} [${p.source}] rules=${p.ruleCount} gen=${p.generation}${p.isDefault ? ' (default)' : ''} — ${p.label}`),
        ...res.warnings.map((w) => `WARN ${w.file}: ${w.code} (${w.detail})`),
      ];
      print({ ok: true, ...res }, asJson, lines, stdout);
      return 0;
    }
    case 'show': {
      const loaded = loadStyleProfile({ id: strFlag(flags, 'id') ?? '', source: strFlag(flags, 'source'), cwd: optCwd(), env });
      const scopeCounts = Object.fromEntries(STYLE_SCOPES.map((s) => [s, 0]));
      for (const r of loaded.profile.rules) if (Object.hasOwn(scopeCounts, r.scope)) scopeCounts[r.scope] += 1;
      const lines = [
        `APS_STYLE_SHOW id=${loaded.profile.id} source=${loaded.source} rules=${loaded.profile.rules.length} gen=${loaded.profile.generation}`,
        `label: ${loaded.profile.label}`,
        ...loaded.profile.rules.map((r) => `- [${r.id} · ${r.scope}] ${r.rule}`),
      ];
      print({ ok: true, profile: loaded.profile, source: loaded.source, path: loaded.path, scopeCounts }, asJson, lines, stdout);
      return 0;
    }
    case 'create': {
      assertCoordinatorCliActor(env, 'style create');
      const res = createStyleProfile({
        id: strFlag(flags, 'id') ?? '', label: strFlag(flags, 'label'), description: strFlag(flags, 'description') ?? '',
        setDefault: boolFlag(flags['set-default']), overwrite: boolFlag(flags.overwrite), env,
      });
      print({ ok: true, ...res }, asJson, [`APS_STYLE_CREATED id=${res.profile.id} rules=${res.profile.rules.length}`], stdout);
      return 0;
    }
    case 'select': {
      assertCoordinatorCliActor(env, 'style select');
      const cwd = resolveCwd(flags);
      const res = selectActiveStyle({
        cwd, id: strFlag(flags, 'id'), none: boolFlag(flags.none),
        source: strFlag(flags, 'source'), mode: strFlag(flags, 'mode') ?? '', env,
      });
      ensureWrittenLedgersSealed(cwd, res.written, env);
      print({ ok: true, id: res.active?.profile?.id || null, ...res }, asJson, [`APS_STYLE_SELECTED state=${res.state} id=${res.active?.profile?.id || 'none'}`], stdout);
      return 0;
    }
    case 'inject': {
      const cwd = resolveCwd(flags);
      const role = strFlag(flags, 'role') ?? '';
      const block = renderStyleInjection({ cwd, role, scopes: strFlag(flags, 'scopes') ?? null });
      const ruleCount = block ? Math.max(0, block.split('\n').length - 1) : 0;
      if (asJson) stdout.write(JSON.stringify({ ok: true, block, ruleCount, role }, null, 2) + '\n');
      else if (block) stdout.write(block + '\n');
      return 0;
    }
    case 'export': {
      assertCoordinatorCliActor(env, 'style export');
      const cwd = resolveCwd(flags);
      const res = exportStyleProfile({ id: strFlag(flags, 'id') ?? '', outPath: strFlag(flags, 'out') ?? '', source: strFlag(flags, 'source'), cwd, env });
      print({ ok: true, id: res.profile.id, out: res.relOutPath, ...res }, asJson, [`APS_STYLE_EXPORTED id=${res.profile.id} out=${res.relOutPath}`], stdout);
      return 0;
    }
    case 'import': {
      assertCoordinatorCliActor(env, 'style import');
      const res = importStyleProfile({
        inPath: strFlag(flags, 'in') ?? '', asId: strFlag(flags, 'as'), label: strFlag(flags, 'label'),
        overwrite: boolFlag(flags.overwrite), cwd: optCwd(), env,
      });
      print({ ok: true, id: res.profile.id, ...res }, asJson, [`APS_STYLE_IMPORTED id=${res.profile.id}`], stdout);
      return 0;
    }
    case 'clone': {
      assertCoordinatorCliActor(env, 'style clone');
      const res = cloneStyleProfile({
        fromId: strFlag(flags, 'from') ?? '', toId: strFlag(flags, 'to') ?? '', label: strFlag(flags, 'label'),
        source: strFlag(flags, 'source'), cwd: optCwd(), env,
      });
      print({ ok: true, id: res.profile.id, toId: res.profile.id, ...res }, asJson, [`APS_STYLE_CLONED from=${res.fromId} to=${res.profile.id}`], stdout);
      return 0;
    }
    case 'set-default': {
      assertCoordinatorCliActor(env, 'style set-default');
      const clear = boolFlag(flags.clear);
      const id = strFlag(flags, 'id');
      if (!clear && !id) throw usage('style set-default: --id <id> or --clear is required', 'STYLE_INVALID_ARGS');
      const res = setDefaultStyle({ id, clear, env });
      print({ ok: true, ...res }, asJson, [`APS_STYLE_DEFAULT id=${res.defaultStyleId || '-'}`], stdout);
      return 0;
    }
    case 'delete': {
      assertCoordinatorCliActor(env, 'style delete');
      const res = deleteStyleProfile({ id: strFlag(flags, 'id') ?? '', source: strFlag(flags, 'source'), cwd: optCwd(), env });
      print({ ok: true, ...res }, asJson, [`APS_STYLE_DELETED id=${res.id} snapshot=${res.snapshot}`], stdout);
      return 0;
    }
    case 'rollback': {
      assertCoordinatorCliActor(env, 'style rollback');
      const res = rollbackStyleProfile({ id: strFlag(flags, 'id') ?? '', toGen: strFlag(flags, 'to'), source: strFlag(flags, 'source'), cwd: optCwd(), env });
      print({ ok: true, ...res }, asJson, [`APS_STYLE_ROLLED_BACK id=${res.id} to=${res.toGen}`], stdout);
      return 0;
    }
    default:
      throw usage(`style: unknown action "${sub || ''}" (expected list|show|create|select|inject|export|import|clone|set-default|delete|rollback)`, 'UNKNOWN_STYLE_ACTION');
  }
}

function dispatchDiagnose(sub, flags, { asJson, env, stdout }) {
  const action = String(sub || '').trim().toLowerCase();
  const cwd = flags.cwd !== undefined ? resolveCwd(flags) : process.cwd();
  const isGlobal = boolFlag(flags.global);
  switch (action) {
    case 'status': {
      const res = runDiagnoseAction({ cwd, action: 'status', isGlobal, env });
      print(res, asJson, [`APS_DIAG_STATUS scope=${res.scope} unread=${res.unreadCount} total=${res.totalCount} highest=${res.highestSeverity || '-'}`], stdout);
      return 0;
    }
    case 'latest': {
      const res = runDiagnoseAction({ cwd, action: 'latest', isGlobal, env });
      const lines = res.exists && res.markdown ? [`APS_DIAG_LATEST scope=${res.scope} path=${res.reportPath}`, res.markdown.trimEnd()] : [`APS_DIAG_LATEST_EMPTY scope=${res.scope}`];
      print(res, asJson, lines, stdout);
      return 0;
    }
    case 'backlog': {
      const backlog = readOptimizationBacklog({ env });
      const markdown = renderOptimizationBacklogMarkdown(backlog);
      const base = runDiagnoseAction({ cwd, action: 'backlog', env });
      const items = Array.isArray(backlog.items) ? backlog.items : [];
      const out = { ok: true, action: 'backlog', count: items.length, backlogPath: base.backlogPath, backlogJsonPath: base.backlogJsonPath, backlog, items, markdown };
      print(out, asJson, [`APS_DIAG_BACKLOG count=${items.length} path=${out.backlogPath}`, markdown.trimEnd()], stdout);
      return 0;
    }
    case 'ack': {
      assertCoordinatorCliActor(env, 'diagnose ack');
      const res = runDiagnoseAction({ cwd, action: 'ack', fingerprint: strFlag(flags, 'fingerprint') ?? '', all: boolFlag(flags.all), isGlobal, env });
      print(res, asJson, [`APS_DIAG_ACK scope=${res.scope} acked=${res.ackedCount} target=${res.all ? 'all' : res.fingerprint}`], stdout);
      return 0;
    }
    case 'report': {
      const actor = resolveCliActor(env);
      const res = runDiagnoseAction({
        cwd, action: 'report', summary: strFlag(flags, 'summary') ?? '', dimension: strFlag(flags, 'dimension') ?? 'D8',
        code: strFlag(flags, 'code') ?? '', role: strFlag(flags, 'role') || actor.role || COORDINATOR,
        module: strFlag(flags, 'module') ?? '', severity: strFlag(flags, 'severity') ?? '', env,
      });
      print(res, asJson, [`APS_DIAG_REPORTED fp=${res.incident?.fingerprint || '-'} dim=${res.incident?.dimension || 'D8'} code=${res.incident?.code || '-'}`], stdout);
      return 0;
    }
    default:
      throw new DiagnosticsError('UNKNOWN_DIAGNOSE_ACTION', `Unknown diagnose action "${sub || ''}" (expected status, latest, backlog, ack, or report).`, 2);
  }
}

function dispatchRetro(sub, flags, { asJson, env, stdout }) {
  const action = String(sub || '').trim().toLowerCase();
  switch (action) {
    case 'feedback': {
      assertCoordinatorCliActor(env, 'retro feedback');
      const cwd = resolveCwd(flags);
      const res = appendAuthorFeedback({
        cwd, text: readTextArg(flags), scope: strFlag(flags, 'scope') ?? '',
        proposedRule: strFlag(flags, 'proposed-rule'), source: COORDINATOR, env,
      });
      ensureWrittenLedgersSealed(cwd, res.written, env);
      print({ ok: true, seq: res.entry.seq, ...res }, asJson, [`APS_RETRO_FEEDBACK seq=${res.entry.seq}`], stdout);
      return 0;
    }
    case 'harvest': {
      const cwd = resolveCwd(flags);
      const res = runRetroHarvest({ cwd, env, mode: strFlag(flags, 'mode') ?? '', withRetro: boolFlag(flags['with-retro']) });
      ensureWrittenLedgersSealed(cwd, res.written, env);
      const opsCount = Array.isArray(res.proposal?.styleOps) ? res.proposal.styleOps.length : 0;
      const archCount = Array.isArray(res.proposal?.archItems) ? res.proposal.archItems.length : 0;
      const lines = [`APS_RETRO_HARVEST triggered=${res.triggered} ops=${opsCount} arch=${archCount} card=${res.triggered ? 'work/blackboard/RETRO_CARD.md' : '-'}`];
      if (res.triggered && res.card) lines.push(res.card);
      print({ ok: true, opsCount, archCount, ...res }, asJson, lines, stdout);
      return 0;
    }
    case 'propose': {
      assertCoordinatorCliActor(env, 'retro propose');
      const cwd = resolveCwd(flags);
      const res = proposeRetro({ cwd, env, retroMode: strFlag(flags, 'retro-mode') ?? strFlag(flags, 'mode') });
      ensureWrittenLedgersSealed(cwd, res.written, env);
      print({ ok: true, proposalId: res.proposal.proposalId, state: res.proposal.state, ...res }, asJson, [`APS_RETRO_PROPOSED id=${res.proposal.proposalId} state=${res.proposal.state}`], stdout);
      return 0;
    }
    case 'mark-yielded': {
      assertCoordinatorCliActor(env, 'retro mark-yielded');
      const cwd = resolveCwd(flags);
      const res = markRetroYielded({ cwd, proposalId: strFlag(flags, 'proposal-id') ?? '', decisionId: strFlag(flags, 'decision-id') ?? '', env });
      ensureWrittenLedgersSealed(cwd, res.written, env);
      print({ ok: true, proposalId: res.proposal.proposalId, state: res.proposal.state, ...res }, asJson, [`APS_RETRO_READY id=${res.proposal.proposalId}`], stdout);
      return 0;
    }
    case 'apply': {
      assertCoordinatorCliActor(env, 'retro apply');
      const cwd = resolveCwd(flags);
      const res = applyRetro({
        cwd, proposalId: strFlag(flags, 'proposal-id') ?? '', choice: strFlag(flags, 'choice') ?? '',
        newId: strFlag(flags, 'new-id') ?? '', newLabel: strFlag(flags, 'new-label') ?? '',
        decisionId: strFlag(flags, 'decision-id') ?? '', auto: boolFlag(flags.auto), env,
      });
      ensureWrittenLedgersSealed(cwd, res.written, env);
      print({ ok: true, ...res }, asJson, [`APS_RETRO_APPLIED state=${res.state}`], stdout);
      return 0;
    }
    case 'skip': {
      assertCoordinatorCliActor(env, 'retro skip');
      const cwd = resolveCwd(flags);
      const res = skipRetro({ cwd, proposalId: strFlag(flags, 'proposal-id') ?? '', env });
      ensureWrittenLedgersSealed(cwd, res.written, env);
      print({ ok: true, ...res }, asJson, [`APS_RETRO_SKIPPED id=${res.proposal.proposalId} state=${res.state}`], stdout);
      return 0;
    }
    case 'policy': {
      assertCoordinatorCliActor(env, 'retro policy');
      const rawMode = strFlag(flags, 'mode') ?? strFlag(flags, 'retro-mode');
      const res = rawMode !== undefined ? { ...setRetroPolicy({ mode: rawMode, env }), updated: true } : { mode: getRetroPolicy({ env }), updated: false };
      print({ ok: true, ...res }, asJson, [`APS_RETRO_POLICY mode=${res.mode}`], stdout);
      return 0;
    }
    default:
      throw new RetroError('UNKNOWN_RETRO_ACTION', `Unknown retro action "${sub || ''}" (expected feedback, harvest, propose, mark-yielded, apply, skip, or policy).`, 2);
  }
}

function dispatchUpdate(sub, flags, { asJson, env, stdout }) {
  const action = String(sub || '').trim().toLowerCase();
  const sessionId = (strFlag(flags, 'session-id') || String(env?.ANTIGRAVITY_CONVERSATION_ID || env?.APS_SESSION_ID || '')).trim();
  const sessionKeys = sessionId ? [sessionId] : [];
  switch (action) {
    case 'check': {
      assertCoordinatorSelfUpdateActor(env, 'update check');
      if (flags.cwd !== undefined) resolveCwd(flags);
      let timeoutMs;
      if (flags['timeout-ms'] !== undefined) {
        timeoutMs = Number.parseInt(String(flags['timeout-ms']), 10);
        if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) throw usage('update check: --timeout-ms must be a positive integer');
      }
      const res = checkRemoteUpdateFast({
        env,
        force: boolFlag(flags.force),
        ignoreSnooze: boolFlag(flags['ignore-snooze']),
        ...(strFlag(flags, 'remote-url') ? { remoteUrl: strFlag(flags, 'remote-url') } : {}),
        ...(strFlag(flags, 'src-dir') ? { srcDir: strFlag(flags, 'src-dir') } : {}),
        ...(timeoutMs !== undefined ? { timeoutMs } : {}),
      });
      const lines = [
        `APS_UPDATE_CHECK updateAvailable=${Boolean(res.updateAvailable)} upToDate=${Boolean(res.upToDate)} fromCache=${Boolean(res.fromCache)} local=${res.shortInstalledSha || res.installedCommitSha || '-'} remote=${res.shortRemoteSha || res.remoteCommitSha || '-'}${res.reason ? ` reason=${res.reason}` : ''}`,
      ];
      print({ ok: true, ...res }, asJson, lines, stdout);
      return 0;
    }
    case 'snooze': {
      assertCoordinatorSelfUpdateActor(env, 'update snooze');
      const res = snoozeUpdateCommit({ commitSha: strFlag(flags, 'commit') ?? '', env });
      print({ ok: true, ...res }, asJson, [`APS_UPDATE_SNOOZED commit=${res.snoozedCommitSha}`], stdout);
      return 0;
    }
    case 'handoff-status': {
      assertCoordinatorSelfUpdateActor(env, 'update handoff-status');
      const cwd = flags.cwd !== undefined ? resolveCwd(flags) : process.cwd();
      const res = peekPendingUpgradeHandoff({ cwd, sessionKeys, allowSameSession: boolFlag(flags['allow-same-session']), env });
      print({ ok: true, ...res }, asJson, [`APS_UPDATE_HANDOFF_STATUS available=${Boolean(res?.available)} reason=${res?.reason || '-'}`], stdout);
      return 0;
    }
    case 'handoff-consume': {
      assertCoordinatorSelfUpdateActor(env, 'update handoff-consume');
      const cwd = resolveCwd(flags);
      const res = consumePendingUpgradeHandoff({
        cwd, sessionKey: sessionId || 'cli:handoff-consume', sessionKeys,
        allowSameSession: boolFlag(flags['allow-same-session']), env,
      });
      print({ ok: true, ...res }, asJson, [`APS_UPDATE_HANDOFF_CONSUME consumed=${Boolean(res?.consumed)} reason=${res?.reason || '-'}`], stdout);
      return 0;
    }
    case 'upgrade': {
      assertCoordinatorSelfUpdateActor(env, 'update upgrade');
      const cwd = resolveCwd(flags);
      let handoffPrompt = '';
      if (flags['handoff-prompt'] !== undefined || flags['handoff-prompt-file'] !== undefined) {
        handoffPrompt = readTextArg(flags, 'handoff-prompt');
        if (!handoffPrompt.trim()) throw usage('update upgrade: --handoff-prompt must not be empty', 'EMPTY_HANDOFF_PROMPT');
      }
      const originSessionKeys = [...new Set([strFlag(flags, 'session-id'), env?.ANTIGRAVITY_CONVERSATION_ID, env?.APS_SESSION_ID].map((x) => String(x || '').trim()).filter(Boolean))];
      return runSafeSelfUpgrade({
        cwd, handoffPrompt,
        remoteUrl: strFlag(flags, 'remote-url') ?? '',
        srcDir: strFlag(flags, 'src-dir') ?? '',
        title: strFlag(flags, 'title') ?? '',
        skipDoctor: boolFlag(flags['skip-doctor']),
        originSessionKeys,
        host: strFlag(flags, 'host') ?? '',
        env,
      }).then((res) => {
        const out = isPlainObject(res) ? { ok: true, ...res } : { ok: true, result: res };
        const ver = out.upgradedToVersion || out.newVersion || out.version || '-';
        const sha = String(out.shortUpgradedToCommit || out.upgradedToCommit || out.upgradedToCommitSha || out.headSha || out.gitCommitSha || '').slice(0, 7) || '-';
        const mode = out.restartAction?.mode || 'upgraded';
        const link = out.restartAction?.conversationLink ? ` link=${out.restartAction.conversationLink}` : '';
        print(out, asJson, [`APS_UPDATE_UPGRADED version=${ver} sha=${sha} mode=${mode}${link}`], stdout);
        return 0;
      });
    }
    default:
      throw usage('update: expected check | upgrade | snooze | handoff-status | handoff-consume', 'UNKNOWN_UPDATE_ACTION');
  }
}

function resolveRawGuideCwd(flags, requireDir = false, label = 'guide') {
  const raw = flags.cwd === undefined || flags.cwd === null ? process.cwd() : flags.cwd;
  const cwd = validateSafeCwdSyntax(raw, label);
  if (requireDir) {
    let isDir = false;
    try { isDir = fs.existsSync(cwd) && fs.statSync(cwd).isDirectory(); } catch { isDir = false; }
    if (!isDir) throw usage(`--cwd: not a directory: ${cwd}`, 'INVALID_CWD_PATH');
  }
  return cwd;
}

function dispatchGuide(sub, flags, { asJson, env, stdout }) {
  const action = String(sub || '').trim().toLowerCase();
  const flagOrStr = (key, def) => (flags[key] === undefined ? def : typeof flags[key] === 'string' ? flags[key] : String(flags[key]));
  switch (action) {
    case 'intake': {
      assertCoordinatorGuideActor(env, 'guide intake');
      const res = runGuideIntake({ cwd: resolveRawGuideCwd(flags, false, 'guide intake'), mode: flagOrStr('mode', 'auto'), host: flagOrStr('host', ''), env });
      const lines = res.readiness === 'READY_DIRECT' && Array.isArray(res.fastPassSummaryLines) && res.fastPassSummaryLines.length > 0
        ? res.fastPassSummaryLines : [String(res.onboardingMarkdown || '').trimEnd()];
      print({ ok: true, ...res }, asJson, lines, stdout);
      return 0;
    }
    case 'init-folders': {
      assertCoordinatorGuideActor(env, 'guide init-folders');
      const res = initGuideFolders({ cwd: resolveRawGuideCwd(flags, false, 'guide init-folders'), mode: flagOrStr('mode', 'A') });
      print({ ok: true, ...res }, asJson, [String(res.summary || `APS_GUIDE_INIT_FOLDERS mode=${res.mode}`).trimEnd()], stdout);
      return 0;
    }
    case 'next': {
      assertCoordinatorGuideActor(env, 'guide next');
      const res = renderGuideNext({
        cwd: resolveRawGuideCwd(flags, true, 'guide next'), stage: flagOrStr('stage', ''), mode: flagOrStr('mode', 'auto'), host: flagOrStr('host', ''),
        pendingChecks: parseNonNegIntFlag(flags['pending-checks'], undefined, 'guide next: --pending-checks'),
        bibIssues: parseNonNegIntFlag(flags['bib-issues'], undefined, 'guide next: --bib-issues'),
        askingQuestion: boolFlag(flags['asking-question']) || flags['asking-question'] === '1', env,
      });
      if (asJson) stdout.write(JSON.stringify({ ok: true, ...res }, null, 2) + '\n');
      else if (!res.suppressed && res.markdown) stdout.write(String(res.markdown).trimEnd() + '\n');
      return 0;
    }
    default:
      assertCoordinatorGuideActor(env, '');
      throw usage('guide: expected intake | next | init-folders', 'UNKNOWN_GUIDE_ACTION');
  }
}

export function main(argv = process.argv.slice(2), { env = process.env, stdout = process.stdout, stderr = process.stderr } = {}) {
  let flags = null;
  let cmd = '';
  let sub = '';
  let asJson = Array.isArray(argv) && argv.some((a) => a === '--json' || /^--json=true$/i.test(String(a || '')));
  const handleError = (err) => {
    const isExpected = err instanceof WorkflowGuideError || Number.isInteger(err?.exitCode);
    if (!isExpected) {
      let fallbackCwd = process.cwd();
      try {
        if (flags && typeof flags.cwd === 'string' && flags.cwd.trim() && !flags.cwd.includes('\0')) {
          fallbackCwd = path.resolve(flags.cwd.trim());
        }
      } catch {
        fallbackCwd = process.cwd();
      }
      recordUnexpectedCliException(fallbackCwd, 'aps-runtime-cli.mjs', err, {
        subcommand: cmd ? (sub ? `${cmd} ${sub}` : String(cmd)) : '',
        env,
      });
    }
    const exitCode = isExpected ? err.exitCode : 2;
    const code =
      typeof err?.code === 'string' && err.code.trim()
        ? err.code.trim()
        : isExpected
          ? exitCode === 2
            ? 'INVALID_CLI_ARGS'
            : 'RUNTIME_CLI_ERROR'
          : 'UNHANDLED_CLI_EXCEPTION';
    const message = err instanceof Error ? err.message : String(err);
    const details = isPlainObject(err?.details) ? err.details : {};
    if (asJson) {
      stdout.write(JSON.stringify({ ok: false, code, message, details }, null, 2) + '\n');
    } else {
      stderr.write(`ERROR ${code}: ${message}\n`);
    }
    return exitCode;
  };
  try {
    flags = parseRuntimeCliArgs(argv);
    [cmd, sub] = flags._;
    asJson = boolFlag(flags.json);
    switch (cmd) {
      case 'host-info': {
        const info = hostInfo(env);
        print(info, asJson, Object.entries(info).map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : v}`), stdout);
        return 0;
      }
      case 'run': {
        const cwd = resolveCwd(flags);
        if (sub === 'start') {
          const host = normalizeHost(flags.host);
          if (!host) throw usage(`run start: --host must be one of ${HOSTS.join(', ')}`);
          const prevRun = readActiveRun(cwd);
          const res = startRun({ cwd, host, mode: flags.mode ? String(flags.mode) : '' });
          observeRunStartDiagnostics({ cwd, host, prevRun, env });
          print(res, asJson, [`APS_RUN_STARTED host=${host} file=${res.file}`], stdout);
          return 0;
        }
        if (sub === 'stop') {
          observeRunStopDiagnostics({ cwd, env });
          const res = stopRun({ cwd });
          print(res, asJson, [res.stopped ? `APS_RUN_STOPPED file=${res.file}` : `APS_RUN_NOT_ACTIVE file=${res.file}`], stdout);
          return 0;
        }
        if (sub === 'status') {
          const rec = readActiveRun(cwd);
          print({ active: rec !== null, run: rec }, asJson, [rec ? `APS_RUN_ACTIVE ${JSON.stringify(rec)}` : 'APS_RUN_NOT_ACTIVE'], stdout);
          return 0;
        }
        throw usage('run: expected start | stop | status');
      }
      case 'board': {
        const cwd = resolveCwd(flags);
        if (sub === 'post') {
          const to = typeof flags.to === 'string' ? flags.to.split(',') : [];
          const entry = boardPost({ cwd, from: String(flags.from || ''), to, text: readTextArg(flags), env });
          print(
            entry,
            asJson,
            [`APS_BOARD_POSTED from=${entry.from} to=${entry.to.join(',') || '-'} tags=${entry.tags.join(',') || '-'}`],
            stdout
          );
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
              : ['APS_BOARD_EMPTY'],
            stdout
          );
          return 0;
        }
        throw usage('board: expected post | read');
      }
      case 'role-gate': {
        const cwd = resolveCwd(flags);
        const res = roleGate({ cwd, role: String(flags.role || ''), text: readTextArg(flags) });
        print(
          res,
          asJson,
          [res.ok ? `APS_GATE_PASS role=${res.role} settled=${res.settled}${res.status ? ` status=${res.status}` : ''}` : `APS_GATE_BLOCK role=${res.role}\n${res.reason}`],
          stdout
        );
        return res.ok ? 0 : 1;
      }
      case 'snapshot': {
        const cwd = resolveCwd(flags);
        if (sub === 'prune') {
          const keep = parseNonNegIntFlag(flags.keep, DEFAULT_SNAPSHOT_KEEP, 'snapshot prune: --keep');
          const res = pruneSnapshots({ cwd, keep, env });
          print(res, asJson, [`APS_SNAPSHOT_PRUNED removed=${res.removed} kept=${res.kept} freedBytes=${res.freedBytes}`], stdout);
          return 0;
        }
        if (sub) throw usage(`snapshot: unknown subcommand "${sub}" (expected prune or omit)`);
        const keep = parseNonNegIntFlag(flags.keep, DEFAULT_SNAPSHOT_KEEP, 'snapshot: --keep');
        const res = takeSnapshot({
          cwd,
          out: typeof flags.out === 'string' ? flags.out : '',
          backup: !boolFlag(flags['no-backup']),
          backupWork: boolFlag(flags['backup-work']),
          keep,
          env,
        });
        print(
          res,
          asJson,
          [`APS_SNAPSHOT ${res.file} files=${res.fileCount} backedUp=${res.backedUp} workBackedUp=${res.workBackedUp} skippedBackup=${res.skippedBackup}`],
          stdout
        );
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
          revert: boolFlag(flags.revert),
          revertSoft: boolFlag(flags['revert-soft']),
          strict: boolFlag(flags.strict),
          env,
        });
        const lines = [`APS_AUDIT ${res.ok ? 'CLEAN' : 'VIOLATIONS'} changed=${res.changed} hard=${res.hardViolations.length} soft=${res.softViolations.length}`];
        for (const v of res.hardViolations) lines.push(`HARD ${v.change} ${v.rel}: ${v.reason}`);
        for (const v of res.softViolations) lines.push(`SOFT ${v.change} ${v.rel}: ${v.reason}`);
        for (const r of res.reverted) lines.push(`REVERTED ${r}`);
        for (const q of res.quarantined) lines.push(`QUARANTINED ${q} -> work/.quarantine/`);
        for (const u of res.unrecoverable) lines.push(`UNRECOVERABLE ${u} (no backup; restore it manually)`);
        print(res, asJson, lines, stdout);
        return res.ok ? 0 : 1;
      }
      case 'register-session': {
        const sessionId = typeof flags['session-id'] === 'string' ? flags['session-id'].trim() : '';
        const role = typeof flags.role === 'string' ? flags.role.trim() : '';
        if (!sessionId) throw usage('register-session: --session-id is required');
        if (!normalizeRoleValue(role)) {
          throw usage(`register-session: invalid role "${role}" (expected one of the 18 roles, a shard like draft-writer-2, or coordinator)`);
        }
        const res = registerSessionRole({ sessionId, role, host: typeof flags.host === 'string' ? flags.host : '', env });
        print(res, asJson, [`APS_SESSION_REGISTERED role=${res.role} file=${res.file}`], stdout);
        return 0;
      }
      case 'unregister-session': {
        const ok = unregisterSessionRole({ sessionId: typeof flags['session-id'] === 'string' ? flags['session-id'] : '', env });
        print({ removed: ok }, asJson, [ok ? 'APS_SESSION_UNREGISTERED' : 'APS_SESSION_NOT_FOUND'], stdout);
        return 0;
      }
      case 'workspace-hooks': {
        const cwd = resolveCwd(flags);
        const { action, handler, res } = runWorkspaceHooks({
          action: sub,
          cwd,
          host: flags.host || 'codex',
          pinNode: boolFlag(flags['pin-node']),
        });
        if (action === 'install') {
          print(res, asJson, handler.installNotes(res), stdout);
        } else if (action === 'remove') {
          print(res, asJson, [res.removed ? `APS_WORKSPACE_HOOKS_REMOVED ${res.file}` : `APS_WORKSPACE_HOOKS_NOT_FOUND ${res.file}`], stdout);
        } else {
          print(
            res,
            asJson,
            [
              res.installed
                ? `APS_WORKSPACE_HOOKS_INSTALLED host=${res.host} file=${res.file} events=${res.events.join(',')}`
                : `APS_WORKSPACE_HOOKS_NOT_INSTALLED host=${res.host} file=${res.file}`,
            ],
            stdout
          );
        }
        return 0;
      }
      case 'style':
        return dispatchStyle(sub, flags, { asJson, env, stdout });
      case 'doctor': {
        const cwd = flags.cwd !== undefined ? resolveCwd(flags) : process.cwd();
        const res = doctor({ cwd, env });
        print(res, asJson, formatDoctorLines(res), stdout);
        return res.ok ? 0 : 1;
      }
      case 'diagnose':
        return dispatchDiagnose(sub, flags, { asJson, env, stdout });
      case 'retro':
        return dispatchRetro(sub, flags, { asJson, env, stdout });
      case 'update': {
        const ret = dispatchUpdate(sub, flags, { asJson, env, stdout });
        return ret && typeof ret.then === 'function' ? ret.catch(handleError) : ret;
      }
      case 'guide':
        return dispatchGuide(sub, flags, { asJson, env, stdout });
      default:
        if (cmd && asJson) {
          throw usage(`Unknown command "${cmd}"`, 'UNKNOWN_COMMAND', { command: cmd });
        }
        stdout.write(HELP_LINE);
        return cmd ? 2 : 0;
    }
  } catch (err) {
    return handleError(err);
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename);
if (isMain) {
  const codeOrPromise = main();
  if (codeOrPromise && typeof codeOrPromise.then === 'function') {
    codeOrPromise.then((c) => { process.exitCode = c; });
  } else {
    process.exitCode = codeOrPromise;
  }
}
