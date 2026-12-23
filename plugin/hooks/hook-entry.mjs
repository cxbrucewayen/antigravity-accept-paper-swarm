#!/usr/bin/env node
/**
 * Unified multi-host hook entry for accept-paper-swarm.
 *
 *   node hook-entry.mjs --host <antigravity|claude-code|codex|gemini-cli>
 *     --event <pre-tool|subagent-start|subagent-stop|stop|teammate-idle|task-completed>
 *
 * Reads the host's hook JSON on stdin and prints the host-specific decision (`stdout`, optional `stderr`, `exitCode`).
 *   pre-tool        write/read/search/shell/agent guard: session freeze/lock -> shard identity -> worker/shell/blind rules
 *   subagent-start  associates `agent_id` with pending shard `-k` queue or transcript head
 *   subagent-stop   delivery gate for `aps-<role>` subagents (with `-k` shard resolution)
 *   stop            delivery gate for main-thread workers (`APS_ROLE`, session registry, or `--agent aps-<role>`)
 *   teammate-idle   Claude Code Agent Teams idle gate (exitCode 2 + stderr, one-shot loop guard)
 *   task-completed  Claude Code Agent Teams task-completion gate (exitCode 2 + stderr, one-shot loop guard)
 * Antigravity is delegated to the native pre-tool-write.mjs / stop-gate.mjs logic unchanged.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  atomicWriteJson,
  baseShardRole,
  buildModelSwitchDenyReason,
  evaluateRoleAgnosticWrite,
  evaluateSessionGuards,
  evaluateWorkerWrite,
  extractWorkerRoleFromHead,
  initialSwarmTag,
  isPlainObject,
  isSwarmToolName,
  ownershipFilePath,
  parseSafeFlags,
  pluginSlug,
  readTranscriptHead,
  sanitizeId,
  stateRoot,
  transcriptMatchesThisPlugin,
} from './lib-swarm-scope.mjs';
import { evaluateAntigravityPreTool } from './pre-tool-write.mjs';
import { evaluateDeliveryText, evaluateStopContract } from './stop-gate.mjs';
import { getAdapter } from './adapters/index.mjs';
import { neutralStateRoot, normalizeHost, roleFromAgentType } from './core/host-profile.mjs';
import {
  COORDINATOR,
  consumePendingShard,
  extractShardFromText,
  isConcreteShardRole,
  lookupSessionRole,
  normalizeRoleValue,
  queuePendingShard,
  registerAgentShard,
  resolveIdentity,
  resolveShardRole,
  roleFromTeammateName,
} from './core/identity.mjs';
import { isRunActive, recordCoordinatorTurnEnd } from './core/run-state.mjs';
import { evaluateShellCommand } from './core/shell-guard.mjs';
import { recordGuardDenial, recordHookException, recordHostProtocolDrift } from './lib-swarm-diagnostics.mjs';

export const HOOK_EVENTS = Object.freeze([
  'pre-tool',
  'subagent-start',
  'subagent-stop',
  'stop',
  'teammate-idle',
  'task-completed',
]);
const GATE_SUFFIX = ' (This gate blocks at most once per turn.)';
const LOOP_GUARDED_EVENTS = new Set(['teammate-idle', 'task-completed']);

function hasOwnership(cwd) {
  try {
    return fs.existsSync(ownershipFilePath(cwd || process.cwd()));
  } catch {
    return false;
  }
}

function parseSwarmToolInput(rawArgs) {
  if (rawArgs === undefined || rawArgs === null) return {};
  if (typeof rawArgs === 'string') {
    const trimmed = rawArgs.trim();
    if (!trimmed) return {};
    const parsed = JSON.parse(trimmed);
    if (!isPlainObject(parsed)) {
      throw new Error('Malformed swarm tool_input JSON (expected plain object)');
    }
    return parsed;
  }
  if (isPlainObject(rawArgs)) return rawArgs;
  throw new Error('Malformed swarm tool_input (expected object or JSON string)');
}

function summarizeDecision(out) {
  const exitCode = out?.exitCode || 0;
  const stdout = typeof out?.stdout === 'string' ? out.stdout : '';
  const stderr = typeof out?.stderr === 'string' ? out.stderr : '';
  if (exitCode === 2) return { decision: 'block', reason: stderr };
  if (stdout) {
    try {
      const parsed = JSON.parse(stdout);
      const pd = parsed?.hookSpecificOutput?.permissionDecision;
      if (pd === 'deny') return { decision: 'deny', reason: String(parsed?.hookSpecificOutput?.permissionDecisionReason || '') };
      if (parsed?.decision === 'deny') return { decision: 'deny', reason: String(parsed?.reason || '') };
      if (parsed?.decision === 'block' || parsed?.decision === 'continue') {
        return { decision: 'block', reason: String(parsed?.reason || '') };
      }
    } catch {
      /* non-JSON output */
    }
  }
  return { decision: 'allow', reason: '' };
}

