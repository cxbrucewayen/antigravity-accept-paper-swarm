/**
 * High-cohesion, zero-circular-dependency manuscript `main.aux` / `.bbl` true-numbering bridge
 * and Windows PDF reader lock (`EBUSY` / `EPERM` / `EACCES`) `.latest.pdf` rescue submodule (v1.6.0).
 *
 * Pure Node.js standard library only. Preserves `response-template.sty` at 0 bytes modified by
 * emitting hyperref-compatible 5-tuple labels into `manuscript-aux-labels.tex`.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';

export const DANGEROUS_AUX_TEX_RE =
  /\^\^|\\(?:write[ \t]*18(?![0-9])|input|include|openout|closeout|newwrite|openin|closein|read|newread|immediate|catcode|scantokens|directlua|luaexec|luadirect|latelua|luacode|special|char|chardef|uccode|lccode|lowercase|uppercase|everyeof|csname|endcsname|def|edef|gdef|xdef|expandafter|let|makeatletter|makeatother|loop|repeat)(?![A-Za-z@])/;

const LOCK_ERR_CODES = new Set(['EBUSY', 'EPERM', 'EACCES']);

function makeAuxError(message, exitCode = 2) {
  const err = new Error(message);
  err.exitCode = exitCode;
  return err;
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

function skipWs(text, pos) {
  let k = pos;
  while (k < text.length && (text[k] === ' ' || text[k] === '\t' || text[k] === '\n')) k++;
  return k;
}

export function sanitizeAuxToken(rawVal, fieldLabel = 'aux token', warnings = null) {
  const rawStr = String(rawVal ?? '');
  if (DANGEROUS_AUX_TEX_RE.test(rawStr) || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(rawStr)) {
    const msg = `aux-bridge: dangerous TeX primitive rejected in ${fieldLabel} ("${rawStr.slice(0, 80)}")`;
    if (Array.isArray(warnings)) {
      warnings.push(msg);
      return '';
    }
    throw makeAuxError(msg, 2);
  }
  const s = rawStr.replace(/\r\n?/g, ' ').trim();
  const cleaned = s
    .replace(/\\(?:relax|protect|ignorespaces)(?![A-Za-z@])/g, '')
    .replace(/[%#\r\n]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  // Verify balanced braces after cleaning
  let depth = 0;
  for (let i = 0; i < cleaned.length; i++) {
    const c = cleaned[i];
    if (c === '\\') {
      i++;
      continue;
    }
    if (c === '{') depth++;
    else if (c === '}') {
      depth--;
      if (depth < 0) throw makeAuxError(`aux-bridge: unbalanced braces in ${fieldLabel} ("${s.slice(0, 80)}")`, 2);
    }
  }
  if (depth !== 0) {
    throw makeAuxError(`aux-bridge: unbalanced braces in ${fieldLabel} ("${s.slice(0, 80)}")`, 2);
  }
  return cleaned;
}

export function sanitizeLabelKey(rawKey, fieldLabel = 'label key', warnings = null) {
  const rawStr = String(rawKey ?? '');
  if (/[\x00-\x1f\x7f%]/.test(rawStr)) {
    const msg = `aux-bridge: dangerous TeX primitive or invalid characters rejected in ${fieldLabel} ("${rawStr.slice(0, 80)}")`;
    if (Array.isArray(warnings)) {
      warnings.push(msg);
      return '';
    }
    throw makeAuxError(msg, 2);
  }
  const s = rawStr.trim();
  if (!s) return '';
  if (DANGEROUS_AUX_TEX_RE.test(s) || /[%\x00-\x1f\x7f{}#\\]/.test(s)) {
    const msg = `aux-bridge: dangerous TeX primitive or invalid characters rejected in ${fieldLabel} ("${s.slice(0, 80)}")`;
    if (Array.isArray(warnings)) {
      warnings.push(msg);
      return '';
    }
    throw makeAuxError(msg, 2);
  }
  return s;
}

function extractTopLevelBraceGroups(innerText) {
  const map = buildBraceCloseMap(innerText);
  const groups = [];
  let pos = 0;
  while (pos < innerText.length) {
    const ws = skipWs(innerText, pos);
    if (ws < innerText.length && innerText[ws] === '{' && map.braceEnd[ws] > ws) {
      groups.push(innerText.slice(ws + 1, map.braceEnd[ws] - 1));
      pos = map.braceEnd[ws];
    } else {
      break;
    }
  }
  return groups;
}

function normalizeNatbibOrPlainCiteToken(rawCiteBody) {
  const trimmed = String(rawCiteBody ?? '').trim();
  const groups = extractTopLevelBraceGroups(trimmed);
  if (groups.length >= 3) {
    // natbib 4-tuple: {{num}{year}{{shortAuthor}}{{fullAuthor}}}
    const g0 = groups[0].trim();
    const g1 = groups[1].trim();
    const g2 = groups[2].replace(/^[{}]+|[{}]+$/g, '').trim();
    if (g0 && g0 !== '0') return sanitizeAuxToken(g0, 'bibcite number');
    if (g2 && g1) return sanitizeAuxToken(`${g2}, ${g1}`, 'bibcite author-year');
  }
  if (groups.length === 1 && trimmed.startsWith('{') && trimmed.endsWith('}')) {
    return sanitizeAuxToken(groups[0], 'bibcite token');
  }
  return sanitizeAuxToken(trimmed, 'bibcite token');
}

/**
 * 1. `parseManuscriptAuxAndBbl({ auxFilePath, bblFilePath, maxAuxFiles = 64, boundaryDir })`
 * Deterministically parses `main.aux` (recursively following bounded `\@input{*.aux}` inside
 * `boundaryDir`) and optional `.bbl` fallback entries, rejecting dangerous TeX primitives with exitCode 2.
 */
