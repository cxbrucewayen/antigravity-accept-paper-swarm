/**
 * Post-delivery dual-track retrospective engine and cross-paper Swarm optimization backlog (`v1.7.0`, arch §5).
 * Layering contract (§1.2 R3): imports ONLY `node:*` and the 6 allowlisted hook modules below.
 */
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import {
  AUTHOR_FEEDBACK_REL, FORBIDDEN_OBJECT_KEYS, RETRO_CARD_REL, RETRO_PROPOSAL_REL,
  atomicWriteFile, atomicWriteJson, hasWindowsAdsStream, isPlainObject,
} from './lib-swarm-scope.mjs';
import { resolveApsUserHome, workspaceStateKey } from './core/host-profile.mjs';
import { isLedgerWriteSealed, readActiveRun, readLastCoordinatorTurnEnd, sealLedgerWrite } from './core/run-state.mjs';
import {
  STYLE_MAX_RULES, STYLE_RULE_MAX_CHARS, STYLE_SCOPES,
  applyStyleOps, cloneStyleProfile, createStyleProfile, detectGraduatedLintOverlap,
  findDuplicateTopicRule, getRetroPolicy, importStyleProfile, loadStyleProfile,
  readActiveStyle, resolveStylesHome, validateStyleRule,
} from './lib-style-profiles.mjs';
import {
  listProjectIncidents, redactManuscriptDiagnosticText, resolveDiagnosticsHome, summarizeFriction,
} from './lib-swarm-diagnostics.mjs';
import { lookupApprovedAuthorDecision } from './lib-revision-baseline.mjs';

// --- §5.1 Frozen constants & error class ---

export const RETRO_CARD_MAX_LINES = 45;
export const RETRO_STATES = Object.freeze([
  'NOOP_CLEAN', 'PENDING_YIELD', 'READY_TO_APPLY', 'APPLIED_IN_PLACE', 'APPLIED_CLONED', 'SKIPPED_THIS_PAPER_ONLY',
]);
export const RETRO_PROPOSAL_SCHEMA = 'aps-retro-proposal/1';
export const BACKLOG_SCHEMA = 'aps-optimization-backlog/1';
export const RETRO_BANNED_JARGON = Object.freeze([
  'pendingRetroApproval', 'frictionState', 'turnNonce', 'turnYielded',
  'styleOps', 'archItems', 'backlogKey', 'proposalSha256',
]);

export class RetroError extends Error {
  constructor(code, message, exitCode = 1, details = {}) {
    super(message);
    this.name = 'RetroError';
    this.code = String(code || 'RETRO_ERROR');
    this.exitCode = Number.isInteger(exitCode) ? exitCode : 1;
    this.details = isPlainObject(details) ? details : {};
  }
}
const FINAL_RETRO_STATES = new Set(['NOOP_CLEAN', 'APPLIED_IN_PLACE', 'APPLIED_CLONED', 'SKIPPED_THIS_PAPER_ONLY']);
const WIN_RESERVED_SEG_RE = /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\..*)?$/i;
const SAFE_BACKLOG_KEY_RE = /^[A-Za-z0-9_.:-]{3,120}$/;
const BACKLOG_SEEN_IN_CAP = 50;
const RESERVED_DECISION_META_KEYS = new Set(['schemaVersion', 'schema_version', 'decisions', 'updatedAt', 'updated_at']);
const SPOILER_FILE_EXTS = new Set(['tex', 'pdf', 'bib', 'py', 'csv', 'json', 'png']);
const PLUGIN_CODE_EXTS = new Set(['mjs', 'js', 'cjs', 'md', 'toml', 'sh', 'ps1']);
const SEVERITY_RANK = Object.freeze({ P0: 0, P1: 1, P2: 2 });
const BACKLOG_LEVEL_RANK = Object.freeze({ '🔴 P0': 0, '🟡 P1': 1, '🟢 P2': 2 });
const SCOPE_LABELS = Object.freeze({
  prose: { title: '行文与标点 (`prose`)', sync: '同步管住：写稿组 + 初稿/返修/盲读去 AI 审核组' },
  'figure-table': { title: '图表与数据呈现 (`figure-table`)', sync: '同步管住：写稿/排版组 + 图表与盲读去 AI 审核组' },
  'structure-rigor': { title: '结构与论证严密性 (`structure-rigor`)', sync: '同步管住：大纲/写稿组 + 审稿挑刺与逻辑审核组' },
  rebuttal: { title: '审稿回信语气与组织 (`rebuttal`)', sync: '同步管住：返修/排版组 + 返修与挑刺审核组' },
});
const DIM_MODULE_DEFAULTS = Object.freeze({
  D1: 'plugin/hooks/aps-runtime-cli.mjs', D2: 'plugin/hooks/lib-swarm-scope.mjs', D3: 'plugin/hooks/lib-prose-table-lint.mjs',
  D4: 'plugin/hooks/paper-tools-cli.mjs', D5: 'plugin/hooks/aps-runtime-cli.mjs', D6: 'plugin/hooks/aps-runtime-cli.mjs',
  D7: 'plugin/hooks/hook-entry.mjs', D8: 'plugin/hooks/lib-swarm-diagnostics.mjs',
});
const DIM_CATEGORY_LABELS = Object.freeze({
  D1: '权限边界与快照审计优化', D2: '钩子与盲读隔离墙优化', D3: '门禁与提示词对齐优化', D4: '外部编译工具链容错优化',
  D5: '收尾工单与运行锁闭环优化', D6: '命令行未预期异常修复', D7: '多宿主协议兼容性修复', D8: '智能体上报架构故障修复',
});

// --- L1 / L2 path anchoring & symlink-immune leaf write guards ---

function resolveWorkspaceRoot(cwd) {
  const raw = cwd === undefined || cwd === null || cwd === '' ? process.cwd() : cwd;
  if (typeof raw !== 'string' || raw.includes('\0')) throw new RetroError('RETRO_INVALID_PATH', 'Invalid workspace path.', 2);
  return path.resolve(raw);
}
function hasReservedOrInvalidSegment(rawPath, resolvedPath) {
  if (typeof rawPath !== 'string' || rawPath.includes('\0') || resolvedPath.includes('\0') || hasWindowsAdsStream(rawPath, resolvedPath)) return true;
  const strippedDrive = resolvedPath.replace(/^[A-Za-z]:/, '');
  return strippedDrive.includes(':') || strippedDrive.split(/[\\/]+/).filter(Boolean).some((seg) => WIN_RESERVED_SEG_RE.test(seg));
}
function verifySafeHierarchy(absPath, rootAbs, { requireParentsExist = false } = {}) {
  const resolvedTarget = path.resolve(absPath);
  if (hasReservedOrInvalidSegment(String(absPath), resolvedTarget)) {
    return { ok: false, code: 'RETRO_INVALID_PATH', msg: 'Target path contains forbidden device name, NUL byte, or ADS stream.' };
  }
  if (!rootAbs) return { ok: true, resolvedTarget, relNorm: '' };
  const resolvedRoot = path.resolve(rootAbs);
  const rel = path.relative(resolvedRoot, resolvedTarget);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) return { ok: false, code: 'RETRO_PATH_OUTSIDE_ROOT', msg: 'Target path escapes its authorized root boundary.' };
  if (fs.existsSync(resolvedRoot)) {
    const rootSt = fs.lstatSync(resolvedRoot);
    if (rootSt.isSymbolicLink() || !rootSt.isDirectory()) return { ok: false, code: 'RETRO_SYMLINK_FORBIDDEN', msg: 'Authorized root directory must not be a symbolic link.' };
  }
  const parts = rel.split(/[\\/]+/).filter(Boolean);
  let cur = resolvedRoot;
  for (let i = 0; i < parts.length - 1; i++) {
    cur = path.join(cur, parts[i]);
    if (!fs.existsSync(cur)) {
      if (requireParentsExist) return { ok: false, code: 'RETRO_INVALID_PATH', msg: 'Parent directory does not exist.' };
      continue;
    }
    const st = fs.lstatSync(cur);
    if (st.isSymbolicLink()) return { ok: false, code: 'RETRO_SYMLINK_FORBIDDEN', msg: 'Refusing to traverse symbolic link directory.' };
    if (!st.isDirectory()) return { ok: false, code: 'RETRO_INVALID_PATH', msg: 'Intermediate path segment is not a directory.' };
  }
  return { ok: true, resolvedTarget, relNorm: rel.replace(/\\/g, '/') };
}
function assertSafeLeafWrite(absPath, rootAbs) {
  const check = verifySafeHierarchy(absPath, rootAbs, { requireParentsExist: false });
  if (!check.ok) throw new RetroError(check.code, check.msg, 2);
  if (/^(?:inputs|deliverables)(?:\/|$)/.test(check.relNorm)) {
    throw new RetroError('RETRO_CLEANROOM_FORBIDDEN', 'Retro engine is strictly forbidden from touching inputs/ or deliverables/.', 2);
  }
  if (fs.existsSync(check.resolvedTarget)) {
    const leafSt = fs.lstatSync(check.resolvedTarget);
    if (leafSt.isSymbolicLink() || !leafSt.isFile()) throw new RetroError('RETRO_SYMLINK_FORBIDDEN', 'Target path exists as a symbolic link or non-regular file.', 2);
  }
}
function isSafeRegularFile(absPath, rootAbs = null) {
  try {
    const check = verifySafeHierarchy(absPath, rootAbs, { requireParentsExist: Boolean(rootAbs) });
    if (!check.ok || !fs.existsSync(check.resolvedTarget)) return false;
    const st = fs.lstatSync(check.resolvedTarget);
    return !st.isSymbolicLink() && st.isFile();
  } catch { return false; }
}
function safeReadRegularText(absPath, rootAbs = null, maxBytes = 2 * 1024 * 1024) {
  try {
    if (!isSafeRegularFile(absPath, rootAbs)) return null;
    return fs.lstatSync(absPath).size <= maxBytes ? fs.readFileSync(absPath, 'utf8') : null;
  } catch { return null; }
}
function safeReadJsonObject(absPath, rootAbs = null) {
  const raw = safeReadRegularText(absPath, rootAbs);
  if (raw === null) return null;
  try {
    const parsed = JSON.parse(raw);
    return isPlainObject(parsed) ? parsed : null;
  } catch { return null; }
}
function sanitizePlainClone(value) {
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map((v) => sanitizePlainClone(v));
  const out = {};
  for (const [k, v] of Object.entries(value)) if (!FORBIDDEN_OBJECT_KEYS.has(k)) out[k] = sanitizePlainClone(v);
  return out;
}

// --- L3 linear O(N) privacy, anti-spoiler & single-sentence checks (< 100 ms on 60 KB inputs) ---

