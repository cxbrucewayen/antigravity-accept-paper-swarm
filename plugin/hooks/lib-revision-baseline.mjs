/**
 * High-cohesion, zero-circular-dependency Wave 0 discovery, baseline style profile extraction,
 * consistency-lock.json validation, and dual-layer out-of-anchor reduction submodule (v1.6.0).
 *
 * Pure Node.js standard library only. Enforces CSO L1 (workspace boundary unless allowExternalInput),
 * CSO L2 (lstatSync symlink/junction verification), and CSO L3 (linear O(N) runtime).
 */
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { extractManuscriptSectionMetricsLinear } from './lib-prose-table-lint.mjs';

const FORBIDDEN_PROTO_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const WIN_RESERVED_SEG_RE = /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\..*)?$/i;
export const DANGEROUS_TEX_PRIMITIVE_RE =
  /\^\^|\\(?:write[ \t]*18(?![0-9])|input|include|openout|closeout|newwrite|openin|closein|read|newread|immediate|catcode|scantokens|directlua|luaexec|luadirect|latelua|luacode|special|char|chardef|uccode|lccode|lowercase|uppercase|everyeof|csname|endcsname|def|edef|gdef|xdef|expandafter|let|makeatletter|makeatother|loop|repeat)(?![A-Za-z@])/;

const ALLOWED_RULE_KINDS = new Set([
  'term',
  'symbol',
  'upright_entity',
  'hyphen',
  'acronym',
  'dedup_callback',
]);

const NEUTRAL_CALLBACK_WORDS = new Set([
  'a', 'an', 'the', 'as', 'in', 'of', 'to', 'for', 'with', 'under', 'from', 'by', 'at', 'on', 'and', 'or',
  'see', 'refer', 'referring', 'detailed', 'described', 'defined', 'specified', 'reported', 'outlined',
  'introduced', 'given', 'presented', 'adopted', 'following', 'using', 'same', 'identical', 'shared',
  'standard', 'experimental', 'experiment', 'experiments', 'setup', 'settings', 'setting', 'protocol',
  'protocols', 'configuration', 'configurations', 'environment', 'hardware', 'platform', 'server',
  'implementation', 'timing', 'measurement', 'details', 'detail', 'section', 'sec', 'subsection', 'appendix',
  'we', 'use', 'follow', 'adopt', 'retain', 'keep', 'maintain', 'employ', 'all', 'are', 'were', 'is', 'was',
]);

function makeBoundaryError(message) {
  const err = new Error(message);
  err.exitCode = 2;
  return err;
}

function isPlainObject(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  for (const k of Object.keys(v)) {
    if (FORBIDDEN_PROTO_KEYS.has(k)) return false;
  }
  if (Object.prototype.hasOwnProperty.call(v, '__proto__')) return false;
  return true;
}

