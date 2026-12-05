#!/usr/bin/env node
/**
 * One-command Domain Swarm Generator (`npm run scaffold`).
 *
 * Clones this repository into a new domain swarm: renames the coordinator skill and ALL
 * `<slug>-<role>` specialist skills (1 + 18 in accept-paper-swarm v1.4.0), rewrites the slug in
 * every text file (excluding `.sty` stylesheets such as `response-template.sty`, so their
 * byte-level SHA-256 stays 100% identical), rewrites `.gitignore` (`.accept-paper-swarm/` ->
 * `.<new-slug>/`), and never copies dev/runtime state (`.git`, `node_modules`, `.gstack`, `work`, `.<slug>/`).
 *
 * Modes:
 *   1. Generate into a new sibling folder:
 *      npm run scaffold -- --slug thesis-lab-swarm --title "Thesis Lab Swarm" --domain "thesis writing" --out ../antigravity-thesis-lab-swarm
 *   2. Rename in-place (after clicking GitHub "Use this template"):
 *      npm run scaffold -- --slug thesis-lab-swarm --title "Thesis Lab Swarm" --domain "thesis writing" --in-place
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { validatePlugin } from './validate-plugin.mjs';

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

/**
 * Top-level entries that are NEVER copied into (or rewritten inside) a scaffolded repository:
 * VCS metadata, installed packages, gstack dev-time state, the runtime `work/` tree and the
 * runtime ownership manifest directory (`.accept-paper-swarm/`, plus `.<currentSlug>/` at runtime).
 */
export const EXCLUDE_TOP = new Set(['.git', 'node_modules', '.gstack', 'work', '.accept-paper-swarm', 'dist']);
export const TEXT_EXT_RE = /\.(md|json|jsonl|mjs|js|ps1|sh|yml|yaml|svg|txt|tex|toml|tmpl)$/i;
/** Dotfiles without an extension that still carry the plugin slug (e.g. `.accept-paper-swarm/` in .gitignore). */
export const TEXT_DOTFILES = new Set(['.gitignore', '.gitattributes']);

export function isTextTemplateFile(name) {
  return TEXT_DOTFILES.has(name) || TEXT_EXT_RE.test(name);
}

function copyTree(src, dst, exclude, isTop = true) {
  fs.mkdirSync(dst, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    if (isTop && exclude.has(entry.name)) continue;
    const s = path.join(src, entry.name);
    const d = path.join(dst, entry.name);
    if (entry.isDirectory()) copyTree(s, d, exclude, false);
    else if (entry.isFile()) fs.copyFileSync(s, d);
  }
}

function replaceInTree(dir, replacer, exclude, isTop = true) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (isTop && exclude.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      replaceInTree(full, replacer, exclude, false);
    } else if (entry.isFile() && isTextTemplateFile(entry.name)) {
      const before = fs.readFileSync(full, 'utf8');
      const after = replacer(before, full);
      if (after !== before) fs.writeFileSync(full, after, 'utf8');
    }
  }
}

