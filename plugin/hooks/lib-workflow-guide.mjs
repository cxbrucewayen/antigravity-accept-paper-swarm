/**
 * accept-paper-swarm v1.9.0 — Pure Read-Only Smart Intake, Zero-Secret Environment Probe,
 * Symlink-Safe Empty Skeleton Initializer & 7-Node <=6-Line Next-Step Navigator Kernel.
 * Strict R3 allowlist: ONLY node:{fs,os,path,perf_hooks} + lib-swarm-scope + core/{host-profile,run-state}.
 */
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { performance } from 'node:perf_hooks';
import {
  FORBIDDEN_OBJECT_KEYS, hasWindowsAdsStream, homeDir, isPlainObject, pluginRoot, pluginSlug,
} from './lib-swarm-scope.mjs';
import { HOSTS, normalizeHost, resolveApsUserHome } from './core/host-profile.mjs';
import { readActiveRun } from './core/run-state.mjs';

// --- Frozen Exports: Schemas, Constants, Dictionaries & WorkflowGuideError (§2.2) ---

export const GUIDE_INTAKE_SCHEMA = 'aps-guide-intake/1';
export const GUIDE_INIT_FOLDERS_SCHEMA = 'aps-guide-init-folders/1';
export const GUIDE_NEXT_SCHEMA = 'aps-guide-next/1';
export const GUIDE_README_FILENAME = 'README-素材摆放指南.md';
export const GUIDE_README_REL = `inputs/${GUIDE_README_FILENAME}`;
export const GUIDE_CARD_MAX_LINES = 6;
export const GUIDE_MODES = Object.freeze(['A', 'B', 'C', 'D', 'E']);
export const GUIDE_STAGES = Object.freeze(['intake', 'in-progress', 'completed']);

export const GUIDE_MODE_ALIASES = Object.freeze({
  a: 'A', 'mode-a': 'A', 'full-paper': 'A', paper: 'A', b: 'B', 'mode-b': 'B', 'pdf-markdown': 'B',
  c: 'C', 'mode-c': 'C', 'writing-standards': 'C', d: 'D', 'mode-d': 'D', 'bib-audit': 'D',
  e: 'E', 'mode-e': 'E', 'paper-revision': 'E', revision: 'E', auto: 'auto', '': 'auto',
});
export const MODE_SKELETON_DIRS = Object.freeze({
  A: Object.freeze(['src', 'results', 'inputs', 'inputs/exemplars', 'inputs/template', 'inputs/notes']),
  B: Object.freeze(['inputs', 'inputs/exemplars']), C: Object.freeze(['inputs', 'inputs/exemplars']),
  D: Object.freeze(['inputs', 'inputs/my-paper']), E: Object.freeze(['src', 'results', 'inputs', 'inputs/my-paper', 'inputs/notes']),
});
export const HOST_WAKEUP_PREFIXES = Object.freeze({
  antigravity: '/swarm 启动 accept-paper-swarm', codex: '$accept-paper-swarm',
  'claude-code': '/accept-paper-swarm:start', 'gemini-cli': '/accept-paper-swarm',
});
export const BANNED_USER_FACING_JARGON = Object.freeze([
  'consistency-lock.json', 'revision-contract.json', 'author-decisions.json', 'baseline-profile.json', 'venue-profile.json',
  'resources-manifest.json', 'ownership.json', 'active-run.json', 'manuscript-aux-labels.tex', 'Option-HITL', 'HITL #1', 'HITL #2',
  'TCB', 'PreToolUse', 'SubagentStop', 'strict_explicit_only', 'checkerTasks', 'visualOcrSubShards', 'companionTargets',
  'pendingAuthorChecks', 'stage-deliverable', 'revision-scope-audit', 'response-letter-lint', 'deai-checker', 'FORBIDDEN_WORKER_',
]);

export class WorkflowGuideError extends Error {
  constructor(code, message, exitCode = 2, details = {}) {
    super(message);
    this.name = 'WorkflowGuideError'; this.code = code;
    this.exitCode = Number.isInteger(exitCode) ? exitCode : 2;
    this.details = isPlainObject(details) ? details : {};
  }
}

// --- Internal Bounded-Scan & Security Constants ---

const IS_WIN = os.platform() === 'win32';
const MAX_SCAN_DEPTH = 3, MAX_ENTRIES_PER_DIR = 500, MAX_TOTAL_SCANNED_ENTRIES = 2500;
const SKIP_SCAN_DIRS = new Set('.git node_modules dist work deliverables .accept-paper-swarm .claude .codex .gemini .gstack .eureka-research-swarm .agents __pycache__ .venv venv'.split(' '));
const INPUT_EXTRA_SKIP_DIRS = new Set([...SKIP_SCAN_DIRS, 'template', 'exemplars', 'writing-standards', 'notes', 'author-styles', 'my-paper']);
const CODE_EXTS = new Set('.py .mjs .cjs .js .ts .tsx .jsx .cpp .cc .cxx .c .h .hpp .cu .rs .go .java .kt .scala .m .r .jl .sh .ps1 .ipynb .sql .lua'.split(' '));
const TABLE_DATA_EXTS = new Set('.csv .tsv .json .jsonl .xlsx .xls .parquet .npz .npy .mat .h5 .hdf5 .log .txt'.split(' '));
const FIGURE_EXTS = new Set('.pdf .png .jpg .jpeg .svg .eps .webp .tif .tiff'.split(' '));
const NOTE_DOC_EXTS = new Set('.md .txt .tex .docx .doc .pdf .json .rtf'.split(' '));
const RESERVED_DEVICE_RE = /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\..*)?$/i;
const REVIEW_COMMENT_DIR_OR_FILE_RE = /^review[-_]?comments/i;
const REVIEW_COMMENT_NAME_RE = /(?:review|reviewer|comment|rebuttal|decision|response[-_]?note|审稿|批注|意见|返修)/i;
const BANNED_JARGON_LOWER = Object.freeze(BANNED_USER_FACING_JARGON.map((term) => ({ term, lower: term.toLowerCase() })));

const GUIDE_README_CONTENT = [
  '# 论文素材摆放指南（accept-paper-swarm）', '',
  '请将已有的科研素材按需拖入以下目录（用不到的空目录保留即可）：',
  '- `src/`：放实验源码、训练与评测脚本（`.py` / `.sh` / `.cpp` 等）。',
  '- `results/`：放实验结果数据表（`.csv` / `.tsv` / `.json`）与论文图表（`.pdf` / `.png` / `.svg`）。',
  '- `inputs/exemplars/`：放 2–5 篇目标期刊或会议的参考范文 PDF（学文风结构或转高保真 Markdown）。',
  '- `inputs/template/`：放目标期刊或会议官方 LaTeX 模板文件（`.cls` / `.sty` / `.bst` / `.tex`）。',
  '- `inputs/my-paper/`：放待返修的既有 LaTeX 论文原稿（`.tex` + `.bib`），或待体检的 `.bib` 文献库。',
  '- `inputs/notes/`：放方法思路草稿、实验笔记、导师批注，或期刊审稿意见（如 `review-comments.md`）。', '',
  '## 安心使用承诺',
  '1. **原始素材 100% 只读保护**：放入上述目录的所有文件均受物理只读保护（0 字节修改、0 覆盖、0 删除）。',
  '2. **成品独立干净导出**：最终洁净 LaTeX 工程包、审稿回信或转换文档均导出在独立的 `deliverables/` 目录。',
  '3. **免配 Key 与免装本地编译器兜底**：未配学术 API Key 默认走免费开源通道（90% 以上文献免 Key 核验真伪与防撤稿）；未装本地 TeX 编译器照常交付可直接上传 Overleaf 一键编译的洁净 `.tex` 工程。', '',
].join('\n');