function escapeRe(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function hasWindowsReservedSegment(rawPath) {
  const stripped = String(rawPath || '').replace(/^\\\\\?\\/, '').replace(/^[a-zA-Z]:/, '');
  for (const seg of stripped.split(/[\\/]+/)) {
    if (seg && WIN_RESERVED_SEG_RE.test(seg)) return seg;
  }
  return null;
}

function hasWindowsAds(rawPath) {
  const s = String(rawPath || '').replace(/^\\\\\?\\/, '');
  const withoutDrive = /^[A-Za-z]:/.test(s) ? s.slice(2) : s;
  return withoutDrive.includes(':');
}

function resolveDeepestReal(targetPath) {
  const resolved = path.resolve(targetPath);
  const tail = [];
  let cur = resolved;
  while (true) {
    if (fs.existsSync(cur)) {
      try {
        const realBase = fs.realpathSync.native ? fs.realpathSync.native(cur) : fs.realpathSync(cur);
        return tail.length > 0 ? path.join(realBase, ...tail.reverse()) : realBase;
      } catch {
        return tail.length > 0 ? path.join(cur, ...tail.reverse()) : cur;
      }
    }
    const parent = path.dirname(cur);
    if (parent === cur) return resolved;
    tail.push(path.basename(cur));
    cur = parent;
  }
}

function isInsideReal(rootAbs, targetAbs) {
  const realRoot = resolveDeepestReal(rootAbs);
  const realTarget = resolveDeepestReal(targetAbs);
  const rel = path.relative(realRoot, realTarget);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

function relPosix(fromAbs, toAbs) {
  const r = path.relative(fromAbs, toAbs);
  return (r && !r.startsWith('..') && !path.isAbsolute(r) ? r : toAbs).replace(/\\/g, '/');
}

export function normalizeSafeRelPath(rawRel) {
  if (typeof rawRel !== 'string') return null;
  const s = rawRel.trim().replace(/\\/g, '/').replace(/^\.\//, '');
  if (!s || s.includes('\0') || s.startsWith('/') || /^[A-Za-z]:/.test(s) || s.includes(':')) return null;
  const segs = s.split('/');
  for (const seg of segs) {
    if (!seg || seg === '.' || seg === '..' || WIN_RESERVED_SEG_RE.test(seg) || FORBIDDEN_PROTO_KEYS.has(seg)) {
      return null;
    }
  }
  return segs.join('/');
}

function stripTexCommentsLinear(text) {
  const lines = String(text || '').replace(/\r\n?/g, '\n').split('\n');
  for (let li = 0; li < lines.length; li++) {
    const line = lines[li];
    for (let i = 0; i < line.length; i++) {
      if (line.charCodeAt(i) === 37) {
        let bs = 0;
        for (let j = i - 1; j >= 0 && line.charCodeAt(j) === 92; j--) bs++;
        if ((bs & 1) === 0) {
          lines[li] = line.slice(0, i);
          break;
        }
      }
    }
  }
  return lines.join('\n');
}

function inspectWritingStandardsMarkers(dirReal) {
  const found = [];
  for (const marker of ['writing-standard.md', 'terminology-glossary.json', 'domain-terminology.md']) {
    const p = path.join(dirReal, marker);
    try {
      const lst = fs.lstatSync(p);
      if (lst.isFile() && lst.size > 0) found.push(marker);
    } catch {
      /* not present */
    }
  }
  const secDir = path.join(dirReal, 'sections');
  try {
    const secLst = fs.lstatSync(secDir);
    if (secLst.isDirectory() && !secLst.isSymbolicLink()) {
      for (const name of fs.readdirSync(secDir).sort()) {
        if (/^std-.*\.md$/i.test(name)) {
          const fp = path.join(secDir, name);
          const flst = fs.lstatSync(fp);
          if (flst.isFile() && flst.size > 0) found.push(`sections/${name}`);
        }
      }
    }
  } catch {
    /* ignore */
  }
  return found;
}

function verifySafeCandidateDir(candAbs, rootAbs, allowExternalInput, { throwOnMissingOrEscape = false, label = '--writing-standards' } = {}) {
  if (!allowExternalInput && !isInsideReal(rootAbs, candAbs)) {
    if (throwOnMissingOrEscape) {
      throw makeBoundaryError(`${label}: path "${candAbs}" resolves outside --cwd "${rootAbs}"`);
    }
    return null;
  }
  let lst;
  try {
    lst = fs.lstatSync(candAbs);
  } catch {
    if (throwOnMissingOrEscape) {
      throw makeBoundaryError(`${label}: directory not found "${candAbs}"`);
    }
    return null;
  }
  let realDir = candAbs;
  if (lst.isSymbolicLink()) {
    try {
      realDir = fs.realpathSync.native ? fs.realpathSync.native(candAbs) : fs.realpathSync(candAbs);
    } catch {
      if (throwOnMissingOrEscape) {
        throw makeBoundaryError(`${label}: dangling symbolic link rejected ("${candAbs}")`);
      }
      return null;
    }
    if (!allowExternalInput && !isInsideReal(rootAbs, realDir)) {
      if (throwOnMissingOrEscape) {
        throw makeBoundaryError(`${label}: symbolic link escapes --cwd ("${candAbs}")`);
      }
      return null;
    }
  }
  let st;
  try {
    st = fs.statSync(realDir);
  } catch {
    return null;
  }
  if (!st.isDirectory()) {
    if (throwOnMissingOrEscape) {
      throw makeBoundaryError(`${label}: expected a directory ("${candAbs}")`);
    }
    return null;
  }
  return realDir;
}

/**
 * 1. `discoverWritingStandardsPackage({ cwd, sourcePaperDir, explicitDir, allowExternalInput })`
 * Safely probes for a `writing-standards/` package respecting CSO L1 (parent probe strictly gated
 * by `isInsideReal(cwd)` or `allowExternalInput: true`) and CSO L2 (`lstatSync` symlink checks).
 */
export function discoverWritingStandardsPackage({
  cwd = process.cwd(),
  sourcePaperDir = null,
  explicitDir = null,
  allowExternalInput = false,
} = {}) {
  const rootAbs = path.resolve(cwd || process.cwd());

  if (explicitDir !== undefined && explicitDir !== null && String(explicitDir).trim() !== '') {
    const raw = String(explicitDir).trim();
    if (raw.includes('\0')) throw makeBoundaryError('--writing-standards: NUL byte in path');
    const reserved = hasWindowsReservedSegment(raw);
    if (reserved) throw makeBoundaryError(`--writing-standards: Windows reserved device name "${reserved}" is rejected`);
    if (hasWindowsAds(raw)) throw makeBoundaryError(`--writing-standards: NTFS ADS path is rejected ("${raw}")`);
    const candAbs = path.resolve(rootAbs, raw);
    const realDir = verifySafeCandidateDir(candAbs, rootAbs, allowExternalInput, {
      throwOnMissingOrEscape: true,
      label: '--writing-standards',
    });
    const markers = inspectWritingStandardsMarkers(realDir);
    if (markers.length === 0) {
      throw makeBoundaryError(
        `--writing-standards: "${raw}" does not contain writing-standard.md, terminology-glossary.json, or sections/std-*.md`
      );
    }
    return {
      detected: true,
      sourceDirAbs: realDir,
      sourceDirRelOrAbs: isInsideReal(rootAbs, candAbs) ? relPosix(rootAbs, candAbs) : realDir,
      autoDiscovered: false,
      filesDetected: markers,
    };
  }

  const candidates = [path.join(rootAbs, 'inputs', 'writing-standards')];
  if (sourcePaperDir && typeof sourcePaperDir === 'string' && sourcePaperDir.trim()) {
    const srcAbs = path.resolve(rootAbs, sourcePaperDir.trim());
    if (allowExternalInput || isInsideReal(rootAbs, srcAbs)) {
      candidates.push(path.join(srcAbs, 'writing-standards'));
      const parentSrcAbs = path.dirname(srcAbs);
      const parentWsCand = path.join(parentSrcAbs, 'writing-standards');
      // CSO L1 strict guard: only probe parent(sourcePaperDir)/writing-standards if inside cwd OR allowExternalInput === true
      if (allowExternalInput || isInsideReal(rootAbs, parentWsCand)) {
        candidates.push(parentWsCand);
      }
    }
  }

  const seen = new Set();
  for (const candAbs of candidates) {
    const key = process.platform === 'win32' ? candAbs.toLowerCase() : candAbs;
    if (seen.has(key)) continue;
    seen.add(key);
    const realDir = verifySafeCandidateDir(candAbs, rootAbs, allowExternalInput, { throwOnMissingOrEscape: false });
    if (!realDir) continue;
    const markers = inspectWritingStandardsMarkers(realDir);
    if (markers.length > 0) {
      return {
        detected: true,
        sourceDirAbs: realDir,
        sourceDirRelOrAbs: isInsideReal(rootAbs, candAbs) ? relPosix(rootAbs, candAbs) : realDir,
        autoDiscovered: true,
        filesDetected: markers,
      };
    }
  }

  return {
    detected: false,
    sourceDirAbs: null,
    sourceDirRelOrAbs: null,
    autoDiscovered: false,
    filesDetected: [],
  };
}

function walkSnapshotTexFiles(snapshotDirAbs, maxDepth = 6) {
  const results = [];
  const skipDirs = new Set(['.git', 'node_modules', '.flowcopilot-revision', 'response-letter', 'response-to-reviewers']);
  const rec = (curAbs, curRel, depth) => {
    if (depth > maxDepth) return;
    let entries;
    try {
      entries = fs.readdirSync(curAbs, { withFileTypes: true });
    } catch {
      return;
    }
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      if (skipDirs.has(entry.name) || /\.tmp\.\d+\./.test(entry.name)) continue;
      const childAbs = path.join(curAbs, entry.name);
      const childRel = curRel ? `${curRel}/${entry.name}` : entry.name;
      let lst;
      try {
        lst = fs.lstatSync(childAbs);
      } catch {
        continue;
      }
      if (lst.isSymbolicLink()) continue;
      if (lst.isDirectory()) rec(childAbs, childRel, depth + 1);
      else if (lst.isFile() && /\.tex$/i.test(entry.name)) {
        results.push({ abs: childAbs, rel: childRel, name: entry.name });
      }
    }
  };
  rec(snapshotDirAbs, '', 0);
  return results;
}

function detectMainTexRelInSnapshot(snapshotDirAbs, texEntries) {
  if (texEntries.length === 0) return 'main.tex';
  const rootEntries = texEntries.filter((e) => !e.rel.includes('/'));
  const preferred = ['main.tex', 'paper.tex', 'manuscript.tex'];
  for (const pref of preferred) {
    const hit = rootEntries.find(
      (e) => e.name.toLowerCase() === pref && /\\documentclass(?![A-Za-z@])/.test(stripTexCommentsLinear(fs.readFileSync(e.abs, 'utf8')))
    );
    if (hit) return hit.rel;
  }
  const nonSuppRootDoc = rootEntries.find(
    (e) =>
      !/\b(?:supp|supplement|supplementary|appendix|si)\b/i.test(e.name) &&
      /\\documentclass(?![A-Za-z@])/.test(stripTexCommentsLinear(fs.readFileSync(e.abs, 'utf8')))
  );
  if (nonSuppRootDoc) return nonSuppRootDoc.rel;
  const anyRootDoc = rootEntries.find((e) => /\\documentclass(?![A-Za-z@])/.test(stripTexCommentsLinear(fs.readFileSync(e.abs, 'utf8'))));
  if (anyRootDoc) return anyRootDoc.rel;
  return (rootEntries[0] || texEntries[0]).rel;
}

/**
 * 2. `discoverCompanionTexTargets({ snapshotDir, mainTexRel, explicitCompanions })`
 * Auto-discovers or validates standalone Supplementary Material / Appendix `.tex` entrypoints.
 */
export function discoverCompanionTexTargets({
  snapshotDir = null,
  mainTexRel = null,
  explicitCompanions = null,
} = {}) {
  const snapAbs = snapshotDir ? path.resolve(snapshotDir) : null;
  const texEntries = snapAbs && fs.existsSync(snapAbs) ? walkSnapshotTexFiles(snapAbs) : [];
  const effectiveMainRel = normalizeSafeRelPath(mainTexRel) || detectMainTexRelInSnapshot(snapAbs, texEntries);
  const mainLow = (effectiveMainRel || '').toLowerCase();

  const rawExplicit = Array.isArray(explicitCompanions)
    ? explicitCompanions
    : typeof explicitCompanions === 'string' && explicitCompanions.trim()
      ? explicitCompanions.split(',')
      : null;

  if (rawExplicit && rawExplicit.length > 0) {
    const validated = [];
    const seen = new Set();
    for (const item of rawExplicit) {
      const s = String(item || '').trim();
      if (!s) continue;
      const norm = normalizeSafeRelPath(s);
      if (!norm || !/\.tex$/i.test(norm)) {
        throw makeBoundaryError(`--companion-tex: invalid or unsafe relative .tex path "${s}"`);
      }
      if (norm.toLowerCase() === mainLow) continue;
      if (snapAbs && fs.existsSync(snapAbs)) {
        const targetAbs = path.join(snapAbs, ...norm.split('/'));
        if (!fs.existsSync(targetAbs) || !fs.statSync(targetAbs).isFile()) {
          throw makeBoundaryError(`--companion-tex: companion file "${norm}" not found in source manuscript`);
        }
      }
      const k = norm.toLowerCase();
      if (!seen.has(k)) {
        seen.add(k);
        validated.push(norm);
      }
    }
    return validated;
  }

  if (texEntries.length === 0) return [];
  const companions = [];
  const companionKeywordRe = /(?:^|[^A-Za-z])(?:supp|supplement|supplementary|appendix|appendices|si|supporting[-_ ]?info(?:rmation)?)(?:[^A-Za-z]|$)/i;

  for (const entry of texEntries) {
    if (entry.rel.toLowerCase() === mainLow) continue;
    if (/(?:[-_]marked|marked[-_]|manuscript-aux-labels|^reviewer-)/i.test(entry.name)) continue;
    let stripped;
    try {
      stripped = stripTexCommentsLinear(fs.readFileSync(entry.abs, 'utf8'));
    } catch {
      continue;
    }
    if (!/\\documentclass(?![A-Za-z@])/.test(stripped)) continue;
    const stemPath = entry.rel.replace(/\.tex$/i, '');
    const titleM = /\\title[ \t]*(?:\[[^\]]*\])?[ \t]*\{([^}]{1,300})\}/.exec(stripped);
    const titleText = titleM ? titleM[1] : '';
    if (companionKeywordRe.test(stemPath) || companionKeywordRe.test(titleText)) {
      companions.push(entry.rel);
    }
  }

  return companions.sort((a, b) => a.localeCompare(b));
}

function buildBraceCloseMap(text) {
  const n = text.length;
  const braceEnd = new Int32Array(n).fill(-1);
  const bracketEnd = new Int32Array(n).fill(-1);
  const bStack = [];
  const kStack = [];
  for (let i = 0; i < n; i++) {
    const c = text.charCodeAt(i);
    if (c === 92) {
      i++;
      continue;
    }
    if (c === 123) bStack.push(i);
    else if (c === 125) {
      if (bStack.length > 0) braceEnd[bStack.pop()] = i + 1;
    } else if (c === 91) kStack.push(i);
    else if (c === 93) {
      if (kStack.length > 0) bracketEnd[kStack.pop()] = i + 1;
    }
  }
  return { braceEnd, bracketEnd };
}

function collectMainManuscriptReadingOrder(snapshotAbs, mainTexRel, companionSet) {
  const ordered = [];
  const visited = new Set();

  const visit = (relPath, depth) => {
    if (depth > 8) return;
    const norm = normalizeSafeRelPath(relPath);
    if (!norm) return;
    const key = norm.toLowerCase();
    if (visited.has(key) || companionSet.has(key)) return;
    const abs = path.join(snapshotAbs, ...norm.split('/'));
    if (!fs.existsSync(abs)) return;
    let lst;
    try {
      lst = fs.lstatSync(abs);
    } catch {
      return;
    }
    if (lst.isSymbolicLink() || !lst.isFile()) return;
    visited.add(key);
    const raw = fs.readFileSync(abs, 'utf8').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
    const stripped = stripTexCommentsLinear(raw);
    ordered.push({ rel: norm, abs, raw, stripped });

    const baseDirRel = path.posix.dirname(norm);
    const map = buildBraceCloseMap(stripped);
    for (const m of stripped.matchAll(/\\(?:input|include|subfile)(?![A-Za-z@])/g)) {
      let ws = m.index + m[0].length;
      while (ws < stripped.length && (stripped[ws] === ' ' || stripped[ws] === '\t')) ws++;
      if (stripped[ws] !== '{' || map.braceEnd[ws] <= ws) continue;
      const targetRaw = stripped.slice(ws + 1, map.braceEnd[ws] - 1).trim();
      if (!targetRaw) continue;
      const withExt = /\.[A-Za-z0-9]+$/.test(targetRaw) ? targetRaw : `${targetRaw}.tex`;
      const joined = baseDirRel && baseDirRel !== '.' ? path.posix.normalize(`${baseDirRel}/${withExt}`) : path.posix.normalize(withExt);
      const candRoot = path.posix.normalize(withExt);
      if (fs.existsSync(path.join(snapshotAbs, ...candRoot.split('/')))) visit(candRoot, depth + 1);
      else visit(joined, depth + 1);
    }
  };

  visit(mainTexRel, 0);
  // Include any remaining non-companion .tex files under snapshotDir not reached via \input
  for (const e of walkSnapshotTexFiles(snapshotAbs)) {
    const k = e.rel.toLowerCase();
    if (!visited.has(k) && !companionSet.has(k)) {
      const raw = fs.readFileSync(e.abs, 'utf8').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
      ordered.push({ rel: e.rel, abs: e.abs, raw, stripped: stripTexCommentsLinear(raw) });
      visited.add(k);
    }
  }
  return ordered;
}

