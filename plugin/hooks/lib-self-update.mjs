/**
 * accept-paper-swarm v1.8.0 — Fast GitHub Update Check, Safe Self-Upgrade & Cross-Host Handoff Kernel.
 * Pure Layer-1 module (`CYCLES: []`, zero npm deps): R3 imports ONLY `node:*`, `./lib-swarm-scope.mjs`, `./core/host-profile.mjs`.
 */
import { spawnSync } from 'node:child_process';
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as http from 'node:http';
import * as os from 'node:os';
import * as path from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import {
  FORBIDDEN_OBJECT_KEYS, atomicWriteJson, hasWindowsAdsStream, homeDir, isPlainObject, pluginRoot, pluginSlug,
} from './lib-swarm-scope.mjs';
import { HOSTS, apsHomeMode, normalizeHost, resolveApsUserHome } from './core/host-profile.mjs';

// --- Frozen Constants & SelfUpdateError (§2.2) ---

export const UPDATE_STATE_SCHEMA = 'aps-update-state/1';
export const HANDOFF_SCHEMA = 'aps-upgrade-handoff/1';
export const DEFAULT_UPDATE_REMOTE_URL = 'https://github.com/cxbrucewayen/antigravity-accept-paper-swarm.git';
export const DEFAULT_UPDATE_CHECK_TTL_MS = 15 * 60 * 1000, DEFAULT_NEGATIVE_BACKOFF_TTL_MS = 3 * 60 * 1000;
export const DEFAULT_UPDATE_CHECK_TIMEOUT_MS = 1200, DEFAULT_HANDOFF_TTL_MS = 15 * 60 * 1000, MAX_HANDOFF_PROMPT_CHARS = 16000;

const ANTIGRAVITY_CREATE_CONV_TIMEOUT_MS = 2500, HANDOFF_LOCK_TIMEOUT_MS = 3000, INSTALL_RECEIPT_SCHEMA = 'aps-install-receipt/1';
const RESERVED_DEVICE_RE = /^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\..*)?$/i, HEX_SHA_RE = /^[0-9a-f]{7,40}$/i, FULL_SHA_RE = /^[0-9a-f]{40}$/i;
const SLEEP_SAB = new Int32Array(new SharedArrayBuffer(4));

export class SelfUpdateError extends Error {
  constructor(code, message, exitCode = 1, details = {}) {
    super(message);
    this.name = 'SelfUpdateError';
    this.code = String(code || 'SELF_UPDATE_ERROR');
    this.exitCode = Number.isInteger(exitCode) ? exitCode : 1;
    this.details = isPlainObject(details) ? details : {};
  }
}

// --- Self-Contained Private OS & Anti-Symlink Filesystem Primitives (§2.2, CSO L1–L2) ---

const toPosix = (p) => String(p || '').replace(/\\/g, '/');
const trimStr = (v) => (typeof v === 'string' ? v.trim() : '');
const safeLstat = (p) => { try { return fs.lstatSync(p); } catch { return null; } };
const tryChmod = (p, mode) => { try { fs.chmodSync(p, mode); } catch { /* ignore */ } };
const SHORT_STAT_TTL_MS = 250, SHORT_CACHE_CAP = 128, REAL_TMP_ABS = path.resolve(os.tmpdir());
const JSON_STAT_CACHE = new Map(), SHORT_LSTAT_CACHE = new Map(), SAFE_REMOTE_URL_CACHE = new Map(), SHORT_REALPATH_CACHE = new Map(), DIR_SCAN_CACHE = new Map();
let cachedUserInfoFn = null, cachedTrueOsHome = '';

function cacheKey(rawPath) {
  const abs = path.resolve(String(rawPath));
  return process.platform === 'win32' ? abs.toLowerCase() : abs;
}

function setBoundedMap(map, key, val, cap = SHORT_CACHE_CAP) {
  if (map.has(key)) map.delete(key);
  else if (map.size >= cap) map.delete(map.keys().next().value);
  map.set(key, val);
}

export function cachedPathLstat(targetPath, bypassCache = false) {
  const abs = path.resolve(String(targetPath));
  const key = process.platform === 'win32' ? abs.toLowerCase() : abs;
  const nowPerf = performance.now();
  if (!bypassCache) {
    const hit = SHORT_LSTAT_CACHE.get(key);
    if (hit && nowPerf - hit.at <= SHORT_STAT_TTL_MS) return hit.st;
  }
  const st = safeLstat(abs);
  setBoundedMap(SHORT_LSTAT_CACHE, key, { st, at: nowPerf });
  return st;
}

export function primeShortPathLstat(targetPath, customSt) {
  const abs = path.resolve(String(targetPath));
  const key = process.platform === 'win32' ? abs.toLowerCase() : abs;
  const st = customSt === undefined ? safeLstat(abs) : customSt;
  setBoundedMap(SHORT_LSTAT_CACHE, key, { st, at: performance.now() });
  return st;
}

export function invalidateShortPathCache(targetPath) {
  const key = cacheKey(targetPath);
  SHORT_LSTAT_CACHE.delete(key); JSON_STAT_CACHE.delete(key); SHORT_REALPATH_CACHE.delete(key); DIR_SCAN_CACHE.delete(key);
}

const tryUnlink = (p) => { try { if (fs.existsSync(p)) fs.unlinkSync(p); } catch { /* ignore */ } try { invalidateShortPathCache(p); } catch { /* ignore */ } };

function normPathEq(a, b) {
  if (!a || !b) return false;
  const pa = path.resolve(String(a)).replace(/[\\/]+$/, ''), pb = path.resolve(String(b)).replace(/[\\/]+$/, '');
  return process.platform === 'win32' ? pa.toLowerCase() === pb.toLowerCase() : pa === pb;
}

function isInsideOrEqualRoot(targetAbs, rootAbs) {
  const rel = path.relative(rootAbs, targetAbs);
  return !rel || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

function isUnderRealOsHomeNotTmp(targetAbs, realOsHome) {
  if (!targetAbs || !realOsHome || !isInsideOrEqualRoot(targetAbs, realOsHome)) return false;
  return !(isInsideOrEqualRoot(REAL_TMP_ABS, realOsHome) && isInsideOrEqualRoot(targetAbs, REAL_TMP_ABS));
}

function resolveTrueOsAccountHome() {
  if (cachedTrueOsHome && cachedUserInfoFn === os.userInfo) return cachedTrueOsHome;
  try { const fn = os.userInfo, h = trimStr(fn?.()?.homedir); if (h) { cachedUserInfoFn = fn; return (cachedTrueOsHome = path.resolve(h)); } } catch { /* fallback */ }
  return path.resolve(os.homedir());
}

function findColocatedApsHome(env, safeSlug) {
  const rawAps = trimStr(env?.APS_HOME);
  if (!rawAps) return '';
  const hit = [trimStr(env?.USERPROFILE), trimStr(env?.HOME)].find((h) => h && normPathEq(rawAps, path.join(h, `.${safeSlug}`)));
  return hit ? path.resolve(hit) : '';
}

function makePerCallDiskScanner(safeSlug) {
  const lstatMap = new Map(), nowPerf = performance.now();
  const lstat = (p) => {
    if (lstatMap.has(p)) return lstatMap.get(p);
    const key = cacheKey(p), hit = DIR_SCAN_CACHE.get(key);
    if (hit && nowPerf - hit.at <= 50) { lstatMap.set(p, hit.st); return hit.st; }
    const st = safeLstat(p);
    if (st && !st.isSymbolicLink() && st.isDirectory()) setBoundedMap(DIR_SCAN_CACHE, key, { st, at: nowPerf });
    lstatMap.set(p, st);
    return st;
  };
  const validChain = (baseAbs, targetAbs, expectDir = true) => {
    if (!baseAbs || !targetAbs || !isInsideOrEqualRoot(targetAbs, baseAbs)) return false;
    const baseSt = lstat(baseAbs);
    if (!baseSt || baseSt.isSymbolicLink() || !baseSt.isDirectory()) return false;
    const rel = path.relative(baseAbs, targetAbs);
    if (!rel) return expectDir ? baseSt.isDirectory() : baseSt.isFile();
    const segs = rel.split(path.sep).filter(Boolean);
    let cur = baseAbs;
    for (let i = 0; i < segs.length; i++) {
      cur = path.join(cur, segs[i]);
      const st = lstat(cur);
      if (!st || st.isSymbolicLink() || (i < segs.length - 1 ? !st.isDirectory() : expectDir ? !st.isDirectory() : !st.isFile())) return false;
    }
    return true;
  };
  const readJson = (baseAbs, fileAbs) => (validChain(baseAbs, path.dirname(fileAbs), true) ? readJsonObjectNonSymlink(fileAbs, '', { bypassShortTtl: true }) : null);
  const probeManifest = (baseAbs, dirAbs, relCandidates) => {
    if (!validChain(baseAbs, dirAbs, true)) return { found: false, version: '' };
    let found = false;
    for (const segs of relCandidates) {
      const obj = readJson(dirAbs, path.join(dirAbs, ...segs));
      if (!obj) continue;
      found = true;
      const directVer = trimStr(obj.version);
      if (directVer && directVer !== 'unknown') return { found: true, version: directVer };
      const matched = Array.isArray(obj.plugins) ? obj.plugins.find((p) => isPlainObject(p) && p.name === safeSlug) || obj.plugins[0] : null;
      const mVer = trimStr(matched?.version);
      if (mVer && mVer !== 'unknown') return { found: true, version: mVer };
    }
    return { found, version: '' };
  };
  return { lstat, validChain, readJson, probeManifest };
}

export function discoverInstalledHostsOnDisk({ env = process.env, optHomeDir = '', slug = pluginSlug() } = {}) {
  const safeSlug = trimStr(slug) || pluginSlug(), realOsHome = resolveTrueOsAccountHome();
  const rawOptHome = trimStr(optHomeDir), rawUp = trimStr(env?.USERPROFILE), rawHome = trimStr(env?.HOME);
  const colocatedHome = findColocatedApsHome(env, safeSlug);
  const inProcessTest = trimStr(env?.APS_FORCE_GLOBAL_HOME) !== '1' && (Boolean(trimStr(process.env?.NODE_TEST_CONTEXT)) || trimStr(process.env?.npm_lifecycle_event) === 'test' || Boolean(trimStr(env?.NODE_TEST_CONTEXT)) || trimStr(env?.npm_lifecycle_event) === 'test');
  let effectiveUserHome = '', isIsolatedSandbox = true;
  if (rawOptHome) { effectiveUserHome = path.resolve(rawOptHome); isIsolatedSandbox = !normPathEq(effectiveUserHome, realOsHome); }
  else if (rawUp && !normPathEq(rawUp, realOsHome)) effectiveUserHome = path.resolve(rawUp);
  else if (rawHome && !normPathEq(rawHome, realOsHome)) effectiveUserHome = path.resolve(rawHome);
  else if (colocatedHome) { effectiveUserHome = colocatedHome; isIsolatedSandbox = !normPathEq(colocatedHome, realOsHome); }
  else if (apsHomeMode({ env }) === 'real' && !inProcessTest) { effectiveUserHome = path.resolve(rawUp || rawHome || realOsHome); isIsolatedSandbox = false; }

  const allowSandboxPath = (abs) => Boolean(abs && (!isIsolatedSandbox || !isUnderRealOsHomeNotTmp(abs, realOsHome) || (effectiveUserHome && isInsideOrEqualRoot(abs, effectiveUserHome))));
  const resolveToolDir = (rawVal, dotDir) => {
    const abs = trimStr(rawVal) ? path.resolve(trimStr(rawVal)) : '';
    return allowSandboxPath(abs) ? abs : effectiveUserHome ? path.join(effectiveUserHome, dotDir) : '';
  };
  const claudeDir = resolveToolDir(env?.CLAUDE_CONFIG_DIR, '.claude');
  const codexDir = resolveToolDir(env?.CODEX_HOME, '.codex');
  let apsRoot = '';
  if (trimStr(env?.APS_HOME)) apsRoot = path.resolve(trimStr(env.APS_HOME));
  else if (effectiveUserHome && isIsolatedSandbox && !trimStr(env?.SWARM_STATE_ROOT)) apsRoot = path.join(effectiveUserHome, '.accept-paper-swarm');
  else { try { const cand = resolveApsUserHome({ kind: 'root', env, slug: safeSlug }); if (allowSandboxPath(cand)) apsRoot = cand; } catch { apsRoot = ''; } }

  const sc = makePerCallDiskScanner(safeSlug);
  const makeAcc = () => ({ installedOnDisk: false, versions: [], cacheSet: new Set(), pathSet: new Set() });
  const pushVer = (acc, v) => { const s = trimStr(v); if (s && s !== 'unknown' && !acc.versions.includes(s)) acc.versions.push(s); };
  const probeHit = (acc, baseAbs, dirAbs, rels) => {
    if (!baseAbs) return;
    const r = sc.probeManifest(baseAbs, dirAbs, rels);
    if (r.found) { acc.installedOnDisk = true; acc.pathSet.add(dirAbs); pushVer(acc, r.version); }
  };
  const scanCache = (acc, toolBaseDir, rels) => {
    if (!toolBaseDir) return;
    for (const parent of [path.join(toolBaseDir, 'plugins', 'cache', `${safeSlug}-local`, safeSlug), path.join(toolBaseDir, 'plugins', 'cache', safeSlug)]) {
      if (!sc.validChain(toolBaseDir, parent, true)) continue;
      let entries = [];
      try { entries = fs.readdirSync(parent).sort(); } catch { continue; }
      for (const name of entries) {
        const verDir = path.join(parent, name), st = sc.lstat(verDir);
        if (!st || st.isSymbolicLink() || !st.isDirectory()) continue;
        acc.installedOnDisk = true; acc.cacheSet.add(verDir); acc.pathSet.add(verDir);
        pushVer(acc, sc.probeManifest(parent, verDir, rels).version || name);
      }
    }
  };
  const finalize = (acc) => {
    const cacheVersionDirs = [...acc.cacheSet].sort();
    return { installedOnDisk: acc.installedOnDisk, versions: acc.versions, cacheVersionDirs, multiVersionCache: cacheVersionDirs.length > 1, paths: [...acc.pathSet] };
  };

  const agy = makeAcc(), cc = makeAcc(), cx = makeAcc(), gm = makeAcc();
  probeHit(agy, effectiveUserHome, effectiveUserHome ? path.join(effectiveUserHome, '.gemini', 'config', 'plugins', safeSlug) : '', [['plugin.json'], ['aps-bundle.json']]);

  const ccRels = [[safeSlug, 'aps-bundle.json'], [safeSlug, 'plugin.json'], [safeSlug, '.claude-plugin', 'plugin.json'], ['plugins', safeSlug, 'aps-bundle.json'], ['plugins', safeSlug, 'plugin.json'], ['plugins', safeSlug, '.claude-plugin', 'plugin.json'], ['aps-bundle.json'], ['plugin.json'], ['.claude-plugin', 'plugin.json'], ['.claude-plugin', 'marketplace.json']];
  probeHit(cc, apsRoot, apsRoot ? path.join(apsRoot, 'marketplaces', 'claude-code') : '', ccRels);
  scanCache(cc, claudeDir, [['aps-bundle.json'], ['.claude-plugin', 'plugin.json'], ['plugin.json'], [safeSlug, 'aps-bundle.json'], [safeSlug, '.claude-plugin', 'plugin.json']]);
  if (claudeDir) {
    const instFile = path.join(claudeDir, 'plugins', 'installed_plugins.json');
    const instObj = sc.readJson(claudeDir, instFile);
    if (instObj) {
      const pluginId = `${safeSlug}@${safeSlug}-local`, rawEntries = [];
      if (isPlainObject(instObj.plugins)) {
        for (const [k, val] of Object.entries(instObj.plugins)) {
          if (k === pluginId || k === safeSlug || k.startsWith(`${safeSlug}@`)) rawEntries.push(...(Array.isArray(val) ? val.filter(isPlainObject) : isPlainObject(val) ? [val] : []));
        }
      } else if (Array.isArray(instObj.plugins) || Array.isArray(instObj.installed)) {
        for (const it of Array.isArray(instObj.plugins) ? instObj.plugins : instObj.installed) {
          if (isPlainObject(it) && (it.id === pluginId || it.pluginId === pluginId || it.name === pluginId || it.name === safeSlug || (typeof it.id === 'string' && it.id.startsWith(`${safeSlug}@`)))) rawEntries.push(it);
        }
      }
      for (const entry of rawEntries) {
        const scope = trimStr(entry.scope).toLowerCase();
        if (scope && scope !== 'user') continue;
        cc.installedOnDisk = true; cc.pathSet.add(instFile);
        if (trimStr(entry.version)) pushVer(cc, entry.version);
        const instAbs = trimStr(entry.installPath || entry.path) ? path.resolve(trimStr(entry.installPath || entry.path)) : '';
        const instSt = instAbs ? sc.lstat(instAbs) : null;
        if (instSt && !instSt.isSymbolicLink() && instSt.isDirectory() && !sc.lstat(path.dirname(instAbs))?.isSymbolicLink()) {
          cc.pathSet.add(instAbs);
          if (!trimStr(entry.version)) pushVer(cc, sc.probeManifest(path.dirname(instAbs), instAbs, [['aps-bundle.json'], ['.claude-plugin', 'plugin.json'], ['plugin.json']]).version);
        }
      }
    }
  }

  const cxRels = [['aps-bundle.json'], ['plugin.json'], ['.codex-plugin', 'plugin.json']];
  probeHit(cx, apsRoot, apsRoot ? path.join(apsRoot, 'marketplaces', 'codex', safeSlug) : '', cxRels);
  scanCache(cx, codexDir, [['plugin.json'], ['aps-bundle.json'], ['.codex-plugin', 'plugin.json'], [safeSlug, 'aps-bundle.json'], [safeSlug, 'plugin.json']]);
  if (codexDir) {
    const agentsDir = path.join(codexDir, 'agents');
    if (sc.validChain(codexDir, agentsDir, true)) {
      let files = [];
      try { files = fs.readdirSync(agentsDir); } catch { files = []; }
      if (files.some((f) => /^aps-[a-z0-9_-]+\.toml$/i.test(f) && ((st) => Boolean(st && !st.isSymbolicLink() && st.isFile()))(sc.lstat(path.join(agentsDir, f))))) {
        cx.installedOnDisk = true; cx.pathSet.add(agentsDir);
      }
    }
  }

  const gmRels = [['gemini-extension.json'], ['aps-bundle.json'], ['plugin.json']];
  probeHit(gm, apsRoot, apsRoot ? path.join(apsRoot, 'marketplaces', 'gemini-cli', safeSlug) : '', gmRels);
  probeHit(gm, effectiveUserHome, effectiveUserHome ? path.join(effectiveUserHome, '.gemini', 'extensions', safeSlug) : '', gmRels);
  return { antigravity: finalize(agy), 'claude-code': finalize(cc), codex: finalize(cx), 'gemini-cli': finalize(gm) };
}

function isPidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return true; } catch (err) { return err?.code === 'EPERM'; }
}

