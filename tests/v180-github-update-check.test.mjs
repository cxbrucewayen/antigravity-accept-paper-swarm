/**
 * Full-coverage automated acceptance, security (CSO L1–L7), performance & zero-regression suite
 * for `accept-paper-swarm` v1.8.0 (`AC-180-01` .. `AC-180-24` & all 24 `state-matrix` cells).
 */
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as http from 'node:http';
import * as net from 'node:net';
import * as os from 'node:os';
import * as path from 'node:path';
import { performance } from 'node:perf_hooks';
import { after, before, describe, test } from 'node:test';
import { pathToFileURL } from 'node:url';

// CSO L7: Direct static ESM imports of all v1.8.0 new & modified code modules
import {
  DEFAULT_HANDOFF_TTL_MS,
  DEFAULT_NEGATIVE_BACKOFF_TTL_MS,
  DEFAULT_UPDATE_CHECK_TIMEOUT_MS,
  DEFAULT_UPDATE_CHECK_TTL_MS,
  DEFAULT_UPDATE_REMOTE_URL,
  HANDOFF_SCHEMA,
  MAX_HANDOFF_PROMPT_CHARS,
  SelfUpdateError,
  UPDATE_STATE_SCHEMA,
  buildContinuationPrompt,
  checkRemoteUpdateFast,
  commitsCompatible,
  consumePendingUpgradeHandoff,
  inspectSelfUpdateCacheForDoctor,
  peekPendingUpgradeHandoff,
  postAntigravityCreateConversation,
  runSafeSelfUpgrade,
  sanitizeHandoffPrompt,
  savePendingUpgradeHandoff,
  snoozeUpdateCommit,
  validateLoopbackLsAddress,
  validateSafeGitRemoteUrl,
} from '../plugin/hooks/lib-self-update.mjs';
import {
  detectApsWakeupSignal,
  detectPromptHookHost,
  encodePromptUpdateOutput,
  evaluatePrePromptUpdate,
  runPrePromptUpdateHook,
} from '../plugin/hooks/pre-prompt-update.mjs';
import * as apsRuntimeCli from '../plugin/hooks/aps-runtime-cli.mjs';
import { evaluateShellCommand } from '../plugin/hooks/core/shell-guard.mjs';
import {
  CODEX_HOOK_MARKER,
  codexWorkspaceHooksStatus,
  installCodexWorkspaceHooks,
  uninstallCodexWorkspaceHooks,
} from '../plugin/hooks/core/codex-workspace.mjs';
import {
  DEAI_BLIND_READ_EXTRA_GLOBS,
  DEFAULT_OWNERSHIP,
  PAPER_SWARM_ROLES,
  atomicWriteJson,
  buildDefaultOwnership,
  evaluateWorkerWrite,
} from '../plugin/hooks/lib-swarm-scope.mjs';
import {
  mergeInstallReceiptHost,
  readInstallReceipt,
  runDoctorChecks,
} from '../plugin/hooks/lib-swarm-diagnostics.mjs';
import { HOSTS, apsHomeMode, resolveApsUserHome } from '../plugin/hooks/core/host-profile.mjs';
import { startRun, stopRun } from '../plugin/hooks/core/run-state.mjs';
import { registerSessionRole, unregisterSessionRole } from '../plugin/hooks/core/identity.mjs';
import { runHook } from '../plugin/hooks/hook-entry.mjs';
import { SUBCOMMANDS } from '../plugin/hooks/paper-tools-cli.mjs';
import { STYLE_SCHEMA } from '../plugin/hooks/lib-style-profiles.mjs';
import * as validatePluginMod from '../scripts/validate-plugin.mjs';
import {
  BUILDABLE_HOSTS,
  buildTargets,
  resolveRepoGitCommitSha,
  resolveRepoRemoteUrl,
  rewriteSkillForHost,
  sourceMeta,
} from '../scripts/build-targets.mjs';
import { checkPrePromptHook, findAntigravityLeaks, validateTargets } from '../scripts/validate-targets.mjs';
import * as installMod from '../scripts/install.mjs';
import * as apsSwarmMod from '../orchestrator/aps-swarm.mjs';
import {
  HOOKS_DIR,
  PLUGIN_DIR,
  REPO_ROOT,
  SLUG,
  isolatedHookEnv,
  makeTmpDir,
  rmrf,
  workerSteps,
  writeRel,
  writeTranscript,
} from './helpers/swarm-fixtures.mjs';

const DIR_LINK_TYPE = process.platform === 'win32' ? 'junction' : 'dir';
const RUNTIME_CLI = path.join(HOOKS_DIR, 'aps-runtime-cli.mjs');
const PRE_PROMPT_CLI = path.join(HOOKS_DIR, 'pre-prompt-update.mjs');
const INSTALL_SCRIPT = path.join(REPO_ROOT, 'scripts', 'install.mjs');
const APS_SWARM_CLI = path.join(REPO_ROOT, 'orchestrator', 'aps-swarm.mjs');
const REAL_USER_APS_HOME = path.join(os.homedir(), '.accept-paper-swarm');
const LOCKED_RESPONSE_STY_SHA256 = '45b6363bfd4adf0ce13c93bc9be3ba3a85c7c8c35607c3ee9b57521f232a8156';

// CSO L7: Exact repo-relative string literals for all modified non-code manifests, skills, scripts & docs
const V180_NONCODE_ASSET_LITERALS = Object.freeze([
  'package.json',
  'plugin/plugin.json',
  'plugin/hooks.json',
  'plugin/rules/AGENTS.md',
  'plugin/skills/accept-paper-swarm/SKILL.md',
  'plugin/skills/accept-paper-swarm/references/brief-templates.md',
  'plugin/skills/accept-paper-swarm/references/collaboration-playbooks.md',
  'plugin/skills/accept-paper-swarm-deai-checker/SKILL.md',
  'install.ps1',
  'install.sh',
  'README.md',
  'ARCHITECTURE.md',
  'INSTALL.md',
  'examples/swarm-ownership.example.json',
  'plugin/assets/templates/response-letter/template-manifest.json',
  'plugin/assets/templates/response-letter/response-template.sty',
]);

function sha256File(absPath) {
  return crypto.createHash('sha256').update(fs.readFileSync(absPath)).digest('hex');
}

function readRepoText(relLiteral) {
  return fs.readFileSync(path.join(REPO_ROOT, ...relLiteral.split('/')), 'utf8');
}

function snapshotTreeWithMtime(targetDir) {
  if (!fs.existsSync(targetDir)) return { exists: false, entries: [] };
  const entries = [];
  const walk = (dir) => {
    for (const name of fs.readdirSync(dir).sort()) {
      const full = path.join(dir, name);
      const rel = path.relative(targetDir, full).split(path.sep).join('/');
      const st = fs.lstatSync(full);
      if (st.isSymbolicLink()) {
        entries.push({ rel, kind: 'symlink', link: fs.readlinkSync(full) });
      } else if (st.isDirectory()) {
        entries.push({ rel, kind: 'dir' });
        walk(full);
      } else if (st.isFile()) {
        entries.push({ rel, kind: 'file', size: st.size, mtimeMs: Math.trunc(st.mtimeMs), sha256: sha256File(full) });
      }
    }
  };
  walk(targetDir);
  return { exists: true, entries };
}

const IMPORT_TIME_REAL_HOME_SNAPSHOT = snapshotTreeWithMtime(REAL_USER_APS_HOME);
const SAVED_ENV_KEYS = [
  'SWARM_STATE_ROOT',
  'APS_STYLES_HOME',
  'APS_DIAGNOSTICS_HOME',
  'APS_HOME',
  'APS_FORCE_GLOBAL_HOME',
  'APS_ROLE',
  'APS_AGENT_ROLE',
  'APS_SELF_UPDATE_CHECK',
  'APS_UPDATE_REMOTE_URL',
  'APS_UPDATE_SRC_DIR',
  'ANTIGRAVITY_LS_ADDRESS',
  'ANTIGRAVITY_CSRF_TOKEN',
  'ANTIGRAVITY_CONVERSATION_ID',
  'APS_SESSION_ID',
  'PLUGIN_DATA',
];
const savedProcessEnv = {};
const tmpDirs = [];
let suiteSandboxRoot = '';
let beforeRealHomeSnapshot = null;

function allocTmp(prefix = 'v180-') {
  const d = makeTmpDir(prefix);
  tmpDirs.push(d);
  return d;
}

function makeSandboxEnv(baseDir = suiteSandboxRoot, extra = {}) {
  const home = path.join(baseDir, 'fake-os-home');
  const apsHome = path.join(baseDir, 'aps-home');
  const stylesHome = path.join(apsHome, 'styles');
  const diagHome = path.join(apsHome, 'diagnostics');
  const stateRoot = path.join(baseDir, 'state-root');
  fs.mkdirSync(home, { recursive: true });
  const env = isolatedHookEnv(
    {
      HOME: home,
      USERPROFILE: home,
      APS_HOME: apsHome,
      APS_STYLES_HOME: stylesHome,
      APS_DIAGNOSTICS_HOME: diagHome,
      SWARM_STATE_ROOT: stateRoot,
      ...extra,
    },
    { stripPluginRoot: false }
  );
  for (const k of [
    'APS_FORCE_GLOBAL_HOME',
    'APS_ROLE',
    'APS_AGENT_ROLE',
    'APS_SELF_UPDATE_CHECK',
    'APS_UPDATE_REMOTE_URL',
    'APS_UPDATE_SRC_DIR',
    'ANTIGRAVITY_LS_ADDRESS',
    'ANTIGRAVITY_CSRF_TOKEN',
    'ANTIGRAVITY_CONVERSATION_ID',
    'APS_SESSION_ID',
  ]) {
    if (!Object.hasOwn(extra, k)) delete env[k];
  }
  return env;
}

function runRuntimeCliSync(args, { cwd = REPO_ROOT, env } = {}) {
  const useEnv = env || makeSandboxEnv();
  const r = spawnSync(process.execPath, [RUNTIME_CLI, ...args], { cwd, encoding: 'utf8', env: useEnv });
  let json = null;
  try {
    json = JSON.parse((r.stdout || '').trim());
  } catch {
    json = null;
  }
  return { status: r.status, stdout: r.stdout || '', stderr: r.stderr || '', json };
}

function runPrePromptCliSync(stdinText, argv = [], env = makeSandboxEnv()) {
  const r = spawnSync(process.execPath, [PRE_PROMPT_CLI, ...argv], {
    input: stdinText,
    encoding: 'utf8',
    env,
  });
  return { status: r.status, stdout: r.stdout || '', stderr: r.stderr || '' };
}

function gitExec(args, cwd) {
  const r = spawnSync('git', args, {
    cwd,
    encoding: 'utf8',
    windowsHide: true,
    env: {
      ...process.env,
      GIT_TERMINAL_PROMPT: '0',
      GIT_AUTHOR_NAME: 'APS Test',
      GIT_AUTHOR_EMAIL: 'aps-test@example.com',
      GIT_COMMITTER_NAME: 'APS Test',
      GIT_COMMITTER_EMAIL: 'aps-test@example.com',
    },
  });
  assert.equal(r.status, 0, `git ${args.join(' ')} failed: ${r.stderr || r.stdout}`);
  return (r.stdout || '').trim();
}

before(() => {
  beforeRealHomeSnapshot = snapshotTreeWithMtime(REAL_USER_APS_HOME);
  assert.deepEqual(
    beforeRealHomeSnapshot,
    IMPORT_TIME_REAL_HOME_SNAPSHOT,
    'Module static imports must not touch real ~/.accept-paper-swarm'
  );
  for (const k of SAVED_ENV_KEYS) savedProcessEnv[k] = process.env[k];
  suiteSandboxRoot = allocTmp('aps-v180-suite-');
  process.env.APS_HOME = path.join(suiteSandboxRoot, 'aps-home');
  process.env.APS_STYLES_HOME = path.join(process.env.APS_HOME, 'styles');
  process.env.APS_DIAGNOSTICS_HOME = path.join(process.env.APS_HOME, 'diagnostics');
  process.env.SWARM_STATE_ROOT = path.join(suiteSandboxRoot, 'state-root');
  delete process.env.APS_FORCE_GLOBAL_HOME;
  delete process.env.APS_ROLE;
  delete process.env.APS_AGENT_ROLE;
});

after(() => {
  for (const k of SAVED_ENV_KEYS) {
    if (savedProcessEnv[k] === undefined) delete process.env[k];
    else process.env[k] = savedProcessEnv[k];
  }
  for (const d of tmpDirs.splice(0)) rmrf(d);
  const afterRealHomeSnapshot = snapshotTreeWithMtime(REAL_USER_APS_HOME);
  assert.deepEqual(
    afterRealHomeSnapshot,
    beforeRealHomeSnapshot,
    'AC-180-04 VIOLATION: real ~/.accept-paper-swarm changed during v1.8.0 test execution!'
  );
});

// =============================================================================================
// Section 1. AC-180-01 .. AC-180-04: Architecture Conservation, DFS Build Gate, 4-Host Parity & Test Isolation
// =============================================================================================

