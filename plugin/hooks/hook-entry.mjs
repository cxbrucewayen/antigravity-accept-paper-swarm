#!/usr/bin/env node
/**
 * Unified multi-host hook entry for accept-paper-swarm.
 *
 *   node hook-entry.mjs --host <antigravity|claude-code|codex|gemini-cli> --event <pre-tool|subagent-stop|stop>
 *
 * Reads the host's hook JSON on stdin and prints the host-specific decision on stdout (exit code 0).
 *   pre-tool       write guard: session freeze/lock -> identity -> worker rules | role-agnostic invariants
 *   subagent-stop  delivery gate for `aps-<role>` subagents (Claude Code / Codex `last_assistant_message`)
 *   stop           delivery gate for a main-thread worker whose role is known from APS_ROLE or the
 *                  session registry (aps-swarm orchestrator workers; Gemini CLI `AfterAgent`)
 * Antigravity is delegated to the native pre-tool-write.mjs / stop-gate.mjs logic unchanged.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  evaluateRoleAgnosticWrite,
  evaluateSessionGuards,
  evaluateWorkerWrite,
  ownershipFilePath,
  parseSafeFlags,
} from './lib-swarm-scope.mjs';
import { evaluateAntigravityPreTool } from './pre-tool-write.mjs';
import { evaluateDeliveryText, evaluateStopContract } from './stop-gate.mjs';
import { getAdapter } from './adapters/index.mjs';
import { neutralStateRoot, normalizeHost, roleFromAgentType } from './core/host-profile.mjs';
import { COORDINATOR, lookupSessionRole, normalizeRoleValue, resolveIdentity } from './core/identity.mjs';
import { isRunActive } from './core/run-state.mjs';

export const HOOK_EVENTS = Object.freeze(['pre-tool', 'subagent-stop', 'stop']);
const GATE_SUFFIX = ' (This gate blocks at most once per turn.)';

function hasOwnership(cwd) {
  try {
    return fs.existsSync(ownershipFilePath(cwd || process.cwd()));
  } catch {
    return false;
  }
}

function preTool(adapter, host, payload, env) {
  const req = adapter.parsePreTool(payload || {});
  if (!req.targets.length) return adapter.allow('pre-tool');
  const cwd = req.cwd || process.cwd();
  let identity = { kind: 'unknown', role: null };
  let guardActive = false;
  try {
    identity = resolveIdentity({ host, env, sessionId: req.sessionId, agentType: req.agentType });
    for (const target of req.targets) {
      const guard = evaluateSessionGuards({ conversationId: req.sessionId, filePath: target.path, cwd });
      if (guard) {
        guardActive = true;
        if (!guard.allowed) return adapter.deny(guard.reason, 'pre-tool');
        continue; // explicit lock settled this target
      }
      let decision = null;
      if (identity.kind === 'worker') {
        guardActive = true;
        decision = evaluateWorkerWrite({ role: identity.role, filePath: target.path, cwd, toolName: req.toolName });
      } else if (identity.kind === 'unknown' && hasOwnership(cwd) && isRunActive(cwd)) {
        guardActive = true;
        decision = evaluateRoleAgnosticWrite({ filePath: target.path, cwd });
      }
      if (decision && !decision.allowed) return adapter.deny(decision.reason, 'pre-tool');
    }
    return adapter.allow('pre-tool');
  } catch (err) {
    const active = guardActive || identity.kind === 'worker' || hasOwnership(cwd);
    if (active) {
      return adapter.deny(`[swarm-hook] Hook error while an accept-paper-swarm guard is active (fail closed): ${err instanceof Error ? err.message : String(err)}`, 'pre-tool');
    }
    return adapter.allow('pre-tool');
  }
}

function stopGate(adapter, host, event, payload, env) {
  const req = adapter.parseStop(payload || {}, event);
  if (req.stopHookActive) return adapter.allow(event);
  let role = null;
  if (event === 'subagent-stop') {
    role = roleFromAgentType(req.agentType);
  } else {
    const envRole = normalizeRoleValue(env?.APS_ROLE);
    const reg = envRole || lookupSessionRole(req.sessionId, env);
    role = reg && reg !== COORDINATOR ? reg : null;
  }
  if (!role) return adapter.allow(event);
  if (req.finalText === null || req.finalText === undefined) return adapter.allow(event); // host gave no text to judge
  try {
    const verdict = evaluateDeliveryText({ role, text: req.finalText, cwd: req.cwd || process.cwd() });
    return verdict.ok ? adapter.allow(event) : adapter.block(`${verdict.reason}${GATE_SUFFIX}`, event);
  } catch {
    return adapter.allow(event); // never wedge a turn on an internal gate error
  }
}

/**
 * Pure entry for tests and in-process callers. Returns `{ stdout, exitCode }`.
 */
