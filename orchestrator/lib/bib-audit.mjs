/**
 * aps-swarm Mode D (bib-audit) pipeline: the coordinator's §3.3 flow, driven deterministically.
 *
 *   init-workspace + citation-map -> run start
 *   wave 1: lit-researcher-1..K (parallel, brief #7B + shard task line)  -> role-gate (resume on block) -> audit
 *   wave 2: lit-checker (brief #8B)                                       -> role-gate -> audit
 *           VERDICT: REVISE -> resume the named lit-researcher shards with the report -> re-check (bounded rounds)
 *   VERDICT: PASS -> bib-canonicalize back into the user's .bib (--backup --preserve-keys --preserve-order)
 *   run stop + summary (work/.aps-swarm/<run>/summary.json)
 */
import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { alignUpgradePreprints, extractBriefTemplate, extractCommonDiscipline, fillBrief, headlessProtocol, reworkPrompt } from './briefs.mjs';
import { mapLimit } from './proc.mjs';
import { getWorker, runWorker } from './workers.mjs';

const VERDICT_RE = /VERDICT:\s*(PASS|REVISE)\b/gi;

function lastVerdict(text) {
  let m;
  let last = null;
  const re = new RegExp(VERDICT_RE.source, 'gi');
  while ((m = re.exec(String(text || ''))) !== null) last = m[1].toUpperCase();
  return last;
}

function nodeCli(script, args, { cwd, env }) {
  const r = spawnSync(process.execPath, [script, ...args], { cwd, env, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, windowsHide: true });
  let json = null;
  try {
    json = JSON.parse(String(r.stdout || '').trim());
  } catch {
    json = null;
  }
  return { status: r.status, stdout: r.stdout, stderr: r.stderr, json };
}

function stamp() {
  return new Date().toISOString().replace(/[:.]/g, '-');
}

function routeEntryToConfig(entry) {
  if (!entry) return {};
  if (typeof entry === 'string') return { worker: entry };
  if (typeof entry === 'object') return entry;
  return {};
}

/**
 * Runs Mode D. Returns the summary object (also written to `<logDir>/summary.json`).
 * Options: cwd, bib, tex, pluginRoot, worker (default worker id), route ({ role: workerId | routeConfig }),
 * roleConfigs, defaultConfig, maxParallel, maxGateRetries, maxReviseRounds, timeoutMs,
 * upgradePreprints ('auto'|'suggest'), installCodexHooks, model, permissionMode, maxBudgetUsd, effort,
 * pluginDir, profile, log(fn).
 */