describe('AC-180-01 .. AC-180-04: v1.8.0 Conservation, Zero-Cycle DFS Gate, 4-Host Hook Parity & Zero-Network Sandbox', () => {
  test('AC-180-01 & CSO L5–L7: 18 roles, 17 subcommands, v1.8.0 manifests, AGENTS.md <= 2048B, sty SHA-256 & non-code assets', () => {
    assert.equal(PAPER_SWARM_ROLES.length, 18);
    assert.equal(SUBCOMMANDS.length, 17);
    assert.equal(UPDATE_STATE_SCHEMA, 'aps-update-state/1');
    assert.equal(HANDOFF_SCHEMA, 'aps-upgrade-handoff/1');
    assert.equal(DEFAULT_UPDATE_CHECK_TTL_MS, 15 * 60 * 1000);
    assert.equal(DEFAULT_NEGATIVE_BACKOFF_TTL_MS, 3 * 60 * 1000);
    assert.equal(DEFAULT_UPDATE_CHECK_TIMEOUT_MS, 1200);
    assert.equal(DEFAULT_HANDOFF_TTL_MS, 15 * 60 * 1000);
    assert.equal(MAX_HANDOFF_PROMPT_CHARS, 16000);
    assert.ok(Array.isArray(apsSwarmMod.MODES) && apsSwarmMod.MODES.includes('bib-audit'));
    assert.equal(typeof installMod.recordGlobalAntigravityReceipt, 'function');

    for (const rel of V180_NONCODE_ASSET_LITERALS) {
      const abs = path.join(REPO_ROOT, ...rel.split('/'));
      assert.equal(fs.existsSync(abs), true, `Missing v1.8.0 asset: ${rel}`);
      assert.ok(fs.statSync(abs).size > 0, `Empty v1.8.0 asset: ${rel}`);
    }

    const pkg = JSON.parse(readRepoText('package.json'));
    const pluginManifest = JSON.parse(readRepoText('plugin/plugin.json'));
    const agentsMd = readRepoText('plugin/rules/AGENTS.md');
    const stySha = sha256File(path.join(REPO_ROOT, 'plugin/assets/templates/response-letter/response-template.sty'));

    assert.equal(pkg.version, '1.9.0');
    assert.equal(pkg.dependencies, undefined, 'zero runtime npm dependencies');
    assert.equal(pluginManifest.version, '1.9.0');
    assert.deepEqual(DEFAULT_OWNERSHIP, JSON.parse(readRepoText('examples/swarm-ownership.example.json')));
    assert.equal(stySha, LOCKED_RESPONSE_STY_SHA256);

    assert.doesNotMatch(agentsMd, /^---/);
    assert.ok(Buffer.byteLength(agentsMd, 'utf8') <= 2048, `AGENTS.md exceeds 2048B (${Buffer.byteLength(agentsMd, 'utf8')})`);
    assert.match(agentsMd, /update upgrade\|snooze\|handoff-consume/);
    assert.match(agentsMd, /\[accept-paper-swarm update available\]/);
    assert.match(agentsMd, /\[accept-paper-swarm post-upgrade task handoff\]/);
  });

  test('AC-180-02: validate-plugin DFS CYCLES: [], R3 allowlist, line ceilings & flat PreInvocation array (K8)', () => {
    assert.equal(validatePluginMod.HOOK_ENTRYPOINTS.has('pre-prompt-update.mjs'), true);
    assert.deepEqual(
      [...validatePluginMod.NEW_MODULE_DEPENDENCY_ALLOWLIST['lib-self-update.mjs']].sort(),
      ['core/host-profile.mjs', 'lib-swarm-scope.mjs']
    );
    assert.deepEqual(
      [...validatePluginMod.NEW_MODULE_DEPENDENCY_ALLOWLIST['pre-prompt-update.mjs']].sort(),
      ['core/host-profile.mjs', 'core/identity.mjs', 'core/run-state.mjs', 'lib-self-update.mjs', 'lib-swarm-scope.mjs']
    );
    assert.equal(validatePluginMod.HOOK_MODULE_LINE_CEILINGS['lib-self-update.mjs'], 1450);
    assert.equal(validatePluginMod.HOOK_MODULE_LINE_CEILINGS['pre-prompt-update.mjs'], 260);
    assert.equal(validatePluginMod.HOOK_MODULE_LINE_CEILINGS['aps-runtime-cli.mjs'], 1720);
    assert.equal(validatePluginMod.HOOK_MODULE_LINE_CEILINGS['lib-swarm-diagnostics.mjs'], 1620);

    const hooksCfg = JSON.parse(readRepoText('plugin/hooks.json'));
    assert.deepEqual(Object.keys(hooksCfg), [
      `${SLUG}-ownership-guard`,
      `${SLUG}-delivery-gate`,
      `${SLUG}-update-check`,
    ]);
    const preInv = hooksCfg[`${SLUG}-update-check`].PreInvocation;
    assert.equal(Array.isArray(preInv), true);
    assert.equal(preInv[0].type, 'command');
    assert.equal(preInv[0].command, 'node ./hooks/pre-prompt-update.mjs');

    const valRes = validatePluginMod.validatePlugin(PLUGIN_DIR);
    assert.equal(valRes.ok, true, valRes.errors.join('; '));

    // Negative fixture: grouped `{ matcher, hooks }` under PreInvocation must be rejected by FLAT_HOOK_EVENTS
    const badTmp = allocTmp('v180-bad-flat-hook-');
    const badPlugin = path.join(badTmp, 'plugin');
    fs.cpSync(PLUGIN_DIR, badPlugin, { recursive: true });
    fs.cpSync(path.join(REPO_ROOT, 'examples'), path.join(badTmp, 'examples'), { recursive: true });
    const badHooks = JSON.parse(fs.readFileSync(path.join(badPlugin, 'hooks.json'), 'utf8'));
    badHooks[`${SLUG}-update-check`].PreInvocation = [
      { matcher: '*', hooks: [{ type: 'command', command: 'node ./hooks/pre-prompt-update.mjs' }] },
    ];
    fs.writeFileSync(path.join(badPlugin, 'hooks.json'), JSON.stringify(badHooks, null, 2));
    const badVal = validatePluginMod.validatePlugin(badPlugin);
    assert.equal(badVal.ok, false);
    assert.ok(badVal.errors.some((e) => /FLAT handler array/i.test(e)));
  });

  test('AC-180-03 & K9: build-targets + validate-targets 4-host pre-prompt hook wiring, 40-char sourceMeta & stub-safe codex-workspace', () => {
    const meta = sourceMeta();
    assert.equal(meta.version, '1.9.0');
    assert.match(meta.gitCommitSha, /^[0-9a-f]{40}$/);
    assert.equal(resolveRepoGitCommitSha(REPO_ROOT), meta.gitCommitSha);
    assert.ok(resolveRepoRemoteUrl(REPO_ROOT, DEFAULT_UPDATE_REMOTE_URL).length > 10);

    const outDir = allocTmp('v180-targets-');
    buildTargets({ out: outDir });
    const targetVal = validateTargets({ out: outDir });
    assert.equal(targetVal.ok, true, targetVal.errors.join('; '));

    for (const host of BUILDABLE_HOSTS) {
      const bundleRoot = path.join(outDir, host, SLUG);
      const bundleJson = JSON.parse(fs.readFileSync(path.join(bundleRoot, 'aps-bundle.json'), 'utf8'));
      assert.equal(bundleJson.version, '1.9.0');
      assert.match(bundleJson.gitCommitSha, /^[0-9a-f]{40}$/);
      assert.equal(fs.existsSync(path.join(bundleRoot, 'hooks', 'lib-self-update.mjs')), true);
      assert.equal(fs.existsSync(path.join(bundleRoot, 'hooks', 'pre-prompt-update.mjs')), true);
      const compiledSkill = fs.readFileSync(path.join(bundleRoot, 'skills', SLUG, 'SKILL.md'), 'utf8');
      assert.deepEqual(findAntigravityLeaks(compiledSkill), []);
    }

    const claudeHooks = JSON.parse(fs.readFileSync(path.join(outDir, 'claude-code', SLUG, 'hooks', 'hooks.json'), 'utf8'));
    assert.ok(Array.isArray(claudeHooks.hooks.UserPromptSubmit));
    assert.ok(JSON.stringify(claudeHooks.hooks.UserPromptSubmit).includes('pre-prompt-update.mjs'));
    const geminiHooks = JSON.parse(fs.readFileSync(path.join(outDir, 'gemini-cli', SLUG, 'hooks', 'hooks.json'), 'utf8'));
    assert.ok(Array.isArray(geminiHooks.hooks.BeforeAgent));
    assert.ok(JSON.stringify(geminiHooks.hooks.BeforeAgent).includes('pre-prompt-update.mjs'));
    assert.equal(typeof checkPrePromptHook, 'function');

    // K9: codex-workspace installs 5 events incl. UserPromptSubmit even when stub dir has only hook-entry.mjs
    const stubDir = allocTmp('v180-codex-stub-');
    const stubHookEntry = writeRel(stubDir, 'hooks/hook-entry.mjs', '// stub\n');
    const codexWs = path.join(stubDir, 'paper-ws');
    fs.mkdirSync(codexWs, { recursive: true });
    const inst = installCodexWorkspaceHooks({ workspace: codexWs, hookEntry: stubHookEntry, pinNode: true });
    assert.deepEqual(inst.events, ['PreToolUse', 'UserPromptSubmit', 'SubagentStart', 'SubagentStop', 'Stop']);
    const codexDoc = JSON.parse(fs.readFileSync(path.join(codexWs, '.codex', 'hooks.json'), 'utf8'));
    assert.equal(codexDoc.hooks.UserPromptSubmit[0].hooks[0].statusMessage, CODEX_HOOK_MARKER);
    assert.match(codexDoc.hooks.UserPromptSubmit[0].hooks[0].command, /pre-prompt-update\.mjs" --host codex$/);
    assert.deepEqual(codexWorkspaceHooksStatus({ workspace: codexWs }).events, inst.events);
    assert.equal(uninstallCodexWorkspaceHooks({ workspace: codexWs }).removed, true);
  });

  test('AC-180-04: APS_SELF_UPDATE_CHECK=0/false/off/no and test/sandbox context short-circuit in < 0.05 ms with 0 disk/network I/O', () => {
    const sb = allocTmp('v180-ac04-');
    for (const disabledVal of ['0', 'false', 'OFF', 'No']) {
      const env = makeSandboxEnv(sb, { APS_SELF_UPDATE_CHECK: disabledVal, APS_UPDATE_REMOTE_URL: 'https://example.invalid/repo.git' });
      const res = checkRemoteUpdateFast({ env });
      assert.deepEqual(res, { ok: true, updateAvailable: false, skipped: true, reason: 'disabled' });
    }
    assert.deepEqual(checkRemoteUpdateFast({ enabled: false }), { ok: true, updateAvailable: false, skipped: true, reason: 'disabled' });

    const isolatedEnv = makeSandboxEnv(sb);
    assert.equal(apsHomeMode({ env: isolatedEnv }), 'explicit');
    const testEnv = { ...isolatedEnv, NODE_TEST_CONTEXT: 'child-v8' };
    assert.deepEqual(checkRemoteUpdateFast({ env: testEnv }), {
      ok: true,
      updateAvailable: false,
      skipped: true,
      reason: 'test-context-isolated',
    });
    assert.equal(fs.existsSync(path.join(isolatedEnv.APS_HOME, 'update-state.json')), false, 'short-circuit must not touch disk');

    // Warmed latency benchmark (< 0.05 ms)
    let bestAvgMs = Infinity;
    for (let round = 0; round < 5; round++) {
      const t0 = performance.now();
      for (let i = 0; i < 200; i++) {
        checkRemoteUpdateFast({ env: testEnv });
      }
      bestAvgMs = Math.min(bestAvgMs, (performance.now() - t0) / 200);
    }
    assert.ok(bestAvgMs < 0.05, `Expected test-context short-circuit < 0.05 ms, got ${bestAvgMs.toFixed(4)} ms`);
  });
});

// =============================================================================================
// Section 2. AC-180-05 .. AC-180-08: 4-Host Pre-Prompt Wire Protocol, <0.5ms 4-Gate Filter & 100% Fail-Open
// =============================================================================================

describe('AC-180-05 .. AC-180-08: 4-Host Pre-Prompt Protocol, Wakeup Signals A/B/C, <0.5ms Gates & Fail-Open', () => {
  test('AC-180-05: exact 4-host detection & wire JSON encoding (empty noop vs injected context) in-process and over stdin', () => {
    assert.equal(detectPromptHookHost({ conversationId: 'agy-1', prompt: 'hi' }, []), 'antigravity');
    assert.equal(detectPromptHookHost({ hook_event_name: 'UserPromptSubmit', prompt: 'hi' }, []), 'claude-code');
    assert.equal(detectPromptHookHost({ thread_id: 'thr-1', turn_id: 't-1', prompt: 'hi' }, []), 'codex');
    assert.equal(detectPromptHookHost({ hook_event_name: 'BeforeAgent', prompt: 'hi' }, []), 'gemini-cli');
    assert.equal(detectPromptHookHost({}, ['--host', 'codex']), 'codex');

    assert.deepEqual(encodePromptUpdateOutput('antigravity', { inject: false }), { stdout: '{}\n', stderr: '', exitCode: 0 });
    assert.deepEqual(encodePromptUpdateOutput('gemini-cli', { inject: false }), { stdout: '{}\n', stderr: '', exitCode: 0 });
    assert.deepEqual(encodePromptUpdateOutput('claude-code', { inject: false }), { stdout: '', stderr: '', exitCode: 0 });
    assert.deepEqual(encodePromptUpdateOutput('codex', { inject: false }), { stdout: '', stderr: '', exitCode: 0 });

    const agyInj = JSON.parse(encodePromptUpdateOutput('antigravity', { inject: true, context: 'UPD_CTX' }).stdout);
    assert.deepEqual(agyInj, { injectSteps: [{ systemMessage: { systemMessage: 'UPD_CTX' } }] });
    for (const h of ['claude-code', 'codex']) {
      const parsed = JSON.parse(encodePromptUpdateOutput(h, { inject: true, context: 'UPD_CTX' }).stdout);
      assert.deepEqual(parsed, { hookSpecificOutput: { hookEventName: 'UserPromptSubmit', additionalContext: 'UPD_CTX' } });
    }
    const gemInj = JSON.parse(encodePromptUpdateOutput('gemini-cli', { inject: true, context: 'UPD_CTX' }).stdout);
    assert.deepEqual(gemInj, { hookSpecificOutput: { hookEventName: 'BeforeAgent', additionalContext: 'UPD_CTX' } });

    // Subprocess stdin roundtrip across all 4 hosts
    const sb = allocTmp('v180-ac05-cli-');
    const env = makeSandboxEnv(sb);
    for (const [host, expectedEmpty] of [
      ['antigravity', '{}\n'],
      ['claude-code', ''],
      ['codex', ''],
      ['gemini-cli', '{}\n'],
    ]) {
      const r = runPrePromptCliSync(JSON.stringify({ prompt: 'fix typo in app.js' }), ['--host', host], env);
      assert.equal(r.status, 0);
      assert.equal(r.stdout, expectedEmpty);
      assert.equal(r.stderr, '');
    }
  });

  test('AC-180-06 & AC-180-07: Signals A/B/C wakeup, 4-gate <0.5ms skip (18 workers, foreign swarms, ordinary chat), session dedup & LRU cap', () => {
    const sb = allocTmp('v180-ac06-07-');
    const env = makeSandboxEnv(sb);
    const plainWs = path.join(sb, 'plain-ws');
    const activeWs = path.join(sb, 'active-ws');
    fs.mkdirSync(plainWs, { recursive: true });
    fs.mkdirSync(activeWs, { recursive: true });

    // Signal A (explicit mention vs stop-using negation)
    assert.equal(detectApsWakeupSignal('/swarm 启动 accept-paper-swarm 模式 A', plainWs), 'explicit-mention');
    assert.equal(detectApsWakeupSignal('$accept-paper-swarm check refs.bib', plainWs), 'explicit-mention');
    assert.equal(detectApsWakeupSignal('退出 accept-paper-swarm，普通聊天', plainWs), null);
    assert.equal(detectApsWakeupSignal('stop using accept-paper-swarm', plainWs), null);

    // Signal B (Modes A–E academic intents)
    assert.equal(detectApsWakeupSignal('请参考范文与写作标准起草一篇英文 LaTeX 学术论文初稿', plainWs), 'academic-mode-intent');
    assert.equal(detectApsWakeupSignal('把这批学术 PDF 按 1:1 300 DPI 转录成 Markdown', plainWs), 'academic-mode-intent');
    assert.equal(detectApsWakeupSignal('从这几篇顶会提炼一套 0-7 章写作标准包', plainWs), 'academic-mode-intent');
    assert.equal(detectApsWakeupSignal('帮我对 references.bib 做文献真伪与撤稿核查', plainWs), 'academic-mode-intent');
    assert.equal(detectApsWakeupSignal('根据审稿人意见对 LaTeX 手稿进行返修并撰写逐点回信 response letter', plainWs), 'academic-mode-intent');
    assert.equal(detectApsWakeupSignal('Write a quick unit test for Array.prototype.map in JS', plainWs), null);

    // Signal C (active workspace ownership.json / active-run.json)
    startRun({ cwd: activeWs, host: 'codex', mode: 'bib-audit' });
    assert.equal(detectApsWakeupSignal('请看第三节补充说明', activeWs), 'active-workspace');
    stopRun({ cwd: activeWs });
    atomicWriteJson(path.join(activeWs, `.${SLUG}`, 'ownership.json'), buildDefaultOwnership());
    assert.equal(detectApsWakeupSignal('请看第三节补充说明', activeWs), 'active-workspace');

    // Gate 1: system envelopes & 18 background workers
    assert.equal(
      evaluatePrePromptUpdate({ prompt: 'The following is a <SYSTEM_MESSAGE> board ping', cwd: activeWs }, { env }).reason,
      'system-envelope'
    );
    assert.equal(
      evaluatePrePromptUpdate({ prompt: '@draft-writer-1 [swarm:accept-paper-swarm] write intro', cwd: activeWs }, { env }).reason,
      'system-envelope'
    );
    assert.equal(
      evaluatePrePromptUpdate({ prompt: '$accept-paper-swarm go', cwd: activeWs }, { env: { ...env, APS_ROLE: 'lit-researcher' } }).reason,
      'background-worker'
    );
    assert.equal(
      evaluatePrePromptUpdate({ prompt: '$accept-paper-swarm go', cwd: activeWs, agent_type: 'aps-deai-checker' }, { env }).reason,
      'background-worker'
    );
    const workerTx = writeTranscript(path.join(sb, 'worker.jsonl'), workerSteps('paper-reviser'));
    assert.equal(
      evaluatePrePromptUpdate({ prompt: 'continue task', cwd: activeWs, transcriptPath: workerTx, conversationId: 'w-tx' }, { env }).reason,
      'background-worker'
    );
    registerSessionRole({ sessionId: 'reg-worker-1', role: 'latex-checker', host: 'gemini-cli', env });
    assert.equal(
      evaluatePrePromptUpdate({ prompt: '$accept-paper-swarm go', cwd: activeWs, session_id: 'reg-worker-1' }, { host: 'gemini-cli', env }).reason,
      'background-worker'
    );
    unregisterSessionRole({ sessionId: 'reg-worker-1', env });

    // Gate 2: sibling foreign swarms yield immediately
    for (const foreignPrompt of ['/gstack-swarm ship release', '$gstack-qa run', '/eureka-research-swarm train', '/swarm launch other-domain-swarm']) {
      assert.equal(evaluatePrePromptUpdate({ prompt: foreignPrompt, cwd: activeWs }, { env }).reason, 'foreign-swarm');
    }

    // Gate 4: warm cached update injects on Turn 1, then Turn 2..N in same session skips with already-checked-in-session
    const shaLocal = '1111111111111111111111111111111111111111';
    const shaRemote = '2222222222222222222222222222222222222222';
    const nowMs = Date.now();
    const localRepoDummy = path.join(sb, 'dummy-remote-dir');
    fs.mkdirSync(localRepoDummy, { recursive: true });
    mergeInstallReceiptHost({
      env,
      host: 'antigravity',
      version: '1.8.0',
      gitCommitSha: shaLocal,
      remoteUrl: localRepoDummy,
      entry: { installed: true, version: '1.8.0', gitCommitSha: shaLocal },
    });
    atomicWriteJson(path.join(env.APS_HOME, 'update-state.json'), {
      schema: UPDATE_STATE_SCHEMA,
      remoteUrl: localRepoDummy,
      installedVersion: '1.8.0',
      installedCommitSha: shaLocal,
      remoteCommitSha: shaRemote,
      aheadOfRemote: false,
      updateAvailable: true,
      lastCheckFailed: false,
      snoozedCommitSha: null,
      checkedAt: new Date(nowMs).toISOString(),
    });
    const hookEnv = { ...env, APS_UPDATE_REMOTE_URL: localRepoDummy };

    const turn1 = runPrePromptUpdateHook({
      payload: { conversationId: 'conv-dedup-1', cwd: plainWs, prompt: '$accept-paper-swarm 模式 A 写论文' },
      host: 'antigravity',
      env: hookEnv,
      nowMs,
    });
    assert.equal(turn1.exitCode, 0);
    assert.equal(turn1.result.inject, true);
    assert.equal(turn1.result.kind, 'update-available');
    assert.match(turn1.stdout, /\[accept-paper-swarm update available\]/);
    assert.match(turn1.stdout, /\(Recommended\) A/);

    const turn2 = runPrePromptUpdateHook({
      payload: { conversationId: 'conv-dedup-1', cwd: plainWs, prompt: '$accept-paper-swarm 第二轮补充要求' },
      host: 'antigravity',
      env: hookEnv,
      nowMs: nowMs + 1000,
    });
    assert.equal(turn2.exitCode, 0);
    assert.equal(turn2.stdout, '{}\n');
    assert.equal(turn2.result.inject, false);
    assert.equal(turn2.result.reason, 'already-checked-in-session');

    // < 0.5 ms hot-path latency SLA across ordinary chat, foreign swarm, worker & same-session repeat
    const fastCases = [
      [{ conversationId: 'c-chat', cwd: plainWs, prompt: 'refactor helper function in utils.mjs' }, { env: hookEnv }],
      [{ conversationId: 'c-foreign', cwd: activeWs, prompt: '/gstack-swarm review PR' }, { env: hookEnv }],
      [{ conversationId: 'c-worker', cwd: activeWs, prompt: 'work', agent_id: 'sub-1' }, { env: hookEnv }],
      [{ conversationId: 'conv-dedup-1', cwd: plainWs, prompt: '$accept-paper-swarm turn 3' }, { host: 'antigravity', env: hookEnv, nowMs: nowMs + 2000 }],
    ];
    for (const [pl, opts] of fastCases) evaluatePrePromptUpdate(pl, opts);
    let bestGateMs = Infinity;
    for (let attempt = 0; attempt < 8 && bestGateMs >= 0.5; attempt++) {
      const t0 = performance.now();
      for (let i = 0; i < 80; i++) {
        for (const [pl, opts] of fastCases) {
          const r = evaluatePrePromptUpdate(pl, opts);
          assert.equal(r.inject, false);
        }
      }
      bestGateMs = Math.min(bestGateMs, (performance.now() - t0) / (80 * fastCases.length));
    }
    assert.ok(bestGateMs < 0.5, `Pre-prompt 4-gate skip averaged ${bestGateMs.toFixed(3)} ms (>= 0.5 ms SLA)`);

    // Opportunistic LRU pruning caps update-sessions/ at <= 256 files
    const sessionsDir = path.join(resolveApsUserHome({ kind: 'state', env: hookEnv }), 'update-sessions');
    fs.mkdirSync(sessionsDir, { recursive: true });
    for (let i = 0; i < 265; i++) {
      fs.writeFileSync(path.join(sessionsDir, `synthetic-${String(i).padStart(3, '0')}.json`), '{}');
    }
    runPrePromptUpdateHook({
      payload: { conversationId: 'conv-lru-trigger', cwd: plainWs, prompt: '$accept-paper-swarm trigger lru' },
      host: 'antigravity',
      env: hookEnv,
      nowMs: nowMs + 3000,
    });
    const remainingStamps = fs.readdirSync(sessionsDir).filter((f) => f.endsWith('.json'));
    assert.ok(remainingStamps.length <= 256, `Expected <= 256 session stamps after LRU prune, got ${remainingStamps.length}`);
  });

  test('AC-180-08: 100% Fail-Open on empty/corrupt/array stdin, unwritable state dir & unreachable remote (always exit 0)', () => {
    const sb = allocTmp('v180-ac08-');
    const blockerFile = path.join(sb, 'not-a-directory');
    fs.writeFileSync(blockerFile, 'file-blocking-mkdir');
    const brokenEnv = makeSandboxEnv(sb, {
      SWARM_STATE_ROOT: path.join(blockerFile, 'sub-state'),
      APS_HOME: path.join(blockerFile, 'sub-aps'),
      APS_UPDATE_REMOTE_URL: 'https://127.0.0.1:1/unreachable/repo.git',
    });

    for (const badInput of ['', '   ', '{broken-json', '[]', '"just-a-string"', '42']) {
      const agyOut = runPrePromptUpdateHook({ rawStdin: badInput, host: 'antigravity', env: brokenEnv });
      assert.equal(agyOut.exitCode, 0);
      assert.equal(agyOut.stdout, '{}\n');
      const ccOut = runPrePromptUpdateHook({ rawStdin: badInput, host: 'claude-code', env: brokenEnv });
      assert.equal(ccOut.exitCode, 0);
      assert.equal(ccOut.stdout, '');
    }

    const subOut = runPrePromptCliSync(
      JSON.stringify({ conversationId: 'fail-open-1', prompt: '$accept-paper-swarm start mode A' }),
      ['--host', 'antigravity'],
      brokenEnv
    );
    assert.equal(subOut.status, 0);
    assert.equal(subOut.stdout, '{}\n');
    assert.equal(subOut.stderr, '');
  });
});

// =============================================================================================
// Section 3. AC-180-09 .. AC-180-13 & AC-180-15: URL Safety, 15m/3m Cache, Timeout, Ahead-of-Remote & 7/40 SHA
// =============================================================================================

function createLightweightBareGitFixture(baseDir) {
  const bareDir = path.join(baseDir, 'remote.git');
  const workDir = path.join(baseDir, 'work-clone');
  fs.mkdirSync(bareDir, { recursive: true });
  fs.mkdirSync(workDir, { recursive: true });
  gitExec(['init', '--bare'], bareDir);
  gitExec(['symbolic-ref', 'HEAD', 'refs/heads/main'], bareDir);

  gitExec(['init'], workDir);
  gitExec(['checkout', '-b', 'main'], workDir);
  gitExec(['remote', 'add', 'origin', bareDir], workDir);
  writeRel(workDir, 'plugin/plugin.json', { name: SLUG, version: '1.8.0' });
  gitExec(['add', '.'], workDir);
  gitExec(['commit', '-m', 'c1 initial 1.8.0'], workDir);
  const c1 = gitExec(['rev-parse', 'HEAD'], workDir);
  gitExec(['push', 'origin', 'HEAD:refs/heads/main'], workDir);
  return { bareDir, workDir, c1 };
}

describe('AC-180-09 .. AC-180-13 & AC-180-15: Remote URL Whitelist, Warm/Negative Cache, Ahead-of-Remote & Snooze', () => {
  test('AC-180-09: validateSafeGitRemoteUrl blocks option injection, ext::/fd:: RCE, SMB/UNC, passwords & symlinks', () => {
    const sb = allocTmp('v180-ac09-');
    const realDir = path.join(sb, 'real-repo');
    fs.mkdirSync(realDir, { recursive: true });
    const linkDir = path.join(sb, 'symlink-repo');
    fs.symlinkSync(realDir, linkDir, DIR_LINK_TYPE);

    for (const safeUrl of [
      DEFAULT_UPDATE_REMOTE_URL,
      'ssh://git@github.com/cxbrucewayen/antigravity-accept-paper-swarm.git',
      'git@github.com:cxbrucewayen/antigravity-accept-paper-swarm.git',
      pathToFileURL(realDir).href,
      realDir,
    ]) {
      const ok = validateSafeGitRemoteUrl(safeUrl);
      assert.equal(ok.ok, true, `Expected safe remote URL to pass: ${safeUrl} (${ok.reason || ''})`);
    }

    for (const maliciousUrl of [
      '',
      '   ',
      '-oProxyCommand=calc.exe',
      '--upload-pack=/tmp/evil.sh',
      'ext::sh -c touch% /tmp/pwned',
      'fd::1',
      'http://github.com/cxbrucewayen/antigravity-accept-paper-swarm.git',
      'https://github.com/cxbrucewayen/repo\x00.git',
      'https://github.com/cxbrucewayen/%0arepo.git',
      'ssh://git:plaintextSecret@github.com/cxbrucewayen/repo.git',
      'file://attacker-smb-host/share/repo.git',
      '\\\\attacker\\share\\repo.git',
      pathToFileURL(linkDir).href,
      linkDir,
      path.join(sb, 'does-not-exist-dir'),
    ]) {
      const bad = validateSafeGitRemoteUrl(maliciousUrl);
      assert.equal(bad.ok, false, `Expected malicious remote URL to be rejected: ${maliciousUrl}`);
      assert.equal(bad.code, 'UNSAFE_GIT_REMOTE_URL');
    }

    // checkRemoteUpdateFast Fail-Opens while CLI `update upgrade` rejects with exit 1 UNSAFE_GIT_REMOTE_URL
    const env = makeSandboxEnv(sb, { APS_UPDATE_REMOTE_URL: '-oProxyCommand=evil' });
    const fastCheck = checkRemoteUpdateFast({ env, force: true });
    assert.equal(fastCheck.ok, true);
    assert.equal(fastCheck.updateAvailable, false);
    assert.equal(fastCheck.skipped, true);
    assert.equal(fastCheck.errorCode, 'UNSAFE_GIT_REMOTE_URL');

    const cliUp = runRuntimeCliSync(['update', 'upgrade', '--cwd', realDir, '--remote-url', 'ext::sh -c id', '--json'], {
      cwd: realDir,
      env,
    });
    assert.equal(cliUp.status, 1);
    assert.equal(cliUp.json?.code, 'UNSAFE_GIT_REMOTE_URL');
  });

  test('AC-180-10, AC-180-12, AC-180-13 & AC-180-15: real bare git repo 7/40-char SHA parity, 15m <1ms cache, snooze wake & aheadOfRemote 0 false alarm', () => {
    const sb = allocTmp('v180-git-lifecycle-');
    const env = makeSandboxEnv(sb);
    const { bareDir, workDir, c1 } = createLightweightBareGitFixture(sb);
    const isolatedPluginDir = path.join(sb, 'standalone-plugin');
    writeRel(isolatedPluginDir, 'plugin.json', { name: SLUG, version: '1.8.0' });

    // AC-180-13: commitsCompatible bidirectional 7-char vs 40-char matching & doctor tear immunity
    assert.equal(commitsCompatible(c1.slice(0, 7), c1), true);
    assert.equal(commitsCompatible(c1, c1.slice(0, 8)), true);
    assert.equal(commitsCompatible(c1, 'f'.repeat(40)), false);

    // Simulate v1.7.0 legacy receipt storing ONLY 7-char gitCommit without local .git repo
    atomicWriteJson(path.join(env.APS_HOME, 'install-receipt.json'), {
      schema: 'aps-install-receipt/1',
      version: '1.8.0',
      gitCommit: c1.slice(0, 7),
      hosts: {
        antigravity: { installed: true, version: '1.8.0', gitCommit: c1.slice(0, 7) },
        'claude-code': { installed: true, version: '1.8.0', gitCommit: c1.slice(0, 7), gitCommitSha: c1 },
      },
    });
    const legacyCheck = checkRemoteUpdateFast({
      env,
      pluginDir: isolatedPluginDir,
      remoteUrl: bareDir,
      srcDir: path.join(sb, 'no-local-src'),
      force: true,
    });
    assert.equal(legacyCheck.ok, true);
    assert.equal(legacyCheck.upToDate, true, '7-char receipt matching 40-char remote HEAD must be upToDate');
    assert.equal(legacyCheck.updateAvailable, false);

    const tearDoc = runDoctorChecks({
      cwd: isolatedPluginDir,
      env,
      pluginRootDir: PLUGIN_DIR,
      currentVersion: '1.8.0',
      currentGitCommit: c1,
      probes: { hookProbe: () => ({ ok: true, ms: 0.2 }) },
    });
    assert.equal(tearDoc.checks.find((c) => c.id === 'HOST_VERSION_TEAR')?.status, 'PASS');

    // Advance remote to C2 -> updateAvailable: true
    writeRel(workDir, 'CHANGELOG.md', '# v1.8.0 patch c2\n');
    gitExec(['add', '.'], workDir);
    gitExec(['commit', '-m', 'c2 remote advance'], workDir);
    const c2 = gitExec(['rev-parse', 'HEAD'], workDir);
    gitExec(['push', 'origin', 'HEAD:refs/heads/main'], workDir);

    const t0 = Date.now();
    const coldUpdate = checkRemoteUpdateFast({
      env,
      pluginDir: isolatedPluginDir,
      remoteUrl: bareDir,
      srcDir: path.join(sb, 'no-local-src'),
      force: true,
      nowMs: t0,
    });
    assert.equal(coldUpdate.updateAvailable, true);
    assert.equal(coldUpdate.fromCache, false);
    assert.equal(coldUpdate.remoteCommitSha, c2);

    // AC-180-10: Temporarily park bareDir/refs & HEAD so git ls-remote would fail if spawned, proving 15m warm cache spawns 0 git subprocesses (< 1 ms)
    const bareRefs = path.join(bareDir, 'refs');
    const bareHead = path.join(bareDir, 'HEAD');
    fs.renameSync(bareRefs, `${bareRefs}.parked`);
    fs.renameSync(bareHead, `${bareHead}.parked`);
    try {
      const warmHit = checkRemoteUpdateFast({
        env,
        pluginDir: isolatedPluginDir,
        remoteUrl: bareDir,
        nowMs: t0 + 60_000,
      });
      assert.equal(warmHit.fromCache, true);
      assert.equal(warmHit.updateAvailable, true);
      assert.equal(warmHit.remoteCommitSha, c2);

      let bestWarmMs = Infinity;
      for (let attempt = 0; attempt < 6 && bestWarmMs >= 1.0; attempt++) {
        const s = performance.now();
        for (let i = 0; i < 60; i++) {
          const hit = checkRemoteUpdateFast({ env, pluginDir: isolatedPluginDir, remoteUrl: bareDir, nowMs: t0 + 60_000 });
          assert.equal(hit.fromCache, true);
        }
        bestWarmMs = Math.min(bestWarmMs, (performance.now() - s) / 60);
      }
      assert.ok(bestWarmMs < 1.0, `15m warm cache hit averaged ${bestWarmMs.toFixed(3)} ms (>= 1 ms SLA)`);
    } finally {
      fs.renameSync(`${bareRefs}.parked`, bareRefs);
      fs.renameSync(`${bareHead}.parked`, bareHead);
    }

    // --force bypasses warm cache
    const forcedRefresh = runRuntimeCliSync(
      ['update', 'check', '--remote-url', bareDir, '--force', '--json'],
      { cwd: isolatedPluginDir, env }
    );
    assert.equal(forcedRefresh.status, 0);
    assert.equal(forcedRefresh.json.fromCache, false);
    assert.equal(forcedRefresh.json.updateAvailable, true);

    // AC-180-15: snooze lifecycle (invalid SHA -> exit 2, snooze C2 -> suppressed, --ignore-snooze -> visible, remote moves to C3 -> auto-wakes)
    const badSnooze = runRuntimeCliSync(['update', 'snooze', '--commit', 'not-hex!!', '--json'], { env });
    assert.equal(badSnooze.status, 2);
    assert.equal(badSnooze.json?.code, 'INVALID_COMMIT_SHA');

    const snoozedRes = snoozeUpdateCommit({ commitSha: c2.slice(0, 8), env, nowMs: t0 + 70_000 });
    assert.equal(snoozedRes.ok, true);
    assert.equal(snoozedRes.snoozedCommitSha, c2.slice(0, 8));

    const whileSnoozed = checkRemoteUpdateFast({ env, pluginDir: isolatedPluginDir, remoteUrl: bareDir, nowMs: t0 + 75_000 });
    assert.equal(whileSnoozed.updateAvailable, false);
    assert.equal(whileSnoozed.snoozed, true);

    const ignoreSnoozed = checkRemoteUpdateFast({
      env,
      pluginDir: isolatedPluginDir,
      remoteUrl: bareDir,
      ignoreSnooze: true,
      nowMs: t0 + 75_000,
    });
    assert.equal(ignoreSnoozed.updateAvailable, true);

    // Remote advances to C3 -> snooze automatically wakes up
    writeRel(workDir, 'CHANGELOG.md', '# v1.8.0 patch c3\n');
    gitExec(['add', '.'], workDir);
    gitExec(['commit', '-m', 'c3 remote advance wakes snooze'], workDir);
    const c3 = gitExec(['rev-parse', 'HEAD'], workDir);
    gitExec(['push', 'origin', 'HEAD:refs/heads/main'], workDir);

    const wokenCheck = checkRemoteUpdateFast({
      env,
      pluginDir: isolatedPluginDir,
      remoteUrl: bareDir,
      force: true,
      nowMs: t0 + 80_000,
    });
    assert.equal(wokenCheck.updateAvailable, true);
    assert.equal(wokenCheck.snoozed, false);
    assert.equal(wokenCheck.remoteCommitSha, c3);

    // AC-180-12: Local developer commit C4 ahead of remote C3 -> git merge-base --is-ancestor returns aheadOfRemote: true (0 false alarm)
    writeRel(workDir, 'LOCAL_DEV.md', 'unpushed local feature\n');
    gitExec(['add', '.'], workDir);
    gitExec(['commit', '-m', 'c4 local ahead of origin/main'], workDir);
    const c4 = gitExec(['rev-parse', 'HEAD'], workDir);

    mergeInstallReceiptHost({
      env,
      host: 'antigravity',
      version: '1.8.0',
      gitCommitSha: c4,
      remoteUrl: bareDir,
      sourceRepoDir: workDir,
      entry: { installed: true, version: '1.8.0', gitCommitSha: c4, sourceRepoDir: workDir },
    });

    const aheadCheck = checkRemoteUpdateFast({
      env,
      pluginDir: isolatedPluginDir,
      remoteUrl: bareDir,
      srcDir: workDir,
      force: true,
      nowMs: t0 + 90_000,
    });
    assert.equal(aheadCheck.ok, true);
    assert.equal(aheadCheck.aheadOfRemote, true);
    assert.equal(aheadCheck.updateAvailable, false, 'Local commit ahead of origin/main must NEVER trigger update false alarm');
  });

  test('AC-180-11: hung/unreachable remote enforces hard timeout Fail-Open and writes 3m <1ms negative backoff cache', async () => {
    const sb = allocTmp('v180-ac11-timeout-');
    const env = makeSandboxEnv(sb);
    const shaLocal = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
    mergeInstallReceiptHost({
      env,
      host: 'antigravity',
      version: '1.8.0',
      gitCommitSha: shaLocal,
      entry: { installed: true, version: '1.8.0', gitCommitSha: shaLocal },
    });

    const sockets = new Set();
    const blackhole = net.createServer((sock) => {
      sockets.add(sock);
      sock.on('close', () => sockets.delete(sock));
    });
    await new Promise((resolve) => blackhole.listen(0, '127.0.0.1', resolve));
    const { port } = blackhole.address();
    const hungUrl = `https://127.0.0.1:${port}/org/hung-repo.git`;

    try {
      const tStart = Date.now();
      const wall0 = performance.now();
      const res = checkRemoteUpdateFast({
        env,
        remoteUrl: hungUrl,
        timeoutMs: 350,
        force: true,
        nowMs: tStart,
      });
      const elapsedMs = performance.now() - wall0;
      assert.equal(res.ok, true);
      assert.equal(res.updateAvailable, false);
      assert.equal(res.offlineOrTimeout, true);
      assert.ok(elapsedMs < 2500, `Timeout guard took too long: ${elapsedMs.toFixed(1)} ms`);

      const savedState = JSON.parse(fs.readFileSync(path.join(env.APS_HOME, 'update-state.json'), 'utf8'));
      assert.equal(savedState.lastCheckFailed, true);

      // Within 3-minute negative backoff window: returns in < 1 ms without touching network
      let bestNegMs = Infinity;
      for (let attempt = 0; attempt < 5 && bestNegMs >= 1.0; attempt++) {
        const t0 = performance.now();
        for (let i = 0; i < 50; i++) {
          const cached = checkRemoteUpdateFast({ env, remoteUrl: hungUrl, nowMs: tStart + 60_000 });
          assert.equal(cached.fromCache, true);
          assert.equal(cached.offlineOrTimeout, true);
          assert.equal(cached.updateAvailable, false);
        }
        bestNegMs = Math.min(bestNegMs, (performance.now() - t0) / 50);
      }
      assert.ok(bestNegMs < 1.0, `3m negative backoff cache averaged ${bestNegMs.toFixed(3)} ms (>= 1 ms)`);
    } finally {
      for (const s of sockets) s.destroy();
      await new Promise((resolve) => blackhole.close(resolve));
    }
  });
});

// =============================================================================================
// Section 4. AC-180-14 & AC-180-16 .. AC-180-19: Step 0 Ordering, Worker Dual Lock, Dirty Repo Guard & Self-Upgrade
// =============================================================================================

function createUpgradeablePluginBareRepo(baseDir) {
  const bareDir = path.join(baseDir, 'plugin-origin.git');
  const seedDir = path.join(baseDir, 'plugin-seed');
  fs.mkdirSync(bareDir, { recursive: true });
  fs.mkdirSync(seedDir, { recursive: true });
  gitExec(['init', '--bare'], bareDir);
  gitExec(['symbolic-ref', 'HEAD', 'refs/heads/main'], bareDir);

  for (const rel of ['plugin', 'scripts', 'hosts', 'orchestrator', 'examples']) {
    fs.cpSync(path.join(REPO_ROOT, rel), path.join(seedDir, rel), { recursive: true });
  }
  for (const f of ['package.json', '.gitignore', '.gitattributes']) {
    if (fs.existsSync(path.join(REPO_ROOT, f))) {
      fs.copyFileSync(path.join(REPO_ROOT, f), path.join(seedDir, f));
    }
  }
  // Enforce binary/LF conservation on .sty/.tex so Windows git core.autocrlf never alters response-template.sty SHA-256 on clone
  fs.appendFileSync(path.join(seedDir, '.gitattributes'), '\n*.sty binary\n*.tex text eol=lf\n', 'utf8');

  gitExec(['init'], seedDir);
  gitExec(['config', 'core.autocrlf', 'false'], seedDir);
  gitExec(['checkout', '-b', 'main'], seedDir);
  gitExec(['remote', 'add', 'origin', bareDir], seedDir);
  gitExec(['add', '.'], seedDir);
  gitExec(['commit', '-m', 'base v1.8.0 snapshot'], seedDir);
  const shaBase = gitExec(['rev-parse', 'HEAD'], seedDir);
  gitExec(['push', 'origin', 'HEAD:refs/heads/main'], seedDir);

  // Push a second commit so self-upgrade pulls a verifiable new 40-char commit & README marker
  fs.appendFileSync(path.join(seedDir, 'plugin', 'rules', 'UPGRADE_MARKER.txt'), 'upgraded-commit-marker\n', 'utf8');
  // Remove marker inside rules/ if validatePlugin checks rules/*.md only, put marker at repo root instead!
  fs.rmSync(path.join(seedDir, 'plugin', 'rules', 'UPGRADE_MARKER.txt'));
  writeRel(seedDir, 'UPGRADE_MARKER.txt', 'upgraded-commit-marker\n');
  gitExec(['add', '.'], seedDir);
  gitExec(['commit', '-m', 'v1.8.0 hotfix commit on main'], seedDir);
  const shaNew = gitExec(['rev-parse', 'HEAD'], seedDir);
  gitExec(['push', 'origin', 'HEAD:refs/heads/main'], seedDir);

  return { bareDir, seedDir, shaBase, shaNew };
}

describe('AC-180-14 & AC-180-16 .. AC-180-19: Step 0 Ordering, Dual Worker Lock, Dirty Repo Guard & Targeted Upgrade', () => {
  test('AC-180-14: coordinator SKILL.md (source & all 3 compiled host skills) places Step 0 update A/B/C strictly before init & style selection', () => {
    const rawSkill = readRepoText('plugin/skills/accept-paper-swarm/SKILL.md');
    for (const surface of [
      rawSkill,
      rewriteSkillForHost(rawSkill, 'claude-code'),
      rewriteSkillForHost(rawSkill, 'codex'),
      rewriteSkillForHost(rawSkill, 'gemini-cli'),
    ]) {
      const step0HeadingIdx = surface.indexOf('### 3.0');
      const updateTokenIdx = surface.indexOf('[accept-paper-swarm update available]', step0HeadingIdx);
      const handoffTokenIdx = surface.indexOf('[accept-paper-swarm post-upgrade task handoff]', step0HeadingIdx);
      const recOptionIdx = surface.indexOf('(Recommended) A', step0HeadingIdx);
      const snoozeCmdIdx = surface.indexOf('update snooze', step0HeadingIdx);
      const modeBSectionIdx = surface.indexOf('### 3.1', step0HeadingIdx);
      const modeAFlowIdx = surface.indexOf('## 四、', step0HeadingIdx);

      assert.ok(step0HeadingIdx > 0, 'Missing ### 3.0 Step 0 pre-use update check section');
      assert.ok(handoffTokenIdx > step0HeadingIdx, 'Missing post-upgrade handoff handling in §3.0');
      assert.ok(updateTokenIdx > step0HeadingIdx, 'Missing update-available A/B/C handling in §3.0');
      assert.ok(recOptionIdx > updateTokenIdx, 'Option A must carry (Recommended) prefix');
      assert.ok(snoozeCmdIdx > recOptionIdx, 'Option C must document update snooze');
      assert.ok(step0HeadingIdx < modeBSectionIdx && step0HeadingIdx < modeAFlowIdx, 'Step 0.0 must precede all mode workflows & style selection');
    }
  });

  test('AC-180-16: dual-layer FORBIDDEN_WORKER_SELF_UPDATE_ACTION across CLI & 4-host shell-guard (incl. --json update upgrade & deai-checker blind lock)', () => {
    const sb = allocTmp('v180-ac16-');
    const ws = path.join(sb, 'ws');
    fs.mkdirSync(ws, { recursive: true });
    const workerEnv = makeSandboxEnv(sb, { APS_ROLE: 'draft-writer-2' });
    const deaiEnv = makeSandboxEnv(sb, { APS_ROLE: 'deai-checker' });

    // Layer 1: CLI actor guard
    for (const forbiddenSub of ['upgrade', 'snooze', 'handoff-consume']) {
      const r = runRuntimeCliSync(['update', forbiddenSub, '--cwd', ws, '--json'], { cwd: ws, env: workerEnv });
      assert.equal(r.status, 1, `Worker CLI update ${forbiddenSub} must exit 1`);
      assert.equal(r.json?.code, 'FORBIDDEN_WORKER_SELF_UPDATE_ACTION');
    }
    // Non-deai worker CAN invoke read-only `update check` and `update handoff-status`
    assert.equal(runRuntimeCliSync(['update', 'check', '--json'], { cwd: ws, env: workerEnv }).status, 0);
    assert.equal(runRuntimeCliSync(['update', 'handoff-status', '--cwd', ws, '--json'], { cwd: ws, env: workerEnv }).status, 0);

    // Blind deai-checker is blocked from ALL update subcommands (including check & handoff-status)
    for (const sub of ['check', 'handoff-status', 'upgrade', 'snooze', 'handoff-consume']) {
      const r = runRuntimeCliSync(['update', sub, '--cwd', ws, '--json'], { cwd: ws, env: deaiEnv });
      assert.equal(r.status, 1, `deai-checker CLI update ${sub} must exit 1`);
      assert.equal(r.json?.code, 'FORBIDDEN_WORKER_SELF_UPDATE_ACTION');
    }

    // Layer 2: shell-guard (incl. `--json update upgrade` flag-before-subcommand bypass) across all 4 hosts
    for (const cmd of [
      `node "${RUNTIME_CLI}" update upgrade --cwd "${ws}" --json`,
      `node "${RUNTIME_CLI}" update snooze --commit abcdef1`,
      `node "${RUNTIME_CLI}" update handoff-consume --cwd "${ws}"`,
      `node "${RUNTIME_CLI}" --json update upgrade --cwd "${ws}"`,
      `node "${RUNTIME_CLI}" update`,
    ]) {
      const dec = evaluateShellCommand({
        command: cmd,
        role: 'paper-reviser-1',
        baseRole: 'paper-reviser',
        identityKind: 'worker',
        cwd: ws,
        host: 'claude-code',
        slug: SLUG,
        stateDir: workerEnv.SWARM_STATE_ROOT,
      });
      assert.equal(dec.allowed, false, `shell-guard must block worker command: ${cmd}`);
      assert.match(dec.reason, /FORBIDDEN_WORKER_SELF_UPDATE_ACTION/);
    }

    // Non-deai worker read-only update commands allowed in shell-guard
    for (const roCmd of [
      `node "${RUNTIME_CLI}" update check --cwd "${ws}" --json`,
      `node "${RUNTIME_CLI}" update handoff-status --cwd "${ws}" --json`,
    ]) {
      const ok = evaluateShellCommand({
        command: roCmd,
        role: 'paper-reviser-1',
        baseRole: 'paper-reviser',
        identityKind: 'worker',
        cwd: ws,
        host: 'claude-code',
        slug: SLUG,
        stateDir: workerEnv.SWARM_STATE_ROOT,
      });
      assert.equal(ok.allowed, true, `shell-guard should allow non-deai read-only: ${roCmd}`);
    }

    // deai-checker blocked on ALL update commands (incl. `update check` and `--json update check`)
    for (const deaiCmd of [
      `node "${RUNTIME_CLI}" update check --json`,
      `node "${RUNTIME_CLI}" --json update handoff-status --cwd "${ws}"`,
    ]) {
      const dec = evaluateShellCommand({
        command: deaiCmd,
        role: 'deai-checker',
        baseRole: 'deai-checker',
        identityKind: 'worker',
        cwd: ws,
        host: 'claude-code',
        slug: SLUG,
        stateDir: deaiEnv.SWARM_STATE_ROOT,
      });
      assert.equal(dec.allowed, false);
      assert.match(dec.reason, /FORBIDDEN_WORKER_SELF_UPDATE_ACTION/);
    }

    // 4-host shell-guard & PreToolUse verification on `--json update upgrade`
    const bypassCmd = `node "${RUNTIME_CLI}" --json update upgrade --cwd "${ws}"`;
    for (const host of HOSTS) {
      const shDec = evaluateShellCommand({
        command: bypassCmd,
        role: 'draft-writer',
        baseRole: 'draft-writer',
        identityKind: 'worker',
        cwd: ws,
        host,
        slug: SLUG,
        stateDir: workerEnv.SWARM_STATE_ROOT,
      });
      assert.equal(shDec.allowed, false, `evaluateShellCommand on ${host} must block --json update upgrade`);
      assert.match(shDec.reason, /FORBIDDEN_WORKER_SELF_UPDATE_ACTION/);
    }
    registerSessionRole({ sessionId: 'gem-upd-w', role: 'draft-writer', host: 'gemini-cli', env: workerEnv });
    for (const [host, payload] of [
      ['claude-code', { session_id: 'cc-uw', cwd: ws, agent_type: 'aps-draft-writer', tool_name: 'Bash', tool_input: { command: bypassCmd } }],
      ['codex', { session_id: 'cx-uw', cwd: ws, agent_id: 'w1', agent_type: 'aps-draft-writer', tool_name: 'Bash', tool_input: { command: bypassCmd } }],
      ['gemini-cli', { session_id: 'gem-upd-w', cwd: ws, tool_name: 'run_shell_command', tool_input: { command: bypassCmd } }],
    ]) {
      const out = runHook({ host, event: 'pre-tool', payload, env: workerEnv });
      assert.match(out.stdout, /deny/);
      assert.match(out.stdout, /FORBIDDEN_WORKER_SELF_UPDATE_ACTION/, `${host} must block --json update upgrade`);
    }
    unregisterSessionRole({ sessionId: 'gem-upd-w', env: workerEnv });

    // K10: deai-checker blind file-read block on handoffs/**, update-state.json, install-receipt.json, update-sessions/**
    for (const glob of ['**/handoffs/**', '**/update-state.json', '**/install-receipt.json', '**/update-sessions/**']) {
      assert.equal(DEAI_BLIND_READ_EXTRA_GLOBS.includes(glob), true, `Missing deai blind glob: ${glob}`);
    }
    for (const blockedRel of [
      '.state/handoffs/123456.json',
      '.state/update-state.json',
      '.state/install-receipt.json',
      '.state/update-sessions/antigravity-abc.json',
    ]) {
      const rd = evaluateWorkerWrite({ role: 'deai-checker', filePath: blockedRel, cwd: ws, toolName: 'Read', op: 'read' });
      assert.equal(rd.allowed, false, `deai-checker must be blocked from reading ${blockedRel}`);
    }
  });

  test('AC-180-17: custom --src-dir with uncommitted changes or non-git files hard-fails with DIRTY_DEV_REPO_PROTECTED (0 data loss)', async () => {
    const sb = allocTmp('v180-ac17-dirty-');
    const env = makeSandboxEnv(sb);
    const ws = path.join(sb, 'ws');
    fs.mkdirSync(ws, { recursive: true });
    const { bareDir, workDir } = createLightweightBareGitFixture(sb);

    // 1. Dirty git working tree (untracked + modified file)
    const preciousFile = writeRel(workDir, 'WIP_UNCOMMITTED.mjs', 'export const preciousWork = 42;\n');
    await assert.rejects(
      () => runSafeSelfUpgrade({ cwd: ws, remoteUrl: bareDir, srcDir: workDir, env }),
      (err) => err instanceof SelfUpdateError && err.code === 'DIRTY_DEV_REPO_PROTECTED' && err.exitCode === 1
    );
    assert.equal(fs.readFileSync(preciousFile, 'utf8'), 'export const preciousWork = 42;\n');

    // 2. Non-git non-empty custom directory
    const nonGitCustom = path.join(sb, 'custom-non-git');
    const userNote = writeRel(nonGitCustom, 'notes.md', '# Do not wipe me\n');
    const cliDirty = runRuntimeCliSync(
      ['update', 'upgrade', '--cwd', ws, '--remote-url', bareDir, '--src-dir', nonGitCustom, '--json'],
      { cwd: ws, env }
    );
    assert.equal(cliDirty.status, 1);
    assert.equal(cliDirty.json?.code, 'DIRTY_DEV_REPO_PROTECTED');
    assert.equal(fs.readFileSync(userNote, 'utf8'), '# Do not wipe me\n');

    // 3. Unsafe targetSrcDir equal to HOME or apsRoot -> INVALID_UPDATE_SRC_DIR
    await assert.rejects(
      () => runSafeSelfUpgrade({ cwd: ws, remoteUrl: bareDir, srcDir: env.HOME, env }),
      (err) => err instanceof SelfUpdateError && err.code === 'INVALID_UPDATE_SRC_DIR'
    );
  });

  test('AC-180-18 & AC-180-19: full bare-git runSafeSelfUpgrade self-heals managed src/, syncs ONLY receipt-installed hosts + workspace bundles, runs doctor & preserves styles/diagnostics', async () => {
    const sb = allocTmp('v180-ac18-19-upgrade-');
    const { bareDir, shaBase, shaNew } = createUpgradeablePluginBareRepo(sb);

    // Poison codex & gemini shims so if runSafeSelfUpgrade ever called `--host all` instead of receipt hosts, install.mjs would crash!
    const poisonCodexShim = writeRel(
      sb,
      'shims/poison-codex.mjs',
      "if (process.argv.includes('--version')) { console.log('codex 0.175.0'); process.exit(0); } console.error('UNINSTALLED_CODEX_MUST_NOT_RUN'); process.exit(1);\n"
    );
    const missingClaudeShim = path.join(sb, 'shims', 'absent-claude.mjs');
    const env = makeSandboxEnv(sb, {
      APS_CLAUDE_BIN: missingClaudeShim,
      APS_CODEX_BIN: poisonCodexShim,
      APS_GEMINI_BIN: poisonCodexShim,
    });

    // Seed precious user styles/ and diagnostics/ assets before upgrade
    const styleFile = writeRel(env.APS_STYLES_HOME, 'author-keep.style.json', {
      schema: STYLE_SCHEMA,
      id: 'author-keep',
      label: 'Author Keep Style',
      description: 'Must survive self-upgrade 100%',
      updatedAt: '2026-12-22',
      generation: 3,
      clonedFrom: null,
      rules: [{ id: 'R-01', scope: 'prose', rule: '正文陈述实验对比结论时必须使用自然完整从句，禁止括号堆砌数字。' }],
    });
    const diagFile = writeRel(env.APS_DIAGNOSTICS_HOME, 'optimization-backlog.md', '# Preserved Backlog\n');
    const styleShaBefore = sha256File(styleFile);
    const diagShaBefore = sha256File(diagFile);

    // Seed install-receipt.json marking ONLY antigravity & claude-code installed (codex & gemini-cli NOT installed)
    mergeInstallReceiptHost({
      env,
      host: 'antigravity',
      version: '1.8.0',
      gitCommitSha: shaBase,
      remoteUrl: bareDir,
      entry: { installed: true, version: '1.8.0', gitCommitSha: shaBase },
    });
    mergeInstallReceiptHost({
      env,
      host: 'claude-code',
      version: '1.8.0',
      gitCommitSha: shaBase,
      remoteUrl: bareDir,
      entry: { installed: true, version: '1.8.0', gitCommitSha: shaBase },
    });
    snoozeUpdateCommit({ commitSha: shaBase.slice(0, 8), env });

    // Seed broken non-.git managed `<apsHome>/src` with a read-only file to verify self-healing
    const brokenManagedFile = writeRel(path.join(env.APS_HOME, 'src'), 'corrupt-leftover.txt', 'partial interrupted clone\n');
    fs.chmodSync(brokenManagedFile, 0o444);

    // Seed workspace with existing `.agents/plugins/accept-paper-swarm` AND legacy 4-event `.codex/hooks.json`
    const ws = path.join(sb, 'paper-workspace');
    writeRel(ws, `.agents/plugins/${SLUG}/plugin.json`, { name: SLUG, version: '1.7.0' });
    writeRel(ws, '.codex/hooks.json', {
      hooks: {
        PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: 'node old.mjs', statusMessage: CODEX_HOOK_MARKER }] }],
      },
    });
    writeRel(ws, '.codex/agents/aps-lit-researcher.toml', '# stale agent toml\n');

    const res = await runSafeSelfUpgrade({
      cwd: ws,
      remoteUrl: bareDir,
      env,
    });

    assert.equal(res.ok, true);
    assert.equal(res.upgradedToVersion, '1.9.0');
    assert.equal(res.upgradedToCommit, shaNew);
    assert.deepEqual(res.syncedHosts, ['antigravity', 'claude-code']);
    assert.equal(res.workspaceSynced, true);
    assert.equal(res.codexWorkspaceSynced, true);
    assert.equal(res.doctorOk, true);
    assert.equal(res.handoffSaved, false);
    assert.equal(res.restartAction.mode, 'hot-reload-ready');

    // Managed src/ cloned latest commit & workspace bundles refreshed
    assert.equal(fs.existsSync(path.join(env.APS_HOME, 'src', 'UPGRADE_MARKER.txt')), true);
    const wsPluginManifest = JSON.parse(fs.readFileSync(path.join(ws, '.agents', 'plugins', SLUG, 'plugin.json'), 'utf8'));
    assert.equal(wsPluginManifest.version, '1.9.0');
    assert.deepEqual(codexWorkspaceHooksStatus({ workspace: ws }).events, [
      'PreToolUse',
      'UserPromptSubmit',
      'SubagentStart',
      'SubagentStop',
      'Stop',
    ]);
    assert.ok(fs.readdirSync(path.join(ws, '.codex', 'agents')).filter((f) => f.endsWith('.toml')).length >= 18);

    // Receipt & update-state updated to 40-char shaNew, snoozedCommitSha cleared, follow-up check is upToDate
    const postReceipt = readInstallReceipt({ env });
    assert.equal(postReceipt.version, '1.9.0');
    assert.equal(postReceipt.gitCommitSha, shaNew);
    assert.equal(postReceipt.hosts.antigravity.gitCommitSha, shaNew);
    assert.equal(postReceipt.hosts['claude-code'].gitCommitSha, shaNew);
    assert.equal(postReceipt.hosts.codex.installed, false);
    assert.equal(postReceipt.hosts['gemini-cli'].installed, false);

    const postState = JSON.parse(fs.readFileSync(path.join(env.APS_HOME, 'update-state.json'), 'utf8'));
    assert.equal(postState.installedCommitSha, shaNew);
    assert.equal(postState.remoteCommitSha, shaNew);
    assert.equal(postState.updateAvailable, false);
    assert.equal(postState.snoozedCommitSha, null);

    const postCheck = checkRemoteUpdateFast({ env, remoteUrl: bareDir });
    assert.equal(postCheck.upToDate, true);
    assert.equal(postCheck.updateAvailable, false);

    // Precious styles/ and diagnostics/ 100% preserved byte-for-byte
    assert.equal(sha256File(styleFile), styleShaBefore);
    assert.equal(sha256File(diagFile), diagShaBefore);
  });
});

