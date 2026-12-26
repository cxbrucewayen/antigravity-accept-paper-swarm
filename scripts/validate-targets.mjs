#!/usr/bin/env node
/**
 * Validates the per-host bundles produced by scripts/build-targets.mjs.
 *
 *   node scripts/validate-targets.mjs [--host claude-code|codex|gemini-cli|all] [--out <dir>] [--with-cli]
 *
 * Structural checks always run (manifests, 19 skills with host preface and <=1024-char descriptions, zero
 * residual Antigravity-only primitives in compiled skills/references, 18 role agents with non-mangled
 * descriptions, TOML syntax parsing for Codex agents and Gemini commands, hook configs wired to
 * hook-entry.mjs with the right --host and matchers, runtime guide, no unresolved {{PLACEHOLDERS}}, no
 * personal home-directory literals).
 *
 * `--with-cli` additionally runs:
 *   - Claude Code: `claude plugin validate <marketplaceRoot> --json --strict` AND `<pluginRoot> --json --strict`
 *                  (0 errors & 0 warnings);
 *   - Codex CLI:   `codex --version` (>= 0.173 check) + `codex plugin --help` smoke check;
 *   - Gemini CLI:  `gemini extensions validate <bundleRoot>`.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { PAPER_SWARM_ROLES, parseSafeFlags } from '../plugin/hooks/lib-swarm-scope.mjs';
import { agentNameForRole, normalizeHost } from '../plugin/hooks/core/host-profile.mjs';
import { quoteForShell, spawnCliSync } from '../orchestrator/lib/proc.mjs';
import { BUILDABLE_HOSTS, REPO_ROOT, SKILL_DESCRIPTION_MAX, parseSkill, sourceMeta } from './build-targets.mjs';

const TEXT_EXT_RE = /\.(md|mjs|js|json|toml|yaml|yml|tmpl|txt|sty|tex)$/i;
const HOME_LITERAL_RE = /(?:[A-Za-z]:[\\/]+Users[\\/]+[A-Za-z0-9._-]+|\/Users\/[A-Za-z0-9._-]+\/|\/home\/[A-Za-z0-9._-]+\/)/;
const PLACEHOLDER_RE = /\{\{[A-Z_]+\}\}/;

/** Residual Antigravity-only primitives forbidden anywhere under compiled `dist/<host>/<slug>/skills/**`. */
export const ANTIGRAVITY_LEAK_CHECKS = Object.freeze([
  Object.freeze({ label: '<appData>/brain/', re: /<appData>\/brain\//i }),
  Object.freeze({ label: 'open_board', re: /\bopen_board\b/ }),
  Object.freeze({ label: 'swarm_pane', re: /\bswarm_pane\b/ }),
  Object.freeze({ label: 'Append: true', re: /\bAppend:\s*true\b/i }),
  Object.freeze({ label: 'swarm plan.json', re: /\.system_generated\/swarm\/plan\.json|(?<![A-Za-z0-9_-])`plan\.json`/ }),
  Object.freeze({ label: 'swarm_wait', re: /\bswarm_wait\b/ }),
  Object.freeze({ label: 'swarm_monitor', re: /\bswarm_monitor\b/ }),
  Object.freeze({ label: 'swarm{action:...}', re: /\bswarm\{\s*action:/ }),
]);

/** Patterns that indicate broken regex-truncated agent descriptions (e.g. `).bib`, `)(`, `()`). */
const MANGLED_DESC_RE = /\)\.[a-z]|\)\(|\(\s*\)/i;

const REQUIRED_CLAUDE_PRE_TOOLS = Object.freeze([
  'Write', 'Edit', 'MultiEdit', 'NotebookEdit', 'Bash', 'PowerShell', 'Read', 'Grep', 'Glob', 'Agent', 'swarm', 'mcp__.*__swarm',
]);
const REQUIRED_GEMINI_BEFORE_TOOLS = Object.freeze([
  'write_file', 'replace', 'read_file', 'run_shell_command', 'swarm', 'mcp__.*__swarm',
]);

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (e.isFile()) out.push(p);
  }
  return out;
}

