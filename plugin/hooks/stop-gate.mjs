#!/usr/bin/env node
/**
 * Antigravity `Stop` hook -> accept-paper-swarm Delivery & Artifact Contract Gate (v1.0.0).
 *
 * Fixes the v0.2.0 same-turn `post_message + swarm_wait` bypass (two coupled defects):
 *   - Defect 1: an unconditional `swarm_wait` short-circuit skipped every contract check.
 *   - Defect 2: every non-final `swarm_wait` was treated as a prior-turn boundary, slicing the
 *     current turn's `post_message` out of the evaluated window.
 * v1.0.0 algorithm:
 *   1. `isCompletedPriorSwarmWait(steps, idx)` decides precise wake boundaries.
 *   2. Five-way turn settlement: ask_question / pure standby / escalate-query / ticket / delivery.
 *   3. Delivery turns ALWAYS run anti-impersonation + `ROLE_CONTRACTS[suffix].check(combined, ctx)`
 *      (status token + on-disk non-empty artifact checks), even when `swarm_wait` was called.
 *   4. Blocks at most once per `(lastWakeIdx, loadedSkill)` turn.
 */
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  FORBIDDEN_OBJECT_KEYS,
  PAPER_SWARM_ROLES,
  atomicWriteJson,
  baseShardRole,
  detectSwarmWorkerRole,
  escapeRegExp,
  initialSwarmTag,
  isPlainObject,
  pluginSlug,
  readTranscriptHead,
  sanitizeId,
  stateRoot,
} from './lib-swarm-scope.mjs';
import { recordCoordinatorTurnEnd } from './core/run-state.mjs';
import {
  extractInlineSwarmBugReports,
  recordGateFriction,
  recordSwarmDiagnosticIncident,
} from './lib-swarm-diagnostics.mjs';

// ---------------------------------------------------------------------------------------------
// Filesystem helpers
// ---------------------------------------------------------------------------------------------

export function hasNonEmptyFile(filePath) {
  try {
    const st = fs.statSync(filePath);
    return st.isFile() && st.size > 0;
  } catch {
    return false;
  }
}

/** Recursively checks for at least one non-empty file (optionally filtered by extension regex). */
export function hasNonEmptyFileIn(dirPath, extRe = null, depth = 0) {
  if (!dirPath || depth > 8) return false;
  let entries;
  try {
    entries = fs.readdirSync(dirPath, { withFileTypes: true });
  } catch {
    return false;
  }
  for (const entry of entries) {
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      if (hasNonEmptyFileIn(full, extRe, depth + 1)) return true;
    } else if (entry.isFile() && (!extRe || extRe.test(entry.name)) && !/\.tmp\.\d+\./.test(entry.name)) {
      if (hasNonEmptyFile(full)) return true;
    }
  }
  return false;
}

const MD_RE = /\.md$/i;
const DEAI_MD_RE = /^deai-.+\.md$/i;
const JSON_RE = /\.json$/i;
const LAYOUT_JSON_RE = /\.layout\.json$/i;
const STD_CHAPTER_MD_RE = /^std-(?!cross-check\.md$)[a-z0-9-]+\.md$/i;
const TEX_RE = /\.tex$/i;

function w(ctx, ...segs) {
  return path.join(ctx.cwd, 'work', ...segs);
}

function requireFiles(ctx, relList) {
  const missing = relList.filter((rel) => !hasNonEmptyFile(w(ctx, ...rel.split('/'))));
  return missing.length ? `required non-empty file(s) not found on disk: ${missing.map((m) => `work/${m}`).join(', ')}` : null;
}

function requireDir(ctx, rel, extRe, label) {
  return hasNonEmptyFileIn(w(ctx, ...rel.split('/')), extRe) ? null : `no non-empty ${label} found under "work/${rel}/" on disk`;
}

// ---------------------------------------------------------------------------------------------
// 17 ROLE_CONTRACTS (architecture spec section 4.2 table B)
// ---------------------------------------------------------------------------------------------

function lastStatus(text, re) {
  const g = new RegExp(re.source, re.flags.includes('g') ? re.flags : `${re.flags}g`);
  let m;
  let last = null;
  while ((m = g.exec(text)) !== null) last = m[1].toUpperCase();
  return last;
}

function firstNonPassThroughStatus(statusRe, passThrough) {
  const m = /\(([^)]+)\)/.exec(statusRe.source);
  if (!m) return '';
  for (const tok of m[1].split('|')) {
    const clean = tok.trim().toUpperCase();
    if (clean && !passThrough.includes(clean)) return clean;
  }
  return '';
}

