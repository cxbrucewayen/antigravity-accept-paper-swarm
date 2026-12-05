/**
 * Cross-role collaboration and state flow (product spec section 5, architecture spec sections 2.2(2), 4 and 5.1).
 * Walks the 5 collaboration playbooks end to end through the REAL modules (ownership kernel, Stop gate and
 * paper-tools CLI), plus hop_ttl <= 2 escalation, the 3-Strike breaker and the two HITL ledger nodes.
 */
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, test } from 'node:test';
import { checkSwarmOwnership } from '../plugin/hooks/lib-swarm-scope.mjs';
import { evaluateStopContract } from '../plugin/hooks/stop-gate.mjs';
import { bibAudit, bibCanonicalize, initWorkspace, logAudit, manuscriptLint } from '../plugin/hooks/paper-tools-cli.mjs';
import {
  EXPECTED_ROLES,
  PLUGIN_DIR,
  SLUG,
  asArray,
  jsonIncludes,
  makeTmpDir,
  materialize,
  rmrf,
  step,
  stopPayload,
  withStateRoot,
  workerSteps,
  writeRel,
  writeTranscript,
} from './helpers/swarm-fixtures.mjs';

const SCENARIOS = ['MISSING_CITATION', 'CODE_DATA_VERIFY', 'LATEX_OVERFLOW', 'CRITIC_FACT_DISPUTE', 'AUTHOR_ESCALATION'];
const MODES = ['QUERY_ONLY', 'ARTIFACT_UPDATE'];

/** One initialized project shared by a scenario: real ownership.json + real Stop gate + real CLI. */
function project(prefix) {
  const root = makeTmpDir(prefix);
  const cwd = path.join(root, 'project');
  const stateDir = path.join(root, 'state');
  fs.mkdirSync(cwd, { recursive: true });
  initWorkspace({ cwd });
  let n = 0;
  const convOf = new Map();
  function transcript(role, extra = [], opts = {}) {
    const file = path.join(root, 'transcripts', `${role}-${++n}.jsonl`);
    writeTranscript(file, opts.coordinator ? extra : workerSteps(role, extra));
    return file;
  }
  return {
    root,
    cwd,
    stateDir,
    rel: (r) => path.join(cwd, ...r.split('/')),
    /** PreToolUse decision for `role` writing `relPath`. */
    write(role, relPath) {
      if (!convOf.has(role)) convOf.set(role, { file: transcript(role), id: `conv-${prefix}-${role}` });
      const t = convOf.get(role);
      return withStateRoot(stateDir, () =>
        checkSwarmOwnership({ conversationId: t.id, transcriptPath: t.file, filePath: path.join(cwd, ...relPath.split('/')), cwd })
      );
    },
    /** Stop-gate decision for a turn made of `turn` steps by `role`. */
    stop(role, turn) {
      const file = transcript(role, turn);
      return withStateRoot(stateDir, () => evaluateStopContract(stopPayload(file, { conversationId: `stop-${prefix}-${n}`, cwd })));
    },
    coordinatorWrite(relPath) {
      const file = transcript('coordinator', [step.user(`/swarm 启动 ${SLUG} 团队`), step.readSkill(null)], { coordinator: true });
      return withStateRoot(stateDir, () =>
        checkSwarmOwnership({ conversationId: `coord-${prefix}-${n}`, transcriptPath: file, filePath: path.join(cwd, ...relPath.split('/')), cwd })
      );
    },
    cleanup: () => rmrf(root),
  };
}

const allowed = (r, label) => assert.equal(r.allowed, true, `${label}: ${JSON.stringify(r)}`);
const denied = (r, label) => assert.equal(r.allowed, false, `${label}: ${JSON.stringify(r)}`);
const passes = (r, label) => assert.deepEqual(r, {}, `${label}: ${JSON.stringify(r)}`);
const blocks = (r, label) => assert.equal(r?.decision, 'continue', `${label}: ${JSON.stringify(r)}`);
const deliver = (text) => [step.post(text), step.wait(), step.toolResponse()];

