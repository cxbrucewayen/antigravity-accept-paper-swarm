/**
 * aps-swarm worker adapters: run one accept-paper-swarm role headlessly in a host CLI.
 *
 *   claude-code  claude -p --output-format json --permission-mode <mode> [--session-id <uuid> | --resume <id>]
 *   codex        codex exec --json --trust --dangerously-bypass-hook-trust --sandbox <mode> -C <cwd> -o <file> -
 *                codex exec ... resume <thread-id> -
 *   gemini-cli   gemini -p "" -o json --approval-mode <mode> [--session-id <uuid> | --resume <id>]
 *
 * The role reaches the hooks through APS_ROLE (Claude Code, Codex) or the session-role registry (Gemini CLI, whose
 * extension hooks only see allow-listed env vars). The binary can be overridden per worker with APS_CLAUDE_BIN /
 * APS_CODEX_BIN / APS_GEMINI_BIN (tests use fake workers).
 */
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { runProcess } from './proc.mjs';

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

const claudeCode = Object.freeze({
  id: 'claude-code',
  label: 'Claude Code',
  bin: () => process.env.APS_CLAUDE_BIN || 'claude',
  defaultPermission: 'bypassPermissions',
  imageMode: 'path',
  args({ sessionId, resumeId, permission, model, extra = [] }) {
    const a = ['-p', '--output-format', 'json', '--permission-mode', permission || this.defaultPermission];
    if (resumeId) a.push('--resume', resumeId);
    else if (sessionId) a.push('--session-id', sessionId);
    if (model) a.push('--model', model);
    return [...a, ...extra];
  },
  parse(r) {
    const j = parseJsonLoose(r.stdout);
    if (!j) return { ok: false, text: '', error: `unparseable output (exit ${r.status}): ${(r.stderr || r.stdout).slice(0, 400)}` };
    return {
      ok: r.status === 0 && j.is_error !== true,
      text: typeof j.result === 'string' ? j.result : '',
      sessionId: j.session_id || '',
      costUsd: typeof j.total_cost_usd === 'number' ? j.total_cost_usd : null,
      error: j.is_error ? String(j.result || j.subtype || 'error') : '',
    };
  },
});

const codex = Object.freeze({
  id: 'codex',
  label: 'OpenAI Codex CLI',
  bin: () => process.env.APS_CODEX_BIN || 'codex',
  defaultPermission: 'workspace-write',
  imageMode: 'flag',
  args({ cwd, resumeId, permission, model, lastFile, images = [], extra = [] }) {
    const a = ['exec', '--json', '--trust', '--dangerously-bypass-hook-trust', '--skip-git-repo-check', '--sandbox', permission || this.defaultPermission, '-C', cwd, '-o', lastFile];
    if (model) a.push('-m', model);
    for (const img of images) a.push('-i', img);
    a.push(...extra);
    if (resumeId) a.push('resume', resumeId);
    a.push('-');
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
    return { ok: r.status === 0 && !failure, text: text || lastAgent, sessionId: thread, costUsd: null, error: failure };
  },
});

const geminiCli = Object.freeze({
  id: 'gemini-cli',
  label: 'Gemini CLI',
  bin: () => process.env.APS_GEMINI_BIN || 'gemini',
  defaultPermission: 'yolo',
  imageMode: 'path',
  args({ sessionId, resumeId, permission, model, extra = [] }) {
    const a = ['-p', '', '-o', 'json', '--approval-mode', permission || this.defaultPermission];
    if (resumeId) a.push('--resume', resumeId);
    else if (sessionId) a.push('--session-id', sessionId);
    if (model) a.push('-m', model);
    return [...a, ...extra];
  },
  parse(r, { sessionId }) {
    const j = parseJsonLoose(r.stdout);
    if (!j) return { ok: false, text: '', error: `unparseable output (exit ${r.status}): ${(r.stderr || r.stdout).slice(0, 400)}` };
    const err = j.error ? String(j.error.message || j.error) : '';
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
 * Runs one worker turn. `role` is exported to hooks; `registerSession(sessionId, role)` is called before the turn
 * for workers whose hooks cannot see APS_ROLE (Gemini CLI). Returns
 * `{ ok, text, sessionId, costUsd, error, status, timedOut, durationMs, logs }`.
 */
export async function runWorker({ worker, prompt, cwd, role, resumeId = '', permission, model, images = [], env = process.env, logDir, logName = 'turn', timeoutMs, registerSession }) {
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
  const childEnv = { ...env, APS_ROLE: role || '' };
  const args = w.args({ cwd, sessionId, resumeId, permission, model, lastFile, images });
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
