/**
 * Deterministic paper engine: plugin/hooks/paper-tools-cli.mjs (architecture spec section 3).
 * Exercises the six ESM exports in-process plus the CLI exit-code contract (0 / 1 / 2).
 */
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, test } from 'node:test';
import {
  IGNORED_DIFF_PATTERNS,
  STRICT_FIELDS,
  SUBCOMMANDS,
  bibAudit,
  bibCanonicalize,
  cardFilenameForKey,
  citationMap,
  detectPreprintSignals,
  extractArxivId,
  extractEmbeddedDoiFromUrl,
  inferBibStyle,
  initWorkspace,
  isPreprintDoi,
  isPreprintEntry,
  litLookup,
  logAudit,
  manuscriptLint,
  parseBibtex,
  reconstructOpenAlexAbstract,
  sanitizeExternalUrl,
  scoreBibliographicMatch,
  stripBareDoi,
  templateProbe,
  upgradeFromMetadata,
} from '../plugin/hooks/paper-tools-cli.mjs';
import { PAPER_SWARM_ROLES } from '../plugin/hooks/lib-swarm-scope.mjs';
import {
  EXPECTED_ROLES,
  REPO_ROOT,
  SLUG,
  asArray,
  envWithPath,
  jsonIncludes,
  makeTmpDir,
  pick,
  rmrf,
  runPaperCli,
  writeRel,
} from './helpers/swarm-fixtures.mjs';

function withTmp(prefix, fn) {
  const dir = makeTmpDir(prefix);
  try {
    return fn(dir);
  } finally {
    rmrf(dir);
  }
}

function readJson(p) {
  return JSON.parse(fs.readFileSync(p, 'utf8'));
}

/** Returns { key -> entry text } for a BibTeX string (test-side minimal splitter). */
function splitBib(text) {
  const out = {};
  const re = /@(\w+)\s*\{\s*([^,\s]+)\s*,/g;
  const heads = [];
  let m;
  while ((m = re.exec(text))) heads.push({ type: m[1].toLowerCase(), key: m[2], start: m.index });
  heads.forEach((h, i) => {
    out[h.key] = { type: h.type, text: text.slice(h.start, i + 1 < heads.length ? heads[i + 1].start : text.length) };
  });
  return out;
}

function bracesBalanced(text) {
  let depth = 0;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '\\') {
      i++;
      continue;
    }
    if (text[i] === '{') depth++;
    if (text[i] === '}') depth--;
    if (depth < 0) return false;
  }
  return depth === 0;
}

function titleOf(entryText) {
  const m = /\btitle\s*=\s*\{([\s\S]*?)\},?\s*\n/i.exec(entryText);
  return m ? m[1] : '';
}

const VASWANI_FORMAL = `@inproceedings{vaswani2017attention,
  title={Attention Is All You Need},
  author={Vaswani, Ashish and Shazeer, Noam and Parmar, Niki},
  booktitle={Advances in Neural Information Processing Systems},
  pages={5998--6008},
  year={2017}
}`;

const DEVLIN = `@inproceedings{devlin2019bert,
  title={{BERT}: Pre-training of Deep Bidirectional Transformers for Language Understanding},
  author={Devlin, Jacob and Chang, Ming-Wei and Lee, Kenton and Toutanova, Kristina},
  booktitle={Proceedings of NAACL-HLT},
  pages={4171--4186},
  year={2019}
}`;

// ---------------------------------------------------------------------------
// init-workspace
// ---------------------------------------------------------------------------

describe('init-workspace', () => {
  test('creates the full runtime tree, 17-role ownership.json and blackboard ledgers', () =>
    withTmp('aps-init-', (cwd) => {
      const res = initWorkspace({ cwd });
      assert.equal(res.ok, true);
      assert.ok(Array.isArray(res.createdDirs));
      for (const rel of [
        'work/01-exemplars/parsed',
        'work/01-exemplars/cache',
        'work/01-exemplars/audit',
        'work/01-exemplars/audit/shards',
        'work/01-exemplars/audit/batches',
        'work/02-style/output',
        'work/02-style/output/sections',
        'work/02-style/process',
        'work/02-style/audit',
        'work/03-assets/output',
        'work/03-assets/audit',
        'work/04-literature/cards',
        'work/04-literature/audit',
        'work/05-outline/output',
        'work/06-drafts/sections',
        'work/06-drafts/audit',
        'work/07-latex/pass-a/build',
        'work/07-latex/pass-a/audit',
        'work/07-latex/pass-b/build',
        'work/07-latex/pass-b/audit',
        'work/08-reviews/critics',
        'work/08-reviews/audit',
        'work/09-revisions/sections',
        'work/09-revisions/trace',
        'work/09-revisions/audit',
        'work/blackboard/tickets',
        'work/deliverables/latex-source',
        `.${SLUG}`,
      ]) {
        assert.equal(fs.statSync(path.join(cwd, ...rel.split('/'))).isDirectory(), true, `${rel} missing`);
      }

      assert.equal(path.resolve(res.ownershipPath), path.join(cwd, `.${SLUG}`, 'ownership.json'));
      const own = readJson(res.ownershipPath);
      for (const role of EXPECTED_ROLES) {
        assert.ok(own[role], `ownership.json missing role ${role}`);
        assert.ok(Array.isArray(own[role].allow) && own[role].allow.length > 0, `${role}.allow`);
        assert.ok(Array.isArray(own[role].deny), `${role}.deny`);
      }
      for (const legacy of ['lead-planner', 'producer', 'auditor']) assert.equal(own[legacy], undefined);
      assert.ok(own['lit-researcher'].allow.includes('work/04-literature/references.bib'));
      assert.ok(own['draft-writer'].deny.some((d) => /audit/.test(d)));

      assert.equal(path.resolve(res.statePath), path.join(cwd, 'work', 'blackboard', 'state.json'));
      const state = readJson(res.statePath);
      assert.equal(state.schema_version, '1.0.0');
      assert.equal(state.plugin, SLUG);
      assert.equal(state.phase, 'STAGE_1_PREP');
      assert.equal(state.compile_mode, 'pending_probe');
      assert.deepEqual(Object.keys(state.artifact_versions).sort(), [
        'assets', 'drafts', 'exemplars', 'latex_pass_a', 'latex_pass_b', 'literature', 'outline', 'reviews', 'revisions', 'style',
      ]);
      assert.deepEqual(state.hitl_gates, { wave1_triggered: false, wave1_completed: false, wave3_required: false, wave3_completed: false });
      assert.deepEqual(state.strike_counters, {});
      for (const f of ['author-decisions.json', 'assumption-ledger.json']) {
        assert.ok(fs.existsSync(path.join(cwd, 'work', 'blackboard', f)), `${f} missing`);
      }
    }));

  test('ownership.json is generated from the same source as examples/swarm-ownership.example.json', () =>
    withTmp('aps-init-ex-', (cwd) => {
      const own = readJson(initWorkspace({ cwd }).ownershipPath);
      const example = readJson(path.join(REPO_ROOT, 'examples', 'swarm-ownership.example.json'));
      for (const role of PAPER_SWARM_ROLES) {
        assert.deepEqual(own[role].allow, example[role].allow, `${role}.allow differs from example`);
        assert.deepEqual(own[role].deny, example[role].deny, `${role}.deny differs from example`);
      }
    }));

  test('is idempotent: progress is preserved unless --force', () =>
    withTmp('aps-init-idem-', (cwd) => {
      const first = initWorkspace({ cwd, title: 'GNN paper' });
      const state = readJson(first.statePath);
      state.phase = 'STAGE_2_DRAFTING';
      fs.writeFileSync(first.statePath, JSON.stringify(state));
      fs.writeFileSync(first.ownershipPath, JSON.stringify({ 'draft-writer': { allow: ['custom/**'], deny: [] } }));

      initWorkspace({ cwd });
      assert.equal(readJson(first.statePath).phase, 'STAGE_2_DRAFTING');
      assert.deepEqual(readJson(first.ownershipPath)['draft-writer'].allow, ['custom/**']);

      initWorkspace({ cwd, force: true });
      assert.equal(readJson(first.statePath).phase, 'STAGE_1_PREP');
      assert.ok(readJson(first.ownershipPath)['revision-checker']);
    }));

  test('CLI: init-workspace --cwd prints JSON and exits 0', () =>
    withTmp('aps-init-cli-', (cwd) => {
      const r = runPaperCli(['init-workspace', '--cwd', cwd, '--title', 'CLI paper']);
      assert.equal(r.status, 0, r.stderr);
      assert.equal(r.json?.ok, true);
      assert.ok(fs.existsSync(path.join(cwd, 'work', 'blackboard', 'state.json')));
    }));
});

// ---------------------------------------------------------------------------
// bib-canonicalize
// ---------------------------------------------------------------------------

