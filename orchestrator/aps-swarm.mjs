#!/usr/bin/env node
/**
 * aps-swarm: host-neutral orchestrator that drives accept-paper-swarm roles as headless workers in Claude Code,
 * OpenAI Codex CLI or Gemini CLI (mixable per role).
 *
 *   aps-swarm doctor --worker claude-code|codex|gemini-cli [--quick] [--keep] [--timeout <s>]
 *   aps-swarm run --mode bib-audit --cwd <ws> --bib <refs.bib> [--tex <main.tex|dir>]
 *                 [--worker <id>] [--route route.json] [--max-parallel N] [--max-gate-retries N]
 *                 [--max-revise-rounds N] [--timeout <s>] [--upgrade-preprints auto|suggest]
 *                 [--install-codex-hooks] [--yes]
 *
 * route.json: { "default": "claude-code", "roles": { "lit-checker": "codex" } }
 * Exit codes: 0 success, 1 run/doctor failure, 2 bad arguments.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as readline from 'node:readline/promises';
import { parseSafeFlags } from '../plugin/hooks/lib-swarm-scope.mjs';
import { runBibAudit } from './lib/bib-audit.mjs';
import { doctor, doctorReportFile } from './lib/doctor.mjs';
import { WORKERS, getWorker } from './lib/workers.mjs';

export const MODES = Object.freeze(['bib-audit']);

class UsageError extends Error {}

export function defaultPluginRoot() {
  return process.env.APS_PLUGIN_ROOT ? path.resolve(process.env.APS_PLUGIN_ROOT) : path.resolve(import.meta.dirname, '..', 'plugin');
}

export function loadRoute(file) {
  if (!file) return { default: '', roles: {} };
  let j;
  try {
    j = JSON.parse(fs.readFileSync(path.resolve(file), 'utf8'));
  } catch (err) {
    throw new UsageError(`--route: cannot read ${file} (${err.message})`);
  }
  const roles = j && typeof j.roles === 'object' && j.roles ? j.roles : {};
  for (const [role, w] of Object.entries(roles)) {
    if (!getWorker(w)) throw new UsageError(`--route: role "${role}" uses unknown worker "${w}"`);
  }
  if (j.default && !getWorker(j.default)) throw new UsageError(`--route: unknown default worker "${j.default}"`);
  return { default: j.default || '', roles };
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

export async function main(argv = process.argv.slice(2)) {
  const flags = parseSafeFlags(argv);
  const [cmd] = flags._;
  const log = (s) => process.stdout.write(`${s}\n`);
  const pluginRoot = flags['plugin-root'] ? path.resolve(String(flags['plugin-root'])) : defaultPluginRoot();
  const timeoutMs = flags.timeout ? Number(flags.timeout) * 1000 : undefined;
  if (flags.timeout && !(timeoutMs > 0)) throw new UsageError('--timeout must be a positive number of seconds');

  if (cmd === 'doctor') {
    const ids = flags.worker === 'all' || !flags.worker ? Object.keys(WORKERS) : String(flags.worker).split(',');
    let allOk = true;
    for (const id of ids) {
      const w = getWorker(id);
      if (!w) throw new UsageError(`unknown worker "${id}" (expected ${Object.keys(WORKERS).join(', ')}, all)`);
      log(`doctor ${w.id} (${w.label})`);
      const report = await doctor({ worker: w.id, pluginRoot, quick: Boolean(flags.quick), keep: Boolean(flags.keep), timeoutMs, log });
      log(`  -> ${report.ok ? 'READY' : 'NOT READY'} (${report.file})`);
      allOk = allOk && report.ok;
    }
    return allOk ? 0 : 1;
  }

  if (cmd === 'run') {
    const mode = String(flags.mode || '');
    if (!MODES.includes(mode)) throw new UsageError(`--mode must be one of: ${MODES.join(', ')} (Modes A/B/C/E: use the native plugin in a host CLI)`);
    if (!flags.cwd || !flags.bib) throw new UsageError('run --mode bib-audit requires --cwd <workspace> and --bib <file>');
    const route = loadRoute(flags.route ? String(flags.route) : '');
    const worker = String(flags.worker || route.default || 'claude-code');
    if (!getWorker(worker)) throw new UsageError(`unknown --worker "${worker}"`);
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
      maxParallel: flags['max-parallel'] ? Number(flags['max-parallel']) : 4,
      maxGateRetries: flags['max-gate-retries'] !== undefined ? Number(flags['max-gate-retries']) : 2,
      maxReviseRounds: flags['max-revise-rounds'] !== undefined ? Number(flags['max-revise-rounds']) : 2,
      timeoutMs,
      upgradePreprints: flags['upgrade-preprints'] ? String(flags['upgrade-preprints']) : 'auto',
      installCodexHooks: Boolean(flags['install-codex-hooks']),
      log,
    });
    log('');
    const warned = summary.ok && (summary.finalAudit?.warnings?.length || summary.hardViolations);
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
  main().then(
    (code) => {
      process.exitCode = code;
    },
    (err) => {
      process.stderr.write(`${err instanceof Error ? err.message : String(err)}\n`);
      process.exitCode = err instanceof UsageError ? 2 : 1;
    }
  );
}