/**
 * 3. `extractBaselineStyleProfile({ snapshotDir, mainTexRel, companionTargets, writingStandards })`
 * Extracts the frozen v1.6.0 `baseline-profile.json` schema from `baseline/snapshot/`.
 */
export function extractBaselineStyleProfile({
  snapshotDir,
  mainTexRel = null,
  companionTargets = null,
  writingStandards = null,
} = {}) {
  if (!snapshotDir || !fs.existsSync(snapshotDir)) {
    throw makeBoundaryError('extractBaselineStyleProfile: snapshotDir does not exist');
  }
  const snapAbs = path.resolve(snapshotDir);
  const allTex = walkSnapshotTexFiles(snapAbs);
  const effectiveMainTex = normalizeSafeRelPath(mainTexRel) || detectMainTexRelInSnapshot(snapAbs, allTex);
  const effectiveCompanions = Array.isArray(companionTargets)
    ? companionTargets
    : discoverCompanionTexTargets({ snapshotDir: snapAbs, mainTexRel: effectiveMainTex });
  const companionSet = new Set(effectiveCompanions.map((c) => c.toLowerCase()));

  const orderedFiles = collectMainManuscriptReadingOrder(snapAbs, effectiveMainTex, companionSet);

  let documentClass = 'article';
  let captionAlignmentMode = 'auto';
  for (const f of orderedFiles) {
    const clsM = /\\documentclass[ \t]*(?:\[([^\]]*)\])?[ \t]*\{([^}]*)\}/.exec(f.stripped);
    if (clsM) {
      documentClass = (clsM[2] || '').trim() || 'article';
      break;
    }
  }
  if (/^(?:cas-sc|cas-dc|elsarticle|acmart|svjour3|sn-jnl)$/i.test(documentClass)) {
    captionAlignmentMode = 'left';
  } else if (/^(?:IEEEtran|llncs)$/i.test(documentClass)) {
    captionAlignmentMode = 'center';
  } else {
    const joinedPreambles = orderedFiles.map((f) => f.stripped).join('\n');
    if (/singlelinecheck[ \t]*=[ \t]*false|justification[ \t]*=[ \t]*raggedright/i.test(joinedPreambles)) {
      captionAlignmentMode = 'left';
    } else if (/\\usepackage[ \t]*(?:\[[^\]]*\])?[ \t]*\{(?:neurips|iclr|icml|cvpr|iccv|aaai|acl|emnlp)[^}]*\}/i.test(joinedPreambles)) {
      captionAlignmentMode = 'center';
    }
  }

  const extractedMetrics = extractManuscriptSectionMetricsLinear(
    orderedFiles.map((f) => ({ file: f.rel, raw: f.raw })),
    { companionFiles: effectiveCompanions }
  );
  const sections = Object.create(null);
  for (const [secKey, secVal] of Object.entries(extractedMetrics.sections)) {
    sections[secKey] = {
      found: Boolean(secVal?.found),
      words: Number(secVal?.words) || 0,
      file: secVal?.file ?? null,
    };
  }
  const figureWidths = extractedMetrics.figureWidths.map(
    ({ file, graphic, rawWidthSpec, normalizedTextwidthRatio }) => ({
      file,
      graphic,
      rawWidthSpec,
      normalizedTextwidthRatio,
    })
  );

  let hasInlineFloatsTrue = false;
  let hasInlineFloatsMacro = false;
  let hasEndfloatPackage = false;
  let hardHFloatCount = 0;
  const toggleMatches = [];

  for (const f of orderedFiles) {
    const { stripped, rel } = f;

    // Draft float toggles
    if (/\\newif[ \t]*\\ifinlinefloats\b|\\inlinefloats(?:true|false)\b/.test(stripped)) {
      hasInlineFloatsMacro = true;
    }
    let lastTrue = -1;
    let lastFalse = -1;
    for (const tm of stripped.matchAll(/\\inlinefloats(true|false)(?![A-Za-z@])/g)) {
      if (tm[1] === 'true') lastTrue = tm.index;
      else lastFalse = tm.index;
    }
    if (lastTrue >= 0 && lastFalse < lastTrue) {
      hasInlineFloatsTrue = true;
      toggleMatches.push({ file: rel, kind: 'inlinefloatstrue' });
    }
    for (const pm of stripped.matchAll(/\\usepackage[ \t]*(?:\[([^\]]*)\])?[ \t]*\{([^}]*)\}/g)) {
      const opts = pm[1] || '';
      const pkgs = pm[2].split(',').map((s) => s.trim());
      if (pkgs.includes('endfloat') && !/\bdisable\b/i.test(opts)) {
        hasEndfloatPackage = true;
        toggleMatches.push({ file: rel, kind: 'endfloat' });
      }
    }
    const hardHs = [...stripped.matchAll(/\\begin\{(?:figure|table|algorithm)\*?\}[ \t]*\[[ \t]*(?:pos[ \t]*=[ \t]*)?H[ \t]*\]/g)];
    if (hardHs.length > 0) {
      hardHFloatCount += hardHs.length;
      toggleMatches.push({ file: rel, kind: 'hard_H_float', count: hardHs.length });
    }
  }

  const wsSummary = isPlainObject(writingStandards)
    ? {
        detected: Boolean(writingStandards.detected),
        sourceDirRelOrAbs: writingStandards.sourceDirRelOrAbs ?? null,
        autoDiscovered: Boolean(writingStandards.autoDiscovered),
      }
    : {
        detected: false,
        sourceDirRelOrAbs: null,
        autoDiscovered: false,
      };

  return {
    profileVersion: '1.0',
    mainTex: effectiveMainTex,
    companionTargets: effectiveCompanions,
    documentClass,
    captionAlignmentMode,
    writingStandards: wsSummary,
    sections,
    chapters: extractedMetrics.chapters,
    figureWidths,
    draftFloatToggles: {
      hasInlineFloatsTrue,
      hasInlineFloatsMacro,
      hasEndfloatPackage,
      hardHFloatCount,
      matches: toggleMatches,
    },
  };
}

function checkNoDangerousTex(str, fieldPath, errors) {
  if (typeof str === 'string' && DANGEROUS_TEX_PRIMITIVE_RE.test(str)) {
    errors.push(`[CONSISTENCY_LOCK_DANGEROUS_TEX] Forbidden TeX primitive in ${fieldPath}`);
    return false;
  }
  return true;
}

/**
 * 4. `validateConsistencyLockSchema(rawObj)`
 * Validates the 6-mapping `consistency-lock.json` schema (`lockVersion: "1.0"`) and prevents
 * arbitrary paragraph/sentence smuggling or dangerous TeX primitive injection.
 */