describe('bib-canonicalize', () => {
  test('Google Scholar keys: "Last, First", "First Last", accents and stopword skipping', () =>
    withTmp('aps-bibkey-', (dir) => {
      const bibPath = writeRel(
        dir,
        'references.bib',
        `@inproceedings{tmp1,
  title={On the Convergence of Adam and Beyond},
  author={Reddi, Sashank J. and Kale, Satyen and Kumar, Sanjiv},
  booktitle={International Conference on Learning Representations},
  year={2018}
}
@inproceedings{tmp2,
  title={Attention Is All You Need},
  author={Ashish Vaswani and Noam Shazeer},
  booktitle={Advances in Neural Information Processing Systems},
  year={2017}
}
@article{tmp3,
  title={Instant Neural Graphics Primitives with a Multiresolution Hash Encoding},
  author={M{\\"u}ller, Thomas and Evans, Alex},
  journal={ACM Transactions on Graphics},
  year={2022}
}
@article{tmp4,
  title={The Graph Neural Network Model},
  author={Scarselli, Franco and Gori, Marco},
  journal={IEEE Transactions on Neural Networks},
  year={2009}
}
`
      );
      const outPath = path.join(dir, 'out.bib');
      const res = bibCanonicalize({ bibPath, outPath });
      assert.equal(res.ok, true);
      assert.equal(res.keyMap.tmp1, 'reddi2018convergence');
      assert.equal(res.keyMap.tmp2, 'vaswani2017attention');
      assert.equal(res.keyMap.tmp3, 'muller2022instant');
      assert.equal(res.keyMap.tmp4, 'scarselli2009graph');
      const out = fs.readFileSync(outPath, 'utf8');
      const entries = splitBib(out);
      for (const k of ['reddi2018convergence', 'vaswani2017attention', 'muller2022instant', 'scarselli2009graph']) {
        assert.ok(entries[k], `${k} missing from output`);
      }
      assert.equal(res.entryCount, 4);
      assert.ok(bracesBalanced(out), 'output braces must stay balanced');
      // no leftover temp files from the atomic write
      assert.deepEqual(fs.readdirSync(dir).filter((n) => n.includes('.tmp')), []);
    }));

  test('key collisions get deterministic a/b suffixes and the result is stable across runs', () =>
    withTmp('aps-bibcol-', (dir) => {
      const src = `@article{x1,
  title={Graph Neural Networks at Scale},
  author={Smith, John},
  journal={JMLR},
  year={2020}
}
@article{x2,
  title={Graph Attention Revisited},
  author={Smith, Jane},
  journal={TMLR},
  year={2020}
}
`;
      const bibPath = writeRel(dir, 'references.bib', src);
      const r1 = bibCanonicalize({ bibPath, outPath: path.join(dir, 'o1.bib') });
      const r2 = bibCanonicalize({ bibPath, outPath: path.join(dir, 'o2.bib') });
      const keys = [r1.keyMap.x1, r1.keyMap.x2];
      assert.notEqual(keys[0], keys[1], 'colliding papers must get distinct keys');
      for (const k of keys) assert.match(k, /^smith2020graph[a-c]?$/);
      assert.ok(keys.some((k) => /[ab]$/.test(k)), 'at least one key carries a disambiguation suffix');
      assert.deepEqual(r1.keyMap, r2.keyMap);
      assert.equal(fs.readFileSync(path.join(dir, 'o1.bib'), 'utf8'), fs.readFileSync(path.join(dir, 'o2.bib'), 'utf8'));
    }));

  test('brace protection: {BERT}, {NeRF}, {3D}, {Monte Carlo}, {Bayesian} without nested {{BERT}}, idempotent', () =>
    withTmp('aps-bibbrace-', (dir) => {
      const bibPath = writeRel(
        dir,
        'references.bib',
        `@inproceedings{a,
  title={BERT Meets NeRF: Learning 3D Scenes with Monte Carlo Sampling and Bayesian Priors},
  author={Doe, Jane},
  booktitle={CVPR},
  year={2023}
}
${DEVLIN}
`
      );
      const once = path.join(dir, 'once.bib');
      const res = bibCanonicalize({ bibPath, outPath: once });
      assert.ok(res.protectedTokensCount >= 5, `protectedTokensCount=${res.protectedTokensCount}`);
      const text1 = fs.readFileSync(once, 'utf8');
      const t = titleOf(splitBib(text1).doe2023bert.text);
      for (const tok of ['{BERT}', '{NeRF}', '{3D}', '{Monte Carlo}', '{Bayesian}']) assert.ok(t.includes(tok), `title lacks ${tok}: ${t}`);
      assert.doesNotMatch(text1, /\{\{+BERT\}\}+/, 'no redundant nested braces');
      const devlinTitle = titleOf(splitBib(text1).devlin2019bert.text);
      assert.equal((devlinTitle.match(/\{BERT\}/g) || []).length, 1, 'already protected token stays single-wrapped');

      const twice = path.join(dir, 'twice.bib');
      bibCanonicalize({ bibPath: once, outPath: twice });
      assert.equal(fs.readFileSync(twice, 'utf8'), text1, 'canonicalize must be idempotent');
    }));

  test('escapes & % _ in title/booktitle/journal but never inside url or doi', () =>
    withTmp('aps-bibesc-', (dir) => {
      const bibPath = writeRel(
        dir,
        'references.bib',
        `@article{e1,
  title={Fast & Accurate 50% Pruning for snake_case Models},
  author={Lee, Ann},
  journal={Journal of Pruning & Sparsity},
  year={2021},
  url={https://example.org/a_b%20c?x=1&y=2},
  doi={10.1000/abc_def}
}
`
      );
      const out = path.join(dir, 'out.bib');
      bibCanonicalize({ bibPath, outPath: out });
      const text = fs.readFileSync(out, 'utf8');
      const entry = Object.values(splitBib(text))[0].text;
      assert.match(titleOf(entry), /Fast \\& Accurate 50\\% Pruning for snake\\_case Models/);
      assert.match(entry, /journal\s*=\s*\{Journal of Pruning \\& Sparsity\}/);
      assert.match(entry, /url\s*=\s*\{https:\/\/example\.org\/a_b%20c\?x=1&y=2\}/);
      assert.match(entry, /doi\s*=\s*\{10\.1000\/abc_def\}/);
    }));

  test('dedup by DOI and by normalized title + year, keeping the published version over arXiv', () =>
    withTmp('aps-bibdedup-', (dir) => {
      const bibPath = writeRel(
        dir,
        'references.bib',
        `@misc{vaswani2017arxiv,
  title={Attention is all you need},
  author={Vaswani, Ashish and Shazeer, Noam},
  howpublished={arXiv preprint arXiv:1706.03762},
  year={2017}
}
${VASWANI_FORMAL}
@article{d1,
  title={Deep Residual Learning},
  author={He, Kaiming},
  journal={CVPR},
  year={2016},
  doi={10.1109/CVPR.2016.90}
}
@article{d2,
  title={Deep residual learning for image recognition},
  author={He, Kaiming and Zhang, Xiangyu},
  journal={CVPR},
  year={2016},
  doi={10.1109/cvpr.2016.90}
}
`
      );
      const out = path.join(dir, 'out.bib');
      const res = bibCanonicalize({ bibPath, outPath: out });
      assert.equal(res.entryCount, 2);
      assert.ok(res.deduplicatedCount >= 2, `deduplicatedCount=${res.deduplicatedCount}`);
      const text = fs.readFileSync(out, 'utf8');
      const entries = splitBib(text);
      assert.equal(entries.vaswani2017attention?.type, 'inproceedings');
      assert.doesNotMatch(text, /arXiv preprint/i);
    }));

  test('sharded cards merge into one references.bib in place, upgrade arXiv entries and sync card cite_key', () =>
    withTmp('aps-bibcards-', (dir) => {
      const lit = path.join(dir, 'work', '04-literature');
      const cardsDir = path.join(lit, 'cards');
      const bibPath = writeRel(
        dir,
        'work/04-literature/references.bib',
        `@misc{vaswani2017attention,
  title={Attention Is All You Need},
  author={Vaswani, Ashish and Shazeer, Noam},
  howpublished={arXiv preprint arXiv:1706.03762},
  year={2017}
}
`
      );
      writeRel(dir, 'work/04-literature/cards/vaswani2017attention.json', {
        cite_key: 'vaswani2017attention',
        verified_status: 'VERIFIED_PUBLISHED',
        evidence_depth: 'full_text',
        arxiv_only_confirmed: false,
        metadata: {
          entry_type: 'inproceedings',
          title: 'Attention Is All You Need',
          authors: ['Vaswani, Ashish', 'Shazeer, Noam'],
          year: 2017,
          venue: 'Advances in Neural Information Processing Systems',
          original_arxiv_id: '1706.03762',
        },
        raw_bibtex: VASWANI_FORMAL,
        evidence_quotes: [{ location: 'Sec. 3.2.1', summary: 'Scaled dot-product attention.' }],
      });
      // shard 2 wrote a card with a temporary key; canonicalization must assign the GS key and sync it back
      writeRel(dir, 'work/04-literature/cards/shard2-tmp.json', {
        cite_key: 'graphsage-tmp',
        verified_status: 'VERIFIED_PUBLISHED',
        evidence_depth: 'full_text',
        metadata: { entry_type: 'inproceedings', title: 'Inductive Representation Learning on Large Graphs', year: 2017 },
        raw_bibtex: `@inproceedings{graphsage-tmp,
  title={Inductive Representation Learning on Large Graphs},
  author={Hamilton, William L. and Ying, Rex and Leskovec, Jure},
  booktitle={Advances in Neural Information Processing Systems},
  year={2017}
}`,
        evidence_quotes: [{ location: 'Alg. 1', summary: 'Sample-and-aggregate neighborhood embedding.' }],
      });

      const res = bibCanonicalize({ bibPath, cardsDir, inPlace: true });
      assert.equal(res.ok, true);
      assert.equal(path.resolve(res.outputPath), path.resolve(bibPath));
      assert.ok(res.upgradedFromArxivCount >= 1, `upgradedFromArxivCount=${res.upgradedFromArxivCount}`);
      const text = fs.readFileSync(bibPath, 'utf8');
      const entries = splitBib(text);
      assert.equal(entries.vaswani2017attention?.type, 'inproceedings');
      assert.match(entries.vaswani2017attention.text, /booktitle\s*=/);
      assert.ok(entries.hamilton2017inductive, `expected hamilton2017inductive, got keys ${Object.keys(entries)}`);
      assert.equal(Object.keys(entries).length, 2);
      assert.equal(readJson(path.join(cardsDir, 'shard2-tmp.json')).cite_key, 'hamilton2017inductive');
      assert.deepEqual(fs.readdirSync(lit).filter((n) => n.includes('.tmp')), []);
    }));

  test('nested braces, quoted values and @string-free multi-line fields survive parsing', () =>
    withTmp('aps-bibnest-', (dir) => {
      const bibPath = writeRel(
        dir,
        'references.bib',
        `@article{n1,
  title = {A {Nested} Study of $\\alpha$-Divergence in {{GAN}} Training},
  author = "Zhang, Wei and Li, Na",
  journal = {Neural
             Computation},
  year = 2020
}
`
      );
      const out = path.join(dir, 'out.bib');
      const res = bibCanonicalize({ bibPath, outPath: out });
      assert.equal(res.entryCount, 1);
      const text = fs.readFileSync(out, 'utf8');
      assert.ok(bracesBalanced(text));
      assert.match(text, /\$\\alpha\$-Divergence/);
      assert.match(text, /zhang2020nested/);
    }));

  test('CLI: bib-canonicalize --cwd resolves relative paths; missing --bib exits 2; escaping --cwd exits 2', () =>
    withTmp('aps-bibcli-', (cwd) => {
      writeRel(cwd, 'work/04-literature/references.bib', DEVLIN + '\n');
      const ok = runPaperCli(['bib-canonicalize', '--cwd', cwd, '--bib', 'work/04-literature/references.bib', '--in-place']);
      assert.equal(ok.status, 0, ok.stderr);
      assert.equal(ok.json?.ok, true);
      assert.equal(runPaperCli(['bib-canonicalize', '--cwd', cwd]).status, 2);
      assert.equal(runPaperCli(['bib-canonicalize', '--cwd', cwd, '--bib', '../outside.bib', '--in-place']).status, 2);
    }));

  test('Object.prototype lookup safety (CSO #70): @constructor entry and constructor/toString/hasOwnProperty/__proto__ never crash or corrupt .bib', () =>
    withTmp('aps-bib-proto-', (dir) => {
      const bibPath = writeRel(
        dir,
        'references.bib',
        `@constructor{constructor,
  title = {Adversarial Prototype Entry},
  author = {Doe, Jane},
  year = {2024},
  constructor = {EvilValue},
  toString = {StringValue},
  hasOwnProperty = {OwnValue}
}
`
      );
      const outPath = path.join(dir, 'out.bib');
      const canon = bibCanonicalize({ bibPath, outPath });
      assert.equal(canon.ok, true, JSON.stringify(canon.errors));
      const outText = fs.readFileSync(outPath, 'utf8');
      assert.doesNotMatch(outText, /\[native code\]|function Object/i, 'native prototype function leaked into .bib');
      assert.match(outText, /constructor=\{EvilValue\}/i);
      assert.equal(Object.hasOwn(canon.keyMap, 'constructor'), false, 'forbidden key filtered from keyMap');
      assert.equal({}.EvilValue, undefined, 'Object.prototype must stay unpolluted');

      const audit = bibAudit({ bibPath });
      assert.equal(typeof audit.ok, 'boolean', 'bibAudit must not crash with TypeError on @constructor');

      const cliAudit = runPaperCli(['bib-audit', '--cwd', dir, '--bib', 'references.bib']);
      assert.notEqual(cliAudit.status, 2, `bib-audit crashed with status 2: ${cliAudit.stderr}`);

      // Also verify malformed `__proto__` key/field never crashes or pollutes Object.prototype
      const protoBib = writeRel(dir, 'proto.bib', '@misc{__proto__,\n  title = {Proto},\n  __proto__ = {Polluted}\n}\n');
      const protoCanon = bibCanonicalize({ bibPath: protoBib, outPath: path.join(dir, 'proto-out.bib') });
      assert.equal(typeof protoCanon.ok, 'boolean');
      assert.equal({}.Polluted, undefined);
    }));
});

