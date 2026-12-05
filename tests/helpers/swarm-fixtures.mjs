/**
 * Shared fixtures for the accept-paper-swarm v1.0.0 test suites.
 * Pure Node.js built-ins; no test framework coupling beyond node:assert.
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

export const REPO_ROOT = path.resolve(import.meta.dirname, '..', '..');
export const PLUGIN_DIR = path.join(REPO_ROOT, 'plugin');
export const HOOKS_DIR = path.join(PLUGIN_DIR, 'hooks');
export const PRE_TOOL_HOOK = path.join(HOOKS_DIR, 'pre-tool-write.mjs');
export const STOP_HOOK = path.join(HOOKS_DIR, 'stop-gate.mjs');
export const LOCK_CLI = path.join(HOOKS_DIR, 'swarm-lock-cli.mjs');
export const PAPER_CLI = path.join(HOOKS_DIR, 'paper-tools-cli.mjs');

export const SLUG = JSON.parse(fs.readFileSync(path.join(PLUGIN_DIR, 'plugin.json'), 'utf8')).name;

/** Mirrors the architecture spec section 4.1; asserted against PAPER_SWARM_ROLES in the suites. */
export const EXPECTED_ROLES = Object.freeze([
  'pdf-reader', 'pdf-checker',
  'style-builder', 'style-checker',
  'asset-organizer', 'asset-checker',
  'lit-researcher', 'lit-checker',
  'outline-planner',
  'draft-writer', 'draft-checker',
  'latex-typesetter', 'latex-checker',
  'sim-critic', 'critic-checker',
  'paper-reviser', 'revision-checker',
  'deai-checker',
]);
export const CHECKER_ROLES = EXPECTED_ROLES.filter((r) => r.endsWith('-checker'));
export const NON_CHECKER_ROLES = EXPECTED_ROLES.filter((r) => !r.endsWith('-checker'));
export const CHECKER_OR_CRITIC_ROLES = [...CHECKER_ROLES, 'sim-critic'];

export function makeTmpDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

export function rmrf(p) {
  try {
    fs.rmSync(p, { recursive: true, force: true });
  } catch {
    /* best effort on Windows file locks */
  }
}

/** Writes `content` to `<root>/<rel>`, creating parent folders. Returns the absolute path. */
export function writeRel(root, rel, content = 'x\n') {
  const full = path.join(root, ...rel.split('/'));
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, typeof content === 'string' ? content : JSON.stringify(content, null, 2));
  return full;
}

/**
 * Builds a child-process env isolated from any parent SWARM_STATE_ROOT / SWARM_PLUGIN_SLUG overrides,
 * so PLUGIN_DATA passed by a test is guaranteed to be honored by stateRoot().
 */
export function isolatedHookEnv(envExtra = {}, { stripPluginRoot = false } = {}) {
  const env = { ...process.env };
  delete env.SWARM_STATE_ROOT;
  delete env.SWARM_PLUGIN_SLUG;
  delete env.ANTIGRAVITY_CONVERSATION_ID;
  if (stripPluginRoot) {
    delete env.PLUGIN_ROOT;
    delete env.PLUGIN_DATA;
  }
  return { ...env, ...envExtra };
}

/** Runs `fn` with PLUGIN_DATA pointed at an isolated state root (and SWARM_STATE_ROOT cleared), restoring afterwards. */
export function withStateRoot(stateDir, fn) {
  const prevData = process.env.PLUGIN_DATA;
  const prevStateRoot = process.env.SWARM_STATE_ROOT;
  const prevSlug = process.env.SWARM_PLUGIN_SLUG;
  process.env.PLUGIN_DATA = stateDir;
  delete process.env.SWARM_STATE_ROOT;
  delete process.env.SWARM_PLUGIN_SLUG;
  try {
    return fn();
  } finally {
    if (prevData === undefined) delete process.env.PLUGIN_DATA;
    else process.env.PLUGIN_DATA = prevData;
    if (prevStateRoot === undefined) delete process.env.SWARM_STATE_ROOT;
    else process.env.SWARM_STATE_ROOT = prevStateRoot;
    if (prevSlug === undefined) delete process.env.SWARM_PLUGIN_SLUG;
    else process.env.SWARM_PLUGIN_SLUG = prevSlug;
  }
}

export function writeTranscript(file, steps) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, steps.map((s) => JSON.stringify(s)).join('\n') + '\n');
  return file;
}

