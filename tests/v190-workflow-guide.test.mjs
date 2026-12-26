/**
 * Full-coverage automated acceptance, security (CSO L1–L7), performance & zero-regression suite
 * for `accept-paper-swarm` v1.9.0 (`AC-190-01` .. `AC-190-24` & all 24 `state-matrix` cells).
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { performance } from 'node:perf_hooks';
import { after, before, describe, test } from 'node:test';

// CSO L7: Direct static ESM imports of all v1.9.0 new & modified code modules
import {
  BANNED_USER_FACING_JARGON,
  GUIDE_CARD_MAX_LINES,
  GUIDE_INIT_FOLDERS_SCHEMA,
  GUIDE_INTAKE_SCHEMA,
  GUIDE_MODES,
  GUIDE_MODE_ALIASES,
  GUIDE_NEXT_SCHEMA,
  GUIDE_README_FILENAME,
  GUIDE_README_REL,
  GUIDE_STAGES,
  HOST_WAKEUP_PREFIXES,
  MODE_SKELETON_DIRS,
  WorkflowGuideError,
  findBannedUserJargon,
  hasReservedWindowsDeviceSegment,
  initGuideFolders,
  normalizeGuideMode,
  probeGuideEnvironment,
  renderGuideNext,
  resolveGuideHost,
  runGuideIntake,
  validateSafeCwdSyntax,
} from '../plugin/hooks/lib-workflow-guide.mjs';
import * as apsRuntimeCli from '../plugin/hooks/aps-runtime-cli.mjs';
import { evaluateShellCommand } from '../plugin/hooks/core/shell-guard.mjs';
import {
  DEFAULT_OWNERSHIP,
  PAPER_SWARM_ROLES,
  atomicWriteJson,
  buildDefaultOwnership,
  evaluateWorkerWrite,
} from '../plugin/hooks/lib-swarm-scope.mjs';
import * as validatePluginMod from '../scripts/validate-plugin.mjs';
import { findAntigravityLeaks, validateTargets } from '../scripts/validate-targets.mjs';
import {
  BUILDABLE_HOSTS,
  SKILL_DESCRIPTION_MAX,
  buildTargets,
  parseSkill,
  rewriteSkillForHost,
  sourceMeta,
} from '../scripts/build-targets.mjs';
import * as apsSwarmMod from '../orchestrator/aps-swarm.mjs';
import { SUBCOMMANDS } from '../plugin/hooks/paper-tools-cli.mjs';
import { runHook } from '../plugin/hooks/hook-entry.mjs';
import { evaluateAntigravityPreTool } from '../plugin/hooks/pre-tool-write.mjs';
import { HOSTS } from '../plugin/hooks/core/host-profile.mjs';
import { startRun, stopRun } from '../plugin/hooks/core/run-state.mjs';
import { registerSessionRole, unregisterSessionRole } from '../plugin/hooks/core/identity.mjs';
import { STYLE_SCHEMA } from '../plugin/hooks/lib-style-profiles.mjs';
import { discoverInstalledHostsOnDisk, runSafeSelfUpgrade } from '../plugin/hooks/lib-self-update.mjs';
import { mergeInstallReceiptHost, readInstallReceipt, runDoctorChecks } from '../plugin/hooks/lib-swarm-diagnostics.mjs';
import {
  assertSafeCachePathNoSymlink,
  bustClaudePluginCache,
  bustCodexPluginCache,
  hasCodexPlugin,
  pruneClaudePluginCache,
  pruneCodexPluginCache,
} from '../scripts/install.mjs';
import {
  HOOKS_DIR,
  PAPER_CLI,
  PLUGIN_DIR,
  REPO_ROOT,
  SLUG,
  isolatedHookEnv,
  makeTmpDir,
  rmrf,
  writeRel,
} from './helpers/swarm-fixtures.mjs';

const DIR_LINK_TYPE = process.platform === 'win32' ? 'junction' : 'dir';
const RUNTIME_CLI = path.join(HOOKS_DIR, 'aps-runtime-cli.mjs');
const REAL_USER_APS_HOME = path.join(os.homedir(), '.accept-paper-swarm');
const LOCKED_RESPONSE_STY_SHA256 = '45b6363bfd4adf0ce13c93bc9be3ba3a85c7c8c35607c3ee9b57521f232a8156';

// CSO L7: Repo-relative string literals for all v1.9.0 manifests, rules, skills & docs
const V190_NONCODE_ASSET_LITERALS = Object.freeze([
  'package.json',
  'plugin/plugin.json',
  'plugin/rules/AGENTS.md',
  'plugin/skills/accept-paper-swarm/SKILL.md',
  'plugin/skills/accept-paper-swarm/references/brief-templates.md',
  'plugin/skills/accept-paper-swarm/references/collaboration-playbooks.md',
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
        entries.push({
          rel,
          kind: 'file',
          size: st.size,
          mtimeMs: Math.trunc(st.mtimeMs),
          sha256: sha256File(full),
        });
      }
    }
  };
  walk(targetDir);
  return { exists: true, entries };
}

const IMPORT_TIME_REAL_HOME_SNAPSHOT = snapshotTreeWithMtime(REAL_USER_APS_HOME);
const SAVED_ENV_KEYS = [
  'HOME',
  'USERPROFILE',
  'XDG_CONFIG_HOME',
  'SWARM_STATE_ROOT',
  'APS_STYLES_HOME',
  'APS_DIAGNOSTICS_HOME',
  'APS_HOME',
  'APS_FORCE_GLOBAL_HOME',
  'APS_ROLE',
  'APS_AGENT_ROLE',
  'APS_HOST',
  'APS_SESSION_ID',
  'OPENALEX_API_KEY',
  'FIRECRAWL_API_KEY',
  'PLUGIN_DATA',
  'PLUGIN_ROOT',
  'CLAUDE_PROJECT_DIR',
  'CLAUDE_PLUGIN_ROOT',
  'CODEX_THREAD_ID',
  'GEMINI_CLI',
  'GEMINI_EXTENSION_PATH',
];
const savedProcessEnv = {};
const tmpDirs = [];
let suiteSandboxRoot = '';
let beforeRealHomeSnapshot = null;

function allocTmp(prefix = 'v190-') {
  const d = makeTmpDir(prefix);
  tmpDirs.push(d);
  return d;
}

function makeSandboxEnv(baseDir = suiteSandboxRoot, extra = {}) {
  const home = path.join(baseDir, 'fake-os-home');
  const xdgConfig = path.join(home, '.config');
  const apsHome = path.join(baseDir, 'aps-home');
  const stylesHome = path.join(apsHome, 'styles');
  const diagHome = path.join(apsHome, 'diagnostics');
  const stateRoot = path.join(baseDir, 'state-root');
  fs.mkdirSync(home, { recursive: true });
  const env = isolatedHookEnv(
    {
      HOME: home,
      USERPROFILE: home,
      XDG_CONFIG_HOME: xdgConfig,
      APS_HOME: apsHome,
      APS_STYLES_HOME: stylesHome,
      APS_DIAGNOSTICS_HOME: diagHome,
      SWARM_STATE_ROOT: stateRoot,
      ...extra,
    },
    { stripPluginRoot: true }
  );
  for (const k of [
    'APS_FORCE_GLOBAL_HOME',
    'APS_ROLE',
    'APS_AGENT_ROLE',
    'APS_HOST',
    'APS_SESSION_ID',
    'OPENALEX_API_KEY',
    'FIRECRAWL_API_KEY',
    'CLAUDE_PROJECT_DIR',
    'CLAUDE_PLUGIN_ROOT',
    'CLAUDECODE',
    'CLAUDE_CODE_ENTRYPOINT',
    'CODEX_THREAD_ID',
    'CODEX_SANDBOX',
    'CODEX_CI',
    'GEMINI_CLI',
    'GEMINI_EXTENSION_PATH',
    'ANTIGRAVITY_LS_ADDRESS',
    'ANTIGRAVITY_CONVERSATION_ID',
  ]) {
    if (!Object.hasOwn(extra, k)) delete env[k];
  }
  for (const k of Object.keys(env)) {
    if (k.startsWith('CLAUDE_CODE_') && !Object.hasOwn(extra, k)) delete env[k];
  }
  return env;
}

function runRuntimeCliInProc(argv, { env = makeSandboxEnv() } = {}) {
  let out = '';
  let err = '';
  const stdout = { write: (s) => { out += String(s); } };
  const stderr = { write: (s) => { err += String(s); } };
  const code = apsRuntimeCli.main(argv, { env, stdout, stderr });
  assert.equal(typeof code, 'number', 'dispatchGuide in aps-runtime-cli.mjs must return a synchronous integer exit code');
  let json = null;
  try {
    json = JSON.parse(out.trim());
  } catch {
    json = null;
  }
  return { status: code, stdout: out, stderr: err, json };
}

function runRuntimeCliChild(args, { cwd = REPO_ROOT, env = makeSandboxEnv() } = {}) {
  const r = spawnSync(process.execPath, [RUNTIME_CLI, ...args], {
    cwd,
    encoding: 'utf8',
    windowsHide: true,
    env,
  });
  let json = null;
  try {
    json = JSON.parse((r.stdout || '').trim());
  } catch {
    json = null;
  }
  return { status: r.status, stdout: r.stdout || '', stderr: r.stderr || '', json };
}

function writeFakeExecutable(binDir, stem) {
  fs.mkdirSync(binDir, { recursive: true });
  if (process.platform === 'win32') {
    const p = path.join(binDir, `${stem}.cmd`);
    fs.writeFileSync(p, '@echo off\r\nexit /b 0\r\n', 'utf8');
    return p;
  }
  const p = path.join(binDir, stem);
  fs.writeFileSync(p, '#!/bin/sh\nexit 0\n', { mode: 0o755 });
  fs.chmodSync(p, 0o755);
  return p;
}

function assertZeroCanaryLeak(serializedOutput, canaries) {
  for (const secret of canaries) {
    assert.ok(secret.length >= 16, 'Canary secret must be >= 16 chars');
    for (let i = 0; i <= secret.length - 4; i++) {
      const sub4 = secret.slice(i, i + 4);
      assert.equal(
        serializedOutput.includes(sub4),
        false,
        `CSO Zero-Secret Red Line violated: >=4-char canary substring "${sub4}" leaked in output!`
      );
    }
    const shaHex = crypto.createHash('sha256').update(secret).digest('hex');
    assert.equal(serializedOutput.includes(shaHex.slice(0, 8)), false, 'Canary SHA-256 prefix must never appear in output');
    assert.equal(
      new RegExp(`\\b${secret.length}\\b`).test(serializedOutput),
      false,
      `Canary exact character length (${secret.length}) must not be echoed in output`
    );
  }
}

before(() => {
  beforeRealHomeSnapshot = snapshotTreeWithMtime(REAL_USER_APS_HOME);
  assert.deepEqual(
    beforeRealHomeSnapshot,
    IMPORT_TIME_REAL_HOME_SNAPSHOT,
    'AC-190-04: Static ESM imports must not touch real ~/.accept-paper-swarm'
  );
  for (const k of SAVED_ENV_KEYS) savedProcessEnv[k] = process.env[k];
  suiteSandboxRoot = allocTmp('aps-v190-suite-');
  const sbEnv = makeSandboxEnv(suiteSandboxRoot);
  process.env.HOME = sbEnv.HOME;
  process.env.USERPROFILE = sbEnv.USERPROFILE;
  process.env.XDG_CONFIG_HOME = sbEnv.XDG_CONFIG_HOME;
  process.env.APS_HOME = sbEnv.APS_HOME;
  process.env.APS_STYLES_HOME = sbEnv.APS_STYLES_HOME;
  process.env.APS_DIAGNOSTICS_HOME = sbEnv.APS_DIAGNOSTICS_HOME;
  process.env.SWARM_STATE_ROOT = sbEnv.SWARM_STATE_ROOT;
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
    'AC-190-04 VIOLATION: real ~/.accept-paper-swarm changed during v1.9.0 test execution!'
  );
});

// =============================================================================================
// Section 1. AC-190-01 .. AC-190-04: Architecture Conservation, DFS Build Gate, 4-Host Parity & Sandbox Isolation
// =============================================================================================

describe('AC-190-01 .. AC-190-04: v1.9.0 Conservation, Zero-Cycle DFS Gate, 4-Host Target Parity & Real-HOME 0-Byte Delta', () => {
  test('AC-190-01 & CSO L5–L6: 18 roles, 17 paper-tools subcommands (0 diff), v1.9.0 manifests, AGENTS.md <= 2048B & sty SHA-256', () => {
    assert.equal(PAPER_SWARM_ROLES.length, 18);
    assert.equal(SUBCOMMANDS.length, 17);
    assert.equal(GUIDE_INTAKE_SCHEMA, 'aps-guide-intake/1');
    assert.equal(GUIDE_INIT_FOLDERS_SCHEMA, 'aps-guide-init-folders/1');
    assert.equal(GUIDE_NEXT_SCHEMA, 'aps-guide-next/1');
    assert.equal(GUIDE_README_FILENAME, 'README-素材摆放指南.md');
    assert.equal(GUIDE_README_REL, 'inputs/README-素材摆放指南.md');
    assert.equal(GUIDE_CARD_MAX_LINES, 6);
    assert.deepEqual(GUIDE_MODES, ['A', 'B', 'C', 'D', 'E']);
    assert.deepEqual(GUIDE_STAGES, ['intake', 'in-progress', 'completed']);
    assert.ok(Array.isArray(apsSwarmMod.MODES) && apsSwarmMod.MODES.includes('bib-audit'));
    assert.ok(Object.keys(GUIDE_MODE_ALIASES).length >= 15);

    for (const rel of V190_NONCODE_ASSET_LITERALS) {
      const abs = path.join(REPO_ROOT, ...rel.split('/'));
      assert.equal(fs.existsSync(abs), true, `Missing v1.9.0 asset: ${rel}`);
      assert.ok(fs.statSync(abs).size > 0, `Empty v1.9.0 asset: ${rel}`);
    }

    const pkg = JSON.parse(readRepoText('package.json'));
    const pluginManifest = JSON.parse(readRepoText('plugin/plugin.json'));
    const agentsMd = readRepoText('plugin/rules/AGENTS.md');
    const readmeMd = readRepoText('README.md');
    const archMd = readRepoText('ARCHITECTURE.md');
    const installMd = readRepoText('INSTALL.md');
    const briefTemplatesMd = readRepoText('plugin/skills/accept-paper-swarm/references/brief-templates.md');
    const playbooksMd = readRepoText('plugin/skills/accept-paper-swarm/references/collaboration-playbooks.md');
    const stySha = sha256File(path.join(REPO_ROOT, 'plugin/assets/templates/response-letter/response-template.sty'));

    assert.equal(pkg.version, '1.9.0');
    assert.equal(pkg.dependencies, undefined, 'zero external npm runtime dependencies');
    assert.equal(pluginManifest.version, '1.9.0');
    assert.ok(Array.isArray(pluginManifest.suggestedPrompts) && pluginManifest.suggestedPrompts.length <= 3);
    assert.deepEqual(DEFAULT_OWNERSHIP, JSON.parse(readRepoText('examples/swarm-ownership.example.json')));
    assert.equal(stySha, LOCKED_RESPONSE_STY_SHA256);

    assert.match(readmeMd, /1\.9\.0/);
    assert.match(archMd, /lib-workflow-guide\.mjs/);
    assert.match(installMd, /1\.9\.0/);
    assert.match(briefTemplatesMd, /1\.9\.0/);
    assert.match(playbooksMd, /guide intake|guide next/);

    // paper-tools-cli.mjs 0-line modification red line (K1)
    const ptcDiff = spawnSync('git', ['diff', 'HEAD', '--', 'plugin/hooks/paper-tools-cli.mjs'], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
      windowsHide: true,
    });
    if (ptcDiff.status === 0) {
      assert.equal(ptcDiff.stdout.trim(), '', 'AC-190-01 VIOLATION: plugin/hooks/paper-tools-cli.mjs must have 0 diff lines!');
    }

    // CSO L5 & K15: AGENTS.md has no frontmatter, <= 2048 UTF-8 bytes, preserves all 10 legacy anchors + v1.9.0 guide TCB rules
    assert.doesNotMatch(agentsMd, /^---/);
    const agentsBytes = Buffer.byteLength(agentsMd, 'utf8');
    assert.ok(agentsBytes <= 2048, `AGENTS.md exceeds 2048B ceiling (${agentsBytes} B)`);
    for (const anchor of [
      'paper-revision',
      'revision-init',
      'response-letter-lint',
      'swarm{action:"model"}',
      'active-style-profile',
      'author-decisions.json',
      'SCOPE_AMENDMENT_NEEDED',
      'update upgrade|snooze|handoff-consume',
      '[accept-paper-swarm update available]',
      '[accept-paper-swarm post-upgrade task handoff]',
      'guide intake',
      'guide init-folders',
      'guide next',
    ]) {
      assert.ok(agentsMd.includes(anchor), `AGENTS.md missing required anchor: ${anchor}`);
    }
  });

  test('AC-190-02: lib-workflow-guide.mjs R3 allowlist, zero subprocess/network imports, line ceilings & DFS CYCLES: []', () => {
    assert.deepEqual(
      [...validatePluginMod.NEW_MODULE_DEPENDENCY_ALLOWLIST['lib-workflow-guide.mjs']].sort(),
      ['core/host-profile.mjs', 'core/run-state.mjs', 'lib-swarm-scope.mjs']
    );
    assert.equal(validatePluginMod.HOOK_MODULE_LINE_CEILINGS['lib-workflow-guide.mjs'], 850);
    assert.equal(validatePluginMod.HOOK_MODULE_LINE_CEILINGS['aps-runtime-cli.mjs'], 1720);
    assert.equal(validatePluginMod.HOOK_MODULE_LINE_CEILINGS['core/shell-guard.mjs'], 2250);

    const wfgSrc = readRepoText('plugin/hooks/lib-workflow-guide.mjs');
    const wfgLines = wfgSrc.split(/\r?\n/).length;
    assert.ok(wfgLines <= 850, `lib-workflow-guide.mjs line count ${wfgLines} > 850`);
    for (const forbiddenMod of ['child_process', 'node:http', 'node:https', 'node:net', 'node:tls', 'node:dns', 'node:dgram']) {
      assert.equal(wfgSrc.includes(forbiddenMod), false, `lib-workflow-guide.mjs must NEVER import ${forbiddenMod}`);
    }

    const rtLines = readRepoText('plugin/hooks/aps-runtime-cli.mjs').split(/\r?\n/).length;
    const sgLines = readRepoText('plugin/hooks/core/shell-guard.mjs').split(/\r?\n/).length;
    assert.ok(rtLines <= 1720, `aps-runtime-cli.mjs line count ${rtLines} > 1720`);
    assert.ok(sgLines <= 2250, `core/shell-guard.mjs line count ${sgLines} > 2250`);

    const valRes = validatePluginMod.validatePlugin(PLUGIN_DIR);
    assert.equal(valRes.ok, true, valRes.errors.join('; '));
  });

  test('AC-190-03 & CSO L4: SKILL.md description <= 1024, dist/** 3-host v1.9.0 parity, lib-workflow-guide sync & 0 path/primitive leaks', () => {
    const meta = sourceMeta();
    assert.equal(meta.version, '1.9.0');

    const rawSkill = readRepoText('plugin/skills/accept-paper-swarm/SKILL.md');
    const parsedSourceSkill = parseSkill(rawSkill);
    assert.ok(
      parsedSourceSkill.description.length <= SKILL_DESCRIPTION_MAX,
      `Source SKILL.md description length (${parsedSourceSkill.description.length}) exceeds ${SKILL_DESCRIPTION_MAX}`
    );

    // Verify committed dist/** built by build-targets AND fresh sandbox buildTargets parity
    const distRoot = path.join(REPO_ROOT, 'dist');
    const distVal = validateTargets({ out: distRoot });
    assert.equal(distVal.ok, true, distVal.errors.join('; '));

    const srcGuideSha = sha256File(path.join(HOOKS_DIR, 'lib-workflow-guide.mjs'));
    const srcShellGuardSha = sha256File(path.join(HOOKS_DIR, 'core', 'shell-guard.mjs'));
    const homePrefixWin = os.homedir();
    const homePrefixPosix = homePrefixWin.replace(/\\/g, '/');

    for (const host of BUILDABLE_HOSTS) {
      const bundleRoot = path.join(distRoot, host, SLUG);
      const bundleJson = JSON.parse(fs.readFileSync(path.join(bundleRoot, 'aps-bundle.json'), 'utf8'));
      assert.equal(bundleJson.version, '1.9.0');
      const distGuideHook = path.join(bundleRoot, 'hooks', 'lib-workflow-guide.mjs');
      const distShellGuardHook = path.join(bundleRoot, 'hooks', 'core', 'shell-guard.mjs');
      assert.equal(fs.existsSync(distGuideHook), true, `${host} dist missing hooks/lib-workflow-guide.mjs`);
      assert.equal(sha256File(distGuideHook), srcGuideSha, `${host} dist hooks/lib-workflow-guide.mjs SHA-256 mismatch`);
      assert.equal(sha256File(distShellGuardHook), srcShellGuardSha, `${host} dist hooks/core/shell-guard.mjs SHA-256 mismatch`);

      const compiledSkill = fs.readFileSync(path.join(bundleRoot, 'skills', SLUG, 'SKILL.md'), 'utf8');
      const parsedCompiled = parseSkill(compiledSkill);
      assert.ok(parsedCompiled.description.length <= SKILL_DESCRIPTION_MAX);
      assert.deepEqual(findAntigravityLeaks(compiledSkill), []);
      assert.equal(compiledSkill.toLowerCase().includes(homePrefixWin.toLowerCase()), false);
      assert.equal(compiledSkill.toLowerCase().includes(homePrefixPosix.toLowerCase()), false);
    }

    // Also verify fresh sandbox buildTargets + self-audit this test file for zero personal path literals
    const sbDist = allocTmp('v190-targets-');
    buildTargets({ out: sbDist });
    const sbVal = validateTargets({ out: sbDist });
    assert.equal(sbVal.ok, true, sbVal.errors.join('; '));

    const thisTestSrc = readRepoText('tests/v190-workflow-guide.test.mjs');
    assert.equal(
      thisTestSrc.toLowerCase().includes(homePrefixWin.toLowerCase()),
      false,
      'Test file itself must contain zero personal machine path literals'
    );
    assert.equal(
      thisTestSrc.toLowerCase().includes(homePrefixPosix.toLowerCase()),
      false,
      'Test file itself must contain zero POSIX personal machine path literals'
    );
  });
});

// =============================================================================================
// Section 2. AC-190-05 .. AC-190-10: < 50 ms Smart Intake, 9-Slot Inventory, 0-Secret Probe & Mode A–E Routing
// =============================================================================================

describe('AC-190-05 .. AC-190-10: <50ms Read-Only Smart Intake, 9-Slot Inventory & Zero-Secret Environment Probe', () => {
  test('AC-190-05 & AC-190-09 [guide_intake_readiness x happy]: Modes A–E READY_DIRECT in <50ms with <=2-line fast-pass & 0-byte workspace delta', () => {
    const sb = allocTmp('v190-intake-happy-');
    const env = makeSandboxEnv(sb, { PATH: '', Path: '' });

    // 1. Mode A full research workspace (with hot-reusable writing-standards + template + code + figures/tables + notes + deliverables + styles)
    const wsA = path.join(sb, 'ws-mode-a');
    writeRel(wsA, 'src/model/network.py', 'class Net:\n    pass\n');
    writeRel(wsA, 'src/train.sh', '#!/bin/sh\npython src/model/network.py\n');
    writeRel(wsA, 'results/ablation.csv', 'metric,val\nacc,95.2\n');
    writeRel(wsA, 'results/arch.pdf', '%PDF-1.4 figure\n');
    writeRel(wsA, 'data/dataset.jsonl', '{"id":1}\n');
    writeRel(wsA, 'inputs/notes/method-idea.md', '# Core Method Draft\n');
    writeRel(wsA, 'inputs/exemplars/cvpr25-ref1.pdf', '%PDF-1.4 exemplar 1\n');
    writeRel(wsA, 'inputs/exemplars/cvpr25-ref1.md', '# Parsed Exemplar\n');
    writeRel(wsA, 'inputs/writing-standards/writing-standard.md', '# Writing Standard\n');
    writeRel(wsA, 'inputs/template/neurips_2025.sty', '% style\n');
    writeRel(wsA, 'inputs/template/main.tex', '\\documentclass{article}\n');
    writeRel(wsA, 'inputs/author-styles/proj.style.json', { schema: STYLE_SCHEMA, id: 'proj', label: 'Proj', rules: [] });
    writeRel(env.APS_STYLES_HOME, 'global.style.json', { schema: STYLE_SCHEMA, id: 'glob', label: 'Glob', rules: [] });
    writeRel(wsA, 'deliverables/paper-v1/paper-delivery.md', '# Delivered\n');

    const beforeSnapA = snapshotTreeWithMtime(wsA);

    // Cold call + warm average < 50 ms budget
    const tCold0 = performance.now();
    const resA = runGuideIntake({ cwd: wsA, mode: 'auto', env });
    const coldMs = performance.now() - tCold0;

    const tWarm0 = performance.now();
    for (let i = 0; i < 10; i++) runGuideIntake({ cwd: wsA, mode: 'A', env });
    const warmAvgMs = (performance.now() - tWarm0) / 10;

    assert.ok(coldMs < 50, `Cold runGuideIntake took ${coldMs.toFixed(2)} ms (>= 50 ms SLA)`);
    assert.ok(warmAvgMs < 50, `Warm runGuideIntake averaged ${warmAvgMs.toFixed(2)} ms (>= 50 ms SLA)`);
    assert.ok(resA.elapsedMs < 50, `Reported elapsedMs ${resA.elapsedMs} >= 50 ms`);

    const afterSnapA = snapshotTreeWithMtime(wsA);
    assert.deepEqual(afterSnapA, beforeSnapA, 'AC-190-05: guide intake must produce 0-byte / 0-mtime workspace mutation');

    assert.equal(resA.ok, true);
    assert.equal(resA.schema, GUIDE_INTAKE_SCHEMA);
    assert.equal(resA.inferredMode, 'A');
    assert.equal(resA.readiness, 'READY_DIRECT');
    assert.ok(resA.fastPassSummaryLines.length >= 1 && resA.fastPassSummaryLines.length <= 2);
    assert.deepEqual(findBannedUserJargon(resA.fastPassSummaryLines.join('\n')), []);

    // Verify all 9 inventory slots on populated Mode A workspace (AC-190-06)
    assert.equal(resA.inventory.src.exists, true);
    assert.equal(resA.inventory.src.fileCount, 2);
    assert.equal(resA.inventory.resultsAndData.resultsExists, true);
    assert.equal(resA.inventory.resultsAndData.dataExists, true);
    assert.equal(resA.inventory.resultsAndData.tableDataCount, 2);
    assert.equal(resA.inventory.resultsAndData.figureCount, 1);
    assert.equal(resA.inventory.notes.fileCount, 1);
    assert.equal(resA.inventory.exemplarsAndStandards.exemplarPdfCount, 1);
    assert.equal(resA.inventory.exemplarsAndStandards.exemplarMdCount, 1);
    assert.equal(resA.inventory.exemplarsAndStandards.writingStandardsReady, true);
    assert.equal(resA.inventory.exemplarsAndStandards.hotReusable, true);
    assert.equal(resA.inventory.template.styCount, 1);
    assert.equal(resA.inventory.template.texCount, 1);
    assert.ok(resA.inventory.template.detectedTemplateFiles.includes('neurips_2025.sty'));
    assert.equal(resA.inventory.deliverables.exists, true);
    assert.ok(resA.inventory.deliverables.previousDeliverablesCount >= 1);
    assert.equal(resA.inventory.authorStyles.availableStyleCount, 2);

    // CLI text output for READY_DIRECT prints <= 2 fast-pass lines (0 onboarding popup)
    const cliFast = runRuntimeCliInProc(['guide', 'intake', '--cwd', wsA, '--mode', 'full-paper'], { env });
    assert.equal(cliFast.status, 0);
    const cliFastLines = cliFast.stdout.trimEnd().split('\n');
    assert.ok(cliFastLines.length <= 2, `Expected <=2 fast-pass lines, got ${cliFastLines.length}`);

    // 2. Modes B, C, D, E READY_DIRECT matrix
    const wsB = path.join(sb, 'ws-mode-b');
    writeRel(wsB, 'inputs/exemplars/paper1.pdf', '%PDF-1.4\n');
    assert.equal(runGuideIntake({ cwd: wsB, mode: 'B', env }).readiness, 'READY_DIRECT');
    assert.equal(runGuideIntake({ cwd: wsB, mode: 'C', env }).readiness, 'READY_DIRECT');
    // Note: in `--mode auto` with ONLY exemplar PDFs (no code/results), auto prompts onboarding so author chooses B vs C vs A
    const autoPdfOnly = runGuideIntake({ cwd: wsB, mode: 'auto', env });
    assert.equal(autoPdfOnly.inferredMode, 'B');
    assert.equal(autoPdfOnly.readiness, 'NEEDS_ONBOARDING');

    const wsC = path.join(sb, 'ws-mode-c-md');
    writeRel(wsC, 'inputs/exemplars/parsed-paper.md', '# Parsed MD\n');
    assert.equal(runGuideIntake({ cwd: wsC, mode: 'writing-standards', env }).readiness, 'READY_DIRECT');

    const wsD = path.join(sb, 'ws-mode-d');
    writeRel(wsD, 'refs.bib', '@article{k2025, title={T}, author={A}, year={2025}}\n');
    const resD = runGuideIntake({ cwd: wsD, mode: 'auto', env });
    assert.equal(resD.inferredMode, 'D');
    assert.equal(resD.readiness, 'READY_DIRECT');

    const wsE = path.join(sb, 'ws-mode-e');
    writeRel(wsE, 'inputs/my-paper/main.tex', '\\documentclass{article}\\begin{document}Hi\\end{document}\n');
    writeRel(wsE, 'inputs/my-paper/refs.bib', '@article{a,title={x}}\n');
    writeRel(wsE, 'inputs/review-comments.md', 'Reviewer 1: Please clarify Theorem 2.\n');
    const resE = runGuideIntake({ cwd: wsE, mode: 'auto', env });
    assert.equal(resE.inferredMode, 'E');
    assert.equal(resE.readiness, 'READY_DIRECT');
    assert.equal(resE.inventory.manuscriptsAndBib.myPaperTexCount, 1);
    assert.equal(resE.inventory.manuscriptsAndBib.totalBibCount, 1);
    assert.equal(resE.inventory.reviewComments.fileCount, 1);
  });

  test('AC-190-06 & AC-190-09 [guide_intake_readiness x nil_or_empty]: Empty dir & fresh init-folders exclude README-素材摆放指南.md (0 false positive)', () => {
    const sb = allocTmp('v190-intake-empty-');
    const env = makeSandboxEnv(sb, { PATH: '', Path: '' });
    const emptyWs = path.join(sb, 'empty-ws');
    fs.mkdirSync(emptyWs, { recursive: true });

    const beforeEmpty = snapshotTreeWithMtime(emptyWs);
    const resEmpty = runGuideIntake({ cwd: emptyWs, mode: 'auto', env });
    assert.deepEqual(snapshotTreeWithMtime(emptyWs), beforeEmpty, 'Empty workspace must remain 100% untouched by guide intake');

    assert.equal(resEmpty.inferredMode, 'A');
    assert.equal(resEmpty.readiness, 'NEEDS_ONBOARDING');
    assert.equal(resEmpty.skeletonInitialized, false);
    assert.equal(resEmpty.recommendedChoices.length, 3);
    assert.equal(resEmpty.recommendedChoices[0].key, 'A');
    assert.equal(resEmpty.recommendedChoices[0].recommended, true);
    assert.match(resEmpty.recommendedChoices[0].label, /^\(Recommended\) A/);
    assert.equal(resEmpty.recommendedChoices[1].key, 'B');
    assert.equal(resEmpty.recommendedChoices[2].key, 'C');
    assert.deepEqual(findBannedUserJargon(resEmpty.onboardingMarkdown), []);

    // Now run `initGuideFolders` (creates empty folders + inputs/README-素材摆放指南.md) and re-run `runGuideIntake`
    const initRes = initGuideFolders({ cwd: emptyWs, mode: 'A' });
    assert.equal(initRes.readmeStatus, 'created');
    assert.equal(fs.existsSync(path.join(emptyWs, ...GUIDE_README_REL.split('/'))), true);

    // Also place a GUIDE_README_FILENAME inside inputs/notes/ to verify defensive exclusion everywhere
    const afterInitIntake = runGuideIntake({ cwd: emptyWs, mode: 'auto', env });
    assert.equal(afterInitIntake.skeletonInitialized, true);
    assert.equal(afterInitIntake.inventory.notes.fileCount, 0, 'GUIDE_README_FILENAME must NOT be counted as user notes');
    assert.equal(afterInitIntake.inventory.reviewComments.fileCount, 0, 'GUIDE_README_FILENAME must NOT be counted as review comments');
    assert.equal(afterInitIntake.readiness, 'NEEDS_ONBOARDING', 'Fresh skeleton without user assets must stay NEEDS_ONBOARDING');
    assert.deepEqual(findBannedUserJargon(afterInitIntake.onboardingMarkdown), []);
  });

  test('AC-190-05..10 [guide_intake_readiness x error_or_invalid & forbidden_or_coexistence]: Invalid flags/ADS exit 2; circular symlinks & huge node_modules <50ms', () => {
    const sb = allocTmp('v190-intake-err-');
    const env = makeSandboxEnv(sb, { PATH: '', Path: '' });
    const ws = path.join(sb, 'ws');
    fs.mkdirSync(ws, { recursive: true });

    // error_or_invalid: invalid --mode, missing --cwd, file --cwd, NUL byte, reserved device CON, NTFS ADS stream
    assert.throws(() => normalizeGuideMode('invalid-xyz'), (e) => e instanceof WorkflowGuideError && e.code === 'INVALID_GUIDE_MODE' && e.exitCode === 2);
    assert.throws(() => normalizeGuideMode('auto', { allowAuto: false }), (e) => e.code === 'INVALID_GUIDE_MODE' && e.exitCode === 2);
    assert.throws(() => runGuideIntake({ cwd: '', env }), (e) => e.code === 'INVALID_CWD_PATH' && e.exitCode === 2);
    assert.throws(() => runGuideIntake({ cwd: path.join(sb, 'non-existent-dir'), env }), (e) => e.code === 'INVALID_CWD_PATH' && e.exitCode === 2);
    const plainFile = writeRel(sb, 'not-a-dir.txt', 'hello');
    assert.throws(() => runGuideIntake({ cwd: plainFile, env }), (e) => e.code === 'INVALID_CWD_PATH' && e.exitCode === 2);
    assert.throws(() => runGuideIntake({ cwd: `${ws}\0evil`, env }), (e) => e.code === 'UNSAFE_CWD_PATH' && e.exitCode === 2);
    assert.throws(() => runGuideIntake({ cwd: `${ws}:ads_hidden`, env }), (e) => e.code === 'UNSAFE_CWD_PATH' && e.exitCode === 2);
    assert.throws(() => runGuideIntake({ cwd: path.join(sb, 'CON', 'paper'), env }), (e) => e.code === 'UNSAFE_CWD_PATH' && e.exitCode === 2);

    const cliInvalidMode = runRuntimeCliInProc(['guide', 'intake', '--cwd', ws, '--mode', 'Z', '--json'], { env });
    assert.equal(cliInvalidMode.status, 2);
    assert.equal(cliInvalidMode.json?.code, 'INVALID_GUIDE_MODE');

    const cliAds = runRuntimeCliInProc(['guide', 'intake', '--cwd', `${ws}:secretstream`, '--json'], { env });
    assert.equal(cliAds.status, 2);
    assert.equal(cliAds.json?.code, 'UNSAFE_CWD_PATH');

    // forbidden_or_coexistence (AC-190-10): circular symlinks + external symlink + huge node_modules bounded < 50 ms
    const outsideSecretDir = path.join(sb, 'outside-secret');
    writeRel(outsideSecretDir, 'confidential-review.md', 'TOP SECRET OUTSIDE WORKSPACE\n');
    writeRel(outsideSecretDir, 'outside.py', 'print(1)\n');
    writeRel(ws, 'src/real.py', 'x = 1\n');

    // Populate 650 files inside node_modules (must be skipped completely by SKIP_SCAN_DIRS)
    const nmPkg = path.join(ws, 'node_modules', 'heavy-pkg');
    fs.mkdirSync(nmPkg, { recursive: true });
    for (let i = 0; i < 650; i++) {
      fs.writeFileSync(path.join(nmPkg, `mod_${i}.js`), 'module.exports = 1;\n');
    }

    // Create self-referential circular junction/symlink & external junction/symlink inside workspace
    fs.symlinkSync(ws, path.join(ws, 'src', 'loop-back-to-root'), DIR_LINK_TYPE);
    fs.mkdirSync(path.join(ws, 'inputs', 'notes'), { recursive: true });
    fs.symlinkSync(outsideSecretDir, path.join(ws, 'inputs', 'notes', 'escape-notes'), DIR_LINK_TYPE);

    const tLoop0 = performance.now();
    const loopRes = runGuideIntake({ cwd: ws, mode: 'auto', env });
    const loopMs = performance.now() - tLoop0;
    assert.ok(loopMs < 50, `Circular symlink + node_modules scan took ${loopMs.toFixed(2)} ms (>= 50 ms SLA)`);
    assert.equal(loopRes.inventory.src.fileCount, 1, 'Must count only real src/real.py, skipping circular symlink & node_modules');
    assert.equal(loopRes.inventory.notes.fileCount, 0, 'Must NOT follow symlink inside inputs/notes/ to external secret dir');
    assert.equal(loopRes.inventory.reviewComments.fileCount, 0);
  });

  test('AC-190-07 & AC-190-08 [guide_env_zero_secret_probe x all 4 cells]: 0-secret canary red line, key-free/Overleaf reassurance & broken credential resilience', () => {
    const sb = allocTmp('v190-env-probe-');

    // Cell 2 (`nil_or_empty`): No API keys & no local TeX -> reassuring plain-Chinese messages
    const emptyBinDir = path.join(sb, 'empty-bin');
    fs.mkdirSync(emptyBinDir, { recursive: true });
    const bareEnv = makeSandboxEnv(sb, { PATH: emptyBinDir, Path: emptyBinDir });
    const bareProbe = probeGuideEnvironment({ env: bareEnv });
    assert.equal(bareProbe.literature.openalexApiKeyConfigured, false);
    assert.equal(bareProbe.literature.firecrawlConfigured, false);
    assert.equal(bareProbe.literature.freeChannelReady, true);
    assert.match(bareProbe.literature.summary, /CrossRef/);
    assert.match(bareProbe.literature.summary, /OpenAlex/);
    assert.match(bareProbe.literature.summary, /90%/);
    assert.match(bareProbe.literature.summary, /付费墙/);
    assert.equal(bareProbe.tex.ready, false);
    assert.equal(bareProbe.tex.overleafFallbackReady, true);
    assert.match(bareProbe.tex.summary, /Overleaf/);

    // Cell 3 (`error_or_invalid`): Whitespace-only env vars + 0-byte or symlinked credential file -> safely false, 0 bytes read
    const errHome = path.join(sb, 'err-home');
    const outsideCred = writeRel(sb, 'outside-cred/secret.json', '{"apiKey":"fc-symlink-secret-99998888"}');
    fs.mkdirSync(errHome, { recursive: true });
    fs.symlinkSync(path.dirname(outsideCred), path.join(errHome, '.firecrawl'), DIR_LINK_TYPE);
    const wsOnlyEnv = makeSandboxEnv(sb, {
      HOME: errHome,
      USERPROFILE: errHome,
      PATH: emptyBinDir,
      Path: emptyBinDir,
      OPENALEX_API_KEY: '   \t\r\n  ',
      FIRECRAWL_API_KEY: '    ',
    });
    const wsOnlyProbe = probeGuideEnvironment({ env: wsOnlyEnv });
    assert.equal(wsOnlyProbe.literature.openalexApiKeyConfigured, false);
    assert.equal(wsOnlyProbe.literature.firecrawlConfigured, false, 'Symlinked ~/.firecrawl must be rejected without reading');

    // Also test real ~/.firecrawl dir with 0-byte file vs symlinked credentials.json file
    const errHome2 = path.join(sb, 'err-home-2');
    writeRel(errHome2, '.firecrawl/empty.json', '');
    if (process.platform !== 'win32') {
      fs.symlinkSync(outsideCred, path.join(errHome2, '.firecrawl', 'credentials.json'));
    }
    const wsOnlyProbe2 = probeGuideEnvironment({
      env: makeSandboxEnv(sb, { HOME: errHome2, USERPROFILE: errHome2, PATH: emptyBinDir, Path: emptyBinDir }),
    });
    assert.equal(wsOnlyProbe2.literature.firecrawlConfigured, false, '0-byte credential file must evaluate to false');

    // Cells 1 & 4 (`happy` + `forbidden_or_coexistence`): Canary secrets + `.firecrawl/credentials.json` + fake TeX binaries
    const canaryOa = 'oa-secret-canary-XYZ987654321K9M7Q3W8R5T2Y6U4P1S8D3F7G2H9J4L6Z5X1V8B3N7M2Q9W4E6R1T8Y3U7P2S5D9F4G8H1J6K3L7Z2X9V4B6N1M8Q5W3E7R2T9Y4U6P1S7D3';
    const canaryFc = 'fc-secret-canary-ABC123456789P6N3LK9M7Q3W8R5T2Y6U4P1S8D3F7G2H9J4L6Z5X1V8B3N7M2Q9W4E6R1T8Y3U7P2S5D9F4G8H1J6K3L7Z2X9V4B6N1M8Q5W3E7R2T9Y4U6P1S7D3F8G5H2J';
    const canaryCredSecret = 'fc-cred-canary-QWE456789012G4Y7U2C8K9M7Q3W8R5T2Y6U4P1S8D3F7G2H9J4L6Z5X1V8B3N7M2Q9W4E6R1T8Y3U7P2S5D9F4G8H1J6K3L7Z2X9V4B6N1M8Q5W3E7R2T9Y4U6P1S7D3F8G5H2J9K4L1Z3';
    const fullBinDir = path.join(sb, 'full-bin');
    for (const bin of ['xelatex', 'pdflatex', 'latexmk', 'bibtex']) writeFakeExecutable(fullBinDir, bin);

    const credHome = path.join(sb, 'cred-home');
    writeRel(credHome, '.firecrawl/credentials.json', JSON.stringify({ token: canaryCredSecret }));
    const ws = path.join(sb, 'intake-probe-ws');
    fs.mkdirSync(ws, { recursive: true });

    // Verify file-only firecrawl detection (without FIRECRAWL_API_KEY env var)
    const fileCredEnv = makeSandboxEnv(sb, {
      HOME: credHome,
      USERPROFILE: credHome,
      PATH: fullBinDir,
      Path: fullBinDir,
    });
    const fileCredProbe = probeGuideEnvironment({ env: fileCredEnv });
    assert.equal(fileCredProbe.literature.firecrawlConfigured, true);
    assert.equal(fileCredProbe.tex.ready, true);
    assert.deepEqual(fileCredProbe.tex.engines, { xelatex: true, pdflatex: true, latexmk: true, bibtex: true });
    assertZeroCanaryLeak(JSON.stringify(fileCredProbe), [canaryCredSecret]);

    // Verify full canary injection across --json and default text CLI output
    const richEnv = makeSandboxEnv(sb, {
      HOME: credHome,
      USERPROFILE: credHome,
      PATH: fullBinDir,
      Path: fullBinDir,
      OPENALEX_API_KEY: canaryOa,
      FIRECRAWL_API_KEY: canaryFc,
    });
    const jsonCli = runRuntimeCliChild(['guide', 'intake', '--cwd', ws, '--json'], { cwd: ws, env: richEnv });
    assert.equal(jsonCli.status, 0, jsonCli.stderr);
    assert.equal(jsonCli.json?.environment?.literature?.openalexApiKeyConfigured, true);
    assert.equal(jsonCli.json?.environment?.literature?.firecrawlConfigured, true);
    assert.equal(typeof jsonCli.json?.environment?.literature?.openalexApiKeyConfigured, 'boolean');
    assert.equal(typeof jsonCli.json?.environment?.literature?.firecrawlConfigured, 'boolean');

    const textCli = runRuntimeCliChild(['guide', 'intake', '--cwd', ws], { cwd: ws, env: richEnv });
    assert.equal(textCli.status, 0, textCli.stderr);

    const combinedSerialized = [jsonCli.stdout, jsonCli.stderr, textCli.stdout, textCli.stderr].join('\n');
    assertZeroCanaryLeak(combinedSerialized, [canaryOa, canaryFc, canaryCredSecret]);
  });
});

// =============================================================================================
// Section 3. AC-190-11 .. AC-190-15: Symlink-Safe Empty Skeleton (`guide init-folders`) & Dual-Layer Worker Lock
// =============================================================================================

describe('AC-190-11 .. AC-190-15: Safe Empty Folder Skeleton (`guide init-folders`), 0-Overwrite Proof & Dual Worker TCB Lock', () => {
  test('AC-190-11 [guide_init_folders_skeleton x happy]: Modes A–E create exact empty skeleton + wx README without deliverables/ or work/', () => {
    const sb = allocTmp('v190-init-happy-');
    const env = makeSandboxEnv(sb);

    for (const [modeArg, expectedMode] of [
      ['A', 'A'],
      ['B', 'B'],
      ['C', 'C'],
      ['D', 'D'],
      ['E', 'E'],
      ['auto', 'A'],
      ['paper-revision', 'E'],
    ]) {
      const ws = path.join(sb, `ws-${modeArg}`);
      fs.mkdirSync(ws, { recursive: true });
      const res = runRuntimeCliInProc(['guide', 'init-folders', '--cwd', ws, '--mode', modeArg, '--json'], { env });
      assert.equal(res.status, 0, res.stderr);
      assert.equal(res.json?.ok, true);
      assert.equal(res.json?.schema, GUIDE_INIT_FOLDERS_SCHEMA);
      assert.equal(res.json?.mode, expectedMode);
      assert.deepEqual(res.json?.createdDirs, [...MODE_SKELETON_DIRS[expectedMode]]);
      assert.equal(res.json?.readmePath, GUIDE_README_REL);
      assert.equal(res.json?.readmeStatus, 'created');

      for (const relDir of MODE_SKELETON_DIRS[expectedMode]) {
        assert.equal(fs.statSync(path.join(ws, ...relDir.split('/'))).isDirectory(), true, `Missing dir ${relDir}`);
      }
      const readmeText = fs.readFileSync(path.join(ws, ...GUIDE_README_REL.split('/')), 'utf8');
      assert.ok(readmeText.trim().split('\n').length <= 35, 'README-素材摆放指南.md must be <= 35 lines');
      assert.deepEqual(findBannedUserJargon(readmeText), []);

      // Never pre-create deliverables/ or work/
      assert.equal(fs.existsSync(path.join(ws, 'deliverables')), false, 'init-folders must NEVER touch deliverables/');
      assert.equal(fs.existsSync(path.join(ws, 'work')), false, 'init-folders must NEVER touch work/');
    }
  });

  test('AC-190-12 [guide_init_folders_skeleton x nil_or_empty & forbidden_or_coexistence]: >=3x idempotency & 100% SHA-256 0-overwrite on pre-existing/colliding files', () => {
    const sb = allocTmp('v190-init-idemp-');

    // Case A: Pre-populated user files + `results` colliding as a regular file
    const ws = path.join(sb, 'ws-collision');
    const customReadme = writeRel(ws, GUIDE_README_REL, '# Author Custom Notes — DO NOT OVERWRITE!\nLine 2 precious.\n');
    const customCode = writeRel(ws, 'src/train.py', 'import torch\n# precious code\n');
    const collidingResultsFile = writeRel(ws, 'results', 'raw binary results blob colliding with results/ directory name\n');

    const shaReadmeBefore = sha256File(customReadme);
    const shaCodeBefore = sha256File(customCode);
    const shaCollisionBefore = sha256File(collidingResultsFile);
    const mtimeCollisionBefore = Math.trunc(fs.lstatSync(collidingResultsFile).mtimeMs);

    for (let run = 1; run <= 3; run++) {
      const res = initGuideFolders({ cwd: ws, mode: 'A' });
      assert.equal(res.ok, true);
      assert.equal(res.readmeStatus, 'preserved-existing');
      assert.deepEqual(res.skippedFileCollisions, ['results']);
      assert.ok(res.existingDirs.includes('src'));
      assert.ok(res.existingDirs.includes('inputs'));
    }

    assert.equal(sha256File(customReadme), shaReadmeBefore, 'Existing README-素材摆放指南.md was modified!');
    assert.equal(sha256File(customCode), shaCodeBefore, 'Existing src/train.py was modified!');
    assert.equal(sha256File(collidingResultsFile), shaCollisionBefore, 'Colliding regular file "results" was modified!');
    assert.equal(Math.trunc(fs.lstatSync(collidingResultsFile).mtimeMs), mtimeCollisionBefore);

    // Case B: `inputs` itself is a pre-existing regular file -> skips `inputs/*` and README safely
    const wsInputsFile = path.join(sb, 'ws-inputs-file');
    const inputsAsFile = writeRel(wsInputsFile, 'inputs', 'user flat file named inputs\n');
    const inputsShaBefore = sha256File(inputsAsFile);
    const resInputsCollision = initGuideFolders({ cwd: wsInputsFile, mode: 'A' });
    assert.equal(resInputsCollision.ok, true);
    assert.deepEqual(resInputsCollision.skippedFileCollisions, ['inputs']);
    assert.equal(resInputsCollision.readmeStatus, 'skipped-parent-collision');
    assert.equal(sha256File(inputsAsFile), inputsShaBefore);
  });

  test('AC-190-13 [guide_init_folders_skeleton x error_or_invalid]: Symlink/NTFS Junction at --cwd or child segment -> exit 1 SYMLINK_ESCAPE_BLOCKED (0 external writes); ADS/CON/NUL -> exit 2', () => {
    const sb = allocTmp('v190-init-symlink-');
    const env = makeSandboxEnv(sb);
    const externalTarget = path.join(sb, 'external-sensitive-target');
    fs.mkdirSync(externalTarget, { recursive: true });
    const extBefore = snapshotTreeWithMtime(externalTarget);

    // 1. --cwd itself is a symlink / NTFS Junction
    const symlinkCwd = path.join(sb, 'link-cwd');
    fs.symlinkSync(externalTarget, symlinkCwd, DIR_LINK_TYPE);
    const rCwdLink = runRuntimeCliChild(['guide', 'init-folders', '--cwd', symlinkCwd, '--json'], { env });
    assert.equal(rCwdLink.status, 1, `Expected exit 1 for symlink --cwd, got ${rCwdLink.status}: ${rCwdLink.stderr}`);
    assert.equal(rCwdLink.json?.code, 'SYMLINK_ESCAPE_BLOCKED');
    assert.deepEqual(snapshotTreeWithMtime(externalTarget), extBefore, 'External target suffered writes via symlink --cwd!');

    // 2. Child directory `<cwd>/inputs` is a symlink / NTFS Junction pointing outside
    const wsChildLink = path.join(sb, 'ws-child-link');
    fs.mkdirSync(wsChildLink, { recursive: true });
    fs.symlinkSync(externalTarget, path.join(wsChildLink, 'inputs'), DIR_LINK_TYPE);
    const rChildLink = runRuntimeCliInProc(['guide', 'init-folders', '--cwd', wsChildLink, '--mode', 'A', '--json'], { env });
    assert.equal(rChildLink.status, 1);
    assert.equal(rChildLink.json?.code, 'SYMLINK_ESCAPE_BLOCKED');
    assert.deepEqual(snapshotTreeWithMtime(externalTarget), extBefore, 'External target suffered writes via symlink inputs/!');

    // 3. Deeper child `<cwd>/inputs/exemplars` is a symlink / NTFS Junction
    const wsDeepLink = path.join(sb, 'ws-deep-link');
    fs.mkdirSync(path.join(wsDeepLink, 'inputs'), { recursive: true });
    fs.symlinkSync(externalTarget, path.join(wsDeepLink, 'inputs', 'exemplars'), DIR_LINK_TYPE);
    const rDeepLink = runRuntimeCliInProc(['guide', 'init-folders', '--cwd', wsDeepLink, '--mode', 'B', '--json'], { env });
    assert.equal(rDeepLink.status, 1);
    assert.equal(rDeepLink.json?.code, 'SYMLINK_ESCAPE_BLOCKED');
    assert.deepEqual(snapshotTreeWithMtime(externalTarget), extBefore);

    // 4. NUL byte, Windows NTFS ADS, Windows reserved device CON, and non-existent --cwd -> exit 2
    const rAds = runRuntimeCliInProc(['guide', 'init-folders', '--cwd', `${wsDeepLink}:hidden_ads`, '--json'], { env });
    assert.equal(rAds.status, 2);
    assert.equal(rAds.json?.code, 'UNSAFE_CWD_PATH');

    const rNul = runRuntimeCliInProc(['guide', 'init-folders', '--cwd', `${wsDeepLink}\0bad`, '--json'], { env });
    assert.equal(rNul.status, 2);
    assert.equal(rNul.json?.code, 'UNSAFE_CWD_PATH');

    const rCon = runRuntimeCliInProc(['guide', 'init-folders', '--cwd', path.join(sb, 'CON'), '--json'], { env });
    assert.equal(rCon.status, 2);
    assert.equal(rCon.json?.code, 'UNSAFE_CWD_PATH');

    const rMissing = runRuntimeCliInProc(['guide', 'init-folders', '--cwd', path.join(sb, 'does-not-exist'), '--json'], { env });
    assert.equal(rMissing.status, 2);
    assert.equal(rMissing.json?.code, 'INVALID_CWD_PATH');
  });

  test('AC-190-14 & AC-190-15 [guide_init_folders_skeleton & guide_next_host_routing & guide_intake_readiness x forbidden]: Dual-layer FORBIDDEN_WORKER_GUIDE_ACTION across CLI & 4-host shell-guard', () => {
    const sb = allocTmp('v190-worker-guard-');
    const ws = path.join(sb, 'ws');
    fs.mkdirSync(ws, { recursive: true });
    atomicWriteJson(path.join(ws, `.${SLUG}`, 'ownership.json'), buildDefaultOwnership());

    // Layer 1 (CLI in-proc & child): Non-coordinator workers blocked on `guide init-folders` & bare `guide`, allowed on `intake` / `next`
    for (const workerRole of ['draft-writer', 'paper-reviser-1', 'asset-organizer']) {
      const wEnv = makeSandboxEnv(sb, { APS_ROLE: workerRole });
      const blockInit = runRuntimeCliChild(['guide', 'init-folders', '--cwd', ws, '--json'], { cwd: ws, env: wEnv });
      assert.equal(blockInit.status, 1, `Worker ${workerRole} must exit 1 on guide init-folders`);
      assert.equal(blockInit.json?.code, 'FORBIDDEN_WORKER_GUIDE_ACTION');
      assert.equal(fs.existsSync(path.join(ws, 'inputs')), false, 'Blocked worker must create 0 directories');

      const blockBare = runRuntimeCliInProc(['guide', '--json'], { env: wEnv });
      assert.equal(blockBare.status, 1);
      assert.equal(blockBare.json?.code, 'FORBIDDEN_WORKER_GUIDE_ACTION');

      // Read-only intake & next allowed for non-deai workers
      assert.equal(runRuntimeCliInProc(['guide', 'intake', '--cwd', ws, '--json'], { env: wEnv }).status, 0);
      assert.equal(runRuntimeCliInProc(['guide', 'next', '--cwd', ws, '--stage', 'intake', '--json'], { env: wEnv }).status, 0);
    }

    // Layer 1: Blind `deai-checker` (and shard `deai-checker-1`) blocked on ALL `guide` subcommands! (AC-190-15)
    for (const deaiRole of ['deai-checker', 'deai-checker-1']) {
      const dEnv = makeSandboxEnv(sb, { APS_ROLE: deaiRole });
      for (const args of [
        ['guide', 'intake', '--cwd', ws, '--json'],
        ['guide', 'next', '--cwd', ws, '--stage', 'in-progress', '--json'],
        ['guide', 'init-folders', '--cwd', ws, '--json'],
        ['--json=true', 'guide', 'intake', '--cwd', ws],
        ['--json=true', 'guide', 'next', '--cwd', ws, '--stage', 'intake'],
        ['guide', '--json'],
      ]) {
        const res = runRuntimeCliInProc(args, { env: dEnv });
        assert.equal(res.status, 1, `${deaiRole} must be blocked on: ${args.join(' ')}`);
        assert.equal(res.json?.code, 'FORBIDDEN_WORKER_GUIDE_ACTION');
      }
      // Bare `--json guide ...` token-shift form also fails closed (non-zero exit, never executes guide)
      const shifted = runRuntimeCliInProc(['--json', 'guide', 'init-folders', '--cwd', ws], { env: dEnv });
      assert.notEqual(shifted.status, 0);
      assert.equal(fs.existsSync(path.join(ws, 'inputs')), false);
    }
    assert.equal(typeof apsRuntimeCli.assertCoordinatorGuideActor, 'function');
    assert.throws(
      () => apsRuntimeCli.assertCoordinatorGuideActor({ APS_ROLE: 'draft-writer' }, 'guide init-folders'),
      (e) => e.code === 'FORBIDDEN_WORKER_GUIDE_ACTION' && e.exitCode === 1
    );
    assert.throws(
      () => apsRuntimeCli.assertCoordinatorGuideActor({ APS_ROLE: 'deai-checker' }, 'guide intake'),
      (e) => e.code === 'FORBIDDEN_WORKER_GUIDE_ACTION' && e.exitCode === 1
    );

    // Unknown guide subcommand for @coordinator -> exit 2 UNKNOWN_GUIDE_ACTION
    const coordEnv = makeSandboxEnv(sb);
    const unkGuide = runRuntimeCliInProc(['guide', 'bogus-sub', '--json'], { env: coordEnv });
    assert.equal(unkGuide.status, 2);
    assert.equal(unkGuide.json?.code, 'UNKNOWN_GUIDE_ACTION');

    // Layer 2 (`core/shell-guard.mjs` + 4-host PreToolUse hooks, incl. `--json guide init-folders` flag-shift bypass!)
    const workerEnv = makeSandboxEnv(sb, { APS_ROLE: 'draft-writer' });
    for (const blockedWorkerCmd of [
      `node "${RUNTIME_CLI}" guide init-folders --cwd "${ws}"`,
      `node "${RUNTIME_CLI}" --json guide init-folders --cwd "${ws}"`,
      `node "${RUNTIME_CLI}" guide`,
      `node "${RUNTIME_CLI}" guide unknown-write`,
    ]) {
      for (const host of HOSTS) {
        const dec = evaluateShellCommand({
          command: blockedWorkerCmd,
          role: 'paper-reviser-1',
          baseRole: 'paper-reviser',
          identityKind: 'worker',
          cwd: ws,
          host,
          slug: SLUG,
          stateDir: workerEnv.SWARM_STATE_ROOT,
        });
        assert.equal(dec.allowed, false, `shell-guard on ${host} must block: ${blockedWorkerCmd}`);
        assert.match(dec.reason, /FORBIDDEN_WORKER_GUIDE_ACTION/);
      }
    }

    // Non-deai worker read-only guide commands allowed by shell-guard (when --cwd stays inside workspace)
    for (const allowedWorkerCmd of [
      `node "${RUNTIME_CLI}" guide intake --cwd "${ws}" --json`,
      `node "${RUNTIME_CLI}" guide next --cwd "${ws}" --stage intake --json`,
    ]) {
      const okDec = evaluateShellCommand({
        command: allowedWorkerCmd,
        role: 'paper-reviser-1',
        baseRole: 'paper-reviser',
        identityKind: 'worker',
        cwd: ws,
        host: 'claude-code',
        slug: SLUG,
        stateDir: workerEnv.SWARM_STATE_ROOT,
      });
      assert.equal(okDec.allowed, true, `shell-guard should allow non-deai read-only: ${allowedWorkerCmd}`);
    }

    // Blind `deai-checker` blocked by shell-guard on ALL guide subcommands (incl. `--json guide next` & `--json guide intake`)
    const deaiHookEnv = makeSandboxEnv(sb, { APS_ROLE: 'deai-checker' });
    for (const deaiCmd of [
      `node "${RUNTIME_CLI}" guide intake --cwd "${ws}" --json`,
      `node "${RUNTIME_CLI}" guide next --cwd "${ws}" --stage intake`,
      `node "${RUNTIME_CLI}" guide init-folders --cwd "${ws}"`,
      `node "${RUNTIME_CLI}" --json guide intake --cwd "${ws}"`,
      `node "${RUNTIME_CLI}" --json guide next --cwd "${ws}" --stage in-progress`,
      `node "${RUNTIME_CLI}" --json guide init-folders --cwd "${ws}"`,
    ]) {
      for (const host of HOSTS) {
        const dec = evaluateShellCommand({
          command: deaiCmd,
          role: 'deai-checker',
          baseRole: 'deai-checker',
          identityKind: 'worker',
          cwd: ws,
          host,
          slug: SLUG,
          stateDir: deaiHookEnv.SWARM_STATE_ROOT,
        });
        assert.equal(dec.allowed, false, `deai-checker on ${host} must be blocked from: ${deaiCmd}`);
        assert.match(dec.reason, /FORBIDDEN_WORKER_GUIDE_ACTION/);
      }
    }

    // Full PreToolUse hook pipeline test across Claude Bash + PowerShell, Codex Bash & Gemini run_shell_command
    const flagShiftInitCmd = `node "${RUNTIME_CLI}" --json guide init-folders --cwd "${ws}"`;
    const flagShiftDeaiNextCmd = `node "${RUNTIME_CLI}" --json guide next --cwd "${ws}" --stage intake`;

    registerSessionRole({ sessionId: 'gem-w-v190', role: 'draft-writer', host: 'gemini-cli', env: workerEnv });
    for (const [host, payload] of [
      ['claude-code', { session_id: 'cc-w1', cwd: ws, agent_type: 'aps-draft-writer', tool_name: 'Bash', tool_input: { command: flagShiftInitCmd } }],
      ['claude-code', { session_id: 'cc-w2', cwd: ws, agent_type: 'aps-draft-writer', tool_name: 'PowerShell', tool_input: { command: flagShiftInitCmd } }],
      ['codex', { session_id: 'cx-w1', cwd: ws, agent_id: 'w1', agent_type: 'aps-draft-writer', tool_name: 'Bash', tool_input: { command: flagShiftInitCmd } }],
      ['gemini-cli', { session_id: 'gem-w-v190', cwd: ws, tool_name: 'run_shell_command', tool_input: { command: flagShiftInitCmd } }],
    ]) {
      const out = runHook({ host, event: 'pre-tool', payload, env: workerEnv });
      assert.match(out.stdout, /deny/);
      assert.match(out.stdout, /FORBIDDEN_WORKER_GUIDE_ACTION/, `${host} (${payload.tool_name}) must block --json guide init-folders`);
    }
    unregisterSessionRole({ sessionId: 'gem-w-v190', env: workerEnv });

    // Also verify evaluateWorkerWrite blocks non-coordinator worker from writing inputs/README-素材摆放指南.md directly
    const directReadmeWrite = evaluateWorkerWrite({
      role: 'draft-writer',
      filePath: GUIDE_README_REL,
      cwd: ws,
      toolName: 'Write',
      op: 'write',
    });
    assert.equal(directReadmeWrite.allowed, false);

    registerSessionRole({ sessionId: 'gem-deai-v190', role: 'deai-checker', host: 'gemini-cli', env: deaiHookEnv });
    for (const [host, payload] of [
      ['claude-code', { session_id: 'cc-d1', cwd: ws, agent_type: 'aps-deai-checker', tool_name: 'Bash', tool_input: { command: flagShiftDeaiNextCmd } }],
      ['claude-code', { session_id: 'cc-d2', cwd: ws, agent_type: 'aps-deai-checker', tool_name: 'PowerShell', tool_input: { command: flagShiftDeaiNextCmd } }],
      ['codex', { session_id: 'cx-d1', cwd: ws, agent_id: 'd1', agent_type: 'aps-deai-checker', tool_name: 'Bash', tool_input: { command: flagShiftDeaiNextCmd } }],
      ['gemini-cli', { session_id: 'gem-deai-v190', cwd: ws, tool_name: 'run_shell_command', tool_input: { command: flagShiftDeaiNextCmd } }],
    ]) {
      const out = runHook({ host, event: 'pre-tool', payload, env: deaiHookEnv });
      assert.match(out.stdout, /deny/);
      assert.match(out.stdout, /FORBIDDEN_WORKER_GUIDE_ACTION/, `${host} (${payload.tool_name}) must block deai-checker guide next`);
    }
    unregisterSessionRole({ sessionId: 'gem-deai-v190', env: deaiHookEnv });

    // Also verify active-run unregistered subagent in Claude/Codex is blocked on `guide init-folders`
    startRun({ cwd: ws, host: 'claude-code', mode: 'A' });
    try {
      const unregOut = runHook({
        host: 'claude-code',
        event: 'pre-tool',
        payload: { session_id: 'cc-unreg', cwd: ws, agent_id: 'sub-unknown', tool_name: 'Bash', tool_input: { command: flagShiftInitCmd } },
        env: coordEnv,
      });
      assert.match(unregOut.stdout, /deny/);
      assert.match(unregOut.stdout, /FORBIDDEN_WORKER_GUIDE_ACTION/);
    } finally {
      stopRun({ cwd: ws });
    }
  });

  test('TC-014 regression: CLI guide intake/next/init-folders reject Windows reserved device segments (CON/PRN/AUX/NUL/NUL.txt/COM1/LPT9) syntactically with exit 2 UNSAFE_CWD_PATH', () => {
    const sb = allocTmp('v190-tc014-');
    const env = makeSandboxEnv(sb, { PATH: '', Path: '' });
    const reservedSegments = ['CON', 'PRN', 'AUX', 'NUL', 'NUL.txt', 'COM1', 'LPT9'];

    for (const seg of reservedSegments) {
      const devCwd = path.join(sb, 'devroot', seg);
      for (const args of [
        ['guide', 'intake', '--cwd', devCwd, '--json'],
        ['guide', 'next', '--cwd', devCwd, '--stage', 'intake', '--json'],
        ['guide', 'init-folders', '--cwd', devCwd, '--json'],
      ]) {
        const res = runRuntimeCliInProc(args, { env });
        assert.equal(res.status, 2, `Expected exit 2 for ${args.join(' ')}`);
        assert.equal(res.json?.ok, false);
        assert.equal(res.json?.code, 'UNSAFE_CWD_PATH', `Expected UNSAFE_CWD_PATH for ${seg} on ${args[1]}, got ${res.json?.code}`);
      }
    }

    // Real subprocess verification on CON (intake) & PRN (next)
    const childCon = runRuntimeCliChild(['guide', 'intake', '--cwd', path.join(sb, 'devroot', 'CON'), '--json'], { env });
    assert.equal(childCon.status, 2);
    assert.equal(childCon.json?.code, 'UNSAFE_CWD_PATH');

    const childPrn = runRuntimeCliChild(['guide', 'next', '--cwd', path.join(sb, 'devroot', 'PRN'), '--stage', 'intake', '--json'], { env });
    assert.equal(childPrn.status, 2);
    assert.equal(childPrn.json?.code, 'UNSAFE_CWD_PATH');

    // Ordinary missing directory & regular file continue returning exit 2 INVALID_CWD_PATH across all 3 guide actions
    const missingDir = path.join(sb, 'normal-nonexistent-dir');
    const regularFile = writeRel(sb, 'regular-file.txt', 'not a dir\n');
    for (const badCwd of [missingDir, regularFile]) {
      for (const args of [
        ['guide', 'intake', '--cwd', badCwd, '--json'],
        ['guide', 'next', '--cwd', badCwd, '--stage', 'intake', '--json'],
        ['guide', 'init-folders', '--cwd', badCwd, '--json'],
      ]) {
        const res = runRuntimeCliInProc(args, { env });
        assert.equal(res.status, 2);
        assert.equal(res.json?.code, 'INVALID_CWD_PATH');
      }
    }
  });

  test('TC-026 regression: leading --json boolean flag never swallows guide subcommands and enforces FORBIDDEN_WORKER_GUIDE_ACTION', () => {
    const sb = allocTmp('v190-tc026-');
    const ws = path.join(sb, 'ws');
    fs.mkdirSync(ws, { recursive: true });

    // 1. Blind deai-checker (incl. shard & APS_AGENT_ROLE=aps-deai-checker) rejected with exit 1 + JSON FORBIDDEN_WORKER_GUIDE_ACTION
    for (const roleEnvExtra of [
      { APS_ROLE: 'deai-checker' },
      { APS_ROLE: 'deai-checker-1' },
      { APS_AGENT_ROLE: 'aps-deai-checker' },
    ]) {
      const dEnv = makeSandboxEnv(sb, roleEnvExtra);
      for (const args of [
        ['--json', 'guide', 'intake', '--cwd', ws],
        ['--json', 'guide', 'next', '--cwd', ws, '--stage', 'intake'],
        ['--json', 'guide', 'init-folders', '--cwd', ws],
        ['--json', 'guide'],
        ['guide', '--json', 'intake', '--cwd', ws],
      ]) {
        const res = runRuntimeCliInProc(args, { env: dEnv });
        assert.equal(res.status, 1, `Expected exit 1 for ${JSON.stringify(roleEnvExtra)} on ${args.join(' ')}`);
        assert.equal(res.json?.ok, false);
        assert.equal(res.json?.code, 'FORBIDDEN_WORKER_GUIDE_ACTION');
      }
      const childDeai = runRuntimeCliChild(['--json', 'guide', 'intake', '--cwd', ws], { cwd: ws, env: dEnv });
      assert.equal(childDeai.status, 1);
      assert.equal(childDeai.json?.ok, false);
      assert.equal(childDeai.json?.code, 'FORBIDDEN_WORKER_GUIDE_ACTION');
    }

    // 2. Non-coordinator specialist workers rejected with exit 1 + JSON FORBIDDEN_WORKER_GUIDE_ACTION on `--json guide init-folders` & `--json guide`, allowed on read-only `--json guide intake|next`
    for (const workerExtra of [
      { APS_ROLE: 'draft-writer' },
      { APS_ROLE: 'paper-reviser-1' },
      { APS_AGENT_ROLE: 'aps-draft-writer' },
    ]) {
      const wEnv = makeSandboxEnv(sb, workerExtra);
      for (const blockedArgs of [
        ['--json', 'guide', 'init-folders', '--cwd', ws],
        ['guide', '--json', 'init-folders', '--cwd', ws],
        ['--json', 'guide'],
      ]) {
        const blocked = runRuntimeCliInProc(blockedArgs, { env: wEnv });
        assert.equal(blocked.status, 1);
        assert.equal(blocked.json?.ok, false);
        assert.equal(blocked.json?.code, 'FORBIDDEN_WORKER_GUIDE_ACTION');
        assert.equal(fs.existsSync(path.join(ws, 'inputs')), false);
      }
      const okIntake = runRuntimeCliInProc(['--json', 'guide', 'intake', '--cwd', ws], { env: wEnv });
      assert.equal(okIntake.status, 0);
      assert.equal(okIntake.json?.ok, true);
      assert.equal(okIntake.json?.schema, GUIDE_INTAKE_SCHEMA);

      const okNext = runRuntimeCliInProc(['--json', 'guide', 'next', '--cwd', ws, '--stage', 'intake'], { env: wEnv });
      assert.equal(okNext.status, 0);
      assert.equal(okNext.json?.ok, true);
      assert.equal(okNext.json?.schema, GUIDE_NEXT_SCHEMA);
    }

    // 3. Coordinator leading `--json` & `--asking-question` boolean flag forms preserve positional subcommands & TC-018 forms
    const coordEnv = makeSandboxEnv(sb);
    const supLead = runRuntimeCliInProc(['--json', '--asking-question', 'guide', 'next', '--cwd', ws, '--stage', 'intake'], { env: coordEnv });
    assert.equal(supLead.status, 0);
    assert.equal(supLead.json?.suppressed, true);

    const supOne = runRuntimeCliInProc(['guide', 'next', '--cwd', ws, '--stage', 'intake', '--asking-question', '1', '--json'], { env: coordEnv });
    assert.equal(supOne.status, 0);
    assert.equal(supOne.json?.suppressed, true);
  });

  test('F-190-01 regression: Layer-2 shell-guard & 4-host PreToolUse share 21-flag RUNTIME_BOOLEAN_FLAGS parity and block multi-boolean decoy vectors', () => {
    const sb = allocTmp('v190-f19001-');
    const ws = path.join(sb, 'ws');
    fs.mkdirSync(ws, { recursive: true });
    atomicWriteJson(path.join(ws, `.${SLUG}`, 'ownership.json'), buildDefaultOwnership());

    const workerEnv = makeSandboxEnv(sb, { APS_ROLE: 'draft-writer' });
    const deaiEnv = makeSandboxEnv(sb, { APS_ROLE: 'deai-checker' });
    const coordEnv = makeSandboxEnv(sb);

    // 1. Non-coordinator worker multi-boolean-flag decoy vectors (trailing `doctor`) across all 4 HOSTS
    const workerDecoyVectors = [
      {
        cmd: `node "${RUNTIME_CLI}" --json guide --all init-folders doctor --cwd "${ws}"`,
        re: /FORBIDDEN_WORKER_GUIDE_ACTION/,
      },
      {
        cmd: `node "${RUNTIME_CLI}" --asking-question 1 --json guide --dry-run --clear --with-retro --skip-doctor init-folders doctor --cwd "${ws}"`,
        re: /FORBIDDEN_WORKER_GUIDE_ACTION/,
      },
      {
        cmd: `node "${RUNTIME_CLI}" --json update --force upgrade doctor --cwd "${ws}"`,
        re: /FORBIDDEN_WORKER_SELF_UPDATE_ACTION/,
      },
      {
        cmd: `node "${RUNTIME_CLI}" --json update --ignore-snooze snooze doctor --commit abc1234`,
        re: /FORBIDDEN_WORKER_SELF_UPDATE_ACTION/,
      },
      {
        cmd: `node "${RUNTIME_CLI}" --json update --allow-same-session handoff-consume doctor --cwd "${ws}"`,
        re: /FORBIDDEN_WORKER_SELF_UPDATE_ACTION/,
      },
      {
        cmd: `node "${RUNTIME_CLI}" --json style --all delete doctor --id demo --cwd "${ws}"`,
        re: /Control-Plane TCB Guard/,
      },
      {
        cmd: `node "${RUNTIME_CLI}" --json style --overwrite --set-default create doctor --id demo`,
        re: /Control-Plane TCB Guard/,
      },
      {
        cmd: `node "${RUNTIME_CLI}" --json style --none select doctor --cwd "${ws}"`,
        re: /Control-Plane TCB Guard/,
      },
      {
        cmd: `node "${RUNTIME_CLI}" --json run --all stop doctor --cwd "${ws}"`,
        re: /Control-Plane TCB Guard/,
      },
      {
        cmd: `node "${RUNTIME_CLI}" --json retro --auto apply doctor --cwd "${ws}"`,
        re: /Control-Plane TCB Guard/,
      },
      {
        cmd: `node "${RUNTIME_CLI}" --json diagnose --all --global ack doctor --cwd "${ws}"`,
        re: /Control-Plane TCB Guard/,
      },
      {
        cmd: `node "${RUNTIME_CLI}" --json workspace-hooks --pin-node install doctor --cwd "${ws}"`,
        re: /Control-Plane TCB Guard/,
      },
      {
        cmd: `node "${RUNTIME_CLI}" --json snapshot --no-backup --backup-work doctor --cwd "${ws}"`,
        re: /Control-Plane TCB Guard/,
      },
      {
        cmd: `node "${RUNTIME_CLI}" --json ownership-audit --revert --revert-soft --strict doctor --cwd "${ws}" --before snap.json`,
        re: /Control-Plane TCB Guard/,
      },
    ];

    for (const { cmd, re } of workerDecoyVectors) {
      for (const host of HOSTS) {
        const dec = evaluateShellCommand({
          command: cmd,
          role: 'draft-writer',
          baseRole: 'draft-writer',
          identityKind: 'worker',
          cwd: ws,
          host,
          slug: SLUG,
          stateDir: workerEnv.SWARM_STATE_ROOT,
        });
        assert.equal(dec.allowed, false, `F-190-01 worker on ${host} must block: ${cmd}`);
        assert.match(dec.reason, re);
      }
    }

    // 2. Blind `deai-checker` multi-boolean-flag decoy vectors (trailing `role-gate`) across all 4 HOSTS
    const deaiDecoyVectors = [
      {
        cmd: `node "${RUNTIME_CLI}" --json guide --all intake role-gate --cwd "${ws}"`,
        re: /FORBIDDEN_WORKER_GUIDE_ACTION/,
      },
      {
        cmd: `node "${RUNTIME_CLI}" --json guide --asking-question next role-gate --cwd "${ws}" --stage intake`,
        re: /FORBIDDEN_WORKER_GUIDE_ACTION/,
      },
      {
        cmd: `node "${RUNTIME_CLI}" --json guide --all init-folders role-gate --cwd "${ws}"`,
        re: /FORBIDDEN_WORKER_GUIDE_ACTION/,
      },
      {
        cmd: `node "${RUNTIME_CLI}" --json update --force check role-gate --cwd "${ws}"`,
        re: /FORBIDDEN_WORKER_SELF_UPDATE_ACTION/,
      },
      {
        cmd: `node "${RUNTIME_CLI}" --json style --all delete role-gate --id demo --cwd "${ws}"`,
        re: /Invariant IV \(Blind De-AI Shell Guard\)/,
      },
      {
        cmd: `node "${RUNTIME_CLI}" --json run --all stop role-gate --cwd "${ws}"`,
        re: /Invariant IV \(Blind De-AI Shell Guard\)/,
      },
      {
        cmd: `node "${RUNTIME_CLI}" --json board --all read role-gate --cwd "${ws}"`,
        re: /must pass "--for deai-checker"/,
      },
    ];

    for (const { cmd, re } of deaiDecoyVectors) {
      for (const host of HOSTS) {
        for (const role of ['deai-checker', 'deai-checker-1']) {
          const dec = evaluateShellCommand({
            command: cmd,
            role,
            baseRole: 'deai-checker',
            identityKind: 'worker',
            cwd: ws,
            host,
            slug: SLUG,
            stateDir: deaiEnv.SWARM_STATE_ROOT,
          });
          assert.equal(dec.allowed, false, `F-190-01 ${role} on ${host} must block: ${cmd}`);
          assert.match(dec.reason, re);
        }
      }
    }

    // 3. End-to-end PreToolUse `runHook` blocking across Claude Code (Bash + PowerShell), Codex (Bash), Gemini CLI & active-run unregistered subagents
    const workerGuideDecoy = `node "${RUNTIME_CLI}" --json guide --all init-folders doctor --cwd "${ws}"`;
    const workerUpdateDecoy = `node "${RUNTIME_CLI}" --json update --force upgrade doctor --cwd "${ws}"`;
    const workerStyleDecoy = `node "${RUNTIME_CLI}" --json style --all delete doctor --id demo --cwd "${ws}"`;
    const workerRunDecoy = `node "${RUNTIME_CLI}" --json run --all stop doctor --cwd "${ws}"`;
    const deaiGuideDecoy = `node "${RUNTIME_CLI}" --json guide --all intake role-gate --cwd "${ws}"`;

    registerSessionRole({ sessionId: 'gem-f19001-w', role: 'draft-writer', host: 'gemini-cli', env: workerEnv });
    for (const badCmd of [workerGuideDecoy, workerUpdateDecoy, workerStyleDecoy, workerRunDecoy]) {
      for (const [host, payload] of [
        ['claude-code', { session_id: 'cc-f01-w1', cwd: ws, agent_type: 'aps-draft-writer', tool_name: 'Bash', tool_input: { command: badCmd } }],
        ['claude-code', { session_id: 'cc-f01-w2', cwd: ws, agent_type: 'aps-draft-writer', tool_name: 'PowerShell', tool_input: { command: badCmd } }],
        ['codex', { session_id: 'cx-f01-w1', cwd: ws, agent_id: 'w1', agent_type: 'aps-draft-writer', tool_name: 'Bash', tool_input: { command: badCmd } }],
        ['gemini-cli', { session_id: 'gem-f19001-w', cwd: ws, tool_name: 'run_shell_command', tool_input: { command: badCmd } }],
      ]) {
        const out = runHook({ host, event: 'pre-tool', payload, env: workerEnv });
        assert.match(out.stdout, /deny/, `${host} PreToolUse failed to deny worker decoy: ${badCmd}`);
      }
    }
    unregisterSessionRole({ sessionId: 'gem-f19001-w', env: workerEnv });

    registerSessionRole({ sessionId: 'gem-f19001-d', role: 'deai-checker', host: 'gemini-cli', env: deaiEnv });
    for (const [host, payload] of [
      ['claude-code', { session_id: 'cc-f01-d1', cwd: ws, agent_type: 'aps-deai-checker', tool_name: 'Bash', tool_input: { command: deaiGuideDecoy } }],
      ['claude-code', { session_id: 'cc-f01-d2', cwd: ws, agent_type: 'aps-deai-checker', tool_name: 'PowerShell', tool_input: { command: deaiGuideDecoy } }],
      ['codex', { session_id: 'cx-f01-d1', cwd: ws, agent_id: 'd1', agent_type: 'aps-deai-checker', tool_name: 'Bash', tool_input: { command: deaiGuideDecoy } }],
      ['gemini-cli', { session_id: 'gem-f19001-d', cwd: ws, tool_name: 'run_shell_command', tool_input: { command: deaiGuideDecoy } }],
    ]) {
      const out = runHook({ host, event: 'pre-tool', payload, env: deaiEnv });
      assert.match(out.stdout, /deny/);
      assert.match(out.stdout, /FORBIDDEN_WORKER_GUIDE_ACTION/);
    }
    unregisterSessionRole({ sessionId: 'gem-f19001-d', env: deaiEnv });

    startRun({ cwd: ws, host: 'claude-code', mode: 'A' });
    try {
      for (const badCmd of [workerGuideDecoy, workerUpdateDecoy, workerStyleDecoy, workerRunDecoy]) {
        for (const host of ['claude-code', 'codex']) {
          const unregOut = runHook({
            host,
            event: 'pre-tool',
            payload: { session_id: `unreg-${host}`, cwd: ws, agent_id: 'sub-unknown', tool_name: 'Bash', tool_input: { command: badCmd } },
            env: coordEnv,
          });
          assert.match(unregOut.stdout, /deny/, `Active-run unregistered subagent on ${host} must block: ${badCmd}`);
        }
      }
    } finally {
      stopRun({ cwd: ws });
    }

    // 4. Positive parity: legitimate multi-boolean read-only commands stay allowed
    assert.equal(
      evaluateShellCommand({
        command: `node "${RUNTIME_CLI}" --json --asking-question guide next --cwd "${ws}" --stage intake`,
        role: 'draft-writer',
        baseRole: 'draft-writer',
        identityKind: 'worker',
        cwd: ws,
        host: 'claude-code',
        slug: SLUG,
        stateDir: workerEnv.SWARM_STATE_ROOT,
      }).allowed,
      true
    );
    assert.equal(
      evaluateShellCommand({
        command: `node "${RUNTIME_CLI}" --json board read --for deai-checker --cwd "${ws}"`,
        role: 'deai-checker',
        baseRole: 'deai-checker',
        identityKind: 'worker',
        cwd: ws,
        host: 'claude-code',
        slug: SLUG,
        stateDir: deaiEnv.SWARM_STATE_ROOT,
      }).allowed,
      true
    );
  });

  test('F-190-02 regression: Win32 trailing-space and trailing-dot reserved device segments ("CON ", "NUL \\\\sub", "AUX .txt") return exit 2 UNSAFE_CWD_PATH', () => {
    const sb = allocTmp('v190-f19002-');
    const env = makeSandboxEnv(sb, { PATH: '', Path: '' });

    const trailingDeviceVectors = [
      `${sb}\\CON `,
      `${sb}\\NUL \\sub`,
      `${sb}\\AUX .txt`,
      `${sb}\\NUL .txt`,
      `${sb}\\PRN...`,
      `${sb}\\COM1 .log `,
      `${sb}\\LPT9..`,
    ];

    for (const devCwd of trailingDeviceVectors) {
      assert.equal(hasReservedWindowsDeviceSegment(devCwd), true, `hasReservedWindowsDeviceSegment must detect: ${JSON.stringify(devCwd)}`);
      assert.throws(
        () => validateSafeCwdSyntax(devCwd, 'guide'),
        (e) => e instanceof WorkflowGuideError && e.code === 'UNSAFE_CWD_PATH' && e.exitCode === 2,
        `validateSafeCwdSyntax must reject ${JSON.stringify(devCwd)} with exit 2 UNSAFE_CWD_PATH`
      );
      for (const args of [
        ['guide', 'intake', '--cwd', devCwd, '--json'],
        ['guide', 'next', '--cwd', devCwd, '--stage', 'intake', '--json'],
        ['guide', 'init-folders', '--cwd', devCwd, '--json'],
      ]) {
        const res = runRuntimeCliInProc(args, { env });
        assert.equal(res.status, 2, `Expected exit 2 for ${JSON.stringify(devCwd)} on ${args[1]}`);
        assert.equal(res.json?.ok, false);
        assert.equal(res.json?.code, 'UNSAFE_CWD_PATH');
      }
    }

    for (const subVec of [`${sb}\\CON `, `${sb}\\NUL \\sub`, `${sb}\\AUX .txt`]) {
      const childRes = runRuntimeCliChild(['guide', 'intake', '--cwd', subVec, '--json'], { env });
      assert.equal(childRes.status, 2);
      assert.equal(childRes.json?.code, 'UNSAFE_CWD_PATH');
    }

    // Benign names that merely share prefixes or contain dots must NOT trigger false positives
    for (const safePath of [
      path.join(sb, 'CONSOLE'),
      path.join(sb, 'CONFIG.json'),
      path.join(sb, 'NULL.txt'),
      path.join(sb, 'COM10'),
      path.join(sb, 'v1.9.0-paper'),
    ]) {
      assert.equal(hasReservedWindowsDeviceSegment(safePath), false, `False positive on safe path: ${safePath}`);
    }
  });
});

// =============================================================================================
// Section 4. AC-190-16 .. AC-190-24: 4-Host Prefix Routing, 7-Node `<=6`-Line Cards, Zero Jargon & Clean-Room Deliverables
// =============================================================================================

describe('AC-190-16 .. AC-190-24: 4-Host Wakeup Routing, 7-Node `<=6`-Line Cards, Zero Jargon & Clean-Room Deliverables', () => {
  test('AC-190-16 [guide_next_host_routing x happy, nil_or_empty, error_or_invalid]: 4-host wakeup prefix precision & 5-tier auto-detection', () => {
    const sb = allocTmp('v190-host-routing-');
    const ws = path.join(sb, 'ws');
    fs.mkdirSync(ws, { recursive: true });
    const baseEnv = makeSandboxEnv(sb);

    // 1. Explicit `--host` (including aliases) + 0 foreign host prefix leakage (`happy`)
    const expectedPrefixes = {
      antigravity: '/swarm 启动 accept-paper-swarm',
      codex: '$accept-paper-swarm',
      'claude-code': '/accept-paper-swarm:start',
      'gemini-cli': '/accept-paper-swarm',
    };
    assert.deepEqual(HOST_WAKEUP_PREFIXES, expectedPrefixes);

    for (const [alias, canonical] of [
      ['antigravity', 'antigravity'],
      ['agy', 'antigravity'],
      ['codex', 'codex'],
      ['codex-cli', 'codex'],
      ['gpt', 'codex'],
      ['claude-code', 'claude-code'],
      ['claude', 'claude-code'],
      ['gemini-cli', 'gemini-cli'],
      ['gemini', 'gemini-cli'],
    ]) {
      const card = renderGuideNext({ cwd: ws, stage: 'intake', mode: 'A', host: alias, env: baseEnv });
      assert.equal(card.host, canonical);
      assert.equal(card.wakeupPrefix, expectedPrefixes[canonical]);
      assert.ok(card.markdown.includes(expectedPrefixes[canonical]));
      if (canonical === 'gemini-cli') {
        assert.equal(card.markdown.includes('/accept-paper-swarm:start'), false, 'gemini-cli must NOT leak claude-code :start suffix');
      }
      if (canonical !== 'antigravity') assert.equal(card.markdown.includes('/swarm 启动'), false);
      if (canonical !== 'codex') assert.equal(card.markdown.includes('$accept-paper-swarm'), false);
      if (canonical !== 'claude-code') assert.equal(card.markdown.includes('/accept-paper-swarm:start'), false);
    }

    // 2. 5-tier priority auto-detection when `--host` is omitted (`nil_or_empty`)
    const fakePluginPlain = path.join(sb, 'plugin-plain');
    fs.mkdirSync(fakePluginPlain, { recursive: true });
    const fakePluginBundle = path.join(sb, 'plugin-bundle-gemini');
    writeRel(fakePluginBundle, 'aps-bundle.json', { slug: SLUG, host: 'gemini-cli', version: '1.9.0' });

    // Tier 5: default 'antigravity'
    assert.equal(resolveGuideHost({ cwd: ws, env: baseEnv, pluginDir: fakePluginPlain }), 'antigravity');

    // Tier 4: active-run.json
    startRun({ cwd: ws, host: 'codex', mode: 'E' });
    assert.equal(resolveGuideHost({ cwd: ws, env: baseEnv, pluginDir: fakePluginPlain }), 'codex');

    // Tier 3: aps-bundle.json overrides active-run.json
    assert.equal(resolveGuideHost({ cwd: ws, env: baseEnv, pluginDir: fakePluginBundle }), 'gemini-cli');

    // Tier 2: Host-characteristic environment variables override aps-bundle.json
    assert.equal(
      resolveGuideHost({ cwd: ws, env: { ...baseEnv, CLAUDE_PROJECT_DIR: ws }, pluginDir: fakePluginBundle }),
      'claude-code'
    );
    assert.equal(
      resolveGuideHost({ cwd: ws, env: { ...baseEnv, CODEX_THREAD_ID: 'th-1' }, pluginDir: fakePluginBundle }),
      'codex'
    );
    assert.equal(
      resolveGuideHost({ cwd: ws, env: { ...baseEnv, GEMINI_CLI: '1' }, pluginDir: fakePluginPlain }),
      'gemini-cli'
    );
    assert.equal(
      resolveGuideHost({ cwd: ws, env: { ...baseEnv, ANTIGRAVITY_CONVERSATION_ID: 'c-1' }, pluginDir: fakePluginBundle }),
      'antigravity'
    );

    // Tier 1: APS_HOST overrides host env vars; explicit `host` overrides APS_HOST
    assert.equal(
      resolveGuideHost({ cwd: ws, env: { ...baseEnv, APS_HOST: 'codex', CLAUDE_PROJECT_DIR: ws }, pluginDir: fakePluginBundle }),
      'codex'
    );
    assert.equal(
      resolveGuideHost({ host: 'gemini-cli', cwd: ws, env: { ...baseEnv, APS_HOST: 'codex' }, pluginDir: fakePluginBundle }),
      'gemini-cli'
    );
    stopRun({ cwd: ws });

    // 3. Invalid `--host` and invalid `--stage` -> exit 2 (`error_or_invalid`)
    const badHost = runRuntimeCliInProc(['guide', 'next', '--cwd', ws, '--stage', 'intake', '--host', 'cursor-unknown', '--json'], { env: baseEnv });
    assert.equal(badHost.status, 2);
    assert.equal(badHost.json?.code, 'INVALID_HOST');

    const badStage = runRuntimeCliInProc(['guide', 'next', '--cwd', ws, '--stage', 'unknown-phase', '--json'], { env: baseEnv });
    assert.equal(badStage.status, 2);
    assert.equal(badStage.json?.code, 'INVALID_GUIDE_STAGE');
  });

  test('AC-190-17 .. AC-190-21 [guide_next_7node_lifecycle x all 4 cells]: All 7 nodes, Overleaf Mode D re-audit warnings, counts fallback, error counts & --asking-question suppression', () => {
    const sb = allocTmp('v190-7nodes-');
    const ws = path.join(sb, 'ws');
    fs.mkdirSync(ws, { recursive: true });
    const env = makeSandboxEnv(sb);

    // Node ①: `--stage intake` across Modes A..E
    const n1A = renderGuideNext({ cwd: ws, stage: 'intake', mode: 'A', host: 'antigravity', env });
    assert.equal(n1A.nodeId, 'NODE_1_INTAKE');
    assert.match(n1A.markdown, /src\//);
    assert.match(n1A.markdown, /results\//);
    assert.match(n1A.markdown, /inputs\/exemplars\//);
    assert.match(n1A.markdown, /inputs\/template\//);
    assert.match(n1A.markdown, /\/swarm 启动 accept-paper-swarm 模式 A/);

    const n1E = renderGuideNext({ cwd: ws, stage: 'intake', mode: 'E', host: 'codex', env });
    assert.equal(n1E.nodeId, 'NODE_1_INTAKE');
    assert.match(n1E.markdown, /inputs\/my-paper\//);
    assert.match(n1E.markdown, /inputs\/notes\/review-comments\.md/);
    assert.match(n1E.markdown, /\$accept-paper-swarm 模式 E/);

    // Node ②: `--stage in-progress` (with absent state.json fallback AND with STAGE_2_DRAFTING natural Chinese mapping)
    const beforeInProg = snapshotTreeWithMtime(ws);
    const n2Fallback = renderGuideNext({ cwd: ws, stage: 'in-progress', mode: 'A', host: 'claude-code', env });
    assert.deepEqual(snapshotTreeWithMtime(ws), beforeInProg, 'guide next must write 0 bytes');
    assert.equal(n2Fallback.nodeId, 'NODE_2_IN_PROGRESS');
    assert.match(n2Fallback.markdown, /个人风格账本/);

    writeRel(ws, 'work/blackboard/state.json', { phase: 'STAGE_2_DRAFTING', mode: 'E' });
    const n2Drafting = renderGuideNext({ cwd: ws, stage: 'in-progress', mode: 'auto', host: 'claude-code', env });
    assert.equal(n2Drafting.mode, 'E', 'mode=auto should infer active mode from state.json');
    assert.doesNotMatch(n2Drafting.markdown, /STAGE_2_DRAFTING/, 'Raw internal phase enum must NEVER leak into user card');
    assert.match(n2Drafting.markdown, /并行撰写各章节初稿/);

    // Coexistence / Suppression (`forbidden_or_coexistence`): `--asking-question` returns 0 lines & empty stdout
    const suppressed = renderGuideNext({ cwd: ws, stage: 'in-progress', mode: 'A', askingQuestion: true, env });
    assert.equal(suppressed.suppressed, true);
    assert.equal(suppressed.nodeId, 'SUPPRESSED');
    assert.equal(suppressed.lineCount, 0);
    assert.equal(suppressed.markdown, '');

    const cliSuppressed = runRuntimeCliInProc(['guide', 'next', '--cwd', ws, '--stage', 'intake', '--asking-question'], { env });
    assert.equal(cliSuppressed.status, 0);
    assert.equal(cliSuppressed.stdout, '', 'Text CLI output must be 0 bytes when --asking-question is passed');

    // Node ③: Mode B completed -> recommends Mode C (writing-standards) or Mode A (full paper) (AC-190-18)
    const n3B = renderGuideNext({ cwd: ws, stage: 'completed', mode: 'B', host: 'gemini-cli', env });
    assert.equal(n3B.nodeId, 'NODE_3_COMPLETED_B');
    assert.match(n3B.markdown, /deliverables\/pdf-markdown\//);
    assert.match(n3B.markdown, /\/accept-paper-swarm 模式 C/);
    assert.match(n3B.markdown, /\/accept-paper-swarm 模式 A/);

    // Node ④: Mode C completed -> cross-project `inputs/writing-standards/` + hot-start Mode A skipping PDF re-read (AC-190-18)
    const n4C = renderGuideNext({ cwd: ws, stage: 'completed', mode: 'C', host: 'claude-code', env });
    assert.equal(n4C.nodeId, 'NODE_4_COMPLETED_C');
    assert.match(n4C.markdown, /deliverables\/writing-standards\//);
    assert.match(n4C.markdown, /inputs\/writing-standards\//);
    assert.match(n4C.markdown, /跳过重读 PDF/);
    assert.match(n4C.markdown, /\/accept-paper-swarm:start 模式 A/);

    // Node ⑤: Mode A completed -> `\authorcheck` count + Overleaf/local hand-edited citations Mode D re-audit warning + Mode E (AC-190-19)
    const n5A = renderGuideNext({ cwd: ws, stage: 'completed', mode: 'A', host: 'antigravity', pendingChecks: 3, env });
    assert.equal(n5A.nodeId, 'NODE_5_COMPLETED_A');
    assert.equal(n5A.pendingChecks, 3);
    assert.match(n5A.markdown, /3 处.*\\authorcheck/);
    assert.match(n5A.markdown, /Overleaf/);
    assert.match(n5A.markdown, /手工增删了引文|改动了引用句/);
    assert.match(n5A.markdown, /模式 D/);
    assert.match(n5A.markdown, /模式 E/);

    const n5AClean = renderGuideNext({ cwd: ws, stage: 'completed', mode: 'A', host: 'antigravity', pendingChecks: 0, env });
    assert.match(n5AClean.markdown, /当前已全部清零/);

    // Node ⑥: Mode D completed -> dynamic split by `--bib-issues > 0` (Mode E normal) vs `0` (ready to submit) (AC-190-20)
    const n6Issues = renderGuideNext({ cwd: ws, stage: 'completed', mode: 'D', host: 'codex', bibIssues: 2, env });
    assert.equal(n6Issues.nodeId, 'NODE_6A_COMPLETED_D_ISSUES');
    assert.equal(n6Issues.bibIssues, 2);
    assert.match(n6Issues.markdown, /2 处/);
    assert.match(n6Issues.markdown, /不擅改你的论文正文/);
    assert.match(n6Issues.markdown, /\$accept-paper-swarm 模式 E（normal 自修模式）/);

    const n6Clean = renderGuideNext({ cwd: ws, stage: 'completed', mode: 'D', host: 'codex', bibIssues: 0, env });
    assert.equal(n6Clean.nodeId, 'NODE_6B_COMPLETED_D_CLEAN');
    assert.equal(n6Clean.bibIssues, 0);
    assert.match(n6Clean.markdown, /\.bib\.bak/);
    assert.match(n6Clean.markdown, /放心投稿/);

    // Node ⑦: Mode E completed -> `\authorcheck` + Overleaf hand-edited citation Mode D re-audit + Round 2 Mode E (AC-190-21)
    const n7E = renderGuideNext({ cwd: ws, stage: 'completed', mode: 'E', host: 'gemini-cli', pendingChecks: 1, env });
    assert.equal(n7E.nodeId, 'NODE_7_COMPLETED_E');
    assert.equal(n7E.pendingChecks, 1);
    assert.match(n7E.markdown, /1 处.*\\authorcheck/);
    assert.match(n7E.markdown, /Overleaf/);
    assert.match(n7E.markdown, /模式 D/);
    assert.match(n7E.markdown, /二审（Round 2）/);
    assert.match(n7E.markdown, /模式 E/);

    // Read-only fallback detection (`nil_or_empty`) when `--pending-checks` & `--bib-issues` are omitted
    writeRel(
      ws,
      'deliverables/my-clean-paper/main.tex',
      '\\newcommand{\\authorcheck}[1]{#1}\n% \\authorcheck{commented out}\nGrant \\authorcheck{TBD-1} and \\authorcheck{TBD-2}.\n'
    );
    const autoPending = renderGuideNext({ cwd: ws, stage: 'completed', mode: 'A', host: 'antigravity', env });
    assert.equal(autoPending.pendingChecks, 2, 'Should count real \\authorcheck{} occurrences while ignoring macro defs & % comments');

    writeRel(
      ws,
      'work/04-literature/audit/FINAL_verification_report.md',
      '# Report\n- key1: RETRACTED paper found\n- key2: CITATION_MISMATCH in Section 2\n'
    );
    const autoBib = renderGuideNext({ cwd: ws, stage: 'completed', mode: 'D', host: 'antigravity', env });
    assert.equal(autoBib.bibIssues, 2);
    assert.equal(autoBib.nodeId, 'NODE_6A_COMPLETED_D_ISSUES');

    // Invalid negative / non-integer counts (`error_or_invalid`) -> exit 2
    for (const badArgs of [
      ['guide', 'next', '--cwd', ws, '--stage', 'completed', '--mode', 'A', '--pending-checks', '-1', '--json'],
      ['guide', 'next', '--cwd', ws, '--stage', 'completed', '--mode', 'A', '--pending-checks', '1.5', '--json'],
      ['guide', 'next', '--cwd', ws, '--stage', 'completed', '--mode', 'D', '--bib-issues', '-3', '--json'],
      ['guide', 'next', '--cwd', ws, '--stage', 'completed', '--mode', 'D', '--bib-issues', 'abc', '--json'],
    ]) {
      const badRes = runRuntimeCliInProc(badArgs, { env });
      assert.equal(badRes.status, 2, `Expected exit 2 for ${badArgs.join(' ')}`);
    }
    assert.throws(
      () => renderGuideNext({ cwd: ws, stage: 'completed', mode: 'A', pendingChecks: -5, env }),
      (e) => e instanceof WorkflowGuideError && e.code === 'INVALID_GUIDE_COUNT' && e.exitCode === 2
    );
  });

  test('AC-190-22 & AC-190-23 [guide_card_budget_and_cleanroom x happy & error_or_invalid]: All 32+ host x business-state combos satisfy 2 <= lineCount <= 6 & 0 banned jargon', () => {
    const sb = allocTmp('v190-32matrix-');
    const ws = path.join(sb, 'ws');
    fs.mkdirSync(ws, { recursive: true });
    const env = makeSandboxEnv(sb);

    // Primary 8 business states x 4 hosts = 32 combinations (+ Modes B..E intake variants = 48 total checked!)
    const eightCoreStates = [
      { label: 'Node 1 (intake)', opts: { stage: 'intake', mode: 'A' }, expectedNode: 'NODE_1_INTAKE' },
      { label: 'Node 2 (in-progress)', opts: { stage: 'in-progress', mode: 'A' }, expectedNode: 'NODE_2_IN_PROGRESS' },
      { label: 'Node 3 (completed B)', opts: { stage: 'completed', mode: 'B' }, expectedNode: 'NODE_3_COMPLETED_B' },
      { label: 'Node 4 (completed C)', opts: { stage: 'completed', mode: 'C' }, expectedNode: 'NODE_4_COMPLETED_C' },
      { label: 'Node 5 (completed A)', opts: { stage: 'completed', mode: 'A', pendingChecks: 2 }, expectedNode: 'NODE_5_COMPLETED_A' },
      { label: 'Node 6A (completed D issues>0)', opts: { stage: 'completed', mode: 'D', bibIssues: 3 }, expectedNode: 'NODE_6A_COMPLETED_D_ISSUES' },
      { label: 'Node 6B (completed D clean)', opts: { stage: 'completed', mode: 'D', bibIssues: 0 }, expectedNode: 'NODE_6B_COMPLETED_D_CLEAN' },
      { label: 'Node 7 (completed E)', opts: { stage: 'completed', mode: 'E', pendingChecks: 1 }, expectedNode: 'NODE_7_COMPLETED_E' },
    ];

    let comboCount = 0;
    for (const host of HOSTS) {
      for (const st of eightCoreStates) {
        comboCount++;
        const card = renderGuideNext({ cwd: ws, host, env, ...st.opts });
        assert.equal(card.suppressed, false);
        assert.equal(card.nodeId, st.expectedNode);
        const actualLines = card.markdown.trimEnd().split('\n');
        assert.equal(card.lineCount, actualLines.length);
        assert.ok(
          card.lineCount >= 2 && card.lineCount <= GUIDE_CARD_MAX_LINES,
          `${host} x ${st.label}: lineCount=${card.lineCount} violated 2..6 cap!\n${card.markdown}`
        );
        assert.equal(actualLines.some((l) => l.trim() === ''), false, `${host} x ${st.label}: card must not waste lines on blank lines`);
        assert.deepEqual(
          findBannedUserJargon(card.markdown),
          [],
          `${host} x ${st.label} leaked banned jargon: ${findBannedUserJargon(card.markdown).join(', ')}`
        );
      }

      // Also verify Node 1 intake variants for Modes B, C, D, E on every host
      for (const m of ['B', 'C', 'D', 'E']) {
        const intakeM = renderGuideNext({ cwd: ws, stage: 'intake', mode: m, host, env });
        assert.ok(intakeM.lineCount >= 2 && intakeM.lineCount <= 6);
        assert.deepEqual(findBannedUserJargon(intakeM.markdown), []);
      }
    }
    assert.equal(comboCount, 32, 'Must verify all 8 core business states x 4 hosts = 32 combinations');

    // Verify `findBannedUserJargon` catches every single banned token (`error_or_invalid`) while allowing legitimate author entities
    assert.ok(BANNED_USER_FACING_JARGON.length >= 24);
    for (const banned of BANNED_USER_FACING_JARGON) {
      assert.ok(
        findBannedUserJargon(`请检查 ${banned} 文件`).includes(banned),
        `findBannedUserJargon failed to detect "${banned}"`
      );
      assert.ok(
        findBannedUserJargon(`小写混淆 ${banned.toUpperCase()} 测试`).includes(banned),
        `findBannedUserJargon must be case-insensitive for "${banned}"`
      );
    }
    assert.deepEqual(
      findBannedUserJargon('请在 deliverables/ 终稿 .tex 中搜索 \\authorcheck 替换占位，必要时对照 FINAL_verification_report.md 检查 .bib。'),
      []
    );
  });

  test('AC-190-24 [guide_card_budget_and_cleanroom x nil_or_empty & forbidden_or_coexistence]: deliverables/ 100% clean-room conservation & SKILL.md Step 0.1 + 7-node protocol', () => {
    const sb = allocTmp('v190-cleanroom-');
    const env = makeSandboxEnv(sb);

    // 1. Workspace without deliverables/ stays without deliverables/ after intake + init-folders + next (`nil_or_empty`)
    const wsNoDeliv = path.join(sb, 'ws-no-deliv');
    fs.mkdirSync(wsNoDeliv, { recursive: true });
    runGuideIntake({ cwd: wsNoDeliv, mode: 'auto', env });
    initGuideFolders({ cwd: wsNoDeliv, mode: 'A' });
    for (const stage of GUIDE_STAGES) {
      renderGuideNext({ cwd: wsNoDeliv, stage, mode: 'A', host: 'antigravity', env });
    }
    assert.equal(fs.existsSync(path.join(wsNoDeliv, 'deliverables')), false, 'deliverables/ must NOT be created by guide commands');

    // 2. Populated deliverables/ + real `stage-deliverable --mode writing-standards` remains 100% free of guide clutter (`forbidden_or_coexistence`)
    const wsWithDeliv = path.join(sb, 'ws-with-deliv');
    writeRel(wsWithDeliv, 'work/02-style/output/writing-standard.md', '# Writing Standard\n');
    writeRel(wsWithDeliv, 'work/02-style/output/sections/std-01-intro.md', '# Intro Standard\n');
    writeRel(wsWithDeliv, 'work/02-style/output/sections/std-cross-check.md', '# Cross Check\n');
    writeRel(wsWithDeliv, 'work/02-style/output/std-cross-check.md', '# Cross Check\n');
    writeRel(wsWithDeliv, 'work/02-style/output/domain-terminology.md', '# Terminology\n');
    writeRel(wsWithDeliv, 'work/02-style/output/terminology-glossary.json', { terms: [] });
    writeRel(wsWithDeliv, 'work/02-style/output/quarantine-blacklist.json', { banned: [] });
    writeRel(wsWithDeliv, 'work/02-style/output/venue-profile.json', { venue: 'NeurIPS' });
    writeRel(wsWithDeliv, 'work/02-style/output/style-manifest.json', { chapters: 1 });

    initGuideFolders({ cwd: wsWithDeliv, mode: 'C' });
    const stageRes = spawnSync(
      process.execPath,
      [PAPER_CLI, 'stage-deliverable', '--cwd', wsWithDeliv, '--mode', 'writing-standards'],
      { cwd: wsWithDeliv, encoding: 'utf8', windowsHide: true, env }
    );
    assert.equal(stageRes.status, 0, stageRes.stderr || stageRes.stdout);

    const delivDir = path.join(wsWithDeliv, 'deliverables');
    assert.equal(fs.existsSync(delivDir), true);
    const delivSnapBefore = snapshotTreeWithMtime(delivDir);

    // Run full lifecycle of guide commands over workspace with populated deliverables/
    runRuntimeCliInProc(['guide', 'intake', '--cwd', wsWithDeliv, '--mode', 'auto', '--json'], { env });
    runRuntimeCliInProc(['guide', 'init-folders', '--cwd', wsWithDeliv, '--mode', 'A', '--json'], { env });
    for (const [stage, mode] of [
      ['intake', 'A'],
      ['in-progress', 'A'],
      ['completed', 'B'],
      ['completed', 'C'],
      ['completed', 'A'],
      ['completed', 'D'],
      ['completed', 'E'],
    ]) {
      runRuntimeCliInProc(['guide', 'next', '--cwd', wsWithDeliv, '--stage', stage, '--mode', mode], { env });
    }

    const delivSnapAfter = snapshotTreeWithMtime(delivDir);
    assert.deepEqual(delivSnapAfter, delivSnapBefore, 'AC-190-24: deliverables/ must stay 100% byte-identical across all guide commands');
    assert.equal(
      delivSnapAfter.entries.some((e) => e.rel.includes(GUIDE_README_FILENAME) || /guide|intake|RETRO_CARD|SWARM_BUG/i.test(e.rel)),
      false,
      'deliverables/ must contain 0 guide README, retro, or diagnostic clutter files'
    );

    // 3. Coordinator SKILL.md (source & all 3 compiled host skills) documents Step 0.0 -> Step 0.1 -> init/style & 7-node guide next
    const rawSkill = readRepoText('plugin/skills/accept-paper-swarm/SKILL.md');
    for (const surface of [
      rawSkill,
      rewriteSkillForHost(rawSkill, 'claude-code'),
      rewriteSkillForHost(rawSkill, 'codex'),
      rewriteSkillForHost(rawSkill, 'gemini-cli'),
    ]) {
      const step0Idx = surface.indexOf('### 3.0');
      const updateIdx = surface.indexOf('[accept-paper-swarm update available]', step0Idx);
      const intakeIdx = surface.indexOf('guide intake', step0Idx);
      const initFoldersIdx = surface.indexOf('guide init-folders', intakeIdx);
      const guideNextIdx = surface.indexOf('guide next', initFoldersIdx);
      const modeBIdx = surface.indexOf('### 3.1', step0Idx);
      const modeAIdx = surface.indexOf('## 四、', step0Idx);

      assert.ok(step0Idx > 0, 'Missing ### 3.0 section');
      assert.ok(intakeIdx > updateIdx, 'Step 0.1 guide intake must immediately follow Step 0.0 update check');
      assert.ok(initFoldersIdx > intakeIdx, 'Option A guide init-folders must be documented in Step 0.1');
      assert.ok(guideNextIdx > initFoldersIdx, 'Turn-end guide next navigation card rule must be documented in §3.0');
      assert.ok(guideNextIdx < modeBIdx && modeBIdx < modeAIdx, 'Step 0.1 & guide next protocol must precede Mode B (### 3.1) and Mode A (## 四、)');
    }
  });
});

// =============================================================================================
// Section 6. AC-190-25 .. AC-190-28: Single Latest Version Guarantee (Disk Host Radar, Cache Pruning & Self-Upgrade Closure)
// =============================================================================================

const INSTALL_SCRIPT = path.join(REPO_ROOT, 'scripts', 'install.mjs');

function execGitFixture(args, cwd) {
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

function createV190BareUpgradeRepo(baseDir) {
  const bareDir = path.join(baseDir, 'remote-v190.git');
  const seedDir = path.join(baseDir, 'seed-v190');
  fs.mkdirSync(bareDir, { recursive: true });
  fs.mkdirSync(seedDir, { recursive: true });
  execGitFixture(['init', '--bare'], bareDir);
  execGitFixture(['symbolic-ref', 'HEAD', 'refs/heads/main'], bareDir);

  for (const rel of ['plugin', 'scripts', 'hosts', 'orchestrator', 'examples']) {
    fs.cpSync(path.join(REPO_ROOT, rel), path.join(seedDir, rel), { recursive: true });
  }
  for (const f of ['package.json', '.gitignore', '.gitattributes', 'LICENSE']) {
    if (fs.existsSync(path.join(REPO_ROOT, f))) {
      fs.copyFileSync(path.join(REPO_ROOT, f), path.join(seedDir, f));
    }
  }
  fs.appendFileSync(path.join(seedDir, '.gitattributes'), '\n*.sty binary\n*.tex text eol=lf\n', 'utf8');

  execGitFixture(['init'], seedDir);
  execGitFixture(['config', 'core.autocrlf', 'false'], seedDir);
  execGitFixture(['checkout', '-b', 'main'], seedDir);
  execGitFixture(['remote', 'add', 'origin', bareDir], seedDir);
  execGitFixture(['add', '.'], seedDir);
  execGitFixture(['commit', '-m', 'v1.9.0 latest single-version guarantee snapshot'], seedDir);
  const headSha = execGitFixture(['rev-parse', 'HEAD'], seedDir);
  execGitFixture(['push', 'origin', 'HEAD:refs/heads/main'], seedDir);
  return { bareDir, seedDir, headSha };
}

describe('AC-190-25 .. AC-190-28: Single Latest Version Guarantee (discoverInstalledHostsOnDisk, Cache Pruning & Legacy Upgrade Closure)', () => {
  test('AC-190-25: 0 §14 edits on validate-plugin.mjs ceilings/allowlists, hook line ceilings (<=1450/1615/1720), R3 allowlist & 3-host dist SHA-256 parity', () => {
    assert.equal(validatePluginMod.HOOK_MODULE_LINE_CEILINGS['lib-self-update.mjs'], 1450);
    assert.equal(validatePluginMod.HOOK_MODULE_LINE_CEILINGS['lib-swarm-diagnostics.mjs'], 1620);
    assert.equal(validatePluginMod.HOOK_MODULE_LINE_CEILINGS['aps-runtime-cli.mjs'], 1720);
    assert.deepEqual(
      Object.keys(validatePluginMod.NEW_MODULE_DEPENDENCY_ALLOWLIST).sort(),
      [
        'lib-retro-audit.mjs',
        'lib-self-update.mjs',
        'lib-style-profiles.mjs',
        'lib-swarm-diagnostics.mjs',
        'lib-workflow-guide.mjs',
        'pre-prompt-update.mjs',
      ]
    );
    const vpDiff = spawnSync('git', ['diff', 'HEAD', '--', 'scripts/validate-plugin.mjs'], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
      windowsHide: true,
    });
    if (vpDiff.status === 0 && vpDiff.stdout.trim()) {
      const addedOrRemoved = vpDiff.stdout
        .split(/\r?\n/)
        .filter((l) => (l.startsWith('+') || l.startsWith('-')) && !l.startsWith('+++') && !l.startsWith('---'));
      assert.equal(
        addedOrRemoved.some((l) => /lib-self-update|lib-swarm-diagnostics|aps-runtime-cli/.test(l)),
        false,
        'AC-190-25 VIOLATION: §14 must make 0 modifications to lib-self-update / lib-swarm-diagnostics / aps-runtime-cli ceilings or allowlists in validate-plugin.mjs'
      );
    }

    const suSrc = readRepoText('plugin/hooks/lib-self-update.mjs');
    const sdSrc = readRepoText('plugin/hooks/lib-swarm-diagnostics.mjs');
    const rtSrc = readRepoText('plugin/hooks/aps-runtime-cli.mjs');

    const suLines = suSrc.split(/\r?\n/).length;
    const sdLines = sdSrc.split(/\r?\n/).length;
    const rtLines = rtSrc.split(/\r?\n/).length;

    assert.ok(suLines <= 1450 && suLines <= 1420, `lib-self-update.mjs line count ${suLines} exceeded 1420/1450 ceiling`);
    assert.ok(sdLines <= 1615 && sdLines <= 1620, `lib-swarm-diagnostics.mjs line count ${sdLines} exceeded 1615/1620 ceiling`);
    assert.ok(rtLines <= 1712 && rtLines <= 1720, `aps-runtime-cli.mjs line count ${rtLines} exceeded 1712/1720 ceiling`);
    assert.equal(sdSrc.includes('lib-self-update.mjs'), false, 'lib-swarm-diagnostics.mjs must NEVER import lib-self-update.mjs');

    assert.deepEqual(
      [...validatePluginMod.NEW_MODULE_DEPENDENCY_ALLOWLIST['lib-self-update.mjs']].sort(),
      ['core/host-profile.mjs', 'lib-swarm-scope.mjs']
    );
    assert.deepEqual(
      [...validatePluginMod.NEW_MODULE_DEPENDENCY_ALLOWLIST['lib-swarm-diagnostics.mjs']].sort(),
      ['core/host-profile.mjs', 'lib-swarm-scope.mjs']
    );

    const valRes = validatePluginMod.validatePlugin(PLUGIN_DIR);
    assert.equal(valRes.ok, true, valRes.errors.join('; '));

    const distRoot = path.join(REPO_ROOT, 'dist');
    const distVal = validateTargets({ out: distRoot });
    assert.equal(distVal.ok, true, distVal.errors.join('; '));

    for (const hookFile of ['lib-self-update.mjs', 'lib-swarm-diagnostics.mjs', 'aps-runtime-cli.mjs']) {
      const srcSha = sha256File(path.join(HOOKS_DIR, hookFile));
      for (const host of BUILDABLE_HOSTS) {
        const distHook = path.join(distRoot, host, SLUG, 'hooks', hookFile);
        assert.equal(fs.existsSync(distHook), true, `${host} dist missing hooks/${hookFile}`);
        assert.equal(sha256File(distHook), srcSha, `${host} dist hooks/${hookFile} SHA-256 mismatch`);
      }
    }
  });

  test('AC-190-26: discoverInstalledHostsOnDisk <5ms 4-host probe, multiVersionCache, user-vs-project scope filter, symlink skip & semi-isolated 0 real-HOME scan', () => {
    const sb = allocTmp('v190-ac26-radar-');
    const fakeHome = path.join(sb, 'user-home');
    const apsHome = path.join(sb, 'aps-home');
    fs.mkdirSync(fakeHome, { recursive: true });
    fs.mkdirSync(apsHome, { recursive: true });

    // 1. Clean empty sandbox -> all 4 hosts installedOnDisk: false
    const cleanEnv = makeSandboxEnv(sb, { HOME: fakeHome, USERPROFILE: fakeHome, APS_HOME: apsHome });
    const emptyProbe = discoverInstalledHostsOnDisk({ env: cleanEnv });
    for (const h of HOSTS) {
      assert.deepEqual(emptyProbe[h], {
        installedOnDisk: false,
        versions: [],
        cacheVersionDirs: [],
        multiVersionCache: false,
        paths: [],
      });
    }

    // 2. Project-only entry (`scope: 'project'`) in Claude `installed_plugins.json` MUST NOT trigger global `installedOnDisk`!
    const projOnlyPath = writeRel(sb, 'ws-proj/.claude-plugin/plugin.json', { name: SLUG, version: '1.5.0' });
    writeRel(fakeHome, '.claude/plugins/installed_plugins.json', {
      version: 2,
      plugins: {
        [`${SLUG}@${SLUG}-local`]: [{ scope: 'project', installPath: path.dirname(projOnlyPath), version: '1.5.0' }],
      },
    });
    const projOnlyProbe = discoverInstalledHostsOnDisk({ env: cleanEnv });
    assert.equal(projOnlyProbe['claude-code'].installedOnDisk, false, 'scope==="project" must be ignored for global installedOnDisk');

    // 3. Populate all 4 hosts (including 1.5.0 + 1.9.0 multiVersionCache on Claude Code & Codex + user-scope installed_plugins.json + agents/*.toml)
    writeRel(fakeHome, `.gemini/config/plugins/${SLUG}/plugin.json`, { name: SLUG, version: '1.9.0' });
    writeRel(apsHome, `marketplaces/claude-code/${SLUG}/aps-bundle.json`, { slug: SLUG, version: '1.9.0' });
    const ccCache150 = path.join(fakeHome, '.claude', 'plugins', 'cache', `${SLUG}-local`, SLUG, '1.5.0');
    const ccCache190 = path.join(fakeHome, '.claude', 'plugins', 'cache', `${SLUG}-local`, SLUG, '1.9.0');
    const ccLegacy140 = path.join(fakeHome, '.claude', 'plugins', 'cache', SLUG, '1.4.0');
    writeRel(ccCache150, 'aps-bundle.json', { slug: SLUG, version: '1.5.0' });
    writeRel(ccCache190, 'aps-bundle.json', { slug: SLUG, version: '1.9.0' });
    fs.mkdirSync(ccLegacy140, { recursive: true }); // no manifest -> falls back to subdir name '1.4.0'
    writeRel(fakeHome, '.claude/plugins/installed_plugins.json', {
      version: 2,
      plugins: {
        [`${SLUG}@${SLUG}-local`]: [
          { scope: 'project', installPath: path.dirname(projOnlyPath), version: '1.2.0' },
          { scope: 'user', installPath: ccCache150, version: '1.5.0' },
        ],
      },
    });

    writeRel(apsHome, `marketplaces/codex/${SLUG}/aps-bundle.json`, { slug: SLUG, version: '1.9.0' });
    const cxCache150 = path.join(fakeHome, '.codex', 'plugins', 'cache', `${SLUG}-local`, SLUG, '1.5.0');
    const cxCache190 = path.join(fakeHome, '.codex', 'plugins', 'cache', `${SLUG}-local`, SLUG, '1.9.0');
    writeRel(cxCache150, 'plugin.json', { name: SLUG, version: '1.5.0' });
    writeRel(cxCache190, 'plugin.json', { name: SLUG, version: '1.9.0' });
    writeRel(fakeHome, '.codex/agents/aps-lit-researcher.toml', 'name = "aps-lit-researcher"\n');

    writeRel(apsHome, `marketplaces/gemini-cli/${SLUG}/gemini-extension.json`, { name: SLUG, version: '1.8.0' });
    writeRel(fakeHome, `.gemini/extensions/${SLUG}/gemini-extension.json`, { name: SLUG, version: '1.9.0' });

    // Plant symlinked cache version dir & symlinked Antigravity dir in a secondary home to verify 0 symlink following
    const outsideTarget = path.join(sb, 'outside-decoy');
    writeRel(outsideTarget, 'plugin.json', { name: SLUG, version: '9.9.9' });
    fs.symlinkSync(outsideTarget, path.join(fakeHome, '.claude', 'plugins', 'cache', `${SLUG}-local`, SLUG, '9.9.9-link'), DIR_LINK_TYPE);

    // Warm once & verify < 5 ms performance SLA
    discoverInstalledHostsOnDisk({ env: cleanEnv });
    let fullProbe = null;
    let avgMs = Infinity;
    for (let attempt = 0; attempt < 5 && avgMs >= 5.0; attempt++) {
      const t0 = performance.now();
      for (let i = 0; i < 10; i++) fullProbe = discoverInstalledHostsOnDisk({ env: cleanEnv });
      avgMs = Math.min(avgMs, (performance.now() - t0) / 10);
    }
    assert.ok(avgMs < 5.0, `discoverInstalledHostsOnDisk averaged ${avgMs.toFixed(2)} ms (>= 5 ms SLA)`);

    assert.equal(fullProbe.antigravity.installedOnDisk, true);
    assert.deepEqual(fullProbe.antigravity.versions, ['1.9.0']);
    assert.equal(fullProbe.antigravity.multiVersionCache, false);

    assert.equal(fullProbe['claude-code'].installedOnDisk, true);
    assert.equal(fullProbe['claude-code'].multiVersionCache, true);
    assert.equal(fullProbe['claude-code'].cacheVersionDirs.length, 3);
    assert.equal(fullProbe['claude-code'].versions.includes('9.9.9'), false, 'Symlinked cache dir must be ignored');
    assert.equal(fullProbe['claude-code'].versions.includes('1.2.0'), false, 'Project-scope version must be ignored');
    for (const v of ['1.9.0', '1.5.0', '1.4.0']) assert.ok(fullProbe['claude-code'].versions.includes(v));

    assert.equal(fullProbe.codex.installedOnDisk, true);
    assert.equal(fullProbe.codex.multiVersionCache, true);
    assert.equal(fullProbe.codex.cacheVersionDirs.length, 2);
    assert.deepEqual(fullProbe.codex.versions, ['1.9.0', '1.5.0']);
    assert.ok(fullProbe.codex.paths.includes(path.join(fakeHome, '.codex', 'agents')));

    assert.equal(fullProbe['gemini-cli'].installedOnDisk, true);
    assert.deepEqual(fullProbe['gemini-cli'].versions, ['1.8.0', '1.9.0']);
    assert.equal(fullProbe['gemini-cli'].multiVersionCache, false);

    // Whole symlinked `.gemini` / `.codex` directory must be safely skipped with 0 exceptions
    const linkHome = path.join(sb, 'symlink-home');
    fs.mkdirSync(linkHome, { recursive: true });
    fs.symlinkSync(path.join(fakeHome, '.gemini'), path.join(linkHome, '.gemini'), DIR_LINK_TYPE);
    fs.symlinkSync(path.join(fakeHome, '.codex'), path.join(linkHome, '.codex'), DIR_LINK_TYPE);
    const linkProbe = discoverInstalledHostsOnDisk({
      env: makeSandboxEnv(sb, { HOME: linkHome, USERPROFILE: linkHome, APS_HOME: path.join(sb, 'empty-aps') }),
    });
    for (const h of HOSTS) assert.equal(linkProbe[h].installedOnDisk, false, `Symlinked ${h} dir must be skipped`);

    // 4. Semi-isolated test env (`HOME === os.homedir()`, only `APS_HOME` / `APS_STYLES_HOME` / `NODE_TEST_CONTEXT` set,
    // even with leaked `CLAUDE_CONFIG_DIR` & `CODEX_HOME` pointing inside `os.homedir()`) -> effectiveUserHome === '', 0 real-HOME scan!
    const realHome = os.homedir();
    const emptySemiAps = path.join(sb, 'semi-empty-aps');
    fs.mkdirSync(emptySemiAps, { recursive: true });
    for (const semiEnv of [
      {
        HOME: realHome,
        USERPROFILE: realHome,
        APS_HOME: emptySemiAps,
        CLAUDE_CONFIG_DIR: path.join(realHome, '.claude'),
        CODEX_HOME: path.join(realHome, '.codex'),
      },
      {
        HOME: realHome,
        USERPROFILE: realHome,
        APS_STYLES_HOME: path.join(emptySemiAps, 'styles'),
        NODE_TEST_CONTEXT: 'child-v8',
        CLAUDE_CONFIG_DIR: path.join(realHome, '.claude'),
        CODEX_HOME: path.join(realHome, '.codex'),
      },
    ]) {
      const semiProbe = discoverInstalledHostsOnDisk({ env: semiEnv });
      for (const h of HOSTS) {
        assert.equal(semiProbe[h].installedOnDisk, false, `Semi-isolated env must NOT scan real os.homedir() for ${h}`);
        assert.deepEqual(semiProbe[h].paths, []);
      }
    }
  });

  test('AC-190-27: install.mjs Claude/Codex multi-version cache pruning & busting, stale aps-*.toml cleanup, pluginId compat, symlink block & K7 0 global pollution', () => {
    const sb = allocTmp('v190-ac27-install-');
    const home = path.join(sb, 'home');
    const distOut = path.join(sb, 'dist');
    const cliLog = path.join(sb, 'fake-cli.log');
    const fakeCli = path.join(sb, 'fake-host-cli.mjs');
    fs.mkdirSync(home, { recursive: true });
    buildTargets({ out: distOut });

    // Fake CLI simulates Claude/Codex writing current `1.9.0` cache subdir on `plugin install|update|add`
    fs.writeFileSync(
      fakeCli,
      [
        "import fs from 'node:fs';",
        "import path from 'node:path';",
        'const argv = process.argv.slice(2);',
        'fs.appendFileSync(process.env.FAKE_CLI_LOG, JSON.stringify(argv) + "\\n");',
        "if (argv.includes('--version')) { console.log(process.env.FAKE_VER || '2.1.336'); process.exit(0); }",
        "if (argv.includes('--json')) {",
        "  if (argv[1] === 'marketplace') console.log(process.env.FAKE_MKT_JSON || '[]');",
        "  else console.log(process.env.FAKE_PLUGINS_JSON || '[]');",
        '  process.exit(0);',
        '}',
        "if (process.env.FAKE_POPULATE_CACHE === '1' && argv[0] === 'plugin' && (argv[1] === 'install' || argv[1] === 'update' || argv[1] === 'add')) {",
        '  const base = process.env.FAKE_CACHE_ROOT;',
        '  if (base) {',
        '    fs.mkdirSync(base, { recursive: true });',
        "    fs.writeFileSync(path.join(base, 'aps-bundle.json'), JSON.stringify({ version: '1.9.0' }));",
        '  }',
        '}',
      ].join('\n'),
      'utf8'
    );

    const baseEnv = isolatedHookEnv(
      {
        HOME: home,
        USERPROFILE: home,
        APS_HOME: path.join(home, '.accept-paper-swarm'),
        CLAUDE_CONFIG_DIR: path.join(home, '.claude'),
        CODEX_HOME: path.join(home, '.codex'),
        FAKE_CLI_LOG: cliLog,
        APS_CLAUDE_BIN: fakeCli,
        APS_CODEX_BIN: fakeCli,
        APS_GEMINI_BIN: fakeCli,
      },
      { stripPluginRoot: true }
    );
    const runInst = (args, extraEnv = {}) =>
      spawnSync(process.execPath, [INSTALL_SCRIPT, '--out', distOut, ...args], {
        cwd: sb,
        encoding: 'utf8',
        windowsHide: true,
        env: { ...baseEnv, ...extraEnv },
      });
    const readCalls = () =>
      fs.existsSync(cliLog)
        ? fs.readFileSync(cliLog, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l))
        : [];
    const clearCalls = () => fs.rmSync(cliLog, { force: true });

    // 1. Direct unit test: `hasCodexPlugin` supports `{ pluginId: id }` shape
    const pluginId = `${SLUG}@${SLUG}-local`;
    assert.equal(hasCodexPlugin({ plugins: [{ pluginId }] }, SLUG, pluginId), true);
    assert.equal(hasCodexPlugin({ plugins: [{ pluginId, installed: false }] }, SLUG, pluginId), false);
    assert.equal(hasCodexPlugin({ marketplaces: [{ plugins: [{ pluginId }] }] }, SLUG, pluginId), true);

    // 2. K7 zero global pollution on `--dry-run` and `--workspace`
    const wsK7 = path.join(sb, 'ws-k7');
    fs.mkdirSync(wsK7, { recursive: true });
    assert.equal(runInst(['--host', 'all', '--dry-run']).status, 0);
    assert.equal(runInst(['--host', 'antigravity', '--workspace', wsK7]).status, 0);
    assert.equal(fs.existsSync(path.join(home, '.accept-paper-swarm')), false, 'K7: dry-run & agy --workspace must create 0 bytes in APS_HOME');
    assert.equal(fs.existsSync(path.join(home, '.claude')), false);
    assert.equal(fs.existsSync(path.join(home, '.codex')), false);

    // Seed old `1.5.0` cache dirs and verify `--dry-run` leaves them 100% untouched
    const ccMktSlug = path.join(home, '.claude', 'plugins', 'cache', `${SLUG}-local`, SLUG);
    const ccLegSlug = path.join(home, '.claude', 'plugins', 'cache', SLUG);
    const cxMktSlug = path.join(home, '.codex', 'plugins', 'cache', `${SLUG}-local`, SLUG);
    const cxLegSlug = path.join(home, '.codex', 'plugins', 'cache', SLUG);
    writeRel(path.join(ccMktSlug, '1.5.0'), 'stale.txt', 'legacy-1.5.0');
    writeRel(path.join(ccLegSlug, '1.5.0'), 'stale-leg.txt', 'legacy-1.5.0');
    writeRel(path.join(cxMktSlug, '1.5.0'), 'stale.txt', 'legacy-1.5.0');
    writeRel(path.join(cxLegSlug, '1.5.0'), 'stale-leg.txt', 'legacy-1.5.0');
    const staleAgent = writeRel(home, '.codex/agents/aps-legacy-obsolete.toml', 'name = "aps-legacy-obsolete"\n');
    const customUserAgent = writeRel(home, '.codex/agents/custom-user-helper.toml', 'name = "custom-user-helper"\n');

    assert.equal(runInst(['--host', 'claude-code,codex', '--force-reinstall', '--dry-run']).status, 0);
    assert.equal(fs.existsSync(path.join(ccMktSlug, '1.5.0', 'stale.txt')), true, '--dry-run must delete 0 cache files');
    assert.equal(fs.existsSync(staleAgent), true, '--dry-run must delete 0 agent files');

    // Claude `--workspace` regular update must NOT prune global `<claudeDir>/plugins/cache`
    assert.equal(runInst(['--host', 'claude-code', '--workspace', wsK7]).status, 0);
    assert.equal(fs.existsSync(path.join(ccMktSlug, '1.5.0', 'stale.txt')), true, '--workspace install must not touch global Claude cache');

    // 3. Regular global Claude Code update prunes `1.5.0/` (both `<mkt>/<slug>/1.5.0` and `<slug>/1.5.0`), keeping ONLY `1.9.0`
    const ccReg = runInst(['--host', 'claude-code'], {
      FAKE_MKT_JSON: JSON.stringify([{ name: `${SLUG}-local` }]),
      FAKE_PLUGINS_JSON: JSON.stringify([{ id: pluginId, scope: 'user' }]),
      FAKE_POPULATE_CACHE: '1',
      FAKE_CACHE_ROOT: path.join(ccMktSlug, '1.9.0'),
    });
    assert.equal(ccReg.status, 0, ccReg.stderr + ccReg.stdout);
    assert.deepEqual(fs.readdirSync(ccMktSlug), ['1.9.0'], 'Claude cache must retain ONLY 1.9.0');
    assert.equal(fs.existsSync(ccLegSlug), false, 'Empty legacy Claude cache/<slug> directory must be removed');

    // Re-seed `1.6.0` alongside `1.9.0` and run Claude `--force-reinstall` -> busts old cache & leaves only `1.9.0`
    writeRel(path.join(ccMktSlug, '1.6.0'), 'old.txt', '1.6.0');
    const ccForce = runInst(['--host', 'claude-code', '--force-reinstall'], {
      FAKE_MKT_JSON: JSON.stringify([{ name: `${SLUG}-local` }]),
      FAKE_PLUGINS_JSON: JSON.stringify([{ id: pluginId, scope: 'user' }]),
      FAKE_POPULATE_CACHE: '1',
      FAKE_CACHE_ROOT: path.join(ccMktSlug, '1.9.0'),
    });
    assert.equal(ccForce.status, 0, ccForce.stderr + ccForce.stdout);
    assert.deepEqual(fs.readdirSync(ccMktSlug), ['1.9.0']);

    // 4. Global Codex install honors `pluginId` in `plugin list --json`, deletes stale `aps-legacy-obsolete.toml` (keeping custom non-aps toml + 18 roles), and prunes `1.5.0/` cache
    clearCalls();
    const cxReg = runInst(['--host', 'codex'], {
      FAKE_VER: 'codex-cli 0.175.0',
      FAKE_PLUGINS_JSON: JSON.stringify({ plugins: [{ pluginId }] }),
      FAKE_POPULATE_CACHE: '1',
      FAKE_CACHE_ROOT: path.join(cxMktSlug, '1.9.0'),
    });
    assert.equal(cxReg.status, 0, cxReg.stderr + cxReg.stdout);
    assert.ok(readCalls().some((a) => a.join(' ') === `plugin remove ${pluginId}`), 'hasCodexPlugin must recognize pluginId and remove-before-add');
    assert.equal(fs.existsSync(staleAgent), false, 'Stale aps-legacy-obsolete.toml must be automatically deleted');
    assert.equal(fs.existsSync(customUserAgent), true, 'Non-aps user custom toml must be preserved');
    assert.equal(
      fs.readdirSync(path.join(home, '.codex', 'agents')).filter((f) => f.startsWith('aps-')).length,
      18,
      'Exact 18 current role agents must remain'
    );
    assert.deepEqual(fs.readdirSync(cxMktSlug), ['1.9.0'], 'Codex cache must retain ONLY 1.9.0');
    assert.equal(fs.existsSync(cxLegSlug), false, 'Empty legacy Codex cache/<slug> directory must be removed');

    // Codex `--workspace --uninstall` preserves global Codex `1.9.0` cache & global agents
    assert.equal(runInst(['--host', 'codex', '--workspace', wsK7, '--uninstall']).status, 0);
    assert.deepEqual(fs.readdirSync(cxMktSlug), ['1.9.0']);

    // 5. Global `--uninstall` clears both Claude Code and Codex plugin caches completely
    assert.equal(runInst(['--host', 'claude-code', '--uninstall'], { FAKE_PLUGINS_JSON: '[]' }).status, 0);
    assert.equal(fs.existsSync(path.join(home, '.claude', 'plugins', 'cache', `${SLUG}-local`)), false);
    assert.equal(runInst(['--host', 'codex', '--uninstall']).status, 0);
    assert.equal(fs.existsSync(path.join(home, '.codex', 'plugins', 'cache', `${SLUG}-local`)), false);
    assert.equal(fs.readdirSync(path.join(home, '.codex', 'agents')).filter((f) => f.startsWith('aps-')).length, 0);
    assert.equal(fs.existsSync(customUserAgent), true);

    // 6. Anti-symlink cache guard (`TC-037`): symlink / NTFS junction inside cache path is blocked with 0 external file deletion
    const externalPrecious = path.join(sb, 'external-precious-dir');
    const preciousCanary = writeRel(externalPrecious, 'do-not-delete.txt', 'IMMUTABLE_EXTERNAL_DATA');
    fs.mkdirSync(ccMktSlug, { recursive: true });
    const trapLink = path.join(ccMktSlug, '1.5.0');
    fs.symlinkSync(externalPrecious, trapLink, DIR_LINK_TYPE);

    assert.throws(
      () => assertSafeCachePathNoSymlink(path.join(home, '.claude'), trapLink),
      /SYMLINK_CACHE_BLOCKED/
    );
    const blockedPrune = runInst(['--host', 'claude-code']);
    assert.equal(blockedPrune.status, 1, 'Symlinked cache subdir must abort install with exit code 1');
    assert.match(blockedPrune.stderr, /SYMLINK_CACHE_BLOCKED/);
    const blockedBust = runInst(['--host', 'claude-code', '--force-reinstall']);
    assert.equal(blockedBust.status, 1, 'Symlinked cache subdir must abort --force-reinstall with exit code 1');
    assert.match(blockedBust.stderr, /SYMLINK_CACHE_BLOCKED/);
    assert.equal(fs.readFileSync(preciousCanary, 'utf8'), 'IMMUTABLE_EXTERNAL_DATA', 'External symlink target must suffer 0 data loss!');
  });

  test('AC-190-28: receiptless legacy 1.5.0 Claude/Codex caught by doctor HOST_VERSION_TEAR: FAIL and auto-healed to 1.9.0 PASS by runSafeSelfUpgrade', async () => {
    const sb = allocTmp('v190-ac28-closure-');
    const fakeHome = path.join(sb, 'home');
    const apsHome = path.join(fakeHome, '.accept-paper-swarm');
    const ws = path.join(sb, 'paper-ws');
    fs.mkdirSync(fakeHome, { recursive: true });
    fs.mkdirSync(ws, { recursive: true });

    const { bareDir, headSha } = createV190BareUpgradeRepo(sb);

    // Fake CLI shim for Claude & Codex (populates 1.9.0 cache on install/add); poison Gemini shim to prove un-installed hosts are NOT touched!
    const goodShim = writeRel(
      sb,
      'shims/good-cli.mjs',
      [
        "import fs from 'node:fs';",
        "import path from 'node:path';",
        'const argv = process.argv.slice(2);',
        "if (argv.includes('--version')) { console.log('2.1.336'); process.exit(0); }",
        "if (argv.includes('--json')) { console.log('[]'); process.exit(0); }",
        "if (argv[0] === 'plugin' && argv[1] === 'install') {",
        "  const d = path.join(process.env.CLAUDE_CONFIG_DIR || path.join(process.env.HOME, '.claude'), 'plugins', 'cache', 'accept-paper-swarm-local', 'accept-paper-swarm', '1.9.0');",
        '  fs.mkdirSync(d, { recursive: true });',
        "  fs.writeFileSync(path.join(d, 'aps-bundle.json'), JSON.stringify({ version: '1.9.0' }));",
        '}',
        "if (argv[0] === 'plugin' && argv[1] === 'add') {",
        "  const d = path.join(process.env.CODEX_HOME || path.join(process.env.HOME, '.codex'), 'plugins', 'cache', 'accept-paper-swarm-local', 'accept-paper-swarm', '1.9.0');",
        '  fs.mkdirSync(d, { recursive: true });',
        "  fs.writeFileSync(path.join(d, 'plugin.json'), JSON.stringify({ name: 'accept-paper-swarm', version: '1.9.0' }));",
        '}',
      ].join('\n')
    );
    const poisonGemini = writeRel(
      sb,
      'shims/poison-gemini.mjs',
      "if (process.argv.includes('--version')) { console.log('gemini 1.0.0'); process.exit(0); } console.error('GEMINI_MUST_NOT_RUN'); process.exit(1);\n"
    );

    const env = makeSandboxEnv(sb, {
      HOME: fakeHome,
      USERPROFILE: fakeHome,
      APS_HOME: apsHome,
      APS_STYLES_HOME: path.join(apsHome, 'styles'),
      APS_DIAGNOSTICS_HOME: path.join(apsHome, 'diagnostics'),
      APS_CLAUDE_BIN: goodShim,
      APS_CODEX_BIN: goodShim,
      APS_GEMINI_BIN: poisonGemini,
    });

    // 1. Baseline: NO install-receipt.json AND 0 hosts on disk -> `NO_INSTALL_RECEIPT` `WARN` (doctor ok: true)
    assert.equal(readInstallReceipt({ env }), null);
    const cleanDoc = apsRuntimeCli.doctor({ cwd: ws, env });
    assert.equal(cleanDoc.ok, true);
    const cleanTear = cleanDoc.checks.find((c) => c.id === 'HOST_VERSION_TEAR');
    assert.equal(cleanTear?.status, 'WARN');
    assert.match(cleanTear?.detail || '', /NO_INSTALL_RECEIPT/);

    // 2. Seed receiptless legacy `1.5.0` Claude Code (multi-version `1.5.0` + `1.9.0` cache) & Codex (`1.5.0` staging + cache + stale `aps-legacy.toml`)
    const ccCacheBase = path.join(fakeHome, '.claude', 'plugins', 'cache', `${SLUG}-local`, SLUG);
    writeRel(path.join(ccCacheBase, '1.5.0'), 'aps-bundle.json', { slug: SLUG, version: '1.5.0' });
    writeRel(path.join(ccCacheBase, '1.9.0'), 'aps-bundle.json', { slug: SLUG, version: '1.9.0' });

    const cxCacheBase = path.join(fakeHome, '.codex', 'plugins', 'cache', `${SLUG}-local`, SLUG);
    writeRel(path.join(cxCacheBase, '1.5.0'), 'plugin.json', { name: SLUG, version: '1.5.0' });
    writeRel(apsHome, `marketplaces/codex/${SLUG}/aps-bundle.json`, { slug: SLUG, version: '1.5.0' });
    const legacyToml = writeRel(fakeHome, '.codex/agents/aps-legacy.toml', 'name = "aps-legacy"\n');

    // Still ZERO install-receipt.json! `doctor` & `install.mjs --doctor` MUST detect HOST_VERSION_TEAR: FAIL!
    assert.equal(fs.existsSync(path.join(apsHome, 'install-receipt.json')), false);
    const tornDoc = apsRuntimeCli.doctor({ cwd: ws, env });
    assert.equal(tornDoc.ok, false);
    assert.equal(tornDoc.exitCode, 1);
    const tornCheck = tornDoc.checks.find((c) => c.id === 'HOST_VERSION_TEAR');
    assert.equal(tornCheck?.status, 'FAIL');
    assert.match(tornCheck?.detail || '', /HOST_VERSION_TEAR:/);
    assert.match(tornCheck?.detail || '', /未登记 installed: true/);
    assert.match(tornCheck?.detail || '', /多版本缓存并存 \(1\.5\.0, 1\.9\.0\)/);
    assert.match(tornCheck?.detail || '', /1\.5\.0.*!= 当前版本 \(1\.9\.0\)/);
    assert.equal(
      tornCheck?.fix,
      'node scripts/install.mjs --host claude-code --force-reinstall && node scripts/install.mjs --host codex --force-reinstall'
    );

    const cliTornDoc = spawnSync(process.execPath, [INSTALL_SCRIPT, '--doctor', '--workspace', ws, '--json'], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
      windowsHide: true,
      env,
    });
    assert.equal(cliTornDoc.status, 1, 'install.mjs --doctor must exit 1 on receiptless legacy 1.5.0 tear');

    // 3. Single `runSafeSelfUpgrade` (`update upgrade`) auto-discovers receiptless `claude-code` + `codex`,
    // busts `1.5.0/` caches, deletes `aps-legacy.toml`, stamps `install-receipt.json` to `1.9.0`, and turns `doctor` PASS!
    const upg = await runSafeSelfUpgrade({
      cwd: ws,
      remoteUrl: bareDir,
      env,
    });
    assert.equal(upg.ok, true);
    assert.equal(upg.upgradedToVersion, '1.9.0');
    assert.equal(upg.upgradedToCommit, headSha);
    assert.deepEqual(upg.syncedHosts, ['claude-code', 'codex'], 'Must auto-discover & upgrade receiptless claude-code & codex without touching uninstalled hosts');
    assert.equal(upg.doctorOk, true);

    assert.deepEqual(fs.readdirSync(ccCacheBase), ['1.9.0'], 'Claude 1.5.0 cache purged after self-upgrade');
    assert.deepEqual(fs.readdirSync(cxCacheBase), ['1.9.0'], 'Codex 1.5.0 cache purged after self-upgrade');
    assert.equal(fs.existsSync(legacyToml), false, 'Stale aps-legacy.toml deleted during self-upgrade');
    assert.equal(fs.readdirSync(path.join(fakeHome, '.codex', 'agents')).filter((f) => f.startsWith('aps-')).length, 18);

    const healedReceipt = readInstallReceipt({ env });
    assert.ok(healedReceipt);
    assert.equal(healedReceipt.version, '1.9.0');
    assert.equal(healedReceipt.gitCommitSha, headSha);
    assert.equal(healedReceipt.hosts['claude-code'].installed, true);
    assert.equal(healedReceipt.hosts['claude-code'].version, '1.9.0');
    assert.equal(healedReceipt.hosts.codex.installed, true);
    assert.equal(healedReceipt.hosts.codex.version, '1.9.0');
    assert.equal(healedReceipt.hosts.antigravity.installed, false);
    assert.equal(healedReceipt.hosts['gemini-cli'].installed, false);

    const healedDoc = apsRuntimeCli.doctor({ cwd: ws, env });
    assert.equal(healedDoc.ok, true, JSON.stringify(healedDoc.checks));
    const healedTear = healedDoc.checks.find((c) => c.id === 'HOST_VERSION_TEAR');
    assert.equal(healedTear?.status, 'PASS');
  });

  test('AC-190-26 & AC-190-28 (TC-035 & TC-038 Subprocess Regression): real spawnSync child CLI preserves sandbox HOME vs true OS userInfo().homedir across doctor, install --doctor & update upgrade', () => {
    // Part A (TC-035): Real spawned child Node process where os.homedir() is shadowed by HOME=USERPROFILE=$TEMP/home & APS_HOME=$TEMP/home/.accept-paper-swarm
    const sb35 = allocTmp('v190-tc035-subproc-');
    const fakeHome35 = path.join(sb35, 'home');
    const apsHome35 = path.join(fakeHome35, `.${SLUG}`);
    fs.mkdirSync(fakeHome35, { recursive: true });
    fs.mkdirSync(apsHome35, { recursive: true });

    writeRel(fakeHome35, `.gemini/config/plugins/${SLUG}/plugin.json`, { name: SLUG, version: '1.9.0' });
    writeRel(apsHome35, `marketplaces/claude-code/${SLUG}/aps-bundle.json`, { slug: SLUG, version: '1.9.0' });
    writeRel(fakeHome35, `.claude/plugins/cache/${SLUG}-local/${SLUG}/1.5.0/aps-bundle.json`, { slug: SLUG, version: '1.5.0' });
    writeRel(fakeHome35, `.claude/plugins/cache/${SLUG}-local/${SLUG}/1.9.0/aps-bundle.json`, { slug: SLUG, version: '1.9.0' });
    writeRel(apsHome35, `marketplaces/codex/${SLUG}/aps-bundle.json`, { slug: SLUG, version: '1.9.0' });
    writeRel(fakeHome35, `.codex/plugins/cache/${SLUG}-local/${SLUG}/1.5.0/plugin.json`, { name: SLUG, version: '1.5.0' });
    writeRel(fakeHome35, `.codex/plugins/cache/${SLUG}-local/${SLUG}/1.9.0/plugin.json`, { name: SLUG, version: '1.9.0' });
    writeRel(fakeHome35, '.codex/agents/aps-lit-researcher.toml', 'name = "aps-lit-researcher"\n');
    writeRel(apsHome35, `marketplaces/gemini-cli/${SLUG}/gemini-extension.json`, { name: SLUG, version: '1.9.0' });
    writeRel(fakeHome35, `.gemini/extensions/${SLUG}/gemini-extension.json`, { name: SLUG, version: '1.9.0' });

    const env35 = makeSandboxEnv(sb35, {
      HOME: fakeHome35,
      USERPROFILE: fakeHome35,
      APS_HOME: apsHome35,
    });
    delete env35.SWARM_STATE_ROOT;

    const libSelfUpdateUrl = new URL('../plugin/hooks/lib-self-update.mjs', import.meta.url).href;
    const probeChild35 = spawnSync(
      process.execPath,
      [
        '--input-type=module',
        '-e',
        `import { createRequire, syncBuiltinESMExports } from 'node:module';
         import * as os from 'node:os';
         import { discoverInstalledHostsOnDisk } from ${JSON.stringify(libSelfUpdateUrl)};
         const cjsOs = createRequire(import.meta.url)('node:os');
         const origUserInfo = cjsOs.userInfo;
         cjsOs.userInfo = () => { throw new Error('ENOENT'); };
         syncBuiltinESMExports();
         const containerFallback = discoverInstalledHostsOnDisk();
         cjsOs.userInfo = origUserInfo;
         syncBuiltinESMExports();
         const normal = discoverInstalledHostsOnDisk();
         process.stdout.write(JSON.stringify({ shadowedHomedir: os.homedir(), normal, containerFallback }));`,
      ],
      { cwd: REPO_ROOT, encoding: 'utf8', windowsHide: true, env: env35 }
    );
    assert.equal(probeChild35.status, 0, probeChild35.stderr);
    const parsed35 = JSON.parse(probeChild35.stdout.trim());
    assert.equal(path.resolve(parsed35.shadowedHomedir), path.resolve(fakeHome35));
    for (const surface of [parsed35.normal, parsed35.containerFallback]) {
      assert.equal(surface.antigravity.installedOnDisk, true);
      assert.equal(surface['claude-code'].installedOnDisk, true);
      assert.equal(surface['claude-code'].multiVersionCache, true);
      assert.equal(surface['claude-code'].cacheVersionDirs.length, 2);
      assert.equal(surface.codex.installedOnDisk, true);
      assert.equal(surface.codex.multiVersionCache, true);
      assert.equal(surface.codex.cacheVersionDirs.length, 2);
      assert.equal(surface['gemini-cli'].installedOnDisk, true);
    }

    // Semi-isolated spawned child process inheriting true OS account HOME + foreign $TEMP APS_HOME (even without NODE_TEST_CONTEXT) -> 0 real-HOME scan!
    const trueAccountHome = os.userInfo().homedir;
    const semiEmptyAps = path.join(sb35, 'foreign-semi-aps');
    const semiWs = path.join(sb35, 'semi-ws');
    fs.mkdirSync(semiEmptyAps, { recursive: true });
    fs.mkdirSync(semiWs, { recursive: true });
    const semiChildEnv = {
      ...env35,
      HOME: trueAccountHome,
      USERPROFILE: trueAccountHome,
      APS_HOME: semiEmptyAps,
      APS_STYLES_HOME: path.join(semiEmptyAps, 'styles'),
      APS_DIAGNOSTICS_HOME: path.join(semiEmptyAps, 'diagnostics'),
      CLAUDE_CONFIG_DIR: path.join(trueAccountHome, '.claude'),
      CODEX_HOME: path.join(trueAccountHome, '.codex'),
    };
    delete semiChildEnv.NODE_TEST_CONTEXT;
    delete semiChildEnv.npm_lifecycle_event;

    const semiChildProbe = spawnSync(
      process.execPath,
      [
        '--input-type=module',
        '-e',
        `import { discoverInstalledHostsOnDisk } from ${JSON.stringify(libSelfUpdateUrl)};
         process.stdout.write(JSON.stringify(discoverInstalledHostsOnDisk()));`,
      ],
      { cwd: REPO_ROOT, encoding: 'utf8', windowsHide: true, env: semiChildEnv }
    );
    assert.equal(semiChildProbe.status, 0, semiChildProbe.stderr);
    const semiParsed = JSON.parse(semiChildProbe.stdout.trim());
    for (const h of HOSTS) {
      assert.equal(semiParsed[h].installedOnDisk, false, `Semi-isolated child process must NOT scan real userInfo().homedir for ${h}`);
      assert.deepEqual(semiParsed[h].paths, []);
    }
    const semiDocCli = runRuntimeCliChild(['doctor', '--cwd', semiWs, '--json'], { cwd: semiWs, env: semiChildEnv });
    assert.equal(semiDocCli.status, 0, semiDocCli.stderr || semiDocCli.stdout);
    const semiTear = semiDocCli.json?.checks?.find((c) => c.id === 'HOST_VERSION_TEAR');
    assert.equal(semiTear?.status, 'WARN');
    assert.match(semiTear?.detail || '', /NO_INSTALL_RECEIPT/);

    // Part B (TC-038): Real spawned CLI subprocesses for `aps-runtime-cli.mjs doctor`, `install.mjs --doctor`, and `aps-runtime-cli.mjs update upgrade`
    const sb38 = allocTmp('v190-tc038-subproc-');
    const fakeHome38 = path.join(sb38, 'home');
    const apsHome38 = path.join(fakeHome38, `.${SLUG}`);
    const ws38 = path.join(sb38, 'ws');
    fs.mkdirSync(fakeHome38, { recursive: true });
    fs.mkdirSync(ws38, { recursive: true });

    const { bareDir, headSha } = createV190BareUpgradeRepo(sb38);
    const goodShim38 = writeRel(
      sb38,
      'shims/good-cli.mjs',
      [
        "import fs from 'node:fs';",
        "import path from 'node:path';",
        'const argv = process.argv.slice(2);',
        "if (argv.includes('--version')) { console.log('2.1.336'); process.exit(0); }",
        "if (argv.includes('--json')) { console.log('[]'); process.exit(0); }",
        "if (argv[0] === 'plugin' && argv[1] === 'install') {",
        "  const d = path.join(process.env.CLAUDE_CONFIG_DIR || path.join(process.env.HOME, '.claude'), 'plugins', 'cache', 'accept-paper-swarm-local', 'accept-paper-swarm', '1.9.0');",
        '  fs.mkdirSync(d, { recursive: true });',
        "  fs.writeFileSync(path.join(d, 'aps-bundle.json'), JSON.stringify({ version: '1.9.0' }));",
        '}',
        "if (argv[0] === 'plugin' && argv[1] === 'add') {",
        "  const d = path.join(process.env.CODEX_HOME || path.join(process.env.HOME, '.codex'), 'plugins', 'cache', 'accept-paper-swarm-local', 'accept-paper-swarm', '1.9.0');",
        '  fs.mkdirSync(d, { recursive: true });',
        "  fs.writeFileSync(path.join(d, 'plugin.json'), JSON.stringify({ name: 'accept-paper-swarm', version: '1.9.0' }));",
        '}',
      ].join('\n')
    );
    const poisonGemini38 = writeRel(
      sb38,
      'shims/poison-gemini.mjs',
      "if (process.argv.includes('--version')) { console.log('gemini 1.0.0'); process.exit(0); } console.error('GEMINI_MUST_NOT_RUN'); process.exit(1);\n"
    );

    const ccCacheBase38 = path.join(fakeHome38, '.claude', 'plugins', 'cache', `${SLUG}-local`, SLUG);
    writeRel(path.join(ccCacheBase38, '1.5.0'), 'aps-bundle.json', { slug: SLUG, version: '1.5.0' });
    writeRel(path.join(ccCacheBase38, '1.9.0'), 'aps-bundle.json', { slug: SLUG, version: '1.9.0' });
    const cxCacheBase38 = path.join(fakeHome38, '.codex', 'plugins', 'cache', `${SLUG}-local`, SLUG);
    writeRel(path.join(cxCacheBase38, '1.5.0'), 'plugin.json', { name: SLUG, version: '1.5.0' });
    writeRel(apsHome38, `marketplaces/codex/${SLUG}/aps-bundle.json`, { slug: SLUG, version: '1.5.0' });
    const legacyToml38 = writeRel(fakeHome38, '.codex/agents/aps-legacy.toml', 'name = "aps-legacy"\n');

    const env38 = makeSandboxEnv(sb38, {
      HOME: fakeHome38,
      USERPROFILE: fakeHome38,
      APS_HOME: apsHome38,
      APS_STYLES_HOME: path.join(apsHome38, 'styles'),
      APS_DIAGNOSTICS_HOME: path.join(apsHome38, 'diagnostics'),
      APS_CLAUDE_BIN: goodShim38,
      APS_CODEX_BIN: goodShim38,
      APS_GEMINI_BIN: poisonGemini38,
    });
    delete env38.SWARM_STATE_ROOT;

    const expectedFix38 = 'node scripts/install.mjs --host claude-code --force-reinstall && node scripts/install.mjs --host codex --force-reinstall';

    // 1. Subprocess `aps-runtime-cli.mjs doctor --cwd <ws> --json` must detect BOTH claude-code & codex tear
    const subDocBefore = runRuntimeCliChild(['doctor', '--cwd', ws38, '--json'], { cwd: REPO_ROOT, env: env38 });
    assert.equal(subDocBefore.status, 1);
    const subTearBefore = subDocBefore.json?.checks?.find((c) => c.id === 'HOST_VERSION_TEAR');
    assert.equal(subTearBefore?.status, 'FAIL');
    assert.match(subTearBefore?.detail || '', /claude-code.*未登记 installed: true/);
    assert.match(subTearBefore?.detail || '', /codex.*未登记 installed: true/);
    assert.match(subTearBefore?.detail || '', /多版本缓存并存 \(1\.5\.0, 1\.9\.0\)/);
    assert.equal(subTearBefore?.fix, expectedFix38);

    // 2. Subprocess `scripts/install.mjs --doctor --workspace <ws> --json` must also detect BOTH claude-code & codex tear
    const subInstDocBefore = spawnSync(process.execPath, [INSTALL_SCRIPT, '--doctor', '--workspace', ws38, '--json'], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
      windowsHide: true,
      env: env38,
    });
    assert.equal(subInstDocBefore.status, 1);
    const subInstJsonBefore = JSON.parse(subInstDocBefore.stdout.trim());
    const subInstTearBefore = subInstJsonBefore?.checks?.find((c) => c.id === 'HOST_VERSION_TEAR');
    assert.equal(subInstTearBefore?.status, 'FAIL');
    assert.equal(subInstTearBefore?.fix, expectedFix38);

    // 3. Subprocess `aps-runtime-cli.mjs update upgrade --cwd <ws> --remote-url <bareDir> --json` auto-discovers & heals BOTH hosts in fakeHome38
    const subUpg = runRuntimeCliChild(['update', 'upgrade', '--cwd', ws38, '--remote-url', bareDir, '--json'], {
      cwd: REPO_ROOT,
      env: env38,
    });
    assert.equal(subUpg.status, 0, subUpg.stderr || subUpg.stdout);
    assert.equal(subUpg.json?.ok, true);
    assert.equal(subUpg.json?.upgradedToVersion, '1.9.0');
    assert.equal(subUpg.json?.upgradedToCommit, headSha);
    assert.deepEqual(subUpg.json?.syncedHosts, ['claude-code', 'codex']);
    assert.equal(subUpg.json?.doctorOk, true);
    assert.equal(fs.existsSync(path.join(apsHome38, 'isolated-user-home')), false, 'Explicit sandbox HOME must NOT be diverted to isolated-user-home');
    assert.deepEqual(fs.readdirSync(ccCacheBase38), ['1.9.0']);
    assert.deepEqual(fs.readdirSync(cxCacheBase38), ['1.9.0']);
    assert.equal(fs.existsSync(legacyToml38), false);
    assert.equal(fs.readdirSync(path.join(fakeHome38, '.codex', 'agents')).filter((f) => f.startsWith('aps-')).length, 18);

    // 4. Post-upgrade subprocess `doctor` & `install.mjs --doctor` both report HOST_VERSION_TEAR: PASS
    const subDocAfter = runRuntimeCliChild(['doctor', '--cwd', ws38, '--json'], { cwd: REPO_ROOT, env: env38 });
    assert.equal(subDocAfter.status, 0, subDocAfter.stderr || subDocAfter.stdout);
    assert.equal(subDocAfter.json?.checks?.find((c) => c.id === 'HOST_VERSION_TEAR')?.status, 'PASS');

    const subInstDocAfter = spawnSync(process.execPath, [INSTALL_SCRIPT, '--doctor', '--workspace', ws38, '--json'], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
      windowsHide: true,
      env: env38,
    });
    assert.equal(subInstDocAfter.status, 0, subInstDocAfter.stderr || subInstDocAfter.stdout);
    assert.equal(JSON.parse(subInstDocAfter.stdout.trim())?.checks?.find((c) => c.id === 'HOST_VERSION_TEAR')?.status, 'PASS');
  });
});
