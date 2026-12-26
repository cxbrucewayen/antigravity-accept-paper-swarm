/**
 * Shared deterministic shell-command guard for accept-paper-swarm (`Bash`, `PowerShell`, `run_shell_command`).
 *
 * Enforces (CSO-hardened BLOCKING-01..04):
 *   1. Coordinator fast-path allow (`identityKind === 'coordinator'`).
 *   2. Strict allowlist mode for `deai-checker` (Invariant IV blind read + CLI isolation; print-only `sed -n`,
 *      no `<`/`>`/`<<<` redirections, comma-split `--tex`/`--tex-dir` validation, no `--diff-only-against`
 *      or `--author-info` or foreign `--cwd`).
 *   3. Control-plane TCB & read-only protection against ALL non-coordinator actors (`worker`, `other-agent`,
 *      active-run `unknown`):
 *      - Proper backslash-counting quote-escape lexer (`isEscaped`), unquoted `->`/`=>` redirections, `<`/`<<<`;
 *      - Strict Node CLI validation (no `--eval=`/`--import=`/`--require=` prefix bypasses, `parseSafeFlags`
 *        subcommand resolution, `--cwd` validation, full write-flag validation);
 *      - Unwrapping POSIX subshells `(...)`, brace groups `{ ...; }`, control-flow keywords, PowerShell `.`/`&`
 *        call operators & backtick obfuscation, and `effectiveCwd` propagation across `cd` into nested calls
 *        and `apply_patch` heredocs;
 *      - Fail-closed on arbitrary script-file execution, piped/here-string interpreters, archive extractors,
 *        mutating `git` subcommands (skipping global `-C`/`-c` flags), PowerShell colon-params & comma-arrays,
 *        `awk` internal `>`/`system()`, `sed` `w`/`e`/`-ni`, and `[...]`/`{...}` bracket/brace globs.
 *
 * Zero external dependencies, Node >= 20.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  CONTROL_PLANE_GLOBS, FORBIDDEN_OBJECT_KEYS,
  REVISION_TCB_READ_ONLY_GLOBS,
  USER_READ_ONLY_GLOBS,
  baseShardRole,
  evaluateRoleAgnosticWrite,
  evaluateWorkerWrite,
  homeDir,
  normalizePosix,
  parseSafeFlags,
  pluginSlug,
  relGlobToRegExp,
  stateRoot,
} from '../lib-swarm-scope.mjs';
import { parseApplyPatchTargets } from '../adapters/apply-patch.mjs';
import { neutralStateRoot } from './host-profile.mjs';

const NULL_DEVICES_RE = /^(\/dev\/null|nul|\$null|&\d+)$/i;
const TEX_COMPILERS = new Set([
  'pdflatex', 'xelatex', 'lualatex', 'latex', 'bibtex', 'biber', 'latexmk', 'tectonic', 'dvips', 'ps2pdf', 'dvipdfmx',
]);
export const DEAI_FORBIDDEN_LINT_FLAGS = new Set([
  '--metrics', '--frozen-metrics', '--task-card', '--task-cards', '--contract',
  '--review', '--reviews', '--outline', '--response-letter', '--diff-only-against', '--author-info',
  '--baseline-profile', '--consistency-lock', '--sync-aux', '--aux-out',
  '--chapter-budgets', '--author-decisions', '--writing-standards', '--check-chapter-budgets',
  '--amend-contract', '--require-plan-approval',
]);
const DEAI_READ_CMDS = new Set([
  'cat', 'head', 'tail', 'sed', 'nl', 'wc', 'ls', 'dir', 'type', 'get-content', 'gc', 'get-childitem', 'gci',
]);
const DEAI_PIPE_SINK_CMDS = new Set(['head', 'tail', 'wc', 'nl', 'select-object', 'measure-object', 'sort']);
const DEAI_LIST_CMDS = new Set(['ls', 'dir', 'get-childitem', 'gci']);
const DEAI_SED_PRINT_ONLY_RE = /^\s*(?:\d+(?:\s*,\s*(?:\d+|\$))?|\$)\s*p\s*$/;

const SUBSHELL_EXECS = new Set(['sh', 'bash', 'zsh', 'dash', 'ksh', 'cmd', 'cmd.exe', 'pwsh', 'pwsh.exe', 'powershell', 'powershell.exe']);
const INLINE_NODE_EXECS = new Set(['node', 'node.exe', 'deno', 'deno.exe', 'bun', 'bun.exe']);
const INLINE_PYTHON_EXECS = new Set(['python', 'python.exe', 'python3', 'python3.exe', 'py', 'py.exe']);
const INLINE_OTHER_EXECS = new Set(['perl', 'perl.exe', 'ruby', 'ruby.exe', 'php', 'php.exe']);
const ALL_INTERPRETERS = new Set([...SUBSHELL_EXECS, ...INLINE_NODE_EXECS, ...INLINE_PYTHON_EXECS, ...INLINE_OTHER_EXECS]);
const BENIGN_NODE_PRE_FLAGS = new Set(['--no-warnings', '--no-deprecation', '--trace-warnings']);

const MUTATOR_ALL_TARGETS = new Set([
  'rm', 'rmdir', 'unlink', 'touch', 'truncate', 'chmod', 'chown', 'del', 'erase', 'rd',
  'remove-item', 'ri', 'clear-content', 'clc', 'new-item', 'ni', 'mkdir', 'md',
]);
const MUTATOR_DEST_ONLY = new Set(['cp', 'copy', 'xcopy', 'robocopy', 'copy-item', 'cpi', 'install']);
const MUTATOR_SRC_AND_DEST = new Set(['mv', 'move', 'ren', 'rename', 'move-item', 'mi', 'rename-item', 'rni']);
const MUTATOR_PS_WRITE = new Set(['set-content', 'sc', 'add-content', 'ac', 'out-file', 'export-csv', 'export-clixml', 'set-itemproperty']);
const MUTATOR_LINK_CMDS = new Set(['ln', 'mklink']);
const ARCHIVE_AND_SYNC_CMDS = new Set(['tar', 'unzip', '7z', '7za', '7zz', 'expand-archive', 'rsync', 'cpio']);
const PS_WEB_CMDS = new Set(['invoke-webrequest', 'iwr', 'invoke-restmethod', 'irm']);
const BLOCKED_META_CMDS = new Set(['eval', 'xargs', 'start-process', 'saps', 'invoke-command', 'icm']);
const CD_CMDS = new Set(['cd', 'chdir', 'pushd', 'set-location', 'sl']);
const SHELL_PREFIX_KEYWORDS = new Set(['if', 'then', 'elif', 'else', 'do', 'time', '!', 'exec', 'command', 'builtin', 'nohup', 'env']);
const SHELL_NOOP_KEYWORDS = new Set(['fi', 'done', 'esac']);

const GIT_VALUE_GLOBAL_FLAGS = new Set(['-c', '-C', '--git-dir', '--work-tree', '--namespace', '--config-env', '--super-prefix', '--exec-path']);
const GIT_MUTATING_SUBCMDS = new Set([
  'checkout', 'restore', 'reset', 'clean', 'apply', 'rm', 'mv', 'switch', 'merge',
  'rebase', 'cherry-pick', 'stash', 'am', 'pull', 'revert', 'commit', 'init', 'clone',
]);

const STATE_REF_RE = /(?:^|[/\\~:$%{(\s"'])(?:\.accept-paper-swarm|\.antigravity-swarms|SWARM_STATE_ROOT|PLUGIN_DATA)(?:$|[/\\}\s"'])/i;
const CONTROL_PLANE_REF_RE = /(?:^|[/\\.\s"'])(\.codex|\.claude|\.gemini|\.cursor|\.opencode|\.github[/\\]hooks)(?:$|[/\\\s"'])/i;
const PATCH_HEADER_RE = /^\*\*\*\s+(Add|Update|Delete)\s+File:/im;

const NODE_WRITE_API_RE = /\b(?:writeFile(?:Sync)?|appendFile(?:Sync)?|createWriteStream|rm(?:Sync)?|unlink(?:Sync)?|rename(?:Sync)?|copyFile(?:Sync)?|cp(?:Sync)?|truncate(?:Sync)?|chmod(?:Sync)?|chown(?:Sync)?|symlink(?:Sync)?|link(?:Sync)?|mkdir(?:Sync)?|open(?:Sync)?|writeSync|writevSync|ftruncate(?:Sync)?)\b|\bchild_process\b|\bexec(?:File)?(?:Sync)?\b|\bspawn(?:Sync)?\b/;
const NODE_DYNAMIC_RISK_RE = /\b(?:child_process|execSync|execFileSync|spawnSync|eval|Function|vm|worker_threads|Reflect)\b|\bprocess\.(?:binding|dlopen|mainModule|getBuiltinModule)\b|\bimport\s*\(|\b(?:Buffer\.from|atob|String\.fromCharCode)\b|\]\s*\(|\bfs\s*\[|\brequire\s*\(\s*(?!['"][a-zA-Z0-9_.:/@-]+['"]\s*\))/;
const NODE_FS_COMPUTED_PROP_RE = /['"](?:node:)?fs(?:\/promises)?['"]/;
const PYTHON_WRITE_API_RE = /\b(?:write_text|write_bytes|unlink|rmtree|remove|rename|replace|symlink_to|symlink|hardlink_to|chmod|chown|truncate|to_csv|to_json|to_excel|savefig|urlretrieve)\b|\bshutil\.(?:copy\w*|move|rmtree)\b|\bos\.(?:remove|unlink|rename|replace|symlink|link|chmod|system|popen|open)\b|\bsubprocess\b|\bopen\s*\(/;
const PYTHON_DYNAMIC_RISK_RE = /\b(?:subprocess|os\.system|os\.popen|eval|exec|compile|__import__|importlib|getattr|setattr|delattr|base64|codecs|ctypes|pty|__builtins__|builtins)\b|\b(?:globals|locals|vars|chr)\s*\(|\bbytes\.fromhex\b/;
const PS_NET_WRITE_RE = /\[(?:System\.)?IO\.(?:File|Directory)\]\s*::\s*(?:Write\w+|Append\w+|Create\w*|Delete|Move|Copy|Replace)\b/i;
const PS_NET_STREAM_RE = /\b(?:System\.IO\.|IO\.)?(?:StreamWriter|FileStream|BinaryWriter|FileInfo|DirectoryInfo)\b/i;

function deny(slug, reason) {
  return { allowed: false, reason: `[${slug}-shell-guard] ${reason}` };
}

/** Properly checks whether `s[idx]` is escaped by counting consecutive preceding backslashes (BLOCKING-01). */
function isEscaped(s, idx) {
  let backslashes = 0;
  for (let k = idx - 1; k >= 0 && s[k] === '\\'; k--) backslashes++;
  return backslashes % 2 === 1;
}

function cmdBaseName(raw) {
  const s = stripQuotes(String(raw || '').trim());
  if (!s) return '';
  const norm = s.replace(/\\/g, '/');
  const base = norm.slice(norm.lastIndexOf('/') + 1).toLowerCase();
  return base.endsWith('.exe') || base.endsWith('.cmd') || base.endsWith('.bat') ? base.replace(/\.(exe|cmd|bat)$/, '') : base;
}

function stripQuotes(s) {
  const t = String(s || '').trim();
  if (t.length >= 2 && ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'")))) {
    return t.slice(1, -1);
  }
  return t;
}

function expandHome(rawPath) {
  const s = String(rawPath || '').trim();
  if (s === '~') return homeDir();
  if (s.startsWith('~/') || s.startsWith('~\\')) return path.join(homeDir(), s.slice(2));
  return s;
}

function isUnderNormDir(normFile, normDir) {
  return Boolean(normDir) && (normFile === normDir || normFile.startsWith(normDir + '/'));
}

function hasDynamicShellVar(raw) {
  return /\$\{?[A-Za-z_][A-Za-z0-9_:]*}?|`|\$\(|%[A-Za-z_][A-Za-z0-9_]*%/.test(String(raw || ''));
}

/** Detects unquoted PowerShell backtick escapes (e.g. `Set-\`Content`) outside single quotes. */
function hasUnquotedBacktick(text) {
  const s = String(text || '');
  let inSingle = false;
  let inDouble = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === "'" && !inDouble) {
      inSingle = !inSingle;
      continue;
    }
    if (ch === '"' && !inSingle && !isEscaped(s, i)) {
      inDouble = !inDouble;
      continue;
    }
    if (!inSingle && !inDouble && ch === '`') return true;
  }
  return false;
}

// ---------------------------------------------------------------------------------------------
// Shell segmentation & tokenization (quote-aware, backslash-count safe, Windows + POSIX safe)
// ---------------------------------------------------------------------------------------------

/**
 * Strips heredoc bodies out of command text (returning `{ stripped, heredocs }`) and tags each header line
 * with a unique sentinel comment index so heredocs bind cleanly to their segment's `effectiveCwd`.
 */
function extractHeredocs(command) {
  const lines = String(command || '').replace(/\r\n/g, '\n').split('\n');
  const outLines = [];
  const heredocs = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    // Match `<<EOF`, `<<'EOF'`, `<<"EOF"`, `<<-EOF` (exclude `<<<` here-string)
    const m = /(?:^|[^<])<<(-?)\s*(?:'([A-Za-z0-9_.-]+)'|"([A-Za-z0-9_.-]+)"|([A-Za-z0-9_.-]+))(?!<)/.exec(line);
    if (!m) {
      outLines.push(line);
      continue;
    }
    const delim = m[2] || m[3] || m[4];
    const stripTabs = m[1] === '-';
    const bodyLines = [];
    while (i + 1 < lines.length) {
      i += 1;
      const next = stripTabs ? lines[i].replace(/^\t+/, '') : lines[i];
      if (next.trim() === delim) break;
      bodyLines.push(lines[i]);
    }
    const id = heredocs.length;
    heredocs.push({ id, headerLine: line, delim, body: bodyLines.join('\n') });
    // Replace the `<<DELIM` marker with a parseable internal tag so the segment keeps its heredoc binding
    outLines.push(line.replace(m[0], `${m[0][0] === '<' ? '' : m[0][0]} __APS_HEREDOC_${id}__`));
  }
  return { stripped: outLines.join('\n'), heredocs };
}