export function parseManuscriptAuxAndBbl({
  auxFilePath,
  bblFilePath = null,
  maxAuxFiles = 64,
  boundaryDir = null,
} = {}) {
  if (!auxFilePath || typeof auxFilePath !== 'string' || !fs.existsSync(auxFilePath)) {
    throw makeAuxError(`parseManuscriptAuxAndBbl: auxFilePath not found ("${auxFilePath ?? ''}")`, 2);
  }
  const mainAuxAbs = path.resolve(auxFilePath);
  const rootBoundaryAbs = boundaryDir ? path.resolve(boundaryDir) : path.dirname(mainAuxAbs);
  const cap = Number.isInteger(maxAuxFiles) && maxAuxFiles > 0 ? maxAuxFiles : 64;

  const labelMap = new Map(); // key -> { key, num, page }
  const citeMap = new Map(); // key -> { key, citeToken }
  const visitedReal = new Set();
  const auxFilesParsed = [];

  const parseOneAux = (curAuxAbs) => {
    if (auxFilesParsed.length >= cap) return;
    if (!isInsideReal(rootBoundaryAbs, curAuxAbs)) {
      throw makeAuxError(`aux-bridge: child .aux path escapes manuscript directory ("${curAuxAbs}")`, 2);
    }
    let lst;
    try {
      lst = fs.lstatSync(curAuxAbs);
    } catch {
      return;
    }
    let realAux = curAuxAbs;
    if (lst.isSymbolicLink()) {
      try {
        realAux = fs.realpathSync.native ? fs.realpathSync.native(curAuxAbs) : fs.realpathSync(curAuxAbs);
      } catch {
        throw makeAuxError(`aux-bridge: dangling symbolic link in .aux include ("${curAuxAbs}")`, 2);
      }
      if (!isInsideReal(rootBoundaryAbs, realAux)) {
        throw makeAuxError(`aux-bridge: symbolic link .aux escapes manuscript directory ("${curAuxAbs}")`, 2);
      }
    }
    const visitKey = process.platform === 'win32' ? realAux.toLowerCase() : realAux;
    if (visitedReal.has(visitKey)) return;
    visitedReal.add(visitKey);
    auxFilesParsed.push(path.relative(rootBoundaryAbs, curAuxAbs).replace(/\\/g, '/') || path.basename(curAuxAbs));

    const stripped = stripTexCommentsLinear(fs.readFileSync(realAux, 'utf8'));
    const map = buildBraceCloseMap(stripped);
    const childAuxTargets = [];

    let i = 0;
    while (i < stripped.length) {
      if (stripped.charCodeAt(i) === 92) {
        if (stripped.startsWith('\\newlabel', i) && !/[A-Za-z@]/.test(stripped[i + 9] || '')) {
          const kOpen = skipWs(stripped, i + 9);
          if (stripped[kOpen] === '{' && map.braceEnd[kOpen] > kOpen) {
            const kEnd = map.braceEnd[kOpen];
            const vOpen = skipWs(stripped, kEnd);
            if (stripped[vOpen] === '{' && map.braceEnd[vOpen] > vOpen) {
              const vEnd = map.braceEnd[vOpen];
              const rawKey = stripped.slice(kOpen + 1, kEnd - 1).trim();
              const rawTuple = stripped.slice(vOpen + 1, vEnd - 1);
              // Skip internal cleveref @cref secondary keys and tocindent internal macros
              if (rawKey && !rawKey.endsWith('@cref') && !rawKey.startsWith('tocindent-')) {
                const key = sanitizeLabelKey(rawKey, '\\newlabel key');
                const groups = extractTopLevelBraceGroups(rawTuple);
                const rawNum = groups.length >= 1 ? groups[0] : rawTuple;
                const rawPage = groups.length >= 2 ? groups[1] : '1';
                const num = sanitizeAuxToken(rawNum, `\\newlabel{${key}} number`);
                const page = sanitizeAuxToken(rawPage, `\\newlabel{${key}} page`) || '1';
                labelMap.set(key, { key, num, page });
              }
              i = vEnd;
              continue;
            }
          }
        } else if (stripped.startsWith('\\bibcite', i) && !/[A-Za-z@]/.test(stripped[i + 8] || '')) {
          const kOpen = skipWs(stripped, i + 8);
          if (stripped[kOpen] === '{' && map.braceEnd[kOpen] > kOpen) {
            const kEnd = map.braceEnd[kOpen];
            const vOpen = skipWs(stripped, kEnd);
            if (stripped[vOpen] === '{' && map.braceEnd[vOpen] > vOpen) {
              const vEnd = map.braceEnd[vOpen];
              const key = sanitizeLabelKey(stripped.slice(kOpen + 1, kEnd - 1), '\\bibcite key');
              const citeToken = normalizeNatbibOrPlainCiteToken(stripped.slice(vOpen + 1, vEnd - 1));
              if (key && citeToken) {
                citeMap.set(key, { key, citeToken });
              }
              i = vEnd;
              continue;
            }
          }
        } else if (stripped.startsWith('\\@input', i) && !/[A-Za-z@]/.test(stripped[i + 7] || '')) {
          const fOpen = skipWs(stripped, i + 7);
          if (stripped[fOpen] === '{' && map.braceEnd[fOpen] > fOpen) {
            const fEnd = map.braceEnd[fOpen];
            const relChild = stripped.slice(fOpen + 1, fEnd - 1).trim();
            if (relChild) {
              if (
                relChild.includes('\0') ||
                DANGEROUS_AUX_TEX_RE.test(relChild) ||
                /[\x00-\x1f\x7f%]/.test(relChild) ||
                path.isAbsolute(relChild) ||
                /^[A-Za-z]:/.test(relChild)
              ) {
                throw makeAuxError(`aux-bridge: unsafe \\@input path "${relChild}" in .aux`, 2);
              }
              const childAbs = path.resolve(path.dirname(curAuxAbs), relChild);
              if (!isInsideReal(rootBoundaryAbs, childAbs)) {
                throw makeAuxError(`aux-bridge: \\@input{"${relChild}"} escapes manuscript root`, 2);
              }
              childAuxTargets.push(childAbs);
            }
            i = fEnd;
            continue;
          }
        }
      }
      i++;
    }

    for (const childAbs of childAuxTargets) {
      if (fs.existsSync(childAbs)) parseOneAux(childAbs);
    }
  };

  parseOneAux(mainAuxAbs);

  // Optional .bbl fallback for bibliography entries not yet registered via \bibcite
  let bblParsed = false;
  const effectiveBbl =
    bblFilePath && fs.existsSync(bblFilePath)
      ? path.resolve(bblFilePath)
      : (() => {
          const sibling = mainAuxAbs.replace(/\.aux$/i, '.bbl');
          return sibling !== mainAuxAbs && fs.existsSync(sibling) ? sibling : null;
        })();

  if (effectiveBbl && isInsideReal(rootBoundaryAbs, effectiveBbl)) {
    let lstBbl = null;
    try {
      lstBbl = fs.lstatSync(effectiveBbl);
    } catch {
      lstBbl = null;
    }
    if (lstBbl && lstBbl.isFile() && !lstBbl.isSymbolicLink()) {
      bblParsed = true;
      const strippedBbl = stripTexCommentsLinear(fs.readFileSync(effectiveBbl, 'utf8'));
      const bMap = buildBraceCloseMap(strippedBbl);
      let seqNum = 0;
      let bi = 0;
      while (bi < strippedBbl.length) {
        const idx = strippedBbl.indexOf('\\bibitem', bi);
        if (idx < 0) break;
        const afterBib = idx + 8;
        if (/[A-Za-z@]/.test(strippedBbl[afterBib] || '')) {
          bi = afterBib;
          continue;
        }
        seqNum++;
        let pos = skipWs(strippedBbl, afterBib);
        let optLabel = '';
        if (strippedBbl[pos] === '[' && bMap.bracketEnd[pos] > pos) {
          optLabel = strippedBbl.slice(pos + 1, bMap.bracketEnd[pos] - 1).trim();
          pos = skipWs(strippedBbl, bMap.bracketEnd[pos]);
        }
        if (strippedBbl[pos] === '{' && bMap.braceEnd[pos] > pos) {
          const key = sanitizeLabelKey(strippedBbl.slice(pos + 1, bMap.braceEnd[pos] - 1), '\\bibitem key');
          if (key && !citeMap.has(key)) {
            const cleanedOpt = optLabel ? sanitizeAuxToken(optLabel.replace(/\((\d{4})\)/, ', $1'), '\\bibitem label') : '';
            const token = cleanedOpt && !cleanedOpt.includes('{') && cleanedOpt.length <= 32 ? cleanedOpt : String(seqNum);
            citeMap.set(key, { key, citeToken: token });
          }
          bi = bMap.braceEnd[pos];
        } else {
          bi = afterBib;
        }
      }
    }
  }

  return {
    labels: [...labelMap.values()],
    citations: [...citeMap.values()],
    auxFilesParsed,
    bblParsed,
  };
}

