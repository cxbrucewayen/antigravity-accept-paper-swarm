/**
 * accept-paper-swarm — Silent 8-Dimension Architecture Blackbox, Install Receipt & Doctor Core.
 * Strict R3 Layering Purity: imports ONLY `node:*`, `./lib-swarm-scope.mjs`, and `./core/host-profile.mjs`.
 * Silent-Until-Broken (< 1 ms), CSO L2 step-by-step `fs.lstatSync` anti-symlink/ADS/reserved-device safety,
 * and CSO L3 linear O(N) three-tier privacy & unpublished manuscript zero-spoiler redaction.
 */
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {
  FORBIDDEN_OBJECT_KEYS, atomicWriteFile, atomicWriteJson, baseShardRole, hasWindowsAdsStream,
  homeDir, isPaperSwarmRole, isPlainObject, parseSafeFlags, pluginRoot, pluginSlug, safeOwnGet,
} from './lib-swarm-scope.mjs';
import { HOSTS, apsHomeMode, normalizeHost, resolveApsUserHome, workspaceStateKey } from './core/host-profile.mjs';

// --- Frozen Exports: Constants & DiagnosticsError (§3.2) ---

export const DIAGNOSTIC_DIMENSIONS = Object.freeze({
  D1: Object.freeze({ id: 'D1', code: 'SNAPSHOT_AND_OWNERSHIP', label: '快照与文件归属越权异常', defaultSeverity: 'P1' }),
  D2: Object.freeze({ id: 'D2', code: 'HOOK_OR_BLIND_FIREWALL_ANOMALY', label: '钩子异常与盲读防火墙命中', defaultSeverity: 'P1' }),
  D3: Object.freeze({ id: 'D3', code: 'PROMPT_OR_GATE_FRICTION', label: '提示词与门禁左右互搏', defaultSeverity: 'P1' }),
  D4: Object.freeze({ id: 'D4', code: 'EXTERNAL_SUBPROCESS_FAILURE', label: '外部编译与渲染子进程故障', defaultSeverity: 'P1' }),
  D5: Object.freeze({ id: 'D5', code: 'LIFECYCLE_OR_TICKET_DRIFT', label: '生命周期锁与工单状态失步', defaultSeverity: 'P1' }),
  D6: Object.freeze({ id: 'D6', code: 'UNHANDLED_CLI_EXCEPTION', label: 'CLI 未预期内部异常', defaultSeverity: 'P0' }),
  D7: Object.freeze({ id: 'D7', code: 'HOST_PROTOCOL_OR_VERSION_DRIFT', label: '宿主协议漂移与版本撕裂', defaultSeverity: 'P1' }),
  D8: Object.freeze({ id: 'D8', code: 'AGENT_REPORTED_SWARM_BUG', label: 'Agent 主动吹哨上报', defaultSeverity: 'P1' }),
});

export const VALID_DIAGNOSTIC_SEVERITIES = new Set(['P0', 'P1', 'P2']);
export const LINT_FRICTION_TOOLS = Object.freeze(['manuscript-lint', 'response-letter-lint', 'style-lint', 'pdf-md-lint', 'bib-audit', 'log-audit', 'revision-scope-audit']);
export const DELIVERABLE_FORBIDDEN_NAMES = Object.freeze(['RETRO_CARD.md', 'retro-proposal.json', 'author-feedback.jsonl', 'active-style-profile.json', 'active-style-profile.md', 'SWARM_BUG_REPORT.md', 'incidents.jsonl', 'friction-state.json']);

export class DiagnosticsError extends Error {
  constructor(code, message, exitCode = 1, details = {}) {
    super(message);
    this.name = 'DiagnosticsError';
    this.code = String(code || 'DIAGNOSTICS_ERROR');
    this.exitCode = Number.isInteger(exitCode) ? exitCode : 1;
    this.details = isPlainObject(details) ? details : {};
  }
}

// --- Internal Constants & CSO L2 Safe Filesystem Primitives ---