function makeContract({ statusRe, hint, files, passThrough = ['BLOCKED'] }) {
  const probeStatus = firstNonPassThroughStatus(statusRe, passThrough);
  return Object.freeze({
    statusRe,
    hint,
    check(text, ctx = {}) {
      const status = lastStatus(String(text || ''), statusRe);
      if (!status) {
        let artifactsOnDisk = false;
        if (ctx.hasExplicitCwd && probeStatus && typeof files === 'function') {
          try {
            artifactsOnDisk = !files(probeStatus, ctx);
          } catch { /* silent */ }
        }
        return artifactsOnDisk
          ? { ok: false, detail: `missing explicit status token (${hint})`, artifactsOnDisk: true }
          : { ok: false, detail: `missing explicit status token (${hint})` };
      }
      if (passThrough.includes(status)) return { ok: true, status };
      if (ctx.hasExplicitCwd && typeof files === 'function') {
        const detail = files(status, ctx);
        if (detail) return { ok: false, status, detail: `claimed "${status}", but ${detail}` };
      }
      return { ok: true, status };
    },
    missingReason(skillName, detail) {
      return `DELIVERY_CONTRACT_UNMET (${skillName}): ${detail || `include ${hint} and write your artifacts to disk`}. Fix the artifact or status line before parking (or post STATUS: BLOCKED / [escalate] to @coordinator).`;
    },
  });
}

