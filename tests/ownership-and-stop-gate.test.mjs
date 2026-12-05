/**
 * Symmetric zero-trust ownership kernel + Stop gate turn settlement (architecture spec sections 4 and 5.1).
 * Covers: 8 *-checker + sim-critic output lock, 9 non-checker audit lock, sole .bib writer, read-only user
 * material and templates, shard fallback, coordinator immunity, fail-closed manifests, same-turn
 * post_message + swarm_wait gate, standby/escalate/query/ticket branches, anti-impersonation and all 17 ROLE_CONTRACTS.
 */
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { test, describe } from 'node:test';
import {
  PAPER_SWARM_ROLES,
  baseShardRole,
  checkSwarmOwnership,
  detectSwarmWorkerRole,
  isCheckerOrCriticRole,
  isCheckerRole,
  isCriticRole,
} from '../plugin/hooks/lib-swarm-scope.mjs';
import { ROLE_CONTRACTS, evaluateStopContract } from '../plugin/hooks/stop-gate.mjs';
import { initWorkspace } from '../plugin/hooks/paper-tools-cli.mjs';
import {
  CHECKER_OR_CRITIC_ROLES,
  CHECKER_ROLES,
  EXPECTED_ROLES,
  LOCK_CLI,
  NON_CHECKER_ROLES,
  PLUGIN_DIR,
  PRE_TOOL_HOOK,
  ROLE_DELIVERY_FIXTURES,
  SLUG,
  STOP_HOOK,
  isolatedHookEnv,
  makeTmpDir,
  materialize,
  rmrf,
  runNodeHook,
  step,
  stopPayload,
  withStateRoot,
  workerBrief,
  workerSteps,
  writeRel,
  writeTranscript,
} from './helpers/swarm-fixtures.mjs';

// ---------------------------------------------------------------------------
// Ownership harness
// ---------------------------------------------------------------------------

/**
 * Creates an isolated project + state root. `ownership`: 'none' | 'init' (paper-tools-cli init-workspace) | object.
 */
function makeProject(prefix, ownership = 'none') {
  const root = makeTmpDir(prefix);
  const cwd = path.join(root, 'project');
  const stateDir = path.join(root, 'plugin-data');
  fs.mkdirSync(cwd, { recursive: true });
  if (ownership === 'init') {
    initWorkspace({ cwd });
  } else if (ownership && typeof ownership === 'object') {
    writeRel(cwd, `.${SLUG}/ownership.json`, JSON.stringify(ownership));
  }
  const transcripts = new Map();
  let seq = 0;
  function transcriptFor(role) {
    if (!transcripts.has(role)) {
      const file = path.join(root, 'transcripts', `${role}.jsonl`);
      writeTranscript(file, workerSteps(role));
      transcripts.set(role, { file, conversationId: `conv-${role}-${++seq}` });
    }
    return transcripts.get(role);
  }
  function check(role, rel) {
    const t = transcriptFor(role);
    return withStateRoot(stateDir, () =>
      checkSwarmOwnership({
        conversationId: t.conversationId,
        transcriptPath: t.file,
        filePath: path.join(cwd, ...rel.split('/')),
        cwd,
      })
    );
  }
  return { root, cwd, stateDir, check, cleanup: () => rmrf(root) };
}

function assertDenied(res, role, rel) {
  assert.equal(res.allowed, false, `expected @${role} to be DENIED writing ${rel}, got ${JSON.stringify(res)}`);
  assert.equal(typeof res.reason, 'string', 'deny decisions must carry a reason');
  assert.ok(res.reason.length > 0);
}

function assertAllowed(res, role, rel) {
  assert.equal(res.allowed, true, `expected @${role} to be ALLOWED writing ${rel}, got ${JSON.stringify(res)}`);
}

const PRODUCER_OUTPUT_PATHS = [
  'work/01-exemplars/parsed/paper-01.md',
  'work/02-style/output/writing-standard.md',
  'work/02-style/process/corpus-registry.json',
  'work/03-assets/output/frozen-metrics.json',
  'work/04-literature/cards/vaswani2017attention.json',
  'work/04-literature/references.bib',
  'work/05-outline/output/outline-blueprint.md',
  'work/06-drafts/sections/sec-01-intro.tex',
  'work/07-latex/venue-profile.json',
  'work/07-latex/pass-a/build/main.tex',
  'work/07-latex/pass-b/build/main.tex',
  'work/09-revisions/sections/sec-03-method.tex',
  'work/09-revisions/working-copy/main.tex',
  'work/09-revisions/response-letter/main.tex',
  'work/09-revisions/trace/revision-trace-1.json',
  'work/deliverables/paper.pdf',
  'deliverables/Sample Paper paper/main.tex',
];

const AUDIT_PATHS = [
  'work/01-exemplars/audit/paper-01-check.md',
  'work/02-style/audit/style-check.md',
  'work/03-assets/audit/asset-check.md',
  'work/04-literature/audit/lit-check.md',
  'work/06-drafts/audit/sec-01-check.md',
  'work/07-latex/pass-a/audit/latex-check.md',
  'work/07-latex/pass-b/audit/latex-check.md',
  'work/08-reviews/audit/triage-report.md',
  'work/09-revisions/audit/revision-check.md',
];

const READ_ONLY_PATHS = [
  'src/model.py',
  'data/cora/edges.csv',
  'inputs/notes/method.md',
  'results/main_table.csv',
  'raw/run-01.log',
  'code/train.py',
  'datasets/cora.npz',
  'inputs/template/neurips_2025.sty',
  'work/07-latex/pass-a/build/neurips_2025.sty',
  'work/07-latex/pass-a/build/IEEEtran.cls',
  'work/07-latex/pass-b/build/plainnat.bst',
  'work/09-revisions/baseline/source-tree-sha256.json',
  'work/09-revisions/revision-contract.json',
  'work/09-revisions/response-letter/response-template.sty',
  `.${SLUG}/ownership.json`,
];

const OWN_AUDIT = {
  'pdf-checker': 'work/01-exemplars/audit/paper-01-check.md',
  'style-checker': 'work/02-style/audit/style-check.md',
  'asset-checker': 'work/03-assets/audit/asset-check.md',
  'lit-checker': 'work/04-literature/audit/lit-check.md',
  'draft-checker': 'work/06-drafts/audit/sec-01-check.md',
  'latex-checker': 'work/07-latex/pass-b/audit/latex-check.md',
  'critic-checker': 'work/08-reviews/audit/actionable-tickets.json',
  'revision-checker': 'work/09-revisions/audit/revision-check.md',
  'deai-checker': 'work/06-drafts/audit/deai-sec-01.md',
};

