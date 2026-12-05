/**
 * aps-swarm orchestrator: process runner shared by all worker adapters (zero dependencies, Node >= 20).
 *
 * On Windows the claude / codex / gemini commands are npm `.cmd` shims. Spawning them needs a shell, and cmd.exe
 * re-parses quotes, `%`, `^`, `&`, `>`, so instead we read the shim and spawn its real target directly
 * (`claude.exe`, or `node <pkg>/codex.js`), passing the prompt on stdin. Unknown shims fall back to the shell.
 */
import { spawn, spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';

const resolveCache = new Map();

function whereAll(name) {
  const r = process.platform === 'win32'
    ? spawnSync('where.exe', [name], { encoding: 'utf8' })
    : spawnSync('sh', ['-c', `command -v ${JSON.stringify(name)}`], { encoding: 'utf8' });
  if (r.status !== 0) return [];
  return String(r.stdout || '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
}

/** Parses an npm cmd-shim and returns `{ cmd, prefixArgs }` for its real target, or null. */
export function parseCmdShim(shimPath) {
  let text;
  try {
    text = fs.readFileSync(shimPath, 'utf8');
  } catch {
    return null;
  }
  const dir = path.dirname(shimPath);
  const targets = [...text.matchAll(/"%dp0%\\([^"]+)"/g)].map((m) => path.join(dir, m[1]));
  const script = targets.find((t) => /\.(c|m)?js$/i.test(t));
  const exe = targets.find((t) => /\.exe$/i.test(t) && !/[\\/]node\.exe$/i.test(t));
  if (script && fs.existsSync(script)) {
    const localNode = targets.find((t) => /[\\/]node\.exe$/i.test(t) && fs.existsSync(t));
    return { cmd: localNode || process.execPath, prefixArgs: [script] };
  }
  if (exe && fs.existsSync(exe)) return { cmd: exe, prefixArgs: [] };
  return null;
}

/**
 * Resolves a CLI name or path to `{ cmd, prefixArgs, shell }`. `.mjs/.js` paths run under this Node (used by the
 * fake workers in tests); Windows `.cmd` shims are unwrapped; anything else runs as-is.
 */
export function resolveCommand(bin) {
  if (resolveCache.has(bin)) return resolveCache.get(bin);
  let res;
  if (/\.(c|m)?js$/i.test(bin)) res = { cmd: process.execPath, prefixArgs: [bin], shell: false };
  else if (process.platform !== 'win32') res = { cmd: bin, prefixArgs: [], shell: false };
  else {
    const found = path.isAbsolute(bin) ? [bin] : whereAll(bin);
    const exe = found.find((f) => /\.exe$/i.test(f));
    const shim = found.find((f) => /\.cmd$/i.test(f)) || (fs.existsSync(`${bin}.cmd`) ? `${bin}.cmd` : null);
    const unwrapped = shim ? parseCmdShim(shim) : null;
    if (exe) res = { cmd: exe, prefixArgs: [], shell: false };
    else if (unwrapped) res = { ...unwrapped, shell: false };
    else res = { cmd: bin, prefixArgs: [], shell: true };
  }
  resolveCache.set(bin, res);
  return res;
}

export function commandExists(bin) {
  if (/\.(c|m)?js$/i.test(bin)) return fs.existsSync(bin);
  const r = resolveCommand(bin);
  if (!r.shell) return path.isAbsolute(r.cmd) ? fs.existsSync(r.cmd) : whereAll(r.cmd).length > 0;
  return whereAll(bin).length > 0;
}

function quoteForShell(a) {
  const s = String(a);
  return /[\s"&|<>^()%!]/.test(s) ? `"${s.replace(/"/g, '\\"')}"` : s;
}

/**
 * Spawns a CLI with `args`, writes `input` to stdin, enforces `timeoutMs`. Resolves to
 * `{ status, stdout, stderr, timedOut, durationMs }` (never rejects for non-zero exits).
 */
export function runProcess({ bin, args = [], input = '', cwd, env, timeoutMs = 30 * 60 * 1000 }) {
  const r = resolveCommand(bin);
  const fullArgs = [...r.prefixArgs, ...args];
  const started = Date.now();
  return new Promise((resolve) => {
    const child = r.shell
      ? spawn([r.cmd, ...fullArgs].map(quoteForShell).join(' '), { cwd, env, shell: true, windowsHide: true })
      : spawn(r.cmd, fullArgs, { cwd, env, windowsHide: true });
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (d) => (stdout += d));
    child.stderr.on('data', (d) => (stderr += d));
    const timer = setTimeout(() => {
      timedOut = true;
      try {
        if (process.platform === 'win32' && child.pid) spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F']);
        else child.kill('SIGKILL');
      } catch {
        /* ignore */
      }
    }, timeoutMs);
    child.on('error', (err) => {
      clearTimeout(timer);
      resolve({ status: -1, stdout, stderr: `${stderr}${err.message}`, timedOut, durationMs: Date.now() - started });
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ status: code ?? -1, stdout, stderr, timedOut, durationMs: Date.now() - started });
    });
    child.stdin.on('error', () => {
      /* child may exit before reading stdin */
    });
    child.stdin.end(input, 'utf8');
  });
}

/** Runs async task factories with at most `limit` in flight; preserves result order. */
export async function mapLimit(items, limit, fn) {
  const results = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i], i);
    }
  });
  await Promise.all(workers);
  return results;
}