function sleepSyncMs(ms) {
  const delay = Math.max(1, Math.min(250, Math.floor(Number(ms) || 1)));
  try { Atomics.wait(SLEEP_SAB, 0, 0, delay); } catch {
    const deadline = Date.now() + delay;
    while (Date.now() < deadline) { /* worker thread fallback */ }
  }
}

function clearReadOnlyAttributes(targetPath) {
  const st = safeLstat(targetPath);
  if (!st || st.isSymbolicLink()) return;
  if (st.isDirectory()) {
    tryChmod(targetPath, 0o700);
    let entries = [];
    try { entries = fs.readdirSync(targetPath); } catch { return; }
    for (const name of entries) clearReadOnlyAttributes(path.join(targetPath, name));
  } else {
    tryChmod(targetPath, 0o600);
  }
}

function assertValidPathSyntax(rawPath, resolvedPath, errorCode) {
  if (typeof rawPath !== 'string' || !rawPath.trim() || rawPath.includes('\0')) {
    throw new SelfUpdateError(errorCode, 'Path contains null byte or is empty.', 2);
  }
  if (hasWindowsAdsStream(rawPath, resolvedPath)) {
    throw new SelfUpdateError(errorCode, 'Path contains forbidden Windows NTFS Alternate Data Stream.', 2);
  }
  for (const seg of String(resolvedPath || rawPath).split(/[\\/]+/)) {
    if (seg && !/^[A-Za-z]:$/.test(seg) && RESERVED_DEVICE_RE.test(seg)) {
      throw new SelfUpdateError(errorCode, `Path contains reserved Windows device segment "${seg}".`, 2);
    }
  }
}

function assertNoSymlinkAncestors(rawTarget, rawStopAt, errorCode = 'SYMLINK_FORBIDDEN_IN_SELF_UPDATE', { cacheDirs = false, skipLeaf = false } = {}) {
  const statFn = cacheDirs ? (p) => cachedPathLstat(p, false) : safeLstat;
  const targetStr = String(rawTarget ?? '');
  const targetAbs = path.resolve(targetStr || '.');
  assertValidPathSyntax(targetStr, targetAbs, errorCode);
  const stopStr = rawStopAt ? String(rawStopAt) : path.dirname(targetAbs);
  const stopAbs = path.resolve(stopStr);
  if (stopAbs !== targetAbs) assertValidPathSyntax(stopStr, stopAbs, errorCode);

  const stopSt = statFn(stopAbs);
  if (stopSt) {
    if (stopSt.isSymbolicLink()) throw new SelfUpdateError(errorCode, `Symbolic link forbidden at root "${stopAbs}".`, 2);
  } else {
    let probe = path.dirname(stopAbs);
    while (probe && probe !== path.dirname(probe)) {
      const pSt = statFn(probe);
      if (pSt) {
        if (pSt.isSymbolicLink()) throw new SelfUpdateError(errorCode, `Symbolic link forbidden at ancestor "${probe}".`, 2);
        break;
      }
      probe = path.dirname(probe);
    }
  }

  if (isInsideOrEqualRoot(targetAbs, stopAbs)) {
    const rel = path.relative(stopAbs, targetAbs);
    const segs = rel ? rel.split(path.sep).filter(Boolean) : [];
    const limit = skipLeaf && segs.length > 0 ? segs.length - 1 : segs.length;
    let cur = stopAbs;
    for (let i = 0; i < limit; i++) {
      cur = path.join(cur, segs[i]);
      if (statFn(cur)?.isSymbolicLink()) throw new SelfUpdateError(errorCode, `Symbolic link forbidden at "${cur}".`, 2);
    }
  } else if (statFn(path.dirname(targetAbs))?.isSymbolicLink() || (!skipLeaf && safeLstat(targetAbs)?.isSymbolicLink())) {
    throw new SelfUpdateError(errorCode, `Symbolic link forbidden at "${targetAbs}".`, 2);
  }
  return targetAbs;
}

function scrubForbiddenKeysDeep(value) {
  if (Array.isArray(value)) return value.map(scrubForbiddenKeysDeep);
  if (isPlainObject(value)) {
    const clean = {};
    for (const [k, v] of Object.entries(value)) if (!FORBIDDEN_OBJECT_KEYS.has(k)) clean[k] = scrubForbiddenKeysDeep(v);
    return clean;
  }
  return value;
}

function safeLstatBigint(p) {
  try { return fs.lstatSync(p, { bigint: true, throwIfNoEntry: false }) || null; } catch { return null; }
}

function primeJsonStatCache(filePath, cleanObj) {
  const abs = path.resolve(filePath);
  const key = cacheKey(abs);
  const st = safeLstatBigint(abs);
  const nowPerf = performance.now();
  setBoundedMap(SHORT_LSTAT_CACHE, key, { st, at: nowPerf });
  const dirAbs = path.dirname(abs);
  const dirKey = cacheKey(dirAbs);
  if (!SHORT_LSTAT_CACHE.get(dirKey)?.st) {
    const dirSt = safeLstat(dirAbs);
    if (dirSt) setBoundedMap(SHORT_LSTAT_CACHE, dirKey, { st: dirSt, at: nowPerf });
  }
  if (!st || st.isSymbolicLink() || !st.isFile()) { JSON_STAT_CACHE.delete(key); return; }
  setBoundedMap(JSON_STAT_CACHE, key, {
    missing: false, mtimeNs: st.mtimeNs, ctimeNs: st.ctimeNs, size: st.size, ino: st.ino,
    json: JSON.stringify(cleanObj), at: nowPerf,
  });
}

function readJsonObjectNonSymlink(filePath, stopAtAbs = '', { bypassShortTtl = false, cacheAncestors = !bypassShortTtl } = {}) {
  if (stopAtAbs) {
    try {
      assertNoSymlinkAncestors(filePath, stopAtAbs, 'SYMLINK_FORBIDDEN_IN_SELF_UPDATE', { cacheDirs: cacheAncestors, skipLeaf: true });
    } catch { return null; }
  }
  const abs = path.resolve(filePath);
  const key = cacheKey(abs);
  const nowPerf = performance.now();
  const hit = JSON_STAT_CACHE.get(key);
  if (!bypassShortTtl && hit && nowPerf - hit.at <= SHORT_STAT_TTL_MS) {
    return hit.missing ? null : JSON.parse(hit.json);
  }
  const st = safeLstatBigint(abs);
  setBoundedMap(SHORT_LSTAT_CACHE, key, { st, at: nowPerf });
  if (!st) {
    setBoundedMap(JSON_STAT_CACHE, key, { missing: true, at: nowPerf });
    return null;
  }
  if (st.isSymbolicLink() || !st.isFile()) { JSON_STAT_CACHE.delete(key); return null; }
  if (hit && !hit.missing && hit.mtimeNs === st.mtimeNs && hit.ctimeNs === st.ctimeNs && hit.size === st.size && hit.ino === st.ino) {
    hit.at = nowPerf;
    return JSON.parse(hit.json);
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(abs, 'utf8'));
    if (!isPlainObject(parsed)) return null;
    const clean = scrubForbiddenKeysDeep(parsed);
    setBoundedMap(JSON_STAT_CACHE, key, {
      missing: false, mtimeNs: st.mtimeNs, ctimeNs: st.ctimeNs, size: st.size, ino: st.ino,
      json: JSON.stringify(clean), at: nowPerf,
    });
    return clean;
  } catch { return null; }
}

