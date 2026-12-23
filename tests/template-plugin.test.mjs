import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { test } from 'node:test';
import { checkSwarmOwnership, detectSwarmWorkerRole } from '../plugin/hooks/lib-swarm-scope.mjs';
import { evaluateStopContract } from '../plugin/hooks/stop-gate.mjs';
import { EXCLUDE_TOP, scaffoldSwarm } from '../scripts/scaffold.mjs';
import { validatePlugin } from '../scripts/validate-plugin.mjs';
import {
  EXPECTED_ROLES,
  LOCK_CLI,
  PLUGIN_DIR,
  PRE_TOOL_HOOK,
  REPO_ROOT,
  STOP_HOOK,
  isolatedHookEnv,
  makeTmpDir,
  rmrf,
  runNodeHook,
  withStateRoot,
} from './helpers/swarm-fixtures.mjs';

const SLUG = JSON.parse(fs.readFileSync(path.join(PLUGIN_DIR, 'plugin.json'), 'utf8')).name;
const LEGACY_ROLES = ['planner', 'producer', 'verifier'];
const SCAFFOLD_TARGET = SLUG === 'thesis-lab-swarm' ? 'manuscript-lab-swarm' : 'thesis-lab-swarm';

test('1. Official Antigravity Plugin Spec validation passes with zero errors and zero warnings', () => {
  const res = validatePlugin(PLUGIN_DIR);
  assert.equal(res.ok, true, `Validation errors: ${res.errors.join('; ')}`);
  assert.equal(res.pluginName, SLUG);
  assert.equal(res.warnings.length, 0, `Unexpected warnings: ${res.warnings.join('; ')}`);
});

test('2. Coexistence fast-path: unrelated conversations and other Swarms are NEVER blocked', () => {
  const tmp = makeTmpDir('agy-coexist-');
  const stateDir = path.join(tmp, 'plugin-data');
  const otherTranscript = path.join(tmp, 'other-swarm-transcript.jsonl');
  // Another Swarm plugin running a worker that happens to share one of our role names
  fs.writeFileSync(
    otherTranscript,
    JSON.stringify({
      type: 'USER_INPUT',
      content: '@draft-checker [swarm:other-swarm] You own reviewing files. Read skills/other-swarm-draft-checker/SKILL.md',
    }) + '\n'
  );

  const out = runNodeHook(
    PRE_TOOL_HOOK,
    {
      conversationId: 'conv-other-1',
      transcriptPath: otherTranscript,
      cwd: tmp,
      toolCall: { name: 'write_file', args: { Path: path.join(tmp, 'work', '06-drafts', 'sections', 'sec-01-intro.tex') } },
    },
    { PLUGIN_ROOT: PLUGIN_DIR, PLUGIN_DATA: stateDir }
  );
  assert.equal(out.decision, 'allow');
  rmrf(tmp);
});

test('3. Transcript @role detection + sharded worker fallback (`draft-writer-2` -> `draft-writer`)', () => {
  const tmp = makeTmpDir('agy-shard-');
  const stateDir = path.join(tmp, 'plugin-data');
  try {
    withStateRoot(stateDir, () => {
      fs.mkdirSync(path.join(tmp, `.${SLUG}`), { recursive: true });
      fs.writeFileSync(
        path.join(tmp, `.${SLUG}`, 'ownership.json'),
        JSON.stringify({
          'draft-writer': { allow: ['work/06-drafts/sections/**'], deny: ['work/**/audit/**'] },
          'draft-checker': { allow: ['work/06-drafts/audit/**'], deny: ['work/06-drafts/sections/**'] },
        })
      );

      const shardTranscript = path.join(tmp, 'draft-writer-2.jsonl');
      fs.writeFileSync(
        shardTranscript,
        JSON.stringify({
          type: 'USER_INPUT',
          content: `@draft-writer-2 [swarm:${SLUG}] 【必读技能】${SLUG}-draft-writer`,
        }) + '\n'
      );

      const role = detectSwarmWorkerRole('conv-shard-2', shardTranscript);
      assert.equal(role, 'draft-writer-2');

      const okWrite = checkSwarmOwnership({
        conversationId: 'conv-shard-2',
        transcriptPath: shardTranscript,
        filePath: path.join(tmp, 'work', '06-drafts', 'sections', 'sec-03-method.tex'),
        cwd: tmp,
      });
      assert.equal(okWrite.allowed, true);

      const badWrite = checkSwarmOwnership({
        conversationId: 'conv-shard-2',
        transcriptPath: shardTranscript,
        filePath: path.join(tmp, 'work', '06-drafts', 'audit', 'sec-03-check.md'),
        cwd: tmp,
      });
      assert.equal(badWrite.allowed, false);
      assert.match(badWrite.reason, /draft-writer-2/);
    });
  } finally {
    rmrf(tmp);
  }
});

