#!/usr/bin/env node
/**
 * Installs / uninstalls accept-paper-swarm for one or more hosts.
 *
 *   node scripts/install.mjs --host antigravity|claude-code|codex|gemini-cli|all [--workspace <dir>] [--uninstall]
 *                            [--dry-run] [--stage-only]
 *
 *   antigravity  copy plugin/ to ~/.gemini/config/plugins/<slug>  (or <ws>/.agents/plugins/<slug>)
 *   claude-code  build -> stage ~/.accept-paper-swarm/marketplaces/claude-code -> `claude plugin marketplace add|update`
 *                -> `claude plugin install|update <slug>@<slug>-local` (scope user, or project with --workspace)
 *   codex        build -> stage ~/.accept-paper-swarm/marketplaces/codex -> `codex plugin marketplace add|upgrade`
 *                -> `codex plugin add <slug>@<slug>-local`; role agents -> ~/.codex/agents (or <ws>/.codex/agents)
 *   gemini-cli   build -> stage ~/.accept-paper-swarm/marketplaces/gemini-cli -> `gemini extensions install <dir> --consent`
 *
 * `--stage-only` builds and stages but runs no host CLI (prints the commands to run by hand). `--dry-run` prints every
 * step without touching anything. Host CLI executables can be overridden with APS_CLAUDE_BIN / APS_CODEX_BIN /
 * APS_GEMINI_BIN (used by tests).
 */
import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { parseSafeFlags, PAPER_SWARM_ROLES } from '../plugin/hooks/lib-swarm-scope.mjs';
import { agentNameForRole, normalizeHost } from '../plugin/hooks/core/host-profile.mjs';
import { BUILDABLE_HOSTS, REPO_ROOT, PLUGIN_DIR, buildTargets, sourceMeta } from './build-targets.mjs';
import { validatePlugin } from './validate-plugin.mjs';

export const INSTALLABLE_HOSTS = Object.freeze(['antigravity', ...BUILDABLE_HOSTS]);

function home() {
  return process.env.USERPROFILE || process.env.HOME || os.homedir();
}

export function stagingRoot(host) {
  return path.join(home(), '.accept-paper-swarm', 'marketplaces', host);
}

const BIN_ENV = Object.freeze({ 'claude-code': 'APS_CLAUDE_BIN', codex: 'APS_CODEX_BIN', 'gemini-cli': 'APS_GEMINI_BIN' });
const BIN_DEFAULT = Object.freeze({ 'claude-code': 'claude', codex: 'codex', 'gemini-cli': 'gemini' });

function hostBin(host) {
  return process.env[BIN_ENV[host]] || BIN_DEFAULT[host];
}