export function scaffoldSwarm({ sourceRoot, targetRoot, slug: rawSlug, title, domain, author, repoUrl, force = false }) {
  const slug = String(rawSlug || '').trim().replace(/^antigravity-/i, '');
  if (!slug || !/^[a-z0-9][a-z0-9-]{1,40}$/.test(slug)) {
    throw new Error(`Invalid --slug "${rawSlug}". Must be lowercase kebab-case (2-41 chars, e.g. "research-swarm").`);
  }
  const resolvedSource = path.resolve(sourceRoot);
  const resolvedTarget = path.resolve(targetRoot);

  const srcManifestPath = path.join(resolvedSource, 'plugin', 'plugin.json');
  const srcManifest = fs.existsSync(srcManifestPath)
    ? JSON.parse(fs.readFileSync(srcManifestPath, 'utf8'))
    : { name: 'my-swarm', displayName: 'My Domain Swarm (Antigravity Template)' };
  const currentSlug = srcManifest.name || 'my-swarm';
  const currentDisplay = srcManifest.displayName || 'My Domain Swarm (Antigravity Template)';

  if (['all', 'coordinator', currentSlug].includes(slug)) {
    throw new Error(`--slug "${slug}" is reserved or identical to current slug "${currentSlug}"; pick a new domain slug.`);
  }

  const displayTitle = title || slug.split('-').map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');
  const domainDesc = domain || `${displayTitle} workflows`;
  const exclude = new Set([...EXCLUDE_TOP, `.${currentSlug}`]);

  if (resolvedSource !== resolvedTarget) {
    if (fs.existsSync(resolvedTarget) && !force) {
      const nonGitEntries = fs.readdirSync(resolvedTarget).filter((n) => n !== '.git');
      if (nonGitEntries.length > 0) {
        throw new Error(`Target directory already exists and is not empty: ${resolvedTarget} (pass --force to populate an existing repo).`);
      }
    }
    copyTree(resolvedSource, resolvedTarget, exclude);
  }

  // 1. Rename ALL skill directories dynamically (`<currentSlug>` + every `<currentSlug>-<role>`, i.e. 1 + 18)
  const skillsDir = path.join(resolvedTarget, 'plugin', 'skills');
  const renamedSkills = [];
  if (fs.existsSync(skillsDir)) {
    const entries = fs.readdirSync(skillsDir, { withFileTypes: true }).filter((e) => e.isDirectory());
    for (const entry of entries) {
      if (entry.name === currentSlug || entry.name.startsWith(`${currentSlug}-`)) {
        const suffix = entry.name.slice(currentSlug.length);
        const newName = `${slug}${suffix}`;
        const oldPath = path.join(skillsDir, entry.name);
        const newPath = path.join(skillsDir, newName);
        if (oldPath !== newPath) {
          if (fs.existsSync(newPath)) {
            throw new Error(`Cannot rename skill "${entry.name}" -> "${newName}": destination already exists.`);
          }
          fs.renameSync(oldPath, newPath);
        }
        renamedSkills.push(newName);
      }
    }
  }
  renamedSkills.sort();

  // 2. Replace identifiers cleanly across template files (skipping scaffold.mjs itself)
  const scaffoldSelf = path.join(resolvedTarget, 'scripts', 'scaffold.mjs');
  replaceInTree(resolvedTarget, (content, filePath) => {
    if (path.resolve(filePath) === path.resolve(scaffoldSelf)) return content;
    let out = content
      .replaceAll(currentDisplay, displayTitle)
      .replaceAll('My Domain Swarm', displayTitle)
      .replaceAll('<REPLACE_WITH_YOUR_DOMAIN_KEYWORDS>', domainDesc)
      .replaceAll('antigravity-swarm-template', `antigravity-${slug}`)
      .replaceAll(`antigravity-${currentSlug}`, `antigravity-${slug}`)
      .replaceAll(currentSlug, slug);
    if (author) {
      out = out.replaceAll('cxbrucewayen', author);
    }
    return out;
  }, exclude);

  // 3. Patch plugin.json metadata cleanly if custom repoUrl or author provided
  const manifestPath = path.join(resolvedTarget, 'plugin', 'plugin.json');
  if (fs.existsSync(manifestPath)) {
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    manifest.name = slug;
    manifest.displayName = displayTitle;
    manifest.description = `Domain-specific multi-agent /swarm plugin for ${domainDesc} on Google Antigravity 2.0 (also packaged for Claude Code, Codex CLI and Gemini CLI), with coexistence-safe rules, scoped file-ownership hooks, and delivery contract gates.`;
    if (repoUrl) {
      manifest.homepage = repoUrl;
      manifest.repository = { type: 'git', url: repoUrl };
    }
    fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  }

  const pkgPath = path.join(resolvedTarget, 'package.json');
  if (fs.existsSync(pkgPath)) {
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
    pkg.name = `antigravity-${slug}`;
    pkg.description = `Multi-host (Antigravity /swarm, Claude Code, Codex CLI, Gemini CLI) multi-agent swarm plugin for ${domainDesc}.`;
    if (repoUrl) {
      pkg.homepage = `${repoUrl}#readme`;
      pkg.repository = { type: 'git', url: `${repoUrl}.git` };
    }
    fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n', 'utf8');
  }

  const validation = validatePlugin(path.join(resolvedTarget, 'plugin'));
  if (!validation.ok) {
    throw new Error(`Scaffolded plugin failed validation:\n${validation.errors.join('\n')}`);
  }
  return { targetRoot: resolvedTarget, slug, displayTitle, validation, renamedSkills };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename);
if (isMain) {
  const args = parseArgs(process.argv.slice(2));
  if (args.help || !args.slug || (!args.out && !args['in-place'])) {
    console.log(`Usage:
  npm run scaffold -- --slug <kebab-slug> --title "<Display Name>" --domain "<keywords>" --out <target-dir>
  npm run scaffold -- --slug <kebab-slug> --title "<Display Name>" --domain "<keywords>" --in-place

Optional flags:
  --force                  Populate an existing repository directory (preserves .git)
  --author <github-handle>
  --repo <https://github.com/you/your-repo>`);
    process.exit(args.help ? 0 : 2);
  }
  const sourceRoot = path.resolve(import.meta.dirname, '..');
  const targetRoot = args['in-place'] ? sourceRoot : path.resolve(process.cwd(), String(args.out));
  const res = scaffoldSwarm({
    sourceRoot,
    targetRoot,
    slug: String(args.slug).trim(),
    title: args.title ? String(args.title) : undefined,
    domain: args.domain ? String(args.domain) : undefined,
    author: args.author ? String(args.author) : undefined,
    repoUrl: args.repo ? String(args.repo) : undefined,
    force: Boolean(args.force),
  });
  console.log(`SUCCESS! Generated Antigravity Swarm plugin "${res.slug}" (${res.displayTitle}) at:\n  ${res.targetRoot}`);
  console.log('\nNext steps:');
  console.log(`  1. cd "${res.targetRoot}"`);
  console.log('  2. Customize skills, role invariants (plugin/hooks/lib-swarm-scope.mjs), and stop contracts (plugin/hooks/stop-gate.mjs).');
  console.log('  3. Run: npm run validate && npm test');
  console.log('  4. Install locally: pwsh ./install.ps1 (Windows) or bash ./install.sh (macOS/Linux)');
}
