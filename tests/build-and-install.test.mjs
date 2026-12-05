/**
 * Multi-host packaging (v1.5.0): build-targets bundles for Claude Code / Codex / Gemini CLI, validate-targets,
 * shell-agnostic Codex hook launcher, hook entry executed from a built bundle, and install/uninstall flows driven
 * through fake host CLIs (no real user configuration is touched).
 */
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { PLUGIN_DIR, REPO_ROOT, SLUG, isolatedHookEnv, makeTmpDir, rmrf, writeRel } from './helpers/swarm-fixtures.mjs';
import { PAPER_SWARM_ROLES, atomicWriteJson, buildDefaultOwnership } from '../plugin/hooks/lib-swarm-scope.mjs';
import { agentNameForRole } from '../plugin/hooks/core/host-profile.mjs';
import { SKILL_DESCRIPTION_MAX, buildTargets, parseSkill } from '../scripts/build-targets.mjs';
import { validateTargets } from '../scripts/validate-targets.mjs';
import { CODEX_HOOK_MARKER } from '../plugin/hooks/core/codex-workspace.mjs';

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

describe('build-targets', () => {
  test('all three bundles pass structural validation', () => {
    const res = validateTargets({ out });
    assert.deepEqual(res.errors, []);
    assert.equal(res.ok, true);
  });

  test('skills: verbatim bodies + host preface, host-specific descriptions within the 1024-char limit', () => {
    for (const host of ['claude-code', 'codex', 'gemini-cli']) {
      for (const name of [SLUG, ...PAPER_SWARM_ROLES.map((r) => `${SLUG}-${r}`)]) {
        const src = parseSkill(fs.readFileSync(path.join(PLUGIN_DIR, 'skills', name, 'SKILL.md'), 'utf8'));
        const built = parseSkill(fs.readFileSync(path.join(bundle(host), 'skills', name, 'SKILL.md'), 'utf8'));
        assert.equal(built.name, name);
        assert.ok(built.description.length > 0 && built.description.length <= SKILL_DESCRIPTION_MAX, `${host}/${name}`);
        assert.ok(built.body.includes(`runtime/${host}.md`), `${host}/${name} preface`);
        const srcBody = src.body.replace(/^\n+/, '');
        const afterHeading = srcBody.slice(srcBody.indexOf('\n') + 1).trim();
        assert.ok(built.body.includes(afterHeading.slice(0, 400)), `${host}/${name} body copied verbatim`);
        if (name === SLUG) {
          assert.doesNotMatch(built.description, /\/swarm is active/i, 'coordinator description must not require Antigravity /swarm');
        } else {
          assert.ok(built.description.length < 450, `${host}/${name} role description stays short`);
          assert.match(built.description, /do not invoke directly/);
        }
      }
    }
    // Source skills (Antigravity bundle) are untouched by the build
    assert.match(fs.readFileSync(path.join(PLUGIN_DIR, 'skills', SLUG, 'SKILL.md'), 'utf8'), /Antigravity native \/swarm/);
  });

  test('Claude Code: exec-form hooks via ${CLAUDE_PLUGIN_ROOT}, 18 agents preloading their role skill, start command', () => {
    const root = bundle('claude-code');
    const hooks = JSON.parse(fs.readFileSync(path.join(root, 'hooks', 'hooks.json'), 'utf8'));
    const pre = hooks.hooks.PreToolUse[0];
    assert.equal(pre.matcher, 'Write|Edit|MultiEdit|NotebookEdit');
    assert.equal(pre.hooks[0].command, 'node');
    assert.deepEqual(pre.hooks[0].args, ['${CLAUDE_PLUGIN_ROOT}/hooks/hook-entry.mjs', '--host', 'claude-code', '--event', 'pre-tool']);
    for (const role of PAPER_SWARM_ROLES) {
      const text = fs.readFileSync(path.join(root, 'agents', `${agentNameForRole(role)}.md`), 'utf8');
      assert.match(text, new RegExp(`^  - ${SLUG}:${SLUG}-${role}$`, 'm'), role);
    }
    assert.match(fs.readFileSync(path.join(root, 'commands', 'start.md'), 'utf8'), /\$ARGUMENTS/);
    const manifest = JSON.parse(fs.readFileSync(path.join(root, '.claude-plugin', 'plugin.json'), 'utf8'));
    assert.deepEqual(manifest.network.hosts.sort(), ['api.crossref.org', 'api.openalex.org', 'api.unpaywall.org', 'export.arxiv.org']);
  });

  test('Codex: workspace hooks merge with foreign hooks, are idempotent, deny a protected write, and uninstall cleanly', () => {
    const cli = path.join(bundle('codex'), 'hooks', 'aps-runtime-cli.mjs');
    assert.ok(!fs.existsSync(path.join(bundle('codex'), 'hooks', 'hooks.json')), 'Codex plugin must not ship ignored plugin hooks');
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
    const ours = (ev) => doc.hooks[ev].flatMap((g) => g.hooks).filter((h) => h.statusMessage === CODEX_HOOK_MARKER);
    assert.equal(ours('PreToolUse').length, 1);
    assert.equal(ours('SubagentStop').length, 1);
    assert.ok(doc.hooks.PreToolUse.some((g) => g.hooks.some((h) => h.command === 'echo other-tool')), 'foreign hook preserved');
    const cmd = ours('PreToolUse')[0].command;
    assert.match(cmd, /^node ".+\/hooks\/hook-entry\.mjs" --host codex --event pre-tool$/);
    const entry = /^node "(.+)" --host/.exec(cmd)[1];
    const payload = { session_id: 'cx', cwd: ws, tool_name: 'apply_patch', tool_input: { command: '*** Begin Patch\n*** Add File: inputs/x.md\n+x\n*** End Patch' } };
    const r = spawnSync(process.execPath, [entry, '--host', 'codex', '--event', 'pre-tool'], { input: JSON.stringify(payload), encoding: 'utf8', env });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(JSON.parse(r.stdout).hookSpecificOutput.permissionDecision, 'deny');
    assert.equal(run('workspace-hooks', 'remove', '--cwd', ws).status, 0);
    const after = JSON.parse(fs.readFileSync(path.join(ws, '.codex', 'hooks.json'), 'utf8'));
    assert.ok(!JSON.stringify(after).includes(CODEX_HOOK_MARKER));
    assert.equal(after.hooks.SessionStart[0].hooks[0].command, 'echo other-tool');
    const toml = fs.readFileSync(path.join(bundle('codex'), 'codex-agents', 'aps-lit-checker.toml'), 'utf8');
    assert.match(toml, /^name = "aps-lit-checker"$/m);
    assert.match(toml, /^developer_instructions = '''$/m);
  });

  test('Gemini CLI: ${extensionPath} hook commands with millisecond timeouts, GEMINI.md context file', () => {
    const root = bundle('gemini-cli');
    const hooks = JSON.parse(fs.readFileSync(path.join(root, 'hooks', 'hooks.json'), 'utf8'));
    const before = hooks.hooks.BeforeTool[0];
    assert.equal(before.matcher, 'write_file|replace');
    assert.match(before.hooks[0].command, /^node "\$\{extensionPath\}\$\{\/\}hooks\$\{\/\}hook-entry\.mjs" --host gemini-cli --event pre-tool$/);
    assert.ok(before.hooks[0].timeout >= 1000);
    assert.match(fs.readFileSync(path.join(root, 'GEMINI.md'), 'utf8'), new RegExp(`skill \`${SLUG}\``));
    assert.match(fs.readFileSync(path.join(root, 'commands', `${SLUG}.toml`), 'utf8'), /\{\{args\}\}/);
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

  test('validate-targets reports missing agents and broken manifests', () => {
    const broken = makeTmpDir('aps-broken-');
    roots.push(broken);
    fs.cpSync(path.join(out, 'claude-code'), path.join(broken, 'claude-code'), { recursive: true });
    fs.rmSync(path.join(broken, 'claude-code', SLUG, 'agents', 'aps-deai-checker.md'));
    fs.writeFileSync(path.join(broken, 'claude-code', SLUG, '.claude-plugin', 'plugin.json'), '{"name":"other","version":"0"}');
    const res = validateTargets({ hosts: ['claude-code'], out: broken });
    assert.equal(res.ok, false);
    assert.ok(res.errors.some((e) => /aps-deai-checker/.test(e)));
    assert.ok(res.errors.some((e) => /plugin\.json name\/version mismatch/.test(e)));
  });
});

describe('install / uninstall (fake host CLIs, isolated HOME)', () => {
  function sandbox() {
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
        "if (argv.includes('--version')) console.log('fake 1.0');",
        "else if (argv.includes('--json')) console.log('[]');",
      ].join('\n')
    );
    const env = isolatedHookEnv({
      USERPROFILE: homeDir,
      HOME: homeDir,
      CODEX_HOME: path.join(homeDir, '.codex'),
      FAKE_CLI_LOG: log,
      APS_CLAUDE_BIN: fake,
      APS_CODEX_BIN: fake,
      APS_GEMINI_BIN: fake,
    });
    const install = (...args) => spawnSync(process.execPath, [INSTALL, '--out', path.join(root, 'dist'), ...args], { encoding: 'utf8', env, cwd: root });
    const calls = () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
    return { root, homeDir, install, calls };
  }

  test('claude-code: stage to ~/.accept-paper-swarm, marketplace add + plugin install (user scope)', () => {
    const sb = sandbox();
    const r = sb.install('--host', 'claude-code');
    assert.equal(r.status, 0, r.stderr + r.stdout);
    const staged = path.join(sb.homeDir, '.accept-paper-swarm', 'marketplaces', 'claude-code');
    assert.ok(fs.existsSync(path.join(staged, '.claude-plugin', 'marketplace.json')));
    const seq = sb.calls().filter((a) => !a.includes('--version')).map((a) => a.slice(0, 3).join(' '));
    assert.deepEqual(seq, ['plugin marketplace list', 'plugin marketplace add', 'plugin list --json', `plugin install ${SLUG}@${SLUG}-local`]);
    const un = sb.install('--host', 'claude-code', '--uninstall');
    assert.equal(un.status, 0, un.stderr);
    assert.ok(!fs.existsSync(staged));
    assert.ok(sb.calls().some((a) => a.join(' ').startsWith(`plugin uninstall ${SLUG}@${SLUG}-local`)));
  });

  test('codex: plugin add + 18 role agents in CODEX_HOME/agents + workspace hooks; uninstall removes them', () => {
    const sb = sandbox();
    const ws = path.join(sb.root, 'paper');
    fs.mkdirSync(ws);
    const r = sb.install('--host', 'codex', '--workspace', ws);
    assert.equal(r.status, 0, r.stderr + r.stdout);
    const agents = path.join(ws, '.codex', 'agents');
    assert.equal(fs.readdirSync(agents).filter((f) => f.startsWith('aps-')).length, 18);
    assert.ok(sb.calls().some((a) => a.join(' ') === `plugin add ${SLUG}@${SLUG}-local`));
    assert.ok(fs.readFileSync(path.join(ws, '.codex', 'hooks.json'), 'utf8').includes(CODEX_HOOK_MARKER));
    assert.match(r.stdout, /trusted project/);
    sb.install('--host', 'codex', '--workspace', ws, '--uninstall');
    assert.equal(fs.readdirSync(agents).filter((f) => f.startsWith('aps-')).length, 0);
    assert.ok(!fs.existsSync(path.join(ws, '.codex', 'hooks.json')));
    const global = sb.install('--host', 'codex');
    assert.equal(fs.readdirSync(path.join(sb.homeDir, '.codex', 'agents')).filter((f) => f.startsWith('aps-')).length, 18);
    assert.match(global.stdout, /ignores hooks bundled in plugins/);
  });

  test('gemini-cli: extensions install --consent from the staged extension', () => {
    const sb = sandbox();
    const r = sb.install('--host', 'gemini-cli');
    assert.equal(r.status, 0, r.stderr + r.stdout);
    const inst = sb.calls().find((a) => a[0] === 'extensions' && a[1] === 'install');
    assert.ok(inst && inst.includes('--consent'));
    assert.ok(inst[2].endsWith(path.join('gemini-cli', SLUG)));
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
    assert.match(dry.stdout, /\$ fake-cli\.mjs|plugin marketplace add/);
    assert.ok(!fs.existsSync(path.join(sb.homeDir, '.accept-paper-swarm')));
    assert.equal(sb.install('--host', 'kimi').status, 1);
  });
});