function normalizeLabelsList(labels) {
  if (!labels) return [];
  if (Array.isArray(labels)) return labels;
  if (labels instanceof Map) {
    return [...labels.entries()].map(([k, v]) =>
      typeof v === 'object' && v !== null ? { key: k, num: v.num ?? '', page: v.page ?? '1' } : { key: k, num: String(v), page: '1' }
    );
  }
  if (typeof labels === 'object') {
    return Object.entries(labels).map(([k, v]) =>
      typeof v === 'object' && v !== null ? { key: k, num: v.num ?? '', page: v.page ?? '1' } : { key: k, num: String(v), page: '1' }
    );
  }
  return [];
}

function normalizeCitationsList(citations) {
  if (!citations) return [];
  if (Array.isArray(citations)) return citations;
  if (citations instanceof Map) {
    return [...citations.entries()].map(([k, v]) => ({
      key: k,
      citeToken: typeof v === 'object' && v !== null ? v.citeToken ?? v.num ?? v.label ?? '' : String(v),
    }));
  }
  if (typeof citations === 'object') {
    return Object.entries(citations).map(([k, v]) => ({
      key: k,
      citeToken: typeof v === 'object' && v !== null ? v.citeToken ?? v.num ?? v.label ?? '' : String(v),
    }));
  }
  return [];
}

