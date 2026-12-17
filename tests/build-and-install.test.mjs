/**
 * Multi-host packaging (v1.5.0 Phase 0+1): build-targets bundles for Claude Code / Codex / Gemini CLI,
 * deterministic host compilation (`rewriteSkillForHost`) with zero Antigravity primitive leakage,
 * curated non-mangled `ROLE_SUMMARIES`, `validate-targets` + strict TOML parser, shell-agnostic Codex
 * workspace hooks (`commandWindows` + `SubagentStart`), hook entry executed from a built bundle, and
 * install/uninstall multi-workspace isolation & `--force-reinstall` via fake host CLIs.
 */
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { PLUGIN_DIR, REPO_ROOT, SLUG, isolatedHookEnv, makeTmpDir, rmrf, writeRel } from './helpers/swarm-fixtures.mjs';
import { PAPER_SWARM_ROLES, atomicWriteJson, buildDefaultOwnership } from '../plugin/hooks/lib-swarm-scope.mjs';
import { agentNameForRole } from '../plugin/hooks/core/host-profile.mjs';
import {
  CLAUDE_PRE_TOOL_MATCHER,
  GEMINI_BEFORE_TOOL_MATCHER,
  ROLE_LIMITS,
  ROLE_SUMMARIES,
  SKILL_DESCRIPTION_MAX,
  buildTargets,
  parseSkill,
  rewriteSkillForHost,
} from '../scripts/build-targets.mjs';
import { findAntigravityLeaks, parseSimpleToml, validateTargets } from '../scripts/validate-targets.mjs';
import { CODEX_HOOK_MARKER, installCodexWorkspaceHooks } from '../plugin/hooks/core/codex-workspace.mjs';
import { samePath } from '../scripts/install.mjs';

const INSTALL = path.join(REPO_ROOT, 'scripts', 'install.mjs');
const roots = [];
let out;

before(() => {
  out = makeTmpDir('aps-dist-');
  roots.push(out);
  buildTargets({ out });
});

after(() => {
  for (const r of roots) rmrf(r);
});

function bundle(host) {
  return path.join(out, host, SLUG);
}

function walkMd(dir, acc = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walkMd(p, acc);
    else if (e.isFile() && /\.md$/i.test(e.name)) acc.push(p);
  }
  return acc;
}

