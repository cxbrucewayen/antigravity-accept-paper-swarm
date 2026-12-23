#!/usr/bin/env node
/**
 * Accept Paper Swarm Showcase — Zero-Dependency Single-File Portable HTML Bundler
 *
 * Bundles `showcase/index.html` together with its local CSS (`./styles/*.css`),
 * bilingual data SSOT (`./data/showcase-content.js`), and interactive scripts
 * (`./scripts/*.js`) into `dist/accept-paper-swarm-showcase.html`.
 *
 * Security & Integrity Invariants (showcase-ui-arch.md §2.3 & §6.1):
 * 1. Functional `.replace(regex, () => inlined)` ONLY — prevents `$HOME`,
 *    `$accept-paper-swarm`, `$&`, `$'` from triggering RegExp replacement macros.
 * 2. Closing-tag escaping — escapes `</style` in CSS to `<\/style` and `</script`
 *    in JS to `<\/script`; strips `defer` and `src` on bundled `<script>` tags
 *    while preserving synchronous execution order before `</body>`.
 * 3. Path containment — resolves asset paths strictly inside `showcase/` and
 *    blocks `..` traversal or external network URLs.
 * 4. Post-bundle verification — asserts zero residual `<link rel="stylesheet">`
 *    or `<script src="...">` tags, compiles every inline `<script>` via
 *    `new vm.Script()`, and verifies `$HOME` & `$accept-paper-swarm` survive intact.
 */

import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const EXPECTED_CSS_ORDER = Object.freeze([
  './styles/tokens.css',
  './styles/liquid-glass.css',
  './styles/layout.css'
]);

export const EXPECTED_JS_ORDER = Object.freeze([
  './data/showcase-content.js',
  './scripts/liquid-physics.js',
  './scripts/app.js'
]);

