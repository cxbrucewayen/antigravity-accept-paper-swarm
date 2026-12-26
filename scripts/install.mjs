#!/usr/bin/env node
/**
 * Installs / uninstalls accept-paper-swarm for one or more hosts.
 *
 *   node scripts/install.mjs --host antigravity|claude-code|codex|gemini-cli|all [--workspace <dir>] [--uninstall]
 *                            [--force-reinstall] [--link] [--dry-run] [--stage-only]
 *   node scripts/install.mjs --doctor [--workspace <dir>] [--json]
 *
 *   antigravity  copy plugin/ to ~/.gemini/config/plugins/<slug>  (or <ws>/.agents/plugins/<slug>)
 *   claude-code  build -> stage ~/.accept-paper-swarm/marketplaces/claude-code -> `claude plugin marketplace add|update`
 *                -> `claude plugin install|update <slug>@<slug>-local` (scope user, or project with --workspace);
 *                `--force-reinstall` clears version-pinned cache and reinstalls; `--workspace --uninstall` preserves
 *                shared marketplace/staging when other scopes still retain the plugin.
 *   codex        build -> stage ~/.accept-paper-swarm/marketplaces/codex -> remove-before-add local marketplace
 *                -> `codex plugin add <slug>@<slug>-local`; role agents -> ~/.codex/agents (or <ws>/.codex/agents);
 *                workspace hooks installed directly via `installCodexWorkspaceHooks`. `--workspace --uninstall` ONLY
 *                cleans `<ws>/.codex/hooks.json` and `<ws>/.codex/agents/aps-*.toml` without touching global state.
 *   gemini-cli   build -> stage ~/.accept-paper-swarm/marketplaces/gemini-cli -> `gemini extensions install <dir> --consent`
 *                (or `--link` for `gemini extensions link <built-dir> --consent` in dev mode); diagnoses broken
 *                `~/.gemini/settings.json` and disabled `experimental.enableAgents`.
 *
 * `--stage-only` builds and stages but runs no host CLI (prints the commands to run by hand). `--dry-run` prints every
 * step without touching anything. Host CLI executables can be overridden with APS_CLAUDE_BIN / APS_CODEX_BIN /
 * APS_GEMINI_BIN (used by tests).
 */
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { parseSafeFlags, PAPER_SWARM_ROLES } from '../plugin/hooks/lib-swarm-scope.mjs';
import { agentNameForRole, normalizeHost } from '../plugin/hooks/core/host-profile.mjs';
import { installCodexWorkspaceHooks, uninstallCodexWorkspaceHooks } from '../plugin/hooks/core/codex-workspace.mjs';
import { mergeInstallReceiptHost, readInstallReceipt } from '../plugin/hooks/lib-swarm-diagnostics.mjs';
import { doctor, formatDoctorLines } from '../plugin/hooks/aps-runtime-cli.mjs';
import { resolveCommand, quoteForShell, spawnCliSync } from '../orchestrator/lib/proc.mjs';
import { BUILDABLE_HOSTS, REPO_ROOT, PLUGIN_DIR, buildTargets, sourceMeta } from './build-targets.mjs';
import { validatePlugin } from './validate-plugin.mjs';

export const INSTALLABLE_HOSTS = Object.freeze(['antigravity', ...BUILDABLE_HOSTS]);
export const MIN_HOST_VERSIONS = Object.freeze({
  'claude-code': '2.1.139',
  codex: '0.173.0',
});

function home() {
  return process.env.USERPROFILE || process.env.HOME || os.homedir();
}

/** Compares two filesystem paths after resolving; case-insensitive on Windows (`win32`). */
export function samePath(a, b) {
  if (!a || !b) return false;
  const pa = path.resolve(String(a));
  const pb = path.resolve(String(b));
  return process.platform === 'win32' ? pa.toLowerCase() === pb.toLowerCase() : pa === pb;
}

function apsHomeRoot() {
  return process.env.APS_HOME ? path.resolve(process.env.APS_HOME) : path.join(home(), '.accept-paper-swarm');
}

export function stagingRoot(host) {
  return path.join(apsHomeRoot(), 'marketplaces', host);
}

function buildReceiptMetaFields(meta) {
  return {
    version: meta.version,
    gitCommit: meta.gitCommit,
    ...(meta.gitCommitSha ? { gitCommitSha: meta.gitCommitSha } : {}),
    ...(meta.remoteUrl ? { remoteUrl: meta.remoteUrl } : {}),
    ...(meta.sourceRepoDir ? { sourceRepoDir: meta.sourceRepoDir } : {}),
  };
}

function recordHostInstalled(ctx, meta, host, extraEntry = {}) {
  if (ctx.dryRun) return;
  if (host === 'antigravity' && ctx.workspace) return; // K7: Antigravity --workspace never writes receipt
  const metaFields = buildReceiptMetaFields(meta);
  mergeInstallReceiptHost({
    host,
    ...metaFields,
    entry: {
      installed: true,
      ...metaFields,
      ...extraEntry,
    },
  });
}

function recordHostUninstalledIfReceiptExists(ctx, meta, host) {
  if (ctx.dryRun) return;
  if (!readInstallReceipt()) return; // K7: --uninstall updates receipt only when it already exists
  const metaFields = buildReceiptMetaFields(meta);
  mergeInstallReceiptHost({
    host,
    ...metaFields,
    entry: { installed: false },
  });
}

