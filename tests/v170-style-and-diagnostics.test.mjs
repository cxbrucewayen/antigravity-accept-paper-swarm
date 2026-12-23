/**
 * Full-coverage automated acceptance, security (CSO L1–L7), performance & zero-regression suite
 * for `accept-paper-swarm` v1.7.0 (`AC-170-01` .. `AC-170-24` & arch §12 cross-regressions).
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { performance } from 'node:perf_hooks';
import { after, before, describe, test } from 'node:test';

// CSO L7: Direct static ESM imports of all 3 new domain modules + runtime/core/hook/build modules
import {
  DELIVERABLE_FORBIDDEN_NAMES,
  DIAGNOSTIC_DIMENSIONS,
  DiagnosticsError,
  LINT_FRICTION_TOOLS,
  VALID_DIAGNOSTIC_SEVERITIES,
  auditDeliverablesHygiene,
  computeIncidentFingerprint,
  extractInlineSwarmBugReports,
  extractPayloadKeySkeleton,
  installReceiptPath,
  listProjectIncidents,
  mergeInstallReceiptHost,
  observePaperToolsRun,
  readInstallReceipt,
  recordGateFriction,
  recordGuardDenial,
  recordHookException,
  recordHostProtocolDrift,
  recordSwarmDiagnosticIncident,
  recordUnexpectedCliException,
  redactManuscriptDiagnosticText,
  resolveDiagnosticsHome,
  resolveProjectDiagnosticsDir,
  runDiagnoseAction,
  runDoctorChecks,
  summarizeFriction,
} from '../plugin/hooks/lib-swarm-diagnostics.mjs';
import {
  ACTIVE_STYLE_SCHEMA,
  RESERVED_STYLE_IDS,
  STYLE_ID_RE,
  STYLE_IMPORT_MAX_BYTES,
  STYLE_MAX_RULES,
  STYLE_RULE_MAX_CHARS,
  STYLE_SCHEMA,
  STYLE_SCOPES,
  STYLE_SCOPE_ROLE_MATRIX,
  STYLE_SNAPSHOT_KEEP,
  StyleProfileError,
  applyStyleOps,
  checkStylesHealth,
  cloneStyleProfile,
  createStyleProfile,
  deleteStyleProfile,
  detectGraduatedLintOverlap,
  exportStyleProfile,
  findDuplicateTopicRule,
  getRetroPolicy,
  importStyleProfile,
  listStyleProfiles,
  loadStyleProfile,
  readActiveStyle,
  renderStyleInjection,
  renderStyleProfileMarkdown,
  resolveStylesHome,
  rollbackStyleProfile,
  sanitizeAndValidateStyleProfile,
  selectActiveStyle,
  setDefaultStyle,
  setRetroPolicy,
  validateStyleRule,
} from '../plugin/hooks/lib-style-profiles.mjs';
import {
  BACKLOG_SCHEMA,
  RETRO_BANNED_JARGON,
  RETRO_CARD_MAX_LINES,
  RETRO_PROPOSAL_SCHEMA,
  RETRO_STATES,
  RetroError,
  appendAuthorFeedback,
  applyRetro,
  buildRetroProposal,
  harvestRetroSignals,
  isProposalYielded,
  markRetroYielded,
  proposeRetro,
  readOptimizationBacklog,
  renderOptimizationBacklogMarkdown,
  renderRetroCard,
  runRetroHarvest,
  skipRetro,
  updateOptimizationBacklog,
} from '../plugin/hooks/lib-retro-audit.mjs';
import * as apsRuntimeCli from '../plugin/hooks/aps-runtime-cli.mjs';
import {
  ACTIVE_STYLE_JSON_REL,
  ACTIVE_STYLE_MD_REL,
  AUTHOR_FEEDBACK_REL,
  COORDINATOR_LEDGER_GLOBS,
  DEAI_BLIND_READ_EXTRA_GLOBS,
  DEAI_STYLE_PINHOLE_GLOBS,
  DEFAULT_OWNERSHIP,
  PAPER_SWARM_ROLES,
  RETRO_CARD_REL,
  RETRO_PROPOSAL_REL,
  REVISION_TCB_READ_ONLY_GLOBS,
  atomicWriteJson,
  buildDefaultOwnership,
  checkSwarmOwnership,
  evaluateWorkerWrite,
} from '../plugin/hooks/lib-swarm-scope.mjs';
import {
  APS_HOME_KINDS,
  HOSTS,
  apsHomeMode,
  resolveApsUserHome,
  workspaceStateKey,
} from '../plugin/hooks/core/host-profile.mjs';
import {
  isLedgerWriteSealed,
  readActiveRun,
  readLastCoordinatorTurnEnd,
  recordCoordinatorTurnEnd,
  sealLedgerWrite,
  startRun,
  stopRun,
} from '../plugin/hooks/core/run-state.mjs';
import { registerSessionRole, unregisterSessionRole } from '../plugin/hooks/core/identity.mjs';
import { evaluateShellCommand } from '../plugin/hooks/core/shell-guard.mjs';
import { evaluateAntigravityPreTool } from '../plugin/hooks/pre-tool-write.mjs';
import { runHook } from '../plugin/hooks/hook-entry.mjs';
import { ROLE_CONTRACTS, evaluateDeliveryText, evaluateStopContract } from '../plugin/hooks/stop-gate.mjs';
import { PaperToolsError, SUBCOMMANDS, stageDeliverable } from '../plugin/hooks/paper-tools-cli.mjs';
import * as validatePluginMod from '../scripts/validate-plugin.mjs';
import * as installMod from '../scripts/install.mjs';
import { ROLE_LIMITS, ROLE_SUMMARIES, buildTargets, rewriteSkillForHost } from '../scripts/build-targets.mjs';
import { findAntigravityLeaks, validateTargets } from '../scripts/validate-targets.mjs';
import { MODES as ORCHESTRATOR_MODES } from '../orchestrator/aps-swarm.mjs';
import {
  HOOKS_DIR,
  PAPER_CLI,
  PLUGIN_DIR,
  PRE_TOOL_HOOK,
  REPO_ROOT,
  SLUG,
  STOP_HOOK,
  isolatedHookEnv,
  makeTmpDir,
  rmrf,
  step,
  stopPayload,
  workerSteps,
  writeRel,
  writeTranscript,
} from './helpers/swarm-fixtures.mjs';

const RUNTIME_CLI = path.join(HOOKS_DIR, 'aps-runtime-cli.mjs');
const INSTALL_SCRIPT = path.join(REPO_ROOT, 'scripts', 'install.mjs');
const VALIDATE_SCRIPT = path.join(REPO_ROOT, 'scripts', 'validate-plugin.mjs');
const REAL_USER_APS_HOME = path.join(os.homedir(), '.accept-paper-swarm');
const LOCKED_RESPONSE_STY_SHA256 = '45b6363bfd4adf0ce13c93bc9be3ba3a85c7c8c35607c3ee9b57521f232a8156';

// CSO L7: Exact repo-relative string literals for all modified non-code manifests, skills, scripts & docs
const REQUIRED_NONCODE_ASSET_LITERALS = Object.freeze([
  'package.json',
  'plugin/plugin.json',
  'plugin/hooks.json',
  'plugin/rules/AGENTS.md',
  'plugin/skills/accept-paper-swarm/SKILL.md',
  'plugin/skills/accept-paper-swarm/references/brief-templates.md',
  'plugin/skills/accept-paper-swarm/references/collaboration-playbooks.md',
  'install.ps1',
  'install.sh',
  'uninstall.ps1',
  'uninstall.sh',
  'INSTALL.md',
  'README.md',
  'ARCHITECTURE.md',
  'examples/swarm-ownership.example.json',
  'plugin/assets/templates/response-letter/template-manifest.json',
  'plugin/assets/templates/response-letter/response-template.sty',
]);

const ROLE_SKILL_LITERALS = Object.freeze([
  'plugin/skills/accept-paper-swarm-pdf-reader/SKILL.md',
  'plugin/skills/accept-paper-swarm-pdf-checker/SKILL.md',
  'plugin/skills/accept-paper-swarm-style-builder/SKILL.md',
  'plugin/skills/accept-paper-swarm-style-checker/SKILL.md',
  'plugin/skills/accept-paper-swarm-asset-organizer/SKILL.md',
  'plugin/skills/accept-paper-swarm-asset-checker/SKILL.md',
  'plugin/skills/accept-paper-swarm-lit-researcher/SKILL.md',
  'plugin/skills/accept-paper-swarm-lit-checker/SKILL.md',
  'plugin/skills/accept-paper-swarm-outline-planner/SKILL.md',
  'plugin/skills/accept-paper-swarm-draft-writer/SKILL.md',
  'plugin/skills/accept-paper-swarm-draft-checker/SKILL.md',
  'plugin/skills/accept-paper-swarm-latex-typesetter/SKILL.md',
  'plugin/skills/accept-paper-swarm-latex-checker/SKILL.md',
  'plugin/skills/accept-paper-swarm-sim-critic/SKILL.md',
  'plugin/skills/accept-paper-swarm-critic-checker/SKILL.md',
  'plugin/skills/accept-paper-swarm-paper-reviser/SKILL.md',
  'plugin/skills/accept-paper-swarm-revision-checker/SKILL.md',
  'plugin/skills/accept-paper-swarm-deai-checker/SKILL.md',
]);

function sha256Buf(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function sha256File(absPath) {
  return sha256Buf(fs.readFileSync(absPath));
}

function readRepoText(relLiteral) {
  return fs.readFileSync(path.join(REPO_ROOT, ...relLiteral.split('/')), 'utf8');
}

function snapshotTree(targetDir) {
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
        entries.push({ rel, kind: 'file', size: st.size, sha256: sha256File(full) });
      }
    }
  };
  walk(targetDir);
  return { exists: true, entries };
}

const IMPORT_TIME_REAL_HOME_SNAPSHOT = snapshotTree(REAL_USER_APS_HOME);
const SANDBOX_ENV_KEYS = [
  'SWARM_STATE_ROOT',
  'APS_STYLES_HOME',
  'APS_DIAGNOSTICS_HOME',
  'APS_HOME',
  'APS_FORCE_GLOBAL_HOME',
  'APS_ROLE',
  'APS_AGENT_ROLE',
  'PLUGIN_DATA',
];
const savedProcessEnv = {};
const tmpDirs = [];
let suiteSandboxRoot = '';
let beforeRealHomeSnapshot = null;

function allocTmp(prefix = 'v170-') {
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
  delete env.APS_FORCE_GLOBAL_HOME;
  if (!Object.hasOwn(extra, 'APS_ROLE')) delete env.APS_ROLE;
  if (!Object.hasOwn(extra, 'APS_AGENT_ROLE')) delete env.APS_AGENT_ROLE;
  return env;
}

function runRuntimeCli(args, { cwd = REPO_ROOT, env } = {}) {
  const useEnv = env || makeSandboxEnv();
  const r = spawnSync(process.execPath, [RUNTIME_CLI, ...args], {
    cwd,
    encoding: 'utf8',
    env: useEnv,
  });
  let json = null;
  try {
    json = JSON.parse((r.stdout || '').trim());
  } catch {
    json = null;
  }
  return { status: r.status, stdout: r.stdout || '', stderr: r.stderr || '', json };
}

function runPaperCliIsolated(args, { cwd = REPO_ROOT, env } = {}) {
  const useEnv = env || makeSandboxEnv();
  const r = spawnSync(process.execPath, [PAPER_CLI, ...args], {
    cwd,
    encoding: 'utf8',
    env: useEnv,
  });
  let json = null;
  try {
    json = JSON.parse((r.stdout || '').trim());
  } catch {
    json = null;
  }
  return { status: r.status, stdout: r.stdout || '', stderr: r.stderr || '', json };
}

before(() => {
  beforeRealHomeSnapshot = snapshotTree(REAL_USER_APS_HOME);
  assert.deepEqual(
    beforeRealHomeSnapshot,
    IMPORT_TIME_REAL_HOME_SNAPSHOT,
    'Module imports must not touch real ~/.accept-paper-swarm'
  );
  for (const k of SANDBOX_ENV_KEYS) savedProcessEnv[k] = process.env[k];
  suiteSandboxRoot = allocTmp('aps-v170-suite-');
  process.env.APS_HOME = path.join(suiteSandboxRoot, 'aps-home');
  process.env.APS_STYLES_HOME = path.join(process.env.APS_HOME, 'styles');
  process.env.APS_DIAGNOSTICS_HOME = path.join(process.env.APS_HOME, 'diagnostics');
  process.env.SWARM_STATE_ROOT = path.join(suiteSandboxRoot, 'state-root');
  delete process.env.APS_FORCE_GLOBAL_HOME;
  delete process.env.APS_ROLE;
  delete process.env.APS_AGENT_ROLE;
});

after(() => {
  for (const k of SANDBOX_ENV_KEYS) {
    if (savedProcessEnv[k] === undefined) delete process.env[k];
    else process.env[k] = savedProcessEnv[k];
  }
  for (const d of tmpDirs.splice(0)) rmrf(d);
  const afterRealHomeSnapshot = snapshotTree(REAL_USER_APS_HOME);
  assert.deepEqual(
    afterRealHomeSnapshot,
    beforeRealHomeSnapshot,
    'AC-170-04 VIOLATION: real ~/.accept-paper-swarm changed during test execution!'
  );
});

// =============================================================================================
// Section 1. AC-170-01 .. AC-170-04: Architecture Conservation, DFS Build Gate & Sandbox Isolation
// =============================================================================================

describe('AC-170-01 .. AC-170-04: v1.7.0 Foundation Conservation, DFS Gate, Registry Parity & Sandbox Isolation', () => {
  test('AC-170-01 & CSO L5-L7: 18 roles, 17 paper-tools subcommands, v1.7.0 manifests, AGENTS.md <= 2048B, sty SHA-256 & non-code asset contracts', () => {
    assert.equal(PAPER_SWARM_ROLES.length, 18);
    assert.equal(SUBCOMMANDS.length, 17);
    assert.ok(Array.isArray(ORCHESTRATOR_MODES) && ORCHESTRATOR_MODES.includes('bib-audit'));
    assert.equal(typeof apsRuntimeCli.hostInfo, 'function');
    assert.equal(typeof installMod.samePath, 'function');

    for (const rel of [...REQUIRED_NONCODE_ASSET_LITERALS, ...ROLE_SKILL_LITERALS]) {
      const abs = path.join(REPO_ROOT, ...rel.split('/'));
      assert.equal(fs.existsSync(abs), true, `Missing required asset: ${rel}`);
      assert.ok(fs.statSync(abs).size > 0, `Asset must be non-empty: ${rel}`);
    }

    const pkg = JSON.parse(readRepoText('package.json'));
    const pluginManifest = JSON.parse(readRepoText('plugin/plugin.json'));
    const exampleOwnership = JSON.parse(readRepoText('examples/swarm-ownership.example.json'));
    const tplManifest = JSON.parse(readRepoText('plugin/assets/templates/response-letter/template-manifest.json'));
    const stySha = sha256File(path.join(REPO_ROOT, 'plugin/assets/templates/response-letter/response-template.sty'));
    const agentsMd = readRepoText('plugin/rules/AGENTS.md');

    assert.equal(pkg.version, '1.8.0');
    assert.equal(pkg.dependencies, undefined, 'zero external npm runtime dependencies');
    assert.equal(pluginManifest.version, '1.8.0');
    assert.ok(Array.isArray(pluginManifest.suggestedPrompts) && pluginManifest.suggestedPrompts.length <= 3);
    assert.deepEqual(DEFAULT_OWNERSHIP, exampleOwnership);
    assert.equal(stySha, LOCKED_RESPONSE_STY_SHA256);
    assert.equal(tplManifest.stySha256, LOCKED_RESPONSE_STY_SHA256);

    // CSO L5: rules/AGENTS.md has no frontmatter and stays <= 2048 bytes
    assert.doesNotMatch(agentsMd, /^---/);
    assert.ok(Buffer.byteLength(agentsMd, 'utf8') <= 2048, `AGENTS.md exceeds 2048B (${Buffer.byteLength(agentsMd, 'utf8')})`);
    assert.match(agentsMd, /paper-revision/);
    assert.match(agentsMd, /swarm\{action:"model"\}/);
    assert.match(agentsMd, /active-style-profile\.md|style/i);

    const coordSkill = readRepoText('plugin/skills/accept-paper-swarm/SKILL.md');
    const briefsMd = readRepoText('plugin/skills/accept-paper-swarm/references/brief-templates.md');
    const playbooksMd = readRepoText('plugin/skills/accept-paper-swarm/references/collaboration-playbooks.md');
    const readmeMd = readRepoText('README.md');
    const archMd = readRepoText('ARCHITECTURE.md');
    const installMd = readRepoText('INSTALL.md');

    assert.match(coordSkill, /1\.8\.0/);
    assert.match(coordSkill, /\bstyle\b/);
    assert.match(coordSkill, /\bdoctor\b/);
    assert.match(coordSkill, /\bretro\b/);
    assert.match(briefsMd, /active-style-profile\.md|个人风格|STYLE/i);
    assert.match(playbooksMd, /retro|复盘|风格/i);
    assert.match(readmeMd, /1\.8\.0/);
    assert.match(archMd, /lib-style-profiles|lib-swarm-diagnostics|lib-retro-audit/);
    assert.match(installMd, /doctor|styles|diagnostics/i);

    for (const uninstRel of ['uninstall.ps1', 'uninstall.sh']) {
      const txt = readRepoText(uninstRel);
      assert.match(txt, /styles|diagnostics/i, `${uninstRel} should mention preserving styles/diagnostics`);
    }
    assert.ok(readRepoText('install.ps1').length > 20);
    assert.ok(readRepoText('install.sh').length > 20);

    // Verify 12 style-injected role SKILLs mention author style block & deai-checker documents pinhole
    const deaiSkill = readRepoText('plugin/skills/accept-paper-swarm-deai-checker/SKILL.md');
    assert.match(deaiSkill, /active-style-profile\.md/);
  });

  test('AC-170-02: validate-plugin three-color DFS zero-cycle check, comment-safe parser, layering purity & line-ceiling gates', () => {
    assert.equal(typeof validatePluginMod.validateHooksArchitectureContract, 'function');
    assert.equal(typeof validatePluginMod.parseRelativeHookImports, 'function');
    assert.ok(validatePluginMod.HOOK_ENTRYPOINTS instanceof Set);
    assert.ok(validatePluginMod.HOOK_MODULE_LINE_CEILINGS && typeof validatePluginMod.HOOK_MODULE_LINE_CEILINGS === 'object');

    // Comment & string literal safe import parser
    const parsedEdges = validatePluginMod.parseRelativeHookImports(
      [
        "// import './commented-out.mjs';",
        "/* export * from './block-comment.mjs'; */",
        "const s = \"import './inside-string.mjs'\";",
        "import { a } from './lib-swarm-scope.mjs';",
        "export { b } from './core/host-profile.mjs';",
        "async function lazy() { return import('./core/run-state.mjs'); }",
      ].join('\n'),
      'lib-sample.mjs'
    );
    assert.deepEqual(
      [...parsedEdges].sort(),
      ['core/host-profile.mjs', 'core/run-state.mjs', 'lib-swarm-scope.mjs']
    );

    // Current repository passes with cycles: []
    const repoErrors = [];
    const repoArch = validatePluginMod.validateHooksArchitectureContract(PLUGIN_DIR, repoErrors, []);
    assert.deepEqual(repoArch.cycles, []);
    assert.deepEqual(repoErrors, []);
    const fullRepo = validatePluginMod.validatePlugin(PLUGIN_DIR);
    assert.equal(fullRepo.ok, true, fullRepo.errors.join('; '));

    const cliRun = spawnSync(process.execPath, [VALIDATE_SCRIPT], { cwd: REPO_ROOT, encoding: 'utf8' });
    assert.equal(cliRun.status, 0, cliRun.stderr);
    assert.match(cliRun.stdout, /CYCLES:\s*\[\]/);

    // Synthetic fixture helper (copies plugin/ + examples/ into isolated temp repo)
    const makePluginFixture = (prefix) => {
      const repoTmp = allocTmp(prefix);
      const pDir = path.join(repoTmp, 'plugin');
      fs.cpSync(PLUGIN_DIR, pDir, { recursive: true });
      fs.cpSync(path.join(REPO_ROOT, 'examples'), path.join(repoTmp, 'examples'), { recursive: true });
      return pDir;
    };

    // 1. Cycle A <-> B rejected
    const cyclePlugin = makePluginFixture('v170-dfs-cycle-');
    writeRel(cyclePlugin, 'hooks/lib-cycle-a.mjs', "import { b } from './lib-cycle-b.mjs';\nexport const a = b;\n");
    writeRel(cyclePlugin, 'hooks/lib-cycle-b.mjs', "import { a } from './lib-cycle-a.mjs';\nexport const b = a;\n");
    const cycleRes = validatePluginMod.validatePlugin(cyclePlugin);
    assert.equal(cycleRes.ok, false);
    assert.ok(
      cycleRes.errors.some((e) => /circular ESM import cycle detected/i.test(e) && /lib-cycle-a\.mjs/.test(e)),
      `Expected cycle error, got: ${cycleRes.errors.join(' | ')}`
    );

    // 2. Layering violation (lib-*.mjs -> *-cli.mjs & R3 allowlist breach) rejected
    const layerPlugin = makePluginFixture('v170-layer-');
    writeRel(layerPlugin, 'hooks/lib-upward-bad.mjs', "import './aps-runtime-cli.mjs';\nexport const bad = 1;\n");
    const layerRes = validatePluginMod.validatePlugin(layerPlugin);
    assert.equal(layerRes.ok, false);
    assert.ok(
      layerRes.errors.some((e) => /layering violation/i.test(e) && /lib-upward-bad\.mjs/.test(e)),
      `Expected layering violation, got: ${layerRes.errors.join(' | ')}`
    );

    // 3. Line-budget ceiling breach rejected
    const bloatPlugin = makePluginFixture('v170-ceiling-');
    const bloatedSource = Array.from({ length: 260 }, (_, i) => `export const line_${i} = ${i};`).join('\n') + '\n';
    writeRel(bloatPlugin, 'hooks/pre-tool-write.mjs', bloatedSource);
    const bloatRes = validatePluginMod.validatePlugin(bloatPlugin);
    assert.equal(bloatRes.ok, false);
    assert.ok(
      bloatRes.errors.some((e) => /exceeds line ceiling/i.test(e) && /pre-tool-write\.mjs/.test(e)),
      `Expected line ceiling error, got: ${bloatRes.errors.join(' | ')}`
    );
  });

  test('AC-170-03: 5-registry 18-role SSOT parity check passes on repo and rejects missing-role fixture', () => {
    assert.equal(typeof validatePluginMod.validateRoleRegistryParity, 'function');
    const expectedSet = [...PAPER_SWARM_ROLES].sort();
    assert.deepEqual(Object.keys(DEFAULT_OWNERSHIP).sort(), expectedSet);
    assert.deepEqual(Object.keys(ROLE_CONTRACTS).sort(), expectedSet);
    assert.deepEqual(Object.keys(ROLE_SUMMARIES).sort(), expectedSet);
    assert.deepEqual(Object.keys(ROLE_LIMITS).sort(), expectedSet);

    const parityErrors = [];
    validatePluginMod.validateRoleRegistryParity(PLUGIN_DIR, parityErrors);
    assert.deepEqual(parityErrors, []);

    // Remove one specialist skill folder & corrupt examples/swarm-ownership.example.json in fixture
    const repoTmp = allocTmp('v170-parity-');
    const pDir = path.join(repoTmp, 'plugin');
    fs.cpSync(PLUGIN_DIR, pDir, { recursive: true });
    fs.cpSync(path.join(REPO_ROOT, 'examples'), path.join(repoTmp, 'examples'), { recursive: true });
    rmrf(path.join(pDir, 'skills', `${SLUG}-sim-critic`));
    const exPath = path.join(repoTmp, 'examples', 'swarm-ownership.example.json');
    const exObj = JSON.parse(fs.readFileSync(exPath, 'utf8'));
    delete exObj['deai-checker'];
    fs.writeFileSync(exPath, JSON.stringify(exObj, null, 2));

    const brokenRes = validatePluginMod.validatePlugin(pDir);
    assert.equal(brokenRes.ok, false);
    assert.ok(
      brokenRes.errors.some((e) => /sim-critic/.test(e)) && brokenRes.errors.some((e) => /deai-checker/.test(e)),
      `Expected missing role parity errors, got: ${brokenRes.errors.join(' | ')}`
    );
  });

  test('AC-170-04: K2 resolveApsUserHome 5-tier priority ignores PLUGIN_DATA and keeps real HOME untouched', () => {
    assert.deepEqual([...APS_HOME_KINDS], ['root', 'styles', 'diagnostics', 'receipt', 'state']);
    assert.throws(() => resolveApsUserHome({ kind: 'invalid-kind' }), TypeError);

    const base = allocTmp('v170-k2-');
    // Tier 1: Explicit APS_STYLES_HOME / APS_DIAGNOSTICS_HOME override APS_HOME
    const t1Env = {
      APS_HOME: path.join(base, 'aps-root'),
      APS_STYLES_HOME: path.join(base, 'custom-styles'),
      APS_DIAGNOSTICS_HOME: path.join(base, 'custom-diag'),
    };
    assert.equal(apsHomeMode({ env: t1Env }), 'explicit');
    assert.equal(resolveApsUserHome({ kind: 'styles', env: t1Env }), path.resolve(t1Env.APS_STYLES_HOME));
    assert.equal(resolveApsUserHome({ kind: 'diagnostics', env: t1Env }), path.resolve(t1Env.APS_DIAGNOSTICS_HOME));
    assert.equal(resolveApsUserHome({ kind: 'receipt', env: t1Env }), path.join(path.resolve(t1Env.APS_HOME), 'install-receipt.json'));

    // Tier 3: Non-default SWARM_STATE_ROOT -> sandbox (<SSR>/global-styles, global-diagnostics, install-receipt.json)
    const ssr = path.join(base, 'sandbox-ssr');
    const t3Env = { SWARM_STATE_ROOT: ssr, PLUGIN_DATA: path.join(base, 'ignored-plugin-data') };
    assert.equal(apsHomeMode({ env: t3Env }), 'sandbox');
    assert.equal(resolveApsUserHome({ kind: 'styles', env: t3Env }), path.join(ssr, 'global-styles'));
    assert.equal(resolveApsUserHome({ kind: 'diagnostics', env: t3Env }), path.join(ssr, 'global-diagnostics'));
    assert.equal(resolveApsUserHome({ kind: 'receipt', env: t3Env }), path.join(ssr, 'install-receipt.json'));
    assert.equal(resolveApsUserHome({ kind: 'state', env: t3Env }), ssr);

    // Tier 4: NODE_TEST_CONTEXT fallback even when SWARM_STATE_ROOT is unset and PLUGIN_DATA is set (K2)
    const t4Env = { NODE_TEST_CONTEXT: 'child-v8', PLUGIN_DATA: path.join(base, 'plugin-data-must-not-split') };
    assert.equal(apsHomeMode({ env: t4Env }), 'test');
    assert.ok(resolveApsUserHome({ kind: 'styles', env: t4Env }).startsWith(os.tmpdir()));
    assert.ok(!resolveApsUserHome({ kind: 'styles', env: t4Env }).includes('plugin-data-must-not-split'));

    // Tier 5: Pure resolution check of real mode (no writes!)
    const t5Env = { APS_FORCE_GLOBAL_HOME: '1' };
    assert.equal(apsHomeMode({ env: t5Env }), 'real');
    assert.equal(resolveApsUserHome({ kind: 'root', env: t5Env }), REAL_USER_APS_HOME);
  });
});

