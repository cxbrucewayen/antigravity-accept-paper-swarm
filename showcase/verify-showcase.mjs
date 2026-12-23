#!/usr/bin/env node
/**
 * Accept Paper Swarm Showcase — Zero-Dependency Automated Contract & Quality Gate Suite (V1–V8)
 *
 * Covers all mandatory architectural, plain-language, visual, and packaging gates
 * frozen in `docs/specs/showcase-ui-arch.md` (§2–§6), `docs/specs/showcase-ui-spec.md` (§2.2),
 * and `DESIGN.md`:
 *
 * - V1: Module completeness, zero `<script type="module">`, zero external CDN / `localhost`,
 *       inline `#ios26-liquid-refract` SVG filter, and default-closed `#geek-drawer`.
 * - V2: `window.APS_SHOWCASE_DATA` VM execution, deep-freeze, 100% `zh`/`en` structural
 *       isomorphism, and exact domain cardinalities (6 pains / 5 scenarios / 9 groups = 18 agents
 *       / 5 emergencies / 4 guarantees / 22 acknowledgements / 17 geek subcommands / 5 hosts / 6 siblings).
 * - V3: Main reading flow anti-jargon & anti-AI-slop word-boundary scan (all 71 expanded entries
 *       of the 58 `BANNED_MAIN_JARGON` rules + 6 `BANNED_EN_AI_SLOP` terms, exempting real CLI flags
 *       such as `--mode bib-audit` and excluding `#geek-drawer`).
 * - V4: Zero native color Emoji scan + 100% conformance to the 30 frozen `IconKey`s and
 *       100% SVG implementation in `showcase/scripts/app.js` `ICON_MAP`.
 * - V5: Cross-module DOM ID, `data-*` state attributes, CSS custom properties, canonical CSS classes,
 *       and iOS 26 Liquid Glass optical & anti-slop CSS audit across HTML, CSS, and JS.
 * - V6: Auto-install prompt & GitHub URL fidelity + zero personal social solicitation clutter.
 * - V7: Portable single-file bundle (`dist/accept-paper-swarm-showcase.html`) build, VM syntax
 *       compilation of all inline `<script>` blocks, data equivalence, and `$HOME` / `$accept-paper-swarm`
 *       dollar-macro integrity.
 * - V8: Existing repository zero-pollution (`git status --porcelain`) & `npm run validate` regression gate.
 */

import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { execFileSync, execSync } from 'node:child_process';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  buildPortableShowcase,
  EXPECTED_CSS_ORDER,
  EXPECTED_JS_ORDER
} from './build-portable.mjs';

const __filename = fileURLToPath(import.meta.url);
const SHOWCASE_DIR = path.dirname(__filename);
const REPO_ROOT = path.resolve(SHOWCASE_DIR, '..');
const PORTABLE_BUNDLE_PATH = path.join(REPO_ROOT, 'dist', 'accept-paper-swarm-showcase.html');

const REQUIRED_SHOWCASE_FILES = Object.freeze([
  'index.html',
  'data/showcase-content.js',
  'styles/tokens.css',
  'styles/liquid-glass.css',
  'styles/layout.css',
  'scripts/liquid-physics.js',
  'scripts/app.js'
]);

/**
 * 30 Frozen Dual-Tone Optical SVG Icon Keys (`docs/specs/showcase-ui-arch.md` §3.2)
 */
const FROZEN_ICON_KEYS = Object.freeze([
  'crystal-logo',
  'shield-lock',
  'search-check',
  'eye-off',
  'files-trio',
  'copy',
  'check',
  'arrow-down',
  'external-link',
  'github',
  'sun',
  'moon',
  'frame-poster',
  'alert-octagon',
  'shield-check',
  'code-csv',
  'book-exemplar',
  'layout-template',
  'sparkles-clean',
  'file-check',
  'file-diff',
  'mail-reply',
  'pen-paper',
  'git-revision',
  'layers-playbook',
  'file-markdown',
  'bib-audit',
  'compass-editor',
  'users-pair',
  'terminal-cli'
]);
const FROZEN_ICON_KEY_SET = new Set(FROZEN_ICON_KEYS);

/**
 * Complete `BANNED_MAIN_JARGON` & `BANNED_EN_AI_SLOP` lists (`docs/specs/showcase-ui-spec.md` §2.2)
 * Held exclusively in `verify-showcase.mjs` (never inside `showcase-content.js`).
 */
const BANNED_MAIN_JARGON = Object.freeze([
  'Wave 0-4',
  'Wave 0–4',
  'Wave 0',
  'Wave 1',
  'Wave 2',
  'Wave 3',
  'Wave 4',
  'consistency-lock.json',
  'revision-contract.json',
  'author-decisions.json',
  'frozen-metrics.json',
  'baseline-profile.json',
  'venue-profile.json',
  'resources-manifest.json',
  'step-complete.json',
  'ownership.json',
  'active-run.json',
  'main.aux',
  'manuscript-aux-labels.tex',
  '5-tuple',
  'response-template.sty',
  'RL-1..RL-12',
  'RL-1..12',
  'RL-3b',
  'RL-6e',
  'RL-9',
  'RL-12',
  'M1-M9',
  'M1–M9',
  'M9_section_word_envelope',
  'T1-T12',
  'T1–T12',
  'L1-L10',
  'L1–L10',
  'S1-S6',
  'S1–S6',
  'MH-1..MH-8',
  'D1-D5',
  'D1–D5',
  'TERM-XX',
  '0-7 栏目',
  '0—7 栏目',
  '去词汇化',
  'de-lexicalized',
  'delexicalized',
  '最小上下文切片',
  'minimum context slicing',
  'TCB',
  'Option-HITL',
  'HITL #1',
  'HITL #2',
  'pdf-checker-1..V',
  '10-gram',
  'SHA-256 脏页锁',
  'dirty-page SHA-256',
  '三区物理隔离',
  '3-Zone Physical Isolation',
  'strict_explicit_only',
  'PreToolUse',
  'SubagentStop',
  '3-Strike',
  'Mode A',
  'Mode B',
  'Mode C',
  'Mode D',
  'Mode E',
  '模式 A',
  '模式 B',
  '模式 C',
  '模式 D',
  '模式 E'
]);

const BANNED_EN_AI_SLOP = Object.freeze([
  'delve',
  'tapestry',
  'testament to',
  'ever-evolving',
  'game-changer',
  'revolutionize'
]);

const EXPECTED_GEEK_SUBCOMMANDS = Object.freeze([
  'init-workspace',
  'pdf-probe',
  'pdf-render-pages',
  'pdf-md-lint',
  'style-lint',
  'citation-map',
  'lit-lookup',
  'bib-canonicalize',
  'bib-audit',
  'template-probe',
  'manuscript-lint',
  'log-audit',
  'revision-init',
  'revision-scope-audit',
  'marked-manuscript',
  'response-letter-lint',
  'stage-deliverable'
]);

const EXPECTED_SIBLING_URLS = Object.freeze([
  'https://github.com/cxbrucewayen/antigravity-eureka-research-swarm',
  'https://github.com/cxbrucewayen/antigravity-atlas-figure-swarm',
  'https://github.com/cxbrucewayen/antigravity-gstack-swarm',
  'https://github.com/cxbrucewayen/antigravity-lumiere-film-swarm',
  'https://github.com/cxbrucewayen/antigravity-viral-media-swarm',
  'https://github.com/cxbrucewayen/antigravity-swarm-template'
]);

/* ========================================================================== */
/* Helper Utilities                                                           */
/* ========================================================================== */

function readShowcaseFile(relPath) {
  const fullPath = path.join(SHOWCASE_DIR, relPath);
  assert.ok(fs.existsSync(fullPath), `Expected showcase file to exist: showcase/${relPath}`);
  const raw = fs.readFileSync(fullPath, 'utf8');
  return raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw;
}

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Compiles a banned jargon or AI-slop phrase into a precise word-boundary RegExp.
 * Specifically guards `--mode bib-audit` from false-matching `Mode B` (`/\bMode\s+[A-E]\b/`).
 */