function stripBom(text) {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

function escapeHtmlAttr(value) {
  return String(value)
    .replace(/&/g, () => '&amp;')
    .replace(/"/g, () => '&quot;')
    .replace(/</g, () => '&lt;')
    .replace(/>/g, () => '&gt;');
}

function extractAttr(attrString, attrName) {
  const re = new RegExp(`(?:^|\\s)${attrName}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'=<>` + '`' + `]+))`, 'i');
  const match = re.exec(attrString);
  if (!match) return null;
  return match[1] ?? match[2] ?? match[3] ?? null;
}

function isStylesheetLinkTag(linkTag) {
  const relValue = extractAttr(linkTag, 'rel');
  if (!relValue) return false;
  const tokens = relValue.trim().toLowerCase().split(/\s+/);
  return tokens.includes('stylesheet');
}

function normalizeRelativeRef(rawRef) {
  const trimmed = String(rawRef || '').trim();
  if (!trimmed) {
    throw new Error('Encountered empty asset reference in showcase/index.html.');
  }
  if (/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(trimmed)) {
    throw new Error(`External or scheme-qualified URL is forbidden in portable bundle: "${trimmed}"`);
  }
  const cleanPath = trimmed.split(/[?#]/)[0].replace(/\\/g, '/');
  return cleanPath.startsWith('./') ? cleanPath : `./${cleanPath.replace(/^\/+/, '')}`;
}

/**
 * Resolves `rawRef` against `showcaseDir` and enforces strict directory containment.
 */
export function resolveContainedAsset(showcaseDir, rawRef) {
  const normalizedRef = normalizeRelativeRef(rawRef);
  if (path.isAbsolute(rawRef)) {
    throw new Error(`Absolute asset path is forbidden: "${rawRef}"`);
  }
  const resolvedBase = path.resolve(showcaseDir);
  const resolvedTarget = path.resolve(resolvedBase, normalizedRef);
  const rel = path.relative(resolvedBase, resolvedTarget);

  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) {
    throw new Error(`Path traversal blocked for asset reference "${rawRef}" (resolved outside showcase/).`);
  }
  if (!fs.existsSync(resolvedTarget)) {
    throw new Error(`Referenced showcase asset does not exist: "${normalizedRef}" (${resolvedTarget})`);
  }
  const stat = fs.statSync(resolvedTarget);
  if (!stat.isFile() || stat.size === 0) {
    throw new Error(`Referenced showcase asset is empty or not a regular file: "${normalizedRef}"`);
  }
  return { normalizedRef, resolvedTarget };
}

/**
 * Escapes `</style` sequences case-insensitively using functional replacement.
 */
export function escapeInlineCss(cssContent) {
  return stripBom(cssContent).replace(/<\/style/gi, (match) => `<\\/${match.slice(2)}`);
}

/**
 * Escapes `</script` sequences case-insensitively using functional replacement.
 */
export function escapeInlineJs(jsContent) {
  return stripBom(jsContent).replace(/<\/script/gi, (match) => `<\\/${match.slice(2)}`);
}

function verifyBundledOutput(bundledHtml, sourceDataJs, outputPath) {
  // 1. Zero residual external/relative stylesheet links
  const linkTags = bundledHtml.match(/<link\b[^>]*>/gi) || [];
  for (const tag of linkTags) {
    if (isStylesheetLinkTag(tag)) {
      throw new Error(`Post-bundle check failed: residual stylesheet <link> found in ${outputPath}: ${tag}`);
    }
  }

  // 2. Zero residual external/relative <script src="..."> tags & compile every inline <script>
  const scriptBlockRe = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  let match;
  let inlineScriptCount = 0;
  while ((match = scriptBlockRe.exec(bundledHtml)) !== null) {
    const attrs = match[1] || '';
    const code = match[2] || '';
    const srcAttr = extractAttr(attrs, 'src');
    if (srcAttr !== null) {
      throw new Error(`Post-bundle check failed: residual <script src="${srcAttr}"> found in ${outputPath}`);
    }
    const idAttr = extractAttr(attrs, 'id');
    const bundledSrc = extractAttr(attrs, 'data-bundled-src');
    const label = bundledSrc || (idAttr ? `#${idAttr}` : `inline-script-${inlineScriptCount + 1}`);
    try {
      new vm.Script(code, { filename: `accept-paper-swarm-showcase.html (${label})` });
    } catch (err) {
      throw new Error(`Post-bundle VM syntax compilation failed in ${label}: ${err.message}`);
    }
    inlineScriptCount += 1;
  }

  if (inlineScriptCount < EXPECTED_JS_ORDER.length + 1) {
    throw new Error(
      `Post-bundle check failed: expected at least ${EXPECTED_JS_ORDER.length + 1} inline <script> blocks (#aps-boot-state + 3 modules), found ${inlineScriptCount}.`
    );
  }

  // 3. Dollar-sign literal integrity check ($HOME and $accept-paper-swarm must never be macro-corrupted)
  for (const literalToken of [
    '$HOME\\\\.accept-paper-swarm\\\\repo',
    '$HOME\\.accept-paper-swarm\\repo',
    '$HOME',
    '$accept-paper-swarm'
  ]) {
    if (sourceDataJs.includes(literalToken) && !bundledHtml.includes(literalToken)) {
      throw new Error(
        `Post-bundle dollar-macro corruption detected: token "${literalToken}" existed in showcase-content.js but was lost in bundled HTML!`
      );
    }
  }
}

/**
 * Bundles `showcase/index.html` into `dist/accept-paper-swarm-showcase.html`.
 *
 * @param {object} [options]
 * @param {string} [options.showcaseDir]
 * @param {string} [options.outputPath]
 * @param {boolean} [options.quiet]
 */
export function buildPortableShowcase(options = {}) {
  const showcaseDir = path.resolve(options.showcaseDir || __dirname);
  const repoRoot = path.resolve(showcaseDir, '..');
  const indexPath = path.join(showcaseDir, 'index.html');
  const outputPath = path.resolve(
    options.outputPath || path.join(repoRoot, 'dist', 'accept-paper-swarm-showcase.html')
  );

  if (!fs.existsSync(indexPath)) {
    throw new Error(`Missing entry HTML file: ${indexPath}`);
  }

  const rawHtml = stripBom(fs.readFileSync(indexPath, 'utf8'));
  const inlinedCssRefs = [];
  const inlinedJsRefs = [];
  let sourceDataJs = '';

  // Step 1: Inline all <link rel="stylesheet" href="./styles/*.css"> using functional replace ONLY
  let bundledHtml = rawHtml.replace(/<link\b[^>]*>/gi, (fullTag) => {
    if (!isStylesheetLinkTag(fullTag)) {
      return fullTag;
    }
    const rawHref = extractAttr(fullTag, 'href');
    if (!rawHref) {
      throw new Error(`Stylesheet <link> tag is missing href attribute: ${fullTag}`);
    }
    const { normalizedRef, resolvedTarget } = resolveContainedAsset(showcaseDir, rawHref);
    const cssText = fs.readFileSync(resolvedTarget, 'utf8');
    if (/@import\b/i.test(cssText)) {
      throw new Error(`CSS @import is forbidden in offline showcase stylesheet "${normalizedRef}".`);
    }
    const safeCss = escapeInlineCss(cssText);
    inlinedCssRefs.push(normalizedRef);
    return `<style data-bundled-href="${escapeHtmlAttr(normalizedRef)}">\n${safeCss}\n</style>`;
  });

  // Step 2: Inline all <script ... src="./...">...</script> using functional replace ONLY
  bundledHtml = bundledHtml.replace(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi, (fullTag, attrs, body) => {
    const rawSrc = extractAttr(attrs, 'src');
    if (rawSrc === null) {
      return fullTag;
    }
    if (String(body || '').trim().length > 0) {
      throw new Error(`<script src="${rawSrc}"> must not also contain inline script content.`);
    }
    if (/\btype\s*=\s*["']module["']/i.test(attrs)) {
      throw new Error(`ES module <script type="module" src="${rawSrc}"> is forbidden by file:// dual-protocol contract.`);
    }
    const { normalizedRef, resolvedTarget } = resolveContainedAsset(showcaseDir, rawSrc);
    const jsText = fs.readFileSync(resolvedTarget, 'utf8');
    if (normalizedRef === './data/showcase-content.js') {
      sourceDataJs = jsText;
    }
    // Pre-compile individual JS module in classic script mode to catch top-level import/export early
    try {
      new vm.Script(stripBom(jsText), { filename: normalizedRef });
    } catch (err) {
      throw new Error(`Classic script syntax error in "${normalizedRef}": ${err.message}`);
    }
    const safeJs = escapeInlineJs(jsText);
    inlinedJsRefs.push(normalizedRef);
    return `<script data-bundled-src="${escapeHtmlAttr(normalizedRef)}">\n${safeJs}\n</script>`;
  });

  // Step 3: Validate exact deterministic CSS & JS bundling order
  if (
    inlinedCssRefs.length !== EXPECTED_CSS_ORDER.length ||
    !EXPECTED_CSS_ORDER.every((ref, idx) => inlinedCssRefs[idx] === ref)
  ) {
    throw new Error(
      `Stylesheet load order mismatch. Expected ${JSON.stringify(EXPECTED_CSS_ORDER)}, got ${JSON.stringify(inlinedCssRefs)}.`
    );
  }

  if (
    inlinedJsRefs.length !== EXPECTED_JS_ORDER.length ||
    !EXPECTED_JS_ORDER.every((ref, idx) => inlinedJsRefs[idx] === ref)
  ) {
    throw new Error(
      `Script load order mismatch. Expected ${JSON.stringify(EXPECTED_JS_ORDER)}, got ${JSON.stringify(inlinedJsRefs)}.`
    );
  }

  // Step 4: Verify output HTML integrity & VM script compilation before writing to disk
  verifyBundledOutput(bundledHtml, sourceDataJs, outputPath);

  // Step 5: Ensure dist/ directory exists without touching sibling subdirectories (claude-code, codex, gemini-cli)
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, bundledHtml, 'utf8');

  const byteSize = Buffer.byteLength(bundledHtml, 'utf8');
  const result = {
    outputPath,
    byteSize,
    inlinedCssRefs,
    inlinedJsRefs
  };

  if (!options.quiet) {
    const kb = (byteSize / 1024).toFixed(1);
    console.log(
      `[build-portable] Built ${path.relative(repoRoot, outputPath)} (${byteSize} bytes / ${kb} KB | CSS: ${inlinedCssRefs.length}, JS: ${inlinedJsRefs.length})`
    );
  }

  return result;
}

const isCliEntry =
  Boolean(process.argv[1]) && path.resolve(process.argv[1]) === path.resolve(__filename);

if (isCliEntry) {
  try {
    buildPortableShowcase();
  } catch (err) {
    console.error(`[build-portable] FAILED: ${err.message}`);
    process.exit(1);
  }
}