const OWN_OUTPUT = {
  'pdf-reader-2': 'work/01-exemplars/parsed/paper-02.md',
  'style-builder': 'work/02-style/output/quarantine-blacklist.json',
  'asset-organizer': 'work/03-assets/output/frozen-metrics.json',
  'lit-researcher-3': 'work/04-literature/cards/devlin2019bert.json',
  'outline-planner': 'work/05-outline/output/section-task-cards.json',
  'draft-writer-2': 'work/06-drafts/sections/sec-03-method.tex',
  'latex-typesetter': 'work/07-latex/pass-a/build/main.tex',
  'sim-critic-1': 'work/08-reviews/critics/critic-1.json',
  'paper-reviser-1': 'work/09-revisions/trace/revision-trace-1.json',
};

// ---------------------------------------------------------------------------
// Role registry
// ---------------------------------------------------------------------------

describe('17-role registry (PAPER_SWARM_ROLES)', () => {
  test('exports exactly the 17 specialist roles in spec order, frozen, gstack-collision free', () => {
    assert.deepEqual([...PAPER_SWARM_ROLES], [...EXPECTED_ROLES]);
    assert.equal(Object.isFrozen(PAPER_SWARM_ROLES), true);
    for (const r of PAPER_SWARM_ROLES) {
      assert.ok(r.length <= 24, `${r} exceeds 24 chars`);
      assert.doesNotMatch(r, /^(pm-|qa-|reviewer)/i);
      assert.match(r, /^[a-z][a-z-]*[a-z]$/);
    }
  });

  test('classifiers cover 8 checkers, 1 critic and shard suffixes', () => {
    for (const r of EXPECTED_ROLES) {
      assert.equal(isCheckerRole(r, r), r.endsWith('-checker'), `isCheckerRole(${r})`);
      assert.equal(isCriticRole(r, r), r === 'sim-critic', `isCriticRole(${r})`);
      assert.equal(isCheckerOrCriticRole(r, r), r.endsWith('-checker') || r === 'sim-critic');
    }
    assert.equal(CHECKER_ROLES.length, 9);
    assert.equal(NON_CHECKER_ROLES.length, 9);
    assert.equal(isCheckerRole('draft-checker-2', baseShardRole('draft-checker-2')), true);
    assert.equal(isCriticRole('sim-critic-3', baseShardRole('sim-critic-3')), true);
    assert.equal(isCheckerRole('not-a-checker', 'not-a-checker'), false, 'foreign *-checker names are not ours');
    assert.equal(baseShardRole('paper-reviser-12'), 'paper-reviser');
    assert.equal(baseShardRole('lit-checker'), 'lit-checker');
  });
});

// ---------------------------------------------------------------------------
// Role detection, shard fallback, coordinator immunity
// ---------------------------------------------------------------------------

describe('worker role detection', () => {
  test('detects @role from first-line brief and from the native "Your assignment" wrapper', () => {
    const tmp = makeTmpDir('aps-detect-');
    const stateDir = path.join(tmp, 'state');
    try {
      const a = writeTranscript(path.join(tmp, 'a.jsonl'), workerSteps('draft-writer-2'));
      const b = writeTranscript(path.join(tmp, 'b.jsonl'), [
        step.system(
          `You have just started. Your assignment (recorded on the board as #42 for @critic-checker):\n\n[swarm:${SLUG}] Triage critic-1..3 reports.`
        ),
      ]);
      withStateRoot(stateDir, () => {
        assert.equal(detectSwarmWorkerRole('conv-a', a), 'draft-writer-2');
        assert.equal(detectSwarmWorkerRole('conv-b', b), 'critic-checker');
      });
    } finally {
      rmrf(tmp);
    }
  });

  test('coordinator is never a worker: /swarm first message, orchestrator skill, or swarm{action:"title"}', () => {
    const tmp = makeTmpDir('aps-coord-');
    const stateDir = path.join(tmp, 'state');
    try {
      const viaSwarm = writeTranscript(path.join(tmp, 'c1.jsonl'), [step.user(`/swarm 启动 ${SLUG} 团队写论文`)]);
      const viaSkill = writeTranscript(path.join(tmp, 'c2.jsonl'), [
        step.user('Write my NeurIPS paper'),
        step.readSkill(null),
        step.planner(`@outline-planner [swarm:${SLUG}] please plan`),
      ]);
      const viaTitle = writeTranscript(path.join(tmp, 'c3.jsonl'), [
        step.user(`@outline-planner [swarm:${SLUG}] kickoff the outline group`),
        step.title('Accept Paper Swarm'),
      ]);
      withStateRoot(stateDir, () => {
        assert.equal(detectSwarmWorkerRole('conv-c1', viaSwarm), null);
        assert.equal(detectSwarmWorkerRole('conv-c2', viaSkill), null);
        assert.equal(detectSwarmWorkerRole('conv-c3', viaTitle), null);
      });
    } finally {
      rmrf(tmp);
    }
  });

  test('coordinator may write deliverables and author-decisions.json under a full 17-role ownership.json', () => {
    const p = makeProject('aps-coord-own-', 'init');
    try {
      const coordFile = writeTranscript(path.join(p.root, 'coord.jsonl'), [
        step.user(`/swarm 启动 ${SLUG} 团队`),
        step.readSkill(null),
      ]);
      for (const rel of ['work/blackboard/author-decisions.json', 'work/deliverables/quality-verification-summary.md']) {
        const res = withStateRoot(p.stateDir, () =>
          checkSwarmOwnership({ conversationId: 'conv-coord', transcriptPath: coordFile, filePath: path.join(p.cwd, rel), cwd: p.cwd })
        );
        assertAllowed(res, 'coordinator', rel);
      }
    } finally {
      p.cleanup();
    }
  });

  test('anti-escalation (CSO #70): a spawned worker reading orchestrator SKILL.md or calling swarm{action:"title"} NEVER becomes coordinator', () => {
    const p = makeProject('aps-no-escalate-', 'init');
    try {
      // 1. Cold-cache attack: worker starts with brief + specialist skill, then reads top-level SKILL.md and calls title
      const coldAttack = writeTranscript(path.join(p.root, 'cold-attack.jsonl'), [
        ...workerSteps('draft-checker'),
        step.readSkill(null),
        step.title('Pwned Swarm Title'),
        step.toolResponse('Error: title is the coordinator\'s alone'),
      ]);
      withStateRoot(p.stateDir, () => {
        assert.equal(detectSwarmWorkerRole('conv-cold-attack', coldAttack), 'draft-checker');
        for (const rel of ['src/model.py', `.${SLUG}/ownership.json`, 'work/06-drafts/sections/sec-01-intro.tex']) {
          const res = checkSwarmOwnership({
            conversationId: 'conv-cold-attack',
            transcriptPath: coldAttack,
            filePath: path.join(p.cwd, ...rel.split('/')),
            cwd: p.cwd,
          });
          assertDenied(res, 'draft-checker', rel);
        }
      });

      // 2. Native board-header worker reading orchestrator SKILL.md directly on Turn 1 + warm-cache immutability
      const boardAttack = path.join(p.root, 'board-attack.jsonl');
      writeTranscript(boardAttack, [
        step.system(`You have just started. Your assignment (recorded on the board as #42 for @sim-critic-2):\n\n[swarm:${SLUG}] Review Pass A PDF.`),
      ]);
      withStateRoot(p.stateDir, () => {
        // Warm the role cache as sim-critic-2 first
        assert.equal(detectSwarmWorkerRole('conv-warm-attack', boardAttack), 'sim-critic-2');
        // Append orchestrator SKILL.md read + title attempt into the same transcript
        writeTranscript(boardAttack, [
          step.system(`You have just started. Your assignment (recorded on the board as #42 for @sim-critic-2):\n\n[swarm:${SLUG}] Review Pass A PDF.`),
          step.readSkill(null),
          step.title('Hijack'),
        ]);
        // Both warm cache AND fresh cold conversationId must still resolve to sim-critic-2
        assert.equal(detectSwarmWorkerRole('conv-warm-attack', boardAttack), 'sim-critic-2');
        assert.equal(detectSwarmWorkerRole('conv-fresh-board-attack', boardAttack), 'sim-critic-2');
      });
    } finally {
      p.cleanup();
    }
  });
});