// ---------------------------------------------------------------------------
// bib-audit
// ---------------------------------------------------------------------------

describe('bib-audit', () => {
  function auditFixture(dir, { bib, tex, cards = {} }) {
    const bibPath = writeRel(dir, 'work/04-literature/references.bib', bib);
    const texDir = path.join(dir, 'work', '06-drafts', 'sections');
    for (const [name, body] of Object.entries(tex || {})) writeRel(dir, `work/06-drafts/sections/${name}`, body);
    const cardsDir = path.join(dir, 'work', '04-literature', 'cards');
    fs.mkdirSync(cardsDir, { recursive: true });
    for (const [key, card] of Object.entries(cards)) writeRel(dir, `work/04-literature/cards/${key}.json`, card);
    return { bibPath, texDir, cardsDir };
  }
  const card = (key, extra = {}) => ({
    cite_key: key,
    verified_status: 'VERIFIED_PUBLISHED',
    evidence_depth: 'full_text',
    evidence_quotes: [{ location: 'Sec. 1', summary: 'core claim' }],
    ...extra,
  });

  test('clean manuscript: multi-key \\citep with optional args, every entry cited and carded', () =>
    withTmp('aps-audit-ok-', (dir) => {
      const f = auditFixture(dir, {
        bib: `${VASWANI_FORMAL}\n${DEVLIN}\n`,
        tex: {
          'sec-01-intro.tex': 'Transformers \\citep[see][p.~4]{vaswani2017attention, devlin2019bert} changed NLP.\n',
          'sec-02-related.tex': 'As \\citet{devlin2019bert} show, 100\\% of tasks improve. \\citeauthor{vaswani2017attention}\n',
        },
        cards: { vaswani2017attention: card('vaswani2017attention'), devlin2019bert: card('devlin2019bert') },
      });
      const res = bibAudit({ bibPath: f.bibPath, cardsDir: f.cardsDir, texDir: f.texDir });
      assert.equal(res.ok, true, JSON.stringify(res.errors));
      assert.equal(res.entryCount, 2);
      assert.equal(res.citedCount, 2);
      for (const k of ['missingCitations', 'uncitedEntries', 'unresolvedPlaceholders', 'incompleteEntries', 'missingCards']) {
        assert.deepEqual(asArray(res[k]), [], `${k} should be empty`);
      }
    }));

  test('missing (dangling) citations are blocking; commented-out cites are ignored', () =>
    withTmp('aps-audit-miss-', (dir) => {
      const f = auditFixture(dir, {
        bib: `${VASWANI_FORMAL}\n`,
        tex: {
          'sec-03-method.tex': 'We follow \\cite{vaswani2017attention} and \\cite{ghost2020missing}.\n% old: \\cite{commented2019key}\n',
        },
      });
      const res = bibAudit({ bibPath: f.bibPath, texDir: f.texDir });
      assert.equal(res.ok, false);
      assert.ok(jsonIncludes(res.missingCitations, 'ghost2020missing'));
      assert.ok(!jsonIncludes(res.missingCitations, 'commented2019key'), 'commented cite must not count');
      assert.ok(asArray(res.errors).length >= 1);
    }));

  test('PENDING_CITE and [CITE_NEEDED] placeholders are blocking', () =>
    withTmp('aps-audit-ph-', (dir) => {
      const f = auditFixture(dir, {
        bib: `${VASWANI_FORMAL}\n`,
        tex: {
          'sec-03-method.tex': 'Lipschitz bound PENDING_CITE_SPECTRAL_NORM holds \\cite{vaswani2017attention}.\nGAT [CITE_NEEDED: graph attention] is related.\n',
        },
      });
      const res = bibAudit({ bibPath: f.bibPath, texDir: f.texDir });
      assert.equal(res.ok, false);
      assert.ok(asArray(res.unresolvedPlaceholders).length >= 2, JSON.stringify(res.unresolvedPlaceholders));
    }));

  test('uncited zombie entries are reported (warning by default, error with forbidUncited)', () =>
    withTmp('aps-audit-zombie-', (dir) => {
      const f = auditFixture(dir, {
        bib: `${VASWANI_FORMAL}\n${DEVLIN}\n`,
        tex: { 'sec-01-intro.tex': 'Only \\cite{vaswani2017attention}.\n' },
      });
      const soft = bibAudit({ bibPath: f.bibPath, texDir: f.texDir });
      assert.ok(jsonIncludes(soft.uncitedEntries, 'devlin2019bert'));
      assert.equal(soft.ok, true, 'stage mode treats zombies as warnings');
      const hard = bibAudit({ bibPath: f.bibPath, texDir: f.texDir, forbidUncited: true });
      assert.equal(hard.ok, false, 'forbidUncited turns zombies into errors');
    }));

  test('incomplete entries, bad key format, unprotected acronyms and duplicate keys are flagged', () =>
    withTmp('aps-audit-fmt-', (dir) => {
      const f = auditFixture(dir, {
        bib: `@article{lee2021sparse,
  title={Sparse Models},
  author={Lee, Ann},
  year={2021}
}
@inproceedings{Bad_Key-2020,
  title={Good Title},
  author={Kim, Bo},
  booktitle={ICML},
  year={2020}
}
@inproceedings{park2022gpt,
  title={GPT Models Are Few-Shot Learners Again},
  author={Park, Su},
  booktitle={NeurIPS},
  year={2022}
}
@inproceedings{park2022gpt,
  title={Duplicate},
  author={Park, Su},
  booktitle={NeurIPS},
  year={2022}
}
`,
      });
      const res = bibAudit({ bibPath: f.bibPath });
      assert.equal(res.ok, false);
      assert.ok(jsonIncludes(res.incompleteEntries, 'lee2021sparse'), 'missing journal must be reported');
      assert.ok(jsonIncludes(res.formatViolations, 'Bad_Key-2020'), 'non-GS key must be reported');
      assert.ok(jsonIncludes(res.formatViolations, 'park2022gpt') || jsonIncludes(res.warnings, 'GPT'), 'unprotected GPT acronym');
      assert.ok(jsonIncludes(res.errors, 'park2022gpt'), 'duplicate key must be an error');
    }));

  test('arXiv preprints warn unless the card confirms arxiv_only; strictArxiv makes them blocking', () =>
    withTmp('aps-audit-arxiv-', (dir) => {
      const bib = `@article{doe2024scaling,
  title={Scaling Laws for Graph Models},
  author={Doe, Jane},
  journal={arXiv preprint arXiv:2401.00001},
  year={2024}
}
@article{roe2024tiny,
  title={Tiny Graph Models},
  author={Roe, Rick},
  journal={arXiv preprint arXiv:2402.00002},
  year={2024}
}
`;
      const f = auditFixture(dir, {
        bib,
        cards: { doe2024scaling: card('doe2024scaling'), roe2024tiny: card('roe2024tiny', { arxiv_only_confirmed: true }) },
      });
      const soft = bibAudit({ bibPath: f.bibPath, cardsDir: f.cardsDir });
      assert.ok(jsonIncludes(soft.arxivPreprints, 'doe2024scaling'));
      assert.ok(!jsonIncludes(soft.arxivPreprints, 'roe2024tiny'), 'confirmed arXiv-only entries are not zombies');
      assert.equal(soft.ok, true);
      const strict = bibAudit({ bibPath: f.bibPath, cardsDir: f.cardsDir, strictArxiv: true });
      assert.equal(strict.ok, false);
      assert.ok(jsonIncludes(strict.errors, 'doe2024scaling'));
    }));

  test('entries without an evidence card (or with zero evidence quotes) are reported', () =>
    withTmp('aps-audit-cards-', (dir) => {
      const f = auditFixture(dir, {
        bib: `${VASWANI_FORMAL}\n${DEVLIN}\n`,
        cards: { devlin2019bert: card('devlin2019bert', { evidence_quotes: [] }) },
      });
      const res = bibAudit({ bibPath: f.bibPath, cardsDir: f.cardsDir });
      assert.ok(jsonIncludes(res.missingCards, 'vaswani2017attention'));
      assert.ok(jsonIncludes(res.missingCards, 'devlin2019bert') || jsonIncludes(res.errors, 'devlin2019bert') || jsonIncludes(res.warnings, 'devlin2019bert'));
    }));

  test('CLI exit codes: 1 on dangling cite, 0 when clean, 2 when the .bib is missing', () =>
    withTmp('aps-audit-cli-', (cwd) => {
      writeRel(cwd, 'work/04-literature/references.bib', `${VASWANI_FORMAL}\n`);
      writeRel(cwd, 'work/06-drafts/sections/sec-01-intro.tex', '\\cite{vaswani2017attention}\n');
      const ok = runPaperCli(['bib-audit', '--cwd', cwd, '--bib', 'work/04-literature/references.bib', '--tex-dir', 'work/06-drafts/sections']);
      assert.equal(ok.status, 0, ok.stdout + ok.stderr);
      writeRel(cwd, 'work/06-drafts/sections/sec-02.tex', '\\cite{ghost2020missing}\n');
      const bad = runPaperCli(['bib-audit', '--cwd', cwd, '--bib', 'work/04-literature/references.bib', '--tex-dir', 'work/06-drafts/sections/sec-02.tex']);
      assert.equal(bad.status, 1);
      assert.equal(bad.json?.ok, false);
      assert.equal(runPaperCli(['bib-audit', '--cwd', cwd, '--bib', 'work/04-literature/none.bib']).status, 2);
    }));
});

