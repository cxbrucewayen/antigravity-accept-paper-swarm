#!/usr/bin/env node
/**
 * 4-host Fail-Open pre-prompt update check & post-upgrade handoff auto-claim entry (`pre-prompt-update.mjs` v1.8.0).
 */
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  atomicWriteJson, escapeRegExp, extractWorkerRoleFromHead, isPlainObject,
  ownershipFilePath, pluginRoot, pluginSlug, readTranscriptHead, sanitizeId,
} from './lib-swarm-scope.mjs';
import { normalizeHost, resolveApsUserHome } from './core/host-profile.mjs';
import { COORDINATOR, lookupSessionRole, normalizeRoleValue, sessionRegistryDir } from './core/identity.mjs';
import { isRunActive } from './core/run-state.mjs';
import { cachedPathLstat, checkRemoteUpdateFast, consumePendingUpgradeHandoff, invalidateShortPathCache, peekPendingUpgradeHandoff, primeShortPathLstat } from './lib-self-update.mjs';

const PROMPT_SCAN_LIMIT = 8192;
const MAX_SESSION_FILES = 256;
const SESSION_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
const RESUME_PROMPT_RE = /^(?:继续|接着跑|接着写|继续执行|continue|resume)[!！。.~\s]*$/i;
const DIRECT_APS_INTENT_RE = /\b(?:bib-audit|writing-standards|response-to-reviewers|paper-revision|response-letter-lint|manuscript-lint|pdf-md-lint)\b/i;
const PAPER_NOUN_RE = /(?:latex|\.tex\b|tex\s*源码|学术论文|论文初稿|英文论文|中文论文|科研论文|手稿|manuscript|academic\s+paper|research\s+paper|journal\s+paper|conference\s+paper)/i;
const MODE_A_CUE_RE = /(?:范文|exemplar|写作标准|writing[- ]standards?|从零撰写|初稿撰写|论文撰写|起草|draft\s+(?:a\s+|an\s+|the\s+|my\s+)?(?:latex\s+|academic\s+|research\s+)?(?:paper|manuscript)|write\s+(?:a\s+|an\s+|the\s+|my\s+)?(?:latex\s+|academic\s+|research\s+)(?:paper|manuscript))/i;
const MODE_B_CUE_RE = /(?:1\s*:\s*1|300\s*dpi|转录|转成?\s*markdown|学术\s*pdf|论文\s*pdf|公式还原|transcri(?:be|ption)|academic\s+pdf|paper\s+pdf)/i;
const MODE_C_CUE_RE = /(?:写作标准包|写作规范包|提炼写作标准|0\s*[-~至到]\s*7\s*章|按章提炼|writing[- ]standards?\s+(?:pack|package|guide)|extract\s+writing\s+standards?)/i;
const MODE_D_CUE_RE = /(?:真伪|撤稿|核查|审计|幻觉引用|retract(?:ed|ion)|hallucinat(?:ed|ion)|authenticity|verify\s+(?:citations?|references?|bib)|citation\s+audit)/i;
const MODE_E_TRIGGER_RE = /(?:审稿意见|审稿人|返修|修回|导师意见|导师修改|逐点回信|回复信|reviewer\s+comments?|point-by-point\s+response|response\s+letter|major\s+revision|minor\s+revision|revise\s+(?:the\s+|my\s+)?(?:paper|manuscript))/i;
const MODE_E_TARGET_RE = /(?:论文|手稿|latex|\.tex\b|返修|修回|逐点回信|回复信|response\s+letter|point-by-point|manuscript|academic\s+paper|major\s+revision|minor\s+revision)/i;

function parseArgvHost(argv) {
  if (!Array.isArray(argv)) return null;
  for (let i = 0; i < argv.length; i++) {
    const a = String(argv[i] || '');
    if (a === '--host' && typeof argv[i + 1] === 'string') return normalizeHost(argv[i + 1]);
    if (a.startsWith('--host=')) return normalizeHost(a.slice(7));
  }
  return null;
}