function buildBannedTermRegex(term, category) {
  if (/^Mode [A-E]$/.test(term)) {
    const letter = term.slice(-1);
    return new RegExp(`(?<!-)\\b[Mm]ode\\s+${letter}\\b`);
  }
  if (/^模式 [A-E]$/.test(term)) {
    const letter = term.slice(-1);
    return new RegExp(`模式\\s*${letter}(?![A-Za-z0-9_])`);
  }
  if (category === 'ai-slop') {
    switch (term) {
      case 'delve':
        return /\bdelv(?:e|es|ed|ing)\b/i;
      case 'tapestry':
        return /\btapestr(?:y|ies)\b/i;
      case 'game-changer':
        return /\bgame-chang(?:er|ers|ing)\b/i;
      case 'revolutionize':
        return /\brevolutioniz(?:e|es|ed|ing)\b/i;
      default: {
        const flexSpace = escapeRegExp(term).replace(/\s+/g, '\\s+');
        return new RegExp(`\\b${flexSpace}\\b`, 'i');
      }
    }
  }

  // Exact case-sensitive codes
  const caseSensitiveSet = new Set([
    'TCB',
    'RL-1..RL-12',
    'RL-1..12',
    'RL-3b',
    'RL-6e',
    'RL-9',
    'RL-12',
    'M1-M9',
    'M1–M9',
    'T1-T12',
    'T1–T12',
    'L1-L10',
    'L1–L10',
    'S1-S6',
    'S1–S6',
    'MH-1..MH-8',
    'D1-D5',
    'D1–D5',
    'TERM-XX',
    'PreToolUse',
    'SubagentStop'
  ]);

  let pattern = escapeRegExp(term).replace(/\s+/g, '\\s+');
  if (/^[A-Za-z0-9_]/.test(term)) {
    pattern = `(?<![A-Za-z0-9_])${pattern}`;
  }
  if (/[A-Za-z0-9_]$/.test(term)) {
    pattern = `${pattern}(?![A-Za-z0-9_])`;
  }
  const flags = caseSensitiveSet.has(term) ? '' : 'i';
  return new RegExp(pattern, flags);
}

const COMPILED_BANNED_RULES = Object.freeze([
  ...BANNED_MAIN_JARGON.map((term) => ({
    term,
    category: 'jargon',
    regex: buildBannedTermRegex(term, 'jargon')
  })),
  ...BANNED_EN_AI_SLOP.map((term) => ({
    term,
    category: 'ai-slop',
    regex: buildBannedTermRegex(term, 'ai-slop')
  }))
]);

function scanBannedTerms(text, locationLabel) {
  const violations = [];
  for (const rule of COMPILED_BANNED_RULES) {
    const match = rule.regex.exec(text);
    if (match) {
      violations.push(
        `[${rule.category}] "${rule.term}" matched "${match[0]}" at ${locationLabel}`
      );
    }
  }
  return violations;
}

/**
 * Strips CSS block comments while preserving line structure.
 */
function stripCssComments(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, ' '));
}

/**
 * Strips JS comments (`//...`, `/*...*\/`) and string/template literals so static checks
 * for banned browser API calls (`alert(`, `fetch(`, `XMLHttpRequest`) never false-positive on comments.
 */
function stripJsCommentsAndStrings(code) {
  let out = '';
  let i = 0;
  const len = code.length;
  let lastSigChar = '(';

  while (i < len) {
    const ch = code[i];
    const next = code[i + 1];

    // Single-line comment
    if (ch === '/' && next === '/') {
      i += 2;
      while (i < len && code[i] !== '\n') i += 1;
      continue;
    }
    // Block comment
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < len && !(code[i] === '*' && code[i + 1] === '/')) {
        if (code[i] === '\n') out += '\n';
        i += 1;
      }
      i += 2;
      continue;
    }
    // Single or double quoted string
    if (ch === "'" || ch === '"') {
      const quote = ch;
      out += '""';
      i += 1;
      while (i < len && code[i] !== quote) {
        if (code[i] === '\\') i += 2;
        else {
          if (code[i] === '\n') out += '\n';
          i += 1;
        }
      }
      i += 1;
      lastSigChar = '"';
      continue;
    }
    // Template literal (flattened to placeholder string)
    if (ch === '`') {
      out += '""';
      i += 1;
      while (i < len && code[i] !== '`') {
        if (code[i] === '\\') i += 2;
        else {
          if (code[i] === '\n') out += '\n';
          i += 1;
        }
      }
      i += 1;
      lastSigChar = '`';
      continue;
    }
    // RegExp literal heuristic so `//` inside `/https?:\/\//` is not misparsed as a comment
    if (ch === '/' && '=(,[!:?&|{};~+-*%^<>'.includes(lastSigChar)) {
      out += '/rx/';
      i += 1;
      let inCharClass = false;
      while (i < len) {
        if (code[i] === '\\') {
          i += 2;
          continue;
        }
        if (code[i] === '[') inCharClass = true;
        else if (code[i] === ']') inCharClass = false;
        else if (code[i] === '/' && !inCharClass) {
          i += 1;
          while (i < len && /[a-z]/i.test(code[i])) i += 1;
          break;
        } else if (code[i] === '\n') {
          break;
        }
        i += 1;
      }
      lastSigChar = '/';
      continue;
    }

    out += ch;
    if (!/\s/.test(ch)) {
      lastSigChar = ch;
    }
    i += 1;
  }
  return out;
}

/**
 * Evaluates `showcase-content.js` inside an isolated `node:vm` context.
 */
function loadShowcaseDataFromCode(jsCode, filename = 'showcase/data/showcase-content.js') {
  const sandbox = {};
  sandbox.window = sandbox;
  sandbox.self = sandbox;
  sandbox.globalThis = sandbox;
  const context = vm.createContext(sandbox);
  const script = new vm.Script(jsCode, { filename });
  script.runInContext(context, { timeout: 5000 });
  assert.ok(
    sandbox.APS_SHOWCASE_DATA && typeof sandbox.APS_SHOWCASE_DATA === 'object',
    `${filename} did not mount window.APS_SHOWCASE_DATA`
  );
  return sandbox.APS_SHOWCASE_DATA;
}

function assertDeepFrozen(node, currentPath = 'window.APS_SHOWCASE_DATA') {
  if (node === null || typeof node !== 'object') return;
  assert.equal(
    Object.isFrozen(node),
    true,
    `Expected object/array at "${currentPath}" to be deep-frozen via Object.freeze()`
  );
  if (Array.isArray(node)) {
    for (let i = 0; i < node.length; i += 1) {
      assertDeepFrozen(node[i], `${currentPath}[${i}]`);
    }
  } else {
    for (const key of Object.keys(node)) {
      assertDeepFrozen(node[key], `${currentPath}.${key}`);
    }
  }
}

const INVARIANT_ENUM_KEYS = new Set([
  'id',
  'icon',
  'bentoSpan',
  'kind',
  'href',
  'url',
  'index',
  'headcount',
  'stageId',
  'groupNumber',
  'number',
  'indexLabel',
  'step',
  'stepBadge'
]);

function assertIsomorphicShape(zhNode, enNode, currentPath = 'locale') {
  assert.equal(
    typeof zhNode,
    typeof enNode,
    `Type mismatch between zh and en at "${currentPath}": zh=${typeof zhNode}, en=${typeof enNode}`
  );
  assert.equal(
    zhNode === null,
    enNode === null,
    `Nullability mismatch between zh and en at "${currentPath}"`
  );
  if (zhNode === null) return;

  if (typeof zhNode === 'string') {
    assert.ok(
      zhNode.trim().length > 0,
      `Empty string in zh at "${currentPath}"`
    );
    assert.ok(
      enNode.trim().length > 0,
      `Empty string in en at "${currentPath}"`
    );
    return;
  }

  if (typeof zhNode !== 'object') return;

  assert.equal(
    Array.isArray(zhNode),
    Array.isArray(enNode),
    `Array vs Object mismatch between zh and en at "${currentPath}"`
  );

  if (Array.isArray(zhNode)) {
    assert.equal(
      zhNode.length,
      enNode.length,
      `Array length mismatch between zh (${zhNode.length}) and en (${enNode.length}) at "${currentPath}"`
    );
    for (let i = 0; i < zhNode.length; i += 1) {
      assertIsomorphicShape(zhNode[i], enNode[i], `${currentPath}[${i}]`);
    }
    return;
  }

  const zhKeys = Object.keys(zhNode).sort();
  const enKeys = Object.keys(enNode).sort();
  assert.deepEqual(
    zhKeys,
    enKeys,
    `Object keys mismatch between zh and en at "${currentPath}"`
  );

  for (const key of zhKeys) {
    const childPath = `${currentPath}.${key}`;
    if (INVARIANT_ENUM_KEYS.has(key)) {
      assert.deepEqual(
        zhNode[key],
        enNode[key],
        `Invariant enum/structural field "${childPath}" must match identically between zh (${JSON.stringify(zhNode[key])}) and en (${JSON.stringify(enNode[key])})`
      );
    }
    if (key === 'fileName') {
      assert.equal(
        zhNode[key],
        enNode[key],
        `PDF preview fileName at "${childPath}" must match between zh and en`
      );
    }
    assertIsomorphicShape(zhNode[key], enNode[key], childPath);
  }
}