export async function runBibAudit(opts) {
  const log = opts.log || (() => {});
  const cwd = path.resolve(opts.cwd);
  const pluginRoot = path.resolve(opts.pluginRoot);
  const paperCli = path.join(pluginRoot, 'hooks', 'paper-tools-cli.mjs');
  const aps = path.join(pluginRoot, 'hooks', 'aps-runtime-cli.mjs');
  const env = { ...process.env, ...(opts.env || {}) };
  delete env.APS_ROLE;
  const bibRel = path.relative(cwd, path.resolve(cwd, opts.bib)).split(path.sep).join('/');
  if (!fs.existsSync(path.join(cwd, ...bibRel.split('/')))) throw new Error(`--bib not found: ${opts.bib}`);
  const texRel = opts.tex ? path.relative(cwd, path.resolve(cwd, opts.tex)).split(path.sep).join('/') : '';
  const upgradePreprints = opts.upgradePreprints === 'suggest' ? 'suggest' : 'auto';

  const cliOverrides = {
    ...(opts.model ? { model: opts.model } : {}),
    ...(opts.permissionMode ? { permissionMode: opts.permissionMode } : {}),
    ...(opts.maxBudgetUsd !== undefined && opts.maxBudgetUsd !== null ? { maxBudgetUsd: opts.maxBudgetUsd } : {}),
    ...(opts.effort ? { effort: opts.effort } : {}),
    ...(opts.pluginDir !== undefined ? { pluginDir: opts.pluginDir } : {}),
    ...(opts.profile ? { profile: opts.profile } : {}),
  };

  const configFor = (role) => {
    const baseRole = role.replace(/-\d+$/, '');
    const defCfg = routeEntryToConfig(opts.defaultConfig);
    const rCfg = routeEntryToConfig(
      (opts.roleConfigs && (opts.roleConfigs[role] || opts.roleConfigs[baseRole])) ||
      (opts.route && (opts.route[role] || opts.route[baseRole]))
    );
    const mergedEnv = {
      ...(defCfg.env && typeof defCfg.env === 'object' ? defCfg.env : {}),
      ...(rCfg.env && typeof rCfg.env === 'object' ? rCfg.env : {}),
    };
    const merged = {
      ...defCfg,
      ...rCfg,
      ...cliOverrides,
      worker: rCfg.worker || opts.worker || defCfg.worker || 'claude-code',
      ...(Object.keys(mergedEnv).length > 0 ? { extraEnv: mergedEnv } : {}),
    };
    return merged;
  };

  const workerFor = (role) => getWorker(configFor(role).worker);
  const maxGateRetries = opts.maxGateRetries ?? 2;
  const maxReviseRounds = opts.maxReviseRounds ?? 2;
  const runId = stamp();
  const logDir = path.join(cwd, 'work', '.aps-swarm', `bib-audit-${runId}`);
  fs.mkdirSync(logDir, { recursive: true });
  const summary = {
    mode: 'bib-audit',
    runId,
    cwd,
    bib: bibRel,
    tex: texRel || null,
    upgradePreprints,
    startedAt: new Date().toISOString(),
    steps: [],
    audits: [],
    ok: false,
  };
  const record = (step) => {
    summary.steps.push(step);
    log(`  ${step.role} [${step.worker}] ${step.ok ? 'PASS' : 'BLOCK'}${step.status ? ` ${step.status}` : ''} (turns=${step.turns}, ${Math.round(step.durationMs / 1000)}s)${step.error ? ` - ${step.error}` : ''}`);
  };

  // --- Step 0: workspace + citation map -------------------------------------------------------------
  log(`init-workspace + citation-map (${bibRel}${texRel ? ` / ${texRel}` : ''})`);
  const init = nodeCli(paperCli, ['init-workspace', '--cwd', cwd], { cwd, env });
  if (init.status !== 0) throw new Error(`init-workspace failed: ${init.stderr || init.stdout}`);
  const cmArgs = ['citation-map', '--cwd', cwd, '--bib', bibRel, '--out-dir', 'work/04-literature', '--context-sentences', '2', '--dominance-threshold', '0.6', '--batch-size', String(opts.batchSize || 15), '--pretty'];
  if (texRel) cmArgs.push('--tex', texRel);
  const cm = nodeCli(paperCli, cmArgs, { cwd, env });
  if (cm.status !== 0) throw new Error(`citation-map failed: ${cm.stderr || cm.stdout}`);
  const map = JSON.parse(fs.readFileSync(path.join(cwd, 'work', '04-literature', 'citation-map.json'), 'utf8'));
  const shards = Array.isArray(map.shards) && map.shards.length ? map.shards : [{ shardId: 'lit-researcher-1', keys: Object.keys(map.byKey || {}), preprintKeys: [], mustReadFullTextKeys: [] }];
  summary.entries = map.entryCount;
  summary.shards = shards.map((s) => ({ id: s.shardId, keys: s.keys.length }));
  log(`${map.entryCount} entries -> ${shards.length} lit-researcher shard(s)`);

  const allConfiguredWorkers = [
    opts.worker,
    routeEntryToConfig(opts.defaultConfig).worker,
    ...Object.values(opts.route || {}).map((v) => routeEntryToConfig(v).worker),
    ...Object.values(opts.roleConfigs || {}).map((v) => routeEntryToConfig(v).worker),
  ].filter(Boolean);
  if (opts.installCodexHooks && allConfiguredWorkers.some((w) => getWorker(w)?.id === 'codex')) {
    const r = nodeCli(aps, ['workspace-hooks', 'install', '--cwd', cwd, '--host', 'codex'], { cwd, env });
    log(r.status === 0 ? 'codex workspace hooks installed' : `codex workspace hooks failed: ${r.stderr}`);
  }

  const hostOf = (role) => workerFor(role).id;
  nodeCli(aps, ['run', 'start', '--cwd', cwd, '--host', hostOf('lit-researcher'), '--mode', 'bib-audit'], { cwd, env });

  const registeredSessions = new Set();
  const registerSession = (sessionId, role, host) => {
    if (host !== 'gemini-cli' || !sessionId) return;
    registeredSessions.add(sessionId);
    nodeCli(aps, ['register-session', '--session-id', sessionId, '--role', role, '--host', host], { cwd, env });
  };

  const fill = (tmpl, extra) =>
    fillBrief(tmpl, {
      'plugin-root': pluginRoot,
      'project-cwd': cwd,
      '用户原.bib路径': bibRel,
      '主.tex或目录，或无正文': texRel || '无正文',
      K: String(shards.length),
      ...extra,
    });

  async function runRole({ role, prompt, resumeId = '', turnTag }) {
    const cfg = configFor(role);
    const worker = getWorker(cfg.worker);
    let turns = 0;
    let res = null;
    let gate = null;
    let session = resumeId;
    let input = prompt;
    const started = Date.now();
    while (turns <= maxGateRetries) {
      turns += 1;
      res = await runWorker({
        worker,
        prompt: input,
        cwd,
        role,
        resumeId: session,
        model: cfg.model,
        permission: cfg.permission,
        permissionMode: cfg.permissionMode,
        maxBudgetUsd: cfg.maxBudgetUsd,
        effort: cfg.effort,
        pluginDir: cfg.pluginDir,
        disallowedTools: cfg.disallowedTools,
        networkAccess: cfg.networkAccess,
        profile: cfg.profile,
        configOverrides: cfg.configOverrides,
        provider: cfg.provider,
        extension: cfg.extension,
        extraEnv: cfg.extraEnv,
        env,
        logDir,
        logName: `${role}-${turnTag}-t${turns}`,
        timeoutMs: opts.timeoutMs,
        registerSession,
      });
      session = res.sessionId || session;
      if (!res.ok) break;
      const finalFile = path.join(logDir, `${role}-${turnTag}-t${turns}.final.txt`);
      fs.writeFileSync(finalFile, res.text || '', 'utf8');
      const g = nodeCli(aps, ['role-gate', '--cwd', cwd, '--role', role, '--text-file', finalFile, '--json'], { cwd, env });
      gate = g.json;
      if (gate && gate.ok) break;
      if (!session) break;
      input = reworkPrompt({ reason: gate ? gate.reason : g.stderr });
    }
    return { role, worker: worker.id, ok: Boolean(res?.ok && gate?.ok), status: gate?.status || null, text: res?.text || '', sessionId: session, turns, durationMs: Date.now() - started, error: res?.ok ? (gate?.ok ? '' : gate?.reason || 'role-gate failed') : res?.error || 'worker failed', costUsd: res?.costUsd ?? null };
  }

  async function wave(name, tasks) {
    const snap = nodeCli(aps, ['snapshot', '--cwd', cwd, '--backup-work', '--json'], { cwd, env });
    if (snap.status !== 0 || !snap.json) throw new Error(`snapshot failed: ${snap.stderr}`);
    log(`wave ${name}: ${tasks.map((t) => t.role).join(', ')}`);
    const results = await mapLimit(tasks, opts.maxParallel || 4, (t) => runRole(t));
    results.forEach(record);
    const audit = nodeCli(
      aps,
      ['ownership-audit', '--cwd', cwd, '--before', snap.json.file, '--roles', tasks.map((t) => t.role).join(','), '--strict', '--revert', '--revert-soft', '--json'],
      { cwd, env }
    );
    const a = audit.json || { ok: false, hardViolations: [], softViolations: [], error: audit.stderr };
    const hardLen = Array.isArray(a.hardViolations) ? a.hardViolations.length : 0;
    const softLen = Array.isArray(a.softViolations) ? a.softViolations.length : 0;
    summary.audits.push({ wave: name, ok: Boolean(a.ok), hard: hardLen, soft: softLen, reverted: a.reverted || [], quarantined: a.quarantined || [], unrecoverable: a.unrecoverable || [] });
    log(`  audit ${name}: ${a.ok ? 'CLEAN' : 'VIOLATIONS'} hard=${hardLen} soft=${softLen}${a.reverted?.length ? ` reverted=${a.reverted.length}` : ''}`);
    return results;
  }

  try {
    // --- Wave 1: lit-researcher shards ----------------------------------------------------------------
    const tmpl7 = extractBriefTemplate(pluginRoot, '7B');
    const commonRaw = extractCommonDiscipline(pluginRoot);
    const commonFilled = commonRaw ? fill(commonRaw, {}) : '';
    const sessions = new Map();
    const researcherTasks = shards.map((s) => {
      const name = s.shardId;
      const task = `【本分片 task 行】${name}: keys=${s.keys.join(', ')}${s.preprintKeys?.length ? `；预印本嫌疑=${s.preprintKeys.join(', ')}` : ''}${s.mustReadFullTextKeys?.length ? `；必读全文=${s.mustReadFullTextKeys.join(', ')}` : ''}`;
      const brief = alignUpgradePreprints(fill(tmpl7, {}), upgradePreprints).replace('[swarm:accept-paper-swarm]', `[swarm:accept-paper-swarm] @${name}`);
      const parts = [brief, task];
      if (commonFilled) parts.push(commonFilled);
      parts.push(headlessProtocol({ name, pluginRoot, cwd, hostLabel: workerFor(name).label }));
      return { role: name, prompt: parts.join('\n\n'), turnTag: 'w1' };
    });
    const r1 = await wave('1-research', researcherTasks);
    r1.forEach((r) => sessions.set(r.role, r.sessionId));
    if (!r1.every((r) => r.ok)) throw new Error('lit-researcher wave did not pass the delivery gate');

    // --- Wave 2..: lit-checker with bounded REVISE loop ------------------------------------------------
    const tmpl8 = extractBriefTemplate(pluginRoot, '8B');
    const checkerParts = [fill(tmpl8, {}).replace('[swarm:accept-paper-swarm]', '[swarm:accept-paper-swarm] @lit-checker')];
    if (commonFilled) checkerParts.push(commonFilled);
    checkerParts.push(headlessProtocol({ name: 'lit-checker', pluginRoot, cwd, hostLabel: workerFor('lit-checker').label }));
    const checkerBrief = checkerParts.join('\n\n');
    let checkerSession = '';
    let verdict = null;
    for (let round = 0; round <= maxReviseRounds; round++) {
      const prompt = round === 0 ? checkerBrief : '【复核】被打回的 lit-researcher 分片已返工并重新交付，请按原 brief 流式复核并重新签出终审报告与 VERDICT。';
      const [c] = await wave(`2-check-r${round}`, [{ role: 'lit-checker', prompt, resumeId: checkerSession, turnTag: `w2r${round}` }]);
      checkerSession = c.sessionId || checkerSession;
      verdict = lastVerdict(c.text) || c.status;
      if (!c.ok) throw new Error('lit-checker did not pass the delivery gate');
      if (verdict === 'PASS') break;
      if (round === maxReviseRounds) break;
      const named = [...new Set([...c.text.matchAll(/lit-researcher-\d+/gi)].map((m) => m[0].toLowerCase()))].filter((n) => sessions.has(n));
      const targets = named.length ? named : [...sessions.keys()];
      log(`lit-checker REVISE -> rework ${targets.join(', ')}`);
      const report = 'work/04-literature/audit/FINAL_verification_report.md';
      const rework = await wave(
        `3-rework-r${round}`,
        targets.map((role) => ({ role, prompt: reworkPrompt({ reason: c.text.slice(0, 4000), reportPath: report }), resumeId: sessions.get(role), turnTag: `w3r${round}` }))
      );
      rework.forEach((r) => sessions.set(r.role, r.sessionId));
      if (!rework.every((r) => r.ok)) throw new Error('lit-researcher rework did not pass the delivery gate');
    }
    summary.verdict = verdict;
    if (verdict !== 'PASS') throw new Error(`lit-checker final verdict ${verdict || 'missing'}; the user's .bib was NOT modified`);

    // --- Finalize: canonicalize back into the user's .bib ---------------------------------------------
    const canonArgs = ['bib-canonicalize', '--cwd', cwd, '--bib', bibRel, '--cards-dir', 'work/04-literature/cards', '--out', bibRel, '--backup', '--preserve-keys', '--preserve-order', '--style', 'infer', '--upgrade-preprints', upgradePreprints, '--citation-map', 'work/04-literature/citation-map.json'];
    const canon = nodeCli(paperCli, canonArgs, { cwd, env });
    summary.canonicalize = { status: canon.status, ok: canon.status === 0 && canon.json?.ok !== false };
    if (!summary.canonicalize.ok) throw new Error(`bib-canonicalize failed: ${canon.stderr || canon.stdout}`);
    log(`bib-canonicalize -> ${bibRel} (backup ${bibRel}.bak)`);
    // The checker verified work/04-literature/references.bib; the user's file was just regenerated, so audit what
    // was actually written before reporting success.
    const fin = nodeCli(paperCli, ['bib-audit', '--cwd', cwd, '--bib', bibRel, '--cards-dir', 'work/04-literature/cards', '--key-policy', 'preserve', '--citation-map', 'work/04-literature/citation-map.json'], { cwd, env });
    summary.finalAudit = {
      ok: fin.status === 0 && fin.json?.ok !== false,
      errors: Array.isArray(fin.json?.errors) ? fin.json.errors : fin.json ? [] : [String(fin.stderr || fin.stdout).slice(0, 500)],
      warnings: Array.isArray(fin.json?.warnings) ? fin.json.warnings : [],
    };
    for (const w of summary.finalAudit.warnings) log(`WARNING final bib-audit: ${w}`);
    if (!summary.finalAudit.ok) throw new Error(`final bib-audit of ${bibRel} failed: ${summary.finalAudit.errors.join(' | ')}`);
    summary.ok = summary.audits.every((a) => a.unrecoverable.length === 0);
    summary.hardViolations = summary.audits.reduce((n, a) => n + a.hard, 0);
    summary.softViolations = summary.audits.reduce((n, a) => n + a.soft, 0);
    if (summary.hardViolations > 0) {
      log(`WARNING: ${summary.hardViolations} read-only-zone write(s) by workers were reverted/quarantined (work/.quarantine/); review those roles' output.`);
    }
    if (summary.softViolations > 0) {
      log(`WARNING: ${summary.softViolations} cross-role ownership write(s) by workers were reverted/quarantined (work/.quarantine/); review those roles' output.`);
    }
  } catch (err) {
    summary.error = err instanceof Error ? err.message : String(err);
    log(`FAILED: ${summary.error}`);
  } finally {
    for (const sid of registeredSessions) {
      try {
        nodeCli(aps, ['unregister-session', '--session-id', sid], { cwd, env });
      } catch {
        /* best effort cleanup */
      }
    }
    nodeCli(aps, ['run', 'stop', '--cwd', cwd], { cwd, env });
    summary.sessionsRegistered = [...registeredSessions];
    summary.finishedAt = new Date().toISOString();
    summary.costUsd = summary.steps.reduce((s, x) => (typeof x.costUsd === 'number' ? s + x.costUsd : s), 0) || null;
    summary.report = fs.existsSync(path.join(cwd, 'work', '04-literature', 'audit', 'FINAL_verification_report.md')) ? 'work/04-literature/audit/FINAL_verification_report.md' : null;
    summary.logDir = path.relative(cwd, logDir).split(path.sep).join('/');
    fs.writeFileSync(path.join(logDir, 'summary.json'), JSON.stringify(summary, null, 2));
  }
  return summary;
}