export function validateConsistencyLockSchema(rawObj) {
  const errors = [];
  const warnings = [];
  if (!isPlainObject(rawObj)) {
    return {
      valid: false,
      ok: false,
      errors: ['[CONSISTENCY_LOCK_INVALID_JSON] consistency-lock.json root must be a plain object'],
      warnings,
      normalized: null,
    };
  }

  if (rawObj.lockVersion !== '1.0') {
    errors.push(`[CONSISTENCY_LOCK_VERSION_MISMATCH] Expected lockVersion === "1.0", got "${rawObj.lockVersion ?? ''}"`);
  }

  const allowedTopKeys = new Set([
    'lockVersion',
    'canonicalTerms',
    'symbolSubscriptMap',
    'uprightEntityWhitelist',
    'hyphenationRules',
    'acronymFirstExpansionMap',
    'sharedSetupCanonicalSection',
    'description',
    'generatedAt',
  ]);
  for (const k of Object.keys(rawObj)) {
    if (!allowedTopKeys.has(k)) {
      warnings.push(`Unknown top-level field "${k}" in consistency-lock.json`);
    }
  }

  // 1. canonicalTerms
  const canonicalTerms = [];
  if (rawObj.canonicalTerms !== undefined) {
    if (!Array.isArray(rawObj.canonicalTerms)) {
      errors.push('[CONSISTENCY_LOCK_SCHEMA] canonicalTerms must be an array');
    } else {
      rawObj.canonicalTerms.forEach((item, idx) => {
        if (!isPlainObject(item) || typeof item.canonical !== 'string' || !item.canonical.trim()) {
          errors.push(`[CONSISTENCY_LOCK_SCHEMA] canonicalTerms[${idx}].canonical must be a non-empty string`);
          return;
        }
        const canonical = item.canonical.trim();
        checkNoDangerousTex(canonical, `canonicalTerms[${idx}].canonical`, errors);
        if (canonical.length > 120 || canonical.includes('\n') || canonical.split(/\s+/).length > 10) {
          errors.push(`[CONSISTENCY_LOCK_SMUGGLING_GUARD] canonicalTerms[${idx}].canonical exceeds term length cap (max 10 words / 120 chars)`);
        }
        if (!Array.isArray(item.variants) || item.variants.length === 0) {
          errors.push(`[CONSISTENCY_LOCK_SCHEMA] canonicalTerms[${idx}].variants must be a non-empty array`);
          return;
        }
        const cleanVars = [];
        for (let vi = 0; vi < item.variants.length; vi++) {
          const v = item.variants[vi];
          if (typeof v !== 'string' || !v.trim()) {
            errors.push(`[CONSISTENCY_LOCK_SCHEMA] canonicalTerms[${idx}].variants[${vi}] must be a non-empty string`);
            continue;
          }
          const vt = v.trim();
          checkNoDangerousTex(vt, `canonicalTerms[${idx}].variants[${vi}]`, errors);
          if (vt.length > 120 || vt.includes('\n') || vt.split(/\s+/).length > 10) {
            errors.push(`[CONSISTENCY_LOCK_SMUGGLING_GUARD] canonicalTerms[${idx}].variants[${vi}] exceeds term length cap`);
            continue;
          }
          if (vt !== canonical) cleanVars.push(vt);
        }
        canonicalTerms.push({ canonical, variants: cleanVars });
      });
    }
  }

  // 2. symbolSubscriptMap
  const symbolSubscriptMap = [];
  if (rawObj.symbolSubscriptMap !== undefined) {
    if (!Array.isArray(rawObj.symbolSubscriptMap)) {
      errors.push('[CONSISTENCY_LOCK_SCHEMA] symbolSubscriptMap must be an array');
    } else {
      rawObj.symbolSubscriptMap.forEach((item, idx) => {
        if (!isPlainObject(item) || typeof item.canonicalMath !== 'string' || !item.canonicalMath.trim()) {
          errors.push(`[CONSISTENCY_LOCK_SCHEMA] symbolSubscriptMap[${idx}].canonicalMath must be a non-empty string`);
          return;
        }
        const canonicalMath = item.canonicalMath.trim();
        checkNoDangerousTex(canonicalMath, `symbolSubscriptMap[${idx}].canonicalMath`, errors);
        if (canonicalMath.length > 120 || canonicalMath.includes('\n')) {
          errors.push(`[CONSISTENCY_LOCK_SMUGGLING_GUARD] symbolSubscriptMap[${idx}].canonicalMath exceeds 120 chars`);
        }
        if (!Array.isArray(item.legacyVariants) || item.legacyVariants.length === 0) {
          errors.push(`[CONSISTENCY_LOCK_SCHEMA] symbolSubscriptMap[${idx}].legacyVariants must be a non-empty array`);
          return;
        }
        const legacyVariants = [];
        item.legacyVariants.forEach((lv, vi) => {
          if (typeof lv !== 'string' || !lv.trim() || lv.length > 120 || lv.includes('\n')) {
            errors.push(`[CONSISTENCY_LOCK_SCHEMA] symbolSubscriptMap[${idx}].legacyVariants[${vi}] must be a valid short symbol string`);
            return;
          }
          checkNoDangerousTex(lv, `symbolSubscriptMap[${idx}].legacyVariants[${vi}]`, errors);
          if (lv.trim() !== canonicalMath) legacyVariants.push(lv.trim());
        });
        symbolSubscriptMap.push({
          concept: typeof item.concept === 'string' ? item.concept.trim() : '',
          canonicalMath,
          legacyVariants,
        });
      });
    }
  }

  // 3. uprightEntityWhitelist
  const uprightEntityWhitelist = [];
  if (rawObj.uprightEntityWhitelist !== undefined) {
    if (!Array.isArray(rawObj.uprightEntityWhitelist)) {
      errors.push('[CONSISTENCY_LOCK_SCHEMA] uprightEntityWhitelist must be an array');
    } else {
      rawObj.uprightEntityWhitelist.forEach((ent, idx) => {
        if (typeof ent !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_+-]{1,60}$/.test(ent.trim())) {
          errors.push(`[CONSISTENCY_LOCK_SCHEMA] uprightEntityWhitelist[${idx}] must be a single entity identifier (got "${String(ent)}")`);
          return;
        }
        uprightEntityWhitelist.push(ent.trim());
      });
    }
  }

  // 4. hyphenationRules
  const hyphenationRules = [];
  if (rawObj.hyphenationRules !== undefined) {
    if (!Array.isArray(rawObj.hyphenationRules)) {
      errors.push('[CONSISTENCY_LOCK_SCHEMA] hyphenationRules must be an array');
    } else {
      rawObj.hyphenationRules.forEach((hr, idx) => {
        if (!isPlainObject(hr) || typeof hr.canonical !== 'string' || !hr.canonical.trim() || hr.canonical.length > 80 || hr.canonical.includes('\n')) {
          errors.push(`[CONSISTENCY_LOCK_SCHEMA] hyphenationRules[${idx}].canonical must be a non-empty short token`);
          return;
        }
        const canonical = hr.canonical.trim();
        checkNoDangerousTex(canonical, `hyphenationRules[${idx}].canonical`, errors);
        if (!Array.isArray(hr.variants) || hr.variants.length === 0) {
          errors.push(`[CONSISTENCY_LOCK_SCHEMA] hyphenationRules[${idx}].variants must be a non-empty array`);
          return;
        }
        const variants = [];
        hr.variants.forEach((v, vi) => {
          if (typeof v !== 'string' || !v.trim() || v.length > 80 || v.includes('\n')) {
            errors.push(`[CONSISTENCY_LOCK_SCHEMA] hyphenationRules[${idx}].variants[${vi}] must be a non-empty short token`);
            return;
          }
          checkNoDangerousTex(v, `hyphenationRules[${idx}].variants[${vi}]`, errors);
          if (v.trim() !== canonical) variants.push(v.trim());
        });
        hyphenationRules.push({ canonical, variants });
      });
    }
  }

  // 5. acronymFirstExpansionMap
  const acronymFirstExpansionMap = { abstract: {}, body: {} };
  if (rawObj.acronymFirstExpansionMap !== undefined) {
    if (!isPlainObject(rawObj.acronymFirstExpansionMap)) {
      errors.push('[CONSISTENCY_LOCK_SCHEMA] acronymFirstExpansionMap must be a plain object');
    } else {
      for (const scope of ['abstract', 'body']) {
        const sub = rawObj.acronymFirstExpansionMap[scope];
        if (sub === undefined) continue;
        if (!isPlainObject(sub)) {
          errors.push(`[CONSISTENCY_LOCK_SCHEMA] acronymFirstExpansionMap.${scope} must be a plain object`);
          continue;
        }
        for (const [acr, val] of Object.entries(sub)) {
          if (!/^[A-Za-z][A-Za-z0-9-]{1,15}$/.test(acr)) {
            errors.push(`[CONSISTENCY_LOCK_SCHEMA] Invalid acronym key "${acr}" in acronymFirstExpansionMap.${scope}`);
            continue;
          }
          if (typeof val === 'string' && val.trim()) {
            checkNoDangerousTex(val, `acronymFirstExpansionMap.${scope}.${acr}`, errors);
            acronymFirstExpansionMap[scope][acr] = scope === 'body' ? { fullName: val.trim(), ownerFile: null } : val.trim();
          } else if (isPlainObject(val) && typeof val.fullName === 'string' && val.fullName.trim()) {
            checkNoDangerousTex(val.fullName, `acronymFirstExpansionMap.${scope}.${acr}.fullName`, errors);
            let ownerFile = null;
            if (val.ownerFile !== undefined && val.ownerFile !== null && String(val.ownerFile).trim() !== '') {
              ownerFile = normalizeSafeRelPath(val.ownerFile);
              if (!ownerFile) {
                errors.push(`[CONSISTENCY_LOCK_SCHEMA] Unsafe ownerFile in acronymFirstExpansionMap.${scope}.${acr}`);
              }
            }
            acronymFirstExpansionMap[scope][acr] = { fullName: val.fullName.trim(), ownerFile };
          } else {
            errors.push(`[CONSISTENCY_LOCK_SCHEMA] acronymFirstExpansionMap.${scope}.${acr} must specify a non-empty fullName`);
          }
        }
      }
    }
  }

  // 6. sharedSetupCanonicalSection
  let sharedSetupCanonicalSection = null;
  if (rawObj.sharedSetupCanonicalSection !== undefined && rawObj.sharedSetupCanonicalSection !== null) {
    const ss = rawObj.sharedSetupCanonicalSection;
    if (!isPlainObject(ss)) {
      errors.push('[CONSISTENCY_LOCK_SCHEMA] sharedSetupCanonicalSection must be a plain object');
    } else {
      const ownerFile = ss.ownerFile ? normalizeSafeRelPath(ss.ownerFile) : null;
      if (ss.ownerFile !== undefined && !ownerFile) {
        errors.push('[CONSISTENCY_LOCK_SCHEMA] sharedSetupCanonicalSection.ownerFile must be a safe relative path');
      }
      const dedupBoilerplates = [];
      if (ss.dedupBoilerplates !== undefined) {
        if (!Array.isArray(ss.dedupBoilerplates)) {
          errors.push('[CONSISTENCY_LOCK_SCHEMA] sharedSetupCanonicalSection.dedupBoilerplates must be an array');
        } else {
          ss.dedupBoilerplates.forEach((db, idx) => {
            if (
              !isPlainObject(db) ||
              typeof db.exactRemovedText !== 'string' ||
              !db.exactRemovedText.trim() ||
              typeof db.allowedCallbackPattern !== 'string' ||
              !db.allowedCallbackPattern.trim()
            ) {
              errors.push(
                `[CONSISTENCY_LOCK_SCHEMA] dedupBoilerplates[${idx}] requires non-empty exactRemovedText and allowedCallbackPattern`
              );
              return;
            }
            checkNoDangerousTex(db.exactRemovedText, `dedupBoilerplates[${idx}].exactRemovedText`, errors);
            checkNoDangerousTex(db.allowedCallbackPattern, `dedupBoilerplates[${idx}].allowedCallbackPattern`, errors);
            if (db.allowedCallbackPattern.length > 240) {
              errors.push(`[CONSISTENCY_LOCK_SMUGGLING_GUARD] dedupBoilerplates[${idx}].allowedCallbackPattern exceeds 240 chars`);
              return;
            }
            dedupBoilerplates.push({
              exactRemovedText: db.exactRemovedText.trim(),
              allowedCallbackPattern: db.allowedCallbackPattern.trim(),
            });
          });
        }
      }
      sharedSetupCanonicalSection = { ownerFile, dedupBoilerplates };
    }
  }

  const valid = errors.length === 0;
  return {
    valid,
    ok: valid,
    errors,
    warnings,
    normalized: valid
      ? {
          lockVersion: '1.0',
          canonicalTerms,
          symbolSubscriptMap,
          uprightEntityWhitelist,
          hyphenationRules,
          acronymFirstExpansionMap,
          sharedSetupCanonicalSection,
        }
      : null,
  };
}