export const ROLE_CONTRACTS = Object.freeze({
  'pdf-reader': makeContract({
    statusRe: /PDF_STATUS:\s*(READY_FOR_CHECK|REVISED|UNREADABLE|BLOCKED)\b/i,
    hint: '"PDF_STATUS: READY_FOR_CHECK|REVISED|UNREADABLE|BLOCKED"',
    passThrough: ['BLOCKED', 'UNREADABLE'],
    files: (s, ctx) =>
      requireDir(ctx, '01-exemplars/parsed', MD_RE, '.md parsed exemplar') ||
      requireDir(ctx, '01-exemplars/parsed', LAYOUT_JSON_RE, '.layout.json layout index'),
  }),
  'pdf-checker': makeContract({
    statusRe: /VERDICT:\s*(PASS|REVISE|UNREADABLE)\b/i,
    hint: '"VERDICT: PASS|REVISE|UNREADABLE"',
    passThrough: [],
    files: (s, ctx) => requireDir(ctx, '01-exemplars/audit', MD_RE, '.md check report'),
  }),
  'style-builder': makeContract({
    statusRe: /STYLE_STATUS:\s*(READY_FOR_CHECK|REVISED|BLOCKED)\b/i,
    hint: '"STYLE_STATUS: READY_FOR_CHECK|REVISED|BLOCKED"',
    files: (s, ctx) => {
      if (/^style-builder-\d+$/i.test(String(ctx.workerRole || ''))) {
        return (
          requireDir(ctx, '02-style/output/sections', STD_CHAPTER_MD_RE, 'sections/std-*.md chapter standard') ||
          requireDir(ctx, '02-style/process', JSON_RE, 'process/*.json shard record')
        );
      }
      return (
        requireFiles(ctx, [
          '02-style/output/writing-standard.md',
          '02-style/output/terminology-glossary.json',
          '02-style/output/quarantine-blacklist.json',
          '02-style/output/sections/std-cross-check.md',
        ]) || requireDir(ctx, '02-style/output/sections', STD_CHAPTER_MD_RE, 'sections/std-*.md chapter standard')
      );
    },
  }),
  'style-checker': makeContract({
    statusRe: /VERDICT:\s*(PASS|REVISE)\b/i,
    hint: '"VERDICT: PASS|REVISE"',
    passThrough: [],
    files: (s, ctx) => requireDir(ctx, '02-style/audit', MD_RE, '.md check report'),
  }),
  'asset-organizer': makeContract({
    statusRe: /ASSET_STATUS:\s*(READY_FOR_CHECK|REVISED|BLOCKED)\b/i,
    hint: '"ASSET_STATUS: READY_FOR_CHECK|REVISED|BLOCKED"',
    files: (s, ctx) =>
      requireFiles(ctx, [
        '03-assets/output/formula-symbol-ledger.md',
        '03-assets/output/frozen-metrics.json',
        '03-assets/output/figure-table-manifest.json',
        '03-assets/output/conflicts-and-gaps.json',
      ]),
  }),
  'asset-checker': makeContract({
    statusRe: /VERDICT:\s*(PASS|REVISE|NEEDS_AUTHOR_CONFIRMATION)\b/i,
    hint: '"VERDICT: PASS|REVISE|NEEDS_AUTHOR_CONFIRMATION"',
    passThrough: [],
    files: (s, ctx) =>
      requireDir(ctx, '03-assets/audit', MD_RE, '.md check report') ||
      (s === 'NEEDS_AUTHOR_CONFIRMATION' ? requireFiles(ctx, ['blackboard/hitl-wave1-questions.json']) : null),
  }),
  'lit-researcher': makeContract({
    statusRe: /LIT_STATUS:\s*(READY_FOR_CHECK|REVISED|INSUFFICIENT_EVIDENCE|BLOCKED)\b/i,
    hint: '"LIT_STATUS: READY_FOR_CHECK|REVISED|INSUFFICIENT_EVIDENCE|BLOCKED"',
    passThrough: ['BLOCKED', 'INSUFFICIENT_EVIDENCE'],
    files: (s, ctx) => requireFiles(ctx, ['04-literature/references.bib']) || requireDir(ctx, '04-literature/cards', JSON_RE, '.json evidence card'),
  }),
  'lit-checker': makeContract({
    statusRe: /VERDICT:\s*(PASS|REVISE)\b/i,
    hint: '"VERDICT: PASS|REVISE"',
    passThrough: [],
    files: (s, ctx) => requireDir(ctx, '04-literature/audit', MD_RE, '.md check report'),
  }),
  'outline-planner': makeContract({
    statusRe: /OUTLINE_STATUS:\s*(READY_FOR_PREREVIEW|READY|UPDATED|NEEDS_CITE|BLOCKED)\b/i,
    hint: '"OUTLINE_STATUS: READY_FOR_PREREVIEW|READY|UPDATED|NEEDS_CITE|BLOCKED"',
    passThrough: ['BLOCKED', 'NEEDS_CITE'],
    files: (s, ctx) =>
      requireFiles(ctx, [
        '05-outline/output/outline-blueprint.md',
        '05-outline/output/section-task-cards.json',
        '05-outline/output/global-macros.tex',
        '05-outline/output/claim-evidence-map.json',
      ]),
  }),
  'draft-writer': makeContract({
    statusRe: /DRAFT_STATUS:\s*(READY_FOR_CHECK|REVISED|BLOCKED)\b/i,
    hint: '"DRAFT_STATUS: READY_FOR_CHECK|REVISED|BLOCKED"',
    files: (s, ctx) => requireDir(ctx, '06-drafts/sections', TEX_RE, '.tex section file'),
  }),
  'draft-checker': makeContract({
    statusRe: /VERDICT:\s*(PASS|REVISE)\b/i,
    hint: '"VERDICT: PASS|REVISE"',
    passThrough: [],
    files: (s, ctx) => requireDir(ctx, '06-drafts/audit', MD_RE, '.md check report'),
  }),
  'latex-typesetter': makeContract({
    statusRe: /LATEX_STATUS:\s*(PASS_A_READY|PASS_B_READY|SOURCE_ONLY_READY|OVERFLOW_DIAGNOSED|REVISED|BLOCKED)\b/i,
    hint: '"LATEX_STATUS: PASS_A_READY|PASS_B_READY|SOURCE_ONLY_READY|OVERFLOW_DIAGNOSED|REVISED|BLOCKED"',
    files: (s, ctx) => {
      if (s === 'OVERFLOW_DIAGNOSED') return requireDir(ctx, 'blackboard/tickets', JSON_RE, '.json layout-capacity ticket');
      if (s === 'PASS_B_READY') {
        const hasBuildSource =
          hasNonEmptyFileIn(w(ctx, '07-latex', 'pass-b', 'build'), TEX_RE) ||
          hasNonEmptyFileIn(w(ctx, '09-revisions', 'working-copy'), TEX_RE) ||
          hasNonEmptyFileIn(w(ctx, '07-latex', 'response-letter', 'build'), TEX_RE) ||
          hasNonEmptyFileIn(w(ctx, '09-revisions', 'reports'), MD_RE) ||
          hasNonEmptyFile(w(ctx, '09-revisions', 'revision-contract.json'));
        if (!hasBuildSource) {
          return 'no non-empty .tex build source found under "work/07-latex/pass-b/build/" or "work/09-revisions/working-copy/" on disk';
        }
        const hasDeliverable = hasNonEmptyFileIn(path.join(ctx.cwd, 'deliverables')) || hasNonEmptyFileIn(w(ctx, 'deliverables'));
        return hasDeliverable ? null : 'no non-empty deliverable file found under "deliverables/" or "work/deliverables/" on disk';
      }
      const hasTex =
        hasNonEmptyFileIn(w(ctx, '07-latex', 'pass-a', 'build'), TEX_RE) ||
        hasNonEmptyFileIn(w(ctx, '07-latex', 'pass-b', 'build'), TEX_RE) ||
        hasNonEmptyFileIn(w(ctx, '07-latex', 'pass-marked', 'build'), TEX_RE) ||
        hasNonEmptyFileIn(w(ctx, '07-latex', 'response-letter', 'build'), TEX_RE) ||
        hasNonEmptyFileIn(w(ctx, '09-revisions', 'working-copy'), TEX_RE) ||
        (s === 'SOURCE_ONLY_READY' && hasNonEmptyFileIn(w(ctx, '09-revisions', 'reports'), MD_RE));
      return hasTex
        ? null
        : 'no non-empty .tex found under "work/07-latex/{pass-a,pass-b,pass-marked,response-letter}/build/" or "work/09-revisions/working-copy/" on disk';
    },
  }),
  'latex-checker': makeContract({
    statusRe: /VERDICT:\s*(PASS|REVISE|OVERFLOW_CONFIRMED)\b/i,
    hint: '"VERDICT: PASS|REVISE|OVERFLOW_CONFIRMED"',
    passThrough: [],
    files: (s, ctx) =>
      hasNonEmptyFileIn(w(ctx, '07-latex', 'pass-a', 'audit'), MD_RE) ||
      hasNonEmptyFileIn(w(ctx, '07-latex', 'pass-b', 'audit'), MD_RE) ||
      hasNonEmptyFileIn(w(ctx, '07-latex', 'pass-marked', 'audit'), MD_RE) ||
      hasNonEmptyFileIn(w(ctx, '07-latex', 'response-letter', 'audit'), MD_RE)
        ? null
        : 'no non-empty .md report found under "work/07-latex/{pass-a,pass-b,pass-marked,response-letter}/audit/" on disk',
  }),
  'sim-critic': makeContract({
    statusRe: /CRITIC_STATUS:\s*(PREREVIEW_READY|READY_FOR_TRIAGE|REVISED|BLOCKED)\b/i,
    hint: '"CRITIC_STATUS: PREREVIEW_READY|READY_FOR_TRIAGE|REVISED|BLOCKED"',
    files: (s, ctx) => requireDir(ctx, '08-reviews/critics', JSON_RE, '.json critique file'),
  }),
  'critic-checker': makeContract({
    statusRe: /VERDICT:\s*(PREREVIEW_PASS|PREREVIEW_REVISE|PASS|REVISE|NEEDS_AUTHOR_DECISION)\b/i,
    hint: '"VERDICT: PREREVIEW_PASS|PREREVIEW_REVISE|PASS|REVISE|NEEDS_AUTHOR_DECISION"',
    passThrough: [],
    files: (s, ctx) => {
      if (s === 'PREREVIEW_PASS' || s === 'PREREVIEW_REVISE') {
        return requireFiles(ctx, ['05-outline/audit/outline-prereview.md']);
      }
      const hasModeEDesign = hasNonEmptyFile(w(ctx, '08-reviews', 'audit', 'revision-design.md'));
      const modeAErr =
        requireFiles(ctx, ['08-reviews/audit/triage-report.md']) ||
        (s === 'PASS' || s === 'NEEDS_AUTHOR_DECISION' ? requireFiles(ctx, ['08-reviews/audit/actionable-tickets.json']) : null);
      if (!hasModeEDesign && modeAErr) return modeAErr;
      if (s === 'NEEDS_AUTHOR_DECISION') {
        const hasHitl =
          hasNonEmptyFile(w(ctx, 'blackboard', 'hitl-wave3-questions.json')) ||
          hasNonEmptyFile(w(ctx, '09-revisions', 'hitl-revision-questions.json'));
        if (!hasHitl) {
          return 'required non-empty file(s) not found on disk: work/blackboard/hitl-wave3-questions.json (or work/09-revisions/hitl-revision-questions.json)';
        }
      }
      return null;
    },
  }),
  'paper-reviser': makeContract({
    statusRe: /REVISION_STATUS:\s*(READY_FOR_CHECK|REVISED|BLOCKED)\b/i,
    hint: '"REVISION_STATUS: READY_FOR_CHECK|REVISED|BLOCKED"',
    files: (s, ctx) => {
      const hasRevContent =
        hasNonEmptyFileIn(w(ctx, '09-revisions', 'sections'), TEX_RE) ||
        hasNonEmptyFileIn(w(ctx, '09-revisions', 'working-copy'), TEX_RE) ||
        hasNonEmptyFileIn(w(ctx, '09-revisions', 'response-letter'), TEX_RE) ||
        hasNonEmptyFileIn(w(ctx, '09-revisions', 'reports'), MD_RE);
      if (!hasRevContent) {
        return 'no non-empty .tex/.md revised artifact found under "work/09-revisions/{sections,working-copy,response-letter,reports}/" on disk';
      }
      return requireDir(ctx, '09-revisions/trace', JSON_RE, '.json revision trace');
    },
  }),
  'revision-checker': makeContract({
    statusRe: /VERDICT:\s*(PASS|REVISE)\b/i,
    hint: '"VERDICT: PASS|REVISE"',
    passThrough: [],
    files: (s, ctx) => requireDir(ctx, '09-revisions/audit', MD_RE, '.md final check report'),
  }),
  'deai-checker': makeContract({
    statusRe: /DEAI_VERDICT:\s*(PASS|REVISE)\b/i,
    hint: '"DEAI_VERDICT: PASS|REVISE"',
    passThrough: [],
    files: (s, ctx) =>
      hasNonEmptyFileIn(w(ctx, '06-drafts', 'audit'), DEAI_MD_RE) || hasNonEmptyFileIn(w(ctx, '09-revisions', 'audit'), DEAI_MD_RE)
        ? null
        : 'no non-empty deai-*.md report found under "work/06-drafts/audit/" or "work/09-revisions/audit/" on disk',
  }),
});