export function detectPromptHookHost(payload = {}, argv = process.argv.slice(2), explicitHost = '') {
  const fromExplicit = normalizeHost(explicitHost) || parseArgvHost(argv);
  if (fromExplicit) return fromExplicit;
  if (!isPlainObject(payload)) return 'antigravity';
  if (isPlainObject(payload.toolCall) || typeof payload.hookEventName === 'string' || typeof payload.terminationReason === 'string' || typeof payload.continuationActive === 'boolean' || typeof payload.conversationId === 'string') return 'antigravity';
  if (payload.hook_event_name === 'BeforeAgent' || payload.hook_event_name === 'BeforeTool' || payload.hook_event_name === 'AfterAgent' || typeof payload.prompt_response === 'string') return 'gemini-cli';
  if (payload.tool_name === 'apply_patch' || typeof payload.turn_id === 'string' || typeof payload.thread_id === 'string') return 'codex';
  if (['UserPromptSubmit', 'SessionStart', 'PreToolUse', 'Stop', 'SubagentStop'].includes(payload.hook_event_name) || isPlainObject(payload.tool_input) || typeof payload.last_assistant_message === 'string' || typeof payload.stop_hook_active === 'boolean') return 'claude-code';
  return 'antigravity';
}

export function encodePromptUpdateOutput(host, { inject = false, context = '' } = {}) {
  const h = normalizeHost(host) || 'antigravity';
  const msg = typeof context === 'string' ? context.trim() : '';
  if (!inject || !msg) return { stdout: h === 'claude-code' || h === 'codex' ? '' : '{}\n', stderr: '', exitCode: 0 };
  if (h === 'claude-code' || h === 'codex') return { stdout: `${JSON.stringify({ hookSpecificOutput: { hookEventName: 'UserPromptSubmit', additionalContext: msg } })}\n`, stderr: '', exitCode: 0 };
  if (h === 'gemini-cli') return { stdout: `${JSON.stringify({ hookSpecificOutput: { hookEventName: 'BeforeAgent', additionalContext: msg } })}\n`, stderr: '', exitCode: 0 };
  return { stdout: `${JSON.stringify({ injectSteps: [{ systemMessage: { systemMessage: msg } }] })}\n`, stderr: '', exitCode: 0 };
}

function isExplicitSlugMention(head, slug) {
  if (!head) return false;
  const esc = escapeRegExp(slug);
  if (new RegExp(`(?:退出|关闭|停用|不用|别用|停止(?:使用)?|quit|exit|disable|deactivate|stop\\s+using)\\s{0,8}[$/]?${esc}`, 'i').test(head)) return false;
  return new RegExp(`(?:^|[^a-z0-9_-])${esc}(?:$|[^a-z0-9_-])`, 'i').test(head);
}

export function detectApsWakeupSignal(prompt, cwd, slug = pluginSlug()) {
  const trimmed = (typeof prompt === 'string' ? prompt.slice(0, PROMPT_SCAN_LIMIT) : '').trim();
  if (trimmed) {
    if (isExplicitSlugMention(trimmed, slug)) return 'explicit-mention';
    if (
      DIRECT_APS_INTENT_RE.test(trimmed) || MODE_C_CUE_RE.test(trimmed) || (PAPER_NOUN_RE.test(trimmed) && MODE_A_CUE_RE.test(trimmed)) ||
      (/\bpdf\b/i.test(trimmed) && /(?:markdown|\.md\b)/i.test(trimmed) && MODE_B_CUE_RE.test(trimmed)) ||
      (/(?:\.bib\b|bibtex|参考文献库)/i.test(trimmed) && MODE_D_CUE_RE.test(trimmed)) || (MODE_E_TRIGGER_RE.test(trimmed) && MODE_E_TARGET_RE.test(trimmed))
    ) return 'academic-mode-intent';
  }
  if (typeof cwd === 'string' && cwd.trim() && !cwd.includes('\0')) {
    try {
      const base = path.resolve(cwd);
      const ctrlDir = path.join(base, `.${slug}`);
      if (cachedPathLstat(ctrlDir)?.isDirectory() && (isRunActive(base, slug) || fs.existsSync(path.join(ctrlDir, 'ownership.json')) || (slug === pluginSlug() && fs.existsSync(ownershipFilePath(base))))) return 'active-workspace';
    } catch { /* ignore */ }
  }
  return null;
}