// ---------------------------------------------------------------------------
// template-probe
// ---------------------------------------------------------------------------

describe('template-probe', () => {
  function probe(dir, files, extra = {}) {
    const templateDir = path.join(dir, 'inputs', 'template');
    for (const [name, body] of Object.entries(files)) writeRel(dir, `inputs/template/${name}`, body);
    const outPath = path.join(dir, 'work', '07-latex', 'venue-profile.json');
    const res = templateProbe({ cwd: dir, templateDir, outPath, ...extra });
    assert.ok(fs.existsSync(outPath), 'venue-profile.json must be written');
    return { res, profile: readJson(outPath) };
  }

  const cases = [
    {
      name: 'NeurIPS (review mode)',
      files: { 'neurips_2025.sty': '\\RequirePackage{natbib}\n\\RequirePackage{geometry}\n', 'main.tex': '\\documentclass{article}\n\\usepackage{neurips_2025}\n' },
      expect: { venue: /neurips/, columns: 'single', pages: 9, blind: true, natbib: true },
    },
    {
      name: 'NeurIPS [final]',
      files: { 'neurips_2025.sty': '\\RequirePackage{natbib}\n', 'main.tex': '\\documentclass{article}\n\\usepackage[final]{neurips_2025}\n' },
      expect: { venue: /neurips/, columns: 'single', blind: false },
    },
    {
      name: 'ICML',
      files: { 'icml2025.sty': '\\RequirePackage{natbib}\n', 'main.tex': '\\documentclass{article}\n\\usepackage{icml2025}\n' },
      expect: { venue: /icml/, columns: 'double', pages: 8, blind: true, natbib: true },
    },
    {
      name: 'ICLR',
      files: { 'iclr2025_conference.sty': '\\RequirePackage{natbib}\n', 'main.tex': '\\documentclass{article}\n\\usepackage{iclr2025_conference}\n' },
      expect: { venue: /iclr/, columns: 'single', blind: true, natbib: true },
    },
    {
      name: 'ACL [review]',
      files: { 'acl.sty': '\\RequirePackage{natbib}\n', 'main.tex': '\\documentclass[11pt]{article}\n\\usepackage[review]{acl}\n' },
      expect: { venue: /acl/, columns: 'double', pages: 8, blind: true },
    },
    {
      name: 'CVPR [review]',
      files: { 'cvpr.sty': '\n', 'main.tex': '\\documentclass[10pt,twocolumn]{article}\n\\usepackage[review]{cvpr}\n' },
      expect: { venue: /cvpr/, columns: 'double', blind: true },
    },
    {
      name: 'IEEEtran',
      files: { 'IEEEtran.cls': '%% IEEEtran\n', 'main.tex': '\\documentclass[conference]{IEEEtran}\n' },
      expect: { venue: /ieee/i, columns: 'double', natbib: false },
    },
    {
      name: 'acmart anonymous',
      files: { 'acmart.cls': '\\RequirePackage{natbib}\n', 'main.tex': '\\documentclass[sigconf,anonymous]{acmart}\n' },
      expect: { venue: /acm/i, blind: true },
    },
  ];

  for (const c of cases) {
    test(`detects ${c.name}`, () =>
      withTmp('aps-probe-', (dir) => {
        const { profile } = probe(dir, c.files);
        assert.match(String(profile.venue_id), c.expect.venue);
        if (c.expect.columns) assert.equal(profile.layout_columns, c.expect.columns);
        if (c.expect.pages) assert.equal(profile.max_main_pages, c.expect.pages);
        if (c.expect.blind !== undefined) assert.equal(profile.double_blind, c.expect.blind);
        if (c.expect.natbib === true) assert.match(String(profile.cite_command_style), /natbib/);
        if (c.expect.natbib === false) assert.doesNotMatch(String(profile.cite_command_style), /natbib/);
        assert.ok(['full_tex_binary', 'source_only_no_tex_binary'].includes(profile.compile_mode));
        assert.equal(typeof profile.available_binaries, 'object');
        assert.ok(Array.isArray(profile.banned_packages));
        for (const pkg of ['fullpage', 'savetrees']) assert.ok(profile.banned_packages.includes(pkg), `banned ${pkg}`);
      }));
  }

  test('records preloaded packages from \\RequirePackage', () =>
    withTmp('aps-probe-pkgs-', (dir) => {
      const { profile } = probe(dir, cases[0].files);
      assert.ok(profile.preloaded_packages.includes('natbib'));
      assert.ok(profile.preloaded_packages.includes('geometry'));
    }));

  test('no template at all -> template_missing with a generic article fallback', () =>
    withTmp('aps-probe-none-', (dir) => {
      fs.mkdirSync(path.join(dir, 'inputs', 'template'), { recursive: true });
      const outPath = path.join(dir, 'work', '07-latex', 'venue-profile.json');
      templateProbe({ cwd: dir, templateDir: path.join(dir, 'inputs', 'template'), outPath });
      const profile = readJson(outPath);
      assert.equal(profile.template_missing, true);
    }));

  test('no TeX on PATH -> source_only_no_tex_binary (no crash) and state.json compile_mode is refreshed', () =>
    withTmp('aps-probe-notex-', (dir) => {
      initWorkspace({ cwd: dir });
      writeRel(dir, 'inputs/template/neurips_2025.sty', '\\RequirePackage{natbib}\n');
      const emptyBin = path.join(dir, 'empty-bin');
      fs.mkdirSync(emptyBin);
      const r = runPaperCli(
        ['template-probe', '--cwd', dir, '--template-dir', 'inputs/template', '--out', 'work/07-latex/venue-profile.json'],
        { env: envWithPath(emptyBin) }
      );
      assert.equal(r.status, 0, r.stdout + r.stderr);
      const profile = readJson(path.join(dir, 'work', '07-latex', 'venue-profile.json'));
      assert.equal(profile.compile_mode, 'source_only_no_tex_binary');
      for (const v of Object.values(profile.available_binaries)) assert.equal(v, false);
      assert.equal(readJson(path.join(dir, 'work', 'blackboard', 'state.json')).compile_mode, 'source_only_no_tex_binary');
    }));
});