// ---------------------------------------------------------------------------------------------
// Turn-boundary detection
// ---------------------------------------------------------------------------------------------

const WAKE_TYPES = new Set(['USER_INPUT', 'SYSTEM_MESSAGE', 'WAKEUP']);

function toolCallsOf(step) {
  return Array.isArray(step?.tool_calls) ? step.tool_calls : [];
}

function unquote(v) {
  if (typeof v !== 'string') return '';
  const t = v.trim();
  if (t.length >= 2 && t.startsWith('"') && t.endsWith('"')) {
    try {
      const parsed = JSON.parse(t);
      if (typeof parsed === 'string') return parsed;
    } catch {
      return t.slice(1, -1);
    }
  }
  return v;
}

function argOf(tc, ...names) {
  const a = tc?.args || tc?.arguments || {};
  if (typeof a === 'string') {
    try {
      return argOf({ args: JSON.parse(a) }, ...names);
    } catch {
      return '';
    }
  }
  for (const n of names) {
    if (Object.hasOwn(a, n) && a[n] !== undefined && a[n] !== null) return unquote(String(a[n]));
  }
  return '';
}

/**
 * A `swarm_wait` in `steps[idx]` is a COMPLETED prior-turn boundary only if a later step shows new activity:
 * a wake/user/system message, a tool call, or a non-empty planner response. A trailing immediate tool response
 * ("Waiting for a message...") or empty text means it is the CURRENT turn's pending park.
 */
