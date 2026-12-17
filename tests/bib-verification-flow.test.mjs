/**
 * v1.1.0 Flow 1 (`bib-verification`) End-to-End & Contract Suite.
 *
 * Covers 100% of architecture spec section 7 & product spec section 9:
 *  1. 3 historical CLI bug regressions (published full-author/title reconciliation, 5-class preprint signals
 *     without 10.48550 reverse pollution, Windows ADS-safe `DBLP:` colon card filenames + Zero-Trust hook).
 *  2. `citation-map` & `inferBibStyle` (recursive `\input/\include/\subfile` with cycle & path-traversal guards,
 *     13+ `\cite*` commands including `\supercite`/`\cites` while excluding `\cref/\Cref`, ±2 sentence verbatim
 *     windows, `hasQuote`/`hasNumber`/`multiKey`/`explicitPreprintIntent`, pure-`.bib` fallback, `>=0.6` vs `<0.6`
 *     majority style inference, and workload-balanced `shards[]`).
 *  3. `lit-lookup` mocked HTTP security & SSRF / `OPENALEX_API_KEY` redirect-stripping guardrails.
 *  4. Dual-mode `bib-canonicalize` & `bib-audit` (`--bare-doi` SICI parens, `--dedupe-doi-url` preserving
 *     OpenReview/GitHub, `--preserve-keys --preserve-order --style infer`, `--upgrade-preprints suggest`,
 *     `--backup` `.bak`, `substantiveFixes` vs `formattingNormalizations` dual ledgers, retraction gate,
 *     `hasQuote/hasNumber` `full_text` escalation gate, and 5-state mathematical conservation `=== N`).
 *  5. v1.1.0 plugin & skill contract scan (`scholarly-sources-playbook.md`, 5 upgraded SKILL.md files,
 *     zero personal home paths, zero template leftovers, zero manuscript-body patch-phrase leakage).
 */
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, test } from 'node:test';
import { checkSwarmOwnership } from '../plugin/hooks/lib-swarm-scope.mjs';
import {
  bibAudit,
  bibCanonicalize,
  cardFilenameForKey,
  citationMap,
  detectPreprintSignals,
  extractEmbeddedDoiFromUrl,
  inferBibStyle,
  initWorkspace,
  litLookup,
  parseBibtex,
  reconstructOpenAlexAbstract,
  sanitizeExternalUrl,
  scoreBibliographicMatch,
  stripBareDoi,
} from '../plugin/hooks/paper-tools-cli.mjs';
import { validatePlugin } from '../scripts/validate-plugin.mjs';
import {
  PLUGIN_DIR,
  REPO_ROOT,
  SLUG,
  asArray,
  jsonIncludes,
  makeTmpDir,
  rmrf,
  runPaperCli,
  withStateRoot,
  workerSteps,
  writeRel,
  writeTranscript,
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

// ---------------------------------------------------------------------------
// 1. citation-map & inferBibStyle
// ---------------------------------------------------------------------------

describe('citation-map & inferBibStyle (v1.1.0)', () => {
  const EXISTING_BIB = `@inproceedings{DBLP:conf/iclr/KipfW17,
    author = "Thomas N. Kipf and Max Welling",
    title = "Semi-Supervised Classification with Graph Convolutional Networks",
    booktitle = "Proc. Int. Conf. Learn. Represent.",
    year = "2017",
    url = "https://openreview.net/forum?id=SJU4ayYgl"
}

@article{velickovic2018gat,
    author = "Petar Veli{\\v{c}}kovi{\\'c} and Guillem Cucurull and Arantxa Casanova",
    title = "Graph Attention Networks",
    journal = "IEEE Trans. Pattern Anal. Mach. Intell.",
    year = "2018",
    doi = "https://doi.org/10.1109/TPAMI.2018.0001",
    url = "https://doi.org/10.1109/TPAMI.2018.0001"
}

@misc{smith2024preprint,
    author = "John Smith and Alice Doe",
    title = "Scaling Laws on Graphs",
    doi = "10.48550/arXiv.2401.12345",
    eprint = "2401.12345",
    archivePrefix = "arXiv",
    year = "2024"
}

@article{sici1999wiley,
    author = "Robert Roe and Jane Doe",
    title = "Clinical Survival Modeling",
    journal = "Cancer Med. J.",
    year = "1999",
    doi = "doi:10.1002/(SICI)1097-0142(19990101)85:1<1::AID-CNCR1>3.0.CO;2-P"
}

@unpublished{zombie2023unused,
    author = "chen, wei",
    title = "Unused Working Paper on Spectral Bounds",
    note = "SSRN working paper",
    year = "2023"
}
`;

  test('recursively expands \\input/\\include, captures \\supercite/\\cites, excludes \\cref/\\Cref, and extracts +-2 sentences with risk flags', () =>
    withTmp('aps-citemap-tex-', (cwd) => {
      writeRel(cwd, 'inputs/refs.bib', EXISTING_BIB);
      writeRel(
        cwd,
        'main.tex',
        String.raw`\documentclass{article}
\begin{document}
\section{Introduction}\label{sec:intro}
As shown in \cref{sec:intro} and \Cref{fig:overview,tab:main}, graph learning is foundational.
% Commented citation must be ignored: \cite{ghost_comment_key}
\input{sections/intro}
\include{sections/experiments}
\end{document}
`
      );
      writeRel(
        cwd,
        'sections/intro.tex',
        String.raw`First background sentence on message passing (e.g., spectral filters). Second setup sentence comparing architectures et al. in 2017. As stated verbatim, "localized first-order approximations scale linearly in edges"\supercite{DBLP:conf/iclr/KipfW17}. Fourth sentence explains layer stacking. Fifth sentence transitions to attention.
\input{sections/cycle_a}
`
      );
      // Mutual \input cycle between cycle_a.tex and cycle_b.tex must NOT infinite-loop
      writeRel(
        cwd,
        'sections/cycle_a.tex',
        String.raw`Co-citation bundle \cites[see][p.~2]{DBLP:conf/iclr/KipfW17}[and]{velickovic2018gat} combines spectral and attention views.
\input{sections/cycle_b}
`
      );
      writeRel(
        cwd,
        'sections/cycle_b.tex',
        String.raw`In the arXiv preprint version, Appendix C proves convergence \parencite{smith2024preprint}.
\input{sections/cycle_a}
`
      );
      writeRel(
        cwd,
        'sections/experiments.tex',
        String.raw`Baseline setup uses Cora. Prior work reports 81.5\% accuracy and a 2.4\times speedup on Cora \citep{DBLP:conf/iclr/KipfW17, velickovic2018gat}. See \ref{tab:main} and \eqref{eq:loss} for details. Clinical hazard modeling follows \smartcite{sici1999wiley}. Final wrap-up sentence.
`
      );

      const outDir = path.join(cwd, 'work', '04-literature');
      const res = citationMap({
        bibPath: 'inputs/refs.bib',
        texPaths: 'main.tex',
        outDir: 'work/04-literature',
        contextSentences: 2,
        dominanceThreshold: 0.6,
        batchSize: 2,
        cwd,
      });

      assert.equal(res.ok, true, JSON.stringify(res.errors));
      assert.equal(res.manuscriptPresent, true);
      assert.equal(res.entryCount, 5);
      assert.equal(res.citedKeyCount, 4);
      assert.deepEqual(res.uncitedKeys, ['zombie2023unused']);
      assert.deepEqual(res.danglingKeys, [], `\\cref/\\Cref must never be reported as dangling cites: ${JSON.stringify(res.danglingKeys)}`);
      assert.ok(res.warnings.some((w) => /cycle|circular|already|visited/i.test(w)), `expected cycle warning in ${JSON.stringify(res.warnings)}`);

      // Verify all 4 standard output files landed on disk
      for (const fname of ['entry-index.json', '00_entry_index.md', 'citation-map.json', '00_citation_map.md']) {
        const full = path.join(outDir, fname);
        assert.equal(fs.existsSync(full), true, `missing ${fname}`);
        assert.ok(fs.statSync(full).size > 20, `${fname} is empty`);
      }

      // Verify KipfW17 occurrences: \supercite (hasQuote), \cites (multiKey), \citep (hasNumber + multiKey)
      const kipf = res.byKey['DBLP:conf/iclr/KipfW17'];
      assert.ok(kipf, 'DBLP:conf/iclr/KipfW17 missing in byKey');
      assert.equal(kipf.citedCount, 3);
      assert.equal(kipf.mustEscalateFullText, true);

      const superOcc = kipf.occurrences.find((o) => /supercite/.test(o.command));
      assert.ok(superOcc, 'missing \\supercite occurrence');
      assert.equal(superOcc.hasQuote, true, 'verbatim double quote >= 8 chars must set hasQuote=true');
      assert.match(superOcc.context, /First background sentence/, 'must include -2 sentence');
      assert.match(superOcc.context, /e\.g\., spectral filters/, 'abbreviation e.g. must stay intact');
      assert.match(superOcc.context, /Fifth sentence transitions/, 'must include +2 sentence');

      const numOcc = kipf.occurrences.find((o) => /81\.5/.test(o.sentence));
      assert.ok(numOcc, 'missing quantitative \\citep occurrence');
      assert.equal(numOcc.hasNumber, true, '81.5\\% and 2.4\\times must set hasNumber=true');
      assert.equal(numOcc.multiKey, true);
      assert.deepEqual([...numOcc.coCitedKeys].sort(), ['DBLP:conf/iclr/KipfW17', 'velickovic2018gat'].sort());

      // Preprint explicit intent detected on smith2024preprint
      assert.equal(res.byKey.smith2024preprint.explicitPreprintIntent, true);

      // Pure clinical cite without numbers/quotes has neither flag
      const siciOcc = res.byKey.sici1999wiley.occurrences[0];
      assert.equal(siciOcc.hasQuote, false);
      assert.equal(siciOcc.hasNumber, false);

      // Preprint & duplicate DOI-URL detection in index
      assert.ok(res.preprintKeys.includes('smith2024preprint'));
      assert.ok(res.preprintKeys.includes('zombie2023unused'));
      assert.ok(res.duplicateDoiUrlKeys.includes('velickovic2018gat'));
      assert.ok(!res.duplicateDoiUrlKeys.includes('DBLP:conf/iclr/KipfW17'), 'OpenReview URL without DOI is not a duplicate DOI-URL');

      // Shards cover all 5 keys without overlap
      const shardKeys = res.shards.flatMap((s) => s.keys);
      assert.equal(shardKeys.length, 5);
      assert.deepEqual([...new Set(shardKeys)].sort(), [
        'DBLP:conf/iclr/KipfW17',
        'sici1999wiley',
        'smith2024preprint',
        'velickovic2018gat',
        'zombie2023unused',
      ]);
    }));

  test('blocks \\input path traversal outside workspace with exit code 2 (CSO security gate)', () =>
    withTmp('aps-citemap-trav-', (root) => {
      const cwd = path.join(root, 'workspace');
      fs.mkdirSync(cwd, { recursive: true });
      writeRel(root, 'secret.tex', '\\cite{DBLP:conf/iclr/KipfW17}\n');
      writeRel(cwd, 'refs.bib', EXISTING_BIB);
      writeRel(cwd, 'main.tex', '\\documentclass{article}\n\\input{../secret}\n');

      const cli = runPaperCli(['citation-map', '--cwd', cwd, '--bib', 'refs.bib', '--tex', 'main.tex']);
      assert.equal(cli.status, 2, `expected exit 2 on \\input traversal, got ${cli.status}: ${cli.stdout} ${cli.stderr}`);
    }));

  test('gracefully degrades to pure .bib indexing when no manuscript (--tex) is provided', () =>
    withTmp('aps-citemap-notex-', (cwd) => {
      writeRel(cwd, 'refs.bib', EXISTING_BIB);
      const cli = runPaperCli(['citation-map', '--cwd', cwd, '--bib', 'refs.bib', '--out-dir', 'work/04-literature']);
      assert.equal(cli.status, 0, cli.stderr);
      assert.equal(cli.json?.ok, true);
      assert.equal(cli.json?.manuscriptPresent, false);
      assert.equal(cli.json?.entryCount, 5);
      assert.equal(cli.json?.citedKeyCount, 0);
      assert.ok(fs.existsSync(path.join(cwd, 'work', '04-literature', '00_entry_index.md')));
    }));

  test('inferBibStyle: >=0.6 majority locks dominant formatting; <0.6 heterogeneous split stays "mixed"', () => {
    const parsedMajority = parseBibtex(EXISTING_BIB);
    const maj = inferBibStyle(parsedMajority.entries, EXISTING_BIB, { dominanceThreshold: 0.6 });
    assert.equal(maj.indent, '    ');
    assert.equal(maj.valueDelimiter, 'quotes');
    assert.equal(maj.equalsSpacing, 'spaced');
    assert.equal(maj.authorNameStyle, 'first_last', `4/5 entries use First Last: ${JSON.stringify(maj)}`);
    assert.equal(maj.journalNameStyle, 'abbreviated');

    const mixedBib = `@article{a1,
  author={Doe, Jane},
  title={One},
  journal={Journal of Machine Learning Research},
  year={2020}
}
@article{a2,
    author = "John Smith",
    title = "Two",
    journal = "IEEE Trans. Inf. Theory",
    year = "2021"
}
`;
    const parsedMixed = parseBibtex(mixedBib);
    const mix = inferBibStyle(parsedMixed.entries, mixedBib, { dominanceThreshold: 0.6 });
    assert.equal(mix.indent, 'mixed');
    assert.equal(mix.valueDelimiter, 'mixed');
    assert.equal(mix.authorNameStyle, 'mixed');
    assert.equal(mix.journalNameStyle, 'mixed');
  });

  test('supports Markdown [@key1; @key2] and numbered [1] citations, and finishes 50KB adversarial ReDoS payload in < 500ms', () =>
    withTmp('aps-citemap-md-redos-', (cwd) => {
      writeRel(cwd, 'refs.bib', EXISTING_BIB);
      writeRel(
        cwd,
        'draft.md',
        `# Related Work\n\nSpectral convolutions scale well [@DBLP:conf/iclr/KipfW17; @velickovic2018gat]. Earlier clinical results [4] also hold.\n`
      );
      const mdRes = citationMap({ bibPath: 'refs.bib', manuscriptPath: 'draft.md', cwd });
      assert.equal(mdRes.ok, true);
      assert.equal(mdRes.manuscriptPresent, true);
      assert.ok(mdRes.byKey['DBLP:conf/iclr/KipfW17'].citedCount >= 1);
      assert.equal(mdRes.byKey['DBLP:conf/iclr/KipfW17'].occurrences[0].multiKey, true);
      assert.ok(mdRes.byKey.sici1999wiley.citedCount >= 1, 'numbered [4] maps to 4th entry sici1999wiley');

      const advTex = writeRel(
        cwd,
        'adv.tex',
        `\\section{Adv}\n${'word '.repeat(8000)}"${'a'.repeat(4000)} \\cites${'[opt]'.repeat(2)}{DBLP:conf/iclr/KipfW17}\n`
      );
      const t0 = process.hrtime.bigint();
      const advRes = citationMap({ bibPath: 'refs.bib', texPaths: advTex, cwd });
      const advUrl = extractEmbeddedDoiFromUrl(`https://publisher.org/10.1000/${'('.repeat(200)}abc${')'.repeat(200)}/pdf`);
      const ms = Number(process.hrtime.bigint() - t0) / 1e6;
      assert.equal(advRes.ok, true);
      assert.equal(typeof advUrl === 'string' || advUrl === null, true);
      assert.ok(ms < 500, `v1.1.0 ReDoS budget exceeded: ${ms.toFixed(2)}ms`);
    }));
});

// ---------------------------------------------------------------------------
// 2. lit-lookup security & mocked waterfall
// ---------------------------------------------------------------------------

describe('lit-lookup security guardrails & mocked HTTP waterfall (v1.1.0)', () => {
  test('attaches OPENALEX_API_KEY only to api.openalex.org, strips credentials on redirects/external links, and blocks SSRF', async () => {
    const prevKey = process.env.OPENALEX_API_KEY;
    process.env.OPENALEX_API_KEY = 'oa_super_secret_test_token_999';
    const seenRequests = [];

    const mockFetch = async (urlStr, init = {}) => {
      const u = new URL(String(urlStr));
      seenRequests.push({
        url: String(urlStr),
        host: u.hostname,
        headers: { ...(init.headers || {}) },
        redirect: init.redirect,
      });

      if (u.hostname === 'api.openalex.org') {
        return new Response(
          JSON.stringify({
            id: 'https://openalex.org/W2741809807',
            doi: 'https://doi.org/10.1145/3442188.3445922',
            display_name: 'Stochastic Parrots Revisited',
            publication_year: 2021,
            is_retracted: false,
            authorships: [
              { author_position: 'first', author: { display_name: 'Emily M. Bender' } },
              { author_position: 'middle', author: { display_name: 'Timnit Gebru' } },
            ],
            abstract_inverted_index: {
              Large: [0],
              language: [1],
              models: [2],
              carry: [3],
              risks: [4],
              in: [5],
              'practice.': [6],
            },
            open_access: {
              is_oa: true,
              oa_url: 'https://publisher.example.org/pdf/paper.pdf?api_key=oa_super_secret_test_token_999&download=1',
            },
            best_oa_location: {
              pdf_url: 'https://publisher.example.org/pdf/paper.pdf?api_key=oa_super_secret_test_token_999',
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }

      if (u.hostname === 'api.crossref.org') {
        // Simulate a 302 redirect from CrossRef to an external host to verify credential stripping
        if (!u.pathname.includes('/redirected')) {
          return new Response('', {
            status: 302,
            headers: { location: 'https://external-mirror.example.org/redirected?api_key=oa_super_secret_test_token_999' },
          });
        }
      }

      return new Response(JSON.stringify({ message: {} }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    };

    try {
      const res = await litLookup({
        doi: 'https://doi.org/10.1145/3442188.3445922',
        fetchImpl: mockFetch,
        timeoutMs: 5000,
      });

      const serialized = JSON.stringify(res);
      assert.equal(
        serialized.includes('oa_super_secret_test_token_999'),
        false,
        `OPENALEX_API_KEY leaked into litLookup output: ${serialized}`
      );
      assert.match(serialized, /Large language models carry risks in practice\./);

      for (const req of seenRequests) {
        if (req.host !== 'api.openalex.org') {
          assert.equal(
            req.url.includes('oa_super_secret_test_token_999'),
            false,
            `API key leaked to non-OpenAlex host ${req.host}: ${req.url}`
          );
          const authHeader = req.headers.Authorization || req.headers.authorization || '';
          assert.equal(authHeader.includes('oa_super_secret_test_token_999'), false);
        }
      }

      // sanitizeExternalUrl blocks SSRF / non-http(s) schemes and strips api_key
      assert.equal(
        sanitizeExternalUrl('https://publisher.example.org/paper.pdf?api_key=secret123&v=1'),
        'https://publisher.example.org/paper.pdf?v=1'
      );
      for (const ssrf of [
        'http://127.0.0.1:8080/admin',
        'http://localhost/internal',
        'http://169.254.169.254/latest/meta-data/',
        'http://192.168.1.10/secret',
        'http://10.0.0.5/private',
        'http://[::1]:3000/',
        'file:///etc/passwd',
        'javascript:alert(1)',
      ]) {
        const cleaned = sanitizeExternalUrl(ssrf);
        assert.ok(!cleaned, `SSRF URL "${ssrf}" must be rejected, got "${cleaned}"`);
      }
    } finally {
      if (prevKey === undefined) delete process.env.OPENALEX_API_KEY;
      else process.env.OPENALEX_API_KEY = prevKey;
    }
  });
});

// ---------------------------------------------------------------------------
// 3. Dual-mode bib-canonicalize & bib-audit + 5-state mathematical conservation
// ---------------------------------------------------------------------------

describe('Standalone existing .bib + manuscript verification flow (Scene B)', () => {
  test('preserves DBLP colon keys & entry order, infers 0.6 style, strips bare SICI DOIs, dedupes DOI-URLs, writes .bak, splits dual ledgers, and outputs suggest-mode upgrades', () =>
    withTmp('aps-sceneb-canon-', (cwd) => {
      initWorkspace({ cwd });
      const stateDir = path.join(cwd, '.test-state');

      const originalBib = `@inproceedings{DBLP:conf/iclr/KipfW17,
    author = "Thomas N. Kipf",
    title = "Semi-Supervised Classification with Graph Convolutional Networks",
    booktitle = "Int. Conf. Learn. Represent.",
    year = "2017",
    url = "https://openreview.net/forum?id=SJU4ayYgl"
}

@article{sici1999wiley,
    author = "Robert Roe and Jane Doe",
    title = "Clinical Survival Modeling",
    journal = "Cancer Med. J.",
    pages = "1-12",
    year = "1999",
    doi = "https://doi.org/10.1002/(SICI)1097-0142(19990101)85:1<1::AID-CNCR1>3.0.CO;2-P",
    url = "http://dx.doi.org/10.1002/(SICI)1097-0142(19990101)85:1<1::AID-CNCR1>3.0.CO;2-P"
}

@misc{vaswani2017_arxiv,
    author = "Ashish Vaswani and Noam Shazeer",
    title = "Attention Is All You Need",
    eprint = "1706.03762",
    archivePrefix = "arXiv",
    doi = "10.48550/arXiv.1706.03762",
    url = "https://github.com/tensorflow/tensor2tensor",
    year = "2017"
}
`;
      const bibPath = writeRel(cwd, 'work/04-literature/references.bib', originalBib);

      // Verify Zero-Trust PreToolUse hook allows safe encoded filename for DBLP: key on Windows,
      // while blocking raw colon ADS path
      const safeKipfCard = cardFilenameForKey('DBLP:conf/iclr/KipfW17');
      const litTranscript = writeTranscript(path.join(cwd, 'lit-1.jsonl'), workerSteps('lit-researcher-1'));
      withStateRoot(stateDir, () => {
        const okSafe = checkSwarmOwnership({
          conversationId: 'conv-lit-1',
          transcriptPath: litTranscript,
          filePath: path.join(cwd, 'work', '04-literature', 'cards', safeKipfCard),
          cwd,
        });
        assert.equal(okSafe.allowed, true, JSON.stringify(okSafe));

        const blockedRawColon = checkSwarmOwnership({
          conversationId: 'conv-lit-1',
          transcriptPath: litTranscript,
          filePath: path.join(cwd, 'work', '04-literature', 'cards', 'DBLP:conf_iclr_KipfW17.json'),
          cwd,
        });
        assert.equal(blockedRawColon.allowed, false, 'raw colon NTFS ADS path must stay blocked');
      });

      // Write verified cards for the 3 entries
      writeRel(cwd, `work/04-literature/cards/${safeKipfCard}`, {
        cite_key: 'DBLP:conf/iclr/KipfW17',
        verified_status: 'VERIFIED_PUBLISHED',
        evidence_depth: 'full_text',
        retraction_checked: true,
        is_retracted: false,
        metadata: {
          entry_type: 'inproceedings',
          title: 'Semi-Supervised Classification with Graph Convolutional Networks',
          authors: ['Thomas N. Kipf', 'Max Welling'],
          year: 2017,
          venue: 'Int. Conf. Learn. Represent.',
          url: 'https://openreview.net/forum?id=SJU4ayYgl',
        },
        evidence_quotes: [{ location: 'Sec. 2', summary: 'First-order spectral GCN.' }],
      });

      writeRel(cwd, `work/04-literature/cards/${cardFilenameForKey('vaswani2017_arxiv')}`, {
        cite_key: 'vaswani2017_arxiv',
        verified_status: 'VERIFIED_PUBLISHED',
        evidence_depth: 'full_text',
        retraction_checked: true,
        is_retracted: false,
        metadata: {
          entry_type: 'inproceedings',
          title: 'Attention Is All You Need',
          authors: ['Ashish Vaswani', 'Noam Shazeer', 'Niki Parmar'],
          year: 2017,
          venue: 'Adv. Neural Inf. Process. Syst.',
          pages: '5998--6008',
          original_arxiv_id: '1706.03762',
        },
        evidence_quotes: [{ location: 'Sec. 3', summary: 'Multi-head self-attention.' }],
      });

      const res = bibCanonicalize({
        bibPath: 'work/04-literature/references.bib',
        cardsDir: 'work/04-literature/cards',
        inPlace: true,
        bareDoi: true,
        dedupeDoiUrl: true,
        preserveKeys: true,
        preserveOrder: true,
        style: 'infer',
        upgradePreprints: 'suggest',
        backup: true,
        cwd,
      });

      assert.equal(res.ok, true, JSON.stringify(res.errors));
      assert.equal(res.entryCount, 3);
      assert.ok(res.backupPath, 'expected backupPath when --backup is set');
      assert.equal(fs.readFileSync(res.backupPath, 'utf8'), originalBib, '.bak file must match exact original bytes');

      const outBib = fs.readFileSync(bibPath, 'utf8');
      const parsedOut = parseBibtex(outBib);
      // 100% key and order preservation
      assert.deepEqual(
        parsedOut.entries.map((e) => e.key),
        ['DBLP:conf/iclr/KipfW17', 'sici1999wiley', 'vaswani2017_arxiv']
      );

      // KipfW17: substantive author reconciliation (added Max Welling) + OpenReview URL preserved
      assert.match(parsedOut.entries[0].fields.get('author'), /Max Welling|Welling,\s*Max/);
      assert.equal(parsedOut.entries[0].fields.get('url'), 'https://openreview.net/forum?id=SJU4ayYgl');

      // sici1999wiley: bare DOI stripped while keeping balanced SICI parens, duplicate dx.doi.org URL removed
      assert.equal(
        parsedOut.entries[1].fields.get('doi'),
        '10.1002/(SICI)1097-0142(19990101)85:1<1::AID-CNCR1>3.0.CO;2-P'
      );
      assert.equal(parsedOut.entries[1].fields.has('url'), false, 'duplicate DOI URL must be removed');

      // vaswani2017_arxiv: suggest mode keeps @misc in .bib, preserves GitHub URL, and emits preprintUpgradeSuggestions[]
      assert.equal(parsedOut.entries[2].type, 'misc');
      assert.equal(parsedOut.entries[2].fields.get('url'), 'https://github.com/tensorflow/tensor2tensor');
      assert.ok(asArray(res.preprintUpgradeSuggestions).length >= 1, 'expected preprintUpgradeSuggestions in suggest mode');
      assert.match(res.preprintUpgradeSuggestions[0].suggestedBibtex, /@inproceedings\{vaswani2017_arxiv/);

      // Dual ledgers: substantiveFixes vs formattingNormalizations
      assert.ok(Array.isArray(res.substantiveFixes) && res.substantiveFixes.length >= 1, JSON.stringify(res.substantiveFixes));
      assert.ok(
        Array.isArray(res.formattingNormalizations) && res.formattingNormalizations.length >= 2,
        JSON.stringify(res.formattingNormalizations)
      );
      assert.ok(res.bareDoiNormalizedCount >= 1);
      assert.ok(res.dedupedDoiUrlCount >= 1);
    }));

  test('bib-audit enforces retraction gate, hasQuote/hasNumber full_text escalation gate, and 5-state mathematical conservation (✅+⚠️+❌+🚫+📎 === N)', () =>
    withTmp('aps-sceneb-audit-', (cwd) => {
      const bibText = `@inproceedings{DBLP:conf/iclr/KipfW17,
  author = {Kipf, Thomas N. and Welling, Max},
  title = {Semi-Supervised Classification with Graph Convolutional Networks},
  booktitle = {ICLR},
  year = {2017},
  url = {https://openreview.net/forum?id=SJU4ayYgl}
}
@article{paywall2020closed,
  author = {Doe, Jane},
  title = {Closed Access Clinical Benchmark},
  journal = {J. Closed Med.},
  year = {2020},
  doi = {10.1000/closed.2020.1}
}
@article{partial2021scope,
  author = {Roe, Richard},
  title = {Domain-Specific Graph Pooling},
  journal = {TMLR},
  year = {2021},
  doi = {10.1000/tmlr.2021.2}
}
@article{bad2022misattr,
  author = {Lee, Ann},
  title = {Linear Complexity Transformers},
  journal = {JMLR},
  year = {2022},
  doi = {10.1000/jmlr.2022.3}
}
@article{zombie2023uncited,
  author = {Kim, Bo},
  title = {Uncited Background Survey},
  journal = {ACM Comput. Surv.},
  year = {2023},
  doi = {10.1145/9999999.0001}
}
`;
      writeRel(cwd, 'refs.bib', bibText);
      writeRel(
        cwd,
        'main.tex',
        String.raw`\documentclass{article}
\begin{document}
GCN achieves 81.5\% accuracy on Cora \cite{DBLP:conf/iclr/KipfW17}.
Prior clinical work reports "significant survival gains across all cohorts" \cite{paywall2020closed}.
Graph pooling universally improves every molecular task \cite{partial2021scope}.
Linear transformers outperform exact attention by 12.4 BLEU \cite{bad2022misattr}.
\end{document}
`
      );

      const cmap = citationMap({
        bibPath: 'refs.bib',
        texPaths: 'main.tex',
        outDir: 'work/04-literature',
        cwd,
      });
      assert.equal(cmap.ok, true);

      const writeCard = (key, body) =>
        writeRel(cwd, `work/04-literature/cards/${cardFilenameForKey(key)}`, {
          cite_key: key,
          verified_status: 'VERIFIED_PUBLISHED',
          retraction_checked: true,
          is_retracted: false,
          evidence_quotes: [{ location: 'Sec. 1', summary: 'Verified quote.' }],
          ...body,
        });

      // Case A: Retracted paper + abstract_only on hasQuote/hasNumber MUST block!
      writeCard('DBLP:conf/iclr/KipfW17', {
        evidence_depth: 'abstract_only', // VIOLATION: hasNumber (81.5%) with abstract_only & SUPPORTED!
        citation_verdicts: [{ occurrence_index: 1, verdict: 'SUPPORTED', source_excerpt: 'Abstract mentions Cora.' }],
      });
      writeCard('paywall2020closed', {
        is_retracted: true, // VIOLATION: retracted paper!
        evidence_depth: 'abstract_only',
        citation_verdicts: [{ occurrence_index: 1, verdict: 'UNVERIFIABLE', source_excerpt: '' }],
      });
      writeCard('partial2021scope', {
        evidence_depth: 'full_text',
        citation_verdicts: [{ occurrence_index: 1, verdict: 'PARTIAL', source_excerpt: 'Only evaluated on ZINC-12k.' }],
      });
      writeCard('bad2022misattr', {
        evidence_depth: 'full_text',
        citation_verdicts: [{ occurrence_index: 1, verdict: 'UNSUPPORTED', source_excerpt: 'Table 3 shows -0.8 BLEU vs exact attention.' }],
      });
      writeCard('zombie2023uncited', {
        evidence_depth: 'abstract_only',
        overall_citation_verdict: 'UNCITED',
        citation_verdicts: [],
      });

      const blockedAudit = bibAudit({
        bibPath: 'refs.bib',
        cardsDir: 'work/04-literature/cards',
        texDir: 'main.tex',
        keyPolicy: 'preserve',
        citationMapPath: 'work/04-literature/citation-map.json',
        cwd,
      });
      assert.equal(blockedAudit.ok, false);
      assert.ok(jsonIncludes(blockedAudit.retractedEntries, 'paywall2020closed'), 'retracted paper must be caught');
      assert.ok(
        jsonIncludes(blockedAudit.fullTextEscalationViolations, 'DBLP:conf/iclr/KipfW17'),
        'hasNumber with abstract_only claiming SUPPORTED must be blocked'
      );

      // Case B: Fix KipfW17 to full_text, clear retraction on paywall2020closed (kept honestly as UNVERIFIABLE 🚫),
      // and verify exact 5-state conservation: 1✅ + 1⚠️ + 1❌ + 1🚫 + 1📎 === 5!
      writeCard('DBLP:conf/iclr/KipfW17', {
        evidence_depth: 'full_text',
        citation_verdicts: [{ occurrence_index: 1, verdict: '✅支持', source_excerpt: 'Table 2: GCN achieves 81.5% on Cora.' }],
      });
      writeCard('paywall2020closed', {
        is_retracted: false,
        evidence_depth: 'abstract_only',
        citation_verdicts: [{ occurrence_index: 1, verdict: '🚫无法核查', source_excerpt: '' }],
      });

      const cleanAudit = bibAudit({
        bibPath: 'refs.bib',
        cardsDir: 'work/04-literature/cards',
        texDir: 'main.tex',
        keyPolicy: 'preserve',
        citationMapPath: 'work/04-literature/citation-map.json',
        cwd,
      });
      assert.equal(cleanAudit.ok, true, `expected clean 5-state audit, got errors: ${JSON.stringify(cleanAudit.errors)}`);
      assert.ok(cleanAudit.verdictConservation, 'missing verdictConservation');
      assert.equal(cleanAudit.verdictConservation.conservationOk, true);
      assert.equal(cleanAudit.verdictConservation.totalEntries, 5);
      assert.equal(cleanAudit.verdictConservation.sum, 5);
      assert.deepEqual(cleanAudit.verdictConservation.counts, {
        SUPPORTED: 1,
        PARTIAL: 1,
        UNSUPPORTED: 1,
        UNVERIFIABLE: 1,
        UNCITED: 1,
      });

      // Case C: Break conservation by marking a cited paper as UNCITED -> must block!
      writeCard('bad2022misattr', {
        evidence_depth: 'full_text',
        overall_citation_verdict: 'UNCITED',
        citation_verdicts: [],
      });
      const brokenConservation = bibAudit({
        bibPath: 'refs.bib',
        cardsDir: 'work/04-literature/cards',
        texDir: 'main.tex',
        keyPolicy: 'preserve',
        citationMapPath: 'work/04-literature/citation-map.json',
        cwd,
      });
      assert.equal(brokenConservation.ok, false);
      assert.equal(brokenConservation.verdictConservation?.conservationOk, false);
    }));

  test('preserve-keys keeps same-work alias keys (duplicateKeyAliases) without deleting keys, and CLI lit-lookup exit codes obey 1 / 2 contract', () =>
    withTmp('aps-alias-cli-', (cwd) => {
      const aliasBib = writeRel(
        cwd,
        'alias.bib',
        `@inproceedings{resnet_a,
  author = {He, Kaiming and Zhang, Xiangyu},
  title = {Deep Residual Learning for Image Recognition},
  booktitle = {CVPR},
  year = {2016},
  doi = {10.1109/CVPR.2016.90}
}
@inproceedings{resnet_b,
  author = {He, Kaiming and Zhang, Xiangyu},
  title = {Deep Residual Learning for Image Recognition},
  booktitle = {CVPR},
  year = {2016},
  doi = {https://doi.org/10.1109/cvpr.2016.90}
}
`
      );
      const outPath = path.join(cwd, 'alias-out.bib');
      const canon = bibCanonicalize({ bibPath: aliasBib, outPath, preserveKeys: true, preserveOrder: true, cwd });
      assert.equal(canon.ok, true);
      assert.equal(canon.entryCount, 2, '--preserve-keys must never silently delete an alias key');
      assert.ok(asArray(canon.duplicateKeyAliases).length >= 1, JSON.stringify(canon.duplicateKeyAliases));

      // CLI lit-lookup: missing query flags -> exit 2; ScienceDirect /pii/ URL -> exit 1 without guessing DOI
      assert.equal(runPaperCli(['lit-lookup', '--cwd', cwd]).status, 2);
      const piiCli = runPaperCli([
        'lit-lookup',
        '--cwd',
        cwd,
        '--doi',
        'https://www.sciencedirect.com/science/article/pii/S0893608020302501',
      ]);
      assert.equal(piiCli.status, 1, piiCli.stdout + piiCli.stderr);
      assert.equal(piiCli.json?.ok, false);
      assert.equal(piiCli.json?.resolvedDoi, null);
    }));
});

// ---------------------------------------------------------------------------
// 4. v1.1.0 Plugin, Skill & Playbook Contract Scan
// ---------------------------------------------------------------------------

describe('v1.1.0 scholarly playbook & skill upgrade contracts', () => {
  test('scholarly-sources-playbook.md and upgraded SKILL.md files satisfy v1.1.0 Flow 1 contracts with zero personal paths', () => {
    const val = validatePlugin(PLUGIN_DIR);
    assert.equal(val.ok, true, `validatePlugin failed: ${val.errors.join('; ')}`);
    assert.equal(val.warnings.length, 0, `validatePlugin warnings: ${val.warnings.join('; ')}`);

    const playbookPath = path.join(PLUGIN_DIR, 'skills', `${SLUG}-lit-researcher`, 'references', 'scholarly-sources-playbook.md');
    assert.equal(fs.existsSync(playbookPath), true, 'scholarly-sources-playbook.md must exist');
    const playbook = fs.readFileSync(playbookPath, 'utf8');
    for (const requiredTopic of [
      /abstract_inverted_index/i,
      /is_retracted/i,
      /OPENALEX_API_KEY/,
      /\/pii\//i,
      /ar5iv/i,
      /Unpaywall/i,
    ]) {
      assert.match(playbook, requiredTopic, `scholarly-sources-playbook.md missing topic ${requiredTopic}`);
    }

    const coordSkill = fs.readFileSync(path.join(PLUGIN_DIR, 'skills', SLUG, 'SKILL.md'), 'utf8');
    const litResSkill = fs.readFileSync(path.join(PLUGIN_DIR, 'skills', `${SLUG}-lit-researcher`, 'SKILL.md'), 'utf8');
    const litChkSkill = fs.readFileSync(path.join(PLUGIN_DIR, 'skills', `${SLUG}-lit-checker`, 'SKILL.md'), 'utf8');
    const draftChkSkill = fs.readFileSync(path.join(PLUGIN_DIR, 'skills', `${SLUG}-draft-checker`, 'SKILL.md'), 'utf8');
    const revChkSkill = fs.readFileSync(path.join(PLUGIN_DIR, 'skills', `${SLUG}-revision-checker`, 'SKILL.md'), 'utf8');

    assert.match(coordSkill, /citation-map/);
    assert.match(litResSkill, /scholarly-sources-playbook\.md/);
    assert.match(litChkSkill, /FINAL_verification_report\.md/);
    assert.match(draftChkSkill, /citation-map/);
    assert.match(revChkSkill, /citation-map/);

    // Verify no unguarded bare $PLUGIN_ROOT shell invocations in skill docs
    for (const [name, content] of Object.entries({ playbook, coordSkill, litResSkill, litChkSkill, draftChkSkill, revChkSkill })) {
      assert.doesNotMatch(content, /\$PLUGIN_ROOT\b/, `${name} contains bare $PLUGIN_ROOT`);
    }

    // Verify README & ARCHITECTURE document the new v1.1.0 subcommands
    const readme = fs.readFileSync(path.join(REPO_ROOT, 'README.md'), 'utf8');
    const arch = fs.readFileSync(path.join(REPO_ROOT, 'ARCHITECTURE.md'), 'utf8');
    for (const sub of ['citation-map', 'lit-lookup']) {
      assert.ok(readme.includes(sub), `README.md missing ${sub}`);
      assert.ok(arch.includes(sub), `ARCHITECTURE.md missing ${sub}`);
    }
  });
});

// ---------------------------------------------------------------------------
// 5. CSO & Staff Review Round-1 Regressions (#105)
// ---------------------------------------------------------------------------

describe('CSO & Staff Review Round-1 regressions (#105)', () => {
  test('[CSO-HIGH] CLI citation-map and bib-audit WITHOUT --cwd block \\input{../outside_secret} with exit code 2', () =>
    withTmp('aps-cso-nocwd-trav-', (root) => {
      const proj = path.join(root, 'paper-proj');
      fs.mkdirSync(proj, { recursive: true });
      writeRel(root, 'outside_secret.tex', 'TOP_SECRET_LEAK \\cite{vaswani2017attention}\n');
      writeRel(
        proj,
        'refs.bib',
        `@inproceedings{vaswani2017attention,
  author = {Vaswani, Ashish},
  title = {Attention Is All You Need},
  booktitle = {NeurIPS},
  year = {2017}
}\n`
      );
      writeRel(proj, 'main.tex', '\\documentclass{article}\n\\input{../outside_secret}\n');

      const rMap = runPaperCli(['citation-map', '--bib', 'refs.bib', '--tex', 'main.tex'], { cwd: proj });
      assert.equal(rMap.status, 2, `expected exit 2 without --cwd, got ${rMap.status}: ${rMap.stdout} ${rMap.stderr}`);
      assert.doesNotMatch(rMap.stdout + rMap.stderr, /TOP_SECRET_LEAK/);

      const rAudit = runPaperCli(['bib-audit', '--bib', 'refs.bib', '--tex-dir', 'main.tex'], { cwd: proj });
      assert.equal(rAudit.status, 2, `expected bib-audit exit 2 without --cwd, got ${rAudit.status}: ${rAudit.stdout} ${rAudit.stderr}`);
      assert.doesNotMatch(rAudit.stdout + rAudit.stderr, /TOP_SECRET_LEAK/);
    }));

  test('[CSO-MED] IPv6 SSRF global-unicast allowlist rejects IPv4-compatible, NAT64, 6to4, Teredo, multicast, documentation and zone-index literals', async () => {
    for (const ipv6Ssrf of [
      'http://[::127.0.0.1]/',
      'http://[::ffff:127.0.0.1]/',
      'http://[64:ff9b::169.254.169.254]/',
      'http://[2002:7f00:1::1]/',
      'http://[2001:db8::1]/',
      'http://[2001:0::1]/',
      'http://[ff02::1]/',
      'http://[100::1]/',
      'http://[fe80::1%25eth0]/',
    ]) {
      assert.equal(sanitizeExternalUrl(ipv6Ssrf), null, `IPv6 SSRF target "${ipv6Ssrf}" must return null`);
    }

    // Verify 302 redirect to NAT64 metadata IP is never followed by litLookup
    const hitHosts = [];
    const mockRedirectFetch = async (urlStr) => {
      const u = new URL(String(urlStr));
      hitHosts.push(u.hostname);
      if (u.hostname === 'doi.org') {
        return new Response('', {
          status: 302,
          headers: { location: 'http://[64:ff9b::169.254.169.254]/latest/meta-data/' },
        });
      }
      return new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } });
    };
    await litLookup({ doi: '10.1145/3442188.3445922', fetchImpl: mockRedirectFetch, timeoutMs: 3000 });
    assert.equal(
      hitHosts.some((h) => h.includes('64:ff9b') || h.includes('a9fe')),
      false,
      `NAT64 redirect target must never be requested: ${JSON.stringify(hitHosts)}`
    );
  });

  test('[CSO-MED] O(N) linear regex & trailing-closer trimming: 45KB space-padded strings + 20K closers finish in < 100ms', () => {
    const pad45k = ' '.repeat(45000);
    const advBib = `@article{adv_space,\n  author = {Doe, Jane${pad45k}!},\n  title = {Linear Scan${pad45k}!},\n  journal = {JMLR},\n  year = {2024}\n}\n`;
    const advAuthorQuery = `Doe, Jane${pad45k}!`;
    const advDoiClosers = `https://doi.org/10.1000/abc${')'.repeat(20000)}`;

    // Warm up V8 bytecode + RegExp compilation on small representative inputs so parallel test-runner CPU contention doesn't measure cold JIT
    const warmPad = ' '.repeat(512);
    for (let i = 0; i < 6; i++) {
      const wp = parseBibtex(`@article{w,\n  author = {Doe, Jane${warmPad}!},\n  title = {Warm\n  Scan},\n  journal = {JMLR},\n  year = {2024}\n}`);
      inferBibStyle(wp.entries, `@article{w, author={Doe, Jane${warmPad}!}, title={Warm}, journal={JMLR}, year={2024}}`);
      scoreBibliographicMatch({ title: `Warm${warmPad}Scan`, author: `Doe, Jane${warmPad}!`, year: 2024 }, { title: 'Warm Scan', author: 'Doe, Jane', year: 2024 });
      stripBareDoi(`https://doi.org/10.1000/warmup${')'.repeat(128)}`);
    }

    const yieldCpuBuf = new Int32Array(new SharedArrayBuffer(4));
    let parsed;
    let style;
    let match;
    let bare;
    let elapsedMs = Infinity;
    for (let attempt = 0; attempt < 8 && elapsedMs >= 100; attempt++) {
      if (attempt > 0) Atomics.wait(yieldCpuBuf, 0, 0, 200);
      const t0 = process.hrtime.bigint();
      parsed = parseBibtex(advBib);
      style = inferBibStyle(parsed.entries, advBib);
      match = scoreBibliographicMatch(
        { title: `Linear${pad45k}Scan`, author: advAuthorQuery, year: 2024 },
        { title: 'Linear Scan', author: advAuthorQuery, year: 2024 }
      );
      bare = stripBareDoi(advDoiClosers);
      elapsedMs = Math.min(elapsedMs, Number(process.hrtime.bigint() - t0) / 1e6);
    }

    assert.equal(parsed.entries.length, 1);
    assert.equal(typeof style.indent, 'string');
    assert.equal(typeof match.score, 'number');
    assert.equal(bare, '10.1000/abc');
    assert.ok(elapsedMs < 100, `Expected linear < 100ms on 45KB space-padded + 20K closer payloads, took ${elapsedMs.toFixed(2)}ms`);
  });

  test('[REVIEW-FUNC-01] --upgrade-preprints suggest still reconciles published metadata (authors/title) for non-preprint formal cards carrying raw_bibtex', () =>
    withTmp('aps-suggest-formal-reconcile-', (cwd) => {
      const bibPath = writeRel(
        cwd,
        'refs.bib',
        `@inproceedings{kipf2017gcn,
  author = {Kipf, Thomas N.},
  title = {Incomplete Title for GCN},
  booktitle = {ICLR},
  year = {2017}
}
`
      );
      writeRel(cwd, `cards/${cardFilenameForKey('kipf2017gcn')}`, {
        cite_key: 'kipf2017gcn',
        verified_status: 'VERIFIED_PUBLISHED',
        evidence_depth: 'full_text',
        retraction_checked: true,
        is_retracted: false,
        raw_bibtex: `@inproceedings{kipf2017gcn,
  author = {Kipf, Thomas N.},
  title = {Incomplete Title for GCN},
  booktitle = {ICLR},
  year = {2017}
}`,
        metadata: {
          entry_type: 'inproceedings',
          title: 'Semi-Supervised Classification with Graph Convolutional Networks',
          authors: ['Kipf, Thomas N.', 'Welling, Max'],
          venue: 'International Conference on Learning Representations',
          year: 2017,
        },
        evidence_quotes: [{ location: 'Sec. 1', summary: 'GCN layer.' }],
      });

      const res = bibCanonicalize({
        bibPath: 'refs.bib',
        cardsDir: 'cards',
        inPlace: true,
        preserveKeys: true,
        preserveOrder: true,
        upgradePreprints: 'suggest',
        cwd,
      });
      assert.equal(res.ok, true, JSON.stringify(res.errors));
      const updated = parseBibtex(fs.readFileSync(bibPath, 'utf8')).entries[0];
      assert.equal(updated.type, 'inproceedings');
      assert.match(updated.fields.get('author'), /Welling,\s*Max|Max Welling/, 'formal card metadata.authors must reconcile even in suggest mode');
      assert.match(updated.fields.get('title'), /Semi-Supervised Classification/, 'formal card metadata.title must reconcile even in suggest mode');
      assert.ok(asArray(res.substantiveFixes).length >= 1, JSON.stringify(res.substantiveFixes));
    }));
});