// ---------------------------------------------------------------------------
// log-audit
// ---------------------------------------------------------------------------

describe('log-audit', () => {
  const CLEAN_LOG = `This is pdfTeX, Version 3.141592653
(./main.tex
LaTeX2e <2023-11-01>
Overfull \\hbox (1.52pt too wide) in paragraph at lines 88--90
[1] [2] [3]
Output written on paper.pdf (9 pages, 412345 bytes).
`;
  const BAD_LOG = `This is pdfTeX
! Undefined control sequence.
l.42 \\foo
       {bar}
LaTeX Warning: Citation \`ghost2020missing' on page 3 undefined on input line 88.
LaTeX Warning: Reference \`fig:arch' on page 2 undefined on input line 50.
LaTeX Warning: File \`figures/arch.pdf' not found on input line 10.
Overfull \\hbox (12.3pt too wide) in paragraph at lines 120--125
Overfull \\hbox (2.90pt too wide) in paragraph at lines 130--131
LaTeX Warning: There were undefined references.
Output written on paper.pdf (11 pages, 512345 bytes).
`;

  test('clean log passes; overfull boxes under the 3.0pt threshold are tolerated', () =>
    withTmp('aps-log-ok-', (dir) => {
      const logPath = writeRel(dir, 'paper.log', CLEAN_LOG);
      const res = logAudit({ logPath });
      assert.equal(res.ok, true, JSON.stringify(res.errors));
      assert.deepEqual(asArray(res.overfullHboxes), []);
      assert.deepEqual(asArray(res.latexErrors), []);
      assert.ok(jsonIncludes(res, '9'), 'page count is reported');
    }));

  test('errors with line numbers, undefined cites/refs, missing files and >3pt overfull boxes block', () =>
    withTmp('aps-log-bad-', (dir) => {
      const logPath = writeRel(dir, 'paper.log', BAD_LOG);
      const res = logAudit({ logPath });
      assert.equal(res.ok, false);
      assert.equal(asArray(res.latexErrors).length, 1);
      assert.ok(jsonIncludes(res.latexErrors, '42'), 'error is linked to l.42');
      assert.ok(jsonIncludes(res.undefinedCitations, 'ghost2020missing'));
      assert.ok(jsonIncludes(res.undefinedReferences, 'fig:arch'));
      assert.ok(asArray(res.missingFiles).length >= 1);
      assert.equal(asArray(res.overfullHboxes).length, 1, 'only the 12.3pt box exceeds 3.0pt');
      assert.ok(jsonIncludes(res.overfullHboxes, '12.3'));
    }));

  test('pdflatex "! LaTeX Error: File `fig1.pdf\' not found." populates BOTH latexErrors AND missingFiles (TC-018)', () =>
    withTmp('aps-log-bang-missing-', (dir) => {
      const logPath = writeRel(
        dir,
        'paper.log',
        `This is pdfTeX, Version 3.141592653
(./main.tex
! LaTeX Error: File \`fig1.pdf' not found.

Type X to quit or <RETURN> to proceed,
or enter new name. (Default extension: pdf)

Enter file name: 
! Emergency stop.
<read *> 
         
l.57 \\includegraphics[width=0.9\\linewidth]{fig1.pdf}
`
      );
      const res = logAudit({ logPath });
      assert.equal(res.ok, false);
      assert.ok(asArray(res.latexErrors).length >= 1, 'latexErrors must capture ! LaTeX Error');
      assert.ok(asArray(res.missingFiles).length >= 1, `missingFiles must NOT be empty on "! LaTeX Error: File ... not found": ${JSON.stringify(res)}`);
      assert.ok(jsonIncludes(res.missingFiles, 'fig1.pdf'), `missingFiles should mention fig1.pdf: ${JSON.stringify(res.missingFiles)}`);
    }));

  test('custom maxOverfullPt threshold', () =>
    withTmp('aps-log-thr-', (dir) => {
      const logPath = writeRel(dir, 'paper.log', 'Overfull \\hbox (12.3pt too wide) in paragraph at lines 1--2\nOutput written on paper.pdf (3 pages, 1 bytes).\n');
      assert.equal(asArray(logAudit({ logPath, maxOverfullPt: 15 }).overfullHboxes).length, 0);
      assert.equal(asArray(logAudit({ logPath, maxOverfullPt: 3 }).overfullHboxes).length, 1);
    }));

  test('page budget: 11 pages against a 9-page limit is reported', () =>
    withTmp('aps-log-pages-', (dir) => {
      const logPath = writeRel(dir, 'paper.log', CLEAN_LOG.replace('9 pages', '11 pages'));
      const res = logAudit({ logPath, maxPages: 9 });
      const flagged = Boolean(res.pageBudgetExceeded) || /page/i.test(JSON.stringify([res.errors, res.warnings]));
      assert.ok(flagged, JSON.stringify(res));
      assert.ok(jsonIncludes(res, '11'));
    }));

  test('BibTeX .blg: missing database entries and repeated entries block', () =>
    withTmp('aps-log-blg-', (dir) => {
      const logPath = writeRel(dir, 'paper.log', CLEAN_LOG);
      const blgPath = writeRel(
        dir,
        'paper.blg',
        `This is BibTeX, Version 0.99d
Warning--I didn't find a database entry for "ghost2020missing"
Repeated entry---line 17 of file references.bib
Warning--empty journal in lee2021sparse
(There were 2 error messages)
`
      );
      const res = logAudit({ logPath, blgPath });
      assert.equal(res.ok, false);
      assert.ok(asArray(res.blgErrors).length >= 1);
      assert.ok(jsonIncludes(res.blgErrors, 'ghost2020missing') || jsonIncludes(res.blgErrors, 'Repeated'));
    }));

  test('CLI exit codes: 0 clean, 1 blocking, 2 missing --log', () =>
    withTmp('aps-log-cli-', (cwd) => {
      writeRel(cwd, 'build/paper.log', CLEAN_LOG);
      writeRel(cwd, 'build/bad.log', BAD_LOG);
      assert.equal(runPaperCli(['log-audit', '--cwd', cwd, '--log', 'build/paper.log', '--max-pages', '9']).status, 0);
      const bad = runPaperCli(['log-audit', '--cwd', cwd, '--log', 'build/bad.log']);
      assert.equal(bad.status, 1);
      assert.equal(bad.json?.ok, false);
      assert.equal(runPaperCli(['log-audit', '--cwd', cwd]).status, 2);
    }));
});