test('4. Zero-Trust kernel invariant blocks @draft-checker from editing sections even without ownership.json', () => {
  const tmp = makeTmpDir('agy-inv-');
  const stateDir = path.join(tmp, 'plugin-data');
  const checkerTranscript = path.join(tmp, 'draft-checker.jsonl');
  fs.writeFileSync(
    checkerTranscript,
    JSON.stringify({
      type: 'USER_INPUT',
      content: `@draft-checker [swarm:${SLUG}] 【必读技能】${SLUG}-draft-checker`,
    }) + '\n'
  );

  const denied = runNodeHook(
    PRE_TOOL_HOOK,
    {
      conversationId: 'conv-checker-1',
      transcriptPath: checkerTranscript,
      cwd: tmp,
      toolCall: { name: 'edit_file', args: { Path: path.join(tmp, 'work', '06-drafts', 'sections', 'sec-01-intro.tex') } },
    },
    { PLUGIN_ROOT: PLUGIN_DIR, PLUGIN_DATA: stateDir }
  );
  assert.equal(denied.decision, 'deny');
  assert.match(denied.reason, /draft-checker/);

  const allowed = runNodeHook(
    PRE_TOOL_HOOK,
    {
      conversationId: 'conv-checker-1',
      transcriptPath: checkerTranscript,
      cwd: tmp,
      toolCall: { name: 'write_file', args: { Path: path.join(tmp, 'work', '06-drafts', 'audit', 'sec-01-check.md') } },
    },
    { PLUGIN_ROOT: PLUGIN_DIR, PLUGIN_DATA: stateDir }
  );
  assert.equal(allowed.decision, 'allow');
  rmrf(tmp);
});

test('5. Session-scoped freeze via CLI isolates Session A without blocking parallel Session B', () => {
  const tmp = makeTmpDir('agy-freeze-');
  const stateDir = path.join(tmp, 'plugin-data');
  const env = isolatedHookEnv({ PLUGIN_ROOT: PLUGIN_DIR, PLUGIN_DATA: stateDir });
  const dirA = path.join(tmp, 'work', 'slice-a');
  const dirB = path.join(tmp, 'work', 'slice-b');
  fs.mkdirSync(dirA, { recursive: true });
  fs.mkdirSync(dirB, { recursive: true });

  const setRes = spawnSync(process.execPath, [LOCK_CLI, 'freeze-session', '--session', 'sess-A', '--dir', dirA], {
    encoding: 'utf8',
    env,
  });
  assert.equal(setRes.status, 0, setRes.stderr);

  const blockA = runNodeHook(
    PRE_TOOL_HOOK,
    { conversationId: 'sess-A', cwd: tmp, toolCall: { name: 'edit_file', args: { Path: path.join(dirB, 'file.md') } } },
    env
  );
  assert.equal(blockA.decision, 'deny');
  assert.match(blockA.reason, /session-freeze/);

  const allowB = runNodeHook(
    PRE_TOOL_HOOK,
    { conversationId: 'sess-B', cwd: tmp, toolCall: { name: 'edit_file', args: { Path: path.join(dirB, 'file.md') } } },
    env
  );
  assert.equal(allowB.decision, 'allow');

  const clearRes = spawnSync(process.execPath, [LOCK_CLI, 'unfreeze-session', '--session', 'sess-A'], { encoding: 'utf8', env });
  assert.equal(clearRes.status, 0);

  const allowAAfter = runNodeHook(
    PRE_TOOL_HOOK,
    { conversationId: 'sess-A', cwd: tmp, toolCall: { name: 'edit_file', args: { Path: path.join(dirB, 'file.md') } } },
    env
  );
  assert.equal(allowAAfter.decision, 'allow');
  rmrf(tmp);
});

