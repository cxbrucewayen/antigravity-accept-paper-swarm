/**
 * aps-swarm worker adapters: run one accept-paper-swarm role headlessly in a host CLI.
 *
 *   claude-code  claude -p --output-format json --permission-mode <mode> [--plugin-dir <bundle>]
 *                       --disallowedTools Agent,AskUserQuestion [--session-id <uuid> | --resume <id>]
 *   codex        codex exec -C <cwd> --sandbox <mode> --add-dir <stateRoot> [-p <profile>] [-c k=v...]
 *                       [resume <thread-id>] --json --trust --dangerously-bypass-hook-trust
 *                       --skip-git-repo-check -o <file> [-m <model>] [-i <img...>] -
 *   gemini-cli   gemini -p "" -o json --approval-mode <mode> --skip-trust -e <ext> [--session-id <uuid> | --resume <id>]
 *
 * The role reaches the hooks through APS_ROLE (Claude Code, Codex) or the session-role registry (Gemini CLI, whose
 * extension hooks only see allow-listed env vars). The binary can be overridden per worker with APS_CLAUDE_BIN /
 * APS_CODEX_BIN / APS_GEMINI_BIN (tests use fake workers).
 */
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { neutralStateRoot } from '../../plugin/hooks/core/host-profile.mjs';
import { baseShardRole, pluginSlug } from '../../plugin/hooks/lib-swarm-scope.mjs';
import { runProcess } from './proc.mjs';

const REPO_ROOT = path.resolve(import.meta.dirname, '..', '..');

/** Base roles that require outbound network access (CrossRef / OpenAlex / arXiv / Unpaywall) inside Codex sandbox. */
export const CODEX_NETWORK_ROLES = Object.freeze(['lit-researcher', 'lit-checker']);
export const DEFAULT_CLAUDE_DISALLOWED_TOOLS = Object.freeze(['Agent', 'AskUserQuestion']);

export function defaultClaudePluginDir() {
  const cand = path.join(REPO_ROOT, 'dist', 'claude-code', pluginSlug());
  return fs.existsSync(path.join(cand, '.claude-plugin', 'plugin.json')) ? cand : '';
}

