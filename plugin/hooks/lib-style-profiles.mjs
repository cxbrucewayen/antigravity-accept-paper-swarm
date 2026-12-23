/**
 * Pluggable multi-author personal writing style profile engine (`v1.7.0`).
 * Layering contract (arch §1.2 R3): imports ONLY `node:*`, `./lib-swarm-scope.mjs`,
 * `./core/host-profile.mjs`, and `./core/run-state.mjs`.
 */
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {
  ACTIVE_STYLE_JSON_REL, ACTIVE_STYLE_MD_REL, FORBIDDEN_OBJECT_KEYS,
  atomicWriteFile, atomicWriteJson, baseShardRole, hasWindowsAdsStream, homeDir, isPlainObject,
} from './lib-swarm-scope.mjs';
import { resolveApsUserHome } from './core/host-profile.mjs';
import { sealLedgerWrite } from './core/run-state.mjs';

export const STYLE_SCHEMA = 'aps-style-profile/1';
export const ACTIVE_STYLE_SCHEMA = 'aps-active-style/1';
export const STYLE_SCOPES = Object.freeze(['prose', 'figure-table', 'structure-rigor', 'rebuttal']);
export const STYLE_RULE_MAX_CHARS = 90;
export const STYLE_MAX_RULES = 15;
export const STYLE_SNAPSHOT_KEEP = 20;
export const STYLE_IMPORT_MAX_BYTES = 64 * 1024;
export const STYLE_ID_RE = /^[a-z0-9][a-z0-9_-]{1,47}$/;
export const RESERVED_STYLE_IDS = Object.freeze([
  'none', 'default', 'index', 'snapshots', '__proto__', 'constructor', 'prototype',
]);

export const STYLE_SCOPE_ROLE_MATRIX = Object.freeze({
  'style-builder': Object.freeze(['prose', 'figure-table', 'structure-rigor']),
  'style-checker': Object.freeze(['prose', 'figure-table', 'structure-rigor']),
  'outline-planner': Object.freeze(['prose', 'figure-table', 'structure-rigor']),
  'draft-writer': Object.freeze(['prose', 'figure-table', 'structure-rigor']),
  'draft-checker': Object.freeze(['prose', 'figure-table', 'structure-rigor']),
  'paper-reviser': Object.freeze(['prose', 'figure-table', 'structure-rigor', 'rebuttal']),
  'revision-checker': Object.freeze(['prose', 'figure-table', 'structure-rigor', 'rebuttal']),
  'latex-typesetter': Object.freeze(['figure-table', 'rebuttal']),
  'latex-checker': Object.freeze(['figure-table', 'rebuttal']),
  'sim-critic': Object.freeze(['structure-rigor']),
  'critic-checker': Object.freeze(['structure-rigor', 'rebuttal']),
  'deai-checker': Object.freeze(['prose', 'figure-table']),
});

export class StyleProfileError extends Error {
  constructor(code, message, exitCode = 1, details = {}) {
    super(message);
    this.name = 'StyleProfileError';
    this.code = String(code || 'STYLE_PROFILE_ERROR');
    this.exitCode = Number.isInteger(exitCode) ? exitCode : 1;
    this.details = isPlainObject(details) ? details : {};
  }
}

const STYLES_INDEX_SCHEMA = 'aps-styles-index/1';
const STYLE_LABEL_MAX_CHARS = 60;
const STYLE_DESC_MAX_CHARS = 240;
const STYLE_SIMILARITY_THRESHOLD = 0.45;
const PROJECT_STYLES_REL_SEGMENTS = Object.freeze(['inputs', 'author-styles']);
const WIN_RESERVED_DEVICE_RE = /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\..*)?$/i;
const SNAPSHOT_FILE_RE = /^gen-(\d{3,6})\.style\.json$/;

function todayIsoDate() {
  return new Date().toISOString().slice(0, 10);
}

function hasForbiddenOwnKeys(value, depth = 0) {
  if (depth > 8 || !value || typeof value !== 'object') return false;
  if (Array.isArray(value)) return value.some((item) => hasForbiddenOwnKeys(item, depth + 1));
  for (const key of Object.getOwnPropertyNames(value)) {
    if (FORBIDDEN_OBJECT_KEYS.has(key) || hasForbiddenOwnKeys(value[key], depth + 1)) return true;
  }
  return false;
}

function isReservedDeviceSegment(seg) {
  return typeof seg === 'string' && WIN_RESERVED_DEVICE_RE.test(seg.trim());
}

function assertNoNullOrAdsOrDevice(rawPath, resolvedPath = '') {
  const raw = String(rawPath ?? '');
  const res = String(resolvedPath ?? '');
  if (!raw.trim()) throw new StyleProfileError('STYLE_INVALID_ARGS', 'Path argument must be a non-empty string.', 2);
  if (raw.includes('\0') || res.includes('\0')) {
    throw new StyleProfileError('STYLE_UNSAFE_PATH', 'NUL byte in file path is forbidden.', 2);
  }
  if (hasWindowsAdsStream(raw, res)) {
    throw new StyleProfileError('STYLE_UNSAFE_PATH', 'NTFS Alternate Data Stream path syntax is forbidden.', 2);
  }
  for (const candidate of [raw, res]) {
    if (!candidate) continue;
    const stripped = candidate.replace(/^\\\\\?\\/, '').replace(/^[a-zA-Z]:/, '');
    for (const seg of stripped.split(/[\\/]+/).filter(Boolean)) {
      if (isReservedDeviceSegment(seg)) {
        throw new StyleProfileError('STYLE_UNSAFE_PATH', 'Reserved device name in path is forbidden.', 2);
      }
    }
  }
}

function safeLstat(targetPath) {
  try {
    return fs.lstatSync(targetPath);
  } catch (err) {
    if (err && (err.code === 'ENOENT' || err.code === 'ENOTDIR')) return null;
    throw err;
  }
}

function realpathNormalized(p) {
  const real = (fs.realpathSync.native || fs.realpathSync)(p).replace(/[\\/]+$/, '');
  return process.platform === 'win32' ? real.toLowerCase() : real;
}

function isReparseJump(parentRealNorm, childPath, childName) {
  if (!parentRealNorm) return false;
  try {
    const expected = path.join(parentRealNorm, childName).replace(/[\\/]+$/, '');
    const expNorm = process.platform === 'win32' ? expected.toLowerCase() : expected;
    return realpathNormalized(childPath) !== expNorm;
  } catch {
    return false;
  }
}

function resolveInsideCwd(cwd, targetPath) {
  const wsAbs = path.resolve(cwd || process.cwd());
  assertNoNullOrAdsOrDevice(targetPath);
  const abs = path.resolve(wsAbs, targetPath);
  assertNoNullOrAdsOrDevice(targetPath, abs);
  const rel = path.relative(wsAbs, abs);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) {
    throw new StyleProfileError('STYLE_PATH_OUTSIDE_CWD', 'Target path must stay strictly inside --cwd.', 2);
  }
  return abs;
}

function assertSafeLeafWrite(absPath, rootAbs, rawPath = absPath) {
  const resolvedRoot = path.resolve(rootAbs);
  const resolvedLeaf = path.resolve(absPath);
  assertNoNullOrAdsOrDevice(rawPath, resolvedLeaf);
  const rel = path.relative(resolvedRoot, resolvedLeaf);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) {
    throw new StyleProfileError('STYLE_PATH_OUTSIDE_CWD', 'Write target escaped allowed root directory.', 2);
  }
  const rootSt = safeLstat(resolvedRoot);
  if (rootSt) {
    if (rootSt.isSymbolicLink()) throw new StyleProfileError('STYLE_SYMLINK_FORBIDDEN', 'Root directory must not be a symlink.', 2);
    if (!rootSt.isDirectory()) throw new StyleProfileError('STYLE_UNSAFE_PATH', 'Root path exists and is not a directory.', 2);
  }
  const segs = rel.split(path.sep).filter(Boolean);
  let cur = resolvedRoot;
  let curRealNorm = rootSt ? realpathNormalized(resolvedRoot) : '';
  for (let i = 0; i < segs.length; i++) {
    const seg = segs[i];
    if (isReservedDeviceSegment(seg)) throw new StyleProfileError('STYLE_UNSAFE_PATH', 'Reserved device name in path is forbidden.', 2);
    cur = path.join(cur, seg);
    const st = safeLstat(cur);
    if (!st) {
      curRealNorm = '';
      continue;
    }
    if (st.isSymbolicLink()) throw new StyleProfileError('STYLE_SYMLINK_FORBIDDEN', 'Symbolic links are forbidden in style paths.', 2);
    if (i < segs.length - 1) {
      if (!st.isDirectory()) throw new StyleProfileError('STYLE_UNSAFE_PATH', 'Intermediate path segment is not a directory.', 2);
      if (isReparseJump(curRealNorm, cur, seg)) {
        throw new StyleProfileError('STYLE_SYMLINK_FORBIDDEN', 'Directory junction is forbidden in style paths.', 2);
      }
      curRealNorm = realpathNormalized(cur);
    } else if (!st.isFile()) {
      throw new StyleProfileError('STYLE_UNSAFE_PATH', 'Target path exists and is not a regular file.', 2);
    }
  }
}

