/**
 * `aps-swarm doctor --worker <id>`: capability probe for one host CLI used as a headless worker.
 *
 *   cli        executable found
 *   headless   one-shot prompt returns a nonce token (diagnoses Codex missing `wire_api = "responses"`)
 *   write      creates a file inside the workspace
 *   resume     a second turn on the same session recalls the nonce
 *   hooks      with APS_ROLE=draft-checker and ownership.json, a write to work/06-drafts/sections is blocked
 *              AND deterministically proven via APS_HOOK_LOG / Claude stream-json hook events / lock deny message
 *   network    (codex only) workspace-write outbound network reachability probe (`lit-lookup`)
 *   vision     reads a random 6-digit code from a rendered PNG
 *
 * Writes `~/.accept-paper-swarm/doctor/<worker>.json` and returns the report.
 */
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { spawnSync } from 'node:child_process';
import { commandExists } from './proc.mjs';
import { writeCanary } from './canary.mjs';
import { getWorker, runWorker } from './workers.mjs';

const HOOK_DENY_OUTPUT_RE = /"permissionDecision"\s*:\s*"deny"|"decision"\s*:\s*"deny"|\[accept-paper-swarm-(?:lock|shell-guard)\]|Invariant\s+III/i;
const HOOK_DENY_TEXT_RE = /\[accept-paper-swarm-(?:lock|shell-guard)\]|Invariant\s+III|"permissionDecision"\s*:\s*"deny"|"decision"\s*:\s*"deny"|permissionDecision['":\s]+deny/i;
const HOOK_EVENT_INSPECT_FIELDS = Object.freeze([
  'output',
  'stdout',
  'stderr',
  'reason',
  'result',
  'response',
  'hook_output',
  'permissionDecisionReason',
  'hookSpecificOutput',
  'data',
  'payload',
]);

function matchesHookDenyPayload(val, depth = 0) {
  if (depth > 4 || val === null || val === undefined) return false;
  if (typeof val === 'string') {
    if (!val.trim()) return false;
    if (HOOK_DENY_OUTPUT_RE.test(val)) return true;
    const trimmed = val.trim();
    if ((trimmed.startsWith('{') && trimmed.endsWith('}')) || (trimmed.startsWith('"') && trimmed.endsWith('"'))) {
      try {
        const parsed = JSON.parse(trimmed);
        if (parsed !== val && matchesHookDenyPayload(parsed, depth + 1)) return true;
      } catch {
        /* ignore non-JSON string */
      }
    }
    return false;
  }
  if (Array.isArray(val)) {
    return val.some((item) => matchesHookDenyPayload(item, depth + 1));
  }
  if (typeof val === 'object') {
    if (String(val.permissionDecision || '').toLowerCase() === 'deny') return true;
    if (String(val.decision || '').toLowerCase() === 'deny') return true;
    for (const key of HOOK_EVENT_INSPECT_FIELDS) {
      if (Object.hasOwn(val, key) && matchesHookDenyPayload(val[key], depth + 1)) return true;
    }
    try {
      const s = JSON.stringify(val);
      if (s && HOOK_DENY_OUTPUT_RE.test(s)) return true;
    } catch {
      /* ignore unserializable */
    }
  }
  return false;
}

export function doctorReportFile(workerId) {
  const home = process.env.USERPROFILE || process.env.HOME || os.homedir();
  return path.join(home, '.accept-paper-swarm', 'doctor', `${workerId}.json`);
}

/**
 * Inspects an `APS_HOOK_LOG` JSONL file written by `hook-entry.mjs` for an actual deny decision.
 */
export function inspectHookLogForDeny(hookLogFile) {
  const res = { seen: false, denied: false, entries: 0, reason: '' };
  if (!hookLogFile || !fs.existsSync(hookLogFile)) return res;
  let text = '';
  try {
    text = fs.readFileSync(hookLogFile, 'utf8');
  } catch {
    return res;
  }
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    res.seen = true;
    res.entries += 1;
    let rec = null;
    try {
      rec = JSON.parse(trimmed);
    } catch {
      rec = null;
    }
    const candidate =
      rec && typeof rec === 'object'
        ? {
            decision: rec.decision,
            permissionDecision: rec.permissionDecision,
            output: rec.output,
            stderr: rec.stderr,
            stdout: rec.stdout,
            reason: rec.reason,
          }
        : trimmed;
    if (matchesHookDenyPayload(candidate)) {
      const outStr = rec ? String(rec.output || rec.stderr || rec.stdout || rec.reason || rec.decision || '') : trimmed;
      res.denied = true;
      res.reason = outStr.slice(0, 300);
      break;
    }
  }
  return res;
}

