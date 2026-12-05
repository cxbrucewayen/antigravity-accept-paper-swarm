/** Host adapter registry for hook-entry.mjs (Antigravity keeps its native pre-tool-write.mjs / stop-gate.mjs). */
import { normalizeHost } from '../core/host-profile.mjs';
import { claudeCodeAdapter } from './claude-code.mjs';
import { codexAdapter } from './codex.mjs';
import { geminiCliAdapter } from './gemini-cli.mjs';

const ADAPTERS = Object.freeze({
  'claude-code': claudeCodeAdapter,
  codex: codexAdapter,
  'gemini-cli': geminiCliAdapter,
});

export function getAdapter(host) {
  const id = normalizeHost(host);
  return id && Object.hasOwn(ADAPTERS, id) ? ADAPTERS[id] : null;
}

export { claudeCodeAdapter, codexAdapter, geminiCliAdapter };
