#!/usr/bin/env node
/**
 * aps-swarm: host-neutral orchestrator that drives accept-paper-swarm roles as headless workers in Claude Code,
 * OpenAI Codex CLI or Gemini CLI (mixable per role).
 *
 *   aps-swarm doctor --worker claude-code|codex|gemini-cli [--quick] [--keep] [--timeout <s>]
 *                    [--model <m>] [--permission-mode <mode>] [--max-budget-usd <n>] [--effort <lvl>]
 *                    [--plugin-dir <dir>] [--profile <name>]
 *   aps-swarm run --mode bib-audit --cwd <ws> --bib <refs.bib> [--tex <main.tex|dir>]
 *                 [--worker <id>] [--route route.json] [--model <m>] [--permission-mode <mode>]
 *                 [--max-budget-usd <n>] [--effort <lvl>] [--plugin-dir <dir>] [--profile <name>]
 *                 [--max-parallel N] [--max-gate-retries N] [--max-revise-rounds N] [--timeout <s>]
 *                 [--upgrade-preprints auto|suggest] [--install-codex-hooks] [--yes]
 *
 * route.json v1: { "default": "claude-code", "roles": { "lit-checker": "codex" } }
 * route.json v2: { "version": 2, "providers": { ... }, "default": "claude-code" | { "worker": "...", "model": "...", "env": {...} },
 *                  "roles": { "lit-checker": { "worker": "codex", "model": "...", "profile": "...", "provider": "...", "env": {...} } } }
 * Exit codes: 0 success, 1 run/doctor failure, 2 bad arguments.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as readline from 'node:readline/promises';
import { FORBIDDEN_OBJECT_KEYS, isPlainObject, parseSafeFlags } from '../plugin/hooks/lib-swarm-scope.mjs';
import { inspectSelfUpdateCacheForDoctor } from '../plugin/hooks/lib-self-update.mjs';
import { recordUnexpectedCliException } from '../plugin/hooks/lib-swarm-diagnostics.mjs';
import { runBibAudit } from './lib/bib-audit.mjs';
import { doctor, doctorReportFile } from './lib/doctor.mjs';
import { WORKERS, getWorker } from './lib/workers.mjs';

export const MODES = Object.freeze(['bib-audit']);

class UsageError extends Error {}

export function defaultPluginRoot() {
  return process.env.APS_PLUGIN_ROOT ? path.resolve(process.env.APS_PLUGIN_ROOT) : path.resolve(import.meta.dirname, '..', 'plugin');
}

function sanitizeEnvMap(raw, label) {
  if (raw === undefined || raw === null) return undefined;
  if (!isPlainObject(raw)) throw new UsageError(`${label}: env must be an object`);
  const out = {};
  for (const [k, v] of Object.entries(raw)) {
    if (FORBIDDEN_OBJECT_KEYS.has(k) || !k.trim()) continue;
    if (v === undefined || v === null) continue;
    out[k] = String(v);
  }
  return Object.keys(out).length ? out : undefined;
}

function normalizeRouteSpec(raw, label, providers) {
  if (typeof raw === 'string') {
    const w = getWorker(raw);
    if (!w) throw new UsageError(`${label} uses unknown worker "${raw}"`);
    return { worker: w.id };
  }
  if (!isPlainObject(raw)) throw new UsageError(`${label} must be a worker name or configuration object`);
  const wName = typeof raw.worker === 'string' ? raw.worker : '';
  const w = getWorker(wName);
  if (!w) throw new UsageError(`${label} uses unknown worker "${wName}"`);
  const cfg = { worker: w.id };
  if (raw.model !== undefined && raw.model !== null && raw.model !== '') cfg.model = String(raw.model);
  if (raw.permissionMode !== undefined && raw.permissionMode !== null && raw.permissionMode !== '') cfg.permissionMode = String(raw.permissionMode);
  else if (raw.permission !== undefined && raw.permission !== null && raw.permission !== '') cfg.permissionMode = String(raw.permission);
  if (raw.maxBudgetUsd !== undefined && raw.maxBudgetUsd !== null && raw.maxBudgetUsd !== '') {
    const n = Number(raw.maxBudgetUsd);
    if (!(n > 0)) throw new UsageError(`${label}: maxBudgetUsd must be a positive number`);
    cfg.maxBudgetUsd = n;
  }
  if (raw.effort !== undefined && raw.effort !== null && raw.effort !== '') cfg.effort = String(raw.effort);
  if (raw.pluginDir !== undefined) cfg.pluginDir = raw.pluginDir;
  if (raw.disallowedTools !== undefined) cfg.disallowedTools = raw.disallowedTools;
  if (raw.profile !== undefined && raw.profile !== null && raw.profile !== '') cfg.profile = String(raw.profile);
  if (raw.networkAccess !== undefined) cfg.networkAccess = Boolean(raw.networkAccess);
  if (raw.configOverrides !== undefined) cfg.configOverrides = raw.configOverrides;
  if (raw.extension !== undefined) cfg.extension = raw.extension;
  if (typeof raw.provider === 'string' && raw.provider.trim()) {
    const pid = raw.provider.trim();
    if (!Object.hasOwn(providers, pid)) throw new UsageError(`${label}: unknown provider "${pid}"`);
    cfg.provider = { id: pid, ...providers[pid] };
  } else if (isPlainObject(raw.provider)) {
    cfg.provider = { ...raw.provider };
  }
  const envMap = sanitizeEnvMap(raw.env, label);
  if (envMap) cfg.env = envMap;
  return cfg;
}

export function loadRoute(file) {
  if (!file) return { version: 1, default: '', defaultConfig: null, roles: {}, roleConfigs: {}, providers: {} };
  let j;
  try {
    j = JSON.parse(fs.readFileSync(path.resolve(file), 'utf8'));
  } catch (err) {
    throw new UsageError(`--route: cannot read ${file} (${err.message})`);
  }
  if (!isPlainObject(j)) throw new UsageError(`--route: ${file} must contain a JSON object`);

  const providers = {};
  if (isPlainObject(j.providers)) {
    for (const [k, v] of Object.entries(j.providers)) {
      if (FORBIDDEN_OBJECT_KEYS.has(k) || !isPlainObject(v)) continue;
      providers[k] = { ...v };
    }
  }

  let defaultWorker = '';
  let defaultConfig = null;
  if (j.default !== undefined && j.default !== null && j.default !== '') {
    defaultConfig = normalizeRouteSpec(j.default, '--route: default', providers);
    defaultWorker = defaultConfig.worker;
  }

  const rawRoles = isPlainObject(j.roles) ? j.roles : {};
  const roles = {};
  const roleConfigs = {};
  for (const [role, spec] of Object.entries(rawRoles)) {
    if (FORBIDDEN_OBJECT_KEYS.has(role)) continue;
    const cfg = normalizeRouteSpec(spec, `--route: role "${role}"`, providers);
    roles[role] = cfg.worker;
    roleConfigs[role] = cfg;
  }

  return {
    version: Number(j.version) || (Object.keys(providers).length > 0 ? 2 : 1),
    default: defaultWorker,
    defaultConfig,
    roles,
    roleConfigs,
    providers,
  };
}

async function confirm(question) {
  if (!process.stdin.isTTY || !process.stdout.isTTY) return true;
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    const a = (await rl.question(`${question} [Y/n] `)).trim().toLowerCase();
    return a === '' || a === 'y' || a === 'yes';
  } finally {
    rl.close();
  }
}

function formatOrchestratorUpdateCacheLine(pluginDir, env = process.env) {
  try {
    const info = inspectSelfUpdateCacheForDoctor({ env, pluginDir });
    if (!info || typeof info !== 'object') return '';
    const ver =
      typeof info.installedVersion === 'string' && info.installedVersion.trim() ? info.installedVersion.trim() : '1.8.0';
    const state = typeof info.state === 'string' && info.state.trim() ? info.state.trim() : 'UNCHECKED';
    const localShort =
      typeof info.installedCommitSha === 'string' && info.installedCommitSha.trim()
        ? info.installedCommitSha.trim().slice(0, 7)
        : '';
    const remoteShort =
      typeof info.remoteCommitSha === 'string' && info.remoteCommitSha.trim()
        ? info.remoteCommitSha.trim().slice(0, 7)
        : '';
    if (state === 'UPDATE_CACHED') {
      const shaSpan =
        localShort && remoteShort ? ` (${localShort} -> ${remoteShort})` : remoteShort ? ` (${remoteShort})` : '';
      const fixCmd =
        typeof info.fix === 'string' && info.fix.trim()
          ? info.fix.trim()
          : 'node plugin/hooks/aps-runtime-cli.mjs update upgrade';
      return `[aps-swarm v${ver}] update-cache: ${state}${shaSpan} — run "${fixCmd}" to update`;
    }
    const shaTag = localShort ? ` (${localShort})` : '';
    return `[aps-swarm v${ver}] update-cache: ${state}${shaTag}`;
  } catch {
    return '';
  }
}

export async function main(argv = process.argv.slice(2)) {
  const flags = parseSafeFlags(argv);
  const [cmd] = flags._;
  const log = (s) => process.stdout.write(`${s}\n`);
  const pluginRoot = flags['plugin-root'] ? path.resolve(String(flags['plugin-root'])) : defaultPluginRoot();
  const timeoutMs = flags.timeout ? Number(flags.timeout) * 1000 : undefined;
  if (flags.timeout && !(timeoutMs > 0)) throw new UsageError('--timeout must be a positive number of seconds');
  const maxBudgetUsd = flags['max-budget-usd'] !== undefined ? Number(flags['max-budget-usd']) : undefined;
  if (flags['max-budget-usd'] !== undefined && !(maxBudgetUsd > 0)) {
    throw new UsageError('--max-budget-usd must be a positive number');
  }
  const sharedWorkerFlags = {
    model: flags.model ? String(flags.model) : undefined,
    permissionMode: flags['permission-mode'] ? String(flags['permission-mode']) : undefined,
    maxBudgetUsd,
    effort: flags.effort ? String(flags.effort) : undefined,
    pluginDir: flags['plugin-dir'] ? path.resolve(String(flags['plugin-dir'])) : undefined,
    profile: flags.profile ? String(flags.profile) : undefined,
  };

  if (cmd === 'doctor') {
    const ids = flags.worker === 'all' || !flags.worker ? Object.keys(WORKERS) : String(flags.worker).split(',');
    const workers = ids.map((id) => {
      const w = getWorker(id);
      if (!w) throw new UsageError(`unknown worker "${id}" (expected ${Object.keys(WORKERS).join(', ')}, all)`);
      return w;
    });
    const cacheLine = formatOrchestratorUpdateCacheLine(pluginRoot);
    if (cacheLine) log(cacheLine);
    let allOk = true;
    for (const w of workers) {
      log(`doctor ${w.id} (${w.label})`);
      const report = await doctor({
        worker: w.id,
        pluginRoot,
        quick: Boolean(flags.quick),
        keep: Boolean(flags.keep),
        timeoutMs,
        ...sharedWorkerFlags,
        log,
      });
      log(`  -> ${report.ok ? 'READY' : 'NOT READY'} (${report.file})`);
      allOk = allOk && report.ok;
    }
    return allOk ? 0 : 1;
  }

  if (cmd === 'run') {
    const mode = String(flags.mode || '');
    if (!MODES.includes(mode)) throw new UsageError(`--mode must be one of: ${MODES.join(', ')} (Modes A/B/C/E: use the native plugin in a host CLI)`);
    if (!flags.cwd || !flags.bib) throw new UsageError('run --mode bib-audit requires --cwd <workspace> and --bib <file>');
    const upgradePreprints = flags['upgrade-preprints'] ? String(flags['upgrade-preprints']).trim().toLowerCase() : 'auto';
    if (upgradePreprints !== 'auto' && upgradePreprints !== 'suggest') {
      throw new UsageError(`--upgrade-preprints must be "auto" or "suggest" (got "${flags['upgrade-preprints']}")`);
    }
    const route = loadRoute(flags.route ? String(flags.route) : '');
    const worker = String(flags.worker || route.default || 'claude-code');
    if (!getWorker(worker)) throw new UsageError(`unknown --worker "${worker}"`);
    const cacheLine = formatOrchestratorUpdateCacheLine(pluginRoot);
    if (cacheLine) log(cacheLine);
    for (const id of new Set([worker, ...Object.values(route.roles)])) {
      const f = doctorReportFile(getWorker(id).id);
      if (!fs.existsSync(f)) log(`note: no doctor report for ${getWorker(id).id}; run \`aps-swarm doctor --worker ${getWorker(id).id}\` to verify it first`);
    }
    if (!flags.yes && !(await confirm(`aps-swarm will audit ${flags.bib} and, on VERDICT: PASS, rewrite it in place (backup ${flags.bib}.bak). Continue?`))) {
      log('aborted');
      return 1;
    }
    log(`aps-swarm run bib-audit (default worker ${getWorker(worker).id})`);
    const summary = await runBibAudit({
      cwd: String(flags.cwd),
      bib: String(flags.bib),
      tex: flags.tex ? String(flags.tex) : '',
      pluginRoot,
      worker,
      route: route.roles,
      roleConfigs: route.roleConfigs,
      defaultConfig: route.defaultConfig,
      ...sharedWorkerFlags,
      maxParallel: flags['max-parallel'] ? Number(flags['max-parallel']) : 4,
      maxGateRetries: flags['max-gate-retries'] !== undefined ? Number(flags['max-gate-retries']) : 2,
      maxReviseRounds: flags['max-revise-rounds'] !== undefined ? Number(flags['max-revise-rounds']) : 2,
      timeoutMs,
      upgradePreprints,
      installCodexHooks: Boolean(flags['install-codex-hooks']),
      log,
    });
    log('');
    const warned = summary.ok && (summary.finalAudit?.warnings?.length || summary.hardViolations || summary.softViolations);
    log(`[${summary.ok ? (warned ? 'done with warnings' : 'done') : 'failed'}] bib-audit ${summary.verdict ? `VERDICT: ${summary.verdict}` : ''}${summary.error ? ` - ${summary.error}` : ''}`);
    if (summary.finalAudit?.warnings?.length) log(`final bib-audit: ${summary.finalAudit.warnings.length} warning(s) on the rewritten .bib - review them (see summary.json)`);
    if (summary.report) log(`report:  ${summary.report}`);
    log(`summary: ${summary.logDir}/summary.json${summary.costUsd ? `  (cost ~$${summary.costUsd.toFixed(2)})` : ''}`);
    return summary.ok ? 0 : 1;
  }

  log('Usage: aps-swarm doctor --worker <claude-code|codex|gemini-cli|all> [--quick] | aps-swarm run --mode bib-audit --cwd <ws> --bib <file> [--tex <file>] [--worker <id>] [--route route.json] [--yes]');
  return cmd ? 2 : 0;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename);
if (isMain) {
  main()
    .then((code) => {
      process.exitCode = code;
    })
    .catch((err) => {
      if (!(err instanceof UsageError)) {
        recordUnexpectedCliException(process.cwd(), 'aps-swarm.mjs', err);
      }
      process.stderr.write(`${err instanceof Error ? err.message : String(err)}\n`);
      process.exitCode = err instanceof UsageError ? 2 : 1;
    });
}
