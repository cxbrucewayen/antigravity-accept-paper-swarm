#!/usr/bin/env node
/**
 * accept-paper-swarm deterministic domain CLI (zero external dependencies, Node.js >= 20).
 *
 * Usage:
 *   node "<plugin-root>/hooks/paper-tools-cli.mjs" <subcommand> [--cwd "<project-cwd>"] [flags] [--pretty]
 *
 * Subcommands (each also exported as a same-named ESM function for in-process tests):
 *   init-workspace    initWorkspace({ cwd, force, title, templateDir, authorInfoPath, paperOutputRoot })
 *   bib-canonicalize  bibCanonicalize({ bibPath, cardsDir, outPath, inPlace, bareDoi, dedupeDoiUrl, preserveKeys, preserveOrder, style, dominanceThreshold, upgradePreprints, backup, citationMapPath, cwd })
 *   bib-audit         bibAudit({ bibPath, cardsDir, texDir, keyPolicy, citationMapPath, citationMap, strictArxiv, forbidUncited, requireRetractionCheck, cwd })
 *   citation-map      citationMap({ bibPath, texPaths, manuscriptPath, outDir, contextSentences, dominanceThreshold, batchSize, cwd })
 *   lit-lookup        litLookup({ doi, arxivId, title, author, year, timeoutMs, mailto, fetchImpl })
 *   template-probe    templateProbe({ cwd, templateDir, outPath, venue, fieldReference, authorInfoPath, probeBinaries, binaries })
 *   log-audit         logAudit({ logPath, blgPath, maxOverfullPt, maxPages, cwd })
 *   manuscript-lint   manuscriptLint({ texPaths, frozenMetricsPath, quarantinePath, exemplarsDir, glossaryPath, taskCardPath, venueProfilePath, authorInfoPath, doubleBlind, authorTerms, strictSubmission, allowProseBold, diffOnlyAgainstDir, cwd })
 *   stage-deliverable stageDeliverable({ cwd, mode, revisionMode, reportOnly, markedPdfPath, responseDir, responsePdfPath, changelogPath, includeExemplarsMd, exemplarsDir, auditDir, styleDir, templateDir, texDir, bibPath, pdfPath, glossaryPath, deliveryNotePath, paperOutputRoot, title, keepBbl })
 *   pdf-probe         pdfProbe({ cwd, input, allowExternalInput, mode, outPlanPath, cacheDir, maxExtractPages, maxVerifyPages, preextract, probeTools, toolsOverride })
 *   pdf-render-pages  pdfRenderPages({ cwd, pdfPath, outDir, allowExternalInput, dpi, pages, maxBatchSize, mdPath, boundaryContextLines, noRender, force, probeTools, toolsOverride, renderImpl })
 *   pdf-md-lint       pdfMdLint({ cwd, mdPath, layoutPath, pdfPath, allowExternalInput, expectedPages, expectedLang, baselinePath, allowedDirtyPages, splitChaptersOut, checkAuditCoverageDir, planPath, exemplarId, summaryReportOut, outPath })
 *   style-lint        styleLint({ cwd, styleDir, processDir, exemplarsDir, userDirs, mode })
 *   revision-init         revisionInit({ cwd, sourcePaperDir, allowExternalInput, contractPath, sealContractFrom, glossaryPath, mode, responseTemplatePath, workingCopyDir, outPath })
 *   revision-scope-audit  revisionScopeAudit({ cwd, sourcePaperDir, allowExternalInput, baselineDir, workingCopyDir, contractPath, tracesDir, outPath })
 *   marked-manuscript     markedManuscript({ cwd, action, cleanDir, markedDir, baselineDir, cleanLogPath, markedLogPath, outPath })
 *   response-letter-lint  responseLetterLint({ cwd, responsePath, revisedTexDir, revisedLogPath, contractPath, allowPlaceholders, allowFutureCommitments, strictSubmission, outPath })
 *
 * Exit codes: 0 = success with zero blocking violations; 1 = blocking violations (`ok: false`, see `errors[]`);
 *             2 = missing/invalid arguments, nonexistent input, or path outside `--cwd` / NTFS ADS stream.
 * Path rules: relative paths resolve against `--cwd` (default: process cwd). When `--cwd` is given every input
 *             and output path must stay inside it. All writes are atomic (`tmp + rename`).
 */
import { spawnSync } from 'node:child_process';
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import { isIP } from 'node:net';
import * as path from 'node:path';
import * as zlib from 'node:zlib';
import {
  CONTROL_PLANE_GLOBS,
  FORBIDDEN_OBJECT_KEYS,
  PAPER_SWARM_ROLES,
  atomicWriteFile,
  atomicWriteJson,
  buildDefaultOwnership,
  hasWindowsAdsStream,
  homeDir,
  isPlainObject,
  parseSafeFlags,
  pluginRoot,
  pluginSlug,
  relGlobToRegExp,
  resolveDeepestRealPath,
  safeOwnGet,
} from './lib-swarm-scope.mjs';
import { neutralStateRoot } from './core/host-profile.mjs';
import { observePaperToolsRun } from './lib-swarm-diagnostics.mjs';
import {
  CANONICAL_CHAPTER_KEYS,
  DEFAULT_CHAPTER_BUDGETS,
  classifyCanonicalChapterHeading,
  countCleanTexWordsLinear,
  extractManuscriptSectionMetricsLinear,
  resolveFirstWriteChapterBudgets,
  scanCaptionConciseness,
  scanDraftFloatLockToggle,
  scanEntityFontAndHyphenConsistency,
  scanProseCleanlinessV160,
  scanResponseProseLeaksAndTone,
  scanSectionWordEnvelope,
  scanTableCleanlinessAndScale,
  splitExcerptParagraphBlocksStrict,
} from './lib-prose-table-lint.mjs';
import {
  DANGEROUS_TEX_PRIMITIVE_RE,
  applyAtomicContractAmendment,
  compileConsistencyTransformRules,
  discoverCompanionTexTargets,
  discoverWritingStandardsPackage,
  extractBaselineStyleProfile,
  inspectOutOfAnchorConsistencyDiff,
  isOutOfAnchorDiffConsistencyWhitelisted,
  lookupApprovedAuthorDecision,
  validateConsistencyLockSchema,
  validateContractPlanApprovals,
} from './lib-revision-baseline.mjs';
import {
  buildManuscriptAuxBridge,
  copyOrWritePdfWithLockFallback,
  parseManuscriptAuxAndBbl,
  renderHyperrefSafeAuxBridgeTex,
  renderLockedPdfRecoveryBanner,
} from './lib-aux-bridge.mjs';
import { inspectPdfPhysicalGeometry } from './lib-pdf-geometry.mjs';

export {
  CANONICAL_CHAPTER_KEYS,
  DEFAULT_CHAPTER_BUDGETS,
  classifyCanonicalChapterHeading,
  countCleanTexWordsLinear,
  extractManuscriptSectionMetricsLinear,
  resolveFirstWriteChapterBudgets,
  scanProseCleanlinessV160,
  scanEntityFontAndHyphenConsistency,
  scanSectionWordEnvelope,
  scanCaptionConciseness,
  scanTableCleanlinessAndScale,
  scanDraftFloatLockToggle,
  splitExcerptParagraphBlocksStrict,
  scanResponseProseLeaksAndTone,
  discoverWritingStandardsPackage,
  discoverCompanionTexTargets,
  extractBaselineStyleProfile,
  validateConsistencyLockSchema,
  compileConsistencyTransformRules,
  isOutOfAnchorDiffConsistencyWhitelisted,
  lookupApprovedAuthorDecision,
  validateContractPlanApprovals,
  applyAtomicContractAmendment,
  parseManuscriptAuxAndBbl,
  renderHyperrefSafeAuxBridgeTex,
  buildManuscriptAuxBridge,
  copyOrWritePdfWithLockFallback,
  renderLockedPdfRecoveryBanner,
  inspectPdfPhysicalGeometry,
};

function nullDict(obj) {
  return Object.freeze(Object.assign(Object.create(null), obj));
}

// =============================================================================================
// Shared utilities
// =============================================================================================

export class PaperToolsError extends Error {
  constructor(message, exitCode = 2) {
    super(message);
    this.name = 'PaperToolsError';
    this.exitCode = exitCode;
  }
}

function usageError(msg) {
  return new PaperToolsError(msg, 2);
}

function callSubmoduleSafe(fn) {
  try {
    return fn();
  } catch (err) {
    if (err instanceof PaperToolsError) throw err;
    if (err && typeof err === 'object' && Number.isInteger(err.exitCode)) {
      throw new PaperToolsError(err.message || String(err), err.exitCode);
    }
    throw err;
  }
}

function isInside(root, abs) {
  const realRoot = resolveDeepestRealPath(path.resolve(root));
  const realAbs = resolveDeepestRealPath(path.resolve(abs));
  const rel = path.relative(realRoot, realAbs);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

const WIN_RESERVED_DEVICE_SEG_RE = /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\..*)?$/i;

function hasWindowsReservedSegment(rawPath) {
  const stripped = String(rawPath || '').replace(/^\\\\\?\\/, '').replace(/^[a-zA-Z]:/, '');
  for (const seg of stripped.split(/[\\/]+/)) {
    if (seg && WIN_RESERVED_DEVICE_SEG_RE.test(seg)) return seg;
  }
  return null;
}

/**
 * Resolves a user-supplied path. When `cwd` is provided the path must stay inside it (path traversal guard).
 * NTFS ADS streams, NUL bytes, and Windows reserved device names are always rejected.
 */
export function resolveInsideWorkspace(p, cwd, label = 'path', { mustExist = false } = {}) {
  if (p === undefined || p === null || p === '' || p === true || p === false) return null;
  const s = String(p).trim();
  if (!s) return null;
  if (s.includes('\0')) throw usageError(`${label}: NUL byte in path`);
  const reservedSeg = hasWindowsReservedSegment(s);
  if (reservedSeg) throw usageError(`${label}: Windows reserved device name "${reservedSeg}" is rejected ("${s}")`);
  const abs = path.resolve(cwd || process.cwd(), s);
  if (hasWindowsAdsStream(s, abs)) throw usageError(`${label}: NTFS alternate data stream paths are rejected ("${s}")`);
  const boundaryRoot = cwd || (!path.isAbsolute(s) ? process.cwd() : null);
  if (boundaryRoot && !isInside(boundaryRoot, abs)) {
    throw usageError(`${label}: "${s}" resolves outside --cwd "${boundaryRoot}"`);
  }
  if (mustExist && !fs.existsSync(abs)) throw usageError(`${label}: not found "${s}"`);
  return abs;
}

function readText(absPath) {
  return fs.readFileSync(absPath, 'utf8').replace(/^\uFEFF/, '');
}

function readJsonSafe(absPath) {
  try {
    return JSON.parse(readText(absPath));
  } catch {
    return null;
  }
}

function relPosix(from, abs) {
  if (!from) return abs.replace(/\\/g, '/');
  const r = path.relative(from, abs);
  return (r && !r.startsWith('..') ? r : abs).replace(/\\/g, '/');
}

function walkFiles(dir, { exts = null, maxDepth = 12, skipDirs = new Set(['.git', 'node_modules']) } = {}, depth = 0, acc = []) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return acc;
  }
  entries.sort((a, b) => a.name.localeCompare(b.name));
  for (const e of entries) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (depth < maxDepth && !skipDirs.has(e.name)) walkFiles(full, { exts, maxDepth, skipDirs }, depth + 1, acc);
    } else if (e.isFile() && (!exts || exts.test(e.name)) && !/\.tmp\.\d+\./.test(e.name)) {
      acc.push(full);
    }
  }
  return acc;
}

function buildLineIndex(text) {
  const starts = [0];
  for (let i = 0; i < text.length; i++) if (text.charCodeAt(i) === 10) starts.push(i + 1);
  return (pos) => {
    let lo = 0;
    let hi = starts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (starts[mid] <= pos) lo = mid;
      else hi = mid - 1;
    }
    return lo + 1;
  };
}

function blank(s) {
  return s.replace(/[^\n]/g, ' ');
}

/** Removes LaTeX `%` comments (keeps `\%`), preserving line structure. */
export function stripTexComments(text) {
  if (!text.includes('%')) return text;
  return text
    .split('\n')
    .map((line) => {
      for (let i = 0; i < line.length; i++) {
        if (line[i] === '%') {
          let bs = 0;
          for (let j = i - 1; j >= 0 && line[j] === '\\'; j--) bs++;
          if (bs % 2 === 0) return line.slice(0, i);
        }
      }
      return line;
    })
    .join('\n');
}

function escapeRe(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function nowIso() {
  return new Date().toISOString();
}

// =============================================================================================
// Subcommand 1: init-workspace
// =============================================================================================

export const WORKSPACE_DIRS = Object.freeze([
  'work/01-exemplars/parsed',
  'work/01-exemplars/cache',
  'work/01-exemplars/audit',
  'work/01-exemplars/audit/shards',
  'work/01-exemplars/audit/batches',
  'work/02-style/output',
  'work/02-style/output/sections',
  'work/02-style/process',
  'work/02-style/audit',
  'work/03-assets/output',
  'work/03-assets/audit',
  'work/04-literature/cards',
  'work/04-literature/audit',
  'work/05-outline/output',
  'work/05-outline/audit',
  'work/06-drafts/sections',
  'work/06-drafts/audit',
  'work/07-latex/pass-a/build',
  'work/07-latex/pass-a/audit',
  'work/07-latex/pass-b/build',
  'work/07-latex/pass-b/audit',
  'work/08-reviews/critics',
  'work/08-reviews/audit',
  'work/09-revisions/sections',
  'work/09-revisions/trace',
  'work/09-revisions/audit',
  'work/blackboard/tickets',
  'work/deliverables/latex-source',
  'deliverables',
  'work/07-latex/pass-marked/build',
  'work/07-latex/pass-marked/audit',
  'work/07-latex/response-letter/build',
  'work/07-latex/response-letter/audit',
  'work/09-revisions/baseline',
  'work/09-revisions/working-copy',
  'work/09-revisions/response-letter',
  'work/09-revisions/reports',
]);

const WIN_RESERVED_FOLDER_RE = /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\..*)?$/i;

function trimEdgeCharsLinear(str, charRe) {
  let start = 0;
  let end = str.length;
  let prevCode = -1;
  let prevMatch = false;
  while (start < end) {
    const c = str.charCodeAt(start);
    const ok = c === prevCode ? prevMatch : ((prevCode = c), (prevMatch = charRe.test(str[start])));
    if (!ok) break;
    start++;
  }
  prevCode = -1;
  while (end > start) {
    const c = str.charCodeAt(end - 1);
    const ok = c === prevCode ? prevMatch : ((prevCode = c), (prevMatch = charRe.test(str[end - 1])));
    if (!ok) break;
    end--;
  }
  return str.slice(start, end);
}

/**
 * Sanitizes a working title into a deterministic, cross-platform Overleaf-ready folder name
 * (`"<sanitized-title> paper"`, e.g. `"Graph Scaling: A Study?"` -> `"Graph Scaling A Study paper"`).
 */
export function sanitizePaperFolderName(title = 'Paper Title or Working Topic') {
  const raw = typeof title === 'string' ? title : '';
  const collapsed = raw.replace(/[<>:"/\\|?*\x00-\x1f]/g, '').replace(/\s+/g, ' ');
  let base = trimEdgeCharsLinear(collapsed, /[ ._-]/).slice(0, 80);
  base = trimEdgeCharsLinear(base, /[ ._-]/);
  if (!base || WIN_RESERVED_FOLDER_RE.test(base) || FORBIDDEN_OBJECT_KEYS.has(base)) {
    base = 'Manuscript';
  }
  return `${base} paper`;
}

export function defaultStateJson(title = 'Paper Title or Working Topic') {
  return {
    schema_version: '1.0.0',
    plugin: pluginSlug(),
    title,
    phase: 'STAGE_1_PREP',
    compile_mode: 'pending_probe',
    artifact_versions: {
      exemplars: '0.0',
      style: '0.0',
      assets: '0.0',
      literature: '0.0',
      outline: '0.0',
      drafts: '0.0',
      latex_pass_a: '0.0',
      reviews: '0.0',
      revisions: '0.0',
      latex_pass_b: '0.0',
    },
    exemplars_passed: [],
    exemplars_unreadable: [],
    hitl_gates: { wave1_triggered: false, wave1_completed: false, wave3_required: false, wave3_completed: false },
    strike_counters: {},
    updated_at: nowIso(),
  };
}

export function defaultResourcesManifest({
  title = 'Paper Title or Working Topic',
  templateDir = 'inputs/template',
  authorInfoPath = null,
  paperOutputRoot = 'deliverables',
} = {}) {
  return {
    schema_version: '1.2.0',
    template_dir: templateDir || 'inputs/template',
    author_info_path: authorInfoPath || null,
    paper_output_root: paperOutputRoot || 'deliverables',
    survey_doc_path: null,
    experiment_design_path: null,
    method_material_path: null,
    experiment_material_path: null,
    code_path: null,
    locked_paper_folder_name: sanitizePaperFolderName(title),
    code_vs_results_version_check: {
      status: 'pending',
      code_version: null,
      results_version: null,
      notes: '',
    },
    updated_at: nowIso(),
  };
}

function assertCoordinatorOnlyRole(subcommand) {
  const raw = String(process.env.APS_ROLE || '').trim().toLowerCase();
  if (!raw || raw === 'coordinator') return;
  throw usageError(`${subcommand}: coordinator-only subcommand cannot be invoked by worker role "${raw}" (APS_ROLE)`);
}

export function initWorkspace({ cwd = process.cwd(), force = false, title, templateDir, authorInfoPath, paperOutputRoot } = {}) {
  assertCoordinatorOnlyRole('init-workspace');
  if (!cwd || typeof cwd !== 'string') throw usageError('init-workspace: --cwd is required');
  const root = path.resolve(cwd);
  if (hasWindowsAdsStream(cwd, root)) throw usageError('init-workspace: NTFS alternate data stream paths are rejected');
  fs.mkdirSync(root, { recursive: true });

  const tplRel = templateDir ? relPosix(root, resolveInsideWorkspace(templateDir, root, '--template-dir')) : undefined;
  const authRel = authorInfoPath ? relPosix(root, resolveInsideWorkspace(authorInfoPath, root, '--author-info')) : undefined;
  let outRootRel;
  if (paperOutputRoot) {
    const outRootAbs = resolveInsideWorkspace(paperOutputRoot, root, '--paper-output-root');
    assertNotProtectedOutputTarget(outRootAbs, root, '--paper-output-root');
    outRootRel = relPosix(root, outRootAbs);
  }

  const slug = pluginSlug();
  const createdDirs = [];
  for (const rel of [...WORKSPACE_DIRS, `.${slug}`]) {
    const abs = path.join(root, ...rel.split('/'));
    if (!fs.existsSync(abs)) {
      fs.mkdirSync(abs, { recursive: true });
      createdDirs.push(rel);
    }
  }

  const ownershipPath = path.join(root, `.${slug}`, 'ownership.json');
  let ownershipWritten = false;
  if (force || !fs.existsSync(ownershipPath)) {
    atomicWriteJson(ownershipPath, buildDefaultOwnership());
    ownershipWritten = true;
  }

  const bb = path.join(root, 'work', 'blackboard');
  const statePath = path.join(bb, 'state.json');
  let stateWritten = false;
  let effectiveTitle = typeof title === 'string' && title.trim() ? title.trim() : undefined;
  if (force || !fs.existsSync(statePath)) {
    const stateObj = defaultStateJson(effectiveTitle);
    effectiveTitle = stateObj.title;
    atomicWriteJson(statePath, stateObj);
    stateWritten = true;
  } else {
    const st = readJsonSafe(statePath);
    if (isPlainObject(st)) {
      if (effectiveTitle && st.title !== effectiveTitle) {
        st.title = effectiveTitle;
        st.updated_at = nowIso();
        atomicWriteJson(statePath, st);
        stateWritten = true;
      } else if (!effectiveTitle && typeof st.title === 'string' && st.title.trim()) {
        effectiveTitle = st.title.trim();
      }
    }
  }

  const seeds = {
    'author-decisions.json': { schema_version: '1.0.0', decisions: [], updated_at: nowIso() },
    'assumption-ledger.json': { schema_version: '1.0.0', assumptions: [], updated_at: nowIso() },
  };
  const seededFiles = [];
  for (const [name, data] of Object.entries(seeds)) {
    const p = path.join(bb, name);
    if (force || !fs.existsSync(p)) {
      atomicWriteJson(p, data);
      seededFiles.push(`work/blackboard/${name}`);
    }
  }

  // Idempotent resources-manifest.json with strict locked_paper_folder_name stability
  const resourcesManifestPath = path.join(bb, 'resources-manifest.json');
  if (force || !fs.existsSync(resourcesManifestPath)) {
    atomicWriteJson(
      resourcesManifestPath,
      defaultResourcesManifest({
        title: effectiveTitle || 'Paper Title or Working Topic',
        templateDir: tplRel || 'inputs/template',
        authorInfoPath: authRel || null,
        paperOutputRoot: outRootRel || 'deliverables',
      })
    );
    seededFiles.push('work/blackboard/resources-manifest.json');
  } else {
    const rm = readJsonSafe(resourcesManifestPath);
    if (isPlainObject(rm)) {
      let changed = false;
      if (typeof rm.locked_paper_folder_name !== 'string' || !rm.locked_paper_folder_name.trim()) {
        rm.locked_paper_folder_name = sanitizePaperFolderName(effectiveTitle || 'Paper Title or Working Topic');
        changed = true;
      }
      if (tplRel && rm.template_dir !== tplRel) {
        rm.template_dir = tplRel;
        changed = true;
      }
      if (authRel && rm.author_info_path !== authRel) {
        rm.author_info_path = authRel;
        changed = true;
      }
      if (outRootRel && rm.paper_output_root !== outRootRel) {
        rm.paper_output_root = outRootRel;
        changed = true;
      }
      if (changed) {
        rm.updated_at = nowIso();
        atomicWriteJson(resourcesManifestPath, rm);
      }
    }
  }

  return {
    ok: true,
    cwd: root,
    createdDirs,
    ownershipPath,
    ownershipWritten,
    statePath,
    stateWritten,
    resourcesManifestPath,
    seededFiles,
    roles: [...PAPER_SWARM_ROLES],
  };
}

// =============================================================================================
// BibTeX engine: parser, serializer, normalization helpers
// =============================================================================================

const MONTHS = nullDict({
  jan: 'January', feb: 'February', mar: 'March', apr: 'April', may: 'May', jun: 'June',
  jul: 'July', aug: 'August', sep: 'September', oct: 'October', nov: 'November', dec: 'December',
});

/** Reads a balanced `{...}` group starting at `start` (text[start] === '{'). Returns end index (exclusive) or -1. */
function readBalanced(text, start, open = '{', close = '}') {
  let depth = 0;
  for (let i = start; i < text.length; i++) {
    const c = text[i];
    if (c === '\\') {
      i++;
      continue;
    }
    if (c === open) depth++;
    else if (c === close) {
      depth--;
      if (depth === 0) return i + 1;
    }
  }
  return -1;
}

/**
 * Zero-dependency BibTeX parser: @article/@inproceedings/@book/@incollection/@phdthesis/@techreport/@misc/...,
 * nested braces, quoted strings, `#` concatenation, @string macros, @comment/@preamble.
 * Returns `{ entries: [{ type, key, fields: Map, line, raw }], errors: [{ line, message }], preambles }`.
 */
export function parseBibtex(text) {
  const src = String(text || '');
  const lineOf = buildLineIndex(src);
  const entries = [];
  const errors = [];
  const preambles = [];
  const strings = new Map();
  let i = 0;
  const n = src.length;

  const skipWs = (k) => {
    while (k < n && /\s/.test(src[k])) k++;
    return k;
  };
  const recover = (from) => {
    const re = /\n[ \t]*@/g;
    re.lastIndex = from;
    const m = re.exec(src);
    return m ? m.index + 1 : n;
  };

  const parseValue = (k, close, entryLine, key) => {
    const parts = [];
    while (true) {
      k = skipWs(k);
      if (k >= n) return { error: `Unexpected end of file in field value of "${key}" (unbalanced braces?)`, k };
      const c = src[k];
      if (c === '{') {
        const end = readBalanced(src, k);
        if (end < 0) return { error: `Unbalanced braces in entry "${key}" starting at line ${entryLine}`, k: n };
        parts.push(src.slice(k + 1, end - 1));
        k = end;
      } else if (c === '"') {
        let depth = 0;
        let j = k + 1;
        for (; j < n; j++) {
          const cj = src[j];
          if (cj === '\\') {
            j++;
            continue;
          }
          if (cj === '{') depth++;
          else if (cj === '}') depth--;
          else if (cj === '"' && depth === 0) break;
        }
        if (j >= n) return { error: `Unterminated quoted value in entry "${key}" starting at line ${entryLine}`, k: n };
        parts.push(src.slice(k + 1, j));
        k = j + 1;
      } else {
        const m = /^[A-Za-z0-9_.:+\-/]+/.exec(src.slice(k, k + 200));
        if (!m) return { error: `Invalid field value near line ${lineOf(k)} in entry "${key}"`, k };
        const tok = m[0];
        const low = tok.toLowerCase();
        if (/^\d+$/.test(tok)) parts.push(tok);
        else if (strings.has(low)) parts.push(strings.get(low));
        else if (Object.hasOwn(MONTHS, low)) parts.push(MONTHS[low]);
        else parts.push(tok);
        k += tok.length;
      }
      k = skipWs(k);
      if (src[k] === '#') {
        k++;
        continue;
      }
      return { value: parts.join(''), k };
    }
  };

  while (i < n) {
    const at = src.indexOf('@', i);
    if (at < 0) break;
    const tm = /^@\s*([A-Za-z]+)\s*([{(])/.exec(src.slice(at, at + 64));
    if (!tm) {
      i = at + 1;
      continue;
    }
    const type = tm[1].toLowerCase();
    const openIdx = at + tm[0].length - 1;
    const close = tm[2] === '{' ? '}' : ')';
    const entryLine = lineOf(at);

    if (type === 'comment') {
      const end = tm[2] === '{' ? readBalanced(src, openIdx) : readBalanced(src, openIdx, '(', ')');
      i = end < 0 ? recover(at + 1) : end;
      continue;
    }
    if (type === 'preamble' || type === 'string') {
      const end = tm[2] === '{' ? readBalanced(src, openIdx) : readBalanced(src, openIdx, '(', ')');
      if (end < 0) {
        errors.push({ line: entryLine, message: `Unbalanced @${type} block` });
        i = recover(at + 1);
        continue;
      }
      const body = src.slice(openIdx + 1, end - 1);
      if (type === 'preamble') preambles.push(body);
      else {
        const sm = /^\s*([A-Za-z][A-Za-z0-9_:-]*)\s*=\s*/.exec(body);
        if (sm) {
          const sub = parseBibtex(`@misc{__s__, v = ${body.slice(sm[0].length)}}`);
          const v = sub.entries[0]?.fields.get('v');
          if (typeof v === 'string') strings.set(sm[1].toLowerCase(), v);
        }
      }
      i = end;
      continue;
    }

    // Regular entry
    let k = skipWs(openIdx + 1);
    const km = /^[^\s,{}()=]*/.exec(src.slice(k, k + 512));
    const key = km ? km[0] : '';
    k += key.length;
    k = skipWs(k);
    if (src[k] !== ',' && src[k] !== close) {
      errors.push({ line: entryLine, message: `Malformed citation key in @${type} at line ${entryLine}` });
      i = recover(at + 1);
      continue;
    }
    if (!key) errors.push({ line: entryLine, message: `Missing citation key in @${type} at line ${entryLine}` });
    const fields = new Map();
    let failed = false;
    while (true) {
      k = skipWs(k);
      while (src[k] === ',') k = skipWs(k + 1);
      if (k >= n) {
        errors.push({ line: entryLine, message: `Unbalanced braces: entry "${key}" starting at line ${entryLine} is not closed` });
        failed = true;
        break;
      }
      if (src[k] === close) {
        k++;
        break;
      }
      const fm = /^([A-Za-z][A-Za-z0-9_:.+-]*)\s*=/.exec(src.slice(k, k + 128));
      if (!fm) {
        errors.push({ line: lineOf(k), message: `Syntax error in entry "${key}" near line ${lineOf(k)} (expected "field = value")` });
        failed = true;
        break;
      }
      const fname = fm[1].toLowerCase();
      k += fm[0].length;
      const pv = parseValue(k, close, entryLine, key);
      if (pv.error) {
        errors.push({ line: entryLine, message: pv.error });
        failed = true;
        k = pv.k;
        break;
      }
      if (fields.has(fname)) errors.push({ line: lineOf(k), message: `Duplicate field "${fname}" in entry "${key}"` });
      fields.set(fname, pv.value.replace(/(?<!\s)\s*\n\s*/g, ' ').trim());
      k = pv.k;
    }
    if (failed) {
      i = recover(at + 1);
      continue;
    }
    entries.push({ type, key, fields, line: entryLine, raw: src.slice(at, k) });
    i = k;
  }
  return { entries, errors, preambles };
}

const FIELD_ORDER = [
  'title', 'author', 'editor', 'booktitle', 'journal', 'volume', 'number', 'pages', 'year', 'month',
  'publisher', 'organization', 'school', 'institution', 'address', 'edition', 'series', 'howpublished',
  'doi', 'url', 'eprint', 'archiveprefix', 'primaryclass', 'isbn', 'note',
];
const FIELD_DISPLAY = nullDict({ archiveprefix: 'archivePrefix', primaryclass: 'primaryClass', eprinttype: 'eprinttype' });

export const STRICT_FIELDS = Object.freeze([
  'title', 'author', 'journal', 'booktitle', 'year', 'volume', 'number', 'pages', 'doi', 'publisher',
]);
export const IGNORED_DIFF_PATTERNS = Object.freeze([
  'title_case_style', 'page_dash_style', 'brace_protection', 'author_separator', 'trailing_punctuation',
]);

function getEntryField(e, name) {
  if (!e || typeof name !== 'string') return '';
  const low = name.toLowerCase();
  if (e.fields instanceof Map) return String(e.fields.get(low) ?? e.fields.get(name) ?? '').trim();
  if (isPlainObject(e.fields)) return String(safeOwnGet(e.fields, low) ?? safeOwnGet(e.fields, name) ?? '').trim();
  return String(safeOwnGet(e, low) ?? safeOwnGet(e, name) ?? '').trim();
}

function cloneEntry(e) {
  return {
    type: String(e?.type || 'misc').toLowerCase(),
    key: String(e?.key || ''),
    fields: new Map(e?.fields instanceof Map ? [...e.fields.entries()] : []),
    line: Number(e?.line || 0),
    raw: String(e?.raw || ''),
  };
}

function detectEntryRawStyle(rawText, fieldsMap) {
  const raw = String(rawText || '');
  let indent = null;
  let equalsSpacing = null;
  let valueDelimiter = null;
  const lines = raw.split(/\r?\n/).slice(1);
  for (const ln of lines) {
    const m = /^([ \t]+)([A-Za-z][A-Za-z0-9_:.+-]*)([ \t]*=[ \t]*)(.)/.exec(ln);
    if (!m) continue;
    if (indent === null) {
      if (m[1].startsWith('\t')) indent = '\t';
      else if (m[1].length >= 4) indent = '    ';
      else indent = '  ';
    }
    if (equalsSpacing === null) {
      equalsSpacing = /[ \t]/.test(m[3]) ? 'spaced' : 'compact';
    }
    if (valueDelimiter === null) {
      if (m[4] === '{') valueDelimiter = 'braces';
      else if (m[4] === '"') valueDelimiter = 'quotes';
    }
  }
  const trailingComma = /,\s*[})]\s*$/.test(raw);
  const fieldOrder = fieldsMap instanceof Map ? [...fieldsMap.keys()] : [];
  return {
    indent: indent || '  ',
    equalsSpacing: equalsSpacing || 'compact',
    valueDelimiter: valueDelimiter || 'braces',
    trailingComma,
    fieldOrder,
  };
}

/** Serializes an entry in Google Scholar style (`field={value}`, two-space indent). */
export function serializeEntry(e) {
  const names = [...e.fields.keys()];
  names.sort((a, b) => {
    const ia = FIELD_ORDER.indexOf(a);
    const ib = FIELD_ORDER.indexOf(b);
    if (ia !== -1 || ib !== -1) return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib);
    return a.localeCompare(b);
  });
  const lines = names
    .filter((nm) => String(e.fields.get(nm) ?? '').trim() !== '')
    .map((nm) => `  ${Object.hasOwn(FIELD_DISPLAY, nm) ? FIELD_DISPLAY[nm] : nm}={${e.fields.get(nm)}}`);
  return `@${e.type}{${e.key},\n${lines.join(',\n')}\n}`;
}

export function serializeBibtex(entries) {
  return entries.map(serializeEntry).join('\n\n') + (entries.length ? '\n' : '');
}

function canUseQuotesDelimiter(val) {
  let depth = 0;
  for (let i = 0; i < val.length; i++) {
    const c = val[i];
    if (c === '\\') {
      i++;
      continue;
    }
    if (c === '{') depth++;
    else if (c === '}') depth--;
    else if (c === '"' && depth === 0) return false;
  }
  return depth === 0;
}

function serializeEntryWithStyle(e, inferred, rawHint = null) {
  if (!inferred) return serializeEntry(e);
  const hint = rawHint || detectEntryRawStyle(e.raw, e.fields);
  const indent = inferred.indent === 'mixed' ? hint.indent : inferred.indent;
  const eq = (inferred.equalsSpacing === 'mixed' ? hint.equalsSpacing : inferred.equalsSpacing) === 'spaced' ? ' = ' : '=';
  const delimPref = inferred.valueDelimiter === 'mixed' ? hint.valueDelimiter : inferred.valueDelimiter;
  const trailing = typeof inferred.trailingComma === 'boolean' ? inferred.trailingComma : hint.trailingComma;
  const typeOrder = inferred.fieldOrderByType && Object.hasOwn(inferred.fieldOrderByType, e.type) ? inferred.fieldOrderByType[e.type] : null;
  const names = [...e.fields.keys()].filter((nm) => String(e.fields.get(nm) ?? '').trim() !== '');
  if (Array.isArray(typeOrder) && typeOrder.length > 0) {
    names.sort((a, b) => {
      const ia = typeOrder.indexOf(a);
      const ib = typeOrder.indexOf(b);
      if (ia !== -1 || ib !== -1) return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib);
      const ha = hint.fieldOrder.indexOf(a);
      const hb = hint.fieldOrder.indexOf(b);
      if (ha !== -1 || hb !== -1) return (ha === -1 ? 999 : ha) - (hb === -1 ? 999 : hb);
      return a.localeCompare(b);
    });
  } else if (hint.fieldOrder.length > 0) {
    names.sort((a, b) => {
      const ha = hint.fieldOrder.indexOf(a);
      const hb = hint.fieldOrder.indexOf(b);
      if (ha !== -1 || hb !== -1) return (ha === -1 ? 999 : ha) - (hb === -1 ? 999 : hb);
      return a.localeCompare(b);
    });
  }
  const lines = names.map((nm) => {
    const disp = Object.hasOwn(FIELD_DISPLAY, nm) ? FIELD_DISPLAY[nm] : nm;
    const val = String(e.fields.get(nm));
    const useQuotes = delimPref === 'quotes' && canUseQuotesDelimiter(val);
    const wrapped = useQuotes ? `"${val}"` : `{${val}}`;
    return `${indent}${disp}${eq}${wrapped}`;
  });
  const body = lines.join(',\n') + (trailing && lines.length ? ',' : '');
  return `@${e.type}{${e.key},\n${body}\n}`;
}

const LATEX_LETTER_MAP = nullDict({ ss: 'ss', ae: 'ae', AE: 'ae', oe: 'oe', OE: 'oe', aa: 'a', AA: 'a', o: 'o', O: 'o', l: 'l', L: 'l', i: 'i', j: 'j' });

/** Strips LaTeX accent macros and Unicode diacritics (`{\"o}` -> `o`, `{\L}` -> `L`). */
export function deaccent(s) {
  return String(s || '')
    .replace(/\\(["'`^~=.])\s*(?:\{\s*)?\\?([A-Za-z])\s*\}?/g, '$2')
    .replace(/\\([uvHckbdtr])(?:\s+|\s*\{\s*)\\?([A-Za-z])\s*\}?/g, '$2')
    .replace(/\\(ss|ae|AE|oe|OE|aa|AA|o|O|l|L|i|j)(?![A-Za-z])/g, (m, c) => (Object.hasOwn(LATEX_LETTER_MAP, c) ? LATEX_LETTER_MAP[c] : c))
    .normalize('NFD')
    .replace(/\p{M}/gu, '');
}

/** Splits a BibTeX author list on top-level ` and ` in strictly linear O(N) time. */
export function splitAuthors(authorField) {
  const s = String(authorField || '');
  const out = [];
  let depth = 0;
  let cur = '';
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '{') depth++;
    else if (c === '}') depth--;
    if (depth === 0 && /\s/.test(c)) {
      let j = i;
      while (j < s.length && /\s/.test(s[j])) j++;
      if (j + 4 <= s.length && /^and\s/i.test(s.slice(j, j + 4))) {
        let afterAnd = j + 3;
        while (afterAnd < s.length && /\s/.test(s[afterAnd])) afterAnd++;
        out.push(cur.trim());
        cur = '';
        i = afterAnd - 1;
        continue;
      }
      cur += s.slice(i, j);
      i = j - 1;
      continue;
    }
    cur += c;
  }
  if (cur.trim()) out.push(cur.trim());
  return out.filter(Boolean);
}

function topLevelSplit(s, sepRe) {
  const parts = [];
  let depth = 0;
  let segStart = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '{') depth++;
    else if (c === '}') depth--;
    else if (depth === 0 && sepRe.test(c)) {
      const piece = s.slice(segStart, i).trim();
      if (piece) parts.push(piece);
      segStart = i + 1;
    }
  }
  const tail = s.slice(segStart).trim();
  if (tail) parts.push(tail);
  return parts;
}

export function firstAuthorLastName(authorField) {
  const first = splitAuthors(authorField)[0] || '';
  if (!first || /^others$/i.test(first)) return '';
  let last;
  const commaParts = topLevelSplit(first, /,/);
  if (first.includes(',') && commaParts.length >= 2) last = commaParts[0];
  else {
    const toks = topLevelSplit(first, /\s/);
    last = toks[toks.length - 1] || '';
  }
  return deaccent(last).replace(/\\[A-Za-z]+/g, '').replace(/[{}]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

export const TITLE_STOPWORDS = Object.freeze(
  new Set(['a', 'an', 'the', 'on', 'in', 'of', 'for', 'to', 'towards', 'toward', 'via', 'with', 'from', 'by', 'at', 'into', 'beyond', 'under', 'over'])
);

export function titleFirstWord(title) {
  const cleaned = deaccent(title)
    .replace(/\$[^$]*\$/g, ' ')
    .replace(/\\[A-Za-z]+\*?/g, ' ')
    .replace(/[{}]/g, '');
  for (const raw of cleaned.split(/[\s\-\u2013\u2014:;,.!?()[\]/'"`]+/)) {
    const w = raw.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (w && !TITLE_STOPWORDS.has(w)) return w;
  }
  return 'untitled';
}

export function extractYear(e) {
  const m = /(\d{4})/.exec(getEntryField(e, 'year') || getEntryField(e, 'date'));
  return m ? m[1] : 'nd';
}

/** Google Scholar style key: `firstauthorYEARfirstword` (e.g. `reddi2018convergence`). */
export function googleScholarKey(e) {
  let last = firstAuthorLastName(getEntryField(e, 'author') || getEntryField(e, 'editor'));
  if (!last) last = 'anon';
  if (!/^[a-z]/.test(last)) last = `a${last}`;
  return `${last}${extractYear(e)}${titleFirstWord(getEntryField(e, 'title'))}`;
}

/** Splits a value into protected (braced / math / command) and plain top-level segments. */
function splitProtectedSegments(s) {
  const segs = [];
  let plain = '';
  const flush = () => {
    if (plain) segs.push({ text: plain, protected: false });
    plain = '';
  };
  for (let i = 0; i < s.length; ) {
    const c = s[i];
    if (c === '\\') {
      flush();
      const m = /^\\(?:[A-Za-z]+\*?|.)/.exec(s.slice(i));
      const tok = m ? m[0] : '\\';
      segs.push({ text: tok, protected: true });
      i += tok.length;
    } else if (c === '{') {
      flush();
      const end = readBalanced(s, i);
      const stop = end < 0 ? s.length : end;
      segs.push({ text: s.slice(i, stop), protected: true });
      i = stop;
    } else if (c === '$') {
      flush();
      let j = i + 1;
      while (j < s.length && !(s[j] === '$' && s[j - 1] !== '\\')) j++;
      const stop = Math.min(j + 1, s.length);
      segs.push({ text: s.slice(i, stop), protected: true });
      i = stop;
    } else {
      plain += c;
      i++;
    }
  }
  flush();
  return segs;
}

export const SCIENTIFIC_PROPER_NAMES = Object.freeze(
  new Set([
    'Bayesian', 'Gaussian', 'Markov', 'Laplacian', 'Fourier', 'Euclidean', 'Riemannian', 'Boltzmann',
    'Transformer', 'Transformers', 'ImageNet', 'CIFAR-10', 'CIFAR-100', 'Lipschitz', 'Hessian', 'Wasserstein',
    'Langevin', 'Hamiltonian', 'Dirichlet', 'Poisson', 'Bernoulli', 'Hilbert', 'Banach', 'Kalman', 'Newton',
    'Gauss', 'Euler', 'Lagrangian', 'Jacobian', 'Kullback', 'Leibler', 'Shapley', 'Nash',
  ])
);
const TITLE_TOKEN_RE = /Monte Carlo|[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*/g;

function needsCaseProtection(tok) {
  if (tok === 'Monte Carlo' || SCIENTIFIC_PROPER_NAMES.has(tok)) return true;
  return tok.split('-').some((part) => /^.+[A-Z]/.test(part) || (/\d/.test(part) && /[A-Z]/.test(part)));
}

function isUnprotectedAcronym(tok) {
  return tok.split('-').some((part) => /[A-Z].*[A-Z]/.test(part) || (/\d/.test(part) && /[A-Z]/.test(part)));
}

/** bibtex-tidy style case protection: wraps acronyms / proper names in single braces (`{BERT}`, `{3D}`). */
export function protectTitleCase(title) {
  let count = 0;
  const out = splitProtectedSegments(String(title || ''))
    .map((seg) => {
      if (seg.protected) return seg.text;
      return seg.text.replace(TITLE_TOKEN_RE, (tok) => {
        if (!needsCaseProtection(tok)) return tok;
        count++;
        return `{${tok}}`;
      });
    })
    .join('');
  return { value: out, count };
}

export function findUnprotectedAcronyms(title) {
  const hits = [];
  for (const seg of splitProtectedSegments(String(title || ''))) {
    if (seg.protected) continue;
    for (const m of seg.text.matchAll(TITLE_TOKEN_RE)) if (m[0] !== 'Monte Carlo' && isUnprotectedAcronym(m[0])) hits.push(m[0]);
  }
  return hits;
}

/** Escapes unescaped `&`, `%`, `_` outside math mode. */
export function escapeSpecialChars(value) {
  const parts = String(value || '').split(/(\$[^$]*\$)/);
  return parts.map((p, idx) => (idx % 2 === 1 ? p : p.replace(/(?<!\\)([&%_])/g, '\\$1'))).join('');
}

// ---------------------------------------------------------------------------------------------
// DOI normalization, 5-class preprint detection & safe card filenames (v1.1.0 Flow 1)
// ---------------------------------------------------------------------------------------------

function decodePercentSafe(s) {
  if (!/%[0-9A-Fa-f]{2}/.test(s)) return s;
  try {
    return decodeURIComponent(s);
  } catch {
    return s.replace(/%([0-9A-Fa-f]{2})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
  }
}

function trimUnbalancedTrailingClosers(s) {
  let end = s.length;
  while (end > 0 && (s[end - 1] === '.' || s[end - 1] === ',' || s[end - 1] === ';')) end--;
  let openParen = 0;
  let closeParen = 0;
  let openBrack = 0;
  let closeBrack = 0;
  let openAngle = 0;
  let closeAngle = 0;
  for (let i = 0; i < end; i++) {
    const ch = s[i];
    if (ch === '(') openParen++;
    else if (ch === ')') closeParen++;
    else if (ch === '[') openBrack++;
    else if (ch === ']') closeBrack++;
    else if (ch === '<') openAngle++;
    else if (ch === '>') closeAngle++;
  }
  let changed = true;
  while (changed && end > 0) {
    changed = false;
    const last = s[end - 1];
    if (last === '.' || last === ',' || last === ';') {
      end--;
      changed = true;
    } else if (last === ')' && closeParen > openParen) {
      closeParen--;
      end--;
      changed = true;
    } else if (last === ']' && closeBrack > openBrack) {
      closeBrack--;
      end--;
      changed = true;
    } else if (last === '>' && closeAngle > openAngle) {
      closeAngle--;
      end--;
      changed = true;
    }
  }
  return s.slice(0, end);
}

/**
 * Strips `https://(dx.)doi.org/` and `doi:` wrappers, decodes percent-encoding,
 * and preserves balanced suffix parentheses (such as Wiley SICI DOIs).
 */
export function stripBareDoi(rawDoi) {
  if (rawDoi === undefined || rawDoi === null) return '';
  let s = String(rawDoi).trim();
  if (!s) return '';
  if (s.startsWith('<') && s.endsWith('>')) s = s.slice(1, -1).trim();
  if (s.startsWith('(') && /^https?:\/\/(?:dx\.)?doi\.org\/|^doi:/i.test(s.slice(1))) s = s.slice(1).trim();
  s = s.replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, '').replace(/^doi:\s*/i, '').trim();
  s = decodePercentSafe(s).trim();
  s = trimUnbalancedTrailingClosers(s);
  return /^10\.\d{4,9}\/[^\s]+$/.test(s) ? s : '';
}

/**
 * Extracts a genuine embedded DOI from a publisher/resolver URL without guessing.
 * Explicitly refuses to fabricate DOIs from ScienceDirect `/pii/` URLs.
 */
export function extractEmbeddedDoiFromUrl(url) {
  if (typeof url !== 'string' || !url.trim()) return null;
  const s = url.trim();
  const decodedCheck = decodePercentSafe(s);
  if (/\/(?:science\/article\/(?:abs\/|pii\/)*)?pii\/S?[0-9A-Z-]+/i.test(s) && !/10\.\d{4,9}\//.test(decodedCheck)) {
    return null;
  }
  const m = /(?:^|[/:?=&])(10\.\d{4,9}(?:\/|%2[fF])[^\s"'?&#]+)/.exec(s);
  if (!m) return null;
  let cand = decodePercentSafe(m[1]);
  for (let pass = 0; pass < 2; pass++) {
    cand = cand.replace(/(?:\/(?:full|fulltext|html|pdf|epdf|abs|abstract|meta|figures|suppl|supplementary|citations|references)|\.full\.pdf|\.pdf|\.html?)$/i, '');
  }
  cand = trimUnbalancedTrailingClosers(cand);
  const bare = stripBareDoi(cand);
  return bare || null;
}

function normalizeDoi(doi) {
  const bare = stripBareDoi(doi);
  if (bare) return bare.toLowerCase();
  return String(doi || '')
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, '')
    .replace(/^doi:\s*/i, '');
}

function isNonBareDoiString(rawDoi) {
  const s = String(rawDoi || '').trim();
  if (!s) return false;
  return /^https?:\/\/(?:dx\.)?doi\.org\//i.test(s) || /^doi:\s*/i.test(s);
}

function isDuplicateDoiResolverUrl(rawUrl, rawDoi) {
  const bareDoi = stripBareDoi(rawDoi);
  const u = String(rawUrl || '').trim();
  if (!bareDoi || !u) return false;
  if (!/^https?:\/\/(?:dx\.)?doi\.org\//i.test(u)) return false;
  const urlBare = stripBareDoi(u);
  return Boolean(urlBare && urlBare.toLowerCase() === bareDoi.toLowerCase());
}

const PREPRINT_DOI_RE = /^(?:10\.48550\/|10\.1101\/|10\.2139\/ssrn|10\.26434\/|10\.21203\/)/i;
const PREPRINT_KEYWORD_RE = /\b(?:arxiv|corr|preprint|biorxiv|medrxiv|chemrxiv|techrxiv|ssrn|research\s?square|working\s+paper)\b/i;
const PREPRINT_URL_RE = /(?:^|[/:.])(?:arxiv\.org|ar5iv\.org|biorxiv\.org|medrxiv\.org|chemrxiv\.org|techrxiv\.org|ssrn\.com|researchsquare\.com)(?:[/:?#]|$)/i;
const ARXIV_RE = /arxiv|\bcorr\b/i;
const ARXIV_ID_TOKEN_RE = /^(?:arxiv:\s*)?(\d{4}\.\d{4,5}|[a-z-]+(?:\.[a-z]{2})?\/\d{7})(?:v\d+)?$/i;

export function isPreprintDoi(doi) {
  const norm = normalizeDoi(doi);
  return Boolean(norm && PREPRINT_DOI_RE.test(norm));
}

export function extractArxivId(entryOrCard) {
  if (!entryOrCard || typeof entryOrCard !== 'object') return null;
  const cleanId = (raw) => {
    const s = String(raw || '').trim().replace(/^arxiv:\s*/i, '').replace(/\.pdf$/i, '');
    const m = /^(\d{4}\.\d{4,5}|[a-z-]+(?:\.[a-z]{2})?\/\d{7})(?:v\d+)?$/i.exec(s);
    return m ? m[1].toLowerCase() : null;
  };
  const cardObj = isPlainObject(entryOrCard.card) ? entryOrCard.card : entryOrCard;
  const md = isPlainObject(cardObj.metadata) ? cardObj.metadata : null;
  if (md?.original_arxiv_id) {
    const id = cleanId(md.original_arxiv_id);
    if (id) return id;
  }
  if (cardObj.original_arxiv_id) {
    const id = cleanId(cardObj.original_arxiv_id);
    if (id) return id;
  }
  const e = entryOrCard.e || entryOrCard;
  const eprint = getEntryField(e, 'eprint');
  if (eprint) {
    const id = cleanId(eprint);
    if (id) return id;
  }
  const doiNorm = normalizeDoi(getEntryField(e, 'doi') || md?.doi || '');
  const dm = /^10\.48550\/arxiv\.(\d{4}\.\d{4,5}|[a-z-]+(?:\.[a-z]{2})?\/\d{7})(?:v\d+)?$/i.exec(doiNorm);
  if (dm) return dm[1].toLowerCase();
  const url = getEntryField(e, 'url') || String(md?.url || '');
  const um = /(?:arxiv|ar5iv)\.org\/(?:abs|pdf|html)\/(\d{4}\.\d{4,5}|[a-z-]+(?:\.[a-z]{2})?\/\d{7})(?:v\d+)?/i.exec(url);
  if (um) return um[1].toLowerCase();
  for (const f of ['journal', 'howpublished', 'note']) {
    const txt = getEntryField(e, f);
    const tm = /\barxiv:\s*(\d{4}\.\d{4,5}|[a-z-]+(?:\.[a-z]{2})?\/\d{7})(?:v\d+)?/i.exec(txt);
    if (tm) return tm[1].toLowerCase();
  }
  return null;
}

/**
 * Full 5-class preprint signal detector (spec §9.3 rule 2 / arch §7.1.2).
 * Returns `{ isPreprint, provider, signals }`.
 */
export function detectPreprintSignals(entry) {
  if (!entry || typeof entry !== 'object') return { isPreprint: false, provider: null, signals: [] };
  const signals = [];
  const type = String(entry.type || '').toLowerCase();
  const journal = getEntryField(entry, 'journal');
  const booktitle = getEntryField(entry, 'booktitle');
  const howpublished = getEntryField(entry, 'howpublished');
  const note = getEntryField(entry, 'note');
  const series = getEntryField(entry, 'series');
  const publisher = getEntryField(entry, 'publisher');
  const doi = getEntryField(entry, 'doi');
  const url = getEntryField(entry, 'url');
  const eprint = getEntryField(entry, 'eprint');
  const archiveprefix = getEntryField(entry, 'archiveprefix');
  const primaryclass = getEntryField(entry, 'primaryclass');
  const eprinttype = getEntryField(entry, 'eprinttype');

  const hasFormalVenue =
    (Boolean(journal) && !PREPRINT_KEYWORD_RE.test(journal)) ||
    (Boolean(booktitle) && !PREPRINT_KEYWORD_RE.test(booktitle));
  const bareDoi = stripBareDoi(doi);
  const hasFormalDoi = Boolean(bareDoi) && !isPreprintDoi(bareDoi);

  // Class 1: @unpublished or @misc without formal venue/DOI
  if (type === 'unpublished') signals.push('type_unpublished');
  else if (type === 'misc' && !hasFormalVenue && !hasFormalDoi) signals.push('type_misc');

  // Class 2: preprint keywords in venue/note fields
  const venueNoteJoined = [journal, booktitle, howpublished, note, series].filter(Boolean).join(' | ');
  if (venueNoteJoined && PREPRINT_KEYWORD_RE.test(venueNoteJoined)) signals.push('venue_or_note_keyword');
  else if (!hasFormalVenue && publisher && /\b(?:arxiv|biorxiv|medrxiv|chemrxiv|ssrn|cold spring harbor)\b/i.test(publisher) && type === 'misc') {
    signals.push('venue_or_note_keyword');
  }

  // Class 3: eprint / archivePrefix / primaryClass / eprinttype
  if (eprint || archiveprefix || primaryclass || eprinttype) {
    if (!hasFormalVenue || PREPRINT_KEYWORD_RE.test(venueNoteJoined) || isPreprintDoi(doi) || type === 'misc' || type === 'unpublished') {
      signals.push('eprint_fields');
    } else {
      signals.push('eprint_fields');
    }
  }

  // Class 4: preprint DOI registration prefix (10.48550, 10.1101, 10.2139/ssrn, 10.26434, 10.21203)
  if (isPreprintDoi(doi)) signals.push('preprint_doi');

  // Class 5: preprint URL / howpublished domain without formal venue
  if (!hasFormalVenue && ((url && PREPRINT_URL_RE.test(url)) || (howpublished && PREPRINT_URL_RE.test(howpublished)))) {
    signals.push('preprint_url');
  }

  if (signals.length === 0) return { isPreprint: false, provider: null, signals: [] };

  const allText = [venueNoteJoined, publisher, archiveprefix, eprinttype, url, doi].filter(Boolean).join(' ');
  let provider = 'other';
  if (/medrxiv/i.test(allText)) provider = 'medrxiv';
  else if (/biorxiv/i.test(allText) || /^10\.1101\//i.test(normalizeDoi(doi))) provider = 'biorxiv';
  else if (/ssrn/i.test(allText) || /^10\.2139\/ssrn/i.test(normalizeDoi(doi))) provider = 'ssrn';
  else if (/chemrxiv/i.test(allText) || /^10\.26434\//i.test(normalizeDoi(doi))) provider = 'chemrxiv';
  else if (/research\s?square/i.test(allText) || /^10\.21203\//i.test(normalizeDoi(doi))) provider = 'researchsquare';
  else if (ARXIV_RE.test(allText) || /ar5iv\.org/i.test(allText) || /^10\.48550\//i.test(normalizeDoi(doi)) || ARXIV_ID_TOKEN_RE.test(eprint)) {
    provider = 'arxiv';
  }
  return { isPreprint: true, provider, signals };
}

export function isPreprintEntry(e) {
  return detectPreprintSignals(e).isPreprint;
}

export function isArxivEntry(e) {
  for (const f of ['journal', 'booktitle', 'howpublished', 'note', 'publisher', 'eprinttype', 'archiveprefix']) {
    if (ARXIV_RE.test(getEntryField(e, f))) return true;
  }
  const url = getEntryField(e, 'url');
  if (/arxiv\.org|ar5iv\.org/i.test(url) && !getEntryField(e, 'journal') && !getEntryField(e, 'booktitle')) return true;
  if (/^10\.48550\//i.test(normalizeDoi(getEntryField(e, 'doi')))) return true;
  if (ARXIV_ID_TOKEN_RE.test(getEntryField(e, 'eprint'))) return true;
  return false;
}

export function normalizeTitleKey(title) {
  return deaccent(title).replace(/\\[A-Za-z]+/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

const WIN_RESERVED_DEVICE_RE = /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\..*)?$/i;
const PROTO_UNSAFE_KEY_SET = new Set([
  ...FORBIDDEN_OBJECT_KEYS,
  'toString',
  'toLocaleString',
  'valueOf',
  'hasOwnProperty',
  'isPrototypeOf',
  'propertyIsEnumerable',
  '__defineGetter__',
  '__defineSetter__',
  '__lookupGetter__',
  '__lookupSetter__',
]);

/**
 * Maps an arbitrary BibTeX citation key (including `DBLP:conf/iclr/...` with colons/slashes)
 * to a deterministic, Windows-ADS-safe and traversal-safe `<slug>.json` filename.
 */
export function cardFilenameForKey(citeKey) {
  if (typeof citeKey !== 'string') throw usageError('cardFilenameForKey: citeKey must be a string');
  if (citeKey.includes('\0')) throw usageError('cardFilenameForKey: NUL byte in citeKey');
  const k = citeKey.trim();
  if (!k) throw usageError('cardFilenameForKey: citeKey must not be empty');
  if (
    /^[A-Za-z0-9._-]+$/.test(k) &&
    k !== '.' &&
    k !== '..' &&
    k.length <= 120 &&
    !WIN_RESERVED_DEVICE_RE.test(k) &&
    !PROTO_UNSAFE_KEY_SET.has(k)
  ) {
    return `${k}.json`;
  }
  let prefix = trimEdgeCharsLinear(k.replace(/[^A-Za-z0-9._-]+/g, '_'), /[._-]/).slice(0, 80);
  prefix = trimEdgeCharsLinear(prefix, /[._-]/);
  if (!prefix || prefix === '.' || prefix === '..' || WIN_RESERVED_DEVICE_RE.test(prefix) || PROTO_UNSAFE_KEY_SET.has(prefix)) {
    prefix = 'key';
  }
  const hash10 = crypto.createHash('sha256').update(k, 'utf8').digest('hex').slice(0, 10);
  return `${prefix}__${hash10}.json`;
}

const FORMAL_TYPES = new Set(['inproceedings', 'article', 'incollection', 'book', 'phdthesis', 'techreport']);

function entryFromMetadata(md, citeKey) {
  const type = String(md.entry_type || 'misc').toLowerCase();
  const fields = new Map();
  if (md.title) fields.set('title', String(md.title));
  const rawAuthors = md.authors !== undefined ? md.authors : md.author;
  const authors = Array.isArray(rawAuthors) ? rawAuthors.map(String).filter(Boolean) : typeof rawAuthors === 'string' && rawAuthors.trim() ? [rawAuthors.trim()] : [];
  if (authors.length) fields.set('author', authors.join(' and '));
  if (md.venue) {
    if (type === 'article') fields.set('journal', String(md.venue));
    else if (type === 'inproceedings' || type === 'incollection') fields.set('booktitle', String(md.venue));
    else if (type === 'misc') fields.set('howpublished', String(md.venue));
    else if (type === 'phdthesis') fields.set('school', String(md.venue));
    else if (type === 'techreport') fields.set('institution', String(md.venue));
  }
  for (const f of ['volume', 'number', 'pages', 'publisher', 'doi', 'url', 'isbn']) {
    if (md[f] !== undefined && md[f] !== null && String(md[f]).trim() !== '') fields.set(f, String(md[f]).trim());
  }
  if (md.year) fields.set('year', String(md.year));
  return { type, key: String(citeKey || ''), fields, line: 0, raw: '' };
}

const PREPRINT_ONLY_FIELDS = ['eprint', 'archiveprefix', 'primaryclass', 'eprinttype'];

/**
 * Upgrades a preprint/misc record (or reconciles a published record when `verifiedStatus === 'VERIFIED_PUBLISHED'`)
 * to the card's peer-reviewed venue, unconditionally overwriting `author` (full list + order) and `title`
 * from verified published metadata and purging preprint-only fields/DOIs/URLs.
 */
export function upgradeFromMetadata(e, md, { verifiedStatus = '', upgradePreprints = 'auto', explicitPreprintIntent = false } = {}) {
  if (!e || !isPlainObject(md)) return false;
  if (explicitPreprintIntent === true) return false;
  const type = String(md.entry_type || '').toLowerCase();
  if (!FORMAL_TYPES.has(type) || !md.venue) return false;
  const entryIsPreprint = isPreprintEntry(e) || e.type === 'misc' || e.type === 'unpublished';
  const wasPreprint = entryIsPreprint || Boolean(md.original_arxiv_id);
  if (entryIsPreprint && upgradePreprints === 'suggest') return false;
  const isVerifiedPub = String(verifiedStatus || '').toUpperCase() === 'VERIFIED_PUBLISHED';
  if (!wasPreprint && !isVerifiedPub) return false;
  if (!wasPreprint && e.type === type && !isVerifiedPub) return false;

  const formal = entryFromMetadata(md, e.key);
  let mutated = entryIsPreprint || e.type !== type;

  if (entryIsPreprint) {
    for (const f of ['journal', 'booktitle', 'howpublished', ...PREPRINT_ONLY_FIELDS]) {
      if (e.fields.has(f)) {
        e.fields.delete(f);
        mutated = true;
      }
    }
    for (const nf of ['note', 'series']) {
      if (PREPRINT_KEYWORD_RE.test(String(e.fields.get(nf) || ''))) {
        e.fields.delete(nf);
        mutated = true;
      }
    }
  } else {
    for (const f of PREPRINT_ONLY_FIELDS) {
      if (e.fields.has(f)) {
        e.fields.delete(f);
        mutated = true;
      }
    }
  }

  if (PREPRINT_URL_RE.test(String(e.fields.get('url') || ''))) {
    e.fields.delete('url');
    mutated = true;
  }
  const formalDoi = formal.fields.get('doi') || '';
  if (isPreprintDoi(e.fields.get('doi')) && (!formalDoi || isPreprintDoi(formalDoi))) {
    e.fields.delete('doi');
    mutated = true;
  }

  e.type = type;
  for (const [k, v] of formal.fields) {
    if (!String(v).trim()) continue;
    if (k === 'doi' && isPreprintDoi(v)) continue;
    if (k === 'url' && PREPRINT_URL_RE.test(v)) continue;
    if (e.fields.get(k) !== v) mutated = true;
    e.fields.set(k, v);
  }
  return mutated;
}

function richness(e) {
  return [...e.fields.values()].filter((v) => String(v).trim()).length;
}

/**
 * Copies missing bibliographic fields from `loser` into `winner`, strictly blocking reverse pollution
 * of preprint DOIs (`10.48550/*`, `10.1101/*`, etc.) or preprint URLs into formal published entries.
 */
function mergeMissing(winner, loser) {
  const winnerFormal = !isPreprintEntry(winner) && FORMAL_TYPES.has(winner.type);
  const loserPreprint = isPreprintEntry(loser);
  for (const f of ['doi', 'pages', 'volume', 'number', 'publisher', 'url']) {
    if (winner.fields.get(f) || !loser.fields.get(f)) continue;
    const val = loser.fields.get(f);
    if ((winnerFormal || !isPreprintEntry(winner)) && (f === 'doi' && isPreprintDoi(val))) continue;
    if ((winnerFormal || loserPreprint) && f === 'url' && PREPRINT_URL_RE.test(val)) continue;
    winner.fields.set(f, val);
  }
}

function loadCards(cardsAbs) {
  const out = [];
  if (!cardsAbs || !fs.existsSync(cardsAbs)) return out;
  const files = fs
    .readdirSync(cardsAbs)
    .filter((f) => /\.json$/i.test(f) && !/\.tmp\.\d+\./.test(f))
    .sort((a, b) => a.localeCompare(b));
  for (const f of files) {
    const abs = path.join(cardsAbs, f);
    const card = readJsonSafe(abs);
    const validCard = isPlainObject(card) ? card : null;
    const stem = f.replace(/\.json$/i, '');
    const citeKey = validCard && typeof validCard.cite_key === 'string' && validCard.cite_key.trim() ? validCard.cite_key.trim() : stem;
    out.push({ file: f, abs, card: validCard, stem, key: citeKey });
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// Dominant style inference (`inferBibStyle`, threshold = 0.6) & strict vs formatting diff helpers
// ---------------------------------------------------------------------------------------------

function pickDominant(counter, total, threshold, fallbackWhenEmpty) {
  if (total === 0) return fallbackWhenEmpty;
  let bestKey = null;
  let bestCount = -1;
  for (const [k, cnt] of counter.entries()) {
    if (cnt > bestCount) {
      bestKey = k;
      bestCount = cnt;
    }
  }
  if (bestKey !== null && bestCount / total >= threshold) return bestKey;
  return 'mixed';
}

const ABBREV_JOURNAL_TOKEN_RE = /\b(?:J\.|Trans\.|Proc\.|Lett\.|Rev\.|Int\.|Conf\.|Symp\.|Comput\.|Sci\.|Eng\.|Math\.|Phys\.|Soc\.|Bull\.|Ann\.|Commun\.|Mag\.| Syst\.|Mach\.|Learn\.|Patt\.|Anal\.|Intell\.)/;

export function inferBibStyle(entries, rawBibText = '', { dominanceThreshold = 0.6 } = {}) {
  const thr = Number.isFinite(Number(dominanceThreshold)) && Number(dominanceThreshold) > 0 && Number(dominanceThreshold) <= 1 ? Number(dominanceThreshold) : 0.6;
  const list = Array.isArray(entries) ? entries : rawBibText ? parseBibtex(rawBibText).entries : [];

  const indentCounts = new Map();
  let indentTotal = 0;
  const eqCounts = new Map();
  let eqTotal = 0;
  const delimCounts = new Map();
  let delimTotal = 0;
  let trailingTrue = 0;
  let trailingTotal = 0;
  const authorStyleCounts = new Map();
  let authorStyleTotal = 0;
  const givenStyleCounts = new Map();
  let givenStyleTotal = 0;
  const journalStyleCounts = new Map();
  let journalStyleTotal = 0;
  const typeSeqCounts = new Map();
  const typeTotals = new Map();

  const bump = (map, k) => map.set(k, (map.get(k) || 0) + 1);

  for (const e of list) {
    if (!e || typeof e !== 'object') continue;
    if (e.raw) {
      const rs = detectEntryRawStyle(e.raw, e.fields);
      bump(indentCounts, rs.indent);
      indentTotal++;
      bump(eqCounts, rs.equalsSpacing);
      eqTotal++;
      bump(delimCounts, rs.valueDelimiter);
      delimTotal++;
      if (rs.trailingComma) trailingTrue++;
      trailingTotal++;
    }
    const t = String(e.type || '').toLowerCase();
    if (t && !FORBIDDEN_OBJECT_KEYS.has(t) && e.fields instanceof Map && e.fields.size > 0) {
      const fseq = [...e.fields.keys()];
      const sig = fseq.join(',');
      if (!typeSeqCounts.has(t)) typeSeqCounts.set(t, new Map());
      bump(typeSeqCounts.get(t), sig);
      bump(typeTotals, t);
    }

    const authorStr = getEntryField(e, 'author');
    if (authorStr) {
      for (const a of splitAuthors(authorStr.replace(/(?<!\s)\s*;\s*/g, ' and '))) {
        if (!a || /^others$/i.test(a)) continue;
        const cleanA = a.replace(/[{}]/g, '').trim();
        let givenPart = '';
        if (cleanA.includes(',')) {
          bump(authorStyleCounts, 'last_first');
          authorStyleTotal++;
          givenPart = cleanA.split(',').slice(1).join(' ').trim();
        } else if (/\s/.test(cleanA)) {
          bump(authorStyleCounts, 'first_last');
          authorStyleTotal++;
          const toks = cleanA.split(/\s+/);
          givenPart = toks.slice(0, -1).join(' ').trim();
        }
        if (givenPart) {
          const gtoks = givenPart.split(/[\s-]+/).filter(Boolean);
          if (gtoks.length > 0) {
            const allInitials = gtoks.every((gt) => /^[A-Za-z]\.?$/.test(gt));
            bump(givenStyleCounts, allInitials ? 'initials' : 'full');
            givenStyleTotal++;
          }
        }
      }
    }

    const journal = getEntryField(e, 'journal');
    if (journal && !PREPRINT_KEYWORD_RE.test(journal)) {
      const isAbbr = ABBREV_JOURNAL_TOKEN_RE.test(journal) || /\b[A-Za-z]{2,}\./.test(journal);
      bump(journalStyleCounts, isAbbr ? 'abbreviated' : 'full');
      journalStyleTotal++;
    }
  }

  const fieldOrderByType = Object.create(null);
  for (const [t, seqMap] of typeSeqCounts.entries()) {
    const tot = typeTotals.get(t) || 0;
    const domSig = pickDominant(seqMap, tot, thr, null);
    if (domSig && domSig !== 'mixed') {
      fieldOrderByType[t] = domSig.split(',');
    }
  }

  let trailingComma = false;
  if (trailingTotal > 0) {
    if (trailingTrue / trailingTotal >= thr) trailingComma = true;
    else if ((trailingTotal - trailingTrue) / trailingTotal >= thr) trailingComma = false;
  }

  return {
    dominanceThreshold: thr,
    indent: pickDominant(indentCounts, indentTotal, thr, '  '),
    equalsSpacing: pickDominant(eqCounts, eqTotal, thr, 'spaced'),
    valueDelimiter: pickDominant(delimCounts, delimTotal, thr, 'braces'),
    trailingComma,
    authorNameStyle: pickDominant(authorStyleCounts, authorStyleTotal, thr, 'last_first'),
    authorGivenNameStyle: pickDominant(givenStyleCounts, givenStyleTotal, thr, 'full'),
    journalNameStyle: pickDominant(journalStyleCounts, journalStyleTotal, thr, 'full'),
    fieldOrderByType,
  };
}

function canonicalAuthorPersonTokens(singleAuthor) {
  const cleaned = deaccent(singleAuthor)
    .replace(/\\[A-Za-z]+/g, ' ')
    .replace(/[{}]/g, '')
    .trim();
  if (!cleaned) return '';
  let last = '';
  let given = '';
  if (cleaned.includes(',')) {
    const [l, ...rest] = cleaned.split(',');
    last = l.trim();
    given = rest.join(' ').trim();
  } else {
    const parts = cleaned.split(/\s+/).filter(Boolean);
    last = parts.length ? parts[parts.length - 1] : '';
    given = parts.slice(0, -1).join(' ');
  }
  const normTok = (x) => x.toLowerCase().replace(/[^a-z0-9]/g, '');
  const givenNorm = given.split(/[\s.-]+/).map(normTok).filter(Boolean).join('.');
  return `${normTok(last)}|${givenNorm}`;
}

function normalizeStrictFieldValue(field, val) {
  const s = String(val ?? '').trim();
  if (!s) return '';
  if (field === 'doi') return normalizeDoi(s);
  if (field === 'pages') {
    return s
      .replace(/[{}]/g, '')
      .replace(/(?<!\s)\s*[-\u2013\u2014]+\s*/g, '--')
      .replace(/[.,;]+$/, '')
      .toLowerCase();
  }
  if (field === 'author') {
    const list = splitAuthors(s.replace(/(?<!\s)\s*;\s*/g, ' and '));
    return list.map(canonicalAuthorPersonTokens).filter(Boolean).join(' && ');
  }
  if (field === 'year') {
    const m = /(\d{4})/.exec(s);
    return m ? m[1] : s.toLowerCase();
  }
  return deaccent(s)
    .replace(/\\([&%_])/g, '$1')
    .replace(/\\[A-Za-z]+\*?/g, ' ')
    .replace(/[{}]/g, '')
    .replace(/[\u2013\u2014-]+/g, '-')
    .replace(/[.,;:!?]+$/, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function formatAuthorListForStyle(authorVal, targetStyle) {
  if (!authorVal || (targetStyle !== 'last_first' && targetStyle !== 'first_last')) return authorVal;
  const parts = splitAuthors(authorVal);
  let changed = false;
  const converted = parts.map((a) => {
    if (!a || /^others$/i.test(a) || /[{}]/.test(a)) return a;
    if (targetStyle === 'first_last' && a.includes(',')) {
      const cparts = a.split(',').map((x) => x.trim()).filter(Boolean);
      if (cparts.length === 2) {
        changed = true;
        return `${cparts[1]} ${cparts[0]}`;
      }
    } else if (targetStyle === 'last_first' && !a.includes(',')) {
      const wparts = a.trim().split(/\s+/).filter(Boolean);
      if (wparts.length === 2 && !/^(?:van|von|de|del|della|di|du|la|le|st\.?)$/i.test(wparts[0])) {
        changed = true;
        return `${wparts[1]}, ${wparts[0]}`;
      }
    }
    return a;
  });
  return changed ? converted.join(' and ') : authorVal;
}

// =============================================================================================
// Subcommand 2: bib-canonicalize (dual-mode: greenfield GS & standalone preserve/infer)
// =============================================================================================

function buildSuggestedUpgradeEntry(baseEntry, cardObj, md) {
  let e = null;
  if (typeof cardObj?.raw_bibtex === 'string' && cardObj.raw_bibtex.trim()) {
    const parsed = parseBibtex(cardObj.raw_bibtex);
    if (parsed.entries[0]) e = cloneEntry(parsed.entries[0]);
  }
  if (!e) e = cloneEntry(baseEntry);
  e.key = baseEntry.key;
  if (md) {
    upgradeFromMetadata(e, md, {
      verifiedStatus: cardObj?.verified_status || 'VERIFIED_PUBLISHED',
      upgradePreprints: 'auto',
      explicitPreprintIntent: false,
    });
  }
  if (e.fields.get('doi')) {
    const bare = stripBareDoi(e.fields.get('doi'));
    if (bare && !isPreprintDoi(bare)) e.fields.set('doi', bare);
    else if (isPreprintDoi(e.fields.get('doi'))) e.fields.delete('doi');
  }
  if (e.fields.get('doi') && e.fields.get('url') && isDuplicateDoiResolverUrl(e.fields.get('url'), e.fields.get('doi'))) {
    e.fields.delete('url');
  }
  if (e.fields.get('title')) e.fields.set('title', protectTitleCase(e.fields.get('title')).value);
  for (const f of ['title', 'booktitle', 'journal', 'publisher']) {
    if (e.fields.get(f)) e.fields.set(f, escapeSpecialChars(e.fields.get(f)));
  }
  if (e.fields.get('pages')) e.fields.set('pages', String(e.fields.get('pages')).replace(/(?<!\s)\s*[-\u2013\u2014]+\s*/g, '--'));
  return e;
}

function recordSubstantiveDiffs(substantiveFixes, finalKey, beforeEntry, afterEntry, reason = 'verified_published_reconciliation') {
  if (!beforeEntry || !afterEntry) return;
  for (const field of STRICT_FIELDS) {
    const beforeVal = getEntryField(beforeEntry, field);
    const afterVal = getEntryField(afterEntry, field);
    if (beforeVal === afterVal) continue;
    if (!beforeVal && !afterVal) continue;
    // Removing a preprint placeholder venue or preprint DOI during upgrade or keep-preprint is tracked cleanly
    if (field === 'doi' && isPreprintDoi(beforeVal) && !afterVal) continue;
    if (normalizeStrictFieldValue(field, beforeVal) !== normalizeStrictFieldValue(field, afterVal)) {
      substantiveFixes.push({
        key: finalKey,
        field,
        before: beforeVal,
        after: afterVal,
        reason,
      });
    }
  }
}

function workSignature(e, cardWrapper = null) {
  const rawDoi = getEntryField(e, 'doi');
  const bareDoi = stripBareDoi(rawDoi);
  const formalDoi = bareDoi && !isPreprintDoi(bareDoi) ? bareDoi.toLowerCase() : '';
  const preprintDoi = bareDoi && isPreprintDoi(bareDoi) ? bareDoi.toLowerCase() : '';
  const arxivId = extractArxivId(cardWrapper || e);
  const tkey = normalizeTitleKey(getEntryField(e, 'title'));
  const year = extractYear(e);
  return { formalDoi, preprintDoi, arxivId, tkey, year };
}

export function bibCanonicalize({
  bibPath,
  cardsDir,
  outPath,
  inPlace = false,
  bareDoi = true,
  dedupeDoiUrl = true,
  preserveKeys = false,
  preserveOrder = false,
  style = 'google-scholar',
  dominanceThreshold = 0.6,
  upgradePreprints = 'auto',
  backup = false,
  citationMapPath,
  cwd,
} = {}) {
  const bibAbs = resolveInsideWorkspace(bibPath, cwd, '--bib');
  const cardsAbs = resolveInsideWorkspace(cardsDir, cwd, '--cards-dir');
  const outAbs = resolveInsideWorkspace(outPath, cwd, '--out');
  const cmapAbs = resolveInsideWorkspace(citationMapPath, cwd, '--citation-map', { mustExist: Boolean(citationMapPath) });
  if (!bibAbs && !cardsAbs) throw usageError('bib-canonicalize: --bib (and/or --cards-dir) is required');
  if (cardsAbs && !fs.existsSync(cardsAbs)) throw usageError(`bib-canonicalize: --cards-dir not found "${cardsDir}"`);
  if (bibAbs && !fs.existsSync(bibAbs) && !cardsAbs) throw usageError(`bib-canonicalize: --bib not found "${bibPath}"`);
  if (inPlace && !bibAbs) throw usageError('bib-canonicalize: --in-place requires --bib');
  if (style !== 'google-scholar' && style !== 'infer') throw usageError('bib-canonicalize: --style must be "google-scholar" or "infer"');
  if (upgradePreprints !== 'auto' && upgradePreprints !== 'suggest') {
    throw usageError('bib-canonicalize: --upgrade-preprints must be "auto" or "suggest"');
  }

  const explicitIntentKeys = new Set();
  if (cmapAbs) {
    const cm = readJsonSafe(cmapAbs);
    if (isPlainObject(cm) && isPlainObject(cm.byKey)) {
      for (const [k, v] of Object.entries(cm.byKey)) {
        if (!FORBIDDEN_OBJECT_KEYS.has(k) && isPlainObject(v) && v.explicitPreprintIntent === true) {
          explicitIntentKeys.add(k);
        }
      }
    }
  }

  const errors = [];
  const warnings = [];
  const substantiveFixes = [];
  const formattingNormalizations = [];
  const preprintUpgradeSuggestions = [];
  const duplicateKeyAliases = [];

  let rawBibText = '';
  const origBibEntries = [];
  const pool = [];
  if (bibAbs && fs.existsSync(bibAbs)) {
    rawBibText = readText(bibAbs);
    const parsed = parseBibtex(rawBibText);
    for (const er of parsed.errors) errors.push(`${path.basename(bibAbs)}:${er.line}: ${er.message}`);
    for (const e of parsed.entries) {
      origBibEntries.push(cloneEntry(e));
      pool.push({
        e,
        baselineEntry: cloneEntry(e),
        rawStyle: detectEntryRawStyle(e.raw, e.fields),
        origin: 'bib',
        origKeys: [e.key],
        card: null,
      });
    }
  }

  const inferredStyle = style === 'infer' ? inferBibStyle(origBibEntries, rawBibText, { dominanceThreshold }) : null;

  const cards = loadCards(cardsAbs);
  for (const c of cards) {
    if (!c.card) {
      warnings.push(`cards/${c.file}: invalid JSON card skipped`);
      continue;
    }
    const md = isPlainObject(c.card.metadata) ? c.card.metadata : null;
    const cardKey = c.key;
    const hasExplicitIntent =
      c.card.preprint_intent_in_text === true ||
      explicitIntentKeys.has(cardKey);

    let e = null;
    if (typeof c.card.raw_bibtex === 'string' && c.card.raw_bibtex.trim()) {
      const parsed = parseBibtex(c.card.raw_bibtex);
      for (const er of parsed.errors) errors.push(`cards/${c.file}: raw_bibtex: ${er.message}`);
      e = parsed.entries[0] || null;
    }
    if (!e && md) e = entryFromMetadata(md, cardKey);
    if (!e) {
      warnings.push(`cards/${c.file}: no raw_bibtex or metadata; skipped`);
      continue;
    }
    const preCardSnapshot = cloneEntry(e);
    const wasCardPreprint = isPreprintEntry(e) || e.type === 'misc' || e.type === 'unpublished';

    if (md && !hasExplicitIntent && (upgradePreprints === 'auto' || !wasCardPreprint)) {
      const upgraded = upgradeFromMetadata(e, md, {
        verifiedStatus: c.card.verified_status || '',
        upgradePreprints,
        explicitPreprintIntent: false,
      });
      if (upgraded && wasCardPreprint && FORMAL_TYPES.has(e.type)) {
        e.upgradedFromArxiv = true;
      }
    }
    const origKeys = [e.key, c.card.cite_key, c.stem].filter((k) => typeof k === 'string' && k);
    pool.push({
      e,
      baselineEntry: preCardSnapshot,
      rawStyle: detectEntryRawStyle(e.raw, e.fields),
      origin: 'card',
      origKeys,
      card: c,
      explicitPreprintIntent: hasExplicitIntent,
    });
  }

  const final = [];
  let deduplicatedCount = 0;

  if (preserveKeys) {
    // Preserve every original .bib citation key 100%; cards reconcile onto matching key only.
    const indexByKey = new Map();
    for (const item of pool) {
      if (item.origin === 'bib') {
        if (!indexByKey.has(item.e.key)) {
          final.push({
            e: item.e,
            baselineEntry: item.baselineEntry,
            rawStyle: item.rawStyle,
            origin: 'bib',
            origKeys: [item.e.key],
            cards: [],
          });
          indexByKey.set(item.e.key, final.length - 1);
        }
        continue;
      }

      // Card item in preserveKeys mode
      const targetKey = item.card?.key || item.e.key;
      const existingIdx = indexByKey.has(targetKey) ? indexByKey.get(targetKey) : -1;
      const cardObj = item.card?.card || null;
      const md = isPlainObject(cardObj?.metadata) ? cardObj.metadata : null;
      const hasIntent = Boolean(item.explicitPreprintIntent || explicitIntentKeys.has(targetKey));

      if (existingIdx < 0) {
        item.e.key = targetKey;
        if (upgradePreprints === 'suggest' && !hasIntent && isPreprintEntry(item.e) && md && FORMAL_TYPES.has(String(md.entry_type || '').toLowerCase()) && md.venue) {
          const sug = buildSuggestedUpgradeEntry(item.e, cardObj, md);
          preprintUpgradeSuggestions.push({
            key: targetKey,
            fromType: item.e.type,
            toType: sug.type,
            venue: String(md.venue),
            year: extractYear(sug),
            doi: getEntryField(sug, 'doi'),
            suggestedBibtex: inferredStyle ? serializeEntryWithStyle(sug, inferredStyle, item.rawStyle) : serializeEntry(sug),
          });
        }
        final.push({
          e: item.e,
          baselineEntry: item.baselineEntry,
          rawStyle: item.rawStyle,
          origin: 'card',
          origKeys: [targetKey],
          cards: item.card ? [item.card] : [],
        });
        indexByKey.set(targetKey, final.length - 1);
        continue;
      }

      const existing = final[existingIdx];
      const bibWasPreprint = isPreprintEntry(existing.e) || existing.e.type === 'misc' || existing.e.type === 'unpublished';
      const cardHasFormal =
        (md && FORMAL_TYPES.has(String(md.entry_type || '').toLowerCase()) && Boolean(md.venue)) ||
        (!isPreprintEntry(item.e) && FORMAL_TYPES.has(item.e.type));

      if (bibWasPreprint && cardHasFormal && (hasIntent || upgradePreprints === 'suggest')) {
        // Keep original preprint type (@misc / @unpublished) in .bib; reconcile author/title/year if verified, and emit suggestion when !hasIntent
        if (!hasIntent && upgradePreprints === 'suggest') {
          const sug = buildSuggestedUpgradeEntry(existing.e, cardObj, md);
          preprintUpgradeSuggestions.push({
            key: targetKey,
            fromType: existing.e.type,
            toType: sug.type,
            venue: String(md?.venue || getEntryField(sug, 'booktitle') || getEntryField(sug, 'journal')),
            year: extractYear(sug),
            doi: getEntryField(sug, 'doi'),
            suggestedBibtex: inferredStyle ? serializeEntryWithStyle(sug, inferredStyle, existing.rawStyle) : serializeEntry(sug),
          });
        }
        if (String(cardObj?.verified_status || '').toUpperCase() === 'VERIFIED_PUBLISHED') {
          const formal = md ? entryFromMetadata(md, targetKey) : item.e;
          if (formal.fields.get('author')) existing.e.fields.set('author', formal.fields.get('author'));
          if (formal.fields.get('title')) existing.e.fields.set('title', formal.fields.get('title'));
          if (formal.fields.get('year')) existing.e.fields.set('year', formal.fields.get('year'));
          const fDoi = formal.fields.get('doi');
          if (fDoi && !isPreprintDoi(fDoi)) existing.e.fields.set('doi', fDoi);
        }
        existing.cards.push(...(item.card ? [item.card] : []));
      } else {
        // Auto upgrade or formal-to-formal card reconciliation preserving original key and extra non-preprint fields
        const winner = item.e;
        winner.key = targetKey;
        const winnerIsPreprint = isPreprintEntry(winner);
        if (bibWasPreprint && !winnerIsPreprint && FORMAL_TYPES.has(winner.type)) {
          winner.upgradedFromArxiv = true;
        }
        const upgradedFromPreprint = Boolean(winner.upgradedFromArxiv) || (bibWasPreprint && !winnerIsPreprint);
        for (const [fk, fv] of existing.e.fields.entries()) {
          if (winner.fields.has(fk)) continue;
          if (
            upgradedFromPreprint &&
            (PREPRINT_ONLY_FIELDS.includes(fk) ||
              fk === 'journal' ||
              fk === 'booktitle' ||
              fk === 'series' ||
              fk === 'howpublished' ||
              PREPRINT_KEYWORD_RE.test(String(fv || '')))
          ) {
            continue;
          }
          if (!winnerIsPreprint && fk === 'doi' && isPreprintDoi(fv)) continue;
          if (!winnerIsPreprint && fk === 'url' && PREPRINT_URL_RE.test(fv)) continue;
          winner.fields.set(fk, fv);
        }
        existing.e = winner;
        existing.cards.push(...(item.card ? [item.card] : []));
      }
    }

    // Detect duplicate works with distinct keys (reported in duplicateKeyAliases without deleting any key!)
    const seenByDoi = new Map();
    const seenByArxiv = new Map();
    const seenByTitle = new Map();
    for (const it of final) {
      const sig = workSignature(it.e, it.cards[0]);
      let primary = null;
      let reason = null;
      if (sig.formalDoi && seenByDoi.has(sig.formalDoi)) {
        primary = seenByDoi.get(sig.formalDoi);
        reason = `same_doi:${sig.formalDoi}`;
      } else if (sig.arxivId && seenByArxiv.has(sig.arxivId)) {
        primary = seenByArxiv.get(sig.arxivId);
        reason = `same_arxiv:${sig.arxivId}`;
      } else if (sig.tkey && sig.tkey.length >= 6 && seenByTitle.has(`${sig.tkey}:${sig.year}`)) {
        primary = seenByTitle.get(`${sig.tkey}:${sig.year}`);
        reason = 'same_title_and_year';
      }
      if (primary && primary !== it.e.key) {
        duplicateKeyAliases.push({ primaryKey: primary, aliasKey: it.e.key, keys: [primary, it.e.key], reason });
      } else {
        if (sig.formalDoi) seenByDoi.set(sig.formalDoi, it.e.key);
        if (sig.arxivId) seenByArxiv.set(sig.arxivId, it.e.key);
        if (sig.tkey && sig.tkey.length >= 6) seenByTitle.set(`${sig.tkey}:${sig.year}`, it.e.key);
      }
    }
  } else {
    // Greenfield / Google Scholar mode: deterministic dedupe across formal DOI, arXiv ID, preprint DOI, and title (+year unless preprint vs formal)
    const byFormalDoi = new Map();
    const byPreprintDoi = new Map();
    const byArxiv = new Map();
    const byTitle = new Map();

    for (const item of pool) {
      const sig = workSignature(item.e, item.card);
      let idx = -1;
      if (sig.formalDoi && byFormalDoi.has(sig.formalDoi)) idx = byFormalDoi.get(sig.formalDoi);
      if (idx < 0 && sig.arxivId && byArxiv.has(sig.arxivId)) idx = byArxiv.get(sig.arxivId);
      if (idx < 0 && sig.preprintDoi && byPreprintDoi.has(sig.preprintDoi)) idx = byPreprintDoi.get(sig.preprintDoi);
      if (idx < 0 && sig.tkey) {
        for (const cand of byTitle.get(sig.tkey) || []) {
          const other = final[cand].e;
          const y1 = sig.year;
          const y2 = extractYear(other);
          if (y1 === y2 || y1 === 'nd' || y2 === 'nd' || isPreprintEntry(item.e) || isPreprintEntry(other)) {
            idx = cand;
            break;
          }
        }
      }
      if (idx < 0) {
        final.push({
          e: item.e,
          baselineEntry: item.baselineEntry,
          rawStyle: item.rawStyle,
          origin: item.origin,
          origKeys: [...item.origKeys],
          cards: item.card ? [item.card] : [],
        });
        const ni = final.length - 1;
        if (sig.formalDoi) byFormalDoi.set(sig.formalDoi, ni);
        if (sig.preprintDoi) byPreprintDoi.set(sig.preprintDoi, ni);
        if (sig.arxivId) byArxiv.set(sig.arxivId, ni);
        if (sig.tkey) byTitle.set(sig.tkey, [...(byTitle.get(sig.tkey) || []), ni]);
        continue;
      }

      deduplicatedCount++;
      const existing = final[idx];
      const exPre = isPreprintEntry(existing.e);
      const inPre = isPreprintEntry(item.e);
      const cardObj = item.card?.card || existing.cards[0]?.card || null;
      const md = isPlainObject(cardObj?.metadata) ? cardObj.metadata : null;
      const hasIntent = Boolean(item.explicitPreprintIntent);

      if (upgradePreprints === 'suggest' && !hasIntent && exPre !== inPre) {
        const preEntry = exPre ? existing.e : item.e;
        const formEntry = exPre ? item.e : existing.e;
        const sug = buildSuggestedUpgradeEntry(preEntry, cardObj, md || { entry_type: formEntry.type, venue: getEntryField(formEntry, 'booktitle') || getEntryField(formEntry, 'journal'), year: extractYear(formEntry) });
        preprintUpgradeSuggestions.push({
          key: preEntry.key,
          fromType: preEntry.type,
          toType: formEntry.type,
          venue: getEntryField(formEntry, 'booktitle') || getEntryField(formEntry, 'journal'),
          year: extractYear(formEntry),
          doi: getEntryField(formEntry, 'doi'),
          suggestedBibtex: serializeEntry(sug),
        });
        existing.origKeys.push(...item.origKeys);
        if (item.card) existing.cards.push(item.card);
        continue;
      }

      let incomingWins;
      if (exPre !== inPre) incomingWins = exPre;
      else if (existing.origin !== item.origin) incomingWins = item.origin === 'card';
      else incomingWins = richness(item.e) >= richness(existing.e);
      const winner = incomingWins ? item.e : existing.e;
      const loser = incomingWins ? existing.e : item.e;
      if (exPre !== inPre) winner.upgradedFromArxiv = true;
      mergeMissing(winner, loser);
      final[idx] = {
        e: winner,
        baselineEntry: existing.origin === 'bib' ? existing.baselineEntry : item.baselineEntry,
        rawStyle: existing.rawStyle || item.rawStyle,
        origin: incomingWins ? item.origin : existing.origin,
        origKeys: [...existing.origKeys, ...item.origKeys],
        cards: [...existing.cards, ...(item.card ? [item.card] : [])],
      };
      const wSig = workSignature(winner, final[idx].cards[0]);
      if (wSig.formalDoi) byFormalDoi.set(wSig.formalDoi, idx);
      if (wSig.arxivId) byArxiv.set(wSig.arxivId, idx);
    }
  }

  const upgradedFromArxivCount = final.filter((it) => it.e.upgradedFromArxiv === true).length;

  // Assign final citation keys & entry order BEFORE recording per-key ledger items
  if (!preserveKeys) {
    const groups = new Map();
    for (const it of final) {
      it.baseKey = googleScholarKey(it.e);
      groups.set(it.baseKey, [...(groups.get(it.baseKey) || []), it]);
    }
    for (const [base, items] of groups) {
      items.sort((a, b) => normalizeTitleKey(a.e.fields.get('title') || '').localeCompare(normalizeTitleKey(b.e.fields.get('title') || '')));
      items.forEach((it, i) => {
        it.e.key = i === 0 ? base : `${base}${String.fromCharCode(96 + i)}`;
      });
    }
  }
  if (!preserveOrder) {
    final.sort((a, b) => a.e.key.localeCompare(b.e.key));
  }

  // Normalize fields + populate substantiveFixes vs formattingNormalizations dual ledgers
  let protectedTokensCount = 0;
  let bareDoiNormalizedCount = 0;
  let dedupedDoiUrlCount = 0;

  for (const it of final) {
    const e = it.e;

    // 1. Bare DOI normalization (never runs escapeSpecialChars on doi/url; preserves balanced SICI parens)
    if (bareDoi && e.fields.get('doi')) {
      const rawD = String(e.fields.get('doi')).trim();
      const stripped = stripBareDoi(rawD);
      if (stripped && stripped !== rawD) {
        e.fields.set('doi', stripped);
        bareDoiNormalizedCount++;
        formattingNormalizations.push({ key: e.key, kind: 'bare_doi', detail: `stripped wrapper from "${rawD}" -> "${stripped}"` });
      }
    }

    // 2. Dedupe redundant doi.org resolver URL when identical to entry's DOI
    if (dedupeDoiUrl && e.fields.get('doi') && e.fields.get('url')) {
      const rawU = String(e.fields.get('url')).trim();
      if (isDuplicateDoiResolverUrl(rawU, e.fields.get('doi'))) {
        e.fields.delete('url');
        dedupedDoiUrlCount++;
        formattingNormalizations.push({ key: e.key, kind: 'dedupe_doi_url', detail: `removed duplicate ${rawU} url` });
      }
    }

    // 3. Author separator (`;` -> ` and `) and dominant author style in infer mode
    if (e.fields.get('author')) {
      const rawAuth = String(e.fields.get('author'));
      if (/;/.test(rawAuth) && !/\band\b/i.test(rawAuth)) {
        const semiFixed = rawAuth.replace(/(?<!\s)\s*;\s*/g, ' and ');
        if (semiFixed !== rawAuth) {
          e.fields.set('author', semiFixed);
          formattingNormalizations.push({ key: e.key, kind: 'author_separator', detail: 'normalized ";" author separator to " and "' });
        }
      }
      if (inferredStyle && (inferredStyle.authorNameStyle === 'last_first' || inferredStyle.authorNameStyle === 'first_last')) {
        const curAuth = e.fields.get('author');
        const styledAuth = formatAuthorListForStyle(curAuth, inferredStyle.authorNameStyle);
        if (styledAuth !== curAuth) {
          e.fields.set('author', styledAuth);
          formattingNormalizations.push({ key: e.key, kind: 'author_name_style', detail: `aligned author style to ${inferredStyle.authorNameStyle}` });
        }
      }
    }

    // 4. Case protection + special char escaping + pages en-dash
    if (e.fields.get('title')) {
      const pr = protectTitleCase(e.fields.get('title'));
      if (pr.count > 0) {
        protectedTokensCount += pr.count;
        e.fields.set('title', pr.value);
        formattingNormalizations.push({ key: e.key, kind: 'brace_protection', detail: `protected ${pr.count} token(s)` });
      }
    }
    for (const f of ['title', 'booktitle', 'journal', 'publisher']) {
      if (e.fields.get(f)) {
        const beforeEsc = e.fields.get(f);
        const afterEsc = escapeSpecialChars(beforeEsc);
        if (afterEsc !== beforeEsc) {
          e.fields.set(f, afterEsc);
          formattingNormalizations.push({ key: e.key, kind: 'special_char_escape', detail: `escaped LaTeX special character(s) in ${f}` });
        }
      }
    }
    if (e.fields.get('pages')) {
      const beforeP = String(e.fields.get('pages'));
      const afterP = beforeP.replace(/(?<!\s)\s*[-\u2013\u2014]+\s*/g, '--');
      if (afterP !== beforeP) {
        e.fields.set('pages', afterP);
        formattingNormalizations.push({ key: e.key, kind: 'page_dash_style', detail: `normalized pages "${beforeP}" -> "${afterP}"` });
      }
    }

    // 5. Substantive strictFields diff against baseline
    recordSubstantiveDiffs(
      substantiveFixes,
      e.key,
      it.baselineEntry,
      e,
      e.upgradedFromArxiv ? 'preprint_to_published_upgrade' : 'verified_published_reconciliation'
    );
  }

  const keyMap = Object.create(null);
  for (const it of final) {
    for (const k of it.origKeys) {
      if (k && !PROTO_UNSAFE_KEY_SET.has(k) && !Object.hasOwn(keyMap, k)) keyMap[k] = it.e.key;
    }
  }

  const bibtex = inferredStyle
    ? final.map((it) => serializeEntryWithStyle(it.e, inferredStyle, it.rawStyle)).join('\n\n') + (final.length ? '\n' : '')
    : serializeBibtex(final.map((it) => it.e));

  const target = inPlace ? bibAbs : outAbs;
  let backupPath = null;
  const syncedCards = [];
  if (target) {
    if (cwd) {
      assertNotControlPlaneTarget(target, path.resolve(cwd), inPlace ? '--bib' : '--out');
    }
    if (backup && fs.existsSync(target)) {
      const bakAbs = resolveInsideWorkspace(`${target}.bak`, cwd, '--backup');
      atomicWriteFile(bakAbs, fs.readFileSync(target, 'utf8'));
      backupPath = bakAbs;
    }
    atomicWriteFile(target, bibtex);
    if (inPlace && cardsAbs && !preserveKeys) {
      for (const it of final) {
        for (const c of it.cards) {
          if (!c.card || c.card.cite_key === it.e.key) continue;
          const oldKey = c.card.cite_key;
          c.card.cite_key = it.e.key;
          if (typeof c.card.raw_bibtex === 'string') {
            c.card.raw_bibtex = c.card.raw_bibtex.replace(/^(\s*@\s*[A-Za-z]+\s*[{(]\s*)[^\s,]*/, `$1${it.e.key}`);
          }
          atomicWriteJson(c.abs, c.card);
          syncedCards.push({ file: `cards/${c.file}`, from: oldKey ?? null, to: it.e.key });
        }
      }
    }
  }
  const result = {
    ok: errors.length === 0,
    entryCount: final.length,
    deduplicatedCount,
    upgradedFromArxivCount,
    protectedTokensCount,
    bareDoiNormalizedCount,
    dedupedDoiUrlCount,
    substantiveFixes,
    formattingNormalizations,
    preprintUpgradeSuggestions,
    duplicateKeyAliases,
    inferredStyle,
    keyMap: { ...keyMap },
    outputPath: target || null,
    backupPath,
    syncedCards,
    errors,
    warnings,
  };
  if (!target) result.bibtex = bibtex;
  return result;
}

// =============================================================================================
// Citation scanning (13+ commands, \cref/\Cref excluded) & Subcommand 3: citation-map
// =============================================================================================

const SINGLE_CITE_HEAD_RE =
  /\\(?:cite|citet|citep|citealp|citealt|citeauthor|citeyear|citeyearpar|citenum|nocite|parencite|textcite|autocite|footcite|supercite|smartcite|fullcite|footfullcite|Cite|Citet|Citep|Citealp|Citealt|Citeauthor|Parencite|Textcite|Autocite|Footcite|Supercite|Smartcite)\*?(?![A-Za-z])/g;

const MULTI_CITE_HEAD_RE =
  /\\(?:cites|parencites|textcites|autocites|supercites|smartcites|footcites|Cites|Parencites|Textcites|Autocites|Supercites|Smartcites|Footcites)\*?(?![A-Za-z])/g;

const PENDING_RE = /PENDING_CITE\w*|\[CITE_NEEDED[^\]]*\]/g;

function skipSpacesInline(s, idx) {
  let k = idx;
  while (k < s.length && /\s/.test(s[k])) k++;
  return k;
}

function skipOptionalBrackets(s, idx, maxCount = 2) {
  let k = idx;
  for (let c = 0; c < maxCount; c++) {
    const ws = skipSpacesInline(s, k);
    if (s[ws] !== '[') break;
    const end = readBalanced(s, ws, '[', ']');
    if (end < 0) break;
    k = end;
  }
  return k;
}

/**
 * Linear O(N) LaTeX citation scanner covering 13+ standard/natbib/biblatex single & multi-cite commands
 * while strictly excluding cross-reference commands (`\cref`, `\Cref`, `\ref`, `\eqref`, `\autoref`).
 * Expects `stripped` text (comments already removed).
 */
function scanTexCitationsLinear(stripped) {
  const occurrences = [];
  for (const m of stripped.matchAll(SINGLE_CITE_HEAD_RE)) {
    const cmd = m[0];
    let pos = skipOptionalBrackets(stripped, m.index + cmd.length, 2);
    pos = skipSpacesInline(stripped, pos);
    if (stripped[pos] !== '{') continue;
    const end = readBalanced(stripped, pos, '{', '}');
    if (end < 0) continue;
    const keys = stripped
      .slice(pos + 1, end - 1)
      .split(',')
      .map((x) => x.trim())
      .filter(Boolean);
    if (keys.length > 0) {
      occurrences.push({ index: m.index, end, command: cmd, keys });
    }
  }

  for (const m of stripped.matchAll(MULTI_CITE_HEAD_RE)) {
    const cmd = m[0];
    let pos = m.index + cmd.length;
    // Optional biblatex global prenote/postnote `(...)`
    for (let g = 0; g < 2; g++) {
      const ws = skipSpacesInline(stripped, pos);
      if (stripped[ws] !== '(') break;
      const pEnd = readBalanced(stripped, ws, '(', ')');
      if (pEnd < 0) break;
      pos = pEnd;
    }
    const keys = [];
    let lastEnd = pos;
    for (let grp = 0; grp < 32; grp++) {
      const nextPos = skipSpacesInline(stripped, skipOptionalBrackets(stripped, pos, 2));
      if (stripped[nextPos] !== '{') break;
      const bEnd = readBalanced(stripped, nextPos, '{', '}');
      if (bEnd < 0) break;
      for (const k of stripped.slice(nextPos + 1, bEnd - 1).split(',')) {
        const kt = k.trim();
        if (kt) keys.push(kt);
      }
      pos = bEnd;
      lastEnd = bEnd;
    }
    if (keys.length > 0) {
      occurrences.push({ index: m.index, end: lastEnd, command: cmd, keys });
    }
  }

  occurrences.sort((a, b) => a.index - b.index);
  return occurrences;
}

function scanMarkdownCitations(mdText, orderedEntryKeys) {
  const cleaned = mdText.replace(/```[\s\S]*?```/g, blank);
  const occurrences = [...scanTexCitationsLinear(cleaned)];

  // Pandoc [@key1; @key2]
  for (const m of cleaned.matchAll(/\[([^\]\n]{1,400})\]/g)) {
    if (cleaned[m.index + m[0].length] === '(') continue; // Markdown link [text](url)
    const inner = m[1];
    if (inner.includes('@')) {
      const keys = [];
      for (const km of inner.matchAll(/(?:^|[\s;(,])@([A-Za-z0-9_:.+\/-]*[A-Za-z0-9_+\/-])/g)) {
        keys.push(km[1]);
      }
      if (keys.length > 0) {
        occurrences.push({ index: m.index, end: m.index + m[0].length, command: '[@]', keys });
        continue;
      }
    }
    // Numeric brackets [1], [3, 5], [7-9] mapped to 1-based .bib order
    if (orderedEntryKeys.length > 0 && /^\s*\d+(?:\s*[,;\-\u2013]\s*\d+)*\s*$/.test(inner)) {
      const keys = [];
      for (const seg of inner.split(/[,;]/)) {
        const st = seg.trim();
        const rm = /^(\d+)\s*[-\u2013]\s*(\d+)$/.exec(st);
        if (rm) {
          const lo = Number(rm[1]);
          const hi = Number(rm[2]);
          if (lo >= 1 && hi >= lo && hi - lo <= 50) {
            for (let idx = lo; idx <= hi; idx++) {
              if (orderedEntryKeys[idx - 1]) keys.push(orderedEntryKeys[idx - 1]);
            }
          }
        } else if (/^\d+$/.test(st)) {
          const idx = Number(st);
          if (idx >= 1 && orderedEntryKeys[idx - 1]) keys.push(orderedEntryKeys[idx - 1]);
        }
      }
      if (keys.length > 0) {
        occurrences.push({ index: m.index, end: m.index + m[0].length, command: '[n]', keys });
      }
    }
  }
  occurrences.sort((a, b) => a.index - b.index);
  return occurrences;
}

function collectTexFiles(texSpec, cwd, label) {
  const files = [];
  const specs = Array.isArray(texSpec)
    ? texSpec
    : String(texSpec || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
  for (const sp of specs) {
    const abs = resolveInsideWorkspace(sp, cwd, label, { mustExist: true });
    if (fs.statSync(abs).isDirectory()) files.push(...walkFiles(abs, { exts: /\.tex$/i }));
    else files.push(abs);
  }
  return [...new Set(files)];
}

/**
 * Recursively collects manuscript files (`.tex` with `\input/\include/\subfile` expansion, or `.md`),
 * enforcing `resolveInsideWorkspace` against path traversal / NTFS ADS and `visitedRealPaths` + depth <= 16 against cycles.
 */
function collectManuscriptFiles(texSpec, cwd, label, warnings = []) {
  if (!texSpec || (Array.isArray(texSpec) && texSpec.length === 0)) return [];
  const specs = Array.isArray(texSpec)
    ? texSpec.map((s) => String(s).trim()).filter(Boolean)
    : String(texSpec || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
  if (specs.length === 0) return [];

  const visitedRealPaths = new Set();
  const ordered = [];
  const MAX_INCLUDE_DEPTH = 16;
  const normVisitKey = (p) => {
    const r = resolveDeepestRealPath(p);
    return process.platform === 'win32' ? r.toLowerCase() : r;
  };

  const visitFile = (absFile, rootTexDir, boundaryRoot, depth) => {
    const realKey = normVisitKey(absFile);
    if (visitedRealPaths.has(realKey)) {
      if (depth > 0) warnings.push(`include cycle skipped: ${relPosix(cwd || boundaryRoot, absFile)}`);
      return;
    }
    if (depth > MAX_INCLUDE_DEPTH) {
      warnings.push(`max \\input depth (${MAX_INCLUDE_DEPTH}) exceeded at ${relPosix(cwd || boundaryRoot, absFile)}`);
      return;
    }
    visitedRealPaths.add(realKey);
    ordered.push(absFile);
    if (!/\.tex$/i.test(absFile)) return;

    const stripped = stripTexComments(readText(absFile));
    for (const m of stripped.matchAll(/\\(?:input|include|subfile)(?![A-Za-z])/g)) {
      const ws = skipSpacesInline(stripped, m.index + m[0].length);
      if (stripped[ws] !== '{') continue;
      const end = readBalanced(stripped, ws, '{', '}');
      if (end < 0) continue;
      const incRaw = stripped.slice(ws + 1, end - 1).trim();
      if (!incRaw) continue;
      if (incRaw.includes('\0') || hasWindowsAdsStream(incRaw)) {
        throw usageError(`\\input: NTFS alternate data stream or NUL byte rejected ("${incRaw}")`);
      }

      const candidateBases = [rootTexDir, path.dirname(absFile)];
      let resolvedTarget = null;
      for (const base of candidateBases) {
        if (!base) continue;
        const cands = /\.[A-Za-z0-9]+$/.test(incRaw) ? [incRaw] : [`${incRaw}.tex`, incRaw];
        for (const cRel of cands) {
          const candAbs = resolveInsideWorkspace(path.resolve(base, cRel), boundaryRoot, '\\input');
          if (candAbs && fs.existsSync(candAbs) && fs.statSync(candAbs).isFile()) {
            resolvedTarget = candAbs;
            break;
          }
        }
        if (resolvedTarget) break;
      }
      if (resolvedTarget) {
        visitFile(resolvedTarget, rootTexDir, boundaryRoot, depth + 1);
      } else {
        resolveInsideWorkspace(path.resolve(path.dirname(absFile), incRaw), boundaryRoot, '\\input');
        warnings.push(`included file not found: "${incRaw}" (from ${relPosix(cwd || boundaryRoot, absFile)})`);
      }
    }
  };

  for (const sp of specs) {
    const abs = resolveInsideWorkspace(sp, cwd, label, { mustExist: true });
    const st = fs.statSync(abs);
    if (st.isDirectory()) {
      const boundaryRoot = cwd ? path.resolve(cwd) : isInside(process.cwd(), abs) ? process.cwd() : abs;
      const allFiles = walkFiles(abs, { exts: /\.(?:tex|md|markdown)$/i });
      const mains = allFiles.filter((f) => /\.tex$/i.test(f) && /\\documentclass|\\begin\{document\}/.test(stripTexComments(readText(f))));
      for (const mf of mains) visitFile(mf, path.dirname(mf), boundaryRoot, 0);
      for (const f of allFiles) {
        if (!visitedRealPaths.has(normVisitKey(f))) visitFile(f, path.dirname(f), boundaryRoot, 0);
      }
    } else {
      const rootTexDir = path.dirname(abs);
      const boundaryRoot = cwd ? path.resolve(cwd) : isInside(process.cwd(), abs) ? process.cwd() : rootTexDir;
      visitFile(abs, rootTexDir, boundaryRoot, 0);
    }
  }
  return ordered;
}

export function extractCitations(texText) {
  const stripped = stripTexComments(texText);
  const lineOf = buildLineIndex(stripped);
  const cites = [];
  for (const occ of scanTexCitationsLinear(stripped)) {
    const ln = lineOf(occ.index);
    for (const key of occ.keys) {
      cites.push({ key, line: ln, command: occ.command });
    }
  }
  const placeholders = [];
  for (const m of stripped.matchAll(PENDING_RE)) placeholders.push({ token: m[0], line: lineOf(m.index) });
  return { cites, placeholders };
}

const SENTENCE_ABBREV_SET = new Set([
  'et al', 'al', 'e.g', 'i.e', 'fig', 'figs', 'tab', 'tabs', 'sec', 'secs', 'eq', 'eqs',
  'vs', 'cf', 'dr', 'prof', 'mr', 'mrs', 'ms', 'no', 'vol', 'pp', 'ch', 'app', 'inc', 'ltd',
  'jr', 'sr', 'st', 'approx', 'resp', 'wrt',
]);

function splitIntoSentencesWithOffsets(text) {
  const sentences = [];
  const n = text.length;
  let paraStart = 0;

  const processParagraph = (pStart, pEnd) => {
    let sStart = pStart;
    while (sStart < pEnd && /\s/.test(text[sStart])) sStart++;
    if (sStart >= pEnd) return;
    let braceDepth = 0;
    let inMath = false;

    for (let i = sStart; i < pEnd; i++) {
      const ch = text[i];
      if (ch === '\\') {
        i++;
        continue;
      }
      if (ch === '$' && !inMath) {
        inMath = true;
        continue;
      }
      if (ch === '$' && inMath) {
        inMath = false;
        continue;
      }
      if (inMath) continue;
      if (ch === '{') {
        braceDepth++;
        continue;
      }
      if (ch === '}' && braceDepth > 0) {
        braceDepth--;
        continue;
      }
      if (braceDepth > 0) continue;

      if (ch === '.' || ch === '!' || ch === '?' || ch === '。' || ch === '！' || ch === '？') {
        // Decimal check (`3.14`)
        if (ch === '.' && i > sStart && /\d/.test(text[i - 1]) && i + 1 < pEnd && /\d/.test(text[i + 1])) continue;
        // Ellipsis check (`...`)
        if (ch === '.' && (text[i + 1] === '.' || text[i - 1] === '.')) continue;
        // Abbreviation check before `.`
        if (ch === '.') {
          const tailSlice = text.slice(Math.max(sStart, i - 16), i).toLowerCase();
          const wordM = /([a-z]+(?:\s+[a-z]+|\.[a-z]+)?)$/.exec(tailSlice);
          if (wordM) {
            const w = wordM[1];
            const lastTok = w.includes(' ') ? w.split(/\s+/).pop() : w;
            if (SENTENCE_ABBREV_SET.has(w) || SENTENCE_ABBREV_SET.has(lastTok)) continue;
            if (/^[a-z]$/.test(lastTok) && /[A-Z]/.test(text[i - 1])) continue; // single initial like `J.`
          }
        }
        let endIdx = i + 1;
        while (endIdx < pEnd && /['")\]]/.test(text[endIdx])) endIdx++;
        const cjkPunct = ch === '。' || ch === '！' || ch === '？';
        if (!cjkPunct && endIdx < pEnd && !/\s/.test(text[endIdx])) continue;

        const slice = text.slice(sStart, endIdx).replace(/\s+/g, ' ').trim();
        if (slice) sentences.push({ start: sStart, end: endIdx, text: slice });
        sStart = endIdx;
        while (sStart < pEnd && /\s/.test(text[sStart])) sStart++;
        i = sStart - 1;
      }
    }
    if (sStart < pEnd) {
      const rem = text.slice(sStart, pEnd).replace(/\s+/g, ' ').trim();
      if (rem) sentences.push({ start: sStart, end: pEnd, text: rem });
    }
  };

  const blankLineRe = /\n[ \t]*\n+/g;
  let m;
  while ((m = blankLineRe.exec(text)) !== null) {
    processParagraph(paraStart, m.index);
    paraStart = m.index + m[0].length;
  }
  processParagraph(paraStart, n);
  return sentences;
}

function findSentenceIndex(sentences, offset) {
  let lo = 0;
  let hi = sentences.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const s = sentences[mid];
    if (offset < s.start) hi = mid - 1;
    else if (offset > s.end) lo = mid + 1;
    else return mid;
  }
  return Math.max(0, Math.min(sentences.length - 1, lo));
}

function detectHasQuote(sentence, surroundingContext = '') {
  if (/"[^"\n]{8,}"/.test(sentence)) return true;
  if (/\u201c[^\u201d\n]{4,}\u201d/.test(sentence)) return true;
  const lq = sentence.indexOf('``');
  if (lq >= 0) {
    const rq = sentence.indexOf("''", lq + 2);
    if (rq - (lq + 2) >= 8) return true;
  }
  const eqIdx = sentence.indexOf('\\enquote{');
  if (eqIdx >= 0) {
    const end = readBalanced(sentence, eqIdx + 8, '{', '}');
    if (end > eqIdx + 12) return true;
  }
  if (/\\begin\{(?:quote|quotation|displayquote)\}/.test(surroundingContext)) return true;
  return false;
}

const HAS_NUMBER_PERCENT_RE = /(?<!\d)\d+(?:\.\d+)?(?!\d)[ \t]{0,6}(?:\\?%|percent\b)/i;
const HAS_NUMBER_DECIMAL_RE = /(?<![A-Za-z0-9_.\\])\d+\.\d+(?![0-9.])/;
const HAS_NUMBER_MULT_RE = /(?<!\d)\d+(?:\.\d+)?(?!\d)[ \t]{0,4}(?:x\b|\\times\b)/i;
const HAS_NUMBER_UNIT_AFTER_RE =
  /(?<!\d)\d+(?:\.\d+)?(?!\d)[ \t~]{0,6}(?:pp|percentage\s+points|dB|ms|Hz|kHz|MHz|GHz|GB|MB|KB|TB|FPS|FLOPs|GFLOPs|TFLOPs|BLEU|ROUGE(?:-[12L])?|F1|mAP|AUC|AUROC|RMSE|MAE|MSE|PSNR|SSIM|WER|CER|PPL|perplexity)\b/i;
const HAS_NUMBER_METRIC_BEFORE_RE =
  /\b(?:BLEU|ROUGE(?:-[12L])?|F1|mAP|AUC|AUROC|accuracy|precision|recall|perplexity)[ \t]{1,6}(?:(?:of|at|is|reaches|achieves)[ \t]{1,6})?(?<!\d)\d+(?:\.\d+)?(?!\d)/i;

function detectHasNumber(sentence) {
  let cleaned = String(sentence || '');
  // Blank out citation commands
  for (const occ of scanTexCitationsLinear(cleaned)) {
    cleaned = cleaned.slice(0, occ.index) + ' '.repeat(occ.end - occ.index) + cleaned.slice(occ.end);
  }
  cleaned = cleaned
    .replace(/\[[^\]]{1,120}\]/g, ' ')
    .replace(/(?:Fig(?:ure)?s?|Tab(?:le)?s?|Sec(?:tion)?s?|Eq(?:uation)?s?|Alg(?:orithm)?s?|App(?:endix)?|Theorems?|Lemmas?|Corollar(?:y|ies)|Propositions?|Steps?|Lines?|Chapters?|Parts?)\.?(?:[ \t]{0,6}~[ \t]{0,6}|[ \t]{0,6})\(?[A-Z]?\d+(?:\.\d+)*\)?/gi, ' ')
    .replace(/\\(?:ref|eqref|autoref|cref|Cref|pageref|label)\s*\{[^}]*\}/g, ' ')
    .replace(/\b(?:19|20)\d{2}\b/g, ' ')
    .replace(/\b(?:[123]D|L[12]|ResNet-?\d+|VGG-?\d+|GPT-?\d+(?:\.\d+)?|Llama-?\d+|v\d+(?:\.\d+)+)\b/gi, ' ');

  return (
    HAS_NUMBER_PERCENT_RE.test(cleaned) ||
    HAS_NUMBER_DECIMAL_RE.test(cleaned) ||
    HAS_NUMBER_MULT_RE.test(cleaned) ||
    HAS_NUMBER_UNIT_AFTER_RE.test(cleaned) ||
    HAS_NUMBER_METRIC_BEFORE_RE.test(cleaned)
  );
}

const EXPLICIT_PREPRINT_INTENT_RE = /\b(?:arxiv|preprint|biorxiv|medrxiv|chemrxiv|techrxiv|ssrn|working\s+paper)\b/i;

function computeIdentifierCoverage(entries) {
  const cov = { doi: 0, url: 0, eprint: 0, isbn: 0, none: 0, total: entries.length };
  for (const e of entries) {
    const rawDoi = getEntryField(e, 'doi');
    const bareDoi = stripBareDoi(rawDoi);
    if (bareDoi || rawDoi) cov.doi++;
    else if (getEntryField(e, 'url')) cov.url++;
    else if (getEntryField(e, 'eprint')) cov.eprint++;
    else if (getEntryField(e, 'isbn')) cov.isbn++;
    else cov.none++;
  }
  return cov;
}

function buildBalancedShards(entryRecords, byKey, batchSize = 15) {
  const bs = Math.max(1, Number.isFinite(Number(batchSize)) ? Math.floor(Number(batchSize)) : 15);
  if (entryRecords.length === 0) return [];
  const kCount = Math.max(1, Math.ceil(entryRecords.length / bs));
  const maxPerShard = Math.ceil(entryRecords.length / kCount) + 1;

  const buckets = Array.from({ length: kCount }, (_, idx) => ({
    shardIndex: idx + 1,
    shardId: `lit-researcher-${idx + 1}`,
    items: [],
    estimatedWeight: 0,
  }));

  const weighted = entryRecords.map((rec) => {
    const info = Object.hasOwn(byKey, rec.key) ? byKey[rec.key] : null;
    const citedCount = info ? info.citedCount : 0;
    const mustEscalate = Boolean(info && info.mustEscalateFullText);
    let w = citedCount === 0 ? 1 : mustEscalate ? 6 + 2 * citedCount : 3 + citedCount;
    if (rec.preprint.isPreprint) w += 2;
    return { rec, weight: w, mustEscalate, uncited: citedCount === 0 };
  });

  // Sort heaviest first for balanced LPT bin assignment, then restore natural index order inside each shard
  const sorted = [...weighted].sort((a, b) => b.weight - a.weight || a.rec.index - b.rec.index);
  for (const wItem of sorted) {
    let best = buckets[0];
    for (const b of buckets) {
      if (best.items.length >= maxPerShard && b.items.length < maxPerShard) {
        best = b;
        continue;
      }
      if (b.items.length < maxPerShard && b.estimatedWeight < best.estimatedWeight) {
        best = b;
      }
    }
    best.items.push(wItem);
    best.estimatedWeight += wItem.weight;
  }

  return buckets
    .filter((b) => b.items.length > 0)
    .map((b, idx) => {
      b.items.sort((x, y) => x.rec.index - y.rec.index);
      return {
        shardIndex: idx + 1,
        shardId: `lit-researcher-${idx + 1}`,
        keys: b.items.map((x) => x.rec.key),
        preprintKeys: b.items.filter((x) => x.rec.preprint.isPreprint).map((x) => x.rec.key),
        mustReadFullTextKeys: b.items.filter((x) => x.mustEscalate).map((x) => x.rec.key),
        uncitedKeys: b.items.filter((x) => x.uncited).map((x) => x.rec.key),
        estimatedWeight: b.estimatedWeight,
      };
    });
}

function renderEntryIndexMarkdown(data) {
  const lines = [
    '# 00 · Bibliography Entry Index & Dominant Style Baseline',
    '',
    `- **Source \`.bib\`**: \`${data.bibPath}\``,
    `- **Total entries (\`N\`)**: ${data.entryCount}`,
    `- **Identifier coverage**: DOI=${data.identifierCoverage.doi}, URL=${data.identifierCoverage.url}, eprint=${data.identifierCoverage.eprint}, ISBN=${data.identifierCoverage.isbn}, none=${data.identifierCoverage.none}`,
    `- **Preprint candidates**: ${data.preprintKeys.length}`,
    `- **Published entries missing DOI**: ${data.missingDoiPublishedKeys.length}`,
    `- **Duplicate DOI-URL entries**: ${data.duplicateDoiUrlKeys.length}`,
    '',
    '## Inferred Style Baseline (`dominanceThreshold = ' + data.inferredStyle.dominanceThreshold + '`)',
    '',
    `- \`indent\`: \`${JSON.stringify(data.inferredStyle.indent)}\``,
    `- \`equalsSpacing\`: \`${data.inferredStyle.equalsSpacing}\``,
    `- \`valueDelimiter\`: \`${data.inferredStyle.valueDelimiter}\``,
    `- \`trailingComma\`: \`${data.inferredStyle.trailingComma}\``,
    `- \`authorNameStyle\`: \`${data.inferredStyle.authorNameStyle}\``,
    `- \`authorGivenNameStyle\`: \`${data.inferredStyle.authorGivenNameStyle}\``,
    `- \`journalNameStyle\`: \`${data.inferredStyle.journalNameStyle}\``,
    '',
    '## Entry Table',
    '',
    '| # | Key | Type | Year | Preferred ID | Preprint | Cited | Card File |',
    '| :-: | :--- | :--- | :-: | :--- | :--- | :-: | :--- |',
  ];
  for (const e of data.entries) {
    const preLabel = e.preprint.isPreprint ? `${e.preprint.provider || 'preprint'} (${e.preprint.signals.join(',')})` : 'no';
    lines.push(`| ${e.index} | \`${e.key}\` | \`@${e.type}\` | ${e.year} | \`${e.preferredIdentifier}\` | ${preLabel} | ${e.citedCount} | \`${e.cardFile}\` |`);
  }
  lines.push('');
  return lines.join('\n');
}

function renderCitationMapMarkdown(data) {
  const lines = [
    '# 00 · Citation Context Map (`±' + data.contextSentences + '` Sentences)',
    '',
    `- **Source \`.bib\`**: \`${data.bibPath}\``,
    `- **Manuscript present**: \`${data.manuscriptPresent}\` (${data.scannedFiles.length} file(s))`,
    `- **Cited keys (\`k\`)**: ${data.citedKeyCount} / ${data.entryCount}`,
    `- **Total citation occurrences (\`m\`)**: ${data.totalCiteOccurrences}`,
    `- **Uncited keys (\`📎\`)**: ${data.uncitedKeys.length ? data.uncitedKeys.map((k) => `\`${k}\``).join(', ') : '(none)'}`,
    `- **Dangling keys**: ${data.danglingKeys.length ? data.danglingKeys.map((d) => `\`${d.key}\` (${d.file}:${d.line})`).join(', ') : '(none)'}`,
    '',
  ];
  for (const e of data.entries) {
    const info = Object.hasOwn(data.byKey, e.key) ? data.byKey[e.key] : null;
    lines.push(`## \`${e.key}\` — ${e.title || '(untitled)'}`);
    if (!info || info.citedCount === 0) {
      lines.push('- Status: `📎 UNCITED` (0 occurrences in manuscript)');
      lines.push('');
      continue;
    }
    lines.push(`- Cited: **${info.citedCount}** time(s) | \`mustEscalateFullText=${info.mustEscalateFullText}\` | \`explicitPreprintIntent=${info.explicitPreprintIntent}\``);
    for (const occ of info.occurrences) {
      const flags = [
        occ.hasQuote ? 'hasQuote' : null,
        occ.hasNumber ? 'hasNumber' : null,
        occ.multiKey ? `multiKey(${occ.coCitedKeys.join(',')})` : null,
        occ.explicitPreprintIntent ? 'preprintIntent' : null,
      ].filter(Boolean);
      lines.push(`  - **[#${occ.occurrenceIndex}] \`${occ.file}:${occ.line}\` (\`${occ.command}\`)** ${flags.length ? `[${flags.join(' | ')}]` : '[qualitative]'}`);
      lines.push(`    - Context: ${occ.context}`);
    }
    lines.push('');
  }
  return lines.join('\n');
}

export function citationMap({
  bibPath,
  texPaths,
  manuscriptPath,
  outDir,
  contextSentences = 2,
  dominanceThreshold = 0.6,
  batchSize = 15,
  cwd,
} = {}) {
  const bibAbs = resolveInsideWorkspace(bibPath, cwd, '--bib', { mustExist: true });
  if (!bibAbs) throw usageError('citation-map: --bib is required');
  const outDirAbs = resolveInsideWorkspace(outDir, cwd, '--out-dir');
  const ctxWindow = Number.isFinite(Number(contextSentences)) && Number(contextSentences) >= 0 ? Math.min(10, Math.floor(Number(contextSentences))) : 2;
  const thr = Number.isFinite(Number(dominanceThreshold)) && Number(dominanceThreshold) > 0 && Number(dominanceThreshold) <= 1 ? Number(dominanceThreshold) : 0.6;

  const errors = [];
  const warnings = [];
  const rawBib = readText(bibAbs);
  const parsed = parseBibtex(rawBib);
  for (const er of parsed.errors) errors.push(`${path.basename(bibAbs)}:${er.line}: ${er.message}`);

  const inferredStyle = inferBibStyle(parsed.entries, rawBib, { dominanceThreshold: thr });
  const orderedEntryKeys = parsed.entries.map((e) => e.key);
  const knownKeySet = new Set(orderedEntryKeys);

  const byKey = Object.create(null);
  for (const e of parsed.entries) {
    if (!e.key || FORBIDDEN_OBJECT_KEYS.has(e.key)) continue;
    byKey[e.key] = {
      citedCount: 0,
      mustEscalateFullText: false,
      explicitPreprintIntent: false,
      occurrences: [],
    };
  }

  const msSpec = texPaths !== undefined && texPaths !== null && texPaths !== '' ? texPaths : manuscriptPath;
  const scannedAbsFiles = collectManuscriptFiles(msSpec, cwd, '--tex', warnings);
  const manuscriptPresent = scannedAbsFiles.length > 0;
  const scannedFiles = scannedAbsFiles.map((f) => relPosix(cwd, f));

  const danglingKeys = [];
  let nociteAll = false;
  let totalCiteOccurrences = 0;

  for (const absF of scannedAbsFiles) {
    const relF = relPosix(cwd, absF);
    const raw = readText(absF).replace(/\r\n?/g, '\n');
    const isTex = /\.tex$/i.test(absF);
    const stripped = isTex ? stripTexComments(raw) : raw;
    const lineOf = buildLineIndex(stripped);
    const sentences = splitIntoSentencesWithOffsets(stripped);
    const rawOccs = isTex ? scanTexCitationsLinear(stripped) : scanMarkdownCitations(stripped, orderedEntryKeys);

    for (const occ of rawOccs) {
      if (occ.keys.includes('*')) {
        nociteAll = true;
      }
      const realKeys = [...new Set(occ.keys.filter((k) => k && k !== '*'))];
      if (realKeys.length === 0) continue;

      const ln = lineOf(occ.index);
      const sIdx = sentences.length > 0 ? findSentenceIndex(sentences, occ.index) : 0;
      const sentence = sentences[sIdx] ? sentences[sIdx].text : (stripped.split('\n')[ln - 1] || '').trim();
      const lo = Math.max(0, sIdx - ctxWindow);
      const hi = Math.min(sentences.length, sIdx + ctxWindow + 1);
      const context = sentences.length > 0 ? sentences.slice(lo, hi).map((s) => s.text).join(' ') : sentence;
      const prevSentence = sIdx > 0 ? sentences[sIdx - 1].text : '';
      const prevHasOwnCite = prevSentence ? scanTexCitationsLinear(prevSentence).length > 0 : false;

      const isNocite = /^\\nocite/i.test(occ.command);
      const hasQuote = isNocite ? false : detectHasQuote(sentence, context);
      const hasNumber = isNocite ? false : detectHasNumber(sentence);
      const multiKey = realKeys.length >= 2;
      const explicitPreprintIntent =
        EXPLICIT_PREPRINT_INTENT_RE.test(sentence) ||
        (!prevHasOwnCite && EXPLICIT_PREPRINT_INTENT_RE.test(prevSentence));

      for (const k of realKeys) {
        if (!knownKeySet.has(k)) {
          danglingKeys.push({ key: k, file: relF, line: ln, command: occ.command });
          continue;
        }
        if (FORBIDDEN_OBJECT_KEYS.has(k) || !Object.hasOwn(byKey, k)) continue;
        totalCiteOccurrences++;
        const bucket = byKey[k];
        bucket.citedCount++;
        if (hasQuote || hasNumber) bucket.mustEscalateFullText = true;
        if (explicitPreprintIntent) bucket.explicitPreprintIntent = true;
        bucket.occurrences.push({
          occurrenceIndex: bucket.occurrences.length + 1,
          file: relF,
          line: ln,
          command: occ.command,
          sentence,
          context,
          hasQuote,
          hasNumber,
          multiKey,
          coCitedKeys: realKeys,
          explicitPreprintIntent,
        });
      }
    }
  }

  const identifierCoverage = computeIdentifierCoverage(parsed.entries);
  const preprintKeys = [];
  const missingDoiPublishedKeys = [];
  const duplicateDoiUrlKeys = [];
  const entriesOut = parsed.entries.map((e, idx) => {
    const rawDoi = getEntryField(e, 'doi');
    const bareDoi = stripBareDoi(rawDoi);
    const rawUrl = getEntryField(e, 'url');
    const rawEprint = getEntryField(e, 'eprint');
    const rawIsbn = getEntryField(e, 'isbn');
    const preferredIdentifier = bareDoi || rawDoi ? 'doi' : rawUrl ? 'url' : rawEprint ? 'eprint' : rawIsbn ? 'isbn' : 'none';
    const preprint = detectPreprintSignals(e);
    if (preprint.isPreprint) preprintKeys.push(e.key);
    const hasDuplicateDoiUrl = isDuplicateDoiResolverUrl(rawUrl, rawDoi);
    if (hasDuplicateDoiUrl) duplicateDoiUrlKeys.push(e.key);
    const needsDoiLookup = !preprint.isPreprint && FORMAL_TYPES.has(e.type) && (!bareDoi || isPreprintDoi(bareDoi));
    if (needsDoiLookup) missingDoiPublishedKeys.push(e.key);
    const citedCount = !FORBIDDEN_OBJECT_KEYS.has(e.key) && Object.hasOwn(byKey, e.key) ? byKey[e.key].citedCount : 0;

    let safeCard = 'invalid.json';
    try {
      safeCard = cardFilenameForKey(e.key || `entry_${idx + 1}`);
    } catch {
      safeCard = `entry_${idx + 1}.json`;
    }

    return {
      index: idx + 1,
      key: e.key,
      cardFile: safeCard,
      type: e.type,
      line: e.line,
      title: getEntryField(e, 'title'),
      firstAuthor: firstAuthorLastName(getEntryField(e, 'author') || getEntryField(e, 'editor')),
      year: extractYear(e),
      venue: getEntryField(e, 'journal') || getEntryField(e, 'booktitle') || getEntryField(e, 'howpublished'),
      doi: bareDoi || rawDoi,
      preferredIdentifier,
      preprint,
      hasDuplicateDoiUrl,
      needsDoiLookup,
      citedCount,
    };
  });

  const citedKeyCount = entriesOut.filter((e) => e.citedCount > 0).length;
  const uncitedKeys = !manuscriptPresent || nociteAll ? [] : entriesOut.filter((e) => e.citedCount === 0).map((e) => e.key);
  const shards = buildBalancedShards(entriesOut, byKey, batchSize);
  const relBib = relPosix(cwd, bibAbs);

  const writtenFiles = [];
  if (outDirAbs) {
    fs.mkdirSync(outDirAbs, { recursive: true });
    const entryIndexPayload = {
      bibPath: relBib,
      entryCount: entriesOut.length,
      identifierCoverage,
      preprintKeys,
      missingDoiPublishedKeys,
      duplicateDoiUrlKeys,
      inferredStyle,
      entries: entriesOut,
      shards,
    };
    const citationMapPayload = {
      bibPath: relBib,
      manuscriptPresent,
      scannedFiles,
      contextSentences: ctxWindow,
      entryCount: entriesOut.length,
      citedKeyCount,
      uncitedKeys,
      danglingKeys,
      totalCiteOccurrences,
      byKey,
      shards,
    };
    if (cwd) {
      assertSafeOutputTarget(outDirAbs, outDirAbs, path.resolve(cwd), '--out-dir');
    }
    atomicWriteJson(path.join(outDirAbs, 'entry-index.json'), entryIndexPayload);
    atomicWriteFile(path.join(outDirAbs, '00_entry_index.md'), renderEntryIndexMarkdown(entryIndexPayload));
    atomicWriteJson(path.join(outDirAbs, 'citation-map.json'), citationMapPayload);
    atomicWriteFile(
      path.join(outDirAbs, '00_citation_map.md'),
      renderCitationMapMarkdown({ ...citationMapPayload, entries: entriesOut })
    );
    writtenFiles.push('entry-index.json', '00_entry_index.md', 'citation-map.json', '00_citation_map.md');
  }

  return {
    ok: errors.length === 0,
    bibPath: relBib,
    manuscriptPresent,
    scannedFiles,
    entryCount: entriesOut.length,
    citedKeyCount,
    uncitedKeys,
    danglingKeys,
    totalCiteOccurrences,
    identifierCoverage,
    preprintKeys,
    missingDoiPublishedKeys,
    duplicateDoiUrlKeys,
    entries: entriesOut,
    inferredStyle,
    byKey,
    shards,
    writtenFiles,
    errors,
    warnings,
  };
}

// =============================================================================================
// Subcommand 4: lit-lookup & pure offline scholarly helpers
// =============================================================================================

/**
 * Losslessly reconstructs plain-text abstract from OpenAlex `abstract_inverted_index`,
 * preserving attached punctuation and multi-position repeated tokens.
 */
export function reconstructOpenAlexAbstract(invertedIndex) {
  if (!isPlainObject(invertedIndex)) return '';
  let maxPos = -1;
  for (const [word, positions] of Object.entries(invertedIndex)) {
    if (FORBIDDEN_OBJECT_KEYS.has(word) || typeof word !== 'string' || !Array.isArray(positions)) continue;
    for (const p of positions) {
      if (Number.isInteger(p) && p >= 0 && p <= 100000 && p > maxPos) maxPos = p;
    }
  }
  if (maxPos < 0) return '';
  const tokens = new Array(maxPos + 1).fill('');
  for (const [word, positions] of Object.entries(invertedIndex)) {
    if (FORBIDDEN_OBJECT_KEYS.has(word) || typeof word !== 'string' || !Array.isArray(positions)) continue;
    for (const p of positions) {
      if (Number.isInteger(p) && p >= 0 && p <= maxPos) tokens[p] = word;
    }
  }
  return tokens.filter((w) => w !== '').join(' ');
}

function isBlockedPrivateOrLoopbackHost(rawHost) {
  if (typeof rawHost !== 'string') return true;
  if (rawHost.includes('%')) return true; // Reject IPv6 zone indices (% / %25)
  const h = rawHost
    .trim()
    .toLowerCase()
    .replace(/^\[|\]$/g, '')
    .replace(/\.$/, '');
  if (!h || h.includes('%')) return true;
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal')) return true;
  if (/^\d+$/.test(h) || /^0x[0-9a-f]+$/i.test(h)) return true;

  const checkIpv4 = (ip) => {
    const parts = ip.split('.');
    if (parts.length !== 4) return true;
    const nums = [];
    for (const p of parts) {
      if (!/^\d{1,3}$/.test(p) || (p.length > 1 && p.startsWith('0'))) return true;
      const v = Number(p);
      if (v < 0 || v > 255) return true;
      nums.push(v);
    }
    const [a, b, c] = nums;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 192 && b === 0 && (c === 0 || c === 2)) return true;
    if (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) return true;
    if (a === 203 && b === 0 && c === 113) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  };

  const ipVer = isIP(h);
  if (ipVer === 4 || /^\d{1,3}(?:\.\d{1,3}){3}$/.test(h)) return checkIpv4(h);
  if (ipVer === 6 || h.includes(':')) {
    if (ipVer !== 6) return true;
    // Strict Global Unicast 2000::/3 allowlist (blocks ::, ::1, ::/96, ::ffff:0:0/96, 64:ff9b::/96 NAT64, 100::/64, fc00::/7, fe80::/10, ff00::/8)
    if (!/^[23][0-9a-f]{3}:/i.test(h)) return true;
    if (/^2001:0*db8(?::|$)/i.test(h)) return true; // RFC 3849 documentation
    if (/^2001:0*:/i.test(h)) return true; // RFC 4380 Teredo 2001::/32
    if (/^2002:/i.test(h)) return true; // RFC 3056 6to4 2002::/16
    if (/^2001:0*(?:2|1[0-9a-f]|2[0-9a-f])(?::|$)/i.test(h)) return true; // Benchmarking / ORCHID
    return false;
  }
  return false;
}

const SENSITIVE_QUERY_PARAM_RE = /^(?:api[_-]?key|openalex[_-]?api[_-]?key|access[_-]?token|auth[_-]?token|authorization|secret)$/i;

/**
 * Validates that `rawUrl` uses `https:`/`http:` on a public non-SSRF host,
 * strips embedded credentials and sensitive API-key query parameters (`api_key`, etc.).
 */
export function sanitizeExternalUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return null;
  const trimmed = rawUrl.trim();
  if (/^https?:\/\/\[[^\]]*%/i.test(trimmed)) return null;
  let u;
  try {
    u = new URL(trimmed);
  } catch {
    return null;
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
  if (u.username || u.password) return null;
  if (isBlockedPrivateOrLoopbackHost(u.hostname)) return null;
  const toDelete = [];
  for (const k of u.searchParams.keys()) {
    if (SENSITIVE_QUERY_PARAM_RE.test(k)) toDelete.push(k);
  }
  for (const k of toDelete) u.searchParams.delete(k);
  return u.toString();
}

function normalizeWordsForMatch(str) {
  const cleaned = deaccent(String(str || ''))
    .replace(/\\([&%_])/g, ' ')
    .replace(/\\[A-Za-z]+\*?/g, ' ')
    .replace(/[{}]/g, '')
    .replace(/[\u2013\u2014-]+/g, ' ')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ');
  return cleaned.split(/\s+/).filter(Boolean);
}

function extractCandidateFirstAuthorSurname(obj) {
  if (!obj || typeof obj !== 'object') return '';
  if (Array.isArray(obj.authors) && obj.authors.length > 0) {
    const first = obj.authors[0];
    if (typeof first === 'string') return firstAuthorLastName(first);
    if (isPlainObject(first)) {
      if (first.family) return firstAuthorLastName(`${first.family}, ${first.given || ''}`);
      if (first.display_name || first.name) return firstAuthorLastName(first.display_name || first.name);
    }
  }
  if (typeof obj.author === 'string' && obj.author.trim()) {
    const normalizedSep = obj.author.replace(/(?<!\s)\s*;\s*/g, ' and ');
    return firstAuthorLastName(normalizedSep);
  }
  return '';
}

function parseFourDigitYear(val) {
  const m = /(\d{4})/.exec(String(val ?? ''));
  return m ? Number(m[1]) : null;
}

/**
 * 4-factor bibliographic match scorer ignoring the 5 surface formatting patterns
 * (`title_case_style`, `page_dash_style`, `brace_protection`, `author_separator`, `trailing_punctuation`).
 */
export function scoreBibliographicMatch(query = {}, candidate = {}) {
  const reasons = [];
  const qWords = normalizeWordsForMatch(query?.title || '');
  const cWords = normalizeWordsForMatch(candidate?.title || '');

  let titleScore = 0;
  if (qWords.length > 0 && cWords.length > 0) {
    if (qWords.join(' ') === cWords.join(' ')) {
      titleScore = 1.0;
    } else {
      const qFreq = new Map();
      for (const w of qWords) qFreq.set(w, (qFreq.get(w) || 0) + 1);
      let inter = 0;
      for (const w of cWords) {
        const rem = qFreq.get(w) || 0;
        if (rem > 0) {
          inter++;
          qFreq.set(w, rem - 1);
        }
      }
      titleScore = (2 * inter) / (qWords.length + cWords.length);
    }
  }
  titleScore = Number(titleScore.toFixed(4));
  if (titleScore < 0.9) reasons.push(`title_score_low:${titleScore}`);

  const qAuthor = extractCandidateFirstAuthorSurname(query);
  const cAuthor = extractCandidateFirstAuthorSurname(candidate);
  let authorMatch = true;
  if (qAuthor) {
    authorMatch = Boolean(cAuthor && qAuthor === cAuthor);
    if (!authorMatch) reasons.push(`first_author_mismatch:${qAuthor}!=${cAuthor || 'none'}`);
  } else {
    reasons.push('query_author_omitted');
  }

  const qYear = parseFourDigitYear(query?.year);
  const cYear = parseFourDigitYear(candidate?.year);
  const yearDiff = qYear !== null && cYear !== null ? Math.abs(qYear - cYear) : null;
  const yearOk = yearDiff === null ? true : yearDiff <= 1;
  if (!yearOk) reasons.push(`year_diff_exceeded:${yearDiff}`);

  let venuePenalty = 0;
  if (query?.venue && candidate?.venue) {
    const qv = normalizeWordsForMatch(query.venue).filter((w) => !TITLE_STOPWORDS.has(w));
    const cv = new Set(normalizeWordsForMatch(candidate.venue));
    const vOverlap = qv.filter((w) => cv.has(w)).length;
    if (qv.length >= 2 && cv.size >= 2 && vOverlap === 0 && !PREPRINT_KEYWORD_RE.test(String(query.venue)) && !PREPRINT_KEYWORD_RE.test(String(candidate.venue))) {
      reasons.push('venue_tokens_disjoint');
      venuePenalty = 0.04;
    }
  }

  const authorPart = qAuthor ? (authorMatch ? 0.2 : 0) : titleScore * 0.2;
  const yearPart = yearDiff === null ? 0.08 : yearDiff === 0 ? 0.1 : yearDiff === 1 ? 0.08 : 0;
  const rawScore = Math.max(0, Math.min(1, titleScore * 0.7 + authorPart + yearPart - venuePenalty));
  const score = Number(rawScore.toFixed(4));
  const confidentUniqueMatch = Boolean(titleScore >= 0.9 && authorMatch && yearOk);

  return {
    score,
    confidentUniqueMatch,
    titleScore,
    authorMatch,
    yearDiff,
    reasons,
  };
}

function scrubApiSecrets(str) {
  let out = String(str || '');
  const oaKey = process.env.OPENALEX_API_KEY;
  if (oaKey && oaKey.trim().length >= 4) {
    out = out.split(oaKey.trim()).join('[REDACTED]');
  }
  out = out.replace(/([?&](?:api[_-]?key|access[_-]?token)=)[^&\s"']+/gi, '$1[REDACTED]');
  return out;
}

async function safeScholarFetch(rawUrl, { fetchImpl, timeoutMs = 10000, accept = 'application/json', mailto = 'accept-paper-swarm@example.org', allowOpenAlexKey = false } = {}) {
  if (typeof fetchImpl !== 'function') throw usageError('lit-lookup: fetch implementation unavailable');
  let current = sanitizeExternalUrl(rawUrl);
  if (!current) throw usageError(`lit-lookup: blocked unsafe or non-public URL "${scrubApiSecrets(rawUrl)}"`);

  const oaKey = allowOpenAlexKey && typeof process.env.OPENALEX_API_KEY === 'string' ? process.env.OPENALEX_API_KEY.trim() : '';

  for (let hop = 0; hop <= 4; hop++) {
    const parsedU = new URL(current);
    // Attach OPENALEX_API_KEY ONLY when speaking directly to api.openalex.org
    if (oaKey && parsedU.hostname.toLowerCase() === 'api.openalex.org') {
      parsedU.searchParams.set('api_key', oaKey);
    } else {
      parsedU.searchParams.delete('api_key');
    }

    const headers = {
      Accept: accept,
      'User-Agent': `accept-paper-swarm/1.1.0 (mailto:${mailto})`,
    };

    const doOnce = async () => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        return await fetchImpl(parsedU.toString(), {
          method: 'GET',
          headers,
          redirect: 'manual',
          signal: controller.signal,
        });
      } finally {
        clearTimeout(timer);
      }
    };

    let res = await doOnce();
    if (res && res.status === 429) {
      await new Promise((r) => setTimeout(r, Math.min(400, Math.max(50, Math.floor(timeoutMs / 10)))));
      res = await doOnce();
    }
    if (!res) throw new Error('empty fetch response');

    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers?.get ? res.headers.get('location') : null;
      if (!loc) break;
      let resolvedNext;
      try {
        resolvedNext = new URL(loc, sanitizeExternalUrl(current) || current).toString();
      } catch {
        throw usageError('lit-lookup: invalid redirect location');
      }
      const safeNext = sanitizeExternalUrl(resolvedNext);
      if (!safeNext) {
        throw usageError('lit-lookup: blocked unsafe redirect target');
      }
      current = safeNext;
      continue;
    }

    return { response: res, finalUrl: sanitizeExternalUrl(current) };
  }
  throw new Error('too many redirects');
}

function stripXmlTags(s) {
  return String(s || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export async function litLookup({
  doi,
  arxivId,
  title,
  author,
  year,
  timeoutMs = 10000,
  mailto = 'accept-paper-swarm@example.org',
  fetchImpl = globalThis.fetch,
} = {}) {
  const hasDoi = typeof doi === 'string' && doi.trim().length > 0;
  const hasArxiv = typeof arxivId === 'string' && arxivId.trim().length > 0;
  const hasTitle = typeof title === 'string' && title.trim().length > 0;
  if (!hasDoi && !hasArxiv && !hasTitle) {
    throw usageError('lit-lookup: at least one of --doi, --arxiv, or --title is required');
  }
  const tMs = Number(timeoutMs);
  if (!Number.isFinite(tMs) || tMs <= 0) throw usageError('lit-lookup: --timeout-ms must be a positive number');

  let resolvedDoi = '';
  if (hasDoi) {
    const rawD = doi.trim();
    resolvedDoi = /^https?:\/\//i.test(rawD) ? extractEmbeddedDoiFromUrl(rawD) || stripBareDoi(rawD) : stripBareDoi(rawD);
    if (!resolvedDoi) {
      return {
        ok: false,
        query: { doi: sanitizeExternalUrl(rawD) || rawD, arxivId: arxivId || null, title: title || null },
        resolvedDoi: null,
        arxivId: null,
        isRetracted: false,
        retractionChecked: false,
        metadata: null,
        abstract: '',
        officialBibtex: null,
        fullTextUrls: {},
        ambiguousCandidates: [],
        sourcesChecked: [],
        warnings: [],
        errors: ['Could not extract a valid bare DOI (refusing to guess DOI from /pii/ or non-DOI URL)'],
      };
    }
  }

  let cleanArxiv = hasArxiv
    ? arxivId.trim().replace(/^arxiv:\s*/i, '').replace(/\.pdf$/i, '').replace(/v\d+$/i, '')
    : '';
  if (!cleanArxiv && /^10\.48550\/arxiv\./i.test(resolvedDoi)) {
    cleanArxiv = resolvedDoi.replace(/^10\.48550\/arxiv\./i, '').replace(/v\d+$/i, '');
  }

  const errors = [];
  const warnings = [];
  const sourcesChecked = [];
  const ambiguousCandidates = [];
  let metadata = null;
  let abstractText = '';
  let officialBibtex = null;
  let isRetracted = false;
  let retractionChecked = false;
  const fullTextUrls = Object.create(null);

  // Step 1: Bibliographic search via CrossRef when DOI is unknown and title is provided
  if (!resolvedDoi && hasTitle) {
    const qParts = [title.trim(), author ? String(author).trim() : '', year ? String(year).trim() : ''].filter(Boolean).join(' ');
    const crSearchUrl = `https://api.crossref.org/works?query.bibliographic=${encodeURIComponent(qParts)}&rows=5&mailto=${encodeURIComponent(mailto)}`;
    try {
      const { response, finalUrl } = await safeScholarFetch(crSearchUrl, { fetchImpl, timeoutMs: tMs, mailto });
      if (finalUrl) sourcesChecked.push(finalUrl);
      if (response.ok) {
        const data = await response.json();
        const items = Array.isArray(data?.message?.items) ? data.message.items : [];
        const scored = items
          .map((it) => {
            const cTitle = Array.isArray(it.title) ? it.title[0] || '' : String(it.title || '');
            const cAuthors = Array.isArray(it.author)
              ? it.author.map((a) => (a.family ? `${a.family}${a.given ? `, ${a.given}` : ''}` : a.name || '')).filter(Boolean)
              : [];
            const dateParts = it.issued?.['date-parts']?.[0] || it.published?.['date-parts']?.[0] || [];
            const cYear = dateParts[0] || null;
            const cVenue = Array.isArray(it['container-title']) ? it['container-title'][0] || '' : '';
            const cDoi = stripBareDoi(it.DOI || '');
            const match = scoreBibliographicMatch(
              { title, author, year },
              { title: cTitle, authors: cAuthors, year: cYear, venue: cVenue, doi: cDoi }
            );
            return { doi: cDoi, title: cTitle, authors: cAuthors, year: cYear, venue: cVenue, match };
          })
          .filter((x) => x.doi)
          .sort((a, b) => b.match.score - a.match.score);

        if (scored.length > 0) {
          const top = scored[0];
          const second = scored.find((s) => s.doi.toLowerCase() !== top.doi.toLowerCase());
          if (top.match.confidentUniqueMatch && (!second || second.match.score < 0.8)) {
            resolvedDoi = top.doi;
          } else {
            for (const cand of scored.slice(0, 5)) {
              ambiguousCandidates.push({
                doi: cand.doi,
                url: sanitizeExternalUrl(`https://doi.org/${encodeURIComponent(cand.doi)}`),
                title: cand.title,
                authors: cand.authors,
                year: cand.year,
                venue: cand.venue,
                score: cand.match.score,
                confidentUniqueMatch: cand.match.confidentUniqueMatch,
              });
            }
            warnings.push('Multiple or low-confidence bibliographic candidates; refusing to auto-bind DOI');
          }
        }
      }
    } catch (err) {
      warnings.push(`crossref_search_failed: ${scrubApiSecrets(err?.message || err)}`);
    }
  }

  // Step 2: Authoritative DOI Singleton lookups (CrossRef + OpenAlex Singleton + doi.org BibTeX + Unpaywall)
  if (resolvedDoi) {
    const encDoi = encodeURIComponent(resolvedDoi);
    const crUrl = `https://api.crossref.org/works/${encDoi}`;
    const oaUrl = `https://api.openalex.org/works/https://doi.org/${encDoi}`;
    const doiBibUrl = `https://doi.org/${encDoi}`;
    const unpaywallUrl = `https://api.unpaywall.org/v2/${encDoi}?email=${encodeURIComponent(mailto)}`;

    const [crSettled, oaSettled, bibSettled, upSettled] = await Promise.allSettled([
      safeScholarFetch(crUrl, { fetchImpl, timeoutMs: tMs, mailto }),
      safeScholarFetch(oaUrl, { fetchImpl, timeoutMs: tMs, mailto, allowOpenAlexKey: true }),
      safeScholarFetch(doiBibUrl, { fetchImpl, timeoutMs: tMs, accept: 'application/x-bibtex', mailto }),
      safeScholarFetch(unpaywallUrl, { fetchImpl, timeoutMs: tMs, mailto }),
    ]);

    if (crSettled.status === 'fulfilled' && crSettled.value.response.ok) {
      if (crSettled.value.finalUrl) sourcesChecked.push(crSettled.value.finalUrl);
      const crJson = await crSettled.value.response.json().catch(() => null);
      const msg = crJson?.message;
      if (isPlainObject(msg)) {
        retractionChecked = true;
        if (Array.isArray(msg['update-to'])) {
          if (msg['update-to'].some((u) => /retract|withdraw/i.test(String(u?.type || u?.label || '')))) {
            isRetracted = true;
          }
        }
        const crAuthors = Array.isArray(msg.author)
          ? msg.author.map((a) => (a.family ? `${a.family}${a.given ? `, ${a.given}` : ''}` : a.name || '')).filter(Boolean)
          : [];
        const dp = msg['published-print']?.['date-parts']?.[0] || msg.published?.['date-parts']?.[0] || msg.issued?.['date-parts']?.[0] || [];
        const rawType = String(msg.type || '').toLowerCase();
        const entryType = /proceedings|conference/.test(rawType) ? 'inproceedings' : /book-chapter/.test(rawType) ? 'incollection' : /book/.test(rawType) ? 'book' : 'article';
        metadata = {
          entry_type: entryType,
          title: Array.isArray(msg.title) ? msg.title[0] || '' : String(msg.title || ''),
          authors: crAuthors,
          year: dp[0] || null,
          venue: Array.isArray(msg['container-title']) ? msg['container-title'][0] || '' : '',
          volume: msg.volume ? String(msg.volume) : '',
          number: msg.issue ? String(msg.issue) : '',
          pages: msg.page ? String(msg.page) : msg['article-number'] ? String(msg['article-number']) : '',
          publisher: msg.publisher ? String(msg.publisher) : '',
          doi: stripBareDoi(msg.DOI || resolvedDoi) || resolvedDoi,
        };
        if (msg.abstract) abstractText = stripXmlTags(msg.abstract);
      }
    }

    if (oaSettled.status === 'fulfilled' && oaSettled.value.response.ok) {
      if (oaSettled.value.finalUrl) sourcesChecked.push(oaSettled.value.finalUrl);
      const work = await oaSettled.value.response.json().catch(() => null);
      if (isPlainObject(work)) {
        retractionChecked = true;
        if (work.is_retracted === true) isRetracted = true;
        const oaAbs = reconstructOpenAlexAbstract(work.abstract_inverted_index);
        if (!abstractText && oaAbs) abstractText = oaAbs;

        const oaAuthors = Array.isArray(work.authorships)
          ? work.authorships
              .map((au) => String(au?.author?.display_name || au?.raw_author_name || '').trim())
              .filter(Boolean)
          : [];
        if (!metadata) {
          metadata = {
            entry_type: work.type === 'proceedings-article' ? 'inproceedings' : 'article',
            title: String(work.title || work.display_name || ''),
            authors: oaAuthors,
            year: work.publication_year || null,
            venue: String(work.primary_location?.source?.display_name || ''),
            volume: String(work.biblio?.volume || ''),
            number: String(work.biblio?.issue || ''),
            pages: work.biblio?.first_page
              ? `${work.biblio.first_page}${work.biblio.last_page && work.biblio.last_page !== work.biblio.first_page ? `--${work.biblio.last_page}` : ''}`
              : '',
            publisher: String(work.primary_location?.source?.host_organization_name || ''),
            doi: resolvedDoi,
          };
        } else if (metadata.authors.length === 0 && oaAuthors.length > 0) {
          metadata.authors = oaAuthors;
        }

        const bestPdf = sanitizeExternalUrl(work.best_oa_location?.pdf_url || '');
        const oaLanding = sanitizeExternalUrl(work.open_access?.oa_url || work.best_oa_location?.landing_page_url || '');
        if (bestPdf) fullTextUrls.openAlexPdf = bestPdf;
        if (oaLanding) fullTextUrls.openAlexLanding = oaLanding;
        if (!cleanArxiv && typeof work.ids?.arxiv === 'string') {
          const am = /arxiv\.org\/abs\/([^\s/?#]+)/i.exec(work.ids.arxiv);
          if (am) cleanArxiv = am[1].replace(/v\d+$/i, '');
        }
      }
    }

    if (bibSettled.status === 'fulfilled' && bibSettled.value.response.ok) {
      const bibTxt = await bibSettled.value.response.text().catch(() => '');
      if (/@\w+\s*\{/.test(bibTxt)) officialBibtex = bibTxt.trim();
    }

    if (upSettled.status === 'fulfilled' && upSettled.value.response.ok) {
      const upJson = await upSettled.value.response.json().catch(() => null);
      const upPdf = sanitizeExternalUrl(upJson?.best_oa_location?.url_for_pdf || upJson?.best_oa_location?.url || '');
      if (upPdf) fullTextUrls.unpaywallOaPdf = upPdf;
    }
  }

  // Step 3: arXiv Atom fallback & deterministic ar5iv HTML Tier-2 links
  if (cleanArxiv) {
    const ar5iv = sanitizeExternalUrl(`https://ar5iv.org/abs/${cleanArxiv}`);
    const arxivHtml = sanitizeExternalUrl(`https://arxiv.org/html/${cleanArxiv}`);
    const arxivAbs = sanitizeExternalUrl(`https://arxiv.org/abs/${cleanArxiv}`);
    if (ar5iv) fullTextUrls.ar5ivHtml = ar5iv;
    if (arxivHtml) fullTextUrls.arxivHtml = arxivHtml;
    if (arxivAbs) fullTextUrls.arxivAbs = arxivAbs;

    if (!metadata || !abstractText) {
      const atomUrl = `https://export.arxiv.org/api/query?id_list=${encodeURIComponent(cleanArxiv)}`;
      try {
        const { response, finalUrl } = await safeScholarFetch(atomUrl, { fetchImpl, timeoutMs: tMs, accept: 'application/atom+xml', mailto });
        if (finalUrl) sourcesChecked.push(finalUrl);
        if (response.ok) {
          const xml = await response.text();
          const entryBlock = /<entry>([\s\S]*?)<\/entry>/i.exec(xml)?.[1] || '';
          if (entryBlock) {
            const aTitle = stripXmlTags(/<title>([\s\S]*?)<\/title>/i.exec(entryBlock)?.[1] || '');
            const aSummary = stripXmlTags(/<summary>([\s\S]*?)<\/summary>/i.exec(entryBlock)?.[1] || '');
            const aPub = /<published>(\d{4})/i.exec(entryBlock)?.[1] || null;
            const aAuthors = [...entryBlock.matchAll(/<author>\s*<name>([\s\S]*?)<\/name>/gi)].map((m) => stripXmlTags(m[1])).filter(Boolean);
            if (!abstractText && aSummary) abstractText = aSummary;
            if (!metadata && aTitle) {
              metadata = {
                entry_type: 'misc',
                title: aTitle,
                authors: aAuthors,
                year: aPub ? Number(aPub) : null,
                venue: `arXiv preprint arXiv:${cleanArxiv}`,
                volume: '',
                number: '',
                pages: '',
                publisher: 'arXiv',
                doi: resolvedDoi || '',
                original_arxiv_id: cleanArxiv,
              };
            }
          }
        }
      } catch (err) {
        warnings.push(`arxiv_atom_failed: ${scrubApiSecrets(err?.message || err)}`);
      }
    }
  }

  if (!metadata && ambiguousCandidates.length === 0) {
    errors.push('No authoritative bibliographic record resolved');
  }

  return {
    ok: errors.length === 0 && (Boolean(metadata) || ambiguousCandidates.length > 0),
    query: {
      doi: hasDoi ? sanitizeExternalUrl(doi) || stripBareDoi(doi) || null : null,
      arxivId: cleanArxiv || null,
      title: title || null,
      author: author || null,
      year: year || null,
    },
    resolvedDoi: resolvedDoi || null,
    arxivId: cleanArxiv || null,
    isRetracted,
    retractionChecked,
    metadata,
    abstract: abstractText,
    officialBibtex,
    fullTextUrls: { ...fullTextUrls },
    ambiguousCandidates,
    sourcesChecked,
    warnings,
    errors,
  };
}

// =============================================================================================
// Subcommand 5: bib-audit (dual-mode GS/preserve + retraction gate + 5-state conservation)
// =============================================================================================

export const GS_KEY_RE = /^[a-z][a-z0-9]*(\d{4}|nd)[a-z0-9]+$/;
const REQUIRED_FIELDS = nullDict({
  article: ['author', 'title', 'journal', 'year'],
  inproceedings: ['author', 'title', 'booktitle', 'year'],
  conference: ['author', 'title', 'booktitle', 'year'],
  incollection: ['author', 'title', 'booktitle', 'year'],
  book: ['title', 'publisher', 'year'],
  phdthesis: ['author', 'title', 'school', 'year'],
  mastersthesis: ['author', 'title', 'school', 'year'],
  techreport: ['author', 'title', 'institution', 'year'],
  misc: ['title'],
});

const VERDICT_RANK = nullDict({
  UNSUPPORTED: 4,
  PARTIAL: 3,
  UNVERIFIABLE: 2,
  SUPPORTED: 1,
  UNCITED: 0,
});

function normalizeCitationVerdict(raw) {
  if (typeof raw !== 'string') return null;
  const s = raw.trim();
  if (!s) return null;
  const upper = s.toUpperCase();
  if (upper === 'SUPPORTED' || s.startsWith('✅')) return 'SUPPORTED';
  if (upper === 'PARTIAL' || upper === 'PARTIALLY_SUPPORTED' || s.startsWith('⚠️')) return 'PARTIAL';
  if (upper === 'UNSUPPORTED' || upper === 'MISMATCH' || s.startsWith('❌')) return 'UNSUPPORTED';
  if (upper === 'UNVERIFIABLE' || s.startsWith('🚫')) return 'UNVERIFIABLE';
  if (upper === 'UNCITED' || s.startsWith('📎')) return 'UNCITED';
  return null;
}

export function bibAudit({
  bibPath,
  cardsDir,
  texDir,
  keyPolicy = 'google-scholar',
  citationMapPath,
  citationMap: inlineCitationMap,
  strictArxiv = false,
  forbidUncited = false,
  requireRetractionCheck = false,
  cwd,
} = {}) {
  const bibAbs = resolveInsideWorkspace(bibPath, cwd, '--bib', { mustExist: true });
  if (!bibAbs) throw usageError('bib-audit: --bib is required');
  if (keyPolicy !== 'google-scholar' && keyPolicy !== 'preserve') {
    throw usageError('bib-audit: --key-policy must be "google-scholar" or "preserve"');
  }
  const cardsAbs = resolveInsideWorkspace(cardsDir, cwd, '--cards-dir', { mustExist: Boolean(cardsDir) });
  const cmapAbs = resolveInsideWorkspace(citationMapPath, cwd, '--citation-map', { mustExist: Boolean(citationMapPath) });

  const errors = [];
  const warnings = [];
  let cmapObj = null;
  if (isPlainObject(inlineCitationMap)) {
    cmapObj = inlineCitationMap;
  } else if (cmapAbs) {
    cmapObj = readJsonSafe(cmapAbs);
    if (!isPlainObject(cmapObj)) {
      errors.push(`--citation-map: invalid JSON in ${relPosix(cwd, cmapAbs)}`);
      cmapObj = null;
    }
  }

  const bibName = path.basename(bibAbs);
  const parsed = parseBibtex(readText(bibAbs));
  for (const er of parsed.errors) errors.push(`${bibName}:${er.line}: syntax: ${er.message}`);

  const keys = new Map();
  const duplicateKeys = [];
  for (const e of parsed.entries) {
    if (keys.has(e.key)) {
      duplicateKeys.push(e.key);
      errors.push(`${bibName}:${e.line}: duplicate citation key "${e.key}" (first at line ${keys.get(e.key).line})`);
    } else keys.set(e.key, e);
  }

  // Duplicate works (same DOI or same normalized title+year)
  const seenWork = new Map();
  const duplicateWorks = [];
  for (const e of parsed.entries) {
    const rawDoi = getEntryField(e, 'doi');
    const bareDoi = stripBareDoi(rawDoi);
    const sig = bareDoi && !isPreprintDoi(bareDoi)
      ? `doi:${bareDoi.toLowerCase()}`
      : `t:${normalizeTitleKey(getEntryField(e, 'title'))}:${extractYear(e)}`;
    if (sig.length > 8 && seenWork.has(sig) && seenWork.get(sig) !== e.key) {
      duplicateWorks.push([seenWork.get(sig), e.key]);
      const dupMsg = `${bibName}:${e.line}: duplicate work: "${e.key}" duplicates "${seenWork.get(sig)}"`;
      if (keyPolicy === 'preserve') warnings.push(dupMsg);
      else errors.push(dupMsg);
    } else seenWork.set(sig, e.key);
  }

  const identifierCoverage = computeIdentifierCoverage(parsed.entries);
  const incompleteEntries = [];
  const formatViolations = [];
  const nonBareDois = [];
  const duplicateDoiUrls = [];

  for (const e of parsed.entries) {
    const req = Object.hasOwn(REQUIRED_FIELDS, e.type) ? REQUIRED_FIELDS[e.type] : ['title'];
    const missing = req.filter((f) => !getEntryField(e, f));
    if (e.type === 'book' && !getEntryField(e, 'author') && !getEntryField(e, 'editor')) missing.push('author|editor');
    if (missing.length) {
      incompleteEntries.push({ key: e.key, type: e.type, missing });
      errors.push(`${bibName}:${e.line}: @${e.type}{${e.key}} missing required field(s): ${missing.join(', ')}`);
    }
    if (keyPolicy === 'google-scholar') {
      if (!GS_KEY_RE.test(e.key)) {
        formatViolations.push({ key: e.key, rule: 'google_scholar_key', detail: 'key must match firstauthorYEARfirstword' });
        errors.push(`${bibName}:${e.line}: key "${e.key}" violates Google Scholar format /^[a-z][a-z0-9]*(\\d{4}|nd)[a-z0-9]+$/ (expected like "${googleScholarKey(e)}")`);
      }
    } else if (!e.key || /[\s,{}]/.test(e.key)) {
      formatViolations.push({ key: e.key, rule: 'preserve_key_syntax', detail: 'citation key must be non-empty without whitespace/braces/commas' });
      errors.push(`${bibName}:${e.line}: invalid citation key "${e.key}"`);
    }

    const unprotected = findUnprotectedAcronyms(getEntryField(e, 'title'));
    if (unprotected.length) {
      const msg = `${bibName}:${e.line}: "${e.key}" title has unprotected acronym(s) ${unprotected.map((t) => `"${t}"`).join(', ')}; wrap as {${unprotected[0]}} (run bib-canonicalize)`;
      if (keyPolicy === 'google-scholar') {
        formatViolations.push({ key: e.key, rule: 'case_protection', detail: unprotected.join(', ') });
        errors.push(msg);
      } else {
        warnings.push(msg);
      }
    }

    const rawDoi = getEntryField(e, 'doi');
    if (rawDoi && isNonBareDoiString(rawDoi)) {
      const expected = stripBareDoi(rawDoi);
      nonBareDois.push({ key: e.key, doi: rawDoi, expected });
      formatViolations.push({ key: e.key, rule: 'bare_doi', detail: rawDoi });
      errors.push(`${bibName}:${e.line}: "${e.key}" has non-bare DOI "${rawDoi}"; strip wrapper to "${expected || '10.xxxx/...'}"`);
    }
    const rawUrl = getEntryField(e, 'url');
    if (rawDoi && rawUrl && isDuplicateDoiResolverUrl(rawUrl, rawDoi)) {
      duplicateDoiUrls.push({ key: e.key, doi: stripBareDoi(rawDoi), url: rawUrl });
      const dupUrlMsg = `${bibName}:${e.line}: "${e.key}" has redundant doi.org URL "${rawUrl}" duplicating its doi field`;
      if (cmapObj) errors.push(dupUrlMsg);
      else warnings.push(dupUrlMsg);
    }
  }

  // Cards (evidence completeness, 5-class preprint confirmation, retraction check, anti-hallucination)
  const cardsByKey = new Map();
  if (cardsAbs) {
    for (const c of loadCards(cardsAbs)) {
      if (!c.card) {
        warnings.push(`cards/${c.file}: invalid JSON`);
        continue;
      }
      cardsByKey.set(c.key, c);
    }
  }

  const arxivPreprints = [];
  const preprintEntries = [];
  for (const e of parsed.entries) {
    const pre = detectPreprintSignals(e);
    if (!pre.isPreprint) continue;
    const card = cardsByKey.get(e.key)?.card;
    const mapKeyInfo = cmapObj && isPlainObject(cmapObj.byKey) ? safeOwnGet(cmapObj.byKey, e.key) : null;
    const confirmed = Boolean(
      (card && (card.arxiv_only_confirmed === true || card.preprint_only_confirmed === true || card.preprint_intent_in_text === true)) ||
      (mapKeyInfo && mapKeyInfo.explicitPreprintIntent === true)
    );
    if (confirmed) continue;
    preprintEntries.push({ key: e.key, provider: pre.provider, signals: pre.signals });
    if (isArxivEntry(e) || pre.provider === 'arxiv') arxivPreprints.push(e.key);
    const msg = `${bibName}:${e.line}: "${e.key}" is a preprint (${pre.provider || 'preprint'}: ${pre.signals.join(', ')}); upgrade to peer-reviewed venue or confirm preprint_only_confirmed/arxiv_only_confirmed in its card`;
    if (strictArxiv) errors.push(msg);
    else warnings.push(msg);
  }

  const missingCards = [];
  const retractedEntries = [];
  if (cardsAbs) {
    for (const e of parsed.entries) {
      const c = cardsByKey.get(e.key);
      let reason = null;
      if (!c) {
        reason = 'no evidence card';
      } else {
        const card = c.card;
        const mapKeyInfo = cmapObj && isPlainObject(cmapObj.byKey) ? safeOwnGet(cmapObj.byKey, e.key) : null;
        const isUncitedCard =
          normalizeCitationVerdict(card.overall_citation_verdict) === 'UNCITED' ||
          (mapKeyInfo && mapKeyInfo.citedCount === 0);
        if (!String(card.verified_status || '').trim()) reason = 'card has empty verified_status';
        else if ((!Array.isArray(card.evidence_quotes) || card.evidence_quotes.length < 1) && !isUncitedCard) {
          reason = 'card has no evidence_quotes';
        }

        // Retraction hard gate
        if (card.is_retracted === true || String(card.verified_status || '').toUpperCase() === 'RETRACTED') {
          retractedEntries.push(e.key);
          errors.push(`${bibName}:${e.line}: "${e.key}" is RETRACTED (must not be cited as valid support)`);
        }
        if (card.retraction_checked === false) {
          errors.push(`${bibName}:${e.line}: "${e.key}" card explicitly has retraction_checked=false`);
        } else if (card.retraction_checked === undefined) {
          const retMsg = `${bibName}:${e.line}: "${e.key}" card is missing retraction_checked: true`;
          if (requireRetractionCheck || cmapObj) errors.push(retMsg);
          else warnings.push(retMsg);
        }

        // Anti-hallucination: SUPPORTED / PARTIAL / UNSUPPORTED citation verdicts MUST include non-empty source_excerpt
        if (Array.isArray(card.citation_verdicts)) {
          for (const cv of card.citation_verdicts) {
            const nv = normalizeCitationVerdict(cv?.verdict);
            if ((nv === 'SUPPORTED' || nv === 'PARTIAL' || nv === 'UNSUPPORTED') && (!cv?.source_excerpt || !String(cv.source_excerpt).trim())) {
              errors.push(`cards/${c.file}: "${e.key}" citation verdict (${nv}) at ${cv?.file || '?'}:${cv?.line ?? '?'} is missing non-empty source_excerpt`);
            }
          }
        }
      }
      if (reason) {
        missingCards.push({ key: e.key, reason });
        errors.push(`${bibName}:${e.line}: "${e.key}": ${reason} in cards/`);
      }
    }
  }

  // Bidirectional citation reconciliation against .tex (or --citation-map when --tex-dir is omitted)
  const missingCitations = [];
  const unresolvedPlaceholders = [];
  let uncitedEntries = [];
  let citedCount = 0;
  const texCitedCounts = new Map();

  if (texDir) {
    const texFiles = collectManuscriptFiles(texDir, cwd, '--tex-dir', warnings);
    const cited = new Set();
    let nociteAll = false;
    for (const f of texFiles) {
      const rel = relPosix(cwd, f);
      const raw = readText(f);
      const { cites, placeholders } = /\.tex$/i.test(f)
        ? extractCitations(raw)
        : {
            cites: scanMarkdownCitations(raw, parsed.entries.map((x) => x.key)).flatMap((o) =>
              o.keys.map((k) => ({ key: k, line: buildLineIndex(raw)(o.index) }))
            ),
            placeholders: [],
          };
      for (const c of cites) {
        if (c.key === '*') {
          nociteAll = true;
          continue;
        }
        cited.add(c.key);
        texCitedCounts.set(c.key, (texCitedCounts.get(c.key) || 0) + 1);
        if (!keys.has(c.key)) {
          missingCitations.push({ key: c.key, file: rel, line: c.line });
          errors.push(`${rel}:${c.line}: \\cite key "${c.key}" is not defined in ${bibName}`);
        }
      }
      for (const p of placeholders) {
        unresolvedPlaceholders.push({ token: p.token, file: rel, line: p.line });
        errors.push(`${rel}:${p.line}: unresolved citation placeholder "${p.token}"`);
      }
    }
    citedCount = [...cited].filter((k) => keys.has(k)).length || cited.size;
    uncitedEntries = nociteAll ? [] : [...keys.keys()].filter((k) => !cited.has(k));
    for (const k of uncitedEntries) {
      const msg = `${bibName}:${keys.get(k).line}: zombie entry "${k}" is never cited`;
      if (forbidUncited) errors.push(msg);
      else warnings.push(msg);
    }
  } else if (cmapObj && cmapObj.manuscriptPresent) {
    if (Array.isArray(cmapObj.danglingKeys)) {
      for (const d of cmapObj.danglingKeys) {
        if (!keys.has(d.key)) {
          missingCitations.push({ key: d.key, file: d.file, line: d.line });
          errors.push(`${d.file}:${d.line}: \\cite key "${d.key}" is not defined in ${bibName}`);
        }
      }
    }
    const cited = new Set();
    if (isPlainObject(cmapObj.byKey)) {
      for (const [k, info] of Object.entries(cmapObj.byKey)) {
        if (FORBIDDEN_OBJECT_KEYS.has(k) || !isPlainObject(info)) continue;
        const cnt = Number(info.citedCount || (Array.isArray(info.occurrences) ? info.occurrences.length : 0));
        if (cnt > 0) {
          cited.add(k);
          texCitedCounts.set(k, cnt);
        }
      }
    }
    citedCount = cited.size;
    uncitedEntries = [...keys.keys()].filter((k) => !cited.has(k));
    for (const k of uncitedEntries) {
      const msg = `${bibName}:${keys.get(k).line}: zombie entry "${k}" is never cited`;
      if (forbidUncited) errors.push(msg);
      else warnings.push(msg);
    }
  }

  // Citation-map linked gates: hasQuote/hasNumber full_text escalation + 5-state mathematical conservation
  const fullTextEscalationViolations = [];
  if (cmapObj && isPlainObject(cmapObj.byKey) && cardsAbs) {
    for (const e of parsed.entries) {
      const keyInfo = safeOwnGet(cmapObj.byKey, e.key);
      if (!isPlainObject(keyInfo) || !Array.isArray(keyInfo.occurrences)) continue;
      const risky = keyInfo.occurrences.filter((o) => isPlainObject(o) && (o.hasQuote === true || o.hasNumber === true));
      if (risky.length === 0) continue;
      const card = cardsByKey.get(e.key)?.card;
      if (!card) continue;
      if (card.evidence_depth !== 'full_text') {
        const overallNorm = normalizeCitationVerdict(card.overall_citation_verdict);
        const cvArr = Array.isArray(card.citation_verdicts) ? card.citation_verdicts : [];
        const honestlyDowngraded =
          overallNorm === 'UNVERIFIABLE' ||
          (cvArr.length > 0 &&
            risky.every((ro) => {
              const matched =
                cvArr.find((v) => Number(v?.occurrence_index ?? v?.occurrenceIndex) === Number(ro.occurrenceIndex)) ||
                cvArr.find((v) => v?.line === ro.line && (!v?.file || v.file === ro.file));
              return matched && normalizeCitationVerdict(matched.verdict) === 'UNVERIFIABLE';
            }));
        if (!honestlyDowngraded) {
          const flags = [...new Set(risky.flatMap((o) => [o.hasQuote ? 'hasQuote' : null, o.hasNumber ? 'hasNumber' : null].filter(Boolean)))];
          fullTextEscalationViolations.push({
            key: e.key,
            evidence_depth: card.evidence_depth || null,
            flags,
            occurrences: risky.map((o) => ({ file: o.file, line: o.line })),
          });
          errors.push(
            `${bibName}:${e.line}: "${e.key}" has ${flags.join('+')} citation(s) (${risky.map((o) => `${o.file}:${o.line}`).join(', ')}) requiring evidence_depth="full_text" (or honest UNVERIFIABLE/🚫 downgrade), found "${card.evidence_depth || 'none'}"`
          );
        }
      }
    }
  }

  // 5-state verdict conservation: SUPPORTED + PARTIAL + UNSUPPORTED + UNVERIFIABLE + UNCITED === N
  const anyCardHasCitationVerdicts = [...cardsByKey.values()].some(
    (c) => c.card && (Array.isArray(c.card.citation_verdicts) || c.card.overall_citation_verdict !== undefined)
  );
  let verdictConservation = null;
  if (anyCardHasCitationVerdicts) {
    const counts = { SUPPORTED: 0, PARTIAL: 0, UNSUPPORTED: 0, UNVERIFIABLE: 0, UNCITED: 0 };
    const conservationErrors = [];
    let totalOccurrences = 0;
    let citedKeys = 0;

    for (const e of parsed.entries) {
      const card = cardsByKey.get(e.key)?.card || null;
      const mapInfo = cmapObj && isPlainObject(cmapObj.byKey) ? safeOwnGet(cmapObj.byKey, e.key) : null;
      const mCount = mapInfo
        ? Number(mapInfo.citedCount ?? (Array.isArray(mapInfo.occurrences) ? mapInfo.occurrences.length : 0))
        : texCitedCounts.has(e.key)
          ? texCitedCounts.get(e.key)
          : Array.isArray(card?.citation_verdicts)
            ? card.citation_verdicts.length
            : normalizeCitationVerdict(card?.overall_citation_verdict) === 'UNCITED'
              ? 0
              : card?.overall_citation_verdict
                ? 1
                : 0;

      totalOccurrences += mCount;
      if (mCount === 0) {
        const ov = normalizeCitationVerdict(card?.overall_citation_verdict);
        if (ov && ov !== 'UNCITED') {
          conservationErrors.push(`${bibName}:${e.line}: uncited entry "${e.key}" has overall_citation_verdict="${ov}" (must be UNCITED/📎)`);
        } else {
          counts.UNCITED++;
        }
        continue;
      }

      citedKeys++;
      if (!card) {
        conservationErrors.push(`${bibName}:${e.line}: cited entry "${e.key}" (${mCount} occurrence(s)) has no card for verdict conservation`);
        continue;
      }

      const cvList = Array.isArray(card.citation_verdicts) ? card.citation_verdicts : [];
      if (cvList.length > 0) {
        if (cvList.length < mCount) {
          conservationErrors.push(`${bibName}:${e.line}: "${e.key}" has ${mCount} citation occurrence(s) in manuscript but only ${cvList.length} verdict(s) in card`);
          continue;
        }
        let worst = null;
        let invalid = false;
        for (const cv of cvList) {
          const nv = normalizeCitationVerdict(cv?.verdict);
          if (!nv || nv === 'UNCITED') {
            conservationErrors.push(`${bibName}:${e.line}: "${e.key}" has invalid occurrence verdict "${cv?.verdict ?? ''}" on a cited occurrence`);
            invalid = true;
            break;
          }
          if (!worst || VERDICT_RANK[nv] > VERDICT_RANK[worst]) worst = nv;
        }
        if (!invalid && worst) {
          const ov = normalizeCitationVerdict(card.overall_citation_verdict);
          if (ov === 'UNCITED') {
            conservationErrors.push(`${bibName}:${e.line}: cited entry "${e.key}" cannot have overall_citation_verdict="UNCITED"`);
          } else {
            counts[worst]++;
          }
        }
      } else if (card.overall_citation_verdict !== undefined) {
        const ov = normalizeCitationVerdict(card.overall_citation_verdict);
        if (!ov || ov === 'UNCITED') {
          conservationErrors.push(`${bibName}:${e.line}: cited entry "${e.key}" has invalid overall_citation_verdict "${card.overall_citation_verdict}"`);
        } else {
          counts[ov]++;
        }
      } else {
        conservationErrors.push(`${bibName}:${e.line}: cited entry "${e.key}" (${mCount} occurrence(s)) is missing citation_verdicts / overall_citation_verdict`);
      }
    }

    const sum = counts.SUPPORTED + counts.PARTIAL + counts.UNSUPPORTED + counts.UNVERIFIABLE + counts.UNCITED;
    const conservationOk = sum === parsed.entries.length && conservationErrors.length === 0;
    for (const ce of conservationErrors) errors.push(ce);
    if (sum !== parsed.entries.length) {
      errors.push(`${bibName}: 5-state citation verdict conservation failed: sum=${sum} !== entryCount=${parsed.entries.length}`);
    }
    verdictConservation = {
      enforced: true,
      totalEntries: parsed.entries.length,
      citedKeys,
      totalOccurrences,
      counts,
      sum,
      conservationOk,
    };
  } else if (cmapObj) {
    verdictConservation = {
      enforced: false,
      totalEntries: parsed.entries.length,
      citedKeys: citedCount,
      totalOccurrences: Number(cmapObj.totalCiteOccurrences || 0),
      counts: { SUPPORTED: 0, PARTIAL: 0, UNSUPPORTED: 0, UNVERIFIABLE: 0, UNCITED: uncitedEntries.length },
      sum: uncitedEntries.length,
      conservationOk: true,
    };
  }

  return {
    ok: errors.length === 0,
    entryCount: parsed.entries.length,
    citedCount,
    identifierCoverage,
    missingCitations,
    uncitedEntries,
    unresolvedPlaceholders,
    incompleteEntries,
    arxivPreprints,
    preprintEntries,
    nonBareDois,
    duplicateDoiUrls,
    retractedEntries,
    fullTextEscalationViolations,
    verdictConservation,
    formatViolations,
    missingCards,
    duplicateKeys,
    duplicateWorks,
    errors,
    warnings,
  };
}

// =============================================================================================
// Subcommand 4: template-probe
// =============================================================================================

export const PROBED_BINARIES = Object.freeze(['pdflatex', 'xelatex', 'lualatex', 'latexmk', 'bibtex', 'biber', 'tectonic', 'pdftoppm', 'magick']);
const TEX_ENGINES = ['pdflatex', 'xelatex', 'lualatex', 'tectonic'];
export const BANNED_PACKAGES = Object.freeze(['fullpage', 'savetrees', 'times', 'pslatex', 'vspace_negative_hack']);

/** Probes host binaries with `where.exe` / `which` (argument array, no shell). */
export function probeBinaries(names = PROBED_BINARIES) {
  const out = {};
  const off = String(process.env.ACCEPT_PAPER_SWARM_TEX_PROBE || '').toLowerCase() === 'off';
  const finder = process.platform === 'win32' ? 'where.exe' : 'which';
  for (const bin of names) {
    if (FORBIDDEN_OBJECT_KEYS.has(bin)) continue;
    if (off || !/^[a-z0-9_.-]+$/i.test(bin)) {
      out[bin] = false;
      continue;
    }
    try {
      const r = spawnSync(finder, [bin], { encoding: 'utf8', timeout: 4000, windowsHide: true, shell: false });
      out[bin] = r.status === 0 && String(r.stdout || '').trim().length > 0;
    } catch {
      out[bin] = false;
    }
  }
  return out;
}

const VENUE_RULES = [
  { id: 'neurips', re: /^(neurips|nips)[\w.-]*\.sty$/i, pkg: /neurips|nips/i, columns: 'single', cite: 'natbib_citep_citet', pages: 9, blind: (c) => !/\b(final|preprint)\b/i.test(c.pkgOpts ?? ''), blindDefault: true },
  { id: 'icml', re: /^icml\d*\.sty$/i, pkg: /icml/i, columns: 'double', cite: 'natbib_citep_citet', pages: 8, blind: (c) => !/\baccepted\b/i.test(c.pkgOpts ?? ''), blindDefault: true },
  { id: 'iclr', re: /^iclr\d*_conference\.sty$/i, pkg: /iclr/i, columns: 'single', cite: 'natbib_citep_citet', pages: 9, blind: (c) => !/\\iclrfinalcopy/.test(c.texText), blindDefault: true, note: 'ICLR main text limit is 9-10 pages depending on year; confirm the call for papers.' },
  { id: 'acl', re: /^(acl|acl_natbib|emnlp\d*|naacl\d*|eacl\d*|coling\d*)\.sty$/i, pkg: /^(acl|emnlp|naacl|eacl|coling)/i, columns: 'double', cite: 'natbib_citep_citet', pages: 8, blind: (c) => /\breview\b/i.test(c.pkgOpts ?? ''), blindDefault: true },
  { id: 'cvpr', re: /^(cvpr|iccv|wacv)[\w-]*\.sty$/i, pkg: /^(cvpr|iccv|wacv)/i, columns: 'double', cite: 'numeric_cite', pages: 8, blind: (c) => /\breview\b/i.test(c.pkgOpts ?? ''), blindDefault: true },
  { id: 'eccv', re: /^eccv[\w-]*\.sty$/i, pkg: /^eccv/i, columns: 'single', cite: 'numeric_cite', pages: 14, blind: (c) => /\breview\b/i.test(c.pkgOpts ?? ''), blindDefault: true },
  { id: 'aaai', re: /^aaai\d*\.sty$/i, pkg: /^aaai/i, columns: 'double', cite: 'aaai_cite', pages: 7, blind: (c) => !/\bcamera|final\b/i.test(c.pkgOpts ?? ''), blindDefault: true },
  { id: 'ieee', re: /^IEEEtran\.cls$/i, cls: /IEEEtran/i, columns: 'double', cite: 'ieee_numeric_cite', pages: null, blind: (c) => /\bpeerreview\b/i.test(c.classOpts ?? ''), blindDefault: false, extraBanned: ['natbib'], note: 'IEEEtran: use \\cite{} only (no \\citep/\\citet); do not load natbib.' },
  { id: 'acm', re: /^acmart\.cls$/i, cls: /acmart/i, columns: (c) => (/\b(manuscript|acmsmall|acmlarge|acmtog)\b/i.test(c.classOpts ?? '') ? 'single' : 'double'), cite: 'natbib_citep_citet', pages: null, blind: (c) => /\banonymous\b/i.test(c.classOpts ?? ''), blindDefault: false, preload: ['natbib'] },
  { id: 'springer-lncs', re: /^llncs\.cls$/i, cls: /llncs/i, columns: 'single', cite: 'numeric_cite', pages: null, blind: () => false, blindDefault: false },
  { id: 'elsevier', re: /^elsarticle\.cls$/i, cls: /elsarticle/i, columns: 'single', cite: 'natbib_citep_citet', pages: null, blind: (c) => /\breview\b/i.test(c.classOpts ?? ''), blindDefault: false },
  { id: 'elsevier-cas', re: /^cas-(sc|dc)\.cls$/i, cls: /^cas-(sc|dc)$/i, columns: (c) => (/cas-dc/i.test(c.className || c.detectedFile || '') ? 'double' : 'single'), cite: 'natbib_citep_citet', pages: null, blind: (c) => /\breview\b/i.test(c.classOpts ?? ''), blindDefault: false },
];

export const DUMMY_AUTHOR_RE =
  /\b(?:First\s+Author|Second\s+Author|Third\s+Author|Author\s+Name|Sample\s+Institute|Anonymous\s+Institute|Affiliation\s+Name|Your\s+(?:Name|University|Institute)|John\s+Doe|Jane\s+Doe|author@example\.com|user@domain\.com|firstname\.lastname@)/i;

/**
 * Parses author metadata from a JSON or Markdown/plain-text file for single/double-blind checks.
 */
export function parseAuthorInfo(absPath) {
  const empty = {
    present: false,
    path: null,
    confirmed_authors: [],
    affiliations: [],
    emails: [],
    anonymization_terms: [],
  };
  if (!absPath || !fs.existsSync(absPath)) return empty;
  let raw = '';
  try {
    raw = readText(absPath);
  } catch {
    return empty;
  }
  const confirmedAuthors = [];
  const affiliations = [];
  const emails = [];
  const extraTerms = [];
  const pushClean = (arr, val) => {
    if (typeof val !== 'string') return;
    const t = val.trim();
    if (t && !DUMMY_AUTHOR_RE.test(t) && !arr.includes(t)) arr.push(t);
  };

  const trimmed = raw.trim();
  let parsedJson = null;
  if (/\.json$/i.test(absPath) || trimmed.startsWith('{') || trimmed.startsWith('[')) {
    parsedJson = readJsonSafe(absPath);
  }

  if (parsedJson && typeof parsedJson === 'object') {
    const authList = Array.isArray(parsedJson)
      ? parsedJson
      : Array.isArray(parsedJson.authors)
        ? parsedJson.authors
        : Array.isArray(parsedJson.confirmed_authors)
          ? parsedJson.confirmed_authors
          : [];
    for (const a of authList) {
      if (typeof a === 'string') pushClean(confirmedAuthors, a);
      else if (isPlainObject(a)) {
        pushClean(confirmedAuthors, a.name || a.full_name || a.author);
        if (Array.isArray(a.affiliations)) for (const af of a.affiliations) pushClean(affiliations, af);
        else pushClean(affiliations, a.affiliation || a.institution || a.institute);
        pushClean(emails, a.email);
      }
    }
    if (isPlainObject(parsedJson)) {
      if (Array.isArray(parsedJson.affiliations)) for (const af of parsedJson.affiliations) pushClean(affiliations, af);
      if (Array.isArray(parsedJson.emails)) for (const em of parsedJson.emails) pushClean(emails, em);
      if (Array.isArray(parsedJson.grants)) for (const gr of parsedJson.grants) pushClean(extraTerms, gr);
      if (Array.isArray(parsedJson.anonymization_terms)) for (const tm of parsedJson.anonymization_terms) pushClean(extraTerms, tm);
    }
  } else {
    let section = '';
    for (const rawLine of trimmed.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line) continue;
      const hm = /^#{1,4}\s*(.+)$/.exec(line);
      if (hm) {
        const h = hm[1].toLowerCase();
        if (/author/.test(h)) section = 'authors';
        else if (/affiliat|institut|organization/.test(h)) section = 'affiliations';
        else if (/email|contact/.test(h)) section = 'emails';
        else if (/grant|fund|ack/.test(h)) section = 'grants';
        else section = 'other';
        continue;
      }
      for (const em of line.matchAll(/(?<![A-Za-z0-9._%+-])[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9.-]{1,255}\.[A-Za-z]{2,24}\b/g)) {
        pushClean(emails, em[0]);
      }
      const cleanedBullet = line.replace(/^[-*+]\s+|^\d+\.\s+/, '').replace(/\*\*/g, '').trim();
      const kv = /^(author|name|affiliation|institution|institute|organization|email|grant)[ \t]*:[ \t]*(.+)$/i.exec(cleanedBullet);
      if (kv) {
        const k = kv[1].toLowerCase();
        const v = kv[2].trim();
        if (k === 'author' || k === 'name') pushClean(confirmedAuthors, v);
        else if (k === 'email') pushClean(emails, v);
        else if (k === 'grant') pushClean(extraTerms, v);
        else pushClean(affiliations, v);
        continue;
      }
      const strippedEmails = cleanedBullet
        .replace(/(?:<|(?<![<A-Za-z0-9._%+-]))[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9.-]{1,255}\.[A-Za-z]{2,24}>?/g, '')
        .replace(/\(\s{0,32}\)/g, '')
        .trim();
      if (!strippedEmails) continue;
      if (section === 'affiliations') pushClean(affiliations, strippedEmails);
      else if (section === 'grants') pushClean(extraTerms, strippedEmails);
      else if (section === 'authors' || section === '') {
        const parts = strippedEmails.split(/(?<!\s)\s+[-\u2013\u2014|]\s+|(?<!\s)\s*;\s*/).map((s) => s.trim()).filter(Boolean);
        if (parts[0]) pushClean(confirmedAuthors, parts[0]);
        if (parts[1]) pushClean(affiliations, parts[1]);
      }
    }
  }

  const anonymizationTerms = [];
  for (const item of [...confirmedAuthors, ...affiliations, ...emails, ...extraTerms]) {
    if (item.length >= 2 && !anonymizationTerms.includes(item)) anonymizationTerms.push(item);
  }

  return {
    present: true,
    path: absPath,
    confirmed_authors: confirmedAuthors,
    affiliations,
    emails,
    anonymization_terms: anonymizationTerms,
  };
}

function scanDummyTemplateAuthors(texText) {
  if (!texText) return [];
  const found = [];
  const cmdRe = /\\(?:author|affiliation|address|institute|institution|email)\s*(?:\[[^\]]*\])?\s*\{/g;
  let m;
  while ((m = cmdRe.exec(texText)) !== null) {
    const open = m.index + m[0].length - 1;
    const end = readBalanced(texText, open);
    if (end < 0) continue;
    const body = texText.slice(open + 1, end - 1);
    const gRe = new RegExp(DUMMY_AUTHOR_RE.source, 'gi');
    for (const dm of body.matchAll(gRe)) {
      const hit = dm[0].trim();
      if (hit && !found.includes(hit)) found.push(hit);
    }
  }
  return found;
}

function scanPackages(text) {
  const pk = new Set();
  for (const m of stripTexComments(text).matchAll(/\\(?:RequirePackage|usepackage)\s*(?:\[[^\]]*\])?\s*\{([^}]*)\}/g)) {
    for (const p of m[1].split(',')) if (p.trim()) pk.add(p.trim());
  }
  return pk;
}

export function templateProbe({
  cwd = process.cwd(),
  templateDir,
  outPath,
  venue,
  fieldReference,
  authorInfoPath,
  probeBinaries: doProbe = true,
  binaries,
} = {}) {
  const root = path.resolve(cwd || process.cwd());
  if (!fs.existsSync(root)) throw usageError(`template-probe: --cwd not found "${cwd}"`);
  let tplAbs = resolveInsideWorkspace(templateDir, root, '--template-dir', { mustExist: Boolean(templateDir) });
  const defaultTpl = path.join(root, 'inputs', 'template');
  if (!tplAbs && fs.existsSync(defaultTpl)) tplAbs = defaultTpl;
  const outAbs = resolveInsideWorkspace(outPath || 'work/07-latex/venue-profile.json', root, '--out');
  const authorAbs = resolveInsideWorkspace(authorInfoPath, root, '--author-info', { mustExist: Boolean(authorInfoPath) });

  const files = [];
  if (tplAbs) files.push(...walkFiles(tplAbs, { exts: /\.(cls|sty|bst|tex)$/i, maxDepth: 3 }));
  for (const e of fs.readdirSync(root, { withFileTypes: true })) {
    if (e.isFile() && /\.(cls|sty|bst|tex)$/i.test(e.name)) files.push(path.join(root, e.name));
  }
  const uniq = [...new Set(files)];
  const styleFiles = uniq.filter((f) => /\.(cls|sty)$/i.test(f));
  const texFiles = uniq.filter((f) => /\.tex$/i.test(f));
  const notes = [];

  let mainTex = null;
  let texText = '';
  for (const f of texFiles) {
    const t = readText(f);
    if (/\\documentclass/.test(stripTexComments(t))) {
      mainTex = f;
      texText = stripTexComments(t);
      break;
    }
  }
  const classM = /\\documentclass\s*(?:\[([^\]]*)\])?\s*\{([^}]*)\}/.exec(texText);
  const classOpts = classM ? classM[1] || '' : null;
  const className = classM ? (classM[2] || '').trim() : '';

  let rule = null;
  let detectedFrom = null;
  if (className) {
    const exactClsFile = styleFiles.find((f) => path.basename(f).toLowerCase() === `${className.toLowerCase()}.cls`);
    if (exactClsFile) {
      const rMatch = VENUE_RULES.find((r) => r.re.test(path.basename(exactClsFile)));
      if (rMatch) {
        rule = rMatch;
        detectedFrom = relPosix(root, exactClsFile);
      }
    }
  }
  if (!rule) {
    for (const r of VENUE_RULES) {
      const hit = styleFiles.find((f) => r.re.test(path.basename(f)));
      if (hit) {
        rule = r;
        detectedFrom = relPosix(root, hit);
        break;
      }
    }
  }
  if (!rule && classM) {
    rule = VENUE_RULES.find((r) => r.cls && r.cls.test(className)) || null;
    if (rule) detectedFrom = relPosix(root, mainTex);
  }

  let pkgOpts = null;
  if (rule && texText) {
    for (const m of texText.matchAll(/\\usepackage\s*(?:\[([^\]]*)\])?\s*\{([^}]*)\}/g)) {
      if (rule.pkg && m[2].split(',').some((p) => rule.pkg.test(p.trim()))) {
        pkgOpts = m[1] || '';
        break;
      }
    }
  }
  const c = { pkgOpts, classOpts, texText, detectedFile: detectedFrom || '', className };
  const templateMissing = styleFiles.length === 0 && !mainTex;
  if (templateMissing) notes.push('No .cls/.sty/.tex template found: generic article fallback generated; asset-checker should raise HITL #1.');

  const avail = isPlainObject(binaries) ? { ...Object.fromEntries(PROBED_BINARIES.map((b) => [b, false])), ...binaries } : doProbe ? probeBinaries() : Object.fromEntries(PROBED_BINARIES.map((b) => [b, false]));
  const hasEngine = TEX_ENGINES.some((b) => avail[b]);
  const compileMode = hasEngine ? 'full_tex_binary' : 'source_only_no_tex_binary';
  if (!hasEngine) notes.push('No TeX engine found on host: compile_mode=source_only_no_tex_binary (deliver .tex sources for Overleaf; LATEX_STATUS: SOURCE_ONLY_READY).');

  const preloaded = new Set(rule?.preload || []);
  for (const f of styleFiles) for (const p of scanPackages(readText(f))) preloaded.add(p);
  const mainTexPackages = texText ? scanPackages(texText) : new Set();
  const usesBiblatex = preloaded.has('biblatex') || mainTexPackages.has('biblatex');
  const recommendedEngine = avail.pdflatex ? 'pdflatex' : avail.xelatex ? 'xelatex' : avail.lualatex ? 'lualatex' : avail.tectonic ? 'tectonic' : 'pdflatex';

  const columns = rule ? (typeof rule.columns === 'function' ? rule.columns(c) : rule.columns) : classOpts && /\btwocolumn\b/.test(classOpts) ? 'double' : 'single';
  const doubleBlind = rule ? (texText ? Boolean(rule.blind(c)) : rule.blindDefault) : false;
  if (rule?.note) notes.push(rule.note);

  const venueTrim = typeof venue === 'string' && venue.trim() ? venue.trim() : '';
  const fieldRefTrim = typeof fieldReference === 'string' && fieldReference.trim() ? fieldReference.trim() : '';
  const effectiveVenue = venueTrim || (rule ? rule.id : fieldRefTrim || 'generic-article');
  const venueSource = venueTrim || rule ? 'user-specified' : 'field-reference';
  const limitSource = rule && rule.pages !== null ? 'official' : 'estimated_budget';
  const floatPlacementSyntax = rule?.id === 'elsevier-cas' ? 'cas_pos_keyval' : 'standard_bracket';

  let preferredSubfigPackage = 'subcaption';
  if (preloaded.has('subfigure') || mainTexPackages.has('subfigure')) preferredSubfigPackage = 'subfigure';
  else if (preloaded.has('subcaption') || mainTexPackages.has('subcaption')) preferredSubfigPackage = 'subcaption';
  else if (preloaded.has('subfig') || mainTexPackages.has('subfig') || rule?.id === 'ieee') preferredSubfigPackage = 'subfig_caption_false';

  const parsedAuthor = parseAuthorInfo(authorAbs);
  const authorInfo = {
    ...parsedAuthor,
    path: parsedAuthor.present && authorAbs ? relPosix(root, authorAbs) : null,
  };
  const templateDummyAuthors = scanDummyTemplateAuthors(texText);

  const profile = {
    venue_id: rule ? rule.id : 'generic-article',
    effective_venue: effectiveVenue,
    venue_source: venueSource,
    limit_source: limitSource,
    detected_from: detectedFrom,
    template_missing: templateMissing,
    main_tex: mainTex ? relPosix(root, mainTex) : null,
    compile_mode: compileMode,
    available_binaries: avail,
    recommended_engine: recommendedEngine,
    bib_backend: usesBiblatex ? (avail.biber || !hasEngine ? 'biber' : 'bibtex') : 'bibtex',
    layout_columns: columns,
    cite_command_style: rule ? rule.cite : 'natbib_citep_citet',
    max_main_pages: rule ? rule.pages : null,
    double_blind: doubleBlind,
    float_placement_syntax: floatPlacementSyntax,
    preferred_subfig_package: preferredSubfigPackage,
    table_caption_position: 'above',
    preloaded_packages: [...preloaded].sort(),
    banned_packages: [...new Set([...BANNED_PACKAGES, ...(rule?.extraBanned || [])])],
    min_table_font_cmd: '\\footnotesize',
    template_files: styleFiles.map((f) => relPosix(root, f)),
    author_info: authorInfo,
    template_dummy_authors: templateDummyAuthors,
    notes,
    generated_at: nowIso(),
  };
  assertSafeOutputTarget(outAbs, path.dirname(outAbs), root, '--out');
  atomicWriteJson(outAbs, profile);

  const statePath = path.join(root, 'work', 'blackboard', 'state.json');
  let stateUpdated = false;
  const st = fs.existsSync(statePath) ? readJsonSafe(statePath) : null;
  if (isPlainObject(st)) {
    st.compile_mode = compileMode;
    st.updated_at = nowIso();
    atomicWriteJson(statePath, st);
    stateUpdated = true;
  }
  return { ok: true, profile, outputPath: outAbs, statePath: stateUpdated ? statePath : null, stateUpdated, errors: [], warnings: templateMissing ? ['template_missing'] : [] };
}

// =============================================================================================
// Subcommand 5: log-audit
// =============================================================================================

function unwrapTexLog(text, width = 79) {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const out = [];
  let buf = '';
  for (const ln of lines) {
    buf += ln;
    if (ln.length === width) continue;
    out.push(buf);
    buf = '';
  }
  if (buf) out.push(buf);
  return out;
}

export function logAudit({
  logPath,
  blgPath,
  maxOverfullPt = 3.0,
  maxPages,
  pdfPath,
  minTableFontPt = 6.2,
  maxLeftAlignDxPt = 1.0,
  maxSideBySideDyPt = 0.5,
  captionAlignmentMode = 'auto',
  strictGeometry = false,
  cwd,
} = {}) {
  const logAbs = resolveInsideWorkspace(logPath, cwd, '--log', { mustExist: true });
  if (!logAbs) throw usageError('log-audit: --log is required');
  const blgAbs = resolveInsideWorkspace(blgPath, cwd, '--blg');
  const pdfInfo = pdfPath
    ? resolveSafePdfInput(pdfPath, path.resolve(cwd || process.cwd()), '--pdf', { allowExternalInput: false })
    : null;
  const threshold = Number.isFinite(Number(maxOverfullPt)) ? Number(maxOverfullPt) : 3.0;
  const pageLimit = maxPages === undefined || maxPages === null || maxPages === '' ? null : Number(maxPages);
  if (pageLimit !== null && !Number.isFinite(pageLimit)) throw usageError('log-audit: --max-pages must be a number');

  const lines = unwrapTexLog(fs.readFileSync(logAbs, 'latin1'));
  const latexErrors = [];
  const undefinedCitations = [];
  const undefinedReferences = [];
  const missingFiles = [];
  const overfullHboxes = [];
  const overfullBelowThreshold = [];
  const overfullVboxes = [];
  const multiplyDefinedLabels = [];
  const floatIssues = [];
  const packageConflicts = [];
  const fontWarnings = [];
  let pageCount = null;
  let undefinedSummary = false;

  for (let i = 0; i < lines.length; i++) {
    const ln = lines[i];
    let m;
    if (ln.startsWith('! ')) {
      let srcLine = null;
      const ctx = [];
      for (let j = i + 1; j < Math.min(lines.length, i + 25); j++) {
        const lm = /^l\.(\d+)\s?(.*)$/.exec(lines[j]);
        if (lm) {
          srcLine = Number(lm[1]);
          ctx.push(lm[2]);
          break;
        }
      }
      latexErrors.push({ message: ln.slice(2).trim(), sourceLine: srcLine, logLine: i + 1, context: ctx.join(' ').trim() });
      if (/Too many unprocessed floats/i.test(ln)) {
        floatIssues.push({ kind: 'too_many_unprocessed_floats', sourceLine: srcLine, logLine: i + 1 });
      }
    } else if ((m = /^(\.?[^\s:]+\.(?:tex|sty|cls|bbl)):(\d+): (.+)$/.exec(ln))) {
      latexErrors.push({ message: m[3].trim(), file: m[1], sourceLine: Number(m[2]), logLine: i + 1, context: '' });
      if (/Too many unprocessed floats/i.test(m[3])) {
        floatIssues.push({ kind: 'too_many_unprocessed_floats', sourceLine: Number(m[2]), logLine: i + 1 });
      }
    } else if (/Too many unprocessed floats/i.test(ln)) {
      latexErrors.push({ message: ln.trim(), sourceLine: null, logLine: i + 1, context: '' });
      floatIssues.push({ kind: 'too_many_unprocessed_floats', sourceLine: null, logLine: i + 1 });
    }
    if ((m = /LaTeX Warning:\s*Float too large for page by ([\d.]+)pt(?: on input line (\d+))?/i.exec(ln))) {
      floatIssues.push({
        kind: 'float_too_large',
        overflowPt: Number(m[1]),
        sourceLine: m[2] ? Number(m[2]) : null,
        logLine: i + 1,
      });
    }
    if ((m = /Package caption Warning:\s*Unsupported document class[^\n]*/i.exec(ln))) {
      packageConflicts.push({ package: 'caption', message: m[0].trim(), logLine: i + 1 });
    }
    if ((m = /LaTeX Font Warning:\s*Font shape [^\n]*?undefined[^\n]*/i.exec(ln))) {
      fontWarnings.push(m[0].trim());
    }
    if ((m = /(?:LaTeX|Package natbib|Package biblatex) Warning: Citation [`']([^']+)' (?:on page (\d+) )?undefined/.exec(ln))) {
      undefinedCitations.push({ key: m[1], page: m[2] ? Number(m[2]) : null, logLine: i + 1 });
    } else if ((m = /LaTeX Warning: Reference [`']([^']+)' on page (\d+) undefined/.exec(ln))) {
      undefinedReferences.push({ label: m[1], page: Number(m[2]), logLine: i + 1 });
    } else if (/There were undefined (references|citations)/.test(ln)) {
      undefinedSummary = true;
    } else if ((m = /LaTeX Warning: Label [`']([^']+)' multiply defined/.exec(ln))) {
      multiplyDefinedLabels.push({ label: m[1], logLine: i + 1 });
    } else if (/There were multiply-defined labels/.test(ln) && multiplyDefinedLabels.length === 0) {
      multiplyDefinedLabels.push({ label: '(summary)', logLine: i + 1 });
    }
    if ((m = /File [`'"]([^`'"]+)['"] not found/.exec(ln)) && !missingFiles.some((x) => x.file === m[1])) {
      missingFiles.push({ file: m[1], logLine: i + 1 });
    }
    if ((m = /Overfull \\hbox \(([\d.]+)pt too wide\)[^\n]*?(?:lines? (\d+)(?:--(\d+))?)?$/.exec(ln))) {
      const item = { widthPt: Number(m[1]), lines: m[2] ? `${m[2]}${m[3] ? `--${m[3]}` : ''}` : null, logLine: i + 1 };
      (item.widthPt > threshold ? overfullHboxes : overfullBelowThreshold).push(item);
    }
    if ((m = /Overfull \\vbox \(([\d.]+)pt too high\)/.exec(ln))) overfullVboxes.push({ heightPt: Number(m[1]), logLine: i + 1 });
    if ((m = /Output written on .*?\((\d+) pages?/.exec(ln))) pageCount = Number(m[1]);
  }
  if (undefinedSummary && undefinedCitations.length === 0 && undefinedReferences.length === 0) {
    undefinedReferences.push({ label: '(summary) There were undefined references', page: null, logLine: null });
  }

  const blgErrors = [];
  const blgWarnings = [];
  if (blgAbs && fs.existsSync(blgAbs)) {
    const blines = fs.readFileSync(blgAbs, 'latin1').replace(/\r\n?/g, '\n').split('\n');
    blines.forEach((ln, idx) => {
      let m;
      if ((m = /I didn't find a database entry for ["']([^"']+)["']/.exec(ln))) blgErrors.push({ message: `missing database entry "${m[1]}"`, line: idx + 1 });
      else if (/Repeated entry/i.test(ln)) blgErrors.push({ message: ln.trim(), line: idx + 1 });
      else if (/I was expecting|syntax error|I'm skipping whatever remains/i.test(ln)) blgErrors.push({ message: ln.trim(), line: idx + 1 });
      else if ((m = /\(There (?:was|were) (\d+) error messages?\)/.exec(ln)) && Number(m[1]) > 0) blgErrors.push({ message: ln.trim(), line: idx + 1 });
      else if (/^\s*(?:\[\d+\]\s*)?(?:Biber\s+)?ERROR\s*-/i.test(ln) || /^ERROR - /.test(ln)) blgErrors.push({ message: ln.trim(), line: idx + 1 });
      else if (/Warning--empty (journal|booktitle|year|author|title)/i.test(ln)) blgWarnings.push({ message: ln.trim(), line: idx + 1 });
      else if (/Warning--|WARN - /i.test(ln)) blgWarnings.push({ message: ln.trim(), line: idx + 1 });
    });
  } else if (blgAbs) {
    // Missing .blg is not fatal (e.g. no bibliography run yet)
  }

  const errors = [];
  const warnings = [];
  for (const e of latexErrors) errors.push(`LaTeX error${e.sourceLine ? ` (l.${e.sourceLine})` : ''}: ${e.message}`);
  for (const fi of floatIssues) {
    if (fi.kind === 'float_too_large') {
      errors.push(`Float too large for page by ${fi.overflowPt}pt${fi.sourceLine ? ` (l.${fi.sourceLine})` : ''}`);
    }
  }
  for (const pc of packageConflicts) errors.push(`Package conflict (${pc.package}): ${pc.message}`);
  for (const c of undefinedCitations) errors.push(`Undefined citation "${c.key}"${c.page ? ` on page ${c.page}` : ''} (renders as [?])`);
  for (const r of undefinedReferences) errors.push(`Undefined reference "${r.label}"${r.page ? ` on page ${r.page}` : ''} (renders as ??)`);
  for (const f of missingFiles) errors.push(`Missing file "${f.file}"`);
  for (const o of overfullHboxes) errors.push(`Overfull \\hbox ${o.widthPt}pt > ${threshold}pt${o.lines ? ` at lines ${o.lines}` : ''}`);
  for (const b of blgErrors) errors.push(`BibTeX/Biber: ${b.message}`);
  let pageBudgetExceeded = false;
  if (pageLimit !== null && pageCount !== null && pageCount > pageLimit) {
    pageBudgetExceeded = true;
    errors.push(`Page budget exceeded: ${pageCount} pages > --max-pages ${pageLimit} (file a layout-capacity diagnosis ticket)`);
  }
  for (const o of overfullBelowThreshold) warnings.push(`Overfull \\hbox ${o.widthPt}pt (<= ${threshold}pt)${o.lines ? ` at lines ${o.lines}` : ''}`);
  for (const v of overfullVboxes) warnings.push(`Overfull \\vbox ${v.heightPt}pt too high`);
  for (const l of multiplyDefinedLabels) warnings.push(`Multiply-defined label "${l.label}"`);
  for (const fw of fontWarnings) warnings.push(fw);
  for (const b of blgWarnings) warnings.push(`BibTeX: ${b.message}`);
  if (pageCount === null) warnings.push('No "Output written on ... (N pages)" line found (compilation may have aborted).');

  let pdfGeometry = null;
  if (pdfInfo) {
    pdfGeometry = callSubmoduleSafe(() =>
      inspectPdfPhysicalGeometry(fs.readFileSync(pdfInfo.realPath), {
        minTableFontPt: Number.isFinite(Number(minTableFontPt)) ? Number(minTableFontPt) : 6.2,
        maxLeftAlignDxPt: Number.isFinite(Number(maxLeftAlignDxPt)) ? Number(maxLeftAlignDxPt) : 1.0,
        maxSideBySideDyPt: Number.isFinite(Number(maxSideBySideDyPt)) ? Number(maxSideBySideDyPt) : 0.5,
        captionAlignmentMode: captionAlignmentMode || 'auto',
      })
    );
    for (const gw of pdfGeometry.warnings) warnings.push(`PDF geometry: ${gw}`);
    for (const ge of pdfGeometry.errors) {
      if (strictGeometry) errors.push(`PDF geometry: ${ge}`);
      else warnings.push(`PDF geometry: ${ge}`);
    }
  }

  return {
    ok: errors.length === 0,
    pageCount,
    maxPages: pageLimit,
    pageBudgetExceeded,
    maxOverfullPt: threshold,
    pdfGeometry,
    latexErrors,
    floatIssues,
    packageConflicts,
    undefinedCitations,
    undefinedReferences,
    missingFiles,
    overfullHboxes,
    overfullVboxes,
    multiplyDefinedLabels,
    blgErrors,
    blgWarnings,
    errors,
    warnings,
  };
}

// =============================================================================================
// Subcommand 6: manuscript-lint
// =============================================================================================

export const AI_SLOP_PHRASES = Object.freeze([
  'delve into', 'delves into', 'delving into', 'testament to', 'a tapestry of', 'rich tapestry', 'pivotal role',
  'underscores the importance', 'in the realm of', 'comprehensive landscape', 'intricate interplay',
  'meticulously crafted', 'groundbreaking', 'paradigm-shifting',
]);
export const AI_TIC_PHRASES = Object.freeze(['it is worth noting that', 'notably,']);
export const REVISION_PATCH_PHRASES = Object.freeze([
  'as pointed out by the reviewer', 'as pointed out by reviewer', 'in response to the reviewer', 'in response to reviewer',
  'we have added a paragraph', 'we added a paragraph', 'to address the concern of', 'as suggested by the reviewer',
  'as requested by the reviewer', 'we thank the reviewer', 'in the revised manuscript', 'in this revised version',
  'as suggested by reviewer', 'as requested by reviewer', 'as recommended by the reviewer', 'as recommended by reviewer',
  'following the reviewer', 'following reviewer', 'to address the reviewer', 'to address reviewer',
  'in response to the editor', 'in response to the associate editor', 'in response to the area chair',
  'as suggested by the editor', 'as requested by the editor', 'as suggested by the associate editor', 'as requested by the associate editor',
  'as suggested by the advisor', 'as requested by the advisor', 'as recommended by the advisor',
  'we thank the anonymous reviewer', 'we thank the reviewers', 'we thank reviewer', 'we thank the editor', 'we thank the associate editor',
  'compared with the previous submission', 'compared with the initial submission', 'compared with the earlier version',
  'newly added in section', 'we have revised section', 'we have updated section',
]);
const NUMBERED_REVIEWER_PATCH_RE =
  /\b(?:(?:as[ \t\n]{1,4})?(?:reviewer[ \t]{0,4}#?\d+|the[ \t\n]{1,4}associate[ \t\n]{1,4}editor|associate[ \t\n]{1,4}editor|area[ \t\n]{1,4}chair|(?:our|the)[ \t\n]{1,4}advisor)[ \t\n]{1,4}(?:suggested|requested|recommended|pointed[ \t\n]{1,4}out|asked|noted)|(?:per|following|addressing)[ \t\n]{1,4}(?:reviewer[ \t]{0,4}#?\d+|the[ \t\n]{1,4}associate[ \t\n]{1,4}editor|(?:our|the)[ \t\n]{1,4}advisor))\b/gi;

function phraseRegex(phrase, flags = 'gi') {
  const body = escapeRe(phrase).replace(/\s+/g, '\\s+');
  const lead = /^[A-Za-z0-9]/.test(phrase) ? '(?<![A-Za-z0-9])' : '';
  const tail = /[A-Za-z0-9]$/.test(phrase) ? '(?![A-Za-z0-9])' : '';
  return new RegExp(`${lead}${body}${tail}`, flags);
}

const phraseRegexCache = new Map();
function cachedPhraseRegex(phrase, flags = 'gi') {
  const key = `${flags}:${phrase}`;
  let re = phraseRegexCache.get(key);
  if (!re) {
    re = phraseRegex(phrase, flags);
    if (phraseRegexCache.size >= 512) phraseRegexCache.delete(phraseRegexCache.keys().next().value);
    phraseRegexCache.set(key, re);
  }
  return new RegExp(re.source, re.flags);
}

function compilePhraseGroupRegex(phrases, flags = 'gi') {
  const sorted = [...phrases].sort((a, b) => b.length - a.length);
  const parts = sorted.map((ph) => {
    const body = escapeRe(ph).replace(/\s+/g, '[ \\t\\n]+');
    const lead = /^[A-Za-z0-9]/.test(ph) ? '(?<![A-Za-z0-9])' : '';
    const tail = /[A-Za-z0-9]$/.test(ph) ? '(?![A-Za-z0-9])' : '';
    return `${lead}${body}${tail}`;
  });
  return new RegExp(`(?:${parts.join('|')})`, flags);
}

const phraseGroupRegexCache = new WeakMap();
function findPhrases(text, phrases, lineOf) {
  if (!text || !phrases || phrases.length === 0) return [];
  let fastGroupRe = phraseGroupRegexCache.get(phrases);
  if (!fastGroupRe) {
    fastGroupRe = compilePhraseGroupRegex(phrases, 'i');
    if (typeof phrases === 'object') phraseGroupRegexCache.set(phrases, fastGroupRe);
  }
  if (!fastGroupRe.test(text)) return [];
  const hits = [];
  for (const ph of phrases) {
    for (const m of text.matchAll(cachedPhraseRegex(ph, 'gi'))) hits.push({ phrase: ph, line: lineOf(m.index), match: m[0] });
  }
  return hits;
}

/** Collects numeric whitelist strings from frozen-metrics.json. */
function buildMetricWhitelist(fm) {
  const nums = new Set();
  const pctNums = new Set();
  const ppMetrics = [];
  const addNum = (v, set = nums) => {
    const n = Number(String(v).replace(/^\+/, ''));
    if (!Number.isFinite(n)) return;
    set.add(String(n));
    for (const d of [0, 1, 2, 3]) set.add(String(Number(n.toFixed(d))));
  };
  const numsIn = (s) => String(s ?? '').match(/\d+(?:\.\d+)?/g) || [];
  const metrics = Array.isArray(fm?.metrics) ? fm.metrics : isPlainObject(fm?.metrics) ? Object.values(fm.metrics) : [];
  for (const mt of metrics) {
    if (!isPlainObject(mt)) continue;
    const strs = [];
    if (mt.value !== undefined) {
      addNum(mt.value);
      strs.push(String(mt.value));
    }
    if (mt.std !== undefined) addNum(mt.std);
    for (const s of Array.isArray(mt.allowed_strings) ? mt.allowed_strings : []) {
      for (const n of numsIn(s)) addNum(n);
      strs.push(String(s));
    }
    const unit = String(mt.unit || '').toLowerCase();
    if (unit === 'pp') ppMetrics.push({ id: mt.metric_id || '', strings: [...new Set(strs.flatMap((s) => numsIn(s).filter((x) => x.includes('.'))))] });
    if (unit === '%') {
      for (const s of strs) for (const n of numsIn(s)) pctNums.add(String(Number(n)));
    }
  }
  for (const hp of Array.isArray(fm?.hyperparameters) ? fm.hyperparameters : []) {
    if (!isPlainObject(hp)) continue;
    for (const s of [hp.value_string, hp.value, ...(Array.isArray(hp.alt_strings) ? hp.alt_strings : [])]) for (const n of numsIn(s)) addNum(n);
  }
  return { nums, ppMetrics, pctNums };
}

const DISPLAY_MATH_RE = /\\begin\{(equation|align|gather|multline|eqnarray|displaymath|flalign|alignat)\*?\}[\s\S]*?\\end\{\1\*?\}|\\\[[\s\S]*?\\\]|\$\$[\s\S]*?\$\$/g;
const NON_METRIC_COMMANDS_RE =
  /\\(?:cite[a-zA-Z]*|Cite[a-zA-Z]*|supercites?|smartcites?|parencites?|textcites?|autocites?|footcites?|Supercites?|Smartcites?|Parencites?|Textcites?|Autocites?|Footcites?|nocite|ref|eqref|autoref|cref|Cref|pageref|label|url|href|input|include|subfile|bibliography|bibliographystyle|documentclass|usepackage|RequirePackage|includegraphics|vspace|hspace|setlength|addtolength|resizebox|scalebox|renewcommand|newcommand|setcounter|captionsetup|definecolor|color|textcolor)\*?\s*(?:\[[^\]]*\]\s*)*(?:\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\}\s*){0,3}/g;
const UNIT_NUMBER_RE = /(?<![0-9.])(?:\d+(?:\.\d+)?|\.\d+)[ \t]{0,8}(?:(?:pt|mm|cm|in|em|ex|bp|sp|pc|mu)\b|\\(?:textwidth|linewidth|columnwidth|textheight|paperwidth|hsize|baselineskip|tabcolsep|arraystretch)\b)/g;
const STRUCT_REF_RE = /(?:Sections?|Sec\.|Eqs?\.|Equations?|Tables?|Tab\.|Figs?\.|Figures?|Appendix|App\.|Theorems?|Lemmas?|Corollary|Proposition|Algorithms?|Definitions?|Steps?|Lines?|Chapters?|Parts?)(?:[ \t]{0,8}~[ \t]{0,8}|[ \t]{0,8})\(?[A-Z]?\d+(?:\.\d+)+\)?/gi;
const VERSION_RE = /\bv\d+(?:\.\d+)+\b|(?:Python|PyTorch|CUDA|cuDNN|TensorFlow|JAX|torch|Ubuntu|GCC|version|Version|Release)(?:[ \t]{0,8}~[ \t]{0,8}|[ \t]{0,8})v?\d+(?:\.\d+)+|\b\d{4}\.\d{4,5}(?:v\d+)?\b|\b\d+\.\d+\.\d+(?:\.\d+)*\b/g;

function cleanForNumbers(stripped) {
  return stripped
    .replace(/\\begin\{tabular\*?\}\s*(?:\{[^}]*\}\s*)?\{[^}]*\}/g, blank)
    .replace(DISPLAY_MATH_RE, blank)
    .replace(NON_METRIC_COMMANDS_RE, blank)
    .replace(UNIT_NUMBER_RE, blank)
    .replace(STRUCT_REF_RE, blank)
    .replace(VERSION_RE, blank);
}

/** Text-only rendering of LaTeX for prose n-gram matching (keeps newlines). */
function texToProse(stripped) {
  return stripped
    .replace(DISPLAY_MATH_RE, blank)
    .replace(/\$[^$\n]*\$/g, (m) => blank(m))
    .replace(/\\(?:cite[a-zA-Z]*|Cite[a-zA-Z]*|supercites?|smartcites?|parencites?|textcites?|autocites?|footcites?|Supercites?|Smartcites?|Parencites?|Textcites?|Autocites?|Footcites?|nocite|ref|eqref|autoref|cref|Cref|label|url|href|includegraphics|input|include|subfile|bibliography(?:style)?|usepackage|documentclass)\*?\s*(?:\[[^\]]*\])*\{[^}]*\}/g, blank)
    .replace(/\\begin\{[^}]*\}|\\end\{[^}]*\}/g, blank)
    .replace(/\\[A-Za-z]+\*?/g, (m) => blank(m))
    .replace(/[{}[\]~\\]/g, ' ');
}

function trimRightSpacesLinear(line) {
  const s = String(line || '');
  let end = s.length;
  while (end > 0) {
    const ch = s.charCodeAt(end - 1);
    if (ch === 32 || ch === 9) end--;
    else break;
  }
  return end === s.length ? s : s.slice(0, end);
}

function mdToProse(md) {
  let t = md.replace(/\r\n?/g, '\n');
  const refHead = /^\s{0,3}#{1,6}\s*(?:\d+[.\s]*)?(?:references|bibliography|参考文献)\b.*$/im.exec(t) || /^\s*\*\*(?:references|bibliography)\*\*\s*$/im.exec(t);
  if (refHead) t = t.slice(0, refHead.index);
  t = applyBlankRanges(t, collectMarkdownFenceRanges(t));
  return t
    .replace(/\$\$[\s\S]*?\$\$/g, blank)
    .replace(/\$[^$\n]*\$/g, blank)
    .replace(/!\[[^\[\]\n]*\]\([^()\n]*\)/g, blank)
    .replace(/\[([^\[\]\n]*)\]\([^()\n]*\)/g, '$1')
    .replace(/<[^<>\n]+>/g, blank);
}

const BREAK_TOKEN = '\u2063';
const WORD_RE = new RegExp(`[a-z0-9]+(?:'[a-z]+)?|${BREAK_TOKEN}`, 'g');
const HASH_MOD = 67108859; // prime < 2^26: keeps (hash * base) and (word * pow) inside 2^53
const HASH_BASE = 131071;
const NGRAM = 10;
const HAN_NGRAM = 18;

function wordHash(w) {
  let h = 0x811c9dc5;
  for (let i = 0; i < w.length; i++) {
    h ^= w.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h % HASH_MOD;
}

function tokenize(prose) {
  const lower = prose.toLowerCase();
  const toks = [];
  for (const m of lower.matchAll(WORD_RE)) toks.push({ w: m[0], pos: m.index });
  return toks;
}

/** Rolling polynomial hash over word windows: yields `{ start, hash }` for windows free of break tokens. */
function* rollingWindows(toks, n = NGRAM) {
  let pow = 1;
  for (let i = 1; i < n; i++) pow = (pow * HASH_BASE) % HASH_MOD;
  let h = 0;
  let validRun = 0;
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    if (t.w === BREAK_TOKEN) {
      h = 0;
      validRun = 0;
      continue;
    }
    const wh = t.h ?? (t.h = wordHash(t.w));
    if (validRun >= n) {
      const old = toks[i - n].h;
      h = (h - ((old * pow) % HASH_MOD) + HASH_MOD) % HASH_MOD;
    }
    h = (h * HASH_BASE + wh) % HASH_MOD;
    validRun++;
    if (validRun >= n) yield { start: i - n + 1, hash: h };
  }
}

function buildExemplarIndex(exemplarFiles, allowedPhrases, rootForRel) {
  const allowRes = allowedPhrases.filter((p) => typeof p === 'string' && p.trim()).map((p) => phraseRegex(p.trim()));
  const index = new Map();
  const docs = [];
  const han = new Map();
  for (const item of exemplarFiles) {
    const fPath = typeof item === 'string' ? item : item.realPath || item.abs;
    const rawContent = typeof item === 'string' ? readText(item) : typeof item.text === 'string' ? item.text : readText(fPath);
    let prose = mdToProse(rawContent);
    for (const re of allowRes) prose = prose.replace(re, ` ${BREAK_TOKEN} `);
    const toks = tokenize(prose);
    const di = docs.length;
    docs.push({ file: relPosix(rootForRel, fPath), toks });
    for (const { start, hash } of rollingWindows(toks)) {
      const arr = index.get(hash);
      if (arr) {
        if (arr.length < 16) arr.push({ di, start });
      } else index.set(hash, [{ di, start }]);
    }
    for (const run of prose.match(/[\u4e00-\u9fff]{18,}/g) || []) {
      for (let i = 0; i + HAN_NGRAM <= run.length; i++) {
        const sub = run.slice(i, i + HAN_NGRAM);
        if (!han.has(sub)) han.set(sub, di);
      }
    }
  }
  return { index, docs, han };
}

function sameWindow(a, ai, b, bi, n = NGRAM) {
  for (let k = 0; k < n; k++) if (!a[ai + k] || !b[bi + k] || a[ai + k].w !== b[bi + k].w) return false;
  return true;
}

function findNgramOverlaps(prose, lineOf, relFile, ex, limit = 50) {
  const toks = tokenize(prose);
  const hits = [];
  let lastEnd = -1;
  let lastDoc = -1;
  for (const { start, hash } of rollingWindows(toks)) {
    const cands = ex.index.get(hash);
    if (!cands) continue;
    const c = cands.find((cand) => sameWindow(toks, start, ex.docs[cand.di].toks, cand.start));
    if (!c) continue;
    if (start <= lastEnd && c.di === lastDoc && hits.length) {
      const h = hits[hits.length - 1];
      h.words = start + NGRAM - h._start;
      lastEnd = start + NGRAM - 1;
      continue;
    }
    if (hits.length >= limit) break;
    hits.push({ file: relFile, line: lineOf(toks[start].pos), exemplar: ex.docs[c.di].file, words: NGRAM, _start: start });
    lastEnd = start + NGRAM - 1;
    lastDoc = c.di;
  }
  for (const h of hits) {
    h.excerpt = toks
      .slice(h._start, h._start + Math.min(h.words, 30))
      .map((t) => t.w)
      .join(' ');
    delete h._start;
  }
  // Chinese >= 18 consecutive Han characters
  if (ex.han.size) {
    for (const m of prose.matchAll(/[\u4e00-\u9fff]{18,}/g)) {
      const run = m[0];
      for (let i = 0; i + HAN_NGRAM <= run.length; i++) {
        const sub = run.slice(i, i + HAN_NGRAM);
        if (ex.han.has(sub)) {
          hits.push({ file: relFile, line: lineOf(m.index + i), exemplar: ex.docs[ex.han.get(sub)].file, chars: HAN_NGRAM, excerpt: sub });
          break;
        }
      }
      if (hits.length >= limit) break;
    }
  }
  return hits;
}

/** Personal home-path detector built by concatenation so this file itself stays free of literal home paths. */
export const PERSONAL_PATH_RE = new RegExp('(?:[A-Za-z]:\\\\{1,2}' + 'Users\\\\{1,2}[^\\\\"\\s{}]+|/' + 'Users/[^/"\\s{}]+/|/' + 'home/[^/"\\s{}]+/)', 'g');
const REPO_LINK_RE = /(?:https?:\/\/)?(?:www\.)?(?:github\.com\/(?!anonymous)[A-Za-z0-9_.-]+|gitlab\.com\/[A-Za-z0-9_.-]+|huggingface\.co\/(?!anonymous)[A-Za-z0-9_.-]+|bitbucket\.org\/[A-Za-z0-9_.-]+)/gi;

function balancedArgs(text, cmdRe) {
  const out = [];
  for (const m of text.matchAll(cmdRe)) {
    const open = m.index + m[0].length - 1;
    const end = readBalanced(text, open);
    if (end > 0) out.push({ index: m.index, body: text.slice(open + 1, end - 1) });
  }
  return out;
}

function scanAnonymity(raw, lineOf, relFile, authorTerms) {
  const leaks = [];
  const lines = raw.split('\n');
  const inComment = (idx) => {
    const ln = lineOf(idx);
    const lineText = lines[ln - 1] || '';
    const lineStart = raw.lastIndexOf('\n', idx - 1) + 1;
    const col = idx - lineStart;
    const cut = stripTexComments(lineText).length;
    return col >= cut;
  };
  const push = (kind, idx, match) => leaks.push({ file: relFile, line: lineOf(idx), kind, match: String(match).slice(0, 160), inComment: inComment(idx) });
  for (const m of raw.matchAll(PERSONAL_PATH_RE)) push('personal_path', m.index, m[0]);
  for (const m of raw.matchAll(REPO_LINK_RE)) push('non_anonymous_repo_link', m.index, m[0]);
  for (const a of balancedArgs(raw, /\\thanks\s*\{/g)) {
    if (/grant|fund|support|award|nsf|nsfc|project\s*(?:no|number)/i.test(a.body)) push('thanks_grant', a.index, a.body);
  }
  for (const a of balancedArgs(raw, /\\author\s*(?:\[[^\]]*\])?\s*\{/g)) {
    const txt = a.body.replace(/\\[A-Za-z]+/g, ' ').replace(/[{}\\]/g, ' ').trim();
    if (txt && !/anonymous/i.test(a.body)) push('non_anonymous_author', a.index, a.body);
  }
  for (const a of balancedArgs(raw, /\\(?:email|affiliation|institution)\s*\{/g)) {
    if (a.body.trim() && !/anonymous/i.test(a.body)) push('identity_field', a.index, a.body);
  }
  for (const term of authorTerms) {
    for (const m of raw.matchAll(cachedPhraseRegex(term, 'gi'))) push('author_term', m.index, m[0]);
  }
  return leaks;
}

// ---------------------------------------------------------------------------------------------
// v1.2.0 Flow 2: Zero-offset buildProseView, \authorcheck masking, Acronym FSM, D1-D5, M1-M7, T1-T10
// ---------------------------------------------------------------------------------------------

function applyBlankRanges(src, ranges) {
  if (!ranges.length) return src;
  const valid = ranges
    .map(([s, e]) => [Math.max(0, s), Math.min(src.length, e)])
    .filter(([s, e]) => e > s)
    .sort((a, b) => a[0] - b[0] || b[1] - a[1]);
  if (!valid.length) return src;
  const merged = [valid[0]];
  for (let i = 1; i < valid.length; i++) {
    const prev = merged[merged.length - 1];
    const cur = valid[i];
    if (cur[0] <= prev[1]) {
      if (cur[1] > prev[1]) prev[1] = cur[1];
    } else {
      merged.push(cur);
    }
  }
  let out = '';
  let cursor = 0;
  for (const [s, e] of merged) {
    if (s > cursor) out += src.slice(cursor, s);
    out += blank(src.slice(s, e));
    cursor = e;
  }
  if (cursor < src.length) out += src.slice(cursor);
  return out;
}

function buildBracketMatchMap(text) {
  const n = text.length;
  const braceCloseEnd = new Int32Array(n).fill(-1);
  const bracketCloseEnd = new Int32Array(n).fill(-1);
  const braceStack = [];
  const bracketStack = [];
  for (let i = 0; i < n; i++) {
    const c = text.charCodeAt(i);
    if (c === 92) {
      i++;
      continue;
    }
    if (c === 123) {
      braceStack.push(i);
    } else if (c === 125) {
      if (braceStack.length > 0) braceCloseEnd[braceStack.pop()] = i + 1;
    } else if (c === 91) {
      bracketStack.push(i);
    } else if (c === 93) {
      if (bracketStack.length > 0) bracketCloseEnd[bracketStack.pop()] = i + 1;
    }
  }
  return { braceCloseEnd, bracketCloseEnd };
}

const AUTHORCHECK_MACRO_DEF_RE =
  /\\(?:providecommand|newcommand|renewcommand|DeclareRobustCommand)\*?\s*(?:\{\s*\\authorcheck\s*\}|\\authorcheck)(?![A-Za-z])\s*(?:\[\d+\]\s*)*(?:\[[^\]]*\]\s*)*\{|\\def\s*\\authorcheck[^{;\n]*\{/g;
const AUTHORCHECK_XPARSE_DEF_RE =
  /\\(?:New|Renew|Provide|Declare)DocumentCommand\s*(?:\{\s*\\authorcheck\s*\}|\\authorcheck)(?![A-Za-z])/g;

/**
 * Masks `\DeclareRobustCommand{\authorcheck}...`, `\providecommand{\authorcheck}...`, `\renewcommand{\authorcheck}...`,
 * and `xparse` `\NewDocumentCommand{\authorcheck}...` macro definitions, extracts all `\authorcheck{...}` occurrences
 * with exact 1-based line numbers in strict O(N) time, and returns `masked` with `\authorcheck{...}` replaced by whitespace (preserving every `\n`).
 */
function extractAuthorChecksAndMask(stripped, lineOf, relFile, { isMarkdown = false } = {}) {
  let baseInput = stripped;
  if (isMarkdown) {
    const mdCodeRanges = [...collectMarkdownFenceRanges(stripped)];
    for (const im of stripped.matchAll(/`[^`\n]+`/g)) {
      mdCodeRanges.push([im.index, im.index + im[0].length]);
    }
    baseInput = applyBlankRanges(stripped, mdCodeRanges);
  }
  const { braceCloseEnd } = buildBracketMatchMap(baseInput);
  const defRanges = [];
  for (const m of baseInput.matchAll(AUTHORCHECK_MACRO_DEF_RE)) {
    const open = m.index + m[0].length - 1;
    const end = braceCloseEnd[open];
    if (end > open) defRanges.push([m.index, end]);
  }
  for (const m of baseInput.matchAll(AUTHORCHECK_XPARSE_DEF_RE)) {
    let cur = m.index + m[0].length;
    while (cur < baseInput.length && /\s/.test(baseInput[cur])) cur++;
    if (baseInput[cur] !== '{') continue;
    const argSpecEnd = braceCloseEnd[cur];
    if (argSpecEnd <= cur) continue;
    cur = argSpecEnd;
    while (cur < baseInput.length && /\s/.test(baseInput[cur])) cur++;
    if (baseInput[cur] !== '{') continue;
    const bodyEnd = braceCloseEnd[cur];
    if (bodyEnd > cur) defRanges.push([m.index, bodyEnd]);
  }
  const withoutDefs = applyBlankRanges(baseInput, defRanges);

  const checks = [];
  const checkRanges = [];
  const callRe = /\\authorcheck[ \t]*\{/g;
  for (const m of withoutDefs.matchAll(callRe)) {
    const open = m.index + m[0].length - 1;
    const end = braceCloseEnd[open];
    if (end < 0) continue;
    const content = withoutDefs.slice(open + 1, end - 1).replace(/\s+/g, ' ').trim();
    checks.push({
      file: relFile,
      line: lineOf(m.index),
      content,
    });
    checkRanges.push([m.index, end]);
  }
  const masked = applyBlankRanges(withoutDefs, checkRanges);
  return { checks, masked, withoutDefs };
}

function collectMarkdownFenceRanges(src) {
  const text = String(src || '');
  const ranges = [];
  let lineStart = 0;
  let inFence = false;
  let fenceOpen = 0;
  let fenceChar = '';
  let fenceLen = 0;

  while (lineStart <= text.length) {
    const nl = text.indexOf('\n', lineStart);
    const lineEnd = nl >= 0 ? nl : text.length;
    const line = text.slice(lineStart, lineEnd);
    const fm = /^[ \t]{0,3}(`{3,}|~{3,})(.*)$/.exec(line);
    if (!inFence) {
      if (fm) {
        const rest = fm[2] || '';
        // Single-line ``` inline fence ``` vs multi-line fenced block
        const sameLineClose = fm[1][0] === '`' ? rest.indexOf(fm[1]) : -1;
        if (sameLineClose >= 0) {
          ranges.push([lineStart, lineEnd]);
        } else {
          inFence = true;
          fenceOpen = lineStart;
          fenceChar = fm[1][0];
          fenceLen = fm[1].length;
        }
      }
    } else if (fm && fm[1][0] === fenceChar && fm[1].length >= fenceLen && /^[ \t]*$/.test(fm[2] || '')) {
      ranges.push([fenceOpen, lineEnd]);
      inFence = false;
    }
    if (nl < 0) break;
    lineStart = nl + 1;
  }
  if (inFence) ranges.push([fenceOpen, text.length]);
  return ranges;
}

function collectMarkdownAntiPatternExemptRanges(src) {
  const text = String(src || '');
  const ranges = [];
  const openRe = /<!--\s*lint-exempt-anti-pattern\s*-->/gi;
  const closeRe = /<!--\s*\/lint-exempt-anti-pattern\s*-->/gi;
  let om;
  while ((om = openRe.exec(text)) !== null) {
    closeRe.lastIndex = om.index + om[0].length;
    const cm = closeRe.exec(text);
    if (!cm) {
      ranges.push([om.index, text.length]);
      break;
    }
    const end = cm.index + cm[0].length;
    ranges.push([om.index, end]);
    openRe.lastIndex = end;
  }
  return ranges;
}

function collectMarkdownFenceAndExemptRanges(src) {
  return [...collectMarkdownFenceRanges(src), ...collectMarkdownAntiPatternExemptRanges(src)];
}

function mdToProsePreserveOffsets(md) {
  const t = String(md || '');
  const ranges = [...collectMarkdownFenceRanges(t)];
  const refHead =
    /^\s{0,3}#{1,6}\s*(?:\d+[.\s]*)?(?:references|bibliography|参考文献)\b.*$/im.exec(t) ||
    /^\s*\*\*(?:references|bibliography)\*\*\s*$/im.exec(t);
  if (refHead) ranges.push([refHead.index, t.length]);
  for (const m of t.matchAll(/\$\$[\s\S]*?\$\$|(?<!\\)\$[^$\n]*?(?<!\\)\$|`[^`\n]+`|!\[[^\[\]\n]*\]\([^()\n]*\)|<[^<>\n]+>/g)) {
    ranges.push([m.index, m.index + m[0].length]);
  }
  for (const m of t.matchAll(/\[([^\[\]\n]*)\]\(([^()\n]*)\)/g)) {
    // Blank '[' and '](url)' while keeping link label characters at exact positions
    ranges.push([m.index, m.index + 1]);
    ranges.push([m.index + 1 + m[1].length, m.index + m[0].length]);
  }
  return applyBlankRanges(t, ranges);
}

function collectEnvironmentRanges(text, envNames) {
  const ranges = [];
  const pat = envNames.map((e) => escapeRe(e)).join('|');
  const beginRe = new RegExp(`\\\\begin\\{(${pat})\\}`, 'g');
  let m;
  while ((m = beginRe.exec(text)) !== null) {
    const env = m[1];
    const endTag = `\\end{${env}}`;
    const endIdx = text.indexOf(endTag, m.index + m[0].length);
    if (endIdx >= 0) {
      const stop = endIdx + endTag.length;
      ranges.push([m.index, stop]);
      beginRe.lastIndex = stop;
    }
  }
  return ranges;
}

function collectCommandArgRanges(text, cmdRe, { maxOpt = 2, braceCount = 1 } = {}) {
  const ranges = [];
  for (const m of text.matchAll(cmdRe)) {
    let pos = m.index + m[0].length;
    pos = skipOptionalBrackets(text, pos, maxOpt);
    let lastEnd = pos;
    let matchedBraces = 0;
    for (let b = 0; b < braceCount; b++) {
      const ws = skipSpacesInline(text, pos);
      if (text[ws] !== '{') break;
      const bEnd = readBalanced(text, ws, '{', '}');
      if (bEnd < 0) break;
      pos = bEnd;
      lastEnd = bEnd;
      matchedBraces++;
      if (b === 0 && maxOpt > 0) pos = skipOptionalBrackets(text, pos, maxOpt);
    }
    if (matchedBraces > 0 || braceCount === 0) {
      ranges.push([m.index, lastEnd]);
    }
  }
  return ranges;
}

const PROSE_MASK_ENVS = [
  'equation', 'equation*', 'align', 'align*', 'gather', 'gather*', 'multline', 'multline*',
  'eqnarray', 'eqnarray*', 'displaymath', 'flalign', 'flalign*', 'alignat', 'alignat*',
  'verbatim', 'lstlisting', 'minted', 'algorithm', 'algorithm*', 'algorithmic', 'algorithm2e',
  'tabular', 'tabular*', 'tabularx', 'longtable', 'array',
];

const PROSE_PREAMBLE_AND_META_CMD_RE =
  /\\(?:documentclass|usepackage|RequirePackage|DeclareMathOperator|bibliographystyle|bibliography|addbibresource|input|include|subfile|includegraphics|captionsetup|hypersetup|geometry|setcounter|setlength|addtolength|vspace|hspace|section|subsection|subsubsection|paragraph|subparagraph|chapter|part|title|subtitle|author|affiliation|institute|institution|address|email|thanks|keywords|texttt|ref|eqref|cref|Cref|autoref|pageref|nameref|subref|label|url|nolinkurl)\*?(?![A-Za-z])/g;

const PROSE_MACRO_DEF_CMD_RE =
  /\\(?:newcommand|renewcommand|providecommand|DeclareRobustCommand)\*?(?![A-Za-z])/g;

/**
 * Builds a zero-line-offset narrative prose view (`arch.md §8.2.6`), masking math, code/algorithms,
 * table bodies, preamble declarations, section headings, citations, cross-references, and URLs/paths
 * while preserving every `\n` at its exact character index.
 */
export function buildProseView(strippedWithoutAuthorcheck) {
  const src = String(strippedWithoutAuthorcheck || '');
  const ranges = [];

  // Mask preamble before \begin{document} and tail after \end{document} when present
  const beginDoc = /\\begin\{document\}/.exec(src);
  if (beginDoc) ranges.push([0, beginDoc.index + beginDoc[0].length]);
  const endDoc = /\\end\{document\}/.exec(src);
  if (endDoc) ranges.push([endDoc.index, src.length]);

  // 1, 3, 4: Display math, verbatim/code/algorithm, and tabular/array environments
  ranges.push(...collectEnvironmentRanges(src, PROSE_MASK_ENVS));
  for (const m of src.matchAll(/\\\[[\s\S]*?\\\]|\$\$[\s\S]*?\$\$/g)) {
    ranges.push([m.index, m.index + m[0].length]);
  }

  // 2: Inline math ($...$ and \(...\)) and \verb|...|
  for (const m of src.matchAll(/(?<!\\)\$[^$\n]*?(?<!\\)\$|\\\([^\n]*?\\\)/g)) {
    ranges.push([m.index, m.index + m[0].length]);
  }
  for (const m of src.matchAll(/\\verb\*?([^A-Za-z0-9\s\n])[^\n]*?\1/g)) {
    ranges.push([m.index, m.index + m[0].length]);
  }

  // 5: Preamble, headings, citations, refs, labels, URLs, graphics, macro definitions
  ranges.push(...collectCommandArgRanges(src, PROSE_PREAMBLE_AND_META_CMD_RE, { maxOpt: 2, braceCount: 1 }));
  ranges.push(...collectCommandArgRanges(src, PROSE_MACRO_DEF_CMD_RE, { maxOpt: 2, braceCount: 2 }));
  ranges.push(...collectCommandArgRanges(src, /\\href(?![A-Za-z])/g, { maxOpt: 1, braceCount: 2 }));
  for (const occ of scanTexCitationsLinear(src)) {
    ranges.push([occ.index, occ.end]);
  }

  // Mask structural \begin{...}[...] / \end{...} wrappers and \caption[short] prefix without masking caption text
  for (const m of src.matchAll(/\\begin\{[^}]+\}(?:\s*\[[^\]]*\])?|\\end\{[^}]+\}/g)) {
    ranges.push([m.index, m.index + m[0].length]);
  }
  for (const m of src.matchAll(/\\caption\*?(?:\s*\[[^\]]*\])?/g)) {
    ranges.push([m.index, m.index + m[0].length]);
  }

  return applyBlankRanges(src, ranges);
}

// Body cleanliness patterns (Engine 1)
const BARE_PLACEHOLDER_RE = /\b(?:TODO|FIXME|PLACEHOLDER|TBD|PENDING_CITE\w*)\b/g;
const BRACKET_PLACEHOLDER_RE = /\[(?:INSERT|TODO|TBD|FIXME|PLACEHOLDER)\b[^\]]*\]/gi;
const CJK_PLACEHOLDER_RE = /待补|待核查|候选贡献|此处占位/g;
const WORKFLOW_FILENAME_LEAK_RE =
  /\b(?:section-task-cards|frozen-metrics|quarantine-blacklist|claim-evidence-map|venue-profile|writing-standard|actionable-tickets|triage-report|outline-prereview|resources-manifest)(?:\.json|\.md)?\b/gi;
const WORKFLOW_META_LEAK_RE =
  /\b(?:task\s+cards?|candidate\s+contributions?|author\s+notes?|writing\s+notes?|AI\s+(?:audit|summary|report))\b|AI\s*(?:审计|总结|报告)|根据任务卡/gi;

// De-AI patterns D1-D5 (Engine 4) — precompiled linear alternations
export const DEAI_D1_REPORT_PHRASES = Object.freeze([
  'in this report', 'this report presents', 'this technical report', 'summary of findings',
  'key takeaways', 'main takeaways', 'below is a breakdown', 'here is a breakdown',
  'as requested', 'per your request', 'let us walk through', 'here we summarize our audit',
  'executive summary', 'action items', '在本报告中', '汇报如下', '核心要点总结',
]);

export const DEAI_D2_AUDIT_PHRASES = Object.freeze([
  'upon inspecting the source code', 'upon inspecting the implementation', 'upon checking the codebase',
  'verified against the logs', 'verified against the csv', 'code audit confirms', 'source-code audit',
  'cross-checking with the codebase', 'cross-checked against the logs', 'leakage check confirms',
  'after auditing the repository', '经核查源码', '代码审计表明', '核对日志确认',
]);

export const DEAI_D3_ERR_PHRASES = Object.freeze([
  'to address potential reviewer concerns', 'to preempt reviewer concerns',
  'we conservatively restrict our claim', 'we explicitly separate training and inference here to',
]);

export const DEAI_D3_WARN_PHRASES = Object.freeze([
  'should not be over-interpreted as', 'should not be interpreted as', 'should not be read as',
  'rather than overclaiming', 'rather than claiming', 'strongest claim supported by',
]);

export const DEAI_D5_ERR_PHRASES = Object.freeze([
  'delve', 'delves', 'delving', 'delve into', 'delves into', 'delving into',
  'tapestry', 'a tapestry of', 'rich tapestry', 'pivotal', 'pivotal role',
  'in the realm of', 'intricate interplay', 'meticulously', 'meticulously crafted',
  'unleash', 'unleashes', 'unleashing', 'revolutionize', 'revolutionizes', 'revolutionizing',
  'spearhead', 'spearheads', 'spearheading', 'game-changer', 'game-changing', 'silver bullet',
  'paradigm shift', 'paradigm-shifting', 'groundbreaking', 'testament to', 'beacon of',
  'synergistic', 'uncharted territory', 'watershed moment', 'seamless integration',
  'seamlessly integrates', 'holistic framework', 'overarching goal', 'multifaceted nature',
  'comprehensive landscape', 'underscores the importance',
]);

export const DEAI_D5_WARN_PHRASES = Object.freeze([
  'underscore', 'underscores', 'underscoring', 'seamless', 'seamlessly',
  'harness', 'harnesses', 'harnessing', 'multifaceted', 'overarching', 'holistic',
  'foster', 'fosters', 'fostering', 'bolster', 'bolsters', 'bolstering',
  'garner', 'garners', 'garnering', 'cornerstone', 'catalyze', 'catalyzes', 'catalyzing',
  'paramount', 'myriad of', 'plethora of', 'pave the way', 'paves the way', 'paving the way',
  'shed light on', 'sheds light on', 'shedding light on', 'at the forefront of',
  'embark on', 'embarks on', 'embarking on', 'poised to', 'ever-evolving',
  'rapidly evolving landscape', 'treasure trove', 'stand as a testament',
  'unlock the full potential', 'unlocking the potential', 'intricate dance',
]);

const D1_RE = compilePhraseGroupRegex(DEAI_D1_REPORT_PHRASES, 'gi');
const D2_RE = compilePhraseGroupRegex(DEAI_D2_AUDIT_PHRASES, 'gi');
const D3_ERR_RE = compilePhraseGroupRegex(DEAI_D3_ERR_PHRASES, 'gi');
const D3_WARN_RE = compilePhraseGroupRegex(DEAI_D3_WARN_PHRASES, 'gi');
const D5_ERR_RE = compilePhraseGroupRegex(DEAI_D5_ERR_PHRASES, 'gi');
const D5_WARN_RE = compilePhraseGroupRegex(DEAI_D5_WARN_PHRASES, 'gi');
const D4_PPT_BULLET_RE = /\\item[ \t]*(?:\\textbf\{[^}\n]{1,45}:\s*\}|\\textbf\{[^}\n]{1,45}\}[ \t]*:)/g;
const D4_TRANSITION_RE = /(?:^|[.!?][ \t\n]+|\n[ \t]*)(?<![ \t])(Furthermore|Moreover|Additionally|Crucially|Importantly|Notably),/g;
const D4_SLOGAN_RE =
  /\bOverall,[ \t\n]+these[ \t\n]+results[ \t\n]+(?:underscore|demonstrate|highlight|confirm|validate)[ \t\n]+the[ \t\n]+(?:effectiveness|superiority|robustness)\b/gi;

// Acronym allowlist & helpers (Engine 2)
export const COMMON_ACRONYM_ALLOWLIST = Object.freeze(
  new Set([
    'GPU', 'GPUS', 'CPU', 'CPUS', 'TPU', 'TPUS', 'RAM', 'VRAM', 'DRAM', 'SRAM', 'SSD', 'API', 'APIS',
    'SDK', 'CLI', 'GUI', 'URL', 'URLS', 'URI', 'PDF', 'CSV', 'TSV', 'JSON', 'XML', 'YAML', 'HTML',
    'HTTP', 'HTTPS', 'REST', 'GRPC', 'RPC', 'SQL', 'NOSQL', 'RGB', 'RGBA', 'BGR', 'HSV', 'FPS',
    'FLOPS', 'GFLOPS', 'TFLOPS', 'MACS', 'OOM', 'IID', 'OOD', 'SOTA', 'LLM', 'LLMS', 'MLLM', 'MLLMS',
    'VLM', 'VLMS', 'SLM', 'NLP', 'CNN', 'CNNS', 'RNN', 'RNNS', 'LSTM', 'GRU', 'GNN', 'GNNS', 'MLP',
    'MLPS', 'GCN', 'GAT', 'GIN', 'VAE', 'GAN', 'GANS', 'DDPM', 'NERF', 'LORA', 'QLORA', 'PEFT',
    'RLHF', 'DPO', 'PPO', 'GRPO', 'SGD', 'ADAM', 'ADAMW', 'LBFGS', 'RELU', 'GELU', 'SILU', 'ELU',
    'PRELU', 'BERT', 'ROBERTA', 'DEBERTA', 'ALBERT', 'XLNET', 'BART', 'GPT', 'LLAMA', 'CLIP', 'VIT',
    'DEIT', 'SWIN', 'RESNET', 'VGG', 'ALEXNET', 'UNET', 'YOLO', 'DETR', 'SAM', 'DINO', 'CIFAR',
    'MNIST', 'IMAGENET', 'COCO', 'VOC', 'SQUAD', 'GLUE', 'MMLU', 'WMT', 'CORA', 'PUBMED', 'OGB',
    'BLEU', 'ROUGE', 'METEOR', 'CIDER', 'SPICE', 'WER', 'CER', 'PER', 'RMSE', 'MAE', 'MSE', 'MAPE',
    'PSNR', 'SSIM', 'LPIPS', 'FID', 'KID', 'IOU', 'MIOU', 'MAP', 'AUC', 'AUROC', 'AUPRC', 'ROC',
    'MCC', 'NMI', 'ARI', 'NDCG', 'MRR', 'PPL', 'IQR', 'SEM', 'ANOVA', 'PCA', 'SVD', 'TSNE', 'UMAP',
    'GMM', 'HMM', 'MCMC', 'EMD', 'PDE', 'ODE', 'SDE', 'FFT', 'DFT', 'STFT', 'SAT', 'MILP', 'SDP',
    'KKT', 'ADMM', 'BFGS', 'IEEE', 'ACM', 'AAAI', 'IJCAI', 'ICML', 'ICLR', 'NEURIPS', 'NIPS', 'CVPR',
    'ICCV', 'ECCV', 'WACV', 'MICCAI', 'ACL', 'EMNLP', 'NAACL', 'EACL', 'COLING', 'TACL', 'SIGIR',
    'KDD', 'WWW', 'WSDM', 'CIKM', 'ICDE', 'VLDB', 'SIGMOD', 'OSDI', 'SOSP', 'NSDI', 'USENIX', 'ASPLOS',
    'ISCA', 'PLDI', 'POPL', 'ICSE', 'FSE', 'ASE', 'CCS', 'NDSS', 'CHI', 'UIST', 'SIGGRAPH', 'ICRA',
    'IROS', 'RSS', 'CORL', 'AISTATS', 'UAI', 'COLT', 'JMLR', 'TMLR', 'TPAMI', 'PNAS', 'MIT', 'CMU',
    'ETH', 'EPFL', 'UCLA', 'UCSD', 'UIUC', 'NYU', 'USC', 'NUS', 'NTU', 'THU', 'PKU', 'CAS', 'CNRS',
    'INRIA', 'MPI', 'NSF', 'NSFC', 'DARPA', 'NIH', 'ERC', 'USA', 'WHO', 'PHD', 'BSC', 'MSC',
    'II', 'III', 'IV', 'VI', 'VII', 'VIII', 'IX', 'XI', 'XII', 'XIII', 'XIV', 'XV', 'XVI',
  ])
);

const ACRONYM_STOPWORDS = new Set(['of', 'for', 'and', 'in', 'on', 'to', 'the', 'a', 'an', 'with', 'by', 'via', 'from', 'at', 'as', 'over']);

function canonicalAcronymKey(rawTok) {
  const s = String(rawTok || '').trim();
  if (s.length >= 4 && s.endsWith('s') && /^[A-Z0-9-]+s$/.test(s)) return s.slice(0, -1);
  return s;
}

function looksLikeAcronymExpansion(precedingSlice, acrCanon, registryFullName = null) {
  const cleanBefore = precedingSlice
    .replace(/\\[A-Za-z]+\*?/g, ' ')
    .replace(/[{}~]/g, ' ')
    .trim();
  if (!cleanBefore) return false;
  if (registryFullName && cleanBefore.toLowerCase().endsWith(String(registryFullName).trim().toLowerCase())) {
    return true;
  }
  const clause = cleanBefore.split(/[.;:!?()\n]/).pop()?.trim() || '';
  if (!clause) return false;
  const rawWords = clause
    .split(/\s+/)
    .flatMap((w) => w.split('-'))
    .map((w) => w.replace(/[^A-Za-z0-9]/g, ''))
    .filter(Boolean);
  if (rawWords.length < 2) return false;

  const acrUpper = acrCanon.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  if (acrUpper.length < 2) return false;

  const tailWords = rawWords.slice(-Math.min(rawWords.length, acrUpper.length + 4));
  const contentWords = tailWords.filter((w) => !ACRONYM_STOPWORDS.has(w.toLowerCase()));
  if (contentWords.length < 2) return false;

  // Match initials/prefix characters of trailing content words in order against acrUpper
  const windowWords = contentWords.slice(-Math.min(contentWords.length, acrUpper.length));
  if (windowWords[0][0].toUpperCase() !== acrUpper[0]) return false;
  let ai = 0;
  for (const w of windowWords) {
    const wu = w.toUpperCase();
    if (ai < acrUpper.length && wu[0] === acrUpper[ai]) {
      ai++;
      // Support multi-letter prefix acronyms like LoRA (Low-Rank Adaptation) or ResNet
      while (ai < acrUpper.length && ai < 3 && wu.includes(acrUpper[ai]) && windowWords.length < acrUpper.length) {
        ai++;
        break;
      }
    }
  }
  return ai >= Math.max(2, Math.ceil(acrUpper.length * 0.65));
}

function collectLintFilesInReadingOrder(texSpec, cwd, warnings = []) {
  const specs = Array.isArray(texSpec)
    ? texSpec.map((s) => String(s).trim()).filter(Boolean)
    : String(texSpec || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
  if (specs.length === 0) return [];

  const visitedRealPaths = new Set();
  const ordered = [];
  const MAX_INCLUDE_DEPTH = 16;
  const normKey = (p) => {
    const r = resolveDeepestRealPath(p);
    return process.platform === 'win32' ? r.toLowerCase() : r;
  };

  const visitTex = (absFile, rootTexDir, boundaryRoot, depth) => {
    const rk = normKey(absFile);
    if (visitedRealPaths.has(rk) || depth > MAX_INCLUDE_DEPTH) return;
    visitedRealPaths.add(rk);
    ordered.push(absFile);
    if (!/\.tex$/i.test(absFile)) return;

    const stripped = stripTexComments(readText(absFile));
    for (const m of stripped.matchAll(/\\(?:input|include|subfile)(?![A-Za-z])/g)) {
      const ws = skipSpacesInline(stripped, m.index + m[0].length);
      if (stripped[ws] !== '{') continue;
      const end = readBalanced(stripped, ws, '{', '}');
      if (end < 0) continue;
      const incRaw = stripped.slice(ws + 1, end - 1).trim();
      if (!incRaw) continue;
      if (incRaw.includes('\0') || hasWindowsAdsStream(incRaw)) {
        throw usageError(`\\input: NTFS alternate data stream or NUL byte rejected ("${incRaw}")`);
      }
      let resolvedTarget = null;
      for (const base of [rootTexDir, path.dirname(absFile)]) {
        if (!base) continue;
        const cands = /\.[A-Za-z0-9]+$/.test(incRaw) ? [incRaw] : [`${incRaw}.tex`, incRaw];
        for (const cRel of cands) {
          const candAbs = resolveInsideWorkspace(path.resolve(base, cRel), boundaryRoot, '\\input');
          if (candAbs && fs.existsSync(candAbs) && fs.statSync(candAbs).isFile()) {
            resolvedTarget = candAbs;
            break;
          }
        }
        if (resolvedTarget) break;
      }
      if (resolvedTarget) visitTex(resolvedTarget, rootTexDir, boundaryRoot, depth + 1);
      else {
        resolveInsideWorkspace(path.resolve(path.dirname(absFile), incRaw), boundaryRoot, '\\input');
        warnings.push(`included file not found: "${incRaw}" (from ${relPosix(cwd || boundaryRoot, absFile)})`);
      }
    }
  };

  for (const sp of specs) {
    const abs = resolveInsideWorkspace(sp, cwd, '--tex', { mustExist: true });
    const st = fs.statSync(abs);
    if (st.isDirectory()) {
      const boundaryRoot = cwd ? path.resolve(cwd) : isInside(process.cwd(), abs) ? process.cwd() : abs;
      const allTex = walkFiles(abs, { exts: /\.tex$/i });
      const mains = allTex.filter((f) => /\\documentclass|\\begin\{document\}/.test(stripTexComments(readText(f))));
      for (const mf of mains) visitTex(mf, path.dirname(mf), boundaryRoot, 0);
      for (const f of allTex) {
        if (!visitedRealPaths.has(normKey(f))) visitTex(f, path.dirname(f), boundaryRoot, 0);
      }
    } else {
      const rootTexDir = path.dirname(abs);
      const boundaryRoot = cwd ? path.resolve(cwd) : isInside(process.cwd(), abs) ? process.cwd() : rootTexDir;
      visitTex(abs, rootTexDir, boundaryRoot, 0);
    }
  }
  return ordered;
}

function splitAbstractAndBodyProse(proseOnly, rawStripped, absFilePath) {
  const base = path.basename(absFilePath);
  if (/^(?:sec-00[-_]?abstract|00[-_]?abstract|abstract)\.tex$/i.test(base)) {
    return [{ scope: 'abstract', text: proseOnly }];
  }
  const absRanges = collectEnvironmentRanges(rawStripped, ['abstract']);
  if (absRanges.length === 0) {
    return [{ scope: 'body', text: proseOnly }];
  }
  // Build two full-length views so lineOf(index) remains 100% exact in both
  const bodyOnly = applyBlankRanges(proseOnly, absRanges);
  const invRanges = [];
  let cur = 0;
  for (const [s, e] of absRanges) {
    if (s > cur) invRanges.push([cur, s]);
    cur = Math.max(cur, e);
  }
  if (cur < proseOnly.length) invRanges.push([cur, proseOnly.length]);
  const abstractOnly = applyBlankRanges(proseOnly, invRanges);
  return [
    { scope: 'abstract', text: abstractOnly },
    { scope: 'body', text: bodyOnly },
  ];
}

function resolveSectionIdForFile(absFile, taskCardObj) {
  const stem = path.basename(absFile, path.extname(absFile));
  if (!isPlainObject(taskCardObj)) return stem;
  if (typeof taskCardObj.section_id === 'string' && taskCardObj.section_id.trim()) {
    return taskCardObj.section_id.trim();
  }
  const sections = Array.isArray(taskCardObj.sections) ? taskCardObj.sections : [];
  const normF = absFile.replace(/\\/g, '/').toLowerCase();
  for (const s of sections) {
    if (!isPlainObject(s) || typeof s.section_id !== 'string') continue;
    if (typeof s.output_file === 'string' && s.output_file.trim()) {
      const outSuffix = s.output_file.trim().replace(/\\/g, '/').toLowerCase();
      if (normF.endsWith(outSuffix) || path.basename(outSuffix) === path.basename(normF)) {
        return s.section_id.trim();
      }
    }
    if (s.section_id.trim().toLowerCase() === stem.toLowerCase()) return s.section_id.trim();
  }
  return stem;
}

// Style M1-M7 helpers (Engine 5)
const M1_EM_DASH_RE = /\u2014|---|\\textemdash(?![A-Za-z])/g;
const M2_FAKE_ITALIC_ENUM_RE = /\\textit\s*\{\s*(?:First|Second|Third|Fourth|Fifth|Finally|Lastly)\b/g;
const M2_UNDERLINE_RE = /\\underline\s*\{/g;
const M2_PROSE_BOLD_RE = /\\textbf\s*\{/g;
const M4_DECORATIVE_ARROW_RE = /[\u2192\u21d2\u27f6]|[ \t](?:->|=>)[ \t]/g;
const M5_CONTRACTION_RE =
  /\b(?:don['\u2019]t|doesn['\u2019]t|didn['\u2019]t|can['\u2019]t|won['\u2019]t|wouldn['\u2019]t|shouldn['\u2019]t|couldn['\u2019]t|isn['\u2019]t|aren['\u2019]t|wasn['\u2019]t|weren['\u2019]t|haven['\u2019]t|hasn['\u2019]t|hadn['\u2019]t|it['\u2019]s|let['\u2019]s|we['\u2019]re|they['\u2019]re|you['\u2019]re|i['\u2019]m|we['\u2019]ve|they['\u2019]ve|we['\u2019]ll|they['\u2019]ll)\b/gi;
const M6_HARDCODED_REF_RE = /\b(?:Figures?|Figs?\.|Tables?|Tabs?\.|Sections?|Secs?\.|Algorithms?|Algs?\.)[ \t]{1,8}\d+\b/g;
const M6_UNTIED_REF_RE = /\b(?:Figure|Fig\.|Table|Tab\.|Section|Sec\.|Algorithm|Alg\.)[ \t]{1,8}\\ref\s*\{/g;
const M7_BARE_MATH_OP_RE =
  /(?<!\\)\b(?:softmax|argmax|argmin|sigmoid|layernorm|batchnorm|relu|gelu|concat|diag|trace)\s*\(/gi;

function scanStyleM1ToM7(proseOnly, strippedMasked, lineOf, relFile, { allowProseBold = false, strictSubmission = false } = {}) {
  const out = [];
  const push = (rule, idx, severity, match, message) => {
    out.push({ file: relFile, line: lineOf(idx), rule, severity, match: String(match).slice(0, 120), message });
  };

  // M1: Narrative em-dash
  for (const m of proseOnly.matchAll(M1_EM_DASH_RE)) {
    push('M1_prose_em_dash', m.index, 'error', m[0], 'Avoid narrative em-dashes (— / --- / \\textemdash) in academic prose; use commas, colons, or separate clauses');
  }

  // M2: Emphasis abuse & fake italic enumeration (exempts D4 \item \textbf{Tag:} only from double-counting if desired; still records M2 on prose \textbf)
  for (const m of proseOnly.matchAll(M2_FAKE_ITALIC_ENUM_RE)) {
    push('M2_italic_fake_numbering', m.index, 'error', m[0], 'Avoid \\textit{First/Second/...} fake enumeration; use plain "First," or an explicit list');
  }
  for (const m of proseOnly.matchAll(M2_UNDERLINE_RE)) {
    push('M2_prose_underline', m.index, 'error', m[0], 'Avoid \\underline{} in narrative prose');
  }
  for (const m of proseOnly.matchAll(M2_PROSE_BOLD_RE)) {
    // Check if preceded on the same line by \item (handled by D4) or standalone prose bold
    const lineStart = proseOnly.lastIndexOf('\n', m.index - 1) + 1;
    const prefixOnLine = proseOnly.slice(lineStart, m.index);
    if (/\\item[ \t]*$/.test(prefixOnLine)) continue;
    push(
      'M2_prose_bold',
      m.index,
      allowProseBold ? 'warning' : 'error',
      m[0],
      'Avoid \\textbf{} emphasis inside narrative prose paragraphs'
    );
  }

  // M3: Nested parentheses (...) or adjacent parentheses )( in prose paragraphs
  let paraStart = 0;
  const scanParensInSlice = (start, end) => {
    let depth = 0;
    for (let i = start; i < end; i++) {
      const ch = proseOnly[i];
      if (ch === '\\') {
        i++;
        continue;
      }
      if (ch === '(') {
        depth++;
        if (depth === 2) {
          push('M3_nested_parens', i, 'error', proseOnly.slice(Math.max(start, i - 15), Math.min(end, i + 25)).trim(), 'Avoid nested parentheses (...(...)...) in narrative prose');
        }
      } else if (ch === ')' && depth > 0) {
        depth--;
      }
    }
  };
  for (const pm of proseOnly.matchAll(/\n[ \t]*\n+/g)) {
    scanParensInSlice(paraStart, pm.index);
    paraStart = pm.index + pm[0].length;
  }
  scanParensInSlice(paraStart, proseOnly.length);

  for (const m of proseOnly.matchAll(/\)[ \t]*\(/g)) {
    const beforeClose = proseOnly.slice(Math.max(0, m.index - 8), m.index + 1);
    const afterOpen = proseOnly.slice(m.index + m[0].length - 1, Math.min(proseOnly.length, m.index + m[0].length + 8));
    if (/^\([A-Za-z0-9]{1,3}\)$/.test(beforeClose.slice(beforeClose.lastIndexOf('('))) && /^\([A-Za-z0-9]{1,3}\)/.test(afterOpen)) {
      continue; // Exempt subfigure labels like (a) (b)
    }
    push('M3_adjacent_parens', m.index, 'warning', m[0], 'Avoid back-to-back parenthetical remarks ") (" in prose');
  }

  // M4: Decorative arrows in narrative prose
  for (const m of proseOnly.matchAll(M4_DECORATIVE_ARROW_RE)) {
    push('M4_decorative_arrow', m.index, 'error', m[0].trim(), 'Avoid decorative arrows (→ / => / ->) in narrative prose; write out causal/operational verbs');
  }

  // M5: Informal English contractions
  for (const m of proseOnly.matchAll(M5_CONTRACTION_RE)) {
    push('M5_informal_contraction', m.index, 'error', m[0], `Expand informal contraction "${m[0]}" in academic prose`);
  }

  // M6: Straight ASCII double quotes & hardcoded Figure/Table/Section numbers & untied \ref
  const m6Sev = strictSubmission ? 'error' : 'warning';
  for (let i = 0; i < proseOnly.length; i++) {
    if (proseOnly[i] === '"' && (i === 0 || proseOnly[i - 1] !== '\\')) {
      push('M6_straight_double_quote', i, m6Sev, '"', "Use LaTeX quotes ``...'' instead of straight ASCII double quotes");
    }
  }
  // Check hardcoded refs on strippedMasked with math/verbatim/tabular/preamble masked (keeping \cite visible to exempt external "Table 2 of \cite{...}")
  const refCheckView = applyBlankRanges(strippedMasked, [
    ...collectEnvironmentRanges(strippedMasked, PROSE_MASK_ENVS),
    ...collectCommandArgRanges(strippedMasked, /\\(?:section|subsection|subsubsection|paragraph|title|label|url|href|includegraphics|input|include)\*?(?![A-Za-z])/g, { maxOpt: 2, braceCount: 1 }),
  ]);
  for (const m of refCheckView.matchAll(M6_HARDCODED_REF_RE)) {
    const tail = refCheckView.slice(m.index + m[0].length, m.index + m[0].length + 32);
    if (/^(?:\([a-z]\))?[ \t\n]+(?:of|in)[ \t\n~]+\\(?:cite|citet|citep|parencite|textcite|autocite)/i.test(tail)) {
      continue;
    }
    push('M6_hardcoded_number_ref', m.index, m6Sev, m[0], `Replace hardcoded "${m[0]}" with \\cref{...} or ~\\ref{...}`);
  }
  for (const m of refCheckView.matchAll(M6_UNTIED_REF_RE)) {
    push('M6_untied_ref', m.index, 'warning', m[0], 'Join reference label with non-breaking tilde (e.g. Table~\\ref{...} or \\cref{...})');
  }

  // M7: Bare multi-letter operators inside math mode
  const mathSpans = [];
  for (const m of strippedMasked.matchAll(DISPLAY_MATH_RE)) {
    mathSpans.push({ start: m.index, raw: m[0] });
  }
  const withoutDisplay = applyBlankRanges(
    strippedMasked,
    mathSpans.map((s) => [s.start, s.start + s.raw.length])
  );
  for (const m of withoutDisplay.matchAll(/(?<!\\)\$[^$\n]+?(?<!\\)\$|\\\([^\n]+?\\\)/g)) {
    mathSpans.push({ start: m.index, raw: m[0] });
  }
  const uprightMathCmdRe = /\\(?:operatorname\*?|mathrm|text|textbf|textit|textrm|textsf|texttt|mathbf|mathsf|mathtt|mathcal|mathbb|mathfrak|mbox|hbox)\s*\{/g;
  for (const sp of mathSpans) {
    const subRanges = collectCommandArgRanges(sp.raw, uprightMathCmdRe, { maxOpt: 0, braceCount: 1 });
    for (const sm of sp.raw.matchAll(/[_^]\s*\{/g)) {
      const open = sm.index + sm[0].length - 1;
      const end = readBalanced(sp.raw, open, '{', '}');
      if (end > open) subRanges.push([sm.index, end]);
    }
    const cleanedMath = applyBlankRanges(sp.raw, subRanges);
    for (const om of cleanedMath.matchAll(M7_BARE_MATH_OP_RE)) {
      const opName = om[0].replace(/\s*\($/, '');
      push(
        'M7_bare_multiletter_math_operator',
        sp.start + om.index,
        'error',
        om[0],
        `Multi-letter math operator "${opName}" must use upright \\operatorname{${opName}} or \\mathrm{${opName}}, not bare math italics`
      );
    }
  }

  return out;
}

// Table & Figure T1-T10 helpers (Engine 6)
function stripColSpecDecorators(colSpec) {
  let s = String(colSpec || '');
  const ranges = [];
  for (const m of s.matchAll(/[@!><pPmMbBwW]\s*\{/g)) {
    const open = m.index + m[0].length - 1;
    const end = readBalanced(s, open, '{', '}');
    if (end > open) ranges.push([m.index, end]);
  }
  s = applyBlankRanges(s, ranges);
  // Also blank S[...] siunitx options
  const optRanges = [];
  for (const m of s.matchAll(/S\s*\[/g)) {
    const open = m.index + m[0].length - 1;
    const end = readBalanced(s, open, '[', ']');
    if (end > open) optRanges.push([open, end]);
  }
  return applyBlankRanges(s, optRanges);
}

function parseColTypes(colSpec) {
  const cleaned = stripColSpecDecorators(colSpec);
  const cols = [];
  for (let i = 0; i < cleaned.length; i++) {
    const c = cleaned[i];
    if (/[lcrSXYpPmMbB]/.test(c)) cols.push(c);
  }
  return cols;
}

function splitTexTableRows(body) {
  const rows = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (ch === '{') depth++;
    else if (ch === '}' && depth > 0) depth--;
    else if (depth === 0 && ch === '\\' && body[i + 1] === '\\') {
      rows.push({ text: body.slice(start, i), offset: start });
      i++;
      // Skip optional \\[2pt]
      const ws = skipSpacesInline(body, i + 1);
      if (body[ws] === '[') {
        const endB = readBalanced(body, ws, '[', ']');
        if (endB > ws) i = endB - 1;
      }
      start = i + 1;
    }
  }
  if (start < body.length) rows.push({ text: body.slice(start), offset: start });
  return rows;
}

function splitTexRowCells(rowText) {
  const cells = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < rowText.length; i++) {
    const ch = rowText[i];
    if (ch === '\\' && (rowText[i + 1] === '&' || rowText[i + 1] === '{' || rowText[i + 1] === '}')) {
      i++;
      continue;
    }
    if (ch === '{') depth++;
    else if (ch === '}' && depth > 0) depth--;
    else if (depth === 0 && ch === '&') {
      cells.push(rowText.slice(start, i).trim());
      start = i + 1;
    }
  }
  cells.push(rowText.slice(start).trim());
  return cells;
}

function stripLeadingRuleCmds(rowText) {
  let s = rowText.trim();
  while (true) {
    const m = /^\\(?:toprule|midrule|bottomrule|hline|midrule|addlinespace|specialrule|cmidrule|cline)\b/.exec(s);
    if (!m) break;
    let pos = m[0].length;
    while (pos < s.length) {
      const ws = skipSpacesInline(s, pos);
      if (s[ws] === '(') {
        const e = readBalanced(s, ws, '(', ')');
        if (e < 0) break;
        pos = e;
      } else if (s[ws] === '[') {
        const e = readBalanced(s, ws, '[', ']');
        if (e < 0) break;
        pos = e;
      } else if (s[ws] === '{') {
        const e = readBalanced(s, ws, '{', '}');
        if (e < 0) break;
        pos = e;
      } else break;
    }
    s = s.slice(pos).trim();
  }
  return s;
}

function inspectSingleTabular(tabEnv, envStartIdx, envRaw, lineOf, relFile, violations) {
  const push = (rule, relOffset, severity, match, message) => {
    violations.push({
      file: relFile,
      line: lineOf(envStartIdx + Math.max(0, relOffset)),
      rule,
      severity,
      match: String(match).slice(0, 120),
      message,
    });
  };

  const headMatch = /^\\begin\{(tabular\*?|tabularx|longtable)\}/.exec(envRaw);
  if (!headMatch) return;
  let pos = headMatch[0].length;
  pos = skipOptionalBrackets(envRaw, pos, 1);
  if (tabEnv === 'tabular*' || tabEnv === 'tabularx') {
    const ws1 = skipSpacesInline(envRaw, pos);
    if (envRaw[ws1] === '{') {
      const e1 = readBalanced(envRaw, ws1, '{', '}');
      if (e1 > ws1) pos = e1;
    }
    pos = skipOptionalBrackets(envRaw, pos, 1);
  }
  const wsCol = skipSpacesInline(envRaw, pos);
  let colSpec = '';
  let bodyStart = pos;
  if (envRaw[wsCol] === '{') {
    const colEnd = readBalanced(envRaw, wsCol, '{', '}');
    if (colEnd > wsCol) {
      colSpec = envRaw.slice(wsCol + 1, colEnd - 1);
      bodyStart = colEnd;
    }
  }
  const endTag = `\\end{${tabEnv}}`;
  const bodyEnd = envRaw.lastIndexOf(endTag);
  const body = bodyEnd > bodyStart ? envRaw.slice(bodyStart, bodyEnd) : envRaw.slice(bodyStart);

  // T1: Vertical bars in column spec or \multicolumn, or \hline/\cline in body
  const strippedSpec = stripColSpecDecorators(colSpec);
  if (strippedSpec.includes('|')) {
    push('T1_pseudo_booktabs_vertical_rule', wsCol, 'error', `{${colSpec}}`, 'Three-line booktabs tables forbid vertical rules "|" in column specifications');
  }
  for (const mm of body.matchAll(/\\multicolumn\s*\{\s*\d+\s*\}\s*\{/g)) {
    const open = mm.index + mm[0].length - 1;
    const end = readBalanced(body, open, '{', '}');
    if (end > open) {
      const mcSpec = body.slice(open + 1, end - 1);
      if (stripColSpecDecorators(mcSpec).includes('|')) {
        push('T1_pseudo_booktabs_vertical_rule', bodyStart + mm.index, 'error', mcSpec, 'Three-line booktabs tables forbid vertical rules "|" in \\multicolumn');
      }
    }
  }
  for (const hm of body.matchAll(/\\hline(?![A-Za-z])|\\cline\s*\{/g)) {
    push('T1_pseudo_booktabs_hline', bodyStart + hm.index, 'error', hm[0], 'Replace \\hline/\\cline with booktabs \\toprule, \\midrule, \\bottomrule, and \\cmidrule');
  }

  const colTypes = parseColTypes(colSpec);
  const midIdx = body.search(/\\midrule(?![A-Za-z])/);
  const headerPart = midIdx >= 0 ? body.slice(0, midIdx) : '';
  const dataPart = midIdx >= 0 ? body.slice(midIdx) : body;

  const rawRows = splitTexTableRows(body);
  const cleanRows = [];
  for (const r of rawRows) {
    const cleaned = stripLeadingRuleCmds(r.text);
    if (!cleaned || /^\\(?:bottomrule|toprule|midrule)\b/.test(cleaned)) continue;
    cleanRows.push({ text: cleaned, offset: bodyStart + r.offset, cells: splitTexRowCells(cleaned) });
  }
  if (cleanRows.length === 0) return;

  // T7: siunitx S-column header without {Header} braces
  if (colTypes.includes('S')) {
    const firstRow = cleanRows[0];
    let colCursor = 0;
    for (const cell of firstRow.cells) {
      const mc = /^\\multicolumn\s*\{\s*(\d+)\s*\}/.exec(cell);
      if (mc) {
        colCursor += Math.max(1, Number(mc[1]));
        continue;
      }
      if (colTypes[colCursor] === 'S') {
        const t = cell.trim();
        const isBraced = t.startsWith('{') && readBalanced(t, 0, '{', '}') === t.length;
        if (!isBraced && /[A-Za-z]/.test(t.replace(/\\[A-Za-z]+/g, 'A'))) {
          push('T7_siunitx_s_column_header', firstRow.offset, 'error', t, 'Non-numeric header cell in siunitx S column must be wrapped in braces (e.g. {Accuracy})');
        }
      }
      colCursor++;
    }
  }

  // Separate header rows vs data rows when \midrule exists (or treat row 0 as header when >= 3 rows)
  const headerRows = midIdx >= 0
    ? splitTexTableRows(headerPart)
        .map((r) => ({ text: stripLeadingRuleCmds(r.text), offset: bodyStart + r.offset }))
        .filter((r) => r.text)
        .map((r) => ({ ...r, cells: splitTexRowCells(r.text) }))
    : cleanRows.length >= 2
      ? [cleanRows[0]]
      : [];
  const dataRows = midIdx >= 0
    ? splitTexTableRows(dataPart)
        .map((r) => ({ text: stripLeadingRuleCmds(r.text), offset: bodyStart + midIdx + r.offset }))
        .filter((r) => r.text && !/^\\bottomrule\b/.test(r.text))
        .map((r) => ({ ...r, cells: splitTexRowCells(r.text) }))
    : cleanRows.slice(1);

  if (dataRows.length === 0) return;

  // Expand headers per column index (handling simple \multicolumn spans)
  const maxCols = Math.max(colTypes.length, ...dataRows.map((r) => r.cells.length));
  const colHeaders = new Array(maxCols).fill('');
  for (const hr of headerRows) {
    let ci = 0;
    for (const cell of hr.cells) {
      const mc = /^\\multicolumn\s*\{\s*(\d+)\s*\}\s*\{[^}]*\}\s*\{([\s\S]*)\}$/.exec(cell);
      if (mc) {
        const span = Math.max(1, Number(mc[1]));
        for (let s = 0; s < span && ci + s < maxCols; s++) colHeaders[ci + s] += ` ${mc[2]}`;
        ci += span;
      } else {
        if (ci < maxCols) colHeaders[ci] += ` ${cell}`;
        ci++;
      }
    }
  }

  // Collect per-column numeric cells across data rows without \multicolumn shifts
  const uniformDataRows = dataRows.filter((r) => !r.cells.some((c) => /\\multicolumn\b/.test(c)));
  for (let col = 0; col < maxCols; col++) {
    const decimals = [];
    const values = [];
    for (const dr of uniformDataRows) {
      if (col >= dr.cells.length) continue;
      const rawCell = dr.cells[col];
      if (!rawCell || /^(?:---|--|-|N\/A|OOM|\s*)$/i.test(rawCell)) continue;
      const isBold = /\\(?:textbf|mathbf|bm)\s*\{/.test(rawCell);
      const strippedCell = rawCell
        .replace(/\\(?:textbf|mathbf|bm|underline|textit|emph|textcolor\s*\{[^}]*\})\s*\{([^{}]*)\}/g, '$1')
        .replace(/\$|\\\(|\\\)/g, ' ')
        .trim();
      // Extract primary leading metric number (before \pm / ± / std parens)
      const nm = /^[+\-]?(\d+\.\d+|\d+)(?=\s*(?:\\pm|±|\(|\\?%|$))/.exec(strippedCell);
      if (!nm) continue;
      const numStr = nm[1];
      const val = Number(rawCell.trim().startsWith('-') ? `-${numStr}` : numStr);
      if (!Number.isFinite(val)) continue;
      if (numStr.includes('.')) decimals.push(numStr.split('.')[1].length);
      values.push({ val, isBold, offset: dr.offset, rawCell });
    }

    // T8: Mixed decimal precision within the same data column (>= 3 decimal entries)
    if (decimals.length >= 3) {
      const uniqDp = [...new Set(decimals)];
      if (uniqDp.length >= 2) {
        push(
          'T8_inconsistent_column_decimals',
          uniformDataRows[0].offset,
          'warning',
          `column ${col + 1} (${uniqDp.sort().join(' vs ')} decimal places)`,
          `Column ${col + 1} mixes decimal precisions (${uniqDp.join(', ')} decimal places); align precision consistently`
        );
      }
    }

    // T9: Lower-is-better column (↓ / Loss / Error / RMSE / PPL / FID / Latency) bolding max instead of min
    const hdr = colHeaders[col] || '';
    const isLowerBetter =
      (/[\u2193]|\\downarrow\b|\b(?:Loss|Error|ERR|WER|CER|RMSE|MAE|MSE|MAPE|PPL|Perplexity|FID|LPIPS|Latency)\b/i.test(hdr)) &&
      !(/[\u2191]|\\uparrow\b|\b(?:Speedup|Gain|Improvement|Acc|Accuracy|Reduction)\b/i.test(hdr));
    if (isLowerBetter && values.length >= 2) {
      const nums = values.map((v) => v.val);
      const minVal = Math.min(...nums);
      const maxVal = Math.max(...nums);
      if (maxVal > minVal) {
        const maxBolded = values.some((v) => v.val === maxVal && v.isBold);
        const minBolded = values.some((v) => v.val === minVal && v.isBold);
        if (maxBolded && !minBolded) {
          const culprit = values.find((v) => v.val === maxVal && v.isBold);
          push(
            'T9_lower_is_better_bold_direction',
            culprit ? culprit.offset : uniformDataRows[0].offset,
            'warning',
            culprit ? culprit.rawCell : hdr.trim(),
            `Lower-is-better column ("${hdr.trim().slice(0, 40)}") bolds maximum value (${maxVal}) instead of minimum (${minVal})`
          );
        }
      }
    }
  }

  // T10: Win / Tie / Loss (W/T/L) row sum conservation
  // Case A: slash-separated triples (e.g. 12/3/5) under a W/T/L header or >= 2 rows
  for (let col = 0; col < maxCols; col++) {
    const hdr = colHeaders[col] || '';
    const looksWtlHdr = /\b(?:W\s*\/\s*[TD]\s*\/\s*L|Win\s*\/\s*(?:Tie|Draw)\s*\/\s*Loss)\b/i.test(hdr);
    const sums = [];
    for (const dr of uniformDataRows) {
      if (col >= dr.cells.length) continue;
      const sm = /^(\d+)\s*\/\s*(\d+)\s*\/\s*(\d+)$/.exec(dr.cells[col].replace(/[${}\s]/g, ''));
      if (sm) sums.push(Number(sm[1]) + Number(sm[2]) + Number(sm[3]));
    }
    if ((looksWtlHdr || sums.length >= 2) && sums.length >= 2 && new Set(sums).size > 1) {
      push(
        'T10_wtl_row_sum_mismatch',
        uniformDataRows[0].offset,
        'warning',
        sums.join(' vs '),
        `Win/Tie/Loss slash-triple totals vary across rows (${[...new Set(sums)].join(', ')})`
      );
    }
  }
  // Case B: 3 consecutive columns headed Win, Tie/Draw, Loss (or W, T, L)
  for (let col = 0; col + 2 < maxCols; col++) {
    const h0 = colHeaders[col].replace(/\\[A-Za-z]+|\{|\}/g, ' ').trim();
    const h1 = colHeaders[col + 1].replace(/\\[A-Za-z]+|\{|\}/g, ' ').trim();
    const h2 = colHeaders[col + 2].replace(/\\[A-Za-z]+|\{|\}/g, ' ').trim();
    const isWtlCols =
      (/\b(?:Wins?|W)\b/i.test(h0) && /\b(?:Ties?|Draws?|T|D)\b/i.test(h1) && /\b(?:Loss(?:es)?|L)\b/i.test(h2));
    if (!isWtlCols) continue;
    const sums = [];
    for (const dr of uniformDataRows) {
      if (col + 2 >= dr.cells.length) continue;
      const n0 = Number(dr.cells[col].replace(/[^0-9]/g, ''));
      const n1 = Number(dr.cells[col + 1].replace(/[^0-9]/g, ''));
      const n2 = Number(dr.cells[col + 2].replace(/[^0-9]/g, ''));
      if (dr.cells[col] && dr.cells[col + 1] && dr.cells[col + 2] && Number.isFinite(n0) && Number.isFinite(n1) && Number.isFinite(n2)) {
        sums.push(n0 + n1 + n2);
      }
    }
    if (sums.length >= 2 && new Set(sums).size > 1) {
      push(
        'T10_wtl_row_sum_mismatch',
        uniformDataRows[0].offset,
        'warning',
        sums.join(' vs '),
        `Win/Tie/Loss row sums are inconsistent across rows (${[...new Set(sums)].join(', ')})`
      );
    }
  }
}

function scanTablesAndFiguresT1ToT10(strippedMasked, lineOf, relFile, { isDoubleColumn = false, isElsevierCas = false, isIeee = false, tableCaptionPosition = 'above' } = {}) {
  const violations = [];
  const floatLabels = [];
  const referencedLabels = new Set();

  const codeMasked = applyBlankRanges(strippedMasked, collectEnvironmentRanges(strippedMasked, ['verbatim', 'lstlisting', 'minted']));
  const push = (rule, idx, severity, match, message) => {
    violations.push({ file: relFile, line: lineOf(idx), rule, severity, match: String(match).slice(0, 120), message });
  };

  // Collect float/alg labels & all cross-references for T6
  for (const lm of codeMasked.matchAll(/\\label\s*\{\s*((?:fig|tab|alg):[^}\s]+)\s*\}/g)) {
    floatLabels.push({ key: lm[1], file: relFile, line: lineOf(lm.index) });
  }
  for (const rm of codeMasked.matchAll(/\\(?:ref|eqref|cref|Cref|autoref|pageref|nameref|subref|crefrange|Crefrange)\*?\s*\{([^}]*)\}/g)) {
    for (const k of rm[1].split(',')) {
      if (k.trim()) referencedLabels.add(k.trim());
    }
  }
  // Handle second brace group of \crefrange{a}{b}
  for (const rm of codeMasked.matchAll(/\\(?:crefrange|Crefrange)\*?\s*\{[^}]*\}\s*\{([^}]*)\}/g)) {
    if (rm[1].trim()) referencedLabels.add(rm[1].trim());
  }

  // T1, T7, T8, T9, T10 inside tabular / tabular* / tabularx / longtable
  if (/\\begin\{(?:tabular\*?|tabularx|longtable)\}/.test(codeMasked)) {
    const tabRe = /\\begin\{(tabular\*?|tabularx|longtable)\}/g;
    let tm;
    while ((tm = tabRe.exec(codeMasked)) !== null) {
      const env = tm[1];
      const endTag = `\\end{${env}}`;
      const endIdx = codeMasked.indexOf(endTag, tm.index + tm[0].length);
      if (endIdx < 0) continue;
      const stop = endIdx + endTag.length;
      inspectSingleTabular(env, tm.index, codeMasked.slice(tm.index, stop), lineOf, relFile, violations);
      tabRe.lastIndex = stop;
    }
  }

  // T2, T3, T4, T5 on float environments & resizebox / adjustbox
  // Check subfigure / subtable inner environments for T2 first
  const subFloatRanges = collectEnvironmentRanges(codeMasked, ['subfigure', 'subtable']);
  for (const [sStart, sEnd] of subFloatRanges) {
    const subRaw = codeMasked.slice(sStart, sEnd);
    const capIdx = subRaw.search(/\\caption\*?(?![A-Za-z])/);
    const lblMatch = /\\label\s*\{/.exec(subRaw);
    if (lblMatch && (capIdx < 0 || lblMatch.index < capIdx)) {
      push('T2_label_before_caption', sStart + lblMatch.index, 'error', lblMatch[0], '\\label must appear AFTER \\caption inside subfigure/subtable');
    }
  }

  const floatBeginRe = /\\begin\{(figure\*?|table\*?|sidewaysfigure|sidewaystable)\}(\s*\[[^\]]*\])?/g;
  let fm;
  while ((fm = floatBeginRe.exec(codeMasked)) !== null) {
    const fEnv = fm[1];
    const optBracket = fm[2] ? fm[2].trim() : '';
    const endTag = `\\end{${fEnv}}`;
    const endIdx = codeMasked.indexOf(endTag, fm.index + fm[0].length);
    if (endIdx < 0) continue;
    const stop = endIdx + endTag.length;
    const floatRaw = codeMasked.slice(fm.index, stop);

    // T5: elsevier-cas float placement must use [pos=...]
    if (isElsevierCas && optBracket && !/\bpos\s*=/.test(optBracket)) {
      push(
        'T5_cas_float_placement_syntax',
        fm.index,
        'error',
        `\\begin{${fEnv}}${optBracket}`,
        `Elsevier CAS classes require key-value float placement (e.g. \\begin{${fEnv}}[pos=htbp])`
      );
    }

    // Blank inner subfigures when checking outer float T2/T3
    const localSubRanges = collectEnvironmentRanges(floatRaw, ['subfigure', 'subtable']);
    const outerOnly = applyBlankRanges(floatRaw, localSubRanges);

    const capMatch = /\\caption\*?(?![A-Za-z])/.exec(outerOnly);
    const lblMatches = [...outerOnly.matchAll(/\\label\s*\{[^}]*\}/g)];
    if (lblMatches.length > 0) {
      if (!capMatch || lblMatches[0].index < capMatch.index) {
        push('T2_label_before_caption', fm.index + lblMatches[0].index, 'error', lblMatches[0][0], `\\label must appear AFTER \\caption inside ${fEnv} (otherwise \\ref points to the surrounding section)`);
      }
    } else if (capMatch) {
      push('T2_missing_float_label', fm.index + capMatch.index, 'warning', `\\begin{${fEnv}}`, `Float ${fEnv} has a \\caption but no \\label`);
    }

    // T3: Table caption below tabular / Figure caption above graphics
    const isTableFloat = /^table|^sidewaystable/.test(fEnv);
    const isFigFloat = /^figure|^sidewaysfigure/.test(fEnv);
    if (isTableFloat && capMatch && tableCaptionPosition !== 'below') {
      const tabEndIdx = outerOnly.search(/\\end\{(?:tabular\*?|tabularx)\}/);
      if (tabEndIdx >= 0 && capMatch.index > tabEndIdx) {
        push('T3_table_caption_below', fm.index + capMatch.index, 'warning', '\\caption after tabular', 'Academic three-line tables place \\caption ABOVE the tabular environment');
      }
    }
    if (isFigFloat && capMatch) {
      const gfxIdx = outerOnly.search(/\\includegraphics(?![A-Za-z])/);
      if (gfxIdx >= 0 && capMatch.index < gfxIdx) {
        push('T3_figure_caption_above', fm.index + capMatch.index, 'warning', '\\caption before \\includegraphics', 'Figure \\caption should appear BELOW \\includegraphics');
      }
    }

    // T4a: Single-column float using \textwidth inside a double-column document
    if (isDoubleColumn && (fEnv === 'figure' || fEnv === 'table')) {
      const twMatch = /\\textwidth(?![A-Za-z])/.exec(floatRaw);
      if (twMatch) {
        push(
          'T4_single_col_float_textwidth',
          fm.index + twMatch.index,
          'error',
          `\\begin{${fEnv}} ... \\textwidth`,
          `Single-column ${fEnv} in a double-column layout must use \\linewidth or \\columnwidth (not \\textwidth, which overflows into the adjacent column)`
        );
      }
    }

    // T4d: Boxed longtable inside float
    const ltMatch = /\\begin\{longtable\}/.exec(floatRaw);
    if (ltMatch) {
      push('T4_boxed_longtable', fm.index + ltMatch.index, 'error', '\\begin{longtable}', 'longtable must not be nested inside a floating table environment');
    }

    floatBeginRe.lastIndex = stop;
  }

  // T4b & T4c & T4d: \resizebox distortion, unconditional \resizebox on tabular, and longtable inside resizebox/adjustbox
  for (const rm of codeMasked.matchAll(/\\resizebox\*?\s*\{/g)) {
    const wOpen = rm.index + rm[0].length - 1;
    const wEnd = readBalanced(codeMasked, wOpen, '{', '}');
    if (wEnd < 0) continue;
    const hOpen = skipSpacesInline(codeMasked, wEnd);
    if (codeMasked[hOpen] !== '{') continue;
    const hEnd = readBalanced(codeMasked, hOpen, '{', '}');
    if (hEnd < 0) continue;
    const wArg = codeMasked.slice(wOpen + 1, wEnd - 1).trim();
    const hArg = codeMasked.slice(hOpen + 1, hEnd - 1).trim();
    if (hArg !== '!' && wArg !== '!') {
      push(
        'T4_non_proportional_resizebox',
        rm.index,
        'error',
        `\\resizebox{${wArg}}{${hArg}}`,
        'Non-proportional \\resizebox distorts font aspect ratios; set height to "!" or use adjustbox{max width=\\linewidth}'
      );
    }
    const bOpen = skipSpacesInline(codeMasked, hEnd);
    if (codeMasked[bOpen] === '{') {
      const bEnd = readBalanced(codeMasked, bOpen, '{', '}');
      if (bEnd > bOpen) {
        const boxBody = codeMasked.slice(bOpen + 1, bEnd - 1);
        if (/\\begin\{longtable\}/.test(boxBody)) {
          push('T4_boxed_longtable', rm.index, 'error', '\\resizebox{...}{\\begin{longtable}}', 'longtable cannot be wrapped inside \\resizebox');
        } else if (hArg === '!' && /\\(?:linewidth|columnwidth|textwidth)\b/.test(wArg) && /\\begin\{tabular/.test(boxBody)) {
          push(
            'T4_unconditional_tabular_resizebox',
            rm.index,
            'warning',
            `\\resizebox{${wArg}}{!}`,
            'Unconditional \\resizebox enlarges narrow tables; prefer \\begin{adjustbox}{max width=\\linewidth}'
          );
        }
      }
    }
  }
  for (const [aStart, aEnd] of collectEnvironmentRanges(codeMasked, ['adjustbox'])) {
    if (/\\begin\{longtable\}/.test(codeMasked.slice(aStart, aEnd))) {
      push('T4_boxed_longtable', aStart, 'error', 'adjustbox + longtable', 'longtable cannot be wrapped inside adjustbox');
    }
  }

  // T5 package conflicts within file
  const pkgs = scanPackages(codeMasked);
  const subfigLoaded = ['subfigure', 'subfig', 'subcaption'].filter((p) => pkgs.has(p));
  if (subfigLoaded.length >= 2) {
    push('T5_conflicting_subfig_packages', 0, 'error', subfigLoaded.join(' + '), `Conflicting subfigure packages loaded simultaneously: ${subfigLoaded.join(', ')}`);
  }
  if (isIeee && (pkgs.has('subcaption') || pkgs.has('caption'))) {
    const bad = [pkgs.has('subcaption') ? 'subcaption' : null, pkgs.has('caption') ? 'caption' : null].filter(Boolean).join(', ');
    push('T5_ieee_caption_conflict', 0, 'error', bad, `IEEEtran conflicts with package(s) ${bad}; use \\usepackage[caption=false,font=footnotesize]{subfig}`);
  }
  if (pkgs.has('algorithm2e') && (pkgs.has('algpseudocode') || pkgs.has('algorithmic') || pkgs.has('algorithmicx'))) {
    push('T5_conflicting_algorithm_packages', 0, 'error', 'algorithm2e + algorithmic/algpseudocode', 'Do not mix algorithm2e with algorithmic/algpseudocode in the same document');
  }

  return { violations, floatLabels, referencedLabels, loadedPackages: pkgs };
}

const STRONG_CLAIM_RE =
  /\b(?:significant|significantly|superior|robust|scalable|efficient|state-of-the-art|novel|first|always|never|prove|proves|proved)\b/gi;

function computeChangedLineNumbers(baseText, curText) {
  const bLines = String(baseText || '').replace(/\r\n?/g, '\n').split('\n');
  const cLines = String(curText || '').replace(/\r\n?/g, '\n').split('\n');
  const m = bLines.length;
  const n = cLines.length;
  let pref = 0;
  while (pref < m && pref < n && bLines[pref] === cLines[pref]) pref++;
  if (pref === m && pref === n) return new Set();
  let suff = 0;
  while (pref + suff < m && pref + suff < n && bLines[m - 1 - suff] === cLines[n - 1 - suff]) suff++;

  const bm = bLines.slice(pref, m - suff);
  const cm = cLines.slice(pref, n - suff);
  const changed = new Set();
  if (cm.length === 0) return changed;
  if (bm.length === 0) {
    for (let j = 0; j < cm.length; j++) changed.add(pref + j + 1);
    return changed;
  }

  const bLen = bm.length;
  const cLen = cm.length;
  if (bLen * cLen <= 2500000) {
    const cols = cLen + 1;
    const dp = new Int32Array((bLen + 1) * cols);
    for (let i = bLen - 1; i >= 0; i--) {
      const bi = bm[i];
      const rowOff = i * cols;
      const nextRowOff = (i + 1) * cols;
      for (let j = cLen - 1; j >= 0; j--) {
        if (bi === cm[j]) dp[rowOff + j] = dp[nextRowOff + j + 1] + 1;
        else {
          const down = dp[nextRowOff + j];
          const right = dp[rowOff + j + 1];
          dp[rowOff + j] = down >= right ? down : right;
        }
      }
    }
    const matchedJ = new Set();
    let i = 0;
    let j = 0;
    while (i < bLen && j < cLen) {
      if (bm[i] === cm[j]) {
        matchedJ.add(j);
        i++;
        j++;
      } else if (dp[(i + 1) * cols + j] >= dp[i * cols + j + 1]) {
        i++;
      } else {
        j++;
      }
    }
    for (let k = 0; k < cLen; k++) {
      if (!matchedJ.has(k)) changed.add(pref + k + 1);
    }
    return changed;
  }

  // Large-hunk linear fallback using unique line anchors
  const bCounts = new Map();
  const bIdx = new Map();
  for (let i = 0; i < bLen; i++) {
    const s = bm[i];
    bCounts.set(s, (bCounts.get(s) || 0) + 1);
    bIdx.set(s, i);
  }
  const cCounts = new Map();
  for (let j = 0; j < cLen; j++) {
    const s = cm[j];
    cCounts.set(s, (cCounts.get(s) || 0) + 1);
  }
  const matchedLarge = new Set();
  let lastBi = -1;
  for (let j = 0; j < cLen; j++) {
    const s = cm[j];
    if (s.trim() && bCounts.get(s) === 1 && cCounts.get(s) === 1) {
      const bi = bIdx.get(s);
      if (bi > lastBi) {
        matchedLarge.add(j);
        lastBi = bi;
      }
    }
  }
  for (let k = 0; k < cLen; k++) {
    if (!matchedLarge.has(k)) changed.add(pref + k + 1);
  }
  return changed;
}

function loadSafeWritingStandardsTexts(wsTargetAbs, cwdBase, flagLabel = '--writing-standards') {
  if (!wsTargetAbs || !fs.existsSync(wsTargetAbs)) return null;
  const info = inspectSafeSourcePath(wsTargetAbs, cwdBase, flagLabel);
  if (info.isFile) {
    return {
      mainMd: fs.readFileSync(info.realPath, 'utf8').replace(/^\uFEFF/, ''),
      sectionMds: [],
    };
  }
  if (!info.isDir) return null;
  let mainMd = '';
  const mainCand = path.join(wsTargetAbs, 'writing-standard.md');
  if (fs.existsSync(mainCand)) {
    const mInfo = inspectSafeSourcePath(mainCand, cwdBase, flagLabel);
    if (mInfo.isFile) {
      mainMd = fs.readFileSync(mInfo.realPath, 'utf8').replace(/^\uFEFF/, '');
    }
  }
  const sectionMds = [];
  const secDir = path.join(wsTargetAbs, 'sections');
  if (fs.existsSync(secDir)) {
    const sDirInfo = inspectSafeSourcePath(secDir, cwdBase, flagLabel);
    if (sDirInfo.isDir) {
      const entries = fs.readdirSync(secDir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
      for (const ent of entries) {
        if (!/\.md$/i.test(ent.name)) continue;
        const fAbs = path.join(secDir, ent.name);
        const fInfo = inspectSafeSourcePath(fAbs, cwdBase, flagLabel);
        if (fInfo.isFile) {
          sectionMds.push({
            name: ent.name,
            text: fs.readFileSync(fInfo.realPath, 'utf8').replace(/^\uFEFF/, ''),
          });
        }
      }
    }
  }
  if (!mainMd && sectionMds.length === 0) return null;
  return { mainMd, sectionMds };
}

export function manuscriptLint({
  texPaths,
  frozenMetricsPath,
  quarantinePath,
  exemplarsDir,
  glossaryPath,
  taskCardPath,
  venueProfilePath,
  authorInfoPath,
  doubleBlind = false,
  authorTerms = [],
  strictSubmission = false,
  allowProseBold = false,
  allowCaptionParens = false,
  consistencyLockPath,
  consistencyLock = null,
  baselineProfilePath,
  baselineProfile = null,
  contractPath,
  companionTexPaths = [],
  strictConcise = false,
  chapterBudgets = null,
  checkChapterBudgets = false,
  authorDecisionsPath,
  authorDecisions = null,
  writingStandardsDir,
  diffOnlyAgainstDir,
  diffOnlyAgainst,
  cwd,
} = {}) {
  if (!texPaths || (Array.isArray(texPaths) && texPaths.length === 0)) throw usageError('manuscript-lint: --tex is required');
  const errors = [];
  const warnings = [];
  const cwdBase = path.resolve(cwd || process.cwd());

  const normalizedExtraCompanions = Array.isArray(companionTexPaths)
    ? companionTexPaths.map((s) => String(s).trim()).filter(Boolean)
    : typeof companionTexPaths === 'string' && companionTexPaths.trim()
      ? companionTexPaths.split(',').map((s) => s.trim()).filter(Boolean)
      : [];

  const mergedTexSpecs = (() => {
    const primary = Array.isArray(texPaths) ? [...texPaths] : [texPaths];
    return normalizedExtraCompanions.length > 0 ? [...primary, ...normalizedExtraCompanions] : texPaths;
  })();

  const files = collectLintFilesInReadingOrder(mergedTexSpecs, cwd, warnings);
  if (files.length === 0) throw usageError('manuscript-lint: no .tex files found under --tex');
  const metricsAbs = resolveInsideWorkspace(frozenMetricsPath, cwd, '--metrics', { mustExist: Boolean(frozenMetricsPath) });
  const quarAbs = resolveInsideWorkspace(quarantinePath, cwd, '--quarantine', { mustExist: Boolean(quarantinePath) });
  const exAbs = resolveInsideWorkspace(exemplarsDir, cwd, '--exemplars-dir', { mustExist: Boolean(exemplarsDir) });
  const glossaryAbs = resolveInsideWorkspace(glossaryPath, cwd, '--glossary', { mustExist: Boolean(glossaryPath) });
  const taskCardAbs = resolveInsideWorkspace(taskCardPath, cwd, '--task-card', { mustExist: Boolean(taskCardPath) });
  const venueProfileAbs = resolveInsideWorkspace(venueProfilePath, cwd, '--venue-profile', { mustExist: Boolean(venueProfilePath) });
  const authorInfoAbs = resolveInsideWorkspace(authorInfoPath, cwd, '--author-info', { mustExist: Boolean(authorInfoPath) });
  const effectiveDiffOnlySpec = diffOnlyAgainstDir || diffOnlyAgainst;
  const diffBaseAbs = resolveInsideWorkspace(effectiveDiffOnlySpec, cwd, '--diff-only-against', { mustExist: Boolean(effectiveDiffOnlySpec) });
  if (diffBaseAbs) inspectSafeSourcePath(diffBaseAbs, cwdBase, '--diff-only-against');
  const consistencyLockAbs = resolveInsideWorkspace(consistencyLockPath, cwd, '--consistency-lock', {
    mustExist: Boolean(consistencyLockPath),
  });
  if (consistencyLockAbs) inspectSafeSourcePath(consistencyLockAbs, cwdBase, '--consistency-lock');
  const baselineProfileAbs = resolveInsideWorkspace(baselineProfilePath, cwd, '--baseline-profile', {
    mustExist: Boolean(baselineProfilePath),
  });
  if (baselineProfileAbs) inspectSafeSourcePath(baselineProfileAbs, cwdBase, '--baseline-profile');
  const lintContractAbs = resolveInsideWorkspace(contractPath, cwd, '--contract', {
    mustExist: Boolean(contractPath),
  });
  if (lintContractAbs) inspectSafeSourcePath(lintContractAbs, cwdBase, '--contract');

  const authorDecisionsAbs = resolveInsideWorkspace(authorDecisionsPath, cwd, '--author-decisions', {
    mustExist: Boolean(authorDecisionsPath),
  });
  if (authorDecisionsAbs) inspectSafeSourcePath(authorDecisionsAbs, cwdBase, '--author-decisions');

  const writingStandardsAbs = resolveInsideWorkspace(writingStandardsDir, cwd, '--writing-standards', {
    mustExist: Boolean(writingStandardsDir),
  });
  if (writingStandardsAbs) inspectSafeSourcePath(writingStandardsAbs, cwdBase, '--writing-standards');

  let explicitBudgetsSpec = null;
  const hasExplicitChapterBudgetsArg =
    chapterBudgets !== null &&
    chapterBudgets !== undefined &&
    chapterBudgets !== false &&
    !(typeof chapterBudgets === 'string' && !chapterBudgets.trim());
  if (chapterBudgets === true) {
    explicitBudgetsSpec = 'auto';
  } else if (isPlainObject(chapterBudgets)) {
    explicitBudgetsSpec = chapterBudgets;
  } else if (typeof chapterBudgets === 'string' && chapterBudgets.trim()) {
    const trimmedCb = chapterBudgets.trim();
    if (/^(?:auto|journal|conference)$/i.test(trimmedCb)) {
      explicitBudgetsSpec = trimmedCb.toLowerCase();
    } else if (trimmedCb.startsWith('{')) {
      let parsedInline = null;
      try {
        parsedInline = JSON.parse(trimmedCb);
      } catch {
        throw usageError('manuscript-lint: --chapter-budgets inline JSON is malformed');
      }
      if (!isPlainObject(parsedInline)) {
        throw usageError('manuscript-lint: --chapter-budgets inline JSON must be a JSON object');
      }
      explicitBudgetsSpec = parsedInline;
    } else {
      const cbAbs = resolveInsideWorkspace(trimmedCb, cwd, '--chapter-budgets', { mustExist: true });
      inspectSafeSourcePath(cbAbs, cwdBase, '--chapter-budgets');
      const cbObj = readJsonSafe(cbAbs);
      if (!isPlainObject(cbObj)) {
        errors.push(`--chapter-budgets: expected JSON object in ${relPosix(cwd, cbAbs)}`);
      } else {
        explicitBudgetsSpec = cbObj;
      }
    }
  }

  let effectiveAuthorDecisions = isPlainObject(authorDecisions) ? authorDecisions : null;
  if (authorDecisionsAbs) {
    const rawAd = readJsonSafe(authorDecisionsAbs);
    if (!isPlainObject(rawAd)) {
      errors.push(`--author-decisions: expected JSON object in ${relPosix(cwd, authorDecisionsAbs)}`);
    } else {
      effectiveAuthorDecisions = rawAd;
    }
  }

  let effectiveConsistencyLock = isPlainObject(consistencyLock) ? consistencyLock : null;
  if (consistencyLockAbs) {
    const rawLock = readJsonSafe(consistencyLockAbs);
    const vLock = validateConsistencyLockSchema(rawLock);
    if (!vLock.valid) {
      errors.push(`--consistency-lock: invalid schema in ${relPosix(cwd, consistencyLockAbs)} (${vLock.errors[0] || 'invalid JSON'})`);
    } else {
      effectiveConsistencyLock = vLock.normalized;
    }
  }

  let effectiveBaselineProfile = isPlainObject(baselineProfile) ? baselineProfile : null;
  if (baselineProfileAbs) {
    const bpStat = fs.statSync(baselineProfileAbs);
    if (bpStat.isDirectory()) {
      const cand1 = path.join(baselineProfileAbs, 'baseline-profile.json');
      const cand2 = path.join(baselineProfileAbs, 'baseline-style-profile.json');
      const candSnap = path.join(baselineProfileAbs, 'snapshot');
      if (fs.existsSync(cand1)) effectiveBaselineProfile = readJsonSafe(cand1);
      else if (fs.existsSync(cand2)) effectiveBaselineProfile = readJsonSafe(cand2);
      else if (fs.existsSync(candSnap)) {
        effectiveBaselineProfile = callSubmoduleSafe(() => extractBaselineStyleProfile({ snapshotDir: candSnap }));
      }
    } else {
      effectiveBaselineProfile = readJsonSafe(baselineProfileAbs);
    }
    if (!isPlainObject(effectiveBaselineProfile)) {
      errors.push(`--baseline-profile: invalid JSON in ${relPosix(cwd, baselineProfileAbs)}`);
      effectiveBaselineProfile = null;
    }
  }

  const exemptWordEnvelopeSections = new Set();
  let contractChapterWordOverrides = null;
  if (lintContractAbs) {
    const parsedLintC = loadAndParseRevisionContract(contractPath, cwdBase, '--contract');
    if (parsedLintC.parseError) {
      errors.push(parsedLintC.parseError);
    } else if (isPlainObject(parsedLintC.contract)) {
      if (isPlainObject(parsedLintC.contract.chapterWordOverrides)) {
        contractChapterWordOverrides = parsedLintC.contract.chapterWordOverrides;
      }
      if (Array.isArray(parsedLintC.contract.requestedChanges)) {
        for (const rq of parsedLintC.contract.requestedChanges) {
          if (isPlainObject(rq) && rq.action === 'revise' && Array.isArray(rq.allowSectionWordExpansion)) {
            for (const secName of rq.allowSectionWordExpansion) {
              if (typeof secName === 'string' && secName.trim()) {
                exemptWordEnvelopeSections.add(secName.trim().toLowerCase());
              }
            }
          }
        }
      }
    }
  }

  const parsedAuthorInfo = authorInfoAbs ? parseAuthorInfo(authorInfoAbs) : null;
  const terms = [
    ...(Array.isArray(authorTerms) ? authorTerms : String(authorTerms || '').split(',')),
    ...(doubleBlind && parsedAuthorInfo ? parsedAuthorInfo.anonymization_terms : []),
  ]
    .map((s) => String(s).trim())
    .filter((s, idx, arr) => s.length >= 2 && arr.indexOf(s) === idx);

  const fm = metricsAbs ? readJsonSafe(metricsAbs) : null;
  if (metricsAbs && !isPlainObject(fm)) errors.push(`--metrics: invalid JSON in ${relPosix(cwd, metricsAbs)}`);
  const wl = isPlainObject(fm) ? buildMetricWhitelist(fm) : null;

  const quar = quarAbs ? readJsonSafe(quarAbs) : null;
  if (quarAbs && !isPlainObject(quar)) errors.push(`--quarantine: invalid JSON in ${relPosix(cwd, quarAbs)}`);
  const forbiddenTerms = (Array.isArray(quar?.forbidden_terms) ? quar.forbidden_terms : [])
    .map((t) => (typeof t === 'string' ? t : isPlainObject(t) ? t.term : ''))
    .filter((t) => typeof t === 'string' && t.trim().length >= 2);
  const allowedPhrases = Array.isArray(quar?.allowed_standard_phrases) ? quar.allowed_standard_phrases : [];

  const glossaryObj = glossaryAbs ? readJsonSafe(glossaryAbs) : null;
  if (glossaryAbs && !isPlainObject(glossaryObj)) errors.push(`--glossary: invalid JSON in ${relPosix(cwd, glossaryAbs)}`);
  const glossaryRules = [];
  if (isPlainObject(glossaryObj) && Array.isArray(glossaryObj.preferred_terms)) {
    for (const pt of glossaryObj.preferred_terms) {
      if (!isPlainObject(pt)) continue;
      const canonical = typeof pt.canonical === 'string' ? pt.canonical.trim() : '';
      const variants = Array.isArray(pt.avoid_variants) ? pt.avoid_variants : [];
      for (const rawVar of variants) {
        if (typeof rawVar !== 'string' || !rawVar.trim()) continue;
        const v = rawVar.trim();
        if (canonical && v === canonical) continue;
        const caseSensitive = Boolean(canonical && v.toLowerCase() === canonical.toLowerCase());
        glossaryRules.push({
          canonical,
          variant: v,
          re: cachedPhraseRegex(v, caseSensitive ? 'g' : 'gi'),
        });
      }
    }
  }

  const taskCardObj = taskCardAbs ? readJsonSafe(taskCardAbs) : null;
  if (taskCardAbs && !isPlainObject(taskCardObj)) errors.push(`--task-card: invalid JSON in ${relPosix(cwd, taskCardAbs)}`);
  const acronymRegistry = new Map();
  if (isPlainObject(taskCardObj) && Array.isArray(taskCardObj.acronym_registry)) {
    for (const item of taskCardObj.acronym_registry) {
      if (!isPlainObject(item) || typeof item.acronym !== 'string' || !item.acronym.trim()) continue;
      const acr = canonicalAcronymKey(item.acronym.trim());
      acronymRegistry.set(acr, {
        acronym: item.acronym.trim(),
        fullName: typeof item.full_name === 'string' ? item.full_name.trim() : '',
        firstExpandIn: typeof item.first_expand_in === 'string' ? item.first_expand_in.trim() : '',
      });
    }
  }

  const venueProfile = venueProfileAbs ? readJsonSafe(venueProfileAbs) : null;
  if (venueProfileAbs && !isPlainObject(venueProfile)) errors.push(`--venue-profile: invalid JSON in ${relPosix(cwd, venueProfileAbs)}`);

  let ex = null;
  if (exAbs) {
    const exFiles = fs.statSync(exAbs).isDirectory() ? walkFiles(exAbs, { exts: /\.(md|markdown|txt)$/i }) : [exAbs];
    ex = buildExemplarIndex(exFiles, allowedPhrases, cwd);
    if (exFiles.length === 0) warnings.push('--exemplars-dir contains no .md exemplar files; n-gram check skipped');
  }

  // Detect document-wide layout characteristics across scanned files + venueProfile
  let isDoubleColumn = Boolean(venueProfile?.layout_columns === 'double');
  let isElsevierCas = Boolean(venueProfile?.venue_id === 'elsevier-cas' || venueProfile?.float_placement_syntax === 'cas_pos_keyval');
  let isIeee = Boolean(venueProfile?.venue_id === 'ieee');
  const tableCaptionPosition = typeof venueProfile?.table_caption_position === 'string' ? venueProfile.table_caption_position : 'above';
  let anyFileHasDocumentclass = false;
  let detectedDocClass = 'article';
  let detectedClassOptions = '';
  let detectedPreambleTex = '';

  const preparedFiles = files.map((f) => {
    const rel = relPosix(cwd, f);
    const isTex = /\.tex$/i.test(f);
    const raw = readText(f).replace(/\r\n?/g, '\n');
    const stripped = isTex ? stripTexComments(raw) : raw;
    if (isTex) {
      const clsM = /\\documentclass\s*(?:\[([^\]]*)\])?\s*\{([^}]*)\}/.exec(stripped);
      if (clsM) {
        if (!anyFileHasDocumentclass) {
          detectedClassOptions = clsM[1] || '';
          detectedDocClass = (clsM[2] || '').trim() || 'article';
          const bDocIdx = stripped.indexOf('\\begin{document}');
          detectedPreambleTex = bDocIdx >= 0 ? stripped.slice(0, bDocIdx) : stripped;
        }
        anyFileHasDocumentclass = true;
        const opts = clsM[1] || '';
        const cls = (clsM[2] || '').trim();
        if (/\btwocolumn\b/.test(opts) || /^(?:IEEEtran|cas-dc)$/i.test(cls)) isDoubleColumn = true;
        if (/^cas-(?:sc|dc)$/i.test(cls)) isElsevierCas = true;
        if (/^IEEEtran$/i.test(cls)) isIeee = true;
      }
      if (/\\usepackage\s*(?:\[[^\]]*\])?\s*\{(?:icml\d*|cvpr[\w-]*|iccv[\w-]*|acl[\w-]*|emnlp\d*|naacl\d*|aaai\d*)\}/i.test(stripped)) {
        isDoubleColumn = true;
      }
    }
    return { abs: f, rel, isTex, raw, stripped, sectionId: resolveSectionIdForFile(f, taskCardObj) };
  });

  const numericDrift = [];
  const unitMismatch = [];
  const aiSlop = [];
  const revisionPatchPhrases = [];
  const proseWarnings = [];
  const quarantineHits = [];
  const ngramOverlaps = [];
  const anonymityLeaks = [];
  const pendingAuthorChecks = [];
  const bodyCleanlinessViolations = [];
  const acronymViolations = [];
  const terminologyViolations = [];
  const deaiViolations = [];
  const styleViolations = [];
  const tableFigureViolations = [];
  const strongClaimScan = [];
  const dummyAuthorViolations = [];

  const allFloatLabels = [];
  const allReferencedLabels = new Set();
  const globalSubfigPackages = new Set();
  const globalAlgoPackages = new Set();

  // Dual-scope reading-order acronym state machine
  const makeScopeTracker = () => ({
    expansions: new Map(), // acr -> [{ file, fileOrder, line, index, sectionId }]
    bareUses: new Map(),   // acr -> [{ file, fileOrder, line, index, sectionId }]
  });
  const acronymScopes = {
    abstract: makeScopeTracker(),
    body: makeScopeTracker(),
  };
  const scannedSectionIds = new Set(preparedFiles.map((pf) => pf.sectionId));

  for (let fileOrder = 0; fileOrder < preparedFiles.length; fileOrder++) {
    const pf = preparedFiles[fileOrder];
    const { abs: f, rel, isTex, raw, stripped, sectionId } = pf;
    const lineOf = buildLineIndex(stripped);

    // Engine 1: Controlled \authorcheck{...} + --strict-submission + bodyCleanlinessViolations
    const { checks: fileAuthorChecks, masked: strippedMasked } = isTex
      ? extractAuthorChecksAndMask(stripped, lineOf, rel)
      : extractAuthorChecksAndMask(stripped, lineOf, rel, { isMarkdown: true });
    pendingAuthorChecks.push(...fileAuthorChecks);
    if (strictSubmission) {
      for (const chk of fileAuthorChecks) {
        bodyCleanlinessViolations.push({
          file: rel,
          line: chk.line,
          kind: 'unresolved_authorcheck',
          severity: 'error',
          match: `\\authorcheck{${chk.content}}`,
          content: chk.content,
        });
      }
    }

    const mdExemptMasked = !isTex
      ? applyBlankRanges(strippedMasked, collectMarkdownFenceAndExemptRanges(strippedMasked))
      : strippedMasked;

    const texVerbatimRanges = isTex
      ? [
          ...collectEnvironmentRanges(stripped, ['verbatim', 'lstlisting', 'minted']),
          ...[...stripped.matchAll(/\\verb\*?([^A-Za-z0-9\s\n])[^\n]*?\1/g)].map((m) => [m.index, m.index + m[0].length]),
        ]
      : [];

    if (isTex) {
      const unmaskedCodeTex = applyBlankRanges(stripped, texVerbatimRanges);
      const dangerousTexRe =
        /\\write[ \t]*18(?![0-9])|\\csname[ \t]*write[ \t]*18[ \t]*\\endcsname|\\(?:openout|closeout|newwrite)(?![A-Za-z@])|\\input[ \t]*\{?[ \t]*\|/g;
      for (const dm of unmaskedCodeTex.matchAll(dangerousTexRe)) {
        bodyCleanlinessViolations.push({
          file: rel,
          line: lineOf(dm.index),
          kind: 'dangerous_tex_primitive',
          severity: 'error',
          match: dm[0],
        });
      }
    }

    const codeMasked = isTex ? applyBlankRanges(strippedMasked, texVerbatimRanges) : mdExemptMasked;

    for (const [re, kind] of [
      [BARE_PLACEHOLDER_RE, 'unfinished_placeholder'],
      [BRACKET_PLACEHOLDER_RE, 'bracket_placeholder'],
      [CJK_PLACEHOLDER_RE, 'cjk_placeholder'],
      [WORKFLOW_FILENAME_LEAK_RE, 'workflow_filename_leak'],
      [WORKFLOW_META_LEAK_RE, 'workflow_meta_leak'],
    ]) {
      for (const m of codeMasked.matchAll(re)) {
        bodyCleanlinessViolations.push({
          file: rel,
          line: lineOf(m.index),
          kind,
          severity: 'error',
          match: m[0],
        });
      }
    }

    const proseOnly = isTex ? buildProseView(strippedMasked) : mdToProsePreserveOffsets(mdExemptMasked);

    // Legacy 1: Numeric drift + pp/% unit mixing (runs on strippedMasked so \authorcheck{TBD: 0.00} never false-fires)
    if (wl) {
      const numScanSrc = isTex ? strippedMasked : mdExemptMasked;
      const cleaned = cleanForNumbers(numScanSrc);
      for (const m of cleaned.matchAll(/(?<![A-Za-z0-9_.\\])(\d+\.\d+)(?![0-9]*\.\d)(?![0-9])/g)) {
        if (!wl.nums.has(String(Number(m[1])))) {
          const ln = lineOf(m.index);
          numericDrift.push({ file: rel, line: ln, value: m[1], context: (numScanSrc.split('\n')[ln - 1] || '').trim().slice(0, 160) });
        }
      }
      for (const pm of wl.ppMetrics) {
        for (const s of pm.strings) {
          if (wl.pctNums.has(String(Number(s)))) continue;
          const re = new RegExp(`(?<![0-9.])\\+?${escapeRe(s)}(?![0-9])(?:[ \\t]{0,8}~[ \\t]{0,8}|[ \\t]{0,8})(?:\\\\%|%|percent(?!age))`, 'gi');
          for (const m of numScanSrc.matchAll(re)) {
            unitMismatch.push({ file: rel, line: lineOf(m.index), metric_id: pm.id, match: m[0].trim(), expected: 'pp / percentage points' });
          }
        }
      }
    }

    // Legacy 2: AI slop, tics, revision patch phrases, list-heavy prose
    const phraseScanSrc = isTex ? strippedMasked : mdExemptMasked;
    for (const h of findPhrases(phraseScanSrc, AI_SLOP_PHRASES, lineOf)) aiSlop.push({ file: rel, ...h });
    for (const ph of AI_TIC_PHRASES) {
      const hs = findPhrases(phraseScanSrc, [ph], lineOf);
      if (hs.length >= 3) aiSlop.push({ file: rel, phrase: ph, line: hs[0].line, count: hs.length, match: `${hs.length} occurrences` });
    }
    for (const h of findPhrases(phraseScanSrc, REVISION_PATCH_PHRASES, lineOf)) revisionPatchPhrases.push({ file: rel, ...h });
    for (const m of phraseScanSrc.matchAll(NUMBERED_REVIEWER_PATCH_RE)) {
      const ln = lineOf(m.index);
      const matchedStr = m[0].replace(/\s+/g, ' ').trim();
      const duplicateOnSameLine = revisionPatchPhrases.some(
        (r) => r.file === rel && r.line === ln && (r.match.toLowerCase().includes(matchedStr.toLowerCase()) || matchedStr.toLowerCase().includes(r.match.toLowerCase()))
      );
      if (!duplicateOnSameLine) {
        revisionPatchPhrases.push({ file: rel, phrase: matchedStr.toLowerCase(), line: ln, match: matchedStr });
      }
    }
    const listCount = (strippedMasked.match(/\\begin\{(?:itemize|enumerate)\}/g) || []).length;
    const isIntro = /intro/i.test(path.basename(f)) || /\\section\*?\{\s*Introduction/i.test(strippedMasked);
    if (listCount >= 3 && !isIntro) {
      proseWarnings.push({ file: rel, lists: listCount, message: `${listCount} itemize/enumerate blocks in a non-introduction section; prefer connected academic prose` });
    }

    // Legacy 3: Quarantine blacklist + >=10-gram exemplar overlap
    for (const term of forbiddenTerms) {
      for (const m of phraseScanSrc.matchAll(cachedPhraseRegex(term, 'gi'))) {
        quarantineHits.push({ file: rel, line: lineOf(m.index), term, match: m[0] });
      }
    }
    if (ex) {
      const ngramProse = isTex ? texToProse(strippedMasked) : mdToProse(mdExemptMasked);
      ngramOverlaps.push(...findNgramOverlaps(ngramProse, isTex ? lineOf : buildLineIndex(ngramProse), rel, ex));
    }

    // Engine 2: Dual-scope reading-order acronym tracking
    if (isTex) {
      for (const seg of splitAbstractAndBodyProse(proseOnly, strippedMasked, f)) {
        const tracker = acronymScopes[seg.scope];
        const segText = seg.text;
        const expansionSpanRanges = [];

        // Pass A: identify Full Name (ACR) expansions
        for (const pm of segText.matchAll(/\(\s*([A-Z][A-Za-z0-9-]{1,13})\s*\)/g)) {
          const rawToken = pm[1];
          const acr = canonicalAcronymKey(rawToken);
          const regInfo = acronymRegistry.get(acr);
          if (!regInfo && !/[A-Z].*[A-Z]/.test(acr)) continue;
          const beforeSlice = segText.slice(Math.max(0, pm.index - 140), pm.index);
          if (!looksLikeAcronymExpansion(beforeSlice, acr, regInfo?.fullName)) continue;

          expansionSpanRanges.push([pm.index, pm.index + pm[0].length]);
          const list = tracker.expansions.get(acr) || [];
          list.push({ file: rel, fileOrder, line: lineOf(pm.index), index: pm.index, sectionId });
          tracker.expansions.set(acr, list);
        }

        // Pass B: scan bare acronym tokens outside the (ACR) definition parens
        const bareView = applyBlankRanges(segText, expansionSpanRanges);
        const tokenRe = /(?<![A-Za-z0-9-])[A-Z][A-Za-z0-9]{1,11}(?![A-Za-z0-9-])/g;
        for (const tm of bareView.matchAll(tokenRe)) {
          const rawTok = tm[0];
          const acr = canonicalAcronymKey(rawTok);
          const isRegistered = acronymRegistry.has(acr);
          if (!isRegistered) {
            if (!/^[A-Z]{3,10}$/.test(acr)) continue;
          }
          const bareList = tracker.bareUses.get(acr) || [];
          bareList.push({ file: rel, fileOrder, line: lineOf(tm.index), index: tm.index, sectionId });
          tracker.bareUses.set(acr, bareList);
        }
      }
    }

    // Engine 3: --glossary avoid_variants scan (masks cites/labels/urls/refs/paths, keeps headings, tables & prose)
    if (glossaryRules.length > 0) {
      const glossaryView = isTex
        ? applyBlankRanges(codeMasked, [
            ...collectCommandArgRanges(codeMasked, /\\(?:documentclass|usepackage|RequirePackage|label|ref|eqref|cref|Cref|autoref|url|href|includegraphics|input|include|subfile|bibliography|bibliographystyle)\*?(?![A-Za-z])/g, { maxOpt: 2, braceCount: 1 }),
            ...scanTexCitationsLinear(codeMasked).map((o) => [o.index, o.end]),
          ])
        : codeMasked;
      for (const gr of glossaryRules) {
        const re = new RegExp(gr.re.source, gr.re.flags);
        for (const m of glossaryView.matchAll(re)) {
          terminologyViolations.push({
            file: rel,
            line: lineOf(m.index),
            canonical: gr.canonical,
            variant: gr.variant,
            match: m[0],
            severity: 'error',
          });
        }
      }
    }

    // Engine 4: D1-D5 De-AI & anti-report / anti-audit static scan
    for (const [re, kind, sev] of [
      [D1_RE, 'D1_report_tone', 'error'],
      [D2_RE, 'D2_code_audit_tone', 'error'],
      [D3_ERR_RE, 'D3_prompt_disclaimer_tone', 'error'],
      [D3_WARN_RE, 'D3_prompt_disclaimer_tone', 'warning'],
    ]) {
      for (const m of codeMasked.matchAll(new RegExp(re.source, re.flags))) {
        deaiViolations.push({ file: rel, line: lineOf(m.index), kind, severity: sev, match: m[0].replace(/\s+/g, ' ') });
      }
    }
    if (isTex) {
      const d4Sev = allowProseBold ? 'warning' : 'error';
      for (const m of codeMasked.matchAll(D4_PPT_BULLET_RE)) {
        deaiViolations.push({
          file: rel,
          line: lineOf(m.index),
          kind: 'D4_ppt_bold_bullet',
          severity: d4Sev,
          match: m[0].trim(),
        });
      }
    }
    // D4 mechanical sentence-initial transitions (strictly requires >= 4 hits AND (>=25% sentences OR >=3 consecutive paragraphs))
    const transMatches = [...proseOnly.matchAll(D4_TRANSITION_RE)];
    if (transMatches.length >= 4) {
      const sents = splitIntoSentencesWithOffsets(proseOnly);
      const sentRatio = transMatches.length / Math.max(1, sents.length);
      const paras = proseOnly.split(/\n[ \t]*\n+/).map((p) => p.trim()).filter(Boolean);
      let consecRun = 0;
      let maxConsecRun = 0;
      for (const p of paras) {
        if (/^(?:Furthermore|Moreover|Additionally|Crucially|Importantly|Notably),/.test(p)) {
          consecRun++;
          if (consecRun > maxConsecRun) maxConsecRun = consecRun;
        } else {
          consecRun = 0;
        }
      }
      if (sentRatio >= 0.25 || maxConsecRun >= 3) {
        deaiViolations.push({
          file: rel,
          line: lineOf(transMatches[0].index + (transMatches[0][0].length - transMatches[0][1].length - 1)),
          kind: 'D4_mechanical_transitions',
          severity: 'warning',
          count: transMatches.length,
          match: `${transMatches.length} sentence-initial transitions (${transMatches.slice(0, 4).map((x) => `${x[1]},`).join(' ')})`,
        });
      }
    }
    for (const m of proseOnly.matchAll(D4_SLOGAN_RE)) {
      deaiViolations.push({
        file: rel,
        line: lineOf(m.index),
        kind: 'D4_paragraph_end_slogan',
        severity: 'warning',
        match: m[0].replace(/\s+/g, ' '),
      });
    }
    const d5Occupied = [];
    for (const m of proseOnly.matchAll(new RegExp(D5_ERR_RE.source, D5_ERR_RE.flags))) {
      d5Occupied.push([m.index, m.index + m[0].length]);
      deaiViolations.push({
        file: rel,
        line: lineOf(m.index),
        kind: 'D5_ai_plastic_word',
        severity: 'error',
        match: m[0].replace(/\s+/g, ' '),
      });
    }
    const proseWithoutD5Err = applyBlankRanges(proseOnly, d5Occupied);
    for (const m of proseWithoutD5Err.matchAll(new RegExp(D5_WARN_RE.source, D5_WARN_RE.flags))) {
      deaiViolations.push({
        file: rel,
        line: lineOf(m.index),
        kind: 'D5_ai_plastic_word',
        severity: 'warning',
        match: m[0].replace(/\s+/g, ' '),
      });
    }

    // Engine 5 & Engine 6 (LaTeX prose/math M1-M9 & table/figure T1-T12 — strictly isTex === true)
    if (isTex) {
      styleViolations.push(...scanStyleM1ToM7(proseOnly, strippedMasked, lineOf, rel, { allowProseBold, strictSubmission }));
      styleViolations.push(...scanProseCleanlinessV160(raw, { file: rel, allowProseBold, strictConcise }));
      const tfRes = scanTablesAndFiguresT1ToT10(strippedMasked, lineOf, rel, {
        isDoubleColumn,
        isElsevierCas,
        isIeee,
        tableCaptionPosition,
      });
      tableFigureViolations.push(...tfRes.violations);
      const effectiveAllowCaptionParens = Boolean(
        allowCaptionParens ||
          venueProfile?.captionRequiresSubfigParens === true ||
          venueProfile?.allow_caption_parens === true
      );
      const docClsForTable =
        typeof venueProfile?.document_class === 'string' && venueProfile.document_class.trim()
          ? venueProfile.document_class.trim()
          : isElsevierCas
            ? isDoubleColumn
              ? 'cas-dc'
              : 'cas-sc'
            : isIeee
              ? 'IEEEtran'
              : '';
      tableFigureViolations.push(
        ...scanCaptionConciseness(raw, {
          file: rel,
          allowCaptionParens: effectiveAllowCaptionParens,
          strictSubmission,
          strictConcise,
        }),
        ...scanTableCleanlinessAndScale(raw, {
          file: rel,
          documentClass: docClsForTable,
          strictConcise,
        }),
        ...scanDraftFloatLockToggle(raw, {
          file: rel,
          strictSubmission,
          strictConcise,
        })
      );
      allFloatLabels.push(...tfRes.floatLabels);
      for (const rk of tfRes.referencedLabels) allReferencedLabels.add(rk);
      for (const p of ['subfigure', 'subfig', 'subcaption']) if (tfRes.loadedPackages.has(p)) globalSubfigPackages.add(p);
      for (const p of ['algorithm2e', 'algpseudocode', 'algorithmic', 'algorithmicx']) if (tfRes.loadedPackages.has(p)) globalAlgoPackages.add(p);
    }

    // Engine 7a: strongClaimScan[] advisory index
    const rawLines = strippedMasked.split('\n');
    for (const sm of proseOnly.matchAll(STRONG_CLAIM_RE)) {
      const ln = lineOf(sm.index);
      strongClaimScan.push({
        file: rel,
        line: ln,
        term: sm[0],
        sentence: (rawLines[ln - 1] || '').trim().slice(0, 240),
      });
    }

    // Engine 7b & 7c: Double-blind anonymity leaks (with Acknowledgments upgraded to blocking error!) & single-blind dummy author guard
    if (doubleBlind) {
      anonymityLeaks.push(...scanAnonymity(raw, buildLineIndex(raw), rel, terms));
      for (const am of strippedMasked.matchAll(/\\(?:section|subsection|paragraph)\*?\s*\{\s*Acknowledg[^}]*\}|\\begin\{acks\}/gi)) {
        anonymityLeaks.push({
          file: rel,
          line: lineOf(am.index),
          kind: 'acknowledgments_in_double_blind',
          match: am[0].trim(),
          inComment: false,
        });
      }
    } else if (isTex) {
      const authBlockRe = /\\(?:author|affiliation|address|institute|institution|email)\s*(?:\[[^\]]*\])?\s*\{/g;
      const authorBlocks = [];
      let abm;
      while ((abm = authBlockRe.exec(strippedMasked)) !== null) {
        const open = abm.index + abm[0].length - 1;
        const end = readBalanced(strippedMasked, open, '{', '}');
        if (end < 0) continue;
        const body = strippedMasked.slice(open + 1, end - 1);
        if (/^\\author\b/.test(abm[0])) authorBlocks.push({ index: abm.index, body });
        for (const dm of body.matchAll(new RegExp(DUMMY_AUTHOR_RE.source, 'gi'))) {
          dummyAuthorViolations.push({
            file: rel,
            line: lineOf(abm.index),
            kind: 'dummy_template_author',
            match: dm[0].trim(),
          });
        }
      }
      if (parsedAuthorInfo && parsedAuthorInfo.present && parsedAuthorInfo.confirmed_authors.length > 0 && authorBlocks.length > 0) {
        const combinedAuthors = authorBlocks.map((b) => b.body.toLowerCase()).join(' ');
        const hasAnyConfirmed = parsedAuthorInfo.confirmed_authors.some((ca) => {
          const surname = firstAuthorLastName(ca);
          return (surname && combinedAuthors.includes(surname)) || combinedAuthors.includes(ca.toLowerCase());
        });
        if (!hasAnyConfirmed) {
          dummyAuthorViolations.push({
            file: rel,
            line: lineOf(authorBlocks[0].index),
            kind: 'missing_confirmed_author',
            match: authorBlocks[0].body.replace(/\s+/g, ' ').trim().slice(0, 100),
          });
        }
      }
    }
  }

  // Finalize cross-file T5 & T6 (orphan float/table/alg labels)
  if (files.length > 1) {
    if (globalSubfigPackages.size >= 2 && !tableFigureViolations.some((v) => v.rule === 'T5_conflicting_subfig_packages')) {
      tableFigureViolations.push({
        file: preparedFiles[0].rel,
        line: 1,
        rule: 'T5_conflicting_subfig_packages',
        severity: 'error',
        match: [...globalSubfigPackages].join(' + '),
        message: `Conflicting subfigure packages loaded across manuscript files: ${[...globalSubfigPackages].join(', ')}`,
      });
    }
    if (
      globalAlgoPackages.has('algorithm2e') &&
      (globalAlgoPackages.has('algpseudocode') || globalAlgoPackages.has('algorithmic') || globalAlgoPackages.has('algorithmicx')) &&
      !tableFigureViolations.some((v) => v.rule === 'T5_conflicting_algorithm_packages')
    ) {
      tableFigureViolations.push({
        file: preparedFiles[0].rel,
        line: 1,
        rule: 'T5_conflicting_algorithm_packages',
        severity: 'error',
        match: [...globalAlgoPackages].join(' + '),
        message: 'Do not mix algorithm2e with algorithmic/algpseudocode across manuscript files',
      });
    }
  }
  const isFullManuscriptScan = files.length > 1 || anyFileHasDocumentclass;
  for (const fl of allFloatLabels) {
    if (!allReferencedLabels.has(fl.key)) {
      tableFigureViolations.push({
        file: fl.file,
        line: fl.line,
        rule: 'T6_orphan_float_label',
        severity: isFullManuscriptScan ? 'error' : 'warning',
        match: `\\label{${fl.key}}`,
        message: `Uncited float/table/algorithm label "${fl.key}" is never referenced via \\ref or \\cref`,
      });
    }
  }

  // Finalize Engine 2: Acronym FSM across abstract & body scopes + --task-card contract
  const pushAcronym = (item) => acronymViolations.push(item);
  const occursBefore = (a, b) => a.fileOrder < b.fileOrder || (a.fileOrder === b.fileOrder && a.index < b.index);
  const checkedTaskCardBodyAcrs = new Set();

  if (acronymRegistry.size > 0) {
    const bodyTracker = acronymScopes.body;
    for (const [acr, reg] of acronymRegistry.entries()) {
      const exps = bodyTracker.expansions.get(acr) || [];
      const bares = bodyTracker.bareUses.get(acr) || [];
      // Single-shard check vs multi-file check
      for (const exp of exps) {
        if (reg.firstExpandIn && exp.sectionId !== reg.firstExpandIn) {
          checkedTaskCardBodyAcrs.add(acr);
          pushAcronym({
            file: exp.file,
            line: exp.line,
            acronym: reg.acronym,
            scope: 'body',
            kind: 'duplicate_expansion',
            severity: 'error',
            message: `Acronym "${reg.acronym}" is assigned first_expand_in="${reg.firstExpandIn}" in section-task-cards.json, so "${exp.sectionId}" must use "${reg.acronym}" without re-expanding`,
          });
        }
      }
      if (reg.firstExpandIn && scannedSectionIds.has(reg.firstExpandIn)) {
        checkedTaskCardBodyAcrs.add(acr);
        const ownerExps = exps.filter((e) => e.sectionId === reg.firstExpandIn);
        const ownerBares = bares.filter((b) => b.sectionId === reg.firstExpandIn);
        if (ownerExps.length === 0 && (ownerBares.length > 0 || bares.length > 0)) {
          const firstHit = ownerBares[0] || bares[0];
          pushAcronym({
            file: firstHit.file,
            line: firstHit.line,
            acronym: reg.acronym,
            scope: 'body',
            kind: 'unexpanded_first_use',
            severity: 'error',
            message: `Acronym "${reg.acronym}" must be expanded as "${reg.fullName} (${reg.acronym})" on first use in assigned section "${reg.firstExpandIn}"`,
          });
        } else if (ownerExps.length > 0 && bares.length > 0 && occursBefore(bares[0], ownerExps[0])) {
          pushAcronym({
            file: bares[0].file,
            line: bares[0].line,
            acronym: reg.acronym,
            scope: 'body',
            kind: 'unexpanded_first_use',
            severity: 'error',
            message: `Acronym "${reg.acronym}" is used bare at ${bares[0].file}:${bares[0].line} before its expansion at ${ownerExps[0].file}:${ownerExps[0].line}`,
          });
        }
        if (ownerExps.length >= 2) {
          for (const dup of ownerExps.slice(1)) {
            pushAcronym({
              file: dup.file,
              line: dup.line,
              acronym: reg.acronym,
              scope: 'body',
              kind: 'duplicate_expansion',
              severity: 'error',
              message: `Acronym "${reg.acronym}" is expanded multiple times in "${reg.firstExpandIn}" (first at line ${ownerExps[0].line})`,
            });
          }
        }
      } else if (reg.firstExpandIn && !scannedSectionIds.has(reg.firstExpandIn)) {
        // Scanning a non-owner shard (e.g. sec-03-method when first_expand_in="sec-01-intro"): bare use is valid!
        checkedTaskCardBodyAcrs.add(acr);
      }
    }
  }

  for (const scopeName of ['abstract', 'body']) {
    const tracker = acronymScopes[scopeName];
    const allAcrs = new Set([...tracker.expansions.keys(), ...tracker.bareUses.keys()]);
    for (const acr of allAcrs) {
      const exps = tracker.expansions.get(acr) || [];
      const bares = tracker.bareUses.get(acr) || [];
      const skipAlreadyHandled = scopeName === 'body' && checkedTaskCardBodyAcrs.has(acr);

      if (!skipAlreadyHandled) {
        // 1. Duplicate expansion within the same scope -> error
        if (exps.length >= 2) {
          for (const dup of exps.slice(1)) {
            pushAcronym({
              file: dup.file,
              line: dup.line,
              acronym: acr,
              scope: scopeName,
              kind: 'duplicate_expansion',
              severity: 'error',
              message: `Acronym "${acr}" is expanded ${exps.length} times in ${scopeName} (first at ${exps[0].file}:${exps[0].line})`,
            });
          }
        }

        // 2. Unexpanded first use (compares exact fileOrder + character index)
        const isAllowlisted = COMMON_ACRONYM_ALLOWLIST.has(acr.toUpperCase());
        const expandedInAbstract = (acronymScopes.abstract.expansions.get(acr) || []).length > 0;
        if (exps.length > 0 && bares.length > 0 && occursBefore(bares[0], exps[0])) {
          pushAcronym({
            file: bares[0].file,
            line: bares[0].line,
            acronym: acr,
            scope: scopeName,
            kind: 'unexpanded_first_use',
            severity: 'error',
            message: `Acronym "${acr}" is used bare at ${bares[0].file}:${bares[0].line} before its first expansion at ${exps[0].file}:${exps[0].line}`,
          });
        } else if (exps.length === 0 && bares.length > 0) {
          if (scopeName === 'body' && expandedInAbstract) {
            pushAcronym({
              file: bares[0].file,
              line: bares[0].line,
              acronym: acr,
              scope: 'body',
              kind: 'unexpanded_first_use',
              severity: 'error',
              message: `Acronym "${acr}" was expanded in the abstract but never expanded on first use in the main body (abstract and body scopes are independent)`,
            });
          } else if (!isAllowlisted) {
            const isRegError = acronymRegistry.has(acr);
            pushAcronym({
              file: bares[0].file,
              line: bares[0].line,
              acronym: acr,
              scope: scopeName,
              kind: 'unexpanded_first_use',
              severity: isRegError ? 'error' : 'warning',
              message: `Acronym "${acr}" is used without full-name expansion in ${scopeName}`,
            });
          }
        }
      }

      // 3. Single-use acronym warning (defined Full Name (ACR) once, never reused in that scope)
      if (exps.length === 1 && bares.length === 0 && !acronymRegistry.has(acr)) {
        pushAcronym({
          file: exps[0].file,
          line: exps[0].line,
          acronym: acr,
          scope: scopeName,
          kind: 'single_use_acronym',
          severity: 'warning',
          message: `Acronym "${acr}" is defined in ${scopeName} at ${exps[0].file}:${exps[0].line} but never reused; spell out the term without introducing an unused acronym`,
        });
      }
    }
  }

  // Cross-file v1.6.0 M8 (entity font & hyphen consistency) and M9 (section word envelope & figure width conservation)
  const texPreparedEntries = preparedFiles
    .filter((pf) => pf.isTex)
    .map((pf) => ({ file: pf.rel, raw: pf.raw, isTex: true }));
  let resolvedFirstWriteBudgets = null;
  if (texPreparedEntries.length > 0) {
    styleViolations.push(
      ...scanEntityFontAndHyphenConsistency(texPreparedEntries, {
        consistencyLock: effectiveConsistencyLock,
        strictConcise,
      })
    );

    const taskCardHasWordBudgets =
      isPlainObject(taskCardObj) &&
      (isPlainObject(taskCardObj.chapter_word_budgets) ||
        isPlainObject(taskCardObj.chapterBudgets) ||
        isPlainObject(taskCardObj.word_budgets) ||
        (Array.isArray(taskCardObj.sections) &&
          taskCardObj.sections.some(
            (sec) =>
              isPlainObject(sec) &&
              (sec.word_budget !== undefined ||
                sec.min_words !== undefined ||
                sec.max_words !== undefined ||
                sec.minWords !== undefined ||
                sec.maxWords !== undefined ||
                sec.target_words !== undefined ||
                sec.targetWords !== undefined)
          )));

    const venueProfileHasWordBudgets =
      isPlainObject(venueProfile) &&
      (venueProfile.enforce_chapter_budgets === true ||
        venueProfile.enforceChapterBudgets === true ||
        isPlainObject(venueProfile.chapter_word_budgets) ||
        isPlainObject(venueProfile.chapterBudgets) ||
        isPlainObject(venueProfile.exemplar_chapter_word_ranges) ||
        isPlainObject(venueProfile.exemplarChapterWordRanges) ||
        isPlainObject(venueProfile.exemplar_word_budgets) ||
        isPlainObject(venueProfile.reference_word_budgets));

    const shouldActivateFirstWriteBudgets =
      !effectiveBaselineProfile &&
      (Boolean(checkChapterBudgets) ||
        hasExplicitChapterBudgetsArg ||
        Boolean(authorDecisionsAbs) ||
        isPlainObject(effectiveAuthorDecisions) ||
        Boolean(writingStandardsAbs) ||
        taskCardHasWordBudgets ||
        venueProfileHasWordBudgets);

    if (shouldActivateFirstWriteBudgets) {
      let writingStandardsTexts = null;
      if (writingStandardsAbs) {
        writingStandardsTexts = loadSafeWritingStandardsTexts(writingStandardsAbs, cwdBase, '--writing-standards');
      } else {
        for (const relCand of ['work/02-style/output', 'inputs/writing-standards']) {
          const candAbs = path.join(cwdBase, ...relCand.split('/'));
          if (!fs.existsSync(candAbs)) continue;
          try {
            const loaded = loadSafeWritingStandardsTexts(candAbs, cwdBase, '--writing-standards');
            if (loaded) {
              writingStandardsTexts = loaded;
              break;
            }
          } catch {
            // Skip unsafe symlinked auto-discovery candidate without breaking normal execution
          }
        }
      }
      resolvedFirstWriteBudgets = resolveFirstWriteChapterBudgets({
        explicitBudgets: explicitBudgetsSpec,
        authorDecisions: effectiveAuthorDecisions,
        taskCard: taskCardObj,
        writingStandardsTexts,
        venueProfile,
        documentClass: detectedDocClass,
        classOptions: detectedClassOptions,
        preambleTex: detectedPreambleTex,
      });
    }

    if (effectiveBaselineProfile || resolvedFirstWriteBudgets) {
      const mergedCompanionFiles = new Set();
      if (Array.isArray(effectiveBaselineProfile?.companionTargets)) {
        for (const ct of effectiveBaselineProfile.companionTargets) {
          if (typeof ct === 'string' && ct.trim()) mergedCompanionFiles.add(ct.trim().replace(/\\/g, '/'));
        }
      }
      for (const spec of normalizedExtraCompanions) {
        mergedCompanionFiles.add(spec.replace(/\\/g, '/'));
        try {
          const specAbs = resolveInsideWorkspace(spec, cwd, '--companion-tex', { mustExist: false });
          if (specAbs) mergedCompanionFiles.add(relPosix(cwd, specAbs));
        } catch {
          // Ignore unresolvable companion path string here
        }
      }

      styleViolations.push(
        ...scanSectionWordEnvelope(texPreparedEntries, {
          baselineProfile: effectiveBaselineProfile,
          exemptSections: exemptWordEnvelopeSections,
          chapterWordOverrides: contractChapterWordOverrides,
          firstWriteBudgets: resolvedFirstWriteBudgets,
          taskCard: taskCardObj,
          companionFiles: [...mergedCompanionFiles],
          strictConcise,
        })
      );
    }
  }

  if (strictConcise) {
    for (const sv of styleViolations) {
      if (sv.severity === 'warning') sv.severity = 'error';
    }
    for (const tfv of tableFigureViolations) {
      if (tfv.severity === 'warning') tfv.severity = 'error';
    }
  }

  // Mode E incremental diff filter (--diff-only-against <baseline-dir>)
  const baselineInheritedAdvisories = [];
  if (diffBaseAbs) {
    const baseSt = fs.statSync(diffBaseAbs);
    const snapshotSubDir = baseSt.isDirectory() && fs.existsSync(path.join(diffBaseAbs, 'snapshot')) && fs.statSync(path.join(diffBaseAbs, 'snapshot')).isDirectory()
      ? path.join(diffBaseAbs, 'snapshot')
      : diffBaseAbs;
    const rawSpecs = Array.isArray(texPaths)
      ? texPaths.map((s) => String(s).trim()).filter(Boolean)
      : String(texPaths || '')
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
    const singleRootDir =
      rawSpecs.length === 1 && fs.existsSync(path.resolve(cwd || process.cwd(), rawSpecs[0])) && fs.statSync(path.resolve(cwd || process.cwd(), rawSpecs[0])).isDirectory()
        ? path.resolve(cwd || process.cwd(), rawSpecs[0])
        : null;

    const changedLinesByRel = new Map();
    for (const pf of preparedFiles) {
      let matchedBaseFile = null;
      if (baseSt.isFile()) {
        matchedBaseFile = diffBaseAbs;
      } else {
        const candidates = [];
        if (singleRootDir && isInside(singleRootDir, pf.abs)) {
          candidates.push(path.join(snapshotSubDir, path.relative(singleRootDir, pf.abs)));
        }
        const strippedKnownPrefix = pf.rel.replace(/^(?:work\/09-revisions\/working-copy|work\/07-latex\/pass-[ab]\/build)\//, '');
        if (strippedKnownPrefix !== pf.rel) {
          candidates.push(path.join(snapshotSubDir, ...strippedKnownPrefix.split('/')));
        }
        candidates.push(path.join(snapshotSubDir, ...pf.rel.split('/')));
        if (preparedFiles.length === 1) {
          candidates.push(path.join(snapshotSubDir, path.basename(pf.abs)));
        }
        for (const cand of candidates) {
          if (fs.existsSync(cand) && fs.statSync(cand).isFile()) {
            const safeInfo = inspectSafeSourcePath(cand, cwd || process.cwd(), '--diff-only-against');
            if (safeInfo.isFile) {
              matchedBaseFile = safeInfo.realPath;
              break;
            }
          }
        }
      }
      if (matchedBaseFile) {
        changedLinesByRel.set(pf.rel, computeChangedLineNumbers(readText(matchedBaseFile), pf.raw));
      }
    }

    const isLineChanged = (fileRel, lineNum) => {
      if (!changedLinesByRel.has(fileRel)) return true; // Brand-new file
      return changedLinesByRel.get(fileRel).has(lineNum);
    };
    const filterByDiff = (arr, category, formatDetail, keepAlwaysPred = null) => {
      let writeIdx = 0;
      for (let i = 0; i < arr.length; i++) {
        const item = arr[i];
        if ((keepAlwaysPred && keepAlwaysPred(item)) || isLineChanged(item.file, item.line)) {
          arr[writeIdx++] = item;
        } else {
          baselineInheritedAdvisories.push({
            category,
            file: item.file,
            line: item.line,
            detail: formatDetail(item),
          });
        }
      }
      arr.length = writeIdx;
    };

    filterByDiff(numericDrift, 'numericDrift', (d) => `numeric drift: "${d.value}"`);
    filterByDiff(unitMismatch, 'unitMismatch', (u) => `unit mismatch: "${u.match}"`);
    filterByDiff(aiSlop, 'aiSlop', (a) => `AI-slop phrase "${a.phrase}"`);
    filterByDiff(revisionPatchPhrases, 'revisionPatchPhrases', (r) => `reviewer-facing patch phrase "${r.phrase}"`);
    filterByDiff(quarantineHits, 'quarantineHits', (q) => `quarantined exemplar term "${q.term}"`);
    filterByDiff(ngramOverlaps, 'ngramOverlaps', (o) => `verbatim overlap with exemplar ${o.exemplar}: "${o.excerpt}"`);
    filterByDiff(anonymityLeaks, 'anonymityLeaks', (l) => `anonymity leak (${l.kind}): ${l.match}`);
    filterByDiff(dummyAuthorViolations, 'dummyAuthorViolations', (da) => `author metadata violation (${da.kind}): ${da.match}`);
    filterByDiff(
      bodyCleanlinessViolations,
      'bodyCleanlinessViolations',
      (bc) => `body cleanliness (${bc.kind}): "${bc.match}"`,
      (bc) => Boolean((strictSubmission && bc.kind === 'unresolved_authorcheck') || bc.kind === 'dangerous_tex_primitive')
    );
    filterByDiff(acronymViolations, 'acronymViolations', (av) => `acronym (${av.kind} in ${av.scope}): ${av.message}`);
    filterByDiff(terminologyViolations, 'terminologyViolations', (tv) => `terminology violation: avoid "${tv.match}", prefer "${tv.canonical}"`);
    filterByDiff(deaiViolations, 'deaiViolations', (dv) => `de-AI (${dv.kind}): "${dv.match}"`);
    filterByDiff(
      styleViolations,
      'styleViolations',
      (sv) => `style (${sv.rule}): ${sv.message}`,
      (sv) => sv.rule === 'M9_section_word_envelope'
    );
    filterByDiff(tableFigureViolations, 'tableFigureViolations', (tfv) => `table/figure (${tfv.rule}): ${tfv.message}`);
  }

  // Push blocking errors vs warnings across all engines
  for (const d of numericDrift) errors.push(`${d.file}:${d.line}: numeric drift: "${d.value}" is not registered in frozen-metrics.json`);
  for (const u of unitMismatch) errors.push(`${u.file}:${u.line}: unit mismatch: absolute gain "${u.match}" (${u.metric_id}) must be written as pp / percentage points, not %`);
  for (const a of aiSlop) errors.push(`${a.file}:${a.line}: AI-slop phrase "${a.phrase}"${a.count ? ` x${a.count}` : ''}`);
  for (const r of revisionPatchPhrases) errors.push(`${r.file}:${r.line}: reviewer-facing patch phrase "${r.phrase}" must not appear in manuscript body prose`);
  for (const q of quarantineHits) errors.push(`${q.file}:${q.line}: quarantined exemplar term "${q.term}"`);
  for (const o of ngramOverlaps) errors.push(`${o.file}:${o.line}: ${o.words ? `${o.words}-word` : `${o.chars}-char`} verbatim overlap with exemplar ${o.exemplar}: "${o.excerpt}"`);
  for (const l of anonymityLeaks) errors.push(`${l.file}:${l.line}: anonymity leak (${l.kind}${l.inComment ? ', in % comment' : ''}): ${l.match}`);
  for (const da of dummyAuthorViolations) errors.push(`${da.file}:${da.line}: author metadata violation (${da.kind}): ${da.match}`);
  for (const bc of bodyCleanlinessViolations) {
    const msg = `${bc.file}:${bc.line}: body cleanliness (${bc.kind}): "${bc.match}"`;
    if (bc.severity === 'error') errors.push(msg);
    else warnings.push(msg);
  }
  for (const av of acronymViolations) {
    const msg = `${av.file}:${av.line}: acronym (${av.kind} in ${av.scope}): ${av.message}`;
    if (av.severity === 'error') errors.push(msg);
    else warnings.push(msg);
  }
  for (const tv of terminologyViolations) {
    const msg = `${tv.file}:${tv.line}: terminology violation: avoid "${tv.match}", prefer canonical "${tv.canonical}"`;
    if (tv.severity === 'error') errors.push(msg);
    else warnings.push(msg);
  }
  for (const dv of deaiViolations) {
    const msg = `${dv.file}:${dv.line}: de-AI (${dv.kind}): "${dv.match}"`;
    if (dv.severity === 'error') errors.push(msg);
    else warnings.push(msg);
  }
  for (const sv of styleViolations) {
    const msg = `${sv.file}:${sv.line}: style (${sv.rule}): ${sv.message} ("${sv.match}")`;
    if (sv.severity === 'error') errors.push(msg);
    else warnings.push(msg);
  }
  for (const tfv of tableFigureViolations) {
    const msg = `${tfv.file}:${tfv.line}: table/figure (${tfv.rule}): ${tfv.message}`;
    if (tfv.severity === 'error') errors.push(msg);
    else warnings.push(msg);
  }
  for (const p of proseWarnings) warnings.push(`${p.file}: ${p.message}`);

  return {
    ok: errors.length === 0,
    filesScanned: files.map((f) => relPosix(cwd, f)),
    numericDrift,
    unitMismatch,
    aiSlop,
    revisionPatchPhrases,
    proseWarnings,
    quarantineHits,
    ngramOverlaps,
    anonymityLeaks,
    dummyAuthorViolations,
    pendingAuthorChecks,
    bodyCleanlinessViolations,
    acronymViolations,
    terminologyViolations,
    deaiViolations,
    styleViolations,
    tableFigureViolations,
    baselineInheritedAdvisories,
    strongClaimScan,
    chapterBudgetsResolved: resolvedFirstWriteBudgets,
    errors,
    warnings,
  };
}

// =============================================================================================
// Subcommand 9: stage-deliverable (3-zone clean-room assembly + SHA-256 template guard)
// =============================================================================================

export const LATEX_BUILD_GARBAGE_RE =
  /\.(?:aux|log|out|bbl|blg|synctex(?:\.gz)?|fdb_latexmk|fls|toc|lof|lot|bcf|run\.xml|nav|snm|vrb|xdv|bak)$/i;

const READ_ONLY_TOP_DIRS = new Set(['inputs', 'src', 'data', 'results', 'raw', 'code', 'datasets']);
const TEMPLATE_MACRO_EXT_RE = /\.(?:cls|sty|bst)$/i;
const TEMPLATE_AUX_ASSET_EXT_RE = /\.(?:clo|def|cfg|fd|bbx|cbx|lbx)$/i;

function atomicWriteBuffer(targetPath, buf) {
  const dir = path.dirname(targetPath);
  fs.mkdirSync(dir, { recursive: true });
  const tmpPath = `${targetPath}.tmp.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}`;
  try {
    fs.writeFileSync(tmpPath, buf);
    try {
      fs.renameSync(tmpPath, targetPath);
    } catch {
      fs.copyFileSync(tmpPath, targetPath);
    }
  } finally {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {
      /* ignore */
    }
  }
}

function sha256Buffer(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function isControlPlaneRelPath(rel) {
  const norm = String(rel || '').replace(/\\/g, '/').replace(/^\/+/, '').replace(/\/+$/, '');
  if (!norm) return false;
  const lower = norm.toLowerCase();
  const slugPrefix = `.${pluginSlug().toLowerCase()}`;
  if (lower === slugPrefix || lower.startsWith(`${slugPrefix}/`)) return true;
  const probe = `${norm}/__probe__`;
  const lowerProbe = `${lower}/__probe__`;
  for (const glob of CONTROL_PLANE_GLOBS) {
    const re = relGlobToRegExp(glob);
    if (re.test(norm) || re.test(probe) || re.test(lower) || re.test(lowerProbe)) return true;
  }
  return false;
}

function assertNotControlPlaneTarget(absTarget, root, label) {
  const realRoot = resolveDeepestRealPath(path.resolve(root));
  const realTarget = resolveDeepestRealPath(path.resolve(absTarget));
  const rel = path.relative(realRoot, realTarget).replace(/\\/g, '/');
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) {
    throw usageError(`${label}: output directory must stay strictly inside --cwd`);
  }
  if (isControlPlaneRelPath(rel)) {
    throw usageError(`${label}: refusing to write into protected control-plane directory "${rel}"`);
  }
}

function assertNotProtectedOutputTarget(absTarget, root, label) {
  const realRoot = resolveDeepestRealPath(path.resolve(root));
  const realTarget = resolveDeepestRealPath(path.resolve(absTarget));
  const rel = path.relative(realRoot, realTarget).replace(/\\/g, '/');
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) {
    throw usageError(`${label}: output directory must stay strictly inside --cwd`);
  }
  if (isControlPlaneRelPath(rel)) {
    throw usageError(`${label}: refusing to write into protected control-plane directory "${rel}"`);
  }
  const firstSeg = rel.split('/')[0].toLowerCase();
  if (READ_ONLY_TOP_DIRS.has(firstSeg)) {
    throw usageError(`${label}: refusing to stage deliverables into protected read-only directory "${rel}"`);
  }
}

/**
 * Verifies every existing path component from `root` through `outRootAbs` to `destAbs` via `fs.lstatSync`
 * (blocking symbolic links and Windows NTFS junctions on the output path) and enforces read-only target protection.
 */
function assertSafeOutputTarget(destAbs, outRootAbs, root, label) {
  const rootResolved = path.resolve(root);
  const outResolved = path.resolve(outRootAbs);
  const destResolved = path.resolve(destAbs);
  const relFromOut = path.relative(outResolved, destResolved);
  if (relFromOut.startsWith('..') || path.isAbsolute(relFromOut)) {
    throw usageError(`${label}: target "${relPosix(rootResolved, destResolved)}" resolves outside output root`);
  }
  const relFromRoot = path.relative(rootResolved, destResolved);
  if (!relFromRoot || relFromRoot.startsWith('..') || path.isAbsolute(relFromRoot)) {
    throw usageError(`${label}: output target must stay strictly inside --cwd`);
  }
  let cur = rootResolved;
  for (const seg of relFromRoot.split(/[\\/]+/).filter(Boolean)) {
    cur = path.join(cur, seg);
    let lst = null;
    try {
      lst = fs.lstatSync(cur);
    } catch {
      lst = null;
    }
    if (lst && lst.isSymbolicLink()) {
      throw usageError(`${label}: symbolic link or NTFS junction in output path rejected ("${relPosix(rootResolved, cur)}")`);
    }
  }
  assertNotProtectedOutputTarget(destResolved, rootResolved, label);
}

function inspectSafeSourcePath(entryAbs, root, label) {
  let lst;
  try {
    lst = fs.lstatSync(entryAbs);
  } catch {
    throw usageError(`${label}: not found "${relPosix(root, entryAbs)}"`);
  }
  if (lst.isSymbolicLink()) {
    let realTarget;
    try {
      realTarget = fs.realpathSync.native ? fs.realpathSync.native(entryAbs) : fs.realpathSync(entryAbs);
    } catch {
      throw usageError(`${label}: dangling symbolic link rejected ("${relPosix(root, entryAbs)}")`);
    }
    if (!isInside(root, realTarget)) {
      throw usageError(`${label}: symbolic link escapes workspace ("${relPosix(root, entryAbs)}")`);
    }
    const st = fs.statSync(realTarget);
    return { realPath: realTarget, isDir: st.isDirectory(), isFile: st.isFile() };
  }
  return { realPath: entryAbs, isDir: lst.isDirectory(), isFile: lst.isFile() };
}

function walkSafeSourceFiles(dirAbs, root, label, maxDepth = 10) {
  const rootInfo = inspectSafeSourcePath(dirAbs, root, label);
  if (!rootInfo.isDir) throw usageError(`${label}: expected a directory at "${relPosix(root, dirAbs)}"`);
  const visitedDirs = new Set();
  const files = [];

  const rec = (curAbs, curRel, depth) => {
    const info = inspectSafeSourcePath(curAbs, root, label);
    const visitKey = process.platform === 'win32' ? info.realPath.toLowerCase() : info.realPath;
    if (visitedDirs.has(visitKey) || depth > maxDepth) return;
    visitedDirs.add(visitKey);
    const entries = fs.readdirSync(curAbs).sort((a, b) => a.localeCompare(b));
    for (const name of entries) {
      if (name === '.git' || name === 'node_modules' || /\.tmp\.\d+\./.test(name)) continue;
      const childAbs = path.join(curAbs, name);
      const childRel = curRel ? `${curRel}/${name}` : name;
      const childInfo = inspectSafeSourcePath(childAbs, root, label);
      if (childInfo.isDir) rec(childAbs, childRel, depth + 1);
      else if (childInfo.isFile) files.push({ abs: childAbs, realPath: childInfo.realPath, rel: childRel, name });
    }
  };
  rec(dirAbs, '', 0);
  return files;
}

function escapePipeCell(val) {
  return String(val ?? '-').replace(/\r?\n+/g, ' ').replace(/\|/g, '\\|').trim() || '-';
}

function formatNotationValue(val) {
  if (val === null || val === undefined) return '-';
  if (Array.isArray(val)) return val.map((x) => (typeof x === 'object' ? JSON.stringify(x) : String(x))).join(', ') || '-';
  if (typeof val === 'object') {
    return (
      Object.entries(val)
        .filter(([k, v]) => !FORBIDDEN_OBJECT_KEYS.has(k) && v !== undefined && v !== null && String(v).trim() !== '')
        .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : String(v)}`)
        .join('; ') || '-'
    );
  }
  return String(val);
}

function renderSevenSectionGlossaryMarkdown(glossaryJson, sourceRel = 'work/02-style/output/terminology-glossary.json') {
  const g = isPlainObject(glossaryJson) ? glossaryJson : {};
  const domain = typeof g.domain === 'string' && g.domain.trim() ? g.domain.trim() : 'Target Research Domain';
  const preferred = Array.isArray(g.preferred_terms) ? g.preferred_terms.filter(isPlainObject) : [];
  const methodTermsRaw = Array.isArray(g.project_method_terms)
    ? g.project_method_terms
    : Array.isArray(g.method_terms)
      ? g.method_terms
      : [];
  const methodTerms = methodTermsRaw.filter(isPlainObject);
  const acronymsRaw = Array.isArray(g.acronyms)
    ? g.acronyms
    : Array.isArray(g.acronym_registry)
      ? g.acronym_registry
      : [];
  const acronyms = acronymsRaw.filter(isPlainObject);
  const verbCollocationsRaw = Array.isArray(g.verb_collocations)
    ? g.verb_collocations
    : Array.isArray(g.acronyms_and_collocations)
      ? g.acronyms_and_collocations
      : [];
  const verbCollocations = verbCollocationsRaw.filter(isPlainObject);
  const mathNotation = Array.isArray(g.math_notation) ? g.math_notation.filter(isPlainObject) : [];
  const notationObj = isPlainObject(g.notation_conventions) ? g.notation_conventions : null;
  const notationArr = Array.isArray(g.notation_conventions) ? g.notation_conventions.filter(isPlainObject) : [];
  const datasetsRaw = Array.isArray(g.models_datasets_metrics)
    ? g.models_datasets_metrics
    : Array.isArray(g.datasets_and_baselines)
      ? g.datasets_and_baselines
      : [];
  const datasets = datasetsRaw.filter(isPlainObject);
  const pendingOrRejected = Array.isArray(g.pending_or_rejected_terms) ? g.pending_or_rejected_terms.filter(isPlainObject) : [];
  const corpusSources = Array.isArray(g.corpus_sources) ? g.corpus_sources : [];

  const lines = [
    '# 专业术语与符号速查表（Terminology & Notation Glossary）',
    '',
    `- **研究领域（Domain）**：${domain}`,
    '',
    '## 1. 任务与领域术语',
    '',
  ];
  if (preferred.length > 0) {
    const hasIds = preferred.some((pt) => typeof pt.id === 'string' && pt.id.trim());
    if (hasIds) {
      lines.push('| ID | 标准术语（Canonical） | 使用条件与易混规范（Notes） |', '| :--- | :--- | :--- |');
      for (const pt of preferred) {
        const note = pt.usage_conditions_and_pitfalls || pt.usage_conditions || pt.notes || '全文保持统一拼写与大小写';
        lines.push(`| \`${escapePipeCell(pt.id || '-')}\` | \`${escapePipeCell(pt.canonical || '-')}\` | ${escapePipeCell(note)} |`);
      }
    } else {
      lines.push('| 标准术语（Canonical） | 说明与首用规范（Notes） |', '| :--- | :--- |');
      for (const pt of preferred) {
        const note = pt.usage_conditions_and_pitfalls || pt.usage_conditions || pt.notes || '全文保持统一拼写与大小写';
        lines.push(`| \`${escapePipeCell(pt.canonical || '-')}\` | ${escapePipeCell(note)} |`);
      }
    }
  } else {
    lines.push('- 参见正文核心概念定义，全文同一概念严守唯一英文主术语。');
  }

  lines.push('', '## 2. 方法与模块专名', '');
  if (methodTerms.length > 0) {
    const hasOriginOrId = methodTerms.some((mt) => mt.id || mt.origin_type);
    if (hasOriginOrId) {
      lines.push('| ID | 模块/机制标准名 | 来源属性 | 职责与使用边界 |', '| :--- | :--- | :--- | :--- |');
      for (const mt of methodTerms) {
        const desc = mt.usage_conditions_and_pitfalls || mt.notes || mt.role || mt.description || '-';
        lines.push(
          `| \`${escapePipeCell(mt.id || '-')}\` | \`${escapePipeCell(mt.canonical || mt.name || mt.term || '-')}\` | ${escapePipeCell(mt.origin_type || '-')} | ${escapePipeCell(desc)} |`
        );
      }
    } else {
      lines.push('| 模块/机制标准名 | 职责描述 |', '| :--- | :--- |');
      for (const mt of methodTerms) {
        const desc = mt.usage_conditions_and_pitfalls || mt.notes || mt.role || mt.description || '-';
        lines.push(`| \`${escapePipeCell(mt.canonical || mt.name || mt.term || '-')}\` | ${escapePipeCell(desc)} |`);
      }
    }
  } else {
    lines.push('- 自提方法与子模块名称已在正文中统一锁定，严禁同物异名混用。');
  }

  lines.push('', '## 3. 缩略语与首次展开规范', '');
  if (acronyms.length > 0) {
    lines.push('| 缩写 | 标准全称 | 首次展开位置 |', '| :--- | :--- | :--- |');
    for (const ac of acronyms) {
      lines.push(
        `| \`${escapePipeCell(ac.acronym || '-')}\` | ${escapePipeCell(ac.full_name || ac.expansion || '-')} | ${escapePipeCell(ac.first_expand_in || '摘要与正文各自首现处')} |`
      );
    }
  } else {
    lines.push('- 摘要（Abstract）与正文（Main Body）各自独立执行首次全称展开 `Full Name (ACR)`，后续仅用缩写，严禁重复展开。');
  }
  if (verbCollocations.length > 0) {
    lines.push('', '### 3.2 高频地道动词与介词搭配（Verb & Preposition Collocations）', '');
    lines.push('| 标准搭配（Collocation） | 适用语境与语义 | 禁用中式/生硬搭配 |', '| :--- | :--- | :--- |');
    for (const vc of verbCollocations) {
      const coll = vc.collocation || vc.verb || vc.pattern || vc.canonical || '-';
      const ctx = vc.scenario || vc.usage || vc.meaning || vc.notes || '-';
      const avoid = Array.isArray(vc.avoid)
        ? vc.avoid.join(', ')
        : vc.avoid || vc.anti_pattern || vc.avoid_variants?.join(', ') || '-';
      lines.push(`| \`${escapePipeCell(coll)}\` | ${escapePipeCell(ctx)} | ${escapePipeCell(avoid)} |`);
    }
  }

  lines.push('', '## 4. 数学符号与算子约定', '');
  const notationEntries = notationObj
    ? Object.entries(notationObj).filter(([k, v]) => !FORBIDDEN_OBJECT_KEYS.has(k) && v !== undefined && v !== null && String(formatNotationValue(v)).trim() !== '-')
    : [];
  if (mathNotation.length > 0 || notationArr.length > 0 || notationEntries.length > 0) {
    if (mathNotation.length > 0 || notationArr.length > 0) {
      lines.push('| 符号 | 含义与维度 |', '| :--- | :--- |');
      for (const mn of [...mathNotation, ...notationArr]) {
        lines.push(`| \`${escapePipeCell(mn.symbol || mn.category || '-')}\` | ${escapePipeCell(mn.meaning || mn.convention || mn.notes || '-')} |`);
      }
    }
    if (notationEntries.length > 0) {
      if (mathNotation.length > 0 || notationArr.length > 0) lines.push('');
      lines.push('| 符号类别（Category） | 排版与记号规范（Convention） |', '| :--- | :--- |');
      for (const [k, v] of notationEntries) {
        lines.push(`| \`${escapePipeCell(k)}\` | ${escapePipeCell(formatNotationValue(v))} |`);
      }
    }
  } else {
    lines.push('- 多字母算子统一采用正体（如 `\\operatorname{softmax}`、`\\operatorname{argmin}`），标量、向量、矩阵、集合符号全篇零重名冲突。');
  }

  lines.push('', '## 5. 数据集与对比基线标准写法', '');
  if (datasets.length > 0) {
    lines.push('| 标准名称 | 类别 | 备注 |', '| :--- | :--- | :--- |');
    for (const ds of datasets) {
      const note = ds.notes || ds.usage_conditions_and_pitfalls || ds.metric_unit || '-';
      lines.push(`| \`${escapePipeCell(ds.name || ds.canonical || ds.term || '-')}\` | ${escapePipeCell(ds.kind || ds.category || 'benchmark')} | ${escapePipeCell(note)} |`);
    }
  } else {
    lines.push('- 数据集、评测指标与对比方法拼写严格对齐官方原论文与实验表格。');
  }

  lines.push('', '## 6. 禁用同义变体对照表', '');
  const withAvoid = [...preferred, ...methodTerms].filter((pt) => Array.isArray(pt.avoid_variants) && pt.avoid_variants.length > 0);
  if (withAvoid.length > 0) {
    lines.push('| 标准写法（Canonical） | 禁用变体（Avoid Variants） |', '| :--- | :--- |');
    for (const pt of withAvoid) {
      const canon = pt.canonical || pt.name || pt.term || '-';
      lines.push(`| \`${escapePipeCell(canon)}\` | ${pt.avoid_variants.map((v) => `\`${escapePipeCell(v)}\``).join(', ')} |`);
    }
  } else {
    lines.push('- 无额外禁用同义变体记录。');
  }
  if (pendingOrRejected.length > 0) {
    lines.push('', '### 6.2 待核与禁用隔离词（Pending / Rejected Quarantine Zone）', '');
    lines.push('| 词条（Term） | 状态（Status） | 限制条件或禁用原因 |', '| :--- | :--- | :--- |');
    for (const pr of pendingOrRejected) {
      const term = pr.term || pr.canonical || pr.name || '-';
      const status = pr.status || '-';
      const reason = pr.usage_restriction || pr.rejection_reason || pr.reason || pr.notes || '-';
      lines.push(`| \`${escapePipeCell(term)}\` | \`${escapePipeCell(status)}\` | ${escapePipeCell(reason)} |`);
    }
  }

  lines.push('', '## 7. 来源简表', '', `- 术语库源账本：\`${sourceRel}\``);
  if (corpusSources.length > 0) {
    for (const cs of corpusSources) {
      if (typeof cs === 'string' && cs.trim()) {
        lines.push(`- 语料来源：${cs.trim()}`);
      } else if (isPlainObject(cs)) {
        const idPart = cs.id || cs.exemplar_id || cs.code || 'source';
        const titlePart = cs.title || cs.citation || cs.path || cs.source_pdf || '-';
        const venuePart = cs.venue || cs.year ? ` (${[cs.venue, cs.year].filter(Boolean).join(', ')})` : '';
        lines.push(`- \`${idPart}\`：${titlePart}${venuePart}`);
      }
    }
  }
  lines.push('');
  return lines.join('\n');
}

function renderFourSectionDeliveryNote({
  paperFolderName,
  copiedFiles,
  strippedGarbageFiles,
  templateChecksums,
  pendingAuthorChecks,
}) {
  const mainTex = copiedFiles.find((f) => f === 'main.tex') || copiedFiles.find((f) => /\.tex$/i.test(f) && !f.includes('/')) || 'main.tex';
  const hasPdf = copiedFiles.includes('main.pdf');
  const hasBib = copiedFiles.includes('references.bib');

  const lines = [
    '# 论文成品交付说明（Paper Delivery Note）',
    '',
    '## 1. 成果与入口',
    '',
    `- **独立成品工程目录**：\`${paperFolderName}/\`（可直接打包 ZIP 上传 Overleaf 或投稿系统）`,
    `- **主文档入口**：\`${paperFolderName}/${mainTex}\``,
    `- **参考文献库**：${hasBib ? `\`${paperFolderName}/references.bib\`` : '未附带独立 `references.bib`'}`,
    `- **编译成品 PDF**：${hasPdf ? `\`${paperFolderName}/main.pdf\`` : '当前环境为源码交付模式（请在 Overleaf 或本地 TeX 环境编译生成 PDF）'}`,
    '- **随稿专业术语表**：`terminology-glossary.md`',
    '',
    '## 2. 已完成的验证',
    '',
    `- **编译中间垃圾剥离**：已自动清理 ${strippedGarbageFiles.length} 个中间文件（\`.aux/.log/.out/.bbl/.blg/.synctex.gz/.fdb_latexmk/.fls\` 等零残留）。`,
  ];
  if (templateChecksums.length > 0) {
    lines.push('- **官方模板 `.cls/.sty/.bst` SHA-256 零篡改核验**：');
    for (const tc of templateChecksums) {
      lines.push(`  - \`${tc.file}\`: \`${tc.sha256}\` (\`verified=${tc.verified}\`)`);
    }
  } else {
    lines.push('- **官方模板核验**：使用标准文档类，无外部私有 `.cls/.sty/.bst` 改动。');
  }

  lines.push('', '## 3. 待处理事项及影响', '');
  if (pendingAuthorChecks.length === 0) {
    lines.push('- **0 项待填 `\\authorcheck`**：全稿无待作者补充的真实缺口，可直接进入终版编译与投稿检查。');
  } else {
    lines.push(`- 共计 **${pendingAuthorChecks.length} 项待作者确认/补充事项（\`\\authorcheck{...}\`）**，请在正式提交前逐项替换为真实信息并移除宏包裹：`);
    for (const item of pendingAuthorChecks) {
      lines.push(`  - \`${paperFolderName}/${item.file}:${item.line}\` — ${item.content}`);
    }
  }

  lines.push(
    '',
    '## 4. 继续使用',
    '',
    `- **本地编译**：进入 \`${paperFolderName}/\` 执行 \`latexmk -pdf -interaction=nonstopmode ${mainTex}\`（或 \`pdflatex -> bibtex -> pdflatex -> pdflatex\`）。`,
    `- **Overleaf 上传**：将 \`${paperFolderName}/\` 文件夹整体压缩为 \`.zip\` 后上传至 Overleaf 新建项目即可直接编译。`,
    `- **投稿前清零终检**：填完所有待办后可运行 \`node "<plugin-root>/hooks/paper-tools-cli.mjs" manuscript-lint --cwd "<project-cwd>" --tex "deliverables/${paperFolderName}" --strict-submission\` 确认零残留占位符。`,
    ''
  );
  return lines.join('\n');
}

const CJK_SECTION_SLUG_MAP = [
  [/^(?:abstract|摘要)\b/i, 'abstract'],
  [/^(?:introduction|引言|绪论)\b/i, 'introduction'],
  [/^(?:related\s+work|literature\s+review|prior\s+work|相关工作|文献综述)\b/i, 'related-work'],
  [/^(?:background|preliminaries|problem\s+formulation|problem\s+setup|背景|预备知识|问题定义)\b/i, 'background'],
  [/^(?:method(?:ology|s)?|approach|proposed\s+(?:method|framework)|framework|architecture|方法|模型与方法)\b/i, 'method'],
  [/^(?:experiments?|experimental\s+(?:setup|evaluation|results)|evaluation|实验|实验设置)\b/i, 'experiments'],
  [/^(?:results?(?:\s+and\s+(?:discussion|analysis))?|结果|实验结果)\b/i, 'results'],
  [/^(?:discussion|ablation(?:\s+study)?|analysis|limitations?|讨论|消融实验|局限性)\b/i, 'discussion'],
  [/^(?:conclusion(?:s)?(?:\s+and\s+future\s+work)?|summary|结论|总结)\b/i, 'conclusion'],
  [/^(?:acknowledg(?:e)?ments?|致谢)\b/i, 'acknowledgments'],
  [/^(?:references|bibliography|参考文献)\b/i, 'references'],
  [/^(?:appendix|appendices|supplementary(?:\s+material)?|附录)\b/i, 'appendix'],
];

function sanitizeSafeSlug(raw, fallback = 'paper') {
  const ascii = deaccent(String(raw || ''))
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-');
  let slug = trimEdgeCharsLinear(ascii, /-/);
  if (slug.length > 64) slug = trimEdgeCharsLinear(slug.slice(0, 64), /-/);
  if (!slug || FORBIDDEN_OBJECT_KEYS.has(slug) || WIN_RESERVED_DEVICE_SEG_RE.test(slug)) {
    return fallback;
  }
  return slug;
}

function slugifyChapterHeading(rawHeading, index = 1) {
  const cleaned = String(rawHeading || '')
    .replace(/^#{1,6}\s+/, '')
    .replace(/^(?:(?:section|chapter|part)\s+)?[ivxlcdm0-9]+(?:\.[0-9]+)*[.):\s-]*/i, '')
    .replace(/^[第][一二三四五六七八九十百0-9]+[章节部分][、.:\s-]*/, '')
    .trim();
  for (const [re, canonicalSlug] of CJK_SECTION_SLUG_MAP) {
    if (re.test(cleaned)) {
      if (canonicalSlug === 'appendix') {
        const appLetter = /^(?:appendix|附录)\s*([a-z0-9])\b/i.exec(cleaned);
        return appLetter ? `appendix-${appLetter[1].toLowerCase()}` : 'appendix';
      }
      return canonicalSlug;
    }
  }
  return sanitizeSafeSlug(cleaned, `section-${String(index).padStart(2, '0')}`);
}

function extractLastVerdictToken(text) {
  const re = /VERDICT:\s*(PASS|REVISE|UNREADABLE)\b/gi;
  let m;
  let last = null;
  while ((m = re.exec(String(text || ''))) !== null) last = m[1].toUpperCase();
  return last;
}

function splitMarkdownIntoChapters(mdText, { exemplarId = 'paper-01', pdfSlug = 'paper-01' } = {}) {
  const normalized = String(mdText || '').replace(/\r\n?/g, '\n');
  const lines = normalized.split('\n');
  const fenceRanges = collectMarkdownFenceRanges(normalized);
  const lineStarts = [0];
  for (let i = 0; i < normalized.length; i++) {
    if (normalized.charCodeAt(i) === 10) lineStarts.push(i + 1);
  }
  let fencePtr = 0;
  const isLineInFence = (lineIdx) => {
    const pos = lineStarts[lineIdx] || 0;
    while (fencePtr < fenceRanges.length && fenceRanges[fencePtr][1] < pos) fencePtr++;
    return fencePtr < fenceRanges.length && pos >= fenceRanges[fencePtr][0] && pos <= fenceRanges[fencePtr][1];
  };

  // Track active page number per 0-based line index
  const linePage = new Array(lines.length).fill(1);
  let curPage = 1;
  for (let i = 0; i < lines.length; i++) {
    const pm = /^\s*<!--\s*page:\s*(\d+)\s*-->\s*$/i.exec(lines[i]);
    if (pm) curPage = Number(pm[1]);
    linePage[i] = curPage;
  }

  // Identify top-level chapter headings (excluding title & abstract, which stay in 00-frontmatter.md)
  const majorHeadingIndices = [];
  fencePtr = 0;
  for (let i = 0; i < lines.length; i++) {
    if (isLineInFence(i)) continue;
    const ln = lines[i];
    const hm = /^#{1,2}\s+(.+?)\s*$/.exec(ln);
    if (!hm) continue;
    const titleBody = hm[1].replace(/\*+|`+/g, '').trim();
    if (/^(?:abstract|摘要)\b/i.test(titleBody)) continue;

    // Numbered top-level section (e.g. "1 Introduction", "1. Introduction", "I. Introduction") — NOT "1.1 ..."
    const isNumberedMajor =
      /^(?:(?:section|chapter)\s+)?[1-9]\d*(?:\.(?!\d)|[)\s])\s*\S/i.test(titleBody) ||
      /^[IVX]+\.\s+[A-Za-z\u4e00-\u9fff]/.test(titleBody) ||
      /^第[一二三四五六七八九十0-9]+章/.test(titleBody);
    const isNamedMajor =
      /^(?:introduction|related\s+work|literature\s+review|background|preliminaries|method(?:ology|s)?|approach|experiments?|experimental\s+setup|evaluation|results?(?:\s+and\s+discussion)?|discussion|limitations?|conclusion(?:s)?|acknowledg(?:e)?ments?|references|bibliography|appendix(?:\s+[A-Z0-9]+)?|supplementary(?:\s+material)?|引言|绪论|相关工作|方法|实验|结果|讨论|结论|致谢|参考文献|附录)(?:\b|$)/i.test(
        titleBody
      );

    if (isNumberedMajor || isNamedMajor) {
      majorHeadingIndices.push({ lineIdx: i, heading: titleBody });
    }
  }

  const chapters = [];
  const usedNames = new Set();
  const buildSlice = (fileName, heading, startIdx, endIdxExclusive) => {
    const sliceLines = lines.slice(startIdx, endIdxExclusive);
    const startPage = linePage[startIdx] || 1;
    const endPage = linePage[Math.max(startIdx, endIdxExclusive - 1)] || startPage;
    const firstNonEmpty = sliceLines.find((l) => l.trim() !== '') || '';
    const hasLeadingPageComment = /<!--\s*page:\s*\d+\s*-->/i.test(sliceLines.slice(0, 4).join('\n'));
    const bodyText =
      (!hasLeadingPageComment && !/^<!--\s*source:/i.test(firstNonEmpty) ? `<!-- page: ${startPage} -->\n` : '') +
      sliceLines.join('\n').trimEnd() +
      '\n';
    chapters.push({
      fileName,
      heading,
      startLine: startIdx + 1,
      endLine: Math.max(startIdx + 1, endIdxExclusive),
      startPage,
      endPage,
      content: bodyText,
    });
  };

  if (majorHeadingIndices.length === 0) {
    buildSlice('00-frontmatter.md', 'Frontmatter & Full Content', 0, lines.length);
  } else {
    const firstMajorIdx = majorHeadingIndices[0].lineIdx;
    buildSlice('00-frontmatter.md', 'Title, Metadata & Abstract', 0, Math.max(1, firstMajorIdx));
    usedNames.add('00-frontmatter.md');
    for (let k = 0; k < majorHeadingIndices.length; k++) {
      const cur = majorHeadingIndices[k];
      const nextIdx = k + 1 < majorHeadingIndices.length ? majorHeadingIndices[k + 1].lineIdx : lines.length;
      const numPrefix = String(k + 1).padStart(2, '0');
      let slug = slugifyChapterHeading(cur.heading, k + 1);
      let fileName = `${numPrefix}-${slug}.md`;
      let suffix = 2;
      while (usedNames.has(fileName)) {
        fileName = `${numPrefix}-${slug}-${suffix++}.md`;
      }
      usedNames.add(fileName);
      buildSlice(fileName, cur.heading, cur.lineIdx, nextIdx);
    }
  }

  const readmeLines = [
    `# ${pdfSlug} (${exemplarId}) — Chapter Index`,
    '',
    '| # | Chapter File | Section Heading | Pages | Source Lines |',
    '| :-: | :--- | :--- | :-: | :-: |',
    ...chapters.map(
      (ch, idx) =>
        `| ${idx} | \`${ch.fileName}\` | ${escapePipeCell(ch.heading)} | p.${ch.startPage}–${ch.endPage} | L${ch.startLine}–L${ch.endLine} |`
    ),
    '',
  ];
  return { chapters, readmeContent: readmeLines.join('\n') };
}

function writeChapterSplitToDir(mdText, destDirAbs, outBoundaryAbs, root, label, meta = {}) {
  assertSafeOutputTarget(destDirAbs, outBoundaryAbs, root, label);
  fs.mkdirSync(destDirAbs, { recursive: true });
  const { chapters, readmeContent } = splitMarkdownIntoChapters(mdText, meta);
  const writtenRel = [];
  for (const ch of chapters) {
    const targetAbs = path.join(destDirAbs, ch.fileName);
    assertSafeOutputTarget(targetAbs, outBoundaryAbs, root, label);
    atomicWriteFile(targetAbs, ch.content);
    writtenRel.push(relPosix(root, targetAbs));
  }
  const readmeAbs = path.join(destDirAbs, 'README.md');
  assertSafeOutputTarget(readmeAbs, outBoundaryAbs, root, label);
  atomicWriteFile(readmeAbs, readmeContent);
  writtenRel.push(relPosix(root, readmeAbs));
  return { chapters, writtenRel };
}

function stageDeliverablePdfMarkdown({ root, paperOutputRoot, exemplarsDir, auditDir }) {
  const outRootSpec = paperOutputRoot || 'deliverables/pdf-markdown';
  const outRootAbs = resolveInsideWorkspace(outRootSpec, root, '--paper-output-root');
  assertSafeOutputTarget(outRootAbs, outRootAbs, root, '--paper-output-root');

  const parsedDirAbs = resolveInsideWorkspace(exemplarsDir || 'work/01-exemplars/parsed', root, '--exemplars-dir', { mustExist: true });
  const parsedInfo = inspectSafeSourcePath(parsedDirAbs, root, '--exemplars-dir');
  if (!parsedInfo.isDir) throw usageError('stage-deliverable: --exemplars-dir must be a directory');

  const auditDirAbs = resolveInsideWorkspace(auditDir || 'work/01-exemplars/audit', root, '--audit-dir');
  if (auditDirAbs && fs.existsSync(auditDirAbs)) {
    inspectSafeSourcePath(auditDirAbs, root, '--audit-dir');
  }

  const planPath = path.join(root, 'work', '01-exemplars', 'pdf-plan.json');
  const planObj = fs.existsSync(planPath) ? readJsonSafe(planPath) : null;
  const planPapers = Array.isArray(planObj?.papers) ? planObj.papers : Array.isArray(planObj?.exemplars) ? planObj.exemplars : [];

  const mdEntries = fs
    .readdirSync(parsedDirAbs)
    .filter((n) => /\.md$/i.test(n) && !/^readme\.md$/i.test(n) && !/\.tmp\.\d+\./.test(n))
    .sort((a, b) => a.localeCompare(b));
  const topMdFiles = [];
  for (const name of mdEntries) {
    const abs = path.join(parsedDirAbs, name);
    const info = inspectSafeSourcePath(abs, root, '--exemplars-dir');
    if (info.isFile) topMdFiles.push({ name, stem: path.basename(name, path.extname(name)), abs, realPath: info.realPath });
  }
  if (topMdFiles.length === 0) {
    throw usageError('stage-deliverable (pdf-markdown): no parsed exemplar .md files found in work/01-exemplars/parsed');
  }

  const errors = [];
  const warnings = [];
  const prepared = [];
  const usedSlugs = new Set();

  for (const item of topMdFiles) {
    const layoutCand = path.join(parsedDirAbs, `${item.stem}.layout.json`);
    let layoutReal = null;
    let layoutObj = null;
    if (fs.existsSync(layoutCand)) {
      layoutReal = inspectSafeSourcePath(layoutCand, root, 'layout.json').realPath;
      layoutObj = readJsonSafe(layoutReal);
    }
    const exemplarId =
      (isPlainObject(layoutObj) && typeof layoutObj.exemplar_id === 'string' && layoutObj.exemplar_id.trim()) || item.stem;
    const planEntry = planPapers.find((p) => isPlainObject(p) && (p.exemplarId === exemplarId || p.exemplar_id === exemplarId));
    const rawSlug =
      (isPlainObject(planEntry) && typeof planEntry.pdfSlug === 'string' && planEntry.pdfSlug.trim()) ||
      (isPlainObject(layoutObj) && typeof layoutObj.pdf_slug === 'string' && layoutObj.pdf_slug.trim()) ||
      (isPlainObject(layoutObj) && typeof layoutObj.source_pdf === 'string' && path.basename(layoutObj.source_pdf, path.extname(layoutObj.source_pdf))) ||
      exemplarId;
    let pdfSlug = sanitizeSafeSlug(rawSlug, sanitizeSafeSlug(exemplarId, 'paper-01'));
    let slugSuffix = 2;
    const baseSlug = pdfSlug;
    while (usedSlugs.has(pdfSlug)) pdfSlug = `${baseSlug}-${slugSuffix++}`;
    usedSlugs.add(pdfSlug);

    // Locate whole-paper audit report & verify VERDICT: PASS
    let auditReal = null;
    let verdict = null;
    if (auditDirAbs && fs.existsSync(auditDirAbs)) {
      for (const candAuditName of [`${exemplarId}-check.md`, `${item.stem}-check.md`, `${pdfSlug}-check.md`]) {
        const candAudit = path.join(auditDirAbs, candAuditName);
        if (fs.existsSync(candAudit)) {
          const aInfo = inspectSafeSourcePath(candAudit, root, 'audit-report');
          if (aInfo.isFile) {
            auditReal = aInfo.realPath;
            verdict = extractLastVerdictToken(readText(auditReal));
            break;
          }
        }
      }
    }
    if (!auditReal) {
      errors.push(`Exemplar "${exemplarId}" (${item.name}) is missing whole-paper audit report "work/01-exemplars/audit/${exemplarId}-check.md"`);
    } else if (verdict !== 'PASS') {
      errors.push(`Exemplar "${exemplarId}" audit report does not have VERDICT: PASS (found: ${verdict || 'NONE'})`);
    }

    prepared.push({ ...item, exemplarId, pdfSlug, layoutReal, layoutObj, auditReal });
  }

  const summaryOutAbs = path.join(outRootAbs, 'ocr-verification-summary.md');
  if (errors.length > 0) {
    return {
      ok: false,
      mode: 'pdf-markdown',
      outputRoot: relPosix(root, outRootAbs),
      summaryPath: relPosix(root, summaryOutAbs),
      exportedPapers: [],
      copiedFiles: [],
      strippedArtifacts: ['work/01-exemplars/cache/**', 'work/01-exemplars/audit/shards/**', 'work/01-exemplars/audit/batches/**', '*.lint.json'],
      errors,
      warnings,
    };
  }

  fs.mkdirSync(outRootAbs, { recursive: true });
  const exportedPapers = [];
  const copiedFiles = [];

  for (const p of prepared) {
    const paperOutDir = path.join(outRootAbs, p.pdfSlug);
    assertSafeOutputTarget(paperOutDir, outRootAbs, root, 'stage-deliverable');
    fs.mkdirSync(paperOutDir, { recursive: true });

    const mdText = readText(p.realPath).replace(/\r\n?/g, '\n');
    const pageMatches = [...mdText.matchAll(/^\s*<!--\s*page:\s*(\d+)\s*-->\s*$/gim)];
    const pageCount = isPlainObject(p.layoutObj) && Number.isFinite(Number(p.layoutObj.page_count))
      ? Number(p.layoutObj.page_count)
      : pageMatches.length;

    // 1. <pdfSlug>.full.md
    const fullMdDest = path.join(paperOutDir, `${p.pdfSlug}.full.md`);
    assertSafeOutputTarget(fullMdDest, outRootAbs, root, 'stage-deliverable');
    atomicWriteFile(fullMdDest, mdText);
    copiedFiles.push(relPosix(outRootAbs, fullMdDest));

    // 2. <pdfSlug>.layout.json
    const layoutDest = path.join(paperOutDir, `${p.pdfSlug}.layout.json`);
    assertSafeOutputTarget(layoutDest, outRootAbs, root, 'stage-deliverable');
    if (p.layoutReal) {
      atomicWriteBuffer(layoutDest, fs.readFileSync(p.layoutReal));
    } else {
      warnings.push(`Exemplar "${p.exemplarId}" had no .layout.json; synthesized minimal layout index`);
      atomicWriteJson(layoutDest, { exemplar_id: p.exemplarId, pdf_slug: p.pdfSlug, page_count: pageCount, sections: [] });
    }
    copiedFiles.push(relPosix(outRootAbs, layoutDest));

    // 3. VERIFICATION-REPORT.md (clean whole-paper report only; shards/batches/*.lint.json stripped)
    const verifDest = path.join(paperOutDir, 'VERIFICATION-REPORT.md');
    assertSafeOutputTarget(verifDest, outRootAbs, root, 'stage-deliverable');
    atomicWriteFile(verifDest, readText(p.auditReal));
    copiedFiles.push(relPosix(outRootAbs, verifDest));

    // 4. Per-chapter slices (00-frontmatter.md .. NN-references.md + README.md)
    let chapterCount = 0;
    const preSplitDir = [path.join(parsedDirAbs, p.stem), path.join(parsedDirAbs, p.pdfSlug)].find(
      (d) => fs.existsSync(d) && fs.existsSync(path.join(d, '00-frontmatter.md'))
    );
    if (preSplitDir) {
      const preEntries = walkSafeSourceFiles(preSplitDir, root, 'chapter-split', 2);
      for (const ce of preEntries) {
        if (!/\.md$/i.test(ce.name) || /\.lint\.json$/i.test(ce.name)) continue;
        const dest = path.join(paperOutDir, ...ce.rel.split('/'));
        assertSafeOutputTarget(dest, outRootAbs, root, 'stage-deliverable');
        atomicWriteBuffer(dest, fs.readFileSync(ce.realPath));
        copiedFiles.push(relPosix(outRootAbs, dest));
        if (!/^readme\.md$/i.test(ce.name)) chapterCount++;
      }
    } else {
      const { chapters } = writeChapterSplitToDir(mdText, paperOutDir, outRootAbs, root, 'stage-deliverable', {
        exemplarId: p.exemplarId,
        pdfSlug: p.pdfSlug,
      });
      chapterCount = chapters.length;
      for (const ch of chapters) copiedFiles.push(`${p.pdfSlug}/${ch.fileName}`);
      copiedFiles.push(`${p.pdfSlug}/README.md`);
    }

    exportedPapers.push({
      exemplarId: p.exemplarId,
      pdfSlug: p.pdfSlug,
      pageCount,
      chapterCount,
      dir: relPosix(root, paperOutDir),
      fullMdPath: relPosix(root, fullMdDest),
      layoutPath: relPosix(root, layoutDest),
      verificationReportPath: relPosix(root, verifDest),
    });
  }

  assertSafeOutputTarget(summaryOutAbs, outRootAbs, root, 'stage-deliverable');
  const summaryLines = [
    '# 高保真 PDF 转 Markdown 验收总表（OCR & Fidelity Verification Summary）',
    '',
    '| Exemplar ID | Deliverable Folder (`<pdfSlug>`) | Pages | Chapters | Verdict | Full Markdown |',
    '| :--- | :--- | :-: | :-: | :-: | :--- |',
    ...exportedPapers.map(
      (ep) =>
        `| \`${ep.exemplarId}\` | \`${ep.pdfSlug}/\` | ${ep.pageCount} | ${ep.chapterCount} | \`PASS\` | \`${ep.pdfSlug}/${ep.pdfSlug}.full.md\` |`
    ),
    '',
    '- 已 100% 物理剥离内部缓存与分片审计过程文件（`cache/**`、`audit/shards/**`、`audit/batches/**`、`*.lint.json`）。',
    '',
  ];
  atomicWriteFile(summaryOutAbs, summaryLines.join('\n'));
  copiedFiles.push('ocr-verification-summary.md');

  return {
    ok: true,
    mode: 'pdf-markdown',
    outputRoot: relPosix(root, outRootAbs),
    summaryPath: relPosix(root, summaryOutAbs),
    exportedPapers,
    copiedFiles,
    strippedArtifacts: ['work/01-exemplars/cache/**', 'work/01-exemplars/audit/shards/**', 'work/01-exemplars/audit/batches/**', '*.lint.json'],
    errors,
    warnings,
  };
}

function stageDeliverableWritingStandards({ root, paperOutputRoot, styleDir, exemplarsDir, includeExemplarsMd = true }) {
  const outRootSpec = paperOutputRoot || 'deliverables/writing-standards';
  const outRootAbs = resolveInsideWorkspace(outRootSpec, root, '--paper-output-root');
  assertSafeOutputTarget(outRootAbs, outRootAbs, root, '--paper-output-root');

  const styleDirAbs = resolveInsideWorkspace(styleDir || 'work/02-style/output', root, '--style-dir', { mustExist: true });
  const styleInfo = inspectSafeSourcePath(styleDirAbs, root, '--style-dir');
  if (!styleInfo.isDir) throw usageError('stage-deliverable: --style-dir must be a directory');

  const errors = [];
  const warnings = [];
  const requiredFiles = [
    'writing-standard.md',
    'terminology-glossary.json',
    'quarantine-blacklist.json',
    'sections/std-cross-check.md',
  ];
  for (const reqRel of requiredFiles) {
    const reqAbs = path.join(styleDirAbs, ...reqRel.split('/'));
    if (!fs.existsSync(reqAbs)) {
      errors.push(`Missing required style-pack artifact: "${relPosix(root, reqAbs)}"`);
      continue;
    }
    const rInfo = inspectSafeSourcePath(reqAbs, root, '--style-dir');
    if (!rInfo.isFile || fs.statSync(rInfo.realPath).size === 0) {
      errors.push(`Required style-pack artifact is empty: "${relPosix(root, reqAbs)}"`);
    }
  }

  const sectionsDirAbs = path.join(styleDirAbs, 'sections');
  let chapterStdFiles = [];
  if (fs.existsSync(sectionsDirAbs)) {
    const secEntries = walkSafeSourceFiles(sectionsDirAbs, root, '--style-dir', 2);
    chapterStdFiles = secEntries.filter(
      (e) => /^std-(?!cross-check\.md$)[a-z0-9-]+\.md$/i.test(e.name) && fs.statSync(e.realPath).size > 0
    );
  }
  if (chapterStdFiles.length === 0) {
    errors.push('Missing required per-chapter standard(s) matching "sections/std-*.md" (excluding std-cross-check.md)');
  }

  const domainTermAbs = path.join(outRootAbs, 'domain-terminology.md');
  if (errors.length > 0) {
    return {
      ok: false,
      mode: 'writing-standards',
      outputRoot: relPosix(root, outRootAbs),
      domainTerminologyPath: relPosix(root, domainTermAbs),
      includeExemplarsMd: Boolean(includeExemplarsMd),
      exemplarsMdDir: includeExemplarsMd ? relPosix(root, path.join(outRootAbs, 'exemplars-md')) : null,
      copiedFiles: [],
      strippedDirs: ['work/02-style/process', 'work/02-style/audit', 'work/01-exemplars/audit', 'work/01-exemplars/cache'],
      errors,
      warnings,
    };
  }

  fs.mkdirSync(outRootAbs, { recursive: true });
  const copiedFiles = [];
  const styleEntries = walkSafeSourceFiles(styleDirAbs, root, '--style-dir', 6);
  for (const se of styleEntries) {
    const relLow = se.rel.toLowerCase();
    // 100% strip any process/, audit/, or lint artifacts
    if (
      relLow.startsWith('process/') ||
      relLow.includes('/process/') ||
      relLow.startsWith('audit/') ||
      relLow.includes('/audit/') ||
      /\.lint\.json$/i.test(se.name)
    ) {
      continue;
    }
    const dest = path.join(outRootAbs, ...se.rel.split('/'));
    assertSafeOutputTarget(dest, outRootAbs, root, 'stage-deliverable');
    atomicWriteBuffer(dest, fs.readFileSync(se.realPath));
    copiedFiles.push(se.rel);
  }

  // Render readable 7-section domain-terminology.md
  const glossaryJson = readJsonSafe(inspectSafeSourcePath(path.join(styleDirAbs, 'terminology-glossary.json'), root, '--style-dir').realPath);
  assertSafeOutputTarget(domainTermAbs, outRootAbs, root, 'stage-deliverable');
  atomicWriteFile(domainTermAbs, renderSevenSectionGlossaryMarkdown(glossaryJson, 'terminology-glossary.json'));
  if (!copiedFiles.includes('domain-terminology.md')) copiedFiles.push('domain-terminology.md');

  let exemplarsMdDirRel = null;
  if (includeExemplarsMd !== false) {
    const parsedDirAbs = resolveInsideWorkspace(exemplarsDir || 'work/01-exemplars/parsed', root, '--exemplars-dir');
    if (parsedDirAbs && fs.existsSync(parsedDirAbs)) {
      const exOutRoot = path.join(outRootAbs, 'exemplars-md');
      assertSafeOutputTarget(exOutRoot, outRootAbs, root, 'stage-deliverable');
      const exEntries = walkSafeSourceFiles(parsedDirAbs, root, '--exemplars-dir', 6);
      let exCopied = 0;
      for (const ee of exEntries) {
        const relLow = ee.rel.toLowerCase();
        if (
          relLow.startsWith('cache/') ||
          relLow.includes('/cache/') ||
          relLow.startsWith('audit/') ||
          relLow.includes('/audit/') ||
          relLow.startsWith('process/') ||
          relLow.includes('/process/') ||
          /\.lint\.json$/i.test(ee.name)
        ) {
          continue;
        }
        if (!/\.(?:md|markdown)$/i.test(ee.name) && !/\.layout\.json$/i.test(ee.name)) continue;
        const dest = path.join(exOutRoot, ...ee.rel.split('/'));
        assertSafeOutputTarget(dest, outRootAbs, root, 'stage-deliverable');
        atomicWriteBuffer(dest, fs.readFileSync(ee.realPath));
        copiedFiles.push(`exemplars-md/${ee.rel}`);
        exCopied++;
      }
      if (exCopied > 0) exemplarsMdDirRel = relPosix(root, exOutRoot);
    } else {
      warnings.push('No work/01-exemplars/parsed directory found; exemplars-md/ skipped');
    }
  }

  return {
    ok: true,
    mode: 'writing-standards',
    outputRoot: relPosix(root, outRootAbs),
    domainTerminologyPath: relPosix(root, domainTermAbs),
    includeExemplarsMd: Boolean(includeExemplarsMd),
    exemplarsMdDir: exemplarsMdDirRel,
    copiedFiles,
    strippedDirs: ['work/02-style/process', 'work/02-style/audit', 'work/01-exemplars/audit', 'work/01-exemplars/cache'],
    errors,
    warnings,
  };
}

function formatRevisionTimestamp(d = new Date()) {
  const pad2 = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}_${pad2(d.getHours())}${pad2(d.getMinutes())}${pad2(d.getSeconds())}`;
}

function sanitizeRevisionBaseName(rawName = 'manuscript') {
  const raw = typeof rawName === 'string' ? rawName : '';
  const collapsed = raw.replace(/[<>:"/\\|?*\x00-\x1f]/g, '').replace(/\s+/g, '_');
  let base = trimEdgeCharsLinear(collapsed, /[ ._-]/).slice(0, 64);
  base = trimEdgeCharsLinear(base, /[ ._-]/);
  if (!base || WIN_RESERVED_FOLDER_RE.test(base) || FORBIDDEN_OBJECT_KEYS.has(base)) {
    base = 'manuscript';
  }
  return base;
}

function buildLockedRevisionFolderName(rawSourceName, outRootAbs = null) {
  const prefix = `${sanitizeRevisionBaseName(rawSourceName)}_revision_${formatRevisionTimestamp()}`;
  if (!outRootAbs || !fs.existsSync(path.join(outRootAbs, prefix))) return prefix;
  let seq = 2;
  while (fs.existsSync(path.join(outRootAbs, `${prefix}_${String(seq).padStart(2, '0')}`))) seq++;
  return `${prefix}_${String(seq).padStart(2, '0')}`;
}

function detectMainTexInDir(dirAbs) {
  const texFiles = walkFiles(dirAbs, { exts: /\.tex$/i });
  if (texFiles.length === 0) return null;
  const preferredNames = ['main.tex', 'paper.tex', 'manuscript.tex'];
  const rootTex = texFiles.filter((f) => path.dirname(f) === dirAbs);
  for (const pref of preferredNames) {
    const hit = rootTex.find((f) => path.basename(f).toLowerCase() === pref && /\\documentclass/.test(stripTexComments(readText(f))));
    if (hit) return hit;
  }
  const rootDoc = rootTex.find((f) => /\\documentclass/.test(stripTexComments(readText(f))));
  if (rootDoc) return rootDoc;
  const anyDoc = texFiles.find((f) => /\\documentclass/.test(stripTexComments(readText(f))));
  if (anyDoc) return anyDoc;
  for (const pref of preferredNames) {
    const hit = rootTex.find((f) => path.basename(f).toLowerCase() === pref);
    if (hit) return hit;
  }
  return rootTex[0] || texFiles[0];
}

function extractAuthorApprovalAudit(contractObj, contractFileAbs = null) {
  let contractSha256 = null;
  if (contractFileAbs && fs.existsSync(contractFileAbs)) {
    try {
      const rawNorm = readText(contractFileAbs).replace(/\r\n?/g, '\n').trim();
      if (rawNorm) {
        contractSha256 = crypto.createHash('sha256').update(rawNorm, 'utf8').digest('hex');
      }
    } catch {
      contractSha256 = null;
    }
  }
  const consistencySyncDecisionId =
    isPlainObject(contractObj) &&
    typeof contractObj.consistencySyncDecisionId === 'string' &&
    contractObj.consistencySyncDecisionId.trim()
      ? contractObj.consistencySyncDecisionId.trim()
      : null;

  const unplannedApprovedChanges = (Array.isArray(contractObj?.requestedChanges) ? contractObj.requestedChanges : [])
    .filter((r) => isPlainObject(r) && r.origin === 'author_approved_unplanned')
    .map((r) => ({
      changeId: typeof r.changeId === 'string' ? r.changeId.trim() : '',
      approvalDecisionId:
        typeof r.approvalDecisionId === 'string' && r.approvalDecisionId.trim()
          ? r.approvalDecisionId.trim()
          : typeof r.decisionId === 'string' && r.decisionId.trim()
            ? r.decisionId.trim()
            : null,
      allowedFiles: Array.isArray(r.allowedFiles) ? r.allowedFiles.filter((f) => typeof f === 'string') : [],
      requiresReviewerResponse: typeof r.requiresReviewerResponse === 'boolean' ? r.requiresReviewerResponse : false,
    }));

  const amendmentHistory = (Array.isArray(contractObj?.amendmentHistory) ? contractObj.amendmentHistory : [])
    .filter((ah) => isPlainObject(ah))
    .map((ah) => ({
      amendmentId: typeof ah.amendmentId === 'string' ? ah.amendmentId : null,
      decisionId: typeof ah.decisionId === 'string' ? ah.decisionId : null,
      ticketId: typeof ah.ticketId === 'string' ? ah.ticketId : null,
      summary: typeof ah.summary === 'string' ? ah.summary : '',
      prevContractSha256: typeof ah.prevContractSha256 === 'string' ? ah.prevContractSha256 : null,
      addedChangeIds: Array.isArray(ah.addedChangeIds) ? [...ah.addedChangeIds] : [],
      extendedChangeIds: Array.isArray(ah.extendedChangeIds) ? [...ah.extendedChangeIds] : [],
      appliedAt: typeof ah.appliedAt === 'string' ? ah.appliedAt : null,
    }));

  return {
    contractSha256,
    consistencySyncDecisionId,
    unplannedApprovedChanges,
    amendmentHistory,
  };
}

function renderAuthorApprovalTraceabilitySection(authorApprovalAudit) {
  if (!isPlainObject(authorApprovalAudit)) return '';
  const {
    contractSha256,
    consistencySyncDecisionId,
    unplannedApprovedChanges = [],
    amendmentHistory = [],
  } = authorApprovalAudit;
  if (!consistencySyncDecisionId && unplannedApprovedChanges.length === 0 && amendmentHistory.length === 0) {
    return '';
  }

  const lines = [
    '## Author-Approved Unplanned Edits & Scope Amendments Traceability',
    '',
    contractSha256 ? `- **Sealed Contract SHA-256**: \`${contractSha256}\`` : null,
    consistencySyncDecisionId
      ? `- **Cross-Chapter Consistency Sync Approval**: \`decisionId=${consistencySyncDecisionId}\``
      : null,
  ].filter(Boolean);

  if (unplannedApprovedChanges.length > 0) {
    lines.push(
      '',
      '| Change ID | Approval Decision ID | Authorized Files | Reviewer Reply Exempt |',
      '| :--- | :--- | :--- | :-: |',
      ...unplannedApprovedChanges.map(
        (u) =>
          `| \`${u.changeId || '-'}\` | \`${u.approvalDecisionId || 'UNBOUND'}\` | ${
            u.allowedFiles.length > 0 ? u.allowedFiles.map((f) => `\`${f}\``).join(', ') : '-'
          } | \`${!u.requiresReviewerResponse}\` |`
      )
    );
  }

  if (amendmentHistory.length > 0) {
    lines.push(
      '',
      '| Amendment ID | Decision ID | Ticket ID | Prev Contract SHA-256 | Added / Extended REQs |',
      '| :--- | :--- | :--- | :--- | :--- |',
      ...amendmentHistory.map((ah) => {
        const affected = [...(ah.addedChangeIds || []), ...(ah.extendedChangeIds || [])];
        return `| \`${ah.amendmentId || '-'}\` | \`${ah.decisionId || '-'}\` | \`${ah.ticketId || '-'}\` | \`${
          ah.prevContractSha256 || '-'
        }\` | ${affected.length > 0 ? affected.map((c) => `\`${c}\``).join(', ') : '-'} |`;
      })
    );
  }

  lines.push('');
  return lines.join('\n');
}

function renderDefaultRevisionChangelog({ paperFolderName, revisionMode, reportOnly, authorApprovalAudit = null }) {
  const traceSection = renderAuthorApprovalTraceabilitySection(authorApprovalAudit);
  return [
    '# 论文返修与核查闭环台账（Revision & Verification Changelog）',
    '',
    `- **交付批次**：\`${paperFolderName}\`（模式：\`${revisionMode}\` · 纯核查报告模式：\`${reportOnly}\`）`,
    '',
    '## 1. 已完成的正文修改与核查项（Resolved Revisions & Verifications）',
    '',
    '- 详见各分片 `work/09-revisions/trace/revision-trace-*.json` 与逐点核查记录。',
    '',
    '## 2. 删除片段与新增图表/文献资产（Deletions & Added Assets）',
    '',
    '- 所有删除与新增资产均严格限定于合同授权范围内。',
    '',
    '## 3. 待作者最终确认/补测事项及恢复条件（Pending Author Checks & Recovery Conditions）',
    '',
    '- 见 `revision-delivery.md` 双端橙色 `\\authorcheck{TBD: ...}` 行号索引。',
    '',
    '## 4. 核查发现但按限域原则未擅改的范围外建议（Observed But Not Applied — Out-of-Scope）',
    '',
    '- 所有范围外潜在改进项仅记录备查，正文保持 0 字节越界修改。',
    '',
    ...(traceSection ? [traceSection] : []),
  ].join('\n');
}

function renderRevisionDeliveryNote({
  paperFolderName,
  revisionMode,
  reportOnly,
  mainStem,
  copiedFiles,
  stagedCompanionPdfs = [],
  strippedGarbageFiles,
  templateChecksums,
  manuscriptAuthorChecks,
  responseAuthorChecks,
  authorApprovalAudit = null,
}) {
  const cleanPdfRel = `${mainStem}_revised.pdf`;
  const markedPdfRel = `${mainStem}_marked_for_reviewers.pdf`;
  const hasCleanPdf = copiedFiles.includes(cleanPdfRel) || copiedFiles.includes(`${mainStem}_revised.latest.pdf`);
  const hasMarkedPdf = copiedFiles.includes(markedPdfRel) || copiedFiles.includes(`${mainStem}_marked_for_reviewers.latest.pdf`);
  const hasRespPdf =
    copiedFiles.includes('response-to-reviewers/response-to-reviewers.pdf') ||
    copiedFiles.includes('response-to-reviewers/response-to-reviewers.latest.pdf');
  const hasRespDir = copiedFiles.some((f) => f.startsWith('response-to-reviewers/'));

  const lines = [
    '# 论文限域返修与审稿回信净室交付说明（Revision & Response Delivery Note）',
    '',
    '## 1. 交付拓扑与成品清单',
    '',
    `- **返修模式**：\`paper-revision\`（子轨道：\`${revisionMode}\` · \`reportOnly=${reportOnly}\`）`,
    reportOnly && !hasRespDir
      ? '- **正文源码导出**：纯 `report_only` 零改动模式，未导出修改版 LaTeX 源码副本（原稿与工作副本保持 100% 字节恒等）。'
      : `- **净室交付目录**：\`${paperFolderName}/\``,
    !reportOnly
      ? `- **洁净修改版 PDF**：${hasCleanPdf ? `\`${paperFolderName}/${cleanPdfRel}\`（零审阅标蓝宏）` : '未附带预编译洁净 PDF（可在本地或 Overleaf 编译）'}`
      : null,
    revisionMode === 'review' && !reportOnly
      ? `- **纯蓝对比版 PDF**：${hasMarkedPdf ? `\`${paperFolderName}/${markedPdfRel}\`（纯蓝 \`RGB(0,0,255)\` 高亮修改 + 100% 剥蓝词法恒等）` : '未生成标蓝对比 PDF'}`
      : null,
    stagedCompanionPdfs.length > 0
      ? `- **配套补充材料 PDF**：${stagedCompanionPdfs.map((cp) => `\`${paperFolderName}/${cp.relInPaper}\``).join('、')}`
      : null,
    hasRespDir
      ? `- **审稿回信工程与 PDF**：\`${paperFolderName}/response-to-reviewers/\`${hasRespPdf ? `（含 \`response-to-reviewers.pdf\` 与同源双格式源码）` : ''}`
      : null,
    '- **四板块闭环变更报告**：`revision-changelog.md`',
    '',
    '## 2. 净室剥离与模板 SHA-256 防篡改回执',
    '',
    `- **编译垃圾与过程残留剥离**：已清理 ${strippedGarbageFiles.length} 个中间文件（含 \`.aux/.log/.out/.bbl/.blg/.synctex.gz/.fdb_latexmk/.fls/.xdv\` 及内部过程目录）。`,
  ].filter((x) => x !== null);

  if (templateChecksums.length > 0) {
    lines.push('- **模板 `.cls/.sty/.bst` 与 `response-template.sty` SHA-256 核验表**：');
    for (const tc of templateChecksums) {
      lines.push(`  - \`${tc.file}\`: \`${tc.sha256}\` (\`verified=${tc.verified}\`)`);
    }
  } else {
    lines.push('- **模板 SHA-256 核验**：无外部 `.cls/.sty/.bst` 改动。');
  }

  lines.push('', '## 3. 双端橙色待作者确认项汇总索引（`\\authorcheck{TBD: ...}`）', '');
  if (manuscriptAuthorChecks.length === 0 && responseAuthorChecks.length === 0) {
    lines.push('- **双端 0 项待确认 `\\authorcheck`**：论文正文与审稿回信/报告均无未决橙色占位项，满足正式提交清零标准。');
  } else {
    lines.push('### A. 论文正文待确认项（Manuscript Surface）', '');
    if (manuscriptAuthorChecks.length === 0) {
      lines.push('- 无（0 项）');
    } else {
      for (const item of manuscriptAuthorChecks) {
        lines.push(`- \`${paperFolderName}/${item.file}:${item.line}\` — ${item.content}`);
      }
    }
    lines.push('', '### B. 审稿回信与报告待确认项（Response / Report Surface）', '');
    if (responseAuthorChecks.length === 0) {
      lines.push('- 无（0 项）');
    } else {
      for (const item of responseAuthorChecks) {
        lines.push(`- \`${item.file}:${item.line}\` — ${item.content}`);
      }
    }
  }

  lines.push(
    '',
    '## 4. 投稿前清零复验命令（Strict Submission Gate）',
    '',
    !reportOnly
      ? `- **论文端清零终检**：\`node "<plugin-root>/hooks/paper-tools-cli.mjs" manuscript-lint --cwd "<project-cwd>" --tex "deliverables/${paperFolderName}" --strict-submission\``
      : null,
    hasRespDir
      ? `- **审稿回信端清零终检**：\`node "<plugin-root>/hooks/paper-tools-cli.mjs" response-letter-lint --cwd "<project-cwd>" --response "deliverables/${paperFolderName}/response-to-reviewers" --strict-submission\``
      : null,
    ''
  );
  const traceSection = renderAuthorApprovalTraceabilitySection(authorApprovalAudit);
  if (traceSection) {
    lines.push(traceSection);
  }
  return lines.filter((x) => x !== null).join('\n');
}

function readBuiltinResponseTemplateManifest() {
  const builtinDir = path.join(pluginRoot(), 'assets', 'templates', 'response-letter');
  const manifestAbs = path.join(builtinDir, 'template-manifest.json');
  const manifest = fs.existsSync(manifestAbs) ? readJsonSafe(manifestAbs) : null;
  return { builtinDir, manifest };
}

function parseExplicitCompanionPdfSpecs(companionPdfs, root) {
  if (!companionPdfs) return [];
  const rawList = Array.isArray(companionPdfs)
    ? companionPdfs
    : typeof companionPdfs === 'string' && companionPdfs.trim()
      ? companionPdfs.split(',').map((s) => s.trim()).filter(Boolean)
      : [];
  const resolved = [];
  for (const item of rawList) {
    if (typeof item === 'string') {
      const srcAbs = resolveInsideWorkspace(item, root, '--companion-pdfs', { mustExist: true });
      const info = inspectSafeSourcePath(srcAbs, root, '--companion-pdfs');
      if (!info.isFile) throw usageError(`--companion-pdfs: expected a PDF file ("${item}")`);
      const destFileName = path.basename(srcAbs);
      if (!/\.pdf$/i.test(destFileName)) throw usageError(`--companion-pdfs: file must end in .pdf ("${item}")`);
      resolved.push({ label: destFileName, srcRealPath: info.realPath, destRel: destFileName });
    } else if (isPlainObject(item) && typeof item.srcPdf === 'string' && item.srcPdf.trim()) {
      const srcAbs = resolveInsideWorkspace(item.srcPdf, root, '--companion-pdfs', { mustExist: true });
      const info = inspectSafeSourcePath(srcAbs, root, '--companion-pdfs');
      if (!info.isFile) throw usageError(`--companion-pdfs: expected a PDF file ("${item.srcPdf}")`);
      const destRel = item.destFileName
        ? normalizeContractRelPath(item.destFileName)
        : path.basename(srcAbs);
      if (!destRel || !/\.pdf$/i.test(destRel)) {
        throw usageError(`--companion-pdfs: invalid destFileName "${String(item.destFileName)}"`);
      }
      resolved.push({
        label: typeof item.label === 'string' && item.label.trim() ? item.label.trim() : destRel,
        srcRealPath: info.realPath,
        destRel,
      });
    }
  }
  return resolved;
}

function stageDeliverablePaperRevision({
  root,
  paperOutputRoot,
  revisionMode,
  reportOnly = false,
  templateDir,
  texDir,
  bibPath,
  pdfPath,
  markedPdfPath,
  responseDir,
  responsePdfPath,
  changelogPath,
  deliveryNotePath,
  title,
  keepBbl = false,
  companionPdfs = null,
  simulateLockedPdfRelPaths = null,
}) {
  const bbDir = path.join(root, 'work', 'blackboard');
  const manifestPath = path.join(bbDir, 'resources-manifest.json');
  const manifest = fs.existsSync(manifestPath) ? readJsonSafe(manifestPath) : null;
  const contractFile = path.join(root, 'work', '09-revisions', 'revision-contract.json');
  const contractObj = fs.existsSync(contractFile) ? readJsonSafe(contractFile) : null;
  const authorApprovalAudit = extractAuthorApprovalAudit(contractObj, contractFile);

  if (revisionMode !== undefined && revisionMode !== null && revisionMode !== '') {
    const rm = String(revisionMode).trim().toLowerCase();
    if (rm !== 'normal' && rm !== 'review') {
      throw usageError(`stage-deliverable: --revision-mode must be "normal" or "review" (got "${revisionMode}")`);
    }
  }
  const effectiveRevisionMode =
    (typeof revisionMode === 'string' && revisionMode.trim().toLowerCase()) ||
    (isPlainObject(contractObj) && (contractObj.reviewMode === 'normal' || contractObj.reviewMode === 'review')
      ? contractObj.reviewMode
      : 'normal');

  const outRootSpec =
    paperOutputRoot ||
    (isPlainObject(manifest) && typeof manifest.paper_output_root === 'string' && manifest.paper_output_root.trim()
      ? manifest.paper_output_root.trim()
      : 'deliverables');
  const outRootAbs = resolveInsideWorkspace(outRootSpec, root, '--paper-output-root');
  assertSafeOutputTarget(outRootAbs, outRootAbs, root, '--paper-output-root');

  let lockedRevisionFolderName = '';
  if (
    isPlainObject(manifest) &&
    typeof manifest.locked_revision_folder_name === 'string' &&
    manifest.locked_revision_folder_name.trim()
  ) {
    const cand = manifest.locked_revision_folder_name.trim();
    if (/[<>:"/\\|?*\x00-\x1f]|\.\./.test(cand)) {
      throw usageError(`stage-deliverable: invalid locked_revision_folder_name "${cand}" in resources-manifest.json`);
    }
    lockedRevisionFolderName = cand;
  } else {
    const srcHint =
      (typeof title === 'string' && title.trim()) ||
      (isPlainObject(manifest) && typeof manifest.source_paper_dir === 'string' && path.basename(manifest.source_paper_dir)) ||
      'manuscript';
    lockedRevisionFolderName = buildLockedRevisionFolderName(srcHint, outRootAbs);
    if (isPlainObject(manifest) && fs.existsSync(bbDir)) {
      assertSafeOutputTarget(manifestPath, bbDir, root, 'resources-manifest');
      manifest.locked_revision_folder_name = lockedRevisionFolderName;
      manifest.updated_at = nowIso();
      atomicWriteJson(manifestPath, manifest);
    }
  }

  const paperDirAbs = resolveInsideWorkspace(path.join(outRootAbs, lockedRevisionFolderName), root, 'paperDir');
  assertSafeOutputTarget(paperDirAbs, outRootAbs, root, 'paperDir');

  const changelogOutAbs = path.join(outRootAbs, 'revision-changelog.md');
  const deliveryOutAbs = path.join(outRootAbs, 'revision-delivery.md');
  assertSafeOutputTarget(changelogOutAbs, outRootAbs, root, 'revision-changelog');
  assertSafeOutputTarget(deliveryOutAbs, outRootAbs, root, 'revision-delivery');

  let changelogSrcAbs = null;
  if (changelogPath) {
    changelogSrcAbs = resolveInsideWorkspace(changelogPath, root, '--changelog', { mustExist: true });
    inspectSafeSourcePath(changelogSrcAbs, root, '--changelog');
  } else {
    const defChangelog = path.join(root, 'work', '09-revisions', 'reports', 'revision-changelog.md');
    if (fs.existsSync(defChangelog)) {
      inspectSafeSourcePath(defChangelog, root, 'revision-changelog');
      changelogSrcAbs = defChangelog;
    }
  }

  let deliveryNoteSrcAbs = null;
  if (deliveryNotePath) {
    deliveryNoteSrcAbs = resolveInsideWorkspace(deliveryNotePath, root, '--delivery-note', { mustExist: true });
    inspectSafeSourcePath(deliveryNoteSrcAbs, root, '--delivery-note');
  }

  // Resolve optional response-letter source directory when in review mode or --response-dir is passed
  let respSrcAbs = null;
  if (responseDir) {
    respSrcAbs = resolveInsideWorkspace(responseDir, root, '--response-dir', { mustExist: true });
    inspectSafeSourcePath(respSrcAbs, root, '--response-dir');
  } else if (effectiveRevisionMode === 'review') {
    for (const candRel of ['work/07-latex/response-letter/build', 'work/09-revisions/response-letter']) {
      const candAbs = path.join(root, ...candRel.split('/'));
      if (fs.existsSync(candAbs) && walkFiles(candAbs, { exts: /\.(?:tex|md)$/i }).length > 0) {
        inspectSafeSourcePath(candAbs, root, '--response-dir');
        respSrcAbs = candAbs;
        break;
      }
    }
  }

  let respPdfSrcAbs = null;
  if (responsePdfPath) {
    respPdfSrcAbs = resolveInsideWorkspace(responsePdfPath, root, '--response-pdf', { mustExist: true });
    inspectSafeSourcePath(respPdfSrcAbs, root, '--response-pdf');
  } else if (effectiveRevisionMode === 'review' || respSrcAbs) {
    const pdfCands = [
      path.join(root, 'work', '07-latex', 'response-letter', 'build', 'response-to-reviewers.pdf'),
      path.join(root, 'work', '07-latex', 'response-letter', 'build', 'main.pdf'),
      respSrcAbs ? path.join(respSrcAbs, 'response-to-reviewers.pdf') : null,
      respSrcAbs ? path.join(respSrcAbs, 'main.pdf') : null,
    ].filter(Boolean);
    for (const cp of pdfCands) {
      if (fs.existsSync(cp)) {
        inspectSafeSourcePath(cp, root, '--response-pdf');
        respPdfSrcAbs = cp;
        break;
      }
    }
  }

  const errors = [];
  const warnings = [];
  const copiedFiles = [];
  const strippedGarbageFiles = [];
  const templateChecksums = [];
  const tamperedTemplateFiles = [];
  const recordCopied = (relInPaper) => {
    if (!copiedFiles.includes(relInPaper)) copiedFiles.push(relInPaper);
  };

  // Pre-verify response-template.sty SHA-256 & non-deletion if responseDir is active
  const respEntries = respSrcAbs ? walkSafeSourceFiles(respSrcAbs, root, '--response-dir') : [];
  const { manifest: builtinTplManifest } = readBuiltinResponseTemplateManifest();
  const lockedManifestRespStySha =
    isPlainObject(manifest) && typeof manifest.response_template_sty_sha256 === 'string' && manifest.response_template_sty_sha256.trim()
      ? manifest.response_template_sty_sha256.trim()
      : null;
  const expectedRespStySha =
    lockedManifestRespStySha ||
    (isPlainObject(builtinTplManifest) && typeof builtinTplManifest.stySha256 === 'string' ? builtinTplManifest.stySha256 : null);

  let foundRespSty = false;
  let respTexRequiresSty = false;
  for (const reEntry of respEntries) {
    if (/\.tex$/i.test(reEntry.name) && !/^reviewer-n\.tex$/i.test(reEntry.name)) {
      const strippedRespTex = stripTexComments(readText(reEntry.realPath));
      if (/\\usepackage\s*(?:\[[^\]]*\])?\s*\{[^}]*\bresponse-template\b[^}]*\}/.test(strippedRespTex)) {
        respTexRequiresSty = true;
      }
    }
    if (reEntry.name.toLowerCase() === 'response-template.sty') {
      foundRespSty = true;
      if (expectedRespStySha) {
        const actualSha = sha256Buffer(fs.readFileSync(reEntry.realPath));
        if (actualSha !== expectedRespStySha) {
          tamperedTemplateFiles.push({
            file: `response-to-reviewers/${reEntry.rel}`,
            expectedSha256: expectedRespStySha,
            actualSha256: actualSha,
          });
          errors.push(
            `Tampered response-template.sty: actual SHA-256 (${actualSha.slice(0, 12)}...) != locked SHA-256 (${expectedRespStySha.slice(0, 12)}...)`
          );
        }
      }
    }
  }
  if (
    respSrcAbs &&
    (effectiveRevisionMode === 'review' || Boolean(responseDir)) &&
    !foundRespSty &&
    (Boolean(lockedManifestRespStySha) || respTexRequiresSty)
  ) {
    tamperedTemplateFiles.push({
      file: 'response-to-reviewers/response-template.sty',
      expectedSha256: expectedRespStySha || 'REQUIRED_BY_USEPACKAGE',
      actualSha256: 'MISSING',
    });
    errors.push('Required response-template.sty was deleted from response-letter directory');
  }

  let texAbs = null;
  let texEntries = [];
  const baselineWcJsonAbs = path.join(root, 'work', '09-revisions', 'baseline', 'working-copy-sha256.json');
  const baselineWcObj = fs.existsSync(baselineWcJsonAbs) ? readJsonSafe(baselineWcJsonAbs) : null;

  if (!reportOnly) {
    if (texDir) {
      texAbs = resolveInsideWorkspace(texDir, root, '--tex-dir', { mustExist: true });
    } else {
      const passB = path.join(root, 'work', '07-latex', 'pass-b', 'build');
      const wcDefault = path.join(root, 'work', '09-revisions', 'working-copy');
      if (fs.existsSync(passB) && walkFiles(passB, { exts: /\.tex$/i }).length > 0) texAbs = passB;
      else if (fs.existsSync(wcDefault)) texAbs = wcDefault;
      else throw usageError('stage-deliverable (paper-revision): neither work/07-latex/pass-b/build nor work/09-revisions/working-copy exists');
    }
    inspectSafeSourcePath(texAbs, root, '--tex-dir');
    if (isInside(texAbs, paperDirAbs) || isInside(paperDirAbs, texAbs)) {
      throw usageError('stage-deliverable: output paperDir and --tex-dir must not overlap');
    }
    texEntries = walkSafeSourceFiles(texAbs, root, '--tex-dir');

    // Verify .cls/.sty/.bst checksums against baseline working-copy-sha256.json and optional --template-dir
    const expectedMacroShas = new Map();
    if (isPlainObject(baselineWcObj) && Array.isArray(baselineWcObj.files)) {
      for (const bf of baselineWcObj.files) {
        if (isPlainObject(bf) && typeof bf.rel === 'string' && typeof bf.sha256 === 'string' && TEMPLATE_MACRO_EXT_RE.test(bf.rel)) {
          expectedMacroShas.set(bf.rel.toLowerCase(), { rel: bf.rel, sha256: bf.sha256 });
        }
      }
    }
    if (templateDir) {
      const tplAbs = resolveInsideWorkspace(templateDir, root, '--template-dir', { mustExist: true });
      for (const te of walkSafeSourceFiles(tplAbs, root, '--template-dir')) {
        if (TEMPLATE_MACRO_EXT_RE.test(te.name)) {
          const sha = sha256Buffer(fs.readFileSync(te.realPath));
          expectedMacroShas.set(te.rel.toLowerCase(), { rel: te.rel, sha256: sha });
        }
      }
    }

    const seenMacroLower = new Set();
    for (const xe of texEntries) {
      if (!TEMPLATE_MACRO_EXT_RE.test(xe.name)) continue;
      const keyLow = xe.rel.toLowerCase();
      seenMacroLower.add(keyLow);
      const actualSha = sha256Buffer(fs.readFileSync(xe.realPath));
      const exp = expectedMacroShas.get(keyLow) || [...expectedMacroShas.values()].find((v) => path.basename(v.rel).toLowerCase() === xe.name.toLowerCase());
      if (exp && actualSha !== exp.sha256) {
        tamperedTemplateFiles.push({
          file: xe.rel,
          expectedSha256: exp.sha256,
          actualSha256: actualSha,
        });
        errors.push(
          `Tampered official template file "${xe.rel}": actual SHA-256 (${actualSha.slice(0, 12)}...) != baseline SHA-256 (${exp.sha256.slice(0, 12)}...)`
        );
      }
    }
    for (const [keyLow, exp] of expectedMacroShas.entries()) {
      if (!seenMacroLower.has(keyLow)) {
        const baseStillPresent = [...seenMacroLower].some((k) => path.posix.basename(k) === path.posix.basename(keyLow));
        if (!baseStillPresent) {
          tamperedTemplateFiles.push({
            file: exp.rel,
            expectedSha256: exp.sha256,
            actualSha256: 'MISSING',
          });
          errors.push(`Official template file "${exp.rel}" was deleted from revised manuscript tree`);
        }
      }
    }

    // Reject clean manuscript blue-markup leaks before staging into clean deliverables
    for (const xe of texEntries) {
      if (!/\.tex$/i.test(xe.name)) continue;
      if (xe.rel.split('/').some((seg) => seg.toLowerCase() === '.flowcopilot-revision')) continue;
      const rawClean = readText(xe.realPath);
      const strippedClean = stripTexComments(rawClean);
      if (
        rawClean.includes(APS_MARKUP_BEGIN_SENTINEL) ||
        /\\(?:apsrev|apsrevblock)(?![A-Za-z@])|\brevisionblue\b/.test(strippedClean)
      ) {
        errors.push(
          `[CLEAN_MARKUP_LEAK] Clean manuscript file "${xe.rel}" contains revision markup (\\apsrev / apsrevblock / revisionblue)`
        );
      }
    }
  }

  if (tamperedTemplateFiles.length > 0 || errors.length > 0) {
    return {
      ok: false,
      mode: 'paper-revision',
      revisionMode: effectiveRevisionMode,
      reportOnly: Boolean(reportOnly),
      paperFolderName: lockedRevisionFolderName,
      paperDir: reportOnly ? null : paperDirAbs,
      responseOutputDir: null,
      changelogOutputPath: changelogOutAbs,
      deliveryNotePath: deliveryOutAbs,
      copiedFiles,
      strippedGarbageFiles,
      templateChecksums,
      tamperedTemplateFiles,
      pendingAuthorChecks: [],
      manuscriptAuthorChecks: [],
      responseAuthorChecks: [],
      authorApprovalAudit,
      errors,
      warnings,
    };
  }

  fs.mkdirSync(outRootAbs, { recursive: true });
  let mainStem = 'main';
  let paperDirOutAbs = null;
  let respOutDirAbs = null;
  const lockedFiles = [];
  const stagedCompanionPdfs = [];

  const baselineProfileFile = path.join(root, 'work', '09-revisions', 'baseline', 'baseline-profile.json');
  const baselineProfileObj = fs.existsSync(baselineProfileFile) ? readJsonSafe(baselineProfileFile) : null;
  const companionTargetTexList = [
    ...new Set([
      ...(Array.isArray(contractObj?.companionTargets) ? contractObj.companionTargets : []),
      ...(Array.isArray(manifest?.companionTargets) ? manifest.companionTargets : []),
      ...(Array.isArray(manifest?.companion_targets) ? manifest.companion_targets : []),
      ...(Array.isArray(baselineProfileObj?.companionTargets) ? baselineProfileObj.companionTargets : []),
    ].map(normalizeContractRelPath).filter(Boolean)),
  ];
  const companionPdfRelLowerMap = new Map(
    companionTargetTexList.map((rel) => {
      const pdfRel = rel.replace(/\.tex$/i, '.pdf');
      return [pdfRel.toLowerCase(), pdfRel];
    })
  );
  const explicitCompanionPdfList = parseExplicitCompanionPdfSpecs(companionPdfs, root);

  const stagePdfWithFallback = ({ srcRealPath, destAbs, relInPaper }) => {
    const relFromRoot = relPosix(root, destAbs);
    const res = callSubmoduleSafe(() =>
      copyOrWritePdfWithLockFallback({
        srcPdfPath: srcRealPath,
        destPdfPath: destAbs,
        relTarget: relFromRoot,
        assertSafeWrite: (targetAbs) => assertSafeOutputTarget(targetAbs, outRootAbs, root, 'stage-deliverable'),
        simulateLockForTest: simulateLockedPdfRelPaths || false,
      })
    );
    if (res.locked && res.lockedEntry) {
      lockedFiles.push(res.lockedEntry);
      recordCopied(relPosix(paperDirAbs, res.writtenPath));
    } else {
      recordCopied(relInPaper);
    }
    return res;
  };

  if (!reportOnly && texAbs) {
    fs.mkdirSync(paperDirAbs, { recursive: true });
    paperDirOutAbs = paperDirAbs;
    const detectedMainAbs = detectMainTexInDir(texAbs);
    if (detectedMainAbs) {
      mainStem = path.basename(detectedMainAbs, path.extname(detectedMainAbs)) || 'main';
    }

    let bibAbs = null;
    if (bibPath) {
      bibAbs = resolveInsideWorkspace(bibPath, root, '--bib', { mustExist: true });
      inspectSafeSourcePath(bibAbs, root, '--bib');
    }

    let cleanPdfSrcAbs = null;
    if (pdfPath) {
      cleanPdfSrcAbs = resolveInsideWorkspace(pdfPath, root, '--pdf', { mustExist: true });
      inspectSafeSourcePath(cleanPdfSrcAbs, root, '--pdf');
    } else {
      for (const candName of [`${mainStem}_revised.pdf`, `${mainStem}.pdf`, 'main.pdf', 'paper.pdf']) {
        const candPdf = path.join(texAbs, candName);
        if (fs.existsSync(candPdf)) {
          inspectSafeSourcePath(candPdf, root, '--pdf');
          cleanPdfSrcAbs = candPdf;
          break;
        }
      }
    }

    let markedPdfSrcAbs = null;
    if (markedPdfPath) {
      markedPdfSrcAbs = resolveInsideWorkspace(markedPdfPath, root, '--marked-pdf', { mustExist: true });
      inspectSafeSourcePath(markedPdfSrcAbs, root, '--marked-pdf');
    } else if (effectiveRevisionMode === 'review') {
      const markedBuildDir = path.join(root, 'work', '07-latex', 'pass-marked', 'build');
      for (const candName of [`${mainStem}_marked_for_reviewers.pdf`, `${mainStem}.pdf`, 'main.pdf', 'paper.pdf']) {
        const candMarked = path.join(markedBuildDir, candName);
        if (fs.existsSync(candMarked)) {
          inspectSafeSourcePath(candMarked, root, '--marked-pdf');
          markedPdfSrcAbs = candMarked;
          break;
        }
      }
    }

    const autoFoundCompanionPdfs = [];
    for (const xe of texEntries) {
      if (xe.rel.split('/').some((seg) => seg.toLowerCase() === '.flowcopilot-revision')) {
        strippedGarbageFiles.push(xe.rel);
        continue;
      }
      const isBbl = /\.bbl$/i.test(xe.name);
      if (LATEX_BUILD_GARBAGE_RE.test(xe.name) && !(keepBbl && isBbl)) {
        strippedGarbageFiles.push(xe.rel);
        continue;
      }
      if (
        !xe.rel.includes('/') &&
        (xe.name.toLowerCase() === `${mainStem.toLowerCase()}.pdf` ||
          xe.name.toLowerCase() === `${mainStem.toLowerCase()}_revised.pdf` ||
          xe.name.toLowerCase() === `${mainStem.toLowerCase()}_marked_for_reviewers.pdf`)
      ) {
        continue;
      }
      if (companionPdfRelLowerMap.has(xe.rel.toLowerCase())) {
        autoFoundCompanionPdfs.push({
          label: xe.rel,
          srcRealPath: xe.realPath,
          destRel: companionPdfRelLowerMap.get(xe.rel.toLowerCase()),
        });
        continue;
      }
      if (!xe.rel.includes('/') && /^references\.bib$/i.test(xe.name) && bibAbs) {
        continue;
      }
      const buf = fs.readFileSync(xe.realPath);
      const dest = path.join(paperDirAbs, ...xe.rel.split('/'));
      assertSafeOutputTarget(dest, outRootAbs, root, 'stage-deliverable');
      atomicWriteBuffer(dest, buf);
      if (TEMPLATE_MACRO_EXT_RE.test(xe.name)) {
        const destSha = sha256Buffer(fs.readFileSync(dest));
        templateChecksums.push({ file: xe.rel, sha256: destSha, verified: destSha === sha256Buffer(buf) });
      }
      recordCopied(xe.rel);
    }

    if (bibAbs) {
      const destBib = path.join(paperDirAbs, 'references.bib');
      assertSafeOutputTarget(destBib, outRootAbs, root, 'stage-deliverable');
      atomicWriteBuffer(destBib, fs.readFileSync(inspectSafeSourcePath(bibAbs, root, '--bib').realPath));
      recordCopied('references.bib');
    }

    if (cleanPdfSrcAbs) {
      const cleanPdfRel = `${mainStem}_revised.pdf`;
      const destCleanPdf = path.join(paperDirAbs, cleanPdfRel);
      stagePdfWithFallback({
        srcRealPath: inspectSafeSourcePath(cleanPdfSrcAbs, root, '--pdf').realPath,
        destAbs: destCleanPdf,
        relInPaper: cleanPdfRel,
      });
    }

    if (markedPdfSrcAbs) {
      const markedPdfRel = `${mainStem}_marked_for_reviewers.pdf`;
      const destMarkedPdf = path.join(paperDirAbs, markedPdfRel);
      stagePdfWithFallback({
        srcRealPath: inspectSafeSourcePath(markedPdfSrcAbs, root, '--marked-pdf').realPath,
        destAbs: destMarkedPdf,
        relInPaper: markedPdfRel,
      });
    }

    // Export auto-detected & explicit Supplementary Material / companion PDFs via lock-safe writer
    const mergedCompanionSpecs = [...autoFoundCompanionPdfs];
    const seenCompDest = new Set(mergedCompanionSpecs.map((c) => c.destRel.toLowerCase()));
    for (const ec of explicitCompanionPdfList) {
      if (!seenCompDest.has(ec.destRel.toLowerCase())) {
        seenCompDest.add(ec.destRel.toLowerCase());
        mergedCompanionSpecs.push(ec);
      } else {
        const idx = mergedCompanionSpecs.findIndex((c) => c.destRel.toLowerCase() === ec.destRel.toLowerCase());
        if (idx >= 0) mergedCompanionSpecs[idx] = ec;
      }
    }
    for (const cp of mergedCompanionSpecs) {
      const destCompPdf = path.join(paperDirAbs, ...cp.destRel.split('/'));
      const cpRes = stagePdfWithFallback({
        srcRealPath: cp.srcRealPath,
        destAbs: destCompPdf,
        relInPaper: cp.destRel,
      });
      stagedCompanionPdfs.push({
        label: cp.label,
        relInPaper: cp.destRel,
        targetRel: relPosix(root, destCompPdf),
        writtenRel: relPosix(root, cpRes.writtenPath),
        locked: cpRes.locked,
      });
    }
  } else if (!reportOnly && explicitCompanionPdfList.length > 0) {
    fs.mkdirSync(paperDirAbs, { recursive: true });
    paperDirOutAbs = paperDirAbs;
    for (const cp of explicitCompanionPdfList) {
      const destCompPdf = path.join(paperDirAbs, ...cp.destRel.split('/'));
      const cpRes = stagePdfWithFallback({
        srcRealPath: cp.srcRealPath,
        destAbs: destCompPdf,
        relInPaper: cp.destRel,
      });
      stagedCompanionPdfs.push({
        label: cp.label,
        relInPaper: cp.destRel,
        targetRel: relPosix(root, destCompPdf),
        writtenRel: relPosix(root, cpRes.writtenPath),
        locked: cpRes.locked,
      });
    }
  }

  // Export response-to-reviewers/ when in review mode (both normal revise and reportOnly review!) or --response-dir given
  if (respSrcAbs && (effectiveRevisionMode === 'review' || Boolean(responseDir))) {
    const respOutAbs = path.join(paperDirAbs, 'response-to-reviewers');
    assertSafeOutputTarget(respOutAbs, outRootAbs, root, 'stage-deliverable');
    fs.mkdirSync(respOutAbs, { recursive: true });
    paperDirOutAbs = paperDirAbs;
    respOutDirAbs = respOutAbs;

    for (const reEntry of respEntries) {
      if (LATEX_BUILD_GARBAGE_RE.test(reEntry.name)) {
        strippedGarbageFiles.push(`response-to-reviewers/${reEntry.rel}`);
        continue;
      }
      if (/^reviewer-n\.tex$/i.test(reEntry.name) || /^template-manifest\.json$/i.test(reEntry.name)) {
        continue;
      }
      if (!reEntry.rel.includes('/') && /^(?:main|response-to-reviewers)(?:\.latest)?\.pdf$/i.test(reEntry.name)) {
        continue;
      }
      const buf = fs.readFileSync(reEntry.realPath);
      const dest = path.join(respOutAbs, ...reEntry.rel.split('/'));
      assertSafeOutputTarget(dest, outRootAbs, root, 'stage-deliverable');
      atomicWriteBuffer(dest, buf);
      if (TEMPLATE_MACRO_EXT_RE.test(reEntry.name)) {
        const destSha = sha256Buffer(fs.readFileSync(dest));
        const verified = expectedRespStySha && reEntry.name.toLowerCase() === 'response-template.sty' ? destSha === expectedRespStySha : destSha === sha256Buffer(buf);
        templateChecksums.push({ file: `response-to-reviewers/${reEntry.rel}`, sha256: destSha, verified });
      }
      recordCopied(`response-to-reviewers/${reEntry.rel}`);
    }

    // Ensure manuscript-aux-labels.tex is bridged into deliverables response-to-reviewers/ when manuscript .aux exists
    const destAuxBridgeTex = path.join(respOutAbs, 'manuscript-aux-labels.tex');
    if (!fs.existsSync(destAuxBridgeTex)) {
      const siblingRlAuxBridge = path.join(root, 'work', '09-revisions', 'response-letter', 'manuscript-aux-labels.tex');
      if (fs.existsSync(siblingRlAuxBridge)) {
        const sbInfo = inspectSafeSourcePath(siblingRlAuxBridge, root, 'manuscript-aux-labels.tex');
        if (sbInfo.isFile) {
          assertSafeOutputTarget(destAuxBridgeTex, outRootAbs, root, 'stage-deliverable');
          atomicWriteBuffer(destAuxBridgeTex, fs.readFileSync(sbInfo.realPath));
          recordCopied('response-to-reviewers/manuscript-aux-labels.tex');
        }
      } else if (texAbs) {
        const bridgeRes = callSubmoduleSafe(() =>
          buildManuscriptAuxBridge({
            manuscriptDir: texAbs,
            mainTexRel: `${mainStem}.tex`,
            companionTargets: companionTargetTexList,
          })
        );
        if (bridgeRes.auxFound) {
          assertSafeOutputTarget(destAuxBridgeTex, outRootAbs, root, 'stage-deliverable');
          atomicWriteFile(destAuxBridgeTex, bridgeRes.texContent);
          recordCopied('response-to-reviewers/manuscript-aux-labels.tex');
        }
      }
    }

    if (respPdfSrcAbs) {
      const destRespPdf = path.join(respOutAbs, 'response-to-reviewers.pdf');
      stagePdfWithFallback({
        srcRealPath: inspectSafeSourcePath(respPdfSrcAbs, root, '--response-pdf').realPath,
        destAbs: destRespPdf,
        relInPaper: 'response-to-reviewers/response-to-reviewers.pdf',
      });
    }

    const siblingRespMd = path.join(root, 'work', '09-revisions', 'reports', 'response-to-reviewers.md');
    if (fs.existsSync(siblingRespMd) && !fs.existsSync(path.join(respOutAbs, 'response-to-reviewers.md'))) {
      const mdInfo = inspectSafeSourcePath(siblingRespMd, root, 'response-to-reviewers.md');
      if (mdInfo.isFile) {
        const destRespMd = path.join(respOutAbs, 'response-to-reviewers.md');
        assertSafeOutputTarget(destRespMd, outRootAbs, root, 'stage-deliverable');
        atomicWriteBuffer(destRespMd, fs.readFileSync(mdInfo.realPath));
        recordCopied('response-to-reviewers/response-to-reviewers.md');
      }
    }
  }

  // Write outer revision-changelog.md first so we can scan it for response/report pendingAuthorChecks too
  const traceAuditMarkdown = renderAuthorApprovalTraceabilitySection(authorApprovalAudit);
  let changelogContent = changelogSrcAbs
    ? readText(changelogSrcAbs)
    : renderDefaultRevisionChangelog({
        paperFolderName: lockedRevisionFolderName,
        revisionMode: effectiveRevisionMode,
        reportOnly: Boolean(reportOnly),
        authorApprovalAudit,
      });
  if (
    changelogSrcAbs &&
    traceAuditMarkdown &&
    !changelogContent.includes('Author-Approved Unplanned Edits & Scope Amendments Traceability')
  ) {
    changelogContent = `${changelogContent.trimEnd()}\n\n${traceAuditMarkdown}`;
  }
  atomicWriteFile(changelogOutAbs, changelogContent);

  // Dual-surface \authorcheck scan
  const manuscriptAuthorChecks = [];
  const responseAuthorChecks = [];

  if (!reportOnly && fs.existsSync(paperDirAbs)) {
    const allPaperTex = walkFiles(paperDirAbs, { exts: /\.tex$/i });
    for (const fAbs of allPaperTex) {
      const relInPaper = relPosix(paperDirAbs, fAbs);
      if (relInPaper.startsWith('response-to-reviewers/')) continue;
      const stripped = stripTexComments(readText(fAbs).replace(/\r\n?/g, '\n'));
      const { checks } = extractAuthorChecksAndMask(stripped, buildLineIndex(stripped), relInPaper);
      for (const c of checks) {
        manuscriptAuthorChecks.push({ surface: 'manuscript', file: c.file, line: c.line, content: c.content });
      }
    }
  }

  if (respOutDirAbs) {
    const respStagedAbs = respOutDirAbs;
    const respStagedInfo = inspectSafeSourcePath(respStagedAbs, root, 'response-to-reviewers');
    let respFiles = [];
    try {
      const disc = discoverResponseFiles(respStagedAbs, respStagedInfo, root);
      respFiles = [...disc.primaryFiles, ...disc.companionMdFiles];
    } catch {
      respFiles = walkFiles(respStagedAbs, { exts: /\.(?:tex|md)$/i });
    }
    for (const rAbs of respFiles) {
      if (/^(?:reviewer-n|manuscript-aux-labels)\.tex$/i.test(path.basename(rAbs))) continue;
      const isMd = /\.md$/i.test(rAbs);
      const rawNorm = readText(rAbs).replace(/\r\n?/g, '\n');
      const stripped = isMd ? rawNorm : stripTexComments(rawNorm);
      const relFromOut = relPosix(outRootAbs, rAbs);
      const { checks } = extractAuthorChecksAndMask(stripped, buildLineIndex(stripped), relFromOut, { isMarkdown: isMd });
      for (const c of checks) {
        responseAuthorChecks.push({ surface: 'response', file: c.file, line: c.line, content: c.content });
      }
    }
  }

  // Also scan revision-changelog.md for any controlled \authorcheck{TBD: ...} on the report surface
  {
    const clNorm = changelogContent.replace(/\r\n?/g, '\n');
    const { checks } = extractAuthorChecksAndMask(clNorm, buildLineIndex(clNorm), 'revision-changelog.md', { isMarkdown: true });
    for (const c of checks) {
      responseAuthorChecks.push({ surface: 'response', file: c.file, line: c.line, content: c.content });
    }
  }

  const pendingAuthorChecks = [...manuscriptAuthorChecks, ...responseAuthorChecks];
  let rawDeliveryBody = deliveryNoteSrcAbs
    ? readText(deliveryNoteSrcAbs)
    : renderRevisionDeliveryNote({
        paperFolderName: lockedRevisionFolderName,
        revisionMode: effectiveRevisionMode,
        reportOnly: Boolean(reportOnly),
        mainStem,
        copiedFiles,
        stagedCompanionPdfs,
        strippedGarbageFiles,
        templateChecksums,
        manuscriptAuthorChecks,
        responseAuthorChecks,
        authorApprovalAudit,
      });
  if (
    deliveryNoteSrcAbs &&
    traceAuditMarkdown &&
    !rawDeliveryBody.includes('Author-Approved Unplanned Edits & Scope Amendments Traceability')
  ) {
    rawDeliveryBody = `${rawDeliveryBody.trimEnd()}\n\n${traceAuditMarkdown}`;
  }
  const lockBanner = renderLockedPdfRecoveryBanner(lockedFiles);
  const deliveryContent = lockBanner ? `${lockBanner}${rawDeliveryBody}` : rawDeliveryBody;
  atomicWriteFile(deliveryOutAbs, deliveryContent);

  return {
    ok: errors.length === 0,
    mode: 'paper-revision',
    revisionMode: effectiveRevisionMode,
    reportOnly: Boolean(reportOnly),
    paperFolderName: lockedRevisionFolderName,
    paperDir: paperDirOutAbs,
    responseOutputDir: respOutDirAbs,
    changelogOutputPath: changelogOutAbs,
    deliveryNotePath: deliveryOutAbs,
    copiedFiles,
    stagedCompanionPdfs,
    lockedFiles,
    strippedGarbageFiles,
    templateChecksums,
    tamperedTemplateFiles,
    pendingAuthorChecks,
    manuscriptAuthorChecks,
    responseAuthorChecks,
    authorApprovalAudit,
    errors,
    warnings,
  };
}

export function stageDeliverable({
  cwd = process.cwd(),
  mode = 'paper',
  revisionMode,
  reportOnly = false,
  markedPdfPath,
  responseDir,
  responsePdfPath,
  changelogPath,
  includeExemplarsMd = true,
  exemplarsDir,
  auditDir,
  styleDir,
  templateDir,
  texDir,
  bibPath,
  pdfPath,
  glossaryPath,
  deliveryNotePath,
  paperOutputRoot,
  title,
  keepBbl = false,
  companionPdfs = null,
  simulateLockedPdfRelPaths = null,
} = {}) {
  if (!cwd || typeof cwd !== 'string') throw usageError('stage-deliverable: --cwd is required');
  const root = path.resolve(cwd);
  if (hasWindowsAdsStream(cwd, root)) throw usageError('stage-deliverable: NTFS alternate data stream paths are rejected');
  if (!fs.existsSync(root)) throw usageError(`stage-deliverable: --cwd not found "${cwd}"`);

  const normMode = String(mode || 'paper').trim().toLowerCase();
  if (normMode !== 'paper' && normMode !== 'pdf-markdown' && normMode !== 'writing-standards' && normMode !== 'paper-revision') {
    throw usageError(`stage-deliverable: --mode must be "paper", "pdf-markdown", "writing-standards", or "paper-revision" (got "${mode}")`);
  }
  if (normMode === 'pdf-markdown') {
    return stageDeliverablePdfMarkdown({ root, paperOutputRoot, exemplarsDir, auditDir });
  }
  if (normMode === 'writing-standards') {
    return stageDeliverableWritingStandards({ root, paperOutputRoot, styleDir, exemplarsDir, includeExemplarsMd });
  }
  if (normMode === 'paper-revision') {
    return stageDeliverablePaperRevision({
      root,
      paperOutputRoot,
      revisionMode,
      reportOnly,
      templateDir,
      texDir,
      bibPath,
      pdfPath,
      markedPdfPath,
      responseDir,
      responsePdfPath,
      changelogPath,
      deliveryNotePath,
      title,
      keepBbl,
      companionPdfs,
      simulateLockedPdfRelPaths,
    });
  }

  const bbDir = path.join(root, 'work', 'blackboard');
  const manifestPath = path.join(bbDir, 'resources-manifest.json');
  const statePath = path.join(bbDir, 'state.json');
  const manifest = fs.existsSync(manifestPath) ? readJsonSafe(manifestPath) : null;
  const state = fs.existsSync(statePath) ? readJsonSafe(statePath) : null;

  const outRootSpec =
    paperOutputRoot ||
    (isPlainObject(manifest) && typeof manifest.paper_output_root === 'string' && manifest.paper_output_root.trim()
      ? manifest.paper_output_root.trim()
      : 'deliverables');
  const outRootAbs = resolveInsideWorkspace(outRootSpec, root, '--paper-output-root');
  assertSafeOutputTarget(outRootAbs, outRootAbs, root, '--paper-output-root');

  // Lock paper folder name once in resources-manifest.json across future title edits
  let paperFolderName = '';
  if (isPlainObject(manifest) && typeof manifest.locked_paper_folder_name === 'string' && manifest.locked_paper_folder_name.trim()) {
    const cand = manifest.locked_paper_folder_name.trim();
    if (/[<>:"/\\|?*\x00-\x1f]|\.\./.test(cand)) {
      throw usageError(`stage-deliverable: invalid locked_paper_folder_name "${cand}" in resources-manifest.json`);
    }
    paperFolderName = cand;
  } else {
    const effectiveTitle =
      (typeof title === 'string' && title.trim()) ||
      (isPlainObject(state) && typeof state.title === 'string' && state.title.trim()) ||
      'Manuscript';
    paperFolderName = sanitizePaperFolderName(effectiveTitle);
    if (isPlainObject(manifest)) {
      assertSafeOutputTarget(manifestPath, bbDir, root, 'resources-manifest');
      manifest.locked_paper_folder_name = paperFolderName;
      manifest.updated_at = nowIso();
      atomicWriteJson(manifestPath, manifest);
    } else if (fs.existsSync(bbDir)) {
      assertSafeOutputTarget(manifestPath, bbDir, root, 'resources-manifest');
      atomicWriteJson(
        manifestPath,
        defaultResourcesManifest({
          title: effectiveTitle,
          templateDir: templateDir || 'inputs/template',
          paperOutputRoot: relPosix(root, outRootAbs),
        })
      );
    }
  }

  const paperDirAbs = resolveInsideWorkspace(path.join(outRootAbs, paperFolderName), root, 'paperDir');
  assertSafeOutputTarget(paperDirAbs, outRootAbs, root, 'paperDir');

  // Resolve templateDir, texDir, bibPath, pdfPath, glossaryPath, deliveryNotePath inside workspace
  let tplAbs = null;
  if (templateDir) {
    tplAbs = resolveInsideWorkspace(templateDir, root, '--template-dir', { mustExist: true });
    inspectSafeSourcePath(tplAbs, root, '--template-dir');
  } else {
    const tplDefaultSpec =
      isPlainObject(manifest) && typeof manifest.template_dir === 'string' && manifest.template_dir.trim()
        ? manifest.template_dir.trim()
        : 'inputs/template';
    const candTpl = resolveInsideWorkspace(tplDefaultSpec, root, '--template-dir');
    if (candTpl && fs.existsSync(candTpl)) {
      inspectSafeSourcePath(candTpl, root, '--template-dir');
      tplAbs = candTpl;
    }
  }

  let texAbs = null;
  if (texDir) {
    texAbs = resolveInsideWorkspace(texDir, root, '--tex-dir', { mustExist: true });
  } else {
    const passB = path.join(root, 'work', '07-latex', 'pass-b', 'build');
    const passA = path.join(root, 'work', '07-latex', 'pass-a', 'build');
    if (fs.existsSync(passB)) texAbs = passB;
    else if (fs.existsSync(passA)) texAbs = passA;
    else throw usageError('stage-deliverable: --tex-dir not found (neither work/07-latex/pass-b/build nor pass-a/build exists)');
  }
  inspectSafeSourcePath(texAbs, root, '--tex-dir');
  if (isInside(texAbs, paperDirAbs) || isInside(paperDirAbs, texAbs)) {
    throw usageError('stage-deliverable: output paperDir and --tex-dir must not overlap');
  }

  let bibAbs = null;
  if (bibPath) {
    bibAbs = resolveInsideWorkspace(bibPath, root, '--bib', { mustExist: true });
    inspectSafeSourcePath(bibAbs, root, '--bib');
  } else {
    const defBib = path.join(root, 'work', '04-literature', 'references.bib');
    const buildBib = path.join(texAbs, 'references.bib');
    if (fs.existsSync(defBib)) {
      inspectSafeSourcePath(defBib, root, '--bib');
      bibAbs = defBib;
    } else if (fs.existsSync(buildBib)) {
      inspectSafeSourcePath(buildBib, root, '--bib');
      bibAbs = buildBib;
    }
  }

  let pdfAbs = null;
  if (pdfPath) {
    pdfAbs = resolveInsideWorkspace(pdfPath, root, '--pdf', { mustExist: true });
    inspectSafeSourcePath(pdfAbs, root, '--pdf');
  } else {
    for (const candName of ['main.pdf', 'paper.pdf']) {
      const candPdf = path.join(texAbs, candName);
      if (fs.existsSync(candPdf)) {
        inspectSafeSourcePath(candPdf, root, '--pdf');
        pdfAbs = candPdf;
        break;
      }
    }
  }

  let glossaryAbs = null;
  if (glossaryPath) {
    glossaryAbs = resolveInsideWorkspace(glossaryPath, root, '--glossary', { mustExist: true });
    inspectSafeSourcePath(glossaryAbs, root, '--glossary');
  } else {
    for (const gRel of ['work/02-style/output/terminology-glossary.md', 'work/02-style/output/terminology-glossary.json']) {
      const gCand = path.join(root, ...gRel.split('/'));
      if (fs.existsSync(gCand)) {
        inspectSafeSourcePath(gCand, root, '--glossary');
        glossaryAbs = gCand;
        break;
      }
    }
  }

  let deliveryNoteSrcAbs = null;
  if (deliveryNotePath) {
    deliveryNoteSrcAbs = resolveInsideWorkspace(deliveryNotePath, root, '--delivery-note', { mustExist: true });
    inspectSafeSourcePath(deliveryNoteSrcAbs, root, '--delivery-note');
  }

  const errors = [];
  const warnings = [];
  const copiedFiles = [];
  const strippedGarbageFiles = [];
  const templateChecksums = [];
  const tamperedTemplateFiles = [];
  const recordCopied = (relInPaper) => {
    if (!copiedFiles.includes(relInPaper)) copiedFiles.push(relInPaper);
  };

  // Walk templateDir and texDir safely (with lstatSync symlink escape interception)
  const tplEntries = tplAbs ? walkSafeSourceFiles(tplAbs, root, '--template-dir') : [];
  const texEntries = walkSafeSourceFiles(texAbs, root, '--tex-dir');

  const tplMacroByRel = new Map();
  const tplMacroByBase = new Map();
  for (const te of tplEntries) {
    if (TEMPLATE_MACRO_EXT_RE.test(te.name)) {
      const buf = fs.readFileSync(te.realPath);
      const sha = sha256Buffer(buf);
      const rec = { ...te, buf, sha256: sha };
      tplMacroByRel.set(te.rel.toLowerCase(), rec);
      if (!tplMacroByBase.has(te.name.toLowerCase())) tplMacroByBase.set(te.name.toLowerCase(), rec);
    }
  }

  // Verify zero tampering of .cls/.sty/.bst inside texDir against templateDir originals
  for (const xe of texEntries) {
    if (!TEMPLATE_MACRO_EXT_RE.test(xe.name)) continue;
    const orig = tplMacroByRel.get(xe.rel.toLowerCase()) || tplMacroByBase.get(xe.name.toLowerCase());
    if (orig) {
      const buildSha = sha256Buffer(fs.readFileSync(xe.realPath));
      if (buildSha !== orig.sha256) {
        tamperedTemplateFiles.push({
          file: xe.rel,
          expectedSha256: orig.sha256,
          actualSha256: buildSha,
        });
        errors.push(`Tampered official template file "${xe.rel}": build SHA-256 (${buildSha.slice(0, 12)}...) != template SHA-256 (${orig.sha256.slice(0, 12)}...)`);
      }
    }
  }

  const deliveryNoteOutAbs = path.join(outRootAbs, 'paper-delivery.md');
  const glossaryOutAbs = path.join(outRootAbs, 'terminology-glossary.md');

  if (tamperedTemplateFiles.length > 0) {
    return {
      ok: false,
      paperFolderName,
      paperDir: relPosix(root, paperDirAbs),
      deliveryNotePath: relPosix(root, deliveryNoteOutAbs),
      glossaryOutputPath: relPosix(root, glossaryOutAbs),
      copiedFiles,
      strippedGarbageFiles,
      templateChecksums,
      tamperedTemplateFiles,
      pendingAuthorChecks: [],
      errors,
      warnings,
    };
  }

  fs.mkdirSync(paperDirAbs, { recursive: true });
  const texRelSet = new Set(texEntries.map((x) => x.rel.toLowerCase()));

  // Step 3: Byte-for-byte copy of template .cls/.sty/.bst (and static style auxiliaries) + post-copy SHA-256 verification
  for (const te of tplEntries) {
    const isGarbage = LATEX_BUILD_GARBAGE_RE.test(te.name);
    if (isGarbage) continue;
    if (TEMPLATE_MACRO_EXT_RE.test(te.name)) {
      const rec = tplMacroByRel.get(te.rel.toLowerCase());
      const dest = path.join(paperDirAbs, ...te.rel.split('/'));
      assertSafeOutputTarget(dest, outRootAbs, root, 'stage-deliverable');
      atomicWriteBuffer(dest, rec.buf);
      const destSha = sha256Buffer(fs.readFileSync(dest));
      const verified = destSha === rec.sha256;
      if (!verified) {
        errors.push(`Template checksum mismatch after copying "${te.rel}"`);
      }
      templateChecksums.push({ file: te.rel, sha256: destSha, verified });
      recordCopied(te.rel);
    } else if (TEMPLATE_AUX_ASSET_EXT_RE.test(te.name) && !texRelSet.has(te.rel.toLowerCase())) {
      const dest = path.join(paperDirAbs, ...te.rel.split('/'));
      assertSafeOutputTarget(dest, outRootAbs, root, 'stage-deliverable');
      atomicWriteBuffer(dest, fs.readFileSync(te.realPath));
      recordCopied(te.rel);
    }
  }

  // Step 4: Copy clean manuscript .tex, sections, figures & assets while stripping LaTeX build garbage
  for (const xe of texEntries) {
    const isBbl = /\.bbl$/i.test(xe.name);
    if (LATEX_BUILD_GARBAGE_RE.test(xe.name) && !(keepBbl && isBbl)) {
      strippedGarbageFiles.push(xe.rel);
      continue;
    }
    if (TEMPLATE_MACRO_EXT_RE.test(xe.name)) {
      if (tplMacroByRel.has(xe.rel.toLowerCase()) || tplMacroByBase.has(xe.name.toLowerCase())) {
        continue; // Already verified & copied from templateDir
      }
      const buf = fs.readFileSync(xe.realPath);
      const dest = path.join(paperDirAbs, ...xe.rel.split('/'));
      assertSafeOutputTarget(dest, outRootAbs, root, 'stage-deliverable');
      atomicWriteBuffer(dest, buf);
      const sha = sha256Buffer(fs.readFileSync(dest));
      templateChecksums.push({ file: xe.rel, sha256: sha, verified: sha === sha256Buffer(buf) });
      recordCopied(xe.rel);
      continue;
    }
    // Root-level compiled main.pdf / paper.pdf is handled deterministically below as main.pdf
    if (!xe.rel.includes('/') && /^(?:main|paper)\.pdf$/i.test(xe.name)) {
      continue;
    }
    if (!xe.rel.includes('/') && /^references\.bib$/i.test(xe.name) && bibAbs) {
      continue;
    }
    const dest = path.join(paperDirAbs, ...xe.rel.split('/'));
    assertSafeOutputTarget(dest, outRootAbs, root, 'stage-deliverable');
    atomicWriteBuffer(dest, fs.readFileSync(xe.realPath));
    recordCopied(xe.rel);
  }

  if (bibAbs) {
    const destBib = path.join(paperDirAbs, 'references.bib');
    assertSafeOutputTarget(destBib, outRootAbs, root, 'stage-deliverable');
    atomicWriteBuffer(destBib, fs.readFileSync(inspectSafeSourcePath(bibAbs, root, '--bib').realPath));
    recordCopied('references.bib');
  }

  const lockedFiles = [];
  const stagedCompanionPdfs = [];
  const stageModeAPdf = ({ srcRealPath, destAbs, relInPaper }) => {
    const relFromRoot = relPosix(root, destAbs);
    const res = callSubmoduleSafe(() =>
      copyOrWritePdfWithLockFallback({
        srcPdfPath: srcRealPath,
        destPdfPath: destAbs,
        relTarget: relFromRoot,
        assertSafeWrite: (targetAbs) => assertSafeOutputTarget(targetAbs, outRootAbs, root, 'stage-deliverable'),
        simulateLockForTest: simulateLockedPdfRelPaths || false,
      })
    );
    if (res.locked && res.lockedEntry) {
      lockedFiles.push(res.lockedEntry);
      recordCopied(relPosix(paperDirAbs, res.writtenPath));
    } else {
      recordCopied(relInPaper);
    }
    return res;
  };

  if (pdfAbs) {
    const destPdf = path.join(paperDirAbs, 'main.pdf');
    stageModeAPdf({
      srcRealPath: inspectSafeSourcePath(pdfAbs, root, '--pdf').realPath,
      destAbs: destPdf,
      relInPaper: 'main.pdf',
    });
  }

  for (const cp of parseExplicitCompanionPdfSpecs(companionPdfs, root)) {
    const destCompPdf = path.join(paperDirAbs, ...cp.destRel.split('/'));
    const cpRes = stageModeAPdf({
      srcRealPath: cp.srcRealPath,
      destAbs: destCompPdf,
      relInPaper: cp.destRel,
    });
    stagedCompanionPdfs.push({
      label: cp.label,
      relInPaper: cp.destRel,
      targetRel: relPosix(root, destCompPdf),
      writtenRel: relPosix(root, cpRes.writtenPath),
      locked: cpRes.locked,
    });
  }

  // Step 5: Scan staged .tex files for pendingAuthorChecks[] and write outer terminology-glossary.md + paper-delivery.md
  const stagedTexFiles = collectLintFilesInReadingOrder([paperDirAbs], root, []);
  const pendingAuthorChecks = [];
  for (const stf of stagedTexFiles) {
    if (!/\.tex$/i.test(stf)) continue;
    const relInPaper = relPosix(paperDirAbs, stf);
    const stripped = stripTexComments(readText(stf).replace(/\r\n?/g, '\n'));
    const { checks } = extractAuthorChecksAndMask(stripped, buildLineIndex(stripped), relInPaper);
    pendingAuthorChecks.push(...checks);
  }

  assertSafeOutputTarget(glossaryOutAbs, outRootAbs, root, 'stage-deliverable');
  if (glossaryAbs && /\.md$/i.test(glossaryAbs)) {
    atomicWriteFile(glossaryOutAbs, readText(inspectSafeSourcePath(glossaryAbs, root, '--glossary').realPath));
  } else {
    const gJson = glossaryAbs ? readJsonSafe(inspectSafeSourcePath(glossaryAbs, root, '--glossary').realPath) : null;
    const srcLabel = glossaryAbs ? relPosix(root, glossaryAbs) : 'work/02-style/output/terminology-glossary.json';
    atomicWriteFile(glossaryOutAbs, renderSevenSectionGlossaryMarkdown(gJson, srcLabel));
  }

  assertSafeOutputTarget(deliveryNoteOutAbs, outRootAbs, root, 'stage-deliverable');
  const rawModeADelivery = deliveryNoteSrcAbs
    ? readText(inspectSafeSourcePath(deliveryNoteSrcAbs, root, '--delivery-note').realPath)
    : renderFourSectionDeliveryNote({
        paperFolderName,
        copiedFiles,
        strippedGarbageFiles,
        templateChecksums,
        pendingAuthorChecks,
      });
  const modeALockBanner = renderLockedPdfRecoveryBanner(lockedFiles);
  atomicWriteFile(deliveryNoteOutAbs, modeALockBanner ? `${modeALockBanner}${rawModeADelivery}` : rawModeADelivery);

  return {
    ok: errors.length === 0,
    paperFolderName,
    paperDir: relPosix(root, paperDirAbs),
    deliveryNotePath: relPosix(root, deliveryNoteOutAbs),
    glossaryOutputPath: relPosix(root, glossaryOutAbs),
    copiedFiles,
    stagedCompanionPdfs,
    lockedFiles,
    strippedGarbageFiles,
    templateChecksums,
    tamperedTemplateFiles,
    pendingAuthorChecks,
    errors,
    warnings,
  };
}

// =============================================================================================
// Subcommand 10 & 11: pdf-probe & pdf-render-pages (v1.3.0 Flow 3 OCR & <=10-Page Sharding)
// =============================================================================================

const MAX_PDF_STREAM_BYTES = 4 * 1024 * 1024; // 4 MB per FlateDecode stream cap (anti-zip-bomb)
const MAX_PDF_TOTAL_INFLATED_BYTES = 32 * 1024 * 1024; // 32 MB cumulative cap per PDF

function padPageNum(page, totalPages = 100) {
  const width = totalPages >= 1000 ? 4 : 3;
  return String(page).padStart(width, '0');
}

function formatCompactPageSpec(pages) {
  if (!Array.isArray(pages) || pages.length === 0) return '';
  const sorted = [...new Set(pages.map(Number).filter((n) => Number.isInteger(n) && n >= 1))].sort((a, b) => a - b);
  if (sorted.length === 0) return '';
  const parts = [];
  let runStart = sorted[0];
  let prev = sorted[0];
  for (let i = 1; i < sorted.length; i++) {
    const cur = sorted[i];
    if (cur === prev + 1) {
      prev = cur;
    } else {
      parts.push(runStart === prev ? `${runStart}` : `${runStart}-${prev}`);
      runStart = cur;
      prev = cur;
    }
  }
  parts.push(runStart === prev ? `${runStart}` : `${runStart}-${prev}`);
  return parts.join(',');
}

/**
 * Remainder-balanced splitter used across pdf-probe (25p extract chunks, <=10p OCR sub-shards, <=10p verifyShards)
 * and pdf-render-pages (<=10p render batches). Every returned chunk strictly satisfies `1 <= pages.length <= maxPerChunk`,
 * and adjacent chunk sizes differ by at most 1 page.
 */
export function computeBalancedRanges(pagesOrCount, maxPerChunk) {
  const cap = Math.floor(Number(maxPerChunk));
  if (!Number.isFinite(cap) || cap < 1) {
    throw usageError(`computeBalancedRanges: maxPerChunk must be an integer >= 1 (got "${maxPerChunk}")`);
  }
  let list = [];
  if (typeof pagesOrCount === 'number') {
    const total = Math.floor(pagesOrCount);
    if (!Number.isFinite(total) || total < 0) {
      throw usageError(`computeBalancedRanges: invalid page count "${pagesOrCount}"`);
    }
    for (let p = 1; p <= total; p++) list.push(p);
  } else if (Array.isArray(pagesOrCount)) {
    list = [...new Set(pagesOrCount.map((x) => Math.floor(Number(x))).filter((n) => Number.isFinite(n) && n >= 1))].sort(
      (a, b) => a - b
    );
  } else {
    throw usageError('computeBalancedRanges: expected a page count number or array of page numbers');
  }

  if (list.length === 0) return [];
  const chunkCount = Math.ceil(list.length / cap);
  const baseSize = Math.floor(list.length / chunkCount);
  const rem = list.length % chunkCount;
  const out = [];
  let cursor = 0;
  for (let i = 0; i < chunkCount; i++) {
    const size = baseSize + (i < rem ? 1 : 0);
    const pages = list.slice(cursor, cursor + size);
    cursor += size;
    const pageStart = pages[0];
    const pageEnd = pages[pages.length - 1];
    out.push({
      index: i + 1,
      totalChunks: chunkCount,
      pages,
      pageStart,
      pageEnd,
      pageCount: pages.length,
      isContiguous: pages.length === pageEnd - pageStart + 1,
      pageSpec: formatCompactPageSpec(pages),
    });
  }
  return out;
}

function parsePageSpec(spec, maxPage, label = '--pages') {
  if (spec === undefined || spec === null || spec === '' || String(spec).trim().toLowerCase() === 'all') {
    const all = [];
    for (let p = 1; p <= maxPage; p++) all.push(p);
    return all;
  }
  if (Array.isArray(spec)) {
    const nums = spec.map((x) => Number(x));
    if (nums.some((n) => !Number.isInteger(n) || n < 1 || n > maxPage)) {
      throw usageError(`${label}: page number out of bounds 1..${maxPage}`);
    }
    return [...new Set(nums)].sort((a, b) => a - b);
  }
  const s = String(spec).trim();
  if (!s) throw usageError(`${label}: empty page specification`);
  const set = new Set();
  for (const part of s.split(',')) {
    const tok = part.trim();
    if (!tok) continue;
    const rm = /^(\d+)(?:\s*-\s*(\d+))?$/.exec(tok);
    if (!rm) throw usageError(`${label}: invalid page specification "${s}" (expected "all", "1-8", or "4,6,15")`);
    const a = Number(rm[1]);
    const b = rm[2] !== undefined ? Number(rm[2]) : a;
    if (a < 1 || b < 1 || a > b || b > maxPage) {
      throw usageError(`${label}: page range "${tok}" is out of bounds 1..${maxPage}`);
    }
    for (let p = a; p <= b; p++) set.add(p);
  }
  if (set.size === 0) throw usageError(`${label}: no valid pages in "${s}"`);
  return [...set].sort((a, b) => a - b);
}

function assertValidPdfMagic(realFilePath, label = 'pdf') {
  let fd;
  try {
    fd = fs.openSync(realFilePath, 'r');
    const headBuf = Buffer.allocUnsafe(1024);
    const bytesRead = fs.readSync(fd, headBuf, 0, 1024, 0);
    if (bytesRead < 5 || !headBuf.subarray(0, bytesRead).includes(Buffer.from('%PDF-'))) {
      throw usageError(`${label}: file does not contain a valid "%PDF-" header ("${path.basename(realFilePath)}")`);
    }
  } finally {
    if (fd !== undefined) {
      try {
        fs.closeSync(fd);
      } catch {
        /* ignore */
      }
    }
  }
}

function resolveSafePdfInput(rawPath, root, label = '--pdf', { allowExternalInput = false } = {}) {
  if (!rawPath || typeof rawPath !== 'string' || !rawPath.trim()) {
    throw usageError(`${label}: PDF path is required`);
  }
  const s = rawPath.trim();
  if (s.includes('\0')) throw usageError(`${label}: NUL byte in path`);
  const reserved = hasWindowsReservedSegment(s);
  if (reserved) throw usageError(`${label}: Windows reserved device name "${reserved}" is rejected`);
  const abs = path.resolve(root, s);
  if (hasWindowsAdsStream(s, abs)) throw usageError(`${label}: NTFS alternate data stream paths are rejected ("${s}")`);
  if (!allowExternalInput && !isInside(root, abs)) {
    throw usageError(`${label}: "${s}" resolves outside --cwd "${root}" (pass --allow-external-input for read-only external PDFs)`);
  }

  let lst;
  try {
    lst = fs.lstatSync(abs);
  } catch {
    throw usageError(`${label}: PDF file not found "${s}"`);
  }
  let realPath = abs;
  if (lst.isSymbolicLink()) {
    try {
      realPath = fs.realpathSync.native ? fs.realpathSync.native(abs) : fs.realpathSync(abs);
    } catch {
      throw usageError(`${label}: dangling symbolic link rejected ("${s}")`);
    }
    if (!allowExternalInput && !isInside(root, realPath)) {
      throw usageError(`${label}: symbolic link escapes --cwd ("${s}")`);
    }
  } else {
    realPath = resolveDeepestRealPath(abs);
    if (!allowExternalInput && !isInside(root, realPath)) {
      throw usageError(`${label}: path escapes --cwd ("${s}")`);
    }
  }

  let st;
  try {
    st = fs.statSync(realPath);
  } catch {
    throw usageError(`${label}: unable to stat "${s}"`);
  }
  if (!st.isFile()) {
    throw usageError(`${label}: expected a regular .pdf file ("${s}")`);
  }
  if (!/\.pdf$/i.test(abs) && !/\.pdf$/i.test(realPath)) {
    throw usageError(`${label}: file must have a .pdf extension ("${s}")`);
  }
  assertValidPdfMagic(realPath, label);
  return { abs, realPath };
}

function enumerateSafePdfInputs(inputSpec, root, { allowExternalInput = false } = {}) {
  if (inputSpec === undefined || inputSpec === null || inputSpec === '' || inputSpec === true || inputSpec === false) {
    throw usageError('pdf-probe: --input is required');
  }
  const specs = Array.isArray(inputSpec)
    ? inputSpec.map((x) => String(x).trim()).filter(Boolean)
    : String(inputSpec)
        .split(',')
        .map((x) => x.trim())
        .filter(Boolean);
  if (specs.length === 0) throw usageError('pdf-probe: --input is required');

  const collected = [];
  const seenReal = new Set();
  const pushUnique = (item) => {
    const key = process.platform === 'win32' ? item.realPath.toLowerCase() : item.realPath;
    if (!seenReal.has(key)) {
      seenReal.add(key);
      collected.push(item);
    }
  };

  for (const sp of specs) {
    if (sp.includes('\0')) throw usageError('--input: NUL byte in path');
    const reserved = hasWindowsReservedSegment(sp);
    if (reserved) throw usageError(`--input: Windows reserved device name "${reserved}" is rejected`);
    const abs = path.resolve(root, sp);
    if (hasWindowsAdsStream(sp, abs)) throw usageError(`--input: NTFS alternate data stream paths are rejected ("${sp}")`);
    if (!allowExternalInput && !isInside(root, abs)) {
      throw usageError(`--input: "${sp}" resolves outside --cwd "${root}" (pass --allow-external-input for external PDFs)`);
    }
    let lst;
    try {
      lst = fs.lstatSync(abs);
    } catch {
      throw usageError(`--input: not found "${sp}"`);
    }
    let targetReal = abs;
    if (lst.isSymbolicLink()) {
      try {
        targetReal = fs.realpathSync.native ? fs.realpathSync.native(abs) : fs.realpathSync(abs);
      } catch {
        throw usageError(`--input: dangling symbolic link rejected ("${sp}")`);
      }
      if (!allowExternalInput && !isInside(root, targetReal)) {
        throw usageError(`--input: symbolic link escapes --cwd ("${sp}")`);
      }
    }
    const st = fs.statSync(targetReal);
    if (st.isDirectory()) {
      const names = fs
        .readdirSync(abs)
        .filter((n) => /\.pdf$/i.test(n) && !/\.tmp\.\d+\./.test(n))
        .sort((a, b) => a.localeCompare(b));
      for (const name of names) {
        pushUnique(resolveSafePdfInput(path.join(abs, name), root, '--input', { allowExternalInput }));
      }
    } else {
      pushUnique(resolveSafePdfInput(sp, root, '--input', { allowExternalInput }));
    }
  }

  if (collected.length === 0) {
    throw usageError('pdf-probe: no .pdf files found under --input');
  }
  return collected;
}

// Zero-install host PDF toolchain discovery (cached per process, shell: false, zero pip install)
let cachedHostPdfTools = null;

const PDF_CLI_BINARIES = Object.freeze(['pdfinfo', 'pdftotext', 'pdftoppm', 'magick', 'mineru', 'marker_single', 'docling']);
const PY_MODULE_PROBE_SCRIPT = [
  'import importlib.util, json',
  'mods = ["fitz", "pdfplumber", "pypdfium2", "pdf2image", "pypdf"]',
  'print(json.dumps({m: (importlib.util.find_spec(m) is not None) for m in mods}))',
].join('; ');

function probeHostPdfToolsOnce() {
  if (cachedHostPdfTools) return cachedHostPdfTools;
  const off = String(process.env.ACCEPT_PAPER_SWARM_PDF_PROBE || '').toLowerCase() === 'off';
  const cliBins = off
    ? Object.fromEntries(PDF_CLI_BINARIES.map((b) => [b, false]))
    : probeBinaries(PDF_CLI_BINARIES);

  let pythonBin = null;
  const pyModules = { fitz: false, pdfplumber: false, pypdfium2: false, pdf2image: false, pypdf: false };
  if (!off) {
    const pyCands = process.platform === 'win32' ? ['python', 'py', 'python3'] : ['python3', 'python'];
    for (const cand of pyCands) {
      try {
        const args = cand === 'py' ? ['-3', '-c', PY_MODULE_PROBE_SCRIPT] : ['-c', PY_MODULE_PROBE_SCRIPT];
        const r = spawnSync(cand, args, { encoding: 'utf8', timeout: 4500, windowsHide: true, shell: false });
        if (r.status === 0 && String(r.stdout || '').trim().startsWith('{')) {
          const parsed = JSON.parse(String(r.stdout).trim());
          if (isPlainObject(parsed)) {
            pythonBin = cand;
            for (const m of Object.keys(pyModules)) pyModules[m] = Boolean(parsed[m]);
            break;
          }
        }
      } catch {
        /* try next candidate */
      }
    }
  }

  cachedHostPdfTools = Object.freeze({
    ...cliBins,
    pythonBin,
    pythonModules: Object.freeze(pyModules),
    fitz: pyModules.fitz,
    pdfplumber: pyModules.pdfplumber,
    pypdfium2: pyModules.pypdfium2,
    pdf2image: pyModules.pdf2image,
    pypdf: pyModules.pypdf,
  });
  return cachedHostPdfTools;
}

function resolveEffectivePdfTools({ probeTools = true, toolsOverride = null } = {}) {
  const emptyMods = { fitz: false, pdfplumber: false, pypdfium2: false, pdf2image: false, pypdf: false };
  const base = probeTools
    ? probeHostPdfToolsOnce()
    : {
        ...Object.fromEntries(PDF_CLI_BINARIES.map((b) => [b, false])),
        pythonBin: null,
        pythonModules: { ...emptyMods },
        ...emptyMods,
      };
  if (!isPlainObject(toolsOverride)) {
    return {
      ...base,
      pythonModules: { ...(base.pythonModules || emptyMods) },
    };
  }
  const mergedMods = {
    ...(base.pythonModules || emptyMods),
    ...(isPlainObject(toolsOverride.pythonModules) ? toolsOverride.pythonModules : {}),
  };
  for (const m of Object.keys(emptyMods)) {
    if (typeof toolsOverride[m] === 'boolean') mergedMods[m] = toolsOverride[m];
  }
  return {
    ...base,
    ...toolsOverride,
    pythonModules: mergedMods,
    fitz: mergedMods.fitz,
    pdfplumber: mergedMods.pdfplumber,
    pypdfium2: mergedMods.pypdfium2,
    pdf2image: mergedMods.pdf2image,
    pypdf: mergedMods.pypdf,
  };
}

function decodePdfLiteralString(lit) {
  let out = '';
  for (let i = 0; i < lit.length; i++) {
    const ch = lit[i];
    if (ch !== '\\') {
      out += ch;
      continue;
    }
    const nxt = lit[++i];
    if (nxt === undefined) break;
    if (nxt === 'n') out += '\n';
    else if (nxt === 'r') out += '\r';
    else if (nxt === 't') out += '\t';
    else if (nxt === 'b') out += '\b';
    else if (nxt === 'f') out += '\f';
    else if (nxt === '\r') {
      if (lit[i + 1] === '\n') i++;
    } else if (nxt === '\n') {
      /* line continuation */
    } else if (nxt >= '0' && nxt <= '7') {
      let oct = nxt;
      if (lit[i + 1] >= '0' && lit[i + 1] <= '7') oct += lit[++i];
      if (lit[i + 1] >= '0' && lit[i + 1] <= '7') oct += lit[++i];
      out += String.fromCharCode(parseInt(oct, 8));
    } else {
      out += nxt;
    }
  }
  if (out.length >= 2 && out.charCodeAt(0) === 0xfe && out.charCodeAt(1) === 0xff) {
    let utf = '';
    for (let j = 2; j + 1 < out.length; j += 2) {
      utf += String.fromCharCode((out.charCodeAt(j) << 8) | out.charCodeAt(j + 1));
    }
    return utf;
  }
  return out;
}

function decodePdfHexString(hexRaw) {
  const clean = hexRaw.replace(/\s+/g, '');
  const padded = clean.length % 2 === 1 ? `${clean}0` : clean;
  const bytes = Buffer.from(padded, 'hex');
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    let utf = '';
    for (let j = 2; j + 1 < bytes.length; j += 2) {
      utf += String.fromCharCode((bytes[j] << 8) | bytes[j + 1]);
    }
    return utf;
  }
  return bytes.toString('latin1');
}

function extractPdfContentStreamText(streamLatin) {
  const s = String(streamLatin || '');
  const chunks = [];
  let i = 0;
  const n = s.length;

  const readParenLiteral = (startIdx) => {
    let depth = 0;
    let cur = '';
    for (let k = startIdx; k < n; k++) {
      const c = s[k];
      if (c === '\\') {
        cur += c;
        if (k + 1 < n) cur += s[++k];
        continue;
      }
      if (c === '(') {
        if (depth > 0) cur += c;
        depth++;
      } else if (c === ')') {
        depth--;
        if (depth === 0) return { raw: cur, end: k + 1 };
        cur += c;
      } else {
        cur += c;
      }
    }
    return { raw: cur, end: n };
  };

  while (i < n) {
    const c = s[i];
    if (c === '%') {
      const nl = s.indexOf('\n', i);
      i = nl >= 0 ? nl + 1 : n;
      continue;
    }
    if (c === '(') {
      const p = readParenLiteral(i);
      const after = s.slice(p.end, p.end + 24);
      const opM = /^\s*(Tj|'|")(?![A-Za-z])/.exec(after);
      if (opM) {
        if (opM[1] === "'" || opM[1] === '"') chunks.push('\n');
        chunks.push(decodePdfLiteralString(p.raw));
        i = p.end + opM[0].length;
        continue;
      }
      i = p.end;
      continue;
    }
    if (c === '<' && s[i + 1] !== '<') {
      const close = s.indexOf('>', i + 1);
      if (close > i) {
        const hexBody = s.slice(i + 1, close);
        const after = s.slice(close + 1, close + 20);
        const opM = /^\s*Tj(?![A-Za-z])/.exec(after);
        if (opM && /^[0-9A-Fa-f\s]+$/.test(hexBody)) {
          chunks.push(decodePdfHexString(hexBody));
          i = close + 1 + opM[0].length;
          continue;
        }
        i = close + 1;
        continue;
      }
    }
    if (c === '[') {
      // Potential [...] TJ array
      let k = i + 1;
      const arrParts = [];
      while (k < n && s[k] !== ']') {
        if (s[k] === '(') {
          const p = readParenLiteral(k);
          arrParts.push(decodePdfLiteralString(p.raw));
          k = p.end;
        } else if (s[k] === '<' && s[k + 1] !== '<') {
          const close = s.indexOf('>', k + 1);
          if (close > k) {
            const hexBody = s.slice(k + 1, close);
            if (/^[0-9A-Fa-f\s]+$/.test(hexBody)) arrParts.push(decodePdfHexString(hexBody));
            k = close + 1;
          } else {
            k++;
          }
        } else {
          const numM = /^[-+]?\d+(?:\.\d+)?/.exec(s.slice(k, k + 24));
          if (numM) {
            if (Number(numM[0]) <= -120) arrParts.push(' ');
            k += numM[0].length;
          } else {
            k++;
          }
        }
      }
      if (k < n && s[k] === ']') {
        const after = s.slice(k + 1, k + 20);
        const tjM = /^\s*TJ(?![A-Za-z])/.exec(after);
        if (tjM) {
          chunks.push(arrParts.join(''));
          i = k + 1 + tjM[0].length;
          continue;
        }
        i = k + 1;
        continue;
      }
    }
    // Line break operators: T*, or Td/TD with non-zero vertical translation
    if (c === 'T' && s[i + 1] === '*' && (i === 0 || !/[A-Za-z0-9/]/.test(s[i - 1])) && !/[A-Za-z0-9]/.test(s[i + 2] || '')) {
      chunks.push('\n');
      i += 2;
      continue;
    }
    if ((c === '-' || c === '+' || (c >= '0' && c <= '9')) && (i === 0 || /\s/.test(s[i - 1]))) {
      const tdM = /^([-+]?\d+(?:\.\d+)?)\s+([-+]?\d+(?:\.\d+)?)\s+T[dD](?![A-Za-z])/.exec(s.slice(i, i + 48));
      if (tdM) {
        if (Math.abs(Number(tdM[2])) > 0.5) chunks.push('\n');
        else if (Number(tdM[1]) > 4) chunks.push(' ');
        i += tdM[0].length;
        continue;
      }
    }
    i++;
  }

  return chunks
    .join('')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map(trimRightSpacesLinear)
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function inflatePdfStreamBounded(rawBuf, budgetState) {
  if (!rawBuf || rawBuf.length === 0) return Buffer.alloc(0);
  const remaining = MAX_PDF_TOTAL_INFLATED_BYTES - budgetState.totalInflated;
  if (remaining <= 0) {
    budgetState.limitExceeded = true;
    return null;
  }
  const cap = Math.min(MAX_PDF_STREAM_BYTES, remaining);
  let decoded = null;
  try {
    decoded = zlib.inflateSync(rawBuf, { maxOutputLength: cap });
  } catch (err) {
    if (err && (err.code === 'ERR_BUFFER_TOO_LARGE' || /maxOutputLength|larger than/i.test(String(err.message || '')))) {
      budgetState.limitExceeded = true;
      return null;
    }
    try {
      decoded = zlib.inflateRawSync(rawBuf, { maxOutputLength: cap });
    } catch (err2) {
      if (err2 && (err2.code === 'ERR_BUFFER_TOO_LARGE' || /maxOutputLength|larger than/i.test(String(err2.message || '')))) {
        budgetState.limitExceeded = true;
      }
      return null;
    }
  }
  budgetState.totalInflated += decoded.length;
  return decoded;
}

/**
 * Tier-3 pure Node.js zero-dependency PDF inspector: counts leaf `/Type /Page` objects (with PDF 1.5+
 * ObjStm and `/Type /Pages /Count` fallback), detects `/Encrypt`, and extracts per-page text from
 * uncompressed and bounded `FlateDecode` streams (`maxOutputLength: 4MB`, cumulative `<= 32MB`).
 */
function inspectPdfPureNodeBuffer(realFilePath) {
  const buf = fs.readFileSync(realFilePath);
  const latin = buf.toString('latin1');
  const objectsById = new Map();
  const orderedObjects = [];
  const nonStreamSlices = [];
  const budgetState = { totalInflated: 0, limitExceeded: false };

  const objRe = /(?:^|[\r\n\s])(\d+)[ \t]+(\d+)[ \t]+obj\b/g;
  let lastEnd = 0;
  let m;
  while ((m = objRe.exec(latin)) !== null) {
    const leadOffset = m[0].length - m[0].trimStart().length;
    const objStart = m.index + leadOffset;
    if (objStart > lastEnd) nonStreamSlices.push(latin.slice(lastEnd, objStart));
    const objNum = Number(m[1]);
    const bodyStart = m.index + m[0].length;
    const endObjIdx = latin.indexOf('endobj', bodyStart);
    if (endObjIdx < 0) break;

    const rawBody = latin.slice(bodyStart, endObjIdx);
    const streamMatch = /stream(?:\r\n|\n)/.exec(rawBody);
    let dictText = rawBody;
    let rawStreamBuf = null;
    if (streamMatch) {
      dictText = rawBody.slice(0, streamMatch.index);
      const streamDataStart = bodyStart + streamMatch.index + streamMatch[0].length;
      const endStreamRel = rawBody.lastIndexOf('endstream');
      if (endStreamRel > streamMatch.index) {
        let streamDataEnd = bodyStart + endStreamRel;
        if (buf[streamDataEnd - 1] === 0x0a) streamDataEnd--;
        if (buf[streamDataEnd - 1] === 0x0d) streamDataEnd--;
        if (streamDataEnd >= streamDataStart) {
          rawStreamBuf = buf.subarray(streamDataStart, streamDataEnd);
        }
      }
    }
    nonStreamSlices.push(dictText);
    const rec = { objNum, dictText, rawStreamBuf, decodedStreamLatin: undefined };
    objectsById.set(objNum, rec);
    orderedObjects.push(rec);
    lastEnd = endObjIdx + 6;
    objRe.lastIndex = lastEnd;
  }
  if (lastEnd < latin.length) nonStreamSlices.push(latin.slice(lastEnd));

  const getDecodedStream = (rec) => {
    if (!rec || !rec.rawStreamBuf) return null;
    if (rec.decodedStreamLatin !== undefined) return rec.decodedStreamLatin;
    const isFlate = /\/(?:FlateDecode|Fl)\b/.test(rec.dictText);
    const hasOtherFilter = /\/(?:DCTDecode|JPXDecode|JBIG2Decode|CCITTFaxDecode|LZWDecode|RunLengthDecode)\b/.test(rec.dictText);
    if (hasOtherFilter) {
      rec.decodedStreamLatin = null;
      return null;
    }
    if (isFlate) {
      const inf = inflatePdfStreamBounded(rec.rawStreamBuf, budgetState);
      rec.decodedStreamLatin = inf ? inf.toString('latin1') : null;
      return rec.decodedStreamLatin;
    }
    if (rec.rawStreamBuf.length > MAX_PDF_STREAM_BYTES) {
      budgetState.limitExceeded = true;
      rec.decodedStreamLatin = null;
      return null;
    }
    rec.decodedStreamLatin = rec.rawStreamBuf.toString('latin1');
    return rec.decodedStreamLatin;
  };

  // Unpack PDF 1.5+ compressed object streams (/Type /ObjStm) if present
  const objStmDictTexts = [];
  for (const rec of orderedObjects) {
    if (/\/Type\s*\/ObjStm\b/.test(rec.dictText) && rec.rawStreamBuf) {
      const dec = getDecodedStream(rec);
      if (dec) {
        const firstM = /\/First\s+(\d+)/.exec(rec.dictText);
        const firstOff = firstM ? Math.min(dec.length, Number(firstM[1])) : 0;
        objStmDictTexts.push(dec.slice(firstOff));
      }
    }
  }

  const nonStreamJoined = nonStreamSlices.join('\n');
  const encrypted = /\/Encrypt\b/.test(nonStreamJoined);

  // Order leaf /Type /Page objects via /Pages /Kids tree when available
  const leafById = new Map();
  const pagesNodes = [];
  for (const rec of orderedObjects) {
    if (/\/Type\s*\/Page(?![A-Za-z])/.test(rec.dictText)) {
      leafById.set(rec.objNum, rec);
    } else if (/\/Type\s*\/Pages(?![A-Za-z])/.test(rec.dictText)) {
      pagesNodes.push(rec);
    }
  }

  const orderedLeaves = [];
  const visitedTreeIds = new Set();
  const walkKids = (nodeId, depth) => {
    if (depth > 16 || visitedTreeIds.has(nodeId)) return;
    visitedTreeIds.add(nodeId);
    if (leafById.has(nodeId)) {
      orderedLeaves.push(leafById.get(nodeId));
      return;
    }
    const node = objectsById.get(nodeId);
    if (!node) return;
    const kidsIdx = node.dictText.indexOf('/Kids');
    if (kidsIdx < 0) return;
    const openB = node.dictText.indexOf('[', kidsIdx);
    if (openB < 0) return;
    const closeB = readBalanced(node.dictText, openB, '[', ']');
    const kidsBody = closeB > openB ? node.dictText.slice(openB + 1, closeB - 1) : node.dictText.slice(openB + 1);
    for (const refM of kidsBody.matchAll(/\b(\d+)\s+\d+\s+R\b/g)) {
      walkKids(Number(refM[1]), depth + 1);
    }
  };

  const rootPagesNode = pagesNodes.find((n) => !/\/Parent\b/.test(n.dictText)) || pagesNodes[0];
  if (rootPagesNode) walkKids(rootPagesNode.objNum, 0);
  for (const rec of orderedObjects) {
    if (leafById.has(rec.objNum) && !orderedLeaves.includes(rec)) {
      orderedLeaves.push(rec);
    }
  }

  let pageCount = orderedLeaves.length;
  if (pageCount === 0 && objStmDictTexts.length > 0) {
    for (const txt of objStmDictTexts) {
      const ms = txt.match(/\/Type\s*\/Page(?![A-Za-z])/g);
      if (ms) pageCount += ms.length;
    }
  }
  if (pageCount === 0) {
    let maxCount = 0;
    const allDicts = `${nonStreamJoined}\n${objStmDictTexts.join('\n')}`;
    for (const pm of allDicts.matchAll(/\/Type\s*\/Pages(?![A-Za-z])[\s\S]{0,400}?\/Count\s+(\d+)/g)) {
      const c = Number(pm[1]);
      if (c > maxCount) maxCount = c;
    }
    if (maxCount === 0) {
      for (const cm of allDicts.matchAll(/\/Count\s+(\d+)/g)) {
        const c = Number(cm[1]);
        if (c > maxCount && c <= 5000) maxCount = c;
      }
    }
    pageCount = maxCount;
  }
  if (pageCount === 0) {
    // Fallback raw scan across whole buffer in case indirect object spacing was non-standard
    const rawMatches = latin.match(/\/Type\s*\/Page(?![A-Za-z])/g);
    pageCount = rawMatches ? rawMatches.length : 1;
  }

  const pageTexts = [];
  for (let p = 0; p < pageCount; p++) {
    const leaf = orderedLeaves[p];
    if (!leaf || encrypted) {
      pageTexts.push('');
      continue;
    }
    const contentIds = [];
    const arrM = /\/Contents\s*\[([^\]]*)\]/.exec(leaf.dictText);
    if (arrM) {
      for (const rm of arrM[1].matchAll(/\b(\d+)\s+\d+\s+R\b/g)) contentIds.push(Number(rm[1]));
    } else {
      const singleM = /\/Contents\s+(\d+)\s+\d+\s+R\b/.exec(leaf.dictText);
      if (singleM) contentIds.push(Number(singleM[1]));
    }
    const streamTexts = [];
    if (contentIds.length > 0) {
      for (const cid of contentIds) {
        const dec = getDecodedStream(objectsById.get(cid));
        if (dec) streamTexts.push(extractPdfContentStreamText(dec));
      }
    } else if (leaf.rawStreamBuf) {
      const dec = getDecodedStream(leaf);
      if (dec) streamTexts.push(extractPdfContentStreamText(dec));
    }
    pageTexts.push(streamTexts.filter(Boolean).join('\n'));
  }

  return {
    pageCount,
    encrypted,
    pageTexts,
    flateLimitExceeded: budgetState.limitExceeded,
    source: 'node-buffer',
  };
}

const PY_INSPECT_PDF_SCRIPT = [
  'import json, sys',
  'pdf_path = sys.argv[1]',
  'mode = sys.argv[2]',
  'if mode == "fitz":',
  '    import fitz',
  '    doc = fitz.open(pdf_path)',
  '    enc = bool(doc.is_encrypted)',
  '    pages = [] if enc else [doc[i].get_text("text") for i in range(len(doc))]',
  '    print(json.dumps({"pageCount": len(doc), "encrypted": enc, "pageTexts": pages, "source": "pymupdf"}))',
  'else:',
  '    import pdfplumber',
  '    with pdfplumber.open(pdf_path) as pdf:',
  '        pages = [(p.extract_text() or "") for p in pdf.pages]',
  '        print(json.dumps({"pageCount": len(pdf.pages), "encrypted": False, "pageTexts": pages, "source": "pdfplumber"}))',
].join('\n');

function inspectPdfThreeTier(realFilePath, effectiveTools) {
  // Tier 1: Python pymupdf (fitz) or pdfplumber
  if (effectiveTools.pythonBin && (effectiveTools.fitz || effectiveTools.pdfplumber)) {
    const pyBackend = effectiveTools.fitz ? 'fitz' : 'pdfplumber';
    const pyArgs =
      effectiveTools.pythonBin === 'py'
        ? ['-3', '-c', PY_INSPECT_PDF_SCRIPT, realFilePath, pyBackend]
        : ['-c', PY_INSPECT_PDF_SCRIPT, realFilePath, pyBackend];
    try {
      const r = spawnSync(effectiveTools.pythonBin, pyArgs, {
        encoding: 'utf8',
        timeout: 20000,
        maxBuffer: 32 * 1024 * 1024,
        windowsHide: true,
        shell: false,
      });
      if (r.status === 0 && String(r.stdout || '').trim().startsWith('{')) {
        const parsed = JSON.parse(String(r.stdout).trim());
        if (isPlainObject(parsed) && Number.isInteger(parsed.pageCount) && parsed.pageCount >= 1) {
          return {
            pageCount: parsed.pageCount,
            encrypted: Boolean(parsed.encrypted),
            pageTexts: Array.isArray(parsed.pageTexts) ? parsed.pageTexts.map((x) => String(x || '')) : [],
            flateLimitExceeded: false,
            source: parsed.source || pyBackend,
          };
        }
      }
    } catch {
      /* fallback to Tier 2 */
    }
  }

  // Tier 2: Poppler pdfinfo + pdftotext
  if (effectiveTools.pdfinfo) {
    try {
      const rInfo = spawnSync('pdfinfo', [realFilePath], { encoding: 'utf8', timeout: 8000, windowsHide: true, shell: false });
      const outInfo = String(rInfo.stdout || '');
      const pm = /^Pages:\s*(\d+)/m.exec(outInfo);
      if (rInfo.status === 0 && pm && Number(pm[1]) >= 1) {
        const pageCount = Number(pm[1]);
        const encrypted = /^Encrypted:\s*yes\b/im.test(outInfo);
        let pageTexts = new Array(pageCount).fill('');
        if (!encrypted && effectiveTools.pdftotext) {
          const rTxt = spawnSync('pdftotext', [realFilePath, '-'], {
            encoding: 'utf8',
            timeout: 15000,
            maxBuffer: 32 * 1024 * 1024,
            windowsHide: true,
            shell: false,
          });
          if (rTxt.status === 0 && typeof rTxt.stdout === 'string') {
            const splitPages = rTxt.stdout.split('\f');
            pageTexts = Array.from({ length: pageCount }, (_, idx) => String(splitPages[idx] || '').trim());
          }
        }
        return { pageCount, encrypted, pageTexts, flateLimitExceeded: false, source: 'pdfinfo' };
      }
    } catch {
      /* fallback to Tier 3 */
    }
  }

  // Tier 3: Pure Node.js Buffer fallback (zero external dependencies)
  return inspectPdfPureNodeBuffer(realFilePath);
}

const GARBLED_TEXT_PROBE_RE = /\uFFFD|\(cid:\d+\)|[\uE000-\uF8FF]/g;

function classifyPdfPagesAndAppendix(pageCount, pageTexts, mode = 'full-paper') {
  const emptyTextPages = [];
  const garbledTextPages = [];
  let nonEmptyCount = 0;

  for (let p = 1; p <= pageCount; p++) {
    const txt = String(pageTexts[p - 1] || '');
    const compact = txt.replace(/\s+/g, '');
    if (compact.length < 15) {
      emptyTextPages.push(p);
      continue;
    }
    nonEmptyCount++;
    const garbledHits = txt.match(GARBLED_TEXT_PROBE_RE);
    if (garbledHits && (garbledHits.length >= 2 || garbledHits.length / Math.max(1, compact.length) > 0.02)) {
      garbledTextPages.push(p);
    }
  }

  const visualOcrPages = [...new Set([...emptyTextPages, ...garbledTextPages])].sort((a, b) => a - b);
  const hasReliableTextLayer = pageCount > 0 && nonEmptyCount >= Math.ceil(pageCount * 0.6);

  // Detect appendix start page (after References/Bibliography or explicit Appendix/Supplementary heading)
  let referencesPage = null;
  let appendixStartPage = null;
  if (hasReliableTextLayer) {
    for (let p = 1; p <= pageCount; p++) {
      const txt = String(pageTexts[p - 1] || '');
      if (referencesPage === null && /^(?:\s*(?:\d+\.?\s*)?(?:References|Bibliography|参考文献)\s*)$/im.test(txt)) {
        referencesPage = p;
      }
      if (
        p >= Math.max(2, Math.floor(pageCount * 0.4)) &&
        /^\s*(?:#{1,3}\s*)?(?:Appendix|Appendices|Supplementary(?:\s+Material)?|附录)(?:\s+[A-Z0-9]+|\b)/im.test(txt)
      ) {
        appendixStartPage = p;
        break;
      }
    }
    if (appendixStartPage === null && referencesPage !== null && referencesPage < pageCount) {
      // Check if pages after references start a post-references appendix
      for (let p = referencesPage + 1; p <= pageCount; p++) {
        const txt = String(pageTexts[p - 1] || '');
        if (/^\s*(?:[A-Z](?:\.\d+)?\s+[A-Z]|Appendix|Supplementary)/m.test(txt)) {
          appendixStartPage = p;
          break;
        }
      }
    }
  }

  const allPages = Array.from({ length: pageCount }, (_, i) => i + 1);
  if (mode === 'pdf-markdown' || pageCount <= 20 || !hasReliableTextLayer || appendixStartPage === null) {
    return {
      hasReliableTextLayer,
      emptyTextPages,
      garbledTextPages,
      visualOcrPages,
      appendixStartPage,
      targetVerifyPages: allPages,
      staticOnlyAppendixPages: [],
    };
  }

  // Mode A ('full-paper') with pageCount > 20 and appendixStartPage !== null:
  // 1..appendixStartPage-1 are 100% verified; appendix pages with math/tables/algorithms/proofs/garbled are 100% verified
  const targetVerifyPages = [];
  const staticOnlyAppendixPages = [];
  const visualSet = new Set(visualOcrPages);

  for (let p = 1; p <= pageCount; p++) {
    if (p < appendixStartPage) {
      targetVerifyPages.push(p);
      continue;
    }
    const txt = String(pageTexts[p - 1] || '');
    const hasMath =
      /[=∑∏∫√±≤≥≈≠∞∂∇∈∉⊂⊆∪∩×÷]|\\[A-Za-z]{2,}|\$[^$\n]+\$|\bEq(?:uation)?\.?\s*\(?\d+/i.test(txt);
    const hasTableOrCols =
      /\b(?:Table|Tab\.)\s*[A-Z]?\d+/i.test(txt) ||
      /(?:^[ \t]*\S+(?:[ \t]+\d+\.\d+){2,}.*$)/m.test(txt) ||
      /\|[^|\n]*\|[^|\n]*\|/.test(txt);
    const hasAlgoOrProof =
      /\b(?:Algorithm|Alg\.|Theorem|Lemma|Proposition|Corollary|Assumption|Proof)\b/i.test(txt);

    if (visualSet.has(p) || hasMath || hasTableOrCols || hasAlgoOrProof) {
      targetVerifyPages.push(p);
    } else {
      staticOnlyAppendixPages.push(p);
    }
  }

  return {
    hasReliableTextLayer,
    emptyTextPages,
    garbledTextPages,
    visualOcrPages,
    appendixStartPage,
    targetVerifyPages,
    staticOnlyAppendixPages,
  };
}

export function pdfProbe({
  cwd = process.cwd(),
  input,
  allowExternalInput = false,
  mode = 'full-paper',
  outPlanPath = 'work/01-exemplars/pdf-plan.json',
  cacheDir = 'work/01-exemplars/cache',
  maxExtractPages = 25,
  maxVerifyPages = 10,
  preextract = false,
  probeTools = true,
  toolsOverride = null,
} = {}) {
  if (!cwd || typeof cwd !== 'string') throw usageError('pdf-probe: --cwd is required');
  const root = path.resolve(cwd);
  if (hasWindowsAdsStream(cwd, root)) throw usageError('pdf-probe: NTFS alternate data stream paths are rejected');
  if (!fs.existsSync(root)) throw usageError(`pdf-probe: --cwd not found "${cwd}"`);

  const normMode = String(mode || 'full-paper').trim().toLowerCase();
  if (normMode !== 'full-paper' && normMode !== 'pdf-markdown') {
    throw usageError(`pdf-probe: --mode must be "full-paper" or "pdf-markdown" (got "${mode}")`);
  }

  const maxExt = Number(maxExtractPages);
  if (!Number.isInteger(maxExt) || maxExt < 1 || maxExt > 50) {
    throw usageError(`pdf-probe: --max-extract-pages must be an integer between 1 and 50 (got "${maxExtractPages}")`);
  }
  const maxVer = Number(maxVerifyPages);
  if (!Number.isInteger(maxVer) || maxVer < 1 || maxVer > 10) {
    throw usageError(
      `pdf-probe: --max-verify-pages must be an integer between 1 and 10 to enforce the <=10-page per checker shard iron rule (got "${maxVerifyPages}")`
    );
  }

  const pdfInputs = enumerateSafePdfInputs(input, root, { allowExternalInput });
  const effectiveTools = resolveEffectivePdfTools({ probeTools, toolsOverride });

  let outPlanAbs = null;
  if (outPlanPath !== null && outPlanPath !== false && outPlanPath !== '') {
    outPlanAbs = resolveInsideWorkspace(outPlanPath, root, '--out-plan');
    assertSafeOutputTarget(outPlanAbs, path.dirname(outPlanAbs), root, '--out-plan');
  }

  let cacheDirAbs = null;
  if (preextract) {
    cacheDirAbs = resolveInsideWorkspace(cacheDir || 'work/01-exemplars/cache', root, '--cache-dir');
    assertSafeOutputTarget(cacheDirAbs, cacheDirAbs, root, '--cache-dir');
  }

  const slug = pluginSlug();
  const warnings = [];
  const papers = [];
  const checkerTasks = [];
  const usedSlugs = new Set();

  for (let idx = 0; idx < pdfInputs.length; idx++) {
    const item = pdfInputs[idx];
    const exemplarId = `paper-${String(idx + 1).padStart(2, '0')}`;
    const rawStem = path.basename(item.abs, path.extname(item.abs));
    const baseSlug = sanitizeSafeSlug(rawStem, exemplarId);
    let pdfSlug = baseSlug;
    let dupIdx = 2;
    while (usedSlugs.has(pdfSlug)) pdfSlug = `${baseSlug}-${dupIdx++}`;
    usedSlugs.add(pdfSlug);

    const inspected = inspectPdfThreeTier(item.realPath, effectiveTools);
    if (inspected.flateLimitExceeded) {
      warnings.push(`${exemplarId} (${pdfSlug}): one or more FlateDecode streams exceeded safety cap (4MB/32MB); truncated text probe`);
    }
    if (inspected.encrypted) {
      warnings.push(`${exemplarId} (${pdfSlug}): PDF is encrypted; mark UNREADABLE if password-protected`);
    }

    const pageCount = Math.max(1, inspected.pageCount);
    const pdfRelOrAbs = isInside(root, item.abs) ? relPosix(root, item.abs) : item.abs.replace(/\\/g, '/');
    const parsedMdPath = `work/01-exemplars/parsed/${exemplarId}.md`;
    const layoutPath = `work/01-exemplars/parsed/${exemplarId}.layout.json`;
    const auditPaperSummaryPath = `work/01-exemplars/audit/${exemplarId}-check.md`;

    const extractChunks = computeBalancedRanges(pageCount, maxExt);
    const cls = classifyPdfPagesAndAppendix(pageCount, inspected.pageTexts, normMode);
    const visualOcrSubShards = cls.visualOcrPages.length > 10 ? computeBalancedRanges(cls.visualOcrPages, 10) : [];
    const rawVerifyShards = computeBalancedRanges(cls.targetVerifyPages, maxVer);

    const verifyShards = rawVerifyShards.map((sh) => {
      const pStartPad = padPageNum(sh.pageStart, pageCount);
      const pEndPad = padPageNum(sh.pageEnd, pageCount);
      const auditShardReportPath = `work/01-exemplars/audit/shards/${exemplarId}-p${pStartPad}-${pEndPad}-check.md`;
      const checkerIndex = checkerTasks.length + 1;
      const checkerRole = `pdf-checker-${checkerIndex}`;
      const shardEntry = {
        ...sh,
        paperShardIndex: sh.index,
        paperTotalShards: rawVerifyShards.length,
        checkerIndex,
        checkerRole,
        exemplarId,
        pdfSlug,
        auditShardReportPath,
      };
      checkerTasks.push({
        checkerIndex,
        checkerRole,
        exemplarId,
        pdfSlug,
        pdfPath: pdfRelOrAbs,
        parsedMdPath,
        layoutPath,
        paperShardIndex: sh.index,
        paperTotalShards: rawVerifyShards.length,
        pages: sh.pages,
        pageStart: sh.pageStart,
        pageEnd: sh.pageEnd,
        pageCount: sh.pages.length,
        pageSpec: sh.pageSpec,
        auditShardReportPath,
        auditPaperSummaryPath,
        taskBrief: `[swarm:${slug}] @${checkerRole} Visually audit ${exemplarId} (${pdfSlug}) pages ${sh.pageSpec} (${sh.pages.length} pages <= 10 at 300 DPI) against ${parsedMdPath} and write ${auditShardReportPath}`,
      });
      return shardEntry;
    });

    let preextractedPagesDir = null;
    if (preextract && cacheDirAbs) {
      const pagesOutDir = path.join(cacheDirAbs, exemplarId, 'pages');
      assertSafeOutputTarget(pagesOutDir, cacheDirAbs, root, '--cache-dir');
      fs.mkdirSync(pagesOutDir, { recursive: true });
      for (let p = 1; p <= pageCount; p++) {
        const txtOut = path.join(pagesOutDir, `page_${padPageNum(p, pageCount)}.txt`);
        assertSafeOutputTarget(txtOut, cacheDirAbs, root, '--cache-dir');
        atomicWriteFile(txtOut, String(inspected.pageTexts[p - 1] || '') + '\n');
      }
      preextractedPagesDir = relPosix(root, pagesOutDir);
    }

    papers.push({
      exemplarId,
      pdfSlug,
      pdfPath: pdfRelOrAbs,
      sourcePdf: pdfRelOrAbs,
      pageCount,
      encrypted: inspected.encrypted,
      pageCountSource: inspected.source,
      hasReliableTextLayer: cls.hasReliableTextLayer,
      emptyTextPages: cls.emptyTextPages,
      garbledTextPages: cls.garbledTextPages,
      visualOcrPages: cls.visualOcrPages,
      requiresVisualSubShards: visualOcrSubShards.length > 0,
      chunkCount: extractChunks.length,
      extractChunks,
      visualOcrSubShards,
      appendixStartPage: cls.appendixStartPage,
      targetVerifyPages: cls.targetVerifyPages,
      staticOnlyAppendixPages: cls.staticOnlyAppendixPages,
      verifyShardCount: verifyShards.length,
      verifyShards,
      parsedMdPath,
      layoutPath,
      auditPaperSummaryPath,
      preextractedPagesDir,
    });
  }

  const availableTools = {
    pdfinfo: Boolean(effectiveTools.pdfinfo),
    pdftotext: Boolean(effectiveTools.pdftotext),
    pdftoppm: Boolean(effectiveTools.pdftoppm),
    magick: Boolean(effectiveTools.magick),
    mineru: Boolean(effectiveTools.mineru),
    marker_single: Boolean(effectiveTools.marker_single),
    docling: Boolean(effectiveTools.docling),
    pythonBin: effectiveTools.pythonBin || null,
    pythonModules: { ...effectiveTools.pythonModules },
  };

  const planObj = {
    ok: true,
    schema_version: '1.3.0',
    mode: normMode,
    cwd: root,
    planPath: outPlanAbs ? relPosix(root, outPlanAbs) : null,
    maxExtractPages: maxExt,
    maxVerifyPages: maxVer,
    availableTools,
    paperCount: papers.length,
    totalCheckerShards: checkerTasks.length,
    papers,
    exemplars: papers,
    checkerTasks,
    generated_at: nowIso(),
    errors: [],
    warnings,
  };

  if (outPlanAbs) {
    assertSafeOutputTarget(outPlanAbs, path.dirname(outPlanAbs), root, '--out-plan');
    atomicWriteJson(outPlanAbs, planObj);
  }
  return planObj;
}

// ---------------------------------------------------------------------------------------------
// Subcommand 11: pdf-render-pages (Brain Scratch allowlist + 300 DPI 4-tier rasterizer + seam context)
// ---------------------------------------------------------------------------------------------

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const PNG_IHDR = Buffer.from('IHDR', 'ascii');

export function readPngDimensions(filePath) {
  if (!filePath || typeof filePath !== 'string') return { valid: false, width: 0, height: 0 };
  let fd;
  try {
    const lst = fs.lstatSync(filePath);
    if (lst.isSymbolicLink() || !lst.isFile()) return { valid: false, width: 0, height: 0 };
    fd = fs.openSync(filePath, 'r');
    const hdr = Buffer.allocUnsafe(24);
    const bytes = fs.readSync(fd, hdr, 0, 24, 0);
    if (bytes < 24) return { valid: false, width: 0, height: 0 };
    if (!hdr.subarray(0, 8).equals(PNG_MAGIC)) return { valid: false, width: 0, height: 0 };
    if (!hdr.subarray(12, 16).equals(PNG_IHDR)) return { valid: false, width: 0, height: 0 };
    const width = hdr.readUInt32BE(16);
    const height = hdr.readUInt32BE(20);
    if (width <= 0 || height <= 0) return { valid: false, width: 0, height: 0 };
    return { valid: true, width, height };
  } catch {
    return { valid: false, width: 0, height: 0 };
  } finally {
    if (fd !== undefined) {
      try {
        fs.closeSync(fd);
      } catch {
        /* ignore */
      }
    }
  }
}

/**
 * Enforces the render output allowlist with zero literal personal home paths:
 *   Zone 1  (inside `--cwd`): `work/.scratch/**` or `work/01-exemplars/cache/**` only;
 *   Zone 2a (Antigravity Brain): `<homeDir>/.gemini/antigravity/brain/<conv-id>/scratch/**` (blocks `.system_generated`);
 *   Zone 2b (Host-neutral state root): `<neutralStateRoot>/scratch/**` (`SWARM_STATE_ROOT/scratch/**` or
 *           `~/.accept-paper-swarm/state/<slug>/scratch/**`).
 * Walks every path component via `fs.lstatSync` to reject symlinks and Windows NTFS junctions.
 */
export function resolveSafeRenderDir(outDir, cwd = process.cwd()) {
  if (outDir === undefined || outDir === null || typeof outDir !== 'string' || !outDir.trim()) {
    throw usageError('--out-dir: render output directory is required');
  }
  const raw = outDir.trim();
  if (raw.includes('\0')) throw usageError('--out-dir: NUL byte in path');
  const reserved = hasWindowsReservedSegment(raw);
  if (reserved) throw usageError(`--out-dir: Windows reserved device name "${reserved}" is rejected`);

  const root = path.resolve(cwd || process.cwd());
  if (hasWindowsAdsStream(cwd, root)) throw usageError('--cwd: NTFS alternate data stream paths are rejected');
  const absOut = path.resolve(root, raw);
  if (hasWindowsAdsStream(raw, absOut)) throw usageError(`--out-dir: NTFS alternate data stream paths are rejected ("${raw}")`);

  const normCase = (s) => (process.platform === 'win32' ? s.toLowerCase() : s);

  // Zone 1: Inside workspace `root` — narrowed to `work/.scratch/**` and `work/01-exemplars/cache/**`
  const relToRoot = path.relative(root, absOut);
  if (relToRoot === '' || (!relToRoot.startsWith('..') && !path.isAbsolute(relToRoot))) {
    const relNorm = relToRoot.replace(/\\/g, '/').replace(/\/+$/, '');
    const relCheck = normCase(relNorm);
    const inAllowedZone1 =
      relCheck === 'work/.scratch' ||
      relCheck.startsWith('work/.scratch/') ||
      relCheck === 'work/01-exemplars/cache' ||
      relCheck.startsWith('work/01-exemplars/cache/');
    if (!inAllowedZone1) {
      throw usageError(
        `--out-dir: workspace render output must target "work/.scratch/**" or "work/01-exemplars/cache/**" (rejected "${relNorm || '.'}")`
      );
    }
    assertSafeOutputTarget(absOut, absOut, root, '--out-dir');
    return absOut;
  }

  // Zone 2a: Antigravity Brain `<conv-id>/scratch` or `<conv-id>/scratch/**`
  const brainRoot = path.resolve(homeDir(), '.gemini', 'antigravity', 'brain');
  const relBrain = path.relative(brainRoot, absOut).replace(/\\/g, '/');
  const insideBrainLexical =
    relBrain !== '' &&
    !relBrain.startsWith('..') &&
    !path.isAbsolute(relBrain) &&
    normCase(absOut).startsWith(normCase(brainRoot + path.sep));

  if (insideBrainLexical) {
    const segs = relBrain.split('/').filter(Boolean);
    if (segs.length < 2 || segs[1] !== 'scratch') {
      throw usageError(
        `--out-dir: Brain render output must target "<conv-id>/scratch" or "<conv-id>/scratch/**" (rejected "${relBrain}")`
      );
    }
    if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(segs[0])) {
      throw usageError(`--out-dir: invalid Brain conversation directory "${segs[0]}"`);
    }
    for (const seg of segs) {
      if (seg === '.' || seg === '..' || seg.toLowerCase() === '.system_generated' || WIN_RESERVED_DEVICE_SEG_RE.test(seg)) {
        throw usageError(`--out-dir: forbidden segment "${seg}" in scratch path`);
      }
    }
    try {
      const brainLst = fs.lstatSync(brainRoot);
      if (brainLst.isSymbolicLink()) {
        throw usageError('--out-dir: symbolic link or NTFS junction on Brain root rejected');
      }
    } catch (err) {
      if (err instanceof PaperToolsError) throw err;
    }
    let cur = brainRoot;
    for (const seg of segs) {
      cur = path.join(cur, seg);
      let lst = null;
      try {
        lst = fs.lstatSync(cur);
      } catch {
        lst = null;
      }
      if (lst && lst.isSymbolicLink()) {
        throw usageError(`--out-dir: symbolic link or NTFS junction in scratch path rejected ("${seg}")`);
      }
    }
    return absOut;
  }

  // Zone 2b: Host-neutral state root `<neutralStateRoot>/scratch` or `<neutralStateRoot>/scratch/**`
  const neutralRoot = path.resolve(neutralStateRoot());
  const relNeutral = path.relative(neutralRoot, absOut).replace(/\\/g, '/');
  const insideNeutralLexical =
    relNeutral !== '' &&
    !relNeutral.startsWith('..') &&
    !path.isAbsolute(relNeutral) &&
    normCase(absOut).startsWith(normCase(neutralRoot + path.sep));

  if (insideNeutralLexical) {
    const segs = relNeutral.split('/').filter(Boolean);
    if (segs.length < 1 || segs[0] !== 'scratch') {
      throw usageError(
        `--out-dir: state-root render output must target "<state-root>/scratch" or "<state-root>/scratch/**" (rejected "${relNeutral}")`
      );
    }
    for (const seg of segs) {
      if (seg === '.' || seg === '..' || seg.toLowerCase() === '.system_generated' || WIN_RESERVED_DEVICE_SEG_RE.test(seg)) {
        throw usageError(`--out-dir: forbidden segment "${seg}" in scratch path`);
      }
    }
    // Check default state root components inside homeDir (when SWARM_STATE_ROOT is not overriding) + neutralRoot itself
    if (!process.env.SWARM_STATE_ROOT) {
      let homeCur = path.resolve(homeDir());
      for (const seg of ['.accept-paper-swarm', 'state', pluginSlug()]) {
        homeCur = path.join(homeCur, seg);
        let lst = null;
        try {
          lst = fs.lstatSync(homeCur);
        } catch {
          lst = null;
        }
        if (lst && lst.isSymbolicLink()) {
          throw usageError(`--out-dir: symbolic link or NTFS junction in state root rejected ("${seg}")`);
        }
      }
    }
    try {
      const neutralLst = fs.lstatSync(neutralRoot);
      if (neutralLst.isSymbolicLink()) {
        throw usageError('--out-dir: symbolic link or NTFS junction on state root rejected');
      }
    } catch (err) {
      if (err instanceof PaperToolsError) throw err;
    }
    let cur = neutralRoot;
    for (const seg of segs) {
      cur = path.join(cur, seg);
      let lst = null;
      try {
        lst = fs.lstatSync(cur);
      } catch {
        lst = null;
      }
      if (lst && lst.isSymbolicLink()) {
        throw usageError(`--out-dir: symbolic link or NTFS junction in scratch path rejected ("${seg}")`);
      }
    }
    return absOut;
  }

  throw usageError(
    `--out-dir: "${raw}" is outside allowed render zones (work/.scratch/**, work/01-exemplars/cache/**, <state-root>/scratch/**, or <appData>/brain/<conv-id>/scratch/**)`
  );
}

function assertSafeFileInRenderDir(fileAbs, safeOutDir) {
  let lst = null;
  try {
    lst = fs.lstatSync(fileAbs);
  } catch {
    lst = null;
  }
  if (lst && lst.isSymbolicLink()) {
    throw usageError(`--out-dir: symbolic link target file rejected ("${path.basename(fileAbs)}")`);
  }
  const rel = path.relative(safeOutDir, fileAbs);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) {
    throw usageError('--out-dir: rendered file path escapes safe output directory');
  }
}

function cleanupRenderTempFiles(safeOutDir) {
  try {
    for (const name of fs.readdirSync(safeOutDir)) {
      if (
        /^\..*\.tmp\.png$/i.test(name) ||
        /\.tmp\.\d+(?:\.png)?$/i.test(name) ||
        /^\.pdftoppm_\d+_/i.test(name)
      ) {
        try {
          fs.unlinkSync(path.join(safeOutDir, name));
        } catch {
          /* ignore */
        }
      }
    }
  } catch {
    /* ignore */
  }
}

const PY_RENDER_FITZ_SCRIPT = [
  'import fitz, json, os, sys',
  'pdf_path, out_dir, dpi_s, pages_csv, pad_w = sys.argv[1], sys.argv[2], int(sys.argv[3]), sys.argv[4], int(sys.argv[5])',
  'doc = fitz.open(pdf_path)',
  'scale = dpi_s / 72.0',
  'mat = fitz.Matrix(scale, scale)',
  'done = []',
  'for tok in pages_csv.split(","):',
  '    if not tok: continue',
  '    p = int(tok)',
  '    out_name = f"page_{str(p).zfill(pad_w)}.png"',
  '    tmp_path = os.path.join(out_dir, f".{out_name}.{os.getpid()}.tmp.png")',
  '    final_path = os.path.join(out_dir, out_name)',
  '    try:',
  '        pix = doc[p - 1].get_pixmap(matrix=mat, alpha=False)',
  '        pix.save(tmp_path, output="png")',
  '        os.replace(tmp_path, final_path)',
  '        done.append(p)',
  '    finally:',
  '        if os.path.exists(tmp_path):',
  '            try: os.remove(tmp_path)',
  '            except OSError: pass',
  'print(json.dumps({"rendered": done}))',
].join('\n');

const PY_RENDER_PDFIUM_OR_PDF2IMAGE_SCRIPT = [
  'import json, os, sys',
  'pdf_path, out_dir, dpi_s, pages_csv, pad_w, backend = sys.argv[1], sys.argv[2], int(sys.argv[3]), sys.argv[4], int(sys.argv[5]), sys.argv[6]',
  'pages = [int(t) for t in pages_csv.split(",") if t]',
  'done = []',
  'if backend == "pypdfium2":',
  '    import pypdfium2 as pdfium',
  '    doc = pdfium.PdfDocument(pdf_path)',
  '    scale = dpi_s / 72.0',
  '    for p in pages:',
  '        out_name = f"page_{str(p).zfill(pad_w)}.png"',
  '        tmp_path = os.path.join(out_dir, f".{out_name}.{os.getpid()}.tmp.png")',
  '        final_path = os.path.join(out_dir, out_name)',
  '        try:',
  '            bmp = doc[p - 1].render(scale=scale)',
  '            pil_img = bmp.to_pil()',
  '            pil_img.save(tmp_path, format="PNG")',
  '            os.replace(tmp_path, final_path)',
  '            done.append(p)',
  '        finally:',
  '            if os.path.exists(tmp_path):',
  '                try: os.remove(tmp_path)',
  '                except OSError: pass',
  'else:',
  '    from pdf2image import convert_from_path',
  '    for p in pages:',
  '        out_name = f"page_{str(p).zfill(pad_w)}.png"',
  '        tmp_path = os.path.join(out_dir, f".{out_name}.{os.getpid()}.tmp.png")',
  '        final_path = os.path.join(out_dir, out_name)',
  '        try:',
  '            imgs = convert_from_path(pdf_path, dpi=dpi_s, first_page=p, last_page=p)',
  '            if imgs:',
  '                imgs[0].save(tmp_path, format="PNG")',
  '                os.replace(tmp_path, final_path)',
  '                done.append(p)',
  '        finally:',
  '            if os.path.exists(tmp_path):',
  '                try: os.remove(tmp_path)',
  '                except OSError: pass',
  'print(json.dumps({"rendered": done}))',
].join('\n');

function parseMarkdownPageSpans(mdText) {
  const lines = String(mdText || '').replace(/\r\n?/g, '\n').split('\n');
  const fenceRanges = collectMarkdownFenceRanges(lines.join('\n'));
  const lineStarts = [0];
  const joined = lines.join('\n');
  for (let i = 0; i < joined.length; i++) {
    if (joined.charCodeAt(i) === 10) lineStarts.push(i + 1);
  }
  let fPtr = 0;
  const inFence = (lineIdx) => {
    const pos = lineStarts[lineIdx] || 0;
    while (fPtr < fenceRanges.length && fenceRanges[fPtr][1] < pos) fPtr++;
    return fPtr < fenceRanges.length && pos >= fenceRanges[fPtr][0] && pos <= fenceRanges[fPtr][1];
  };

  const anchors = [];
  for (let i = 0; i < lines.length; i++) {
    if (inFence(i)) continue;
    const m = /^\s*<!--\s*page:\s*(\d+)\s*-->\s*$/i.exec(lines[i]);
    if (m) anchors.push({ page: Number(m[1]), line: i + 1 });
  }

  const spanMap = new Map();
  let maxPage = 0;
  for (let k = 0; k < anchors.length; k++) {
    const cur = anchors[k];
    const endLine = k + 1 < anchors.length ? anchors[k + 1].line - 1 : lines.length;
    if (!spanMap.has(cur.page)) {
      spanMap.set(cur.page, { page: cur.page, startLine: cur.line, endLine: Math.max(cur.line, endLine) });
    }
    if (cur.page > maxPage) maxPage = cur.page;
  }
  return { lines, anchors, spanMap, maxPage };
}

function collectNeighborBoundaryLines(lines, fromLine1Based, step, maxCount) {
  if (maxCount <= 0) return null;
  const collected = [];
  for (let ln = fromLine1Based; ln >= 1 && ln <= lines.length && collected.length < maxCount; ln += step) {
    const txt = lines[ln - 1];
    const trimmed = txt.trim();
    if (!trimmed) continue;
    if (/^<!--\s*page:\s*\d+\s*-->$/i.test(trimmed)) continue;
    collected.push({ line: ln, text: txt });
  }
  if (collected.length === 0) return null;
  if (step < 0) collected.reverse();
  return {
    lines: collected,
    text: collected.map((x) => x.text).join('\n'),
  };
}

export function pdfRenderPages({
  cwd = process.cwd(),
  pdfPath,
  outDir,
  allowExternalInput = false,
  dpi = 300,
  pages = 'all',
  maxBatchSize = 10,
  mdPath,
  boundaryContextLines = 5,
  noRender = false,
  force = false,
  probeTools = true,
  toolsOverride = null,
  renderImpl = null,
} = {}) {
  if (!cwd || typeof cwd !== 'string') throw usageError('pdf-render-pages: --cwd is required');
  const root = path.resolve(cwd);
  if (hasWindowsAdsStream(cwd, root)) throw usageError('pdf-render-pages: NTFS alternate data stream paths are rejected');

  const dpiNum = Number(dpi);
  if (!Number.isFinite(dpiNum) || dpiNum < 36 || dpiNum > 1200) {
    throw usageError(`pdf-render-pages: --dpi must be between 36 and 1200 (got "${dpi}")`);
  }
  const batchCap = Number(maxBatchSize);
  if (!Number.isInteger(batchCap) || batchCap < 1 || batchCap > 10) {
    throw usageError(`pdf-render-pages: --max-batch-size must be an integer between 1 and 10 (got "${maxBatchSize}")`);
  }
  const ctxCount = Math.max(0, Math.floor(Number(boundaryContextLines ?? 5)));

  const safePdf = resolveSafePdfInput(pdfPath, root, '--pdf', { allowExternalInput });
  const safeOutDir = resolveSafeRenderDir(outDir, root);
  const effectiveTools = resolveEffectivePdfTools({ probeTools, toolsOverride });

  let mdSpanInfo = null;
  if (mdPath) {
    const mdAbs = resolveInsideWorkspace(mdPath, root, '--md', { mustExist: true });
    const mdInfo = inspectSafeSourcePath(mdAbs, root, '--md');
    mdSpanInfo = parseMarkdownPageSpans(readText(mdInfo.realPath));
  }

  const inspected = inspectPdfThreeTier(safePdf.realPath, effectiveTools);
  const totalPdfPages = Math.max(1, inspected.pageCount);
  const targetPages = parsePageSpec(pages, totalPdfPages, '--pages');
  const padWidth = totalPdfPages >= 1000 ? 4 : 3;
  const pageFileName = (p) => `page_${String(p).padStart(padWidth, '0')}.png`;

  fs.mkdirSync(safeOutDir, { recursive: true });

  const errors = [];
  const warnings = [];
  const renderWarnings = [];
  const pageRecordsByNum = new Map();
  const pagesToRender = [];
  let cachedCount = 0;
  let renderedCount = 0;

  for (const p of targetPages) {
    const fName = pageFileName(p);
    const fAbs = path.join(safeOutDir, fName);
    assertSafeFileInRenderDir(fAbs, safeOutDir);
    if (!force && fs.existsSync(fAbs)) {
      const dims = readPngDimensions(fAbs);
      if (dims.valid) {
        cachedCount++;
        pageRecordsByNum.set(p, {
          page: p,
          fileName: fName,
          path: fAbs,
          width: dims.width,
          height: dims.height,
          cached: true,
        });
        continue;
      }
    }
    pagesToRender.push(p);
  }

  let rendererAvailable = false;
  let rendererUsed = null;

  const verifyWrittenPngs = (candidatePages, usedName) => {
    let okHere = 0;
    for (const p of candidatePages) {
      const fName = pageFileName(p);
      const fAbs = path.join(safeOutDir, fName);
      assertSafeFileInRenderDir(fAbs, safeOutDir);
      const dims = readPngDimensions(fAbs);
      if (dims.valid) {
        okHere++;
        renderedCount++;
        pageRecordsByNum.set(p, {
          page: p,
          fileName: fName,
          path: fAbs,
          width: dims.width,
          height: dims.height,
          cached: false,
        });
      }
    }
    if (okHere > 0) {
      rendererAvailable = true;
      rendererUsed = usedName;
    }
    return okHere === candidatePages.length;
  };

  if (noRender) {
    rendererAvailable = Boolean(
      typeof renderImpl === 'function' ||
        (effectiveTools.pythonBin && (effectiveTools.fitz || effectiveTools.pypdfium2 || effectiveTools.pdf2image)) ||
        effectiveTools.pdftoppm ||
        effectiveTools.magick
    );
  } else if (pagesToRender.length === 0) {
    rendererAvailable = true;
    rendererUsed = 'cache';
  } else if (typeof renderImpl === 'function') {
    const customRes = renderImpl({
      pdfPath: safePdf.realPath,
      outDir: safeOutDir,
      pages: [...pagesToRender],
      dpi: dpiNum,
      padWidth,
      pageFileName,
    });
    if (isPlainObject(customRes) && isPlainObject(customRes.buffersByPage)) {
      for (const p of pagesToRender) {
        const buf = safeOwnGet(customRes.buffersByPage, String(p));
        if (Buffer.isBuffer(buf)) {
          const dest = path.join(safeOutDir, pageFileName(p));
          assertSafeFileInRenderDir(dest, safeOutDir);
          atomicWriteBuffer(dest, buf);
        }
      }
    }
    if (!verifyWrittenPngs(pagesToRender, 'custom-render-impl')) {
      errors.push('Custom renderImpl produced missing or invalid PNG IHDR output');
    }
  } else {
    const remaining = () => pagesToRender.filter((p) => !pageRecordsByNum.has(p));

    try {
      // Tier 1: PyMuPDF (fitz)
      if (remaining().length > 0 && effectiveTools.pythonBin && effectiveTools.fitz) {
        const todo = remaining();
        const pyArgs =
          effectiveTools.pythonBin === 'py'
            ? ['-3', '-c', PY_RENDER_FITZ_SCRIPT, safePdf.realPath, safeOutDir, String(dpiNum), todo.join(','), String(padWidth)]
            : ['-c', PY_RENDER_FITZ_SCRIPT, safePdf.realPath, safeOutDir, String(dpiNum), todo.join(','), String(padWidth)];
        try {
          const r = spawnSync(effectiveTools.pythonBin, pyArgs, { encoding: 'utf8', timeout: 60000, windowsHide: true, shell: false });
          if (r.status !== 0 || !verifyWrittenPngs(todo, 'pymupdf')) {
            renderWarnings.push(`pymupdf render fallback triggered: ${String(r.stderr || '').trim().slice(0, 160)}`);
          }
        } finally {
          cleanupRenderTempFiles(safeOutDir);
        }
      }

      // Tier 2: Poppler pdftoppm -png -r <dpi>
      if (remaining().length > 0 && effectiveTools.pdftoppm) {
        const todo = remaining();
        const prefix = path.join(safeOutDir, `.pdftoppm_${process.pid}_${Date.now()}`);
        try {
          for (const p of todo) {
            const r = spawnSync('pdftoppm', ['-png', '-r', String(dpiNum), '-f', String(p), '-l', String(p), safePdf.realPath, `${prefix}_${p}`], {
              encoding: 'utf8',
              timeout: 30000,
              windowsHide: true,
              shell: false,
            });
            if (r.status === 0) {
              const gen = fs
                .readdirSync(safeOutDir)
                .filter((n) => n.startsWith(`${path.basename(prefix)}_${p}-`) && n.endsWith('.png'))
                .sort();
              if (gen.length > 0) {
                const srcTmp = path.join(safeOutDir, gen[0]);
                const destPng = path.join(safeOutDir, pageFileName(p));
                assertSafeFileInRenderDir(destPng, safeOutDir);
                try {
                  fs.renameSync(srcTmp, destPng);
                } catch {
                  fs.copyFileSync(srcTmp, destPng);
                  fs.unlinkSync(srcTmp);
                }
              }
            }
          }
          verifyWrittenPngs(todo, 'pdftoppm');
        } finally {
          cleanupRenderTempFiles(safeOutDir);
        }
      }

      // Tier 3: pypdfium2 or pdf2image
      if (remaining().length > 0 && effectiveTools.pythonBin && (effectiveTools.pypdfium2 || effectiveTools.pdf2image)) {
        const todo = remaining();
        const backend = effectiveTools.pypdfium2 ? 'pypdfium2' : 'pdf2image';
        const pyArgs =
          effectiveTools.pythonBin === 'py'
            ? ['-3', '-c', PY_RENDER_PDFIUM_OR_PDF2IMAGE_SCRIPT, safePdf.realPath, safeOutDir, String(dpiNum), todo.join(','), String(padWidth), backend]
            : ['-c', PY_RENDER_PDFIUM_OR_PDF2IMAGE_SCRIPT, safePdf.realPath, safeOutDir, String(dpiNum), todo.join(','), String(padWidth), backend];
        try {
          const r = spawnSync(effectiveTools.pythonBin, pyArgs, { encoding: 'utf8', timeout: 60000, windowsHide: true, shell: false });
          if (r.status !== 0 || !verifyWrittenPngs(todo, backend)) {
            renderWarnings.push(`${backend} render fallback triggered: ${String(r.stderr || '').trim().slice(0, 160)}`);
          }
        } finally {
          cleanupRenderTempFiles(safeOutDir);
        }
      }

      // Tier 4: ImageMagick `magick`
      if (remaining().length > 0 && effectiveTools.magick) {
        const todo = remaining();
        try {
          for (const p of todo) {
            const fName = pageFileName(p);
            const destPng = path.join(safeOutDir, fName);
            const tmpPng = path.join(safeOutDir, `.${fName}.${process.pid}.tmp.png`);
            assertSafeFileInRenderDir(destPng, safeOutDir);
            try {
              const r = spawnSync('magick', ['-density', String(dpiNum), `${safePdf.realPath}[${p - 1}]`, `PNG:${tmpPng}`], {
                encoding: 'utf8',
                timeout: 30000,
                windowsHide: true,
                shell: false,
              });
              if (r.status === 0 && fs.existsSync(tmpPng)) {
                try {
                  fs.renameSync(tmpPng, destPng);
                } catch {
                  fs.copyFileSync(tmpPng, destPng);
                  fs.unlinkSync(tmpPng);
                }
              }
            } finally {
              try {
                if (fs.existsSync(tmpPng)) fs.unlinkSync(tmpPng);
              } catch {
                /* ignore */
              }
            }
          }
          verifyWrittenPngs(todo, 'magick');
        } finally {
          cleanupRenderTempFiles(safeOutDir);
        }
      }
    } finally {
      cleanupRenderTempFiles(safeOutDir);
    }

    if (remaining().length > 0 && !rendererAvailable) {
      const msg = 'No PDF rasterizer (pymupdf/pdftoppm/pypdfium2/pdf2image/magick) available on host; returning structured batch plan with rendererAvailable=false';
      renderWarnings.push(msg);
      warnings.push(msg);
    }
  }

  const rawBatches = computeBalancedRanges(targetPages, batchCap);
  const verifyBatches = rawBatches.map((b) => {
    let mdStartLine = null;
    let mdEndLine = null;
    let prevBoundaryContext = null;
    let nextBoundaryContext = null;

    if (mdSpanInfo) {
      for (const p of b.pages) {
        const sp = mdSpanInfo.spanMap.get(p);
        if (sp) {
          if (mdStartLine === null || sp.startLine < mdStartLine) mdStartLine = sp.startLine;
          if (mdEndLine === null || sp.endLine > mdEndLine) mdEndLine = sp.endLine;
        }
      }
      if (b.pageStart > 1 && mdStartLine !== null && mdStartLine > 1) {
        prevBoundaryContext = collectNeighborBoundaryLines(mdSpanInfo.lines, mdStartLine - 1, -1, ctxCount);
      }
      if (b.pageEnd < mdSpanInfo.maxPage && mdEndLine !== null && mdEndLine < mdSpanInfo.lines.length) {
        nextBoundaryContext = collectNeighborBoundaryLines(mdSpanInfo.lines, mdEndLine + 1, 1, ctxCount);
      }
    }

    const imageFiles = b.pages.map((p) => {
      const rec = pageRecordsByNum.get(p);
      const fName = pageFileName(p);
      return rec
        ? { page: p, fileName: fName, path: rec.path, width: rec.width, height: rec.height, cached: rec.cached, exists: true }
        : { page: p, fileName: fName, path: path.join(safeOutDir, fName), width: 0, height: 0, cached: false, exists: false };
    });

    return {
      batchIndex: b.index,
      totalBatches: rawBatches.length,
      pages: b.pages,
      pageStart: b.pageStart,
      pageEnd: b.pageEnd,
      pageCount: b.pages.length,
      pageSpec: b.pageSpec,
      imageFiles,
      mdStartLine,
      mdEndLine,
      prevBoundaryContext,
      nextBoundaryContext,
    };
  });

  return {
    ok: errors.length === 0,
    pdfPath: isInside(root, safePdf.abs) ? relPosix(root, safePdf.abs) : safePdf.abs.replace(/\\/g, '/'),
    outDir: isInside(root, safeOutDir) ? relPosix(root, safeOutDir) : safeOutDir.replace(/\\/g, '/'),
    outDirAbs: safeOutDir,
    dpi: dpiNum,
    totalPdfPages,
    targetPages,
    rendererAvailable,
    rendererUsed,
    renderedCount,
    cachedCount,
    renderedPages: [...pageRecordsByNum.values()].sort((a, b) => a.page - b.page),
    renderWarnings,
    verifyBatches,
    errors,
    warnings,
  };
}

// =============================================================================================
// Subcommand 12: pdf-md-lint (L1-L10 static gates + chapter splitter + <=10p shard coverage merge)
// =============================================================================================

function collectHtmlCommentRangesLinear(src) {
  const text = String(src || '');
  const ranges = [];
  let cursor = 0;
  while (cursor < text.length) {
    const open = text.indexOf('<!--', cursor);
    if (open < 0) break;
    const close = text.indexOf('-->', open + 4);
    if (close < 0) {
      ranges.push([open, text.length]);
      break;
    }
    ranges.push([open, close + 3]);
    cursor = close + 3;
  }
  return ranges;
}

function collectInlineCodeSpanRangesLinear(src) {
  const text = String(src || '');
  const ranges = [];
  let i = text.indexOf('`');
  while (i >= 0 && i < text.length) {
    let tickLen = 1;
    while (i + tickLen < text.length && text.charCodeAt(i + tickLen) === 96) tickLen++;
    const nl = text.indexOf('\n', i + tickLen);
    const limit = nl >= 0 ? nl : text.length;
    const delim = tickLen === 1 ? '`' : '`'.repeat(tickLen);
    const close = text.indexOf(delim, i + tickLen);
    if (close >= 0 && close < limit) {
      ranges.push([i, close + tickLen]);
      i = text.indexOf('`', close + tickLen);
    } else {
      i = text.indexOf('`', i + tickLen);
    }
  }
  return ranges;
}

function isEscapedAt(str, idx) {
  let bs = 0;
  for (let k = idx - 1; k >= 0 && str[k] === '\\'; k--) bs++;
  return bs % 2 === 1;
}

function splitMarkdownPipeRowCells(line) {
  const trimmed = String(line || '').trim();
  if (!trimmed.includes('|')) return null;
  let inCode = false;
  let inMath = false;
  const cells = [];
  let start = 0;
  let unescapedPipes = 0;

  for (let i = 0; i < trimmed.length; i++) {
    const c = trimmed[i];
    if (c === '\\') {
      i++;
      continue;
    }
    if (c === '`' && !inMath) {
      inCode = !inCode;
      continue;
    }
    if (c === '$' && !inCode) {
      if (trimmed[i + 1] === '$') i++;
      else inMath = !inMath;
      continue;
    }
    if (c === '|' && !inCode && !inMath) {
      unescapedPipes++;
      cells.push(trimmed.slice(start, i).trim());
      start = i + 1;
    }
  }
  if (unescapedPipes === 0) return null;
  cells.push(trimmed.slice(start).trim());
  if (trimmed.startsWith('|')) cells.shift();
  if (trimmed.endsWith('|') && !isEscapedAt(trimmed, trimmed.length - 1)) cells.pop();
  return cells;
}

function isPipeDelimiterCells(cells) {
  if (!Array.isArray(cells) || cells.length === 0) return false;
  return cells.every((c) => /^:?-{2,}:?$/.test(c.trim()));
}

function normalizeHeadingLookup(s) {
  return String(s || '')
    .replace(/^#{1,6}\s+/, '')
    .replace(/\*+|`+/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fff]+/g, ' ')
    .trim();
}

function inspectMathSegmentBalance(segText, segOffset, pushViolation) {
  let braceDepth = 0;
  let firstUnclosedBraceOffset = -1;
  for (let i = 0; i < segText.length; i++) {
    const ch = segText[i];
    if (ch === '\\') {
      i++; // skips \{ and \} as well as \left\{ / \right\}
      continue;
    }
    if (ch === '{') {
      if (braceDepth === 0) firstUnclosedBraceOffset = i;
      braceDepth++;
    } else if (ch === '}') {
      braceDepth--;
      if (braceDepth < 0) {
        pushViolation('L3_unbalanced_math_braces', 'error', segOffset + i, '}', 'Unmatched closing "}" inside math expression');
        braceDepth = 0;
      }
    }
  }
  if (braceDepth > 0) {
    pushViolation(
      'L3_unbalanced_math_braces',
      'error',
      segOffset + Math.max(0, firstUnclosedBraceOffset),
      '{',
      `Unclosed "{" (${braceDepth} unclosed) inside math expression`
    );
  }

  let leftCount = 0;
  let rightCount = 0;
  let firstLeftOffset = 0;
  for (const lm of segText.matchAll(/\\(left|right)(?![A-Za-z])/g)) {
    if (isEscapedAt(segText, lm.index)) continue;
    if (lm[1] === 'left') {
      if (leftCount === 0) firstLeftOffset = lm.index;
      leftCount++;
    } else {
      rightCount++;
    }
  }
  if (leftCount !== rightCount) {
    pushViolation(
      'L3_unbalanced_left_right',
      'error',
      segOffset + firstLeftOffset,
      `\\left(${leftCount}) vs \\right(${rightCount})`,
      `Unbalanced \\left (${leftCount}) and \\right (${rightCount}) delimiters in math expression`
    );
  }
}

const LAZY_TABLE_PLACEHOLDER_PATTERNS = [
  /\[[ \t]*(?:Table|Tab\.?|Figure|Fig\.?|Algorithm|Alg\.?|表|图|算法)[ \t]*[A-Za-z0-9.-]*[^\[\]\n]{0,160}?(?:详见原文|见原文|此处省略|省略|表格略|公式略|略|see[ \t]+original|refer[ \t]+to[ \t]+(?:original|pdf)|omitted|placeholder|truncated)[^\[\]\n]{0,80}?\]/gi,
  /详见原文[ \t]*(?:PDF)?/gi,
  /\.\.\.[ \t]*(?:rest|remainder|remaining[ \t]+rows?)[ \t]+of[ \t]+(?:the[ \t]+)?(?:table|section|appendix|paper)[ \t]+omitted/gi,
  /^[ \t]*>[ \t]*\*\*\[(?:Table|Tab\.?|Figure|Fig\.?|Algorithm|表|图)[ \t]+[^\[\]\n]{1,120}\]\*\*/gim,
  /\[[ \t]*(?:TODO|TBD|FIXME|略|此处省略|表格略|公式略)[ \t]*\]/gi,
];

export function pdfMdLint({
  cwd = process.cwd(),
  mdPath,
  layoutPath,
  pdfPath,
  allowExternalInput = false,
  expectedPages,
  expectedLang = 'auto',
  baselinePath,
  allowedDirtyPages,
  splitChaptersOut,
  checkAuditCoverageDir,
  planPath,
  exemplarId,
  summaryReportOut,
  outPath,
} = {}) {
  if (!cwd || typeof cwd !== 'string') throw usageError('pdf-md-lint: --cwd is required');
  const root = path.resolve(cwd);
  if (hasWindowsAdsStream(cwd, root)) throw usageError('pdf-md-lint: NTFS alternate data stream paths are rejected');
  if (!fs.existsSync(root)) throw usageError(`pdf-md-lint: --cwd not found "${cwd}"`);

  if (!mdPath || typeof mdPath !== 'string' || !mdPath.trim()) {
    throw usageError('pdf-md-lint: --md is required');
  }
  const mdAbs = resolveInsideWorkspace(mdPath, root, '--md', { mustExist: true });
  const mdInfo = inspectSafeSourcePath(mdAbs, root, '--md');
  if (!mdInfo.isFile) throw usageError('pdf-md-lint: --md must point to a Markdown file');

  const normLang = String(expectedLang || 'auto').trim().toLowerCase();
  if (normLang !== 'auto' && normLang !== 'en' && normLang !== 'zh') {
    throw usageError(`pdf-md-lint: --expected-lang must be "auto", "en", or "zh" (got "${expectedLang}")`);
  }

  let expPagesNum = null;
  if (expectedPages !== undefined && expectedPages !== null && expectedPages !== '') {
    expPagesNum = Number(expectedPages);
    if (!Number.isInteger(expPagesNum) || expPagesNum < 1) {
      throw usageError(`pdf-md-lint: --expected-pages must be a positive integer (got "${expectedPages}")`);
    }
  }

  let pdfPageCount = null;
  if (pdfPath) {
    const safePdf = resolveSafePdfInput(pdfPath, root, '--pdf', { allowExternalInput });
    pdfPageCount = inspectPdfThreeTier(safePdf.realPath, resolveEffectivePdfTools({ probeTools: true })).pageCount;
  }

  let layoutAbs = null;
  let layoutObj = null;
  if (layoutPath) {
    layoutAbs = resolveInsideWorkspace(layoutPath, root, '--layout', { mustExist: true });
    layoutObj = readJsonSafe(inspectSafeSourcePath(layoutAbs, root, '--layout').realPath);
  }

  let baselineAbs = null;
  let baselineObj = null;
  if (baselinePath) {
    baselineAbs = resolveInsideWorkspace(baselinePath, root, '--baseline', { mustExist: true });
    baselineObj = readJsonSafe(inspectSafeSourcePath(baselineAbs, root, '--baseline').realPath);
    if (!isPlainObject(baselineObj) || !isPlainObject(baselineObj.pageFingerprints || baselineObj.page_fingerprints)) {
      throw usageError('pdf-md-lint: --baseline JSON must contain a "pageFingerprints" object');
    }
  }

  let outAbs = null;
  if (outPath) {
    outAbs = resolveInsideWorkspace(outPath, root, '--out');
    assertSafeOutputTarget(outAbs, path.dirname(outAbs), root, '--out');
  }

  let splitOutAbs = null;
  if (splitChaptersOut) {
    splitOutAbs = resolveInsideWorkspace(splitChaptersOut, root, '--split-chapters-out');
    assertSafeOutputTarget(splitOutAbs, splitOutAbs, root, '--split-chapters-out');
  }

  const rawMd = readText(mdInfo.realPath).replace(/\r\n?/g, '\n');
  const mdRel = relPosix(root, mdAbs);
  const lines = rawMd.split('\n');
  const lineOf = buildLineIndex(rawMd);
  const fenceRanges = collectMarkdownFenceRanges(rawMd);
  const codeMasked = applyBlankRanges(rawMd, fenceRanges);
  const htmlCommentRanges = collectHtmlCommentRangesLinear(codeMasked);
  const inlineCodeRanges = collectInlineCodeSpanRangesLinear(codeMasked);
  const nonCodeNonComment = applyBlankRanges(codeMasked, [...htmlCommentRanges, ...inlineCodeRanges]);

  const lintViolations = [];
  const errors = [];
  const warnings = [];

  // L1: Continuous <!-- page: 1..P --> anchors
  const pageAnchors = [];
  const codeLines = codeMasked.split('\n');
  for (let i = 0; i < codeLines.length; i++) {
    const m = /^\s*<!--\s*page:\s*(\d+)\s*-->\s*$/i.exec(codeLines[i]);
    if (m) pageAnchors.push({ page: Number(m[1]), line: i + 1 });
  }

  const pageSpans = [];
  for (let k = 0; k < pageAnchors.length; k++) {
    const cur = pageAnchors[k];
    const endLine = k + 1 < pageAnchors.length ? pageAnchors[k + 1].line - 1 : lines.length;
    pageSpans.push({ page: cur.page, startLine: cur.line, endLine: Math.max(cur.line, endLine) });
  }

  const pageOfLine = (ln) => {
    if (pageSpans.length === 0) return 1;
    let lo = 0;
    let hi = pageSpans.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (pageSpans[mid].startLine <= ln) lo = mid;
      else hi = mid - 1;
    }
    return pageSpans[lo].page;
  };

  const pushViolation = (rule, severity, charOffsetOrLine, match, message, isLine = false) => {
    const ln = isLine ? charOffsetOrLine : lineOf(Math.max(0, charOffsetOrLine));
    const pg = pageOfLine(ln);
    const item = {
      file: mdRel,
      page: pg,
      line: ln,
      rule,
      kind: rule.replace(/^L\d+_/, ''),
      severity,
      match: String(match || '').slice(0, 140),
      message,
    };
    lintViolations.push(item);
    const formatted = `${mdRel}:${ln} (page ${pg}) [${rule}]: ${message}`;
    if (severity === 'error') errors.push(formatted);
    else warnings.push(formatted);
  };

  if (pageAnchors.length === 0) {
    pushViolation('L1_missing_page_anchors', 'error', 1, '<!-- page: N -->', 'Missing required <!-- page: 1 --> .. <!-- page: P --> anchors', true);
  } else {
    for (let k = 0; k < pageAnchors.length; k++) {
      const expectedP = k + 1;
      const actualP = pageAnchors[k].page;
      if (actualP !== expectedP) {
        pushViolation(
          'L1_non_contiguous_page_anchor',
          'error',
          pageAnchors[k].line,
          `<!-- page: ${actualP} -->`,
          `Expected continuous page anchor <!-- page: ${expectedP} -->, found <!-- page: ${actualP} -->`,
          true
        );
        break;
      }
    }
  }
  const actualPageCount = pageAnchors.length;
  if (expPagesNum !== null && actualPageCount !== expPagesNum) {
    pushViolation(
      'L1_expected_page_count_mismatch',
      'error',
      1,
      `${actualPageCount} vs ${expPagesNum}`,
      `Markdown has ${actualPageCount} page anchor(s), but --expected-pages requires ${expPagesNum}`,
      true
    );
  }
  if (pdfPageCount !== null && actualPageCount !== pdfPageCount) {
    pushViolation(
      'L1_pdf_page_count_mismatch',
      'error',
      1,
      `${actualPageCount} vs ${pdfPageCount}`,
      `Markdown has ${actualPageCount} page anchor(s), but source PDF has ${pdfPageCount} page(s)`,
      true
    );
  }

  // L2: Top <!-- source: ... | pages: P ... --> metadata comment
  const headSlice = lines.slice(0, 25).join('\n');
  const srcMetaMatch = /<!--\s*source:\s*([^>]+?)-->/i.exec(headSlice);
  if (!srcMetaMatch) {
    pushViolation('L2_missing_source_comment', 'warning', 1, '<!-- source: ... -->', 'Missing top <!-- source: ... | pages: P --> provenance comment', true);
  } else {
    const declaredPagesM = /\bpages\s*:\s*(\d+)/i.exec(srcMetaMatch[1]);
    if (declaredPagesM && actualPageCount > 0 && Number(declaredPagesM[1]) !== actualPageCount) {
      pushViolation(
        'L2_source_comment_pages_mismatch',
        'error',
        lineOf(srcMetaMatch.index),
        srcMetaMatch[0],
        `Top source comment declares pages: ${declaredPagesM[1]}, contradicting ${actualPageCount} page anchor(s)`,
        true
      );
    }
  }

  // L3: Math delimiters & environments balance + ban \( \) \[ \]
  for (let i = 0; i < nonCodeNonComment.length - 1; i++) {
    if (nonCodeNonComment[i] === '\\' && !isEscapedAt(nonCodeNonComment, i)) {
      const nxt = nonCodeNonComment[i + 1];
      if (nxt === '(' || nxt === ')' || nxt === '[' || nxt === ']') {
        pushViolation(
          'L3_banned_latex_delimiter',
          'error',
          i,
          `\\${nxt}`,
          `Forbidden LaTeX math delimiter "\\${nxt}"; standardize on "$...$" for inline math and "$$...$$" for display math`
        );
      }
    }
  }

  // Pair $$...$$ display math blocks linearly
  const displayMathRanges = [];
  let openDisplayIdx = -1;
  for (let i = 0; i < nonCodeNonComment.length - 1; i++) {
    if (nonCodeNonComment[i] === '$' && nonCodeNonComment[i + 1] === '$' && !isEscapedAt(nonCodeNonComment, i)) {
      if (openDisplayIdx < 0) {
        openDisplayIdx = i;
      } else {
        const closeEnd = i + 2;
        displayMathRanges.push([openDisplayIdx, closeEnd]);
        inspectMathSegmentBalance(nonCodeNonComment.slice(openDisplayIdx + 2, i), openDisplayIdx + 2, pushViolation);
        openDisplayIdx = -1;
      }
      i++;
    }
  }
  if (openDisplayIdx >= 0) {
    pushViolation('L3_unclosed_display_math', 'error', openDisplayIdx, '$$', 'Unclosed "$$" display math block');
    displayMathRanges.push([openDisplayIdx, nonCodeNonComment.length]);
  }

  // Inline $...$ per paragraph (excluding currency like $100)
  const withoutDisplayMath = applyBlankRanges(nonCodeNonComment, displayMathRanges);
  let pCursor = 0;
  const checkInlineDollarParagraph = (pStart, pEnd) => {
    const rawDollarIndices = [];
    for (let i = pStart; i < pEnd; i++) {
      if (withoutDisplayMath[i] === '$' && !isEscapedAt(withoutDisplayMath, i)) {
        rawDollarIndices.push(i);
      }
    }
    if (rawDollarIndices.length === 0) return;

    const isLikelyCurrencyAt = (idx) => {
      const after = withoutDisplayMath.slice(idx + 1, Math.min(pEnd, idx + 32));
      return /^\d+(?:,\d{3})*(?:\.\d+)?(?:\s*(?:million|billion|thousand|trillion|k|M|B)\b)?(?=$|[\s.,;:!?)])/i.test(after);
    };

    let mathDollars = rawDollarIndices;
    if (mathDollars.length % 2 === 1) {
      const filtered = mathDollars.filter((idx) => !isLikelyCurrencyAt(idx));
      if (filtered.length % 2 === 0) mathDollars = filtered;
    }

    for (let d = 0; d + 1 < mathDollars.length; d += 2) {
      const mStart = mathDollars[d];
      const mEnd = mathDollars[d + 1];
      inspectMathSegmentBalance(withoutDisplayMath.slice(mStart + 1, mEnd), mStart + 1, pushViolation);
    }
    if (mathDollars.length % 2 === 1) {
      const unclosedIdx = mathDollars[mathDollars.length - 1];
      pushViolation('L3_unclosed_inline_math', 'error', unclosedIdx, '$', 'Unclosed inline "$" math delimiter');
    }
  };
  for (const pm of withoutDisplayMath.matchAll(/\n[ \t]*\n+/g)) {
    checkInlineDollarParagraph(pCursor, pm.index);
    pCursor = pm.index + pm[0].length;
  }
  checkInlineDollarParagraph(pCursor, withoutDisplayMath.length);

  // Check \begin{env} / \end{env} balance across nonCodeNonComment
  const envStack = [];
  for (const em of nonCodeNonComment.matchAll(/\\(begin|end)\s*\{\s*([A-Za-z0-9*]+)\s*\}/g)) {
    if (isEscapedAt(nonCodeNonComment, em.index)) continue;
    const kind = em[1];
    const envName = em[2];
    if (kind === 'begin') {
      envStack.push({ envName, offset: em.index });
    } else {
      const top = envStack[envStack.length - 1];
      if (!top || top.envName !== envName) {
        pushViolation(
          'L3_unbalanced_environment',
          'error',
          em.index,
          em[0],
          `Unmatched \\end{${envName}}${top ? ` (expected \\end{${top.envName}})` : ''}`
        );
      } else {
        envStack.pop();
      }
    }
  }
  for (const unclosed of envStack) {
    pushViolation('L3_unbalanced_environment', 'error', unclosed.offset, `\\begin{${unclosed.envName}}`, `Unclosed \\begin{${unclosed.envName}} environment`);
  }

  // L4: Garbled characters (U+FFFD, (cid:N), PUA U+E000..U+F8FF, illegal control bytes)
  for (const gm of rawMd.matchAll(/\uFFFD|\(cid:\d+\)|[\uE000-\uF8FF]|[\x00-\x08\x0B\x0C\x0E-\x1F]/g)) {
    const repr = gm[0] === '\uFFFD' ? 'U+FFFD ()' : gm[0].startsWith('(cid:') ? gm[0] : `U+${gm[0].charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}`;
    pushViolation('L4_garbled_character', 'error', gm.index, repr, `Garbled OCR / font-decoding character detected: ${repr}`);
  }

  // L5: Language zero-translation conservation probe + lazy table/omission placeholders
  // Exempt optional top-of-file metadata header line (> 来源: ... / > Source: ...)
  const langProbeRanges = [];
  let topCursor = 0;
  for (let li = 0; li < Math.min(30, lines.length); li++) {
    const lnTxt = lines[li];
    if (/^[ \t]*>[ \t]*(?:来源|Source|Pages?|原文|File)[ \t]*[:：]/i.test(lnTxt)) {
      langProbeRanges.push([topCursor, topCursor + lnTxt.length]);
    }
    topCursor += lnTxt.length + 1;
  }
  const langView = applyBlankRanges(nonCodeNonComment, langProbeRanges);
  const latinWords = langView.match(/[A-Za-z]{2,}/g) || [];
  const latinLetters = langView.match(/[A-Za-z]/g) || [];
  const hanChars = langView.match(/[\u4e00-\u9fff]/g) || [];
  const hasEnglishCoreHeadings = /^#{1,3}\s+(?:\d+\.?\s*)?(?:Abstract|Introduction|Related\s+Work|Method(?:ology|s)?|Experiments?|Conclusion(?:s)?|References)\b/im.test(
    langView
  );
  const isDominantEnglish =
    normLang === 'en' ||
    (normLang === 'auto' &&
      ((latinWords.length >= 20 && latinLetters.length >= 3 * hanChars.length) ||
        (hasEnglishCoreHeadings && latinWords.length >= 15 && latinLetters.length >= hanChars.length)));

  if (isDominantEnglish) {
    for (const cm of langView.matchAll(/[\u4e00-\u9fff]{4,}/g)) {
      pushViolation(
        'L5_language_translation_violation',
        'error',
        cm.index,
        cm[0],
        `Zero-Translation Conservation Violation: Chinese phrase "${cm[0].slice(0, 30)}" found inside an English source paper`
      );
    }
  }

  for (const pat of LAZY_TABLE_PLACEHOLDER_PATTERNS) {
    const re = new RegExp(pat.source, pat.flags);
    for (const pm of nonCodeNonComment.matchAll(re)) {
      pushViolation(
        'L5_lazy_table_placeholder',
        'error',
        pm.index,
        pm[0].trim(),
        `Lazy omission / table placeholder "${pm[0].trim().slice(0, 80)}" is strictly forbidden; transcribe all cells verbatim`
      );
    }
  }

  // L6: Pipe table geometric column alignment
  const tableScanLines = withoutDisplayMath.split('\n');
  let ti = 0;
  while (ti < tableScanLines.length) {
    const row0 = tableScanLines[ti];
    if (!row0.trim().startsWith('|') && !(ti + 1 < tableScanLines.length && isPipeDelimiterCells(splitMarkdownPipeRowCells(tableScanLines[ti + 1])))) {
      ti++;
      continue;
    }
    const block = [];
    while (ti < tableScanLines.length) {
      const cur = tableScanLines[ti];
      const cells = splitMarkdownPipeRowCells(cur);
      if (!cells || (!cur.trim().startsWith('|') && block.length === 0)) break;
      if (!cur.trim().startsWith('|') && !cur.includes('|')) break;
      block.push({ line: ti + 1, raw: cur, cells });
      ti++;
    }
    if (block.length >= 2) {
      const headerCols = block[0].cells.length;
      if (!isPipeDelimiterCells(block[1].cells)) {
        pushViolation(
          'L6_missing_table_delimiter',
          'error',
          block[1].line,
          block[1].raw.trim(),
          'Markdown pipe table is missing its second-row alignment delimiter (e.g. | --- | --- |)',
          true
        );
      } else {
        if (block[1].cells.length !== headerCols) {
          pushViolation(
            'L6_pipe_table_column_mismatch',
            'error',
            block[1].line,
            `${block[1].cells.length} vs ${headerCols}`,
            `Pipe table delimiter row has ${block[1].cells.length} column(s), expected ${headerCols} matching header`,
            true
          );
        }
        for (let r = 2; r < block.length; r++) {
          if (block[r].cells.length !== headerCols) {
            pushViolation(
              'L6_pipe_table_column_mismatch',
              'error',
              block[r].line,
              `${block[r].cells.length} vs ${headerCols}`,
              `Pipe table row has ${block[r].cells.length} column(s), expected ${headerCols} matching header at line ${block[0].line}`,
              true
            );
          }
        }
      }
    } else if (block.length === 1) {
      ti = block[0].line;
    }
  }

  // L7: References sequential numbering & anti-gluing
  let actualRefCount = 0;
  let refHeadingLineIdx = -1;
  for (let i = 0; i < codeLines.length; i++) {
    if (/^#{1,3}\s+(?:\d+(?:\.\d+)*\.?\s*)?(?:References|Bibliography|参考文献)\s*$/i.test(codeLines[i].trim())) {
      refHeadingLineIdx = i;
      break;
    }
  }
  if (refHeadingLineIdx >= 0) {
    let refEndIdx = codeLines.length;
    for (let j = refHeadingLineIdx + 1; j < codeLines.length; j++) {
      if (/^#{1,2}\s+\S/.test(codeLines[j].trim())) {
        refEndIdx = j;
        break;
      }
    }
    const numberedEntries = [];
    for (let j = refHeadingLineIdx + 1; j < refEndIdx; j++) {
      const ln = codeLines[j];
      const leadM = /^\s*(?:[-*+]\s+)?\[(\d+)\]\s+(.*)$/.exec(ln);
      if (!leadM) continue;
      const num = Number(leadM[1]);
      const rest = leadM[2];
      numberedEntries.push({ num, line: j + 1 });

      // Check glued second [k] reference on the same line
      const gluedM = /(?:[.;)]\s+|(?<!\s)\s{2,})\[(\d+)\]\s+[A-Z\u4e00-\u9fff"\u201c]/.exec(rest);
      if (gluedM && Number(gluedM[1]) >= num + 1 && Number(gluedM[1]) <= num + 5) {
        pushViolation(
          'L7_glued_references',
          'error',
          j + 1,
          `[${num}] ... [${gluedM[1]}]`,
          `References [${num}] and [${gluedM[1]}] are glued onto the same line; place each reference on its own line`,
          true
        );
      }
    }
    if (numberedEntries.length > 0) {
      actualRefCount = numberedEntries.length;
      if (numberedEntries.length >= 2 || numberedEntries[0].num === 1) {
        for (let k = 0; k < numberedEntries.length; k++) {
          const expNum = k + 1;
          if (numberedEntries[k].num !== expNum) {
            pushViolation(
              'L7_reference_numbering_gap',
              'error',
              numberedEntries[k].line,
              `[${numberedEntries[k].num}]`,
              `Numbered reference sequence broke at line ${numberedEntries[k].line}: expected [${expNum}], found [${numberedEntries[k].num}]`,
              true
            );
            break;
          }
        }
      }
    } else {
      // Count bullet or paragraph-separated unnumbered references for L8
      for (let j = refHeadingLineIdx + 1; j < refEndIdx; j++) {
        const t = codeLines[j].trim();
        if (t && !t.startsWith('<!--')) actualRefCount++;
      }
    }
  }

  // L8: .layout.json cross-reconciliation
  if (layoutAbs) {
    if (!isPlainObject(layoutObj)) {
      pushViolation('L8_invalid_layout_json', 'error', 1, relPosix(root, layoutAbs), 'Invalid JSON in --layout file', true);
    } else {
      if (Number.isFinite(Number(layoutObj.page_count)) && Number(layoutObj.page_count) !== actualPageCount) {
        pushViolation(
          'L8_layout_page_count_mismatch',
          'error',
          1,
          `${layoutObj.page_count} vs ${actualPageCount}`,
          `.layout.json page_count (${layoutObj.page_count}) does not match Markdown page anchor count (${actualPageCount})`,
          true
        );
      }
      if (typeof layoutObj.reference_count === 'number' && layoutObj.reference_count !== actualRefCount) {
        pushViolation(
          'L8_layout_reference_count_mismatch',
          'error',
          refHeadingLineIdx >= 0 ? refHeadingLineIdx + 1 : 1,
          `${layoutObj.reference_count} vs ${actualRefCount}`,
          `.layout.json reference_count (${layoutObj.reference_count}) does not match actual parsed references (${actualRefCount})`,
          true
        );
      }
      if (Array.isArray(layoutObj.sections)) {
        const mdHeadingsNorm = codeLines
          .filter((l) => /^#{1,6}\s+\S/.test(l.trim()))
          .map((l) => normalizeHeadingLookup(l));
        for (const sec of layoutObj.sections) {
          if (!isPlainObject(sec) || typeof sec.heading !== 'string' || !sec.heading.trim()) continue;
          const targetNorm = normalizeHeadingLookup(sec.heading);
          if (!targetNorm) continue;
          const found = mdHeadingsNorm.some((h) => h === targetNorm || h.includes(targetNorm) || targetNorm.includes(h));
          if (!found) {
            pushViolation(
              'L8_missing_layout_section',
              'error',
              1,
              sec.heading,
              `Section heading "${sec.heading}" declared in .layout.json was not found in Markdown headings`,
              true
            );
          }
        }
      }
      if (Array.isArray(layoutObj.visual_anchors)) {
        const declaredTables = layoutObj.visual_anchors.filter((a) => isPlainObject(a) && a.kind === 'table').length;
        const declaredFigures = layoutObj.visual_anchors.filter((a) => isPlainObject(a) && a.kind === 'figure').length;
        const mdTableLabels = new Set(
          [...nonCodeNonComment.matchAll(/\b(?:Table|Tab\.)\s*(\d+|[IVX]+)\b/gi)].map((m) => m[1].toUpperCase())
        );
        const mdFigLabels = new Set(
          [...nonCodeNonComment.matchAll(/\b(?:Figure|Fig\.)\s*(\d+|[IVX]+)\b/gi)].map((m) => m[1].toUpperCase())
        );
        if (declaredTables > 0 && mdTableLabels.size < declaredTables) {
          pushViolation(
            'L8_visual_anchor_count_drift',
            'warning',
            1,
            `tables: ${mdTableLabels.size}/${declaredTables}`,
            `.layout.json declares ${declaredTables} table anchor(s), while Markdown mentions ${mdTableLabels.size} distinct Table label(s)`,
            true
          );
        }
        if (declaredFigures > 0 && mdFigLabels.size < declaredFigures) {
          pushViolation(
            'L8_visual_anchor_count_drift',
            'warning',
            1,
            `figures: ${mdFigLabels.size}/${declaredFigures}`,
            `.layout.json declares ${declaredFigures} figure anchor(s), while Markdown mentions ${mdFigLabels.size} distinct Figure label(s)`,
            true
          );
        }
      }
    }
  }

  // L9: Repeated running headers/footers (>= 3 pages) & consecutive review line numbers (>= 5 lines)
  if (pageSpans.length >= 3) {
    const topLineCounts = new Map();
    for (const sp of pageSpans) {
      for (let ln = sp.startLine + 1; ln <= sp.endLine; ln++) {
        const t = codeLines[ln - 1].trim();
        if (!t || t.startsWith('<!--')) continue;
        if (t.length >= 4 && t.length <= 90 && !t.startsWith('#') && !t.startsWith('|')) {
          const rec = topLineCounts.get(t) || { count: 0, firstLine: ln };
          rec.count++;
          topLineCounts.set(t, rec);
        }
        break;
      }
    }
    for (const [hdr, rec] of topLineCounts.entries()) {
      if (rec.count >= 3) {
        pushViolation(
          'L9_repeated_running_header',
          'warning',
          rec.firstLine,
          hdr,
          `Repeated running header "${hdr}" appears at the top of ${rec.count} pages; strip running headers/footers`,
          true
        );
      }
    }
  }

  let seqRun = 0;
  let prevNum = null;
  let seqStartLine = 1;
  for (let i = 0; i < codeLines.length; i++) {
    const lm = /^[ \t]*(\d{1,4})[ \t]+[A-Za-z]/.exec(codeLines[i]);
    if (lm) {
      const n = Number(lm[1]);
      if (prevNum !== null && n === prevNum + 1) {
        seqRun++;
        if (seqRun === 5) {
          pushViolation(
            'L9_review_line_numbers_residue',
            'warning',
            seqStartLine,
            `${n - 4}..${n}`,
            'Detected >= 5 consecutive review line numbers at line starts; strip submission ruler numbers',
            true
          );
        }
      } else {
        seqRun = 1;
        seqStartLine = i + 1;
      }
      prevNum = n;
    } else if (codeLines[i].trim() !== '') {
      seqRun = 0;
      prevNum = null;
    }
  }

  // L10: Per-page normalized SHA-256 fingerprints + dirty-page tamper lock
  const pageFingerprints = Object.create(null);
  for (const sp of pageSpans) {
    const bodySlice = lines
      .slice(sp.startLine, sp.endLine)
      .map(trimRightSpacesLinear)
      .join('\n')
      .trim();
    pageFingerprints[String(sp.page)] = crypto.createHash('sha256').update(bodySlice, 'utf8').digest('hex');
  }

  const actuallyModifiedPages = [];
  let unexpectedlyModifiedPages = [];
  if (baselineObj) {
    const baseFp = baselineObj.pageFingerprints || baselineObj.page_fingerprints;
    const allPageNums = new Set([
      ...Object.keys(pageFingerprints).map(Number),
      ...Object.keys(baseFp)
        .filter((k) => !FORBIDDEN_OBJECT_KEYS.has(k))
        .map(Number),
    ]);
    for (const p of [...allPageNums].filter((n) => Number.isInteger(n) && n >= 1).sort((a, b) => a - b)) {
      const curHash = safeOwnGet(pageFingerprints, String(p));
      const oldHash = safeOwnGet(baseFp, String(p));
      if (curHash !== oldHash) actuallyModifiedPages.push(p);
    }

    if (allowedDirtyPages !== undefined && allowedDirtyPages !== null && allowedDirtyPages !== '') {
      const maxBound = Math.max(actualPageCount, ...actuallyModifiedPages, 1);
      const allowedSet = new Set(parsePageSpec(allowedDirtyPages, maxBound, '--allowed-dirty-pages'));
      unexpectedlyModifiedPages = actuallyModifiedPages.filter((p) => !allowedSet.has(p));
      if (unexpectedlyModifiedPages.length > 0) {
        pushViolation(
          'L10_unexpected_dirty_page_modification',
          'error',
          pageSpans.find((s) => s.page === unexpectedlyModifiedPages[0])?.startLine || 1,
          `pages [${unexpectedlyModifiedPages.join(', ')}]`,
          `Clean page(s) [${unexpectedlyModifiedPages.join(', ')}] were modified outside --allowed-dirty-pages [${[...allowedSet].join(', ')}]`,
          true
        );
      }
    }
  }

  // Optional Action 1: --split-chapters-out <dir>
  let chapterFiles = [];
  if (splitOutAbs) {
    const effId =
      (typeof exemplarId === 'string' && exemplarId.trim()) ||
      (isPlainObject(layoutObj) && typeof layoutObj.exemplar_id === 'string' && layoutObj.exemplar_id.trim()) ||
      path.basename(mdAbs, path.extname(mdAbs));
    const { writtenRel } = writeChapterSplitToDir(rawMd, splitOutAbs, splitOutAbs, root, '--split-chapters-out', {
      exemplarId: effId,
      pdfSlug: sanitizeSafeSlug(effId, 'paper-01'),
    });
    chapterFiles = writtenRel;
  }

  // Optional Action 2: --check-audit-coverage <shards-dir>
  let auditCoverage = null;
  if (checkAuditCoverageDir) {
    const shardsDirAbs = resolveInsideWorkspace(checkAuditCoverageDir, root, '--check-audit-coverage', { mustExist: true });
    const shardsInfo = inspectSafeSourcePath(shardsDirAbs, root, '--check-audit-coverage');
    if (!shardsInfo.isDir) throw usageError('pdf-md-lint: --check-audit-coverage must point to a directory');

    const effExemplarId =
      (typeof exemplarId === 'string' && exemplarId.trim()) ||
      (isPlainObject(layoutObj) && typeof layoutObj.exemplar_id === 'string' && layoutObj.exemplar_id.trim()) ||
      path.basename(mdAbs, path.extname(mdAbs));

    let planAbs = null;
    if (planPath) {
      planAbs = resolveInsideWorkspace(planPath, root, '--plan', { mustExist: true });
    } else {
      const defPlan = path.join(root, 'work', '01-exemplars', 'pdf-plan.json');
      if (fs.existsSync(defPlan)) planAbs = defPlan;
    }

    let requiredPages = Array.from({ length: Math.max(1, actualPageCount) }, (_, i) => i + 1);
    if (planAbs) {
      const pObj = readJsonSafe(inspectSafeSourcePath(planAbs, root, '--plan').realPath);
      const pList = Array.isArray(pObj?.papers) ? pObj.papers : Array.isArray(pObj?.exemplars) ? pObj.exemplars : [];
      const matchedPaper = pList.find(
        (x) =>
          isPlainObject(x) &&
          (x.exemplarId === effExemplarId || x.exemplar_id === effExemplarId || x.parsedMdPath === mdRel)
      );
      if (matchedPaper && Array.isArray(matchedPaper.targetVerifyPages) && matchedPaper.targetVerifyPages.length > 0) {
        requiredPages = [...new Set(matchedPaper.targetVerifyPages.map(Number).filter((n) => Number.isInteger(n) && n >= 1))].sort(
          (a, b) => a - b
        );
      }
    }

    const shardEntries = walkSafeSourceFiles(shardsDirAbs, root, '--check-audit-coverage', 2).filter((e) => /\.md$/i.test(e.name));
    const idPrefixRe = new RegExp(`^${escapeRe(effExemplarId)}(?:-p|\\b)`, 'i');
    const matchingShards = shardEntries.filter((e) => idPrefixRe.test(e.name));

    const coverageErrors = [];
    const oversizedShards = [];
    const nonPassShards = [];
    const seenPageOwner = new Map();
    const overlappingAuditPages = new Set();
    const parsedShardRecords = [];
    const maxPageForSpec = Math.max(actualPageCount, ...requiredPages, 9999);

    if (matchingShards.length === 0) {
      coverageErrors.push(`No shard audit reports found for "${effExemplarId}" under "${relPosix(root, shardsDirAbs)}"`);
    }

    for (const sh of matchingShards) {
      const shText = readText(sh.realPath).replace(/\r\n?/g, '\n');
      const shRel = relPosix(root, sh.abs);
      let shardPages = [];
      const explicitSpecM = /(?:^|\n)[ \t]*(?:-\s*)?(?:\*\*)?(?:PAGES|COVERED_PAGES|Pages)(?:\*\*)?\s*:\s*([0-9,\s-]+)(?:\n|$)/i.exec(
        shText
      ) || /<!--\s*pages:\s*([0-9,\s-]+)\s*-->/i.exec(shText);
      const nameRangeM = /-p(\d+)(?:-(\d+))?-check\.md$/i.exec(sh.name);

      if (explicitSpecM && explicitSpecM[1].trim()) {
        try {
          shardPages = parsePageSpec(explicitSpecM[1].trim(), maxPageForSpec, shRel);
        } catch {
          shardPages = [];
        }
      }
      if (shardPages.length === 0 && nameRangeM) {
        const a = Number(nameRangeM[1]);
        const b = nameRangeM[2] !== undefined ? Number(nameRangeM[2]) : a;
        if (a >= 1 && b >= a && b - a < 500) {
          for (let p = a; p <= b; p++) shardPages.push(p);
        }
      }

      if (shardPages.length === 0) {
        coverageErrors.push(`Shard report "${shRel}" has no parseable page range (expected ${effExemplarId}-pAAA-BBB-check.md or PAGES: header)`);
        continue;
      }
      if (shardPages.length > 10) {
        oversizedShards.push({ file: shRel, pageCount: shardPages.length, pages: shardPages });
        coverageErrors.push(
          `Shard report "${shRel}" covers ${shardPages.length} pages (${formatCompactPageSpec(shardPages)}), violating the <= 10 pages per checker shard iron rule`
        );
      }

      const verdict = extractLastVerdictToken(shText);
      if (verdict !== 'PASS') {
        nonPassShards.push({ file: shRel, verdict: verdict || 'NONE' });
        coverageErrors.push(`Shard report "${shRel}" verdict is "${verdict || 'NONE'}" (all shards must reach VERDICT: PASS)`);
      }

      for (const p of shardPages) {
        if (seenPageOwner.has(p)) {
          overlappingAuditPages.add(p);
          coverageErrors.push(`Page ${p} is audited by multiple shards ("${seenPageOwner.get(p)}" and "${shRel}")`);
        } else {
          seenPageOwner.set(p, shRel);
        }
      }

      parsedShardRecords.push({
        file: shRel,
        name: sh.name,
        pages: shardPages,
        pageStart: shardPages[0],
        pageEnd: shardPages[shardPages.length - 1],
        pageSpec: formatCompactPageSpec(shardPages),
        verdict: verdict || 'NONE',
        body: shText.trim(),
      });
    }

    const missingAuditPages = requiredPages.filter((p) => !seenPageOwner.has(p));
    if (missingAuditPages.length > 0) {
      coverageErrors.push(
        `Audit coverage incomplete for "${effExemplarId}": missing required page(s) [${formatCompactPageSpec(missingAuditPages)}]`
      );
    }

    for (const ce of coverageErrors) errors.push(ce);

    const summarySpec = summaryReportOut || `work/01-exemplars/audit/${effExemplarId}-check.md`;
    const summaryAbs = resolveInsideWorkspace(summarySpec, root, '--summary-report-out');
    assertSafeOutputTarget(summaryAbs, path.dirname(summaryAbs), root, '--summary-report-out');

    let writtenSummaryRel = null;
    if (coverageErrors.length === 0 && errors.length === 0) {
      parsedShardRecords.sort((a, b) => a.pageStart - b.pageStart);
      const mergedLines = [
        `# Whole-Paper 300 DPI Fidelity Audit Report: ${effExemplarId}`,
        '',
        `- **Parsed Markdown**: \`${mdRel}\``,
        `- **Total Pages**: ${actualPageCount}`,
        `- **Required Visual Audit Pages**: \`${formatCompactPageSpec(requiredPages)}\` (${requiredPages.length} pages across ${parsedShardRecords.length} shard(s), each <= 10 pages)`,
        `- **Static Gates (L1–L10)**: PASS (0 blocking errors)`,
        '',
        '## 1. Shard Coverage Ledger',
        '',
        '| Shard # | Report File | Pages Covered | Count | Verdict |',
        '| :-: | :--- | :--- | :-: | :-: |',
        ...parsedShardRecords.map(
          (sr, i) => `| ${i + 1} | \`${sr.file}\` | p.${sr.pageSpec} | ${sr.pages.length} | \`${sr.verdict}\` |`
        ),
        '',
        '## 2. Merged Shard Findings',
        '',
        ...parsedShardRecords.flatMap((sr, i) => [
          `### Shard ${i + 1}: Pages ${sr.pageSpec} (\`${sr.name}\`)`,
          '',
          sr.body,
          '',
        ]),
        'VERDICT: PASS',
        '',
      ];
      atomicWriteFile(summaryAbs, mergedLines.join('\n'));
      writtenSummaryRel = relPosix(root, summaryAbs);
    }

    auditCoverage = {
      ok: coverageErrors.length === 0,
      exemplarId: effExemplarId,
      shardCount: parsedShardRecords.length,
      requiredPages,
      coveredPages: [...seenPageOwner.keys()].sort((a, b) => a - b),
      missingAuditPages,
      overlappingAuditPages: [...overlappingAuditPages].sort((a, b) => a - b),
      oversizedShards,
      nonPassShards,
      summaryReportPath: writtenSummaryRel,
      errors: coverageErrors,
    };
  }

  const resultObj = {
    ok: errors.length === 0,
    mdPath: mdRel,
    pageCount: actualPageCount,
    dominantLanguage: isDominantEnglish ? 'en' : hanChars.length >= 50 ? 'zh' : 'unknown',
    pageSpans,
    pageFingerprints: { ...pageFingerprints },
    actuallyModifiedPages,
    unexpectedlyModifiedPages,
    chapterFiles,
    auditCoverage,
    lintViolations,
    errors,
    warnings,
  };

  if (outAbs) {
    assertSafeOutputTarget(outAbs, path.dirname(outAbs), root, '--out');
    atomicWriteJson(outAbs, resultObj);
  }
  return resultObj;
}

// =============================================================================================
// Subcommand 13: style-lint (S1-S6 0-7 chapter standard, [SLOT] & <=35w example, Col-7 exempt, TERM-XX)
// =============================================================================================

const REQUIRED_PROCESS_CHECK_KEYS = Object.freeze([
  'prose_record_boundary',
  'no_forced_tail_limitation',
  'name_label_density',
  'english_collocation_dual_check',
]);

const GENERIC_MISSED_TERM_IGNORE = new Set([
  'SECTION', 'TABLE', 'FIGURE', 'ALGORITHM', 'THEOREM', 'LEMMA', 'PROPOSITION', 'COROLLARY',
  'METHOD', 'METHODS', 'MODEL', 'MODELS', 'FRAMEWORK', 'APPROACH', 'ARCHITECTURE', 'SYSTEM',
  'NETWORK', 'BENCHMARK', 'DATASET', 'MODULE', 'PIPELINE', 'LOSS', 'METRIC', 'PAPER', 'STUDY',
  'APPENDIX', 'ABSTRACT', 'INTRODUCTION', 'CONCLUSION', 'RESULTS', 'EXPERIMENTS', 'DISCUSSION',
  'OUR', 'OURS', 'THIS', 'THE', 'BOTH', 'EACH', 'ALL', 'TWO', 'THREE', 'FOUR', 'FIVE',
]);

const EXAMPLE_COORDINATE_RE = /\[(?:P\d+|p\.?\s*\d+|paper-\d+|Ex-?\d+|#\d+)[^\]]*\]/i;
const SLOT_PLACEHOLDER_RE = /\[[A-Z][A-Z0-9_]{1,30}\]/g;
const PROCESS_LOG_LEAK_RE = /\b(?:step-complete|corpus-registry)(?:\.json)?\b|OCR\s*缺口|\bWS-\d{2,}\b/gi;
const RIGID_FORMULAIC_MANDATE_RE =
  /每段(?:必须|固定|严格|一律)?[ \t]*\d+[ \t]*句|固定[ \t]*\d+[ \t]*句|(?:每段)?段尾(?:必须|一律|强制)(?:写|补|交代|指出)?[^\n，。；]{0,12}(?:局限|不足|缺点)|must[ \t]+end[ \t]+(?:every|each)[ \t]+paragraph[ \t]+with[ \t]+a[ \t]+limitation|(?:every|each)[ \t]+paragraph[ \t]+must[ \t]+(?:contain|have)[ \t]+exactly[ \t]+\d+[ \t]+sentences|fixed[ \t]+\d+-sentence[ \t]+paragraph/gi;

function parseMarkdownPipeTablesWithSpans(srcText) {
  const text = String(srcText || '');
  const fenceRanges = collectMarkdownFenceRanges(text);
  const lines = text.split('\n');
  const lineStarts = [0];
  for (let i = 0; i < text.length; i++) {
    if (text.charCodeAt(i) === 10) lineStarts.push(i + 1);
  }
  let fPtr = 0;
  const inFence = (lineIdx) => {
    const pos = lineStarts[lineIdx] || 0;
    while (fPtr < fenceRanges.length && fenceRanges[fPtr][1] < pos) fPtr++;
    return fPtr < fenceRanges.length && pos >= fenceRanges[fPtr][0] && pos <= fenceRanges[fPtr][1];
  };

  // Parse a single line into cells with exact character offsets [start, end] inside `text`
  const parseRowWithSpans = (lineIdx) => {
    const raw = lines[lineIdx];
    const baseOff = lineStarts[lineIdx];
    const leadWs = raw.length - raw.trimStart().length;
    const trimmed = raw.trim();
    if (!trimmed.includes('|')) return null;

    let inCode = false;
    let inMath = false;
    const rawSegs = [];
    let segStart = 0;
    let unescapedPipes = 0;

    for (let i = 0; i < trimmed.length; i++) {
      const c = trimmed.charCodeAt(i);
      if (c === 92) {
        i++;
        continue;
      }
      if (c === 96 && !inMath) {
        inCode = !inCode;
        continue;
      }
      if (c === 36 && !inCode) {
        if (trimmed.charCodeAt(i + 1) === 36) i++;
        else inMath = !inMath;
        continue;
      }
      if (c === 124 && !inCode && !inMath) {
        unescapedPipes++;
        rawSegs.push({
          text: trimmed.slice(segStart, i).trim(),
          charStart: baseOff + leadWs + segStart,
          charEnd: baseOff + leadWs + i,
        });
        segStart = i + 1;
      }
    }
    if (unescapedPipes === 0) return null;
    rawSegs.push({
      text: trimmed.slice(segStart).trim(),
      charStart: baseOff + leadWs + segStart,
      charEnd: baseOff + leadWs + trimmed.length,
    });
    if (trimmed.startsWith('|')) rawSegs.shift();
    if (trimmed.endsWith('|') && !isEscapedAt(trimmed, trimmed.length - 1)) rawSegs.pop();
    return rawSegs;
  };

  const tables = [];
  let i = 0;
  while (i < lines.length) {
    if (inFence(i)) {
      i++;
      continue;
    }
    const c0 = parseRowWithSpans(i);
    const c1 = i + 1 < lines.length && !inFence(i + 1) ? parseRowWithSpans(i + 1) : null;
    if (!c0 || !c1 || !isPipeDelimiterCells(c1.map((x) => x.text))) {
      i++;
      continue;
    }
    const headerLine = i + 1;
    const headers = c0.map((x) => x.text);
    const dataRows = [];
    i += 2;
    while (i < lines.length && !inFence(i)) {
      const cr = parseRowWithSpans(i);
      if (!cr) break;
      dataRows.push({ line: i + 1, cells: cr });
      i++;
    }
    tables.push({ headerLine, headers, colCount: headers.length, dataRows });
  }
  return tables;
}

function parseNumberedStyleColumns(mdText) {
  const text = String(mdText || '');
  const fenceRanges = collectMarkdownFenceRanges(text);
  const lines = text.split('\n');
  const lineStarts = [0];
  for (let i = 0; i < text.length; i++) {
    if (text.charCodeAt(i) === 10) lineStarts.push(i + 1);
  }
  let fPtr = 0;
  const inFence = (lineIdx) => {
    const pos = lineStarts[lineIdx] || 0;
    while (fPtr < fenceRanges.length && fenceRanges[fPtr][1] < pos) fPtr++;
    return fPtr < fenceRanges.length && pos >= fenceRanges[fPtr][0] && pos <= fenceRanges[fPtr][1];
  };

  const colHeadings = [];
  for (let i = 0; i < lines.length; i++) {
    if (inFence(i)) continue;
    const ln = lines[i];
    const m = /^[ \t]{0,3}(#{2,3})[ \t]+(?:(?:栏目|第[ \t]*|Column|Section|Module)[ \t]*)?([0-7])(?:[ \t]*[栏节]?[ \t]*[.、:：—\-–)]|[ \t]+)(.*)$/i.exec(
      ln
    );
    if (m) {
      colHeadings.push({
        colNum: Number(m[2]),
        hashes: m[1].length,
        line: i + 1,
        lineIdx: i,
        charStart: lineStarts[i],
        title: m[3].trim(),
      });
    }
  }

  const byCol = new Map();
  for (let k = 0; k < colHeadings.length; k++) {
    const cur = colHeadings[k];
    // Find where this column ends: next numbered column heading OR next heading of <= hashes
    let endChar = text.length;
    let endLineIdx = lines.length;
    for (let j = cur.lineIdx + 1; j < lines.length; j++) {
      if (inFence(j)) continue;
      const hm = /^[ \t]{0,3}(#{1,3})[ \t]+\S/.exec(lines[j]);
      if (!hm) continue;
      const isNextNumberedCol = colHeadings.some((ch) => ch.lineIdx === j);
      if (isNextNumberedCol || hm[1].length <= cur.hashes) {
        endChar = lineStarts[j];
        endLineIdx = j;
        break;
      }
    }
    const bodyStart = cur.lineIdx + 1 < lineStarts.length ? lineStarts[cur.lineIdx + 1] : text.length;
    const rawBody = text.slice(bodyStart, endChar);
    const cleanBody = applyBlankRanges(rawBody, collectHtmlCommentRangesLinear(rawBody)).trim();
    if (!byCol.has(cur.colNum)) {
      byCol.set(cur.colNum, {
        ...cur,
        bodyStart,
        endChar,
        endLine: endLineIdx,
        rawBody,
        cleanBody,
      });
    }
  }
  return byCol;
}

function collectSection7AntiPatternRanges(mdText, isChapterStd = false, precomputedCols = null) {
  const text = String(mdText || '');
  const ranges = [];
  if (isChapterStd) {
    const cols = precomputedCols || parseNumberedStyleColumns(text);
    const col7 = cols.get(7);
    if (col7) ranges.push([col7.charStart, col7.endChar]);
  }

  // Also detect Section 7 / Anti-Patterns heading in writing-standard.md or general style docs
  const fenceRanges = collectMarkdownFenceRanges(text);
  const lines = text.split('\n');
  const lineStarts = [0];
  for (let i = 0; i < text.length; i++) {
    if (text.charCodeAt(i) === 10) lineStarts.push(i + 1);
  }
  let fPtr = 0;
  const inFence = (lineIdx) => {
    const pos = lineStarts[lineIdx] || 0;
    while (fPtr < fenceRanges.length && fenceRanges[fPtr][1] < pos) fPtr++;
    return fPtr < fenceRanges.length && pos >= fenceRanges[fPtr][0] && pos <= fenceRanges[fPtr][1];
  };

  for (let i = 0; i < lines.length; i++) {
    if (inFence(i)) continue;
    const hm = /^[ \t]{0,3}(#{1,3})[ \t]+(.+)$/.exec(lines[i]);
    if (!hm) continue;
    const hHashes = hm[1].length;
    const hTitle = hm[2].trim();
    const isSec7OrAnti =
      /^(?:(?:栏目|第)?[ \t]*7(?:[ \t]*[节章栏])?(?:[.、:：—\-–\s]|$)|anti-patterns?\b|反模式|避坑红线|禁令与反例|常见误区与反例)/i.test(
        hTitle
      );
    if (!isSec7OrAnti) continue;
    let endPos = text.length;
    for (let j = i + 1; j < lines.length; j++) {
      if (inFence(j)) continue;
      const nxt = /^[ \t]{0,3}(#{1,3})[ \t]+\S/.exec(lines[j]);
      if (nxt && nxt[1].length <= hHashes) {
        endPos = lineStarts[j];
        break;
      }
    }
    ranges.push([lineStarts[i], endPos]);
  }

  // Blank cells inside any pipe-table column explicitly labeled Avoid / Bad / 禁用 / 反例
  if (/禁用|反例|错误|忌用|反面|Avoid|Bad|Don['’]?t|Forbidden|Anti-pattern|Wrong/i.test(text)) {
    for (const tbl of parseMarkdownPipeTablesWithSpans(text)) {
      const antiCols = [];
      for (let c = 0; c < tbl.headers.length; c++) {
        if (/禁用|反例|错误|忌用|反面|Avoid|Bad|Don['’]?t|Forbidden|Anti-pattern|Wrong/i.test(tbl.headers[c])) {
          antiCols.push(c);
        }
      }
      if (antiCols.length === 0) continue;
      for (const row of tbl.dataRows) {
        for (const c of antiCols) {
          if (c < row.cells.length) {
            ranges.push([row.cells[c].charStart, row.cells[c].charEnd]);
          }
        }
      }
    }
  }
  return ranges;
}

function countExampleEnglishWords(exampleRaw) {
  const withoutCoords = String(exampleRaw || '')
    .replace(/\[(?:P\d+|p\.?\s*\d+|paper-\d+|Ex-?\d+|#\d+)[^\]]*\]/gi, ' ')
    .replace(/`+/g, ' ');
  const stripped = trimEdgeCharsLinear(withoutCoords, /[\s"'“”‘’]/);
  const matches = stripped.match(/[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*/g);
  return matches ? matches.length : 0;
}

function detectBareNumbersInSkeleton(skeletonWithoutSlots) {
  const s = String(skeletonWithoutSlots || '');
  for (const m of s.matchAll(/[+-]?\d+(?:\.\d+)?/g)) {
    const start = m.index;
    if (start > 0 && /[A-Za-z0-9.+-]/.test(s[start - 1])) continue;
    const tok = m[0];
    const end = start + tok.length;
    const tail = s.slice(end, end + 16);
    const unitM = /^[ \t]*(%|pp\b|x\b)/i.exec(tail);
    if (unitM) return tok + unitM[0];
    if (tok.includes('.')) {
      const unsigned = tok[0] === '+' || tok[0] === '-' ? tok.slice(1) : tok;
      if (end >= s.length || !/[A-Za-z0-9_]/.test(s[end])) return unsigned;
    }
  }
  const pm = /\bp[ \t]*[<=>≤≥][ \t]*0\.\d+\b/i.exec(s);
  return pm ? pm[0] : null;
}

export function styleLint({
  cwd = process.cwd(),
  styleDir = 'work/02-style/output',
  processDir = 'work/02-style/process',
  exemplarsDir = 'work/01-exemplars/parsed',
  userDirs = ['src', 'results', 'inputs/notes'],
  mode = 'full',
} = {}) {
  if (!cwd || typeof cwd !== 'string') throw usageError('style-lint: --cwd is required');
  const root = path.resolve(cwd);
  if (hasWindowsAdsStream(cwd, root)) throw usageError('style-lint: NTFS alternate data stream paths are rejected');
  if (!fs.existsSync(root)) throw usageError(`style-lint: --cwd not found "${cwd}"`);

  const normMode = String(mode || 'full').trim().toLowerCase();
  if (normMode !== 'full' && normMode !== 'standalone') {
    throw usageError(`style-lint: --mode must be "full" or "standalone" (got "${mode}")`);
  }

  const styleDirAbs = resolveInsideWorkspace(styleDir || 'work/02-style/output', root, '--style-dir', { mustExist: true });
  const styleDirInfo = inspectSafeSourcePath(styleDirAbs, root, '--style-dir');
  if (!styleDirInfo.isDir) throw usageError('style-lint: --style-dir must be a directory');

  const processDirAbs = resolveInsideWorkspace(processDir || 'work/02-style/process', root, '--process-dir');
  if (processDirAbs && fs.existsSync(processDirAbs)) {
    inspectSafeSourcePath(processDirAbs, root, '--process-dir');
  }

  const exemplarsDirAbs = resolveInsideWorkspace(exemplarsDir || 'work/01-exemplars/parsed', root, '--exemplars-dir');
  if (exemplarsDirAbs && fs.existsSync(exemplarsDirAbs)) {
    inspectSafeSourcePath(exemplarsDirAbs, root, '--exemplars-dir');
  }

  const structureViolations = [];
  const delexicalizationViolations = [];
  const ngramOverlaps = [];
  const exampleLengthViolations = [];
  const fabricatedTerms = [];
  const userAssetCollisions = [];
  const suspectedMissedTerms = [];
  const purityViolations = [];
  const glossaryViolations = [];
  const errors = [];
  const warnings = [];

  const pushStruct = (file, line, rule, message) => {
    structureViolations.push({ file, line, rule, message });
    errors.push(`${file}:${line} [${rule}]: ${message}`);
  };
  const pushDelex = (file, line, rule, match, message) => {
    delexicalizationViolations.push({ file, line, rule, match: String(match || '').slice(0, 140), message });
    errors.push(`${file}:${line} [${rule}]: ${message}`);
  };
  const pushPurity = (file, line, rule, match, message) => {
    purityViolations.push({ file, line, rule, match: String(match || '').slice(0, 140), message });
    errors.push(`${file}:${line} [${rule}]: ${message}`);
  };
  const pushGlossary = (file, line, rule, match, message) => {
    glossaryViolations.push({ file, line, rule, match: String(match || '').slice(0, 140), message });
    errors.push(`${file}:${line} [${rule}]: ${message}`);
  };

  // -------------------------------------------------------------------------------------------
  // S1: Structure & Process Completeness
  // -------------------------------------------------------------------------------------------
  const writingStdAbs = path.join(styleDirAbs, 'writing-standard.md');
  const glossaryAbs = path.join(styleDirAbs, 'terminology-glossary.json');
  const quarantineAbs = path.join(styleDirAbs, 'quarantine-blacklist.json');
  const sectionsAbs = path.join(styleDirAbs, 'sections');
  const crossCheckAbs = path.join(sectionsAbs, 'std-cross-check.md');

  const readNonEmptyStyleFile = (abs, ruleLabel) => {
    const rel = relPosix(root, abs);
    if (!fs.existsSync(abs)) {
      pushStruct(rel, 1, 'S1_missing_required_file', `Missing required ${ruleLabel} at "${rel}"`);
      return null;
    }
    const info = inspectSafeSourcePath(abs, root, '--style-dir');
    if (!info.isFile || fs.statSync(info.realPath).size === 0) {
      pushStruct(rel, 1, 'S1_empty_required_file', `Required ${ruleLabel} "${rel}" is empty`);
      return null;
    }
    return { abs, realPath: info.realPath, rel, text: readText(info.realPath).replace(/\r\n?/g, '\n') };
  };

  const writingStdDoc = readNonEmptyStyleFile(writingStdAbs, 'writing-standard.md');
  const glossaryDoc = readNonEmptyStyleFile(glossaryAbs, 'terminology-glossary.json');
  const quarantineDoc = readNonEmptyStyleFile(quarantineAbs, 'quarantine-blacklist.json');
  const crossCheckDoc = readNonEmptyStyleFile(crossCheckAbs, 'sections/std-cross-check.md');

  const glossaryObj = glossaryDoc
    ? (() => {
        try {
          return JSON.parse(glossaryDoc.text);
        } catch {
          return null;
        }
      })()
    : null;
  if (glossaryDoc && !isPlainObject(glossaryObj)) {
    pushStruct(glossaryDoc.rel, 1, 'S1_invalid_json', 'terminology-glossary.json must be a valid JSON object');
  }
  const quarantineObj = quarantineDoc
    ? (() => {
        try {
          return JSON.parse(quarantineDoc.text);
        } catch {
          return null;
        }
      })()
    : null;
  if (quarantineDoc && !isPlainObject(quarantineObj)) {
    pushStruct(quarantineDoc.rel, 1, 'S1_invalid_json', 'quarantine-blacklist.json must be a valid JSON object');
  }

  if (crossCheckDoc) {
    const ccTables = parseMarkdownPipeTablesWithSpans(crossCheckDoc.text);
    const has4ColTable = ccTables.some((t) => t.colCount >= 4 && t.dataRows.length >= 1);
    if (!has4ColTable) {
      pushStruct(
        crossCheckDoc.rel,
        1,
        'S1_cross_check_four_col_table',
        'sections/std-cross-check.md must contain a >= 4-column cross-section alignment Markdown table with at least 1 data row'
      );
    }
  }

  const chapterDocs = [];
  if (fs.existsSync(sectionsAbs)) {
    const secFiles = walkSafeSourceFiles(sectionsAbs, root, '--style-dir', 2).filter((e) =>
      /^std-(?!cross-check\.md$)[a-z0-9-]+\.md$/i.test(e.name)
    );
    for (const sf of secFiles) {
      if (fs.statSync(sf.realPath).size === 0) {
        pushStruct(relPosix(root, sf.abs), 1, 'S1_empty_chapter_standard', `Chapter standard "${sf.name}" is empty`);
        continue;
      }
      const txt = readText(sf.realPath).replace(/\r\n?/g, '\n');
      chapterDocs.push({
        name: sf.name,
        abs: sf.abs,
        realPath: sf.realPath,
        rel: relPosix(root, sf.abs),
        text: txt,
        cols: parseNumberedStyleColumns(txt),
      });
    }
  }
  if (chapterDocs.length === 0) {
    pushStruct(
      relPosix(root, sectionsAbs),
      1,
      'S1_missing_chapter_standards',
      'At least 1 non-empty chapter standard matching "sections/std-*.md" (excluding std-cross-check.md) is required'
    );
  }

  for (const cd of chapterDocs) {
    if (!/\bOPTIONAL_REFERENCE_ONLY\b/.test(cd.text)) {
      pushStruct(
        cd.rel,
        1,
        'S1_missing_optional_reference_declaration',
        `Chapter standard "${cd.name}" must declare OPTIONAL_REFERENCE_ONLY at the top to prevent mechanical template filling`
      );
    }
    for (let col = 0; col <= 7; col++) {
      const colRec = cd.cols.get(col);
      if (!colRec) {
        pushStruct(cd.rel, 1, 'S1_missing_numbered_column', `Chapter standard "${cd.name}" is missing required "## ${col}." numbered column`);
      } else if (colRec.cleanBody.length < 4) {
        pushStruct(cd.rel, colRec.line, 'S1_empty_numbered_column', `Column "## ${col}." in "${cd.name}" has empty body content`);
      }
    }
  }

  // Process step-complete.json verification
  const stepCompleteAbs = processDirAbs ? path.join(processDirAbs, 'step-complete.json') : null;
  const stepCompleteRel = stepCompleteAbs ? relPosix(root, stepCompleteAbs) : 'work/02-style/process/step-complete.json';
  if (!stepCompleteAbs || !fs.existsSync(stepCompleteAbs)) {
    pushStruct(stepCompleteRel, 1, 'S1_missing_step_complete', `Missing process verification ledger "${stepCompleteRel}"`);
  } else {
    const scInfo = inspectSafeSourcePath(stepCompleteAbs, root, '--process-dir');
    const scObj = readJsonSafe(scInfo.realPath);
    if (!isPlainObject(scObj)) {
      pushStruct(stepCompleteRel, 1, 'S1_invalid_step_complete', `"${stepCompleteRel}" must be a valid JSON object`);
    } else {
      if (scObj.status !== 'completed') {
        pushStruct(stepCompleteRel, 1, 'S1_step_not_completed', `"${stepCompleteRel}" status must equal "completed" (got "${scObj.status ?? ''}")`);
      }
      const checksObj = scObj.checks;
      if (!isPlainObject(checksObj)) {
        pushStruct(stepCompleteRel, 1, 'S1_missing_process_checks', `"${stepCompleteRel}" is missing required "checks" object`);
      } else {
        for (const ck of REQUIRED_PROCESS_CHECK_KEYS) {
          const val = safeOwnGet(checksObj, ck);
          if (typeof val !== 'string' || val.trim().length < 10) {
            pushStruct(
              stepCompleteRel,
              1,
              'S1_substantive_process_check_required',
              `"${stepCompleteRel}" checks.${ck} must be a non-empty substantive string (>= 10 chars, booleans/empty strings rejected)`
            );
          }
        }
      }
    }
  }

  // Load quarantine terms for S2 & S4
  const rawForbiddenList = Array.isArray(quarantineObj?.forbidden_terms) ? quarantineObj.forbidden_terms : [];
  const forbiddenEntries = rawForbiddenList
    .map((item) => {
      if (typeof item === 'string') return { term: item.trim(), sourceExemplar: '' };
      if (isPlainObject(item) && typeof item.term === 'string') {
        return { term: item.term.trim(), sourceExemplar: typeof item.source_exemplar === 'string' ? item.source_exemplar.trim() : '' };
      }
      return null;
    })
    .filter((x) => x && x.term.length >= 2);
  const allowedStandardPhrases = Array.isArray(quarantineObj?.allowed_standard_phrases) ? quarantineObj.allowed_standard_phrases : [];

  // -------------------------------------------------------------------------------------------
  // S2 & S3 Prep: Validate [SLOT] skeletons, dual-track columns & <= 35-word coordinated examples
  // -------------------------------------------------------------------------------------------
  const checkSkeletonRow = ({ skeletonRaw, conditionRaw, exampleRaw, hasExampleColumn, fileRel, line, exampleSpan = null, exemptSpansOut = null }) => {
    const skClean = trimEdgeCharsLinear(String(skeletonRaw || '').trim(), /`/);
    if (!skClean || /^(?:-|—|N\/A|无|不适用)$/i.test(skClean)) return;

    if (!/\[[A-Z][A-Z0-9_]{1,30}\]/.test(skClean)) {
      pushDelex(fileRel, line, 'S2_missing_slot_placeholder', skClean, 'Sentence skeleton must include at least one uppercase [SLOT] placeholder');
    }
    if (/\b(?:TODO|FIXME|TBD|xxx)\b|\?\?\?/i.test(skClean)) {
      pushDelex(fileRel, line, 'S2_unfinished_placeholder', skClean, 'Skeleton contains unfinished TODO/FIXME/TBD/xxx/??? placeholder');
    }

    const withoutSlots = skClean.replace(SLOT_PLACEHOLDER_RE, ' ');
    const bareNumHit = detectBareNumbersInSkeleton(withoutSlots);
    if (bareNumHit) {
      pushDelex(
        fileRel,
        line,
        'S2_bare_number_in_skeleton',
        bareNumHit,
        `Skeleton contains bare experimental number "${bareNumHit}"; replace concrete metrics/gains/p-values with semantic [SLOT] tokens`
      );
    }

    for (const fe of forbiddenEntries) {
      if (cachedPhraseRegex(fe.term, 'gi').test(withoutSlots)) {
        pushDelex(
          fileRel,
          line,
          'S2_quarantine_term_in_skeleton',
          fe.term,
          `Skeleton leaks quarantined exemplar-private term "${fe.term}"`
        );
      }
    }

    if (EXAMPLE_COORDINATE_RE.test(skClean)) {
      pushDelex(
        fileRel,
        line,
        'S2_example_mixed_in_skeleton',
        skClean,
        'Provenance coordinate / verbatim example must reside in a separate Example column, never mixed into the [SLOT] skeleton column'
      );
    }

    const condClean = String(conditionRaw || '').replace(/[`*_]/g, '').trim();
    if (!condClean || condClean.length < 8 || /^(?:-|—|N\/A|TBD|无)$/i.test(condClean)) {
      pushDelex(
        fileRel,
        line,
        'S2_missing_scenario_condition',
        condClean || '(empty)',
        'Every [SLOT] skeleton must bind a non-empty usage scenario & validity condition (>= 8 chars)'
      );
    }

    if (!hasExampleColumn) {
      pushDelex(
        fileRel,
        line,
        'S2_missing_example_column',
        skClean,
        'Column 4 skeleton table must isolate verbatim short examples in a dedicated Example column'
      );
      return;
    }

    const exClean = String(exampleRaw || '').trim();
    if (exClean && !/^(?:-|—|N\/A|无|none)$/i.test(exClean)) {
      const hasCoord = EXAMPLE_COORDINATE_RE.test(exClean);
      if (!hasCoord) {
        pushDelex(
          fileRel,
          line,
          'S2_example_missing_coordinate',
          exClean,
          'Short verbatim example must carry a source coordinate tag such as [P1 §3.2 ¶1] or [paper-01 p.4]'
        );
      }
      const exWords = countExampleEnglishWords(exClean);
      if (exWords > 35) {
        exampleLengthViolations.push({
          file: fileRel,
          line,
          wordCount: exWords,
          maxWords: 35,
          excerpt: exClean.slice(0, 160),
        });
        errors.push(`${fileRel}:${line} [S3_example_exceeds_35_words]: Short example has ${exWords} English words (hard limit <= 35 words)`);
      } else if (hasCoord && exampleSpan && exemptSpansOut) {
        exemptSpansOut.push(exampleSpan);
      }
    }
  };

  // Validate phrase_skeletons[] in terminology-glossary.json
  const glossaryPhraseSkeletons = Array.isArray(glossaryObj?.phrase_skeletons) ? glossaryObj.phrase_skeletons : [];
  for (let idx = 0; idx < glossaryPhraseSkeletons.length; idx++) {
    const sk = glossaryPhraseSkeletons[idx];
    if (!isPlainObject(sk)) continue;
    const skPattern = sk.pattern || sk.skeleton || '';
    const skCond = sk.scenario_or_condition || sk.conditions || sk.when_to_use || sk.scenario || sk.usage_condition || '';
    const skEx = sk.example || sk.short_example || sk.reference_example || '';
    checkSkeletonRow({
      skeletonRaw: skPattern,
      conditionRaw: skCond,
      exampleRaw: skEx,
      hasExampleColumn: true,
      fileRel: glossaryDoc ? glossaryDoc.rel : 'work/02-style/output/terminology-glossary.json',
      line: idx + 1,
    });
  }

  // Validate Column 4 in every chapter standard sections/std-*.md
  const chapterExemptExampleSpans = new Map(); // cd.rel -> [[start, end], ...]
  for (const cd of chapterDocs) {
    const exemptSpans = [];
    chapterExemptExampleSpans.set(cd.rel, exemptSpans);
    const col4 = cd.cols.get(4);
    if (!col4) continue;

    const col4Slice = cd.text.slice(col4.bodyStart, col4.endChar);
    const col4Tables = parseMarkdownPipeTablesWithSpans(col4Slice);
    const col4LineOf = buildLineIndex(cd.text);

    if (col4Tables.length === 0) {
      const isExplicitlyNA = /^(?:不适用|N\/A|Not\s+applicable)\b/i.test(col4.cleanBody);
      if (!isExplicitlyNA) {
        pushDelex(
          cd.rel,
          col4.line,
          'S2_missing_dual_track_table',
          '## 4.',
          'Column 4 must present [SLOT] skeletons, usage conditions, and <=35-word provenance examples in a multi-column Markdown table (or state N/A for Title)'
        );
      }
      continue;
    }

    for (const tbl of col4Tables) {
      let skCol = tbl.headers.findIndex((h) => /skeleton|template|pattern|句式|骨架|模板/i.test(h));
      const condCol = tbl.headers.findIndex((h) => /scenario|condition|when|context|boundar|使用场景|成立条件|适用|场景|条件/i.test(h));
      const exCol = tbl.headers.findIndex((h) => /example|excerpt|provenance|quote|source|例证|原句|原文|示例|溯源|参考例/i.test(h));

      if (skCol < 0) {
        // Fallback: detect column containing [SLOT] tokens
        for (let c = 0; c < tbl.colCount; c++) {
          if (tbl.dataRows.some((r) => c < r.cells.length && /\[[A-Z][A-Z0-9_]{1,30}\]/.test(r.cells[c].text))) {
            skCol = c;
            break;
          }
        }
      }
      if (skCol < 0) continue;

      for (const row of tbl.dataRows) {
        const skCell = row.cells[skCol];
        if (!skCell) continue;
        const absCharPos = col4.bodyStart + skCell.charStart - 0;
        const exactLine = col4LineOf(absCharPos);
        const condCell = condCol >= 0 && condCol < row.cells.length ? row.cells[condCol] : null;
        const exCell = exCol >= 0 && exCol < row.cells.length ? row.cells[exCol] : null;
        const exSpan = exCell ? [col4.bodyStart + exCell.charStart, col4.bodyStart + exCell.charEnd] : null;

        checkSkeletonRow({
          skeletonRaw: skCell.text,
          conditionRaw: condCell ? condCell.text : '',
          exampleRaw: exCell ? exCell.text : '',
          hasExampleColumn: exCol >= 0,
          fileRel: cd.rel,
          line: exactLine,
          exampleSpan: exSpan,
          exemptSpansOut: exemptSpans,
        });
      }
    }
  }

  // -------------------------------------------------------------------------------------------
  // S3 & S4: Primary Exemplar Index, Slot-Aware 10-gram Scan & Quarantine Audit
  // -------------------------------------------------------------------------------------------
  const primaryExemplars = [];
  if (exemplarsDirAbs && fs.existsSync(exemplarsDirAbs)) {
    const topNames = fs
      .readdirSync(exemplarsDirAbs)
      .filter((n) => /\.md$/i.test(n) && !/^readme\.md$/i.test(n) && !/\.tmp\.\d+\./.test(n))
      .sort((a, b) => a.localeCompare(b));
    for (const name of topNames) {
      const abs = path.join(exemplarsDirAbs, name);
      const info = inspectSafeSourcePath(abs, root, '--exemplars-dir');
      if (info.isFile) {
        primaryExemplars.push({
          name,
          stem: path.basename(name, path.extname(name)),
          abs,
          realPath: info.realPath,
          rel: relPosix(root, abs),
          text: readText(info.realPath).replace(/\r\n?/g, '\n'),
        });
      }
    }
  }

  if (primaryExemplars.length > 0) {
    const exIndex = buildExemplarIndex(
      primaryExemplars,
      allowedStandardPhrases,
      root
    );

    const runSlotAwareNgramOnDoc = (docRel, rawText, extraBlankRanges = []) => {
      const masked = applyBlankRanges(rawText, [
        ...collectMarkdownFenceAndExemptRanges(rawText),
        ...extraBlankRanges,
      ]);
      const slotBroken = masked.replace(SLOT_PLACEHOLDER_RE, ` ${BREAK_TOKEN} `);
      const prose = mdToProse(slotBroken);
      const hits = findNgramOverlaps(prose, buildLineIndex(prose), docRel, exIndex);
      for (const h of hits) {
        ngramOverlaps.push(h);
        errors.push(
          `${h.file}:${h.line} [S3_ngram_overlap]: ${h.words ? `${h.words}-word` : `${h.chars}-char`} verbatim overlap with exemplar ${h.exemplar}: "${h.excerpt}"`
        );
      }
    };

    if (writingStdDoc) runSlotAwareNgramOnDoc(writingStdDoc.rel, writingStdDoc.text);
    if (crossCheckDoc) runSlotAwareNgramOnDoc(crossCheckDoc.rel, crossCheckDoc.text);
    for (const cd of chapterDocs) {
      runSlotAwareNgramOnDoc(cd.rel, cd.text, chapterExemptExampleSpans.get(cd.rel) || []);
    }
    if (glossaryPhraseSkeletons.length > 0 && glossaryDoc) {
      const skJoined = glossaryPhraseSkeletons
        .map((s) => (isPlainObject(s) ? String(s.pattern || s.skeleton || '') : ''))
        .join('\n')
        .replace(SLOT_PLACEHOLDER_RE, ` ${BREAK_TOKEN} `);
      const skHits = findNgramOverlaps(skJoined, buildLineIndex(skJoined), glossaryDoc.rel, exIndex);
      for (const h of skHits) {
        ngramOverlaps.push(h);
        errors.push(`${h.file}:${h.line} [S3_ngram_overlap]: skeleton verbatim overlap with ${h.exemplar}: "${h.excerpt}"`);
      }
    }

    // S4a: Verify every forbidden_term literally exists in the exemplar .md corpus
    for (const fe of forbiddenEntries) {
      const needle = fe.term.toLowerCase();
      const targetDocs = fe.sourceExemplar
        ? primaryExemplars.filter(
            (pe) =>
              pe.stem.toLowerCase() === fe.sourceExemplar.toLowerCase() ||
              pe.name.toLowerCase() === fe.sourceExemplar.toLowerCase()
          )
        : primaryExemplars;
      const pool = targetDocs.length > 0 ? targetDocs : primaryExemplars;
      const existsInCorpus = pool.some((pe) => pe.text.toLowerCase().includes(needle));
      if (!existsInCorpus) {
        const qRel = quarantineDoc ? quarantineDoc.rel : 'work/02-style/output/quarantine-blacklist.json';
        fabricatedTerms.push({
          term: fe.term,
          sourceExemplar: fe.sourceExemplar || null,
          kind: 'fabricated_quarantine_term',
        });
        errors.push(
          `${qRel}:1 [S4_fabricated_quarantine_term]: Quarantined term "${fe.term}" does not appear literally in exemplar Markdown (${pool.map((x) => x.name).join(', ')})`
        );
      }
    }
  }

  // S4b: User-asset zero-collateral check (active ONLY in mode === 'full')
  const userTextCorpus = [];
  if (normMode === 'full') {
    const dirList = Array.isArray(userDirs)
      ? userDirs
      : String(userDirs || '')
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
    for (const ud of dirList) {
      const udAbs = resolveInsideWorkspace(ud, root, '--user-dirs');
      if (!udAbs || !fs.existsSync(udAbs)) continue;
      let udFiles = [];
      try {
        const info = inspectSafeSourcePath(udAbs, root, '--user-dirs');
        if (info.isFile) udFiles = [{ abs: udAbs, realPath: info.realPath }];
        else if (info.isDir) {
          udFiles = walkSafeSourceFiles(udAbs, root, '--user-dirs', 6).filter((e) =>
            /\.(?:py|js|ts|mjs|cjs|c|cpp|h|hpp|rs|go|java|sh|md|txt|json|yaml|yml|csv|tex)$/i.test(e.name)
          );
        }
      } catch {
        continue;
      }
      for (const uf of udFiles) {
        try {
          const st = fs.statSync(uf.realPath);
          if (st.size > 2 * 1024 * 1024) continue;
          userTextCorpus.push({
            rel: relPosix(root, uf.abs),
            text: readText(uf.realPath).replace(/\r\n?/g, '\n'),
          });
        } catch {
          /* ignore unreadable file */
        }
      }
    }

    for (const fe of forbiddenEntries) {
      const re = cachedPhraseRegex(fe.term, 'gi');
      for (const uf of userTextCorpus) {
        const m = re.exec(uf.text);
        if (m) {
          const ln = buildLineIndex(uf.text)(m.index);
          userAssetCollisions.push({
            term: fe.term,
            userFile: uf.rel,
            line: ln,
            kind: 'quarantine_blocks_user_asset',
          });
          errors.push(
            `${uf.rel}:${ln} [S4_quarantine_blocks_user_asset]: Quarantined term "${fe.term}" collides with user's own project asset "${uf.rel}"`
          );
          break;
        }
      }
    }
  }

  // S4c: Missed exemplar private term probe (advisory warning)
  const forbiddenLowerSet = new Set(forbiddenEntries.map((x) => x.term.toLowerCase()));
  const seenSuspected = new Set();
  for (const pe of primaryExemplars) {
    const cands = [];
    const titleHead = pe.text.slice(0, 2000);
    for (const tm of titleHead.matchAll(/^[ \t]*#[ \t]+([A-Z][A-Za-z0-9-]{2,24})[ \t]*:/gm)) {
      cands.push({ term: tm[1], reason: 'title_colon_prefix' });
    }
    for (const bm of pe.text.matchAll(
      /\bwe[ \t\n]+(?:propose|introduce|present|dub|term|call)[ \t\n]+(?:a[ \t\n]+|an[ \t\n]+|the[ \t\n]+|our[ \t\n]+)?(?:novel[ \t\n]+|new[ \t\n]+)?([A-Z][A-Za-z0-9-]{2,24})\b/g
    )) {
      cands.push({ term: bm[1], reason: 'we_propose_clause' });
    }
    for (const c of cands) {
      const low = c.term.toLowerCase();
      const up = c.term.toUpperCase();
      if (seenSuspected.has(low) || forbiddenLowerSet.has(low)) continue;
      if (COMMON_ACRONYM_ALLOWLIST.has(up) || GENERIC_MISSED_TERM_IGNORE.has(up)) continue;
      if (!/[A-Z].*[A-Z0-9-]|[a-z][A-Z]/.test(c.term) && c.reason !== 'title_colon_prefix') continue;
      if (normMode === 'full' && userTextCorpus.some((u) => cachedPhraseRegex(c.term, 'gi').test(u.text))) continue;
      seenSuspected.add(low);
      suspectedMissedTerms.push({ term: c.term, sourceExemplar: pe.stem, cue: c.reason });
      warnings.push(
        `${pe.rel}: suspected exemplar-private term "${c.term}" (${c.reason}) is not listed in quarantine-blacklist.json`
      );
    }
  }

  // -------------------------------------------------------------------------------------------
  // S5: Scope-Aware Main MD Purity (auto-exempts Col 7 / Section 7 anti-patterns & code fences)
  // -------------------------------------------------------------------------------------------
  const styleMdDocs = [
    ...(writingStdDoc ? [{ ...writingStdDoc, isChapter: false }] : []),
    ...(crossCheckDoc ? [{ ...crossCheckDoc, isChapter: false }] : []),
    ...chapterDocs.map((cd) => ({ ...cd, isChapter: true })),
  ];

  for (const doc of styleMdDocs) {
    const lineOf = buildLineIndex(doc.text);
    const exemptRanges = [
      ...collectMarkdownFenceAndExemptRanges(doc.text),
      ...collectSection7AntiPatternRanges(doc.text, doc.isChapter, doc.cols || null),
      ...(chapterExemptExampleSpans.get(doc.rel) || []),
    ];
    const positiveView = applyBlankRanges(doc.text, exemptRanges);

    // 1. AI_SLOP_PHRASES + blocking D1-D5 phrases in Columns 0-6
    for (const h of findPhrases(positiveView, AI_SLOP_PHRASES, lineOf)) {
      pushPurity(doc.rel, h.line, 'S5_ai_slop_in_positive_rules', h.match, `AI-slop phrase "${h.phrase}" found inside positive rules (Columns 0–6)`);
    }
    for (const [re, label] of [
      [D1_RE, 'D1_report_tone'],
      [D2_RE, 'D2_code_audit_tone'],
      [D3_ERR_RE, 'D3_prompt_disclaimer_tone'],
      [D5_ERR_RE, 'D5_ai_plastic_word'],
    ]) {
      re.lastIndex = 0;
      for (const m of positiveView.matchAll(re)) {
        const hitLine = lineOf(m.index);
        if (purityViolations.some((pv) => pv.file === doc.rel && pv.line === hitLine && pv.match.toLowerCase() === m[0].toLowerCase())) {
          continue;
        }
        pushPurity(doc.rel, hitLine, `S5_${label}`, m[0], `Forbidden ${label} phrase "${m[0].replace(/\s+/g, ' ')}" in positive rules (Columns 0–6)`);
      }
    }

    // 2. English prose M1 em-dash (excluding headings, OPTIONAL_REFERENCE_ONLY banner, inline code spans, and math)
    const noInlineCodeOrMath = applyBlankRanges(positiveView, [
      ...(positiveView.includes('`') ? collectInlineCodeSpanRangesLinear(positiveView) : []),
      ...[...positiveView.matchAll(/^[ \t]{0,3}#{1,6}[ \t]+[^\n]*$/gm)].map((m) => [m.index, m.index + m[0].length]),
      ...(positiveView.includes('OPTIONAL_REFERENCE_ONLY')
        ? [...positiveView.matchAll(/^[ \t]*>[^\n]*\bOPTIONAL_REFERENCE_ONLY\b[^\n]*$/gm)].map((m) => [m.index, m.index + m[0].length])
        : []),
      ...(positiveView.includes('$')
        ? [...positiveView.matchAll(/\$\$[\s\S]*?\$\$|(?<!\\)\$[^$\n]+?(?<!\\)\$/g)].map((m) => [m.index, m.index + m[0].length])
        : []),
    ]);
    if (noInlineCodeOrMath.includes('\u2014') || noInlineCodeOrMath.includes('---')) {
      for (const em of noInlineCodeOrMath.matchAll(/[A-Za-z][a-z,)][ \t]{0,4}(?:\u2014|---)[ \t]{0,4}[a-z]/g)) {
        pushPurity(
          doc.rel,
          lineOf(em.index),
          'S5_prose_em_dash',
          em[0],
          'Avoid M1 narrative em-dashes (— / ---) in positive English prose rules (Columns 0–6)'
        );
      }
    }

    // 3. Process log leakage in main clean style Markdown
    if (/step-complete|corpus-registry|OCR|WS-/i.test(noInlineCodeOrMath)) {
      for (const pm of noInlineCodeOrMath.matchAll(PROCESS_LOG_LEAK_RE)) {
        pushPurity(
          doc.rel,
          lineOf(pm.index),
          'S5_process_log_leak',
          pm[0],
          `Internal process-log artifact "${pm[0]}" leaked into clean style Markdown; keep process records inside work/02-style/process/`
        );
      }
    }

    // 4. Rigid sentence-count / forced paragraph-tail limitation mandates
    if (/每段|固定|段尾|paragraph/i.test(noInlineCodeOrMath)) {
      for (const rm of noInlineCodeOrMath.matchAll(RIGID_FORMULAIC_MANDATE_RE)) {
        pushPurity(
          doc.rel,
          lineOf(rm.index),
          'S5_rigid_formulaic_mandate',
          rm[0],
          `Rigid formulaic rule "${rm[0]}" is forbidden (never mandate fixed sentence counts per paragraph or forced paragraph-end limitations)`
        );
      }
    }
  }

  // -------------------------------------------------------------------------------------------
  // S6: Three-State Term Isolation & TERM-XX Stable ID Alignment
  // -------------------------------------------------------------------------------------------
  const definedTermIds = new Set();
  const seenCanonicals = new Set();
  const glRel = glossaryDoc ? glossaryDoc.rel : 'work/02-style/output/terminology-glossary.json';

  if (isPlainObject(glossaryObj)) {
    const prefList = Array.isArray(glossaryObj.preferred_terms) ? glossaryObj.preferred_terms : [];
    for (let i = 0; i < prefList.length; i++) {
      const pt = prefList[i];
      if (!isPlainObject(pt)) {
        pushGlossary(glRel, 1, 'S6_invalid_preferred_term', String(pt), `preferred_terms[${i}] must be an object`);
        continue;
      }
      const id = typeof pt.id === 'string' ? pt.id.trim() : '';
      const canon = typeof pt.canonical === 'string' ? pt.canonical.trim() : '';
      const status = typeof pt.status === 'string' ? pt.status.trim().toLowerCase() : 'verified';

      if (!/^TERM-\d{2,4}$/.test(id)) {
        pushGlossary(
          glRel,
          1,
          'S6_missing_or_invalid_term_id',
          id || canon || `preferred_terms[${i}]`,
          `preferred_terms[${i}] ("${canon || '?'}") must declare a stable id matching /^TERM-\\d{2,4}$/ (got "${id || 'missing'}")`
        );
      } else if (definedTermIds.has(id)) {
        pushGlossary(glRel, 1, 'S6_duplicate_term_id', id, `Duplicate TERM ID "${id}" in terminology-glossary.json`);
      } else {
        definedTermIds.add(id);
      }

      if (!canon) {
        pushGlossary(glRel, 1, 'S6_empty_canonical_term', id || `preferred_terms[${i}]`, `preferred_terms[${i}] is missing non-empty "canonical"`);
      } else {
        const cLow = canon.toLowerCase();
        if (seenCanonicals.has(cLow)) {
          pushGlossary(glRel, 1, 'S6_duplicate_canonical_term', canon, `Duplicate canonical term "${canon}" in preferred_terms`);
        } else {
          seenCanonicals.add(cLow);
        }
      }

      if (status === 'pending' || status === 'rejected') {
        pushGlossary(
          glRel,
          1,
          'S6_pending_or_rejected_in_preferred',
          `${id || canon} (status=${status})`,
          `Term "${canon || id}" has status="${status}" and must be isolated in pending_or_rejected_terms[], never mixed into preferred_terms[]`
        );
      }
    }

    // Also register optional TERM-XX IDs on project_method_terms / method_terms while checking collisions
    const mTerms = Array.isArray(glossaryObj.project_method_terms)
      ? glossaryObj.project_method_terms
      : Array.isArray(glossaryObj.method_terms)
        ? glossaryObj.method_terms
        : [];
    for (const mt of mTerms) {
      if (!isPlainObject(mt) || typeof mt.id !== 'string' || !mt.id.trim()) continue;
      const mid = mt.id.trim();
      if (!/^TERM-\d{2,4}$/.test(mid)) {
        pushGlossary(glRel, 1, 'S6_missing_or_invalid_term_id', mid, `Method term id "${mid}" must match /^TERM-\\d{2,4}$/`);
      } else if (definedTermIds.has(mid)) {
        pushGlossary(glRel, 1, 'S6_duplicate_term_id', mid, `Duplicate TERM ID "${mid}" across preferred_terms and project_method_terms`);
      } else {
        definedTermIds.add(mid);
      }
    }

    if (glossaryObj.pending_or_rejected_terms !== undefined) {
      if (!Array.isArray(glossaryObj.pending_or_rejected_terms)) {
        pushGlossary(glRel, 1, 'S6_invalid_pending_or_rejected_list', 'pending_or_rejected_terms', 'pending_or_rejected_terms must be an array');
      } else {
        for (let i = 0; i < glossaryObj.pending_or_rejected_terms.length; i++) {
          const item = glossaryObj.pending_or_rejected_terms[i];
          if (!isPlainObject(item)) {
            pushGlossary(glRel, 1, 'S6_invalid_pending_or_rejected_entry', String(item), `pending_or_rejected_terms[${i}] must be an object`);
            continue;
          }
          const st = typeof item.status === 'string' ? item.status.trim().toLowerCase() : '';
          const reason = String(item.usage_restriction || item.rejection_reason || '').trim();
          const tLabel = item.term || item.canonical || item.id || `entry[${i}]`;
          if (st !== 'pending' && st !== 'rejected') {
            pushGlossary(
              glRel,
              1,
              'S6_invalid_pending_or_rejected_status',
              `${tLabel} (${st || 'missing'})`,
              `pending_or_rejected_terms[${i}] ("${tLabel}") must specify status: "pending" | "rejected"`
            );
          }
          if (reason.length < 4) {
            pushGlossary(
              glRel,
              1,
              'S6_missing_restriction_or_rejection_reason',
              tLabel,
              `pending_or_rejected_terms[${i}] ("${tLabel}") must include non-empty usage_restriction or rejection_reason`
            );
          }
          if (typeof item.id === 'string' && item.id.trim()) {
            const pid = item.id.trim();
            if (definedTermIds.has(pid)) {
              pushGlossary(glRel, 1, 'S6_duplicate_term_id', pid, `Duplicate TERM ID "${pid}" in pending_or_rejected_terms`);
            } else if (st === 'pending' && /^TERM-\d{2,4}$/.test(pid)) {
              definedTermIds.add(pid);
            }
          }
        }
      }
    }
  }

  // Verify every TERM-\d{2,4} cited in writing-standard.md & sections/std-*.md exists in terminology-glossary.json
  for (const doc of styleMdDocs) {
    const masked = applyBlankRanges(doc.text, collectMarkdownFenceAndExemptRanges(doc.text));
    const lineOf = buildLineIndex(doc.text);
    for (const tm of masked.matchAll(/\b(TERM-\d{2,4})\b/g)) {
      const refId = tm[1];
      if (!definedTermIds.has(refId)) {
        pushGlossary(
          doc.rel,
          lineOf(tm.index),
          'S6_dangling_term_reference',
          refId,
          `Referenced term ID "${refId}" does not exist in verified terminology-glossary.json`
        );
      }
    }
  }

  return {
    ok: errors.length === 0,
    mode: normMode,
    styleDir: relPosix(root, styleDirAbs),
    processDir: processDirAbs ? relPosix(root, processDirAbs) : null,
    chapterStandardsScanned: chapterDocs.map((c) => c.rel),
    structureViolations,
    delexicalizationViolations,
    ngramOverlaps,
    exampleLengthViolations,
    quarantineAudit: {
      totalForbiddenTerms: forbiddenEntries.length,
      fabricatedTerms,
      userAssetCollisions,
      suspectedMissedTerms,
    },
    purityViolations,
    glossaryViolations,
    errors,
    warnings,
  };
}

// =============================================================================================
// Subcommands 14-17: Mode E (paper-revision) Deterministic Scoped Revision & Response-Letter Suite
// =============================================================================================

function inspectBufferEncodingAndEol(buf) {
  const hasBom = buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf;
  let crlfCount = 0;
  let lfOnlyCount = 0;
  for (let i = 0; i < buf.length; i++) {
    if (buf[i] === 0x0a) {
      if (i > 0 && buf[i - 1] === 0x0d) crlfCount++;
      else lfOnlyCount++;
    }
  }
  let eolStyle = 'NONE';
  if (crlfCount > 0 && lfOnlyCount === 0) eolStyle = 'CRLF';
  else if (lfOnlyCount > 0 && crlfCount === 0) eolStyle = 'LF';
  else if (crlfCount > 0 && lfOnlyCount > 0) eolStyle = crlfCount >= lfOnlyCount ? 'MIXED_CRLF' : 'MIXED_LF';
  return { hasBom, eolStyle };
}

function resolveReadOnlySourceEntry(rawPath, root, label, { allowExternalInput = false, expectDir = false, expectFile = false } = {}) {
  if (rawPath === undefined || rawPath === null || typeof rawPath !== 'string' || !rawPath.trim()) {
    throw usageError(`${label}: path is required`);
  }
  const s = rawPath.trim();
  if (s.includes('\0')) throw usageError(`${label}: NUL byte in path`);
  const reservedSeg = hasWindowsReservedSegment(s);
  if (reservedSeg) throw usageError(`${label}: Windows reserved device name "${reservedSeg}" is rejected ("${s}")`);
  const abs = path.resolve(root, s);
  if (hasWindowsAdsStream(s, abs)) throw usageError(`${label}: NTFS alternate data stream paths are rejected ("${s}")`);

  const lexInsideRoot = isInside(root, abs);
  if (!allowExternalInput && !lexInsideRoot) {
    throw usageError(`${label}: "${s}" resolves outside --cwd "${root}" (pass --allow-external-input for read-only external inputs)`);
  }

  let lst;
  try {
    lst = fs.lstatSync(abs);
  } catch {
    throw usageError(`${label}: not found "${s}"`);
  }
  let realPath = abs;
  let isDir = lst.isDirectory();
  let isFile = lst.isFile();
  if (lst.isSymbolicLink()) {
    try {
      realPath = fs.realpathSync.native ? fs.realpathSync.native(abs) : fs.realpathSync(abs);
    } catch {
      throw usageError(`${label}: dangling symbolic link rejected ("${s}")`);
    }
    if (!allowExternalInput && !isInside(root, realPath)) {
      throw usageError(`${label}: symbolic link escapes --cwd ("${s}")`);
    }
    const st = fs.statSync(realPath);
    isDir = st.isDirectory();
    isFile = st.isFile();
  } else {
    try {
      realPath = fs.realpathSync.native ? fs.realpathSync.native(abs) : fs.realpathSync(abs);
    } catch {
      realPath = abs;
    }
  }
  if (expectDir && !isDir) throw usageError(`${label}: expected a directory ("${s}")`);
  if (expectFile && !isFile) throw usageError(`${label}: expected a file ("${s}")`);
  const insideRoot = isInside(root, realPath);
  if (!allowExternalInput && !insideRoot) {
    throw usageError(`${label}: resolved path escapes --cwd "${root}"`);
  }
  return { abs, realPath, insideRoot, isDir, isFile };
}

function walkSafeReadOnlyTree(dirAbs, realRootBoundary, workspaceRoot, allowExternalInput, label, maxDepth = 12) {
  const visitedDirs = new Set();
  const files = [];

  const rec = (curAbs, curRel, depth) => {
    let lst;
    try {
      lst = fs.lstatSync(curAbs);
    } catch {
      throw usageError(`${label}: cannot stat "${curRel || curAbs}"`);
    }
    let realCur = curAbs;
    if (lst.isSymbolicLink()) {
      try {
        realCur = fs.realpathSync.native ? fs.realpathSync.native(curAbs) : fs.realpathSync(curAbs);
      } catch {
        throw usageError(`${label}: dangling symbolic link rejected ("${curRel || curAbs}")`);
      }
      if (!isInside(realRootBoundary, realCur) || (!allowExternalInput && !isInside(workspaceRoot, realCur))) {
        throw usageError(`${label}: symbolic link or NTFS junction escapes allowed source boundary ("${curRel || curAbs}")`);
      }
    } else {
      try {
        realCur = fs.realpathSync.native ? fs.realpathSync.native(curAbs) : fs.realpathSync(curAbs);
      } catch {
        realCur = curAbs;
      }
    }
    const visitKey = process.platform === 'win32' ? realCur.toLowerCase() : realCur;
    if (visitedDirs.has(visitKey) || depth > maxDepth) return;
    visitedDirs.add(visitKey);

    const entries = fs.readdirSync(curAbs).sort((a, b) => a.localeCompare(b));
    for (const name of entries) {
      if (name === '.git' || name === 'node_modules' || /\.tmp\.\d+\./.test(name)) continue;
      if (name.includes('\0') || WIN_RESERVED_DEVICE_SEG_RE.test(name) || name.includes(':')) {
        throw usageError(`${label}: unsafe filename segment "${name}" rejected`);
      }
      const childAbs = path.join(curAbs, name);
      const childRel = curRel ? `${curRel}/${name}` : name;
      let cLst;
      try {
        cLst = fs.lstatSync(childAbs);
      } catch {
        throw usageError(`${label}: cannot stat "${childRel}"`);
      }
      let childReal = childAbs;
      let cIsDir = cLst.isDirectory();
      let cIsFile = cLst.isFile();
      if (cLst.isSymbolicLink()) {
        try {
          childReal = fs.realpathSync.native ? fs.realpathSync.native(childAbs) : fs.realpathSync(childAbs);
        } catch {
          throw usageError(`${label}: dangling symbolic link rejected ("${childRel}")`);
        }
        if (!isInside(realRootBoundary, childReal) || (!allowExternalInput && !isInside(workspaceRoot, childReal))) {
          throw usageError(`${label}: symbolic link or NTFS junction escapes allowed source boundary ("${childRel}")`);
        }
        const cst = fs.statSync(childReal);
        cIsDir = cst.isDirectory();
        cIsFile = cst.isFile();
      } else {
        try {
          childReal = fs.realpathSync.native ? fs.realpathSync.native(childAbs) : fs.realpathSync(childAbs);
        } catch {
          childReal = childAbs;
        }
      }
      if (cIsDir) rec(childAbs, childRel, depth + 1);
      else if (cIsFile) files.push({ abs: childAbs, realPath: childReal, rel: childRel, name });
    }
  };
  rec(dirAbs, '', 0);
  return files;
}

function maybeWriteOutJson(outPath, root, resultObj) {
  if (!outPath) return;
  const outAbs = resolveInsideWorkspace(outPath, root, '--out');
  assertSafeOutputTarget(outAbs, path.dirname(outAbs), root, '--out');
  atomicWriteJson(outAbs, resultObj);
}

function extractLastJsonCodeBlockLinear(mdText) {
  const src = String(mdText || '');
  let lastBody = null;
  let pos = 0;
  while (pos < src.length) {
    const fenceIdx = src.indexOf('```', pos);
    if (fenceIdx < 0) break;
    const nlIdx = src.indexOf('\n', fenceIdx + 3);
    if (nlIdx < 0) break;
    const langTag = src.slice(fenceIdx + 3, nlIdx).trim().toLowerCase();
    const closeIdx = src.indexOf('```', nlIdx + 1);
    if (closeIdx < 0) break;
    if (langTag === 'json' || langTag === '') {
      const candidate = src.slice(nlIdx + 1, closeIdx).trim();
      if (candidate.startsWith('{')) lastBody = candidate;
    }
    pos = closeIdx + 3;
  }
  return lastBody;
}

function loadAndParseRevisionContract(contractSpec, root, label = '--contract') {
  const contractAbs = resolveInsideWorkspace(contractSpec, root, label, { mustExist: true });
  const cInfo = inspectSafeSourcePath(contractAbs, root, label);
  if (!cInfo.isFile) throw usageError(`${label}: expected a JSON or Markdown file`);
  const rawFileText = readText(cInfo.realPath);
  const trimmed = rawFileText.trim();
  const rawJsonText =
    trimmed.startsWith('{') || /\.json$/i.test(contractAbs)
      ? trimmed
      : extractLastJsonCodeBlockLinear(rawFileText);

  if (!rawJsonText) {
    return {
      contractAbs,
      rawJsonText: null,
      contractSha256: null,
      contract: null,
      parseError: `[CONTRACT_INVALID_JSON] No JSON contract object found in "${relPosix(root, contractAbs)}"`,
    };
  }
  const normalizedRaw = rawJsonText.replace(/\r\n?/g, '\n').trim();
  const contractSha256 = crypto.createHash('sha256').update(normalizedRaw, 'utf8').digest('hex');
  try {
    const parsed = JSON.parse(normalizedRaw);
    if (!isPlainObject(parsed)) {
      return {
        contractAbs,
        rawJsonText: normalizedRaw,
        contractSha256,
        contract: null,
        parseError: `[CONTRACT_INVALID_JSON] Contract root in "${relPosix(root, contractAbs)}" must be a JSON object`,
      };
    }
    return { contractAbs, rawJsonText: normalizedRaw, contractSha256, contract: parsed, parseError: null };
  } catch (err) {
    return {
      contractAbs,
      rawJsonText: normalizedRaw,
      contractSha256: null,
      contract: null,
      parseError: `[CONTRACT_INVALID_JSON] Failed to parse contract JSON in "${relPosix(root, contractAbs)}": ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

function normalizeContractRelPath(rawRel) {
  if (typeof rawRel !== 'string') return null;
  const s = rawRel.trim().replace(/\\/g, '/').replace(/^\.\//, '');
  if (!s || s.includes('\0') || s.startsWith('/') || /^[A-Za-z]:/.test(s) || s.includes(':')) return null;
  const segs = s.split('/');
  for (const seg of segs) {
    if (!seg || seg === '.' || seg === '..' || WIN_RESERVED_DEVICE_SEG_RE.test(seg) || FORBIDDEN_OBJECT_KEYS.has(seg)) {
      return null;
    }
  }
  return segs.join('/');
}

function skipBoundaryGapLinear(text, pos) {
  let k = pos;
  let spaces = 0;
  while (k < text.length && (text[k] === ' ' || text[k] === '\t') && spaces < 64) {
    k++;
    spaces++;
  }
  if (k < text.length && text[k] === '\n') {
    k++;
    spaces = 0;
    while (k < text.length && (text[k] === ' ' || text[k] === '\t') && spaces < 64) {
      k++;
      spaces++;
    }
  }
  return k;
}

function findAnchorSpansLinear(baseTexNorm, loc) {
  const aBefore = typeof loc?.anchorBefore === 'string' ? loc.anchorBefore.replace(/\r\n?/g, '\n') : '';
  const bExcerpt = typeof loc?.baselineExcerpt === 'string' ? loc.baselineExcerpt.replace(/\r\n?/g, '\n') : '';
  const aAfter = typeof loc?.anchorAfter === 'string' ? loc.anchorAfter.replace(/\r\n?/g, '\n') : '';

  // 1. Exact literal concatenation first
  const exactComposite = aBefore + bExcerpt + aAfter;
  if (exactComposite) {
    const exactSpans = [];
    let pos = 0;
    while (pos <= baseTexNorm.length - exactComposite.length) {
      const idx = baseTexNorm.indexOf(exactComposite, pos);
      if (idx < 0) break;
      exactSpans.push([idx, idx + exactComposite.length]);
      pos = idx + 1;
    }
    if (exactSpans.length > 0) return exactSpans;
  }

  // 2. Line/inline whitespace-tolerant boundary matching (handles spec JSON where line breaks between anchorBefore, baselineExcerpt, anchorAfter are implicit)
  const bTrim = aBefore.trim();
  const eTrim = bExcerpt.trim();
  const aTrim = aAfter.trim();
  if (!bTrim && !eTrim && !aTrim) return [];

  const spans = [];
  if (aBefore.length > 0) {
    let pos = 0;
    while (pos <= baseTexNorm.length - aBefore.length) {
      const idx = baseTexNorm.indexOf(aBefore, pos);
      if (idx < 0) break;
      let cur = idx + aBefore.length;
      let ok = true;
      if (bExcerpt.length > 0) {
        if (baseTexNorm.startsWith(bExcerpt, cur)) {
          cur += bExcerpt.length;
        } else {
          const g1 = skipBoundaryGapLinear(baseTexNorm, cur);
          if (baseTexNorm.startsWith(bExcerpt, g1)) cur = g1 + bExcerpt.length;
          else ok = false;
        }
      }
      if (ok && aAfter.length > 0) {
        if (baseTexNorm.startsWith(aAfter, cur)) {
          cur += aAfter.length;
        } else {
          const g2 = skipBoundaryGapLinear(baseTexNorm, cur);
          if (baseTexNorm.startsWith(aAfter, g2)) cur = g2 + aAfter.length;
          else ok = false;
        }
      }
      if (ok) spans.push([idx, cur]);
      pos = idx + 1;
    }
    return spans;
  }

  if (bExcerpt.length > 0) {
    let pos = 0;
    while (pos <= baseTexNorm.length - bExcerpt.length) {
      const idx = baseTexNorm.indexOf(bExcerpt, pos);
      if (idx < 0) break;
      let cur = idx + bExcerpt.length;
      let ok = true;
      if (aAfter.length > 0) {
        if (baseTexNorm.startsWith(aAfter, cur)) cur += aAfter.length;
        else {
          const g2 = skipBoundaryGapLinear(baseTexNorm, cur);
          if (baseTexNorm.startsWith(aAfter, g2)) cur = g2 + aAfter.length;
          else ok = false;
        }
      }
      if (ok) spans.push([idx, cur]);
      pos = idx + 1;
    }
    return spans;
  }

  let pos = 0;
  while (pos <= baseTexNorm.length - aAfter.length) {
    const idx = baseTexNorm.indexOf(aAfter, pos);
    if (idx < 0) break;
    spans.push([idx, idx + aAfter.length]);
    pos = idx + 1;
  }
  return spans;
}

function isSpineTexFile(relPath) {
  const base = path.posix.basename(String(relPath || ''));
  return /^(?:main|paper|manuscript|00[-_].*|.*(?:title|abstract|intro|introduction|conclu|conclusion|discussion).*)\.tex$/i.test(base);
}

export function validateRevisionContractV11(contract, snapshotDirAbs) {
  const errors = [];
  const warnings = [];
  if (!isPlainObject(contract)) {
    return { valid: false, errors: ['[CONTRACT_INVALID_JSON] Contract must be a plain object'], warnings };
  }
  if (contract.contractVersion !== '1.1' && contract.contractVersion !== '1.2') {
    errors.push(`[CONTRACT_VERSION_MISMATCH] Expected contractVersion === "1.1" or "1.2", got "${contract.contractVersion ?? ''}"`);
  }
  const reviewMode = contract.reviewMode;
  if (reviewMode !== 'normal' && reviewMode !== 'review') {
    errors.push(`[INVALID_REVIEW_MODE] reviewMode must be "normal" or "review", got "${reviewMode ?? ''}"`);
  }
  const scopeMode = contract.scopeMode ?? contract.revisionScopeMode ?? 'strict_explicit_only';
  if (scopeMode !== 'strict_explicit_only' && scopeMode !== 'full_user_requested') {
    errors.push(`[INVALID_SCOPE_MODE] scopeMode must be "strict_explicit_only" or "full_user_requested", got "${scopeMode ?? ''}"`);
  }
  if (
    contract.venueSource !== undefined &&
    contract.venueSource !== 'user-specified' &&
    contract.venueSource !== 'inherited' &&
    contract.venueSource !== 'field-reference'
  ) {
    errors.push(`[INVALID_VENUE_SOURCE] venueSource must be "user-specified", "inherited", or "field-reference" (got "${contract.venueSource}")`);
  }

  const allowedNewFilesSet = new Set();
  if (contract.allowedNewFiles !== undefined) {
    if (!Array.isArray(contract.allowedNewFiles)) {
      errors.push('[INVALID_ALLOWED_FILE_PATH] allowedNewFiles must be an array');
    } else {
      for (const rawNew of contract.allowedNewFiles) {
        const norm = normalizeContractRelPath(rawNew);
        if (!norm) {
          errors.push(`[INVALID_ALLOWED_FILE_PATH] Unsafe path in allowedNewFiles: "${String(rawNew)}"`);
        } else if (TEMPLATE_MACRO_EXT_RE.test(norm)) {
          errors.push(`[FORBIDDEN_TEMPLATE_EDIT] Template file "${norm}" is forbidden in allowedNewFiles`);
        } else {
          allowedNewFilesSet.add(norm);
        }
      }
    }
  }

  const reqs = contract.requestedChanges;
  if (!Array.isArray(reqs) || reqs.length === 0 || contract.requestedChangeCount !== reqs.length) {
    errors.push(
      `[REQ_COUNT_MISMATCH] requestedChangeCount (${contract.requestedChangeCount}) must equal requestedChanges.length (${Array.isArray(reqs) ? reqs.length : 0}) and be >= 1`
    );
    return { valid: false, reviewMode, scopeMode, errors, warnings };
  }

  const isPureReportOnly = reqs.every((r) => isPlainObject(r) && r.action === 'report_only');

  const seenIds = new Set();
  const snapshotCache = new Map();
  const readSnapshotNormalized = (relFile) => {
    if (snapshotCache.has(relFile)) return snapshotCache.get(relFile);
    const fAbs = path.join(snapshotDirAbs, ...relFile.split('/'));
    if (!fs.existsSync(fAbs) || !fs.statSync(fAbs).isFile()) {
      snapshotCache.set(relFile, null);
      return null;
    }
    const content = fs.readFileSync(fAbs, 'utf8').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
    snapshotCache.set(relFile, content);
    return content;
  };

  if (contract.consistencyLockPath !== undefined && contract.consistencyLockPath !== null && contract.consistencyLockPath !== '') {
    const normLockRel = normalizeContractRelPath(contract.consistencyLockPath);
    if (!normLockRel) {
      errors.push(`[INVALID_ALLOWED_FILE_PATH] Unsafe consistencyLockPath: "${String(contract.consistencyLockPath)}"`);
    }
  }

  if (contract.companionTargets !== undefined) {
    if (!Array.isArray(contract.companionTargets)) {
      errors.push('[INVALID_ALLOWED_FILE_PATH] companionTargets must be an array');
    } else {
      for (const rawCt of contract.companionTargets) {
        const normCt = normalizeContractRelPath(rawCt);
        if (!normCt || !/\.tex$/i.test(normCt)) {
          errors.push(`[INVALID_ALLOWED_FILE_PATH] Unsafe or non-.tex path in companionTargets: "${String(rawCt)}"`);
        } else if (TEMPLATE_MACRO_EXT_RE.test(normCt)) {
          errors.push(`[FORBIDDEN_TEMPLATE_EDIT] Template file "${normCt}" is forbidden in companionTargets`);
        } else if (!allowedNewFilesSet.has(normCt) && readSnapshotNormalized(normCt) === null) {
          errors.push(`[ANCHOR_FILE_NOT_FOUND] companionTarget "${normCt}" does not exist in baseline snapshot`);
        }
      }
    }
  }

  if (contract.syncAllowedFiles !== undefined) {
    if (!Array.isArray(contract.syncAllowedFiles)) {
      errors.push('[INVALID_ALLOWED_FILE_PATH] syncAllowedFiles must be an array');
    } else {
      if (isPureReportOnly && contract.syncAllowedFiles.length > 0) {
        errors.push('[REPORT_ONLY_SIX_ZERO_VIOLATION] syncAllowedFiles must be empty when all requestedChanges are report_only');
      }
      for (const rawSf of contract.syncAllowedFiles) {
        const normSf = normalizeContractRelPath(rawSf);
        if (!normSf || !/\.tex$/i.test(normSf)) {
          errors.push(`[INVALID_ALLOWED_FILE_PATH] Unsafe or non-.tex path in syncAllowedFiles: "${String(rawSf)}"`);
        } else if (TEMPLATE_MACRO_EXT_RE.test(normSf)) {
          errors.push(`[FORBIDDEN_TEMPLATE_EDIT] Template file "${normSf}" is forbidden in syncAllowedFiles`);
        } else if (!allowedNewFilesSet.has(normSf) && readSnapshotNormalized(normSf) === null) {
          errors.push(`[ANCHOR_FILE_NOT_FOUND] syncAllowedFile "${normSf}" does not exist in baseline snapshot`);
        }
      }
    }
  }

  if (contract.globalConsistencyRules !== undefined) {
    if (!Array.isArray(contract.globalConsistencyRules)) {
      errors.push('[CONTRACT_INVALID_JSON] globalConsistencyRules must be an array');
    } else {
      if (isPureReportOnly && contract.globalConsistencyRules.length > 0) {
        errors.push('[REPORT_ONLY_SIX_ZERO_VIOLATION] globalConsistencyRules must be empty when all requestedChanges are report_only');
      }
      const allowedRuleKinds = new Set(['term', 'symbol', 'upright_entity', 'hyphen', 'acronym', 'dedup_callback']);
      const dangerousRuleTexRe = DANGEROUS_TEX_PRIMITIVE_RE;
      for (let gi = 0; gi < contract.globalConsistencyRules.length; gi++) {
        const gr = contract.globalConsistencyRules[gi];
        if (
          !isPlainObject(gr) ||
          !allowedRuleKinds.has(String(gr.kind || '')) ||
          typeof gr.from !== 'string' ||
          !gr.from.trim() ||
          typeof gr.to !== 'string' ||
          !gr.to.trim()
        ) {
          errors.push(
            `[CONTRACT_INVALID_JSON] globalConsistencyRules[${gi}] must have valid kind in term|symbol|upright_entity|hyphen|acronym|dedup_callback and non-empty from/to`
          );
          continue;
        }
        if (gr.from.length > 240 || gr.to.length > 240) {
          errors.push(`[CONTRACT_INVALID_JSON] globalConsistencyRules[${gi}] from/to exceeds 240-char atomic consistency limit`);
        }
        if (dangerousRuleTexRe.test(gr.from) || dangerousRuleTexRe.test(gr.to)) {
          errors.push(`[FORBIDDEN_TEMPLATE_EDIT] globalConsistencyRules[${gi}] contains forbidden TeX primitive`);
        }
        if (gr.files !== undefined) {
          if (!Array.isArray(gr.files)) {
            errors.push(`[INVALID_ALLOWED_FILE_PATH] globalConsistencyRules[${gi}].files must be an array`);
          } else {
            for (const gf of gr.files) {
              if (!normalizeContractRelPath(gf)) {
                errors.push(`[INVALID_ALLOWED_FILE_PATH] globalConsistencyRules[${gi}].files contains unsafe path "${String(gf)}"`);
              }
            }
          }
        }
      }
    }
  }

  const isValidWordEnvelopeTargetSpec = (rawSpec) => {
    if (typeof rawSpec !== 'string') return false;
    const trimmed = rawSpec.trim();
    if (!trimmed || trimmed.length > 160) return false;
    if (trimmed === '__proto__' || trimmed === 'constructor' || trimmed === 'prototype') return false;
    if (CANONICAL_CHAPTER_KEYS.includes(trimmed.toLowerCase())) return true;
    if (/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(trimmed)) return true;
    const normRel = normalizeContractRelPath(trimmed);
    return Boolean(normRel && /\.tex$/i.test(normRel) && !TEMPLATE_MACRO_EXT_RE.test(normRel));
  };

  if (contract.chapterWordOverrides !== undefined) {
    if (!isPlainObject(contract.chapterWordOverrides)) {
      errors.push('[CONTRACT_INVALID_JSON] chapterWordOverrides must be an object');
    } else {
      const ovEntries = Object.entries(contract.chapterWordOverrides);
      if (isPureReportOnly && ovEntries.length > 0) {
        errors.push('[REPORT_ONLY_SIX_ZERO_VIOLATION] chapterWordOverrides must be empty when all requestedChanges are report_only');
      }
      for (const [ovKey, ovVal] of ovEntries) {
        if (!isValidWordEnvelopeTargetSpec(ovKey)) {
          errors.push(
            `[CONTRACT_INVALID_JSON] chapterWordOverrides key "${String(ovKey)}" must be a canonical chapter key, chapter slug, or safe relative .tex path`
          );
          continue;
        }
        if (!isPlainObject(ovVal)) {
          errors.push(`[CONTRACT_INVALID_JSON] chapterWordOverrides["${ovKey}"] must be an object`);
          continue;
        }
        const hasMin = ovVal.minWords !== undefined;
        const hasMax = ovVal.maxWords !== undefined;
        const hasRatio = ovVal.maxRatio !== undefined;
        if (!hasMin && !hasMax && !hasRatio) {
          errors.push(
            `[CONTRACT_INVALID_JSON] chapterWordOverrides["${ovKey}"] must specify at least one of minWords, maxWords, or maxRatio`
          );
        }
        if (hasMin && (typeof ovVal.minWords !== 'number' || !Number.isFinite(ovVal.minWords) || ovVal.minWords < 0)) {
          errors.push(`[CONTRACT_INVALID_JSON] chapterWordOverrides["${ovKey}"].minWords must be a finite number >= 0`);
        }
        if (hasMax && (typeof ovVal.maxWords !== 'number' || !Number.isFinite(ovVal.maxWords) || ovVal.maxWords < 0)) {
          errors.push(`[CONTRACT_INVALID_JSON] chapterWordOverrides["${ovKey}"].maxWords must be a finite number >= 0`);
        }
        if (
          hasMin &&
          hasMax &&
          typeof ovVal.minWords === 'number' &&
          typeof ovVal.maxWords === 'number' &&
          ovVal.maxWords < ovVal.minWords
        ) {
          errors.push(`[CONTRACT_INVALID_JSON] chapterWordOverrides["${ovKey}"].maxWords must be >= minWords`);
        }
        if (
          hasRatio &&
          (typeof ovVal.maxRatio !== 'number' || !Number.isFinite(ovVal.maxRatio) || ovVal.maxRatio <= 0 || ovVal.maxRatio > 5.0)
        ) {
          errors.push(`[CONTRACT_INVALID_JSON] chapterWordOverrides["${ovKey}"].maxRatio must be a finite number in (0, 5.0]`);
        }
        if (ovVal.reason !== undefined && typeof ovVal.reason !== 'string') {
          errors.push(`[CONTRACT_INVALID_JSON] chapterWordOverrides["${ovKey}"].reason must be a string`);
        }
      }
    }
  }

  if (contract.consistencySyncDecisionId !== undefined && contract.consistencySyncDecisionId !== null) {
    if (
      typeof contract.consistencySyncDecisionId !== 'string' ||
      !/^[A-Za-z0-9._:-]{1,128}$/.test(contract.consistencySyncDecisionId.trim()) ||
      FORBIDDEN_OBJECT_KEYS.has(contract.consistencySyncDecisionId.trim())
    ) {
      errors.push('[CONTRACT_INVALID_JSON] consistencySyncDecisionId must be a valid non-empty decision ID string');
    }
  }

  if (contract.amendmentHistory !== undefined) {
    if (!Array.isArray(contract.amendmentHistory)) {
      errors.push('[CONTRACT_INVALID_JSON] amendmentHistory must be an array');
    } else {
      for (let ai = 0; ai < contract.amendmentHistory.length; ai++) {
        const ah = contract.amendmentHistory[ai];
        if (
          !isPlainObject(ah) ||
          typeof ah.decisionId !== 'string' ||
          !/^[A-Za-z0-9._:-]{1,128}$/.test(ah.decisionId.trim()) ||
          typeof ah.prevContractSha256 !== 'string' ||
          !/^[0-9a-f]{64}$/i.test(ah.prevContractSha256.trim())
        ) {
          errors.push(
            `[CONTRACT_INVALID_JSON] amendmentHistory[${ai}] must be an object with a valid decisionId and 64-hex prevContractSha256`
          );
        }
      }
    }
  }

  for (let idx = 0; idx < reqs.length; idx++) {
    const req = reqs[idx];
    if (!isPlainObject(req)) {
      errors.push(`[CONTRACT_INVALID_JSON] requestedChanges[${idx}] must be an object`);
      continue;
    }
    const cid = typeof req.changeId === 'string' ? req.changeId.trim() : '';
    const idMatch = /^REQ-0*([1-9]\d*)$/.exec(cid);
    if (!idMatch || Number(idMatch[1]) !== idx + 1 || seenIds.has(cid)) {
      errors.push(`[INVALID_REQ_ID_SEQUENCE] requestedChanges[${idx}].changeId "${cid}" must be sequential REQ-01..REQ-NN (expected index ${idx + 1})`);
    }
    seenIds.add(cid);

    if (typeof req.requestVerbatim !== 'string' || !req.requestVerbatim.trim()) {
      errors.push(`[EMPTY_REQUEST_VERBATIM] ${cid || `item[${idx}]`} must have non-empty requestVerbatim`);
    }

    if (req.origin !== undefined) {
      if (
        req.origin !== 'reviewer_comment' &&
        req.origin !== 'user_request' &&
        req.origin !== 'author_approved_unplanned'
      ) {
        errors.push(
          `[CONTRACT_INVALID_JSON] ${cid} origin must be "reviewer_comment" | "user_request" | "author_approved_unplanned" (got "${String(req.origin)}")`
        );
      }
    }
    if (req.requiresReviewerResponse !== undefined && typeof req.requiresReviewerResponse !== 'boolean') {
      errors.push(`[CONTRACT_INVALID_JSON] ${cid} requiresReviewerResponse must be a boolean`);
    }
    if (req.approvalDecisionId !== undefined && req.approvalDecisionId !== null) {
      if (
        typeof req.approvalDecisionId !== 'string' ||
        !/^[A-Za-z0-9._:-]{1,128}$/.test(req.approvalDecisionId.trim()) ||
        FORBIDDEN_OBJECT_KEYS.has(req.approvalDecisionId.trim())
      ) {
        errors.push(`[CONTRACT_INVALID_JSON] ${cid} approvalDecisionId must be a valid non-empty decision ID string`);
      }
    }

    if (req.allowSectionWordExpansion !== undefined) {
      if (
        !Array.isArray(req.allowSectionWordExpansion) ||
        req.allowSectionWordExpansion.some((sec) => !isValidWordEnvelopeTargetSpec(sec))
      ) {
        errors.push(
          `[CONTRACT_INVALID_JSON] ${cid} allowSectionWordExpansion must be an array of canonical chapter keys, chapter slugs, or safe relative .tex paths`
        );
      }
    }

    const action = req.action;
    if (action === 'report_only') {
      const auxArr = req.allowedAuxiliaryFiles ?? [];
      const expArr = req.allowSectionWordExpansion ?? [];
      const sixZeroOk =
        (req.operation ?? 'none') === 'none' &&
        Array.isArray(req.allowedFiles) &&
        req.allowedFiles.length === 0 &&
        Array.isArray(req.allowedLocations) &&
        req.allowedLocations.length === 0 &&
        Array.isArray(auxArr) &&
        auxArr.length === 0 &&
        Array.isArray(expArr) &&
        expArr.length === 0 &&
        req.allowBibChange === false &&
        req.allowFigureChange === false &&
        req.allowLinkedSectionChange === false;
      if (!sixZeroOk) {
        errors.push(`[REPORT_ONLY_SIX_ZERO_VIOLATION] ${cid} has action="report_only" and violates the 6-zero read-only lock`);
      }
    } else if (action === 'revise') {
      const op = req.operation;
      if (op !== 'replace' && op !== 'insert' && op !== 'delete') {
        errors.push(`[INVALID_ALLOWED_FILE_PATH] ${cid} with action="revise" must specify operation in "replace"|"insert"|"delete" (got "${op ?? ''}")`);
      }
      const allowedFilesRaw = Array.isArray(req.allowedFiles) ? req.allowedFiles : [];
      const reqAllowedNormSet = new Set();
      for (const rf of allowedFilesRaw) {
        const nf = normalizeContractRelPath(rf);
        if (!nf) {
          errors.push(`[INVALID_ALLOWED_FILE_PATH] ${cid} contains invalid allowedFiles entry "${String(rf)}"`);
          continue;
        }
        if (TEMPLATE_MACRO_EXT_RE.test(nf)) {
          errors.push(`[FORBIDDEN_TEMPLATE_EDIT] ${cid} attempts to authorize template file "${nf}"`);
          continue;
        }
        reqAllowedNormSet.add(nf);
        const isAllowedNew = allowedNewFilesSet.has(nf) && op === 'insert';
        if (!isAllowedNew && readSnapshotNormalized(nf) === null) {
          const binAbs = path.join(snapshotDirAbs, ...nf.split('/'));
          if (!fs.existsSync(binAbs)) {
            errors.push(`[ANCHOR_FILE_NOT_FOUND] ${cid} allowedFile "${nf}" does not exist in baseline snapshot`);
          }
        }
      }

      const auxRaw = Array.isArray(req.allowedAuxiliaryFiles) ? req.allowedAuxiliaryFiles : [];
      for (const aux of auxRaw) {
        const rawAuxFile = typeof aux === 'string' ? aux : isPlainObject(aux) ? aux.file : null;
        const nAux = normalizeContractRelPath(rawAuxFile);
        if (!nAux) {
          errors.push(`[INVALID_ALLOWED_FILE_PATH] ${cid} contains invalid allowedAuxiliaryFiles entry "${String(rawAuxFile)}"`);
        } else if (TEMPLATE_MACRO_EXT_RE.test(nAux)) {
          errors.push(`[FORBIDDEN_TEMPLATE_EDIT] ${cid} attempts to authorize template file "${nAux}" in allowedAuxiliaryFiles`);
        }
      }

      const locs = Array.isArray(req.allowedLocations) ? req.allowedLocations : [];
      for (let li = 0; li < locs.length; li++) {
        const loc = locs[li];
        if (!isPlainObject(loc)) {
          errors.push(`[INVALID_ALLOWED_FILE_PATH] ${cid} allowedLocations[${li}] must be an object`);
          continue;
        }
        const lf = normalizeContractRelPath(loc.file);
        if (!lf) {
          errors.push(`[INVALID_ALLOWED_FILE_PATH] ${cid} allowedLocations[${li}].file is invalid ("${String(loc.file)}")`);
          continue;
        }
        if (TEMPLATE_MACRO_EXT_RE.test(lf)) {
          errors.push(`[FORBIDDEN_TEMPLATE_EDIT] ${cid} allowedLocations[${li}] targets template file "${lf}"`);
          continue;
        }
        if (!reqAllowedNormSet.has(lf)) {
          errors.push(`[INVALID_ALLOWED_FILE_PATH] ${cid} allowedLocations[${li}].file "${lf}" is not listed in ${cid}.allowedFiles`);
          continue;
        }
        if (allowedNewFilesSet.has(lf) && op === 'insert') continue;

        const snapText = readSnapshotNormalized(lf);
        if (snapText === null) {
          errors.push(`[ANCHOR_FILE_NOT_FOUND] ${cid} anchor target "${lf}" does not exist in baseline snapshot`);
          continue;
        }
        const aBefore = typeof loc.anchorBefore === 'string' ? loc.anchorBefore.replace(/\r\n?/g, '\n') : '';
        const aAfter = typeof loc.anchorAfter === 'string' ? loc.anchorAfter.replace(/\r\n?/g, '\n') : '';
        if (!aBefore.trim() && !aAfter.trim()) {
          errors.push(`[ANCHOR_NOT_UNIQUE] ${cid} allowedLocations[${li}] in "${lf}" must provide non-empty anchorBefore or anchorAfter`);
          continue;
        }
        const matchedSpans = findAnchorSpansLinear(snapText, loc);
        if (matchedSpans.length === 0) {
          errors.push(`[ANCHOR_NOT_FOUND] ${cid} anchor in "${lf}" was not found in baseline file`);
        } else if (matchedSpans.length > 1) {
          errors.push(`[ANCHOR_NOT_UNIQUE] ${cid} anchor in "${lf}" matched ${matchedSpans.length} times (must match === 1)`);
        }
      }
    } else {
      errors.push(`[CONTRACT_INVALID_JSON] ${cid} action must be "revise" or "report_only" (got "${String(action)}")`);
    }
  }

  return { valid: errors.length === 0, reviewMode, scopeMode, errors, warnings };
}

function loadAndParseConsistencyLock(lockSpec, root, label = '--consistency-lock') {
  const lockAbs = resolveInsideWorkspace(lockSpec, root, label, { mustExist: true });
  const info = inspectSafeSourcePath(lockAbs, root, label);
  if (!info.isFile) throw usageError(`${label}: expected a JSON or Markdown file`);
  const rawFileText = readText(info.realPath);
  const trimmed = rawFileText.trim();
  const rawJsonText =
    trimmed.startsWith('{') || /\.json$/i.test(lockAbs)
      ? trimmed
      : extractLastJsonCodeBlockLinear(rawFileText);

  if (!rawJsonText) {
    return {
      lockAbs,
      rawJsonText: null,
      lockSha256: null,
      lockObj: null,
      parseError: `[CONSISTENCY_LOCK_INVALID_JSON] No JSON object found in "${relPosix(root, lockAbs)}"`,
    };
  }
  const normalizedRaw = rawJsonText.replace(/\r\n?/g, '\n').trim();
  const lockSha256 = crypto.createHash('sha256').update(normalizedRaw, 'utf8').digest('hex');
  try {
    const parsed = JSON.parse(normalizedRaw);
    return { lockAbs, rawJsonText: normalizedRaw, lockSha256, lockObj: parsed, parseError: null };
  } catch (err) {
    return {
      lockAbs,
      rawJsonText: normalizedRaw,
      lockSha256: null,
      lockObj: null,
      parseError: `[CONSISTENCY_LOCK_INVALID_JSON] Failed to parse consistency-lock JSON in "${relPosix(root, lockAbs)}": ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

function detectInheritedVenueFromDir(workingCopyAbs) {
  const mainTexAbs = detectMainTexInDir(workingCopyAbs);
  if (!mainTexAbs) throw usageError('revision-init: no .tex files found in source manuscript');
  const mainTexRel = relPosix(workingCopyAbs, mainTexAbs);
  const styleFiles = walkFiles(workingCopyAbs, { exts: /\.(?:cls|sty|bst)$/i, maxDepth: 4 });
  const strippedMain = stripTexComments(readText(mainTexAbs));
  const classM = /\\documentclass\s*(?:\[([^\]]*)\])?\s*\{([^}]*)\}/.exec(strippedMain);
  const classOpts = classM ? classM[1] || '' : '';
  const cls = classM ? (classM[2] || '').trim() : 'article';

  let rule = null;
  let detectedFrom = mainTexRel;
  if (cls) {
    const exactCls = styleFiles.find((f) => path.basename(f).toLowerCase() === `${cls.toLowerCase()}.cls`);
    if (exactCls) {
      const rm = VENUE_RULES.find((r) => r.re.test(path.basename(exactCls)));
      if (rm) {
        rule = rm;
        detectedFrom = relPosix(workingCopyAbs, exactCls);
      }
    }
  }
  if (!rule) {
    for (const r of VENUE_RULES) {
      const hit = styleFiles.find((f) => r.re.test(path.basename(f)));
      if (hit) {
        rule = r;
        detectedFrom = relPosix(workingCopyAbs, hit);
        break;
      }
    }
  }
  if (!rule && cls) {
    rule = VENUE_RULES.find((r) => r.cls && r.cls.test(cls)) || null;
  }

  let pkgOpts = '';
  if (rule) {
    for (const m of strippedMain.matchAll(/\\usepackage\s*(?:\[([^\]]*)\])?\s*\{([^}]*)\}/g)) {
      if (rule.pkg && m[2].split(',').some((p) => rule.pkg.test(p.trim()))) {
        pkgOpts = m[1] || '';
        break;
      }
    }
  }
  const bibStyleM = /\\bibliographystyle\s*\{([^}]*)\}/.exec(strippedMain);
  const bstFile = styleFiles.find((f) => /\.bst$/i.test(f));
  const bibStyle = bibStyleM ? bibStyleM[1].trim() : bstFile ? path.basename(bstFile, '.bst') : null;
  const doubleBlind = rule
    ? Boolean(rule.blind({ pkgOpts, classOpts, texText: strippedMain, detectedFile: detectedFrom, className: cls }))
    : /\banonymous|review\b/i.test(classOpts);

  return {
    mainTex: mainTexRel,
    inheritedVenue: {
      cls: cls || null,
      venueId: rule ? rule.id : 'generic-article',
      bibStyle,
      doubleBlind,
      detectedFrom,
    },
  };
}

function planDisjointRevisionShards(contract) {
  const reqs = Array.isArray(contract?.requestedChanges) ? contract.requestedChanges : [];
  const readOnlyChecks = [];
  const spineFilesSet = new Set();
  const spineChangeIds = [];
  const bodyReqs = [];

  for (let i = 0; i < reqs.length; i++) {
    const r = reqs[i];
    if (r.action === 'report_only') {
      readOnlyChecks.push(r.changeId);
      continue;
    }
    if (r.action !== 'revise') continue;
    const normFiles = (Array.isArray(r.allowedFiles) ? r.allowedFiles : [])
      .map(normalizeContractRelPath)
      .filter((f) => Boolean(f) && !TEMPLATE_MACRO_EXT_RE.test(f));
    const spineFiles = normFiles.filter((f) => isSpineTexFile(f));
    const bodyFiles = normFiles.filter((f) => !isSpineTexFile(f) && !/\.bib$/i.test(f));

    for (const sf of spineFiles) spineFilesSet.add(sf);
    if (r.allowLinkedSectionChange === true || spineFiles.length > 0 || (bodyFiles.length === 0 && spineFiles.length === 0)) {
      if (!spineChangeIds.includes(r.changeId)) spineChangeIds.push(r.changeId);
    }
    if (bodyFiles.length > 0) {
      bodyReqs.push({ idx: i, changeId: r.changeId, files: bodyFiles });
    }
  }

  // Connected components over body files & body REQs
  const parent = new Map();
  const find = (x) => {
    let p = parent.get(x);
    if (p === undefined) {
      parent.set(x, x);
      return x;
    }
    while (p !== parent.get(p)) p = parent.get(p);
    let cur = x;
    while (cur !== p) {
      const nxt = parent.get(cur);
      parent.set(cur, p);
      cur = nxt;
    }
    return p;
  };
  const union = (a, b) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent.set(rb, ra);
  };

  for (const br of bodyReqs) {
    const reqNode = `req:${br.idx}`;
    find(reqNode);
    for (const f of br.files) {
      const fileNode = `file:${f}`;
      find(fileNode);
      union(reqNode, fileNode);
    }
  }

  const comps = new Map();
  for (const br of bodyReqs) {
    const rootKey = find(`req:${br.idx}`);
    if (!comps.has(rootKey)) {
      comps.set(rootKey, { firstIdx: br.idx, files: new Set(), changeIds: [] });
    }
    const comp = comps.get(rootKey);
    if (br.idx < comp.firstIdx) comp.firstIdx = br.idx;
    if (!comp.changeIds.includes(br.changeId)) comp.changeIds.push(br.changeId);
    for (const f of br.files) comp.files.add(f);
  }

  const sortedComps = [...comps.values()].sort((a, b) => a.firstIdx - b.firstIdx);
  const shards = sortedComps.map((c, idx) => {
    const role = `paper-reviser-${idx + 2}`;
    return {
      shardId: role,
      role,
      files: [...c.files].sort(),
      changeIds: c.changeIds,
    };
  });

  const allReportOnly = reqs.length > 0 && reqs.every((r) => r.action === 'report_only');
  if (!allReportOnly) {
    const assignedBodyFiles = new Set(shards.flatMap((s) => s.files));
    for (const extraList of [contract?.syncAllowedFiles, contract?.companionTargets]) {
      for (const rawExtra of Array.isArray(extraList) ? extraList : []) {
        const normExtra = normalizeContractRelPath(rawExtra);
        if (normExtra && /\.tex$/i.test(normExtra) && !TEMPLATE_MACRO_EXT_RE.test(normExtra) && !assignedBodyFiles.has(normExtra)) {
          spineFilesSet.add(normExtra);
        }
      }
    }
  }

  const spineShard =
    spineChangeIds.length > 0 || spineFilesSet.size > 0
      ? {
          shardId: 'paper-reviser-1',
          role: 'paper-reviser-1',
          files: [...spineFilesSet].sort(),
          changeIds: spineChangeIds,
        }
      : null;

  return { allReportOnly, shards, spineShard, readOnlyChecks };
}

function parseReviewerTokensFromContract(contract) {
  const reqs = Array.isArray(contract?.requestedChanges) ? contract.requestedChanges : [];
  let hasEditor = false;
  const reviewerTokens = [];
  const seen = new Set();
  for (const r of reqs) {
    if (isPlainObject(r) && (r.origin === 'author_approved_unplanned' || r.requiresReviewerResponse === false)) {
      continue;
    }
    const rawRev = String(r?.reviewerId || '').trim();
    if (!rawRev) continue;
    if (/^(?:editor|associate\s+editor|area\s+chair|ae|eic|meta[- ]?reviewer)\b/i.test(rawRev)) {
      hasEditor = true;
      continue;
    }
    const numM = /^(?:reviewer|rev|r)[ \t#-]*([A-Za-z0-9]+)$/i.exec(rawRev);
    const label = numM ? numM[1] : sanitizeSafeSlug(rawRev, '');
    if (!label) continue;
    const key = label.toLowerCase();
    if (key === 'n') continue;
    if (!seen.has(key)) {
      seen.add(key);
      reviewerTokens.push({ slug: key, label });
    }
  }
  return { hasEditor, reviewerTokens };
}

function loadAndParseAmendmentPayload(amendSpec, root, label = '--amend-contract') {
  const amendAbs = resolveInsideWorkspace(amendSpec, root, label, { mustExist: true });
  const info = inspectSafeSourcePath(amendAbs, root, label);
  if (!info.isFile) throw usageError(`${label}: expected a JSON or Markdown file`);
  const rawFileText = readText(info.realPath);
  const trimmed = rawFileText.trim();
  const rawJsonText =
    trimmed.startsWith('{') || /\.json$/i.test(amendAbs)
      ? trimmed
      : extractLastJsonCodeBlockLinear(rawFileText);
  if (!rawJsonText) {
    return {
      amendAbs,
      payload: null,
      parseError: `[CONTRACT_INVALID_JSON] No JSON object found in "${relPosix(root, amendAbs)}"`,
    };
  }
  try {
    const parsed = JSON.parse(rawJsonText.replace(/\r\n?/g, '\n').trim());
    if (!isPlainObject(parsed)) {
      return {
        amendAbs,
        payload: null,
        parseError: `[CONTRACT_INVALID_JSON] Expected JSON object in "${relPosix(root, amendAbs)}"`,
      };
    }
    return { amendAbs, payload: parsed, parseError: null };
  } catch {
    return {
      amendAbs,
      payload: null,
      parseError: `[CONTRACT_INVALID_JSON] Malformed JSON in "${relPosix(root, amendAbs)}"`,
    };
  }
}

function loadWorkspaceAuthorDecisionsSafe(authorDecisionsPath, directObj, root, autoDefault = false) {
  if (isPlainObject(directObj) && !authorDecisionsPath) {
    return { obj: directObj, parseError: null };
  }
  const effectiveSpec =
    typeof authorDecisionsPath === 'string' && authorDecisionsPath.trim()
      ? authorDecisionsPath.trim()
      : autoDefault
        ? 'work/blackboard/author-decisions.json'
        : null;
  if (!effectiveSpec) return { obj: null, parseError: null };

  const adAbs = resolveInsideWorkspace(effectiveSpec, root, '--author-decisions', { mustExist: false });
  if (!adAbs) return { obj: null, parseError: null };

  // Inspect even dangling symlinks via lstatSync before checking existsSync (CSO L2)
  let hasEntry = false;
  try {
    fs.lstatSync(adAbs);
    hasEntry = true;
  } catch {
    hasEntry = false;
  }
  if (!hasEntry) {
    // Also verify deepest existing ancestor is inside workspace and not an escaping symlink
    const deepestReal = resolveDeepestRealPath(adAbs);
    const rootReal = resolveDeepestRealPath(root);
    if (!isInside(rootReal, deepestReal)) {
      throw usageError(`--author-decisions: symbolic link or junction escapes --cwd "${root}"`);
    }
    return { obj: null, parseError: null };
  }
  const adInfo = inspectSafeSourcePath(adAbs, root, '--author-decisions');
  if (!adInfo.isFile) {
    throw usageError(`--author-decisions: expected a JSON file ("${relPosix(root, adAbs)}")`);
  }
  const parsed = readJsonSafe(adInfo.realPath);
  if (!isPlainObject(parsed)) {
    return {
      obj: null,
      parseError: `[PLAN_APPROVAL_MISSING] Invalid JSON object in "${relPosix(root, adAbs)}"`,
    };
  }
  return { obj: parsed, parseError: null };
}

export function revisionInit({
  cwd = process.cwd(),
  sourcePaperDir,
  allowExternalInput = false,
  contractPath,
  sealContractFrom,
  requirePlanApproval = false,
  authorDecisionsPath,
  authorDecisions = null,
  amendContractPath,
  decisionId,
  glossaryPath,
  mode,
  revisionMode,
  responseTemplatePath,
  writingStandardsDir,
  companionTex,
  consistencyLockPath,
  workingCopyDir = 'work/09-revisions/working-copy',
  outPath,
} = {}) {
  assertCoordinatorOnlyRole('revision-init');
  if (!cwd || typeof cwd !== 'string') throw usageError('revision-init: --cwd is required');
  const root = path.resolve(cwd);
  if (hasWindowsAdsStream(cwd, root)) throw usageError('revision-init: NTFS alternate data stream paths are rejected');
  if (!fs.existsSync(root)) throw usageError(`revision-init: --cwd not found "${cwd}"`);
  if (contractPath && sealContractFrom) {
    throw usageError('revision-init: --contract and --seal-contract-from are mutually exclusive');
  }
  if (amendContractPath && (contractPath || sealContractFrom)) {
    throw usageError('revision-init: --amend-contract is mutually exclusive with --contract and --seal-contract-from');
  }
  const isAmendMode = Boolean(amendContractPath);

  let effectiveSourcePaperDir = sourcePaperDir;
  let effectiveAllowExternalInput = Boolean(allowExternalInput);
  if (!effectiveSourcePaperDir && (sealContractFrom || consistencyLockPath || isAmendMode)) {
    const existingMeta = readJsonSafe(path.join(root, 'work', '09-revisions', 'baseline', 'source-tree-sha256.json'));
    const existingRm = readJsonSafe(path.join(root, 'work', 'blackboard', 'resources-manifest.json'));
    if (isPlainObject(existingMeta) && typeof existingMeta.sourcePaperDir === 'string' && existingMeta.sourcePaperDir.trim()) {
      effectiveSourcePaperDir = existingMeta.sourcePaperDir.trim();
    } else if (isPlainObject(existingRm) && typeof existingRm.source_paper_dir === 'string' && existingRm.source_paper_dir.trim()) {
      effectiveSourcePaperDir = existingRm.source_paper_dir.trim();
    }
    if (!effectiveAllowExternalInput && isPlainObject(existingRm) && existingRm.source_paper_external === true) {
      effectiveAllowExternalInput = true;
    }
  }
  if (!effectiveSourcePaperDir) throw usageError('revision-init: --source-paper-dir is required');

  const rawModeVal = mode !== undefined && mode !== null && mode !== '' ? mode : revisionMode;
  if (rawModeVal !== undefined && rawModeVal !== null && rawModeVal !== '') {
    const mNorm = String(rawModeVal).trim().toLowerCase();
    if (mNorm !== 'normal' && mNorm !== 'review') {
      throw usageError(`revision-init: --mode must be "normal" or "review" (got "${rawModeVal}")`);
    }
  }
  const effectiveModeArg = rawModeVal;

  const srcInfo = resolveReadOnlySourceEntry(effectiveSourcePaperDir, root, '--source-paper-dir', {
    allowExternalInput: effectiveAllowExternalInput,
    expectDir: true,
  });
  const wcSpec = workingCopyDir || 'work/09-revisions/working-copy';
  const workingCopyAbs = resolveInsideWorkspace(wcSpec, root, '--working-copy');
  assertSafeOutputTarget(workingCopyAbs, workingCopyAbs, root, '--working-copy');

  const baselineAbs = resolveInsideWorkspace('work/09-revisions/baseline', root, 'baselineDir');
  assertSafeOutputTarget(baselineAbs, baselineAbs, root, 'baselineDir');
  const snapshotAbs = path.join(baselineAbs, 'snapshot');
  assertSafeOutputTarget(snapshotAbs, baselineAbs, root, 'baselineSnapshot');

  if (outPath) {
    const outTargetAbs = resolveInsideWorkspace(outPath, root, '--out');
    const canonicalContractAbs = path.join(root, 'work', '09-revisions', 'revision-contract.json');
    const canonicalLockAbs = path.join(root, 'work', '09-revisions', 'consistency-lock.json');
    const canonicalBbDecisionsAbs = path.join(root, 'work', 'blackboard', 'author-decisions.json');
    const canonicalIntakeDecisionsAbs = path.join(root, 'work', '00-intake', 'author-decisions.json');
    const samePath = (a, b) =>
      process.platform === 'win32'
        ? path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase()
        : path.resolve(a) === path.resolve(b);
    if (
      samePath(outTargetAbs, canonicalContractAbs) ||
      samePath(outTargetAbs, canonicalLockAbs) ||
      samePath(outTargetAbs, canonicalBbDecisionsAbs) ||
      samePath(outTargetAbs, canonicalIntakeDecisionsAbs) ||
      isInside(baselineAbs, outTargetAbs)
    ) {
      throw usageError(
        'revision-init: --out cannot target TCB path work/09-revisions/revision-contract.json, work/09-revisions/consistency-lock.json, work/blackboard/author-decisions.json, or work/09-revisions/baseline/**'
      );
    }
  }

  const resolvedDecisions = loadWorkspaceAuthorDecisionsSafe(
    authorDecisionsPath,
    authorDecisions,
    root,
    Boolean(requirePlanApproval || isAmendMode)
  );

  if (
    isInside(srcInfo.realPath, workingCopyAbs) ||
    isInside(workingCopyAbs, srcInfo.realPath) ||
    isInside(srcInfo.realPath, baselineAbs) ||
    isInside(baselineAbs, srcInfo.realPath) ||
    isInside(workingCopyAbs, baselineAbs) ||
    isInside(baselineAbs, workingCopyAbs)
  ) {
    throw usageError('revision-init: --source-paper-dir, --working-copy, and baselineDir must be strictly disjoint');
  }

  let glossaryInfo = null;
  if (glossaryPath) {
    glossaryInfo = resolveReadOnlySourceEntry(glossaryPath, root, '--glossary', {
      allowExternalInput: effectiveAllowExternalInput,
      expectFile: true,
    });
  }

  let explicitRespTplInfo = null;
  if (responseTemplatePath) {
    explicitRespTplInfo = resolveReadOnlySourceEntry(responseTemplatePath, root, '--response-template', {
      allowExternalInput: effectiveAllowExternalInput,
    });
  }

  const writingStandards = callSubmoduleSafe(() =>
    discoverWritingStandardsPackage({
      cwd: root,
      sourcePaperDir: srcInfo.realPath,
      explicitDir: writingStandardsDir,
      allowExternalInput: effectiveAllowExternalInput,
    })
  );

  const slug = pluginSlug();
  if (
    !fs.existsSync(path.join(root, 'work', 'blackboard', 'resources-manifest.json')) ||
    !fs.existsSync(path.join(root, `.${slug}`, 'ownership.json'))
  ) {
    initWorkspace({ cwd: root });
  } else {
    for (const rel of WORKSPACE_DIRS) {
      const dAbs = path.join(root, ...rel.split('/'));
      if (!fs.existsSync(dAbs)) fs.mkdirSync(dAbs, { recursive: true });
    }
  }

  const errors = [];
  const warnings = [];
  if (resolvedDecisions.parseError && (requirePlanApproval || isAmendMode)) {
    errors.push(resolvedDecisions.parseError);
  }

  // Scan sourcePaperDir (read-only)
  const sourceWalk = walkSafeReadOnlyTree(
    srcInfo.abs,
    srcInfo.realPath,
    root,
    effectiveAllowExternalInput,
    '--source-paper-dir'
  );
  const sourceRecords = sourceWalk.map((entry) => {
    const buf = fs.readFileSync(entry.realPath);
    const enc = inspectBufferEncodingAndEol(buf);
    return {
      rel: entry.rel,
      bytes: buf.length,
      sha256: sha256Buffer(buf),
      eolStyle: enc.eolStyle,
      hasBom: enc.hasBom,
    };
  });

  const srcTreeJsonAbs = path.join(baselineAbs, 'source-tree-sha256.json');
  const wcTreeJsonAbs = path.join(baselineAbs, 'working-copy-sha256.json');
  const srcRelOrAbs = srcInfo.insideRoot ? relPosix(root, srcInfo.abs) : srcInfo.realPath;

  const existingSrcTree = fs.existsSync(srcTreeJsonAbs) ? readJsonSafe(srcTreeJsonAbs) : null;
  const sameInitializedSource =
    isPlainObject(existingSrcTree) &&
    typeof existingSrcTree.realSourceDir === 'string' &&
    (process.platform === 'win32'
      ? existingSrcTree.realSourceDir.toLowerCase() === srcInfo.realPath.toLowerCase()
      : existingSrcTree.realSourceDir === srcInfo.realPath);

  if (sameInitializedSource && Array.isArray(existingSrcTree.files)) {
    const prevMap = new Map(existingSrcTree.files.map((f) => [f.rel, f.sha256]));
    const curMap = new Map(sourceRecords.map((f) => [f.rel, f.sha256]));
    const mutated = [];
    for (const [rel, sha] of prevMap.entries()) {
      if (!curMap.has(rel)) mutated.push(`deleted:${rel}`);
      else if (curMap.get(rel) !== sha) mutated.push(`modified:${rel}`);
    }
    for (const rel of curMap.keys()) {
      if (!prevMap.has(rel)) mutated.push(`added:${rel}`);
    }
    if (mutated.length > 0) {
      errors.push(`[SOURCE_PAPER_MODIFIED] Source paper directory changed since baseline freeze (${mutated.slice(0, 5).join(', ')})`);
    }
  }

  // STRICT ZERO-OVERWRITE INVARIANT (AC-160-20): never re-clone or touch working-copy/ during --amend-contract!
  const wcNeedsClone =
    !isAmendMode && (!sameInitializedSource || !fs.existsSync(wcTreeJsonAbs) || walkFiles(workingCopyAbs).length === 0);
  if (isAmendMode && (!fs.existsSync(snapshotAbs) || !fs.existsSync(workingCopyAbs))) {
    errors.push(
      '[CONTRACT_INVALID_JSON] --amend-contract requires an already initialized revision workspace (work/09-revisions/baseline/snapshot and working-copy)'
    );
  }
  if (wcNeedsClone && errors.length === 0) {
    fs.mkdirSync(baselineAbs, { recursive: true });
    fs.mkdirSync(snapshotAbs, { recursive: true });
    fs.mkdirSync(workingCopyAbs, { recursive: true });

    atomicWriteJson(srcTreeJsonAbs, {
      schemaVersion: '1.0.0',
      sourcePaperDir: srcRelOrAbs,
      realSourceDir: srcInfo.realPath,
      generatedAt: nowIso(),
      files: sourceRecords,
    });

    const wcRecords = [];
    for (const entry of sourceWalk) {
      if (entry.rel.split('/').some((seg) => seg.toLowerCase() === '.flowcopilot-revision')) continue;
      if (LATEX_BUILD_GARBAGE_RE.test(entry.name)) continue;
      const buf = fs.readFileSync(entry.realPath);
      const enc = inspectBufferEncodingAndEol(buf);
      const destWc = path.join(workingCopyAbs, ...entry.rel.split('/'));
      const destSnap = path.join(snapshotAbs, ...entry.rel.split('/'));
      assertSafeOutputTarget(destWc, workingCopyAbs, root, '--working-copy');
      assertSafeOutputTarget(destSnap, baselineAbs, root, 'baselineSnapshot');
      atomicWriteBuffer(destWc, buf);
      atomicWriteBuffer(destSnap, buf);
      wcRecords.push({
        rel: entry.rel,
        bytes: buf.length,
        sha256: sha256Buffer(buf),
        eolStyle: enc.eolStyle,
        hasBom: enc.hasBom,
      });
    }

    const glossarySha256 = glossaryInfo ? sha256Buffer(fs.readFileSync(glossaryInfo.realPath)) : null;
    atomicWriteJson(wcTreeJsonAbs, {
      schemaVersion: '1.0.0',
      workingCopyDir: relPosix(root, workingCopyAbs),
      glossaryPath: glossaryInfo ? (glossaryInfo.insideRoot ? relPosix(root, glossaryInfo.abs) : glossaryInfo.realPath) : null,
      glossaryRealPath: glossaryInfo ? glossaryInfo.realPath : null,
      glossarySha256,
      generatedAt: nowIso(),
      files: wcRecords,
    });
  } else if (glossaryInfo && fs.existsSync(wcTreeJsonAbs)) {
    const wcObj = readJsonSafe(wcTreeJsonAbs);
    if (isPlainObject(wcObj) && !wcObj.glossarySha256) {
      wcObj.glossaryPath = glossaryInfo.insideRoot ? relPosix(root, glossaryInfo.abs) : glossaryInfo.realPath;
      wcObj.glossaryRealPath = glossaryInfo.realPath;
      wcObj.glossarySha256 = sha256Buffer(fs.readFileSync(glossaryInfo.realPath));
      atomicWriteJson(wcTreeJsonAbs, wcObj);
    }
  }

  // Update resources-manifest.json with lockedRevisionFolderName & source_paper_dir
  const bbDir = path.join(root, 'work', 'blackboard');
  const rmPath = path.join(bbDir, 'resources-manifest.json');
  const rmObj = fs.existsSync(rmPath) ? readJsonSafe(rmPath) || defaultResourcesManifest({}) : defaultResourcesManifest({});
  const outRootSpec = typeof rmObj.paper_output_root === 'string' && rmObj.paper_output_root.trim() ? rmObj.paper_output_root.trim() : 'deliverables';
  const outRootAbs = resolveInsideWorkspace(outRootSpec, root, 'paper_output_root');

  let lockedRevisionFolderName = '';
  if (
    sameInitializedSource &&
    typeof rmObj.locked_revision_folder_name === 'string' &&
    rmObj.locked_revision_folder_name.trim()
  ) {
    lockedRevisionFolderName = rmObj.locked_revision_folder_name.trim();
  } else {
    lockedRevisionFolderName = buildLockedRevisionFolderName(path.basename(srcInfo.realPath), outRootAbs);
  }
  rmObj.source_paper_dir = srcRelOrAbs;
  rmObj.source_paper_external = !srcInfo.insideRoot;
  rmObj.locked_revision_folder_name = lockedRevisionFolderName;

  // Detect mainTex and inheritedVenue from workingCopyAbs (falling back to srcInfo.realPath if workingCopy was missing on error path)
  const venueProbeDir = fs.existsSync(workingCopyAbs) && walkFiles(workingCopyAbs, { exts: /\.tex$/i }).length > 0 ? workingCopyAbs : srcInfo.realPath;
  const { mainTex, inheritedVenue } = detectInheritedVenueFromDir(venueProbeDir);

  // Discover companionTargets & extract baseline-profile.json / baseline-style-profile.json
  let companionTargets = fs.existsSync(snapshotAbs)
    ? callSubmoduleSafe(() =>
        discoverCompanionTexTargets({
          snapshotDir: snapshotAbs,
          mainTexRel: mainTex,
          explicitCompanions: companionTex,
        })
      )
    : [];

  // Load, seal, or atomically amend contract (`--contract`, `--seal-contract-from`, or `--amend-contract`)
  const effectiveContractSpec = sealContractFrom || contractPath;
  const contractFlagLabel = sealContractFrom ? '--seal-contract-from' : '--contract';
  const canonicalContractAbs = path.join(root, 'work', '09-revisions', 'revision-contract.json');
  let loadedContract = null;
  let contractSha256 = null;
  let contractValidated = false;
  let sealedContractPath = null;
  let sealedFrom = null;
  let amended = false;
  let amendmentRecord = null;

  if (isAmendMode) {
    const parsedAmend = loadAndParseAmendmentPayload(amendContractPath, root, '--amend-contract');
    if (isInside(baselineAbs, parsedAmend.amendAbs)) {
      throw usageError('revision-init: --amend-contract cannot target baseline TCB directory work/09-revisions/baseline/**');
    }
    if (parsedAmend.parseError) {
      errors.push(parsedAmend.parseError);
    } else if (!fs.existsSync(canonicalContractAbs)) {
      errors.push(
        '[CONTRACT_INVALID_JSON] --amend-contract requires an existing sealed contract at work/09-revisions/revision-contract.json'
      );
    } else {
      const existingParsed = loadAndParseRevisionContract('work/09-revisions/revision-contract.json', root, 'revision-contract.json');
      if (existingParsed.parseError) {
        errors.push(existingParsed.parseError);
      } else {
        const amendRes = callSubmoduleSafe(() =>
          applyAtomicContractAmendment({
            existingContract: existingParsed.contract,
            existingRawJsonText: existingParsed.rawJsonText,
            amendmentPayload: parsedAmend.payload,
            authorDecisions: resolvedDecisions.obj,
            overrideDecisionId: decisionId,
          })
        );
        if (!amendRes.ok) {
          errors.push(...(amendRes.errors || ['[AMENDMENT_MISSING_AUTHOR_APPROVAL] Contract amendment rejected']));
        } else {
          loadedContract = amendRes.nextContract;
          const vRes = validateRevisionContractV11(loadedContract, snapshotAbs);
          errors.push(...vRes.errors);
          warnings.push(...vRes.warnings);
          let planOk = true;
          if (requirePlanApproval) {
            const pRes = callSubmoduleSafe(() =>
              validateContractPlanApprovals({
                contract: loadedContract,
                authorDecisions: resolvedDecisions.obj,
                requirePlanApproval: true,
              })
            );
            if (!pRes.valid) {
              errors.push(...pRes.errors);
              planOk = false;
            }
          }
          contractValidated = vRes.valid && planOk && errors.length === 0;
          if (contractValidated) {
            if (Array.isArray(loadedContract.companionTargets)) {
              for (const ct of loadedContract.companionTargets) {
                const normCt = normalizeContractRelPath(ct);
                if (normCt && /\.tex$/i.test(normCt) && !companionTargets.some((x) => x.toLowerCase() === normCt.toLowerCase())) {
                  companionTargets.push(normCt);
                }
              }
            }
            assertSafeOutputTarget(canonicalContractAbs, path.join(root, 'work', '09-revisions'), root, 'revision-contract.json');
            atomicWriteFile(canonicalContractAbs, `${amendRes.serializedJsonText}\n`);
            contractSha256 = amendRes.nextContractSha256;
            sealedContractPath = relPosix(root, canonicalContractAbs);
            amended = true;
            amendmentRecord = amendRes.amendmentRecord;
          }
        }
      }
    }
  } else if (effectiveContractSpec) {
    const parsedC = loadAndParseRevisionContract(effectiveContractSpec, root, contractFlagLabel);
    if (sealContractFrom && isInside(baselineAbs, parsedC.contractAbs)) {
      throw usageError('revision-init: --seal-contract-from cannot target baseline TCB directory work/09-revisions/baseline/**');
    }
    contractSha256 = parsedC.contractSha256;
    if (parsedC.parseError) {
      errors.push(parsedC.parseError);
    } else {
      loadedContract = parsedC.contract;
      const vRes = validateRevisionContractV11(loadedContract, snapshotAbs);
      errors.push(...vRes.errors);
      warnings.push(...vRes.warnings);
      const planRes = callSubmoduleSafe(() =>
        validateContractPlanApprovals({
          contract: loadedContract,
          authorDecisions: resolvedDecisions.obj,
          requirePlanApproval: Boolean(requirePlanApproval),
        })
      );
      if (!planRes.valid) {
        errors.push(...planRes.errors);
      }
      contractValidated = vRes.valid && planRes.valid;
      if (contractValidated && Array.isArray(loadedContract.companionTargets)) {
        for (const ct of loadedContract.companionTargets) {
          const normCt = normalizeContractRelPath(ct);
          if (normCt && /\.tex$/i.test(normCt) && !companionTargets.some((x) => x.toLowerCase() === normCt.toLowerCase())) {
            companionTargets.push(normCt);
          }
        }
      }
      if (contractValidated && errors.length === 0) {
        assertSafeOutputTarget(canonicalContractAbs, path.join(root, 'work', '09-revisions'), root, 'revision-contract.json');
        const sameAsCanonical =
          process.platform === 'win32'
            ? path.resolve(parsedC.contractAbs).toLowerCase() === path.resolve(canonicalContractAbs).toLowerCase()
            : path.resolve(parsedC.contractAbs) === path.resolve(canonicalContractAbs);
        if (!sameAsCanonical) {
          atomicWriteFile(canonicalContractAbs, `${parsedC.rawJsonText}\n`);
        }
        sealedContractPath = relPosix(root, canonicalContractAbs);
        if (sealContractFrom) {
          sealedFrom = relPosix(root, parsedC.contractAbs);
        }
      }
    }
  } else if (requirePlanApproval && fs.existsSync(canonicalContractAbs)) {
    const existingParsed = loadAndParseRevisionContract('work/09-revisions/revision-contract.json', root, 'revision-contract.json');
    if (existingParsed.parseError) {
      errors.push(existingParsed.parseError);
    } else {
      const planRes = callSubmoduleSafe(() =>
        validateContractPlanApprovals({
          contract: existingParsed.contract,
          authorDecisions: resolvedDecisions.obj,
          requirePlanApproval: true,
        })
      );
      if (!planRes.valid) {
        errors.push(...planRes.errors);
      }
    }
  }

  // Validate & seal --consistency-lock into work/09-revisions/consistency-lock.json (TCB)
  let consistencyLockValidated = false;
  let consistencyLockSha256 = null;
  let sealedConsistencyLockPath = null;
  if (consistencyLockPath) {
    const parsedLock = loadAndParseConsistencyLock(consistencyLockPath, root, '--consistency-lock');
    if (isInside(baselineAbs, parsedLock.lockAbs)) {
      throw usageError('revision-init: --consistency-lock cannot target baseline TCB directory work/09-revisions/baseline/**');
    }
    consistencyLockSha256 = parsedLock.lockSha256;
    if (parsedLock.parseError) {
      errors.push(parsedLock.parseError);
    } else {
      const lockVal = callSubmoduleSafe(() => validateConsistencyLockSchema(parsedLock.lockObj));
      errors.push(...lockVal.errors);
      warnings.push(...lockVal.warnings);
      consistencyLockValidated = lockVal.valid;
      if (consistencyLockValidated && errors.length === 0) {
        const canonicalLockAbs = path.join(root, 'work', '09-revisions', 'consistency-lock.json');
        assertSafeOutputTarget(canonicalLockAbs, path.join(root, 'work', '09-revisions'), root, 'consistency-lock.json');
        atomicWriteJson(canonicalLockAbs, lockVal.normalized || parsedLock.lockObj);
        sealedConsistencyLockPath = relPosix(root, canonicalLockAbs);
      }
    }
  }

  // Persist dual baseline profile files (`baseline-profile.json` & `baseline-style-profile.json`)
  let baselineProfile = null;
  let baselineProfilePath = null;
  if (fs.existsSync(snapshotAbs)) {
    baselineProfile = callSubmoduleSafe(() =>
      extractBaselineStyleProfile({
        snapshotDir: snapshotAbs,
        mainTexRel: mainTex,
        companionTargets,
        writingStandards,
      })
    );
    if (errors.length === 0) {
      const bpPrimaryAbs = path.join(baselineAbs, 'baseline-profile.json');
      const bpAliasAbs = path.join(baselineAbs, 'baseline-style-profile.json');
      assertSafeOutputTarget(bpPrimaryAbs, baselineAbs, root, 'baseline-profile.json');
      assertSafeOutputTarget(bpAliasAbs, baselineAbs, root, 'baseline-style-profile.json');
      atomicWriteJson(bpPrimaryAbs, baselineProfile);
      atomicWriteJson(bpAliasAbs, baselineProfile);
      baselineProfilePath = relPosix(root, bpPrimaryAbs);
    }
  }

  const wsManifestEntry = baselineProfile
    ? baselineProfile.writingStandards
    : {
        detected: Boolean(writingStandards.detected),
        sourceDirRelOrAbs: writingStandards.sourceDirRelOrAbs ?? null,
        autoDiscovered: Boolean(writingStandards.autoDiscovered),
      };
  rmObj.writing_standards = wsManifestEntry;
  rmObj.writingStandards = wsManifestEntry;
  if (wsManifestEntry.detected && wsManifestEntry.sourceDirRelOrAbs) {
    rmObj.writing_standards_dir = wsManifestEntry.sourceDirRelOrAbs;
  }
  rmObj.companion_targets = companionTargets;
  rmObj.companionTargets = companionTargets;

  const effectiveMode =
    (isPlainObject(loadedContract) && (loadedContract.reviewMode === 'normal' || loadedContract.reviewMode === 'review')
      ? loadedContract.reviewMode
      : null) ||
    (typeof effectiveModeArg === 'string' && effectiveModeArg.trim() ? effectiveModeArg.trim().toLowerCase() : 'normal');
  const effectiveScopeMode =
    (isPlainObject(loadedContract) && (loadedContract.scopeMode === 'strict_explicit_only' || loadedContract.scopeMode === 'full_user_requested')
      ? loadedContract.scopeMode
      : isPlainObject(loadedContract) && (loadedContract.revisionScopeMode === 'strict_explicit_only' || loadedContract.revisionScopeMode === 'full_user_requested')
        ? loadedContract.revisionScopeMode
        : 'strict_explicit_only');

  // 3-tier responseTemplate resolution
  let responseTemplate = { source: 'none', dir: null, mode: 'none', stySha256: null };
  if (effectiveMode === 'review' || explicitRespTplInfo) {
    let tplSource = 'builtin';
    let tplSrcDirAbs = null;
    let tplAllowExt = false;

    if (explicitRespTplInfo) {
      tplSource = 'explicit';
      tplSrcDirAbs = explicitRespTplInfo.isDir ? explicitRespTplInfo.realPath : path.dirname(explicitRespTplInfo.realPath);
      tplAllowExt = allowExternalInput;
    } else {
      const wsInputsTpl = path.join(root, 'inputs', 'response-template');
      if (fs.existsSync(wsInputsTpl)) {
        const wsInfo = inspectSafeSourcePath(wsInputsTpl, root, 'inputs/response-template');
        if (wsInfo.isDir && walkFiles(wsInfo.realPath, { exts: /\.(?:tex|sty|cls)$/i }).length > 0) {
          tplSource = 'workspace-inputs';
          tplSrcDirAbs = wsInfo.realPath;
        }
      }
      if (!tplSrcDirAbs) {
        tplSource = 'builtin';
        tplSrcDirAbs = path.join(pluginRoot(), 'assets', 'templates', 'response-letter');
      }
    }

    if (!fs.existsSync(tplSrcDirAbs)) {
      throw usageError(`revision-init: response template directory not found ("${tplSrcDirAbs}")`);
    }

    let tplMode = 'custom-tex';
    let stySha256 = null;
    const styCandidate = path.join(tplSrcDirAbs, 'response-template.sty');

    if (tplSource === 'builtin') {
      tplMode = 'standard-sty';
      const manifestCand = path.join(tplSrcDirAbs, 'template-manifest.json');
      const tplManifest = fs.existsSync(manifestCand) ? readJsonSafe(manifestCand) : null;
      if (!fs.existsSync(styCandidate) || !isPlainObject(tplManifest) || typeof tplManifest.stySha256 !== 'string') {
        errors.push('[TEMPLATE_STY_TAMPERED] Built-in response-letter template manifest or response-template.sty is missing');
      } else {
        stySha256 = sha256Buffer(fs.readFileSync(styCandidate));
        if (stySha256 !== tplManifest.stySha256) {
          errors.push(
            `[TEMPLATE_STY_TAMPERED] Built-in response-template.sty SHA-256 (${stySha256}) != manifest (${tplManifest.stySha256})`
          );
        }
      }
    } else if (fs.existsSync(styCandidate)) {
      tplMode = 'standard-sty';
      stySha256 = sha256Buffer(fs.readFileSync(styCandidate));
    }

    const respDestDirAbs = resolveInsideWorkspace('work/09-revisions/response-letter', root, 'response-letter');
    assertSafeOutputTarget(respDestDirAbs, respDestDirAbs, root, 'response-letter');
    fs.mkdirSync(respDestDirAbs, { recursive: true });

    const tplFiles =
      tplSource === 'builtin'
        ? walkFiles(tplSrcDirAbs).map((abs) => ({ abs, realPath: abs, rel: relPosix(tplSrcDirAbs, abs), name: path.basename(abs) }))
        : walkSafeReadOnlyTree(tplSrcDirAbs, tplSrcDirAbs, root, tplAllowExt, '--response-template');

    for (const tf of tplFiles) {
      if (tf.name.toLowerCase() === 'template-manifest.json') continue;
      if (LATEX_BUILD_GARBAGE_RE.test(tf.name)) continue;
      if (/^example-(?:modified-figure|manuscript-screenshot)\./i.test(tf.name)) continue;
      const destFile = path.join(respDestDirAbs, ...tf.rel.split('/'));
      assertSafeOutputTarget(destFile, respDestDirAbs, root, 'response-letter');
      // Idempotency: keep response-template.sty synced; do not overwrite existing edited .tex files
      if (!fs.existsSync(destFile) || TEMPLATE_MACRO_EXT_RE.test(tf.name)) {
        atomicWriteBuffer(destFile, fs.readFileSync(tf.realPath));
      }
    }

    // Instantiate reviewer-1..K.tex from reviewer-N.tex when contract is validated & standard-sty
    if (contractValidated && loadedContract && tplMode === 'standard-sty') {
      const { hasEditor, reviewerTokens } = parseReviewerTokensFromContract(loadedContract);
      const revTemplateSample = path.join(tplSrcDirAbs, 'responses', 'reviewer-N.tex');
      if (reviewerTokens.length > 0 && fs.existsSync(revTemplateSample)) {
        const sampleText = readText(revTemplateSample).replace(/\r\n?/g, '\n');
        for (const rt of reviewerTokens) {
          const targetRevTex = path.join(respDestDirAbs, 'responses', `reviewer-${rt.slug}.tex`);
          assertSafeOutputTarget(targetRevTex, respDestDirAbs, root, 'response-letter');
          if (!fs.existsSync(targetRevTex)) {
            const instantiated = sampleText.replace(/\\ReviewerSection\{N\}/g, `\\ReviewerSection{${rt.label}}`);
            atomicWriteFile(targetRevTex, instantiated);
          }
        }
        const unusedSampleInDest = path.join(respDestDirAbs, 'responses', 'reviewer-N.tex');
        if (fs.existsSync(unusedSampleInDest)) {
          try {
            fs.unlinkSync(unusedSampleInDest);
          } catch {
            /* ignore */
          }
        }
        const destMainTex = path.join(respDestDirAbs, 'main.tex');
        if (fs.existsSync(destMainTex)) {
          let mainContent = readText(destMainTex).replace(/\r\n?/g, '\n');
          if (mainContent.includes('responses/reviewer-N')) {
            const inputLines = reviewerTokens.map((rt) => `\\input{responses/reviewer-${rt.slug}}`).join('\n');
            mainContent = mainContent.replace(/^[ \t]*%?[ \t]*\\input\{responses\/reviewer-N\}.*$/m, inputLines);
            if (!hasEditor) {
              mainContent = mainContent.replace(/^[ \t]*\\input\{responses\/editor\}/m, '% \\input{responses/editor}');
            }
            assertSafeOutputTarget(destMainTex, respDestDirAbs, root, 'response-letter');
            atomicWriteFile(destMainTex, mainContent);
          }
        }
      }
    }

    rmObj.response_template_sty_sha256 = stySha256;
    rmObj.response_template_dir = relPosix(root, respDestDirAbs);
    responseTemplate = {
      source: tplSource,
      dir: relPosix(root, respDestDirAbs),
      mode: tplMode,
      stySha256,
    };
  }

  // Pre-generate work/09-revisions/response-letter/manuscript-aux-labels.tex if .aux already exists in workingCopy or sourcePaperDir
  let auxBridgeGenerated = false;
  let auxBridgePath = null;
  if (errors.length === 0) {
    let auxRes = callSubmoduleSafe(() =>
      buildManuscriptAuxBridge({
        manuscriptDir: workingCopyAbs,
        mainTexRel: mainTex,
        companionTargets,
      })
    );
    if (!auxRes.auxFound) {
      auxRes = callSubmoduleSafe(() =>
        buildManuscriptAuxBridge({
          manuscriptDir: srcInfo.realPath,
          mainTexRel: mainTex,
          companionTargets,
        })
      );
    }
    const respLetterDirAbs = resolveInsideWorkspace('work/09-revisions/response-letter', root, 'response-letter');
    if (auxRes.auxFound && (effectiveMode === 'review' || explicitRespTplInfo || auxRes.labels.length > 0 || auxRes.citations.length > 0 || fs.existsSync(respLetterDirAbs))) {
      assertSafeOutputTarget(respLetterDirAbs, respLetterDirAbs, root, 'response-letter');
      fs.mkdirSync(respLetterDirAbs, { recursive: true });
      const auxDestAbs = path.join(respLetterDirAbs, 'manuscript-aux-labels.tex');
      assertSafeOutputTarget(auxDestAbs, respLetterDirAbs, root, 'manuscript-aux-labels.tex');
      atomicWriteFile(auxDestAbs, auxRes.texContent);
      auxBridgeGenerated = true;
      auxBridgePath = relPosix(root, auxDestAbs);
    }
  }

  rmObj.updated_at = nowIso();
  assertSafeOutputTarget(rmPath, bbDir, root, 'resources-manifest');
  atomicWriteJson(rmPath, rmObj);

  if (errors.length === 0 && fs.existsSync(baselineAbs)) {
    const baselineRmAbs = path.join(baselineAbs, 'resources-manifest.json');
    assertSafeOutputTarget(baselineRmAbs, baselineAbs, root, 'baseline/resources-manifest.json');
    atomicWriteJson(baselineRmAbs, {
      schemaVersion: '1.0.0',
      sourcePaperDir: srcRelOrAbs,
      mainTex,
      companionTargets,
      writingStandards: wsManifestEntry,
      lockedRevisionFolderName,
      updatedAt: rmObj.updated_at,
    });

    for (const extraManifestRel of ['work/00-intake/resources-manifest.json', 'resources-manifest.json']) {
      const extraAbs = path.join(root, ...extraManifestRel.split('/'));
      if (fs.existsSync(extraAbs)) {
        try {
          const lst = fs.lstatSync(extraAbs);
          if (lst.isFile() && !lst.isSymbolicLink()) {
            const existingExtra = readJsonSafe(extraAbs);
            if (isPlainObject(existingExtra)) {
              existingExtra.writing_standards = wsManifestEntry;
              existingExtra.writingStandards = wsManifestEntry;
              existingExtra.companion_targets = companionTargets;
              existingExtra.companionTargets = companionTargets;
              assertSafeOutputTarget(extraAbs, path.dirname(extraAbs), root, extraManifestRel);
              atomicWriteJson(extraAbs, existingExtra);
            }
          }
        } catch {
          /* ignore non-critical optional root manifest update */
        }
      }
    }
  }

  // Plan shards & update .accept-paper-swarm/ownership.json
  let allReportOnly = false;
  let shards = [];
  let spineShard = null;
  let readOnlyChecks = [];
  let ownershipUpdated = false;

  const ownershipAbs = path.join(root, `.${slug}`, 'ownership.json');
  const wcRel = relPosix(root, workingCopyAbs);

  const injectSourceDeny = (ownMap) => {
    if (!srcInfo.insideRoot) return;
    const srcDenyGlob = `${srcRelOrAbs.replace(/\/+$/, '')}/**`;
    for (const [k, rule] of Object.entries(ownMap)) {
      if (FORBIDDEN_OBJECT_KEYS.has(k) || !isPlainObject(rule)) continue;
      const denies = Array.isArray(rule.deny) ? [...rule.deny] : [];
      if (!denies.includes(srcDenyGlob)) denies.push(srcDenyGlob);
      rule.deny = denies;
    }
  };

  if (effectiveContractSpec || isAmendMode) {
    if (contractValidated && loadedContract && errors.length === 0) {
      const planned = planDisjointRevisionShards(loadedContract);
      allReportOnly = planned.allReportOnly;
      shards = planned.shards;
      spineShard = planned.spineShard;
      readOnlyChecks = planned.readOnlyChecks;

      const own = buildDefaultOwnership();
      if (allReportOnly) {
        own['paper-reviser'].allow = own['paper-reviser'].allow.filter(
          (g) => g !== 'work/09-revisions/working-copy/**' && g !== 'work/09-revisions/sections/**'
        );
        for (const extraDeny of [
          `${wcRel}/**`,
          'work/09-revisions/working-copy/**',
          'work/09-revisions/sections/**',
          '**/terminology-glossary.*',
          '**/*.bib',
        ]) {
          if (!own['paper-reviser'].deny.includes(extraDeny)) own['paper-reviser'].deny.push(extraDeny);
        }
      } else {
        const reqById = new Map((loadedContract.requestedChanges || []).map((r) => [r.changeId, r]));
        const allAuthorizedWcPaths = new Set();
        const activeShards = [...(spineShard ? [spineShard] : []), ...shards];

        for (const sh of activeShards) {
          const shardAllow = [];
          for (const f of sh.files) {
            const p = `${wcRel}/${f}`;
            shardAllow.push(p);
            allAuthorizedWcPaths.add(p);
          }
          for (const cid of sh.changeIds) {
            const req = reqById.get(cid);
            if (!req) continue;
            for (const aux of Array.isArray(req.allowedAuxiliaryFiles) ? req.allowedAuxiliaryFiles : []) {
              const auxFile = normalizeContractRelPath(typeof aux === 'string' ? aux : aux?.file);
              if (auxFile && !TEMPLATE_MACRO_EXT_RE.test(auxFile)) {
                const p = `${wcRel}/${auxFile}`;
                if (!shardAllow.includes(p)) shardAllow.push(p);
                allAuthorizedWcPaths.add(p);
              }
            }
          }
          for (const nf of Array.isArray(loadedContract.allowedNewFiles) ? loadedContract.allowedNewFiles : []) {
            const normNf = normalizeContractRelPath(nf);
            if (normNf && !TEMPLATE_MACRO_EXT_RE.test(normNf)) {
              allAuthorizedWcPaths.add(`${wcRel}/${normNf}`);
            }
          }
          shardAllow.push(
            'work/09-revisions/trace/**',
            'work/09-revisions/response-letter/**',
            'work/09-revisions/reports/**',
            `work/blackboard/tickets/${sh.role}*.json`,
            'work/blackboard/tickets/paper-reviser*.json'
          );
          own[sh.role] = {
            allow: [...new Set(shardAllow)],
            deny: [...own['paper-reviser'].deny],
          };
        }

        own['paper-reviser'].allow = [
          ...allAuthorizedWcPaths,
          'work/09-revisions/trace/**',
          'work/09-revisions/response-letter/**',
          'work/09-revisions/reports/**',
          'work/blackboard/tickets/paper-reviser*.json',
        ];
      }
      injectSourceDeny(own);
      atomicWriteJson(ownershipAbs, own);
      ownershipUpdated = true;
    }
  } else if (srcInfo.insideRoot && errors.length === 0) {
    const own = fs.existsSync(ownershipAbs) ? readJsonSafe(ownershipAbs) || buildDefaultOwnership() : buildDefaultOwnership();
    injectSourceDeny(own);
    atomicWriteJson(ownershipAbs, own);
    ownershipUpdated = true;
  }

  const outObj = {
    ok: errors.length === 0,
    sourcePaperDir: srcRelOrAbs,
    workingCopyDir: wcRel,
    baselineDir: relPosix(root, baselineAbs),
    lockedRevisionFolderName,
    mainTex,
    companionTargets,
    writingStandards: wsManifestEntry,
    baselineProfilePath,
    inheritedVenue,
    responseTemplate,
    auxBridgeGenerated,
    auxBridgePath,
    contractValidated,
    contractSha256,
    sealedContractPath,
    sealedFrom,
    amended,
    amendmentRecord,
    consistencyLockValidated,
    consistencyLockSha256,
    sealedConsistencyLockPath,
    reviewMode: effectiveMode,
    scopeMode: effectiveScopeMode,
    allReportOnly,
    shards,
    spineShard,
    readOnlyChecks,
    ownershipUpdated,
    errors,
    warnings,
  };
  maybeWriteOutJson(outPath, root, outObj);
  return outObj;
}

// ---------------------------------------------------------------------------------------------
// Subcommand 15: revision-scope-audit
// ---------------------------------------------------------------------------------------------

function extractTexLabels(strippedTex) {
  const labels = new Set();
  const { braceCloseEnd } = buildBracketMatchMap(strippedTex);
  for (const m of strippedTex.matchAll(/\\label[ \t]*\{/g)) {
    const open = m.index + m[0].length - 1;
    const end = braceCloseEnd[open];
    if (end > open) {
      const k = strippedTex.slice(open + 1, end - 1).trim();
      if (k) labels.add(k);
    }
  }
  return labels;
}

function collectFulfilledTraceStatuses(tracesDirAbs, root) {
  const statusByReq = new Map();
  if (!tracesDirAbs || !fs.existsSync(tracesDirAbs)) return statusByReq;
  const info = inspectSafeSourcePath(tracesDirAbs, root, '--traces-dir');
  const files = info.isFile
    ? [{ realPath: info.realPath, name: path.basename(tracesDirAbs) }]
    : walkSafeSourceFiles(tracesDirAbs, root, '--traces-dir', 4).filter((e) => /\.json$/i.test(e.name));

  const recordItem = (item) => {
    if (!isPlainObject(item)) return;
    const cid = typeof item.changeId === 'string' ? item.changeId.trim() : typeof item.id === 'string' ? item.id.trim() : '';
    const st = typeof item.status === 'string' ? item.status.trim().toLowerCase() : typeof item.outcome === 'string' ? item.outcome.trim().toLowerCase() : '';
    if (cid && st) statusByReq.set(cid, st);
  };

  for (const tf of files) {
    const obj = readJsonSafe(tf.realPath);
    if (!obj) continue;
    if (Array.isArray(obj)) {
      for (const it of obj) recordItem(it);
    } else if (isPlainObject(obj)) {
      recordItem(obj);
      for (const arrKey of ['completedChanges', 'changes', 'items', 'traces', 'results', 'entries']) {
        if (Array.isArray(obj[arrKey])) {
          for (const it of obj[arrKey]) recordItem(it);
        }
      }
      for (const [k, v] of Object.entries(obj)) {
        if (/^REQ-\d+$/i.test(k)) {
          if (typeof v === 'string') statusByReq.set(k, v.trim().toLowerCase());
          else if (isPlainObject(v) && typeof v.status === 'string') statusByReq.set(k, v.status.trim().toLowerCase());
        }
      }
    }
  }
  return statusByReq;
}

function verifyInFileAnchorCorridors(baseTexNorm, revTexNorm, locsForFile, relFile, anchorErrorsOut = null) {
  const intervals = [];
  for (const loc of locsForFile) {
    const spans = findAnchorSpansLinear(baseTexNorm, loc);
    if (spans.length === 0) {
      if (Array.isArray(anchorErrorsOut)) {
        const msg = `[ANCHOR_NOT_FOUND] Anchor in "${relFile}" was not found in baseline file`;
        if (!anchorErrorsOut.includes(msg)) anchorErrorsOut.push(msg);
      }
    } else if (spans.length > 1) {
      if (Array.isArray(anchorErrorsOut)) {
        const msg = `[ANCHOR_NOT_UNIQUE] Anchor in "${relFile}" matched ${spans.length} times (must match === 1)`;
        if (!anchorErrorsOut.includes(msg)) anchorErrorsOut.push(msg);
      }
    } else {
      intervals.push(spans[0]);
    }
  }
  intervals.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const merged = [];
  for (const iv of intervals) {
    if (merged.length === 0 || iv[0] > merged[merged.length - 1][1]) {
      merged.push([iv[0], iv[1]]);
    } else if (iv[1] > merged[merged.length - 1][1]) {
      merged[merged.length - 1][1] = iv[1];
    }
  }

  const corridors = [];
  let cursor = 0;
  for (const [s, e] of merged) {
    corridors.push(baseTexNorm.slice(cursor, s));
    cursor = e;
  }
  corridors.push(baseTexNorm.slice(cursor));

  const revLineOf = buildLineIndex(revTexNorm);
  const violations = [];
  let rPos = 0;

  for (let ci = 0; ci < corridors.length; ci++) {
    const corr = corridors[ci];
    if (!corr) continue;
    const isFirst = ci === 0;
    const isLast = ci === corridors.length - 1;

    if (isFirst) {
      if (!revTexNorm.startsWith(corr)) {
        let diffIdx = 0;
        const lim = Math.min(revTexNorm.length, corr.length);
        while (diffIdx < lim && revTexNorm.charCodeAt(diffIdx) === corr.charCodeAt(diffIdx)) diffIdx++;
        violations.push({
          file: relFile,
          line: revLineOf(diffIdx),
          excerpt: revTexNorm.slice(diffIdx, diffIdx + 120).replace(/\s+/g, ' ').trim(),
        });
        return violations;
      }
      rPos = corr.length;
    } else if (isLast) {
      const expectedStart = revTexNorm.length - corr.length;
      if (expectedStart < rPos || !revTexNorm.endsWith(corr)) {
        const lineHint = revLineOf(Math.min(revTexNorm.length, Math.max(0, rPos)));
        violations.push({
          file: relFile,
          line: lineHint,
          excerpt: corr.trim().slice(0, 120).replace(/\s+/g, ' '),
        });
        return violations;
      }
      rPos = revTexNorm.length;
    } else {
      const nextIdx = revTexNorm.indexOf(corr, rPos);
      if (nextIdx < 0) {
        violations.push({
          file: relFile,
          line: revLineOf(Math.min(revTexNorm.length, rPos)),
          excerpt: corr.trim().slice(0, 120).replace(/\s+/g, ' '),
        });
        return violations;
      }
      rPos = nextIdx + corr.length;
    }
  }
  return violations;
}

function verifyDualLayerConsistencyCorridors(baseTexNorm, revTexNorm, locsForFile, relFile, compiledRules) {
  const baseLines = baseTexNorm.split('\n');
  const revLines = revTexNorm.split('\n');
  const hunks = computeDiffHunksLinear(baseLines, revLines);
  const outOfAnchorHits = [];
  const whitelistedHits = [];

  if (hunks.length === 0) {
    return { outOfAnchorHits, whitelistedHits };
  }

  if (!Array.isArray(locsForFile) || locsForFile.length === 0) {
    for (const h of hunks) {
      const baseSlice = baseLines.slice(h.baseStart, h.baseEnd).join('\n');
      const workSlice = revLines.slice(h.cleanStart, h.cleanEnd).join('\n');
      const lineNum = Math.min(revLines.length, h.cleanStart + 1);
      const res = inspectOutOfAnchorConsistencyDiff({
        relFile,
        baseSlice,
        workSlice,
        compiledRules,
      });
      if (res.whitelisted) {
        whitelistedHits.push({ file: relFile, line: lineNum, matchedRules: res.matchedRules });
      } else {
        outOfAnchorHits.push({
          file: relFile,
          line: lineNum,
          excerpt: (revLines[h.cleanStart] || workSlice || baseSlice).replace(/\s+/g, ' ').trim().slice(0, 120),
        });
      }
    }
    if (outOfAnchorHits.length > 0) {
      const wholeFileRes = inspectOutOfAnchorConsistencyDiff({
        relFile,
        baseSlice: baseTexNorm,
        workSlice: revTexNorm,
        compiledRules,
      });
      if (wholeFileRes.whitelisted) {
        return {
          outOfAnchorHits: [],
          whitelistedHits: [{ file: relFile, line: outOfAnchorHits[0].line, matchedRules: wholeFileRes.matchedRules }],
        };
      }
      return { outOfAnchorHits: [outOfAnchorHits[0]], whitelistedHits: [] };
    }
    return { outOfAnchorHits: [], whitelistedHits };
  }

  const rawIntervals = [];
  for (const loc of locsForFile) {
    const spans = findAnchorSpansLinear(baseTexNorm, loc);
    if (spans.length === 1) {
      const aBefore = typeof loc?.anchorBefore === 'string' ? loc.anchorBefore.replace(/\r\n?/g, '\n') : '';
      const aAfter = typeof loc?.anchorAfter === 'string' ? loc.anchorAfter.replace(/\r\n?/g, '\n') : '';
      rawIntervals.push({ start: spans[0][0], end: spans[0][1], aBefore, aAfter });
    }
  }
  rawIntervals.sort((a, b) => a.start - b.start || a.end - b.end);
  const merged = [];
  for (const iv of rawIntervals) {
    if (merged.length === 0 || iv.start > merged[merged.length - 1].end) {
      merged.push({ ...iv });
    } else if (iv.end > merged[merged.length - 1].end) {
      merged[merged.length - 1].end = iv.end;
      merged[merged.length - 1].aAfter = iv.aAfter;
    }
  }

  const bLineStart = new Int32Array(baseLines.length);
  const bLineEnd = new Int32Array(baseLines.length);
  let charOff = 0;
  for (let i = 0; i < baseLines.length; i++) {
    bLineStart[i] = charOff;
    bLineEnd[i] = charOff + baseLines[i].length;
    charOff = bLineEnd[i] + 1;
  }

  for (const h of hunks) {
    const hStart =
      h.baseStart < h.baseEnd
        ? bLineStart[h.baseStart]
        : h.baseStart < baseLines.length
          ? bLineStart[h.baseStart]
          : baseTexNorm.length;
    const hEnd = h.baseStart < h.baseEnd ? bLineEnd[h.baseEnd - 1] : hStart;
    const baseSlice = baseLines.slice(h.baseStart, h.baseEnd).join('\n');
    const workSlice = revLines.slice(h.cleanStart, h.cleanEnd).join('\n');
    const lineNum = Math.min(revLines.length, h.cleanStart + 1);

    const overlapping = merged.filter((iv) =>
      hStart === hEnd ? iv.start <= hStart && hStart <= iv.end : iv.end > hStart && iv.start < hEnd
    );

    if (overlapping.length === 0) {
      const res = inspectOutOfAnchorConsistencyDiff({
        relFile,
        baseSlice,
        workSlice,
        compiledRules,
      });
      if (res.whitelisted) {
        whitelistedHits.push({ file: relFile, line: lineNum, matchedRules: res.matchedRules });
      } else {
        outOfAnchorHits.push({
          file: relFile,
          line: lineNum,
          excerpt: (revLines[h.cleanStart] || workSlice || baseSlice).replace(/\s+/g, ' ').trim().slice(0, 120),
        });
        return { outOfAnchorHits, whitelistedHits: [] };
      }
      continue;
    }

    const firstIv = overlapping[0];
    const lastIv = overlapping[overlapping.length - 1];
    let workRem = workSlice;

    if (hStart < firstIv.start) {
      const reqPrefix = baseTexNorm.slice(hStart, firstIv.start);
      if (workRem.startsWith(reqPrefix)) {
        workRem = workRem.slice(reqPrefix.length);
      } else if (firstIv.aBefore && workRem.indexOf(firstIv.aBefore) >= 0) {
        const wIdx = workRem.indexOf(firstIv.aBefore);
        const pRes = inspectOutOfAnchorConsistencyDiff({
          relFile,
          baseSlice: reqPrefix,
          workSlice: workRem.slice(0, wIdx),
          compiledRules,
        });
        if (!pRes.whitelisted) {
          outOfAnchorHits.push({
            file: relFile,
            line: lineNum,
            excerpt: workRem.slice(0, 120).replace(/\s+/g, ' ').trim(),
          });
          return { outOfAnchorHits, whitelistedHits: [] };
        }
        whitelistedHits.push({ file: relFile, line: lineNum, matchedRules: pRes.matchedRules });
        workRem = workRem.slice(wIdx);
      } else {
        outOfAnchorHits.push({
          file: relFile,
          line: lineNum,
          excerpt: workRem.slice(0, 120).replace(/\s+/g, ' ').trim(),
        });
        return { outOfAnchorHits, whitelistedHits: [] };
      }
    }

    if (hEnd > lastIv.end) {
      const reqSuffix = baseTexNorm.slice(lastIv.end, hEnd);
      if (!workRem.endsWith(reqSuffix)) {
        if (lastIv.aAfter && workRem.lastIndexOf(lastIv.aAfter) >= 0) {
          const wEnd = workRem.lastIndexOf(lastIv.aAfter) + lastIv.aAfter.length;
          const sRes = inspectOutOfAnchorConsistencyDiff({
            relFile,
            baseSlice: reqSuffix,
            workSlice: workRem.slice(wEnd),
            compiledRules,
          });
          if (!sRes.whitelisted) {
            outOfAnchorHits.push({
              file: relFile,
              line: Math.min(revLines.length, Math.max(1, h.cleanEnd)),
              excerpt: workRem.slice(wEnd, wEnd + 120).replace(/\s+/g, ' ').trim(),
            });
            return { outOfAnchorHits, whitelistedHits: [] };
          }
          whitelistedHits.push({
            file: relFile,
            line: Math.min(revLines.length, Math.max(1, h.cleanEnd)),
            matchedRules: sRes.matchedRules,
          });
        } else {
          outOfAnchorHits.push({
            file: relFile,
            line: Math.min(revLines.length, Math.max(1, h.cleanEnd)),
            excerpt: reqSuffix.replace(/\s+/g, ' ').trim().slice(0, 120),
          });
          return { outOfAnchorHits, whitelistedHits: [] };
        }
      }
    }
  }

  return { outOfAnchorHits, whitelistedHits };
}

export function revisionScopeAudit({
  cwd = process.cwd(),
  sourcePaperDir,
  allowExternalInput = false,
  baselineDir,
  baseline,
  workingCopyDir,
  workingCopy,
  revisedDir,
  contractPath,
  contract,
  consistencyLockPath,
  consistencyLock = null,
  tracesDir,
  outPath,
} = {}) {
  if (!cwd || typeof cwd !== 'string') throw usageError('revision-scope-audit: --cwd is required');
  const root = path.resolve(cwd);
  if (hasWindowsAdsStream(cwd, root)) throw usageError('revision-scope-audit: NTFS alternate data stream paths are rejected');
  if (!fs.existsSync(root)) throw usageError(`revision-scope-audit: --cwd not found "${cwd}"`);

  if (!sourcePaperDir) throw usageError('revision-scope-audit: --source-paper-dir is required');
  const srcInfo = resolveReadOnlySourceEntry(sourcePaperDir, root, '--source-paper-dir', {
    allowExternalInput,
    expectDir: true,
  });

  const baseSpec = baselineDir || baseline;
  if (!baseSpec) throw usageError('revision-scope-audit: --baseline-dir is required');
  const baseCandAbs = resolveInsideWorkspace(baseSpec, root, '--baseline-dir', { mustExist: true });
  const baseCandInfo = inspectSafeSourcePath(baseCandAbs, root, '--baseline-dir');
  const baseDirAbs = baseCandInfo.isFile ? path.dirname(baseCandAbs) : baseCandAbs;
  const srcShaJsonAbs = path.join(baseDirAbs, 'source-tree-sha256.json');
  const wcShaJsonAbs = path.join(baseDirAbs, 'working-copy-sha256.json');
  const snapshotDirAbs = path.join(baseDirAbs, 'snapshot');
  if (!fs.existsSync(srcShaJsonAbs) || !fs.existsSync(wcShaJsonAbs)) {
    throw usageError(`revision-scope-audit: missing source-tree-sha256.json or working-copy-sha256.json in "${relPosix(root, baseDirAbs)}"`);
  }

  const wcSpec = workingCopyDir || workingCopy || revisedDir;
  if (!wcSpec) throw usageError('revision-scope-audit: --working-copy is required');
  const wcAbs = resolveInsideWorkspace(wcSpec, root, '--working-copy', { mustExist: true });
  const wcInfo = inspectSafeSourcePath(wcAbs, root, '--working-copy');
  if (!wcInfo.isDir) throw usageError('revision-scope-audit: --working-copy must be a directory');

  const cSpec = contractPath || contract;
  if (!cSpec) throw usageError('revision-scope-audit: --contract is required');
  const parsedC = loadAndParseRevisionContract(cSpec, root, '--contract');

  const tracesAbs = tracesDir ? resolveInsideWorkspace(tracesDir, root, '--traces-dir', { mustExist: true }) : null;

  const errors = [];
  const warnings = [];
  const sourceDiffs = [];
  const unauthorizedModifiedFiles = [];
  const unauthorizedAddedFiles = [];
  const unauthorizedDeletedFiles = [];
  const outOfAnchorChanges = [];
  const consistencyWhitelistedChanges = [];
  const eolOrBomDrift = [];
  const deletedLabels = [];
  const brokenBibKeys = [];
  const unfulfilledReviseReqs = [];

  if (parsedC.parseError) {
    errors.push(parsedC.parseError);
  } else {
    const vRes = validateRevisionContractV11(parsedC.contract, snapshotDirAbs);
    for (const ve of vRes.errors) {
      if (!errors.includes(ve)) errors.push(ve);
    }
    warnings.push(...vRes.warnings);
  }
  const contractObj = isPlainObject(parsedC.contract) ? parsedC.contract : {};
  const reqs = Array.isArray(contractObj.requestedChanges) ? contractObj.requestedChanges : [];
  const rawScopeMode = contractObj.scopeMode ?? contractObj.revisionScopeMode ?? 'strict_explicit_only';
  const scopeMode = rawScopeMode === 'full_user_requested' ? 'full_user_requested' : 'strict_explicit_only';
  const allReportOnly = reqs.length > 0 && reqs.every((r) => isPlainObject(r) && r.action === 'report_only');

  // Resolve optional dual-layer consistency-lock.json
  let validatedConsistencyLock = null;
  if (isPlainObject(consistencyLock)) {
    const lv = callSubmoduleSafe(() => validateConsistencyLockSchema(consistencyLock));
    errors.push(...lv.errors);
    warnings.push(...lv.warnings);
    if (lv.valid) validatedConsistencyLock = lv.normalized;
  } else if (consistencyLockPath) {
    const parsedLock = loadAndParseConsistencyLock(consistencyLockPath, root, '--consistency-lock');
    if (parsedLock.parseError) {
      errors.push(parsedLock.parseError);
    } else {
      const lv = callSubmoduleSafe(() => validateConsistencyLockSchema(parsedLock.lockObj));
      errors.push(...lv.errors);
      warnings.push(...lv.warnings);
      if (lv.valid) validatedConsistencyLock = lv.normalized;
    }
  } else if (!allReportOnly) {
    const contractLockRel =
      typeof contractObj.consistencyLockPath === 'string' && contractObj.consistencyLockPath.trim()
        ? normalizeContractRelPath(contractObj.consistencyLockPath)
        : null;
    if (contractLockRel) {
      if (contractLockRel !== 'work/09-revisions/consistency-lock.json') {
        errors.push(
          `[CONSISTENCY_LOCK_UNSEALED_PATH] Contract consistencyLockPath "${contractObj.consistencyLockPath}" must target sealed TCB path "work/09-revisions/consistency-lock.json"`
        );
      } else if (fs.existsSync(path.join(root, 'work', '09-revisions', 'consistency-lock.json'))) {
        const parsedLock = loadAndParseConsistencyLock('work/09-revisions/consistency-lock.json', root, 'consistencyLockPath');
        if (parsedLock.parseError) errors.push(parsedLock.parseError);
        else {
          const lv = callSubmoduleSafe(() => validateConsistencyLockSchema(parsedLock.lockObj));
          errors.push(...lv.errors);
          warnings.push(...lv.warnings);
          if (lv.valid) validatedConsistencyLock = lv.normalized;
        }
      } else {
        errors.push('[CONSISTENCY_LOCK_NOT_FOUND] Contract references "work/09-revisions/consistency-lock.json" which does not exist');
      }
    } else if (
      Array.isArray(contractObj.globalConsistencyRules) &&
      contractObj.globalConsistencyRules.length > 0 &&
      fs.existsSync(path.join(root, 'work', '09-revisions', 'consistency-lock.json'))
    ) {
      const parsedLock = loadAndParseConsistencyLock('work/09-revisions/consistency-lock.json', root, 'consistencyLockPath');
      if (!parsedLock.parseError) {
        const lv = callSubmoduleSafe(() => validateConsistencyLockSchema(parsedLock.lockObj));
        if (lv.valid) validatedConsistencyLock = lv.normalized;
      }
    }
  }

  const compiledConsistencyRules =
    !allReportOnly && (validatedConsistencyLock || Array.isArray(contractObj.globalConsistencyRules))
      ? callSubmoduleSafe(() =>
          compileConsistencyTransformRules({
            consistencyLock: validatedConsistencyLock,
            contractRules: contractObj.globalConsistencyRules,
          })
        )
      : [];

  // Engine 1: Source paper 100% untouched bijection
  const srcTreeBase = readJsonSafe(srcShaJsonAbs) || { files: [] };
  const srcBaseMap = new Map((Array.isArray(srcTreeBase.files) ? srcTreeBase.files : []).map((f) => [f.rel, f]));
  const curSrcWalk = walkSafeReadOnlyTree(srcInfo.abs, srcInfo.realPath, root, allowExternalInput, '--source-paper-dir');
  const curSrcMap = new Map();
  for (const e of curSrcWalk) {
    const sha = sha256Buffer(fs.readFileSync(e.realPath));
    curSrcMap.set(e.rel, sha);
    if (!srcBaseMap.has(e.rel)) {
      sourceDiffs.push({ file: e.rel, kind: 'added' });
    } else if (srcBaseMap.get(e.rel).sha256 !== sha) {
      sourceDiffs.push({ file: e.rel, kind: 'modified' });
    }
  }
  for (const rel of srcBaseMap.keys()) {
    if (!curSrcMap.has(rel)) {
      sourceDiffs.push({ file: rel, kind: 'deleted' });
    }
  }
  const sourcePaperUntouched = sourceDiffs.length === 0;
  if (!sourcePaperUntouched) {
    errors.push(
      `[SOURCE_PAPER_MODIFIED] Original source paper directory was mutated (SOURCE_DIR_MUTATED): ${sourceDiffs.map((d) => `${d.kind}:${d.file}`).slice(0, 6).join(', ')}`
    );
  }

  // Scan working copy
  const wcBaseObj = readJsonSafe(wcShaJsonAbs) || { files: [] };
  const wcBaseMap = new Map((Array.isArray(wcBaseObj.files) ? wcBaseObj.files : []).map((f) => [f.rel, f]));
  const curWcWalk = walkSafeSourceFiles(wcAbs, root, '--working-copy').filter(
    (e) => !LATEX_BUILD_GARBAGE_RE.test(e.name) && !e.rel.split('/').some((seg) => seg.toLowerCase() === '.flowcopilot-revision')
  );
  const curWcMap = new Map();
  for (const e of curWcWalk) {
    const buf = fs.readFileSync(e.realPath);
    const enc = inspectBufferEncodingAndEol(buf);
    curWcMap.set(e.rel, { ...e, bytes: buf.length, sha256: sha256Buffer(buf), eolStyle: enc.eolStyle, hasBom: enc.hasBom });
  }

  // Build authorized sets from contract
  const authorizedSet = new Set();
  const deletableSet = new Set();
  const creatableSet = new Set();
  const locationsByFile = new Map();
  let anyAllowBib = false;
  let anyAllowLinkedSpine = false;

  if (!allReportOnly) {
    for (const nf of Array.isArray(contractObj.allowedNewFiles) ? contractObj.allowedNewFiles : []) {
      const norm = normalizeContractRelPath(nf);
      if (norm && !TEMPLATE_MACRO_EXT_RE.test(norm)) {
        authorizedSet.add(norm);
        creatableSet.add(norm);
      }
    }
    for (const extraList of [contractObj.companionTargets, contractObj.syncAllowedFiles]) {
      for (const rawExtra of Array.isArray(extraList) ? extraList : []) {
        const normExtra = normalizeContractRelPath(rawExtra);
        if (normExtra && /\.tex$/i.test(normExtra) && !TEMPLATE_MACRO_EXT_RE.test(normExtra)) {
          authorizedSet.add(normExtra);
        }
      }
    }
    for (const r of reqs) {
      if (!isPlainObject(r) || r.action !== 'revise') continue;
      if (r.allowBibChange === true) anyAllowBib = true;
      if (r.allowLinkedSectionChange === true) anyAllowLinkedSpine = true;
      for (const rf of Array.isArray(r.allowedFiles) ? r.allowedFiles : []) {
        const norm = normalizeContractRelPath(rf);
        if (!norm || TEMPLATE_MACRO_EXT_RE.test(norm)) continue;
        authorizedSet.add(norm);
        if (r.operation === 'delete') deletableSet.add(norm);
        if (r.operation === 'insert') creatableSet.add(norm);
      }
      for (const aux of Array.isArray(r.allowedAuxiliaryFiles) ? r.allowedAuxiliaryFiles : []) {
        const rawAux = typeof aux === 'string' ? aux : isPlainObject(aux) ? aux.file : null;
        const norm = normalizeContractRelPath(rawAux);
        if (!norm || TEMPLATE_MACRO_EXT_RE.test(norm)) continue;
        authorizedSet.add(norm);
        if (typeof aux === 'string' || aux.allowCreate !== false) creatableSet.add(norm);
        if (isPlainObject(aux) && aux.allowDelete === true) deletableSet.add(norm);
      }
      for (const loc of Array.isArray(r.allowedLocations) ? r.allowedLocations : []) {
        if (!isPlainObject(loc)) continue;
        const lf = normalizeContractRelPath(loc.file);
        if (!lf) continue;
        if (!locationsByFile.has(lf)) locationsByFile.set(lf, []);
        locationsByFile.get(lf).push(loc);
      }
    }
    if (anyAllowBib) {
      for (const rel of wcBaseMap.keys()) {
        if (/\.bib$/i.test(rel)) authorizedSet.add(rel);
      }
    }
  }

  const authorizedFiles = [...authorizedSet].sort();

  // Engine 2 & Engine 3: Pure report_only (0,0,0) conservation + Unauthorized / Template file SHA-256 lock
  const changedWcFiles = new Set();
  const consistencyOnlyAuthorizedFiles = new Set();

  for (const [rel, curRec] of curWcMap.entries()) {
    const baseRec = wcBaseMap.get(rel);
    if (!baseRec) {
      changedWcFiles.add(rel);
      if (allReportOnly || !creatableSet.has(rel)) {
        unauthorizedAddedFiles.push(rel);
        if (!allReportOnly) {
          errors.push(`[UNAUTHORIZED_FILE_ADDED] File "${rel}" was added outside contract authorization`);
        }
      }
      continue;
    }
    if (curRec.sha256 !== baseRec.sha256) {
      changedWcFiles.add(rel);
      if (TEMPLATE_MACRO_EXT_RE.test(rel)) {
        unauthorizedModifiedFiles.push(rel);
        errors.push(`[TEMPLATE_FILE_MODIFIED] Official template file "${rel}" was modified`);
      } else if (allReportOnly) {
        unauthorizedModifiedFiles.push(rel);
      } else if (!authorizedSet.has(rel)) {
        // Under Layer-2 sealed consistency lock, check if an unanchored .tex file contains ONLY zero-residual consistency fixes
        const snapFileAbs = path.join(snapshotDirAbs, ...rel.split('/'));
        let whitelistedUnlisted = false;
        if (compiledConsistencyRules.length > 0 && /\.tex$/i.test(rel) && fs.existsSync(snapFileAbs)) {
          const baseTexNorm = readText(snapFileAbs).replace(/\r\n?/g, '\n');
          const revTexNorm = readText(curRec.realPath).replace(/\r\n?/g, '\n');
          const cRes = verifyDualLayerConsistencyCorridors(baseTexNorm, revTexNorm, [], rel, compiledConsistencyRules);
          if (cRes.outOfAnchorHits.length === 0 && cRes.whitelistedHits.length > 0) {
            whitelistedUnlisted = true;
            consistencyOnlyAuthorizedFiles.add(rel);
            consistencyWhitelistedChanges.push(...cRes.whitelistedHits);
          } else if (cRes.outOfAnchorHits.length > 0) {
            for (const ch of cRes.outOfAnchorHits) {
              outOfAnchorChanges.push(ch);
              errors.push(`[OUT_OF_ANCHOR_CHANGE] ${ch.file}:${ch.line}: unapproved edit outside consistency-lock rules ("${ch.excerpt}")`);
            }
          }
        }
        if (!whitelistedUnlisted) {
          unauthorizedModifiedFiles.push(rel);
          errors.push(`[UNAUTHORIZED_FILE_MODIFIED] File "${rel}" was modified outside contract allowedFiles`);
        }
      }
    }
  }

  for (const rel of wcBaseMap.keys()) {
    if (!curWcMap.has(rel)) {
      changedWcFiles.add(rel);
      if (TEMPLATE_MACRO_EXT_RE.test(rel)) {
        unauthorizedDeletedFiles.push(rel);
        errors.push(`[TEMPLATE_FILE_MODIFIED] Official template file "${rel}" was deleted`);
      } else if (allReportOnly || !deletableSet.has(rel)) {
        unauthorizedDeletedFiles.push(rel);
        if (!allReportOnly) {
          errors.push(`[UNAUTHORIZED_FILE_DELETED] File "${rel}" was deleted without delete authorization`);
        }
      }
    }
  }

  let glossaryMutated = false;
  if (typeof wcBaseObj.glossaryRealPath === 'string' && typeof wcBaseObj.glossarySha256 === 'string') {
    if (!fs.existsSync(wcBaseObj.glossaryRealPath)) {
      glossaryMutated = true;
    } else {
      const curGSha = sha256Buffer(fs.readFileSync(wcBaseObj.glossaryRealPath));
      if (curGSha !== wcBaseObj.glossarySha256) glossaryMutated = true;
    }
  }

  if (
    allReportOnly &&
    (unauthorizedModifiedFiles.length > 0 || unauthorizedAddedFiles.length > 0 || unauthorizedDeletedFiles.length > 0 || glossaryMutated)
  ) {
    errors.push(
      `[PURE_REPORT_ONLY_VIOLATION] Contract is pure report_only (0,0,0 byte lock), but mutations occurred (modified=${unauthorizedModifiedFiles.length}, added=${unauthorizedAddedFiles.length}, deleted=${unauthorizedDeletedFiles.length}, glossaryMutated=${glossaryMutated})`
    );
  }

  // Engine 4: EOL/BOM conservation, Dual-layer In-file anchor + consistency corridor, \label conservation, .bib key conservation
  for (const rel of changedWcFiles) {
    const baseRec = wcBaseMap.get(rel);
    const curRec = curWcMap.get(rel);
    if (!baseRec || !curRec) continue;

    const eolChanged =
      (baseRec.eolStyle === 'CRLF' && curRec.eolStyle !== 'CRLF' && curRec.eolStyle !== 'NONE') ||
      (baseRec.eolStyle === 'LF' && curRec.eolStyle !== 'LF' && curRec.eolStyle !== 'NONE');
    const bomChanged = Boolean(baseRec.hasBom) !== Boolean(curRec.hasBom);
    if (eolChanged || bomChanged) {
      eolOrBomDrift.push({
        file: rel,
        expectedEol: baseRec.eolStyle,
        actualEol: curRec.eolStyle,
        expectedBom: Boolean(baseRec.hasBom),
        actualBom: Boolean(curRec.hasBom),
      });
      errors.push(
        `[EOL_OR_BOM_DRIFT] File "${rel}" drifted in line endings or UTF-8 BOM (expected ${baseRec.eolStyle}/bom=${Boolean(baseRec.hasBom)}, got ${curRec.eolStyle}/bom=${Boolean(curRec.hasBom)})`
      );
    }

    const snapFileAbs = path.join(snapshotDirAbs, ...rel.split('/'));
    if (/\.tex$/i.test(rel) && fs.existsSync(snapFileAbs)) {
      const baseTexNorm = readText(snapFileAbs).replace(/\r\n?/g, '\n');
      const revTexNorm = readText(curRec.realPath).replace(/\r\n?/g, '\n');

      // Dual-layer Anchor + Consistency corridor check on authorized .tex files
      if (scopeMode === 'strict_explicit_only' && authorizedSet.has(rel) && !consistencyOnlyAuthorizedFiles.has(rel)) {
        const locs = locationsByFile.get(rel) || [];
        if (locs.length > 0) {
          const anchorErrs = [];
          const corridorHits = verifyInFileAnchorCorridors(baseTexNorm, revTexNorm, locs, rel, anchorErrs);
          for (const ae of anchorErrs) {
            if (!errors.some((e) => e.includes('[ANCHOR_NOT_') && e.includes(`"${rel}"`))) {
              errors.push(ae);
            }
          }
          if (corridorHits.length > 0) {
            if (compiledConsistencyRules.length > 0 && anchorErrs.length === 0) {
              const dualRes = verifyDualLayerConsistencyCorridors(
                baseTexNorm,
                revTexNorm,
                locs,
                rel,
                compiledConsistencyRules
              );
              if (dualRes.outOfAnchorHits.length === 0) {
                consistencyWhitelistedChanges.push(...dualRes.whitelistedHits);
              } else {
                for (const ch of dualRes.outOfAnchorHits) {
                  outOfAnchorChanges.push(ch);
                  errors.push(
                    `[OUT_OF_ANCHOR_CHANGE] ${ch.file}:${ch.line}: edit occurred outside authorized anchorBefore..anchorAfter corridor and failed consistency-lock zero-residual reduction ("${ch.excerpt}")`
                  );
                }
              }
            } else {
              for (const ch of corridorHits) {
                outOfAnchorChanges.push(ch);
                errors.push(
                  `[OUT_OF_ANCHOR_CHANGE] ${ch.file}:${ch.line}: edit occurred outside authorized anchorBefore..anchorAfter corridor ("${ch.excerpt}")`
                );
              }
            }
          }
        } else if (!(anyAllowLinkedSpine && isSpineTexFile(rel))) {
          if (compiledConsistencyRules.length > 0) {
            const dualRes = verifyDualLayerConsistencyCorridors(
              baseTexNorm,
              revTexNorm,
              [],
              rel,
              compiledConsistencyRules
            );
            if (dualRes.outOfAnchorHits.length === 0 && dualRes.whitelistedHits.length > 0) {
              consistencyWhitelistedChanges.push(...dualRes.whitelistedHits);
            } else {
              const hit = dualRes.outOfAnchorHits[0] || {
                file: rel,
                line: [...computeChangedLineNumbers(baseTexNorm, revTexNorm)][0] || 1,
                excerpt: '',
              };
              outOfAnchorChanges.push(hit);
              errors.push(
                `[OUT_OF_ANCHOR_CHANGE] ${rel}:${hit.line}: file modified under strict_explicit_only without allowedLocations anchor and failed consistency-lock zero-residual reduction`
              );
            }
          } else {
            const changedLns = [...computeChangedLineNumbers(baseTexNorm, revTexNorm)];
            const firstLn = changedLns[0] || 1;
            outOfAnchorChanges.push({
              file: rel,
              line: firstLn,
              excerpt: (revTexNorm.split('\n')[firstLn - 1] || '').trim().slice(0, 120),
            });
            errors.push(`[OUT_OF_ANCHOR_CHANGE] ${rel}:${firstLn}: file modified under strict_explicit_only without any allowedLocations anchor`);
          }
        }
      }

      // Existing \label conservation
      if (!deletableSet.has(rel)) {
        const baseLabels = extractTexLabels(stripTexComments(baseTexNorm));
        const revLabels = extractTexLabels(stripTexComments(revTexNorm));
        for (const lbl of baseLabels) {
          if (!revLabels.has(lbl)) {
            deletedLabels.push({ file: rel, label: lbl });
            errors.push(`[DELETED_EXISTING_LABEL] ${rel}: existing \\label{${lbl}} was deleted`);
          }
        }
      }
    }

    if (/\.bib$/i.test(rel) && fs.existsSync(snapFileAbs)) {
      const baseBib = parseBibtex(readText(snapFileAbs));
      const curBib = parseBibtex(readText(curRec.realPath));
      const curKeys = new Set(curBib.entries.map((e) => e.key));
      for (const be of baseBib.entries) {
        if (be.key && !curKeys.has(be.key)) {
          brokenBibKeys.push({ file: rel, key: be.key });
          errors.push(`[BROKEN_BIB_KEYS] ${rel}: existing citation key "${be.key}" was deleted or renamed`);
        }
      }
    }
  }

  // Also check deleted .bib files for broken keys
  for (const rel of wcBaseMap.keys()) {
    if (/\.bib$/i.test(rel) && !curWcMap.has(rel)) {
      const snapFileAbs = path.join(snapshotDirAbs, ...rel.split('/'));
      if (fs.existsSync(snapFileAbs)) {
        const baseBib = parseBibtex(readText(snapFileAbs));
        for (const be of baseBib.entries) {
          if (be.key) {
            brokenBibKeys.push({ file: rel, key: be.key });
            errors.push(`[BROKEN_BIB_KEYS] ${rel}: bibliography file deleted, breaking key "${be.key}"`);
          }
        }
      }
    }
  }

  // Engine 5: Fulfilled revise REQ check
  const traceStatuses = collectFulfilledTraceStatuses(tracesAbs, root);
  const bibFileRels = [...wcBaseMap.keys()].filter((r) => /\.bib$/i.test(r));
  for (const r of reqs) {
    if (!isPlainObject(r) || r.action !== 'revise') continue;
    const cid = r.changeId;
    const tStatus = traceStatuses.get(cid);
    if (tStatus === 'clarified_no_edit' || tStatus === 'pending_material') continue;

    const candidateFiles = [
      ...(Array.isArray(r.allowedFiles) ? r.allowedFiles : []).map(normalizeContractRelPath).filter(Boolean),
      ...(Array.isArray(r.allowedAuxiliaryFiles) ? r.allowedAuxiliaryFiles : [])
        .map((x) => normalizeContractRelPath(typeof x === 'string' ? x : x?.file))
        .filter(Boolean),
      ...(r.allowBibChange === true ? bibFileRels : []),
    ];
    const touchedAny = candidateFiles.some((f) => changedWcFiles.has(f));
    if (!touchedAny) {
      unfulfilledReviseReqs.push(cid);
      errors.push(
        `[UNFULFILLED_REVISE_REQ] ${cid} (action="revise") produced zero file changes and has no "clarified_no_edit"/"pending_material" trace justification`
      );
    }
  }

  const outObj = {
    ok: errors.length === 0,
    sourcePaperUntouched,
    sourceDiffs,
    allReportOnly,
    authorizedFiles,
    unauthorizedModifiedFiles,
    unauthorizedAddedFiles,
    unauthorizedDeletedFiles,
    outOfAnchorChanges,
    consistencyWhitelistedChanges,
    eolOrBomDrift,
    deletedLabels,
    brokenBibKeys,
    unfulfilledReviseReqs,
    errors,
    warnings,
  };
  maybeWriteOutJson(outPath, root, outObj);
  return outObj;
}

// ---------------------------------------------------------------------------------------------
// Subcommand 16: marked-manuscript (prepare | verify + MH-1..MH-8 + 100% stripped token identity)
// ---------------------------------------------------------------------------------------------

const APS_MARKUP_BEGIN_SENTINEL = '%% BEGIN_APS_REVISION_MARKUP';
const APS_MARKUP_END_SENTINEL = '%% END_APS_REVISION_MARKUP';

const APS_REVISION_PREAMBLE_BLOCK = [
  APS_MARKUP_BEGIN_SENTINEL,
  '\\makeatletter',
  '\\@ifpackageloaded{xcolor}{}{% ',
  '  \\@ifpackageloaded{color}{}{\\usepackage{xcolor}}%',
  '}',
  '\\@ifpackageloaded{xcolor}{%',
  '  \\definecolor{revisionblue}{RGB}{0,0,255}%',
  '  \\definecolor{authorcheckorange}{RGB}{230,97,0}%',
  '}{%',
  '  \\definecolor{revisionblue}{rgb}{0,0,1}%',
  '  \\definecolor{authorcheckorange}{rgb}{0.902,0.380,0}%',
  '}',
  '\\newif\\ifAPSInAuthorCheck',
  '\\APSInAuthorCheckfalse',
  '\\DeclareRobustCommand{\\authorcheck}[1]{%',
  '  \\leavevmode\\begingroup',
  '  \\APSInAuthorChecktrue',
  '  \\normalfont\\upshape\\bfseries\\color{authorcheckorange}[#1]%',
  '  \\endgroup',
  '}',
  '\\DeclareRobustCommand{\\apsrev}[1]{%',
  '  \\ifAPSInAuthorCheck',
  '    #1%',
  '  \\else',
  '    \\leavevmode\\begingroup\\color{revisionblue}#1\\endgroup',
  '  \\fi',
  '}',
  '\\newenvironment{apsrevblock}{%',
  '  \\par\\begingroup',
  '  \\ifAPSInAuthorCheck\\else\\color{revisionblue}\\fi',
  '  \\ignorespaces',
  '}{%',
  '  \\par\\endgroup\\ignorespacesafterend',
  '}',
  '\\@ifpackageloaded{hyperref}{%',
  '  \\pdfstringdefDisableCommands{%',
  '    \\def\\apsrev#1{#1}%',
  '    \\def\\authorcheck#1{[#1]}%',
  '  }%',
  '}{}',
  '\\makeatother',
  APS_MARKUP_END_SENTINEL,
].join('\n').replace('% \n', '%\n');

export function stripRevisionMarkup(tex) {
  let src = String(tex || '');
  // 1. Remove sentinel preamble block linearly
  while (true) {
    const bIdx = src.indexOf(APS_MARKUP_BEGIN_SENTINEL);
    if (bIdx < 0) break;
    const eIdx = src.indexOf(APS_MARKUP_END_SENTINEL, bIdx + APS_MARKUP_BEGIN_SENTINEL.length);
    if (eIdx < 0) break;
    let stop = eIdx + APS_MARKUP_END_SENTINEL.length;
    if (src[stop] === '\r') stop++;
    if (src[stop] === '\n') stop++;
    src = src.slice(0, bIdx) + src.slice(stop);
  }

  // 2. Remove apsrevblock environment tags
  src = src
    .replace(/\\begin\{apsrevblock\}[ \t]*\r?\n?/g, '')
    .replace(/\\end\{apsrevblock\}[ \t]*\r?\n?/g, '');

  // 3. Single-pass O(N) stack unwrap of \apsrev{...} and {\color{revisionblue}...}
  const { braceCloseEnd } = buildBracketMatchMap(src);
  const skipIndices = new Set();
  const skipRanges = [];
  let i = 0;
  const n = src.length;
  while (i < n) {
    if (src.charCodeAt(i) === 92) {
      if (src.startsWith('\\apsrev', i) && !/[A-Za-z@]/.test(src[i + 7] || '')) {
        let j = i + 7;
        while (j < n && (src[j] === ' ' || src[j] === '\t')) j++;
        if (src[j] === '{' && braceCloseEnd[j] > j) {
          skipRanges.push([i, j + 1]);
          skipIndices.add(braceCloseEnd[j] - 1);
          i = j + 1;
          continue;
        }
      } else if (src.startsWith('\\color{revisionblue}', i)) {
        let endCmd = i + '\\color{revisionblue}'.length;
        if (src[endCmd] === ' ') endCmd++;
        skipRanges.push([i, endCmd]);
        i = endCmd;
        continue;
      }
      i += 2;
      continue;
    }
    if (src.charCodeAt(i) === 123 && src.startsWith('{\\color{revisionblue}', i) && braceCloseEnd[i] > i) {
      let endCmd = i + '{\\color{revisionblue}'.length;
      if (src[endCmd] === ' ') endCmd++;
      skipRanges.push([i, endCmd]);
      skipIndices.add(braceCloseEnd[i] - 1);
      i = endCmd;
      continue;
    }
    i++;
  }

  if (skipRanges.length === 0 && skipIndices.size === 0) return src;

  const maskMap = new Uint8Array(n);
  for (const [s, e] of skipRanges) {
    for (let k = s; k < e; k++) maskMap[k] = 1;
  }
  for (const idx of skipIndices) maskMap[idx] = 1;

  const chunks = [];
  let runStart = -1;
  for (let k = 0; k < n; k++) {
    if (maskMap[k] === 0) {
      if (runStart < 0) runStart = k;
    } else if (runStart >= 0) {
      chunks.push(src.slice(runStart, k));
      runStart = -1;
    }
  }
  if (runStart >= 0) chunks.push(src.slice(runStart));
  return chunks.join('');
}

function tokenizeTexLexical(strippedTex) {
  const tokens = [];
  const lineOf = buildLineIndex(strippedTex);
  const n = strippedTex.length;
  let i = 0;
  while (i < n) {
    const ch = strippedTex[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (ch === '\\') {
      if (i + 1 < n && /[A-Za-z@]/.test(strippedTex[i + 1])) {
        let j = i + 2;
        while (j < n && /[A-Za-z@]/.test(strippedTex[j])) j++;
        if (strippedTex[j] === '*') j++;
        tokens.push({ tok: strippedTex.slice(i, j), pos: i, line: lineOf(i) });
        i = j;
      } else if (i + 1 < n) {
        tokens.push({ tok: strippedTex.slice(i, i + 2), pos: i, line: lineOf(i) });
        i += 2;
      } else {
        tokens.push({ tok: '\\', pos: i, line: lineOf(i) });
        i++;
      }
      continue;
    }
    if ('{}[]&$#^_~'.includes(ch)) {
      tokens.push({ tok: ch, pos: i, line: lineOf(i) });
      i++;
      continue;
    }
    let j = i + 1;
    while (j < n && !/[\s\\{}[\]&$#^_~]/.test(strippedTex[j])) j++;
    tokens.push({ tok: strippedTex.slice(i, j), pos: i, line: lineOf(i) });
    i = j;
  }
  return tokens;
}

function scanMarkupSyntaxHazards(rawMarkedTex, relFile) {
  const hazards = [];
  const normRaw = String(rawMarkedTex || '').replace(/\r\n?/g, '\n');
  const rawLineOf = buildLineIndex(normRaw);

  // MH-1: \usepackage[...]{xcolor} inside injected preamble block
  const bSent = normRaw.indexOf(APS_MARKUP_BEGIN_SENTINEL);
  const eSent = bSent >= 0 ? normRaw.indexOf(APS_MARKUP_END_SENTINEL, bSent) : -1;
  if (bSent >= 0 && eSent > bSent) {
    const preSlice = normRaw.slice(bSent, eSent);
    const optXcolor = /\\(?:usepackage|RequirePackage)\s*\[[^\]]+\]\s*\{xcolor\}/.exec(preSlice);
    if (optXcolor) {
      hazards.push({
        code: 'MH-1',
        file: relFile,
        line: rawLineOf(bSent + optXcolor.index),
        detail: `Option-bearing xcolor load "${optXcolor[0]}" inside markup preamble risks Option Clash`,
      });
    }
  } else {
    // Also flag option-bearing xcolor if injected next to revisionblue without sentinel
    if (normRaw.includes('revisionblue')) {
      const optXcolor = /\\usepackage\s*\[[^\]]+\]\s*\{xcolor\}/.exec(normRaw);
      if (optXcolor) {
        hazards.push({
          code: 'MH-1',
          file: relFile,
          line: rawLineOf(optXcolor.index),
          detail: `Option-bearing xcolor load "${optXcolor[0]}" risks Option Clash`,
        });
      }
    }
  }

  const stripped = stripTexComments(normRaw);
  const lineOf = buildLineIndex(stripped);
  const { braceCloseEnd } = buildBracketMatchMap(stripped);

  // Precompute math-alignment environment ranges for MH-7 vs MH-4 distinction
  const mathAlignRanges = collectEnvironmentRanges(stripped, [
    'align', 'align*', 'gather', 'gather*', 'multline', 'multline*', 'eqnarray', 'eqnarray*', 'flalign', 'flalign*', 'alignat', 'alignat*',
  ]);
  const isInMathAlign = (pos) => mathAlignRanges.some(([s, e]) => pos >= s && pos < e);

  // MH-8: Check global brace balance (outside preamble sentinel) and apsrevblock balance
  {
    let depth = 0;
    let firstUnclosedBrace = -1;
    for (let i = 0; i < stripped.length; i++) {
      const c = stripped.charCodeAt(i);
      if (c === 92) {
        i++;
        continue;
      }
      if (c === 123) {
        if (depth === 0) firstUnclosedBrace = i;
        depth++;
      } else if (c === 125) {
        depth--;
        if (depth < 0) {
          hazards.push({ code: 'MH-8', file: relFile, line: lineOf(i), detail: 'Unmatched closing brace "}" in marked .tex' });
          depth = 0;
        }
      }
    }
    if (depth !== 0 && firstUnclosedBrace >= 0) {
      hazards.push({ code: 'MH-8', file: relFile, line: lineOf(firstUnclosedBrace), detail: 'Unclosed brace "{" in marked .tex (possibly swallowed by % comment)' });
    }

    let blockDepth = 0;
    let lastBlockOpenPos = 0;
    const blockTagRe = /\\(begin|end)\{apsrevblock\}/g;
    for (const bm of stripped.matchAll(blockTagRe)) {
      if (bm[1] === 'begin') {
        blockDepth++;
        lastBlockOpenPos = bm.index;
      } else {
        blockDepth--;
        if (blockDepth < 0) {
          hazards.push({ code: 'MH-8', file: relFile, line: lineOf(bm.index), detail: 'Unmatched \\end{apsrevblock}' });
          blockDepth = 0;
        }
      }
    }
    if (blockDepth !== 0) {
      hazards.push({ code: 'MH-8', file: relFile, line: lineOf(lastBlockOpenPos), detail: 'Unclosed \\begin{apsrevblock}' });
    }
  }

  // Mask out sentinel preamble block before scanning body \apsrev calls
  const bodyScan =
    bSent >= 0 && eSent > bSent
      ? applyBlankRanges(stripped, [[bSent, eSent + APS_MARKUP_END_SENTINEL.length]])
      : stripped;

  // Check apsrevblock bodies for MH-3 (floating environments)
  {
    let cur = 0;
    while (cur < bodyScan.length) {
      const bIdx = bodyScan.indexOf('\\begin{apsrevblock}', cur);
      if (bIdx < 0) break;
      const eIdx = bodyScan.indexOf('\\end{apsrevblock}', bIdx + 19);
      if (eIdx < 0) break;
      const blockInner = bodyScan.slice(bIdx + 19, eIdx);
      const floatM = /\\begin\{(?:figure|table|algorithm|sidewaystable|sidewaysfigure)\*?\}/.exec(blockInner);
      if (floatM) {
        hazards.push({
          code: 'MH-3',
          file: relFile,
          line: lineOf(bIdx + 19 + floatM.index),
          detail: `apsrevblock wraps floating environment "${floatM[0]}"`,
        });
      }
      cur = eIdx + 17;
    }
  }

  // Scan every \apsrev occurrence for MH-2, MH-3, MH-4, MH-5, MH-7, MH-8
  for (const m of bodyScan.matchAll(/\\apsrev(?![A-Za-z@])/g)) {
    if (hazards.length >= 100) break;
    const cmdPos = m.index;
    const beforeSlice = bodyScan.slice(Math.max(0, cmdPos - 16), cmdPos);
    if (/(?<!\\)[_^][ \t]*$/.test(beforeSlice)) {
      hazards.push({
        code: 'MH-7',
        file: relFile,
        line: lineOf(cmdPos),
        detail: 'Bare subscript/superscript before \\apsrev without outer {...} braces',
      });
    }
    let j = cmdPos + 7;
    while (j < bodyScan.length && (bodyScan[j] === ' ' || bodyScan[j] === '\t')) j++;
    if (bodyScan[j] !== '{') {
      hazards.push({ code: 'MH-8', file: relFile, line: lineOf(cmdPos), detail: '\\apsrev missing opening "{"' });
      continue;
    }
    const closeEnd = braceCloseEnd[j];
    if (closeEnd <= j) {
      hazards.push({ code: 'MH-8', file: relFile, line: lineOf(cmdPos), detail: 'Unclosed \\apsrev{ argument' });
      continue;
    }
    const inner = bodyScan.slice(j + 1, closeEnd - 1);

    if (
      /\n[ \t]*\n/.test(inner) ||
      /\\par(?![A-Za-z@])/.test(inner) ||
      /\\begin\{(?:itemize|enumerate|description|equation|align|gather|multline)\*?\}/.test(inner) ||
      /\\(?:section|subsection|subsubsection|paragraph|subparagraph|caption|captionof)(?![A-Za-z@])/.test(inner)
    ) {
      hazards.push({
        code: 'MH-2',
        file: relFile,
        line: lineOf(cmdPos),
        detail: '\\apsrev{...} contains paragraph break, sectioning/caption command, or block/list/display-math environment',
      });
    }
    if (/\\begin\{(?:figure|table|algorithm|sidewaystable|sidewaysfigure)\*?\}/.test(inner)) {
      hazards.push({
        code: 'MH-3',
        file: relFile,
        line: lineOf(cmdPos),
        detail: '\\apsrev{...} wraps outer floating environment',
      });
    }
    const hasUnescapedAmp = /(?<!\\)&/.test(inner);
    if (hasUnescapedAmp && isInMathAlign(cmdPos)) {
      hazards.push({
        code: 'MH-7',
        file: relFile,
        line: lineOf(cmdPos),
        detail: '\\apsrev{...} crosses alignment "&" inside math environment',
      });
    } else if (
      hasUnescapedAmp ||
      /\\\\/.test(inner) ||
      /\\(?:toprule|midrule|bottomrule|cmidrule|hline|cline|multicolumn|multirow)(?![A-Za-z@])/.test(inner)
    ) {
      hazards.push({
        code: 'MH-4',
        file: relFile,
        line: lineOf(cmdPos),
        detail: '\\apsrev{...} crosses table cell "&", "\\\\", booktabs rule, or \\multicolumn/\\multirow wrapper',
      });
    }
    if (/\\label[ \t]*\{/.test(inner)) {
      hazards.push({
        code: 'MH-5',
        file: relFile,
        line: lineOf(cmdPos),
        detail: '\\apsrev{...} wraps \\label{...} inside macro argument',
      });
    }
  }

  // Also scan {\color{...}...} groups for MH-4 / MH-7 table/alignment/multicolumn hazards
  for (const cm of bodyScan.matchAll(/\{\s*\\color\s*\{/g)) {
    if (hazards.length >= 100) break;
    const outerOpen = cm.index;
    const outerCloseEnd = braceCloseEnd[outerOpen];
    if (outerCloseEnd <= outerOpen) continue;
    const colorNameOpen = outerOpen + cm[0].length - 1;
    const colorNameCloseEnd = braceCloseEnd[colorNameOpen];
    if (colorNameCloseEnd <= colorNameOpen || colorNameCloseEnd >= outerCloseEnd) continue;
    const inner = bodyScan.slice(colorNameCloseEnd, outerCloseEnd - 1);
    const hasUnescapedAmp = /(?<!\\)&/.test(inner);
    if (hasUnescapedAmp && isInMathAlign(outerOpen)) {
      hazards.push({
        code: 'MH-7',
        file: relFile,
        line: lineOf(outerOpen),
        detail: '{\\color{...}...} crosses alignment "&" inside math environment',
      });
    } else if (
      hasUnescapedAmp ||
      /\\\\/.test(inner) ||
      /\\(?:toprule|midrule|bottomrule|cmidrule|hline|cline|multicolumn|multirow)(?![A-Za-z@])/.test(inner)
    ) {
      hazards.push({
        code: 'MH-4',
        file: relFile,
        line: lineOf(outerOpen),
        detail: '{\\color{...}...} wraps \\multicolumn/\\multirow or crosses table "&", "\\\\", or booktabs rule',
      });
    }
  }

  // MH-6: \cite*, \ref, \eqref, \autoref, \cref, \Cref, \pageref, \input, \include, \includegraphics key arguments containing \apsrev or \color
  const keyCmdRe =
    /\\(?:cite[a-zA-Z*]*|Cite[a-zA-Z*]*|nocite|ref|eqref|autoref|cref|Cref|pageref|nameref|input|include|subfile|includegraphics)(?![A-Za-z@])/g;
  for (const km of bodyScan.matchAll(keyCmdRe)) {
    let pos = km.index + km[0].length;
    pos = skipOptionalBrackets(bodyScan, pos, 2);
    pos = skipSpacesInline(bodyScan, pos);
    if (bodyScan[pos] === '{' && braceCloseEnd[pos] > pos) {
      const argInner = bodyScan.slice(pos + 1, braceCloseEnd[pos] - 1);
      if (/\\(?:apsrev|color|textcolor)(?![A-Za-z@])/.test(argInner)) {
        hazards.push({
          code: 'MH-6',
          file: relFile,
          line: lineOf(km.index),
          detail: `Command "${km[0]}" key argument contains color/revision macro`,
        });
      }
    }
  }

  return hazards;
}

function splitLineComment(line) {
  for (let i = 0; i < line.length; i++) {
    if (line[i] === '%') {
      let bs = 0;
      for (let j = i - 1; j >= 0 && line[j] === '\\'; j--) bs++;
      if (bs % 2 === 0) return { code: line.slice(0, i), comment: line.slice(i) };
    }
  }
  return { code: line, comment: '' };
}

function wrapSafeInlineSegment(segment) {
  const s = String(segment || '');
  if (!s.trim()) return { text: s, count: 0 };
  //Protect \label{...} outside \apsrev{...}
  const { braceCloseEnd, bracketCloseEnd } = buildBracketMatchMap(s);
  const keepOutsideRanges = [];
  for (const lm of s.matchAll(/\\label[ \t]*\{/g)) {
    const open = lm.index + lm[0].length - 1;
    const end = braceCloseEnd[open];
    if (end > open) keepOutsideRanges.push([lm.index, end]);
  }
  if (keepOutsideRanges.length > 0) {
    let out = '';
    let cur = 0;
    let cnt = 0;
    for (const [ks, ke] of keepOutsideRanges) {
      if (ks > cur) {
        const sub = wrapSafeInlineSegment(s.slice(cur, ks));
        out += sub.text;
        cnt += sub.count;
      }
      out += s.slice(ks, ke);
      cur = ke;
    }
    if (cur < s.length) {
      const sub = wrapSafeInlineSegment(s.slice(cur));
      out += sub.text;
      cnt += sub.count;
    }
    return { text: out, count: cnt };
  }

  // Balanced-brace section/paragraph/caption wrapper: wrap inside the matched {...} title argument
  // and recursively wrap any trailing inline text after the closing "}"
  const headCmdM = /^(\s*\\(section|subsection|subsubsection|paragraph|subparagraph|caption|captionof)\*?)(?![A-Za-z@])/.exec(s);
  if (headCmdM) {
    let p = headCmdM[0].length;
    while (p < s.length && /\s/.test(s[p])) p++;
    if (headCmdM[2] === 'captionof' && s[p] === '{' && braceCloseEnd[p] > p) {
      p = braceCloseEnd[p];
      while (p < s.length && /\s/.test(s[p])) p++;
    }
    if (s[p] === '[' && bracketCloseEnd[p] > p) {
      p = bracketCloseEnd[p];
      while (p < s.length && /\s/.test(s[p])) p++;
    }
    if (s[p] === '{' && braceCloseEnd[p] > p) {
      const argOpen = p;
      const argCloseEnd = braceCloseEnd[p];
      const prefix = s.slice(0, argOpen + 1);
      const titleInner = s.slice(argOpen + 1, argCloseEnd - 1);
      const rest = s.slice(argCloseEnd);
      let cnt = 0;
      const wrappedTitle = titleInner.trim() ? ((cnt += 1), `\\apsrev{${titleInner}}`) : titleInner;
      let wrappedRest = rest;
      if (rest.trim()) {
        const tailRes = wrapSafeInlineSegment(rest);
        wrappedRest = tailRes.text;
        cnt += tailRes.count;
      }
      return { text: `${prefix}${wrappedTitle}}${wrappedRest}`, count: cnt };
    }
  }

  // Preserve leading and trailing whitespace outside \apsrev{...}
  const leadM = /^\s*/.exec(s);
  const trailM = /\s*$/.exec(s);
  const lead = leadM ? leadM[0] : '';
  const trail = trailM ? trailM[0] : '';
  const core = s.slice(lead.length, s.length - trail.length);
  if (!core) return { text: s, count: 0 };
  // Avoid wrapping pure structural commands like \centering, \maketitle, \clearpage, \item
  if (/^\\(?:centering|maketitle|clearpage|newpage|noindent|bigskip|medskip|smallskip|vfill|hfill)\s*$/.test(core)) {
    return { text: s, count: 0 };
  }
  if (/^\\item(?:\s*\[[^\]]*\])?\s+/.test(core)) {
    const itemM = /^(\\item(?:\s*\[[^\]]*\])?\s+)([\s\S]+)$/.exec(core);
    if (itemM && itemM[2].trim()) {
      return { text: `${lead}${itemM[1]}\\apsrev{${itemM[2]}}${trail}`, count: 1 };
    }
  }
  return { text: `${lead}\\apsrev{${core}}${trail}`, count: 1 };
}

function wrapTableRowCellsSafely(rowCode, useLocalColorOnly = false) {
  // Preserve trailing \\ (and optional [len]) + booktabs rules outside \apsrev
  const trimmed = rowCode.trim();
  if (
    !trimmed ||
    /^\\(?:toprule|midrule|bottomrule|cmidrule|hline|cline)\b/.test(trimmed) ||
    /^\\(?:begin|end)\{(?:tabular|tabular\*|tabularx|longtable|array)\}/.test(trimmed)
  ) {
    return { text: rowCode, count: 0 };
  }

  // Split row at top-level \\
  let rowBody = rowCode;
  let rowTail = '';
  const { braceCloseEnd } = buildBracketMatchMap(rowCode);
  for (let i = 0; i < rowCode.length - 1; i++) {
    if (rowCode[i] === '{' && braceCloseEnd[i] > i) {
      i = braceCloseEnd[i] - 1;
      continue;
    }
    if (rowCode[i] === '\\' && rowCode[i + 1] === '\\') {
      rowBody = rowCode.slice(0, i);
      rowTail = rowCode.slice(i);
      break;
    }
  }

  // Split rowBody by top-level unescaped &
  const cellSlices = [];
  let last = 0;
  const bodyMap = buildBracketMatchMap(rowBody);
  for (let i = 0; i < rowBody.length; i++) {
    if (rowBody[i] === '\\') {
      i++;
      continue;
    }
    if (rowBody[i] === '{' && bodyMap.braceCloseEnd[i] > i) {
      i = bodyMap.braceCloseEnd[i] - 1;
      continue;
    }
    if (rowBody[i] === '&') {
      cellSlices.push(rowBody.slice(last, i));
      last = i + 1;
    }
  }
  cellSlices.push(rowBody.slice(last));

  let count = 0;
  const wrapCellContent = (cell) => {
    const cTrim = cell.trim();
    if (!cTrim || /^\\(?:hline|cline|cmidrule)\b/.test(cTrim)) return cell;

    // Balanced-brace \multicolumn{cols}{colspec}{content} & \multirow[vpos]{nrows}[bigstruts]{width}[vmove]{content}
    const mcHeadM = /^(\s*\\(multicolumn|multirow))(?![A-Za-z@])/.exec(cell);
    if (mcHeadM) {
      const cellMap = buildBracketMatchMap(cell);
      let p = mcHeadM[0].length;
      const skipWs = () => {
        while (p < cell.length && /\s/.test(cell[p])) p++;
      };
      const skipOptBracket = () => {
        skipWs();
        if (cell[p] === '[' && cellMap.bracketCloseEnd[p] > p) {
          p = cellMap.bracketCloseEnd[p];
        }
      };
      let valid = true;
      if (mcHeadM[2] === 'multicolumn') {
        for (let ai = 0; ai < 2; ai++) {
          skipWs();
          if (cell[p] === '{' && cellMap.braceCloseEnd[p] > p) {
            p = cellMap.braceCloseEnd[p];
          } else {
            valid = false;
            break;
          }
        }
        skipWs();
      } else {
        // \multirow[vpos]{nrows}[bigstruts]{width}[vmove]{content}
        skipOptBracket();
        skipWs();
        if (cell[p] === '{' && cellMap.braceCloseEnd[p] > p) p = cellMap.braceCloseEnd[p];
        else valid = false;
        if (valid) {
          skipOptBracket();
          skipWs();
          if (cell[p] === '{' && cellMap.braceCloseEnd[p] > p) p = cellMap.braceCloseEnd[p];
          else valid = false;
        }
        if (valid) {
          skipOptBracket();
          skipWs();
        }
      }
      if (valid && cell[p] === '{' && cellMap.braceCloseEnd[p] > p) {
        const contentOpen = p;
        const contentCloseEnd = cellMap.braceCloseEnd[p];
        const prefix = cell.slice(0, contentOpen + 1);
        const innerContent = cell.slice(contentOpen + 1, contentCloseEnd - 1);
        const afterContent = cell.slice(contentCloseEnd);
        if (!innerContent.trim() && !afterContent.trim()) return cell;
        const wrappedInner = innerContent.trim() ? wrapCellContent(innerContent) : innerContent;
        const wrappedAfter = afterContent.trim() ? wrapCellContent(afterContent) : afterContent;
        return `${prefix}${wrappedInner}}${wrappedAfter}`;
      }
    }

    const lead = (/^\s*/.exec(cell) || [''])[0];
    const trail = (/\s*$/.exec(cell) || [''])[0];
    const core = cell.slice(lead.length, cell.length - trail.length);
    count++;
    if (useLocalColorOnly) {
      return `${lead}{\\color{revisionblue}${core}}${trail}`;
    }
    return `${lead}\\apsrev{${core}}${trail}`;
  };
  const wrappedCells = cellSlices.map((cell) => wrapCellContent(cell));

  return { text: wrappedCells.join('&') + rowTail, count };
}

function computeDiffHunksLinear(baseLines, cleanLines) {
  const m = baseLines.length;
  const n = cleanLines.length;
  let pref = 0;
  while (pref < m && pref < n && baseLines[pref] === cleanLines[pref]) pref++;
  if (pref === m && pref === n) return [];
  let suff = 0;
  while (pref + suff < m && pref + suff < n && baseLines[m - 1 - suff] === cleanLines[n - 1 - suff]) suff++;

  const bm = baseLines.slice(pref, m - suff);
  const cm = cleanLines.slice(pref, n - suff);
  const pairs = []; // matched [bi, cj]

  if (bm.length > 0 && cm.length > 0 && bm.length * cm.length <= 2500000) {
    const bLen = bm.length;
    const cLen = cm.length;
    const cols = cLen + 1;
    const dp = new Int32Array((bLen + 1) * cols);
    for (let i = bLen - 1; i >= 0; i--) {
      const bi = bm[i];
      const rOff = i * cols;
      const nrOff = (i + 1) * cols;
      for (let j = cLen - 1; j >= 0; j--) {
        if (bi === cm[j]) dp[rOff + j] = dp[nrOff + j + 1] + 1;
        else {
          const d = dp[nrOff + j];
          const r = dp[rOff + j + 1];
          dp[rOff + j] = d >= r ? d : r;
        }
      }
    }
    let i = 0;
    let j = 0;
    while (i < bLen && j < cLen) {
      if (bm[i] === cm[j]) {
        pairs.push([pref + i, pref + j]);
        i++;
        j++;
      } else if (dp[(i + 1) * cols + j] >= dp[i * cols + j + 1]) {
        i++;
      } else {
        j++;
      }
    }
  }

  const hunks = [];
  let bCur = pref;
  let cCur = pref;
  for (const [bMatch, cMatch] of [...pairs, [m - suff, n - suff]]) {
    if (bMatch > bCur || cMatch > cCur) {
      hunks.push({
        baseStart: bCur,
        baseEnd: bMatch,
        cleanStart: cCur,
        cleanEnd: cMatch,
      });
    }
    bCur = bMatch + 1;
    cCur = cMatch + 1;
  }
  return hunks;
}

function buildLineEnvContexts(cleanLines) {
  const contexts = new Array(cleanLines.length);
  const stack = [];
  let hasSiunitxSCol = false;
  for (let i = 0; i < cleanLines.length; i++) {
    const code = splitLineComment(cleanLines[i]).code;
    contexts[i] = {
      inVerbatim: stack.some((e) => e === 'verbatim' || e === 'lstlisting' || e === 'minted'),
      inTabular: stack.some((e) => e === 'tabular' || e === 'tabular*' || e === 'tabularx' || e === 'longtable'),
      inFloat: stack.some((e) => /^(?:figure|table|algorithm|sidewaystable|sidewaysfigure)\*?$/.test(e)),
      inMathAlign: stack.some((e) => /^(?:align|gather|multline|eqnarray|flalign|alignat)\*?$/.test(e)),
      siunitxS: hasSiunitxSCol,
    };
    for (const m of code.matchAll(/\\(begin|end)\{([^}]+)\}/g)) {
      const kind = m[1];
      const env = m[2].trim();
      if (kind === 'begin') {
        stack.push(env);
        if (/^(?:tabular|tabular\*|tabularx|longtable)$/.test(env)) {
          const after = code.slice(m.index + m[0].length);
          if (/\{[^}]*S[^}]*\}/.test(after)) hasSiunitxSCol = true;
        }
      } else {
        const lastIdx = stack.lastIndexOf(env);
        if (lastIdx >= 0) stack.splice(lastIdx, 1);
        if (!stack.some((e) => /^(?:tabular|tabular\*|tabularx|longtable)$/.test(e))) {
          hasSiunitxSCol = false;
        }
      }
    }
  }
  return contexts;
}

function injectRevisionMarkupForFile(baseTex, cleanTex, relFile) {
  const bNorm = String(baseTex || '').replace(/\r\n?/g, '\n');
  const cNorm = String(cleanTex || '').replace(/\r\n?/g, '\n');
  if (bNorm === cNorm) {
    return { markedTex: cNorm, spanCount: 0, deletedSpans: [] };
  }

  const bLines = bNorm.split('\n');
  const cLines = cNorm.split('\n');
  const hunks = computeDiffHunksLinear(bLines, cLines);
  const contexts = buildLineEnvContexts(cLines);

  // Determine preamble / postamble line boundaries so we never wrap preamble declarations
  let docStartLine = 0;
  let docEndLine = cLines.length;
  for (let i = 0; i < cLines.length; i++) {
    const code = splitLineComment(cLines[i]).code;
    if (/\\begin\{document\}/.test(code)) docStartLine = i + 1;
    if (/\\end\{document\}/.test(code)) {
      docEndLine = i;
      break;
    }
  }

  const deletedSpans = [];
  let spanCount = 0;
  const outLines = [];
  let cCursor = 0;

  const wrapLineByContext = (lineIdx) => {
    const rawLine = cLines[lineIdx];
    const { code, comment } = splitLineComment(rawLine);
    if (!code.trim()) return rawLine;
    const ctx = contexts[lineIdx];
    if (ctx.inVerbatim) return rawLine;
    if (ctx.inTabular || /(?<!\\)&/.test(code)) {
      const res = wrapTableRowCellsSafely(code, ctx.siunitxS || ctx.inMathAlign);
      spanCount += res.count;
      return res.text + comment;
    }
    if (ctx.inMathAlign) {
      const res = wrapTableRowCellsSafely(code, true);
      spanCount += res.count;
      return res.text + comment;
    }
    if (
      /\\begin\{(?:figure|table|algorithm|sidewaystable|sidewaysfigure|itemize|enumerate|description|equation|align|gather|multline)\*?\}|\\end\{(?:figure|table|algorithm|sidewaystable|sidewaysfigure|itemize|enumerate|description|equation|align|gather|multline)\*?\}/.test(
        code
      )
    ) {
      return rawLine;
    }
    if (ctx.inFloat && !/\\caption\*?\s*(?:\[[^\]]*\])?\s*\{/.test(code)) {
      return rawLine;
    }
    const res = wrapSafeInlineSegment(code);
    spanCount += res.count;
    return res.text + comment;
  };

  for (const h of hunks) {
    while (cCursor < h.cleanStart) {
      outLines.push(cLines[cCursor++]);
    }
    const baseDeleted = bLines.slice(h.baseStart, h.baseEnd);
    const cleanAdded = cLines.slice(h.cleanStart, h.cleanEnd);

    if (cleanAdded.length === 0 && baseDeleted.length > 0) {
      const delExcerpt = baseDeleted
        .map((l) => splitLineComment(l).code.trim())
        .filter(Boolean)
        .join(' ')
        .slice(0, 200);
      if (delExcerpt) {
        deletedSpans.push({
          file: relFile,
          baselineLine: h.baseStart + 1,
          excerpt: delExcerpt,
        });
      }
      continue;
    }

    // Outside \begin{document}..\end{document}, copy clean lines untouched
    if (h.cleanEnd <= docStartLine || h.cleanStart >= docEndLine) {
      for (let k = h.cleanStart; k < h.cleanEnd; k++) outLines.push(cLines[k]);
      cCursor = h.cleanEnd;
      continue;
    }

    const hunkCodeJoined = cleanAdded.map((l) => splitLineComment(l).code).join('\n');
    const straddlesOpenMathAlign = Boolean(
      contexts[h.cleanStart]?.inMathAlign || (h.cleanEnd < contexts.length && contexts[h.cleanEnd]?.inMathAlign)
    );
    const anySpecialFloatOrTable =
      cleanAdded.some((_, idx) => {
        const ctx = contexts[h.cleanStart + idx];
        return ctx.inVerbatim || ctx.inTabular || ctx.inFloat;
      }) ||
      straddlesOpenMathAlign ||
      /\\begin\{(?:figure|table|algorithm|sidewaystable|sidewaysfigure|tabular|tabular\*|tabularx|longtable)\*?\}/.test(hunkCodeJoined);

    const needsBlockEnv =
      !anySpecialFloatOrTable &&
      (/\n[ \t]*\n/.test(hunkCodeJoined) ||
        /\\par(?![A-Za-z@])/.test(hunkCodeJoined) ||
        /\\begin\{(?:itemize|enumerate|description|equation|align|gather|multline)\*?\}/.test(hunkCodeJoined));

    if (needsBlockEnv) {
      outLines.push('\\begin{apsrevblock}');
      for (let k = h.cleanStart; k < h.cleanEnd; k++) outLines.push(cLines[k]);
      outLines.push('\\end{apsrevblock}');
      spanCount++;
    } else if (!anySpecialFloatOrTable && cleanAdded.length === 1) {
      outLines.push(wrapLineByContext(h.cleanStart));
    } else if (!anySpecialFloatOrTable && !hunkCodeJoined.includes('\\label') && !hunkCodeJoined.includes('\\section') && !hunkCodeJoined.includes('\\subsection')) {
      // Multi-line single paragraph without comments or floats -> single merged \apsrev{...} ("重叠改动单次标蓝")
      const hasLineComments = cleanAdded.some((l) => Boolean(splitLineComment(l).comment));
      if (!hasLineComments) {
        const joinedPara = cleanAdded.join('\n');
        const res = wrapSafeInlineSegment(joinedPara);
        spanCount += res.count;
        outLines.push(res.text);
      } else {
        for (let k = h.cleanStart; k < h.cleanEnd; k++) outLines.push(wrapLineByContext(k));
      }
    } else {
      for (let k = h.cleanStart; k < h.cleanEnd; k++) outLines.push(wrapLineByContext(k));
    }
    cCursor = h.cleanEnd;
  }

  while (cCursor < cLines.length) {
    outLines.push(cLines[cCursor++]);
  }

  return { markedTex: outLines.join('\n'), spanCount, deletedSpans };
}

export function markedManuscript({
  cwd = process.cwd(),
  action,
  cleanDir,
  markedDir,
  outDir,
  baselineDir,
  cleanLogPath,
  markedLogPath,
  auxOutPath,
  outPath,
} = {}) {
  if (!cwd || typeof cwd !== 'string') throw usageError('marked-manuscript: --cwd is required');
  const root = path.resolve(cwd);
  if (hasWindowsAdsStream(cwd, root)) throw usageError('marked-manuscript: NTFS alternate data stream paths are rejected');
  if (!fs.existsSync(root)) throw usageError(`marked-manuscript: --cwd not found "${cwd}"`);

  const act = typeof action === 'string' ? action.trim().toLowerCase() : '';
  if (act !== 'prepare' && act !== 'verify') {
    throw usageError(`marked-manuscript: --action must be "prepare" or "verify" (got "${action ?? ''}")`);
  }
  if (!cleanDir) throw usageError('marked-manuscript: --clean-dir is required');
  const markedSpec = markedDir || outDir;
  if (!markedSpec) throw usageError('marked-manuscript: --marked-dir is required');

  const cleanAbs = resolveInsideWorkspace(cleanDir, root, '--clean-dir', { mustExist: true });
  const cleanInfo = inspectSafeSourcePath(cleanAbs, root, '--clean-dir');
  if (!cleanInfo.isDir) throw usageError('marked-manuscript: --clean-dir must be a directory');

  const markedAbs = resolveInsideWorkspace(markedSpec, root, '--marked-dir', { mustExist: act === 'verify' });
  if (isInside(cleanAbs, markedAbs) || isInside(markedAbs, cleanAbs)) {
    throw usageError('marked-manuscript: --clean-dir and --marked-dir must not overlap');
  }

  let snapDirAbs = null;
  if (baselineDir) {
    const bAbs = resolveInsideWorkspace(baselineDir, root, '--baseline-dir', { mustExist: true });
    const bInfo = inspectSafeSourcePath(bAbs, root, '--baseline-dir');
    const bRoot = bInfo.isFile ? path.dirname(bAbs) : bAbs;
    snapDirAbs = fs.existsSync(path.join(bRoot, 'snapshot')) ? path.join(bRoot, 'snapshot') : bRoot;
    if (isInside(snapDirAbs, markedAbs) || isInside(markedAbs, snapDirAbs)) {
      throw usageError('marked-manuscript: --baseline-dir and --marked-dir must not overlap');
    }
  } else if (act === 'prepare') {
    const autoSnap = path.join(root, 'work', '09-revisions', 'baseline', 'snapshot');
    if (fs.existsSync(autoSnap)) snapDirAbs = autoSnap;
  }

  const errors = [];
  const warnings = [];

  if (act === 'prepare') {
    assertSafeOutputTarget(markedAbs, markedAbs, root, '--marked-dir');
    fs.mkdirSync(markedAbs, { recursive: true });

    const cleanEntries = walkSafeSourceFiles(cleanAbs, root, '--clean-dir').filter(
      (e) => !LATEX_BUILD_GARBAGE_RE.test(e.name) && !e.rel.split('/').some((seg) => seg.toLowerCase() === '.flowcopilot-revision')
    );
    const mainTexInClean = detectMainTexInDir(cleanAbs);
    const mainTexRel = mainTexInClean ? relPosix(cleanAbs, mainTexInClean) : null;

    const markedFiles = [];
    let markedSpanCount = 0;
    const deletedSpans = [];

    for (const ce of cleanEntries) {
      const destAbs = path.join(markedAbs, ...ce.rel.split('/'));
      assertSafeOutputTarget(destAbs, markedAbs, root, '--marked-dir');

      if (!/\.tex$/i.test(ce.name) || TEMPLATE_MACRO_EXT_RE.test(ce.name)) {
        atomicWriteBuffer(destAbs, fs.readFileSync(ce.realPath));
        continue;
      }

      const cleanTex = readText(ce.realPath).replace(/\r\n?/g, '\n');
      let markedTex = cleanTex;
      if (snapDirAbs) {
        const snapCand = path.join(snapDirAbs, ...ce.rel.split('/'));
        const baseTex = fs.existsSync(snapCand) && fs.statSync(snapCand).isFile() ? readText(snapCand) : '';
        const diffRes = injectRevisionMarkupForFile(baseTex, cleanTex, ce.rel);
        markedTex = diffRes.markedTex;
        if (diffRes.spanCount > 0) {
          markedFiles.push(ce.rel);
          markedSpanCount += diffRes.spanCount;
        }
        deletedSpans.push(...diffRes.deletedSpans);
      }

      // Inject zero-clash dual-color preamble into mainTex right before \begin{document}
      if (mainTexRel && ce.rel === mainTexRel && !markedTex.includes(APS_MARKUP_BEGIN_SENTINEL)) {
        const beginDocIdx = markedTex.indexOf('\\begin{document}');
        if (beginDocIdx >= 0) {
          markedTex = `${markedTex.slice(0, beginDocIdx)}${APS_REVISION_PREAMBLE_BLOCK}\n${markedTex.slice(beginDocIdx)}`;
        } else {
          markedTex = `${APS_REVISION_PREAMBLE_BLOCK}\n${markedTex}`;
        }
      }

      atomicWriteFile(destAbs, markedTex);
    }

    // Refresh manuscript-aux-labels.tex if cleanDir (or pass-b/working-copy) has compiled .aux
    let auxBridgeRefreshed = false;
    let auxBridgeOutRel = null;
    {
      const auxBridge = callSubmoduleSafe(() =>
        buildManuscriptAuxBridge({
          manuscriptDir: cleanAbs,
          mainTexRel: mainTexRel || 'main.tex',
        })
      );
      if (auxOutPath) {
        const auxDestAbs = resolveInsideWorkspace(auxOutPath, root, '--aux-out');
        assertSafeOutputTarget(auxDestAbs, path.dirname(auxDestAbs), root, '--aux-out');
        atomicWriteFile(auxDestAbs, auxBridge.texContent);
        auxBridgeRefreshed = true;
        auxBridgeOutRel = relPosix(root, auxDestAbs);
      } else if (auxBridge.auxFound) {
        const rlDirAbs = path.join(root, 'work', '09-revisions', 'response-letter');
        if (fs.existsSync(rlDirAbs)) {
          const auxDestAbs = path.join(rlDirAbs, 'manuscript-aux-labels.tex');
          assertSafeOutputTarget(auxDestAbs, rlDirAbs, root, 'manuscript-aux-labels.tex');
          atomicWriteFile(auxDestAbs, auxBridge.texContent);
          auxBridgeRefreshed = true;
          auxBridgeOutRel = relPosix(root, auxDestAbs);
        }
      }
    }

    if (markedSpanCount === 0) {
      warnings.push('No textual diff detected against baseline; marked manuscript retains original text color');
    }

    const outObj = {
      ok: errors.length === 0,
      action: 'prepare',
      cleanDir: relPosix(root, cleanAbs),
      markedDir: relPosix(root, markedAbs),
      mainTex: mainTexRel,
      markedFiles,
      markedSpanCount,
      deletedSpans,
      auxBridgeRefreshed,
      auxBridgePath: auxBridgeOutRel,
      errors,
      warnings,
    };
    maybeWriteOutJson(outPath, root, outObj);
    return outObj;
  }

  // Action === 'verify'
  const markedInfo = inspectSafeSourcePath(markedAbs, root, '--marked-dir');
  if (!markedInfo.isDir) throw usageError('marked-manuscript: --marked-dir must be a directory');

  const cleanTexEntries = walkSafeSourceFiles(cleanAbs, root, '--clean-dir').filter((e) => /\.tex$/i.test(e.name));
  const markedTexEntries = walkSafeSourceFiles(markedAbs, root, '--marked-dir').filter((e) => /\.tex$/i.test(e.name));
  const cleanByRel = new Map(cleanTexEntries.map((e) => [e.rel, e]));
  const markedByRel = new Map(markedTexEntries.map((e) => [e.rel, e]));

  // 1. Clean manuscript zero markup leak check
  let cleanZeroMarkupLeak = true;
  for (const ce of cleanTexEntries) {
    const rawClean = readText(ce.realPath);
    const strippedClean = stripTexComments(rawClean);
    if (
      rawClean.includes(APS_MARKUP_BEGIN_SENTINEL) ||
      /\\(?:apsrev|apsrevblock)(?![A-Za-z@])|\brevisionblue\b/.test(strippedClean)
    ) {
      cleanZeroMarkupLeak = false;
      errors.push(`[CLEAN_MARKUP_LEAK] Clean manuscript file "${ce.rel}" contains revision markup macro or color leak`);
    }
  }

  // 2. 100% stripped lexical token identity check
  let tokenIdentical = true;
  const contentDivergence = [];
  for (const [rel, ce] of cleanByRel.entries()) {
    const me = markedByRel.get(rel);
    if (!me) {
      tokenIdentical = false;
      errors.push(`[MISSING_MARKED_TEX_FILE] Marked directory is missing .tex file "${rel}"`);
      continue;
    }
    const cleanStripped = stripTexComments(readText(ce.realPath).replace(/\r\n?/g, '\n'));
    const markedStripped = stripTexComments(stripRevisionMarkup(readText(me.realPath).replace(/\r\n?/g, '\n')));
    const cleanToks = tokenizeTexLexical(cleanStripped);
    const markedToks = tokenizeTexLexical(markedStripped);

    const minLen = Math.min(cleanToks.length, markedToks.length);
    let divergedAt = -1;
    for (let k = 0; k < minLen; k++) {
      if (cleanToks[k].tok !== markedToks[k].tok) {
        divergedAt = k;
        break;
      }
    }
    if (divergedAt < 0 && cleanToks.length !== markedToks.length) {
      divergedAt = minLen;
    }
    if (divergedAt >= 0) {
      tokenIdentical = false;
      const cHit = cleanToks[Math.min(divergedAt, Math.max(0, cleanToks.length - 1))];
      const mHit = markedToks[Math.min(divergedAt, Math.max(0, markedToks.length - 1))];
      const cSnip = cleanToks
        .slice(Math.max(0, divergedAt - 2), divergedAt + 5)
        .map((t) => t.tok)
        .join(' ');
      const mSnip = markedToks
        .slice(Math.max(0, divergedAt - 2), divergedAt + 5)
        .map((t) => t.tok)
        .join(' ');
      contentDivergence.push({
        file: rel,
        cleanLine: cHit ? cHit.line : 1,
        markedLine: mHit ? mHit.line : 1,
        cleanSnippet: cSnip,
        markedSnippet: mSnip,
      });
      errors.push(
        `[CONTENT_DIVERGENCE] ${rel} (clean L${cHit ? cHit.line : 1} vs marked L${mHit ? mHit.line : 1}): stripped marked tokens diverge from clean manuscript ("${mSnip}" != "${cSnip}")`
      );
    }
  }
  for (const rel of markedByRel.keys()) {
    if (!cleanByRel.has(rel)) {
      tokenIdentical = false;
      errors.push(`[MISSING_MARKED_TEX_FILE] Marked directory has extra .tex file "${rel}" absent from clean manuscript`);
    }
  }

  // 3. MH-1..MH-8 static hazard scan on marked .tex files
  const syntaxHazards = [];
  for (const me of markedTexEntries) {
    const hs = scanMarkupSyntaxHazards(readText(me.realPath), me.rel);
    for (const h of hs) {
      syntaxHazards.push(h);
      errors.push(`[MARKUP_SYNTAX_HAZARD] ${h.file}:${h.line} [${h.code}] ${h.detail}`);
    }
  }

  // 4. Optional compile log page-count comparison
  let cleanPageCount = null;
  let markedPageCount = null;
  let pageCountMatch = true;
  if (cleanLogPath || markedLogPath) {
    if (cleanLogPath) {
      const cLog = logAudit({ logPath: cleanLogPath, cwd: root });
      cleanPageCount = cLog.pageCount;
      if (!cLog.ok) {
        errors.push(`[COMPILE_LOG_ERROR] Clean manuscript log has compilation errors: ${cLog.errors[0] || 'unknown error'}`);
      }
    }
    if (markedLogPath) {
      const mLog = logAudit({ logPath: markedLogPath, cwd: root });
      markedPageCount = mLog.pageCount;
      if (!mLog.ok) {
        errors.push(`[COMPILE_LOG_ERROR] Marked manuscript log has compilation errors: ${mLog.errors[0] || 'unknown error'}`);
      }
    }
    if (cleanPageCount !== null && markedPageCount !== null && cleanPageCount !== markedPageCount) {
      pageCountMatch = false;
      warnings.push(
        `Page count differs between clean PDF (${cleanPageCount} pages) and marked PDF (${markedPageCount} pages); verify page references in the response letter against the clean PDF`
      );
    }
  }

  // 5. Optional deletedSpans against baselineDir
  const deletedSpans = [];
  if (snapDirAbs) {
    for (const ce of cleanTexEntries) {
      const snapCand = path.join(snapDirAbs, ...ce.rel.split('/'));
      if (fs.existsSync(snapCand) && fs.statSync(snapCand).isFile()) {
        const diffRes = injectRevisionMarkupForFile(readText(snapCand), readText(ce.realPath), ce.rel);
        deletedSpans.push(...diffRes.deletedSpans);
      }
    }
  }

  const outObj = {
    ok: errors.length === 0,
    action: 'verify',
    cleanZeroMarkupLeak,
    tokenIdentical,
    contentDivergence,
    syntaxHazards,
    pageCountMatch,
    cleanPageCount,
    markedPageCount,
    deletedSpans,
    errors,
    warnings,
  };
  maybeWriteOutJson(outPath, root, outObj);
  return outObj;
}

// ---------------------------------------------------------------------------------------------
// Subcommand 17: response-letter-lint (RL-1..RL-12, linear O(N) < 100ms)
// ---------------------------------------------------------------------------------------------

function extractEnvSpansLinear(text, envName) {
  const spans = [];
  const openTag = `\\begin{${envName}}`;
  const closeTag = `\\end{${envName}}`;
  let cursor = 0;
  while (cursor < text.length) {
    const bIdx = text.indexOf(openTag, cursor);
    if (bIdx < 0) break;
    const afterOpen = bIdx + openTag.length;
    const eIdx = text.indexOf(closeTag, afterOpen);
    if (eIdx < 0) break;
    spans.push({
      openStart: bIdx,
      bodyStart: afterOpen,
      bodyEnd: eIdx,
      closeEnd: eIdx + closeTag.length,
    });
    cursor = eIdx + closeTag.length;
  }
  return spans;
}

function texToPlainLinear(s) {
  const out = [];
  const n = s.length;
  let i = 0;
  while (i < n) {
    const c = s.charCodeAt(i);
    if (c === 92) {
      if (i + 1 < n && /[A-Za-z@]/.test(s[i + 1])) {
        let j = i + 2;
        while (j < n && /[A-Za-z@]/.test(s[j])) j++;
        if (s[j] === '*') j++;
        out.push(' ');
        i = j;
        continue;
      }
      if (i + 1 < n) {
        out.push(' ');
        i += 2;
        continue;
      }
      i++;
      continue;
    }
    if (c === 123 || c === 125 || c === 36 || c === 126) {
      out.push(' ');
      i++;
      continue;
    }
    out.push(s[i]);
    i++;
  }
  return out.join('').replace(/\s+/g, ' ').trim();
}

const UNWRAP_EXCERPT_STYLE_MACROS = new Set([
  'textbf', 'textit', 'emph', 'textrm', 'textsf', 'texttt', 'textsc', 'underline', 'upshape', 'itshape', 'bfseries', 'normalfont', 'apsrev',
]);

function normalizeTexForExcerptSync(rawTex) {
  let s = stripTexComments(String(rawTex || '').replace(/\r\n?/g, '\n'));
  s = stripRevisionMarkup(s);
  s = extractAuthorChecksAndMask(s, () => 1, '').masked;
  // Single-pass stack unwrap of display-only formatting macros (\textbf{...}, \textit{...}, \emph{...}, etc.) and \label{...} removal
  const { braceCloseEnd } = buildBracketMatchMap(s);
  const skipIndices = new Set();
  const skipRanges = [];
  const n = s.length;
  let i = 0;
  while (i < n) {
    if (s.charCodeAt(i) === 92 && i + 1 < n && /[A-Za-z@]/.test(s[i + 1])) {
      let j = i + 2;
      while (j < n && /[A-Za-z@]/.test(s[j])) j++;
      const cmdName = s.slice(i + 1, j);
      if (UNWRAP_EXCERPT_STYLE_MACROS.has(cmdName)) {
        let ws = j;
        while (ws < n && (s[ws] === ' ' || s[ws] === '\t')) ws++;
        if (s[ws] === '{' && braceCloseEnd[ws] > ws) {
          skipRanges.push([i, ws + 1]);
          skipIndices.add(braceCloseEnd[ws] - 1);
          i = ws + 1;
          continue;
        }
        skipRanges.push([i, ws]);
        i = ws;
        continue;
      }
      if (cmdName === 'label') {
        let ws = j;
        while (ws < n && (s[ws] === ' ' || s[ws] === '\t')) ws++;
        if (s[ws] === '{' && braceCloseEnd[ws] > ws) {
          skipRanges.push([i, braceCloseEnd[ws]]);
          i = braceCloseEnd[ws];
          continue;
        }
      }
      if (cmdName === 'noindent' || cmdName === 'par' || cmdName === 'ignorespaces') {
        skipRanges.push([i, j]);
        i = j;
        continue;
      }
      i = j;
      continue;
    }
    i++;
  }

  if (skipRanges.length > 0 || skipIndices.size > 0) {
    const mask = new Uint8Array(n);
    for (const [rs, re] of skipRanges) for (let k = rs; k < re; k++) mask[k] = 1;
    for (const idx of skipIndices) mask[idx] = 1;
    const parts = [];
    let start = -1;
    for (let k = 0; k < n; k++) {
      if (mask[k] === 0) {
        if (start < 0) start = k;
      } else if (start >= 0) {
        parts.push(s.slice(start, k));
        start = -1;
      }
    }
    if (start >= 0) parts.push(s.slice(start));
    s = parts.join('');
  }

  return s
    .replace(/\\(?:begin|end)\{(?:equation|align|gather|multline|displaymath)\*?\}/g, ' ')
    .replace(/\\\[|\\\]|\\\(|\\\)/g, ' ')
    .replace(/(?<!\\)\$+/g, '')
    .replace(/``|''/g, '"')
    .replace(/~/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const RL2_BARE_PLACEHOLDER_RE = /\b(?:TODO|TBD|TBC|FIXME|PLACEHOLDER|MANUSCRIPT-ID|PENDING_CITE\w*)\b|INSERT[ \t]{1,6}HERE/gi;
const RL2_BRACKET_PLACEHOLDER_RE = /\[(?:INSERT|TODO|TBD|FIXME|PLACEHOLDER)\b[^\]{}\n]{0,200}\]/gi;
const RL2_CJK_PLACEHOLDER_RE = /待补|待核查|此处占位/g;

const RL3_PROVENANCE_RULES = Object.freeze([
  ['as-an-ai', /\bas[ \t\n]{1,6}an?[ \t\n]{1,6}(?:ai|artificial[ \t\n]{1,6}intelligence|language[ \t\n]{1,6}model)\b/gi],
  ['generated-provenance', /\b(?:generated|drafted|written|rewritten|produced)[ \t\n]{1,6}(?:by|with|using)[ \t\n]{1,6}(?:an?[ \t\n]{1,6})?(?:AI|LLM|language[ \t\n]{1,6}model|assistant|agent|prompt|ChatGPT|Claude|Gemini|Codex)\b/gi],
  ['task-process', /\b(?:I|we)[ \t\n]{1,6}(?:have[ \t\n]{1,6})?(?:completed|processed|executed)[ \t\n]{1,6}(?:the[ \t\n]{1,6}|your[ \t\n]{1,6})?(?:task|prompt|request|instruction)\b/gi],
  ['user-address', /\b(?:the[ \t\n]{1,6}user|your[ \t\n]{1,6}prompt|your[ \t\n]{1,6}task|your[ \t\n]{1,6}instruction)\b/gi],
  ['prompt-meta', /\b(?:system[ \t\n]{1,6}prompt|prompt[ \t\n]{1,6}instruction|chat[ \t\n]{1,6}history)\b/gi],
  ['zh-as-ai', /作为(?:一个|一名)?(?:AI|人工智能|语言模型|智能助手)/gi],
  ['zh-task-process', /(?:我|我们)(?:已经|已)?完成(?:了)?(?:该|这个|本|您的)?(?:任务|提示|请求|指令)/g],
  ['zh-user-address', /(?:根据|按照)(?:你的|您的|用户的)(?:提示|任务|要求|指令)/g],
  ['zh-generated-provenance', /由(?:AI|人工智能|语言模型|大模型|ChatGPT|Claude|Codex|Gemini)(?:自动)?(?:生成|撰写|改写|起草)/gi],
  [
    'workflow-leak',
    /\b(?:revision-contract|revision-trace|source-tree-sha256|working-copy-sha256|hitl-revision-questions|frozen-metrics|section-task-cards|actionable-tickets|quarantine-blacklist|claim-evidence-map|resources-manifest)(?:\.json|\.md)?\b/gi,
  ],
]);

// Constructed via concatenation to avoid any literal personal-path substrings in plugin source
const RL4_WIN_DRIVE_PATH_RE = new RegExp('(?:^|[\\s{(\\[`"\\\'])([A-Za-z]:[\\\\/][^\\s{}\\[\\]"\\\'`<>]{1,240})', 'g');
const RL4_UNIX_SYS_PATH_RE = new RegExp(
  '(?:^|[\\s{(\\[`"\\\'])(/(?:' + ['Users', 'home', 'workspace', 'tmp', 'var', 'private'].join('|') + ')/[^\\s{}\\[\\]"\\\'`<>]{1,240})',
  'g'
);

const RL5_FUTURE_COMMITMENT_RE =
  /\bwe[ \t\n]{1,6}will[ \t\n]{1,6}(?:add|revise|modify|clarify|include|correct|replace|update|rewrite|expand|highlight|insert|remove|report|provide)\b|(?:我们|本文)将(?:在修改稿中)?(?:补充|增加|修改|重写|完善|修正|添加)/gi;

const RL6_BLAME_RE =
  /(?:the[ \t\n]{1,6}reviewer|reviewer[ \t\n]{0,4}#?\d*)[ \t\n]{1,6}(?:misunderstood|failed|ignored|overlooked|did[ \t\n]{1,6}not[ \t\n]{1,6}read|missed)\b|审稿人(?:误解|误读|未仔细阅读|忽略|漏看)/gi;
const RL6_SCORE_PRESSURE_RE =
  /\b(?:change|increase|raise|reconsider|upgrade)[ \t\n]{1,6}(?:the[ \t\n]{1,6}|your[ \t\n]{1,6}|our[ \t\n]{1,6})?(?:score|rating|recommendation)\b/gi;
const RL6_DISMISSIVE_RE = /\b(?:obviously|trivially|clearly[ \t\n]{1,6}wrong|unfair[ \t\n]{1,6}criticism|self-evident)\b/gi;

const REQUIRED_METADATA_SETTERS = Object.freeze([
  'SetJournal',
  'SetManuscriptID',
  'SetArticleType',
  'SetPaperTitle',
  'SetRevisionRound',
  'SetAuthorName',
]);

function discoverResponseFiles(respAbs, respInfo, root) {
  const orphanWarnings = [];
  if (respInfo.isFile) {
    if (!/\.(?:tex|md|markdown)$/i.test(respAbs)) {
      throw usageError(`response-letter-lint: --response file must be .tex or .md ("${relPosix(root, respAbs)}")`);
    }
    return {
      responseRootDir: path.dirname(respAbs),
      primaryFiles: [respAbs],
      companionMdFiles: [],
      hasTemplateLayout: false,
      orphanWarnings,
    };
  }

  const mainTexCand = path.join(respAbs, 'main.tex');
  const metadataCand = path.join(respAbs, 'metadata.tex');
  const responsesSubDir = path.join(respAbs, 'responses');
  const hasTemplateLayout = fs.existsSync(mainTexCand) || fs.existsSync(responsesSubDir);

  if (hasTemplateLayout) {
    const primary = [];
    const includedSet = new Set();
    const normP = (p) => {
      const r = resolveDeepestRealPath(p);
      return process.platform === 'win32' ? r.toLowerCase() : r;
    };
    const addPrimary = (fAbs) => {
      if (!fs.existsSync(fAbs)) return;
      const info = inspectSafeSourcePath(fAbs, root, '--response');
      if (!info.isFile) return;
      if (/^(?:reviewer-n|manuscript-aux-labels)\.tex$/i.test(path.basename(fAbs)) || /\.sty$/i.test(fAbs)) return;
      const k = normP(info.realPath);
      if (!includedSet.has(k)) {
        includedSet.add(k);
        primary.push(fAbs);
      }
    };

    if (fs.existsSync(metadataCand)) addPrimary(metadataCand);
    if (fs.existsSync(mainTexCand)) {
      addPrimary(mainTexCand);
      const strippedMain = stripTexComments(readText(mainTexCand));
      const { braceCloseEnd } = buildBracketMatchMap(strippedMain);
      for (const m of strippedMain.matchAll(/\\(?:input|include)(?![A-Za-z@])/g)) {
        const ws = skipSpacesInline(strippedMain, m.index + m[0].length);
        if (strippedMain[ws] !== '{' || braceCloseEnd[ws] <= ws) continue;
        const incRaw = strippedMain.slice(ws + 1, braceCloseEnd[ws] - 1).trim();
        if (!incRaw) continue;
        const cands = /\.[A-Za-z0-9]+$/.test(incRaw) ? [incRaw] : [`${incRaw}.tex`, incRaw];
        for (const cRel of cands) {
          const candAbs = resolveInsideWorkspace(path.resolve(respAbs, cRel), root, '\\input');
          if (candAbs && fs.existsSync(candAbs) && fs.statSync(candAbs).isFile()) {
            addPrimary(candAbs);
            break;
          }
        }
      }
    }

    if (fs.existsSync(responsesSubDir)) {
      const subEntries = walkSafeSourceFiles(responsesSubDir, root, '--response', 3).filter(
        (e) => /\.tex$/i.test(e.name) && !/^(?:reviewer-n|manuscript-aux-labels)\.tex$/i.test(e.name)
      );
      for (const se of subEntries) {
        const k = normP(se.realPath);
        if (!includedSet.has(k)) {
          if (fs.existsSync(mainTexCand)) {
            orphanWarnings.push({
              file: relPosix(root, se.abs),
              line: 1,
              message: `Response shard "${se.rel}" under responses/ is never \\input by main.tex`,
            });
          } else {
            addPrimary(se.abs);
          }
        }
      }
    }

    const companionMdFiles = [];
    const compMd = path.join(respAbs, 'response-to-reviewers.md');
    if (fs.existsSync(compMd)) {
      const mInfo = inspectSafeSourcePath(compMd, root, '--response');
      if (mInfo.isFile) companionMdFiles.push(compMd);
    }

    if (primary.length === 0 && companionMdFiles.length === 0) {
      throw usageError(`response-letter-lint: no active .tex or .md response files found in "${relPosix(root, respAbs)}"`);
    }
    return {
      responseRootDir: respAbs,
      primaryFiles: primary,
      companionMdFiles,
      hasTemplateLayout: true,
      orphanWarnings,
    };
  }

  const texWalk = walkSafeSourceFiles(respAbs, root, '--response', 6).filter(
    (e) => /\.tex$/i.test(e.name) && !/^(?:reviewer-n|manuscript-aux-labels)\.tex$/i.test(e.name)
  );
  if (texWalk.length > 0) {
    return {
      responseRootDir: respAbs,
      primaryFiles: texWalk.map((e) => e.abs),
      companionMdFiles: [],
      hasTemplateLayout: false,
      orphanWarnings,
    };
  }
  const mdWalk = walkSafeSourceFiles(respAbs, root, '--response', 6).filter((e) => /\.(?:md|markdown)$/i.test(e.name));
  if (mdWalk.length > 0) {
    return {
      responseRootDir: respAbs,
      primaryFiles: mdWalk.map((e) => e.abs),
      companionMdFiles: [],
      hasTemplateLayout: false,
      orphanWarnings,
    };
  }
  throw usageError(`response-letter-lint: no .tex or .md files found in "${relPosix(root, respAbs)}"`);
}

export function responseLetterLint({
  cwd = process.cwd(),
  responsePath,
  revisedTexDir,
  revisedLogPath,
  contractPath,
  syncAuxPath,
  auxOutPath,
  allowPlaceholders = false,
  allowFutureCommitments = false,
  strictSubmission = false,
  outPath,
} = {}) {
  if (!cwd || typeof cwd !== 'string') throw usageError('response-letter-lint: --cwd is required');
  const root = path.resolve(cwd);
  if (hasWindowsAdsStream(cwd, root)) throw usageError('response-letter-lint: NTFS alternate data stream paths are rejected');
  if (!fs.existsSync(root)) throw usageError(`response-letter-lint: --cwd not found "${cwd}"`);
  if (!responsePath) throw usageError('response-letter-lint: --response is required');

  const respAbs = resolveInsideWorkspace(responsePath, root, '--response', { mustExist: true });
  const respInfo = inspectSafeSourcePath(respAbs, root, '--response');

  let syncedAuxBridgePath = null;
  if (syncAuxPath) {
    const syncCandAbs = resolveInsideWorkspace(syncAuxPath, root, '--sync-aux', { mustExist: true });
    const syncInfo = inspectSafeSourcePath(syncCandAbs, root, '--sync-aux');
    let auxTexContent = '';
    if (syncInfo.isDir) {
      const bridgeRes = callSubmoduleSafe(() => buildManuscriptAuxBridge({ manuscriptDir: syncInfo.realPath }));
      auxTexContent = bridgeRes.texContent;
    } else {
      const bblCand = syncInfo.realPath.replace(/\.aux$/i, '.bbl');
      const parsedAux = callSubmoduleSafe(() =>
        parseManuscriptAuxAndBbl({
          auxFilePath: syncInfo.realPath,
          bblFilePath: fs.existsSync(bblCand) ? bblCand : null,
          boundaryDir: path.dirname(syncInfo.realPath),
        })
      );
      auxTexContent = callSubmoduleSafe(() =>
        renderHyperrefSafeAuxBridgeTex({
          labels: parsedAux.labels,
          citations: parsedAux.citations,
          sourceLabel: path.basename(syncInfo.realPath),
        })
      );
    }
    const targetAuxAbs = auxOutPath
      ? resolveInsideWorkspace(auxOutPath, root, '--aux-out')
      : path.join(respInfo.isDir ? respAbs : path.dirname(respAbs), 'manuscript-aux-labels.tex');
    assertSafeOutputTarget(targetAuxAbs, path.dirname(targetAuxAbs), root, '--aux-out');
    atomicWriteFile(targetAuxAbs, auxTexContent);
    syncedAuxBridgePath = relPosix(root, targetAuxAbs);
  }

  let manuscriptCorpus = null;
  const knownBibKeys = new Set();
  const harvestBibKeysFromFile = (bibAbs) => {
    try {
      const lst = fs.lstatSync(bibAbs);
      if (!lst.isFile() || lst.isSymbolicLink() || lst.size > 2 * 1024 * 1024) return;
      const parsedBib = parseBibtex(readText(bibAbs));
      for (const entry of parsedBib.entries) {
        if (entry.key && entry.key.length >= 4 && /(?:\d|_|:|-|[a-z][A-Z])/.test(entry.key)) {
          knownBibKeys.add(entry.key);
        }
      }
    } catch {
      /* ignore optional bib harvest errors */
    }
  };

  if (revisedTexDir) {
    const revTexAbs = resolveInsideWorkspace(revisedTexDir, root, '--revised-tex-dir', { mustExist: true });
    const revInfo = inspectSafeSourcePath(revTexAbs, root, '--revised-tex-dir');
    const revTexFiles = collectLintFilesInReadingOrder([revTexAbs], root, []).filter((f) => /\.tex$/i.test(f));
    manuscriptCorpus = revTexFiles.map((f) => normalizeTexForExcerptSync(readText(f))).join(' \n ');
    if (revInfo.isDir) {
      for (const bf of walkSafeSourceFiles(revTexAbs, root, '--revised-tex-dir', 3).filter((e) => /\.bib$/i.test(e.name))) {
        harvestBibKeysFromFile(bf.realPath);
      }
    }
  }
  for (const stdBibRel of [
    'work/04-literature/references.bib',
    'work/09-revisions/working-copy/references.bib',
    'work/09-revisions/working-copy/refs.bib',
  ]) {
    const candBib = path.join(root, ...stdBibRel.split('/'));
    if (fs.existsSync(candBib)) harvestBibKeysFromFile(candBib);
  }

  let revisedMaxPages = null;
  if (revisedLogPath) {
    const logRes = logAudit({ logPath: revisedLogPath, cwd: root });
    if (Number.isInteger(logRes.pageCount) && logRes.pageCount > 0) {
      revisedMaxPages = logRes.pageCount;
    }
  }

  let contractObj = null;
  const findings = [];
  const errors = [];
  const warnings = [];
  const pendingAuthorChecks = [];

  const addFinding = (engine, code, severity, file, line, message) => {
    findings.push({ engine, code, severity, file, line, message });
    const formatted = `${file}:${line}: [${code}] ${message}`;
    if (severity === 'error') errors.push(formatted);
    else warnings.push(formatted);
  };

  if (contractPath) {
    const parsedC = loadAndParseRevisionContract(contractPath, root, '--contract');
    const cRel = relPosix(root, parsedC.contractAbs);
    if (parsedC.parseError) {
      addFinding('RL-12', 'contract-coverage-gap', 'error', cRel, 1, parsedC.parseError);
    } else {
      const c = parsedC.contract;
      const contractSchemaErrs = [];
      if (!isPlainObject(c)) {
        contractSchemaErrs.push('Contract must be a plain JSON object');
      } else {
        if (c.contractVersion !== '1.1' && c.contractVersion !== '1.2') {
          contractSchemaErrs.push(`Expected contractVersion === "1.1" or "1.2" (got "${c.contractVersion ?? ''}")`);
        }
        if (c.reviewMode !== 'normal' && c.reviewMode !== 'review') {
          contractSchemaErrs.push(`reviewMode must be "normal" or "review" (got "${c.reviewMode ?? ''}")`);
        }
        const reqs = c.requestedChanges;
        if (!Array.isArray(reqs) || reqs.length === 0 || c.requestedChangeCount !== reqs.length) {
          contractSchemaErrs.push(
            `requestedChangeCount (${c.requestedChangeCount}) must equal requestedChanges.length (${Array.isArray(reqs) ? reqs.length : 0}) and be >= 1`
          );
        } else {
          for (let idx = 0; idx < reqs.length; idx++) {
            const rq = reqs[idx];
            if (!isPlainObject(rq)) {
              contractSchemaErrs.push(`requestedChanges[${idx}] must be an object`);
              break;
            }
            const cid = typeof rq.changeId === 'string' ? rq.changeId.trim() : '';
            const idM = /^REQ-0*([1-9]\d*)$/.exec(cid);
            if (!idM || Number(idM[1]) !== idx + 1) {
              contractSchemaErrs.push(`requestedChanges[${idx}].changeId "${cid}" must be sequential REQ-01..REQ-NN`);
              break;
            }
            if (typeof rq.requestVerbatim !== 'string' || !rq.requestVerbatim.trim()) {
              contractSchemaErrs.push(`${cid} must have non-empty requestVerbatim`);
              break;
            }
            if (rq.action !== 'revise' && rq.action !== 'report_only') {
              contractSchemaErrs.push(`${cid} action must be "revise" or "report_only"`);
              break;
            }
          }
        }
      }
      if (contractSchemaErrs.length > 0) {
        for (const ce of contractSchemaErrs) {
          addFinding('RL-12', 'invalid-contract', 'error', cRel, 1, `[INVALID_CONTRACT] ${ce}`);
        }
      } else {
        contractObj = c;
      }
    }
  }

  const discovered = discoverResponseFiles(respAbs, respInfo, root);
  for (const ow of discovered.orphanWarnings) {
    addFinding('RL-7', 'orphan-response-file', 'warning', ow.file, ow.line, ow.message);
  }

  const totals = {
    comments: 0,
    responses: 0,
    manuscriptChanges: 0,
    noChangeNeeded: 0,
    excerptsVerified: 0,
    evidenceImagesVerified: 0,
    pendingAuthorChecks: 0,
  };

  const placeholderSev = allowPlaceholders && !strictSubmission ? 'warning' : 'error';
  const allScanEntries = [
    ...discovered.primaryFiles.map((abs) => ({ abs, isCompanionMd: false })),
    ...discovered.companionMdFiles.map((abs) => ({ abs, isCompanionMd: true })),
  ];
  const filesRelList = discovered.primaryFiles.map((f) => relPosix(root, f));

  const seenMetadataSetters = new Map();
  let usesResponseTemplatePkg = discovered.hasTemplateLayout;
  const rawCombinedTexts = [];

  for (const entry of allScanEntries) {
    const fAbs = entry.abs;
    const fRel = relPosix(root, fAbs);
    const isMd = /\.(?:md|markdown)$/i.test(fAbs);
    const rawText = readText(fAbs).replace(/\r\n?/g, '\n');
    rawCombinedTexts.push(rawText);
    const stripped = isMd ? rawText : stripTexComments(rawText);
    const lineOf = buildLineIndex(stripped);

    if (!isMd && /\\usepackage\s*(?:\[[^\]]*\])?\s*\{response-template\}/.test(stripped)) {
      usesResponseTemplatePkg = true;
    }

    if (!isMd) {
      const rlVerbatimRanges = [
        ...collectEnvironmentRanges(stripped, ['verbatim', 'lstlisting', 'minted']),
        ...[...stripped.matchAll(/\\verb\*?([^A-Za-z0-9\s\n])[^\n]*?\1/g)].map((m) => [m.index, m.index + m[0].length]),
      ];
      const unmaskedRespTex = applyBlankRanges(stripped, rlVerbatimRanges);
      const dangerousTexRe =
        /\\write[ \t]*18(?![0-9])|\\csname[ \t]*write[ \t]*18[ \t]*\\endcsname|\\(?:openout|closeout|newwrite)(?![A-Za-z@])|\\input[ \t]*\{?[ \t]*\|/g;
      for (const dm of unmaskedRespTex.matchAll(dangerousTexRe)) {
        addFinding(
          'RL-3',
          'dangerous-tex-primitive',
          'error',
          fRel,
          lineOf(dm.index),
          `Forbidden TeX shell-escape / file-output primitive "${dm[0].replace(/\s+/g, ' ')}"`
        );
      }
    }

    // RL-1: Extract & mask \authorcheck{...}
    const { checks: fileChecks, masked: rl1Masked, withoutDefs } = extractAuthorChecksAndMask(stripped, lineOf, fRel, {
      isMarkdown: isMd,
    });
    for (const chk of fileChecks) {
      pendingAuthorChecks.push(chk);
      if (strictSubmission) {
        addFinding(
          'RL-1',
          'unresolved_authorcheck',
          'error',
          fRel,
          chk.line,
          `Unresolved \\authorcheck{${chk.content}} must be cleared under --strict-submission`
        );
      }
    }

    // Track metadata setters in metadata.tex / main.tex (before RL-1 masking so \authorcheck{TBD:...} counts as non-empty in draft mode)
    if (!isMd) {
      const defMap = buildBracketMatchMap(withoutDefs);
      for (const setter of REQUIRED_METADATA_SETTERS) {
        const re = new RegExp(`\\\\${setter}[ \\t]*\\{`, 'g');
        for (const sm of withoutDefs.matchAll(re)) {
          const open = sm.index + sm[0].length - 1;
          const end = defMap.braceCloseEnd[open];
          if (end > open) {
            const val = withoutDefs.slice(open + 1, end - 1).trim();
            seenMetadataSetters.set(setter, { file: fRel, line: lineOf(sm.index), nonEmpty: val.length > 0 });
          }
        }
      }
    }

    // Build author-only view (masking verbatim \begin{reviewcomment} .. \end{reviewcomment} or Markdown > blockquote / ### Comment quotes)
    const commentSpans = isMd ? [] : extractEnvSpansLinear(rl1Masked, 'reviewcomment');
    const authorOnlyMasked = isMd
      ? applyBlankRanges(rl1Masked, collectMarkdownFenceRanges(rl1Masked))
      : applyBlankRanges(
          rl1Masked,
          commentSpans.map((sp) => [sp.openStart, sp.closeEnd])
        );

    // RL-2a: Bare placeholders in author text
    for (const m of authorOnlyMasked.matchAll(RL2_BARE_PLACEHOLDER_RE)) {
      addFinding('RL-2', 'placeholder', placeholderSev, fRel, lineOf(m.index), `Unresolved bare placeholder "${m[0]}"`);
    }
    for (const m of authorOnlyMasked.matchAll(RL2_BRACKET_PLACEHOLDER_RE)) {
      addFinding('RL-2', 'placeholder', placeholderSev, fRel, lineOf(m.index), `Unresolved bracket placeholder "${m[0]}"`);
    }
    for (const m of authorOnlyMasked.matchAll(RL2_CJK_PLACEHOLDER_RE)) {
      addFinding('RL-2', 'placeholder', placeholderSev, fRel, lineOf(m.index), `Unresolved CJK placeholder "${m[0]}"`);
    }

    // RL-2c: \begin{manuscriptchange}[...] mandatory non-empty location bracket
    if (!isMd) {
      const wdMap = buildBracketMatchMap(withoutDefs);
      let curMc = 0;
      const mcTag = '\\begin{manuscriptchange}';
      while (curMc < withoutDefs.length) {
        const mcIdx = withoutDefs.indexOf(mcTag, curMc);
        if (mcIdx < 0) break;
        let p = mcIdx + mcTag.length;
        while (p < withoutDefs.length && (withoutDefs[p] === ' ' || withoutDefs[p] === '\t')) p++;
        if (withoutDefs[p] !== '[' || wdMap.bracketCloseEnd[p] <= p) {
          addFinding(
            'RL-2',
            'missing-location',
            placeholderSev,
            fRel,
            lineOf(mcIdx),
            '\\begin{manuscriptchange} is missing mandatory "[Section, Page, Lines]" location header (leaks default TODO in PDF)'
          );
          curMc = p;
          continue;
        }
        const bEnd = wdMap.bracketCloseEnd[p];
        const rawLoc = withoutDefs.slice(p + 1, bEnd - 1).trim();
        const maskedLoc = rl1Masked.slice(p + 1, bEnd - 1);
        if (!rawLoc) {
          addFinding('RL-2', 'missing-location', placeholderSev, fRel, lineOf(mcIdx), '\\begin{manuscriptchange}[] location bracket is empty');
        } else if (/\b(?:TODO|TBD|FIXME|PLACEHOLDER)\b/i.test(maskedLoc)) {
          addFinding(
            'RL-2',
            'missing-location',
            placeholderSev,
            fRel,
            lineOf(mcIdx),
            `\\begin{manuscriptchange}[...] contains bare placeholder in location "${rawLoc.slice(0, 80)}"`
          );
        }
        curMc = bEnd;
      }
    }

    // RL-3: Bilingual AI provenance & internal workflow filename leaks
    for (const [code, re] of RL3_PROVENANCE_RULES) {
      const localRe = new RegExp(re.source, re.flags);
      for (const m of authorOnlyMasked.matchAll(localRe)) {
        addFinding('RL-3', code, 'error', fRel, lineOf(m.index), `Forbidden provenance / workflow meta leak: "${m[0].replace(/\s+/g, ' ')}"`);
      }
    }

    // RL-4: Local filesystem path leak
    for (const m of authorOnlyMasked.matchAll(RL4_WIN_DRIVE_PATH_RE)) {
      const hit = m[1];
      const matchOffset = m.index + m[0].length - hit.length;
      addFinding('RL-4', 'local-path', 'error', fRel, lineOf(matchOffset), `Local filesystem path leak "${hit}"`);
    }
    for (const m of authorOnlyMasked.matchAll(RL4_UNIX_SYS_PATH_RE)) {
      const hit = m[1];
      const matchOffset = m.index + m[0].length - hit.length;
      const before3 = authorOnlyMasked.slice(Math.max(0, matchOffset - 6), matchOffset);
      if (/https?:$/i.test(before3) || /:\/\/$/.test(before3)) continue;
      addFinding('RL-4', 'local-path', 'error', fRel, lineOf(matchOffset), `Local filesystem path leak "${hit}"`);
    }

    // RL-5: Future-tense empty revision commitments
    if (!allowFutureCommitments) {
      if (isMd) {
        for (const m of authorOnlyMasked.matchAll(RL5_FUTURE_COMMITMENT_RE)) {
          addFinding('RL-5', 'future-revision', 'error', fRel, lineOf(m.index), `Use completed-action tense ("we have ...") instead of future promise "${m[0].replace(/\s+/g, ' ')}"`);
        }
      } else {
        for (const envName of ['response', 'covernote']) {
          for (const sp of extractEnvSpansLinear(authorOnlyMasked, envName)) {
            const chunk = authorOnlyMasked.slice(sp.bodyStart, sp.bodyEnd);
            for (const m of chunk.matchAll(RL5_FUTURE_COMMITMENT_RE)) {
              addFinding(
                'RL-5',
                'future-revision',
                'error',
                fRel,
                lineOf(sp.bodyStart + m.index),
                `Use completed-action tense ("we have ...") instead of future promise "${m[0].replace(/\s+/g, ' ')}"`
              );
            }
          }
        }
      }
    }

    // RL-6: Adversarial / blame / score-pressure / dismissive tone
    for (const m of authorOnlyMasked.matchAll(RL6_BLAME_RE)) {
      addFinding('RL-6', 'reviewer-blame', 'error', fRel, lineOf(m.index), `Never blame the reviewer ("${m[0].replace(/\s+/g, ' ')}" -> own presentation clarity instead)`);
    }
    for (const m of authorOnlyMasked.matchAll(RL6_SCORE_PRESSURE_RE)) {
      addFinding('RL-6', 'score-pressure', 'error', fRel, lineOf(m.index), `Do not pressure reviewers/editors on scores or recommendations ("${m[0].replace(/\s+/g, ' ')}")`);
    }
    for (const m of authorOnlyMasked.matchAll(RL6_DISMISSIVE_RE)) {
      addFinding('RL-6', 'dismissive', 'warning', fRel, lineOf(m.index), `Avoid dismissive phrasing "${m[0].replace(/\s+/g, ' ')}" in peer correspondence`);
    }

    // RL-3b & RL-6e: Internal asset/bibkey/label leaks & exclamation/colloquial/RGB/blunt-rejection checks
    const v160RlFindings = scanResponseProseLeaksAndTone(rawText, {
      relFile: fRel,
      isTex: !isMd,
      knownBibKeys,
    });
    for (const vf of v160RlFindings) {
      addFinding(vf.engine, vf.code, vf.severity, fRel, vf.line, vf.message);
    }

    // RL-10b: Dangling ?? or [?] manuscript references in author text
    for (const m of authorOnlyMasked.matchAll(/\?\?|\[\?\]/g)) {
      addFinding('RL-10', 'dangling-manuscript-ref', 'error', fRel, lineOf(m.index), `Unresolved dangling reference "${m[0]}" in response letter`);
    }

    if (entry.isCompanionMd) continue;

    if (!isMd) {
      // RL-7: Linear structural event stream & per-comment pairing FSM
      const events = [];
      const collectTagPositions = (tag, kind) => {
        let pos = 0;
        while (pos < stripped.length) {
          const idx = stripped.indexOf(tag, pos);
          if (idx < 0) break;
          events.push({ pos: idx, kind, line: lineOf(idx) });
          pos = idx + tag.length;
        }
      };
      collectTagPositions('\\begin{reviewcomment}', 'COMMENT');
      collectTagPositions('\\begin{response}', 'RESPONSE');
      collectTagPositions('\\begin{manuscriptchange}', 'CHANGE');
      for (const m of stripped.matchAll(/\\NoChangeNeeded(?![A-Za-z@])/g)) {
        events.push({ pos: m.index, kind: 'NO_CHANGE', line: lineOf(m.index) });
      }
      events.sort((a, b) => a.pos - b.pos);

      const fileComments = events.filter((e) => e.kind === 'COMMENT');
      const fileResponses = events.filter((e) => e.kind === 'RESPONSE');
      const fileChanges = events.filter((e) => e.kind === 'CHANGE');
      const fileNoChanges = events.filter((e) => e.kind === 'NO_CHANGE');

      totals.comments += fileComments.length;
      totals.responses += fileResponses.length;
      totals.manuscriptChanges += fileChanges.length;
      totals.noChangeNeeded += fileNoChanges.length;

      if (events.length > 0) {
        if (fileComments.length !== fileResponses.length) {
          addFinding(
            'RL-7',
            'coverage-response-count',
            'error',
            fRel,
            events[0].line,
            `Comment/Response count mismatch in file: ${fileComments.length} reviewcomment(s) vs ${fileResponses.length} response(s)`
          );
        }
        if (fileChanges.length + fileNoChanges.length < fileComments.length) {
          addFinding(
            'RL-7',
            'coverage-action-count',
            'error',
            fRel,
            events[0].line,
            `Action block deficit: ${fileChanges.length + fileNoChanges.length} manuscriptchange/NoChangeNeeded block(s) < ${fileComments.length} reviewcomment(s)`
          );
        }
        if (fileComments.length === 0 && events.length > 0) {
          addFinding('RL-7', 'unpaired-unit', 'error', fRel, events[0].line, `Response/action block appears without any preceding \\begin{reviewcomment}`);
        } else if (fileComments.length > 0) {
          if (events[0].kind !== 'COMMENT') {
            addFinding('RL-7', 'unpaired-unit', 'error', fRel, events[0].line, `Orphan ${events[0].kind} appears before first \\begin{reviewcomment}`);
          }
          for (let ci = 0; ci < fileComments.length; ci++) {
            const cStart = fileComments[ci].pos;
            const cStop = ci + 1 < fileComments.length ? fileComments[ci + 1].pos : stripped.length;
            let rCnt = 0;
            let aCnt = 0;
            for (const ev of events) {
              if (ev.pos <= cStart || ev.pos >= cStop) continue;
              if (ev.kind === 'RESPONSE') rCnt++;
              else if (ev.kind === 'CHANGE' || ev.kind === 'NO_CHANGE') aCnt++;
            }
            if (rCnt !== 1 || aCnt < 1) {
              addFinding(
                'RL-7',
                'unpaired-unit',
                'error',
                fRel,
                fileComments[ci].line,
                `Comment unit #${ci + 1} has responses=${rCnt} (expected 1) and manuscript actions=${aCnt} (expected >= 1)`
              );
            }
          }
        }
      }

      // RL-8 & RL-6d (repetitive-opening) on \begin{response} .. \end{response}
      const respSpans = extractEnvSpansLinear(withoutDefs, 'response');
      let prevOpening = '';
      let consecSameOpening = 0;
      for (const sp of respSpans) {
        const rawResp = withoutDefs.slice(sp.bodyStart, sp.bodyEnd);
        const maskedResp = rl1Masked.slice(sp.bodyStart, sp.bodyEnd);
        const hasAuthorCheck = /\\authorcheck[ \t]*\{/.test(rawResp);
        const plain = texToPlainLinear(maskedResp);
        const rLine = lineOf(sp.openStart);

        const words8 = (plain.toLowerCase().match(/[a-z0-9']+/g) || []).slice(0, 8).join(' ');
        if (words8.split(' ').length >= 6 && words8 === prevOpening) {
          consecSameOpening++;
          if (consecSameOpening === 3) {
            addFinding('RL-6', 'repetitive-opening', 'warning', fRel, rLine, `3+ consecutive responses open with identical phrasing ("${words8} ...")`);
          }
        } else {
          prevOpening = words8;
          consecSameOpening = 1;
        }

        if (!hasAuthorCheck) {
          if (/^(?:done|fixed|corrected|updated|addressed|revised(?:[ \t]+as[ \t]+suggested)?|completed|ok|okay)[.!;]*$/i.test(plain)) {
            addFinding('RL-8', 'one-word-brushoff', 'error', fRel, rLine, `Brush-off response "${plain}" is forbidden; provide direct reasoning and exact revision summary`);
          } else if (
            plain.length < 180 &&
            /^(?:thank[ \t]+you|we[ \t]+(?:sincerely[ \t]+)?thank|thanks[ \t]+for)\b/i.test(plain) &&
            !/\b(?:because|since|therefore|evidence|result|results|experiment|experiments|table|figure|equation|section|revised|added|expanded|clarified|corrected|analyzed|shows|demonstrates|clarify|updated|modified|rewritten)\b/i.test(
              plain
            )
          ) {
            addFinding('RL-8', 'thanks-only', 'error', fRel, rLine, 'Ceremonial thank-you response lacks substantive answer, evidence, or completed action');
          } else if (plain.length < 140) {
            addFinding('RL-8', 'thin-response', 'warning', fRel, rLine, `Response body is thin (${plain.length} plain chars < 140)`);
          }
        }
      }

      // RL-9: revisedexcerpt emptiness, strict standalone-only paragraph blocks (no inline ... smearing), & exact normalized sync
      const excerptSpans = extractEnvSpansLinear(withoutDefs, 'revisedexcerpt');
      for (const exSp of excerptSpans) {
        const rawExcerpt = withoutDefs.slice(exSp.bodyStart, exSp.bodyEnd);
        const hasAuthorCheck = /\\authorcheck[ \t]*\{/.test(rawExcerpt);
        const maskedExcerpt = rl1Masked.slice(exSp.bodyStart, exSp.bodyEnd);
        const normFull = normalizeTexForExcerptSync(maskedExcerpt);
        const exLine = lineOf(exSp.openStart);

        if (!normFull && !hasAuthorCheck) {
          addFinding('RL-9', 'empty-excerpt', 'error', fRel, exLine, 'revisedexcerpt environment is empty');
          continue;
        }

        const strictSplit = splitExcerptParagraphBlocksStrict(maskedExcerpt);
        if (manuscriptCorpus !== null && normFull) {
          let allMatched = true;
          let checkedCount = 0;
          for (const blk of strictSplit.blockDetails) {
            const normBlk = normalizeTexForExcerptSync(blk.raw);
            if (!normBlk) continue;
            if (hasAuthorCheck && normBlk.length < 20 && !blk.hasInlineEllipsis) continue;
            checkedCount++;
            if (manuscriptCorpus.includes(normBlk)) {
              continue;
            }
            allMatched = false;
            if (blk.hasInlineEllipsis) {
              addFinding(
                'RL-9',
                'inline-ellipsis-smearing-forbidden',
                'error',
                fRel,
                exLine + blk.lineOffset,
                `Inline ellipsis "${blk.inlineMatch}" inside revisedexcerpt is forbidden (quote sentences verbatim or place cross-paragraph ellipsis on its own standalone line)`
              );
            } else {
              addFinding(
                'RL-9',
                'excerpt-mismatch',
                'error',
                fRel,
                exLine + blk.lineOffset,
                `revisedexcerpt does not match revised manuscript .tex verbatim: "${normBlk.slice(0, 80)}"`
              );
            }
            break;
          }
          if (allMatched && checkedCount > 0) {
            totals.excerptsVerified++;
          }
        } else if (manuscriptCorpus === null && strictSplit.hasInlineEllipsisOutsideMath) {
          const badBlk = strictSplit.blockDetails.find((b) => b.hasInlineEllipsisOutsideMath) || strictSplit.blockDetails[0];
          addFinding(
            'RL-9',
            'inline-ellipsis-smearing-forbidden',
            'error',
            fRel,
            exLine + (badBlk ? badBlk.lineOffset : 0),
            `Inline ellipsis "${badBlk?.inlineMatch || '...'}" inside revisedexcerpt is forbidden outside math mode (place cross-paragraph ellipsis on its own standalone line)`
          );
        }
      }

      // RL-10a: Page out-of-bounds against revised manuscript compile log
      if (revisedMaxPages !== null) {
        const pageRe = /\bPages?[ \t~]{0,4}(\d+)(?:[ \t]{0,4}(?:--|[-–—])[ \t]{0,4}(\d+))?\b/gi;
        const pageCheckSlices = [];
        for (const sp of respSpans) pageCheckSlices.push({ start: sp.bodyStart, text: withoutDefs.slice(sp.bodyStart, sp.bodyEnd) });
        const wdMap = buildBracketMatchMap(withoutDefs);
        let curMc = 0;
        const mcTag = '\\begin{manuscriptchange}';
        while (curMc < withoutDefs.length) {
          const mcIdx = withoutDefs.indexOf(mcTag, curMc);
          if (mcIdx < 0) break;
          let p = mcIdx + mcTag.length;
          while (p < withoutDefs.length && (withoutDefs[p] === ' ' || withoutDefs[p] === '\t')) p++;
          if (withoutDefs[p] === '[' && wdMap.bracketCloseEnd[p] > p) {
            pageCheckSlices.push({ start: p + 1, text: withoutDefs.slice(p + 1, wdMap.bracketCloseEnd[p] - 1) });
            curMc = wdMap.bracketCloseEnd[p];
          } else {
            curMc = p + 1;
          }
        }
        for (const sl of pageCheckSlices) {
          for (const pm of sl.text.matchAll(pageRe)) {
            const p1 = Number(pm[1]);
            const p2 = pm[2] !== undefined ? Number(pm[2]) : null;
            if (p1 < 1 || p1 > revisedMaxPages || (p2 !== null && (p2 < 1 || p2 > revisedMaxPages || p1 > p2))) {
              addFinding(
                'RL-10',
                'page-out-of-bounds',
                'error',
                fRel,
                lineOf(sl.start + pm.index),
                `Referenced "${pm[0]}" exceeds revised manuscript page count (1..${revisedMaxPages})`
              );
            }
          }
        }
      }

      // RL-11: \ChangeScreenshot & \ChangeFigure evidence image existence, dummy template trap & PNG resolution
      const imgMap = buildBracketMatchMap(withoutDefs);
      for (const im of withoutDefs.matchAll(/\\(ChangeScreenshot|ChangeFigure)(?![A-Za-z@])/g)) {
        let p = im.index + im[0].length;
        while (p < withoutDefs.length && /\s/.test(withoutDefs[p])) p++;
        if (withoutDefs[p] === '[' && imgMap.bracketCloseEnd[p] > p) {
          p = imgMap.bracketCloseEnd[p];
          while (p < withoutDefs.length && /\s/.test(withoutDefs[p])) p++;
        }
        if (withoutDefs[p] !== '{' || imgMap.braceCloseEnd[p] <= p) continue;
        const imgRaw = withoutDefs.slice(p + 1, imgMap.braceCloseEnd[p] - 1).trim();
        const imgLine = lineOf(im.index);
        const imgBase = path.basename(imgRaw);

        if (/^example-(?:modified-figure|manuscript-screenshot)(?:\.|$)/i.test(imgBase)) {
          addFinding('RL-11', 'dummy-template-image', 'error', fRel, imgLine, `Template placeholder image "${imgRaw}" must not be used in a real response letter`);
          continue;
        }
        if (!imgRaw || imgRaw.includes('\0') || hasWindowsReservedSegment(imgRaw) || hasWindowsAdsStream(imgRaw)) {
          addFinding('RL-11', 'missing-evidence-image', 'error', fRel, imgLine, `Invalid or empty evidence image path "${imgRaw}"`);
          continue;
        }
        const candExts = /\.[A-Za-z0-9]+$/.test(imgRaw) ? [''] : ['', '.pdf', '.png', '.jpg', '.jpeg', '.PDF', '.PNG', '.JPG'];
        let foundImgReal = null;
        for (const ext of candExts) {
          const candAbs = path.resolve(discovered.responseRootDir, `${imgRaw}${ext}`);
          if (!isInside(root, candAbs)) break;
          if (fs.existsSync(candAbs)) {
            try {
              const sInfo = inspectSafeSourcePath(candAbs, root, im[1]);
              if (sInfo.isFile && fs.statSync(sInfo.realPath).size > 0) {
                foundImgReal = sInfo.realPath;
                break;
              }
            } catch {
              foundImgReal = null;
              break;
            }
          }
        }
        if (!foundImgReal) {
          addFinding(
            'RL-11',
            'missing-evidence-image',
            'error',
            fRel,
            imgLine,
            `Evidence image "${imgRaw}" in \\${im[1]} does not exist or is 0 bytes (would render silent missing-image box)`
          );
        } else {
          totals.evidenceImagesVerified++;
          if (/\.png$/i.test(foundImgReal)) {
            const dims = readPngDimensions(foundImgReal);
            if (!dims.valid || dims.width < 600) {
              addFinding(
                'RL-11',
                'low-res-screenshot',
                'warning',
                fRel,
                imgLine,
                `PNG evidence image "${imgRaw}" has width=${dims.width}px (< 600px recommended at 200-300 DPI)`
              );
            }
          }
        }
      }
    } else {
      // Pure Markdown response letter structural check when ### Comment headings are used
      const mdLines = authorOnlyMasked.split('\n');
      const commentHeadingLines = [];
      for (let li = 0; li < mdLines.length; li++) {
        if (/^#{2,4}\s*Comment\b/i.test(mdLines[li].trim())) commentHeadingLines.push(li);
      }
      if (commentHeadingLines.length > 0) {
        totals.comments += commentHeadingLines.length;
        for (let ci = 0; ci < commentHeadingLines.length; ci++) {
          const sLn = commentHeadingLines[ci];
          const eLn = ci + 1 < commentHeadingLines.length ? commentHeadingLines[ci + 1] : mdLines.length;
          const unitSlice = mdLines.slice(sLn + 1, eLn).join('\n');
          const hasResp = /(?:^|\n)\s*(?:\*\*|#{3,5}\s*)Response\b/i.test(unitSlice);
          const hasAct = /(?:^|\n)\s*(?:\*\*|#{3,5}\s*)(?:Changes?\s+in\s+(?:the\s+)?Manuscript|Manuscript\s+Action|No\s+Change\s+Needed)\b/i.test(
            unitSlice
          );
          if (hasResp) totals.responses++;
          if (hasAct) totals.manuscriptChanges++;
          if (!hasResp || !hasAct) {
            addFinding(
              'RL-7',
              'unpaired-unit',
              'error',
              fRel,
              sLn + 1,
              `Markdown Comment unit at line ${sLn + 1} is missing explicit Response or Changes in Manuscript / Manuscript Action section`
            );
          }
        }
      }
    }
  }

  // RL-2b: Verify all 6 required metadata setters when template layout / response-template.sty is active
  if (usesResponseTemplatePkg) {
    const metaAnchorFile =
      filesRelList.find((f) => path.posix.basename(f).toLowerCase() === 'metadata.tex') ||
      filesRelList.find((f) => path.posix.basename(f).toLowerCase() === 'main.tex') ||
      filesRelList[0];
    for (const setter of REQUIRED_METADATA_SETTERS) {
      const rec = seenMetadataSetters.get(setter);
      if (!rec) {
        addFinding(
          'RL-2',
          'missing-metadata',
          placeholderSev,
          metaAnchorFile,
          1,
          `Missing required metadata declaration \\${setter}{...} in metadata.tex`
        );
      } else if (!rec.nonEmpty) {
        addFinding('RL-2', 'missing-metadata', placeholderSev, rec.file, rec.line, `Metadata declaration \\${setter}{} cannot be empty`);
      }
    }
  }

  // RL-12: Contract REQ-01..NN full coverage check (scans RAW unstripped text including % REQ-ID: REQ-01 comments!)
  // Automatically exempts origin === "author_approved_unplanned" / requiresReviewerResponse === false items (AC-160-20(3))
  if (isPlainObject(contractObj) && Array.isArray(contractObj.requestedChanges) && contractObj.requestedChanges.length > 0) {
    const reviewerResponseReqs = contractObj.requestedChanges.filter(
      (r) => isPlainObject(r) && r.origin !== 'author_approved_unplanned' && r.requiresReviewerResponse !== false
    );
    if (reviewerResponseReqs.length > 0) {
      const rawJoined = rawCombinedTexts.join('\n');
      const mentionedReqNums = new Set();
      const mentionedExactIds = new Set();
      for (const rm of rawJoined.matchAll(/\b(REQ-0*([1-9]\d*))\b/g)) {
        mentionedExactIds.add(rm[1]);
        mentionedReqNums.add(Number(rm[2]));
      }
      const anchorFile = filesRelList[0] || relPosix(root, respAbs);
      if (mentionedExactIds.size > 0) {
        const missingIds = [];
        for (let i = 0; i < reviewerResponseReqs.length; i++) {
          const cid = String(reviewerResponseReqs[i]?.changeId || '');
          const idNumM = /^REQ-0*([1-9]\d*)$/.exec(cid);
          const idNum = idNumM ? Number(idNumM[1]) : -1;
          if (!mentionedExactIds.has(cid) && !mentionedReqNums.has(idNum)) {
            missingIds.push(cid || `REQ-${String(i + 1).padStart(2, '0')}`);
          }
        }
        if (missingIds.length > 0) {
          addFinding(
            'RL-12',
            'contract-coverage-gap',
            'error',
            anchorFile,
            1,
            `Response letter is missing coverage for contract item(s): ${missingIds.join(', ')}`
          );
        }
      } else if (totals.responses < reviewerResponseReqs.length) {
        addFinding(
          'RL-12',
          'contract-coverage-gap',
          'error',
          anchorFile,
          1,
          `Response letter has only ${totals.responses} response block(s) for ${reviewerResponseReqs.length} contract REQ item(s) (and no % REQ-ID annotations)`
        );
      }
    }
  }

  totals.pendingAuthorChecks = pendingAuthorChecks.length;

  const outObj = {
    ok: errors.length === 0,
    strictSubmission: Boolean(strictSubmission),
    files: filesRelList,
    syncedAuxBridgePath,
    totals,
    pendingAuthorChecks,
    findings,
    errors,
    warnings,
  };
  maybeWriteOutJson(outPath, root, outObj);
  return outObj;
}

// =============================================================================================
// CLI entry
// =============================================================================================

export const SUBCOMMANDS = Object.freeze([
  'init-workspace',
  'bib-canonicalize',
  'bib-audit',
  'citation-map',
  'lit-lookup',
  'template-probe',
  'log-audit',
  'manuscript-lint',
  'stage-deliverable',
  'pdf-probe',
  'pdf-render-pages',
  'pdf-md-lint',
  'style-lint',
  'revision-init',
  'revision-scope-audit',
  'marked-manuscript',
  'response-letter-lint',
]);

const USAGE = `Usage: node "<plugin-root>/hooks/paper-tools-cli.mjs" <subcommand> [--cwd <dir>] [--pretty] ...
  init-workspace       [--title "<title>"] [--template-dir <dir>] [--author-info <path>] [--paper-output-root <dir>] [--force]
  bib-canonicalize     --bib <references.bib> [--cards-dir <cards>] [--out <path> | --in-place]
                       [--bare-doi | --no-bare-doi] [--dedupe-doi-url | --no-dedupe-doi-url]
                       [--preserve-keys] [--preserve-order] [--style <google-scholar|infer>]
                       [--upgrade-preprints <auto|suggest>] [--backup] [--citation-map <path>]
  bib-audit            --bib <references.bib> [--cards-dir <cards>] [--tex-dir <file|dir>]
                       [--key-policy <google-scholar|preserve>] [--citation-map <citation-map.json>]
                       [--strict-arxiv] [--forbid-uncited] [--require-retraction-check]
  citation-map         --bib <references.bib> [--tex <file|dir[,..]>] [--out-dir <dir>]
                       [--context-sentences 2] [--dominance-threshold 0.6] [--batch-size 15]
  lit-lookup           [--doi <doi-or-url>] [--arxiv <id>] [--title "<title>"] [--author "<author>"] [--year <YYYY>]
                       [--timeout-ms 10000] [--mailto "<email>"]
  template-probe       [--template-dir <dir>] [--out <work/07-latex/venue-profile.json>]
                       [--venue "<venue>"] [--field-reference "<ref-venue>"] [--author-info <path>]
  log-audit            --log <paper.log> [--blg <paper.blg>] [--max-overfull-pt 3.0] [--max-pages <n>]
                       [--pdf <compiled.pdf>] [--min-table-font-pt 6.2] [--caption-align <auto|left|center>] [--strict-geometry]
  manuscript-lint      --tex <file|dir[,..]> [--metrics <frozen-metrics.json>] [--quarantine <quarantine-blacklist.json>]
                       [--exemplars-dir <dir>] [--glossary <terminology-glossary.json>] [--task-card <section-task-cards.json>]
                       [--venue-profile <venue-profile.json>] [--author-info <path>] [--diff-only-against <baseline-dir>]
                       [--double-blind] [--author-terms "Alice Smith,MIT"] [--strict-submission] [--allow-prose-bold]
                       [--allow-caption-parens] [--consistency-lock <path>] [--baseline-profile <path>]
                       [--contract <path>] [--companion-tex <csv>] [--strict-concise]
                       [--chapter-budgets <auto|journal|conference|path|json>] [--check-chapter-budgets]
                       [--author-decisions <path>] [--writing-standards <dir>]
  stage-deliverable    [--mode <paper|pdf-markdown|writing-standards|paper-revision>] [--revision-mode <normal|review>]
                       [--report-only] [--marked-pdf <path>] [--response-dir <dir>] [--response-pdf <path>] [--changelog <path>]
                       [--no-exemplars-md] [--template-dir <dir>] [--tex-dir <dir>] [--bib <path>] [--pdf <path>]
                       [--glossary <path>] [--delivery-note <path>] [--paper-output-root <dir>] [--title "<str>"] [--keep-bbl]
                       [--companion-pdfs <csv>] [--simulate-locked-pdf <csv>]
  pdf-probe            --input <pdfDirOrFiles> [--allow-external-input] [--mode <full-paper|pdf-markdown>]
                       [--out-plan <work/01-exemplars/pdf-plan.json>] [--cache-dir <work/01-exemplars/cache>]
                       [--max-extract-pages 25] [--max-verify-pages 10] [--preextract]
  pdf-render-pages     --pdf <path> --out-dir <scratchOrWorkspaceDir> [--allow-external-input] [--dpi 300]
                       [--pages <all|1-8|4,6,15>] [--max-batch-size 10] [--md <parsed.md>] [--boundary-context-lines 5]
                       [--no-render] [--force]
  pdf-md-lint          --md <parsed.md> [--layout <paper.layout.json>] [--pdf <path> | --expected-pages <P>]
                       [--allow-external-input] [--expected-lang <auto|en|zh>] [--baseline <lint.json>]
                       [--allowed-dirty-pages "4,6,15"] [--split-chapters-out <dir>]
                       [--check-audit-coverage <shardsDir>] [--plan <pdf-plan.json>] [--exemplar-id <paper-01>]
                       [--summary-report-out <audit/paper-01-check.md>] [--out <lint.json>]
  style-lint           [--style-dir <work/02-style/output>] [--process-dir <work/02-style/process>]
                       [--exemplars-dir <work/01-exemplars/parsed>] [--user-dirs "src,results,inputs/notes"]
                       [--mode <full|standalone>]
  revision-init        [--source-paper-dir <path>] [--allow-external-input]
                       [--contract <path> | --seal-contract-from <draft> | --amend-contract <amendment-or-ticket.json>]
                       [--require-plan-approval] [--author-decisions <path>] [--decision-id <id>]
                       [--writing-standards <dir>] [--companion-tex <csv>] [--consistency-lock <path>]
                       [--glossary <path>] [--mode <normal|review>] [--response-template <path>] [--working-copy <rel>] [--out <rel>]
  revision-scope-audit --source-paper-dir <path> [--allow-external-input] --baseline-dir <dir> --working-copy <dir>
                       --contract <path> [--consistency-lock <path>] [--traces-dir <dir>] [--out <rel>]
  marked-manuscript    --action <prepare|verify> --clean-dir <dir> --marked-dir <dir> [--baseline-dir <dir>]
                       [--clean-log <file>] [--marked-log <file>] [--aux-out <rel>] [--out <rel>]
  response-letter-lint --response <dir-or-file> [--revised-tex-dir <dir>] [--revised-log <file>] [--contract <file>]
                       [--sync-aux <path>] [--aux-out <rel>]
                       [--allow-placeholders] [--allow-future-commitments] [--strict-submission] [--out <rel>]
Exit codes: 0 ok | 1 blocking violations | 2 usage / path error`;

function flagStr(v) {
  return typeof v === 'string' ? v : undefined;
}

function flagBool(flags, key, defaultVal = false) {
  const neg = flags[`no-${key}`];
  if (neg === true || neg === 'true' || neg === '1') return false;
  const val = flags[key];
  if (val === true || val === 'true' || val === '1') return true;
  if (val === false || val === 'false' || val === '0') return false;
  return defaultVal;
}

function flagNum(v, defaultVal) {
  if (v === undefined || v === null || v === '' || v === true || v === false) return defaultVal;
  const n = Number(v);
  return Number.isFinite(n) ? n : defaultVal;
}

export function runCli(argv) {
  const [cmd, ...rest] = argv;
  const flags = parseSafeFlags(rest);
  if (!cmd || cmd === '--help' || cmd === '-h' || cmd === 'help') return { exitCode: cmd ? 0 : 2, output: USAGE, raw: true };
  const cwd = flagStr(flags.cwd);
  if (flags.cwd !== undefined && !cwd) return { exitCode: 2, output: { ok: false, error: '--cwd requires a value' } };
  if (cwd && !fs.existsSync(path.resolve(cwd)) && cmd !== 'init-workspace') return { exitCode: 2, output: { ok: false, error: `--cwd not found "${cwd}"` } };
  const cwdAbs = path.resolve(cwd || process.cwd());
  let result;
  switch (cmd) {
    case 'init-workspace':
      result = initWorkspace({
        cwd: cwdAbs || process.cwd(),
        force: flagBool(flags, 'force', false),
        title: flagStr(flags.title),
        templateDir: flagStr(flags['template-dir']),
        authorInfoPath: flagStr(flags['author-info']),
        paperOutputRoot: flagStr(flags['paper-output-root']),
      });
      break;
    case 'bib-canonicalize':
      result = bibCanonicalize({
        bibPath: flagStr(flags.bib),
        cardsDir: flagStr(flags['cards-dir']),
        outPath: flagStr(flags.out),
        inPlace: flagBool(flags, 'in-place', false),
        bareDoi: flagBool(flags, 'bare-doi', true),
        dedupeDoiUrl: flagBool(flags, 'dedupe-doi-url', true),
        preserveKeys: flagBool(flags, 'preserve-keys', false),
        preserveOrder: flagBool(flags, 'preserve-order', false),
        style: flagStr(flags.style) || 'google-scholar',
        dominanceThreshold: flagNum(flags['dominance-threshold'], 0.6),
        upgradePreprints: flagStr(flags['upgrade-preprints']) || 'auto',
        backup: flagBool(flags, 'backup', false),
        citationMapPath: flagStr(flags['citation-map']),
        cwd: cwdAbs,
      });
      break;
    case 'bib-audit':
      result = bibAudit({
        bibPath: flagStr(flags.bib),
        cardsDir: flagStr(flags['cards-dir']),
        texDir: flagStr(flags['tex-dir']) || flagStr(flags.tex),
        keyPolicy: flagStr(flags['key-policy']) || 'google-scholar',
        citationMapPath: flagStr(flags['citation-map']),
        strictArxiv: flagBool(flags, 'strict-arxiv', false),
        forbidUncited: flagBool(flags, 'forbid-uncited', false),
        requireRetractionCheck: flagBool(flags, 'require-retraction-check', false),
        cwd: cwdAbs,
      });
      break;
    case 'citation-map':
      result = citationMap({
        bibPath: flagStr(flags.bib),
        texPaths: flagStr(flags.tex) || flagStr(flags['tex-dir']) || flagStr(flags.manuscript),
        outDir: flagStr(flags['out-dir']),
        contextSentences: flagNum(flags['context-sentences'], 2),
        dominanceThreshold: flagNum(flags['dominance-threshold'], 0.6),
        batchSize: flagNum(flags['batch-size'], 15),
        cwd: cwdAbs,
      });
      break;
    case 'lit-lookup':
      return litLookup({
        doi: flagStr(flags.doi),
        arxivId: flagStr(flags.arxiv) || flagStr(flags['arxiv-id']),
        title: flagStr(flags.title),
        author: flagStr(flags.author),
        year: flagStr(flags.year),
        timeoutMs: flagNum(flags['timeout-ms'], 10000),
        mailto: flagStr(flags.mailto) || 'accept-paper-swarm@example.org',
      }).then((asyncRes) => ({
        exitCode: asyncRes.ok ? 0 : 1,
        output: asyncRes,
        pretty: flags.pretty === true,
      }));
    case 'template-probe':
      result = templateProbe({
        cwd: cwdAbs || process.cwd(),
        templateDir: flagStr(flags['template-dir']),
        outPath: flagStr(flags.out),
        venue: flagStr(flags.venue),
        fieldReference: flagStr(flags['field-reference']),
        authorInfoPath: flagStr(flags['author-info']),
      });
      break;
    case 'log-audit':
      result = logAudit({
        logPath: flagStr(flags.log),
        blgPath: flagStr(flags.blg),
        maxOverfullPt: flagStr(flags['max-overfull-pt']) ?? 3.0,
        maxPages: flagStr(flags['max-pages']),
        pdfPath: flagStr(flags.pdf),
        minTableFontPt: flagNum(flags['min-table-font-pt'], 6.2),
        maxLeftAlignDxPt: flagNum(flags['max-left-align-dx-pt'], 1.0),
        maxSideBySideDyPt: flagNum(flags['max-side-by-side-dy-pt'], 0.5),
        captionAlignmentMode: flagStr(flags['caption-align']) || 'auto',
        strictGeometry: flagBool(flags, 'strict-geometry', false),
        cwd: cwdAbs,
      });
      break;
    case 'manuscript-lint':
      result = manuscriptLint({
        texPaths: flagStr(flags.tex) || flagStr(flags['tex-dir']),
        frozenMetricsPath: flagStr(flags.metrics),
        quarantinePath: flagStr(flags.quarantine),
        exemplarsDir: flagStr(flags['exemplars-dir']),
        glossaryPath: flagStr(flags.glossary),
        taskCardPath: flagStr(flags['task-card']),
        venueProfilePath: flagStr(flags['venue-profile']),
        authorInfoPath: flagStr(flags['author-info']),
        doubleBlind: flagBool(flags, 'double-blind', false),
        authorTerms: flagStr(flags['author-terms']) || '',
        strictSubmission: flagBool(flags, 'strict-submission', false),
        allowProseBold: flagBool(flags, 'allow-prose-bold', false),
        allowCaptionParens: flagBool(flags, 'allow-caption-parens', false),
        consistencyLockPath: flagStr(flags['consistency-lock']),
        baselineProfilePath: flagStr(flags['baseline-profile']),
        contractPath: flagStr(flags.contract),
        companionTexPaths: flagStr(flags['companion-tex'])
          ? flagStr(flags['companion-tex'])
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean)
          : [],
        strictConcise: flagBool(flags, 'strict-concise', false),
        chapterBudgets: flags['chapter-budgets'] === true ? 'auto' : flagStr(flags['chapter-budgets']),
        checkChapterBudgets: flagBool(flags, 'check-chapter-budgets', false),
        authorDecisionsPath: flagStr(flags['author-decisions']),
        writingStandardsDir: flagStr(flags['writing-standards']),
        diffOnlyAgainstDir: flagStr(flags['diff-only-against']),
        cwd: cwdAbs,
      });
      break;
    case 'stage-deliverable':
      result = stageDeliverable({
        cwd: cwdAbs,
        mode: flagStr(flags.mode) || 'paper',
        revisionMode: flagStr(flags['revision-mode']),
        reportOnly: flagBool(flags, 'report-only', false),
        markedPdfPath: flagStr(flags['marked-pdf']),
        responseDir: flagStr(flags['response-dir']),
        responsePdfPath: flagStr(flags['response-pdf']),
        changelogPath: flagStr(flags.changelog),
        includeExemplarsMd: flagBool(flags, 'exemplars-md', true),
        exemplarsDir: flagStr(flags['exemplars-dir']),
        auditDir: flagStr(flags['audit-dir']),
        styleDir: flagStr(flags['style-dir']),
        templateDir: flagStr(flags['template-dir']),
        texDir: flagStr(flags['tex-dir']),
        bibPath: flagStr(flags.bib),
        pdfPath: flagStr(flags.pdf),
        glossaryPath: flagStr(flags.glossary),
        deliveryNotePath: flagStr(flags['delivery-note']),
        paperOutputRoot: flagStr(flags['paper-output-root']),
        title: flagStr(flags.title),
        keepBbl: flagBool(flags, 'keep-bbl', false),
        companionPdfs: flagStr(flags['companion-pdfs']),
        simulateLockedPdfRelPaths: flagStr(flags['simulate-locked-pdf'])
          ? flagStr(flags['simulate-locked-pdf'])
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean)
          : flags['simulate-locked-pdf'] === true
            ? ['*']
            : undefined,
      });
      break;
    case 'pdf-probe':
      result = pdfProbe({
        cwd: cwdAbs,
        input: flagStr(flags.input) || flagStr(flags.pdf),
        allowExternalInput: flagBool(flags, 'allow-external-input', false),
        mode: flagStr(flags.mode) || 'full-paper',
        outPlanPath: flags['no-out-plan'] ? null : (flagStr(flags['out-plan']) ?? 'work/01-exemplars/pdf-plan.json'),
        cacheDir: flagStr(flags['cache-dir']) || 'work/01-exemplars/cache',
        maxExtractPages: flags['max-extract-pages'] !== undefined ? Number(flags['max-extract-pages']) : 25,
        maxVerifyPages: flags['max-verify-pages'] !== undefined ? Number(flags['max-verify-pages']) : 10,
        preextract: flagBool(flags, 'preextract', false),
        probeTools: flagBool(flags, 'probe-tools', true),
      });
      break;
    case 'pdf-render-pages':
      result = pdfRenderPages({
        cwd: cwdAbs,
        pdfPath: flagStr(flags.pdf),
        outDir: flagStr(flags['out-dir']),
        allowExternalInput: flagBool(flags, 'allow-external-input', false),
        dpi: flags.dpi !== undefined ? Number(flags.dpi) : 300,
        pages: flagStr(flags.pages) || 'all',
        maxBatchSize: flags['max-batch-size'] !== undefined ? Number(flags['max-batch-size']) : 10,
        mdPath: flagStr(flags.md),
        boundaryContextLines: flags['boundary-context-lines'] !== undefined ? Number(flags['boundary-context-lines']) : 5,
        noRender: flagBool(flags, 'no-render', false),
        force: flagBool(flags, 'force', false),
        probeTools: flagBool(flags, 'probe-tools', true),
      });
      break;
    case 'pdf-md-lint':
      result = pdfMdLint({
        cwd: cwdAbs,
        mdPath: flagStr(flags.md),
        layoutPath: flagStr(flags.layout),
        pdfPath: flagStr(flags.pdf),
        allowExternalInput: flagBool(flags, 'allow-external-input', false),
        expectedPages: flags['expected-pages'],
        expectedLang: flagStr(flags['expected-lang']) || 'auto',
        baselinePath: flagStr(flags.baseline),
        allowedDirtyPages: flagStr(flags['allowed-dirty-pages']),
        splitChaptersOut: flagStr(flags['split-chapters-out']),
        checkAuditCoverageDir: flagStr(flags['check-audit-coverage']),
        planPath: flagStr(flags.plan),
        exemplarId: flagStr(flags['exemplar-id']),
        summaryReportOut: flagStr(flags['summary-report-out']),
        outPath: flagStr(flags.out),
      });
      break;
    case 'style-lint':
      result = styleLint({
        cwd: cwdAbs,
        styleDir: flagStr(flags['style-dir']) || 'work/02-style/output',
        processDir: flagStr(flags['process-dir']) || 'work/02-style/process',
        exemplarsDir: flagStr(flags['exemplars-dir']) || 'work/01-exemplars/parsed',
        userDirs: flagStr(flags['user-dirs'])
          ? flagStr(flags['user-dirs'])
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean)
          : ['src', 'results', 'inputs/notes'],
        mode: flagStr(flags.mode) || 'full',
      });
      break;
    case 'revision-init':
      result = revisionInit({
        cwd: cwdAbs,
        sourcePaperDir: flagStr(flags['source-paper-dir']),
        allowExternalInput: flagBool(flags, 'allow-external-input', false),
        contractPath: flagStr(flags.contract),
        sealContractFrom: flagStr(flags['seal-contract-from']),
        requirePlanApproval: flagBool(flags, 'require-plan-approval', false),
        authorDecisionsPath: flagStr(flags['author-decisions']),
        amendContractPath: flagStr(flags['amend-contract']),
        decisionId: flagStr(flags['decision-id']),
        writingStandardsDir: flagStr(flags['writing-standards']),
        companionTex: flagStr(flags['companion-tex'])
          ? flagStr(flags['companion-tex'])
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean)
          : undefined,
        consistencyLockPath: flagStr(flags['consistency-lock']),
        glossaryPath: flagStr(flags.glossary),
        mode: flagStr(flags.mode) || flagStr(flags['revision-mode']),
        responseTemplatePath: flagStr(flags['response-template']),
        workingCopyDir: flagStr(flags['working-copy']) || 'work/09-revisions/working-copy',
        outPath: flagStr(flags.out),
      });
      break;
    case 'revision-scope-audit':
      result = revisionScopeAudit({
        cwd: cwdAbs,
        sourcePaperDir: flagStr(flags['source-paper-dir']),
        allowExternalInput: flagBool(flags, 'allow-external-input', false),
        baselineDir: flagStr(flags['baseline-dir']) || flagStr(flags.baseline),
        workingCopyDir: flagStr(flags['working-copy']) || flagStr(flags['revised-dir']),
        contractPath: flagStr(flags.contract),
        consistencyLockPath: flagStr(flags['consistency-lock']),
        tracesDir: flagStr(flags['traces-dir']),
        outPath: flagStr(flags.out),
      });
      break;
    case 'marked-manuscript':
      result = markedManuscript({
        cwd: cwdAbs,
        action: flagStr(flags.action),
        cleanDir: flagStr(flags['clean-dir']),
        markedDir: flagStr(flags['marked-dir']) || flagStr(flags['out-dir']),
        baselineDir: flagStr(flags['baseline-dir']) || flagStr(flags.baseline),
        cleanLogPath: flagStr(flags['clean-log']),
        markedLogPath: flagStr(flags['marked-log']),
        auxOutPath: flagStr(flags['aux-out']),
        outPath: flagStr(flags.out),
      });
      break;
    case 'response-letter-lint':
      result = responseLetterLint({
        cwd: cwdAbs,
        responsePath: flagStr(flags.response),
        revisedTexDir: flagStr(flags['revised-tex-dir']),
        revisedLogPath: flagStr(flags['revised-log']),
        contractPath: flagStr(flags.contract),
        syncAuxPath: flagStr(flags['sync-aux']),
        auxOutPath: flagStr(flags['aux-out']),
        allowPlaceholders: flagBool(flags, 'allow-placeholders', false),
        allowFutureCommitments: flagBool(flags, 'allow-future-commitments', false),
        strictSubmission: flagBool(flags, 'strict-submission', false),
        outPath: flagStr(flags.out),
      });
      break;
    default:
      return { exitCode: 2, output: { ok: false, error: `unknown subcommand "${cmd}"`, usage: USAGE } };
  }
  return { exitCode: result.ok ? 0 : 1, output: result, pretty: flags.pretty === true };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename);
if (isMain) {
  const argv = process.argv.slice(2);
  let caughtErr = null;
  Promise.resolve()
    .then(() => runCli(argv))
    .catch((err) => {
      caughtErr = err;
      const code = err instanceof PaperToolsError ? err.exitCode : 2;
      return { exitCode: code, output: { ok: false, error: err instanceof Error ? err.message : String(err) } };
    })
    .then((res) => {
      observePaperToolsRun({ argv, output: res.output, exitCode: res.exitCode, err: caughtErr });
      if (res.raw) process.stdout.write(`${res.output}\n`);
      else process.stdout.write(`${JSON.stringify(res.output, null, res.pretty ? 2 : 0)}\n`);
      process.exitCode = res.exitCode;
    });
}