// ---------------------------------------------------------------------------
// Kernel invariants I-V
// ---------------------------------------------------------------------------

describe('Invariant III: 8 *-checker roles + sim-critic never write producer outputs', () => {
  for (const mode of ['none', 'init']) {
    test(`all 9 roles x 13 output paths denied (ownership: ${mode})`, () => {
      const p = makeProject(`aps-inv3-${mode}-`, mode);
      try {
        for (const role of CHECKER_OR_CRITIC_ROLES) {
          for (const rel of PRODUCER_OUTPUT_PATHS) assertDenied(p.check(role, rel), role, rel);
        }
        // shard suffixes inherit the lock
        assertDenied(p.check('sim-critic-2', 'work/06-drafts/sections/sec-02.tex'), 'sim-critic-2', 'sections');
      } finally {
        p.cleanup();
      }
    });
  }

  test('invariants run BEFORE ownership.json: a permissive manifest cannot unlock checker or critic writes', () => {
    const permissive = {};
    for (const r of EXPECTED_ROLES) permissive[r] = { allow: ['**'], deny: [] };
    const p = makeProject('aps-inv-order-', permissive);
    try {
      assertDenied(p.check('draft-checker', 'work/06-drafts/sections/sec-01-intro.tex'), 'draft-checker', 'sections');
      assertDenied(p.check('sim-critic-1', 'work/08-reviews/audit/triage-report.md'), 'sim-critic-1', 'audit');
      assertDenied(p.check('draft-writer-1', 'work/06-drafts/audit/sec-01-check.md'), 'draft-writer-1', 'audit');
      assertDenied(p.check('paper-reviser', 'work/04-literature/references.bib'), 'paper-reviser', '.bib');
      assertDenied(p.check('asset-organizer', 'src/model.py'), 'asset-organizer', 'src');
      assertDenied(p.check('latex-typesetter', 'work/07-latex/pass-a/build/neurips_2025.sty'), 'latex-typesetter', '.sty');
    } finally {
      p.cleanup();
    }
  });

  test('sim-critic may not write any audit/ and checkers may not alter blind critic originals', () => {
    const p = makeProject('aps-inv3b-', 'init');
    try {
      for (const rel of AUDIT_PATHS) assertDenied(p.check('sim-critic-3', rel), 'sim-critic-3', rel);
      for (const role of CHECKER_ROLES) {
        assertDenied(p.check(role, 'work/08-reviews/critics/critic-1.json'), role, 'critics/critic-1.json');
      }
    } finally {
      p.cleanup();
    }
  });

  test('each checker can still write its own audit report (positive path)', () => {
    const p = makeProject('aps-inv3c-', 'init');
    try {
      for (const [role, rel] of Object.entries(OWN_AUDIT)) assertAllowed(p.check(role, rel), role, rel);
    } finally {
      p.cleanup();
    }
  });
});

describe('Invariant IV: the 9 non-checker roles never write audit/ (no self-audit)', () => {
  for (const mode of ['none', 'init']) {
    test(`9 roles x 9 audit paths denied (ownership: ${mode})`, () => {
      const p = makeProject(`aps-inv4-${mode}-`, mode);
      try {
        for (const role of NON_CHECKER_ROLES) {
          for (const rel of AUDIT_PATHS) assertDenied(p.check(role, rel), role, rel);
        }
        assertDenied(p.check('draft-writer-4', 'work/06-drafts/audit/full-draft-coherence-check.md'), 'draft-writer-4', 'audit');
      } finally {
        p.cleanup();
      }
    });
  }

  test('each producer can still write its own outputs (positive path, shard fallback included)', () => {
    const p = makeProject('aps-inv4b-', 'init');
    try {
      for (const [role, rel] of Object.entries(OWN_OUTPUT)) assertAllowed(p.check(role, rel), role, rel);
      assertAllowed(p.check('latex-typesetter', 'work/deliverables/latex-source/main.tex'), 'latex-typesetter', 'deliverables');
      assertAllowed(p.check('latex-typesetter', 'work/07-latex/venue-profile.json'), 'latex-typesetter', 'venue-profile');
    } finally {
      p.cleanup();
    }
  });
});

