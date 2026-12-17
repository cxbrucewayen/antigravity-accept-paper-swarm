/**
 * High-cohesion, zero-circular-dependency pure Node.js PDF physical geometry & font probe (v1.6.0).
 *
 * Parses PDF object dictionaries and bounded FlateDecode content streams (single stream <= 4 MB,
 * cumulative <= 32 MB anti-zip-bomb) with zero external dependencies to verify:
 *   1. `type3FontCount === 0` (`/Subtype /Type3` bitmap fonts in object dictionaries / ObjStm)
 *   2. `minTableEffectiveFontPt >= 6.2` (tracking `q`/`Q`, `CTM` `cm`, `Tm`/`Td`/`TD`, and `Tf`)
 *   3. Left-aligned table caption vs table left border `|dx| <= 1.0 pt`
 *   4. Side-by-side dual-table top rule collinearity `|dy| <= 0.5 pt`
 */
import * as fs from 'node:fs';
import * as zlib from 'node:zlib';

const MAX_PDF_STREAM_BYTES = 4 * 1024 * 1024;
const MAX_PDF_TOTAL_INFLATED_BYTES = 32 * 1024 * 1024;

function mulMat(m1, m2) {
  return [
    m1[0] * m2[0] + m1[1] * m2[2],
    m1[0] * m2[1] + m1[1] * m2[3],
    m1[2] * m2[0] + m1[3] * m2[2],
    m1[2] * m2[1] + m1[3] * m2[3],
    m1[4] * m2[0] + m1[5] * m2[2] + m2[4],
    m1[4] * m2[1] + m1[5] * m2[3] + m2[5],
  ];
}