function appendHookLog(env, meta, out) {
  const logFile = env?.APS_HOOK_LOG;
  if (!logFile || typeof logFile !== 'string') return;
  try {
    const summary = summarizeDecision(out);
    fs.mkdirSync(path.dirname(path.resolve(logFile)), { recursive: true });
    fs.appendFileSync(
      logFile,
      JSON.stringify({
        ts: new Date().toISOString(),
        host: meta.host,
        event: meta.event,
        decision: summary.decision,
        reason: summary.reason,
        role: meta.role || null,
        tool: meta.tool || '',
        op: meta.op || '',
        exitCode: out?.exitCode || 0,
        output: typeof out?.stdout === 'string' ? out.stdout : '',
        stderr: typeof out?.stderr === 'string' ? out.stderr : '',
      }) + '\n',
      'utf8'
    );
  } catch {
    /* diagnostics must never affect the hook decision */
  }
}

function preTool(adapter, host, payload, env, logMeta) {
  const req = adapter.parsePreTool(payload || {});
  logMeta.tool = req.toolName;
  logMeta.op = req.op;
  logMeta.cwd = req.cwd || process.cwd();
  const cwd = logMeta.cwd;
  let identity = { kind: 'unknown', role: null };
  let guardActive = false;
  try {
    // 0. Swarm tool (`swarm` / `mcp__*__swarm`): O(1) memory-only fast path when `action !== 'model'` (AC-160-02)
    if (req.op === 'swarm' || isSwarmToolName(req.toolName)) {
      logMeta.op = 'swarm';
      const rawInput =
        req.rawToolInput ?? payload?.tool_input ?? payload?.toolCall?.args ?? payload?.toolCall?.arguments;
      const argsObj = parseSwarmToolInput(rawInput);
      const action =
        isPlainObject(argsObj) && Object.hasOwn(argsObj, 'action')
          ? String(argsObj.action ?? '').trim().toLowerCase()
          : '';
      if (action !== 'model') {
        return adapter.allow('pre-tool');
      }

      identity = resolveIdentity({
        host,
        env,
        sessionId: req.sessionId,
        agentId: req.agentId,
        agentType: req.agentType,
        teammateName: req.teammateName,
        transcriptPath: req.transcriptPath,
        agentTranscriptPath: req.agentTranscriptPath,
      });
      logMeta.role = identity.role;

      const slug = pluginSlug();
      const txCandidate = req.agentTranscriptPath || req.transcriptPath || '';
      const head = txCandidate ? readTranscriptHead(txCandidate) : '';
      const foreignTag = initialSwarmTag(head);
      const isForeignSwarm = Boolean(foreignTag) && foreignTag !== slug.toLowerCase();
      const inThisTranscript = !isForeignSwarm && transcriptMatchesThisPlugin(head, slug);

      if (isForeignSwarm && identity.kind !== 'worker') {
        return adapter.allow('pre-tool');
      }

      if (req.sessionId) {
        const lockRoots = [...new Set([neutralStateRoot(env), stateRoot(env)])];
        for (const sr of lockRoots) {
          const lf = path.join(sr, 'locks', `${sanitizeId(req.sessionId)}.json`);
          if (fs.existsSync(lf)) {
            guardActive = true;
            let rule;
            try {
              rule = JSON.parse(fs.readFileSync(lf, 'utf8'));
            } catch {
              return adapter.deny(`[${slug}-lock] Corrupt lock file ${lf} (fail closed).`, 'pre-tool');
            }
            if (!isPlainObject(rule)) {
              return adapter.deny(
                `[${slug}-lock] Corrupt lock file ${lf}: root must be a JSON object (fail closed).`,
                'pre-tool'
              );
            }
            const lockedWorker =
              typeof rule.worker === 'string' && rule.worker.trim()
                ? rule.worker.trim().replace(/^@+/, '')
                : req.sessionId;
            if (lockedWorker.toLowerCase() !== 'coordinator') {
              return adapter.deny(buildModelSwitchDenyReason(slug, lockedWorker), 'pre-tool');
            }
          }
        }
      }

      if (identity.kind === 'coordinator') {
        if (identity.source === 'main-thread' && !req.agentTranscriptPath && head && !isForeignSwarm) {
          const birthWorkerRole = extractWorkerRoleFromHead(head, slug);
          if (birthWorkerRole) {
            guardActive = true;
            return adapter.deny(buildModelSwitchDenyReason(slug, birthWorkerRole), 'pre-tool');
          }
        }
        return adapter.allow('pre-tool');
      }
      if (identity.kind === 'worker') {
        guardActive = true;
        return adapter.deny(buildModelSwitchDenyReason(slug, identity.role), 'pre-tool');
      }

      const runActiveNow = isRunActive(cwd);
      const ownPresent = hasOwnership(cwd);
      if (identity.kind === 'other-agent') {
        if (ownPresent || runActiveNow || inThisTranscript) {
          guardActive = true;
          return adapter.deny(
            buildModelSwitchDenyReason(slug, req.agentType || req.teammateName || 'other-agent'),
            'pre-tool'
          );
        }
        return adapter.allow('pre-tool');
      }

      if (!isForeignSwarm && head) {
        const txRole = extractWorkerRoleFromHead(head, slug);
        if (txRole) {
          guardActive = true;
          return adapter.deny(buildModelSwitchDenyReason(slug, txRole), 'pre-tool');
        }
      }
      if (runActiveNow) {
        guardActive = true;
        return adapter.deny(buildModelSwitchDenyReason(slug, 'unknown-worker'), 'pre-tool');
      }
      return adapter.allow('pre-tool');
    }

    identity = resolveIdentity({
      host,
      env,
      sessionId: req.sessionId,
      agentId: req.agentId,
      agentType: req.agentType,
      teammateName: req.teammateName,
      transcriptPath: req.transcriptPath,
      agentTranscriptPath: req.agentTranscriptPath,
    });
    logMeta.role = identity.role;

    const activeRun = hasOwnership(cwd) && isRunActive(cwd);
    const guardedNonCoordinator =
      identity.kind === 'worker' || ((identity.kind === 'unknown' || identity.kind === 'other-agent') && activeRun);

    // 1. Subagent dispatch (`Agent` tool): ONLY coordinator may enqueue concrete shard `-k` hints
    if (req.op === 'agent') {
      if (identity.kind === 'coordinator') {
        const targetRole = roleFromAgentType(req.targetAgentType) || roleFromTeammateName(req.targetAgentType);
        if (targetRole && req.sessionId && req.promptText) {
          const expectedBase = baseShardRole(targetRole);
          const shard = isConcreteShardRole(targetRole)
            ? targetRole
            : extractShardFromText(req.promptText, expectedBase);
          if (shard) {
            queuePendingShard({ sessionId: req.sessionId, baseRole: expectedBase, role: shard, env });
          }
        }
      }
      return adapter.allow('pre-tool');
    }

    // 2. Shell execution (`Bash`, `PowerShell`, `run_shell_command`)
    if (req.op === 'shell') {
      if (guardedNonCoordinator) {
        guardActive = true;
        const decision = evaluateShellCommand({
          command: req.command,
          role: identity.role,
          baseRole: identity.role ? baseShardRole(identity.role) : '',
          identityKind: identity.kind,
          cwd,
          host,
          slug: pluginSlug(),
          stateDir: neutralStateRoot(env),
        });
        if (!decision.allowed) return adapter.deny(decision.reason, 'pre-tool');
      }
      return adapter.allow('pre-tool');
    }

    // 3. Empty-target write/delete tools must fail closed whenever a worker or active-run guard is active (§7.1)
    if ((req.op === 'write' || req.op === 'delete') && req.targets.length === 0) {
      if (guardedNonCoordinator) {
        try {
          recordHostProtocolDrift(cwd, { host, event: 'pre-tool', payload, reason: 'TOOL_PAYLOAD_SKELETON_DRIFT', env });
        } catch { /* silent */ }
        return adapter.deny('[swarm-hook] Unparseable write tool payload while guard is active (fail closed).', 'pre-tool');
      }
      return adapter.allow('pre-tool');
    }

    // 4. Read / search tools (blind isolation for `deai-checker` only; never block other roles' reads)
    if (req.op === 'read' || req.op === 'search') {
      if (identity.kind === 'worker') {
        guardActive = true;
        const targets = req.targets.length > 0 ? req.targets : [{ path: '', op: req.op }];
        for (const target of targets) {
          const decision = evaluateWorkerWrite({
            role: identity.role,
            filePath: target.path,
            cwd,
            toolName: req.toolName,
            op: target.op || req.op,
          });
          if (decision && !decision.allowed) return adapter.deny(decision.reason, 'pre-tool');
        }
      }
      return adapter.allow('pre-tool');
    }

    // 5. Write / delete targets
    if (!req.targets.length) return adapter.allow('pre-tool');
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
        decision = evaluateWorkerWrite({
          role: identity.role,
          filePath: target.path,
          cwd,
          toolName: req.toolName,
          op: target.op || req.op,
        });
      } else if ((identity.kind === 'unknown' || identity.kind === 'other-agent') && activeRun) {
        guardActive = true;
        decision = evaluateRoleAgnosticWrite({ filePath: target.path, cwd });
      }
      if (decision && !decision.allowed) return adapter.deny(decision.reason, 'pre-tool');
    }
    return adapter.allow('pre-tool');
  } catch (err) {
    if (identity.kind === 'unknown') {
      try {
        identity = resolveIdentity({
          host,
          env,
          sessionId: req.sessionId,
          agentId: req.agentId,
          agentType: req.agentType,
          teammateName: req.teammateName,
          transcriptPath: req.transcriptPath,
          agentTranscriptPath: req.agentTranscriptPath,
        });
      } catch {
        /* ignore secondary resolution failure */
      }
    }
    const active = guardActive || identity.kind === 'worker' || hasOwnership(cwd) || isRunActive(cwd);
    if (active) {
      try {
        const msg = err instanceof Error ? err.message : String(err);
        if (/Malformed swarm tool_input/i.test(msg)) {
          recordHostProtocolDrift(cwd, { host, event: 'pre-tool', payload, reason: 'TOOL_PAYLOAD_SKELETON_DRIFT', env });
        } else {
          recordHookException(cwd, { hook: 'hook-entry.mjs', host, event: 'pre-tool', err, env });
        }
      } catch { /* silent */ }
      return adapter.deny(
        `[swarm-hook] Hook error while an accept-paper-swarm guard is active (fail closed): ${err instanceof Error ? err.message : String(err)}`,
        'pre-tool'
      );
    }
    return adapter.allow('pre-tool');
  }
}