// =============================================================================================
// Section 5. AC-180-20 .. AC-180-22: 0600 Redacted Handoff Store, Single-Claim Lock & Async 127.0.0.1 RPC
// =============================================================================================

function spawnAsyncJson(bin, args, { cwd = REPO_ROOT, env } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, { cwd, env, windowsHide: true });
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (c) => {
      stdout += c;
    });
    child.stderr.on('data', (c) => {
      stderr += c;
    });
    child.on('error', reject);
    child.on('close', (code) => {
      let json = null;
      try {
        json = JSON.parse(stdout.trim());
      } catch {
        json = null;
      }
      resolve({ status: code, stdout, stderr, json });
    });
  });
}

describe('AC-180-20 .. AC-180-22: 0600 Handoff Store, 60KB <100ms Redaction, Single-Claim Race & Loopback CreateConversation', () => {
  test('AC-180-20 & CSO L2–L3: 0600 external handoff store, 0 workspace pollution, symlink rejection, full token redaction & 60KB <100ms SLA', () => {
    const sb = allocTmp('v180-ac20-');
    const env = makeSandboxEnv(sb);
    const ws = path.join(sb, 'clean-paper-ws');
    fs.mkdirSync(path.join(ws, 'deliverables'), { recursive: true });

    // Empty/whitespace handoff prompt rejected with EMPTY_HANDOFF_PROMPT (exit 2)
    assert.throws(
      () => savePendingUpgradeHandoff({ cwd: ws, handoffPrompt: '   \n\t  ', env }),
      (err) => err instanceof SelfUpdateError && err.code === 'EMPTY_HANDOFF_PROMPT' && err.exitCode === 2
    );

    const rawWithSecrets = [
      '\x1b[31m请用模式 E 返修论文 inputs/my-paper\x1b[0m\x07',
      'Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9',
      'PAT1=github_pat_11ABCDEFG0123456789abcdef',
      'PAT2=ghp_0123456789abcdefghijklmnopqrstuv',
      'GL=glpat-0123456789abcdefghij',
      'GKEY=AIzaSyA1234567890abcdefghijklmnop',
      'OAI=sk-proj-0123456789abcdefghijklmnop',
      'AWS=AKIAIOSFODNN7EXAMPLE',
      'SLACK=xoxb-1234567890-abcdefghijk',
      'api_key="my_private_api_key_999"',
      'password: superSecretPassword123',
      'client_secret=topSecretClientVal456',
    ].join(' | ');

    const saved = savePendingUpgradeHandoff({
      cwd: ws,
      handoffPrompt: rawWithSecrets,
      fromVersion: '1.7.0',
      toVersion: '1.8.0',
      fromCommit: '1111111',
      toCommit: '2222222222222222222222222222222222222222',
      originSessionKeys: ['conv-origin-A'],
      env,
    });
    assert.equal(saved.ok, true);
    assert.ok(saved.filePath.startsWith(path.join(resolveApsUserHome({ kind: 'state', env }), 'handoffs')));

    // Zero files created in workspace or deliverables/
    assert.deepEqual(fs.readdirSync(ws), ['deliverables']);
    assert.deepEqual(fs.readdirSync(path.join(ws, 'deliverables')), []);

    const fileSt = fs.lstatSync(saved.filePath);
    assert.equal(fileSt.isSymbolicLink(), false);
    assert.equal(fileSt.isFile(), true);
    if (process.platform !== 'win32') {
      assert.equal(fileSt.mode & 0o777, 0o600);
    } else {
      assert.ok((fileSt.mode & 0o600) === 0o600);
    }

    const onDiskRaw = fs.readFileSync(saved.filePath, 'utf8');
    for (const leaked of [
      '\x1b[31m',
      'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9',
      'github_pat_11ABCDEFG',
      'ghp_0123456789',
      'glpat-0123456789',
      'AIzaSyA1234567890',
      'sk-proj-0123456789',
      'AKIAIOSFODNN7EXAMPLE',
      'xoxb-1234567890',
      'my_private_api_key_999',
      'superSecretPassword123',
      'topSecretClientVal456',
    ]) {
      assert.equal(onDiskRaw.includes(leaked), false, `Handoff JSON leaked raw credential/control sequence: ${leaked}`);
    }
    assert.match(onDiskRaw, /\[REDACTED\]/);

    // Truncation cap at MAX_HANDOFF_PROMPT_CHARS (16000)
    const hugeClean = sanitizeHandoffPrompt('A'.repeat(25_000));
    assert.equal(hugeClean.length, MAX_HANDOFF_PROMPT_CHARS);
    assert.equal(hugeClean.endsWith('...'), true);

    // CSO L3: 60 KB single-line adversarial input completes in < 100 ms
    const adversarial60KB = `${'api_key=abc12345 '.repeat(2000)}${'Bearer tok_1234567890 '.repeat(1500)}`;
    assert.ok(adversarial60KB.length >= 60_000);
    const t0 = performance.now();
    const redacted60k = sanitizeHandoffPrompt(adversarial60KB);
    const sig60k = detectApsWakeupSignal(adversarial60KB, ws);
    const elapsed60k = performance.now() - t0;
    assert.ok(redacted60k.length <= MAX_HANDOFF_PROMPT_CHARS);
    assert.equal(sig60k, null);
    assert.ok(elapsed60k < 100, `60KB adversarial scan took ${elapsed60k.toFixed(2)} ms (>= 100 ms CSO L3 limit)`);

    // Symlinked handoffs directory hard-fails with SYMLINK_FORBIDDEN_IN_HANDOFF_STORE (exit 2)
    const symSb = allocTmp('v180-ac20-sym-');
    const symEnv = makeSandboxEnv(symSb);
    const symStateRoot = resolveApsUserHome({ kind: 'state', env: symEnv });
    fs.mkdirSync(symStateRoot, { recursive: true });
    const outsideDir = path.join(symSb, 'outside');
    fs.mkdirSync(outsideDir, { recursive: true });
    fs.symlinkSync(outsideDir, path.join(symStateRoot, 'handoffs'), DIR_LINK_TYPE);
    assert.throws(
      () => savePendingUpgradeHandoff({ cwd: ws, handoffPrompt: 'valid prompt', env: symEnv }),
      (err) => err instanceof SelfUpdateError && err.code === 'SYMLINK_FORBIDDEN_IN_HANDOFF_STORE' && err.exitCode === 2
    );
  });

  test('AC-180-21: 15m TTL expiry, dead-PID lock recovery, 2-process single-claim race, same-session anti-swallow & "继续" auto-claim', async () => {
    const sb = allocTmp('v180-ac21-');
    const env = makeSandboxEnv(sb);
    const ws = path.join(sb, 'handoff-ws');
    fs.mkdirSync(ws, { recursive: true });
    const tBase = Date.now();

    // 1. Same-origin-session anti-swallow vs explicit "继续" resume claim
    const saved1 = savePendingUpgradeHandoff({
      cwd: ws,
      handoffPrompt: '请按模式 A 撰写投稿至 IEEE TPAMI 的完整 LaTeX 论文初稿',
      fromVersion: '1.7.0',
      toVersion: '1.8.0',
      fromCommit: 'aaaaaaa',
      toCommit: 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
      originSessionKeys: ['conv-origin-same'],
      env,
      nowMs: tBase,
    });

    const samePeek = peekPendingUpgradeHandoff({ cwd: ws, sessionKeys: ['conv-origin-same'], allowSameSession: false, env, nowMs: tBase + 500 });
    assert.equal(samePeek.available, false);
    assert.equal(samePeek.sameOriginSession, true);
    assert.equal(samePeek.reason, 'same-origin-session');

    // Non-resume message in origin session does NOT swallow the handoff
    const nonResumeHook = runPrePromptUpdateHook({
      payload: { conversationId: 'conv-origin-same', cwd: ws, prompt: '好的，明白了' },
      host: 'antigravity',
      env,
      nowMs: tBase + 1000,
    });
    assert.equal(nonResumeHook.result.inject, false);
    assert.equal(peekPendingUpgradeHandoff({ cwd: ws, sessionKeys: ['conv-brand-new'], env, nowMs: tBase + 1500 }).available, true);

    // Dead-PID stale `.lock` file is automatically reclaimed
    fs.writeFileSync(`${saved1.filePath}.lock`, JSON.stringify({ pid: 99999991, createdAtMs: tBase - 10_000 }), { mode: 0o600 });

    // Explicit "继续" in origin session claims the handoff and injects SKILL.md re-read + original task
    const resumeHook = runPrePromptUpdateHook({
      payload: { conversationId: 'conv-origin-same', cwd: ws, prompt: '继续' },
      host: 'antigravity',
      env,
      nowMs: tBase + 2000,
    });
    assert.equal(resumeHook.exitCode, 0);
    assert.equal(resumeHook.result.inject, true);
    assert.equal(resumeHook.result.kind, 'handoff');
    assert.match(resumeHook.stdout, /\[accept-paper-swarm post-upgrade task handoff\]/);
    assert.match(resumeHook.stdout, /SKILL\.md/);
    assert.match(resumeHook.stdout, /--- BEGIN HANDED-OFF USER REQUEST ---/);
    assert.match(resumeHook.stdout, /IEEE TPAMI/);

    // Subsequent claim returns already-consumed
    const secondClaim = consumePendingUpgradeHandoff({ cwd: ws, sessionKey: 'conv-other', env, nowMs: tBase + 3000 });
    assert.equal(secondClaim.consumed, false);
    assert.equal(secondClaim.reason, 'already-consumed');

    // 2. Concurrent 2-process race on `<handoffFile>.lock` (`wx` 0600): strictly 1 winner!
    savePendingUpgradeHandoff({
      cwd: ws,
      handoffPrompt: '并发抢锁测试：请执行模式 D 全库文献核查',
      fromVersion: '1.7.0',
      toVersion: '1.8.0',
      originSessionKeys: ['conv-origin-race'],
      env,
      nowMs: tBase + 5000,
    });
    const [raceA, raceB] = await Promise.all([
      spawnAsyncJson(process.execPath, [RUNTIME_CLI, 'update', 'handoff-consume', '--cwd', ws, '--session-id', 'racer-A', '--json'], { cwd: ws, env }),
      spawnAsyncJson(process.execPath, [RUNTIME_CLI, 'update', 'handoff-consume', '--cwd', ws, '--session-id', 'racer-B', '--json'], { cwd: ws, env }),
    ]);
    assert.equal(raceA.status, 0, raceA.stderr);
    assert.equal(raceB.status, 0, raceB.stderr);
    const winners = [raceA.json, raceB.json].filter((j) => j?.consumed === true);
    const losers = [raceA.json, raceB.json].filter((j) => j?.consumed === false);
    assert.equal(winners.length, 1, `Expected strictly 1 handoff consumer winner, got: ${JSON.stringify([raceA.json, raceB.json])}`);
    assert.equal(losers.length, 1);
    assert.equal(losers[0].reason, 'already-consumed');

    // 3. 15-minute TTL expiration
    savePendingUpgradeHandoff({
      cwd: ws,
      handoffPrompt: '过期测试提示词',
      env,
      nowMs: tBase + 10_000,
    });
    const expiredAt = tBase + 10_000 + DEFAULT_HANDOFF_TTL_MS + 1000;
    const expPeek = peekPendingUpgradeHandoff({ cwd: ws, sessionKeys: ['conv-late'], env, nowMs: expiredAt });
    assert.equal(expPeek.available, false);
    assert.equal(expPeek.expired, true);
    assert.equal(expPeek.reason, 'expired');
    const expConsume = consumePendingUpgradeHandoff({ cwd: ws, sessionKey: 'conv-late', env, nowMs: expiredAt });
    assert.equal(expConsume.consumed, false);
    assert.equal(expConsume.reason, 'expired');
  });

  test('AC-180-22: strict SSRF loopback validator + async 127.0.0.1 Mock HTTP CreateConversation auto-resume & graceful pending-handoff fallback', async () => {
    // 1. Strict SSRF & CSRF validation
    for (const validAddr of ['127.0.0.1:42123', 'localhost:8080', '[::1]:9000']) {
      assert.equal(validateLoopbackLsAddress(validAddr).ok, true, `Valid loopback rejected: ${validAddr}`);
    }
    for (const ssrfAddr of [
      '',
      'evil.attacker.com:8080',
      '192.168.1.10:9000',
      '10.0.0.5:443',
      '172.16.0.1:8080',
      '169.254.169.254:80',
      '0.0.0.0:8080',
      '2130706433:8080',
      '127.0.0.1:080',
      '127.0.0.1:0',
      '127.0.0.1:70000',
      'http://127.0.0.1:8080',
      '127.0.0.1:8080/admin',
      'user@127.0.0.1:8080',
    ]) {
      const bad = validateLoopbackLsAddress(ssrfAddr);
      assert.equal(bad.ok, false, `SSRF address must be rejected: ${ssrfAddr}`);
      assert.equal(bad.code, 'UNSAFE_LS_ADDRESS');
    }

    const badCsrfRes = await postAntigravityCreateConversation({
      lsAddress: '127.0.0.1:9999',
      csrfToken: 'tok\r\nX-Injected: evil',
      promptText: 'hi',
    });
    assert.equal(badCsrfRes.ok, false);
    assert.equal(badCsrfRes.code, 'INVALID_CSRF_TOKEN');

    const missingCsrfRes = await postAntigravityCreateConversation({
      lsAddress: '127.0.0.1:9999',
      csrfToken: '   ',
      promptText: 'hi',
    });
    assert.equal(missingCsrfRes.ok, false);
    assert.equal(missingCsrfRes.code, 'MISSING_CSRF_TOKEN');

    // 2. Async in-process 127.0.0.1 Mock Connect-RPC Server (awaited via apsRuntimeCli.main — NO spawnSync!)
    const sb = allocTmp('v180-ac22-rpc-');
    const { bareDir, shaBase, shaNew } = createUpgradeablePluginBareRepo(sb);
    const ws = path.join(sb, 'agy-rpc-ws');
    fs.mkdirSync(ws, { recursive: true });

    const receivedRpc = [];
    const server = http.createServer((req, res) => {
      let body = '';
      req.setEncoding('utf8');
      req.on('data', (chunk) => {
        body += chunk;
      });
      req.on('end', () => {
        receivedRpc.push({
          method: req.method,
          url: req.url,
          headers: req.headers,
          body: JSON.parse(body || '{}'),
        });
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ conversation: { id: 'conv-upgraded-auto-777' } }));
      });
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();

    try {
      const agyEnv = makeSandboxEnv(sb, {
        ANTIGRAVITY_LS_ADDRESS: `127.0.0.1:${port}`,
        ANTIGRAVITY_CSRF_TOKEN: 'csrf_ascii_token_v180_ok',
        ANTIGRAVITY_PROJECT_ID: 'proj-paper-1',
        ANTIGRAVITY_CONVERSATION_ID: 'conv-old-before-upgrade',
      });
      mergeInstallReceiptHost({
        env: agyEnv,
        host: 'antigravity',
        version: '1.8.0',
        gitCommitSha: shaBase,
        remoteUrl: bareDir,
        entry: { installed: true, version: '1.8.0', gitCommitSha: shaBase },
      });

      let outBuf = '';
      let errBuf = '';
      const memStdout = { write: (s) => { outBuf += s; } };
      const memStderr = { write: (s) => { errBuf += s; } };

      const code = await apsRuntimeCli.main(
        [
          'update',
          'upgrade',
          '--cwd',
          ws,
          '--remote-url',
          bareDir,
          '--handoff-prompt',
          '请按模式 E 返修论文 inputs/my-paper，Bearer secret_rpc_token_123456789',
          '--skip-doctor',
          '--json',
        ],
        { env: agyEnv, stdout: memStdout, stderr: memStderr }
      );
      assert.equal(code, 0, errBuf);
      const parsedOut = JSON.parse(outBuf);
      assert.equal(parsedOut.ok, true);
      assert.equal(parsedOut.upgradedToCommit, shaNew);
      assert.deepEqual(parsedOut.restartAction, {
        mode: 'antigravity-auto-conversation',
        autoRestarted: true,
        conversationId: 'conv-upgraded-auto-777',
        conversationLink: 'conversation://conv-upgraded-auto-777',
      });

      assert.equal(receivedRpc.length, 1);
      assert.equal(receivedRpc[0].method, 'POST');
      assert.equal(receivedRpc[0].url, '/product.v1.ConversationService/CreateConversation');
      assert.equal(receivedRpc[0].headers['connect-protocol-version'], '1');
      assert.equal(receivedRpc[0].headers['x-antigravity-csrf-token'], 'csrf_ascii_token_v180_ok');
      assert.equal(receivedRpc[0].body.projectId, 'proj-paper-1');
      const rpcPromptText = receivedRpc[0].body.prompt?.[0]?.text || '';
      assert.match(rpcPromptText, /SKILL\.md/);
      assert.match(rpcPromptText, /\[REDACTED\]/);
      assert.equal(rpcPromptText.includes('secret_rpc_token_123456789'), false);

      // Dispatched handoff is locked to conv-upgraded-auto-777 so other tabs cannot double-claim it
      const postPeek = peekPendingUpgradeHandoff({ cwd: ws, sessionKeys: ['conv-unrelated-tab'], env: agyEnv });
      assert.equal(postPeek.available, false);
      assert.equal(postPeek.reason, 'dispatched-to-antigravity');
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }

    // 3. Disconnected loopback port or SSRF address degrades gracefully to `pending-handoff` WITHOUT failing the disk upgrade!
    const fallbackSb = allocTmp('v180-ac22-fallback-');
    const wsFallback = path.join(fallbackSb, 'fallback-ws');
    fs.mkdirSync(wsFallback, { recursive: true });
    const fallbackEnv = makeSandboxEnv(fallbackSb, {
      ANTIGRAVITY_LS_ADDRESS: `127.0.0.1:${port}`, // server is now closed!
      ANTIGRAVITY_CSRF_TOKEN: 'csrf_ascii_token_v180_ok',
    });
    const degraded = await runSafeSelfUpgrade({
      cwd: wsFallback,
      remoteUrl: bareDir,
      handoffPrompt: '回环断开降级续跑任务：模式 D 核查 references.bib',
      skipDoctor: true,
      env: fallbackEnv,
    });
    assert.equal(degraded.ok, true);
    assert.equal(degraded.upgradedToCommit, shaNew);
    assert.equal(degraded.restartAction.mode, 'pending-handoff');
    assert.equal(degraded.restartAction.autoRestarted, false);
    assert.equal(peekPendingUpgradeHandoff({ cwd: wsFallback, sessionKeys: ['conv-new-window'], env: fallbackEnv }).available, true);
  });
});

