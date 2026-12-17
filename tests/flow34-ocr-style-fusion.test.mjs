/**
 * Flow 3 & Flow 4 (`v1.3.0`) High-Fidelity PDF-to-Markdown Sharded Blind Check &
 * Per-Chapter 0–7 Writing Standards Integration, Gate & CSO Security Test Suite.
 *
 * Covers architecture spec §9.1–§9.6 (Test Value Cards 14–18) and all 15 state-matrix cells
 * of `v130-flow34-ocr-shard-and-style-pack`:
 *   - Card 14: `pdf-probe` & `computeBalancedRanges` (pure Node Buffer page count, <=25p vs 26/50/73p
 *     13..25p extract chunks, >10p visual OCR sub-shards, Mode A vs Mode B `verifyShards[]` &
 *     `checkerTasks[]` with strict 1..10 pages/shard & zero cross-PDF mixing, non-%PDF block,
 *     >4MB FlateDecode anti-zip-bomb cap, and `--allow-external-input` read-only guard).
 *   - Card 15: `pdf-render-pages`, `resolveSafeRenderDir` & `readPngDimensions` (Brain `<conv>/scratch/**`
 *     allowlist blocking `.system_generated`, `../`, symlinks/junctions & NTFS ADS; `page_001.png`
 *     normalization + PNG IHDR cache skip; `rendererAvailable: false` fallback; `--md` line spans &
 *     ±5-line cross-shard `prevBoundaryContext` / `nextBoundaryContext`).
 *   - Card 16: `pdf-md-lint` L1–L10 (page anchors, math balance & banned `\(...\)`, garbled chars,
 *     zero-translation CJK-in-EN block, anti-lazy-table-placeholder block, pipe-table geometry,
 *     reference numbering & anti-gluing, `.layout.json` cross-check, per-page SHA-256 dirty-page lock,
 *     `--split-chapters-out`, and `--check-audit-coverage` 100% PASS shard merge).
 *   - Card 17: `style-lint` S1–S6 (`0—7` eight columns + 4-col `std-cross-check.md` + `step-complete.json`
 *     4 substantive checks, `[SLOT]` zero-number/zero-blacklist/bound-condition/separated-example rules,
 *     slot-broken 10-gram & <=35-word example cap, quarantine literal audit & `--mode full|standalone`
 *     zero-collateral check, auto-exemption of Column 7 anti-patterns & code fences vs Columns 0–6 block,
 *     and 3-state `TERM-XX` alignment).
 *   - Card 18: `stage-deliverable` (dual-schema 7-section glossary + `--mode pdf-markdown | writing-standards`
 *     with `--no-exemplars-md`, 100% stripping `process/**` & `audit/**`), `manuscript-lint` `.md`
 *     anti-pattern masking, `lib-swarm-scope.mjs` `process/**` lock, and `stop-gate.mjs` `pdf-reader` &
 *     shard/main `style-builder` contracts.
 *   - CSO & Performance: all 13 CLI subcommands omitting `--cwd` reject `../` with exit 2, destination
 *     symlink/NTFS-junction write-escape exits 2 with 0 write-through, and 60KB single-line ReDoS < 100ms.
 */
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, test } from 'node:test';
import * as zlib from 'node:zlib';

