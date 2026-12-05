#!/usr/bin/env node
/**
 * Antigravity Swarm Plugin Spec, Coexistence & 19-Skill Completeness Validator (v1.4.0).
 * Verifies official Antigravity 2.0 plugin constraints + multi-swarm coexistence +
 * accept-paper-swarm 1+18 specialist skill, playbook, 5 shared reference manuals &
 * built-in XeLaTeX response-letter template SHA-256 integrity contracts.
 */
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { PAPER_SWARM_ROLES } from '../plugin/hooks/lib-swarm-scope.mjs';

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
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkFiles(full, acc);
    else acc.push(full);
  }
  return acc;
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

  return { ok: errors.length === 0, errors, warnings, pluginName };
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
  console.log(`Validation PASSED for Antigravity Swarm plugin "${res.pluginName}" (${targetDir}).`);
}