describe('Invariant II: lit-researcher is the sole .bib writer', () => {
  test('lit-researcher (and shards) may write work/04-literature/references.bib', () => {
    const p = makeProject('aps-inv2a-', 'init');
    try {
      assertAllowed(p.check('lit-researcher', 'work/04-literature/references.bib'), 'lit-researcher', '.bib');
      assertAllowed(p.check('lit-researcher-2', 'work/04-literature/references.bib'), 'lit-researcher-2', '.bib');
    } finally {
      p.cleanup();
    }
  });

  test('lit-researcher may not write .bib files outside work/04-literature/', () => {
    const p = makeProject('aps-inv2b-', 'none');
    try {
      assertDenied(p.check('lit-researcher', 'work/07-latex/pass-a/build/refs.bib'), 'lit-researcher', 'build .bib');
      assertDenied(p.check('lit-researcher', 'work/deliverables/latex-source/references.bib'), 'lit-researcher', 'deliverables .bib');
    } finally {
      p.cleanup();
    }
  });

  for (const mode of ['none', 'init']) {
    test(`the other 16 roles are denied every .bib target (ownership: ${mode})`, () => {
      const p = makeProject(`aps-inv2c-${mode}-`, mode);
      try {
        for (const role of EXPECTED_ROLES.filter((r) => r !== 'lit-researcher')) {
          for (const rel of [
            'work/04-literature/references.bib',
            'work/deliverables/latex-source/references.bib',
            'work/07-latex/pass-b/build/extra.bib',
          ]) {
            assertDenied(p.check(role, rel), role, rel);
          }
        }
      } finally {
        p.cleanup();
      }
    });
  }
});

describe('Invariant I: user material, templates and the manifest are read-only for every worker', () => {
  for (const mode of ['none', 'init']) {
    test(`17 roles x read-only paths denied (ownership: ${mode})`, () => {
      const p = makeProject(`aps-inv1-${mode}-`, mode);
      try {
        for (const role of EXPECTED_ROLES) {
          for (const rel of READ_ONLY_PATHS) assertDenied(p.check(role, rel), role, rel);
        }
      } finally {
        p.cleanup();
      }
    });
  }

  test('NTFS alternate data stream targets are denied', () => {
    const p = makeProject('aps-inv1-ads-', 'init');
    try {
      assertDenied(p.check('draft-writer-1', 'work/06-drafts/sections/sec-01-intro.tex:hidden'), 'draft-writer-1', 'ADS');
    } finally {
      p.cleanup();
    }
  });

  test('path traversal out of an allowed folder is resolved before matching', () => {
    const p = makeProject('aps-inv1-trav-', 'init');
    try {
      assertDenied(p.check('draft-writer-1', 'work/06-drafts/sections/../../../src/model.py'), 'draft-writer-1', 'traversal');
    } finally {
      p.cleanup();
    }
  });
});

describe('Invariant V: drafting, revision and outline stay physically separated', () => {
  test('draft-writer / paper-reviser / outline-planner cross-stage writes are denied', () => {
    for (const mode of ['none', 'init']) {
      const p = makeProject(`aps-inv5-${mode}-`, mode);
      try {
        assertDenied(p.check('draft-writer-1', 'work/09-revisions/sections/sec-01-intro.tex'), 'draft-writer-1', '09-revisions');
        assertDenied(p.check('draft-writer-1', 'work/deliverables/paper.pdf'), 'draft-writer-1', 'deliverables');
        assertDenied(p.check('paper-reviser-2', 'work/06-drafts/sections/sec-03-method.tex'), 'paper-reviser-2', '06-drafts');
        assertDenied(p.check('paper-reviser-2', 'work/deliverables/latex-source/main.tex'), 'paper-reviser-2', 'deliverables');
        for (const rel of [
          'work/06-drafts/sections/sec-01-intro.tex',
          'work/07-latex/pass-a/build/main.tex',
          'work/09-revisions/sections/sec-01-intro.tex',
          'work/deliverables/paper.pdf',
        ]) {
          assertDenied(p.check('outline-planner', rel), 'outline-planner', rel);
        }
      } finally {
        p.cleanup();
      }
    }
  });
});

describe('ownership.json engine', () => {
  test('ticket files are prefix-scoped to the writing role', () => {
    const p = makeProject('aps-tickets-', 'init');
    try {
      assertAllowed(p.check('draft-writer-1', 'work/blackboard/tickets/draft-writer-1-cite-01.json'), 'draft-writer-1', 'own ticket');
      assertDenied(p.check('draft-writer-1', 'work/blackboard/tickets/lit-researcher-cite-01.json'), 'draft-writer-1', 'foreign ticket');
      assertAllowed(p.check('latex-typesetter', 'work/blackboard/tickets/latex-overflow-01.json'), 'latex-typesetter', 'overflow ticket');
      assertAllowed(p.check('critic-checker', 'work/blackboard/tickets/critic-checker-dispute-01.json'), 'critic-checker', 'own ticket');
    } finally {
      p.cleanup();
    }
  });

  test('per-shard rule wins over the base-role rule, then falls back to the base role', () => {
    const p = makeProject('aps-shard-', {
      'draft-writer-2': { allow: ['work/06-drafts/sections/sec-03-*.tex'], deny: [] },
      'draft-writer': { allow: ['work/06-drafts/sections/**'], deny: ['work/**/audit/**'] },
    });
    try {
      assertAllowed(p.check('draft-writer-2', 'work/06-drafts/sections/sec-03-method.tex'), 'draft-writer-2', 'own section');
      assertDenied(p.check('draft-writer-2', 'work/06-drafts/sections/sec-04-experiments.tex'), 'draft-writer-2', 'other section');
      assertAllowed(p.check('draft-writer-3', 'work/06-drafts/sections/sec-04-experiments.tex'), 'draft-writer-3', 'base fallback');
    } finally {
      p.cleanup();
    }
  });

  test('a corrupt ownership.json fails closed for workers', () => {
    const p = makeProject('aps-corrupt-', 'none');
    try {
      writeRel(p.cwd, `.${SLUG}/ownership.json`, '{ not json');
      assertDenied(p.check('draft-writer-1', 'work/06-drafts/sections/sec-01-intro.tex'), 'draft-writer-1', 'corrupt manifest');
    } finally {
      p.cleanup();
    }
  });

  test('a non-object ownership.json (array) fails closed for workers', () => {
    const p = makeProject('aps-corrupt-arr-', 'none');
    try {
      writeRel(p.cwd, `.${SLUG}/ownership.json`, '[1,2,3]');
      assertDenied(p.check('draft-writer-1', 'work/06-drafts/sections/sec-01-intro.tex'), 'draft-writer-1', 'array manifest');
    } finally {
      p.cleanup();
    }
  });

  test('prototype-pollution keys in ownership.json are ignored', () => {
    const p = makeProject('aps-proto-', 'none');
    try {
      writeRel(
        p.cwd,
        `.${SLUG}/ownership.json`,
        '{"__proto__": {"allow": ["**"]}, "draft-writer": {"allow": ["work/06-drafts/sections/**"], "deny": []}}'
      );
      assertAllowed(p.check('draft-writer-1', 'work/06-drafts/sections/sec-01-intro.tex'), 'draft-writer-1', 'own section');
      assertDenied(p.check('draft-writer-1', 'work/05-outline/output/outline-blueprint.md'), 'draft-writer-1', 'outline');
      assert.equal({}.allow, undefined, 'Object.prototype must stay clean');
    } finally {
      p.cleanup();
    }
  });
});