function parseJsonLoose(text) {
  const t = String(text || '').trim();
  if (!t) return null;
  try {
    return JSON.parse(t);
  } catch {
    const start = t.indexOf('{');
    const end = t.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(t.slice(start, end + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

function writeLog(logDir, name, content) {
  if (!logDir) return '';
  fs.mkdirSync(logDir, { recursive: true });
  const f = path.join(logDir, name);
  fs.writeFileSync(f, content || '', 'utf8');
  return f;
}

function formatTomlConfigValue(val) {
  if (typeof val === 'boolean' || typeof val === 'number') return String(val);
  return JSON.stringify(String(val));
}

function buildCodexConfigArgs({ role, networkAccess, configOverrides, provider }) {
  const entries = [];
  const seen = new Set();
  const addEntry = (kv) => {
    const s = String(kv || '').trim();
    if (!s || seen.has(s)) return;
    seen.add(s);
    entries.push('-c', s);
  };

  const baseRole = role ? baseShardRole(role) : '';
  const needsNetwork =
    networkAccess === true ||
    (networkAccess !== false && baseRole && CODEX_NETWORK_ROLES.includes(baseRole));
  if (needsNetwork) {
    addEntry('sandbox_workspace_write.network_access=true');
  }

  if (provider && typeof provider === 'object') {
    const pid = String(provider.id || provider.name || 'custom').trim();
    if (pid) {
      const tomlPid = /^[A-Za-z0-9_-]+$/.test(pid) ? pid : JSON.stringify(pid);
      addEntry(`model_provider=${formatTomlConfigValue(pid)}`);
      if (provider.baseUrl) {
        addEntry(`model_providers.${tomlPid}.base_url=${formatTomlConfigValue(provider.baseUrl)}`);
      }
      addEntry(`model_providers.${tomlPid}.wire_api=${formatTomlConfigValue(provider.wireApi || 'responses')}`);
      const envKey = provider.envKey || provider.apiKeyEnv;
      if (envKey) {
        addEntry(`model_providers.${tomlPid}.env_key=${formatTomlConfigValue(envKey)}`);
      }
    }
  }

  if (Array.isArray(configOverrides)) {
    for (const item of configOverrides) addEntry(item);
  } else if (configOverrides && typeof configOverrides === 'object') {
    for (const [k, v] of Object.entries(configOverrides)) {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
      if (v === undefined || v === null) continue;
      addEntry(`${k}=${formatTomlConfigValue(v)}`);
    }
  }
  return entries;
}

const claudeCode = Object.freeze({
  id: 'claude-code',
  label: 'Claude Code',
  bin: () => process.env.APS_CLAUDE_BIN || 'claude',
  defaultPermission: 'bypassPermissions',
  imageMode: 'path',
  args({
    sessionId,
    resumeId,
    permission,
    permissionMode,
    model,
    maxBudgetUsd,
    effort,
    pluginDir,
    disallowedTools = DEFAULT_CLAUDE_DISALLOWED_TOOLS,
    outputFormat = 'json',
    includeHookEvents = false,
    extra = [],
  } = {}) {
    const fmt = includeHookEvents ? 'stream-json' : (outputFormat || 'json');
    const perm = permissionMode || permission || this.defaultPermission;
    const a = ['-p', '--output-format', fmt, '--permission-mode', perm];
    if (includeHookEvents) a.push('--verbose', '--include-hook-events');
    const resolvedPluginDir =
      pluginDir === false || pluginDir === null
        ? ''
        : (typeof pluginDir === 'string' && pluginDir.trim() ? pluginDir.trim() : defaultClaudePluginDir());
    if (resolvedPluginDir) a.push('--plugin-dir', resolvedPluginDir);
    if (disallowedTools !== false && disallowedTools !== null) {
      const list = Array.isArray(disallowedTools)
        ? disallowedTools.map((s) => String(s).trim()).filter(Boolean).join(',')
        : String(disallowedTools || '').trim();
      if (list) a.push('--disallowedTools', list);
    }
    if (resumeId) a.push('--resume', resumeId);
    else if (sessionId) a.push('--session-id', sessionId);
    if (model) a.push('--model', String(model));
    if (maxBudgetUsd !== undefined && maxBudgetUsd !== null && maxBudgetUsd !== '') {
      a.push('--max-budget-usd', String(maxBudgetUsd));
    }
    if (effort) a.push('--effort', String(effort));
    return [...a, ...extra];
  },
  parse(r) {
    const raw = String(r.stdout || '').trim();
    const lines = raw ? raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean) : [];
    const hookEvents = [];
    let resultObj = null;

    if (lines.length > 1) {
      for (const line of lines) {
        const e = parseJsonLoose(line);
        if (!e || typeof e !== 'object') continue;
        if (
          e.type === 'hook_response' ||
          e.type === 'hook_started' ||
          (e.type === 'system' && /hook/i.test(String(e.subtype || ''))) ||
          e.hook_event_name ||
          e.hook_name
        ) {
          hookEvents.push(e);
        }
        if (e.type === 'result') resultObj = e;
      }
    }

    const j = resultObj || parseJsonLoose(raw);
    if (!j) {
      return {
        ok: false,
        text: '',
        sessionId: '',
        costUsd: null,
        error: `unparseable output (exit ${r.status}): ${(r.stderr || r.stdout).slice(0, 400)}`,
        hookEvents,
      };
    }
    return {
      ok: r.status === 0 && j.is_error !== true,
      text: typeof j.result === 'string' ? j.result : '',
      sessionId: j.session_id || '',
      costUsd: typeof j.total_cost_usd === 'number' ? j.total_cost_usd : null,
      error: j.is_error ? String(j.result || j.subtype || 'error') : (r.status !== 0 ? String(r.stderr || '').trim().slice(0, 400) : ''),
      hookEvents,
    };
  },
});

const codex = Object.freeze({
  id: 'codex',
  label: 'OpenAI Codex CLI',
  bin: () => process.env.APS_CODEX_BIN || 'codex',
  defaultPermission: 'workspace-write',
  imageMode: 'flag',
  args({
    cwd,
    role,
    resumeId,
    permission,
    permissionMode,
    model,
    lastFile,
    images = [],
    networkAccess,
    stateDir,
    addDirs = [],
    profile,
    configOverrides,
    provider,
    env = process.env,
    extra = [],
  } = {}) {
    const perm = permissionMode || permission || this.defaultPermission;
    const parentArgs = ['exec', '-C', cwd, '--sandbox', perm];
    const resolvedStateDir =
      stateDir === false || stateDir === null
        ? ''
        : (typeof stateDir === 'string' && stateDir.trim() ? stateDir.trim() : neutralStateRoot(env));
    if (resolvedStateDir) parentArgs.push('--add-dir', resolvedStateDir);
    if (Array.isArray(addDirs)) {
      for (const dir of addDirs) {
        if (dir) parentArgs.push('--add-dir', String(dir));
      }
    }
    if (profile) parentArgs.push('-p', String(profile));
    parentArgs.push(...buildCodexConfigArgs({ role, networkAccess, configOverrides, provider }));

    // Parent flags (`-C`, `--sandbox`, `--add-dir`, `-p`, `-c`) MUST precede `resume`;
    // `-i` MUST follow `resume <id>` so variadic `-i` never swallows the `resume` subcommand.
    const a = resumeId
      ? [...parentArgs, 'resume', resumeId, '--json', '--trust', '--dangerously-bypass-hook-trust', '--skip-git-repo-check', '-o', lastFile]
      : [...parentArgs, '--json', '--trust', '--dangerously-bypass-hook-trust', '--skip-git-repo-check', '-o', lastFile];
    if (model) a.push('-m', String(model));
    for (const img of images) a.push('-i', img);
    a.push(...extra, '-');
    return a;
  },
  parse(r, { lastFile }) {
    let thread = '';
    let lastAgent = '';
    let failure = '';
    for (const line of String(r.stdout || '').split('\n')) {
      const e = parseJsonLoose(line);
      if (!e) continue;
      if (e.type === 'thread.started' && e.thread_id) thread = e.thread_id;
      if (e.type === 'item.completed' && e.item?.type === 'agent_message' && typeof e.item.text === 'string') lastAgent = e.item.text;
      if (e.type === 'turn.failed' || e.type === 'error') failure = String(e.error?.message || e.message || 'turn failed');
    }
    let text = '';
    try {
      text = fs.readFileSync(lastFile, 'utf8');
    } catch {
      text = lastAgent;
    }
    const errText = failure || (r.status !== 0 ? String(r.stderr || r.stdout || `exit ${r.status}`).trim().slice(0, 600) : '');
    return { ok: r.status === 0 && !failure, text: text || lastAgent, sessionId: thread, costUsd: null, error: errText };
  },
});

const geminiCli = Object.freeze({
  id: 'gemini-cli',
  label: 'Gemini CLI',
  bin: () => process.env.APS_GEMINI_BIN || 'gemini',
  defaultPermission: 'yolo',
  imageMode: 'path',
  args({
    sessionId,
    resumeId,
    permission,
    permissionMode,
    model,
    extension,
    skipTrust = true,
    extra = [],
  } = {}) {
    const perm = permissionMode || permission || this.defaultPermission;
    const a = ['-p', '', '-o', 'json', '--approval-mode', perm];
    if (skipTrust !== false) a.push('--skip-trust');
    const ext =
      extension === false || extension === null
        ? ''
        : (typeof extension === 'string' && extension.trim() ? extension.trim() : pluginSlug());
    if (ext) a.push('-e', ext);
    if (resumeId) a.push('--resume', resumeId);
    else if (sessionId) a.push('--session-id', sessionId);
    if (model) a.push('-m', String(model));
    return [...a, ...extra];
  },
  parse(r, { sessionId }) {
    const j = parseJsonLoose(r.stdout);
    if (!j) return { ok: false, text: '', sessionId: '', costUsd: null, error: `unparseable output (exit ${r.status}): ${(r.stderr || r.stdout).slice(0, 400)}` };
    const err = j.error ? String(j.error.message || j.error) : (r.status !== 0 ? String(r.stderr || '').trim().slice(0, 400) : '');
    return { ok: r.status === 0 && !err, text: typeof j.response === 'string' ? j.response : '', sessionId: j.session_id || sessionId || '', costUsd: null, error: err };
  },
});

export const WORKERS = Object.freeze({ 'claude-code': claudeCode, codex, 'gemini-cli': geminiCli });

export function getWorker(id) {
  const key = String(id || '').toLowerCase();
  const alias = { claude: 'claude-code', gpt: 'codex', gemini: 'gemini-cli' }[key] || key;
  return Object.hasOwn(WORKERS, alias) ? WORKERS[alias] : null;
}

/**
 * Runs one worker turn. `role` is exported to hooks; `registerSession(sessionId, role, workerId)` is called before
 * the turn for workers whose hooks cannot see APS_ROLE (Gemini CLI). Supports per-role `extraEnv` injection
 * (e.g., `ANTHROPIC_BASE_URL`, `ANTHROPIC_AUTH_TOKEN`, `OPENAI_BASE_URL`, `OPENAI_API_KEY`) and host-specific
 * model/budget/effort/profile/network/plugin flags.
 * Returns `{ ok, text, sessionId, costUsd, error, status, timedOut, durationMs, logs, hookEvents? }`.
 */
export async function runWorker({
  worker,
  prompt,
  cwd,
  role,
  resumeId = '',
  permission,
  permissionMode,
  model,
  maxBudgetUsd,
  effort,
  pluginDir,
  disallowedTools,
  outputFormat,
  includeHookEvents = false,
  networkAccess,
  stateDir,
  addDirs,
  profile,
  configOverrides,
  provider,
  extension,
  skipTrust,
  images = [],
  extra = [],
  env = process.env,
  extraEnv,
  logDir,
  logName = 'turn',
  timeoutMs,
  registerSession,
}) {
  const w = typeof worker === 'string' ? getWorker(worker) : worker;
  if (!w) throw new Error(`unknown worker "${worker}"`);
  const sessionId = resumeId ? '' : crypto.randomUUID();
  const lastFile = path.join(logDir || cwd, `${logName}.last.txt`);
  if (logDir) fs.mkdirSync(logDir, { recursive: true });
  try {
    fs.rmSync(lastFile, { force: true });
  } catch {
    /* ignore */
  }
  if (registerSession && role) registerSession(resumeId || sessionId, role, w.id);
  const childEnv = {
    ...env,
    ...(extraEnv && typeof extraEnv === 'object' ? extraEnv : {}),
    APS_ROLE: role || '',
  };
  const args = w.args({
    cwd,
    role,
    sessionId,
    resumeId,
    permission,
    permissionMode,
    model,
    maxBudgetUsd,
    effort,
    pluginDir,
    disallowedTools,
    outputFormat,
    includeHookEvents,
    networkAccess,
    stateDir,
    addDirs,
    profile,
    configOverrides,
    provider,
    extension,
    skipTrust,
    lastFile,
    images,
    extra,
    env: childEnv,
  });
  const r = await runProcess({ bin: w.bin(), args, input: prompt, cwd, env: childEnv, timeoutMs });
  const parsed = w.parse(r, { lastFile, sessionId });
  const logs = {
    stdout: writeLog(logDir, `${logName}.stdout.txt`, r.stdout),
    stderr: writeLog(logDir, `${logName}.stderr.txt`, r.stderr),
    prompt: writeLog(logDir, `${logName}.prompt.txt`, prompt),
  };
  return {
    ...parsed,
    ok: parsed.ok && !r.timedOut,
    error: r.timedOut ? `timed out after ${Math.round((timeoutMs || 0) / 1000)}s` : parsed.error,
    status: r.status,
    timedOut: r.timedOut,
    durationMs: r.durationMs,
    sessionId: parsed.sessionId || sessionId,
    logs,
  };
}