/**
 * Lightweight global Antigravity install receipt writer reused by `install.ps1` / `install.sh`
 * (`--write-antigravity-receipt <pluginDestDir>`). Never builds other host bundles.
 */
export function recordGlobalAntigravityReceipt({ targetPath = '', env = process.env } = {}) {
  const meta = sourceMeta();
  const resolvedTarget =
    typeof targetPath === 'string' && targetPath.trim()
      ? path.resolve(targetPath.trim())
      : path.join(env?.USERPROFILE || env?.HOME || os.homedir(), '.gemini', 'config', 'plugins', meta.slug);
  const metaFields = buildReceiptMetaFields(meta);
  return mergeInstallReceiptHost({
    env,
    host: 'antigravity',
    ...metaFields,
    entry: {
      installed: true,
      ...metaFields,
      targetPath: resolvedTarget,
    },
  });
}

const BIN_ENV = Object.freeze({ 'claude-code': 'APS_CLAUDE_BIN', codex: 'APS_CODEX_BIN', 'gemini-cli': 'APS_GEMINI_BIN' });
const BIN_DEFAULT = Object.freeze({ 'claude-code': 'claude', codex: 'codex', 'gemini-cli': 'gemini' });

function hostBin(host) {
  return process.env[BIN_ENV[host]] || BIN_DEFAULT[host];
}

