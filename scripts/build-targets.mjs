#!/usr/bin/env node
/**
 * Builds per-host bundles of accept-paper-swarm from `plugin/` (the Antigravity bundle and single source of
 * truth) plus the `hosts/<host>/` overlays.
 *
 *   node scripts/build-targets.mjs [--host claude-code|codex|gemini-cli|all] [--out <dir>]
 *
 * Output (default `dist/`, git-ignored):
 *   dist/claude-code/                 local marketplace root (.claude-plugin/marketplace.json)
 *     accept-paper-swarm/             Claude Code plugin (.claude-plugin/plugin.json, skills/, agents/, commands/, hooks/)
 *   dist/codex/                       local marketplace root (.agents/plugins/marketplace.json)
 *     accept-paper-swarm/             Codex plugin (plugin.json, skills/, hooks/) + codex-agents/*.toml
 *   dist/gemini-cli/
 *     accept-paper-swarm/             Gemini CLI extension (gemini-extension.json, GEMINI.md, skills/, agents/, commands/, hooks/)
 *
 * Skill bodies are copied verbatim; each SKILL.md only gains a one-paragraph host preface pointing at
 * `runtime/<host>.md`, and its frontmatter description is rewritten for the host (coordinator: full trigger
 * description without the Antigravity-only "/swarm" gate; roles: one short internal line).
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { PAPER_SWARM_ROLES, parseSafeFlags } from '../plugin/hooks/lib-swarm-scope.mjs';
import { ROLE_CONTRACTS } from '../plugin/hooks/stop-gate.mjs';
import { HOST_PROFILES, agentNameForRole, normalizeHost } from '../plugin/hooks/core/host-profile.mjs';

export const REPO_ROOT = path.resolve(import.meta.dirname, '..');
export const PLUGIN_DIR = path.join(REPO_ROOT, 'plugin');
export const HOSTS_DIR = path.join(REPO_ROOT, 'hosts');
export const BUILDABLE_HOSTS = Object.freeze(['claude-code', 'codex', 'gemini-cli']);
export const SKILL_DESCRIPTION_MAX = 1024;
/** Scholarly metadata APIs that `paper-tools-cli lit-lookup` contacts (declared for host network transparency). */
export const SCHOLARLY_API_HOSTS = Object.freeze(['api.crossref.org', 'api.openalex.org', 'export.arxiv.org', 'api.unpaywall.org']);

const COORDINATOR_DESCRIPTION =
  'Coordinator skill for the accept-paper-swarm clean-room academic swarm ({{VERSION}}). Use when the user names ' +
  'accept-paper-swarm or asks for one of its five academic modes: (A) full submission-ready LaTeX paper from exemplar ' +
  'PDFs or a writing-standards pack, code, experiment results and literature; (B) batch PDF-to-Markdown conversion with ' +
  '300 DPI page verification; (C) reusable per-chapter writing-standard pack distillation; (D) .bib authenticity, ' +
  'retraction and citation-context audit; (E) strictly scoped post-review or advisor LaTeX revision with a pure-blue ' +
  'marked PDF and point-by-point response letter. Runs in the main agent and dispatches the aps-<role> specialist subagents.';

// ---------------------------------------------------------------------------------------------
// Small fs / text helpers
// ---------------------------------------------------------------------------------------------

function readText(p) {
  return fs.readFileSync(p, 'utf8');
}

function readJson(p) {
  return JSON.parse(readText(p));
}

function writeText(dest, content) {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, content.endsWith('\n') ? content : `${content}\n`, 'utf8');
}

function writeJson(dest, data) {
  writeText(dest, JSON.stringify(data, null, 2));
}

function copyDir(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.name === '.DS_Store') continue;
    const s = path.join(src, e.name);
    const d = path.join(dest, e.name);
    if (e.isDirectory()) copyDir(s, d);
    else if (e.isFile()) fs.copyFileSync(s, d);
  }
}

/** Replaces `{{KEY}}` placeholders; throws on any placeholder left unresolved. */
export function render(template, vars) {
  const out = template.replace(/\{\{([A-Z_]+)\}\}/g, (m, key) => {
    if (!Object.hasOwn(vars, key)) throw new Error(`render: no value for placeholder ${m}`);
    return String(vars[key]);
  });
  return out;
}

