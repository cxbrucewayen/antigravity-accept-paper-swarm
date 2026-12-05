/**
 * Workspace "active run" marker for hosts whose pre-write hooks cannot identify the writing subagent
 * (Codex, Gemini CLI in native interactive mode).
 *
 * While `<cwd>/.<slug>/active-run.json` exists, role-agnostic invariants (read-only user source/data, frozen
 * revision TCB, plugin control dir, official templates) are enforced for every agent in that workspace. Outside a
 * run the hooks stay silent, so ordinary coding sessions in the same project (e.g. editing src/ experiment code)
 * are never blocked. The coordinator starts/stops a run with `aps-runtime-cli run start|stop`.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { atomicWriteJson, isPlainObject, pluginSlug } from '../lib-swarm-scope.mjs';
import { normalizeHost } from './host-profile.mjs';

export function activeRunFile(cwd, slug = pluginSlug()) {
  return path.join(path.resolve(cwd || process.cwd()), `.${slug}`, 'active-run.json');
}

export function readActiveRun(cwd, slug = pluginSlug()) {
  try {
    const rec = JSON.parse(fs.readFileSync(activeRunFile(cwd, slug), 'utf8'));
    return isPlainObject(rec) ? rec : { corrupt: true };
  } catch (err) {
    if (err && err.code === 'ENOENT') return null;
    // Unreadable marker: treat as active (fail closed toward enforcement)
    return { corrupt: true };
  }
}

export function isRunActive(cwd, slug = pluginSlug()) {
  return readActiveRun(cwd, slug) !== null;
}

export function startRun({ cwd, host = '', mode = '', slug = pluginSlug() } = {}) {
  const file = activeRunFile(cwd, slug);
  const record = {
    plugin: slug,
    host: normalizeHost(host) || String(host || ''),
    mode: String(mode || ''),
    startedAt: new Date().toISOString(),
  };
  atomicWriteJson(file, record);
  return { file, record };
}

export function stopRun({ cwd, slug = pluginSlug() } = {}) {
  const file = activeRunFile(cwd, slug);
  try {
    fs.unlinkSync(file);
    return { file, stopped: true };
  } catch {
    return { file, stopped: false };
  }
}