test('6. Stop delivery gate blocks once when draft-checker omits VERDICT, skips continuationActive & unrelated skills', () => {
  const tmp = makeTmpDir('agy-stop-');
  const stateDir = path.join(tmp, 'plugin-data');
  const env = { PLUGIN_ROOT: PLUGIN_DIR, PLUGIN_DATA: stateDir };

  const badTranscript = path.join(tmp, 'bad-checker.jsonl');
  fs.writeFileSync(
    badTranscript,
    [
      JSON.stringify({ type: 'USER_INPUT', content: `@draft-checker [swarm:${SLUG}] check sections` }),
      JSON.stringify({
        type: 'TOOL_CALL',
        tool_calls: [{ name: 'read_file', args: { Path: `/plugins/${SLUG}/skills/${SLUG}-draft-checker/SKILL.md` } }],
      }),
      JSON.stringify({ type: 'PLANNER_RESPONSE', content: 'Looks pretty good overall.' }),
    ].join('\n') + '\n'
  );

  const firstTry = runNodeHook(
    STOP_HOOK,
    { conversationId: 'conv-stop-1', transcriptPath: badTranscript, terminationReason: 'NO_TOOL_CALL', fullyIdle: true, continuationActive: false },
    env
  );
  assert.equal(firstTry.decision, 'continue');
  assert.match(firstTry.reason, /VERDICT/);

  const secondTry = runNodeHook(
    STOP_HOOK,
    { conversationId: 'conv-stop-1', transcriptPath: badTranscript, terminationReason: 'NO_TOOL_CALL', fullyIdle: true, continuationActive: true },
    env
  );
  assert.deepEqual(secondTry, {});

  const otherSkillTranscript = path.join(tmp, 'other-skill.jsonl');
  fs.writeFileSync(
    otherSkillTranscript,
    [
      JSON.stringify({ type: 'USER_INPUT', content: 'review diff' }),
      JSON.stringify({
        type: 'TOOL_CALL',
        tool_calls: [{ name: 'read_file', args: { Path: '/plugins/gstack-swarm/skills/gstack-review/SKILL.md' } }],
      }),
      JSON.stringify({ type: 'PLANNER_RESPONSE', content: 'Done.' }),
    ].join('\n') + '\n'
  );

  withStateRoot(stateDir, () => {
    const ignored = evaluateStopContract({
      conversationId: 'conv-stop-other',
      transcriptPath: otherSkillTranscript,
      terminationReason: 'NO_TOOL_CALL',
      fullyIdle: true,
      continuationActive: false,
    });
    assert.deepEqual(ignored, {});
  });
  rmrf(tmp);
});

test('7. Scaffold generator produces a valid domain Swarm with 1 + 17 renamed skills and a passing nested suite', () => {
  if (process.env.SWARM_NESTED_TEST === '1') return;
  const tmp = makeTmpDir('agy-scaffold-');
  const outDir = path.join(tmp, `antigravity-${SCAFFOLD_TARGET}`);

  const res = scaffoldSwarm({
    sourceRoot: REPO_ROOT,
    targetRoot: outDir,
    slug: SCAFFOLD_TARGET,
    title: 'Thesis Lab Swarm',
    domain: 'thesis writing, dissertation chapters',
    author: 'test-author',
    repoUrl: `https://github.com/test-author/antigravity-${SCAFFOLD_TARGET}`,
  });

  assert.equal(res.validation.ok, true);
  assert.equal(res.slug, SCAFFOLD_TARGET);
  const skillsDir = path.join(outDir, 'plugin', 'skills');
  assert.equal(fs.existsSync(path.join(skillsDir, SCAFFOLD_TARGET, 'SKILL.md')), true);
  for (const role of EXPECTED_ROLES) {
    const skillMd = path.join(skillsDir, `${SCAFFOLD_TARGET}-${role}`, 'SKILL.md');
    assert.equal(fs.existsSync(skillMd), true, `missing scaffolded skill ${SCAFFOLD_TARGET}-${role}`);
    assert.match(fs.readFileSync(skillMd, 'utf8'), new RegExp(`^---[\\s\\S]*?name:\\s*${SCAFFOLD_TARGET}-${role}\\b`));
  }
  const dirs = fs.readdirSync(skillsDir).filter((n) => fs.statSync(path.join(skillsDir, n)).isDirectory());
  assert.equal(dirs.length, 1 + EXPECTED_ROLES.length, `expected 19 skills, got ${dirs.join(', ')}`);
  assert.equal(dirs.some((d) => d.startsWith(`${SLUG}`)), false, 'no skill keeps the old slug');
  assert.deepEqual(res.renamedSkills.length, 1 + EXPECTED_ROLES.length);

  const manifest = JSON.parse(fs.readFileSync(path.join(outDir, 'plugin', 'plugin.json'), 'utf8'));
  assert.equal(manifest.name, SCAFFOLD_TARGET);
  assert.equal(manifest.displayName, 'Thesis Lab Swarm');

  const briefs = fs.readFileSync(path.join(skillsDir, SCAFFOLD_TARGET, 'references', 'brief-templates.md'), 'utf8');
  assert.equal(briefs.includes(`[swarm:${SCAFFOLD_TARGET}]`), true);
  assert.equal(briefs.includes(`[swarm:${SLUG}]`), false);

  const hooksCfg = JSON.parse(fs.readFileSync(path.join(outDir, 'plugin', 'hooks.json'), 'utf8'));
  assert.equal(Object.keys(hooksCfg).every((k) => k.startsWith(`${SCAFFOLD_TARGET}-`)), true, Object.keys(hooksCfg).join(', '));

  // dev/runtime state never leaks into the derived repo
  for (const excluded of ['.git', 'node_modules', '.gstack', 'work', `.${SLUG}`]) {
    assert.equal(fs.existsSync(path.join(outDir, excluded)), false, `${excluded} must not be copied`);
  }
  const gitignore = fs.readFileSync(path.join(outDir, '.gitignore'), 'utf8');
  assert.match(gitignore, new RegExp(`^\\.${SCAFFOLD_TARGET}/\\s*$`, 'm'));
  assert.doesNotMatch(gitignore, new RegExp(`^\\.${SLUG}/\\s*$`, 'm'));

  const testRun = spawnSync(process.execPath, ['--test', 'tests/template-plugin.test.mjs'], {
    cwd: outDir,
    encoding: 'utf8',
    env: isolatedHookEnv({ SWARM_NESTED_TEST: '1' }, { stripPluginRoot: true }),
  });
  assert.equal(testRun.status, 0, `Scaffolded repo tests failed:\n${testRun.stdout}\n${testRun.stderr}`);

  rmrf(tmp);
});