/** Parses the first `major.minor.patch` semver triple from CLI version output, or null. */
export function parseSemver(text) {
  const m = /\b(\d+)\.(\d+)\.(\d+)\b/.exec(String(text || ''));
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

/** Compares two `[major, minor, patch]` tuples (`< 0`, `0`, `> 0`). */
export function compareSemver(a, b) {
  for (let i = 0; i < 3; i++) {
    if (a[i] !== b[i]) return a[i] - b[i];
  }
  return 0;
}

/** Runs a host CLI through shared `spawnCliSync` (unwrapping Windows shims without `shell: true` quoting bugs). */
function runCli(ctx, bin, args, { cwd, allowFail = false } = {}) {
  const shown = [bin, ...args].map(quoteForShell).join(' ');
  ctx.log(`$ ${shown}`);
  if (ctx.dryRun) return { status: 0, stdout: '', stderr: '' };
  const r = spawnCliSync(bin, args, { cwd, encoding: 'utf8' });
  if (r.error) {
    if (allowFail) return { status: 1, stdout: '', stderr: String(r.error.message) };
    throw new Error(`${bin}: ${r.error.message}`);
  }
  if (r.status !== 0 && !allowFail) {
    throw new Error(`command failed (${r.status}): ${shown}\n${(r.stderr || r.stdout || '').trim()}`);
  }
  return r;
}

function probeCli(ctx, host) {
  if (ctx.probeCache.has(host)) return ctx.probeCache.get(host);
  if (ctx.dryRun) {
    const dry = { available: true, status: 0, stdout: '', stderr: '', version: null, rawVersion: '' };
    ctx.probeCache.set(host, dry);
    return dry;
  }
  const bin = hostBin(host);
  if (/\.(mjs|cjs|js)$/i.test(bin) && !fs.existsSync(bin)) {
    const missing = { available: false, status: 1, stdout: '', stderr: `not found: ${bin}`, version: null, rawVersion: '' };
    ctx.probeCache.set(host, missing);
    return missing;
  }
  // Pre-resolve shim so we avoid shell invocation whenever possible
  resolveCommand(bin);
  const r = spawnCliSync(bin, ['--version'], { encoding: 'utf8' });
  const stdout = String(r.stdout || '');
  const stderr = String(r.stderr || '');
  const combined = `${stdout}\n${stderr}`.trim();
  const res = {
    available: !r.error && r.status === 0,
    status: r.status ?? 1,
    stdout,
    stderr,
    version: parseSemver(combined),
    rawVersion: stdout.trim() || stderr.trim(),
  };
  ctx.probeCache.set(host, res);
  return res;
}

function minVersionWarning(host, probe) {
  const minStr = MIN_HOST_VERSIONS[host];
  if (!minStr || !probe?.version) return null;
  const min = parseSemver(minStr);
  if (min && compareSemver(probe.version, min) < 0) {
    const found = probe.version.join('.');
    if (host === 'claude-code') {
      return `Warning: Claude Code ${found} is older than ${minStr} (exec-form hooks in hooks.json require >= ${minStr}). Please upgrade Claude Code.`;
    }
    if (host === 'codex') {
      return `Warning: Codex CLI ${found} is older than ${minStr} (subagent agent_type in PreToolUse was verified on >= ${minStr}). Please upgrade Codex CLI.`;
    }
  }
  return null;
}

function parseJsonLoose(text) {
  try {
    return JSON.parse(String(text || '').trim());
  } catch {
    return null;
  }
}

function extractPluginArray(parsed) {
  if (Array.isArray(parsed)) return parsed;
  if (parsed && typeof parsed === 'object') {
    if (Array.isArray(parsed.plugins)) return parsed.plugins;
    if (Array.isArray(parsed.installed)) return parsed.installed;
  }
  return null;
}

export function hasCodexPlugin(parsed, slug, id) {
  if (!parsed) return false;
  const list = extractPluginArray(parsed) || (Array.isArray(parsed.marketplaces)
    ? parsed.marketplaces.flatMap((m) => (Array.isArray(m?.plugins) ? m.plugins : []))
    : []);
  return list.some((p) => {
    if (!p || typeof p !== 'object') return false;
    const matchId = p.id === id || p.pluginId === id || p.name === id || p.name === slug;
    if (!matchId) return false;
    // If `--available` shape is ever present, honor `installed` boolean when explicitly false
    return p.installed !== false;
  });
}

function safeLstat(targetPath) {
  try {
    return fs.lstatSync(targetPath);
  } catch {
    return null;
  }
}

function assertTreeHasNoSymlinks(rootPath) {
  const st = safeLstat(rootPath);
  if (!st) return;
  if (st.isSymbolicLink()) {
    throw new Error(`SYMLINK_CACHE_BLOCKED: Refusing cache operation on symbolic link "${rootPath}".`);
  }
  if (!st.isDirectory()) return;
  for (const name of fs.readdirSync(rootPath)) {
    assertTreeHasNoSymlinks(path.join(rootPath, name));
  }
}

export function assertSafeCachePathNoSymlink(baseDir, targetPath) {
  const baseAbs = path.resolve(baseDir);
  const targetAbs = path.resolve(targetPath);
  const rel = path.relative(baseAbs, targetAbs);
  if (rel.startsWith('..') || path.isAbsolute(rel)) {
    throw new Error(`UNSAFE_CACHE_PATH: Cache target "${targetAbs}" escapes base directory "${baseAbs}".`);
  }
  const baseSt = safeLstat(baseAbs);
  if (baseSt?.isSymbolicLink()) {
    throw new Error(`SYMLINK_CACHE_BLOCKED: Refusing cache operation on symbolic link base "${baseAbs}".`);
  }
  const segs = rel ? rel.split(path.sep).filter(Boolean) : [];
  let cur = baseAbs;
  for (const seg of segs) {
    cur = path.join(cur, seg);
    const st = safeLstat(cur);
    if (st?.isSymbolicLink()) {
      throw new Error(`SYMLINK_CACHE_BLOCKED: Refusing cache operation on symbolic link "${cur}".`);
    }
  }
  return targetAbs;
}

function safeRemoveCacheTarget(ctx, baseDir, targetPath, label) {
  const abs = assertSafeCachePathNoSymlink(baseDir, targetPath);
  const st = safeLstat(abs);
  if (st) assertTreeHasNoSymlinks(abs);
  if (ctx.dryRun || st) {
    ctx.log(`clear ${label} plugin cache ${abs}`);
    if (!ctx.dryRun && st) fs.rmSync(abs, { recursive: true, force: true });
  }
}

function prunePluginCacheDir(ctx, baseDir, mkt, slug, keepVersion, hostLabel) {
  const cacheBase = path.join(path.resolve(baseDir), 'plugins', 'cache');
  assertSafeCachePathNoSymlink(baseDir, cacheBase);
  const mktSlugDir = path.join(cacheBase, mkt, slug);
  const legacySlugDir = path.join(cacheBase, slug);
  for (const parentDir of [mktSlugDir, legacySlugDir]) {
    assertSafeCachePathNoSymlink(baseDir, parentDir);
    const parentSt = safeLstat(parentDir);
    if (!parentSt || !parentSt.isDirectory()) continue;
    for (const entryName of fs.readdirSync(parentDir)) {
      const entryPath = path.join(parentDir, entryName);
      assertSafeCachePathNoSymlink(baseDir, entryPath);
      if (entryName !== keepVersion) {
        assertTreeHasNoSymlinks(entryPath);
        ctx.log(`prune ${hostLabel} plugin cache ${entryPath}`);
        if (!ctx.dryRun) fs.rmSync(entryPath, { recursive: true, force: true });
      }
    }
  }
  if (!ctx.dryRun) {
    const legSt = safeLstat(legacySlugDir);
    if (legSt && !legSt.isSymbolicLink() && legSt.isDirectory() && fs.readdirSync(legacySlugDir).length === 0) {
      try {
        fs.rmdirSync(legacySlugDir);
      } catch {
        /* ignore non-empty race */
      }
    }
  }
}

function claudeConfigDir() {
  return process.env.CLAUDE_CONFIG_DIR ? path.resolve(process.env.CLAUDE_CONFIG_DIR) : path.join(home(), '.claude');
}

function codexHomeDir() {
  return process.env.CODEX_HOME ? path.resolve(process.env.CODEX_HOME) : path.join(home(), '.codex');
}

const VALID_CODEX_ROLE_TOMLS = new Set(PAPER_SWARM_ROLES.map((r) => `${agentNameForRole(r).toLowerCase()}.toml`));

function stage(ctx, host) {
  const built = path.join(ctx.out, host);
  const dest = stagingRoot(host);
  ctx.log(`stage ${built} -> ${dest}`);
  if (ctx.dryRun) return dest;
  fs.rmSync(dest, { recursive: true, force: true });
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.cpSync(built, dest, { recursive: true });
  return dest;
}

// ---------------------------------------------------------------------------------------------
// Host installers
// ---------------------------------------------------------------------------------------------

function antigravityDest(ctx, slug) {
  return ctx.workspace ? path.join(ctx.workspace, '.agents', 'plugins', slug) : path.join(home(), '.gemini', 'config', 'plugins', slug);
}

function installAntigravity(ctx, meta) {
  const { errors } = validatePlugin(PLUGIN_DIR);
  if (errors.length) throw new Error(`plugin/ fails Antigravity validation:\n${errors.join('\n')}`);
  const dest = antigravityDest(ctx, meta.slug);
  ctx.log(`copy ${PLUGIN_DIR} -> ${dest}`);
  if (!ctx.dryRun) {
    fs.rmSync(dest, { recursive: true, force: true });
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.cpSync(PLUGIN_DIR, dest, { recursive: true });
    recordHostInstalled(ctx, meta, 'antigravity', { targetPath: dest });
  }
  return [`Antigravity: launch with  /swarm 启动 ${meta.slug} ...`];
}

function uninstallAntigravity(ctx, meta) {
  const dest = antigravityDest(ctx, meta.slug);
  ctx.log(`remove ${dest}`);
  if (!ctx.dryRun) {
    fs.rmSync(dest, { recursive: true, force: true });
    if (!ctx.workspace) recordHostUninstalledIfReceiptExists(ctx, meta, 'antigravity');
  }
  return [`Antigravity: removed ${dest}`];
}

function marketplaceName(meta) {
  return `${meta.slug}-local`;
}

export function bustClaudePluginCache(ctx, meta, mkt) {
  const claudeDir = claudeConfigDir();
  const cacheBase = path.join(claudeDir, 'plugins', 'cache');
  assertSafeCachePathNoSymlink(claudeDir, cacheBase);
  for (const t of [path.join(cacheBase, mkt, meta.slug), path.join(cacheBase, mkt), path.join(cacheBase, meta.slug)]) {
    safeRemoveCacheTarget(ctx, claudeDir, t, 'Claude');
  }
}

export function pruneClaudePluginCache(ctx, meta, mkt) {
  if (ctx.workspace) return;
  prunePluginCacheDir(ctx, claudeConfigDir(), mkt, meta.slug, meta.version, 'Claude');
}

export function bustCodexPluginCache(ctx, meta, mkt) {
  if (ctx.workspace) return;
  const codexDir = codexHomeDir();
  const cacheBase = path.join(codexDir, 'plugins', 'cache');
  assertSafeCachePathNoSymlink(codexDir, cacheBase);
  for (const t of [path.join(cacheBase, mkt, meta.slug), path.join(cacheBase, mkt), path.join(cacheBase, meta.slug)]) {
    safeRemoveCacheTarget(ctx, codexDir, t, 'Codex');
  }
}

export function pruneCodexPluginCache(ctx, meta, mkt) {
  if (ctx.workspace) return;
  prunePluginCacheDir(ctx, codexHomeDir(), mkt, meta.slug, meta.version, 'Codex');
}

function installClaude(ctx, meta) {
  const dir = stage(ctx, 'claude-code');
  const mkt = marketplaceName(meta);
  const id = `${meta.slug}@${mkt}`;
  const scope = ctx.workspace ? 'project' : 'user';
  const manual = [
    `claude plugin marketplace add "${dir}"`,
    `claude plugin install ${id} --scope ${scope}`,
  ];
  const probe = ctx.stageOnly ? { available: false } : probeCli(ctx, 'claude-code');
  if (ctx.stageOnly || !probe.available) {
    if (!ctx.workspace) {
      if (ctx.forceReinstall) bustClaudePluginCache(ctx, meta, mkt);
      pruneClaudePluginCache(ctx, meta, mkt);
    }
    recordHostInstalled(ctx, meta, 'claude-code', { stagingPath: dir, scope });
    return ['Claude Code CLI not run. Install by hand:', ...manual.map((c) => `  ${c}`)];
  }
  const notes = [];
  const warn = minVersionWarning('claude-code', probe);
  if (warn) notes.push(`  ${warn}`);

  const bin = hostBin('claude-code');
  const cwd = ctx.workspace || process.cwd();
  const mkts = parseJsonLoose(runCli(ctx, bin, ['plugin', 'marketplace', 'list', '--json'], { allowFail: true }).stdout) || [];
  const hasMkt = Array.isArray(mkts) && mkts.some((m) => m && m.name === mkt);
  if (hasMkt && ctx.forceReinstall) {
    runCli(ctx, bin, ['plugin', 'marketplace', 'remove', mkt], { allowFail: true });
    runCli(ctx, bin, ['plugin', 'marketplace', 'add', dir]);
  } else if (hasMkt) {
    runCli(ctx, bin, ['plugin', 'marketplace', 'update', mkt]);
  } else {
    runCli(ctx, bin, ['plugin', 'marketplace', 'add', dir]);
  }

  const plugins = extractPluginArray(parseJsonLoose(runCli(ctx, bin, ['plugin', 'list', '--json'], { cwd, allowFail: true }).stdout)) || [];
  const installed = plugins.some((p) => {
    if (!p || p.id !== id || p.scope !== scope) return false;
    if (scope === 'project' && ctx.workspace) {
      if (p.projectPath) return samePath(p.projectPath, ctx.workspace);
      if (typeof p.projectEnabled === 'boolean') return p.projectEnabled;
      return false;
    }
    return true;
  });
  if (ctx.forceReinstall) {
    if (installed) runCli(ctx, bin, ['plugin', 'uninstall', id, '--scope', scope], { cwd, allowFail: true });
    bustClaudePluginCache(ctx, meta, mkt);
    runCli(ctx, bin, ['plugin', 'install', id, '--scope', scope], { cwd });
  } else if (installed) {
    runCli(ctx, bin, ['plugin', 'update', id, '--scope', scope], { cwd });
  } else {
    runCli(ctx, bin, ['plugin', 'install', id, '--scope', scope], { cwd });
  }
  if (!ctx.workspace) pruneClaudePluginCache(ctx, meta, mkt);
  recordHostInstalled(ctx, meta, 'claude-code', { stagingPath: dir, scope });

  return [
    `Claude Code: installed ${id} (scope ${scope}${ctx.forceReinstall ? ', cache refreshed' : ''}).`,
    `  Start a NEW Claude Code session, then run  /${meta.slug}:start <模式与任务>  or ask for "accept-paper-swarm 模式 D ...".`,
    '  Tip: when reinstalling the same version locally, pass --force-reinstall to refresh ~/.claude/plugins/cache/.',
    ...notes,
  ];
}

function uninstallClaude(ctx, meta) {
  const mkt = marketplaceName(meta);
  const id = `${meta.slug}@${mkt}`;
  const scope = ctx.workspace ? 'project' : 'user';
  const cwd = ctx.workspace || process.cwd();
  const dir = stagingRoot('claude-code');

  let removeGlobal = !ctx.workspace;
  let remainingScopes = [];
  const probe = ctx.stageOnly ? { available: false } : probeCli(ctx, 'claude-code');
  if (!ctx.stageOnly && probe.available) {
    const bin = hostBin('claude-code');
    runCli(ctx, bin, ['plugin', 'uninstall', id, '--scope', scope], { cwd, allowFail: true });
    const listRes = runCli(ctx, bin, ['plugin', 'list', '--json'], { cwd, allowFail: true });
    const plugins = extractPluginArray(parseJsonLoose(listRes.stdout));
    if (plugins !== null) {
      remainingScopes = plugins.filter((p) => {
        if (!p || p.id !== id) return false;
        // If project-scope entry for this exact workspace was somehow still echoed, ignore it only if projectPath matches
        if (ctx.workspace && p.scope === 'project' && p.projectPath && samePath(p.projectPath, ctx.workspace)) {
          return false;
        }
        return true;
      });
      removeGlobal = remainingScopes.length === 0;
    } else if (ctx.workspace) {
      // Cannot confirm zero remaining scopes -> preserve shared marketplace/staging
      removeGlobal = false;
    }
    if (removeGlobal) {
      runCli(ctx, bin, ['plugin', 'marketplace', 'remove', mkt], { allowFail: true });
    }
  }

  if (removeGlobal) {
    bustClaudePluginCache(ctx, meta, mkt);
    ctx.log(`remove ${dir}`);
    if (!ctx.dryRun) {
      fs.rmSync(dir, { recursive: true, force: true });
      recordHostUninstalledIfReceiptExists(ctx, meta, 'claude-code');
    }
    return [`Claude Code: uninstalled ${id} (scope ${scope}) and removed shared local marketplace.`];
  }
  const keptDesc = remainingScopes.length
    ? `${remainingScopes.length} other scope(s) still retain ${id}`
    : 'other scopes could not be verified';
  return [
    `Claude Code: uninstalled ${id} (scope ${scope}).`,
    `  Preserved shared marketplace "${mkt}" and ${dir} because ${keptDesc}.`,
  ];
}

function codexAgentsDir(ctx) {
  return ctx.workspace
    ? path.join(ctx.workspace, '.codex', 'agents')
    : path.join(codexHomeDir(), 'agents');
}

function cleanCodexAgentTomls(ctx, agentsDir, { removeAll = false } = {}) {
  const baseDir = ctx.workspace ? ctx.workspace : codexHomeDir();
  assertSafeCachePathNoSymlink(baseDir, agentsDir);
  const st = safeLstat(agentsDir);
  if (!st || !st.isDirectory()) return;
  for (const name of fs.readdirSync(agentsDir)) {
    if (!/^aps-[a-z0-9_-]+\.toml$/i.test(name)) continue;
    if (!removeAll && VALID_CODEX_ROLE_TOMLS.has(name.toLowerCase())) continue;
    const full = path.join(agentsDir, name);
    const fst = safeLstat(full);
    if (fst?.isSymbolicLink()) {
      throw new Error(`SYMLINK_CACHE_BLOCKED: Refusing to delete symbolic link agent file "${full}".`);
    }
    if (!fst || !fst.isFile()) continue;
    ctx.log(`remove ${full}`);
    if (!ctx.dryRun) fs.rmSync(full, { force: true });
  }
}

function installCodex(ctx, meta) {
  const dir = stage(ctx, 'codex');
  const mkt = marketplaceName(meta);
  const id = `${meta.slug}@${mkt}`;
  const agentsDir = codexAgentsDir(ctx);
  cleanCodexAgentTomls(ctx, agentsDir, { removeAll: false });
  ctx.log(`copy ${PAPER_SWARM_ROLES.length} role agents -> ${agentsDir}`);
  if (!ctx.dryRun) {
    fs.mkdirSync(agentsDir, { recursive: true });
    for (const role of PAPER_SWARM_ROLES) {
      const f = `${agentNameForRole(role)}.toml`;
      const destToml = path.join(agentsDir, f);
      if (safeLstat(destToml)?.isSymbolicLink()) {
        throw new Error(`SYMLINK_CACHE_BLOCKED: Refusing to overwrite symbolic link agent file "${destToml}".`);
      }
      fs.copyFileSync(path.join(dir, meta.slug, 'codex-agents', f), destToml);
    }
  }
  if (ctx.workspace) {
    const hookEntry = path.join(dir, meta.slug, 'hooks', 'hook-entry.mjs');
    ctx.log(`install Codex workspace hooks in ${path.join(ctx.workspace, '.codex', 'hooks.json')}`);
    if (!ctx.dryRun) installCodexWorkspaceHooks({ workspace: ctx.workspace, hookEntry });
  }
  const hooksCli = `node "${path.join(dir, meta.slug, 'hooks', 'aps-runtime-cli.mjs')}" workspace-hooks install --cwd "<paper-workspace>"`;
  const manual = [`codex plugin marketplace add "${dir}"`, `codex plugin add ${id}`];
  const notes = ctx.workspace
    ? [
        `  Guards installed in ${path.join(ctx.workspace, '.codex', 'hooks.json')}. Codex loads them only in a trusted project:`,
        '  trust the folder when Codex asks (headless: codex exec --trust) and approve the hooks once via /hooks',
        '  (headless: --dangerously-bypass-hook-trust).',
        '  Tip: add .codex/hooks.json to your project .gitignore (it embeds local absolute paths).',
      ]
    : [
        '  Codex CLI ignores hooks bundled in plugins. Install the zero-trust guards into each paper workspace:',
        `    node scripts/install.mjs --host codex --workspace <paper-workspace>   (or: ${hooksCli})`,
        '  Tip: add .codex/hooks.json to each paper project .gitignore (it embeds local absolute paths).',
      ];
  notes.push(
    '  Role subagents use Codex multi-agent support ([agents] enabled = true, max_concurrent_threads_per_session = 12 in ~/.codex/config.toml).'
  );
  notes.push(`  Invoke in Codex CLI with: $${meta.slug} <模式与任务>`);

  const probe = ctx.stageOnly ? { available: false } : probeCli(ctx, 'codex');
  if (ctx.stageOnly || !probe.available) {
    if (!ctx.workspace) {
      if (ctx.forceReinstall) bustCodexPluginCache(ctx, meta, mkt);
      pruneCodexPluginCache(ctx, meta, mkt);
    }
    recordHostInstalled(ctx, meta, 'codex', { stagingPath: dir, agentsDir });
    return ['Codex CLI not run. Install by hand:', ...manual.map((c) => `  ${c}`), ...notes];
  }
  const warn = minVersionWarning('codex', probe);
  if (warn) notes.push(`  ${warn}`);

  const bin = hostBin('codex');
  // Local marketplaces are not refreshed by `marketplace upgrade` (Git-only), so remove-before-add guarantees fresh state.
  const listed = parseJsonLoose(runCli(ctx, bin, ['plugin', 'list', '--json'], { allowFail: true }).stdout);
  const alreadyInstalled = hasCodexPlugin(listed, meta.slug, id);
  if (alreadyInstalled || ctx.forceReinstall) {
    runCli(ctx, bin, ['plugin', 'remove', id], { allowFail: true });
  }
  if (!ctx.workspace && ctx.forceReinstall) {
    bustCodexPluginCache(ctx, meta, mkt);
  }
  runCli(ctx, bin, ['plugin', 'marketplace', 'remove', mkt], { allowFail: true });
  const mktAdd = runCli(ctx, bin, ['plugin', 'marketplace', 'add', dir], { allowFail: true });
  if (mktAdd.status !== 0) {
    throw new Error(
      `Codex: plugin marketplace add failed (${mktAdd.status}): ${(mktAdd.stderr || mktAdd.stdout || '').trim()}`
    );
  }
  let added = runCli(ctx, bin, ['plugin', 'add', id], { allowFail: true });
  if (added.status !== 0 && !alreadyInstalled && !ctx.forceReinstall) {
    runCli(ctx, bin, ['plugin', 'remove', id], { allowFail: true });
    added = runCli(ctx, bin, ['plugin', 'add', id], { allowFail: true });
  }
  if (added.status !== 0) {
    throw new Error(`Codex: plugin add failed (${added.status}): ${(added.stderr || added.stdout || '').trim()}`);
  }
  if (!ctx.workspace) pruneCodexPluginCache(ctx, meta, mkt);
  recordHostInstalled(ctx, meta, 'codex', { stagingPath: dir, agentsDir });
  return [`Codex: installed ${id}; role agents in ${agentsDir}.`, ...notes];
}

function uninstallCodex(ctx, meta) {
  const mkt = marketplaceName(meta);
  const agentsDir = codexAgentsDir(ctx);
  if (ctx.workspace) {
    // Workspace-scoped uninstall MUST ONLY clean this workspace's `.codex/hooks.json` & `.codex/agents/aps-*.toml`,
    // never touching the global Codex plugin, marketplace, or ~/.accept-paper-swarm/marketplaces/codex staging dir!
    ctx.log(`remove Codex workspace hooks in ${path.join(ctx.workspace, '.codex', 'hooks.json')}`);
    if (!ctx.dryRun) uninstallCodexWorkspaceHooks({ workspace: ctx.workspace });
    cleanCodexAgentTomls(ctx, agentsDir, { removeAll: true });
    return [
      `Codex: removed workspace hooks and ${PAPER_SWARM_ROLES.length} role agents in ${ctx.workspace} (global plugin & staging preserved).`,
    ];
  }

  const probe = ctx.stageOnly ? { available: false } : probeCli(ctx, 'codex');
  if (!ctx.stageOnly && probe.available) {
    const bin = hostBin('codex');
    runCli(ctx, bin, ['plugin', 'remove', `${meta.slug}@${mkt}`], { allowFail: true });
    runCli(ctx, bin, ['plugin', 'marketplace', 'remove', mkt], { allowFail: true });
  }
  bustCodexPluginCache(ctx, meta, mkt);
  cleanCodexAgentTomls(ctx, agentsDir, { removeAll: true });
  const dir = stagingRoot('codex');
  ctx.log(`remove ${dir}`);
  if (!ctx.dryRun) {
    fs.rmSync(dir, { recursive: true, force: true });
    recordHostUninstalledIfReceiptExists(ctx, meta, 'codex');
  }
  return [`Codex: uninstalled ${meta.slug}@${mkt}, global role agents, and staging dir.`];
}

function diagnoseGeminiSettings(probe) {
  const notes = [];
  const settingsPath = path.join(home(), '.gemini', 'settings.json');
  if (probe?.stderr && /Invalid configuration in .*settings\.json/i.test(probe.stderr)) {
    const firstLines = probe.stderr.trim().split(/\r?\n/).slice(0, 4).join(' | ');
    notes.push(`  Warning: Gemini CLI reported invalid configuration in settings.json (${firstLines}).`);
  }
  if (!fs.existsSync(settingsPath)) return notes;
  try {
    const parsed = JSON.parse(fs.readFileSync(settingsPath, 'utf8'));
    if (parsed && typeof parsed === 'object') {
      if (typeof parsed.model === 'string') {
        notes.push(
          `  Warning: ${settingsPath} has "model" set to a string ("${parsed.model}"); Gemini CLI expects an object (e.g. { "name": "${parsed.model}" }).`
        );
      }
      if (parsed.experimental && parsed.experimental.enableAgents === false) {
        notes.push(
          `  Warning: ${settingsPath} sets "experimental.enableAgents": false — enable it to allow aps-<role> specialist subagents to load.`
        );
      }
    }
  } catch (err) {
    notes.push(`  Warning: ${settingsPath} is not valid JSON (${err instanceof Error ? err.message : String(err)}).`);
  }
  return notes;
}

function installGemini(ctx, meta) {
  const ext = ctx.link ? path.join(ctx.out, 'gemini-cli', meta.slug) : path.join(stage(ctx, 'gemini-cli'), meta.slug);
  const subcmd = ctx.link ? 'link' : 'install';
  const manual = [`gemini extensions ${subcmd} "${ext}" --consent`];
  const notes = [];
  if (ctx.workspace) {
    notes.push(
      `  Warning: Gemini CLI extensions are user-scoped (not workspace-scoped); ignoring --workspace for extension install. Run "aps-runtime-cli.mjs run start --host gemini-cli --cwd <ws>" inside each paper workspace.`
    );
  }
  const probe = ctx.stageOnly ? { available: false, stderr: '' } : probeCli(ctx, 'gemini-cli');
  notes.push(...diagnoseGeminiSettings(probe));
  if (ctx.stageOnly || !probe.available) {
    recordHostInstalled(ctx, meta, 'gemini-cli', {
      targetPath: ext,
      ...(ctx.link ? { linked: true } : { stagingPath: path.dirname(ext) }),
    });
    return ['Gemini CLI not run. Install by hand:', ...manual.map((c) => `  ${c}`), ...notes];
  }
  const bin = hostBin('gemini-cli');
  runCli(ctx, bin, ['extensions', 'uninstall', meta.slug], { allowFail: true });
  const r = runCli(ctx, bin, ['extensions', subcmd, ext, '--consent'], { allowFail: true });
  if (r.status !== 0) {
    throw new Error(`Gemini CLI: extensions ${subcmd} failed (${r.status}): ${(r.stderr || r.stdout || '').trim()}`);
  }
  recordHostInstalled(ctx, meta, 'gemini-cli', {
    targetPath: ext,
    ...(ctx.link ? { linked: true } : { stagingPath: path.dirname(ext) }),
  });
  const verb = ctx.link ? `linked dev extension ${meta.slug} -> ${ext}` : `installed extension ${meta.slug}`;
  return [`Gemini CLI: ${verb}. Start gemini and run /${meta.slug} <模式与任务>.`, ...notes];
}

function uninstallGemini(ctx, meta) {
  if (ctx.workspace) {
    return [
      `Gemini CLI: extensions are user-scoped (not workspace-scoped); global extension "${meta.slug}" was left untouched. Rerun without --workspace to uninstall it globally.`,
    ];
  }
  const probe = ctx.stageOnly ? { available: false } : probeCli(ctx, 'gemini-cli');
  if (!ctx.stageOnly && probe.available) {
    runCli(ctx, hostBin('gemini-cli'), ['extensions', 'uninstall', meta.slug], { allowFail: true });
  }
  const dir = stagingRoot('gemini-cli');
  ctx.log(`remove ${dir}`);
  if (!ctx.dryRun) {
    fs.rmSync(dir, { recursive: true, force: true });
    recordHostUninstalledIfReceiptExists(ctx, meta, 'gemini-cli');
  }
  return [`Gemini CLI: uninstalled extension ${meta.slug}`];
}

const INSTALLERS = Object.freeze({
  antigravity: [installAntigravity, uninstallAntigravity],
  'claude-code': [installClaude, uninstallClaude],
  codex: [installCodex, uninstallCodex],
  'gemini-cli': [installGemini, uninstallGemini],
});

export function run({
  hosts,
  workspace = '',
  uninstall = false,
  forceReinstall = false,
  link = false,
  dryRun = false,
  stageOnly = false,
  out,
  log = console.log,
} = {}) {
  const meta = sourceMeta();
  const ctx = {
    workspace: workspace ? path.resolve(workspace) : '',
    forceReinstall: Boolean(forceReinstall),
    link: Boolean(link),
    dryRun: Boolean(dryRun),
    stageOnly: Boolean(stageOnly),
    out: path.resolve(out || path.join(REPO_ROOT, 'dist')),
    log,
    probeCache: new Map(),
  };
  const ids = hosts.map((h) => {
    const id = normalizeHost(h);
    if (!id) throw new Error(`unknown host "${h}" (expected ${INSTALLABLE_HOSTS.join(', ')} or all)`);
    return id;
  });
  const toBuild = ids.filter((h) => BUILDABLE_HOSTS.includes(h));
  if (!uninstall && toBuild.length) {
    log(`build ${toBuild.join(', ')} -> ${ctx.out}`);
    if (!dryRun) buildTargets({ hosts: toBuild, out: ctx.out });
  }
  const notes = [];
  for (const id of ids) {
    const [install, remove] = INSTALLERS[id];
    notes.push(...(uninstall ? remove(ctx, meta) : install(ctx, meta)));
  }
  notes.push('Preserved ~/.accept-paper-swarm/styles and diagnostics.');
  return notes;
}

export function runInstallDoctor({ workspace = '', json = false, env = process.env, log = console.log } = {}) {
  const cwd = workspace ? path.resolve(workspace) : process.cwd();
  const res = doctor({ cwd, env });
  if (json) {
    process.stdout.write(`${JSON.stringify(res, null, 2)}\n`);
  } else {
    for (const line of formatDoctorLines(res)) log(line);
  }
  return { exitCode: Number.isInteger(res?.exitCode) ? res.exitCode : res?.ok ? 0 : 1, result: res };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename);
if (isMain) {
  const flags = parseSafeFlags(process.argv.slice(2));
  if (flags['write-antigravity-receipt']) {
    try {
      if (!flags['dry-run'] && !flags.workspace) {
        const rawDest =
          typeof flags['write-antigravity-receipt'] === 'string' ? flags['write-antigravity-receipt'] : '';
        recordGlobalAntigravityReceipt({ targetPath: rawDest, env: process.env });
      }
      process.exit(0);
    } catch (err) {
      console.error(`ERROR: ${err instanceof Error ? err.message : String(err)}`);
      process.exit(Number.isInteger(err?.exitCode) ? err.exitCode : 1);
    }
  }
  if (flags.doctor) {
    try {
      const ws =
        typeof flags.workspace === 'string'
          ? flags.workspace
          : typeof flags.cwd === 'string'
            ? flags.cwd
            : '';
      const { exitCode } = runInstallDoctor({ workspace: ws, json: Boolean(flags.json) });
      process.exit(exitCode);
    } catch (err) {
      if (flags.json) {
        process.stdout.write(
          `${JSON.stringify({ ok: false, code: err?.code || 'DOCTOR_ERROR', message: err instanceof Error ? err.message : String(err) })}\n`
        );
      } else {
        console.error(`ERROR: ${err instanceof Error ? err.message : String(err)}`);
      }
      process.exit(Number.isInteger(err?.exitCode) ? err.exitCode : 1);
    }
  }
  const hostFlag = String(flags.host || 'antigravity');
  const hosts = hostFlag === 'all' ? [...INSTALLABLE_HOSTS] : hostFlag.split(',').map((s) => s.trim()).filter(Boolean);
  try {
    const notes = run({
      hosts,
      workspace: typeof flags.workspace === 'string' ? flags.workspace : '',
      uninstall: Boolean(flags.uninstall),
      forceReinstall: Boolean(flags['force-reinstall']),
      link: Boolean(flags.link),
      dryRun: Boolean(flags['dry-run']),
      stageOnly: Boolean(flags['stage-only']),
      out: typeof flags.out === 'string' ? flags.out : undefined,
    });
    console.log('');
    for (const n of notes) console.log(n);
  } catch (err) {
    console.error(`ERROR: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  }
}