// =============================================================================================
// Section 2. AC-170-05 .. AC-170-12: Pluggable Multi-Author Personal Writing Style Profiles
// =============================================================================================

function hostPreToolDecision(host, payload, env) {
  const out = runHook({ host, event: 'pre-tool', payload, env });
  assert.equal(out.exitCode, 0);
  if (!out.stdout) return { denied: false, reason: '', raw: '' };
  const parsed = JSON.parse(out.stdout);
  if (host === 'gemini-cli') {
    return { denied: parsed.decision === 'deny', reason: parsed.reason || '', raw: out.stdout };
  }
  return {
    denied: parsed?.hookSpecificOutput?.permissionDecision === 'deny',
    reason: parsed?.hookSpecificOutput?.permissionDecisionReason || '',
    raw: out.stdout,
  };
}

describe('AC-170-05 .. AC-170-12: Pluggable Multi-Author Style Profiles, 5 Anti-Bloat Locks & Blind De-AI Pinhole', () => {
  test('AC-170-05: global + inputs/author-styles drop-in discovery without registration, Nil empty list, same-ID project precedence & corrupt JSON warnings', () => {
    const sb = allocTmp('v170-ac05-');
    const env = makeSandboxEnv(sb);
    const ws = path.join(sb, 'ws');
    fs.mkdirSync(ws, { recursive: true });

    // Nil path: neither stylesHome nor inputs/author-styles exists
    const emptyRes = runRuntimeCli(['style', 'list', '--cwd', ws, '--json'], { cwd: ws, env });
    assert.equal(emptyRes.status, 0, emptyRes.stderr);
    assert.deepEqual(emptyRes.json.profiles, []);
    assert.deepEqual(emptyRes.json.warnings, []);

    // Direct file drop-in without index.json or CLI registration
    const globalDrop = {
      schema: STYLE_SCHEMA,
      id: 'shared-team',
      label: 'Global Shared Style',
      description: 'Global variant',
      updatedAt: '2026-12-22',
      generation: 1,
      clonedFrom: null,
      rules: [{ id: 'R-01', scope: 'prose', rule: '全局风格：正文陈述实验结果一律使用完整英文从句，不滥用破碎符号。' }],
    };
    const projectDrop = {
      schema: STYLE_SCHEMA,
      id: 'shared-team',
      label: 'Project Shared Style',
      description: 'Project inputs/author-styles variant',
      updatedAt: '2026-12-22',
      generation: 2,
      clonedFrom: null,
      rules: [
        { id: 'R-01', scope: 'prose', rule: '项目风格：正文陈述实验结果一律使用自然英文从句直述，禁止堆砌斜杠。' },
        { id: 'R-02', scope: 'structure-rigor', rule: '摘要首句直接点明具体技术瓶颈与失效条件，严禁空泛行业套话。' },
      ],
    };
    writeRel(env.APS_STYLES_HOME, 'shared-team.style.json', globalDrop);
    writeRel(env.APS_STYLES_HOME, 'corrupt-handcopy.style.json', '{ "schema": "aps-style-profile/1", broken json ');
    writeRel(ws, 'inputs/author-styles/shared-team.style.json', projectDrop);
    writeRel(ws, 'inputs/author-styles/advisor-wang.style.json', {
      schema: STYLE_SCHEMA,
      id: 'advisor-wang',
      label: '王老师严谨行文风格',
      description: '强调折中代价透明披露',
      updatedAt: '2026-12-22',
      generation: 1,
      clonedFrom: null,
      rules: [{ id: 'R-01', scope: 'figure-table', rule: '汇报精度提升时必须同句交代耗时或参数折中代价，禁止单向报喜。' }],
    });

    const listRes = runRuntimeCli(['style', 'list', '--cwd', ws, '--json'], { cwd: ws, env });
    assert.equal(listRes.status, 0, listRes.stderr);
    assert.equal(listRes.json.profiles.length, 3, 'both project and global profiles discovered');
    assert.ok(listRes.json.profiles.some((p) => p.id === 'advisor-wang' && p.source === 'project' && p.ruleCount === 1));
    assert.ok(listRes.json.profiles.some((p) => p.id === 'shared-team' && p.source === 'project' && p.ruleCount === 2));
    assert.ok(listRes.json.profiles.some((p) => p.id === 'shared-team' && p.source === 'global' && p.ruleCount === 1));
    assert.ok(
      listRes.json.warnings.some((w) => /corrupt-handcopy\.style\.json/.test(w.file || '')),
      `Expected corrupt JSON warning, got: ${JSON.stringify(listRes.json.warnings)}`
    );

    // Same-ID resolution defaults to project without overwriting global
    const loadedDefault = loadStyleProfile({ id: 'shared-team', cwd: ws, env });
    assert.equal(loadedDefault.source, 'project');
    assert.equal(loadedDefault.profile.rules.length, 2);
    const loadedGlobal = loadStyleProfile({ id: 'shared-team', source: 'global', cwd: ws, env });
    assert.equal(loadedGlobal.source, 'global');
    assert.equal(loadedGlobal.profile.rules.length, 1);
  });

  test('AC-170-06: aps-runtime-cli style all 11 lifecycle actions, exit codes 0/1/2, L1 --out boundary & project read-only protection', () => {
    const sb = allocTmp('v170-ac06-');
    const env = makeSandboxEnv(sb);
    const ws = path.join(sb, 'ws');
    fs.mkdirSync(ws, { recursive: true });
    writeRel(ws, 'inputs/author-styles/readonly-proj.style.json', {
      schema: STYLE_SCHEMA,
      id: 'readonly-proj',
      label: 'Readonly Project Style',
      description: 'Read-only in Zone 1',
      updatedAt: '2026-12-22',
      generation: 1,
      clonedFrom: null,
      rules: [],
    });

    // 1. create (0-rule start + companion .md; duplicate -> exit 1; bad args -> exit 2 / reserved -> exit 1/2)
    const c1 = runRuntimeCli(['style', 'create', '--id', 'bruce-clean', '--label', 'Bruce Clean Style', '--json'], { cwd: ws, env });
    assert.equal(c1.status, 0, c1.stderr);
    assert.deepEqual(c1.json.profile.rules, []);
    assert.equal(fs.existsSync(path.join(env.APS_STYLES_HOME, 'bruce-clean.style.json')), true);
    assert.equal(fs.existsSync(path.join(env.APS_STYLES_HOME, 'bruce-clean.md')), true);
    assert.equal(runRuntimeCli(['style', 'create', '--id', 'bruce-clean', '--label', 'Dup', '--json'], { cwd: ws, env }).status, 1);
    assert.notEqual(runRuntimeCli(['style', 'create', '--id', 'none', '--label', 'Reserved'], { cwd: ws, env }).status, 0);
    assert.equal(runRuntimeCli(['style', 'create'], { cwd: ws, env }).status, 2);

    // Populate 1 rule via applyStyleOps so we can test show/inject/export/import/clone/rollback
    applyStyleOps({
      id: 'bruce-clean',
      ops: [{ op: 'ADD', scope: 'prose', rule: '正文描述实验增益时一律用自然英文从句直述，禁止用斜杠拼接指标。' }],
      env,
    });

    // 2. list & 3. set-default (--id & --clear, conflicting flags -> exit 2)
    assert.equal(runRuntimeCli(['style', 'set-default', '--id', 'bruce-clean', '--json'], { cwd: ws, env }).status, 0);
    const listed = runRuntimeCli(['style', 'list', '--cwd', ws, '--json'], { cwd: ws, env });
    assert.equal(listed.status, 0);
    assert.equal(listed.json.defaultStyleId, 'bruce-clean');
    assert.ok(listed.json.profiles.find((p) => p.id === 'bruce-clean')?.isDefault === true);
    assert.equal(runRuntimeCli(['style', 'set-default', '--id', 'bruce-clean', '--clear'], { cwd: ws, env }).status, 2);
    assert.equal(runRuntimeCli(['style', 'set-default', '--clear', '--json'], { cwd: ws, env }).status, 0);

    // 4. show (valid -> 0; missing -> 1 with available list)
    const shown = runRuntimeCli(['style', 'show', '--id', 'bruce-clean', '--cwd', ws, '--json'], { cwd: ws, env });
    assert.equal(shown.status, 0);
    assert.equal(shown.json.profile.rules.length, 1);
    const missShow = runRuntimeCli(['style', 'show', '--id', 'no-such-style', '--cwd', ws, '--json'], { cwd: ws, env });
    assert.equal(missShow.status, 1);
    assert.equal(missShow.json.code, 'STYLE_NOT_FOUND');

    // 5. select & 6. inject (--id vs --none vs missing args exit 2)
    assert.equal(runRuntimeCli(['style', 'select', '--cwd', ws], { cwd: ws, env }).status, 2);
    const selActive = runRuntimeCli(['style', 'select', '--id', 'bruce-clean', '--cwd', ws, '--mode', 'A', '--json'], { cwd: ws, env });
    assert.equal(selActive.status, 0, selActive.stderr);
    assert.equal(selActive.json.state, 'LOCKED_ACTIVE');
    const injText = runRuntimeCli(['style', 'inject', '--cwd', ws, '--role', 'draft-writer'], { cwd: ws, env });
    assert.equal(injText.status, 0);
    assert.match(injText.stdout, /【作者个人风格包 · Bruce Clean Style（bruce-clean/);
    assert.match(injText.stdout, /\[R-01 · prose\]/);

    const selNone = runRuntimeCli(['style', 'select', '--none', '--cwd', ws, '--mode', 'A', '--json'], { cwd: ws, env });
    assert.equal(selNone.status, 0);
    assert.equal(selNone.json.state, 'LOCKED_NONE');
    const injEmpty = runRuntimeCli(['style', 'inject', '--cwd', ws, '--role', 'draft-writer'], { cwd: ws, env });
    assert.equal(injEmpty.status, 0);
    assert.equal(injEmpty.stdout, '');

    // 7. export (inside cwd -> 0; L1 outside cwd -> exit 2)
    const expOk = runRuntimeCli(['style', 'export', '--id', 'bruce-clean', '--out', 'exports/bruce.style.json', '--cwd', ws, '--json'], {
      cwd: ws,
      env,
    });
    assert.equal(expOk.status, 0, expOk.stderr);
    assert.equal(fs.existsSync(path.join(ws, 'exports', 'bruce.style.json')), true);
    const expEscape = runRuntimeCli(['style', 'export', '--id', 'bruce-clean', '--out', '../outside.style.json', '--cwd', ws, '--json'], {
      cwd: ws,
      env,
    });
    assert.equal(expEscape.status, 2, 'L1 out-of-cwd export must exit 2');

    // 8. import (--as rename -> 0; duplicate without --overwrite -> exit 1)
    const impOk = runRuntimeCli(
      ['style', 'import', '--in', path.join(ws, 'exports', 'bruce.style.json'), '--as', 'imported-bruce', '--cwd', ws, '--json'],
      { cwd: ws, env }
    );
    assert.equal(impOk.status, 0, impOk.stderr);
    assert.equal(
      runRuntimeCli(
        ['style', 'import', '--in', path.join(ws, 'exports', 'bruce.style.json'), '--as', 'imported-bruce', '--cwd', ws, '--json'],
        { cwd: ws, env }
      ).status,
      1
    );

    // 9. clone (--from project or global -> 0, source unchanged)
    const projShaBefore = sha256File(path.join(ws, 'inputs', 'author-styles', 'readonly-proj.style.json'));
    const cloned = runRuntimeCli(['style', 'clone', '--from', 'readonly-proj', '--to', 'my-derived', '--cwd', ws, '--json'], {
      cwd: ws,
      env,
    });
    assert.equal(cloned.status, 0, cloned.stderr);
    assert.equal(cloned.json.profile.clonedFrom, 'readonly-proj');
    assert.equal(sha256File(path.join(ws, 'inputs', 'author-styles', 'readonly-proj.style.json')), projShaBefore);

    // 10. rollback (bruce-clean has gen-001 from before applyStyleOps -> restores 0 rules; my-derived has 0 snapshots -> exit 1)
    const rbFail = runRuntimeCli(['style', 'rollback', '--id', 'my-derived', '--json'], { cwd: ws, env });
    assert.equal(rbFail.status, 1);
    const rbOk = runRuntimeCli(['style', 'rollback', '--id', 'bruce-clean', '--json'], { cwd: ws, env });
    assert.equal(rbOk.status, 0, rbOk.stderr);
    assert.equal(loadStyleProfile({ id: 'bruce-clean', source: 'global', env }).profile.rules.length, 0);

    // 11. delete (project read-only -> exit 1 STYLE_PROJECT_READONLY; global -> exit 0 + pre-delete snapshot archived)
    const delProj = runRuntimeCli(['style', 'delete', '--id', 'readonly-proj', '--cwd', ws, '--json'], { cwd: ws, env });
    assert.equal(delProj.status, 1);
    assert.equal(delProj.json.code, 'STYLE_PROJECT_READONLY');
    assert.equal(fs.existsSync(path.join(ws, 'inputs', 'author-styles', 'readonly-proj.style.json')), true);

    const delGlobal = runRuntimeCli(['style', 'delete', '--id', 'imported-bruce', '--json'], { cwd: ws, env });
    assert.equal(delGlobal.status, 0, delGlobal.stderr);
    assert.equal(fs.existsSync(path.join(env.APS_STYLES_HOME, 'imported-bruce.style.json')), false);
    assert.equal(fs.existsSync(path.join(env.APS_STYLES_HOME, 'imported-bruce.md')), false);
    assert.ok(fs.readdirSync(path.join(env.APS_STYLES_HOME, 'snapshots', 'imported-bruce')).some((f) => /^gen-\d+\.style\.json$/.test(f)));
  });

  test('AC-170-07: cross-author A -> B -> C sharing/cloning and hard blocks on privacy paths/secrets & paper-specific spoilers', () => {
    const sb = allocTmp('v170-ac07-');
    const envA = makeSandboxEnv(path.join(sb, 'authorA'));
    const envB = makeSandboxEnv(path.join(sb, 'authorB'));
    const envC = makeSandboxEnv(path.join(sb, 'authorC'));
    const sharedDir = path.join(sb, 'shared-box');
    fs.mkdirSync(sharedDir, { recursive: true });

    // Author A creates, populates universal rule, and exports
    createStyleProfile({ id: 'alice-rigor', label: 'Alice Rigor', env: envA });
    applyStyleOps({
      id: 'alice-rigor',
      ops: [{ op: 'ADD', scope: 'structure-rigor', rule: '方法章开篇必须先界定形式化符号与问题假设，再展开推导步骤。' }],
      env: envA,
    });
    const aExport = path.join(sharedDir, 'alice.style.json');
    exportStyleProfile({ id: 'alice-rigor', outPath: aExport, cwd: sharedDir, env: envA });

    // Author B imports as collaborator-a, clones to bob-variant, adds rule without touching collaborator-a, exports to C
    importStyleProfile({ inPath: aExport, asId: 'collaborator-a', cwd: sharedDir, env: envB });
    const collabBeforeSha = sha256File(path.join(envB.APS_STYLES_HOME, 'collaborator-a.style.json'));
    cloneStyleProfile({ fromId: 'collaborator-a', toId: 'bob-variant', label: 'Bob Derived Style', cwd: sharedDir, env: envB });
    applyStyleOps({
      id: 'bob-variant',
      ops: [{ op: 'ADD', scope: 'rebuttal', rule: '审稿回信首段先正面给出修改结论与定位，不写冗长客套寒暄。' }],
      env: envB,
    });
    assert.equal(sha256File(path.join(envB.APS_STYLES_HOME, 'collaborator-a.style.json')), collabBeforeSha);

    const bExport = path.join(sharedDir, 'bob.style.json');
    exportStyleProfile({ id: 'bob-variant', outPath: bExport, cwd: sharedDir, env: envB });
    const cImported = importStyleProfile({ inPath: bExport, asId: 'team-consensus', cwd: sharedDir, env: envC });
    assert.equal(cImported.profile.rules.length, 2);

    // Hard block 1: STYLE_PRIVACY_VIOLATION (personal paths & credentials, zero raw secret echo)
    const privacyPayloads = [
      '参考 C:\\Users\\aliceSecret\\styles\\note 中的句式写法。',
      '参考 /Users/bobSecret/Dropbox/rules 中的句式写法。',
      '参考 /home/charlieSecret/lab/guide 中的句式写法。',
      '调用密钥 sk-proj-SecretKeyValue1234567890abcdef 进行润色。',
      '携带令牌 ghp_SecretGitHubPatToken1234567890abcd 访问。',
      '使用凭证 AKIAIOSFODNN7EXAMPLE 读取配置。',
      '请求头附带 Bearer eyJhbGciOiJIUzI1NiJ9.SuperSecretPayload 认证。',
      '配置项 api_key=my_ultra_secret_credential_998877 禁用。',
      '哈希密钥 0123456789abcdef0123456789abcdef 严禁出现。',
    ];
    for (const badRule of privacyPayloads) {
      assert.throws(
        () =>
          applyStyleOps({
            id: 'alice-rigor',
            ops: [{ op: 'ADD', scope: 'prose', rule: badRule }],
            env: envA,
          }),
        (err) => {
          assert.equal(err.code, 'STYLE_PRIVACY_VIOLATION', `Expected STYLE_PRIVACY_VIOLATION for: ${badRule}`);
          assert.ok(!err.message.includes('aliceSecret') && !err.message.includes('SuperSecretPayload'));
          return true;
        }
      );
    }

    // Hard block 2: STYLE_PAPER_SPECIFIC_SPOILER (protecting blind deai-checker from manuscript spoilers)
    const spoilerPayloads = [
      '修改 method.tex 时必须保持段落紧凑。',
      '图表统一参考 arch.pdf 与 results.csv 的配色。',
      '文献库 refs.bib 与脚本 train.py 命名保持一致。',
      '正文中引用 fig:pipeline 与 tab:ablation 时不加括号。',
      '公式 eq:surrogate 与章节 sec:intro 保持符号统一。',
      '句末文献引用如 \\cite{vaswani2017attention} 置于标点前。',
      '针对 Reviewer #2 的质疑统一采用三段式回答。',
      '回复 R2-Q3 时优先给出消融表对比。',
      '主实验准确率必须达到 94.3% 以上方可强调优势。',
      '显著性检验统一写为 p = 0.003 的精确形式。',
    ];
    for (const spoilerRule of spoilerPayloads) {
      const badFile = path.join(sharedDir, 'spoiler.style.json');
      fs.writeFileSync(
        badFile,
        JSON.stringify({
          schema: STYLE_SCHEMA,
          id: 'spoiler-pack',
          label: 'Spoiler Pack',
          description: 'Clean desc',
          updatedAt: '2026-12-22',
          generation: 1,
          clonedFrom: null,
          rules: [{ id: 'R-01', scope: 'prose', rule: spoilerRule }],
        })
      );
      assert.throws(
        () => importStyleProfile({ inPath: badFile, cwd: sharedDir, env: envC }),
        (err) => err.code === 'STYLE_PAPER_SPECIFIC_SPOILER',
        `Expected STYLE_PAPER_SPECIFIC_SPOILER for: ${spoilerRule}`
      );
    }
  });

  test('AC-170-08: Modes A / E / C support pre-write style selection while Modes B / D reject selection', () => {
    const sb = allocTmp('v170-ac08-');
    const env = makeSandboxEnv(sb);
    createStyleProfile({ id: 'mode-test', label: 'Mode Test Style', env });

    for (const mode of ['A', 'C', 'E', 'full-paper', 'writing-standards', 'paper-revision']) {
      const ws = path.join(sb, `ws-${mode}`);
      fs.mkdirSync(ws, { recursive: true });
      const res = runRuntimeCli(['style', 'select', '--id', 'mode-test', '--cwd', ws, '--mode', mode, '--json'], { cwd: ws, env });
      assert.equal(res.status, 0, `Mode ${mode} should allow style select: ${res.stderr}`);
      assert.equal(res.json.state, 'LOCKED_ACTIVE');
    }

    for (const bypassMode of ['B', 'D', 'pdf-markdown', 'bib-audit']) {
      const ws = path.join(sb, `ws-bypass-${bypassMode}`);
      fs.mkdirSync(ws, { recursive: true });
      const res = runRuntimeCli(['style', 'select', '--id', 'mode-test', '--cwd', ws, '--mode', bypassMode, '--json'], {
        cwd: ws,
        env,
      });
      assert.equal(res.status, 1, `Mode ${bypassMode} must reject style select with exit 1`);
      assert.equal(res.json.code, 'STYLE_SELECTION_NOT_APPLICABLE');
      assert.equal(fs.existsSync(path.join(ws, ACTIVE_STYLE_JSON_REL)), false);
    }
  });

  test('AC-170-09: wsA/wsB concurrent physical isolation, K6 ledger seal & 4-host + shell + CLI Worker write block', () => {
    const sb = allocTmp('v170-ac09-');
    const env = makeSandboxEnv(sb);
    const wsA = path.join(sb, 'wsA');
    const wsB = path.join(sb, 'wsB');
    fs.mkdirSync(wsA, { recursive: true });
    fs.mkdirSync(wsB, { recursive: true });
    atomicWriteJson(path.join(wsA, `.${SLUG}`, 'ownership.json'), buildDefaultOwnership());

    createStyleProfile({ id: 'style-a', label: 'Style A', env });
    applyStyleOps({
      id: 'style-a',
      ops: [{ op: 'ADD', scope: 'prose', rule: '工作区甲冻结规则：一律用主动语态陈述核心算法贡献。' }],
      env,
    });
    createStyleProfile({ id: 'style-b', label: 'Style B', env });
    applyStyleOps({
      id: 'style-b',
      ops: [{ op: 'ADD', scope: 'prose', rule: '工作区乙冻结规则：一律用客观被动语态陈述对比实验观测。' }],
      env,
    });

    selectActiveStyle({ cwd: wsA, id: 'style-a', mode: 'A', env });
    selectActiveStyle({ cwd: wsB, id: 'style-b', mode: 'E', env });

    // Mutate global style-a AFTER wsA locked its snapshot
    applyStyleOps({
      id: 'style-a',
      ops: [{ op: 'UPDATE', ruleId: 'R-01', scope: 'prose', rule: '全局后续改写：这句新规则绝不能串味污染已锁定的工作区甲快照。' }],
      env,
    });

    const injA = renderStyleInjection({ cwd: wsA, role: 'draft-writer' });
    const injB = renderStyleInjection({ cwd: wsB, role: 'paper-reviser' });
    assert.match(injA, /工作区甲冻结规则/);
    assert.doesNotMatch(injA, /全局后续改写/);
    assert.match(injB, /工作区乙冻结规则/);
    assert.doesNotMatch(injB, /工作区甲冻结规则/);

    // K6 Ledger seal check
    assert.equal(isLedgerWriteSealed({ cwd: wsA, rel: ACTIVE_STYLE_JSON_REL, env }), true);
    assert.equal(isLedgerWriteSealed({ cwd: wsA, rel: ACTIVE_STYLE_MD_REL, env }), true);

    // 4-Host PreToolUse + shell-guard + CLI APS_ROLE physical block on Worker writing active-style-profile.*
    const writerTranscript = writeTranscript(path.join(sb, 'draft-writer.jsonl'), workerSteps('draft-writer'));
    for (const relTarget of [ACTIVE_STYLE_JSON_REL, ACTIVE_STYLE_MD_REL]) {
      const agy = evaluateAntigravityPreTool(
        {
          conversationId: 'conv-ac09-writer',
          transcriptPath: writerTranscript,
          cwd: wsA,
          toolCall: { name: 'write_file', args: { Path: path.join(wsA, ...relTarget.split('/')) } },
        },
        env
      );
      assert.equal(agy.decision, 'deny', `Antigravity must block worker write to ${relTarget}`);

      const cc = hostPreToolDecision(
        'claude-code',
        {
          session_id: 'cc-ac09',
          cwd: wsA,
          tool_name: 'Write',
          tool_input: { file_path: relTarget, content: 'hack' },
          agent_type: `${SLUG}:aps-draft-writer`,
        },
        env
      );
      assert.equal(cc.denied, true, `Claude Write must block worker write to ${relTarget}`);

      const cx = hostPreToolDecision(
        'codex',
        {
          session_id: 'cx-ac09',
          cwd: wsA,
          tool_name: 'Write',
          tool_input: { file_path: relTarget, content: 'hack' },
          agent_id: 'cx-w1',
          agent_type: 'aps-paper-reviser',
        },
        env
      );
      assert.equal(cx.denied, true, `Codex Write must block worker write to ${relTarget}`);

      registerSessionRole({ sessionId: 'gem-ac09', role: 'draft-writer', host: 'gemini-cli', env });
      const gm = hostPreToolDecision(
        'gemini-cli',
        {
          session_id: 'gem-ac09',
          cwd: wsA,
          tool_name: 'write_file',
          tool_input: { file_path: relTarget, content: 'hack' },
        },
        env
      );
      assert.equal(gm.denied, true, `Gemini write_file must block worker write to ${relTarget}`);
      unregisterSessionRole({ sessionId: 'gem-ac09', env });

      const sh = evaluateShellCommand({
        command: `echo tampered > ${relTarget}`,
        cwd: wsA,
        role: 'draft-writer',
      });
      assert.equal(sh.allowed, false, `shell-guard must block worker redirection to ${relTarget}`);
    }

    // Worker invoking CLI mutating style actions blocked in both shell-guard and CLI runtime
    const shCli = evaluateShellCommand({
      command: `node plugin/hooks/aps-runtime-cli.mjs style select --cwd . --none`,
      cwd: wsA,
      role: 'draft-writer',
    });
    assert.equal(shCli.allowed, false);
    assert.match(shCli.reason, /Control-Plane TCB Guard/);

    const workerEnv = { ...env, APS_ROLE: 'draft-writer' };
    const cliDenied = runRuntimeCli(['style', 'select', '--cwd', wsA, '--none', '--json'], { cwd: wsA, env: workerEnv });
    assert.equal(cliDenied.status, 1);
    assert.equal(cliDenied.json.code, 'FORBIDDEN_WORKER_RETRO_ACTION');
  });

  test('AC-170-10: 12-role writer+checker dual-end injection matrix, 6 zero-token roles & blind deai-checker 4-host pinhole', () => {
    const sb = allocTmp('v170-ac10-');
    const env = makeSandboxEnv(sb);
    const ws = path.join(sb, 'ws');
    fs.mkdirSync(ws, { recursive: true });
    atomicWriteJson(path.join(ws, `.${SLUG}`, 'ownership.json'), buildDefaultOwnership());

    createStyleProfile({ id: 'matrix-four', label: 'Four-Scope Matrix', env });
    applyStyleOps({
      id: 'matrix-four',
      ops: [
        { op: 'ADD', scope: 'prose', rule: '行文铁律：正文所有对比提升一律用完整从句平实直述。' },
        { op: 'ADD', scope: 'figure-table', rule: '图表铁律：题注保持单句精炼并把单位统一写入表头列。' },
        { op: 'ADD', scope: 'structure-rigor', rule: '结构铁律：每节首段直奔核心命题与边界假设不绕弯子。' },
        { op: 'ADD', scope: 'rebuttal', rule: '回信铁律：逐点回复首句直接给出修改结论与章节落点。' },
      ],
      env,
    });
    selectActiveStyle({ cwd: ws, id: 'matrix-four', mode: 'E', env });

    // Writer <-> Checker exact parity across all 18 roles + sharded role normalization
    const writerDraft = renderStyleInjection({ cwd: ws, role: 'draft-writer-2' });
    const checkerDraft = renderStyleInjection({ cwd: ws, role: 'draft-checker' });
    assert.equal(writerDraft, checkerDraft);
    assert.match(writerDraft, /prose/);
    assert.match(writerDraft, /figure-table/);
    assert.match(writerDraft, /structure-rigor/);
    assert.doesNotMatch(writerDraft, /rebuttal/);

    assert.equal(renderStyleInjection({ cwd: ws, role: 'style-builder' }), renderStyleInjection({ cwd: ws, role: 'style-checker' }));
    assert.equal(renderStyleInjection({ cwd: ws, role: 'paper-reviser' }), renderStyleInjection({ cwd: ws, role: 'revision-checker' }));
    assert.match(renderStyleInjection({ cwd: ws, role: 'paper-reviser' }), /rebuttal/);
    assert.equal(renderStyleInjection({ cwd: ws, role: 'latex-typesetter' }), renderStyleInjection({ cwd: ws, role: 'latex-checker' }));
    assert.match(renderStyleInjection({ cwd: ws, role: 'sim-critic' }), /structure-rigor/);
    assert.doesNotMatch(renderStyleInjection({ cwd: ws, role: 'sim-critic' }), /prose/);
    assert.match(renderStyleInjection({ cwd: ws, role: 'critic-checker' }), /rebuttal/);

    // Blind deai-checker strictly receives ONLY prose + figure-table (ignores scopes override!)
    const deaiInj = renderStyleInjection({ cwd: ws, role: 'deai-checker-1', scopes: ['rebuttal', 'structure-rigor'] });
    assert.match(deaiInj, /\[R-01 · prose\]/);
    assert.match(deaiInj, /\[R-02 · figure-table\]/);
    assert.doesNotMatch(deaiInj, /structure-rigor/);
    assert.doesNotMatch(deaiInj, /rebuttal/);

    // 6 non-prose extraction/bib roles receive '' (0 Token overhead)
    for (const zeroRole of ['pdf-reader', 'pdf-checker', 'asset-organizer', 'asset-checker', 'lit-researcher', 'lit-checker']) {
      assert.equal(renderStyleInjection({ cwd: ws, role: zeroRole }), '', `${zeroRole} must inject empty string`);
    }

    // Seed sensitive files in ws to verify blind deai-checker firewall pinhole
    writeRel(ws, 'work/00-intake/author-decisions.json', '{"decisions":[]}\n');
    writeRel(ws, AUTHOR_FEEDBACK_REL, '{"seq":1,"text":"secret"}\n');
    writeRel(ws, RETRO_CARD_REL, '# Retro\n');
    writeRel(ws, RETRO_PROPOSAL_REL, '{"schema":"aps-retro-proposal/1"}\n');
    writeRel(ws, 'work/05-outline/output/outline-blueprint.md', '# Outline\n');
    writeRel(ws, 'work/08-reviews/critics/critic-1.json', '{"score":3}\n');
    writeRel(ws, 'work/09-revisions/revision-contract.json', '{}');
    writeRel(ws, 'work/09-revisions/consistency-lock.json', '{}');
    writeRel(ws, 'work/09-revisions/baseline/baseline-profile.json', '{}');
    writeRel(ws, 'work/09-revisions/response-letter/main.tex', '% response');

    const deaiTranscript = writeTranscript(path.join(sb, 'deai-checker.jsonl'), workerSteps('deai-checker'));
    registerSessionRole({ sessionId: 'gem-deai-170', role: 'deai-checker', host: 'gemini-cli', env });

    // ALLOWED pinhole: read work/00-intake/active-style-profile.md across Antigravity, Claude, Gemini & safe shell inject
    const agyAllow = evaluateAntigravityPreTool(
      {
        conversationId: 'conv-deai-pinhole',
        transcriptPath: deaiTranscript,
        cwd: ws,
        toolCall: { name: 'read_file', args: { Path: path.join(ws, ...ACTIVE_STYLE_MD_REL.split('/')) } },
      },
      env
    );
    assert.equal(agyAllow.decision, 'allow', `Antigravity deai-checker pinhole read failed: ${agyAllow.reason}`);

    assert.equal(
      hostPreToolDecision(
        'claude-code',
        {
          session_id: 'cc-deai-170',
          cwd: ws,
          tool_name: 'Read',
          tool_input: { file_path: ACTIVE_STYLE_MD_REL },
          agent_type: `${SLUG}:aps-deai-checker`,
        },
        env
      ).denied,
      false
    );
    assert.equal(
      hostPreToolDecision(
        'gemini-cli',
        {
          session_id: 'gem-deai-170',
          cwd: ws,
          tool_name: 'read_file',
          tool_input: { file_path: ACTIVE_STYLE_MD_REL },
        },
        env
      ).denied,
      false
    );
    for (const safeCmd of [
      'node plugin/hooks/aps-runtime-cli.mjs style inject --cwd . --role deai-checker',
      'node plugin/hooks/aps-runtime-cli.mjs style inject --cwd .',
      `cat ${ACTIVE_STYLE_MD_REL}`,
    ]) {
      assert.equal(
        evaluateShellCommand({ command: safeCmd, cwd: ws, role: 'deai-checker', identityKind: 'worker' }).allowed,
        true,
        `deai-checker safe shell command should be allowed: ${safeCmd}`
      );
    }

    // BLOCKED for deai-checker: active-style-profile.json, feedback, RETRO_CARD, outline, reviews, contract, global styles, and writes!
    const forbiddenForDeai = [
      ACTIVE_STYLE_JSON_REL,
      'work/00-intake/author-decisions.json',
      AUTHOR_FEEDBACK_REL,
      RETRO_CARD_REL,
      RETRO_PROPOSAL_REL,
      'work/05-outline/output/outline-blueprint.md',
      'work/08-reviews/critics/critic-1.json',
      'work/09-revisions/revision-contract.json',
      'work/09-revisions/consistency-lock.json',
      'work/09-revisions/baseline/baseline-profile.json',
      'work/09-revisions/response-letter/main.tex',
      path.join(env.APS_STYLES_HOME, 'matrix-four.style.json'),
    ];
    for (const badPath of forbiddenForDeai) {
      const absBad = path.isAbsolute(badPath) ? badPath : path.join(ws, ...badPath.split('/'));
      const agyDeny = evaluateAntigravityPreTool(
        {
          conversationId: 'conv-deai-pinhole',
          transcriptPath: deaiTranscript,
          cwd: ws,
          toolCall: { name: 'read_file', args: { Path: absBad } },
        },
        env
      );
      assert.equal(agyDeny.decision, 'deny', `Antigravity must block deai-checker reading ${badPath}`);

      const ccDeny = hostPreToolDecision(
        'claude-code',
        {
          session_id: 'cc-deai-170',
          cwd: ws,
          tool_name: 'Read',
          tool_input: { file_path: badPath },
          agent_type: `${SLUG}:aps-deai-checker`,
        },
        env
      );
      assert.equal(ccDeny.denied, true, `Claude Read must block deai-checker reading ${badPath}`);
    }

    for (const badDeaiCmd of [
      'node plugin/hooks/aps-runtime-cli.mjs style inject --cwd . --role deai-checker --scopes rebuttal',
      'node plugin/hooks/aps-runtime-cli.mjs style inject --cwd . --role paper-reviser',
      'node plugin/hooks/aps-runtime-cli.mjs style show --id matrix-four',
      `cat ${ACTIVE_STYLE_JSON_REL}`,
      `cat ${AUTHOR_FEEDBACK_REL}`,
    ]) {
      assert.equal(
        evaluateShellCommand({ command: badDeaiCmd, cwd: ws, role: 'deai-checker', identityKind: 'worker' }).allowed,
        false,
        `deai-checker shell must block: ${badDeaiCmd}`
      );
      assert.equal(
        hostPreToolDecision(
          'claude-code',
          {
            session_id: 'cc-deai-sh-170',
            cwd: ws,
            tool_name: 'Bash',
            tool_input: { command: badDeaiCmd },
            agent_type: `${SLUG}:aps-deai-checker`,
          },
          env
        ).denied,
        true,
        `Claude Bash must block deai-checker: ${badDeaiCmd}`
      );
    }

    // Writing to active-style-profile.md is still denied for deai-checker (read-only pinhole!)
    assert.equal(
      evaluateWorkerWrite({ role: 'deai-checker', filePath: path.join(ws, ...ACTIVE_STYLE_MD_REL.split('/')), cwd: ws }).allowed,
      false
    );
    unregisterSessionRole({ sessionId: 'gem-deai-170', env });
  });

  test('AC-170-11 & AC-170-12: five anti-bloat hard locks (1..5), graduated-lint overlap hints, gen-NNN pruning & < 1s rollback', () => {
    const sb = allocTmp('v170-ac11-12-');
    const env = makeSandboxEnv(sb);

    // Lock 1: 0-rule clean start & 0 ops on empty signals
    const created = createStyleProfile({ id: 'locks-demo', label: 'Anti-Bloat Locks Demo', env });
    assert.equal(created.profile.rules.length, 0);
    assert.deepEqual(buildRetroProposal({ signals: {}, activeStyle: { state: 'LOCKED_ACTIVE', active: { profile: created.profile } } }).styleOps, []);

    // Lock 2: <= 90 chars single-line single-sentence allowed; > 90 chars, multiline/list, or multi-sentence rejected
    const exact90 = '严'.repeat(89) + '。';
    assert.equal(Array.from(exact90).length, 90);
    assert.equal(validateStyleRule(exact90, { scope: 'prose' }).ok, true);

    const tooLong91 = '严'.repeat(90) + '。';
    assert.throws(
      () => applyStyleOps({ id: 'locks-demo', ops: [{ op: 'ADD', scope: 'prose', rule: tooLong91 }], env }),
      (err) => err.code === 'STYLE_RULE_TOO_LONG'
    );
    for (const multiline of ['第一行规则\n第二行补充', '- 列表形式禁止入库']) {
      assert.throws(
        () => applyStyleOps({ id: 'locks-demo', ops: [{ op: 'ADD', scope: 'prose', rule: multiline }], env }),
        (err) => err.code === 'STYLE_RULE_MULTILINE'
      );
    }
    for (const multiSent of ['摘要首句点明痛点。第二句再讲方法。', 'State the bottleneck first. Then state the method.']) {
      assert.throws(
        () => applyStyleOps({ id: 'locks-demo', ops: [{ op: 'ADD', scope: 'prose', rule: multiSent }], env }),
        (err) => err.code === 'STYLE_RULE_MULTI_SENTENCE'
      );
    }

    // Lock 3: Duplicate topic / high Jaccard similarity blocks ADD (`STYLE_DUPLICATE_TOPIC_MUST_UPDATE`) -> forces in-place UPDATE (+0 count)
    applyStyleOps({
      id: 'locks-demo',
      ops: [{ op: 'ADD', scope: 'prose', rule: '严禁在正文中用圆括号塞实验数据，所有实验数据一律用英文从句直述。' }],
      env,
    });
    assert.throws(
      () =>
        applyStyleOps({
          id: 'locks-demo',
          ops: [{ op: 'ADD', scope: 'prose', rule: '严禁在正文中用圆括号、方括号或斜杠描述实验数据，一律用自然英文从句直述。' }],
          env,
        }),
      (err) => err.code === 'STYLE_DUPLICATE_TOPIC_MUST_UPDATE' && err.details?.ruleId === 'R-01'
    );
    const updatedInPlace = applyStyleOps({
      id: 'locks-demo',
      ops: [
        {
          op: 'UPDATE',
          ruleId: 'R-01',
          scope: 'prose',
          rule: '严禁在正文中用圆括号、方括号或斜杠描述实验数据，一律用自然英文从句平实直述。',
        },
      ],
      env,
    });
    assert.equal(updatedInPlace.profile.rules.length, 1, 'UPDATE keeps rule count +0');

    // Lock 4: Graduated-lint overlap detection (M3/M4 parens/slashes, T3 caption, etc.) + DELETE support
    const overlaps = detectGraduatedLintOverlap(updatedInPlace.profile);
    assert.ok(overlaps.length >= 1 && overlaps[0].ruleId === 'R-01' && overlaps[0].lintRules.length >= 1);

    // Lock 5: Cap at <= 15 rules + snapshot generation & pruning (keep 20) + < 1s rollback
    const distinctTopics = [
      ['prose', '连接词禁止连续三段使用相同转折副词开头。'],
      ['prose', '术语首次出现必须给出全称并在后文严格固定大小写。'],
      ['prose', '定性形容词必须紧跟可核查的机制解释而非空洞吹捧。'],
      ['prose', '被动语态与主动语态按主语职责区分且同段不混杂。'],
      ['figure-table', '所有表格表头必须显式标注物理量纲或无量纲说明。'],
      ['figure-table', '汇报精度提升时必须同句交代耗时或显存折中开销。'],
      ['figure-table', '曲线图图例顺序必须与正文叙述顺序保持严格一致。'],
      ['figure-table', '消融表首行固定放置完整模型以便逐行对照衰减幅度。'],
      ['structure-rigor', '引言贡献列表严格控制在三条以内且逐条绑定后续章节。'],
      ['structure-rigor', '方法章开篇先形式化定义输入输出张量再写算法流程。'],
      ['structure-rigor', '局限性小节必须坦诚交代极端分布下的失效边界条件。'],
      ['rebuttal', '审稿回信每条开头先给结论摘要再附修改段落定位。'],
      ['rebuttal', '不同审稿人提出同类质疑时独立完整作答不敷衍跳转。'],
      ['rebuttal', '礼貌致谢仅限首尾总括段且不在逐点答复内重复堆砌。'],
    ];
    for (const [sc, rl] of distinctTopics) {
      applyStyleOps({ id: 'locks-demo', ops: [{ op: 'ADD', scope: sc, rule: rl }], env });
    }
    const atCap = loadStyleProfile({ id: 'locks-demo', source: 'global', env }).profile;
    assert.equal(atCap.rules.length, STYLE_MAX_RULES);

    assert.throws(
      () =>
        applyStyleOps({
          id: 'locks-demo',
          ops: [{ op: 'ADD', scope: 'rebuttal', rule: '超出十五条上限的新增补充要求必须被硬锁直接拦截。' }],
          env,
        }),
      (err) => err.code === 'STYLE_RULE_CAP_EXCEEDED'
    );

    // Perform extra UPDATE mutations so total generations exceed 20, proving snapshot retention cap = 20
    for (let i = 0; i < 8; i++) {
      applyStyleOps({
        id: 'locks-demo',
        ops: [{ op: 'UPDATE', ruleId: 'R-15', scope: 'rebuttal', rule: `礼貌致谢仅限首尾总括段且不在逐点答复内重复寒暄（第${i + 1}版微调）。` }],
        env,
      });
    }
    const snapDir = path.join(env.APS_STYLES_HOME, 'snapshots', 'locks-demo');
    const snapFiles = fs.readdirSync(snapDir).filter((f) => /^gen-\d+\.style\.json$/.test(f));
    assert.ok(snapFiles.length <= STYLE_SNAPSHOT_KEEP && snapFiles.length >= 15);

    // DELETE works at cap and rollback restores previous generation in < 1s
    const afterDel = applyStyleOps({ id: 'locks-demo', ops: [{ op: 'DELETE', ruleId: 'R-15' }], env });
    assert.equal(afterDel.profile.rules.length, 14);

    const t0 = performance.now();
    const rb = rollbackStyleProfile({ id: 'locks-demo', env });
    const elapsedMs = performance.now() - t0;
    assert.ok(elapsedMs < 1000, `rollback took ${elapsedMs.toFixed(2)}ms (>= 1000ms)`);
    assert.equal(rb.profile.rules.length, 15);
    assert.match(fs.readFileSync(path.join(env.APS_STYLES_HOME, 'locks-demo.md'), 'utf8'), /R-15/);
  });
});