/** Extracts `$(...)` and paired backtick `` `...` `` command substitutions (outside single quotes). */
function extractCommandSubstitutions(text) {
  const subs = [];
  const s = String(text || '');
  let inSingle = false;
  let inDouble = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === "'" && !inDouble) {
      inSingle = !inSingle;
      continue;
    }
    if (ch === '"' && !inSingle && !isEscaped(s, i)) {
      inDouble = !inDouble;
      continue;
    }
    if (inSingle) continue;
    if (ch === '$' && s[i + 1] === '(' && !isEscaped(s, i)) {
      let depth = 1;
      let j = i + 2;
      let subSingle = false;
      let subDouble = false;
      while (j < s.length && depth > 0) {
        const c = s[j];
        if (c === "'" && !subDouble) subSingle = !subSingle;
        else if (c === '"' && !subSingle && !isEscaped(s, j)) subDouble = !subDouble;
        else if (!subSingle && !subDouble) {
          if (c === '(') depth++;
          else if (c === ')') depth--;
        }
        j++;
      }
      if (depth === 0) {
        const inner = s.slice(i + 2, j - 1).trim();
        if (inner) subs.push(inner);
        i = j - 1;
      }
    } else if (ch === '`' && !isEscaped(s, i)) {
      let j = i + 1;
      while (j < s.length && !(s[j] === '`' && !isEscaped(s, j))) j++;
      if (j < s.length) {
        const inner = s.slice(i + 1, j).trim();
        if (inner) subs.push(inner);
        i = j;
      }
    }
  }
  return subs;
}

/** Splits a shell string on unquoted `;`, `&&`, `||`, `|`, `\n` into `{ text, prevOp }`. */
function splitShellSegments(text) {
  const segments = [];
  const s = String(text || '');
  let cur = '';
  let prevOp = '';
  let inSingle = false;
  let inDouble = false;
  let parenDepth = 0;
  let braceDepth = 0;

  const flush = (op) => {
    const t = cur.trim();
    if (t) segments.push({ text: t, prevOp });
    cur = '';
    prevOp = op;
  };

  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    const next = s[i + 1] || '';

    if (ch === "'" && !inDouble) {
      inSingle = !inSingle;
      cur += ch;
      continue;
    }
    if (ch === '"' && !inSingle && !isEscaped(s, i)) {
      inDouble = !inDouble;
      cur += ch;
      continue;
    }
    if (inSingle || inDouble) {
      cur += ch;
      continue;
    }
    if (ch === '(') {
      parenDepth++;
      cur += ch;
      continue;
    }
    if (ch === ')' && parenDepth > 0) {
      parenDepth--;
      cur += ch;
      continue;
    }
    // Keep `{ ...; }` / PowerShell `&{...}` brace groups together when `{` begins a command group (not `foo{a,b}`)
    if (ch === '{' && (cur.trim() === '' || /[\s&.(]$/.test(cur))) {
      braceDepth++;
      cur += ch;
      continue;
    }
    if (ch === '}' && braceDepth > 0) {
      braceDepth--;
      cur += ch;
      continue;
    }
    if (parenDepth > 0 || braceDepth > 0) {
      cur += ch;
      continue;
    }
    // Line continuation `\` at EOL
    if (ch === '\\' && next === '\n') {
      i++;
      cur += ' ';
      continue;
    }
    if (ch === '#' && (cur.length === 0 || /\s$/.test(cur))) {
      while (i < s.length && s[i] !== '\n') i++;
      if (i < s.length && s[i] === '\n') flush('\n');
      continue;
    }
    if (ch === ';' || ch === '\n') {
      flush(ch);
      continue;
    }
    if (ch === '&' && next === '&') {
      flush('&&');
      i++;
      continue;
    }
    if (ch === '|' && next === '|') {
      flush('||');
      i++;
      continue;
    }
    if (ch === '|' && prevNonSpaceChar(cur) !== '>') {
      flush('|');
      continue;
    }
    cur += ch;
  }
  flush('');
  return segments;
}

function prevNonSpaceChar(s) {
  for (let i = s.length - 1; i >= 0; i--) {
    if (!/\s/.test(s[i])) return s[i];
  }
  return '';
}

/** Tokenizes a single shell segment while handling escaped backslashes (`\\"`) AND preserving Windows paths (`C:\foo\bar`). */
function tokenizeSegment(seg) {
  const tokens = [];
  const s = String(seg || '');
  let cur = '';
  let inSingle = false;
  let inDouble = false;
  let hasToken = false;

  const push = () => {
    if (hasToken || cur.length > 0) {
      tokens.push(cur);
      cur = '';
      hasToken = false;
    }
  };

  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    const next = s[i + 1] || '';

    if (inSingle) {
      if (ch === "'" && next === "'") {
        cur += "'";
        i++;
      } else if (ch === "'") {
        inSingle = false;
      } else {
        cur += ch;
      }
      continue;
    }
    if (inDouble) {
      if (ch === '\\' && (next === '\\' || next === '"' || next === '$' || next === '`')) {
        cur += next;
        i++;
      } else if (ch === '"') {
        inDouble = false;
      } else {
        cur += ch;
      }
      continue;
    }
    if (ch === "'") {
      inSingle = true;
      hasToken = true;
      continue;
    }
    if (ch === '"') {
      inDouble = true;
      hasToken = true;
      continue;
    }
    if (/\s/.test(ch)) {
      push();
      continue;
    }
    // Only treat backslash as escape before whitespace or POSIX shell metachars (preserve C:\foo\bar)
    if (ch === '\\' && /[\s"'`$|;&<>()]/.test(next)) {
      cur += next;
      hasToken = true;
      i++;
      continue;
    }
    cur += ch;
    hasToken = true;
  }
  push();
  return tokens;
}

/**
 * Extracts unquoted output redirections (`>`, `>>`, `1>`, `2>`, `&>`, `*>`, `>|`, `<>`), input redirections (`<`),
 * and here-strings (`<<<`). Never skips `->` or `=>` (BLOCKING-01).
 */
function parseRedirections(seg) {
  const s = String(seg || '');
  const targets = [];
  const inputTargets = [];
  const hereStringValues = [];
  let hasAnyRedirect = false;
  let hasInputRedirect = false;
  let hasHereString = false;
  let cleaned = '';
  let inSingle = false;
  let inDouble = false;

  const readRedirectToken = (startIdx) => {
    let j = startIdx;
    while (j < s.length && /\s/.test(s[j])) j++;
    let tok = '';
    if (s[j] === '"' || s[j] === "'") {
      const q = s[j++];
      while (j < s.length) {
        if (q === '"' && s[j] === '\\' && (s[j + 1] === '\\' || s[j + 1] === '"')) {
          tok += s[j + 1];
          j += 2;
          continue;
        }
        if (s[j] === q) {
          j++;
          break;
        }
        tok += s[j++];
      }
    } else {
      while (j < s.length && !/[\s;|&<>]/.test(s[j])) {
        tok += s[j++];
      }
    }
    return { tok, nextIdx: j };
  };

  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === "'" && !inDouble) {
      inSingle = !inSingle;
      cleaned += ch;
      continue;
    }
    if (ch === '"' && !inSingle && !isEscaped(s, i)) {
      inDouble = !inDouble;
      cleaned += ch;
      continue;
    }
    if (inSingle || inDouble) {
      cleaned += ch;
      continue;
    }

    // Handle `<` (input redirection), `<>` (read/write), `<<<` (here-string), ignore `<<` (heredoc)
    if (ch === '<') {
      if (s[i + 1] === '<' && s[i + 2] === '<') {
        hasHereString = true;
        const { tok, nextIdx } = readRedirectToken(i + 3);
        hereStringValues.push(tok);
        i = nextIdx - 1;
        continue;
      }
      if (s[i + 1] === '<') {
        cleaned += '<<';
        i++;
        continue;
      }
      if (s[i + 1] === '>') {
        hasAnyRedirect = true;
        hasInputRedirect = true;
        const { tok, nextIdx } = readRedirectToken(i + 2);
        targets.push(tok);
        inputTargets.push(tok);
        i = nextIdx - 1;
        continue;
      }
      // Single `<` input redirection (strip optional fd digit `0<`)
      if (cleaned.length > 0 && /[0-9]$/.test(cleaned) && (cleaned.length === 1 || /\s/.test(cleaned[cleaned.length - 2]))) {
        cleaned = cleaned.slice(0, -1);
      }
      hasInputRedirect = true;
      const { tok, nextIdx } = readRedirectToken(i + 1);
      inputTargets.push(tok);
      i = nextIdx - 1;
      continue;
    }

    // Detect `>`, `>>`, `>|` (optionally preceded by fd `0`-`9`, `&`, `*`); NEVER skip `->` or `=>`
    if (ch === '>') {
      if (cleaned.length > 0 && /[0-9&*]$/.test(cleaned) && (cleaned.length === 1 || /\s/.test(cleaned[cleaned.length - 2]))) {
        cleaned = cleaned.slice(0, -1);
      }
      let j = i + 1;
      if (s[j] === '>' || s[j] === '|') j++;
      // fd duplication (`2>&1` / `>&2`)
      if (s[j] === '&' && /\d/.test(s[j + 1] || '')) {
        i = j + 1;
        continue;
      }
      hasAnyRedirect = true;
      const { tok, nextIdx } = readRedirectToken(j);
      targets.push(tok);
      i = nextIdx - 1;
      continue;
    }

    cleaned += ch;
  }

  const nonNullTargets = targets.filter((t) => !NULL_DEVICES_RE.test(t.trim()));
  const nonNullInputs = inputTargets.filter((t) => !NULL_DEVICES_RE.test(t.trim()));
  return {
    targets: nonNullTargets,
    inputTargets: nonNullInputs,
    hereStringValues,
    hasAnyRedirect,
    hasInputRedirect,
    hasHereString,
    hasNonNullRedirect: nonNullTargets.length > 0,
    cleanedSegment: cleaned.trim(),
  };
}

// ---------------------------------------------------------------------------------------------
// Target path evaluators (shared directory-target & glob boundary)
// ---------------------------------------------------------------------------------------------

function makeContext({ role, baseRole, identityKind, cwd, host, slug, stateDir }) {
  const effBase = baseRole || (role ? baseShardRole(role) : '');
  const isWorker = identityKind === 'worker' && Boolean(role);
  const resolvedCwd = path.resolve(cwd || process.cwd());
  const stateRootsNorm = [...new Set([
    normalizePosix(stateDir || neutralStateRoot()).replace(/\/+$/, ''),
    normalizePosix(stateRoot()).replace(/\/+$/, ''),
    normalizePosix(path.join(homeDir(), '.accept-paper-swarm', 'state', slug)).replace(/\/+$/, ''),
    normalizePosix(path.join(homeDir(), '.accept-paper-swarm', 'state')).replace(/\/+$/, ''),
    normalizePosix(path.join(homeDir(), '.antigravity-swarms', slug)).replace(/\/+$/, ''),
  ].filter(Boolean))];
  return { role, baseRole: effBase, identityKind, cwd: resolvedCwd, host, slug, stateDir, isWorker, stateRootsNorm };
}

function checkControlPlaneOrStateString(rawTarget, ctx, isAbs = false) {
  const raw = String(rawTarget || '').trim();
  if (!raw) return null;
  if (!isAbs && STATE_REF_RE.test(raw)) {
    return deny(ctx.slug, `Zero-Trust TCB Guard: shell command cannot mutate plugin state path "${raw}".`);
  }
  const expanded = expandHome(raw);
  const norm = normalizePosix(expanded, ctx.cwd);
  if (ctx.stateRootsNorm.some((sr) => isUnderNormDir(norm, sr))) {
    return deny(ctx.slug, `Zero-Trust TCB Guard: shell command cannot mutate plugin control-plane state "${raw}".`);
  }
  const rel = path.relative(ctx.cwd, path.resolve(ctx.cwd, expanded)).split(path.sep).join('/');
  if (rel && !rel.startsWith('..') && !path.isAbsolute(rel)) {
    if (CONTROL_PLANE_GLOBS.some((g) => relGlobToRegExp(g).test(rel)) || relGlobToRegExp(`.${ctx.slug}/**`).test(rel)) {
      return deny(ctx.slug, `Invariant I (Control-Plane TCB Guard): shell command cannot modify control-plane path "${raw}".`);
    }
  }
  if (!isAbs && CONTROL_PLANE_REF_RE.test(raw)) {
    return deny(ctx.slug, `Invariant I (Control-Plane TCB Guard): shell command cannot modify control-plane path "${raw}".`);
  }
  return null;
}

function isExistingNonSymlinkDir(absPath) {
  try {
    const st = fs.lstatSync(absPath);
    return !st.isSymbolicLink() && st.isDirectory();
  } catch {
    return false;
  }
}

/** Returns the directory strictly before the first path segment containing a glob metacharacter. */
function dirBeforeFirstGlobSegment(rawGlob) {
  const segs = String(rawGlob || '').replace(/\\/g, '/').split('/');
  const safe = [];
  for (const seg of segs) {
    if (/[*?[\]{}]/.test(seg)) break;
    safe.push(seg);
  }
  return safe.join('/');
}

