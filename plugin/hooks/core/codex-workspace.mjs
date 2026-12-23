/**
 * Codex workspace hooks for accept-paper-swarm.
 *
 * Codex CLI does not load hooks bundled inside plugins installed with `codex plugin add` (verified on codex-cli
 * 0.173: `plugin_hooks` is removed). It loads project-level `<workspace>/.codex/hooks.json` once the project
 * is trusted (`codex exec --trust`, or accepting the trust prompt interactively) and the hooks are approved
 * (`/hooks`, or `--dangerously-bypass-hook-trust` headless).
 *
 * This module merges / removes / inspects accept-paper-swarm's handlers in `<ws>/.codex/hooks.json` without
 * touching other tools' hooks: our handlers carry a fixed `statusMessage` marker so they can be found, replaced
 * idempotently, queried for status, and removed cleanly.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { atomicWriteJson, isPlainObject } from '../lib-swarm-scope.mjs';

export const CODEX_HOOK_MARKER = 'accept-paper-swarm guard';

const EVENTS = Object.freeze([
  ['PreToolUse', 'pre-tool', 'Bash|apply_patch|Edit|Write|swarm|mcp__.*__swarm'],
  ['UserPromptSubmit', null, null],
  ['SubagentStart', 'subagent-start', null],
  ['SubagentStop', 'subagent-stop', null],
  ['Stop', 'stop', null],
]);

export function codexWorkspaceHooksFile(workspace) {
  return path.join(path.resolve(workspace), '.codex', 'hooks.json');
}

function psSingleQuote(value) {
  // PowerShell treats ASCII `'` and Unicode smart single quotes (\u2018/\u2019/\u201A/\u201B) as string delimiters
  return `'${String(value).replace(/['\u2018\u2019\u201A\u201B]/g, (q) => q + q)}'`;
}

function resolveWinNode(pinNode, nodeBin) {
  return nodeBin
    ? `& ${psSingleQuote(nodeBin)}`
    : pinNode
      ? `& ${psSingleQuote(process.execPath)}`
      : 'node';
}

function handler(hookEntryAbs, event, { pinNode = false, nodeBin = '' } = {}) {
  const entry = path.resolve(hookEntryAbs).replace(/\\/g, '/');
  const winNode = resolveWinNode(pinNode, nodeBin);
  return {
    type: 'command',
    command: `node "${entry}" --host codex --event ${event}`,
    commandWindows: `${winNode} ${psSingleQuote(entry)} --host codex --event ${event}`,
    timeout: 15,
    statusMessage: CODEX_HOOK_MARKER,
  };
}

function prePromptHandler(prePromptAbs, { pinNode = false, nodeBin = '' } = {}) {
  const entry = path.resolve(prePromptAbs).replace(/\\/g, '/');
  const winNode = resolveWinNode(pinNode, nodeBin);
  return {
    type: 'command',
    command: `node "${entry}" --host codex`,
    commandWindows: `${winNode} ${psSingleQuote(entry)} --host codex`,
    timeout: 5,
    statusMessage: CODEX_HOOK_MARKER,
  };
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

/** Merges our handlers into `<ws>/.codex/hooks.json` (idempotent). Returns `{ host, file, events, gitignoreHint }`. */
export function installCodexWorkspaceHooks({ workspace, hookEntry, prePromptEntry = '', pinNode = false, nodeBin = '' }) {
  if (!workspace) throw new Error('installCodexWorkspaceHooks: workspace is required');
  if (!hookEntry || !fs.existsSync(hookEntry)) throw new Error(`installCodexWorkspaceHooks: hook entry not found: ${hookEntry}`);
  const resolvedPrePrompt = prePromptEntry
    ? path.resolve(prePromptEntry)
    : path.join(path.dirname(path.resolve(hookEntry)), 'pre-prompt-update.mjs');
  const file = codexWorkspaceHooksFile(workspace);
  const doc = stripOurs(readHooksFile(file));
  for (const [event, flag, matcher] of EVENTS) {
    const h = flag === null
      ? prePromptHandler(resolvedPrePrompt, { pinNode, nodeBin })
      : handler(hookEntry, flag, { pinNode, nodeBin });
    const group = matcher ? { matcher, hooks: [h] } : { hooks: [h] };
    doc.hooks[event] = [...(Array.isArray(doc.hooks[event]) ? doc.hooks[event] : []), group];
  }
  atomicWriteJson(file, doc);
  return {
    host: 'codex',
    file,
    events: EVENTS.map(([e]) => e),
    gitignoreHint: 'Add .codex/hooks.json to .gitignore because it embeds your local absolute hook-entry path.',
  };
}

/** Removes only our handlers; deletes the file when nothing else remains. Returns `{ host, file, removed }`. */
export function uninstallCodexWorkspaceHooks({ workspace }) {
  const file = codexWorkspaceHooksFile(workspace);
  if (!fs.existsSync(file)) return { host: 'codex', file, removed: false };
  const doc = stripOurs(readHooksFile(file));
  const othersLeft = Object.keys(doc.hooks).length > 0 || Object.keys(doc).some((k) => k !== 'hooks');
  if (othersLeft) atomicWriteJson(file, doc);
  else fs.rmSync(file, { force: true });
  return { host: 'codex', file, removed: true };
}

/** Reports whether accept-paper-swarm hooks are installed in `<ws>/.codex/hooks.json`. */
export function codexWorkspaceHooksStatus({ workspace }) {
  const file = codexWorkspaceHooksFile(workspace);
  if (!fs.existsSync(file)) return { host: 'codex', installed: false, file, events: [] };
  let doc;
  try {
    doc = readHooksFile(file);
  } catch {
    return { host: 'codex', installed: false, file, events: [] };
  }
  const events = [];
  for (const [event, groups] of Object.entries(doc.hooks)) {
    if (!Array.isArray(groups)) continue;
    const has = groups.some((g) => isPlainObject(g) && Array.isArray(g.hooks) && g.hooks.some((h) => isOurs(h)));
    if (has) events.push(event);
  }
  return { host: 'codex', installed: events.length > 0, file, events };
}