function assertSafeStyleImportFile(inPath, cwd) {
  if (typeof inPath !== 'string' || !inPath.trim()) {
    throw new StyleProfileError('STYLE_INVALID_ARGS', '--in <file> path is required.', 2);
  }
  const baseDir = path.resolve(cwd || process.cwd());
  const absIn = path.resolve(baseDir, inPath);
  assertNoNullOrAdsOrDevice(inPath, absIn);
  const st = safeLstat(absIn);
  if (!st) throw new StyleProfileError('STYLE_IMPORT_NOT_FOUND', 'Style import file does not exist.', 2);
  if (st.isSymbolicLink()) throw new StyleProfileError('STYLE_SYMLINK_FORBIDDEN', 'Symbolic link style import is forbidden.', 2);
  if (!st.isFile()) throw new StyleProfileError('STYLE_UNSAFE_PATH', 'Style import path must be a regular file.', 2);

  const normBoundary = (p) => (process.platform === 'win32' ? p.toLowerCase() : p).replace(/[\\/]+$/, '');
  const stopBoundaries = new Set([baseDir, path.resolve(os.tmpdir()), path.resolve(homeDir())].map(normBoundary).filter(Boolean));
  try {
    const tmpReal = realpathNormalized(os.tmpdir());
    if (tmpReal) stopBoundaries.add(tmpReal);
  } catch { /* ignore */ }

  let cur = path.dirname(absIn);
  for (let depth = 0; depth < 32; depth++) {
    const dirSt = safeLstat(cur);
    if (dirSt && dirSt.isSymbolicLink()) {
      throw new StyleProfileError('STYLE_SYMLINK_FORBIDDEN', 'Parent directory in import path is a symbolic link.', 2);
    }
    if (stopBoundaries.has(normBoundary(cur))) break;
    const parent = path.dirname(cur);
    if (parent === cur) break;
    if (dirSt) {
      const parentSt = safeLstat(parent);
      if (parentSt && !parentSt.isSymbolicLink() && isReparseJump(realpathNormalized(parent), cur, path.basename(cur))) {
        throw new StyleProfileError('STYLE_SYMLINK_FORBIDDEN', 'Parent directory in import path is a junction.', 2);
      }
    }
    cur = parent;
  }

  if (st.size > STYLE_IMPORT_MAX_BYTES) {
    throw new StyleProfileError('STYLE_IMPORT_TOO_LARGE', `Style file exceeds ${STYLE_IMPORT_MAX_BYTES} bytes.`, 1, {
      size: st.size,
      maxBytes: STYLE_IMPORT_MAX_BYTES,
    });
  }
  return absIn;
}

function assertValidStyleIdArg(id, label = 'id') {
  if (typeof id !== 'string' || !id.trim()) throw new StyleProfileError('STYLE_INVALID_ARGS', `Style ${label} is required.`, 2);
  const raw = id.trim();
  if (/[\0/\\:]/.test(raw) || raw.includes('..') || isReservedDeviceSegment(raw)) {
    throw new StyleProfileError('STYLE_UNSAFE_PATH', `Style ${label} contains unsafe path or device syntax.`, 2);
  }
  if (FORBIDDEN_OBJECT_KEYS.has(raw) || RESERVED_STYLE_IDS.includes(raw) || !STYLE_ID_RE.test(raw)) {
    throw new StyleProfileError('STYLE_INVALID_ID', `Invalid style ${label}: must match ^[a-z0-9][a-z0-9_-]{1,47}$ and not be reserved.`, 1, { [label]: raw });
  }
  return raw;
}

function resolveWorkspaceDir(cwd, { mustExist = false } = {}) {
  const wsDir = path.resolve(cwd || process.cwd());
  if (mustExist) {
    const st = safeLstat(wsDir);
    if (!st) throw new StyleProfileError('STYLE_INVALID_ARGS', '--cwd directory does not exist.', 2);
    if (st.isSymbolicLink()) throw new StyleProfileError('STYLE_SYMLINK_FORBIDDEN', '--cwd must not be a symbolic link.', 2);
    if (!st.isDirectory()) throw new StyleProfileError('STYLE_INVALID_ARGS', '--cwd must be a directory.', 2);
  }
  return wsDir;
}