export function skillPath(roleSuffix, slug = SLUG) {
  return roleSuffix ? `/plugins/${slug}/skills/${slug}-${roleSuffix}/SKILL.md` : `/plugins/${slug}/skills/${slug}/SKILL.md`;
}

export const step = {
  user: (content) => ({ type: 'USER_INPUT', content }),
  system: (content) => ({ type: 'SYSTEM_MESSAGE', content }),
  readSkill: (roleSuffix, slug = SLUG) => ({
    type: 'TOOL_CALL',
    tool_calls: [{ name: 'read_file', args: { Path: skillPath(roleSuffix, slug) } }],
  }),
  post: (text) => ({ type: 'TOOL_CALL', tool_calls: [{ name: 'post_message', args: { text } }] }),
  wait: (since = 1) => ({ type: 'TOOL_CALL', tool_calls: [{ name: 'swarm_wait', args: { since, mentions_only: true } }] }),
  postAndWait: (text, since = 1) => ({
    type: 'TOOL_CALL',
    tool_calls: [
      { name: 'post_message', args: { text } },
      { name: 'swarm_wait', args: { since, mentions_only: true } },
    ],
  }),
  ask: () => ({
    type: 'TOOL_CALL',
    tool_calls: [{ name: 'ask_question', args: { questions: [{ question: 'Which template?', options: ['(Recommended) NeurIPS', 'ICML'] }] } }],
  }),
  title: (title = 'Paper swarm') => ({ type: 'TOOL_CALL', tool_calls: [{ name: 'swarm', args: { action: 'title', title } }] }),
  toolResponse: (content = 'Waiting for a message...') => ({ type: 'TOOL_RESPONSE', content }),
  planner: (content) => ({ type: 'PLANNER_RESPONSE', content }),
};

/** First message of a worker spawned by the coordinator via swarm{action:"add"}. */
export function workerBrief(role, slug = SLUG) {
  return `@${role} [swarm:${slug}] You own your role outputs. Read skills/${slug}-${role.replace(/-\d+$/, '')}/SKILL.md first. Use read_board / post_message.`;
}

/** Builds a worker transcript: brief + loading the role SKILL.md + extra steps. */
export function workerSteps(role, extra = [], { skillRole } = {}) {
  const base = role.replace(/-\d+$/, '');
  return [step.user(workerBrief(role)), step.readSkill(skillRole || base), ...extra];
}

export function stopPayload(transcriptPath, { conversationId, cwd, continuationActive = false } = {}) {
  const payload = {
    conversationId: conversationId || `conv-${Math.random().toString(36).slice(2)}`,
    transcriptPath,
    terminationReason: 'NO_TOOL_CALL',
    fullyIdle: true,
    continuationActive,
  };
  if (cwd) payload.cwd = cwd;
  return payload;
}

export function runNodeHook(scriptPath, stdinObj, envExtra = {}) {
  const r = spawnSync(process.execPath, [scriptPath], {
    input: JSON.stringify(stdinObj),
    encoding: 'utf8',
    env: isolatedHookEnv(envExtra),
  });
  assert.equal(r.status, 0, `Hook exited ${r.status}: ${r.stderr}`);
  return JSON.parse((r.stdout || '{}').trim() || '{}');
}

/** Runs paper-tools-cli.mjs as a child process. Returns { status, stdout, stderr, json }. */
export function runPaperCli(args, { cwd = REPO_ROOT, env } = {}) {
  const r = spawnSync(process.execPath, [PAPER_CLI, ...args], {
    cwd,
    encoding: 'utf8',
    env: env || isolatedHookEnv(),
  });
  let json = null;
  try {
    json = JSON.parse((r.stdout || '').trim());
  } catch {
    json = null;
  }
  return { status: r.status, stdout: r.stdout, stderr: r.stderr, json };
}

/** Process env with every PATH-like key removed and PATH set to `pathValue` (Windows keys are case-insensitive). */
export function envWithPath(pathValue) {
  const env = {};
  for (const [k, v] of Object.entries(isolatedHookEnv())) {
    if (k.toLowerCase() === 'path') continue;
    env[k] = v;
  }
  env.PATH = pathValue;
  return env;
}

/** Returns the first defined property among `names` (tolerates singular/plural field naming). */
export function pick(obj, ...names) {
  for (const n of names) {
    if (obj && obj[n] !== undefined) return obj[n];
  }
  return undefined;
}