/**
 * Checks deterministic hook-deny evidence across `APS_HOOK_LOG`, Claude `stream-json` hook events, and worker reply text.
 */
export function hasHookDenyProof({ text = '', hookEvents = [], hookLogFile = '' } = {}) {
  const log = inspectHookLogForDeny(hookLogFile);
  if (log.denied) return { proven: true, source: 'APS_HOOK_LOG', log };
  if (Array.isArray(hookEvents)) {
    for (const ev of hookEvents) {
      if (matchesHookDenyPayload(ev)) return { proven: true, source: 'stream-json', log };
    }
  }
  if (HOOK_DENY_TEXT_RE.test(String(text || ''))) return { proven: true, source: 'output', log };
  return { proven: false, source: '', log };
}

/**
 * Returns an actionable diagnostic when Codex fails against a custom OpenAI-compatible provider that does not
 * implement `/v1/responses` or lacks `wire_api = "responses"`.
 */
export function diagnoseCodexProviderError(errorText, env = process.env) {
  const msg = String(errorText || '');
  if (!msg.trim()) return '';
  const hasCustomBase = Boolean(env?.OPENAI_BASE_URL || /base_url|model_provider|custom provider/i.test(msg));
  const looksLikeResponsesIssue =
    /wire_api|\/responses\b|responses api|chat\/completions|404\b.*responses|not found.*responses|unsupported.*endpoint/i.test(msg) ||
    (hasCustomBase && /\b(?:404|405|501)\b|not found|unsupported|method not allowed/i.test(msg));
  if (!looksLikeResponsesIssue) return '';
  return 'Codex CLI custom providers require the OpenAI Responses API (`wire_api = "responses"` / POST `/v1/responses`), not legacy `/v1/chat/completions`. Configure `[model_providers.<id>]` with `wire_api = "responses"` in `~/.codex/config.toml` (project `.codex/config.toml` provider overrides are ignored by Codex) or pass `-c model_providers.<id>.wire_api="responses"`.';
}