test('7b. Scaffold excludes .gstack, work, node_modules and the runtime manifest dir, and rewrites .gitignore', () => {
  if (process.env.SWARM_NESTED_TEST === '1') return;
  assert.deepEqual([...EXCLUDE_TOP].sort(), ['.accept-paper-swarm', '.git', '.gstack', 'dist', 'node_modules', 'work'].sort());

  const tmp = makeTmpDir('agy-scaffold-ex-');
  const src = path.join(tmp, 'src-repo');
  try {
    for (const entry of ['plugin', 'scripts', 'examples']) fs.cpSync(path.join(REPO_ROOT, entry), path.join(src, entry), { recursive: true });
    for (const f of ['package.json', '.gitignore']) fs.copyFileSync(path.join(REPO_ROOT, f), path.join(src, f));
    fs.writeFileSync(path.join(src, '.gitignore'), `node_modules/\nwork/\n.${SLUG}/\n.gstack/\n`);
    for (const rel of ['.gstack/qa-matrix.json', 'work/blackboard/state.json', `.${SLUG}/ownership.json`, 'node_modules/x/index.js', '.git/HEAD']) {
      fs.mkdirSync(path.dirname(path.join(src, rel)), { recursive: true });
      fs.writeFileSync(path.join(src, rel), '{}');
    }
    const out = path.join(tmp, 'out-repo');
    scaffoldSwarm({ sourceRoot: src, targetRoot: out, slug: SCAFFOLD_TARGET, title: 'Thesis Lab Swarm', domain: 'thesis writing' });
    for (const excluded of ['.gstack', 'work', `.${SLUG}`, 'node_modules', '.git']) {
      assert.equal(fs.existsSync(path.join(out, excluded)), false, `${excluded} leaked into scaffold output`);
    }
    const gi = fs.readFileSync(path.join(out, '.gitignore'), 'utf8');
    assert.ok(gi.includes(`.${SCAFFOLD_TARGET}/`));
    assert.ok(!gi.includes(`.${SLUG}/`));
    assert.equal(fs.existsSync(path.join(src, '.gstack', 'qa-matrix.json')), true, 'source repo is untouched');
  } finally {
    rmrf(tmp);
  }
});