const INSTALL_RECEIPT_SCHEMA = 'aps-install-receipt/1';
const SEVERITY_RANK = Object.freeze({ P0: 3, P1: 2, P2: 1 });
const LINT_FRICTION_SET = new Set(LINT_FRICTION_TOOLS);
const DELIVERABLE_FORBIDDEN_LOWER = new Set(DELIVERABLE_FORBIDDEN_NAMES.map((n) => n.toLowerCase()));
const EXPECTED_CLI_ERROR_NAMES = new Set(['PaperToolsError', 'RuntimeCliError', 'StyleProfileError', 'RetroError', 'DiagnosticsError', 'SelfUpdateError', 'UsageError']);
const SAFE_GENERIC_BASENAMES = new Set(['plugin', 'hooks', 'core', 'adapters', 'work', 'tests', 'scripts', 'docs', 'workspace', 'project', 'root', 'temp', 'tmp', 'deliverables', 'inputs']);
const TEX_REDACTED_MACROS = new Set(['title', 'author', 'caption', 'section', 'subsection', 'subsubsection']);
const TARGET_FLAG_PRIORITY = Object.freeze(['tex', 'md', 'bib', 'response', 'log', 'pdf', 'style-dir', 'working-copy', 'tex-dir', 'revised-dir', 'revised-tex-dir']);
const VIOLATION_ARRAY_FIELDS = Object.freeze(['errors', 'styleViolations', 'tableFigureViolations', 'violations', 'bodyCleanlinessViolations']);
const RESERVED_DEVICE_RE = /^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\..*)?$/i;
const HOME_USER_SEGMENT_RE = /([A-Za-z]:[\\/]+Users[\\/]+|\/(?:Users|home)\/)(?!<user>\b)[A-Za-z0-9._-]+/g;
const WORKSPACE_BEFORE_STAGE_RE = /[\\/](?!<workspace>[\\/])[^\\/\s"'`<>]{1,160}(?=[\\/](?:work|\.[a-z0-9_-]*paper-swarm)(?:[\\/]|$))/gi;
const DELIVERABLES_WITH_SEP_RE = /\bdeliverables[\\/]+(?!<paper-bundle>(?:[\\/]|$))[^\\/\r\n"'`<>]{1,160}[\\/]+/gi;
const DELIVERABLES_QUOTED_LEAF_RE = /(["'])deliverables[\\/]+(?!<paper-bundle>\b)[^\\/\r\n"'`<>]{1,160}\1/gi;
const DELIVERABLES_BARE_LEAF_RE = /\bdeliverables[\\/]+(?!<paper-bundle>\b)[^\\/\s"'`<>.,;:)\]}]{1,160}/gi;
const STRING_ERROR_PREFIX_RE = /^\[?([A-Z][A-Z0-9_-]{1,40})\]?(?:[\s:—-]|$)/;
const MAX_FRICTION_KEYS = 200;
const MAX_GLOBAL_REPORTS = 200;

const safeLstat = (targetPath) => { try { return fs.lstatSync(targetPath); } catch { return null; } };

function hasInvalidPathSyntax(rawPath, resolvedPath = '') {
  if (typeof rawPath !== 'string' || !rawPath.trim() || rawPath.includes('\0')) return true;
  if (hasWindowsAdsStream(rawPath, resolvedPath)) return true;
  for (const seg of String(resolvedPath || rawPath).split(/[\\/]+/)) {
    if (seg && !/^[A-Za-z]:$/.test(seg) && RESERVED_DEVICE_RE.test(seg)) return true;
  }
  return false;
}

function isInsideOrEqualRoot(targetAbs, rootAbs) {
  const rel = path.relative(rootAbs, targetAbs);
  return !rel || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

function inspectSafeLeafTarget(rawTargetPath, rawRootPath) {
  if (typeof rawTargetPath !== 'string' || !rawTargetPath.trim()) return { ok: false, reason: 'empty target path' };
  const targetAbs = path.resolve(rawTargetPath);
  const rootAbs = path.resolve(rawRootPath || path.dirname(targetAbs));
  if (hasInvalidPathSyntax(rawTargetPath, targetAbs) || hasInvalidPathSyntax(String(rawRootPath || rootAbs), rootAbs)) {
    return { ok: false, reason: 'path contains ADS stream, null byte, or Windows reserved device name' };
  }
  if (!isInsideOrEqualRoot(targetAbs, rootAbs)) return { ok: false, reason: 'target escapes root directory' };

  const rootSt = safeLstat(rootAbs);
  if (rootSt) {
    if (rootSt.isSymbolicLink()) return { ok: false, reason: 'root directory is a symlink' };
    if (targetAbs !== rootAbs && (!rootSt.isDirectory() || (rootSt.mode & 0o222) === 0)) {
      return { ok: false, reason: 'root path is read-only or not a directory' };
    }
  } else {
    let probe = path.dirname(rootAbs);
    while (probe && probe !== path.dirname(probe)) {
      const st = safeLstat(probe);
      if (st) {
        if (st.isSymbolicLink() || !st.isDirectory() || (st.mode & 0o222) === 0) {
          return { ok: false, reason: 'ancestor directory is read-only, symlink, or non-directory' };
        }
        break;
      }
      probe = path.dirname(probe);
    }
  }

  const rel = path.relative(rootAbs, targetAbs);
  if (!rel) {
    if (rootSt && (rootSt.isSymbolicLink() || !rootSt.isFile() || (rootSt.mode & 0o222) === 0)) {
      return { ok: false, reason: 'target exists and is read-only, symlink, or non-regular file' };
    }
    return { ok: true, targetAbs, rootAbs };
  }

  const parts = rel.split(path.sep).filter(Boolean);
  let cur = rootAbs;
  for (let i = 0; i < parts.length; i++) {
    const seg = parts[i];
    if (RESERVED_DEVICE_RE.test(seg)) return { ok: false, reason: `reserved device segment "${seg}"` };
    cur = path.join(cur, seg);
    const st = safeLstat(cur);
    if (!st) continue;
    if (st.isSymbolicLink()) return { ok: false, reason: `symlink forbidden at "${seg}"` };
    if (i === parts.length - 1) {
      if (!st.isFile() || (st.mode & 0o222) === 0) return { ok: false, reason: 'target exists and is read-only or non-file' };
    } else if (!st.isDirectory() || (st.mode & 0o222) === 0) {
      return { ok: false, reason: `intermediate segment "${seg}" is read-only or not a directory` };
    }
  }
  return { ok: true, targetAbs, rootAbs };
}

function inspectSafeLeafTargetForRead(targetAbs, rootAbs) {
  if (!isInsideOrEqualRoot(targetAbs, rootAbs)) return false;
  const rootSt = safeLstat(rootAbs);
  if (!rootSt || rootSt.isSymbolicLink()) return false;
  const rel = path.relative(rootAbs, targetAbs);
  if (!rel) return rootSt.isFile();
  const parts = rel.split(path.sep).filter(Boolean);
  let cur = rootAbs;
  for (let i = 0; i < parts.length; i++) {
    if (RESERVED_DEVICE_RE.test(parts[i])) return false;
    cur = path.join(cur, parts[i]);
    const st = safeLstat(cur);
    if (!st || st.isSymbolicLink()) return false;
    if (i === parts.length - 1 ? !st.isFile() : !st.isDirectory()) return false;
  }
  return true;
}

function safeAtomicWriteText(targetPath, rootPath, content) {
  try {
    const chk = inspectSafeLeafTarget(targetPath, rootPath);
    if (!chk.ok) return false;
    atomicWriteFile(chk.targetAbs, String(content ?? ''));
    return true;
  } catch { return false; }
}

function safeAtomicWriteJson(targetPath, rootPath, data) {
  try {
    const chk = inspectSafeLeafTarget(targetPath, rootPath);
    if (!chk.ok) return false;
    atomicWriteJson(chk.targetAbs, data);
    return true;
  } catch { return false; }
}

function safeAppendJsonlLine(targetPath, rootPath, obj) {
  try {
    const chk = inspectSafeLeafTarget(targetPath, rootPath);
    if (!chk.ok) return false;
    fs.mkdirSync(path.dirname(chk.targetAbs), { recursive: true });
    const postSt = safeLstat(chk.targetAbs);
    if (postSt && (postSt.isSymbolicLink() || !postSt.isFile() || (postSt.mode & 0o222) === 0)) return false;
    fs.appendFileSync(chk.targetAbs, `${JSON.stringify(obj)}\n`, 'utf8');
    return true;
  } catch { return false; }
}

function sanitizePlainObject(value, depth = 0) {
  if (depth > 8) return value;
  if (Array.isArray(value)) return value.map((v) => sanitizePlainObject(v, depth + 1));
  if (!isPlainObject(value)) return value;
  const out = {};
  for (const [k, v] of Object.entries(value)) {
    if (!FORBIDDEN_OBJECT_KEYS.has(k)) out[k] = sanitizePlainObject(v, depth + 1);
  }
  return out;
}

function safeReadJsonObject(targetPath, rootPath = '') {
  try {
    const abs = path.resolve(targetPath);
    if (hasInvalidPathSyntax(targetPath, abs)) return null;
    if (rootPath && !inspectSafeLeafTargetForRead(abs, path.resolve(rootPath))) return null;
    const st = safeLstat(abs);
    if (!st || st.isSymbolicLink() || !st.isFile()) return null;
    const parsed = JSON.parse(fs.readFileSync(abs, 'utf8'));
    return isPlainObject(parsed) ? sanitizePlainObject(parsed) : null;
  } catch { return null; }
}

function normalizeDimension(rawDim, strict = false) {
  const key = String(rawDim || 'D6').trim().toUpperCase();
  if (Object.hasOwn(DIAGNOSTIC_DIMENSIONS, key)) return DIAGNOSTIC_DIMENSIONS[key];
  for (const d of Object.values(DIAGNOSTIC_DIMENSIONS)) {
    if (d.code === key) return d;
  }
  return strict ? null : DIAGNOSTIC_DIMENSIONS.D6;
}

function normalizeSeverity(rawSev, fallback = 'P1', strict = false) {
  const s = String(rawSev || fallback).trim().toUpperCase();
  return VALID_DIAGNOSTIC_SEVERITIES.has(s) ? s : strict ? null : fallback;
}

function normalizeIncidentCode(rawCode, fallback = 'UNCLASSIFIED_SWARM_INCIDENT') {
  return String(rawCode || '').trim().toUpperCase().replace(/[^A-Z0-9_.-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 80) || fallback;
}

function normalizeRuleToken(rawRule, fallback = 'UNKNOWN_RULE') {
  return String(rawRule || '').trim().replace(/[^A-Za-z0-9_.:-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 80) || fallback;
}

function readBundleOrPluginInfo(rootDir = pluginRoot()) {
  const absRoot = path.resolve(rootDir || pluginRoot());
  let version = '';
  let gitCommit = '';
  let gitCommitSha = '';
  for (const segs of [['aps-bundle.json'], ['plugin.json'], ['.claude-plugin', 'plugin.json'], ['gemini-extension.json']]) {
    const obj = safeReadJsonObject(path.join(absRoot, ...segs));
    if (!obj) continue;
    if (!version && typeof obj.version === 'string' && obj.version.trim()) version = obj.version.trim();
    if (!gitCommitSha && typeof obj.gitCommitSha === 'string' && /^[0-9a-f]{40}$/i.test(obj.gitCommitSha.trim())) {
      gitCommitSha = obj.gitCommitSha.trim().toLowerCase();
    }
    if (!gitCommit && typeof obj.gitCommit === 'string' && obj.gitCommit.trim()) gitCommit = obj.gitCommit.trim();
  }
  if (!gitCommit && gitCommitSha) gitCommit = gitCommitSha.slice(0, 7);
  return { version: version || 'unknown', gitCommit: gitCommit || 'unknown', gitCommitSha: gitCommitSha || null };
}

// --- Directory Resolution (§3.2) ---

export function resolveDiagnosticsHome({ env = process.env } = {}) {
  try { return resolveApsUserHome({ kind: 'diagnostics', env }); }
  catch { return path.join(os.tmpdir(), `${pluginSlug()}-fallback-diagnostics`); }
}

export function resolveProjectDiagnosticsDir(cwd = process.cwd(), { slug = pluginSlug(), forceCreateLocal = false } = {}) {
  try {
    const rawCwd = typeof cwd === 'string' && cwd.trim() ? cwd : process.cwd();
    const cwdAbs = path.resolve(rawCwd);
    if (hasInvalidPathSyntax(rawCwd, cwdAbs)) return null;
    const cwdSt = safeLstat(cwdAbs);
    if (!cwdSt || cwdSt.isSymbolicLink() || !cwdSt.isDirectory()) return null;

    const safeSlug = String(slug || pluginSlug()).trim() || 'accept-paper-swarm';
    const ctrlDir = path.join(cwdAbs, `.${safeSlug}`);
    const ctrlSt = safeLstat(ctrlDir);
    if (ctrlSt ? ctrlSt.isSymbolicLink() || !ctrlSt.isDirectory() : !forceCreateLocal) return null;

    const diagDir = path.join(ctrlDir, 'diagnostics');
    const diagSt = safeLstat(diagDir);
    if (diagSt && (diagSt.isSymbolicLink() || !diagSt.isDirectory())) return null;
    return { ctrlDir, diagDir };
  } catch { return null; }
}

// --- Three-Tier Privacy & Unpublished Manuscript Redaction — Strictly O(N) (§3.5, CSO L3) ---

function isAsciiAlpha(ch) {
  const c = ch.charCodeAt(0);
  return (c >= 65 && c <= 90) || (c >= 97 && c <= 122);
}

function isAsciiAlnum(ch) {
  const c = ch.charCodeAt(0);
  return (c >= 48 && c <= 57) || (c >= 65 && c <= 90) || (c >= 97 && c <= 122);
}

function redactTexEnvironmentLinear(input, envName) {
  const openTag = `\\begin{${envName}}`;
  const closeTag = `\\end{${envName}}`;
  let idx = input.indexOf(openTag);
  if (idx === -1) return input;
  const out = [];
  let cursor = 0;
  while (idx !== -1) {
    out.push(input.slice(cursor, idx), '<tex-redacted>');
    const afterOpen = idx + openTag.length;
    const endIdx = input.indexOf(closeTag, afterOpen);
    if (endIdx === -1) {
      const nl = input.indexOf('\n', afterOpen);
      if (nl === -1) return out.join('');
      cursor = nl;
    } else {
      cursor = endIdx + closeTag.length;
    }
    idx = input.indexOf(openTag, cursor);
  }
  out.push(input.slice(cursor));
  return out.join('');
}

function redactTexMacrosLinear(input) {
  if (input.indexOf('\\') === -1) return input;
  const len = input.length;
  const out = [];
  let cursor = 0;
  let i = 0;
  while (i < len) {
    const bs = input.indexOf('\\', i);
    if (bs === -1) break;
    let nameEnd = bs + 1;
    while (nameEnd < len && isAsciiAlpha(input[nameEnd])) nameEnd++;
    const macroName = nameEnd > bs + 1 ? input.slice(bs + 1, nameEnd) : '';
    if (!TEX_REDACTED_MACROS.has(macroName)) { i = bs + 1; continue; }
    let p = nameEnd;
    if (p < len && input[p] === '*') p++;
    while (p < len && (input[p] === ' ' || input[p] === '\t')) p++;
    if (p < len && input[p] === '[') {
      let optDepth = 1;
      p++;
      while (p < len && optDepth > 0 && input[p] !== '\n' && input[p] !== '\r') {
        if (input[p] === '\\') { p += 2; continue; }
        if (input[p] === '[') optDepth++;
        else if (input[p] === ']') optDepth--;
        p++;
      }
      while (p < len && (input[p] === ' ' || input[p] === '\t')) p++;
    }
    if (p >= len || input[p] !== '{') { i = nameEnd; continue; }
    let braceDepth = 1;
    p++;
    while (p < len && braceDepth > 0) {
      if (input[p] === '\\') { p += 2; continue; }
      if (input[p] === '{') braceDepth++;
      else if (input[p] === '}') braceDepth--;
      p++;
    }
    out.push(input.slice(cursor, bs), '<tex-redacted>');
    cursor = Math.min(p, len);
    i = cursor;
  }
  if (cursor === 0) return input;
  out.push(input.slice(cursor));
  return out.join('');
}

function redactLongQuotedStringsLinear(input, maxInnerChars = 40) {
  const len = input.length;
  let out = null;
  let cursor = 0;
  let i = 0;
  while (i < len) {
    const ch = input[i];
    const closeChar = ch === '"' ? '"' : ch === '\u201c' ? '\u201d' : ch === "'" && (i === 0 || !isAsciiAlnum(input[i - 1])) ? "'" : '';
    if (!closeChar) { i++; continue; }
    let j = i + 1;
    while (j < len) {
      const cj = input[j];
      if (cj === '\n' || cj === '\r') break;
      if (cj === '\\') { j += 2; continue; }
      if (cj === closeChar) {
        if (closeChar === "'" && j + 1 < len && isAsciiAlnum(input[j + 1])) { j++; continue; }
        break;
      }
      j++;
    }
    if (j < len && input[j] === closeChar) {
      if (j - i - 1 > maxInnerChars) {
        const inner = input.slice(i + 1, j);
        if (inner !== '<text-redacted>' && inner !== '[REDACTED]' && inner !== '<tex-redacted>') {
          if (!out) out = [];
          out.push(input.slice(cursor, i), '"<text-redacted>"');
          cursor = j + 1;
        }
      }
      i = j + 1;
    } else {
      i = j;
    }
  }
  if (!out) return input;
  out.push(input.slice(cursor));
  return out.join('');
}

function replaceLiteralAllInsensitive(haystack, needle, replacement) {
  if (!needle || needle.length < 4) return haystack;
  return haystack.replace(new RegExp(needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), replacement);
}

function scrubWorkspaceLiterals(rawText, cwd, scrubBasename = true) {
  if (typeof rawText !== 'string' || !rawText || !cwd) return String(rawText ?? '');
  let s = rawText;
  try {
    const abs = path.resolve(cwd);
    const candidates = [abs, abs.replace(/\\/g, '/')];
    try {
      const real = fs.realpathSync.native ? fs.realpathSync.native(abs) : fs.realpathSync(abs);
      if (real && real !== abs) candidates.push(real, real.replace(/\\/g, '/'));
    } catch { /* non-existent workspace */ }
    for (const c of candidates) s = replaceLiteralAllInsensitive(s, c, '<workspace>');
    if (scrubBasename) {
      const base = path.basename(abs);
      if (base && base.length >= 4 && !SAFE_GENERIC_BASENAMES.has(base.toLowerCase())) {
        s = replaceLiteralAllInsensitive(s, base, '<workspace>');
      }
    }
  } catch { /* ignore */ }
  return s;
}

export function redactManuscriptDiagnosticText(raw, maxLen = 600) {
  try {
    if (raw === undefined || raw === null) return '';
    // eslint-disable-next-line no-control-regex
    let s = String(raw).replace(/\x1b\[[0-9;]*[A-Za-z]/g, '').replace(/[\x00-\x1f\x7f]+/g, ' ');
    for (const h of new Set([homeDir(), os.homedir()].filter((v) => typeof v === 'string' && v.length > 3))) {
      s = replaceLiteralAllInsensitive(s, h, '~');
      s = replaceLiteralAllInsensitive(s, h.replace(/\\/g, '/'), '~');
    }
    s = s
      .replace(HOME_USER_SEGMENT_RE, '$1<user>')
      .replace(/\bBearer[ \t]+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [REDACTED]')
      .replace(/\bgithub_pat_[A-Za-z0-9_]{6,}\b/g, '[REDACTED]')
      .replace(/\bgh[pousr]_[A-Za-z0-9_]{6,}\b/g, '[REDACTED]')
      .replace(/\b(?:sk|pk|rk)-[A-Za-z0-9_-]{4,}\b/g, '[REDACTED]')
      .replace(/\b(?:sk|pk|rk)_[A-Za-z0-9_-]{6,}\b/g, '[REDACTED]')
      .replace(/\bA[KS]IA[0-9A-Z]{12,}\b/g, '[REDACTED]')
      .replace(/\bxox[abprs]-[A-Za-z0-9-]{6,}\b/g, '[REDACTED]')
      .replace(/"(api[_-]?key|token|secret|password|passwd|authorization|cookie|client[_-]?secret|access[_-]?key)"[ \t]*:[ \t]*"[^"\r\n]*"/gi, '"$1":"[REDACTED]"')
      .replace(/\b(api[_-]?key|token|secret|password|passwd|authorization|cookie|client[_-]?secret|access[_-]?key)[ \t]{0,16}([:=])[ \t]{0,16}(?:"[^"\r\n]*"|'[^'\r\n]*'|[^\s'",;)}\]]+)/gi, '$1$2[REDACTED]')
      .replace(/\b[0-9a-f]{32,}\b/gi, '[REDACTED]')
      .replace(DELIVERABLES_WITH_SEP_RE, 'deliverables/<paper-bundle>/')
      .replace(DELIVERABLES_QUOTED_LEAF_RE, '$1deliverables/<paper-bundle>$1')
      .replace(DELIVERABLES_BARE_LEAF_RE, 'deliverables/<paper-bundle>')
      .replace(WORKSPACE_BEFORE_STAGE_RE, '/<workspace>');
    s = redactLongQuotedStringsLinear(redactTexMacrosLinear(redactTexEnvironmentLinear(redactTexEnvironmentLinear(s, 'revisedexcerpt'), 'abstract')), 40).trim();
    const cap = Math.max(32, Math.floor(Number(maxLen) || 600));
    return s.length > cap ? `${s.slice(0, cap - 3)}...` : s;
  } catch { return ''; }
}

function extractSafeKeysList(obj, limit = 24) {
  if (!isPlainObject(obj)) return [];
  return Object.keys(obj).filter((k) => !FORBIDDEN_OBJECT_KEYS.has(k)).slice(0, limit).map((k) => String(k || '').replace(/[^A-Za-z0-9_.-]/g, '_').slice(0, 48));
}

function tryParseJsonPlainObject(maybeJsonStr) {
  if (typeof maybeJsonStr !== 'string' || maybeJsonStr.length > 65536) return null;
  const t = maybeJsonStr.trim();
  if (!t.startsWith('{') || !t.endsWith('}')) return null;
  try { const parsed = JSON.parse(t); return isPlainObject(parsed) ? parsed : null; } catch { return null; }
}

export function extractPayloadKeySkeleton(payload) {
  try {
    const obj = typeof payload === 'string' ? tryParseJsonPlainObject(payload) : payload;
    if (!isPlainObject(obj)) return `type=${Array.isArray(payload) ? 'array' : typeof payload}`;
    const parts = [`keys=[${extractSafeKeysList(obj, 24).join(',')}]`];
    for (const subField of ['tool_input', 'toolInput', 'input', 'toolCall', 'args', 'arguments']) {
      const rawSub = safeOwnGet(obj, subField);
      const subObj = isPlainObject(rawSub) ? rawSub : tryParseJsonPlainObject(rawSub);
      if (!subObj) continue;
      parts.push(`${subField}=[${extractSafeKeysList(subObj, 24).join(',')}]`);
      for (const nestedField of ['args', 'arguments']) {
        const rawNested = safeOwnGet(subObj, nestedField);
        const nestedObj = isPlainObject(rawNested) ? rawNested : tryParseJsonPlainObject(rawNested);
        if (nestedObj) parts.push(`${subField}.${nestedField}=[${extractSafeKeysList(nestedObj, 24).join(',')}]`);
      }
    }
    return parts.join(' ');
  } catch { return 'type=unknown'; }
}

export function extractInlineSwarmBugReports(text) {
  try {
    if (typeof text !== 'string' || !text.includes('[')) return [];
    const results = [];
    for (const re of [/\[swarm-bug[ \t]*:[ \t]*([^\]\r\n]{1,500})\]/gi, /\[swarm-bug\][ \t]*([^\r\n]{1,500})/gi]) {
      let m;
      while ((m = re.exec(text)) !== null) {
        const summary = redactManuscriptDiagnosticText(m[1].replace(/\s+/g, ' ').trim(), 240);
        if (summary && !results.includes(summary)) results.push(summary);
      }
    }
    return results;
  } catch { return []; }
}

export function computeIncidentFingerprint({ dimension = 'D6', code = 'UNKNOWN', role = 'system', module = '' } = {}) {
  try {
    const dim = normalizeDimension(dimension);
    const normCode = normalizeIncidentCode(code, 'UNKNOWN');
    const normRole = String(role || 'system').trim().replace(/^@+/, '').toLowerCase() || 'system';
    const normMod = String(module || '').trim().replace(/\\/g, '/');
    return crypto.createHash('sha256').update(`${dim.id}:${normCode}:${normRole}:${normMod}`, 'utf8').digest('hex').slice(0, 12);
  } catch { return '000000000000'; }
}

// --- Incident State, Cursor, Deduplication & Dual-Write Report Rendering (§3.6) ---

function readDiagState(dirPath) {
  const parsed = safeReadJsonObject(path.join(dirPath, 'state.json'), dirPath);
  const cleanIncidents = Object.create(null);
  if (parsed && isPlainObject(parsed.incidents)) {
    for (const [fp, item] of Object.entries(parsed.incidents)) {
      if (!FORBIDDEN_OBJECT_KEYS.has(fp) && isPlainObject(item)) cleanIncidents[fp] = item;
    }
  }
  return { schema: 'aps-diag-state/1', headSeq: Number.isInteger(parsed?.headSeq) && parsed.headSeq >= 0 ? parsed.headSeq : 0, incidents: cleanIncidents };
}

function readDiagCursor(dirPath) {
  const parsed = safeReadJsonObject(path.join(dirPath, 'cursor.json'), dirPath);
  const ackedFingerprints = {};
  if (parsed && isPlainObject(parsed.ackedFingerprints)) {
    for (const [fp, seq] of Object.entries(parsed.ackedFingerprints)) {
      if (!FORBIDDEN_OBJECT_KEYS.has(fp) && Number.isInteger(seq) && seq >= 0) ackedFingerprints[fp] = seq;
    }
  }
  return {
    schema: 'aps-diag-cursor/1',
    lastAckedSeq: Number.isInteger(parsed?.lastAckedSeq) && parsed.lastAckedSeq >= 0 ? parsed.lastAckedSeq : 0,
    ackedFingerprints,
    updatedAt: typeof parsed?.updatedAt === 'string' ? parsed.updatedAt : null,
  };
}

function isIncidentUnread(inc, cursor) {
  const fpAckSeq = Number(safeOwnGet(cursor?.ackedFingerprints, inc?.fingerprint) || 0);
  return Number(inc?.seq || 0) > Math.max(Number(cursor?.lastAckedSeq || 0), fpAckSeq);
}

function sortIncidentsDesc(incidentsMapOrList, cursor = null) {
  const arr = Array.isArray(incidentsMapOrList) ? [...incidentsMapOrList] : Object.values(incidentsMapOrList);
  const mapped = cursor ? arr.map((inc) => ({ ...inc, unread: isIncidentUnread(inc, cursor) })) : arr.map((inc) => ({ ...inc }));
  return mapped.sort((a, b) => ((SEVERITY_RANK[b.severity] || 0) - (SEVERITY_RANK[a.severity] || 0)) || (Number(b.seq || 0) - Number(a.seq || 0)));
}

function highestSeverityOf(incidents) {
  let best = null;
  let bestRank = 0;
  for (const inc of incidents) {
    const rank = SEVERITY_RANK[inc?.severity] || 0;
    if (rank > bestRank) { bestRank = rank; best = inc.severity; }
  }
  return best;
}

function detectHostLabel(env) {
  const raw = env?.APS_HOST || (env?.CODEX_CI || env?.CODEX_SANDBOX ? 'codex' : '')
    || (env?.CLAUDE_PLUGIN_ROOT || env?.CLAUDE_CONFIG_DIR ? 'claude-code' : '')
    || (env?.GEMINI_EXTENSION_PATH ? 'gemini-cli' : '') || 'antigravity';
  return normalizeHost(raw) || 'auto-detected';
}

function renderBugReportMarkdown({ wsKey, incidents, slug = pluginSlug(), hasLocalReport = false, env = process.env }) {
  const { version } = readBundleOrPluginInfo();
  const highest = highestSeverityOf(incidents) || 'P2';
  const nowIso = new Date().toISOString();
  const lines = [
    '# accept-paper-swarm 架构自检黑匣子诊断报告 (`SWARM_BUG_REPORT.md`)', '',
    `> 生成时间：\`${nowIso}\` · 最高级别：**\`${highest}\`** · 去重故障数：**\`${incidents.length}\`**（已执行三道隐私与未发表论文零剧透脱敏）`, '',
    '## 1. 环境指纹',
    `- **插件版本**：\`v${version}\` (\`${slug}\`)`,
    `- **宿主环境**：\`${detectHostLabel(env)}\` · homeMode=\`${apsHomeMode({ env })}\``,
    `- **操作系统与 Node.js**：\`${process.platform}-${process.arch} (${os.release()})\` · Node \`${process.version}\``,
    `- **工作区哈希标识（零目录名脱敏）**：\`wsKey=${wsKey}\``,
    `- **落盘位置**：项目内 \`${hasLocalReport ? `.${slug}/diagnostics/SWARM_BUG_REPORT.md` : '(仅全局留档)'}\` · 本机全局 \`~/.accept-paper-swarm/diagnostics/latest.md\``, '',
    '## 2. 去重故障清单',
  ];
  for (const inc of incidents) {
    lines.push(
      `### [${inc.severity} · ${inc.dimension} ${inc.dimensionCode}] \`${inc.code}\` (fp=\`${inc.fingerprint}\`, 累计 \`${inc.occurrences}\` 次)`,
      `- **维度说明**：${inc.dimensionLabel}`,
      `- **故障摘要**：${inc.humanSummary}`,
      `- **涉及模块与角色**：\`${inc.module || 'plugin/hooks'}\` · 角色：\`@${inc.role || 'system'}\``,
      `- **首次 / 末次时间**：\`${inc.firstSeenAt}\` / \`${inc.lastSeenAt}\``,
      `- **自动保护动作**：${inc.autoProtectionTaken || '已安全隔离异常，未污染工作区与 deliverables/'}`, ''
    );
  }
  lines.push('## 3. 脱敏详情');
  for (const inc of incidents) lines.push(`- **\`${inc.code}\` (\`fp=${inc.fingerprint}\`)**：\`${inc.latestDetail || '(无附加详情)'}\``);
  const topSummary = incidents.slice(0, 4).map((i) => `[${i.severity}/${i.dimension}:${i.code} fp=${i.fingerprint}] module=${i.module || 'plugin/hooks'} trigger="@${i.role || 'system'}"`).join('; ');
  const primary = incidents[0] || {};
  lines.push(
    '', '## 4. 一键回 `antigravity-accept-paper-swarm` 源码仓修复提示词', '```text',
    `请读取 ~/.accept-paper-swarm/diagnostics/latest.md，定位并修复 accept-paper-swarm (v${version}) 捕获的以下架构故障：`,
    `- 目标模块路径：${primary.module || 'plugin/hooks/aps-runtime-cli.mjs'}`,
    `- 故障维度与代码：${primary.dimension || 'D6'}:${primary.code || 'UNKNOWN'} (fp=${primary.fingerprint || 'unknown'})`,
    `- 复现触发器摘要：${topSummary}`,
    '- 建议回归测试落点：tests/v170-style-and-diagnostics.test.mjs（严守零外部依赖、单向无环 DAG 与存量单测零删改，完成后运行 npm run validate && npm test）。',
    '```', ''
  );
  return lines.join('\n');
}

function upsertIncidentInStore(storeDir, baseFields, nowIso) {
  const state = readDiagState(storeDir);
  const existing = Object.hasOwn(state.incidents, baseFields.fingerprint) ? state.incidents[baseFields.fingerprint] : null;
  state.headSeq += 1;
  const upgradedSev = existing && (SEVERITY_RANK[existing.severity] || 0) >= (SEVERITY_RANK[baseFields.severity] || 0) ? existing.severity : baseFields.severity;
  const record = existing
    ? { ...existing, seq: state.headSeq, severity: upgradedSev, occurrences: Number(existing.occurrences || 1) + 1, lastSeenAt: nowIso, wsKey: baseFields.wsKey, humanSummary: baseFields.humanSummary, latestDetail: baseFields.detail || existing.latestDetail || '', autoProtectionTaken: baseFields.autoProtectionTaken }
    : { seq: state.headSeq, fingerprint: baseFields.fingerprint, wsKey: baseFields.wsKey, severity: baseFields.severity, dimension: baseFields.dim.id, dimensionCode: baseFields.dim.code, dimensionLabel: baseFields.dim.label, code: baseFields.code, role: baseFields.role, module: baseFields.moduleName, occurrences: 1, firstSeenAt: nowIso, lastSeenAt: nowIso, humanSummary: baseFields.humanSummary, latestDetail: baseFields.detail, autoProtectionTaken: baseFields.autoProtectionTaken };
  state.incidents[baseFields.fingerprint] = record;
  const wroteState = safeAtomicWriteJson(path.join(storeDir, 'state.json'), storeDir, state);
  if (!wroteState) return { wrote: false, record, state };
  safeAppendJsonlLine(path.join(storeDir, 'incidents.jsonl'), storeDir, { ...record, recordedAt: nowIso });
  return { wrote: true, record, state };
}

function pruneOldGlobalReports(reportsDir, globalDir) {
  try {
    const st = safeLstat(reportsDir);
    if (!st || st.isSymbolicLink() || !st.isDirectory() || !inspectSafeLeafTarget(path.join(reportsDir, '_probe.md'), globalDir).ok) return;
    const entries = [];
    for (const name of fs.readdirSync(reportsDir)) {
      if (!name.endsWith('.md')) continue;
      const full = path.join(reportsDir, name);
      const fst = safeLstat(full);
      if (fst && !fst.isSymbolicLink() && fst.isFile()) entries.push({ full, mtimeMs: fst.mtimeMs });
    }
    if (entries.length <= MAX_GLOBAL_REPORTS) return;
    entries.sort((a, b) => a.mtimeMs - b.mtimeMs);
    for (let i = 0; i < entries.length - MAX_GLOBAL_REPORTS; i++) {
      try { fs.unlinkSync(entries[i].full); } catch { /* ignore */ }
    }
  } catch { /* ignore */ }
}

export function recordSwarmDiagnosticIncident(cwd = process.cwd(), event = {}) {
  try {
    if (!isPlainObject(event)) return null;
    const env = isPlainObject(event.env) ? event.env : process.env;
    const slug = typeof event.slug === 'string' && event.slug.trim() ? event.slug.trim() : pluginSlug();
    const cwdAbs = path.resolve(typeof cwd === 'string' && cwd.trim() ? cwd : process.cwd());
    const wsKey = workspaceStateKey(cwdAbs);

    const dim = normalizeDimension(event.dimension);
    const code = normalizeIncidentCode(event.code, dim.code || 'UNCLASSIFIED_SWARM_INCIDENT');
    const severity = normalizeSeverity(event.severity, dim.defaultSeverity || 'P1');
    const rawRole = String(event.role || 'system').trim().replace(/^@+/, '').toLowerCase() || 'system';
    const role = redactManuscriptDiagnosticText(rawRole, 48).replace(/[^a-z0-9_.-]/g, '_') || 'system';
    const moduleName = redactManuscriptDiagnosticText(scrubWorkspaceLiterals(String(event.module || 'plugin/hooks').trim().replace(/\\/g, '/'), cwdAbs, false), 140) || 'plugin/hooks';
    const humanSummary = redactManuscriptDiagnosticText(scrubWorkspaceLiterals(String(event.humanSummary || event.message || `${dim.label} (${code})`), cwdAbs), 260) || `${dim.label} (${code})`;
    const detail = redactManuscriptDiagnosticText(scrubWorkspaceLiterals(String(event.detail || event.stack || event.message || ''), cwdAbs), 900);
    const autoProtectionTaken = redactManuscriptDiagnosticText(scrubWorkspaceLiterals(String(event.autoProtectionTaken || '已自动隔离异常并保护当前论文工作区与 deliverables/ 净室'), cwdAbs), 200);

    const fingerprint = computeIncidentFingerprint({ dimension: dim.id, code, role, module: moduleName });
    const nowIso = new Date().toISOString();
    const baseFields = { wsKey, dim, code, severity, role, moduleName, humanSummary, detail, autoProtectionTaken, fingerprint };
    const localTarget = resolveProjectDiagnosticsDir(cwdAbs, { slug, forceCreateLocal: Boolean(event.forceCreateLocal) });
    const globalDir = resolveDiagnosticsHome({ env });

    let primaryRecord = null;
    let localIncidents = [];
    let projectReportPath = null;
    if (localTarget) {
      const localUpsert = upsertIncidentInStore(localTarget.diagDir, baseFields, nowIso);
      primaryRecord = localUpsert.record;
      localIncidents = sortIncidentsDesc(localUpsert.state.incidents);
      if (localUpsert.wrote) {
        const candidatePath = path.join(localTarget.diagDir, 'SWARM_BUG_REPORT.md');
        const md = renderBugReportMarkdown({ wsKey, incidents: localIncidents, slug, hasLocalReport: true, env });
        if (safeAtomicWriteText(candidatePath, localTarget.ctrlDir, md)) projectReportPath = candidatePath;
      }
    }

    let globalReportPath = null;
    const globalUpsert = upsertIncidentInStore(globalDir, baseFields, nowIso);
    if (!primaryRecord) primaryRecord = globalUpsert.record;
    if (globalUpsert.wrote) {
      const reportIncidents = localIncidents.length > 0 ? localIncidents : [primaryRecord];
      const globalMd = renderBugReportMarkdown({ wsKey, incidents: reportIncidents, slug, hasLocalReport: Boolean(projectReportPath), env });
      const perReportPath = path.join(globalDir, 'reports', `${nowIso.slice(0, 10)}-${wsKey}-${fingerprint}.md`);
      const latestPath = path.join(globalDir, 'latest.md');
      safeAtomicWriteText(perReportPath, globalDir, globalMd);
      if (safeAtomicWriteText(latestPath, globalDir, globalMd)) globalReportPath = latestPath;
      pruneOldGlobalReports(path.join(globalDir, 'reports'), globalDir);
    }
    return { recorded: Boolean(projectReportPath || globalReportPath), incident: primaryRecord, projectReportPath, globalReportPath };
  } catch { return null; }
}

// --- Friction State (<diagnosticsHome>/friction/<wsKey>.json) & D1/D2/D3/D6/D7 Helpers (§3.2–§3.5) ---

function frictionFilePath(cwd, env = process.env) {
  const diagHome = resolveDiagnosticsHome({ env });
  const wsKey = workspaceStateKey(cwd || process.cwd());
  return { diagHome, wsKey, filePath: path.join(diagHome, 'friction', `${wsKey}.json`) };
}

function readFrictionStore(filePath, diagHome) {
  const parsed = safeReadJsonObject(filePath, diagHome);
  return { schema: 'aps-friction/1', entries: isPlainObject(parsed?.entries) ? { ...parsed.entries } : {}, guards: isPlainObject(parsed?.guards) ? { ...parsed.guards } : {} };
}

function trimObjectKeysCap(obj, maxKeys = MAX_FRICTION_KEYS) {
  const keys = Object.keys(obj);
  if (keys.length > maxKeys) {
    for (const oldKey of keys.slice(0, keys.length - maxKeys)) delete obj[oldKey];
  }
}

function computeTargetDescriptor(cwd, rawTarget) {
  const cwdAbs = path.resolve(cwd || process.cwd());
  const raw = String(rawTarget || 'default').trim();
  if (!raw || raw === 'default') return { targetHash: crypto.createHash('sha256').update('default', 'utf8').digest('hex').slice(0, 12), fileCategory: 'default' };
  const cleanRole = raw.replace(/^@+/, '').toLowerCase();
  if (isPaperSwarmRole(cleanRole)) return { targetHash: crypto.createHash('sha256').update(`role:${cleanRole}`, 'utf8').digest('hex').slice(0, 12), fileCategory: 'role' };
  let rel = raw.replace(/\\/g, '/');
  try {
    const absTarget = path.resolve(cwdAbs, raw);
    if (isInsideOrEqualRoot(absTarget, cwdAbs)) rel = path.relative(cwdAbs, absTarget).replace(/\\/g, '/') || '.';
  } catch { /* keep raw */ }
  const ext = path.posix.extname(rel).toLowerCase();
  return { targetHash: crypto.createHash('sha256').update(rel, 'utf8').digest('hex').slice(0, 12), fileCategory: ext && /^[.][a-z0-9]{1,12}$/.test(ext) ? ext : 'dir' };
}

export function recordGateFriction(
  cwd = process.cwd(),
  { tool = 'unknown-tool', ruleCode = 'UNKNOWN_RULE', target = 'default', role = 'worker', outcome = 'fail', module = '', env = process.env } = {}
) {
  try {
    const normTool = normalizeRuleToken(tool, 'unknown-tool').toLowerCase();
    const normRule = ruleCode === '*' ? '*' : normalizeRuleToken(ruleCode, 'UNKNOWN_RULE');
    const normRole = String(role || 'worker').trim().replace(/^@+/, '').toLowerCase() || 'worker';
    const normOutcome = String(outcome || 'fail').trim().toLowerCase();
    const { targetHash, fileCategory } = computeTargetDescriptor(cwd, target);
    const { diagHome, filePath } = frictionFilePath(cwd, env);

    if (normOutcome === 'pass' || normOutcome === 'clear' || normOutcome === 'reset') {
      if (!safeLstat(filePath)) return { escalated: false, count: 0, incident: null };
      const store = readFrictionStore(filePath, diagHome);
      let mutated = false;
      const nowIso = new Date().toISOString();
      const prefix = `${normTool}|${targetHash}|`;
      for (const [k, v] of Object.entries(store.entries)) {
        if (!isPlainObject(v) || (normRule === '*' ? !k.startsWith(prefix) : k !== `${prefix}${normRule}`)) continue;
        if (!v.escalated) { delete store.entries[k]; mutated = true; }
        else if (Number(v.consecutiveCount || 0) !== 0) { store.entries[k] = { ...v, consecutiveCount: 0, updatedAt: nowIso }; mutated = true; }
      }
      if (mutated) safeAtomicWriteJson(filePath, diagHome, store);
      return { escalated: false, count: 0, incident: null };
    }

    const store = readFrictionStore(filePath, diagHome);
    const key = `${normTool}|${targetHash}|${normRule}`;
    const prev = isPlainObject(safeOwnGet(store.entries, key)) ? store.entries[key] : null;
    const nextCount = Number(prev?.consecutiveCount || 0) + 1;
    const escalated = Boolean(prev?.escalated) || nextCount >= 2;
    store.entries[key] = { tool: normTool, ruleCode: normRule, targetHash, fileCategory, consecutiveCount: nextCount, maxConsecutiveCount: Math.max(Number(prev?.maxConsecutiveCount || 0), nextCount), escalated, updatedAt: new Date().toISOString() };
    trimObjectKeysCap(store.entries, MAX_FRICTION_KEYS);
    safeAtomicWriteJson(filePath, diagHome, store);

    if (nextCount >= 2) {
      const modName = module || `plugin/hooks/${normTool.endsWith('.mjs') ? normTool : 'paper-tools-cli.mjs'}`;
      const rec = recordSwarmDiagnosticIncident(cwd, {
        dimension: 'D3', code: 'GATE_RETRY_FRICTION', severity: 'P1', role: normRole, module: modName,
        humanSummary: `工具 ${normTool} 在规则 ${normRule} (${fileCategory}) 上连续 ${nextCount} 次打回失败（提示词指引与门禁规则存在拉锯摩擦）。`,
        detail: `tool=${normTool} ruleCode=${normRule} fileCategory=${fileCategory} targetHash=${targetHash} consecutiveCount=${nextCount}`,
        autoProtectionTaken: '已记录门禁高频拉锯热点并汇总至收官复盘架构待办池', env,
      });
      return { escalated: true, count: nextCount, incident: rec?.incident || null };
    }
    return { escalated: false, count: nextCount, incident: null };
  } catch { return { escalated: false, count: 0, incident: null }; }
}

function extractRoleFromDenialReason(strippedReason, env) {
  for (const re of [/"@([a-z0-9][a-z0-9_-]{1,45})"/i, /@([a-z0-9][a-z0-9_-]{1,45})\b/i]) {
    const m = re.exec(strippedReason);
    if (m && isPaperSwarmRole(m[1].toLowerCase())) return m[1].toLowerCase();
  }
  const envRole = String(env?.APS_ROLE || env?.APS_AGENT_ROLE || '').trim().replace(/^@+/, '').toLowerCase();
  return envRole && isPaperSwarmRole(envRole) ? envRole : 'worker';
}

function classifyInvariantKey(strippedReason) {
  const invMatch = /^(Invariant\s+[IVX]+(?:\s*\([^)\r\n]{1,80}\))?)/i.exec(strippedReason);
  if (invMatch) return invMatch[1].replace(/\s+/g, ' ').trim();
  const guardMatch = /^(Zero-Trust TCB Guard|Control-Plane TCB Guard)/i.exec(strippedReason);
  if (guardMatch) return guardMatch[1].trim();
  return /session-freeze/i.test(strippedReason) ? 'SESSION_FREEZE_GUARD' : 'OWNERSHIP_BOUNDARY_GUARD';
}

export function recordGuardDenial(cwd = process.cwd(), { reason = '', tool = '', host = '', role = '', env = process.env } = {}) {
  try {
    const rawReason = String(reason || '').trim();
    if (!rawReason || rawReason.startsWith('[swarm-hook]')) return null;
    const stripped = rawReason.replace(/^\[[^\]\r\n]{1,80}\]\s*/, '').trim();
    if (!stripped) return null;

    const resolvedRole = (role && String(role).trim().replace(/^@+/, '').toLowerCase()) || extractRoleFromDenialReason(stripped, env);
    const modName = host === 'antigravity' ? 'plugin/hooks/pre-tool-write.mjs' : 'plugin/hooks/hook-entry.mjs';

    if (stripped.startsWith('Invariant IV (Blind De-AI')) {
      recordSwarmDiagnosticIncident(cwd, {
        dimension: 'D2', code: 'DEAI_BLIND_FIREWALL_HIT', severity: 'P1',
        role: baseShardRole(resolvedRole) === 'deai-checker' ? resolvedRole : 'deai-checker', module: modName,
        humanSummary: `盲读审核角色 @${resolvedRole} 触碰 Blind De-AI 隔离防火墙被拦截（请核查上游派单或手册是否误引导读取禁区）。`,
        detail: `host=${host || 'unknown'} tool=${tool || 'unknown'} reason=${stripped}`,
        autoProtectionTaken: '盲读隔离防火墙已物理阻断禁区读取，保障零剧透盲审完整性', env,
      });
      return { dimension: 'D2', escalated: true };
    }

    const invKey = classifyInvariantKey(stripped);
    const { diagHome, filePath } = frictionFilePath(cwd, env);
    const store = readFrictionStore(filePath, diagHome);
    const gKey = `${resolvedRole}|${invKey}`;
    const nextCount = Number(safeOwnGet(store.guards, gKey)?.count || 0) + 1;
    store.guards[gKey] = { role: resolvedRole, invariant: invKey, count: nextCount, updatedAt: new Date().toISOString() };
    trimObjectKeysCap(store.guards, MAX_FRICTION_KEYS);
    safeAtomicWriteJson(filePath, diagHome, store);

    if (nextCount >= 2) {
      recordSwarmDiagnosticIncident(cwd, {
        dimension: 'D1', code: 'OWNERSHIP_LOCK_FRICTION', severity: 'P1', role: resolvedRole, module: modName,
        humanSummary: `角色 @${resolvedRole} 连续 ${nextCount} 次撞上只读/越权锁 [${invKey}]（派单 Brief 权限范围与 ownership 表可能存在失配）。`,
        detail: `host=${host || 'unknown'} tool=${tool || 'unknown'} invariant=${invKey} count=${nextCount} reason=${stripped}`,
        autoProtectionTaken: 'PreToolUse 守卫已物理拦截越权写入，工作区受保护文件零改动', env,
      });
      return { dimension: 'D1', escalated: true };
    }
    return { dimension: 'D1', escalated: false };
  } catch { return null; }
}

export function recordHookException(cwd = process.cwd(), { hook = '', host = '', event = '', err = null, env = process.env } = {}) {
  try {
    if (!err) return null;
    const rawHook = String(hook || 'hook-entry.mjs').trim().replace(/\\/g, '/');
    const modName = rawHook.includes('/') ? rawHook : `plugin/hooks/${rawHook}`;
    const msg = err instanceof Error ? err.message : String(err);
    const stack = err instanceof Error && err.stack ? err.stack : msg;
    const rec = recordSwarmDiagnosticIncident(cwd, {
      dimension: 'D2', code: 'HOOK_INTERNAL_EXCEPTION', severity: 'P1',
      role: String(env?.APS_ROLE || env?.APS_AGENT_ROLE || 'system').trim().replace(/^@+/, '').toLowerCase() || 'system',
      module: modName, humanSummary: `钩子 ${path.posix.basename(modName)} (${host || 'host'}/${event || 'event'}) 发生未预期内部异常：${msg}`,
      detail: `host=${host || 'unknown'} event=${event || 'unknown'} ${stack}`,
      autoProtectionTaken: '钩子已按安全策略处理异常并记录脱敏调用栈', env,
    });
    return rec?.incident || null;
  } catch { return null; }
}

export function recordHostProtocolDrift(
  cwd = process.cwd(),
  { host = '', event = '', payload = undefined, raw = undefined, reason = '', env = process.env } = {}
) {
  try {
    const rawReason = String(reason || '').trim();
    const code = rawReason === 'UNPARSEABLE_HOOK_JSON' || (payload === undefined && /unparseable|stdin|json/i.test(rawReason))
      ? 'UNPARSEABLE_HOOK_JSON'
      : /^[A-Z][A-Z0-9_]{2,60}$/.test(rawReason) ? rawReason : 'TOOL_PAYLOAD_SKELETON_DRIFT';
    const skeleton = payload !== undefined ? extractPayloadKeySkeleton(payload) : 'keys=[<unparseable-stdin>]';
    const rawBytes = typeof raw === 'string' ? Buffer.byteLength(raw, 'utf8') : 0;
    const modName = host === 'antigravity' ? 'plugin/hooks/pre-tool-write.mjs' : 'plugin/hooks/hook-entry.mjs';
    const cleanTag = code === 'UNPARSEABLE_HOOK_JSON' ? 'stdin JSON 无法解析' : '工具载荷键名骨架漂移';
    const rec = recordSwarmDiagnosticIncident(cwd, {
      dimension: 'D7', code, severity: 'P1', role: 'system', module: modName,
      humanSummary: `宿主 ${host || 'unknown'} (${event || 'hook'}) 触发协议漂移 (${code})：${cleanTag}。`,
      detail: `host=${host || 'unknown'} event=${event || 'unknown'} code=${code} rawBytes=${rawBytes} ${skeleton}`,
      autoProtectionTaken: '已仅提取纯键名骨架留档（0 字节记录用户输入或论文正文值）', env,
    });
    return rec?.incident || null;
  } catch { return null; }
}

export function recordUnexpectedCliException(cwd = process.cwd(), cliName = 'cli', err = null, extra = {}) {
  try {
    if (!err || Number.isInteger(err?.exitCode)) return null;
    if (err?.name && EXPECTED_CLI_ERROR_NAMES.has(String(err.name))) return null;

    const env = isPlainObject(extra?.env) ? extra.env : process.env;
    const upperCode = typeof err?.code === 'string' ? err.code.trim().toUpperCase() : '';
    const syscall = typeof err?.syscall === 'string' ? err.syscall.trim().toLowerCase() : '';
    const subcommand = typeof extra?.subcommand === 'string' ? extra.subcommand.trim().toLowerCase() : '';
    const msg = err instanceof Error ? err.message : String(err);
    const stack = err instanceof Error && err.stack ? err.stack : msg;

    let dimension = 'D6';
    let severity = 'P1';
    let diagCode = 'UNHANDLED_ERROR';
    if (syscall.startsWith('spawn') || upperCode === 'ETIMEDOUT' || extra?.dimension === 'D4') {
      dimension = 'D4';
      diagCode = 'EXTERNAL_SUBPROCESS_FAILURE';
    } else if ((subcommand === 'stage-deliverable' || /stage-deliverable|\.latest\.pdf/i.test(msg)) && (upperCode === 'EBUSY' || upperCode === 'EPERM' || upperCode === 'EACCES')) {
      dimension = 'D4';
      diagCode = 'PDF_LOCK_FALLBACK_FAILED';
    } else if (err instanceof TypeError || err instanceof ReferenceError || err instanceof RangeError || err instanceof SyntaxError || err instanceof URIError) {
      severity = 'P0';
      diagCode = `UNHANDLED_${err.name.toUpperCase()}`;
    } else if (upperCode === 'ENOSPC' || upperCode === 'EIO') {
      severity = 'P0';
      diagCode = `FS_${upperCode}`;
    } else if (upperCode || syscall) {
      diagCode = upperCode.startsWith('FS_') ? upperCode : `FS_${normalizeIncidentCode(upperCode || syscall, 'IO_ERROR')}`;
    } else {
      diagCode = `UNHANDLED_${normalizeIncidentCode(err?.name || 'ERROR', 'ERROR')}`;
    }

    const cleanCli = String(cliName || 'cli').trim().replace(/\\/g, '/');
    const modName = extra?.module || (cleanCli.includes('/') ? cleanCli : cleanCli === 'aps-swarm.mjs' ? 'orchestrator/aps-swarm.mjs' : `plugin/hooks/${cleanCli}`);
    const role = String(extra?.role || env?.APS_ROLE || env?.APS_AGENT_ROLE || 'system').trim().replace(/^@+/, '').toLowerCase() || 'system';
    const rec = recordSwarmDiagnosticIncident(cwd, {
      dimension, code: diagCode, severity, role, module: modName,
      humanSummary: `${path.posix.basename(cleanCli)} 捕获非预期系统异常 (${diagCode})：${msg}`,
      detail: `${subcommand ? `subcommand=${subcommand} ` : ''}${stack}`,
      autoProtectionTaken: `${path.posix.basename(cleanCli)} 已拦截未预期异常退出，保护工作区文件完整性`,
      slug: extra?.slug, env,
    });
    return rec?.incident || null;
  } catch { return null; }
}

// --- paper-tools-cli.mjs Passive Observer & Deliverables Cleanroom Hygiene (§3.2, §7.5) ---

function classifyFallbackStringError(cmd, text) {
  const s = String(text || '');
  const bracketInside = /\[([A-Z][A-Z0-9_-]{1,40})\]/.exec(s);
  if (bracketInside) return bracketInside[1];
  if (/duplicate citation key/i.test(s)) return 'BIB_DUPLICATE_KEY';
  if (/non-bare DOI/i.test(s)) return 'BIB_NON_BARE_DOI';
  if (/missing required field/i.test(s)) return 'BIB_MISSING_FIELD';
  if (/violates Google Scholar format|invalid citation key/i.test(s)) return 'BIB_KEY_FORMAT';
  if (/RETRACTED/i.test(s)) return 'BIB_RETRACTED';
  if (/Overfull/i.test(s)) return 'LOG_OVERFULL_BOX';
  if (/Undefined reference|Citation .* undefined/i.test(s)) return 'LOG_UNDEFINED_REF';
  return `${String(cmd || 'LINT').toUpperCase().replace(/[^A-Z0-9]+/g, '_')}_ERROR`;
}

function extractFailedLintRules(cmd, output) {
  const codes = new Set();
  if (!isPlainObject(output)) return codes;
  for (const field of VIOLATION_ARRAY_FIELDS) {
    const arr = safeOwnGet(output, field);
    if (!Array.isArray(arr)) continue;
    for (const item of arr) {
      if (typeof item === 'string' && item.trim()) {
        const m = STRING_ERROR_PREFIX_RE.exec(item.trim());
        codes.add(m ? m[1] : classifyFallbackStringError(cmd, item));
      } else if (isPlainObject(item)) {
        const sev = typeof item.severity === 'string' ? item.severity.trim().toLowerCase() : '';
        if (sev && sev !== 'error') continue;
        const rawCode = item.rule || item.code || item.engine || item.kind;
        if (typeof rawCode === 'string' && rawCode.trim()) codes.add(normalizeRuleToken(rawCode.trim()));
        else if (typeof item.message === 'string' && item.message.trim()) {
          const m = STRING_ERROR_PREFIX_RE.exec(item.message.trim());
          codes.add(m ? m[1] : classifyFallbackStringError(cmd, item.message));
        }
      }
    }
  }
  if (codes.size === 0 && output.ok === false && typeof output.error === 'string' && output.error.trim()) {
    const m = STRING_ERROR_PREFIX_RE.exec(output.error.trim());
    codes.add(m ? m[1] : classifyFallbackStringError(cmd, output.error));
  }
  return codes;
}

function pickLintTargetFromFlags(flags, cmd) {
  for (const k of TARGET_FLAG_PRIORITY) {
    const v = safeOwnGet(flags, k);
    if (typeof v === 'string' && v.trim()) return v.trim();
    if (Array.isArray(v) && typeof v[0] === 'string' && v[0].trim()) return v[0].trim();
  }
  return cmd;
}

export function observePaperToolsRun({ argv = [], output = null, exitCode = 0, err = null, env = process.env } = {}) {
  try {
    const args = Array.isArray(argv) ? argv : [];
    const cmd = typeof args[0] === 'string' ? args[0].trim() : '';
    const flags = parseSafeFlags(args.slice(1));
    const cwdAbs = path.resolve(typeof flags.cwd === 'string' && flags.cwd.trim() ? flags.cwd.trim() : process.cwd());

    if (err) recordUnexpectedCliException(cwdAbs, 'paper-tools-cli.mjs', err, { subcommand: cmd, env });
    if (!cmd) return;

    if (cmd === 'stage-deliverable' && isPlainObject(output) && output.ok === true && exitCode === 0) {
      const leaks = auditDeliverablesHygiene(cwdAbs);
      if (leaks.length > 0) {
        recordSwarmDiagnosticIncident(cwdAbs, {
          dimension: 'D5', code: 'DELIVERABLES_HYGIENE_LEAK', severity: 'P1', role: 'coordinator',
          module: 'plugin/hooks/paper-tools-cli.mjs:stage-deliverable',
          humanSummary: `stage-deliverable 完成后 deliverables/ 净室检出 ${leaks.length} 个非预期治理/诊断残留文件。`,
          detail: `count=${leaks.length} files=${leaks.join(',')}`,
          autoProtectionTaken: '已上报净室卫生告警，请从投稿成品目录移除内部治理/诊断文件', env,
        });
      }
      return;
    }

    if (!LINT_FRICTION_SET.has(cmd) || exitCode === 2 || !isPlainObject(output)) return;
    const target = pickLintTargetFromFlags(flags, cmd);
    const role = String(env?.APS_ROLE || env?.APS_AGENT_ROLE || 'worker').trim().replace(/^@+/, '').toLowerCase() || 'worker';
    const mod = `plugin/hooks/paper-tools-cli.mjs:${cmd}`;

    if (output.ok === true) {
      recordGateFriction(cwdAbs, { tool: cmd, ruleCode: '*', target, role, outcome: 'pass', module: mod, env });
      return;
    }
    const failedCodes = extractFailedLintRules(cmd, output);
    const { targetHash } = computeTargetDescriptor(cwdAbs, target);
    const { diagHome, filePath } = frictionFilePath(cwdAbs, env);
    if (safeLstat(filePath)) {
      const store = readFrictionStore(filePath, diagHome);
      const prefix = `${cmd}|${targetHash}|`;
      for (const [k, entry] of Object.entries(store.entries)) {
        if (k.startsWith(prefix) && isPlainObject(entry) && Number(entry.consecutiveCount || 0) > 0 && !failedCodes.has(entry.ruleCode)) {
          recordGateFriction(cwdAbs, { tool: cmd, ruleCode: entry.ruleCode, target, role, outcome: 'pass', module: mod, env });
        }
      }
    }
    for (const ruleCode of failedCodes) {
      recordGateFriction(cwdAbs, { tool: cmd, ruleCode, target, role, outcome: 'fail', module: mod, env });
    }
  } catch { /* Silent-Until-Broken */ }
}

function isForbiddenDeliverableEntryName(name, slug) {
  const lower = String(name || '').toLowerCase();
  return Boolean(lower) && (DELIVERABLE_FORBIDDEN_LOWER.has(lower) || lower.endsWith('.style.json') || lower === `.${slug.toLowerCase()}` || lower === '.accept-paper-swarm' || lower === 'optimization-backlog.json' || lower === 'optimization-backlog.md');
}

export function auditDeliverablesHygiene(cwd = process.cwd()) {
  try {
    const cwdAbs = path.resolve(cwd || process.cwd());
    const slug = pluginSlug();
    const candidateRoots = new Set([path.join(cwdAbs, 'deliverables')]);
    const rmObj = safeReadJsonObject(path.join(cwdAbs, 'work', 'blackboard', 'resources-manifest.json'));
    if (rmObj && typeof rmObj.paper_output_root === 'string' && rmObj.paper_output_root.trim()) {
      const customAbs = path.resolve(cwdAbs, rmObj.paper_output_root.trim());
      if (isInsideOrEqualRoot(customAbs, cwdAbs) && customAbs !== cwdAbs) candidateRoots.add(customAbs);
    }
    const violations = new Set();
    const walk = (dirAbs, depth) => {
      if (depth > 12) return;
      const st = safeLstat(dirAbs);
      if (!st || st.isSymbolicLink() || !st.isDirectory()) return;
      for (const entryName of fs.readdirSync(dirAbs)) {
        const childAbs = path.join(dirAbs, entryName);
        if (isForbiddenDeliverableEntryName(entryName, slug)) violations.add(path.relative(cwdAbs, childAbs).replace(/\\/g, '/'));
        const childSt = safeLstat(childAbs);
        if (childSt && !childSt.isSymbolicLink() && childSt.isDirectory()) walk(childAbs, depth + 1);
      }
    };
    for (const r of candidateRoots) walk(r, 0);
    return [...violations].sort();
  } catch { return []; }
}

export function summarizeFriction(cwd = process.cwd(), { env = process.env } = {}) {
  try {
    const { diagHome, filePath } = frictionFilePath(cwd, env);
    if (!safeLstat(filePath)) return [];
    const store = readFrictionStore(filePath, diagHome);
    const list = [];
    for (const item of Object.values(store.entries)) {
      if (!isPlainObject(item)) continue;
      const consecutiveCount = Number.isInteger(item.consecutiveCount) ? item.consecutiveCount : 0;
      const escalated = Boolean(item.escalated);
      if (consecutiveCount <= 0 && !escalated) continue;
      list.push({ tool: String(item.tool || 'unknown-tool'), ruleCode: String(item.ruleCode || 'UNKNOWN_RULE'), fileCategory: String(item.fileCategory || 'default'), consecutiveCount, escalated });
    }
    return list.sort((a, b) => (b.consecutiveCount - a.consecutiveCount) || (Number(b.escalated) - Number(a.escalated)) || `${a.tool}:${a.ruleCode}`.localeCompare(`${b.tool}:${b.ruleCode}`));
  } catch { return []; }
}

export function listProjectIncidents(cwd = process.cwd(), { slug = pluginSlug() } = {}) {
  try {
    const localTarget = resolveProjectDiagnosticsDir(cwd, { slug, forceCreateLocal: false });
    if (!localTarget || !safeLstat(path.join(localTarget.diagDir, 'state.json'))) return [];
    return sortIncidentsDesc(readDiagState(localTarget.diagDir).incidents, readDiagCursor(localTarget.diagDir));
  } catch { return []; }
}

// --- CLI Action Handler: `diagnose <status|latest|backlog|ack|report>` (§3.2, §6.2) ---

function applyAckToDir(dirPath, { fingerprint = '', all = false, targetFingerprints = null }) {
  if (!safeLstat(path.join(dirPath, 'state.json'))) return { ackedCount: 0, cursor: readDiagCursor(dirPath) };
  const state = readDiagState(dirPath);
  const cursor = readDiagCursor(dirPath);
  let ackedCount = 0;
  if (all && !targetFingerprints) {
    for (const inc of Object.values(state.incidents)) if (isIncidentUnread(inc, cursor)) ackedCount++;
    cursor.lastAckedSeq = state.headSeq;
  } else {
    const fps = Array.isArray(targetFingerprints) ? targetFingerprints : fingerprint ? [fingerprint] : [];
    for (const fp of fps) {
      const inc = safeOwnGet(state.incidents, fp);
      if (!isPlainObject(inc)) continue;
      if (isIncidentUnread(inc, cursor)) ackedCount++;
      cursor.ackedFingerprints[fp] = Math.max(Number(cursor.ackedFingerprints[fp] || 0), Number(inc.seq || 0));
    }
  }
  cursor.updatedAt = new Date().toISOString();
  safeAtomicWriteJson(path.join(dirPath, 'cursor.json'), dirPath, cursor);
  return { ackedCount, cursor };
}

export function runDiagnoseAction({
  cwd = process.cwd(), action = 'status', fingerprint = '', all = false, isGlobal = false,
  summary = '', dimension = 'D8', code = '', role = 'coordinator', module = '', severity = '', env = process.env,
} = {}) {
  const act = String(action || 'status').trim().toLowerCase();
  const slug = pluginSlug();
  const cwdAbs = path.resolve(cwd || process.cwd());
  const wsKey = workspaceStateKey(cwdAbs);
  const globalDir = resolveDiagnosticsHome({ env });
  const globalReportPath = path.join(globalDir, 'latest.md');
  const localTarget = resolveProjectDiagnosticsDir(cwdAbs, { slug, forceCreateLocal: false });
  const projectDiagDir = localTarget ? localTarget.diagDir : path.join(cwdAbs, `.${slug}`, 'diagnostics');
  const projectReportPath = path.join(projectDiagDir, 'SWARM_BUG_REPORT.md');

  if (act === 'report') {
    const cleanSummary = String(summary || '').trim();
    if (!cleanSummary) throw new DiagnosticsError('MISSING_BUG_SUMMARY', 'diagnose report requires a non-empty --summary.', 2);
    const dim = dimension ? normalizeDimension(dimension, true) : DIAGNOSTIC_DIMENSIONS.D8;
    if (!dim) throw new DiagnosticsError('INVALID_DIAGNOSTIC_DIMENSION', `Invalid --dimension "${dimension}" (expected D1..D8).`, 2);
    const sev = severity ? normalizeSeverity(severity, dim.defaultSeverity, true) : dim.defaultSeverity;
    if (!sev) throw new DiagnosticsError('INVALID_DIAGNOSTIC_SEVERITY', `Invalid --severity "${severity}" (expected P0, P1, or P2).`, 2);
    const resolvedCode = code ? normalizeIncidentCode(code, dim.code) : dim.id === 'D8' ? 'AGENT_REPORTED_SWARM_BUG' : dim.code;
    const res = recordSwarmDiagnosticIncident(cwdAbs, {
      dimension: dim.id, code: resolvedCode, severity: sev, role: role || 'coordinator',
      module: module || 'plugin/hooks/aps-runtime-cli.mjs:diagnose-report',
      humanSummary: cleanSummary, detail: cleanSummary,
      autoProtectionTaken: '已通过 diagnose report 显式上报架构异常并刷新脱敏工单',
      forceCreateLocal: true, slug, env,
    });
    return { ok: true, action: 'report', recorded: Boolean(res?.recorded), incident: res?.incident || null, projectReportPath: res?.projectReportPath || projectReportPath, globalReportPath: res?.globalReportPath || globalReportPath };
  }

  if (act === 'ack') {
    const cleanFp = String(fingerprint || '').trim().toLowerCase();
    if (!all && !cleanFp) throw new DiagnosticsError('MISSING_ACK_TARGET', 'diagnose ack requires --fingerprint <fp> or --all.', 2);
    let projectAck = { ackedCount: 0, cursor: readDiagCursor(projectDiagDir) };
    let globalAck = { ackedCount: 0, cursor: readDiagCursor(globalDir) };
    if (isGlobal) {
      globalAck = applyAckToDir(globalDir, { fingerprint: cleanFp, all: Boolean(all) });
    } else {
      const localFps = localTarget ? Object.keys(readDiagState(localTarget.diagDir).incidents) : [];
      if (localTarget) projectAck = applyAckToDir(localTarget.diagDir, { fingerprint: cleanFp, all: Boolean(all) });
      if (cleanFp) globalAck = applyAckToDir(globalDir, { fingerprint: cleanFp });
      else if (all) {
        const wsFps = Object.values(readDiagState(globalDir).incidents).filter((inc) => inc?.wsKey === wsKey || localFps.includes(inc?.fingerprint)).map((inc) => inc.fingerprint);
        globalAck = applyAckToDir(globalDir, { targetFingerprints: wsFps });
      }
    }
    return { ok: true, action: 'ack', scope: isGlobal ? 'global' : 'project', all: Boolean(all), fingerprint: cleanFp || null, ackedCount: isGlobal ? globalAck.ackedCount : projectAck.ackedCount || globalAck.ackedCount, cursor: isGlobal ? globalAck.cursor : projectAck.cursor };
  }

  if (act === 'backlog') {
    const jsonPath = path.join(globalDir, 'optimization-backlog.json');
    const mdPath = path.join(globalDir, 'optimization-backlog.md');
    const backlogObj = safeReadJsonObject(jsonPath, globalDir) || { schema: 'aps-optimization-backlog/1', updatedAt: null, items: [] };
    let markdown = '';
    try { if (inspectSafeLeafTargetForRead(mdPath, globalDir)) markdown = fs.readFileSync(mdPath, 'utf8'); } catch { markdown = ''; }
    const items = Array.isArray(backlogObj.items) ? backlogObj.items : [];
    return { ok: true, action: 'backlog', count: items.length, backlogPath: mdPath, backlogJsonPath: jsonPath, backlog: backlogObj, items, markdown };
  }

  if (act === 'latest') {
    try {
      if (isGlobal) {
        const gList = sortIncidentsDesc(readDiagState(globalDir).incidents, readDiagCursor(globalDir));
        const latestInc = [...gList].sort((a, b) => Number(b.seq || 0) - Number(a.seq || 0))[0] || null;
        const exists = inspectSafeLeafTargetForRead(globalReportPath, globalDir);
        return { ok: true, action: 'latest', scope: 'global', exists, reportPath: globalReportPath, incident: latestInc, markdown: exists ? fs.readFileSync(globalReportPath, 'utf8') : '' };
      }
      const pList = localTarget ? listProjectIncidents(cwdAbs, { slug }) : [];
      const latestInc = [...pList].sort((a, b) => Number(b.seq || 0) - Number(a.seq || 0))[0] || null;
      const exists = Boolean(localTarget && inspectSafeLeafTargetForRead(projectReportPath, localTarget.ctrlDir));
      return { ok: true, action: 'latest', scope: 'project', exists, reportPath: projectReportPath, globalReportPath, incident: latestInc, markdown: exists ? fs.readFileSync(projectReportPath, 'utf8') : '' };
    } catch {
      return { ok: true, action: 'latest', scope: isGlobal ? 'global' : 'project', exists: false, reportPath: isGlobal ? globalReportPath : projectReportPath, incident: null, markdown: '' };
    }
  }

  if (act === 'status') {
    const pState = localTarget ? readDiagState(localTarget.diagDir) : { headSeq: 0, incidents: {} };
    const pCursor = localTarget ? readDiagCursor(localTarget.diagDir) : readDiagCursor(projectDiagDir);
    const pList = sortIncidentsDesc(pState.incidents, pCursor);
    const pUnread = pList.filter((i) => i.unread);
    const gState = readDiagState(globalDir);
    const gCursor = readDiagCursor(globalDir);
    const gList = sortIncidentsDesc(gState.incidents, gCursor);
    const gUnread = gList.filter((i) => i.unread);

    const projectSummary = {
      wsKey, totalCount: pList.length, unreadCount: pUnread.length,
      highestSeverity: highestSeverityOf(pUnread.length > 0 ? pUnread : pList), reportPath: projectReportPath,
      hasReport: Boolean(localTarget && inspectSafeLeafTargetForRead(projectReportPath, localTarget.ctrlDir)), cursor: pCursor, incidents: pList,
    };
    const globalSummary = {
      totalCount: gList.length, unreadCount: gUnread.length,
      highestSeverity: highestSeverityOf(gUnread.length > 0 ? gUnread : gList), reportPath: globalReportPath,
      hasReport: inspectSafeLeafTargetForRead(globalReportPath, globalDir), cursor: gCursor, incidents: gList,
    };
    const active = isGlobal ? globalSummary : projectSummary;
    return {
      ok: true, action: 'status', scope: isGlobal ? 'global' : 'project', wsKey,
      hasUnread: active.unreadCount > 0, unreadCount: active.unreadCount, totalCount: active.totalCount,
      highestSeverity: active.highestSeverity, reportPath: active.reportPath, globalReportPath,
      incidents: active.incidents, project: projectSummary, global: globalSummary,
    };
  }

  throw new DiagnosticsError('UNKNOWN_DIAGNOSE_ACTION', `Unknown diagnose action "${action}" (expected status, latest, backlog, ack, or report).`, 2);
}

// --- Install Receipt (`aps-install-receipt/1`) (§3.2, §3.8, Decision K7, v1.8.0 §4.5) ---

function normalizeHexSha(val, minLen = 7, maxLen = 40) {
  const s = typeof val === 'string' ? val.trim().toLowerCase() : '';
  return s.length >= minLen && s.length <= maxLen && /^[0-9a-f]+$/.test(s) ? s : '';
}

function commitsCompatible(shaA, shaB) {
  const a = typeof shaA === 'string' ? shaA.trim().toLowerCase() : '';
  const b = typeof shaB === 'string' ? shaB.trim().toLowerCase() : '';
  if (!a || !b || a === 'unknown' || b === 'unknown') return true;
  if (!/^[0-9a-f]{7,40}$/.test(a) || !/^[0-9a-f]{7,40}$/.test(b)) return a === b;
  return a.length === b.length ? a === b : a.length < b.length ? b.startsWith(a) : a.startsWith(b);
}

export function installReceiptPath({ env = process.env } = {}) { return resolveApsUserHome({ kind: 'receipt', env }); }

export function readInstallReceipt({ env = process.env } = {}) {
  try {
    const filePath = installReceiptPath({ env });
    const parsed = safeReadJsonObject(filePath, path.dirname(filePath));
    if (!parsed || parsed.schema !== INSTALL_RECEIPT_SCHEMA || !isPlainObject(parsed.hosts)) return null;
    const cleanHosts = {};
    for (const h of HOSTS) {
      const rawHost = safeOwnGet(parsed.hosts, h);
      cleanHosts[h] = isPlainObject(rawHost) ? { ...sanitizePlainObject(rawHost), installed: Boolean(rawHost.installed) } : { installed: false };
    }
    const gitCommitSha = normalizeHexSha(parsed.gitCommitSha, 40, 40) || null;
    const gitCommit = typeof parsed.gitCommit === 'string' && parsed.gitCommit.trim() ? parsed.gitCommit.trim() : gitCommitSha ? gitCommitSha.slice(0, 7) : 'unknown';
    return {
      schema: INSTALL_RECEIPT_SCHEMA, version: typeof parsed.version === 'string' ? parsed.version : 'unknown', gitCommit, gitCommitSha,
      remoteUrl: typeof parsed.remoteUrl === 'string' && parsed.remoteUrl.trim() ? parsed.remoteUrl.trim() : null,
      sourceRepoDir: typeof parsed.sourceRepoDir === 'string' && parsed.sourceRepoDir.trim() ? parsed.sourceRepoDir.trim() : null,
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : null, hosts: cleanHosts,
    };
  } catch { return null; }
}

export function mergeInstallReceiptHost({ env = process.env, host, entry, version = '', gitCommit = '', gitCommitSha = '', remoteUrl = '', sourceRepoDir = '' } = {}) {
  const normHost = normalizeHost(host);
  if (!normHost || !HOSTS.includes(normHost)) throw new DiagnosticsError('INVALID_RECEIPT_HOST', `Invalid host "${host}" for install receipt (expected one of: ${HOSTS.join(', ')}).`, 2);
  if (!isPlainObject(entry)) throw new DiagnosticsError('INVALID_RECEIPT_ENTRY', 'mergeInstallReceiptHost requires a plain object entry.', 2);
  const filePath = installReceiptPath({ env });
  const safety = inspectSafeLeafTarget(filePath, path.dirname(filePath));
  if (!safety.ok) throw new DiagnosticsError('RECEIPT_SYMLINK_FORBIDDEN', `Unsafe install receipt target (${safety.reason}).`, 2);

  const existing = readInstallReceipt({ env });
  const bundleInfo = readBundleOrPluginInfo();
  const nowIso = new Date().toISOString();
  const resolvedVersion = (typeof version === 'string' && version.trim()) || (typeof entry.version === 'string' && entry.version.trim()) || existing?.version || bundleInfo.version;
  const explicitCommit = (typeof gitCommit === 'string' && gitCommit.trim()) || (typeof entry.gitCommit === 'string' && entry.gitCommit.trim()) || '';
  const explicitSha = normalizeHexSha(gitCommitSha, 40, 40) || normalizeHexSha(entry.gitCommitSha, 40, 40) || normalizeHexSha(explicitCommit, 40, 40) || '';
  const fallbackRef = explicitCommit || existing?.gitCommit || '';
  const resolvedSha = explicitSha || (existing?.gitCommitSha && commitsCompatible(fallbackRef, existing.gitCommitSha) ? existing.gitCommitSha : null) || (bundleInfo.gitCommitSha && commitsCompatible(fallbackRef, bundleInfo.gitCommitSha) ? bundleInfo.gitCommitSha : null);
  const resolvedCommit = explicitCommit || (resolvedSha ? resolvedSha.slice(0, 7) : existing?.gitCommit || bundleInfo.gitCommit);
  const resolvedRemoteUrl = (typeof remoteUrl === 'string' && remoteUrl.trim()) || (typeof entry.remoteUrl === 'string' && entry.remoteUrl.trim()) || existing?.remoteUrl || null;
  const resolvedSourceRepoDir = (typeof sourceRepoDir === 'string' && sourceRepoDir.trim()) || (typeof entry.sourceRepoDir === 'string' && entry.sourceRepoDir.trim()) || existing?.sourceRepoDir || null;

  const mergedHosts = {};
  for (const h of HOSTS) mergedHosts[h] = isPlainObject(existing?.hosts?.[h]) ? { ...existing.hosts[h] } : { installed: false };
  const sanitizedEntry = sanitizePlainObject(entry);
  const entrySha = normalizeHexSha(sanitizedEntry.gitCommitSha, 40, 40) || resolvedSha;
  const entryCommit = typeof sanitizedEntry.gitCommit === 'string' && sanitizedEntry.gitCommit.trim() ? sanitizedEntry.gitCommit.trim() : entrySha ? entrySha.slice(0, 7) : resolvedCommit;
  mergedHosts[normHost] = sanitizedEntry.installed
    ? {
        ...sanitizedEntry, installed: true,
        version: typeof sanitizedEntry.version === 'string' && sanitizedEntry.version.trim() ? sanitizedEntry.version.trim() : resolvedVersion,
        gitCommit: entryCommit, gitCommitSha: entrySha,
        ...(resolvedRemoteUrl ? { remoteUrl: typeof sanitizedEntry.remoteUrl === 'string' && sanitizedEntry.remoteUrl.trim() ? sanitizedEntry.remoteUrl.trim() : resolvedRemoteUrl } : {}),
        ...(resolvedSourceRepoDir ? { sourceRepoDir: typeof sanitizedEntry.sourceRepoDir === 'string' && sanitizedEntry.sourceRepoDir.trim() ? sanitizedEntry.sourceRepoDir.trim() : resolvedSourceRepoDir } : {}),
        updatedAt: typeof sanitizedEntry.updatedAt === 'string' ? sanitizedEntry.updatedAt : nowIso,
      }
    : { installed: false, updatedAt: typeof sanitizedEntry.updatedAt === 'string' ? sanitizedEntry.updatedAt : nowIso };

  const merged = { schema: INSTALL_RECEIPT_SCHEMA, version: resolvedVersion, gitCommit: resolvedCommit, gitCommitSha: resolvedSha, remoteUrl: resolvedRemoteUrl, sourceRepoDir: resolvedSourceRepoDir, updatedAt: nowIso, hosts: mergedHosts };
  atomicWriteJson(safety.targetAbs, merged);
  return merged;
}

// --- Pre-Flight `< 200 ms` 0-Subprocess Multi-Host Doctor (`runDoctorChecks`) (§3.7) ---

function expandLeadingTilde(rawPath, env) {
  const s = String(rawPath || '').trim();
  if (!s) return '';
  const home = env?.USERPROFILE || env?.HOME || homeDir();
  return s === '~' ? home : s.startsWith('~/') || s.startsWith('~\\') ? path.join(home, s.slice(2)) : s;
}

function probeRecordedHostBundle(recordedPath, slug, env) {
  const absDir = path.resolve(expandLeadingTilde(recordedPath, env));
  if (!fs.existsSync(absDir)) return { exists: false, foundAny: false, version: '', gitCommit: '' };
  const relCandidates = [
    ['aps-bundle.json'], ['plugin.json'], ['.claude-plugin', 'plugin.json'], ['gemini-extension.json'],
    [slug, 'aps-bundle.json'], [slug, 'plugin.json'], [slug, '.claude-plugin', 'plugin.json'], [slug, 'gemini-extension.json'],
    ['plugins', slug, 'aps-bundle.json'], ['plugins', slug, 'plugin.json'], ['.claude-plugin', 'marketplace.json'],
  ];
  let version = '';
  let gitCommit = '';
  let foundAny = false;
  for (const segs of relCandidates) {
    const obj = safeReadJsonObject(path.join(absDir, ...segs));
    if (!obj) continue;
    foundAny = true;
    if (!version) {
      if (typeof obj.version === 'string' && obj.version.trim()) version = obj.version.trim();
      else if (Array.isArray(obj.plugins) && typeof obj.plugins[0]?.version === 'string') version = obj.plugins[0].version.trim();
    }
    const sha40 = normalizeHexSha(obj.gitCommitSha, 40, 40);
    if (sha40 && gitCommit.length < 40) gitCommit = sha40;
    else if (!gitCommit && typeof obj.gitCommit === 'string' && obj.gitCommit.trim()) gitCommit = obj.gitCommit.trim();
  }
  return { exists: true, foundAny, version, gitCommit };
}

function checkHostVersionTear({ env, slug, effectiveVersion, effectiveCommit, probes = {} }) {
  const receipt = readInstallReceipt({ env });
  let discovered = null;
  try {
    discovered = typeof probes?.hostDiscovery === 'function' ? probes.hostDiscovery() : isPlainObject(probes?.hostDiscovery) ? probes.hostDiscovery : null;
  } catch { discovered = null; }
  const diskHosts = HOSTS.filter((h) => discovered?.[h]?.installedOnDisk === true);
  if (!receipt && diskHosts.length === 0) {
    return { id: 'HOST_VERSION_TEAR', status: 'WARN', detail: 'NO_INSTALL_RECEIPT: 未检测到安装回执 install-receipt.json（首次运行或仅工作区安装）。' };
  }
  const installedHosts = receipt ? HOSTS.filter((h) => receipt.hosts?.[h]?.installed === true) : [];
  if (receipt && installedHosts.length === 0 && diskHosts.length === 0) {
    return { id: 'HOST_VERSION_TEAR', status: 'PASS', detail: '安装回执中当前无已标记安装的全局宿主。' };
  }

  const tornHosts = new Set();
  const reasons = [];
  const seenCommits = new Map();
  for (const h of installedHosts) {
    const entry = receipt.hosts[h] || {};
    const recVer = typeof entry.version === 'string' ? entry.version.trim() : '';
    const recCommit = normalizeHexSha(entry.gitCommitSha, 40, 40) || (typeof entry.gitCommit === 'string' ? entry.gitCommit.trim() : '');
    if (effectiveVersion && effectiveVersion !== 'unknown' && recVer && recVer !== effectiveVersion) {
      tornHosts.add(h); reasons.push(`${h} 回执版本 (${recVer}) != 当前版本 (${effectiveVersion})`);
    }
    if (recCommit && recCommit !== 'unknown') {
      seenCommits.set(h, recCommit);
      if (effectiveCommit && effectiveCommit !== 'unknown' && !commitsCompatible(recCommit, effectiveCommit)) {
        tornHosts.add(h); reasons.push(`${h} 回执 gitCommit (${recCommit}) != 当前 (${effectiveCommit})`);
      }
    }
    const recPath = entry.targetPath || entry.stagingPath || '';
    if (typeof recPath === 'string' && recPath.trim()) {
      const probed = probeRecordedHostBundle(recPath, slug, env);
      if (!probed.exists) { tornHosts.add(h); reasons.push(`${h} 已安装目录缺失`); }
      else if (!probed.foundAny) { tornHosts.add(h); reasons.push(`${h} 已安装目录缺少 plugin.json / aps-bundle.json`); }
      else {
        if (effectiveVersion && effectiveVersion !== 'unknown' && probed.version && probed.version !== effectiveVersion) {
          tornHosts.add(h); reasons.push(`${h} 落盘版本 (${probed.version}) != 当前版本 (${effectiveVersion})`);
        } else if (recVer && probed.version && probed.version !== recVer) {
          tornHosts.add(h); reasons.push(`${h} 落盘版本 (${probed.version}) != 回执版本 (${recVer})`);
        }
        if (probed.gitCommit && probed.gitCommit !== 'unknown') {
          if (recCommit && recCommit !== 'unknown' && !commitsCompatible(recCommit, probed.gitCommit)) {
            tornHosts.add(h); reasons.push(`${h} 落盘 gitCommit (${probed.gitCommit}) != 回执 (${recCommit})`);
          }
          const prevSeen = seenCommits.get(h) || '';
          seenCommits.set(h, probed.gitCommit.length > prevSeen.length ? probed.gitCommit : prevSeen || probed.gitCommit);
          if (effectiveCommit && effectiveCommit !== 'unknown' && !commitsCompatible(probed.gitCommit, effectiveCommit)) {
            tornHosts.add(h); reasons.push(`${h} 落盘 gitCommit (${probed.gitCommit}) != 当前 (${effectiveCommit})`);
          }
        }
      }
    }
  }
  const commitEntries = [...seenCommits.entries()];
  let hasCommitTear = false;
  for (let i = 0; i < commitEntries.length && !hasCommitTear; i++) {
    for (let j = i + 1; j < commitEntries.length; j++) {
      if (!commitsCompatible(commitEntries[i][1], commitEntries[j][1])) { hasCommitTear = true; break; }
    }
  }
  if (hasCommitTear) {
    for (const [h, c] of commitEntries) {
      if (!effectiveCommit || effectiveCommit === 'unknown' || !commitsCompatible(c, effectiveCommit)) tornHosts.add(h);
    }
    if (tornHosts.size === 0 && commitEntries.length > 0) tornHosts.add(commitEntries[0][0]);
    reasons.push(`已安装宿主间 gitCommit 不一致 (${commitEntries.map(([h, c]) => `${h}:${c}`).join(', ')})`);
  }
  for (const h of diskHosts) {
    const info = discovered[h] || {};
    const diskVers = Array.isArray(info.versions) ? info.versions.filter((v) => typeof v === 'string' && v.trim()) : [];
    const cacheDirs = Array.isArray(info.cacheVersionDirs) ? info.cacheVersionDirs : [];
    if (!receipt || receipt.hosts?.[h]?.installed !== true) {
      tornHosts.add(h); reasons.push(`${h} 磁盘存在全局安装但安装回执未登记 installed: true`);
    }
    if (info.multiVersionCache === true) {
      tornHosts.add(h); reasons.push(`${h} 存在多版本缓存并存 (${cacheDirs.map((d) => path.basename(d)).join(', ')})`);
    }
    if (effectiveVersion && effectiveVersion !== 'unknown' && diskVers.some((v) => v !== effectiveVersion)) {
      tornHosts.add(h); reasons.push(`${h} 磁盘落盘版本 (${diskVers.join(', ')}) != 当前版本 (${effectiveVersion})`);
    }
  }
  if (tornHosts.size > 0) {
    const ordered = HOSTS.filter((h) => tornHosts.has(h));
    return { id: 'HOST_VERSION_TEAR', status: 'FAIL', detail: `HOST_VERSION_TEAR: ${reasons.join('；')}`, fix: ordered.map((h) => `node scripts/install.mjs --host ${h} --force-reinstall`).join(' && ') };
  }
  const active = HOSTS.filter((h) => installedHosts.includes(h) || diskHosts.includes(h));
  return { id: 'HOST_VERSION_TEAR', status: 'PASS', detail: `已安装宿主 (${active.join(', ')}) 版本与回执一致 (v${effectiveVersion})。` };
}

function checkHookConnectivity(probes) {
  if (typeof probes?.hookProbe !== 'function') return { id: 'HOOK_CONNECTIVITY', status: 'WARN', detail: '未注入进程内 Hook 探针（hookProbe）。' };
  const t0 = performance.now();
  try {
    const res = probes.hookProbe();
    const ms = typeof res?.ms === 'number' && Number.isFinite(res.ms) ? res.ms : performance.now() - t0;
    if (!res || res.ok !== true) return { id: 'HOOK_CONNECTIVITY', status: 'FAIL', detail: `Hook 空载探针返回失败 (${redactManuscriptDiagnosticText(res?.detail || 'ok=false', 160)})。`, fix: 'node scripts/validate-plugin.mjs' };
    if (ms > 50) return { id: 'HOOK_CONNECTIVITY', status: 'WARN', detail: `Hook 空载放行耗时偏高 (${ms.toFixed(1)} ms > 50 ms)。` };
    return { id: 'HOOK_CONNECTIVITY', status: 'PASS', detail: `Hook 空载放行连通正常 (${ms.toFixed(2)} ms)。` };
  } catch (err) {
    return { id: 'HOOK_CONNECTIVITY', status: 'FAIL', detail: `Hook 探针抛出异常：${redactManuscriptDiagnosticText(err?.message || String(err), 160)}`, fix: 'node scripts/validate-plugin.mjs' };
  }
}

function checkResponseTemplateSha256(pluginRootDir) {
  const tplDir = path.join(path.resolve(pluginRootDir), 'assets', 'templates', 'response-letter');
  const manifest = safeReadJsonObject(path.join(tplDir, 'template-manifest.json'));
  const expectedSha = typeof manifest?.stySha256 === 'string' ? manifest.stySha256.trim().toLowerCase() : '';
  const styPath = path.join(tplDir, 'response-template.sty');
  const stySt = safeLstat(styPath);
  if (!expectedSha || !stySt || stySt.isSymbolicLink() || !stySt.isFile()) {
    return { id: 'RESPONSE_TEMPLATE_SHA256', status: 'FAIL', detail: '缺少 response-template.sty 或 template-manifest.json。', fix: 'git checkout -- plugin/assets/templates/response-letter/' };
  }
  const actualSha = crypto.createHash('sha256').update(fs.readFileSync(styPath)).digest('hex').toLowerCase();
  if (actualSha !== expectedSha) {
    return { id: 'RESPONSE_TEMPLATE_SHA256', status: 'FAIL', detail: `response-template.sty SHA-256 校验失败 (${actualSha.slice(0, 12)} != ${expectedSha.slice(0, 12)})。`, fix: 'git checkout -- plugin/assets/templates/response-letter/response-template.sty' };
  }
  return { id: 'RESPONSE_TEMPLATE_SHA256', status: 'PASS', detail: `response-template.sty SHA-256 完整一致 (${actualSha.slice(0, 12)})。` };
}

function findExecutableOnPath(binName, pathDirs, pathExts) {
  for (const dir of pathDirs) {
    if (!dir) continue;
    for (const ext of pathExts) {
      try { if (fs.existsSync(path.join(dir, `${binName}${ext}`))) return true; } catch { /* ignore */ }
    }
  }
  return false;
}

function checkTexToolchain(env) {
  const rawPath = String(env?.PATH || env?.Path || process.env.PATH || '');
  const pathDirs = rawPath.split(path.delimiter).map((d) => d.trim().replace(/^"(.*)"$/, '$1')).filter(Boolean);
  const pathExts = process.platform === 'win32'
    ? Array.from(new Set(String(env?.PATHEXT || process.env.PATHEXT || '.EXE;.CMD;.BAT;.COM').split(';').map((e) => e.trim().toLowerCase()).filter(Boolean).concat(['.exe', '.cmd', '.bat', ''])))
    : [''];
  const texTools = ['xelatex', 'pdflatex', 'bibtex', 'latexmk'];
  const missingTex = texTools.filter((b) => !findExecutableOnPath(b, pathDirs, pathExts));
  const foundRenderers = [
    ...(findExecutableOnPath('pdftoppm', pathDirs, pathExts) ? ['pdftoppm'] : []),
    ...(findExecutableOnPath('python', pathDirs, pathExts) || findExecutableOnPath('python3', pathDirs, pathExts) ? ['python'] : []),
    ...(findExecutableOnPath('magick', pathDirs, pathExts) ? ['magick'] : []),
  ];
  if (missingTex.length > 0 || foundRenderers.length === 0) {
    const parts = [];
    if (missingTex.length > 0) parts.push(`缺少 TeX 工具: ${missingTex.join(', ')}`);
    if (foundRenderers.length === 0) parts.push('缺少 PDF 渲染辅助工具 (pdftoppm / python / magick)');
    return { id: 'TEX_TOOLCHAIN', status: 'WARN', detail: parts.join('；'), fix: '如需 PDF 编译与版面几何检查，请安装 TeX Live / MiKTeX 及 Poppler (pdftoppm) 或 Python PyMuPDF。' };
  }
  return { id: 'TEX_TOOLCHAIN', status: 'PASS', detail: `TeX 工具链齐全 (${texTools.join(', ')})；可用 PDF 辅助工具 (${foundRenderers.join(', ')})。` };
}

function fallbackStylesHealthScan(cwd, env) {
  const dirs = [resolveApsUserHome({ kind: 'styles', env }), path.join(path.resolve(cwd || process.cwd()), 'inputs', 'author-styles')];
  let total = 0;
  const invalid = [];
  for (const dir of dirs) {
    const st = safeLstat(dir);
    if (!st || st.isSymbolicLink() || !st.isDirectory()) continue;
    for (const file of fs.readdirSync(dir)) {
      if (!file.endsWith('.style.json')) continue;
      total++;
      const obj = safeReadJsonObject(path.join(dir, file), dir);
      if (!obj || obj.schema !== 'aps-style-profile/1' || !Array.isArray(obj.rules) || obj.rules.length > 15) {
        invalid.push({ file, codes: ['INVALID_STYLE_SCHEMA'] });
      }
    }
  }
  return { ok: invalid.length === 0, total, invalid };
}

function checkStylesHealthProbe(cwd, env, probes) {
  try {
    const res = typeof probes?.stylesHealth === 'function' ? probes.stylesHealth() : fallbackStylesHealthScan(cwd, env);
    const invalid = Array.isArray(res?.invalid) ? res.invalid : [];
    if (!res || res.ok === false || invalid.length > 0) {
      const names = invalid.map((item) => item?.file || 'unknown.style.json').slice(0, 8).join(', ');
      return { id: 'STYLES_HEALTH', status: 'WARN', detail: `发现 ${invalid.length || 1} 个非法或损坏风格包 (${names || 'invalid'})。`, fix: '运行 node plugin/hooks/aps-runtime-cli.mjs style list --json 查看损坏文件并修复或删除。' };
    }
    return { id: 'STYLES_HEALTH', status: 'PASS', detail: `风格包健康（共 ${Number(res.total || 0)} 套，0 损坏）。` };
  } catch (err) {
    return { id: 'STYLES_HEALTH', status: 'WARN', detail: `风格包健康检查异常：${redactManuscriptDiagnosticText(err?.message || String(err), 140)}` };
  }
}

function isDirChainWritableWithoutCreating(targetDir) {
  let cur = path.resolve(targetDir);
  while (cur && cur !== path.dirname(cur)) {
    const st = safeLstat(cur);
    if (st) {
      if (st.isSymbolicLink() || !st.isDirectory() || (st.mode & 0o222) === 0) return false;
      try { fs.accessSync(cur, fs.constants.W_OK); return true; } catch { return false; }
    }
    cur = path.dirname(cur);
  }
  return false;
}

function checkDiagnosticsHealth(cwd, env) {
  const diagHome = resolveDiagnosticsHome({ env });
  const writable = isDirChainWritableWithoutCreating(diagHome);
  const statusRes = runDiagnoseAction({ cwd, action: 'status', env });
  const backlogRes = runDiagnoseAction({ cwd, action: 'backlog', env });
  const unreadTotal = Math.max(Number(statusRes.project?.unreadCount || 0), Number(statusRes.global?.unreadCount || 0));
  const backlogCount = Number(backlogRes.count || 0);
  if (!writable) return { id: 'DIAGNOSTICS_HEALTH', status: 'WARN', detail: `诊断主目录不可写或存在软链 (unread=${unreadTotal}, backlog=${backlogCount})。` };
  if (unreadTotal > 0) return { id: 'DIAGNOSTICS_HEALTH', status: 'WARN', detail: `存在 ${unreadTotal} 条未读架构异常诊断单 (backlog=${backlogCount})。`, fix: 'node plugin/hooks/aps-runtime-cli.mjs diagnose latest' };
  return { id: 'DIAGNOSTICS_HEALTH', status: 'PASS', detail: `诊断目录可写，未读异常 0 条，架构优化待办池 ${backlogCount} 条。` };
}

function fallbackSelfUpdateCacheProbe(env, effectiveVersion, effectiveCommit) {
  const receipt = readInstallReceipt({ env });
  const apsRoot = resolveApsUserHome({ kind: 'root', env });
  const stateObj = safeReadJsonObject(path.join(apsRoot, 'update-state.json'), apsRoot);
  const ver = (receipt?.version && receipt.version !== 'unknown' ? receipt.version : effectiveVersion) || 'unknown';
  const localSha = receipt?.gitCommitSha || (receipt?.gitCommit && receipt.gitCommit !== 'unknown' ? receipt.gitCommit : '') || (effectiveCommit && effectiveCommit !== 'unknown' ? effectiveCommit : '') || normalizeHexSha(stateObj?.installedCommitSha) || null;
  if (!stateObj || stateObj.schema !== 'aps-update-state/1') {
    return { id: 'SELF_UPDATE_CACHE', status: 'PASS', state: 'UNCHECKED', detail: `UNCHECKED: 本地尚未生成更新检查缓存 (v${ver}${localSha ? ` · ${localSha.slice(0, 7)}` : ''})。` };
  }
  const remoteSha = normalizeHexSha(stateObj.remoteCommitSha) || null;
  const snoozedSha = normalizeHexSha(stateObj.snoozedCommitSha) || null;
  const checkedAt = typeof stateObj.checkedAt === 'string' && stateObj.checkedAt.trim() ? stateObj.checkedAt.trim() : null;
  const isSnoozed = Boolean(remoteSha && snoozedSha && (remoteSha === snoozedSha || remoteSha.startsWith(snoozedSha)));
  const state = stateObj.lastCheckFailed === true ? 'OFFLINE_BACKOFF' : stateObj.aheadOfRemote === true ? 'AHEAD_OF_REMOTE' : localSha && remoteSha && commitsCompatible(localSha, remoteSha) ? 'UP_TO_DATE' : isSnoozed ? 'SNOOZED' : stateObj.updateAvailable === true ? 'UPDATE_CACHED' : remoteSha ? 'UP_TO_DATE' : 'UNCHECKED';
  const status = state === 'UPDATE_CACHED' ? 'WARN' : 'PASS';
  const detail = `${state}: v${ver}${localSha ? ` (${localSha.slice(0, 7)})` : ''}${remoteSha ? ` -> ${remoteSha.slice(0, 7)}` : ''}${checkedAt ? ` @ ${checkedAt}` : ''}`;
  return status === 'WARN' ? { id: 'SELF_UPDATE_CACHE', status, state, detail, fix: 'node plugin/hooks/aps-runtime-cli.mjs update upgrade' } : { id: 'SELF_UPDATE_CACHE', status, state, detail };
}

function checkSelfUpdateCacheProbe(env, effectiveVersion, effectiveCommit, probes) {
  try {
    const res = typeof probes?.selfUpdateCache === 'function' ? probes.selfUpdateCache() : null;
    if (isPlainObject(res)) {
      const status = res.status === 'WARN' ? 'WARN' : 'PASS';
      const state = typeof res.state === 'string' && res.state.trim() ? res.state.trim() : status === 'WARN' ? 'UPDATE_CACHED' : 'UNCHECKED';
      const rawDetail = String(res.detail || res.summaryLine || state);
      const detail = rawDetail.includes(state) ? rawDetail : `${state}: ${rawDetail}`;
      return status === 'WARN' ? { id: 'SELF_UPDATE_CACHE', status, state, detail, fix: String(res.fix || 'node plugin/hooks/aps-runtime-cli.mjs update upgrade') } : { id: 'SELF_UPDATE_CACHE', status, state, detail };
    }
    return fallbackSelfUpdateCacheProbe(env, effectiveVersion, effectiveCommit);
  } catch (err) {
    return { id: 'SELF_UPDATE_CACHE', status: 'PASS', state: 'UNCHECKED', detail: `UNCHECKED: ${redactManuscriptDiagnosticText(err?.message || String(err), 120)}` };
  }
}

export function runDoctorChecks({ cwd = process.cwd(), env = process.env, pluginRootDir = pluginRoot(), currentVersion = '', currentGitCommit = '', probes = {} } = {}) {
  const t0 = performance.now();
  const mode = apsHomeMode({ env });
  try {
    const slug = pluginSlug();
    const bundleInfo = readBundleOrPluginInfo(pluginRootDir);
    const effectiveVersion = (typeof currentVersion === 'string' && currentVersion.trim()) || bundleInfo.version;
    const effectiveCommit = (typeof currentGitCommit === 'string' && currentGitCommit.trim()) || bundleInfo.gitCommitSha || bundleInfo.gitCommit;
    const checks = [
      checkHostVersionTear({ env, slug, effectiveVersion, effectiveCommit, probes }), checkHookConnectivity(probes),
      checkResponseTemplateSha256(pluginRootDir), checkTexToolchain(env), checkStylesHealthProbe(cwd, env, probes),
      checkDiagnosticsHealth(cwd, env), checkSelfUpdateCacheProbe(env, effectiveVersion, effectiveCommit, probes),
    ];
    return { ok: checks.every((c) => c.status !== 'FAIL'), durationMs: Number((performance.now() - t0).toFixed(2)), mode, checks };
  } catch (err) {
    return { ok: false, durationMs: Number((performance.now() - t0).toFixed(2)), mode, checks: [{ id: 'DOCTOR_INTERNAL', status: 'FAIL', detail: redactManuscriptDiagnosticText(err?.message || String(err), 200) }] };
  }
}
