/**
 * Extracts file targets from an OpenAI Codex `apply_patch` payload (`tool_input.command`), which is either the
 * patch text itself or an argv-like array such as `["apply_patch", "<patch>"]`.
 *
 *   *** Begin Patch
 *   *** Add File: path        -> write
 *   *** Update File: path     -> write   (optionally followed by `*** Move to: new-path` -> write)
 *   *** Delete File: path     -> delete
 *   *** End Patch
 */
const FILE_HEADER_RE = /^\*\*\*\s+(Add|Update|Delete)\s+File:\s*(.+?)\s*$/gim;
const MOVE_TO_RE = /^\*\*\*\s+Move\s+to:\s*(.+?)\s*$/gim;

function patchText(command) {
  if (Array.isArray(command)) return command.filter((x) => typeof x === 'string').join('\n');
  if (typeof command === 'string') return command;
  if (command && typeof command === 'object') {
    for (const k of ['patch', 'input', 'command']) {
      if (typeof command[k] === 'string') return command[k];
    }
  }
  return '';
}

function cleanPath(p) {
  return String(p || '')
    .trim()
    .replace(/^["'`](.*)["'`]$/s, '$1');
}

/** Returns `[{ path, op: 'write'|'delete' }]` in patch order, de-duplicated by path+op. */
export function parseApplyPatchTargets(command) {
  const text = patchText(command);
  const out = [];
  const seen = new Set();
  const push = (p, op) => {
    const cleaned = cleanPath(p);
    if (!cleaned) return;
    const key = `${op}\u0000${cleaned}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ path: cleaned, op });
  };
  // Walk headers and moves in document order
  const events = [];
  for (const m of text.matchAll(FILE_HEADER_RE)) {
    events.push({ idx: m.index, path: m[2], op: m[1].toLowerCase() === 'delete' ? 'delete' : 'write' });
  }
  for (const m of text.matchAll(MOVE_TO_RE)) {
    events.push({ idx: m.index, path: m[1], op: 'write' });
  }
  events.sort((a, b) => a.idx - b.idx);
  for (const e of events) push(e.path, e.op);
  return out;
}
