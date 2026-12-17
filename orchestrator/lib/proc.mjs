/**
 * aps-swarm orchestrator: process runner shared by all worker adapters and install/validate scripts
 * (zero dependencies, Node >= 20).
 *
 * On Windows, CLI tools installed via npm, pnpm, volta, or scoop are frequently `.cmd` shims. Spawning them
 * through `cmd.exe` re-parses quotes, `%`, `^`, `&`, `>`, so instead we parse the shim and spawn its real
 * target directly (`claude.exe`, or `node <pkg>/codex.js`), passing prompts on stdin. Unknown shims fall back
 * to `shell: true` with safe `quoteForShell` (including empty string `""`).
 */
import { spawn, spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';

const resolveCache = new Map();

function whereAll(name) {
  const r = process.platform === 'win32'
    ? spawnSync('where.exe', [name], { encoding: 'utf8', windowsHide: true })
    : spawnSync('sh', ['-c', 'command -v -- "$1"', 'sh', String(name)], { encoding: 'utf8' });
  if (r.status !== 0) return [];
  return String(r.stdout || '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
}

function normalizeShimRel(dir, rawRel) {
  const cleaned = String(rawRel || '').replace(/^[\\/]+/, '').replace(/[\\/]+/g, path.sep);
  return path.resolve(dir, cleaned);
}

/**
 * Parses a Windows `.cmd`/`.bat` shim (npm `%dp0%\...`, pnpm / volta / scoop `%~dp0...`, or Scoop absolute
 * quoted target) and returns `{ cmd, prefixArgs }` for its real target, or null if unrecognized.
 */
export function parseCmdShim(shimPath) {
  let text;
  try {
    text = fs.readFileSync(shimPath, 'utf8');
  } catch {
    return null;
  }
  const dir = path.dirname(path.resolve(shimPath));
  const seen = new Set();
  const targets = [];
  const pushTarget = (candidate) => {
    if (!candidate || seen.has(candidate)) return;
    seen.add(candidate);
    targets.push(candidate);
  };

  // Quoted npm (`"%dp0%\..."`) and pnpm / volta / scoop (`"%~dp0..."` / `"%~dp0\..."`) paths
  for (const m of text.matchAll(/"%(?:dp0%|~dp0)([^"]+)"/gi)) {
    pushTarget(normalizeShimRel(dir, m[1]));
  }
  // Unquoted npm / pnpm / volta / scoop paths (`%~dp0\bin\tool.exe`, `%dp0%\cli.js`, `@%~dp0tool.exe`)
  for (const m of text.matchAll(/(?:^|[\s@&|])%(?:dp0%|~dp0)([^\s"&|<>^]+)/gi)) {
    pushTarget(normalizeShimRel(dir, m[1]));
  }
  // Scoop-style absolute quoted target paths (`@"C:\Users\...\apps\tool\current\tool.exe" %*`)
  for (const m of text.matchAll(/"([a-zA-Z]:[\\/][^"]+\.(?:(?:c|m)?js|exe))"/gi)) {
    pushTarget(path.resolve(m[1].replace(/[\\/]+/g, path.sep)));
  }

  const script = targets.find((t) => /\.(c|m)?js$/i.test(t) && fs.existsSync(t));
  if (script) {
    const localNode = targets.find((t) => /[\\/]node\.exe$/i.test(t) && fs.existsSync(t));
    return { cmd: localNode || process.execPath, prefixArgs: [script] };
  }
  const exe = targets.find((t) => /\.exe$/i.test(t) && !/[\\/]node\.exe$/i.test(t) && fs.existsSync(t));
  if (exe) return { cmd: exe, prefixArgs: [] };
  return null;
}

/**
 * Resolves a CLI name or path to `{ cmd, prefixArgs, shell }`. `.mjs/.js` paths run under this Node (used by the
 * fake workers in tests); Windows `.cmd`/`.bat` shims (npm/pnpm/volta/scoop) are unwrapped; anything else runs as-is.
 */
export function resolveCommand(bin) {
  const key = `${process.env.PATH || ''}\0${bin}`;
  if (resolveCache.has(key)) return resolveCache.get(key);
  let res = null;
  if (/\.(c|m)?js$/i.test(bin)) {
    res = { cmd: process.execPath, prefixArgs: [bin], shell: false };
  } else if (process.platform !== 'win32') {
    res = { cmd: bin, prefixArgs: [], shell: false };
  } else {
    const isExplicitPath = path.isAbsolute(bin) || /[\\/]/.test(bin);
    const found = isExplicitPath ? [path.resolve(bin)] : whereAll(bin);
    const candidates = [...found];
    if (isExplicitPath) {
      for (const ext of ['.exe', '.cmd', '.bat']) {
        const withExt = `${path.resolve(bin)}${ext}`;
        if (!candidates.includes(withExt) && fs.existsSync(withExt)) candidates.push(withExt);
      }
    } else if (fs.existsSync(`${bin}.cmd`)) {
      candidates.push(path.resolve(`${bin}.cmd`));
    }

    for (const cand of candidates) {
      if (/\.exe$/i.test(cand) && fs.existsSync(cand)) {
        res = { cmd: cand, prefixArgs: [], shell: false };
        break;
      }
      if (/\.(?:cmd|bat)$/i.test(cand)) {
        const unwrapped = parseCmdShim(cand);
        if (unwrapped) {
          res = { ...unwrapped, shell: false };
          break;
        }
      }
    }
    if (!res) res = { cmd: bin, prefixArgs: [], shell: true };
  }
  resolveCache.set(key, res);
  return res;
}

export function commandExists(bin) {
  if (/\.(c|m)?js$/i.test(bin)) return fs.existsSync(bin);
  const r = resolveCommand(bin);
  if (!r.shell) return path.isAbsolute(r.cmd) ? fs.existsSync(r.cmd) : whereAll(r.cmd).length > 0;
  return whereAll(bin).length > 0;
}

/**
 * Quotes one CLI argument for Windows/POSIX shell fallback. Empty string MUST become `""` so
 * flags like `gemini -p "" -o json` do not collapse into `-p -o json`.
 */
export function quoteForShell(arg) {
  const s = String(arg ?? '');
  if (s === '') return '""';
  if (!/[\s"&|<>^()%!]/.test(s)) return s;
  return `"${s.replace(/(\\*)"/g, '$1$1\\"').replace(/(\\+)$/, '$1$1')}"`;
}

/**
 * Synchronously spawns a CLI using `resolveCommand(bin)` so npm/pnpm/volta/scoop `.cmd` shims execute
 * directly without `shell: true` (falling back to `shell: true` + `quoteForShell` only for unknown shims).
 */
export function spawnCliSync(bin, args = [], { cwd, env, encoding = 'utf8', timeout, input, maxBuffer } = {}) {
  const r = resolveCommand(bin);
  const fullArgs = [...r.prefixArgs, ...args];
  const opts = {
    cwd,
    env,
    encoding,
    windowsHide: true,
    ...(timeout !== undefined ? { timeout } : {}),
    ...(input !== undefined ? { input } : {}),
    ...(maxBuffer !== undefined ? { maxBuffer } : {}),
  };
  if (r.shell) {
    return spawnSync([r.cmd, ...fullArgs].map(quoteForShell).join(' '), { ...opts, shell: true });
  }
  return spawnSync(r.cmd, fullArgs, opts);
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