export function runHook({ host, event, payload, env = process.env } = {}) {
  const hostId = normalizeHost(host);
  if (!hostId) throw new Error(`hook-entry: unknown --host "${host}"`);
  if (!HOOK_EVENTS.includes(event)) throw new Error(`hook-entry: unknown --event "${event}" (expected ${HOOK_EVENTS.join('|')})`);

  if (hostId === 'antigravity') {
    if (event === 'pre-tool') {
      const res = evaluateAntigravityPreTool(payload);
      return { stdout: res.decision === 'allow' ? '{"decision":"allow"}' : JSON.stringify(res), exitCode: 0 };
    }
    let res = {};
    try {
      res = evaluateStopContract(typeof payload === 'string' ? JSON.parse(payload || '{}') : payload || {});
    } catch {
      res = {};
    }
    return { stdout: JSON.stringify(res), exitCode: 0 };
  }

  // Hooks and agents' shell-invoked CLIs must share one state root on non-Antigravity hosts
  // (lib-swarm-scope's stateRoot() reads process.env, so in-process callers should pass process.env)
  if (!env.SWARM_STATE_ROOT) env.SWARM_STATE_ROOT = neutralStateRoot(env);

  const adapter = getAdapter(hostId);
  let obj = payload;
  if (typeof payload === 'string') {
    try {
      obj = JSON.parse(payload || '{}');
    } catch {
      obj = {};
      if (event === 'pre-tool' && hasOwnership(process.cwd())) {
        return adapter.deny('[swarm-hook] Unparseable hook input while an accept-paper-swarm workspace is present (fail closed).', 'pre-tool');
      }
    }
  }
  return event === 'pre-tool' ? preTool(adapter, hostId, obj, env) : stopGate(adapter, hostId, event, obj, env);
}

/**
 * Process entry: reads the hook JSON from stdin and writes the decision. Exported so shell-agnostic launchers can
 * call it, e.g. Codex `commandWindows`:
 *   node -e "import(require('url').pathToFileURL(require('path').join(process.env.PLUGIN_ROOT,'hooks','hook-entry.mjs')).href).then(m=>m.cli(['--host','codex','--event','pre-tool']))"
 */
export function cli(argv = process.argv.slice(2)) {
  const flags = parseSafeFlags(argv);
  let raw = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (chunk) => {
    raw += chunk;
  });
  process.stdin.on('end', () => {
    let out;
    try {
      out = runHook({ host: String(flags.host || ''), event: String(flags.event || ''), payload: raw });
    } catch (err) {
      process.stderr.write(`${err instanceof Error ? err.message : String(err)}\n`);
      out = { stdout: '', exitCode: 0 };
    }
    // Opt-in diagnostics: APS_HOOK_LOG=<file> appends every invocation (host, event, raw input, decision)
    if (process.env.APS_HOOK_LOG) {
      try {
        fs.appendFileSync(
          process.env.APS_HOOK_LOG,
          JSON.stringify({ ts: new Date().toISOString(), host: flags.host, event: flags.event, input: raw.slice(0, 4000), output: out.stdout }) + '\n'
        );
      } catch {
        /* diagnostics must never affect the decision */
      }
    }
    if (out.stdout) process.stdout.write(out.stdout + '\n');
    process.exitCode = out.exitCode || 0;
  });
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename);
if (isMain) cli();