// ---------------------------------------------------------------------------
// manuscript-lint
// ---------------------------------------------------------------------------

describe('manuscript-lint', () => {
  const METRICS = {
    version: '1.0',
    metrics: [
      {
        metric_id: 'main_cora_acc_ours',
        value: 88.42,
        std: 0.31,
        unit: '%',
        allowed_strings: ['88.42', '88.4', '88.42 \\pm 0.31', '88.42±0.31'],
        source_anchor: 'results/main_table.csv:row=6,col=Cora_mean',
      },
      {
        metric_id: 'delta_cora_vs_sota_pp',
        value: 2.15,
        unit: 'pp',
        allowed_strings: ['2.15', '+2.15'],
        source_anchor: 'derived(88.42 - 86.27)',
      },
      { metric_id: 'baseline_a', value: 86.27, unit: '%', allowed_strings: ['86.27'], source_anchor: 'results/main_table.csv:row=3' },
    ],
    hyperparameters: [{ name: 'learning_rate', symbol: '\\eta', value_string: '0.001', alt_strings: ['1e-3', '10^{-3}'], source_anchor: 'src/train.py:48' }],
  };
  const QUARANTINE = {
    forbidden_terms: [{ term: 'HyperGraphFormer-XL', source_exemplar: 'paper-01', reason: 'Exemplar-private model name' }],
    forbidden_assumptions: [],
    allowed_standard_phrases: ['stochastic gradient descent with momentum'],
  };
  const EXEMPLAR = `# Paper 01

## Introduction

Graph learning has become central to many scientific domains. Message passing networks aggregate neighborhood information through learnable functions that respect permutation invariance across all node orderings in the graph.

## References

Kipf and Welling semi supervised classification with graph convolutional networks published at the international conference on learning representations.
`;

  function lintFixture(dir, tex, extra = {}) {
    const texPath = writeRel(dir, 'work/06-drafts/sections/sec-04-experiments.tex', tex);
    const frozenMetricsPath = writeRel(dir, 'work/03-assets/output/frozen-metrics.json', METRICS);
    const quarantinePath = writeRel(dir, 'work/02-style/output/quarantine-blacklist.json', QUARANTINE);
    writeRel(dir, 'work/01-exemplars/parsed/paper-01.md', EXEMPLAR);
    const exemplarsDir = path.join(dir, 'work', '01-exemplars', 'parsed');
    return manuscriptLint({ texPaths: [texPath], frozenMetricsPath, quarantinePath, exemplarsDir, ...extra });
  }

  const CLEAN_TEX = String.raw`\section{Experiments}
\label{sec:4.1}
Our method reaches 88.42 accuracy on Cora (88.4 when rounded), a gain of 2.15 pp over BaselineA at 86.27.
We train with $\eta = 0.001$ as in Table~\ref{tab:2.1}.
\begin{figure}[t]
\includegraphics[width=0.48\textwidth]{figs/arch.pdf}
\vspace{3pt}
\caption{Accuracy within 0.95\linewidth of the column.}
\end{figure}
% stale draft value 77.77 kept in a comment
`;

  test('clean experiments section: registered numbers, rounding, hyperparameters and TeX geometry pass', () =>
    withTmp('aps-lint-ok-', (dir) => {
      const res = lintFixture(dir, CLEAN_TEX);
      assert.deepEqual(asArray(res.numericDrift), [], JSON.stringify(res.numericDrift));
      assert.deepEqual(asArray(pick(res, 'unitMismatch', 'unitMismatches')), []);
      assert.deepEqual(asArray(res.aiSlop), []);
      assert.deepEqual(asArray(res.quarantineHits), []);
      assert.deepEqual(asArray(res.ngramOverlaps), []);
      assert.equal(res.ok, true, JSON.stringify(res.errors));
    }));

  test('unregistered decimals drift (88.24 vs frozen 88.42)', () =>
    withTmp('aps-lint-drift-', (dir) => {
      const res = lintFixture(dir, 'Our method reaches 88.24 accuracy on Cora.\n');
      assert.ok(jsonIncludes(res.numericDrift, '88.24'));
      assert.equal(res.ok, false);
    }));

  test('a pp-unit gain written as \\% is a unit mismatch; "pp" / "percentage points" are fine', () =>
    withTmp('aps-lint-unit-', (dir) => {
      for (const tex of ['A gain of 2.15\\% over BaselineA.\n', 'A gain of +2.15 \\% over BaselineA.\n']) {
        const res = lintFixture(dir, tex);
        assert.ok(asArray(pick(res, 'unitMismatch', 'unitMismatches')).length >= 1, `${tex} -> ${JSON.stringify(res)}`);
        assert.equal(res.ok, false);
      }
      const ok = lintFixture(dir, 'A gain of 2.15 percentage points over BaselineA.\n');
      assert.deepEqual(asArray(pick(ok, 'unitMismatch', 'unitMismatches')), []);
    }));

  test('AI filler phrases block; "notably," only after 3 uses in one file', () =>
    withTmp('aps-lint-slop-', (dir) => {
      const slop = lintFixture(dir, 'We delve into the rich tapestry of graph learning, which plays a pivotal role.\n');
      assert.ok(asArray(slop.aiSlop).length >= 2, JSON.stringify(slop.aiSlop));
      assert.equal(slop.ok, false);
      const two = lintFixture(dir, 'Notably, A holds. Notably, B holds.\n');
      assert.ok(!/notably/i.test(JSON.stringify([two.aiSlop, two.warnings])));
      const three = lintFixture(dir, 'Notably, A holds. Notably, B holds. Notably, C holds.\n');
      assert.ok(/notably/i.test(JSON.stringify([three.aiSlop, three.warnings])));
    }));

  test('reviewer-reply patch phrasing is flagged in pre-submission text', () =>
    withTmp('aps-lint-patch-', (dir) => {
      const res = lintFixture(dir, 'As pointed out by the reviewer, we have added a paragraph to clarify Eq. 5.\n');
      assert.ok(asArray(res.revisionPatchPhrases).length >= 1);
      assert.equal(res.ok, false);
    }));

  test('quarantined exemplar terms are blocked', () =>
    withTmp('aps-lint-quar-', (dir) => {
      const res = lintFixture(dir, 'We compare with HyperGraphFormer-XL on Cora.\n');
      assert.ok(jsonIncludes(res.quarantineHits, 'HyperGraphFormer-XL'));
      assert.equal(res.ok, false);
    }));

  test('>=10-gram exemplar copies are caught with line + source file; 9 words or the References section are not', () =>
    withTmp('aps-lint-ngram-', (dir) => {
      const copied = 'Intro line.\nIndeed, message passing networks aggregate neighborhood information through learnable functions that respect permutation invariance here.\n';
      const res = lintFixture(dir, copied);
      assert.ok(asArray(res.ngramOverlaps).length >= 1, JSON.stringify(res));
      assert.ok(jsonIncludes(res.ngramOverlaps, 'paper-01'), 'reports the exemplar file');
      assert.ok(jsonIncludes(res.ngramOverlaps, '2'), 'reports the .tex line');
      assert.equal(res.ok, false);

      const nine = lintFixture(dir, 'Here message passing networks aggregate neighborhood information through learnable functions while we differ.\n');
      assert.deepEqual(asArray(nine.ngramOverlaps), [], '9 consecutive words are below the threshold');

      const refs = lintFixture(dir, 'semi supervised classification with graph convolutional networks published at the international conference on learning representations\n');
      assert.deepEqual(asArray(refs.ngramOverlaps), [], 'exemplar References section is excluded');
    }));

  test('>=10-gram scan is linear: 40k exemplar words vs 8k draft words well under a second', () =>
    withTmp('aps-lint-perf-', (dir) => {
      const vocab = Array.from({ length: 5000 }, (_, i) => `w${i.toString(36)}`);
      let seed = 7;
      const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
      const words = (n) => Array.from({ length: n }, () => vocab[Math.floor(rnd() * vocab.length)]).join(' ');
      for (let i = 1; i <= 5; i++) writeRel(dir, `work/01-exemplars/parsed/paper-0${i}.md`, `# P${i}\n\n${words(8000)}\n`);
      const texPath = writeRel(dir, 'work/06-drafts/sections/sec-big.tex', words(8000) + '\n');
      const t0 = Date.now();
      const res = manuscriptLint({ texPaths: [texPath], exemplarsDir: path.join(dir, 'work', '01-exemplars', 'parsed') });
      const ms = Date.now() - t0;
      assert.ok(res && typeof res === 'object');
      assert.ok(ms < 1000, `manuscript-lint took ${ms} ms`);
    }));

  test('double-blind: leaks in % comments, personal paths, non-anonymous repos, \\author and custom terms', () =>
    withTmp('aps-lint-blind-', (dir) => {
      const winHome = ['C:', 'Users', 'alice', 'proj', 'fig.pdf'].join('\\');
      const nixHome = ['', 'home', 'bob', 'data', 'x.csv'].join('/');
      const tex = [
        '\\author{Alice Smith}',
        `% figure exported from ${winHome}`,
        `Data lives at ${nixHome}.`,
        'Code: https://github.com/alice/gnn-repo',
        'Anonymous code: https://anonymous.4open.science/r/gnn-1234',
        'Work done at MIT.',
      ].join('\n');
      const res = lintFixture(dir, tex, { doubleBlind: true, authorTerms: ['MIT'] });
      const leaks = JSON.stringify(res.anonymityLeaks);
      assert.ok(asArray(res.anonymityLeaks).length >= 4, leaks);
      assert.ok(leaks.includes('alice'), 'personal path or repo leak');
      assert.ok(leaks.includes('github.com'), 'non-anonymous repo');
      assert.ok(!leaks.includes('anonymous.4open.science'), 'anonymous repo is fine');
      assert.ok(leaks.includes('MIT'), 'custom author term');
      assert.equal(res.ok, false);

      const anon = lintFixture(dir, '\\author{Anonymous Author(s)}\nCode: https://anonymous.4open.science/r/gnn-1234\n', { doubleBlind: true });
      assert.deepEqual(asArray(anon.anonymityLeaks), []);
      const notBlind = lintFixture(dir, tex, { doubleBlind: false });
      assert.deepEqual(asArray(notBlind.anonymityLeaks), []);
    }));

  test('three itemize/enumerate blocks in a non-intro section raise a prose warning', () =>
    withTmp('aps-lint-list-', (dir) => {
      const block = '\\begin{itemize}\n\\item a\n\\end{itemize}\n';
      const res = lintFixture(dir, `\\section{Method}\n${block}${block}\\begin{enumerate}\n\\item b\n\\end{enumerate}\n`);
      assert.match(JSON.stringify(res.warnings), /itemize|enumerate|list|prose/i);
    }));

  test('CLI: exit 1 on AI slop, 0 on clean text, explicit .md files are scanned', () =>
    withTmp('aps-lint-cli-', (cwd) => {
      writeRel(cwd, 'work/03-assets/output/frozen-metrics.json', METRICS);
      writeRel(cwd, 'work/01-exemplars/parsed/paper-01.md', EXEMPLAR);
      writeRel(cwd, 'work/06-drafts/sections/sec-01-intro.tex', CLEAN_TEX);
      writeRel(cwd, 'work/06-drafts/sections/sec-09-bad.tex', 'We delve into this.\n');
      const ok = runPaperCli(['manuscript-lint', '--cwd', cwd, '--tex', 'work/06-drafts/sections/sec-01-intro.tex', '--metrics', 'work/03-assets/output/frozen-metrics.json']);
      assert.equal(ok.status, 0, ok.stdout + ok.stderr);
      const bad = runPaperCli(['manuscript-lint', '--cwd', cwd, '--tex', 'work/06-drafts/sections/sec-09-bad.tex']);
      assert.equal(bad.status, 1);
      writeRel(
        cwd,
        'work/02-style/output/writing-standard.md',
        'Skeleton: message passing networks aggregate neighborhood information through learnable functions that respect permutation invariance.\n'
      );
      const md = runPaperCli(['manuscript-lint', '--cwd', cwd, '--tex', 'work/02-style/output/writing-standard.md', '--exemplars-dir', 'work/01-exemplars/parsed']);
      assert.equal(md.status, 1, 'a copied sentence inside the explicit .md standard must be caught');
    }));

  test('ReDoS immunity (CSO #70): adversarial whitespace/digit payloads across manuscript-lint and bib-canonicalize finish in < 200 ms', () =>
    withTmp('aps-redos-', (dir) => {
      const frozenMetricsPath = writeRel(dir, 'frozen-metrics.json', METRICS);
      // Combine all 3 adversarial TeX payloads: "2.15   ...x", 45KB continuous digits, and "Section   ...x"
      const adversarialTex = [
        '2.15' + ' '.repeat(4000) + 'x',
        '9'.repeat(45000) + 'x',
        'Section' + ' '.repeat(5000) + 'x',
      ].join('\n');
      const texPath = writeRel(dir, 'sec-adv.tex', adversarialTex);

      // Adversarial BibTeX payload for deaccent (`\"   ...!`) and pages hyphen normalization
      const bibPath = writeRel(
        dir,
        'adv.bib',
        `@article{adv1,
  title = {Fast Bounded Parsing},
  author = {M\\" ${' '.repeat(5000)}! and Doe, Jane},
  journal = {JMLR},
  pages = {100${' '.repeat(5000)}x},
  year = {2024}
}
`
      );
      const outBib = path.join(dir, 'adv-out.bib');

      const t0 = process.hrtime.bigint();
      const lintRes = manuscriptLint({ texPaths: [texPath], frozenMetricsPath });
      const bibRes = bibCanonicalize({ bibPath, outPath: outBib });
      const elapsedMs = Number(process.hrtime.bigint() - t0) / 1e6;

      assert.equal(typeof lintRes.ok, 'boolean');
      assert.equal(bibRes.ok, true);
      assert.ok(elapsedMs < 200, `ReDoS regression: combined adversarial workload took ${elapsedMs.toFixed(2)} ms (budget < 200 ms)`);
    }));
});