function subagentStart(adapter, host, payload, env, logMeta) {
  const req =
    typeof adapter.parseSubagentStart === 'function'
      ? adapter.parseSubagentStart(payload || {})
      : adapter.parseStop(payload || {}, 'subagent-start');
  const typeRole = roleFromAgentType(req.agentType) || roleFromTeammateName(req.teammateName);
  if (req.agentId && typeRole) {
    const expectedBase = baseShardRole(typeRole);
    let role = typeRole;
    let source = 'subagent-start';
    if (!isConcreteShardRole(role)) {
      // Check ground-truth initial user prompt in transcript FIRST before falling back to provisional FIFO queue
      const transcriptCandidate = req.agentTranscriptPath || (host !== 'claude-code' ? req.transcriptPath : '');
      const head = transcriptCandidate ? readTranscriptHead(transcriptCandidate, 24576) : '';
      const fromTranscript = head ? extractShardFromText(head, expectedBase) : null;
      if (fromTranscript) {
        role = fromTranscript;
        source = 'transcript';
      } else {
        const fromPending = consumePendingShard({ sessionId: req.sessionId, baseRole: expectedBase, env });
        if (fromPending) {
          role = fromPending;
          source = 'pre-tool-agent';
        }
      }
    }
    try {
      const saved = registerAgentShard({
        agentId: req.agentId,
        role,
        host,
        sessionId: req.sessionId,
        source,
        env,
      });
      logMeta.role = saved.role;
    } catch {
      /* non-fatal */
    }
  }
  return adapter.allow('subagent-start');
}