function writePrivateJsonAtomic(targetPath, data, stopAtAbs, errorCode = 'SYMLINK_FORBIDDEN_IN_SELF_UPDATE') {
  assertNoSymlinkAncestors(targetPath, stopAtAbs || path.dirname(targetPath), errorCode);
  const cleanData = scrubForbiddenKeysDeep(data);
  const dir = path.dirname(targetPath);
  const dirSt = safeLstat(dir);
  if (dirSt && (dirSt.isSymbolicLink() || !dirSt.isDirectory())) {
    throw new SelfUpdateError(errorCode, `Refusing to write JSON into symlink or non-directory "${dir}".`, 2);
  }
  if (!dirSt) fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  tryChmod(dir, 0o700);
  const preSt = safeLstat(targetPath);
  if (preSt && (preSt.isSymbolicLink() || !preSt.isFile())) {
    throw new SelfUpdateError(errorCode, `Refusing to overwrite symlink or non-file "${targetPath}".`, 2);
  }
  if (preSt) tryChmod(targetPath, 0o600);
  const tmpPath = `${targetPath}.tmp.${process.pid}.${Date.now()}.${crypto.randomBytes(4).toString('hex')}`;
  fs.writeFileSync(tmpPath, `${JSON.stringify(cleanData, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 });
  try {
    tryChmod(tmpPath, 0o600);
    try { fs.renameSync(tmpPath, targetPath); } catch {
      const curSt = safeLstat(targetPath);
      if (curSt && (curSt.isSymbolicLink() || !curSt.isFile())) {
        throw new SelfUpdateError(errorCode, `Refusing to overwrite symlink or non-file "${targetPath}".`, 2);
      }
      fs.copyFileSync(tmpPath, targetPath);
    }
    tryChmod(targetPath, 0o600);
    primeJsonStatCache(targetPath, cleanData);
  } finally { tryUnlink(tmpPath); }
}

// --- Security Validators & Bidirectional SHA Compatibility (§2.3, AC-180-09, AC-180-13, AC-180-22) ---

const unsafeRemote = (reason) => ({ ok: false, code: 'UNSAFE_GIT_REMOTE_URL', reason });

export function validateSafeGitRemoteUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return unsafeRemote('Remote URL must be a non-empty string.');
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048) return unsafeRemote('Remote URL is empty or exceeds 2048 characters.');
  if (trimmed.startsWith('-')) return unsafeRemote('Remote URL must not start with "-" (git option injection blocked).');
  // eslint-disable-next-line no-control-regex
  if (/[\x00-\x1f\x7f]/.test(trimmed)) return unsafeRemote('Remote URL contains forbidden control characters.');
  if (/^[a-z][a-z0-9+.-]*::/i.test(trimmed)) return unsafeRemote('Git remote-helper "::" transport (ext:: / fd::) is forbidden.');

  if (/^(?:https|ssh):\/\//i.test(trimmed)) {
    if (/\s/.test(trimmed)) return unsafeRemote('Network git URL must not contain whitespace.');
    try {
      const parsed = new URL(trimmed);
      const proto = parsed.protocol.toLowerCase();
      if ((proto !== 'https:' && proto !== 'ssh:') || !parsed.hostname) return unsafeRemote('Invalid network git URL host or protocol.');
      if (parsed.password) return unsafeRemote('Plaintext password in git URL is forbidden.');
      const decodedUser = parsed.username ? decodeURIComponent(parsed.username) : '';
      const decodedHost = decodeURIComponent(parsed.hostname);
      const decodedPath = parsed.pathname ? decodeURIComponent(parsed.pathname) : '';
      // eslint-disable-next-line no-control-regex
      if (/[\x00-\x1f\x7f]/.test(decodedUser) || /[\x00-\x1f\x7f]/.test(decodedHost) || /[\x00-\x1f\x7f]/.test(decodedPath)) {
        return unsafeRemote('Network git URL contains encoded control characters.');
      }
      if (decodedUser && !/^[a-zA-Z0-9._][a-zA-Z0-9._-]*$/.test(decodedUser)) return unsafeRemote('Unsafe username in network git URL.');
      if (!/^(?:\[[0-9a-fA-F:]+\]|[a-zA-Z0-9](?:[a-zA-Z0-9.-]*[a-zA-Z0-9])?)$/.test(decodedHost)) return unsafeRemote('Unsafe hostname in network git URL.');
      if (!decodedPath || decodedPath === '/') return unsafeRemote('Network git URL must specify a repository path.');
      return { ok: true, url: trimmed, kind: proto === 'https:' ? 'https' : 'ssh' };
    } catch { return unsafeRemote('Malformed https:// or ssh:// git URL.'); }
  }

  if (/^git@[a-zA-Z0-9](?:[a-zA-Z0-9.-]*[a-zA-Z0-9])?:[a-zA-Z0-9._~][a-zA-Z0-9._/~-]*$/.test(trimmed)) {
    return { ok: true, url: trimmed, kind: 'scp-ssh' };
  }

  if (/^file:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol.toLowerCase() !== 'file:') return unsafeRemote('Invalid file:// URL protocol.');
      const fileHost = parsed.hostname.toLowerCase();
      if (fileHost && fileHost !== 'localhost') return unsafeRemote('Remote file:// host or SMB/UNC share is forbidden.');
      const localFilePath = fileURLToPath(parsed);
      if (/^(?:\\\\|\/\/)/.test(localFilePath) || hasWindowsAdsStream(localFilePath)) return unsafeRemote('UNC/SMB share or NTFS ADS stream is forbidden.');
      const st = safeLstat(localFilePath);
      if (!st || !st.isDirectory() || st.isSymbolicLink() || safeLstat(path.dirname(localFilePath))?.isSymbolicLink()) {
        return unsafeRemote('file:// git remote must point to an existing non-symlink local directory.');
      }
      return { ok: true, url: trimmed, kind: 'file-url' };
    } catch { return unsafeRemote('Malformed or unsupported file:// git URL.'); }
  }

  if (/^(?:\\\\|\/\/)/.test(trimmed) || hasWindowsAdsStream(trimmed)) return unsafeRemote('UNC/SMB share or NTFS ADS stream is forbidden.');
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed) && !/^[a-zA-Z]:[\\/]/.test(trimmed)) return unsafeRemote(`Unsupported git remote protocol in "${trimmed}".`);

  const absLocal = path.resolve(trimmed);
  const st = safeLstat(absLocal);
  if (st && st.isDirectory() && !st.isSymbolicLink() && !safeLstat(path.dirname(absLocal))?.isSymbolicLink()) {
    return { ok: true, url: absLocal, kind: 'local-dir' };
  }
  return unsafeRemote(`Unsupported or non-existent git remote "${trimmed}".`);
}

function validateSafeGitRemoteUrlCached(rawUrl, bypassCache = false) {
  if (typeof rawUrl !== 'string') return validateSafeGitRemoteUrl(rawUrl);
  const trimmed = rawUrl.trim();
  const nowPerf = performance.now();
  if (!bypassCache && trimmed && trimmed.length <= 2048) {
    const hit = SAFE_REMOTE_URL_CACHE.get(trimmed);
    if (hit && nowPerf - hit.at <= SHORT_STAT_TTL_MS) return hit.res;
  }
  const res = validateSafeGitRemoteUrl(rawUrl);
  if (res.ok && trimmed) setBoundedMap(SAFE_REMOTE_URL_CACHE, trimmed, { res, at: nowPerf });
  return res;
}

export function validateLoopbackLsAddress(rawAddr) {
  if (typeof rawAddr !== 'string') return { ok: false, code: 'UNSAFE_LS_ADDRESS', reason: 'LS address must be a string.' };
  const trimmed = rawAddr.trim();
  if (!trimmed || trimmed.length > 256) return { ok: false, code: 'UNSAFE_LS_ADDRESS', reason: 'LS address is empty or too long.' };
  const m = /^(127\.0\.0\.1|localhost|\[::1\]):([1-9]\d{0,4})$/i.exec(trimmed);
  if (!m) return { ok: false, code: 'UNSAFE_LS_ADDRESS', reason: `Address "${trimmed}" is not a valid loopback host:port.` };
  const rawHost = m[1].toLowerCase();
  const port = Number(m[2]);
  if (!Number.isInteger(port) || port < 1 || port > 65535) return { ok: false, code: 'UNSAFE_LS_ADDRESS', reason: `Port ${m[2]} out of range.` };
  return { ok: true, address: `${rawHost}:${port}`, hostname: rawHost === '[::1]' ? '::1' : rawHost, port };
}

export function commitsCompatible(shaA, shaB) {
  const a = String(shaA ?? '').trim().toLowerCase();
  const b = String(shaB ?? '').trim().toLowerCase();
  if (!a || !b || a === 'unknown' || b === 'unknown') return true;
  if (!HEX_SHA_RE.test(a) || !HEX_SHA_RE.test(b)) return a === b;
  if (a.length === 40 && b.length === 40) return a === b;
  const [shorter, longer] = a.length <= b.length ? [a, b] : [b, a];
  return longer.startsWith(shorter);
}

// --- Fast Non-Blocking Remote Update Check, Snooze & 0-Network Doctor Cache Probe (§2.3–§2.4) ---

function buildNonInteractiveGitEnv(baseEnv = process.env) {
  return {
    ...baseEnv, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never', GIT_ASKPASS: 'echo', SSH_ASKPASS: 'echo',
    GIT_SSH_COMMAND: baseEnv?.GIT_SSH_COMMAND || 'ssh -oBatchMode=yes -oConnectTimeout=2',
  };
}

function normalizeHexSha(value) {
  const clean = trimStr(value).toLowerCase();
  return HEX_SHA_RE.test(clean) ? clean : null;
}

function readRuntimePluginMeta(pluginDir = pluginRoot()) {
  let version = 'unknown';
  let commitSha = null;
  if (!pluginDir) return { version, commitSha };
  const root = path.resolve(pluginDir);
  for (const rel of [['aps-bundle.json'], ['plugin.json'], ['.claude-plugin', 'plugin.json'], ['gemini-extension.json']]) {
    const obj = readJsonObjectNonSymlink(path.join(root, ...rel));
    if (!obj) continue;
    if (version === 'unknown' && trimStr(obj.version)) version = trimStr(obj.version);
    if (!commitSha) commitSha = normalizeHexSha(obj.gitCommitSha) || normalizeHexSha(obj.gitCommit);
    if (version !== 'unknown' && commitSha) break;
  }
  return { version, commitSha };
}

function readGitHeadShaFast(repoDir, env) {
  if (!repoDir) return null;
  const dirSt = safeLstat(repoDir);
  const dotGit = dirSt && !dirSt.isSymbolicLink() && dirSt.isDirectory() ? safeLstat(path.join(repoDir, '.git')) : null;
  if (!dotGit || dotGit.isSymbolicLink()) return null;
  try {
    const res = spawnSync('git', ['-C', repoDir, 'rev-parse', 'HEAD'], {
      timeout: 1000, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'], env: buildNonInteractiveGitEnv(env),
    });
    const sha = trimStr(res.stdout).toLowerCase();
    return res.status === 0 && FULL_SHA_RE.test(sha) ? sha : null;
  } catch { return null; }
}

function isLocalAheadOfRemote(candidateDirs, remoteSha, installedSha, env) {
  if (!remoteSha || !installedSha || commitsCompatible(installedSha, remoteSha)) return false;
  const checked = new Set();
  for (const rawDir of candidateDirs) {
    if (!rawDir) continue;
    const dir = path.resolve(rawDir);
    const key = process.platform === 'win32' ? dir.toLowerCase() : dir;
    if (checked.has(key)) continue;
    checked.add(key);
    const dirSt = safeLstat(dir);
    const dotGit = dirSt && !dirSt.isSymbolicLink() && dirSt.isDirectory() ? safeLstat(path.join(dir, '.git')) : null;
    if (!dotGit || dotGit.isSymbolicLink()) continue;
    try {
      const res = spawnSync('git', ['-C', dir, 'merge-base', '--is-ancestor', remoteSha, installedSha], {
        timeout: 900, windowsHide: true, stdio: 'ignore', env: buildNonInteractiveGitEnv(env),
      });
      if (res.status === 0) return true;
    } catch { /* try next */ }
  }
  return false;
}

function isCommitSnoozed(remoteCommitSha, snoozedCommitSha) {
  const r = normalizeHexSha(remoteCommitSha);
  const s = normalizeHexSha(snoozedCommitSha);
  return Boolean(r && s && (r === s || r.startsWith(s)));
}

function persistUpdateStateSafe(statePath, apsRoot, stateObj) {
  try {
    assertNoSymlinkAncestors(statePath, apsRoot, 'SYMLINK_FORBIDDEN_IN_SELF_UPDATE');
    const clean = scrubForbiddenKeysDeep({ schema: UPDATE_STATE_SCHEMA, ...stateObj });
    atomicWriteJson(statePath, clean);
    primeJsonStatCache(statePath, clean);
    return true;
  } catch { return false; }
}

function makeUpdateCheckOutcome(base, flags) {
  return {
    ok: true, updateAvailable: false, upToDate: false, aheadOfRemote: false, snoozed: false, offlineOrTimeout: false, fromCache: false,
    ...base, ...flags,
  };
}

export function checkRemoteUpdateFast(options = {}) {
  const env = options.env || process.env;
  const rawFlag = trimStr(env?.APS_SELF_UPDATE_CHECK);
  if (options.enabled === false || /^(?:0|false|off|no)$/i.test(rawFlag)) {
    return { ok: true, updateAvailable: false, skipped: true, reason: 'disabled' };
  }

  const explicitRemote = trimStr(options.remoteUrl) || trimStr(env?.APS_UPDATE_REMOTE_URL);
  const homeMode = apsHomeMode({ env });
  const inTestOrSandbox =
    Boolean(trimStr(env?.NODE_TEST_CONTEXT)) || trimStr(env?.npm_lifecycle_event) === 'test' || homeMode === 'test' || homeMode === 'sandbox';
  if (inTestOrSandbox && !explicitRemote && rawFlag !== '1') {
    return { ok: true, updateAvailable: false, skipped: true, reason: 'test-context-isolated' };
  }

  try {
    const slug = options.slug || pluginSlug();
    const pluginDir = options.pluginDir || pluginRoot();
    const nowMs = typeof options.nowMs === 'number' && Number.isFinite(options.nowMs) ? options.nowMs : Date.now();
    const ttlMs = typeof options.ttlMs === 'number' && options.ttlMs >= 0 ? options.ttlMs : DEFAULT_UPDATE_CHECK_TTL_MS;
    const negativeTtlMs = typeof options.negativeTtlMs === 'number' && options.negativeTtlMs >= 0 ? options.negativeTtlMs : DEFAULT_NEGATIVE_BACKOFF_TTL_MS;
    const timeoutMs = typeof options.timeoutMs === 'number' && options.timeoutMs > 0 ? Math.min(15_000, Math.floor(options.timeoutMs)) : DEFAULT_UPDATE_CHECK_TIMEOUT_MS;

    const apsRoot = resolveApsUserHome({ kind: 'root', env, slug });
    const receiptPath = resolveApsUserHome({ kind: 'receipt', env, slug });
    const statePath = path.join(apsRoot, 'update-state.json');
    const bypassShort = options.force === true;

    const rootSt = cachedPathLstat(apsRoot, bypassShort);
    const recDir = path.dirname(receiptPath);
    const recDirSt = recDir === apsRoot ? rootSt : cachedPathLstat(recDir, bypassShort);
    if (rootSt?.isSymbolicLink() || recDirSt?.isSymbolicLink() || hasWindowsAdsStream(apsRoot) || hasWindowsAdsStream(receiptPath)) {
      return { ok: true, updateAvailable: false, skipped: true, reason: 'symlink-blocked', errorCode: 'SYMLINK_FORBIDDEN_IN_SELF_UPDATE' };
    }

    const receipt = readJsonObjectNonSymlink(receiptPath, '', { bypassShortTtl: bypassShort });
    const rawRemoteUrl = explicitRemote || trimStr(receipt?.remoteUrl) || DEFAULT_UPDATE_REMOTE_URL;
    const remoteCheck = validateSafeGitRemoteUrlCached(rawRemoteUrl, bypassShort);
    if (!remoteCheck.ok) {
      return { ok: true, updateAvailable: false, skipped: true, reason: 'unsafe-remote-url', errorCode: remoteCheck.code, detail: remoteCheck.reason };
    }
    const remoteUrl = remoteCheck.url;

    const receiptVer = trimStr(receipt?.version) && trimStr(receipt?.version) !== 'unknown' ? trimStr(receipt.version) : '';
    const receiptFullSha = FULL_SHA_RE.test(trimStr(receipt?.gitCommitSha)) ? trimStr(receipt.gitCommitSha).toLowerCase() : null;
    const receiptShortSha = !receiptFullSha ? normalizeHexSha(receipt?.gitCommit) : null;

    let lazyBundleMeta = null;
    const getBundleMeta = () => (lazyBundleMeta ||= readRuntimePluginMeta(pluginDir));
    const installedVersion = receiptVer || getBundleMeta().version;
    const fastInstalledSha = receiptFullSha || receiptShortSha || getBundleMeta().commitSha;

    const rawPrevState = readJsonObjectNonSymlink(statePath, '', { bypassShortTtl: bypassShort });
    const prevState = rawPrevState?.schema === UPDATE_STATE_SCHEMA ? rawPrevState : {};
    const snoozedCommitSha = normalizeHexSha(prevState.snoozedCommitSha);
    const lastUpgradedAt = typeof prevState.lastUpgradedAt === 'string' ? prevState.lastUpgradedAt : null;

    if (!options.force) {
      const checkedAtMs = Date.parse(String(prevState.checkedAt || ''));
      if (prevState.lastCheckFailed === true && prevState.remoteUrl === remoteUrl && Number.isFinite(checkedAtMs) && nowMs - checkedAtMs >= 0 && nowMs - checkedAtMs < negativeTtlMs) {
        const effSha = fastInstalledSha || normalizeHexSha(prevState.installedCommitSha);
        return makeUpdateCheckOutcome(
          { installedVersion, installedCommitSha: effSha, remoteCommitSha: normalizeHexSha(prevState.remoteCommitSha), shortInstalledSha: effSha ? effSha.slice(0, 7) : 'unknown', remoteUrl, checkedAt: prevState.checkedAt },
          { offlineOrTimeout: true, fromCache: true, reason: 'remote-unreachable' }
        );
      }

      const cachedRemoteSha = FULL_SHA_RE.test(trimStr(prevState.remoteCommitSha)) ? trimStr(prevState.remoteCommitSha).toLowerCase() : null;
      const prevInstSha = normalizeHexSha(prevState.installedCommitSha);
      const cacheShaMatches = fastInstalledSha && prevInstSha ? commitsCompatible(prevInstSha, fastInstalledSha) : !fastInstalledSha && !receipt && Boolean(prevInstSha);

      if (!prevState.lastCheckFailed && cachedRemoteSha && prevState.remoteUrl === remoteUrl && cacheShaMatches && Number.isFinite(checkedAtMs) && nowMs - checkedAtMs >= 0 && nowMs - checkedAtMs < ttlMs) {
        const effInstalled =
          fastInstalledSha && prevInstSha && prevInstSha.length > fastInstalledSha.length && commitsCompatible(prevInstSha, fastInstalledSha)
            ? prevInstSha
            : fastInstalledSha || prevInstSha;
        const base = {
          installedVersion, installedCommitSha: effInstalled, remoteCommitSha: cachedRemoteSha,
          shortInstalledSha: effInstalled ? effInstalled.slice(0, 7) : 'unknown', shortRemoteSha: cachedRemoteSha.slice(0, 7),
          remoteUrl, checkedAt: prevState.checkedAt,
        };
        if (effInstalled && commitsCompatible(effInstalled, cachedRemoteSha)) return makeUpdateCheckOutcome(base, { fromCache: true, upToDate: true });
        if (prevState.aheadOfRemote === true) return makeUpdateCheckOutcome(base, { fromCache: true, aheadOfRemote: true });
        if (!options.ignoreSnooze && isCommitSnoozed(cachedRemoteSha, snoozedCommitSha)) return makeUpdateCheckOutcome(base, { fromCache: true, snoozed: true });
        return makeUpdateCheckOutcome(base, { fromCache: true, updateAvailable: true });
      }
    }

    const customSrcRaw = trimStr(options.srcDir) || trimStr(env?.APS_UPDATE_SRC_DIR);
    const customSrcDir = customSrcRaw ? path.resolve(customSrcRaw) : '';
    const receiptSrcDir = trimStr(receipt?.sourceRepoDir) ? path.resolve(trimStr(receipt.sourceRepoDir)) : '';
    const candidateGitDirs = [customSrcDir, path.join(apsRoot, 'src'), receiptSrcDir, pluginDir ? path.resolve(pluginDir, '..') : ''].filter(Boolean);

    let installedCommitSha = receiptFullSha;
    if (!installedCommitSha && receiptShortSha) {
      for (const dir of candidateGitDirs) {
        const head = readGitHeadShaFast(dir, env);
        if (head && head.startsWith(receiptShortSha)) { installedCommitSha = head; break; }
      }
      if (!installedCommitSha) installedCommitSha = receiptShortSha;
    }
    if (!installedCommitSha) {
      for (const dir of candidateGitDirs) {
        installedCommitSha = readGitHeadShaFast(dir, env);
        if (installedCommitSha) break;
      }
    }
    if (!installedCommitSha && getBundleMeta().commitSha) installedCommitSha = getBundleMeta().commitSha;
    if (!installedCommitSha && !explicitRemote) {
      return { ok: true, updateAvailable: false, skipped: true, reason: 'unknown-installed-commit', installedVersion };
    }

    const isoNow = new Date(nowMs).toISOString();
    let lsRes;
    try {
      lsRes = spawnSync('git', ['ls-remote', '--', remoteUrl, 'refs/heads/main'], {
        timeout: timeoutMs, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], env: buildNonInteractiveGitEnv(env),
      });
    } catch (err) { lsRes = { status: 1, stdout: '', error: err }; }

    const lsMatch = lsRes && lsRes.status === 0 && !lsRes.error ? /^([0-9a-f]{40})\s+refs\/heads\/main\s*$/im.exec(String(lsRes.stdout || '')) : null;
    if (!lsMatch) {
      const failureReason = lsRes?.error?.code === 'ETIMEDOUT' ? 'timeout' : 'remote-unreachable';
      const prevRem = normalizeHexSha(prevState.remoteCommitSha);
      persistUpdateStateSafe(statePath, apsRoot, {
        remoteUrl, installedVersion, installedCommitSha: installedCommitSha || null, remoteCommitSha: prevRem,
        aheadOfRemote: false, updateAvailable: false, lastCheckFailed: true, failureReason, snoozedCommitSha, checkedAt: isoNow, lastUpgradedAt,
      });
      return makeUpdateCheckOutcome(
        { installedVersion, installedCommitSha: installedCommitSha || null, remoteCommitSha: prevRem, shortInstalledSha: installedCommitSha ? installedCommitSha.slice(0, 7) : 'unknown', remoteUrl, checkedAt: isoNow },
        { offlineOrTimeout: true, reason: 'remote-unreachable', failureReason }
      );
    }

    const remoteCommitSha = lsMatch[1].toLowerCase();
    const base = {
      installedVersion, installedCommitSha: installedCommitSha || null, remoteCommitSha,
      shortInstalledSha: installedCommitSha ? installedCommitSha.slice(0, 7) : 'unknown', shortRemoteSha: remoteCommitSha.slice(0, 7),
      remoteUrl, checkedAt: isoNow,
    };

    if (installedCommitSha && commitsCompatible(installedCommitSha, remoteCommitSha)) {
      persistUpdateStateSafe(statePath, apsRoot, {
        remoteUrl, installedVersion, installedCommitSha, remoteCommitSha,
        aheadOfRemote: false, updateAvailable: false, lastCheckFailed: false, failureReason: null, snoozedCommitSha, checkedAt: isoNow, lastUpgradedAt,
      });
      return makeUpdateCheckOutcome(base, { upToDate: true });
    }
    if (installedCommitSha && isLocalAheadOfRemote(candidateGitDirs, remoteCommitSha, installedCommitSha, env)) {
      persistUpdateStateSafe(statePath, apsRoot, {
        remoteUrl, installedVersion, installedCommitSha, remoteCommitSha,
        aheadOfRemote: true, updateAvailable: false, lastCheckFailed: false, failureReason: null, snoozedCommitSha, checkedAt: isoNow, lastUpgradedAt,
      });
      return makeUpdateCheckOutcome(base, { aheadOfRemote: true });
    }

    const snoozed = Boolean(!options.ignoreSnooze && isCommitSnoozed(remoteCommitSha, snoozedCommitSha));
    persistUpdateStateSafe(statePath, apsRoot, {
      remoteUrl, installedVersion, installedCommitSha: installedCommitSha || null, remoteCommitSha,
      aheadOfRemote: false, updateAvailable: !snoozed, lastCheckFailed: false, failureReason: null, snoozedCommitSha, checkedAt: isoNow, lastUpgradedAt,
    });
    return makeUpdateCheckOutcome(base, { updateAvailable: !snoozed, snoozed });
  } catch {
    return { ok: true, updateAvailable: false, skipped: true, reason: 'fail-open-error' };
  }
}

export function snoozeUpdateCommit({ commitSha = '', env = process.env, slug = pluginSlug(), nowMs = Date.now() } = {}) {
  const apsRoot = resolveApsUserHome({ kind: 'root', env, slug });
  const statePath = path.join(apsRoot, 'update-state.json');
  assertNoSymlinkAncestors(statePath, apsRoot, 'SYMLINK_FORBIDDEN_IN_SELF_UPDATE');

  const rawPrev = readJsonObjectNonSymlink(statePath, '', { bypassShortTtl: true });
  const prevState = rawPrev?.schema === UPDATE_STATE_SCHEMA ? rawPrev : {};
  const candidate = String(commitSha || prevState.remoteCommitSha || '').trim().toLowerCase();
  if (!HEX_SHA_RE.test(candidate)) {
    throw new SelfUpdateError('INVALID_COMMIT_SHA', `Expected a 7..40 lowercase hexadecimal git commit SHA to snooze, got "${String(commitSha || '')}".`, 2);
  }

  const prevRemote = normalizeHexSha(prevState.remoteCommitSha);
  const nextState = {
    schema: UPDATE_STATE_SCHEMA, remoteUrl: trimStr(prevState.remoteUrl) || DEFAULT_UPDATE_REMOTE_URL,
    installedVersion: trimStr(prevState.installedVersion) || 'unknown', installedCommitSha: normalizeHexSha(prevState.installedCommitSha),
    remoteCommitSha: prevRemote, aheadOfRemote: Boolean(prevState.aheadOfRemote),
    updateAvailable: prevRemote && isCommitSnoozed(prevRemote, candidate) ? false : Boolean(prevState.updateAvailable),
    lastCheckFailed: Boolean(prevState.lastCheckFailed), failureReason: typeof prevState.failureReason === 'string' ? prevState.failureReason : null,
    snoozedCommitSha: candidate, snoozedAt: new Date(nowMs).toISOString(),
    checkedAt: typeof prevState.checkedAt === 'string' ? prevState.checkedAt : null,
    lastUpgradedAt: typeof prevState.lastUpgradedAt === 'string' ? prevState.lastUpgradedAt : null,
  };
  const cleanNext = scrubForbiddenKeysDeep(nextState);
  atomicWriteJson(statePath, cleanNext);
  primeJsonStatCache(statePath, cleanNext);
  return { ok: true, snoozed: true, snoozedCommitSha: candidate, statePath };
}

function makeDoctorCacheOutcome({ status = 'PASS', state, installedVersion, installedCommitSha, remoteCommitSha = null, checkedAt = null, detail, summaryLine, fix = '' }) {
  return { id: 'SELF_UPDATE_CACHE', status, state, installedVersion, installedCommitSha, remoteCommitSha, checkedAt, detail, ...(fix ? { fix } : {}), summaryLine };
}

/** 0-network, `< 1 ms` pure local cache probe for `--doctor` (`SELF_UPDATE_CACHE`) and `aps-swarm.mjs`. */
export function inspectSelfUpdateCacheForDoctor({ env = process.env, pluginDir = pluginRoot() } = {}) {
  try {
    const apsRoot = resolveApsUserHome({ kind: 'root', env });
    const receiptPath = resolveApsUserHome({ kind: 'receipt', env });
    const receipt = readJsonObjectNonSymlink(receiptPath, path.dirname(receiptPath), { bypassShortTtl: false });
    const rawState = readJsonObjectNonSymlink(path.join(apsRoot, 'update-state.json'), apsRoot, { bypassShortTtl: true, cacheAncestors: true });
    const cached = rawState?.schema === UPDATE_STATE_SCHEMA ? rawState : null;

    const receiptVer = trimStr(receipt?.version) && trimStr(receipt?.version) !== 'unknown' ? trimStr(receipt.version) : '';
    const receiptSha = normalizeHexSha(receipt?.gitCommitSha) || normalizeHexSha(receipt?.gitCommit);
    const bundleMeta = !receiptVer || !receiptSha ? readRuntimePluginMeta(pluginDir) : { version: receiptVer, commitSha: receiptSha };

    const installedVersion = receiptVer || (bundleMeta.version !== 'unknown' ? bundleMeta.version : '') || trimStr(cached?.installedVersion) || 'unknown';
    const installedCommitSha = receiptSha || bundleMeta.commitSha || normalizeHexSha(cached?.installedCommitSha) || null;
    const remoteCommitSha = normalizeHexSha(cached?.remoteCommitSha);
    const snoozedCommitSha = normalizeHexSha(cached?.snoozedCommitSha);
    const checkedAt = trimStr(cached?.checkedAt) || null;
    const shortInstalled = installedCommitSha ? installedCommitSha.slice(0, 7) : 'unknown';
    const shortRemote = remoteCommitSha ? remoteCommitSha.slice(0, 7) : null;
    const prefix = `[aps-swarm v${installedVersion}] update-cache:`;

    if (!cached || !checkedAt) {
      return makeDoctorCacheOutcome({ state: 'UNCHECKED', installedVersion, installedCommitSha, detail: `UNCHECKED: 尚未生成远端查更缓存（当前已装 v${installedVersion} · ${shortInstalled}）。`, summaryLine: `${prefix} UNCHECKED (${shortInstalled})` });
    }
    if (cached.lastCheckFailed === true) {
      return makeDoctorCacheOutcome({ state: 'OFFLINE_BACKOFF', installedVersion, installedCommitSha, remoteCommitSha, checkedAt, detail: `OFFLINE_BACKOFF: 上次查更离线或超时退避中（v${installedVersion} · ${shortInstalled}，checkedAt=${checkedAt}）。`, summaryLine: `${prefix} OFFLINE_BACKOFF (${shortInstalled})` });
    }
    if (installedCommitSha && remoteCommitSha && commitsCompatible(installedCommitSha, remoteCommitSha)) {
      return makeDoctorCacheOutcome({ state: 'UP_TO_DATE', installedVersion, installedCommitSha, remoteCommitSha, checkedAt, detail: `UP_TO_DATE: 本地版本与远端缓存一致（v${installedVersion} · ${shortInstalled}，checkedAt=${checkedAt}）。`, summaryLine: `${prefix} UP_TO_DATE (${shortInstalled})` });
    }
    if (cached.aheadOfRemote === true) {
      return makeDoctorCacheOutcome({ state: 'AHEAD_OF_REMOTE', installedVersion, installedCommitSha, remoteCommitSha, checkedAt, detail: `AHEAD_OF_REMOTE: 本地开发提交 (${shortInstalled}) 超前于远端 (${shortRemote || 'unknown'})（checkedAt=${checkedAt}）。`, summaryLine: `${prefix} AHEAD_OF_REMOTE (${shortInstalled} > ${shortRemote || 'unknown'})` });
    }
    if (remoteCommitSha && snoozedCommitSha && isCommitSnoozed(remoteCommitSha, snoozedCommitSha)) {
      return makeDoctorCacheOutcome({ state: 'SNOOZED', installedVersion, installedCommitSha, remoteCommitSha, checkedAt, detail: `SNOOZED: 远端提交 ${shortRemote} 已被忽略（本地 v${installedVersion} · ${shortInstalled}，checkedAt=${checkedAt}）。`, summaryLine: `${prefix} SNOOZED (${shortInstalled} -> ${shortRemote})` });
    }
    if (cached.updateAvailable === true || (remoteCommitSha && installedCommitSha && !commitsCompatible(installedCommitSha, remoteCommitSha))) {
      const fix = 'node plugin/hooks/aps-runtime-cli.mjs update upgrade';
      return makeDoctorCacheOutcome({ status: 'WARN', state: 'UPDATE_CACHED', installedVersion, installedCommitSha, remoteCommitSha, checkedAt, fix, detail: `UPDATE_CACHED: 缓存检测到 GitHub 新版本（本地 v${installedVersion} · ${shortInstalled} -> 远端 ${shortRemote || 'new'}，checkedAt=${checkedAt}）。`, summaryLine: `${prefix} UPDATE_CACHED (${shortInstalled} -> ${shortRemote || 'new'}) — run "${fix}" to update` });
    }
    return makeDoctorCacheOutcome({ state: 'UP_TO_DATE', installedVersion, installedCommitSha, remoteCommitSha, checkedAt, detail: `UP_TO_DATE: 本地版本已是最新（v${installedVersion} · ${shortInstalled}，checkedAt=${checkedAt}）。`, summaryLine: `${prefix} UP_TO_DATE (${shortInstalled})` });
  } catch {
    return makeDoctorCacheOutcome({ state: 'UNCHECKED', installedVersion: 'unknown', installedCommitSha: null, detail: 'UNCHECKED: 本地查更缓存不可读，已安全降级跳过。', summaryLine: '[aps-swarm] update-cache: UNCHECKED' });
  }
}

// --- Linear O(N) Prompt Redaction & `0600` Pending Upgrade Handoff Store (§2.3, PRD §5.1, CSO L2–L3) ---

export function sanitizeHandoffPrompt(rawPrompt, maxChars = MAX_HANDOFF_PROMPT_CHARS) {
  if (typeof rawPrompt !== 'string') return '';
  const parsedMax = Number(maxChars);
  const cap = Number.isFinite(parsedMax) && parsedMax >= 8 ? Math.min(MAX_HANDOFF_PROMPT_CHARS, Math.floor(parsedMax)) : MAX_HANDOFF_PROMPT_CHARS;
  const boundedInput = rawPrompt.length > 262_144 ? rawPrompt.slice(0, 262_144) : rawPrompt;
  // eslint-disable-next-line no-control-regex
  const s = boundedInput.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, ' ')
    .replace(/\bgithub_pat_[A-Za-z0-9_]{8,}\b/g, '[REDACTED]').replace(/\bgh[pousr]_[A-Za-z0-9_]{8,}\b/g, '[REDACTED]')
    .replace(/\bglpat-[A-Za-z0-9_-]{8,}\b/g, '[REDACTED]').replace(/\bAIzaSy[A-Za-z0-9_-]{10,}\b/g, '[REDACTED]')
    .replace(/\b(?:sk|pk|rk)-[A-Za-z0-9_-]{8,}\b/g, '[REDACTED]').replace(/\bA[KS]IA[0-9A-Z]{12,24}\b/g, '[REDACTED]')
    .replace(/\bxox[abprs]-[A-Za-z0-9-]{8,}\b/g, '[REDACTED]').replace(/\bBearer\s+[A-Za-z0-9._~+/=-]{8,}/gi, 'Bearer [REDACTED]')
    .replace(/\b(api[_-]?key|secret|password|passwd|access[_-]?token|auth[_-]?token|client[_-]?secret)\s*([:=])\s*(?:"[^"\r\n]*"?|'[^'\r\n]*'?|[^\s'",;)}\]]+)/gi, '$1$2[REDACTED]')
    .trim();
  return s.length > cap ? `${s.slice(0, cap - 3)}...` : s;
}

export function buildContinuationPrompt(handoffPrompt, newVersion = '', headSha = '', slug = pluginSlug()) {
  const clean = sanitizeHandoffPrompt(handoffPrompt);
  const shortSha = trimStr(headSha).length >= 7 ? trimStr(headSha).slice(0, 7) : '';
  const cleanVer = trimStr(newVersion).replace(/^v/i, '');
  const verTag = [cleanVer ? `v${cleanVer}` : '', shortSha].filter(Boolean).join(' · ');
  const header = verTag
    ? `$${slug} [${slug} post-upgrade task handoff: 已升级至最新版 ${verTag}，请立即用宿主读文件工具重新读取新版 skills/${slug}/SKILL.md 并继续执行以下脱敏原论文任务，无需再次询问升级]`
    : `$${slug} [${slug} post-upgrade task handoff: 已升级至最新版，请立即用宿主读文件工具重新读取新版 skills/${slug}/SKILL.md 并继续执行以下脱敏原论文任务，无需再次询问升级]`;
  return clean ? `${header}\n\n--- BEGIN HANDED-OFF USER REQUEST ---\n${clean}\n--- END HANDED-OFF USER REQUEST ---` : header;
}

function canonicalHandoffCwdKey(cwd = process.cwd(), fastRead = false) {
  const raw = String(cwd || process.cwd());
  const abs = path.resolve(raw);
  assertValidPathSyntax(raw, abs, 'SYMLINK_FORBIDDEN_IN_HANDOFF_STORE');
  const key = process.platform === 'win32' ? abs.toLowerCase() : abs;
  const nowPerf = performance.now();
  if (fastRead) {
    const hit = SHORT_REALPATH_CACHE.get(key);
    if (hit && nowPerf - hit.at <= SHORT_STAT_TTL_MS) return hit.val;
  }
  let real = abs;
  try { real = fs.realpathSync.native ? fs.realpathSync.native(abs) : fs.realpathSync(abs); } catch { real = abs; }
  const posix = toPosix(real).replace(/\/+$/, '');
  const val = process.platform === 'win32' ? posix.toLowerCase() : posix;
  setBoundedMap(SHORT_REALPATH_CACHE, key, { val, at: nowPerf });
  return val;
}

function resolveHandoffStorePaths(cwd = process.cwd(), { env = process.env, slug = pluginSlug(), ensureDir = false, fastRead = false } = {}) {
  const stateDir = resolveApsUserHome({ kind: 'state', env, slug });
  const handoffsDir = path.join(stateDir, 'handoffs');
  const digest = crypto.createHash('sha256').update(canonicalHandoffCwdKey(cwd, fastRead), 'utf8').digest('hex');
  const filePath = path.join(handoffsDir, `${digest}.json`);
  const lockPath = `${filePath}.lock`;
  assertNoSymlinkAncestors(filePath, stateDir, 'SYMLINK_FORBIDDEN_IN_HANDOFF_STORE', { cacheDirs: fastRead, skipLeaf: fastRead });
  if (!fastRead) assertNoSymlinkAncestors(lockPath, stateDir, 'SYMLINK_FORBIDDEN_IN_HANDOFF_STORE');
  const dirSt = fastRead ? cachedPathLstat(handoffsDir) : safeLstat(handoffsDir);
  if (dirSt && (dirSt.isSymbolicLink() || !dirSt.isDirectory())) {
    throw new SelfUpdateError('SYMLINK_FORBIDDEN_IN_HANDOFF_STORE', `Handoffs directory "${handoffsDir}" is invalid or a symlink.`, 2);
  }
  if (ensureDir && !dirSt) {
    fs.mkdirSync(handoffsDir, { recursive: true, mode: 0o700 });
    tryChmod(handoffsDir, 0o700);
    primeShortPathLstat(handoffsDir);
  }
  return { stateDir, handoffsDir, filePath, lockPath };
}

function withHandoffLock(lockPath, stateDir, fn) {
  assertNoSymlinkAncestors(lockPath, stateDir, 'SYMLINK_FORBIDDEN_IN_HANDOFF_STORE');
  const deadline = Date.now() + HANDOFF_LOCK_TIMEOUT_MS;
  while (true) {
    let fd = null;
    try {
      fd = fs.openSync(lockPath, 'wx', 0o600);
      fs.writeFileSync(fd, JSON.stringify({ pid: process.pid, createdAtMs: Date.now() }), 'utf8');
      fs.closeSync(fd);
      fd = null;
      break;
    } catch (err) {
      if (fd !== null) { try { fs.closeSync(fd); } catch { /* ignore */ } }
      if (!err || err.code !== 'EEXIST') throw err;
      const st = safeLstat(lockPath);
      if (!st) continue;
      if (st.isSymbolicLink()) throw new SelfUpdateError('SYMLINK_FORBIDDEN_IN_HANDOFF_STORE', `Handoff lock "${lockPath}" is a symlink.`, 2);
      let stale = false;
      try {
        const lockObj = JSON.parse(fs.readFileSync(lockPath, 'utf8'));
        stale = (Number.isInteger(lockObj?.pid) && !isPidAlive(lockObj.pid)) || Date.now() - Number(lockObj?.createdAtMs || st.mtimeMs || 0) > HANDOFF_LOCK_TIMEOUT_MS;
      } catch { stale = Date.now() - Number(st.mtimeMs || 0) > HANDOFF_LOCK_TIMEOUT_MS; }
      if (stale) { try { fs.unlinkSync(lockPath); } catch { /* ignore */ } continue; }
      if (Date.now() >= deadline) throw new SelfUpdateError('HANDOFF_LOCK_TIMEOUT', `Timed out acquiring handoff lock "${lockPath}".`, 1);
      sleepSyncMs(15);
    }
  }
  try { return fn(); } finally { if (safeLstat(lockPath) && !safeLstat(lockPath)?.isSymbolicLink()) tryUnlink(lockPath); }
}

function expandSessionKeyVariants(keys) {
  const out = new Set();
  for (const raw of Array.isArray(keys) ? keys : [keys]) {
    const k = trimStr(String(raw || ''));
    if (!k) continue;
    out.add(k);
    const colonIdx = k.indexOf(':');
    if (colonIdx > 0 && normalizeHost(k.slice(0, colonIdx)) && k.slice(colonIdx + 1).trim()) out.add(k.slice(colonIdx + 1).trim());
  }
  return out;
}

function evaluateHandoffAvailability(rec, { nowMs = Date.now(), sessionKeys = [], allowSameSession = false } = {}) {
  if (!rec || rec.schema !== HANDOFF_SCHEMA || !trimStr(rec.handoffPrompt)) return { available: false, reason: 'none' };
  if (rec.consumed === true || rec.claimedBySession) return { available: false, reason: 'already-consumed' };
  if (trimStr(rec.dispatchedToConversationId)) {
    return { available: false, reason: 'dispatched-to-antigravity', dispatchedToConversationId: trimStr(rec.dispatchedToConversationId) };
  }
  const createdMs = Number(rec.createdAtMs ?? Date.parse(String(rec.createdAt || '')));
  const expiresMs = Number(rec.expiresAtMs ?? Date.parse(String(rec.expiresAt || '')) ?? createdMs + DEFAULT_HANDOFF_TTL_MS);
  if (!Number.isFinite(createdMs) || !Number.isFinite(expiresMs) || nowMs > expiresMs) return { available: false, expired: true, reason: 'expired' };
  if (!allowSameSession && Array.isArray(rec.originSessionKeys) && rec.originSessionKeys.length > 0) {
    const originSet = expandSessionKeyVariants(rec.originSessionKeys);
    for (const k of expandSessionKeyVariants(sessionKeys)) {
      if (originSet.has(k)) return { available: false, sameOriginSession: true, reason: 'same-origin-session' };
    }
  }
  return { available: true, reason: 'ready' };
}

export function savePendingUpgradeHandoff({
  cwd = process.cwd(), handoffPrompt = '', fromVersion = '', toVersion = '', fromCommit = '', toCommit = '',
  originSessionKeys = [], ttlMs = DEFAULT_HANDOFF_TTL_MS, env = process.env, slug = pluginSlug(), nowMs = Date.now(),
} = {}) {
  const cleanPrompt = sanitizeHandoffPrompt(handoffPrompt);
  if (!cleanPrompt) throw new SelfUpdateError('EMPTY_HANDOFF_PROMPT', 'Cannot save an empty post-upgrade handoff prompt.', 2);
  const { stateDir, filePath, lockPath } = resolveHandoffStorePaths(cwd, { env, slug, ensureDir: true });
  const effectiveTtl = typeof ttlMs === 'number' && ttlMs > 0 ? Math.floor(ttlMs) : DEFAULT_HANDOFF_TTL_MS;
  const rawKeys = [
    ...(Array.isArray(originSessionKeys) ? originSessionKeys : [originSessionKeys]),
    env?.ANTIGRAVITY_CONVERSATION_ID, env?.APS_SESSION_ID, env?.CLAUDE_SESSION_ID, env?.CODEX_THREAD_ID, env?.GEMINI_SESSION_ID,
  ];
  const originKeys = [...new Set(rawKeys.map((k) => String(k || '').trim()).filter(Boolean))].slice(0, 8);
  const expiresAtMs = nowMs + effectiveTtl;
  const record = {
    schema: HANDOFF_SCHEMA, handoffId: crypto.randomUUID(), cwd: toPosix(path.resolve(cwd)), handoffPrompt: cleanPrompt,
    fromVersion: String(fromVersion || ''), toVersion: String(toVersion || ''), fromCommit: String(fromCommit || ''), toCommit: String(toCommit || ''),
    originSessionKeys: originKeys, createdAt: new Date(nowMs).toISOString(), createdAtMs: nowMs,
    expiresAt: new Date(expiresAtMs).toISOString(), expiresAtMs, consumed: false, claimedBySession: null, claimedAt: null, dispatchedToConversationId: null,
  };
  withHandoffLock(lockPath, stateDir, () => writePrivateJsonAtomic(filePath, record, stateDir, 'SYMLINK_FORBIDDEN_IN_HANDOFF_STORE'));
  return { ok: true, ...record, filePath };
}

export function peekPendingUpgradeHandoff({
  cwd = process.cwd(), sessionKeys = [], allowSameSession = false, env = process.env, slug = pluginSlug(), nowMs = Date.now(),
} = {}) {
  const { filePath } = resolveHandoffStorePaths(cwd, { env, slug, ensureDir: false, fastRead: true });
  const rec = readJsonObjectNonSymlink(filePath);
  if (!rec || rec.schema !== HANDOFF_SCHEMA) return { ok: true, available: false, reason: 'none', handoff: null };
  return { ok: true, ...evaluateHandoffAvailability(rec, { nowMs, sessionKeys, allowSameSession }), filePath, handoff: rec };
}

export function consumePendingUpgradeHandoff({
  cwd = process.cwd(), sessionKey = '', sessionKeys = [], allowSameSession = false, env = process.env, slug = pluginSlug(), nowMs = Date.now(),
} = {}) {
  const { stateDir, filePath, lockPath } = resolveHandoffStorePaths(cwd, { env, slug, ensureDir: false });
  if (!safeLstat(filePath)) return { ok: true, consumed: false, available: false, reason: 'none', handoff: null };
  const allKeys = [...new Set([sessionKey, ...(Array.isArray(sessionKeys) ? sessionKeys : [sessionKeys])].map((k) => String(k || '').trim()).filter(Boolean))];
  return withHandoffLock(lockPath, stateDir, () => {
    const rec = readJsonObjectNonSymlink(filePath, '', { bypassShortTtl: true });
    if (!rec || rec.schema !== HANDOFF_SCHEMA) return { ok: true, consumed: false, available: false, reason: 'none', handoff: null };
    const check = evaluateHandoffAvailability(rec, { nowMs, sessionKeys: allKeys, allowSameSession });
    if (!check.available) return { ok: true, consumed: false, ...check, filePath, handoff: rec };
    const claimed = { ...rec, consumed: true, claimedBySession: allKeys[0] || 'claimed-session', claimedAt: new Date(nowMs).toISOString() };
    writePrivateJsonAtomic(filePath, claimed, stateDir, 'SYMLINK_FORBIDDEN_IN_HANDOFF_STORE');
    return { ok: true, consumed: true, available: false, reason: 'claimed', filePath, handoffPrompt: claimed.handoffPrompt, handoff: claimed };
  });
}

function markPendingHandoffDispatched({ cwd = process.cwd(), conversationId = '', env = process.env, slug = pluginSlug(), nowMs = Date.now() } = {}) {
  const cleanId = trimStr(conversationId);
  if (!cleanId) return { ok: false, updated: false };
  const { stateDir, filePath, lockPath } = resolveHandoffStorePaths(cwd, { env, slug, ensureDir: false });
  if (!safeLstat(filePath)) return { ok: false, updated: false };
  return withHandoffLock(lockPath, stateDir, () => {
    const rec = readJsonObjectNonSymlink(filePath, '', { bypassShortTtl: true });
    if (!rec || rec.schema !== HANDOFF_SCHEMA) return { ok: false, updated: false };
    const next = { ...rec, dispatchedToConversationId: cleanId, dispatchedAt: new Date(nowMs).toISOString() };
    writePrivateJsonAtomic(filePath, next, stateDir, 'SYMLINK_FORBIDDEN_IN_HANDOFF_STORE');
    return { ok: true, updated: true, handoff: next };
  });
}

// --- Antigravity Loopback Connect-RPC & 6-Step Safe Self-Upgrade Pipeline (§2.3–§2.4) ---

export function postAntigravityCreateConversation({
  lsAddress, csrfToken, projectId = '', title = '', promptText = '', timeoutMs = ANTIGRAVITY_CREATE_CONV_TIMEOUT_MS,
} = {}) {
  const addrCheck = validateLoopbackLsAddress(lsAddress);
  if (!addrCheck.ok) return Promise.resolve({ ok: false, code: addrCheck.code, error: addrCheck.reason });
  const rawToken = typeof csrfToken === 'string' ? csrfToken : String(csrfToken ?? '');
  if (!rawToken.trim()) return Promise.resolve({ ok: false, code: 'MISSING_CSRF_TOKEN', error: 'Missing ANTIGRAVITY_CSRF_TOKEN.' });
  const cleanToken = rawToken.trim();
  // eslint-disable-next-line no-control-regex
  if (/[\x00-\x1f\x7f]/.test(rawToken) || !/^[\x21-\x7e]{1,512}$/.test(cleanToken)) {
    return Promise.resolve({ ok: false, code: 'INVALID_CSRF_TOKEN', error: 'ANTIGRAVITY_CSRF_TOKEN contains forbidden control or non-ASCII characters.' });
  }

  const effTimeout = typeof timeoutMs === 'number' && timeoutMs > 0 ? Math.min(15_000, Math.floor(timeoutMs)) : ANTIGRAVITY_CREATE_CONV_TIMEOUT_MS;
  const bodyObj = { ...(trimStr(projectId) ? { projectId: trimStr(projectId) } : {}), ...(trimStr(title) ? { title: trimStr(title) } : {}), prompt: [{ text: String(promptText || '') }] };
  const bodyBuf = Buffer.from(JSON.stringify(bodyObj), 'utf8');

  return new Promise((resolve) => {
    let settled = false;
    let wallTimer = null;
    const finish = (resObj) => { if (!settled) { settled = true; if (wallTimer) clearTimeout(wallTimer); resolve(resObj); } };
    try {
      const req = http.request(
        {
          hostname: addrCheck.hostname, port: addrCheck.port, path: '/product.v1.ConversationService/CreateConversation',
          method: 'POST', timeout: effTimeout,
          headers: { 'Content-Type': 'application/json', 'Connect-Protocol-Version': '1', 'x-antigravity-csrf-token': cleanToken, 'Content-Length': bodyBuf.length },
        },
        (res) => {
          const chunks = [];
          let total = 0;
          res.on('data', (chunk) => {
            total += chunk.length;
            if (total > 256 * 1024) { req.destroy(); finish({ ok: false, code: 'LS_RESPONSE_TOO_LARGE', error: 'CreateConversation response exceeded 256KB.' }); }
            else chunks.push(chunk);
          });
          res.on('end', () => {
            if (settled) return;
            if (res.statusCode !== 200) return finish({ ok: false, code: 'LS_HTTP_ERROR', statusCode: res.statusCode, error: `CreateConversation returned HTTP ${res.statusCode}.` });
            try {
              const parsed = scrubForbiddenKeysDeep(JSON.parse(Buffer.concat(chunks).toString('utf8')));
              const convId = isPlainObject(parsed?.conversation) ? trimStr(parsed.conversation.id) : '';
              // eslint-disable-next-line no-control-regex
              if (!convId || /[\x00-\x1f\x7f\s<>]/.test(convId)) return finish({ ok: false, code: 'INVALID_LS_RESPONSE', error: 'Missing valid conversation.id.' });
              finish({ ok: true, conversationId: convId });
            } catch { finish({ ok: false, code: 'INVALID_LS_JSON', error: 'Unable to parse CreateConversation JSON response.' }); }
          });
        }
      );
      wallTimer = setTimeout(() => { req.destroy(); finish({ ok: false, code: 'LS_TIMEOUT', error: `Timed out after ${effTimeout}ms.` }); }, effTimeout);
      wallTimer.unref?.();
      req.on('timeout', () => { req.destroy(); finish({ ok: false, code: 'LS_TIMEOUT', error: `Timed out after ${effTimeout}ms.` }); });
      req.on('error', (err) => finish({ ok: false, code: 'LS_CONNECT_ERROR', error: err instanceof Error ? err.message : String(err) }));
      req.write(bodyBuf);
      req.end();
    } catch (err) { finish({ ok: false, code: 'LS_REQUEST_ERROR', error: err instanceof Error ? err.message : String(err) }); }
  });
}

function buildIsolatedInstallChildEnv({ env, optHomeDir, apsRoot, slug = pluginSlug() }) {
  const safeSlug = trimStr(slug) || pluginSlug(), childEnv = { ...env }, realOsHome = resolveTrueOsAccountHome();
  const sanitizeToolVars = (effHome) => {
    if (!normPathEq(effHome, realOsHome)) {
      for (const k of ['CLAUDE_CONFIG_DIR', 'CODEX_HOME']) {
        const abs = trimStr(childEnv[k]) ? path.resolve(trimStr(childEnv[k])) : '';
        if (abs && isUnderRealOsHomeNotTmp(abs, realOsHome) && !isInsideOrEqualRoot(abs, effHome)) delete childEnv[k];
      }
    }
    return { childEnv, effectiveUserHome: effHome };
  };
  const pinHome = (abs) => { childEnv.HOME = abs; childEnv.USERPROFILE = abs; return sanitizeToolVars(abs); };
  if (trimStr(optHomeDir)) return pinHome(path.resolve(trimStr(optHomeDir)));
  const rawUp = trimStr(env?.USERPROFILE), rawHome = trimStr(env?.HOME);
  const upIsolated = Boolean(rawUp && !normPathEq(rawUp, realOsHome)), homeIsolated = Boolean(rawHome && !normPathEq(rawHome, realOsHome));
  if (upIsolated || homeIsolated) return pinHome(path.resolve(upIsolated ? rawUp : rawHome));
  const colocatedHome = findColocatedApsHome(env, safeSlug);
  if (colocatedHome) return pinHome(colocatedHome);
  if (apsHomeMode({ env }) !== 'real') {
    const isolatedHome = path.join(apsRoot, 'isolated-user-home');
    fs.mkdirSync(isolatedHome, { recursive: true });
    return pinHome(isolatedHome);
  }
  return sanitizeToolVars(path.resolve(rawUp || rawHome || homeDir()));
}

function syncWorkspaceBundlesIfPresent({ resolvedCwd, targetSrcDir, installerPath, apsRoot, effectiveUserHome, installChildEnv, slug }) {
  let workspaceSynced = false;
  let codexWorkspaceSynced = false;
  const runOpts = (timeout) => ({ cwd: targetSrcDir, encoding: 'utf8', timeout, windowsHide: true, env: installChildEnv });

  const wsAgyDir = path.join(resolvedCwd, '.agents', 'plugins', slug);
  const wsAgySt = safeLstat(wsAgyDir);
  if (wsAgySt) {
    if (wsAgySt.isSymbolicLink()) throw new SelfUpdateError('SYMLINK_FORBIDDEN_IN_SELF_UPDATE', `Workspace plugin "${wsAgyDir}" cannot be a symlink.`, 2);
    if (wsAgySt.isDirectory()) {
      const wsRes = spawnSync(process.execPath, [installerPath, '--host', 'antigravity', '--workspace', resolvedCwd], runOpts(120_000));
      if (wsRes.status !== 0) throw new SelfUpdateError('WORKSPACE_INSTALL_SYNC_FAILED', `Workspace Antigravity sync failed: ${trimStr(wsRes.stderr || wsRes.stdout)}`, 1);
      workspaceSynced = true;
    }
  }

  const wsCodexHooks = path.join(resolvedCwd, '.codex', 'hooks.json');
  const wsCodexSt = safeLstat(wsCodexHooks);
  if (wsCodexSt && !wsCodexSt.isSymbolicLink() && wsCodexSt.isFile()) {
    let rawHooks = '';
    try { rawHooks = fs.readFileSync(wsCodexHooks, 'utf8'); } catch { rawHooks = ''; }
    if (rawHooks.includes(`${slug} guard`)) {
      let runtimeCliPath = '';
      let stagedCodexBundle = '';
      for (const cand of [path.join(apsRoot, 'marketplaces', 'codex', slug), path.join(effectiveUserHome, `.${slug}`, 'marketplaces', 'codex', slug)]) {
        if (safeLstat(path.join(cand, 'hooks', 'aps-runtime-cli.mjs'))?.isFile() && safeLstat(path.join(cand, 'hooks', 'hook-entry.mjs'))?.isFile()) {
          stagedCodexBundle = cand;
          runtimeCliPath = path.join(cand, 'hooks', 'aps-runtime-cli.mjs');
          break;
        }
      }
      if (!runtimeCliPath && safeLstat(path.join(targetSrcDir, 'plugin', 'hooks', 'aps-runtime-cli.mjs'))?.isFile()) {
        runtimeCliPath = path.join(targetSrcDir, 'plugin', 'hooks', 'aps-runtime-cli.mjs');
      }
      if (runtimeCliPath) {
        const codexRes = spawnSync(process.execPath, [runtimeCliPath, 'workspace-hooks', 'install', '--cwd', resolvedCwd, '--host', 'codex'], runOpts(60_000));
        if (codexRes.status !== 0) throw new SelfUpdateError('WORKSPACE_INSTALL_SYNC_FAILED', `Workspace Codex hooks sync failed: ${trimStr(codexRes.stderr || codexRes.stdout)}`, 1);
        workspaceSynced = true;
        codexWorkspaceSynced = true;
      }

      const wsAgentsDir = path.join(resolvedCwd, '.codex', 'agents');
      const wsAgentsSt = safeLstat(wsAgentsDir);
      if (wsAgentsSt && !wsAgentsSt.isSymbolicLink() && wsAgentsSt.isDirectory() && fs.readdirSync(wsAgentsDir).some((f) => /^aps-[a-z0-9_-]+\.toml$/i.test(f))) {
        let agentsSrcDir = stagedCodexBundle ? path.join(stagedCodexBundle, 'codex-agents') : '';
        if (!safeLstat(agentsSrcDir)?.isDirectory()) {
          const distAgents = path.join(targetSrcDir, 'dist', 'codex', slug, 'codex-agents');
          const buildScript = path.join(targetSrcDir, 'scripts', 'build-targets.mjs');
          if (!safeLstat(distAgents)?.isDirectory() && safeLstat(buildScript)?.isFile()) spawnSync(process.execPath, [buildScript, '--host', 'codex'], runOpts(60_000));
          if (safeLstat(distAgents)?.isDirectory()) agentsSrcDir = distAgents;
        }
        if (agentsSrcDir && safeLstat(agentsSrcDir)?.isDirectory()) {
          for (const f of fs.readdirSync(agentsSrcDir)) if (/^aps-[a-z0-9_-]+\.toml$/i.test(f)) fs.copyFileSync(path.join(agentsSrcDir, f), path.join(wsAgentsDir, f));
        }
      }
    }
  }
  return { workspaceSynced, codexWorkspaceSynced };
}

export async function runSafeSelfUpgrade({ cwd = process.cwd(), handoffPrompt = '', remoteUrl: optRemoteUrl = '', srcDir: optSrcDir = '', title = '', skipDoctor = false, originSessionKeys = [], host = '', homeDir: optHomeDir = '', env = process.env, slug = pluginSlug(), pluginDir = pluginRoot(), nowMs = Date.now() } = {}) {
  if (trimStr(optHomeDir)) assertValidPathSyntax(optHomeDir, path.resolve(optHomeDir), 'SYMLINK_FORBIDDEN_IN_SELF_UPDATE');
  const effectiveEnv = trimStr(optHomeDir) && !env?.APS_HOME && !env?.SWARM_STATE_ROOT ? { ...env, HOME: path.resolve(trimStr(optHomeDir)), USERPROFILE: path.resolve(trimStr(optHomeDir)) } : env || process.env;

  const rawCwd = String(cwd || process.cwd());
  const resolvedCwd = path.resolve(rawCwd);
  assertValidPathSyntax(rawCwd, resolvedCwd, 'SYMLINK_FORBIDDEN_IN_SELF_UPDATE');

  const resolvedHome = path.resolve(trimStr(optHomeDir) || trimStr(effectiveEnv?.USERPROFILE) || trimStr(effectiveEnv?.HOME) || homeDir());
  if (safeLstat(resolvedHome)?.isSymbolicLink()) throw new SelfUpdateError('SYMLINK_FORBIDDEN_IN_SELF_UPDATE', `Home "${resolvedHome}" cannot be a symlink.`, 2);

  const apsRoot = resolveApsUserHome({ kind: 'root', env: effectiveEnv, slug });
  const receiptPath = resolveApsUserHome({ kind: 'receipt', env: effectiveEnv, slug });
  const statePath = path.join(apsRoot, 'update-state.json');
  assertNoSymlinkAncestors(statePath, apsRoot, 'SYMLINK_FORBIDDEN_IN_SELF_UPDATE');
  assertNoSymlinkAncestors(receiptPath, path.dirname(receiptPath), 'SYMLINK_FORBIDDEN_IN_SELF_UPDATE');

  const defaultManagedSrcDir = path.resolve(apsRoot, 'src');
  const rawCustomSrc = trimStr(optSrcDir) || trimStr(effectiveEnv?.APS_UPDATE_SRC_DIR);
  if (rawCustomSrc) assertValidPathSyntax(rawCustomSrc, path.resolve(rawCustomSrc), 'SYMLINK_FORBIDDEN_IN_SELF_UPDATE');

  const targetSrcDir = rawCustomSrc ? path.resolve(rawCustomSrc) : defaultManagedSrcDir;
  const isCustomSrcDir = !normPathEq(targetSrcDir, defaultManagedSrcDir);
  if (normPathEq(targetSrcDir, resolvedHome) || normPathEq(targetSrcDir, apsRoot) || normPathEq(targetSrcDir, path.parse(targetSrcDir).root)) {
    throw new SelfUpdateError('INVALID_UPDATE_SRC_DIR', `Unsafe targetSrcDir "${targetSrcDir}".`, 1, { srcDir: targetSrcDir });
  }
  assertNoSymlinkAncestors(targetSrcDir, isCustomSrcDir ? path.dirname(targetSrcDir) : apsRoot, 'SYMLINK_FORBIDDEN_IN_SELF_UPDATE');

  const dotGitSt = safeLstat(path.join(targetSrcDir, '.git'));
  if (dotGitSt?.isSymbolicLink()) throw new SelfUpdateError('SYMLINK_FORBIDDEN_IN_SELF_UPDATE', `.git in "${targetSrcDir}" cannot be a symlink.`, 2);
  const hasDotGit = Boolean(dotGitSt);
  const gitEnv = buildNonInteractiveGitEnv(effectiveEnv);
  const gitOpts = (timeout) => ({ encoding: 'utf8', timeout, windowsHide: true, env: gitEnv });

  if (isCustomSrcDir) {
    if (hasDotGit) {
      const statusRes = spawnSync('git', ['-C', targetSrcDir, 'status', '--porcelain'], gitOpts(8000));
      if (statusRes.status !== 0 || trimStr(statusRes.stdout).length > 0) {
        throw new SelfUpdateError('DIRTY_DEV_REPO_PROTECTED', `Refusing to reset dirty custom repository "${targetSrcDir}".`, 1, { srcDir: targetSrcDir });
      }
    } else {
      const existingSt = safeLstat(targetSrcDir);
      if (existingSt) {
        if (existingSt.isSymbolicLink()) throw new SelfUpdateError('SYMLINK_FORBIDDEN_IN_SELF_UPDATE', `Source "${targetSrcDir}" is a symlink.`, 2);
        if (!existingSt.isDirectory() || fs.readdirSync(targetSrcDir).length > 0) {
          throw new SelfUpdateError('DIRTY_DEV_REPO_PROTECTED', `Refusing to overwrite non-empty custom directory "${targetSrcDir}".`, 1, { srcDir: targetSrcDir });
        }
      }
    }
  }

  const preReceipt = readJsonObjectNonSymlink(receiptPath, '', { bypassShortTtl: true });
  const bundleMeta = readRuntimePluginMeta(pluginDir);
  const upgradedFromVersion = trimStr(preReceipt?.version) && trimStr(preReceipt?.version) !== 'unknown' ? trimStr(preReceipt.version) : bundleMeta.version;
  const upgradedFromCommit = normalizeHexSha(preReceipt?.gitCommitSha) || normalizeHexSha(preReceipt?.gitCommit) || bundleMeta.commitSha;

  const rawRemoteUrl = trimStr(optRemoteUrl) || trimStr(effectiveEnv?.APS_UPDATE_REMOTE_URL) || trimStr(preReceipt?.remoteUrl) || DEFAULT_UPDATE_REMOTE_URL;
  const remoteValid = validateSafeGitRemoteUrl(rawRemoteUrl);
  if (!remoteValid.ok) throw new SelfUpdateError('UNSAFE_GIT_REMOTE_URL', remoteValid.reason, 1, { remoteUrl: rawRemoteUrl });
  const remoteUrl = remoteValid.url;

  if (!hasDotGit) {
    const existingSt = safeLstat(targetSrcDir);
    if (existingSt) {
      if (existingSt.isSymbolicLink()) throw new SelfUpdateError('SYMLINK_FORBIDDEN_IN_SELF_UPDATE', `Refusing to remove symlink "${targetSrcDir}".`, 2);
      clearReadOnlyAttributes(targetSrcDir);
      fs.rmSync(targetSrcDir, { recursive: true, force: true });
    }
    fs.mkdirSync(path.dirname(targetSrcDir), { recursive: true });
    let cloneRes = spawnSync('git', ['clone', '--branch', 'main', '--depth', '20', '--', remoteUrl, targetSrcDir], gitOpts(60_000));
    if (cloneRes.status !== 0) {
      if (safeLstat(targetSrcDir) && !safeLstat(targetSrcDir)?.isSymbolicLink()) {
        clearReadOnlyAttributes(targetSrcDir);
        fs.rmSync(targetSrcDir, { recursive: true, force: true });
      }
      cloneRes = spawnSync('git', ['clone', '--branch', 'main', '--', remoteUrl, targetSrcDir], gitOpts(60_000));
    }
    if (cloneRes.status !== 0) throw new SelfUpdateError('GIT_CLONE_FAILED', `Failed to clone "${remoteUrl}": ${trimStr(cloneRes.stderr || cloneRes.stdout)}`, 1);
  } else {
    const setUrlRes = spawnSync('git', ['-C', targetSrcDir, 'remote', 'set-url', 'origin', '--', remoteUrl], gitOpts(5000));
    if (setUrlRes.status !== 0) spawnSync('git', ['-C', targetSrcDir, 'remote', 'add', 'origin', '--', remoteUrl], gitOpts(5000));
    let fetchRes = spawnSync('git', ['-C', targetSrcDir, 'fetch', 'origin', 'main', '--depth', '20'], gitOpts(60_000));
    if (fetchRes.status !== 0) fetchRes = spawnSync('git', ['-C', targetSrcDir, 'fetch', 'origin', 'main'], gitOpts(60_000));
    if (fetchRes.status !== 0) throw new SelfUpdateError('GIT_FETCH_FAILED', `Failed to fetch origin/main: ${trimStr(fetchRes.stderr || fetchRes.stdout)}`, 1);
    const resetRes = spawnSync('git', ['-C', targetSrcDir, 'reset', '--hard', 'FETCH_HEAD'], gitOpts(15_000));
    if (resetRes.status !== 0) throw new SelfUpdateError('GIT_RESET_FAILED', `Failed to reset "${targetSrcDir}": ${trimStr(resetRes.stderr || resetRes.stdout)}`, 1);
  }

  const headSha = readGitHeadShaFast(targetSrcDir, effectiveEnv);
  if (!headSha) throw new SelfUpdateError('GIT_REV_PARSE_FAILED', `Unable to read 40-char HEAD commit SHA in "${targetSrcDir}".`, 1);

  const installerPath = path.join(targetSrcDir, 'scripts', 'install.mjs');
  const scriptsDirSt = safeLstat(path.join(targetSrcDir, 'scripts'));
  const pluginDirSt = safeLstat(path.join(targetSrcDir, 'plugin'));
  const installerSt = safeLstat(installerPath);
  const manifestObj = readJsonObjectNonSymlink(path.join(targetSrcDir, 'plugin', 'plugin.json'));
  if (!scriptsDirSt || scriptsDirSt.isSymbolicLink() || !pluginDirSt || pluginDirSt.isSymbolicLink() || !installerSt || installerSt.isSymbolicLink() || !installerSt.isFile() || !manifestObj) {
    throw new SelfUpdateError('INVALID_UPGRADE_REPOSITORY', `Repository at "${targetSrcDir}" is missing valid scripts/install.mjs or plugin/plugin.json.`, 1);
  }
  const newVersion = trimStr(manifestObj.version) || 'unknown';
  const shortHead = headSha.slice(0, 7);

  const discoveredOnDisk = discoverInstalledHostsOnDisk({ env: effectiveEnv, optHomeDir, slug });
  const installedHosts = HOSTS.filter(
    (h) => preReceipt?.hosts?.[h]?.installed === true || discoveredOnDisk?.[h]?.installedOnDisk === true
  );
  const targetHosts = installedHosts.length > 0 ? installedHosts : [normalizeHost(host || effectiveEnv?.APS_HOST) || 'antigravity'];
  const { childEnv: installChildEnv, effectiveUserHome } = buildIsolatedInstallChildEnv({ env: effectiveEnv, optHomeDir, apsRoot, slug });

  const globalInstallRes = spawnSync(process.execPath, [installerPath, '--host', targetHosts.join(','), '--force-reinstall'], {
    cwd: targetSrcDir, encoding: 'utf8', timeout: 120_000, windowsHide: true, env: installChildEnv,
  });
  if (globalInstallRes.status !== 0) {
    throw new SelfUpdateError('INSTALL_SYNC_FAILED', `scripts/install.mjs global sync failed (exit ${globalInstallRes.status}): ${trimStr(globalInstallRes.stderr || globalInstallRes.stdout)}`, 1);
  }

  const { workspaceSynced, codexWorkspaceSynced } = syncWorkspaceBundlesIfPresent({
    resolvedCwd, targetSrcDir, installerPath, apsRoot, effectiveUserHome, installChildEnv, slug,
  });

  const isoNow = new Date(nowMs).toISOString();
  const postReceipt = readJsonObjectNonSymlink(receiptPath, '', { bypassShortTtl: true });
  const prevHosts = isPlainObject(postReceipt?.hosts) ? postReceipt.hosts : isPlainObject(preReceipt?.hosts) ? preReceipt.hosts : {};
  const mergedHosts = {};
  for (const h of HOSTS) {
    const rawH = isPlainObject(prevHosts[h]) ? { ...prevHosts[h] } : { installed: false };
    mergedHosts[h] = targetHosts.includes(h)
      ? { ...rawH, installed: true, version: newVersion, gitCommit: shortHead, gitCommitSha: headSha, remoteUrl, sourceRepoDir: targetSrcDir, updatedAt: isoNow }
      : rawH.installed ? { ...rawH, installed: true } : { installed: false };
  }
  const stampedReceipt = {
    ...(isPlainObject(postReceipt) ? postReceipt : {}),
    schema: INSTALL_RECEIPT_SCHEMA, version: newVersion, gitCommit: shortHead, gitCommitSha: headSha,
    remoteUrl, sourceRepoDir: targetSrcDir, updatedAt: isoNow, hosts: mergedHosts,
  };
  assertNoSymlinkAncestors(receiptPath, path.dirname(receiptPath), 'SYMLINK_FORBIDDEN_IN_SELF_UPDATE');
  const cleanReceipt = scrubForbiddenKeysDeep(stampedReceipt);
  atomicWriteJson(receiptPath, cleanReceipt);
  primeJsonStatCache(receiptPath, cleanReceipt);

  persistUpdateStateSafe(statePath, apsRoot, {
    remoteUrl, installedVersion: newVersion, installedCommitSha: headSha, remoteCommitSha: headSha,
    aheadOfRemote: false, updateAvailable: false, lastCheckFailed: false, failureReason: null,
    snoozedCommitSha: null, checkedAt: isoNow, lastUpgradedAt: isoNow,
  });

  let doctorOk = true;
  if (!skipDoctor) {
    const docRes = spawnSync(process.execPath, [installerPath, '--doctor', '--workspace', resolvedCwd, '--json'], {
      cwd: targetSrcDir, encoding: 'utf8', timeout: 60_000, windowsHide: true, env: installChildEnv,
    });
    doctorOk = docRes.status === 0;
    if (doctorOk && trimStr(docRes.stdout).startsWith('{')) {
      try { if (JSON.parse(trimStr(docRes.stdout))?.ok === false) doctorOk = false; } catch { /* ignore */ }
    }
  }

  const rawPrompt = trimStr(handoffPrompt);
  const savedHandoff = rawPrompt
    ? savePendingUpgradeHandoff({
        cwd: resolvedCwd, handoffPrompt: rawPrompt, fromVersion: upgradedFromVersion, toVersion: newVersion,
        fromCommit: upgradedFromCommit || '', toCommit: headSha, originSessionKeys, env: effectiveEnv, slug, nowMs,
      })
    : null;

  let restartAction = { mode: savedHandoff ? 'pending-handoff' : 'hot-reload-ready', autoRestarted: false, conversationId: null, conversationLink: null };
  const lsAddr = trimStr(effectiveEnv?.ANTIGRAVITY_LS_ADDRESS);
  const rawCsrf = typeof effectiveEnv?.ANTIGRAVITY_CSRF_TOKEN === 'string' ? effectiveEnv.ANTIGRAVITY_CSRF_TOKEN : '';
  if (savedHandoff && (lsAddr || rawCsrf.trim())) {
    if (!lsAddr || !rawCsrf.trim()) {
      restartAction = { ...restartAction, fallbackReason: !lsAddr ? 'MISSING_LS_ADDRESS' : 'MISSING_CSRF_TOKEN' };
    } else {
      try {
        const agyRes = await postAntigravityCreateConversation({
          lsAddress: lsAddr, csrfToken: rawCsrf, projectId: trimStr(effectiveEnv?.ANTIGRAVITY_PROJECT_ID),
          title: trimStr(title) || `[已升级 v${newVersion}] 论文任务续跑`,
          promptText: buildContinuationPrompt(savedHandoff.handoffPrompt, newVersion, headSha, slug),
        });
        if (agyRes?.ok && agyRes.conversationId) {
          markPendingHandoffDispatched({ cwd: resolvedCwd, conversationId: agyRes.conversationId, env: effectiveEnv, slug, nowMs });
          restartAction = { mode: 'antigravity-auto-conversation', autoRestarted: true, conversationId: agyRes.conversationId, conversationLink: `conversation://${agyRes.conversationId}` };
        } else {
          restartAction = { ...restartAction, fallbackReason: agyRes?.code || 'LS_UNAVAILABLE' };
        }
      } catch { restartAction = { ...restartAction, fallbackReason: 'LS_EXCEPTION' }; }
    }
  }

  return {
    ok: true, upgradedFromVersion, upgradedToVersion: newVersion, upgradedFromCommit, upgradedToCommit: headSha,
    shortUpgradedToCommit: shortHead, remoteUrl, sourceRepoDir: targetSrcDir, apsHome: apsRoot, receiptPath, statePath,
    syncedHosts: targetHosts, workspaceSynced, codexWorkspaceSynced, doctorOk,
    handoffSaved: Boolean(savedHandoff), handoffFilePath: savedHandoff ? savedHandoff.filePath : null, handoff: savedHandoff, restartAction,
  };
}