// =============================================================================================
// Section 3. AC-170-13 .. AC-170-18: Pre-Flight Doctor, Silent D1-D8 Blackbox, Redaction & 60KB Perf
// =============================================================================================

function makeFakeInstallerSandbox(prefix = 'v170-inst-') {
  const root = allocTmp(prefix);
  const home = path.join(root, 'home');
  fs.mkdirSync(home, { recursive: true });
  const cliLog = path.join(root, 'fake-cli.log');
  const fakeCli = path.join(root, 'fake-cli.mjs');
  fs.writeFileSync(
    fakeCli,
    [
      "import fs from 'node:fs';",
      'const argv = process.argv.slice(2);',
      'fs.appendFileSync(process.env.FAKE_CLI_LOG, JSON.stringify(argv) + "\\n");',
      "if (argv.includes('--version')) console.log('fake 2.1.336');",
      "else if (argv.includes('--json')) console.log('[]');",
    ].join('\n')
  );
  const baseEnv = isolatedHookEnv({
    HOME: home,
    USERPROFILE: home,
    CODEX_HOME: path.join(home, '.codex'),
    FAKE_CLI_LOG: cliLog,
    APS_CLAUDE_BIN: fakeCli,
    APS_CODEX_BIN: fakeCli,
    APS_GEMINI_BIN: fakeCli,
    APS_FORCE_GLOBAL_HOME: '1',
  });
  delete baseEnv.APS_HOME;
  delete baseEnv.APS_STYLES_HOME;
  delete baseEnv.APS_DIAGNOSTICS_HOME;
  delete baseEnv.SWARM_STATE_ROOT;
  // Note: inside install child process, HOME/USERPROFILE point to isolated `home`, never real os.homedir()!
  const runInstall = (...args) =>
    spawnSync(process.execPath, [INSTALL_SCRIPT, '--out', path.join(root, 'dist'), ...args], {
      cwd: root,
      encoding: 'utf8',
      env: baseEnv,
    });
  return { root, home, baseEnv, runInstall };
}