function loopGuardFile(req, event, env) {
  const key = sanitizeId(req.sessionId || req.agentId || req.teammateName || 'unknown');
  return path.join(neutralStateRoot(env), 'stop-gate', `${key}-${event}.json`);
}

function readLoopGuard(file) {
  try {
    const rec = JSON.parse(fs.readFileSync(file, 'utf8'));
    return isPlainObject(rec) ? rec : null;
  } catch {
    return null;
  }
}

function writeLoopGuard(file, data) {
  try {
    atomicWriteJson(file, data);
  } catch {
    /* non-fatal */
  }
}

function resolveStopRole(host, event, req, env) {
  if (event === 'subagent-stop') {
    if (req.agentType && !roleFromAgentType(req.agentType) && !roleFromTeammateName(req.teammateName)) {
      return null; // foreign subagent (e.g. Explore / general-purpose)
    }
    const resolved = resolveShardRole({
      host,
      env,
      sessionId: req.sessionId,
      agentId: req.agentId,
      agentType: req.agentType,
      teammateName: req.teammateName,
      transcriptPath: req.transcriptPath,
      agentTranscriptPath: req.agentTranscriptPath,
    });
    return resolved ? resolved.role : null;
  }
  if (event === 'teammate-idle' || event === 'task-completed') {
    if (req.agentType && !roleFromAgentType(req.agentType) && !roleFromTeammateName(req.teammateName)) return null;
    if (req.teammateName && !roleFromTeammateName(req.teammateName) && !roleFromAgentType(req.agentType)) return null;
    const resolved = resolveShardRole({
      host,
      env,
      sessionId: req.sessionId,
      agentId: req.agentId,
      agentType: req.agentType,
      teammateName: req.teammateName,
      transcriptPath: req.transcriptPath,
      agentTranscriptPath: req.agentTranscriptPath,
    });
    return resolved ? resolved.role : null;
  }
  // `stop`: APS_ROLE / APS_AGENT_ROLE > session registry > fallback roleFromAgentType/teammateName (e.g. `claude --agent aps-<role>`)
  const envRole = normalizeRoleValue(env?.APS_ROLE || env?.APS_AGENT_ROLE);
  const reg = envRole || lookupSessionRole(req.sessionId, env);
  if (reg === COORDINATOR) return null;
  if (reg) return reg;
  if (roleFromAgentType(req.agentType) || roleFromTeammateName(req.teammateName)) {
    const resolved = resolveShardRole({
      host,
      env,
      sessionId: req.sessionId,
      agentId: req.agentId,
      agentType: req.agentType,
      teammateName: req.teammateName,
      transcriptPath: req.transcriptPath,
      agentTranscriptPath: req.agentTranscriptPath,
    });
    return resolved ? resolved.role : null;
  }
  return null;
}