function evaluateWriteTarget(rawTarget, ctx, effectiveCwd = ctx.cwd, { isDir = false } = {}) {
  const cleaned = stripQuotes(String(rawTarget || '').trim());
  if (!cleaned) {
    return deny(ctx.slug, 'Blocked shell write with empty/unparseable target path (fail closed).');
  }
  if (NULL_DEVICES_RE.test(cleaned)) return { allowed: true };

  // Dynamic/variable targets: fail closed
  const cpRaw = checkControlPlaneOrStateString(cleaned, ctx, false);
  if (cpRaw) return cpRaw;
  if (hasDynamicShellVar(cleaned)) {
    return deny(ctx.slug, `Blocked shell write to dynamic/variable target "${cleaned}" while guard is active (fail closed).`);
  }

  // Bracket/brace globs (`input[s]/...`, `ieee.cl[s]`, `foo.{cls,tex}`): always fail closed (BLOCKING-03)
  if (/[\[\]{}]/.test(cleaned)) {
    return deny(ctx.slug, `Blocked bracket/brace glob shell mutation "${cleaned}" while guard is active (fail closed).`);
  }

  const normWs = normalizePosix(ctx.cwd, ctx.cwd).replace(/\/+$/, '');
  const checkBaseGuards = (absPath) => {
    const cpCheck = checkControlPlaneOrStateString(absPath, ctx, true);
    if (cpCheck) return cpCheck;
    const normAbs = normalizePosix(absPath, ctx.cwd).replace(/\/+$/, '');
    if (normAbs === normWs || normAbs === `${normWs}/work`) {
      return deny(ctx.slug, `Blocked shell mutation targeting workspace/work root "${cleaned}".`);
    }
    return null;
  };

  const probePaths = [];
  if (/[*?]/.test(cleaned)) {
    const safePrefix = dirBeforeFirstGlobSegment(cleaned);
    if (!safePrefix || safePrefix === '.' || safePrefix === '..') {
      return deny(ctx.slug, `Blocked broad wildcard shell mutation "${cleaned}" while guard is active (fail closed).`);
    }
    const absBase = path.resolve(effectiveCwd, expandHome(safePrefix));
    const baseErr = checkBaseGuards(absBase);
    if (baseErr) return baseErr;
    probePaths.push(path.join(absBase, '__wildcard_probe__'));
    // If the trailing filename glob can match protected extensions (.cls/.sty/.bst/.bib), probe them too
    const baseGlob = cleaned.replace(/\\/g, '/').split('/').pop() || '';
    if (baseGlob && /[*?]/.test(baseGlob)) {
      const re = relGlobToRegExp(baseGlob);
      for (const sensitive of ['probe.cls', 'probe.sty', 'probe.bst', 'probe.bib']) {
        if (re.test(sensitive)) probePaths.push(path.join(absBase, sensitive));
      }
    }
  } else {
    const expanded = expandHome(cleaned);
    const absTarget = path.resolve(effectiveCwd, expanded);
    const baseErr = checkBaseGuards(absTarget);
    if (baseErr) return baseErr;
    const treatAsDir = isDir || /[/\\]$/.test(cleaned) || isExistingNonSymlinkDir(absTarget);
    probePaths.push(treatAsDir ? path.join(absTarget, '__dir_probe__') : absTarget);
  }

  for (const probeAbs of probePaths) {
    const probeCp = checkControlPlaneOrStateString(probeAbs, ctx, true);
    if (probeCp) return probeCp;
    const decision = ctx.isWorker
      ? evaluateWorkerWrite({ role: ctx.role, filePath: probeAbs, cwd: ctx.cwd, op: 'write', slug: ctx.slug })
      : evaluateRoleAgnosticWrite({ filePath: probeAbs, cwd: ctx.cwd, slug: ctx.slug });
    if (decision && !decision.allowed) return decision;
  }
  return { allowed: true };
}

function evaluateReadTargetForDeai(rawTarget, ctx, effectiveCwd = ctx.cwd, op = 'read') {
  const cleaned = stripQuotes(String(rawTarget || '').trim());
  if (!cleaned) {
    return deny(ctx.slug, `Invariant IV (Blind De-AI Shell Guard): "@${ctx.role}" must specify an explicit allowed path.`);
  }
  if (hasDynamicShellVar(cleaned)) {
    return deny(ctx.slug, `Invariant IV (Blind De-AI Shell Guard): "@${ctx.role}" cannot read dynamic/variable path "${cleaned}".`);
  }
  // Reject bracket/brace glob bypasses (`work/0[8]-reviews/...`) (BLOCKING-03)
  if (/[\[\]{}]/.test(cleaned)) {
    return deny(ctx.slug, `Invariant IV (Blind De-AI Shell Guard): "@${ctx.role}" cannot use bracket/brace globs ("${cleaned}").`);
  }
  if (/[*?]/.test(cleaned)) {
    const safePrefix = dirBeforeFirstGlobSegment(cleaned);
    if (!safePrefix || safePrefix === '.' || safePrefix === '..') {
      return deny(ctx.slug, `Invariant IV (Blind De-AI Shell Guard): "@${ctx.role}" cannot expand broad wildcard "${cleaned}".`);
    }
    const absParent = path.resolve(effectiveCwd, expandHome(safePrefix));
    const d = evaluateWorkerWrite({ role: ctx.role, filePath: absParent, cwd: ctx.cwd, op: 'search', slug: ctx.slug });
    if (d && !d.allowed) return d;
    return { allowed: true };
  }
  const absTarget = path.resolve(effectiveCwd, expandHome(cleaned));
  // Promote directory targets (existing dir, trailing slash, or extensionless bare dir name like
  // `work`, `work/06-drafts`, `work/08-reviews`) to `search` so broad ancestor dirs & forbidden
  // subtrees are blocked even before directory creation (BLOCKING-R2-03).
  const baseName = path.basename(cleaned.replace(/[\\/]+$/, ''));
  const looksLikeBareDir = !baseName || !path.extname(baseName) || baseName === '.' || baseName === '..';
  const effectiveOp =
    op === 'search' || /[/\\]$/.test(cleaned) || isExistingNonSymlinkDir(absTarget) || looksLikeBareDir
      ? 'search'
      : op;
  const d = evaluateWorkerWrite({ role: ctx.role, filePath: absTarget, cwd: ctx.cwd, op: effectiveOp, slug: ctx.slug });
  if (d && !d.allowed) return d;
  return { allowed: true };
}

// ---------------------------------------------------------------------------------------------
// CLI classifier (`paper-tools-cli.mjs`, `aps-runtime-cli.mjs`, `swarm-lock-cli.mjs`, BLOCKING-02)
// ---------------------------------------------------------------------------------------------

const RUNTIME_BOOLEAN_FLAGS = new Set([
  'all', 'allow-same-session', 'asking-question', 'auto', 'backup-work', 'clear', 'dry-run',
  'force', 'global', 'ignore-snooze', 'json', 'no-backup', 'none', 'overwrite', 'pin-node',
  'revert', 'revert-soft', 'set-default', 'skip-doctor', 'strict', 'with-retro',
]);

function parseRuntimeCliArgs(argv = []) {
  const out = Object.create(null), positionals = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (typeof a !== 'string') continue;
    if (!a.startsWith('--')) { positionals.push(a); continue; }
    const eqIdx = a.indexOf('=');
    if (eqIdx > 2) { const k = a.slice(2, eqIdx); if (k && !FORBIDDEN_OBJECT_KEYS.has(k)) out[k] = a.slice(eqIdx + 1); continue; }
    const k = a.slice(2), next = argv[i + 1], hasValue = typeof next === 'string' && !next.startsWith('--');
    if (!k || FORBIDDEN_OBJECT_KEYS.has(k)) { if (hasValue) i++; continue; }
    if (RUNTIME_BOOLEAN_FLAGS.has(k)) {
      if (hasValue && (/^(?:true|false)$/i.test(next) || (k === 'asking-question' && (next === '1' || next === '0')))) { out[k] = next.toLowerCase(); i++; }
      else out[k] = true;
    } else if (hasValue) { out[k] = next; i++; } else out[k] = true;
  }
  Object.defineProperty(out, '_', { value: positionals, enumerable: false });
  return out;
}

function inspectNodeCliInvocation(tokens) {
  if (tokens.length < 2) return null;
  const exe = cmdBaseName(tokens[0]);
  if (exe !== 'node') return null;
  for (let i = 1; i < tokens.length; i++) {
    const t = tokens[i];
    // Strict allowlist before script path: reject `-e`, `--eval=...`, `-r`, `--import=...`, `--loader=...`, etc.
    if (t.startsWith('-')) {
      if (BENIGN_NODE_PRE_FLAGS.has(t.toLowerCase())) continue;
      return null;
    }
    const normScript = stripQuotes(t).replace(/\\/g, '/').toLowerCase();
    const rest = tokens.slice(i + 1);
    const isRuntime = normScript === 'aps-runtime-cli.mjs' || normScript.endsWith('/aps-runtime-cli.mjs');
    const parsed = isRuntime ? parseRuntimeCliArgs(rest) : parseSafeFlags(rest);
    const subcmd = String(parsed._[0] || '').trim().toLowerCase();
    const sub2 = String(parsed._[1] || '').trim().toLowerCase();
    if (normScript === 'paper-tools-cli.mjs' || normScript.endsWith('/paper-tools-cli.mjs')) {
      return { kind: 'paper-tools', scriptIdx: i, subcmd, sub2, subaction: sub2, args: rest, parsed, flags: parsed };
    }
    if (isRuntime) {
      return { kind: 'aps-runtime', scriptIdx: i, subcmd, sub2, subaction: sub2, args: rest, parsed, flags: parsed };
    }
    if (normScript === 'swarm-lock-cli.mjs' || normScript.endsWith('/swarm-lock-cli.mjs')) {
      return { kind: 'swarm-lock', scriptIdx: i, subcmd, sub2, subaction: sub2, args: rest, parsed, flags: parsed };
    }
    return null;
  }
  return null;
}

const KNOWN_NON_UPDATE_RUNTIME_CMDS = new Set([
  'board', 'role-gate', 'host-info', 'doctor', 'run', 'workspace-hooks',
  'style', 'diagnose', 'retro', 'guide', 'snapshot', 'ownership-audit',
  'register-session', 'unregister-session',
]);
const KNOWN_NON_GUIDE_RUNTIME_CMDS = new Set([
  'board', 'role-gate', 'host-info', 'doctor', 'run', 'workspace-hooks', 'style', 'diagnose', 'retro', 'update', 'snapshot', 'ownership-audit', 'register-session', 'unregister-session',
]);

function touchesUpdateCli(cli) {
  if (!cli || cli.kind !== 'aps-runtime') return false;
  const sub = stripQuotes(String(cli.subcmd || '')).toLowerCase();
  if (sub === 'update') return true;
  if (KNOWN_NON_UPDATE_RUNTIME_CMDS.has(sub)) return false;
  return Array.isArray(cli.args) && cli.args.some((a) => stripQuotes(String(a || '')).toLowerCase() === 'update');
}

function touchesGuideCli(cli) {
  if (!cli || cli.kind !== 'aps-runtime') return false;
  const sub = stripQuotes(String(cli.subcmd || '')).toLowerCase();
  if (sub === 'guide') return true;
  if (KNOWN_NON_GUIDE_RUNTIME_CMDS.has(sub)) return false;
  return Array.isArray(cli.args) && cli.args.some((a) => stripQuotes(String(a || '')).toLowerCase() === 'guide');
}

/** Validates `--cwd` passed to a plugin CLI so it cannot escape workspace or point into read-only/control-plane dirs. */
function validatePluginCliCwd(rawCwd, ctx, effectiveCwd, { exactWorkspace = false } = {}) {
  const cliCwd = rawCwd ? path.resolve(effectiveCwd, expandHome(String(rawCwd))) : effectiveCwd;
  const normCli = normalizePosix(cliCwd, ctx.cwd).replace(/\/+$/, '');
  const normWs = normalizePosix(ctx.cwd, ctx.cwd).replace(/\/+$/, '');
  if (exactWorkspace && normCli !== normWs) {
    return { allowed: false, reason: deny(ctx.slug, `Blocked plugin CLI "--cwd ${rawCwd}": must match workspace root.`).reason };
  }
  if (!isUnderNormDir(normCli, normWs)) {
    return { allowed: false, reason: deny(ctx.slug, `Blocked plugin CLI "--cwd ${rawCwd}" escaping workspace root.`).reason };
  }
  const rel = normCli === normWs ? '' : normCli.slice(normWs.length + 1);
  if (rel) {
    const protectedGlobs = [...USER_READ_ONLY_GLOBS, ...REVISION_TCB_READ_ONLY_GLOBS, ...CONTROL_PLANE_GLOBS, `.${ctx.slug}/**`];
    if (protectedGlobs.some((g) => relGlobToRegExp(g).test(rel))) {
      return { allowed: false, reason: deny(ctx.slug, `Invariant I: plugin CLI "--cwd ${rawCwd}" cannot target a read-only or control-plane directory.`).reason };
    }
  }
  return { allowed: true, cliCwd };
}

/**
 * Extracts flag values supporting `--flag val`, `--flag=val`, PowerShell `-Flag:val`, and optional
 * attached single-letter short flags (e.g. `-ofile`, `-tdir`) when `shortAttached` is provided.
 */
function getFlagValue(args, flagNames, { shortAttached = [] } = {}) {
  const names = new Set(flagNames.map((f) => f.toLowerCase()));
  const shortSet = new Set(shortAttached);
  const values = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (!a.startsWith('-')) continue;
    const sep = a.search(/[=:]/);
    if (sep > 1) {
      const k = a.slice(0, sep).toLowerCase();
      if (names.has(k)) {
        values.push(a.slice(sep + 1));
        continue;
      }
    }
    const low = a.toLowerCase();
    if (names.has(low)) {
      if (i + 1 < args.length && !args[i + 1].startsWith('--')) {
        values.push(args[++i]);
      }
      continue;
    }
    // Attached short flag (e.g. `-oinputs/evil.txt`, `-Pinputs`, `-tinputs`)
    if (shortSet.size > 0 && a.length > 2 && !a.startsWith('--') && shortSet.has(a.slice(0, 2))) {
      values.push(a.slice(2));
    }
  }
  return values;
}