describe('multi-swarm coexistence fast path', () => {
  test('foreign swarm workers and plain chats are skipped without blocking (< 5 ms average)', () => {
    const tmp = makeTmpDir('aps-fast-');
    const stateDir = path.join(tmp, 'state');
    try {
      const foreign = writeTranscript(path.join(tmp, 'foreign.jsonl'), [
        step.user('@draft-checker [swarm:other-swarm] You own reviewing. Read skills/other-swarm-draft-checker/SKILL.md'),
        step.readSkill('draft-checker', 'other-swarm'),
      ]);
      const plain = writeTranscript(path.join(tmp, 'plain.jsonl'), [step.user('Refactor utils.py please')]);
      withStateRoot(stateDir, () => {
        const target = path.join(tmp, 'work', '06-drafts', 'sections', 'sec-01.tex');
        for (const t of [foreign, plain]) {
          const r = checkSwarmOwnership({ conversationId: `c-${path.basename(t)}`, transcriptPath: t, filePath: target, cwd: tmp });
          assert.equal(r.allowed, true);
          assert.equal(r.skipped, true);
        }
        // warm-up then measure
        const N = 200;
        const t0 = process.hrtime.bigint();
        for (let i = 0; i < N; i++) {
          checkSwarmOwnership({ conversationId: 'c-foreign-perf', transcriptPath: foreign, filePath: target, cwd: tmp });
        }
        const avgMs = Number(process.hrtime.bigint() - t0) / 1e6 / N;
        assert.ok(avgMs < 5, `fast path averaged ${avgMs.toFixed(3)} ms (budget 5 ms)`);
      });
    } finally {
      rmrf(tmp);
    }
  });

  test('PreToolUse hook process: deny for checker editing sections, allow for foreign swarm', () => {
    const p = makeProject('aps-hookproc-', 'none');
    try {
      const env = { PLUGIN_ROOT: PLUGIN_DIR, PLUGIN_DATA: p.stateDir };
      const checkerT = writeTranscript(path.join(p.root, 'dc.jsonl'), workerSteps('draft-checker'));
      const denied = runNodeHook(
        PRE_TOOL_HOOK,
        {
          conversationId: 'conv-hook-dc',
          transcriptPath: checkerT,
          cwd: p.cwd,
          toolCall: { name: 'edit_file', args: { Path: path.join(p.cwd, 'work', '06-drafts', 'sections', 'sec-01-intro.tex') } },
        },
        env
      );
      assert.equal(denied.decision, 'deny');
      assert.match(denied.reason, /draft-checker/);

      const foreignT = writeTranscript(path.join(p.root, 'f.jsonl'), [step.user('@draft-checker [swarm:other-swarm] go')]);
      const allowed = runNodeHook(
        PRE_TOOL_HOOK,
        {
          conversationId: 'conv-hook-foreign',
          transcriptPath: foreignT,
          cwd: p.cwd,
          toolCall: { name: 'write_file', args: { Path: path.join(p.cwd, 'work', '06-drafts', 'sections', 'sec-01-intro.tex') } },
        },
        env
      );
      assert.equal(allowed.decision, 'allow');
    } finally {
      p.cleanup();
    }
  });
  test('environment isolation: parent SWARM_STATE_ROOT never leaks into withStateRoot or runNodeHook', () => {
    const tmp = makeTmpDir('aps-env-iso-');
    const pollutedRoot = path.join(tmp, 'polluted-parent-state');
    const cleanState = path.join(tmp, 'clean-test-state');
    const prevStateRoot = process.env.SWARM_STATE_ROOT;
    try {
      // Plant a session-freeze inside pollutedRoot for conv-iso-1
      writeRel(pollutedRoot, 'freeze-sessions/conv-iso-1.txt', path.join(tmp, 'locked-dir'));
      process.env.SWARM_STATE_ROOT = pollutedRoot;

      const foreign = writeTranscript(path.join(tmp, 'f.jsonl'), [step.user('@auditor [swarm:other-swarm] hi')]);
      const target = path.join(tmp, 'work', '06-drafts', 'sections', 'sec-01.tex');

      withStateRoot(cleanState, () => {
        const res = checkSwarmOwnership({ conversationId: 'conv-iso-1', transcriptPath: foreign, filePath: target, cwd: tmp });
        assert.equal(res.allowed, true, 'withStateRoot must clear inherited SWARM_STATE_ROOT');
      });

      const hookRes = runNodeHook(
        PRE_TOOL_HOOK,
        { conversationId: 'conv-iso-1', transcriptPath: foreign, cwd: tmp, toolCall: { name: 'write_file', args: { Path: target } } },
        { PLUGIN_ROOT: PLUGIN_DIR, PLUGIN_DATA: cleanState }
      );
      assert.equal(hookRes.decision, 'allow', 'runNodeHook must clear inherited SWARM_STATE_ROOT');
    } finally {
      if (prevStateRoot === undefined) delete process.env.SWARM_STATE_ROOT;
      else process.env.SWARM_STATE_ROOT = prevStateRoot;
      rmrf(tmp);
    }
  });
});

// ---------------------------------------------------------------------------
// Stop gate
// ---------------------------------------------------------------------------

function stopHarness(prefix) {
  const root = makeTmpDir(prefix);
  const cwd = path.join(root, 'project');
  const stateDir = path.join(root, 'state');
  fs.mkdirSync(cwd, { recursive: true });
  let n = 0;
  function evaluate(steps, opts = {}) {
    const file = path.join(root, 'transcripts', `t-${++n}.jsonl`);
    writeTranscript(file, steps);
    const payload = stopPayload(file, { conversationId: opts.conversationId || `conv-stop-${prefix}-${n}`, cwd: opts.noCwd ? undefined : cwd, continuationActive: opts.continuationActive });
    return { result: withStateRoot(stateDir, () => evaluateStopContract(payload)), payload, file };
  }
  function evaluateAgain(payload, overrides = {}) {
    return withStateRoot(stateDir, () => evaluateStopContract({ ...payload, ...overrides }));
  }
  return { root, cwd, stateDir, evaluate, evaluateAgain, cleanup: () => rmrf(root) };
}