export function isCompletedPriorSwarmWait(steps, idx) {
  if (!Array.isArray(steps)) return false;
  for (let j = idx + 1; j < steps.length; j++) {
    const s = steps[j];
    if (!s || typeof s !== 'object') continue;
    const type = String(s.type || '');
    if (WAKE_TYPES.has(type) || type === 'TOOL_CALL') return true;
    if (type === 'PLANNER_RESPONSE') {
      if (typeof s.content === 'string' && s.content.trim().length > 0) return true;
      if (toolCallsOf(s).length > 0) return true;
    }
  }
  return false;
}

function loadRecord(recordFile) {
  const rec = Object.create(null);
  try {
    const parsed = JSON.parse(fs.readFileSync(recordFile, 'utf8'));
    if (isPlainObject(parsed)) {
      for (const [k, v] of Object.entries(parsed)) {
        if (!FORBIDDEN_OBJECT_KEYS.has(k) && typeof v === 'string') rec[k] = v;
      }
    }
  } catch {
    /* fresh record */
  }
  return rec;
}

function saveRecord(recordFile, rec) {
  try {
    const keys = Object.keys(rec);
    while (keys.length > 500) delete rec[keys.shift()];
    atomicWriteJson(recordFile, rec);
  } catch {
    /* non-fatal */
  }
}

