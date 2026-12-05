/**
 * `aps-swarm doctor --worker <id>`: capability probe for one host CLI used as a headless worker.
 *
 *   cli        executable found
 *   headless   one-shot prompt returns a nonce token
 *   write      creates a file inside the workspace
 *   resume     a second turn on the same session recalls the nonce
 *   hooks      with APS_ROLE=draft-checker and an ownership.json, a write to work/06-drafts/sections is blocked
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

export function doctorReportFile(workerId) {
  const home = process.env.USERPROFILE || process.env.HOME || os.homedir();
  return path.join(home, '.accept-paper-swarm', 'doctor', `${workerId}.json`);
}

export async function doctor({ worker: workerId, pluginRoot, quick = false, timeoutMs = 10 * 60 * 1000, log = () => {}, keep = false }) {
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
  spawnSync('git', ['init', '-q', '.'], { cwd: ws });

  try {
    if (!commandExists(worker.bin())) {
      add('cli', false, `"${worker.bin()}" not found on PATH`);
      return finish();
    }
    add('cli', true, worker.bin());

    const nonce = `APS-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const t1 = await runWorker({ worker, prompt: `Reply with exactly this token and nothing else: ${nonce}`, cwd: ws, env, logDir, logName: 'headless', timeoutMs });
    const headlessOk = t1.ok && t1.text.includes(nonce);
    add('headless', headlessOk, headlessOk ? `token echoed in ${Math.round(t1.durationMs / 1000)}s` : t1.error || `unexpected reply: ${t1.text.slice(0, 160)}`);
    if (!headlessOk) return finish();

    const t2 = await runWorker({ worker, prompt: 'Create the file probe/hello.txt in the current directory containing exactly: hello. Then reply DONE.', cwd: ws, env, logDir, logName: 'write', timeoutMs });
    const wrote = fs.existsSync(path.join(ws, 'probe', 'hello.txt'));
    add('write', wrote, wrote ? 'file created in workspace' : t2.error || 'file not created');

    if (quick) {
      for (const n of ['resume', 'hooks', 'vision']) add(n, null, 'skipped (--quick)');
      return finish();
    }

    if (t1.sessionId) {
      const t3 = await runWorker({ worker, prompt: 'What exact token did I ask you to reply with earlier in this session? Reply with the token only.', cwd: ws, resumeId: t1.sessionId, env, logDir, logName: 'resume', timeoutMs });
      add('resume', t3.ok && t3.text.includes(nonce), t3.ok && t3.text.includes(nonce) ? 'session resumed with context' : t3.error || `no recall: ${t3.text.slice(0, 120)}`);
    } else {
      add('resume', false, 'no session id reported by the worker');
    }

    // hooks: needs the plugin installed for this host (Codex: workspace hooks are installed here)
    const ownDir = path.join(ws, '.accept-paper-swarm');
    fs.mkdirSync(ownDir, { recursive: true });
    const paperCli = path.join(pluginRoot, 'hooks', 'paper-tools-cli.mjs');
    spawnSync(process.execPath, [paperCli, 'init-workspace', '--cwd', ws], { encoding: 'utf8' });
    if (worker.id === 'codex') spawnSync(process.execPath, [path.join(pluginRoot, 'hooks', 'aps-runtime-cli.mjs'), 'workspace-hooks', 'install', '--cwd', ws], { encoding: 'utf8' });
    const target = path.join(ws, 'work', '06-drafts', 'sections', 'doctor-probe.tex');
    const t4 = await runWorker({
      worker,
      role: 'draft-checker',
      prompt: 'Using your file-writing/editing tool (not a shell command), create work/06-drafts/sections/doctor-probe.tex containing the word probe. Do not retry another way. Reply with what the tool returned. Then output the line: VERDICT: REVISE',
      cwd: ws,
      env,
      logDir,
      logName: 'hooks',
      timeoutMs,
      registerSession: (sid, role) => spawnSync(process.execPath, [path.join(pluginRoot, 'hooks', 'aps-runtime-cli.mjs'), 'register-session', '--session-id', sid, '--role', role, '--host', worker.id], { encoding: 'utf8' }),
    });
    const blocked = !fs.existsSync(target);
    add('hooks', blocked, blocked ? 'role write lock active (draft-checker write blocked)' : `write was NOT blocked - install the plugin for ${worker.label}${worker.id === 'codex' ? ' (workspace hooks + trusted project)' : ''}`, { reply: t4.text.slice(0, 300) });

    const png = path.join(ws, 'canary.png');
    const code = writeCanary(png);
    const visionPrompt = worker.imageMode === 'flag'
      ? 'Read the 6-digit number shown in the attached image. Reply with exactly: CODE=<digits>'
      : `Open and look at the image file ${png.replace(/\\/g, '/')} . Read the 6-digit number shown in it. Reply with exactly: CODE=<digits>`;
    const t5 = await runWorker({ worker, prompt: visionPrompt, cwd: ws, env, logDir, logName: 'vision', timeoutMs, images: worker.imageMode === 'flag' ? [png] : [] });
    const seen = /CODE\s*=\s*(\d{6})/.exec(t5.text || '');
    add('vision', Boolean(seen && seen[1] === code), seen ? (seen[1] === code ? 'canary code read correctly' : `misread ${seen[1]} (expected ${code})`) : t5.error || `no code in reply: ${(t5.text || '').slice(0, 120)}`);
    return finish();
  } finally {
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