describe('AC-170-13 .. AC-170-18: <200ms 4-Host Doctor, Silent-Until-Broken D1-D8 Blackbox, 3-Tier Redaction & 60KB Anti-ReDoS', () => {
  test('AC-170-13: install-receipt (incl. K7 Antigravity --workspace & --dry-run no-receipt), <200ms doctor & HOST_VERSION_TEAR detection', () => {
    const sb = makeFakeInstallerSandbox('v170-ac13-');
    const ws = path.join(sb.root, 'agy-ws');
    fs.mkdirSync(ws, { recursive: true });

    // K7: Antigravity --workspace and --dry-run MUST NOT create ~/.accept-paper-swarm or install-receipt.json
    const wsInst = sb.runInstall('--host', 'antigravity', '--workspace', ws);
    assert.equal(wsInst.status, 0, wsInst.stderr + wsInst.stdout);
    const dryInst = sb.runInstall('--host', 'all', '--dry-run');
    assert.equal(dryInst.status, 0, dryInst.stderr + dryInst.stdout);
    assert.equal(fs.existsSync(path.join(sb.home, '.accept-paper-swarm')), false, 'K7: workspace/dry-run must not touch HOME/.accept-paper-swarm');

    // Installing claude-code writes install-receipt.json under sandbox HOME/.accept-paper-swarm
    const ccInst = sb.runInstall('--host', 'claude-code');
    assert.equal(ccInst.status, 0, ccInst.stderr + ccInst.stdout);
    const receiptEnv = {
      ...sb.baseEnv,
      APS_HOME: path.join(sb.home, '.accept-paper-swarm'),
    };
    const receipt = readInstallReceipt({ env: receiptEnv });
    assert.ok(receipt && receipt.schema === 'aps-install-receipt/1');
    assert.equal(receipt.version, '1.8.0');
    assert.equal(receipt.hosts['claude-code']?.installed, true);
    assert.equal(receipt.hosts.codex?.installed, false);

    // Pre-flight 0-subprocess doctor executes in < 200 ms and checks all 6 subsystems
    const t0 = performance.now();
    const docRes =
      typeof apsRuntimeCli.doctor === 'function'
        ? apsRuntimeCli.doctor({ cwd: ws, env: receiptEnv })
        : runDoctorChecks({
            cwd: ws,
            env: receiptEnv,
            pluginRootDir: PLUGIN_DIR,
            currentVersion: '1.8.0',
            probes: {
              hookProbe: () => ({ ok: true, ms: 0.4 }),
              stylesHealth: () => checkStylesHealth({ cwd: ws, env: receiptEnv }),
            },
          });
    const wallMs = performance.now() - t0;
    assert.equal(docRes.ok, true, JSON.stringify(docRes.checks));
    assert.ok(docRes.durationMs < 200 && wallMs < 200, `doctor must run in < 200ms (got durationMs=${docRes.durationMs}, wall=${wallMs.toFixed(2)})`);
    const checkIds = docRes.checks.map((c) => c.id);
    assert.deepEqual(checkIds, [
      'HOST_VERSION_TEAR',
      'HOOK_CONNECTIVITY',
      'RESPONSE_TEMPLATE_SHA256',
      'TEX_TOOLCHAIN',
      'STYLES_HEALTH',
      'DIAGNOSTICS_HEALTH',
      'SELF_UPDATE_CACHE',
    ]);

    // Dual entry: `scripts/install.mjs --doctor --json`
    const cliDoc = spawnSync(process.execPath, [INSTALL_SCRIPT, '--doctor', '--workspace', ws, '--json'], {
      cwd: sb.root,
      encoding: 'utf8',
      env: receiptEnv,
    });
    assert.equal(cliDoc.status, 0, cliDoc.stderr + cliDoc.stdout);
    const cliDocJson = JSON.parse(cliDoc.stdout.trim());
    assert.equal(cliDocJson.ok, true);

    // Simulate HOST_VERSION_TEAR: downgrade staged Claude bundle version to 1.6.0
    const stagedBundleJson = path.join(
      sb.home,
      '.accept-paper-swarm',
      'marketplaces',
      'claude-code',
      'plugins',
      SLUG,
      'aps-bundle.json'
    );
    const fallbackBundleJson = path.join(
      sb.home,
      '.accept-paper-swarm',
      'marketplaces',
      'claude-code',
      SLUG,
      'aps-bundle.json'
    );
    const targetBundleFile = fs.existsSync(stagedBundleJson)
      ? stagedBundleJson
      : fs.existsSync(fallbackBundleJson)
        ? fallbackBundleJson
        : null;
    if (targetBundleFile) {
      const bObj = JSON.parse(fs.readFileSync(targetBundleFile, 'utf8'));
      bObj.version = '1.6.0';
      fs.writeFileSync(targetBundleFile, JSON.stringify(bObj, null, 2));
    } else {
      mergeInstallReceiptHost({
        env: receiptEnv,
        host: 'claude-code',
        entry: { ...receipt.hosts['claude-code'], installed: true, version: '1.6.0' },
        version: '1.8.0',
      });
    }

    const tearRes = runRuntimeCli(['doctor', '--cwd', ws, '--json'], { cwd: ws, env: receiptEnv });
    assert.equal(tearRes.status, 1, 'doctor must exit 1 on HOST_VERSION_TEAR');
    const tearCheck = tearRes.json.checks.find((c) => c.id === 'HOST_VERSION_TEAR');
    assert.equal(tearCheck?.status, 'FAIL');
    assert.match(tearCheck?.fix || '', /node scripts\/install\.mjs --host claude-code --force-reinstall/);
  });

  test('AC-170-14: Silent-Until-Broken clean runs & 1st-round gate rejections emit 0 reports, <1ms overhead & never pollute ordinary dirs', () => {
    const sb = allocTmp('v170-ac14-');
    const env = makeSandboxEnv(sb);
    const plainProject = path.join(sb, 'unrelated-webapp');
    fs.mkdirSync(plainProject, { recursive: true });

    // Clean hook execution on unrelated directory + 1st-round gate rejection
    const hookOut = evaluateAntigravityPreTool(
      {
        conversationId: 'conv-unrelated',
        transcriptPath: path.join(plainProject, 'missing.jsonl'),
        cwd: plainProject,
        toolCall: { name: 'write_file', args: { Path: path.join(plainProject, 'index.js') } },
      },
      env
    );
    assert.equal(hookOut.decision, 'allow');

    // Warm up once, then measure 50 iterations of clean hot-path runs (< 1 ms) + verify 1st-round fail emits 0 reports
    observePaperToolsRun({
      argv: ['manuscript-lint', '--cwd', plainProject, '--tex', 'sec-00.tex'],
      output: { ok: true, errors: [] },
      exitCode: 0,
      env,
    });

    const N = 50;
    const t0 = performance.now();
    for (let i = 0; i < N; i++) {
      observePaperToolsRun({
        argv: ['manuscript-lint', '--cwd', plainProject, '--tex', `sec-${i}.tex`],
        output: { ok: true, errors: [] },
        exitCode: 0,
        env,
      });
    }
    const avgMs = (performance.now() - t0) / N;
    assert.ok(avgMs < 1, `Expected <1ms Silent-Until-Broken hot-path avg (got ${avgMs.toFixed(3)}ms)`);

    const firstFail = recordGateFriction(plainProject, {
      tool: 'manuscript-lint',
      ruleCode: 'M3_FIRST_TRY',
      target: 'work/06-drafts/sections/sec-01.tex',
      outcome: 'fail',
      env,
    });
    assert.equal(firstFail.escalated, false);
    assert.equal(firstFail.count, 1);

    // 0 .accept-paper-swarm created in unrelated project; 0 bug reports or incidents globally
    assert.equal(fs.existsSync(path.join(plainProject, `.${SLUG}`)), false);
    assert.equal(fs.existsSync(path.join(env.APS_DIAGNOSTICS_HOME, 'incidents.jsonl')), false);
    assert.equal(fs.existsSync(path.join(env.APS_DIAGNOSTICS_HOME, 'latest.md')), false);
  });

  test('AC-170-15: D1..D8 all 8 architecture dimensions trigger accurately (incl. 2nd-retry D3 escalation + pass reset & exit 1/2 D6 exclusion)', () => {
    const sb = allocTmp('v170-ac15-');
    const env = makeSandboxEnv(sb);
    const ws = path.join(sb, 'ws');
    fs.mkdirSync(ws, { recursive: true });
    atomicWriteJson(path.join(ws, `.${SLUG}`, 'ownership.json'), buildDefaultOwnership());
    writeRel(ws, 'inputs/source.md', 'Immutable user input\n');

    // D1 (SNAPSHOT_AND_OWNERSHIP): ownership-audit detects read-only violation + 2nd guard denial escalates D1
    const snap = runRuntimeCli(['snapshot', '--cwd', ws, '--json'], { cwd: ws, env });
    assert.equal(snap.status, 0);
    writeRel(ws, 'inputs/source.md', 'TAMPERED BY WORKER\n');
    const audit = runRuntimeCli(['ownership-audit', '--cwd', ws, '--before', snap.json.file, '--roles', 'lit-researcher', '--revert', '--json'], {
      cwd: ws,
      env,
    });
    assert.equal(audit.status, 1);

    // D2 (HOOK_OR_BLIND_FIREWALL_ANOMALY): blind deai-checker hits Invariant IV firewall + hook exception
    writeRel(ws, 'work/08-reviews/critics/critic-1.json', '{"score":2}\n');
    hostPreToolDecision(
      'claude-code',
      {
        session_id: 'cc-d2',
        cwd: ws,
        tool_name: 'Read',
        tool_input: { file_path: 'work/08-reviews/critics/critic-1.json' },
        agent_type: `${SLUG}:aps-deai-checker`,
      },
      env
    );
    recordHookException(ws, { hook: 'pre-tool-write.mjs', host: 'antigravity', err: new Error('synthetic hook boom'), env });

    // D3 (PROMPT_OR_GATE_FRICTION):
    // (a) STOP_GATE_TOKEN_DRIFT: artifact exists on disk, worker forgot delivery status token
    writeRel(ws, 'work/06-drafts/sections/sec-01-intro.tex', '\\section{Introduction}\nClean draft body.\n');
    const driftTr = writeTranscript(
      path.join(sb, 'drift-writer.jsonl'),
      workerSteps('draft-writer', [step.postAndWait('@draft-checker I finished writing intro, please review!')])
    );
    const stopDrift = evaluateStopContract(stopPayload(driftTr, { conversationId: 'conv-d3-drift', cwd: ws }));
    assert.equal(stopDrift.decision, 'continue');
    assert.match(stopDrift.reason, /DELIVERY_CONTRACT_UNMET|DRAFT_STATUS/);

    // (b) GATE_RETRY_FRICTION: 1st fail = silent (count 1), 2nd consecutive fail on same rule = D3, pass = reset to 0!
    const lintArgs = ['manuscript-lint', '--cwd', ws, '--tex', 'work/06-drafts/sections/sec-01-intro.tex'];
    const lintFailOut = { ok: false, errors: [{ rule: 'T3_caption_conciseness', severity: 'error', message: 'Caption has 2 sentences' }] };
    observePaperToolsRun({ argv: lintArgs, output: lintFailOut, exitCode: 1, env });
    assert.equal(
      listProjectIncidents(ws).some((i) => i.code === 'GATE_RETRY_FRICTION'),
      false,
      '1st lint failure must NOT trigger D3'
    );
    observePaperToolsRun({ argv: lintArgs, output: lintFailOut, exitCode: 1, env });
    assert.equal(
      listProjectIncidents(ws).some((i) => i.dimension === 'D3' && i.code === 'GATE_RETRY_FRICTION'),
      true,
      '2nd consecutive lint failure on same rule MUST escalate to D3'
    );
    observePaperToolsRun({ argv: lintArgs, output: { ok: true, errors: [] }, exitCode: 0, env });
    const fricAfterPass = summarizeFriction(ws, { env }).find((f) => f.ruleCode === 'T3_caption_conciseness');
    assert.ok(!fricAfterPass || fricAfterPass.consecutiveCount === 0, 'Pass must reset consecutive friction counter to 0');

    // D4 (EXTERNAL_SUBPROCESS_FAILURE): TeX/PDF subprocess spawn/timeout crash
    const spawnErr = Object.assign(new Error('spawn xelatex ETIMEDOUT'), { code: 'ETIMEDOUT', syscall: 'spawn xelatex' });
    recordUnexpectedCliException(ws, 'paper-tools-cli.mjs', spawnErr, { env });

    // D5 (LIFECYCLE_OR_TICKET_DRIFT): unresolved SCOPE_AMENDMENT ticket on `run stop`
    runRuntimeCli(['run', 'start', '--cwd', ws, '--host', 'codex', '--mode', 'E'], { cwd: ws, env });
    writeRel(ws, 'work/blackboard/tickets/T-amend-01.json', {
      ticketId: 'T-amend-01',
      type: 'SCOPE_AMENDMENT',
      status: 'pending',
    });
    runRuntimeCli(['run', 'stop', '--cwd', ws], { cwd: ws, env });

    // D6 (UNHANDLED_CLI_EXCEPTION): business errors with integer exitCode (exit 1/2) produce 0 D6 incidents, real TypeError -> P0 D6!
    const d6Before = listProjectIncidents(ws).filter((i) => i.dimension === 'D6').length;
    for (const expectedBizErr of [
      new PaperToolsError('Expected lint error', 1),
      new PaperToolsError('Bad CLI flag', 2),
      new StyleProfileError('STYLE_NOT_FOUND', 'missing', 1),
      new RetroError('SELF_APPROVAL_SAME_TURN_BLOCKED', 'blocked', 1),
      new DiagnosticsError('MISSING_BUG_SUMMARY', 'missing', 2),
    ]) {
      const rec = recordUnexpectedCliException(ws, 'paper-tools-cli.mjs', expectedBizErr, { env });
      assert.equal(rec, null, `Business error ${expectedBizErr.name} (exit ${expectedBizErr.exitCode}) must never trigger D6`);
    }
    assert.equal(listProjectIncidents(ws).filter((i) => i.dimension === 'D6').length, d6Before);
    const realCrash = recordUnexpectedCliException(ws, 'paper-tools-cli.mjs', new TypeError('Cannot read properties of undefined'), { env });
    assert.ok(realCrash && (realCrash.dimension === 'D6' || realCrash.incident?.dimension === 'D6'));

    // D7 (HOST_PROTOCOL_OR_VERSION_DRIFT): unparseable stdin JSON to hook-entry + 0-target write tool drift
    spawnSync(process.execPath, [path.join(HOOKS_DIR, 'hook-entry.mjs'), '--host', 'claude-code', '--event', 'pre-tool'], {
      cwd: ws,
      input: '{ broken_stdin_json ',
      encoding: 'utf8',
      env,
    });
    runHook({
      host: 'claude-code',
      event: 'pre-tool',
      payload: { session_id: 'cc-d7', cwd: ws, tool_name: 'Write', tool_input: { mystery_path_key: 'ConfidentialPaperSentence' } },
      env,
    });

    // D8 (AGENT_REPORTED_SWARM_BUG): inline `[swarm-bug: ...]` in board post + `diagnose report`
    const bp = runRuntimeCli(
      ['board', 'post', '--cwd', ws, '--from', 'paper-reviser', '--text', '@coordinator Hit [swarm-bug: consistency-lock missing macro key]', '--json'],
      { cwd: ws, env }
    );
    assert.equal(bp.status, 0, bp.stderr);

    const incidents = listProjectIncidents(ws);
    const dimsHit = new Set(incidents.map((i) => i.dimension));
    for (const dim of ['D1', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7', 'D8']) {
      assert.equal(dimsHit.has(dim), true, `Expected dimension ${dim} to be recorded; got: ${[...dimsHit].sort().join(',')}`);
    }
  });

  test('AC-170-16 & AC-170-17: 3-tier zero-spoiler redaction, 12-char dedup, ack recurrence lifecycle & read-only diag fail-safe', () => {
    const sb = allocTmp('v170-ac16-17-');
    const env = makeSandboxEnv(sb);
    // Workspace folder intentionally named after an unpublished secret paper title!
    const secretWs = path.join(sb, 'TopSecret_RoomTemp_Superconductor_2027');
    fs.mkdirSync(path.join(secretWs, `.${SLUG}`), { recursive: true });

    const toxicSummary = [
      'Crash at C:\\Users\\secretAlice\\TopSecret_RoomTemp_Superconductor_2027\\work\\06-drafts\\sec1.tex',
      'and /Users/bobPrivate/keys and /home/charliePrivate/.env',
      'with tokens sk-live-1234567890abcdef1234567890abcdef ghp_SecretPatToken1234567890abcdefghij',
      'AKIAIOSFODNN7EXAMPLE Bearer eyJhbGciOiJIUzI1NiJ9.SuperSecretJwtToken api_key=UltraSecretApiKey999',
      'hex=deadbeefcafebabe0123456789abcdef01234567',
      'exporting deliverables/TopSecret_RoomTemp_Superconductor_2027/main.tex',
      'and deliverables/Unpublished_Quantum_Lattice_Bundle/paper.pdf',
      '\\title{Room-Temperature Superconductivity via Quantum Lattice Pinning}',
      '\\author{Alice SecretName and Bob SecretAdvisor}',
      '\\caption{Critical temperature reaches 312.4 K at ambient pressure}',
      '\\begin{revisedexcerpt}Our unpublished experimental curve demonstrates zero resistance at 312 K.\\end{revisedexcerpt}',
      '"This forty-eight character quoted manuscript sentence must never leak!"',
    ].join(' ');

    // Trigger twice with identical (dimension, code, role, module) -> deduplicates on 12-char hex fingerprint
    const r1 = recordSwarmDiagnosticIncident(secretWs, {
      dimension: 'D4',
      code: 'EXTERNAL_SUBPROCESS_FAILURE',
      role: 'latex-typesetter',
      module: 'plugin/hooks/paper-tools-cli.mjs',
      humanSummary: toxicSummary,
      detail: toxicSummary,
      env,
    });
    const r2 = recordSwarmDiagnosticIncident(secretWs, {
      dimension: 'D4',
      code: 'EXTERNAL_SUBPROCESS_FAILURE',
      role: 'latex-typesetter',
      module: 'plugin/hooks/paper-tools-cli.mjs',
      humanSummary: toxicSummary,
      detail: toxicSummary,
      env,
    });
    assert.ok(r1?.recorded && r2?.recorded);
    const fp = r2.incident.fingerprint;
    assert.match(fp, /^[0-9a-f]{12}$/);
    assert.equal(fp, computeIncidentFingerprint({ dimension: 'D4', code: 'EXTERNAL_SUBPROCESS_FAILURE', role: 'latex-typesetter', module: 'plugin/hooks/paper-tools-cli.mjs' }));
    assert.equal(r2.incident.occurrences, 2);

    // Payload skeleton redactor extracts ONLY keys, 0 values
    const skel = extractPayloadKeySkeleton({
      hook_event_name: 'PreToolUse',
      tool_name: 'Write',
      tool_input: { file_path: 'TopSecret_RoomTemp_Superconductor_2027/main.tex', content: 'Superconductivity secret body' },
    });
    assert.doesNotMatch(skel, /Superconductivity|TopSecret/);
    assert.match(skel, /file_path/);

    // Verify both project SWARM_BUG_REPORT.md and global latest.md + incidents.jsonl have ZERO leaked secrets or paper spoilers
    const projReport = fs.readFileSync(path.join(secretWs, `.${SLUG}`, 'diagnostics', 'SWARM_BUG_REPORT.md'), 'utf8');
    const globalReport = fs.readFileSync(path.join(env.APS_DIAGNOSTICS_HOME, 'latest.md'), 'utf8');
    const globalJsonl = fs.readFileSync(path.join(env.APS_DIAGNOSTICS_HOME, 'incidents.jsonl'), 'utf8');

    for (const surface of [projReport, globalReport, globalJsonl]) {
      for (const forbiddenLeak of [
        'secretAlice',
        'bobPrivate',
        'charliePrivate',
        'TopSecret_RoomTemp_Superconductor_2027',
        'Unpublished_Quantum_Lattice_Bundle',
        'sk-live-1234567890',
        'ghp_SecretPatToken',
        'AKIAIOSFODNN7EXAMPLE',
        'SuperSecretJwtToken',
        'UltraSecretApiKey999',
        'deadbeefcafebabe0123456789abcdef',
        'Quantum Lattice Pinning',
        'Alice SecretName',
        '312.4 K',
        'zero resistance at 312 K',
        'forty-eight character quoted manuscript',
      ]) {
        assert.equal(surface.includes(forbiddenLeak), false, `Redaction leak "${forbiddenLeak}" found!`);
      }
    }
    assert.match(projReport, /deliverables\/<paper-bundle>\//);
    assert.match(projReport, /tests\/v170-style-and-diagnostics\.test\.mjs/, 'One-click repair prompt must cite regression test target');

    // AC-170-17: `diagnose <status|latest|backlog|ack|report>` CLI lifecycle + ack recurrence
    assert.equal(runRuntimeCli(['diagnose', 'report', '--cwd', secretWs], { cwd: secretWs, env }).status, 2);
    assert.equal(runRuntimeCli(['diagnose', 'ack', '--cwd', secretWs], { cwd: secretWs, env }).status, 2);

    const repCli = runRuntimeCli(
      ['diagnose', 'report', '--cwd', secretWs, '--dimension', 'D8', '--summary', 'Manual whistleblow test', '--json'],
      { cwd: secretWs, env }
    );
    assert.equal(repCli.status, 0, repCli.stderr);

    const stBefore = runRuntimeCli(['diagnose', 'status', '--cwd', secretWs, '--json'], { cwd: secretWs, env });
    assert.equal(stBefore.status, 0);
    assert.equal(stBefore.json.unreadCount, 2);

    const latCli = runRuntimeCli(['diagnose', 'latest', '--cwd', secretWs, '--json'], { cwd: secretWs, env });
    assert.equal(latCli.status, 0);
    assert.equal(latCli.json.exists, true);
    const latGlobal = runRuntimeCli(['diagnose', 'latest', '--global', '--json'], { cwd: secretWs, env });
    assert.equal(latGlobal.status, 0);
    assert.equal(latGlobal.json.exists, true);

    const blCli = runRuntimeCli(['diagnose', 'backlog', '--json'], { cwd: secretWs, env });
    assert.equal(blCli.status, 0);

    // Ack specific fingerprint -> unread drops by 1; re-triggering that same fingerprint re-marks it unread!
    const ackOne = runRuntimeCli(['diagnose', 'ack', '--cwd', secretWs, '--fingerprint', fp, '--json'], { cwd: secretWs, env });
    assert.equal(ackOne.status, 0);
    assert.equal(runRuntimeCli(['diagnose', 'status', '--cwd', secretWs, '--json'], { cwd: secretWs, env }).json.unreadCount, 1);

    recordSwarmDiagnosticIncident(secretWs, {
      dimension: 'D4',
      code: 'EXTERNAL_SUBPROCESS_FAILURE',
      role: 'latex-typesetter',
      module: 'plugin/hooks/paper-tools-cli.mjs',
      humanSummary: 'Recurred after ack',
      env,
    });
    assert.equal(
      runRuntimeCli(['diagnose', 'status', '--cwd', secretWs, '--json'], { cwd: secretWs, env }).json.unreadCount,
      2,
      'Recurrence after ack must mark fingerprint unread again'
    );

    assert.equal(runRuntimeCli(['diagnose', 'ack', '--cwd', secretWs, '--all', '--json'], { cwd: secretWs, env }).status, 0);
    assert.equal(runRuntimeCli(['diagnose', 'status', '--cwd', secretWs, '--json'], { cwd: secretWs, env }).json.unreadCount, 0);

    // Unwritable diagnostics home fail-safe: point APS_DIAGNOSTICS_HOME at an existing regular file so mkdir/write fails!
    const blockerFile = path.join(sb, 'not-a-directory-blocker');
    fs.writeFileSync(blockerFile, 'readonly-file-blocker');
    const brokenDiagEnv = { ...env, APS_DIAGNOSTICS_HOME: path.join(blockerFile, 'nested-impossible') };
    assert.doesNotThrow(() => {
      const res = recordSwarmDiagnosticIncident(secretWs, {
        dimension: 'D6',
        code: 'DISK_FULL_SIM',
        humanSummary: 'Should degrade silently',
        env: brokenDiagEnv,
      });
      assert.ok(res === null || typeof res === 'object');
    });
  });

  test('AC-170-18: CSO L3 60 KB single-line adversarial input completes in < 100 ms across all 5 scanners', () => {
    const sb = allocTmp('v170-ac18-');
    const env = makeSandboxEnv(sb);
    const ws = path.join(sb, 'ws');
    fs.mkdirSync(ws, { recursive: true });

    // 60 KB single-line adversarial payload with near-miss tokens, brackets, slashes, quotes, backslashes, key=value pairs
    const chunk = 'alpha_beta(123)/gamma[456] api_ token_ Reviewer_ cite_ "\\caption{near}" ';
    const payload60KB = chunk.repeat(Math.ceil(61440 / chunk.length));
    assert.ok(payload60KB.length >= 60000);

    // 1. Style privacy + anti-spoiler validator
    let t0 = performance.now();
    sanitizeAndValidateStyleProfile({
      schema: STYLE_SCHEMA,
      id: 'perf-style',
      label: 'Perf',
      description: 'Perf check',
      updatedAt: '2026-12-22',
      generation: 1,
      clonedFrom: null,
      rules: [{ id: 'R-01', scope: 'prose', rule: payload60KB }],
    });
    const msStyleValidate = performance.now() - t0;
    assert.ok(msStyleValidate < 100, `Style validator took ${msStyleValidate.toFixed(2)}ms (>= 100ms)`);

    // 2. Duplicate-topic bigram similarity comparator against 15 existing rules
    const fifteenRules = Array.from({ length: 15 }, (_, idx) => ({
      id: `R-${String(idx + 1).padStart(2, '0')}`,
      scope: 'prose',
      rule: `规则样本第${idx + 1}条要求正文平实直述实验现象与误差来源。`,
    }));
    t0 = performance.now();
    findDuplicateTopicRule(payload60KB, 'prose', fifteenRules);
    const msSimilarity = performance.now() - t0;
    assert.ok(msSimilarity < 100, `Similarity scanner took ${msSimilarity.toFixed(2)}ms (>= 100ms)`);

    // 3. Diagnostic three-tier redactor
    t0 = performance.now();
    const redacted = redactManuscriptDiagnosticText(payload60KB, 600);
    const msRedact = performance.now() - t0;
    assert.ok(redacted.length <= 620);
    assert.ok(msRedact < 100, `3-tier redactor took ${msRedact.toFixed(2)}ms (>= 100ms)`);

    // 4. Inline [swarm-bug: ...] extractor
    t0 = performance.now();
    extractInlineSwarmBugReports(`${payload60KB} [swarm-bug: tail whistle]`);
    const msInlineBug = performance.now() - t0;
    assert.ok(msInlineBug < 100, `Inline bug scanner took ${msInlineBug.toFixed(2)}ms (>= 100ms)`);

    // 5. Retro feedback privacy/spoiler scanner + card renderer
    t0 = performance.now();
    appendAuthorFeedback({ cwd: ws, text: payload60KB, scope: 'prose', env });
    const card = renderRetroCard({
      proposal: {
        styleOps: [{ op: 'ADD', scope: 'prose', rule: '正文一律采用自然英文从句直述实验结论。', reason: payload60KB }],
        archItems: [{ key: 'D3:manuscript-lint:M3', level: '🟡 P1', suggestion: payload60KB }],
      },
      activeStyle: { state: 'LOCKED_NONE', active: null },
      retroId: 'RETRO-PERF',
    });
    const msRetro = performance.now() - t0;
    assert.ok(card.split(/\r?\n/).length <= RETRO_CARD_MAX_LINES);
    assert.ok(msRetro < 100, `Retro scanner/renderer took ${msRetro.toFixed(2)}ms (>= 100ms)`);
  });
});

// =============================================================================================
// Section 4. AC-170-19 .. AC-170-24: Dual-Track Retro, Governance Locks, Backlog & Asset Preservation
// =============================================================================================

describe('AC-170-19 .. AC-170-24: Deliverables Cleanroom, 5-Source Retro, Turn-Yield Governance, Cross-Paper Backlog & Preservation', () => {
  test('AC-170-19: stage-deliverable across all 4 modes exports 0 retro, diagnostic, or style artifacts into deliverables/', () => {
    const sb = allocTmp('v170-ac19-');
    const env = makeSandboxEnv(sb);
    const ws = path.join(sb, 'ws');
    fs.mkdirSync(ws, { recursive: true });

    // Seed all v1.7.0 style, retro, feedback & diagnostic artifacts inside workspace
    createStyleProfile({ id: 'cleanroom-style', label: 'Cleanroom Style', env });
    selectActiveStyle({ cwd: ws, id: 'cleanroom-style', mode: 'A', env });
    appendAuthorFeedback({ cwd: ws, text: '摘要首句直接点明核心失效场景不写行业套话。', scope: 'structure-rigor', env });
    recordSwarmDiagnosticIncident(ws, {
      dimension: 'D8',
      code: 'AGENT_REPORTED_SWARM_BUG',
      humanSummary: 'Cleanroom diagnostic test',
      forceCreateLocal: true,
      env,
    });
    proposeRetro({ cwd: ws, env });
    writeRel(ws, 'inputs/author-styles/team.style.json', {
      schema: STYLE_SCHEMA,
      id: 'team',
      label: 'Team',
      description: '',
      updatedAt: '2026-12-22',
      generation: 1,
      clonedFrom: null,
      rules: [],
    });

    // 1. Mode `paper`
    writeRel(ws, 'work/07-latex/pass-b/build/main.tex', '\\documentclass{article}\n\\begin{document}\nClean manuscript.\n\\end{document}\n');
    writeRel(ws, 'work/04-literature/references.bib', '@article{k2020, author={A}, title={B}, journal={C}, year={2020}}\n');
    const mPaper = stageDeliverable({ cwd: ws, mode: 'paper', title: 'Cleanroom_Paper' });
    assert.equal(mPaper.ok, true, JSON.stringify(mPaper.errors));

    // 2. Mode `pdf-markdown`
    writeRel(ws, 'work/01-exemplars/parsed/paper-01.md', '<!-- page: 1 -->\n# 1 Introduction\nExemplar body.\n');
    writeRel(ws, 'work/01-exemplars/parsed/paper-01.layout.json', { exemplar_id: 'paper-01', pdf_slug: 'paper-01', page_count: 1, sections: [] });
    writeRel(ws, 'work/01-exemplars/audit/paper-01-check.md', '# Audit\n\nVERDICT: PASS\n');
    const mPdfMd = stageDeliverable({ cwd: ws, mode: 'pdf-markdown', paperOutputRoot: 'deliverables/pdf-md-out' });
    assert.equal(mPdfMd.ok, true, JSON.stringify(mPdfMd.errors));

    // 3. Mode `writing-standards`
    writeRel(ws, 'work/02-style/output/writing-standard.md', '# Venue Writing Standard\n');
    writeRel(ws, 'work/02-style/output/terminology-glossary.json', { domain: 'Optimization', preferred_terms: [{ term: 'surrogate' }] });
    writeRel(ws, 'work/02-style/output/quarantine-blacklist.json', { banned_phrases: [] });
    writeRel(ws, 'work/02-style/output/sections/std-cross-check.md', '# Cross Check\n');
    writeRel(ws, 'work/02-style/output/sections/std-01-intro.md', '# Intro Standard\n');
    const mStd = stageDeliverable({ cwd: ws, mode: 'writing-standards', paperOutputRoot: 'deliverables/writing-standards' });
    assert.equal(mStd.ok, true, JSON.stringify(mStd.errors));

    // 4. Mode `paper-revision`
    writeRel(ws, 'work/09-revisions/working-copy/main.tex', '\\documentclass{article}\n\\begin{document}\nRevised manuscript.\n\\end{document}\n');
    const mRev = stageDeliverable({ cwd: ws, mode: 'paper-revision', paperOutputRoot: 'deliverables/rev-out', title: 'Revised_Clean' });
    assert.equal(mRev.ok, true, JSON.stringify(mRev.errors));

    assert.deepEqual(auditDeliverablesHygiene(ws), [], 'deliverables/ must contain 0 retro, diagnostic, or *.style.json files');

    // Verify auditDeliverablesHygiene positively catches planted forbidden files
    writeRel(ws, 'deliverables/rogue/RETRO_CARD.md', '# Leaked\n');
    writeRel(ws, 'deliverables/rogue/leaked.style.json', '{}');
    const leaks = auditDeliverablesHygiene(ws);
    assert.equal(leaks.length, 2);
  });

  test('AC-170-20: retro harvest 5-source scan, <= 45-line jargon-free RETRO_CARD.md, 0-op Nil card & Mode A/E vs B/C/D trigger matrix', () => {
    const sb = allocTmp('v170-ac20-');
    const env = makeSandboxEnv(sb);

    // 1. Modes B / C / D on clean workspace: default NOT triggered (0 writes), triggered only with --with-retro or unread incident
    for (const quietMode of ['B', 'C', 'D']) {
      const qWs = path.join(sb, `quiet-${quietMode}`);
      fs.mkdirSync(qWs, { recursive: true });
      const skipped = runRuntimeCli(['retro', 'harvest', '--cwd', qWs, '--mode', quietMode, '--json'], { cwd: qWs, env });
      assert.equal(skipped.status, 0, skipped.stderr);
      assert.equal(skipped.json.triggered, false);
      assert.equal(fs.existsSync(path.join(qWs, ...RETRO_CARD_REL.split('/'))), false);

      const forced = runRuntimeCli(['retro', 'harvest', '--cwd', qWs, '--mode', quietMode, '--with-retro', '--json'], { cwd: qWs, env });
      assert.equal(forced.status, 0, forced.stderr);
      assert.equal(forced.json.triggered, true);
      assert.equal(fs.existsSync(path.join(qWs, ...RETRO_CARD_REL.split('/'))), true);
    }

    // Mode B auto-triggers when an unread D1..D8 incident exists
    const incidentWs = path.join(sb, 'mode-b-with-incident');
    fs.mkdirSync(incidentWs, { recursive: true });
    recordSwarmDiagnosticIncident(incidentWs, {
      dimension: 'D4',
      code: 'EXTERNAL_SUBPROCESS_FAILURE',
      humanSummary: 'PDF renderer failed',
      forceCreateLocal: true,
      env,
    });
    const autoTrigB = runRuntimeCli(['retro', 'harvest', '--cwd', incidentWs, '--mode', 'B', '--json'], { cwd: incidentWs, env });
    assert.equal(autoTrigB.status, 0);
    assert.equal(autoTrigB.json.triggered, true);

    // 2. Nil 0-op workspace on Mode A: card <= 45 lines, shows 0 mutations & zero arch bottlenecks, omits Section 三 prompt
    const nilWs = path.join(sb, 'nil-mode-a');
    fs.mkdirSync(nilWs, { recursive: true });
    const nilHarvest = runRuntimeCli(['retro', 'harvest', '--cwd', nilWs, '--mode', 'A', '--json'], { cwd: nilWs, env });
    assert.equal(nilHarvest.status, 0, nilHarvest.stderr);
    assert.equal(nilHarvest.json.triggered, true);
    const nilCard = fs.readFileSync(path.join(nilWs, ...RETRO_CARD_REL.split('/')), 'utf8');
    assert.ok(nilCard.trimEnd().split(/\r?\n/).length <= RETRO_CARD_MAX_LINES);
    assert.match(nilCard, /0\s*变动/);
    assert.doesNotMatch(nilCard, /请确认如何处理第一部分/);

    // 3. Full 5-source workspace on Mode E: feedback + decisions + REVISE/D3 friction + SCOPE_AMENDMENT + D1..D8 incident
    const ws = path.join(sb, 'full-5-sources');
    fs.mkdirSync(ws, { recursive: true });
    createStyleProfile({ id: 'bruce-retro', label: 'Bruce 极简直述风格', env });
    applyStyleOps({
      id: 'bruce-retro',
      ops: [{ op: 'ADD', scope: 'prose', rule: '严禁在正文中用圆括号塞实验数据，一律用英文从句直述。' }],
      env,
    });
    selectActiveStyle({ cwd: ws, id: 'bruce-retro', mode: 'E', env });

    // Source 1: author-feedback.jsonl (overlapping bracket topic -> triggers UPDATE + graduated lint hint)
    const fbCli = runRuntimeCli(
      [
        'retro',
        'feedback',
        '--cwd',
        ws,
        '--scope',
        'prose',
        '--text',
        '严禁在正文中用圆括号、方括号或斜杠描述实验数据，一律用自然英文从句平实直述。',
        '--json',
      ],
      { cwd: ws, env }
    );
    assert.equal(fbCli.status, 0, fbCli.stderr);

    // Source 2: author-decisions.json
    writeRel(ws, 'work/00-intake/author-decisions.json', {
      schemaVersion: '1.0',
      decisions: [{ decisionId: 'DEC-WIDE-TABLE-1', status: 'approved', option: 'move_to_supplementary' }],
    });

    // Source 3: Multi-round VERDICT: REVISE audit + D3 friction
    writeRel(ws, 'work/06-drafts/audit/sec-01-check.md', '# Check 1\nVERDICT: REVISE\n\n# Check 2\nVERDICT: REVISE\n');
    recordGateFriction(ws, { tool: 'manuscript-lint', ruleCode: 'T3_caption_conciseness', target: 'sec-01.tex', outcome: 'fail', env });
    recordGateFriction(ws, { tool: 'manuscript-lint', ruleCode: 'T3_caption_conciseness', target: 'sec-01.tex', outcome: 'fail', env });

    // Source 4: SCOPE_AMENDMENT ticket + revision-contract.json amendmentHistory
    writeRel(ws, 'work/blackboard/tickets/T-amend-supp.json', {
      ticketId: 'T-amend-supp',
      type: 'SCOPE_AMENDMENT',
      role: 'paper-reviser-2',
      reasonCategory: 'companion-symbol-prescan',
      status: 'approved',
    });
    writeRel(ws, 'work/09-revisions/revision-contract.json', {
      contractVersion: '1.1',
      amendmentHistory: [{ amendmentId: 'AMEND-1', ticketId: 'T-amend-supp', summary: 'Sync supplementary notation' }],
    });

    // Source 5: D1..D8 incident
    recordSwarmDiagnosticIncident(ws, {
      dimension: 'D1',
      code: 'OWNERSHIP_LOCK_FRICTION',
      role: 'paper-reviser',
      module: 'plugin/hooks/pre-tool-write.mjs',
      humanSummary: 'Repeated write attempt outside contract scope',
      forceCreateLocal: true,
      env,
    });

    const signals = harvestRetroSignals({ cwd: ws, env });
    assert.equal(signals.feedback.length, 1);
    assert.ok(signals.decisions.length >= 1 || signals.decisions?.count >= 1);
    assert.ok(signals.amendments.length >= 1 || signals.amendments?.count >= 1);
    assert.ok(signals.incidents.length >= 1);
    assert.ok(signals.friction.length >= 1 || signals.reviseHotspots.length >= 1);

    const harv = runRuntimeCli(['retro', 'harvest', '--cwd', ws, '--mode', 'E', '--json'], { cwd: ws, env });
    assert.equal(harv.status, 0, harv.stderr);
    assert.equal(harv.json.triggered, true);

    const cardText = fs.readFileSync(path.join(ws, ...RETRO_CARD_REL.split('/')), 'utf8');
    const cardLines = cardText.trimEnd().split(/\r?\n/);
    assert.ok(cardLines.length <= RETRO_CARD_MAX_LINES, `RETRO_CARD.md has ${cardLines.length} lines (> ${RETRO_CARD_MAX_LINES})`);
    for (const banned of RETRO_BANNED_JARGON) {
      assert.equal(cardText.includes(banned), false, `RETRO_CARD.md contains banned jargon "${banned}"`);
    }
    // Strip inline backtick spans and assert zero raw internal camelCase tokens
    const strippedBackticks = cardText.replace(/`[^`]*`/g, '');
    assert.doesNotMatch(strippedBackticks, /\b[a-z]+[A-Z][a-zA-Z]+\b/, 'RETRO_CARD.md must not leak camelCase engineering identifiers');
  });

  test('AC-170-21: manual governance locks (Worker block, same-turn block, turn-end & decision-id proofs, A/B/C, read-only project promotion & tamper guard)', () => {
    const sb = allocTmp('v170-ac21-');
    const env = makeSandboxEnv(sb);

    // 1. Worker role physical denial across CLI (`APS_ROLE`), shell-guard & 4-host file write
    const ws1 = path.join(sb, 'ws-turn-end');
    fs.mkdirSync(ws1, { recursive: true });
    createStyleProfile({ id: 'gov-base', label: 'Governance Base', env });
    selectActiveStyle({ cwd: ws1, id: 'gov-base', mode: 'A', env });
    appendAuthorFeedback({ cwd: ws1, text: '摘要首句直奔失效边界条件且绝不写泛泛行业背景套话。', scope: 'structure-rigor', env });

    const workerEnv = { ...env, APS_ROLE: 'paper-reviser' };
    for (const subArgs of [
      ['retro', 'feedback', '--cwd', ws1, '--text', 'worker forged', '--json'],
      ['retro', 'propose', '--cwd', ws1, '--json'],
      ['retro', 'apply', '--cwd', ws1, '--proposal-id', 'p1', '--choice', 'A', '--json'],
      ['retro', 'policy', '--mode', 'auto', '--json'],
    ]) {
      const wRes = runRuntimeCli(subArgs, { cwd: ws1, env: workerEnv });
      assert.equal(wRes.status, 1, `Worker must be blocked from ${subArgs.join(' ')}`);
      assert.equal(wRes.json.code, 'FORBIDDEN_WORKER_RETRO_ACTION');
    }
    assert.equal(
      evaluateShellCommand({ command: 'node plugin/hooks/aps-runtime-cli.mjs retro apply --cwd . --proposal-id x --choice A', cwd: ws1, role: 'draft-writer' })
        .allowed,
      false
    );
    assert.equal(
      evaluateWorkerWrite({ role: 'critic-checker', filePath: path.join(ws1, ...RETRO_PROPOSAL_REL.split('/')), cwd: ws1 }).allowed,
      false
    );

    // 2. Same-turn anti-self-approval block (`SELF_APPROVAL_SAME_TURN_BLOCKED`)
    const prop1 = runRuntimeCli(['retro', 'propose', '--cwd', ws1, '--json'], { cwd: ws1, env });
    assert.equal(prop1.status, 0, prop1.stderr);
    const pid1 = prop1.json.proposal.proposalId;
    assert.equal(prop1.json.proposal.state, 'PENDING_YIELD');

    const sameTurn = runRuntimeCli(['retro', 'apply', '--cwd', ws1, '--proposal-id', pid1, '--choice', 'A', '--json'], { cwd: ws1, env });
    assert.equal(sameTurn.status, 1);
    assert.equal(sameTurn.json.code, 'SELF_APPROVAL_SAME_TURN_BLOCKED');
    assert.equal(loadStyleProfile({ id: 'gov-base', source: 'global', env }).profile.rules.length, 0);

    // 3. K5 Proof 1: Coordinator turn-end marker (`recordCoordinatorTurnEnd`) unlocks Choice A (`APPLIED_IN_PLACE`)
    assert.equal(recordCoordinatorTurnEnd({ cwd: ws1, env, source: 'stop-hook' }), true);
    assert.deepEqual(isProposalYielded(prop1.json.proposal, { cwd: ws1, env }), { yielded: true, proof: 'turn-end' });

    const appA = runRuntimeCli(['retro', 'apply', '--cwd', ws1, '--proposal-id', pid1, '--choice', 'A', '--json'], { cwd: ws1, env });
    assert.equal(appA.status, 0, appA.stderr);
    assert.equal(appA.json.state, 'APPLIED_IN_PLACE');
    assert.equal(loadStyleProfile({ id: 'gov-base', source: 'global', env }).profile.rules.length, 1);

    // Final-state replay rejected (`RETRO_PROPOSAL_ALREADY_FINAL`)
    const replay = runRuntimeCli(['retro', 'apply', '--cwd', ws1, '--proposal-id', pid1, '--choice', 'C', '--json'], { cwd: ws1, env });
    assert.equal(replay.status, 1);
    assert.equal(replay.json.code, 'RETRO_PROPOSAL_ALREADY_FINAL');

    // 4. K5 Proof 2: `--decision-id` bound in `author-decisions.json` + Read-Only Project Style auto-promotion to global
    const wsProj = path.join(sb, 'ws-readonly-proj');
    fs.mkdirSync(wsProj, { recursive: true });
    const projStylePath = writeRel(wsProj, 'inputs/author-styles/lab-readonly.style.json', {
      schema: STYLE_SCHEMA,
      id: 'lab-readonly',
      label: 'Lab Readonly Style',
      description: 'Git-tracked project style',
      updatedAt: '2026-12-22',
      generation: 1,
      clonedFrom: null,
      rules: [{ id: 'R-01', scope: 'prose', rule: '团队基础规矩：所有缩写首次出现必须给出规范英文全称。' }],
    });
    const projShaBefore = sha256File(projStylePath);

    selectActiveStyle({ cwd: wsProj, id: 'lab-readonly', source: 'project', mode: 'E', env });
    appendAuthorFeedback({ cwd: wsProj, text: '汇报精度提升时必须同句交代耗时或显存折中代价。', scope: 'figure-table', env });
    const propProj = proposeRetro({ cwd: wsProj, env });
    const pidProj = propProj.proposal.proposalId;

    writeRel(wsProj, 'work/00-intake/author-decisions.json', {
      schemaVersion: '1.0',
      decisions: [{ decisionId: 'DEC-RETRO-A', status: 'approved', proposalId: pidProj, choice: 'A' }],
    });

    // Choice mismatch against approved decision ('B' vs 'A') is blocked
    const mismatchChoice = runRuntimeCli(
      ['retro', 'apply', '--cwd', wsProj, '--proposal-id', pidProj, '--choice', 'B', '--new-id', 'wrong-b', '--decision-id', 'DEC-RETRO-A', '--json'],
      { cwd: wsProj, env }
    );
    assert.equal(mismatchChoice.status, 1);
    assert.equal(mismatchChoice.json.code, 'SELF_APPROVAL_SAME_TURN_BLOCKED');

    const appProjA = runRuntimeCli(
      ['retro', 'apply', '--cwd', wsProj, '--proposal-id', pidProj, '--choice', 'A', '--decision-id', 'DEC-RETRO-A', '--json'],
      { cwd: wsProj, env }
    );
    assert.equal(appProjA.status, 0, appProjA.stderr);
    assert.equal(appProjA.json.state, 'APPLIED_IN_PLACE');
    assert.equal(sha256File(projStylePath), projShaBefore, 'Read-only inputs/author-styles/ file must have 0 bytes modified!');
    assert.equal(loadStyleProfile({ id: 'lab-readonly', source: 'global', env }).profile.rules.length, 2);

    // 5. Choice B (`APPLIED_CLONED`) & Choice C (`SKIPPED_THIS_PAPER_ONLY`) & Ledger Tamper Guard (`RETRO_GOVERNANCE_TAMPERED`)
    const wsB = path.join(sb, 'ws-choice-b');
    fs.mkdirSync(wsB, { recursive: true });
    selectActiveStyle({ cwd: wsB, id: 'gov-base', source: 'global', mode: 'A', env });
    appendAuthorFeedback({ cwd: wsB, text: '审稿回信每条答复首句直接写明修改结论与定位。', scope: 'rebuttal', env });
    const propB = proposeRetro({ cwd: wsB, env });
    recordCoordinatorTurnEnd({ cwd: wsB, env });
    const appB = runRuntimeCli(
      ['retro', 'apply', '--cwd', wsB, '--proposal-id', propB.proposal.proposalId, '--choice', 'B', '--new-id', 'gov-derived', '--new-label', 'Derived Gov', '--json'],
      { cwd: wsB, env }
    );
    assert.equal(appB.status, 0, appB.stderr);
    assert.equal(appB.json.state, 'APPLIED_CLONED');
    assert.equal(loadStyleProfile({ id: 'gov-base', source: 'global', env }).profile.rules.length, 1, 'Original style untouched on Choice B');
    assert.equal(loadStyleProfile({ id: 'gov-derived', source: 'global', env }).profile.rules.length, 2);

    const wsC = path.join(sb, 'ws-choice-c');
    fs.mkdirSync(wsC, { recursive: true });
    selectActiveStyle({ cwd: wsC, id: 'gov-base', source: 'global', mode: 'A', env });
    appendAuthorFeedback({ cwd: wsC, text: '表格所有表头必须显式给出物理单位或无量纲标记。', scope: 'figure-table', env });
    const propC = proposeRetro({ cwd: wsC, env });
    const skipped = runRuntimeCli(['retro', 'skip', '--cwd', wsC, '--proposal-id', propC.proposal.proposalId, '--json'], { cwd: wsC, env });
    assert.equal(skipped.status, 0, skipped.stderr);
    assert.equal(skipped.json.state, 'SKIPPED_THIS_PAPER_ONLY');
    assert.equal(loadStyleProfile({ id: 'gov-base', source: 'global', env }).profile.rules.length, 1);

    // Unsealed tamper on retro-proposal.json rejected
    const wsTamper = path.join(sb, 'ws-tamper');
    fs.mkdirSync(wsTamper, { recursive: true });
    selectActiveStyle({ cwd: wsTamper, id: 'gov-base', mode: 'A', env });
    appendAuthorFeedback({ cwd: wsTamper, text: '局限性小节必须客观交代算法在病态条件数下的退化边界。', scope: 'structure-rigor', env });
    const propT = proposeRetro({ cwd: wsTamper, env });
    const rawPropPath = path.join(wsTamper, ...RETRO_PROPOSAL_REL.split('/'));
    const forged = JSON.parse(fs.readFileSync(rawPropPath, 'utf8'));
    forged.turnYielded = true;
    forged.yieldProof = 'turn-end';
    fs.writeFileSync(rawPropPath, JSON.stringify(forged, null, 2));
    assert.throws(
      () => applyRetro({ cwd: wsTamper, proposalId: propT.proposal.proposalId, choice: 'A', env }),
      (err) => err.code === 'RETRO_GOVERNANCE_TAMPERED'
    );
  });

  test('AC-170-22: --retro-mode auto automatic evolution + 1s rollback compatibility & hard-lock rejection on invalid auto proposals', () => {
    const sb = allocTmp('v170-ac22-');
    const env = makeSandboxEnv(sb);
    const ws = path.join(sb, 'ws-auto');
    fs.mkdirSync(ws, { recursive: true });

    createStyleProfile({ id: 'auto-style', label: 'Auto Evolution Style', env });
    selectActiveStyle({ cwd: ws, id: 'auto-style', mode: 'A', env });

    const polSet = runRuntimeCli(['retro', 'policy', '--mode', 'auto', '--json'], { cwd: ws, env });
    assert.equal(polSet.status, 0, polSet.stderr);
    assert.equal(getRetroPolicy({ env }), 'auto');

    appendAuthorFeedback({ cwd: ws, text: '方法章推导前必须先列出全部张量维度与上下标约定。', scope: 'structure-rigor', env });
    const prop = runRuntimeCli(['retro', 'propose', '--cwd', ws, '--retro-mode', 'auto', '--json'], { cwd: ws, env });
    assert.equal(prop.status, 0, prop.stderr);

    // Same-turn --auto succeeds without waiting for turn-end and writes gen-001 snapshot
    const appAuto = runRuntimeCli(
      ['retro', 'apply', '--cwd', ws, '--proposal-id', prop.json.proposal.proposalId, '--auto', '--json'],
      { cwd: ws, env }
    );
    assert.equal(appAuto.status, 0, appAuto.stderr);
    assert.equal(appAuto.json.state, 'APPLIED_IN_PLACE');
    assert.equal(loadStyleProfile({ id: 'auto-style', source: 'global', env }).profile.rules.length, 1);

    // Instant rollback works cleanly on auto-evolved profile
    const rb = rollbackStyleProfile({ id: 'auto-style', env });
    assert.equal(rb.profile.rules.length, 0);

    // Anti-bloat hard locks (e.g. 15-rule cap) STILL reject invalid proposals even in auto mode!
    const fifteenDistinct = [
      ['prose', '严禁在正文中用圆括号塞实验数据，所有实验观测一律用英文从句直述。'],
      ['prose', '连接词禁止连续三段使用相同转折副词开头。'],
      ['prose', '术语首次出现必须给出全称并在后文严格固定大小写。'],
      ['prose', '定性形容词必须紧跟可核查的机制解释而非空洞吹捧。'],
      ['prose', '被动语态与主动语态按主语职责区分且同段不混杂。'],
      ['figure-table', '所有表格表头必须显式标注物理量纲或无量纲说明。'],
      ['figure-table', '汇报精度提升时必须同句交代耗时或显存折中开销。'],
      ['figure-table', '曲线图图例顺序必须与正文叙述顺序保持严格一致。'],
      ['figure-table', '消融表首行固定放置完整模型以便逐行对照衰减幅度。'],
      ['structure-rigor', '引言贡献列表严格控制在三条以内且逐条绑定后续章节。'],
      ['structure-rigor', '方法章开篇先形式化定义输入输出张量再写算法流程。'],
      ['structure-rigor', '局限性小节必须坦诚交代极端分布下的失效边界条件。'],
      ['rebuttal', '审稿回信每条开头先给结论摘要再附修改段落定位。'],
      ['rebuttal', '不同审稿人提出同类质疑时独立完整作答不敷衍跳转。'],
      ['rebuttal', '礼貌致谢仅限首尾总括段且不在逐点答复内重复堆砌。'],
    ];
    for (const [sc, rl] of fifteenDistinct) {
      applyStyleOps({
        id: 'auto-style',
        ops: [{ op: 'ADD', scope: sc, rule: rl }],
        env,
      });
    }
    const wsCap = path.join(sb, 'ws-auto-cap');
    fs.mkdirSync(wsCap, { recursive: true });
    selectActiveStyle({ cwd: wsCap, id: 'auto-style', mode: 'A', env });
    appendAuthorFeedback({ cwd: wsCap, text: '新增第十六条完全不同主题的礼貌致谢位置约束规范。', scope: 'rebuttal', env });
    const propCap = proposeRetro({ cwd: wsCap, retroMode: 'auto', env });
    if (propCap.proposal.styleOps.some((op) => op.op === 'ADD')) {
      assert.throws(
        () => applyRetro({ cwd: wsCap, proposalId: propCap.proposal.proposalId, choice: 'A', auto: true, env }),
        (err) => err.code === 'STYLE_RULE_CAP_EXCEEDED'
      );
    }

    setRetroPolicy({ mode: 'manual', env });
    assert.equal(getRetroPolicy({ env }), 'manual');
  });

  test('AC-170-23: cross-paper optimization-backlog idempotent workspace counting, 🔴/🟡/🟢 priority escalation & zero manuscript privacy', () => {
    const sb = allocTmp('v170-ac23-');
    const env = makeSandboxEnv(sb);

    const ws1 = path.join(sb, 'Confidential_Cancer_Immunotherapy_Paper1');
    const ws2 = path.join(sb, 'Confidential_Fusion_Reactor_Paper2');
    const ws3 = path.join(sb, 'Confidential_Crypto_ZeroDay_Paper3');
    for (const w of [ws1, ws2, ws3]) fs.mkdirSync(w, { recursive: true });

    const sharedFrictionItem = {
      key: 'D3:manuscript-lint:T3_caption_conciseness',
      modulePath: 'plugin/hooks/lib-prose-table-lint.mjs',
      suggestion: '在 Confidential_Cancer_Immunotherapy_Paper1/main.tex 优化题注单句提示词与门禁示例对齐。',
    };
    const amendItem = {
      key: 'AMEND:companion-symbol-prescan',
      modulePath: 'plugin/hooks/lib-revision-baseline.mjs',
      suggestion: 'Wave 1 开局自动扫描补充材料同名符号避免中途扩权。',
    };
    const gradItem = {
      key: 'GRADUATE:M3_prose_data_parens',
      modulePath: 'plugin/hooks/lib-style-profiles.mjs',
      suggestion: '对已由 M3 硬拦截的括号规则给出可选瘦身提示。',
    };

    // Workspace 1: harvest twice -> idempotent count stays 1!
    updateOptimizationBacklog({ items: [sharedFrictionItem, amendItem, gradItem], cwd: ws1, env });
    const afterWs1Repeat = updateOptimizationBacklog({ items: [sharedFrictionItem], cwd: ws1, env });
    assert.equal(afterWs1Repeat.items.find((i) => i.key === sharedFrictionItem.key)?.count, 1, 'Same workspace repeat must stay idempotent');

    // Workspace 2 -> sharedFrictionItem count = 2 (🟡 P1)
    const afterWs2 = updateOptimizationBacklog({ items: [sharedFrictionItem], cwd: ws2, env });
    assert.equal(afterWs2.items.find((i) => i.key === sharedFrictionItem.key)?.count, 2);
    assert.equal(afterWs2.items.find((i) => i.key === sharedFrictionItem.key)?.level, '🟡 P1');

    // Workspace 3 -> sharedFrictionItem count = 3 (escalates to 🔴 P0 and sorts first!)
    const afterWs3 = updateOptimizationBacklog({ items: [sharedFrictionItem], cwd: ws3, env });
    const items = afterWs3.items;
    assert.equal(items[0].key, sharedFrictionItem.key);
    assert.equal(items[0].count, 3);
    assert.equal(items[0].level, '🔴 P0');
    assert.equal(items[1].level, '🟡 P1');
    assert.equal(items[2].level, '🟢 P2');

    const md = fs.readFileSync(path.join(env.APS_DIAGNOSTICS_HOME, 'optimization-backlog.md'), 'utf8');
    const jsonRaw = fs.readFileSync(path.join(env.APS_DIAGNOSTICS_HOME, 'optimization-backlog.json'), 'utf8');
    for (const secretTitle of [
      'Confidential_Cancer_Immunotherapy_Paper1',
      'Confidential_Fusion_Reactor_Paper2',
      'Confidential_Crypto_ZeroDay_Paper3',
    ]) {
      assert.equal(md.includes(secretTitle), false, `Backlog markdown leaked "${secretTitle}"`);
      assert.equal(jsonRaw.includes(secretTitle), false, `Backlog JSON leaked "${secretTitle}"`);
    }
  });

  test('AC-170-24: build-targets & validate-targets v1.7.0 3-host parity + reinstall/uninstall preserves styles/ and diagnostics/', () => {
    const outDir = allocTmp('v170-dist-');
    buildTargets({ out: outDir });
    const valRes = validateTargets({ out: outDir });
    assert.equal(valRes.ok, true, valRes.errors.join('; '));

    for (const host of ['claude-code', 'codex', 'gemini-cli']) {
      const hostBundleDir = path.join(outDir, host, SLUG);
      const bundleJson = JSON.parse(fs.readFileSync(path.join(hostBundleDir, 'aps-bundle.json'), 'utf8'));
      assert.equal(bundleJson.version, '1.8.0');
      assert.equal(typeof bundleJson.gitCommit, 'string');
      for (const reqHook of ['lib-swarm-diagnostics.mjs', 'lib-style-profiles.mjs', 'lib-retro-audit.mjs']) {
        assert.equal(fs.existsSync(path.join(hostBundleDir, 'hooks', reqHook)), true, `${host} missing hooks/${reqHook}`);
      }
      const coordCompiled = fs.readFileSync(path.join(hostBundleDir, 'skills', SLUG, 'SKILL.md'), 'utf8');
      assert.deepEqual(findAntigravityLeaks(coordCompiled), []);
    }

    // Reinstall & uninstall preserve ~/.accept-paper-swarm/styles/** and diagnostics/**
    const sb = makeFakeInstallerSandbox('v170-ac24-preserve-');
    const userApsDir = path.join(sb.home, '.accept-paper-swarm');
    const preciousStyle = writeRel(userApsDir, 'styles/precious-author.style.json', {
      schema: STYLE_SCHEMA,
      id: 'precious-author',
      label: 'Precious Author Style',
      description: 'Must survive reinstall and uninstall',
      updatedAt: '2026-12-22',
      generation: 5,
      clonedFrom: null,
      rules: [{ id: 'R-01', scope: 'prose', rule: '作者多年积累的珍贵行文铁律在卸载或重装后必须完好保留。' }],
    });
    const preciousBacklog = writeRel(userApsDir, 'diagnostics/optimization-backlog.md', '# Precious Backlog\n');
    const styleSha = sha256File(preciousStyle);
    const backlogSha = sha256File(preciousBacklog);

    const inst = sb.runInstall('--host', 'claude-code');
    assert.equal(inst.status, 0, inst.stderr + inst.stdout);
    const reinst = sb.runInstall('--host', 'claude-code', '--force-reinstall');
    assert.equal(reinst.status, 0, reinst.stderr + reinst.stdout);
    const uninst = sb.runInstall('--host', 'claude-code', '--uninstall');
    assert.equal(uninst.status, 0, uninst.stderr + uninst.stdout);
    assert.match(uninst.stdout, /Preserved.*styles.*diagnostics/i);

    assert.equal(fs.existsSync(preciousStyle), true);
    assert.equal(fs.existsSync(preciousBacklog), true);
    assert.equal(sha256File(preciousStyle), styleSha);
    assert.equal(sha256File(preciousBacklog), backlogSha);
    assert.equal(readInstallReceipt({ env: { ...sb.baseEnv, APS_HOME: userApsDir } })?.hosts['claude-code']?.installed, false);
  });
});

// =============================================================================================
// Section 5. Arch §12 Mandatory Cross-Regression Invariants (1..3)
// =============================================================================================

describe('Arch §12 Cross-Regression Invariants: Hook Byte-Identity, Stop-Gate Contract & Ownership-Audit Coexistence', () => {
  test('Cross-Regression 1: 4-host PreToolUse allow/deny decision JSON bytes are identical before and after unwritable diagnostics home', () => {
    const sb = allocTmp('v170-xreg1-');
    const normalEnv = makeSandboxEnv(path.join(sb, 'normal'));
    const blocker = path.join(sb, 'diag-file-blocker');
    fs.writeFileSync(blocker, 'unwritable');
    const readonlyDiagEnv = { ...normalEnv, APS_DIAGNOSTICS_HOME: path.join(blocker, 'readonly-sub') };

    const ws = path.join(sb, 'ws');
    fs.mkdirSync(ws, { recursive: true });
    atomicWriteJson(path.join(ws, `.${SLUG}`, 'ownership.json'), buildDefaultOwnership());
    const writerTr = writeTranscript(path.join(sb, 'writer.jsonl'), workerSteps('draft-writer'));

    // Antigravity allow + deny
    for (const targetRel of ['work/06-drafts/sections/sec-01.tex', 'inputs/readonly.md']) {
      const agyPayload = {
        conversationId: 'conv-xreg1',
        transcriptPath: writerTr,
        cwd: ws,
        toolCall: { name: 'write_file', args: { Path: path.join(ws, ...targetRel.split('/')) } },
      };
      assert.deepEqual(
        JSON.stringify(evaluateAntigravityPreTool(agyPayload, readonlyDiagEnv)),
        JSON.stringify(evaluateAntigravityPreTool(agyPayload, normalEnv))
      );
    }

    // Claude Code, Codex, Gemini CLI allow + deny stdout bytes & exitCode
    registerSessionRole({ sessionId: 'gem-xreg1', role: 'draft-writer', host: 'gemini-cli', env: normalEnv });
    for (const [host, allowPayload, denyPayload] of [
      [
        'claude-code',
        { session_id: 'cc-x', cwd: ws, tool_name: 'Write', tool_input: { file_path: 'work/06-drafts/sections/a.tex' }, agent_type: 'aps-draft-writer' },
        { session_id: 'cc-x', cwd: ws, tool_name: 'Write', tool_input: { file_path: 'inputs/ro.md' }, agent_type: 'aps-draft-writer' },
      ],
      [
        'codex',
        { session_id: 'cx-x', cwd: ws, tool_name: 'Write', tool_input: { file_path: 'work/06-drafts/sections/a.tex' }, agent_id: 'w1', agent_type: 'aps-draft-writer' },
        { session_id: 'cx-x', cwd: ws, tool_name: 'Write', tool_input: { file_path: 'inputs/ro.md' }, agent_id: 'w1', agent_type: 'aps-draft-writer' },
      ],
      [
        'gemini-cli',
        { session_id: 'gem-xreg1', cwd: ws, tool_name: 'write_file', tool_input: { file_path: 'work/06-drafts/sections/a.tex' } },
        { session_id: 'gem-xreg1', cwd: ws, tool_name: 'write_file', tool_input: { file_path: 'inputs/ro.md' } },
      ],
    ]) {
      for (const pl of [allowPayload, denyPayload]) {
        const outNormal = runHook({ host, event: 'pre-tool', payload: pl, env: normalEnv });
        const outReadonly = runHook({ host, event: 'pre-tool', payload: pl, env: readonlyDiagEnv });
        assert.equal(outReadonly.exitCode, outNormal.exitCode);
        assert.equal(outReadonly.stdout, outNormal.stdout, `${host} pre-tool stdout bytes changed under readonly diagnostics`);
      }
    }
    unregisterSessionRole({ sessionId: 'gem-xreg1', env: normalEnv });
  });

  test('Cross-Regression 2: stop-gate & evaluateDeliveryText preserve exact reason strings and leak zero internal artifactsOnDisk keys', () => {
    const sb = allocTmp('v170-xreg2-');
    const ws = path.join(sb, 'ws');
    writeRel(ws, 'work/05-outline/output/outline-blueprint.md', '# Outline\n');
    writeRel(ws, 'work/05-outline/output/section-task-cards.json', '{"sections":[]}\n');
    writeRel(ws, 'work/05-outline/output/global-macros.tex', '% macros\n');
    writeRel(ws, 'work/05-outline/output/claim-evidence-map.json', '{"claims":[]}\n');

    const tr = writeTranscript(
      path.join(sb, 'outline.jsonl'),
      workerSteps('outline-planner', [step.postAndWait('@coordinator Outline artifacts written without token')])
    );
    const stopOut = evaluateStopContract(stopPayload(tr, { conversationId: 'conv-xreg2', cwd: ws }));
    assert.equal(stopOut.decision, 'continue');
    assert.match(stopOut.reason, /OUTLINE_STATUS/i);
    assert.equal(Object.hasOwn(stopOut, 'artifactsOnDisk'), false, 'Internal artifactsOnDisk must not leak into hook output');

    const deliv = evaluateDeliveryText({ role: 'draft-checker', text: 'Reviewed section 1 without verdict token', cwd: ws });
    assert.equal(deliv.ok, false);
    assert.match(deliv.reason, /VERDICT/);
    assert.equal(Object.hasOwn(deliv, 'artifactsOnDisk'), false);
  });

  test('Cross-Regression 3: ownership-audit hard/soft violation sets stay invariant when diagnostics files & sealed coordinator ledgers appear', () => {
    const sb = allocTmp('v170-xreg3-');
    const env = makeSandboxEnv(sb);
    const ws = path.join(sb, 'ws');
    fs.mkdirSync(ws, { recursive: true });
    atomicWriteJson(path.join(ws, `.${SLUG}`, 'ownership.json'), buildDefaultOwnership());
    writeRel(ws, 'inputs/review-comments.md', 'Original review\n');

    const snap = runRuntimeCli(['snapshot', '--cwd', ws, '--json'], { cwd: ws, env });
    assert.equal(snap.status, 0);

    // Inside the audit window:
    // (a) diagnostics blackbox writes into .accept-paper-swarm/diagnostics/**
    recordSwarmDiagnosticIncident(ws, {
      dimension: 'D3',
      code: 'GATE_RETRY_FRICTION',
      role: 'lit-researcher',
      module: 'plugin/hooks/paper-tools-cli.mjs',
      humanSummary: 'Repeated bib lint failure during wave',
      env,
    });
    // (b) coordinator writes sealed ledgers via style select + retro feedback + propose
    createStyleProfile({ id: 'audit-coexist', label: 'Audit Coexist', env });
    selectActiveStyle({ cwd: ws, id: 'audit-coexist', mode: 'A', env });
    appendAuthorFeedback({ cwd: ws, text: '方法章开篇必须先界定符号集合与核心假设前提。', scope: 'structure-rigor', env });
    proposeRetro({ cwd: ws, env });

    // (c) simulated worker violations: 1 HARD (inputs/review-comments.md) + 1 SOFT (work/06-drafts/sections/sec-01.tex)
    writeRel(ws, 'inputs/review-comments.md', 'TAMPERED\n');
    writeRel(ws, 'work/06-drafts/sections/sec-01.tex', 'wrong role output\n');

    const audit = runRuntimeCli(['ownership-audit', '--cwd', ws, '--before', snap.json.file, '--roles', 'lit-researcher', '--json'], {
      cwd: ws,
      env,
    });
    assert.equal(audit.status, 1);
    assert.deepEqual(
      audit.json.hardViolations.map((v) => `${v.change}:${v.rel}`),
      ['modified:inputs/review-comments.md'],
      'Diagnostics & sealed coordinator ledgers must NOT appear in hardViolations'
    );
    assert.deepEqual(
      audit.json.softViolations.map((v) => v.rel),
      ['work/06-drafts/sections/sec-01.tex'],
      'Diagnostics & sealed coordinator ledgers must NOT appear in softViolations'
    );
  });
});