function yamlFolded(key, text, width = 100) {
  const words = String(text).replace(/\s+/g, ' ').trim().split(' ');
  const lines = [];
  let cur = '';
  for (const w of words) {
    if (cur && `${cur} ${w}`.length > width) {
      lines.push(cur);
      cur = w;
    } else {
      cur = cur ? `${cur} ${w}` : w;
    }
  }
  if (cur) lines.push(cur);
  return `${key}: >-\n${lines.map((l) => `  ${l}`).join('\n')}`;
}

function tomlString(text) {
  return JSON.stringify(String(text));
}

function tomlMultiline(text) {
  if (String(text).includes("'''")) throw new Error("tomlMultiline: text must not contain '''");
  return `'''\n${text}\n'''`;
}

/** Parses a SKILL.md into its frontmatter fields (name + folded description) and body. */
export function parseSkill(text) {
  const m = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(text.replace(/\r\n/g, '\n'));
  if (!m) throw new Error('SKILL.md without frontmatter');
  const fm = m[1];
  const name = /^name:\s*(.+)$/m.exec(fm)?.[1]?.trim() || '';
  let description = '';
  const folded = /^description:\s*>-?\s*\n((?:[ \t]+.*(?:\n|$))+)/m.exec(fm);
  if (folded) description = folded[1].split('\n').map((s) => s.trim()).filter(Boolean).join(' ');
  else description = /^description:\s*(.+)$/m.exec(fm)?.[1]?.trim() || '';
  return { name, description, body: m[2] };
}

function firstSentence(text, max = 170) {
  const s = String(text).replace(/\s+/g, ' ').trim();
  const cut = s.search(/\.\s|\.$/);
  let first = cut > 0 ? s.slice(0, cut) : s;
  if (first.length > max) first = `${first.slice(0, max - 1).replace(/\s+\S*$/, '')}…`;
  return first;
}