/** Splits PowerShell comma-separated target paths (e.g. `work/.scratch/a.txt,inputs/evil.txt`). */
function expandCommaTargets(values) {
  const out = [];
  for (const v of values) {
    const s = String(v || '');
    if (s.includes(',')) {
      for (const part of s.split(',')) {
        const trimmed = part.trim();
        if (trimmed) out.push(trimmed);
      }
    } else if (s.trim()) {
      out.push(s.trim());
    }
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// Strict allowlist evaluator for `deai-checker` (Invariant IV, BLOCKING-01/02/04)
// ---------------------------------------------------------------------------------------------

function evaluateDeaiShellCommand(command, ctx) {
  if (extractCommandSubstitutions(command).length > 0) {
    return deny(ctx.slug, `Invariant IV (Blind De-AI Shell Guard): command substitution is forbidden for "@${ctx.role}".`);
  }
  if (hasUnquotedBacktick(command)) {
    return deny(ctx.slug, `Invariant IV (Blind De-AI Shell Guard): unquoted backticks are forbidden for "@${ctx.role}".`);
  }
  if (/(?:^|[^<])<</.test(command)) {
    return deny(ctx.slug, `Invariant IV (Blind De-AI Shell Guard): heredocs/here-strings are forbidden for "@${ctx.role}".`);
  }

  const segments = splitShellSegments(command);
  if (segments.length === 0) return { allowed: true };

  let effectiveCwd = ctx.cwd;
  for (let idx = 0; idx < segments.length; idx++) {
    const { text, prevOp } = segments[idx];
    const redir = parseRedirections(text);
    if (redir.hasAnyRedirect || redir.hasInputRedirect || redir.hasHereString) {
      return deny(ctx.slug, `Invariant IV (Blind De-AI Shell Guard): shell redirections (<, >, <<<) are forbidden for "@${ctx.role}".`);
    }
    const tokens = tokenizeSegment(redir.cleanedSegment);
    if (tokens.length === 0) continue;

    // Disallow env-var prefix overrides like `APS_ROLE=coordinator ...` or compound wrappers
    if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(tokens[0]) || tokens[0].startsWith('(') || tokens[0].startsWith('{')) {
      return deny(ctx.slug, `Invariant IV (Blind De-AI Shell Guard): environment overrides and compound wrappers are forbidden for "@${ctx.role}".`);
    }

    const base = cmdBaseName(tokens[0]);

    // 0. Safe pipeline sink (`cat work/06-drafts/sections/a.tex | head -n 50`)
    if (prevOp === '|' && DEAI_PIPE_SINK_CMDS.has(base)) {
      const sinkPaths = extractReadCmdPaths(base, tokens.slice(1));
      for (const p of sinkPaths) {
        const chk = evaluateReadTargetForDeai(p, ctx, effectiveCwd, 'read');
        if (!chk.allowed) return chk;
      }
      continue;
    }

    // Allow `cd <allowedDir>` only within workspace
    if (CD_CMDS.has(base)) {
      const dest = tokens[1] ? stripQuotes(tokens[1]) : '';
      if (!dest || hasDynamicShellVar(dest)) {
        return deny(ctx.slug, `Invariant IV (Blind De-AI Shell Guard): ambiguous directory change "${text}".`);
      }
      const nextCwd = path.resolve(effectiveCwd, expandHome(dest));
      const normNext = normalizePosix(nextCwd, ctx.cwd);
      const normWs = normalizePosix(ctx.cwd, ctx.cwd).replace(/\/+$/, '');
      if (!isUnderNormDir(normNext, normWs)) {
        return deny(ctx.slug, `Invariant IV (Blind De-AI Shell Guard): "@${ctx.role}" cannot cd outside workspace ("${dest}").`);
      }
      effectiveCwd = nextCwd;
      continue;
    }

    // 1. `paper-tools-cli.mjs manuscript-lint` (strictly without forbidden flags; comma-split path checks)
    const cli = inspectNodeCliInvocation(tokens);
    if (cli && cli.kind === 'paper-tools') {
      if (cli.subcmd !== 'manuscript-lint') {
        return deny(ctx.slug, `Invariant IV (Blind De-AI Shell Guard): "@${ctx.role}" may only invoke "paper-tools-cli.mjs manuscript-lint" (blocked "${cli.subcmd || '<none>'}").`);
      }
      const cwdCheck = validatePluginCliCwd(typeof cli.flags.cwd === 'string' ? cli.flags.cwd : '', ctx, effectiveCwd, { exactWorkspace: true });
      if (!cwdCheck.allowed) return { allowed: false, reason: cwdCheck.reason };
      const cliCwd = cwdCheck.cliCwd;

      for (const a of cli.args) {
        if (!a.startsWith('-')) continue;
        const flagName = a.split(/[=:]/)[0].toLowerCase();
        if (DEAI_FORBIDDEN_LINT_FLAGS.has(flagName)) {
          return deny(ctx.slug, `Invariant IV (Blind De-AI Shell Guard): flag "${flagName}" is forbidden for "@${ctx.role}" in manuscript-lint.`);
        }
      }
      const texArgs = expandCommaTargets(getFlagValue(cli.args, ['--tex', '--file', '--input', '--companion-tex']));
      for (const tp of texArgs) {
        const chk = evaluateReadTargetForDeai(tp, ctx, cliCwd, 'read');
        if (!chk.allowed) return chk;
      }
      const texDirArgs = expandCommaTargets(getFlagValue(cli.args, ['--tex-dir']));
      for (const td of texDirArgs) {
        const chk = evaluateReadTargetForDeai(td, ctx, cliCwd, 'search');
        if (!chk.allowed) return chk;
      }
      const extraReadArgs = expandCommaTargets(
        getFlagValue(cli.args, ['--quarantine', '--glossary', '--exemplars-dir', '--venue-profile'])
      );
      for (const ep of extraReadArgs) {
        const chk = evaluateReadTargetForDeai(ep, ctx, cliCwd, 'read');
        if (!chk.allowed) return chk;
      }
      for (const outTarget of getFlagValue(cli.args, ['--out', '--output', '--out-plan', '--summary-report-out', '--split-chapters-out', '--aux-out'])) {
        const chk = evaluateWriteTarget(outTarget, ctx, cliCwd);
        if (!chk.allowed) return chk;
      }
      for (const posArg of cli.flags._.slice(1)) {
        const chk = evaluateReadTargetForDeai(posArg, ctx, cliCwd, 'read');
        if (!chk.allowed) return chk;
      }
      continue;
    }

    // 2. `aps-runtime-cli.mjs board post | board read --for deai-checker | role-gate | style inject | diagnose report`
    if (cli && cli.kind === 'aps-runtime') {
      if (touchesUpdateCli(cli)) {
        const sub = stripQuotes(String(cli.subcmd || '')).toLowerCase();
        const sub2 = stripQuotes(String(cli.sub2 || '')).toLowerCase();
        const uSub = sub === 'update' ? sub2 : sub;
        return deny(
          ctx.slug,
          `Invariant IV (Blind De-AI Shell Guard) [FORBIDDEN_WORKER_SELF_UPDATE_ACTION]: "@${ctx.role}" is forbidden from invoking "aps-runtime-cli.mjs update${uSub ? ` ${uSub}` : ''}".`
        );
      }
      if (touchesGuideCli(cli)) {
        const sub = stripQuotes(String(cli.subcmd || '')).toLowerCase();
        const sub2 = stripQuotes(String(cli.sub2 || '')).toLowerCase();
        const gSub = sub === 'guide' ? sub2 : sub;
        return deny(
          ctx.slug,
          `Invariant IV (Blind De-AI Shell Guard) [FORBIDDEN_WORKER_GUIDE_ACTION]: "@${ctx.role}" is forbidden from invoking "aps-runtime-cli.mjs guide${gSub ? ` ${gSub}` : ''}".`
        );
      }
      const cwdCheck = validatePluginCliCwd(typeof cli.flags.cwd === 'string' ? cli.flags.cwd : '', ctx, effectiveCwd, { exactWorkspace: true });
      if (!cwdCheck.allowed) return { allowed: false, reason: cwdCheck.reason };
      const cliCwd = cwdCheck.cliCwd;

      if (cli.subcmd === 'board' && cli.sub2 === 'post') {
        for (const tf of getFlagValue(cli.args, ['--text-file'])) {
          const chk = evaluateReadTargetForDeai(tf, ctx, cliCwd, 'read');
          if (!chk.allowed) return chk;
        }
        continue;
      }
      if (cli.subcmd === 'board' && cli.sub2 === 'read') {
        const forVals = getFlagValue(cli.args, ['--for']).map((v) => v.trim().toLowerCase().replace(/^@/, ''));
        const okFor = forVals.length > 0 && forVals.every((v) => v === 'deai-checker' || v === String(ctx.role || '').toLowerCase() || baseShardRole(v) === 'deai-checker');
        if (!okFor) {
          return deny(ctx.slug, `Invariant IV (Blind De-AI Shell Guard): "@${ctx.role}" must pass "--for deai-checker" to "aps-runtime-cli.mjs board read" (unfiltered board read is blocked).`);
        }
        continue;
      }
      if (cli.subcmd === 'role-gate') {
        for (const tf of getFlagValue(cli.args, ['--text-file'])) {
          const chk = evaluateReadTargetForDeai(tf, ctx, cliCwd, 'read');
          if (!chk.allowed) return chk;
        }
        continue;
      }
      if (cli.subcmd === 'style' && cli.sub2 === 'inject') {
        const hasScopesFlag =
          Object.hasOwn(cli.flags, 'scopes') || cli.args.some((a) => /^--?scopes(?:$|[=:])/i.test(a));
        if (hasScopesFlag) {
          return deny(
            ctx.slug,
            `Invariant IV (Blind De-AI Shell Guard): flag "--scopes" is forbidden for "@${ctx.role}" in "aps-runtime-cli.mjs style inject".`
          );
        }
        const hasRoleFlag =
          Object.hasOwn(cli.flags, 'role') || cli.args.some((a) => /^--?role(?:$|[=:])/i.test(a));
        if (hasRoleFlag) {
          const roleVals = getFlagValue(cli.args, ['--role', '-role']).map((v) =>
            stripQuotes(v).trim().toLowerCase().replace(/^@+/, '').replace(/^aps[-_]/, '')
          );
          const okRole = typeof cli.flags.role === 'string' && roleVals.length > 0 && roleVals.every((v) => baseShardRole(v) === 'deai-checker');
          if (!okRole) {
            return deny(
              ctx.slug,
              `Invariant IV (Blind De-AI Shell Guard): "@${ctx.role}" may only pass "--role deai-checker" to "aps-runtime-cli.mjs style inject".`
            );
          }
        }
        continue;
      }
      if (cli.subcmd === 'diagnose' && cli.sub2 === 'report') {
        for (const tf of getFlagValue(cli.args, ['--text-file'])) {
          const chk = evaluateReadTargetForDeai(tf, ctx, cliCwd, 'read');
          if (!chk.allowed) return chk;
        }
        continue;
      }
      return deny(
        ctx.slug,
        `Invariant IV (Blind De-AI Shell Guard): "@${ctx.role}" may only run "board post", "board read --for deai-checker", "role-gate", "style inject", or "diagnose report" on aps-runtime-cli.mjs (blocked "${cli.subcmd}${cli.sub2 ? ` ${cli.sub2}` : ''}").`
      );
    }

    // 3. Pure read-only viewing commands (`cat`, `head`, `tail`, `sed -n <range>p`, `nl`, `wc`, `Get-Content`, `ls`, `dir`)
    if (DEAI_READ_CMDS.has(base)) {
      const args = tokens.slice(1);
      if (base === 'sed') {
        const hasQuiet = args.some((a) => a === '-n' || a === '--quiet' || a === '--silent' || /^-[a-zA-Z]*n[a-zA-Z]*$/.test(a));
        const hasInPlace = args.some((a) => a === '-i' || /^-[a-zA-Z]*i/.test(a) || a.startsWith('--in-place'));
        const hasFileScript = args.some((a) => a === '-f' || a.startsWith('-f') || a === '--file' || a.startsWith('--file='));
        if (!hasQuiet || hasInPlace || hasFileScript) {
          return deny(ctx.slug, `Invariant IV (Blind De-AI Shell Guard): only print-only "sed -n '<range>p'" without -i/-f is allowed for "@${ctx.role}".`);
        }
        // Strictly validate every sed expression is print-only (`1,20p`, `5p`, `$p`), blocking `r`/`e`/`w` (BLOCKING-04)
        const sedExprs = extractSedExpressions(args);
        if (sedExprs.length === 0 || sedExprs.some((expr) => !DEAI_SED_PRINT_ONLY_RE.test(expr))) {
          return deny(ctx.slug, `Invariant IV (Blind De-AI Shell Guard): sed expression must be print-only line range (e.g. "1,20p"); r/e/w commands are forbidden for "@${ctx.role}".`);
        }
      }
      const paths = extractReadCmdPaths(base, args);
      if (paths.length === 0) {
        return deny(ctx.slug, `Invariant IV (Blind De-AI Shell Guard): "${base}" requires an explicit allowed path for "@${ctx.role}".`);
      }
      const op = DEAI_LIST_CMDS.has(base) ? 'search' : 'read';
      for (const p of paths) {
        const chk = evaluateReadTargetForDeai(p, ctx, effectiveCwd, op);
        if (!chk.allowed) return chk;
      }
      continue;
    }

    return deny(
      ctx.slug,
      `Invariant IV (Blind De-AI Shell Guard): command "${base || text.slice(0, 40)}" is not in "@${ctx.role}"'s strict allowlist (allowed: manuscript-lint without forbidden flags, aps-runtime-cli board post/read --for deai-checker/role-gate, or read-only cat/head/tail/sed -n <range>p/nl/Get-Content/ls on whitelisted paths).`
    );
  }
  return { allowed: true };
}

function extractSedExpressions(args) {
  const exprs = [];
  let hasExplicit = false;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--') break;
    if (a === '-e' || a === '--expression') {
      hasExplicit = true;
      if (i + 1 < args.length) exprs.push(args[++i]);
      continue;
    }
    if (a.startsWith('--expression=')) {
      hasExplicit = true;
      exprs.push(a.slice('--expression='.length));
      continue;
    }
    if (a.startsWith('-e') && a.length > 2) {
      hasExplicit = true;
      exprs.push(a.slice(2));
      continue;
    }
  }
  if (!hasExplicit) {
    for (let i = 0; i < args.length; i++) {
      const a = args[i];
      if (a === '--') break;
      if (a.startsWith('-')) continue;
      exprs.push(a);
      break;
    }
  }
  return exprs;
}