function collectStringLeaves(node, currentPath, out = [], skipKeys = new Set()) {
  if (node === null || node === undefined) return out;
  if (typeof node === 'string') {
    out.push({ path: currentPath, value: node });
    return out;
  }
  if (Array.isArray(node)) {
    for (let i = 0; i < node.length; i += 1) {
      collectStringLeaves(node[i], `${currentPath}[${i}]`, out, skipKeys);
    }
    return out;
  }
  if (typeof node === 'object') {
    for (const key of Object.keys(node)) {
      if (skipKeys.has(key)) continue;
      collectStringLeaves(node[key], `${currentPath}.${key}`, out, skipKeys);
    }
  }
  return out;
}

function collectIconFields(node, currentPath, out = []) {
  if (node === null || typeof node !== 'object') return out;
  if (Array.isArray(node)) {
    for (let i = 0; i < node.length; i += 1) {
      collectIconFields(node[i], `${currentPath}[${i}]`, out);
    }
    return out;
  }
  for (const key of Object.keys(node)) {
    const val = node[key];
    const nextPath = `${currentPath}.${key}`;
    if (key === 'icon' && typeof val === 'string') {
      out.push({ path: nextPath, icon: val });
    }
    collectIconFields(val, nextPath, out);
  }
  return out;
}

/**
 * Removes balanced `<details id="geek-drawer" ...>...</details>` blocks from HTML
 * before scanning main-reading-flow visible static text.
 */