function stopGate(adapter, host, event, payload, env, logMeta) {
  const req = adapter.parseStop(payload || {}, event);
  if (req.stopHookActive) return adapter.allow(event);
  const role = resolveStopRole(host, event, req, env);
  logMeta.role = role;
  if (!role) {
    if (event === 'stop' && req.cwd) {
      try {
        recordCoordinatorTurnEnd({ cwd: req.cwd, env, source: 'host-stop' });
      } catch { /* silent */ }
    }
    return adapter.allow(event);
  }
  if (req.finalText === null || req.finalText === undefined) return adapter.allow(event); // host gave no text to judge

  const useLoopGuard = LOOP_GUARDED_EVENTS.has(event);
  const guardPath = useLoopGuard ? loopGuardFile(req, event, env) : '';
  if (useLoopGuard) {
    const prior = readLoopGuard(guardPath);
    if (prior && prior.blockedOnce === true && prior.role === role) {
      return adapter.allow(event);
    }
  }

  try {
    const verdict = evaluateDeliveryText({ role, text: req.finalText, cwd: req.cwd || process.cwd() });
    if (verdict.ok) {
      if (useLoopGuard) {
        writeLoopGuard(guardPath, { blockedOnce: false, role, event, status: verdict.status || verdict.settled, updatedAt: new Date().toISOString() });
      }
      return adapter.allow(event);
    }
    if (useLoopGuard) {
      writeLoopGuard(guardPath, { blockedOnce: true, role, event, updatedAt: new Date().toISOString() });
    }
    return adapter.block(`${verdict.reason}${GATE_SUFFIX}`, event);
  } catch {
    return adapter.allow(event); // never wedge a turn on an internal gate error
  }
}