function buildLinearReplaceRegex(literalFrom) {
  const startsWord = /^[A-Za-z0-9]$/.test(literalFrom[0]);
  const endsWord = /^[A-Za-z0-9]$/.test(literalFrom[literalFrom.length - 1]);
  // Allow flexible inline spaces/newlines inside multi-word phrases
  const tokens = literalFrom.split(/\s+/).map(escapeRe);
  const body = tokens.join('[ \\t\\n]+');
  return new RegExp(`${startsWord ? '(?<![A-Za-z0-9])' : ''}${body}${endsWord ? '(?![A-Za-z0-9])' : ''}`, 'g');
}

/**
 * 5. `compileConsistencyTransformRules({ consistencyLock, contractRules })`
 * Compiles sealed `consistency-lock.json` and/or contract `globalConsistencyRules[]` into a
 * finite deterministic array of directed reduction rules (`compiledRules.length === 0` when none).
 */
export function compileConsistencyTransformRules({ consistencyLock = null, contractRules = null } = {}) {
  const compiled = [];
  const pushRule = (rule) => {
    if (!rule.from || !rule.to || rule.from === rule.to) return;
    if (DANGEROUS_TEX_PRIMITIVE_RE.test(rule.from) || DANGEROUS_TEX_PRIMITIVE_RE.test(rule.to)) return;
    compiled.push({
      ...rule,
      re: rule.re || buildLinearReplaceRegex(rule.from),
    });
  };

  if (isPlainObject(consistencyLock)) {
    // 1. canonicalTerms
    for (const ct of Array.isArray(consistencyLock.canonicalTerms) ? consistencyLock.canonicalTerms : []) {
      if (!isPlainObject(ct) || typeof ct.canonical !== 'string') continue;
      const can = ct.canonical.trim();
      for (const rawV of Array.isArray(ct.variants) ? ct.variants : []) {
        if (typeof rawV !== 'string' || !rawV.trim()) continue;
        const v = rawV.trim();
        pushRule({ kind: 'term', from: v, to: can, files: null });
        // Sentence-initial capitalized variant -> capitalized canonical
        if (/^[a-z]/.test(v) && /^[a-z]/.test(can)) {
          const capV = v[0].toUpperCase() + v.slice(1);
          const capC = can[0].toUpperCase() + can.slice(1);
          pushRule({ kind: 'term', from: capV, to: capC, files: null });
        }
      }
    }

    // 2. symbolSubscriptMap
    for (const sm of Array.isArray(consistencyLock.symbolSubscriptMap) ? consistencyLock.symbolSubscriptMap : []) {
      if (!isPlainObject(sm) || typeof sm.canonicalMath !== 'string') continue;
      const canMath = sm.canonicalMath.trim();
      for (const rawLv of Array.isArray(sm.legacyVariants) ? sm.legacyVariants : []) {
        if (typeof rawLv !== 'string' || !rawLv.trim()) continue;
        pushRule({ kind: 'symbol', from: rawLv.trim(), to: canMath, files: null });
      }
    }

    // 3. uprightEntityWhitelist: \texttt{Entity} -> Entity
    for (const ent of Array.isArray(consistencyLock.uprightEntityWhitelist) ? consistencyLock.uprightEntityWhitelist : []) {
      if (typeof ent !== 'string' || !ent.trim()) continue;
      const e = ent.trim();
      pushRule({
        kind: 'upright_entity',
        from: `\\texttt{${e}}`,
        to: e,
        files: null,
        re: new RegExp(`\\\\texttt[ \\t]*\\{[ \\t]*${escapeRe(e)}[ \\t]*\\}`, 'g'),
      });
    }

    // 4. hyphenationRules
    for (const hr of Array.isArray(consistencyLock.hyphenationRules) ? consistencyLock.hyphenationRules : []) {
      if (!isPlainObject(hr) || typeof hr.canonical !== 'string') continue;
      const can = hr.canonical.trim();
      for (const rawV of Array.isArray(hr.variants) ? hr.variants : []) {
        if (typeof rawV !== 'string' || !rawV.trim()) continue;
        const v = rawV.trim();
        const startsWord = /[A-Za-z0-9]/.test(v[0]);
        const endsWord = /[A-Za-z0-9]/.test(v[v.length - 1]);
        pushRule({
          kind: 'hyphen',
          from: v,
          to: can,
          files: null,
          re: new RegExp(`${startsWord ? '(?<![A-Za-z0-9$-])' : ''}${escapeRe(v)}${endsWord ? '(?![A-Za-z0-9-])' : ''}`, 'g'),
        });
      }
    }

    // 5. acronymFirstExpansionMap: bidirectional Full Name (ACR) <-> ACR canonicalized to ACR
    const acrEntries = new Map();
    for (const scope of ['abstract', 'body']) {
      const sub = consistencyLock.acronymFirstExpansionMap?.[scope];
      if (!isPlainObject(sub)) continue;
      for (const [acr, val] of Object.entries(sub)) {
        const fullName = typeof val === 'string' ? val.trim() : isPlainObject(val) && typeof val.fullName === 'string' ? val.fullName.trim() : '';
        const ownerFile = isPlainObject(val) && typeof val.ownerFile === 'string' ? normalizeSafeRelPath(val.ownerFile) : null;
        if (acr && fullName) {
          const prev = acrEntries.get(acr);
          acrEntries.set(acr, { acr, fullName, ownerFile: ownerFile || prev?.ownerFile || null });
        }
      }
    }
    for (const { acr, fullName, ownerFile } of acrEntries.values()) {
      const fnWords = fullName.split(/\s+/).map(escapeRe).join('[ \\t\\n]+');
      const expRe = new RegExp(`\\b${fnWords}[ \\t\\n~]*\\([ \\t]*${escapeRe(acr)}[ \\t]*\\)`, 'gi');
      compiled.push({
        kind: 'acronym',
        from: `${fullName} (${acr})`,
        to: acr,
        acr,
        fullName,
        ownerFile,
        files: null,
        re: expRe,
      });
    }

    // 6. sharedSetupCanonicalSection.dedupBoilerplates
    const ss = consistencyLock.sharedSetupCanonicalSection;
    if (isPlainObject(ss) && Array.isArray(ss.dedupBoilerplates)) {
      const ownerFile = ss.ownerFile ? normalizeSafeRelPath(ss.ownerFile) : null;
      ss.dedupBoilerplates.forEach((db, idx) => {
        if (!isPlainObject(db) || typeof db.exactRemovedText !== 'string' || typeof db.allowedCallbackPattern !== 'string') return;
        const from = db.exactRemovedText.trim();
        const cb = db.allowedCallbackPattern.trim();
        if (!from || !cb) return;
        compiled.push({
          kind: 'dedup_callback',
          from,
          to: cb,
          ownerFile,
          sentinel: `__APS_DEDUP_SENTINEL_${idx}__`,
          files: null,
          re: buildLinearReplaceRegex(from),
        });
      });
    }
  }

  // Append explicit contract.globalConsistencyRules[]
  if (Array.isArray(contractRules)) {
    contractRules.forEach((cr, idx) => {
      if (!isPlainObject(cr)) return;
      const kind = String(cr.kind || '').trim();
      if (!ALLOWED_RULE_KINDS.has(kind)) return;
      const from = typeof cr.from === 'string' ? cr.from.trim() : '';
      const to = typeof cr.to === 'string' ? cr.to.trim() : '';
      if (!from || !to || from === to) return;
      if (from.length > 240 || to.length > 240) return;
      const files = Array.isArray(cr.files) ? cr.files.map(normalizeSafeRelPath).filter(Boolean) : null;
      if (kind === 'dedup_callback') {
        compiled.push({
          kind: 'dedup_callback',
          from,
          to,
          ownerFile: null,
          sentinel: `__APS_CONTRACT_DEDUP_${idx}__`,
          files,
          re: buildLinearReplaceRegex(from),
        });
      } else if (kind === 'acronym') {
        // Normalize both `from` and `to` toward the shorter token (the acronym) so migration works both ways
        const [longForm, shortForm] = from.length >= to.length ? [from, to] : [to, from];
        pushRule({
          kind: 'acronym',
          from: longForm,
          to: shortForm,
          files,
          re: new RegExp(escapeRe(longForm).replace(/\\\s+/g, '[ \\t\\n]+'), 'gi'),
        });
      } else {
        pushRule({ kind, from, to, files });
      }
    });
  }

  return compiled;
}

function normalizeWsForReduction(s) {
  return String(s || '').replace(/\s+/g, ' ').trim();
}