const SCOPE_AMENDMENT_RE = /\bSCOPE_AMENDMENT_NEEDED\b/i;
const ESCALATE_RE = /NEEDS_INPUT|STATUS:\s*BLOCKED|\[escalate\]|\[query\]|\[query-reply\]/i;
const TICKET_RE = /\[ticket\]|\[CITE_NEEDED/i;

function hasScopeAmendmentTicket(ctx) {
  const ticketsDir = path.join(ctx.cwd, 'work', 'blackboard', 'tickets');
  let entries;
  try {
    entries = fs.readdirSync(ticketsDir, { withFileTypes: true });
  } catch {
    return false;
  }
  const roleLow = String(ctx.workerRole || '').trim().toLowerCase().replace(/^@/, '');
  const baseLow = String(ctx.workerBaseRole || baseShardRole(roleLow)).trim().toLowerCase();

  for (const entry of entries) {
    if (!entry.isFile()) continue;
    const nameLow = entry.name.toLowerCase();
    if (!nameLow.endsWith('.json') || /\.tmp\.\d+\./.test(nameLow)) continue;
    const full = path.join(ticketsDir, entry.name);
    if (!hasNonEmptyFile(full)) continue;

    // 1. Filename convention match: `${workerRole}*amend*.json` or `${workerBaseRole}*amend*.json`
    if (
      nameLow.includes('amend') &&
      ((roleLow && nameLow.startsWith(roleLow)) || (baseLow && nameLow.startsWith(baseLow)))
    ) {
      return true;
    }

    // 2. Structured JSON match: `scenario === "SCOPE_AMENDMENT"` with matching requester role/baseRole
    try {
      const parsed = JSON.parse(fs.readFileSync(full, 'utf8'));
      if (!isPlainObject(parsed)) continue;
      if (String(parsed.scenario || '').trim().toUpperCase() !== 'SCOPE_AMENDMENT') continue;
      const reqRole = String(parsed.requester || '').trim().toLowerCase().replace(/^@/, '');
      if (!reqRole || reqRole === roleLow || reqRole === baseLow || baseShardRole(reqRole) === baseLow) {
        return true;
      }
    } catch {
      /* ignore malformed foreign ticket */
    }
  }
  return false;
}

function scopeAmendmentMissingReason(skillName, workerRole) {
  return `DELIVERY_CONTRACT_UNMET (${skillName}): you announced SCOPE_AMENDMENT_NEEDED, but no non-empty SCOPE_AMENDMENT ticket JSON exists under "work/blackboard/tickets/". Write work/blackboard/tickets/${workerRole}-amend-01.json (with scenario: "SCOPE_AMENDMENT", requester: "${workerRole}", target_role: "coordinator", and context { location, reason, options }) before parking.`;
}

function observeDeliveryOutcome(ctx, result) {
  try {
    const ruleCode = `${ctx.workerRole}:DELIVERY_CONTRACT_UNMET`;
    if (result.ok) {
      recordGateFriction(ctx.cwd, {
        tool: 'stop-gate', ruleCode, target: ctx.workerRole, role: ctx.workerRole, outcome: 'pass', module: 'plugin/hooks/stop-gate.mjs',
      });
      return;
    }
    if (result.artifactsOnDisk) {
      recordSwarmDiagnosticIncident(ctx.cwd, {
        dimension: 'D3', code: 'STOP_GATE_TOKEN_DRIFT', severity: 'P1', role: ctx.workerRole, module: 'plugin/hooks/stop-gate.mjs',
        humanSummary: `角色 @${ctx.workerRole} 所需磁盘产物已就绪，但回复漏带交付状态码被交付门禁打回。`,
        detail: `role=${ctx.workerRole} detail=${result.detail || ''}`,
      });
    }
    recordGateFriction(ctx.cwd, {
      tool: 'stop-gate', ruleCode, target: ctx.workerRole, role: ctx.workerRole, outcome: 'fail', module: 'plugin/hooks/stop-gate.mjs',
    });
  } catch { /* silent */ }
}

function observeInlineBugReports(cwd, role, text) {
  try {
    if (typeof text !== 'string' || !/\[swarm-bug/i.test(text)) return;
    for (const summary of extractInlineSwarmBugReports(text)) {
      recordSwarmDiagnosticIncident(cwd, {
        dimension: 'D8', code: 'AGENT_REPORTED_SWARM_BUG', severity: 'P1', role, module: 'plugin/hooks/stop-gate.mjs',
        humanSummary: summary, detail: `role=${role} summary=${summary}`, forceCreateLocal: true,
      });
    }
  } catch { /* silent */ }
}

export function evaluateStopContract(payload) {
  if (payload?.continuationActive === true) return {};
  const transcriptPath = payload?.transcriptPath;
  const hasTranscript = typeof transcriptPath === 'string' && transcriptPath.length > 0 && fs.existsSync(transcriptPath);
  const convId = payload?.conversationId || 'unknown';
  const slug = pluginSlug();
  const head = hasTranscript ? readTranscriptHead(transcriptPath) : '';
  const tag = head ? initialSwarmTag(head) : null;
  if (tag && tag !== slug.toLowerCase()) return {};

  const workerRole = hasTranscript
    ? detectSwarmWorkerRole(payload?.conversationId ? convId : transcriptPath, transcriptPath, head)
    : null;
  if (!workerRole) {
    if (typeof payload?.cwd === 'string' && payload.cwd.trim()) {
      try {
        recordCoordinatorTurnEnd({ cwd: payload.cwd });
      } catch { /* silent */ }
    }
    return {};
  }

  if (payload?.terminationReason !== 'NO_TOOL_CALL' || payload?.fullyIdle === false || !hasTranscript) {
    return {};
  }
  // Per-turn record id: never share one `unknown.json` between sessions that arrive without a conversationId
  const recordId = payload?.conversationId
    ? convId
    : `transcript-${crypto.createHash('sha256').update(path.resolve(transcriptPath)).digest('hex').slice(0, 24)}`;
  const workerBaseRole = baseShardRole(workerRole);

  let rawTranscript;
  try {
    rawTranscript = fs.readFileSync(transcriptPath, 'utf8');
  } catch {
    return {};
  }
  const steps = [];
  for (const line of rawTranscript.split('\n')) {
    const t = line.trim();
    if (!t) continue;
    try {
      const obj = JSON.parse(t);
      if (isPlainObject(obj)) steps.push(obj);
    } catch {
      /* skip malformed line */
    }
  }
  if (steps.length === 0) return {};

  const skillPathRe = new RegExp(`[/\\\\]skills[/\\\\](${escapeRegExp(slug)}-([a-z0-9-]+))[/\\\\]SKILL\\.md$`, 'i');

  // 1. Full-history scan: coordinator markers, loaded role skills, wake boundaries
  const loadedSkillHistory = [];
  let lastWakeIdx = -1;
  for (let i = 0; i < steps.length; i++) {
    const st = steps[i];
    const type = String(st.type || '');
    if (WAKE_TYPES.has(type)) lastWakeIdx = i;
    if (type === 'USER_INPUT' && typeof st.content === 'string' && /^\s*(?:<[^>]+>\s*)*\/swarm\b/i.test(st.content)) return {};
    for (const tc of toolCallsOf(st)) {
      const tName = String(tc?.name || '');
      if (tName === 'swarm_wait' && isCompletedPriorSwarmWait(steps, i)) lastWakeIdx = Math.max(lastWakeIdx, i);
      const p = argOf(tc, 'Path', 'path');
      if (p) {
        const m = skillPathRe.exec(p.trim());
        if (m && Object.hasOwn(ROLE_CONTRACTS, m[2].toLowerCase())) {
          loadedSkillHistory.push({ skill: m[1].toLowerCase(), suffix: m[2].toLowerCase() });
        }
      }
    }
  }

  // Resolve the evaluated skill: own role skill wins; otherwise the latest loaded one (impersonation candidate)
  let loadedSkill = null;
  let loadedRoleSuffix = null;
  const own = loadedSkillHistory.filter((x) => x.suffix === workerBaseRole);
  if (own.length > 0) {
    loadedSkill = own[own.length - 1].skill;
    loadedRoleSuffix = own[own.length - 1].suffix;
  } else if (loadedSkillHistory.length > 0) {
    const latest = loadedSkillHistory[loadedSkillHistory.length - 1];
    loadedSkill = latest.skill;
    loadedRoleSuffix = latest.suffix;
  } else if (PAPER_SWARM_ROLES.includes(workerBaseRole) && tag === slug.toLowerCase()) {
    // Briefed paper-swarm worker that never read its SKILL.md is still bound by its own contract
    loadedSkill = `${slug}-${workerBaseRole}`;
    loadedRoleSuffix = workerBaseRole;
  }
  if (!loadedSkill || !loadedRoleSuffix) return {};

  // 2. Current turn window
  const turnSteps = lastWakeIdx >= 0 ? steps.slice(lastWakeIdx + 1) : steps;
  let hasAskQuestion = false;
  let hasSwarmWait = false;
  let hasPostMessage = false;
  let lastPlannerText = '';
  let lastBoardText = '';
  const texts = [];
  const postMessages = [];
  for (const st of turnSteps) {
    if (st.type === 'PLANNER_RESPONSE' && typeof st.content === 'string' && st.content.trim()) {
      lastPlannerText = st.content;
      texts.push(st.content);
    }
    for (const tc of toolCallsOf(st)) {
      const tName = String(tc?.name || '');
      if (tName === 'ask_question') hasAskQuestion = true;
      else if (tName === 'swarm_wait') hasSwarmWait = true;
      else if (tName === 'post_message') {
        hasPostMessage = true;
        const msg = argOf(tc, 'text', 'message', 'Text');
        if (msg) {
          lastBoardText = msg;
          texts.push(msg);
          postMessages.push(msg);
        }
      }
    }
  }
  const combined = texts.join('\n');
  const plannerTrim = lastPlannerText.trim();
  if (postMessages.length > 0) {
    observeInlineBugReports(payload?.cwd ? path.resolve(payload.cwd) : process.cwd(), workerRole, postMessages.join('\n'));
  }

  // Branch 1: human question
  if (hasAskQuestion) return {};
  // Branch 2: pure standby / drained park (no post, no text)
  if (hasSwarmWait && !hasPostMessage && !plannerTrim) return {};
  // Branch 3: circuit breaker / blocked / read-only query (excluding SCOPE_AMENDMENT_NEEDED which requires a ticket on disk)
  const isScopeAmendment = SCOPE_AMENDMENT_RE.test(combined);
  if (!isScopeAmendment && (ESCALATE_RE.test(combined) || (!hasPostMessage && (plannerTrim.endsWith('?') || plannerTrim.endsWith('？'))))) {
    return {};
  }

  const gateDir = path.join(stateRoot(), 'stop-gate');
  const recordFile = path.join(gateDir, `${sanitizeId(recordId)}.json`);
  const rec = loadRecord(recordFile);
  const turnKey = `${lastWakeIdx}:${loadedSkill}`;
  if (Object.hasOwn(rec, turnKey) && rec[turnKey]) return {};

  const ctx = {
    cwd: payload?.cwd ? path.resolve(payload.cwd) : process.cwd(),
    hasExplicitCwd: typeof payload?.cwd === 'string' && payload.cwd.trim().length > 0,
    slug,
    workerRole,
    workerBaseRole,
    lastBoardText,
  };

  // Branch 3a: mid-flight scope amendment escalation (`SCOPE_AMENDMENT_NEEDED` · AC-160-20)
  if (isScopeAmendment) {
    if (!ctx.hasExplicitCwd || hasScopeAmendmentTicket(ctx)) {
      rec[turnKey] = 'met';
      saveRecord(recordFile, rec);
      return {};
    }
    rec[turnKey] = 'blocked_once';
    saveRecord(recordFile, rec);
    return {
      decision: 'continue',
      reason: `${scopeAmendmentMissingReason(loadedSkill, workerRole)} (This gate blocks at most once per turn.)`,
    };
  }

  // Branch 4: consult ticket parked mid-task ([ticket] / [CITE_NEEDED])
  if (TICKET_RE.test(combined)) {
    if (!ctx.hasExplicitCwd || hasNonEmptyFileIn(path.join(ctx.cwd, 'work', 'blackboard', 'tickets'), JSON_RE)) {
      rec[turnKey] = 'met';
      saveRecord(recordFile, rec);
      return {};
    }
    rec[turnKey] = 'blocked_once';
    saveRecord(recordFile, rec);
    return {
      decision: 'continue',
      reason: `DELIVERY_CONTRACT_UNMET (${loadedSkill}): you announced a [ticket]/[CITE_NEEDED] consult, but no non-empty ticket JSON exists under "work/blackboard/tickets/". Write work/blackboard/tickets/${workerRole}-<id>.json (ticket_id, requester, target_role, scenario, mode, hop_ttl=2, hops_used, status, context) before parking. (This gate blocks at most once per turn.)`,
    };
  }

  // Branch 5: delivery / verdict turn (WITH OR WITHOUT swarm_wait)
  let contract;
  let result;
  if (loadedRoleSuffix !== workerBaseRole) {
    contract = ROLE_CONTRACTS[loadedRoleSuffix];
    result = {
      ok: false,
      detail: `Zero-Trust Anti-Impersonation Guard: worker "@${workerRole}" cannot satisfy the Stop gate with "${loadedSkill}" (${loadedRoleSuffix} contract). Load "${slug}-${workerBaseRole}/SKILL.md" and fulfill your own role's delivery contract`,
    };
  } else {
    contract = ROLE_CONTRACTS[loadedRoleSuffix];
    const raw = contract.check(combined, ctx);
    result = typeof raw === 'boolean' ? { ok: raw } : raw || { ok: false };
  }

  observeDeliveryOutcome(ctx, result);
  if (result.ok) {
    rec[turnKey] = 'met';
    saveRecord(recordFile, rec);
    return {};
  }
  rec[turnKey] = 'blocked_once';
  saveRecord(recordFile, rec);
  return {
    decision: 'continue',
    reason: `${contract.missingReason(loadedSkill, result.detail)} (This gate blocks at most once per turn.)`,
  };
}

/**
 * Host-neutral delivery settlement on an agent's final text, used where the host reports the last assistant
 * message directly (Claude Code / Codex `SubagentStop.last_assistant_message`, Gemini CLI
 * `AfterAgent.prompt_response`) and by `aps-runtime-cli role-gate` / the aps-swarm orchestrator.
 * Mirrors branches 3-5 of `evaluateStopContract` without Antigravity transcript parsing:
 *   escalation / read-only question passthrough -> `[ticket]` consult file check -> the role's ROLE_CONTRACT.
 * Loop prevention (block at most once) is the caller's job (`stop_hook_active` on Claude Code / Codex / Gemini).
 * Returns `{ ok: true, settled, status? }` or `{ ok: false, settled, status?, reason }`.
 */
export function evaluateDeliveryText({ role, text, cwd, slug = pluginSlug() } = {}) {
  const base = baseShardRole(role);
  if (!base || !Object.hasOwn(ROLE_CONTRACTS, base)) return { ok: true, settled: 'not-a-paper-role' };
  const combined = String(text || '');
  const trimmed = combined.trim();
  const effectiveRole = String(role || '').trim().toLowerCase().replace(/^@/, '') || base;
  const hasExplicitCwd = typeof cwd === 'string' && cwd.trim().length > 0;
  const ctx = {
    cwd: hasExplicitCwd ? path.resolve(cwd) : process.cwd(),
    hasExplicitCwd,
    slug,
    workerRole: effectiveRole,
    workerBaseRole: base,
    lastBoardText: combined,
  };
  const skill = `${slug}-${base}`;
  if (SCOPE_AMENDMENT_RE.test(combined)) {
    if (!hasExplicitCwd || hasScopeAmendmentTicket(ctx)) {
      return { ok: true, settled: 'scope-amendment' };
    }
    return {
      ok: false,
      settled: 'scope-amendment',
      reason: scopeAmendmentMissingReason(skill, effectiveRole),
    };
  }
  if (ESCALATE_RE.test(combined) || trimmed.endsWith('?') || trimmed.endsWith('？')) {
    return { ok: true, settled: 'escalate' };
  }
  if (TICKET_RE.test(combined)) {
    if (!hasExplicitCwd || hasNonEmptyFileIn(path.join(ctx.cwd, 'work', 'blackboard', 'tickets'), JSON_RE)) {
      return { ok: true, settled: 'ticket' };
    }
    return {
      ok: false,
      settled: 'ticket',
      reason: `DELIVERY_CONTRACT_UNMET (${skill}): you announced a [ticket]/[CITE_NEEDED] consult, but no non-empty ticket JSON exists under "work/blackboard/tickets/". Write work/blackboard/tickets/${effectiveRole}-<id>.json (ticket_id, requester, target_role, scenario, mode, hop_ttl=2, hops_used, status, context) before ending your turn.`,
    };
  }
  const contract = ROLE_CONTRACTS[base];
  const raw = contract.check(combined, ctx);
  const result = typeof raw === 'boolean' ? { ok: raw } : raw || { ok: false };
  observeDeliveryOutcome(ctx, result);
  if (result.ok) return { ok: true, settled: 'delivery', status: result.status };
  return { ok: false, settled: 'delivery', status: result.status, reason: contract.missingReason(skill, result.detail) };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename);
if (isMain) {
  let raw = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (chunk) => {
    raw += chunk;
  });
  process.stdin.on('end', () => {
    try {
      const result = evaluateStopContract(JSON.parse(raw || '{}'));
      process.stdout.write(JSON.stringify(result) + '\n');
    } catch {
      process.stdout.write('{}\n');
    }
  });
}
