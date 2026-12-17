/**
 * High-cohesion, zero-circular-dependency O(N) prose, caption, table, and response-letter
 * cleanliness lint submodule for accept-paper-swarm v1.6.0.
 *
 * All scanners run strictly in linear O(N) time (< 100 ms on 60KB single-line adversarial inputs)
 * using precomputed single-pass delimiter match maps (Int32Array) with zero backtracking regexes.
 */

const PROSE_MASK_ENVS = Object.freeze([
  'equation', 'equation*', 'align', 'align*', 'gather', 'gather*', 'multline', 'multline*',
  'eqnarray', 'eqnarray*', 'displaymath', 'flalign', 'flalign*', 'alignat', 'alignat*',
  'verbatim', 'lstlisting', 'minted', 'algorithm', 'algorithm*', 'algorithmic', 'algorithm2e',
  'tabular', 'tabular*', 'tabularx', 'longtable', 'array', 'tblr',
]);

const CODE_ONLY_ENVS = Object.freeze(['verbatim', 'lstlisting', 'minted']);

const MATH_ONLY_ENVS = Object.freeze([
  'equation', 'equation*', 'align', 'align*', 'gather', 'gather*', 'multline', 'multline*',
  'eqnarray', 'eqnarray*', 'displaymath', 'flalign', 'flalign*', 'alignat', 'alignat*',
]);

const META_AND_REF_COMMANDS = new Set([
  'documentclass', 'usepackage', 'RequirePackage', 'DeclareMathOperator',
  'bibliographystyle', 'bibliography', 'addbibresource',
  'input', 'include', 'subfile', 'includegraphics',
  'captionsetup', 'hypersetup', 'geometry', 'setcounter', 'setlength', 'addtolength',
  'vspace', 'hspace',
  'section', 'subsection', 'subsubsection', 'paragraph', 'subparagraph', 'chapter', 'part',
  'title', 'subtitle', 'author', 'affiliation', 'institute', 'institution', 'address', 'email', 'thanks', 'keywords',
  'texttt', 'ref', 'eqref', 'cref', 'Cref', 'autoref', 'pageref', 'nameref', 'subref',
  'label', 'url', 'nolinkurl', 'path',
]);

const CITE_COMMANDS = new Set([
  'cite', 'citep', 'citet', 'citealp', 'citealt', 'citeauthor', 'citeyear',
  'parencite', 'textcite', 'autocite', 'supercite', 'cites', 'footcite', 'nocite',
]);

const MACRO_DEF_COMMANDS = new Set([
  'newcommand', 'renewcommand', 'providecommand', 'DeclareRobustCommand',
]);

const TWO_BRACE_META_COMMANDS = new Set([
  'href', 'crefrange', 'Crefrange',
]);

const ALLOWED_PROSE_SLASH_TOKENS = new Set([
  'and/or',
  'i/o',
  'w/t/l',
  'w/d/l',
  'win/tie/loss',
  'win/draw/loss',
  'tcp/ip',
  'udp/ip',
  'ci/cd',
  'dc/dc',
  'ac/dc',
  'dc/ac',
  'train/val',
  'train/test',
  'val/test',
  'train/validation',
  'validation/test',
  'train/val/test',
  'train/validation/test',
  'true/false',
  'yes/no',
  'on/off',
]);

const CROSS_REF_PREFIX_RE =
  /\b(?:Eqs?\.?|Equations?|Figs?\.?|Figures?|Tabs?\.?|Tables?|Secs?\.?|Sections?|Algs?\.?|Algorithms?|Theorems?|Thms?\.?|Lemmas?|Propositions?|Corollaries|Appendix|Appendices|Steps?|Cases?|Items?|Panels?|Subfigures?|Stages?|Waves?|Phases?|Rules?|Parts?)(?:[ \t~]+\d+(?:\.\d+)*)?[ \t~]*$/i;

const STANDALONE_ELLIPSIS_LINE_RE =
  /^[ \t]*(?:\\ldots(?![A-Za-z@])|\\dots(?![A-Za-z@])|\[[ \t]*(?:\\ldots(?![A-Za-z@])|\\dots(?![A-Za-z@])|\.\.\.|\u2026)[ \t]*\]|\.\.\.|\u2026)[ \t]*$/;

const INLINE_ELLIPSIS_RE =
  /\\(?:ldots|dots|cdots)(?![A-Za-z@])|\[[ \t]*(?:\\ldots(?![A-Za-z@])|\\dots(?![A-Za-z@])|\.\.\.|\u2026)[ \t]*\]|(?<!\.)\.\.\.(?!\.)|\u2026/;