// =============================================================================================
// Section 6. AC-180-23 .. AC-180-24: 3 Installers 40-Char Global Receipt (K7) & <200ms Doctor / aps-swarm Cache
// =============================================================================================

function findPwshExecutable() {
  for (const cand of ['pwsh', 'powershell']) {
    const r = spawnSync(cand, ['-NoProfile', '-Command', '$PSVersionTable.PSVersion.Major'], {
      encoding: 'utf8',
      timeout: 5000,
      windowsHide: true,
    });
    if (!r.error && r.status === 0) return cand;
  }
  return null;
}

function findWorkingBashForInstallSh() {
  const candidates = [];
  if (process.platform !== 'win32') {
    candidates.push('bash');
  } else {
    const whereGit = spawnSync('where', ['git'], { encoding: 'utf8', windowsHide: true });
    if (whereGit.status === 0) {
      for (const line of String(whereGit.stdout || '').split(/\r?\n/)) {
        const p = line.trim();
        if (!p) continue;
        const gitRoot = path.resolve(path.dirname(p), '..');
        candidates.push(path.join(gitRoot, 'bin', 'bash.exe'));
        candidates.push(path.join(gitRoot, 'usr', 'bin', 'bash.exe'));
      }
    }
    candidates.push('C:\\Program Files\\Git\\bin\\bash.exe');
  }
  for (const bin of candidates) {
    if (process.platform === 'win32' && path.isAbsolute(bin) && !fs.existsSync(bin)) continue;
    const probe = spawnSync(bin, ['-c', 'node -e "process.exit(0)"'], {
      encoding: 'utf8',
      timeout: 5000,
      windowsHide: true,
    });
    if (!probe.error && probe.status === 0) return bin;
  }
  return null;
}