test('8. Validator rejects Antigravity spec violations (unknown fields, frontmatter in AGENTS.md, bad Stop shape)', () => {
  const tmp = makeTmpDir('agy-bad-plugin-');
  const badPlugin = path.join(tmp, 'plugin');
  fs.mkdirSync(path.join(badPlugin, 'rules'), { recursive: true });
  fs.mkdirSync(path.join(badPlugin, 'hooks'), { recursive: true });
  fs.mkdirSync(path.join(badPlugin, 'skills', 'bad-swarm'), { recursive: true });

  fs.writeFileSync(
    path.join(badPlugin, 'plugin.json'),
    JSON.stringify({
      name: 'bad-swarm',
      description: 'Broken plugin for negative validation tests.',
      customUnsupportedField: true,
      suggestedPrompts: ['a', 'b', 'c', 'd'],
    })
  );
  fs.writeFileSync(path.join(badPlugin, 'rules', 'AGENTS.md'), '---\nname: invalid\n---\n# Bad rule\n');
  fs.writeFileSync(path.join(badPlugin, 'hooks', 'hooks.json'), '{}');
  fs.writeFileSync(
    path.join(badPlugin, 'hooks.json'),
    JSON.stringify({
      'unprefixed-stop': {
        Stop: [{ matcher: '*', hooks: [{ type: 'command', command: 'node ./hooks/missing.mjs' }] }],
      },
    })
  );
  fs.writeFileSync(path.join(badPlugin, 'skills', 'bad-swarm', 'SKILL.md'), '---\nname: bad-swarm\ndescription: test\n---\n# Body\n');

  const res = validatePlugin(badPlugin);
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.includes('unsupported top-level field "customUnsupportedField"')));
  assert.ok(res.errors.some((e) => e.includes('at most 3 items')));
  assert.ok(res.errors.some((e) => e.includes('without YAML frontmatter')));
  assert.ok(res.errors.some((e) => e.includes('Misplaced hooks/hooks.json')));
  assert.ok(res.errors.some((e) => e.includes('FLAT handler array')));
  assert.ok(res.warnings.some((w) => w.includes('prefixed with "bad-swarm-"')));

  rmrf(tmp);
});

test('9. Coordinator immunity: Coordinator loading orchestrator SKILL.md and briefing @outline-planner is NEVER misidentified as a worker', () => {
  const tmp = makeTmpDir('agy-coord-');
  const stateDir = path.join(tmp, 'plugin-data');
  fs.mkdirSync(path.join(tmp, `.${SLUG}`), { recursive: true });
  fs.writeFileSync(
    path.join(tmp, `.${SLUG}`, 'ownership.json'),
    JSON.stringify({
      'outline-planner': { allow: ['work/05-outline/output/**'], deny: ['work/deliverables/**'] },
    })
  );

  const coordTranscript = path.join(tmp, 'coordinator.jsonl');
  fs.writeFileSync(
    coordTranscript,
    [
      JSON.stringify({ type: 'USER_INPUT', content: `/swarm 启动 ${SLUG} 团队完成投稿前论文写作` }),
      JSON.stringify({
        type: 'TOOL_CALL',
        tool_calls: [{ name: 'read_file', args: { Path: path.join(PLUGIN_DIR, 'skills', SLUG, 'SKILL.md') } }],
      }),
      JSON.stringify({ type: 'PLANNER_RESPONSE', content: `已拉起 @outline-planner [swarm:${SLUG}] 负责大纲。` }),
    ].join('\n') + '\n'
  );

  const out = runNodeHook(
    PRE_TOOL_HOOK,
    {
      conversationId: 'conv-coord-main',
      transcriptPath: coordTranscript,
      cwd: tmp,
      toolCall: { name: 'write_file', args: { Path: path.join(tmp, 'work', 'deliverables', 'author-final-checklist.md') } },
    },
    { PLUGIN_ROOT: PLUGIN_DIR, PLUGIN_DATA: stateDir }
  );
  assert.equal(out.decision, 'allow');
  rmrf(tmp);
});

