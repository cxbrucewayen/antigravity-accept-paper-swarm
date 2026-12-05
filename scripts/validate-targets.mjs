#!/usr/bin/env node
/**
 * Validates the per-host bundles produced by scripts/build-targets.mjs.
 *
 *   node scripts/validate-targets.mjs [--host claude-code|codex|gemini-cli|all] [--out <dir>] [--with-cli]
 *
 * Structural checks always run (manifests, 19 skills with host preface and <=1024-char descriptions, 18 role agents,
 * hook configs wired to hook-entry.mjs with the right --host, runtime guide, no unresolved {{PLACEHOLDERS}}, no
 * personal home-directory literals). `--with-cli` additionally runs `claude plugin validate` and
 * `gemini extensions validate` when those CLIs are installed.
 */
import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { PAPER_SWARM_ROLES, parseSafeFlags } from '../plugin/hooks/lib-swarm-scope.mjs';
import { agentNameForRole, normalizeHost } from '../plugin/hooks/core/host-profile.mjs';
import { BUILDABLE_HOSTS, REPO_ROOT, SKILL_DESCRIPTION_MAX, parseSkill, sourceMeta } from './build-targets.mjs';

const TEXT_EXT_RE = /\.(md|mjs|js|json|toml|yaml|yml|tmpl|txt|sty|tex)$/i;
const HOME_LITERAL_RE = /(?:[A-Za-z]:[\\/]+Users[\\/]+[A-Za-z0-9._-]+|\/Users\/[A-Za-z0-9._-]+\/|\/home\/[A-Za-z0-9._-]+\/)/;
const PLACEHOLDER_RE = /\{\{[A-Z_]+\}\}/;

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

function hookCommands(hooksJson) {
  const out = [];
  for (const [event, groups] of Object.entries(hooksJson?.hooks || {})) {
    for (const g of Array.isArray(groups) ? groups : []) {
      for (const h of Array.isArray(g?.hooks) ? g.hooks : []) out.push({ event, text: [h.command, ...(h.args || []), h.commandWindows || ''].join(' ') });
    }
  }
  return out;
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
  for (const f of ['hooks/hook-entry.mjs', 'hooks/aps-runtime-cli.mjs', 'hooks/paper-tools-cli.mjs', 'hooks/lib-swarm-scope.mjs', `runtime/${host}.md`]) {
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
    if (!parsed.body.includes(`runtime/${host}.md`)) errors.push(`${label}: skills/${name} lacks the host preface pointing at runtime/${host}.md`);
  }
  for (const f of walk(bundleRoot)) {
    if (!TEXT_EXT_RE.test(f)) continue;
    const text = fs.readFileSync(f, 'utf8');
    const rel = path.relative(bundleRoot, f);
    if (PLACEHOLDER_RE.test(text) && !rel.startsWith(`hooks${path.sep}`)) errors.push(`${label}: unresolved placeholder ${PLACEHOLDER_RE.exec(text)[0]} in ${rel}`);
    if (HOME_LITERAL_RE.test(text)) errors.push(`${label}: personal home-directory literal in ${rel}`);
  }
}

function checkAgentsMd(host, dir, meta, errors) {
  for (const role of PAPER_SWARM_ROLES) {
    const f = path.join(dir, `${agentNameForRole(role)}.md`);
    if (!fs.existsSync(f)) {
      errors.push(`${host}: missing agent ${path.basename(f)}`);
      continue;
    }
    const text = fs.readFileSync(f, 'utf8');
    if (!new RegExp(`^name:\\s*${agentNameForRole(role)}\\s*$`, 'm').test(text)) errors.push(`${host}: ${path.basename(f)} frontmatter name mismatch`);
    if (!/^description:\s*\S/m.test(text)) errors.push(`${host}: ${path.basename(f)} has no description`);
  }
}