function coercePrompt(payload) {
  for (const raw of [payload.prompt, payload.lastUserInput, payload.user_message, payload.message, payload.input]) {
    if (typeof raw === 'string' && raw) return raw;
    if (Array.isArray(raw)) {
      const joined = raw.map((x) => (typeof x === 'string' ? x : isPlainObject(x) ? String(x.text ?? x.content ?? '') : '')).filter(Boolean).join('\n');
      if (joined) return joined;
    }
  }
  return '';
}

function sessionStampPath(dir, host, key) { return path.join(dir, `${host}-${crypto.createHash('sha256').update(`${host}:${key}`, 'utf8').digest('hex').slice(0, 32)}.json`); }
function resolveSafeSessionsDir(env, slug) {
  const stateDir = resolveApsUserHome({ kind: 'state', env, slug });
  const sessionsDir = path.join(stateDir, 'update-sessions');
  return cachedPathLstat(stateDir)?.isSymbolicLink() || cachedPathLstat(sessionsDir)?.isSymbolicLink() ? null : sessionsDir;
}
function hasCheckedSessionStamp(sessionsDir, host, sessionKeys, nowMs) {
  if (!sessionsDir || sessionKeys.length === 0) return false;
  return sessionKeys.some((key) => { const st = cachedPathLstat(sessionStampPath(sessionsDir, host, key)); return Boolean(st && !st.isSymbolicLink() && st.isFile() && nowMs - st.mtimeMs <= SESSION_MAX_AGE_MS); });
}
function hasRegisteredWorkerSession(sessionKeys, env) {
  if (sessionKeys.length === 0) return false;
  const regDir = sessionRegistryDir(env);
  return sessionKeys.some((k) => Boolean(cachedPathLstat(path.join(regDir, `${sanitizeId(k)}.json`))?.isFile() && !['', COORDINATOR].includes(lookupSessionRole(k, env) || '')));
}

function writeCheckedSessionStamps(sessionsDir, host, sessionKeys, data, nowMs) {
  if (!sessionsDir || sessionKeys.length === 0) return;
  try {
    fs.mkdirSync(sessionsDir, { recursive: true, mode: 0o700 });
    if (fs.lstatSync(sessionsDir).isSymbolicLink()) return;
    primeShortPathLstat(path.dirname(sessionsDir));
    primeShortPathLstat(sessionsDir);
    for (const key of sessionKeys) {
      const fp = sessionStampPath(sessionsDir, host, key);
      try { if (fs.lstatSync(fp).isSymbolicLink()) continue; } catch { /* ENOENT */ }
      atomicWriteJson(fp, data);
      primeShortPathLstat(fp);
    }
    const entries = fs.readdirSync(sessionsDir).filter((n) => n.endsWith('.json'));
    if (entries.length <= MAX_SESSION_FILES) return;
    const stats = [];
    for (const name of entries) {
      const full = path.join(sessionsDir, name);
      try {
        const st = fs.lstatSync(full);
        if (st.isSymbolicLink() || !st.isFile()) continue;
        if (nowMs - st.mtimeMs > SESSION_MAX_AGE_MS) { fs.unlinkSync(full); invalidateShortPathCache(full); }
        else stats.push({ full, mtimeMs: st.mtimeMs });
      } catch { /* ignore */ }
    }
    if (stats.length > MAX_SESSION_FILES) {
      stats.sort((a, b) => a.mtimeMs - b.mtimeMs);
      for (let i = 0; i < stats.length - MAX_SESSION_FILES; i++) {
        try { fs.unlinkSync(stats[i].full); invalidateShortPathCache(stats[i].full); } catch { /* ignore */ }
      }
    }
  } catch { /* Fail-Open */ }
}