test('10. Multi-turn Stop gate: retains loadedSkill across swarm_wait wakeups and inspects post_message board verdicts', () => {
  const tmp = makeTmpDir('agy-multiturn-');
  const stateDir = path.join(tmp, 'plugin-data');
  const env = { PLUGIN_ROOT: PLUGIN_DIR, PLUGIN_DATA: stateDir };

  const transcript = path.join(tmp, 'checker-multiturn.jsonl');
  const turn1AndBadTurn2 = [
    JSON.stringify({ type: 'USER_INPUT', content: `@draft-checker [swarm:${SLUG}] check sections` }),
    JSON.stringify({
      type: 'TOOL_CALL',
      tool_calls: [{ name: 'read_file', args: { Path: `/plugins/${SLUG}/skills/${SLUG}-draft-checker/SKILL.md` } }],
    }),
    JSON.stringify({ type: 'TOOL_CALL', tool_calls: [{ name: 'post_message', args: { text: '@draft-writer-1 VERDICT: REVISE fix sec-02' } }] }),
    JSON.stringify({ type: 'TOOL_CALL', tool_calls: [{ name: 'swarm_wait', args: { since: 5, mentions_only: true } }] }),
    JSON.stringify({ type: 'TOOL_RESPONSE', content: '#8 @draft-checker revised sec-02' }),
    JSON.stringify({ type: 'PLANNER_RESPONSE', content: 'Re-checked section 2, looks good now!' }),
  ];
  fs.writeFileSync(transcript, turn1AndBadTurn2.join('\n') + '\n');

  const blockedTurn2 = runNodeHook(
    STOP_HOOK,
    { conversationId: 'conv-multi-1', transcriptPath: transcript, terminationReason: 'NO_TOOL_CALL', fullyIdle: true, continuationActive: false },
    env
  );
  assert.equal(blockedTurn2.decision, 'continue');
  assert.match(blockedTurn2.reason, /VERDICT/);

  const turn3PassViaBoard = [
    ...turn1AndBadTurn2,
    JSON.stringify({ type: 'TOOL_CALL', tool_calls: [{ name: 'swarm_wait', args: { since: 9, mentions_only: true } }] }),
    JSON.stringify({ type: 'TOOL_RESPONSE', content: '#11 @draft-checker final check' }),
    JSON.stringify({
      type: 'TOOL_CALL',
      tool_calls: [{ name: 'post_message', args: { text: '@latex-typesetter [done] VERDICT: PASS — report at work/06-drafts/audit/sec-02-check.md' } }],
    }),
    JSON.stringify({ type: 'PLANNER_RESPONSE', content: 'Posted final approval to the swarm board.' }),
  ];
  fs.writeFileSync(transcript, turn3PassViaBoard.join('\n') + '\n');

  const passedTurn3 = runNodeHook(
    STOP_HOOK,
    { conversationId: 'conv-multi-1', transcriptPath: transcript, terminationReason: 'NO_TOOL_CALL', fullyIdle: true, continuationActive: false },
    env
  );
  assert.deepEqual(passedTurn3, {});
  rmrf(tmp);
});

test('11. Anti-hallucination filesystem verification: outline-planner claiming OUTLINE_STATUS: READY without files on disk is caught', () => {
  const tmp = makeTmpDir('agy-fscheck-');
  const stateDir = path.join(tmp, 'plugin-data');
  const env = { PLUGIN_ROOT: PLUGIN_DIR, PLUGIN_DATA: stateDir };

  const plannerTranscript = path.join(tmp, 'outline-planner.jsonl');
  fs.writeFileSync(
    plannerTranscript,
    [
      JSON.stringify({ type: 'USER_INPUT', content: `@outline-planner [swarm:${SLUG}] plan the paper` }),
      JSON.stringify({
        type: 'TOOL_CALL',
        tool_calls: [{ name: 'read_file', args: { Path: `/plugins/${SLUG}/skills/${SLUG}-outline-planner/SKILL.md` } }],
      }),
      JSON.stringify({
        type: 'PLANNER_RESPONSE',
        content: 'OUTLINE_STATUS: READY\nWrote work/05-outline/output/{outline-blueprint.md,section-task-cards.json,global-macros.tex,claim-evidence-map.json}',
      }),
    ].join('\n') + '\n'
  );

  const hallucinated = runNodeHook(
    STOP_HOOK,
    { conversationId: 'conv-planner-halluc', transcriptPath: plannerTranscript, cwd: tmp, terminationReason: 'NO_TOOL_CALL', fullyIdle: true, continuationActive: false },
    env
  );
  assert.equal(hallucinated.decision, 'continue');
  assert.match(hallucinated.reason, /outline/i);

  const outDir = path.join(tmp, 'work', '05-outline', 'output');
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'outline-blueprint.md'), '# Blueprint\n');
  fs.writeFileSync(path.join(outDir, 'section-task-cards.json'), '{"sections":[]}');
  fs.writeFileSync(path.join(outDir, 'global-macros.tex'), '\\newcommand{\\R}{\\mathbb{R}}\n');
  fs.writeFileSync(path.join(outDir, 'claim-evidence-map.json'), '{"claims":[]}');

  const verified = runNodeHook(
    STOP_HOOK,
    { conversationId: 'conv-planner-real', transcriptPath: plannerTranscript, cwd: tmp, terminationReason: 'NO_TOOL_CALL', fullyIdle: true, continuationActive: false },
    env
  );
  assert.deepEqual(verified, {});
  rmrf(tmp);
});