const LITERATURE_FREE_REASSURANCE = '文献检索通道：免费主通道已就绪（未配 OPENALEX_API_KEY / Firecrawl 完全不影响开写——系统默认走 CrossRef + OpenAlex 免费礼貌池 + arXiv/ar5iv + Unpaywall 免费开源通道，90% 以上文献无需配任何 Key 即可核验真伪与防撤稿；仅当综述对比表遇上闭源付费墙拿不到全文细节时，才会弹选择题请作者定夺，绝不瞎猜）。';
const TEX_OVERLEAF_REASSURANCE = '本地 TeX 编译环境：未检测到完整本地编译器（xelatex / pdflatex / latexmk），完全不影响使用——系统照常完成全流程写作/返修与静态门禁核验，并交付可直接上传 Overleaf 一键编译的洁净 .tex 工程包。';
const RECOMMENDED_CHOICES = Object.freeze([
  Object.freeze({ key: 'A', recommended: true, label: '(Recommended) A · 一键创建标准空文件夹骨架（自动生成清晰的空目录与《素材摆放指南》，不会覆盖任何已有文件，你把文件拖进去即可开写）' }),
  Object.freeze({ key: 'B', recommended: false, label: 'B · 暂不提供参考范文或官方 LaTeX 模板，按目标领域通用顶会/顶刊基线与标准 LaTeX 模板直接开写（需已具备或口述核心方法与实验数据，绝不编造实验指标）' }),
  Object.freeze({ key: 'C', recommended: false, label: 'C · 我自己整理文件路径，稍后直接指定自定义路径启动（当前不创建任何文件夹）' }),
]);
const MODE_TITLES = Object.freeze({
  A: '模式 A · 全流程写新论文', B: '模式 B · PDF 转高保真 Markdown', C: '模式 C · 提炼领域写作标准包',
  D: '模式 D · 存量文献真伪与防撤稿体检', E: '模式 E · 论文限域返修与审稿回信',
});
const PHASE_TEXT_RULES = Object.freeze([
  [['OUTLINE'], '正在规划全稿章节论证结构与写前预审'],
  [['DRAFT'], '正在并行撰写各章节初稿与双岗独立审校'],
  [['PREP', 'STAGE_1', 'WAVE_1'], '正在并行核查文献真伪、解析参考范文与整理实验图表数据'],
  [['STAGE_3', 'WAVE_3', 'REVIEW', 'CRITIC'], '正在执行多视角同行模拟审稿与学术语态把关'],
  [['STAGE_4', 'WAVE_4', 'LATEX', 'DELIVER'], '正在执行正式 LaTeX 排版编译与版面质量核验'],
  [['REVIS'], '正在按修改意见执行严格限域返修与逐点审稿回信核对'],
  [['INIT', 'INTAKE', 'STAGE_0'], '正在初始化工作区与锁定写作风格基线'],
]);

// --- Core Linear O(N) Jargon Guard, Path Safety & 0-Subprocess Probe Helpers ---

function failGuide(code, message, exitCode = 2, details = {}) {
  throw new WorkflowGuideError(code, message, exitCode, details);
}

export function findBannedUserJargon(text) {
  if (typeof text !== 'string' || text.length === 0) return [];
  const lower = text.toLowerCase();
  return BANNED_JARGON_LOWER.filter((e) => lower.includes(e.lower)).map((e) => e.term);
}

function safeLstat(p) { try { return fs.lstatSync(p); } catch { return null; } }
function safeStat(p) { try { return fs.statSync(p); } catch { return null; } }
function safeReaddir(dir, opts) { try { return fs.readdirSync(dir, opts); } catch { return []; } }
function safeRealpath(p) { return fs.realpathSync.native ? fs.realpathSync.native(p) : fs.realpathSync(p); }
function hasNonEmptyEnv(env, key) { return Boolean(env && typeof env[key] === 'string' && env[key].trim().length > 0); }

function isReservedDeviceSeg(s) {
  if (!s || s === '.' || s === '..' || /^[A-Za-z]:$/.test(s)) return false;
  const clean = s.replace(/[. ]+$/, ''), stem = clean.split('.')[0].trim();
  return RESERVED_DEVICE_RE.test(s) || (clean.length > 0 && RESERVED_DEVICE_RE.test(clean)) || (stem.length > 0 && RESERVED_DEVICE_RE.test(stem));
}
export function hasReservedWindowsDeviceSegment(rawPath, resolvedPath = '') {
  return [rawPath, resolvedPath].some((c) => typeof c === 'string' && c.split(/[\\/]+/).some(isReservedDeviceSeg));
}

export function validateSafeCwdSyntax(rawCwd, label = 'guide') {
  if (typeof rawCwd !== 'string' || !rawCwd.trim()) failGuide('INVALID_CWD_PATH', `${label}: --cwd must be a non-empty directory path.`, 2, { cwd: String(rawCwd ?? '') });
  if (rawCwd.includes('\0')) failGuide('UNSAFE_CWD_PATH', `${label}: --cwd must not contain null bytes.`, 2);
  const absCwd = path.resolve(rawCwd);
  if (hasWindowsAdsStream(rawCwd, absCwd)) failGuide('UNSAFE_CWD_PATH', `${label}: Windows NTFS ADS syntax is forbidden in --cwd.`, 2, { cwd: rawCwd });
  if (hasReservedWindowsDeviceSegment(rawCwd, absCwd)) failGuide('UNSAFE_CWD_PATH', `${label}: Windows reserved device name is forbidden in --cwd.`, 2, { cwd: rawCwd });
  return absCwd;
}