function replaceShortCallbackClauseWithSentinel(workText, callbackPattern, sentinel) {
  let out = workText;
  // First check exact callbackPattern replacement
  const cbTokens = callbackPattern.split(/\s+/).map(escapeRe).join('[ \\t\\n~]+');
  const cbRe = new RegExp(cbTokens, 'g');
  if (!cbRe.test(out)) return out;

  // Locate each match of callbackPattern and check if its enclosing short clause/sentence is pure neutral callback prose
  cbRe.lastIndex = 0;
  const replacements = [];
  let m;
  while ((m = cbRe.exec(out)) !== null) {
    const cbStart = m.index;
    const cbEnd = m.index + m[0].length;

    // Expand left to previous sentence boundary (`. `, `\n\n`, or start of slice) within 100 chars
    let sStart = cbStart;
    while (sStart > 0 && cbStart - sStart < 100) {
      const prev = out[sStart - 1];
      if (prev === '\n' && sStart >= 2 && out[sStart - 2] === '\n') break;
      if ((prev === '.' || prev === '!' || prev === '?') && /\s/.test(out[sStart] || '')) break;
      sStart--;
    }
    // Expand right to end of sentence (`.` or `,` if trailing clause) within 100 chars
    let sEnd = cbEnd;
    while (sEnd < out.length && sEnd - cbEnd < 100) {
      const ch = out[sEnd];
      sEnd++;
      if (ch === '.' || (ch === '\n' && out[sEnd] === '\n')) break;
    }

    const candidateClause = out.slice(sStart, sEnd);
    const strippedOfCb = `${out.slice(sStart, cbStart)} ${out.slice(cbEnd, sEnd)}`;
    // Reject if surrounding words contain ANY digits or non-neutral words
    if (!/\d/.test(strippedOfCb)) {
      const extraWords = strippedOfCb
        .replace(/\\[A-Za-z@]+\*?|\{|\}|~|,|\.|;|\(|\)/g, ' ')
        .trim()
        .split(/\s+/)
        .filter(Boolean);
      if (extraWords.length <= 14 && extraWords.every((w) => NEUTRAL_CALLBACK_WORDS.has(w.toLowerCase()))) {
        replacements.push([sStart, sEnd]);
        continue;
      }
    }
    // Fallback: replace just callbackPattern itself
    replacements.push([cbStart, cbEnd]);
  }

  if (replacements.length === 0) return out;
  let cursor = 0;
  const parts = [];
  for (const [rs, re] of replacements) {
    if (rs < cursor) continue;
    parts.push(out.slice(cursor, rs), ` ${sentinel} `);
    cursor = re;
  }
  parts.push(out.slice(cursor));
  return parts.join('');
}

export function inspectOutOfAnchorConsistencyDiff({
  relFile = '',
  baseSlice = '',
  workSlice = '',
  compiledRules = [],
} = {}) {
  const bRaw = String(baseSlice ?? '');
  const wRaw = String(workSlice ?? '');
  if (bRaw === wRaw) {
    return { whitelisted: true, matchedRules: [], reducedBase: bRaw, reducedWork: wRaw };
  }
  if (!Array.isArray(compiledRules) || compiledRules.length === 0) {
    return { whitelisted: false, matchedRules: [], reducedBase: bRaw, reducedWork: wRaw };
  }

  const normRel = normalizeSafeRelPath(relFile) || String(relFile || '').replace(/\\/g, '/');
  let bCur = bRaw;
  let wCur = wRaw;
  const matchedRules = [];

  for (const rule of compiledRules) {
    if (Array.isArray(rule.files) && rule.files.length > 0 && normRel && !rule.files.includes(normRel)) {
      continue;
    }

    if (rule.kind === 'dedup_callback') {
      if (rule.ownerFile && normRel && rule.ownerFile === normRel) {
        // Do not remove canonical setup from its own ownerFile
        continue;
      }
      const nextB = bCur.replace(rule.re, ` ${rule.sentinel} `);
      if (nextB !== bCur) {
        const nextW = replaceShortCallbackClauseWithSentinel(wCur, rule.to, rule.sentinel);
        if (nextW !== wCur) {
          bCur = nextB;
          wCur = nextW;
          matchedRules.push(`${rule.kind}:${rule.to}`);
        }
      }
      continue;
    }

    const nextB = bCur.replace(rule.re, rule.to);
    const nextW = wCur.replace(rule.re, rule.to);
    if (nextB !== bCur || nextW !== wCur) {
      // For acronym rules with explicit body ownerFile: disallow introducing a NEW expansion in a non-owner body file
      if (
        rule.kind === 'acronym' &&
        rule.ownerFile &&
        normRel &&
        normRel !== rule.ownerFile &&
        !/abstract/i.test(normRel) &&
        nextB === bCur &&
        nextW !== wCur &&
        !wRaw.includes('\\begin{abstract}')
      ) {
        continue;
      }
      bCur = nextB;
      wCur = nextW;
      matchedRules.push(`${rule.kind}:${rule.from}->${rule.to}`);
    }
  }

  const reducedBase = normalizeWsForReduction(bCur);
  const reducedWork = normalizeWsForReduction(wCur);
  const whitelisted = matchedRules.length > 0 && reducedBase === reducedWork;

  return {
    whitelisted,
    matchedRules: whitelisted ? matchedRules : [],
    reducedBase,
    reducedWork,
  };
}

/**
 * 6. `isOutOfAnchorDiffConsistencyWhitelisted({ relFile, baseSlice, workSlice, compiledRules })`
 * Returns `true` if and only if `(baseSlice, workSlice)` reduces to zero character residual under `compiledRules`.
 */
export function isOutOfAnchorDiffConsistencyWhitelisted(opts = {}) {
  return inspectOutOfAnchorConsistencyDiff(opts).whitelisted;
}

const RESERVED_DECISIONS_META_KEYS = new Set([
  'schemaVersion',
  'schema_version',
  'decisions',
  'updatedAt',
  'updated_at',
]);

const SAFE_DECISION_ID_RE = /^[A-Za-z0-9._:-]{1,128}$/;

function isDecisionEntryApproved(entry) {
  if (!isPlainObject(entry)) return false;
  const st = typeof entry.status === 'string' ? entry.status.trim().toLowerCase() : '';
  if (st === 'rejected' || st === 'denied' || st === 'declined' || entry.approved === false) {
    return false;
  }
  return st === 'approved' || st === 'accepted' || st === 'confirmed' || entry.approved === true;
}

function deepCloneSanitizedJson(val) {
  if (val === null || typeof val !== 'object') return val;
  if (Array.isArray(val)) return val.map((item) => deepCloneSanitizedJson(item));
  const out = {};
  for (const [k, v] of Object.entries(val)) {
    if (FORBIDDEN_PROTO_KEYS.has(k)) continue;
    out[k] = deepCloneSanitizedJson(v);
  }
  return out;
}

function mergeUniqueSafeStrings(baseList, addList) {
  const out = [];
  const seen = new Set();
  for (const item of [...(Array.isArray(baseList) ? baseList : []), ...(Array.isArray(addList) ? addList : [])]) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (!trimmed || FORBIDDEN_PROTO_KEYS.has(trimmed)) continue;
    if (!seen.has(trimmed)) {
      seen.add(trimmed);
      out.push(trimmed);
    }
  }
  return out;
}

/**
 * 7. `lookupApprovedAuthorDecision(authorDecisionsObj, decisionId)` (`AC-160-19..21`)
 * Prototype-pollution-immune lookup verifying whether `decisionId` exists in `authorDecisionsObj`
 * and is in an explicit author-approved state.
 */
export function lookupApprovedAuthorDecision(authorDecisionsObj, decisionId) {
  if (!isPlainObject(authorDecisionsObj) || typeof decisionId !== 'string') {
    return { found: false, approved: false, entry: null };
  }
  const normId = decisionId.trim();
  if (!normId || FORBIDDEN_PROTO_KEYS.has(normId) || !SAFE_DECISION_ID_RE.test(normId)) {
    return { found: false, approved: false, entry: null };
  }

  if (Array.isArray(authorDecisionsObj.decisions)) {
    for (const item of authorDecisionsObj.decisions) {
      if (!isPlainObject(item)) continue;
      const candId = String(item.decisionId ?? item.decision_id ?? item.id ?? '').trim();
      if (candId === normId) {
        return {
          found: true,
          approved: isDecisionEntryApproved(item),
          entry: item,
        };
      }
    }
  } else if (
    isPlainObject(authorDecisionsObj.decisions) &&
    Object.prototype.hasOwnProperty.call(authorDecisionsObj.decisions, normId)
  ) {
    const dictEntry = authorDecisionsObj.decisions[normId];
    if (isPlainObject(dictEntry)) {
      return {
        found: true,
        approved: isDecisionEntryApproved(dictEntry),
        entry: dictEntry,
      };
    }
  }

  if (
    !RESERVED_DECISIONS_META_KEYS.has(normId) &&
    Object.prototype.hasOwnProperty.call(authorDecisionsObj, normId)
  ) {
    const topEntry = authorDecisionsObj[normId];
    if (isPlainObject(topEntry)) {
      return {
        found: true,
        approved: isDecisionEntryApproved(topEntry),
        entry: topEntry,
      };
    }
  }

  return { found: false, approved: false, entry: null };
}

function hasApprovedCategoryDecision(authorDecisionsObj, categoryName) {
  if (!isPlainObject(authorDecisionsObj)) return false;
  const targetCat = String(categoryName || '').trim().toLowerCase();
  const candidates = [];
  if (Array.isArray(authorDecisionsObj.decisions)) {
    candidates.push(...authorDecisionsObj.decisions);
  } else if (isPlainObject(authorDecisionsObj.decisions)) {
    for (const [k, v] of Object.entries(authorDecisionsObj.decisions)) {
      if (!FORBIDDEN_PROTO_KEYS.has(k) && isPlainObject(v)) candidates.push(v);
    }
  }
  for (const [k, v] of Object.entries(authorDecisionsObj)) {
    if (!FORBIDDEN_PROTO_KEYS.has(k) && !RESERVED_DECISIONS_META_KEYS.has(k) && isPlainObject(v)) {
      candidates.push(v);
    }
  }
  return candidates.some((ent) => {
    if (!isDecisionEntryApproved(ent)) return false;
    const cat = typeof ent.category === 'string' ? ent.category.trim().toLowerCase() : '';
    return cat === targetCat;
  });
}

/**
 * 8. `validateContractPlanApprovals({ contract, authorDecisions = null, requirePlanApproval = false })` (`AC-160-19`)
 * Enforces pre-revision author approval for unplanned proactive fixes (`origin: "author_approved_unplanned"`)
 * and cross-chapter consistency sync (`syncAllowedFiles[]`) when `--require-plan-approval` is active.
 */