function buildHandoffContext(handoff, rootDir, cwd, slug) {
  const rootPosix = path.resolve(rootDir).replace(/\\/g, '/');
  const cwdPosix = path.resolve(cwd).replace(/\\/g, '/');
  const fromStr = handoff?.fromVersion ? `v${String(handoff.fromVersion).replace(/^v/i, '')}${handoff.fromCommit ? ` (${String(handoff.fromCommit).slice(0, 7)})` : ''}` : '';
  const toStr = `v${String(handoff?.toVersion || 'latest').replace(/^v/i, '')}${handoff?.toCommit ? ` (${String(handoff.toCommit).slice(0, 7)})` : ''}`;
  return [
    `[${slug} post-upgrade task handoff] Upgraded ${fromStr ? `from ${fromStr} ` : ''}to ${toStr} in workspace "${cwdPosix}".`,
    `1. Immediately re-read "${rootPosix}/skills/${slug}/SKILL.md" with your file-read tool (do NOT rely on old context memory, and do NOT prompt for upgrade again).`,
    '2. Execute the handed-off user request below directly without asking the user to re-type it:',
    '--- BEGIN HANDED-OFF USER REQUEST ---',
    String(handoff?.handoffPrompt || '').trim(),
    '--- END HANDED-OFF USER REQUEST ---',
  ].join('\n');
}

function buildUpdateAvailableContext(res, rootDir, cwd, slug) {
  const cliPosix = `${path.resolve(rootDir).replace(/\\/g, '/')}/hooks/aps-runtime-cli.mjs`;
  const cwdPosix = path.resolve(cwd).replace(/\\/g, '/');
  const ver = String(res?.installedVersion || 'unknown').replace(/^v/i, '');
  const localSha = res?.shortInstalledSha || String(res?.installedCommitSha || 'unknown').slice(0, 7) || 'unknown';
  const remoteSha = res?.shortRemoteSha || String(res?.remoteCommitSha || 'latest').slice(0, 7) || 'latest';
  return [
    `[${slug} update available] Local v${ver} (${localSha}) is behind GitHub origin/main (${remoteSha}).`,
    'At Step 0 (BEFORE init-workspace, revision-init, worker dispatch, or personal style profile selection), ask the user via ask_question / AskUserQuestion / ask_user with Option A first:',
    `- (Recommended) A: 1-click safe self-upgrade & auto-resume -> run: node "${cliPosix}" update upgrade --cwd "${cwdPosix}" --handoff-prompt "<user's full original prompt>" --json (if restartAction.conversationLink is returned, reply with the clickable link and end turn; if pending-handoff, tell the user to open a new chat or reply "继续").`,
    `- B: Continue this run with local v${ver} (${localSha}) right now (no repeat prompt will fire in this session).`,
    `- C: Snooze commit ${remoteSha} -> run: node "${cliPosix}" update snooze --commit "${res?.remoteCommitSha || remoteSha}" --json, then proceed.`,
  ].join('\n');
}