/**
 * Pure entry for tests and in-process callers. Returns `{ stdout, stderr, exitCode }`.
 */
export function runHook({ host, event, payload, env = process.env } = {}) {
  const hostId = normalizeHost(host);
  if (!hostId) throw new Error(`hook-entry: unknown --host "${host}"`);
  if (!HOOK_EVENTS.includes(event)) throw new Error(`hook-entry: unknown --event "${event}" (expected ${HOOK_EVENTS.join('|')})`);

  const logMeta = { host: hostId, event, role: null, tool: '', op: '' };

  if (hostId === 'antigravity') {
    let out;
    if (event === 'pre-tool') {
      const res = evaluateAntigravityPreTool(payload, env);
      out = { stdout: res.decision === 'allow' ? '{"decision":"allow"}' : JSON.stringify(res), stderr: '', exitCode: 0 };
    } else {
      let res = {};
      try {
        res = evaluateStopContract(typeof payload === 'string' ? JSON.parse(payload || '{}') : payload || {});
      } catch {
        res = {};
      }
      out = { stdout: JSON.stringify(res), stderr: '', exitCode: 0 };
    }
    appendHookLog(env, logMeta, out);
    return out;
  }

  // Hooks and agents' shell-invoked CLIs must share one state root on non-Antigravity hosts
  if (!env.SWARM_STATE_ROOT) env.SWARM_STATE_ROOT = neutralStateRoot(env);

  const adapter = getAdapter(hostId);
  let obj = payload;
  if (typeof payload === 'string') {
    try {
      obj = JSON.parse(payload || '{}');
    } catch {
      obj = {};
      try {
        recordHostProtocolDrift(process.cwd(), { host: hostId, event, raw: payload, reason: 'UNPARSEABLE_HOOK_JSON', env });
      } catch { /* silent */ }
      if (event === 'pre-tool' && hasOwnership(process.cwd())) {
        const out = adapter.deny(
          '[swarm-hook] Unparseable hook input while an accept-paper-swarm workspace is present (fail closed).',
          'pre-tool'
        );
        appendHookLog(env, logMeta, out);
        return out;
      }
    }
  }

  let out;
  if (event === 'pre-tool') out = preTool(adapter, hostId, obj, env, logMeta);
  else if (event === 'subagent-start') out = subagentStart(adapter, hostId, obj, env, logMeta);
  else out = stopGate(adapter, hostId, event, obj, env, logMeta);

  const normalized = {
    stdout: typeof out?.stdout === 'string' ? out.stdout : '',
    stderr: typeof out?.stderr === 'string' ? out.stderr : '',
    exitCode: typeof out?.exitCode === 'number' ? out.exitCode : 0,
  };
  if (event === 'pre-tool') {
    try {
      const summary = summarizeDecision(normalized);
      if (summary.decision === 'deny') {
        recordGuardDenial(logMeta.cwd || obj?.cwd || process.cwd(), {
          reason: summary.reason,
          host: hostId,
          tool: logMeta.tool,
          role: logMeta.role || '',
          env,
        });
      }
    } catch { /* silent */ }
  }
  appendHookLog(env, logMeta, normalized);
  return normalized;
}

/**
 * Process entry: reads the hook JSON from stdin and writes stdout / stderr + exitCode.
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
      out = { stdout: '', stderr: '', exitCode: 0 };
    }
    if (out.stderr) process.stderr.write(out.stderr.endsWith('\n') ? out.stderr : `${out.stderr}\n`);
    if (out.stdout) process.stdout.write(out.stdout.endsWith('\n') ? out.stdout : `${out.stdout}\n`);
    process.exitCode = out.exitCode || 0;
  });
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename);
if (isMain) cli();