export function validateContractPlanApprovals({
  contract,
  authorDecisions = null,
  requirePlanApproval = false,
} = {}) {
  const errors = [];
  if (!isPlainObject(contract)) {
    return { valid: false, errors: ['[CONTRACT_INVALID_JSON] Contract must be a plain object'] };
  }

  if (!requirePlanApproval) {
    if (
      contract.consistencySyncDecisionId !== undefined &&
      contract.consistencySyncDecisionId !== null &&
      (typeof contract.consistencySyncDecisionId !== 'string' ||
        !SAFE_DECISION_ID_RE.test(contract.consistencySyncDecisionId.trim()))
    ) {
      errors.push('[CONTRACT_INVALID_JSON] consistencySyncDecisionId must be a valid non-empty decision ID string');
    }
    if (Array.isArray(contract.requestedChanges)) {
      for (const rq of contract.requestedChanges) {
        if (!isPlainObject(rq)) continue;
        if (
          rq.approvalDecisionId !== undefined &&
          rq.approvalDecisionId !== null &&
          (typeof rq.approvalDecisionId !== 'string' || !SAFE_DECISION_ID_RE.test(rq.approvalDecisionId.trim()))
        ) {
          errors.push(`[CONTRACT_INVALID_JSON] ${rq.changeId || 'REQ'} approvalDecisionId must be a valid decision ID string`);
        }
      }
    }
    return { valid: errors.length === 0, errors };
  }

  if (!isPlainObject(authorDecisions)) {
    return {
      valid: false,
      errors: ['[PLAN_APPROVAL_MISSING] --require-plan-approval requires a valid author-decisions.json object'],
    };
  }

  const reqs = Array.isArray(contract.requestedChanges) ? contract.requestedChanges : [];
  for (let i = 0; i < reqs.length; i++) {
    const rq = reqs[i];
    if (!isPlainObject(rq) || rq.origin !== 'author_approved_unplanned') continue;
    const cid = typeof rq.changeId === 'string' && rq.changeId.trim() ? rq.changeId.trim() : `REQ-${String(i + 1).padStart(2, '0')}`;
    const decId =
      typeof rq.approvalDecisionId === 'string' && rq.approvalDecisionId.trim()
        ? rq.approvalDecisionId.trim()
        : typeof rq.decisionId === 'string' && rq.decisionId.trim()
          ? rq.decisionId.trim()
          : '';
    const check = lookupApprovedAuthorDecision(authorDecisions, decId);
    if (!decId || !check.approved) {
      errors.push(
        `[PLAN_APPROVAL_MISSING] ${cid} has origin="author_approved_unplanned" without verified approvalDecisionId in author-decisions.json`
      );
    }
  }

  if (Array.isArray(contract.syncAllowedFiles) && contract.syncAllowedFiles.length > 0) {
    const syncDecId =
      typeof contract.consistencySyncDecisionId === 'string' ? contract.consistencySyncDecisionId.trim() : '';
    const byIdOk = syncDecId ? lookupApprovedAuthorDecision(authorDecisions, syncDecId).approved : false;
    const byCategoryOk = !syncDecId && hasApprovedCategoryDecision(authorDecisions, 'unplanned_cross_chapter_sync');
    if (!byIdOk && !byCategoryOk) {
      errors.push(
        '[PLAN_APPROVAL_MISSING] Non-empty syncAllowedFiles requires verified consistencySyncDecisionId in author-decisions.json'
      );
    }
  }

  return { valid: errors.length === 0, errors };
}

/**
 * 9. `applyAtomicContractAmendment({ existingContract, existingRawJsonText, amendmentPayload, authorDecisions, overrideDecisionId })` (`AC-160-20`)
 * Verifies author approval (`decisionId` in `authorDecisions`) and performs a non-destructive incremental
 * merge onto `existingContract` (`contractVersion: "1.2"`), appending a SHA-256 hash-chained `amendmentHistory[]` record.
 */