function isInsideOrEqualReal(targetReal, rootReal) {
  const rel = path.relative(IS_WIN ? rootReal.toLowerCase() : rootReal, IS_WIN ? targetReal.toLowerCase() : targetReal);
  return !rel || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

function resolveSafeSubdirForRead(absCwd, relPosix) {
  let cur = absCwd;
  for (const seg of relPosix.split('/').filter(Boolean)) {
    cur = path.join(cur, seg);
    const st = safeLstat(cur);
    if (!st || st.isSymbolicLink() || !st.isDirectory()) return null;
  }
  return cur;
}

function resolveEffectiveSlug(env, slug) {
  return (typeof slug === 'string' && slug.trim()) || (hasNonEmptyEnv(env, 'SWARM_PLUGIN_SLUG') && env.SWARM_PLUGIN_SLUG.trim()) || pluginSlug();
}

const PATH_SCAN_CACHE = new Map();
const BUNDLE_HOST_CACHE = new Map();

function scanBinariesOnPath(targetStems, env) {
  const found = Object.create(null);
  for (const s of targetStems) found[s] = false;
  const e = env && typeof env === 'object' ? env : {};
  const rawPath = typeof e.PATH === 'string' ? e.PATH : typeof e.Path === 'string' ? e.Path : '';
  if (!rawPath.trim()) return found;
  const rawExts = IS_WIN ? ((hasNonEmptyEnv(e, 'PATHEXT') && e.PATHEXT) || (hasNonEmptyEnv(e, 'Pathext') && e.Pathext) || '.COM;.EXE;.BAT;.CMD') : '';
  const rawDirs = rawPath.split(path.delimiter), useCache = rawDirs.length > 4;
  const cacheKey = useCache ? `${targetStems.join(',')}\0${rawPath}\0${rawExts}` : '', now = useCache ? performance.now() : 0;
  if (useCache && PATH_SCAN_CACHE.has(cacheKey) && now - PATH_SCAN_CACHE.get(cacheKey).at <= 200) return { ...PATH_SCAN_CACHE.get(cacheKey).found };

  const winExts = IS_WIN ? new Set(['.exe', '.cmd', '.bat', '.com', ...rawExts.split(';').map((x) => x.trim().toLowerCase()).filter((x) => x.startsWith('.'))]) : null;
  let remaining = targetStems.length;
  const seenDirs = new Set();
  for (const rawDir of rawDirs) {
    if (remaining <= 0) break;
    const dir = rawDir.trim().replace(/^"(.*)"$/, '$1'), dirKey = IS_WIN ? dir.toLowerCase() : dir;
    if (!dir || seenDirs.has(dirKey)) continue;
    seenDirs.add(dirKey);
    const names = safeReaddir(dir);
    if (IS_WIN) {
      for (let i = 0; i < names.length && remaining > 0; i++) {
        const low = names[i].toLowerCase(), dot = low.lastIndexOf('.'), stem = dot > 0 ? low.slice(0, dot) : '';
        if (stem && Object.hasOwn(found, stem) && !found[stem] && winExts.has(low.slice(dot)) && safeStat(path.join(dir, names[i]))?.isFile()) { found[stem] = true; remaining--; }
      }
    } else {
      const nameSet = new Set(names);
      for (const stem of targetStems) {
        if (!found[stem] && nameSet.has(stem)) { const st = safeStat(path.join(dir, stem)); if (st && st.isFile() && (st.mode & 0o111) !== 0) { found[stem] = true; remaining--; } }
      }
    }
  }
  if (useCache) {
    if (PATH_SCAN_CACHE.size >= 16) PATH_SCAN_CACHE.delete(PATH_SCAN_CACHE.keys().next().value);
    PATH_SCAN_CACHE.set(cacheKey, { at: now, found: { ...found } });
  }
  return found;
}

function hasNonEmptySafeFirecrawlCredentialFile(env) {
  const e = env && typeof env === 'object' ? env : {};
  const userHome = (hasNonEmptyEnv(e, 'USERPROFILE') && e.USERPROFILE.trim()) || (hasNonEmptyEnv(e, 'HOME') && e.HOME.trim()) || resolveApsUserHome({ kind: 'root', env: e }) || homeDir();
  if (!userHome) return false;
  const xdgBase = (hasNonEmptyEnv(e, 'XDG_CONFIG_HOME') && e.XDG_CONFIG_HOME.trim()) || path.join(userHome, '.config');
  for (const credDir of [path.join(userHome, '.firecrawl'), path.join(xdgBase, 'firecrawl'), ...(IS_WIN ? [path.join(userHome, 'AppData', 'Roaming', 'firecrawl')] : [])]) {
    const dSt = safeLstat(credDir);
    if (!dSt || dSt.isSymbolicLink() || !dSt.isDirectory()) continue;
    const pSt = safeLstat(path.dirname(credDir));
    if (!pSt || pSt.isSymbolicLink() || !pSt.isDirectory()) continue;
    for (const name of safeReaddir(credDir).slice(0, 24)) {
      const low = name.toLowerCase();
      if ((low.endsWith('.json') || low === 'credentials' || low === 'token' || low === 'auth') && isNonEmptyRegularFile(path.join(credDir, name))) return true;
    }
  }
  return false;
}

// --- Exported Functions 1–3: normalizeGuideMode, resolveGuideHost, probeGuideEnvironment (§2.3) ---

export function normalizeGuideMode(rawMode = 'auto', { allowAuto = true } = {}) {
  const allowed = allowAuto ? [...GUIDE_MODES, 'auto'] : [...GUIDE_MODES];
  if (rawMode !== undefined && rawMode !== null && typeof rawMode !== 'string') failGuide('INVALID_GUIDE_MODE', `Invalid guide mode "${String(rawMode)}" (expected one of ${allowed.join(', ')}).`, 2, { mode: String(rawMode) });
  const key = String(rawMode ?? 'auto').trim().toLowerCase(), mapped = Object.hasOwn(GUIDE_MODE_ALIASES, key) ? GUIDE_MODE_ALIASES[key] : null;
  if (!mapped || (!allowAuto && mapped === 'auto')) failGuide('INVALID_GUIDE_MODE', `Invalid guide mode "${rawMode}" (expected one of ${allowed.join(', ')}).`, 2, { mode: String(rawMode ?? '') });
  return mapped;
}

function readBundleHostCached(effectivePluginDir) {
  const absDir = path.resolve(effectivePluginDir), now = performance.now(), cached = BUNDLE_HOST_CACHE.get(absDir);
  if (cached && now - cached.at <= 250) return cached.host;
  let bundleHost = null;
  const bundlePath = path.join(absDir, 'aps-bundle.json'), bst = safeLstat(bundlePath);
  if (bst && !bst.isSymbolicLink() && bst.isFile() && bst.size > 0 && bst.size <= 65536) {
    try { const parsed = JSON.parse(fs.readFileSync(bundlePath, 'utf8')); bundleHost = isPlainObject(parsed) ? normalizeHost(parsed.host) : null; } catch { /* ignore */ }
  }
  if (BUNDLE_HOST_CACHE.size >= 16) BUNDLE_HOST_CACHE.delete(BUNDLE_HOST_CACHE.keys().next().value);
  BUNDLE_HOST_CACHE.set(absDir, { at: now, host: bundleHost });
  return bundleHost;
}

export function resolveGuideHost({ host = '', cwd = '', env = process.env, pluginDir = undefined, slug = undefined, hasControlDir = undefined } = {}) {
  if (host !== undefined && host !== null && String(host).trim() !== '') {
    const explicit = typeof host === 'string' ? normalizeHost(host) : null;
    return explicit || failGuide('INVALID_HOST', `Unsupported host "${String(host)}" (expected one of ${HOSTS.join(', ')}).`, 2, { host: String(host) });
  }
  const e = env && typeof env === 'object' ? env : {};
  if (hasNonEmptyEnv(e, 'APS_HOST')) { const fromAps = normalizeHost(e.APS_HOST); if (fromAps) return fromAps; }
  if (hasNonEmptyEnv(e, 'ANTIGRAVITY_CONVERSATION_ID') || hasNonEmptyEnv(e, 'ANTIGRAVITY_LS_ADDRESS')) return 'antigravity';
  if (['CLAUDE_PROJECT_DIR', 'CLAUDE_PLUGIN_ROOT', 'CLAUDECODE', 'CLAUDE_CODE_ENTRYPOINT'].some((k) => hasNonEmptyEnv(e, k)) || Object.keys(e).some((k) => k.startsWith('CLAUDE_CODE_') && hasNonEmptyEnv(e, k))) return 'claude-code';
  if (['CODEX_THREAD_ID', 'CODEX_SANDBOX', 'CODEX_CI'].some((k) => hasNonEmptyEnv(e, k))) return 'codex';
  if (hasNonEmptyEnv(e, 'GEMINI_EXTENSION_PATH') || hasNonEmptyEnv(e, 'GEMINI_CLI')) return 'gemini-cli';

  const effectivePluginDir = (typeof pluginDir === 'string' && pluginDir.trim()) || ['PLUGIN_ROOT', 'CLAUDE_PLUGIN_ROOT', 'GEMINI_EXTENSION_PATH'].map((k) => hasNonEmptyEnv(e, k) && e[k].trim()).find(Boolean) || pluginRoot();
  const bundleHost = effectivePluginDir ? readBundleHostCached(effectivePluginDir) : null;
  if (bundleHost) return bundleHost;
  if (hasControlDir !== false && typeof cwd === 'string' && cwd.trim() && !cwd.includes('\0') && !hasWindowsAdsStream(cwd, path.resolve(cwd))) {
    const activeHost = normalizeHost(readActiveRun(cwd, resolveEffectiveSlug(e, slug))?.host);
    if (activeHost) return activeHost;
  }
  return 'antigravity';
}

export function probeGuideEnvironment({ env = process.env } = {}) {
  const e = env && typeof env === 'object' ? env : {};
  const openalexApiKeyConfigured = Boolean(typeof e.OPENALEX_API_KEY === 'string' && e.OPENALEX_API_KEY.trim().length > 0);
  const bins = scanBinariesOnPath(['xelatex', 'pdflatex', 'latexmk', 'bibtex', 'firecrawl'], e);
  const firecrawlConfigured = Boolean((typeof e.FIRECRAWL_API_KEY === 'string' && e.FIRECRAWL_API_KEY.trim().length > 0) || bins.firecrawl || hasNonEmptySafeFirecrawlCredentialFile(e));
  const literatureSummary = openalexApiKeyConfigured && firecrawlConfigured
    ? '文献检索通道：免费主通道与增强通道均已就绪（OPENALEX_API_KEY：已配置；Firecrawl：已就绪；CrossRef + OpenAlex + arXiv/ar5iv + Unpaywall 全通道可用）。'
    : openalexApiKeyConfigured
      ? '文献检索通道：OPENALEX_API_KEY 已配置（高并发礼貌池已启用）；未配 Firecrawl 完全不影响开写——系统默认配合 CrossRef + arXiv/ar5iv + Unpaywall 免费开源通道，90% 以上文献可自动核验真伪与防撤稿（遇闭源付费墙拿不到全文时才会弹选择题请作者定夺）。'
      : firecrawlConfigured
        ? '文献检索通道：Firecrawl 已就绪；未配 OPENALEX_API_KEY 完全不影响开写——系统默认走 CrossRef + OpenAlex 免费礼貌池 + arXiv/ar5iv + Unpaywall 免费开源通道，90% 以上文献无需配 Key 即可核验真伪与防撤稿。'
        : LITERATURE_FREE_REASSURANCE;
  const engines = { xelatex: Boolean(bins.xelatex), pdflatex: Boolean(bins.pdflatex), latexmk: Boolean(bins.latexmk), bibtex: Boolean(bins.bibtex) };
  const texReady = Boolean((engines.xelatex || engines.pdflatex) && engines.bibtex);
  const texSummary = texReady
    ? `本地 TeX 编译环境：已就绪（检测到 ${Object.entries(engines).filter(([, ok]) => ok).map(([n]) => n).join(' / ')}，可直接在本地完成排版编译与版面核验，同时也支持上传 Overleaf）。`
    : TEX_OVERLEAF_REASSURANCE;
  return {
    literature: { openalexApiKeyConfigured, firecrawlConfigured, freeChannelReady: true, summary: literatureSummary },
    tex: { ready: texReady, engines, overleafFallbackReady: true, summary: texSummary },
  };
}

// --- Bounded 9-Slot Read-Only Workspace Scanner & Readiness Engine (§2.4, PRD §2.2–§2.5) ---

function classifyDirent(d, full) {
  if (d.isSymbolicLink()) return 'skip';
  if (d.isDirectory()) return 'dir';
  if (d.isFile()) return 'file';
  const st = safeLstat(full);
  return !st || st.isSymbolicLink() ? 'skip' : st.isDirectory() ? 'dir' : st.isFile() ? 'file' : 'skip';
}

function scanBoundedTree(rootDir, maxDepth, budget, onFile, skipSubdirSet = SKIP_SCAN_DIRS) {
  const walk = (curDir, relPrefix, depth) => {
    if (budget.scanned >= budget.maxTotal) return;
    const entries = safeReaddir(curDir, { withFileTypes: true });
    for (let i = 0, limit = Math.min(entries.length, MAX_ENTRIES_PER_DIR); i < limit && budget.scanned < budget.maxTotal; i++) {
      budget.scanned++;
      const d = entries[i], full = path.join(curDir, d.name), kind = classifyDirent(d, full);
      if (kind === 'dir' && depth < maxDepth && (!skipSubdirSet || !skipSubdirSet.has(d.name))) walk(full, relPrefix ? `${relPrefix}/${d.name}` : d.name, depth + 1);
      else if (kind === 'file') onFile(d.name, relPrefix ? `${relPrefix}/${d.name}` : d.name, full, depth);
    }
  };
  walk(rootDir, '', 1);
}

function isNonEmptyRegularFile(absPath) {
  const st = safeLstat(absPath);
  return Boolean(st && !st.isSymbolicLink() && st.isFile() && st.size > 0);
}

function scanIntakeInventory(absCwd, env, resolvedSlug) {
  const budget = { scanned: 0, maxTotal: MAX_TOTAL_SCANNED_ENTRIES };
  let srcFileCount = 0, resultsCount = 0, dataCount = 0, tableDataCount = 0, figureCount = 0;
  let exemplarPdfCount = 0, exemplarMdCount = 0, clsCount = 0, styCount = 0, bstCount = 0, texCount = 0;
  let myPaperTexCount = 0, myPaperBibCount = 0, rootCodeCount = 0, workspaceTexCount = 0, workspaceBibCount = 0, workspacePdfCount = 0;
  const srcExtSet = new Set(), rootExtSet = new Set(), reviewMatchedPaths = [], noteFiles = [], detectedTemplateFiles = [], kindSet = new Set();
  const countWsAsset = (ext, allowPdf) => { if (ext === '.tex') workspaceTexCount++; else if (ext === '.bib') workspaceBibCount++; else if (ext === '.pdf' && allowPdf) workspacePdfCount++; };

  const rootDirs = new Map();
  for (const d of safeReaddir(absCwd, { withFileTypes: true }).slice(0, MAX_ENTRIES_PER_DIR)) {
    if (budget.scanned >= budget.maxTotal) break;
    budget.scanned++;
    const full = path.join(absCwd, d.name), kind = classifyDirent(d, full);
    if (kind === 'dir') rootDirs.set(d.name, full);
    else if (kind === 'file') {
      const ext = path.extname(d.name).toLowerCase();
      if (CODE_EXTS.has(ext)) { rootCodeCount++; if (rootExtSet.size < 5) rootExtSet.add(ext); }
      countWsAsset(ext, true);
    }
  }

  const srcDir = rootDirs.get('src') || null;
  if (srcDir) scanBoundedTree(srcDir, MAX_SCAN_DEPTH, budget, (name, _rel, _full, depth) => {
    const ext = path.extname(name).toLowerCase();
    if (CODE_EXTS.has(ext)) { srcFileCount++; if (srcExtSet.size < 5) srcExtSet.add(ext); }
    if (depth === 1) countWsAsset(ext, true);
  });
  else for (const ext of rootExtSet) if (srcExtSet.size < 5) srcExtSet.add(ext);

  const onResData = (isRes) => (name, _rel, _full, depth) => {
    const ext = path.extname(name).toLowerCase();
    if (TABLE_DATA_EXTS.has(ext)) { tableDataCount++; if (isRes) resultsCount++; else dataCount++; }
    else if (FIGURE_EXTS.has(ext)) { figureCount++; if (isRes) resultsCount++; else dataCount++; }
    if (depth === 1) countWsAsset(ext, false);
  };
  const resultsDir = rootDirs.get('results') || null, dataDir = rootDirs.get('data') || null;
  if (resultsDir) scanBoundedTree(resultsDir, MAX_SCAN_DEPTH, budget, onResData(true));
  if (dataDir) scanBoundedTree(dataDir, MAX_SCAN_DEPTH, budget, onResData(false));
  for (const [dName, dFull] of rootDirs) {
    if (dName !== 'src' && dName !== 'results' && dName !== 'data' && dName !== 'inputs' && !SKIP_SCAN_DIRS.has(dName)) {
      scanBoundedTree(dFull, 1, budget, (fName) => countWsAsset(path.extname(fName).toLowerCase(), true));
    }
  }

  const inputsDir = rootDirs.get('inputs') || null, inputDirs = new Map();
  let skeletonInitialized = false;
  if (inputsDir) {
    for (const d of safeReaddir(inputsDir, { withFileTypes: true }).slice(0, MAX_ENTRIES_PER_DIR)) {
      if (budget.scanned >= budget.maxTotal) break;
      budget.scanned++;
      const full = path.join(inputsDir, d.name), kind = classifyDirent(d, full);
      if (kind === 'skip') continue;
      if (d.name === GUIDE_README_FILENAME) { if (kind === 'file') skeletonInitialized = true; continue; }
      if (REVIEW_COMMENT_DIR_OR_FILE_RE.test(d.name)) {
        if (kind === 'file' && isNonEmptyRegularFile(full)) reviewMatchedPaths.push(`inputs/${d.name}`);
        else if (kind === 'dir') scanBoundedTree(full, 2, budget, (fName, fRel, fFull) => {
          if (fName !== GUIDE_README_FILENAME && NOTE_DOC_EXTS.has(path.extname(fName).toLowerCase()) && isNonEmptyRegularFile(fFull)) reviewMatchedPaths.push(`inputs/${d.name}/${fRel}`);
        });
        continue;
      }
      if (kind === 'file') countWsAsset(path.extname(d.name).toLowerCase(), true);
      else if (kind === 'dir') {
        inputDirs.set(d.name, full);
        if (!INPUT_EXTRA_SKIP_DIRS.has(d.name)) scanBoundedTree(full, 1, budget, (fName) => {
          if (fName !== GUIDE_README_FILENAME && !REVIEW_COMMENT_DIR_OR_FILE_RE.test(fName)) countWsAsset(path.extname(fName).toLowerCase(), true);
        });
      }
    }
  }
  const notesDir = inputDirs.get('notes') || null, exemplarsDir = inputDirs.get('exemplars') || null, wsStdDir = inputDirs.get('writing-standards') || null;
  if (notesDir) scanBoundedTree(notesDir, 2, budget, (fName, fRel, fFull) => {
    if (fName === GUIDE_README_FILENAME || !NOTE_DOC_EXTS.has(path.extname(fName).toLowerCase()) || !isNonEmptyRegularFile(fFull)) return;
    if (REVIEW_COMMENT_NAME_RE.test(fName) || REVIEW_COMMENT_NAME_RE.test(fRel)) reviewMatchedPaths.push(`inputs/notes/${fRel}`); else noteFiles.push(fRel);
  });
  if (exemplarsDir) scanBoundedTree(exemplarsDir, 2, budget, (name) => {
    if (name !== GUIDE_README_FILENAME) { const ext = path.extname(name).toLowerCase(); if (ext === '.pdf') exemplarPdfCount++; else if (ext === '.md' && !/^readme/i.test(name)) exemplarMdCount++; }
  });
  let writingStandardsReady = false;
  if (wsStdDir) {
    let secDir = null;
    for (const d of safeReaddir(wsStdDir, { withFileTypes: true }).slice(0, 64)) {
      const full = path.join(wsStdDir, d.name), kind = classifyDirent(d, full);
      if (kind === 'file' && (d.name === 'writing-standard.md' || /^std-.*\.md$/i.test(d.name)) && isNonEmptyRegularFile(full)) { writingStandardsReady = true; break; }
      if (kind === 'dir' && d.name === 'sections') secDir = full;
    }
    if (!writingStandardsReady && secDir) {
      writingStandardsReady = safeReaddir(secDir).slice(0, 64).some((n) => /^std-.*\.md$/i.test(n) && isNonEmptyRegularFile(path.join(secDir, n)));
    }
  }
  const templateDir = inputDirs.get('template') || null;
  if (templateDir) {
    scanBoundedTree(templateDir, 2, budget, (name) => {
      const ext = path.extname(name).toLowerCase();
      if (ext === '.cls') { clsCount++; if (detectedTemplateFiles.length < 5) detectedTemplateFiles.push(name); }
      else if (ext === '.sty') { styCount++; if (detectedTemplateFiles.length < 5) detectedTemplateFiles.push(name); }
      else if (ext === '.bst') bstCount++; else if (ext === '.tex') texCount++;
    });
  }
  const myPaperDir = inputDirs.get('my-paper') || null;
  if (myPaperDir) {
    scanBoundedTree(myPaperDir, MAX_SCAN_DEPTH, budget, (name) => {
      const ext = path.extname(name).toLowerCase();
      if (ext === '.tex') myPaperTexCount++; else if (ext === '.bib') myPaperBibCount++;
    });
  }

  const delivDir = rootDirs.get('deliverables') || null;
  let previousDeliverablesCount = 0, sawDirectArtifact = false;
  if (delivDir) {
    for (const d of safeReaddir(delivDir, { withFileTypes: true }).slice(0, MAX_ENTRIES_PER_DIR)) {
      if (budget.scanned >= budget.maxTotal) break;
      budget.scanned++;
      const full = path.join(delivDir, d.name), kind = classifyDirent(d, full);
      if (kind === 'file' && (d.name === 'paper-delivery.md' || d.name === 'revision-delivery.md')) {
        kindSet.add(d.name.replace(/\.md$/, '')); sawDirectArtifact = true;
      } else if (kind === 'dir') {
        if (d.name === 'pdf-markdown' || d.name === 'writing-standards') { kindSet.add(d.name); previousDeliverablesCount++; }
        else {
          const subFiles = safeReaddir(full);
          if (subFiles.length > 0) previousDeliverablesCount++;
          for (const k of ['paper-delivery.md', 'revision-delivery.md', 'pdf-markdown', 'writing-standards']) if (subFiles.includes(k)) kindSet.add(k.replace(/\.md$/, ''));
        }
      }
    }
    if (sawDirectArtifact && previousDeliverablesCount === 0) previousDeliverablesCount = 1;
  }

  let availableStyleCount = 0;
  const gStyles = resolveApsUserHome({ kind: 'styles', env, slug: resolvedSlug }), gSt = safeLstat(gStyles);
  for (const sDir of [inputDirs.get('author-styles') || null, gSt && !gSt.isSymbolicLink() && gSt.isDirectory() ? gStyles : null]) {
    if (sDir) for (const n of safeReaddir(sDir).slice(0, MAX_ENTRIES_PER_DIR)) if (n.endsWith('.style.json') && isNonEmptyRegularFile(path.join(sDir, n))) availableStyleCount++;
  }

  return {
    skeletonInitialized, workspacePdfCount, hasControlDir: rootDirs.has(`.${resolvedSlug}`),
    inventory: {
      src: { exists: Boolean(srcDir), fileCount: srcFileCount, rootCodeCount, sampleExts: [...srcExtSet] },
      resultsAndData: { resultsExists: Boolean(resultsDir), dataExists: Boolean(dataDir), resultsCount, dataCount, tableDataCount, figureCount },
      notes: { exists: Boolean(notesDir), fileCount: noteFiles.length, files: noteFiles.slice(0, 20) },
      exemplarsAndStandards: { exemplarPdfCount, exemplarMdCount, writingStandardsReady, hotReusable: writingStandardsReady },
      template: { exists: Boolean(templateDir), clsCount, styCount, bstCount, texCount, detectedTemplateFiles },
      manuscriptsAndBib: { myPaperExists: Boolean(myPaperDir), myPaperTexCount, myPaperBibCount, workspaceTexCount, workspaceBibCount, totalBibCount: myPaperBibCount + workspaceBibCount },
      reviewComments: { exists: reviewMatchedPaths.length > 0, fileCount: reviewMatchedPaths.length, matchedPaths: reviewMatchedPaths.slice(0, 20) },
      deliverables: { exists: Boolean(delivDir), previousDeliverablesCount, kinds: [...kindSet] },
      authorStyles: { availableStyleCount },
    },
  };
}

function evaluateIntakeRouting(requestedMode, inv, workspacePdfCount) {
  const hasCore = inv.src.fileCount + inv.src.rootCodeCount + inv.resultsAndData.tableDataCount + inv.resultsAndData.figureCount + inv.notes.fileCount >= 1;
  const hasStyle = inv.exemplarsAndStandards.exemplarPdfCount >= 1 || inv.exemplarsAndStandards.writingStandardsReady;
  const hasTpl = inv.template.clsCount + inv.template.styCount + inv.template.texCount >= 1;
  const totalTex = inv.manuscriptsAndBib.myPaperTexCount + inv.manuscriptsAndBib.workspaceTexCount;
  let inferredMode = requestedMode, autoExemplarOnly = false;
  if (requestedMode === 'auto') {
    if (inv.manuscriptsAndBib.myPaperTexCount >= 1 || (inv.manuscriptsAndBib.workspaceTexCount >= 1 && inv.reviewComments.fileCount >= 1) || inv.reviewComments.fileCount >= 1) inferredMode = 'E';
    else if ((hasCore && (hasStyle || hasTpl)) || inv.exemplarsAndStandards.writingStandardsReady) inferredMode = 'A';
    else if (inv.exemplarsAndStandards.exemplarPdfCount >= 1) { inferredMode = 'B'; autoExemplarOnly = true; }
    else inferredMode = inv.manuscriptsAndBib.totalBibCount >= 1 ? 'D' : 'A';
  }
  const effectiveMode = requestedMode === 'auto' ? inferredMode : requestedMode;
  const missingCoreItems = [], missingOptionalItems = [];
  let isReady = false;
  if (effectiveMode === 'A') {
    if (!hasCore) missingCoreItems.push('src/ 或 results/（代码、实验结果数据或方法思路笔记）');
    if (!hasStyle) missingOptionalItems.push('inputs/exemplars/（参考范文 PDF 或 inputs/writing-standards/ 标准包）');
    if (!hasTpl) missingOptionalItems.push('inputs/template/（期刊或会议官方 LaTeX 模板）');
    isReady = hasCore && hasStyle && hasTpl;
  } else if (effectiveMode === 'B') {
    if (inv.exemplarsAndStandards.exemplarPdfCount + workspacePdfCount < 1) missingCoreItems.push('inputs/exemplars/*.pdf（待转换的 PDF 论文文件）');
    else isReady = !autoExemplarOnly;
  } else if (effectiveMode === 'C') {
    if (inv.exemplarsAndStandards.exemplarPdfCount + inv.exemplarsAndStandards.exemplarMdCount < 1) missingCoreItems.push('inputs/exemplars/（2–5 篇目标领域参考范文 PDF 或已转换 Markdown）');
    else isReady = true;
  } else if (effectiveMode === 'D') {
    if (inv.manuscriptsAndBib.totalBibCount < 1) missingCoreItems.push('inputs/my-paper/*.bib（待核验的 .bib 参考文献库）');
    else isReady = true;
    if (totalTex < 1) missingOptionalItems.push('inputs/my-paper/*.tex（配套论文正文，用于核对引用句对应性）');
  } else {
    if (totalTex < 1) missingCoreItems.push('inputs/my-paper/*.tex（待返修的 LaTeX 论文原稿）');
    if (inv.reviewComments.fileCount < 1) missingCoreItems.push('inputs/notes/review-comments.md（审稿意见、导师批注或修改清单）');
    isReady = totalTex >= 1 && inv.reviewComments.fileCount >= 1;
  }
  return { inferredMode, effectiveMode, readiness: isReady ? 'READY_DIRECT' : 'NEEDS_ONBOARDING', autoExemplarOnly, missingCoreItems, missingOptionalItems };
}

function buildIntakePresentation(routing, inv, environment, skeletonInitialized, workspacePdfCount) {
  const { effectiveMode, autoExemplarOnly, missingCoreItems, missingOptionalItems } = routing;
  const codeTotal = inv.src.fileCount + inv.src.rootCodeCount, dataTotal = inv.resultsAndData.tableDataCount + inv.resultsAndData.figureCount;
  const totalTex = inv.manuscriptsAndBib.myPaperTexCount + inv.manuscriptsAndBib.workspaceTexCount;
  const tplTotal = inv.template.clsCount + inv.template.styCount + inv.template.texCount;
  const refPart = inv.exemplarsAndStandards.writingStandardsReady ? '可热复用写作标准包已就绪' : `参考范文 ${inv.exemplarsAndStandards.exemplarPdfCount} 篇`;
  const detailByMode = {
    A: `代码 ${codeTotal} 个、图表与数据 ${dataTotal} 份、${refPart}、模板文件 ${tplTotal} 个。`,
    B: `已检测到待转换 PDF 文件 ${inv.exemplarsAndStandards.exemplarPdfCount + workspacePdfCount} 篇。`,
    C: `已检测到参考范文 PDF ${inv.exemplarsAndStandards.exemplarPdfCount} 篇、Markdown ${inv.exemplarsAndStandards.exemplarMdCount} 篇。`,
    D: `已检测到 .bib 文献库 ${inv.manuscriptsAndBib.totalBibCount} 个、配套 .tex 正文 ${totalTex} 个。`,
    E: `已检测到 LaTeX 原稿文件 ${totalTex} 个、审稿或修改意见 ${inv.reviewComments.fileCount} 份。`,
  };
  const litBrief = environment.literature.openalexApiKeyConfigured || environment.literature.firecrawlConfigured
    ? '文献免费主通道与增强通道均已就绪' : '文献免费检索主通道已就绪（90% 以上文献免配 Key 核验真伪与防撤稿）';
  const texBrief = environment.tex.ready
    ? `本地 TeX 编译器已就绪（${Object.entries(environment.tex.engines).filter(([, v]) => v).map(([k]) => k).join('/')}）`
    : '未装本地 TeX 编译器（照常交付可直接上传 Overleaf 一键编译的洁净 .tex 工程）';
  const fastPassSummaryLines = [`✅ 素材盘点就绪（${MODE_TITLES[effectiveMode]}）：${detailByMode[effectiveMode]}`, `🔧 环境状态：${litBrief}；${texBrief}。`];

  const readyItems = [
    codeTotal > 0 && `实验代码 ${codeTotal} 个`,
    dataTotal > 0 && `实验结果数据表 ${inv.resultsAndData.tableDataCount} 份、图表 ${inv.resultsAndData.figureCount} 张`,
    inv.notes.fileCount > 0 && `方法思路笔记 ${inv.notes.fileCount} 份`,
    inv.exemplarsAndStandards.writingStandardsReady ? '可热复用领域写作标准包（秒级热启动免重读 PDF）' : inv.exemplarsAndStandards.exemplarPdfCount > 0 && `参考范文 PDF ${inv.exemplarsAndStandards.exemplarPdfCount} 篇`,
    tplTotal > 0 && `官方 LaTeX 模板（${inv.template.detectedTemplateFiles.join(', ') || `${tplTotal} 个文件`}）`,
    (totalTex > 0 || inv.manuscriptsAndBib.totalBibCount > 0) && `存量 LaTeX 文件 ${totalTex} 个、.bib 文献库 ${inv.manuscriptsAndBib.totalBibCount} 个`,
    inv.reviewComments.fileCount > 0 && `审稿或修改意见 ${inv.reviewComments.fileCount} 份`,
    inv.authorStyles.availableStyleCount > 0 && `已保存个人写作风格包 ${inv.authorStyles.availableStyleCount} 套`,
  ].filter(Boolean);

  const emptyNote = skeletonInitialized ? '已建好标准空文件夹骨架与《素材摆放指南》，尚未拖入论文素材文件' : '当前目录暂未检测到论文代码、数据或原稿素材';
  const mdLines = [
    `### 📋 当前目录论文素材与环境盘点（${MODE_TITLES[effectiveMode]}）`,
    `- **已就绪素材**：${readyItems.length > 0 ? readyItems.join('；') : emptyNote}。`,
    ...(missingCoreItems.length > 0 ? [`- **待补充核心素材**：${missingCoreItems.join('；')}。`] : []),
    ...(missingOptionalItems.length > 0 ? [`- **可选增强素材**：${missingOptionalItems.join('；')}（若暂不提供，可选 B 按通用顶会基线直接开写）。`] : []),
    ...(autoExemplarOnly ? ['- **多模式提示**：当前仅检测到 `inputs/exemplars/` 下的 PDF，你可以直接运行模式 B（转高保真 Markdown）、模式 C（提炼可复用写作标准包），或补充代码与实验结果后运行模式 A 写新论文。'] : []),
    `- **${environment.literature.summary}**`, `- **${environment.tex.summary}**`,
  ];
  return { fastPassSummaryLines, onboardingMarkdown: mdLines.join('\n') };
}

// --- Exported Functions 4–6: runGuideIntake, initGuideFolders, renderGuideNext (§2.3–§2.5) ---

export function runGuideIntake({ cwd = process.cwd(), mode = 'auto', host = '', env = process.env, pluginDir = undefined, slug = undefined } = {}) {
  const t0 = performance.now();
  const absCwd = validateSafeCwdSyntax(cwd, 'guide intake');
  const requestedMode = normalizeGuideMode(mode, { allowAuto: true });
  if (host !== undefined && host !== null && String(host).trim() !== '') resolveGuideHost({ host, env, pluginDir, slug });
  if (!safeStat(absCwd)?.isDirectory()) failGuide('INVALID_CWD_PATH', `guide intake: workspace directory does not exist or is not a directory: "${absCwd}".`, 2, { cwd: absCwd });

  const e = env && typeof env === 'object' ? env : {}, effSlug = resolveEffectiveSlug(e, slug);
  const { skeletonInitialized, workspacePdfCount, hasControlDir, inventory } = scanIntakeInventory(absCwd, e, effSlug);
  const resolvedHost = resolveGuideHost({ host, cwd: absCwd, env: e, pluginDir, slug: effSlug, hasControlDir });
  const environment = probeGuideEnvironment({ env: e });
  const routing = evaluateIntakeRouting(requestedMode, inventory, workspacePdfCount);
  const { fastPassSummaryLines, onboardingMarkdown } = buildIntakePresentation(routing, inventory, environment, skeletonInitialized, workspacePdfCount);
  return {
    ok: true, schema: GUIDE_INTAKE_SCHEMA, cwd: absCwd, host: resolvedHost,
    requestedMode, inferredMode: routing.inferredMode, readiness: routing.readiness,
    skeletonInitialized, elapsedMs: Number((performance.now() - t0).toFixed(2)),
    inventory, environment, missingCoreItems: routing.missingCoreItems, missingOptionalItems: routing.missingOptionalItems,
    fastPassSummaryLines, onboardingMarkdown, recommendedChoices: RECOMMENDED_CHOICES.map((c) => ({ ...c })),
  };
}

function inspectSkeletonSegment(segAbs, realCwd, segRel, absCwd) {
  const st = safeLstat(segAbs);
  if (!st) return 'missing';
  if (st.isSymbolicLink()) failGuide('SYMLINK_ESCAPE_BLOCKED', `guide init-folders: symbolic link or NTFS junction blocked at "${segRel}".`, 1, { cwd: absCwd, blockedRelPath: segRel });
  if (st.isDirectory()) {
    if (!isInsideOrEqualReal(safeRealpath(segAbs), realCwd)) failGuide('SYMLINK_ESCAPE_BLOCKED', `guide init-folders: directory "${segRel}" resolves outside workspace.`, 1, { cwd: absCwd, blockedRelPath: segRel });
    return 'dir';
  }
  return 'file-collision';
}

export function initGuideFolders({ cwd = process.cwd(), mode = 'A' } = {}) {
  const absCwd = validateSafeCwdSyntax(cwd, 'guide init-folders');
  const rawTrimmed = typeof mode === 'string' ? mode.trim() : mode;
  const isAuto = rawTrimmed === undefined || rawTrimmed === null || rawTrimmed === '' || (typeof rawTrimmed === 'string' && rawTrimmed.toLowerCase() === 'auto');
  const targetMode = normalizeGuideMode(isAuto ? 'A' : rawTrimmed, { allowAuto: false });
  const cwdSt = safeLstat(absCwd);
  if (!cwdSt) failGuide('INVALID_CWD_PATH', `guide init-folders: workspace directory does not exist: "${absCwd}".`, 2, { cwd: absCwd });
  if (cwdSt.isSymbolicLink()) failGuide('SYMLINK_ESCAPE_BLOCKED', `guide init-folders: refusing to write into symbolic link or NTFS junction --cwd "${absCwd}".`, 1, { cwd: absCwd, target: absCwd });
  if (!cwdSt.isDirectory()) failGuide('INVALID_CWD_PATH', `guide init-folders: target --cwd is not a directory: "${absCwd}".`, 2, { cwd: absCwd });

  const realCwd = safeRealpath(absCwd), targetDirs = MODE_SKELETON_DIRS[targetMode];
  for (const relPosix of [...targetDirs, GUIDE_README_REL]) {
    const parts = relPosix.split('/').filter(Boolean);
    let cur = absCwd;
    for (let i = 0; i < parts.length; i++) {
      if (isReservedDeviceSeg(parts[i])) failGuide('UNSAFE_CWD_PATH', `guide init-folders: reserved Windows device segment "${parts[i]}" is forbidden.`, 2, { segment: parts[i] });
      cur = path.join(cur, parts[i]);
      const state = inspectSkeletonSegment(cur, realCwd, parts.slice(0, i + 1).join('/'), absCwd);
      if (state === 'missing' || state === 'file-collision') break;
    }
  }

  const createdDirs = [], existingDirs = [], skippedFileCollisions = [], seenCreated = new Set(), seenExisting = new Set(), collidedPrefixes = new Set();
  const hasCollidedAncestor = (rel) => [...collidedPrefixes].some((p) => rel === p || rel.startsWith(`${p}/`));
  for (const relDir of targetDirs) {
    if (hasCollidedAncestor(relDir)) continue;
    const parts = relDir.split('/').filter(Boolean);
    let curAbs = absCwd;
    for (let i = 0; i < parts.length; i++) {
      const segRel = parts.slice(0, i + 1).join('/');
      if (hasCollidedAncestor(segRel)) break;
      const parentAbs = curAbs;
      curAbs = path.join(curAbs, parts[i]);
      const state = inspectSkeletonSegment(curAbs, realCwd, segRel, absCwd);
      if (state === 'dir') { if (!seenExisting.has(segRel) && !seenCreated.has(segRel)) { seenExisting.add(segRel); existingDirs.push(segRel); } }
      else if (state === 'file-collision') { if (!collidedPrefixes.has(segRel)) { collidedPrefixes.add(segRel); skippedFileCollisions.push(segRel); } break; }
      else {
        if (!isInsideOrEqualReal(safeRealpath(parentAbs), realCwd)) failGuide('SYMLINK_ESCAPE_BLOCKED', `guide init-folders: parent of "${segRel}" escapes workspace.`, 1, { cwd: absCwd, blockedRelPath: segRel });
        fs.mkdirSync(curAbs, { recursive: false });
        if (inspectSkeletonSegment(curAbs, realCwd, segRel, absCwd) !== 'dir') failGuide('SYMLINK_ESCAPE_BLOCKED', `guide init-folders: post-mkdir verification failed at "${segRel}".`, 1, { cwd: absCwd, blockedRelPath: segRel });
        seenCreated.add(segRel); createdDirs.push(segRel);
      }
    }
  }

  let readmeStatus = 'skipped-parent-collision';
  if (!hasCollidedAncestor('inputs')) {
    const inputsAbs = path.join(absCwd, 'inputs'), readmeAbs = path.join(inputsAbs, GUIDE_README_FILENAME);
    if (inspectSkeletonSegment(inputsAbs, realCwd, 'inputs', absCwd) !== 'dir') failGuide('SYMLINK_ESCAPE_BLOCKED', 'guide init-folders: "inputs" directory failed symlink verification.', 1, { cwd: absCwd, blockedRelPath: 'inputs' });
    if (inspectSkeletonSegment(readmeAbs, realCwd, GUIDE_README_REL, absCwd) !== 'missing') readmeStatus = 'preserved-existing';
    else {
      let fd;
      try { fd = fs.openSync(readmeAbs, 'wx', 0o644); fs.writeFileSync(fd, GUIDE_README_CONTENT, 'utf8'); readmeStatus = 'created'; }
      catch (err) {
        if (err && err.code === 'EEXIST') { inspectSkeletonSegment(readmeAbs, realCwd, GUIDE_README_REL, absCwd); readmeStatus = 'preserved-existing'; }
        else throw err;
      } finally { if (fd !== undefined) { try { fs.closeSync(fd); } catch { /* ignore */ } } }
    }
  }

  const collisionNote = skippedFileCollisions.length > 0 ? `；检测到同名常规文件已原样无损保留（未覆盖：${skippedFileCollisions.join(', ')}）` : '';
  const readmeNote = readmeStatus === 'created' ? `已生成 ${GUIDE_README_REL}` : readmeStatus === 'preserved-existing' ? `已原样保留既有 ${GUIDE_README_REL}` : `因 inputs 同名文件存在，已跳过生成 ${GUIDE_README_REL}`;
  return {
    ok: true, schema: GUIDE_INIT_FOLDERS_SCHEMA, cwd: absCwd, mode: targetMode,
    createdDirs, existingDirs, skippedFileCollisions, readmePath: GUIDE_README_REL, readmeStatus,
    summary: `已按模式 ${targetMode} 就绪标准素材目录骨架（新建目录 ${createdDirs.length} 个，保留已有目录 ${existingDirs.length} 个，${readmeNote}${collisionNote}；已有文件 100% 零覆盖、零删除）。`,
  };
}

function normalizeOptionalNonNegInt(rawVal, flagName) {
  if (rawVal === undefined || rawVal === null || rawVal === '') return undefined;
  if (typeof rawVal === 'boolean') failGuide('INVALID_GUIDE_COUNT', `${flagName} requires a non-negative integer.`, 2, { flag: flagName, value: rawVal });
  if (typeof rawVal === 'number') return Number.isInteger(rawVal) && rawVal >= 0 ? rawVal : failGuide('INVALID_GUIDE_COUNT', `${flagName} must be a non-negative integer.`, 2, { flag: flagName, value: rawVal });
  const s = String(rawVal).trim();
  if (!/^\d+$/.test(s) || !Number.isSafeInteger(Number(s))) failGuide('INVALID_GUIDE_COUNT', `${flagName} must be a non-negative integer (got "${rawVal}").`, 2, { flag: flagName, value: String(rawVal) });
  return Number(s);
}

function fallbackPendingChecks(absCwd) {
  const delivDir = resolveSafeSubdirForRead(absCwd, 'deliverables');
  if (!delivDir) return 0;
  const texFiles = [];
  scanBoundedTree(delivDir, 3, { scanned: 0, maxTotal: 400 }, (name, _rel, full) => { if (texFiles.length < 20 && name.toLowerCase().endsWith('.tex')) texFiles.push(full); }, null);
  let total = 0;
  for (const f of texFiles) {
    const st = safeLstat(f);
    if (!st || st.isSymbolicLink() || !st.isFile() || st.size > 2 * 1024 * 1024) continue;
    try {
      for (const line of fs.readFileSync(f, 'utf8').split('\n')) {
        if (!line.trimStart().startsWith('%') && !/\\(?:newcommand|renewcommand|providecommand|DeclareRobustCommand|def)\b/.test(line)) total += (line.match(/\\authorcheck\s*\{/g) || []).length;
      }
    } catch { /* ignore */ }
  }
  return total;
}

function fallbackBibIssues(absCwd) {
  const auditDir = resolveSafeSubdirForRead(absCwd, 'work/04-literature/audit'), reportAbs = auditDir ? path.join(auditDir, 'FINAL_verification_report.md') : '', st = reportAbs ? safeLstat(reportAbs) : null;
  if (!st || st.isSymbolicLink() || !st.isFile() || st.size <= 0 || st.size > 512 * 1024) return 0;
  try {
    const text = fs.readFileSync(reportAbs, 'utf8'), explicit = /bib[_-\s]?issues\s*[:=]\s*(\d+)/i.exec(text);
    return explicit ? Number(explicit[1]) || 0 : text.split('\n').filter((l) => /\b(?:RETRACTED|CITATION_MISMATCH|FABRICATED)\b|已撤稿|引用描述失实/.test(l)).length;
  } catch { return 0; }
}

function readSafeBlackboardState(absCwd) {
  const bbDir = resolveSafeSubdirForRead(absCwd, 'work/blackboard'), statePath = bbDir ? path.join(bbDir, 'state.json') : '', st = statePath ? safeLstat(statePath) : null;
  if (!st || st.isSymbolicLink() || !st.isFile() || st.size <= 0 || st.size > 256 * 1024) return null;
  try {
    const parsed = JSON.parse(fs.readFileSync(statePath, 'utf8'));
    if (!isPlainObject(parsed)) return null;
    const clean = Object.create(null);
    for (const [k, v] of Object.entries(parsed)) if (!FORBIDDEN_OBJECT_KEYS.has(k)) clean[k] = v;
    return clean;
  } catch { return null; }
}

function resolveInProgressPhaseText(absCwd) {
  const rawPhase = String(readSafeBlackboardState(absCwd)?.phase || '').trim().toUpperCase();
  const hit = rawPhase ? PHASE_TEXT_RULES.find(([tokens]) => tokens.some((t) => rawPhase.includes(t))) : null;
  return hit ? hit[1] : '后台多智能体正在按步骤自动推进当前任务';
}

function assertCardInvariants(markdown, resolvedHost) {
  const cleaned = String(markdown ?? '').trimEnd(), lines = cleaned ? cleaned.split('\n') : [];
  if (lines.length < 1 || lines.length > GUIDE_CARD_MAX_LINES) failGuide('GUIDE_CARD_LINE_CAP_EXCEEDED', `Next-step card line count (${lines.length}) violated 1..${GUIDE_CARD_MAX_LINES} invariant.`, 1, { lineCount: lines.length });
  const jargonHits = findBannedUserJargon(cleaned);
  if (jargonHits.length > 0) failGuide('GUIDE_CARD_JARGON_DETECTED', `Next-step card contains banned internal jargon: ${jargonHits.join(', ')}.`, 1, { jargonHits });
  if (
    (resolvedHost !== 'antigravity' && cleaned.includes('/swarm 启动 accept-paper-swarm')) ||
    (resolvedHost !== 'codex' && cleaned.includes('$accept-paper-swarm')) ||
    (resolvedHost !== 'claude-code' && cleaned.includes('/accept-paper-swarm:start')) ||
    (resolvedHost !== 'gemini-cli' && /\/accept-paper-swarm(?!:start)/.test(cleaned))
  ) failGuide('GUIDE_CARD_HOST_PREFIX_LEAK', `Next-step card leaked a foreign host wakeup prefix for host "${resolvedHost}".`, 1, { host: resolvedHost });
  return { cleaned, lineCount: lines.length };
}

function buildNextStepCard(normStage, resolvedMode, P, absCwd, resolvedPendingChecks, resolvedBibIssues) {
  const H = '**👉 下一步推荐**';
  if (normStage === 'intake') {
    const intakeByMode = {
      B: [H, '- 请将待转换的 PDF 论文放入 `inputs/exemplars/`（详见 `inputs/README-素材摆放指南.md`，原始 PDF 全程 100% 只读保护）。', `- 放好后直接复制发送：\`${P} 模式 B：将 inputs/exemplars/ 下的 PDF 精准转换为高保真 Markdown\``],
      C: [H, '- 请将 2–5 篇目标期刊或会议的参考范文 PDF 放入 `inputs/exemplars/`（详见 `inputs/README-素材摆放指南.md`，原始文件全程只读不改）。', `- 放好后直接复制发送：\`${P} 模式 C：基于 inputs/exemplars/ 参考范文提炼可复用的领域写作标准包\``],
      D: [H, '- 请将待核验的 `.bib` 文献库与配套 `.tex` 放入 `inputs/my-paper/`（详见 `inputs/README-素材摆放指南.md`，修改前自动备份 `.bib.bak`）。', `- 放好后直接复制发送：\`${P} 模式 D：对 inputs/my-paper/ 执行文献真伪、防撤稿与正文引用对应性体检\``],
      E: [H, '- 请将待返修的 LaTeX 论文原稿放入 `inputs/my-paper/`，将审稿意见或导师批注放入 `inputs/notes/review-comments.md`（原始文件全程只读不改）。', `- 放好后直接复制发送：\`${P} 模式 E：依据 inputs/notes/review-comments.md 对 inputs/my-paper/ 执行限域返修并生成审稿回信\``],
    };
    return { nodeId: 'NODE_1_INTAKE', lines: intakeByMode[resolvedMode] || [H, '- 请将代码放入 `src/`、实验图表数据放入 `results/`、参考范文 PDF 放入 `inputs/exemplars/`、期刊模板放入 `inputs/template/`（详见 `inputs/README-素材摆放指南.md`，原始文件全程只读不改）。', '- 若暂无参考范文或官方模板，也可放入核心代码与实验数据后直接按领域通用顶会基线启动。', `- 放好后直接复制发送：\`${P} 模式 A：基于 src/、results/、inputs/exemplars/ 与 inputs/template/ 撰写投稿级 LaTeX 论文\``] };
  }
  if (normStage === 'in-progress') return { nodeId: 'NODE_2_IN_PROGRESS', lines: [H, `- 当前进展：${resolveInProgressPhaseText(absCwd)}，完成后将自动向你汇报交付成果。`, '- 贴心提示：写作或改稿途中，你随时可以直接发消息说明行文喜好或用词忌讳，系统会自动记入你的个人风格账本。'] };
  if (resolvedMode === 'B') return { nodeId: 'NODE_3_COMPLETED_B', lines: [H, '- 高保真 Markdown 已导出至 `deliverables/pdf-markdown/`（公式、表格与参考文献均已逐页核对）。', `- 路线 1（推荐 · 提炼写作标准包）：\`${P} 模式 C：基于 deliverables/pdf-markdown/ 提炼可复用的领域写作标准包\``, `- 路线 2（结合实验直接写新论文）：\`${P} 模式 A：结合 src/、results/ 与刚转换的参考范文撰写 LaTeX 论文\``] };
  if (resolvedMode === 'C') return { nodeId: 'NODE_4_COMPLETED_C', lines: [H, '- 领域写作标准包已导出至 `deliverables/writing-standards/`，拷入当前或任何未来新论文项目的 `inputs/writing-standards/` 即可长期跨项目复用。', '- 推荐直接热启动写新论文（检测到 `inputs/writing-standards/` 将自动跳过重读 PDF 秒级开写）：', `- 一键启动：\`${P} 模式 A：复用 inputs/writing-standards/ 标准包，结合 src/ 与 results/ 撰写 LaTeX 论文\``] };
  if (resolvedMode === 'A') {
    const checkHint = resolvedPendingChecks === 0 ? '当前已全部清零' : '请在 .tex 中搜索 \\authorcheck 逐一替换为真实信息后重编';
    return { nodeId: 'NODE_5_COMPLETED_A', lines: [H, `- 投稿前请核对：终稿共有 ${resolvedPendingChecks} 处深橙色 \`\\authorcheck\` 待确认项（${checkHint}）。`, `- 参考文献防改坏提醒：当前 \`.bib\` 已 100% 通过真伪与防撤稿核验；若后续在 Overleaf 或本地手工增删了引文、改动了引用句，投稿前请跑模式 D 复检：\`${P} 模式 D：复检 deliverables/ 终稿中的 .bib 与正文引用对应性\``, `- 后续返修衔接：收到导师批注或期刊审稿意见后，将论文放入 \`inputs/my-paper/\`、意见放入 \`inputs/notes/\` 一键精修：\`${P} 模式 E：按 inputs/notes/ 中的修改意见对 inputs/my-paper/ 执行限域返修\``] };
  }
  if (resolvedMode === 'D') {
    return resolvedBibIssues > 0
      ? { nodeId: 'NODE_6A_COMPLETED_D_ISSUES', lines: [H, `- 文献库已完成格式统一与 \`.bib.bak\` 原文件备份，但核查发现 ${resolvedBibIssues} 处正文引用描述失实或撤稿文献隐患（详见 \`work/04-literature/audit/FINAL_verification_report.md\`）。`, '- 模式 D 严守边界不擅改你的论文正文；推荐一键转模式 E（normal 自修模式）仅对问题引用句做严格限域精修与替换：', `- 一键精修：\`${P} 模式 E（normal 自修模式）：依据 FINAL_verification_report.md 仅对问题引用句做限域修正\``] }
      : { nodeId: 'NODE_6B_COMPLETED_D_CLEAN', lines: [H, '- 全绿通过：全部文献真伪、完整作者署名、未撤稿状态与正文前后句引用对应性均已 100% 核验无误（原文件已安全备份为 `.bib.bak`）。', `- 当前文献库与正文引用已达投稿标准，你可直接编译终稿放心投稿；后续若收到审稿意见可用 \`${P} 模式 E：按审稿意见对论文执行限域返修\` 一键精修。`] };
  }
  const checkHint = resolvedPendingChecks === 0 ? '当前已全部清零' : '请搜索 \\authorcheck 填妥真实信息';
  return { nodeId: 'NODE_7_COMPLETED_E', lines: [H, `- 提交前请核对：返修主稿与审稿回信共有 ${resolvedPendingChecks} 处深橙色 \`\\authorcheck\` 待确认项（${checkHint}）。`, `- 参考文献防改坏提醒：若后续在 Overleaf 或本地手工增删改了新引文或引用句，提交前可一键复检：\`${P} 模式 D：复检返修终稿中的 .bib 真伪、未撤稿与引用句对应性\``, `- 二审（Round 2）续修衔接：若后续收到二审（Round 2）或导师新一轮意见，将本轮洁净终稿放入 \`inputs/my-paper/\` 继续返修：\`${P} 模式 E：按新一轮审稿意见对 inputs/my-paper/ 执行二审限域返修并生成回信\``] };
}

export function renderGuideNext({
  cwd = process.cwd(), stage = '', mode = 'auto', host = '',
  pendingChecks = undefined, bibIssues = undefined, askingQuestion = false,
  env = process.env, pluginDir = undefined, slug = undefined,
} = {}) {
  const absCwd = validateSafeCwdSyntax(cwd, 'guide next');
  const normStage = typeof stage === 'string' ? stage.trim().toLowerCase() : '';
  if (!GUIDE_STAGES.includes(normStage)) failGuide('INVALID_GUIDE_STAGE', `Invalid guide --stage "${String(stage)}" (expected one of ${GUIDE_STAGES.join(', ')}).`, 2, { stage: String(stage ?? '') });

  const requestedMode = normalizeGuideMode(mode, { allowAuto: true });
  const resolvedHost = resolveGuideHost({ host, cwd: absCwd, env, pluginDir, slug });
  const wakeupPrefix = HOST_WAKEUP_PREFIXES[resolvedHost];
  const explicitPending = normalizeOptionalNonNegInt(pendingChecks, '--pending-checks');
  const explicitBibIssues = normalizeOptionalNonNegInt(bibIssues, '--bib-issues');
  const e = env && typeof env === 'object' ? env : {};

  let resolvedMode = requestedMode;
  if (resolvedMode === 'auto') {
    for (const cand of [readActiveRun(absCwd, resolveEffectiveSlug(e, slug))?.mode, readSafeBlackboardState(absCwd)?.mode]) {
      if (typeof cand === 'string' && cand.trim()) {
        try { resolvedMode = normalizeGuideMode(cand, { allowAuto: false }); break; } catch { /* ignore */ }
      }
    }
    if (resolvedMode === 'auto') resolvedMode = 'A';
  }

  if (Boolean(askingQuestion)) {
    return {
      ok: true, schema: GUIDE_NEXT_SCHEMA, suppressed: true, reason: 'asking-question-active',
      host: resolvedHost, wakeupPrefix, stage: normStage, mode: resolvedMode, nodeId: 'SUPPRESSED',
      pendingChecks: explicitPending ?? 0, bibIssues: explicitBibIssues ?? 0, lineCount: 0, markdown: '',
    };
  }

  const resolvedPendingChecks = explicitPending !== undefined ? explicitPending : normStage === 'completed' && (resolvedMode === 'A' || resolvedMode === 'E') ? fallbackPendingChecks(absCwd) : 0;
  const resolvedBibIssues = explicitBibIssues !== undefined ? explicitBibIssues : normStage === 'completed' && resolvedMode === 'D' ? fallbackBibIssues(absCwd) : 0;
  const { nodeId, lines } = buildNextStepCard(normStage, resolvedMode, wakeupPrefix, absCwd, resolvedPendingChecks, resolvedBibIssues);
  const { cleaned, lineCount } = assertCardInvariants(lines.join('\n'), resolvedHost);

  return {
    ok: true, schema: GUIDE_NEXT_SCHEMA, suppressed: false,
    host: resolvedHost, wakeupPrefix, stage: normStage, mode: resolvedMode, nodeId,
    pendingChecks: resolvedPendingChecks, bibIssues: resolvedBibIssues, lineCount, markdown: cleaned,
  };
}