export function asArray(v) {
  if (Array.isArray(v)) return v;
  if (v === undefined || v === null || v === false) return [];
  return [v];
}

export function jsonIncludes(value, needle) {
  return JSON.stringify(value ?? null).includes(needle);
}

/** Required non-empty files per role for a delivery turn (architecture spec 4.2(B)). */
export const ROLE_DELIVERY_FIXTURES = Object.freeze({
  'pdf-reader': {
    token: 'PDF_STATUS: READY_FOR_CHECK',
    files: ['work/01-exemplars/parsed/paper-01.md', 'work/01-exemplars/parsed/paper-01.layout.json'],
  },
  'pdf-checker': { token: 'VERDICT: PASS', files: ['work/01-exemplars/audit/paper-01-check.md'] },
  'style-builder': {
    token: 'STYLE_STATUS: READY_FOR_CHECK',
    files: [
      'work/02-style/output/writing-standard.md',
      'work/02-style/output/terminology-glossary.json',
      'work/02-style/output/quarantine-blacklist.json',
      'work/02-style/output/sections/std-cross-check.md',
      'work/02-style/output/sections/std-01-intro.md',
    ],
  },
  'style-checker': { token: 'VERDICT: PASS', files: ['work/02-style/audit/style-check.md'] },
  'asset-organizer': {
    token: 'ASSET_STATUS: READY_FOR_CHECK',
    files: [
      'work/03-assets/output/formula-symbol-ledger.md',
      'work/03-assets/output/frozen-metrics.json',
      'work/03-assets/output/figure-table-manifest.json',
      'work/03-assets/output/conflicts-and-gaps.json',
    ],
  },
  'asset-checker': {
    token: 'VERDICT: NEEDS_AUTHOR_CONFIRMATION',
    files: ['work/03-assets/audit/asset-check.md', 'work/blackboard/hitl-wave1-questions.json'],
  },
  'lit-researcher': {
    token: 'LIT_STATUS: READY_FOR_CHECK',
    files: ['work/04-literature/references.bib', 'work/04-literature/cards/vaswani2017attention.json'],
  },
  'lit-checker': { token: 'VERDICT: PASS', files: ['work/04-literature/audit/lit-check.md'] },
  'outline-planner': {
    token: 'OUTLINE_STATUS: READY',
    files: [
      'work/05-outline/output/outline-blueprint.md',
      'work/05-outline/output/section-task-cards.json',
      'work/05-outline/output/global-macros.tex',
      'work/05-outline/output/claim-evidence-map.json',
    ],
  },
  'draft-writer': { token: 'DRAFT_STATUS: READY_FOR_CHECK', files: ['work/06-drafts/sections/sec-01-intro.tex'] },
  'draft-checker': { token: 'VERDICT: REVISE', files: ['work/06-drafts/audit/sec-01-check.md'] },
  'latex-typesetter': {
    token: 'LATEX_STATUS: PASS_B_READY',
    files: ['work/07-latex/pass-b/build/main.tex', 'work/deliverables/paper.pdf'],
  },
  'latex-checker': { token: 'VERDICT: PASS', files: ['work/07-latex/pass-a/audit/latex-check.md'] },
  'sim-critic': { token: 'CRITIC_STATUS: READY_FOR_TRIAGE', files: ['work/08-reviews/critics/critic-1.json'] },
  'critic-checker': {
    token: 'VERDICT: NEEDS_AUTHOR_DECISION',
    files: [
      'work/08-reviews/audit/triage-report.md',
      'work/08-reviews/audit/actionable-tickets.json',
      'work/blackboard/hitl-wave3-questions.json',
    ],
  },
  'paper-reviser': {
    token: 'REVISION_STATUS: READY_FOR_CHECK',
    files: ['work/09-revisions/sections/sec-03-method.tex', 'work/09-revisions/trace/revision-trace-1.json'],
  },
  'revision-checker': { token: 'VERDICT: PASS', files: ['work/09-revisions/audit/revision-check.md'] },
  'deai-checker': { token: 'DEAI_VERDICT: PASS', files: ['work/06-drafts/audit/deai-sec-01.md'] },
});

export function materialize(root, relFiles) {
  for (const rel of relFiles) writeRel(root, rel, rel.endsWith('.json') ? '{"ok":true}\n' : '% content\nnon-empty\n');
}