test('12. Scaffold supports --force into pre-initialized Git repos and strips accidental antigravity- prefix', () => {
  if (process.env.SWARM_NESTED_TEST === '1') return;
  const tmp = makeTmpDir('agy-force-scaffold-');
  const existingRepo = path.join(tmp, 'antigravity-demo-domain-swarm');
  fs.mkdirSync(path.join(existingRepo, '.git'), { recursive: true });
  fs.writeFileSync(path.join(existingRepo, '.git', 'HEAD'), 'ref: refs/heads/main\n');
  fs.writeFileSync(path.join(existingRepo, 'README.md'), '# Placeholder\n');

  const res = scaffoldSwarm({
    sourceRoot: REPO_ROOT,
    targetRoot: existingRepo,
    slug: 'antigravity-demo-domain-swarm',
    title: 'Demo Domain Swarm',
    domain: 'demo domain tasks',
    force: true,
  });

  assert.equal(res.slug, 'demo-domain-swarm');
  assert.equal(res.validation.ok, true);
  assert.equal(fs.existsSync(path.join(existingRepo, '.git', 'HEAD')), true);
  const pkg = JSON.parse(fs.readFileSync(path.join(existingRepo, 'package.json'), 'utf8'));
  assert.equal(pkg.name, 'antigravity-demo-domain-swarm');
  rmrf(tmp);
});

test('13. Orchestrator SKILL.md and brief templates include open_board, title, 3-Strike breaker, Screenshot protocol and all 17 roles', () => {
  const orchMd = fs.readFileSync(path.join(PLUGIN_DIR, 'skills', SLUG, 'SKILL.md'), 'utf8');
  const briefsMd = fs.readFileSync(path.join(PLUGIN_DIR, 'skills', SLUG, 'references', 'brief-templates.md'), 'utf8');

  assert.match(orchMd, /open_board/);
  assert.match(orchMd, /action:\s*"title"/);
  assert.match(orchMd, /3-Strike/);
  assert.match(orchMd, /Screenshot:/);
  assert.match(orchMd, /init-workspace/);
  assert.match(orchMd, /template-probe/);
  assert.match(briefsMd, /\[escalate\]/);
  assert.match(briefsMd, /Screenshot:/);
  for (const role of EXPECTED_ROLES) {
    assert.match(briefsMd, new RegExp(`skills/${SLUG}-${role}/SKILL\\.md`), `brief for ${role}`);
  }
  assert.equal(fs.existsSync(path.join(PLUGIN_DIR, 'skills', SLUG, 'references', 'collaboration-playbooks.md')), true);
});

test('14. v1.0.0 skill tree: 1 coordinator + 17 role skills, names match folders, legacy placeholders removed', () => {
  const skillsDir = path.join(PLUGIN_DIR, 'skills');
  const dirs = fs.readdirSync(skillsDir).filter((n) => fs.statSync(path.join(skillsDir, n)).isDirectory()).sort();
  const expected = [SLUG, ...EXPECTED_ROLES.map((r) => `${SLUG}-${r}`)].sort();
  assert.deepEqual(dirs, expected);
  for (const legacy of LEGACY_ROLES) assert.equal(fs.existsSync(path.join(skillsDir, `${SLUG}-${legacy}`)), false, `${legacy} must be removed`);
  for (const dir of dirs) {
    const md = fs.readFileSync(path.join(skillsDir, dir, 'SKILL.md'), 'utf8');
    const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(md);
    assert.ok(m, `${dir}/SKILL.md lacks YAML frontmatter`);
    assert.match(m[1], new RegExp(`^name:\\s*${dir}\\s*$`, 'm'), `${dir}/SKILL.md name mismatch`);
    assert.match(m[1], /^description:/m, `${dir}/SKILL.md lacks description`);
  }
});