export function applyAtomicContractAmendment({
  existingContract,
  existingRawJsonText = '',
  amendmentPayload,
  authorDecisions = null,
  overrideDecisionId = null,
} = {}) {
  if (!isPlainObject(existingContract) || !Array.isArray(existingContract.requestedChanges)) {
    return {
      ok: false,
      errorCode: 'CONTRACT_INVALID_JSON',
      errors: ['[CONTRACT_INVALID_JSON] Existing revision-contract.json is missing or invalid'],
    };
  }
  if (!isPlainObject(amendmentPayload)) {
    return {
      ok: false,
      errorCode: 'CONTRACT_INVALID_JSON',
      errors: ['[CONTRACT_INVALID_JSON] Amendment payload must be a JSON object'],
    };
  }

  const unwrapped = isPlainObject(amendmentPayload.context?.proposedAmendment)
    ? amendmentPayload.context.proposedAmendment
    : isPlainObject(amendmentPayload.proposedAmendment)
      ? amendmentPayload.proposedAmendment
      : amendmentPayload;

  const ticketId =
    (typeof unwrapped.ticketId === 'string' && unwrapped.ticketId.trim()) ||
    (typeof amendmentPayload.ticketId === 'string' && amendmentPayload.ticketId.trim()) ||
    (typeof amendmentPayload.ticket_id === 'string' && amendmentPayload.ticket_id.trim()) ||
    null;

  const decisionId =
    (typeof overrideDecisionId === 'string' && overrideDecisionId.trim()) ||
    (typeof amendmentPayload.decisionId === 'string' && amendmentPayload.decisionId.trim()) ||
    (typeof amendmentPayload.approvalDecisionId === 'string' && amendmentPayload.approvalDecisionId.trim()) ||
    (typeof unwrapped.decisionId === 'string' && unwrapped.decisionId.trim()) ||
    (typeof unwrapped.approvalDecisionId === 'string' && unwrapped.approvalDecisionId.trim()) ||
    '';

  const approvalRes = lookupApprovedAuthorDecision(authorDecisions, decisionId);
  if (!decisionId || !approvalRes.approved) {
    return {
      ok: false,
      errorCode: 'AMENDMENT_MISSING_AUTHOR_APPROVAL',
      errors: [
        `[AMENDMENT_MISSING_AUTHOR_APPROVAL] Amendment requires a verified approved decisionId in author-decisions.json (got "${decisionId || 'missing'}")`,
      ],
    };
  }

  const boundTicketId =
    typeof approvalRes.entry?.ticketId === 'string' && approvalRes.entry.ticketId.trim()
      ? approvalRes.entry.ticketId.trim()
      : typeof approvalRes.entry?.ticket_id === 'string' && approvalRes.entry.ticket_id.trim()
        ? approvalRes.entry.ticket_id.trim()
        : null;
  if (ticketId && boundTicketId && boundTicketId !== ticketId) {
    return {
      ok: false,
      errorCode: 'AMENDMENT_MISSING_AUTHOR_APPROVAL',
      errors: [
        `[AMENDMENT_MISSING_AUTHOR_APPROVAL] Approved decision "${decisionId}" is bound to ticket "${boundTicketId}", not "${ticketId}"`,
      ],
    };
  }

  const nextContract = deepCloneSanitizedJson(existingContract);
  nextContract.contractVersion = '1.2';

  let mutationCount = 0;
  const addedChangeIds = [];
  const extendedChangeIds = [];

  if (unwrapped.addAllowedNewFiles !== undefined) {
    if (!Array.isArray(unwrapped.addAllowedNewFiles)) {
      return {
        ok: false,
        errorCode: 'CONTRACT_INVALID_JSON',
        errors: ['[CONTRACT_INVALID_JSON] addAllowedNewFiles must be an array of relative paths'],
      };
    }
    if (unwrapped.addAllowedNewFiles.length > 0) {
      nextContract.allowedNewFiles = mergeUniqueSafeStrings(nextContract.allowedNewFiles, unwrapped.addAllowedNewFiles);
      mutationCount++;
    }
  }

  if (unwrapped.addSyncAllowedFiles !== undefined) {
    if (!Array.isArray(unwrapped.addSyncAllowedFiles)) {
      return {
        ok: false,
        errorCode: 'CONTRACT_INVALID_JSON',
        errors: ['[CONTRACT_INVALID_JSON] addSyncAllowedFiles must be an array of relative .tex paths'],
      };
    }
    if (unwrapped.addSyncAllowedFiles.length > 0) {
      nextContract.syncAllowedFiles = mergeUniqueSafeStrings(nextContract.syncAllowedFiles, unwrapped.addSyncAllowedFiles);
      nextContract.consistencySyncDecisionId = decisionId;
      mutationCount++;
    }
  }

  if (unwrapped.addCompanionTargets !== undefined) {
    if (!Array.isArray(unwrapped.addCompanionTargets)) {
      return {
        ok: false,
        errorCode: 'CONTRACT_INVALID_JSON',
        errors: ['[CONTRACT_INVALID_JSON] addCompanionTargets must be an array of relative .tex paths'],
      };
    }
    if (unwrapped.addCompanionTargets.length > 0) {
      nextContract.companionTargets = mergeUniqueSafeStrings(nextContract.companionTargets, unwrapped.addCompanionTargets);
      mutationCount++;
    }
  }

  const addRulesList = unwrapped.addGlobalConsistencyRules ?? unwrapped.globalConsistencyRules;
  if (addRulesList !== undefined) {
    if (!Array.isArray(addRulesList)) {
      return {
        ok: false,
        errorCode: 'CONTRACT_INVALID_JSON',
        errors: ['[CONTRACT_INVALID_JSON] addGlobalConsistencyRules must be an array'],
      };
    }
    if (addRulesList.length > 0) {
      const existingRules = Array.isArray(nextContract.globalConsistencyRules) ? nextContract.globalConsistencyRules : [];
      nextContract.globalConsistencyRules = [...existingRules, ...deepCloneSanitizedJson(addRulesList)];
      mutationCount++;
    }
  }

  if (unwrapped.chapterWordOverrides !== undefined) {
    if (!isPlainObject(unwrapped.chapterWordOverrides)) {
      return {
        ok: false,
        errorCode: 'CONTRACT_INVALID_JSON',
        errors: ['[CONTRACT_INVALID_JSON] chapterWordOverrides in amendment must be an object'],
      };
    }
    const curOverrides = isPlainObject(nextContract.chapterWordOverrides) ? { ...nextContract.chapterWordOverrides } : {};
    for (const [ovKey, ovVal] of Object.entries(unwrapped.chapterWordOverrides)) {
      if (FORBIDDEN_PROTO_KEYS.has(ovKey)) continue;
      curOverrides[ovKey] = deepCloneSanitizedJson(ovVal);
      mutationCount++;
    }
    nextContract.chapterWordOverrides = curOverrides;
  }

  if (unwrapped.extendRequestedChanges !== undefined) {
    if (!Array.isArray(unwrapped.extendRequestedChanges)) {
      return {
        ok: false,
        errorCode: 'CONTRACT_INVALID_JSON',
        errors: ['[CONTRACT_INVALID_JSON] extendRequestedChanges must be an array'],
      };
    }
    for (let i = 0; i < unwrapped.extendRequestedChanges.length; i++) {
      const ext = unwrapped.extendRequestedChanges[i];
      if (!isPlainObject(ext) || typeof ext.changeId !== 'string' || !ext.changeId.trim()) {
        return {
          ok: false,
          errorCode: 'CONTRACT_INVALID_JSON',
          errors: [`[CONTRACT_INVALID_JSON] extendRequestedChanges[${i}] must specify a non-empty changeId`],
        };
      }
      const targetId = ext.changeId.trim();
      const targetReq = nextContract.requestedChanges.find((r) => isPlainObject(r) && r.changeId === targetId);
      if (!targetReq) {
        return {
          ok: false,
          errorCode: 'CONTRACT_INVALID_JSON',
          errors: [`[CONTRACT_INVALID_JSON] extendRequestedChanges target "${targetId}" was not found in revision-contract.json`],
        };
      }
      if (ext.action === 'revise') {
        targetReq.action = 'revise';
        targetReq.operation = ext.operation || (targetReq.operation && targetReq.operation !== 'none' ? targetReq.operation : 'replace');
      } else if (typeof ext.operation === 'string' && ext.operation.trim()) {
        targetReq.operation = ext.operation.trim();
      }
      const extraFiles = ext.addAllowedFiles ?? ext.allowedFiles;
      if (Array.isArray(extraFiles) && extraFiles.length > 0) {
        targetReq.allowedFiles = mergeUniqueSafeStrings(targetReq.allowedFiles, extraFiles);
        targetReq.inspectionTargets = mergeUniqueSafeStrings(targetReq.inspectionTargets, extraFiles);
      }
      const extraLocs = ext.addAllowedLocations ?? ext.allowedLocations;
      if (Array.isArray(extraLocs) && extraLocs.length > 0) {
        const curLocs = Array.isArray(targetReq.allowedLocations) ? targetReq.allowedLocations : [];
        targetReq.allowedLocations = [...curLocs, ...deepCloneSanitizedJson(extraLocs)];
      }
      const extraAux = ext.addAllowedAuxiliaryFiles ?? ext.allowedAuxiliaryFiles;
      if (Array.isArray(extraAux) && extraAux.length > 0) {
        const curAux = Array.isArray(targetReq.allowedAuxiliaryFiles) ? targetReq.allowedAuxiliaryFiles : [];
        targetReq.allowedAuxiliaryFiles = [...curAux, ...deepCloneSanitizedJson(extraAux)];
      }
      const extraWordExp = ext.allowSectionWordExpansion ?? ext.addAllowSectionWordExpansion;
      if (Array.isArray(extraWordExp) && extraWordExp.length > 0) {
        targetReq.allowSectionWordExpansion = mergeUniqueSafeStrings(targetReq.allowSectionWordExpansion, extraWordExp);
      }
      for (const bFlag of ['allowBibChange', 'allowFigureChange', 'allowLinkedSectionChange']) {
        if (typeof ext[bFlag] === 'boolean') targetReq[bFlag] = ext[bFlag];
      }
      if (!targetReq.approvalDecisionId) {
        targetReq.approvalDecisionId = decisionId;
      }
      if (!extendedChangeIds.includes(targetId)) extendedChangeIds.push(targetId);
      mutationCount++;
    }
  }

  if (unwrapped.addRequestedChanges !== undefined) {
    if (!Array.isArray(unwrapped.addRequestedChanges)) {
      return {
        ok: false,
        errorCode: 'CONTRACT_INVALID_JSON',
        errors: ['[CONTRACT_INVALID_JSON] addRequestedChanges must be an array'],
      };
    }
    for (let i = 0; i < unwrapped.addRequestedChanges.length; i++) {
      const rawReq = unwrapped.addRequestedChanges[i];
      if (!isPlainObject(rawReq)) {
        return {
          ok: false,
          errorCode: 'CONTRACT_INVALID_JSON',
          errors: [`[CONTRACT_INVALID_JSON] addRequestedChanges[${i}] must be an object`],
        };
      }
      const nextIdx = nextContract.requestedChanges.length + 1;
      const assignedId = `REQ-${String(nextIdx).padStart(2, '0')}`;
      const clonedReq = deepCloneSanitizedJson(rawReq);
      const action = clonedReq.action || 'revise';
      const operation = clonedReq.operation || (action === 'report_only' ? 'none' : 'replace');
      const allowedFiles = Array.isArray(clonedReq.allowedFiles) ? mergeUniqueSafeStrings([], clonedReq.allowedFiles) : [];
      const newReq = {
        ...clonedReq,
        changeId: assignedId,
        reviewerId:
          typeof clonedReq.reviewerId === 'string' && clonedReq.reviewerId.trim()
            ? clonedReq.reviewerId.trim()
            : 'Author-Approved',
        commentIndex: typeof clonedReq.commentIndex === 'number' ? clonedReq.commentIndex : nextIdx,
        origin: clonedReq.origin || 'author_approved_unplanned',
        requiresReviewerResponse:
          typeof clonedReq.requiresReviewerResponse === 'boolean' ? clonedReq.requiresReviewerResponse : false,
        approvalDecisionId:
          typeof clonedReq.approvalDecisionId === 'string' && clonedReq.approvalDecisionId.trim()
            ? clonedReq.approvalDecisionId.trim()
            : decisionId,
        requestVerbatim:
          typeof clonedReq.requestVerbatim === 'string' && clonedReq.requestVerbatim.trim()
            ? clonedReq.requestVerbatim.trim()
            : typeof unwrapped.summary === 'string' && unwrapped.summary.trim()
              ? unwrapped.summary.trim()
              : typeof amendmentPayload.context?.trigger_reason === 'string' && amendmentPayload.context.trigger_reason.trim()
                ? amendmentPayload.context.trigger_reason.trim()
                : `Author-approved unplanned amendment (${decisionId})`,
        action,
        operation,
        inspectionTargets: Array.isArray(clonedReq.inspectionTargets)
          ? mergeUniqueSafeStrings([], clonedReq.inspectionTargets)
          : [...allowedFiles],
        allowedFiles,
        allowedLocations: Array.isArray(clonedReq.allowedLocations) ? clonedReq.allowedLocations : [],
        allowedAuxiliaryFiles: Array.isArray(clonedReq.allowedAuxiliaryFiles) ? clonedReq.allowedAuxiliaryFiles : [],
        allowBibChange: Boolean(clonedReq.allowBibChange),
        allowFigureChange: Boolean(clonedReq.allowFigureChange),
        allowLinkedSectionChange: Boolean(clonedReq.allowLinkedSectionChange),
        standardRefs: Array.isArray(clonedReq.standardRefs) ? clonedReq.standardRefs : [],
        evidenceNeeds: Array.isArray(clonedReq.evidenceNeeds) ? clonedReq.evidenceNeeds : [],
        verificationItems: Array.isArray(clonedReq.verificationItems) ? clonedReq.verificationItems : [],
        acceptance:
          typeof clonedReq.acceptance === 'string' && clonedReq.acceptance.trim()
            ? clonedReq.acceptance.trim()
            : 'Verified scope amendment',
      };
      nextContract.requestedChanges.push(newReq);
      addedChangeIds.push(assignedId);
      mutationCount++;
    }
  }

  if (mutationCount === 0) {
    return {
      ok: false,
      errorCode: 'CONTRACT_INVALID_JSON',
      errors: [
        '[CONTRACT_INVALID_JSON] Amendment payload did not specify any contract changes (expected addRequestedChanges, extendRequestedChanges, addSyncAllowedFiles, addAllowedNewFiles, addCompanionTargets, or chapterWordOverrides)',
      ],
    };
  }

  nextContract.requestedChangeCount = nextContract.requestedChanges.length;

  const normalizedPrevRaw =
    typeof existingRawJsonText === 'string' && existingRawJsonText.trim()
      ? existingRawJsonText.replace(/\r\n?/g, '\n').trim()
      : JSON.stringify(existingContract, null, 2);
  const prevContractSha256 = crypto.createHash('sha256').update(normalizedPrevRaw, 'utf8').digest('hex');

  const historyList = Array.isArray(nextContract.amendmentHistory) ? [...nextContract.amendmentHistory] : [];
  const amendmentId =
    (typeof unwrapped.amendmentId === 'string' && unwrapped.amendmentId.trim()) ||
    `AMEND-${String(historyList.length + 1).padStart(2, '0')}`;
  const summary =
    (typeof unwrapped.summary === 'string' && unwrapped.summary.trim()) ||
    (typeof amendmentPayload.context?.trigger_reason === 'string' && amendmentPayload.context.trigger_reason.trim()) ||
    (typeof approvalRes.entry?.summary === 'string' && approvalRes.entry.summary.trim()) ||
    `Scope amendment approved via ${decisionId}`;
  const appliedAt = new Date().toISOString();

  const historyEntry = {
    amendmentId,
    decisionId,
    ticketId,
    summary,
    prevContractSha256,
    preAmendmentSha256: prevContractSha256,
    addedChangeIds,
    extendedChangeIds,
    appliedAt,
  };
  historyList.push(historyEntry);
  nextContract.amendmentHistory = historyList;

  const serializedJsonText = JSON.stringify(nextContract, null, 2);
  const nextContractSha256 = crypto.createHash('sha256').update(serializedJsonText, 'utf8').digest('hex');

  return {
    ok: true,
    nextContract,
    serializedJsonText,
    prevContractSha256,
    nextContractSha256,
    amendmentRecord: {
      ...historyEntry,
      nextContractSha256,
    },
  };
}