function readJsonSafe(p, errors, label) {
  try {
    return JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch (err) {
    errors.push(`${label}: cannot parse ${p} (${err.message})`);
    return null;
  }
}

export function findAntigravityLeaks(text) {
  const hits = [];
  for (const { label, re } of ANTIGRAVITY_LEAK_CHECKS) {
    if (re.test(text)) hits.push(label);
  }
  return hits;
}

function hasBalancedParens(text) {
  let depth = 0;
  for (const ch of String(text || '')) {
    if (ch === '(') depth++;
    else if (ch === ')') {
      depth--;
      if (depth < 0) return false;
    }
  }
  return depth === 0;
}

function checkAgentDescription(host, fileLabel, description, errors) {
  const desc = String(description || '').trim();
  if (!desc) {
    errors.push(`${host}: ${fileLabel} has no description`);
    return;
  }
  if (desc.length > 400) {
    errors.push(`${host}: ${fileLabel} description is too long (${desc.length} > 400)`);
  }
  if (MANGLED_DESC_RE.test(desc) || !hasBalancedParens(desc)) {
    errors.push(`${host}: ${fileLabel} has mangled description: ${JSON.stringify(desc)}`);
  }
}

/**
 * Zero-dependency strict TOML parser for flat key=value documents (Codex `codex-agents/*.toml` and Gemini
 * `commands/*.toml`), validating basic/literal single- and multi-line strings, booleans, numbers, and arrays.
 */
export function parseSimpleToml(text) {
  const src = String(text || '').replace(/\r\n/g, '\n');
  const out = {};
  let i = 0;
  const n = src.length;

  const skipWsAndComments = () => {
    while (i < n) {
      if (src[i] === ' ' || src[i] === '\t' || src[i] === '\n') {
        i++;
      } else if (src[i] === '#') {
        while (i < n && src[i] !== '\n') i++;
      } else {
        break;
      }
    }
  };

  const skipInlineWs = () => {
    while (i < n && (src[i] === ' ' || src[i] === '\t')) i++;
  };

  const parseMultilineLiteral = () => {
    i += 3; // consume '''
    if (src[i] === '\n') i++; // TOML trims immediate newline after opening delimiter
    const end = src.indexOf("'''", i);
    if (end < 0) throw new Error("unterminated multiline literal string (''')");
    const val = src.slice(i, end);
    i = end + 3;
    return val;
  };

  const parseMultilineBasic = () => {
    i += 3; // consume """
    if (src[i] === '\n') i++;
    let buf = '';
    while (i < n) {
      if (src.startsWith('"""', i)) {
        i += 3;
        return buf;
      }
      if (src[i] === '\\') {
        if (src[i + 1] === '\n' || (src[i + 1] === ' ' && /^\\\s*\n/.test(src.slice(i)))) {
          const m = /^\\[\t ]*\n[\t \n]*/.exec(src.slice(i));
          if (m) {
            i += m[0].length;
            continue;
          }
        }
        const esc = src[i + 1];
        if (esc === undefined) throw new Error('unterminated escape in multiline basic string');
        const map = { n: '\n', r: '\r', t: '\t', '"': '"', '\\': '\\', b: '\b', f: '\f' };
        if (Object.hasOwn(map, esc)) {
          buf += map[esc];
          i += 2;
        } else {
          throw new Error(`invalid escape \\${esc} in multiline basic string`);
        }
      } else {
        buf += src[i++];
      }
    }
    throw new Error('unterminated multiline basic string (""")');
  };

  const parseBasicString = () => {
    const start = i;
    i++; // consume "
    while (i < n) {
      const ch = src[i];
      if (ch === '\n') throw new Error('unterminated basic string before newline');
      if (ch === '\\') {
        i += 2;
        continue;
      }
      if (ch === '"') {
        i++;
        return JSON.parse(src.slice(start, i));
      }
      i++;
    }
    throw new Error('unterminated basic string');
  };

  const parseLiteralString = () => {
    i++; // consume '
    const start = i;
    while (i < n && src[i] !== "'" && src[i] !== '\n') i++;
    if (src[i] !== "'") throw new Error('unterminated literal string');
    const val = src.slice(start, i);
    i++;
    return val;
  };

  const parseValue = () => {
    if (src.startsWith("'''", i)) return parseMultilineLiteral();
    if (src.startsWith('"""', i)) return parseMultilineBasic();
    if (src[i] === '"') return parseBasicString();
    if (src[i] === "'") return parseLiteralString();
    if (src[i] === '[') {
      i++;
      const arr = [];
      skipWsAndComments();
      while (i < n && src[i] !== ']') {
        arr.push(parseValue());
        skipWsAndComments();
        if (src[i] === ',') {
          i++;
          skipWsAndComments();
        } else if (src[i] !== ']') {
          throw new Error(`expected ',' or ']' in array near "${src.slice(i, i + 12)}"`);
        }
      }
      if (src[i] !== ']') throw new Error('unterminated array');
      i++;
      return arr;
    }
    const start = i;
    while (i < n && src[i] !== '\n' && src[i] !== '#' && src[i] !== ',' && src[i] !== ']') i++;
    const raw = src.slice(start, i).trim();
    if (raw === 'true') return true;
    if (raw === 'false') return false;
    if (/^[+-]?\d+(?:_\d+)*(?:\.\d+(?:_\d+)*)?$/.test(raw)) return Number(raw.replace(/_/g, ''));
    throw new Error(`invalid TOML value "${raw}"`);
  };

  while (true) {
    skipWsAndComments();
    if (i >= n) break;
    const keyMatch = /^([A-Za-z0-9_-]+)/.exec(src.slice(i));
    if (!keyMatch) throw new Error(`expected TOML key near "${src.slice(i, i + 20).replace(/\n/g, '\\n')}"`);
    const key = keyMatch[1];
    if (Object.hasOwn(out, key)) throw new Error(`duplicate TOML key "${key}"`);
    i += key.length;
    skipInlineWs();
    if (src[i] !== '=') throw new Error(`expected '=' after key "${key}"`);
    i++;
    skipInlineWs();
    out[key] = parseValue();
    skipInlineWs();
    if (src[i] === '#') {
      while (i < n && src[i] !== '\n') i++;
    }
    if (i < n && src[i] !== '\n') {
      throw new Error(`unexpected trailing token after "${key}": "${src.slice(i, i + 20)}"`);
    }
  }
  return out;
}

function hookCommands(hooksJson) {
  const out = [];
  for (const [event, groups] of Object.entries(hooksJson?.hooks || {})) {
    for (const g of Array.isArray(groups) ? groups : []) {
      for (const h of Array.isArray(g?.hooks) ? g.hooks : []) {
        out.push({
          event,
          matcher: typeof g?.matcher === 'string' ? g.matcher : '',
          text: [h.command, ...(h.args || []), h.commandWindows || ''].join(' '),
        });
      }
    }
  }
  return out;
}

function parseFrontmatterField(fm, key) {
  const m = new RegExp(`^${key}:\\s*(.+)$`, 'm').exec(fm);
  if (!m) return '';
  const raw = m[1].trim();
  if (raw.startsWith('"') && raw.endsWith('"')) {
    try {
      return JSON.parse(raw);
    } catch {
      return raw.slice(1, -1);
    }
  }
  return raw;
}

function checkCommon(host, bundleRoot, meta, errors) {
  const label = host;
  if (!fs.existsSync(bundleRoot)) {
    errors.push(`${label}: bundle not found at ${bundleRoot} (run scripts/build-targets.mjs first)`);
    return;
  }
  const bundle = readJsonSafe(path.join(bundleRoot, 'aps-bundle.json'), errors, label);
  if (bundle && (bundle.slug !== meta.slug || bundle.host !== host || bundle.version !== meta.version)) {
    errors.push(`${label}: aps-bundle.json mismatch (slug/host/version)`);
  }
  if (bundle && (typeof bundle.gitCommit !== 'string' || !bundle.gitCommit.trim())) {
    errors.push(`${label}: aps-bundle.json missing gitCommit`);
  }
  if (bundle && typeof bundle.gitCommitSha !== 'string') {
    errors.push(`${label}: aps-bundle.json missing gitCommitSha`);
  }
  for (const f of [
    'hooks/hook-entry.mjs',
    'hooks/pre-prompt-update.mjs',
    'hooks/aps-runtime-cli.mjs',
    'hooks/paper-tools-cli.mjs',
    'hooks/lib-swarm-scope.mjs',
    'hooks/lib-self-update.mjs',
    'hooks/lib-swarm-diagnostics.mjs',
    'hooks/lib-style-profiles.mjs',
    'hooks/lib-retro-audit.mjs',
    'hooks/lib-workflow-guide.mjs',
    `runtime/${host}.md`,
  ]) {
    if (!fs.existsSync(path.join(bundleRoot, ...f.split('/')))) errors.push(`${label}: missing ${f}`);
  }
  const skillsDir = path.join(bundleRoot, 'skills');
  const skillDirs = fs.existsSync(skillsDir) ? fs.readdirSync(skillsDir, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name) : [];
  const expected = [meta.slug, ...PAPER_SWARM_ROLES.map((r) => `${meta.slug}-${r}`)].sort();
  if (JSON.stringify(skillDirs.sort()) !== JSON.stringify(expected)) errors.push(`${label}: skills/ must contain exactly the 19 accept-paper-swarm skills`);
  for (const name of skillDirs) {
    const file = path.join(skillsDir, name, 'SKILL.md');
    if (!fs.existsSync(file)) {
      errors.push(`${label}: missing skills/${name}/SKILL.md`);
      continue;
    }
    const text = fs.readFileSync(file, 'utf8');
    let parsed;
    try {
      parsed = parseSkill(text);
    } catch (err) {
      errors.push(`${label}: skills/${name}/SKILL.md ${err.message}`);
      continue;
    }
    if (parsed.name !== name) errors.push(`${label}: skills/${name} frontmatter name is "${parsed.name}"`);
    if (!parsed.description || parsed.description.length > SKILL_DESCRIPTION_MAX) errors.push(`${label}: skills/${name} description length ${parsed.description.length} (1..${SKILL_DESCRIPTION_MAX})`);
    if (MANGLED_DESC_RE.test(parsed.description) || !hasBalancedParens(parsed.description)) {
      errors.push(`${label}: skills/${name} has mangled description: ${JSON.stringify(parsed.description)}`);
    }
    if (!parsed.body.includes(`runtime/${host}.md`)) errors.push(`${label}: skills/${name} lacks the host preface pointing at runtime/${host}.md`);
  }
  // Zero residual Antigravity primitives across all compiled skills/** markdown files (SKILL.md + references/*.md)
  if (fs.existsSync(skillsDir)) {
    for (const f of walk(skillsDir)) {
      if (!/\.md$/i.test(f)) continue;
      const rel = path.relative(bundleRoot, f).replace(/\\/g, '/');
      const leaks = findAntigravityLeaks(fs.readFileSync(f, 'utf8'));
      if (leaks.length) errors.push(`${label}: residual Antigravity primitive(s) [${leaks.join(', ')}] in ${rel}`);
    }
  }
  for (const f of walk(bundleRoot)) {
    if (!TEXT_EXT_RE.test(f)) continue;
    const text = fs.readFileSync(f, 'utf8');
    const rel = path.relative(bundleRoot, f);
    if (PLACEHOLDER_RE.test(text) && !rel.startsWith(`hooks${path.sep}`)) errors.push(`${label}: unresolved placeholder ${PLACEHOLDER_RE.exec(text)[0]} in ${rel}`);
    if (HOME_LITERAL_RE.test(text)) errors.push(`${label}: personal home-directory literal in ${rel}`);
  }
}

function checkAgentsMd(host, dir, meta, errors, requiredFmKeys = []) {
  for (const role of PAPER_SWARM_ROLES) {
    const fileName = `${agentNameForRole(role)}.md`;
    const f = path.join(dir, fileName);
    if (!fs.existsSync(f)) {
      errors.push(`${host}: missing agent ${fileName}`);
      continue;
    }
    const text = fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
    const fmMatch = /^---\n([\s\S]*?)\n---\n/.exec(text);
    if (!fmMatch) {
      errors.push(`${host}: ${fileName} missing YAML frontmatter`);
      continue;
    }
    const fm = fmMatch[1];
    if (!new RegExp(`^name:\\s*${agentNameForRole(role)}\\s*$`, 'm').test(fm)) {
      errors.push(`${host}: ${fileName} frontmatter name mismatch`);
    }
    checkAgentDescription(host, fileName, parseFrontmatterField(fm, 'description'), errors);
    for (const key of requiredFmKeys) {
      if (!new RegExp(`^${key}:`, 'm').test(fm)) {
        errors.push(`${host}: ${fileName} frontmatter lacks "${key}"`);
      }
    }
  }
}

function checkHooks(host, bundleRoot, requiredEvents, errors) {
  const hooks = readJsonSafe(path.join(bundleRoot, 'hooks', 'hooks.json'), errors, host);
  if (!hooks) return null;
  const cmds = hookCommands(hooks);
  for (const ev of requiredEvents) {
    const c = cmds.find((x) => x.event === ev);
    if (!c) errors.push(`${host}: hooks.json has no ${ev} handler`);
    else if (!c.text.includes('hook-entry.mjs') || !c.text.includes(host)) errors.push(`${host}: ${ev} handler must call hook-entry.mjs with host ${host}`);
  }
  return { hooks, cmds };
}

export function checkPrePromptHook(host, cmds, eventName, errors) {
  const c = (Array.isArray(cmds) ? cmds : []).find((x) => x.event === eventName);
  if (!c) {
    errors.push(`${host}: hooks.json has no ${eventName} handler`);
    return;
  }
  if (!c.text.includes('pre-prompt-update.mjs') || !c.text.includes(`--host ${host}`)) {
    errors.push(`${host}: ${eventName} handler must call pre-prompt-update.mjs with --host ${host}`);
  }
  if (host === 'claude-code' && !c.text.includes('${CLAUDE_PLUGIN_ROOT}')) {
    errors.push(`${host}: ${eventName} handler must reference \${CLAUDE_PLUGIN_ROOT}`);
  }
  if (host === 'gemini-cli' && !c.text.includes('${extensionPath}')) {
    errors.push(`${host}: ${eventName} handler must reference \${extensionPath}`);
  }
}

function checkMatcherTokens(host, event, matcher, requiredTokens, errors) {
  const parts = new Set(String(matcher || '').split('|').map((s) => s.trim()).filter(Boolean));
  const missing = requiredTokens.filter((t) => !parts.has(t));
  if (missing.length) {
    errors.push(`${host}: ${event} matcher "${matcher}" is missing required tool(s): ${missing.join(', ')}`);
  }
}

function checkClaude(outRoot, meta, errors) {
  const host = 'claude-code';
  const root = path.join(outRoot, meta.slug);
  checkCommon(host, root, meta, errors);
  const manifest = readJsonSafe(path.join(root, '.claude-plugin', 'plugin.json'), errors, host);
  if (manifest && (manifest.name !== meta.slug || manifest.version !== meta.version)) errors.push(`${host}: .claude-plugin/plugin.json name/version mismatch`);
  checkAgentsMd(host, path.join(root, 'agents'), meta, errors, ['disallowedTools', 'maxTurns']);
  // Verify 18 internal role skills set `user-invocable: false` and do NOT set `disable-model-invocation: true`
  for (const role of PAPER_SWARM_ROLES) {
    const skillPath = path.join(root, 'skills', `${meta.slug}-${role}`, 'SKILL.md');
    if (!fs.existsSync(skillPath)) continue;
    const parsed = parseSkill(fs.readFileSync(skillPath, 'utf8'));
    if (!/^user-invocable:\s*false\s*$/m.test(parsed.frontmatter)) {
      errors.push(`${host}: skills/${meta.slug}-${role}/SKILL.md must set user-invocable: false`);
    }
    if (/^disable-model-invocation:\s*true\s*$/m.test(parsed.frontmatter)) {
      errors.push(`${host}: skills/${meta.slug}-${role}/SKILL.md must not set disable-model-invocation: true`);
    }
  }
  const cmdStart = path.join(root, 'commands', 'start.md');
  if (!fs.existsSync(cmdStart)) errors.push(`${host}: missing commands/start.md`);
  else if (!fs.readFileSync(cmdStart, 'utf8').includes('${CLAUDE_PLUGIN_ROOT}/hooks/aps-runtime-cli.mjs')) {
    errors.push(`${host}: commands/start.md must specify \${CLAUDE_PLUGIN_ROOT}/hooks/aps-runtime-cli.mjs`);
  }
  const hookRes = checkHooks(host, root, ['PreToolUse', 'SubagentStart', 'SubagentStop', 'Stop', 'TeammateIdle', 'TaskCompleted'], errors);
  if (hookRes) {
    const pre = hookRes.cmds.find((c) => c.event === 'PreToolUse');
    if (pre) checkMatcherTokens(host, 'PreToolUse', pre.matcher, REQUIRED_CLAUDE_PRE_TOOLS, errors);
    checkPrePromptHook(host, hookRes.cmds, 'UserPromptSubmit', errors);
  }
  const mkt = readJsonSafe(path.join(outRoot, '.claude-plugin', 'marketplace.json'), errors, host);
  if (mkt) {
    if (!mkt.description || !String(mkt.description).trim()) {
      errors.push(`${host}: .claude-plugin/marketplace.json must include a non-empty description`);
    }
    if (!(mkt.plugins || []).some((p) => p.name === meta.slug && p.source === `./${meta.slug}`)) {
      errors.push(`${host}: marketplace.json does not list ./${meta.slug}`);
    }
  }
}

function checkCodex(outRoot, meta, errors) {
  const host = 'codex';
  const root = path.join(outRoot, meta.slug);
  checkCommon(host, root, meta, errors);
  const manifest = readJsonSafe(path.join(root, 'plugin.json'), errors, host);
  if (manifest) {
    if (manifest.name !== meta.slug || manifest.version !== meta.version) errors.push(`${host}: plugin.json name/version mismatch`);
    if (manifest.extensions?.['com.openai']?.hooks) errors.push(`${host}: plugin.json must not declare plugin hooks (Codex CLI ignores them; guards are installed per workspace)`);
  }
  if (!fs.existsSync(path.join(root, 'hooks', 'hook-entry.mjs')) || !fs.existsSync(path.join(root, 'hooks', 'core', 'codex-workspace.mjs'))) {
    errors.push(`${host}: bundle must ship hooks/hook-entry.mjs and hooks/core/codex-workspace.mjs for workspace-level hooks`);
  }
  const coordYaml = path.join(root, 'skills', meta.slug, 'agents', 'openai.yaml');
  if (!fs.existsSync(coordYaml)) {
    errors.push(`${host}: coordinator skill must ship skills/${meta.slug}/agents/openai.yaml`);
  } else {
    const y = fs.readFileSync(coordYaml, 'utf8');
    if (!/allow_implicit_invocation:\s*true/.test(y) || !/^interface:/m.test(y)) {
      errors.push(`${host}: coordinator skills/${meta.slug}/agents/openai.yaml must include interface metadata and allow_implicit_invocation: true`);
    }
  }
  for (const role of PAPER_SWARM_ROLES) {
    const expectedName = agentNameForRole(role);
    const f = path.join(root, 'codex-agents', `${expectedName}.toml`);
    if (!fs.existsSync(f)) {
      errors.push(`${host}: missing codex-agents/${expectedName}.toml`);
      continue;
    }
    const text = fs.readFileSync(f, 'utf8');
    let parsed;
    try {
      parsed = parseSimpleToml(text);
    } catch (err) {
      errors.push(`${host}: invalid TOML syntax in codex-agents/${expectedName}.toml (${err.message})`);
      continue;
    }
    if (parsed.name !== expectedName) errors.push(`${host}: codex-agents/${expectedName}.toml name mismatch ("${parsed.name}")`);
    checkAgentDescription(host, `codex-agents/${expectedName}.toml`, parsed.description, errors);
    if (typeof parsed.developer_instructions !== 'string' || !parsed.developer_instructions.trim()) {
      errors.push(`${host}: codex-agents/${expectedName}.toml lacks non-empty developer_instructions`);
    }
    const openai = path.join(root, 'skills', `${meta.slug}-${role}`, 'agents', 'openai.yaml');
    if (!fs.existsSync(openai) || !/allow_implicit_invocation:\s*false/.test(fs.readFileSync(openai, 'utf8'))) {
      errors.push(`${host}: role skill ${role} must disable implicit invocation in agents/openai.yaml`);
    }
  }
  const mkt = readJsonSafe(path.join(outRoot, '.agents', 'plugins', 'marketplace.json'), errors, host);
  const entry = mkt && (mkt.plugins || []).find((p) => p.name === meta.slug);
  if (!entry || entry.source?.path !== `./${meta.slug}` || !entry.policy?.installation || !entry.policy?.authentication || !entry.category) {
    errors.push(`${host}: .agents/plugins/marketplace.json entry needs source.path, policy.installation, policy.authentication and category`);
  }
}

function checkGemini(outRoot, meta, errors) {
  const host = 'gemini-cli';
  const root = path.join(outRoot, meta.slug);
  checkCommon(host, root, meta, errors);
  const manifest = readJsonSafe(path.join(root, 'gemini-extension.json'), errors, host);
  if (manifest && (manifest.name !== meta.slug || manifest.version !== meta.version || manifest.contextFileName !== 'GEMINI.md')) {
    errors.push(`${host}: gemini-extension.json name/version/contextFileName mismatch`);
  }
  if (!fs.existsSync(path.join(root, 'GEMINI.md'))) errors.push(`${host}: missing GEMINI.md`);
  checkAgentsMd(host, path.join(root, 'agents'), meta, errors, ['max_turns', 'timeout_mins', 'tools']);
  const cmdToml = path.join(root, 'commands', `${meta.slug}.toml`);
  if (!fs.existsSync(cmdToml)) {
    errors.push(`${host}: missing commands/${meta.slug}.toml`);
  } else {
    try {
      const parsed = parseSimpleToml(fs.readFileSync(cmdToml, 'utf8'));
      if (typeof parsed.prompt !== 'string' || !parsed.prompt.includes('aps-runtime-cli.mjs')) {
        errors.push(`${host}: commands/${meta.slug}.toml prompt must include explicit aps-runtime-cli.mjs path`);
      }
    } catch (err) {
      errors.push(`${host}: invalid TOML syntax in commands/${meta.slug}.toml (${err.message})`);
    }
  }
  const hookRes = checkHooks(host, root, ['BeforeTool', 'AfterAgent'], errors);
  if (hookRes) {
    const before = hookRes.cmds.find((c) => c.event === 'BeforeTool');
    if (before) checkMatcherTokens(host, 'BeforeTool', before.matcher, REQUIRED_GEMINI_BEFORE_TOOLS, errors);
    checkPrePromptHook(host, hookRes.cmds, 'BeforeAgent', errors);
  }
  const hooksText = fs.existsSync(path.join(root, 'hooks', 'hooks.json')) ? fs.readFileSync(path.join(root, 'hooks', 'hooks.json'), 'utf8') : '';
  if (hooksText && !hooksText.includes('${extensionPath}')) errors.push(`${host}: hook commands must use \${extensionPath}`);
}

const CHECKERS = Object.freeze({ 'claude-code': checkClaude, codex: checkCodex, 'gemini-cli': checkGemini });

function isCliMissing(r) {
  return Boolean(r.error) || (r.status !== 0 && /not recognized|not found|ENOENT/i.test(`${r.stderr || ''}${r.error?.message || ''}`));
}

function validateClaudeWithCli(outRoot, bundleRoot, errors, warnings) {
  const targets = [
    ['marketplace', outRoot],
    ['plugin', bundleRoot],
  ];
  for (const [kind, dir] of targets) {
    const args = ['plugin', 'validate', dir, '--json', '--strict'];
    const r = spawnCliSync('claude', args, { encoding: 'utf8' });
    if (isCliMissing(r)) {
      warnings.push('claude-code: claude CLI not available; skipped external validation');
      return;
    }
    const shown = ['claude', ...args].map(quoteForShell).join(' ');
    let report = null;
    try {
      report = JSON.parse(String(r.stdout || '').trim());
    } catch {
      report = null;
    }
    const manifestErrors = Array.isArray(report?.manifest?.errors) ? report.manifest.errors : [];
    const manifestWarnings = Array.isArray(report?.manifest?.warnings) ? report.manifest.warnings : [];
    if (r.status !== 0 || (report && report.success !== true) || manifestErrors.length > 0 || manifestWarnings.length > 0) {
      const detail = report
        ? JSON.stringify({ success: report.success, errors: manifestErrors, warnings: manifestWarnings })
        : `${r.stdout || ''}${r.stderr || ''}`.trim();
      errors.push(`claude-code (${kind}): \`${shown}\` failed:\n${detail}`);
    }
  }
}

function validateCodexWithCli(errors, warnings) {
  const ver = spawnCliSync('codex', ['--version'], { encoding: 'utf8' });
  if (isCliMissing(ver)) {
    warnings.push('codex: codex CLI not available; skipped external smoke check');
    return;
  }
  if (ver.status !== 0) {
    errors.push(`codex: \`codex --version\` failed:\n${(ver.stdout || '') + (ver.stderr || '')}`.trim());
    return;
  }
  const m = /\b(\d+)\.(\d+)\.(\d+)\b/.exec(`${ver.stdout || ''} ${ver.stderr || ''}`);
  if (m) {
    const [maj, min] = [Number(m[1]), Number(m[2])];
    if (maj === 0 && min < 173) {
      warnings.push(`codex: codex-cli ${m[0]} is older than verified minimum 0.173.0`);
    }
  }
  const help = spawnCliSync('codex', ['plugin', '--help'], { encoding: 'utf8' });
  if (help.status !== 0) {
    errors.push(`codex: \`codex plugin --help\` smoke check failed:\n${(help.stdout || '') + (help.stderr || '')}`.trim());
  }
}

function validateGeminiWithCli(bundleRoot, errors, warnings) {
  const args = ['extensions', 'validate', bundleRoot];
  const r = spawnCliSync('gemini', args, { encoding: 'utf8' });
  if (isCliMissing(r)) {
    warnings.push('gemini-cli: gemini CLI not available; skipped external validation');
    return;
  }
  if (r.status !== 0) {
    const shown = ['gemini', ...args].map(quoteForShell).join(' ');
    errors.push(`gemini-cli: \`${shown}\` failed:\n${(r.stdout || '') + (r.stderr || '')}`.trim());
  }
}

function runExternal(host, outRoot, bundleRoot, errors, warnings) {
  if (host === 'claude-code') validateClaudeWithCli(outRoot, bundleRoot, errors, warnings);
  else if (host === 'codex') validateCodexWithCli(errors, warnings);
  else if (host === 'gemini-cli') validateGeminiWithCli(bundleRoot, errors, warnings);
}

export function validateTargets({ hosts = BUILDABLE_HOSTS, out = path.join(REPO_ROOT, 'dist'), withCli = false } = {}) {
  const meta = sourceMeta();
  const errors = [];
  const warnings = [];
  for (const h of hosts) {
    const host = normalizeHost(h);
    if (!host || !Object.hasOwn(CHECKERS, host)) {
      errors.push(`unsupported host "${h}"`);
      continue;
    }
    const outRoot = path.join(path.resolve(out), host);
    const bundleRoot = path.join(outRoot, meta.slug);
    CHECKERS[host](outRoot, meta, errors);
    if (withCli) runExternal(host, outRoot, bundleRoot, errors, warnings);
  }
  return { ok: errors.length === 0, errors, warnings };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename);
if (isMain) {
  const flags = parseSafeFlags(process.argv.slice(2));
  const hostFlag = String(flags.host || 'all');
  const hosts = hostFlag === 'all' ? BUILDABLE_HOSTS : hostFlag.split(',').map((s) => s.trim()).filter(Boolean);
  const res = validateTargets({ hosts, out: flags.out ? String(flags.out) : undefined, withCli: Boolean(flags['with-cli']) });
  for (const w of res.warnings) console.warn(`WARN  ${w}`);
  for (const e of res.errors) console.error(`ERROR ${e}`);
  console.log(res.ok ? `Target validation PASSED (${hosts.join(', ')})` : `Target validation FAILED (${res.errors.length} error(s))`);
  process.exit(res.ok ? 0 : 1);
}
