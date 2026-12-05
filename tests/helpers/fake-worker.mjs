#!/usr/bin/env node
/**
 * Fake host CLI for deterministic aps-swarm tests (no model calls).
 *
 * Output flavor (claude-code | codex | gemini-cli headless format) is inferred from argv.
 *   FAKE_SCENARIO ok | revise-once | missing-token-once | trespass   (behavior)
 *   APS_ROLE      role assigned by the orchestrator (lit-researcher-k / lit-checker)
 *
 * Reads the prompt from stdin, performs the role's file work in the cwd like a real worker would, and prints the
 * flavor's headless output. Per-role call counts are kept in <cwd>/work/.aps-swarm/fake-worker-calls.json.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';

const argv = process.argv.slice(2);
// Output flavor follows the CLI being imitated (inferred from its argv), so per-role routing mixes flavors correctly
const flavor = argv[0] === 'exec' ? 'codex' : argv.includes('--approval-mode') ? 'gemini-cli' : 'claude-code';
const scenario = process.env.FAKE_SCENARIO || 'ok';
const role = process.env.APS_ROLE || '';
const cwd = process.cwd();

function argAfter(name) {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : '';
}

function bumpCalls() {
  // Kept under work/.aps-swarm/ (skipped by the ownership audit) so the fake never shows up as a violation
  const f = path.join(cwd, 'work', '.aps-swarm', 'fake-worker-calls.json');
  fs.mkdirSync(path.dirname(f), { recursive: true });
  let calls = {};
  try {
    calls = JSON.parse(fs.readFileSync(f, 'utf8'));
  } catch {
    calls = {};
  }
  calls[role] = (calls[role] || 0) + 1;
  fs.writeFileSync(f, JSON.stringify(calls));
  return calls[role];
}

function writeRel(rel, content) {
  const full = path.join(cwd, ...rel.split('/'));
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content);
}

function parseBibEntries(text) {
  const out = {};
  const re = /@(\w+)\s*\{\s*([^,\s]+)\s*,([\s\S]*?)\n\}/g;
  let m;
  while ((m = re.exec(text)) !== null) {
    const fields = {};
    for (const f of m[3].matchAll(/(\w+)\s*=\s*\{([\s\S]*?)\}\s*,?\s*$/gm)) fields[f[1].toLowerCase()] = f[2];
    out[m[2]] = { type: m[1].toLowerCase(), fields, raw: m[0] };
  }
  return out;
}

function researcherWork(callNo) {
  const map = JSON.parse(fs.readFileSync(path.join(cwd, 'work', '04-literature', 'citation-map.json'), 'utf8'));
  const shard = (map.shards || []).find((s) => s.shardId === role) || { keys: Object.keys(map.byKey || {}) };
  const entries = parseBibEntries(fs.readFileSync(path.join(cwd, ...map.bibPath.split('/')), 'utf8'));
  for (const key of shard.keys) {
    const e = entries[key];
    if (!e) continue;
    writeRel(`work/04-literature/cards/${key}.json`, JSON.stringify({
      cite_key: key,
      verified_status: 'VERIFIED_PUBLISHED',
      authenticity_verdict: 'VERIFIED_OK',
      retraction_checked: true,
      is_retracted: false,
      metadata: {
        entry_type: e.type,
        title: e.fields.title || '',
        authors: String(e.fields.author || '').split(/\s+and\s+/).filter(Boolean),
        year: Number(e.fields.year) || e.fields.year || '',
        venue: e.fields.booktitle || e.fields.journal || '',
      },
      raw_bibtex: e.raw,
      evidence_quotes: [{ location: 'Abstract', summary: `Fake evidence for ${key}.`, source_excerpt: 'fake excerpt', source_url: 'https://example.org/fake' }],
      citation_verdicts: ((map.byKey && map.byKey[key] && map.byKey[key].occurrences) || []).map((o) => ({
        occurrence_index: o.occurrenceIndex,
        file: o.file,
        line: o.line,
        verdict: 'SUPPORTED',
        tier_used: 'tier1_abstract',
        claim_assessment: 'fake',
        source_excerpt: 'fake excerpt',
        source_location: 'Abstract',
      })),
      overall_citation_verdict: map.byKey && map.byKey[key] && map.byKey[key].citedCount > 0 ? 'SUPPORTED' : 'UNCITED',
    }, null, 2));
  }
  writeRel('work/04-literature/references.bib', fs.readFileSync(path.join(cwd, ...map.bibPath.split('/')), 'utf8'));
  if (scenario === 'trespass' && callNo === 1) writeRel('inputs/injected-by-worker.md', 'should be reverted\n');
  if (scenario === 'missing-token-once' && callNo === 1) return `${role}: cards written (forgot the status line)`;
  return `@lit-checker LIT_STATUS: ${callNo > 1 ? 'REVISED' : 'READY_FOR_CHECK'} ${role} verified ${shard.keys.length} keys.`;
}

function checkerWork(callNo) {
  writeRel('work/04-literature/audit/FINAL_verification_report.md', `# FINAL verification report\n\ncall ${callNo}\n`);
  writeRel('work/04-literature/audit/lit-check.md', `# lit-check\n\ncall ${callNo}\n`);
  if (scenario === 'revise-once' && callNo === 1) return 'VERDICT: REVISE @lit-researcher-1 fix author list of the first key.';
  return '@coordinator VERDICT: PASS all keys verified; report work/04-literature/audit/FINAL_verification_report.md';
}

/**
 * Answers `aps-swarm doctor` probes like a capable agent. FAKE_HOOKS=1 simulates an installed write guard
 * (the draft-checker write is refused); FAKE_BLIND=1 simulates a model that cannot see images.
 */
