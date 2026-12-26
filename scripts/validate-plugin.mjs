#!/usr/bin/env node
/**
 * Antigravity Swarm Plugin Spec, Coexistence, 19-Skill Completeness & Hook Architecture Validator (v1.7.0).
 * Verifies official Antigravity 2.0 plugin constraints + multi-swarm coexistence +
 * accept-paper-swarm 1+18 specialist skill, playbook, 6 shared reference manuals,
 * built-in XeLaTeX response-letter template SHA-256 integrity, 3-color DFS zero-cycle
 * ESM import graph (`CYCLES: []`), one-way layering purity (R1-R4), module line ceilings,
 * and 5-way 18-role registry parity contracts.
 */
import { spawnSync } from 'node:child_process';
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import { createRequire } from 'node:module';
import * as path from 'node:path';
import { DEFAULT_OWNERSHIP, PAPER_SWARM_ROLES } from '../plugin/hooks/lib-swarm-scope.mjs';
import { ROLE_CONTRACTS } from '../plugin/hooks/stop-gate.mjs';
import { ROLE_LIMITS, ROLE_SUMMARIES } from './build-targets.mjs';

const THIS_REPO_ROOT = path.resolve(import.meta.dirname, '..');
const THIS_PLUGIN_DIR = path.join(THIS_REPO_ROOT, 'plugin');

const ALLOWED_PLUGIN_FIELDS = new Set([
  'name',
  'displayName',
  'version',
  'description',
  'logo',
  'suggestedPrompts',
  'author',
  'homepage',
  'repository',
  'disabled',
]);

const GROUPED_HOOK_EVENTS = new Set(['PreToolUse', 'PostToolUse']);
const FLAT_HOOK_EVENTS = new Set(['SessionStart', 'PreInvocation', 'PostInvocation', 'Stop']);
const GSTACK_COLLISION_RE = /^(pm-|qa-|reviewer)/i;
const LEGACY_PLACEHOLDER_SUFFIXES = ['planner', 'producer', 'verifier'];
const LEGACY_ROLE_MENTIONS_RE = /@(lead-planner|producer|auditor|verifier)\b/;

export const HOOK_ENTRYPOINTS = Object.freeze(
  new Set([
    'paper-tools-cli.mjs',
    'aps-runtime-cli.mjs',
    'hook-entry.mjs',
    'pre-tool-write.mjs',
    'pre-prompt-update.mjs',
    'stop-gate.mjs',
    'swarm-lock-cli.mjs',
  ])
);

export const NEW_MODULE_DEPENDENCY_ALLOWLIST = Object.freeze({
  'lib-self-update.mjs': Object.freeze(new Set(['lib-swarm-scope.mjs', 'core/host-profile.mjs'])),
  'pre-prompt-update.mjs': Object.freeze(
    new Set([
      'lib-swarm-scope.mjs',
      'core/host-profile.mjs',
      'core/identity.mjs',
      'core/run-state.mjs',
      'lib-self-update.mjs',
    ])
  ),
  'lib-swarm-diagnostics.mjs': Object.freeze(new Set(['lib-swarm-scope.mjs', 'core/host-profile.mjs'])),
  'lib-style-profiles.mjs': Object.freeze(
    new Set(['lib-swarm-scope.mjs', 'core/host-profile.mjs', 'core/run-state.mjs'])
  ),
  'lib-retro-audit.mjs': Object.freeze(
    new Set([
      'lib-swarm-scope.mjs',
      'core/host-profile.mjs',
      'core/run-state.mjs',
      'lib-style-profiles.mjs',
      'lib-swarm-diagnostics.mjs',
      'lib-revision-baseline.mjs',
    ])
  ),
  'lib-workflow-guide.mjs': Object.freeze(
    new Set(['lib-swarm-scope.mjs', 'core/host-profile.mjs', 'core/run-state.mjs'])
  ),
});

export const HOOK_MODULE_LINE_CEILINGS = Object.freeze({
  'lib-self-update.mjs': 1450,
  'pre-prompt-update.mjs': 260,
  'lib-swarm-diagnostics.mjs': 1620,
  'lib-style-profiles.mjs': 1600,
  'lib-retro-audit.mjs': 1400,
  'lib-workflow-guide.mjs': 850,
  'aps-runtime-cli.mjs': 1720,
  'paper-tools-cli.mjs': 19450,
  'lib-swarm-scope.mjs': 1650,
  'stop-gate.mjs': 800,
  'hook-entry.mjs': 720,
  'pre-tool-write.mjs': 220,
  'core/shell-guard.mjs': 2250,
  'core/run-state.mjs': 180,
  'core/host-profile.mjs': 220,
});

const REGEX_PRECEDING_KEYWORDS = new Set([
  'return',
  'throw',
  'case',
  'typeof',
  'void',
  'delete',
  'in',
  'instanceof',
  'yield',
  'await',
  'of',
  'else',
  'do',
]);

function escapeRegExp(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith('--')) {
      const k = argv[i].slice(2);
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) out[k] = true;
      else {
        out[k] = next;
        i++;
      }
    }
  }
  return out;
}

function walkFiles(dir, acc = []) {
  if (!fs.existsSync(dir)) return acc;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkFiles(full, acc);
    else acc.push(full);
  }
  return acc;
}

function isIdentStartCode(code) {
  return (
    (code >= 65 && code <= 90) ||
    (code >= 97 && code <= 122) ||
    code === 95 ||
    code === 36 ||
    code > 127
  );
}

function isIdentPartCode(code) {
  return isIdentStartCode(code) || (code >= 48 && code <= 57);
}

function canStartRegexLiteral(prev) {
  if (!prev) return true;
  if (prev.type === 'ident') return REGEX_PRECEDING_KEYWORDS.has(prev.value);
  if (prev.type === 'punct') {
    return prev.value !== ')' && prev.value !== ']' && prev.value !== '++' && prev.value !== '--';
  }
  return false;
}

/**
 * Single-pass O(N) JS tokenizer that strips `//` and `/* ... *\/` comments while preserving string literals,
 * template literals (including `${...}` nested expressions), and regex literals (including backticks/quotes inside `/.../`).
 */