import {
  DEFAULT_OWNERSHIP,
  PRODUCTION_OUTPUT_GLOBS,
  checkSwarmOwnership,
} from '../plugin/hooks/lib-swarm-scope.mjs';
import {
  PaperToolsError,
  SUBCOMMANDS,
  computeBalancedRanges,
  initWorkspace,
  manuscriptLint,
  pdfMdLint,
  pdfProbe,
  pdfRenderPages,
  readPngDimensions,
  resolveSafeRenderDir,
  stageDeliverable,
  styleLint,
} from '../plugin/hooks/paper-tools-cli.mjs';
import { evaluateStopContract } from '../plugin/hooks/stop-gate.mjs';
import {
  PLUGIN_DIR,
  REPO_ROOT,
  SLUG,
  makeTmpDir,
  materialize,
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

function withMockHome(fakeHome, fn) {
  const prevUserProfile = process.env.USERPROFILE;
  const prevHome = process.env.HOME;
  process.env.USERPROFILE = fakeHome;
  process.env.HOME = fakeHome;
  try {
    return fn();
  } finally {
    if (prevUserProfile === undefined) delete process.env.USERPROFILE;
    else process.env.USERPROFILE = prevUserProfile;
    if (prevHome === undefined) delete process.env.HOME;
    else process.env.HOME = prevHome;
  }
}

function escapePdfLiteral(str) {
  return String(str || '')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

/**
 * Synthesizes a valid `%PDF-1.4` binary buffer with `pageTexts.length` leaf `/Type /Page` objects.
 * Supports uncompressed content streams, `FlateDecode` compressed streams, and oversized >4MB
 * `FlateDecode` streams for anti-zip-bomb testing—100% deterministic with zero external tools.
 */
function buildSyntheticPdfBuffer(pageTexts, { flate = false, oversizeFlateBytes = 0, encrypted = false } = {}) {
  const pages = Array.isArray(pageTexts) && pageTexts.length > 0 ? pageTexts : ['Page 1 sample text'];
  const chunks = [Buffer.from('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n', 'binary')];

  // Obj 1: Catalog, Obj 2: Pages root, Obj 3..(2+P): Page leaves, Obj (3+P)..(2+2P): Content streams
  const P = pages.length;
  const pageObjIds = Array.from({ length: P }, (_, i) => 3 + i);
  const contentObjIds = Array.from({ length: P }, (_, i) => 3 + P + i);

  chunks.push(
    Buffer.from(
      `1 0 obj\n<< /Type /Catalog /Pages 2 0 R${encrypted ? ' /Encrypt 999 0 R' : ''} >>\nendobj\n`,
      'latin1'
    )
  );
  chunks.push(
    Buffer.from(
      `2 0 obj\n<< /Type /Pages /Kids [${pageObjIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${P} >>\nendobj\n`,
      'latin1'
    )
  );

  for (let i = 0; i < P; i++) {
    chunks.push(
      Buffer.from(
        `${pageObjIds[i]} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents ${contentObjIds[i]} 0 R >>\nendobj\n`,
        'latin1'
      )
    );
  }

  for (let i = 0; i < P; i++) {
    const lines = String(pages[i] || '').split('\n');
    const ops = ['BT', '/F1 11 Tf', '72 720 Td'];
    for (let li = 0; li < lines.length; li++) {
      if (li > 0) ops.push('0 -14 Td');
      ops.push(`(${escapePdfLiteral(lines[li])}) Tj`);
    }
    ops.push('ET');
    const rawContent = Buffer.from(ops.join('\n'), 'latin1');

    if (oversizeFlateBytes > 0 && i === 0) {
      const bombPayload = Buffer.concat([rawContent, Buffer.alloc(oversizeFlateBytes, 0x20)]);
      const compressed = zlib.deflateSync(bombPayload);
      chunks.push(
        Buffer.from(`${contentObjIds[i]} 0 obj\n<< /Length ${compressed.length} /Filter /FlateDecode >>\nstream\n`, 'latin1'),
        compressed,
        Buffer.from('\nendstream\nendobj\n', 'latin1')
      );
    } else if (flate) {
      const compressed = zlib.deflateSync(rawContent);
      chunks.push(
        Buffer.from(`${contentObjIds[i]} 0 obj\n<< /Length ${compressed.length} /Filter /FlateDecode >>\nstream\n`, 'latin1'),
        compressed,
        Buffer.from('\nendstream\nendobj\n', 'latin1')
      );
    } else {
      chunks.push(
        Buffer.from(`${contentObjIds[i]} 0 obj\n<< /Length ${rawContent.length} >>\nstream\n`, 'latin1'),
        rawContent,
        Buffer.from('\nendstream\nendobj\n', 'latin1')
      );
    }
  }

  if (encrypted) {
    chunks.push(Buffer.from('999 0 obj\n<< /Filter /Standard /V 2 /R 3 >>\nendobj\n', 'latin1'));
  }
  chunks.push(Buffer.from('trailer\n<< /Root 1 0 R >>\n%%EOF\n', 'latin1'));
  return Buffer.concat(chunks);
}

function writePdfRel(root, rel, pageTexts, opts = {}) {
  const full = path.join(root, ...rel.split('/'));
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, buildSyntheticPdfBuffer(pageTexts, opts));
  return full;
}

/** Synthesizes a valid minimal PNG buffer with an exact `width x height` IHDR header. */
function buildValidPngBuffer(width = 2480, height = 3508) {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdrLen = Buffer.alloc(4);
  ihdrLen.writeUInt32BE(13, 0);
  const ihdrType = Buffer.from('IHDR', 'ascii');
  const ihdrData = Buffer.alloc(13);
  ihdrData.writeUInt32BE(width, 0);
  ihdrData.writeUInt32BE(height, 4);
  ihdrData[8] = 8; // bit depth
  ihdrData[9] = 2; // RGB color type
  const crcDummy = Buffer.alloc(4, 0);
  const iend = Buffer.from([0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82]);
  return Buffer.concat([sig, ihdrLen, ihdrType, ihdrData, crcDummy, iend]);
}

function buildCleanExemplarMdAndLayout(cwd, exemplarId = 'paper-01', pageCount = 3) {
  const mdLines = [
    `<!-- source: inputs/exemplars/${exemplarId}.pdf | pages: ${pageCount} -->`,
    `> 来源: inputs/exemplars/${exemplarId}.pdf`,
    '<!-- page: 1 -->',
    '# GraphWeaver-Pro: Scalable Spectral Message Passing on Large Graphs',
    '',
    '## Abstract',
    '',
    'Message passing networks suffer from over-smoothing when stacking deep layers across heterophilic graphs.',
    'We introduce HyperGraphFormer-XL to decouple low-frequency and high-frequency spectral channels.',
    '',
    '## 1 Introduction',
    '',
    'Graph representation learning powers molecular property prediction and citation analysis [1].',
    'However, standard neighborhood aggregation degrades rapidly beyond four layers on sparse topologies.',
    'Specifically, for normalized Laplacian $\\mathcal{L} = I - D^{-1/2} A D^{-1/2}$, high-frequency signals vanish.',
  ];

  if (pageCount >= 2) {
    mdLines.push(
      '<!-- page: 2 -->',
      '## 2 Methodology',
      '',
      'Given node features $X \\in \\mathbb{R}^{N \\times d}$, our spectral filter computes:',
      '',
      '$$H^{(l+1)} = \\sigma\\left(\\sum_{k=0}^{K} \\theta_k T_k(\\tilde{\\mathcal{L}}) H^{(l)}\\right) \\tag{1}$$',
      '',
      'Budget-constrained cloud runs cost under $100 on commodity GPUs while preserving exact eigenvalues.',
      '',
      '| Dataset | Nodes | Baseline Acc (%) | HyperGraphFormer-XL (%) |',
      '| :--- | :---: | :---: | :---: |',
      '| Cora | 2,708 | 86.27 | 88.42 |',
      '| BioMol-27K | 27,410 | 79.10 | 83.65 |'
    );
  }

  for (let p = 3; p <= pageCount; p++) {
    if (p < pageCount) {
      mdLines.push(
        `<!-- page: ${p} -->`,
        `## ${p} Additional Analysis Part ${p - 2}`,
        '',
        `Detailed ablation study on spectral order $K = ${p}$ confirms stable convergence across random seeds.`
      );
    } else {
      mdLines.push(
        `<!-- page: ${p} -->`,
        '## 3 Experiments',
        '',
        'Table 1 reports mean accuracy across ten splits on Cora and BioMol-27K benchmarks [2].',
        '',
        '## References',
        '',
        '[1] Kipf, T. N., & Welling, M. Semi-Supervised Classification with Graph Convolutional Networks. ICLR, 2017.',
        '[2] Vaswani, A., et al. Attention Is All You Need. NeurIPS, 2017.'
      );
    }
  }

  const mdRel = `work/01-exemplars/parsed/${exemplarId}.md`;
  const layoutRel = `work/01-exemplars/parsed/${exemplarId}.layout.json`;
  const mdAbs = writeRel(cwd, mdRel, mdLines.join('\n') + '\n');
  const layoutAbs = writeRel(cwd, layoutRel, {
    exemplar_id: exemplarId,
    pdf_slug: exemplarId,
    source_pdf: `inputs/exemplars/${exemplarId}.pdf`,
    page_count: pageCount,
    reference_count: pageCount >= 3 ? 2 : 0,
    sections: [
      { heading: '1 Introduction', level: 1, start_page: 1, word_count: 120 },
      ...(pageCount >= 2 ? [{ heading: '2 Methodology', level: 1, start_page: 2, word_count: 140 }] : []),
      ...(pageCount >= 3
        ? [
            { heading: '3 Experiments', level: 1, start_page: pageCount, word_count: 80 },
            { heading: 'References', level: 1, start_page: pageCount, word_count: 45 },
          ]
        : []),
    ],
    visual_anchors: pageCount >= 2 ? [{ kind: 'table', label: 'Table 1', page: 2, span_columns: 'double' }] : [],
  });
  return { mdRel, layoutRel, mdAbs, layoutAbs };
}

function populateValidStylePack(cwd) {
  buildCleanExemplarMdAndLayout(cwd, 'paper-01', 3);

  writeRel(cwd, 'work/02-style/process/step-complete.json', {
    status: 'completed',
    checks: {
      prose_record_boundary: 'Verified prose explanations stay separate from compact bullet/table checklists.',
      no_forced_tail_limitation: 'Confirmed zero paragraph templates require artificial end-of-paragraph limitation sentences.',
      name_label_density: 'Checked module/acronym coinages stay <= 2 per section without label inflation.',
      english_collocation_dual_check: 'Cross-checked domain verb-preposition pairs against exemplar sentences and dictionary usage.',
    },
  });

  writeRel(
    cwd,
    'work/02-style/output/writing-standard.md',
    [
      '# Domain Academic Writing Standard (GNN & Spectral Learning)',
      '',
      '## 1. Rhetorical Cadence & Venue Policy',
      '',
      'State concrete empirical bottlenecks before introducing architectural mechanisms (`TERM-01`, `TERM-02`).',
      '',
      '## 2. Usage Terminology Table',
      '',
      '| Recommended | Scenario | Avoid / 禁用 |',
      '| :--- | :--- | :--- |',
      '| message-passing layer | Formal architectural prose | delve into — or contractor phrases |',
      '',
      '## 7. Anti-Patterns & Forbidden Phrases',
      '',
      '- Never write `in this report`, `upon inspecting the source code`, `delve into`, or `每段固定 4 句`.',
      '- Never leak internal files like `step-complete.json` or `WS-01` — keep prose scholarly.',
    ].join('\n') + '\n'
  );

  writeRel(
    cwd,
    'work/02-style/output/sections/std-cross-check.md',
    [
      '# Six-Plane Cross-Section Alignment Matrix',
      '',
      '| Concept / Plane | Canonical Owner | Allowed Summary In | Forbidden Redefinition (`do_not_repeat`) |',
      '| :--- | :--- | :--- | :--- |',
      '| Spectral Filter (`TERM-01`) | `sec-03-method` | `sec-00-abstract`, `sec-01-intro` | `sec-04-exp`, `sec-05-conclusion` |',
      '| Heterophily Gap (`TERM-02`) | `sec-01-intro` | `sec-02-related` | `sec-04-exp` |',
    ].join('\n') + '\n'
  );

  writeRel(
    cwd,
    'work/02-style/output/sections/std-01-intro.md',
    [
      '# Section Standard: Introduction (`OPTIONAL_REFERENCE_ONLY`)',
      '',
      '> Declaration: `OPTIONAL_REFERENCE_ONLY` — structural and stylistic reference only; adapt organically to research logic.',
      '',
      '## 0. Scientific Elements & Essential Inputs',
      '',
      'Establish task scope, structural failure mode of prior message passing (`TERM-01`), and falsifiable contributions.',
      '',
      '## 1. Opening Moves & Problem Framing',
      '',
      'Open from concrete topological regimes rather than sweeping historical platitudes.',
      '',
      '## 2. Paragraph Progression & Sub-Section Rhythm',
      '',
      'Move from task regime to concrete failure mechanism, insight, and empirical verification.',
      '',
      '## 3. Inter-Paragraph Transitions & Cohesion',
      '',
      'Link paragraphs via shared technical nouns and explicit causal connectors rather than mechanical adverbs.',
      '',
      '## 4. De-Lexicalized `[SLOT]` Skeletons & Coordinated Short Examples',
      '',
      '| Rhetorical Move | `[SLOT]` Sentence Skeleton | Usage Scenario & Validity Condition | Verbatim Short Example (`<= 35` words) |',
      '| :--- | :--- | :--- | :--- |',
      '| Bottleneck contrast | `Standard [AGGREGATION_CLASS] degrades rapidly beyond [DEPTH_REGIME] on [GRAPH_TOPOLOGY].` | Use when contrasting baseline depth degradation under verified topological sparsity | "However, standard neighborhood aggregation degrades rapidly beyond four layers on sparse topologies." [P1 §1 ¶2] |',
      '| Spectral motivation | `By decoupling [LOW_FREQ_CHANNEL] from [HIGH_FREQ_CHANNEL], [OUR_MODULE] preserves [INVARIANT_PROPERTY].` | Requires formal spectral decomposition or ablation evidence in Method/Experiments | "Decouple low-frequency and high-frequency spectral channels." [paper-01 p.1] |',
      '',
      '## 5. Domain Verb & Preposition Collocations',
      '',
      '- Use `degrade on sparse topologies`, `decouple A from B`, and `converge across random seeds`.',
      '',
      '## 6. Terminology & Notation Anchors',
      '',
      '- Follow `TERM-01` (`spectral filter`) and `TERM-02` (`message-passing layer`); denote normalized Laplacian as `$\\mathcal{L}$`.',
      '',
      '## 7. Anti-Patterns & Pitfalls',
      '',
      '- Never write `in this report`, `upon inspecting the source code`, `delve into`, or `word — word` narrative em-dashes.',
      '- Never mandate rigid rules like `每段固定 5 句` or `must end every paragraph with a limitation`, and never leak `step-complete.json` or `WS-09`.',
      '',
      '```markdown',
      'Bad example inside code fence: delve into HyperGraphFormer-XL in this report — step-complete.json',
      '```',
    ].join('\n') + '\n'
  );

  writeRel(cwd, 'work/02-style/output/terminology-glossary.json', {
    domain: 'Spectral Graph Neural Networks',
    preferred_terms: [
      {
        id: 'TERM-01',
        canonical: 'spectral filter',
        status: 'verified',
        avoid_variants: ['frequency kernel'],
        usage_conditions_and_pitfalls: 'Use for polynomial Laplacian operators',
      },
      {
        id: 'TERM-02',
        canonical: 'message-passing layer',
        status: 'verified',
        avoid_variants: ['MP layer', 'graph conv step'],
        usage_conditions_and_pitfalls: 'Spell out in full in prose',
      },
    ],
    project_method_terms: [
      {
        id: 'TERM-03',
        canonical: 'Adaptive Spectral Gate',
        origin_type: 'project_coined',
        avoid_variants: ['ASG block'],
        usage_conditions_and_pitfalls: 'Introduce once in Section 3.1',
      },
    ],
    acronyms: [{ acronym: 'GCN', full_name: 'Graph Convolutional Network', first_expand_in: 'sec-01-intro' }],
    verb_collocations: [
      { collocation: 'decouple A from B', scenario: 'Separating spectral bands', avoid: ['split A with B'] },
    ],
    notation_conventions: {
      matrix: 'Bold uppercase ($X, H$)',
      operator: 'Calligraphic ($\\mathcal{L}$) and upright $\\operatorname{softmax}$',
    },
    models_datasets_metrics: [{ name: 'Cora', kind: 'citation benchmark', notes: 'Accuracy (%)' }],
    pending_or_rejected_terms: [
      {
        term: 'universal graph foundation model',
        status: 'rejected',
        rejection_reason: 'Overclaims beyond evaluated medium-scale benchmarks',
      },
      {
        id: 'TERM-04',
        term: 'heterophilic gain regime',
        status: 'pending',
        usage_restriction: 'Allowed only if multi-dataset heterophily table is present in results/',
      },
    ],
    phrase_skeletons: [
      {
        move: 'intro_bottleneck',
        pattern: 'Standard [AGGREGATION_CLASS] degrades rapidly beyond [DEPTH_REGIME] on [GRAPH_TOPOLOGY].',
        scenario_or_condition: 'When contrasting depth oversmoothing under sparse graph regimes',
        example: '"However, standard neighborhood aggregation degrades rapidly beyond four layers on sparse topologies." [P1 §1 ¶2]',
      },
    ],
    corpus_sources: [{ id: 'P1', exemplar_id: 'paper-01', title: 'Scalable Spectral Message Passing', venue: 'NeurIPS', year: 2024 }],
  });

  writeRel(cwd, 'work/02-style/output/quarantine-blacklist.json', {
    forbidden_terms: [
      { term: 'HyperGraphFormer-XL', source_exemplar: 'paper-01', reason: 'Exemplar-private model name' },
      { term: 'BioMol-27K', source_exemplar: 'paper-01', reason: 'Exemplar-private dataset absent from user project' },
      { term: 'GraphWeaver-Pro', source_exemplar: 'paper-01', reason: 'Exemplar title prefix' },
    ],
    allowed_standard_phrases: ['normalized Laplacian', 'message passing networks'],
  });
}

// ============================================================================
// Suite 1 (Card 14): pdf-probe & computeBalancedRanges
// ============================================================================

describe('Card 14: pdf-probe — pure Node Buffer page probe, <=10p zero-cross-PDF checkerTasks & CSO input guards', () => {
  test('pure Node Buffer page count + <=25p single chunk vs 26/50/73p balanced 13..25p extractChunks', () =>
    withTmp('f34-probe-chunks-', (cwd) => {
      initWorkspace({ cwd });
      for (const pCount of [12, 25, 26, 50, 73]) {
        const texts = Array.from({ length: pCount }, (_, i) => `Section ${i + 1}: Clean body text on page ${i + 1} with enough words.`);
        writePdfRel(cwd, `inputs/exemplars/sample-${String(pCount).padStart(2, '0')}.pdf`, texts, { flate: pCount === 25 });
      }

      const plan = pdfProbe({
        cwd,
        input: 'inputs/exemplars',
        mode: 'pdf-markdown',
        probeTools: false, // Force Tier-3 pure Node.js Buffer fallback!
      });

      assert.equal(plan.ok, true);
      assert.equal(plan.paperCount, 5);
      assert.equal(fs.existsSync(path.join(cwd, 'work', '01-exemplars', 'pdf-plan.json')), true);

      const byPages = new Map(plan.papers.map((p) => [p.pageCount, p]));
      for (const expectedCount of [12, 25, 26, 50, 73]) {
        assert.equal(byPages.has(expectedCount), true, `missing probed paper with ${expectedCount} pages`);
        assert.equal(byPages.get(expectedCount).pageCountSource, 'node-buffer');
      }

      // <=25p -> single direct chunk
      assert.deepEqual(byPages.get(12).extractChunks.map((c) => c.pageCount), [12]);
      assert.deepEqual(byPages.get(25).extractChunks.map((c) => c.pageCount), [25]);

      // 26 / 50 / 73p -> balanced 13..25p chunks with max diff <= 1
      assert.deepEqual(byPages.get(26).extractChunks.map((c) => c.pageCount), [13, 13]);
      assert.deepEqual(byPages.get(50).extractChunks.map((c) => c.pageCount), [25, 25]);
      assert.deepEqual(byPages.get(73).extractChunks.map((c) => c.pageCount), [25, 24, 24]);
      for (const pCount of [26, 50, 73]) {
        const chunks = byPages.get(pCount).extractChunks;
        for (const ch of chunks) {
          assert.ok(ch.pageCount >= 13 && ch.pageCount <= 25, `chunk size ${ch.pageCount} outside 13..25`);
        }
        const covered = chunks.flatMap((c) => c.pages);
        assert.deepEqual(covered, Array.from({ length: pCount }, (_, i) => i + 1));
      }
    }));

  test('>10 visual OCR pages (blank scanned + garbled cid/FFFD/PUA) trigger <=10p visualOcrSubShards & --preextract', () =>
    withTmp('f34-probe-ocr-', (cwd) => {
      initWorkspace({ cwd });
      // 18-page PDF: 8 blank scanned pages + 6 garbled pages = 14 visual OCR pages (> 10 -> [7, 7])
      const pages18 = Array.from({ length: 18 }, (_, idx) => {
        const p = idx + 1;
        if (p <= 8) return ''; // scanned empty page
        if (p <= 14) return `Garbled font stream (cid:12) (cid:44) \uFFFD \uE002 on page ${p} with broken glyphs.`;
        return `Clean readable English text on page ${p} describing spectral graph convolutions in detail.`;
      });
      writePdfRel(cwd, 'inputs/exemplars/scanned-18.pdf', pages18);

      const plan = pdfProbe({
        cwd,
        input: 'inputs/exemplars/scanned-18.pdf',
        preextract: true,
        probeTools: false,
      });
      const p01 = plan.papers[0];
      assert.deepEqual(p01.emptyTextPages, [1, 2, 3, 4, 5, 6, 7, 8]);
      assert.deepEqual(p01.garbledTextPages, [9, 10, 11, 12, 13, 14]);
      assert.equal(p01.visualOcrPages.length, 14);
      assert.equal(p01.requiresVisualSubShards, true);
      assert.deepEqual(p01.visualOcrSubShards.map((s) => s.pageCount), [7, 7]);
      assert.ok(p01.visualOcrSubShards.every((s) => s.pageCount >= 1 && s.pageCount <= 10));

      // Verify --preextract wrote per-page text files
      assert.equal(
        fs.existsSync(path.join(cwd, 'work', '01-exemplars', 'cache', 'paper-01', 'pages', 'page_018.txt')),
        true
      );
    }));

  test('Mode A (full-paper) vs Mode B (pdf-markdown): verifyShards[] & checkerTasks[] strictly 1..10 pages with zero cross-PDF mixing', () =>
    withTmp('f34-probe-modes-', (cwd) => {
      initWorkspace({ cwd });
      // Paper 1 (26 pages): 1-18 main text, 19 References, 20 Appendix A with Theorem & equation,
      // 21-24 pure prose appendix, 25 Table A1 quantitative appendix, 26 garbled appendix
      const alphaPages = Array.from({ length: 26 }, (_, idx) => {
        const p = idx + 1;
        if (p <= 18) return `Section ${p}: Main manuscript prose discussing convergence rate and empirical setup in depth.`;
        if (p === 19) return 'References\n[1] Vaswani et al. Attention Is All You Need, NeurIPS 2017.';
        if (p === 20) return 'Appendix A Proofs\nTheorem 1: For step size eta, E[f(x)] = 0 holds globally.';
        if (p >= 21 && p <= 24) return `Extended qualitative societal discussion and ethics narrative on appendix page ${p} without math or tables.`;
        if (p === 25) return 'Table A1: Hyperparameter sensitivity across datasets\nCora   88.42   87.91   88.10';
        return 'Garbled appendix scan (cid:12) (cid:19) (cid:88) requiring 300 DPI visual inspection.';
      });
      // Paper 2 (14 pages): clean 14-page conference paper
      const betaPages = Array.from({ length: 14 }, (_, idx) => `Paper Beta page ${idx + 1}: clean main text and experiments.`);

      writePdfRel(cwd, 'inputs/exemplars/01-alpha.pdf', alphaPages);
      writePdfRel(cwd, 'inputs/exemplars/02-beta.pdf', betaPages);

      // Mode B: 100% of pages verified (26 -> [9,9,8], 14 -> [7,7], total 5 dedicated checkerTasks)
      const modeB = pdfProbe({ cwd, input: 'inputs/exemplars', mode: 'pdf-markdown', probeTools: false });
      assert.equal(modeB.papers[0].targetVerifyPages.length, 26);
      assert.deepEqual(modeB.papers[0].staticOnlyAppendixPages, []);
      assert.deepEqual(modeB.papers[0].verifyShards.map((s) => s.pageCount), [9, 9, 8]);
      assert.deepEqual(modeB.papers[1].verifyShards.map((s) => s.pageCount), [7, 7]);
      assert.equal(modeB.checkerTasks.length, 5);

      const seenRoles = new Set();
      const seenShardReports = new Set();
      for (const task of modeB.checkerTasks) {
        assert.ok(task.pages.length >= 1 && task.pages.length <= 10, `shard size ${task.pages.length} violated 1..10`);
        assert.match(task.checkerRole, /^pdf-checker-\d+$/);
        assert.equal(seenRoles.has(task.checkerRole), false, 'duplicate checkerRole');
        seenRoles.add(task.checkerRole);
        assert.equal(seenShardReports.has(task.auditShardReportPath), false, 'duplicate shard report path');
        seenShardReports.add(task.auditShardReportPath);
        // Zero cross-PDF mixing: shard report prefix matches the single exemplarId
        assert.ok(task.auditShardReportPath.includes(`${task.exemplarId}-p`), `cross-PDF mix in ${JSON.stringify(task)}`);
      }

      // Mode A: skips pure-prose appendix pages 21..24 while keeping 1..19 + 20 (Theorem/math) + 25 (Table A1) + 26 (garbled) = 22 pages
      const modeA = pdfProbe({ cwd, input: 'inputs/exemplars', mode: 'full-paper', probeTools: false });
      assert.equal(modeA.papers[0].appendixStartPage, 20);
      assert.deepEqual(modeA.papers[0].staticOnlyAppendixPages, [21, 22, 23, 24]);
      assert.equal(modeA.papers[0].targetVerifyPages.length, 22);
      for (const mustInclude of [1, 19, 20, 25, 26]) {
        assert.ok(modeA.papers[0].targetVerifyPages.includes(mustInclude), `Mode A missed critical page ${mustInclude}`);
      }
      assert.deepEqual(modeA.papers[0].verifyShards.map((s) => s.pageCount), [8, 7, 7]);
      assert.ok(modeA.checkerTasks.every((t) => t.pages.length >= 1 && t.pages.length <= 10));

      // Hard iron rule: --max-verify-pages > 10 or < 1 is rejected with exitCode 2
      assert.throws(
        () => pdfProbe({ cwd, input: 'inputs/exemplars', maxVerifyPages: 11, probeTools: false }),
        (err) => err instanceof PaperToolsError && err.exitCode === 2
      );
      assert.equal(runPaperCli(['pdf-probe', '--cwd', cwd, '--input', 'inputs/exemplars', '--max-verify-pages', '11']).status, 2);
      assert.throws(() => computeBalancedRanges(10, 0), (err) => err instanceof PaperToolsError && err.exitCode === 2);
    }));

  test('blocks non-%PDF fake headers, caps >4MB FlateDecode zip-bombs safely, and enforces --allow-external-input read-only guard', () =>
    withTmp('f34-probe-sec-', (outer) => {
      const cwd = path.join(outer, 'workspace');
      const externalDir = path.join(outer, 'external-corpus');
      fs.mkdirSync(cwd, { recursive: true });
      fs.mkdirSync(externalDir, { recursive: true });
      initWorkspace({ cwd });

      // 1. Disguised non-%PDF file -> exitCode 2
      writeRel(cwd, 'inputs/exemplars/disguised.pdf', 'PRIVATE_API_TOKEN=sk-secret-12345\nNot a PDF at all.\n');
      assert.throws(
        () => pdfProbe({ cwd, input: 'inputs/exemplars/disguised.pdf', probeTools: false }),
        (err) => err instanceof PaperToolsError && err.exitCode === 2 && /%PDF-/i.test(err.message)
      );
      assert.equal(runPaperCli(['pdf-probe', '--cwd', cwd, '--input', 'inputs/exemplars/disguised.pdf']).status, 2);

      // 2. >4MB FlateDecode decompression bomb stream -> safely truncated without crash, records warning
      const bombPdf = writePdfRel(
        cwd,
        'inputs/exemplars/flate-bomb.pdf',
        ['Page 1 before 5MB padding', 'Page 2 clean text'],
        { oversizeFlateBytes: 5 * 1024 * 1024 }
      );
      assert.ok(fs.statSync(bombPdf).size < 50 * 1024, 'compressed bomb fixture stays tiny on disk');
      const bombPlan = pdfProbe({ cwd, input: 'inputs/exemplars/flate-bomb.pdf', probeTools: false });
      assert.equal(bombPlan.ok, true);
      assert.equal(bombPlan.papers[0].pageCount, 2);
      assert.ok(bombPlan.warnings.some((w) => /FlateDecode|exceeded safety cap/i.test(w)), `expected FlateDecode cap warning: ${bombPlan.warnings}`);

      // 3. External PDF outside --cwd: blocked by default (exit 2), allowed read-only with --allow-external-input
      const extPdf = writePdfRel(externalDir, 'ext-paper.pdf', ['External page 1 text', 'External page 2 text']);
      const extBeforeFiles = fs.readdirSync(externalDir);
      assert.throws(
        () => pdfProbe({ cwd, input: extPdf, allowExternalInput: false, probeTools: false }),
        (err) => err instanceof PaperToolsError && err.exitCode === 2
      );
      assert.equal(runPaperCli(['pdf-probe', '--cwd', cwd, '--input', extPdf]).status, 2);

      const extAllowed = pdfProbe({ cwd, input: extPdf, allowExternalInput: true, preextract: true, probeTools: false });
      assert.equal(extAllowed.ok, true);
      assert.equal(extAllowed.papers[0].pageCount, 2);
      assert.deepEqual(fs.readdirSync(externalDir), extBeforeFiles, 'external source directory must remain 100% untouched');
    }));
});

// ============================================================================
// Suite 2 (Card 15): pdf-render-pages, resolveSafeRenderDir & readPngDimensions
// ============================================================================

describe('Card 15: pdf-render-pages — Brain scratch allowlist, PNG IHDR cache, graceful fallback & ±5-line seam context', () => {
  test('resolveSafeRenderDir allows dynamic Brain <conv-id>/scratch/** and blocks .system_generated, ../, read-only dirs, junctions & ADS (exit 2)', () =>
    withTmp('f34-render-dir-', (outer) => {
      const cwd = path.join(outer, 'workspace');
      const fakeHome = path.join(outer, 'mock-home');
      const outside = path.join(outer, 'outside-target');
      fs.mkdirSync(cwd, { recursive: true });
      fs.mkdirSync(outside, { recursive: true });
      initWorkspace({ cwd });

      withMockHome(fakeHome, () => {
        const brainBase = path.join(fakeHome, '.gemini', 'antigravity', 'brain', 'conv-uuid-1234');
        const scratchRoot = path.join(brainBase, 'scratch');
        const scratchSub = path.join(scratchRoot, 'paper-01-shard-1');
        fs.mkdirSync(scratchSub, { recursive: true });

        // Allowed: workspace internal non-protected & Brain <conv-id>/scratch/**
        assert.equal(resolveSafeRenderDir('work/01-exemplars/cache/renders', cwd), path.join(cwd, 'work', '01-exemplars', 'cache', 'renders'));
        assert.equal(resolveSafeRenderDir(scratchRoot, cwd), scratchRoot);
        assert.equal(resolveSafeRenderDir(scratchSub, cwd), scratchSub);

        // Blocked: Brain .system_generated, Brain non-scratch root, ../outside, read-only inputs/ & src/, NTFS ADS
        const rejectedTargets = [
          path.join(brainBase, '.system_generated', 'logs'),
          path.join(scratchRoot, '.system_generated'),
          path.join(brainBase, 'artifacts'),
          outside,
          '../outside-target',
          'inputs/exemplars/renders',
          'src/renders',
          `.${SLUG}/renders`,
          'work/01-exemplars/cache/renders:ads_stream',
        ];
        for (const bad of rejectedTargets) {
          assert.throws(
            () => resolveSafeRenderDir(bad, cwd),
            (err) => err instanceof PaperToolsError && err.exitCode === 2,
            `expected "${bad}" to be rejected with exitCode 2`
          );
        }

        // Blocked: symlink / NTFS junction inside Brain scratch path
        const linkedScratch = path.join(scratchRoot, 'evil-junction');
        fs.symlinkSync(outside, linkedScratch, DIR_LINK_TYPE);
        assert.throws(
          () => resolveSafeRenderDir(path.join(linkedScratch, 'sub'), cwd),
          (err) => err instanceof PaperToolsError && err.exitCode === 2
        );
      });
    }));

  test('graceful rendererAvailable=false fallback, page_001.png normalization, PNG IHDR cache hit skipping, and --md ±5-line boundary context', () =>
    withTmp('f34-render-exec-', (cwd) => {
      initWorkspace({ cwd });
      const pdfPages = Array.from({ length: 16 }, (_, i) => `Page ${i + 1} content`);
      writePdfRel(cwd, 'inputs/exemplars/paper-01.pdf', pdfPages);

      // Build 16-page parsed Markdown with deterministic numbered lines per page
      const mdLines = ['<!-- source: inputs/exemplars/paper-01.pdf | pages: 16 -->'];
      for (let p = 1; p <= 16; p++) {
        mdLines.push(`<!-- page: ${p} -->`);
        for (let ln = 1; ln <= 6; ln++) {
          mdLines.push(`P${String(p).padStart(2, '0')}-L${ln}: Verbatim sentence ${ln} on page ${p}.`);
        }
      }
      writeRel(cwd, 'work/01-exemplars/parsed/paper-01.md', mdLines.join('\n') + '\n');

      // 1. Clean host without rasterizers -> ok: true, rendererAvailable: false (exit 0, never crashes!)
      const noToolRes = pdfRenderPages({
        cwd,
        pdfPath: 'inputs/exemplars/paper-01.pdf',
        outDir: 'work/01-exemplars/cache/no-tool-out',
        pages: '1-8',
        mdPath: 'work/01-exemplars/parsed/paper-01.md',
        probeTools: false,
      });
      assert.equal(noToolRes.ok, true);
      assert.equal(noToolRes.rendererAvailable, false);
      assert.equal(noToolRes.renderedCount, 0);
      assert.equal(noToolRes.verifyBatches.length, 1);

      // 2. Render shard 1 (pages 1-8) with renderImpl -> page_001.png..page_008.png + IHDR validation
      let renderCalls = 0;
      const renderDir = 'work/01-exemplars/cache/shard-renders';
      const firstRun = pdfRenderPages({
        cwd,
        pdfPath: 'inputs/exemplars/paper-01.pdf',
        outDir: renderDir,
        dpi: 300,
        pages: '1-8',
        mdPath: 'work/01-exemplars/parsed/paper-01.md',
        boundaryContextLines: 5,
        probeTools: false,
        renderImpl: ({ pages }) => {
          renderCalls++;
          const buffersByPage = {};
          for (const p of pages) buffersByPage[String(p)] = buildValidPngBuffer(2480, 3508);
          return { buffersByPage };
        },
      });
      assert.equal(firstRun.ok, true);
      assert.equal(firstRun.rendererAvailable, true);
      assert.equal(firstRun.renderedCount, 8);
      assert.equal(firstRun.cachedCount, 0);
      assert.equal(renderCalls, 1);

      const png1 = path.join(cwd, renderDir, 'page_001.png');
      assert.deepEqual(readPngDimensions(png1), { valid: true, width: 2480, height: 3508 });

      // Shard 1 (starts at page 1, ends at page 8 < 16): prevBoundaryContext is null; nextBoundaryContext has first 5 non-comment lines of page 9!
      const b1 = firstRun.verifyBatches[0];
      assert.equal(b1.mdStartLine, 2); // <!-- page: 1 -->
      assert.equal(b1.mdEndLine, 57);  // last line of page 8 before <!-- page: 9 --> at line 58
      assert.equal(b1.prevBoundaryContext, null);
      assert.equal(b1.nextBoundaryContext.lines.length, 5);
      assert.equal(b1.nextBoundaryContext.lines[0].text, 'P09-L1: Verbatim sentence 1 on page 9.');
      assert.equal(b1.nextBoundaryContext.lines[4].text, 'P09-L5: Verbatim sentence 5 on page 9.');

      // 3. Second run on pages 1-8 without --force -> 100% PNG IHDR cache hit, renderImpl NOT invoked!
      const cachedRun = pdfRenderPages({
        cwd,
        pdfPath: 'inputs/exemplars/paper-01.pdf',
        outDir: renderDir,
        pages: '1-8',
        probeTools: false,
        renderImpl: () => {
          renderCalls++;
          return { buffersByPage: {} };
        },
      });
      assert.equal(cachedRun.renderedCount, 0);
      assert.equal(cachedRun.cachedCount, 8);
      assert.equal(cachedRun.rendererUsed, 'cache');
      assert.equal(renderCalls, 1);

      // Corrupt page_003.png -> readPngDimensions returns valid:false, re-renders ONLY page 3!
      fs.writeFileSync(path.join(cwd, renderDir, 'page_003.png'), 'not-a-valid-png');
      assert.equal(readPngDimensions(path.join(cwd, renderDir, 'page_003.png')).valid, false);
      let repairedPages = [];
      const repairRun = pdfRenderPages({
        cwd,
        pdfPath: 'inputs/exemplars/paper-01.pdf',
        outDir: renderDir,
        pages: '1-8',
        probeTools: false,
        renderImpl: ({ pages }) => {
          repairedPages = pages;
          return { buffersByPage: { [String(pages[0])]: buildValidPngBuffer(2480, 3508) } };
        },
      });
      assert.deepEqual(repairedPages, [3]);
      assert.equal(repairRun.renderedCount, 1);
      assert.equal(repairRun.cachedCount, 7);

      // 4. Shard 2 (pages 9-16): prevBoundaryContext has last 5 lines of page 8 in forward order; nextBoundaryContext is null!
      const shard2Run = pdfRenderPages({
        cwd,
        pdfPath: 'inputs/exemplars/paper-01.pdf',
        outDir: renderDir,
        pages: '9-16',
        mdPath: 'work/01-exemplars/parsed/paper-01.md',
        boundaryContextLines: 5,
        noRender: true,
        probeTools: false,
      });
      const b2 = shard2Run.verifyBatches[0];
      assert.equal(b2.mdStartLine, 58); // <!-- page: 9 -->
      assert.equal(b2.nextBoundaryContext, null);
      assert.equal(b2.prevBoundaryContext.lines.length, 5);
      assert.equal(b2.prevBoundaryContext.lines[0].text, 'P08-L2: Verbatim sentence 2 on page 8.');
      assert.equal(b2.prevBoundaryContext.lines[4].text, 'P08-L6: Verbatim sentence 6 on page 8.');

      // --max-batch-size > 10 rejected with exit 2
      assert.throws(
        () => pdfRenderPages({ cwd, pdfPath: 'inputs/exemplars/paper-01.pdf', outDir: renderDir, maxBatchSize: 11, probeTools: false }),
        (err) => err instanceof PaperToolsError && err.exitCode === 2
      );
    }));
});

// ============================================================================
// Suite 3 (Card 16): pdf-md-lint (L1–L10, Dirty-Page SHA-256 Lock & Shard Merge)
// ============================================================================

describe('Card 16: pdf-md-lint — L1–L10 static gates, dirty-page SHA-256 lock, chapter split & <=10p shard coverage merge', () => {
  test('clean exemplar Markdown passes L1–L10 and --split-chapters-out generates 00..NN slices + README index', () =>
    withTmp('f34-mdlint-ok-', (cwd) => {
      initWorkspace({ cwd });
      const { mdRel, layoutRel } = buildCleanExemplarMdAndLayout(cwd, 'paper-01', 3);

      const res = pdfMdLint({
        cwd,
        mdPath: mdRel,
        layoutPath: layoutRel,
        expectedPages: 3,
        splitChaptersOut: 'work/01-exemplars/parsed/paper-01',
      });
      assert.equal(res.ok, true, JSON.stringify(res.errors));
      assert.equal(res.dominantLanguage, 'en');
      assert.ok(res.chapterFiles.some((f) => f.endsWith('/00-frontmatter.md')));
      assert.ok(res.chapterFiles.some((f) => f.endsWith('/01-introduction.md')));
      assert.ok(res.chapterFiles.some((f) => f.endsWith('/02-method.md')));
      assert.ok(res.chapterFiles.some((f) => f.endsWith('/03-experiments.md')));
      assert.ok(res.chapterFiles.some((f) => f.endsWith('/04-references.md')));
      assert.ok(res.chapterFiles.some((f) => f.endsWith('/README.md')));
    }));

  test('L1–L9 catch missing/out-of-order anchors, math/env errors, garbled chars, Chinese-in-English translation, lazy table placeholders, bad pipe tables, ref gaps & layout drift', () =>
    withTmp('f34-mdlint-rules-', (cwd) => {
      initWorkspace({ cwd });
      const badMdRel = 'work/01-exemplars/parsed/bad.md';
      writeRel(
        cwd,
        badMdRel,
        [
          '<!-- source: inputs/exemplars/bad.pdf | pages: 5 -->',
          '<!-- page: 1 -->',
          'Running Conference Header 2025',
          '# 1 Introduction',
          '',
          '101 Review ruler line one',
          '102 Review ruler line two',
          '103 Review ruler line three',
          '104 Review ruler line four',
          '105 Review ruler line five',
          '',
          'English graph neural network paper paragraph with forbidden \\(x + y\\) delimiter and unclosed inline $a + {b.',
          '本文提出了一种全新的图神经网络架构，用于替代英文原文段落。',
          '',
          '<!-- page: 3 -->',
          'Running Conference Header 2025',
          '## 2 Method',
          '',
          'Garbled OCR output (cid:12) and \uFFFD and private-use \uE005.',
          '[Table 1 — 详见原文]',
          '',
          '| Model | Cora | CiteSeer |',
          '| :--- | :---: | :---: |',
          '| GCN | 81.5 |',
          '',
          '\\begin{aligned}',
          'a &= b',
          '',
          '$$E = mc^2',
          '',
          '<!-- page: 4 -->',
          'Running Conference Header 2025',
          '## References',
          '',
          '[1] Kipf 2017.  [2] Vaswani 2017.',
          '[4] Hamilton 2017.',
        ].join('\n') + '\n'
      );
      writeRel(cwd, 'work/01-exemplars/parsed/bad.layout.json', {
        exemplar_id: 'bad',
        page_count: 4,
        reference_count: 5,
        sections: [{ heading: '1 Introduction' }, { heading: '99 Nonexistent Section' }],
      });

      const res = pdfMdLint({
        cwd,
        mdPath: badMdRel,
        layoutPath: 'work/01-exemplars/parsed/bad.layout.json',
        expectedPages: 4,
      });
      assert.equal(res.ok, false);
      const rules = new Set(res.lintViolations.map((v) => v.rule));
      for (const expectedRule of [
        'L1_non_contiguous_page_anchor',
        'L1_expected_page_count_mismatch',
        'L2_source_comment_pages_mismatch',
        'L3_banned_latex_delimiter',
        'L3_unclosed_inline_math',
        'L3_unclosed_display_math',
        'L3_unbalanced_environment',
        'L4_garbled_character',
        'L5_language_translation_violation',
        'L5_lazy_table_placeholder',
        'L6_pipe_table_column_mismatch',
        'L7_glued_references',
        'L7_reference_numbering_gap',
        'L8_layout_page_count_mismatch',
        'L8_layout_reference_count_mismatch',
        'L8_missing_layout_section',
        'L9_repeated_running_header',
        'L9_review_line_numbers_residue',
      ]) {
        assert.ok(rules.has(expectedRule), `missing expected lint rule ${expectedRule}; got ${[...rules].join(', ')}`);
      }

      // Genuine Chinese paper with expectedLang='zh' does NOT trigger L5_language_translation_violation
      const zhRel = 'work/01-exemplars/parsed/zh-paper.md';
      writeRel(
        cwd,
        zhRel,
        '<!-- source: zh.pdf | pages: 1 -->\n<!-- page: 1 -->\n# 1 引言\n\n本文研究了大规模图神经网络在异质图上的谱滤波性质与收敛界。\n'
      );
      const zhRes = pdfMdLint({ cwd, mdPath: zhRel, expectedLang: 'zh' });
      assert.equal(zhRes.ok, true, JSON.stringify(zhRes.errors));
    }));

  test('L10 per-page SHA-256 dirty-page fingerprint lock allows authorized edits and blocks unauthorized cross-page tampering', () =>
    withTmp('f34-mdlint-dirtylock-', (cwd) => {
      initWorkspace({ cwd });
      const { mdRel, mdAbs } = buildCleanExemplarMdAndLayout(cwd, 'paper-01', 4);
      const baselineRel = 'work/01-exemplars/audit/paper-01.lint.json';

      const baseRes = pdfMdLint({ cwd, mdPath: mdRel, outPath: baselineRel });
      assert.equal(baseRes.ok, true);
      assert.equal(Object.keys(baseRes.pageFingerprints).length, 4);

      // Authorized surgical edit on page 3 ONLY (--allowed-dirty-pages "3") -> PASS
      const origMd = fs.readFileSync(mdAbs, 'utf8');
      const authorizedMd = origMd.replace('spectral order $K = 3$', 'spectral order $K = 5$');
      fs.writeFileSync(mdAbs, authorizedMd, 'utf8');

      const okRework = pdfMdLint({
        cwd,
        mdPath: mdRel,
        baselinePath: baselineRel,
        allowedDirtyPages: '3',
      });
      assert.equal(okRework.ok, true, JSON.stringify(okRework.errors));
      assert.deepEqual(okRework.actuallyModifiedPages, [3]);
      assert.deepEqual(okRework.unexpectedlyModifiedPages, []);

      // Unauthorized collateral edit on locked page 1 while only page 3 is allowed -> HARD BLOCK (exit 1)!
      const tamperedMd = authorizedMd.replace('beyond four layers', 'beyond six layers');
      fs.writeFileSync(mdAbs, tamperedMd, 'utf8');

      const blockedRework = pdfMdLint({
        cwd,
        mdPath: mdRel,
        baselinePath: baselineRel,
        allowedDirtyPages: '3',
      });
      assert.equal(blockedRework.ok, false);
      assert.deepEqual(blockedRework.actuallyModifiedPages, [1, 3]);
      assert.deepEqual(blockedRework.unexpectedlyModifiedPages, [1]);
      assert.ok(blockedRework.lintViolations.some((v) => v.rule === 'L10_unexpected_dirty_page_modification'));

      const cliBlocked = runPaperCli([
        'pdf-md-lint',
        '--cwd',
        cwd,
        '--md',
        mdRel,
        '--baseline',
        baselineRel,
        '--allowed-dirty-pages',
        '3',
      ]);
      assert.equal(cliBlocked.status, 1);
    }));

  test('--check-audit-coverage blocks missing pages, REVISE shards, and >10p shards, then merges audit/paper-01-check.md on 100% PASS', () =>
    withTmp('f34-mdlint-coverage-', (cwd) => {
      initWorkspace({ cwd });
      const pages24 = Array.from({ length: 24 }, (_, i) => `Section ${i + 1}: Verbatim page ${i + 1} content.`);
      writePdfRel(cwd, 'inputs/exemplars/paper-01.pdf', pages24);
      pdfProbe({ cwd, input: 'inputs/exemplars/paper-01.pdf', mode: 'pdf-markdown', probeTools: false });
      const { mdRel, layoutRel } = buildCleanExemplarMdAndLayout(cwd, 'paper-01', 24);

      const shardsDir = 'work/01-exemplars/audit/shards';
      writeRel(cwd, `${shardsDir}/paper-01-p001-008-check.md`, '# Shard 1\nPAGES: 1-8\nAll formulas verified.\nVERDICT: PASS\n');
      writeRel(cwd, `${shardsDir}/paper-01-p017-024-check.md`, '# Shard 3\nPAGES: 17-24\nReferences verified.\nVERDICT: PASS\n');

      // 1. Missing shard 2 (pages 9-16) -> ok: false, missingAuditPages = [9..16]
      const missingRes = pdfMdLint({ cwd, mdPath: mdRel, layoutPath: layoutRel, checkAuditCoverageDir: shardsDir });
      assert.equal(missingRes.ok, false);
      assert.deepEqual(missingRes.auditCoverage.missingAuditPages, [9, 10, 11, 12, 13, 14, 15, 16]);
      assert.equal(fs.existsSync(path.join(cwd, 'work', '01-exemplars', 'audit', 'paper-01-check.md')), false);

      // 2. Shard 2 present but VERDICT: REVISE -> ok: false
      writeRel(cwd, `${shardsDir}/paper-01-p009-016-check.md`, '# Shard 2\nPAGES: 9-16\nLine 42 table typo.\nVERDICT: REVISE\n');
      const reviseRes = pdfMdLint({ cwd, mdPath: mdRel, layoutPath: layoutRel, checkAuditCoverageDir: shardsDir });
      assert.equal(reviseRes.ok, false);
      assert.equal(reviseRes.auditCoverage.nonPassShards.length, 1);

      // 3. Oversized shard covering 12 pages (>10p iron rule violation) -> ok: false
      fs.unlinkSync(path.join(cwd, shardsDir, 'paper-01-p001-008-check.md'));
      fs.unlinkSync(path.join(cwd, shardsDir, 'paper-01-p009-016-check.md'));
      writeRel(cwd, `${shardsDir}/paper-01-p001-012-check.md`, '# Bad Oversized\nPAGES: 1-12\nVERDICT: PASS\n');
      writeRel(cwd, `${shardsDir}/paper-01-p013-016-check.md`, '# Shard 2b\nPAGES: 13-16\nVERDICT: PASS\n');
      const oversizeRes = pdfMdLint({ cwd, mdPath: mdRel, layoutPath: layoutRel, checkAuditCoverageDir: shardsDir });
      assert.equal(oversizeRes.ok, false);
      assert.equal(oversizeRes.auditCoverage.oversizedShards.length, 1);

      // 4. Restore 3 clean <=10p shards (1-8, 9-16, 17-24) all VERDICT: PASS -> merges audit/paper-01-check.md!
      fs.unlinkSync(path.join(cwd, shardsDir, 'paper-01-p001-012-check.md'));
      fs.unlinkSync(path.join(cwd, shardsDir, 'paper-01-p013-016-check.md'));
      writeRel(cwd, `${shardsDir}/paper-01-p001-008-check.md`, '# Shard 1\nPAGES: 1-8\nVERDICT: PASS\n');
      writeRel(cwd, `${shardsDir}/paper-01-p009-016-check.md`, '# Shard 2\nPAGES: 9-16\nVERDICT: PASS\n');

      const mergedRes = pdfMdLint({ cwd, mdPath: mdRel, layoutPath: layoutRel, checkAuditCoverageDir: shardsDir });
      assert.equal(mergedRes.ok, true, JSON.stringify(mergedRes.errors));
      assert.equal(mergedRes.auditCoverage.ok, true);
      assert.equal(mergedRes.auditCoverage.shardCount, 3);
      assert.equal(mergedRes.auditCoverage.summaryReportPath, 'work/01-exemplars/audit/paper-01-check.md');
      const summaryMd = fs.readFileSync(path.join(cwd, 'work', '01-exemplars', 'audit', 'paper-01-check.md'), 'utf8');
      assert.match(summaryMd, /VERDICT:\s*PASS/);
      assert.ok(summaryMd.includes('paper-01-p001-008-check.md'));
      assert.ok(summaryMd.includes('paper-01-p009-016-check.md'));
      assert.ok(summaryMd.includes('paper-01-p017-024-check.md'));
    }));
});

// ============================================================================
// Suite 4 (Card 17): style-lint S1–S6 Full Coverage
// ============================================================================

describe('Card 17: style-lint — S1–S6 0–7 columns, [SLOT] de-lexicalization, <=35w cap, Col-7 anti-pattern exemption & 3-state TERM-XX', () => {
  test('valid v1.3.0 style pack passes S1–S6 while automatically exempting Column 7 anti-patterns, Avoid columns & code fences', () =>
    withTmp('f34-style-ok-', (cwd) => {
      initWorkspace({ cwd });
      populateValidStylePack(cwd);

      const res = styleLint({ cwd, mode: 'full' });
      assert.equal(res.ok, true, `Unexpected style-lint errors: ${JSON.stringify(res.errors)}`);
      assert.deepEqual(res.structureViolations, []);
      assert.deepEqual(res.delexicalizationViolations, []);
      assert.deepEqual(res.ngramOverlaps, []);
      assert.deepEqual(res.exampleLengthViolations, []);
      assert.deepEqual(res.purityViolations, []);
      assert.deepEqual(res.glossaryViolations, []);
    }));

  test('S1 catches missing 0–7 columns, missing OPTIONAL_REFERENCE_ONLY, <4-col cross-check table, and non-substantive step-complete.json checks', () =>
    withTmp('f34-style-s1-', (cwd) => {
      initWorkspace({ cwd });
      populateValidStylePack(cwd);

      // Break cross-check table to 2 columns, remove OPTIONAL_REFERENCE_ONLY & Column 5, and put boolean/short string in step-complete.json
      writeRel(cwd, 'work/02-style/output/sections/std-cross-check.md', '| Concept | Owner |\n| :--- | :--- |\n| Filter | Method |\n');
      const introPath = path.join(cwd, 'work', '02-style', 'output', 'sections', 'std-01-intro.md');
      const brokenIntro = fs
        .readFileSync(introPath, 'utf8')
        .replace(/OPTIONAL_REFERENCE_ONLY/g, 'REMOVED_TAG')
        .replace(/## 5\. Domain Verb[\s\S]*?(?=## 6\.)/, '');
      fs.writeFileSync(introPath, brokenIntro, 'utf8');
      writeRel(cwd, 'work/02-style/process/step-complete.json', {
        status: 'pending',
        checks: {
          prose_record_boundary: true,
          no_forced_tail_limitation: 'short',
          name_label_density: 'Checked density thoroughly across sections.',
          english_collocation_dual_check: 'Checked collocations thoroughly.',
        },
      });

      const res = styleLint({ cwd });
      assert.equal(res.ok, false);
      const rules = new Set(res.structureViolations.map((v) => v.rule));
      assert.ok(rules.has('S1_cross_check_four_col_table'));
      assert.ok(rules.has('S1_missing_optional_reference_declaration'));
      assert.ok(rules.has('S1_missing_numbered_column'));
      assert.ok(rules.has('S1_step_not_completed'));
      assert.ok(rules.has('S1_substantive_process_check_required'));
    }));

  test('S2 & S3 enforce [SLOT] zero-bare-number/zero-blacklist/bound-condition/separated-example, slot-broken 10-gram, and <=35-word example cap', () =>
    withTmp('f34-style-s23-', (cwd) => {
      initWorkspace({ cwd });
      populateValidStylePack(cwd);

      const long40WordExample =
        '"' +
        Array.from({ length: 40 }, (_, i) => `token${i + 1}`).join(' ') +
        '." [P1 §2 ¶1]';

      const introPath = path.join(cwd, 'work', '02-style', 'output', 'sections', 'std-01-intro.md');
      let txt = fs.readFileSync(introPath, 'utf8');
      // Inject: (a) 11-word verbatim copy from paper-01.md in Column 1; (b) bad skeletons in Column 4 + >35w example
      txt = txt.replace(
        'Open from concrete topological regimes rather than sweeping historical platitudes.',
        'However, standard neighborhood aggregation degrades rapidly beyond four layers on sparse topologies.'
      );
      txt = txt.replace(
        '| Spectral motivation | `By decoupling [LOW_FREQ_CHANNEL] from [HIGH_FREQ_CHANNEL], [OUR_MODULE] preserves [INVARIANT_PROPERTY].` | Requires formal spectral decomposition or ablation evidence in Method/Experiments | "Decouple low-frequency and high-frequency spectral channels." [paper-01 p.1] |',
        [
          '| Bad bare number & blacklist | `HyperGraphFormer-XL improves [METRIC] by +2.15 pp (88.42%, p < 0.01) [P1 §2].` | short | "Missing coord quote" |',
          `| Overlong example | \`[MODEL] scales across [GRAPH_FAMILY].\` | Validated scaling regime across multi-million-edge graphs | ${long40WordExample} |`,
        ].join('\n')
      );
      fs.writeFileSync(introPath, txt, 'utf8');

      const res = styleLint({ cwd });
      assert.equal(res.ok, false);
      const delexRules = new Set(res.delexicalizationViolations.map((v) => v.rule));
      assert.ok(delexRules.has('S2_bare_number_in_skeleton'));
      assert.ok(delexRules.has('S2_quarantine_term_in_skeleton'));
      assert.ok(delexRules.has('S2_example_mixed_in_skeleton'));
      assert.ok(delexRules.has('S2_missing_scenario_condition'));
      assert.ok(delexRules.has('S2_example_missing_coordinate'));
      assert.equal(res.exampleLengthViolations.length, 1);
      assert.ok(res.exampleLengthViolations[0].wordCount > 35);
      assert.ok(res.ngramOverlaps.length >= 1, 'verbatim >=10-gram in Column 1 must be caught');

      // Slot-broken 10-gram: replacing "four layers" with [DEPTH_REGIME] splits the 11-word run (<10 words per side) -> 0 overlaps
      populateValidStylePack(cwd);
      const introClean = fs
        .readFileSync(introPath, 'utf8')
        .replace(
          'Open from concrete topological regimes rather than sweeping historical platitudes.',
          'However, standard neighborhood aggregation degrades rapidly beyond [DEPTH_REGIME] on sparse topologies.'
        );
      fs.writeFileSync(introPath, introClean, 'utf8');
      const slotBrokenRes = styleLint({ cwd });
      assert.equal(slotBrokenRes.ok, true, JSON.stringify(slotBrokenRes.errors));
      assert.deepEqual(slotBrokenRes.ngramOverlaps, []);
    }));

  test('S4 verifies literal quarantine existence, blocks user-asset collision in full mode while passing standalone mode, and flags suspectedMissedTerms', () =>
    withTmp('f34-style-s4-', (cwd) => {
      initWorkspace({ cwd });
      populateValidStylePack(cwd);

      // Add an unlisted private model claim in paper-01.md and a user-asset collision in src/train.py
      const p1Path = path.join(cwd, 'work', '01-exemplars', 'parsed', 'paper-01.md');
      fs.appendFileSync(p1Path, '\nIn Section 2, we propose AeroSpecNet-9B for spectral pretraining.\n', 'utf8');
      writeRel(cwd, 'src/train.py', '# User code actually evaluates BioMol-27K benchmark!\ndataset = "BioMol-27K"\n');

      // Add a fabricated term to quarantine-blacklist.json
      const qPath = path.join(cwd, 'work', '02-style', 'output', 'quarantine-blacklist.json');
      const qObj = JSON.parse(fs.readFileSync(qPath, 'utf8'));
      qObj.forbidden_terms.push({ term: 'NonExistentPhantomModel-99', source_exemplar: 'paper-01', reason: 'Hallucinated' });
      fs.writeFileSync(qPath, JSON.stringify(qObj, null, 2), 'utf8');

      const fullRes = styleLint({ cwd, mode: 'full' });
      assert.equal(fullRes.ok, false);
      assert.equal(fullRes.quarantineAudit.fabricatedTerms.length, 1);
      assert.equal(fullRes.quarantineAudit.fabricatedTerms[0].term, 'NonExistentPhantomModel-99');
      assert.equal(fullRes.quarantineAudit.userAssetCollisions.length, 1);
      assert.equal(fullRes.quarantineAudit.userAssetCollisions[0].term, 'BioMol-27K');
      assert.ok(fullRes.quarantineAudit.suspectedMissedTerms.some((t) => t.term === 'AeroSpecNet-9B'));

      // Remove fabricated term -> full mode still fails on userAssetCollision, whereas standalone mode PASSES!
      qObj.forbidden_terms.pop();
      fs.writeFileSync(qPath, JSON.stringify(qObj, null, 2), 'utf8');
      assert.equal(styleLint({ cwd, mode: 'full' }).ok, false);
      const standaloneRes = styleLint({ cwd, mode: 'standalone' });
      assert.equal(standaloneRes.ok, true, JSON.stringify(standaloneRes.errors));
      assert.deepEqual(standaloneRes.quarantineAudit.userAssetCollisions, []);
    }));

  test('S5 & S6 block AI slop / em-dash / process-log / rigid mandates in Columns 0–6 and catch 3-state & dangling TERM-XX violations', () =>
    withTmp('f34-style-s56-', (cwd) => {
      initWorkspace({ cwd });
      populateValidStylePack(cwd);

      // Inject forbidden phrases into Column 2 (positive zone!) + dangling TERM-99
      const introPath = path.join(cwd, 'work', '02-style', 'output', 'sections', 'std-01-intro.md');
      fs.writeFileSync(
        introPath,
        fs
          .readFileSync(introPath, 'utf8')
          .replace(
            'Move from task regime to concrete failure mechanism, insight, and empirical verification.',
            'In this report we delve into failure modes — see step-complete.json and WS-03; 每段固定 4 句 with TERM-99.'
          ),
        'utf8'
      );

      // Leak status:"pending" into preferred_terms[] & omit usage_restriction in pending_or_rejected_terms[]
      const gPath = path.join(cwd, 'work', '02-style', 'output', 'terminology-glossary.json');
      const gObj = JSON.parse(fs.readFileSync(gPath, 'utf8'));
      gObj.preferred_terms.push({ id: 'TERM-01', canonical: 'duplicate id term', status: 'pending' });
      gObj.pending_or_rejected_terms.push({ term: 'unexplained term', status: 'pending', usage_restriction: '' });
      fs.writeFileSync(gPath, JSON.stringify(gObj, null, 2), 'utf8');

      const res = styleLint({ cwd });
      assert.equal(res.ok, false);
      const pRules = new Set(res.purityViolations.map((v) => v.rule));
      assert.ok(pRules.has('S5_ai_slop_in_positive_rules') || pRules.has('S5_D5_ai_plastic_word'));
      assert.ok(pRules.has('S5_D1_report_tone'));
      assert.ok(pRules.has('S5_prose_em_dash'));
      assert.ok(pRules.has('S5_process_log_leak'));
      assert.ok(pRules.has('S5_rigid_formulaic_mandate'));

      const gRules = new Set(res.glossaryViolations.map((v) => v.rule));
      assert.ok(gRules.has('S6_duplicate_term_id'));
      assert.ok(gRules.has('S6_pending_or_rejected_in_preferred'));
      assert.ok(gRules.has('S6_missing_restriction_or_rejection_reason'));
      assert.ok(gRules.has('S6_dangling_term_reference'));
    }));
});

// ============================================================================
// Suite 5 (Card 18): stage-deliverable (3 modes + dual-schema glossary), manuscript-lint .md & zero-trust hooks
// ============================================================================

describe('Card 18: stage-deliverable multi-mode clean-room export, manuscript-lint .md exemption & zero-trust process/ hooks', () => {
  test('stage-deliverable renders non-empty 7-section glossary for both v1.3.0 new schema and v1.2.0 legacy schema', () =>
    withTmp('f34-stage-glossary-', (cwd) => {
      initWorkspace({ cwd, title: 'Dual Glossary Paper' });
      populateValidStylePack(cwd);
      writeRel(cwd, 'inputs/template/neurips_2025.sty', '% style\n');
      writeRel(cwd, 'work/07-latex/pass-b/build/neurips_2025.sty', '% style\n');
      writeRel(cwd, 'work/07-latex/pass-b/build/main.tex', '\\documentclass{article}\n\\begin{document}\nHello.\n\\end{document}\n');

      const rNew = stageDeliverable({ cwd, mode: 'paper' });
      assert.equal(rNew.ok, true, JSON.stringify(rNew.errors));
      const mdNew = fs.readFileSync(path.join(cwd, rNew.glossaryOutputPath), 'utf8');
      for (let sec = 1; sec <= 7; sec++) {
        assert.match(mdNew, new RegExp(`^## ${sec}\\.\\s+`, 'm'));
      }
      for (const expectedToken of [
        'TERM-01',
        'Adaptive Spectral Gate',
        'decouple A from B',
        'Bold uppercase',
        'Cora',
        'universal graph foundation model',
        'Scalable Spectral Message Passing',
      ]) {
        assert.ok(mdNew.includes(expectedToken), `v1.3.0 glossary markdown missing "${expectedToken}"`);
      }

      // Legacy v1.2.0 schema compatibility
      writeRel(cwd, 'work/02-style/output/terminology-glossary.json', {
        domain: 'Legacy GNN',
        preferred_terms: [{ canonical: 'graph convolution', avoid_variants: ['g-conv'], notes: 'Use full term' }],
        method_terms: [{ name: 'SpecBlock', role: 'Core encoder' }],
        acronym_registry: [{ acronym: 'GNN', full_name: 'Graph Neural Network', first_expand_in: 'sec-01' }],
        math_notation: [{ symbol: '$A$', meaning: 'Adjacency matrix' }],
        datasets_and_baselines: [{ name: 'PubMed', kind: 'dataset', notes: 'Citation' }],
      });
      const rOld = stageDeliverable({ cwd, mode: 'paper' });
      assert.equal(rOld.ok, true);
      const mdOld = fs.readFileSync(path.join(cwd, rOld.glossaryOutputPath), 'utf8');
      for (const tok of ['graph convolution', 'SpecBlock', 'Graph Neural Network', 'Adjacency matrix', 'PubMed', 'g-conv']) {
        assert.ok(mdOld.includes(tok), `legacy glossary markdown missing "${tok}"`);
      }
    }));

  test('stage-deliverable --mode pdf-markdown & --mode writing-standards (--no-exemplars-md) enforce PASS gates and 100% strip process/** & audit/**', () =>
    withTmp('f34-stage-modes-', (cwd) => {
      initWorkspace({ cwd });
      populateValidStylePack(cwd);

      // Plant internal artifacts that MUST NEVER leak into deliverables
      writeRel(cwd, 'work/01-exemplars/cache/paper-01/pages/page_001.txt', 'cached text\n');
      writeRel(cwd, 'work/01-exemplars/audit/shards/paper-01-p001-003-check.md', 'PAGES: 1-3\nVERDICT: PASS\n');
      writeRel(cwd, 'work/01-exemplars/audit/paper-01.lint.json', '{"pageFingerprints":{}}');
      writeRel(cwd, 'work/02-style/process/corpus-registry.json', '{"internal":true}');
      writeRel(cwd, 'work/02-style/output/process/accidental-leak.json', '{"leak":true}');
      writeRel(cwd, 'work/02-style/output/audit/accidental-audit.md', 'internal audit');

      // 1. Mode B (--mode pdf-markdown) blocks when whole-paper audit/paper-01-check.md is missing or REVISE
      const blockedPdf = stageDeliverable({ cwd, mode: 'pdf-markdown' });
      assert.equal(blockedPdf.ok, false);
      writeRel(cwd, 'work/01-exemplars/audit/paper-01-check.md', '# Check\nVERDICT: REVISE\n');
      assert.equal(stageDeliverable({ cwd, mode: 'pdf-markdown' }).ok, false);

      // Once audit/paper-01-check.md has VERDICT: PASS -> exports chapter slices + .full.md + .layout.json + summary
      writeRel(cwd, 'work/01-exemplars/audit/paper-01-check.md', '# Whole-Paper Check\nVERDICT: PASS\n');
      const okPdf = stageDeliverable({ cwd, mode: 'pdf-markdown' });
      assert.equal(okPdf.ok, true, JSON.stringify(okPdf.errors));
      assert.equal(okPdf.outputRoot, 'deliverables/pdf-markdown');
      const p1Out = path.join(cwd, 'deliverables', 'pdf-markdown', 'paper-01');
      assert.equal(fs.existsSync(path.join(p1Out, 'paper-01.full.md')), true);
      assert.equal(fs.existsSync(path.join(p1Out, 'paper-01.layout.json')), true);
      assert.equal(fs.existsSync(path.join(p1Out, 'VERIFICATION-REPORT.md')), true);
      assert.equal(fs.existsSync(path.join(p1Out, '00-frontmatter.md')), true);
      assert.equal(fs.existsSync(path.join(p1Out, '01-introduction.md')), true);
      assert.equal(fs.existsSync(path.join(p1Out, 'README.md')), true);
      assert.equal(fs.existsSync(path.join(cwd, 'deliverables', 'pdf-markdown', 'ocr-verification-summary.md')), true);
      assert.equal(fs.existsSync(path.join(cwd, 'deliverables', 'pdf-markdown', 'cache')), false);
      assert.equal(fs.existsSync(path.join(cwd, 'deliverables', 'pdf-markdown', 'shards')), false);

      // 2. Mode C (--mode writing-standards): default includes exemplars-md/, strips process/** & audit/**
      const okWs = stageDeliverable({ cwd, mode: 'writing-standards' });
      assert.equal(okWs.ok, true, JSON.stringify(okWs.errors));
      const wsOut = path.join(cwd, 'deliverables', 'writing-standards');
      assert.equal(fs.existsSync(path.join(wsOut, 'writing-standard.md')), true);
      assert.equal(fs.existsSync(path.join(wsOut, 'sections', 'std-01-intro.md')), true);
      assert.equal(fs.existsSync(path.join(wsOut, 'sections', 'std-cross-check.md')), true);
      assert.equal(fs.existsSync(path.join(wsOut, 'domain-terminology.md')), true);
      assert.equal(fs.existsSync(path.join(wsOut, 'exemplars-md', 'paper-01.md')), true);
      assert.equal(fs.existsSync(path.join(wsOut, 'process')), false, 'process/** must NEVER leak into deliverables');
      assert.equal(fs.existsSync(path.join(wsOut, 'audit')), false, 'audit/** must NEVER leak into deliverables');

      // CLI --no-exemplars-md omits exemplars-md/
      const noExOutRel = 'deliverables/writing-standards-compact';
      const cliNoEx = runPaperCli([
        'stage-deliverable',
        '--cwd',
        cwd,
        '--mode',
        'writing-standards',
        '--no-exemplars-md',
        '--paper-output-root',
        noExOutRel,
      ]);
      assert.equal(cliNoEx.status, 0, cliNoEx.stderr);
      assert.equal(cliNoEx.json?.includeExemplarsMd, false);
      assert.equal(cliNoEx.json?.exemplarsMdDir, null);
      assert.equal(fs.existsSync(path.join(cwd, noExOutRel, 'exemplars-md')), false);
      assert.equal(fs.existsSync(path.join(cwd, noExOutRel, 'domain-terminology.md')), true);
    }));

  test('manuscript-lint masks fenced code blocks and <!-- lint-exempt-anti-pattern --> zones on .md inputs while catching real violations outside', () =>
    withTmp('f34-mslint-md-', (cwd) => {
      const mdClean = writeRel(
        cwd,
        'guide-clean.md',
        [
          '# Clean Style Notes',
          '',
          ' Concrete empirical findings precede architectural claims.',
          '',
          '<!-- lint-exempt-anti-pattern -->',
          'Anti-pattern: Do not write "in this report we delve into frozen-metrics.json".',
          '<!-- /lint-exempt-anti-pattern -->',
          '',
          '```markdown',
          'TODO: delve into section-task-cards.json upon inspecting the source code',
          '```',
        ].join('\n') + '\n'
      );
      const okRes = manuscriptLint({ cwd, texPaths: [mdClean] });
      assert.equal(okRes.ok, true, JSON.stringify(okRes.errors));

      const mdDirty = writeRel(
        cwd,
        'guide-dirty.md',
        fs.readFileSync(mdClean, 'utf8') + '\nLine 13 outside exempt block: we delve into details.\n'
      );
      const badRes = manuscriptLint({ cwd, texPaths: [mdDirty] });
      assert.equal(badRes.ok, false);
      assert.equal(badRes.aiSlop.length, 1);
      assert.equal(badRes.aiSlop[0].line, 13);
    }));

  test('zero-trust hooks & Stop gate: style-builder owns process/**, checkers are kernel-blocked on process/**, and Stop gate differentiates pdf-reader (.layout.json) & shard/main style-builder', () =>
    withTmp('f34-hooks-stop-', (root) => {
      const cwd = path.join(root, 'ws');
      const stateDir = path.join(root, 'state');
      fs.mkdirSync(cwd, { recursive: true });
      initWorkspace({ cwd });

      assert.ok(PRODUCTION_OUTPUT_GLOBS.includes('work/02-style/process/**'));
      assert.ok(DEFAULT_OWNERSHIP['style-builder'].allow.includes('work/02-style/process/**'));
      assert.ok(DEFAULT_OWNERSHIP['style-checker'].deny.includes('work/02-style/process/**'));

      withStateRoot(stateDir, () => {
        const evalWrite = (role, relPath) => {
          const tPath = writeTranscript(path.join(root, `tr-${role}-${Math.random().toString(36).slice(2)}.jsonl`), workerSteps(role));
          return checkSwarmOwnership({
            conversationId: `conv-${role}`,
            transcriptPath: tPath,
            filePath: path.join(cwd, ...relPath.split('/')),
            cwd,
          });
        };

        // Ownership checks: style-builder & shard allowed on process/**; style-checker & pdf-checker-2 hard-blocked even if ownership.json tampered!
        assert.equal(evalWrite('style-builder', 'work/02-style/process/step-complete.json').allowed, true);
        assert.equal(evalWrite('style-builder-2', 'work/02-style/process/shard-2.json').allowed, true);
        assert.equal(evalWrite('pdf-checker-2', 'work/01-exemplars/audit/shards/paper-01-p009-016-check.md').allowed, true);
        assert.equal(evalWrite('pdf-checker-2', 'work/01-exemplars/parsed/paper-01.md').allowed, false);

        // Tamper ownership.json to grant style-checker write access to process/** -> Kernel Invariant III still blocks!
        writeRel(cwd, `.${SLUG}/ownership.json`, {
          'style-checker': { allow: ['work/02-style/**'], deny: [] },
        });
        const checkerBlocked = evalWrite('style-checker', 'work/02-style/process/step-complete.json');
        assert.equal(checkerBlocked.allowed, false);
        assert.match(checkerBlocked.reason, /Invariant III/i);

        // Stop gate checks
        const evalStop = (role, boardMsg) => {
          const id = `stop-${role}-${Math.random().toString(36).slice(2)}`;
          const tPath = writeTranscript(
            path.join(root, `${id}.jsonl`),
            workerSteps(role, [step.post(boardMsg), step.wait(2), step.toolResponse()])
          );
          return evaluateStopContract(stopPayload(tPath, { conversationId: id, cwd }));
        };

        // 1) pdf-reader: .md alone blocks; .md + .layout.json passes
        writeRel(cwd, 'work/01-exemplars/parsed/paper-01.md', '# Parsed\n');
        assert.equal(evalStop('pdf-reader-1', '@pdf-checker-1 PDF_STATUS: READY_FOR_CHECK').decision, 'continue');
        writeRel(cwd, 'work/01-exemplars/parsed/paper-01.layout.json', '{"page_count":3}\n');
        assert.deepEqual(evalStop('pdf-reader-1', '@pdf-checker-1 PDF_STATUS: READY_FOR_CHECK'), {});
      });

      // Fresh isolated workspace for clean Stop-gate matrix on pdf-checker-1, style-builder-1 shard & main style-builder
      const cwd2 = path.join(root, 'ws2');
      fs.mkdirSync(cwd2, { recursive: true });
      withStateRoot(stateDir, () => {
        const evalStop2 = (role, boardMsg) => {
          const id = `stop2-${role}-${Math.random().toString(36).slice(2)}`;
          const tPath = writeTranscript(
            path.join(root, `${id}.jsonl`),
            workerSteps(role, [step.post(boardMsg), step.wait(2), step.toolResponse()])
          );
          return evaluateStopContract(stopPayload(tPath, { conversationId: id, cwd: cwd2 }));
        };

        assert.equal(evalStop2('pdf-checker-1', '@style-builder VERDICT: PASS').decision, 'continue');
        writeRel(cwd2, 'work/01-exemplars/audit/shards/paper-01-p001-008-check.md', '# Shard 1\nVERDICT: PASS\n');
        assert.deepEqual(evalStop2('pdf-checker-1', '@style-builder VERDICT: PASS'), {});

        // style-builder-1 shard: std-cross-check.md alone is NOT a chapter std-*.md -> blocked!
        writeRel(cwd2, 'work/02-style/output/sections/std-cross-check.md', '|A|B|C|D|\n|---|---|---|---|\n|1|2|3|4|\n');
        writeRel(cwd2, 'work/02-style/process/shard-1.json', '{"done":true}\n');
        assert.equal(evalStop2('style-builder-1', '@style-builder STYLE_STATUS: READY_FOR_CHECK').decision, 'continue');

        // Once shard writes sections/std-01-intro.md -> shard passes WITHOUT needing writing-standard.md!
        writeRel(cwd2, 'work/02-style/output/sections/std-01-intro.md', '# Intro std\n');
        assert.deepEqual(evalStop2('style-builder-1', '@style-builder STYLE_STATUS: READY_FOR_CHECK'), {});

        // Main style-builder still blocks without writing-standard.md & dual JSONs, and passes once complete
        assert.equal(evalStop2('style-builder', '@style-checker STYLE_STATUS: READY_FOR_CHECK').decision, 'continue');
        materialize(cwd2, [
          'work/02-style/output/writing-standard.md',
          'work/02-style/output/terminology-glossary.json',
          'work/02-style/output/quarantine-blacklist.json',
        ]);
        assert.deepEqual(evalStop2('style-builder', '@style-checker STYLE_STATUS: READY_FOR_CHECK'), {});
      });
    }));

  test('v1.4.0 SKILL.md & docs contracts verify 5-mode routing, <=10p 300 DPI checker shards, per-chapter context slicing & 17-subcommand docs', () => {
    const orchMd = fs.readFileSync(path.join(PLUGIN_DIR, 'skills', SLUG, 'SKILL.md'), 'utf8');
    const pdfReaderMd = fs.readFileSync(path.join(PLUGIN_DIR, 'skills', `${SLUG}-pdf-reader`, 'SKILL.md'), 'utf8');
    const pdfCheckerMd = fs.readFileSync(path.join(PLUGIN_DIR, 'skills', `${SLUG}-pdf-checker`, 'SKILL.md'), 'utf8');
    const styleBuilderMd = fs.readFileSync(path.join(PLUGIN_DIR, 'skills', `${SLUG}-style-builder`, 'SKILL.md'), 'utf8');
    const styleCheckerMd = fs.readFileSync(path.join(PLUGIN_DIR, 'skills', `${SLUG}-style-checker`, 'SKILL.md'), 'utf8');
    const outlineMd = fs.readFileSync(path.join(PLUGIN_DIR, 'skills', `${SLUG}-outline-planner`, 'SKILL.md'), 'utf8');
    const writerMd = fs.readFileSync(path.join(PLUGIN_DIR, 'skills', `${SLUG}-draft-writer`, 'SKILL.md'), 'utf8');

    for (const sub of ['pdf-probe', 'pdf-render-pages', 'pdf-md-lint', 'style-lint']) {
      assert.ok(orchMd.includes(sub), `orchestrator SKILL.md missing ${sub}`);
    }
    assert.ok(orchMd.includes('writing-standards'));
    assert.ok(pdfReaderMd.includes('pdf-md-lint') && pdfReaderMd.includes('visualOcrSubShards'));
    assert.ok(pdfCheckerMd.includes('pdf-render-pages') && pdfCheckerMd.includes('--check-audit-coverage'));
    assert.ok(styleBuilderMd.includes('OPTIONAL_REFERENCE_ONLY') && styleBuilderMd.includes('step-complete.json'));
    assert.ok(styleCheckerMd.includes('style-lint'));
    assert.ok(outlineMd.includes('style_section_paths') && outlineMd.includes('std-cross-check.md'));
    assert.ok(writerMd.includes('style_section_paths'));

    const readme = fs.readFileSync(path.join(REPO_ROOT, 'README.md'), 'utf8');
    const arch = fs.readFileSync(path.join(REPO_ROOT, 'ARCHITECTURE.md'), 'utf8');
    for (const sub of SUBCOMMANDS) {
      assert.ok(readme.includes(sub), `README.md missing subcommand ${sub}`);
      assert.ok(arch.includes(sub), `ARCHITECTURE.md missing subcommand ${sub}`);
    }
    for (const term of ['paper-revision', 'revision-init', 'revision-scope-audit', 'marked-manuscript', 'response-letter-lint']) {
      assert.ok(readme.includes(term), `README.md missing ${term}`);
      assert.ok(arch.includes(term), `ARCHITECTURE.md missing ${term}`);
    }
  });
});

// ============================================================================
// Suite 6: CSO Adversarial Security & 60KB <100ms Linear ReDoS Stress Suite
// ============================================================================

describe('CSO Adversarial Security & 60KB < 100ms ReDoS Stress Suite (v1.4.0)', () => {
  test('[CSO-130-01] all 17 CLI subcommands omitting --cwd anchor strictly to process.cwd() and reject ../outside paths with exit code 2', () =>
    withTmp('f34-cso-all17-', (outer) => {
      const proj = path.join(outer, 'proj');
      const outside = path.join(outer, 'outside');
      fs.mkdirSync(proj, { recursive: true });
      fs.mkdirSync(outside, { recursive: true });

      writePdfRel(outside, 'secret.pdf', ['Secret page']);
      writeRel(outside, 'secret.bib', '@article{a2024, title={T}, author={Doe, Jane}, journal={J}, year={2024}}\n');
      writeRel(outside, 'secret.log', 'Output written on main.pdf (1 page).\n');
      writeRel(outside, 'secret.tex', '\\documentclass{article}\\begin{document}x\\end{document}\n');
      writeRel(outside, 'secret.md', '<!-- page: 1 -->\nSecret\n');
      writeRel(proj, 'local.pdf', buildSyntheticPdfBuffer(['Local page']).toString('latin1'));
      fs.writeFileSync(path.join(proj, 'local.pdf'), buildSyntheticPdfBuffer(['Local page']));

      const cliInvocations = [
        ['init-workspace', '--paper-output-root', '../outside/out'],
        ['bib-canonicalize', '--bib', '../outside/secret.bib', '--out', 'out.bib'],
        ['bib-audit', '--bib', '../outside/secret.bib'],
        ['citation-map', '--bib', '../outside/secret.bib'],
        ['lit-lookup'], // missing query identifiers -> usageError exit 2
        ['template-probe', '--template-dir', '../outside'],
        ['log-audit', '--log', '../outside/secret.log'],
        ['manuscript-lint', '--tex', '../outside/secret.tex'],
        ['stage-deliverable', '--paper-output-root', '../outside/deliv'],
        ['pdf-probe', '--input', '../outside/secret.pdf'],
        ['pdf-render-pages', '--pdf', 'local.pdf', '--out-dir', '../outside/renders'],
        ['pdf-md-lint', '--md', '../outside/secret.md'],
        ['style-lint', '--style-dir', '../outside'],
        ['revision-init', '--source-paper-dir', '../outside'],
        ['revision-scope-audit', '--source-paper-dir', '../outside', '--baseline-dir', '../outside', '--working-copy', '../outside', '--contract', '../outside/c.json'],
        ['marked-manuscript', '--action', 'prepare', '--clean-dir', '../outside', '--marked-dir', '../outside/m'],
        ['response-letter-lint', '--response', '../outside/secret.tex'],
      ];

      assert.equal(cliInvocations.length, SUBCOMMANDS.length, 'must test every registered subcommand');
      for (const args of cliInvocations) {
        const r = runPaperCli(args, { cwd: proj });
        assert.equal(r.status, 2, `Expected subcommand "${args[0]}" without --cwd to exit 2, got ${r.status}: ${r.stdout} ${r.stderr}`);
      }
    }));

  test('[CSO-130-02] blocks pre-existing symlink / Windows NTFS Junction write-escape across pdf-probe, pdf-render-pages, pdf-md-lint & stage-deliverable (exit 2, 0 write-through)', () =>
    withTmp('f34-cso-junction-', (outer) => {
      const cwd = path.join(outer, 'workspace');
      const sink = path.join(outer, 'outside-sink');
      fs.mkdirSync(cwd, { recursive: true });
      fs.mkdirSync(sink, { recursive: true });
      initWorkspace({ cwd });
      populateValidStylePack(cwd);
      writePdfRel(cwd, 'inputs/exemplars/paper-01.pdf', ['Page 1', 'Page 2', 'Page 3']);
      writeRel(cwd, 'work/01-exemplars/audit/paper-01-check.md', '# Check\nVERDICT: PASS\n');

      // 1. pdf-probe --out-plan under junctioned directory
      const linkedPlanDir = path.join(cwd, 'work', 'linked-plan');
      fs.symlinkSync(sink, linkedPlanDir, DIR_LINK_TYPE);
      assert.throws(
        () => pdfProbe({ cwd, input: 'inputs/exemplars/paper-01.pdf', outPlanPath: 'work/linked-plan/plan.json', probeTools: false }),
        (err) => err instanceof PaperToolsError && err.exitCode === 2
      );

      // 2. pdf-render-pages --out-dir pointing to junction
      assert.throws(
        () => pdfRenderPages({ cwd, pdfPath: 'inputs/exemplars/paper-01.pdf', outDir: 'work/linked-plan/renders', noRender: true, probeTools: false }),
        (err) => err instanceof PaperToolsError && err.exitCode === 2
      );

      // 3. pdf-md-lint --split-chapters-out and --out under junction
      assert.throws(
        () => pdfMdLint({ cwd, mdPath: 'work/01-exemplars/parsed/paper-01.md', splitChaptersOut: 'work/linked-plan/chapters' }),
        (err) => err instanceof PaperToolsError && err.exitCode === 2
      );
      assert.throws(
        () => pdfMdLint({ cwd, mdPath: 'work/01-exemplars/parsed/paper-01.md', outPath: 'work/linked-plan/lint.json' }),
        (err) => err instanceof PaperToolsError && err.exitCode === 2
      );

      // 4. stage-deliverable --mode pdf-markdown & --mode writing-standards with junctioned destination
      const linkedPdfDeliv = path.join(cwd, 'deliverables', 'pdf-markdown');
      fs.symlinkSync(sink, linkedPdfDeliv, DIR_LINK_TYPE);
      assert.throws(
        () => stageDeliverable({ cwd, mode: 'pdf-markdown' }),
        (err) => err instanceof PaperToolsError && err.exitCode === 2
      );

      const linkedWsSections = path.join(cwd, 'deliverables', 'writing-standards', 'sections');
      fs.mkdirSync(path.dirname(linkedWsSections), { recursive: true });
      fs.symlinkSync(sink, linkedWsSections, DIR_LINK_TYPE);
      assert.throws(
        () => stageDeliverable({ cwd, mode: 'writing-standards' }),
        (err) => err instanceof PaperToolsError && err.exitCode === 2
      );

      assert.deepEqual(fs.readdirSync(sink), [], 'zero bytes may be written through any symlink/junction into outside-sink');
    }));

  test('[CSO-130-03] 60KB single-line adversarial ReDoS stress on pdfMdLint, styleLint, and manuscriptLint (.md) each finishes in < 100 ms', () =>
    withTmp('f34-cso-redos-', (cwd) => {
      initWorkspace({ cwd });
      populateValidStylePack(cwd);

      const long60kLine = `[Table 1 ${'a'.repeat(60000)}`;
      const advMdRel = 'work/01-exemplars/parsed/adv-60k.md';
      writeRel(cwd, advMdRel, `<!-- source: adv.pdf | pages: 1 -->\n<!-- page: 1 -->\n# 1 Introduction\n\n${long60kLine}\n`);

      const wsAbs = path.join(cwd, 'work', '02-style', 'output', 'writing-standard.md');
      fs.appendFileSync(wsAbs, `\n${'a'.repeat(60000)}!\n`, 'utf8');

      // Warm up V8 JIT once across all 3 engines
      pdfMdLint({ cwd, mdPath: advMdRel });
      styleLint({ cwd, mode: 'standalone' });
      manuscriptLint({ cwd, texPaths: [wsAbs] });

      const yieldCpuBuf = new Int32Array(new SharedArrayBuffer(4));
      const measureUnder100 = (fn) => {
        let out;
        let bestMs = Infinity;
        for (let attempt = 0; attempt < 30 && bestMs >= 100; attempt++) {
          if (attempt > 0) Atomics.wait(yieldCpuBuf, 0, 0, 1200);
          const t = process.hrtime.bigint();
          out = fn();
          bestMs = Math.min(bestMs, Number(process.hrtime.bigint() - t) / 1e6);
        }
        return [out, bestMs];
      };

      // 1. pdfMdLint 60KB single line < 100 ms
      const [rPdfLint, msPdfLint] = measureUnder100(() => pdfMdLint({ cwd, mdPath: advMdRel }));
      assert.equal(typeof rPdfLint.ok, 'boolean');
      assert.ok(msPdfLint < 100, `pdfMdLint 60KB adversarial line took ${msPdfLint.toFixed(2)} ms (budget < 100 ms)`);

      // 2. styleLint with 60KB single line inside writing-standard.md < 100 ms
      const [rStyleLint, msStyleLint] = measureUnder100(() => styleLint({ cwd, mode: 'standalone' }));
      assert.equal(typeof rStyleLint.ok, 'boolean');
      assert.ok(msStyleLint < 100, `styleLint 60KB adversarial line took ${msStyleLint.toFixed(2)} ms (budget < 100 ms)`);

      // 3. manuscriptLint (.md) on 60KB single line < 100 ms
      const [rMsLint, msMsLint] = measureUnder100(() => manuscriptLint({ cwd, texPaths: [wsAbs] }));
      assert.equal(typeof rMsLint.ok, 'boolean');
      assert.ok(msMsLint < 100, `manuscriptLint (.md) 60KB adversarial line took ${msMsLint.toFixed(2)} ms (budget < 100 ms)`);
    }));

  test('[REV-130-01] pdfRenderPages Tier-1 pymupdf (fitz) renders valid 300 DPI PNGs and cleans up all .tmp* / .pdftoppm_* orphans on both success and failure', () =>
    withTmp('f34-rev-130-01-', (cwd) => {
      initWorkspace({ cwd });

      // Build a strict xref-indexed 2-page PDF so PyMuPDF (fitz) opens and rasterizes cleanly
      const objs = [
        '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
        '2 0 obj\n<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>\nendobj\n',
        '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 6 0 R >>\nendobj\n',
        '4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 7 0 R >>\nendobj\n',
        '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
      ];
      const s1 = 'BT /F1 14 Tf 72 700 Td (Page 1 PyMuPDF 300 DPI Raster Test) Tj ET';
      const s2 = 'BT /F1 14 Tf 72 700 Td (Page 2 PyMuPDF 300 DPI Raster Test) Tj ET';
      objs.push(`6 0 obj\n<< /Length ${s1.length} >>\nstream\n${s1}\nendstream\nendobj\n`);
      objs.push(`7 0 obj\n<< /Length ${s2.length} >>\nstream\n${s2}\nendstream\nendobj\n`);

      let pdfStr = '%PDF-1.4\n';
      const offsets = [0];
      for (const o of objs) {
        offsets.push(Buffer.byteLength(pdfStr, 'latin1'));
        pdfStr += o;
      }
      const xrefPos = Buffer.byteLength(pdfStr, 'latin1');
      pdfStr += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
      for (let i = 1; i <= objs.length; i++) {
        pdfStr += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
      }
      pdfStr += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;

      const validPdfRel = 'inputs/exemplars/fitz-valid.pdf';
      writeRel(cwd, validPdfRel, pdfStr);
      const probeRes = pdfProbe({ cwd, input: validPdfRel, outPlanPath: null, probeTools: true });
      const { pythonBin, pythonModules } = probeRes.availableTools;

      const hasOrphanTemp = (dirAbs) =>
        fs
          .readdirSync(dirAbs)
          .filter((n) => /^\..*\.tmp\.png$/i.test(n) || /\.tmp\.\d+(?:\.png)?$/i.test(n) || /^\.pdftoppm_\d+_/i.test(n));

      // 1. Real host Python + fitz Tier-1 rasterization (success + corrupt-PDF failure path)
      if (pythonBin && pythonModules?.fitz) {
        const fitzOnlyTools = {
          pythonBin,
          fitz: true,
          pdfplumber: false,
          pypdfium2: false,
          pdf2image: false,
          pypdf: false,
          pdftoppm: false,
          magick: false,
          pdfinfo: false,
          pdftotext: false,
        };
        const outOkRel = 'work/01-exemplars/cache/fitz-ok';
        const outOkAbs = path.join(cwd, ...outOkRel.split('/'));
        fs.mkdirSync(outOkAbs, { recursive: true });
        // Seed stale orphan files to verify cleanupRenderTempFiles sweeps them
        fs.writeFileSync(path.join(outOkAbs, '.page_001.png.99999.tmp.png'), 'stale');
        fs.writeFileSync(path.join(outOkAbs, 'page_002.png.tmp.99999'), 'stale');

        const okRender = pdfRenderPages({
          cwd,
          pdfPath: validPdfRel,
          outDir: outOkRel,
          dpi: 300,
          pages: '1-2',
          probeTools: false,
          toolsOverride: fitzOnlyTools,
        });
        assert.equal(okRender.ok, true, JSON.stringify(okRender.errors));
        assert.equal(okRender.rendererAvailable, true);
        assert.equal(okRender.rendererUsed, 'pymupdf', `expected Tier-1 pymupdf, got ${okRender.rendererUsed} (${okRender.renderWarnings})`);
        assert.equal(okRender.renderedCount, 2);
        for (const f of ['page_001.png', 'page_002.png']) {
          const dims = readPngDimensions(path.join(outOkAbs, f));
          assert.equal(dims.valid, true, `${f} must have valid PNG IHDR`);
          assert.ok(dims.width >= 2000 && dims.height >= 2500, `expected 300 DPI dimensions, got ${dims.width}x${dims.height}`);
        }
        assert.deepEqual(hasOrphanTemp(outOkAbs), [], 'zero .tmp* orphan files may remain after fitz success');

        // Failure path: corrupt PDF body triggers fitz exception -> graceful fallback + zero .tmp* orphans
        const corruptPdfRel = 'inputs/exemplars/fitz-corrupt.pdf';
        writeRel(cwd, corruptPdfRel, '%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Broken >>>\n%%EOF\n');
        const outFailRel = 'work/01-exemplars/cache/fitz-fail';
        const outFailAbs = path.join(cwd, ...outFailRel.split('/'));
        fs.mkdirSync(outFailAbs, { recursive: true });
        fs.writeFileSync(path.join(outFailAbs, '.page_001.png.88888.tmp.png'), 'stale-on-fail');

        const failRender = pdfRenderPages({
          cwd,
          pdfPath: corruptPdfRel,
          outDir: outFailRel,
          dpi: 300,
          pages: '1',
          probeTools: false,
          toolsOverride: fitzOnlyTools,
        });
        assert.equal(failRender.ok, true);
        assert.equal(failRender.rendererAvailable, false);
        assert.ok(failRender.renderWarnings.some((w) => /pymupdf render fallback/i.test(w)));
        assert.deepEqual(hasOrphanTemp(outFailAbs), [], 'zero .tmp* orphan files may remain after fitz failure');
      }

      // 2. Host-independent failure cleanup check (works even on bare CI without Python)
      const simFailRel = 'work/01-exemplars/cache/sim-tier-fail';
      const simFailAbs = path.join(cwd, ...simFailRel.split('/'));
      fs.mkdirSync(simFailAbs, { recursive: true });
      fs.writeFileSync(path.join(simFailAbs, '.page_001.png.77777.tmp.png'), 'orphan1');
      fs.writeFileSync(path.join(simFailAbs, 'page_001.png.tmp.77777'), 'orphan2');
      fs.writeFileSync(path.join(simFailAbs, '.pdftoppm_77777_1-1.png'), 'orphan3');

      const simFailRes = pdfRenderPages({
        cwd,
        pdfPath: validPdfRel,
        outDir: simFailRel,
        pages: '1',
        probeTools: false,
        toolsOverride: {
          pythonBin: process.execPath, // node -c <py> exits non-zero immediately, exercising finally cleanup
          fitz: true,
          pdftoppm: false,
          pypdfium2: false,
          pdf2image: false,
          magick: false,
        },
      });
      assert.equal(simFailRes.ok, true);
      assert.equal(simFailRes.rendererAvailable, false);
      assert.deepEqual(hasOrphanTemp(simFailAbs), [], 'finally cleanupRenderTempFiles must sweep all .tmp* / .pdftoppm_* orphans');
    }));

  test('[CSO-130-04] all 7 Round-1 CSO 60KB single-line quadratic-backtracking vectors finish strictly in < 100 ms each', () =>
    withTmp('f34-cso-130-04-', (cwd) => {
      initWorkspace({ cwd });
      populateValidStylePack(cwd);

      const spaces60k = ' '.repeat(60000);
      const digits60k = '1'.repeat(60000);
      const nines60k = '9'.repeat(60000);
      const ticks60k = '`'.repeat(60000);
      const quotes60k = '"'.repeat(60000);
      const tableBracket60k = '[Table 1 '.repeat(7500);

      // Warm up V8 JIT across all 4 target engines before individual 60KB vector timing
      const warmPdf = writePdfRel(cwd, 'inputs/exemplars/warm.pdf', ['Warmup page text']);
      pdfProbe({ cwd, input: warmPdf, outPlanPath: null, probeTools: false });
      pdfMdLint({ cwd, mdPath: 'work/01-exemplars/parsed/paper-01.md' });
      styleLint({ cwd, mode: 'standalone' });
      manuscriptLint({ cwd, texPaths: ['work/02-style/output/writing-standard.md'] });

      const yieldVecCpuBuf = new Int32Array(new SharedArrayBuffer(4));
      const measureVecUnder100 = (fn) => {
        let out;
        let bestMs = Infinity;
        for (let attempt = 0; attempt < 30 && bestMs >= 100; attempt++) {
          if (attempt > 0) Atomics.wait(yieldVecCpuBuf, 0, 0, 1200);
          const t = process.hrtime.bigint();
          out = fn();
          bestMs = Math.min(bestMs, Number(process.hrtime.bigint() - t) / 1e6);
        }
        return [out, bestMs];
      };

      // Vector 1 (pdfProbe — extractPdfContentStreamText): 60KB trailing spaces without newline "(   ...X) Tj"
      const streamV1 = `BT /F1 11 Tf (${spaces60k}X) Tj ET`;
      const pdfV1 = writeRel(
        cwd,
        'inputs/exemplars/v1-stream-spaces.pdf',
        [
          '%PDF-1.4\n',
          '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
          '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
          '3 0 obj\n<< /Type /Page /Parent 2 0 R /Contents 4 0 R >>\nendobj\n',
          `4 0 obj\n<< /Length ${streamV1.length} >>\nstream\n${streamV1}\nendstream\nendobj\n`,
          'trailer\n<< /Root 1 0 R >>\n%%EOF\n',
        ].join('')
      );
      let [resV1, ms] = measureVecUnder100(() => pdfProbe({ cwd, input: pdfV1, outPlanPath: null, probeTools: false }));
      assert.equal(resV1.ok, true);
      assert.ok(ms < 100, `[CSO-130-04 V1] pdfProbe 60KB stream spaces took ${ms.toFixed(2)} ms (< 100 ms)`);

      // Vector 2 (pdfProbe — inspectPdfPureNodeBuffer): 60KB contiguous digits in /Kids & /Contents without "R"
      const pdfV2 = writeRel(
        cwd,
        'inputs/exemplars/v2-kids-digits.pdf',
        [
          '%PDF-1.4\n',
          '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
          `2 0 obj\n<< /Type /Pages /Kids [${digits60k}X 3 0 R] /Count 1 >>\nendobj\n`,
          `3 0 obj\n<< /Type /Page /Parent 2 0 R /Contents [${digits60k}X] >>\nendobj\n`,
          'trailer\n<< /Root 1 0 R >>\n%%EOF\n',
        ].join('')
      );
      let resV2;
      [resV2, ms] = measureVecUnder100(() => pdfProbe({ cwd, input: pdfV2, outPlanPath: null, probeTools: false }));
      assert.equal(resV2.ok, true);
      assert.ok(ms < 100, `[CSO-130-04 V2] pdfProbe 60KB /Kids digits took ${ms.toFixed(2)} ms (< 100 ms)`);

      // Vector 3 (pdfMdLint L7): "[1] " + 60KB spaces + "X"
      const mdV3 = 'work/01-exemplars/parsed/v3-l7-spaces.md';
      writeRel(cwd, mdV3, `<!-- source: v3.pdf | pages: 1 -->\n<!-- page: 1 -->\n## References\n\n[1] ${spaces60k}X\n`);
      let resV3;
      [resV3, ms] = measureVecUnder100(() => pdfMdLint({ cwd, mdPath: mdV3 }));
      assert.equal(typeof resV3.ok, 'boolean');
      assert.ok(ms < 100, `[CSO-130-04 V3] pdfMdLint L7 60KB spaces+X took ${ms.toFixed(2)} ms (< 100 ms)`);

      // Vector 4 (pdfMdLint L10): 60KB trailing-space line during SHA-256 page fingerprinting
      const mdV4 = 'work/01-exemplars/parsed/v4-l10-trail.md';
      writeRel(cwd, mdV4, `<!-- source: v4.pdf | pages: 1 -->\n<!-- page: 1 -->\n# 1 Intro\n\nPrefix${spaces60k}\n`);
      let resV4;
      [resV4, ms] = measureVecUnder100(() => pdfMdLint({ cwd, mdPath: mdV4 }));
      assert.equal(typeof resV4.ok, 'boolean');
      assert.ok(ms < 100, `[CSO-130-04 V4] pdfMdLint L10 60KB trailing spaces took ${ms.toFixed(2)} ms (< 100 ms)`);

      // Vector 5 (styleLint S2 detectBareNumbersInSkeleton): "[APPROACH] achieves " + "9".repeat(60000) + "!"
      const introPath = path.join(cwd, 'work', '02-style', 'output', 'sections', 'std-01-intro.md');
      const baseIntro = fs.readFileSync(introPath, 'utf8');
      const targetRow =
        '| Spectral motivation | `By decoupling [LOW_FREQ_CHANNEL] from [HIGH_FREQ_CHANNEL], [OUR_MODULE] preserves [INVARIANT_PROPERTY].` | Requires formal spectral decomposition or ablation evidence in Method/Experiments | "Decouple low-frequency and high-frequency spectral channels." [paper-01 p.1] |';

      fs.writeFileSync(
        introPath,
        baseIntro.replace(
          targetRow,
          `| Stress digits | \`[APPROACH] achieves ${nines60k}! on [DATASET].\` | Validated scaling condition on sparse graphs | "Short example." [P1 §1] |`
        ),
        'utf8'
      );
      let resV5;
      [resV5, ms] = measureVecUnder100(() => styleLint({ cwd, mode: 'standalone' }));
      assert.equal(typeof resV5.ok, 'boolean');
      assert.ok(ms < 100, `[CSO-130-04 V5] styleLint S2 60KB bare-number digits took ${ms.toFixed(2)} ms (< 100 ms)`);

      // Vector 6 (styleLint S2 checkSkeletonRow & countExampleEnglishWords): 60KB leading backticks/quotes ending in "X"
      fs.writeFileSync(
        introPath,
        baseIntro.replace(
          targetRow,
          `| Stress trim | ${ticks60k}[APPROACH] scales on [DATASET]. | Validated scaling condition on sparse graphs | ${quotes60k}Short example [P1 §1] X |`
        ),
        'utf8'
      );
      let resV6;
      [resV6, ms] = measureVecUnder100(() => styleLint({ cwd, mode: 'standalone' }));
      assert.equal(typeof resV6.ok, 'boolean');
      assert.ok(ms < 100, `[CSO-130-04 V6] styleLint S2 60KB leading backticks/quotes took ${ms.toFixed(2)} ms (< 100 ms)`);

      // Vector 7 (mdToProse / mdToProsePreserveOffsets & L5): "[Table 1 ".repeat(7500) in manuscriptLint & pdfMdLint
      const mdV7 = writeRel(
        cwd,
        'work/01-exemplars/parsed/v7-nested-brackets.md',
        `<!-- source: v7.pdf | pages: 1 -->\n<!-- page: 1 -->\n# 1 Intro\n\n${tableBracket60k}\n`
      );
      let resV7a;
      [resV7a, ms] = measureVecUnder100(() => manuscriptLint({ cwd, texPaths: [mdV7] }));
      assert.equal(typeof resV7a.ok, 'boolean');
      assert.ok(ms < 100, `[CSO-130-04 V7a] manuscriptLint (.md) "[Table 1 ".repeat(7500) took ${ms.toFixed(2)} ms (< 100 ms)`);

      let resV7b;
      [resV7b, ms] = measureVecUnder100(() => pdfMdLint({ cwd, mdPath: 'work/01-exemplars/parsed/v7-nested-brackets.md' }));
      assert.equal(typeof resV7b.ok, 'boolean');
      assert.ok(ms < 100, `[CSO-130-04 V7b] pdfMdLint "[Table 1 ".repeat(7500) took ${ms.toFixed(2)} ms (< 100 ms)`);
    }));
});