function checkHooks(host, bundleRoot, requiredEvents, errors) {
  const hooks = readJsonSafe(path.join(bundleRoot, 'hooks', 'hooks.json'), errors, host);
  if (!hooks) return;
  const cmds = hookCommands(hooks);
  for (const ev of requiredEvents) {
    const c = cmds.find((x) => x.event === ev);
    if (!c) errors.push(`${host}: hooks.json has no ${ev} handler`);
    else if (!c.text.includes('hook-entry.mjs') || !c.text.includes(host)) errors.push(`${host}: ${ev} handler must call hook-entry.mjs with host ${host}`);
  }
}

function checkClaude(outRoot, meta, errors) {
  const host = 'claude-code';
  const root = path.join(outRoot, meta.slug);
  checkCommon(host, root, meta, errors);
  const manifest = readJsonSafe(path.join(root, '.claude-plugin', 'plugin.json'), errors, host);
  if (manifest && (manifest.name !== meta.slug || manifest.version !== meta.version)) errors.push(`${host}: .claude-plugin/plugin.json name/version mismatch`);
  checkAgentsMd(host, path.join(root, 'agents'), meta, errors);
  if (!fs.existsSync(path.join(root, 'commands', 'start.md'))) errors.push(`${host}: missing commands/start.md`);
  checkHooks(host, root, ['PreToolUse', 'SubagentStop', 'Stop'], errors);
  const mkt = readJsonSafe(path.join(outRoot, '.claude-plugin', 'marketplace.json'), errors, host);
  if (mkt && !(mkt.plugins || []).some((p) => p.name === meta.slug && p.source === `./${meta.slug}`)) errors.push(`${host}: marketplace.json does not list ./${meta.slug}`);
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
  for (const role of PAPER_SWARM_ROLES) {
    const f = path.join(root, 'codex-agents', `${agentNameForRole(role)}.toml`);
    if (!fs.existsSync(f)) {
      errors.push(`${host}: missing codex-agents/${path.basename(f)}`);
      continue;
    }
    const text = fs.readFileSync(f, 'utf8');
    for (const key of ['name', 'description', 'developer_instructions']) {
      if (!new RegExp(`^${key}\\s*=`, 'm').test(text)) errors.push(`${host}: ${path.basename(f)} lacks ${key}`);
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
  checkAgentsMd(host, path.join(root, 'agents'), meta, errors);
  if (!fs.existsSync(path.join(root, 'commands', `${meta.slug}.toml`))) errors.push(`${host}: missing commands/${meta.slug}.toml`);
  checkHooks(host, root, ['BeforeTool', 'AfterAgent'], errors);
  const hooksText = fs.existsSync(path.join(root, 'hooks', 'hooks.json')) ? fs.readFileSync(path.join(root, 'hooks', 'hooks.json'), 'utf8') : '';
  if (hooksText && !hooksText.includes('${extensionPath}')) errors.push(`${host}: hook commands must use \${extensionPath}`);
}

const CHECKERS = Object.freeze({ 'claude-code': checkClaude, codex: checkCodex, 'gemini-cli': checkGemini });

function runExternal(host, bundleRoot, errors, warnings) {
  const isWin = process.platform === 'win32';
  const spec = host === 'claude-code' ? ['claude', ['plugin', 'validate', bundleRoot]] : host === 'gemini-cli' ? ['gemini', ['extensions', 'validate', bundleRoot]] : null;
  if (!spec) return;
  const [bin, args] = spec;
  const cmdline = [bin, ...args].map((a) => (/\s/.test(a) ? `"${a}"` : a)).join(' ');
  const r = isWin ? spawnSync(cmdline, { encoding: 'utf8', shell: true }) : spawnSync(bin, args, { encoding: 'utf8' });
  if (r.error || (r.status !== 0 && /not recognized|not found|ENOENT/i.test(`${r.stderr}${r.error?.message || ''}`))) {
    warnings.push(`${host}: ${bin} CLI not available; skipped external validation`);
    return;
  }
  if (r.status !== 0) errors.push(`${host}: \`${cmdline}\` failed:\n${(r.stdout || '') + (r.stderr || '')}`.trim());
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
    CHECKERS[host](outRoot, meta, errors);
    if (withCli) runExternal(host, path.join(outRoot, meta.slug), errors, warnings);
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