function roleSummary(role) {
  const { description } = parseSkill(readText(path.join(PLUGIN_DIR, 'skills', `accept-paper-swarm-${role}`, 'SKILL.md')));
  return firstSentence(description.replace(/\s+for\s+(?:the\s+)?accept-paper-swarm\b[^(.;]*/i, ''));
}

// ---------------------------------------------------------------------------------------------
// Source metadata
// ---------------------------------------------------------------------------------------------

export function sourceMeta() {
  const pkg = readJson(path.join(REPO_ROOT, 'package.json'));
  const manifest = readJson(path.join(PLUGIN_DIR, 'plugin.json'));
  return {
    slug: manifest.name,
    displayName: manifest.displayName || manifest.name,
    version: pkg.version,
    author: manifest.author || {},
    homepage: manifest.homepage || pkg.homepage || '',
    repository: typeof manifest.repository === 'string' ? manifest.repository : manifest.repository?.url || '',
    license: pkg.license || 'MIT',
    keywords: ['academic-writing', 'latex', 'bibtex', 'multi-agent', 'swarm', 'paper-revision'],
    description:
      'Clean-room academic paper swarm: 1 coordinator + 18 specialist subagents and 17 deterministic CLI tools for ' +
      'LaTeX paper writing, PDF-to-Markdown conversion, writing-standard distillation, BibTeX verification and strictly ' +
      'scoped post-review revision with response letters (Modes A-E), under zero-trust file ownership.',
  };
}

// ---------------------------------------------------------------------------------------------
// Common bundle content
// ---------------------------------------------------------------------------------------------

function hostVars(host, meta) {
  return {
    HOST: host,
    HOST_LABEL: HOST_PROFILES[host].label,
    SLUG: meta.slug,
    VERSION: `v${meta.version}`,
  };
}

function skillDescriptionFor(host, skillName, meta) {
  if (skillName === meta.slug) return render(COORDINATOR_DESCRIPTION, hostVars(host, meta));
  const role = skillName.slice(`${meta.slug}-`.length);
  return `Internal accept-paper-swarm role spec for the ${role} specialist (${roleSummary(role)}). Loaded by the ${agentNameForRole(role)} subagent dispatched by the accept-paper-swarm coordinator; do not invoke directly.`;
}

function buildSkills(host, bundleRoot, meta) {
  const preface = render(readText(path.join(HOSTS_DIR, '_shared', 'skill-preface.md')), hostVars(host, meta)).trim();
  const srcSkills = path.join(PLUGIN_DIR, 'skills');
  const names = fs.readdirSync(srcSkills, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort();
  for (const name of names) {
    const destDir = path.join(bundleRoot, 'skills', name);
    copyDir(path.join(srcSkills, name), destDir);
    const parsed = parseSkill(readText(path.join(srcSkills, name, 'SKILL.md')));
    if (parsed.name !== name) throw new Error(`skill ${name}: frontmatter name "${parsed.name}" does not match its folder`);
    const description = skillDescriptionFor(host, name, meta);
    if (description.length > SKILL_DESCRIPTION_MAX) throw new Error(`skill ${name}: ${host} description is ${description.length} chars`);
    const body = parsed.body.replace(/^\n+/, '');
    const firstHeading = body.search(/^# /m);
    const injected = firstHeading >= 0
      ? `${body.slice(0, body.indexOf('\n', firstHeading) + 1)}\n${preface}\n${body.slice(body.indexOf('\n', firstHeading) + 1)}`
      : `${preface}\n\n${body}`;
    writeText(path.join(destDir, 'SKILL.md'), `---\nname: ${name}\n${yamlFolded('description', description)}\n---\n\n${injected}`);
  }
  return names;
}

function buildCommon(host, bundleRoot, meta) {
  fs.rmSync(bundleRoot, { recursive: true, force: true });
  fs.mkdirSync(bundleRoot, { recursive: true });
  copyDir(path.join(PLUGIN_DIR, 'hooks'), path.join(bundleRoot, 'hooks'));
  copyDir(path.join(PLUGIN_DIR, 'assets'), path.join(bundleRoot, 'assets'));
  const skills = buildSkills(host, bundleRoot, meta);
  const runtime = `${readText(path.join(HOSTS_DIR, host, 'runtime.md')).trimEnd()}\n\n---\n\n${readText(path.join(HOSTS_DIR, '_shared', 'runtime-common.md')).trim()}`;
  writeText(path.join(bundleRoot, 'runtime', `${host}.md`), render(runtime, hostVars(host, meta)));
  const license = path.join(REPO_ROOT, 'LICENSE');
  if (fs.existsSync(license)) fs.copyFileSync(license, path.join(bundleRoot, 'LICENSE'));
  writeJson(path.join(bundleRoot, 'aps-bundle.json'), {
    slug: meta.slug,
    host,
    version: meta.version,
    source: 'plugin/ + hosts/' + host + '/ (generated by scripts/build-targets.mjs; do not edit)',
    roles: [...PAPER_SWARM_ROLES],
  });
  return { skills };
}

function roleVars(host, meta, role) {
  return {
    ...hostVars(host, meta),
    ROLE: role,
    AGENT_NAME: agentNameForRole(role),
    ROLE_SKILL: `${meta.slug}-${role}`,
    ROLE_SUMMARY: roleSummary(role),
    STATUS_HINT: ROLE_CONTRACTS[role].hint.replace(/"/g, '`'),
    AGENT_DESCRIPTION: `accept-paper-swarm ${role} specialist (${roleSummary(role)}). Dispatch only from the accept-paper-swarm coordinator with a [swarm:accept-paper-swarm] brief.`,
  };
}

// ---------------------------------------------------------------------------------------------
// Claude Code
// ---------------------------------------------------------------------------------------------

function claudeHookCommand(event) {
  return {
    type: 'command',
    command: 'node',
    args: ['${CLAUDE_PLUGIN_ROOT}/hooks/hook-entry.mjs', '--host', 'claude-code', '--event', event],
    timeout: 15,
  };
}

function buildClaudeCode(outRoot, meta) {
  const host = 'claude-code';
  const bundleRoot = path.join(outRoot, meta.slug);
  const { skills } = buildCommon(host, bundleRoot, meta);
  writeJson(path.join(bundleRoot, '.claude-plugin', 'plugin.json'), {
    name: meta.slug,
    displayName: meta.displayName,
    version: meta.version,
    description: meta.description,
    author: meta.author,
    homepage: meta.homepage,
    repository: meta.repository,
    license: meta.license,
    keywords: meta.keywords,
    network: { hosts: [...SCHOLARLY_API_HOSTS] },
  });
  const agentTmpl = readText(path.join(HOSTS_DIR, host, 'agent.md.tmpl'));
  for (const role of PAPER_SWARM_ROLES) {
    const vars = roleVars(host, meta, role);
    const rendered = render(agentTmpl, { ...vars, AGENT_DESCRIPTION: JSON.stringify(vars.AGENT_DESCRIPTION) });
    writeText(path.join(bundleRoot, 'agents', `${vars.AGENT_NAME}.md`), rendered);
  }
  writeText(path.join(bundleRoot, 'commands', 'start.md'), render(readText(path.join(HOSTS_DIR, host, 'command-start.md')), hostVars(host, meta)));
  writeJson(path.join(bundleRoot, 'hooks', 'hooks.json'), {
    description: 'accept-paper-swarm zero-trust guards for Claude Code: per-role write lock and subagent delivery gate',
    hooks: {
      PreToolUse: [{ matcher: 'Write|Edit|MultiEdit|NotebookEdit', hooks: [claudeHookCommand('pre-tool')] }],
      SubagentStop: [{ hooks: [claudeHookCommand('subagent-stop')] }],
      Stop: [{ hooks: [claudeHookCommand('stop')] }],
    },
  });
  writeJson(path.join(outRoot, '.claude-plugin', 'marketplace.json'), {
    name: `${meta.slug}-local`,
    owner: { name: meta.author?.name || meta.slug },
    plugins: [{ name: meta.slug, source: `./${meta.slug}`, description: meta.description, version: meta.version }],
  });
  return { host, bundleRoot, skills: skills.length, agents: PAPER_SWARM_ROLES.length };
}

// ---------------------------------------------------------------------------------------------
// OpenAI Codex CLI
// ---------------------------------------------------------------------------------------------

/**
 * Shell-agnostic Codex hook launcher: Node resolves `PLUGIN_ROOT` itself, so the same string works whether Codex runs
 * hook commands through bash, cmd.exe or PowerShell (no `$`, `%`, `>` or backslashes to be reinterpreted).
 */
export function codexHookLauncher(event) {
  return `node -e "import(require('url').pathToFileURL(require('path').join(process.env.PLUGIN_ROOT,'hooks','hook-entry.mjs')).href).then(function(m){m.cli(['--host','codex','--event','${event}'])})"`;
}

function codexHookCommand(event) {
  const launcher = codexHookLauncher(event);
  return { type: 'command', command: launcher, commandWindows: launcher, timeout: 15 };
}

function buildCodex(outRoot, meta) {
  const host = 'codex';
  const bundleRoot = path.join(outRoot, meta.slug);
  const { skills } = buildCommon(host, bundleRoot, meta);
  writeJson(path.join(bundleRoot, 'plugin.json'), {
    $schema: 'https://agent-plugins.org/schemas/1.0.0/plugin.schema.json',
    name: meta.slug,
    version: meta.version,
    description: meta.description,
    author: meta.author,
    homepage: meta.homepage,
    repository: meta.repository,
    license: meta.license,
    keywords: meta.keywords,
    extensions: {
      'com.openai': {
        hooks: './hooks/hooks.json',
        interface: {
          displayName: meta.displayName,
          shortDescription: 'Clean-room academic paper swarm (Modes A-E)',
          longDescription: meta.description,
          developerName: meta.author?.name || meta.slug,
          category: 'Productivity',
          capabilities: ['Read', 'Write'],
          websiteURL: meta.homepage,
          defaultPrompt: [
            'Use accept-paper-swarm Mode D to audit refs/references.bib against paper/main.tex.',
            'Use accept-paper-swarm Mode E to revise inputs/my-paper/ according to inputs/review-comments.md.',
          ],
        },
      },
    },
  });
  // Role skills are loaded by their aps-<role> agent only: keep them out of implicit invocation
  for (const name of skills) {
    if (name === meta.slug) continue;
    writeText(path.join(bundleRoot, 'skills', name, 'agents', 'openai.yaml'), 'policy:\n  allow_implicit_invocation: false\n');
  }
  writeJson(path.join(bundleRoot, 'hooks', 'hooks.json'), {
    description: 'accept-paper-swarm zero-trust guards for Codex: role-agnostic write invariants during a run and subagent delivery gate',
    hooks: {
      PreToolUse: [{ matcher: 'apply_patch|Edit|Write', hooks: [codexHookCommand('pre-tool')] }],
      SubagentStop: [{ hooks: [codexHookCommand('subagent-stop')] }],
      Stop: [{ hooks: [codexHookCommand('stop')] }],
    },
  });
  const agentTmpl = readText(path.join(HOSTS_DIR, host, 'agent.toml.tmpl'));
  for (const role of PAPER_SWARM_ROLES) {
    const vars = roleVars(host, meta, role);
    writeText(
      path.join(bundleRoot, 'codex-agents', `${vars.AGENT_NAME}.toml`),
      render(agentTmpl, { ...vars, AGENT_NAME_TOML: tomlString(vars.AGENT_NAME), AGENT_DESCRIPTION_TOML: tomlString(vars.AGENT_DESCRIPTION) })
    );
  }
  const marketplace = {
    name: `${meta.slug}-local`,
    interface: { displayName: `${meta.displayName} (local)` },
    plugins: [
      {
        name: meta.slug,
        source: { source: 'local', path: `./${meta.slug}` },
        policy: { installation: 'AVAILABLE', authentication: 'ON_INSTALL' },
        category: 'Productivity',
      },
    ],
  };
  writeJson(path.join(outRoot, '.agents', 'plugins', 'marketplace.json'), marketplace);
  return { host, bundleRoot, skills: skills.length, agents: PAPER_SWARM_ROLES.length };
}

// ---------------------------------------------------------------------------------------------
// Gemini CLI
// ---------------------------------------------------------------------------------------------

function geminiHookCommand(event, name) {
  return {
    name,
    type: 'command',
    command: `node "\${extensionPath}\${/}hooks\${/}hook-entry.mjs" --host gemini-cli --event ${event}`,
    timeout: 15000,
  };
}

function buildGeminiCli(outRoot, meta) {
  const host = 'gemini-cli';
  const bundleRoot = path.join(outRoot, meta.slug);
  const { skills } = buildCommon(host, bundleRoot, meta);
  writeJson(path.join(bundleRoot, 'gemini-extension.json'), {
    name: meta.slug,
    version: meta.version,
    description: meta.description,
    contextFileName: 'GEMINI.md',
  });
  writeText(path.join(bundleRoot, 'GEMINI.md'), render(readText(path.join(HOSTS_DIR, host, 'GEMINI.md.tmpl')), hostVars(host, meta)));
  const agentTmpl = readText(path.join(HOSTS_DIR, host, 'agent.md.tmpl'));
  for (const role of PAPER_SWARM_ROLES) {
    const vars = roleVars(host, meta, role);
    writeText(path.join(bundleRoot, 'agents', `${vars.AGENT_NAME}.md`), render(agentTmpl, { ...vars, AGENT_DESCRIPTION: JSON.stringify(vars.AGENT_DESCRIPTION) }));
  }
  writeText(path.join(bundleRoot, 'commands', `${meta.slug}.toml`), render(readText(path.join(HOSTS_DIR, host, 'command-start.toml')), hostVars(host, meta)));
  writeJson(path.join(bundleRoot, 'hooks', 'hooks.json'), {
    hooks: {
      BeforeTool: [{ matcher: 'write_file|replace', hooks: [geminiHookCommand('pre-tool', 'aps-ownership-guard')] }],
      AfterAgent: [{ hooks: [geminiHookCommand('stop', 'aps-delivery-gate')] }],
    },
  });
  return { host, bundleRoot, skills: skills.length, agents: PAPER_SWARM_ROLES.length };
}

// ---------------------------------------------------------------------------------------------
// Entry
// ---------------------------------------------------------------------------------------------

const BUILDERS = Object.freeze({ 'claude-code': buildClaudeCode, codex: buildCodex, 'gemini-cli': buildGeminiCli });

export function buildTargets({ hosts = BUILDABLE_HOSTS, out = path.join(REPO_ROOT, 'dist') } = {}) {
  const meta = sourceMeta();
  const results = [];
  for (const h of hosts) {
    const host = normalizeHost(h);
    if (!host || !Object.hasOwn(BUILDERS, host)) throw new Error(`build-targets: unsupported host "${h}" (expected ${BUILDABLE_HOSTS.join(', ')})`);
    const outRoot = path.join(path.resolve(out), host);
    fs.rmSync(outRoot, { recursive: true, force: true });
    results.push(BUILDERS[host](outRoot, meta));
  }
  return results;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename);
if (isMain) {
  const flags = parseSafeFlags(process.argv.slice(2));
  const hostFlag = String(flags.host || 'all');
  const hosts = hostFlag === 'all' ? BUILDABLE_HOSTS : hostFlag.split(',').map((s) => s.trim()).filter(Boolean);
  try {
    const results = buildTargets({ hosts, out: flags.out ? String(flags.out) : undefined });
    for (const r of results) console.log(`built ${r.host}: ${r.bundleRoot} (skills=${r.skills}, agents=${r.agents})`);
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  }
}