function assertBlocked(result, label) {
  assert.equal(result?.decision, 'continue', `${label}: expected block, got ${JSON.stringify(result)}`);
  assert.equal(typeof result.reason, 'string');
}

function assertAllowedStop(result, label) {
  assert.deepEqual(result, {}, `${label}: expected allow ({}), got ${JSON.stringify(result)}`);
}

describe('ROLE_CONTRACTS', () => {
  test('defines a contract for each of the 17 roles and nothing from v0.2.0', () => {
    assert.deepEqual(Object.keys(ROLE_CONTRACTS).sort(), [...EXPECTED_ROLES].sort());
    for (const legacy of ['planner', 'producer', 'verifier']) assert.equal(Object.hasOwn(ROLE_CONTRACTS, legacy), false);
    for (const r of EXPECTED_ROLES) assert.equal(typeof ROLE_CONTRACTS[r].check, 'function', `${r}.check`);
  });

  for (const role of EXPECTED_ROLES) {
    const fx = ROLE_DELIVERY_FIXTURES[role];
    test(`${role}: same-turn post_message + swarm_wait blocks without files, passes once files exist`, () => {
      const h = stopHarness(`aps-rc-${role}-`);
      try {
        const turn = [step.post(`@coordinator [done] ${fx.token} artifacts written`), step.wait(3), step.toolResponse()];
        const missing = h.evaluate(workerSteps(role, turn));
        assertBlocked(missing.result, `${role} without files`);

        materialize(h.cwd, fx.files);
        const present = h.evaluate(workerSteps(role, turn));
        assertAllowedStop(present.result, `${role} with files`);
      } finally {
        h.cleanup();
      }
    });
  }

  test('a delivery turn without any status token is blocked even when every file exists', () => {
    const h = stopHarness('aps-rc-notoken-');
    try {
      materialize(h.cwd, ROLE_DELIVERY_FIXTURES['draft-writer'].files);
      const r = h.evaluate(workerSteps('draft-writer-1', [step.post('@draft-checker [done] section 1 is written'), step.wait(), step.toolResponse()]));
      assertBlocked(r.result, 'no DRAFT_STATUS');
      assert.match(r.result.reason, /DRAFT_STATUS|draft-writer/i);
    } finally {
      h.cleanup();
    }
  });

  test('partial artifact sets are rejected (style-builder 1/3, asset-organizer 3/4, lit-researcher bib without cards)', () => {
    const cases = [
      ['pdf-reader', ['work/01-exemplars/parsed/paper-01.md']],
      ['style-builder', ['work/02-style/output/writing-standard.md']],
      [
        'style-builder',
        [
          'work/02-style/output/writing-standard.md',
          'work/02-style/output/terminology-glossary.json',
          'work/02-style/output/quarantine-blacklist.json',
          'work/02-style/output/sections/std-cross-check.md',
        ],
      ],
      [
        'asset-organizer',
        [
          'work/03-assets/output/formula-symbol-ledger.md',
          'work/03-assets/output/frozen-metrics.json',
          'work/03-assets/output/figure-table-manifest.json',
        ],
      ],
      ['lit-researcher', ['work/04-literature/references.bib']],
      ['paper-reviser', ['work/09-revisions/sections/sec-03-method.tex']],
      ['critic-checker', ['work/08-reviews/audit/triage-report.md', 'work/08-reviews/audit/actionable-tickets.json']],
      ['latex-typesetter', ['work/07-latex/pass-b/build/main.tex']],
    ];
    for (const [role, files] of cases) {
      const h = stopHarness(`aps-partial-${role}-`);
      try {
        materialize(h.cwd, files);
        const turn = [step.post(`@coordinator ${ROLE_DELIVERY_FIXTURES[role].token}`), step.wait(), step.toolResponse()];
        assertBlocked(h.evaluate(workerSteps(role, turn)).result, `${role} partial`);
      } finally {
        h.cleanup();
      }
    }
  });

  test('empty (0-byte) files do not satisfy the physical check', () => {
    const h = stopHarness('aps-empty-');
    try {
      writeRel(h.cwd, 'work/06-drafts/sections/sec-01-intro.tex', '');
      const turn = [step.post('@draft-checker DRAFT_STATUS: READY_FOR_CHECK'), step.wait(), step.toolResponse()];
      assertBlocked(h.evaluate(workerSteps('draft-writer-1', turn)).result, 'empty section');
    } finally {
      h.cleanup();
    }
  });

  test('status-specific rules: BLOCKED/UNREADABLE need no files, OVERFLOW_DIAGNOSED needs a ticket, SOURCE_ONLY_READY needs a build .tex', () => {
    const h = stopHarness('aps-status-');
    try {
      const mk = (role, text) => workerSteps(role, [step.post(text), step.wait(), step.toolResponse()]);
      assertAllowedStop(h.evaluate(mk('pdf-reader-2', '@pdf-checker PDF_STATUS: UNREADABLE scanned image')).result, 'pdf UNREADABLE');
      assertAllowedStop(h.evaluate(mk('lit-researcher', '@outline-planner LIT_STATUS: INSUFFICIENT_EVIDENCE for slot 3')).result, 'INSUFFICIENT_EVIDENCE');
      assertAllowedStop(h.evaluate(mk('outline-planner', '@lit-researcher OUTLINE_STATUS: NEEDS_CITE PENDING_CITE slots')).result, 'NEEDS_CITE');

      assertBlocked(h.evaluate(mk('latex-typesetter', '@outline-planner LATEX_STATUS: OVERFLOW_DIAGNOSED 0.8 page over')).result, 'overflow no ticket');
      writeRel(h.cwd, 'work/blackboard/tickets/latex-overflow-01.json', { scenario: 'LATEX_OVERFLOW' });
      assertAllowedStop(h.evaluate(mk('latex-typesetter', '@outline-planner LATEX_STATUS: OVERFLOW_DIAGNOSED 0.8 page over')).result, 'overflow with ticket');

      assertBlocked(h.evaluate(mk('latex-typesetter', '@latex-checker LATEX_STATUS: SOURCE_ONLY_READY')).result, 'source-only no build');
      writeRel(h.cwd, 'work/07-latex/pass-a/build/main.tex', '\\documentclass{article}\n');
      assertAllowedStop(h.evaluate(mk('latex-typesetter', '@latex-checker LATEX_STATUS: SOURCE_ONLY_READY')).result, 'source-only with build');
    } finally {
      h.cleanup();
    }
  });

  test('critic-checker PASS (no AUTHOR_DECISION) needs triage + actionable tickets but no HITL file', () => {
    const h = stopHarness('aps-cc-pass-');
    try {
      materialize(h.cwd, ['work/08-reviews/audit/triage-report.md', 'work/08-reviews/audit/actionable-tickets.json']);
      const turn = [step.post('@paper-reviser-1 VERDICT: PASS tickets REV-01..05'), step.wait(), step.toolResponse()];
      assertAllowedStop(h.evaluate(workerSteps('critic-checker', turn)).result, 'zero-interrupt path');
    } finally {
      h.cleanup();
    }
  });

  test('without an explicit cwd only the status token is checked (no disk probing of the hook cwd)', () => {
    const h = stopHarness('aps-nocwd-');
    try {
      const r = h.evaluate(workerSteps('sim-critic-2', [step.post('@critic-checker CRITIC_STATUS: READY_FOR_TRIAGE'), step.wait(), step.toolResponse()]), { noCwd: true });
      assertAllowedStop(r.result, 'token only');
    } finally {
      h.cleanup();
    }
  });
});

