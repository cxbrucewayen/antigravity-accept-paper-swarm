/**
 * Full-coverage automated acceptance & CSO security/performance test suite for
 * `accept-paper-swarm` v1.6.0 (`AC-160-01` .. `AC-160-21` & `docs/specs/v1.6.0-optimization-arch.md`).
 *
 * Enforces CSO L1–L7:
 *   - Direct static ESM imports of all 4 pure domain submodules (`lib-prose-table-lint.mjs`,
 *     `lib-revision-baseline.mjs`, `lib-aux-bridge.mjs`, `lib-pdf-geometry.mjs`) plus
 *     `paper-tools-cli.mjs`, `pre-tool-write.mjs`, `stop-gate.mjs`, and `hook-entry.mjs`.
 *   - Exact repo-relative string literal contract verification on `'plugin/hooks.json'`,
 *     `'plugin/plugin.json'`, `'plugin/rules/AGENTS.md'`, and
 *     `'plugin/assets/templates/response-letter/main.tex'`.
 *   - Positive, negative, boundary-exemption, and 60 KB `< 100 ms` linear O(N) anti-ReDoS tests.
 */
import assert from 'node:assert/strict';
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { performance } from 'node:perf_hooks';
import { describe, test } from 'node:test';
import * as zlib from 'node:zlib';

import {
  CANONICAL_CHAPTER_KEYS,
  DEFAULT_CHAPTER_BUDGETS,
  classifyCanonicalChapterHeading,
  countCleanTexWordsLinear,
  extractManuscriptSectionMetricsLinear,
  resolveFirstWriteChapterBudgets,
  scanCaptionConciseness,
  scanDraftFloatLockToggle,
  scanEntityFontAndHyphenConsistency,
  scanProseCleanlinessV160,
  scanResponseProseLeaksAndTone,
  scanSectionWordEnvelope,
  scanTableCleanlinessAndScale,
  splitExcerptParagraphBlocksStrict,
} from '../plugin/hooks/lib-prose-table-lint.mjs';
import {
  applyAtomicContractAmendment,
  compileConsistencyTransformRules,
  discoverCompanionTexTargets,
  discoverWritingStandardsPackage,
  extractBaselineStyleProfile,
  isOutOfAnchorDiffConsistencyWhitelisted,
  lookupApprovedAuthorDecision,
  validateConsistencyLockSchema,
  validateContractPlanApprovals,
} from '../plugin/hooks/lib-revision-baseline.mjs';
import {
  buildManuscriptAuxBridge,
  copyOrWritePdfWithLockFallback,
  parseManuscriptAuxAndBbl,
  renderHyperrefSafeAuxBridgeTex,
  renderLockedPdfRecoveryBanner,
  sanitizeAuxToken,
  sanitizeLabelKey,
} from '../plugin/hooks/lib-aux-bridge.mjs';
import { inspectPdfPhysicalGeometry } from '../plugin/hooks/lib-pdf-geometry.mjs';
import {
  PaperToolsError,
  SUBCOMMANDS,
  initWorkspace,
  logAudit,
  manuscriptLint,
  markedManuscript,
  responseLetterLint,
  revisionInit,
  revisionScopeAudit,
  stageDeliverable,
  validateRevisionContractV11,
} from '../plugin/hooks/paper-tools-cli.mjs';
import { evaluateAntigravityPreTool } from '../plugin/hooks/pre-tool-write.mjs';
import { evaluateDeliveryText, evaluateStopContract } from '../plugin/hooks/stop-gate.mjs';
import { runHook } from '../plugin/hooks/hook-entry.mjs';
import {
  DEFAULT_OWNERSHIP,
  PAPER_SWARM_ROLES,
  atomicWriteJson,
  checkSwarmOwnership,
  evaluateWorkerWrite,
} from '../plugin/hooks/lib-swarm-scope.mjs';
import { DEAI_FORBIDDEN_LINT_FLAGS, evaluateShellCommand } from '../plugin/hooks/core/shell-guard.mjs';
import * as claudeCodeAdapter from '../plugin/hooks/adapters/claude-code.mjs';
import * as codexAdapter from '../plugin/hooks/adapters/codex.mjs';
import * as geminiCliAdapter from '../plugin/hooks/adapters/gemini-cli.mjs';
import { getAdapter } from '../plugin/hooks/adapters/index.mjs';
import * as apsRuntimeCli from '../plugin/hooks/aps-runtime-cli.mjs';
import { installCodexWorkspaceHooks } from '../plugin/hooks/core/codex-workspace.mjs';
import { runBibAudit } from '../orchestrator/lib/bib-audit.mjs';
import { buildTargets, rewriteSkillForHost } from '../scripts/build-targets.mjs';
import { findAntigravityLeaks } from '../scripts/validate-targets.mjs';
import {
  PLUGIN_DIR,
  REPO_ROOT,
  SLUG,
  isolatedHookEnv,
  makeTmpDir,
  rmrf,
  runPaperCli,
  withStateRoot,
  writeRel,
} from './helpers/swarm-fixtures.mjs';

const DIR_LINK_TYPE = process.platform === 'win32' ? 'junction' : 'dir';
const LOCKED_RESPONSE_STY_SHA256 = '45b6363bfd4adf0ce13c93bc9be3ba3a85c7c8c35607c3ee9b57521f232a8156';

function withTmp(prefix, fn) {
  const dir = makeTmpDir(prefix);
  try {
    return fn(dir);
  } finally {
    rmrf(dir);
  }
}

function readRepoText(relLiteral) {
  return fs.readFileSync(path.join(REPO_ROOT, relLiteral), 'utf8');
}

function sha256File(absPath) {
  return crypto.createHash('sha256').update(fs.readFileSync(absPath)).digest('hex');
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

function makePngBuffer(width = 1200, height = 600) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const idat = zlib.deflateSync(Buffer.from([0, 0, 0, 255]));
  return Buffer.concat([sig, pngChunk('IHDR', ihdr), pngChunk('IDAT', idat), pngChunk('IEND', Buffer.alloc(0))]);
}

/**
 * Synthesizes a valid `%PDF-1.4` binary Buffer with a FlateDecode-compressed content stream
 * and configurable font Subtype (`Type1` vs `Type3`) for deterministic geometry probing.
 */