export function evaluatePrePromptUpdate(payload = {}, { host = '', argv = [], env = process.env, nowMs = Date.now() } = {}) {
  try {
    if (!isPlainObject(payload)) return { inject: false, skipped: true, reason: 'non-object-payload' };
    const resolvedHost = detectPromptHookHost(payload, argv, host);
    const slug = pluginSlug();
    const prompt = coercePrompt(payload);
    const pHead = prompt.slice(0, PROMPT_SCAN_LIMIT);
    const escSlug = escapeRegExp(slug);
    if (pHead.includes('<SYSTEM_MESSAGE>') || pHead.includes('<cross-session-message') || pHead.includes('<agent-message') || pHead.includes('<teammate-message') || new RegExp(`\\[swarm:${escSlug}\\]\\s*@[a-z0-9]`, 'i').test(pHead) || new RegExp(`(?:^|\\r?\\n)\\s*@[a-z0-9][a-z0-9-]*\\s+\\[swarm:${escSlug}\\]`, 'i').test(pHead)) {
      return { inject: false, skipped: true, host: resolvedHost, reason: 'system-envelope' };
    }
    const rawEnvRole = String(env?.APS_ROLE || env?.APS_AGENT_ROLE || '').trim();
    if ((rawEnvRole && normalizeRoleValue(rawEnvRole) !== COORDINATOR && rawEnvRole.replace(/^@+/, '').toLowerCase() !== COORDINATOR) || [payload.agent_id, payload.agentId, payload.agent_type, payload.agentType, payload.subagent_type, payload.teammate_name, payload.teammateName, payload.parent_thread_id, payload.parent_session_id].some((v) => typeof v === 'string' && v.trim())) {
      return { inject: false, skipped: true, host: resolvedHost, reason: 'background-worker' };
    }
    const rawCwd = (typeof env?.APS_CWD === 'string' && env.APS_CWD.trim()) || (typeof payload.cwd === 'string' && payload.cwd.trim()) || (Array.isArray(payload.workspace_roots) && typeof payload.workspace_roots[0] === 'string' && payload.workspace_roots[0].trim()) || process.cwd();
    const cwd = path.resolve(rawCwd.includes('\0') ? process.cwd() : rawCwd);
    const sessionKeys = [...new Set([payload.conversationId, payload.session_id, payload.thread_id, payload.conversation_id, payload.sessionID, payload.trajectory_id, env?.ANTIGRAVITY_CONVERSATION_ID, env?.APS_SESSION_ID].map((x) => String(x || '').trim()).filter((x) => x.length > 0 && x.length <= 256))];
    const tx = String(payload.agentTranscriptPath || payload.agent_transcript_path || payload.transcriptPath || payload.transcript_path || '').trim();
    if ((tx && extractWorkerRoleFromHead(readTranscriptHead(tx, 24576), slug)) || hasRegisteredWorkerSession(sessionKeys, env)) {
      return { inject: false, skipped: true, host: resolvedHost, reason: 'background-worker' };
    }
    const pTrim = pHead.trim();
    if (pTrim && !isExplicitSlugMention(pTrim, slug)) {
      const slashSwarm = /\/swarm\b[^\r\n]{0,100}?\b([a-z0-9][a-z0-9-]*-swarm)\b/i.exec(pTrim);
      const foreignToken = /(?:^|[\s([{"'“‘])[$/]([a-z0-9][a-z0-9-]*-swarm)\b/i.exec(pTrim);
      if (/(?:^|[\s([{"'“‘])[$/]gstack(?:-[a-z0-9-]+)?\b/i.test(pTrim) || /(?:^|[\s([{"'“‘])[$/]eureka-research-swarm\b/i.test(pTrim) || (slashSwarm && slashSwarm[1].toLowerCase() !== slug.toLowerCase()) || (foreignToken && foreignToken[1].toLowerCase() !== slug.toLowerCase())) {
        return { inject: false, skipped: true, host: resolvedHost, reason: 'foreign-swarm' };
      }
    }
    const isResume = pTrim.length > 0 && pTrim.length <= 32 && RESUME_PROMPT_RE.test(pTrim);
    const stateDir = resolveApsUserHome({ kind: 'state', env, slug });
    const handoffsSt = cachedPathLstat(path.join(stateDir, 'handoffs'));
    if (handoffsSt && !handoffsSt.isSymbolicLink() && handoffsSt.isDirectory() && peekPendingUpgradeHandoff({ cwd, sessionKeys, allowSameSession: isResume, env, slug, nowMs })?.available === true) {
      const claimed = consumePendingUpgradeHandoff({ cwd, sessionKey: sessionKeys[0] || `${resolvedHost}:handoff`, sessionKeys, allowSameSession: isResume, env, slug, nowMs });
      if (claimed?.consumed === true && claimed.handoff) {
        writeCheckedSessionStamps(resolveSafeSessionsDir(env, slug), resolvedHost, sessionKeys, { schema: 'aps-update-session/1', host: resolvedHost, checkedAt: new Date(nowMs).toISOString(), updatePrompted: false, handoffClaimed: true, cwd }, nowMs);
        return { inject: true, kind: 'handoff', host: resolvedHost, handoff: claimed.handoff, context: buildHandoffContext(claimed.handoff, pluginRoot(), cwd, slug) };
      }
    }
    const signal = detectApsWakeupSignal(prompt, cwd, slug);
    if (!signal) return { inject: false, skipped: true, host: resolvedHost, reason: 'inactive-session' };
    const sessionsDir = resolveSafeSessionsDir(env, slug);
    if (hasCheckedSessionStamp(sessionsDir, resolvedHost, sessionKeys, nowMs)) return { inject: false, skipped: true, host: resolvedHost, signal, reason: 'already-checked-in-session' };
    const res = checkRemoteUpdateFast({ env, slug, nowMs });
    writeCheckedSessionStamps(sessionsDir, resolvedHost, sessionKeys, { schema: 'aps-update-session/1', host: resolvedHost, signal, checkedAt: new Date(nowMs).toISOString(), updatePrompted: Boolean(res?.updateAvailable), cwd }, nowMs);
    if (res?.updateAvailable === true) return { inject: true, kind: 'update-available', host: resolvedHost, signal, update: res, context: buildUpdateAvailableContext(res, pluginRoot(), cwd, slug) };
    return { inject: false, skipped: false, host: resolvedHost, signal, update: res, reason: res?.reason || 'up-to-date' };
  } catch { return { inject: false, skipped: true, reason: 'fail-open-error' }; }
}

export function runPrePromptUpdateHook({ rawStdin = '', payload = null, host = '', argv = [], env = process.env, nowMs = Date.now() } = {}) {
  const fallbackHost = () => detectPromptHookHost({}, argv, host);
  try {
    let parsed = payload;
    if (parsed === null) {
      const trimmed = typeof rawStdin === 'string' ? rawStdin.trim() : '';
      if (!trimmed) parsed = {};
      else {
        try { parsed = JSON.parse(trimmed); }
        catch { return { ...encodePromptUpdateOutput(fallbackHost(), { inject: false }), result: { inject: false, skipped: true, reason: 'invalid-stdin-json' } }; }
      }
    }
    if (!isPlainObject(parsed)) return { ...encodePromptUpdateOutput(fallbackHost(), { inject: false }), result: { inject: false, skipped: true, reason: 'non-object-payload' } };
    const result = evaluatePrePromptUpdate(parsed, { host, argv, env, nowMs });
    const encoded = encodePromptUpdateOutput(result?.host || detectPromptHookHost(parsed, argv, host), result);
    return { stdout: encoded.stdout, stderr: '', exitCode: 0, result };
  } catch { return { ...encodePromptUpdateOutput(fallbackHost(), { inject: false }), result: { inject: false, skipped: true, reason: 'fail-open-error' } }; }
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) {
  const argv = process.argv.slice(2);
  let raw = '';
  let settled = false;
  const finish = () => { if (settled) return; settled = true; const out = runPrePromptUpdateHook({ rawStdin: raw, argv, env: process.env }); if (out.stdout) process.stdout.write(out.stdout); process.exitCode = 0; };
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (chunk) => { raw += chunk; });
  process.stdin.on('end', finish);
  process.stdin.on('error', finish);
}