/**
 * 2. `renderHyperrefSafeAuxBridgeTex({ labels, citations, sourceLabel })`
 * Renders hyperref-compatible 5-tuple `\newlabel{key}{{num}{page}{}{}{}}` and `\bibcite{key}{num}`
 * wrapped in `\@ifundefined` guards plus `\providecommand{\citep}/\citet` natbib shims.
 */
export function renderHyperrefSafeAuxBridgeTex({
  labels = [],
  citations = [],
  sourceLabel = 'main.aux',
} = {}) {
  const safeSource = String(sourceLabel || 'main.aux').replace(/[\r\n%]/g, ' ').trim();
  const normLabels = normalizeLabelsList(labels);
  const normCites = normalizeCitationsList(citations);

  const lines = [
    '%% =====================================================================',
    `%% Auto-generated manuscript .aux/.bbl bridge (source: ${safeSource})`,
    '%% Hyperref-safe 5-tuple labels with empty anchor slots to prevent dead links',
    '%% =====================================================================',
    '\\providecommand{\\citep}[2][]{\\if\\relax\\detokenize{#1}\\relax\\cite{#2}\\else\\cite[#1]{#2}\\fi}',
    '\\providecommand{\\citet}[2][]{\\if\\relax\\detokenize{#1}\\relax\\cite{#2}\\else\\cite[#1]{#2}\\fi}',
    '\\providecommand{\\citealp}[2][]{\\if\\relax\\detokenize{#1}\\relax\\cite{#2}\\else\\cite[#1]{#2}\\fi}',
    '\\makeatletter',
  ];

  for (const item of normLabels) {
    const key = sanitizeLabelKey(item?.key, 'label key');
    if (!key) continue;
    const num = sanitizeAuxToken(item?.num ?? '', `label "${key}" num`);
    const page = sanitizeAuxToken(item?.page ?? '1', `label "${key}" page`) || '1';
    lines.push(`\\@ifundefined{r@${key}}{\\newlabel{${key}}{{${num}}{${page}}{}{}{}}}{}`);
  }

  for (const item of normCites) {
    const key = sanitizeLabelKey(item?.key, 'citation key');
    if (!key) continue;
    const tok = sanitizeAuxToken(item?.citeToken ?? item?.num ?? item?.label ?? '', `citation "${key}" token`);
    if (!tok) continue;
    lines.push(`\\@ifundefined{b@${key}}{\\bibcite{${key}}{${tok}}}{}`);
  }

  lines.push('\\makeatother', '');
  return lines.join('\n');
}