function tokenizeJsForImports(source) {
  const src = String(source ?? '');
  const len = src.length;
  const tokens = [];
  const templateBraceStack = [];
  let prev = null;
  let i = 0;

  const pushTok = (tok) => {
    tokens.push(tok);
    prev = tok;
  };

  const scanTemplateChunk = (fromBacktick) => {
    let val = '';
    let hasExpr = false;
    while (i < len) {
      const c = src[i];
      if (c === '\\') {
        val += i + 1 < len ? src[i + 1] : '';
        i += 2;
        continue;
      }
      if (c === '`') {
        i++;
        break;
      }
      if (c === '$' && src[i + 1] === '{') {
        hasExpr = true;
        i += 2;
        templateBraceStack.push(0);
        break;
      }
      val += c;
      i++;
    }
    if (fromBacktick && !hasExpr) pushTok({ type: 'string', value: val });
    else pushTok({ type: 'template', value: '' });
  };

  if (src.startsWith('#!')) {
    while (i < len && src[i] !== '\n') i++;
  }

  while (i < len) {
    const ch = src[i];
    const code = ch.charCodeAt(0);
    if (code <= 32 || code === 0x00a0 || code === 0xfeff) {
      i++;
      continue;
    }
    const next = i + 1 < len ? src[i + 1] : '';

    // Line comment
    if (ch === '/' && next === '/') {
      i += 2;
      while (i < len && src[i] !== '\n') i++;
      continue;
    }
    // Block comment
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < len && !(src[i] === '*' && src[i + 1] === '/')) i++;
      i = Math.min(len, i + 2);
      continue;
    }
    // Single or double quoted string
    if (ch === "'" || ch === '"') {
      const quote = ch;
      i++;
      let val = '';
      while (i < len) {
        const sc = src[i];
        if (sc === '\\') {
          val += i + 1 < len ? src[i + 1] : '';
          i += 2;
          continue;
        }
        if (sc === quote) {
          i++;
          break;
        }
        if (sc === '\n' || sc === '\r') break;
        val += sc;
        i++;
      }
      pushTok({ type: 'string', value: val });
      continue;
    }
    // Template literal opening
    if (ch === '`') {
      i++;
      scanTemplateChunk(true);
      continue;
    }
    // Template `${ ... }` nested brace tracking
    if (ch === '{' && templateBraceStack.length > 0) {
      templateBraceStack[templateBraceStack.length - 1]++;
      i++;
      pushTok({ type: 'punct', value: '{' });
      continue;
    }
    if (ch === '}' && templateBraceStack.length > 0) {
      if (templateBraceStack[templateBraceStack.length - 1] === 0) {
        templateBraceStack.pop();
        i++;
        scanTemplateChunk(false);
      } else {
        templateBraceStack[templateBraceStack.length - 1]--;
        i++;
        pushTok({ type: 'punct', value: '}' });
      }
      continue;
    }
    // RegExp literal vs division
    if (ch === '/') {
      if (canStartRegexLiteral(prev)) {
        i++;
        let inClass = false;
        while (i < len) {
          const rc = src[i];
          if (rc === '\\') {
            i += 2;
            continue;
          }
          if (rc === '\n' || rc === '\r') break;
          if (rc === '[') {
            inClass = true;
            i++;
            continue;
          }
          if (rc === ']') {
            inClass = false;
            i++;
            continue;
          }
          if (rc === '/' && !inClass) {
            i++;
            while (i < len && isIdentPartCode(src.charCodeAt(i))) i++;
            break;
          }
          i++;
        }
        pushTok({ type: 'regex', value: '' });
      } else {
        i += next === '=' ? 2 : 1;
        pushTok({ type: 'punct', value: '/' });
      }
      continue;
    }
    // Numeric literal
    if (code >= 48 && code <= 57) {
      i++;
      while (i < len && (isIdentPartCode(src.charCodeAt(i)) || src[i] === '.')) i++;
      pushTok({ type: 'number', value: '0' });
      continue;
    }
    // Identifier or keyword
    if (isIdentStartCode(code)) {
      const start = i;
      i++;
      while (i < len && isIdentPartCode(src.charCodeAt(i))) i++;
      pushTok({ type: 'ident', value: src.slice(start, i) });
      continue;
    }
    // Multi-char ++ / -- or single-char punctuation
    if ((ch === '+' && next === '+') || (ch === '-' && next === '-')) {
      i += 2;
      pushTok({ type: 'punct', value: ch + ch });
      continue;
    }
    i++;
    pushTok({ type: 'punct', value: ch });
  }

  return tokens;
}

function skipBalancedBraces(tokens, openIdx) {
  let depth = 1;
  let k = openIdx + 1;
  while (k < tokens.length && depth > 0) {
    if (tokens[k].type === 'punct') {
      if (tokens[k].value === '{') depth++;
      else if (tokens[k].value === '}') depth--;
    }
    k++;
  }
  return depth === 0 ? k : -1;
}

/**
 * Extracts deduplicated `hooks/`-relative posix import targets from an ESM source string.
 * Supports static `import ... from`, side-effect `import '...'`, `export ... from`, and dynamic `import('...')`.
 */