function ticket(overrides = {}) {
  return {
    ticket_id: 'draft-writer-2-cite-01',
    created_at: '2026-11-30T00:10:00.000Z',
    requester: 'draft-writer-2',
    target_role: 'lit-researcher',
    scenario: 'MISSING_CITATION',
    mode: 'ARTIFACT_UPDATE',
    hop_ttl: 2,
    hops_used: 1,
    status: 'OPEN',
    context: { section_file: 'work/06-drafts/sections/sec-03-method.tex', placeholder_token: 'PENDING_CITE_GRAPHSAGE', question_or_need: 'Need the inductive GraphSAGE paper.' },
    ...overrides,
  };
}

/** Architecture 2.2(2): forwarding increments hops_used; beyond hop_ttl only an escalation is legal. */
function forward(t, nextTarget) {
  const hopsUsed = t.hops_used + 1;
  if (hopsUsed > t.hop_ttl) return { ...t, hops_used: hopsUsed, status: 'ESCALATED', target_role: 'coordinator' };
  return { ...t, hops_used: hopsUsed, target_role: nextTarget };
}

// ---------------------------------------------------------------------------
// Scenario 1: missing citation while drafting
// ---------------------------------------------------------------------------

describe('Scenario 1 MISSING_CITATION: draft-writer -> lit-researcher -> lit-checker -> back', () => {
  test('ticket, sharded card merge, audit sign-off and key hand-back stay inside each role boundary', () => {
    const p = project('aps-s1-');
    try {
      // 1. writer leaves a placeholder and files a ticket under its own prefix
      writeRel(p.cwd, 'work/06-drafts/sections/sec-03-method.tex', 'We aggregate neighbors PENDING_CITE_GRAPHSAGE.\n');
      allowed(p.write('draft-writer-2', 'work/blackboard/tickets/draft-writer-2-cite-01.json'), 'writer files own ticket');
      denied(p.write('draft-writer-2', 'work/04-literature/references.bib'), 'writer never edits .bib');
      denied(p.write('draft-writer-2', 'work/04-literature/cards/hamilton2017inductive.json'), 'writer never writes cards');
      blocks(p.stop('draft-writer-2', deliver('@lit-researcher [ticket] need GraphSAGE paper, see tickets/draft-writer-2-cite-01.json')), 'ticket claimed but not on disk');
      writeRel(p.cwd, 'work/blackboard/tickets/draft-writer-2-cite-01.json', ticket());
      passes(p.stop('draft-writer-2', deliver('@lit-researcher [ticket] need GraphSAGE paper, see tickets/draft-writer-2-cite-01.json')), 'writer parks on ticket');

      // placeholder is a blocking audit finding until resolved
      writeRel(p.cwd, 'work/04-literature/references.bib', '');
      const before = bibAudit({ bibPath: p.rel('work/04-literature/references.bib'), texDir: p.rel('work/06-drafts/sections') });
      assert.equal(before.ok, false);
      assert.ok(asArray(before.unresolvedPlaceholders).length >= 1);

      // 2. lit-researcher writes a card and merges it into the single references.bib
      allowed(p.write('lit-researcher-1', 'work/04-literature/cards/hamilton2017inductive.json'), 'lit-researcher writes card');
      allowed(p.write('lit-researcher-1', 'work/04-literature/references.bib'), 'lit-researcher owns .bib');
      denied(p.write('lit-researcher-1', 'work/06-drafts/sections/sec-03-method.tex'), 'lit-researcher never writes prose');
      denied(p.write('lit-researcher-1', 'work/04-literature/audit/lit-check.md'), 'lit-researcher never self-audits');
      writeRel(p.cwd, 'work/04-literature/cards/hamilton2017inductive.json', {
        cite_key: 'hamilton2017inductive',
        verified_status: 'VERIFIED_PUBLISHED',
        evidence_depth: 'full_text',
        raw_bibtex: `@inproceedings{hamilton2017inductive,
  title={Inductive Representation Learning on Large Graphs},
  author={Hamilton, William L. and Ying, Rex and Leskovec, Jure},
  booktitle={Advances in Neural Information Processing Systems},
  year={2017}
}`,
        evidence_quotes: [{ location: 'Alg. 1', summary: 'Sample-and-aggregate.' }],
      });
      const merged = bibCanonicalize({
        bibPath: p.rel('work/04-literature/references.bib'),
        cardsDir: p.rel('work/04-literature/cards'),
        inPlace: true,
      });
      assert.equal(merged.ok, true);
      assert.match(fs.readFileSync(p.rel('work/04-literature/references.bib'), 'utf8'), /@inproceedings\{hamilton2017inductive,/);
      passes(p.stop('lit-researcher-1', deliver('@lit-checker LIT_STATUS: REVISED added hamilton2017inductive for ticket draft-writer-2-cite-01')), 'lit-researcher hands to checker');

      // 3. lit-checker audits, signs v1.1, cannot touch the .bib itself
      denied(p.write('lit-checker', 'work/04-literature/references.bib'), 'checker never edits .bib');
      allowed(p.write('lit-checker', 'work/04-literature/audit/lit-check.md'), 'checker writes audit');
      allowed(p.write('lit-checker', 'work/blackboard/state.json'), 'checker bumps artifact version');
      writeRel(p.cwd, 'work/04-literature/audit/lit-check.md', '# lit-check v1.1\nVERDICT: PASS\n');
      passes(p.stop('lit-checker', deliver('@draft-writer-2 VERDICT: PASS (v1.1) key hamilton2017inductive')), 'checker signs');

      // 4. writer replaces the placeholder; audit is now clean
      writeRel(p.cwd, 'work/06-drafts/sections/sec-03-method.tex', 'We aggregate neighbors \\citep{hamilton2017inductive}.\n');
      const after = bibAudit({
        bibPath: p.rel('work/04-literature/references.bib'),
        cardsDir: p.rel('work/04-literature/cards'),
        texDir: p.rel('work/06-drafts/sections'),
      });
      assert.equal(after.ok, true, JSON.stringify(after.errors));
      assert.deepEqual(asArray(after.missingCitations), []);
      assert.deepEqual(asArray(after.unresolvedPlaceholders), []);
    } finally {
      p.cleanup();
    }
  });
});

// ---------------------------------------------------------------------------
// Scenario 2: code / data verification
// ---------------------------------------------------------------------------

describe('Scenario 2 CODE_DATA_VERIFY: QUERY_ONLY reply vs. ARTIFACT_UPDATE re-signed by asset-checker', () => {
  test('one-hop query reply needs no artifact; metric update goes through frozen-metrics.json only', () => {
    const p = project('aps-s2-');
    try {
      passes(p.stop('draft-writer-1', deliver('@asset-organizer [query] does src/loss.py apply stop_gradient on the target branch')), 'writer query');
      passes(p.stop('asset-organizer', deliver('@draft-writer-1 [query-reply] yes, src/loss.py:87 wraps target in stop_gradient')), 'organizer reply');

      // ARTIFACT_UPDATE: recompute std from existing CSV, never touch user data
      denied(p.write('asset-organizer', 'results/seeds.csv'), 'never edits user CSV');
      denied(p.write('asset-organizer', 'src/loss.py'), 'never edits user code');
      allowed(p.write('asset-organizer', 'work/03-assets/output/frozen-metrics.json'), 'owns frozen metrics');
      const metrics = {
        version: '1.1',
        metrics: [
          { metric_id: 'main_cora_acc_ours', value: 88.42, std: 0.31, unit: '%', allowed_strings: ['88.42', '88.42 \\pm 0.31'], source_anchor: 'results/main_table.csv:row=6' },
          { metric_id: 'train_time_ours', value: 12.7, unit: 's', allowed_strings: ['12.7'], source_anchor: 'results/seeds.csv:col=time,mean(5 seeds)' },
        ],
        hyperparameters: [],
      };
      materialize(p.cwd, [
        'work/03-assets/output/formula-symbol-ledger.md',
        'work/03-assets/output/figure-table-manifest.json',
        'work/03-assets/output/conflicts-and-gaps.json',
      ]);
      writeRel(p.cwd, 'work/03-assets/output/frozen-metrics.json', metrics);
      passes(p.stop('asset-organizer', deliver('@asset-checker ASSET_STATUS: REVISED added train_time_ours (v1.1)')), 'organizer delivers update');

      denied(p.write('asset-checker', 'work/03-assets/output/frozen-metrics.json'), 'checker never edits metrics');
      blocks(p.stop('asset-checker', deliver('@draft-writer-1 VERDICT: PASS (v1.1)')), 'verdict without audit report');
      writeRel(p.cwd, 'work/03-assets/audit/asset-check.md', '# asset-check v1.1\nVERDICT: PASS\n');
      passes(p.stop('asset-checker', deliver('@draft-writer-1 VERDICT: PASS (v1.1)')), 'checker re-signs');

      // the writer may now use the new number; an unregistered one still drifts
      const texPath = writeRel(p.cwd, 'work/06-drafts/sections/sec-04-experiments.tex', 'Training takes 12.7 s per epoch at 88.42 accuracy.\n');
      const ok = manuscriptLint({ texPaths: [texPath], frozenMetricsPath: p.rel('work/03-assets/output/frozen-metrics.json') });
      assert.deepEqual(asArray(ok.numericDrift), []);
      writeRel(p.cwd, 'work/06-drafts/sections/sec-04-experiments.tex', 'Training takes 13.9 s per epoch.\n');
      const drift = manuscriptLint({ texPaths: [texPath], frozenMetricsPath: p.rel('work/03-assets/output/frozen-metrics.json') });
      assert.ok(jsonIncludes(drift.numericDrift, '13.9'));
    } finally {
      p.cleanup();
    }
  });
});

// ---------------------------------------------------------------------------
// Scenario 3: LaTeX overflow
// ---------------------------------------------------------------------------

describe('Scenario 3 LATEX_OVERFLOW: typesetter diagnoses, outline-planner decides, writer trims', () => {
  test('overflow is detected deterministically and negotiated without template hacks', () => {
    const p = project('aps-s3-');
    try {
      const logPath = writeRel(
        p.cwd,
        'work/07-latex/pass-a/build/paper.log',
        'Overfull \\hbox (18.0pt too wide) in paragraph at lines 200--210\nOutput written on paper.pdf (10 pages, 1 bytes).\n'
      );
      const audit = logAudit({ logPath, maxPages: 9 });
      assert.equal(audit.ok, false, 'an 18pt overfull box blocks');
      assert.ok(Boolean(audit.pageBudgetExceeded) || /page/i.test(JSON.stringify([audit.errors, audit.warnings])), 'page budget exceeded');

      allowed(p.write('latex-typesetter', 'work/blackboard/tickets/latex-overflow-01.json'), 'typesetter writes overflow ticket');
      denied(p.write('latex-typesetter', 'work/06-drafts/sections/sec-04-experiments.tex'), 'typesetter never edits prose');
      denied(p.write('latex-typesetter', 'work/07-latex/pass-a/build/neurips_2025.sty'), 'typesetter never edits .sty');
      blocks(p.stop('latex-typesetter', deliver('@outline-planner @draft-writer-4 LATEX_STATUS: OVERFLOW_DIAGNOSED 0.8 page over')), 'diagnosis without ticket');
      writeRel(p.cwd, 'work/blackboard/tickets/latex-overflow-01.json', ticket({
        ticket_id: 'latex-overflow-01',
        requester: 'latex-typesetter',
        target_role: 'outline-planner',
        scenario: 'LATEX_OVERFLOW',
        context: { overflow_pages: 0.8, widest_table: 'tab-main (18pt)' },
      }));
      passes(p.stop('latex-typesetter', deliver('@outline-planner @draft-writer-4 LATEX_STATUS: OVERFLOW_DIAGNOSED 0.8 page over')), 'diagnosis with ticket');

      allowed(p.write('outline-planner', 'work/05-outline/output/outline-blueprint.md'), 'planner moves proof to appendix');
      denied(p.write('outline-planner', 'work/06-drafts/sections/sec-04-experiments.tex'), 'planner never edits drafts');
      allowed(p.write('draft-writer-4', 'work/06-drafts/sections/sec-04-experiments.tex'), 'writer trims its own section');
      denied(p.write('latex-checker', 'work/07-latex/pass-a/build/main.tex'), 'checker never edits the build');
      allowed(p.write('latex-checker', 'work/07-latex/pass-a/audit/latex-check.md'), 'checker re-verifies');
    } finally {
      p.cleanup();
    }
  });
});

// ---------------------------------------------------------------------------
// Scenario 4: critic fact dispute
// ---------------------------------------------------------------------------

describe('Scenario 4 CRITIC_FACT_DISPUTE: critic-checker verifies, filters and grades', () => {
  test('misreads go back to the critic, impossible asks are filtered, critics stay blind and read-only', () => {
    const p = project('aps-s4-');
    try {
      allowed(p.write('sim-critic-2', 'work/08-reviews/critics/critic-2.json'), 'critic writes own review');
      denied(p.write('sim-critic-2', 'work/08-reviews/audit/triage-report.md'), 'critic never grades');
      denied(p.write('sim-critic-2', 'work/07-latex/pass-a/build/main.tex'), 'critic never edits');
      writeRel(p.cwd, 'work/08-reviews/critics/critic-2.json', { critic_id: 'sim-critic-2', issues: [] });
      passes(p.stop('sim-critic-2', deliver('@critic-checker CRITIC_STATUS: READY_FOR_TRIAGE')), 'critic delivers');

      passes(p.stop('critic-checker', deliver('@asset-organizer [query] is self-loop I added in src/model.py:63')), 'fact query to assets');
      passes(p.stop('critic-checker', deliver('@lit-researcher [query] is "NewGNN-2026" a peer-reviewed baseline')), 'fact query to literature');

      denied(p.write('critic-checker', 'work/08-reviews/critics/critic-2.json'), 'checker never alters blind originals');
      denied(p.write('critic-checker', 'work/09-revisions/sections/sec-03-method.tex'), 'checker never revises');
      for (const f of ['triage-report.md', 'actionable-tickets.json', 'filtered-unrealistic.json']) {
        allowed(p.write('critic-checker', `work/08-reviews/audit/${f}`), `checker writes ${f}`);
      }
      allowed(p.write('critic-checker', 'work/blackboard/progress-ledger.jsonl'), 'checker appends convergence ledger');
      denied(p.write('draft-writer-1', 'work/blackboard/progress-ledger.jsonl'), 'drafting roles never touch the ledger');

      blocks(p.stop('critic-checker', deliver('@paper-reviser-1 VERDICT: PASS MUST_FIX REV-01..03')), 'grading without triage on disk');
      materialize(p.cwd, ['work/08-reviews/audit/triage-report.md', 'work/08-reviews/audit/actionable-tickets.json', 'work/08-reviews/audit/filtered-unrealistic.json']);
      passes(p.stop('critic-checker', deliver('@paper-reviser-1 VERDICT: PASS MUST_FIX REV-01..03')), 'grading with triage');
    } finally {
      p.cleanup();
    }
  });
});

// ---------------------------------------------------------------------------
// Scenario 5 + HITL ledger nodes
// ---------------------------------------------------------------------------

describe('Scenario 5 AUTHOR_ESCALATION and the two HITL nodes', () => {
  test('HITL #1: asset-checker packs questions, escalates, coordinator records author decisions', () => {
    const p = project('aps-hitl1-');
    try {
      const state = JSON.parse(fs.readFileSync(p.rel('work/blackboard/state.json'), 'utf8'));
      assert.equal(state.hitl_gates.wave1_triggered, false);
      assert.equal(state.hitl_gates.wave1_completed, false);

      allowed(p.write('asset-checker', 'work/blackboard/hitl-wave1-questions.json'), 'asset-checker writes wave-1 questions');
      allowed(p.write('asset-checker', 'work/blackboard/assumption-ledger.json'), 'asset-checker records non-blocking assumptions');
      denied(p.write('asset-checker', 'work/blackboard/author-decisions.json'), 'only the coordinator records decisions');
      denied(p.write('critic-checker', 'work/blackboard/hitl-wave1-questions.json'), 'wave-1 belongs to asset-checker');

      writeRel(p.cwd, 'work/03-assets/audit/asset-check.md', '# asset-check\nVERDICT: NEEDS_AUTHOR_CONFIRMATION\n');
      blocks(p.stop('asset-checker', deliver('@coordinator VERDICT: NEEDS_AUTHOR_CONFIRMATION tau mismatch')), 'needs the question pack on disk');
      writeRel(p.cwd, 'work/blackboard/hitl-wave1-questions.json', {
        gate: 'HITL_WAVE_1',
        generated_by: 'asset-checker',
        questions: [{ id: 'W1-Q1', question: 'tau=0.07 (code) or tau=0.5 (notes)?', is_multi_select: false, options: ['(Recommended) Use tau=0.07 from src/loss.py:87', 'Use tau=0.5'] }],
      });
      passes(p.stop('asset-checker', deliver('@coordinator VERDICT: NEEDS_AUTHOR_CONFIRMATION tau mismatch')), 'question pack on disk');
      passes(p.stop('asset-checker', deliver('@coordinator [escalate] NEEDS_INPUT see hitl-wave1-questions.json')), 'escalation parks immediately');

      allowed(p.coordinatorWrite('work/blackboard/author-decisions.json'), 'coordinator records decision');
      allowed(p.coordinatorWrite('work/blackboard/state.json'), 'coordinator flips wave1 gates');
    } finally {
      p.cleanup();
    }
  });

  test('HITL #2 is conditional: NEEDS_AUTHOR_DECISION needs the wave-3 pack, MUST_FIX-only triage never asks', () => {
    const p = project('aps-hitl3-');
    try {
      allowed(p.write('critic-checker', 'work/blackboard/hitl-wave3-questions.json'), 'critic-checker writes wave-3 pack');
      denied(p.write('asset-checker', 'work/blackboard/hitl-wave3-questions.json'), 'wave-3 belongs to critic-checker');
      materialize(p.cwd, ['work/08-reviews/audit/triage-report.md', 'work/08-reviews/audit/actionable-tickets.json']);

      passes(p.stop('critic-checker', deliver('@paper-reviser-1 VERDICT: PASS all MUST_FIX, no author decision')), 'zero-interrupt path');
      blocks(p.stop('critic-checker', deliver('@coordinator VERDICT: NEEDS_AUTHOR_DECISION narrow real-time claim')), 'AUTHOR_DECISION without pack');
      writeRel(p.cwd, 'work/blackboard/hitl-wave3-questions.json', {
        gate: 'HITL_WAVE_3',
        generated_by: 'critic-checker',
        questions: [{ id: 'W3-Q1', question: 'Narrow the claim to graphs up to 10M edges?', options: ['(Recommended) Narrow to 10M edges', 'Keep the general claim'] }],
      });
      passes(p.stop('critic-checker', deliver('@coordinator VERDICT: NEEDS_AUTHOR_DECISION narrow real-time claim')), 'AUTHOR_DECISION with pack');
    } finally {
      p.cleanup();
    }
  });
});

// ---------------------------------------------------------------------------
// hop_ttl and 3-Strike
// ---------------------------------------------------------------------------

describe('hop_ttl <= 2 routing guard', () => {
  test('two forwards are legal, the third becomes an escalation that the Stop gate lets park', () => {
    let t = ticket({ hops_used: 0 });
    t = forward(t, 'lit-researcher');
    assert.equal(t.hops_used, 1);
    assert.equal(t.target_role, 'lit-researcher');
    t = forward(t, 'outline-planner');
    assert.equal(t.hops_used, 2);
    assert.equal(t.status, 'OPEN');
    t = forward(t, 'style-builder');
    assert.equal(t.status, 'ESCALATED');
    assert.equal(t.target_role, 'coordinator');
    assert.ok(t.hops_used > t.hop_ttl);

    const p = project('aps-hop-');
    try {
      writeRel(p.cwd, 'work/blackboard/tickets/outline-planner-reroute-01.json', t);
      passes(p.stop('outline-planner', deliver('@coordinator [escalate] hop_ttl exceeded on draft-writer-2-cite-01')), 'escalation parks');
    } finally {
      p.cleanup();
    }
  });

  test('ticket schema: enums and initial hop budget used by every playbook', () => {
    for (const s of SCENARIOS) {
      const t = ticket({ scenario: s });
      assert.ok(SCENARIOS.includes(t.scenario));
      assert.ok(MODES.includes(t.mode));
      assert.equal(t.hop_ttl, 2);
      assert.ok(t.hops_used <= t.hop_ttl);
      assert.match(t.ticket_id, new RegExp(`^${t.requester}-`), 'ticket ids carry the requester prefix');
    }
  });
});

describe('3-Strike breaker', () => {
  test('three REVISE rounds are each gated on an audit report, the fourth round must escalate and is allowed to park', () => {
    const p = project('aps-strike-');
    try {
      for (let round = 1; round <= 3; round++) {
        writeRel(p.cwd, `work/06-drafts/audit/sec-04-check-r${round}.md`, `round ${round}\nVERDICT: REVISE\n`);
        passes(p.stop('draft-checker', deliver(`@draft-writer-4 VERDICT: REVISE round ${round}/3 numbers in Table 2`)), `round ${round}`);
      }
      passes(p.stop('draft-checker', deliver('@coordinator [escalate] 3-Strike on sec-04: disputed Table 2 rounding')), 'strike 4 escalates');
      const state = JSON.parse(fs.readFileSync(p.rel('work/blackboard/state.json'), 'utf8'));
      assert.deepEqual(state.strike_counters, {}, 'counters start empty and are owned by checkers/coordinator');
      allowed(p.write('draft-checker', 'work/blackboard/state.json'), 'checker may record strike counters');
      denied(p.write('draft-writer-4', 'work/blackboard/state.json'), 'producer may not reset counters');
    } finally {
      p.cleanup();
    }
  });
});

// ---------------------------------------------------------------------------
// Playbook contract surface (LLM-facing docs)
// ---------------------------------------------------------------------------

describe('collaboration playbooks and brief templates (prompt contract)', () => {
  const refs = path.join(PLUGIN_DIR, 'skills', SLUG, 'references');
  const playbooks = () => fs.readFileSync(path.join(refs, 'collaboration-playbooks.md'), 'utf8');
  const briefs = () => fs.readFileSync(path.join(refs, 'brief-templates.md'), 'utf8');

  test('collaboration-playbooks.md documents all 5 scenarios, both modes, hop_ttl, 3-Strike and both HITL nodes', () => {
    const md = playbooks();
    for (const s of SCENARIOS) assert.ok(md.includes(s), `playbooks missing ${s}`);
    for (const m of MODES) assert.ok(md.includes(m), `playbooks missing ${m}`);
    assert.match(md, /hop_ttl/);
    assert.match(md, /\[escalate\]/);
    assert.match(md, /3-Strike/i);
    assert.match(md, /HITL\s*#?\s*1/i);
    assert.match(md, /HITL\s*#?\s*2/i);
    assert.match(md, /\(Recommended\)/);
    assert.match(md, /author-decisions\.json/);
    assert.match(md, /work\/blackboard\/tickets\//);
  });

  test('brief-templates.md carries a [swarm:<slug>] brief for every one of the 17 roles', () => {
    const md = briefs();
    for (const role of EXPECTED_ROLES) {
      assert.match(md, new RegExp(`skills/${SLUG}-${role}/SKILL\\.md`), `brief for ${role} missing`);
    }
    assert.ok((md.match(new RegExp(`\\[swarm:${SLUG}\\]`, 'g')) || []).length >= EXPECTED_ROLES.length);
    assert.match(md, /Drain-Before-Park|read_board/);
    assert.doesNotMatch(md, /@(planner|producer|auditor|lead-planner)\b/, 'no v0.2.0 placeholder roles');
  });

  test('every role SKILL.md names its Stop-gate status token', () => {
    const tokens = {
      'pdf-reader': 'PDF_STATUS', 'pdf-checker': 'VERDICT', 'style-builder': 'STYLE_STATUS', 'style-checker': 'VERDICT',
      'asset-organizer': 'ASSET_STATUS', 'asset-checker': 'VERDICT', 'lit-researcher': 'LIT_STATUS', 'lit-checker': 'VERDICT',
      'outline-planner': 'OUTLINE_STATUS', 'draft-writer': 'DRAFT_STATUS', 'draft-checker': 'VERDICT',
      'latex-typesetter': 'LATEX_STATUS', 'latex-checker': 'VERDICT', 'sim-critic': 'CRITIC_STATUS', 'critic-checker': 'VERDICT',
      'paper-reviser': 'REVISION_STATUS', 'revision-checker': 'VERDICT', 'deai-checker': 'DEAI_VERDICT',
    };
    for (const [role, token] of Object.entries(tokens)) {
      const md = fs.readFileSync(path.join(PLUGIN_DIR, 'skills', `${SLUG}-${role}`, 'SKILL.md'), 'utf8');
      assert.ok(md.includes(`${token}:`), `${role} SKILL.md lacks "${token}:"`);
      assert.match(md, /paper-tools-cli\.mjs|swarm_wait/, `${role} SKILL.md lacks CLI or standby protocol`);
    }
  });
});