function extractReadCmdPaths(base, args) {
  const paths = [];
  const valueFlagsByCmd = {
    head: new Set(['-n', '-c', '--lines', '--bytes']),
    tail: new Set(['-n', '-c', '--lines', '--bytes']),
    sed: new Set(['-e', '-f', '--expression', '--file']),
    nl: new Set(['-b', '-d', '-f', '-h', '-i', '-l', '-n', '-s', '-v', '-w']),
    ls: new Set(['-i', '-t', '-w', '--sort', '--time', '--format', '--color', '--ignore']),
    'get-content': new Set(['-totalcount', '-tail', '-first', '-last', '-encoding', '-delimiter', '-readcount']),
    gc: new Set(['-totalcount', '-tail', '-first', '-last', '-encoding', '-delimiter', '-readcount']),
    'get-childitem': new Set(['-filter', '-include', '-exclude', '-depth']),
    gci: new Set(['-filter', '-include', '-exclude', '-depth']),
  };
  const valueFlags = valueFlagsByCmd[base] || new Set();
  const pathFlags = new Set(['-path', '-literalpath', '-pa', '-lp', '-lit']);
  let sedExprConsumed = false;

  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    const low = a.toLowerCase();
    if (a === '--') {
      for (let j = i + 1; j < args.length; j++) paths.push(args[j]);
      break;
    }
    const sep = a.search(/[=:]/);
    if (sep > 1 && a.startsWith('-')) {
      const k = a.slice(0, sep).toLowerCase();
      if (pathFlags.has(k)) {
        paths.push(...expandCommaTargets([a.slice(sep + 1)]));
      } else if (base === 'sed' && (k === '-e' || k === '--expression')) {
        sedExprConsumed = true;
      }
      continue;
    }
    if (pathFlags.has(low)) {
      if (i + 1 < args.length) paths.push(...expandCommaTargets([args[++i]]));
      continue;
    }
    if (base === 'sed' && (low === '-e' || low === '--expression')) {
      sedExprConsumed = true;
      i++;
      continue;
    }
    if (valueFlags.has(low)) {
      i++;
      continue;
    }
    if (a.startsWith('-')) continue;
    if (base === 'sed' && !sedExprConsumed) {
      sedExprConsumed = true;
      continue;
    }
    if (base === 'dir' && /^\/[a-zA-Z0-9:+-]+$/.test(a)) continue;
    paths.push(...expandCommaTargets([a]));
  }
  return paths;
}

// ---------------------------------------------------------------------------------------------
// Inline script write analysis (`node -e`, `python -c`, heredocs)
// ---------------------------------------------------------------------------------------------

function extractStaticCallTargets(code, callNamesRe) {
  const targets = [];
  let sawAmbiguous = false;
  const re = new RegExp(`(?:${callNamesRe.source})\\s*\\(`, 'g');
  let m;
  while ((m = re.exec(code)) !== null) {
    const rest = code.slice(m.index + m[0].length);
    const lit = /^\s*(?:'([^'\\]*)'|"([^"\\]*)")\s*(?:,|\))/.exec(rest);
    if (!lit) {
      sawAmbiguous = true;
      continue;
    }
    const val = lit[1] !== undefined ? lit[1] : lit[2];
    if (!val || /\$\{/.test(val)) {
      sawAmbiguous = true;
      continue;
    }
    targets.push(val);
  }
  return { targets, sawAmbiguous };
}