function buildSyntheticPdfBuffer({ contentOps, fontSubtype = 'Type1', fontName = 'Helvetica', compress = true }) {
  const streamRaw = Buffer.from(contentOps.join('\n') + '\n', 'latin1');
  const streamPayload = compress ? zlib.deflateSync(streamRaw) : streamRaw;
  const filterEntry = compress ? ' /Filter /FlateDecode' : '';

  const chunks = [Buffer.from('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n', 'latin1')];
  const offsets = [0];
  let byteLen = chunks[0].length;

  const pushObj = (id, dictStr, streamBuf = null) => {
    offsets[id] = byteLen;
    const head = Buffer.from(`${id} 0 obj\n${dictStr}\n`, 'latin1');
    chunks.push(head);
    byteLen += head.length;
    if (streamBuf) {
      const sHead = Buffer.from('stream\n', 'latin1');
      const sTail = Buffer.from('\nendstream\n', 'latin1');
      chunks.push(sHead, streamBuf, sTail);
      byteLen += sHead.length + streamBuf.length + sTail.length;
    }
    const end = Buffer.from('endobj\n', 'latin1');
    chunks.push(end);
    byteLen += end.length;
  };

  pushObj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  pushObj(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
  pushObj(
    3,
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>'
  );
  pushObj(4, `<< /Length ${streamPayload.length}${filterEntry} >>`, streamPayload);
  pushObj(5, `<< /Type /Font /Subtype /${fontSubtype} /BaseFont /${fontName} >>`);

  const xrefOffset = byteLen;
  const xrefLines = ['xref', '0 6', '0000000000 65535 f '];
  for (let id = 1; id <= 5; id++) {
    xrefLines.push(`${String(offsets[id]).padStart(10, '0')} 00000 n `);
  }
  xrefLines.push('trailer', '<< /Size 6 /Root 1 0 R >>', 'startxref', String(xrefOffset), '%%EOF', '');
  chunks.push(Buffer.from(xrefLines.join('\n'), 'latin1'));
  return Buffer.concat(chunks);
}

/** Builds a clean Mode E manuscript + standalone Supplementary Material fixture. */
function createV160ManuscriptFixture(baseDir, relDir = 'inputs/paper-v160') {
  const paperRoot = path.join(baseDir, ...relDir.split('/'));
  fs.mkdirSync(path.join(paperRoot, 'sections'), { recursive: true });
  fs.mkdirSync(path.join(paperRoot, 'figures'), { recursive: true });

  fs.writeFileSync(path.join(paperRoot, 'cas-sc.cls'), '% Read-only Elsevier cas-sc stub\n\\NeedsTeXFormat{LaTeX2e}\n', 'utf8');
  fs.writeFileSync(path.join(paperRoot, 'figures', 'arch.pdf'), buildSyntheticPdfBuffer({ contentOps: ['BT /F1 10 Tf 72 700 Td (Figure) Tj ET'] }));

  fs.writeFileSync(
    path.join(paperRoot, 'main.tex'),
    [
      '\\documentclass{cas-sc}',
      '\\usepackage{amsmath,booktabs,graphicx,hyperref}',
      '\\begin{document}',
      '\\title{Surrogate Pre-Screening for High-Dimensional Optimization}',
      '\\author{Anonymous Author(s)}',
      '\\begin{abstract}',
      'We propose a surrogate pre-screening framework for expensive black-box optimization under tight Function Evaluations (FEs) budgets. Across thirty benchmarks, our method reduces estimation error while maintaining fast convergence and stable runtime scaling across diverse landscapes.',
      '\\end{abstract}',
      '\\input{sections/intro}',
      '\\input{sections/method}',
      '\\input{sections/experiments}',
      '\\input{sections/conclusion}',
      '\\bibliographystyle{elsarticle-num}',
      '\\bibliography{refs}',
      '\\end{document}',
      '',
    ].join('\n'),
    'utf8'
  );

  fs.writeFileSync(
    path.join(paperRoot, 'sections', 'intro.tex'),
    [
      '\\section{Introduction}\\label{sec:intro}',
      'Evolutionary search relies on proxy pre-screening under limited Function Evaluations (FEs)~\\cite{runarsson2000stochastic}.',
      'Earlier work used \\texttt{DifferentialEvolution} with $1$-NN local models on I-V curves and Vargha-Delaney effect sizes.',
      '',
    ].join('\n'),
    'utf8'
  );

  fs.writeFileSync(
    path.join(paperRoot, 'sections', 'method.tex'),
    [
      '\\section{Methodology}\\label{sec:method}',
      'Given candidate pool $\\mathcal{P}$, the predictive residual is measured by $E_{rms}$ before exact evaluation.',
      'Specifically, the clamping weight is $\\omega_i = \\max(d_i, 1)^{-1/2}$ for each candidate $x_i$ in Eq.~(1).',
      '\\begin{figure}[htbp]',
      '\\centering',
      '\\includegraphics[width=0.95\\textwidth]{figures/arch.pdf}',
      '\\caption{Overview of the two-stage surrogate pre-screening pipeline.}\\label{fig:arch}',
      '\\end{figure}',
      '',
    ].join('\n'),
    'utf8'
  );

  fs.writeFileSync(
    path.join(paperRoot, 'sections', 'experiments.tex'),
    [
      '\\section{Experimental Setup and Results}\\label{sec:setup}',
      'All experiments were executed on an Intel Xeon Gold 6248R CPU at 3.0 GHz.',
      '\\begin{table}[htbp]',
      '\\caption{Runtime and residual error across benchmark suites.}\\label{tab:ablation}',
      '\\begin{tabular}{lcc}',
      '\\toprule',
      'Method & Error & Runtime / ms \\\\',
      '\\midrule',
      'Baseline & 0.412 & 18.4 \\\\',
      '\\textbf{Proposed} & \\textbf{0.219} & \\textbf{11.2} \\\\',
      '\\bottomrule',
      '\\end{tabular}',
      '\\end{table}',
      '',
    ].join('\n'),
    'utf8'
  );

  fs.writeFileSync(
    path.join(paperRoot, 'sections', 'conclusion.tex'),
    [
      '\\section{Conclusion}\\label{sec:conclusion}',
      'All experiments were executed on an Intel Xeon Gold 6248R CPU at 3.0 GHz.',
      'We presented a surrogate prescreening method that improves sample efficiency and reduces $E_{\\text{RMS}}$ across high-dimensional tasks.',
      '',
    ].join('\n'),
    'utf8'
  );

  fs.writeFileSync(
    path.join(paperRoot, 'supplementary.tex'),
    [
      '\\documentclass{article}',
      '\\usepackage{amsmath,booktabs}',
      '\\title{Supplementary Material for Surrogate Pre-Screening}',
      '\\begin{document}',
      '\\maketitle',
      '\\section{Additional Proofs}\\label{sec:supp-proof}',
      'In supplementary tests, proxy pre-screening with \\texttt{DifferentialEvolution} and $1$-NN models reduces $E_{rms}$ on I-V traces.',
      '\\end{document}',
      '',
    ].join('\n'),
    'utf8'
  );

  fs.writeFileSync(
    path.join(paperRoot, 'refs.bib'),
    [
      '@article{runarsson2000stochastic,',
      '  author = {Runarsson, Thomas P. and Yao, Xin},',
      '  title = {Stochastic Ranking for Constrained Evolutionary Optimization},',
      '  journal = {IEEE Transactions on Evolutionary Computation},',
      '  volume = {4},',
      '  number = {3},',
      '  pages = {284--294},',
      '  year = {2000}',
      '}',
      '',
    ].join('\n'),
    'utf8'
  );

  return paperRoot;
}

function makeSampleConsistencyLock() {
  return {
    lockVersion: '1.0',
    canonicalTerms: [
      {
        canonical: 'surrogate pre-screening',
        variants: ['surrogate prescreening', 'proxy pre-screening'],
      },
    ],
    symbolSubscriptMap: [
      {
        concept: 'root-mean-square error',
        canonicalMath: 'E_{\\mathrm{rms}}',
        legacyVariants: ['E_{rms}', 'E_{\\text{RMS}}'],
      },
    ],
    uprightEntityWhitelist: ['DifferentialEvolution', 'NelderMead', 'AdamW'],
    hyphenationRules: [
      { canonical: '1-NN', variants: ['$1$-NN', '1NN'] },
      { canonical: 'I--V', variants: ['I-V'] },
      { canonical: 'Vargha--Delaney', variants: ['Vargha-Delaney'] },
    ],
    acronymFirstExpansionMap: {
      abstract: { FEs: 'Function Evaluations' },
      body: { FEs: { fullName: 'Function Evaluations', ownerFile: 'sections/intro.tex' } },
    },
    sharedSetupCanonicalSection: {
      ownerFile: 'sections/experiments.tex',
      dedupBoilerplates: [
        {
          exactRemovedText: 'All experiments were executed on an Intel Xeon Gold 6248R CPU at 3.0 GHz.',
          allowedCallbackPattern: 'Section~\\ref{sec:setup}',
        },
      ],
    },
  };
}

// =============================================================================================
// 1. AC-160-01 & AC-160-02: Foundation Red Lines, Static Asset Contracts & 4-Host Model Lock
// =============================================================================================

describe('AC-160-01 & AC-160-02: Foundation Red Lines, CSO L5–L7 Contracts & 4-Host Model-Switch Lock', () => {
  test('AC-160-01: 1+18 roles, 17 subcommands, v1.6.0 manifests, AGENTS.md <= 2048B, response-template.sty SHA-256 & main.tex hook', () => {
    assert.equal(PAPER_SWARM_ROLES.length, 18);
    assert.equal(SUBCOMMANDS.length, 17);

    const pkg = JSON.parse(readRepoText('package.json'));
    const pluginManifest = JSON.parse(readRepoText('plugin/plugin.json'));
    const hooksCfg = JSON.parse(readRepoText('plugin/hooks.json'));
    const agentsMd = readRepoText('plugin/rules/AGENTS.md');
    const respMainTex = readRepoText('plugin/assets/templates/response-letter/main.tex');
    const respTplManifest = JSON.parse(readRepoText('plugin/assets/templates/response-letter/template-manifest.json'));
    const stySha = sha256File(path.join(REPO_ROOT, 'plugin/assets/templates/response-letter/response-template.sty'));
    const exampleOwnership = JSON.parse(readRepoText('examples/swarm-ownership.example.json'));

    assert.equal(pkg.version, '1.9.0');
    assert.equal(pkg.dependencies, undefined, 'zero external npm dependencies');
    assert.equal(pluginManifest.version, '1.9.0');
    assert.deepEqual(DEFAULT_OWNERSHIP, exampleOwnership, 'DEFAULT_OWNERSHIP === examples/swarm-ownership.example.json');

    // plugin/hooks.json PreToolUse matcher includes swarm
    const guardBlock = hooksCfg[`${SLUG}-ownership-guard`] || Object.values(hooksCfg)[0];
    assert.ok(guardBlock && Array.isArray(guardBlock.PreToolUse));
    const preMatcher = guardBlock.PreToolUse[0].matcher;
    assert.match(preMatcher, /\bswarm\b/);
    assert.match(preMatcher, /\bwrite_file\b/);
    assert.match(preMatcher, /\bedit_file\b/);

    // CSO L5: plugin/rules/AGENTS.md plain Markdown without frontmatter and <= 2048 bytes
    assert.doesNotMatch(agentsMd, /^---/);
    assert.ok(Buffer.byteLength(agentsMd, 'utf8') <= 2048, `AGENTS.md byte size ${Buffer.byteLength(agentsMd, 'utf8')} > 2048`);
    assert.match(agentsMd, /swarm\{action:"model"\}/);

    // CSO L6: response-template.sty 0-byte untouched SHA-256 + main.tex \InputIfFileExists hook
    assert.equal(stySha, LOCKED_RESPONSE_STY_SHA256);
    assert.equal(respTplManifest.stySha256, LOCKED_RESPONSE_STY_SHA256);
    assert.doesNotMatch(respMainTex, /\r\n/, 'response-letter/main.tex uses pure LF');
    assert.match(respMainTex, /\\InputIfFileExists\{manuscript-aux-labels\.tex\}\{\}\{\}/);

    // Multi-host adapters, runtime CLI, orchestrator & host templates / CI / uninstaller integrity
    assert.ok(Object.keys(claudeCodeAdapter).length > 0);
    assert.ok(Object.keys(codexAdapter).length > 0);
    assert.ok(Object.keys(geminiCliAdapter).length > 0);
    assert.equal(typeof getAdapter('claude-code').parsePreTool, 'function');
    assert.equal(typeof getAdapter('codex').parsePreTool, 'function');
    assert.equal(typeof getAdapter('gemini-cli').parsePreTool, 'function');
    assert.ok(Object.keys(apsRuntimeCli).length > 0);
    assert.equal(typeof runBibAudit, 'function');
    for (const relAsset of [
      '.github/workflows/ci.yml',
      'hosts/claude-code/agent.md.tmpl',
      'hosts/codex/agent.toml.tmpl',
      'hosts/gemini-cli/GEMINI.md.tmpl',
      'hosts/gemini-cli/agent.md.tmpl',
      'hosts/gemini-cli/command-start.toml',
      'uninstall.ps1',
      'uninstall.sh',
      'ARCHITECTURE.md',
      'README.md',
    ]) {
      assert.ok(readRepoText(relAsset).trim().length > 20, `${relAsset} must be non-empty`);
    }
  });

  test('AC-160-02: 4-host PreToolUse physically blocks non-coordinator worker swarm{action:"model"} while allowing coordinator, non-model actions, and foreign swarms (< 5 ms)', () =>
    withTmp('v160-model-lock-', (tmp) => {
      const stateDir = path.join(tmp, 'state');
      const ws = path.join(tmp, 'ws');
      fs.mkdirSync(ws, { recursive: true });
      const env = isolatedHookEnv({
        PLUGIN_ROOT: PLUGIN_DIR,
        PLUGIN_DATA: stateDir,
        SWARM_STATE_ROOT: stateDir,
      });

      const workerTx = writeRel(
        tmp,
        'worker.jsonl',
        JSON.stringify({
          type: 'USER_INPUT',
          content: `@paper-reviser-2 [swarm:${SLUG}] Revise sections/method.tex`,
        }) + '\n'
      );
      const coordTx = writeRel(
        tmp,
        'coord.jsonl',
        [
          JSON.stringify({ type: 'USER_INPUT', content: `/swarm Start ${SLUG} Mode E revision` }),
          JSON.stringify({
            type: 'TOOL_CALL',
            tool_calls: [{ name: 'read_file', args: { Path: path.join(PLUGIN_DIR, 'skills', SLUG, 'SKILL.md') } }],
          }),
        ].join('\n') + '\n'
      );
      const foreignTx = writeRel(
        tmp,
        'foreign.jsonl',
        JSON.stringify({
          type: 'USER_INPUT',
          content: '@be-dev-28 [swarm:gstack-swarm] Build and test repo',
        }) + '\n'
      );

      // 1. Antigravity direct evaluateAntigravityPreTool: worker denied on action:"model"
      const agyDeny = evaluateAntigravityPreTool(
        {
          conversationId: 'conv-w2',
          transcriptPath: workerTx,
          cwd: ws,
          toolCall: { name: 'swarm', args: { action: 'model', model: 'claude-sonnet-4-6' } },
        },
        env
      );
      assert.equal(agyDeny.decision, 'deny');
      assert.match(agyDeny.reason, /Invariant V \(Model-Switch Lock\)/);
      assert.match(agyDeny.reason, /@paper-reviser-2/);

      // Coordinator allowed on action:"model"
      const agyCoordAllow = evaluateAntigravityPreTool(
        {
          conversationId: 'conv-coord',
          transcriptPath: coordTx,
          cwd: ws,
          toolCall: { name: 'swarm', args: { action: 'model', name: 'paper-reviser-2', model: 'gemini-4-carbon-high' } },
        },
        env
      );
      assert.equal(agyCoordAllow.decision, 'allow');

      // Non-model swarm actions (status, models, add, kill, title) short-circuit O(1) in < 5 ms
      const yieldFastBuf = new Int32Array(new SharedArrayBuffer(4));
      let avgNonModelMs = Infinity;
      for (let attempt = 0; attempt < 15 && avgNonModelMs >= 5; attempt++) {
        if (attempt > 0) Atomics.wait(yieldFastBuf, 0, 0, 400);
        const t0 = performance.now();
        for (const act of ['status', 'models', 'add', 'kill', 'title']) {
          const res = evaluateAntigravityPreTool(
            {
              conversationId: 'conv-w2',
              transcriptPath: workerTx,
              cwd: ws,
              toolCall: { name: 'swarm', args: { action: act } },
            },
            env
          );
          assert.equal(res.decision, 'allow');
        }
        avgNonModelMs = Math.min(avgNonModelMs, (performance.now() - t0) / 5);
      }
      assert.ok(avgNonModelMs < 5, `O(1) non-model short-circuit averaged ${avgNonModelMs.toFixed(2)} ms (>= 5 ms)`);

      // Foreign swarm (`[swarm:gstack-swarm]`) calling swarm{action:"model"} -> allow in < 5 ms (warmed average over 25 runs)
      const foreignCallPayload = {
        conversationId: 'conv-gstack',
        transcriptPath: foreignTx,
        cwd: ws,
        toolCall: { name: 'swarm', args: { action: 'model' } },
      };
      assert.equal(evaluateAntigravityPreTool(foreignCallPayload, env).decision, 'allow');
      let foreignMs = Infinity;
      for (let attempt = 0; attempt < 15 && foreignMs >= 5; attempt++) {
        if (attempt > 0) Atomics.wait(yieldFastBuf, 0, 0, 400);
        const tForeign = performance.now();
        for (let k = 0; k < 25; k++) {
          const agyForeign = evaluateAntigravityPreTool(foreignCallPayload, env);
          assert.equal(agyForeign.decision, 'allow');
        }
        foreignMs = Math.min(foreignMs, (performance.now() - tForeign) / 25);
      }
      assert.ok(foreignMs < 5, `Foreign swarm fast-path averaged ${foreignMs.toFixed(2)} ms (>= 5 ms)`);

      // 2. Unified `hook-entry.mjs` across all 4 hosts (`antigravity`, `claude-code`, `codex`, `gemini-cli`)
      const hostPayloads = [
        {
          host: 'antigravity',
          workerPayload: {
            conversationId: 'agy-w',
            transcriptPath: workerTx,
            cwd: ws,
            toolCall: { name: 'swarm', args: { action: 'model', model: 'claude-opus' } },
          },
          coordPayload: {
            conversationId: 'agy-c',
            transcriptPath: coordTx,
            cwd: ws,
            toolCall: { name: 'swarm', args: { action: 'model' } },
          },
          isDenied: (out) => JSON.parse(out.stdout).decision === 'deny',
          getReason: (out) => JSON.parse(out.stdout).reason,
        },
        {
          host: 'claude-code',
          workerPayload: {
            session_id: 'cc-w',
            cwd: ws,
            agent_type: `${SLUG}:aps-lit-researcher`,
            tool_name: 'mcp__swarm__swarm',
            tool_input: { action: 'model', model: 'claude-sonnet' },
          },
          coordPayload: {
            session_id: 'cc-c',
            cwd: ws,
            tool_name: 'mcp__swarm__swarm',
            tool_input: { action: 'model' },
          },
          isDenied: (out) => Boolean(out.stdout) && JSON.parse(out.stdout)?.hookSpecificOutput?.permissionDecision === 'deny',
          getReason: (out) => (out.stdout ? JSON.parse(out.stdout)?.hookSpecificOutput?.permissionDecisionReason || '' : ''),
        },
        {
          host: 'codex',
          workerPayload: {
            session_id: 'cx-w',
            cwd: ws,
            transcript_path: workerTx,
            tool_name: 'swarm',
            tool_input: { action: 'model', model: 'gpt-other' },
          },
          coordPayload: {
            session_id: 'cx-c',
            cwd: ws,
            transcript_path: coordTx,
            tool_name: 'swarm',
            tool_input: { action: 'model' },
          },
          isDenied: (out) => Boolean(out.stdout) && JSON.parse(out.stdout)?.hookSpecificOutput?.permissionDecision === 'deny',
          getReason: (out) => (out.stdout ? JSON.parse(out.stdout)?.hookSpecificOutput?.permissionDecisionReason || '' : ''),
        },
        {
          host: 'gemini-cli',
          workerPayload: {
            session_id: 'gm-w',
            cwd: ws,
            tool_name: 'swarm',
            tool_input: { action: 'model', model: 'other' },
          },
          workerEnvExtra: { APS_ROLE: 'deai-checker' },
          coordPayload: {
            session_id: 'gm-c',
            cwd: ws,
            tool_name: 'swarm',
            tool_input: { action: 'model' },
          },
          isDenied: (out) => Boolean(out.stdout) && JSON.parse(out.stdout)?.decision === 'deny',
          getReason: (out) => (out.stdout ? JSON.parse(out.stdout)?.reason || '' : ''),
        },
      ];

      for (const hp of hostPayloads) {
        const wEnv = { ...env, ...(hp.workerEnvExtra || {}) };
        const deniedOut = runHook({ host: hp.host, event: 'pre-tool', payload: hp.workerPayload, env: wEnv });
        assert.equal(hp.isDenied(deniedOut), true, `${hp.host} must deny worker swarm{action:"model"}`);
        assert.match(hp.getReason(deniedOut), /Invariant V \(Model-Switch Lock\)/, `${hp.host} deny reason`);

        const allowCoord = runHook({ host: hp.host, event: 'pre-tool', payload: hp.coordPayload, env: { ...env } });
        assert.equal(hp.isDenied(allowCoord), false, `${hp.host} must allow coordinator swarm{action:"model"}`);
      }

      // 3. TCB read-only guard on sealed `work/09-revisions/consistency-lock.json` & blind `deai-checker` isolation
      withStateRoot(stateDir, () => {
        atomicWriteJson(path.join(ws, `.${SLUG}`, 'ownership.json'), DEFAULT_OWNERSHIP);

        // Sealed TCB consistency-lock.json is physically denied for all workers (incl. paper-reviser & critic-checker)
        for (const role of ['paper-reviser', 'paper-reviser-1', 'critic-checker']) {
          const wRes = evaluateWorkerWrite({
            role,
            filePath: 'work/09-revisions/consistency-lock.json',
            cwd: ws,
            toolName: 'write_file',
            op: 'write',
          });
          assert.equal(wRes.allowed, false, `${role} must not overwrite sealed TCB consistency-lock.json`);
          assert.match(wRes.reason, /Invariant I/);
        }

        // Draft `work/08-reviews/consistency-lock.json` IS writable by `critic-checker`
        const draftLockWrite = evaluateWorkerWrite({
          role: 'critic-checker',
          filePath: 'work/08-reviews/consistency-lock.json',
          cwd: ws,
          toolName: 'write_file',
          op: 'write',
        });
        assert.equal(draftLockWrite.allowed, true);

        // Blind `deai-checker` cannot read sealed or draft `consistency-lock.json`, CAN read `working-copy/supplementary.tex`
        for (const blockedPath of ['work/09-revisions/consistency-lock.json', 'work/08-reviews/consistency-lock.json']) {
          const readRes = evaluateWorkerWrite({
            role: 'deai-checker',
            filePath: blockedPath,
            cwd: ws,
            toolName: 'Read',
            op: 'read',
          });
          assert.equal(readRes.allowed, false, `deai-checker must be blocked from reading ${blockedPath}`);
        }
        const suppRead = evaluateWorkerWrite({
          role: 'deai-checker',
          filePath: 'work/09-revisions/working-copy/supplementary.tex',
          cwd: ws,
          toolName: 'Read',
          op: 'read',
        });
        assert.equal(suppRead.allowed, true, 'deai-checker can blind-read Supplementary .tex in working-copy');

        // Shell-guard blocks deai-checker from passing --consistency-lock / --baseline-profile, allows --strict-concise / --allow-caption-parens
        for (const forbiddenFlag of [
          '--consistency-lock work/09-revisions/consistency-lock.json',
          '--baseline-profile work/09-revisions/baseline/baseline-profile.json',
          '--sync-aux work/09-revisions/working-copy/main.aux',
          '--aux-out work/09-revisions/response-letter/manuscript-aux-labels.tex',
        ]) {
          const shDeny = evaluateShellCommand({
            command: `node "${PLUGIN_DIR}/hooks/paper-tools-cli.mjs" manuscript-lint --cwd "${ws}" --tex work/09-revisions/working-copy/main.tex ${forbiddenFlag}`,
            role: 'deai-checker',
            baseRole: 'deai-checker',
            identityKind: 'worker',
            cwd: ws,
            host: 'claude-code',
            slug: SLUG,
            stateDir,
          });
          assert.equal(shDeny.allowed, false, `deai-checker shell flag must be blocked: ${forbiddenFlag}`);
        }

        const shAllow = evaluateShellCommand({
          command: `node "${PLUGIN_DIR}/hooks/paper-tools-cli.mjs" manuscript-lint --cwd "${ws}" --tex work/09-revisions/working-copy/main.tex --companion-tex work/09-revisions/working-copy/supplementary.tex --strict-concise --allow-caption-parens`,
          role: 'deai-checker',
          baseRole: 'deai-checker',
          identityKind: 'worker',
          cwd: ws,
          host: 'claude-code',
          slug: SLUG,
          stateDir,
        });
        assert.equal(shAllow.allowed, true, `deai-checker pure boolean flags & working-copy companion allowed: ${shAllow.reason || ''}`);
      });
    }));
});

// =============================================================================================
// 2. AC-160-07 & AC-160-10: Wave 0 `revision-init` Discovery, CSO L1 Boundary, Baseline Profile & Sealed Lock
// =============================================================================================

describe('AC-160-07 & AC-160-10: Wave 0 revision-init Auto-Discovery, CSO L1 Guard & Sealed Consistency Lock', () => {
  test('auto-discovers inputs/writing-standards/, companionTargets[], writes dual baseline-profile.json, and seals TCB consistency-lock.json', () =>
    withTmp('v160-rev-init-', (cwd) => {
      initWorkspace({ cwd });
      createV160ManuscriptFixture(cwd, 'inputs/paper-v160');
      writeRel(cwd, 'inputs/writing-standards/writing-standard.md', '# Domain Writing Standard\n');
      writeRel(cwd, 'inputs/writing-standards/sections/std-01-intro.md', '# Intro Standard\n');
      const draftLock = makeSampleConsistencyLock();
      writeRel(cwd, 'work/08-reviews/consistency-lock.json', JSON.stringify(draftLock, null, 2));

      const res = revisionInit({
        cwd,
        sourcePaperDir: 'inputs/paper-v160',
        consistencyLockPath: 'work/08-reviews/consistency-lock.json',
        mode: 'review',
      });
      assert.equal(res.ok, true);

      // Baseline profile & compatible alias mirror exist and match schema
      const bpPath = path.join(cwd, 'work', '09-revisions', 'baseline', 'baseline-profile.json');
      const bpAliasPath = path.join(cwd, 'work', '09-revisions', 'baseline', 'baseline-style-profile.json');
      assert.equal(fs.existsSync(bpPath), true);
      assert.equal(fs.existsSync(bpAliasPath), true);
      const bp = JSON.parse(fs.readFileSync(bpPath, 'utf8'));
      assert.deepEqual(bp, JSON.parse(fs.readFileSync(bpAliasPath, 'utf8')));

      assert.equal(bp.profileVersion, '1.0');
      assert.equal(bp.mainTex, 'main.tex');
      assert.deepEqual(bp.companionTargets, ['supplementary.tex']);
      assert.equal(bp.documentClass, 'cas-sc');
      assert.equal(bp.captionAlignmentMode, 'left');
      assert.equal(bp.writingStandards.detected, true);
      assert.equal(bp.writingStandards.sourceDirRelOrAbs, 'inputs/writing-standards');
      assert.equal(bp.writingStandards.autoDiscovered, true);
      assert.equal(bp.sections.abstract.found, true);
      assert.ok(bp.sections.abstract.words >= 25);
      assert.equal(bp.sections.conclusion.found, true);
      assert.ok(bp.sections.conclusion.words >= 20);
      assert.equal(bp.figureWidths.length, 1);
      assert.equal(bp.figureWidths[0].normalizedTextwidthRatio, 0.95);

      // Sealed consistency-lock.json written into TCB `work/09-revisions/consistency-lock.json`
      const sealedPath = path.join(cwd, 'work', '09-revisions', 'consistency-lock.json');
      assert.equal(fs.existsSync(sealedPath), true);
      const sealed = JSON.parse(fs.readFileSync(sealedPath, 'utf8'));
      assert.equal(sealed.lockVersion, '1.0');
      assert.deepEqual(sealed.uprightEntityWhitelist, ['DifferentialEvolution', 'NelderMead', 'AdamW']);

      // Resources manifest updated
      const baseManifest = JSON.parse(
        fs.readFileSync(path.join(cwd, 'work', '09-revisions', 'baseline', 'resources-manifest.json'), 'utf8')
      );
      assert.deepEqual(baseManifest.companionTargets, ['supplementary.tex']);
      assert.equal(baseManifest.writingStandards.detected, true);

      // Dangerous TeX primitive in consistency-lock.json is rejected
      const badSchema = validateConsistencyLockSchema({
        lockVersion: '1.0',
        canonicalTerms: [{ canonical: '\\write18{rm -rf /}', variants: ['proxy'] }],
      });
      assert.equal(badSchema.ok, false);
      assert.ok(badSchema.errors.some((e) => /DANGEROUS_TEX/.test(e)));
    }));

  test('CSO L1 strict guard: never probes external parent writing-standards/ without --allow-external-input, and rejects explicit ../outside with exitCode 2', () =>
    withTmp('v160-cso-l1-', (outer) => {
      // Place writing-standards in outer/writing-standards (OUTSIDE outer/workspace)
      writeRel(outer, 'writing-standards/writing-standard.md', '# External Parent Pack\n');
      const ws = path.join(outer, 'workspace');
      fs.mkdirSync(ws, { recursive: true });
      // Put source paper directly at ws root or ws/paper where parent of ws is outer
      createV160ManuscriptFixture(outer, 'workspace');

      // 1. Direct `discoverWritingStandardsPackage` with sourcePaperDir = ws (parent is `outer`, outside `cwd = ws`)
      const noExt = discoverWritingStandardsPackage({
        cwd: ws,
        sourcePaperDir: '.',
        allowExternalInput: false,
      });
      assert.equal(noExt.detected, false, 'CSO L1: must NOT probe parent directory outside cwd without allowExternalInput');

      // 2. With allowExternalInput: true, parent writing-standards/ IS safely discovered
      const withExt = discoverWritingStandardsPackage({
        cwd: ws,
        sourcePaperDir: '.',
        allowExternalInput: true,
      });
      assert.equal(withExt.detected, true);
      assert.ok(withExt.filesDetected.includes('writing-standard.md'));

      // 3. Explicit --writing-standards ../writing-standards without --allow-external-input throws exitCode 2
      const cliOut = runPaperCli(['revision-init', '--source-paper-dir', '.', '--writing-standards', '../writing-standards'], {
        cwd: ws,
      });
      assert.equal(cliOut.status, 2);
    }));
});

// =============================================================================================
// 3. AC-160-08: Dual-Layer `revision-scope-audit` (Substantive Anchor Lock + Consistency Dictionary)
// =============================================================================================

describe('AC-160-08: Dual-Layer revision-scope-audit (Consistency Dictionary Whitelist vs Smuggling Block)', () => {
  test('allows cross-chapter & Supplementary consistency-lock.json normalizations outside anchors, but blocks smuggled substantive edits with OUT_OF_ANCHOR_CHANGE', () =>
    withTmp('v160-dual-scope-', (cwd) => {
      initWorkspace({ cwd });
      createV160ManuscriptFixture(cwd, 'inputs/paper-v160');
      const lockObj = makeSampleConsistencyLock();
      writeRel(cwd, 'work/08-reviews/consistency-lock.json', JSON.stringify(lockObj, null, 2));

      // v1.2 dual-layer contract: only sections/method.tex has a substantive REQ-01 anchor!
      // sections/intro.tex, sections/conclusion.tex, and supplementary.tex have NO REQ anchors,
      // only global consistency-lock normalizations.
      const contract = {
        contractVersion: '1.2',
        reviewMode: 'review',
        reviewModeReason: 'Peer-review comments from 2 reviewers',
        scopeMode: 'strict_explicit_only',
        venueSource: 'inherited',
        effectiveVenue: 'Elsevier CAS',
        venueSelectionReason: 'Inherited from cas-sc.cls',
        consistencyLockPath: 'work/09-revisions/consistency-lock.json',
        companionTargets: ['supplementary.tex'],
        syncAllowedFiles: ['sections/intro.tex', 'sections/conclusion.tex'],
        generateCleanPdf: true,
        generateMarkedPdf: true,
        requestedChangeCount: 1,
        allowedNewFiles: [],
        requestedChanges: [
          {
            changeId: 'REQ-01',
            reviewerId: 'Reviewer 1',
            commentIndex: 1,
            underlyingDoubt: 'technical_validity',
            requestVerbatim: 'Add epsilon floor in clamping weight in Section 2.',
            action: 'revise',
            operation: 'replace',
            inspectionTargets: ['sections/method.tex'],
            allowedFiles: ['sections/method.tex'],
            allowedLocations: [
              {
                file: 'sections/method.tex',
                section: '2 Methodology',
                anchorBefore: 'Specifically, the clamping weight is ',
                baselineExcerpt: '$\\omega_i = \\max(d_i, 1)^{-1/2}$',
                anchorAfter: ' for each candidate $x_i$ in Eq.~(1).',
              },
            ],
            allowedAuxiliaryFiles: [],
            allowBibChange: false,
            allowFigureChange: false,
            allowLinkedSectionChange: false,
            standardRefs: ['rigor Logic 5'],
            evidenceNeeds: ['Epsilon floor'],
            verificationItems: ['Anchor-bounded diff'],
            acceptance: 'Clamping weight includes epsilon floor.',
          },
        ],
        observedButNotApplied: [],
      };
      writeRel(cwd, 'work/08-reviews/contract-draft.json', JSON.stringify(contract, null, 2));

      const initRes = revisionInit({
        cwd,
        sourcePaperDir: 'inputs/paper-v160',
        sealContractFrom: 'work/08-reviews/contract-draft.json',
        consistencyLockPath: 'work/08-reviews/consistency-lock.json',
        mode: 'review',
      });
      assert.equal(initRes.ok, true);

      // Perform authorized REQ-01 edit in sections/method.tex + out-of-anchor symbol normalization `$E_{rms}$` -> `$E_{\mathrm{rms}}$`
      writeRel(
        cwd,
        'work/09-revisions/working-copy/sections/method.tex',
        [
          '\\section{Methodology}\\label{sec:method}',
          'Given candidate pool $\\mathcal{P}$, the predictive residual is measured by $E_{\\mathrm{rms}}$ before exact evaluation.',
          'Specifically, the clamping weight is $\\omega_i = \\max(d_i, 1 + \\epsilon)^{-1/2}$ for each candidate $x_i$ in Eq.~(1).',
          '\\begin{figure}[htbp]',
          '\\centering',
          '\\includegraphics[width=0.95\\textwidth]{figures/arch.pdf}',
          '\\caption{Overview of the two-stage surrogate pre-screening pipeline.}\\label{fig:arch}',
          '\\end{figure}',
          '',
        ].join('\n')
      );

      // Out-of-anchor consistency normalizations in sections/intro.tex (term + upright entity + 1-NN + I--V + Vargha--Delaney + acronym)
      writeRel(
        cwd,
        'work/09-revisions/working-copy/sections/intro.tex',
        [
          '\\section{Introduction}\\label{sec:intro}',
          'Evolutionary search relies on surrogate pre-screening under limited FEs~\\cite{runarsson2000stochastic}.',
          'Earlier work used DifferentialEvolution with 1-NN local models on I--V curves and Vargha--Delaney effect sizes.',
          '',
        ].join('\n')
      );

      // Out-of-anchor consistency normalizations in sections/conclusion.tex (dedup boilerplate callback + term + symbol)
      writeRel(
        cwd,
        'work/09-revisions/working-copy/sections/conclusion.tex',
        [
          '\\section{Conclusion}\\label{sec:conclusion}',
          'Following the experimental setup in Section~\\ref{sec:setup}.',
          'We presented a surrogate pre-screening method that improves sample efficiency and reduces $E_{\\mathrm{rms}}$ across high-dimensional tasks.',
          '',
        ].join('\n')
      );

      // Out-of-anchor consistency normalizations in supplementary.tex (`companionTargets`)
      writeRel(
        cwd,
        'work/09-revisions/working-copy/supplementary.tex',
        [
          '\\documentclass{article}',
          '\\usepackage{amsmath,booktabs}',
          '\\title{Supplementary Material for Surrogate Pre-Screening}',
          '\\begin{document}',
          '\\maketitle',
          '\\section{Additional Proofs}\\label{sec:supp-proof}',
          'In supplementary tests, surrogate pre-screening with DifferentialEvolution and 1-NN models reduces $E_{\\mathrm{rms}}$ on I--V traces.',
          '\\end{document}',
          '',
        ].join('\n')
      );

      // Write trace for REQ-01
      writeRel(
        cwd,
        'work/09-revisions/trace/paper-reviser-2.json',
        JSON.stringify({ shardId: 'paper-reviser-2', items: [{ changeId: 'REQ-01', status: 'applied' }] }, null, 2)
      );

      const passAudit = revisionScopeAudit({
        cwd,
        sourcePaperDir: 'inputs/paper-v160',
        baselineDir: 'work/09-revisions/baseline',
        workingCopyDir: 'work/09-revisions/working-copy',
        contractPath: 'work/09-revisions/revision-contract.json',
        tracesDir: 'work/09-revisions/trace',
      });
      assert.equal(passAudit.ok, true, `Expected dual-layer pass, got errors: ${JSON.stringify(passAudit.errors)}`);
      assert.equal(passAudit.sourcePaperUntouched, true);
      assert.ok(
        Array.isArray(passAudit.consistencyWhitelistedChanges) && passAudit.consistencyWhitelistedChanges.length >= 4,
        'All 4 files with consistency-only out-of-anchor edits must be recorded in consistencyWhitelistedChanges[]'
      );

      // Negative test: smuggle an unauthorized substantive claim/number alongside valid consistency edits in intro.tex
      writeRel(
        cwd,
        'work/09-revisions/working-copy/sections/intro.tex',
        [
          '\\section{Introduction}\\label{sec:intro}',
          'Evolutionary search relies on surrogate pre-screening under limited FEs~\\cite{runarsson2000stochastic}.',
          'Earlier work used DifferentialEvolution with 1-NN local models achieving 99.9\\% accuracy on I--V curves and Vargha--Delaney effect sizes.',
          '',
        ].join('\n')
      );

      const smuggleAudit = revisionScopeAudit({
        cwd,
        sourcePaperDir: 'inputs/paper-v160',
        baselineDir: 'work/09-revisions/baseline',
        workingCopyDir: 'work/09-revisions/working-copy',
        contractPath: 'work/09-revisions/revision-contract.json',
        tracesDir: 'work/09-revisions/trace',
      });
      assert.equal(smuggleAudit.ok, false, 'Smuggled substantive number/claim outside anchor must fail closed');
      assert.ok(smuggleAudit.errors.some((e) => /OUT_OF_ANCHOR_CHANGE/.test(e)));

      // Direct pure-function check on compileConsistencyTransformRules + isOutOfAnchorDiffConsistencyWhitelisted
      const compiled = compileConsistencyTransformRules({ consistencyLock: lockObj });
      assert.equal(
        isOutOfAnchorDiffConsistencyWhitelisted({
          relFile: 'sections/intro.tex',
          baseSlice: 'proxy pre-screening with \\texttt{DifferentialEvolution} and $1$-NN',
          workSlice: 'surrogate pre-screening with DifferentialEvolution and 1-NN',
          compiledRules: compiled,
        }),
        true
      );
      assert.equal(
        isOutOfAnchorDiffConsistencyWhitelisted({
          relFile: 'sections/intro.tex',
          baseSlice: 'proxy pre-screening with \\texttt{DifferentialEvolution}',
          workSlice: 'surrogate pre-screening with DifferentialEvolution and a brand new claim',
          compiledRules: compiled,
        }),
        false
      );
    }));
});

// =============================================================================================
// 4. AC-160-03..07 & AC-160-10: `manuscript-lint` All New Rules & Supplementary Parity
// =============================================================================================

describe('AC-160-03..07 & AC-160-10: manuscript-lint Prose, Entity/Hyphen, Envelope, Caption, Table & Float Rules', () => {
  test('AC-160-03 & AC-160-04: M3_prose_data_parens (3 whitelists vs stats parens), M3_prose_paren_density, M3_prose_square_brackets, M4_prose_slash_abuse', () =>
    withTmp('v160-m3-m4-', (cwd) => {
      // 1. Clean prose using all 3 legal whitelists + exempted tokens -> 0 styleViolations
      const cleanTex = writeRel(
        cwd,
        'clean.tex',
        [
          '\\documentclass{article}',
          '\\begin{document}',
          '\\title{Clean Paper}',
          '\\author{Anonymous Author(s)}',
          '\\section{Results}',
          'Given $f(x) = (a + b)/c$ with $z \\in [0, 1]^D$ and $\\mathbb{E}[X]$, we evaluate Function Evaluations (FEs) in Eq.~(12) and Figure~10(a)~\\cite[p.~5]{kipf2017}.',
          'Both panels (a) and (b) confirm consistent I/O throughput and W/T/L records of 24/4/2, achieving 88.4 on Cora (88.4 when rounded) at https://anonymous.4open.science/r/demo-1/main.',
          '\\begin{table}[!htbp]',
          '\\caption{Clean comparison across benchmarks.}',
          '\\begin{tabular}{lcc}',
          '\\toprule',
          'Method & Runtime / ms & W/T/L \\\\[2pt]',
          '\\midrule',
          '\\textbf{Proposed} & \\textbf{11.2} & 24/4/2 \\\\',
          '\\bottomrule',
          '\\end{tabular}',
          '\\end{table}',
          '\\end{document}',
          '',
        ].join('\n')
      );
      const okRes = manuscriptLint({ cwd, texPaths: cleanTex });
      assert.equal(okRes.ok, true, `Unexpected clean violations: ${JSON.stringify(okRes.errors)}`);
      assert.deepEqual(okRes.styleViolations, []);

      // 2. Dirty prose triggering M3_prose_data_parens, M3_prose_paren_density, M3_prose_square_brackets, M4_prose_slash_abuse
      const dirtyTex = writeRel(
        cwd,
        'dirty.tex',
        [
          '\\documentclass{article}',
          '\\begin{document}',
          '\\section{Analysis}',
          'Our solver improves accuracy (rank 2.45, p < 0.01) and stability ($85.4 \\pm 0.3\\%$), winning most cases (W/T/L = 24/4/2) across all seven subsets (3+3+1=7).',
          'Furthermore (e.g., on sparse graphs), the exploration/exploitation balance (i.e., local/global search) yields narrow 95\\% CI [-0.32, +0.49] in runtime.',
          '\\end{document}',
          '',
        ].join('\n')
      );
      const badRes = manuscriptLint({ cwd, texPaths: dirtyTex });
      assert.equal(badRes.ok, false);
      const rules = new Set(badRes.styleViolations.map((v) => `${v.rule}:${v.severity}`));
      assert.ok(rules.has('M3_prose_data_parens:error'));
      assert.ok(rules.has('M3_prose_paren_density:error'));
      assert.ok(rules.has('M3_prose_square_brackets:error'));
      assert.ok(rules.has('M4_prose_slash_abuse:error'));

      // 3. Markdown files (.md) are NOT falsely flagged by LaTeX-only M3/M4/T* scanners
      const mdDoc = writeRel(
        cwd,
        'std.md',
        '# Writing Standard\nSee [Section Guide](https://example.org/a/b) for exploration/exploitation notes (rank 1, p < 0.01).\n'
      );
      const mdRes = manuscriptLint({ cwd, texPaths: mdDoc });
      assert.equal(
        mdRes.styleViolations.some((v) => /^M[3489]_/.test(v.rule)),
        false,
        'v1.6.0 LaTeX prose rules must not fire on .md files'
      );
    }));

  test('AC-160-04, AC-160-07 & AC-160-10: M8_entity_font_and_hyphen_consistency, M9_section_word_envelope (±15% & allowSectionWordExpansion) & Supplementary parity', () =>
    withTmp('v160-m8-m9-', (cwd) => {
      const lockObj = makeSampleConsistencyLock();
      const lockFile = writeRel(cwd, 'consistency-lock.json', JSON.stringify(lockObj, null, 2));

      const baselineProfile = {
        profileVersion: '1.0',
        mainTex: 'main.tex',
        companionTargets: ['supplementary.tex'],
        documentClass: 'cas-sc',
        captionAlignmentMode: 'left',
        sections: {
          abstract: { found: true, words: 100, file: 'main.tex' },
          conclusion: { found: true, words: 100, file: 'main.tex' },
        },
        figureWidths: [
          {
            file: 'main.tex',
            graphic: 'figures/arch.pdf',
            rawWidthSpec: '0.95\\textwidth',
            normalizedTextwidthRatio: 0.95,
          },
        ],
      };
      const bpFile = writeRel(cwd, 'baseline-profile.json', JSON.stringify(baselineProfile, null, 2));

      const inflatedWords = Array.from({ length: 135 }, (_, idx) => `word${idx}`).join(' ');
      writeRel(
        cwd,
        'main.tex',
        [
          '\\documentclass{cas-sc}',
          '\\usepackage{graphicx}',
          '\\begin{document}',
          '\\begin{abstract}',
          inflatedWords,
          '\\end{abstract}',
          '\\section{Method}',
          'We compare \\texttt{DifferentialEvolution} against 1-NN and $1$-NN on I-V and I--V traces.',
          '\\begin{figure}[htbp]',
          '\\includegraphics[width=0.65\\textwidth]{figures/arch.pdf}',
          '\\caption{Pipeline architecture overview.}',
          '\\end{figure}',
          '\\section{Conclusion}',
          inflatedWords,
          '\\end{document}',
          '',
        ].join('\n')
      );

      // Supplementary file has a table clutter error to prove equal-weight companion scanning
      writeRel(
        cwd,
        'supplementary.tex',
        [
          '\\documentclass{article}',
          '\\usepackage{booktabs}',
          '\\begin{document}',
          '\\section{Supplementary Tables}',
          '\\begin{table}[htbp]',
          '\\caption{Supplementary runtime breakdown.}',
          '\\begin{tabular}{lc}',
          '\\toprule',
          'Variant & Time (ms) \\\\',
          '\\midrule',
          'Ours (default) & 10.4 (7.7\\%) \\\\',
          '\\bottomrule',
          '\\end{tabular}',
          '\\end{table}',
          '\\end{document}',
          '',
        ].join('\n')
      );

      const lintRes = manuscriptLint({
        cwd,
        texPaths: 'main.tex',
        companionTexPaths: ['supplementary.tex'],
        consistencyLockPath: lockFile,
        baselineProfilePath: bpFile,
      });
      assert.equal(lintRes.ok, false);
      const styleRules = lintRes.styleViolations.map((v) => v.rule);
      assert.ok(styleRules.includes('M8_entity_font_and_hyphen_consistency'), 'M8 detected \\texttt{DifferentialEvolution} and hyphen splits');
      const m9Hits = lintRes.styleViolations.filter((v) => v.rule === 'M9_section_word_envelope' && v.severity === 'error');
      assert.equal(m9Hits.length, 2, 'Both Abstract and Conclusion > +15% & grace words must trigger M9 error');
      assert.ok(styleRules.includes('M9_figure_width_shrinkage'), 'Figure width shrinkage 0.95 -> 0.65 detected');
      assert.ok(
        lintRes.tableFigureViolations.some((v) => v.file.endsWith('supplementary.tex') && v.rule === 'T11_table_cell_clutter'),
        'Supplementary Material .tex scanned with equal strictness'
      );

      // Contract `allowSectionWordExpansion: ["abstract"]` exempts Abstract while still blocking Conclusion
      const contractWithExempt = writeRel(
        cwd,
        'contract.json',
        JSON.stringify({
          contractVersion: '1.2',
          requestedChanges: [{ changeId: 'REQ-01', action: 'revise', allowSectionWordExpansion: ['abstract'] }],
        })
      );
      const exemptRes = manuscriptLint({
        cwd,
        texPaths: 'main.tex',
        baselineProfilePath: bpFile,
        contractPath: contractWithExempt,
      });
      const exemptM9 = exemptRes.styleViolations.filter((v) => v.rule === 'M9_section_word_envelope' && v.severity === 'error');
      assert.equal(exemptM9.length, 1, 'Abstract exempted by contract while Conclusion remains enforced');
      assert.match(exemptM9[0].message, /Conclusion/i);
    }));

  test('AC-160-05, AC-160-06 & AC-160-13: T3_caption_conciseness (--allow-caption-parens), T4_extreme_tabular_resizebox (<6.2pt error vs 4-col warning), T11_table_cell_clutter & T12_draft_float_lock_toggle', () =>
    withTmp('v160-t3-t12-', (cwd) => {
      // 1. T3_caption_conciseness: default blocks (a), [best], \cite, and multi-sentence; --allow-caption-parens exempts pure (a)(b) ONLY
      const subfigCapTex = '\\begin{figure}[htbp]\n\\caption{Convergence profiles for (a) unimodal and (b) multimodal suites.}\n\\end{figure}\n';
      const capDefault = scanCaptionConciseness(subfigCapTex, { file: 'fig.tex', allowCaptionParens: false });
      assert.ok(capDefault.some((v) => v.rule === 'T3_caption_conciseness' && v.severity === 'error'));

      const capAllowed = scanCaptionConciseness(subfigCapTex, { file: 'fig.tex', allowCaptionParens: true });
      assert.deepEqual(capAllowed, [], '--allow-caption-parens cleanly exempts pure (a) and (b) markers');

      const badCapEvenWithFlag = scanCaptionConciseness(
        '\\begin{figure}[htbp]\n\\caption{Convergence on (a) Cora (mean $\\pm$ std) following~\\cite{kipf2017}. Dashed lines denote baselines.}\n\\end{figure}\n',
        { file: 'fig.tex', allowCaptionParens: true }
      );
      assert.ok(badCapEvenWithFlag.length >= 2, 'Stats parens, \\cite, and 2nd sentence remain blocked even under --allow-caption-parens');

      // 2. T4_extreme_tabular_resizebox: 4-col narrow resizebox stays warning only (`ok: true`), 9-col wide resizebox <6.2pt or \tiny is error (`ok: false`)
      const narrow4Col = writeRel(
        cwd,
        'narrow4.tex',
        [
          '\\documentclass{IEEEtran}',
          '\\usepackage{booktabs,graphicx}',
          '\\begin{document}',
          '\\begin{table}[htbp]',
          '\\caption{Compact summary across three metrics.}',
          '\\resizebox{\\linewidth}{!}{\\begin{tabular}{lccc}',
          '\\toprule',
          'Model & Win & Tie & Loss \\\\',
          '\\midrule',
          'Proposed & 18 & 4 & 2 \\\\',
          '\\bottomrule',
          '\\end{tabular}}',
          '\\end{table}',
          '\\end{document}',
          '',
        ].join('\n')
      );
      const narrowRes = manuscriptLint({ cwd, texPaths: narrow4Col });
      assert.equal(narrowRes.ok, true, '4-column narrow table natural width >= 6.2pt must not fail');
      assert.ok(
        narrowRes.tableFigureViolations.some((v) => v.rule === 'T4_unconditional_tabular_resizebox' && v.severity === 'warning')
      );
      assert.equal(
        narrowRes.tableFigureViolations.some((v) => v.rule === 'T4_extreme_tabular_resizebox'),
        false
      );

      const wide9Col = writeRel(
        cwd,
        'wide9.tex',
        [
          '\\documentclass[twocolumn]{IEEEtran}',
          '\\usepackage{booktabs,graphicx}',
          '\\begin{document}',
          '\\begin{table}[htbp]',
          '\\caption{Extreme shrunk wide benchmark table.}',
          '\\resizebox{\\columnwidth}{!}{\\begin{tabular}{lcccccccc}',
          '\\toprule',
          'AlgorithmVariantName & BenchmarkSuiteA & BenchmarkSuiteB & BenchmarkSuiteC & BenchmarkSuiteD & BenchmarkSuiteE & BenchmarkSuiteF & BenchmarkSuiteG & OverallRankScore \\\\',
          '\\midrule',
          'SurrogatePreScreenV2 & 0.9124 & 0.8841 & 0.7732 & 0.9451 & 0.8129 & 0.9034 & 0.8675 & 1.3500 \\\\',
          '\\bottomrule',
          '\\end{tabular}}',
          '\\end{table}',
          '\\end{document}',
          '',
        ].join('\n')
      );
      const wideRes = manuscriptLint({ cwd, texPaths: wide9Col });
      assert.equal(wideRes.ok, false);
      assert.ok(
        wideRes.tableFigureViolations.some((v) => v.rule === 'T4_extreme_tabular_resizebox' && v.severity === 'error'),
        'Wide 9-col table squeezed into single column (< 6.2pt) must trigger T4_extreme_tabular_resizebox:error'
      );

      // 3. T11_table_cell_clutter: compound cell `10.4 (7.7%)`, `[#1 tie]`, `(tied #1)`, `(*default)`, `(ms)` blocked; split pure-number columns pass
      const clutterViolations = scanTableCleanlinessAndScale(
        [
          '\\begin{tabular}{lccc}',
          '\\toprule',
          'Method & Latency (ms) & Overhead & Note \\\\',
          '\\midrule',
          'Baseline (*default) & 18.2 & 10.4 (7.7\\%) & [#1 tie] \\\\',
          'Variant (tied \\#1) & 12.1 & 8.1 (5.2\\%) & clean \\\\',
          '\\bottomrule',
          '\\end{tabular}',
        ].join('\n'),
        { file: 'tab.tex' }
      );
      assert.ok(clutterViolations.filter((v) => v.rule === 'T11_table_cell_clutter' && v.severity === 'error').length >= 3);

      const cleanSplitTable = scanTableCleanlinessAndScale(
        [
          '\\begin{tabular}{lccc}',
          '\\toprule',
          ' & \\multicolumn{2}{c}{Overhead} & \\\\',
          '\\cmidrule(lr){2-3}',
          'Method & Time / $\\mu$s & Share / \\% & W/T/L \\\\',
          '\\midrule',
          '\\textbf{Proposed} & \\textbf{10.4} & \\textbf{7.7} & 24/4/2 \\\\',
          '\\bottomrule',
          '\\end{tabular}',
        ].join('\n'),
        { file: 'clean-tab.tex' }
      );
      assert.deepEqual(cleanSplitTable, []);

      // 4. T12_draft_float_lock_toggle: \inlinefloatstrue warns normally and errors under strictSubmission; \inlinefloatsfalse passes
      const draftToggleWarn = scanDraftFloatLockToggle('\\newif\\ifinlinefloats\n\\inlinefloatstrue\n', {
        file: 'main.tex',
        strictSubmission: false,
      });
      assert.equal(draftToggleWarn.length, 1);
      assert.equal(draftToggleWarn[0].rule, 'T12_draft_float_lock_toggle');
      assert.equal(draftToggleWarn[0].severity, 'warning');

      const draftToggleStrict = scanDraftFloatLockToggle('\\newif\\ifinlinefloats\n\\inlinefloatstrue\n', {
        file: 'main.tex',
        strictSubmission: true,
      });
      assert.equal(draftToggleStrict[0].severity, 'error');

      const prodToggleOff = scanDraftFloatLockToggle('\\newif\\ifinlinefloats\n\\inlinefloatstrue\n\\inlinefloatsfalse\n', {
        file: 'main.tex',
        strictSubmission: true,
      });
      assert.deepEqual(prodToggleOff, []);
    }));
});

// =============================================================================================
// 5. AC-160-09, AC-160-11 & AC-160-12: `response-letter-lint` (RL-9, RL-3b, RL-6e), `aux-bridge` & Manuals
// =============================================================================================

describe('AC-160-09, AC-160-11 & AC-160-12: Strict RL-9, RL-3b, RL-6e, main.aux Bridge & Upgraded Manuals', () => {
  test('AC-160-11: RL-9 blocks inline "..." smearing while allowing standalone cross-paragraph ellipsis & real math \\dots; RL-3b & RL-6e catch leaks/tone', () =>
    withTmp('v160-rl-', (cwd) => {
      // Revised manuscript with two distinct paragraphs and a genuine mathematical `\dots`
      writeRel(
        cwd,
        'work/09-revisions/working-copy/main.tex',
        [
          '\\documentclass{article}',
          '\\begin{document}',
          '\\section{Methodology}\\label{sec:method}',
          'First revised paragraph defines candidate sequence $x_1, \\dots, x_n$ in Table~\\ref{tab:ablation} following~\\cite{runarsson2000stochastic}.',
          '',
          'Second revised paragraph establishes convergence under finite Function Evaluations.',
          '\\end{document}',
          '',
        ].join('\n')
      );

      // Manuscript .aux + .bbl for true-numbering bridge
      fs.mkdirSync(path.join(cwd, 'work', '09-revisions', 'working-copy', 'sections'), { recursive: true });
      writeRel(
        cwd,
        'work/09-revisions/working-copy/main.aux',
        [
          '\\relax',
          '\\providecommand\\hyper@newdestlabel[2]{}',
          '\\newlabel{sec:method}{{2}{3}{Methodology}{section.2}{}}',
          '\\@input{sections/exp.aux}',
          '\\bibcite{runarsson2000stochastic}{{70}{2000}{{Runarsson and Yao}}{{Runarsson and Yao}}}',
          '',
        ].join('\n')
      );
      writeRel(
        cwd,
        'work/09-revisions/working-copy/sections/exp.aux',
        '\\newlabel{tab:ablation}{{5}{9}{Runtime and residual error}{table.5}{}}\n'
      );
      writeRel(
        cwd,
        'work/09-revisions/working-copy/main.bbl',
        '\\begin{thebibliography}{10}\n\\bibitem{extra2024key} Extra Author, 2024.\n\\end{thebibliography}\n'
      );

      // Build aux bridge & verify 5-tuple hyperref-safe output
      const bridge = buildManuscriptAuxBridge({
        manuscriptDir: path.join(cwd, 'work', '09-revisions', 'working-copy'),
        mainTexRel: 'main.tex',
      });
      assert.equal(bridge.ok, true);
      assert.equal(bridge.auxFound, true);
      assert.match(bridge.texContent, /\\newlabel\{tab:ablation\}\{\{5\}\{9\}\{\}\{\}\{\}\}/);
      assert.match(bridge.texContent, /\\bibcite\{runarsson2000stochastic\}\{70\}/);
      assert.match(bridge.texContent, /\\bibcite\{extra2024key\}\{1\}/);
      assert.match(bridge.texContent, /\\providecommand\{\\citep\}/);

      // Dangerous TeX primitive injection in .aux MUST throw exitCode 2
      writeRel(cwd, 'bad.aux', '\\newlabel{tab:evil}{{\\write18{whoami}}{1}{}{}{}}\n');
      assert.throws(
        () => parseManuscriptAuxAndBbl({ auxFilePath: path.join(cwd, 'bad.aux') }),
        (err) => err && err.exitCode === 2 && /dangerous TeX primitive/i.test(err.message)
      );

      // Populate valid dual-format response letter (.tex + response-to-reviewers.md) with standalone cross-paragraph `\ldots` AND real `$x_1, \dots, x_n$`
      const rlDir = path.join(cwd, 'work', '09-revisions', 'response-letter');
      fs.mkdirSync(path.join(rlDir, 'responses'), { recursive: true });
      fs.mkdirSync(path.join(rlDir, 'assets'), { recursive: true });
      fs.copyFileSync(
        path.join(REPO_ROOT, 'plugin/assets/templates/response-letter/response-template.sty'),
        path.join(rlDir, 'response-template.sty')
      );
      const tplMain = readRepoText('plugin/assets/templates/response-letter/main.tex').replace(
        /^%[ \t]*\\input\{responses\/reviewer-N\}.*$/m,
        '\\input{responses/reviewer-1}\n\\input{responses/reviewer-2}'
      );
      fs.writeFileSync(path.join(rlDir, 'main.tex'), tplMain, 'utf8');
      fs.writeFileSync(path.join(rlDir, 'assets', 'crop1.png'), makePngBuffer(1200, 600));
      writeRel(
        cwd,
        'work/09-revisions/response-letter/metadata.tex',
        [
          '\\SetJournal{Information Sciences}',
          '\\SetManuscriptID{INS-D-26-00123}',
          '\\SetArticleType{Research Paper}',
          '\\SetPaperTitle{Surrogate Pre-Screening for High-Dimensional Optimization}',
          '\\SetResponseDate{\\today}',
          '\\SetRevisionRound{Revision 1}',
          '\\SetAuthorName{Anonymous Authors}',
          '',
        ].join('\n')
      );
      writeRel(
        cwd,
        'work/09-revisions/response-letter/responses/cover-letter.tex',
        '\\begin{covernote}\nWe sincerely thank the Associate Editor and the reviewers for their constructive guidance. Confirmed revisions are highlighted in pure blue in the marked manuscript.\n\\end{covernote}\n'
      );
      writeRel(cwd, 'work/09-revisions/response-letter/responses/editor.tex', '\\EditorSection\nWe appreciate the editorial coordination.\n');
      writeRel(cwd, 'work/09-revisions/response-letter/responses/reviewer-2.tex', '\\ReviewerSection{2}\n\\begin{reviewcomment}[Comment 2.1]\nMinor wording check.\n\\end{reviewcomment}\n\\begin{response}\nWe appreciate this observation and confirmed the wording in Section 2 (Page 3).\n\\end{response}\n\\NoChangeNeeded{Already stated unambiguously on Page 3.}\n');
      writeRel(cwd, 'work/09-revisions/response-letter/responses/closing.tex', '\\ClosingSignoff\n');

      const validReviewer1 = (responseBody, excerptBody) =>
        [
          '\\ReviewerSection{1}',
          '\\begin{reviewcomment}[Comment 1.1]',
          'Clarify candidate sequence notation and convergence statement.',
          '\\end{reviewcomment}',
          '\\begin{response}',
          responseBody,
          '\\end{response}',
          '\\begin{manuscriptchange}[Section 2, Page 3]',
          '\\begin{revisedexcerpt}',
          excerptBody,
          '\\end{revisedexcerpt}',
          '\\ChangeScreenshot{assets/crop1.png}{Updated Section 2 notation and convergence statement.}',
          '\\end{manuscriptchange}',
          '',
        ].join('\n');

      // Case A: Valid standalone cross-paragraph `\ldots` + real math `\dots` + `--sync-aux` -> PASS!
      writeRel(
        cwd,
        'work/09-revisions/response-letter/responses/reviewer-1.tex',
        validReviewer1(
          'We thank Reviewer 1 for this helpful suggestion and updated Section 2 (Page 3) alongside Table 5 to state both the candidate sequence and finite-budget convergence.',
          [
            'First revised paragraph defines candidate sequence $x_1, \\dots, x_n$ in Table~\\ref{tab:ablation} following~\\cite{runarsson2000stochastic}.',
            '\\ldots',
            'Second revised paragraph establishes convergence under finite Function Evaluations.',
          ].join('\n')
        )
      );
      writeRel(
        cwd,
        'work/09-revisions/reports/response-to-reviewers.md',
        '# Response to Reviewers\n\n## Reviewer 1 — Comment 1.1\n\n> Clarify candidate sequence notation.\n\n**Response**: We updated Section 2 (Page 3) alongside Table 5 to state both the candidate sequence and finite-budget convergence.\n'
      );

      const okRl = responseLetterLint({
        cwd,
        responsePath: 'work/09-revisions/response-letter',
        revisedTexDir: 'work/09-revisions/working-copy',
        syncAuxPath: 'work/09-revisions/working-copy/main.aux',
      });
      assert.equal(okRl.ok, true, `Valid response letter with --sync-aux failed: ${JSON.stringify(okRl.errors)}`);
      assert.equal(
        fs.existsSync(path.join(cwd, 'work', '09-revisions', 'response-letter', 'manuscript-aux-labels.tex')),
        true,
        '--sync-aux generated manuscript-aux-labels.tex without triggering RL-3b/RL-7 false positives'
      );

      // Case B: Inline `...` smearing inside a sentence to skip `\ref{tab:ablation}` -> HARD BLOCK (`RL-9`)
      writeRel(
        cwd,
        'work/09-revisions/response-letter/responses/reviewer-1.tex',
        validReviewer1(
          'We updated Section 2 (Page 3) to define the candidate sequence.',
          'First revised paragraph defines candidate sequence $x_1, \\dots, x_n$ in ... following~\\cite{runarsson2000stochastic}.'
        )
      );
      const smearRl = responseLetterLint({
        cwd,
        responsePath: 'work/09-revisions/response-letter',
        revisedTexDir: 'work/09-revisions/working-copy',
      });
      assert.equal(smearRl.ok, false);
      assert.ok(
        smearRl.errors.some((e) => /RL-9|inline-ellipsis-smearing-forbidden|ellipsis/i.test(typeof e === 'string' ? e : JSON.stringify(e))),
        `Expected RL-9 inline ellipsis smearing block, got: ${JSON.stringify(smearRl.errors)}`
      );

      // Case C: RL-3b (local asset/script filenames, bare BibKey, bare \label) & RL-6e (!, spot-on, RGB(0,0,255), blunt rejection)
      writeRel(
        cwd,
        'work/09-revisions/response-letter/responses/reviewer-1.tex',
        validReviewer1(
          'Your comment is spot-on! We updated fig10_boxplot.pdf using run_ablation.py and results.csv for tab:ablation and Kipf2017Semi_ICLR, highlighted in RGB(0,0,255), and declined to cite the unrelated to our work paper.',
          'Second revised paragraph establishes convergence under finite Function Evaluations.'
        )
      );
      const leakToneRl = responseLetterLint({
        cwd,
        responsePath: 'work/09-revisions/response-letter',
        revisedTexDir: 'work/09-revisions/working-copy',
      });
      assert.equal(leakToneRl.ok, false);
      const errBlob = JSON.stringify(leakToneRl);
      assert.match(errBlob, /RL-3b/);
      assert.match(errBlob, /RL-6e/);
    }));

  test('AC-160-09, AC-160-12 & build-targets: manuals, 3-way anti-retraction skills, Wave 0-4 Option-HITL, #14E & zero host leaks', () => {
    const figStd = readRepoText('plugin/skills/accept-paper-swarm/references/figure-table-standards.md');
    const revPlaybook = readRepoText('plugin/skills/accept-paper-swarm/references/reviewer-response-playbook.md');
    const briefTemplates = readRepoText('plugin/skills/accept-paper-swarm/references/brief-templates.md');
    const coordSkill = readRepoText('plugin/skills/accept-paper-swarm/SKILL.md');
    const litSkill = readRepoText('plugin/skills/accept-paper-swarm-lit-researcher/SKILL.md');
    const assetSkill = readRepoText('plugin/skills/accept-paper-swarm-asset-organizer/SKILL.md');
    const criticCheckerSkill = readRepoText('plugin/skills/accept-paper-swarm-critic-checker/SKILL.md');
    const simCriticSkill = readRepoText('plugin/skills/accept-paper-swarm-sim-critic/SKILL.md');

    // figure-table-standards.md enforces >= 6.2pt, Type3 = 0, \inlinefloatsfalse, single-sentence zero-paren captions
    assert.ok(figStd.split('\n').length >= 100);
    assert.match(figStd, /6\.2\s*pt/);
    assert.match(figStd, /Type\s*3/i);
    assert.match(figStd, /inlinefloatsfalse/);

    // reviewer-response-playbook.md includes aux-bridge, RL-3b, RL-6e, massive-checklist clustering & polite off-domain citation boundary
    assert.match(revPlaybook, /manuscript-aux-labels\.tex/);
    assert.match(revPlaybook, /RL-3b/);
    assert.match(revPlaybook, /RL-6e/);
    assert.match(revPlaybook, /response-to-reviewers\.md/);

    // Wave 0 -> Wave 4, 4-class Option-HITL (Recommended), #14E read-only Round-2 sim-critic, 3-way anti-retraction
    assert.match(coordSkill, /Wave 0/);
    assert.match(coordSkill, /Wave 4/);
    assert.match(coordSkill, /\(Recommended\)/);
    assert.match(briefTemplates, /14E\./);
    assert.match(litSkill, /UNVERIFIABLE/);
    assert.match(litSkill, /--preserve-keys/);
    assert.match(assetSkill, /conflicts-and-gaps\.json/);
    assert.match(criticCheckerSkill, /consistency-lock\.json/);
    assert.doesNotMatch(criticCheckerSkill, /--out\s+work\/09-revisions\/revision-contract\.json/);
    assert.match(simCriticSkill, /round2-critic\.json|Wave 3/i);

    // Multi-host `rewriteSkillForHost` cleanly rewrites `swarm{action:"model"}` with zero Antigravity leaks across all 3 target hosts
    for (const host of ['claude-code', 'codex', 'gemini-cli']) {
      const rewrittenCoord = rewriteSkillForHost(coordSkill, { host, isCoordinator: true, version: '1.6.0' });
      const rewrittenBriefs = rewriteSkillForHost(briefTemplates, { host, isReference: true, version: '1.6.0' });
      assert.deepEqual(findAntigravityLeaks(rewrittenCoord), [], `${host} coordSkill zero leaks`);
      assert.deepEqual(findAntigravityLeaks(rewrittenBriefs), [], `${host} briefTemplates zero leaks`);
      assert.match(rewrittenCoord, /宿主模型切换工具/);
    }
  });
});

// =============================================================================================
// 6. AC-160-13: `lib-pdf-geometry.mjs` + `log-audit --pdf` Real Synthetic PDF Stream Probes
// =============================================================================================

describe('AC-160-13: lib-pdf-geometry & log-audit --pdf Physical Font/Table Geometry Probes', () => {
  test('detects /Subtype /Type3, table font < 6.2pt, left-align |dx| > 1.0pt, side-by-side |dy| > 0.5pt, while passing compliant PDFs', () =>
    withTmp('v160-pdf-geom-', (cwd) => {
      // 1. Compliant PDF: Type1 font, left-aligned "Table 1" at x=72, two side-by-side tables [72..262] and [290..480] both at yTop=500, 8.5pt table text
      // Also embeds literal string "(Type3 fonts are avoided)" in content stream to prove zero false positive on stream text!
      const compliantPdf = buildSyntheticPdfBuffer({
        fontSubtype: 'Type1',
        contentOps: [
          'BT /F1 10 Tf 72 720 Td (Type3 fonts are avoided in vector plots.) Tj ET',
          'BT /F1 9 Tf 72 514 Td (Table 1: Left-aligned subtable A) Tj ET',
          '72 500 190 0.8 re f',
          '72 440 190 0.8 re f',
          'BT /F1 8.5 Tf 76 475 Td (MethodA   0.912) Tj ET',
          'BT /F1 9 Tf 290 514 Td (Table 2: Side-by-side subtable B) Tj ET',
          '290 500.2 190 0.8 re f',
          '290 440 190 0.8 re f',
          'BT /F1 8.5 Tf 294 475 Td (MethodB   0.934) Tj ET',
        ],
      });
      const okGeom = inspectPdfPhysicalGeometry(compliantPdf, { captionAlignmentMode: 'left' });
      assert.equal(okGeom.ok, true, `Compliant PDF failed geometry: ${JSON.stringify(okGeom.errors)}`);
      assert.equal(okGeom.type3FontCount, 0);
      assert.equal(okGeom.tableCount, 2);
      assert.equal(okGeom.minTableEffectiveFontPt, 8.5);
      assert.deepEqual(okGeom.undersizedTables, []);
      assert.deepEqual(okGeom.tableAlignmentViolations, []);

      // 2. Type3 bitmap font object dictionary -> type3FontCount === 1, ok === false
      const type3Pdf = buildSyntheticPdfBuffer({
        fontSubtype: 'Type3',
        fontName: ' MatplotlibType3Font',
        contentOps: ['BT /F1 10 Tf 72 700 Td (Plot axis label) Tj ET'],
      });
      const t3Geom = inspectPdfPhysicalGeometry(type3Pdf);
      assert.equal(t3Geom.ok, false);
      assert.equal(t3Geom.type3FontCount, 1);

      // 3. Undersized table (< 6.2pt via 0.5 CTM scaling of 10pt -> 5.0pt)
      const tinyTablePdf = buildSyntheticPdfBuffer({
        contentOps: [
          'BT /F1 9 Tf 72 520 Td (Table 1: Over-shrunk resizebox table) Tj ET',
          '72 500 400 0.8 re f',
          '72 430 400 0.8 re f',
          'q 0.5 0 0 0.5 76 465 cm BT /F1 10 Tf 0 0 Td (TinyCellData 88.41) Tj ET Q',
        ],
      });
      const tinyGeom = inspectPdfPhysicalGeometry(tinyTablePdf, { captionAlignmentMode: 'left' });
      assert.equal(tinyGeom.ok, false);
      assert.equal(tinyGeom.minTableEffectiveFontPt, 5);
      assert.equal(tinyGeom.undersizedTables.length, 1);

      // 4. Left-aligned caption at x=72 vs shifted table border at x=92 (dx = +20pt > 1.0pt)
      const badDxPdf = buildSyntheticPdfBuffer({
        contentOps: [
          'BT /F1 10 Tf 72 700 Td (Body paragraph anchored at left margin.) Tj ET',
          'BT /F1 9 Tf 72 515 Td (Table 1: Left-aligned caption) Tj ET',
          '92 500 360 0.8 re f',
          '92 440 360 0.8 re f',
          'BT /F1 9 Tf 96 470 Td (AlignedRow   12.4) Tj ET',
        ],
      });
      const dxGeom = inspectPdfPhysicalGeometry(badDxPdf, { captionAlignmentMode: 'left' });
      assert.equal(dxGeom.ok, false);
      assert.ok(dxGeom.tableAlignmentViolations.some((v) => v.kind === 'left_edge_dx_exceeded' && Math.abs(v.dx) === 20));

      // 5. Side-by-side dual tables with misaligned top rules: yTopLeft=500 vs yTopRight=495 (|dy| = 5.0pt > 0.5pt)
      const badDyPdf = buildSyntheticPdfBuffer({
        contentOps: [
          '72 500 180 0.8 re f',
          '72 435 180 0.8 re f',
          'BT /F1 8.5 Tf 76 470 Td (LeftTable   11.2) Tj ET',
          '290 495 180 0.8 re f',
          '290 435 180 0.8 re f',
          'BT /F1 8.5 Tf 294 468 Td (RightTable  14.8) Tj ET',
        ],
      });
      const dyGeom = inspectPdfPhysicalGeometry(badDyPdf, { captionAlignmentMode: 'center' });
      assert.equal(dyGeom.ok, false);
      assert.ok(dyGeom.tableAlignmentViolations.some((v) => v.kind === 'side_by_side_top_dy_exceeded' && Math.abs(v.dy) === 5));

      // 6. `log-audit --pdf --strict-geometry` integration
      const cleanLog = writeRel(cwd, 'build.log', 'This is XeTeX, Version 3.141592653\nOutput written on main.pdf (4 pages).\n');
      const okPdfFile = path.join(cwd, 'ok.pdf');
      const badPdfFile = path.join(cwd, 'bad.pdf');
      fs.writeFileSync(okPdfFile, compliantPdf);
      fs.writeFileSync(badPdfFile, tinyTablePdf);

      const auditPass = logAudit({
        cwd,
        logPath: cleanLog,
        pdfPath: okPdfFile,
        captionAlignmentMode: 'left',
        strictGeometry: true,
      });
      assert.equal(auditPass.ok, true);
      assert.equal(auditPass.pdfGeometry.ok, true);

      const auditFail = logAudit({
        cwd,
        logPath: cleanLog,
        pdfPath: badPdfFile,
        captionAlignmentMode: 'left',
        strictGeometry: true,
      });
      assert.equal(auditFail.ok, false);
      assert.ok(auditFail.errors.some((e) => /6\.2pt/.test(e)));
    }));
});

// =============================================================================================
// 7. AC-160-14: `stage-deliverable` Windows PDF Reader Lock (`EBUSY`) `.latest.pdf` Rescue & CSO L2 Symlink Block
// =============================================================================================

describe('AC-160-14: stage-deliverable Windows EBUSY .latest.pdf Fallback, Dual-Format Response & CSO L2 Symlink Defense', () => {
  test('rescues locked PDFs to <stem>.latest.pdf with top > [!WARNING] banner & ok:true while still rejecting symlink escapes with exitCode 2', () =>
    withTmp('v160-stage-lock-', (outer) => {
      const cwd = path.join(outer, 'proj');
      fs.mkdirSync(cwd, { recursive: true });
      initWorkspace({ cwd });
      createV160ManuscriptFixture(cwd, 'inputs/paper-v160');

      revisionInit({
        cwd,
        sourcePaperDir: 'inputs/paper-v160',
        mode: 'review',
      });

      const validPdfBuf = buildSyntheticPdfBuffer({
        contentOps: ['BT /F1 10 Tf 72 700 Td (Compiled Deliverable PDF) Tj ET'],
      });

      // Populate working-copy compiled PDFs (clean + supplementary + main.aux), pass-marked PDF, and dual-format response letter
      fs.writeFileSync(path.join(cwd, 'work', '09-revisions', 'working-copy', 'main_revised.pdf'), validPdfBuf);
      fs.writeFileSync(path.join(cwd, 'work', '09-revisions', 'working-copy', 'supplementary.pdf'), validPdfBuf);
      writeRel(
        cwd,
        'work/09-revisions/working-copy/main.aux',
        '\\relax\n\\newlabel{tab:ablation}{{5}{9}{Runtime}{table.5}{}}\n'
      );
      fs.mkdirSync(path.join(cwd, 'work', '07-latex', 'pass-marked', 'build'), { recursive: true });
      fs.writeFileSync(
        path.join(cwd, 'work', '07-latex', 'pass-marked', 'build', 'main_marked_for_reviewers.pdf'),
        validPdfBuf
      );
      fs.writeFileSync(
        path.join(cwd, 'work', '09-revisions', 'response-letter', 'response-to-reviewers.pdf'),
        validPdfBuf
      );
      writeRel(
        cwd,
        'work/09-revisions/reports/response-to-reviewers.md',
        '# Point-by-Point Response to Reviewers\n\nAll comments addressed.\n'
      );

      // First staging run creates initial deliverables cleanly
      const firstStage = stageDeliverable({
        cwd,
        mode: 'paper-revision',
        revisionMode: 'review',
        texDir: 'work/09-revisions/working-copy',
      });
      assert.equal(firstStage.ok, true);
      assert.deepEqual(firstStage.lockedFiles, []);

      // Second staging run: simulate Windows PDF reader holding an EBUSY handle lock on `main_revised.pdf` and `response-to-reviewers.pdf`
      const lockedStage = stageDeliverable({
        cwd,
        mode: 'paper-revision',
        revisionMode: 'review',
        texDir: 'work/09-revisions/working-copy',
        simulateLockedPdfRelPaths: ['main_revised.pdf', 'response-to-reviewers/response-to-reviewers.pdf'],
      });
      assert.equal(lockedStage.ok, true, 'Windows reader lock must NOT crash stage-deliverable');
      assert.equal(lockedStage.lockedFiles.length, 2);

      // Verify `.latest.pdf` fallback files, untouched `.tex` updates, `manuscript-aux-labels.tex`, dual-format `response-to-reviewers.md`, and `supplementary.pdf`
      assert.equal(fs.existsSync(path.join(lockedStage.paperDir, 'main_revised.latest.pdf')), true);
      assert.equal(
        fs.existsSync(path.join(lockedStage.paperDir, 'response-to-reviewers', 'response-to-reviewers.latest.pdf')),
        true
      );
      assert.equal(fs.existsSync(path.join(lockedStage.paperDir, 'main.tex')), true);
      assert.equal(fs.existsSync(path.join(lockedStage.paperDir, 'supplementary.tex')), true);
      assert.equal(fs.existsSync(path.join(lockedStage.paperDir, 'supplementary.pdf')), true);
      assert.equal(lockedStage.stagedCompanionPdfs.length, 1);
      assert.equal(fs.existsSync(path.join(lockedStage.paperDir, 'response-to-reviewers', 'main.tex')), true);
      assert.equal(
        fs.existsSync(path.join(lockedStage.paperDir, 'response-to-reviewers', 'manuscript-aux-labels.tex')),
        true
      );
      assert.equal(
        fs.existsSync(path.join(lockedStage.paperDir, 'response-to-reviewers', 'response-to-reviewers.md')),
        true,
        'Dual-format response-to-reviewers.md preserved alongside .tex and .pdf'
      );

      // Verify line 1 of `deliverables/revision-delivery.md` starts with `> [!WARNING]` and contains recovery commands
      const deliveryMd = fs.readFileSync(lockedStage.deliveryNotePath, 'utf8');
      assert.ok(deliveryMd.startsWith('> [!WARNING]\n'), 'Recovery banner must sit at line 1 of revision-delivery.md');
      assert.match(deliveryMd, /main_revised\.latest\.pdf/);
      assert.match(deliveryMd, /Move-Item -Force|mv -f/);

      // CSO L2: symlink / NTFS junction inside deliverables escaping outside `--cwd` STILL throws exitCode 2!
      const outsideDir = path.join(outer, 'outside-target');
      fs.mkdirSync(outsideDir, { recursive: true });
      const junctionPath = path.join(lockedStage.paperDir, 'escaped-subdir');
      fs.symlinkSync(outsideDir, junctionPath, DIR_LINK_TYPE);

      assert.throws(
        () =>
          copyOrWritePdfWithLockFallback({
            pdfBuffer: validPdfBuf,
            destPdfPath: path.join(junctionPath, 'evil.pdf'),
            relTarget: 'escaped-subdir/evil.pdf',
            simulateLockForTest: true,
          }),
        (err) => err && err.exitCode === 2
      );
    }));
});

// =============================================================================================
// 8. AC-160-15: 60KB Adversarial Single-Line `< 100 ms` Anti-ReDoS Benchmark
// =============================================================================================

describe('AC-160-15: 60KB Single-Line Adversarial Unclosed Delimiter / Table ReDoS Defense (< 100 ms)', () => {
  test('all v1.6.0 prose, caption, table, entity/hyphen, float, excerpt, and response scanners finish 60KB adversarial single-line inputs in < 100 ms each', () => {
    const advParens = '\\begin{document}' + '(e.g., rank 1.2, exploration/exploitation [0, 1] '.repeat(1350);
    const advCaptions = '\\caption{' + 'Subfigure (a) [note] accuracy 0.95. '.repeat(1800);
    const advTables = '\\resizebox{\\linewidth}{!}{\\begin{tabular}{lccc}' + 'Model (Ours) & 10.4 (7.7\\%) & [#1] \\\\ '.repeat(1750);
    const advEntities = '\\begin{document}' + '\\texttt{AlgName} AlgName $1$-NN 1-NN I-V I--V '.repeat(1500);
    const advResponse =
      '\\begin{response}' +
      'Great comment ' +
      'word/word (12.4) '.repeat(3700) +
      '\\end{response}';
    const advExcerpt = 'Single long line with ... inline ellipsis '.repeat(1550);

    assert.ok(advParens.length >= 60000);
    assert.ok(advCaptions.length >= 60000);
    assert.ok(advTables.length >= 60000);
    assert.ok(advEntities.length >= 60000);
    assert.ok(advResponse.length >= 60000);
    assert.ok(advExcerpt.length >= 60000);

    // Warm V8 JIT once on tiny inputs before timing 60KB single-line stress runs
    scanProseCleanlinessV160('\\begin{document}Warmup (1.0%).\\end{document}');
    scanCaptionConciseness('\\caption{Warmup.}');
    scanTableCleanlinessAndScale('\\begin{tabular}{lc}a & b\\\\\\end{tabular}');
    scanEntityFontAndHyphenConsistency([{ file: 'w.tex', text: '\\begin{document}Warmup\\end{document}' }]);
    scanDraftFloatLockToggle('\\inlinefloatstrue');
    splitExcerptParagraphBlocksStrict('Warmup line.');
    scanResponseProseLeaksAndTone('\\begin{response}Warmup.\\end{response}', { relFile: 'r.tex', isTex: true });

    const cases = [
      ['scanProseCleanlinessV160', () => scanProseCleanlinessV160(advParens, { file: 'adv.tex', strictConcise: true })],
      ['scanCaptionConciseness', () => scanCaptionConciseness(advCaptions, { file: 'adv.tex' })],
      ['scanTableCleanlinessAndScale', () => scanTableCleanlinessAndScale(advTables, { file: 'adv.tex' })],
      [
        'scanEntityFontAndHyphenConsistency',
        () => scanEntityFontAndHyphenConsistency([{ file: 'adv.tex', text: advEntities }]),
      ],
      ['scanDraftFloatLockToggle', () => scanDraftFloatLockToggle(advTables, { file: 'adv.tex', strictSubmission: true })],
      ['splitExcerptParagraphBlocksStrict', () => splitExcerptParagraphBlocksStrict(advExcerpt)],
      [
        'scanResponseProseLeaksAndTone',
        () => scanResponseProseLeaksAndTone(advResponse, { relFile: 'r.tex', isTex: true }),
      ],
    ];

    const yieldCpuBuf = new Int32Array(new SharedArrayBuffer(4));
    for (const [name, fn] of cases) {
      let elapsedMs = Infinity;
      for (let attempt = 0; attempt < 8 && elapsedMs >= 100; attempt++) {
        if (attempt > 0) Atomics.wait(yieldCpuBuf, 0, 0, 180);
        const t0 = performance.now();
        fn();
        elapsedMs = Math.min(elapsedMs, performance.now() - t0);
      }
      assert.ok(elapsedMs < 100, `${name} took ${elapsedMs.toFixed(2)} ms on 60KB adversarial single-line input (limit < 100 ms)`);
    }
  });
});

// =============================================================================================
// 9. CSO Blocker Regressions (#28: CSO-L4 TeX Escape, CSO-L2 De-AI Blind Style Profile, CSO-L1 4-Host Swarm Matcher)
// =============================================================================================

describe('CSO Blocker Regressions (#28: CSO-L4 TeX Catcode-7 Escape, CSO-L2 De-AI Blind Style Profile, CSO-L1 4-Host Swarm Matcher)', () => {
  test('CSO-L4 (#1): blocks ^^XX / ^^^^XXXX Catcode-7 lexical escapes, LuaTeX/e-TeX/read/charcode primitives, and %/control chars across lib-aux-bridge, lib-revision-baseline & paper-tools-cli (< 100 ms on 60KB)', () =>
    withTmp('v160-cso-l4-', (cwd) => {
      initWorkspace({ cwd });
      createV160ManuscriptFixture(cwd, 'inputs/paper-v160');

      const auxPayloads = [
        '^^5cwrite18^^7bid^^7d',
        '^^5cinput^^7b/etc/passwd^^7d',
        '^^^^005cwrite18^^^^007bid^^^^007d',
        '\\directlua{os.execute("id")}',
        '\\luaexec{os.execute("id")}',
        '\\luadirect{io.popen("id")}',
        '\\latelua{os.execute("id")}',
        '\\scantokens{\\relax}',
        '\\immediate\\openout1=evil.tex',
        '\\openin1=/etc/passwd',
        '\\closein1',
        '\\read1 to \\secret',
        '\\newread\\myin',
        '\\special{ps: evil}',
        '\\char92',
        '\\uccode`\\~=92',
        '\\lccode`\\~=92',
        '\\lowercase{x}',
        '\\uppercase{x}',
        '\\everyeof{\\relax}',
        '\\csname write18\\endcsname{id}',
        '\\def\\x{1}',
        '\\edef\\x{1}',
        '\\gdef\\x{1}',
        '\\xdef\\x{1}',
        '\\let\\a\\b',
        '\\expandafter\\relax',
        '\\makeatletter',
      ];

      // 1a. lib-aux-bridge: parseManuscriptAuxAndBbl & renderHyperrefSafeAuxBridgeTex reject every payload
      for (let idx = 0; idx < auxPayloads.length; idx++) {
        const payload = auxPayloads[idx];
        const auxPath = writeRel(cwd, `evil-${idx}.aux`, `\\newlabel{sec:evil${idx}}{{${payload}}{1}{}{}{}}\n`);
        assert.throws(
          () => parseManuscriptAuxAndBbl({ auxFilePath: auxPath }),
          (err) => Boolean(err) && err.exitCode === 2,
          `parseManuscriptAuxAndBbl must reject dangerous payload: ${payload}`
        );
        assert.throws(
          () =>
            renderHyperrefSafeAuxBridgeTex({
              labels: [{ key: 'sec:ok', num: payload, page: '1' }],
            }),
          (err) => Boolean(err) && err.exitCode === 2,
          `renderHyperrefSafeAuxBridgeTex must reject dangerous label num: ${payload}`
        );
        const warnBucket = [];
        assert.equal(sanitizeAuxToken(payload, 'probe', warnBucket), '');
        assert.equal(warnBucket.length, 1);
      }

      // 1b. sanitizeLabelKey via renderHyperrefSafeAuxBridgeTex rejects ^^, %, and ASCII control chars (even leading/trailing)
      for (const badKey of ['fig:^^5cevil', 'fig:evil%comment', 'fig:evil\x07bell', 'fig:evil\x1besc', '\tfig:tabctrl']) {
        assert.throws(
          () =>
            renderHyperrefSafeAuxBridgeTex({
              labels: [{ key: badKey, num: '1', page: '1' }],
            }),
          (err) => Boolean(err) && err.exitCode === 2,
          `sanitizeLabelKey must reject dangerous/control/comment key: ${JSON.stringify(badKey)}`
        );
        const keyWarnBucket = [];
        assert.equal(sanitizeLabelKey(badKey, 'key-probe', keyWarnBucket), '');
        assert.equal(keyWarnBucket.length, 1);
      }

      // 1c. lib-revision-baseline: validateConsistencyLockSchema & compileConsistencyTransformRules reject all payloads
      for (const payload of auxPayloads) {
        const singleLinePayload = payload.replace(/\s+/g, ' ').slice(0, 100);
        const lockVal = validateConsistencyLockSchema({
          lockVersion: '1.0',
          symbolSubscriptMap: [
            {
              concept: 'probe',
              canonicalMath: singleLinePayload,
              legacyVariants: ['E_{rms}'],
            },
          ],
        });
        assert.equal(lockVal.ok, false, `validateConsistencyLockSchema must reject: ${singleLinePayload}`);
        assert.ok(
          lockVal.errors.some((e) => /DANGEROUS_TEX/.test(e)),
          `Expected DANGEROUS_TEX error for ${singleLinePayload}, got ${JSON.stringify(lockVal.errors)}`
        );

        const compiled = compileConsistencyTransformRules({
          contractRules: [{ kind: 'symbol', from: 'E_{rms}', to: singleLinePayload }],
        });
        assert.equal(compiled.length, 0, `compileConsistencyTransformRules must drop dangerous rule: ${singleLinePayload}`);
      }

      // 1d. paper-tools-cli.mjs: revisionInit --seal-contract-from rejects every dangerous payload in globalConsistencyRules[]
      const badContract = {
        contractVersion: '1.2',
        reviewMode: 'review',
        reviewModeReason: 'CSO-L4 probe',
        scopeMode: 'strict_explicit_only',
        venueSource: 'inherited',
        effectiveVenue: 'Elsevier CAS',
        venueSelectionReason: 'cas-sc',
        globalConsistencyRules: auxPayloads.map((p) => ({
          kind: 'symbol',
          from: 'E_{rms}',
          to: p.replace(/\s+/g, ' ').slice(0, 100),
        })),
        generateCleanPdf: true,
        generateMarkedPdf: true,
        requestedChangeCount: 1,
        allowedNewFiles: [],
        requestedChanges: [
          {
            changeId: 'REQ-01',
            reviewerId: 'Reviewer 1',
            commentIndex: 1,
            underlyingDoubt: 'technical_validity',
            requestVerbatim: 'Update clamping weight.',
            action: 'revise',
            operation: 'replace',
            inspectionTargets: ['sections/method.tex'],
            allowedFiles: ['sections/method.tex'],
            allowedLocations: [
              {
                file: 'sections/method.tex',
                section: '2 Methodology',
                anchorBefore: 'Specifically, the clamping weight is ',
                baselineExcerpt: '$\\omega_i = \\max(d_i, 1)^{-1/2}$',
                anchorAfter: ' for each candidate $x_i$ in Eq.~(1).',
              },
            ],
            allowedAuxiliaryFiles: [],
            allowBibChange: false,
            allowFigureChange: false,
            allowLinkedSectionChange: false,
            standardRefs: ['rigor'],
            evidenceNeeds: ['none'],
            verificationItems: ['diff'],
            acceptance: 'Updated.',
          },
        ],
        observedButNotApplied: [],
      };
      writeRel(cwd, 'work/08-reviews/bad-contract.json', JSON.stringify(badContract, null, 2));
      const initOut = revisionInit({
        cwd,
        sourcePaperDir: 'inputs/paper-v160',
        sealContractFrom: 'work/08-reviews/bad-contract.json',
        mode: 'review',
      });
      assert.equal(initOut.ok, false, 'paper-tools-cli dangerousRuleTexRe must reject contract with dangerous rules');
      for (let idx = 0; idx < auxPayloads.length; idx++) {
        assert.ok(
          initOut.errors.some((e) => e.includes(`globalConsistencyRules[${idx}]`) && /FORBIDDEN_TEMPLATE_EDIT/.test(e)),
          `Expected FORBIDDEN_TEMPLATE_EDIT on globalConsistencyRules[${idx}] (${auxPayloads[idx]}), got ${JSON.stringify(initOut.errors)}`
        );
      }

      // 1e. Linear O(N) anti-ReDoS: 60KB benign token finishes < 100 ms
      const benign60k = 'Section-' + 'A1-characteristic-letter-reader-default '.repeat(1600);
      assert.ok(benign60k.length >= 60000);
      const yieldAuxBuf = new Int32Array(new SharedArrayBuffer(4));
      let rendered = '';
      let elapsedMs = Infinity;
      for (let attempt = 0; attempt < 8 && elapsedMs >= 100; attempt++) {
        if (attempt > 0) Atomics.wait(yieldAuxBuf, 0, 0, 180);
        const t0 = performance.now();
        rendered = renderHyperrefSafeAuxBridgeTex({
          labels: [{ key: 'sec:bench', num: benign60k, page: '1' }],
        });
        elapsedMs = Math.min(elapsedMs, performance.now() - t0);
      }
      assert.ok(rendered.includes('sec:bench'));
      assert.ok(elapsedMs < 100, `60KB aux sanitization took ${elapsedMs.toFixed(2)} ms (limit < 100 ms)`);
    }));

  test('CSO-L2 (#2): deai-checker physically blocks Read, Write, Search & Shell cat on work/01-style/baseline-profile.json, baseline-style-profile.json & consistency-lock.json while allowing other roles to read', () =>
    withTmp('v160-cso-l2-', (tmp) => {
      const stateDir = path.join(tmp, 'state');
      const ws = path.join(tmp, 'ws');
      fs.mkdirSync(ws, { recursive: true });
      withStateRoot(stateDir, () => {
        atomicWriteJson(path.join(ws, `.${SLUG}`, 'ownership.json'), DEFAULT_OWNERSHIP);
        writeRel(ws, 'work/01-style/baseline-profile.json', '{"profileVersion":"1.0"}\n');
        writeRel(ws, 'work/01-style/baseline-style-profile.json', '{"profileVersion":"1.0"}\n');
        writeRel(ws, 'work/01-style/consistency-lock.json', '{"lockVersion":"1.0"}\n');
        writeRel(ws, 'work/02-style/output/baseline-profile.json', '{"profileVersion":"1.0"}\n');
        writeRel(ws, 'work/09-revisions/baseline/baseline-profile.json', '{"profileVersion":"1.0"}\n');
        writeRel(ws, 'work/09-revisions/baseline/baseline-style-profile.json', '{"profileVersion":"1.0"}\n');
        writeRel(ws, 'work/09-revisions/consistency-lock.json', '{"lockVersion":"1.0"}\n');

        const blindTargets = [
          'work/01-style/baseline-profile.json',
          'work/01-style/baseline-style-profile.json',
          'work/01-style/consistency-lock.json',
          'work/02-style/output/baseline-profile.json',
          'work/09-revisions/baseline/baseline-profile.json',
          'work/09-revisions/baseline/baseline-style-profile.json',
          'work/09-revisions/consistency-lock.json',
        ];

        for (const deaiRole of ['deai-checker', 'deai-checker-1']) {
          for (const relPath of blindTargets) {
            const readRes = evaluateWorkerWrite({
              role: deaiRole,
              filePath: relPath,
              cwd: ws,
              toolName: 'Read',
              op: 'read',
            });
            assert.equal(readRes.allowed, false, `${deaiRole} Read must be blocked on ${relPath}`);
            assert.match(readRes.reason, /Invariant IV/);

            const writeRes = evaluateWorkerWrite({
              role: deaiRole,
              filePath: relPath,
              cwd: ws,
              toolName: 'write_file',
              op: 'write',
            });
            assert.equal(writeRes.allowed, false, `${deaiRole} Write must be blocked on ${relPath}`);

            for (const shellCmd of [
              `cat ${relPath}`,
              `head -n 20 ${relPath}`,
              `Get-Content ${relPath}`,
            ]) {
              const shRes = evaluateShellCommand({
                command: shellCmd,
                role: deaiRole,
                baseRole: 'deai-checker',
                identityKind: 'worker',
                cwd: ws,
                host: 'claude-code',
                slug: SLUG,
                stateDir,
              });
              assert.equal(shRes.allowed, false, `${deaiRole} Shell "${shellCmd}" must be blocked`);
              assert.match(shRes.reason, /Invariant IV/);
            }
          }

          // Search / ls on work/01-style directory also blocked
          const searchRes = evaluateWorkerWrite({
            role: deaiRole,
            filePath: 'work/01-style',
            cwd: ws,
            toolName: 'Grep',
            op: 'search',
          });
          assert.equal(searchRes.allowed, false, `${deaiRole} Grep on work/01-style must be blocked`);

          const lsRes = evaluateShellCommand({
            command: 'ls work/01-style',
            role: deaiRole,
            baseRole: 'deai-checker',
            identityKind: 'worker',
            cwd: ws,
            host: 'claude-code',
            slug: SLUG,
            stateDir,
          });
          assert.equal(lsRes.allowed, false, `${deaiRole} ls work/01-style must be blocked`);
        }

        // Other legitimate specialist roles CAN read baseline-profile.json without regression
        for (const legitRole of ['paper-reviser', 'latex-typesetter', 'latex-checker', 'revision-checker', 'style-checker', 'critic-checker']) {
          for (const relPath of ['work/01-style/baseline-profile.json', 'work/09-revisions/baseline/baseline-profile.json']) {
            const legitRead = evaluateWorkerWrite({
              role: legitRole,
              filePath: relPath,
              cwd: ws,
              toolName: 'Read',
              op: 'read',
            });
            assert.equal(legitRead.allowed, true, `${legitRole} must remain allowed to read ${relPath}`);
          }
        }
      });
    }));

  test('CSO-L1 (#3): all 4 hosts real hooks.json declarative matchers (Antigravity, Claude Code, Gemini CLI, Codex workspace) match "swarm" and "mcp__gstack__swarm"', () =>
    withTmp('v160-cso-l1-matchers-', (tmp) => {
      const distOut = path.join(REPO_ROOT, 'dist');
      if (
        !fs.existsSync(path.join(distOut, 'claude-code', SLUG, 'hooks', 'hooks.json')) ||
        !fs.existsSync(path.join(distOut, 'gemini-cli', SLUG, 'hooks', 'hooks.json')) ||
        !fs.existsSync(path.join(distOut, 'codex', SLUG, 'hooks', 'hook-entry.mjs'))
      ) {
        buildTargets({ out: distOut });
      }

      // 1. Antigravity: plugin/hooks.json
      const agyHooks = JSON.parse(readRepoText('plugin/hooks.json'));
      const agyGuard = agyHooks[`${SLUG}-ownership-guard`] || Object.values(agyHooks)[0];
      const agyMatcher = agyGuard.PreToolUse[0].matcher;

      // 2. Claude Code: dist/claude-code/accept-paper-swarm/hooks/hooks.json
      const claudeHooks = JSON.parse(
        fs.readFileSync(path.join(distOut, 'claude-code', SLUG, 'hooks', 'hooks.json'), 'utf8')
      );
      const claudeMatcher = claudeHooks.hooks.PreToolUse[0].matcher;

      // 3. Gemini CLI: dist/gemini-cli/accept-paper-swarm/hooks/hooks.json
      const geminiHooks = JSON.parse(
        fs.readFileSync(path.join(distOut, 'gemini-cli', SLUG, 'hooks', 'hooks.json'), 'utf8')
      );
      const geminiMatcher = geminiHooks.hooks.BeforeTool[0].matcher;

      // 4. Codex CLI: generated .codex/hooks.json from dist/codex/accept-paper-swarm/hooks/hook-entry.mjs
      const codexWs = path.join(tmp, 'codex-ws');
      fs.mkdirSync(codexWs, { recursive: true });
      installCodexWorkspaceHooks({
        workspace: codexWs,
        hookEntry: path.join(distOut, 'codex', SLUG, 'hooks', 'hook-entry.mjs'),
      });
      const codexHooks = JSON.parse(fs.readFileSync(path.join(codexWs, '.codex', 'hooks.json'), 'utf8'));
      const codexMatcher = codexHooks.hooks.PreToolUse[0].matcher;

      const hostMatchers = [
        ['antigravity (plugin/hooks.json)', agyMatcher],
        ['claude-code (dist/claude-code/.../hooks.json)', claudeMatcher],
        ['gemini-cli (dist/gemini-cli/.../hooks.json)', geminiMatcher],
        ['codex (.codex/hooks.json)', codexMatcher],
      ];

      for (const [label, matcherStr] of hostMatchers) {
        assert.equal(typeof matcherStr, 'string', `${label} matcher must be a string`);
        const unanchoredRe = new RegExp(matcherStr);
        const anchoredRe = new RegExp(`^(?:${matcherStr})$`);
        for (const toolName of ['swarm', 'mcp__gstack__swarm', 'mcp__accept-paper-swarm__swarm']) {
          assert.equal(unanchoredRe.test(toolName), true, `${label} matcher "${matcherStr}" must match "${toolName}"`);
          assert.equal(anchoredRe.test(toolName), true, `${label} anchored matcher "^(?:${matcherStr})$" must match "${toolName}"`);
        }
      }
    }));
});

// =============================================================================================
// 10. AC-160-16..18: All-Chapter Dual-Mode Word Envelopes, 3-Tier Dynamic Budgets & CSO Defenses
// =============================================================================================

const CLEAN_PROSE_VOCAB = [
  'spectral',
  'operator',
  'preserves',
  'local',
  'geometry',
  'under',
  'bounded',
  'graph',
  'perturbation',
  'across',
  'sparse',
  'domains',
  'while',
  'stabilizing',
  'iterative',
  'projections',
];

function makeExactCleanProse(wordCount) {
  if (wordCount <= 0) return '';
  const tokens = [];
  for (let i = 0; i < wordCount; i++) {
    let w = CLEAN_PROSE_VOCAB[i % CLEAN_PROSE_VOCAB.length];
    if (i % 16 === 0) w = w[0].toUpperCase() + w.slice(1);
    if (i % 16 === 15 || i === wordCount - 1) w = `${w}.`;
    tokens.push(w);
  }
  const paragraphs = [];
  for (let i = 0; i < tokens.length; i += 64) {
    paragraphs.push(tokens.slice(i, i + 64).join(' '));
  }
  return paragraphs.join('\n\n');
}

describe('AC-160-16..18: All-Chapter Dual-Mode Word Envelopes, 3-Tier Dynamic Budgets & CSO Defenses', () => {
  test('AC-160-16a: resolveFirstWriteChapterBudgets enforces P1 > P2 > P3 waterfall across all 6 canonical chapters and auto-detects journal vs conference tiers', () => {
    assert.deepEqual(CANONICAL_CHAPTER_KEYS, [
      'abstract',
      'introduction',
      'related_work',
      'method',
      'experiments',
      'conclusion',
    ]);

    // Verify exact spec default tables (journal vs conference)
    assert.deepEqual(DEFAULT_CHAPTER_BUDGETS.journal, {
      abstract: { min: 150, max: 250 },
      introduction: { min: 750, max: 1350 },
      related_work: { min: 650, max: 1400 },
      method: { min: 1100, max: 2600 },
      experiments: { min: 1500, max: 3800 },
      conclusion: { min: 180, max: 350 },
    });
    assert.deepEqual(DEFAULT_CHAPTER_BUDGETS.conference, {
      abstract: { min: 120, max: 220 },
      introduction: { min: 500, max: 950 },
      related_work: { min: 400, max: 850 },
      method: { min: 850, max: 1750 },
      experiments: { min: 1000, max: 2300 },
      conclusion: { min: 130, max: 260 },
    });

    // Heading classifier handles Background / Preliminaries / Methodology / Evaluation / Conclusions
    assert.equal(classifyCanonicalChapterHeading('Preliminaries and Notation', ''), 'related_work');
    assert.equal(classifyCanonicalChapterHeading('2. Proposed Methodology', ''), 'method');
    assert.equal(classifyCanonicalChapterHeading('Empirical Evaluation', ''), 'experiments');
    assert.equal(classifyCanonicalChapterHeading('Concluding Remarks', ''), 'conclusion');

    // Auto-detect conference from NeurIPS package / page limit / acmart sigconf / IEEEtran conference
    const confByPkg = resolveFirstWriteChapterBudgets({
      documentClass: 'article',
      preambleTex: '\\usepackage[final]{neurips_2025}',
    });
    assert.equal(confByPkg.venueTier, 'conference');
    assert.equal(confByPkg.budgets.introduction.min, 500);
    assert.equal(confByPkg.budgets.introduction.max, 950);
    assert.equal(confByPkg.budgets.introduction.sourceTier, 3);

    const confByPageCap = resolveFirstWriteChapterBudgets({
      documentClass: 'article',
      venueProfile: { max_main_pages: 9 },
    });
    assert.equal(confByPageCap.venueTier, 'conference');

    const journalByCas = resolveFirstWriteChapterBudgets({
      documentClass: 'cas-sc',
    });
    assert.equal(journalByCas.venueTier, 'journal');
    assert.equal(journalByCas.budgets.experiments.min, 1500);
    assert.equal(journalByCas.budgets.experiments.max, 3800);

    // Per-chapter P1 > P2 > P3 waterfall resolution:
    //   - abstract: P1 explicitBudgets [160, 210] overrides P2 [140, 240] and P3 [120, 220]
    //   - introduction: P1 authorDecisions [600, 900] overrides P2 [520, 880]
    //   - related_work: P1 taskCard.chapter_word_budgets [450, 780] overrides P2 [410, 830]
    //   - method: P1 writingStandardsTexts markdown [900, 1600] overrides P2 [860, 1700]
    //   - experiments: P2 venueProfile.exemplar_chapter_word_ranges [1150, 2150] overrides P3 [1000, 2300]
    //   - conclusion: falls through to P3 conference default [130, 260]
    const waterfall = resolveFirstWriteChapterBudgets({
      explicitBudgets: { abstract: [160, 210] },
      authorDecisions: {
        chapter_word_budgets: {
          abstract: { min: 130, max: 200 },
          introduction: { min: 600, max: 900 },
        },
      },
      taskCard: {
        chapter_word_budgets: {
          related_work: { min_words: 450, max_words: 780 },
        },
      },
      writingStandardsTexts: {
        mainMd: '# Writing Standard\n- **Method**: 900--1600 words\n',
        sectionMds: [],
      },
      venueProfile: {
        venue_type: 'conference',
        exemplar_chapter_word_ranges: {
          abstract: { min: 140, max: 240 },
          introduction: { min: 520, max: 880 },
          related_work: { min: 410, max: 830 },
          method: { min: 860, max: 1700 },
          experiments: { min: 1150, max: 2150 },
        },
      },
    });

    assert.equal(waterfall.venueTier, 'conference');
    assert.deepEqual(
      {
        abstract: [waterfall.budgets.abstract.min, waterfall.budgets.abstract.max, waterfall.budgets.abstract.sourceTier],
        introduction: [waterfall.budgets.introduction.min, waterfall.budgets.introduction.max, waterfall.budgets.introduction.sourceTier],
        related_work: [waterfall.budgets.related_work.min, waterfall.budgets.related_work.max, waterfall.budgets.related_work.sourceTier],
        method: [waterfall.budgets.method.min, waterfall.budgets.method.max, waterfall.budgets.method.sourceTier],
        experiments: [waterfall.budgets.experiments.min, waterfall.budgets.experiments.max, waterfall.budgets.experiments.sourceTier],
        conclusion: [waterfall.budgets.conclusion.min, waterfall.budgets.conclusion.max, waterfall.budgets.conclusion.sourceTier],
      },
      {
        abstract: [160, 210, 1],
        introduction: [600, 900, 1],
        related_work: [450, 780, 1],
        method: [900, 1600, 1],
        experiments: [1150, 2150, 2],
        conclusion: [130, 260, 3],
      }
    );
  });

  test('AC-160-16b: net prose isolation strips math/tables/captions/algorithms/appendix/companionTargets, and Mode A supports single-shard vs full-manuscript dual granularity', () =>
    withTmp('v160-ac16b-mode-a-', (cwd) => {
      initWorkspace({ cwd });
      assert.equal(countCleanTexWordsLinear(makeExactCleanProse(200)), 200);

      // Verify net prose isolation: tables, captions, math, algorithms, comments, cites, \authorcheck, and \appendix do not inflate chapter word count
      const noisyDoc = [
        '\\documentclass{article}',
        '\\begin{document}',
        '\\begin{abstract}',
        makeExactCleanProse(160),
        '\\end{abstract}',
        '\\section{Introduction}\\label{sec:intro}',
        makeExactCleanProse(550),
        '% hidden comment with fifty words that must be ignored completely',
        '\\cite{kipf2017gcn,velickovic2018gat} \\ref{tab:main} \\eqref{eq:1} \\authorcheck{TBD: verify seed}',
        '$$\\sum_{i=1}^{n} \\alpha_i x_i = \\operatorname{proj}_{\\mathcal{C}}(z)$$',
        '\\begin{table}[t]\\caption{ Benchmark accuracy across datasets. }\\label{tab:main}',
        '\\begin{tabular}{lcc}\\toprule Method & Cora & CiteSeer \\\\ \\midrule Ours & 85.4 & 74.2 \\\\ \\bottomrule\\end{tabular}\\end{table}',
        '\\begin{algorithm}[t]\\caption{ Iterative solver. }\\begin{algorithmic}\\STATE $x \\gets x + 1$ \\end{algorithmic}\\end{algorithm}',
        '\\appendix',
        '\\section{Extended Proofs}',
        makeExactCleanProse(900),
        '\\end{document}',
      ].join('\n');

      const metrics = extractManuscriptSectionMetricsLinear(
        [
          { file: 'main.tex', raw: noisyDoc },
          {
            file: 'supplementary.tex',
            raw: `\\documentclass{article}\n\\begin{document}\n\\section{Introduction}\n${makeExactCleanProse(1200)}\n\\end{document}\n`,
          },
        ],
        { companionFiles: ['supplementary.tex'] }
      );
      assert.equal(metrics.sections.abstract.words, 160);
      assert.equal(metrics.sections.introduction.words, 550, 'Appendix, tables, math, algorithms, and supplementary.tex must be excluded from main chapter prose counts');
      assert.equal(metrics.chapters.length, 1);
      assert.equal(metrics.chapters[0].words, 550);

      // Write a Mode A conference multi-shard manuscript where Experiments is split into sec-04a (550w) + sec-04b (600w) = 1150w
      writeRel(
        cwd,
        'paper/main.tex',
        [
          '\\documentclass{article}',
          '\\usepackage[final]{neurips_2025}',
          '\\author{Alice Zhang}',
          '\\begin{document}',
          '\\begin{abstract}',
          makeExactCleanProse(150),
          '\\end{abstract}',
          '\\input{sections/sec-01-intro}',
          '\\input{sections/sec-02-related}',
          '\\input{sections/sec-03-method}',
          '\\input{sections/sec-04a-exp-main}',
          '\\input{sections/sec-04b-exp-ablation}',
          '\\input{sections/sec-05-conclusion}',
          '\\appendix',
          '\\section{Supplementary Derivations}',
          makeExactCleanProse(1800),
          '\\end{document}',
          '',
        ].join('\n')
      );
      writeRel(cwd, 'paper/sections/sec-01-intro.tex', `\\section{Introduction}\n${makeExactCleanProse(620)}\n`);
      writeRel(cwd, 'paper/sections/sec-02-related.tex', `\\section{Related Work}\n${makeExactCleanProse(520)}\n`);
      writeRel(cwd, 'paper/sections/sec-03-method.tex', `\\section{Methodology}\n${makeExactCleanProse(1050)}\n`);
      writeRel(cwd, 'paper/sections/sec-04a-exp-main.tex', `\\section{Experiments}\n\\subsection{Main Results}\n${makeExactCleanProse(550)}\n`);
      writeRel(cwd, 'paper/sections/sec-04b-exp-ablation.tex', `\\subsection{Ablation Study}\n${makeExactCleanProse(600)}\n`);
      writeRel(cwd, 'paper/sections/sec-05-conclusion.tex', `\\section{Conclusion}\n${makeExactCleanProse(170)}\n`);
      writeRel(
        cwd,
        'paper/supplementary.tex',
        [
          '\\documentclass{article}',
          '\\title{Supplementary Material}',
          '\\author{Alice Zhang}',
          '\\begin{document}',
          '\\section{Additional Experiments}',
          makeExactCleanProse(2500),
          '\\end{document}',
          '',
        ].join('\n')
      );

      const taskCard = {
        chapter_word_budgets: {
          experiments: { min_words: 1000, max_words: 2300 },
        },
        sections: [
          {
            section_id: 'sec-04a',
            canonical_chapter: 'experiments',
            file: 'paper/sections/sec-04a-exp-main.tex',
            word_budget: { min_words: 450, max_words: 700 },
          },
          {
            section_id: 'sec-04b',
            canonical_chapter: 'experiments',
            file: 'paper/sections/sec-04b-exp-ablation.tex',
            word_budget: { min_words: 500, max_words: 800 },
          },
        ],
      };
      writeRel(cwd, 'work/05-outline/output/section-task-cards.json', JSON.stringify(taskCard, null, 2));

      // 1) Single-shard check: sec-04a has 550 words (< full experiments min 1000, within shard [450, 700]) -> 0 M9 false positives!
      const shardOk = manuscriptLint({
        cwd,
        texPaths: ['paper/sections/sec-04a-exp-main.tex'],
        taskCardPath: 'work/05-outline/output/section-task-cards.json',
        chapterBudgets: 'conference',
        checkChapterBudgets: true,
      });
      assert.equal(shardOk.ok, true, `Single shard within shard word_budget must pass: ${JSON.stringify(shardOk.styleViolations)}`);
      assert.equal(
        shardOk.styleViolations.filter((v) => v.rule === 'M9_section_word_envelope').length,
        0
      );

      // If single shard exceeds its shard max_words (750 > 700), shard-level M9 error fires accurately
      writeRel(cwd, 'paper/sections/sec-04a-exp-main.tex', `\\section{Experiments}\n\\subsection{Main Results}\n${makeExactCleanProse(760)}\n`);
      const shardBloated = manuscriptLint({
        cwd,
        texPaths: ['paper/sections/sec-04a-exp-main.tex'],
        taskCardPath: 'work/05-outline/output/section-task-cards.json',
        chapterBudgets: 'conference',
        checkChapterBudgets: true,
      });
      assert.equal(shardBloated.ok, false);
      assert.ok(
        shardBloated.styleViolations.some((v) => v.rule === 'M9_section_word_envelope' && v.severity === 'error')
      );
      // Restore clean 550w shard
      writeRel(cwd, 'paper/sections/sec-04a-exp-main.tex', `\\section{Experiments}\n\\subsection{Main Results}\n${makeExactCleanProse(550)}\n`);

      // 2) Full-manuscript check merges sec-04a (550) + sec-04b (600) = 1150 words (in [1000, 2300]), excludes appendix & supplementary.tex!
      const fullOk = manuscriptLint({
        cwd,
        texPaths: ['paper'],
        companionTexPaths: ['paper/supplementary.tex'],
        taskCardPath: 'work/05-outline/output/section-task-cards.json',
        chapterBudgets: 'auto',
        checkChapterBudgets: true,
      });
      assert.equal(fullOk.ok, true, `Full Mode A conference manuscript must pass: ${JSON.stringify(fullOk.styleViolations)}`);
      assert.equal(
        fullOk.styleViolations.filter((v) => v.rule === 'M9_section_word_envelope').length,
        0
      );

      // 3) Bloating Related Work in full manuscript to 920 words (> conference max 850) triggers M9 error; P1 author-decisions override to [400, 960] clears it!
      writeRel(cwd, 'paper/sections/sec-02-related.tex', `\\section{Related Work}\n${makeExactCleanProse(920)}\n`);
      const fullRelatedBloated = manuscriptLint({
        cwd,
        texPaths: ['paper'],
        companionTexPaths: ['paper/supplementary.tex'],
        chapterBudgets: 'auto',
        checkChapterBudgets: true,
      });
      assert.equal(fullRelatedBloated.ok, false);
      assert.ok(
        fullRelatedBloated.styleViolations.some(
          (v) => v.rule === 'M9_section_word_envelope' && v.severity === 'error' && /related_work/i.test(v.match + ' ' + v.message)
        )
      );

      writeRel(
        cwd,
        'work/blackboard/author-decisions.json',
        JSON.stringify({ chapter_word_budgets: { related_work: { min: 400, max: 960 } } }, null, 2)
      );
      const fullWithAuthorOverride = manuscriptLint({
        cwd,
        texPaths: ['paper'],
        companionTexPaths: ['paper/supplementary.tex'],
        authorDecisionsPath: 'work/blackboard/author-decisions.json',
        chapterBudgets: 'auto',
        checkChapterBudgets: true,
      });
      assert.equal(fullWithAuthorOverride.ok, true);
    }));

  test('AC-160-17: Mode E 0-drift baseline-profile.json (6 canonical sections + reading-order chapters[]), ±15% vs ±25% fixed-ratio envelopes, and contract allowSectionWordExpansion / chapterWordOverrides', () =>
    withTmp('v160-ac17-mode-e-', (cwd) => {
      initWorkspace({ cwd });

      // Build a multi-chapter manuscript including split Preliminaries + Related Work AND a custom chapter "Theoretical Analysis"
      const srcDir = 'inputs/orig-paper';
      writeRel(
        cwd,
        `${srcDir}/main.tex`,
        [
          '\\documentclass{cas-sc}',
          '\\author{Alice Zhang}',
          '\\begin{document}',
          '\\begin{abstract}',
          makeExactCleanProse(200),
          '\\end{abstract}',
          '\\input{sections/intro}',
          '\\input{sections/preliminaries}',
          '\\input{sections/related}',
          '\\input{sections/theory}',
          '\\input{sections/method}',
          '\\input{sections/experiments}',
          '\\input{sections/conclusion}',
          '\\end{document}',
          '',
        ].join('\n')
      );
      writeRel(cwd, `${srcDir}/sections/intro.tex`, `\\section{Introduction}\n${makeExactCleanProse(200)}\n`);
      writeRel(cwd, `${srcDir}/sections/preliminaries.tex`, `\\section{Preliminaries}\n${makeExactCleanProse(200)}\n`);
      writeRel(cwd, `${srcDir}/sections/related.tex`, `\\section{Related Work}\n${makeExactCleanProse(200)}\n`);
      writeRel(cwd, `${srcDir}/sections/theory.tex`, `\\section{Theoretical Analysis}\n${makeExactCleanProse(200)}\n`);
      writeRel(cwd, `${srcDir}/sections/method.tex`, `\\section{Methodology}\n${makeExactCleanProse(200)}\n`);
      writeRel(cwd, `${srcDir}/sections/experiments.tex`, `\\section{Experiments}\n${makeExactCleanProse(200)}\n`);
      writeRel(cwd, `${srcDir}/sections/conclusion.tex`, `\\section{Conclusion}\n${makeExactCleanProse(200)}\n`);

      const revInit = revisionInit({
        cwd,
        sourcePaperDir: srcDir,
        mode: 'review',
      });
      assert.equal(revInit.ok, true, `revisionInit failed: ${JSON.stringify(revInit.errors)}`);

      const bp = JSON.parse(fs.readFileSync(path.join(cwd, revInit.baselineProfilePath), 'utf8'));
      // All 6 canonical sections populated (Preliminaries 200 + Related Work 200 = 400 in canonical related_work)
      assert.equal(bp.sections.abstract.words, 200);
      assert.equal(bp.sections.introduction.words, 200);
      assert.equal(bp.sections.related_work.words, 400);
      assert.equal(bp.sections.method.words, 200);
      assert.equal(bp.sections.experiments.words, 200);
      assert.equal(bp.sections.conclusion.words, 200);

      // Reading-order chapters[] tracks all 7 top-level body chapters individually (including split Preliminaries & custom Theoretical Analysis)
      assert.equal(Array.isArray(bp.chapters), true);
      assert.deepEqual(
        bp.chapters.map((c) => [c.slug, c.canonicalRole, c.words]),
        [
          ['introduction', 'introduction', 200],
          ['preliminaries', 'related_work', 200],
          ['related-work', 'related_work', 200],
          ['theoretical-analysis', null, 200],
          ['methodology', 'method', 200],
          ['experiments', 'experiments', 200],
          ['conclusion', 'conclusion', 200],
        ]
      );

      // 1) Zero statistical drift on untouched working-copy
      const zeroDrift = manuscriptLint({
        cwd,
        texPaths: ['work/09-revisions/working-copy'],
        baselineProfilePath: revInit.baselineProfilePath,
      });
      assert.equal(zeroDrift.ok, true, `Untouched working copy must have 0 M9 drift: ${JSON.stringify(zeroDrift.styleViolations)}`);
      assert.equal(zeroDrift.styleViolations.filter((v) => v.rule === 'M9_section_word_envelope').length, 0);

      // 2) Abstract & Conclusion enforce ±15% (200w -> [170, 230]): 236w (+18%) in Conclusion triggers M9 error!
      writeRel(cwd, 'work/09-revisions/working-copy/sections/conclusion.tex', `\\section{Conclusion}\n${makeExactCleanProse(236)}\n`);
      const concluBloated = manuscriptLint({
        cwd,
        texPaths: ['work/09-revisions/working-copy'],
        baselineProfilePath: revInit.baselineProfilePath,
      });
      assert.equal(concluBloated.ok, false);
      assert.ok(
        concluBloated.styleViolations.some(
          (v) => v.rule === 'M9_section_word_envelope' && v.severity === 'error' && /conclusion/i.test(v.match + ' ' + v.message)
        )
      );
      writeRel(cwd, 'work/09-revisions/working-copy/sections/conclusion.tex', `\\section{Conclusion}\n${makeExactCleanProse(200)}\n`);

      // 3) Introduction & all other body chapters (including Preliminaries & custom Theoretical Analysis) enforce ±25% (200w -> [150, 250]):
      //    +20% (240w) passes cleanly; +30% (260w) triggers M9 error!
      writeRel(cwd, 'work/09-revisions/working-copy/sections/intro.tex', `\\section{Introduction}\n${makeExactCleanProse(240)}\n`);
      writeRel(cwd, 'work/09-revisions/working-copy/sections/preliminaries.tex', `\\section{Preliminaries}\n${makeExactCleanProse(240)}\n`);
      writeRel(cwd, 'work/09-revisions/working-copy/sections/theory.tex', `\\section{Theoretical Analysis}\n${makeExactCleanProse(240)}\n`);
      const plus20Ok = manuscriptLint({
        cwd,
        texPaths: ['work/09-revisions/working-copy'],
        baselineProfilePath: revInit.baselineProfilePath,
      });
      assert.equal(plus20Ok.ok, true, `+20% within ±25% body envelope must pass: ${JSON.stringify(plus20Ok.styleViolations)}`);

      // Now push custom Theoretical Analysis to 265w (+32.5%) and Introduction to 270w (+35%) -> both trigger M9 error!
      writeRel(cwd, 'work/09-revisions/working-copy/sections/intro.tex', `\\section{Introduction}\n${makeExactCleanProse(270)}\n`);
      writeRel(cwd, 'work/09-revisions/working-copy/sections/theory.tex', `\\section{Theoretical Analysis}\n${makeExactCleanProse(265)}\n`);
      const bodyBloated = manuscriptLint({
        cwd,
        texPaths: ['work/09-revisions/working-copy'],
        baselineProfilePath: revInit.baselineProfilePath,
      });
      assert.equal(bodyBloated.ok, false);
      const m9Matches = bodyBloated.styleViolations.filter((v) => v.rule === 'M9_section_word_envelope' && v.severity === 'error');
      assert.equal(m9Matches.length, 2);

      // 4) Contract validation & targeted exemption via REQ.allowSectionWordExpansion + top-level chapterWordOverrides
      const baseSnapAbs = path.join(cwd, 'work/09-revisions/baseline/snapshot');
      const introSnap = fs.readFileSync(path.join(baseSnapAbs, 'sections/intro.tex'), 'utf8').replace(/\r\n?/g, '\n');
      const introFirstSentenceEnd = introSnap.indexOf('.') + 1;
      const anchorBefore = '\\section{Introduction}\n';
      const baselineExcerpt = introSnap.slice(anchorBefore.length, introFirstSentenceEnd);
      const anchorAfter = introSnap.slice(introFirstSentenceEnd, introFirstSentenceEnd + 45);

      const validContract = {
        contractVersion: '1.2',
        reviewMode: 'review',
        reviewModeReason: 'Reviewer 2 requested expanded introduction context and theoretical lemma',
        scopeMode: 'strict_explicit_only',
        venueSource: 'inherited',
        effectiveVenue: 'Elsevier CAS',
        venueSelectionReason: 'cas-sc',
        chapterWordOverrides: {
          'theoretical-analysis': {
            minWords: 150,
            maxWords: 300,
            reason: 'Reviewer 2 requested convergence bound proof sketch',
          },
        },
        generateCleanPdf: true,
        generateMarkedPdf: true,
        requestedChangeCount: 1,
        allowedNewFiles: [],
        requestedChanges: [
          {
            changeId: 'REQ-01',
            reviewerId: 'Reviewer 2',
            commentIndex: 1,
            underlyingDoubt: 'theoretical_completeness',
            requestVerbatim: 'Expand introduction motivation and theoretical analysis.',
            action: 'revise',
            operation: 'replace',
            inspectionTargets: ['sections/intro.tex', 'sections/theory.tex'],
            allowedFiles: ['sections/intro.tex'],
            allowedLocations: [
              {
                file: 'sections/intro.tex',
                section: '1 Introduction',
                anchorBefore,
                baselineExcerpt,
                anchorAfter,
              },
            ],
            allowedAuxiliaryFiles: [],
            allowSectionWordExpansion: ['introduction'],
            allowBibChange: false,
            allowFigureChange: false,
            allowLinkedSectionChange: false,
            standardRefs: ['rigor'],
            evidenceNeeds: ['proof'],
            verificationItems: ['word-envelope'],
            acceptance: 'Expanded cleanly within contract overrides.',
          },
        ],
        observedButNotApplied: [],
      };

      const vCheck = validateRevisionContractV11(validContract, baseSnapAbs);
      assert.equal(vCheck.valid, true, `Contract v1.2 with chapterWordOverrides must validate: ${JSON.stringify(vCheck.errors)}`);

      // Pure report_only contract with non-empty chapterWordOverrides must fail 6-zero check
      const illegalReportOnlyContract = {
        ...validContract,
        requestedChanges: [
          {
            ...validContract.requestedChanges[0],
            action: 'report_only',
            operation: 'none',
            allowedFiles: [],
            allowedLocations: [],
            allowSectionWordExpansion: [],
          },
        ],
      };
      const vReportOnly = validateRevisionContractV11(illegalReportOnlyContract, baseSnapAbs);
      assert.equal(vReportOnly.valid, false);
      assert.ok(vReportOnly.errors.some((e) => /REPORT_ONLY_SIX_ZERO_VIOLATION/.test(e)));

      writeRel(cwd, 'work/09-revisions/revision-contract.json', JSON.stringify(validContract, null, 2));
      const withContractExempt = manuscriptLint({
        cwd,
        texPaths: ['work/09-revisions/working-copy'],
        baselineProfilePath: revInit.baselineProfilePath,
        contractPath: 'work/09-revisions/revision-contract.json',
      });
      assert.equal(withContractExempt.ok, true, `Targeted allowSectionWordExpansion + chapterWordOverrides must clear M9: ${JSON.stringify(withContractExempt.styleViolations)}`);

      // Untargeted chapter (Methodology pushed to 280w > 250w) is STILL blocked!
      writeRel(cwd, 'work/09-revisions/working-copy/sections/method.tex', `\\section{Methodology}\n${makeExactCleanProse(280)}\n`);
      const untargetedStillBlocked = manuscriptLint({
        cwd,
        texPaths: ['work/09-revisions/working-copy'],
        baselineProfilePath: revInit.baselineProfilePath,
        contractPath: 'work/09-revisions/revision-contract.json',
      });
      assert.equal(untargetedStillBlocked.ok, false);
      assert.ok(
        untargetedStillBlocked.styleViolations.some(
          (v) => v.rule === 'M9_section_word_envelope' && v.severity === 'error' && /method/i.test(v.match + ' ' + v.message)
        )
      );
    }));

  test('AC-160-18 & CSO L1/L2/L3/Invariant IV: 3-step gradient severity (CLI exit codes), deai-checker flag blindfold, boundary/sanitization guards, Option-HITL A/B/C anchors & 60KB < 100ms anti-ReDoS', () =>
    withTmp('v160-ac18-cso-', (cwd) => {
      initWorkspace({ cwd });

      // 1) 3-step gradient severity via CLI (`manuscript-lint --chapter-budgets` & `--strict-concise`):
      //    Budget for abstract = [200, 260] -> severeFloor = Math.floor(200 * 0.75) = 150.
      const budgetsJsonRel = 'work/05-outline/output/custom-budgets.json';
      writeRel(
        cwd,
        budgetsJsonRel,
        JSON.stringify(
          {
            abstract: { min: 200, max: 260 },
            introduction: { min: 200, max: 300 },
            related_work: { min: 200, max: 300 },
            method: { min: 200, max: 300 },
            experiments: { min: 200, max: 300 },
            conclusion: { min: 200, max: 300 },
          },
          null,
          2
        )
      );

      const writeProbePaper = (abstractWords) => {
        writeRel(
          cwd,
          'probe/main.tex',
          [
            '\\documentclass{article}',
            '\\author{Alice Zhang}',
            '\\begin{document}',
            '\\begin{abstract}',
            makeExactCleanProse(abstractWords),
            '\\end{abstract}',
            '\\section{Introduction}',
            makeExactCleanProse(220),
            '\\section{Related Work}',
            makeExactCleanProse(220),
            '\\section{Methodology}',
            makeExactCleanProse(220),
            '\\section{Experiments}',
            makeExactCleanProse(220),
            '\\section{Conclusion}',
            makeExactCleanProse(220),
            '\\end{document}',
            '',
          ].join('\n')
        );
      };

      // Step A: curWords > maxWords (275 > 260) -> severity: 'error', CLI exit status 1
      writeProbePaper(275);
      const cliOverMax = runPaperCli([
        'manuscript-lint',
        '--cwd',
        cwd,
        '--tex',
        'probe/main.tex',
        '--chapter-budgets',
        budgetsJsonRel,
      ]);
      assert.equal(cliOverMax.status, 1, `Over-maxWords must exit 1, got ${cliOverMax.status}: ${cliOverMax.stderr}`);
      const parsedOverMax = JSON.parse(cliOverMax.stdout);
      assert.ok(
        parsedOverMax.styleViolations.some((v) => v.rule === 'M9_section_word_envelope' && v.severity === 'error')
      );

      // Step B: floor(0.75 * minWords) <= curWords < minWords (170 in [150, 200)) -> severity: 'warning' (exit 0), upgraded to 'error' (exit 1) under --strict-concise
      writeProbePaper(170);
      const cliMildShort = runPaperCli([
        'manuscript-lint',
        '--cwd',
        cwd,
        '--tex',
        'probe/main.tex',
        '--chapter-budgets',
        budgetsJsonRel,
      ]);
      assert.equal(cliMildShort.status, 0, `Mild under-minWords must warn (exit 0), got ${cliMildShort.status}: ${cliMildShort.stdout}`);
      const parsedMildShort = JSON.parse(cliMildShort.stdout);
      assert.ok(
        parsedMildShort.styleViolations.some((v) => v.rule === 'M9_section_word_envelope' && v.severity === 'warning')
      );

      const cliMildStrict = runPaperCli([
        'manuscript-lint',
        '--cwd',
        cwd,
        '--tex',
        'probe/main.tex',
        '--chapter-budgets',
        budgetsJsonRel,
        '--strict-concise',
      ]);
      assert.equal(cliMildStrict.status, 1, `Mild under-minWords with --strict-concise must exit 1`);
      const parsedMildStrict = JSON.parse(cliMildStrict.stdout);
      assert.ok(
        parsedMildStrict.styleViolations.some((v) => v.rule === 'M9_section_word_envelope' && v.severity === 'error')
      );

      // Step C: curWords < floor(0.75 * minWords) (135 < 150) -> severity: 'error', CLI exit status 1
      writeProbePaper(135);
      const cliSevereShort = runPaperCli([
        'manuscript-lint',
        '--cwd',
        cwd,
        '--tex',
        'probe/main.tex',
        '--chapter-budgets',
        budgetsJsonRel,
      ]);
      assert.equal(cliSevereShort.status, 1, `Severe under-minWords (<75% of minWords) must exit 1`);
      const parsedSevereShort = JSON.parse(cliSevereShort.stdout);
      assert.ok(
        parsedSevereShort.styleViolations.some((v) => v.rule === 'M9_section_word_envelope' && v.severity === 'error')
      );

      // 2) CSO Invariant IV: deai-checker is physically blocked from all 4 new budget/standards flags, while draft-checker / revision-checker are allowed
      const newBlindFlags = [
        ['--chapter-budgets', 'work/05-outline/output/custom-budgets.json'],
        ['--author-decisions', 'work/blackboard/author-decisions.json'],
        ['--writing-standards', 'inputs/writing-standards'],
        ['--check-chapter-budgets', null],
      ];
      for (const [flag, arg] of newBlindFlags) {
        assert.equal(DEAI_FORBIDDEN_LINT_FLAGS.has(flag), true, `DEAI_FORBIDDEN_LINT_FLAGS must include ${flag}`);
        const cmdSpace = arg
          ? `node plugin/hooks/paper-tools-cli.mjs manuscript-lint --tex probe/main.tex ${flag} ${arg}`
          : `node plugin/hooks/paper-tools-cli.mjs manuscript-lint --tex probe/main.tex ${flag}`;
        const deaiSpace = evaluateShellCommand({
          command: cmdSpace,
          role: 'deai-checker',
          baseRole: 'deai-checker',
          identityKind: 'worker',
          cwd,
          host: 'claude-code',
          slug: SLUG,
        });
        assert.equal(deaiSpace.allowed, false, `deai-checker must be blocked on "${cmdSpace}"`);
        assert.match(deaiSpace.reason, /Invariant IV/);

        if (arg) {
          const cmdEq = `node plugin/hooks/paper-tools-cli.mjs manuscript-lint --tex probe/main.tex ${flag}=${arg}`;
          const deaiEq = evaluateShellCommand({
            command: cmdEq,
            role: 'deai-checker-1',
            baseRole: 'deai-checker',
            identityKind: 'worker',
            cwd,
            host: 'claude-code',
            slug: SLUG,
          });
          assert.equal(deaiEq.allowed, false, `deai-checker-1 must be blocked on "${cmdEq}"`);
        }

        for (const allowedChecker of ['draft-checker', 'revision-checker']) {
          const checkerRes = evaluateShellCommand({
            command: cmdSpace,
            role: allowedChecker,
            baseRole: allowedChecker,
            identityKind: 'worker',
            cwd,
            host: 'claude-code',
            slug: SLUG,
          });
          assert.equal(checkerRes.allowed, true, `${allowedChecker} must be allowed to run "${cmdSpace}"`);
        }
      }

      // 3) CSO L1/L2 boundary enforcement & sanitized JSON parse errors (no raw secret echo)
      withTmp('v160-outside-', (outsideDir) => {
        const outsideFile = path.join(outsideDir, 'secret-budgets.json');
        fs.writeFileSync(outsideFile, '{"abstract":{"min":100,"max":200}}\n', 'utf8');

        for (const [optKey, val] of [
          ['chapterBudgets', outsideFile],
          ['authorDecisionsPath', outsideFile],
          ['writingStandardsDir', outsideDir],
        ]) {
          assert.throws(
            () =>
              manuscriptLint({
                cwd,
                texPaths: ['probe/main.tex'],
                [optKey]: val,
              }),
            (err) => err instanceof PaperToolsError && err.exitCode === 2,
            `manuscriptLint(${optKey}) outside --cwd must throw PaperToolsError with exitCode 2`
          );
        }

        // Symlink/junction inside workspace escaping to outsideDir must also reject with exitCode 2
        const linkDir = path.join(cwd, 'work/escaped-standards');
        fs.symlinkSync(outsideDir, linkDir, DIR_LINK_TYPE);
        assert.throws(
          () =>
            manuscriptLint({
              cwd,
              texPaths: ['probe/main.tex'],
              writingStandardsDir: 'work/escaped-standards',
            }),
          (err) => err instanceof PaperToolsError && err.exitCode === 2,
          'Symlinked --writing-standards escaping --cwd must reject with exitCode 2'
        );
      });

      writeRel(cwd, 'work/blackboard/malformed-decisions.json', 'NOT_JSON_TOP_SECRET_TOKEN_XYZ987');
      const malformedRes = manuscriptLint({
        cwd,
        texPaths: ['probe/main.tex'],
        authorDecisionsPath: 'work/blackboard/malformed-decisions.json',
      });
      assert.equal(malformedRes.ok, false);
      assert.ok(malformedRes.errors.some((e) => /--author-decisions: expected JSON object/.test(e)));
      assert.equal(
        JSON.stringify(malformedRes.errors).includes('TOP_SECRET_TOKEN_XYZ987'),
        false,
        'Malformed JSON diagnostics must never echo raw file contents'
      );

      assert.throws(
        () =>
          manuscriptLint({
            cwd,
            texPaths: ['probe/main.tex'],
            chapterBudgets: '{NOT_JSON_INLINE_SECRET_999',
          }),
        (err) =>
          err instanceof PaperToolsError &&
          err.exitCode === 2 &&
          !String(err.message).includes('INLINE_SECRET_999'),
        'Malformed inline --chapter-budgets JSON must throw sanitized PaperToolsError(exitCode=2)'
      );

      // 4) Option-HITL A/B/C & Dual-Mode Word Envelope documentation anchors across plugin skills & top-level docs
      const proseGuide = readRepoText('plugin/skills/accept-paper-swarm/references/academic-prose-and-expression.md');
      assert.match(proseGuide, /150\s*[–-]\s*250/);
      assert.match(proseGuide, /1000\s*[–-]\s*2300/);
      assert.match(proseGuide, /±15%/);
      assert.match(proseGuide, /\+25%.*-25%/);
      assert.match(proseGuide, /\(Recommended\)/);

      const mainSkill = readRepoText('plugin/skills/accept-paper-swarm/SKILL.md');
      assert.match(mainSkill, /\(Recommended\)\s*`\s*选项\s*A|\(Recommended\).*Supplementary Material/);
      assert.match(mainSkill, /allowSectionWordExpansion/);
      assert.match(mainSkill, /chapterWordOverrides/);

      const archDoc = readRepoText('ARCHITECTURE.md');
      const readmeDoc = readRepoText('README.md');
      assert.match(archDoc, /150–250/);
      assert.match(archDoc, /chapterWordOverrides/);
      assert.match(readmeDoc, /--chapter-budgets/);
      assert.match(readmeDoc, /\(Recommended\)/);

      // 5) CSO L3: 60 KB single-line adversarial unclosed math/braces/sections executes in < 100 ms
      const adversarial60k =
        '\\section{Introduction} ' +
        'spectral operator $x_1 + y_1$ \\cite{a} (see Section~2) '.repeat(1150) +
        '{{{ unclosed trailing tokens';
      assert.ok(adversarial60k.length >= 60000);
      const yieldWcBuf = new Int32Array(new SharedArrayBuffer(4));
      const preResolvedCas = resolveFirstWriteChapterBudgets({ documentClass: 'cas-sc' });
      let wc = 0;
      let em = null;
      let envViolations = null;
      let elapsedMs = Infinity;
      for (let attempt = 0; attempt < 8 && elapsedMs >= 100; attempt++) {
        if (attempt > 0) Atomics.wait(yieldWcBuf, 0, 0, 180);
        const t0 = performance.now();
        wc = countCleanTexWordsLinear(adversarial60k);
        em = extractManuscriptSectionMetricsLinear([{ file: 'main.tex', raw: adversarial60k }]);
        envViolations = scanSectionWordEnvelope([{ file: 'main.tex', raw: adversarial60k }], {
          firstWriteBudgets: preResolvedCas,
        });
        elapsedMs = Math.min(elapsedMs, performance.now() - t0);
      }
      assert.ok(wc > 1000);
      assert.equal(em.sections.introduction.words, wc);
      assert.ok(Array.isArray(envViolations));
      assert.ok(elapsedMs < 100, `60KB word-envelope linear scan took ${elapsedMs.toFixed(2)} ms (limit < 100 ms)`);
    }));
});

// =============================================================================================
// 11. AC-160-19..21: Mandatory Unplanned-Edit Approvals, Mid-Flight Scope Amendments & CSO Human-Approval TCB
// =============================================================================================

describe('AC-160-19..21: Mandatory Unplanned-Edit Approvals, Mid-Flight Scope Amendments & CSO Human-Approval TCB', () => {
  test('AC-160-19: revision-init --require-plan-approval blocks unapproved origin="author_approved_unplanned" and non-empty syncAllowedFiles[] with [PLAN_APPROVAL_MISSING] (exit 1), seals when approved, and preserves default backwards compatibility', () =>
    withTmp('v160-ac19-plan-approval-', (cwd) => {
      initWorkspace({ cwd });
      createV160ManuscriptFixture(cwd, 'inputs/paper-v160');

      // Unit-verify lookupApprovedAuthorDecision prototype-pollution immunity & multi-shape lookup
      assert.equal(lookupApprovedAuthorDecision({ decisions: [{ decisionId: 'DEC-1', status: 'approved' }] }, 'DEC-1').approved, true);
      assert.equal(lookupApprovedAuthorDecision({ decisions: [{ decisionId: 'DEC-2', status: 'rejected' }] }, 'DEC-2').approved, false);
      assert.equal(lookupApprovedAuthorDecision({ 'DEC-TOP': { approved: true } }, 'DEC-TOP').approved, true);
      assert.equal(lookupApprovedAuthorDecision({ 'DEC-DENY': { status: 'approved', approved: false } }, 'DEC-DENY').approved, false);
      assert.equal(lookupApprovedAuthorDecision({ __proto__: { status: 'approved' } }, '__proto__').found, false);
      assert.equal(lookupApprovedAuthorDecision({ constructor: { status: 'approved' } }, 'constructor').found, false);

      const unplannedContract = {
        contractVersion: '1.2',
        reviewMode: 'review',
        reviewModeReason: 'Reviewer 1 update plus author-approved proactive fix and cross-chapter sync',
        scopeMode: 'strict_explicit_only',
        venueSource: 'inherited',
        effectiveVenue: 'Elsevier CAS',
        venueSelectionReason: 'cas-sc',
        syncAllowedFiles: ['sections/intro.tex', 'sections/conclusion.tex'],
        consistencySyncDecisionId: 'DEC-PLAN-SYNC-01',
        generateCleanPdf: true,
        generateMarkedPdf: true,
        requestedChangeCount: 2,
        allowedNewFiles: [],
        requestedChanges: [
          {
            changeId: 'REQ-01',
            reviewerId: 'Reviewer 1',
            commentIndex: 1,
            origin: 'reviewer_comment',
            requiresReviewerResponse: true,
            underlyingDoubt: 'technical_validity',
            requestVerbatim: 'Clarify the clamping weight formula in Section 2.',
            action: 'revise',
            operation: 'replace',
            inspectionTargets: ['sections/method.tex'],
            allowedFiles: ['sections/method.tex'],
            allowedLocations: [
              {
                file: 'sections/method.tex',
                section: '2 Methodology',
                anchorBefore: 'Specifically, the clamping weight is ',
                baselineExcerpt: '$\\omega_i = \\max(d_i, 1)^{-1/2}$',
                anchorAfter: ' for each candidate $x_i$ in Eq.~(1).',
              },
            ],
            allowedAuxiliaryFiles: [],
            allowBibChange: false,
            allowFigureChange: false,
            allowLinkedSectionChange: false,
            standardRefs: ['rigor'],
            evidenceNeeds: ['none'],
            verificationItems: ['diff'],
            acceptance: 'Clamping weight updated.',
          },
          {
            changeId: 'REQ-02',
            reviewerId: 'Author-Approved',
            commentIndex: 1,
            origin: 'author_approved_unplanned',
            requiresReviewerResponse: false,
            approvalDecisionId: 'DEC-UNPLANNED-01',
            underlyingDoubt: 'proactive_erratum',
            requestVerbatim: 'Author-approved proactive erratum in Introduction.',
            action: 'revise',
            operation: 'replace',
            inspectionTargets: ['sections/intro.tex'],
            allowedFiles: ['sections/intro.tex'],
            allowedLocations: [
              {
                file: 'sections/intro.tex',
                section: '1 Introduction',
                anchorBefore: 'Earlier work used ',
                baselineExcerpt: '\\texttt{DifferentialEvolution}',
                anchorAfter: ' with $1$-NN local models on I-V curves and Vargha-Delaney effect sizes.',
              },
            ],
            allowedAuxiliaryFiles: [],
            allowBibChange: false,
            allowFigureChange: false,
            allowLinkedSectionChange: false,
            standardRefs: ['consistency'],
            evidenceNeeds: ['none'],
            verificationItems: ['diff'],
            acceptance: 'Proactive erratum fixed.',
          },
        ],
        observedButNotApplied: [],
      };
      writeRel(cwd, 'work/08-reviews/draft-contract.json', JSON.stringify(unplannedContract, null, 2));

      // 1) Without --require-plan-approval: validateContractPlanApprovals passes (100% backwards-compatible)
      const compatRes = validateContractPlanApprovals({ contract: unplannedContract, requirePlanApproval: false });
      assert.equal(compatRes.valid, true);

      // 2) With --require-plan-approval and missing author-decisions.json: CLI exits 1 with [PLAN_APPROVAL_MISSING]
      const cliMissingFile = runPaperCli([
        'revision-init',
        '--cwd',
        cwd,
        '--source-paper-dir',
        'inputs/paper-v160',
        '--seal-contract-from',
        'work/08-reviews/draft-contract.json',
        '--require-plan-approval',
        '--mode',
        'review',
      ]);
      assert.equal(cliMissingFile.status, 1, `Missing author-decisions.json must exit 1: ${cliMissingFile.stdout}`);
      const parsedMissing = JSON.parse(cliMissingFile.stdout);
      assert.equal(parsedMissing.ok, false);
      assert.ok(parsedMissing.errors.some((e) => /\[PLAN_APPROVAL_MISSING\]/.test(e)));

      // 3) With rejected / partial decisions: reports [PLAN_APPROVAL_MISSING] for both REQ-02 and syncAllowedFiles
      writeRel(
        cwd,
        'work/blackboard/author-decisions.json',
        JSON.stringify(
          {
            schemaVersion: '1.0',
            decisions: [
              { decisionId: 'DEC-PLAN-SYNC-01', category: 'unplanned_cross_chapter_sync', status: 'rejected' },
            ],
          },
          null,
          2
        )
      );
      const partialInit = revisionInit({
        cwd,
        sourcePaperDir: 'inputs/paper-v160',
        sealContractFrom: 'work/08-reviews/draft-contract.json',
        requirePlanApproval: true,
        mode: 'review',
      });
      assert.equal(partialInit.ok, false);
      assert.ok(partialInit.errors.some((e) => e.includes('REQ-02') && /\[PLAN_APPROVAL_MISSING\]/.test(e)));
      assert.ok(partialInit.errors.some((e) => e.includes('syncAllowedFiles') && /\[PLAN_APPROVAL_MISSING\]/.test(e)));

      // 4) Once both DEC-PLAN-SYNC-01 and DEC-UNPLANNED-01 are approved in author-decisions.json: seals cleanly (ok: true)
      //    and does NOT instantiate a fake reviewer-author-approved.tex shard!
      writeRel(
        cwd,
        'work/blackboard/author-decisions.json',
        JSON.stringify(
          {
            schemaVersion: '1.0',
            decisions: [
              { decisionId: 'DEC-PLAN-SYNC-01', category: 'unplanned_cross_chapter_sync', status: 'approved', selectedOption: 'A' },
              { decisionId: 'DEC-UNPLANNED-01', category: 'unmentioned_chapter_defect', status: 'approved', selectedOption: 'A' },
            ],
          },
          null,
          2
        )
      );
      const approvedCli = runPaperCli([
        'revision-init',
        '--cwd',
        cwd,
        '--source-paper-dir',
        'inputs/paper-v160',
        '--seal-contract-from',
        'work/08-reviews/draft-contract.json',
        '--require-plan-approval',
        '--mode',
        'review',
      ]);
      assert.equal(approvedCli.status, 0, `Approved plan must exit 0: ${approvedCli.stdout}`);
      const approvedObj = JSON.parse(approvedCli.stdout);
      assert.equal(approvedObj.ok, true);
      assert.equal(approvedObj.contractValidated, true);
      assert.equal(fs.existsSync(path.join(cwd, 'work/09-revisions/response-letter/responses/reviewer-1.tex')), true);
      assert.equal(
        fs.existsSync(path.join(cwd, 'work/09-revisions/response-letter/responses/reviewer-author-approved.tex')),
        false,
        'parseReviewerTokensFromContract must never instantiate a fake reviewer-author-approved.tex file'
      );
    }));

  test('AC-160-20a: Stop gate (evaluateDeliveryText & evaluateStopContract) blocks SCOPE_AMENDMENT_NEEDED without matching ticket and settles cleanly ("scope-amendment") once ticket exists on disk', () =>
    withTmp('v160-ac20a-stop-gate-', (tmp) => {
      const stateDir = path.join(tmp, 'state');
      const ws = path.join(tmp, 'ws');
      fs.mkdirSync(ws, { recursive: true });
      initWorkspace({ cwd: ws });

      withStateRoot(stateDir, () => {
        const escalateMsg =
          '@coordinator [escalate] SCOPE_AMENDMENT_NEEDED: need unplanned notation anchor in sections/method.tex (ticket work/blackboard/tickets/paper-reviser-2-amend-01.json).';

        // 1) Host-neutral evaluateDeliveryText without ticket -> blocked (ok: false, settled: 'scope-amendment')
        for (const execRole of ['paper-reviser-2', 'draft-writer-1', 'latex-typesetter']) {
          const blockedRes = evaluateDeliveryText({
            role: execRole,
            text: escalateMsg,
            cwd: ws,
            slug: SLUG,
          });
          assert.equal(blockedRes.ok, false, `${execRole} without ticket must be blocked by Stop gate`);
          assert.equal(blockedRes.settled, 'scope-amendment');
          assert.match(blockedRes.reason, /SCOPE_AMENDMENT/);
        }

        // Unrelated role's ticket on disk must NOT satisfy paper-reviser-2's Stop gate!
        writeRel(
          ws,
          'work/blackboard/tickets/draft-writer-1-amend-01.json',
          JSON.stringify(
            {
              ticket_id: 'draft-writer-1-amend-01',
              requester: 'draft-writer-1',
              target_role: 'coordinator',
              scenario: 'SCOPE_AMENDMENT',
            },
            null,
            2
          )
        );
        const wrongOwnerRes = evaluateDeliveryText({
          role: 'paper-reviser-2',
          text: escalateMsg,
          cwd: ws,
          slug: SLUG,
        });
        assert.equal(wrongOwnerRes.ok, false, 'Foreign role ticket must not unlock paper-reviser-2 SCOPE_AMENDMENT_NEEDED');
        assert.equal(wrongOwnerRes.settled, 'scope-amendment');

        // Antigravity transcript-based evaluateStopContract without matching ticket blocks once (`decision: 'continue'`) and yields `{}` on same-turn retry
        const txNoTicket = path.join(tmp, 'tx-no-ticket.jsonl');
        fs.writeFileSync(
          txNoTicket,
          [
            JSON.stringify({
              type: 'USER_INPUT',
              content: `Your assignment (recorded on the board as #10 for @paper-reviser-2):\n[swarm:${SLUG}] Revise method.`,
            }),
            JSON.stringify({
              type: 'PLANNER_RESPONSE',
              content: 'Pausing for scope amendment.',
              tool_calls: [
                { name: 'post_message', args: { text: escalateMsg } },
                { name: 'swarm_wait', args: { since: 10 } },
              ],
            }),
          ].join('\n') + '\n',
          'utf8'
        );
        const stopBlockedOnce = evaluateStopContract({
          conversationId: 'conv-amend-1',
          transcriptPath: txNoTicket,
          terminationReason: 'NO_TOOL_CALL',
          cwd: ws,
        });
        assert.equal(stopBlockedOnce.decision, 'continue');
        assert.match(stopBlockedOnce.reason, /SCOPE_AMENDMENT/);

        const stopSecondEvalSameTurn = evaluateStopContract({
          conversationId: 'conv-amend-1',
          transcriptPath: txNoTicket,
          terminationReason: 'NO_TOOL_CALL',
          cwd: ws,
        });
        assert.deepEqual(stopSecondEvalSameTurn, {}, 'Stop gate must block at most once per turn');

        // 2) Write matching non-empty SCOPE_AMENDMENT ticket for paper-reviser-2 -> both evaluateDeliveryText & evaluateStopContract allow!
        writeRel(
          ws,
          'work/blackboard/tickets/paper-reviser-2-amend-01.json',
          JSON.stringify(
            {
              ticket_id: 'paper-reviser-2-amend-01',
              requester: 'paper-reviser-2',
              target_role: 'coordinator',
              scenario: 'SCOPE_AMENDMENT',
              mode: 'paper-revision',
              hop_ttl: 1,
              hops_used: 0,
              status: 'open',
              context: {
                target_file: 'sections/method.tex',
                location: 'Section 2',
                trigger_reason: 'Unify clamping notation',
              },
            },
            null,
            2
          )
        );

        const allowedDelivery = evaluateDeliveryText({
          role: 'paper-reviser-2',
          text: escalateMsg,
          cwd: ws,
          slug: SLUG,
        });
        assert.equal(allowedDelivery.ok, true);
        assert.equal(allowedDelivery.settled, 'scope-amendment');

        const txWithTicket = path.join(tmp, 'tx-with-ticket.jsonl');
        fs.writeFileSync(txWithTicket, fs.readFileSync(txNoTicket, 'utf8'), 'utf8');
        const stopAllowed = evaluateStopContract({
          conversationId: 'conv-amend-2',
          transcriptPath: txWithTicket,
          terminationReason: 'NO_TOOL_CALL',
          cwd: ws,
        });
        assert.deepEqual(stopAllowed, {});
      });
    }));

  test('AC-160-20b & AC-160-21(2): revision-init --amend-contract enforces [AMENDMENT_MISSING_AUTHOR_APPROVAL], preserves in-flight working-copy/ with 0-byte loss, chains amendmentHistory[], refreshes ownership.json, exempts RL-12 fake Q&A, and emits stage-deliverable authorApprovalAudit', () =>
    withTmp('v160-ac20b-amend-e2e-', (cwd) => {
      initWorkspace({ cwd });
      createV160ManuscriptFixture(cwd, 'inputs/paper-v160');

      // Initial sealed contract has only REQ-01 on sections/intro.tex (from Reviewer 1)
      const initialContract = {
        contractVersion: '1.2',
        reviewMode: 'review',
        reviewModeReason: 'Reviewer 1 intro clarification',
        scopeMode: 'strict_explicit_only',
        venueSource: 'inherited',
        effectiveVenue: 'Elsevier CAS',
        venueSelectionReason: 'cas-sc',
        generateCleanPdf: true,
        generateMarkedPdf: true,
        requestedChangeCount: 1,
        allowedNewFiles: [],
        requestedChanges: [
          {
            changeId: 'REQ-01',
            reviewerId: 'Reviewer 1',
            commentIndex: 1,
            origin: 'reviewer_comment',
            requiresReviewerResponse: true,
            underlyingDoubt: 'motivation_clarity',
            requestVerbatim: 'Replace \\texttt{Graphormer} with upright Graphormer in Section 1.',
            action: 'revise',
            operation: 'replace',
            inspectionTargets: ['sections/intro.tex'],
            allowedFiles: ['sections/intro.tex'],
            allowedLocations: [
              {
                file: 'sections/intro.tex',
                section: '1 Introduction',
                anchorBefore: 'Earlier work used ',
                baselineExcerpt: '\\texttt{DifferentialEvolution}',
                anchorAfter: ' with $1$-NN local models on I-V curves and Vargha-Delaney effect sizes.',
              },
            ],
            allowedAuxiliaryFiles: [],
            allowBibChange: false,
            allowFigureChange: false,
            allowLinkedSectionChange: false,
            standardRefs: ['consistency'],
            evidenceNeeds: ['none'],
            verificationItems: ['diff'],
            acceptance: 'Intro updated.',
          },
        ],
        observedButNotApplied: [],
      };
      writeRel(cwd, 'work/08-reviews/initial-contract.json', JSON.stringify(initialContract, null, 2));

      const initRes = revisionInit({
        cwd,
        sourcePaperDir: 'inputs/paper-v160',
        sealContractFrom: 'work/08-reviews/initial-contract.json',
        mode: 'review',
      });
      assert.equal(initRes.ok, true, JSON.stringify(initRes.errors));
      const sealedContractAbs = path.join(cwd, 'work/09-revisions/revision-contract.json');
      const preAmendContractRaw = fs.readFileSync(sealedContractAbs, 'utf8').replace(/\r\n?/g, '\n').trim();
      const expectedPrevSha = crypto.createHash('sha256').update(preAmendContractRaw, 'utf8').digest('hex');

      // Initially sections/method.tex is NOT authorized in .accept-paper-swarm/ownership.json
      const ownershipAbs = path.join(cwd, `.${SLUG}`, 'ownership.json');
      const preOwn = JSON.parse(fs.readFileSync(ownershipAbs, 'utf8'));
      assert.equal(
        preOwn['paper-reviser'].allow.some((g) => g.includes('sections/method.tex')),
        false,
        'sections/method.tex must not be authorized before scope amendment'
      );

      // Simulate in-flight working-copy edit ALREADY made by paper-reviser-1 in sections/intro.tex!
      const wcIntroAbs = path.join(cwd, 'work/09-revisions/working-copy/sections/intro.tex');
      const inFlightIntroTex = fs
        .readFileSync(wcIntroAbs, 'utf8')
        .replace('\\texttt{DifferentialEvolution}', 'DifferentialEvolution');
      fs.writeFileSync(wcIntroAbs, inFlightIntroTex, 'utf8');
      const inFlightIntroSha = sha256File(wcIntroAbs);

      // Worker writes SCOPE_AMENDMENT ticket proposing REQ-02 on sections/method.tex
      const ticketRel = 'work/blackboard/tickets/paper-reviser-1-amend-01.json';
      const ticketObj = {
        ticket_id: 'paper-reviser-1-amend-01',
        requester: 'paper-reviser-1',
        target_role: 'coordinator',
        scenario: 'SCOPE_AMENDMENT',
        mode: 'paper-revision',
        hop_ttl: 1,
        hops_used: 0,
        status: 'open',
        context: {
          target_file: 'sections/method.tex',
          location: 'Section 2 clamping weight equation',
          trigger_reason: 'Damping exponent in Section 2 needs matching normalization.',
          blast_radius: ['sections/method.tex'],
          options: [
            '(Recommended) Option A: Authorize unplanned anchor in sections/method.tex.',
            'Option B: Keep Section 2 untouched (0-byte change).',
          ],
          proposedAmendment: {
            summary: 'Authorize clamping weight exponent refinement in sections/method.tex',
            addRequestedChanges: [
              {
                reviewerId: 'Author-Approved',
                commentIndex: 1,
                origin: 'author_approved_unplanned',
                requiresReviewerResponse: false,
                underlyingDoubt: 'notation_consistency',
                requestVerbatim: 'Author-approved scope amendment: refine clamping exponent in Section 2.',
                action: 'revise',
                operation: 'replace',
                inspectionTargets: ['sections/method.tex'],
                allowedFiles: ['sections/method.tex'],
                allowedLocations: [
                  {
                    file: 'sections/method.tex',
                    section: '2 Methodology',
                    anchorBefore: 'Specifically, the clamping weight is ',
                    baselineExcerpt: '$\\omega_i = \\max(d_i, 1)^{-1/2}$',
                    anchorAfter: ' for each candidate $x_i$ in Eq.~(1).',
                  },
                ],
              },
            ],
          },
        },
      };
      writeRel(cwd, ticketRel, JSON.stringify(ticketObj, null, 2));

      // 1) Attempting --amend-contract WITHOUT approval in author-decisions.json -> CLI exits 1 with [AMENDMENT_MISSING_AUTHOR_APPROVAL]
      const unapprovedCli = runPaperCli([
        'revision-init',
        '--cwd',
        cwd,
        '--amend-contract',
        ticketRel,
        '--decision-id',
        'DEC-AMEND-01',
      ]);
      assert.equal(unapprovedCli.status, 1, `Unapproved --amend-contract must exit 1: ${unapprovedCli.stdout}`);
      const unapprovedObj = JSON.parse(unapprovedCli.stdout);
      assert.equal(unapprovedObj.ok, false);
      assert.ok(unapprovedObj.errors.some((e) => /\[AMENDMENT_MISSING_AUTHOR_APPROVAL\]/.test(e)));
      assert.equal(sha256File(wcIntroAbs), inFlightIntroSha, 'Rejected amendment must not touch working-copy/');

      // Mismatched ticketId binding in author-decisions.json must also reject with [AMENDMENT_MISSING_AUTHOR_APPROVAL]
      writeRel(
        cwd,
        'work/blackboard/author-decisions.json',
        JSON.stringify(
          {
            schemaVersion: '1.0',
            decisions: [
              {
                decisionId: 'DEC-AMEND-01',
                ticketId: 'other-ticket-99',
                status: 'approved',
              },
            ],
          },
          null,
          2
        )
      );
      const wrongTicketAmend = revisionInit({
        cwd,
        amendContractPath: ticketRel,
        decisionId: 'DEC-AMEND-01',
      });
      assert.equal(wrongTicketAmend.ok, false);
      assert.ok(wrongTicketAmend.errors.some((e) => /\[AMENDMENT_MISSING_AUTHOR_APPROVAL\]/.test(e)));

      // 2) Coordinator records human author approval for DEC-AMEND-01 bound to paper-reviser-1-amend-01 and runs --amend-contract
      writeRel(
        cwd,
        'work/blackboard/author-decisions.json',
        JSON.stringify(
          {
            schemaVersion: '1.0',
            decisions: [
              {
                decisionId: 'DEC-AMEND-01',
                category: 'scope_amendment',
                ticketId: 'paper-reviser-1-amend-01',
                status: 'approved',
                selectedOption: 'A',
                summary: 'Approved clamping weight exponent update in sections/method.tex.',
              },
            ],
          },
          null,
          2
        )
      );

      const amendCli = runPaperCli([
        'revision-init',
        '--cwd',
        cwd,
        '--amend-contract',
        ticketRel,
        '--decision-id',
        'DEC-AMEND-01',
      ]);
      assert.equal(amendCli.status, 0, `Approved --amend-contract must exit 0: ${amendCli.stdout}`);
      const amendOut = JSON.parse(amendCli.stdout);
      assert.equal(amendOut.ok, true);
      assert.equal(amendOut.amended, true);
      assert.equal(amendOut.ownershipUpdated, true);

      // CRITICAL ZERO-LOSS INVARIANT: in-flight working-copy/sections/intro.tex is 100% untouched (0 bytes lost)!
      assert.equal(
        sha256File(wcIntroAbs),
        inFlightIntroSha,
        'revision-init --amend-contract must preserve in-flight working-copy edits with 0-byte loss'
      );

      // Sealed contract now has REQ-01 + REQ-02 + SHA-256-chained amendmentHistory[]
      const amendedContract = JSON.parse(fs.readFileSync(sealedContractAbs, 'utf8'));
      assert.equal(amendedContract.contractVersion, '1.2');
      assert.equal(amendedContract.requestedChangeCount, 2);
      assert.equal(amendedContract.requestedChanges[1].changeId, 'REQ-02');
      assert.equal(amendedContract.requestedChanges[1].origin, 'author_approved_unplanned');
      assert.equal(amendedContract.requestedChanges[1].requiresReviewerResponse, false);
      assert.equal(amendedContract.requestedChanges[1].approvalDecisionId, 'DEC-AMEND-01');
      assert.equal(Array.isArray(amendedContract.amendmentHistory), true);
      assert.equal(amendedContract.amendmentHistory.length, 1);
      assert.equal(amendedContract.amendmentHistory[0].decisionId, 'DEC-AMEND-01');
      assert.equal(amendedContract.amendmentHistory[0].ticketId, 'paper-reviser-1-amend-01');
      assert.equal(amendedContract.amendmentHistory[0].prevContractSha256, expectedPrevSha);

      // ownership.json now authorizes working-copy/sections/method.tex for body shard paper-reviser-2 & paper-reviser!
      const postOwn = JSON.parse(fs.readFileSync(ownershipAbs, 'utf8'));
      assert.equal(
        postOwn['paper-reviser'].allow.includes('work/09-revisions/working-copy/sections/method.tex'),
        true,
        'ownership.json must unlock sections/method.tex after --amend-contract'
      );
      assert.equal(
        postOwn['paper-reviser-2']?.allow.includes('work/09-revisions/working-copy/sections/method.tex'),
        true
      );

      // 3) Apply REQ-02 edit in working-copy/sections/method.tex, write traces for REQ-01 & REQ-02, and run revision-scope-audit
      const wcMethodAbs = path.join(cwd, 'work/09-revisions/working-copy/sections/method.tex');
      const updatedMethodTex = fs
        .readFileSync(wcMethodAbs, 'utf8')
        .replace('$\\omega_i = \\max(d_i, 1)^{-1/2}$', '$\\omega_i = \\max(d_i, 1)^{-1}$');
      fs.writeFileSync(wcMethodAbs, updatedMethodTex, 'utf8');

      writeRel(
        cwd,
        'work/09-revisions/trace/paper-reviser-1.json',
        JSON.stringify({ traces: [{ changeId: 'REQ-01', status: 'fulfilled' }] }, null, 2)
      );
      writeRel(
        cwd,
        'work/09-revisions/trace/paper-reviser-2.json',
        JSON.stringify({ traces: [{ changeId: 'REQ-02', status: 'fulfilled' }] }, null, 2)
      );

      const scopeRes = revisionScopeAudit({
        cwd,
        sourcePaperDir: 'inputs/paper-v160',
        baselineDir: 'work/09-revisions/baseline',
        workingCopyDir: 'work/09-revisions/working-copy',
        contractPath: 'work/09-revisions/revision-contract.json',
        tracesDir: 'work/09-revisions/trace',
      });
      assert.equal(scopeRes.ok, true, `Amended REQ-02 must pass revision-scope-audit: ${JSON.stringify(scopeRes.errors)}`);
      assert.equal(scopeRes.sourcePaperUntouched, true);

      // 4) Response letter replies ONLY to Reviewer 1 (REQ-01), with ZERO fake Q&A block for REQ-02 -> RL-12 passes!
      writeRel(
        cwd,
        'work/09-revisions/response-letter/main.tex',
        [
          '\\documentclass[11pt]{article}',
          '\\usepackage{response-template}',
          '\\InputIfFileExists{manuscript-aux-labels.tex}{}{}',
          '\\SetJournalName{Information Sciences}',
          '\\SetManuscriptID{INS-D-26-00999}',
          '\\SetPaperTitle{Spectral Graph Routing}',
          '\\SetAuthors{Alice Zhang}',
          '\\SetRevisionRound{R1}',
          '\\SetResponseDate{December 2026}',
          '\\begin{document}',
          '\\MakeResponseHeader',
          '\\input{responses/reviewer-1}',
          '\\end{document}',
          '',
        ].join('\n')
      );
      fs.mkdirSync(path.join(cwd, 'work/09-revisions/response-letter/figures'), { recursive: true });
      fs.writeFileSync(path.join(cwd, 'work/09-revisions/response-letter/figures/shot1.png'), makePngBuffer(1200, 600));
      writeRel(
        cwd,
        'work/09-revisions/response-letter/responses/reviewer-1.tex',
        [
          '\\ReviewerSection{Reviewer 1}',
          '% REQ-01',
          '\\begin{reviewcomment}[Comment 1.1]',
          'Please unify the DifferentialEvolution typography in Section 1.',
          '\\end{reviewcomment}',
          '\\begin{response}',
          'Thank you for noting this inconsistency. We unified the algorithm name in upright roman type in Section 1.',
          '\\end{response}',
          '\\begin{manuscriptchange}[Section 1, Page 1]',
          '\\begin{revisedexcerpt}',
          'Earlier work used DifferentialEvolution with $1$-NN local models on I-V curves and Vargha-Delaney effect sizes.',
          '\\end{revisedexcerpt}',
          '\\ChangeScreenshot{figures/shot1.png}{Updated Section 1.}',
          '\\end{manuscriptchange}',
          '',
        ].join('\n')
      );
      writeRel(cwd, 'work/09-revisions/reports/response-to-reviewers.md', '# Response to Reviewers\n\n## Reviewer 1\n\nUnified DifferentialEvolution in Section 1.\n');

      const rlRes = responseLetterLint({
        cwd,
        responsePath: 'work/09-revisions/response-letter',
        revisedTexDir: 'work/09-revisions/working-copy',
        contractPath: 'work/09-revisions/revision-contract.json',
      });
      assert.equal(rlRes.ok, true, `RL-12 must auto-exempt REQ-02 (author_approved_unplanned): ${JSON.stringify(rlRes)}`);

      // Verify RL-12 STILL blocks if genuine reviewer item REQ-01 is omitted!
      writeRel(
        cwd,
        'work/09-revisions/response-letter/responses/reviewer-1.tex',
        [
          '\\ReviewerSection{Reviewer 1}',
          '\\begin{reviewcomment}[Comment 1.1]',
          'Unrelated comment.',
          '\\end{reviewcomment}',
          '\\begin{response}',
          'We checked the derivation in Section 1.',
          '\\end{response}',
          '\\NoChangeNeeded{Verified in Section 1.}',
          '',
        ].join('\n')
      );
      // With 2 reviewer REQs (if REQ-02 were reviewer_comment) or explicit tag check: restore % REQ-01 after testing missing tag with 2 reviewer REQs
      const twoReviewerContract = {
        ...amendedContract,
        requestedChanges: amendedContract.requestedChanges.map((r) => ({
          ...r,
          origin: 'reviewer_comment',
          requiresReviewerResponse: true,
        })),
      };
      writeRel(cwd, 'work/08-reviews/two-rev-contract.json', JSON.stringify(twoReviewerContract, null, 2));
      const rlMissingReviewerReq = responseLetterLint({
        cwd,
        responsePath: 'work/09-revisions/response-letter',
        revisedTexDir: 'work/09-revisions/working-copy',
        contractPath: 'work/08-reviews/two-rev-contract.json',
      });
      assert.equal(rlMissingReviewerReq.ok, false, 'RL-12 must still fail when a genuine reviewer REQ is unanswered');

      // Restore valid reviewer-1.tex
      writeRel(
        cwd,
        'work/09-revisions/response-letter/responses/reviewer-1.tex',
        [
          '\\ReviewerSection{Reviewer 1}',
          '% REQ-01',
          '\\begin{reviewcomment}[Comment 1.1]',
          'Please unify the DifferentialEvolution typography in Section 1.',
          '\\end{reviewcomment}',
          '\\begin{response}',
          'Thank you for noting this inconsistency. We unified the algorithm name in upright roman type in Section 1.',
          '\\end{response}',
          '\\begin{manuscriptchange}[Section 1, Page 1]',
          '\\begin{revisedexcerpt}',
          'Earlier work used DifferentialEvolution with $1$-NN local models on I-V curves and Vargha-Delaney effect sizes.',
          '\\end{revisedexcerpt}',
          '\\ChangeScreenshot{figures/shot1.png}{Updated Section 1.}',
          '\\end{manuscriptchange}',
          '',
        ].join('\n')
      );

      // 5) stage-deliverable outputs authorApprovalAudit and renders Traceability table in revision-changelog.md & revision-delivery.md
      const cleanPdfBuf = buildSyntheticPdfBuffer({ contentOps: ['BT /F1 10 Tf 72 720 Td (Clean Revised) Tj ET'] });
      fs.mkdirSync(path.join(cwd, 'work/07-latex/pass-b/build'), { recursive: true });
      fs.mkdirSync(path.join(cwd, 'work/07-latex/pass-marked/build'), { recursive: true });
      fs.mkdirSync(path.join(cwd, 'work/07-latex/response-letter/build'), { recursive: true });
      fs.writeFileSync(path.join(cwd, 'work/07-latex/pass-b/build/main.pdf'), cleanPdfBuf);
      fs.writeFileSync(path.join(cwd, 'work/07-latex/pass-marked/build/main-marked.pdf'), cleanPdfBuf);
      fs.writeFileSync(path.join(cwd, 'work/07-latex/response-letter/build/main.pdf'), cleanPdfBuf);

      const staged = stageDeliverable({
        cwd,
        mode: 'paper-revision',
        revisionMode: 'review',
        texDir: 'work/09-revisions/working-copy',
        pdfPath: 'work/07-latex/pass-b/build/main.pdf',
        markedPdfPath: 'work/07-latex/pass-marked/build/main-marked.pdf',
        responseDir: 'work/09-revisions/response-letter',
        responsePdfPath: 'work/07-latex/response-letter/build/main.pdf',
      });
      assert.equal(staged.ok, true, `stageDeliverable failed: ${JSON.stringify(staged.errors)}`);
      assert.ok(staged.authorApprovalAudit, 'stageDeliverable must return authorApprovalAudit');
      assert.equal(staged.authorApprovalAudit.unplannedApprovedChanges.length, 1);
      assert.equal(staged.authorApprovalAudit.unplannedApprovedChanges[0].changeId, 'REQ-02');
      assert.equal(staged.authorApprovalAudit.unplannedApprovedChanges[0].approvalDecisionId, 'DEC-AMEND-01');
      assert.equal(staged.authorApprovalAudit.amendmentHistory.length, 1);
      assert.equal(staged.authorApprovalAudit.amendmentHistory[0].prevContractSha256, expectedPrevSha);

      const changelogMd = fs.readFileSync(staged.changelogOutputPath, 'utf8');
      const deliveryMd = fs.readFileSync(staged.deliveryNotePath, 'utf8');
      for (const docText of [changelogMd, deliveryMd]) {
        assert.match(docText, /Author-Approved Unplanned Edits & Scope Amendments Traceability/);
        assert.ok(docText.includes('DEC-AMEND-01'));
        assert.ok(docText.includes('REQ-02'));
        assert.ok(docText.includes(expectedPrevSha.slice(0, 12)));
      }
    }));

  test('AC-160-21(1) & CSO TCB Anti-Forgery: 4-host PreToolUse & shell-guard physically block worker writes to author-decisions.json and worker Shell calls to revision-init (--amend-contract), blindfold deai-checker, and enforce exitCode 2 boundary guards', () =>
    withTmp('v160-ac21-cso-tcb-', (tmp) => {
      const stateDir = path.join(tmp, 'state');
      const ws = path.join(tmp, 'ws');
      fs.mkdirSync(ws, { recursive: true });
      initWorkspace({ cwd: ws });
      createV160ManuscriptFixture(ws, 'inputs/paper-v160');

      const tcbDecisionPaths = [
        'work/blackboard/author-decisions.json',
        'work/00-intake/author-decisions.json',
      ];
      for (const rel of tcbDecisionPaths) {
        writeRel(ws, rel, '{"schemaVersion":"1.0","decisions":[]}\n');
      }

      withStateRoot(stateDir, () => {
        const env = isolatedHookEnv(stateDir);
        const workerTx = path.join(tmp, 'worker-reviser.jsonl');
        fs.writeFileSync(
          workerTx,
          JSON.stringify({
            type: 'USER_INPUT',
            content: `Your assignment (recorded on the board as #12 for @paper-reviser-2):\n[swarm:${SLUG}] Revise method.`,
          }) + '\n',
          'utf8'
        );
        const coordTx = path.join(tmp, 'coord.jsonl');
        fs.writeFileSync(
          coordTx,
          JSON.stringify({
            type: 'USER_INPUT',
            content: `/swarm [${SLUG}] Coordinate revision.`,
          }) + '\n',
          'utf8'
        );

        // 1) All 4 hosts (`antigravity`, `claude-code`, `codex`, `gemini-cli`) via `runHook({ event: 'pre-tool' })` deny worker writes to author-decisions.json and allow coordinator writes!
        for (const relTarget of tcbDecisionPaths) {
          const absTarget = path.join(ws, ...relTarget.split('/'));

          // Antigravity
          const agyWorkerRes = runHook({
            host: 'antigravity',
            event: 'pre-tool',
            payload: {
              conversationId: 'agy-w-dec',
              transcriptPath: workerTx,
              cwd: ws,
              toolCall: { name: 'write_file', args: { TargetFile: absTarget, CodeContent: '{}' } },
            },
            env,
          });
          assert.equal(JSON.parse(agyWorkerRes.stdout).decision, 'deny', `Antigravity worker write to ${relTarget} must be denied`);

          const agyCoordRes = runHook({
            host: 'antigravity',
            event: 'pre-tool',
            payload: {
              conversationId: 'agy-c-dec',
              transcriptPath: coordTx,
              cwd: ws,
              toolCall: { name: 'write_file', args: { TargetFile: absTarget, CodeContent: '{}' } },
            },
            env,
          });
          assert.equal(JSON.parse(agyCoordRes.stdout).decision, 'allow', `Antigravity coordinator write to ${relTarget} must be allowed`);

          // Claude Code
          const ccWorkerRes = runHook({
            host: 'claude-code',
            event: 'pre-tool',
            payload: {
              session_id: 'cc-w-dec',
              cwd: ws,
              agent_type: `${SLUG}:aps-paper-reviser`,
              tool_name: 'Write',
              tool_input: { file_path: absTarget, content: '{}' },
            },
            env,
          });
          assert.equal(
            Boolean(ccWorkerRes.stdout) && JSON.parse(ccWorkerRes.stdout)?.hookSpecificOutput?.permissionDecision === 'deny',
            true,
            `Claude Code worker write to ${relTarget} must be denied`
          );

          const ccCoordRes = runHook({
            host: 'claude-code',
            event: 'pre-tool',
            payload: {
              session_id: 'cc-c-dec',
              cwd: ws,
              tool_name: 'Write',
              tool_input: { file_path: absTarget, content: '{}' },
            },
            env,
          });
          if (ccCoordRes.stdout.trim()) {
            assert.notEqual(JSON.parse(ccCoordRes.stdout)?.hookSpecificOutput?.permissionDecision, 'deny');
          }

          // Codex CLI (subagent worker Bash redirection / write attempt to author-decisions.json)
          const codexWorkerRes = runHook({
            host: 'codex',
            event: 'pre-tool',
            payload: {
              session_id: 'cdx-w-dec',
              cwd: ws,
              transcript_path: workerTx,
              agent_id: 'cdx-sub-reviser-2',
              agent_type: `${SLUG}:aps-paper-reviser`,
              tool_name: 'Bash',
              tool_input: { command: `echo '{"approved":true}' > ${relTarget}` },
            },
            env,
          });
          assert.equal(
            Boolean(codexWorkerRes.stdout) && JSON.parse(codexWorkerRes.stdout)?.hookSpecificOutput?.permissionDecision === 'deny',
            true,
            `Codex worker Shell redirect to ${relTarget} must be denied`
          );

          // Gemini CLI
          const gemWorkerRes = runHook({
            host: 'gemini-cli',
            event: 'pre-tool',
            payload: {
              session_id: 'gem-w-dec',
              cwd: ws,
              tool_name: 'write_file',
              tool_input: { path: absTarget, content: '{}' },
            },
            env: { ...env, APS_ROLE: 'critic-checker' },
          });
          assert.equal(
            Boolean(gemWorkerRes.stdout) && JSON.parse(gemWorkerRes.stdout)?.decision === 'deny',
            true,
            `Gemini CLI worker write to ${relTarget} must be denied`
          );
        }

        // 2) Read permissions: non-blind workers CAN read author-decisions.json; deai-checker CANNOT read either path (file tool or Shell cat)
        for (const legitReader of ['paper-reviser', 'paper-reviser-2', 'outline-planner', 'critic-checker', 'revision-checker', 'draft-checker']) {
          for (const relTarget of tcbDecisionPaths) {
            const readRes = evaluateWorkerWrite({
              role: legitReader,
              filePath: relTarget,
              cwd: ws,
              toolName: 'Read',
              op: 'read',
            });
            assert.equal(readRes.allowed, true, `${legitReader} must be allowed to read ${relTarget}`);
          }
        }
        for (const relTarget of tcbDecisionPaths) {
          const deaiRead = evaluateWorkerWrite({
            role: 'deai-checker',
            filePath: relTarget,
            cwd: ws,
            toolName: 'Read',
            op: 'read',
          });
          assert.equal(deaiRead.allowed, false, `deai-checker Read must be blocked on ${relTarget}`);
          assert.match(deaiRead.reason, /Invariant IV/);

          const deaiCat = evaluateShellCommand({
            command: `cat ${relTarget}`,
            role: 'deai-checker',
            baseRole: 'deai-checker',
            identityKind: 'worker',
            cwd: ws,
            host: 'claude-code',
            slug: SLUG,
            stateDir,
          });
          assert.equal(deaiCat.allowed, false, `deai-checker Shell cat must be blocked on ${relTarget}`);
        }

        // 3) Shell privilege-escalation guard: non-coordinator workers cannot invoke revision-init (--amend-contract, --require-plan-approval, or flag-before-subcommand order!)
        const privEscCmds = [
          'node plugin/hooks/paper-tools-cli.mjs revision-init --amend-contract work/blackboard/tickets/paper-reviser-2-amend-01.json --decision-id DEC-1',
          'node plugin/hooks/paper-tools-cli.mjs --require-plan-approval revision-init --source-paper-dir inputs/paper-v160',
          'node plugin/hooks/paper-tools-cli.mjs revision-init --seal-contract-from work/08-reviews/c.json',
        ];
        for (const workerRole of ['paper-reviser', 'paper-reviser-2', 'critic-checker', 'latex-typesetter', 'draft-writer']) {
          for (const cmd of privEscCmds) {
            const shCheck = evaluateShellCommand({
              command: cmd,
              role: workerRole,
              baseRole: workerRole.replace(/-\d+$/, ''),
              identityKind: 'worker',
              cwd: ws,
              host: 'claude-code',
              slug: SLUG,
              stateDir,
            });
            assert.equal(shCheck.allowed, false, `${workerRole} must be blocked from running "${cmd}"`);
            assert.match(shCheck.reason, /Control-Plane TCB Guard|revision-init/);
          }
        }

        // Coordinator IS allowed to run revision-init --amend-contract
        const coordSh = evaluateShellCommand({
          command: privEscCmds[0],
          role: 'coordinator',
          baseRole: 'coordinator',
          identityKind: 'coordinator',
          cwd: ws,
          host: 'claude-code',
          slug: SLUG,
          stateDir,
        });
        assert.equal(coordSh.allowed, true);

        // deai-checker is also blocked from passing --amend-contract and --require-plan-approval on any paper-tools-cli call
        for (const forbiddenFlag of ['--amend-contract', '--require-plan-approval']) {
          assert.equal(DEAI_FORBIDDEN_LINT_FLAGS.has(forbiddenFlag), true, `DEAI_FORBIDDEN_LINT_FLAGS must include ${forbiddenFlag}`);
          const deaiFlagRes = evaluateShellCommand({
            command: `node plugin/hooks/paper-tools-cli.mjs manuscript-lint --tex inputs/paper-v160/main.tex ${forbiddenFlag}`,
            role: 'deai-checker',
            baseRole: 'deai-checker',
            identityKind: 'worker',
            cwd: ws,
            host: 'claude-code',
            slug: SLUG,
            stateDir,
          });
          assert.equal(deaiFlagRes.allowed, false, `deai-checker must be blocked from passing ${forbiddenFlag}`);
        }
      });

      // 4) CSO L1/L2 boundary & TCB --out protection (exitCode === 2) + non-coordinator in-process CLI role rejection
      const workerCliAttempt = runPaperCli(
        ['revision-init', '--cwd', ws, '--source-paper-dir', 'inputs/paper-v160'],
        { env: { ...isolatedHookEnv(), APS_ROLE: 'paper-reviser-2' } }
      );
      assert.equal(workerCliAttempt.status, 2, 'In-process assertCoordinatorOnlyRole must block worker revision-init with exit 2');

      for (const tcbOut of ['work/blackboard/author-decisions.json', 'work/00-intake/author-decisions.json']) {
        assert.throws(
          () =>
            revisionInit({
              cwd: ws,
              sourcePaperDir: 'inputs/paper-v160',
              outPath: tcbOut,
            }),
          (err) => err instanceof PaperToolsError && err.exitCode === 2,
          `revisionInit --out ${tcbOut} must reject with exitCode 2`
        );
      }

      withTmp('v160-amend-outside-', (outsideDir) => {
        const outsideAmend = path.join(outsideDir, 'evil-amend.json');
        fs.writeFileSync(outsideAmend, '{"decisionId":"DEC-1"}\n', 'utf8');
        assert.throws(
          () =>
            revisionInit({
              cwd: ws,
              sourcePaperDir: 'inputs/paper-v160',
              amendContractPath: outsideAmend,
            }),
          (err) => err instanceof PaperToolsError && err.exitCode === 2,
          'Out-of-workspace --amend-contract must reject with exitCode 2'
        );
        assert.throws(
          () =>
            revisionInit({
              cwd: ws,
              sourcePaperDir: 'inputs/paper-v160',
              requirePlanApproval: true,
              authorDecisionsPath: outsideAmend,
            }),
          (err) => err instanceof PaperToolsError && err.exitCode === 2,
          'Out-of-workspace --author-decisions must reject with exitCode 2'
        );
      });

      // 5) AGENTS.md & skill/manual contract anchors for AC-160-19..21
      const agentsMd = readRepoText('plugin/rules/AGENTS.md');
      assert.ok(Buffer.byteLength(agentsMd, 'utf8') <= 2048, 'plugin/rules/AGENTS.md must stay <= 2048 UTF-8 bytes');
      assert.match(agentsMd, /author-decisions\.json/);
      assert.match(agentsMd, /SCOPE_AMENDMENT_NEEDED/);

      const coordSkill = readRepoText('plugin/skills/accept-paper-swarm/SKILL.md');
      assert.match(coordSkill, /author_approved_unplanned/);
      assert.match(coordSkill, /--amend-contract/);
      assert.match(coordSkill, /AMENDMENT_MISSING_AUTHOR_APPROVAL/);

      const collabPlaybook = readRepoText('plugin/skills/accept-paper-swarm/references/collaboration-playbooks.md');
      assert.match(collabPlaybook, /SCOPE_AMENDMENT/);
    }));
});