// §4.3 L3 O(N) Zero-Privacy, Anti-Spoiler & Five Anti-Bloat Hard Locks (never echo raw violating text)
const PRIVACY_PATTERNS = Object.freeze([
  { category: 'personal-path', re: /[A-Za-z]:[\\/](?:Users|Documents and Settings)[\\/][^\s"'`<>|/\\]{1,80}/i },
  { category: 'personal-path', re: /(?:^|[^A-Za-z0-9_-])\/(?:Users|home)\/[A-Za-z0-9._-]{1,80}/ },
  { category: 'personal-path', re: /\/mnt\/[a-zA-Z]\/Users\/[^\s"'`<>|/\\]{1,80}/ },
  { category: 'secret-token', re: /\bBearer[ \t]+[A-Za-z0-9._~+/=-]{8,}/i },
  { category: 'secret-token', re: /\b(?:sk|pk|rk)-[A-Za-z0-9_-]{12,}\b/ },
  { category: 'secret-token', re: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{16,}\b/ },
  { category: 'secret-token', re: /\bgithub_pat_[A-Za-z0-9_]{16,}\b/ },
  { category: 'secret-token', re: /\b(?:AKIA|ASIA)[0-9A-Z]{12,24}\b/ },
  { category: 'secret-token', re: /\bxox[a-zA-Z]-[A-Za-z0-9-]{10,}\b/ },
  { category: 'secret-token', re: /\bAIza[0-9A-Za-z_-]{20,}\b/ },
  { category: 'private-key', re: /-----BEGIN [A-Z0-9 ]{0,32}PRIVATE KEY-----/ },
  {
    category: 'credential-kv',
    re: /\b(?:api[_-]?key|access[_-]?key|client[_-]?secret|auth[_-]?token|access[_-]?token|refresh[_-]?token|secret|password|passwd|authorization|cookie|token)[ \t]*[:=][ \t]*["']?[A-Za-z0-9._~+/=-]{6,}/i,
  },
  { category: 'hex-secret', re: /\b[0-9a-fA-F]{32,}\b/ },
]);

function detectPrivacyViolation(text) {
  if (typeof text !== 'string' || text.length === 0) return null;
  const curHome = String(homeDir() || '').trim();
  if (curHome.length >= 4) {
    const lowText = text.toLowerCase();
    const hFwd = curHome.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
    const hBack = curHome.replace(/\//g, '\\').replace(/\\+$/, '').toLowerCase();
    if ((hFwd.length >= 4 && lowText.includes(hFwd)) || (hBack.length >= 4 && lowText.includes(hBack))) {
      return { category: 'personal-path' };
    }
  }
  for (let i = 0; i < PRIVACY_PATTERNS.length; i++) {
    if (PRIVACY_PATTERNS[i].re.test(text)) return { category: PRIVACY_PATTERNS[i].category };
  }
  return null;
}

const SPOILER_EXT_RE = /\.(?:tex|pdf|bib|py|csv|json|png)\b/gi;
const SPOILER_PATTERNS = Object.freeze([
  { category: 'latex-label', re: /\b(?:fig|tab|sec|eq|alg|app):[\w:-]/i },
  { category: 'latex-cite', re: /\\cite[a-zA-Z*]{0,20}\{/ },
  { category: 'reviewer-id', re: /\bReviewer[ \t]{0,8}#?\d/i },
  { category: 'reviewer-id', re: /\bR\d{1,3}-Q\d{1,3}\b/i },
  { category: 'experiment-metric', re: /\bp[ \t]{0,8}[<=>][ \t]{0,8}0?\.\d/i },
]);

function isWordCharCode(cc) {
  return (cc >= 48 && cc <= 57) || (cc >= 65 && cc <= 90) || (cc >= 97 && cc <= 122) || cc === 95;
}

function isFilenameCharCode(cc) {
  return isWordCharCode(cc) || cc === 45 || cc === 46;
}

// O(N) equivalent to `/\b[\w.-]+\.(tex|pdf|bib|py|csv|json|png)\b/i` without backtracking on `'a.'.repeat(30000)`.
function hasLocalPaperFilename(text) {
  if (!text.includes('.')) return false;
  SPOILER_EXT_RE.lastIndex = 0;
  let m;
  while ((m = SPOILER_EXT_RE.exec(text)) !== null) {
    let j = m.index - 1;
    let sawWordChar = false;
    while (j >= 0 && isFilenameCharCode(text.charCodeAt(j))) {
      if (isWordCharCode(text.charCodeAt(j))) sawWordChar = true;
      j -= 1;
    }
    if (sawWordChar) return true;
  }
  return false;
}

function hasPercentageMetric(text) {
  return text.includes('%') && /\d[ \t\r\n]{0,16}%/.test(text);
}

function detectPaperSpoiler(text) {
  if (typeof text !== 'string' || text.length === 0) return null;
  if (hasLocalPaperFilename(text)) return { category: 'local-filename' };
  if (hasPercentageMetric(text)) return { category: 'experiment-metric' };
  for (let i = 0; i < SPOILER_PATTERNS.length; i++) {
    if (SPOILER_PATTERNS[i].re.test(text)) return { category: SPOILER_PATTERNS[i].category };
  }
  return null;
}

function countCodePoints(str) {
  let n = 0;
  for (const _ch of str) n += 1;
  return n;
}

function sliceCodePoints(str, maxChars) {
  if (typeof str !== 'string' || str.length === 0) return '';
  let out = '';
  let n = 0;
  for (const ch of str) {
    if (n >= maxChars) break;
    out += ch;
    n += 1;
  }
  return out;
}

const LIST_PREFIX_RE = /^(?:[-*•]\s+|\d+[.)、]\s*)/;
const TRAILING_TERMINATORS_RE = /[。！？!?；;.]+(?:[”’"'）)\]}]+)?$/;
const INLINE_CJK_OR_STRONG_SENTENCE_BREAK_RE = /[。！？!?；;]/;
const INLINE_PERIOD_SENTENCE_BREAK_RE = /(?<!\b(?:e\.g|i\.e|vs|cf))[.](?=\s+\S)/i;

function isMultiSentenceRule(trimmed) {
  const stripped = trimmed.replace(TRAILING_TERMINATORS_RE, '').replace(/[”’"'）)\]}]+$/, '');
  return Boolean(stripped) && (INLINE_CJK_OR_STRONG_SENTENCE_BREAK_RE.test(stripped) || INLINE_PERIOD_SENTENCE_BREAK_RE.test(stripped));
}

const TOPIC_SLOTS = Object.freeze([
  { id: 'parens-and-data-symbols', re: /(?:圆括号|方括号|中括号|括号|斜杠|破折号|符号描述|数据与区间|parenthes[ei]s|square\s+brackets?|brackets?|slash(?:es)?|em-?dash)/i },
  { id: 'abstract-opening', re: /(?:摘要(?:第一句|首句|开篇|开头)|abstract\s+(?:first\s+sentence|opening|lead)|行业大背景铺垫)/i },
  { id: 'table-units', re: /(?:(?:表格|表头|列头|单元格)[^。！？\n]{0,16}(?:单位|量纲)|(?:单位|量纲)[^。！？\n]{0,16}(?:表格|表头|列头|单元格)|table\s+(?:header|column|cell)s?[^.\n]{0,20}units?|units?\s+in\s+(?:table|column|header)s?)/i },
  { id: 'tradeoff-disclosure', re: /(?:折中代价|代价透明|参数量或耗时|耗时折中|单方面报喜|trade-?offs?|computational\s+(?:cost|overhead)|latency\s+overhead)/i },
  { id: 'caption-style', re: /(?:题注|图注|表注|图表标题|figure\s+captions?|table\s+captions?|\bcaptions?\b)/i },
  { id: 'rebuttal-tone', re: /(?:审稿回信|回信语气|回复审稿|礼貌边界|过度奉承|生硬反驳|response\s+letter|rebuttal\s+tone|reviewer\s+response|flattery)/i },
]);

function charBigramSet(ruleText) {
  const norm = sliceCodePoints(String(ruleText || ''), STYLE_RULE_MAX_CHARS).toLowerCase().replace(/[\p{P}\p{S}\s]+/gu, '');
  const chars = Array.from(norm);
  const set = new Set();
  if (chars.length === 1) set.add(chars[0]);
  for (let i = 0; i < chars.length - 1; i++) set.add(chars[i] + chars[i + 1]);
  return set;
}

function jaccardSimilarity(setA, setB) {
  if (setA.size === 0 || setB.size === 0) return 0;
  let inter = 0;
  for (const item of setA) if (setB.has(item)) inter += 1;
  const union = setA.size + setB.size - inter;
  return union > 0 ? Number((inter / union).toFixed(4)) : 0;
}

function detectTopicSlots(ruleText) {
  const head = sliceCodePoints(String(ruleText || ''), STYLE_RULE_MAX_CHARS);
  const hits = [];
  for (let i = 0; i < TOPIC_SLOTS.length; i++) {
    if (TOPIC_SLOTS[i].re.test(head)) hits.push(TOPIC_SLOTS[i].id);
  }
  return hits;
}

export function findDuplicateTopicRule(ruleText, scope, rules = []) {
  if (typeof ruleText !== 'string' || !Array.isArray(rules) || rules.length === 0) return null;
  const candBigrams = charBigramSet(ruleText);
  const candTopics = detectTopicSlots(ruleText);
  let best = null;
  for (let i = 0; i < rules.length; i++) {
    const existing = rules[i];
    if (!isPlainObject(existing) || typeof existing.rule !== 'string') continue;
    if (scope && existing.scope && existing.scope !== scope) continue;
    const similarity = jaccardSimilarity(candBigrams, charBigramSet(existing.rule));
    const exTopics = candTopics.length > 0 ? detectTopicSlots(existing.rule) : [];
    const sharedTopic = candTopics.find((t) => exTopics.includes(t)) ?? null;
    if (similarity >= STYLE_SIMILARITY_THRESHOLD || sharedTopic !== null) {
      const ruleId = typeof existing.id === 'string' && existing.id ? existing.id : `R-${String(i + 1).padStart(2, '0')}`;
      const match = { ruleId, existingRule: existing.rule, similarity, topic: sharedTopic };
      if (!best || match.similarity > best.similarity) best = match;
    }
  }
  return best;
}

const GRADUATED_LINT_CATALOG = Object.freeze([
  { code: 'M3_prose_data_parens', re: /(?:圆括号|括号[^。！？\n]{0,12}(?:数据|数值|指标|区间)|(?:数据|数值|指标)[^。！？\n]{0,12}括号|parenthes[ei]s[^.\n]{0,24}(?:data|metric|number|value))/i },
  { code: 'M3_prose_square_brackets', re: /(?:方括号|中括号|square\s+brackets?)/i },
  { code: 'M4_prose_slash_abuse', re: /(?:斜杠|slash(?:es)?)/i },
  { code: 'T3_caption_conciseness', re: /(?:(?:题注|图注|表注|图表标题|captions?)[^。！？\n]{0,24}(?:单句|一句话|简洁|精炼|括号|concise|single[- ]sentence|parenthes))/i },
  { code: 'T4_extreme_tabular_resizebox', re: /(?:resizebox|缩表|强行缩放表格|表格字号|6\.2\s*pt|extreme\s+tabular)/i },
  { code: 'T11_table_cell_clutter', re: /(?:单元格[^。！？\n]{0,16}(?:堆砌|拆列|多指标|括号)|复合格拆列|table\s+cell\s+clutter|composite\s+cells?)/i },
  { code: 'RL-3b', re: /(?:裸文件名|裸引用键|裸标签|bare\s+(?:local\s+)?filename|bare\s+(?:bibtex|citation)\s+key|bare\s+latex\s+label)/i },
  { code: 'RL-6e', re: /(?:感叹号|叹号|奉承|客套|颜色代码|生硬反驳|对抗语气|exclamation\s+marks?|flattery|blunt\s+rejection|raw\s+(?:typesetting\s+)?color)/i },
  { code: 'RL-9', re: /(?:revisedexcerpt|摘录[^。！？\n]{0,16}逐字|行内省略号|inline\s+ellipsis|verbatim\s+excerpt)/i },
]);

export function detectGraduatedLintOverlap(profile) {
  const rules = Array.isArray(profile?.rules) ? profile.rules : Array.isArray(profile?.profile?.rules) ? profile.profile.rules : [];
  const overlaps = [];
  for (let i = 0; i < rules.length; i++) {
    const item = rules[i];
    if (!isPlainObject(item) || typeof item.rule !== 'string') continue;
    const text = sliceCodePoints(item.rule, STYLE_RULE_MAX_CHARS * 2);
    const matchedCodes = GRADUATED_LINT_CATALOG.filter((g) => g.re.test(text)).map((g) => g.code);
    if (matchedCodes.length > 0) {
      const ruleId = typeof item.id === 'string' && item.id ? item.id : `R-${String(i + 1).padStart(2, '0')}`;
      overlaps.push({
        ruleId,
        lintRules: matchedCodes,
        hint: `规则 ${ruleId} 已由插件代码门禁（${matchedCodes.join(', ')}）确定性拦截，可按需 DELETE 以腾出风格槽位。`,
      });
    }
  }
  return overlaps;
}

function pushValidationErr(list, code, ruleId, detail, details = {}) {
  list.push({ code, ruleId, detail, details });
}

export function validateStyleRule(ruleText, { scope, existingRules = [], op = 'ADD', targetRuleId = null } = {}) {
  const errors = [];
  const ruleRef = targetRuleId || null;

  if (scope !== undefined && scope !== null && scope !== '' && !STYLE_SCOPES.includes(scope)) {
    pushValidationErr(errors, 'STYLE_INVALID_SCOPE', ruleRef, `Rule scope must be one of: ${STYLE_SCOPES.join(', ')}.`, {
      allowedScopes: [...STYLE_SCOPES],
    });
  }
  if (typeof ruleText !== 'string') {
    pushValidationErr(errors, 'STYLE_RULE_TOO_LONG', ruleRef, `Rule text must be 1..${STYLE_RULE_MAX_CHARS} characters.`, {
      length: 0, maxChars: STYLE_RULE_MAX_CHARS,
    });
    return { ok: false, errors };
  }

  const privacyHit = detectPrivacyViolation(ruleText);
  if (privacyHit) {
    pushValidationErr(errors, 'STYLE_PRIVACY_VIOLATION', ruleRef, `Style rule violated zero-privacy policy (${privacyHit.category}).`, {
      category: privacyHit.category, ruleId: ruleRef,
    });
  }
  const spoilerHit = detectPaperSpoiler(ruleText);
  if (spoilerHit) {
    pushValidationErr(errors, 'STYLE_PAPER_SPECIFIC_SPOILER', ruleRef, `Style rule contains single-paper spoiler (${spoilerHit.category}).`, {
      category: spoilerHit.category, ruleId: ruleRef,
    });
  }

  const trimmed = ruleText.trim();
  if (/[\r\n]/.test(ruleText) || LIST_PREFIX_RE.test(trimmed)) {
    pushValidationErr(errors, 'STYLE_RULE_MULTILINE', ruleRef, 'Style rule must be a single flat line without line breaks or list bullets.', {
      ruleId: ruleRef,
    });
  }

  const charLen = countCodePoints(trimmed);
  if (charLen < 1 || charLen > STYLE_RULE_MAX_CHARS) {
    pushValidationErr(errors, 'STYLE_RULE_TOO_LONG', ruleRef, `Style rule length must be 1..${STYLE_RULE_MAX_CHARS} characters (got ${charLen}).`, {
      length: charLen, maxChars: STYLE_RULE_MAX_CHARS, ruleId: ruleRef,
    });
  } else if (isMultiSentenceRule(trimmed)) {
    pushValidationErr(errors, 'STYLE_RULE_MULTI_SENTENCE', ruleRef, 'Style rule must be strictly a single sentence.', {
      ruleId: ruleRef,
    });
  }

  const upperOp = String(op || 'ADD').toUpperCase();
  if ((upperOp === 'ADD' || upperOp === 'UPDATE') && Array.isArray(existingRules) && existingRules.length > 0) {
    const pool = upperOp === 'UPDATE' && targetRuleId ? existingRules.filter((r) => isPlainObject(r) && r.id !== targetRuleId) : existingRules;
    const dup = findDuplicateTopicRule(trimmed, scope, pool);
    if (dup) {
      pushValidationErr(errors, 'STYLE_DUPLICATE_TOPIC_MUST_UPDATE', dup.ruleId, `Rule overlaps existing ${dup.ruleId} in the same scope/topic; use UPDATE on ${dup.ruleId}.`, {
        ruleId: dup.ruleId, existingRule: dup.existingRule, similarity: dup.similarity, topic: dup.topic,
      });
    }
  }
  return { ok: errors.length === 0, errors };
}

function validateTextMetadataField(fieldValue, fieldName, maxChars, { required = false } = {}) {
  const errs = [];
  const errCode = fieldName === 'label' ? 'STYLE_INVALID_LABEL' : 'STYLE_INVALID_SCHEMA';
  if (typeof fieldValue !== 'string') {
    if (required || fieldValue !== undefined) {
      pushValidationErr(errs, errCode, fieldName, `Field "${fieldName}" must be a single-line string.`, { field: fieldName });
    }
    return { clean: '', errs };
  }
  const privacyHit = detectPrivacyViolation(fieldValue);
  if (privacyHit) {
    pushValidationErr(errs, 'STYLE_PRIVACY_VIOLATION', fieldName, `Style ${fieldName} violated zero-privacy policy (${privacyHit.category}).`, {
      category: privacyHit.category, field: fieldName,
    });
  }
  const spoilerHit = detectPaperSpoiler(fieldValue);
  if (spoilerHit) {
    pushValidationErr(errs, 'STYLE_PAPER_SPECIFIC_SPOILER', fieldName, `Style ${fieldName} contains single-paper spoiler (${spoilerHit.category}).`, {
      category: spoilerHit.category, field: fieldName,
    });
  }
  if (/[\r\n]/.test(fieldValue)) {
    pushValidationErr(errs, errCode, fieldName, `Field "${fieldName}" must not contain line breaks.`, { field: fieldName });
  }
  const trimmed = fieldValue.trim();
  const len = countCodePoints(trimmed);
  if ((required && len < 1) || len > maxChars) {
    pushValidationErr(errs, errCode, fieldName, `Field "${fieldName}" length must be ${required ? 1 : 0}..${maxChars} characters (got ${len}).`, {
      field: fieldName, length: len, maxChars,
    });
  }
  return { clean: trimmed, errs };
}

export function sanitizeAndValidateStyleProfile(raw, { sourceLabel = '' } = {}) {
  const errors = [];
  const warnings = [];
  void sourceLabel;

  if (!isPlainObject(raw) || hasForbiddenOwnKeys(raw)) {
    pushValidationErr(errors, 'STYLE_INVALID_SCHEMA', null, 'Style profile root must be a plain JSON object without prototype-pollution keys.');
    return { ok: false, profile: null, errors, warnings };
  }
  if (raw.schema !== STYLE_SCHEMA) {
    pushValidationErr(errors, 'STYLE_INVALID_SCHEMA', null, `Style profile "schema" must equal "${STYLE_SCHEMA}".`, { expected: STYLE_SCHEMA });
  }

  const rawId = typeof raw.id === 'string' ? raw.id.trim() : '';
  if (!rawId || FORBIDDEN_OBJECT_KEYS.has(rawId) || RESERVED_STYLE_IDS.includes(rawId) || isReservedDeviceSegment(rawId) || !STYLE_ID_RE.test(rawId)) {
    pushValidationErr(errors, 'STYLE_INVALID_ID', null, 'Style "id" must match ^[a-z0-9][a-z0-9_-]{1,47}$ and must not be reserved.');
  }

  const labelCheck = validateTextMetadataField(raw.label, 'label', STYLE_LABEL_MAX_CHARS, { required: true });
  const descCheck = validateTextMetadataField(raw.description ?? '', 'description', STYLE_DESC_MAX_CHARS, { required: false });
  errors.push(...labelCheck.errs, ...descCheck.errs);

  let updatedAt = todayIsoDate();
  if (raw.updatedAt !== undefined && raw.updatedAt !== null) {
    if (typeof raw.updatedAt !== 'string' || !/^\d{4}-\d{2}-\d{2}/.test(raw.updatedAt.trim())) {
      pushValidationErr(errors, 'STYLE_INVALID_SCHEMA', 'updatedAt', 'Field "updatedAt" must be an ISO date string (YYYY-MM-DD).', { field: 'updatedAt' });
    } else {
      updatedAt = raw.updatedAt.trim().slice(0, 10);
    }
  }

  let generation = 1;
  if (raw.generation !== undefined && raw.generation !== null) {
    if (!Number.isInteger(raw.generation) || raw.generation < 1 || raw.generation > 1_000_000) {
      pushValidationErr(errors, 'STYLE_INVALID_SCHEMA', 'generation', 'Field "generation" must be a positive integer >= 1.', { field: 'generation' });
    } else {
      generation = raw.generation;
    }
  }

  let clonedFrom = null;
  if (raw.clonedFrom !== undefined && raw.clonedFrom !== null && raw.clonedFrom !== '') {
    if (typeof raw.clonedFrom !== 'string') {
      pushValidationErr(errors, 'STYLE_INVALID_SCHEMA', 'clonedFrom', 'Field "clonedFrom" must be null or a valid style id.', { field: 'clonedFrom' });
    } else {
      const cfPriv = detectPrivacyViolation(raw.clonedFrom);
      const cfSpoil = detectPaperSpoiler(raw.clonedFrom);
      const cf = raw.clonedFrom.trim();
      if (cfPriv) {
        pushValidationErr(errors, 'STYLE_PRIVACY_VIOLATION', 'clonedFrom', `Field "clonedFrom" violated zero-privacy policy (${cfPriv.category}).`, {
          category: cfPriv.category, field: 'clonedFrom',
        });
      } else if (cfSpoil) {
        pushValidationErr(errors, 'STYLE_PAPER_SPECIFIC_SPOILER', 'clonedFrom', `Field "clonedFrom" contains single-paper spoiler (${cfSpoil.category}).`, {
          category: cfSpoil.category, field: 'clonedFrom',
        });
      } else if (FORBIDDEN_OBJECT_KEYS.has(cf) || RESERVED_STYLE_IDS.includes(cf) || isReservedDeviceSegment(cf) || !STYLE_ID_RE.test(cf)) {
        pushValidationErr(errors, 'STYLE_INVALID_SCHEMA', 'clonedFrom', 'Field "clonedFrom" must be null or match STYLE_ID_RE.', { field: 'clonedFrom' });
      } else {
        clonedFrom = cf;
      }
    }
  }

  const normalizedRules = [];
  if (!Array.isArray(raw.rules)) {
    pushValidationErr(errors, 'STYLE_INVALID_SCHEMA', 'rules', 'Field "rules" must be an array.', { field: 'rules' });
  } else {
    if (raw.rules.length > STYLE_MAX_RULES) {
      pushValidationErr(errors, 'STYLE_RULE_CAP_EXCEEDED', null, `Style profile exceeds hard cap of ${STYLE_MAX_RULES} rules (got ${raw.rules.length}).`, {
        count: raw.rules.length, maxRules: STYLE_MAX_RULES,
      });
    }
    const inspectLimit = Math.min(raw.rules.length, STYLE_MAX_RULES + 10);
    for (let i = 0; i < inspectLimit; i++) {
      const entry = raw.rules[i];
      const fallbackId = isPlainObject(entry) && typeof entry.id === 'string' && /^R-\d{2,3}$/.test(entry.id.trim())
        ? entry.id.trim()
        : `R-${String(i + 1).padStart(2, '0')}`;
      if (!isPlainObject(entry)) {
        pushValidationErr(errors, 'STYLE_INVALID_SCHEMA', fallbackId, `Rule at index ${i} must be a plain JSON object.`, { index: i });
        continue;
      }
      const check = validateStyleRule(entry.rule, {
        scope: entry.scope ?? '__missing__',
        existingRules: normalizedRules,
        op: 'ADD',
        targetRuleId: fallbackId,
      });
      if (!check.ok) {
        for (const err of check.errors) {
          pushValidationErr(errors, err.code, err.ruleId || fallbackId, err.detail, err.details || {});
        }
        continue;
      }
      normalizedRules.push({
        id: `R-${String(normalizedRules.length + 1).padStart(2, '0')}`,
        scope: entry.scope,
        rule: entry.rule.trim(),
      });
    }
  }

  if (errors.length > 0) return { ok: false, profile: null, errors, warnings };
  return {
    ok: true,
    profile: {
      schema: STYLE_SCHEMA, id: rawId, label: labelCheck.clean, description: descCheck.clean,
      updatedAt, generation, clonedFrom, rules: normalizedRules,
    },
    errors: [],
    warnings,
  };
}

function throwFirstValidationError(validationResult) {
  const first = validationResult.errors[0] || { code: 'STYLE_INVALID_SCHEMA', detail: 'Style profile failed validation.', details: {} };
  throw new StyleProfileError(first.code, first.detail, 1, {
    ...(isPlainObject(first.details) ? first.details : {}),
    ruleId: first.ruleId || null,
    errors: validationResult.errors,
  });
}

// §4.4 Markdown Mirror, Role-Scoped Prompt Injection, Index, Snapshots & Discovery
export function renderStyleProfileMarkdown(profile) {
  if (!isPlainObject(profile)) return '# Author Style Profile\n\n- Rules: 0/15\n';
  const id = typeof profile.id === 'string' ? profile.id : 'unknown';
  const label = typeof profile.label === 'string' ? profile.label : id;
  const desc = typeof profile.description === 'string' ? profile.description.trim() : '';
  const gen = Number.isInteger(profile.generation) ? profile.generation : 1;
  const updatedAt = typeof profile.updatedAt === 'string' ? profile.updatedAt : todayIsoDate();
  const rules = Array.isArray(profile.rules) ? profile.rules : [];

  const lines = [
    `# ${label} (\`${id}\`)`, '',
    `- Schema: \`${STYLE_SCHEMA}\``, `- Generation: \`${gen}\``, `- Updated: \`${updatedAt}\``, `- Rules: \`${rules.length}/${STYLE_MAX_RULES}\``,
  ];
  if (profile.clonedFrom) lines.push(`- Cloned From: \`${profile.clonedFrom}\``);
  if (desc) lines.push(`- Description: ${desc}`);
  lines.push('', '## Rules', '');
  if (rules.length === 0) {
    lines.push('_No rules configured yet (0-rule clean start)._');
  } else {
    for (const r of rules) if (isPlainObject(r)) lines.push(`- [${r.id} · ${r.scope}] ${r.rule}`);
  }
  return lines.join('\n') + '\n';
}

function parseScopesFilter(scopes) {
  if (scopes === null || scopes === undefined || scopes === '') return null;
  const items = Array.isArray(scopes) ? scopes : typeof scopes === 'string' ? scopes.split(',') : [];
  const valid = [];
  for (const raw of items) {
    const s = String(raw || '').trim();
    if (STYLE_SCOPES.includes(s) && !valid.includes(s)) valid.push(s);
  }
  return valid;
}

export function renderStyleInjection({ cwd, role = '', scopes = null } = {}) {
  const { state, active } = readActiveStyle(cwd);
  if (state !== 'LOCKED_ACTIVE' || !active || !isPlainObject(active.profile)) return '';
  const profile = active.profile;
  const rules = Array.isArray(profile.rules) ? profile.rules : [];
  if (rules.length === 0) return '';

  const rawRole = String(role || '').trim().toLowerCase().replace(/_/g, '-');
  const normRole = baseShardRole(rawRole.startsWith('aps-') ? rawRole.slice(4) : rawRole);

  let allowedScopes = [];
  if (normRole === 'deai-checker') {
    allowedScopes = [...STYLE_SCOPE_ROLE_MATRIX['deai-checker']];
  } else if (!normRole || normRole === 'coordinator') {
    const requested = parseScopesFilter(scopes);
    allowedScopes = requested !== null ? requested : [...STYLE_SCOPES];
  } else if (Object.hasOwn(STYLE_SCOPE_ROLE_MATRIX, normRole)) {
    const roleScopes = STYLE_SCOPE_ROLE_MATRIX[normRole];
    const requested = parseScopesFilter(scopes);
    allowedScopes = requested !== null ? roleScopes.filter((s) => requested.includes(s)) : [...roleScopes];
  } else {
    return '';
  }

  if (allowedScopes.length === 0) return '';
  const matched = rules.filter((r) => isPlainObject(r) && allowedScopes.includes(r.scope)).slice(0, STYLE_MAX_RULES);
  if (matched.length === 0) return '';

  const header = `【作者个人风格包 · ${profile.label}（${profile.id} · 第 ${profile.generation} 代）· 共 ${matched.length} 条 · 与插件出厂底线冲突时以底线为准】`;
  return [header, ...matched.map((r) => `- [${r.id} · ${r.scope}] ${r.rule}`)].join('\n');
}

export function resolveStylesHome({ env = process.env } = {}) {
  return resolveApsUserHome({ kind: 'styles', env });
}

function projectStylesDir(cwd) {
  return path.join(resolveWorkspaceDir(cwd), ...PROJECT_STYLES_REL_SEGMENTS);
}

function readStylesIndex(stylesHome) {
  const file = path.join(stylesHome, 'index.json');
  const st = safeLstat(file);
  if (!st || st.isSymbolicLink() || !st.isFile() || st.size > STYLE_IMPORT_MAX_BYTES) {
    return { defaultStyleId: null, retroPolicy: 'manual', corrupt: Boolean(st) };
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!isPlainObject(parsed) || hasForbiddenOwnKeys(parsed)) return { defaultStyleId: null, retroPolicy: 'manual', corrupt: true };
    const defId = typeof parsed.defaultStyleId === 'string' && !RESERVED_STYLE_IDS.includes(parsed.defaultStyleId) && STYLE_ID_RE.test(parsed.defaultStyleId)
      ? parsed.defaultStyleId
      : null;
    return { defaultStyleId: defId, retroPolicy: parsed.retroPolicy === 'auto' ? 'auto' : 'manual', corrupt: false };
  } catch {
    return { defaultStyleId: null, retroPolicy: 'manual', corrupt: true };
  }
}

function writeStylesIndex(stylesHome, patch) {
  const file = path.join(stylesHome, 'index.json');
  assertSafeLeafWrite(file, stylesHome);
  const cur = readStylesIndex(stylesHome);
  const next = {
    schema: STYLES_INDEX_SCHEMA,
    defaultStyleId: patch.defaultStyleId !== undefined ? patch.defaultStyleId : cur.defaultStyleId,
    retroPolicy: patch.retroPolicy !== undefined ? patch.retroPolicy : cur.retroPolicy,
    updatedAt: new Date().toISOString(),
  };
  atomicWriteJson(file, next);
  return next;
}

export function getRetroPolicy({ env = process.env } = {}) {
  try {
    return readStylesIndex(resolveStylesHome({ env })).retroPolicy;
  } catch {
    return 'manual';
  }
}

export function setRetroPolicy({ mode, env = process.env } = {}) {
  const norm = String(mode || '').trim().toLowerCase();
  if (norm !== 'manual' && norm !== 'auto') {
    throw new StyleProfileError('STYLE_INVALID_ARGS', 'Retro policy mode must be "manual" or "auto".', 2, { mode });
  }
  const next = writeStylesIndex(resolveStylesHome({ env }), { retroPolicy: norm });
  return { mode: next.retroPolicy, defaultStyleId: next.defaultStyleId };
}

function listStyleSnapshots(stylesHome, id) {
  const dir = path.join(stylesHome, 'snapshots', id);
  const st = safeLstat(dir);
  if (!st || st.isSymbolicLink() || !st.isDirectory()) return [];
  const items = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const m = SNAPSHOT_FILE_RE.exec(entry.name);
    if (!m) continue;
    const full = path.join(dir, entry.name);
    const fst = safeLstat(full);
    if (fst && !fst.isSymbolicLink() && fst.isFile()) {
      items.push({ num: Number.parseInt(m[1], 10), label: `gen-${m[1]}`, fileName: entry.name, path: full });
    }
  }
  return items.sort((a, b) => a.num - b.num);
}

function archiveStyleSnapshot(stylesHome, id, existingRawContent, fallbackGeneration = 1) {
  const existingSnaps = listStyleSnapshots(stylesHome, id);
  const maxSnapNum = existingSnaps.length > 0 ? existingSnaps[existingSnaps.length - 1].num : 0;
  const baseGen = Number.isInteger(fallbackGeneration) && fallbackGeneration >= 1 ? fallbackGeneration : 1;
  const finalNum = Math.max(maxSnapNum + 1, baseGen);
  const label = `gen-${String(finalNum).padStart(3, '0')}`;
  const snapPath = path.join(stylesHome, 'snapshots', id, `${label}.style.json`);
  assertSafeLeafWrite(snapPath, stylesHome);
  atomicWriteFile(snapPath, typeof existingRawContent === 'string' ? existingRawContent : JSON.stringify(existingRawContent, null, 2) + '\n');

  const afterSnaps = listStyleSnapshots(stylesHome, id);
  if (afterSnaps.length > STYLE_SNAPSHOT_KEEP) {
    for (const old of afterSnaps.slice(0, afterSnaps.length - STYLE_SNAPSHOT_KEEP)) {
      try {
        const ost = safeLstat(old.path);
        if (ost && !ost.isSymbolicLink() && ost.isFile()) fs.unlinkSync(old.path);
      } catch { /* ignore cleanup race */ }
    }
  }
  return { num: finalNum, label, path: snapPath };
}

function writeGlobalStyleFiles(stylesHome, profile) {
  const jsonPath = path.join(stylesHome, `${profile.id}.style.json`);
  const mdPath = path.join(stylesHome, `${profile.id}.md`);
  assertSafeLeafWrite(jsonPath, stylesHome);
  assertSafeLeafWrite(mdPath, stylesHome);
  atomicWriteJson(jsonPath, profile);
  atomicWriteFile(mdPath, renderStyleProfileMarkdown(profile));
  return { jsonPath, mdPath };
}

function scanStylesDirectory(dirPath, source) {
  const valid = [];
  const warnings = [];
  const invalid = [];
  const dirSt = safeLstat(dirPath);
  if (!dirSt) return { valid, warnings, invalid, total: 0 };
  if (dirSt.isSymbolicLink() || !dirSt.isDirectory()) {
    const code = dirSt.isSymbolicLink() ? 'STYLE_SYMLINK_FORBIDDEN' : 'STYLE_UNSAFE_PATH';
    warnings.push({ file: path.basename(dirPath), code, detail: `${source} styles directory is not a safe directory.` });
    invalid.push({ file: path.basename(dirPath), codes: [code] });
    return { valid, warnings, invalid, total: 1 };
  }

  const names = fs.readdirSync(dirPath).filter((n) => n.endsWith('.style.json')).sort();
  for (const fileName of names) {
    const full = path.join(dirPath, fileName);
    const fileLabel = `${source}:${fileName}`;
    const st = safeLstat(full);
    if (!st || st.isSymbolicLink() || !st.isFile()) {
      const code = st && st.isSymbolicLink() ? 'STYLE_SYMLINK_FORBIDDEN' : 'STYLE_UNSAFE_PATH';
      warnings.push({ file: fileName, code, detail: `Skipped unsafe non-regular style file (${source}).` });
      invalid.push({ file: fileLabel, codes: [code] });
      continue;
    }
    if (st.size > STYLE_IMPORT_MAX_BYTES) {
      warnings.push({ file: fileName, code: 'STYLE_IMPORT_TOO_LARGE', detail: `Skipped oversized style file exceeding ${STYLE_IMPORT_MAX_BYTES} bytes.` });
      invalid.push({ file: fileLabel, codes: ['STYLE_IMPORT_TOO_LARGE'] });
      continue;
    }
    let parsed;
    try {
      parsed = JSON.parse(fs.readFileSync(full, 'utf8'));
    } catch {
      warnings.push({ file: fileName, code: 'CORRUPT_STYLE_FILE_SKIPPED', detail: 'Skipped style file with invalid JSON syntax.' });
      invalid.push({ file: fileLabel, codes: ['CORRUPT_STYLE_FILE_SKIPPED'] });
      continue;
    }
    const check = sanitizeAndValidateStyleProfile(parsed, { sourceLabel: fileLabel });
    if (!check.ok) {
      const codes = [...new Set(check.errors.map((e) => e.code))];
      warnings.push({ file: fileName, code: codes[0] || 'STYLE_INVALID_SCHEMA', detail: check.errors[0]?.detail || 'Invalid style profile.' });
      invalid.push({ file: fileLabel, codes });
      continue;
    }
    valid.push({ profile: check.profile, source, path: full, fileName });
  }
  return { valid, warnings, invalid, total: names.length };
}

export function listStyleProfiles({ cwd, env = process.env } = {}) {
  const stylesHome = resolveStylesHome({ env });
  const index = readStylesIndex(stylesHome);
  const projScan = scanStylesDirectory(projectStylesDir(cwd), 'project');
  const globScan = scanStylesDirectory(stylesHome, 'global');
  const projectIds = new Set(projScan.valid.map((item) => item.profile.id));

  const profiles = [...projScan.valid, ...globScan.valid].map(({ profile, source }) => ({
    id: profile.id,
    label: profile.label,
    source,
    ruleCount: profile.rules.length,
    isDefault: Boolean(index.defaultStyleId) && profile.id === index.defaultStyleId && (source === 'project' || !projectIds.has(profile.id)),
    updatedAt: profile.updatedAt,
    generation: profile.generation,
  }));

  profiles.sort((a, b) => {
    if (a.isDefault !== b.isDefault) return a.isDefault ? -1 : 1;
    if (a.source !== b.source) return a.source === 'project' ? -1 : 1;
    if (a.updatedAt !== b.updatedAt) return b.updatedAt.localeCompare(a.updatedAt);
    return a.id.localeCompare(b.id);
  });

  return { profiles, defaultStyleId: index.defaultStyleId, warnings: [...projScan.warnings, ...globScan.warnings] };
}

export function checkStylesHealth({ cwd, env = process.env } = {}) {
  try {
    const stylesHome = resolveStylesHome({ env });
    const projScan = scanStylesDirectory(projectStylesDir(cwd), 'project');
    const globScan = scanStylesDirectory(stylesHome, 'global');
    const invalid = [...projScan.invalid, ...globScan.invalid];
    if (readStylesIndex(stylesHome).corrupt) invalid.push({ file: 'global:index.json', codes: ['CORRUPT_STYLES_INDEX'] });
    return { ok: invalid.length === 0, total: projScan.total + globScan.total, invalid };
  } catch {
    return { ok: false, total: 0, invalid: [{ file: 'styles', codes: ['STYLES_HEALTH_CHECK_ERROR'] }] };
  }
}

function findProfileFileInDir(dirPath, id, source) {
  const dirSt = safeLstat(dirPath);
  if (!dirSt) return null;
  if (dirSt.isSymbolicLink()) throw new StyleProfileError('STYLE_SYMLINK_FORBIDDEN', `${source} styles directory must not be a symlink.`, 2);
  if (!dirSt.isDirectory()) return null;

  const direct = path.join(dirPath, `${id}.style.json`);
  const directSt = safeLstat(direct);
  if (directSt) {
    if (directSt.isSymbolicLink()) throw new StyleProfileError('STYLE_SYMLINK_FORBIDDEN', 'Style profile file must not be a symbolic link.', 2);
    if (!directSt.isFile()) throw new StyleProfileError('STYLE_UNSAFE_PATH', 'Style profile path is not a regular file.', 2);
    return direct;
  }

  for (const name of fs.readdirSync(dirPath).filter((n) => n.endsWith('.style.json')).sort()) {
    const candidate = path.join(dirPath, name);
    const cst = safeLstat(candidate);
    if (!cst || cst.isSymbolicLink() || !cst.isFile() || cst.size > STYLE_IMPORT_MAX_BYTES) continue;
    try {
      const parsed = JSON.parse(fs.readFileSync(candidate, 'utf8'));
      if (isPlainObject(parsed) && parsed.id === id) return candidate;
    } catch { /* ignore corrupt unrelated file during fallback lookup */ }
  }
  return null;
}

function readAndValidateStyleFile(filePath, expectedId, source) {
  const st = safeLstat(filePath);
  if (!st || st.isSymbolicLink()) throw new StyleProfileError('STYLE_SYMLINK_FORBIDDEN', 'Style profile file must not be a symbolic link.', 2);
  if (!st.isFile()) throw new StyleProfileError('STYLE_UNSAFE_PATH', 'Style profile path is not a regular file.', 2);
  if (st.size > STYLE_IMPORT_MAX_BYTES) throw new StyleProfileError('STYLE_IMPORT_TOO_LARGE', 'Style profile file exceeds 64 KB limit.', 1);
  let parsed;
  try {
    parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    throw new StyleProfileError('CORRUPT_STYLE_FILE_SKIPPED', `Style profile "${expectedId}" contains invalid JSON.`, 1, { id: expectedId, source });
  }
  const check = sanitizeAndValidateStyleProfile(parsed, { sourceLabel: `${source}:${path.basename(filePath)}` });
  if (!check.ok) throwFirstValidationError(check);
  if (check.profile.id !== expectedId) {
    throw new StyleProfileError('STYLE_INVALID_ID', `Style file id "${check.profile.id}" does not match requested id "${expectedId}".`, 1, {
      expectedId, actualId: check.profile.id,
    });
  }
  return { profile: check.profile, source, path: filePath };
}

export function loadStyleProfile({ id, source, cwd, env = process.env } = {}) {
  const cleanId = assertValidStyleIdArg(id, 'id');
  if (source !== undefined && source !== null && source !== '' && source !== 'project' && source !== 'global') {
    throw new StyleProfileError('STYLE_INVALID_ARGS', '--source must be "project" or "global".', 2, { source });
  }
  const stylesHome = resolveStylesHome({ env });
  const projDir = projectStylesDir(cwd);
  if (!source || source === 'project') {
    const projFile = findProfileFileInDir(projDir, cleanId, 'project');
    if (projFile) return readAndValidateStyleFile(projFile, cleanId, 'project');
  }
  if (!source || source === 'global') {
    const globFile = findProfileFileInDir(stylesHome, cleanId, 'global');
    if (globFile) return readAndValidateStyleFile(globFile, cleanId, 'global');
  }
  const available = [...new Set(listStyleProfiles({ cwd, env }).profiles.map((p) => p.id))];
  throw new StyleProfileError('STYLE_NOT_FOUND', `Style profile "${cleanId}" was not found.`, 1, {
    id: cleanId, source: source || 'any', available,
  });
}

// §4.2 Global Style Profile Mutations (mandatory pre-write snapshots) & Workspace Active Selection
function hasProjectOnlyProfile(cwd, id) {
  try {
    return findProfileFileInDir(projectStylesDir(cwd), id, 'project') !== null;
  } catch {
    return false;
  }
}

function assertWritableGlobalSource(source, cleanId, msg) {
  if (source === 'project') throw new StyleProfileError('STYLE_PROJECT_READONLY', msg, 1, { id: cleanId });
}

function readRawStyleWithGen(jsonPath, fallback = 1) {
  const raw = fs.readFileSync(jsonPath, 'utf8');
  let gen = fallback;
  try {
    const parsed = JSON.parse(raw);
    if (Number.isInteger(parsed?.generation) && parsed.generation >= 1) gen = parsed.generation;
  } catch { /* snapshot raw bytes regardless */ }
  return { raw, gen };
}

function requireGlobalStyleFile(stylesHome, cleanId, cwd, env) {
  const jsonPath = path.join(stylesHome, `${cleanId}.style.json`);
  if (!safeLstat(jsonPath)) {
    if (hasProjectOnlyProfile(cwd, cleanId)) {
      throw new StyleProfileError('STYLE_PROJECT_READONLY', `Style profile "${cleanId}" resides in read-only inputs/author-styles/.`, 1, { id: cleanId });
    }
    const available = [...new Set(listStyleProfiles({ cwd, env }).profiles.map((p) => p.id))];
    throw new StyleProfileError('STYLE_NOT_FOUND', `Global style profile "${cleanId}" was not found.`, 1, { id: cleanId, available });
  }
  return jsonPath;
}

export function createStyleProfile({ id, label, description = '', setDefault = false, overwrite = false, env = process.env } = {}) {
  const cleanId = assertValidStyleIdArg(id, 'id');
  if (label === undefined || label === null) throw new StyleProfileError('STYLE_INVALID_ARGS', '--label <label> is required.', 2);

  const stylesHome = resolveStylesHome({ env });
  const jsonPath = path.join(stylesHome, `${cleanId}.style.json`);
  const mdPath = path.join(stylesHome, `${cleanId}.md`);
  assertSafeLeafWrite(jsonPath, stylesHome);
  assertSafeLeafWrite(mdPath, stylesHome);

  let snapshot = null;
  let nextGen = 1;
  if (safeLstat(jsonPath)) {
    if (!overwrite) {
      throw new StyleProfileError('STYLE_ALREADY_EXISTS', `Style profile "${cleanId}" already exists in global styles; use clone or --overwrite.`, 1, { id: cleanId });
    }
    const { raw, gen } = readRawStyleWithGen(jsonPath, 1);
    const snap = archiveStyleSnapshot(stylesHome, cleanId, raw, gen);
    snapshot = snap.label;
    nextGen = Math.max(gen + 1, snap.num + 1);
  }

  const check = sanitizeAndValidateStyleProfile({
    schema: STYLE_SCHEMA, id: cleanId, label, description: description ?? '',
    updatedAt: todayIsoDate(), generation: nextGen, clonedFrom: null, rules: [],
  });
  if (!check.ok) throwFirstValidationError(check);

  writeGlobalStyleFiles(stylesHome, check.profile);
  if (setDefault) writeStylesIndex(stylesHome, { defaultStyleId: cleanId });
  return { profile: check.profile, path: jsonPath, mdPath, snapshot, isDefault: Boolean(setDefault) };
}

export function applyStyleOps({ id, ops, source, cwd, env = process.env, reason = '' } = {}) {
  void reason;
  const cleanId = assertValidStyleIdArg(id, 'id');
  assertWritableGlobalSource(source, cleanId, 'Project style profiles under inputs/author-styles/ are strictly read-only.');
  if (!Array.isArray(ops)) throw new StyleProfileError('STYLE_INVALID_ARGS', 'applyStyleOps requires an "ops" array.', 2);

  const stylesHome = resolveStylesHome({ env });
  const jsonPath = requireGlobalStyleFile(stylesHome, cleanId, cwd, env);
  const current = readAndValidateStyleFile(jsonPath, cleanId, 'global').profile;
  if (ops.length === 0) return { profile: current, snapshot: null, changed: false, written: [] };
  if (ops.length > 64) throw new StyleProfileError('STYLE_INVALID_ARGS', 'Too many operations in a single applyStyleOps batch.', 2);

  const workingRules = current.rules.map((r) => ({ ...r }));
  for (let i = 0; i < ops.length; i++) {
    const item = ops[i];
    if (!isPlainObject(item) || hasForbiddenOwnKeys(item)) {
      throw new StyleProfileError('STYLE_INVALID_ARGS', `Invalid style operation at index ${i}.`, 2);
    }
    const op = String(item.op || '').trim().toUpperCase();
    if (op === 'ADD') {
      if (!STYLE_SCOPES.includes(item.scope)) {
        throw new StyleProfileError('STYLE_INVALID_SCOPE', `ADD requires a valid scope (${STYLE_SCOPES.join(', ')}).`, 1, { allowedScopes: [...STYLE_SCOPES] });
      }
      const ruleCheck = validateStyleRule(item.rule, { scope: item.scope, existingRules: workingRules, op: 'ADD' });
      if (!ruleCheck.ok) throwFirstValidationError(ruleCheck);
      workingRules.push({ id: `TMP-${i + 1}`, scope: item.scope, rule: item.rule.trim() });
    } else if (op === 'UPDATE' || op === 'DELETE') {
      const targetId = typeof item.ruleId === 'string' ? item.ruleId.trim() : '';
      const idx = workingRules.findIndex((r) => r.id === targetId);
      if (!targetId || idx === -1) {
        throw new StyleProfileError('STYLE_RULE_NOT_FOUND', `Rule "${targetId || '?'}" does not exist in "${cleanId}".`, 1, { id: cleanId, ruleId: targetId });
      }
      if (op === 'DELETE') {
        workingRules.splice(idx, 1);
      } else {
        const nextScope = item.scope !== undefined && item.scope !== null && item.scope !== '' ? item.scope : workingRules[idx].scope;
        if (!STYLE_SCOPES.includes(nextScope)) {
          throw new StyleProfileError('STYLE_INVALID_SCOPE', `Invalid scope "${nextScope}".`, 1, { allowedScopes: [...STYLE_SCOPES] });
        }
        const nextRuleText = item.rule !== undefined ? item.rule : workingRules[idx].rule;
        const ruleCheck = validateStyleRule(nextRuleText, {
          scope: nextScope, existingRules: workingRules, op: 'UPDATE', targetRuleId: targetId,
        });
        if (!ruleCheck.ok) throwFirstValidationError(ruleCheck);
        workingRules[idx] = { id: targetId, scope: nextScope, rule: nextRuleText.trim() };
      }
    } else {
      throw new StyleProfileError('STYLE_INVALID_ARGS', `Unsupported style operation "${item.op}".`, 2);
    }
  }

  if (workingRules.length > STYLE_MAX_RULES) {
    throw new StyleProfileError('STYLE_RULE_CAP_EXCEEDED', `Style profile cannot exceed ${STYLE_MAX_RULES} rules (got ${workingRules.length}).`, 1, {
      count: workingRules.length, maxRules: STYLE_MAX_RULES,
    });
  }

  const renumbered = workingRules.map((r, idx) => ({ id: `R-${String(idx + 1).padStart(2, '0')}`, scope: r.scope, rule: r.rule }));
  if (renumbered.length === current.rules.length && renumbered.every((r, idx) => r.scope === current.rules[idx].scope && r.rule === current.rules[idx].rule)) {
    return { profile: current, snapshot: null, changed: false, written: [] };
  }

  const rawBefore = fs.readFileSync(jsonPath, 'utf8');
  const existingSnaps = listStyleSnapshots(stylesHome, cleanId);
  const maxSnapNum = existingSnaps.length > 0 ? existingSnaps[existingSnaps.length - 1].num : 0;
  const check = sanitizeAndValidateStyleProfile({
    ...current, updatedAt: todayIsoDate(), generation: Math.max(current.generation, maxSnapNum) + 1, rules: renumbered,
  });
  if (!check.ok) throwFirstValidationError(check);

  const snap = archiveStyleSnapshot(stylesHome, cleanId, rawBefore, current.generation);
  const { jsonPath: outJson, mdPath: outMd } = writeGlobalStyleFiles(stylesHome, check.profile);
  return { profile: check.profile, snapshot: snap.label, changed: true, written: [outJson, outMd] };
}

export function importStyleProfile({ inPath, asId, label, overwrite = false, cwd, env = process.env } = {}) {
  const absIn = assertSafeStyleImportFile(inPath, cwd);
  let parsed;
  try {
    parsed = JSON.parse(fs.readFileSync(absIn, 'utf8'));
  } catch {
    throw new StyleProfileError('STYLE_IMPORT_INVALID_JSON', 'Imported style file is not valid JSON.', 1);
  }
  if (!isPlainObject(parsed) || hasForbiddenOwnKeys(parsed)) {
    throw new StyleProfileError('STYLE_INVALID_SCHEMA', 'Imported style file root must be a plain JSON object.', 1);
  }

  const origCheck = sanitizeAndValidateStyleProfile(parsed, { sourceLabel: 'import' });
  if (!origCheck.ok) {
    const blockingErr = origCheck.errors.find((e) => !((asId && e.code === 'STYLE_INVALID_ID') || (label !== undefined && e.code === 'STYLE_INVALID_LABEL')));
    if (blockingErr) throwFirstValidationError({ errors: [blockingErr, ...origCheck.errors] });
  }

  const targetId = asId !== undefined && asId !== null && asId !== '' ? assertValidStyleIdArg(asId, 'asId') : assertValidStyleIdArg(parsed.id, 'id');
  const stylesHome = resolveStylesHome({ env });
  const jsonPath = path.join(stylesHome, `${targetId}.style.json`);
  const mdPath = path.join(stylesHome, `${targetId}.md`);
  assertSafeLeafWrite(jsonPath, stylesHome);
  assertSafeLeafWrite(mdPath, stylesHome);

  let snapshot = null;
  let nextGen = Number.isInteger(parsed.generation) && parsed.generation >= 1 ? parsed.generation : 1;
  if (safeLstat(jsonPath)) {
    if (!overwrite) {
      throw new StyleProfileError('STYLE_ALREADY_EXISTS', `Global style profile "${targetId}" already exists; pass --as <new-id> or --overwrite.`, 1, { id: targetId });
    }
    const { raw, gen } = readRawStyleWithGen(jsonPath, 1);
    const snap = archiveStyleSnapshot(stylesHome, targetId, raw, gen);
    snapshot = snap.label;
    nextGen = Math.max(gen + 1, snap.num + 1);
  }

  const finalCheck = sanitizeAndValidateStyleProfile({
    ...parsed, schema: STYLE_SCHEMA, id: targetId,
    label: label !== undefined && label !== null ? label : parsed.label,
    updatedAt: todayIsoDate(), generation: nextGen,
  }, { sourceLabel: 'import-final' });
  if (!finalCheck.ok) throwFirstValidationError(finalCheck);

  writeGlobalStyleFiles(stylesHome, finalCheck.profile);
  return { profile: finalCheck.profile, path: jsonPath, mdPath, snapshot };
}

export function exportStyleProfile({ id, outPath, source, cwd, env = process.env } = {}) {
  const cleanId = assertValidStyleIdArg(id, 'id');
  if (typeof outPath !== 'string' || !outPath.trim()) throw new StyleProfileError('STYLE_INVALID_ARGS', '--out <file> path is required.', 2);
  const wsDir = resolveWorkspaceDir(cwd, { mustExist: true });
  const absOut = resolveInsideCwd(wsDir, outPath);
  assertSafeLeafWrite(absOut, wsDir, outPath);

  const loaded = loadStyleProfile({ id: cleanId, source, cwd: wsDir, env });
  const serialized = JSON.stringify(loaded.profile, null, 2) + '\n';
  const priv = detectPrivacyViolation(serialized);
  if (priv) throw new StyleProfileError('STYLE_PRIVACY_VIOLATION', `Export blocked by zero-privacy guard (${priv.category}).`, 1, { category: priv.category });
  const spoil = detectPaperSpoiler(serialized);
  if (spoil) throw new StyleProfileError('STYLE_PAPER_SPECIFIC_SPOILER', `Export blocked by anti-spoiler guard (${spoil.category}).`, 1, { category: spoil.category });

  atomicWriteFile(absOut, serialized);
  return {
    profile: loaded.profile,
    source: loaded.source,
    outPath: absOut,
    relOutPath: path.relative(wsDir, absOut).split(path.sep).join('/'),
  };
}

export function cloneStyleProfile({ fromId, toId, label, source, cwd, env = process.env } = {}) {
  const cleanFrom = assertValidStyleIdArg(fromId, 'fromId');
  const cleanTo = assertValidStyleIdArg(toId, 'toId');
  const src = loadStyleProfile({ id: cleanFrom, source, cwd, env });

  const stylesHome = resolveStylesHome({ env });
  const jsonPath = path.join(stylesHome, `${cleanTo}.style.json`);
  const mdPath = path.join(stylesHome, `${cleanTo}.md`);
  assertSafeLeafWrite(jsonPath, stylesHome);
  assertSafeLeafWrite(mdPath, stylesHome);
  if (safeLstat(jsonPath)) throw new StyleProfileError('STYLE_ALREADY_EXISTS', `Global style profile "${cleanTo}" already exists.`, 1, { id: cleanTo });

  const defaultCloneLabel = sliceCodePoints(`${src.profile.label} (${cleanTo})`, STYLE_LABEL_MAX_CHARS);
  const check = sanitizeAndValidateStyleProfile({
    schema: STYLE_SCHEMA, id: cleanTo,
    label: label !== undefined && label !== null ? label : defaultCloneLabel,
    description: src.profile.description, updatedAt: todayIsoDate(), generation: 1,
    clonedFrom: src.profile.id, rules: src.profile.rules.map((r) => ({ ...r })),
  });
  if (!check.ok) throwFirstValidationError(check);

  writeGlobalStyleFiles(stylesHome, check.profile);
  return { profile: check.profile, fromId: src.profile.id, fromSource: src.source, path: jsonPath, mdPath };
}

export function setDefaultStyle({ id, clear = false, env = process.env } = {}) {
  const stylesHome = resolveStylesHome({ env });
  if (clear) {
    if (id !== undefined && id !== null && String(id).trim() !== '') {
      throw new StyleProfileError('STYLE_INVALID_ARGS', 'Cannot specify both --id and --clear.', 2);
    }
    writeStylesIndex(stylesHome, { defaultStyleId: null });
    return { defaultStyleId: null };
  }
  const cleanId = assertValidStyleIdArg(id, 'id');
  loadStyleProfile({ id: cleanId, source: 'global', env });
  writeStylesIndex(stylesHome, { defaultStyleId: cleanId });
  return { defaultStyleId: cleanId };
}

export function deleteStyleProfile({ id, source, cwd, env = process.env } = {}) {
  const cleanId = assertValidStyleIdArg(id, 'id');
  assertWritableGlobalSource(source, cleanId, 'Project style profiles in inputs/author-styles/ are read-only and cannot be deleted.');

  const stylesHome = resolveStylesHome({ env });
  const jsonPath = requireGlobalStyleFile(stylesHome, cleanId, cwd, env);
  const mdPath = path.join(stylesHome, `${cleanId}.md`);
  assertSafeLeafWrite(jsonPath, stylesHome);

  const { raw, gen } = readRawStyleWithGen(jsonPath, 1);
  const snap = archiveStyleSnapshot(stylesHome, cleanId, raw, gen);
  fs.unlinkSync(jsonPath);
  const mdSt = safeLstat(mdPath);
  if (mdSt && !mdSt.isSymbolicLink() && mdSt.isFile()) fs.unlinkSync(mdPath);
  if (readStylesIndex(stylesHome).defaultStyleId === cleanId) writeStylesIndex(stylesHome, { defaultStyleId: null });
  return { deleted: true, id: cleanId, snapshot: snap.label };
}

export function rollbackStyleProfile({ id, toGen, source, cwd, env = process.env } = {}) {
  const cleanId = assertValidStyleIdArg(id, 'id');
  assertWritableGlobalSource(source, cleanId, 'Project style profiles in inputs/author-styles/ are read-only and cannot be rolled back.');

  const stylesHome = resolveStylesHome({ env });
  const jsonPath = path.join(stylesHome, `${cleanId}.style.json`);
  const mdPath = path.join(stylesHome, `${cleanId}.md`);
  assertSafeLeafWrite(jsonPath, stylesHome);
  assertSafeLeafWrite(mdPath, stylesHome);

  const snaps = listStyleSnapshots(stylesHome, cleanId);
  if (snaps.length === 0) {
    if (!safeLstat(jsonPath) && hasProjectOnlyProfile(cwd, cleanId)) {
      throw new StyleProfileError('STYLE_PROJECT_READONLY', `Style profile "${cleanId}" resides in read-only inputs/author-styles/.`, 1, { id: cleanId });
    }
    throw new StyleProfileError('STYLE_SNAPSHOT_NOT_FOUND', `No snapshots exist for style profile "${cleanId}".`, 1, { id: cleanId, available: [] });
  }

  const live = safeLstat(jsonPath) ? readRawStyleWithGen(jsonPath, null) : { raw: null, gen: null };
  let targetSnap = null;
  if (toGen !== undefined && toGen !== null && String(toGen).trim() !== '') {
    const m = /^(?:gen-)?(\d{1,6})$/i.exec(String(toGen).trim());
    if (!m) throw new StyleProfileError('STYLE_INVALID_ARGS', `Invalid --to snapshot identifier "${toGen}" (expected gen-NNN).`, 2);
    const wantNum = Number.parseInt(m[1], 10);
    targetSnap = snaps.find((s) => s.num === wantNum) || null;
    if (!targetSnap) {
      throw new StyleProfileError('STYLE_SNAPSHOT_NOT_FOUND', `Snapshot "${toGen}" was not found for "${cleanId}".`, 1, {
        id: cleanId, toGen: String(toGen), available: snaps.map((s) => s.label),
      });
    }
  } else if (live.gen !== null) {
    for (let i = snaps.length - 1; i >= 0; i--) {
      if (snaps[i].num < live.gen) {
        targetSnap = snaps[i];
        break;
      }
    }
    if (!targetSnap) targetSnap = snaps[snaps.length - 1];
  } else {
    targetSnap = snaps[snaps.length - 1];
  }

  let snapParsed;
  try {
    snapParsed = JSON.parse(fs.readFileSync(targetSnap.path, 'utf8'));
  } catch {
    throw new StyleProfileError('CORRUPT_STYLE_FILE_SKIPPED', `Snapshot "${targetSnap.label}" contains invalid JSON.`, 1);
  }
  const check = sanitizeAndValidateStyleProfile(snapParsed, { sourceLabel: `snapshot:${targetSnap.label}` });
  if (!check.ok) throwFirstValidationError(check);

  let preRollbackSnapshot = null;
  if (live.raw !== null && live.raw !== fs.readFileSync(snaps[snaps.length - 1].path, 'utf8')) {
    preRollbackSnapshot = archiveStyleSnapshot(stylesHome, cleanId, live.raw, live.gen || 1).label;
  }

  writeGlobalStyleFiles(stylesHome, check.profile);
  return { profile: check.profile, id: cleanId, toGen: targetSnap.label, restoredFrom: targetSnap.label, snapshot: preRollbackSnapshot };
}

const MODE_ALIASES = Object.freeze({
  A: 'A', 'FULL-PAPER': 'A', B: 'B', 'PDF-MARKDOWN': 'B', C: 'C', 'WRITING-STANDARDS': 'C', D: 'D', 'BIB-AUDIT': 'D', E: 'E', 'PAPER-REVISION': 'E',
});

export function selectActiveStyle({ cwd, id, none = false, source, mode = '', env = process.env } = {}) {
  const wsDir = resolveWorkspaceDir(cwd, { mustExist: true });
  let canonMode = '';
  if (mode !== undefined && mode !== null && String(mode).trim() !== '') {
    const key = String(mode).trim().toUpperCase();
    if (!Object.hasOwn(MODE_ALIASES, key)) throw new StyleProfileError('STYLE_INVALID_ARGS', `Unknown mode "${mode}" (expected A..E).`, 2);
    canonMode = MODE_ALIASES[key];
    if (canonMode === 'B' || canonMode === 'D') {
      throw new StyleProfileError('STYLE_SELECTION_NOT_APPLICABLE', `Mode ${canonMode} bypasses personal style selection.`, 1, { mode: canonMode });
    }
  }

  const hasId = id !== undefined && id !== null && String(id).trim() !== '';
  if (Boolean(none) === hasId) {
    throw new StyleProfileError('STYLE_INVALID_ARGS', none ? 'Specify either --id <id> or --none, not both.' : 'Either --id <id> or --none is required.', 2);
  }

  const jsonAbs = path.join(wsDir, ...ACTIVE_STYLE_JSON_REL.split('/'));
  const mdAbs = path.join(wsDir, ...ACTIVE_STYLE_MD_REL.split('/'));
  assertSafeLeafWrite(jsonAbs, wsDir);
  assertSafeLeafWrite(mdAbs, wsDir);

  let state = 'LOCKED_NONE';
  let active;
  let md;
  if (none) {
    active = { schema: ACTIVE_STYLE_SCHEMA, enabled: false, selectedAt: new Date().toISOString(), mode: canonMode, profile: null };
    md = `# Active Author Style Profile\n\n- Schema: \`${ACTIVE_STYLE_SCHEMA}\`\n- Enabled: \`false\`\n- Status: No personal author style profile mounted for this workspace.\n`;
  } else {
    const loaded = loadStyleProfile({ id, source, cwd: wsDir, env });
    const profileSha256 = crypto.createHash('sha256').update(JSON.stringify(loaded.profile)).digest('hex');
    state = 'LOCKED_ACTIVE';
    active = {
      schema: ACTIVE_STYLE_SCHEMA, enabled: true, selectedAt: new Date().toISOString(),
      mode: canonMode, source: loaded.source, profileSha256, profile: loaded.profile,
    };
    md = renderStyleProfileMarkdown(loaded.profile);
  }

  atomicWriteJson(jsonAbs, active);
  atomicWriteFile(mdAbs, md);
  sealLedgerWrite({ cwd: wsDir, rel: ACTIVE_STYLE_JSON_REL, env });
  sealLedgerWrite({ cwd: wsDir, rel: ACTIVE_STYLE_MD_REL, env });
  return { state, active, written: [ACTIVE_STYLE_JSON_REL, ACTIVE_STYLE_MD_REL] };
}

export function readActiveStyle(cwd) {
  try {
    const wsDir = path.resolve((isPlainObject(cwd) ? cwd.cwd : cwd) || process.cwd());
    const jsonAbs = path.join(wsDir, ...ACTIVE_STYLE_JSON_REL.split('/'));
    const st = safeLstat(jsonAbs);
    if (!st) return { state: 'UNSELECTED', active: null };
    if (st.isSymbolicLink() || !st.isFile() || st.size > STYLE_IMPORT_MAX_BYTES * 2) return { state: 'CORRUPT', active: null };
    const parsed = JSON.parse(fs.readFileSync(jsonAbs, 'utf8'));
    if (!isPlainObject(parsed) || hasForbiddenOwnKeys(parsed) || parsed.schema !== ACTIVE_STYLE_SCHEMA) {
      return { state: 'CORRUPT', active: null };
    }
    if (parsed.enabled === false && parsed.profile === null) return { state: 'LOCKED_NONE', active: parsed };
    if (parsed.enabled === true && isPlainObject(parsed.profile)) {
      const check = sanitizeAndValidateStyleProfile(parsed.profile, { sourceLabel: 'active-style' });
      return check.ok ? { state: 'LOCKED_ACTIVE', active: { ...parsed, profile: check.profile } } : { state: 'CORRUPT', active: null };
    }
    return { state: 'CORRUPT', active: null };
  } catch {
    return { state: 'CORRUPT', active: null };
  }
}