describe('build-targets', () => {
  test('all three bundles pass structural validation', () => {
    const res = validateTargets({ out });
    assert.deepEqual(res.errors, []);
    assert.equal(res.ok, true);
  });

  test('skills: deterministic host compilation with zero Antigravity primitive leakage and curated non-mangled descriptions', () => {
    const mangledRe = /\)\.[a-z]|\)\(|\(\s*\)/i;
    for (const role of PAPER_SWARM_ROLES) {
      assert.ok(Object.hasOwn(ROLE_SUMMARIES, role), `ROLE_SUMMARIES covers ${role}`);
      assert.ok(ROLE_SUMMARIES[role].length > 10 && ROLE_SUMMARIES[role].length <= 80, `${role} summary concise`);
      assert.doesNotMatch(ROLE_SUMMARIES[role], mangledRe, `${role} summary not mangled`);
    }

    for (const host of ['claude-code', 'codex', 'gemini-cli']) {
      for (const name of [SLUG, ...PAPER_SWARM_ROLES.map((r) => `${SLUG}-${r}`)]) {
        const built = parseSkill(fs.readFileSync(path.join(bundle(host), 'skills', name, 'SKILL.md'), 'utf8'));
        assert.equal(built.name, name);
        assert.ok(built.description.length > 0 && built.description.length <= SKILL_DESCRIPTION_MAX, `${host}/${name}`);
        assert.doesNotMatch(built.description, mangledRe, `${host}/${name} description not mangled`);
        assert.ok(built.body.includes(`runtime/${host}.md`), `${host}/${name} preface`);
        assert.deepEqual(findAntigravityLeaks(built.body), [], `${host}/${name} has zero Antigravity primitive leaks`);

        if (name === SLUG) {
          assert.doesNotMatch(built.description, /\/swarm is active/i, 'coordinator description must not require Antigravity /swarm');
        } else {
          const role = name.slice(`${SLUG}-`.length);
          assert.ok(built.description.length < 450, `${host}/${name} role description stays short`);
          assert.match(built.description, /do not invoke directly/);
          assert.ok(built.description.includes(ROLE_SUMMARIES[role]), `${host}/${name} uses curated ROLE_SUMMARIES`);
        }
      }
      // Every markdown file under skills/** (including references/*.md) must have zero Antigravity leaks
      const allMd = walkMd(path.join(bundle(host), 'skills'));
      assert.ok(allMd.length >= 25, `${host} compiled skills + references`);
      for (const mdFile of allMd) {
        const text = fs.readFileSync(mdFile, 'utf8');
        const rel = path.relative(bundle(host), mdFile);
        assert.deepEqual(findAntigravityLeaks(text), [], `${host}:${rel} leaked Antigravity primitives`);
      }
    }

    // rewriteSkillForHost preserves pdf-plan.json, interpolates version (ADV-06), maps Codex view_image & web_search
    const sample = [
      '（18 个专职角色 + 五大模式/预审变体 + `monitor` · v1.4.0）',
      'Read <appData>/brain/<conversation-id>/scratch/latex-pages/p1.png using read_file on PNG.',
      'Read work/01-exemplars/parsed/pdf-plan.json using read_file and verify with search_web.',
      'Use write_file(Append: true), read_board(), swarm_wait(since=1), open_board, swarm_pane, and `plan.json`.',
    ].join('\n');
    const codexRewritten = rewriteSkillForHost(sample, 'codex', { role: 'latex-checker', version: '2.9.0' });
    assert.deepEqual(findAntigravityLeaks(codexRewritten), []);
    assert.match(codexRewritten, /v2\.9\.0/, 'version interpolated dynamically instead of hardcoded v1.5.0');
    assert.match(codexRewritten, /work\/\.scratch\/latex-checker\/latex-pages\/p1\.png/);
    assert.match(codexRewritten, /view_image/);
    assert.match(codexRewritten, /\bweb_search\b/, 'Codex search_web mapped to web_search (ADV-06)');
    assert.match(codexRewritten, /pdf-plan\.json/);
    assert.match(codexRewritten, /aps-runtime-cli\.mjs board read/);

    // Source skills (Antigravity SSOT bundle) are untouched by the build
    assert.match(fs.readFileSync(path.join(PLUGIN_DIR, 'skills', SLUG, 'SKILL.md'), 'utf8'), /Antigravity native \/swarm/);
  });

  test('Claude Code: expanded PreToolUse matcher, 6 exec-form hooks, user-invocable:false, disallowedTools/maxTurns, marketplace description', () => {
    const root = bundle('claude-code');
    const hooks = JSON.parse(fs.readFileSync(path.join(root, 'hooks', 'hooks.json'), 'utf8'));
    const pre = hooks.hooks.PreToolUse[0];
    assert.equal(pre.matcher, CLAUDE_PRE_TOOL_MATCHER);
    assert.equal(pre.matcher, 'Write|Edit|MultiEdit|NotebookEdit|Bash|PowerShell|Read|Grep|Glob|Agent|swarm|mcp__.*__swarm');
    assert.equal(pre.hooks[0].command, 'node');
    assert.deepEqual(pre.hooks[0].args, ['${CLAUDE_PLUGIN_ROOT}/hooks/hook-entry.mjs', '--host', 'claude-code', '--event', 'pre-tool']);

    for (const [evName, flag] of [
      ['SubagentStart', 'subagent-start'],
      ['SubagentStop', 'subagent-stop'],
      ['Stop', 'stop'],
      ['TeammateIdle', 'teammate-idle'],
      ['TaskCompleted', 'task-completed'],
    ]) {
      assert.ok(Array.isArray(hooks.hooks[evName]) && hooks.hooks[evName].length >= 1, `Claude hooks.json includes ${evName}`);
      const h = hooks.hooks[evName][0].hooks[0];
      assert.equal(h.command, 'node');
      assert.deepEqual(h.args, ['${CLAUDE_PLUGIN_ROOT}/hooks/hook-entry.mjs', '--host', 'claude-code', '--event', flag]);
    }

    const litRoles = new Set(['lit-researcher', 'lit-checker']);
    for (const role of PAPER_SWARM_ROLES) {
      const text = fs.readFileSync(path.join(root, 'agents', `${agentNameForRole(role)}.md`), 'utf8');
      assert.match(text, new RegExp(`^  - ${SLUG}:${SLUG}-${role}$`, 'm'), role);
      assert.match(text, new RegExp(`^maxTurns:\\s*${ROLE_LIMITS[role].maxTurns}\\s*$`, 'm'), `${role} maxTurns`);
      if (litRoles.has(role)) {
        assert.match(text, /^disallowedTools:\s*Agent, AskUserQuestion, NotebookEdit\s*$/m, `${role} disallowedTools`);
      } else {
        assert.match(text, /^disallowedTools:\s*Agent, AskUserQuestion, NotebookEdit, WebSearch, WebFetch\s*$/m, `${role} disallowedTools`);
      }
      assert.ok(text.includes(ROLE_SUMMARIES[role]), `${role} agent uses curated summary`);

      const skillParsed = parseSkill(fs.readFileSync(path.join(root, 'skills', `${SLUG}-${role}`, 'SKILL.md'), 'utf8'));
      assert.match(skillParsed.frontmatter, /^user-invocable:\s*false\s*$/m, `${role} skill sets user-invocable: false`);
      assert.doesNotMatch(skillParsed.frontmatter, /^disable-model-invocation:\s*true\s*$/m, `${role} skill omits disable-model-invocation`);
    }

    const coordSkill = parseSkill(fs.readFileSync(path.join(root, 'skills', SLUG, 'SKILL.md'), 'utf8'));
    assert.doesNotMatch(coordSkill.frontmatter, /^user-invocable:\s*false\s*$/m, 'coordinator skill remains user-invocable');

    const startCmd = fs.readFileSync(path.join(root, 'commands', 'start.md'), 'utf8');
    assert.match(startCmd, /\$ARGUMENTS/);
    assert.ok(startCmd.includes('${CLAUDE_PLUGIN_ROOT}/hooks/aps-runtime-cli.mjs'));

    const manifest = JSON.parse(fs.readFileSync(path.join(root, '.claude-plugin', 'plugin.json'), 'utf8'));
    assert.deepEqual(manifest.network.hosts.sort(), ['api.crossref.org', 'api.openalex.org', 'api.unpaywall.org', 'export.arxiv.org']);

    const mkt = JSON.parse(fs.readFileSync(path.join(out, 'claude-code', '.claude-plugin', 'marketplace.json'), 'utf8'));
    assert.ok(typeof mkt.description === 'string' && mkt.description.trim().length > 20, 'marketplace.json has top-level description');
  });

  test('Codex: Bash|apply_patch|Edit|Write|swarm|mcp__.*__swarm + SubagentStart + commandWindows, coordinator openai.yaml, valid TOML agents', () => {
    const cli = path.join(bundle('codex'), 'hooks', 'aps-runtime-cli.mjs');
    assert.ok(!fs.existsSync(path.join(bundle('codex'), 'hooks', 'hooks.json')), 'Codex plugin must not ship ignored plugin hooks');
    const coordYaml = fs.readFileSync(path.join(bundle('codex'), 'skills', SLUG, 'agents', 'openai.yaml'), 'utf8');
    assert.match(coordYaml, /^interface:/m);
    assert.match(coordYaml, /allow_implicit_invocation:\s*true/);

    const ws = makeTmpDir('aps-cx-');
    roots.push(ws);
    atomicWriteJson(path.join(ws, `.${SLUG}`, 'ownership.json'), buildDefaultOwnership());
    writeRel(ws, `.${SLUG}/active-run.json`, '{"host":"codex"}');
    const foreign = { type: 'command', command: 'echo other-tool', timeout: 5 };
    writeRel(ws, '.codex/hooks.json', JSON.stringify({ hooks: { PreToolUse: [{ hooks: [foreign] }], SessionStart: [{ hooks: [foreign] }] } }));
    const env = isolatedHookEnv({ SWARM_STATE_ROOT: path.join(ws, '.state') });
    const run = (...a) => spawnSync(process.execPath, [cli, ...a], { encoding: 'utf8', env });
    assert.equal(run('workspace-hooks', 'install', '--cwd', ws).status, 0);
    assert.equal(run('workspace-hooks', 'install', '--cwd', ws).status, 0, 'second install is idempotent');
    const doc = JSON.parse(fs.readFileSync(path.join(ws, '.codex', 'hooks.json'), 'utf8'));
    const ours = (ev) => (doc.hooks[ev] || []).flatMap((g) => g.hooks).filter((h) => h.statusMessage === CODEX_HOOK_MARKER);
    const ourGroups = (ev) => (doc.hooks[ev] || []).filter((g) => g.hooks.some((h) => h.statusMessage === CODEX_HOOK_MARKER));
    assert.equal(ours('PreToolUse').length, 1);
    assert.equal(ourGroups('PreToolUse')[0].matcher, 'Bash|apply_patch|Edit|Write|swarm|mcp__.*__swarm');
    assert.equal(ours('SubagentStart').length, 1);
    assert.equal(ours('SubagentStop').length, 1);
    assert.equal(ours('Stop').length, 1);
    assert.ok(doc.hooks.PreToolUse.some((g) => g.hooks.some((h) => h.command === 'echo other-tool')), 'foreign hook preserved');

    const preHook = ours('PreToolUse')[0];
    assert.match(preHook.command, /^node ".+\/hooks\/hook-entry\.mjs" --host codex --event pre-tool$/);
    assert.match(preHook.commandWindows, /^node '.+\/hooks\/hook-entry\.mjs' --host codex --event pre-tool$/);

    // ADV-02: Unicode smart single quotes in hookEntry path are doubled in PowerShell commandWindows
    const smartDir = path.join(ws, 'smart\u2019dir');
    const smartEntry = writeRel(smartDir, 'hook-entry.mjs', '// stub\n');
    const smartWs = path.join(ws, 'smart-ws');
    fs.mkdirSync(smartWs, { recursive: true });
    installCodexWorkspaceHooks({ workspace: smartWs, hookEntry: smartEntry });
    const smartDoc = JSON.parse(fs.readFileSync(path.join(smartWs, '.codex', 'hooks.json'), 'utf8'));
    assert.ok(smartDoc.hooks.PreToolUse[0].hooks[0].commandWindows.includes('\u2019\u2019'), 'Unicode smart single quote escaped in commandWindows');

    const entry = /^node "(.+)" --host/.exec(preHook.command)[1];
    const payload = { session_id: 'cx', cwd: ws, tool_name: 'apply_patch', tool_input: { command: '*** Begin Patch\n*** Add File: inputs/x.md\n+x\n*** End Patch' } };
    const r = spawnSync(process.execPath, [entry, '--host', 'codex', '--event', 'pre-tool'], { input: JSON.stringify(payload), encoding: 'utf8', env });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(JSON.parse(r.stdout).hookSpecificOutput.permissionDecision, 'deny');

    assert.equal(run('workspace-hooks', 'remove', '--cwd', ws).status, 0);
    const afterDoc = JSON.parse(fs.readFileSync(path.join(ws, '.codex', 'hooks.json'), 'utf8'));
    assert.ok(!JSON.stringify(afterDoc).includes(CODEX_HOOK_MARKER));
    assert.equal(afterDoc.hooks.SessionStart[0].hooks[0].command, 'echo other-tool');

    for (const role of PAPER_SWARM_ROLES) {
      const toml = fs.readFileSync(path.join(bundle('codex'), 'codex-agents', `${agentNameForRole(role)}.toml`), 'utf8');
      const parsed = parseSimpleToml(toml);
      assert.equal(parsed.name, agentNameForRole(role));
      assert.ok(parsed.description.includes(ROLE_SUMMARIES[role]), `codex ${role} curated summary`);
      assert.ok(typeof parsed.developer_instructions === 'string' && parsed.developer_instructions.length > 20);
    }
  });

  test('Gemini CLI: expanded BeforeTool matcher, ${extensionPath} ms timeouts, per-role max_turns/timeout_mins/tools, explicit runtime CLI in command', () => {
    const root = bundle('gemini-cli');
    const hooks = JSON.parse(fs.readFileSync(path.join(root, 'hooks', 'hooks.json'), 'utf8'));
    const before = hooks.hooks.BeforeTool[0];
    assert.equal(before.matcher, GEMINI_BEFORE_TOOL_MATCHER);
    assert.equal(before.matcher, 'write_file|replace|read_file|grep_search|glob|run_shell_command|swarm|mcp__.*__swarm');
    assert.match(before.hooks[0].command, /^node "\$\{extensionPath\}\$\{\/\}hooks\$\{\/\}hook-entry\.mjs" --host gemini-cli --event pre-tool$/);
    assert.ok(before.hooks[0].timeout >= 1000);
    assert.match(fs.readFileSync(path.join(root, 'GEMINI.md'), 'utf8'), new RegExp(`skill \`${SLUG}\``));

    const cmdToml = fs.readFileSync(path.join(root, 'commands', `${SLUG}.toml`), 'utf8');
    const parsedCmd = parseSimpleToml(cmdToml);
    assert.match(parsedCmd.prompt, /\{\{args\}\}/);
    assert.match(parsedCmd.prompt, /aps-runtime-cli\.mjs/);

    const litRoles = new Set(['lit-researcher', 'lit-checker']);
    for (const role of PAPER_SWARM_ROLES) {
      const text = fs.readFileSync(path.join(root, 'agents', `${agentNameForRole(role)}.md`), 'utf8');
      assert.match(text, new RegExp(`^max_turns:\\s*${ROLE_LIMITS[role].maxTurns}\\s*$`, 'm'), `gemini ${role} max_turns`);
      assert.match(text, new RegExp(`^timeout_mins:\\s*${ROLE_LIMITS[role].timeoutMins}\\s*$`, 'm'), `gemini ${role} timeout_mins`);
      assert.match(text, /^tools:\s*$/m, `gemini ${role} tools list`);
      if (litRoles.has(role)) {
        assert.match(text, /google_web_search/);
        assert.match(text, /web_fetch/);
      } else {
        assert.doesNotMatch(text, /google_web_search/);
        assert.doesNotMatch(text, /web_fetch/);
      }
    }
  });

  test('hook entry and pluginSlug work from inside a built bundle (versioned cache dir name)', () => {
    const cache = path.join(makeTmpDir('aps-cache-'), '1.5.0');
    roots.push(path.dirname(cache));
    fs.cpSync(bundle('claude-code'), cache, { recursive: true });
    const ws = makeTmpDir('aps-cc-');
    roots.push(ws);
    const payload = { session_id: 'b', cwd: ws, tool_name: 'Write', tool_input: { file_path: 'work/06-drafts/sections/a.tex' }, agent_type: `${SLUG}:aps-sim-critic` };
    const r = spawnSync(process.execPath, [path.join(cache, 'hooks', 'hook-entry.mjs'), '--host', 'claude-code', '--event', 'pre-tool'], {
      input: JSON.stringify(payload),
      encoding: 'utf8',
      env: isolatedHookEnv({ CLAUDE_PLUGIN_ROOT: cache, SWARM_STATE_ROOT: path.join(ws, '.state') }),
    });
    assert.equal(r.status, 0, r.stderr);
    assert.match(JSON.parse(r.stdout).hookSpecificOutput.permissionDecisionReason, new RegExp(`\\[${SLUG}-lock\\] Invariant III`));
  });

  test('validate-targets reports missing agents, broken manifests, Antigravity primitive leaks, mangled descriptions, and broken TOML', () => {
    const broken = makeTmpDir('aps-broken-');
    roots.push(broken);
    fs.cpSync(path.join(out, 'claude-code'), path.join(broken, 'claude-code'), { recursive: true });
    fs.cpSync(path.join(out, 'codex'), path.join(broken, 'codex'), { recursive: true });
    fs.rmSync(path.join(broken, 'claude-code', SLUG, 'agents', 'aps-deai-checker.md'));
    fs.writeFileSync(path.join(broken, 'claude-code', SLUG, '.claude-plugin', 'plugin.json'), '{"name":"other","version":"0"}');
    // Inject residual Antigravity primitive into a compiled skill
    const leakSkill = path.join(broken, 'claude-code', SLUG, 'skills', `${SLUG}-latex-checker`, 'SKILL.md');
    fs.appendFileSync(leakSkill, '\nWrite PNGs to <appData>/brain/<conversation-id>/scratch/latex-pages/.\n');
    // Inject mangled description & broken TOML into codex agents
    fs.writeFileSync(
      path.join(broken, 'codex', SLUG, 'codex-agents', 'aps-lit-researcher.toml'),
      'name = "aps-lit-researcher"\ndescription = "broken ).bib desc"\ndeveloper_instructions = \'\'\'\nhi\n\'\'\'\n'
    );
    fs.writeFileSync(
      path.join(broken, 'codex', SLUG, 'codex-agents', 'aps-lit-checker.toml'),
      'name = "aps-lit-checker\n'
    );

    const res = validateTargets({ hosts: ['claude-code', 'codex'], out: broken });
    assert.equal(res.ok, false);
    assert.ok(res.errors.some((e) => /aps-deai-checker/.test(e)));
    assert.ok(res.errors.some((e) => /plugin\.json name\/version mismatch/.test(e)));
    assert.ok(res.errors.some((e) => /residual Antigravity primitive/.test(e) && /<appData>\/brain\//.test(e)));
    assert.ok(res.errors.some((e) => /mangled description/.test(e)));
    assert.ok(res.errors.some((e) => /invalid TOML syntax/.test(e)));
  });
});

describe('install / uninstall (fake host CLIs, isolated HOME)', () => {
  function sandbox(extraEnv = {}) {
    const root = makeTmpDir('aps-inst-');
    roots.push(root);
    const homeDir = path.join(root, 'home');
    fs.mkdirSync(homeDir, { recursive: true });
    const log = path.join(root, 'cli.log');
    const fake = path.join(root, 'fake-cli.mjs');
    fs.writeFileSync(
      fake,
      [
        "import fs from 'node:fs';",
        'const argv = process.argv.slice(2);',
        'fs.appendFileSync(process.env.FAKE_CLI_LOG, JSON.stringify(argv) + "\\n");',
        "if (process.env.FAKE_FAIL_PREFIX && argv.join(' ').startsWith(process.env.FAKE_FAIL_PREFIX)) {",
        "  process.stderr.write('simulated cli failure\\n');",
        '  process.exit(1);',
        '}',
        "if (argv.includes('--version')) {",
        "  if (process.env.FAKE_VERSION_STDERR) process.stderr.write(process.env.FAKE_VERSION_STDERR + '\\n');",
        "  console.log(process.env.FAKE_VERSION || 'fake 2.1.336');",
        "} else if (argv.includes('--json')) {",
        "  if (argv[0] === 'plugin' && argv[1] === 'marketplace' && argv[2] === 'list') console.log(process.env.FAKE_MKT_JSON || '[]');",
        "  else if (argv[0] === 'plugin' && argv[1] === 'list') console.log(process.env.FAKE_PLUGINS_JSON || '[]');",
        "  else console.log('[]');",
        '}',
      ].join('\n')
    );
    const baseEnv = isolatedHookEnv({
      USERPROFILE: homeDir,
      HOME: homeDir,
      CODEX_HOME: path.join(homeDir, '.codex'),
      FAKE_CLI_LOG: log,
      APS_CLAUDE_BIN: fake,
      APS_CODEX_BIN: fake,
      APS_GEMINI_BIN: fake,
      ...extraEnv,
    });
    const install = (...args) => {
      const last = args[args.length - 1];
      const overrideEnv = last && typeof last === 'object' && !Array.isArray(last) ? args.pop() : {};
      return spawnSync(process.execPath, [INSTALL, '--out', path.join(root, 'dist'), ...args], {
        encoding: 'utf8',
        env: { ...baseEnv, ...overrideEnv },
        cwd: root,
      });
    };
    const clearLog = () => {
      try {
        fs.rmSync(log, { force: true });
      } catch {
        /* ignore */
      }
    };
    const calls = () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
    return { root, homeDir, install, calls, clearLog };
  }

  test('claude-code: stage, install, --force-reinstall cache bust, <2.1.139 warning, and --workspace --uninstall multi-workspace isolation', () => {
    const sb = sandbox();
    const r = sb.install('--host', 'claude-code');
    assert.equal(r.status, 0, r.stderr + r.stdout);
    const staged = path.join(sb.homeDir, '.accept-paper-swarm', 'marketplaces', 'claude-code');
    assert.ok(fs.existsSync(path.join(staged, '.claude-plugin', 'marketplace.json')));
    const seq = sb.calls().filter((a) => !a.includes('--version')).map((a) => a.slice(0, 3).join(' '));
    assert.deepEqual(seq, ['plugin marketplace list', 'plugin marketplace add', 'plugin list --json', `plugin install ${SLUG}@${SLUG}-local`]);

    // --force-reinstall clears ~/.claude/plugins/cache/... and refreshes marketplace + plugin
    const cacheDir = path.join(sb.homeDir, '.claude', 'plugins', 'cache', `${SLUG}-local`, SLUG, '1.5.0');
    fs.mkdirSync(cacheDir, { recursive: true });
    fs.writeFileSync(path.join(cacheDir, 'stale.txt'), 'old');
    sb.clearLog();
    const force = sb.install('--host', 'claude-code', '--force-reinstall', {
      FAKE_MKT_JSON: JSON.stringify([{ name: `${SLUG}-local` }]),
      FAKE_PLUGINS_JSON: JSON.stringify([{ id: `${SLUG}@${SLUG}-local`, scope: 'user' }]),
    });
    assert.equal(force.status, 0, force.stderr + force.stdout);
    assert.ok(!fs.existsSync(path.join(cacheDir, 'stale.txt')), '--force-reinstall busts version-pinned Claude plugin cache');
    assert.ok(sb.calls().some((a) => a.join(' ') === `plugin marketplace remove ${SLUG}-local`));
    assert.ok(sb.calls().some((a) => a.join(' ').startsWith(`plugin install ${SLUG}@${SLUG}-local`)));

    // Older Claude Code (< 2.1.139) emits upgrade warning
    const oldWarn = sb.install('--host', 'claude-code', { FAKE_VERSION: '2.1.100 (Claude Code)' });
    assert.equal(oldWarn.status, 0, oldWarn.stderr);
    assert.match(oldWarn.stdout, /older than 2\.1\.139/);

    // Multi-workspace install & uninstall isolation (QA Defect #1 + ADV-05):
    // 1. samePath compares resolved paths (case-insensitive on win32)
    const wsA = path.join(sb.root, 'wsA');
    const wsB = path.join(sb.root, 'wsB');
    fs.mkdirSync(wsA, { recursive: true });
    fs.mkdirSync(wsB, { recursive: true });
    assert.equal(samePath(wsA, path.join(wsA, '.')), true);
    assert.equal(samePath(wsA, wsB), false);
    if (process.platform === 'win32') {
      assert.equal(samePath(wsA.toUpperCase(), wsA.toLowerCase()), true, 'Windows case-insensitive samePath');
    }

    // 2. wsA is already installed -> installing into wsB MUST run `plugin install`, NOT no-op `plugin update`!
    sb.clearLog();
    const instWsB = sb.install('--host', 'claude-code', '--workspace', wsB, {
      FAKE_MKT_JSON: JSON.stringify([{ name: `${SLUG}-local` }]),
      FAKE_PLUGINS_JSON: JSON.stringify([{ id: `${SLUG}@${SLUG}-local`, scope: 'project', projectPath: wsA, projectEnabled: false }]),
    });
    assert.equal(instWsB.status, 0, instWsB.stderr + instWsB.stdout);
    assert.ok(
      sb.calls().some((a) => a.join(' ') === `plugin install ${SLUG}@${SLUG}-local --scope project`),
      `2nd workspace wsB must run install (got: ${JSON.stringify(sb.calls())})`
    );
    assert.ok(
      !sb.calls().some((a) => a.join(' ').startsWith(`plugin update ${SLUG}@${SLUG}-local`)),
      '2nd workspace wsB must NOT run no-op update'
    );

    // 3. Re-installing into wsA (with different path casing on Windows) DOES match samePath and runs `update`
    sb.clearLog();
    const wsAOtherCase = process.platform === 'win32' ? wsA.toUpperCase() : wsA;
    const updWsA = sb.install('--host', 'claude-code', '--workspace', wsA, {
      FAKE_MKT_JSON: JSON.stringify([{ name: `${SLUG}-local` }]),
      FAKE_PLUGINS_JSON: JSON.stringify([{ id: `${SLUG}@${SLUG}-local`, scope: 'project', projectPath: wsAOtherCase, projectEnabled: true }]),
    });
    assert.equal(updWsA.status, 0, updWsA.stderr + updWsA.stdout);
    assert.ok(
      sb.calls().some((a) => a.join(' ') === `plugin update ${SLUG}@${SLUG}-local --scope project`),
      'existing workspace wsA runs update'
    );

    // 4. CLAUDE_CONFIG_DIR is honored by bustClaudePluginCache on --force-reinstall
    const customConfigDir = path.join(sb.root, 'custom-claude-cfg');
    const customCache = path.join(customConfigDir, 'plugins', 'cache', `${SLUG}-local`, SLUG, '1.5.0');
    const defaultCache = path.join(sb.homeDir, '.claude', 'plugins', 'cache', `${SLUG}-local`, SLUG, '1.5.0');
    fs.mkdirSync(customCache, { recursive: true });
    fs.mkdirSync(defaultCache, { recursive: true });
    fs.writeFileSync(path.join(customCache, 'stale-custom.txt'), 'old');
    fs.writeFileSync(path.join(defaultCache, 'keep-default.txt'), 'keep');
    const forceCustom = sb.install('--host', 'claude-code', '--force-reinstall', {
      CLAUDE_CONFIG_DIR: customConfigDir,
      FAKE_MKT_JSON: JSON.stringify([{ name: `${SLUG}-local` }]),
      FAKE_PLUGINS_JSON: '[]',
    });
    assert.equal(forceCustom.status, 0, forceCustom.stderr + forceCustom.stdout);
    assert.ok(!fs.existsSync(path.join(customCache, 'stale-custom.txt')), 'CLAUDE_CONFIG_DIR cache busted');
    assert.ok(fs.existsSync(path.join(defaultCache, 'keep-default.txt')), 'default ~/.claude cache untouched when CLAUDE_CONFIG_DIR set');

    // 5. Uninstalling wsA while wsB still holds the plugin preserves marketplace & staging
    sb.clearLog();
    const unWsA = sb.install('--host', 'claude-code', '--workspace', wsA, '--uninstall', {
      FAKE_PLUGINS_JSON: JSON.stringify([{ id: `${SLUG}@${SLUG}-local`, scope: 'project', projectPath: wsB }]),
    });
    assert.equal(unWsA.status, 0, unWsA.stderr + unWsA.stdout);
    assert.ok(fs.existsSync(staged), 'shared staging dir preserved while wsB still retains plugin');
    assert.ok(!sb.calls().some((a) => a.join(' ').startsWith('plugin marketplace remove')), 'marketplace preserved while other scope exists');
    assert.match(unWsA.stdout, /Preserved shared marketplace/);

    // Once zero scopes remain, uninstall removes marketplace and staging
    sb.clearLog();
    const unLast = sb.install('--host', 'claude-code', '--uninstall', { FAKE_PLUGINS_JSON: '[]' });
    assert.equal(unLast.status, 0, unLast.stderr);
    assert.ok(!fs.existsSync(staged));
    assert.ok(sb.calls().some((a) => a.join(' ').startsWith(`plugin uninstall ${SLUG}@${SLUG}-local`)));
    assert.ok(sb.calls().some((a) => a.join(' ') === `plugin marketplace remove ${SLUG}-local`));
  });

  test('codex: multi-workspace --uninstall isolation, missing-staging cleanup, plugin add non-zero failure, and <0.173 warning', () => {
    const sb = sandbox({ FAKE_VERSION: 'codex-cli 0.173.0' });
    const wsA = path.join(sb.root, 'paper-a');
    const wsB = path.join(sb.root, 'paper-b');
    fs.mkdirSync(wsA);
    fs.mkdirSync(wsB);

    // Install globally + into two separate paper workspaces
    const global = sb.install('--host', 'codex');
    assert.equal(global.status, 0, global.stderr + global.stdout);
    assert.equal(fs.readdirSync(path.join(sb.homeDir, '.codex', 'agents')).filter((f) => f.startsWith('aps-')).length, 18);
    assert.match(global.stdout, /ignores hooks bundled in plugins/);

    const rA = sb.install('--host', 'codex', '--workspace', wsA);
    assert.equal(rA.status, 0, rA.stderr + rA.stdout);
    const rB = sb.install('--host', 'codex', '--workspace', wsB);
    assert.equal(rB.status, 0, rB.stderr + rB.stdout);

    assert.equal(fs.readdirSync(path.join(wsA, '.codex', 'agents')).filter((f) => f.startsWith('aps-')).length, 18);
    assert.equal(fs.readdirSync(path.join(wsB, '.codex', 'agents')).filter((f) => f.startsWith('aps-')).length, 18);
    assert.ok(sb.calls().some((a) => a.join(' ') === `plugin add ${SLUG}@${SLUG}-local`));
    assert.ok(fs.readFileSync(path.join(wsA, '.codex', 'hooks.json'), 'utf8').includes(CODEX_HOOK_MARKER));
    assert.match(rA.stdout, /trusted project/);
    assert.match(rA.stdout, /\.gitignore/);

    // Uninstalling wsA MUST ONLY remove wsA hooks & agents — wsB, global agents, global plugin, and staging stay intact
    const staged = path.join(sb.homeDir, '.accept-paper-swarm', 'marketplaces', 'codex');
    assert.ok(fs.existsSync(staged));
    sb.clearLog();
    const unA = sb.install('--host', 'codex', '--workspace', wsA, '--uninstall');
    assert.equal(unA.status, 0, unA.stderr + unA.stdout);
    assert.equal(fs.readdirSync(path.join(wsA, '.codex', 'agents')).filter((f) => f.startsWith('aps-')).length, 0);
    assert.ok(!fs.existsSync(path.join(wsA, '.codex', 'hooks.json')));
    assert.equal(fs.readdirSync(path.join(wsB, '.codex', 'agents')).filter((f) => f.startsWith('aps-')).length, 18, 'wsB agents untouched');
    assert.ok(fs.existsSync(path.join(wsB, '.codex', 'hooks.json')), 'wsB hooks untouched');
    assert.equal(fs.readdirSync(path.join(sb.homeDir, '.codex', 'agents')).filter((f) => f.startsWith('aps-')).length, 18, 'global agents untouched');
    assert.ok(fs.existsSync(staged), 'global codex staging dir preserved on --workspace --uninstall');
    assert.equal(sb.calls().length, 0, '--workspace --uninstall must not remove global Codex plugin or marketplace');

    // Workspace uninstall still succeeds even when staging dir was already deleted
    fs.rmSync(staged, { recursive: true, force: true });
    const unB = sb.install('--host', 'codex', '--workspace', wsB, '--uninstall');
    assert.equal(unB.status, 0, unB.stderr + unB.stdout);
    assert.ok(!fs.existsSync(path.join(wsB, '.codex', 'hooks.json')));

    // Global uninstall removes global agents & staging and invokes codex plugin/marketplace remove
    const unGlobal = sb.install('--host', 'codex', '--uninstall');
    assert.equal(unGlobal.status, 0, unGlobal.stderr + unGlobal.stdout);
    assert.equal(fs.readdirSync(path.join(sb.homeDir, '.codex', 'agents')).filter((f) => f.startsWith('aps-')).length, 0);
    assert.ok(sb.calls().some((a) => a.join(' ') === `plugin remove ${SLUG}@${SLUG}-local`));

    // Older Codex (< 0.173.0) warns; failed `codex plugin add` exits non-zero
    const oldCodex = sb.install('--host', 'codex', { FAKE_VERSION: 'codex-cli 0.150.0' });
    assert.equal(oldCodex.status, 0, oldCodex.stderr);
    assert.match(oldCodex.stdout, /older than 0\.173\.0/);

    const failAdd = sb.install('--host', 'codex', { FAKE_FAIL_PREFIX: 'plugin add' });
    assert.equal(failAdd.status, 1, 'codex plugin add failure must return non-zero exit code');
    assert.match(failAdd.stderr, /plugin add failed/);
  });

  test('gemini-cli: extensions install/link --consent, --workspace isolation warning, and settings.json diagnostics', () => {
    const sb = sandbox();
    const r = sb.install('--host', 'gemini-cli');
    assert.equal(r.status, 0, r.stderr + r.stdout);
    const inst = sb.calls().find((a) => a[0] === 'extensions' && a[1] === 'install');
    assert.ok(inst && inst.includes('--consent'));
    assert.ok(inst[2].endsWith(path.join('gemini-cli', SLUG)));

    // --link uses `gemini extensions link <dist-dir> --consent`
    sb.clearLog();
    const linked = sb.install('--host', 'gemini-cli', '--link');
    assert.equal(linked.status, 0, linked.stderr + linked.stdout);
    const linkCall = sb.calls().find((a) => a[0] === 'extensions' && a[1] === 'link');
    assert.ok(linkCall && linkCall.includes('--consent'));

    // --workspace warning + settings.json diagnostics (`model` string & `enableAgents: false`)
    writeRel(sb.homeDir, '.gemini/settings.json', JSON.stringify({ model: 'gemini-2.5-pro', experimental: { enableAgents: false } }));
    const ws = path.join(sb.root, 'gws');
    fs.mkdirSync(ws, { recursive: true });
    const withWs = sb.install('--host', 'gemini-cli', '--workspace', ws);
    assert.equal(withWs.status, 0, withWs.stderr + withWs.stdout);
    assert.match(withWs.stdout, /user-scoped/);
    assert.match(withWs.stdout, /"model" set to a string/);
    assert.match(withWs.stdout, /enableAgents/);

    // --workspace --uninstall leaves global extension untouched
    sb.clearLog();
    const unWs = sb.install('--host', 'gemini-cli', '--workspace', ws, '--uninstall');
    assert.equal(unWs.status, 0, unWs.stderr + unWs.stdout);
    assert.equal(sb.calls().length, 0);
    assert.match(unWs.stdout, /left untouched/);
  });

  test('antigravity: --workspace copies plugin/ into <ws>/.agents/plugins and uninstall removes it; dry-run touches nothing', () => {
    const sb = sandbox();
    const ws = path.join(sb.root, 'ws');
    fs.mkdirSync(ws);
    const r = sb.install('--host', 'antigravity', '--workspace', ws);
    assert.equal(r.status, 0, r.stderr);
    const dest = path.join(ws, '.agents', 'plugins', SLUG);
    assert.ok(fs.existsSync(path.join(dest, 'plugin.json')));
    sb.install('--host', 'antigravity', '--workspace', ws, '--uninstall');
    assert.ok(!fs.existsSync(dest));
    const dry = sb.install('--host', 'all', '--dry-run');
    assert.equal(dry.status, 0, dry.stderr);
    assert.match(dry.stdout, /\$ .*fake-cli\.mjs|plugin marketplace add/);
    assert.ok(!fs.existsSync(path.join(sb.homeDir, '.accept-paper-swarm')));
    assert.equal(sb.install('--host', 'kimi').status, 1);
  });
});