// ---------------------------------------------------------------------------
// v1.1.0: 8-subcommand registry, 3 historical bug regressions & lit-lookup pure helpers
// ---------------------------------------------------------------------------

describe('v1.1.0 paper-tools-cli core primitives & 3 bug regressions', () => {
  test('exports 17 SUBCOMMANDS, 10 STRICT_FIELDS and 5 IGNORED_DIFF_PATTERNS', () => {
    assert.deepEqual([...SUBCOMMANDS], [
      'init-workspace',
      'bib-canonicalize',
      'bib-audit',
      'citation-map',
      'lit-lookup',
      'template-probe',
      'log-audit',
      'manuscript-lint',
      'stage-deliverable',
      'pdf-probe',
      'pdf-render-pages',
      'pdf-md-lint',
      'style-lint',
      'revision-init',
      'revision-scope-audit',
      'marked-manuscript',
      'response-letter-lint',
    ]);
    assert.equal(STRICT_FIELDS.length, 10);
    for (const f of ['title', 'author', 'journal', 'booktitle', 'year', 'volume', 'number', 'pages', 'doi', 'publisher']) {
      assert.ok(STRICT_FIELDS.includes(f), `missing strict field ${f}`);
    }
    assert.equal(IGNORED_DIFF_PATTERNS.length, 5);
  });

  test('Bug Fix #1: upgradeFromMetadata overwrites stale preprint author list/order and draft title on VERIFIED_PUBLISHED', () => {
    const parsed = parseBibtex(`@misc{draft2023gnn,
  title = {Preliminary ArXiv Draft on Graph Scaling},
  author = {Smith, John and Doe, Jane},
  eprint = {2305.14314},
  archivePrefix = {arXiv},
  primaryClass = {cs.LG},
  doi = {10.48550/arXiv.2305.14314},
  url = {https://arxiv.org/abs/2305.14314},
  year = {2023}
}`);
    const entry = parsed.entries[0];
    const upgraded = upgradeFromMetadata(
      entry,
      {
        entry_type: 'inproceedings',
        title: 'Principled Graph Scaling Laws at Scale',
        authors: ['Doe, Jane', 'Roe, Richard', 'Smith, John'],
        venue: 'Advances in Neural Information Processing Systems',
        year: 2024,
        original_arxiv_id: '2305.14314',
      },
      { verifiedStatus: 'VERIFIED_PUBLISHED', upgradePreprints: 'auto' }
    );
    assert.equal(upgraded, true);
    assert.equal(entry.type, 'inproceedings');
    assert.equal(entry.fields.get('author'), 'Doe, Jane and Roe, Richard and Smith, John');
    assert.equal(entry.fields.get('title'), 'Principled Graph Scaling Laws at Scale');
    assert.equal(entry.fields.get('booktitle'), 'Advances in Neural Information Processing Systems');
    assert.equal(entry.fields.get('year'), '2024');
    assert.equal(entry.fields.has('eprint'), false);
    assert.equal(entry.fields.has('archiveprefix'), false);
    assert.equal(entry.fields.has('primaryclass'), false);
    assert.equal(entry.fields.has('doi'), false, '10.48550 preprint DOI must be purged when formal venue has no DOI');
    assert.equal(entry.fields.has('url'), false, 'arxiv.org URL must be purged upon upgrade');

    // Explicit preprint intent in citing text preserves preprint record
    const kept = parseBibtex(`@misc{intent2024arxiv,
  title = {Appendix Proof Only in Preprint},
  author = {Lee, Kai},
  eprint = {2402.00009},
  year = {2024}
}`).entries[0];
    const skipped = upgradeFromMetadata(
      kept,
      { entry_type: 'inproceedings', title: 'Short Conference Version', authors: ['Lee, Kai'], venue: 'ICML', year: 2024 },
      { verifiedStatus: 'VERIFIED_PUBLISHED', upgradePreprints: 'auto', explicitPreprintIntent: true }
    );
    assert.equal(skipped, false);
    assert.equal(kept.type, 'misc');
  });

  test('Bug Fix #2: detectPreprintSignals covers all 5 signal classes and never reverse-pollutes formal entries with 10.48550', () => {
    const samples = parseBibtex(`
@unpublished{u1, title={Working Draft}, author={A, B}, note={Unpublished manuscript}, year={2024}}
@article{ssrn1, title={Market Microstructure}, author={C, D}, journal={SSRN Electronic Journal}, doi={10.2139/ssrn.4123456}, year={2023}}
@article{bio1, title={Single-Cell Atlas}, author={E, F}, journal={bioRxiv}, doi={10.1101/2023.09.01.555111}, url={https://www.biorxiv.org/content/10.1101/2023.09.01.555111v1}, year={2023}}
@article{ep1, title={Pure Eprint Entry}, author={G, H}, eprint={2401.99999}, year={2024}}
@article{arxdoi, title={DataCite ArXiv Entry}, author={I, J}, doi={https://doi.org/10.48550/arXiv.2310.01234}, year={2023}}
@inproceedings{formal1, title={Attention Is All You Need}, author={Vaswani, Ashish}, booktitle={Advances in Neural Information Processing Systems}, year={2017}}
`).entries;

    const byKey = Object.fromEntries(samples.map((e) => [e.key, detectPreprintSignals(e)]));
    assert.equal(byKey.u1.isPreprint, true);
    assert.ok(byKey.u1.signals.includes('type_unpublished'));
    assert.equal(byKey.ssrn1.isPreprint, true);
    assert.equal(byKey.ssrn1.provider, 'ssrn');
    assert.equal(byKey.bio1.isPreprint, true);
    assert.equal(byKey.bio1.provider, 'biorxiv');
    assert.equal(byKey.ep1.isPreprint, true);
    assert.ok(byKey.ep1.signals.includes('eprint_fields'));
    assert.equal(byKey.arxdoi.isPreprint, true);
    assert.ok(byKey.arxdoi.signals.includes('preprint_doi'));
    assert.equal(isPreprintEntry(samples[4]), true);
    assert.equal(isPreprintDoi('https://doi.org/10.48550/arXiv.2310.01234'), true);
    assert.equal(isPreprintDoi('10.1145/3442188.3445922'), false);
    assert.equal(extractArxivId(samples[4]), '2310.01234');
    assert.equal(byKey.formal1.isPreprint, false);

    // Reverse-pollution check via bibCanonicalize: formal NeurIPS entry + arXiv 10.48550 duplicate
    withTmp('aps-no-1048550-pollute-', (dir) => {
      const bibPath = writeRel(
        dir,
        'refs.bib',
        `@misc{dao2022flash_arxiv,
  title = {FlashAttention: Fast and Memory-Efficient Exact Attention with IO-Awareness},
  author = {Dao, Tri and Fu, Daniel Y.},
  doi = {10.48550/arXiv.2205.14135},
  url = {https://arxiv.org/abs/2205.14135},
  eprint = {2205.14135},
  year = {2022}
}
@inproceedings{dao2022flash_nips,
  title = {FlashAttention: Fast and Memory-Efficient Exact Attention with IO-Awareness},
  author = {Dao, Tri and Fu, Daniel Y. and Ermon, Stefano and Rudra, Atri and R{\\'e}, Christopher},
  booktitle = {Advances in Neural Information Processing Systems},
  pages = {16344--16359},
  year = {2022}
}
`
      );
      const outPath = path.join(dir, 'clean.bib');
      const res = bibCanonicalize({ bibPath, outPath });
      assert.equal(res.ok, true);
      assert.equal(res.entryCount, 1);
      const outText = fs.readFileSync(outPath, 'utf8');
      assert.doesNotMatch(outText, /10\.48550/i, '10.48550 preprint DOI leaked into formal NeurIPS entry');
      assert.doesNotMatch(outText, /arxiv\.org/i, 'arxiv.org URL leaked into formal NeurIPS entry');
      assert.match(outText, /Ermon, Stefano/, 'published full author list preserved');
    });
  });

  test('Bug Fix #3: cardFilenameForKey safely encodes DBLP colon/slash keys, Windows device names and prototype keys', () => {
    assert.equal(cardFilenameForKey('vaswani2017attention'), 'vaswani2017attention.json');
    const dblpFile = cardFilenameForKey('DBLP:conf/iclr/KipfW17');
    assert.match(dblpFile, /^DBLP_conf_iclr_KipfW17__[0-9a-f]{10}\.json$/);
    assert.ok(!dblpFile.includes(':') && !dblpFile.includes('/') && !dblpFile.includes('\\'));
    assert.notEqual(cardFilenameForKey('DBLP:conf/iclr/KipfW17'), cardFilenameForKey('DBLP_conf_iclr_KipfW17'));
    for (const tricky of ['CON', 'nul.bib', 'com1', '__proto__', 'constructor', 'toString']) {
      const fn = cardFilenameForKey(tricky);
      assert.match(fn, /__[0-9a-f]{10}\.json$/, `expected hashed safe filename for "${tricky}", got "${fn}"`);
    }
    assert.throws(() => cardFilenameForKey(''), /citeKey|empty/i);
    assert.throws(() => cardFilenameForKey('bad\0key'), /citeKey|null|\0/i);
  });

  test('lit-lookup offline pure functions: reconstructOpenAlexAbstract, extractEmbeddedDoiFromUrl, stripBareDoi, scoreBibliographicMatch', () => {
    const abstract = reconstructOpenAlexAbstract({
      'Transformers,': [0],
      introduced: [1],
      in: [2, 8],
      '2017,': [3],
      model: [4],
      the: [5, 9],
      dependencies: [6],
      'well;': [7],
      'literature': [10],
      'the': [5, 9],
      '(NLP).': [11],
      __proto__: [0],
    });
    assert.equal(abstract, 'Transformers, introduced in 2017, model the dependencies well; in the literature (NLP).');
    assert.equal(reconstructOpenAlexAbstract(null), '');
    assert.equal(reconstructOpenAlexAbstract({}), '');

    // Embedded DOI extraction: reject ScienceDirect /pii/ fabrication, preserve Wiley SICI balanced parens
    assert.equal(extractEmbeddedDoiFromUrl('https://www.sciencedirect.com/science/article/pii/S0893608020302501'), null);
    assert.equal(extractEmbeddedDoiFromUrl('https://www.sciencedirect.com/science/article/abs/pii/S0004370221000862'), null);
    assert.equal(extractEmbeddedDoiFromUrl('https://link.springer.com/chapter/10.1007/978-3-030-58452-8_13'), '10.1007/978-3-030-58452-8_13');
    assert.equal(extractEmbeddedDoiFromUrl('https://pubs.acs.org/doi/pdf/10.1021/jacs.0c01234.'), '10.1021/jacs.0c01234');
    const siciUrl = 'https://onlinelibrary.wiley.com/doi/10.1002/(SICI)1097-0142(19990101)85:1%3C1::AID-CNCR1%3E3.0.CO;2-P/full';
    assert.equal(extractEmbeddedDoiFromUrl(siciUrl), '10.1002/(SICI)1097-0142(19990101)85:1<1::AID-CNCR1>3.0.CO;2-P');
    assert.equal(stripBareDoi('https://dx.doi.org/10.1016/S0140-6736(20)30183-5'), '10.1016/S0140-6736(20)30183-5');
    assert.equal(stripBareDoi('doi: 10.1002/(SICI)1097-0142(19990101)85:1<1::AID-CNCR1>3.0.CO;2-P'), '10.1002/(SICI)1097-0142(19990101)85:1<1::AID-CNCR1>3.0.CO;2-P');
    assert.equal(stripBareDoi('not-a-doi'), '');

    // Bibliographic match ignores all 5 surface diff patterns and tolerates +-1 Online-First year shift
    const match = scoreBibliographicMatch(
      {
        title: '{BERT}: Pre-training of deep bidirectional transformers for language understanding.',
        author: 'Devlin, Jacob; Chang, Ming-Wei',
        year: 2018,
        venue: 'NAACL-HLT',
      },
      {
        title: 'BERT: Pre--training of Deep Bidirectional Transformers for Language Understanding',
        author: 'Jacob Devlin and Ming-Wei Chang',
        year: 2019,
        venue: 'Proceedings of NAACL-HLT',
        doi: '10.18653/v1/N19-1423',
      }
    );
    assert.equal(match.confidentUniqueMatch, true, JSON.stringify(match));
    assert.ok(match.titleScore >= 0.95);
    assert.equal(match.authorMatch, true);

    const wrongAuthor = scoreBibliographicMatch(
      { title: 'Attention Is All You Need', author: 'Smith, John', year: 2017 },
      { title: 'Attention Is All You Need', author: 'Vaswani, Ashish', year: 2017 }
    );
    assert.equal(wrongAuthor.confidentUniqueMatch, false);
  });
});
