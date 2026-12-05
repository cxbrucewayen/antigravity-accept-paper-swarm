/**
 * Codex workspace hooks for accept-paper-swarm.
 *
 * Codex CLI does not load hooks bundled inside plugins installed with `codex plugin add` (verified on codex-cli
 * 0.173: the plugin's hooks never fire, even with --dangerously-bypass-hook-trust). It does load a project-level
 * `<workspace>/.codex/hooks.json` once the project is trusted (`codex exec --trust`, or accepting the trust prompt
 * interactively) and the hooks are approved (`/hooks`, or `--dangerously-bypass-hook-trust` headless).
 *
 * This module merges / removes accept-paper-swarm's handlers in that file without touching other tools' hooks:
 * our handlers carry a fixed `statusMessage` marker so they can be found, replaced idempotently and removed.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { atomicWriteJson, isPlainObject } from '../lib-swarm-scope.mjs';

export const CODEX_HOOK_MARKER = 'accept-paper-swarm guard';

const EVENTS = Object.freeze([
  ['PreToolUse', 'pre-tool', 'apply_patch|Edit|Write'],
  ['SubagentStop', 'subagent-stop', null],
  ['Stop', 'stop', null],
]);

export function codexWorkspaceHooksFile(workspace) {
  return path.join(path.resolve(workspace), '.codex', 'hooks.json');
}

function handler(hookEntryAbs, event) {
  const entry = path.resolve(hookEntryAbs).replace(/\\/g, '/');
  return { type: 'command', command: `node "${entry}" --host codex --event ${event}`, timeout: 15, statusMessage: CODEX_HOOK_MARKER };
}

function isOurs(h) {
  return isPlainObject(h) && h.statusMessage === CODEX_HOOK_MARKER;
}

function readHooksFile(file) {
  let raw;
  try {
    raw = fs.readFileSync(file, 'utf8');
  } catch (err) {
    if (err && err.code === 'ENOENT') return { hooks: {} };
    throw err;
  }
  if (!raw.trim()) return { hooks: {} };
  const parsed = JSON.parse(raw);
  if (!isPlainObject(parsed)) throw new Error(`${file}: root must be a JSON object`);
  if (parsed.hooks !== undefined && !isPlainObject(parsed.hooks)) throw new Error(`${file}: "hooks" must be an object`);
  if (!parsed.hooks) parsed.hooks = {};
  return parsed;
}

function stripOurs(doc) {
  for (const [event, groups] of Object.entries(doc.hooks)) {
    if (!Array.isArray(groups)) continue;
    const kept = [];
    for (const g of groups) {
      if (!isPlainObject(g) || !Array.isArray(g.hooks)) {
        kept.push(g);
        continue;
      }
      const hooks = g.hooks.filter((h) => !isOurs(h));
      if (hooks.length > 0) kept.push({ ...g, hooks });
    }
    if (kept.length > 0) doc.hooks[event] = kept;
    else delete doc.hooks[event];
  }
  return doc;
}

/** Merges our handlers into `<ws>/.codex/hooks.json` (idempotent). Returns `{ file, events }`. */
export function installCodexWorkspaceHooks({ workspace, hookEntry }) {
  if (!workspace) throw new Error('installCodexWorkspaceHooks: workspace is required');
  if (!hookEntry || !fs.existsSync(hookEntry)) throw new Error(`installCodexWorkspaceHooks: hook entry not found: ${hookEntry}`);
  const file = codexWorkspaceHooksFile(workspace);
  const doc = stripOurs(readHooksFile(file));
  for (const [event, flag, matcher] of EVENTS) {
    const group = matcher ? { matcher, hooks: [handler(hookEntry, flag)] } : { hooks: [handler(hookEntry, flag)] };
    doc.hooks[event] = [...(Array.isArray(doc.hooks[event]) ? doc.hooks[event] : []), group];
  }
  atomicWriteJson(file, doc);
  return { file, events: EVENTS.map(([e]) => e) };
}

/** Removes only our handlers; deletes the file when nothing else remains. Returns `{ file, removed }`. */
export function uninstallCodexWorkspaceHooks({ workspace }) {
  const file = codexWorkspaceHooksFile(workspace);
  if (!fs.existsSync(file)) return { file, removed: false };
  const doc = stripOurs(readHooksFile(file));
  const othersLeft = Object.keys(doc.hooks).length > 0 || Object.keys(doc).some((k) => k !== 'hooks');
  if (othersLeft) atomicWriteJson(file, doc);
  else fs.rmSync(file, { force: true });
  return { file, removed: true };
}