const WIN_USER_PATH_RE = /[A-Za-z]:[\\/]+Users[\\/]+[A-Za-z0-9._-]+/;
const POSIX_USER_PATH_RE = /(?:^|[\s"'`(=:])\/(?:Users|home)\/[A-Za-z0-9._-]+/;
const SECRET_TOKEN_RE =
  /\b(?:Bearer[ \t]+[A-Za-z0-9._~+/=-]{8,}|(?:sk|pk|rk)-(?:live-|test-|proj-|ant-)?[A-Za-z0-9_-]{12,}|(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{16,}|github_pat_[A-Za-z0-9_]{16,}|(?:AKIA|ASIA)[0-9A-Z]{16}|xox[baprs]-[A-Za-z0-9-]{10,})/i;
const KV_SECRET_RE =
  /\b(?:api_key|apikey|access_token|auth_token|secret_key|client_secret|access_key|password|authorization|cookie|secret|token)[ \t]*[:=][ \t]*["']?[A-Za-z0-9._~+/=-]{8,}/i;
const SPOILER_INLINE_RE = /\b(?:fig|tab|sec|eq|alg|app):[\w:-]+|\\cite[a-z]*\{|\bReviewer[ \t]*#?\d|\bR\d+-Q\d+\b|\bp[ \t]*[<=>][ \t]*0?\.\d+/i;

function candidateHomeStrings(env = process.env) {
  const out = [];
  for (const item of [os.homedir(), env?.HOME, env?.USERPROFILE]) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim().replace(/[\\/]+$/, '');
    if (trimmed.length >= 4) out.push(trimmed, trimmed.replace(/\\/g, '/'), trimmed.replace(/\//g, '\\'));
  }
  return Array.from(new Set(out));
}

function detectPrivacyViolation(input, env = process.env) {
  const s = String(input || '');
  if (!s) return null;
  const lower = process.platform === 'win32' ? s.toLowerCase() : '';
  for (const homeStr of candidateHomeStrings(env)) {
    if (process.platform === 'win32' ? lower.includes(homeStr.toLowerCase()) : s.includes(homeStr)) {
      return { category: 'personal_home_path' };
    }
  }
  if (WIN_USER_PATH_RE.test(s) || POSIX_USER_PATH_RE.test(s)) return { category: 'personal_home_path' };
  if (SECRET_TOKEN_RE.test(s) || KV_SECRET_RE.test(s)) return { category: 'credential_or_api_token' };

  const wordRe = /[A-Za-z0-9_]+/g;
  let match;
  while ((match = wordRe.exec(s)) !== null) {
    const tok = match[0];
    if (tok.length >= 32 && /^[0-9a-fA-F]+$/.test(tok) && /[0-9]/.test(tok) && /[a-fA-F]/.test(tok)) {
      return { category: 'hex_secret_digest' };
    }
  }
  return null;
}

function hasLinearPercentageSpoiler(s) {
  let idx = s.indexOf('%');
  while (idx !== -1) {
    let p = idx - 1;
    while (p >= 0 && (s[p] === ' ' || s[p] === '\t')) p--;
    if (p >= 0 && s[p] >= '0' && s[p] <= '9') return true;
    idx = s.indexOf('%', idx + 1);
  }
  return false;
}

function hasLinearFileExtensionSpoiler(s) {
  if (!s.includes('.')) return false;
  const tokRe = /[\w.-]+/g;
  let match;
  while ((match = tokRe.exec(s)) !== null) {
    const tok = match[0];
    if (!tok.includes('.')) continue;
    const parts = tok.split('.');
    for (let i = 1; i < parts.length; i++) {
      if (parts[i - 1] && /\w/.test(parts[i - 1]) && SPOILER_FILE_EXTS.has(parts[i].toLowerCase())) return true;
    }
  }
  return false;
}

function detectPaperSpoiler(input) {
  const s = String(input || '');
  if (!s) return null;
  if (hasLinearFileExtensionSpoiler(s)) return { category: 'manuscript_filename' };
  if (SPOILER_INLINE_RE.test(s)) return { category: 'manuscript_reference_or_metric' };
  if (hasLinearPercentageSpoiler(s)) return { category: 'empirical_metric_value' };
  return null;
}

function passesInlineSingleSentenceLock(rawText, scope = 'prose', env = process.env) {
  if (typeof rawText !== 'string' || /[\r\n]/.test(rawText)) return false;
  const trimmed = rawText.trim();
  if (!trimmed || /^(?:[-*]\s|\d+\.\s)/.test(trimmed)) return false;
  const charCount = Array.from(trimmed).length;
  if (charCount < 1 || charCount > STYLE_RULE_MAX_CHARS) return false;
  const body = trimmed.replace(/[。！？!?；;.]\s*$/, '');
  if (/[。！？!?；;]/.test(body) || /\.(?=\s+\S)/.test(body)) return false;
  if (detectPrivacyViolation(trimmed, env) || detectPaperSpoiler(trimmed)) return false;
  if (typeof validateStyleRule === 'function') {
    const check = validateStyleRule(trimmed, { scope, existingRules: [], op: 'ADD' });
    if (check && check.ok === false) return false;
  }
  return true;
}

function inferRuleScope(text, explicitScope = '') {
  const norm = String(explicitScope || '').trim();
  if (STYLE_SCOPES.includes(norm)) return norm;
  const s = String(text || '');
  if (/回信|审稿人|回复信|rebuttal|response\s+letter|礼貌|致谢/i.test(s)) return 'rebuttal';
  if (/图表|题注|表头|表格|插图|caption|table|figure|单位|列宽/i.test(s)) return 'figure-table';
  if (/摘要|开篇|结构|折中|代价|局限|abstract|trade-?off|limitation|论证/i.test(s)) return 'structure-rigor';
  return 'prose';
}

function collapseSingleLine(s, maxChars = 400) {
  const flat = String(s || '').replace(/[\r\n\t]+/g, ' ').replace(/\s{2,}/g, ' ').trim();
  if (!flat) return '';
  const chars = Array.from(flat);
  return chars.length > maxChars ? `${chars.slice(0, maxChars - 1).join('')}…` : flat;
}

function sanitizeShortTag(val, maxLen = 40) {
  return typeof val === 'string' ? val.trim().replace(/[^A-Za-z0-9_.:-]/g, '').slice(0, maxLen) : '';
}

// --- §5.1 / §5.2 Author feedback ledger (`work/blackboard/author-feedback.jsonl`) ---

export function appendAuthorFeedback({ cwd, text, scope = '', proposedRule, source = 'coordinator', env = process.env } = {}) {
  const root = resolveWorkspaceRoot(cwd);
  if (typeof text !== 'string' || !text.trim()) throw new RetroError('EMPTY_FEEDBACK_TEXT', 'Author feedback text must be a non-empty string.', 2);
  const normScope = String(scope || '').trim();
  if (normScope && !STYLE_SCOPES.includes(normScope)) {
    throw new RetroError('INVALID_STYLE_SCOPE', `Invalid style scope "${normScope}". Expected one of: ${STYLE_SCOPES.join(', ')}.`, 2);
  }
  const privacyHit = detectPrivacyViolation(text, env);
  if (privacyHit) {
    throw new RetroError('STYLE_PRIVACY_VIOLATION', `Author feedback rejected by privacy guard (${privacyHit.category}).`, 1, { category: privacyHit.category });
  }
  const warnings = [];
  const spoilerHit = detectPaperSpoiler(text);
  if (spoilerHit) warnings.push({ code: 'STYLE_PAPER_SPECIFIC_SPOILER', category: spoilerHit.category });

  let cleanProposed = '';
  if (proposedRule !== undefined && proposedRule !== null && String(proposedRule).trim() !== '') {
    cleanProposed = String(proposedRule).trim();
    const pPriv = detectPrivacyViolation(cleanProposed, env);
    if (pPriv) throw new RetroError('STYLE_PRIVACY_VIOLATION', `proposedRule rejected by privacy guard (${pPriv.category}).`, 1, { category: pPriv.category });
    const pSpoil = detectPaperSpoiler(cleanProposed);
    if (pSpoil) throw new RetroError('STYLE_PAPER_SPECIFIC_SPOILER', `proposedRule rejected by anti-spoiler guard (${pSpoil.category}).`, 1, { category: pSpoil.category });
  }

  const ledgerAbs = path.join(root, ...AUTHOR_FEEDBACK_REL.split('/'));
  assertSafeLeafWrite(ledgerAbs, root);
  const existingLines = (safeReadRegularText(ledgerAbs, root) || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const entry = {
    seq: existingLines.length + 1,
    ts: new Date().toISOString(),
    scope: normScope,
    source: collapseSingleLine(source || 'coordinator', 40) || 'coordinator',
    text: collapseSingleLine(text, 600),
    ...(cleanProposed ? { proposedRule: cleanProposed } : {}),
  };
  atomicWriteFile(ledgerAbs, `${[...existingLines, JSON.stringify(entry)].join('\n')}\n`);
  sealLedgerWrite({ cwd: root, rel: AUTHOR_FEEDBACK_REL, env });
  return { entry, warnings, written: [AUTHOR_FEEDBACK_REL] };
}

// --- §5.2 Five-source read-only workspace signal harvesting ---

function readAuthorFeedbackEntries(root) {
  const raw = safeReadRegularText(path.join(root, ...AUTHOR_FEEDBACK_REL.split('/')), root);
  const items = [];
  if (raw) {
    for (const rawLine of raw.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line) continue;
      try {
        const obj = JSON.parse(line);
        if (!isPlainObject(obj) || typeof obj.text !== 'string' || !obj.text.trim()) continue;
        const prop = typeof obj.proposedRule === 'string' && obj.proposedRule.trim() ? { proposedRule: obj.proposedRule.trim() } : {};
        const opObj = typeof obj.op === 'string' ? { op: obj.op.trim().toUpperCase() } : {};
        const rObj = typeof obj.ruleId === 'string' ? { ruleId: obj.ruleId.trim() } : {};
        items.push({
          seq: Number.isInteger(obj.seq) && obj.seq > 0 ? obj.seq : items.length + 1,
          ts: typeof obj.ts === 'string' ? obj.ts : '',
          scope: typeof obj.scope === 'string' && STYLE_SCOPES.includes(obj.scope.trim()) ? obj.scope.trim() : '',
          text: obj.text.trim(), ...prop, ...opObj, ...rObj,
          source: typeof obj.source === 'string' ? obj.source : 'coordinator',
        });
      } catch { /* ignore malformed JSONL line */ }
    }
  }
  const draftRaw = safeReadRegularText(path.join(root, 'work', '08-reviews', 'audit', 'retro-draft.json'), root);
  if (!draftRaw) return items;
  try {
    const parsed = JSON.parse(draftRaw);
    const list = Array.isArray(parsed) ? parsed : isPlainObject(parsed) ? (parsed.drafts || parsed.items || parsed.rules || parsed.proposedRules || null) : null;
    if (Array.isArray(list)) {
      for (const item of list) {
        if (!isPlainObject(item)) continue;
        const condensed = String(item.proposedRule ?? item.rule ?? '').trim();
        const op = typeof item.op === 'string' ? item.op.trim().toUpperCase() : '';
        const ruleId = typeof item.ruleId === 'string' ? item.ruleId.trim() : '';
        const scope = typeof item.scope === 'string' && STYLE_SCOPES.includes(item.scope.trim()) ? item.scope.trim() : '';
        const targetSeq = Number.isInteger(item.seq) ? item.seq : Number.isInteger(item.feedbackSeq) ? item.feedbackSeq : null;
        const target = targetSeq !== null ? items.find((fb) => fb.seq === targetSeq) : null;
        if (target) {
          if (condensed) target.proposedRule = condensed;
          if (scope && !target.scope) target.scope = scope;
          if (op) target.op = op;
          if (ruleId) target.ruleId = ruleId;
          continue;
        }
        if (condensed || (op === 'DELETE' && ruleId)) {
          const fallbackText = typeof item.text === 'string' && item.text.trim() ? item.text.trim() : typeof item.basis === 'string' ? item.basis.trim() : condensed;
          items.push({
            seq: items.length + 1, ts: typeof item.ts === 'string' ? item.ts : '', scope, text: fallbackText,
            ...(condensed ? { proposedRule: condensed } : {}), ...(op ? { op } : {}), ...(ruleId ? { ruleId } : {}),
            source: 'retro-draft',
          });
        }
      }
    } else if (isPlainObject(parsed)) {
      for (const [k, val] of Object.entries(parsed)) {
        if (FORBIDDEN_OBJECT_KEYS.has(k) || !/^\d+$/.test(k)) continue;
        const target = items.find((fb) => fb.seq === Number(k));
        if (!target) continue;
        if (typeof val === 'string' && val.trim()) target.proposedRule = val.trim();
        else if (isPlainObject(val) && typeof val.proposedRule === 'string' && val.proposedRule.trim()) {
          target.proposedRule = val.proposedRule.trim();
          if (typeof val.scope === 'string' && STYLE_SCOPES.includes(val.scope.trim()) && !target.scope) target.scope = val.scope.trim();
        }
      }
    }
  } catch { /* ignore malformed retro-draft.json */ }
  return items;
}

function readAuthorDecisionSummaries(root) {
  const seen = new Set();
  const summaries = [];
  const pushEntry = (obj, fallbackId, ent) => {
    if (!isPlainObject(ent)) return;
    const id = sanitizeShortTag(String(ent.decisionId ?? ent.decision_id ?? ent.id ?? fallbackId ?? ''), 64);
    if (!id || FORBIDDEN_OBJECT_KEYS.has(id) || seen.has(id)) return;
    seen.add(id);
    const check = lookupApprovedAuthorDecision(obj, id);
    const statusRaw = typeof ent.status === 'string' ? ent.status.trim().toLowerCase() : '';
    summaries.push({
      id, decisionId: id, approved: Boolean(check.approved),
      status: statusRaw ? sanitizeShortTag(statusRaw, 24) : check.approved ? 'approved' : 'pending',
      category: sanitizeShortTag(String(ent.category ?? ent.kind ?? ''), 48),
      choice: sanitizeShortTag(String(ent.choice ?? ent.selectedOption ?? ent.tendency ?? ''), 24),
    });
  };
  for (const rel of ['work/blackboard/author-decisions.json', 'work/00-intake/author-decisions.json']) {
    const obj = safeReadJsonObject(path.join(root, ...rel.split('/')), root);
    if (!obj) continue;
    if (Array.isArray(obj.decisions)) for (const item of obj.decisions) pushEntry(obj, '', item);
    else if (isPlainObject(obj.decisions)) for (const [k, v] of Object.entries(obj.decisions)) if (!FORBIDDEN_OBJECT_KEYS.has(k)) pushEntry(obj, k, v);
    for (const [k, v] of Object.entries(obj)) {
      if (!FORBIDDEN_OBJECT_KEYS.has(k) && !RESERVED_DECISION_META_KEYS.has(k) && isPlainObject(v)) pushEntry(obj, k, v);
    }
  }
  return summaries;
}

function walkAuditFiles(dirAbs, rootAbs, depth, acc) {
  if (depth > 6) return;
  let entries;
  try { entries = fs.readdirSync(dirAbs, { withFileTypes: true }); } catch { return; }
  for (const ent of entries) {
    const childAbs = path.join(dirAbs, ent.name);
    let st;
    try { st = fs.lstatSync(childAbs); } catch { continue; }
    if (st.isSymbolicLink()) continue;
    if (st.isDirectory()) walkAuditFiles(childAbs, rootAbs, depth + 1, acc);
    else if (st.isFile()) {
      const relPosix = path.relative(rootAbs, childAbs).replace(/\\/g, '/');
      if (/^work\/(?:[^/]+\/)*audit\/[^/]+\.(?:md|json)$/i.test(relPosix)) acc.push({ abs: childAbs, rel: relPosix });
    }
  }
}

function collectAuditReviseHotspots(root) {
  const workAbs = path.join(root, 'work');
  try {
    if (!fs.existsSync(workAbs)) return [];
    const st = fs.lstatSync(workAbs);
    if (st.isSymbolicLink() || !st.isDirectory()) return [];
  } catch { return []; }

  const auditFiles = [];
  walkAuditFiles(workAbs, root, 0, auditFiles);
  auditFiles.sort((a, b) => a.rel.localeCompare(b.rel));

  const counts = new Map();
  const bump = (tool, ruleCode, delta) => {
    if (delta <= 0) return;
    const key = `${tool}::${ruleCode}`;
    const cur = counts.get(key) || { tool, ruleCode, count: 0 };
    cur.count += delta;
    counts.set(key, cur);
  };

  for (const file of auditFiles) {
    if (file.rel.endsWith('/retro-draft.json')) continue;
    const safeStage = sanitizeShortTag(file.rel.split('/')[1] || 'work', 32) || 'work';
    const tool = path.basename(file.rel).toLowerCase().startsWith('deai-') ? 'deai-checker' : 'audit-gate';
    if (file.rel.toLowerCase().endsWith('.md')) {
      const text = safeReadRegularText(file.abs, root, 512 * 1024);
      if (!text) continue;
      const deaiMatches = text.match(/\bDEAI_VERDICT[ \t]*:[ \t]*REVISE\b/g);
      if (deaiMatches?.length) bump('deai-checker', `DEAI_REVISE_${safeStage}`, deaiMatches.length);
      const verdictMatches = text.replace(/\bDEAI_VERDICT[ \t]*:[ \t]*REVISE\b/g, '').match(/\bVERDICT[ \t]*:[ \t]*REVISE\b/g);
      if (verdictMatches?.length) bump(tool, `AUDIT_REVISE_${safeStage}`, verdictMatches.length);
    } else {
      const obj = safeReadJsonObject(file.abs, root);
      const verdict = String(obj?.verdict ?? obj?.deaiVerdict ?? obj?.status ?? '').trim().toUpperCase();
      if (verdict === 'REVISE') bump(tool, `AUDIT_REVISE_${safeStage}`, 1);
    }
  }
  return Array.from(counts.values()).filter((item) => item.count >= 2);
}

function classifyAmendmentReasonCategory(rawCategory, rawText) {
  const explicit = sanitizeShortTag(rawCategory, 48).toLowerCase();
  if (explicit && /^[a-z0-9][a-z0-9_-]{1,47}$/.test(explicit)) return explicit;
  const s = String(rawText || '');
  if (/supplement|appendix|companion|补充材料|附录/i.test(s)) return 'companion-symbol-prescan';
  if (/notation|symbol|anchor|equation|formula|角标|符号|公式/i.test(s)) return 'notation-sync-prescan';
  if (/citation|bib|reference|文献|引用/i.test(s)) return 'citation-scope-prescan';
  if (/table|figure|caption|图表|表格/i.test(s)) return 'figure-table-scope-prescan';
  return 'contract-scope-prescan';
}

function inferRoleFromTicketId(ticketId, explicitRole = '') {
  const r = sanitizeShortTag(explicitRole, 40).toLowerCase();
  if (r) return r;
  const m = String(ticketId || '').match(/^([a-z][a-z0-9-]*?)-amend-\d+/i);
  return m ? m[1].toLowerCase() : 'paper-reviser';
}

function readScopeAmendments(root) {
  const byKey = new Map();
  const ticketsDir = path.join(root, 'work', 'blackboard', 'tickets');
  try {
    if (fs.existsSync(ticketsDir)) {
      const dirSt = fs.lstatSync(ticketsDir);
      if (!dirSt.isSymbolicLink() && dirSt.isDirectory()) {
        for (const name of fs.readdirSync(ticketsDir).sort()) {
          if (!name.toLowerCase().endsWith('.json') || !/-amend-/i.test(name)) continue;
          const obj = safeReadJsonObject(path.join(ticketsDir, name), root);
          if (!obj) continue;
          const ticketId = sanitizeShortTag(String(obj.ticket_id ?? obj.ticketId ?? name.replace(/\.json$/i, '')), 64);
          if (!ticketId) continue;
          const reasonHint = [obj.context?.trigger_reason, obj.context?.proposedAmendment?.summary, obj.summary, obj.reason].filter((v) => typeof v === 'string').join(' ');
          byKey.set(ticketId, {
            id: ticketId, ticketId, role: inferRoleFromTicketId(ticketId, String(obj.requester ?? obj.role ?? '')),
            reasonCategory: classifyAmendmentReasonCategory(String(obj.reasonCategory ?? obj.category ?? ''), reasonHint),
            status: sanitizeShortTag(String(obj.status ?? 'open'), 24).toLowerCase() || 'open',
          });
        }
      }
    }
  } catch { /* ignore unreadable tickets dir */ }
  const contractObj = safeReadJsonObject(path.join(root, 'work', '09-revisions', 'revision-contract.json'), root);
  for (const [i, ah] of (Array.isArray(contractObj?.amendmentHistory) ? contractObj.amendmentHistory : []).entries()) {
    if (!isPlainObject(ah)) continue;
    const ticketId = sanitizeShortTag(String(ah.ticketId ?? ah.ticket_id ?? ''), 64);
    const amendId = sanitizeShortTag(String(ah.amendmentId ?? `AMEND-${String(i + 1).padStart(2, '0')}`), 64);
    const dedupKey = ticketId || amendId;
    if (!dedupKey || byKey.has(dedupKey)) continue;
    byKey.set(dedupKey, {
      id: amendId || dedupKey, ticketId: ticketId || '', role: inferRoleFromTicketId(ticketId, String(ah.role ?? ah.requester ?? '')),
      reasonCategory: classifyAmendmentReasonCategory(String(ah.reasonCategory ?? ah.category ?? ''), typeof ah.summary === 'string' ? ah.summary : ''),
      status: 'applied',
    });
  }
  return Array.from(byKey.values());
}

export function harvestRetroSignals({ cwd, env = process.env } = {}) {
  const root = resolveWorkspaceRoot(cwd);
  const feedback = readAuthorFeedbackEntries(root);
  const decisions = readAuthorDecisionSummaries(root);
  let friction = [];
  try {
    const res = typeof summarizeFriction === 'function' ? summarizeFriction(root, { env }) : [];
    if (Array.isArray(res)) friction = res;
  } catch { friction = []; }

  const hotspotMap = new Map();
  const recordHotspot = (tool, ruleCode, count) => {
    const key = `${tool}::${ruleCode}`;
    const prev = hotspotMap.get(key);
    if (!prev || count > prev.count) hotspotMap.set(key, { tool, ruleCode, count });
  };
  for (const item of friction) {
    if (!isPlainObject(item)) continue;
    const count = Number(item.consecutiveCount ?? item.count ?? 0);
    if (count < 2 && item.escalated !== true) continue;
    recordHotspot(sanitizeShortTag(String(item.tool || 'lint'), 40) || 'lint', sanitizeShortTag(String(item.ruleCode || 'UNKNOWN_RULE'), 60) || 'UNKNOWN_RULE', Math.max(count, 2));
  }
  for (const auditHot of collectAuditReviseHotspots(root)) recordHotspot(auditHot.tool, auditHot.ruleCode, auditHot.count);
  const reviseHotspots = Array.from(hotspotMap.values()).sort((a, b) => b.count - a.count || a.tool.localeCompare(b.tool) || a.ruleCode.localeCompare(b.ruleCode));
  let incidents = [];
  try {
    const res = typeof listProjectIncidents === 'function' ? listProjectIncidents(root) : [];
    if (Array.isArray(res)) incidents = res;
  } catch { incidents = []; }
  return { feedback, decisions, reviseHotspots, amendments: readScopeAmendments(root), incidents, friction };
}

// --- §5.2–§5.4 Deterministic dual-track proposal builder & <=45-line plain-language retro card ---

function normalizeActiveStyleInput(activeStyle) {
  if (!isPlainObject(activeStyle)) return { state: 'UNSELECTED', enabled: false, source: '', profile: null };
  if (typeof activeStyle.state === 'string' && 'active' in activeStyle) {
    const act = isPlainObject(activeStyle.active) ? activeStyle.active : null;
    const prof = act && isPlainObject(act.profile) ? act.profile : null;
    return { state: activeStyle.state, enabled: Boolean(act?.enabled && prof), source: typeof act?.source === 'string' ? act.source : '', profile: prof };
  }
  if ('profile' in activeStyle) {
    const prof = isPlainObject(activeStyle.profile) ? activeStyle.profile : null;
    const enabled = Boolean(prof && activeStyle.enabled !== false);
    return { state: enabled ? 'LOCKED_ACTIVE' : 'LOCKED_NONE', enabled, source: typeof activeStyle.source === 'string' ? activeStyle.source : '', profile: prof };
  }
  if (typeof activeStyle.id === 'string' && Array.isArray(activeStyle.rules)) {
    return { state: 'LOCKED_ACTIVE', enabled: true, source: typeof activeStyle.source === 'string' ? activeStyle.source : 'global', profile: activeStyle };
  }
  return { state: 'UNSELECTED', enabled: false, source: '', profile: null };
}

const GENERIC_DIR_NAMES = new Set(['plugin', 'hooks', 'core', 'adapters', 'work', 'tests', 'scripts', 'orchestrator', 'hosts', 'deliverables', 'inputs', 'dist']);

function redactAndScrubText(raw, maxLen = 220, workspaceRoot = '') {
  let text = collapseSingleLine(raw, maxLen * 2);
  if (!text) return '';
  if (workspaceRoot && typeof workspaceRoot === 'string') {
    const abs = path.resolve(workspaceRoot).replace(/[\\/]+$/, '');
    for (const v of [abs, abs.replace(/\\/g, '/'), abs.replace(/\//g, '\\')]) if (v.length >= 4) text = text.split(v).join('<workspace>');
    const base = path.basename(abs);
    if (base.length >= 4 && !GENERIC_DIR_NAMES.has(base.toLowerCase())) text = text.split(base).join('<workspace>');
  }
  if (typeof redactManuscriptDiagnosticText === 'function') {
    try { text = redactManuscriptDiagnosticText(text, maxLen * 2); } catch { /* fallback below */ }
  }
  text = text
    .replace(/deliverables\/[^/\s]+\//gi, 'deliverables/<paper-bundle>/')
    .replace(/\\(?:title|author|caption|section|subsection|cite[a-z]*)\{[^}]{0,200}\}/gi, '<tex-redacted>')
    .replace(/\b(?:fig|tab|sec|eq|alg|app):[\w:-]+/gi, '<label>')
    .replace(/\bReviewer[ \t]*#?\d+/gi, 'Reviewer')
    .replace(/\bR\d+-Q\d+\b/g, '<comment-id>')
    .replace(/\b([\w.-]{1,80})\.([A-Za-z0-9]{2,6})\b/g, (full, _stem, ext) => {
      const lowerExt = ext.toLowerCase();
      return PLUGIN_CODE_EXTS.has(lowerExt) ? full : SPOILER_FILE_EXTS.has(lowerExt) ? '<manuscript-file>' : full;
    })
    .replace(/(?:[A-Za-z0-9_.-]+[\\/])+<manuscript-file>/g, '<manuscript-file>');
  return collapseSingleLine(text, maxLen);
}

function scrubBannedJargonAndCamelCase(raw, maxChars = 160) {
  let text = collapseSingleLine(raw, maxChars * 2);
  if (!text) return '';
  for (const banned of RETRO_BANNED_JARGON) text = text.replace(new RegExp(banned, 'gi'), '内部标记');
  const segments = text.split(/(`(?:[a-z0-9][a-z0-9_-]{1,47}|R-\d{2,3})`)/g);
  for (let i = 0; i < segments.length; i += 2) {
    segments[i] = segments[i]
      .replace(/\bLaTeX\b/g, '排版源码')
      .replace(/\bBibTeX\b/g, '文献库')
      .replace(/[a-z]+[A-Z][a-zA-Z]+/g, (m) => m.replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase());
  }
  return collapseSingleLine(segments.join(''), maxChars);
}

function buildBasisSummary(rawText) {
  const clean = scrubBannedJargonAndCamelCase(redactAndScrubText(rawText, 72), 64);
  return clean ? `根据本篇你记录的写作偏好提炼（${clean}）。` : '根据本篇你记录的写作偏好提炼。';
}

function modulePathForIncident(dimension, toolOrModule = '') {
  const mod = String(toolOrModule || '').trim().replace(/\\/g, '/');
  if (mod && (mod.startsWith('plugin/') || mod.startsWith('scripts/') || mod.startsWith('orchestrator/'))) {
    return sanitizeShortTag(mod.replace(/\//g, '__'), 120).replace(/__/g, '/');
  }
  if (mod && /^[a-z0-9][a-z0-9/_.-]*\.mjs$/i.test(mod)) return `plugin/hooks/${mod.replace(/^(?:\.\/|plugin\/hooks\/)/, '')}`;
  return DIM_MODULE_DEFAULTS[dimension] || 'plugin/hooks/lib-swarm-diagnostics.mjs';
}

export function buildRetroProposal({ signals, activeStyle } = {}) {
  const sig = isPlainObject(signals) ? signals : {};
  const normActive = normalizeActiveStyleInput(activeStyle);
  const workingRules = Array.isArray(normActive.profile?.rules)
    ? normActive.profile.rules.filter((r) => isPlainObject(r) && typeof r.rule === 'string').map((r, idx) => ({
        id: typeof r.id === 'string' && /^R-\d{2,3}$/.test(r.id) ? r.id : `R-${String(idx + 1).padStart(2, '0')}`,
        scope: STYLE_SCOPES.includes(r.scope) ? r.scope : 'prose',
        rule: r.rule.trim(),
      }))
    : [];

  const styleOps = [];
  const needsCondensation = [];

  for (const fb of Array.isArray(sig.feedback) ? sig.feedback : []) {
    if (!isPlainObject(fb)) continue;
    const explicitOp = typeof fb.op === 'string' ? fb.op.trim().toUpperCase() : '';
    const explicitRuleId = typeof fb.ruleId === 'string' ? fb.ruleId.trim() : '';

    if (explicitOp === 'DELETE' && explicitRuleId) {
      const idx = workingRules.findIndex((r) => r.id === explicitRuleId);
      if (idx !== -1) {
        const [removed] = workingRules.splice(idx, 1);
        styleOps.push({ op: 'DELETE', ruleId: explicitRuleId, scope: removed.scope, prevRule: removed.rule, basis: buildBasisSummary(fb.text || '作者要求移除该旧规则') });
      }
      continue;
    }

    const hasExplicitProposed = typeof fb.proposedRule === 'string' && fb.proposedRule.trim() !== '';
    const candidateText = hasExplicitProposed ? fb.proposedRule.trim() : typeof fb.text === 'string' ? fb.text.trim() : '';
    if (!candidateText) continue;
    const scope = inferRuleScope(candidateText, fb.scope);

    if (!hasExplicitProposed && !passesInlineSingleSentenceLock(candidateText, scope)) {
      needsCondensation.push({ seq: Number.isInteger(fb.seq) ? fb.seq : needsCondensation.length + 1, scope, reason: '需浓缩为一句话' });
      continue;
    }

    const applyInPlaceUpdate = (target) => {
      if (target.rule === candidateText) return;
      const prevRule = target.rule;
      target.rule = candidateText;
      target.scope = scope;
      styleOps.push({ op: 'UPDATE', ruleId: target.id, scope, rule: candidateText, prevRule, basis: buildBasisSummary(fb.text || candidateText) });
    };

    if (explicitOp === 'UPDATE' && explicitRuleId) {
      const target = workingRules.find((r) => r.id === explicitRuleId);
      if (target) {
        applyInPlaceUpdate(target);
        continue;
      }
    }

    let dup = null;
    if (typeof findDuplicateTopicRule === 'function' && explicitOp !== 'ADD') {
      try { dup = findDuplicateTopicRule(candidateText, scope, workingRules); } catch { dup = null; }
    }
    if (dup && typeof dup.ruleId === 'string') {
      const target = workingRules.find((r) => r.id === dup.ruleId);
      if (target) {
        applyInPlaceUpdate(target);
        continue;
      }
    }

    if (workingRules.some((r) => r.scope === scope && r.rule === candidateText)) continue;
    styleOps.push({ op: 'ADD', scope, rule: candidateText, basis: buildBasisSummary(fb.text || candidateText) });
    workingRules.push({ id: `R-${String(workingRules.length + 1).padStart(2, '0')}`, scope, rule: candidateText });
  }

  const archMap = new Map();
  const upsertArchItem = (item) => {
    if (!item || !SAFE_BACKLOG_KEY_RE.test(item.key)) return;
    const prev = archMap.get(item.key);
    if (!prev) { archMap.set(item.key, item); return; }
    if ((SEVERITY_RANK[item.severity] ?? 2) < (SEVERITY_RANK[prev.severity] ?? 2)) prev.severity = item.severity;
    prev.occurrences = Math.max(prev.occurrences || 1, item.occurrences || 1);
  };

  const combinedHotspots = [...(Array.isArray(sig.reviseHotspots) ? sig.reviseHotspots : [])];
  for (const fr of Array.isArray(sig.friction) ? sig.friction : []) {
    if (!isPlainObject(fr)) continue;
    const cnt = Number(fr.consecutiveCount ?? fr.count ?? 0);
    if (cnt >= 2 || fr.escalated === true) combinedHotspots.push({ tool: String(fr.tool || 'lint'), ruleCode: String(fr.ruleCode || 'GATE_RULE'), count: Math.max(cnt, 2) });
  }
  const toolModMap = { 'stop-gate': 'plugin/hooks/stop-gate.mjs', 'deai-checker': 'plugin/skills/accept-paper-swarm-deai-checker/SKILL.md', 'response-letter-lint': 'plugin/hooks/paper-tools-cli.mjs' };
  for (const hs of combinedHotspots) {
    if (!isPlainObject(hs) || Number(hs.count || 0) < 2) continue;
    const tool = sanitizeShortTag(String(hs.tool || 'lint'), 36) || 'lint';
    const ruleCode = sanitizeShortTag(String(hs.ruleCode || 'RULE'), 52) || 'RULE';
    const occ = Number(hs.count) || 2;
    upsertArchItem({
      key: `D3:${tool}:${ruleCode}`, severity: 'P1', occurrences: occ, categoryLabel: '门禁与提示词对齐优化',
      modulePath: toolModMap[tool] || 'plugin/hooks/lib-prose-table-lint.mjs',
      suggestion: redactAndScrubText(`规则 ${tool} (${ruleCode}) 在单篇内连续打回 ${occ} 次；建议将该高频门禁约束前置写入对应写手技能的首轮自检清单以消除拉锯。`, 220),
    });
  }
  const amendGroups = new Map();
  for (const am of Array.isArray(sig.amendments) ? sig.amendments : []) {
    if (!isPlainObject(am)) continue;
    const cat = classifyAmendmentReasonCategory(am.reasonCategory || '', '');
    amendGroups.set(cat, (amendGroups.get(cat) || 0) + 1);
  }
  for (const [cat, count] of amendGroups.entries()) {
    const hintText = cat === 'companion-symbol-prescan'
      ? `本次执行因补充材料或附录关联符号中途暂停申请了 ${count} 次范围扩权；建议优化开局挑刺审核阶段自动预扫补充材料同名符号一次性请示。`
      : `本次执行中途触发了 ${count} 次计划外范围扩权 (${cat})；建议在返修合同初始化阶段增强跨章节依赖预扫描以减少中途停顿。`;
    upsertArchItem({
      key: `AMEND:${cat}`, severity: 'P1', occurrences: count, categoryLabel: '返修合同预判优化',
      modulePath: 'plugin/skills/accept-paper-swarm-critic-checker/SKILL.md', suggestion: redactAndScrubText(hintText, 220),
    });
  }
  const hasSpecificD3 = Array.from(archMap.keys()).some((k) => k.startsWith('D3:'));
  for (const inc of Array.isArray(sig.incidents) ? sig.incidents : []) {
    if (!isPlainObject(inc)) continue;
    const dim = sanitizeShortTag(String(inc.dimension || 'D8').toUpperCase(), 8);
    if (!/^D[1-8]$/.test(dim)) continue;
    const code = sanitizeShortTag(String(inc.code || 'INCIDENT').toUpperCase(), 64) || 'INCIDENT';
    if (dim === 'D3' && code === 'GATE_RETRY_FRICTION' && hasSpecificD3) continue;
    const sev = inc.severity === 'P0' || inc.severity === 'P1' || inc.severity === 'P2' ? inc.severity : dim === 'D6' ? 'P0' : 'P1';
    upsertArchItem({
      key: `${dim}:${code}`, severity: sev, occurrences: Number(inc.occurrences ?? inc.count ?? 1) || 1,
      categoryLabel: DIM_CATEGORY_LABELS[dim] || '智能体上报架构故障修复', modulePath: modulePathForIncident(dim, inc.module),
      suggestion: redactAndScrubText(inc.humanSummary || `捕获 ${dim} (${code}) 运行期架构异常，建议补充边界守卫与回归测试。`, 180),
    });
  }
  if (typeof detectGraduatedLintOverlap === 'function' && workingRules.length > 0) {
    try {
      const overlaps = detectGraduatedLintOverlap({ id: normActive.profile?.id || 'active', rules: workingRules });
      for (const ov of Array.isArray(overlaps) ? overlaps : []) {
        if (!isPlainObject(ov)) continue;
        const ruleId = typeof ov.ruleId === 'string' && /^R-\d{2,3}$/.test(ov.ruleId) ? ov.ruleId : 'R-01';
        const lintRules = Array.isArray(ov.lintRules) ? ov.lintRules.map((x) => sanitizeShortTag(String(x), 48)).filter(Boolean) : [];
        if (!lintRules[0]) continue;
        upsertArchItem({
          key: `GRADUATE:${lintRules[0]}`, severity: 'P2', occurrences: 1, categoryLabel: '已转代码硬门禁瘦身提示',
          modulePath: 'plugin/hooks/lib-style-profiles.mjs', ruleId, lintRules,
          suggestion: redactAndScrubText(`个人风格 ${ruleId} 的核心检查子集已由插件内置代码门禁 (${lintRules.slice(0, 3).join(', ')}) 默认硬拦截；可保留以强化初稿直出率，或按需删除腾出槽位。`, 220),
        });
      }
    } catch { /* ignore overlap detector errors */ }
  }

  const archItems = Array.from(archMap.values()).sort(
    (a, b) => (SEVERITY_RANK[a.severity] ?? 2) - (SEVERITY_RANK[b.severity] ?? 2) || (b.occurrences || 1) - (a.occurrences || 1) || a.key.localeCompare(b.key)
  );
  return { styleOps, archItems, needsCondensation };
}

function cardViolatesPlainLanguage(text) {
  if (text.split(/\r?\n/).length > RETRO_CARD_MAX_LINES) return true;
  const lower = text.toLowerCase();
  if (RETRO_BANNED_JARGON.some((b) => lower.includes(b.toLowerCase()))) return true;
  return /[a-z]+[A-Z][a-zA-Z]+/.test(text.replace(/`(?:[a-z0-9][a-z0-9_-]{1,47}|R-\d{2,3})`/g, ''));
}

export function renderRetroCard({ proposal, activeStyle, retroId = 'RETRO-001' } = {}) {
  const prop = isPlainObject(proposal) ? proposal : {};
  const styleOps = Array.isArray(prop.styleOps) ? prop.styleOps : [];
  const archItems = Array.isArray(prop.archItems) ? prop.archItems : [];
  const needsCondensation = Array.isArray(prop.needsCondensation) ? prop.needsCondensation : [];

  const normActive = normalizeActiveStyleInput(activeStyle);
  const prof = normActive.profile;
  const styleId = typeof prof?.id === 'string' && /^[a-z0-9][a-z0-9_-]{1,47}$/.test(prof.id) ? prof.id : '';
  const styleLabel = scrubBannedJargonAndCamelCase(prof?.label || styleId || '未命名风格', 48);
  const baseCount = Array.isArray(prof?.rules) ? prof.rules.length : 0;
  const nextGenLabel = `gen-${String((Number(prof?.generation) || 0) + 1).padStart(3, '0')}`;
  const safeRetroId = scrubBannedJargonAndCamelCase(String(retroId || 'RETRO-001'), 24) || 'RETRO-001';

  const assembleCard = ({ includeBasis, includePrevRule, maxOps, maxArch }) => {
    const lines = [`# 论文收官极简复盘卡（${safeRetroId} · 本次挂载风格：${styleId ? `\`${styleId}\`「${styleLabel}」` : '未挂载个人风格'}）`, ''];
    if (styleOps.length === 0) {
      lines.push('## 一、个人写作风格包更新提案（0 变动）', '本篇未提新写作规矩，当前风格包保持不变（0 变动）。');
      if (needsCondensation.length > 0) lines.push(`- 提示：另有 ${needsCondensation.length} 条原话记录需浓缩为一句话（90 字内单句且零单篇剧透）后方可入库。`);
    } else {
      let delta = 0;
      for (const op of styleOps) delta += op?.op === 'ADD' ? 1 : op?.op === 'DELETE' ? -1 : 0;
      lines.push(`## 一、个人写作风格包更新提案（共 ${styleOps.length} 条变动 · 更新后为 ${Math.max(0, baseCount + delta)}/${STYLE_MAX_RULES} 条）`);
      const shownOps = styleOps.slice(0, maxOps);
      for (let i = 0; i < shownOps.length; i++) {
        const op = shownOps[i] || {};
        const kind = String(op.op || 'ADD').toUpperCase();
        const scopeMeta = SCOPE_LABELS[STYLE_SCOPES.includes(op.scope) ? op.scope : 'prose'];
        const rId = typeof op.ruleId === 'string' && /^R-\d{2,3}$/.test(op.ruleId) ? op.ruleId : 'R-01';
        const safeRule = scrubBannedJargonAndCamelCase(op.rule || '', 110);
        const safePrev = scrubBannedJargonAndCamelCase(op.prevRule || '', 100);
        const safeBasis = scrubBannedJargonAndCamelCase(op.basis || '', 80);
        if (kind === 'UPDATE') {
          lines.push(`- **OP-${i + 1} 【原地合并改写 \`${rId}\` · ${scopeMeta.title}】**（${scopeMeta.sync}）`);
          if (includePrevRule && safePrev) lines.push(`  - **原 \`${rId}\`**：${safePrev}`);
          lines.push(`  - **新 \`${rId}\`（1 句话）**：${safeRule}`);
        } else if (kind === 'DELETE') {
          lines.push(`- **OP-${i + 1} 【删除旧规则 \`${rId}\` · ${scopeMeta.title}】**`);
          if (includePrevRule && safePrev) lines.push(`  - **待删 \`${rId}\`**：${safePrev}`);
        } else {
          lines.push(`- **OP-${i + 1} 【新增 1 句话规则 · ${scopeMeta.title}】**（${scopeMeta.sync}）`, `  - **新规则（1 句话）**：${safeRule}`);
        }
        if (includeBasis && safeBasis) lines.push(`  - *依据*：${safeBasis}`);
      }
      if (styleOps.length > shownOps.length) lines.push(`- *其余 ${styleOps.length - shownOps.length} 条风格变更已记录于提案单中。*`);
    }

    lines.push('', '## 二、本次暴露的 Swarm 架构自身可优化点（已汇入本机架构待办池，绝不写入风格包）');
    if (archItems.length === 0) {
      lines.push('本次运行全链路一次通过，Swarm 架构零卡点。');
    } else {
      const shownArch = archItems.slice(0, maxArch);
      for (let i = 0; i < shownArch.length; i++) {
        const item = shownArch[i] || {};
        const badge = item.severity === 'P0' ? '🔴' : item.severity === 'P1' ? '🟡' : '🟢';
        lines.push(`${i + 1}. **${badge} [${scrubBannedJargonAndCamelCase(item.categoryLabel || '架构优化项', 28)}]**：${scrubBannedJargonAndCamelCase(item.suggestion || '建议补充前置校验与回归测试。', 130)}`);
      }
    }

    if (styleOps.length > 0) {
      lines.push('', '## 三、请确认如何处理第一部分的风格变更？');
      if (styleId) {
        const noteA = normActive.source === 'project'
          ? '（只读项目风格将自动转存至本机全局风格库后更新，项目只读目录 0 改动）'
          : `（自动拍 \`${nextGenLabel}\` 快照备份，可 1 秒回退）`;
        lines.push(
          `- **(Recommended) A**：更新进当前使用的「${styleLabel} (\`${styleId}\`)」${noteA}`,
          '- **B**：保留原风格包不动，另存派生为一套新风格包（适合在合作者或导师分享的风格上微调本人版本）',
          '- **C**：仅作本篇单次要求，不修改任何风格包'
        );
      } else {
        lines.push('- **(Recommended) B**：将本次新规矩另存为一套全新个人风格包', '- **C**：仅作本篇单次要求，不保存任何风格包');
      }
    }
    return lines.join('\n');
  };

  for (const tier of [
    { includeBasis: true, includePrevRule: true, maxOps: 5, maxArch: 4 },
    { includeBasis: false, includePrevRule: true, maxOps: 5, maxArch: 3 },
    { includeBasis: false, includePrevRule: false, maxOps: 5, maxArch: 3 },
    { includeBasis: false, includePrevRule: false, maxOps: 3, maxArch: 2 },
    { includeBasis: false, includePrevRule: false, maxOps: 1, maxArch: 1 },
  ]) {
    const candidate = assembleCard(tier);
    if (!cardViolatesPlainLanguage(candidate)) return candidate;
  }
  const fallback = scrubBannedJargonAndCamelCase(assembleCard({ includeBasis: false, includePrevRule: false, maxOps: 1, maxArch: 1 }), 2400);
  return fallback.split(/\r?\n/).slice(0, RETRO_CARD_MAX_LINES).join('\n');
}

// --- §5.1 / §6.2 Trigger matrix & harvest execution (`runRetroHarvest`) ---

const PAPER_MODE_ALIASES = Object.freeze({
  A: 'A', PAPER: 'A', 'NEW-PAPER': 'A', DRAFT: 'A',
  B: 'B', 'PDF-MARKDOWN': 'B', 'PDF-MD': 'B', 'PDF-TO-MD': 'B',
  C: 'C', 'WRITING-STANDARDS': 'C', STYLE: 'C',
  D: 'D', BIB: 'D', 'BIB-AUDIT': 'D', 'BIB-VERIFICATION': 'D', LITERATURE: 'D',
  E: 'E', 'PAPER-REVISION': 'E', REVISION: 'E',
});

function normalizePaperMode(rawMode, root, activeStyle) {
  const resolveToken = (tok) => PAPER_MODE_ALIASES[tok.toUpperCase()] || null;
  const raw = String(rawMode || '').trim();
  if (raw) {
    const mapped = resolveToken(raw);
    if (!mapped) throw new RetroError('INVALID_RETRO_MODE', `Invalid paper mode "${raw}". Expected A, B, C, D, or E.`, 2);
    return mapped;
  }
  const styleMode = isPlainObject(activeStyle?.active) ? String(activeStyle.active.mode || '').trim() : '';
  if (styleMode && resolveToken(styleMode)) return resolveToken(styleMode);
  const runRec = readActiveRun(root);
  if (isPlainObject(runRec) && typeof runRec.mode === 'string' && resolveToken(runRec.mode.trim())) return resolveToken(runRec.mode.trim());
  return 'A';
}

function hasUnreadProjectIncidents(root, incidents) {
  if (!Array.isArray(incidents) || incidents.length === 0) return false;
  const cursor = safeReadJsonObject(path.join(root, '.accept-paper-swarm', 'diagnostics', 'cursor.json'), root);
  for (const inc of incidents) {
    if (!isPlainObject(inc)) continue;
    if (inc.unread === true) return true;
    if (inc.unread === false || inc.acked === true) continue;
    if (!cursor) return true;
    const fp = typeof inc.fingerprint === 'string' ? inc.fingerprint : '';
    const seq = Number(inc.seq ?? 0);
    const lastAckedSeq = Number(cursor.lastAckedSeq ?? cursor.ackedSeq ?? 0);
    const fpAckSeq = fp && isPlainObject(cursor.ackedFingerprints) ? Number(cursor.ackedFingerprints[fp] ?? 0) : 0;
    if (seq > 0) {
      if (seq > Math.max(lastAckedSeq, fpAckSeq)) return true;
      continue;
    }
    return true;
  }
  return false;
}

export function runRetroHarvest({ cwd, env = process.env, mode = '', withRetro = false } = {}) {
  const root = resolveWorkspaceRoot(cwd);
  const activeStyle = typeof readActiveStyle === 'function' ? readActiveStyle(root) : { state: 'UNSELECTED', active: null };
  const normMode = normalizePaperMode(mode, root, activeStyle);

  let incidents = [];
  try {
    const res = typeof listProjectIncidents === 'function' ? listProjectIncidents(root) : [];
    if (Array.isArray(res)) incidents = res;
  } catch { incidents = []; }

  const shouldTrigger = normMode === 'A' || normMode === 'E' || Boolean(withRetro) || hasUnreadProjectIncidents(root, incidents);
  if (!shouldTrigger) return { triggered: false, mode: normMode, card: '', proposal: null, written: [], backlog: null };

  const signals = harvestRetroSignals({ cwd: root, env });
  const built = buildRetroProposal({ signals, activeStyle });
  const retroId = 'RETRO-001';
  const card = renderRetroCard({ proposal: built, activeStyle, retroId });

  const cardAbs = path.join(root, ...RETRO_CARD_REL.split('/'));
  assertSafeLeafWrite(cardAbs, root);
  atomicWriteFile(cardAbs, `${card}\n`);
  sealLedgerWrite({ cwd: root, rel: RETRO_CARD_REL, env });

  const backlog = built.archItems.length > 0 ? updateOptimizationBacklog({ items: built.archItems, cwd: root, env }) : readOptimizationBacklog({ env });
  return { triggered: true, mode: normMode, retroId, card, proposal: built, signals, written: [RETRO_CARD_REL], backlog };
}

// --- §5.3 Proposal governance state machine, TCB seal check & K5 dual turn-yield proofs ---

function parseTimestampMs(val) {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (/^\d+$/.test(trimmed)) return Number(trimmed);
    const parsed = Date.parse(trimmed);
    return Number.isNaN(parsed) ? NaN : parsed;
  }
  return NaN;
}

function resolveRetroPolicyMode(explicitMode, env) {
  if (explicitMode !== undefined && explicitMode !== null && String(explicitMode).trim() !== '') {
    const m = String(explicitMode).trim().toLowerCase();
    if (m !== 'manual' && m !== 'auto') throw new RetroError('INVALID_RETRO_POLICY', `Invalid retroMode "${explicitMode}". Expected "manual" or "auto".`, 2);
    return m;
  }
  try {
    const p = typeof getRetroPolicy === 'function' ? getRetroPolicy({ env }) : 'manual';
    if (p === 'auto' || p === 'manual') return p;
  } catch { /* default manual */ }
  return 'manual';
}

function writeAndSealProposal(root, proposal, env) {
  const propAbs = path.join(root, ...RETRO_PROPOSAL_REL.split('/'));
  assertSafeLeafWrite(propAbs, root);
  atomicWriteJson(propAbs, proposal);
  sealLedgerWrite({ cwd: root, rel: RETRO_PROPOSAL_REL, env });
}

function readVerifiedProposal(root, env) {
  const propAbs = path.join(root, ...RETRO_PROPOSAL_REL.split('/'));
  if (!fs.existsSync(propAbs)) throw new RetroError('RETRO_PROPOSAL_NOT_FOUND', 'No retro-proposal.json found in workspace; run "retro propose" first.', 1);
  if (!isSafeRegularFile(propAbs, root)) throw new RetroError('RETRO_SYMLINK_FORBIDDEN', 'retro-proposal.json must be a regular non-symlink file.', 2);
  if (!isLedgerWriteSealed({ cwd: root, rel: RETRO_PROPOSAL_REL, env })) {
    throw new RetroError('RETRO_GOVERNANCE_TAMPERED', 'retro-proposal.json failed TCB ledger seal verification (unsealed modification detected).', 1);
  }
  const obj = safeReadJsonObject(propAbs, root);
  if (!obj || obj.schema !== RETRO_PROPOSAL_SCHEMA || typeof obj.proposalId !== 'string' || !obj.proposalId.trim() || !RETRO_STATES.includes(obj.state) || !Array.isArray(obj.styleOps)) {
    throw new RetroError('RETRO_GOVERNANCE_TAMPERED', 'retro-proposal.json schema or state payload is corrupted.', 1);
  }
  return sanitizePlainClone(obj);
}

function verifyApprovedDecisionForProposal(root, proposal, decisionId, expectedChoice = '') {
  const decId = String(decisionId || '').trim();
  if (!decId) return { ok: false, entry: null };
  for (const rel of ['work/blackboard/author-decisions.json', 'work/00-intake/author-decisions.json']) {
    const obj = safeReadJsonObject(path.join(root, ...rel.split('/')), root);
    if (!obj) continue;
    const res = lookupApprovedAuthorDecision(obj, decId);
    if (!res.found) continue;
    if (!res.approved || !isPlainObject(res.entry)) return { ok: false, entry: null };
    const boundProposalId = String(res.entry.proposalId ?? res.entry.proposal_id ?? '').trim();
    if (!boundProposalId || boundProposalId !== proposal.proposalId) return { ok: false, entry: null };
    const entryChoice = typeof res.entry.choice === 'string' ? res.entry.choice.trim().toUpperCase() : '';
    if (expectedChoice && entryChoice && entryChoice !== expectedChoice) return { ok: false, entry: null, choiceMismatch: true };
    return { ok: true, entry: res.entry, entryChoice };
  }
  return { ok: false, entry: null };
}

export function proposeRetro({ cwd, env = process.env, retroMode } = {}) {
  const root = resolveWorkspaceRoot(cwd);
  const policy = resolveRetroPolicyMode(retroMode, env);
  const activeStyle = typeof readActiveStyle === 'function' ? readActiveStyle(root) : { state: 'UNSELECTED', active: null };
  const normActive = normalizeActiveStyleInput(activeStyle);
  const signals = harvestRetroSignals({ cwd: root, env });
  const built = buildRetroProposal({ signals, activeStyle });

  const priorTurnEndAt = readLastCoordinatorTurnEnd({ cwd: root, env });
  const priorMs = parseTimestampMs(priorTurnEndAt);
  let createdAtMs = Date.now();
  if (!Number.isNaN(priorMs) && createdAtMs <= priorMs) createdAtMs = priorMs + 1;

  const proposalId = `retro-${createdAtMs.toString(36)}-${crypto.randomBytes(4).toString('hex')}`;
  const retroId = 'RETRO-001';
  const state = built.styleOps.length === 0 ? 'NOOP_CLEAN' : 'PENDING_YIELD';
  const proposal = {
    schema: RETRO_PROPOSAL_SCHEMA, proposalId, retroId, state, retroMode: policy,
    createdAt: new Date(createdAtMs).toISOString(), createdAtMs, priorTurnEndAt: priorTurnEndAt || null,
    turnYielded: state === 'NOOP_CLEAN', yieldProof: null,
    activeStyleId: typeof normActive.profile?.id === 'string' ? normActive.profile.id : null,
    activeStyleLabel: typeof normActive.profile?.label === 'string' ? normActive.profile.label : '',
    activeStyleSource: normActive.source || (normActive.profile ? 'global' : ''),
    activeStyleSnapshot: normActive.profile ? sanitizePlainClone(normActive.profile) : null,
    styleOps: built.styleOps, archItems: built.archItems, needsCondensation: built.needsCondensation,
  };

  const card = renderRetroCard({ proposal: built, activeStyle, retroId });
  const cardAbs = path.join(root, ...RETRO_CARD_REL.split('/'));
  assertSafeLeafWrite(cardAbs, root);
  atomicWriteFile(cardAbs, `${card}\n`);
  sealLedgerWrite({ cwd: root, rel: RETRO_CARD_REL, env });
  writeAndSealProposal(root, proposal, env);

  if (built.archItems.length > 0) updateOptimizationBacklog({ items: built.archItems, cwd: root, env });
  return { proposal, card, written: [RETRO_PROPOSAL_REL, RETRO_CARD_REL] };
}

export function isProposalYielded(proposal, { cwd, env = process.env, decisionId = '', choice = '' } = {}) {
  if (!isPlainObject(proposal)) return { yielded: false, proof: null };
  const root = resolveWorkspaceRoot(cwd);
  const normChoice = typeof choice === 'string' && choice.trim() ? choice.trim().toUpperCase() : '';
  if (proposal.decisionChoice && normChoice && proposal.decisionChoice !== normChoice) return { yielded: false, proof: null };

  const candidateDecisionId = String(decisionId || proposal.decisionId || '').trim();
  if (candidateDecisionId) {
    const decCheck = verifyApprovedDecisionForProposal(root, proposal, candidateDecisionId, normChoice);
    if (decCheck.ok) return { yielded: true, proof: 'decision' };
    if (String(decisionId || '').trim()) return { yielded: false, proof: null };
  }

  const lastTurnEnd = readLastCoordinatorTurnEnd({ cwd: root, env });
  if (lastTurnEnd) {
    const turnEndMs = parseTimestampMs(lastTurnEnd);
    const createdMs = parseTimestampMs(proposal.createdAtMs ?? proposal.createdAt);
    if (!Number.isNaN(turnEndMs) && !Number.isNaN(createdMs)) {
      if ('priorTurnEndAt' in proposal) {
        const progressed = lastTurnEnd !== proposal.priorTurnEndAt && (proposal.priorTurnEndAt === null ? turnEndMs >= createdMs : turnEndMs > createdMs);
        if (progressed) return { yielded: true, proof: 'turn-end' };
      } else if (turnEndMs > createdMs) {
        return { yielded: true, proof: 'turn-end' };
      }
    }
  }

  if (proposal.turnYielded === true && (proposal.yieldProof === 'turn-end' || proposal.yieldProof === 'decision')) {
    return { yielded: true, proof: proposal.yieldProof };
  }
  return { yielded: false, proof: null };
}

function assertMatchingNonFinalProposal(proposal, proposalId) {
  const reqId = String(proposalId || '').trim();
  if (!reqId) throw new RetroError('MISSING_PROPOSAL_ID', 'proposalId is required.', 2);
  if (reqId !== proposal.proposalId) throw new RetroError('RETRO_PROPOSAL_MISMATCH', `Proposal ID "${reqId}" does not match active proposal "${proposal.proposalId}".`, 1);
  if (FINAL_RETRO_STATES.has(proposal.state)) {
    throw new RetroError('RETRO_PROPOSAL_ALREADY_FINAL', `Retro proposal "${proposal.proposalId}" is already in final state "${proposal.state}".`, 1);
  }
}

export function markRetroYielded({ cwd, proposalId, decisionId, env = process.env } = {}) {
  const root = resolveWorkspaceRoot(cwd);
  const proposal = readVerifiedProposal(root, env);
  assertMatchingNonFinalProposal(proposal, proposalId);

  const explicitDecId = String(decisionId || '').trim();
  let decisionChoice = '';
  if (explicitDecId) {
    const decCheck = verifyApprovedDecisionForProposal(root, proposal, explicitDecId, '');
    if (!decCheck.ok) {
      throw new RetroError('SELF_APPROVAL_SAME_TURN_BLOCKED', `Decision "${explicitDecId}" is missing, unapproved, or does not match proposal "${proposal.proposalId}".`, 1);
    }
    decisionChoice = decCheck.entryChoice || '';
  }

  const yieldCheck = isProposalYielded(proposal, { cwd: root, env, decisionId: explicitDecId });
  if (!yieldCheck.yielded) {
    throw new RetroError('SELF_APPROVAL_SAME_TURN_BLOCKED', 'Cannot mark retro proposal yielded in the same turn without coordinator turn-end or approved author decision.', 1);
  }

  proposal.state = 'READY_TO_APPLY';
  proposal.turnYielded = true;
  proposal.yieldProof = yieldCheck.proof;
  proposal.yieldedAt = new Date().toISOString();
  if (explicitDecId) {
    proposal.decisionId = explicitDecId;
    if (decisionChoice) proposal.decisionChoice = decisionChoice;
  }
  writeAndSealProposal(root, proposal, env);
  return { proposal, written: [RETRO_PROPOSAL_REL] };
}

function cleanOpsForStyleEngine(styleOps) {
  return (Array.isArray(styleOps) ? styleOps : []).map((op) => {
    const out = { op: String(op.op || 'ADD').toUpperCase() };
    if (typeof op.ruleId === 'string' && op.ruleId) out.ruleId = op.ruleId;
    if (typeof op.scope === 'string' && op.scope) out.scope = op.scope;
    if (typeof op.rule === 'string') out.rule = op.rule;
    return out;
  });
}

function cleanupTransientGlobalStyle(styleId, env) {
  try {
    const stylesHome = typeof resolveStylesHome === 'function' ? resolveStylesHome({ env }) : resolveApsUserHome({ kind: 'styles', env });
    for (const file of [`${styleId}.style.json`, `${styleId}.md`]) {
      const p = path.join(stylesHome, file);
      if (fs.existsSync(p) && !fs.lstatSync(p).isSymbolicLink()) fs.unlinkSync(p);
    }
    const snapDir = path.join(stylesHome, 'snapshots', styleId);
    if (fs.existsSync(snapDir) && !fs.lstatSync(snapDir).isSymbolicLink()) fs.rmSync(snapDir, { recursive: true, force: true });
  } catch { /* ignore rollback cleanup errors */ }
}

function globalStyleExists(styleId, root, env) {
  try { return Boolean(loadStyleProfile({ id: styleId, source: 'global', cwd: root, env })?.profile); } catch { return false; }
}

export function applyRetro({ cwd, proposalId, choice, newId, newLabel, decisionId, auto = false, env = process.env } = {}) {
  const root = resolveWorkspaceRoot(cwd);
  const proposal = readVerifiedProposal(root, env);
  assertMatchingNonFinalProposal(proposal, proposalId);

  const effectiveAutoPolicy = proposal.retroMode === 'auto' || resolveRetroPolicyMode(undefined, env) === 'auto';
  const rawChoice = choice === undefined || choice === null || String(choice).trim() === '' ? (auto ? 'A' : '') : String(choice).trim().toUpperCase();
  if (rawChoice !== 'A' && rawChoice !== 'B' && rawChoice !== 'C') {
    throw new RetroError('INVALID_RETRO_CHOICE', `Invalid retro choice "${choice || ''}". Expected A, B, or C.`, 2);
  }
  if (auto && !effectiveAutoPolicy) {
    throw new RetroError('SELF_APPROVAL_SAME_TURN_BLOCKED', 'Cannot auto-apply retro proposal while retro governance policy is "manual".', 1);
  }

  if (!effectiveAutoPolicy) {
    const explicitDecId = String(decisionId || '').trim();
    if (explicitDecId && !verifyApprovedDecisionForProposal(root, proposal, explicitDecId, rawChoice).ok) {
      throw new RetroError('SELF_APPROVAL_SAME_TURN_BLOCKED', `Decision "${explicitDecId}" is unapproved, mismatched with proposal "${proposal.proposalId}", or conflicts with choice "${rawChoice}".`, 1);
    }
    const yieldCheck = isProposalYielded(proposal, { cwd: root, env, decisionId: explicitDecId, choice: rawChoice });
    if (!yieldCheck.yielded) {
      throw new RetroError('SELF_APPROVAL_SAME_TURN_BLOCKED', 'Retro proposal cannot be applied in the same turn before yielding for human confirmation.', 1);
    }
    if (proposal.state === 'PENDING_YIELD') {
      proposal.state = 'READY_TO_APPLY';
      proposal.turnYielded = true;
      proposal.yieldProof = yieldCheck.proof;
      proposal.yieldedAt = new Date().toISOString();
      if (explicitDecId) proposal.decisionId = explicitDecId;
      writeAndSealProposal(root, proposal, env);
    }
  }

  if (rawChoice === 'C') {
    Object.assign(proposal, { state: 'SKIPPED_THIS_PAPER_ONLY', choice: 'C', appliedAt: new Date().toISOString() });
    writeAndSealProposal(root, proposal, env);
    return { state: 'SKIPPED_THIS_PAPER_ONLY', styleResult: null, proposal, written: [RETRO_PROPOSAL_REL] };
  }
  const engineOps = cleanOpsForStyleEngine(proposal.styleOps);

  if (rawChoice === 'A') {
    const targetId = typeof proposal.activeStyleId === 'string' ? proposal.activeStyleId.trim() : '';
    if (!targetId) throw new RetroError('STYLE_NO_ACTIVE_PROFILE', 'Choice A requires an active style profile on this workspace; use Choice B (--new-id) or Choice C.', 1);
    let promotedFromProject = false;
    if (!globalStyleExists(targetId, root, env) && proposal.activeStyleSource === 'project') {
      const projectStyleAbs = path.join(root, 'inputs', 'author-styles', `${targetId}.style.json`);
      if (isSafeRegularFile(projectStyleAbs, root)) {
        importStyleProfile({ inPath: projectStyleAbs, asId: targetId, overwrite: false, cwd: root, env });
      } else {
        createStyleProfile({ id: targetId, label: proposal.activeStyleLabel || targetId, description: proposal.activeStyleSnapshot?.description || '', overwrite: false, env });
        const seedRules = Array.isArray(proposal.activeStyleSnapshot?.rules) ? proposal.activeStyleSnapshot.rules : [];
        if (seedRules.length > 0) applyStyleOps({ id: targetId, ops: seedRules.map((r) => ({ op: 'ADD', scope: r.scope, rule: r.rule })), env, reason: `seed-from-project:${targetId}` });
      }
      promotedFromProject = true;
    }
    let styleResult;
    try { styleResult = applyStyleOps({ id: targetId, ops: engineOps, env, reason: `retro:${proposal.proposalId}` }); }
    catch (err) { if (promotedFromProject) cleanupTransientGlobalStyle(targetId, env); throw err; }
    Object.assign(proposal, { state: 'APPLIED_IN_PLACE', choice: 'A', appliedStyleId: targetId, promotedFromProject, appliedAt: new Date().toISOString() });
    writeAndSealProposal(root, proposal, env);
    return { state: 'APPLIED_IN_PLACE', styleResult, proposal, written: [RETRO_PROPOSAL_REL] };
  }

  const targetNewId = typeof newId === 'string' ? newId.trim() : '';
  if (!targetNewId) throw new RetroError('MISSING_NEW_STYLE_ID', 'Choice B requires --new-id <id>.', 2);
  const derivedLabel = typeof newLabel === 'string' && newLabel.trim() ? newLabel.trim() : '';
  if (proposal.activeStyleId) {
    cloneStyleProfile({
      fromId: proposal.activeStyleId, toId: targetNewId, ...(derivedLabel ? { label: derivedLabel } : {}),
      ...(proposal.activeStyleSource ? { source: proposal.activeStyleSource } : {}), cwd: root, env,
    });
  } else {
    createStyleProfile({ id: targetNewId, label: derivedLabel || targetNewId, overwrite: false, env });
  }
  let styleResult;
  try { styleResult = applyStyleOps({ id: targetNewId, ops: engineOps, env, reason: `retro-clone:${proposal.proposalId}` }); }
  catch (err) { cleanupTransientGlobalStyle(targetNewId, env); throw err; }
  Object.assign(proposal, { state: 'APPLIED_CLONED', choice: 'B', appliedStyleId: targetNewId, appliedAt: new Date().toISOString() });
  writeAndSealProposal(root, proposal, env);
  return { state: 'APPLIED_CLONED', styleResult, proposal, written: [RETRO_PROPOSAL_REL] };
}

export function skipRetro({ cwd, proposalId, env = process.env } = {}) {
  const root = resolveWorkspaceRoot(cwd);
  const proposal = readVerifiedProposal(root, env);
  assertMatchingNonFinalProposal(proposal, proposalId);
  Object.assign(proposal, { state: 'SKIPPED_THIS_PAPER_ONLY', choice: 'C', skippedAt: new Date().toISOString() });
  writeAndSealProposal(root, proposal, env);
  return { state: 'SKIPPED_THIS_PAPER_ONLY', proposal, written: [RETRO_PROPOSAL_REL] };
}

// --- §5.5 Cross-paper Swarm architecture optimization backlog ---

function resolveBacklogDir(env) {
  return path.resolve(typeof resolveDiagnosticsHome === 'function' ? resolveDiagnosticsHome({ env }) : resolveApsUserHome({ kind: 'diagnostics', env }));
}

function computeBacklogLevel({ count, hasP0, hasP1, isAmend }) {
  if (count >= 3 || hasP0) return '🔴 P0';
  if (count === 2 || hasP1 || isAmend) return '🟡 P1';
  return '🟢 P2';
}

function sanitizeModulePath(rawPath) {
  const s = String(rawPath || '').trim().replace(/\\/g, '/');
  if (!s) return 'plugin/hooks/lib-swarm-diagnostics.mjs';
  const match = s.match(/((?:plugin|scripts|orchestrator|hosts)\/[A-Za-z0-9/_.-]+)/);
  return (match ? match[1] : 'plugin/hooks/lib-swarm-diagnostics.mjs').slice(0, 140);
}

function sortBacklogItems(items) {
  return items.sort(
    (a, b) => (BACKLOG_LEVEL_RANK[a.level] ?? 2) - (BACKLOG_LEVEL_RANK[b.level] ?? 2) ||
      (b.count || 0) - (a.count || 0) || String(b.lastSeenAt || '').localeCompare(String(a.lastSeenAt || '')) || String(a.key || '').localeCompare(String(b.key || ''))
  );
}

export function readOptimizationBacklog({ env = process.env } = {}) {
  const diagHome = resolveBacklogDir(env);
  const obj = safeReadJsonObject(path.join(diagHome, 'optimization-backlog.json'), diagHome);
  if (!obj || obj.schema !== BACKLOG_SCHEMA || !Array.isArray(obj.items)) return { schema: BACKLOG_SCHEMA, updatedAt: null, items: [] };

  const items = [];
  for (const raw of obj.items) {
    if (!isPlainObject(raw) || typeof raw.key !== 'string' || !SAFE_BACKLOG_KEY_RE.test(raw.key) || FORBIDDEN_OBJECT_KEYS.has(raw.key)) continue;
    const seenIn = Array.isArray(raw.seenIn)
      ? Array.from(new Set(raw.seenIn.filter((k) => typeof k === 'string' && /^[0-9a-f]{16}$/.test(k)))).slice(0, BACKLOG_SEEN_IN_CAP)
      : [];
    const count = Math.max(Number(raw.count) || 0, seenIn.length, 1);
    const level = raw.level === '🔴 P0' || raw.level === '🟡 P1' || raw.level === '🟢 P2' ? raw.level : '🟢 P2';
    items.push({
      key: raw.key, level, count, seenIn,
      lastSeenAt: typeof raw.lastSeenAt === 'string' ? raw.lastSeenAt : '',
      modulePath: sanitizeModulePath(raw.modulePath),
      suggestion: redactAndScrubText(raw.suggestion || '', 240),
    });
  }
  return { schema: BACKLOG_SCHEMA, updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : null, items: sortBacklogItems(items) };
}

export function renderOptimizationBacklogMarkdown(backlog) {
  const items = Array.isArray(backlog?.items) ? backlog.items : [];
  const updatedAt = typeof backlog?.updatedAt === 'string' && backlog.updatedAt ? backlog.updatedAt.slice(0, 10) : '-';
  const p0Count = items.filter((i) => i.level === '🔴 P0').length;
  const p1Count = items.filter((i) => i.level === '🟡 P1').length;
  const p2Count = items.filter((i) => i.level === '🟢 P2').length;

  const lines = [
    '# Swarm 跨论文架构优化待办池（Optimization Backlog）', '',
    `> 更新日期：\`${updatedAt}\` · 共 **${items.length}** 项（🔴 P0 高频必改：${p0Count} · 🟡 P1 中频优化：${p1Count} · 🟢 P2 可选增强：${p2Count}）`,
    '> 隐私保证：仅记录工作区匿名哈希与三道脱敏后的架构特征，100% 不含任何论文标题、文件名或正文。', '',
  ];
  if (items.length === 0) return `${[...lines, '当前暂无待处理的 Swarm 架构优化项（0 条记录）。'].join('\n')}\n`;

  lines.push('## 待办清单（按严重度与跨论文命中频次排序）', '');
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    const levelDesc = it.level === '🔴 P0' ? '🔴 P0/高频必改' : it.level === '🟡 P1' ? '🟡 P1/中频优化' : '🟢 P2/可选增强';
    const dateShort = String(it.lastSeenAt || '').slice(0, 10) || updatedAt;
    lines.push(
      `${i + 1}. **${levelDesc}** · \`${it.key}\`（累计触发工作区：**${it.count}** 篇 · 最近日期：\`${dateShort}\`）`,
      `   - 涉及模块：\`${sanitizeModulePath(it.modulePath)}\``,
      `   - 改进方向：${redactAndScrubText(it.suggestion, 240)}`
    );
  }
  lines.push('', '## 一键回源码仓优化提示词', '', '```text', '请在 accept-paper-swarm 源码仓库中按优先级推进以下跨论文实测暴露的架构优化项：');
  for (const it of items.slice(0, 5)) {
    lines.push(`- [${it.level}] ${it.key} (跨 ${it.count} 个工作区触发) -> 模块 ${sanitizeModulePath(it.modulePath)}：${redactAndScrubText(it.suggestion, 200)}`);
  }
  lines.push('修复后请在 tests/v170-style-and-diagnostics.test.mjs 补充对应回归用例，并运行 npm run validate && npm test 确保全绿。', '```');
  return `${lines.join('\n')}\n`;
}

export function updateOptimizationBacklog({ items, cwd, env = process.env } = {}) {
  const root = resolveWorkspaceRoot(cwd);
  const wsKey = workspaceStateKey(root);
  const diagHome = resolveBacklogDir(env);
  const jsonAbs = path.join(diagHome, 'optimization-backlog.json');
  const mdAbs = path.join(diagHome, 'optimization-backlog.md');
  assertSafeLeafWrite(jsonAbs, diagHome);
  assertSafeLeafWrite(mdAbs, diagHome);

  const current = readOptimizationBacklog({ env });
  const byKey = new Map(current.items.map((it) => [it.key, { ...it, seenIn: [...it.seenIn] }]));
  const nowIso = new Date().toISOString();

  for (const raw of Array.isArray(items) ? items : []) {
    if (!isPlainObject(raw) || typeof raw.key !== 'string') continue;
    const key = raw.key.trim();
    if (!SAFE_BACKLOG_KEY_RE.test(key) || FORBIDDEN_OBJECT_KEYS.has(key)) continue;
    const existing = byKey.get(key);
    const seenIn = existing ? [...existing.seenIn] : [];
    const isNewWorkspace = !seenIn.includes(wsKey);
    if (isNewWorkspace) {
      if (seenIn.length >= BACKLOG_SEEN_IN_CAP) seenIn.shift();
      seenIn.push(wsKey);
    }
    const prevCount = existing ? existing.count : 0;
    const count = isNewWorkspace ? Math.max(prevCount + 1, seenIn.length) : Math.max(prevCount, seenIn.length, 1);
    const rawSev = String(raw.severity ?? '').toUpperCase();
    const hasP0 = rawSev === 'P0' || raw.level === '🔴 P0' || existing?.level === '🔴 P0';
    const hasP1 = rawSev === 'P1' || raw.level === '🟡 P1' || existing?.level === '🟡 P1';
    byKey.set(key, {
      key, level: computeBacklogLevel({ count, hasP0, hasP1, isAmend: key.startsWith('AMEND:') }), count, seenIn,
      lastSeenAt: isNewWorkspace || !existing?.lastSeenAt ? nowIso : existing.lastSeenAt,
      modulePath: sanitizeModulePath(raw.modulePath || existing?.modulePath || ''),
      suggestion: redactAndScrubText(raw.suggestion || existing?.suggestion || '建议针对该高频触发点补充前置门禁与回归用例。', 240, root),
    });
  }
  const nextBacklog = { schema: BACKLOG_SCHEMA, updatedAt: nowIso, items: sortBacklogItems(Array.from(byKey.values())) };
  atomicWriteJson(jsonAbs, nextBacklog);
  atomicWriteFile(mdAbs, renderOptimizationBacklogMarkdown(nextBacklog));
  return nextBacklog;
}