test('15. v1.6.0 manifest, 5-mode routing, scholarly playbook boundary, and built-in response-letter contracts', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(PLUGIN_DIR, 'plugin.json'), 'utf8'));
  const pkg = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'package.json'), 'utf8'));
  assert.equal(manifest.version, '1.8.0');
  assert.equal(pkg.version, '1.8.0');
  assert.ok(Array.isArray(manifest.suggestedPrompts) && manifest.suggestedPrompts.length <= 3);

  const scholarlyPlaybook = path.join(PLUGIN_DIR, 'skills', `${SLUG}-lit-researcher`, 'references', 'scholarly-sources-playbook.md');
  assert.equal(fs.existsSync(scholarlyPlaybook), true, 'missing scholarly-sources-playbook.md');
  const playbookText = fs.readFileSync(scholarlyPlaybook, 'utf8');
  assert.ok(playbookText.trim().length > 200, 'scholarly-sources-playbook.md must be non-empty');
  assert.doesNotMatch(playbookText, /rebuttal|response letter|point-by-point/i, 'scholarly-sources-playbook.md stays purely bibliographic');

  const reviewerPlaybook = path.join(PLUGIN_DIR, 'skills', SLUG, 'references', 'reviewer-response-playbook.md');
  assert.equal(fs.existsSync(reviewerPlaybook), true, 'missing reviewer-response-playbook.md');
  assert.ok(fs.readFileSync(reviewerPlaybook, 'utf8').trim().length > 200, 'reviewer-response-playbook.md must be non-empty');
  assert.equal(fs.existsSync(path.join(PLUGIN_DIR, 'assets', 'templates', 'response-letter', 'template-manifest.json')), true);
  assert.equal(fs.existsSync(path.join(PLUGIN_DIR, 'assets', 'templates', 'response-letter', 'response-template.sty')), true);

  const agents = fs.readFileSync(path.join(PLUGIN_DIR, 'rules', 'AGENTS.md'), 'utf8');
  assert.doesNotMatch(agents, /^---/, 'AGENTS.md must not have YAML frontmatter');
  assert.ok(Buffer.byteLength(agents, 'utf8') <= 2048, `AGENTS.md is ${Buffer.byteLength(agents, 'utf8')} bytes (budget 2 KB)`);

  const coordSkillText = fs.readFileSync(path.join(PLUGIN_DIR, 'skills', SLUG, 'SKILL.md'), 'utf8');
  for (const term of ['paper-revision', 'revision-init', 'response-letter-lint']) {
    assert.ok(agents.includes(term), `rules/AGENTS.md missing ${term}`);
    assert.ok(coordSkillText.includes(term), `coordinator SKILL.md missing ${term}`);
  }

  const surfaces = {
    'plugin.json': JSON.stringify(manifest),
    'package.json': JSON.stringify(pkg),
    'rules/AGENTS.md': agents,
    'coordinator SKILL.md': coordSkillText,
    'brief-templates.md': fs.readFileSync(path.join(PLUGIN_DIR, 'skills', SLUG, 'references', 'brief-templates.md'), 'utf8'),
    'scholarly-sources-playbook.md': playbookText,
  };
  for (const [name, text] of Object.entries(surfaces)) {
    assert.doesNotMatch(text, /<REPLACE_WITH_YOUR_DOMAIN_KEYWORDS>|My Domain Swarm/, `${name} has unreplaced template tokens`);
  }

  const readme = fs.readFileSync(path.join(REPO_ROOT, 'README.md'), 'utf8');
  assert.doesNotMatch(readme, /System\.Collections\.Hashtable/, 'README has PowerShell hashtable leftovers');
  assert.doesNotMatch(readme, /^``(?!`)/m, 'README has broken double-backtick fences');
  assert.equal((readme.match(/^```/gm) || []).length % 2, 0, 'README code fences are balanced');
  for (const role of EXPECTED_ROLES) assert.ok(readme.includes(`\`${role}\``), `README role table lacks ${role}`);
});

test('16. No personal home-directory literals anywhere under plugin/', () => {
  const personal = new RegExp(['[A-Za-z]:\\\\{1,2}', 'Users\\\\{1,2}[A-Za-z0-9._-]+|/', 'Users/[A-Za-z0-9._-]+/|/', 'home/[A-Za-z0-9._-]+/'].join(''));
  const offenders = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) walk(full);
      else if (/\.(md|json|mjs|js|svg|tex|sty)$/i.test(e.name) && personal.test(fs.readFileSync(full, 'utf8'))) offenders.push(path.relative(PLUGIN_DIR, full));
    }
  };
  walk(PLUGIN_DIR);
  assert.deepEqual(offenders, []);
});