function isPlainObject(v) {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

function escapeRe(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function stripTexCommentsLinear(text) {
  const raw = String(text || '');
  if (!raw.includes('%') && !raw.includes('\r')) return raw;
  const lines = raw.replace(/\r\n?/g, '\n').split('\n');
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

function buildLineIndex(text) {
  const starts = [0];
  for (let i = 0; i < text.length; i++) {
    if (text.charCodeAt(i) === 10) starts.push(i + 1);
  }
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

/**
 * Single-pass O(N) delimiter match table for `{...}`, `[...]`, and `(...)`.
 * Stores the exclusive end index (`closeIdx + 1`) at each opening index, or `-1` if unclosed.
 */
function buildDelimiterMatchMap(text) {
  const n = text.length;
  const braceEnd = new Int32Array(n).fill(-1);
  const bracketEnd = new Int32Array(n).fill(-1);
  const parenEnd = new Int32Array(n).fill(-1);
  const braceStack = [];
  const bracketStack = [];
  const parenStack = [];

  for (let i = 0; i < n; i++) {
    const ch = text.charCodeAt(i);
    if (ch === 92) {
      i++;
      continue;
    }
    if (ch === 123) braceStack.push(i);
    else if (ch === 125) {
      if (braceStack.length > 0) braceEnd[braceStack.pop()] = i + 1;
    } else if (ch === 91) bracketStack.push(i);
    else if (ch === 93) {
      if (bracketStack.length > 0) bracketEnd[bracketStack.pop()] = i + 1;
    } else if (ch === 40) parenStack.push(i);
    else if (ch === 41) {
      if (parenStack.length > 0) parenEnd[parenStack.pop()] = i + 1;
    }
  }
  return { braceEnd, bracketEnd, parenEnd };
}

let cachedPreparedDoc = null;

function prepareStrippedTexDoc(rawTex) {
  const raw = String(rawTex || '');
  if (cachedPreparedDoc && cachedPreparedDoc.raw === raw) {
    return cachedPreparedDoc;
  }
  const stripped = stripTexCommentsLinear(raw);
  const lineOf = buildLineIndex(stripped);
  const delimMap = buildDelimiterMatchMap(stripped);
  cachedPreparedDoc = { raw, stripped, lineOf, delimMap };
  return cachedPreparedDoc;
}

function applyBlankRangesLinear(text, ranges) {
  if (!ranges || ranges.length === 0) return text;
  const n = text.length;
  const clamped = [];
  for (let r = 0; r < ranges.length; r++) {
    const s = Math.max(0, ranges[r][0]);
    const e = Math.min(n, ranges[r][1]);
    if (s < e) clamped.push([s, e]);
  }
  if (clamped.length === 0) return text;
  clamped.sort((a, b) => a[0] - b[0]);
  const parts = [];
  let cur = 0;
  let rs = clamped[0][0];
  let re = clamped[0][1];
  for (let i = 1; i < clamped.length; i++) {
    const [ns, ne] = clamped[i];
    if (ns <= re) {
      if (ne > re) re = ne;
    } else {
      if (cur < rs) parts.push(text.slice(cur, rs));
      parts.push(text.slice(rs, re).replace(/[^\n]+/g, (m) => ' '.repeat(m.length)));
      cur = re;
      rs = ns;
      re = ne;
    }
  }
  if (cur < rs) parts.push(text.slice(cur, rs));
  parts.push(text.slice(rs, re).replace(/[^\n]+/g, (m) => ' '.repeat(m.length)));
  if (re < n) parts.push(text.slice(re));
  return parts.join('');
}

function skipInlineSpaces(text, pos) {
  let k = pos;
  while (k < text.length && (text[k] === ' ' || text[k] === '\t')) k++;
  return k;
}

function skipSpacesWithAtMostOneNewline(text, pos) {
  let k = skipInlineSpaces(text, pos);
  if (k < text.length && text[k] === '\n') {
    const afterNl = skipInlineSpaces(text, k + 1);
    if (afterNl < text.length && text[afterNl] !== '\n') k = afterNl;
  }
  return k;
}

function skipOptionalBracketsO1(text, pos, bracketEnd, maxOpt = 2) {
  let cur = pos;
  for (let c = 0; c < maxOpt; c++) {
    const ws = skipSpacesWithAtMostOneNewline(text, cur);
    if (ws < text.length && text[ws] === '[' && bracketEnd[ws] > ws) {
      cur = bracketEnd[ws];
    } else {
      break;
    }
  }
  return cur;
}

/**
 * Linear O(N) environment collector that records unclosed environment tags so 60KB of
 * repeated unclosed `\begin{tabular}` tags never triggers O(N^2) `indexOf` scans.
 */
function collectEnvironmentRangesLinear(text, envNames) {
  const ranges = [];
  const envSet = new Set(envNames);
  const unclosedEnvs = new Set();
  const n = text.length;
  let cursor = 0;
  while (cursor < n) {
    const bIdx = text.indexOf('\\begin{', cursor);
    if (bIdx < 0) break;
    const closeBrace = text.indexOf('}', bIdx + 7);
    if (closeBrace < 0 || closeBrace - (bIdx + 7) > 32) {
      cursor = bIdx + 7;
      continue;
    }
    const env = text.slice(bIdx + 7, closeBrace);
    if (!envSet.has(env) || unclosedEnvs.has(env)) {
      cursor = closeBrace + 1;
      continue;
    }
    const endTag = `\\end{${env}}`;
    const endIdx = text.indexOf(endTag, closeBrace + 1);
    if (endIdx < 0) {
      unclosedEnvs.add(env);
      cursor = closeBrace + 1;
      continue;
    }
    const stop = endIdx + endTag.length;
    ranges.push([bIdx, stop]);
    cursor = stop;
  }
  return ranges;
}

/**
 * Single-pass linear math & verb range collector (`$$...$$`, `$...$`, `\[...\]`, `\(...\)`, `\verb|...|`).
 */
function collectMathAndVerbRangesLinear(text) {
  const ranges = [];
  const n = text.length;
  let i = 0;
  let unclosedDisplayBracket = false;
  let unclosedDisplayDollar = false;

  while (i < n) {
    const ch = text.charCodeAt(i);
    if (ch === 92) {
      const nxt = i + 1 < n ? text[i + 1] : '';
      if (nxt === '[' && !unclosedDisplayBracket) {
        const close = text.indexOf('\\]', i + 2);
        if (close >= 0) {
          ranges.push([i, close + 2]);
          i = close + 2;
          continue;
        }
        unclosedDisplayBracket = true;
        i += 2;
        continue;
      }
      if (nxt === '(') {
        const nl = text.indexOf('\n', i + 2);
        const limit = nl >= 0 ? nl : n;
        const close = text.indexOf('\\)', i + 2);
        if (close >= 0 && close < limit) {
          ranges.push([i, close + 2]);
          i = close + 2;
          continue;
        }
        i += 2;
        continue;
      }
      if (text.startsWith('\\verb', i) && !/[A-Za-z@]/.test(text[i + 5] || '') || (text.startsWith('\\verb*', i) && !/[A-Za-z@]/.test(text[i + 6] || ''))) {
        const dPos = text[i + 5] === '*' ? i + 6 : i + 5;
        const delim = text[dPos];
        if (delim && delim !== '\n' && !/\s/.test(delim)) {
          const nl = text.indexOf('\n', dPos + 1);
          const limit = nl >= 0 ? nl : n;
          const endD = text.indexOf(delim, dPos + 1);
          if (endD > dPos && endD < limit) {
            ranges.push([i, endD + 1]);
            i = endD + 1;
            continue;
          }
        }
      }
      i += 2;
      continue;
    }
    if (ch === 36) {
      if (text[i + 1] === '$') {
        if (!unclosedDisplayDollar) {
          const close = text.indexOf('$$', i + 2);
          if (close >= 0) {
            ranges.push([i, close + 2]);
            i = close + 2;
            continue;
          }
          unclosedDisplayDollar = true;
        }
        i += 2;
        continue;
      }
      // Inline $...$ on single line (or across at most 1 newline in prose)
      let k = i + 1;
      let newlines = 0;
      let foundClose = -1;
      while (k < n) {
        const c2 = text.charCodeAt(k);
        if (c2 === 92) {
          k += 2;
          continue;
        }
        if (c2 === 10) {
          newlines++;
          if (newlines > 1 || (k + 1 < n && text.charCodeAt(k + 1) === 10)) break;
        } else if (c2 === 36) {
          foundClose = k + 1;
          break;
        }
        k++;
      }
      if (foundClose > i + 1) {
        ranges.push([i, foundClose]);
        i = foundClose;
        continue;
      }
    }
    i++;
  }
  return ranges;
}

function maskAuthorChecksAndDefsLinear(strippedTex, delimMap) {
  if (!strippedTex.includes('\\authorcheck')) return strippedTex;
  const ranges = [];
  const n = strippedTex.length;
  let i = 0;
  while (i < n) {
    if (strippedTex.charCodeAt(i) === 92 && i + 1 < n && /[A-Za-z@]/.test(strippedTex[i + 1])) {
      let j = i + 2;
      while (j < n && /[A-Za-z@]/.test(strippedTex[j])) j++;
      const cmd = strippedTex.slice(i + 1, j);
      if ( strippedTex[j] === '*' ) j++;
      if (cmd === 'authorcheck') {
        const ws = skipInlineSpaces(strippedTex, j);
        if (strippedTex[ws] === '{' && delimMap.braceEnd[ws] > ws) {
          ranges.push([i, delimMap.braceEnd[ws]]);
          i = delimMap.braceEnd[ws];
          continue;
        }
      } else if (MACRO_DEF_COMMANDS.has(cmd)) {
        const ws1 = skipInlineSpaces(strippedTex, j);
        let afterName = ws1;
        let targetMacro = '';
        if (strippedTex[ws1] === '{' && delimMap.braceEnd[ws1] > ws1) {
          targetMacro = strippedTex.slice(ws1 + 1, delimMap.braceEnd[ws1] - 1).trim();
          afterName = delimMap.braceEnd[ws1];
        } else if (strippedTex[ws1] === '\\') {
          let mEnd = ws1 + 1;
          while (mEnd < n && /[A-Za-z@]/.test(strippedTex[mEnd])) mEnd++;
          targetMacro = strippedTex.slice(ws1, mEnd);
          afterName = mEnd;
        }
        if (targetMacro === '\\authorcheck') {
          const afterOpts = skipOptionalBracketsO1(strippedTex, afterName, delimMap.bracketEnd, 2);
          const wsBody = skipSpacesWithAtMostOneNewline(strippedTex, afterOpts);
          if (strippedTex[wsBody] === '{' && delimMap.braceEnd[wsBody] > wsBody) {
            ranges.push([i, delimMap.braceEnd[wsBody]]);
            i = delimMap.braceEnd[wsBody];
            continue;
          }
        }
      }
      i = j;
      continue;
    }
    i++;
  }
  return applyBlankRangesLinear(strippedTex, ranges);
}

/**
 * Builds an O(N) narrative prose view for v1.6.0 M3/M4 checks (masks preamble, math, code,
 * tables, captions, headings, citations, references, labels, URLs, and macro definitions).
 */
function buildProseViewV160Linear(maskedTex, delimMap) {
  const ranges = [];
  const n = maskedTex.length;

  const beginDoc = maskedTex.indexOf('\\begin{document}');
  if (beginDoc >= 0) ranges.push([0, beginDoc + 16]);
  const endDoc = maskedTex.indexOf('\\end{document}');
  if (endDoc >= 0) ranges.push([endDoc, n]);

  ranges.push(...collectEnvironmentRangesLinear(maskedTex, PROSE_MASK_ENVS));
  ranges.push(...collectMathAndVerbRangesLinear(maskedTex));

  let i = 0;
  while (i < n) {
    if (maskedTex.charCodeAt(i) === 92 && i + 1 < n && /[A-Za-z@]/.test(maskedTex[i + 1])) {
      let j = i + 2;
      while (j < n && /[A-Za-z@]/.test(maskedTex[j])) j++;
      const cmd = maskedTex.slice(i + 1, j);
      const afterCmd = maskedTex[j] === '*' ? j + 1 : j;

      if (cmd === 'caption' || META_AND_REF_COMMANDS.has(cmd) || CITE_COMMANDS.has(cmd)) {
        const afterOpt = skipOptionalBracketsO1(maskedTex, afterCmd, delimMap.bracketEnd, 2);
        const ws = skipSpacesWithAtMostOneNewline(maskedTex, afterOpt);
        if (ws < n && maskedTex[ws] === '{' && delimMap.braceEnd[ws] > ws) {
          ranges.push([i, delimMap.braceEnd[ws]]);
          i = delimMap.braceEnd[ws];
          continue;
        }
      } else if (MACRO_DEF_COMMANDS.has(cmd)) {
        let cur = skipInlineSpaces(maskedTex, afterCmd);
        if (maskedTex[cur] === '{' && delimMap.braceEnd[cur] > cur) {
          cur = delimMap.braceEnd[cur];
        } else if (maskedTex[cur] === '\\') {
          cur++;
          while (cur < n && /[A-Za-z@]/.test(maskedTex[cur])) cur++;
        }
        cur = skipOptionalBracketsO1(maskedTex, cur, delimMap.bracketEnd, 2);
        const wsB = skipSpacesWithAtMostOneNewline(maskedTex, cur);
        if (wsB < n && maskedTex[wsB] === '{' && delimMap.braceEnd[wsB] > wsB) {
          ranges.push([i, delimMap.braceEnd[wsB]]);
          i = delimMap.braceEnd[wsB];
          continue;
        }
      } else if (TWO_BRACE_META_COMMANDS.has(cmd)) {
        let cur = skipOptionalBracketsO1(maskedTex, afterCmd, delimMap.bracketEnd, 1);
        let lastEnd = cur;
        for (let b = 0; b < 2; b++) {
          const ws = skipSpacesWithAtMostOneNewline(maskedTex, cur);
          if (ws < n && maskedTex[ws] === '{' && delimMap.braceEnd[ws] > ws) {
            cur = delimMap.braceEnd[ws];
            lastEnd = cur;
          } else break;
        }
        if (lastEnd > afterCmd) {
          ranges.push([i, lastEnd]);
          i = lastEnd;
          continue;
        }
      } else if (cmd === 'begin' || cmd === 'end') {
        const ws = skipInlineSpaces(maskedTex, afterCmd);
        if (ws < n && maskedTex[ws] === '{' && delimMap.braceEnd[ws] > ws) {
          let stop = delimMap.braceEnd[ws];
          if (cmd === 'begin') stop = skipOptionalBracketsO1(maskedTex, stop, delimMap.bracketEnd, 2);
          ranges.push([i, stop]);
          i = stop;
          continue;
        }
      }
      i = afterCmd;
      continue;
    }
    i++;
  }

  return applyBlankRangesLinear(maskedTex, ranges);
}

function makeViolation(file, line, rule, severity, match, suggestion) {
  const cleanMatch = String(match || '').replace(/\s+/g, ' ').trim().slice(0, 140);
  return {
    file,
    line,
    rule,
    severity,
    match: cleanMatch,
    snippet: cleanMatch,
    message: suggestion,
    suggestion,
  };
}

function looksLikeFirstAcronymExpansion(beforeText, innerTrimmed) {
  if (!/^[A-Z][A-Za-z0-9-]{1,14}s?$/.test(innerTrimmed)) return false;
  const core = innerTrimmed.replace(/s$/, '').replace(/-/g, '');
  if (core.length < 2) return false;
  const words = (beforeText.match(/[A-Za-z][A-Za-z0-9-]*/g) || []).slice(-Math.min(10, core.length + 4));
  if (words.length < Math.min(2, core.length)) return false;
  const firstChar = core[0].toLowerCase();
  return words.some((w) => w[0].toLowerCase() === firstChar);
}

function isWhitelistedProseParen(proseView, openIdx, closeEnd, rawInner) {
  const inner = rawInner.trim();
  if (!inner) return true;

  // 4. Grammatical plural suffix attached to word: Author(s), model(s), loss(es)
  if ((inner === 's' || inner === 'es') && openIdx > 0 && /[A-Za-z]/.test(proseView[openIdx - 1])) {
    return true;
  }

  // 2a. Pure subfigure / step / roman numeral / 4-digit year token: (a), (b), (i)-(vi), (a)--(d), (2024)
  if (/^(?:[a-z]|[ivx]{1,4}|\d{1,2})$/i.test(inner)) return true;
  if (/^\(?[a-z]\)?[ \t]*(?:--|[-–])[ \t]*\(?[a-z]\)?$/i.test(inner)) return true;
  if (/^(?:19|20)\d{2}[a-z]?$/.test(inner)) return true;

  // 2b. Preceded by cross-reference keyword: Eq.~(12), Figure~10(a), Section 3(b), Step (2)
  const beforeSlice = proseView.slice(Math.max(0, openIdx - 48), openIdx);
  if (
    CROSS_REF_PREFIX_RE.test(beforeSlice) &&
    /^(?:\d+(?:\.\d+)*[a-z]?|[a-z]|[ivx]{1,4}|[A-Z]\.\d+)(?:[ \t]*(?:--|[-–,]|and|to)[ \t]*\(?[A-Za-z0-9.]+\)?)*$/i.test(inner)
  ) {
    return true;
  }

  // 3. Legal first acronym expansion: Function Evaluations (FEs), Graph Attention Routing (GAR)
  if (looksLikeFirstAcronymExpansion(beforeSlice, inner)) {
    return true;
  }

  return false;
}

function hasExperimentalDataInParen(rawInner) {
  const unmathed = rawInner.replace(/\$/g, ' ');
  // 1. \pm or ±
  if (/\\pm(?![A-Za-z])|\u00b1/.test(unmathed)) return true;
  // 2. p-values: p < 0.01, p = 0.03, p \le 0.05
  if (/\bp[ \t]*(?:[<=>]|\\(?:le|leq|ge|geq|approx|ll)(?![A-Za-z]))/i.test(unmathed)) return true;
  // 3. rank or #1 ranking
  if (/\brank(?:ed|s|ing)?\b|#\d+/i.test(unmathed)) return true;
  // 4. W/T/L or slash triple 24/4/2
  if (/\bW[ \t]*\/[ \t]*[TD][ \t]*\/[ \t]*L\b|\b\d+[ \t]*\/[ \t]*\d+[ \t]*\/[ \t]*\d+\b/i.test(unmathed)) return true;
  // 5. Confidence interval CI
  if (/\bCI\b|\bconfidence[ \t]+interval\b/.test(unmathed)) return true;
  // 6. Arithmetic or key=value equation: (3+3+1=7), (n=50), (W/T/L = 24/4/2)
  if (unmathed.includes('=')) return true;
  // 7. Percentage metric: 85.4%, +7.7\%
  if (/\d+(?:\.\d+)?[ \t]*\\?%/.test(unmathed)) return true;
  // 8. Multi-float list: (0.812, 0.794) or (12.4 ms; 18.9 ms)
  if (/\d+\.\d+[^()\n]{0,24}[,;][^()\n]{0,24}\d+\.\d+/.test(unmathed)) return true;
  return false;
}

/**
 * Builds a view for M3_prose_square_brackets covering narrative prose AND table cells while masking
 * comments, preamble, code blocks, all math modes, citations, URLs, tabular column specs, and
 * LaTeX syntactic optional arguments (`\cmd[...]`, `\begin{env}[...]`, `\item[...]`, `\\[2pt]`).
 */
function buildSquareBracketScanViewLinear(maskedTex, delimMap) {
  const ranges = [];
  const n = maskedTex.length;

  const beginDoc = maskedTex.indexOf('\\begin{document}');
  if (beginDoc >= 0) ranges.push([0, beginDoc + 16]);
  const endDoc = maskedTex.indexOf('\\end{document}');
  if (endDoc >= 0) ranges.push([endDoc, n]);

  ranges.push(...collectEnvironmentRangesLinear(maskedTex, [...CODE_ONLY_ENVS, ...MATH_ONLY_ENVS, 'array']));
  ranges.push(...collectMathAndVerbRangesLinear(maskedTex));

  let i = 0;
  while (i < n) {
    const ch = maskedTex.charCodeAt(i);
    if (ch === 92) {
      if (i + 1 < n && maskedTex[i + 1] === '\\') {
        // Row break \\ or \\* followed on the SAME line by vertical spacing dimension \\[2pt]
        let cur = i + 2;
        if (maskedTex[cur] === '*') cur++;
        const ws = skipInlineSpaces(maskedTex, cur);
        if (ws < n && maskedTex[ws] === '[' && delimMap.bracketEnd[ws] > ws) {
          const optInner = maskedTex.slice(ws + 1, delimMap.bracketEnd[ws] - 1).trim();
          if (/^(?:[-+]?\d*\.?\d+[ \t]*(?:pt|mm|cm|in|ex|em|bp|dd|cc|sp)|\\[A-Za-z@]+.*)$/.test(optInner)) {
            ranges.push([i, delimMap.bracketEnd[ws]]);
            i = delimMap.bracketEnd[ws];
            continue;
          }
        }
        i = cur;
        continue;
      }
      if (i + 1 < n && /[A-Za-z@]/.test(maskedTex[i + 1])) {
        let j = i + 2;
        while (j < n && /[A-Za-z@]/.test(maskedTex[j])) j++;
        const cmd = maskedTex.slice(i + 1, j);
        const afterCmd = maskedTex[j] === '*' ? j + 1 : j;

        // Mask \caption[opt]{body} completely (handled by T3_caption_conciseness) and URLs/refs/cites/defs
        if (cmd === 'caption' || CITE_COMMANDS.has(cmd) || cmd === 'url' || cmd === 'nolinkurl' || cmd === 'path' || cmd === 'includegraphics' || cmd === 'label') {
          const afterOpt = skipOptionalBracketsO1(maskedTex, afterCmd, delimMap.bracketEnd, 3);
          const ws = skipSpacesWithAtMostOneNewline(maskedTex, afterOpt);
          if (ws < n && maskedTex[ws] === '{' && delimMap.braceEnd[ws] > ws) {
            ranges.push([i, delimMap.braceEnd[ws]]);
            i = delimMap.braceEnd[ws];
            continue;
          }
        }

        if (cmd === 'href') {
          const afterOpt = skipOptionalBracketsO1(maskedTex, afterCmd, delimMap.bracketEnd, 1);
          const ws = skipSpacesWithAtMostOneNewline(maskedTex, afterOpt);
          if (ws < n && maskedTex[ws] === '{' && delimMap.braceEnd[ws] > ws) {
            ranges.push([i, delimMap.braceEnd[ws]]);
            i = delimMap.braceEnd[ws];
            continue;
          }
        }

        if (MACRO_DEF_COMMANDS.has(cmd)) {
          let cur = skipInlineSpaces(maskedTex, afterCmd);
          if (maskedTex[cur] === '{' && delimMap.braceEnd[cur] > cur) cur = delimMap.braceEnd[cur];
          else if (maskedTex[cur] === '\\') {
            cur++;
            while (cur < n && /[A-Za-z@]/.test(maskedTex[cur])) cur++;
          }
          cur = skipOptionalBracketsO1(maskedTex, cur, delimMap.bracketEnd, 2);
          const wsB = skipSpacesWithAtMostOneNewline(maskedTex, cur);
          if (wsB < n && maskedTex[wsB] === '{' && delimMap.braceEnd[wsB] > wsB) {
            ranges.push([i, delimMap.braceEnd[wsB]]);
            i = delimMap.braceEnd[wsB];
            continue;
          }
        }

        if (cmd === 'begin') {
          const ws = skipInlineSpaces(maskedTex, afterCmd);
          if (ws < n && maskedTex[ws] === '{' && delimMap.braceEnd[ws] > ws) {
            const envName = maskedTex.slice(ws + 1, delimMap.braceEnd[ws] - 1).trim();
            let cur = skipOptionalBracketsO1(maskedTex, delimMap.braceEnd[ws], delimMap.bracketEnd, 3);
            // Mask width + column spec arguments of tabular/minipage/subfigure environments (e.g. S[table-format=2.2])
            if (/^(?:tabular\*?|tabularx|longtable|tblr|minipage|subfigure|subtable)$/.test(envName)) {
              for (let argIdx = 0; argIdx < 2; argIdx++) {
                const wsArg = skipSpacesWithAtMostOneNewline(maskedTex, cur);
                if (wsArg < n && maskedTex[wsArg] === '{' && delimMap.braceEnd[wsArg] > wsArg) {
                  cur = delimMap.braceEnd[wsArg];
                  cur = skipOptionalBracketsO1(maskedTex, cur, delimMap.bracketEnd, 2);
                } else break;
              }
            }
            ranges.push([i, cur]);
            i = cur;
            continue;
          }
        }

        // Generic \command[opt1][opt2]: mask any optional [...] immediately attached to the command
        const afterGenericOpt = skipOptionalBracketsO1(maskedTex, afterCmd, delimMap.bracketEnd, 3);
        if (afterGenericOpt > afterCmd) {
          ranges.push([afterCmd, afterGenericOpt]);
          i = afterGenericOpt;
          continue;
        }

        i = afterCmd;
        continue;
      }
    }
    i++;
  }

  return applyBlankRangesLinear(maskedTex, ranges);
}

/**
 * 1. `scanProseCleanlinessV160(rawTex, { file, allowProseBold, strictConcise })`
 * Implements:
 *   - `M3_prose_data_parens` (error)
 *   - `M3_prose_paren_density` (error)
 *   - `M3_prose_square_brackets` (error)
 *   - `M4_prose_slash_abuse` (error)
 */
export function scanProseCleanlinessV160(
  rawTex,
  { file = 'manuscript.tex', allowProseBold = false, strictConcise = false } = {}
) {
  void allowProseBold;
  const { stripped, lineOf, delimMap } = prepareStrippedTexDoc(rawTex);
  const maskedTex = maskAuthorChecksAndDefsLinear(stripped, delimMap);
  const proseView = buildProseViewV160Linear(maskedTex, delimMap);
  const violations = [];

  // Pass 1: M3_prose_data_parens & M3_prose_paren_density paragraph-by-paragraph
  const parenThreshold = strictConcise ? 3 : 4;
  let paraStart = 0;
  const inspectParagraphParens = (pStart, pEnd) => {
    let egIeCount = 0;
    let nonWhitelistCount = 0;
    let densityReportedEg = false;
    let densityReportedTotal = false;

    let i = pStart;
    while (i < pEnd) {
      const ch = proseView.charCodeAt(i);
      if (ch === 92) {
        i += 2;
        continue;
      }
      if (ch === 40) {
        const closeEnd = delimMap.parenEnd[i];
        if (closeEnd > i + 1 && closeEnd <= maskedTex.length) {
          const rawInner = maskedTex.slice(i + 1, closeEnd - 1);
          const fullParenRaw = maskedTex.slice(i, closeEnd);
          if (!isWhitelistedProseParen(proseView, i, closeEnd, rawInner)) {
            nonWhitelistCount++;
            if (/\b(?:e\.g\.|i\.e\.)/i.test(rawInner)) {
              egIeCount++;
            }
            if (hasExperimentalDataInParen(rawInner)) {
              violations.push(
                makeViolation(
                  file,
                  lineOf(i),
                  'M3_prose_data_parens',
                  'error',
                  fullParenRaw,
                  'State experimental metrics, statistics, rankings, or equations directly in varied clauses (e.g., with / yielding / recording) instead of packing them into parentheses'
                )
              );
            }
            if (!densityReportedEg && egIeCount >= 2) {
              densityReportedEg = true;
              violations.push(
                makeViolation(
                  file,
                  lineOf(i),
                  'M3_prose_paren_density',
                  'error',
                  fullParenRaw,
                  'Avoid chaining multiple "(e.g., ...)" / "(i.e., ...)" parentheticals in one paragraph; rewrite using natural clauses ("for instance", "specifically", "where")'
                )
              );
            } else if (!densityReportedTotal && nonWhitelistCount >= parenThreshold) {
              densityReportedTotal = true;
              violations.push(
                makeViolation(
                  file,
                  lineOf(i),
                  'M3_prose_paren_density',
                  'error',
                  fullParenRaw,
                  `Paragraph contains ${nonWhitelistCount} non-whitelisted parenthetical remarks (>= ${parenThreshold}); integrate explanations into direct academic prose`
                )
              );
            }
          }
          i = closeEnd;
          continue;
        }
      }
      i++;
    }
  };

  for (const pm of proseView.matchAll(/\n[ \t]*\n+/g)) {
    inspectParagraphParens(paraStart, pm.index);
    paraStart = pm.index + pm[0].length;
  }
  inspectParagraphParens(paraStart, proseView.length);

  // Pass 2: M3_prose_square_brackets across prose and table cells
  const bracketView = buildSquareBracketScanViewLinear(maskedTex, delimMap);
  let bi = 0;
  while (bi < bracketView.length) {
    const ch = bracketView.charCodeAt(bi);
    if (ch === 92) {
      bi += 2;
      continue;
    }
    if (ch === 91) {
      const closeEnd = delimMap.bracketEnd[bi];
      if (closeEnd > bi + 1) {
        const inner = bracketView.slice(bi + 1, closeEnd - 1).trim();
        // Skip Markdown-style or empty whitespace-only blanked spans
        if (inner.length > 0 && !/^(?:INSERT|TODO|TBD|FIXME|PLACEHOLDER)\b/i.test(inner)) {
          violations.push(
            makeViolation(
              file,
              lineOf(bi),
              'M3_prose_square_brackets',
              'error',
              maskedTex.slice(bi, closeEnd),
              'Avoid square brackets "[...]" for intervals or remarks in prose and tables (visually collides with citations); write "from A to B" or move domain intervals into math mode "$z \\in [0, 1]^D$"'
            )
          );
        }
        bi = closeEnd;
        continue;
      }
    }
    bi++;
  }

  // Pass 3: M4_prose_slash_abuse in narrative prose (exempting URLs, file paths, units, and standard abbreviations)
  const urlMaskedProse = proseView.replace(/https?:\/\/[^\s{}()[\]]+/gi, (m) => ' '.repeat(m.length));
  const slashChainRe = /\b[A-Za-z]{2,}(?:\/[A-Za-z]{2,})+\b/g;
  for (const sm of urlMaskedProse.matchAll(slashChainRe)) {
    const tok = sm[0];
    const idx = sm.index;
    const lowerTok = tok.toLowerCase();
    if (ALLOWED_PROSE_SLASH_TOKENS.has(lowerTok)) continue;
    const prevCh = idx > 0 ? urlMaskedProse[idx - 1] : '';
    const nextCh = idx + tok.length < urlMaskedProse.length ? urlMaskedProse[idx + tok.length] : '';
    // Exempt filesystem/repo path fragments like work/06-drafts or src/models.py
    if (prevCh === '/' || prevCh === '.' || prevCh === '~' || prevCh === '_' || prevCh === '-') continue;
    if (nextCh === '/' || nextCh === '_' || nextCh === '-') continue;
    if (nextCh === '.' && /^[A-Za-z0-9]{1,5}\b/.test(urlMaskedProse.slice(idx + tok.length + 1, idx + tok.length + 7))) {
      continue;
    }
    violations.push(
      makeViolation(
        file,
        lineOf(idx),
        'M4_prose_slash_abuse',
        'error',
        tok,
        `Replace slash shorthand "${tok}" with explicit conjunctions or phrasing (e.g., "${tok.split('/').join(' and ')}")`
      )
    );
  }

  return violations;
}

function normalizeFileEntriesInput(filesEntries) {
  if (typeof filesEntries === 'string') {
    return [{ file: 'manuscript.tex', raw: filesEntries }];
  }
  if (!Array.isArray(filesEntries)) return [];
  const out = [];
  for (let i = 0; i < filesEntries.length; i++) {
    const item = filesEntries[i];
    if (typeof item === 'string') {
      out.push({ file: `file-${i + 1}.tex`, raw: item });
    } else if (isPlainObject(item)) {
      if (item.isTex === false) continue;
      const file = String(item.file || item.rel || item.path || `file-${i + 1}.tex`);
      if (/\.(?:md|markdown)$/i.test(file) && item.isTex !== true) continue;
      const raw = String(item.raw ?? item.content ?? item.strippedMasked ?? item.text ?? '');
      out.push({ file, raw });
    }
  }
  return out;
}

function buildConsistencyScanViewLinear(maskedTex, delimMap, { maskMath = true, maskTexttt = false } = {}) {
  const ranges = [];
  const n = maskedTex.length;

  const beginDoc = maskedTex.indexOf('\\begin{document}');
  if (beginDoc >= 0) ranges.push([0, beginDoc + 16]);
  const endDoc = maskedTex.indexOf('\\end{document}');
  if (endDoc >= 0) ranges.push([endDoc, n]);

  ranges.push(...collectEnvironmentRangesLinear(maskedTex, maskMath ? [...CODE_ONLY_ENVS, ...MATH_ONLY_ENVS] : CODE_ONLY_ENVS));
  if (maskMath) ranges.push(...collectMathAndVerbRangesLinear(maskedTex));

  const skipCmds = new Set([
    'documentclass', 'usepackage', 'RequirePackage', 'bibliographystyle', 'bibliography', 'addbibresource',
    'input', 'include', 'subfile', 'includegraphics', 'url', 'nolinkurl', 'path', 'label',
    'ref', 'eqref', 'cref', 'Cref', 'autoref', 'pageref', 'nameref', 'subref',
  ]);
  if (maskTexttt) skipCmds.add('texttt');

  let i = 0;
  while (i < n) {
    if (maskedTex.charCodeAt(i) === 92 && i + 1 < n && /[A-Za-z@]/.test(maskedTex[i + 1])) {
      let j = i + 2;
      while (j < n && /[A-Za-z@]/.test(maskedTex[j])) j++;
      const cmd = maskedTex.slice(i + 1, j);
      const afterCmd = maskedTex[j] === '*' ? j + 1 : j;
      if (skipCmds.has(cmd) || CITE_COMMANDS.has(cmd)) {
        const afterOpt = skipOptionalBracketsO1(maskedTex, afterCmd, delimMap.bracketEnd, 2);
        const ws = skipSpacesWithAtMostOneNewline(maskedTex, afterOpt);
        if (ws < n && maskedTex[ws] === '{' && delimMap.braceEnd[ws] > ws) {
          ranges.push([i, delimMap.braceEnd[ws]]);
          i = delimMap.braceEnd[ws];
          continue;
        }
      } else if (cmd === 'href') {
        const afterOpt = skipOptionalBracketsO1(maskedTex, afterCmd, delimMap.bracketEnd, 1);
        const ws = skipSpacesWithAtMostOneNewline(maskedTex, afterOpt);
        if (ws < n && maskedTex[ws] === '{' && delimMap.braceEnd[ws] > ws) {
          ranges.push([i, delimMap.braceEnd[ws]]);
          i = delimMap.braceEnd[ws];
          continue;
        }
      } else if (MACRO_DEF_COMMANDS.has(cmd)) {
        let cur = skipInlineSpaces(maskedTex, afterCmd);
        if (maskedTex[cur] === '{' && delimMap.braceEnd[cur] > cur) cur = delimMap.braceEnd[cur];
        else if (maskedTex[cur] === '\\') {
          cur++;
          while (cur < n && /[A-Za-z@]/.test(maskedTex[cur])) cur++;
        }
        cur = skipOptionalBracketsO1(maskedTex, cur, delimMap.bracketEnd, 2);
        const wsB = skipSpacesWithAtMostOneNewline(maskedTex, cur);
        if (wsB < n && maskedTex[wsB] === '{' && delimMap.braceEnd[wsB] > wsB) {
          ranges.push([i, delimMap.braceEnd[wsB]]);
          i = delimMap.braceEnd[wsB];
          continue;
        }
      } else if (cmd === 'begin' || cmd === 'end') {
        const ws = skipInlineSpaces(maskedTex, afterCmd);
        if (ws < n && maskedTex[ws] === '{' && delimMap.braceEnd[ws] > ws) {
          let stop = delimMap.braceEnd[ws];
          if (cmd === 'begin') stop = skipOptionalBracketsO1(maskedTex, stop, delimMap.bracketEnd, 2);
          ranges.push([i, stop]);
          i = stop;
          continue;
        }
      }
      i = afterCmd;
      continue;
    }
    i++;
  }
  return applyBlankRangesLinear(maskedTex, ranges);
}

/**
 * 2. `scanEntityFontAndHyphenConsistency(filesEntries, { consistencyLock, strictConcise })`
 * Implements `M8_entity_font_and_hyphen_consistency` (`error`):
 *   - Upright algorithm/entity names vs `\texttt{AlgName}` split (and `uprightEntityWhitelist`)
 *   - `$1$-NN` vs `1-NN` math-prefix hyphen split (and `hyphenationRules`)
 *   - Single hyphen `-` vs en-dash `--` word-pair split (`I-V` vs `I--V`, `Vargha-Delaney` vs `Vargha--Delaney`)
 */
export function scanEntityFontAndHyphenConsistency(
  filesEntries,
  { consistencyLock = null, strictConcise = false } = {}
) {
  void strictConcise;
  const entries = normalizeFileEntriesInput(filesEntries);
  if (entries.length === 0) return [];

  const uprightWhitelist = new Set(
    Array.isArray(consistencyLock?.uprightEntityWhitelist)
      ? consistencyLock.uprightEntityWhitelist.filter((s) => typeof s === 'string' && s.trim()).map((s) => s.trim())
      : []
  );
  const hyphenRules = [];
  if (Array.isArray(consistencyLock?.hyphenationRules)) {
    for (const hr of consistencyLock.hyphenationRules) {
      if (!isPlainObject(hr) || typeof hr.canonical !== 'string' || !hr.canonical.trim()) continue;
      const canonical = hr.canonical.trim();
      for (const v of Array.isArray(hr.variants) ? hr.variants : []) {
        if (typeof v === 'string' && v.trim() && v.trim() !== canonical) {
          hyphenRules.push({ canonical, variant: v.trim() });
        }
      }
    }
  }

  const violations = [];
  const textttEntities = new Map(); // name -> [{ file, line, match }]
  const uprightTokensFound = new Set();
  const mathHyphenForms = new Map(); // key "1-NN" -> [{ file, line, match }]
  const plainHyphenForms = new Map(); // key "1-NN" -> [{ file, line, match }]
  const singleHyphenPairs = new Map(); // key "A||B" -> [{ file, line, match }]
  const doubleHyphenPairs = new Map(); // key "A||B" -> [{ file, line, match }]

  if (
    uprightWhitelist.size === 0 &&
    hyphenRules.length === 0 &&
    !entries.some((e) => e.raw.includes('\\texttt') || e.raw.includes('$-') || e.raw.includes('--'))
  ) {
    return violations;
  }

  const prepared = entries.map((e) => {
    const { stripped, lineOf, delimMap } = prepareStrippedTexDoc(e.raw);
    const maskedTex = maskAuthorChecksAndDefsLinear(stripped, delimMap);
    const viewWithInlineMath = buildConsistencyScanViewLinear(maskedTex, delimMap, { maskMath: false, maskTexttt: false });
    const viewNoMathNoTexttt = buildConsistencyScanViewLinear(maskedTex, delimMap, { maskMath: true, maskTexttt: true });
    return { file: e.file, lineOf, delimMap, maskedTex, viewWithInlineMath, viewNoMathNoTexttt };
  });

  // Pass 1: Extract \texttt{Identifier}, explicit hyphenationRules hits, $1$-NN forms, and upright tokens
  for (const pf of prepared) {
    const { file, lineOf, delimMap, viewWithInlineMath, viewNoMathNoTexttt } = pf;

    // 1a. Scan \texttt{...}
    let cursor = 0;
    while (cursor < viewWithInlineMath.length) {
      const idx = viewWithInlineMath.indexOf('\\texttt', cursor);
      if (idx < 0) break;
      const afterCmd = idx + 7;
      if (afterCmd < viewWithInlineMath.length && /[A-Za-z@]/.test(viewWithInlineMath[afterCmd])) {
        cursor = afterCmd;
        continue;
      }
      const ws = skipInlineSpaces(viewWithInlineMath, afterCmd);
      if (ws < viewWithInlineMath.length && viewWithInlineMath[ws] === '{' && delimMap.braceEnd[ws] > ws) {
        const inner = viewWithInlineMath.slice(ws + 1, delimMap.braceEnd[ws] - 1).trim();
        const fullMatch = viewWithInlineMath.slice(idx, delimMap.braceEnd[ws]);
        if (uprightWhitelist.has(inner)) {
          violations.push(
            makeViolation(
              file,
              lineOf(idx),
              'M8_entity_font_and_hyphen_consistency',
              'error',
              fullMatch,
              `Entity/algorithm "${inner}" is locked in uprightEntityWhitelist; write upright "${inner}" without \\texttt{...}`
            )
          );
        } else if (/^[A-Z][A-Za-z0-9-]{2,40}$/.test(inner)) {
          const list = textttEntities.get(inner) || [];
          list.push({ file, line: lineOf(idx), match: fullMatch });
          textttEntities.set(inner, list);
        }
        cursor = delimMap.braceEnd[ws];
      } else {
        cursor = afterCmd;
      }
    }

    // 1b. Explicit consistencyLock.hyphenationRules check
    for (const hr of hyphenRules) {
      const targetSrc = hr.variant.includes('$') ? viewWithInlineMath : viewNoMathNoTexttt;
      const startsWord = /[A-Za-z0-9]/.test(hr.variant[0]);
      const endsWord = /[A-Za-z0-9]/.test(hr.variant[hr.variant.length - 1]);
      const re = new RegExp(
        `${startsWord ? '(?<![A-Za-z0-9$-])' : ''}${escapeRe(hr.variant)}${endsWord ? '(?![A-Za-z0-9-])' : ''}`,
        'g'
      );
      for (const hm of targetSrc.matchAll(re)) {
        violations.push(
          makeViolation(
            file,
            lineOf(hm.index),
            'M8_entity_font_and_hyphen_consistency',
            'error',
            hm[0],
            `Hyphenation variant "${hm[0]}" violates consistency-lock.json; use canonical "${hr.canonical}"`
          )
        );
      }
    }

    // 1c. Math-prefix hyphenation ($1$-NN, $k$-NN) vs plain (1-NN, k-NN)
    for (const mm of viewWithInlineMath.matchAll(/\$([0-9]{1,4}|[A-Za-z])\$-([A-Za-z]{2,20})\b/g)) {
      const key = `${mm[1]}-${mm[2]}`;
      const list = mathHyphenForms.get(key) || [];
      list.push({ file, line: lineOf(mm.index), match: mm[0] });
      mathHyphenForms.set(key, list);
    }
    for (const pm of viewNoMathNoTexttt.matchAll(/(?<![A-Za-z0-9$-])([0-9]{1,4}|[A-Za-z])-([A-Za-z]{2,20})\b/g)) {
      const key = `${pm[1]}-${pm[2]}`;
      const list = plainHyphenForms.get(key) || [];
      list.push({ file, line: lineOf(pm.index), match: pm[0] });
      plainHyphenForms.set(key, list);
    }

    // 1d. Collect upright proper-name tokens and single `-` vs en-dash `--` pairs
    for (const um of viewNoMathNoTexttt.matchAll(/\b[A-Z][A-Za-z0-9-]{2,40}\b/g)) {
      uprightTokensFound.add(um[0]);
    }
    for (const dm of viewNoMathNoTexttt.matchAll(/(?<![A-Za-z0-9-])([A-Za-z][A-Za-z0-9]{0,24})--(?!-)([A-Za-z][A-Za-z0-9]{0,24})(?![A-Za-z0-9-])/g)) {
      const key = `${dm[1]}||${dm[2]}`;
      const list = doubleHyphenPairs.get(key) || [];
      list.push({ file, line: lineOf(dm.index), match: dm[0] });
      doubleHyphenPairs.set(key, list);
    }
    for (const sm of viewNoMathNoTexttt.matchAll(/(?<![A-Za-z0-9-])([A-Za-z][A-Za-z0-9]{0,24})-(?!-)([A-Za-z][A-Za-z0-9]{0,24})(?![A-Za-z0-9-])/g)) {
      const key = `${sm[1]}||${sm[2]}`;
      const list = singleHyphenPairs.get(key) || [];
      list.push({ file, line: lineOf(sm.index), match: sm[0] });
      singleHyphenPairs.set(key, list);
    }
  }

  // Reconcile splits across the scanned corpus
  for (const [entityName, hits] of textttEntities.entries()) {
    if (uprightTokensFound.has(entityName)) {
      for (const h of hits) {
        violations.push(
          makeViolation(
            h.file,
            h.line,
            'M8_entity_font_and_hyphen_consistency',
            'error',
            h.match,
            `Entity "${entityName}" splits between \\texttt{${entityName}} and upright "${entityName}"; unify on upright normal font throughout the manuscript`
          )
        );
      }
    }
  }

  const reportedRuleKeys = new Set(violations.map((v) => `${v.file}:${v.line}:${v.match}`));

  for (const [key, mathHits] of mathHyphenForms.entries()) {
    if (plainHyphenForms.has(key)) {
      for (const h of mathHits) {
        const dedupKey = `${h.file}:${h.line}:${h.match}`;
        if (reportedRuleKeys.has(dedupKey)) continue;
        reportedRuleKeys.add(dedupKey);
        violations.push(
          makeViolation(
            h.file,
            h.line,
            'M8_entity_font_and_hyphen_consistency',
            'error',
            h.match,
            `Inconsistent math/upright hyphenation: "${h.match}" coexists with "${key}"; unify on a single canonical form`
          )
        );
      }
    }
  }

  for (const [pairKey, doubleHits] of doubleHyphenPairs.entries()) {
    if (singleHyphenPairs.has(pairKey)) {
      const singleHits = singleHyphenPairs.get(pairKey);
      const canonicalExample = doubleHits[0].match;
      for (const h of singleHits) {
        const dedupKey = `${h.file}:${h.line}:${h.match}`;
        if (reportedRuleKeys.has(dedupKey)) continue;
        reportedRuleKeys.add(dedupKey);
        violations.push(
          makeViolation(
            h.file,
            h.line,
            'M8_entity_font_and_hyphen_consistency',
            'error',
            h.match,
            `Inconsistent hyphen vs en-dash: "${h.match}" coexists with "${canonicalExample}"; unify hyphenation across the manuscript`
          )
        );
      }
    }
  }

  return violations;
}

export const CANONICAL_CHAPTER_KEYS = Object.freeze([
  'abstract',
  'introduction',
  'related_work',
  'method',
  'experiments',
  'conclusion',
]);

export const DEFAULT_CHAPTER_BUDGETS = Object.freeze({
  journal: Object.freeze({
    abstract: Object.freeze({ min: 150, max: 250 }),
    introduction: Object.freeze({ min: 750, max: 1350 }),
    related_work: Object.freeze({ min: 650, max: 1400 }),
    method: Object.freeze({ min: 1100, max: 2600 }),
    experiments: Object.freeze({ min: 1500, max: 3800 }),
    conclusion: Object.freeze({ min: 180, max: 350 }),
  }),
  conference: Object.freeze({
    abstract: Object.freeze({ min: 120, max: 220 }),
    introduction: Object.freeze({ min: 500, max: 950 }),
    related_work: Object.freeze({ min: 400, max: 850 }),
    method: Object.freeze({ min: 850, max: 1750 }),
    experiments: Object.freeze({ min: 1000, max: 2300 }),
    conclusion: Object.freeze({ min: 130, max: 260 }),
  }),
});

const WORD_COUNT_MASK_ENVS = Object.freeze([
  ...PROSE_MASK_ENVS,
  'table',
  'table*',
  'threeparttable',
  'tablenotes',
  'tikzpicture',
  'algpseudocode',
  'acks',
  'acknowledgments',
  'acknowledgements',
  'thebibliography',
  'appendix',
]);

const NON_BODY_STOP_HEADING_RE =
  /^(?:acknowledgm?ents?|appendix|appendices|references|bibliography|supplementary[ \t]+materials?|supporting[ \t]+information)\b/i;

function cleanTexHeadingPlain(rawTitle) {
  let s = stripTexCommentsLinear(String(rawTitle || ''));
  const map = buildDelimiterMatchMap(s);
  // Remove \label{...} and \authorcheck{...} inside heading
  const ranges = [];
  for (let i = 0; i < s.length; i++) {
    if (s.charCodeAt(i) === 92 && i + 1 < s.length && /[A-Za-z@]/.test(s[i + 1])) {
      let j = i + 2;
      while (j < s.length && /[A-Za-z@]/.test(s[j])) j++;
      const cmd = s.slice(i + 1, j);
      if (cmd === 'label' || cmd === 'authorcheck' || CITE_COMMANDS.has(cmd)) {
        const afterOpt = skipOptionalBracketsO1(s, s[j] === '*' ? j + 1 : j, map.bracketEnd, 2);
        const ws = skipInlineSpaces(s, afterOpt);
        if (ws < s.length && s[ws] === '{' && map.braceEnd[ws] > ws) {
          ranges.push([i, map.braceEnd[ws]]);
          i = map.braceEnd[ws] - 1;
        }
      }
    }
  }
  if (ranges.length > 0) s = applyBlankRangesLinear(s, ranges);
  return s
    .replace(/\\[A-Za-z@]+\*?/g, ' ')
    .replace(/[{}~$]/g, ' ')
    .replace(/^(?:(?:section|chapter|part)[ \t]+)?(?:[IVXLCDM]+|\d+(?:\.\d+)*)[.) \t:-]+/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function slugifyChapterTitle(rawTitle, fallbackIndex = 1) {
  const plain = cleanTexHeadingPlain(rawTitle).toLowerCase();
  const slug = plain
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return slug || `chapter-${fallbackIndex}`;
}

export function classifyCanonicalChapterHeading(rawTitle, relFile = '') {
  const cleanTitle = cleanTexHeadingPlain(rawTitle);
  if (cleanTitle) {
    if (NON_BODY_STOP_HEADING_RE.test(cleanTitle)) return null;
    if (/^(?:abstract|summary)$/i.test(cleanTitle)) return 'abstract';
    if (
      /\b(?:conclusions?|concluding[ \t]+remarks?|summary[ \t]+and[ \t]+conclusions?|discussion[ \t]+and[ \t]+conclusions?|future[ \t]+work[ \t]+and[ \t]+conclusions?)\b/i.test(
        cleanTitle
      )
    ) {
      return 'conclusion';
    }
    if (/\b(?:introduction|overview[ \t]+and[ \t]+motivation)\b/i.test(cleanTitle)) {
      return 'introduction';
    }
    if (
      /\b(?:related[ \t]+works?|background|preliminar(?:y|ies)|literature[ \t]+review|prior[ \t]+works?|state[ \t]+of[ \t]+the[ \t]+art|state-of-the-art)\b/i.test(
        cleanTitle
      )
    ) {
      return 'related_work';
    }
    if (
      /\b(?:experiments?|experimental[ \t]+(?:setup|evaluation|results?|study|analysis|settings?)|empirical[ \t]+(?:evaluation|study|results?|analysis)|evaluations?|results?[ \t]+and[ \t]+(?:discussion|analysis)|benchmark(?:s|ing)?|performance[ \t]+evaluation|ablation[ \t]+stud(?:y|ies))\b/i.test(
        cleanTitle
      )
    ) {
      return 'experiments';
    }
    if (
      /\b(?:methods?|methodology|approach(?:es)?|proposed[ \t]+(?:method|framework|model|algorithm|architecture|approach|system|formulation)|problem[ \t]+formulation|technical[ \t]+approach|framework|architecture|formulation|algorithm(?:ic)?[ \t]+design)\b/i.test(
        cleanTitle
      )
    ) {
      return 'method';
    }
    return null;
  }

  const normRel = String(relFile || '').replace(/\\/g, '/');
  const baseName = normRel.split('/').pop() || '';
  const stem = baseName.replace(/\.(?:tex|md|markdown)$/i, '').toLowerCase();
  if (!stem) return null;
  if (/(?:^|[-_0-9])abstract(?:[-_0-9]|$)/.test(stem)) return 'abstract';
  if (/conclu/.test(stem)) return 'conclusion';
  if (/intro/.test(stem)) return 'introduction';
  if (/related|prelim|background|lit[-_]?review/.test(stem)) return 'related_work';
  if (/(?:^|[-_0-9])(?:exp|experiments?|eval|evaluation|results?|ablation)/.test(stem)) return 'experiments';
  if (/method|approach|framework|model|algo/.test(stem)) return 'method';
  return null;
}

function findMainBodyStopOffsetLinear(strippedTex, delimMap, startOffset = 0) {
  let stopIdx = strippedTex.length;
  for (const marker of [
    '\\end{document}',
    '\\begin{appendix}',
    '\\begin{thebibliography}',
    '\\begin{acks}',
    '\\begin{acknowledgments}',
    '\\begin{acknowledgements}',
  ]) {
    const idx = strippedTex.indexOf(marker, startOffset);
    if (idx >= startOffset && idx < stopIdx) stopIdx = idx;
  }

  const appRe = /\\(?:appendix|bibliography)(?![A-Za-z@])/g;
  appRe.lastIndex = startOffset;
  let am;
  while ((am = appRe.exec(strippedTex)) !== null) {
    if (am.index < stopIdx) {
      stopIdx = am.index;
      break;
    }
  }

  const secRe = /\\section\*?[ \t]*(?:\[[^\]]*\])?[ \t]*\{/g;
  secRe.lastIndex = startOffset;
  let sm;
  while ((sm = secRe.exec(strippedTex)) !== null) {
    if (sm.index >= stopIdx) break;
    const openB = sm.index + sm[0].length - 1;
    const closeB = delimMap.braceEnd[openB];
    if (closeB > openB) {
      const titlePlain = cleanTexHeadingPlain(strippedTex.slice(openB + 1, closeB - 1));
      if (NON_BODY_STOP_HEADING_RE.test(titlePlain)) {
        stopIdx = sm.index;
        break;
      }
      secRe.lastIndex = closeB;
    }
  }
  return stopIdx;
}

export function countCleanTexWordsLinear(texSlice) {
  const strippedFull = stripTexCommentsLinear(texSlice);
  if (!strippedFull.trim()) return 0;

  let startOff = 0;
  const beginDoc = strippedFull.indexOf('\\begin{document}');
  if (beginDoc >= 0) startOff = beginDoc + 16;

  const fullMap = buildDelimiterMatchMap(strippedFull);
  const stopOff = findMainBodyStopOffsetLinear(strippedFull, fullMap, startOff);
  if (stopOff <= startOff) return 0;

  const slice = startOff === 0 && stopOff === strippedFull.length ? strippedFull : strippedFull.slice(startOff, stopOff);
  const delimMap = slice === strippedFull ? fullMap : buildDelimiterMatchMap(slice);
  const masked = maskAuthorChecksAndDefsLinear(slice, delimMap);
  const map2 = masked === slice ? delimMap : buildDelimiterMatchMap(masked);

  const ranges = [
    ...collectEnvironmentRangesLinear(masked, WORD_COUNT_MASK_ENVS),
    ...collectMathAndVerbRangesLinear(masked),
  ];

  const n = masked.length;
  let i = 0;
  while (i < n) {
    if (masked.charCodeAt(i) === 92 && i + 1 < n && /[A-Za-z@]/.test(masked[i + 1])) {
      let j = i + 2;
      while (j < n && /[A-Za-z@]/.test(masked[j])) j++;
      const cmd = masked.slice(i + 1, j);
      const afterCmd = masked[j] === '*' ? j + 1 : j;

      if (cmd === 'begin' || cmd === 'end') {
        const ws = skipInlineSpaces(masked, afterCmd);
        if (ws < n && masked[ws] === '{' && map2.braceEnd[ws] > ws) {
          let tagEnd = map2.braceEnd[ws];
          if (cmd === 'begin') {
            tagEnd = skipOptionalBracketsO1(masked, tagEnd, map2.bracketEnd, 2);
          }
          ranges.push([i, tagEnd]);
          i = tagEnd;
          continue;
        }
      } else if (cmd === 'captionof') {
        const ws1 = skipInlineSpaces(masked, afterCmd);
        let cur = ws1 < n && masked[ws1] === '{' && map2.braceEnd[ws1] > ws1 ? map2.braceEnd[ws1] : afterCmd;
        cur = skipOptionalBracketsO1(masked, cur, map2.bracketEnd, 1);
        const ws2 = skipSpacesWithAtMostOneNewline(masked, cur);
        if (ws2 < n && masked[ws2] === '{' && map2.braceEnd[ws2] > ws2) {
          ranges.push([i, map2.braceEnd[ws2]]);
          i = map2.braceEnd[ws2];
          continue;
        }
      } else if (cmd === 'href') {
        const ws1 = skipInlineSpaces(masked, afterCmd);
        if (ws1 < n && masked[ws1] === '{' && map2.braceEnd[ws1] > ws1) {
          ranges.push([i, map2.braceEnd[ws1]]);
          i = map2.braceEnd[ws1];
          continue;
        }
      } else if (
        cmd !== 'texttt' &&
        (cmd === 'caption' || META_AND_REF_COMMANDS.has(cmd) || CITE_COMMANDS.has(cmd) || cmd === 'IEEEkeywords')
      ) {
        const afterOpt = skipOptionalBracketsO1(masked, afterCmd, map2.bracketEnd, 2);
        const ws = skipSpacesWithAtMostOneNewline(masked, afterOpt);
        if (ws < n && masked[ws] === '{' && map2.braceEnd[ws] > ws) {
          ranges.push([i, map2.braceEnd[ws]]);
          i = map2.braceEnd[ws];
          continue;
        }
      } else if (MACRO_DEF_COMMANDS.has(cmd)) {
        let cur = skipInlineSpaces(masked, afterCmd);
        if (masked[cur] === '{' && map2.braceEnd[cur] > cur) cur = map2.braceEnd[cur];
        else if (masked[cur] === '\\') {
          cur++;
          while (cur < n && /[A-Za-z@]/.test(masked[cur])) cur++;
        }
        cur = skipOptionalBracketsO1(masked, cur, map2.bracketEnd, 2);
        const wsB = skipSpacesWithAtMostOneNewline(masked, cur);
        if (wsB < n && masked[wsB] === '{' && map2.braceEnd[wsB] > wsB) {
          ranges.push([i, map2.braceEnd[wsB]]);
          i = map2.braceEnd[wsB];
          continue;
        }
      } else if (cmd === 'crefrange' || cmd === 'Crefrange') {
        let cur = afterCmd;
        let lastEnd = cur;
        for (let b = 0; b < 2; b++) {
          const ws = skipSpacesWithAtMostOneNewline(masked, cur);
          if (ws < n && masked[ws] === '{' && map2.braceEnd[ws] > ws) {
            cur = map2.braceEnd[ws];
            lastEnd = cur;
          } else break;
        }
        if (lastEnd > afterCmd) {
          ranges.push([i, lastEnd]);
          i = lastEnd;
          continue;
        }
      }
      i = afterCmd;
      continue;
    }
    i++;
  }

  const proseCleaned = applyBlankRangesLinear(masked, ranges).replace(/\\[A-Za-z@]+\*?/g, ' ');
  const matches = proseCleaned.match(/[A-Za-z0-9]+(?:[-'][A-Za-z0-9]+)*/g);
  return matches ? matches.length : 0;
}

function isCompanionEntryFile(entryFile, companionNormSet) {
  if (companionNormSet.size === 0) return false;
  const fNorm = String(entryFile || '').replace(/\\/g, '/').replace(/^\.\//, '').toLowerCase();
  if (companionNormSet.has(fNorm)) return true;
  for (const comp of companionNormSet) {
    if (fNorm.endsWith(`/${comp}`)) return true;
  }
  return false;
}

export function extractManuscriptSectionMetricsLinear(filesEntries, { companionFiles = [] } = {}) {
  const allEntries = normalizeFileEntriesInput(filesEntries);
  const companionNormSet = new Set(
    (Array.isArray(companionFiles) ? companionFiles : [...(companionFiles || [])])
      .map((s) => String(s || '').trim().replace(/\\/g, '/').replace(/^\.\//, '').toLowerCase())
      .filter(Boolean)
  );
  const entries = allEntries.filter((e) => !isCompanionEntryFile(e.file, companionNormSet));

  const sections = {
    abstract: { found: false, words: 0, file: null, line: 1 },
    introduction: { found: false, words: 0, file: null, line: 1 },
    related_work: { found: false, words: 0, file: null, line: 1 },
    method: { found: false, words: 0, file: null, line: 1 },
    experiments: { found: false, words: 0, file: null, line: 1 },
    conclusion: { found: false, words: 0, file: null, line: 1 },
  };
  const chapters = [];
  const usedSlugs = new Set();
  const figureWidths = [];

  if (entries.length === 0) {
    return { sections, chapters, figureWidths };
  }

  const prepared = entries.map((e, idx) => {
    const normFile = String(e.file || `file-${idx}.tex`).replace(/\\/g, '/').replace(/^\.\//, '');
    const stripped = stripTexCommentsLinear(e.raw);
    const lineOf = buildLineIndex(stripped);
    const delimMap = buildDelimiterMatchMap(stripped);
    return { idx, file: normFile, fileLow: normFile.toLowerCase(), raw: e.raw, stripped, lineOf, delimMap };
  });

  // Extract figureWidths across all non-companion entries in reading order
  for (const p of prepared) {
    const { stripped, delimMap, lineOf, file } = p;
    let gCursor = 0;
    while (gCursor < stripped.length) {
      const gIdx = stripped.indexOf('\\includegraphics', gCursor);
      if (gIdx < 0) break;
      let afterG = gIdx + 16;
      if (stripped[afterG] === '*') afterG++;
      if (afterG < stripped.length && /[A-Za-z@]/.test(stripped[afterG])) {
        gCursor = afterG;
        continue;
      }
      let optSpec = '';
      let pos = skipInlineSpaces(stripped, afterG);
      if (pos < stripped.length && stripped[pos] === '[' && delimMap.bracketEnd[pos] > pos) {
        optSpec = stripped.slice(pos + 1, delimMap.bracketEnd[pos] - 1);
        pos = delimMap.bracketEnd[pos];
      }
      const wsPath = skipSpacesWithAtMostOneNewline(stripped, pos);
      if (wsPath < stripped.length && stripped[wsPath] === '{' && delimMap.braceEnd[wsPath] > wsPath) {
        const graphic = stripped.slice(wsPath + 1, delimMap.braceEnd[wsPath] - 1).trim();
        const widthM = /\bwidth[ \t]*=[ \t]*([^,\]]+)/.exec(optSpec);
        const rawWidthSpec = widthM ? widthM[1].trim() : '';
        let normalizedTextwidthRatio = null;
        if (rawWidthSpec) {
          const ratioM = /^(\d*\.?\d+)?[ \t]*\\(?:textwidth|linewidth|columnwidth)\b/.exec(rawWidthSpec);
          if (ratioM) {
            normalizedTextwidthRatio = ratioM[1] !== undefined && ratioM[1] !== '' ? Number(ratioM[1]) : 1.0;
          }
        }
        figureWidths.push({
          file,
          line: lineOf(gIdx),
          graphic,
          rawWidthSpec,
          normalizedTextwidthRatio,
        });
        gCursor = delimMap.braceEnd[wsPath];
      } else {
        gCursor = afterG;
      }
    }
  }

  // Lookup helper for resolving \input{target} across in-memory prepared entries
  const byExactLow = new Map(prepared.map((p) => [p.fileLow, p]));
  const resolveInputTarget = (parentFile, rawTarget) => {
    const cleanTarget = String(rawTarget || '').trim().replace(/\\/g, '/').replace(/^\.\//, '');
    if (!cleanTarget) return null;
    const withExt = /\.[A-Za-z0-9]+$/.test(cleanTarget) ? cleanTarget : `${cleanTarget}.tex`;
    const parentDirIdx = parentFile.lastIndexOf('/');
    const parentDir = parentDirIdx >= 0 ? parentFile.slice(0, parentDirIdx) : '';
    const candidates = [];
    if (parentDir) candidates.push(`${parentDir}/${withExt}`.toLowerCase());
    candidates.push(withExt.toLowerCase());

    for (const cand of candidates) {
      // Collapse simple a/b/../c segments linearly
      const parts = [];
      for (const seg of cand.split('/')) {
        if (!seg || seg === '.') continue;
        if (seg === '..') parts.pop();
        else parts.push(seg);
      }
      const normCand = parts.join('/');
      if (byExactLow.has(normCand)) return byExactLow.get(normCand);
      const suffixMatches = prepared.filter((p) => p.fileLow.endsWith(`/${normCand}`));
      if (suffixMatches.length === 1) return suffixMatches[0];
    }
    return null;
  };

  let activeChapter = null;
  let stoppedAtBackmatter = false;
  const visitedFiles = new Set();

  const addWordsToCanonicalSection = (role, words, file, line) => {
    if (!role || !Object.prototype.hasOwnProperty.call(sections, role)) return;
    const slot = sections[role];
    if (!slot.found) {
      slot.found = true;
      slot.file = file;
      slot.line = line;
      slot.words = words;
    } else {
      slot.words += words;
    }
  };

  const openNewChapter = (rawTitle, file, line) => {
    const cleanTitle = cleanTexHeadingPlain(rawTitle);
    const canonicalRole = classifyCanonicalChapterHeading(rawTitle, '');
    const baseSlug = slugifyChapterTitle(rawTitle, chapters.length + 1);
    let slug = baseSlug;
    let suffix = 2;
    while (usedSlugs.has(slug)) {
      slug = `${baseSlug}-${suffix++}`;
    }
    usedSlugs.add(slug);
    const ch = {
      index: chapters.length + 1,
      slug,
      title: cleanTitle || baseSlug,
      canonicalRole,
      file,
      line,
      words: 0,
    };
    chapters.push(ch);
    activeChapter = ch;
    if (canonicalRole && canonicalRole !== 'abstract' && !sections[canonicalRole].found) {
      sections[canonicalRole].found = true;
      sections[canonicalRole].file = file;
      sections[canonicalRole].line = line;
    }
    return ch;
  };

  const accumulateProseChunk = (texChunk, file, line) => {
    if (!texChunk || !texChunk.trim()) return;
    const w = countCleanTexWordsLinear(texChunk);
    if (w <= 0) return;
    if (activeChapter) {
      activeChapter.words += w;
      if (activeChapter.canonicalRole && activeChapter.canonicalRole !== 'abstract') {
        addWordsToCanonicalSection(activeChapter.canonicalRole, w, activeChapter.file, activeChapter.line);
      }
    } else {
      // Standalone shard without \section header: infer role from filename stem
      const role = classifyCanonicalChapterHeading('', file);
      if (role === 'abstract') {
        addWordsToCanonicalSection('abstract', w, file, line);
      } else {
        const stem = (file.split('/').pop() || 'shard').replace(/\.tex$/i, '');
        const ch = openNewChapter(stem, file, line);
        ch.canonicalRole = role;
        ch.words += w;
        if (role) addWordsToCanonicalSection(role, w, file, line);
      }
    }
  };

  const processEntryInOrder = (p, depth) => {
    if (depth > 16 || stoppedAtBackmatter || visitedFiles.has(p.idx)) return;
    visitedFiles.add(p.idx);

    const { stripped, delimMap, lineOf, file } = p;
    let startPos = 0;
    const bDoc = stripped.indexOf('\\begin{document}');
    if (bDoc >= 0) startPos = bDoc + 16;

    // Extract abstract if present in this file and blank its span from body processing
    let working = stripped;
    let wMap = delimMap;
    if (!sections.abstract.found) {
      const absBegin = working.indexOf('\\begin{abstract}', startPos);
      if (absBegin >= 0) {
        const absEnd = working.indexOf('\\end{abstract}', absBegin + 16);
        if (absEnd > absBegin) {
          const bodyStart = skipOptionalBracketsO1(working, absBegin + 16, wMap.bracketEnd, 1);
          const absWords = countCleanTexWordsLinear(working.slice(bodyStart, absEnd));
          if (absWords > 0) {
            sections.abstract = { found: true, words: absWords, file, line: lineOf(absBegin) };
          }
          working = applyBlankRangesLinear(working, [[absBegin, absEnd + 14]]);
          wMap = buildDelimiterMatchMap(working);
        }
      } else {
        const absCmdM = /\\abstract[ \t]*\{/.exec(working.slice(startPos));
        if (absCmdM) {
          const cmdIdx = startPos + absCmdM.index;
          const openB = cmdIdx + absCmdM[0].length - 1;
          if (wMap.braceEnd[openB] > openB) {
            const absWords = countCleanTexWordsLinear(working.slice(openB + 1, wMap.braceEnd[openB] - 1));
            if (absWords > 0) {
              sections.abstract = { found: true, words: absWords, file, line: lineOf(cmdIdx) };
            }
            working = applyBlankRangesLinear(working, [[cmdIdx, wMap.braceEnd[openB]]]);
            wMap = buildDelimiterMatchMap(working);
          }
        } else if (/(?:^|\/)(?:\d+[-_])?abstract\.tex$/i.test(file)) {
          const absWords = countCleanTexWordsLinear(working.slice(startPos));
          if (absWords > 0) {
            sections.abstract = { found: true, words: absWords, file, line: 1 };
          }
          return;
        }
      }
    }

    // Collect top-level structural events in `working` from `startPos`:
    // - \section*?[opt]{title}
    // - \input{target} / \include{target} / \subfile{target}
    // - Backmatter stop commands (\appendix, \bibliography, \end{document}, \begin{appendix|thebibliography|acks|acknowledgments})
    const events = [];
    const codeRanges = collectEnvironmentRangesLinear(working, CODE_ONLY_ENVS);
    let codePtr = 0;
    const isInsideCode = (pos) => {
      while (codePtr < codeRanges.length && codeRanges[codePtr][1] <= pos) codePtr++;
      return codePtr < codeRanges.length && pos >= codeRanges[codePtr][0] && pos < codeRanges[codePtr][1];
    };

    let i = startPos;
    const n = working.length;
    while (i < n) {
      if (working.charCodeAt(i) === 92 && i + 1 < n && /[A-Za-z@]/.test(working[i + 1])) {
        if (isInsideCode(i)) {
          i += 2;
          continue;
        }
        let j = i + 2;
        while (j < n && /[A-Za-z@]/.test(working[j])) j++;
        const cmd = working.slice(i + 1, j);
        const afterCmd = working[j] === '*' ? j + 1 : j;

        if (cmd === 'section') {
          const afterOpt = skipOptionalBracketsO1(working, afterCmd, wMap.bracketEnd, 1);
          const ws = skipSpacesWithAtMostOneNewline(working, afterOpt);
          if (ws < n && working[ws] === '{' && wMap.braceEnd[ws] > ws) {
            const rawTitle = working.slice(ws + 1, wMap.braceEnd[ws] - 1);
            events.push({
              kind: NON_BODY_STOP_HEADING_RE.test(cleanTexHeadingPlain(rawTitle)) ? 'STOP' : 'SECTION',
              start: i,
              end: wMap.braceEnd[ws],
              rawTitle,
              line: lineOf(i),
            });
            i = wMap.braceEnd[ws];
            continue;
          }
        } else if (cmd === 'input' || cmd === 'include' || cmd === 'subfile') {
          const ws = skipInlineSpaces(working, afterCmd);
          if (ws < n && working[ws] === '{' && wMap.braceEnd[ws] > ws) {
            const targetSpec = working.slice(ws + 1, wMap.braceEnd[ws] - 1);
            events.push({
              kind: 'INPUT',
              start: i,
              end: wMap.braceEnd[ws],
              targetSpec,
              line: lineOf(i),
            });
            i = wMap.braceEnd[ws];
            continue;
          }
        } else if (cmd === 'appendix' || cmd === 'bibliography') {
          events.push({ kind: 'STOP', start: i, end: afterCmd, line: lineOf(i) });
          break;
        } else if (cmd === 'begin' || cmd === 'end') {
          const ws = skipInlineSpaces(working, afterCmd);
          if (ws < n && working[ws] === '{' && wMap.braceEnd[ws] > ws) {
            const envName = working.slice(ws + 1, wMap.braceEnd[ws] - 1).trim();
            if (
              (cmd === 'end' && envName === 'document') ||
              (cmd === 'begin' &&
                (envName === 'appendix' ||
                  envName === 'thebibliography' ||
                  envName === 'acks' ||
                  envName === 'acknowledgments' ||
                  envName === 'acknowledgements'))
            ) {
              events.push({ kind: 'STOP', start: i, end: wMap.braceEnd[ws], line: lineOf(i) });
              break;
            }
            i = wMap.braceEnd[ws];
            continue;
          }
        }
        i = afterCmd;
        continue;
      }
      i++;
    }

    let cursor = startPos;
    for (const ev of events) {
      if (stoppedAtBackmatter) break;
      if (ev.start > cursor) {
        accumulateProseChunk(working.slice(cursor, ev.start), file, lineOf(cursor));
      }
      if (ev.kind === 'STOP') {
        stoppedAtBackmatter = true;
        cursor = n;
        break;
      }
      if (ev.kind === 'SECTION') {
        openNewChapter(ev.rawTitle, file, ev.line);
        cursor = ev.end;
      } else if (ev.kind === 'INPUT') {
        const child = resolveInputTarget(file, ev.targetSpec);
        if (child) {
          processEntryInOrder(child, depth + 1);
        }
        cursor = ev.end;
      }
    }

    if (!stoppedAtBackmatter && cursor < n) {
      accumulateProseChunk(working.slice(cursor), file, lineOf(cursor));
    }
  };

  // Start from \documentclass / \begin{document} entry if present, then any remaining unvisited entries
  const rootEntries = prepared.filter((p) => /\\documentclass(?![A-Za-z@])|\\begin\{document\}/.test(p.stripped));
  if (rootEntries.length > 0) {
    processEntryInOrder(rootEntries[0], 0);
  }
  for (const p of prepared) {
    if (!visitedFiles.has(p.idx) && !stoppedAtBackmatter) {
      // Skip secondary standalone \documentclass files when a primary root document was already processed
      if (rootEntries.length > 0 && /\\documentclass(?![A-Za-z@])/.test(p.stripped)) continue;
      processEntryInOrder(p, 0);
    }
  }

  return {
    sections,
    chapters,
    figureWidths,
  };
}

function normalizeBudgetKeyAlias(rawKey) {
  const k = String(rawKey || '').trim().toLowerCase().replace(/[-\s]+/g, '_');
  if (!k) return null;
  if (k === 'abstract' || k === 'summary') return 'abstract';
  if (k === 'intro' || k === 'introduction') return 'introduction';
  if (k === 'related' || k === 'related_work' || k === 'related_works' || k === 'background' || k === 'preliminaries' || k === 'literature_review') {
    return 'related_work';
  }
  if (k === 'method' || k === 'methods' || k === 'methodology' || k === 'approach' || k === 'proposed_method' || k === 'framework') {
    return 'method';
  }
  if (k === 'exp' || k === 'experiment' || k === 'experiments' || k === 'evaluation' || k === 'results' || k === 'empirical_evaluation') {
    return 'experiments';
  }
  if (k === 'conclu' || k === 'conclusion' || k === 'conclusions' || k === 'discussion_and_conclusion') {
    return 'conclusion';
  }
  return null;
}

function parseBudgetRangeSpec(rawSpec) {
  if (rawSpec === null || rawSpec === undefined) return null;
  if (typeof rawSpec === 'number' && Number.isFinite(rawSpec) && rawSpec > 0) {
    return { min: Math.floor(rawSpec * 0.8), max: Math.ceil(rawSpec * 1.2) };
  }
  if (Array.isArray(rawSpec) && rawSpec.length >= 2) {
    const min = Number(rawSpec[0]);
    const max = Number(rawSpec[1]);
    if (Number.isFinite(min) && Number.isFinite(max) && min >= 0 && max >= min) {
      return { min: Math.floor(min), max: Math.ceil(max) };
    }
    return null;
  }
  if (typeof rawSpec === 'string') {
    const m = /(\d{1,5})[ \t]*(?:--|[-–—~～]|to)[ \t]*(\d{2,5})/i.exec(rawSpec);
    if (m) {
      const min = Number(m[1]);
      const max = Number(m[2]);
      if (max >= min) return { min, max };
    }
    const single = /^\s*(\d{2,5})(?:\s*words?)?\s*$/i.exec(rawSpec);
    if (single) {
      const n = Number(single[1]);
      if (n > 0) return { min: Math.floor(n * 0.8), max: Math.ceil(n * 1.2) };
    }
    return null;
  }
  if (isPlainObject(rawSpec)) {
    const rawMin = rawSpec.min ?? rawSpec.min_words ?? rawSpec.minWords;
    const rawMax = rawSpec.max ?? rawSpec.max_words ?? rawSpec.maxWords;
    const rawTarget = rawSpec.target ?? rawSpec.target_words ?? rawSpec.targetWords;
    if (rawMin !== undefined || rawMax !== undefined) {
      const min = rawMin !== undefined ? Number(rawMin) : 0;
      const max = rawMax !== undefined ? Number(rawMax) : Number.POSITIVE_INFINITY;
      if (Number.isFinite(min) && min >= 0 && (max === Number.POSITIVE_INFINITY || (Number.isFinite(max) && max >= min))) {
        return { min: Math.floor(min), max: max === Number.POSITIVE_INFINITY ? max : Math.ceil(max) };
      }
      return null;
    }
    if (rawTarget !== undefined) {
      const n = Number(rawTarget);
      if (Number.isFinite(n) && n > 0) return { min: Math.floor(n * 0.8), max: Math.ceil(n * 1.2) };
    }
  }
  return null;
}

function extractBudgetsFromMapObject(obj) {
  const out = Object.create(null);
  if (!isPlainObject(obj)) return out;
  for (const [k, v] of Object.entries(obj)) {
    const canon = normalizeBudgetKeyAlias(k);
    if (!canon) continue;
    const parsed = parseBudgetRangeSpec(v);
    if (parsed) out[canon] = parsed;
  }
  return out;
}

function parseMarkdownChapterWordRanges(mdText, { onlyExemplar = false } = {}) {
  const out = Object.create(null);
  if (typeof mdText !== 'string' || !mdText.trim()) return out;
  const lines = mdText.replace(/\r\n?/g, '\n').split('\n');
  let activeHeadingRole = null;
  let inExemplarBlock = false;

  for (const rawLn of lines) {
    const ln = rawLn.trim();
    if (!ln) continue;
    const hM = /^#{1,4}[ \t]+(.+)$/.exec(ln);
    if (hM) {
      const hText = hM[1].trim();
      inExemplarBlock = /\b(?:exemplar|reference[ \t]+papers?|范文(?:统计|实测)?)\b/i.test(hText);
      activeHeadingRole =
        normalizeBudgetKeyAlias(hText) ||
        classifyCanonicalChapterHeading(hText, '');
      continue;
    }
    const lineIsExemplar = inExemplarBlock || /\b(?:exemplar_range|exemplar[ \t]+range|范文(?:统计|区间|词数))\b/i.test(ln);
    if (onlyExemplar && !lineIsExemplar) continue;
    if (!onlyExemplar && lineIsExemplar) continue;

    // Check table row or inline key: range (e.g. `| Introduction | 750-1350 |` or `- **Method**: 1100–2600 words`)
    const rangeM = /(\d{2,5})[ \t]*(?:--|[-–—~～]|to)[ \t]*(\d{2,5})(?:[ \t]*words?|[ \t]*词)?/i.exec(ln);
    if (!rangeM) continue;
    const min = Number(rangeM[1]);
    const max = Number(rangeM[2]);
    if (!(max >= min && max >= 50 && max <= 25000)) continue;

    const prefixBeforeRange = ln.slice(0, rangeM.index);
    let role = null;
    for (const seg of prefixBeforeRange.split(/[|:*-]+/)) {
      const cand = normalizeBudgetKeyAlias(seg) || classifyCanonicalChapterHeading(seg, '');
      if (cand) {
        role = cand;
        break;
      }
    }
    if (
      !role &&
      activeHeadingRole &&
      /(?:word[_ -]?(?:budget|range|count|limit)|target[_ -]?words?|exemplar_range|词数(?:区间|范围|预算|要求|限制))/i.test(ln)
    ) {
      role = activeHeadingRole;
    }
    if (role && !out[role]) {
      out[role] = { min, max };
    }
  }
  return out;
}

/**
 * 2b. `resolveFirstWriteChapterBudgets(opts)` (`AC-160-16`)
 * Resolves dynamic [min, max] prose word budgets across all 6 canonical chapters using the
 * 3-tier priority waterfall:
 *   P1 (user explicit / author-decisions / task-card / writing-standards) >
 *   P2 (exemplar statistical ranges in venue-profile / writing-standard) >
 *   P3 (built-in journal vs conference defaults)
 */
export function resolveFirstWriteChapterBudgets({
  explicitBudgets = null,
  authorDecisions = null,
  taskCard = null,
  writingStandardsTexts = null,
  venueProfile = null,
  documentClass = 'article',
  classOptions = '',
  preambleTex = '',
} = {}) {
  // 1. Detect venueTier ('journal' vs 'conference')
  let venueTier = 'journal';
  const expMode = typeof explicitBudgets === 'string' ? explicitBudgets.trim().toLowerCase() : '';
  const vpType = String(venueProfile?.venue_type || venueProfile?.venueType || '').trim().toLowerCase();
  const maxMainPages = Number(venueProfile?.max_main_pages ?? venueProfile?.maxMainPages);
  if (expMode === 'conference' || (isPlainObject(explicitBudgets) && String(explicitBudgets.venueTier || explicitBudgets.tier || '').toLowerCase() === 'conference')) {
    venueTier = 'conference';
  } else if (expMode === 'journal' || (isPlainObject(explicitBudgets) && String(explicitBudgets.venueTier || explicitBudgets.tier || '').toLowerCase() === 'journal')) {
    venueTier = 'journal';
  } else if (
    vpType === 'conference' ||
    (Number.isFinite(maxMainPages) && maxMainPages > 0 && maxMainPages <= 11) ||
    /^llncs$/i.test(String(documentClass || '')) ||
    (/^IEEEtran$/i.test(String(documentClass || '')) && /\bconference\b/i.test(String(classOptions || ''))) ||
    (/^acmart$/i.test(String(documentClass || '')) && /\bsigconf\b/i.test(String(classOptions || ''))) ||
    /\\usepackage[ \t]*(?:\[[^\]]*\])?[ \t]*\{[^}]*\b(?:neurips|iclr|icml|cvpr|iccv|eccv|aaai|ijcai|acl|emnlp|naacl|kdd)\w*\b[^}]*\}/i.test(
      String(preambleTex || '')
    )
  ) {
    venueTier = 'conference';
  }

  // Collect P1 candidates in sub-priority order: explicitBudgets > authorDecisions > taskCard > writingStandards
  const p1Explicit = isPlainObject(explicitBudgets)
    ? extractBudgetsFromMapObject(explicitBudgets.chapters || explicitBudgets.chapter_word_budgets || explicitBudgets.budgets || explicitBudgets)
    : Object.create(null);

  const p1Author = isPlainObject(authorDecisions)
    ? extractBudgetsFromMapObject(
        authorDecisions.chapter_word_budgets ||
          authorDecisions.chapterBudgets ||
          authorDecisions.word_budgets ||
          authorDecisions.budgets ||
          authorDecisions
      )
    : Object.create(null);

  const p1TaskCard = Object.create(null);
  if (isPlainObject(taskCard)) {
    const topTc = extractBudgetsFromMapObject(
      taskCard.chapter_word_budgets || taskCard.chapterBudgets || taskCard.word_budgets
    );
    Object.assign(p1TaskCard, topTc);
    if (Array.isArray(taskCard.sections)) {
      const grouped = new Map();
      for (const sec of taskCard.sections) {
        if (!isPlainObject(sec)) continue;
        const role =
          normalizeBudgetKeyAlias(sec.canonical_chapter || sec.chapter_key || sec.canonicalRole) ||
          classifyCanonicalChapterHeading(sec.title || sec.heading || '', sec.file || sec.tex_path || sec.section_id || sec.id || '');
        if (!role || p1TaskCard[role]) continue;
        const spec =
          sec.word_budget ??
          (sec.min_words !== undefined || sec.max_words !== undefined || sec.minWords !== undefined || sec.maxWords !== undefined
            ? {
                min: sec.min_words ?? sec.minWords,
                max: sec.max_words ?? sec.maxWords,
              }
            : sec.target_words ?? sec.targetWords);
        const parsed = parseBudgetRangeSpec(spec);
        if (!grouped.has(role)) grouped.set(role, { allHaveBudget: true, minSum: 0, maxSum: 0, count: 0 });
        const acc = grouped.get(role);
        acc.count++;
        if (!parsed) {
          acc.allHaveBudget = false;
        } else {
          acc.minSum += parsed.min;
          acc.maxSum = acc.maxSum === Number.POSITIVE_INFINITY || parsed.max === Number.POSITIVE_INFINITY ? Number.POSITIVE_INFINITY : acc.maxSum + parsed.max;
        }
      }
      for (const [role, acc] of grouped.entries()) {
        if (acc.count > 0 && acc.allHaveBudget && !p1TaskCard[role]) {
          p1TaskCard[role] = { min: acc.minSum, max: acc.maxSum };
        }
      }
    }
  }

  const p1WritingStd = Object.create(null);
  if (isPlainObject(writingStandardsTexts)) {
    if (Array.isArray(writingStandardsTexts.sectionMds)) {
      for (const smd of writingStandardsTexts.sectionMds) {
        if (!isPlainObject(smd) || typeof smd.text !== 'string') continue;
        const fileRole =
          normalizeBudgetKeyAlias(smd.name) ||
          classifyCanonicalChapterHeading('', String(smd.name || '').replace(/^std-\d+[-_]?/i, ''));
        const parsedMap = parseMarkdownChapterWordRanges(smd.text, { onlyExemplar: false });
        if (fileRole && parsedMap[fileRole]) {
          p1WritingStd[fileRole] = parsedMap[fileRole];
        } else if (fileRole) {
          const directM = /(?:word[_ -]?(?:budget|range|count|limit)|target[_ -]?words?|词数(?:区间|范围|预算|要求|限制))[^\n0-9]{0,30}(\d{2,5})[ \t]*(?:--|[-–—~～]|to)[ \t]*(\d{2,5})/i.exec(
            smd.text
          );
          if (directM && Number(directM[2]) >= Number(directM[1])) {
            p1WritingStd[fileRole] = { min: Number(directM[1]), max: Number(directM[2]) };
          }
        }
        for (const [rk, rv] of Object.entries(parsedMap)) {
          if (!p1WritingStd[rk]) p1WritingStd[rk] = rv;
        }
      }
    }
    if (typeof writingStandardsTexts.mainMd === 'string') {
      const mainMap = parseMarkdownChapterWordRanges(writingStandardsTexts.mainMd, { onlyExemplar: false });
      for (const [rk, rv] of Object.entries(mainMap)) {
        if (!p1WritingStd[rk]) p1WritingStd[rk] = rv;
      }
    }
  }

  // Collect P2 candidates (exemplar statistical word ranges)
  const p2Exemplar = Object.create(null);
  if (isPlainObject(venueProfile)) {
    for (const field of [
      'exemplar_chapter_word_ranges',
      'exemplar_word_budgets',
      'reference_word_budgets',
      'exemplarChapterWordRanges',
      'chapter_word_budgets',
      'chapterBudgets',
    ]) {
      if (isPlainObject(venueProfile[field])) {
        const extracted = extractBudgetsFromMapObject(venueProfile[field]);
        for (const [rk, rv] of Object.entries(extracted)) {
          if (!p2Exemplar[rk]) p2Exemplar[rk] = rv;
        }
      }
    }
  }
  if (isPlainObject(writingStandardsTexts) && typeof writingStandardsTexts.mainMd === 'string') {
    const exMdMap = parseMarkdownChapterWordRanges(writingStandardsTexts.mainMd, { onlyExemplar: true });
    for (const [rk, rv] of Object.entries(exMdMap)) {
      if (!p2Exemplar[rk]) p2Exemplar[rk] = rv;
    }
  }

  // Merge P1 > P2 > P3 per canonical chapter
  const budgets = Object.create(null);
  const tierDefaults = DEFAULT_CHAPTER_BUDGETS[venueTier];
  for (const key of CANONICAL_CHAPTER_KEYS) {
    if (p1Explicit[key]) {
      budgets[key] = { ...p1Explicit[key], sourceTier: 1, source: 'explicit' };
    } else if (p1Author[key]) {
      budgets[key] = { ...p1Author[key], sourceTier: 1, source: 'author-decisions' };
    } else if (p1TaskCard[key]) {
      budgets[key] = { ...p1TaskCard[key], sourceTier: 1, source: 'section-task-cards' };
    } else if (p1WritingStd[key]) {
      budgets[key] = { ...p1WritingStd[key], sourceTier: 1, source: 'writing-standards' };
    } else if (p2Exemplar[key]) {
      budgets[key] = { ...p2Exemplar[key], sourceTier: 2, source: 'exemplar-stats' };
    } else {
      budgets[key] = { min: tierDefaults[key].min, max: tierDefaults[key].max, sourceTier: 3, source: `default-${venueTier}` };
    }
  }

  return {
    venueTier,
    budgets,
  };
}

function lookupChapterOverride(overridesMap, candidateKeys) {
  if (!isPlainObject(overridesMap)) return null;
  const lowered = new Map();
  for (const [k, v] of Object.entries(overridesMap)) {
    if (isPlainObject(v)) lowered.set(k.trim().toLowerCase().replace(/\\/g, '/'), v);
  }
  for (const ck of candidateKeys) {
    if (!ck) continue;
    const norm = String(ck).trim().toLowerCase().replace(/\\/g, '/');
    if (lowered.has(norm)) return lowered.get(norm);
    const alias = normalizeBudgetKeyAlias(norm);
    if (alias && lowered.has(alias)) return lowered.get(alias);
  }
  return null;
}

function isChapterExempted(exemptSet, candidateKeys) {
  if (!exemptSet || exemptSet.size === 0) return false;
  for (const ck of candidateKeys) {
    if (!ck) continue;
    const norm = String(ck).trim().toLowerCase().replace(/\\/g, '/');
    if (exemptSet.has(norm)) return true;
    const alias = normalizeBudgetKeyAlias(norm);
    if (alias && exemptSet.has(alias)) return true;
    const strippedWc = norm.replace(/^(?:work\/09-revisions\/working-copy|work\/07-latex\/pass-[ab]\/build)\//, '');
    if (exemptSet.has(strippedWc)) return true;
  }
  return false;
}

function evaluateThreeTierGradientViolation({
  violations,
  label,
  file,
  line,
  curWords,
  minWords,
  maxWords,
  strictConcise = false,
  isModeE = false,
  baseWords = 0,
  exemptMax = false,
  contextTag = '',
}) {
  if (minWords === 0 && maxWords === 0) return;
  const severeFloor = minWords > 0 ? Math.floor(minWords * 0.75) : 0;

  if (!exemptMax && Number.isFinite(maxWords) && maxWords > 0 && curWords > maxWords) {
    const refDesc = isModeE
      ? `baseline ${baseWords}, allowed max ${maxWords}`
      : `allowed budget [${minWords}, ${maxWords}]${contextTag ? ` (${contextTag})` : ''}`;
    violations.push(
      makeViolation(
        file,
        line || 1,
        'M9_section_word_envelope',
        'error',
        `${label}: ${curWords} words (${refDesc})`,
        `Section "${label}" has ${curWords} net prose words, exceeding max ${maxWords} (${refDesc}); tighten prose, move detailed tables/secondary ablations/proofs to Supplementary Material / Appendix, or request Option-HITL bounded expansion`
      )
    );
    return;
  }

  if (minWords > 0 && curWords < minWords) {
    if (curWords < severeFloor) {
      if (isModeE && baseWords < 80) {
        if (baseWords >= 50) {
          violations.push(
            makeViolation(
              file,
              line || 1,
              'M9_section_word_envelope',
              strictConcise ? 'error' : 'warning',
              `${label}: ${curWords} words (baseline ${baseWords}, min ${minWords})`,
              `Section "${label}" shrank to ${curWords} words (< min ${minWords} from baseline ${baseWords}); verify no key scientific claims were dropped`
            )
          );
        }
        return;
      }
      const refDesc = isModeE
        ? `baseline ${baseWords}, min ${minWords}, severe floor ${severeFloor}`
        : `budget [${minWords}, ${maxWords}], severe floor ${severeFloor}${contextTag ? ` (${contextTag})` : ''}`;
      violations.push(
        makeViolation(
          file,
          line || 1,
          'M9_section_word_envelope',
          'error',
          `${label}: ${curWords} words (${refDesc})`,
          `Section "${label}" is severely under-length at ${curWords} net prose words (< 75% of lower bound ${minWords}, floor ${severeFloor}); restore missing derivations, experimental analysis, or core discussion`
        )
      );
    } else {
      if (isModeE && baseWords < 50) return;
      const refDesc = isModeE
        ? `baseline ${baseWords}, min ${minWords}`
        : `budget [${minWords}, ${maxWords}]${contextTag ? ` (${contextTag})` : ''}`;
      violations.push(
        makeViolation(
          file,
          line || 1,
          'M9_section_word_envelope',
          strictConcise ? 'error' : 'warning',
          `${label}: ${curWords} words (${refDesc})`,
          `Section "${label}" has ${curWords} net prose words, slightly below recommended minimum ${minWords} (${refDesc}); check for skipped reasoning steps or thin comparative analysis`
        )
      );
    }
  }
}

/**
 * 3. `scanSectionWordEnvelope(filesEntries, opts)`
 * Implements `M9_section_word_envelope` (dual-mode Mode A 3-tier dynamic budgets + Mode E full-chapter
 * `±15% / ±25%` baseline envelopes + 3-step gradient severity) and `M9_figure_width_shrinkage`.
 */
export function scanSectionWordEnvelope(
  filesEntries,
  {
    baselineProfile = null,
    exemptSections = [],
    chapterWordOverrides = null,
    firstWriteBudgets = null,
    taskCard = null,
    companionFiles = [],
    strictConcise = false,
  } = {}
) {
  const hasModeE = isPlainObject(baselineProfile);
  const hasModeA = !hasModeE && Boolean(firstWriteBudgets);
  if (!hasModeE && !hasModeA) return [];

  const allEntries = normalizeFileEntriesInput(filesEntries);
  if (allEntries.length === 0) return [];

  const mergedCompanions = [
    ...(Array.isArray(companionFiles) ? companionFiles : [...(companionFiles || [])]),
    ...(Array.isArray(baselineProfile?.companionTargets) ? baselineProfile.companionTargets : []),
  ];
  const companionNormSet = new Set(
    mergedCompanions.map((s) => String(s || '').trim().replace(/\\/g, '/').replace(/^\.\//, '').toLowerCase()).filter(Boolean)
  );
  const mainEntries = allEntries.filter((e) => !isCompanionEntryFile(e.file, companionNormSet));
  if (mainEntries.length === 0) return [];

  const exemptSet = new Set(
    (Array.isArray(exemptSections) ? exemptSections : [...(exemptSections || [])])
      .map((s) => String(s || '').trim().toLowerCase().replace(/\\/g, '/'))
      .filter(Boolean)
  );

  const current = extractManuscriptSectionMetricsLinear(mainEntries, { companionFiles: mergedCompanions });
  const violations = [];
  const hasDocRoot = mainEntries.some((e) => /\\documentclass(?![A-Za-z@])|\\begin\{document\}/.test(stripTexCommentsLinear(e.raw)));
  const scannedFileRelLowSet = new Set(
    mainEntries.map((e) =>
      String(e.file || '')
        .replace(/\\/g, '/')
        .replace(/^(?:work\/09-revisions\/working-copy|work\/07-latex\/pass-[ab]\/build)\//i, '')
        .toLowerCase()
    )
  );

  if (hasModeE) {
    // 1. Abstract: ±15% envelope (grace = 20)
    const baseAbs = baselineProfile.sections?.abstract;
    const curAbs = current.sections.abstract;
    if (isPlainObject(baseAbs) && baseAbs.found && Number(baseAbs.words) > 0) {
      const absBaseFileLow = String(baseAbs.file || '').replace(/\\/g, '/').toLowerCase();
      if (curAbs.found || hasDocRoot || (absBaseFileLow && scannedFileRelLowSet.has(absBaseFileLow))) {
        const baseWords = Number(baseAbs.words);
        const curWords = curAbs.found ? Number(curAbs.words) : 0;
        const defaultMax = Math.max(Math.ceil(baseWords * 1.15), baseWords + 20);
        const defaultMin = Math.min(Math.floor(baseWords * 0.85), Math.max(0, baseWords - 20));
        const cands = ['abstract', baseAbs.file, curAbs.file];
        const ov = lookupChapterOverride(chapterWordOverrides, cands);
        const exemptMax = !ov && isChapterExempted(exemptSet, cands);
        const maxWords = ov
          ? Number.isFinite(Number(ov.maxWords))
            ? Number(ov.maxWords)
            : Number.isFinite(Number(ov.maxRatio))
              ? Math.ceil(baseWords * Number(ov.maxRatio))
              : defaultMax
          : defaultMax;
        const minWords = ov && Number.isFinite(Number(ov.minWords)) ? Number(ov.minWords) : defaultMin;
        evaluateThreeTierGradientViolation({
          violations,
          label: 'abstract',
          file: curAbs.file || baseAbs.file || mainEntries[0].file,
          line: curAbs.line || 1,
          curWords,
          minWords,
          maxWords,
          strictConcise,
          isModeE: true,
          baseWords,
          exemptMax,
        });
      }
    }

    // 2. Body chapters: prefer baselineProfile.chapters[] when non-empty; fallback to baselineProfile.sections
    const baseChapters = Array.isArray(baselineProfile.chapters) ? baselineProfile.chapters : [];
    if (baseChapters.length > 0) {
      const matchedCurIndices = new Set();
      const baseRoleCounts = new Map();
      for (const bc of baseChapters) {
        if (bc?.canonicalRole) baseRoleCounts.set(bc.canonicalRole, (baseRoleCounts.get(bc.canonicalRole) || 0) + 1);
      }
      const curRoleCounts = new Map();
      for (const cc of current.chapters) {
        if (cc?.canonicalRole) curRoleCounts.set(cc.canonicalRole, (curRoleCounts.get(cc.canonicalRole) || 0) + 1);
      }

      for (const bChap of baseChapters) {
        if (!isPlainObject(bChap) || !(Number(bChap.words) > 0)) continue;
        const bFileLow = String(bChap.file || '').replace(/\\/g, '/').toLowerCase();

        // Match bChap to current.chapters
        let matchedCur = current.chapters.find((c, idx) => !matchedCurIndices.has(idx) && c.slug === bChap.slug);
        if (!matchedCur && bFileLow) {
          matchedCur = current.chapters.find((c, idx) => {
            if (matchedCurIndices.has(idx)) return false;
            const cFileLow = String(c.file || '')
              .replace(/\\/g, '/')
              .replace(/^(?:work\/09-revisions\/working-copy|work\/07-latex\/pass-[ab]\/build)\//i, '')
              .toLowerCase();
            return cFileLow === bFileLow && (c.canonicalRole === bChap.canonicalRole || current.chapters.length === baseChapters.length);
          });
        }
        if (
          !matchedCur &&
          bChap.canonicalRole &&
          baseRoleCounts.get(bChap.canonicalRole) === 1 &&
          curRoleCounts.get(bChap.canonicalRole) === 1
        ) {
          matchedCur = current.chapters.find((c, idx) => !matchedCurIndices.has(idx) && c.canonicalRole === bChap.canonicalRole);
        }
        if (matchedCur) {
          matchedCurIndices.add(current.chapters.indexOf(matchedCur));
        }

        // Skip unscanned files during single-shard Mode E lint
        if (!matchedCur && !hasDocRoot && (!bFileLow || !scannedFileRelLowSet.has(bFileLow))) {
          continue;
        }

        const baseWords = Number(bChap.words);
        const curWords = matchedCur ? Number(matchedCur.words) : 0;
        const isConclusion = bChap.canonicalRole === 'conclusion';
        const ratio = isConclusion ? 0.15 : 0.25;
        const grace = isConclusion ? 30 : 35;
        const defaultMax = Math.max(Math.ceil(baseWords * (1 + ratio)), baseWords + grace);
        const defaultMin = Math.min(Math.floor(baseWords * (1 - ratio)), Math.max(0, baseWords - grace));

        const cands = [bChap.slug, bChap.canonicalRole, bChap.file, matchedCur?.slug, matchedCur?.file];
        const ov = lookupChapterOverride(chapterWordOverrides, cands);
        const exemptMax = !ov && isChapterExempted(exemptSet, cands);
        const maxWords = ov
          ? Number.isFinite(Number(ov.maxWords))
            ? Number(ov.maxWords)
            : Number.isFinite(Number(ov.maxRatio))
              ? Math.ceil(baseWords * Number(ov.maxRatio))
              : defaultMax
          : defaultMax;
        const minWords = ov && Number.isFinite(Number(ov.minWords)) ? Number(ov.minWords) : defaultMin;

        const rawTitleLabel = bChap.title || (isConclusion ? 'Conclusion' : bChap.canonicalRole || bChap.slug);
        const tagParts = [];
        if (bChap.canonicalRole && bChap.canonicalRole.toLowerCase() !== String(rawTitleLabel).toLowerCase()) {
          tagParts.push(bChap.canonicalRole);
        }
        if (bChap.slug && bChap.slug.toLowerCase() !== String(rawTitleLabel).toLowerCase() && !tagParts.includes(bChap.slug)) {
          tagParts.push(bChap.slug);
        }
        const displayLabel = tagParts.length > 0 ? `${rawTitleLabel} (${tagParts.join('/')})` : rawTitleLabel;
        evaluateThreeTierGradientViolation({
          violations,
          label: displayLabel,
          file: matchedCur?.file || bChap.file || mainEntries[0].file,
          line: matchedCur?.line || bChap.line || 1,
          curWords,
          minWords,
          maxWords,
          strictConcise,
          isModeE: true,
          baseWords,
          exemptMax,
        });
      }
    } else if (isPlainObject(baselineProfile.sections)) {
      // Fallback for synthetic baselineProfile fixtures without chapters[]
      for (const [secKey, baseSec] of Object.entries(baselineProfile.sections)) {
        if (secKey === 'abstract' || !isPlainObject(baseSec) || !baseSec.found || !(Number(baseSec.words) > 0)) continue;
        const curSec = current.sections[secKey];
        const bFileLow = String(baseSec.file || '').replace(/\\/g, '/').toLowerCase();
        if (!curSec?.found && !hasDocRoot && (!bFileLow || !scannedFileRelLowSet.has(bFileLow))) continue;

        const baseWords = Number(baseSec.words);
        const curWords = curSec?.found ? Number(curSec.words) : 0;
        const isConclusion = secKey === 'conclusion';
        const ratio = isConclusion ? 0.15 : 0.25;
        const grace = isConclusion ? 30 : 35;
        const defaultMax = Math.max(Math.ceil(baseWords * (1 + ratio)), baseWords + grace);
        const defaultMin = Math.min(Math.floor(baseWords * (1 - ratio)), Math.max(0, baseWords - grace));

        const cands = [secKey, baseSec.file, curSec?.file];
        const ov = lookupChapterOverride(chapterWordOverrides, cands);
        const exemptMax = !ov && isChapterExempted(exemptSet, cands);
        const maxWords = ov
          ? Number.isFinite(Number(ov.maxWords))
            ? Number(ov.maxWords)
            : Number.isFinite(Number(ov.maxRatio))
              ? Math.ceil(baseWords * Number(ov.maxRatio))
              : defaultMax
          : defaultMax;
        const minWords = ov && Number.isFinite(Number(ov.minWords)) ? Number(ov.minWords) : defaultMin;

        evaluateThreeTierGradientViolation({
          violations,
          label: secKey,
          file: curSec?.file || baseSec.file || mainEntries[0].file,
          line: curSec?.line || 1,
          curWords,
          minWords,
          maxWords,
          strictConcise,
          isModeE: true,
          baseWords,
          exemptMax,
        });
      }
    }

    // 3. Figure width conservation against baselineProfile.figureWidths
    const baseFigs = Array.isArray(baselineProfile.figureWidths) ? baselineProfile.figureWidths : [];
    if (baseFigs.length > 0 && current.figureWidths.length > 0) {
      const byExactGraphic = new Map();
      const byBasename = new Map();
      const basenameCounts = new Map();
      for (const bf of baseFigs) {
        if (!isPlainObject(bf) || typeof bf.graphic !== 'string' || !Number.isFinite(bf.normalizedTextwidthRatio)) continue;
        const gNorm = bf.graphic.replace(/\\/g, '/');
        if (!byExactGraphic.has(gNorm)) byExactGraphic.set(gNorm, bf);
        const base = gNorm.split('/').pop();
        basenameCounts.set(base, (basenameCounts.get(base) || 0) + 1);
        byBasename.set(base, bf);
      }
      for (const cf of current.figureWidths) {
        if (!Number.isFinite(cf.normalizedTextwidthRatio) || !cf.graphic) continue;
        const gNorm = cf.graphic.replace(/\\/g, '/');
        const baseName = gNorm.split('/').pop();
        const matchedBase =
          byExactGraphic.get(gNorm) || (basenameCounts.get(baseName) === 1 ? byBasename.get(baseName) : null);
        if (matchedBase && matchedBase.normalizedTextwidthRatio - cf.normalizedTextwidthRatio > 0.0501) {
          violations.push(
            makeViolation(
              cf.file,
              cf.line || 1,
              'M9_figure_width_shrinkage',
              strictConcise ? 'error' : 'warning',
              `${cf.graphic}: ${cf.rawWidthSpec} (baseline ${matchedBase.rawWidthSpec})`,
              `Figure "${cf.graphic}" width shrank from ${matchedBase.normalizedTextwidthRatio} to ${cf.normalizedTextwidthRatio} (baseline "${matchedBase.rawWidthSpec}"); preserve baseline figure readability`
            )
          );
        }
      }
    }

    return violations;
  }

  // Mode A / B / D: First-write 3-tier dynamic chapter budgets (`AC-160-16` & `AC-160-18`)
  const resolved =
    isPlainObject(firstWriteBudgets) && isPlainObject(firstWriteBudgets.budgets)
      ? firstWriteBudgets
      : resolveFirstWriteChapterBudgets(isPlainObject(firstWriteBudgets) ? firstWriteBudgets : { explicitBudgets: firstWriteBudgets, taskCard });

  if (!hasDocRoot) {
    // Shard granularity mode: match scanned shards against taskCard.sections first
    const taskSections = Array.isArray(taskCard?.sections) ? taskCard.sections.filter(isPlainObject) : [];
    const roleShardCounts = new Map();
    for (const ts of taskSections) {
      const r =
        normalizeBudgetKeyAlias(ts.canonical_chapter || ts.chapter_key || ts.canonicalRole) ||
        classifyCanonicalChapterHeading(ts.title || ts.heading || '', ts.file || ts.tex_path || ts.section_id || ts.id || '');
      if (r) roleShardCounts.set(r, (roleShardCounts.get(r) || 0) + 1);
    }

    const matchTaskSectionForEntry = (entryFile) => {
      const fNorm = String(entryFile || '').replace(/\\/g, '/').toLowerCase();
      const fBase = fNorm.split('/').pop() || '';
      const fStem = fBase.replace(/\.tex$/i, '');
      for (const ts of taskSections) {
        const cands = [ts.file, ts.tex_path, ts.path, ts.output_file, ts.section_id, ts.id]
          .filter((x) => typeof x === 'string' && x.trim())
          .map((x) => x.trim().replace(/\\/g, '/').toLowerCase());
        for (const c of cands) {
          if (fNorm === c || fNorm.endsWith(`/${c}`) || fBase === c || fStem === c || fStem === c.replace(/\.tex$/i, '')) {
            return ts;
          }
        }
      }
      return null;
    };

    let handledAnyShardViaTaskCard = false;
    for (const entry of mainEntries) {
      const ts = matchTaskSectionForEntry(entry.file);
      if (!ts) continue;
      handledAnyShardViaTaskCard = true;
      const curWords = countCleanTexWordsLinear(entry.raw);
      const shardSpec =
        ts.word_budget ??
        (ts.min_words !== undefined || ts.max_words !== undefined || ts.minWords !== undefined || ts.maxWords !== undefined
          ? { min: ts.min_words ?? ts.minWords, max: ts.max_words ?? ts.maxWords }
          : ts.target_words ?? ts.targetWords);
      const shardRange = parseBudgetRangeSpec(shardSpec);
      const role =
        normalizeBudgetKeyAlias(ts.canonical_chapter || ts.chapter_key || ts.canonicalRole) ||
        classifyCanonicalChapterHeading(ts.title || ts.heading || '', ts.file || ts.tex_path || ts.section_id || entry.file);
      const shardLabel = ts.section_id || ts.id || role || entry.file;
      const cands = [shardLabel, role, entry.file];
      const exemptMax = isChapterExempted(exemptSet, cands);

      if (shardRange) {
        evaluateThreeTierGradientViolation({
          violations,
          label: shardLabel,
          file: entry.file,
          line: 1,
          curWords,
          minWords: shardRange.min,
          maxWords: shardRange.max,
          strictConcise,
          isModeE: false,
          exemptMax,
          contextTag: 'shard task-card',
        });
      } else if (role && resolved.budgets[role]) {
        const chapB = resolved.budgets[role];
        const isMultiShardChapter = (roleShardCounts.get(role) || 0) >= 2;
        evaluateThreeTierGradientViolation({
          violations,
          label: shardLabel,
          file: entry.file,
          line: 1,
          curWords,
          minWords: isMultiShardChapter ? 0 : chapB.min,
          maxWords: chapB.max,
          strictConcise,
          isModeE: false,
          exemptMax,
          contextTag: isMultiShardChapter ? `partial shard of ${role}, min exempted` : `${chapB.source}`,
        });
      }
    }

    if (handledAnyShardViaTaskCard) {
      return violations;
    }

    // Standalone shard(s) without matching taskCard entries: check ONLY the canonical chapters present in the scanned shards
    for (const key of CANONICAL_CHAPTER_KEYS) {
      const curSec = current.sections[key];
      if (!curSec?.found) continue;
      const chapB = resolved.budgets[key];
      if (!chapB) continue;
      const cands = [key, curSec.file];
      const ov = lookupChapterOverride(chapterWordOverrides, cands);
      const exemptMax = !ov && isChapterExempted(exemptSet, cands);
      const minWords = ov && Number.isFinite(Number(ov.minWords)) ? Number(ov.minWords) : chapB.min;
      const maxWords = ov && Number.isFinite(Number(ov.maxWords)) ? Number(ov.maxWords) : chapB.max;
      evaluateThreeTierGradientViolation({
        violations,
        label: key,
        file: curSec.file || mainEntries[0].file,
        line: curSec.line || 1,
        curWords: curSec.words,
        minWords,
        maxWords,
        strictConcise,
        isModeE: false,
        exemptMax,
        contextTag: `P${chapB.sourceTier}:${chapB.source}`,
      });
    }
    return violations;
  }

  // Full-manuscript granularity mode: verify all 6 canonical chapters
  for (const key of CANONICAL_CHAPTER_KEYS) {
    const chapB = resolved.budgets[key];
    if (!chapB) continue;
    const curSec = current.sections[key];
    const curWords = curSec?.found ? Number(curSec.words) : 0;
    const cands = [key, curSec?.file];
    const ov = lookupChapterOverride(chapterWordOverrides, cands);
    const exemptMax = !ov && isChapterExempted(exemptSet, cands);
    const minWords = ov && Number.isFinite(Number(ov.minWords)) ? Number(ov.minWords) : chapB.min;
    const maxWords = ov && Number.isFinite(Number(ov.maxWords)) ? Number(ov.maxWords) : chapB.max;
    evaluateThreeTierGradientViolation({
      violations,
      label: key,
      file: curSec?.file || mainEntries[0].file,
      line: curSec?.line || 1,
      curWords,
      minWords,
      maxWords,
      strictConcise,
      isModeE: false,
      exemptMax,
      contextTag: `P${chapB.sourceTier}:${chapB.source}`,
    });
  }

  return violations;
}

function unwrapFormattingForCaptionCheck(capText, delimMap) {
  let s = capText;
  // Remove \label{...}
  const labelRanges = [];
  let pos = 0;
  while (pos < s.length) {
    const lIdx = s.indexOf('\\label', pos);
    if (lIdx < 0) break;
    const afterL = lIdx + 6;
    if (afterL < s.length && /[A-Za-z@]/.test(s[afterL])) {
      pos = afterL;
      continue;
    }
    const ws = skipInlineSpaces(s, afterL);
    if (ws < s.length && s[ws] === '{' && delimMap.braceEnd[ws] > ws) {
      labelRanges.push([lIdx, delimMap.braceEnd[ws]]);
      pos = delimMap.braceEnd[ws];
    } else {
      pos = afterL;
    }
  }
  if (labelRanges.length > 0) s = applyBlankRangesLinear(s, labelRanges);
  return s;
}

/**
 * 4. `scanCaptionConciseness(rawTex, { file, allowCaptionParens, strictSubmission, strictConcise })`
 * Implements `T3_caption_conciseness` (`error`):
 *   1. Zero `\cite*` inside `\caption{...}`
 *   2. Zero `[...]` outside math mode inside `\caption{...}`
 *   3. Zero `(...)` outside math mode (unless `allowCaptionParens`, which exempts ONLY pure `(a)`, `(b)`, `(a)--(d)`)
 *   4. Single concise sentence (ignoring decimals `0.95` and standard abbreviations `Fig.`, `vs.`, `et al.`)
 */
export function scanCaptionConciseness(
  rawTex,
  { file = 'manuscript.tex', allowCaptionParens = false, strictSubmission = false, strictConcise = false } = {}
) {
  void strictConcise;
  const { stripped, lineOf, delimMap } = prepareStrippedTexDoc(rawTex);
  if (!stripped.includes('\\caption')) return [];
  const codeMasked = applyBlankRangesLinear(stripped, collectEnvironmentRangesLinear(stripped, CODE_ONLY_ENVS));
  const scanSrc = strictSubmission ? codeMasked : maskAuthorChecksAndDefsLinear(codeMasked, delimMap);
  const scanMap = scanSrc === stripped ? delimMap : buildDelimiterMatchMap(scanSrc);

  // Also skip macro definitions in preamble so helper definitions never trigger caption lint
  const defRanges = [];
  let di = 0;
  while (di < scanSrc.length) {
    if (scanSrc.charCodeAt(di) === 92 && di + 1 < scanSrc.length && /[A-Za-z@]/.test(scanSrc[di + 1])) {
      let dj = di + 2;
      while (dj < scanSrc.length && /[A-Za-z@]/.test(scanSrc[dj])) dj++;
      const dCmd = scanSrc.slice(di + 1, dj);
      const dAfter = scanSrc[dj] === '*' ? dj + 1 : dj;
      if (MACRO_DEF_COMMANDS.has(dCmd)) {
        let cur = skipInlineSpaces(scanSrc, dAfter);
        if (scanSrc[cur] === '{' && scanMap.braceEnd[cur] > cur) cur = scanMap.braceEnd[cur];
        else if (scanSrc[cur] === '\\') {
          cur++;
          while (cur < scanSrc.length && /[A-Za-z@]/.test(scanSrc[cur])) cur++;
        }
        cur = skipOptionalBracketsO1(scanSrc, cur, scanMap.bracketEnd, 2);
        const wsB = skipSpacesWithAtMostOneNewline(scanSrc, cur);
        if (wsB < scanSrc.length && scanSrc[wsB] === '{' && scanMap.braceEnd[wsB] > wsB) {
          defRanges.push([di, scanMap.braceEnd[wsB]]);
          di = scanMap.braceEnd[wsB];
          continue;
        }
      }
      di = dAfter;
      continue;
    }
    di++;
  }
  const activeSrc = applyBlankRangesLinear(scanSrc, defRanges);
  const activeMap = defRanges.length > 0 ? buildDelimiterMatchMap(activeSrc) : scanMap;

  const violations = [];
  let cursor = 0;
  while (cursor < activeSrc.length) {
    const cIdx = activeSrc.indexOf('\\caption', cursor);
    if (cIdx < 0) break;
    let afterCap = cIdx + 8;
    if (activeSrc[afterCap] === '*') afterCap++;
    if (afterCap < activeSrc.length && /[A-Za-z@]/.test(activeSrc[afterCap])) {
      cursor = afterCap;
      continue;
    }
    const afterOpt = skipOptionalBracketsO1(activeSrc, afterCap, activeMap.bracketEnd, 1);
    const ws = skipSpacesWithAtMostOneNewline(activeSrc, afterOpt);
    if (ws >= activeSrc.length || activeSrc[ws] !== '{' || activeMap.braceEnd[ws] <= ws) {
      cursor = afterCap;
      continue;
    }
    const capEnd = activeMap.braceEnd[ws];
    const capLine = lineOf(cIdx);
    const rawCapBody = activeSrc.slice(ws + 1, capEnd - 1);
    const capMap = buildDelimiterMatchMap(rawCapBody);
    const capClean = unwrapFormattingForCaptionCheck(rawCapBody, capMap);
    const mathMaskedCap = applyBlankRangesLinear(capClean, collectMathAndVerbRangesLinear(capClean));
    const mathMaskedMap = buildDelimiterMatchMap(mathMaskedCap);

    // 1. \cite* inside \caption
    const citeM = /\\(?:cite|citep|citet|citealp|citealt|citeauthor|citeyear|parencite|textcite|autocite|supercite|cites)\*?(?![A-Za-z@])/.exec(capClean);
    if (citeM) {
      violations.push(
        makeViolation(
          file,
          capLine,
          'T3_caption_conciseness',
          'error',
          citeM[0],
          'Keep \\caption{...} citation-free (0 \\cite commands); move literature attribution into the body paragraph or table cells'
        )
      );
    }

    // 2. Square brackets [...] outside math mode (excluding command optional args like \\[2pt])
    const cmdOptRanges = [];
    for (let k = 0; k < mathMaskedCap.length; k++) {
      if (mathMaskedCap.charCodeAt(k) === 92) {
        if (mathMaskedCap[k + 1] === '\\') {
          const wsB = skipInlineSpaces(mathMaskedCap, k + 2 + (mathMaskedCap[k + 2] === '*' ? 1 : 0));
          if (mathMaskedCap[wsB] === '[' && mathMaskedMap.bracketEnd[wsB] > wsB) {
            cmdOptRanges.push([wsB, mathMaskedMap.bracketEnd[wsB]]);
          }
          k++;
          continue;
        }
        if (/[A-Za-z@]/.test(mathMaskedCap[k + 1] || '')) {
          let e = k + 2;
          while (e < mathMaskedCap.length && /[A-Za-z@]/.test(mathMaskedCap[e])) e++;
          if (mathMaskedCap[e] === '*') e++;
          const afterO = skipOptionalBracketsO1(mathMaskedCap, e, mathMaskedMap.bracketEnd, 2);
          if (afterO > e) cmdOptRanges.push([e, afterO]);
          k = e - 1;
        }
      }
    }
    const bracketCapView = applyBlankRangesLinear(mathMaskedCap, cmdOptRanges);
    for (let k = 0; k < bracketCapView.length; k++) {
      if (bracketCapView.charCodeAt(k) === 92) {
        k++;
        continue;
      }
      if (bracketCapView.charCodeAt(k) === 91) {
        const bEnd = mathMaskedMap.bracketEnd[k];
        const snip = bEnd > k ? rawCapBody.slice(k, bEnd) : '[';
        violations.push(
          makeViolation(
            file,
            capLine,
            'T3_caption_conciseness',
            'error',
            snip,
            'Keep \\caption{...} free of square-bracket remarks "[...]"; move parameter notes and units into body prose'
          )
        );
        break;
      }
    }

    // 3. Parentheses (...) outside math mode
    const badParens = [];
    let pk = 0;
    while (pk < mathMaskedCap.length) {
      const ch = mathMaskedCap.charCodeAt(pk);
      if (ch === 92) {
        pk += 2;
        continue;
      }
      if (ch === 40) {
        const pEnd = mathMaskedMap.parenEnd[pk];
        if (pEnd > pk) {
          const pRaw = rawCapBody.slice(pk, pEnd).trim();
          const isPureSubfig = /^\([ \t]*[a-z][ \t]*\)$/.test(pRaw);
          if (!(allowCaptionParens && isPureSubfig)) {
            badParens.push(pRaw);
          }
          pk = pEnd;
          continue;
        }
      }
      pk++;
    }
    if (badParens.length > 0) {
      violations.push(
        makeViolation(
          file,
          capLine,
          'T3_caption_conciseness',
          'error',
          badParens[0],
          'Keep \\caption{...} free of parenthetical remarks "()"; move units, settings, and subfigure readings into the main text'
        )
      );
    }

    // 4. Multi-sentence check (>= 2 sentences)
    const sentCheck = mathMaskedCap
      .replace(/\b(?:Figs?|Eqs?|Secs?|Tabs?|Algs?|vs|et[ \t]+al|e\.g|i\.e|cf|Nos?|Vols?|Dr|Prof|St|approx|resp|wrt|w\.r\.t)\./gi, 'abbr')
      .replace(/\d\.\d/g, '0_0')
      .replace(/\\(?:textbf|textit|emph|textrm|textsf|texttt|textsc|apsrev|underline)[ \t]*\{/g, ' ')
      .replace(/[{}]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/[.?!]+$/, '')
      .trim();

    if (/[.?!][ \t]+(?:[A-Z0-9(]|\\[A-Za-z])/.test(sentCheck)) {
      violations.push(
        makeViolation(
          file,
          capLine,
          'T3_caption_conciseness',
          'error',
          rawCapBody.slice(0, 100),
          'Restrict \\caption{...} to a single concise noun-phrase sentence; move secondary explanations, settings, and takeaways into body prose'
        )
      );
    }

    cursor = capEnd;
  }

  return violations;
}

function splitTabularRowsLinear(body, delimMap) {
  const rows = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < body.length; i++) {
    const ch = body.charCodeAt(i);
    if (ch === 92) {
      if (depth === 0 && body[i + 1] === '\\') {
        rows.push({ text: body.slice(start, i), offset: start });
        let cur = i + 2;
        if (body[cur] === '*') cur++;
        const ws = skipInlineSpaces(body, cur);
        if (ws < body.length && body[ws] === '[' && delimMap.bracketEnd[ws] > ws) {
          const optInner = body.slice(ws + 1, delimMap.bracketEnd[ws] - 1).trim();
          if (/^(?:[-+]?\d*\.?\d+[ \t]*(?:pt|mm|cm|in|ex|em|bp|dd|cc|sp)|\\[A-Za-z@]+.*)$/.test(optInner)) {
            cur = delimMap.bracketEnd[ws];
          }
        }
        start = cur;
        i = cur - 1;
        continue;
      }
      i++;
      continue;
    }
    if (ch === 123) depth++;
    else if (ch === 125 && depth > 0) depth--;
  }
  if (start < body.length) rows.push({ text: body.slice(start), offset: start });
  return rows;
}

function stripAllTableRuleCommandsLinear(rowText) {
  let s = rowText.trim();
  while (s.length > 0) {
    const m = /^\\(?:toprule|midrule|bottomrule|hline|addlinespace|specialrule|cmidrule|cline|morecmidrules)(?![A-Za-z@])/.exec(s);
    if (!m) break;
    let pos = m[0].length;
    const localMap = buildDelimiterMatchMap(s);
    while (pos < s.length) {
      const ws = skipInlineSpaces(s, pos);
      if (s[ws] === '(' && localMap.parenEnd[ws] > ws) pos = localMap.parenEnd[ws];
      else if (s[ws] === '[' && localMap.bracketEnd[ws] > ws) pos = localMap.bracketEnd[ws];
      else if (s[ws] === '{' && localMap.braceEnd[ws] > ws) pos = localMap.braceEnd[ws];
      else break;
    }
    s = s.slice(pos).trim();
  }
  return s;
}

function splitRowCellsLinear(rowText) {
  const cells = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < rowText.length; i++) {
    const ch = rowText.charCodeAt(i);
    if (ch === 92) {
      i++;
      continue;
    }
    if (ch === 123) depth++;
    else if (ch === 125 && depth > 0) depth--;
    else if (depth === 0 && ch === 38) {
      cells.push({ text: rowText.slice(start, i).trim(), relOffset: start });
      start = i + 1;
    }
  }
  cells.push({ text: rowText.slice(start).trim(), relOffset: start });
  return cells;
}

function unwrapMulticolumnOrMultirowCell(cellText) {
  let cur = cellText.trim();
  for (let pass = 0; pass < 2; pass++) {
    const mcM = /^\\(multicolumn|multirow)\*?(?![A-Za-z@])/.exec(cur);
    if (!mcM) break;
    const map = buildDelimiterMatchMap(cur);
    let pos = mcM[0].length;
    pos = skipOptionalBracketsO1(cur, pos, map.bracketEnd, 2);
    // Skip first 2 brace groups ({numCols}{colSpec} or {numRows}{width})
    let ok = true;
    for (let b = 0; b < 2; b++) {
      const ws = skipInlineSpaces(cur, pos);
      if (ws < cur.length && cur[ws] === '{' && map.braceEnd[ws] > ws) {
        pos = map.braceEnd[ws];
        pos = skipOptionalBracketsO1(cur, pos, map.bracketEnd, 1);
      } else {
        ok = false;
        break;
      }
    }
    if (!ok) break;
    const wsContent = skipInlineSpaces(cur, pos);
    if (wsContent < cur.length && cur[wsContent] === '{' && map.braceEnd[wsContent] > wsContent) {
      cur = cur.slice(wsContent + 1, map.braceEnd[wsContent] - 1).trim();
    } else {
      break;
    }
  }
  return cur;
}

function visibleCellCharLength(cellText) {
  const unwrapped = unwrapMulticolumnOrMultirowCell(cellText);
  const plain = unwrapped
    .replace(/\\(?:pm|times|cdot|approx|le|leq|ge|geq|downarrow|uparrow)(?![A-Za-z@])/g, 'x')
    .replace(/\\(?:%|&|_|\$)/g, 'x')
    .replace(/\\[A-Za-z@]+\*?/g, '')
    .replace(/[${}~^]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return plain.length;
}

function parseTabularFromSlice(tabEnv, envRaw) {
  const envMap = buildDelimiterMatchMap(envRaw);
  const headM = /^\\begin\{(tabular\*?|tabularx|longtable|tblr)\}/.exec(envRaw);
  if (!headM) return null;
  let pos = headM[0].length;
  pos = skipOptionalBracketsO1(envRaw, pos, envMap.bracketEnd, 1);
  if (tabEnv === 'tabular*' || tabEnv === 'tabularx') {
    const wsW = skipSpacesWithAtMostOneNewline(envRaw, pos);
    if (wsW < envRaw.length && envRaw[wsW] === '{' && envMap.braceEnd[wsW] > wsW) {
      pos = envMap.braceEnd[wsW];
    }
    pos = skipOptionalBracketsO1(envRaw, pos, envMap.bracketEnd, 1);
  }
  const wsCol = skipSpacesWithAtMostOneNewline(envRaw, pos);
  let bodyStart = pos;
  if (wsCol < envRaw.length && envRaw[wsCol] === '{' && envMap.braceEnd[wsCol] > wsCol) {
    bodyStart = envMap.braceEnd[wsCol];
  }
  const endTag = `\\end{${tabEnv}}`;
  const endIdx = envRaw.lastIndexOf(endTag);
  const body = endIdx > bodyStart ? envRaw.slice(bodyStart, endIdx) : envRaw.slice(bodyStart);
  const bodyMap = buildDelimiterMatchMap(body);
  const rawRows = splitTabularRowsLinear(body, bodyMap);
  const rows = [];
  for (const r of rawRows) {
    const cleaned = stripAllTableRuleCommandsLinear(r.text);
    if (!cleaned) continue;
    rows.push({
      text: cleaned,
      offsetInEnv: bodyStart + r.offset,
      cells: splitRowCellsLinear(cleaned),
    });
  }
  return { bodyStart, body, rows };
}

function detectBaseFontPt(contextSlice) {
  let pt = 10;
  for (const fm of contextSlice.matchAll(/\\(tiny|scriptscriptstyle|scriptsize|footnotesize|small|normalsize)(?![A-Za-z@])/g)) {
    const cmd = fm[1];
    if (cmd === 'tiny' || cmd === 'scriptscriptstyle') pt = 5;
    else if (cmd === 'scriptsize') pt = 7;
    else if (cmd === 'footnotesize') pt = 8;
    else if (cmd === 'small') pt = 9;
    else pt = 10;
  }
  return pt;
}

function resolveTargetBoxWidthPt(wSpec, { isDoubleCol, isStarFloat, isCasSc }) {
  const s = String(wSpec || '').trim();
  const absM = /^(\d+(?:\.\d+)?)[ \t]*(pt|bp|mm|cm|in)$/i.exec(s);
  if (absM) {
    const val = Number(absM[1]);
    const unit = absM[2].toLowerCase();
    if (unit === 'pt' || unit === 'bp') return val;
    if (unit === 'mm') return val * 2.83465;
    if (unit === 'cm') return val * 28.3465;
    if (unit === 'in') return val * 72;
  }
  const relM = /^(\d*\.?\d+)?[ \t]*\\(textwidth|linewidth|columnwidth)\b/.exec(s);
  if (relM) {
    const factor = relM[1] !== undefined && relM[1] !== '' ? Number(relM[1]) : 1.0;
    const macro = relM[2];
    if (macro === 'columnwidth') return factor * 246;
    if (macro === 'textwidth') return factor * (isDoubleCol ? 504 : 430);
    // \linewidth
    if (isStarFloat) return factor * 504;
    if (isCasSc) return factor * 430;
    return factor * 246;
  }
  return isStarFloat ? 504 : 246;
}

function estimateTabularNaturalWidthPt(parsedTab, basePt) {
  if (!parsedTab || parsedTab.rows.length === 0) return 0;
  let maxCols = 0;
  for (const r of parsedTab.rows) {
    if (r.cells.length > maxCols) maxCols = r.cells.length;
  }
  if (maxCols === 0) return 0;
  const colMaxChars = new Array(maxCols).fill(0);
  for (const r of parsedTab.rows) {
    const hasMc = r.cells.some((c) => /^\\multicolumn\b/.test(c.text));
    if (hasMc && parsedTab.rows.length > 1) continue;
    for (let j = 0; j < r.cells.length; j++) {
      const len = visibleCellCharLength(r.cells[j].text);
      if (len > colMaxChars[j]) colMaxChars[j] = len;
    }
  }
  const tabcolsepPt = 6;
  let sumPt = 0;
  for (let j = 0; j < maxCols; j++) {
    sumPt += colMaxChars[j] * 0.52 * basePt + 2 * tabcolsepPt;
  }
  return sumPt;
}

/**
 * 5. `scanTableCleanlinessAndScale(rawTex, { file, documentClass, strictConcise })`
 * Implements:
 *   - `T4_extreme_tabular_resizebox` (`error`: `\tiny`/`\scriptscriptstyle` or estimated rendered font `< 6.2 pt`)
 *   - `T11_table_cell_clutter` (`error`: composite cells `10.4 (7.7%)`, in-table `[...]` notes, in-table `(...)` notes & header units)
 */
export function scanTableCleanlinessAndScale(
  rawTex,
  { file = 'manuscript.tex', documentClass = '', strictConcise = false } = {}
) {
  void strictConcise;
  const { stripped, lineOf, delimMap } = prepareStrippedTexDoc(rawTex);
  const codeMasked = applyBlankRangesLinear(stripped, collectEnvironmentRangesLinear(stripped, CODE_ONLY_ENVS));
  const maskedTex = maskAuthorChecksAndDefsLinear(codeMasked, delimMap);
  const map = maskedTex === stripped ? delimMap : buildDelimiterMatchMap(maskedTex);

  let docCls = String(documentClass || '').trim();
  let docOpts = '';
  const clsM = /\\documentclass[ \t]*(?:\[([^\]]*)\])?[ \t]*\{([^}]*)\}/.exec(maskedTex);
  if (clsM) {
    docOpts = clsM[1] || '';
    if (!docCls) docCls = (clsM[2] || '').trim();
  }
  const isDoubleCol = /\btwocolumn\b/.test(docOpts) || /^(?:IEEEtran|cas-dc)$/i.test(docCls);
  const isCasSc = /^cas-sc$/i.test(docCls);

  const violations = [];
  const starTableRanges = collectEnvironmentRangesLinear(maskedTex, ['table*', 'sidewaystable']);
  const isInsideStarTable = (pos) => starTableRanges.some(([s, e]) => pos >= s && pos <= e);

  // Part A: T4_extreme_tabular_resizebox — 1) \tiny / \scriptscriptstyle inside table or tabular environments
  const tableAndTabularRanges = collectEnvironmentRangesLinear(maskedTex, [
    'table', 'table*', 'sidewaystable', 'tabular', 'tabular*', 'tabularx', 'longtable', 'tblr',
  ]);
  const reportedTinyLines = new Set();
  for (const [tStart, tEnd] of tableAndTabularRanges) {
    const slice = maskedTex.slice(tStart, tEnd);
    for (const tm of slice.matchAll(/\\(tiny|scriptscriptstyle)(?![A-Za-z@])/g)) {
      const ln = lineOf(tStart + tm.index);
      if (reportedTinyLines.has(ln)) continue;
      reportedTinyLines.add(ln);
      violations.push(
        makeViolation(
          file,
          ln,
          'T4_extreme_tabular_resizebox',
          'error',
          tm[0],
          `Forbidden ${tm[0]} inside table (<= 5 pt < 6.2 pt minimum); use \\footnotesize or \\scriptsize with tabularx/split columns`
        )
      );
    }
  }

  // Part A: T4_extreme_tabular_resizebox — 2) \resizebox{w}{!}{...tabular...} and adjustbox{max width=w}
  let rCursor = 0;
  while (rCursor < maskedTex.length) {
    const rIdx = maskedTex.indexOf('\\resizebox', rCursor);
    if (rIdx < 0) break;
    let afterR = rIdx + 10;
    if (maskedTex[afterR] === '*') afterR++;
    if (afterR < maskedTex.length && /[A-Za-z@]/.test(maskedTex[afterR])) {
      rCursor = afterR;
      continue;
    }
    const wOpen = skipSpacesWithAtMostOneNewline(maskedTex, afterR);
    if (wOpen >= maskedTex.length || maskedTex[wOpen] !== '{' || map.braceEnd[wOpen] <= wOpen) {
      rCursor = afterR;
      continue;
    }
    const wEnd = map.braceEnd[wOpen];
    const hOpen = skipSpacesWithAtMostOneNewline(maskedTex, wEnd);
    if (hOpen >= maskedTex.length || maskedTex[hOpen] !== '{' || map.braceEnd[hOpen] <= hOpen) {
      rCursor = wEnd;
      continue;
    }
    const hEnd = map.braceEnd[hOpen];
    const bOpen = skipSpacesWithAtMostOneNewline(maskedTex, hEnd);
    if (bOpen >= maskedTex.length || maskedTex[bOpen] !== '{' || map.braceEnd[bOpen] <= bOpen) {
      rCursor = hEnd;
      continue;
    }
    const bEnd = map.braceEnd[bOpen];
    const wArg = maskedTex.slice(wOpen + 1, wEnd - 1).trim();
    const boxBody = maskedTex.slice(bOpen + 1, bEnd - 1);
    const tabM = /\\begin\{(tabular\*?|tabularx|tblr)\}/.exec(boxBody);
    if (tabM) {
      const contextBefore = maskedTex.slice(Math.max(0, rIdx - 240), bOpen + tabM.index);
      const basePt = detectBaseFontPt(contextBefore);
      const parsedTab = parseTabularFromSlice(tabM[1], boxBody.slice(tabM.index));
      const estNaturalPt = estimateTabularNaturalWidthPt(parsedTab, basePt);
      const targetWidthPt = resolveTargetBoxWidthPt(wArg, {
        isDoubleCol,
        isStarFloat: isInsideStarTable(rIdx),
        isCasSc,
      });
      if (estNaturalPt > 0 && targetWidthPt > 0) {
        const estRenderedPt = basePt * Math.min(1, targetWidthPt / estNaturalPt);
        if (estRenderedPt < 6.2) {
          violations.push(
            makeViolation(
              file,
              lineOf(rIdx),
              'T4_extreme_tabular_resizebox',
              'error',
              `\\resizebox{${wArg}}{!} (~${estRenderedPt.toFixed(2)}pt < 6.2pt)`,
              `\\resizebox shrinks table to ~${estRenderedPt.toFixed(2)} pt (< 6.2 pt floor; natural ~${Math.round(estNaturalPt)} pt into ~${Math.round(targetWidthPt)} pt); use tabularx wrapping, span two columns (table*), or move secondary columns to Supplementary Material`
            )
          );
        }
      }
    }
    rCursor = bEnd;
  }

  for (const [aStart, aEnd] of collectEnvironmentRangesLinear(maskedTex, ['adjustbox'])) {
    const adjRaw = maskedTex.slice(aStart, aEnd);
    const adjMap = buildDelimiterMatchMap(adjRaw);
    const headEnd = adjRaw.indexOf('}') + 1;
    const optWs = skipSpacesWithAtMostOneNewline(adjRaw, headEnd);
    if (optWs < adjRaw.length && adjRaw[optWs] === '{' && adjMap.braceEnd[optWs] > optWs) {
      const optStr = adjRaw.slice(optWs + 1, adjMap.braceEnd[optWs] - 1);
      const wM = /\b(?:max[ \t]+)?width[ \t]*=[ \t]*([^,}]+)/i.exec(optStr);
      const tabM = /\\begin\{(tabular\*?|tabularx|tblr)\}/.exec(adjRaw);
      if (wM && tabM) {
        const basePt = detectBaseFontPt(maskedTex.slice(Math.max(0, aStart - 240), aStart + tabM.index));
        const parsedTab = parseTabularFromSlice(tabM[1], adjRaw.slice(tabM.index));
        const estNaturalPt = estimateTabularNaturalWidthPt(parsedTab, basePt);
        const targetWidthPt = resolveTargetBoxWidthPt(wM[1].trim(), {
          isDoubleCol,
          isStarFloat: isInsideStarTable(aStart),
          isCasSc,
        });
        if (estNaturalPt > 0 && targetWidthPt > 0) {
          const estRenderedPt = basePt * Math.min(1, targetWidthPt / estNaturalPt);
          if (estRenderedPt < 6.2) {
            violations.push(
              makeViolation(
                file,
                lineOf(aStart),
                'T4_extreme_tabular_resizebox',
                'error',
                `adjustbox{${optStr}} (~${estRenderedPt.toFixed(2)}pt < 6.2pt)`,
                `adjustbox shrinks table to ~${estRenderedPt.toFixed(2)} pt (< 6.2 pt floor); restructure with tabularx, table*, or split into Supplementary Material`
              )
            );
          }
        }
      }
    }
  }

  // Part B: T11_table_cell_clutter across all tabular environments
  const tabularRanges = collectEnvironmentRangesLinear(maskedTex, ['tabular', 'tabular*', 'tabularx', 'longtable', 'tblr']);
  for (const [tabStart, tabEnd] of tabularRanges) {
    const envRaw = maskedTex.slice(tabStart, tabEnd);
    const headM = /^\\begin\{(tabular\*?|tabularx|longtable|tblr)\}/.exec(envRaw);
    if (!headM) continue;
    const parsedTab = parseTabularFromSlice(headM[1], envRaw);
    if (!parsedTab || parsedTab.rows.length === 0) continue;

    const midIdxInBody = parsedTab.body.search(/\\midrule(?![A-Za-z@])/);
    for (let rIdx = 0; rIdx < parsedTab.rows.length; rIdx++) {
      const row = parsedTab.rows[rIdx];
      const isHeaderRow =
        midIdxInBody >= 0
          ? row.offsetInEnv - parsedTab.bodyStart < midIdxInBody
          : parsedTab.rows.length >= 2 && rIdx === 0;

      for (const cellObj of row.cells) {
        const rawCell = unwrapMulticolumnOrMultirowCell(cellObj.text);
        if (!rawCell) continue;
        const cellAbsIdx = tabStart + row.offsetInEnv + cellObj.relOffset;
        const cellLine = lineOf(cellAbsIdx);

        // 1. Composite dual-metric data cell: 10.4 (7.7%) or 12.4 (0.31)
        if (!isHeaderRow) {
          const plainNumCell = rawCell
            .replace(/\\(?:textbf|mathbf|bm|underline|textit|emph|apsrev)[ \t]*\{/g, '')
            .replace(/[${}]/g, '')
            .trim();
          if (/[-+]?\d+(?:\.\d+)?[ \t]*\([ \t]*[-+]?\d+(?:\.\d+)?[ \t]*(?:\\?%|[A-Za-z]{0,4})[ \t]*\)/.test(plainNumCell)) {
            violations.push(
              makeViolation(
                file,
                cellLine,
                'T11_table_cell_clutter',
                'error',
                rawCell,
                'Split composite dual-metric cell (e.g., "10.4 (7.7%)") into two pure-number sub-columns under a grouped \\multicolumn + \\cmidrule(lr) header'
              )
            );
            continue;
          }
        }

        // Mask math spans inside cell for non-math bracket / parenthesis remark & unit checks
        const cellMathRanges = collectMathAndVerbRangesLinear(rawCell);
        const cellNoMath = applyBlankRangesLinear(rawCell, cellMathRanges);
        const cellMap = buildDelimiterMatchMap(cellNoMath);

        // Check math-wrapped header units like "Time ($\mu\mathrm{s}$)" or "Resistance $(\Omega)$"
        if (
          isHeaderRow &&
          /[A-Za-z][ \t~]*\$[ \t]*\([ \t]*(?:\\Omega|\\mu[ \t]*s|ms|s|A|V|W|Hz|%|\\mathrm\{[^}]+\})[ \t]*\)[ \t]*\$/.test(rawCell)
        ) {
          violations.push(
            makeViolation(
              file,
              cellLine,
              'T11_table_cell_clutter',
              'error',
              rawCell,
              'Write table header physical units with slash notation (e.g., "/ A", "/ \\mu s", "/ \\%") instead of parentheses'
            )
          );
          continue;
        }

        // 2. Square-bracket annotation in cell (excluding \cite[...] and \\[2pt])
        let hasBadCellBracket = false;
        let ck = 0;
        while (ck < cellNoMath.length) {
          const ch = cellNoMath.charCodeAt(ck);
          if (ch === 92) {
            if (/[A-Za-z@]/.test(cellNoMath[ck + 1] || '')) {
              let ce = ck + 2;
              while (ce < cellNoMath.length && /[A-Za-z@]/.test(cellNoMath[ce])) ce++;
              if (cellNoMath[ce] === '*') ce++;
              ck = skipOptionalBracketsO1(cellNoMath, ce, cellMap.bracketEnd, 2);
              continue;
            }
            ck += 2;
            continue;
          }
          if (ch === 91) {
            hasBadCellBracket = true;
            break;
          }
          ck++;
        }
        if (hasBadCellBracket) {
          violations.push(
            makeViolation(
              file,
              cellLine,
              'T11_table_cell_clutter',
              'error',
              rawCell,
              'Remove square-bracket annotations (e.g., "[#1 tie]", "[best]") from table cells; explain rankings and settings in body prose'
            )
          );
          continue;
        }

        // 3. Non-math parenthetical text remark or header unit in cell
        let pk = 0;
        while (pk < cellNoMath.length) {
          const ch = cellNoMath.charCodeAt(pk);
          if (ch === 92) {
            pk += 2;
            continue;
          }
          if (ch === 40) {
            const pEnd = cellMap.parenEnd[pk];
            const snip = pEnd > pk ? rawCell.slice(pk, pEnd) : rawCell;
            violations.push(
              makeViolation(
                file,
                cellLine,
                'T11_table_cell_clutter',
                'error',
                snip,
                isHeaderRow
                  ? 'Replace parenthetical header units (e.g., "(ms)", "(A)", "(\\%)") with slash notation ("/ ms", "/ A", "/ \\%")'
                  : 'Remove parenthetical notes (e.g., "(tied #1)", "(*default)", "(Ours)") from table cells; keep cells purely numeric/clean and state notes in body prose'
              )
            );
            break;
          }
          pk++;
        }
      }
    }
  }

  return violations;
}

/**
 * 6. `scanDraftFloatLockToggle(rawTex, { file, strictSubmission, strictConcise })`
 * Implements `T12_draft_float_lock_toggle` (`warning` by default; `error` under `--strict-submission` / `--strict-concise`).
 */
export function scanDraftFloatLockToggle(
  rawTex,
  { file = 'manuscript.tex', strictSubmission = false, strictConcise = false } = {}
) {
  const { stripped, lineOf } = prepareStrippedTexDoc(rawTex);
  if (!stripped.includes('\\inlinefloats') && !stripped.includes('endfloat') && !stripped.includes('[')) {
    return [];
  }
  const codeMasked = applyBlankRangesLinear(stripped, collectEnvironmentRangesLinear(stripped, CODE_ONLY_ENVS));
  const severity = strictSubmission || strictConcise ? 'error' : 'warning';
  const violations = [];

  // 1. \inlinefloatstrue not subsequently disabled by \inlinefloatsfalse
  let lastTrueIdx = -1;
  let lastFalseIdx = -1;
  for (const m of codeMasked.matchAll(/\\inlinefloats(true|false)(?![A-Za-z@])/g)) {
    if (m[1] === 'true') lastTrueIdx = m.index;
    else lastFalseIdx = m.index;
  }
  if (lastTrueIdx >= 0 && lastFalseIdx < lastTrueIdx) {
    violations.push(
      makeViolation(
        file,
        lineOf(lastTrueIdx),
        'T12_draft_float_lock_toggle',
        severity,
        '\\inlinefloatstrue',
        'Disable draft float toggle (set \\inlinefloatsfalse or remove \\inlinefloatstrue) in production compilation to prevent half-page whitespace gaps'
      )
    );
  }

  // 2. Active \usepackage{endfloat}
  for (const pm of codeMasked.matchAll(/\\usepackage[ \t]*(?:\[([^\]]*)\])?[ \t]*\{([^}]*)\}/g)) {
    const opts = pm[1] || '';
    const pkgs = pm[2].split(',').map((s) => s.trim());
    if (pkgs.includes('endfloat') && !/\bdisable\b/i.test(opts)) {
      violations.push(
        makeViolation(
          file,
          lineOf(pm.index),
          'T12_draft_float_lock_toggle',
          severity,
          pm[0],
          'Remove draft-only \\usepackage{endfloat} for production manuscript typesetting'
        )
      );
    }
  }

  // 3. >= 4 hard [H] float locks in a single file
  const hardHMatches = [
    ...codeMasked.matchAll(/\\begin\{(?:figure|table|algorithm)\*?\}[ \t]*\[[ \t]*(?:pos[ \t]*=[ \t]*)?H[ \t]*\]/g),
  ];
  if (hardHMatches.length >= 4) {
    const fourth = hardHMatches[3];
    violations.push(
      makeViolation(
        file,
        lineOf(fourth.index),
        'T12_draft_float_lock_toggle',
        severity,
        `${fourth[0]} (${hardHMatches.length} [H] floats)`,
        `Detected ${hardHMatches.length} hard "[H]" locked floats (>= 4), which cause large bottom-of-page whitespace; prefer "[htbp]" / "[!htbp]" (or "[pos=htbp]" for Elsevier CAS) with \\FloatBarrier before References`
      )
    );
  }

  return violations;
}

/**
 * 7. `splitExcerptParagraphBlocksStrict(rawExcerpt)`
 * Eliminates the RL-9 inline `...` slicing backdoor:
 *   - Splits ONLY at standalone ellipsis separator lines (`^\s*(?:\ldots|\dots|\[...\]|...|…)\s*$`)
 *   - Detects inline ellipsis tokens inside non-separator lines (both raw and outside math mode)
 */
export function splitExcerptParagraphBlocksStrict(rawExcerpt) {
  const normalized = stripTexCommentsLinear(String(rawExcerpt || ''));
  const lines = normalized.split('\n');
  const blocks = [];
  const blockDetails = [];
  let currentLines = [];
  let currentStartLine = 0;
  let standaloneSeparatorCount = 0;

  const flushBlock = () => {
    if (currentLines.length === 0) return;
    const rawBlock = currentLines.join('\n').trim();
    if (!rawBlock) {
      currentLines = [];
      return;
    }
    const inlineM = INLINE_ELLIPSIS_RE.exec(rawBlock);
    const mathMaskedBlock = applyBlankRangesLinear(rawBlock, [
      ...collectEnvironmentRangesLinear(rawBlock, MATH_ONLY_ENVS),
      ...collectMathAndVerbRangesLinear(rawBlock),
    ]);
    const nonMathInlineM = INLINE_ELLIPSIS_RE.exec(mathMaskedBlock);

    blocks.push(rawBlock);
    blockDetails.push({
      raw: rawBlock,
      lineOffset: currentStartLine,
      hasInlineEllipsis: Boolean(inlineM),
      hasInlineEllipsisOutsideMath: Boolean(nonMathInlineM),
      inlineMatch: inlineM ? inlineM[0] : null,
    });
    currentLines = [];
  };

  for (let i = 0; i < lines.length; i++) {
    if (STANDALONE_ELLIPSIS_LINE_RE.test(lines[i])) {
      flushBlock();
      standaloneSeparatorCount++;
    } else {
      if (currentLines.length === 0) currentStartLine = i;
      currentLines.push(lines[i]);
    }
  }
  flushBlock();

  return {
    blocks,
    blockDetails,
    standaloneSeparatorCount,
    hasInlineEllipsis: blockDetails.some((b) => b.hasInlineEllipsis),
    hasInlineEllipsisOutsideMath: blockDetails.some((b) => b.hasInlineEllipsisOutsideMath),
  };
}

function extractEnvSpansSimpleLinear(text, envName) {
  const spans = [];
  const openTag = `\\begin{${envName}}`;
  const closeTag = `\\end{${envName}}`;
  let cursor = 0;
  while (cursor < text.length) {
    const bIdx = text.indexOf(openTag, cursor);
    if (bIdx < 0) break;
    const bodyStart = bIdx + openTag.length;
    const eIdx = text.indexOf(closeTag, bodyStart);
    if (eIdx < 0) break;
    spans.push({ openStart: bIdx, bodyStart, bodyEnd: eIdx, closeEnd: eIdx + closeTag.length });
    cursor = eIdx + closeTag.length;
  }
  return spans;
}

function buildAuthorResponseProseOnlyTex(strippedTex) {
  const delimMap = buildDelimiterMatchMap(strippedTex);
  const masked = maskAuthorChecksAndDefsLinear(strippedTex, delimMap);
  const respSpans = [
    ...extractEnvSpansSimpleLinear(masked, 'response'),
    ...extractEnvSpansSimpleLinear(masked, 'covernote'),
  ].sort((a, b) => a.bodyStart - b.bodyStart);

  let active = masked;
  if (respSpans.length > 0) {
    const keepMask = new Uint8Array(masked.length);
    for (const sp of respSpans) {
      for (let k = sp.bodyStart; k < sp.bodyEnd; k++) keepMask[k] = 1;
    }
    const chars = masked.split('');
    for (let i = 0; i < chars.length; i++) {
      if (keepMask[i] === 0 && chars[i] !== '\n') chars[i] = ' ';
    }
    active = chars.join('');
  } else {
    // Structural wrapper / metadata files without response/covernote prose
    if (
      /\\(?:documentclass|SetJournal|SetManuscriptID|SetPaperTitle|makeatletter)\b/.test(masked) ||
      /(?:^|\/)(?:main|metadata|closing|editor|manuscript-aux-labels)\.tex$/i.test('')
    ) {
      return ' '.repeat(masked.length);
    }
  }

  // Mask inner reviewcomment, revisedexcerpt, verbatim, and valid macro path/key arguments (\ChangeScreenshot, \cite, \ref, etc.)
  const actMap = buildDelimiterMatchMap(active);
  const subMaskRanges = [
    ...collectEnvironmentRangesLinear(active, ['reviewcomment', 'revisedexcerpt', ...CODE_ONLY_ENVS]),
  ];

  const argMaskCmds = new Set([
    'ChangeScreenshot', 'ChangeFigure', 'includegraphics', 'input', 'include', 'url', 'nolinkurl', 'path',
    'label', 'ref', 'eqref', 'cref', 'Cref', 'autoref', 'pageref', 'nameref', 'subref',
    'SetJournal', 'SetManuscriptID', 'SetArticleType', 'SetPaperTitle', 'SetResponseDate', 'SetRevisionRound', 'SetAuthorName',
    'ReviewerSection',
  ]);

  let i = 0;
  while (i < active.length) {
    if (active.charCodeAt(i) === 92 && i + 1 < active.length && /[A-Za-z@]/.test(active[i + 1])) {
      let j = i + 2;
      while (j < active.length && /[A-Za-z@]/.test(active[j])) j++;
      const cmd = active.slice(i + 1, j);
      const afterCmd = active[j] === '*' ? j + 1 : j;

      if (cmd === 'ChangeScreenshot' || cmd === 'ChangeFigure' || cmd === 'href') {
        // Mask ONLY the 1st mandatory brace argument {path/url}, keep 2nd argument {caption/text} visible!
        const afterOpt = skipOptionalBracketsO1(active, afterCmd, actMap.bracketEnd, 2);
        const ws = skipSpacesWithAtMostOneNewline(active, afterOpt);
        if (ws < active.length && active[ws] === '{' && actMap.braceEnd[ws] > ws) {
          subMaskRanges.push([i, actMap.braceEnd[ws]]);
          i = actMap.braceEnd[ws];
          continue;
        }
      } else if (argMaskCmds.has(cmd) || CITE_COMMANDS.has(cmd)) {
        const afterOpt = skipOptionalBracketsO1(active, afterCmd, actMap.bracketEnd, 2);
        const ws = skipSpacesWithAtMostOneNewline(active, afterOpt);
        if (ws < active.length && active[ws] === '{' && actMap.braceEnd[ws] > ws) {
          subMaskRanges.push([i, actMap.braceEnd[ws]]);
          i = actMap.braceEnd[ws];
          continue;
        }
      }
      i = afterCmd;
      continue;
    }
    i++;
  }

  return applyBlankRangesLinear(active, subMaskRanges);
}

function buildAuthorResponseProseOnlyMd(rawMd) {
  const src = String(rawMd || '').replace(/\r\n?/g, '\n');
  const lines = src.split('\n');
  let inFence = false;
  let inExcerptSection = false;
  const hasExplicitResponseMarkers = /(?:^|\n)[ \t]*(?:\*\*|#{2,5}[ \t]*)Response\b/i.test(src);
  let inResponseSection = !hasExplicitResponseMarkers;

  const outLines = [];
  for (let i = 0; i < lines.length; i++) {
    const ln = lines[i];
    const trimmed = ln.trim();
    if (trimmed.startsWith('```')) {
      inFence = !inFence;
      outLines.push('');
      continue;
    }
    if (inFence || trimmed.startsWith('>')) {
      outLines.push('');
      continue;
    }
    if (/^(?:\*\*|#{2,5}[ \t]*)Comment\b/i.test(trimmed)) {
      if (hasExplicitResponseMarkers) inResponseSection = false;
      inExcerptSection = false;
      outLines.push('');
      continue;
    }
    if (/^(?:\*\*|#{2,5}[ \t]*)Response\b/i.test(trimmed)) {
      inResponseSection = true;
      inExcerptSection = false;
      outLines.push(ln.replace(/^(?:[ \t]*(?:\*\*Response\*\*[:：]?|#{2,5}[ \t]*Response[:：]?))/, (m) => ' '.repeat(m.length)));
      continue;
    }
    if (/^(?:\*\*|#{2,5}[ \t]*)(?:Changes?[ \t]+in[ \t]+(?:the[ \t]+)?Manuscript|Manuscript[ \t]+Action|Revised[ \t]+Excerpt)\b/i.test(trimmed)) {
      inExcerptSection = true;
      outLines.push('');
      continue;
    }
    if (!inResponseSection || inExcerptSection) {
      outLines.push('');
      continue;
    }
    // Mask `\authorcheck{...}` and Markdown image paths `![alt](assets/crop.png)`
    let cleaned = ln.replace(/!\[([^\]]*)\]\(([^)]*)\)/g, (_, alt, p) => `![${alt}](${' '.repeat(p.length)})`);
    const map = buildDelimiterMatchMap(cleaned);
    cleaned = maskAuthorChecksAndDefsLinear(cleaned, map);
    outLines.push(cleaned);
  }
  return outLines.join('\n');
}

const KNOWN_WORKFLOW_FILENAMES = new Set([
  'revision-contract.json',
  'revision-trace.json',
  'source-tree-sha256.json',
  'working-copy-sha256.json',
  'hitl-revision-questions.json',
  'frozen-metrics.json',
  'section-task-cards.json',
  'actionable-tickets.json',
  'quarantine-blacklist.json',
  'claim-evidence-map.json',
  'resources-manifest.json',
]);

const RL3B_BARE_ASSET_FILENAME_RE =
  /(?<![A-Za-z0-9_/-])[A-Za-z0-9_][A-Za-z0-9_./-]{0,120}\.(?:pdf|png|jpg|jpeg|svg|eps|py|m|sh|ps1|csv|tsv|json|jsonl|tex|bib|aux|sty|cls)\b/gi;

const RL3B_BARE_BIBKEY_CAMEL_RE =
  /\b[A-Z][a-z]{1,24}(?:19|20)\d{2}[A-Za-z_][A-Za-z0-9_:-]{1,40}\b/g;

const RL3B_BARE_BIBKEY_LOWER_RE =
  /\b[a-z]{2,24}(?:19|20)\d{2}[a-z_][a-z0-9_:-]{2,40}\b/g;

const RL3B_BARE_LABEL_RE =
  /\b(?:fig|tab|sec|subsec|eq|alg|thm|lem|prop|app):[A-Za-z0-9_.-]{1,80}\b/gi;

const RL6E_COLLOQUIAL_RE =
  /\b(?:spot-on|spot[ \t\n]{1,4}on|completely[ \t\n]{1,4}on[ \t\n]{1,4}target|hit[ \t\n]{1,4}the[ \t\n]{1,4}nail[ \t\n]{1,4}on[ \t\n]{1,4}the[ \t\n]{1,4}head|super[ \t\n]{1,4}helpful|awesome[ \t\n]{1,4}comment|great[ \t\n]{1,4}catch|totally[ \t\n]{1,4}agree)\b/gi;

const RL6E_COLOR_CODE_RE =
  /\bRGB[ \t]*\([ \t]*\d{1,3}[ \t]*,[ \t]*\d{1,3}[ \t]*,[ \t]*\d{1,3}[ \t]*\)|\bHTML[ \t]*#[0-9A-Fa-f]{6}\b|\\definecolor\b/g;

const RL6E_BLUNT_REJECTION_RE =
  /\b(?:declined?[ \t\n]{1,4}to[ \t\n]{1,4}(?:cite|include|add)|refuse[ds]?[ \t\n]{1,4}to[ \t\n]{1,4}(?:cite|include|add)|chose[ \t\n]{1,4}not[ \t\n]{1,4}to[ \t\n]{1,4}(?:cite|include)|unrelated|off-topic|off[ \t\n]{1,4}topic|irrelevant|out[ \t\n]{1,4}of[ \t\n]{1,4}nowhere)\b/gi;

/**
 * 8. `scanResponseProseLeaksAndTone(rawContent, { relFile, isTex, knownBibKeys })`
 * Implements:
 *   - `RL-3b` (`internal-asset-or-key-leak`, `error`): bare `.pdf/.py/.csv/...` filenames, bare BibKeys, bare `\label` IDs
 *   - `RL-6e` (`colloquial-or-blunt-rejection`, `error`): non-math `!`, colloquial flattery, bare `RGB(...)`, blunt rejection phrases
 */
export function scanResponseProseLeaksAndTone(
  rawContent,
  { relFile = 'response.tex', isTex = undefined, knownBibKeys = null } = {}
) {
  const effectiveIsTex = isTex !== undefined ? Boolean(isTex) : !/\.(?:md|markdown)$/i.test(String(relFile || ''));
  const normalized = String(rawContent || '').replace(/\r\n?/g, '\n');

  if (effectiveIsTex && /(?:^|\/)(?:main|metadata|closing|manuscript-aux-labels)\.tex$/i.test(String(relFile || '').replace(/\\/g, '/'))) {
    // Only scan if it actually contains \begin{response} or \begin{covernote}
    if (!normalized.includes('\\begin{response}') && !normalized.includes('\\begin{covernote}')) {
      return [];
    }
  }

  const stripped = effectiveIsTex ? stripTexCommentsLinear(normalized) : normalized;
  const lineOf = buildLineIndex(stripped);
  const proseView = effectiveIsTex ? buildAuthorResponseProseOnlyTex(stripped) : buildAuthorResponseProseOnlyMd(stripped);

  const findings = [];
  const push = (engine, code, idx, match, message) => {
    findings.push({
      engine,
      code,
      severity: 'error',
      file: relFile,
      line: lineOf(idx),
      match,
      message,
    });
  };

  // Mask external URLs before bare filename check so https://... links are not misclassified as local filenames
  const noUrlProse = proseView.replace(/https?:\/\/[^\s{}()[\]]+/gi, (m) => ' '.repeat(m.length));

  // RL-3b (1): Bare local asset/script filenames
  for (const fm of noUrlProse.matchAll(RL3B_BARE_ASSET_FILENAME_RE)) {
    const hit = fm[0];
    const low = hit.toLowerCase();
    if (low === 'a.m' || low === 'p.m') continue;
    // Skip workflow filenames already covered by RL-3 workflow-leak? We still emit RL-3b so direct callers of scanResponseProseLeaksAndTone always detect .json leaks too!
    void KNOWN_WORKFLOW_FILENAMES;
    push(
      'RL-3b',
      'internal-asset-or-key-leak',
      fm.index,
      hit,
      `Bare local filename "${hit}" in response prose; refer formally to "Figure N", "Table N", or "Section X.Y" instead`
    );
  }

  // RL-3b (2): Bare BibTeX Citation Keys (outside \cite*{...})
  const reportedBibOffsets = new Set();
  for (const re of [RL3B_BARE_BIBKEY_CAMEL_RE, RL3B_BARE_BIBKEY_LOWER_RE]) {
    for (const bm of noUrlProse.matchAll(re)) {
      reportedBibOffsets.add(bm.index);
      push(
        'RL-3b',
        'internal-asset-or-key-leak',
        bm.index,
        bm[0],
        `Bare BibTeX citation key "${bm[0]}" in response prose; wrap in \\cite{${bm[0]}} or write formal "Author et al. (Year)"`
      );
    }
  }
  if (knownBibKeys && (knownBibKeys instanceof Set || Array.isArray(knownBibKeys))) {
    const keySet = knownBibKeys instanceof Set ? knownBibKeys : new Set(knownBibKeys);
    if (keySet.size > 0) {
      for (const wm of noUrlProse.matchAll(/\b[A-Za-z][A-Za-z0-9_:-]{3,60}\b/g)) {
        if (!reportedBibOffsets.has(wm.index) && keySet.has(wm[0])) {
          reportedBibOffsets.add(wm.index);
          push(
            'RL-3b',
            'internal-asset-or-key-leak',
            wm.index,
            wm[0],
            `Bare bibliography key "${wm[0]}" from references.bib leaked into response prose; use \\cite{${wm[0]}} or formal author-year citation`
          );
        }
      }
    }
  }

  // RL-3b (3): Bare LaTeX \label identifiers (outside \ref / \eqref / \cref)
  for (const lm of noUrlProse.matchAll(RL3B_BARE_LABEL_RE)) {
    push(
      'RL-3b',
      'internal-asset-or-key-leak',
      lm.index,
      lm[0],
      `Bare LaTeX label identifier "${lm[0]}" in response prose; use formal "Table~\\ref{${lm[0]}}" or rendered numbering`
    );
  }

  // RL-6e (1): Non-math exclamation mark `!`
  const noMathProse = applyBlankRangesLinear(proseView, [
    ...collectEnvironmentRangesLinear(proseView, MATH_ONLY_ENVS),
    ...collectMathAndVerbRangesLinear(proseView),
  ])
    .replace(/\[![htbpH]+\]/g, (m) => ' '.repeat(m.length))
    .replace(/\{!\}/g, '   ');

  for (let i = 0; i < noMathProse.length; i++) {
    if (noMathProse.charCodeAt(i) === 33) {
      if (i > 0 && (noMathProse[i - 1] === '\\' || ( !effectiveIsTex && noMathProse[i + 1] === '[' ))) continue;
      push(
        'RL-6e',
        'colloquial-or-blunt-rejection',
        i,
        '!',
        'Avoid exclamation marks "!" in peer-review response prose; maintain calm, formal academic tone'
      );
    }
  }

  // RL-6e (2): Overly colloquial flattery phrases
  for (const cm of proseView.matchAll(RL6E_COLLOQUIAL_RE)) {
    const hit = cm[0].replace(/\s+/g, ' ');
    push(
      'RL-6e',
      'colloquial-or-blunt-rejection',
      cm.index,
      hit,
      `Colloquial flattery phrase "${hit}" is inappropriate in formal peer-review responses; use measured academic appreciation`
    );
  }

  // RL-6e (3): Bare typesetting color codes (`RGB(0,0,255)`, `HTML #0000FF`, `\definecolor`)
  for (const rgbM of proseView.matchAll(RL6E_COLOR_CODE_RE)) {
    push(
      'RL-6e',
      'colloquial-or-blunt-rejection',
      rgbM.index,
      rgbM[0],
      `Avoid raw typesetting color specification "${rgbM[0]}" in author response prose; write natural English such as "highlighted in blue"`
    );
  }

  // RL-6e (4): Blunt / adversarial rejection phrases
  for (const rm of proseView.matchAll(RL6E_BLUNT_REJECTION_RE)) {
    const hit = rm[0].replace(/\s+/g, ' ');
    push(
      'RL-6e',
      'colloquial-or-blunt-rejection',
      rm.index,
      hit,
      `Blunt rejection phrasing "${hit}" risks antagonizing reviewers; thank the reviewer for the broader perspective and frame the paper's focused problem-domain scope constructively`
    );
  }

  return findings;
}