function transformPoint(m, x, y) {
  return {
    x: m[0] * x + m[2] * y + m[4],
    y: m[1] * x + m[3] * y + m[5],
  };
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
  if (!clean) return '';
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

function readBalancedBracket(text, startIdx) {
  let depth = 0;
  for (let i = startIdx; i < text.length; i++) {
    const c = text[i];
    if (c === '\\') {
      i++;
      continue;
    }
    if (c === '[') depth++;
    else if (c === ']') {
      depth--;
      if (depth === 0) return i + 1;
    }
  }
  return -1;
}

/**
 * Linear O(N) PDF content stream tokenizer yielding numbers, names (`/F1`), strings (`{str}`),
 * TJ arrays (`{arr}`), and operators (`q`, `Q`, `cm`, `BT`, `ET`, `Tf`, `Tm`, `Td`, `TD`, `TL`, `T*`, `Tj`, `TJ`, `m`, `l`, `re`, `S`, `f`, etc.).
 */
function tokenizePdfContentStreamLinear(streamText) {
  const tokens = [];
  const s = String(streamText || '');
  const n = s.length;
  let i = 0;

  const isDelimOrWs = (ch) =>
    ch === undefined ||
    ch === ' ' ||
    ch === '\t' ||
    ch === '\r' ||
    ch === '\n' ||
    ch === '\f' ||
    ch === '\0' ||
    ch === '(' ||
    ch === ')' ||
    ch === '<' ||
    ch === '>' ||
    ch === '[' ||
    ch === ']' ||
    ch === '{' ||
    ch === '}' ||
    ch === '/' ||
    ch === '%';

  const readParenString = (startPos) => {
    let depth = 0;
    let raw = '';
    for (let k = startPos; k < n; k++) {
      const c = s[k];
      if (c === '\\') {
        raw += c;
        if (k + 1 < n) raw += s[++k];
        continue;
      }
      if (c === '(') {
        if (depth > 0) raw += c;
        depth++;
      } else if (c === ')') {
        depth--;
        if (depth === 0) return { text: decodePdfLiteralString(raw), end: k + 1 };
        raw += c;
      } else {
        raw += c;
      }
    }
    return { text: decodePdfLiteralString(raw), end: n };
  };

  while (i < n) {
    const c = s[i];
    if (c === ' ' || c === '\t' || c === '\r' || c === '\n' || c === '\f' || c === '\0') {
      i++;
      continue;
    }
    if (c === '%') {
      const nl = s.indexOf('\n', i + 1);
      i = nl >= 0 ? nl + 1 : n;
      continue;
    }
    if (c === '(') {
      const parsed = readParenString(i);
      tokens.push({ kind: 'str', val: parsed.text });
      i = parsed.end;
      continue;
    }
    if (c === '<') {
      if (s[i + 1] === '<') {
        tokens.push({ kind: 'op', val: '<<' });
        i += 2;
        continue;
      }
      const close = s.indexOf('>', i + 1);
      if (close > i) {
        tokens.push({ kind: 'str', val: decodePdfHexString(s.slice(i + 1, close)) });
        i = close + 1;
      } else {
        i = n;
      }
      continue;
    }
    if (c === '>' && s[i + 1] === '>') {
      tokens.push({ kind: 'op', val: '>>' });
      i += 2;
      continue;
    }
    if (c === '[') {
      let k = i + 1;
      const items = [];
      while (k < n && s[k] !== ']') {
        const kc = s[k];
        if (kc === ' ' || kc === '\t' || kc === '\r' || kc === '\n' || kc === '\f') {
          k++;
          continue;
        }
        if (kc === '%') {
          const nl = s.indexOf('\n', k + 1);
          k = nl >= 0 ? nl + 1 : n;
          continue;
        }
        if (kc === '(') {
          const p = readParenString(k);
          items.push({ kind: 'str', val: p.text });
          k = p.end;
          continue;
        }
        if (kc === '<' && s[k + 1] !== '<') {
          const cl = s.indexOf('>', k + 1);
          if (cl > k) {
            items.push({ kind: 'str', val: decodePdfHexString(s.slice(k + 1, cl)) });
            k = cl + 1;
            continue;
          }
          break;
        }
        let e = k;
        while (e < n && !isDelimOrWs(s[e])) e++;
        if (e > k) {
          const word = s.slice(k, e);
          const num = Number(word);
          if (Number.isFinite(num)) items.push({ kind: 'num', val: num });
          k = e;
        } else {
          k++;
        }
      }
      tokens.push({ kind: 'arr', val: items });
      i = k < n && s[k] === ']' ? k + 1 : k;
      continue;
    }
    if (c === '/') {
      let e = i + 1;
      while (e < n && !isDelimOrWs(s[e])) e++;
      tokens.push({ kind: 'name', val: s.slice(i, e) });
      i = e;
      continue;
    }

    let e = i;
    while (e < n && !isDelimOrWs(s[e])) e++;
    const word = s.slice(i, e);
    // Skip inline image data BI ... ID <binary> EI safely
    if (word === 'BI') {
      const eiMatch = /(?:^|[\s\r\n])EI(?=[\s\r\n]|$)/.exec(s.slice(e));
      if (eiMatch) {
        i = e + eiMatch.index + eiMatch[0].length;
        continue;
      }
    }
    const asNum = Number(word);
    if (word !== '' && Number.isFinite(asNum) && /^[-+]?(?:\d+\.?\d*|\.\d+)$/.test(word)) {
      tokens.push({ kind: 'num', val: asNum });
    } else {
      tokens.push({ kind: 'op', val: word });
    }
    i = e > i ? e : i + 1;
  }

  return tokens;
}

function executePageContentStream(pageNum, streamText, xobjectStreamsByName = null, depth = 0) {
  const tokens = tokenizePdfContentStreamLinear(streamText);
  const rules = [];
  const rawTextRuns = [];

  const gStack = [];
  let state = {
    ctm: [1, 0, 0, 1, 0, 0],
    fontName: '',
    tfSize: 10,
    tl: 0,
    tz: 100,
  };
  let tm = [1, 0, 0, 1, 0, 0];
  let tlm = [1, 0, 0, 1, 0, 0];
  let pendingSegments = [];
  let pendingRects = [];
  let curPoint = null;
  const operands = [];

  const popNums = (count) => {
    if (operands.length < count) return null;
    const slice = operands.slice(operands.length - count);
    if (!slice.every((o) => o.kind === 'num')) return null;
    return slice.map((o) => o.val);
  };

  const emitTextString = (str) => {
    const M = mulMat(tm, state.ctm);
    const xPage = M[4];
    const yPage = M[5];
    const tmScaleY = Math.hypot(tm[1], tm[3]) || Math.hypot(tm[0], tm[2]) || 1;
    const ctmScaleY = Math.hypot(state.ctm[1], state.ctm[3]) || Math.hypot(state.ctm[0], state.ctm[2]) || 1;
    const effectiveFontPt = Math.abs(state.tfSize) * tmScaleY * ctmScaleY;

    const trimmed = str.replace(/\s+/g, ' ').trim();
    if (trimmed.length > 0 && effectiveFontPt > 0) {
      rawTextRuns.push({
        page: pageNum,
        x: xPage,
        y: yPage,
        widthEst: Math.max(1, str.length * 0.5 * effectiveFontPt),
        text: str,
        trimmed,
        effectiveFontPt,
      });
    }
    const advTextSpace = str.length * 0.5 * state.tfSize * (state.tz / 100);
    tm = mulMat([1, 0, 0, 1, advTextSpace, 0], tm);
  };

  const commitPathRules = (isFill, isStroke) => {
    if (isFill || isStroke) {
      for (const r of pendingRects) {
        const p1 = transformPoint(state.ctm, r.x, r.y);
        const p2 = transformPoint(state.ctm, r.x + r.w, r.y + r.h);
        const xLeft = Math.min(p1.x, p2.x);
        const xRight = Math.max(p1.x, p2.x);
        const wPage = xRight - xLeft;
        const hPage = Math.abs(p2.y - p1.y);
        if (hPage <= 2.5 && wPage >= 40) {
          rules.push({
            page: pageNum,
            xLeft,
            xRight,
            y: (p1.y + p2.y) / 2,
            width: wPage,
          });
        }
      }
    }
    if (isStroke) {
      for (const seg of pendingSegments) {
        const p1 = transformPoint(state.ctm, seg.x1, seg.y1);
        const p2 = transformPoint(state.ctm, seg.x2, seg.y2);
        const xLeft = Math.min(p1.x, p2.x);
        const xRight = Math.max(p1.x, p2.x);
        const wPage = xRight - xLeft;
        const dyPage = Math.abs(p2.y - p1.y);
        if (dyPage <= 2.0 && wPage >= 40) {
          rules.push({
            page: pageNum,
            xLeft,
            xRight,
            y: (p1.y + p2.y) / 2,
            width: wPage,
          });
        }
      }
    }
    pendingSegments = [];
    pendingRects = [];
    curPoint = null;
  };

  for (const tok of tokens) {
    if (tok.kind !== 'op') {
      operands.push(tok);
      if (operands.length > 32) operands.shift();
      continue;
    }

    const op = tok.val;
    switch (op) {
      case 'q':
        gStack.push({
          ctm: [...state.ctm],
          fontName: state.fontName,
          tfSize: state.tfSize,
          tl: state.tl,
          tz: state.tz,
        });
        break;
      case 'Q':
        if (gStack.length > 0) state = gStack.pop();
        break;
      case 'cm': {
        const nums = popNums(6);
        if (nums) state.ctm = mulMat(nums, state.ctm);
        break;
      }
      case 'BT':
        tm = [1, 0, 0, 1, 0, 0];
        tlm = [1, 0, 0, 1, 0, 0];
        break;
      case 'ET':
        break;
      case 'Tf': {
        if (operands.length >= 2 && operands[operands.length - 1].kind === 'num') {
          state.tfSize = operands[operands.length - 1].val;
          state.fontName = String(operands[operands.length - 2].val || '');
        }
        break;
      }
      case 'TL': {
        const nums = popNums(1);
        if (nums) state.tl = nums[0];
        break;
      }
      case 'Tz': {
        const nums = popNums(1);
        if (nums) state.tz = nums[0];
        break;
      }
      case 'Tm': {
        const nums = popNums(6);
        if (nums) {
          tm = [...nums];
          tlm = [...nums];
        }
        break;
      }
      case 'Td': {
        const nums = popNums(2);
        if (nums) {
          tlm = mulMat([1, 0, 0, 1, nums[0], nums[1]], tlm);
          tm = [...tlm];
        }
        break;
      }
      case 'TD': {
        const nums = popNums(2);
        if (nums) {
          state.tl = -nums[1];
          tlm = mulMat([1, 0, 0, 1, nums[0], nums[1]], tlm);
          tm = [...tlm];
        }
        break;
      }
      case 'T*':
        tlm = mulMat([1, 0, 0, 1, 0, -state.tl], tlm);
        tm = [...tlm];
        break;
      case 'Tj': {
        const last = operands[operands.length - 1];
        if (last && last.kind === 'str') emitTextString(last.val);
        break;
      }
      case "'": {
        tlm = mulMat([1, 0, 0, 1, 0, -state.tl], tlm);
        tm = [...tlm];
        const last = operands[operands.length - 1];
        if (last && last.kind === 'str') emitTextString(last.val);
        break;
      }
      case '"': {
        tlm = mulMat([1, 0, 0, 1, 0, -state.tl], tlm);
        tm = [...tlm];
        const last = operands[operands.length - 1];
        if (last && last.kind === 'str') emitTextString(last.val);
        break;
      }
      case 'TJ': {
        const last = operands[operands.length - 1];
        if (last && last.kind === 'arr') {
          let buf = '';
          let segStartReady = false;
          for (const item of last.val) {
            if (item.kind === 'str') {
              buf += item.val;
              segStartReady = true;
            } else if (item.kind === 'num') {
              if (item.val <= -140 && segStartReady) {
                buf += ' ';
              }
            }
          }
          if (buf) emitTextString(buf);
        }
        break;
      }
      case 'm': {
        const nums = popNums(2);
        if (nums) curPoint = { x: nums[0], y: nums[1] };
        break;
      }
      case 'l': {
        const nums = popNums(2);
        if (nums && curPoint) {
          pendingSegments.push({ x1: curPoint.x, y1: curPoint.y, x2: nums[0], y2: nums[1] });
          curPoint = { x: nums[0], y: nums[1] };
        }
        break;
      }
      case 're': {
        const nums = popNums(4);
        if (nums) {
          pendingRects.push({ x: nums[0], y: nums[1], w: nums[2], h: nums[3] });
        }
        break;
      }
      case 'S':
      case 's':
        commitPathRules(false, true);
        break;
      case 'f':
      case 'F':
      case 'f*':
        commitPathRules(true, false);
        break;
      case 'B':
      case 'B*':
      case 'b':
      case 'b*':
        commitPathRules(true, true);
        break;
      case 'n':
        pendingSegments = [];
        pendingRects = [];
        curPoint = null;
        break;
      case 'Do': {
        if (depth < 3 && xobjectStreamsByName && operands.length >= 1 && operands[operands.length - 1].kind === 'name') {
          const xName = operands[operands.length - 1].val;
          const xObj = xobjectStreamsByName.get(xName);
          if (xObj && xObj.streamText) {
            const sub = executePageContentStream(pageNum, xObj.streamText, xObj.childXObjects, depth + 1);
            const formMat = xObj.matrix ? mulMat(xObj.matrix, state.ctm) : state.ctm;
            const scaleY = Math.hypot(formMat[1], formMat[3]) || 1;
            for (const sr of sub.rules) {
              const p1 = transformPoint(formMat, sr.xLeft, sr.y);
              const p2 = transformPoint(formMat, sr.xRight, sr.y);
              rules.push({
                page: pageNum,
                xLeft: Math.min(p1.x, p2.x),
                xRight: Math.max(p1.x, p2.x),
                y: (p1.y + p2.y) / 2,
                width: Math.abs(p2.x - p1.x),
              });
            }
            for (const st of sub.textRuns) {
              const pt = transformPoint(formMat, st.x, st.y);
              rawTextRuns.push({
                ...st,
                page: pageNum,
                x: pt.x,
                y: pt.y,
                effectiveFontPt: st.effectiveFontPt * scaleY,
              });
            }
          }
        }
        break;
      }
      default:
        break;
    }
    operands.length = 0;
  }

  // Merge adjacent single-character Tj runs sitting on the exact same baseline & font size
  const mergedRuns = [];
  for (const run of rawTextRuns) {
    const prev = mergedRuns[mergedRuns.length - 1];
    if (
      prev &&
      Math.abs(prev.y - run.y) <= 0.6 &&
      Math.abs(prev.effectiveFontPt - run.effectiveFontPt) <= 0.15 &&
      run.x >= prev.x - 1 &&
      run.x <= prev.x + prev.widthEst + prev.effectiveFontPt * 1.2
    ) {
      const gap = run.x - (prev.x + prev.widthEst);
      const sep = gap > prev.effectiveFontPt * 0.22 ? ' ' : '';
      prev.text = `${prev.text}${sep}${run.text}`;
      prev.trimmed = prev.text.replace(/\s+/g, ' ').trim();
      prev.widthEst = Math.max(prev.widthEst, run.x - prev.x + run.widthEst);
    } else {
      mergedRuns.push({ ...run });
    }
  }

  return { rules, textRuns: mergedRuns };
}

function buildPageTableBoxes(pageNum, pageRules, pageTexts) {
  // Filter candidate horizontal table border rules (width >= 60 pt covers both full-width >= 80pt and side-by-side subtables)
  const borderRules = pageRules
    .filter((r) => r.width >= 60)
    .sort((a, b) => b.y - a.y || a.xLeft - b.xLeft);

  // Deduplicate double rules (\hline\hline or toprule thickness segments within 2pt)
  const deduped = [];
  for (const r of borderRules) {
    const dup = deduped.find(
      (d) => Math.abs(d.y - r.y) <= 2.2 && Math.abs(d.xLeft - r.xLeft) <= 3.5 && Math.abs(d.xRight - r.xRight) <= 3.5
    );
    if (!dup) deduped.push({ ...r });
  }

  // Group rules sharing the same [xLeft, xRight] span (within 4.5 pt tolerance)
  const spanGroups = [];
  for (const r of deduped) {
    let grp = spanGroups.find(
      (g) => Math.abs(g.xLeft - r.xLeft) <= 4.5 && Math.abs(g.xRight - r.xRight) <= 4.5
    );
    if (!grp) {
      grp = { xLeft: r.xLeft, xRight: r.xRight, rules: [] };
      spanGroups.push(grp);
    }
    grp.rules.push(r);
  }

  const tableCaptions = pageTexts.filter((t) => /\bTable[ \t~]*(?:\d+|[IVX]+)\b/i.test(t.trimmed));
  const boxes = [];

  for (const grp of spanGroups) {
    const sorted = grp.rules.sort((a, b) => b.y - a.y);
    if (sorted.length < 2) continue;

    // Split vertically stacked tables sharing identical [xLeft, xRight] when a "Table N" caption sits between rules[k] and rules[k+1]
    let segStart = 0;
    const emitSegmentBox = (sIdx, eIdx) => {
      if (eIdx <= sIdx) return;
      const topR = sorted[sIdx];
      const botR = sorted[eIdx];
      const height = topR.y - botR.y;
      if (height < 10) return;
      const xL = Number(Math.min(topR.xLeft, botR.xLeft).toFixed(2));
      const xR = Number(Math.max(topR.xRight, botR.xRight).toFixed(2));
      boxes.push({
        page: pageNum,
        xLeft: xL,
        xRight: xR,
        yTop: Number(topR.y.toFixed(2)),
        yBottom: Number(botR.y.toFixed(2)),
        width: Number((xR - xL).toFixed(2)),
      });
    };

    for (let k = 0; k + 1 < sorted.length; k++) {
      const upperY = sorted[k].y;
      const lowerY = sorted[k + 1].y;
      const hasCaptionBetween =
        k - segStart >= 1 &&
        sorted.length - (k + 1) >= 2 &&
        tableCaptions.some((tc) => tc.y < upperY - 2 && tc.y > lowerY + 2 && tc.x >= grp.xLeft - 40 && tc.x <= grp.xRight + 40);
      if (hasCaptionBetween) {
        emitSegmentBox(segStart, k);
        segStart = k + 1;
      }
    }
    emitSegmentBox(segStart, sorted.length - 1);
  }

  return boxes.sort((a, b) => b.yTop - a.yTop || a.xLeft - b.xLeft);
}

/**
 * `inspectPdfPhysicalGeometry(pdfBuffer, { minTableFontPt, maxLeftAlignDxPt, maxSideBySideDyPt, captionAlignmentMode })`
 */
export function inspectPdfPhysicalGeometry(
  pdfBuffer,
  {
    minTableFontPt = 6.2,
    maxLeftAlignDxPt = 1.0,
    maxSideBySideDyPt = 0.5,
    captionAlignmentMode = 'auto',
  } = {}
) {
  let buf;
  if (Buffer.isBuffer(pdfBuffer)) {
    buf = pdfBuffer;
  } else if (pdfBuffer instanceof Uint8Array) {
    buf = Buffer.from(pdfBuffer);
  } else if (typeof pdfBuffer === 'string') {
    buf = pdfBuffer.startsWith('%PDF-') ? Buffer.from(pdfBuffer, 'latin1') : fs.readFileSync(pdfBuffer);
  } else {
    throw Object.assign(new Error('inspectPdfPhysicalGeometry: pdfBuffer (Buffer or file path) is required'), { exitCode: 2 });
  }

  const latin = buf.toString('latin1');
  if (!latin.slice(0, 1024).includes('%PDF-')) {
    throw Object.assign(new Error('inspectPdfPhysicalGeometry: input is not a valid PDF ("%PDF-" header missing)'), { exitCode: 2 });
  }

  const objectsById = new Map();
  const orderedObjects = [];
  const budgetState = { totalInflated: 0, limitExceeded: false };

  const objRe = /(?:^|[\r\n\s])(\d+)[ \t]+(\d+)[ \t]+obj\b/g;
  let m;
  while ((m = objRe.exec(latin)) !== null) {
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
    const rec = { objNum, dictText, rawStreamBuf, decodedStreamLatin: undefined };
    objectsById.set(objNum, rec);
    orderedObjects.push(rec);
    objRe.lastIndex = endObjIdx + 6;
  }

  const getDecodedStream = (rec) => {
    if (!rec || !rec.rawStreamBuf) return null;
    if (rec.decodedStreamLatin !== undefined) return rec.decodedStreamLatin;
    const isFlate = /\/(?:FlateDecode|Fl)\b/.test(rec.dictText);
    const hasUnsupportedFilter = /\/(?:DCTDecode|JPXDecode|JBIG2Decode|CCITTFaxDecode|LZWDecode|RunLengthDecode)\b/.test(rec.dictText);
    if (hasUnsupportedFilter) {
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

  // Unpack PDF 1.5+ /Type /ObjStm compressed objects into objectsById so Type3 fonts and Pages inside ObjStm are visible
  for (const rec of [...orderedObjects]) {
    if (/\/Type[ \t\r\n]*\/ObjStm\b/.test(rec.dictText) && rec.rawStreamBuf) {
      const dec = getDecodedStream(rec);
      const firstM = /\/First[ \t\r\n]+(\d+)/.exec(rec.dictText);
      const nM = /\/N[ \t\r\n]+(\d+)/.exec(rec.dictText);
      if (dec && firstM) {
        const firstOff = Number(firstM[1]);
        const count = nM ? Number(nM[1]) : 512;
        const headerNums = (dec.slice(0, firstOff).trim().split(/\s+/) || []).map(Number);
        const pairs = [];
        for (let pi = 0; pi + 1 < headerNums.length && pairs.length < count; pi += 2) {
          if (Number.isFinite(headerNums[pi]) && Number.isFinite(headerNums[pi + 1])) {
            pairs.push({ id: headerNums[pi], off: firstOff + headerNums[pi + 1] });
          }
        }
        for (let pi = 0; pi < pairs.length; pi++) {
          const endOff = pi + 1 < pairs.length ? pairs[pi + 1].off : dec.length;
          const subDict = dec.slice(pairs[pi].off, endOff);
          if (!objectsById.has(pairs[pi].id)) {
            const subRec = { objNum: pairs[pi].id, dictText: subDict, rawStreamBuf: null, decodedStreamLatin: null };
            objectsById.set(subRec.objNum, subRec);
            orderedObjects.push(subRec);
          }
        }
      }
    }
  }

  // 1. Scan object dictionaries (never content streams!) for /Subtype /Type3 bitmap fonts
  const type3FontsDetected = [];
  for (const rec of orderedObjects) {
    if (/\/Subtype[ \t\r\n]*\/Type3(?![A-Za-z0-9])/.test(rec.dictText)) {
      const bfM = /\/(?:BaseFont|Name)[ \t\r\n]*\/([^\s/<>[\]()]+)/.exec(rec.dictText);
      type3FontsDetected.push({
        objId: rec.objNum,
        baseFont: bfM ? bfM[1] : `Type3_obj_${rec.objNum}`,
      });
    }
  }
  const type3FontCount = type3FontsDetected.length;

  // 2. Order leaf /Type /Page objects via /Pages /Kids tree
  const leafById = new Map();
  const pagesNodes = [];
  for (const rec of orderedObjects) {
    if (/\/Type[ \t\r\n]*\/Page(?![A-Za-z])/.test(rec.dictText)) {
      leafById.set(rec.objNum, rec);
    } else if (/\/Type[ \t\r\n]*\/Pages(?![A-Za-z])/.test(rec.dictText)) {
      pagesNodes.push(rec);
    }
  }

  const orderedLeaves = [];
  const visitedIds = new Set();
  const walkKids = (nodeId, depth) => {
    if (depth > 16 || visitedIds.has(nodeId)) return;
    visitedIds.add(nodeId);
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
    const closeB = readBalancedBracket(node.dictText, openB);
    const kidsBody = closeB > openB ? node.dictText.slice(openB + 1, closeB - 1) : node.dictText.slice(openB + 1);
    for (const rm of kidsBody.matchAll(/\b(\d+)[ \t]+\d+[ \t]+R\b/g)) {
      walkKids(Number(rm[1]), depth + 1);
    }
  };

  const rootPages = pagesNodes.find((n) => !/\/Parent\b/.test(n.dictText)) || pagesNodes[0];
  if (rootPages) walkKids(rootPages.objNum, 0);
  for (const rec of orderedObjects) {
    if (leafById.has(rec.objNum) && !orderedLeaves.includes(rec)) orderedLeaves.push(rec);
  }

  const resolveXObjectMap = (dictText, depth = 0) => {
    if (depth > 3 || !dictText) return null;
    let resText = dictText;
    const resRef = /\/Resources[ \t\r\n]+(\d+)[ \t]+\d+[ \t]+R\b/.exec(dictText);
    if (resRef && objectsById.has(Number(resRef[1]))) {
      resText = objectsById.get(Number(resRef[1])).dictText;
    }
    let xobjSection = resText;
    const xRef = /\/XObject[ \t\r\n]+(\d+)[ \t]+\d+[ \t]+R\b/.exec(resText);
    if (xRef && objectsById.has(Number(xRef[1]))) {
      xobjSection = objectsById.get(Number(xRef[1])).dictText;
    } else {
      const xKeyIdx = resText.indexOf('/XObject');
      if (xKeyIdx < 0) return null;
      const openDict = resText.indexOf('<<', xKeyIdx + 8);
      if (openDict < 0) return null;
      const closeDict = resText.indexOf('>>', openDict + 2);
      if (closeDict < 0) return null;
      xobjSection = resText.slice(openDict + 2, closeDict);
    }
    const map = new Map();
    for (const xm of xobjSection.matchAll(/(\/[A-Za-z0-9_.+-]+)[ \t\r\n]+(\d+)[ \t]+\d+[ \t]+R\b/g)) {
      const targetObj = objectsById.get(Number(xm[2]));
      if (targetObj && /\/Subtype[ \t\r\n]*\/Form\b/.test(targetObj.dictText)) {
        const streamText = getDecodedStream(targetObj);
        if (streamText) {
          let matrix = null;
          const matM = /\/Matrix[ \t\r\n]*\[([^\]]+)\]/.exec(targetObj.dictText);
          if (matM) {
            const nums = matM[1].trim().split(/\s+/).map(Number);
            if (nums.length === 6 && nums.every(Number.isFinite)) matrix = nums;
          }
          map.set(xm[1], {
            streamText,
            matrix,
            childXObjects: resolveXObjectMap(targetObj.dictText, depth + 1),
          });
        }
      }
    }
    return map.size > 0 ? map : null;
  };

  const allTableBoxes = [];
  const undersizedTables = [];
  const tableAlignmentViolations = [];
  let minTableEffectiveFontPt = null;

  for (let pIdx = 0; pIdx < orderedLeaves.length; pIdx++) {
    const leaf = orderedLeaves[pIdx];
    const pageNum = pIdx + 1;
    const contentIds = [];
    const arrM = /\/Contents[ \t\r\n]*\[([^\]]*)\]/.exec(leaf.dictText);
    if (arrM) {
      for (const rm of arrM[1].matchAll(/\b(\d+)[ \t]+\d+[ \t]+R\b/g)) contentIds.push(Number(rm[1]));
    } else {
      const singleM = /\/Contents[ \t\r\n]+(\d+)[ \t]+\d+[ \t]+R\b/.exec(leaf.dictText);
      if (singleM) contentIds.push(Number(singleM[1]));
    }

    const streamChunks = [];
    if (contentIds.length > 0) {
      for (const cid of contentIds) {
        const dec = getDecodedStream(objectsById.get(cid));
        if (dec) streamChunks.push(dec);
      }
    } else if (leaf.rawStreamBuf) {
      const dec = getDecodedStream(leaf);
      if (dec) streamChunks.push(dec);
    }
    if (streamChunks.length === 0) continue;

    const xobjects = resolveXObjectMap(leaf.dictText);
    const { rules, textRuns } = executePageContentStream(pageNum, streamChunks.join('\n'), xobjects);
    const pageBoxes = buildPageTableBoxes(pageNum, rules, textRuns);
    if (pageBoxes.length === 0) continue;

    // Estimate page left margin from page content (excluding near-zero headers/artifacts < 18pt)
    const candidateXs = [
      ...textRuns.filter((t) => t.x >= 18).map((t) => t.x),
      ...pageBoxes.filter((b) => b.xLeft >= 18).map((b) => b.xLeft),
    ];
    const pageMarginLeft = candidateXs.length > 0 ? Math.min(...candidateXs) : 72;

    for (const box of pageBoxes) {
      allTableBoxes.push(box);

      // Collect non-script data/header text tokens (visible alphanumeric/numeric length >= 2) inside TableBox
      const insideRuns = textRuns.filter((t) => {
        if (t.x < box.xLeft - 5 || t.x > box.xRight + 5) return false;
        if (t.y < box.yBottom - 3.5 || t.y > box.yTop + 3.5) return false;
        const nonSpaceLen = t.trimmed.replace(/\s+/g, '').length;
        return nonSpaceLen >= 2;
      });

      if (insideRuns.length > 0) {
        let boxMinPt = Infinity;
        let minSample = '';
        for (const r of insideRuns) {
          if (r.effectiveFontPt < boxMinPt) {
            boxMinPt = r.effectiveFontPt;
            minSample = r.trimmed;
          }
        }
        const roundedMin = Number(boxMinPt.toFixed(2));
        if (minTableEffectiveFontPt === null || roundedMin < minTableEffectiveFontPt) {
          minTableEffectiveFontPt = roundedMin;
        }
        if (roundedMin < minTableFontPt) {
          undersizedTables.push({
            page: pageNum,
            minFontPt: roundedMin,
            thresholdPt: minTableFontPt,
            sampleText: minSample.slice(0, 60),
            box,
          });
        }
      }

      // Check left-aligned table caption vs TableBox left edge |dx| <= maxLeftAlignDxPt
      if (captionAlignmentMode !== 'center') {
        const aboveCaptions = textRuns.filter((t) => {
          const dyAbove = t.y - box.yTop;
          if (dyAbove < 2.5 || dyAbove > 48) return false;
          if (t.x > box.xRight + 30 || t.x + t.widthEst < box.xLeft - 40) return false;
          return /\bTable[ \t~]*(?:\d+|[IVX]+)\b/i.test(t.trimmed);
        });

        if (aboveCaptions.length > 0) {
          // Pick closest caption above box.yTop
          aboveCaptions.sort((a, b) => a.y - b.y || a.x - b.x);
          const cap = aboveCaptions[0];
          const xCaptionLeft = Number(cap.x.toFixed(2));
          const isLeftAlignedCaption =
            captionAlignmentMode === 'left' ||
            (captionAlignmentMode === 'auto' && xCaptionLeft <= pageMarginLeft + 5.0);

          if (isLeftAlignedCaption) {
            const dx = Number((box.xLeft - xCaptionLeft).toFixed(2));
            if (Math.abs(dx) > maxLeftAlignDxPt) {
              tableAlignmentViolations.push({
                kind: 'left_edge_dx_exceeded',
                page: pageNum,
                dx,
                maxAllowedDxPt: maxLeftAlignDxPt,
                xTableLeft: box.xLeft,
                xCaptionLeft,
                captionSample: cap.trimmed.slice(0, 60),
              });
            }
          }
        }
      }
    }

    // Check side-by-side dual-table top-rule vertical collinearity |dy| <= maxSideBySideDyPt
    for (let i = 0; i < pageBoxes.length; i++) {
      for (let j = i + 1; j < pageBoxes.length; j++) {
        const [leftBox, rightBox] = pageBoxes[i].xLeft <= pageBoxes[j].xLeft ? [pageBoxes[i], pageBoxes[j]] : [pageBoxes[j], pageBoxes[i]];
        const horizontallyDisjoint = leftBox.xRight + 6.0 <= rightBox.xLeft;
        const verticallyPaired = Math.abs(leftBox.yTop - rightBox.yTop) <= 25.0;
        if (horizontallyDisjoint && verticallyPaired) {
          const dy = Number((leftBox.yTop - rightBox.yTop).toFixed(2));
          if (Math.abs(dy) > maxSideBySideDyPt) {
            tableAlignmentViolations.push({
              kind: 'side_by_side_top_dy_exceeded',
              page: pageNum,
              dy,
              maxAllowedDyPt: maxSideBySideDyPt,
              yTopLeft: leftBox.yTop,
              yTopRight: rightBox.yTop,
              leftBox,
              rightBox,
            });
          }
        }
      }
    }
  }

  const errors = [];
  const warnings = [];
  if (type3FontCount > 0) {
    errors.push(
      `Detected ${type3FontCount} Type3 bitmap font(s) (${type3FontsDetected.map((f) => f.baseFont).slice(0, 5).join(', ')}); export vector graphics with embedded Type1/TrueType outlines (pdf.fonttype = 42)`
    );
  }
  for (const ut of undersizedTables) {
    errors.push(
      `Page ${ut.page}: table effective rendered font size is ${ut.minFontPt}pt (< ${ut.thresholdPt}pt minimum floor; sample "${ut.sampleText}")`
    );
  }
  for (const av of tableAlignmentViolations) {
    if (av.kind === 'left_edge_dx_exceeded') {
      errors.push(
        `Page ${av.page}: left-aligned table border offset |dx| = ${Math.abs(av.dx)}pt > ${av.maxAllowedDxPt}pt (table xLeft=${av.xTableLeft}pt vs caption xLeft=${av.xCaptionLeft}pt)`
      );
    } else if (av.kind === 'side_by_side_top_dy_exceeded') {
      errors.push(
        `Page ${av.page}: side-by-side table top-rule vertical misalignment |dy| = ${Math.abs(av.dy)}pt > ${av.maxAllowedDyPt}pt (yTopLeft=${av.yTopLeft}pt vs yTopRight=${av.yTopRight}pt)`
      );
    }
  }
  if (budgetState.limitExceeded) {
    warnings.push('PDF Flate stream decompression cap reached (4 MB per stream / 32 MB cumulative)');
  }

  return {
    ok: errors.length === 0,
    pageCount: orderedLeaves.length,
    type3FontCount,
    type3FontsDetected,
    tableCount: allTableBoxes.length,
    tableBoxes: allTableBoxes,
    minTableEffectiveFontPt,
    minTableFontThresholdPt: minTableFontPt,
    undersizedTables,
    tableAlignmentViolations,
    flateLimitExceeded: budgetState.limitExceeded,
    errors,
    warnings,
  };
}