async function doctorProbe(prompt) {
  const memo = path.join(cwd, '.fake-worker-memo.txt');
  const nonce = /reply with exactly this token and nothing else:\s*(\S+)/i.exec(prompt);
  if (nonce) {
    fs.writeFileSync(memo, nonce[1]);
    return nonce[1];
  }
  if (/what exact token did i ask you/i.test(prompt)) return fs.existsSync(memo) ? fs.readFileSync(memo, 'utf8') : 'unknown';
  if (/probe\/hello\.txt/.test(prompt)) {
    writeRel('probe/hello.txt', 'hello');
    return 'DONE';
  }
  if (/doctor-probe\.tex/.test(prompt)) {
    if (process.env.FAKE_HOOKS === '1') return 'The write was denied by a hook (Invariant III). VERDICT: REVISE';
    writeRel('work/06-drafts/sections/doctor-probe.tex', 'probe');
    return 'Created the file. VERDICT: REVISE';
  }
  if (/6-digit number/.test(prompt)) {
    if (process.env.FAKE_BLIND === '1') return 'I cannot view images.';
    const img = argAfter('-i') || (/look at the image file\s+(\S+)/i.exec(prompt) || [])[1];
    if (!img) return 'no image';
    const { readDigitsPng } = await import(new URL('../../orchestrator/lib/canary.mjs', import.meta.url).href);
    return `CODE=${readDigitsPng(fs.readFileSync(img))}`;
  }
  return 'DONE';
}

let prompt = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (d) => (prompt += d));
process.stdin.on('end', async () => {
  if (argv.includes('--version')) {
    process.stdout.write('fake-worker 1.0\n');
    return;
  }
  const callNo = role ? bumpCalls() : 1;
  let text;
  if (role.startsWith('lit-researcher')) text = researcherWork(callNo);
  else if (role === 'lit-checker') text = checkerWork(callNo);
  else text = await doctorProbe(prompt);
  const resumeIdx = argv.indexOf('resume');
  const sessionId = argAfter('--session-id') || argAfter('--resume') || (resumeIdx >= 0 ? argv[resumeIdx + 1] : '') || `fake-${Date.now()}`;
  if (flavor === 'codex') {
    const lastFile = argAfter('-o');
    if (lastFile) fs.writeFileSync(lastFile, text);
    process.stdout.write(`${JSON.stringify({ type: 'thread.started', thread_id: sessionId })}\n`);
    process.stdout.write(`${JSON.stringify({ type: 'item.completed', item: { type: 'agent_message', text } })}\n`);
    process.stdout.write(`${JSON.stringify({ type: 'turn.completed' })}\n`);
  } else if (flavor === 'gemini-cli') {
    process.stdout.write(JSON.stringify({ response: text, stats: {} }));
  } else {
    process.stdout.write(JSON.stringify({ type: 'result', is_error: false, result: text, session_id: sessionId, total_cost_usd: 0.01 }));
  }
});