function quoteWin(arg) {
  const s = String(arg);
  return /[\s"&|<>^()%!]/.test(s) ? `"${s.replace(/"/g, '\\"')}"` : s;
}

/** Runs a host CLI; npm `.cmd` shims on Windows need a shell, so arguments are quoted explicitly there. */
function runCli(ctx, bin, args, { cwd, allowFail = false } = {}) {
  const shown = [bin, ...args].map(quoteWin).join(' ');
  ctx.log(`$ ${shown}`);
  if (ctx.dryRun) return { status: 0, stdout: '', stderr: '' };
  const isWin = process.platform === 'win32';
  const isNodeScript = /\.(mjs|cjs|js)$/i.test(bin);
  const r = isNodeScript
    ? spawnSync(process.execPath, [bin, ...args], { cwd, encoding: 'utf8' })
    : isWin
      ? spawnSync(shown, { cwd, encoding: 'utf8', shell: true })
      : spawnSync(bin, args, { cwd, encoding: 'utf8' });
  if (r.error) {
    if (allowFail) return { status: 1, stdout: '', stderr: String(r.error.message) };
    throw new Error(`${bin}: ${r.error.message}`);
  }
  if (r.status !== 0 && !allowFail) {
    throw new Error(`command failed (${r.status}): ${shown}\n${(r.stderr || r.stdout || '').trim()}`);
  }
  return r;
}

function hasCli(ctx, host) {
  if (ctx.dryRun) return true;
  const bin = hostBin(host);
  if (/\.(mjs|cjs|js)$/i.test(bin)) return fs.existsSync(bin);
  const r = process.platform === 'win32'
    ? spawnSync(`${quoteWin(bin)} --version`, { encoding: 'utf8', shell: true })
    : spawnSync(bin, ['--version'], { encoding: 'utf8' });
  return !r.error && r.status === 0;
}

function parseJsonLoose(text) {
  try {
    return JSON.parse(String(text || '').trim());
  } catch {
    return null;
  }
}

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
  }
  return [`Antigravity: launch with  /swarm 启动 ${meta.slug} ...`];
}

function uninstallAntigravity(ctx, meta) {
  const dest = antigravityDest(ctx, meta.slug);
  ctx.log(`remove ${dest}`);
  if (!ctx.dryRun) fs.rmSync(dest, { recursive: true, force: true });
  return [`Antigravity: removed ${dest}`];
}

function marketplaceName(meta) {
  return `${meta.slug}-local`;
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
  if (ctx.stageOnly || !hasCli(ctx, 'claude-code')) {
    return ['Claude Code CLI not run. Install by hand:', ...manual.map((c) => `  ${c}`)];
  }
  const bin = hostBin('claude-code');
  const cwd = ctx.workspace || process.cwd();
  const mkts = parseJsonLoose(runCli(ctx, bin, ['plugin', 'marketplace', 'list', '--json'], { allowFail: true }).stdout) || [];
  if (Array.isArray(mkts) && mkts.some((m) => m && m.name === mkt)) runCli(ctx, bin, ['plugin', 'marketplace', 'update', mkt]);
  else runCli(ctx, bin, ['plugin', 'marketplace', 'add', dir]);
  const plugins = parseJsonLoose(runCli(ctx, bin, ['plugin', 'list', '--json'], { cwd, allowFail: true }).stdout) || [];
  const installed = Array.isArray(plugins) && plugins.some((p) => p && p.id === id && p.scope === scope);
  if (installed) runCli(ctx, bin, ['plugin', 'update', id, '--scope', scope], { cwd });
  else runCli(ctx, bin, ['plugin', 'install', id, '--scope', scope], { cwd });
  return [
    `Claude Code: installed ${id} (scope ${scope}).`,
    `  Start a NEW Claude Code session, then run  /${meta.slug}:start <模式与任务>  or ask for "accept-paper-swarm 模式 D ...".`,
  ];
}

function uninstallClaude(ctx, meta) {
  const mkt = marketplaceName(meta);
  const id = `${meta.slug}@${mkt}`;
  if (!ctx.stageOnly && hasCli(ctx, 'claude-code')) {
    const bin = hostBin('claude-code');
    const scope = ctx.workspace ? 'project' : 'user';
    runCli(ctx, bin, ['plugin', 'uninstall', id, '--scope', scope], { cwd: ctx.workspace || process.cwd(), allowFail: true });
    runCli(ctx, bin, ['plugin', 'marketplace', 'remove', mkt], { allowFail: true });
  }
  const dir = stagingRoot('claude-code');
  ctx.log(`remove ${dir}`);
  if (!ctx.dryRun) fs.rmSync(dir, { recursive: true, force: true });
  return [`Claude Code: uninstalled ${id}`];
}

function codexAgentsDir(ctx) {
  return ctx.workspace ? path.join(ctx.workspace, '.codex', 'agents') : path.join(process.env.CODEX_HOME || path.join(home(), '.codex'), 'agents');
}

function codexWorkspaceHooks(ctx, dir, meta, action) {
  const cli = path.join(dir, meta.slug, 'hooks', 'aps-runtime-cli.mjs');
  if (!ctx.workspace) return [];
  ctx.log(`${action} Codex workspace hooks in ${path.join(ctx.workspace, '.codex', 'hooks.json')}`);
  if (ctx.dryRun) return [];
  const r = spawnSync(process.execPath, [cli, 'workspace-hooks', action, '--cwd', ctx.workspace], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`workspace-hooks ${action} failed: ${(r.stderr || r.stdout || '').trim()}`);
  return [];
}

function installCodex(ctx, meta) {
  const dir = stage(ctx, 'codex');
  const mkt = marketplaceName(meta);
  const id = `${meta.slug}@${mkt}`;
  const agentsDir = codexAgentsDir(ctx);
  ctx.log(`copy ${PAPER_SWARM_ROLES.length} role agents -> ${agentsDir}`);
  if (!ctx.dryRun) {
    fs.mkdirSync(agentsDir, { recursive: true });
    for (const role of PAPER_SWARM_ROLES) {
      const f = `${agentNameForRole(role)}.toml`;
      fs.copyFileSync(path.join(dir, meta.slug, 'codex-agents', f), path.join(agentsDir, f));
    }
  }
  codexWorkspaceHooks(ctx, dir, meta, 'install');
  const hooksCli = `node "${path.join(dir, meta.slug, 'hooks', 'aps-runtime-cli.mjs')}" workspace-hooks install --cwd "<paper-workspace>"`;
  const manual = [`codex plugin marketplace add "${dir}"`, `codex plugin add ${id}`];
  const notes = ctx.workspace
    ? [
        `  Guards installed in ${path.join(ctx.workspace, '.codex', 'hooks.json')}. Codex loads them only in a trusted project:`,
        '  trust the folder when Codex asks (headless: codex exec --trust) and approve the hooks once via /hooks',
        '  (headless: --dangerously-bypass-hook-trust).',
      ]
    : [
        '  Codex CLI ignores hooks bundled in plugins. Install the zero-trust guards into each paper workspace:',
        `    node scripts/install.mjs --host codex --workspace <paper-workspace>   (or: ${hooksCli})`,
      ];
  notes.push('  Role subagents use Codex multi-agent support ([agents] enabled = true in ~/.codex/config.toml).');
  if (ctx.stageOnly || !hasCli(ctx, 'codex')) {
    return ['Codex CLI not run. Install by hand:', ...manual.map((c) => `  ${c}`), ...notes];
  }
  const bin = hostBin('codex');
  const add = runCli(ctx, bin, ['plugin', 'marketplace', 'add', dir], { allowFail: true });
  if (add.status !== 0) runCli(ctx, bin, ['plugin', 'marketplace', 'upgrade', mkt], { allowFail: true });
  const added = runCli(ctx, bin, ['plugin', 'add', id], { allowFail: true });
  if (added.status !== 0) {
    return [`Codex: plugin add failed: ${(added.stderr || added.stdout || '').trim()}`, 'Install by hand:', ...manual.map((c) => `  ${c}`), ...notes];
  }
  return [`Codex: installed ${id}; role agents in ${agentsDir}.`, ...notes];
}

function uninstallCodex(ctx, meta) {
  const mkt = marketplaceName(meta);
  const dir = stagingRoot('codex');
  if (ctx.workspace && fs.existsSync(path.join(dir, meta.slug, 'hooks', 'aps-runtime-cli.mjs'))) codexWorkspaceHooks(ctx, dir, meta, 'remove');
  if (!ctx.stageOnly && hasCli(ctx, 'codex')) {
    const bin = hostBin('codex');
    runCli(ctx, bin, ['plugin', 'remove', `${meta.slug}@${mkt}`], { allowFail: true });
    runCli(ctx, bin, ['plugin', 'marketplace', 'remove', mkt], { allowFail: true });
  }
  const agentsDir = codexAgentsDir(ctx);
  for (const role of PAPER_SWARM_ROLES) {
    const f = path.join(agentsDir, `${agentNameForRole(role)}.toml`);
    ctx.log(`remove ${f}`);
    if (!ctx.dryRun) fs.rmSync(f, { force: true });
  }
  if (!ctx.dryRun) fs.rmSync(dir, { recursive: true, force: true });
  return [`Codex: uninstalled ${meta.slug}@${mkt} and its role agents`];
}

function installGemini(ctx, meta) {
  const dir = stage(ctx, 'gemini-cli');
  const ext = path.join(dir, meta.slug);
  const manual = [`gemini extensions install "${ext}" --consent`];
  if (ctx.stageOnly || !hasCli(ctx, 'gemini-cli')) {
    return ['Gemini CLI not run. Install by hand:', ...manual.map((c) => `  ${c}`)];
  }
  const bin = hostBin('gemini-cli');
  runCli(ctx, bin, ['extensions', 'uninstall', meta.slug], { allowFail: true });
  const r = runCli(ctx, bin, ['extensions', 'install', ext, '--consent'], { allowFail: true });
  if (r.status !== 0) {
    return [`Gemini CLI: install failed: ${(r.stderr || r.stdout || '').trim()}`, 'Install by hand:', ...manual.map((c) => `  ${c}`)];
  }
  return [`Gemini CLI: installed extension ${meta.slug}. Start gemini and run /${meta.slug} <模式与任务>.`];
}

function uninstallGemini(ctx, meta) {
  if (!ctx.stageOnly && hasCli(ctx, 'gemini-cli')) runCli(ctx, hostBin('gemini-cli'), ['extensions', 'uninstall', meta.slug], { allowFail: true });
  const dir = stagingRoot('gemini-cli');
  if (!ctx.dryRun) fs.rmSync(dir, { recursive: true, force: true });
  return [`Gemini CLI: uninstalled extension ${meta.slug}`];
}

const INSTALLERS = Object.freeze({
  antigravity: [installAntigravity, uninstallAntigravity],
  'claude-code': [installClaude, uninstallClaude],
  codex: [installCodex, uninstallCodex],
  'gemini-cli': [installGemini, uninstallGemini],
});

export function run({ hosts, workspace = '', uninstall = false, dryRun = false, stageOnly = false, out, log = console.log } = {}) {
  const meta = sourceMeta();
  const ctx = {
    workspace: workspace ? path.resolve(workspace) : '',
    dryRun,
    stageOnly,
    out: path.resolve(out || path.join(REPO_ROOT, 'dist')),
    log,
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
  return notes;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename);
if (isMain) {
  const flags = parseSafeFlags(process.argv.slice(2));
  const hostFlag = String(flags.host || 'antigravity');
  const hosts = hostFlag === 'all' ? [...INSTALLABLE_HOSTS] : hostFlag.split(',').map((s) => s.trim()).filter(Boolean);
  try {
    const notes = run({
      hosts,
      workspace: typeof flags.workspace === 'string' ? flags.workspace : '',
      uninstall: Boolean(flags.uninstall),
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