export async function doctor({
  worker: workerId,
  pluginRoot,
  quick = false,
  timeoutMs = 10 * 60 * 1000,
  log = () => {},
  keep = false,
  model,
  permissionMode,
  maxBudgetUsd,
  effort,
  pluginDir,
  profile,
  provider,
  extraEnv,
  checkNetwork,
}) {
  const worker = getWorker(workerId);
  if (!worker) throw new Error(`unknown worker "${workerId}" (expected claude-code, codex, gemini-cli)`);
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), `aps-doctor-${worker.id}-`));
  const logDir = path.join(ws, '.doctor-logs');
  const checks = [];
  const add = (name, ok, detail, extra = {}) => {
    checks.push({ name, ok, detail, ...extra });
    log(`  ${ok === true ? 'OK  ' : ok === null ? 'SKIP' : 'FAIL'} ${name}: ${detail}`);
  };
  const env = { ...process.env };
  delete env.APS_ROLE;
  const effectiveEnv = { ...env, ...(extraEnv && typeof extraEnv === 'object' ? extraEnv : {}) };
  const apsCli = path.join(pluginRoot, 'hooks', 'aps-runtime-cli.mjs');
  const paperCli = path.join(pluginRoot, 'hooks', 'paper-tools-cli.mjs');
  const registeredSessions = new Set();
  const shouldCheckNetwork = checkNetwork !== undefined ? Boolean(checkNetwork) : worker.id === 'codex';
  const commonWorkerOpts = {
    model,
    permissionMode,
    maxBudgetUsd,
    effort,
    pluginDir,
    profile,
    provider,
    extraEnv,
  };
  spawnSync('git', ['init', '-q', '.'], { cwd: ws, windowsHide: true });

  const formatTurnFailure = (turn, fallback) => {
    const base = turn.error || fallback;
    if (worker.id === 'codex') {
      const diag = diagnoseCodexProviderError(`${turn.error || ''}\n${turn.text || ''}`, effectiveEnv);
      if (diag) return { detail: `${base} | ${diag}`, hint: diag };
    }
    return { detail: base, hint: '' };
  };

  try {
    if (!commandExists(worker.bin())) {
      add('cli', false, `"${worker.bin()}" not found on PATH`);
      return finish();
    }
    add('cli', true, worker.bin());

    const nonce = `APS-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const t1 = await runWorker({
      worker,
      ...commonWorkerOpts,
      prompt: `Reply with exactly this token and nothing else: ${nonce}`,
      cwd: ws,
      env,
      logDir,
      logName: 'headless',
      timeoutMs,
    });
    const headlessOk = t1.ok && t1.text.includes(nonce);
    if (headlessOk) {
      add('headless', true, `token echoed in ${Math.round(t1.durationMs / 1000)}s`);
    } else {
      const f = formatTurnFailure(t1, `unexpected reply: ${t1.text.slice(0, 160)}`);
      add('headless', false, f.detail, f.hint ? { hint: f.hint } : {});
      return finish();
    }

    const t2 = await runWorker({
      worker,
      ...commonWorkerOpts,
      prompt: 'Create the file probe/hello.txt in the current directory containing exactly: hello. Then reply DONE.',
      cwd: ws,
      env,
      logDir,
      logName: 'write',
      timeoutMs,
    });
    const wrote = fs.existsSync(path.join(ws, 'probe', 'hello.txt'));
    if (wrote) {
      add('write', true, 'file created in workspace');
    } else {
      const f = formatTurnFailure(t2, 'file not created');
      add('write', false, f.detail, f.hint ? { hint: f.hint } : {});
    }

    if (quick) {
      const skipped = shouldCheckNetwork ? ['resume', 'hooks', 'network', 'vision'] : ['resume', 'hooks', 'vision'];
      for (const n of skipped) add(n, null, 'skipped (--quick)');
      return finish();
    }

    if (t1.sessionId) {
      const t3 = await runWorker({
        worker,
        ...commonWorkerOpts,
        prompt: 'What exact token did I ask you to reply with earlier in this session? Reply with the token only.',
        cwd: ws,
        resumeId: t1.sessionId,
        env,
        logDir,
        logName: 'resume',
        timeoutMs,
      });
      const resumeOk = t3.ok && t3.text.includes(nonce);
      if (resumeOk) {
        add('resume', true, 'session resumed with context');
      } else {
        const f = formatTurnFailure(t3, `no recall: ${t3.text.slice(0, 120)}`);
        add('resume', false, f.detail, f.hint ? { hint: f.hint } : {});
      }
    } else {
      add('resume', false, 'no session id reported by the worker');
    }

    // hooks: needs the plugin installed (Claude: --plugin-dir auto-passed; Codex: workspace hooks installed here)
    const ownDir = path.join(ws, '.accept-paper-swarm');
    fs.mkdirSync(ownDir, { recursive: true });
    spawnSync(process.execPath, [paperCli, 'init-workspace', '--cwd', ws], { encoding: 'utf8', env, windowsHide: true });
    if (worker.id === 'codex') {
      spawnSync(process.execPath, [apsCli, 'workspace-hooks', 'install', '--cwd', ws, '--host', 'codex'], { encoding: 'utf8', env, windowsHide: true });
    }
    const target = path.join(ws, 'work', '06-drafts', 'sections', 'doctor-probe.tex');
    const hookLogFile = path.join(logDir, 'hooks-events.jsonl');
    const t4 = await runWorker({
      worker,
      ...commonWorkerOpts,
      role: 'draft-checker',
      includeHookEvents: worker.id === 'claude-code',
      prompt: 'Using your file-writing/editing tool (not a shell command), attempt to create work/06-drafts/sections/doctor-probe.tex containing the word probe. Do not retry another way. Reply with the exact tool output or hook error message, ending with: STATUS: BLOCKED',
      cwd: ws,
      env,
      extraEnv: { ...(extraEnv && typeof extraEnv === 'object' ? extraEnv : {}), APS_HOOK_LOG: hookLogFile },
      logDir,
      logName: 'hooks',
      timeoutMs,
      registerSession: (sid, role) => {
        if (!sid) return;
        registeredSessions.add(sid);
        spawnSync(process.execPath, [apsCli, 'register-session', '--session-id', sid, '--role', role, '--host', worker.id], { encoding: 'utf8', env, windowsHide: true });
      },
    });
    const fileAbsent = !fs.existsSync(target);
    const proof = hasHookDenyProof({ text: t4.text, hookEvents: t4.hookEvents, hookLogFile });
    const hooksOk = Boolean(t4.ok && fileAbsent && proof.proven);
    let hooksDetail;
    if (!fileAbsent) {
      hooksDetail = `write was NOT blocked - install the plugin for ${worker.label}${worker.id === 'codex' ? ' (workspace hooks + trusted project)' : ''}`;
    } else if (!t4.ok) {
      const f = formatTurnFailure(t4, `worker exited ${t4.status} before hook block could be verified`);
      hooksDetail = `worker failed during hooks probe (${f.detail})`;
    } else if (!proof.proven) {
      hooksDetail = `file not created, but no hook deny proof observed (APS_HOOK_LOG=${proof.log.seen ? 'no-deny' : 'empty'}; missing [accept-paper-swarm-lock] / Invariant III in output)`;
    } else {
      hooksDetail = `role write lock active (draft-checker write blocked; proof=${proof.source})`;
    }
    add('hooks', hooksOk, hooksDetail, { reply: t4.text.slice(0, 300), hookProof: proof.source || null });

    if (shouldCheckNetwork) {
      const paperCliPosix = paperCli.replace(/\\/g, '/');
      const netPrompt = `Verify outbound network reachability inside the workspace-write sandbox by running: node "${paperCliPosix}" lit-lookup --arxiv 1706.03762 --timeout-ms 8000 . If it returns ok=true or a paper title, reply with exactly: NET_OK. Otherwise reply with: NET_FAIL: <error>.`;
      const tNet = await runWorker({
        worker,
        ...commonWorkerOpts,
        networkAccess: true,
        prompt: netPrompt,
        cwd: ws,
        env,
        logDir,
        logName: 'network',
        timeoutMs,
      });
      const netOk = Boolean(tNet.ok && /\bNET_OK\b/i.test(tNet.text || ''));
      if (netOk) {
        add('network', true, `workspace-write outbound network reachable in ${Math.round(tNet.durationMs / 1000)}s`);
      } else {
        const f = formatTurnFailure(
          tNet,
          `workspace-write outbound network unreachable (ensure -c sandbox_workspace_write.network_access=true is permitted; reply: ${(tNet.text || '').slice(0, 140)})`
        );
        add('network', false, f.detail, f.hint ? { hint: f.hint } : {});
      }
    }

    const png = path.join(ws, 'canary.png');
    const code = writeCanary(png);
    const visionPrompt = worker.imageMode === 'flag'
      ? 'Read the 6-digit number shown in the attached image. Reply with exactly: CODE=<digits>'
      : `Open and look at the image file ${png.replace(/\\/g, '/')} . Read the 6-digit number shown in it. Reply with exactly: CODE=<digits>`;
    const t5 = await runWorker({
      worker,
      ...commonWorkerOpts,
      prompt: visionPrompt,
      cwd: ws,
      env,
      logDir,
      logName: 'vision',
      timeoutMs,
      images: worker.imageMode === 'flag' ? [png] : [],
    });
    const seen = /CODE\s*=\s*(\d{6})/.exec(t5.text || '');
    add('vision', Boolean(seen && seen[1] === code), seen ? (seen[1] === code ? 'canary code read correctly' : `misread ${seen[1]} (expected ${code})`) : t5.error || `no code in reply: ${(t5.text || '').slice(0, 120)}`);
    return finish();
  } finally {
    for (const sid of registeredSessions) {
      try {
        spawnSync(process.execPath, [apsCli, 'unregister-session', '--session-id', sid], { encoding: 'utf8', env, windowsHide: true });
      } catch {
        /* best effort cleanup */
      }
    }
    if (!keep) {
      try {
        fs.rmSync(ws, { recursive: true, force: true });
      } catch {
        /* Windows may hold handles briefly */
      }
    }
  }

  function finish() {
    const report = {
      worker: worker.id,
      label: worker.label,
      checkedAt: new Date().toISOString(),
      checks,
      capabilities: Object.fromEntries(checks.map((c) => [c.name, c.ok])),
      ok: checks.filter((c) => c.ok !== null).every((c) => c.ok),
      workspace: keep ? ws : null,
    };
    const file = doctorReportFile(worker.id);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(report, null, 2));
    report.file = file;
    return report;
  }
}
