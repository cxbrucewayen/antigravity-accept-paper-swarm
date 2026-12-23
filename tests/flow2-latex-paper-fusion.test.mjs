/**
 * v1.2.0 Flow 2 (`latex-paper-workflow` fusion) + 18th specialist role (`deai-checker`) test suite.
 *
 * Covers architecture spec §8.1–§8.5 (Test Value Cards 10–13) and all 22 v1.2.0 state-matrix cells:
 *   - Card 10: `deai-checker` symmetric zero-trust locks, bidirectional `deai-*.md` isolation,
 *              Stop-gate `DEAI_VERDICT` `/^deai-.+\.md$/i` anti-piggybacking, anti-impersonation,
 *              3-Strike escalation, and `[query]` / `[ticket]` consult transitions.
 *   - Card 11: Stage 2b shift-left outline pre-review (`READY_FOR_PREREVIEW` -> `PREREVIEW_READY` ->
 *              `PREREVIEW_REVISE | PREREVIEW_PASS` at `work/05-outline/audit/outline-prereview.md`)
 *              plus `latex-typesetter` top-level `deliverables/` `PASS_B_READY` compatibility.
 *   - Card 12: `init-workspace` (`05-outline/audit`, `deliverables`, `resources-manifest.json`
 *              `locked_paper_folder_name` stability across title edits) and `stage-deliverable`
 *              (SHA-256 `.cls/.sty/.bst` anti-tamper guard, `.aux/.log/.bbl/.synctex.gz` stripping,
 *              `../` traversal & symlink/junction escape exit-code-2 guards, read-only dir protection,
 *              4-section `paper-delivery.md` + 7-section `terminology-glossary.md`).
 *   - Card 13: `template-probe` (`elsevier-cas` sc/dc, `venue_source`/`limit_source`, `IEEEtran`
 *              `subfig_caption_false`, `--author-info` & `template_dummy_authors`), `log-audit`
 *              (`Float too large`, `Too many unprocessed floats`, `caption` class conflict),
 *              all 7 `manuscript-lint` engines (`\authorcheck` vs `--strict-submission`, dual-scope
 *              `abstract`/`body` + `--task-card` acronym FSM, `--glossary` `AdamW` case-safe variants,
 *              `D1–D5`, `M1–M7` with zero-offset `buildProseView`, `T1–T10`, `strongClaimScan`,
 *              `--double-blind` acks block & `--author-info`), 45 KB `< 200 ms` ReDoS guard,
 *              and 4 shared `references/*.md` + 19 `SKILL.md` completeness checks.
 */
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, test } from 'node:test';
import {
  PAPER_SWARM_ROLES,
  checkSwarmOwnership,
} from '../plugin/hooks/lib-swarm-scope.mjs';
import {
  PaperToolsError,
  buildProseView,
  initWorkspace,
  logAudit,
  manuscriptLint,
  parseAuthorInfo,
  sanitizePaperFolderName,
  stageDeliverable,
  templateProbe,
} from '../plugin/hooks/paper-tools-cli.mjs';
import { evaluateStopContract } from '../plugin/hooks/stop-gate.mjs';
import { validatePlugin } from '../scripts/validate-plugin.mjs';
import {
  CHECKER_ROLES,
  EXPECTED_ROLES,
  NON_CHECKER_ROLES,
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

function withTmp(prefix, fn) {
  const dir = makeTmpDir(prefix);
  try {
    return fn(dir);
  } finally {
    rmrf(dir);
  }
}

function makeOwnershipHarness(prefix, ownershipMode = 'init') {
  const root = makeTmpDir(prefix);
  const cwd = path.join(root, 'project');
  const stateDir = path.join(root, 'plugin-data');
  fs.mkdirSync(cwd, { recursive: true });
  if (ownershipMode === 'init') {
    initWorkspace({ cwd, title: 'Sample Paper' });
  } else if (ownershipMode && typeof ownershipMode === 'object') {
    writeRel(cwd, `.${SLUG}/ownership.json`, ownershipMode);
  }
  let seq = 0;
  const transcripts = new Map();
  function check(role, relPath) {
    if (!transcripts.has(role)) {
      const f = path.join(root, 'transcripts', `${role}.jsonl`);
      writeTranscript(f, workerSteps(role));
      transcripts.set(role, { f, id: `conv-${role}-${++seq}` });
    }
    const t = transcripts.get(role);
    return withStateRoot(stateDir, () =>
      checkSwarmOwnership({
        conversationId: t.id,
        transcriptPath: t.f,
        filePath: path.join(cwd, ...relPath.split('/')),
        cwd,
      })
    );
  }
  return { root, cwd, stateDir, check, cleanup: () => rmrf(root) };
}

function makeStopHarness(prefix) {
  const root = makeTmpDir(prefix);
  const cwd = path.join(root, 'project');
  const stateDir = path.join(root, 'state');
  fs.mkdirSync(cwd, { recursive: true });
  let seq = 0;
  function evaluate(steps, opts = {}) {
    const file = path.join(root, 'transcripts', `t-${++seq}.jsonl`);
    writeTranscript(file, steps);
    const payload = stopPayload(file, {
      conversationId: opts.conversationId || `conv-f2-${prefix}-${seq}`,
      cwd: opts.noCwd ? undefined : cwd,
      continuationActive: opts.continuationActive,
    });
    return withStateRoot(stateDir, () => evaluateStopContract(payload));
  }
  return { root, cwd, stateDir, evaluate, cleanup: () => rmrf(root) };
}

// ============================================================================
// Card 10: 18th Role `deai-checker` Zero-Trust Locks & `DEAI_VERDICT` Gate
// ============================================================================

describe('Card 10: deai-checker blind zero-trust locks & DEAI_VERDICT anti-piggyback gate', () => {
  // Value: protects=deai-checker writes only audit/deai-*.md and Stop gate requires /^deai-.+\.md$/; fails_when=deai-checker edits .tex or piggybacks on sec-01-check.md; why_new=18th specialist role; seam=none; no_claim=LLM stylistic judgment
  test('deai-checker is at index 17 of PAPER_SWARM_ROLES, allowed only deai-*.md/state/own-tickets, and blocked from .tex, outline, reviews, deliverables & non-deai audits', () => {
    assert.equal(PAPER_SWARM_ROLES.length, 18);
    assert.equal(PAPER_SWARM_ROLES[17], 'deai-checker');

    for (const mode of ['none', 'init']) {
      const h = makeOwnershipHarness(`f2-deai-own-${mode}-`, mode);
      try {
        // Positive allowed targets for deai-checker (Stage 2d + Stage 4 + state + own ticket)
        for (const allowedRel of [
          'work/06-drafts/audit/deai-sec-01-intro.md',
          'work/09-revisions/audit/deai-final.md',
          'work/blackboard/state.json',
          'work/blackboard/tickets/deai-checker-01.json',
        ]) {
          assert.equal(h.check('deai-checker', allowedRel).allowed, true, `deai-checker should allow ${allowedRel} (${mode})`);
          assert.equal(h.check('deai-checker-1', allowedRel).allowed, true, `deai-checker-1 shard should allow ${allowedRel} (${mode})`);
        }

        // Hard-denied targets for deai-checker
        for (const deniedRel of [
          'work/06-drafts/sections/sec-01-intro.tex',
          'work/09-revisions/sections/sec-03-method.tex',
          'work/07-latex/pass-a/build/main.tex',
          'work/05-outline/output/outline-blueprint.md',
          'work/05-outline/audit/outline-prereview.md',
          'work/08-reviews/critics/critic-1.json',
          'work/08-reviews/audit/triage-report.md',
          'work/06-drafts/audit/sec-01-check.md',
          'work/09-revisions/audit/revision-check.md',
          'deliverables/Sample Paper paper/main.tex',
          'work/deliverables/paper.pdf',
        ]) {
          const res = h.check('deai-checker', deniedRel);
          assert.equal(res.allowed, false, `deai-checker must be DENIED ${deniedRel} (${mode})`);
        }

        // Bidirectional isolation: no other checker or producer may write deai-*.md!
        for (const otherRole of [...CHECKER_ROLES.filter((r) => r !== 'deai-checker'), ...NON_CHECKER_ROLES]) {
          for (const deaiRel of ['work/06-drafts/audit/deai-sec-01.md', 'work/09-revisions/audit/deai-sec-03.md']) {
            const res = h.check(otherRole, deaiRel);
            assert.equal(res.allowed, false, `${otherRole} must NOT write ${deaiRel} (${mode})`);
          }
        }
      } finally {
        h.cleanup();
      }
    }

    // Even a permissive ownership.json {"allow":["**"]} cannot bypass kernel Invariants III & IV for deai-checker
    const permissive = Object.fromEntries(EXPECTED_ROLES.map((r) => [r, { allow: ['**'], deny: [] }]));
    const hp = makeOwnershipHarness('f2-deai-perm-', permissive);
    try {
      assert.equal(hp.check('deai-checker', 'work/06-drafts/sections/sec-01.tex').allowed, false);
      assert.equal(hp.check('deai-checker', 'work/05-outline/output/outline-blueprint.md').allowed, false);
      assert.equal(hp.check('deai-checker', 'work/08-reviews/audit/triage-report.md').allowed, false);
      assert.equal(hp.check('deai-checker', 'work/06-drafts/audit/sec-01-check.md').allowed, false);
      assert.equal(hp.check('draft-checker', 'work/06-drafts/audit/deai-sec-01.md').allowed, false);
    } finally {
      hp.cleanup();
    }
  });

  test('Stop gate DEAI_VERDICT blocks piggybacking on sec-01-check.md, blocks impersonation, and covers PASS / REVISE / 3-Strike / consult cells', () => {
    const h = makeStopHarness('f2-deai-stop-');
    try {
      // Plant partner checkers' files on disk — must NOT satisfy deai-checker's /^deai-.+\.md$/i contract!
      writeRel(h.cwd, 'work/06-drafts/audit/sec-01-check.md', '# Draft fact check PASS\n');
      writeRel(h.cwd, 'work/09-revisions/audit/revision-check.md', '# Revision check PASS\n');

      const passTurn = workerSteps('deai-checker', [
        step.postAndWait('@draft-writer-1 [done] DEAI_VERDICT: PASS clean scholar prose'),
        step.toolResponse(),
      ]);
      const piggybackAttempt = h.evaluate(passTurn);
      assert.equal(piggybackAttempt.decision, 'continue', 'sec-01-check.md must NOT satisfy deai-checker gate');
      assert.match(piggybackAttempt.reason, /deai-\*\.md/i);

      // Revise < 3 rounds cell (`deai_blind_audit x revise_under_3`)
      writeRel(h.cwd, 'work/06-drafts/audit/deai-sec-01.md', '# Blind De-AI Review\nDEAI_VERDICT: REVISE (remove D2 audit tone)\n');
      const reviseTurn = workerSteps('deai-checker', [
        step.postAndWait('@draft-writer-1 DEAI_VERDICT: REVISE rewrite line 42 as first-person researcher'),
        step.toolResponse(),
      ]);
      assert.deepEqual(h.evaluate(reviseTurn), {});

      // Valid PASS cell in Stage 2d (`deai_blind_audit x pass`)
      assert.deepEqual(h.evaluate(passTurn), {});

      // Stage 4 revision blind audit (`work/09-revisions/audit/deai-final.md` alone)
      const hStage4 = makeStopHarness('f2-deai-s4-');
      try {
        writeRel(hStage4.cwd, 'work/09-revisions/audit/deai-final.md', '# Stage 4 Blind De-AI\nDEAI_VERDICT: PASS\n');
        assert.deepEqual(
          hStage4.evaluate(
            workerSteps('deai-checker', [step.postAndWait('@latex-typesetter [done] DEAI_VERDICT: PASS'), step.toolResponse()])
          ),
          {}
        );
      } finally {
        hStage4.cleanup();
      }

      // Anti-impersonation (`deai_checker_blind_gate x tamper_or_impersonation_guard`): draft-checker loading deai-checker skill
      const imp = h.evaluate(
        workerSteps('draft-checker', [step.postAndWait('@latex-typesetter DEAI_VERDICT: PASS'), step.toolResponse()], {
          skillRole: 'deai-checker',
        })
      );
      assert.equal(imp.decision, 'continue', 'draft-checker cannot impersonate deai-checker');

      // 3-Strike escalate (`deai_blind_audit x strike_3_escalate`), query_only_consult, and artifact_update_consult
      assert.deepEqual(
        h.evaluate(
          workerSteps('deai-checker', [
            step.postAndWait('@coordinator [escalate] 3-Strike on sec-04: contractor report tone persists after 3 rounds'),
            step.toolResponse(),
          ])
        ),
        {}
      );
      assert.deepEqual(
        h.evaluate(
          workerSteps('deai-checker', [
            step.postAndWait('@style-builder [query] confirm whether canonical term "message-passing layer" allows hyphenation'),
            step.toolResponse(),
          ])
        ),
        {}
      );
      const ticketSteps = workerSteps('deai-checker', [
        step.postAndWait('@style-builder [ticket] add newly observed synonym variant to terminology-glossary.json'),
        step.toolResponse(),
      ]);
      assert.equal(h.evaluate(ticketSteps).decision, 'continue', 'ticket turn without ticket JSON must block');
      writeRel(h.cwd, 'work/blackboard/tickets/deai-checker-term-01.json', {
        ticket_id: 'deai-checker-term-01',
        requester: 'deai-checker',
        target_role: 'style-builder',
        mode: 'ARTIFACT_UPDATE',
        hop_ttl: 2,
        hops_used: 1,
        status: 'OPEN',
      });
      assert.deepEqual(h.evaluate(ticketSteps), {});
    } finally {
      h.cleanup();
    }
  });
});

// ============================================================================
// Card 11: Stage 2b Shift-Left Outline Pre-Review Loop & 3-Zone PASS_B_READY
// ============================================================================

describe('Card 11: Stage 2b outline pre-review state machine & 3-zone PASS_B_READY gate', () => {
  // Value: protects=outline-planner/sim-critic/critic-checker pre-review tokens & 05-outline/audit/outline-prereview.md gate; fails_when=PREREVIEW_PASS requires Stage-3 triage-report or skips outline-prereview.md; why_new=Stage 2b pre-review loop; seam=none; no_claim=live multi-agent chat
  test('READY_FOR_PREREVIEW -> PREREVIEW_READY -> PREREVIEW_REVISE / PREREVIEW_PASS enforces 05-outline/audit/outline-prereview.md without Stage 3 coupling', () => {
    const ownH = makeOwnershipHarness('f2-prerev-own-', 'init');
    try {
      assert.equal(ownH.check('critic-checker', 'work/05-outline/audit/outline-prereview.md').allowed, true);
      assert.equal(ownH.check('outline-planner', 'work/05-outline/audit/outline-prereview.md').allowed, false);
      assert.equal(ownH.check('sim-critic-1', 'work/05-outline/audit/outline-prereview.md').allowed, false);
      assert.equal(ownH.check('latex-typesetter', 'deliverables/Sample Paper paper/main.tex').allowed, true);
      assert.equal(ownH.check('draft-writer-1', 'deliverables/Sample Paper paper/main.tex').allowed, false);
      assert.equal(ownH.check('paper-reviser-1', 'deliverables/Sample Paper paper/main.tex').allowed, false);
      assert.equal(ownH.check('outline-planner', 'deliverables/Sample Paper paper/main.tex').allowed, false);
    } finally {
      ownH.cleanup();
    }

    const h = makeStopHarness('f2-prerev-stop-');
    try {
      // 1. outline-planner: OUTLINE_STATUS: READY_FOR_PREREVIEW requires 4 outline files
      const outlineTurn = workerSteps('outline-planner', [
        step.postAndWait('@sim-critic-1 @sim-critic-2 OUTLINE_STATUS: READY_FOR_PREREVIEW 200-line blueprint ready'),
        step.toolResponse(),
      ]);
      assert.equal(h.evaluate(outlineTurn).decision, 'continue');
      materialize(h.cwd, [
        'work/05-outline/output/outline-blueprint.md',
        'work/05-outline/output/section-task-cards.json',
        'work/05-outline/output/global-macros.tex',
        'work/05-outline/output/claim-evidence-map.json',
      ]);
      assert.deepEqual(h.evaluate(outlineTurn), {});

      // 2. sim-critic: CRITIC_STATUS: PREREVIEW_READY requires critics/*.json
      const criticTurn = workerSteps('sim-critic-1', [
        step.postAndWait('@critic-checker CRITIC_STATUS: PREREVIEW_READY wrote prereview-critic-1.json'),
        step.toolResponse(),
      ]);
      assert.equal(h.evaluate(criticTurn).decision, 'continue');
      writeRel(h.cwd, 'work/08-reviews/critics/prereview-critic-1.json', { mode: 'prereview', issues: [] });
      assert.deepEqual(h.evaluate(criticTurn), {});

      // 3. critic-checker: PREREVIEW_REVISE & PREREVIEW_PASS require 05-outline/audit/outline-prereview.md
      const ccRevise = workerSteps('critic-checker', [
        step.postAndWait('@outline-planner VERDICT: PREREVIEW_REVISE merge fragmented contributions C3 & C4'),
        step.toolResponse(),
      ]);
      const ccPass = workerSteps('critic-checker', [
        step.postAndWait('@outline-planner [done] VERDICT: PREREVIEW_PASS storyline unified'),
        step.toolResponse(),
      ]);
      assert.equal(h.evaluate(ccRevise).decision, 'continue', 'missing outline-prereview.md must block PREREVIEW_REVISE');
      assert.equal(h.evaluate(ccPass).decision, 'continue', 'missing outline-prereview.md must block PREREVIEW_PASS');

      writeRel(h.cwd, 'work/05-outline/audit/outline-prereview.md', '# Stage 2b Outline Pre-Review\nVERDICT: PREREVIEW_PASS\n');
      assert.deepEqual(h.evaluate(ccRevise), {}, 'PREREVIEW_REVISE passes with outline-prereview.md alone');
      assert.deepEqual(h.evaluate(ccPass), {}, 'PREREVIEW_PASS passes without Stage 3 triage-report.md');

      // Guard: Stage 3 VERDICT: PASS must STILL block if Stage 3 triage-report.md / actionable-tickets.json are missing!
      const stage3PassAttempt = workerSteps('critic-checker', [
        step.postAndWait('@paper-reviser-1 VERDICT: PASS'),
        step.toolResponse(),
      ]);
      assert.equal(h.evaluate(stage3PassAttempt).decision, 'continue', 'outline-prereview.md must NOT unlock Stage 3 VERDICT: PASS');

      // Anti-impersonation + 3-Strike + consult cells for outline_prereview
      assert.equal(
        h.evaluate(
          workerSteps('sim-critic-1', [step.postAndWait('@outline-planner VERDICT: PREREVIEW_PASS'), step.toolResponse()], {
            skillRole: 'critic-checker',
          })
        ).decision,
        'continue'
      );
      assert.deepEqual(
        h.evaluate(
          workerSteps('critic-checker', [
            step.postAndWait('@coordinator [escalate] 3-Strike on Stage 2b outline pre-review'),
            step.toolResponse(),
          ])
        ),
        {}
      );
      assert.deepEqual(
        h.evaluate(
          workerSteps('outline-planner', [
            step.postAndWait('@lit-researcher [query] check collision for proposed module name "SpectralGate"'),
            step.toolResponse(),
          ])
        ),
        {}
      );
      writeRel(h.cwd, 'work/blackboard/tickets/outline-planner-cite-01.json', {
        ticket_id: 'outline-planner-cite-01',
        mode: 'ARTIFACT_UPDATE',
        hop_ttl: 2,
        hops_used: 1,
      });
      assert.deepEqual(
        h.evaluate(
          workerSteps('outline-planner', [
            step.postAndWait('@lit-researcher [ticket] add canonical baseline citation to references.bib'),
            step.toolResponse(),
          ])
        ),
        {}
      );

      // 4. latex-typesetter PASS_B_READY accepts top-level deliverables/<title> paper/ without work/deliverables/
      writeRel(h.cwd, 'work/07-latex/pass-b/build/main.tex', '\\documentclass{article}\n\\begin{document}Hi\\end{document}\n');
      const passBTurn = workerSteps('latex-typesetter', [
        step.postAndWait('@latex-checker [done] LATEX_STATUS: PASS_B_READY staged to deliverables/'),
        step.toolResponse(),
      ]);
      assert.equal(h.evaluate(passBTurn).decision, 'continue', 'PASS_B_READY without any deliverables must block');
      writeRel(h.cwd, 'deliverables/Graph Scaling A Study paper/main.tex', '\\documentclass{article}\n');
      assert.deepEqual(h.evaluate(passBTurn), {}, 'top-level deliverables/ satisfies PASS_B_READY');
    } finally {
      h.cleanup();
    }
  });
});

// ============================================================================
// Card 12: `init-workspace` Path Stability & `stage-deliverable` Clean-Room Export
// ============================================================================

describe('Card 12: init-workspace resources-manifest lock & stage-deliverable SHA-256 / security guards', () => {
  // Value: protects=clean <locked_paper_folder_name> export, .aux/.bbl/.log stripping, .cls/.sty SHA-256 match, and symlink/traversal rejection; fails_when=title edit renames folder, .bbl leaks, tampered .sty passes, or symlink escapes cwd; why_new=9th CLI subcommand; seam=none; no_claim=Overleaf cloud compile
  test('sanitizePaperFolderName & initWorkspace lock locked_paper_folder_name across subsequent title edits', () =>
    withTmp('f2-init-lock-', (cwd) => {
      assert.equal(sanitizePaperFolderName('Graph Scaling: A Study?'), 'Graph Scaling A Study paper');
      assert.equal(sanitizePaperFolderName('CON'), 'Manuscript paper');
      assert.equal(sanitizePaperFolderName('aux.tex'), 'Manuscript paper');
      assert.equal(sanitizePaperFolderName('constructor'), 'Manuscript paper');
      assert.equal(sanitizePaperFolderName('prototype'), 'Manuscript paper');
      assert.equal(sanitizePaperFolderName('__proto__'), 'proto paper');
      assert.equal(sanitizePaperFolderName('   ...   '), 'Manuscript paper');

      const first = initWorkspace({ cwd, title: 'Graph Scaling: A Study?' });
      assert.equal(first.ok, true);
      assert.equal(fs.statSync(path.join(cwd, 'work', '05-outline', 'audit')).isDirectory(), true);
      assert.equal(fs.statSync(path.join(cwd, 'deliverables')).isDirectory(), true);
      assert.equal(fs.statSync(path.join(cwd, 'work', 'deliverables', 'latex-source')).isDirectory(), true);

      const rm1 = JSON.parse(fs.readFileSync(first.resourcesManifestPath, 'utf8'));
      assert.equal(rm1.schema_version, '1.2.0');
      assert.equal(rm1.locked_paper_folder_name, 'Graph Scaling A Study paper');

      // Second call with a revised title updates state.json.title, NEVER renaming locked_paper_folder_name
      initWorkspace({ cwd, title: 'Completely Rewritten Camera-Ready Title' });
      const st2 = JSON.parse(fs.readFileSync(first.statePath, 'utf8'));
      const rm2 = JSON.parse(fs.readFileSync(first.resourcesManifestPath, 'utf8'));
      assert.equal(st2.title, 'Completely Rewritten Camera-Ready Title');
      assert.equal(rm2.locked_paper_folder_name, 'Graph Scaling A Study paper');

      // Explicit --force resets the lock to the new title
      initWorkspace({ cwd, title: 'Forced Fresh Title', force: true });
      const rm3 = JSON.parse(fs.readFileSync(first.resourcesManifestPath, 'utf8'));
      assert.equal(rm3.locked_paper_folder_name, 'Forced Fresh Title paper');
    }));

  test('stage-deliverable verifies .cls/.sty/.bst SHA-256, strips build garbage, writes 4-sec delivery note & 7-sec glossary, and blocks tampered templates', () =>
    withTmp('f2-stage-ok-', (cwd) => {
      initWorkspace({ cwd, title: 'Graph Scaling: A Study?' });

      const styContent = '% Official NeurIPS 2025 Style\n\\NeedsTeXFormat{LaTeX2e}\n\\ProvidesPackage{neurips_2025}\n';
      const bstContent = '% Official plainnat bst\nENTRY { author title year }{}{}\n';
      writeRel(cwd, 'inputs/template/neurips_2025.sty', styContent);
      writeRel(cwd, 'inputs/template/plainnat.bst', bstContent);

      // Build dir with identical .sty, clean .tex + section + figure + compiled paper.pdf + 8 garbage artifacts
      const buildBase = 'work/07-latex/pass-b/build';
      writeRel(cwd, `${buildBase}/neurips_2025.sty`, styContent);
      writeRel(
        cwd,
        `${buildBase}/main.tex`,
        [
          '\\documentclass{article}',
          '\\usepackage{neurips_2025}',
          '\\providecommand{\\authorcheck}[1]{\\textbf{#1}}',
          '\\begin{document}',
          '\\input{sections/sec-01-intro}',
          '\\bibliography{references}',
          '\\end{document}',
        ].join('\n') + '\n'
      );
      writeRel(
        cwd,
        `${buildBase}/sections/sec-01-intro.tex`,
        '\\section{Introduction}\nSupported by grant \\authorcheck{TBD: Grant ID 6240001}.\n% \\authorcheck{commented out}\n'
      );
      writeRel(cwd, `${buildBase}/figures/arch.pdf`, '%PDF-1.5 figure\n');
      writeRel(cwd, `${buildBase}/paper.pdf`, '%PDF-1.5 compiled paper\n');
      for (const garbage of [
        'main.aux',
        'main.log',
        'main.out',
        'main.bbl',
        'main.blg',
        'main.synctex.gz',
        'main.fdb_latexmk',
        'main.fls',
      ]) {
        writeRel(cwd, `${buildBase}/${garbage}`, 'garbage\n');
      }
      writeRel(cwd, 'work/04-literature/references.bib', '@inproceedings{vaswani2017attention,\n  title={{Attention} Is All You Need},\n  author={Vaswani, Ashish},\n  booktitle={NeurIPS},\n  year={2017}\n}\n');
      writeRel(cwd, 'work/02-style/output/terminology-glossary.json', {
        domain: 'Graph Neural Networks',
        preferred_terms: [{ canonical: 'message-passing layer', avoid_variants: ['MP layer'], notes: 'Spell out' }],
      });

      // Mutate state.title to prove stage-deliverable still uses locked_paper_folder_name
      const statePath = path.join(cwd, 'work', 'blackboard', 'state.json');
      const st = JSON.parse(fs.readFileSync(statePath, 'utf8'));
      st.title = 'Mutated Late Title';
      fs.writeFileSync(statePath, JSON.stringify(st));

      const res = stageDeliverable({ cwd });
      assert.equal(res.ok, true, JSON.stringify(res.errors));
      assert.equal(res.paperFolderName, 'Graph Scaling A Study paper');
      assert.equal(res.paperDir, 'deliverables/Graph Scaling A Study paper');
      assert.equal(res.templateChecksums.length, 2);
      assert.ok(res.templateChecksums.every((c) => c.verified === true && /^[0-9a-f]{64}$/.test(c.sha256)));
      assert.equal(res.strippedGarbageFiles.length, 8);
      assert.equal(res.pendingAuthorChecks.length, 1);
      assert.equal(res.pendingAuthorChecks[0].file, 'sections/sec-01-intro.tex');
      assert.equal(res.pendingAuthorChecks[0].line, 2);
      assert.equal(res.pendingAuthorChecks[0].content, 'TBD: Grant ID 6240001');

      const stagedRoot = path.join(cwd, 'deliverables', 'Graph Scaling A Study paper');
      for (const expectedFile of [
        'neurips_2025.sty',
        'plainnat.bst',
        'main.tex',
        'sections/sec-01-intro.tex',
        'figures/arch.pdf',
        'references.bib',
        'main.pdf',
      ]) {
        assert.equal(fs.existsSync(path.join(stagedRoot, ...expectedFile.split('/'))), true, `missing staged ${expectedFile}`);
      }
      for (const stripped of ['main.aux', 'main.log', 'main.out', 'main.bbl', 'main.blg', 'main.synctex.gz', 'main.fdb_latexmk', 'main.fls', 'paper.pdf']) {
        assert.equal(fs.existsSync(path.join(stagedRoot, stripped)), false, `garbage ${stripped} leaked into clean-room package`);
      }

      // Verify 4-section paper-delivery.md and 7-section terminology-glossary.md
      const deliveryMd = fs.readFileSync(path.join(cwd, res.deliveryNotePath), 'utf8');
      for (const heading of ['## 1. 成果与入口', '## 2. 已完成的验证', '## 3. 待处理事项及影响', '## 4. 继续使用']) {
        assert.ok(deliveryMd.includes(heading), `paper-delivery.md missing ${heading}`);
      }
      assert.ok(deliveryMd.includes('sections/sec-01-intro.tex:2'), 'paper-delivery.md must index pendingAuthorChecks file:line');
      assert.ok(deliveryMd.includes('TBD: Grant ID 6240001'));

      const glossaryMd = fs.readFileSync(path.join(cwd, res.glossaryOutputPath), 'utf8');
      for (let sec = 1; sec <= 7; sec++) {
        assert.match(glossaryMd, new RegExp(`^## ${sec}\\.\\s+`, 'm'), `terminology-glossary.md missing section ${sec}`);
      }
      assert.ok(glossaryMd.includes('message-passing layer'));
      assert.ok(glossaryMd.includes('MP layer'));

      // --keep-bbl preserves main.bbl when explicitly requested for arXiv
      const keepRes = stageDeliverable({ cwd, keepBbl: true });
      assert.equal(keepRes.ok, true);
      assert.equal(fs.existsSync(path.join(stagedRoot, 'main.bbl')), true);

      // Tamper with build/neurips_2025.sty -> must fail with ok: false and CLI exit code 1!
      writeRel(cwd, `${buildBase}/neurips_2025.sty`, `${styContent}\\setlength{\\textwidth}{7.2in}\n`);
      const tampered = stageDeliverable({ cwd });
      assert.equal(tampered.ok, false);
      assert.equal(tampered.tamperedTemplateFiles.length, 1);
      assert.equal(tampered.tamperedTemplateFiles[0].file, 'neurips_2025.sty');
      const cliTampered = runPaperCli(['stage-deliverable', '--cwd', cwd]);
      assert.equal(cliTampered.status, 1);
      assert.equal(cliTampered.json?.ok, false);
    }));

  test('stage-deliverable blocks ../ path traversal, read-only input/src target overwrite, and escaping symlinks/junctions with exit code 2', () =>
    withTmp('f2-stage-sec-', (outer) => {
      const cwd = path.join(outer, 'workspace');
      const outside = path.join(outer, 'outside-secret');
      fs.mkdirSync(outside, { recursive: true });
      fs.writeFileSync(path.join(outside, 'secret.tex'), 'TOP_SECRET\n');

      initWorkspace({ cwd, title: 'Sec Test' });
      writeRel(cwd, 'work/07-latex/pass-b/build/main.tex', '\\documentclass{article}\\begin{document}ok\\end{document}\n');

      // 1. Path traversal out of --cwd -> exit code 2
      assert.throws(() => stageDeliverable({ cwd, paperOutputRoot: '../outside-secret' }), (err) => err instanceof PaperToolsError && err.exitCode === 2);
      assert.equal(runPaperCli(['stage-deliverable', '--cwd', cwd, '--paper-output-root', '../outside-secret']).status, 2);
      assert.equal(runPaperCli(['stage-deliverable', '--cwd', cwd, '--bib', '../outside-secret/secret.tex']).status, 2);

      // 2. Forbid overwriting read-only user directories (inputs/, src/, data/, results/, .accept-paper-swarm/)
      for (const roTarget of ['inputs/staged', 'src/staged', 'data/staged', 'results/staged', `.${SLUG}/staged`]) {
        assert.throws(
          () => stageDeliverable({ cwd, paperOutputRoot: roTarget }),
          (err) => err instanceof PaperToolsError && err.exitCode === 2,
          `must reject read-only output root ${roTarget}`
        );
      }
      assert.equal(runPaperCli(['stage-deliverable', '--cwd', cwd, '--paper-output-root', 'inputs/template']).status, 2);

      // 3. Symlink / NTFS junction escaping workspace inside texDir -> exit code 2!
      const escapeLinkDir = path.join(cwd, 'work', '07-latex', 'pass-b', 'build', 'escaped-figs');
      fs.symlinkSync(outside, escapeLinkDir, process.platform === 'win32' ? 'junction' : 'dir');
      assert.equal(fs.lstatSync(escapeLinkDir).isSymbolicLink(), true);
      assert.throws(
        () => stageDeliverable({ cwd }),
        (err) => err instanceof PaperToolsError && err.exitCode === 2,
        'escaping symlink/junction inside build dir must throw exitCode 2'
      );
      const cliSym = runPaperCli(['stage-deliverable', '--cwd', cwd]);
      assert.equal(cliSym.status, 2, `expected exit 2 on symlink escape, got ${cliSym.status}: ${cliSym.stdout}`);
    }));
});

// ============================================================================
// `template-probe` & `log-audit` Flow 2 Upgrades
// ============================================================================

describe('Flow 2 template-probe & log-audit upgrades', () => {
  test('template-probe detects elsevier-cas (sc vs dc), IEEEtran subfig_caption_false, venue_source/limit_source, --author-info & dummy authors', () =>
    withTmp('f2-probe-', (root) => {
      // 1. cas-sc.cls (single column) & cas-dc.cls (double column) + [pos=htbp]
      const scDir = path.join(root, 'cas-sc-proj');
      writeRel(scDir, 'inputs/template/cas-sc.cls', '% Elsevier CAS single column\n');
      writeRel(
        scDir,
        'inputs/template/main.tex',
        '\\documentclass[a4paper]{cas-sc}\n\\author{First Author}\n\\affiliation{organization={Sample Institute}}\n\\email{author@example.com}\n\\begin{document}\\end{document}\n'
      );
      writeRel(scDir, 'inputs/author-info.md', '# Authors\n- Alice Zhang | Tsinghua University <alice@tsinghua.edu.cn>\n# Grants\n- NSFC-6240001\n');
      const scRes = templateProbe({
        cwd: scDir,
        authorInfoPath: 'inputs/author-info.md',
        probeBinaries: false,
      });
      assert.equal(scRes.ok, true);
      assert.equal(scRes.profile.venue_id, 'elsevier-cas');
      assert.equal(scRes.profile.layout_columns, 'single');
      assert.equal(scRes.profile.float_placement_syntax, 'cas_pos_keyval');
      assert.equal(scRes.profile.venue_source, 'user-specified');
      assert.equal(scRes.profile.limit_source, 'estimated_budget');
      assert.equal(scRes.profile.author_info.present, true);
      assert.ok(scRes.profile.author_info.confirmed_authors.includes('Alice Zhang'));
      assert.ok(scRes.profile.author_info.emails.includes('alice@tsinghua.edu.cn'));
      assert.ok(scRes.profile.author_info.anonymization_terms.includes('NSFC-6240001'));
      assert.ok(scRes.profile.template_dummy_authors.length >= 2, JSON.stringify(scRes.profile.template_dummy_authors));

      const dcDir = path.join(root, 'cas-dc-proj');
      writeRel(dcDir, 'inputs/template/cas-dc.cls', '% Elsevier CAS double column\n');
      writeRel(dcDir, 'inputs/template/main.tex', '\\documentclass[review]{cas-dc}\n\\begin{document}\\end{document}\n');
      const dcRes = templateProbe({ cwd: dcDir, probeBinaries: false });
      assert.equal(dcRes.profile.venue_id, 'elsevier-cas');
      assert.equal(dcRes.profile.layout_columns, 'double');
      assert.equal(dcRes.profile.double_blind, true);
      assert.equal(dcRes.profile.float_placement_syntax, 'cas_pos_keyval');

      // 2. IEEEtran -> subfig_caption_false + natbib banned
      const ieeeDir = path.join(root, 'ieee-proj');
      writeRel(ieeeDir, 'inputs/template/IEEEtran.cls', '% IEEEtran\n');
      writeRel(ieeeDir, 'inputs/template/main.tex', '\\documentclass[conference]{IEEEtran}\n\\begin{document}\\end{document}\n');
      const ieeeRes = templateProbe({ cwd: ieeeDir, probeBinaries: false });
      assert.equal(ieeeRes.profile.venue_id, 'ieee');
      assert.equal(ieeeRes.profile.preferred_subfig_package, 'subfig_caption_false');
      assert.ok(ieeeRes.profile.banned_packages.includes('natbib'));

      // 3. No template + --field-reference -> venue_source='field-reference', limit_source='estimated_budget'; NeurIPS -> 'official'
      const refDir = path.join(root, 'ref-proj');
      fs.mkdirSync(refDir, { recursive: true });
      const refRes = templateProbe({ cwd: refDir, fieldReference: 'ICLR 2026', probeBinaries: false });
      assert.equal(refRes.profile.effective_venue, 'ICLR 2026');
      assert.equal(refRes.profile.venue_source, 'field-reference');
      assert.equal(refRes.profile.limit_source, 'estimated_budget');

      const nipsDir = path.join(root, 'nips-proj');
      writeRel(nipsDir, 'inputs/template/neurips_2025.sty', '% NeurIPS\n');
      const nipsRes = templateProbe({ cwd: nipsDir, probeBinaries: false });
      assert.equal(nipsRes.profile.venue_id, 'neurips');
      assert.equal(nipsRes.profile.limit_source, 'official');
      assert.equal(nipsRes.profile.max_main_pages, 9);

      // parseAuthorInfo JSON format
      const authJson = writeRel(nipsDir, 'authors.json', {
        authors: [{ name: 'Grace Hopper', affiliation: 'Yale University', email: 'grace@yale.edu' }],
        grants: ['ONR-N00014'],
      });
      const parsedJson = parseAuthorInfo(authJson);
      assert.deepEqual(parsedJson.confirmed_authors, ['Grace Hopper']);
      assert.deepEqual(parsedJson.affiliations, ['Yale University']);
      assert.deepEqual(parsedJson.emails, ['grace@yale.edu']);
    }));

  test('log-audit hard-blocks Float too large, Too many unprocessed floats, and Package caption Unsupported document class', () =>
    withTmp('f2-log-', (dir) => {
      const badLog = writeRel(
        dir,
        'bad.log',
        [
          'This is pdfTeX, Version 3.141592653',
          'Package caption Warning: Unsupported document class (or package) detected,',
          'usage of the caption package is not recommended.',
          'LaTeX Warning: Float too large for page by 24.65pt on input line 188.',
          '! LaTeX Error: Too many unprocessed floats.',
          'l.240 \\begin{figure}[htbp]',
          'LaTeX Font Warning: Font shape `OT1/cmr/bx/sc\' undefined',
          'Output written on main.pdf (9 pages, 120000 bytes).',
        ].join('\n') + '\n'
      );
      const res = logAudit({ logPath: badLog, cwd: dir });
      assert.equal(res.ok, false);
      assert.ok(res.floatIssues.some((f) => f.kind === 'float_too_large' && f.overflowPt === 24.65 && f.sourceLine === 188));
      assert.ok(res.floatIssues.some((f) => f.kind === 'too_many_unprocessed_floats'));
      assert.ok(res.latexErrors.some((e) => /Too many unprocessed floats/i.test(e.message)));
      assert.ok(res.packageConflicts.some((p) => p.package === 'caption'));
      assert.ok(res.warnings.some((w) => /Font shape/i.test(w)));

      // Clean log with only a font warning remains ok: true
      const fontOnlyLog = writeRel(
        dir,
        'font-only.log',
        'LaTeX Font Warning: Font shape `OT1/cmr/bx/sc\' undefined\nOutput written on main.pdf (8 pages, 90000 bytes).\n'
      );
      const cleanRes = logAudit({ logPath: fontOnlyLog, cwd: dir });
      assert.equal(cleanRes.ok, true);
      assert.equal(cleanRes.warnings.length, 1);
    }));
});

// ============================================================================
// Card 13: `manuscript-lint` All 7 Deterministic Sub-Engines + ReDoS + Manuals
// ============================================================================

describe('Card 13: manuscript-lint 7 deterministic engines, <200ms 45KB ReDoS & 19-skill manual checks', () => {
  // Value: protects=dual-mode \authorcheck, abstract/body & --task-card acronym FSM, avoid_variants, D1-D5, M1-M7, T1-T10, and double-blind acks/dummy-author gates; fails_when=prose math/tables false-trigger M1/M2, abstract expansion leaks to body, or 45KB payload exceeds 200ms; why_new=Flow 2 static engine; seam=none; no_claim=semantic naturalness

  test('Engine 1: controlled \\authorcheck{TBD:...} passes default mode, blocks under --strict-submission, and bare TODO / workflow filenames always block', () =>
    withTmp('f2-lint-e1-', (dir) => {
      const cleanWithAuthorcheck = writeRel(
        dir,
        'sec-01-intro.tex',
        [
          '\\providecommand{\\authorcheck}[1]{\\textcolor{orange}{\\textbf{#1}}}',
          '\\section{Introduction}',
          'We evaluate our approach on standard benchmarks.',
          'This study is supported by \\authorcheck{TBD: Institutional IRB Approval ID}.',
        ].join('\n') + '\n'
      );

      // Default mode: \authorcheck{TBD:...} is extracted into pendingAuthorChecks[] and does NOT trigger bare TBD!
      const normal = manuscriptLint({ texPaths: [cleanWithAuthorcheck], cwd: dir });
      assert.equal(normal.ok, true, JSON.stringify(normal.errors));
      assert.equal(normal.pendingAuthorChecks.length, 1);
      assert.equal(normal.pendingAuthorChecks[0].line, 4);
      assert.equal(normal.pendingAuthorChecks[0].content, 'TBD: Institutional IRB Approval ID');
      assert.deepEqual(normal.bodyCleanlinessViolations, []);

      // Submission mode (--strict-submission): unresolved \authorcheck becomes a blocking error
      const strict = manuscriptLint({ texPaths: [cleanWithAuthorcheck], strictSubmission: true, cwd: dir });
      assert.equal(strict.ok, false);
      assert.ok(strict.bodyCleanlinessViolations.some((v) => v.kind === 'unresolved_authorcheck' && v.line === 4));
      assert.equal(runPaperCli(['manuscript-lint', '--cwd', dir, '--tex', 'sec-01-intro.tex', '--strict-submission']).status, 1);

      // Bare TODO/FIXME/PLACEHOLDER, CJK placeholders, and workflow filename leaks always block even in normal mode
      const dirty = writeRel(
        dir,
        'sec-dirty.tex',
        [
          '\\section{Method}',
          'We refine the encoder TODO and [INSERT CITATION] here.',
          'Metric values match frozen-metrics.json and section-task-cards.json.',
          '此处占位，根据任务卡补充实验分析。',
        ].join('\n') + '\n'
      );
      const dirtyRes = manuscriptLint({ texPaths: [dirty], cwd: dir });
      assert.equal(dirtyRes.ok, false);
      const kinds = new Set(dirtyRes.bodyCleanlinessViolations.map((v) => v.kind));
      assert.ok(kinds.has('unfinished_placeholder'));
      assert.ok(kinds.has('bracket_placeholder'));
      assert.ok(kinds.has('workflow_filename_leak'));
      assert.ok(kinds.has('cjk_placeholder'));
      assert.ok(kinds.has('workflow_meta_leak'));
    }));

  test('Engine 2: reading-order abstract/body independent acronym FSM + --task-card shard contract', () =>
    withTmp('f2-lint-e2-', (dir) => {
      // 1. Expanding GAR in abstract does NOT waive first expansion in body!
      const absExpandOnly = writeRel(
        dir,
        'main-unexp.tex',
        [
          '\\documentclass{article}',
          '\\begin{document}',
          '\\begin{abstract}',
          'We propose Graph Attention Routing (GAR). GAR reduces latency.',
          '\\end{abstract}',
          '\\section{Introduction}',
          'In practice, GAR scales to large graphs on GPU and LLM workloads.',
          '\\end{document}',
        ].join('\n') + '\n'
      );
      const r1 = manuscriptLint({ texPaths: [absExpandOnly], cwd: dir });
      assert.equal(r1.ok, false);
      assert.ok(
        r1.acronymViolations.some((v) => v.acronym === 'GAR' && v.scope === 'body' && v.kind === 'unexpanded_first_use' && v.severity === 'error'),
        JSON.stringify(r1.acronymViolations)
      );

      // 2. Independent expansion once in abstract + once in body + reuse in both + allowlist (GPU, LLM) -> clean!
      const cleanDual = writeRel(
        dir,
        'main-clean.tex',
        [
          '\\documentclass{article}',
          '\\begin{document}',
          '\\begin{abstract}',
          'We propose Graph Attention Routing (GAR). GAR improves accuracy on GPU.',
          '\\end{abstract}',
          '\\section{Introduction}',
          'We introduce Graph Attention Routing (GAR) for LLM inference. GAR is fast.',
          '\\end{document}',
        ].join('\n') + '\n'
      );
      const r2 = manuscriptLint({ texPaths: [cleanDual], cwd: dir });
      assert.equal(r2.ok, true, JSON.stringify(r2.errors));
      assert.deepEqual(r2.acronymViolations, []);

      // 3. Duplicate expansion, bare-before-expansion, and single-use acronym warning
      const mixed = writeRel(
        dir,
        'sec-02-related.tex',
        [
          '\\section{Related Work}',
          'Prior work uses HGN before defining Hierarchical Graph Network (HGN).',
          'Later, Hierarchical Graph Network (HGN) is expanded a second time.',
          'We also mention Spectral Node Filtering (SNF) only once.',
        ].join('\n') + '\n'
      );
      const r3 = manuscriptLint({ texPaths: [mixed], cwd: dir });
      assert.equal(r3.ok, false);
      assert.ok(r3.acronymViolations.some((v) => v.acronym === 'HGN' && v.kind === 'unexpanded_first_use' && v.severity === 'error'));
      assert.ok(r3.acronymViolations.some((v) => v.acronym === 'HGN' && v.kind === 'duplicate_expansion' && v.severity === 'error'));
      assert.ok(r3.acronymViolations.some((v) => v.acronym === 'SNF' && v.kind === 'single_use_acronym' && v.severity === 'warning'));

      // 4. --task-card acronym_registry shard contract
      const taskCard = writeRel(dir, 'section-task-cards.json', {
        acronym_registry: [{ acronym: 'GAR', full_name: 'Graph Attention Routing', first_expand_in: 'sec-01-intro' }],
        sections: [
          { section_id: 'sec-01-intro', output_file: 'sections/sec-01-intro.tex' },
          { section_id: 'sec-03-method', output_file: 'sections/sec-03-method.tex' },
        ],
      });
      const methodClean = writeRel(dir, 'sections/sec-03-method.tex', '\\section{Method}\nGAR aggregates neighbor features.\n');
      assert.equal(manuscriptLint({ texPaths: [methodClean], taskCardPath: taskCard, cwd: dir }).ok, true, 'non-owner shard may use bare GAR');

      const methodReexpand = writeRel(
        dir,
        'sections/sec-03-method.tex',
        '\\section{Method}\nGraph Attention Routing (GAR) aggregates neighbor features.\n'
      );
      const rMethodDup = manuscriptLint({ texPaths: [methodReexpand], taskCardPath: taskCard, cwd: dir });
      assert.equal(rMethodDup.ok, false);
      assert.ok(rMethodDup.acronymViolations.some((v) => v.kind === 'duplicate_expansion' && v.acronym === 'GAR'));

      const introUnexp = writeRel(dir, 'sections/sec-01-intro.tex', '\\section{Introduction}\nGAR improves accuracy.\n');
      const rIntroUnexp = manuscriptLint({ texPaths: [introUnexp], taskCardPath: taskCard, cwd: dir });
      assert.equal(rIntroUnexp.ok, false);
      assert.ok(rIntroUnexp.acronymViolations.some((v) => v.kind === 'unexpanded_first_use' && v.acronym === 'GAR'));
    }));

  test('Engine 3: --glossary avoid_variants catches forbidden variants while protecting case-only canonical "AdamW" from self-matching', () =>
    withTmp('f2-lint-e3-', (dir) => {
      const glossary = writeRel(dir, 'terminology-glossary.json', {
        preferred_terms: [
          { canonical: 'AdamW', avoid_variants: ['adamw', 'Adam-W'] },
          { canonical: 'message-passing layer', avoid_variants: ['MP layer', 'graph conv step'] },
        ],
      });
      const good = writeRel(dir, 'good.tex', '\\section{Setup}\nWe optimize each message-passing layer with AdamW.\n');
      const goodRes = manuscriptLint({ texPaths: [good], glossaryPath: glossary, cwd: dir });
      assert.equal(goodRes.ok, true, JSON.stringify(goodRes.errors));
      assert.deepEqual(goodRes.terminologyViolations, []);

      const bad = writeRel(dir, 'bad.tex', '\\section{Setup}\nWe train each MP layer with adamw and Adam-W.\n');
      const badRes = manuscriptLint({ texPaths: [bad], glossaryPath: glossary, cwd: dir });
      assert.equal(badRes.ok, false);
      assert.equal(badRes.terminologyViolations.length, 3);
    }));

  test('Engine 4: D1–D5 catches report/audit/disclaimer tone, PPT bold bullets, >=4 mechanical transitions (never <4), and 60+ AI plastic words', () =>
    withTmp('f2-lint-e4-', (dir) => {
      const d12345 = writeRel(
        dir,
        'bad-deai.tex',
        [
          '\\section{Results}',
          'In this report, below is a breakdown of key takeaways.',
          'Upon inspecting the source code, verified against the CSV logs, the split is clean.',
          'To address potential reviewer concerns, this should not be over-interpreted as universal.',
          '\\begin{itemize}',
          '\\item \\textbf{Efficiency:} Fast training.',
          '\\end{itemize}',
          'Our holistic framework unleashes a paradigm shift and paves the way for future work.',
          'Overall, these results underscore the effectiveness of our design.',
        ].join('\n') + '\n'
      );
      const res = manuscriptLint({ texPaths: [d12345], cwd: dir });
      assert.equal(res.ok, false);
      const kinds = new Set(res.deaiViolations.map((v) => `${v.kind}:${v.severity}`));
      assert.ok(kinds.has('D1_report_tone:error'));
      assert.ok(kinds.has('D2_code_audit_tone:error'));
      assert.ok(kinds.has('D3_prompt_disclaimer_tone:error'));
      assert.ok(kinds.has('D3_prompt_disclaimer_tone:warning'));
      assert.ok(kinds.has('D4_ppt_bold_bullet:error'));
      assert.ok(kinds.has('D4_paragraph_end_slogan:warning'));
      assert.ok(kinds.has('D5_ai_plastic_word:error'));
      assert.ok(kinds.has('D5_ai_plastic_word:warning'));

      // D4 transition threshold: 3 sentence-initial transitions -> 0 D4_mechanical_transitions; 4 across 4 paragraphs -> warning!
      const threeTrans = writeRel(
        dir,
        'three-trans.tex',
        '\\section{Analysis}\nFurthermore, A holds.\n\nMoreover, B holds.\n\nAdditionally, C holds.\n\nPlain sentence D.\n\nPlain sentence E.\n'
      );
      const rThree = manuscriptLint({ texPaths: [threeTrans], cwd: dir });
      assert.equal(rThree.deaiViolations.some((v) => v.kind === 'D4_mechanical_transitions'), false);

      const fourTrans = writeRel(
        dir,
        'four-trans.tex',
        '\\section{Analysis}\nFurthermore, A holds.\n\nMoreover, B holds.\n\nAdditionally, C holds.\n\nCrucially, D holds.\n'
      );
      const rFour = manuscriptLint({ texPaths: [fourTrans], cwd: dir });
      assert.equal(rFour.ok, true, 'D4 mechanical transitions is a warning, not a hard error');
      assert.equal(rFour.deaiViolations.some((v) => v.kind === 'D4_mechanical_transitions' && v.severity === 'warning'), true);
    }));

  test('Engine 5: M1–M7 prose & math operator rules with zero-line-offset buildProseView immunity for math/tables/code', () =>
    withTmp('f2-lint-e5-', (dir) => {
      // Clean LaTeX with math minus/arrows, tabular ---, upright \operatorname{softmax}, external "Table 2 of \cite{...}", and (a) (b)
      const cleanStyle = writeRel(
        dir,
        'clean-style.tex',
        [
          '\\section{Method}',
          'We compute $p = \\operatorname{softmax}(z - b)$ and $y \\to x$ using \\texttt{a -> b --- raw}.',
          '\\begin{equation}',
          '\\hat{y} = \\mathrm{argmax}_{c} \\operatorname{layernorm}(h_c), \\quad h_{\\text{softmax}} > 0',
          '\\end{equation}',
          '\\begin{table}[!htbp]',
          '\\caption{Comparison with baselines.}',
          '\\label{tab:comp}',
          '\\begin{tabular}{lc}',
          '\\toprule',
          'Method & Score \\\\',
          '\\midrule',
          '\\textbf{Ours} & --- \\\\',
          '\\bottomrule',
          '\\end{tabular}',
          '\\end{table}',
          'As shown in Table~\\ref{tab:comp} and Table 2 of \\cite{vaswani2017attention}, panels (a) (b) converge.',
        ].join('\n') + '\n'
      );
      const cleanView = buildProseView(fs.readFileSync(cleanStyle, 'utf8'));
      assert.equal(cleanView.split('\n').length, fs.readFileSync(cleanStyle, 'utf8').split('\n').length, 'buildProseView must preserve exact line count');
      const okRes = manuscriptLint({ texPaths: [cleanStyle], cwd: dir });
      assert.equal(okRes.ok, true, JSON.stringify(okRes.errors));
      assert.deepEqual(okRes.styleViolations, []);

      // Violations across M1..M7 + --allow-prose-bold downgrade
      const badStyle = writeRel(
        dir,
        'bad-style.tex',
        [
          '\\section{Analysis}',
          'Our encoder --- unlike prior work — scales well.',
          '\\textit{First}, we \\underline{highlight} a \\textbf{critical} bottleneck.',
          'We group nodes (see local cluster (level 2) details) (and edge weights).',
          'Features flow input -> hidden → output.',
          'However, it\'s clear that baselines don\'t generalize.',
          'See "fast mode" in Figure 3 and Table \\ref{tab:comp}.',
          'The gate is $g = softmax(Wx)$ with \\[ argmax_i s_i \\].',
        ].join('\n') + '\n'
      );
      const badRes = manuscriptLint({ texPaths: [badStyle], cwd: dir });
      assert.equal(badRes.ok, false);
      const rules = new Set(badRes.styleViolations.map((v) => `${v.rule}:${v.severity}`));
      assert.ok(rules.has('M1_prose_em_dash:error'));
      assert.ok(rules.has('M2_italic_fake_numbering:error'));
      assert.ok(rules.has('M2_prose_underline:error'));
      assert.ok(rules.has('M2_prose_bold:error'));
      assert.ok(rules.has('M3_nested_parens:error'));
      assert.ok(rules.has('M3_adjacent_parens:warning'));
      assert.ok(rules.has('M4_decorative_arrow:error'));
      assert.ok(rules.has('M5_informal_contraction:error'));
      assert.ok(rules.has('M6_straight_double_quote:warning'));
      assert.ok(rules.has('M6_hardcoded_number_ref:warning'));
      assert.ok(rules.has('M6_untied_ref:warning'));
      assert.ok(rules.has('M7_bare_multiletter_math_operator:error'));
      // Line-offset check: M7 bare softmax is on line 8!
      assert.ok(badRes.styleViolations.some((v) => v.rule === 'M7_bare_multiletter_math_operator' && v.line === 8));

      // --allow-prose-bold downgrades M2_prose_bold to warning; --strict-submission upgrades M6 to error
      const boldOnly = writeRel(dir, 'prose-bold.tex', '\\section{Method}\nWe introduce a \\textbf{key} estimator.\n');
      assert.equal(manuscriptLint({ texPaths: [boldOnly], allowProseBold: false, cwd: dir }).ok, false);
      const allowedBold = manuscriptLint({ texPaths: [boldOnly], allowProseBold: true, cwd: dir });
      assert.equal(allowedBold.ok, true);
      assert.ok(allowedBold.styleViolations.some((v) => v.rule === 'M2_prose_bold' && v.severity === 'warning'));

      const m6File = writeRel(dir, 'm6-strict.tex', '\\section{Method}\nSee "quoted" results in Figure 2.\n');
      assert.equal(manuscriptLint({ texPaths: [m6File], strictSubmission: false, cwd: dir }).ok, true);
      const m6Strict = manuscriptLint({ texPaths: [m6File], strictSubmission: true, cwd: dir });
      assert.equal(m6Strict.ok, false);
      assert.ok(m6Strict.styleViolations.some((v) => v.rule === 'M6_straight_double_quote' && v.severity === 'error'));
      assert.ok(m6Strict.styleViolations.some((v) => v.rule === 'M6_hardcoded_number_ref' && v.severity === 'error'));
    }));

  test('Engine 6: T1–T10 catches pseudo-booktabs, label-before-caption, float sizing/package conflicts, orphan labels, S-col headers, decimals, ↓ bold max & W/T/L sums', () =>
    withTmp('f2-lint-e6-', (dir) => {
      const badTables = writeRel(
        dir,
        'bad-tables.tex',
        [
          '\\documentclass[conference]{IEEEtran}',
          '\\usepackage{subcaption}',
          '\\usepackage{subfig}',
          '\\usepackage{algorithm2e}',
          '\\usepackage{algpseudocode}',
          '\\begin{document}',
          '\\section{Experiments}',
          '\\begin{figure}[t]',
          '\\caption{Caption placed above graphics.}',
          '\\includegraphics[width=0.9\\textwidth]{fig.pdf}',
          '\\end{figure}',
          '\\begin{table}[t]',
          '\\label{tab:early}',
          '\\resizebox{\\linewidth}{3cm}{%',
          '\\begin{tabular}{|l|S|c|c|}',
          '\\hline',
          'Method & Accuracy & RMSE $\\downarrow$ & W/T/L \\\\',
          '\\cline{1-4}',
          'A & 88.4 & 1.20 & 10/5/5 \\\\',
          'B & 89.12 & \\textbf{4.50} & 12/3/2 \\\\',
          'C & 90.5 & 2.10 & 8/6/6 \\\\',
          '\\hline',
          '\\end{tabular}}',
          '\\caption{Caption placed below tabular.}',
          '\\end{table}',
          '\\begin{table}[t]',
          '\\begin{longtable}{lc}',
          'X & Y \\\\',
          '\\end{longtable}',
          '\\end{table}',
          '\\end{document}',
        ].join('\n') + '\n'
      );
      const res = manuscriptLint({ texPaths: [badTables], cwd: dir });
      assert.equal(res.ok, false);
      const tfRules = new Set(res.tableFigureViolations.map((v) => `${v.rule}:${v.severity}`));
      assert.ok(tfRules.has('T1_pseudo_booktabs_vertical_rule:error'));
      assert.ok(tfRules.has('T1_pseudo_booktabs_hline:error'));
      assert.ok(tfRules.has('T2_label_before_caption:error'));
      assert.ok(tfRules.has('T2_missing_float_label:warning'));
      assert.ok(tfRules.has('T3_figure_caption_above:warning'));
      assert.ok(tfRules.has('T3_table_caption_below:warning'));
      assert.ok(tfRules.has('T4_single_col_float_textwidth:error'));
      assert.ok(tfRules.has('T4_non_proportional_resizebox:error'));
      assert.ok(tfRules.has('T4_boxed_longtable:error'));
      assert.ok(tfRules.has('T5_conflicting_subfig_packages:error'));
      assert.ok(tfRules.has('T5_ieee_caption_conflict:error'));
      assert.ok(tfRules.has('T5_conflicting_algorithm_packages:error'));
      assert.ok(tfRules.has('T6_orphan_float_label:error'));
      assert.ok(tfRules.has('T7_siunitx_s_column_header:error'));
      assert.ok(tfRules.has('T8_inconsistent_column_decimals:warning'));
      assert.ok(tfRules.has('T9_lower_is_better_bold_direction:warning'));
      assert.ok(tfRules.has('T10_wtl_row_sum_mismatch:warning'));

      // Elsevier CAS float placement check ([htbp] blocks, [pos=htbp] passes) + braced {Accuracy} in S col + bold min on RMSE ↓
      const casGood = writeRel(
        dir,
        'cas-good.tex',
        [
          '\\documentclass{cas-sc}',
          '\\begin{document}',
          '\\section{Results}',
          'See Table~\\ref{tab:ok}.',
          '\\begin{table}[pos=htbp]',
          '\\caption{Clean booktabs table.}',
          '\\label{tab:ok}',
          '\\begin{tabular}{lScc}',
          '\\toprule',
          'Method & {Accuracy} & RMSE $\\downarrow$ & W/T/L \\\\',
          '\\midrule',
          'Baseline & 88.40 & 2.35 & 8/6/6 \\\\',
          'Ours & 91.25 & \\textbf{1.15} & 14/4/2 \\\\',
          'Ablation & 89.10 & 1.80 & 10/5/5 \\\\',
          '\\bottomrule',
          '\\end{tabular}',
          '\\end{table}',
          '\\end{document}',
        ].join('\n') + '\n'
      );
      const casOk = manuscriptLint({ texPaths: [casGood], cwd: dir });
      assert.equal(casOk.ok, true, JSON.stringify(casOk.errors));
      assert.deepEqual(casOk.tableFigureViolations, []);

      const casBadFloat = writeRel(
        dir,
        'cas-bad.tex',
        '\\documentclass{cas-dc}\n\\begin{document}\\begin{figure}[htbp]\\includegraphics[width=0.9\\linewidth]{a.pdf}\\caption{x}\\label{fig:a}\\end{figure}Fig.~\\ref{fig:a}.\\end{document}\n'
      );
      const casBadRes = manuscriptLint({ texPaths: [casBadFloat], cwd: dir });
      assert.equal(casBadRes.ok, false);
      assert.ok(casBadRes.tableFigureViolations.some((v) => v.rule === 'T5_cas_float_placement_syntax'));

      // Single-shard orphan label warning + 3-col Win/Tie/Loss + unconditional resizebox warning + adjustbox longtable error
      const shardTf = writeRel(
        dir,
        'sec-04-shard.tex',
        [
          '\\section{Experiments}',
          '\\resizebox{\\linewidth}{!}{\\begin{tabular}{lccc}\\toprule Model & Win & Tie & Loss \\\\ \\midrule A & 10 & 5 & 5 \\\\ B & 12 & 2 & 2 \\\\ \\bottomrule\\end{tabular}}',
          '\\begin{adjustbox}{max width=\\linewidth}\\begin{longtable}{lc}\\toprule X & Y \\\\ \\bottomrule\\end{longtable}\\end{adjustbox}',
          '\\begin{figure}[t]\\includegraphics[width=0.8\\linewidth]{a.pdf}\\caption{Shard fig.}\\label{fig:shardonly}\\end{figure}',
        ].join('\n') + '\n'
      );
      const shardRes = manuscriptLint({ texPaths: [shardTf], cwd: dir });
      const shardRules = new Set(shardRes.tableFigureViolations.map((v) => `${v.rule}:${v.severity}`));
      assert.ok(shardRules.has('T4_unconditional_tabular_resizebox:warning'));
      assert.ok(shardRules.has('T4_boxed_longtable:error'));
      assert.ok(shardRules.has('T6_orphan_float_label:warning'));
      assert.ok(shardRules.has('T10_wtl_row_sum_mismatch:warning'));
    }));

  test('Engine 7: strongClaimScan advisory index, --double-blind Acknowledgments hard block, and --author-info leak & dummy-author guards', () =>
    withTmp('f2-lint-e7-', (dir) => {
      const authorInfo = writeRel(dir, 'author-info.json', {
        authors: [{ name: 'Clara Oswald', affiliation: 'Oxford Robotics Institute', email: 'clara@ox.ac.uk' }],
      });

      // 1. Double-blind blocks \section*{Acknowledgments} and author-info leaks (even inside % comments)
      const blindBad = writeRel(
        dir,
        'blind-bad.tex',
        [
          '\\section{Introduction}',
          'We prove a novel bound that significantly improves robustness.',
          '% internal draft by Clara Oswald',
          '\\section*{Acknowledgments}',
          'Supported by fellowship.',
        ].join('\n') + '\n'
      );
      const blindRes = manuscriptLint({ texPaths: [blindBad], doubleBlind: true, authorInfoPath: authorInfo, cwd: dir });
      assert.equal(blindRes.ok, false);
      assert.ok(blindRes.strongClaimScan.length >= 3);
      assert.ok(blindRes.anonymityLeaks.some((l) => l.kind === 'acknowledgments_in_double_blind'));
      assert.ok(blindRes.anonymityLeaks.some((l) => l.kind === 'author_term' && l.inComment === true));

      // 2. Single-blind (doubleBlind: false): dummy template authors block; missing confirmed author blocks; real confirmed author passes!
      const singleDummy = writeRel(
        dir,
        'single-dummy.tex',
        '\\author{First Author \\and Second Author}\n\\email{author@example.com}\n\\section{Intro}\nWe evaluate models.\n'
      );
      const dummyRes = manuscriptLint({ texPaths: [singleDummy], doubleBlind: false, cwd: dir });
      assert.equal(dummyRes.ok, false);
      assert.ok(dummyRes.dummyAuthorViolations.some((d) => d.kind === 'dummy_template_author'));

      const singleWrongAuthor = writeRel(dir, 'single-wrong.tex', '\\author{Unrelated Person}\n\\section{Intro}\nWe evaluate models.\n');
      const wrongRes = manuscriptLint({ texPaths: [singleWrongAuthor], doubleBlind: false, authorInfoPath: authorInfo, cwd: dir });
      assert.equal(wrongRes.ok, false);
      assert.ok(wrongRes.dummyAuthorViolations.some((d) => d.kind === 'missing_confirmed_author'));

      const singleConfirmed = writeRel(dir, 'single-ok.tex', '\\author{Clara Oswald}\n\\section{Intro}\nWe prove a novel theorem.\n');
      const okRes = manuscriptLint({ texPaths: [singleConfirmed], doubleBlind: false, authorInfoPath: authorInfo, cwd: dir });
      assert.equal(okRes.ok, true, JSON.stringify(okRes.errors));
      assert.ok(okRes.strongClaimScan.length >= 2, 'strongClaimScan is advisory and never sets ok=false');
    }));

  test('45KB adversarial ReDoS stress test across Flow 2 manuscript-lint engines finishes in < 200 ms', () =>
    withTmp('f2-redos-45k-', (dir) => {
      const para =
        'We evaluate Graph Attention Routing (GAR) with (nested (context) tokens) and $\\operatorname{softmax}(z_i)$ across multi-seed benchmarks. ';
      const bigProse = Array.from({ length: 340 }, (_, i) => (i % 10 === 0 ? `\n\nParagraph ${i}: ${para}` : para)).join('');
      const tableBlock = [
        '\\begin{table}[!htbp]',
        '\\caption{Large table.}',
        '\\label{tab:big}',
        '\\begin{tabular}{lccc}',
        '\\toprule',
        'Method & Acc & Loss $\\downarrow$ & W/T/L \\\\',
        '\\midrule',
        ...Array.from({ length: 30 }, (_, r) => `M${r} & 88.${10 + r} & 1.${20 + r} & 10/5/5 \\\\`),
        '\\bottomrule',
        '\\end{tabular}',
        '\\end{table}',
        'Table~\\ref{tab:big} summarizes results with \\authorcheck{TBD: Final Camera-Ready Seed}.',
      ].join('\n');
      const payload = `\\section{Experiments}\n${bigProse}\n${tableBlock}\n`;
      assert.ok(Buffer.byteLength(payload, 'utf8') >= 45000, `payload size ${Buffer.byteLength(payload, 'utf8')} < 45KB`);
      const texFile = writeRel(dir, 'adv-45k.tex', payload);

      // Warm up V8 JIT & file cache once so parallel runner does not measure cold compilation
      manuscriptLint({ texPaths: [texFile], cwd: dir });

      const yieldCpuBuf = new Int32Array(new SharedArrayBuffer(4));
      let res;
      let elapsedMs = Infinity;
      for (let attempt = 0; attempt < 8 && elapsedMs >= 200; attempt++) {
        if (attempt > 0) Atomics.wait(yieldCpuBuf, 0, 0, 200);
        const t0 = process.hrtime.bigint();
        res = manuscriptLint({ texPaths: [texFile], cwd: dir });
        elapsedMs = Math.min(elapsedMs, Number(process.hrtime.bigint() - t0) / 1e6);
      }

      assert.equal(typeof res.ok, 'boolean');
      assert.equal(res.pendingAuthorChecks.length, 1);
      assert.ok(elapsedMs < 200, `45KB Flow 2 manuscript-lint took ${elapsedMs.toFixed(2)} ms (budget < 200 ms)`);
    }));

  test('5 shared Flow 2 reference manuals & all 19 SKILL.md files pass validatePlugin and enforce zero personal paths', () => {
    const val = validatePlugin(PLUGIN_DIR);
    assert.equal(val.ok, true, `validatePlugin failed: ${val.errors.join('; ')}`);
    assert.equal(val.warnings.length, 0, `validatePlugin warnings: ${val.warnings.join('; ')}`);

    const refsDir = path.join(PLUGIN_DIR, 'skills', SLUG, 'references');
    const expectedManuals = {
      'academic-prose-and-expression.md': [/M1/, /M7/, /D1/, /D5/, /operatorname/],
      'rigor-and-writing-pitfalls.md': [/adopted/i, /modified/i, /proposed/i, /pp\b/],
      'figure-table-standards.md': [/booktabs/i, /adjustbox/i, /IEEEtran/i, /cas-sc|cas-dc|pos=/i],
      'iclr-review-defect-catalog.md': [/CAT-01/, /CAT-12/, /WRI-01/, /WRI-08/, /DOM-01/, /DOM-25/],
      'review-judgment-guide.md': [/severity_raw/, /confidence/, /upheld/, /dismissed/, /CAT-12/, /WRI-08/],
    };
    for (const [manual, patterns] of Object.entries(expectedManuals)) {
      const p = path.join(refsDir, manual);
      assert.equal(fs.existsSync(p), true, `missing ${manual}`);
      const txt = fs.readFileSync(p, 'utf8');
      assert.ok(txt.split('\n').length >= 100, `${manual} should be a comprehensive manual (>=100 lines)`);
      assert.doesNotMatch(txt, /\$PLUGIN_ROOT\b/, `${manual} must not use bare $PLUGIN_ROOT`);
      for (const re of patterns) assert.match(txt, re, `${manual} missing ${re}`);
    }

    // Negative validator check: removing any of the shared manuals causes validatePlugin to fail
    withTmp('f2-val-missing-manual-', (tmp) => {
      const clonedPlugin = path.join(tmp, 'plugin');
      fs.cpSync(PLUGIN_DIR, clonedPlugin, { recursive: true });
      fs.unlinkSync(path.join(clonedPlugin, 'skills', SLUG, 'references', 'iclr-review-defect-catalog.md'));
      const badVal = validatePlugin(clonedPlugin);
      assert.equal(badVal.ok, false);
      assert.ok(badVal.errors.some((e) => e.includes('iclr-review-defect-catalog.md')));
    });

    // Verify all 19 SKILL.md files (1 coordinator + 18 specialist roles) and deai-checker blind firewall
    const skillDirs = fs.readdirSync(path.join(PLUGIN_DIR, 'skills')).filter((d) =>
      fs.statSync(path.join(PLUGIN_DIR, 'skills', d)).isDirectory()
    );
    assert.equal(skillDirs.length, 19);
    const deaiSkill = fs.readFileSync(path.join(PLUGIN_DIR, 'skills', `${SLUG}-deai-checker`, 'SKILL.md'), 'utf8');
    assert.match(deaiSkill, /DEAI_VERDICT:\s*PASS\s*\|\s*REVISE/);
    assert.match(deaiSkill, /05-outline/);
    assert.match(deaiSkill, /08-reviews/);
    assert.match(deaiSkill, /manuscript-lint/);

    // Verify README & ARCHITECTURE document v1.2.0 deai-checker and stage-deliverable
    const readme = fs.readFileSync(path.join(REPO_ROOT, 'README.md'), 'utf8');
    const arch = fs.readFileSync(path.join(REPO_ROOT, 'ARCHITECTURE.md'), 'utf8');
    for (const term of ['deai-checker', 'stage-deliverable', 'authorcheck']) {
      assert.ok(readme.includes(term), `README.md missing ${term}`);
      assert.ok(arch.includes(term), `ARCHITECTURE.md missing ${term}`);
    }
  });
});

// ============================================================================
// CSO Round-1 Security & ReDoS Regressions (#144 -> #145)
// ============================================================================

describe('CSO Round-1 security & ReDoS regressions (#144)', () => {
  test('[CSO-120-01] CLI commands omitting --cwd anchor boundary to process.cwd() and reject ../outside_secret with exit code 2', () =>
    withTmp('f2-cso-01-', (outer) => {
      const proj = path.join(outer, 'proj');
      const outside = path.join(outer, 'outside');
      fs.mkdirSync(proj, { recursive: true });
      fs.mkdirSync(outside, { recursive: true });

      writeRel(proj, 'main.tex', '\\documentclass{article}\n\\begin{document}\nClean text.\n\\end{document}\n');
      writeRel(outside, 'outside_secret.md', '# Authors\n- Secret Person | Secret Lab <secret@example.org>\n');
      writeRel(outside, 'outside.log', 'Output written on main.pdf (5 pages).\n');
      writeRel(outside, 'outside.bib', '@article{k2024, title={T}, author={Doe, Jane}, journal={J}, year={2024}}\n');

      // Invoked from cwd=proj WITHOUT passing --cwd flag: all out-of-workspace paths must exit 2!
      const rLint = runPaperCli(['manuscript-lint', '--tex', 'main.tex', '--author-info', '../outside/outside_secret.md', '--double-blind'], {
        cwd: proj,
      });
      assert.equal(rLint.status, 2, `manuscript-lint without --cwd must reject ../author-info: ${rLint.stdout}`);

      const rProbe = runPaperCli(['template-probe', '--author-info', '../outside/outside_secret.md'], { cwd: proj });
      assert.equal(rProbe.status, 2, `template-probe without --cwd must reject ../author-info: ${rProbe.stdout}`);

      const rLog = runPaperCli(['log-audit', '--log', '../outside/outside.log'], { cwd: proj });
      assert.equal(rLog.status, 2, `log-audit without --cwd must reject ../log: ${rLog.stdout}`);

      const rCanon = runPaperCli(['bib-canonicalize', '--bib', '../outside/outside.bib', '--out', 'clean.bib'], { cwd: proj });
      assert.equal(rCanon.status, 2, `bib-canonicalize without --cwd must reject ../bib: ${rCanon.stdout}`);
    }));

  test('[CSO-120-02] stage-deliverable blocks pre-existing symlink / Windows Junction inside destination subdirectories with exit code 2 and zero write-through', () =>
    withTmp('f2-cso-02-', (outer) => {
      const cwd = path.join(outer, 'workspace');
      const outsideSink = path.join(outer, 'outside-sink');
      fs.mkdirSync(outsideSink, { recursive: true });

      initWorkspace({ cwd, title: 'Target Link Test' });
      writeRel(cwd, 'inputs/template/neurips_2025.sty', '% Official style\n');
      writeRel(cwd, 'work/07-latex/pass-b/build/main.tex', '\\documentclass{article}\n\\begin{document}\nHi\n\\end{document}\n');
      writeRel(cwd, 'work/07-latex/pass-b/build/figures/plot.pdf', '%PDF-1.5 plot\n');

      // Case A: deliverables/<paperFolderName>/figures is a pre-existing junction/symlink to outsideSink
      const paperDest = path.join(cwd, 'deliverables', 'Target Link Test paper');
      fs.mkdirSync(paperDest, { recursive: true });
      const linkedFigs = path.join(paperDest, 'figures');
      fs.symlinkSync(outsideSink, linkedFigs, process.platform === 'win32' ? 'junction' : 'dir');
      assert.equal(fs.lstatSync(linkedFigs).isSymbolicLink(), true);

      assert.throws(
        () => stageDeliverable({ cwd }),
        (err) => err instanceof PaperToolsError && err.exitCode === 2,
        'stageDeliverable must reject symlinked destination subdirectory with exitCode 2'
      );
      const cliOut = runPaperCli(['stage-deliverable', '--cwd', cwd]);
      assert.equal(cliOut.status, 2, `CLI must exit 2 on destination junction escape: ${cliOut.stdout}`);
      assert.equal(fs.existsSync(path.join(outsideSink, 'plot.pdf')), false, 'zero bytes may be written through the junction to outsideSink');

      // Case B: deliverables/<paperFolderName>/figures points to read-only inputs/template inside workspace
      fs.rmSync(linkedFigs, { recursive: true, force: true });
      fs.symlinkSync(path.join(cwd, 'inputs', 'template'), linkedFigs, process.platform === 'win32' ? 'junction' : 'dir');
      assert.throws(
        () => stageDeliverable({ cwd }),
        (err) => err instanceof PaperToolsError && err.exitCode === 2,
        'stageDeliverable must reject intra-workspace symlink/junction targeting read-only inputs/template'
      );
      assert.equal(fs.existsSync(path.join(cwd, 'inputs', 'template', 'plot.pdf')), false, 'read-only inputs/template must stay untouched');
    }));

  test('[CSO-120-03] O(N) linear time on 60KB adversarial inputs in parseAuthorInfo and sanitizePaperFolderName (< 100 ms)', () =>
    withTmp('f2-cso-03-', (dir) => {
      const advAuthorMd = writeRel(
        dir,
        'adv-author.md',
        [
          '# Authors',
          `${'a'.repeat(60000)}@`,
          `Alice${' '.repeat(60000)}!`,
        ].join('\n') + '\n'
      );
      const advTitleDots = '._-'.repeat(20000); // 60KB trailing trim chars

      // Warm up V8 JIT once
      parseAuthorInfo(writeRel(dir, 'warm.md', '# Authors\n- Jane Doe | MIT <jane@mit.edu>\n'));
      sanitizePaperFolderName('Warmup...');

      const t0 = process.hrtime.bigint();
      const parsed = parseAuthorInfo(advAuthorMd);
      const folder = sanitizePaperFolderName(advTitleDots);
      const elapsedMs = Number(process.hrtime.bigint() - t0) / 1e6;

      assert.equal(parsed.present, true);
      assert.equal(folder, 'Manuscript paper');
      assert.ok(elapsedMs < 100, `CSO-120-03 ReDoS regression: 60KB parseAuthorInfo + sanitizePaperFolderName took ${elapsedMs.toFixed(2)} ms (budget < 100 ms)`);
    }));
});