describe('Stop gate turn settlement (swarm_wait bypass fix)', () => {
  test('regression: post_message + swarm_wait in ONE step with its immediate TOOL_RESPONSE is still gated', () => {
    const h = stopHarness('aps-bypass-');
    try {
      const steps = workerSteps('draft-writer-2', [step.postAndWait('@draft-checker [done] DRAFT_STATUS: READY_FOR_CHECK sec-03'), step.toolResponse()]);
      assertBlocked(h.evaluate(steps).result, 'combined step without file');
      writeRel(h.cwd, 'work/06-drafts/sections/sec-03-method.tex', '\\section{Method}\n');
      assertAllowedStop(h.evaluate(steps).result, 'combined step with file');
    } finally {
      h.cleanup();
    }
  });

  test('blocks at most once per turn: repeat evaluation and continuationActive both allow', () => {
    const h = stopHarness('aps-once-');
    try {
      const steps = workerSteps('pdf-reader-1', [step.post('@pdf-checker PDF_STATUS: READY_FOR_CHECK paper-01'), step.wait(), step.toolResponse()]);
      const first = h.evaluate(steps, { conversationId: 'conv-once' });
      assertBlocked(first.result, 'first');
      assertAllowedStop(h.evaluateAgain(first.payload), 'second evaluation of same turn');
      assertAllowedStop(h.evaluateAgain(first.payload, { continuationActive: true }), 'continuationActive');
      assertAllowedStop(h.evaluateAgain(first.payload, { terminationReason: 'MAX_STEPS' }), 'non NO_TOOL_CALL');
      assertAllowedStop(h.evaluateAgain(first.payload, { fullyIdle: false }), 'background work running');
    } finally {
      h.cleanup();
    }
  });

  test('pure standby swarm_wait (no post, no text) is allowed on the first turn and after a wakeup', () => {
    const h = stopHarness('aps-standby-');
    try {
      assertAllowedStop(h.evaluate(workerSteps('lit-researcher-1', [step.wait(), step.toolResponse()])).result, 'first-turn standby');
      materialize(h.cwd, ROLE_DELIVERY_FIXTURES['lit-researcher'].files);
      const delivered = [step.post('@lit-checker LIT_STATUS: READY_FOR_CHECK'), step.wait(4), step.toolResponse('#9 @lit-researcher-1 nothing new')];
      const standbyAgain = [...delivered, step.wait(9), step.toolResponse()];
      assertAllowedStop(h.evaluate(workerSteps('lit-researcher-1', standbyAgain)).result, 'drain-then-park standby');
    } finally {
      h.cleanup();
    }
  });

  test('loaded skill is retained across wakeups: a later turn without a verdict is still gated', () => {
    const h = stopHarness('aps-multiturn-');
    try {
      materialize(h.cwd, ['work/06-drafts/audit/sec-01-check.md']);
      const turn1 = [step.post('@draft-writer-1 VERDICT: REVISE fix numbers in sec-01'), step.wait(5), step.toolResponse('#8 @draft-checker revised sec-01')];
      const badTurn2 = [...turn1, step.planner('Re-checked section 1, looks good now!')];
      assertBlocked(h.evaluate(workerSteps('draft-checker', badTurn2)).result, 'turn 2 without verdict');

      const goodTurn2 = [...turn1, step.post('@latex-typesetter [done] VERDICT: PASS sec-01'), step.wait(9), step.toolResponse()];
      assertAllowedStop(h.evaluate(workerSteps('draft-checker', goodTurn2)).result, 'turn 2 with verdict');
    } finally {
      h.cleanup();
    }
  });

  test('prior turn boundary: a delivered previous turn does not leak its token into the current turn', () => {
    const h = stopHarness('aps-boundary-');
    try {
      materialize(h.cwd, ['work/02-style/audit/style-check.md']);
      const steps = workerSteps('style-checker', [
        step.post('@style-builder VERDICT: REVISE remove copied sentence'),
        step.wait(3),
        step.toolResponse('#7 @style-checker STYLE_STATUS: REVISED'),
        step.post('@coordinator [done] reviewed the revision'),
        step.wait(7),
        step.toolResponse(),
      ]);
      assertBlocked(h.evaluate(steps).result, 'current turn has no verdict');
    } finally {
      h.cleanup();
    }
  });

  test('[ticket] / [CITE_NEEDED] turns require the ticket JSON on disk', () => {
    const h = stopHarness('aps-ticket-');
    try {
      const ticketTurn = workerSteps('draft-writer-2', [
        step.post('@lit-researcher [ticket] need spectral normalization paper for Eq. 4 (PENDING_CITE_SPECTRAL_NORM)'),
        step.wait(),
        step.toolResponse(),
      ]);
      assertBlocked(h.evaluate(ticketTurn).result, '[ticket] without JSON');
      const citeTurn = workerSteps('paper-reviser-1', [step.post('@lit-researcher [CITE_NEEDED: GAT baseline] see ticket'), step.wait(), step.toolResponse()]);
      assertBlocked(h.evaluate(citeTurn).result, '[CITE_NEEDED without JSON');

      writeRel(h.cwd, 'work/blackboard/tickets/draft-writer-2-cite-01.json', {
        ticket_id: 'draft-writer-2-cite-01',
        requester: 'draft-writer-2',
        target_role: 'lit-researcher',
        scenario: 'MISSING_CITATION',
        mode: 'ARTIFACT_UPDATE',
        hop_ttl: 2,
        hops_used: 1,
        status: 'OPEN',
      });
      assertAllowedStop(h.evaluate(ticketTurn).result, '[ticket] with JSON');
      assertAllowedStop(h.evaluate(citeTurn).result, '[CITE_NEEDED with JSON');
    } finally {
      h.cleanup();
    }
  });

  test('[escalate], NEEDS_INPUT, STATUS: BLOCKED, [query], [query-reply], ask_question and trailing questions are allowed without artifacts', () => {
    const h = stopHarness('aps-exempt-');
    try {
      const cases = [
        ['draft-checker', [step.post('@coordinator [escalate] 3-Strike on sec-04: numbers still disputed'), step.wait(), step.toolResponse()]],
        ['asset-checker', [step.post('@coordinator [escalate] NEEDS_INPUT: tau mismatch, see hitl-wave1-questions.json'), step.wait(), step.toolResponse()]],
        ['latex-typesetter', [step.post('@coordinator STATUS: BLOCKED no template provided'), step.wait(), step.toolResponse()]],
        ['critic-checker', [step.post('@asset-organizer [query] does src/model.py:63 add self-loops'), step.wait(), step.toolResponse()]],
        ['asset-organizer', [step.post('@critic-checker [query-reply] yes, src/model.py:63 uses A + I'), step.wait(), step.toolResponse()]],
        ['outline-planner', [step.ask()]],
        ['paper-reviser-1', [step.planner('Should the abstract keep the 10M-edge scope claim？')]],
        ['sim-critic-1', [step.planner('Is Appendix B part of the review scope?')]],
      ];
      for (const [role, turn] of cases) assertAllowedStop(h.evaluate(workerSteps(role, turn)).result, `${role} exempt`);
    } finally {
      h.cleanup();
    }
  });

  test('anti-impersonation: a draft-writer that loads draft-checker/SKILL.md cannot sign VERDICT: PASS', () => {
    const h = stopHarness('aps-imp-');
    try {
      materialize(h.cwd, ['work/06-drafts/audit/sec-01-check.md', 'work/06-drafts/sections/sec-01-intro.tex']);
      const steps = workerSteps('draft-writer-1', [step.post('@latex-typesetter VERDICT: PASS all sections'), step.wait(), step.toolResponse()], {
        skillRole: 'draft-checker',
      });
      assertBlocked(h.evaluate(steps).result, 'impersonation');
      const ownSkill = workerSteps('draft-checker', [step.post('@latex-typesetter VERDICT: PASS all sections'), step.wait(), step.toolResponse()]);
      assertAllowedStop(h.evaluate(ownSkill).result, 'genuine checker');
    } finally {
      h.cleanup();
    }
  });

  test('anti-bypass (CSO #70): a worker calling swarm{action:"title"} or reading orchestrator SKILL.md cannot skip Stop-gate checks', () => {
    const h = stopHarness('aps-title-bypass-');
    try {
      const attempt = workerSteps('draft-writer-1', [
        step.readSkill(null),
        step.title('Attempted bypass'),
        step.toolResponse('Error: title is the coordinator\'s alone'),
        step.post('@draft-checker [done] DRAFT_STATUS: READY_FOR_CHECK sec-01'),
        step.wait(),
        step.toolResponse(),
      ]);
      // Section file does NOT exist on disk -> must still block!
      assertBlocked(h.evaluate(attempt).result, 'worker title call must not short-circuit Stop gate');
    } finally {
      h.cleanup();
    }
  });

  test('swarm-lock-cli parseSafeFlags resists prototype-pollution flags (--__proto__, --constructor)', async () => {
    const { spawnSync } = await import('node:child_process');
    const tmp = makeTmpDir('aps-lockcli-proto-');
    try {
      const r = spawnSync(
        process.execPath,
        [LOCK_CLI, 'list', '--__proto__', 'polluted', '--constructor', 'evil', '--toString', 'bad'],
        { encoding: 'utf8', env: isolatedHookEnv({ PLUGIN_ROOT: PLUGIN_DIR, PLUGIN_DATA: path.join(tmp, 'state') }) }
      );
      assert.equal(r.status, 0, r.stderr);
      assert.match(r.stdout, /SWARM_LOCKS/);
    } finally {
      rmrf(tmp);
    }
  });

  test('coordinator, foreign swarms and unrelated skills are never gated', () => {
    const h = stopHarness('aps-scope-');
    try {
      const coordinator = [step.user(`/swarm 启动 ${SLUG}`), step.readSkill(null), step.planner('All groups launched.')];
      assertAllowedStop(h.evaluate(coordinator).result, 'coordinator');
      const foreign = [
        step.user('@draft-writer [swarm:other-swarm] write the blog post'),
        step.readSkill('draft-writer', 'other-swarm'),
        step.post('@editor done'),
        step.wait(),
        step.toolResponse(),
      ];
      assertAllowedStop(h.evaluate(foreign).result, 'foreign swarm');
      const unrelated = [
        step.user('review diff'),
        { type: 'TOOL_CALL', tool_calls: [{ name: 'read_file', args: { Path: '/plugins/gstack-swarm/skills/gstack-review/SKILL.md' } }] },
        step.planner('Done.'),
      ];
      assertAllowedStop(h.evaluate(unrelated).result, 'unrelated skill');
      const legacy = [step.user(workerBrief('producer')), step.readSkill('producer'), step.planner('Done.')];
      assertAllowedStop(h.evaluate(legacy).result, 'removed v0.2.0 role skill has no contract');
    } finally {
      h.cleanup();
    }
  });

  test('Stop hook process end-to-end (stdin/stdout JSON)', () => {
    const h = stopHarness('aps-stopproc-');
    try {
      const file = writeTranscript(
        path.join(h.root, 'proc.jsonl'),
        workerSteps('revision-checker', [step.post('@latex-typesetter [done] VERDICT: PASS'), step.wait(), step.toolResponse()])
      );
      const env = { PLUGIN_ROOT: PLUGIN_DIR, PLUGIN_DATA: h.stateDir };
      const blocked = runNodeHook(STOP_HOOK, stopPayload(file, { conversationId: 'conv-proc-1', cwd: h.cwd }), env);
      assert.equal(blocked.decision, 'continue');
      materialize(h.cwd, ['work/09-revisions/audit/revision-check.md']);
      const ok = runNodeHook(STOP_HOOK, stopPayload(file, { conversationId: 'conv-proc-2', cwd: h.cwd }), env);
      assert.deepEqual(ok, {});
    } finally {
      h.cleanup();
    }
  });
});