export function parseRelativeHookImports(source, fileRelPosix = 'index.mjs') {
  let normFrom = String(fileRelPosix || 'index.mjs')
    .replace(/\\/g, '/')
    .replace(/^(?:\.\/)+/, '')
    .replace(/^\/+/, '');
  if (normFrom.startsWith('hooks/')) normFrom = normFrom.slice('hooks/'.length);
  const virtualFromDir = path.posix.dirname(`/hooks/${normFrom || 'index.mjs'}`);

  const tokens = tokenizeJsForImports(source);
  const rawSpecs = [];

  for (let idx = 0; idx < tokens.length; idx++) {
    const tok = tokens[idx];
    if (tok.type !== 'ident') continue;
    if (idx > 0 && tokens[idx - 1].type === 'punct' && tokens[idx - 1].value === '.') continue;

    if (tok.value === 'import') {
      const next = tokens[idx + 1];
      if (!next) continue;
      // Dynamic import('./x.mjs')
      if (next.type === 'punct' && next.value === '(') {
        if (tokens[idx + 2]?.type === 'string') {
          rawSpecs.push(tokens[idx + 2].value);
        }
        continue;
      }
      // Side-effect import './x.mjs'
      if (next.type === 'string') {
        rawSpecs.push(next.value);
        idx += 1;
        continue;
      }
      // Static binding import <clause> from './x.mjs' (ignore `import.meta`)
      if (next.type === 'punct' && next.value === '.') continue;
      let k = idx + 1;
      while (k < tokens.length) {
        const cur = tokens[k];
        if (cur.type === 'ident' && cur.value === 'from' && tokens[k + 1]?.type === 'string') {
          rawSpecs.push(tokens[k + 1].value);
          idx = k + 1;
          break;
        }
        if (cur.type === 'punct' && cur.value === '{') {
          const afterBrace = skipBalancedBraces(tokens, k);
          if (afterBrace < 0) break;
          k = afterBrace;
          continue;
        }
        if (cur.type === 'ident' || (cur.type === 'punct' && (cur.value === ',' || cur.value === '*'))) {
          k++;
          continue;
        }
        break;
      }
    } else if (tok.value === 'export') {
      let k = idx + 1;
      if (
        tokens[k]?.type === 'ident' &&
        tokens[k].value === 'type' &&
        tokens[k + 1]?.type === 'punct' &&
        (tokens[k + 1].value === '*' || tokens[k + 1].value === '{')
      ) {
        k++;
      }
      if (tokens[k]?.type === 'punct' && tokens[k].value === '*') {
        k++;
        if (tokens[k]?.type === 'ident' && tokens[k].value === 'as' && tokens[k + 1]?.type === 'ident') {
          k += 2;
        }
        if (tokens[k]?.type === 'ident' && tokens[k].value === 'from' && tokens[k + 1]?.type === 'string') {
          rawSpecs.push(tokens[k + 1].value);
          idx = k + 1;
        }
      } else if (tokens[k]?.type === 'punct' && tokens[k].value === '{') {
        const afterBrace = skipBalancedBraces(tokens, k);
        if (
          afterBrace > 0 &&
          tokens[afterBrace]?.type === 'ident' &&
          tokens[afterBrace].value === 'from' &&
          tokens[afterBrace + 1]?.type === 'string'
        ) {
          rawSpecs.push(tokens[afterBrace + 1].value);
          idx = afterBrace + 1;
        }
      }
    }
  }

  const resolvedSpecs = new Set();
  for (const raw of rawSpecs) {
    if (typeof raw !== 'string' || !(raw.startsWith('./') || raw.startsWith('../'))) continue;
    const clean = raw.split(/[?#]/, 1)[0];
    if (!clean) continue;
    const resolved = path.posix.resolve(virtualFromDir, clean);
    const relToHooks = path.posix.relative('/hooks', resolved);
    if (relToHooks) resolvedSpecs.add(relToHooks);
  }
  return [...resolvedSpecs];
}

function isEntrypointRel(relPosix) {
  return HOOK_ENTRYPOINTS.has(relPosix) || (!relPosix.includes('/') && relPosix.endsWith('-cli.mjs'));
}

/**
 * Validates `<pluginDir>/hooks/` (all nested `.mjs` modules) against §1.2–§1.3 & §8.1:
 *   - R1: non-entrypoint modules (`lib-*.mjs`, `core/*`, `adapters/*`, etc.) must never import entrypoints / `*-cli.mjs`
 *   - R2: `lib-swarm-scope.mjs` has 0 local imports; `core/host-profile.mjs` imports only `lib-swarm-scope.mjs`
 *   - R3: `NEW_MODULE_DEPENDENCY_ALLOWLIST` strict allowlist
 *   - R4: 3-color DFS zero-cycle gate (`cycles: []`)
 *   - §1.3: `HOOK_MODULE_LINE_CEILINGS` line-budget gate
 */
export function validateHooksArchitectureContract(pluginDir, errors = [], _warnings = []) {
  const root = path.resolve(pluginDir);
  const hooksDir = path.join(root, 'hooks');
  if (!fs.existsSync(hooksDir)) {
    return { checkedModules: 0, cycles: [], edges: [] };
  }

  const mjsRelFiles = walkFiles(hooksDir)
    .filter((f) => f.endsWith('.mjs'))
    .map((f) => path.relative(hooksDir, f).split(path.sep).join('/'))
    .sort();

  if (mjsRelFiles.length === 0) {
    return { checkedModules: 0, cycles: [], edges: [] };
  }

  const adj = new Map();
  const edges = [];

  for (const relPosix of mjsRelFiles) {
    const fullPath = path.join(hooksDir, ...relPosix.split('/'));
    const rawText = fs.readFileSync(fullPath, 'utf8');
    const trimmed = rawText.replace(/\r?\n$/, '');
    const lineCount = trimmed.length === 0 ? 0 : trimmed.split(/\r?\n/).length;

    if (Object.hasOwn(HOOK_MODULE_LINE_CEILINGS, relPosix)) {
      const ceiling = HOOK_MODULE_LINE_CEILINGS[relPosix];
      if (lineCount > ceiling) {
        errors.push(`hooks architecture error: hooks/${relPosix} exceeds line ceiling (${lineCount} > ${ceiling})`);
      }
    }

    const deps = parseRelativeHookImports(rawText, relPosix);
    adj.set(relPosix, deps);

    const isEntrypoint = isEntrypointRel(relPosix);
    const allowlist = Object.hasOwn(NEW_MODULE_DEPENDENCY_ALLOWLIST, relPosix)
      ? NEW_MODULE_DEPENDENCY_ALLOWLIST[relPosix]
      : null;

    for (const dep of deps) {
      edges.push({ from: relPosix, to: dep });

      let violationReason = '';
      if (!isEntrypoint && isEntrypointRel(dep)) {
        violationReason = 'non-entrypoint modules must not import CLI or hook entrypoints (R1)';
      } else if (relPosix === 'lib-swarm-scope.mjs') {
        violationReason = 'lib-swarm-scope.mjs must have zero local relative imports (R2)';
      } else if (relPosix === 'core/host-profile.mjs' && dep !== 'lib-swarm-scope.mjs') {
        violationReason = 'core/host-profile.mjs may only import lib-swarm-scope.mjs (R2)';
      } else if (allowlist && !allowlist.has(dep)) {
        violationReason = `import outside NEW_MODULE_DEPENDENCY_ALLOWLIST for ${relPosix} (R3)`;
      }

      if (violationReason) {
        errors.push(`hooks architecture error: layering violation (${relPosix} -> ${dep}): ${violationReason}`);
      }
    }
  }

  // R4: 3-color DFS (`0` = unvisited, `1` = visiting, `2` = visited)
  const color = new Map();
  const stack = [];
  const cycles = [];
  const recordedSigs = new Set();

  const dfs = (node) => {
    color.set(node, 1);
    stack.push(node);
    for (const nxt of adj.get(node) || []) {
      if (!adj.has(nxt)) continue;
      const st = color.get(nxt) || 0;
      if (st === 1) {
        const cycleSlice = [...stack.slice(stack.indexOf(nxt)), nxt];
        const sig = cycleSlice.join('->');
        if (!recordedSigs.has(sig)) {
          recordedSigs.add(sig);
          cycles.push(cycleSlice);
          errors.push(`hooks architecture error: circular ESM import cycle detected: ${cycleSlice.join(' -> ')}`);
        }
      } else if (st === 0) {
        dfs(nxt);
      }
    }
    stack.pop();
    color.set(node, 2);
  };

  for (const relPosix of mjsRelFiles) {
    if (!color.get(relPosix)) dfs(relPosix);
  }

  return { checkedModules: mjsRelFiles.length, cycles, edges };
}

function loadExportKeysFromModule(absFilePath, exportNames, treeRootToClear = '') {
  const resolvedPath = path.resolve(absFilePath);
  try {
    const req = createRequire(import.meta.url);
    if (req.cache) {
      const clearPrefix = treeRootToClear ? path.resolve(treeRootToClear) : path.dirname(resolvedPath);
      for (const cachedKey of Object.keys(req.cache)) {
        if (cachedKey === resolvedPath || cachedKey.startsWith(clearPrefix + path.sep)) {
          delete req.cache[cachedKey];
        }
      }
    }
    const mod = req(resolvedPath);
    const out = {};
    for (const name of exportNames) {
      const val = mod?.[name];
      if (Array.isArray(val)) out[name] = [...val];
      else if (val && typeof val === 'object') out[name] = Object.keys(val);
      else return { ok: false, error: `missing export "${name}" in ${resolvedPath}` };
    }
    return { ok: true, data: out };
  } catch (err) {
    if (err && err.code !== 'ERR_REQUIRE_ESM' && err.code !== 'ERR_REQUIRE_ASYNC_MODULE') {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  }

  const probe = spawnSync(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      'import { pathToFileURL } from "node:url"; const m = await import(pathToFileURL(process.argv[1]).href); const names = JSON.parse(process.argv[2]); const out = {}; for (const n of names) { const v = m[n]; if (Array.isArray(v)) out[n] = [...v]; else if (v && typeof v === "object") out[n] = Object.keys(v); else process.exit(3); } console.log(JSON.stringify(out));',
      resolvedPath,
      JSON.stringify(exportNames),
    ],
    { encoding: 'utf8', timeout: 5000, windowsHide: true }
  );
  if (probe.status !== 0) {
    return { ok: false, error: (probe.stderr || probe.stdout || `exit ${probe.status}`).trim() };
  }
  try {
    return { ok: true, data: JSON.parse(probe.stdout.trim()) };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

function filesByteIdentical(a, b) {
  try {
    const stA = fs.statSync(a);
    const stB = fs.statSync(b);
    if (stA.size !== stB.size) return false;
    return fs.readFileSync(a).equals(fs.readFileSync(b));
  } catch {
    return false;
  }
}

/**
 * Verifies 5-way 18-role SSOT parity (§3.1.3 & §8.1):
 *   1. `PAPER_SWARM_ROLES` & `Object.keys(DEFAULT_OWNERSHIP)` (`hooks/lib-swarm-scope.mjs`)
 *   2. `Object.keys(ROLE_CONTRACTS)` (`hooks/stop-gate.mjs`)
 *   3. `<pluginDir>/skills/<pluginName>-<role>` specialist directories
 *   4. `Object.keys(ROLE_SUMMARIES)` & `Object.keys(ROLE_LIMITS)` (`scripts/build-targets.mjs`)
 *   5. `examples/swarm-ownership.example.json` keys
 */
export function validateRoleRegistryParity(pluginDir, errors = []) {
  const root = path.resolve(pluginDir);
  const repoCandidate = path.resolve(root, '..');
  const startErrLen = errors.length;

  let pluginName = 'accept-paper-swarm';
  const manifestPath = path.join(root, 'plugin.json');
  if (fs.existsSync(manifestPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
      if (typeof parsed?.name === 'string' && parsed.name.trim()) pluginName = parsed.name.trim();
    } catch {
      /* plugin.json syntax errors reported by validatePlugin */
    }
  }

  // 1. Load PAPER_SWARM_ROLES & DEFAULT_OWNERSHIP
  const scopePath = path.join(root, 'hooks', 'lib-swarm-scope.mjs');
  const realScopePath = path.join(THIS_PLUGIN_DIR, 'hooks', 'lib-swarm-scope.mjs');
  let expectedRoles = [...PAPER_SWARM_ROLES];
  let defaultOwnershipKeys = Object.keys(DEFAULT_OWNERSHIP);
  if (fs.existsSync(scopePath) && root !== THIS_PLUGIN_DIR && !filesByteIdentical(scopePath, realScopePath)) {
    const loaded = loadExportKeysFromModule(scopePath, ['PAPER_SWARM_ROLES', 'DEFAULT_OWNERSHIP'], repoCandidate);
    if (!loaded.ok) {
      errors.push(`role registry parity error: unable to load hooks/lib-swarm-scope.mjs (${loaded.error})`);
      return { ok: false, expectedRoles, errors };
    }
    expectedRoles = loaded.data.PAPER_SWARM_ROLES;
    defaultOwnershipKeys = loaded.data.DEFAULT_OWNERSHIP;
  }

  // 2. Load ROLE_CONTRACTS
  const stopGatePath = path.join(root, 'hooks', 'stop-gate.mjs');
  const realStopGatePath = path.join(THIS_PLUGIN_DIR, 'hooks', 'stop-gate.mjs');
  let roleContractKeys = Object.keys(ROLE_CONTRACTS);
  if (fs.existsSync(stopGatePath) && root !== THIS_PLUGIN_DIR && !filesByteIdentical(stopGatePath, realStopGatePath)) {
    const loaded = loadExportKeysFromModule(stopGatePath, ['ROLE_CONTRACTS'], repoCandidate);
    if (!loaded.ok) {
      errors.push(`role registry parity error: unable to load hooks/stop-gate.mjs (${loaded.error})`);
      return { ok: false, expectedRoles, errors };
    }
    roleContractKeys = loaded.data.ROLE_CONTRACTS;
  }

  // 3. Collect <pluginDir>/skills/<pluginName>-<role> directories (with SKILL.md)
  const skillsDir = path.join(root, 'skills');
  const skillRoleKeys = [];
  if (fs.existsSync(skillsDir)) {
    const prefix = `${pluginName}-`;
    for (const d of fs.readdirSync(skillsDir, { withFileTypes: true })) {
      if (!d.isDirectory() || d.name === pluginName) continue;
      if (d.name.startsWith(prefix)) {
        if (fs.existsSync(path.join(skillsDir, d.name, 'SKILL.md'))) {
          skillRoleKeys.push(d.name.slice(prefix.length));
        }
      } else {
        skillRoleKeys.push(d.name);
      }
    }
  }

  // 4. Load ROLE_SUMMARIES & ROLE_LIMITS from candidate scripts/build-targets.mjs (fallback to repo build-targets.mjs)
  const candidateBuildTargets = path.join(repoCandidate, 'scripts', 'build-targets.mjs');
  const realBuildTargets = path.join(THIS_REPO_ROOT, 'scripts', 'build-targets.mjs');
  let roleSummaryKeys = Object.keys(ROLE_SUMMARIES);
  let roleLimitKeys = Object.keys(ROLE_LIMITS);
  if (
    fs.existsSync(candidateBuildTargets) &&
    path.resolve(candidateBuildTargets) !== path.resolve(realBuildTargets) &&
    !filesByteIdentical(candidateBuildTargets, realBuildTargets)
  ) {
    const loaded = loadExportKeysFromModule(candidateBuildTargets, ['ROLE_SUMMARIES', 'ROLE_LIMITS'], repoCandidate);
    if (!loaded.ok) {
      errors.push(`role registry parity error: unable to load scripts/build-targets.mjs (${loaded.error})`);
      return { ok: false, expectedRoles, errors };
    }
    roleSummaryKeys = loaded.data.ROLE_SUMMARIES;
    roleLimitKeys = loaded.data.ROLE_LIMITS;
  }

  // 5. Load examples/swarm-ownership.example.json keys (candidate sibling first, fallback to repo example)
  const candidateExample = path.join(repoCandidate, 'examples', 'swarm-ownership.example.json');
  const fallbackExample = path.join(THIS_REPO_ROOT, 'examples', 'swarm-ownership.example.json');
  const examplePath = fs.existsSync(candidateExample) ? candidateExample : fallbackExample;
  let exampleKeys = null;
  if (fs.existsSync(examplePath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(examplePath, 'utf8'));
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        exampleKeys = Object.keys(parsed);
      }
    } catch {
      /* syntax error reported by step 7 */
    }
  }

  const expectedSet = new Set(expectedRoles);
  if (expectedSet.size !== expectedRoles.length) {
    errors.push('role registry parity mismatch (PAPER_SWARM_ROLES): duplicate role entries detected');
  }

  const checks = [
    ['DEFAULT_OWNERSHIP', defaultOwnershipKeys],
    ['ROLE_CONTRACTS', roleContractKeys],
    [`skills/${pluginName}-<role>`, skillRoleKeys],
    ['ROLE_SUMMARIES', roleSummaryKeys],
    ['ROLE_LIMITS', roleLimitKeys],
  ];
  if (exampleKeys !== null) {
    checks.push(['examples/swarm-ownership.example.json', exampleKeys]);
  }

  for (const [source, actualList] of checks) {
    const actualSet = new Set(actualList);
    const missing = [...expectedSet].filter((r) => !actualSet.has(r)).sort();
    const extra = [...actualSet].filter((r) => !expectedSet.has(r)).sort();
    if (missing.length > 0 || extra.length > 0 || actualList.length !== expectedSet.size) {
      errors.push(`role registry parity mismatch (${source}): missing [${missing.join(', ')}] extra [${extra.join(', ')}]`);
    }
  }

  return { ok: errors.length === startErrLen, expectedRoles: [...expectedSet].sort(), errors };
}

export function validatePlugin(pluginDir) {
  const errors = [];
  const warnings = [];
  const root = path.resolve(pluginDir);

  if (!fs.existsSync(root)) {
    return { ok: false, errors: [`Plugin directory not found: ${root}`], warnings };
  }

  // 1. Validate plugin.json against Antigravity official allowlist
  const manifestPath = path.join(root, 'plugin.json');
  let manifest = null;
  if (!fs.existsSync(manifestPath)) {
    errors.push('Missing required plugin.json at plugin root.');
  } else {
    try {
      manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    } catch (err) {
      errors.push(`Invalid JSON in plugin.json: ${err.message}`);
    }
  }

  const pluginName = manifest?.name || '';
  if (manifest) {
    for (const key of Object.keys(manifest)) {
      if (!ALLOWED_PLUGIN_FIELDS.has(key)) {
        errors.push(`plugin.json contains unsupported top-level field "${key}" (Antigravity silently discards unknown fields).`);
      }
    }
    if (typeof pluginName !== 'string' || !/^[a-z0-9][a-z0-9-]*$/.test(pluginName)) {
      errors.push(`plugin.json "name" must be lowercase kebab-case, got "${pluginName}".`);
    }
    if (typeof manifest.description !== 'string' || manifest.description.trim().length < 10) {
      errors.push('plugin.json "description" should be a clear one- or two-sentence summary.');
    }
    if (manifest.logo !== undefined) {
      if (typeof manifest.logo !== 'string' || /^https?:\/\//i.test(manifest.logo) || path.isAbsolute(manifest.logo)) {
        errors.push(`plugin.json "logo" must be a relative path inside the plugin directory, got "${manifest.logo}".`);
      } else if (!/\.(svg|png|jpg|jpeg|webp)$/i.test(manifest.logo)) {
        errors.push(`plugin.json "logo" must end in .svg/.png/.jpg/.jpeg/.webp, got "${manifest.logo}".`);
      } else if (!fs.existsSync(path.join(root, manifest.logo))) {
        errors.push(`plugin.json "logo" target does not exist: ${manifest.logo}`);
      }
    }
    if (manifest.suggestedPrompts !== undefined) {
      if (!Array.isArray(manifest.suggestedPrompts)) {
        errors.push('plugin.json "suggestedPrompts" must be an array of strings.');
      } else {
        if (manifest.suggestedPrompts.length > 3) {
          errors.push(`plugin.json "suggestedPrompts" supports at most 3 items (found ${manifest.suggestedPrompts.length}).`);
        }
        if (manifest.suggestedPrompts.some((p) => typeof p !== 'string' || !p.trim())) {
          errors.push('plugin.json "suggestedPrompts" must contain non-empty strings.');
        }
      }
    }
  }

  // 2. Validate rules/AGENTS.md (optional)
  const agentsRule = path.join(root, 'rules', 'AGENTS.md');
  if (fs.existsSync(agentsRule)) {
    const rawRule = fs.readFileSync(agentsRule, 'utf8');
    if (rawRule.trimStart().startsWith('---')) {
      errors.push('rules/AGENTS.md must be plain Markdown without YAML frontmatter.');
    }
    const byteLen = Buffer.byteLength(rawRule, 'utf8');
    if (byteLen > 24000) {
      errors.push(`rules/AGENTS.md exceeds Antigravity 24,000-byte per-file cap (${byteLen} bytes).`);
    } else if (byteLen > 2048) {
      warnings.push(`rules/AGENTS.md is ${byteLen} bytes; keep plugin always-on rules under ~2 KB to preserve the shared 20,000-token global rules budget.`);
    }
  }

  // 3. Validate hooks.json placement and structure (optional)
  const misplacedHooks = path.join(root, 'hooks', 'hooks.json');
  if (fs.existsSync(misplacedHooks)) {
    errors.push('Misplaced hooks/hooks.json detected: native Antigravity plugins MUST place hooks.json directly at the plugin root.');
  }
  const hooksPath = path.join(root, 'hooks.json');
  if (fs.existsSync(hooksPath)) {
    let hooksCfg = null;
    try {
      hooksCfg = JSON.parse(fs.readFileSync(hooksPath, 'utf8'));
    } catch (err) {
      errors.push(`Invalid JSON in hooks.json: ${err.message}`);
    }
    if (hooksCfg && typeof hooksCfg === 'object') {
      for (const [hookKey, spec] of Object.entries(hooksCfg)) {
        if (pluginName && !hookKey.startsWith(`${pluginName}-`)) {
          warnings.push(`hooks.json key "${hookKey}" should be prefixed with "${pluginName}-" to prevent collisions with other plugins.`);
        }
        if (!spec || typeof spec !== 'object') {
          errors.push(`hooks.json entry "${hookKey}" must be an object.`);
          continue;
        }
        for (const [eventKey, val] of Object.entries(spec)) {
          if (eventKey === 'enabled') continue;
          if (GROUPED_HOOK_EVENTS.has(eventKey)) {
            if (!Array.isArray(val)) {
              errors.push(`hooks.json "${hookKey}.${eventKey}" must be an array of { matcher, hooks } groups.`);
              continue;
            }
            for (const grp of val) {
              if (!grp || typeof grp.matcher !== 'string' || !Array.isArray(grp.hooks)) {
                errors.push(`hooks.json "${hookKey}.${eventKey}" group requires "matcher" (string) and "hooks" (array).`);
                continue;
              }
              for (const h of grp.hooks) checkHookCommand(h, root, `${hookKey}.${eventKey}`, errors);
            }
          } else if (FLAT_HOOK_EVENTS.has(eventKey)) {
            if (!Array.isArray(val)) {
              errors.push(`hooks.json "${hookKey}.${eventKey}" must be a flat array of handler objects.`);
              continue;
            }
            for (const h of val) {
              if (h && Array.isArray(h.hooks)) {
                errors.push(`hooks.json "${hookKey}.${eventKey}" must be a FLAT handler array, not grouped with { matcher, hooks }.`);
              } else {
                checkHookCommand(h, root, `${hookKey}.${eventKey}`, errors);
              }
            }
          } else {
            errors.push(`hooks.json "${hookKey}" has unknown event key "${eventKey}".`);
          }
        }
      }
    }
  }

  // 4. Validate skills/*/SKILL.md + 1+18 specialist architecture invariants
  const skillsDir = path.join(root, 'skills');
  let isPaperSwarmLayout = false;
  if (!fs.existsSync(skillsDir)) {
    errors.push('Missing skills/ directory.');
  } else {
    const skillFolders = fs.readdirSync(skillsDir, { withFileTypes: true }).filter((d) => d.isDirectory());
    if (skillFolders.length === 0) {
      errors.push('skills/ directory contains no skill subdirectories.');
    }
    for (const dir of skillFolders) {
      const skillMd = path.join(skillsDir, dir.name, 'SKILL.md');
      if (!fs.existsSync(skillMd)) {
        errors.push(`Skill directory "skills/${dir.name}" is missing required SKILL.md.`);
        continue;
      }
      const text = fs.readFileSync(skillMd, 'utf8');
      const fm = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text);
      if (!fm) {
        errors.push(`skills/${dir.name}/SKILL.md is missing required YAML frontmatter.`);
        continue;
      }
      const nameMatch = /^name:\s*(.+)$/m.exec(fm[1]);
      const descMatch = /^description:\s*(.+)$/m.exec(fm[1]);
      if (!nameMatch) {
        errors.push(`skills/${dir.name}/SKILL.md frontmatter is missing "name".`);
      } else {
        const declared = nameMatch[1].trim().replace(/^['"]|['"]$/g, '');
        if (declared !== dir.name) {
          errors.push(`skills/${dir.name}/SKILL.md frontmatter name "${declared}" does not match folder name "${dir.name}".`);
        }
        if (!/^[a-z0-9][a-z0-9-]*$/.test(declared)) {
          errors.push(`skills/${dir.name}/SKILL.md name "${declared}" must be lowercase hyphenated.`);
        }
      }
      if (!descMatch) {
        errors.push(`skills/${dir.name}/SKILL.md frontmatter is missing "description".`);
      }

      if (pluginName && dir.name.startsWith(`${pluginName}-`)) {
        const roleSuffix = dir.name.slice(pluginName.length + 1);
        if (roleSuffix.length > 24) {
          errors.push(`Specialist role suffix "${roleSuffix}" in skills/${dir.name} exceeds Antigravity 24-char roster limit (${roleSuffix.length} chars).`);
        }
        if (GSTACK_COLLISION_RE.test(roleSuffix)) {
          errors.push(`Specialist role suffix "${roleSuffix}" in skills/${dir.name} collides with gstack-swarm guard regex (pm-*/qa-*/reviewer*).`);
        }
      }
    }

    if (pluginName) {
      const orchSkill = path.join(skillsDir, pluginName, 'SKILL.md');
      if (!fs.existsSync(orchSkill)) {
        errors.push(`Missing orchestrator skill at skills/${pluginName}/SKILL.md.`);
      }
      const briefs = path.join(skillsDir, pluginName, 'references', 'brief-templates.md');
      const playbooks = path.join(skillsDir, pluginName, 'references', 'collaboration-playbooks.md');
      isPaperSwarmLayout = pluginName === 'accept-paper-swarm' || fs.existsSync(briefs);

      if (fs.existsSync(briefs)) {
        const briefText = fs.readFileSync(briefs, 'utf8');
        if (!briefText.includes(`[swarm:${pluginName}]`)) {
          warnings.push(`skills/${pluginName}/references/brief-templates.md does not include "[swarm:${pluginName}]" isolation markers.`);
        }
      } else if (isPaperSwarmLayout) {
        errors.push(`Missing required dispatch brief templates at skills/${pluginName}/references/brief-templates.md.`);
      }

      if (isPaperSwarmLayout) {
        if (!fs.existsSync(playbooks)) {
          errors.push(`Missing required collaboration playbooks at skills/${pluginName}/references/collaboration-playbooks.md.`);
        }
        const sharedManuals = [
          'academic-prose-and-expression.md',
          'rigor-and-writing-pitfalls.md',
          'figure-table-standards.md',
          'iclr-review-defect-catalog.md',
          'review-judgment-guide.md',
          'reviewer-response-playbook.md',
        ];
        for (const manual of sharedManuals) {
          const manualPath = path.join(skillsDir, pluginName, 'references', manual);
          if (!fs.existsSync(manualPath)) {
            errors.push(`Missing required reference manual at skills/${pluginName}/references/${manual}.`);
          }
        }

        // Verify built-in XeLaTeX response-letter template & SHA-256 tamper lock
        const responseTplDir = path.join(root, 'assets', 'templates', 'response-letter');
        const responseManifestPath = path.join(responseTplDir, 'template-manifest.json');
        const responseStyPath = path.join(responseTplDir, 'response-template.sty');
        const requiredTplFiles = [
          'response-template.sty',
          'main.tex',
          'metadata.tex',
          'responses/cover-letter.tex',
          'responses/editor.tex',
          'responses/reviewer-N.tex',
          'responses/closing.tex',
        ];
        let tplManifest = null;
        if (!fs.existsSync(responseManifestPath)) {
          errors.push('Missing required response-letter template manifest at assets/templates/response-letter/template-manifest.json.');
        } else {
          try {
            tplManifest = JSON.parse(fs.readFileSync(responseManifestPath, 'utf8'));
          } catch (err) {
            errors.push(`Invalid JSON in assets/templates/response-letter/template-manifest.json: ${err.message}`);
          }
        }
        if (tplManifest && typeof tplManifest === 'object') {
          if (typeof tplManifest.stySha256 !== 'string' || !/^[0-9a-f]{64}$/.test(tplManifest.stySha256)) {
            errors.push('assets/templates/response-letter/template-manifest.json must declare a valid 64-char lowercase hex "stySha256".');
          }
          const declaredFiles = Array.isArray(tplManifest.files) ? tplManifest.files : [];
          for (const reqRel of requiredTplFiles) {
            if (!declaredFiles.includes(reqRel)) {
              errors.push(`assets/templates/response-letter/template-manifest.json "files" is missing "${reqRel}".`);
            }
          }
          for (const relFile of new Set([...requiredTplFiles, ...declaredFiles])) {
            if (typeof relFile !== 'string' || !relFile.trim() || relFile.includes('..') || path.isAbsolute(relFile)) {
              errors.push(`Invalid file entry "${relFile}" in response-letter/template-manifest.json.`);
              continue;
            }
            const fullTplFile = path.join(responseTplDir, ...relFile.split('/'));
            if (!fs.existsSync(fullTplFile) || !fs.statSync(fullTplFile).isFile() || fs.statSync(fullTplFile).size === 0) {
              errors.push(`Missing or empty required response-letter template file: assets/templates/response-letter/${relFile}`);
            }
          }
        }
        if (!fs.existsSync(responseStyPath)) {
          errors.push('Missing required response-letter stylesheet at assets/templates/response-letter/response-template.sty.');
        } else {
          const styBuf = fs.readFileSync(responseStyPath);
          const actualStySha256 = crypto.createHash('sha256').update(styBuf).digest('hex');
          if (tplManifest && typeof tplManifest.stySha256 === 'string' && /^[0-9a-f]{64}$/.test(tplManifest.stySha256)) {
            if (actualStySha256 !== tplManifest.stySha256) {
              errors.push(
                `assets/templates/response-letter/response-template.sty SHA-256 mismatch: expected ${tplManifest.stySha256}, got ${actualStySha256}.`
              );
            }
          }
          const styText = styBuf.toString('utf8');
          const lowerSty = styText.toLowerCase();
          if ((pluginName && lowerSty.includes(pluginName.toLowerCase())) || lowerSty.includes('accept-paper-swarm')) {
            errors.push(
              'assets/templates/response-letter/response-template.sty must not contain plugin slug literals so scaffold preserves stySha256.'
            );
          }
        }
        for (const tplFile of walkFiles(responseTplDir)) {
          if (/\.(?:pdf|png|jpe?g|webp|ps1)$/i.test(tplFile)) {
            errors.push(`Forbidden binary/script leftover in built-in response-letter template: ${path.relative(root, tplFile)}`);
          }
        }

        // Reject deprecated v0.2.0 placeholder skill directories and dangling references
        for (const legacy of LEGACY_PLACEHOLDER_SUFFIXES) {
          const legacyDir = path.join(skillsDir, `${pluginName}-${legacy}`);
          if (fs.existsSync(legacyDir)) {
            errors.push(`Deprecated v0.2.0 placeholder skill directory must be removed: skills/${pluginName}-${legacy}`);
          }
        }
        const danglingSkillRe = new RegExp(`\\b${escapeRegExp(pluginName)}-(?:planner|producer|verifier)\\b`);
        for (const targetSubdir of [skillsDir, path.join(root, 'rules')]) {
          for (const f of walkFiles(targetSubdir)) {
            if (!/\.(md|json)$/i.test(f)) continue;
            const txt = fs.readFileSync(f, 'utf8');
            const relF = path.relative(root, f);
            if (danglingSkillRe.test(txt)) {
              errors.push(`Dangling deprecated placeholder skill reference found in ${relF}`);
            }
            if (LEGACY_ROLE_MENTIONS_RE.test(txt)) {
              errors.push(`Dangling deprecated placeholder role mention (@lead-planner/@producer/@auditor/@verifier) found in ${relF}`);
            }
          }
        }

        // Verify all 18 specialist role skills exist
        for (const role of PAPER_SWARM_ROLES) {
          const expectedSkill = path.join(skillsDir, `${pluginName}-${role}`, 'SKILL.md');
          if (!fs.existsSync(expectedSkill)) {
            errors.push(`Missing required specialist role skill: skills/${pluginName}-${role}/SKILL.md`);
          }
        }
      }
    }
  }

  // 5. Validate mcp_config.json (if present)
  const mcpPath = path.join(root, 'mcp_config.json');
  if (fs.existsSync(mcpPath)) {
    try {
      const mcp = JSON.parse(fs.readFileSync(mcpPath, 'utf8'));
      for (const srvName of Object.keys(mcp?.mcpServers || {})) {
        if (pluginName && !srvName.startsWith(`${pluginName}-`)) {
          warnings.push(`mcp_config.json server "${srvName}" should be prefixed with "${pluginName}-" (MCP server names are global).`);
        }
      }
    } catch (err) {
      errors.push(`Invalid JSON in mcp_config.json: ${err.message}`);
    }
  }

  // 6. Check zero hardcoded personal paths inside plugin/
  const personalPathRe = new RegExp(
    '(?:C:\\\\\\\\Users\\\\\\\\[a-zA-Z0-9._-]+|C:\\\\' +
      'Users\\\\[a-zA-Z0-9._-]+|/' +
      'Users/[a-zA-Z0-9._-]+/|/' +
      'home/[a-zA-Z0-9._-]+/)'
  );
  for (const file of walkFiles(root)) {
    if (!/\.(mjs|js|ts|json|md|sh|ps1|svg|tex|sty)$/i.test(file)) continue;
    const content = fs.readFileSync(file, 'utf8');
    if (personalPathRe.test(content)) {
      errors.push(`Hardcoded personal home path detected in ${path.relative(root, file)}`);
    }
  }

  // 7. Check repo-level ownership example for gstack-swarm role collisions & 18-role alignment
  const ownershipExample = path.resolve(root, '..', 'examples', 'swarm-ownership.example.json');
  if (fs.existsSync(ownershipExample)) {
    try {
      const map = JSON.parse(fs.readFileSync(ownershipExample, 'utf8'));
      if (!map || typeof map !== 'object' || Array.isArray(map)) {
        errors.push('examples/swarm-ownership.example.json root must be a JSON object.');
      } else {
        for (const roleName of Object.keys(map)) {
          const clean = roleName.replace(/^@/, '');
          if (clean.length > 24) {
            errors.push(`Role "${clean}" in examples/swarm-ownership.example.json exceeds 24 characters.`);
          }
          if (GSTACK_COLLISION_RE.test(clean)) {
            warnings.push(
              `Role "${clean}" in examples/swarm-ownership.example.json matches gstack-swarm's built-in role regex (pm-*/qa-*/reviewer*). Rename it (e.g. "${pluginName}-${clean}") to avoid cross-plugin collisions.`
            );
          }
        }
        if (isPaperSwarmLayout) {
          for (const legacy of ['lead-planner', 'producer', 'auditor', 'verifier']) {
            if (Object.hasOwn(map, legacy)) {
              errors.push(`examples/swarm-ownership.example.json still contains legacy v0.2.0 role "${legacy}".`);
            }
          }
          for (const role of PAPER_SWARM_ROLES) {
            if (!Object.hasOwn(map, role)) {
              errors.push(`examples/swarm-ownership.example.json is missing required role "${role}".`);
            }
          }
        }
      }
    } catch (err) {
      errors.push(`Invalid JSON in examples/swarm-ownership.example.json: ${err.message}`);
    }
  }

  // 8. Validate hooks architectural contracts (3-color DFS zero-cycle, layering purity R1-R4, line ceilings, 5-way role parity)
  let cycles = [];
  if (fs.existsSync(path.join(root, 'hooks'))) {
    const archRes = validateHooksArchitectureContract(root, errors, warnings);
    cycles = archRes.cycles;
  }
  if (isPaperSwarmLayout) {
    validateRoleRegistryParity(root, errors);
  }

  return { ok: errors.length === 0, errors, warnings, pluginName, cycles };
}

function checkHookCommand(handler, pluginDir, loc, errors) {
  if (!handler || typeof handler.command !== 'string' || !handler.command.trim()) {
    errors.push(`hooks.json "${loc}" handler is missing required "command" string.`);
    return;
  }
  const relScript = /\.\/([a-zA-Z0-9_./-]+\.(?:mjs|js|sh|ps1))/.exec(handler.command);
  if (relScript) {
    const target = path.join(pluginDir, relScript[1]);
    if (!fs.existsSync(target)) {
      errors.push(`hooks.json "${loc}" references missing script "./${relScript[1]}".`);
    }
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename);
if (isMain) {
  const args = parseArgs(process.argv.slice(2));
  const targetDir = args.plugin || path.resolve(import.meta.dirname, '..', 'plugin');
  const res = validatePlugin(targetDir);

  if (res.warnings.length > 0) {
    console.warn(`Warnings (${res.warnings.length}):`);
    for (const w of res.warnings) console.warn(`  - [WARN] ${w}`);
  }
  if (!res.ok) {
    console.error(`Validation FAILED (${res.errors.length} error(s)):`);
    for (const e of res.errors) console.error(`  - [ERROR] ${e}`);
    process.exit(1);
  }
  console.log(`Validation PASSED for Antigravity Swarm plugin "${res.pluginName}" (${targetDir}). CYCLES: []`);
}