function stripGeekDrawerFromHtml(html) {
  const startMatch = /<details\b[^>]*(?:\bid\s*=\s*["']geek-drawer["']|\bdata-geek-drawer\s*=\s*["']true["'])[^>]*>/i.exec(html);
  if (!startMatch) return html;
  const startIdx = startMatch.index;
  const tagRe = /<\/?details\b[^>]*>/gi;
  tagRe.lastIndex = startIdx;
  let depth = 0;
  let m;
  while ((m = tagRe.exec(html)) !== null) {
    if (m[0].startsWith('</')) {
      depth -= 1;
      if (depth === 0) {
        return html.slice(0, startIdx) + html.slice(tagRe.lastIndex);
      }
    } else {
      depth += 1;
    }
  }
  return html;
}

function extractVisibleMainHtmlText(html) {
  const withoutGeek = stripGeekDrawerFromHtml(html);
  return withoutGeek
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<svg\b[^>]*>[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/* ========================================================================== */
/* Gate V1: Module Completeness, Dual-Protocol Zero-CORS & SVG Filter         */
/* ========================================================================== */

describe('V1 · Module Completeness, file:// Zero-CORS & Inline SVG Filter Gate', () => {
  it('verifies all 7 modular showcase source files exist and are non-empty', () => {
    for (const rel of REQUIRED_SHOWCASE_FILES) {
      const full = path.join(SHOWCASE_DIR, rel);
      assert.ok(fs.existsSync(full), `Missing required showcase file: showcase/${rel}`);
      const stat = fs.statSync(full);
      assert.ok(stat.isFile() && stat.size > 0, `Showcase file is empty: showcase/${rel}`);
    }
  });

  it('enforces classic IIFE script loading (zero <script type="module">, exact CSS/JS order, #aps-boot-state in <head>)', () => {
    const html = readShowcaseFile('index.html');
    assert.equal(
      /<script\b[^>]*\btype\s*=\s*["']module["']/i.test(html),
      false,
      'showcase/index.html must not contain <script type="module"> (breaks file:// via CORS)'
    );

    const headMatch = /<head\b[^>]*>([\s\S]*?)<\/head>/i.exec(html);
    assert.ok(headMatch, 'showcase/index.html must contain a <head>...</head> section');
    assert.match(
      headMatch[1],
      /<script\b[^>]*\bid\s*=\s*["']aps-boot-state["'][^>]*>[\s\S]*?try\s*\{[\s\S]*?localStorage[\s\S]*?\}\s*catch/i,
      '<head> must include synchronous #aps-boot-state script with try/catch localStorage guard'
    );

    const cssHrefs = [];
    const linkTags = html.match(/<link\b[^>]*>/gi) || [];
    for (const tag of linkTags) {
      if (/\brel\s*=\s*["'][^"']*\bstylesheet\b[^"']*["']/i.test(tag)) {
        const m = /\bhref\s*=\s*["']([^"']+)["']/i.exec(tag);
        if (m) cssHrefs.push(m[1]);
      }
    }
    assert.deepEqual(
      cssHrefs,
      [...EXPECTED_CSS_ORDER],
      `showcase/index.html stylesheet order must match ${JSON.stringify(EXPECTED_CSS_ORDER)}`
    );

    const jsSrcs = [];
    const scriptRe = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
    let sm;
    while ((sm = scriptRe.exec(html)) !== null) {
      const attrs = sm[1];
      const srcMatch = /\bsrc\s*=\s*["']([^"']+)["']/i.exec(attrs);
      if (srcMatch) {
        assert.match(
          attrs,
          /\bdefer\b/i,
          `<script src="${srcMatch[1]}"> must carry the defer attribute`
        );
        jsSrcs.push(srcMatch[1]);
      }
    }
    assert.deepEqual(
      jsSrcs,
      [...EXPECTED_JS_ORDER],
      `showcase/index.html deferred script order must match ${JSON.stringify(EXPECTED_JS_ORDER)}`
    );
  });

  it('compiles browser JS files in classic mode and forbids fetch(), XMLHttpRequest, and window.alert()', () => {
    for (const rel of ['data/showcase-content.js', 'scripts/liquid-physics.js', 'scripts/app.js']) {
      const code = readShowcaseFile(rel);
      assert.doesNotThrow(
        () => new vm.Script(code, { filename: `showcase/${rel}` }),
        `Classic script compilation failed (check for forbidden import/export) in showcase/${rel}`
      );

      const stripped = stripJsCommentsAndStrings(code);
      assert.equal(
        /\bfetch\s*\(/.test(stripped),
        false,
        `Forbidden fetch() call detected in showcase/${rel} (breaks file:// protocol)`
      );
      assert.equal(
        /\bXMLHttpRequest\b/.test(stripped),
        false,
        `Forbidden XMLHttpRequest usage detected in showcase/${rel}`
      );
      assert.equal(
        /(?:\bwindow\s*\.\s*)?\balert\s*\(/.test(stripped),
        false,
        `Forbidden alert() call detected in showcase/${rel} (use #lg-toast + inline hint instead)`
      );
    }
  });

  it('forbids external network-blocking CDNs and localhost URLs across all showcase assets', () => {
    const html = readShowcaseFile('index.html');
    assert.equal(
      /<(?:script|img|iframe)\b[^>]*\bsrc\s*=\s*["'](?:https?:)?\/\//i.test(html),
      false,
      'showcase/index.html must not load external http(s):// scripts, images, or iframes'
    );
    assert.equal(
      /<link\b[^>]*\bhref\s*=\s*["'](?:https?:)?\/\//i.test(html),
      false,
      'showcase/index.html must not load external http(s):// stylesheets or fonts'
    );

    const bannedDomainsRe =
      /\b(?:localhost|127\.0\.0\.1|fonts\.googleapis\.com|fonts\.gstatic\.com|unpkg\.com|cdn\.jsdelivr\.net|cdnjs\.cloudflare\.com)\b/i;

    for (const rel of REQUIRED_SHOWCASE_FILES) {
      const content = readShowcaseFile(rel);
      const hit = bannedDomainsRe.exec(content);
      assert.equal(
        hit,
        null,
        `Forbidden external CDN or localhost reference "${hit ? hit[0] : ''}" found in showcase/${rel}`
      );
    }
  });

  it('verifies inline #ios26-liquid-refract SVG lens filter and default-collapsed #geek-drawer', () => {
    const html = readShowcaseFile('index.html');
    const filterMatch =
      /<filter\b[^>]*\bid\s*=\s*["']ios26-liquid-refract["'][^>]*>([\s\S]*?)<\/filter>/i.exec(html);
    assert.ok(filterMatch, 'Missing inline SVG <filter id="ios26-liquid-refract"> in showcase/index.html');
    assert.match(filterMatch[1], /<feTurbulence\b/i, '#ios26-liquid-refract must include <feTurbulence>');
    assert.match(filterMatch[1], /<feGaussianBlur\b/i, '#ios26-liquid-refract must include <feGaussianBlur>');
    assert.match(filterMatch[1], /<feDisplacementMap\b/i, '#ios26-liquid-refract must include <feDisplacementMap>');

    const drawerTagMatch = /<details\b[^>]*\bid\s*=\s*["']geek-drawer["'][^>]*>/i.exec(html);
    assert.ok(drawerTagMatch, 'Missing <details id="geek-drawer"> in showcase/index.html');
    assert.match(
      drawerTagMatch[0],
      /\bdata-geek-drawer\s*=\s*["']true["']/i,
      '#geek-drawer must carry data-geek-drawer="true"'
    );
    assert.equal(
      /\bopen(?:\s|=|>|\/)/i.test(drawerTagMatch[0]),
      false,
      '#geek-drawer must be collapsed by default (must NOT carry initial open attribute)'
    );
  });
});

/* ========================================================================== */
/* Gate V2: window.APS_SHOWCASE_DATA Deep-Freeze, Isomorphism & Cardinalities */
/* ========================================================================== */

describe('V2 · window.APS_SHOWCASE_DATA VM Deep-Freeze, zh/en Isomorphism & Cardinalities', () => {
  it('mounts deep-frozen window.APS_SHOWCASE_DATA in node:vm with exact locked meta fields', () => {
    const data = loadShowcaseDataFromCode(readShowcaseFile('data/showcase-content.js'));
    assertDeepFrozen(data);

    assert.equal(data.schemaVersion, '1.0.0');
    assert.ok(data.meta && typeof data.meta === 'object');
    assert.equal(data.meta.productName, 'Accept Paper Swarm');
    assert.equal(data.meta.versionFull, 'v1.6.0');
    assert.equal(data.meta.versionShort, 'v1.6');
    assert.equal(data.meta.repoUrl, 'https://github.com/cxbrucewayen/antigravity-accept-paper-swarm');
    assert.equal(data.meta.license, 'MIT');
    assert.equal(data.meta.storageKey, 'aps_showcase_state_v1');
    assert.equal(data.meta.defaultLang, 'zh');
    assert.equal(data.meta.defaultTheme, 'dark');
    assert.equal(data.meta.defaultPosterMode, false);
    assert.equal(data.meta.defaultPainFilter, 'compare');
    assert.equal(data.meta.defaultScenarioId, 'full-paper');
    assert.equal(data.meta.defaultTeamGroupId, 'group-1');
    assert.equal(data.meta.defaultHostId, 'antigravity');
    assert.equal(data.meta.defaultShellId, 'powershell');
  });

  it('enforces 100% recursive key, type, array-length, and enum ID isomorphism between zh and en', () => {
    const data = loadShowcaseDataFromCode(readShowcaseFile('data/showcase-content.js'));
    assert.ok(data.zh && typeof data.zh === 'object', 'Missing data.zh bundle');
    assert.ok(data.en && typeof data.en === 'object', 'Missing data.en bundle');
    assertIsomorphicShape(data.zh, data.en, 'APS_SHOWCASE_DATA.<lang>');
  });

  it('verifies all frozen section cardinalities and 1+18=19 specialist headcount invariant', () => {
    const data = loadShowcaseDataFromCode(readShowcaseFile('data/showcase-content.js'));

    for (const lang of ['zh', 'en']) {
      const b = data[lang];

      // Act 0: 5 Nav Anchors
      assert.equal(b.nav.anchors.length, 5, `${lang}.nav.anchors must have 5 items`);
      assert.deepEqual(
        Array.from(b.nav.anchors, (a) => a.id),
        ['pain-points', 'scenarios', 'team', 'guarantees', 'quickstart']
      );

      // Act 1: Hero & 3-Stage Pipeline
      assert.equal(b.hero.headlineLines.length, 2, `${lang}.hero.headlineLines must have 2 lines`);
      assert.equal(b.hero.badges.length, 4, `${lang}.hero.badges must have 4 items`);
      assert.deepEqual(
        Array.from(b.hero.badges, (x) => x.id),
        ['readonly', 'literature', 'blind-deai', 'trio-pdf']
      );
      assert.equal(b.hero.pipeline.inputPod.items.length, 3);
      assert.equal(b.hero.pipeline.gatesPod.gates.length, 4);
      assert.equal(b.hero.pipeline.outputPod.items.length, 3);

      // Act 2: 3 Filters & 6 Pain Points
      assert.deepEqual(
        Array.from(b.painSection.filters, (f) => f.id),
        ['compare', 'pain', 'solution']
      );
      assert.equal(b.painPoints.length, 6, `${lang}.painPoints must have 6 cards`);
      assert.deepEqual(
        Array.from(b.painPoints, (p) => p.id),
        [
          'fake-citations',
          'drifted-decimals',
          'ai-cliches',
          'lazy-pdf',
          'collateral-edits',
          'desynced-reply'
        ]
      );

      // Act 3: 5 Scenarios + Scenario 2 Revision Triptych
      assert.equal(b.scenarios.length, 5, `${lang}.scenarios must have 5 items`);
      assert.deepEqual(
        Array.from(b.scenarios, (s) => s.id),
        ['full-paper', 'paper-revision', 'style-pack', 'pdf-to-md', 'bib-audit']
      );
      for (const sc of b.scenarios) {
        assert.ok(Array.isArray(sc.youProvide) && sc.youProvide.length > 0);
        assert.ok(Array.isArray(sc.teamDoes) && sc.teamDoes.length >= 3);
        assert.ok(Array.isArray(sc.youGet) && sc.youGet.length > 0);
        assert.ok(sc.launchPrompt.includes('accept-paper-swarm'));
        if (sc.id === 'paper-revision') {
          assert.ok(sc.revisionTriptych, `${lang} paper-revision must include revisionTriptych`);
          assert.equal(sc.revisionTriptych.sheets.length, 3);
          assert.deepEqual(
            Array.from(sc.revisionTriptych.sheets, (sh) => sh.kind),
            ['clean', 'marked', 'response']
          );
          for (const sh of sc.revisionTriptych.sheets) {
            assert.ok(sh.fileName.endsWith('.pdf'), `Expected PDF fileName, got "${sh.fileName}"`);
          }
        } else {
          assert.equal(
            sc.revisionTriptych,
            null,
            `${lang} scenario "${sc.id}" must have revisionTriptych === null`
          );
        }
      }

      // Act 4: 1 Coordinator + 4 Stages + 9 Groups (= 18 specialists) + 5 Emergencies
      assert.equal(b.team.stages.length, 4);
      assert.deepEqual(
        Array.from(b.team.stages, (st) => st.id),
        ['stage-1', 'stage-2', 'stage-3', 'stage-4']
      );
      assert.equal(b.team.groups.length, 9, `${lang}.team.groups must have 9 groups`);
      assert.deepEqual(
        Array.from(b.team.groups, (g) => g.id),
        ['group-1', 'group-2', 'group-3', 'group-4', 'group-5', 'group-6', 'group-7', 'group-8', 'group-9']
      );
      const totalSpecialists = Array.from(b.team.groups).reduce((sum, g) => sum + g.headcount, 0);
      assert.equal(
        totalSpecialists,
        18,
        `${lang}.team.groups headcount sum must equal 18 (18 specialists + 1 coordinator = 19), got ${totalSpecialists}`
      );
      assert.equal(b.team.emergencies.length, 5, `${lang}.team.emergencies must have 5 items`);
      assert.deepEqual(
        Array.from(b.team.emergencies, (e) => e.id),
        ['missing-cite', 'code-verify', 'page-overflow', 'reviewer-misread', 'author-call']
      );

      // Act 5: 4 Guarantees + 22 Open-Source Acknowledgements + 17 Geek Subcommands
      assert.equal(b.guarantees.length, 4);
      assert.deepEqual(
        Array.from(b.guarantees, (g) => g.id),
        ['readonly-lock', 'maker-checker-separation', 'measured-pdf-geometry', 'three-round-cap']
      );
      assert.deepEqual(
        Array.from(b.guarantees, (g) => g.bentoSpan),
        ['wide', 'narrow', 'narrow', 'wide']
      );
      assert.equal(b.acknowledgements.items.length, 22, `${lang}.acknowledgements.items must have 22 projects`);
      assert.equal(b.geekDrawer.subcommands.length, 17, `${lang}.geekDrawer.subcommands must have 17 CLI tools`);
      assert.deepEqual(
        Array.from(b.geekDrawer.subcommands, (c) => c.name),
        [...EXPECTED_GEEK_SUBCOMMANDS]
      );

      // Act 6 & Footer: 5 Hosts + 2 Shells + 6 Folder Rows + 6 Sibling Swarms
      assert.equal(b.quickstart.hosts.length, 5);
      assert.deepEqual(
        Array.from(b.quickstart.hosts, (h) => h.id),
        ['antigravity', 'claude-code', 'codex', 'gemini-cli', 'aps-swarm']
      );
      assert.deepEqual(
        Array.from(b.quickstart.manualShellCard.shells, (s) => s.id),
        ['powershell', 'bash']
      );
      assert.equal(b.quickstart.folderMap.items.length, 6);
      assert.equal(b.footer.siblingSwarms.length, 6);
    }
  });
});

/* ========================================================================== */
/* Gate V3: Main Reading Flow Anti-Jargon & Anti-AI-Slop Word-Boundary Scan   */
/* ========================================================================== */

describe('V3 · Main Reading Flow Plain-Language (Anti-Jargon & Anti-AI-Slop) Gate', () => {
  it('self-verifies word-boundary regexes catch real jargon while exempting --mode bib-audit', () => {
    assert.deepEqual(
      scanBannedTerms(
        'aps-swarm run --mode bib-audit --cwd my-paper --bib references.bib --tex main.tex',
        'cli-flag-exemption'
      ),
      [],
      'Real CLI flag "--mode bib-audit" must NEVER false-positive against "Mode B"'
    );
    assert.ok(scanBannedTerms('Run Mode B for revisions', 'probe').length > 0);
    assert.ok(scanBannedTerms('支持模式 A 到模式 E', 'probe').length > 0);
    assert.ok(scanBannedTerms('Wave 0-4 dual lock with TCB and consistency-lock.json', 'probe').length >= 3);
    assert.ok(scanBannedTerms('Let us delve into this rich tapestry', 'probe').length === 2);
  });

  it('asserts 0 hits of BANNED_MAIN_JARGON and BANNED_EN_AI_SLOP across zh & en main copy (excluding geekDrawer)', () => {
    const rawDataJs = readShowcaseFile('data/showcase-content.js');
    assert.equal(
      /BANNED_MAIN_JARGON|BANNED_EN_AI_SLOP/.test(rawDataJs),
      false,
      'BANNED_MAIN_JARGON list itself must never be embedded inside showcase-content.js'
    );

    const data = loadShowcaseDataFromCode(rawDataJs);
    const skipKeys = new Set(['geekDrawer']);
    const violations = [];

    for (const lang of ['zh', 'en']) {
      const leaves = collectStringLeaves(data[lang], `${lang}`, [], skipKeys);
      assert.ok(leaves.length > 100, `Expected rich localized string tree for ${lang}, found ${leaves.length}`);
      for (const leaf of leaves) {
        violations.push(...scanBannedTerms(leaf.value, leaf.path));
      }
    }

    const htmlVisibleMain = extractVisibleMainHtmlText(readShowcaseFile('index.html'));
    if (htmlVisibleMain.length > 0) {
      violations.push(...scanBannedTerms(htmlVisibleMain, 'showcase/index.html (outside #geek-drawer)'));
    }

    assert.deepEqual(
      violations,
      [],
      `Main reading flow hit banned engineering jargon or AI slop:\n  - ${violations.join('\n  - ')}`
    );
  });
});

/* ========================================================================== */
/* Gate V4: Zero Color Emoji & 30 Frozen Dual-Tone Optical SVG Icon Keys      */
/* ========================================================================== */

describe('V4 · Zero Native Color Emoji & 30 Frozen Optical SVG IconKey Gate', () => {
  it('asserts 0 color Emoji characters across all HTML, JS, and CSS showcase files', () => {
    const emojiRe = /\p{Emoji_Presentation}|\uFE0F/gu;
    const findings = [];

    for (const rel of REQUIRED_SHOWCASE_FILES) {
      const lines = readShowcaseFile(rel).split(/\r?\n/);
      for (let idx = 0; idx < lines.length; idx += 1) {
        const matches = lines[idx].match(emojiRe);
        if (matches) {
          findings.push(`showcase/${rel}:${idx + 1} contains forbidden color emoji: ${matches.join(' ')}`);
        }
      }
    }

    assert.deepEqual(
      findings,
      [],
      `Color Emoji detected (must use inline dual-tone optical SVG icons instead):\n  - ${findings.join('\n  - ')}`
    );
  });

  it('verifies all data icon fields belong to the 30 frozen IconKeys and 100% exist in app.js ICON_MAP', () => {
    const data = loadShowcaseDataFromCode(readShowcaseFile('data/showcase-content.js'));
    const allIconRefs = [
      ...collectIconFields(data.zh, 'zh'),
      ...collectIconFields(data.en, 'en')
    ];
    assert.ok(allIconRefs.length >= 40, 'Expected icon fields across hero, painPoints, scenarios, team, guarantees, folderMap');

    const invalidIcons = allIconRefs.filter((entry) => !FROZEN_ICON_KEY_SET.has(entry.icon));
    assert.deepEqual(
      invalidIcons,
      [],
      `Unknown IconKey(s) outside the 30 frozen IconKeys: ${JSON.stringify(invalidIcons)}`
    );

    const appJs = readShowcaseFile('scripts/app.js');
    assert.match(appJs, /\bICON_MAP\b/, 'showcase/scripts/app.js must define ICON_MAP');
    assert.match(appJs, /viewBox\s*=\s*["']0 0 24 24["']/, 'app.js SVG icons must use viewBox="0 0 24 24"');

    const missingInAppJs = [];
    for (const key of FROZEN_ICON_KEYS) {
      const keyPropRe = new RegExp(`(?:['"]${escapeRegExp(key)}['"]|\\b${escapeRegExp(key)}\\b)\\s*:`);
      if (!keyPropRe.test(appJs)) {
        missingInAppJs.push(key);
      }
    }
    assert.deepEqual(
      missingInAppJs,
      [],
      `showcase/scripts/app.js ICON_MAP is missing frozen IconKey implementations: ${missingInAppJs.join(', ')}`
    );
  });
});

/* ========================================================================== */
/* Gate V5: Cross-Module DOM ID, data-*, CSS Class, Token & Optical CSS Audit */
/* ========================================================================== */

describe('V5 · Cross-Module DOM ID, data-*, CSS Class, CSS Variable & Optical CSS Alignment Gate', () => {
  const REQUIRED_HTML_LANDMARK_IDS = [
    'aps-boot-state',
    'skip-link',
    'aps-svg-defs',
    'ios26-liquid-refract',
    'aurora-canvas',
    'lg-toast',
    'top-nav',
    'nav-brand-link',
    'nav-wayfinding',
    'btn-toggle-lang',
    'btn-toggle-theme',
    'btn-toggle-poster',
    'nav-github-link',
    'main-content',
    'hero',
    'pain-points',
    'scenarios',
    'team',
    'guarantees',
    'geek-drawer',
    'quickstart',
    'site-footer'
  ];

  const ALL_FROZEN_DOM_IDS = [
    ...REQUIRED_HTML_LANDMARK_IDS,
    'hero-cta-install',
    'hero-cta-scenarios',
    'hero-pipeline',
    'pain-filter-bar',
    'pain-grid',
    'scenario-tablist',
    'scenario-panel',
    'scenario-prompt-code',
    'btn-copy-scenario-prompt',
    'revision-pdf-triptych',
    'team-coordinator',
    'team-stages-grid',
    'team-emergencies',
    'guarantees-grid',
    'ack-ribbon',
    'host-tablist',
    'host-detail-card',
    'host-install-code',
    'btn-copy-host-cmd',
    'auto-install-pod',
    'auto-install-code',
    'btn-copy-auto-install',
    'shell-tablist',
    'manual-shell-code',
    'btn-copy-manual-shell',
    'folder-map'
  ];

  const REQUIRED_TOKENS = [
    '--canvas-base',
    '--canvas-elevated',
    '--canvas-gradient',
    '--orb-1-color',
    '--orb-2-color',
    '--orb-3-color',
    '--orb-4-color',
    '--orb-1-opacity',
    '--orb-2-opacity',
    '--orb-3-opacity',
    '--orb-4-opacity',
    '--lg-shell-bg',
    '--lg-shell-bg-hover',
    '--lg-track-bg',
    '--lg-thumb-bg',
    '--lg-liner-bg',
    '--lg-code-bg',
    '--lg-fresnel-shadow',
    '--lg-fresnel-shadow-sm',
    '--lg-border-gradient',
    '--lg-glint-color',
    '--text-primary',
    '--text-secondary',
    '--text-muted',
    '--on-primary',
    '--accent-primary',
    '--accent-primary-hover',
    '--accent-visited',
    '--focus-ring',
    '--focus-halo',
    '--status-pain-bg',
    '--status-pain-fg',
    '--status-pain-border',
    '--status-solve-bg',
    '--status-solve-fg',
    '--status-solve-border',
    '--status-warn-bg',
    '--status-warn-fg',
    '--status-warn-border',
    '--pdf-sheet',
    '--pdf-ink',
    '--pdf-ink-muted',
    '--pdf-mark-blue',
    '--pdf-mark-blue-bg',
    '--pdf-mark-orange',
    '--pdf-mark-orange-text',
    '--pdf-mark-orange-bg',
    '--pdf-xref-bg',
    '--pdf-xref-fg',
    '--pdf-xref-border',
    '--font-sans',
    '--font-mono',
    '--font-academic-serif',
    '--text-display',
    '--text-h2',
    '--text-h3',
    '--text-lead',
    '--text-body',
    '--text-label',
    '--text-code',
    '--text-caption',
    '--radius-pod',
    '--radius-pod-mobile',
    '--radius-card',
    '--radius-liner',
    '--radius-badge',
    '--radius-pill',
    '--space-2xs',
    '--space-xs',
    '--space-sm',
    '--space-md',
    '--space-lg',
    '--space-xl',
    '--space-2xl',
    '--space-3xl',
    '--container-max',
    '--nav-max',
    '--section-gap',
    '--bento-gap',
    '--ease-jelly-spring',
    '--ease-jelly-settle',
    '--dur-press',
    '--dur-short',
    '--dur-spring',
    '--dur-tilt-reset'
  ];

  const REQUIRED_CSS_CLASSES = [
    'lg-skip-link',
    'lg-aurora-canvas',
    'lg-aurora-orb',
    'lg-surface',
    'lg-refract',
    'lg-fresnel-rim',
    'lg-pod',
    'lg-card',
    'lg-reading-liner',
    'lg-code-well',
    'lg-pill-nav',
    'lg-brand-link',
    'lg-segmented',
    'lg-segmented-thumb',
    'lg-segmented-btn',
    'lg-btn-primary',
    'lg-btn-secondary',
    'lg-pill-toggle',
    'lg-icon',
    'lg-badge-pain',
    'lg-badge-solve',
    'lg-pdf-triptych',
    'lg-pdf-sheet',
    'pdf-mark-blue',
    'pdf-mark-orange',
    'pdf-xref-badge',
    'lg-geek-drawer',
    'lg-toast',
    'lg-container',
    'lg-act',
    'lg-hero-grid',
    'lg-hero-pipeline',
    'lg-pain-grid',
    'lg-scenario-pod',
    'lg-coordinator-pod',
    'lg-team-stages',
    'lg-team-card',
    'lg-emergencies-grid',
    'lg-guarantees-bento',
    'lg-ack-ribbon',
    'lg-host-card',
    'lg-prompt-pod',
    'lg-folder-map',
    'lg-footer',
    'lg-sibling-grid'
  ];

  it('verifies all frozen DOM container IDs and root/interactive data-* attributes align across HTML & JS', () => {
    const html = readShowcaseFile('index.html');
    const appJs = readShowcaseFile('scripts/app.js');
    const physicsJs = readShowcaseFile('scripts/liquid-physics.js');
    const combinedMarkupAndApp = `${html}\n${appJs}`;

    const missingHtmlLandmarks = REQUIRED_HTML_LANDMARK_IDS.filter(
      (id) => !new RegExp(`\\bid\\s*=\\s*["']${escapeRegExp(id)}["']`).test(html)
    );
    assert.deepEqual(
      missingHtmlLandmarks,
      [],
      `showcase/index.html is missing required static landmark IDs: ${missingHtmlLandmarks.join(', ')}`
    );

    const missingAnyIds = ALL_FROZEN_DOM_IDS.filter((id) => !combinedMarkupAndApp.includes(id));
    assert.deepEqual(
      missingAnyIds,
      [],
      `Frozen contract DOM IDs missing across index.html + app.js: ${missingAnyIds.join(', ')}`
    );

    // Root state attributes & cross-module data-* hooks
    for (const attr of ['data-theme', 'data-lang', 'data-refract', 'data-poster-mode']) {
      assert.ok(html.includes(attr), `index.html must initialize root attribute "${attr}"`);
    }
    assert.ok(physicsJs.includes('data-refract'), 'liquid-physics.js must manage html[data-refract]');
    assert.ok(physicsJs.includes('data-liquid-card'), 'liquid-physics.js must bind [data-liquid-card]');
    assert.ok(physicsJs.includes('APSLiquidPhysics'), 'liquid-physics.js must expose window.APSLiquidPhysics');
    for (const fn of ['init', 'syncSegmented', 'syncAllSegmented']) {
      assert.ok(physicsJs.includes(fn), `liquid-physics.js APSLiquidPhysics must implement ${fn}()`);
    }
    assert.equal(
      /\bscrollIntoView\s*\(/.test(stripJsCommentsAndStrings(physicsJs)),
      false,
      'liquid-physics.js must use segmentedEl.scrollTo() rather than scrollIntoView() to prevent vertical page jumps'
    );

    assert.ok(appJs.includes('APSShowcaseApp'), 'app.js must expose window.APSShowcaseApp');
    for (const fn of ['getState', 'setState', 'copyText']) {
      assert.ok(appJs.includes(fn), `app.js APSShowcaseApp must implement ${fn}()`);
    }
  });

  it('audits CSS brace balance, design tokens, undefined var(--*) references, and canonical classes', () => {
    const cssFiles = ['styles/tokens.css', 'styles/liquid-glass.css', 'styles/layout.css'];
    const strippedCssMap = new Map();

    for (const rel of cssFiles) {
      const raw = readShowcaseFile(rel);
      const clean = stripCssComments(raw);
      strippedCssMap.set(rel, clean);

      assert.equal(/@import\b/i.test(clean), false, `Forbidden @import in showcase/${rel}`);

      // Check balanced braces (ignoring strings)
      const noStrings = clean.replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g, '""');
      let depth = 0;
      for (const ch of noStrings) {
        if (ch === '{') depth += 1;
        else if (ch === '}') depth -= 1;
        assert.ok(depth >= 0, `Unmatched closing brace "}" in showcase/${rel}`);
      }
      assert.equal(depth, 0, `Unclosed brace "{" (net depth=${depth}) in showcase/${rel}`);
    }

    const tokensCss = strippedCssMap.get('styles/tokens.css');
    const combinedCss = [...strippedCssMap.values()].join('\n');

    const missingTokens = REQUIRED_TOKENS.filter(
      (token) => !new RegExp(`${escapeRegExp(token)}\\s*:`).test(tokensCss)
    );
    assert.deepEqual(
      missingTokens,
      [],
      `showcase/styles/tokens.css is missing required design tokens: ${missingTokens.join(', ')}`
    );

    // Collect all defined CSS custom properties + runtime JS physics custom properties
    const definedVars = new Set([
      '--glint-x',
      '--glint-y',
      '--glint-opacity',
      '--tilt-x',
      '--tilt-y',
      '--thumb-x',
      '--thumb-w',
      '--thumb-prev-x',
      '--thumb-mid-x',
      '--thumb-sx',
      '--thumb-sy'
    ]);
    const defRe = /(--[a-zA-Z0-9_-]+)\s*:/g;
    let dm;
    while ((dm = defRe.exec(combinedCss)) !== null) {
      definedVars.add(dm[1]);
    }

    const undefinedVarRefs = [];
    const useRe = /var\(\s*(--[a-zA-Z0-9_-]+)\s*(,)?/g;
    let um;
    while ((um = useRe.exec(combinedCss)) !== null) {
      const varName = um[1];
      const hasFallback = um[2] === ',';
      if (!hasFallback && !definedVars.has(varName)) {
        undefinedVarRefs.push(varName);
      }
    }
    assert.deepEqual(
      [...new Set(undefinedVarRefs)],
      [],
      `CSS references undefined custom properties without fallback: ${[...new Set(undefinedVarRefs)].join(', ')}`
    );

    // Canonical CSS classes defined in styles & referenced in HTML/JS
    const missingCssClasses = REQUIRED_CSS_CLASSES.filter(
      (cls) => !new RegExp(`\\.${escapeRegExp(cls)}(?![a-zA-Z0-9_-])`).test(combinedCss)
    );
    assert.deepEqual(
      missingCssClasses,
      [],
      `Stylesheets are missing frozen CSS classes: ${missingCssClasses.join(', ')}`
    );

    const htmlAndJs = [
      readShowcaseFile('index.html'),
      readShowcaseFile('scripts/app.js'),
      readShowcaseFile('scripts/liquid-physics.js')
    ].join('\n');
    const unusedCoreClasses = REQUIRED_CSS_CLASSES.filter((cls) => !htmlAndJs.includes(cls));
    assert.deepEqual(
      unusedCoreClasses,
      [],
      `Frozen CSS classes defined in CSS but never mounted in index.html / scripts/*.js: ${unusedCoreClasses.join(', ')}`
    );
  });

  it('enforces iOS 26 Liquid Glass optical primitives, responsive guards, and zero neon text-shadow', () => {
    const combinedCss = [
      stripCssComments(readShowcaseFile('styles/tokens.css')),
      stripCssComments(readShowcaseFile('styles/liquid-glass.css')),
      stripCssComments(readShowcaseFile('styles/layout.css'))
    ].join('\n');

    assert.match(combinedCss, /data-theme\s*=\s*["']dark["']/, 'Missing html[data-theme="dark"] rules');
    assert.match(combinedCss, /data-theme\s*=\s*["']light["']/, 'Missing html[data-theme="light"] rules');
    assert.match(combinedCss, /#ios26-liquid-refract\b/, 'Missing url(#ios26-liquid-refract) backdrop refraction rule');
    assert.match(combinedCss, /-webkit-backdrop-filter\s*:/, 'Missing -webkit-backdrop-filter Safari fallback');
    assert.match(combinedCss, /mask-composite\s*:\s*exclude/, 'Missing mask-composite: exclude Fresnel diagonal rim');
    assert.match(
      combinedCss,
      /cubic-bezier\(\s*0\.22\s*,\s*1\.38\s*,\s*0\.32\s*,\s*1\s*\)/,
      'Missing canonical jelly spring curve cubic-bezier(0.22, 1.38, 0.32, 1)'
    );
    assert.match(combinedCss, /#0000ff\b/i, 'Missing exact #0000FF academic revision blue token/rule');
    assert.match(combinedCss, /#e66100\b/i, 'Missing exact #E66100 Okabe-Ito author-pending orange token/rule');
    assert.match(combinedCss, /data-poster-mode\s*=\s*["']true["']/, 'Missing body[data-poster-mode="true"] layout rules');
    assert.match(combinedCss, /prefers-reduced-motion\s*:\s*reduce/, 'Missing @media (prefers-reduced-motion: reduce)');
    assert.match(combinedCss, /overflow-x\s*:\s*clip/, 'Missing overflow-x: clip zero-horizontal-overflow guard');
    assert.match(
      combinedCss,
      /\.lg-segmented-btn[\s\S]*?flex-shrink\s*:\s*0/,
      'Regression guard (TC-031): .lg-segmented-btn must enforce flex-shrink: 0 so 375px segmented tabs never overlap'
    );
    assert.match(combinedCss, /@media[^{]*(?:max-width|min-width)/i, 'Missing responsive @media viewport breakpoints');

    const textShadowRe = /\btext-shadow\s*:\s*([^;!}]+)/gi;
    let tsm;
    while ((tsm = textShadowRe.exec(combinedCss)) !== null) {
      const val = tsm[1].trim().toLowerCase();
      assert.ok(
        ['none', 'inherit', 'initial', 'unset'].includes(val),
        `Anti-slop gate: neon/decorative text-shadow "${tsm[0]}" is strictly banned by DESIGN.md`
      );
    }
  });
});

/* ========================================================================== */
/* Gate V6: Auto-Install Prompt Fidelity, GitHub URLs & Zero Social Clutter   */
/* ========================================================================== */

describe('V6 · Auto-Install Prompt Fidelity, Real GitHub URLs & Zero Personal Social Clutter', () => {
  it('verifies zh and en auto-install prompts preserve exact executable GitHub & INSTALL.md commands', () => {
    const data = loadShowcaseDataFromCode(readShowcaseFile('data/showcase-content.js'));
    const requiredPromptFragments = [
      '~/.accept-paper-swarm/repo',
      '$HOME\\.accept-paper-swarm\\repo',
      'https://github.com/cxbrucewayen/antigravity-accept-paper-swarm.git',
      'INSTALL.md',
      'https://raw.githubusercontent.com/cxbrucewayen/antigravity-accept-paper-swarm/main/INSTALL.md',
      'node scripts/install.mjs --force-reinstall',
      'git fetch origin main --depth 1',
      'git clone --depth 1 --branch main'
    ];

    for (const lang of ['zh', 'en']) {
      const promptText = data[lang].quickstart.autoPromptCard.promptText;
      for (const frag of requiredPromptFragments) {
        assert.ok(
          promptText.includes(frag),
          `${lang}.quickstart.autoPromptCard.promptText is missing required executable fragment: "${frag}"`
        );
      }

      const codexHost = data[lang].quickstart.hosts.find((h) => h.id === 'codex');
      assert.ok(
        codexHost && codexHost.launchExample.includes('$accept-paper-swarm'),
        `${lang} codex host launchExample must include "$accept-paper-swarm"`
      );

      const psShell = data[lang].quickstart.manualShellCard.shells.find((s) => s.id === 'powershell');
      const bashShell = data[lang].quickstart.manualShellCard.shells.find((s) => s.id === 'bash');
      assert.ok(psShell && psShell.code.includes('install.ps1'), `${lang} PowerShell snippet must invoke install.ps1`);
      assert.ok(bashShell && bashShell.code.includes('install.sh'), `${lang} Bash snippet must invoke install.sh`);

      // Verify all 22 acknowledgement URLs & 6 sibling swarm URLs
      for (const ack of data[lang].acknowledgements.items) {
        assert.match(
          ack.url,
          /^https:\/\/github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+/,
          `Invalid GitHub URL in ${lang}.acknowledgements: "${ack.url}"`
        );
      }
      assert.deepEqual(
        Array.from(data[lang].footer.siblingSwarms, (s) => s.url).sort(),
        [...EXPECTED_SIBLING_URLS].sort(),
        `${lang}.footer.siblingSwarms URLs must match the 6 official sibling swarm repositories`
      );
    }
  });

  it('asserts zero personal social media, tip-jar, or solicitation links across all showcase files', () => {
    const bannedSocialPatterns = [
      { label: 'xiaohongshu', re: /\bxiaohongshu(?:\.com)?\b|xhslink\.com|小红书/i },
      { label: 'bilibili', re: /\bbilibili(?:\.com)?\b|b23\.tv|B站/i },
      { label: 'weibo', re: /\bweibo(?:\.com)?\b/i },
      { label: 'zhihu', re: /\bzhihu(?:\.com)?\b|知乎/i },
      { label: 'twitter/x', re: /\btwitter\.com\b|https?:\/\/(?:www\.)?x\.com\b/i },
      { label: 'mailto', re: /\bmailto:/i },
      { label: 'wechat-personal', re: /微信号|公众号|加微信|扫码加群/ },
      { label: 'tip-jar', re: /打赏|赞赏|\b(?:patreon|ko-fi|buymeacoffee)\.com\b/i }
    ];

    const hits = [];
    for (const rel of REQUIRED_SHOWCASE_FILES) {
      const text = readShowcaseFile(rel);
      for (const item of bannedSocialPatterns) {
        const m = item.re.exec(text);
        if (m) {
          hits.push(`showcase/${rel} matched forbidden personal social/solicitation pattern [${item.label}]: "${m[0]}"`);
        }
      }
    }
    assert.deepEqual(
      hits,
      [],
      `Pure open-source footer rule violated:\n  - ${hits.join('\n  - ')}`
    );
  });
});

/* ========================================================================== */
/* Gate V7: Portable Single-File HTML Build, VM Compilation & $ Integrity     */
/* ========================================================================== */

describe('V7 · Portable Single-File HTML Bundle Build, VM Compilation & Dollar-Macro Integrity', () => {
  it('builds dist/accept-paper-swarm-showcase.html cleanly, compiles all inline scripts, and preserves $HOME & $accept-paper-swarm', () => {
    const buildResult = buildPortableShowcase({ quiet: true });
    assert.equal(path.resolve(buildResult.outputPath), path.resolve(PORTABLE_BUNDLE_PATH));
    assert.ok(fs.existsSync(PORTABLE_BUNDLE_PATH), 'Portable HTML bundle was not written to dist/');
    assert.ok(
      buildResult.byteSize > 35 * 1024,
      `Expected portable HTML bundle size > 35 KB, got ${buildResult.byteSize} bytes`
    );

    const bundledHtml = fs.readFileSync(PORTABLE_BUNDLE_PATH, 'utf8');

    // Zero residual external/relative stylesheet links or <script src>
    const linkTags = bundledHtml.match(/<link\b[^>]*>/gi) || [];
    for (const tag of linkTags) {
      assert.equal(
        /\srel\s*=\s*["'][^"']*\bstylesheet\b[^"']*["']/i.test(tag),
        false,
        `Bundled HTML still contains residual stylesheet <link>: ${tag}`
      );
    }
    assert.equal(
      /<script\b[^>]*\ssrc\s*=/i.test(bundledHtml),
      false,
      'Bundled HTML still contains residual <script src="...">'
    );

    // Inline SVG lens filter & default-closed geek drawer preserved
    assert.match(bundledHtml, /id\s*=\s*["']ios26-liquid-refract["']/);
    const bundledDrawer = /<details\b[^>]*\bid\s*=\s*["']geek-drawer["'][^>]*>/i.exec(bundledHtml);
    assert.ok(bundledDrawer, 'Bundled HTML must preserve <details id="geek-drawer">');
    assert.equal(/\bopen(?:\s|=|>|\/)/i.test(bundledDrawer[0]), false);

    // Every inline <script> compiles cleanly in node:vm, and bundled data equals modular data
    const scriptBlockRe = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
    const inlineScripts = [];
    let m;
    while ((m = scriptBlockRe.exec(bundledHtml)) !== null) {
      const attrs = m[1];
      const code = m[2];
      assert.doesNotThrow(
        () => new vm.Script(code, { filename: `dist/accept-paper-swarm-showcase.html#${inlineScripts.length}` }),
        `VM syntax error in bundled inline script #${inlineScripts.length}`
      );
      inlineScripts.push({ attrs, code });
    }
    assert.equal(
      inlineScripts.length,
      4,
      `Expected exactly 4 inline <script> blocks (#aps-boot-state + 3 bundled modules), found ${inlineScripts.length}`
    );

    const bundledDataScript = inlineScripts.find((s) =>
      s.attrs.includes('data-bundled-src="./data/showcase-content.js"')
    );
    assert.ok(bundledDataScript, 'Missing inlined ./data/showcase-content.js block in portable HTML');

    // Regression guard (TC-022): #aps-boot-state in portable bundle rejects non-boolean posterMode strings ("yes")
    const bundledBootScript = inlineScripts.find((s) => s.attrs.includes('id="aps-boot-state"'));
    assert.ok(bundledBootScript, 'Missing inlined #aps-boot-state script in portable HTML');
    const bootSandbox = {
      localStorage: {
        getItem: () =>
          '{"lang":"fr","theme":"neon","posterMode":"yes","painFilter":"all","activeScenario":"mode-z","activeTeamGroup":"group-99","activeHost":"cursor","activeShell":"zsh"}'
      },
      document: {
        documentElement: { setAttribute() {} }
      }
    };
    bootSandbox.window = bootSandbox;
    vm.runInNewContext(bundledBootScript.code, bootSandbox, { filename: 'aps-boot-state-tc022' });
    assert.equal(
      bootSandbox.__APS_BOOT_STATE__.posterMode,
      false,
      'Regression guard (TC-022): #aps-boot-state must sanitize non-boolean posterMode ("yes") back to false'
    );

    const bundledData = loadShowcaseDataFromCode(
      bundledDataScript.code,
      'dist/accept-paper-swarm-showcase.html (showcase-content.js)'
    );
    const modularData = loadShowcaseDataFromCode(readShowcaseFile('data/showcase-content.js'));
    assertDeepFrozen(bundledData);
    assert.deepEqual(
      JSON.parse(JSON.stringify(bundledData)),
      JSON.parse(JSON.stringify(modularData)),
      'Bundled window.APS_SHOWCASE_DATA must be 100% identical to modular showcase-content.js'
    );

    // Dollar-macro corruption checks (both raw JS source in HTML and evaluated VM runtime strings)
    assert.ok(
      bundledHtml.includes('$HOME\\\\.accept-paper-swarm\\\\repo') ||
        bundledHtml.includes('$HOME\\.accept-paper-swarm\\repo'),
      'Bundled HTML lost "$HOME\\.accept-paper-swarm\\repo" in raw source (RegExp $-macro corruption!)'
    );
    assert.ok(
      bundledData.zh.quickstart.autoPromptCard.promptText.includes('$HOME\\.accept-paper-swarm\\repo') &&
        bundledData.en.quickstart.autoPromptCard.promptText.includes('$HOME\\.accept-paper-swarm\\repo'),
      'Bundled VM data lost "$HOME\\.accept-paper-swarm\\repo" in autoPromptCard.promptText'
    );
    assert.ok(
      bundledHtml.includes('$accept-paper-swarm') &&
        bundledData.zh.quickstart.hosts.some((h) => h.launchExample.includes('$accept-paper-swarm')),
      'Bundled HTML / VM data lost "$accept-paper-swarm" (RegExp $-macro corruption!)'
    );
  });
});

/* ========================================================================== */
/* Gate V8: Existing Repository Zero-Pollution & npm run validate Regression  */
/* ========================================================================== */

describe('V8 · Existing Repository Zero-Pollution & Plugin Validation Regression Gate', () => {
  it('asserts 0 git modifications across all protected existing repository directories and files', () => {
    const protectedPaths = [
      'plugin',
      'scripts',
      'tests',
      'hosts',
      'orchestrator',
      'examples',
      'README.md',
      'ARCHITECTURE.md',
      'package.json',
      'install.ps1',
      'install.sh',
      'uninstall.ps1',
      'uninstall.sh'
    ];
    const porcelain = execFileSync(
      'git',
      ['status', '--porcelain', '--', ...protectedPaths],
      { cwd: REPO_ROOT, encoding: 'utf8' }
    ).trim();

    assert.equal(
      porcelain,
      '',
      `Protected repository files were modified (zero-pollution boundary violated):\n${porcelain}`
    );
  });

  it('passes existing repository npm run validate 100%', () => {
    const output = execSync('npm run validate', {
      cwd: REPO_ROOT,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe']
    });
    assert.match(
      output,
      /Validation PASSED/i,
      `Expected "npm run validate" to report Validation PASSED, got:\n${output}`
    );
  });
});