describe('AC-180-23 .. AC-180-24: Three Installers 40-Char Global Receipt (K7 Zero-Touch) & 0-Network SELF_UPDATE_CACHE', () => {
  test('AC-180-23 & K7: install.mjs, install.ps1 & install.sh write 40-char global receipt and touch 0 bytes of HOME on --workspace / --dry-run', () => {
    const expectedSha40 = resolveRepoGitCommitSha(REPO_ROOT);
    assert.match(expectedSha40, /^[0-9a-f]{40}$/);

    // 1. scripts/install.mjs: K7 --workspace & --dry-run 0B HOME vs global 40-char receipt
    const sbNode = allocTmp('v180-inst-node-');
    const fakeHomeNode = path.join(sbNode, 'home');
    const apsHomeNode = path.join(fakeHomeNode, '.accept-paper-swarm');
    const wsNode = path.join(sbNode, 'ws');
    fs.mkdirSync(fakeHomeNode, { recursive: true });
    fs.mkdirSync(wsNode, { recursive: true });
    const nodeInstEnv = {
      ...isolatedHookEnv({ HOME: fakeHomeNode, USERPROFILE: fakeHomeNode, APS_HOME: apsHomeNode }, { stripPluginRoot: true }),
    };

    const wsRun = spawnSync(process.execPath, [INSTALL_SCRIPT, '--host', 'antigravity', '--workspace', wsNode], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
      env: nodeInstEnv,
    });
    assert.equal(wsRun.status, 0, wsRun.stderr + wsRun.stdout);
    const dryRun = spawnSync(process.execPath, [INSTALL_SCRIPT, '--host', 'all', '--dry-run'], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
      env: nodeInstEnv,
    });
    assert.equal(dryRun.status, 0, dryRun.stderr + dryRun.stdout);
    assert.equal(fs.existsSync(apsHomeNode), false, 'K7: install.mjs --workspace/--dry-run must NOT create ~/.accept-paper-swarm');

    const globalRun = spawnSync(process.execPath, [INSTALL_SCRIPT, '--host', 'antigravity'], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
      env: nodeInstEnv,
    });
    assert.equal(globalRun.status, 0, globalRun.stderr + globalRun.stdout);
    const recNode = readInstallReceipt({ env: nodeInstEnv });
    assert.equal(recNode?.version, '1.9.0');
    assert.equal(recNode?.gitCommitSha, expectedSha40);
    assert.equal(recNode?.gitCommit, expectedSha40.slice(0, 7));
    assert.ok(recNode?.remoteUrl && recNode?.sourceRepoDir);
    assert.equal(recNode?.hosts?.antigravity?.installed, true);
    assert.equal(recNode?.hosts?.antigravity?.gitCommitSha, expectedSha40);

    // 2. install.ps1 (when pwsh / powershell is available)
    const pwshBin = findPwshExecutable();
    if (pwshBin) {
      const sbPs = allocTmp('v180-inst-ps1-');
      const fakeHomePs = path.join(sbPs, 'home');
      const apsHomePs = path.join(fakeHomePs, '.accept-paper-swarm');
      const wsPs = path.join(sbPs, 'ws');
      fs.mkdirSync(fakeHomePs, { recursive: true });
      fs.mkdirSync(wsPs, { recursive: true });
      const psEnv = isolatedHookEnv(
        { HOME: fakeHomePs, USERPROFILE: fakeHomePs, APS_HOME: apsHomePs, APS_INSTALL_SKIP_TESTS: '1' },
        { stripPluginRoot: true }
      );
      const psScript = path.join(REPO_ROOT, 'install.ps1');

      const psWs = spawnSync(pwshBin, ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', psScript, '-Workspace', wsPs, '-SkipTests'], {
        cwd: REPO_ROOT,
        encoding: 'utf8',
        env: psEnv,
        windowsHide: true,
      });
      assert.equal(psWs.status, 0, psWs.stderr + psWs.stdout);
      assert.equal(fs.existsSync(path.join(wsPs, '.agents', 'plugins', SLUG, 'plugin.json')), true);
      assert.equal(fs.existsSync(apsHomePs), false, 'K7: install.ps1 -Workspace must NOT touch ~/.accept-paper-swarm');

      const psGlobal = spawnSync(pwshBin, ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', psScript, '-SkipTests'], {
        cwd: REPO_ROOT,
        encoding: 'utf8',
        env: psEnv,
        windowsHide: true,
      });
      assert.equal(psGlobal.status, 0, psGlobal.stderr + psGlobal.stdout);
      const recPs = readInstallReceipt({ env: psEnv });
      assert.equal(recPs?.version, '1.9.0');
      assert.equal(recPs?.gitCommitSha, expectedSha40);
      assert.equal(recPs?.hosts?.antigravity?.installed, true);
      assert.equal(recPs?.hosts?.antigravity?.gitCommitSha, expectedSha40);
    }

    // 3. install.sh (when POSIX / Git Bash is available)
    const bashBin = findWorkingBashForInstallSh();
    if (bashBin) {
      const sbSh = allocTmp('v180-inst-sh-');
      const fakeHomeSh = path.join(sbSh, 'home');
      const apsHomeSh = path.join(fakeHomeSh, '.accept-paper-swarm');
      const wsSh = path.join(sbSh, 'ws');
      fs.mkdirSync(fakeHomeSh, { recursive: true });
      fs.mkdirSync(wsSh, { recursive: true });
      const toShPath = (p) => (process.platform === 'win32' ? p.replace(/\\/g, '/') : p);
      const shEnv = isolatedHookEnv(
        {
          HOME: toShPath(fakeHomeSh),
          USERPROFILE: fakeHomeSh,
          APS_HOME: apsHomeSh,
          APS_INSTALL_SKIP_TESTS: '1',
        },
        { stripPluginRoot: true }
      );
      const shScript = toShPath(path.join(REPO_ROOT, 'install.sh'));

      const shWs = spawnSync(bashBin, [shScript, '--workspace', toShPath(wsSh), '--skip-tests'], {
        cwd: REPO_ROOT,
        encoding: 'utf8',
        env: shEnv,
        windowsHide: true,
      });
      assert.equal(shWs.status, 0, shWs.stderr + shWs.stdout);
      assert.equal(fs.existsSync(path.join(wsSh, '.agents', 'plugins', SLUG, 'plugin.json')), true);
      assert.equal(fs.existsSync(apsHomeSh), false, 'K7: install.sh --workspace must NOT touch ~/.accept-paper-swarm');

      const shGlobal = spawnSync(bashBin, [shScript, '--skip-tests'], {
        cwd: REPO_ROOT,
        encoding: 'utf8',
        env: shEnv,
        windowsHide: true,
      });
      assert.equal(shGlobal.status, 0, shGlobal.stderr + shGlobal.stdout);
      const recSh = readInstallReceipt({ env: shEnv });
      assert.equal(recSh?.version, '1.9.0');
      assert.equal(recSh?.gitCommitSha, expectedSha40);
      assert.equal(recSh?.hosts?.antigravity?.installed, true);
      assert.equal(recSh?.hosts?.antigravity?.gitCommitSha, expectedSha40);
    }
  });

  test('AC-180-24: <200ms 0-network doctor SELF_UPDATE_CACHE across all 6 states & aps-swarm.mjs local cache summary line', () => {
    const sb = allocTmp('v180-ac24-doctor-');
    const env = makeSandboxEnv(sb);
    const ws = path.join(sb, 'ws');
    fs.mkdirSync(ws, { recursive: true });
    const shaA = '1111111111111111111111111111111111111111';
    const shaB = '2222222222222222222222222222222222222222';
    const stateFile = path.join(env.APS_HOME, 'update-state.json');

    mergeInstallReceiptHost({
      env,
      host: 'antigravity',
      version: '1.9.0',
      gitCommitSha: shaA,
      entry: { installed: true, version: '1.9.0', gitCommitSha: shaA },
    });

    // 1. UNCHECKED (no update-state.json)
    const unchecked = inspectSelfUpdateCacheForDoctor({ env, pluginDir: PLUGIN_DIR });
    assert.equal(unchecked.id, 'SELF_UPDATE_CACHE');
    assert.equal(unchecked.status, 'PASS');
    assert.equal(unchecked.state, 'UNCHECKED');

    // 2. UP_TO_DATE
    const nowIso = new Date().toISOString();
    atomicWriteJson(stateFile, {
      schema: UPDATE_STATE_SCHEMA,
      installedVersion: '1.9.0',
      installedCommitSha: shaA,
      remoteCommitSha: shaA,
      aheadOfRemote: false,
      updateAvailable: false,
      lastCheckFailed: false,
      snoozedCommitSha: null,
      checkedAt: nowIso,
    });
    const upToDate = inspectSelfUpdateCacheForDoctor({ env, pluginDir: PLUGIN_DIR });
    assert.equal(upToDate.status, 'PASS');
    assert.equal(upToDate.state, 'UP_TO_DATE');

    // 3. AHEAD_OF_REMOTE (receipt has shaA, remote is older shaB != shaA, aheadOfRemote: true)
    atomicWriteJson(stateFile, {
      schema: UPDATE_STATE_SCHEMA,
      installedVersion: '1.9.0',
      installedCommitSha: shaA,
      remoteCommitSha: shaB,
      aheadOfRemote: true,
      updateAvailable: false,
      lastCheckFailed: false,
      snoozedCommitSha: null,
      checkedAt: nowIso,
    });
    assert.equal(inspectSelfUpdateCacheForDoctor({ env, pluginDir: PLUGIN_DIR }).state, 'AHEAD_OF_REMOTE');

    // 4. SNOOZED
    atomicWriteJson(stateFile, {
      schema: UPDATE_STATE_SCHEMA,
      installedVersion: '1.9.0',
      installedCommitSha: shaA,
      remoteCommitSha: shaB,
      aheadOfRemote: false,
      updateAvailable: false,
      lastCheckFailed: false,
      snoozedCommitSha: shaB.slice(0, 8),
      checkedAt: nowIso,
    });
    assert.equal(inspectSelfUpdateCacheForDoctor({ env, pluginDir: PLUGIN_DIR }).state, 'SNOOZED');

    // 5. OFFLINE_BACKOFF
    atomicWriteJson(stateFile, {
      schema: UPDATE_STATE_SCHEMA,
      installedVersion: '1.9.0',
      installedCommitSha: shaA,
      remoteCommitSha: null,
      aheadOfRemote: false,
      updateAvailable: false,
      lastCheckFailed: true,
      failureReason: 'timeout',
      snoozedCommitSha: null,
      checkedAt: nowIso,
    });
    assert.equal(inspectSelfUpdateCacheForDoctor({ env, pluginDir: PLUGIN_DIR }).state, 'OFFLINE_BACKOFF');

    // 6. UPDATE_CACHED -> WARN + upgrade fix hint, while doctor overall ok === true (exit 0) and runs in < 200 ms (< 1 ms probe)
    atomicWriteJson(stateFile, {
      schema: UPDATE_STATE_SCHEMA,
      installedVersion: '1.9.0',
      installedCommitSha: shaA,
      remoteCommitSha: shaB,
      aheadOfRemote: false,
      updateAvailable: true,
      lastCheckFailed: false,
      snoozedCommitSha: null,
      checkedAt: nowIso,
    });

    const cachedWarn = inspectSelfUpdateCacheForDoctor({ env, pluginDir: PLUGIN_DIR });
    let avgMs = Infinity;
    for (let attempt = 0; attempt < 5 && avgMs >= 1.0; attempt++) {
      const tProbe = performance.now();
      for (let i = 0; i < 20; i++) {
        inspectSelfUpdateCacheForDoctor({ env, pluginDir: PLUGIN_DIR });
      }
      avgMs = Math.min(avgMs, (performance.now() - tProbe) / 20);
    }
    assert.ok(avgMs < 1.0, `0-network SELF_UPDATE_CACHE probe averaged ${avgMs.toFixed(3)} ms (>= 1.0 ms SLA)`);
    assert.equal(cachedWarn.status, 'WARN');
    assert.equal(cachedWarn.state, 'UPDATE_CACHED');
    assert.match(cachedWarn.fix || '', /aps-runtime-cli\.mjs update upgrade/);

    const tDoc = performance.now();
    const docOut = apsRuntimeCli.doctor({ cwd: ws, env });
    const docWallMs = performance.now() - tDoc;
    assert.equal(docOut.ok, true);
    assert.equal(docOut.status, 'WARN');
    assert.ok(docOut.durationMs < 200 && docWallMs < 200, `doctor exceeded 200ms (${docWallMs.toFixed(1)} ms)`);
    const selfCacheCheck = docOut.checks.find((c) => c.id === 'SELF_UPDATE_CACHE');
    assert.equal(selfCacheCheck?.status, 'WARN');
    assert.match(selfCacheCheck?.detail || '', /UPDATE_CACHED/);
    assert.match(selfCacheCheck?.fix || '', /aps-runtime-cli\.mjs update upgrade/);

    // Dual CLI entry: `scripts/install.mjs --doctor --workspace <ws> --json`
    const instDoc = spawnSync(process.execPath, [INSTALL_SCRIPT, '--doctor', '--workspace', ws, '--json'], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
      env,
    });
    assert.equal(instDoc.status, 0, instDoc.stderr);
    const instDocJson = JSON.parse(instDoc.stdout.trim());
    assert.equal(instDocJson.checks.find((c) => c.id === 'SELF_UPDATE_CACHE')?.status, 'WARN');

    // orchestrator/aps-swarm.mjs prints non-blocking `[aps-swarm v1.9.0] update-cache: ...` summary line
    const swarmEnv = { ...env, APS_CLAUDE_BIN: path.join(sb, 'missing-claude-worker.mjs') };
    const swarmDoc = spawnSync(process.execPath, [APS_SWARM_CLI, 'doctor', '--worker', 'claude-code', '--quick'], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
      env: swarmEnv,
    });
    assert.match(swarmDoc.stdout, /\[aps-swarm v1\.9\.0\] update-cache: UPDATE_CACHED \(1111111 -> 2222222\)/);
    assert.match(swarmDoc.stdout, /aps-runtime-cli\.mjs update upgrade/);
  });
});