/**
 * 3. `buildManuscriptAuxBridge({ manuscriptDir, mainTexRel, companionTargets })`
 * High-level builder that inspects `manuscriptDir` for `main.aux`/`.bbl` (and optional companion
 * `.aux` files), returning `{ ok, auxFound, labels, citations, auxFilesParsed, texContent, warnings }`.
 */
export function buildManuscriptAuxBridge({
  manuscriptDir,
  mainTexRel = 'main.tex',
  companionTargets = [],
} = {}) {
  if (!manuscriptDir || !fs.existsSync(manuscriptDir)) {
    throw makeAuxError(`buildManuscriptAuxBridge: manuscriptDir not found ("${manuscriptDir ?? ''}")`, 2);
  }
  const dirAbs = path.resolve(manuscriptDir);
  const relNorm = String(mainTexRel || 'main.tex').replace(/\\/g, '/').replace(/^\.\//, '');
  const mainStemRel = relNorm.replace(/\.tex$/i, '');

  const auxCandidates = [
    path.join(dirAbs, ...`${mainStemRel}.aux`.split('/')),
    path.join(dirAbs, `${path.posix.basename(mainStemRel)}.aux`),
    path.join(dirAbs, 'main.aux'),
  ];

  let foundMainAux = null;
  for (const cand of auxCandidates) {
    if (fs.existsSync(cand) && fs.statSync(cand).isFile()) {
      foundMainAux = cand;
      break;
    }
  }

  if (!foundMainAux) {
    return {
      ok: true,
      auxFound: false,
      labels: [],
      citations: [],
      auxFilesParsed: [],
      texContent: renderHyperrefSafeAuxBridgeTex({
        labels: [],
        citations: [],
        sourceLabel: `${path.posix.basename(mainStemRel)}.aux (pending compile)`,
      }),
      warnings: [`Manuscript .aux not found in "${dirAbs}"; generated safe no-op bridge placeholder`],
    };
  }

  const mainBblCand = foundMainAux.replace(/\.aux$/i, '.bbl');
  const primary = parseManuscriptAuxAndBbl({
    auxFilePath: foundMainAux,
    bblFilePath: fs.existsSync(mainBblCand) ? mainBblCand : null,
    boundaryDir: dirAbs,
  });

  const mergedLabels = new Map(primary.labels.map((l) => [l.key, l]));
  const mergedCites = new Map(primary.citations.map((c) => [c.key, c]));
  const allAuxParsed = [...primary.auxFilesParsed];

  for (const compRel of Array.isArray(companionTargets) ? companionTargets : []) {
    if (typeof compRel !== 'string' || !compRel.trim()) continue;
    const cleanComp = compRel.trim().replace(/\\/g, '/').replace(/^\.\//, '');
    if (cleanComp.includes('..') || path.isAbsolute(cleanComp)) continue;
    const compAuxAbs = path.join(dirAbs, ...cleanComp.replace(/\.tex$/i, '.aux').split('/'));
    if (!isInsideReal(dirAbs, compAuxAbs) || !fs.existsSync(compAuxAbs)) continue;
    const compBblAbs = compAuxAbs.replace(/\.aux$/i, '.bbl');
    const compRes = parseManuscriptAuxAndBbl({
      auxFilePath: compAuxAbs,
      bblFilePath: fs.existsSync(compBblAbs) ? compBblAbs : null,
      boundaryDir: dirAbs,
    });
    for (const l of compRes.labels) {
      if (!mergedLabels.has(l.key)) mergedLabels.set(l.key, l);
    }
    for (const c of compRes.citations) {
      if (!mergedCites.has(c.key)) mergedCites.set(c.key, c);
    }
    for (const ap of compRes.auxFilesParsed) {
      if (!allAuxParsed.includes(ap)) allAuxParsed.push(ap);
    }
  }

  const labels = [...mergedLabels.values()];
  const citations = [...mergedCites.values()];
  const sourceLabel = path.relative(dirAbs, foundMainAux).replace(/\\/g, '/') || path.basename(foundMainAux);

  return {
    ok: true,
    auxFound: true,
    labels,
    citations,
    auxFilesParsed: allAuxParsed,
    texContent: renderHyperrefSafeAuxBridgeTex({ labels, citations, sourceLabel }),
    warnings: [],
  };
}

function assertNoSymlinkAlongExistingTarget(destAbs) {
  const resolved = path.resolve(destAbs);
  const parsed = path.parse(resolved);
  let cur = parsed.root;
  const rest = resolved.slice(parsed.root.length).split(/[\\/]+/).filter(Boolean);
  for (const seg of rest) {
    cur = path.join(cur, seg);
    let lst = null;
    try {
      lst = fs.lstatSync(cur);
    } catch {
      break;
    }
    if (lst && lst.isSymbolicLink()) {
      throw makeAuxError(`stage-deliverable: symbolic link or NTFS junction in output path rejected ("${cur}")`, 2);
    }
  }
}

function shouldSimulatePdfLock(simulateLockForTest, relTarget, destPdfPath) {
  if (!simulateLockForTest) return null;
  if (simulateLockForTest === true) return 'EBUSY';
  if (typeof simulateLockForTest === 'string') {
    const upper = simulateLockForTest.trim().toUpperCase();
    if (LOCK_ERR_CODES.has(upper)) return upper;
    const normRel = String(relTarget || '').replace(/\\/g, '/');
    const base = path.basename(destPdfPath);
    if (simulateLockForTest === normRel || simulateLockForTest === base) return 'EBUSY';
    return null;
  }
  if (Array.isArray(simulateLockForTest) || simulateLockForTest instanceof Set) {
    const list = [...simulateLockForTest].map((x) => String(x).replace(/\\/g, '/'));
    const normRel = String(relTarget || '').replace(/\\/g, '/');
    const base = path.basename(destPdfPath);
    if (list.includes('*') || list.includes(normRel) || list.includes(base) || list.some((p) => normRel.endsWith(`/${p}`))) {
      return 'EBUSY';
    }
  }
  return null;
}

/**
 * 4. `copyOrWritePdfWithLockFallback({ srcPdfPath, pdfBuffer, destPdfPath, relTarget, assertSafeWrite, simulateLockForTest })`
 * Enforces CSO L2 `assertSafeWrite` BEFORE touching disk (symlinks/junctions still throw exitCode 2),
 * then writes `destPdfPath` or seamlessly falls back to `<stem>.latest.pdf` on Windows PDF reader locks (`EBUSY`/`EPERM`/`EACCES`).
 */
export function copyOrWritePdfWithLockFallback({
  srcPdfPath = null,
  pdfBuffer = null,
  destPdfPath,
  relTarget = '',
  assertSafeWrite = null,
  simulateLockForTest = false,
} = {}) {
  if (!destPdfPath || typeof destPdfPath !== 'string') {
    throw makeAuxError('copyOrWritePdfWithLockFallback: destPdfPath is required', 2);
  }
  const destAbs = path.resolve(destPdfPath);

  // Step 1: Always run CSO L2 safety guard first so symlinks/junctions throw exitCode 2 immediately!
  if (typeof assertSafeWrite === 'function') {
    assertSafeWrite(destAbs);
  } else {
    assertNoSymlinkAlongExistingTarget(destAbs);
  }

  const buf = Buffer.isBuffer(pdfBuffer)
    ? pdfBuffer
    : srcPdfPath
      ? fs.readFileSync(srcPdfPath)
      : null;
  if (!buf) {
    throw makeAuxError('copyOrWritePdfWithLockFallback: either pdfBuffer or srcPdfPath is required', 2);
  }

  fs.mkdirSync(path.dirname(destAbs), { recursive: true });
  const targetRelPosix = String(relTarget || path.basename(destAbs)).replace(/\\/g, '/');
  const simulatedCode = shouldSimulatePdfLock(simulateLockForTest, targetRelPosix, destAbs);

  try {
    if (simulatedCode) {
      const simErr = new Error(`Simulated PDF reader file handle lock (${simulatedCode}) on "${targetRelPosix}"`);
      simErr.code = simulatedCode;
      throw simErr;
    }
    fs.writeFileSync(destAbs, buf);
    return {
      ok: true,
      locked: false,
      writtenPath: destAbs,
      writtenRel: targetRelPosix,
      lockedEntry: null,
    };
  } catch (err) {
    const code = String(err?.code || '');
    const isReaderLock = LOCK_ERR_CODES.has(code) && (Boolean(simulatedCode) || fs.existsSync(destAbs));
    if (!isReaderLock) {
      throw err;
    }

    const fallbackAbs = `${destAbs.replace(/\.pdf$/i, '')}.latest.pdf`;
    const fallbackRelPosix = `${targetRelPosix.replace(/\.pdf$/i, '')}.latest.pdf`;
    if (typeof assertSafeWrite === 'function') {
      assertSafeWrite(fallbackAbs);
    } else {
      assertNoSymlinkAlongExistingTarget(fallbackAbs);
    }
    fs.writeFileSync(fallbackAbs, buf);

    const targetRelWin = targetRelPosix.replace(/\//g, '\\');
    const fallbackRelWin = fallbackRelPosix.replace(/\//g, '\\');
    const lockedEntry = {
      targetRel: targetRelPosix,
      fallbackRel: fallbackRelPosix,
      errorCode: code,
      overwriteCommandWin32: `Move-Item -Force "${fallbackRelWin}" "${targetRelWin}"`,
      overwriteCommandPosix: `mv -f "${fallbackRelPosix}" "${targetRelPosix}"`,
    };

    return {
      ok: true,
      locked: true,
      writtenPath: fallbackAbs,
      writtenRel: fallbackRelPosix,
      lockedEntry,
    };
  }
}

/**
 * 5. `renderLockedPdfRecoveryBanner(lockedFiles, platform)`
 * Renders a top-of-file GitHub-style `> [!WARNING]` recovery banner with one-click overwrite commands.
 */
export function renderLockedPdfRecoveryBanner(lockedFiles, platform = process.platform) {
  if (!Array.isArray(lockedFiles) || lockedFiles.length === 0) return '';
  const isWin = platform === 'win32';
  const lines = [
    '> [!WARNING]',
    `> **检测到 ${lockedFiles.length} 个目标 PDF 正被本地阅读器占用锁定（已无损写入 \`.latest.pdf\` 旁路最新成品，全套源码 100% 正常更新）**：`,
  ];
  for (const lf of lockedFiles) {
    if (!lf || typeof lf !== 'object') continue;
    lines.push(`> - \`${lf.targetRel}\`（错误码：\`${lf.errorCode || 'EBUSY'}\`）→ 最新编译版已保存为 \`${lf.fallbackRel}\``);
  }
  lines.push('> **关闭 PDF 阅读器后执行以下一键覆盖命令即可恢复主文件名**：');
  for (const lf of lockedFiles) {
    if (!lf || typeof lf !== 'object') continue;
    const primaryCmd = isWin ? lf.overwriteCommandWin32 : lf.overwriteCommandPosix;
    const secondaryCmd = isWin ? lf.overwriteCommandPosix : lf.overwriteCommandWin32;
    if (primaryCmd) lines.push(`> - \`${primaryCmd}\``);
    if (secondaryCmd && secondaryCmd !== primaryCmd) lines.push(`>   *(POSIX/Cross-shell)*: \`${secondaryCmd}\``);
  }
  return `${lines.join('\n')}\n\n`;
}