function inspectInlineNodeScript(code, ctx, effectiveCwd) {
  if (
    NODE_DYNAMIC_RISK_RE.test(code) ||
    (NODE_FS_COMPUTED_PROP_RE.test(code) && /\[\s*(?:['"`]|[a-zA-Z_$])/.test(code))
  ) {
    return deny(ctx.slug, 'Blocked inline Node script with dynamic/process write operations while guard is active (fail closed).');
  }
  if (!NODE_WRITE_API_RE.test(code)) return { allowed: true };
  const writeCallRe = /\b(?:writeFile(?:Sync)?|appendFile(?:Sync)?|createWriteStream|rm(?:Sync)?|unlink(?:Sync)?|rename(?:Sync)?|copyFile(?:Sync)?|cp(?:Sync)?|truncate(?:Sync)?|chmod(?:Sync)?|chown(?:Sync)?|symlink(?:Sync)?|link(?:Sync)?|mkdir(?:Sync)?|open(?:Sync)?)/;
  const { targets, sawAmbiguous } = extractStaticCallTargets(code, writeCallRe);
  const twoArgRe = /\b(?:rename(?:Sync)?|copyFile(?:Sync)?|cp(?:Sync)?|symlink(?:Sync)?|link(?:Sync)?)\s*\(\s*(?:'[^'\\]*'|"[^"\\]*")\s*,\s*(?:'([^'\\]*)'|"([^"\\]*)")/g;
  let m;
  while ((m = twoArgRe.exec(code)) !== null) {
    const dest = m[1] !== undefined ? m[1] : m[2];
    if (dest) targets.push(dest);
  }
  const twoArgAnyRe = /\b(?:rename(?:Sync)?|copyFile(?:Sync)?|cp(?:Sync)?|symlink(?:Sync)?|link(?:Sync)?)\s*\(/g;
  while ((m = twoArgAnyRe.exec(code)) !== null) {
    const rest = code.slice(m.index + m[0].length);
    if (!/^\s*(?:'[^'\\]*'|"[^"\\]*")\s*,\s*(?:'[^'\\]*'|"[^"\\]*")\s*(?:,|\))/.test(rest)) {
      return deny(ctx.slug, 'Blocked inline Node script with ambiguous file-mutation destination (fail closed).');
    }
  }
  if (sawAmbiguous || targets.length === 0) {
    return deny(ctx.slug, 'Blocked inline Node script with file-write API whose target cannot be statically confirmed (fail closed).');
  }
  for (const t of targets) {
    const chk = evaluateWriteTarget(t, ctx, effectiveCwd);
    if (!chk.allowed) return chk;
  }
  return { allowed: true };
}

function isPythonReadOnlyOpenCall(restOfCall) {
  if (/^\s*(?:'[^'\\]*'|"[^"\\]*")\s*\)/.test(restOfCall)) return true;
  if (/^\s*(?:'[^'\\]*'|"[^"\\]*")\s*,\s*(?:mode\s*=\s*)?['"]r[tb]?['"]\s*(?:,|\))/.test(restOfCall)) return true;
  return false;
}

function inspectInlinePythonScript(code, ctx, effectiveCwd) {
  if (PYTHON_DYNAMIC_RISK_RE.test(code)) {
    return deny(ctx.slug, 'Blocked inline Python script with dynamic/subprocess operations while guard is active (fail closed).');
  }
  if (!PYTHON_WRITE_API_RE.test(code)) return { allowed: true };

  const hasNonOpenWrite = /\b(?:write_text|write_bytes|unlink|rmtree|remove|rename|replace|symlink_to|symlink|hardlink_to|chmod|chown|truncate|to_csv|to_json|to_excel|savefig|urlretrieve)\b|\bshutil\.(?:copy\w*|move|rmtree)\b|\bos\.(?:remove|unlink|rename|replace|symlink|link|chmod|open)\b/.test(code);
  const targets = [];
  let sawAmbiguous = false;

  const openRe = /\bopen\s*\(/g;
  let m;
  let hasWriteOpen = false;
  while ((m = openRe.exec(code)) !== null) {
    const rest = code.slice(m.index + m[0].length);
    if (isPythonReadOnlyOpenCall(rest)) continue;
    hasWriteOpen = true;
    const lit = /^\s*(?:[rRuU]?['"]([^'"\\]*)['"])\s*,/.exec(rest);
    if (!lit || !lit[1]) sawAmbiguous = true;
    else targets.push(lit[1]);
  }

  if (!hasNonOpenWrite && !hasWriteOpen) return { allowed: true };

  const pathMethodRe = /\bPath\s*\(\s*(?:[rRuU]?['"]([^'"\\]*)['"])\s*\)\s*\.\s*(?:write_text|write_bytes|unlink|rename|replace|symlink_to|hardlink_to|chmod)\s*\(/g;
  let pathMatchedCount = 0;
  while ((m = pathMethodRe.exec(code)) !== null) {
    pathMatchedCount++;
    if (m[1]) targets.push(m[1]);
  }
  const anyPathMethodRe = /\.\s*(?:write_text|write_bytes|unlink|rename|replace|symlink_to|hardlink_to)\s*\(/g;
  let anyPathMethodCount = 0;
  while (anyPathMethodRe.exec(code) !== null) anyPathMethodCount++;
  if (anyPathMethodCount > pathMatchedCount) sawAmbiguous = true;

  const osShutilRe = /\b(?:os\.(?:remove|unlink|rename|replace|symlink|link|chmod)|shutil\.(?:copy\w*|move|rmtree))/;
  const osRes = extractStaticCallTargets(code, osShutilRe);
  if (osRes.sawAmbiguous) sawAmbiguous = true;
  targets.push(...osRes.targets);
  const pyTwoArgRe = /\b(?:os\.(?:rename|replace|symlink|link)|shutil\.(?:copy\w*|move))\s*\(/g;
  while ((m = pyTwoArgRe.exec(code)) !== null) {
    const rest = code.slice(m.index + m[0].length);
    const two = /^\s*[rRuU]?['"]([^'"\\]*)['"]\s*,\s*[rRuU]?['"]([^'"\\]*)['"]\s*(?:,|\))/.exec(rest);
    if (!two) sawAmbiguous = true;
    else if (two[2]) targets.push(two[2]);
  }

  const exportRe = /\.\s*(?:to_csv|to_json|to_excel|savefig)/;
  const expRes = extractStaticCallTargets(code, exportRe);
  if (expRes.sawAmbiguous) sawAmbiguous = true;
  targets.push(...expRes.targets);

  if (sawAmbiguous || targets.length === 0) {
    return deny(ctx.slug, 'Blocked inline Python script with file-write API whose target cannot be statically confirmed (fail closed).');
  }
  for (const t of targets) {
    const chk = evaluateWriteTarget(t, ctx, effectiveCwd);
    if (!chk.allowed) return chk;
  }
  return { allowed: true };
}

// ---------------------------------------------------------------------------------------------
// General worker & active-run shell evaluator (BLOCKING-01..03)
// ---------------------------------------------------------------------------------------------

function extractNonFlagPositionals(args, valueFlags = new Set(), { shortAttached = [] } = {}) {
  const shortSet = new Set(shortAttached);
  const out = [];
  let afterDash = false;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (!afterDash && a === '--') {
      afterDash = true;
      continue;
    }
    if (!afterDash && a.startsWith('-')) {
      const sep = a.search(/[=:]/);
      if (sep > 1) continue;
      if (shortSet.size > 0 && a.length > 2 && !a.startsWith('--') && shortSet.has(a.slice(0, 2))) continue;
      const low = a.toLowerCase();
      if (valueFlags.has(low)) i++;
      continue;
    }
    if (!afterDash && /^\/[a-zA-Z0-9?:+-]$/.test(a)) continue;
    out.push(a);
  }
  return out;
}

function isAllowedRenderDir(rawDir, ctx, cliCwd) {
  const cleaned = stripQuotes(String(rawDir || '').trim());
  if (!cleaned || hasDynamicShellVar(cleaned) || /[\[\]{}*?]/.test(cleaned)) return false;
  const abs = path.resolve(cliCwd, expandHome(cleaned));
  const norm = normalizePosix(abs, ctx.cwd).replace(/\/+$/, '');
  const normWs = normalizePosix(ctx.cwd, ctx.cwd).replace(/\/+$/, '');
  const allowedNorms = [
    `${normWs}/work/.scratch`,
    `${normWs}/work/01-exemplars/cache`,
    normalizePosix(path.join(ctx.stateDir || neutralStateRoot(), 'scratch')).replace(/\/+$/, ''),
    normalizePosix(path.join(homeDir(), '.accept-paper-swarm', 'state', ctx.slug, 'scratch')).replace(/\/+$/, ''),
    normalizePosix(path.join(homeDir(), '.gemini', 'antigravity', 'brain')).replace(/\/+$/, ''),
  ];
  return allowedNorms.some((dir) => isUnderNormDir(norm, dir));
}

function inspectPaperToolsCli(cli, ctx, effectiveCwd) {
  const cwdCheck = validatePluginCliCwd(typeof cli.flags.cwd === 'string' ? cli.flags.cwd : '', ctx, effectiveCwd);
  if (!cwdCheck.allowed) return { allowed: false, reason: cwdCheck.reason };
  const cliCwd = cwdCheck.cliCwd;

  // Coordinator-only TCB subcommands & contract-sealing/amendment flags blocked for ALL non-coordinator callers
  // (defends against boolean-flag-before-subcommand ordering such as `--require-plan-approval revision-init` too)
  if (cli.subcmd === 'init-workspace' || cli.subcmd === 'revision-init') {
    return deny(ctx.slug, `Control-Plane TCB Guard: non-coordinator agents cannot invoke "paper-tools-cli.mjs ${cli.subcmd}".`);
  }
  const tcbArgHit = cli.args.find((a) => {
    const low = String(a || '').split(/[=:]/)[0].toLowerCase();
    return (
      low === 'init-workspace' ||
      low === 'revision-init' ||
      low === '--amend-contract' ||
      low === '--require-plan-approval' ||
      low === '--seal-contract-from'
    );
  });
  if (tcbArgHit) {
    const label = tcbArgHit.startsWith('-') ? `revision-init (${tcbArgHit.split(/[=:]/)[0]})` : tcbArgHit;
    return deny(ctx.slug, `Control-Plane TCB Guard: non-coordinator agents cannot invoke "paper-tools-cli.mjs ${label}".`);
  }

  // Role-restricted mutating subcommands
  if (cli.subcmd === 'stage-deliverable' && ctx.isWorker && ctx.baseRole !== 'latex-typesetter') {
    return deny(ctx.slug, `Invariant III: only "@latex-typesetter" may invoke "paper-tools-cli.mjs stage-deliverable" (blocked "@${ctx.role}").`);
  }
  if (cli.subcmd === 'bib-canonicalize') {
    const inPlace = Boolean(cli.flags['in-place'] || cli.args.some((a) => a === '--in-place' || a === '-i'));
    if (inPlace) {
      if (ctx.isWorker && ctx.baseRole !== 'lit-researcher') {
        return deny(ctx.slug, `Invariant II (Sole .bib Writer Guard): only "@lit-researcher" may run "bib-canonicalize --in-place" (blocked "@${ctx.role}").`);
      }
      for (const bibPath of getFlagValue(cli.args, ['--bib', '--in', '--input'])) {
        const chk = evaluateWriteTarget(bibPath, ctx, cliCwd);
        if (!chk.allowed) return chk;
      }
    }
  }

  // Validate ALL explicit file-write flags relative to `cliCwd`
  const fileWriteFlags = ['--out', '--output', '--out-plan', '--summary-report-out', '--split-chapters-out', '--aux-out'];
  for (const outTarget of getFlagValue(cli.args, fileWriteFlags)) {
    const chk = evaluateWriteTarget(outTarget, ctx, cliCwd);
    if (!chk.allowed) return chk;
  }

  // Validate ALL explicit directory-write flags relative to `cliCwd`
  const dirWriteFlags = ['--cache-dir', '--marked-dir', '--paper-output-root'];
  for (const outDir of getFlagValue(cli.args, dirWriteFlags)) {
    const chk = evaluateWriteTarget(outDir, ctx, cliCwd, { isDir: true });
    if (!chk.allowed) return chk;
  }
  for (const outDir of getFlagValue(cli.args, ['--out-dir'])) {
    if (cli.subcmd === 'pdf-render-pages' && isAllowedRenderDir(outDir, ctx, cliCwd)) continue;
    const chk = evaluateWriteTarget(outDir, ctx, cliCwd, { isDir: true });
    if (!chk.allowed) return chk;
  }
  return { allowed: true };
}

function inspectApsRuntimeCli(cli, ctx, effectiveCwd) {
  if (touchesUpdateCli(cli)) {
    const sub = stripQuotes(String(cli.subcmd || '')).toLowerCase();
    const sub2 = stripQuotes(String(cli.sub2 || '')).toLowerCase();
    const isSafeReadOnly =
      sub === 'update' &&
      (sub2 === 'check' || sub2 === 'handoff-status') &&
      !cli.args.some((a) => /^(?:upgrade|snooze|handoff-consume)$/i.test(stripQuotes(String(a || ''))));
    if (!isSafeReadOnly) {
      const uSub = sub === 'update' ? sub2 : sub;
      return deny(
        ctx.slug,
        `Control-Plane TCB Guard [FORBIDDEN_WORKER_SELF_UPDATE_ACTION]: non-coordinator agents cannot invoke "aps-runtime-cli.mjs update${uSub ? ` ${uSub}` : ''}".`
      );
    }
  }
  if (touchesGuideCli(cli)) {
    const sub = stripQuotes(String(cli.subcmd || '')).toLowerCase();
    const sub2 = stripQuotes(String(cli.sub2 || '')).toLowerCase();
    const isSafeReadOnly =
      sub === 'guide' && (sub2 === 'intake' || sub2 === 'next') && !cli.args.some((a) => stripQuotes(String(a || '')).toLowerCase() === 'init-folders');
    if (!isSafeReadOnly) {
      const gSub = sub === 'guide' ? sub2 : sub;
      return deny(ctx.slug, `Control-Plane TCB Guard [FORBIDDEN_WORKER_GUIDE_ACTION]: non-coordinator agents cannot invoke "aps-runtime-cli.mjs guide${gSub ? ` ${gSub}` : ''}".`);
    }
  }
  const cwdCheck = validatePluginCliCwd(typeof cli.flags.cwd === 'string' ? cli.flags.cwd : '', ctx, effectiveCwd);
  if (!cwdCheck.allowed) return { allowed: false, reason: cwdCheck.reason };
  if (touchesUpdateCli(cli) || touchesGuideCli(cli)) return { allowed: true };

  // Strict subcommand allowlist for ALL non-coordinator actors (worker, other-agent, active-run unknown)
  if (cli.subcmd === 'board' && (cli.sub2 === 'post' || cli.sub2 === 'read')) return { allowed: true };
  if (cli.subcmd === 'role-gate' || cli.subcmd === 'host-info' || cli.subcmd === 'doctor') return { allowed: true };
  if (cli.subcmd === 'run' && cli.sub2 === 'status') return { allowed: true };
  if (cli.subcmd === 'workspace-hooks' && cli.sub2 === 'status') return { allowed: true };
  if (cli.subcmd === 'style' && (cli.sub2 === 'list' || cli.sub2 === 'show' || cli.sub2 === 'inject')) {
    return { allowed: true };
  }
  if (
    cli.subcmd === 'diagnose' &&
    (cli.sub2 === 'status' || cli.sub2 === 'latest' || cli.sub2 === 'backlog' || cli.sub2 === 'report')
  ) {
    return { allowed: true };
  }
  return deny(
    ctx.slug,
    `Control-Plane TCB Guard: non-coordinator agents cannot invoke "aps-runtime-cli.mjs ${cli.subcmd}${cli.sub2 ? ` ${cli.sub2}` : ''}".`
  );
}

function extractSegmentHeredocIds(segText) {
  const ids = [];
  for (const m of String(segText || '').matchAll(/__APS_HEREDOC_(\d+)__/g)) {
    ids.push(Number.parseInt(m[1], 10));
  }
  return ids;
}

function unwrapBalancedDelims(t, openCh, closeCh) {
  if (t.length < 2 || t[0] !== openCh || t[t.length - 1] !== closeCh) return null;
  let depth = 0;
  let inS = false;
  let inD = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (ch === "'" && !inD) inS = !inS;
    else if (ch === '"' && !inS && !isEscaped(t, i)) inD = !inD;
    else if (!inS && !inD) {
      if (ch === openCh) depth++;
      else if (ch === closeCh) {
        depth--;
        if (depth === 0 && i < t.length - 1) return null;
      }
    }
  }
  return depth === 0 ? t.slice(1, -1).trim() : null;
}

function unwrapCompoundWrapper(text) {
  const t = String(text || '').trim();
  const parenInner = unwrapBalancedDelims(t, '(', ')');
  if (parenInner !== null) return parenInner;
  const braceInner = unwrapBalancedDelims(t, '{', '}');
  // Allow `{Set-Content ...}` without leading space whenever inner contains whitespace or command separators
  if (braceInner !== null && /[\s;\n]/.test(braceInner)) return braceInner;
  return null;
}

/** Strips leading shell control-flow keywords, env assignments, and PowerShell `&`/`.` call prefixes while preserving quotes. */
function stripLeadingShellPrefixes(rawText) {
  let rest = String(rawText || '').trim();
  while (rest) {
    // PowerShell call operator `&` (both `& { ... }` and attached `&{...}` / `&(...)`)
    if (rest.startsWith('&') && (rest.length === 1 || /[\s({]/.test(rest[1]))) {
      rest = rest.slice(1).trim();
      continue;
    }
    // PowerShell dot-source before scriptblock/subshell (`. { ... }`, `.{...}`, `. ( ... )`, `.(...)`)
    if (rest.startsWith('.') && rest.length > 1 && /^\s*[({]/.test(rest.slice(1))) {
      rest = rest.slice(1).trim();
      continue;
    }
    // Leading `VAR=value` env assignment (quoted or bare value)
    const envM = /^[A-Za-z_][A-Za-z0-9_]*=(?:"(?:\\.|[^"\\])*"|'[^']*'|[^\s]+)\s+/.exec(rest);
    if (envM) {
      rest = rest.slice(envM[0].length).trim();
      continue;
    }
    // Leading shell keyword (`if`, `then`, `elif`, `else`, `do`, `time`, `!`, `exec`, `command`, `builtin`, `nohup`, `env`)
    const kwM = /^([A-Za-z!]+)\s+/.exec(rest);
    if (kwM && SHELL_PREFIX_KEYWORDS.has(kwM[1].toLowerCase())) {
      rest = rest.slice(kwM[0].length).trim();
      continue;
    }
    break;
  }
  return rest;
}

function evaluateGeneralShellCommand(command, ctx, depth = 0, initialCwd = ctx.cwd) {
  if (depth > 5) {
    return deny(ctx.slug, 'Blocked deeply nested subshell invocation (fail closed).');
  }

  const { stripped, heredocs } = extractHeredocs(command);
  const segments = splitShellSegments(stripped);
  let effectiveCwd = initialCwd;

  // Fallback check if patch headers appear outside any segment-bound heredoc (e.g. raw inline string)
  const usedHeredocIds = new Set();

  for (const { text, prevOp } of segments) {
    // 1. Check command substitutions `$(...)` / paired backticks with current `effectiveCwd`
    const subs = extractCommandSubstitutions(text);
    for (const sub of subs) {
      const subRes = evaluateGeneralShellCommand(sub, ctx, depth + 1, effectiveCwd);
      if (!subRes.allowed) return subRes;
    }
    // Remove paired backtick substitutions before checking for PowerShell backtick obfuscation (`Set-\`Content`)
    const withoutPairedBackticks = text.replace(/`[^`]*`/g, '');
    if (hasUnquotedBacktick(withoutPairedBackticks)) {
      return deny(ctx.slug, 'Blocked unquoted backtick-obfuscated shell command while guard is active (fail closed).');
    }

    const redir = parseRedirections(text);

    // 2. Validate ALL non-null output redirection targets with current `effectiveCwd`
    for (const target of redir.targets) {
      const chk = evaluateWriteTarget(target, ctx, effectiveCwd);
      if (!chk.allowed) return chk;
    }

    // 3. Unwrap POSIX subshell `(...)` or brace/scriptblock `{ ... }` (before AND after stripping leading
    //    `then`/`do`/`&`/`VAR=val` prefixes, BLOCKING-R2-02) and recurse with `effectiveCwd`
    const unwrapped =
      unwrapCompoundWrapper(redir.cleanedSegment) ??
      unwrapCompoundWrapper(stripLeadingShellPrefixes(redir.cleanedSegment));
    if (unwrapped !== null) {
      const innerRes = evaluateGeneralShellCommand(unwrapped, ctx, depth + 1, effectiveCwd);
      if (!innerRes.allowed) return innerRes;
      continue;
    }

    // 4. PowerShell .NET static/stream file mutation APIs & `Invoke-Expression`
    if (/\b(?:Invoke-Expression|iex)\b/i.test(redir.cleanedSegment)) {
      return deny(ctx.slug, 'Blocked dynamic PowerShell Invoke-Expression while guard is active (fail closed).');
    }
    if (PS_NET_STREAM_RE.test(redir.cleanedSegment)) {
      return deny(ctx.slug, 'Blocked PowerShell .NET stream/file-object write API while guard is active (fail closed).');
    }
    if (PS_NET_WRITE_RE.test(redir.cleanedSegment)) {
      const { targets, sawAmbiguous } = extractStaticCallTargets(
        redir.cleanedSegment,
        /\[(?:System\.)?IO\.(?:File|Directory)\]\s*::\s*(?:Write\w+|Append\w+|Create\w*|Delete|Move|Copy|Replace)/i
      );
      if (sawAmbiguous || targets.length === 0) {
        return deny(ctx.slug, 'Blocked ambiguous .NET file write in PowerShell while guard is active (fail closed).');
      }
      for (const t of targets) {
        const chk = evaluateWriteTarget(t, ctx, effectiveCwd);
        if (!chk.allowed) return chk;
      }
    }

    // Collect heredocs bound to this segment and strip sentinel placeholders from tokens
    const segHeredocs = [];
    for (const id of extractSegmentHeredocIds(redir.cleanedSegment)) {
      usedHeredocIds.add(id);
      if (heredocs[id]) segHeredocs.push(heredocs[id]);
    }
    const cleanNoHeredocTag = redir.cleanedSegment.replace(/__APS_HEREDOC_\d+__/g, '').trim();

    const tokens = tokenizeSegment(cleanNoHeredocTag);
    if (tokens.length === 0) continue;

    // Strip leading env assignments, control-flow keywords (`if`/`then`/`do`/`else`/`elif`), and call operators (`&`/`.`)
    let startIdx = 0;
    while (startIdx < tokens.length) {
      const tok = tokens[startIdx];
      const low = tok.toLowerCase();
      if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(tok) || SHELL_PREFIX_KEYWORDS.has(low) || tok === '&') {
        startIdx++;
        continue;
      }
      // PowerShell / POSIX dot-source: `. "Set-Content" ...` unwraps command; `. script.sh` fails closed
      if (tok === '.' || low === 'source') {
        const nextTok = tokens[startIdx + 1] || '';
        if (!nextTok || /[/\\]|\.(?:sh|ps1|psm1|bat|cmd|bash|zsh)$/i.test(nextTok)) {
          return deny(ctx.slug, `Blocked sourcing arbitrary script "${nextTok || '<empty>'}" while guard is active (fail closed).`);
        }
        startIdx++;
        continue;
      }
      break;
    }

    const cmdTokens = tokens.slice(startIdx);
    if (cmdTokens.length === 0) continue;

    // Strip attached PowerShell call operator (`&"Set-Content"` -> `Set-Content`)
    if (cmdTokens[0].startsWith('&') && cmdTokens[0].length > 1) {
      cmdTokens[0] = cmdTokens[0].slice(1);
    }

    const base = cmdBaseName(cmdTokens[0]);
    const args = cmdTokens.slice(1);

    if (SHELL_NOOP_KEYWORDS.has(base)) continue;

    // 5. Blocked meta-commands (`eval`, `xargs`, `Start-Process`, `Invoke-Command`)
    if (BLOCKED_META_CMDS.has(base)) {
      return deny(ctx.slug, `Blocked dynamic command wrapper "${base}" while guard is active (fail closed).`);
    }

    // 6. Track directory changes (`cd` / `Set-Location`) — fail closed on missing/dynamic target
    if (CD_CMDS.has(base)) {
      const dest =
        getFlagValue(args, ['-path', '-literalpath', '-pa', '-lp'])[0] ||
        extractNonFlagPositionals(args, new Set(['-path', '-literalpath', '-pa', '-lp']))[0];
      if (!dest || hasDynamicShellVar(dest)) {
        return deny(ctx.slug, `Blocked ambiguous directory change "${text}" while guard is active (fail closed).`);
      }
      effectiveCwd = path.resolve(effectiveCwd, expandHome(dest));
      continue;
    }

    // 7. `apply_patch` invoked inside shell (with current `effectiveCwd`!)
    if (base === 'apply_patch') {
      const combinedPatch = [cleanNoHeredocTag, ...segHeredocs.map((h) => h.body)].join('\n');
      const patchTargets = parseApplyPatchTargets(combinedPatch);
      if (patchTargets.length === 0) {
        return deny(ctx.slug, 'Blocked unparseable inline apply_patch shell command while guard is active (fail closed).');
      }
      for (const pt of patchTargets) {
        const chk = evaluateWriteTarget(pt.path, ctx, effectiveCwd);
        if (!chk.allowed) return chk;
      }
      continue;
    }

    // 8. Piped stdin, here-string (`<<<`), or `< file` fed into any interpreter/shell -> fail closed (BLOCKING-03)
    if (ALL_INTERPRETERS.has(base) && (prevOp === '|' || redir.hasHereString || redir.hasInputRedirect)) {
      return deny(ctx.slug, `Blocked piped/redirected execution into interpreter "${base}" while guard is active (fail closed).`);
    }

    // 9. Known safe plugin CLIs (`paper-tools-cli.mjs`, `aps-runtime-cli.mjs`, `swarm-lock-cli.mjs`, BLOCKING-02)
    const cli = inspectNodeCliInvocation(cmdTokens);
    if (cli) {
      if (cli.kind === 'aps-runtime') {
        const chk = inspectApsRuntimeCli(cli, ctx, effectiveCwd);
        if (!chk.allowed) return chk;
        continue;
      }
      if (cli.kind === 'swarm-lock') {
        if (!['list', 'check'].includes(cli.subcmd)) {
          return deny(ctx.slug, `Control-Plane TCB Guard: non-coordinator agents cannot invoke "swarm-lock-cli.mjs ${cli.subcmd}".`);
        }
        continue;
      }
      if (cli.kind === 'paper-tools') {
        const chk = inspectPaperToolsCli(cli, ctx, effectiveCwd);
        if (!chk.allowed) return chk;
        continue;
      }
    }

    // 10. TeX compilers: allowlisted for `latex-typesetter` only
    if (TEX_COMPILERS.has(base)) {
      if (ctx.isWorker && ctx.baseRole !== 'latex-typesetter') {
        return deny(ctx.slug, `Invariant III (TeX Compiler Guard): only "@latex-typesetter" may invoke "${base}" (blocked "@${ctx.role}").`);
      }
      for (const outDir of getFlagValue(args, ['-output-directory', '--output-directory', '-aux-directory', '-outdir'])) {
        const chk = evaluateWriteTarget(outDir, ctx, effectiveCwd, { isDir: true });
        if (!chk.allowed) return chk;
      }
      continue;
    }

    // 11. Subshell wrappers (`bash`, `sh`, `cmd`, `pwsh`, `powershell`) — preserve `effectiveCwd`, block script files & `-EncodedCommand`
    if (SUBSHELL_EXECS.has(base)) {
      if (args.some((a) => /^-(?:e|ec|enc|encodedcommand)$/i.test(a.split(/[=:]/)[0]))) {
        return deny(ctx.slug, `Blocked encoded command execution via "${base}" while guard is active (fail closed).`);
      }
      if (args.length > 0 && args.every((a) => /^(-v|--version|--help|-h)$/i.test(a))) continue;
      if (segHeredocs.length > 0) {
        for (const hd of segHeredocs) {
          const res = evaluateGeneralShellCommand(hd.body, ctx, depth + 1, effectiveCwd);
          if (!res.allowed) return res;
        }
        continue;
      }
      const inner = extractSubshellCommand(base, args);
      if (inner !== null) {
        const res = evaluateGeneralShellCommand(inner, ctx, depth + 1, effectiveCwd);
        if (!res.allowed) return res;
        continue;
      }
      // Arbitrary script file (`bash work/.scratch/pwn.sh`, `pwsh -File ...`) -> fail closed (BLOCKING-03)
      return deny(ctx.slug, `Blocked arbitrary script execution via "${base}" while guard is active (fail closed).`);
    }

    // 12. Node / Deno / Bun: inline `-e`/`--eval` inspected; preload flags & arbitrary script files blocked
    if (INLINE_NODE_EXECS.has(base)) {
      if (args.length > 0 && args.every((a) => /^(-v|--version|--help|-h)$/i.test(a))) continue;
      if (args.some((a) => /^(-r|--require|--import|--loader|--experimental-loader)$/i.test(a.split(/[=:]/)[0]))) {
        return deny(ctx.slug, `Blocked "${base}" module-preload execution while guard is active (fail closed).`);
      }
      // Allow read-only syntax checking (`node --check file.mjs`)
      if (args.some((a) => a === '--check' || a === '-c') && !args.some((a) => /^(-e|--eval|-p|--print)/.test(a))) {
        continue;
      }
      if (segHeredocs.length > 0) {
        for (const hd of segHeredocs) {
          const res = inspectInlineNodeScript(hd.body, ctx, effectiveCwd);
          if (!res.allowed) return res;
        }
        continue;
      }
      const inlineCode = extractInlineFlagCode(args, ['-e', '--eval', '-p', '--print']);
      if (inlineCode !== null) {
        const res = inspectInlineNodeScript(inlineCode, ctx, effectiveCwd);
        if (!res.allowed) return res;
        continue;
      }
      // Any other script file (`node work/.scratch/pwn.mjs`) -> fail closed
      return deny(ctx.slug, `Blocked arbitrary script execution via "${base}" while guard is active; only verified plugin CLIs and read-only inline snippets are allowed.`);
    }

    // 13. Python: inline `-c` / `-Bc` / `-uc` inspected; arbitrary script files & `-m` blocked
    if (INLINE_PYTHON_EXECS.has(base)) {
      if (args.length > 0 && args.every((a) => /^(-V|--version|--help|-h)$/i.test(a))) continue;
      if (segHeredocs.length > 0) {
        for (const hd of segHeredocs) {
          const res = inspectInlinePythonScript(hd.body, ctx, effectiveCwd);
          if (!res.allowed) return res;
        }
        continue;
      }
      const inlineCode = extractPythonInlineCode(args);
      if (inlineCode !== null) {
        const res = inspectInlinePythonScript(inlineCode, ctx, effectiveCwd);
        if (!res.allowed) return res;
        continue;
      }
      return deny(ctx.slug, `Blocked arbitrary script execution via "${base}" while guard is active (fail closed).`);
    }

    // 14. Other script interpreters (`perl`, `ruby`, `php`)
    if (INLINE_OTHER_EXECS.has(base)) {
      if (args.length > 0 && args.every((a) => /^(-v|--version|--help|-h)$/i.test(a))) continue;
      return deny(ctx.slug, `Blocked script execution via "${base}" while guard is active (fail closed).`);
    }

    // 15. `find` with mutating/exec actions (`-delete`, `-exec`, `-execdir`, `-ok`, `-okdir`, `-fprint`, `-fprintf`, `-fls`)
    if (base === 'find') {
      if (args.some((a) => /^-(?:delete|exec|execdir|ok|okdir|fprint|fprintf|fls)$/i.test(a))) {
        return deny(ctx.slug, 'Blocked mutating/exec "find" action while guard is active (fail closed).');
      }
      continue;
    }

    // 16. Archive extractors & sync tools (`tar`, `unzip`, `7z`, `Expand-Archive`, `rsync`, `cpio`)
    if (ARCHIVE_AND_SYNC_CMDS.has(base)) {
      if (base === 'tar' && isReadOnlyTarList(args)) continue;
      if (base === 'unzip' && isReadOnlyUnzipList(args)) continue;
      return deny(ctx.slug, `Blocked archive/sync command "${cmdTokens[0]}" while guard is active (fail closed).`);
    }

    // 17. `tee` / `Tee-Object`
    if (base === 'tee' || base === 'tee-object') {
      const psFiles = expandCommaTargets(getFlagValue(args, ['-filepath', '-path', '-literalpath', '-fp', '-pa', '-lp']));
      const pos = expandCommaTargets(extractNonFlagPositionals(args, new Set(['-filepath', '-path', '-literalpath', '-fp', '-pa', '-lp', '-variable'])));
      const targets = [...psFiles, ...pos];
      if (targets.length === 0) {
        return deny(ctx.slug, 'Blocked "tee" with unparseable target path (fail closed).');
      }
      for (const t of targets) {
        const chk = evaluateWriteTarget(t, ctx, effectiveCwd);
        if (!chk.allowed) return chk;
      }
      continue;
    }

    // 18. Stream editors (`sed`, `awk`, `sponge`, `patch`)
    if (base === 'sed') {
      const hasInPlace = args.some((a) => a === '-i' || /^-[a-zA-Z]*i/.test(a) || a.startsWith('--in-place'));
      if (args.some((a) => a === '-f' || a.startsWith('-f') || a === '--file' || a.startsWith('--file='))) {
        return deny(ctx.slug, 'Blocked "sed -f" script file while guard is active (fail closed).');
      }
      // Block `w`/`W`/`e` commands inside ANY sed expression (even without `-i`, e.g. `sed "1w inputs/evil.txt"`)
      for (const expr of extractSedExpressions(args)) {
        if (/(?:^|[;\s0-9$,/])[wW]\s*\S|(?:^|[;\s0-9$,/])e(?:\s|$|;)/.test(expr)) {
          return deny(ctx.slug, 'Blocked sed write/exec expression ("w"/"W"/"e") while guard is active (fail closed).');
        }
      }
      if (hasInPlace) {
        const targets = extractSedInPlaceTargets(args);
        if (targets.length === 0) {
          return deny(ctx.slug, 'Blocked "sed -i" with unparseable target file (fail closed).');
        }
        for (const t of targets) {
          const chk = evaluateWriteTarget(t, ctx, effectiveCwd);
          if (!chk.allowed) return chk;
        }
      }
      continue;
    }
    if (base === 'awk' || base === 'gawk' || base === 'mawk' || base === 'nawk') {
      const joined = args.join(' ');
      if (/(?:^|\s)-i\s*inplace\b/.test(joined) || args.some((a) => a === '-f' || a === '--file' || a.startsWith('--file='))) {
        return deny(ctx.slug, 'Blocked in-place or script-file awk while guard is active (fail closed).');
      }
      // Block internal awk redirections (`>` / `>>`), pipes (`|`), and `system(` calls (BLOCKING-03)
      if (/>|\|\s*["']|\bsystem\s*\(|\bgetline\b/.test(joined)) {
        return deny(ctx.slug, 'Blocked awk command with file redirection, pipe, or system() call while guard is active (fail closed).');
      }
      continue;
    }
    if (base === 'sponge') {
      const targets = extractNonFlagPositionals(args);
      if (targets.length === 0) return deny(ctx.slug, 'Blocked "sponge" with no parseable target.');
      for (const t of targets) {
        const chk = evaluateWriteTarget(t, ctx, effectiveCwd);
        if (!chk.allowed) return chk;
      }
      continue;
    }
    if (base === 'patch') {
      return deny(ctx.slug, 'Blocked raw "patch" shell command while guard is active; use file-edit tools instead (fail closed).');
    }

    // 19. Symlink / junction creators (`ln`, `mklink`)
    if (MUTATOR_LINK_CMDS.has(base)) {
      return deny(ctx.slug, `Blocked symlink/junction creation via "${base}" while guard is active (fail closed).`);
    }

    // 20. PowerShell write cmdlets (`Set-Content`, `Add-Content`, `Out-File`, etc.) — colon-params, prefix abbr, comma-arrays, ALL targets
    if (MUTATOR_PS_WRITE.has(base)) {
      const explicitTargets = expandCommaTargets(
        getFlagValue(args, ['-path', '-literalpath', '-filepath', '-pa', '-p', '-lit', '-lp', '-fp'])
      );
      const skipFlags = new Set([
        '-path', '-literalpath', '-filepath', '-pa', '-p', '-lit', '-lp', '-fp',
        '-value', '-val', '-v', '-encoding', '-inputobject', '-width', '-delimiter', '-stream',
      ]);
      const pos = extractNonFlagPositionals(args, skipFlags);
      const targets = explicitTargets.length > 0 ? explicitTargets : pos.length > 0 ? expandCommaTargets([pos[0]]) : [];
      if (targets.length === 0) {
        return deny(ctx.slug, `Blocked PowerShell "${cmdTokens[0]}" with unparseable target path (fail closed).`);
      }
      for (const t of targets) {
        const chk = evaluateWriteTarget(t, ctx, effectiveCwd);
        if (!chk.allowed) return chk;
      }
      continue;
    }

    // 21. PowerShell `Invoke-WebRequest` (`iwr`) / `Invoke-RestMethod` (`irm`) `-OutFile`
    if (PS_WEB_CMDS.has(base)) {
      for (const out of expandCommaTargets(getFlagValue(args, ['-outfile', '-of']))) {
        const chk = evaluateWriteTarget(out, ctx, effectiveCwd);
        if (!chk.allowed) return chk;
      }
      continue;
    }

    // 22. `New-Item` symlink/junction check + target validation
    if (base === 'new-item' || base === 'ni') {
      const itemTypes = getFlagValue(args, ['-itemtype', '-type', '-it']).map((v) => v.toLowerCase());
      if (itemTypes.some((t) => t === 'symboliclink' || t === 'junction' || t === 'hardlink')) {
        return deny(ctx.slug, 'Blocked PowerShell New-Item symlink/junction creation while guard is active (fail closed).');
      }
      const pathVals = expandCommaTargets(getFlagValue(args, ['-path', '-literalpath', '-pa', '-lp']));
      const nameVals = expandCommaTargets(getFlagValue(args, ['-name']));
      const pos = expandCommaTargets(extractNonFlagPositionals(args, new Set(['-path', '-literalpath', '-pa', '-lp', '-name', '-itemtype', '-type', '-it', '-value', '-v'])));
      const targets = [];
      if (pathVals.length > 0 && nameVals.length > 0) {
        for (const p of pathVals) for (const n of nameVals) targets.push(path.join(p, n));
      } else {
        targets.push(...pathVals, ...nameVals, ...pos);
      }
      if (targets.length === 0) {
        return deny(ctx.slug, 'Blocked PowerShell New-Item with unparseable target (fail closed).');
      }
      const isDirItem = itemTypes.some((t) => t === 'directory' || t === 'dir');
      for (const t of targets) {
        const chk = evaluateWriteTarget(t, ctx, effectiveCwd, { isDir: isDirItem });
        if (!chk.allowed) return chk;
      }
      continue;
    }

    // 23. All-target mutators (`rm`, `del`, `Remove-Item`, `touch`, `chmod`, `truncate`, `rmdir`, `mkdir`, etc.)
    if (MUTATOR_ALL_TARGETS.has(base)) {
      const flagTargets = expandCommaTargets(getFlagValue(args, ['-path', '-literalpath', '-pa', '-lp', '-lit']));
      const pos = expandCommaTargets(extractNonFlagPositionals(args, new Set(['-path', '-literalpath', '-pa', '-lp', '-lit', '-s', '--size', '-m', '--mode', '-r', '-reference', '-d', '--date', '-t'])));
      const targets = [...flagTargets, ...pos];
      if (targets.length === 0) {
        return deny(ctx.slug, `Blocked "${cmdTokens[0]}" with unparseable target path (fail closed).`);
      }
      const checkList = (base === 'chmod' || base === 'chown') && flagTargets.length === 0 ? targets.slice(1) : targets;
      const isDirCmd = base === 'mkdir' || base === 'md' || base === 'rmdir' || base === 'rd';
      for (const t of checkList) {
        const chk = evaluateWriteTarget(t, ctx, effectiveCwd, { isDir: isDirCmd });
        if (!chk.allowed) return chk;
      }
      continue;
    }

    // 24. Destination-only mutators (`cp`, `copy`, `Copy-Item`, `install`) — supports `-Destination:...`, `-tdir`, comma-arrays
    if (MUTATOR_DEST_ONLY.has(base)) {
      const targetDirFlags = expandCommaTargets(getFlagValue(args, ['-t', '--target-directory'], { shortAttached: ['-t'] }));
      const destFlags = [...targetDirFlags, ...expandCommaTargets(getFlagValue(args, ['-destination', '-dest', '-d']))];
      const pos = expandCommaTargets(
        extractNonFlagPositionals(args, new Set(['-path', '-literalpath', '-pa', '-lp', '-destination', '-dest', '-t', '--target-directory', '-m', '-o', '-g']), { shortAttached: ['-t'] })
      );
      const dests = destFlags.length > 0 ? destFlags : pos.length >= 2 ? [pos[pos.length - 1]] : pos;
      if (dests.length === 0) {
        return deny(ctx.slug, `Blocked "${cmdTokens[0]}" with unparseable destination (fail closed).`);
      }
      const forceDir = targetDirFlags.length > 0 || (destFlags.length === 0 && pos.length > 2);
      for (const d of dests) {
        const chk = evaluateWriteTarget(d, ctx, effectiveCwd, { isDir: forceDir });
        if (!chk.allowed) return chk;
      }
      continue;
    }

    // 25. Source-and-destination mutators (`mv`, `move`, `Move-Item`, `ren`, `Rename-Item`)
    if (MUTATOR_SRC_AND_DEST.has(base)) {
      const targetDirFlags = expandCommaTargets(getFlagValue(args, ['-t', '--target-directory'], { shortAttached: ['-t'] }));
      const flagTargets = expandCommaTargets(
        getFlagValue(args, ['-path', '-literalpath', '-pa', '-lp', '-destination', '-dest', '-newname'])
      );
      const pos = expandCommaTargets(
        extractNonFlagPositionals(args, new Set(['-path', '-literalpath', '-pa', '-lp', '-destination', '-dest', '-newname', '-t', '--target-directory']), { shortAttached: ['-t'] })
      );
      const targets = [...flagTargets, ...pos];
      if (targets.length === 0 && targetDirFlags.length === 0) {
        return deny(ctx.slug, `Blocked "${cmdTokens[0]}" with unparseable source/destination (fail closed).`);
      }
      for (const d of targetDirFlags) {
        const chk = evaluateWriteTarget(d, ctx, effectiveCwd, { isDir: true });
        if (!chk.allowed) return chk;
      }
      for (const t of targets) {
        const chk = evaluateWriteTarget(t, ctx, effectiveCwd);
        if (!chk.allowed) return chk;
      }
      continue;
    }

    // 26. `dd of=...`, `curl -o`/`-ofile`/`-O`, `wget -O`/`-P`, `git` (skipping global value flags `-C`/`-c`)
    if (base === 'dd') {
      const ofArg = args.find((a) => a.toLowerCase().startsWith('of='));
      if (ofArg) {
        const chk = evaluateWriteTarget(ofArg.slice(3), ctx, effectiveCwd);
        if (!chk.allowed) return chk;
      }
      continue;
    }
    if (base === 'curl') {
      for (const out of getFlagValue(args, ['-o', '--output'], { shortAttached: ['-o'] })) {
        const chk = evaluateWriteTarget(out, ctx, effectiveCwd);
        if (!chk.allowed) return chk;
      }
      if (args.some((a) => a === '-O' || a === '--remote-name' || a === '--remote-name-all' || /^-[a-zA-Z]*O/.test(a))) {
        const chk = evaluateWriteTarget('__curl_remote_name__', ctx, effectiveCwd);
        if (!chk.allowed) return chk;
      }
      continue;
    }
    if (base === 'wget') {
      for (const out of getFlagValue(args, ['-o', '-O', '--output-document'], { shortAttached: ['-o', '-O'] })) {
        const chk = evaluateWriteTarget(out, ctx, effectiveCwd);
        if (!chk.allowed) return chk;
      }
      for (const outDir of getFlagValue(args, ['-P', '--directory-prefix'], { shortAttached: ['-P'] })) {
        const chk = evaluateWriteTarget(outDir, ctx, effectiveCwd, { isDir: true });
        if (!chk.allowed) return chk;
      }
      continue;
    }
    if (base === 'git') {
      const sub = extractGitSubcommand(args);
      if (GIT_MUTATING_SUBCMDS.has(sub)) {
        return deny(ctx.slug, `Blocked mutating "git ${sub}" command while guard is active (fail closed).`);
      }
      continue;
    }
  }

  // Catch any unbound heredoc containing raw patch headers
  for (const hd of heredocs) {
    if (!usedHeredocIds.has(hd.id) && PATCH_HEADER_RE.test(hd.body)) {
      const patchTargets = parseApplyPatchTargets(hd.body);
      for (const pt of patchTargets) {
        const chk = evaluateWriteTarget(pt.path, ctx, effectiveCwd);
        if (!chk.allowed) return chk;
      }
    }
  }

  return { allowed: true };
}

function isReadOnlyTarList(args) {
  if (!Array.isArray(args) || args.length === 0) return false;
  const TAR_DANGEROUS_LONG_RE = /^--(?:extract|get|create|append|update|delete|concatenate|catenate|to-command|checkpoint-action|use-compress-program|rsh-command|index-file)(?:=|$)/i;
  let hasList = false;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--') break;
    if (TAR_DANGEROUS_LONG_RE.test(a)) return false;
    if (a === '--list') {
      hasList = true;
      continue;
    }
    if (a.startsWith('--')) continue;
    if (a.startsWith('-')) {
      if (/[xcruAI]/.test(a.slice(1))) return false;
      if (/^-[a-zA-Z]*t[a-zA-Z]*$/.test(a)) hasList = true;
      continue;
    }
    // BSD-style bare option cluster allowed ONLY in args[0] (never arbitrary positional paths like `inputs`)
    if (i === 0 && /^[a-zA-Z]+$/.test(a)) {
      if (/[xcruAI]/.test(a)) return false;
      if (a.includes('t')) hasList = true;
    }
  }
  return hasList;
}

function isReadOnlyUnzipList(args) {
  if (!Array.isArray(args) || args.length === 0) return false;
  let hasList = false;
  for (const a of args) {
    if (a === '--') break;
    if (!a.startsWith('-')) break; // list flags must precede the archive filename
    if (/^-(?:d|o|u|f|j)/.test(a)) return false;
    if (a === '-l' || a === '-Z' || a === '-v') hasList = true;
  }
  return hasList;
}

function extractGitSubcommand(args) {
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--') return (args[i + 1] || '').toLowerCase();
    if (a.startsWith('-')) {
      if (a.includes('=')) continue;
      if (GIT_VALUE_GLOBAL_FLAGS.has(a)) i++;
      continue;
    }
    return a.toLowerCase();
  }
  return '';
}

function extractSubshellCommand(base, args) {
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    const low = a.toLowerCase();
    if (base === 'cmd') {
      const m = /^\/[ck](.*)$/i.exec(a);
      if (m) {
        const attached = m[1].trim();
        const tail = args.slice(i + 1).join(' ').trim();
        return [attached, tail].filter(Boolean).join(' ');
      }
      continue;
    }
    if (base === 'pwsh' || base === 'powershell') {
      if (low === '-c' || low === '-command') {
        return args.slice(i + 1).join(' ');
      }
      const sep = a.search(/[=:]/);
      if (sep > 1 && (a.slice(0, sep).toLowerCase() === '-c' || a.slice(0, sep).toLowerCase() === '-command')) {
        const first = a.slice(sep + 1);
        const tail = args.slice(i + 1).join(' ').trim();
        return [first, tail].filter(Boolean).join(' ');
      }
      continue;
    }
    // POSIX shells: `-c`, `-lc`, `-cu`, `-ceu`, `-ec`
    if (/^-[a-zA-Z]*c[a-zA-Z]*$/.test(a)) {
      return args[i + 1] ?? '';
    }
  }
  return null;
}

function extractInlineFlagCode(args, flags) {
  const set = new Set(flags.map((f) => f.toLowerCase()));
  const chunks = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    const eq = a.indexOf('=');
    if (eq > 0 && set.has(a.slice(0, eq).toLowerCase())) {
      chunks.push(a.slice(eq + 1));
    } else if (set.has(a.toLowerCase()) && i + 1 < args.length) {
      chunks.push(args[++i]);
    }
  }
  return chunks.length > 0 ? chunks.join('\n') : null;
}

/** Extracts Python `-c`, combined short flags like `-Bc`/`-uc`/`-Ec`, or attached `-c<code>` (BLOCKING-03). */
function extractPythonInlineCode(args) {
  const chunks = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--') break;
    if (!a.startsWith('-') || a.startsWith('--')) continue;
    // Exact `-c` or combined flags ending in `c` (e.g. `-Bc`, `-uc`, `-Ec`, `-Ic`, `-Oc`)
    if (/^-[a-zA-Z]*c$/.test(a) && i + 1 < args.length) {
      chunks.push(args[++i]);
      continue;
    }
    // Attached `-c"..."` or `-Bc"..."`
    const m = /^-[a-zA-Z]*c(.+)$/.exec(a);
    if (m) {
      chunks.push(m[1]);
    }
  }
  return chunks.length > 0 ? chunks.join('\n') : null;
}

function extractSedInPlaceTargets(args) {
  const targets = [];
  const hasExplicitScript = args.some((a) => a === '-e' || a.startsWith('-e') || a === '--expression' || a.startsWith('--expression='));
  let consumedScript = false;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--') {
      for (let j = i + 1; j < args.length; j++) targets.push(args[j]);
      break;
    }
    if (a === '-e' || a === '--expression' || a === '-f' || a === '--file') {
      i++;
      continue;
    }
    if (a === '-i' || /^-[a-zA-Z]*i$/.test(a)) {
      // macOS/BSD `sed -i '' 's/a/b/' file`
      if (args[i + 1] === '' || /^\.[a-zA-Z0-9]+$/.test(args[i + 1] || '')) i++;
      continue;
    }
    if (a.startsWith('-')) continue;
    if (!hasExplicitScript && !consumedScript) {
      consumedScript = true;
      continue;
    }
    targets.push(a);
  }
  return targets;
}

// ---------------------------------------------------------------------------------------------
// Public entry point (§7.1)
// ---------------------------------------------------------------------------------------------

/**
 * Evaluates a shell command under accept-paper-swarm's security invariants.
 * Returns `{ allowed: boolean, reason?: string }`.
 */
export function evaluateShellCommand({
  command,
  role = null,
  baseRole = '',
  identityKind = 'unknown',
  cwd = process.cwd(),
  host = '',
  slug = pluginSlug(),
  stateDir = neutralStateRoot(),
} = {}) {
  if (identityKind === 'coordinator') return { allowed: true };
  if (typeof command !== 'string' || !command.trim()) return { allowed: true };

  const ctx = makeContext({ role, baseRole, identityKind, cwd, host, slug, stateDir });
  if (ctx.isWorker && ctx.baseRole === 'deai-checker') {
    return evaluateDeaiShellCommand(command, ctx);
  }
  return evaluateGeneralShellCommand(command, ctx, 0, ctx.cwd);
}
