# Staff Code Review (9 Specialists) & CSO Security Audit Report — `accept-paper-swarm` v1.1.0

- **Repository**: `antigravity-accept-paper-swarm` (`plugin.json` / `package.json` `v1.1.0`)
- **Reviewer & CSO**: `@reviewer-cso-2` (Staff Code Reviewer + Chief Security Officer; builds upon v1.0.0 audit by `@reviewer-cso`)
- **Base Commit (`HEAD`)**: `4114b97cbc27e66b959625050e71f29afcc31886`
- **Final Audited Snapshot Hash (`v1.1.0` Round 2)**: `161290ff4017e55b998560747c5d0e0ce5fa6b25449c1276b950f85bc0b53376` (`58` captured source entries: `57` sanitized execution inputs + `1` policy exclusion)
- **Local QA Matrix Gate**: `GATE_STATUS: PASS (local) — local=60/60 PASS (cli://accept-paper-swarm-v1.1-local)` (`total=60, pass=60, fail=0, blocked=0, untested=0`, Health Score `100/100`)
- **Plugin Spec Validator**: `npm run validate` — **PASS** (`0 errors, 0 warnings`)
- **Automated Unit & Integration Suite**: `npm test` — **174 / 174 PASS** (`33 suites`, `7 test files`, `0 fail`, `0 skipped`)
- **Pre-Landing Review Verdict**: `Pre-Landing Review: 0 issues (0 critical, 0 informational)` *(converged after 1 review-fix-QA cycle: 3 CSO security/ReDoS defects + 1 suggest-mode reconciliation defect identified in `#105`, remediated in `#107`/`#109`, re-verified from invalidated QA cases in `#110` & Round 2)*
- **Gate Integrity (`gstack gate-diff HEAD`)**: `Gate edits: 14 inspected (2 tagged: RH-16:2; 0 deleted/weakened assertions)`
- **CSO V3 Security Audit Runs (`v1.1.0`)**:
  - **Round 1 Static Audit**: `1796073688514-404840205a9f1c42` (`snapshotHash: afed279260984b26d9e86bbec124e2c9699075780c310c993a6c5a984ad7d2fc`, `finished`, **3 supported findings** reported & bounced in `#105`)
  - **Current-Source Rechecks**: `1796076089829-5585cb649a723c90` (`72fd1daa9b363306eedce3e22bb79239`), `1796076091833-a14bd9072fcadc5f` (`0955e0e2e1a12fadccf00dda1b3c6fc5`), `1796076093765-2a6c1d0cac5f965c` (`88811189c55fbcab75cbde0cc27835ed`) — boundary remediations verified in fresh source (`outcome: unknown` per CSO V3 partial-snapshot rule solely because 3 removed v0.2.0 placeholder skill files are uncommitted git deletions prior to final commit)
  - **Round 2 Post-Fix Full Static Audit**: `1796076095860-12791067d18971cf` (`snapshotHash: 161290ff4017e55b998560747c5d0e0ce5fa6b25449c1276b950f85bc0b53376`, `finished`, **0 supported findings, 0 hypotheses** — *“No supported findings in the assessed scope.”*)
- **PR Quality Score**: **10.0 / 10** *(Round 1 pre-fix score: `6.0 / 10`; Round 2 post-fix score: `10.0 / 10`)*

---

## Part I — Pre-Landing Review & 9-Specialist Synthesis (`gstack-review`)

### 1. Diff Scope & Review Dispatch Summary

Independent execution of `gstack diff-scope HEAD`, `gstack gate-diff HEAD`, `gstack slop-diff HEAD`, and `gstack banned-terms check --base HEAD` established the candidate scope:

| Signal | Value | Dispatch Outcome |
| :--- | :---: | :--- |
| `SCOPE_BACKEND` | `true` | Active — Node.js ESM hooks (`pre-tool-write.mjs`, `stop-gate.mjs`, `lib-swarm-scope.mjs`), 8-subcommand deterministic CLI (`paper-tools-cli.mjs`), `swarm-lock-cli.mjs`, `scripts/*.mjs` |
| `SCOPE_TESTS` | `true` | Active — 7 test files (`174` tests across `33` suites) + shared fixture harness (`tests/helpers/swarm-fixtures.mjs`) |
| `SCOPE_CONFIG` | `true` | Active — `plugin/plugin.json` (`v1.1.0`), `plugin/hooks.json`, `plugin/rules/AGENTS.md`, `package.json` (`v1.1.0`), `install.*`, `uninstall.*` |
| `SCOPE_DOCS` | `true` | Active — `README.md`, `ARCHITECTURE.md`, 18 `SKILL.md` files, 3 reference playbooks (incl. `scholarly-sources-playbook.md`), specs & QA reports |
| `SCOPE_FRONTEND` | `false` | Scope N/A for browser DOM/CSS; evaluated CLI ergonomics, Markdown audit readability & HITL UX instead |
| `SCOPE_MIGRATIONS` | `false` | Scope N/A for SQL migrations; evaluated v1.0 $\rightarrow$ v1.1 card/state backward compatibility & `.bib.bak` safety instead |
| `SCOPE_API` | `false` | Scope N/A for HTTP server endpoints; evaluated outbound scholarly API waterfall (`lit-lookup`), CLI flag/JSON stdout/exit-code & ESM contracts |
| `SCOPE_AUTH` | `false` | Evaluated `OPENALEX_API_KEY` origin isolation, 5 Hard Kernel Invariants & birth-anchored worker confinement under Security & Red Team |
| `BANNED_TERMS` | `none` | Clean |

### 2. v1.1.0 Round 1 Findings & Round 2 Closure Ledger (`#105` $\rightarrow$ `#107`/`#109`/`#110`)

All 4 defects uncovered during `v1.1.0` Round 1 review and CSO security audit were bounced to `@be-dev-5` (`#105` $\rightarrow$ `#107`), covered with dedicated regression tests by `@be-dev-7` (`#109`), re-verified from invalidated matrix cases by `@qa-tester-2` (`#110`), and independently re-tested by `@reviewer-cso-2`:

| ID | Round 1 Severity | Location | Defect Summary | Round 2 Fix & Independent Verification |
| :--- | :---: | :--- | :--- | :--- |
| **REV-110-01** / CSO `72fd1daa9b363306eedce3e22bb79239` | **CRITICAL** (CSO High) | `plugin/hooks/paper-tools-cli.mjs:2182-2246, 4549` | **Recursive `\input/\include/\subfile` Workspace Escape When `--cwd` Is Omitted**: `runCli` left `cwd` as `undefined` when optional `--cwd` was omitted (documented default `process.cwd()`), causing `resolveInsideWorkspace(..., cwd, '\\input')` (`if (cwd && ...)`) to skip boundary checks and read `../outside_secret.tex` with exit code `0`. | **RESOLVED**: `collectManuscriptFiles` unconditionally derives a non-null `boundaryRoot` (`cwd ? path.resolve(cwd) : isInside(process.cwd(), abs) ? process.cwd() : rootTexDir/abs`) for both file and directory `--tex` inputs, validates all recursive includes against `boundaryRoot` (exit `2` on `../outside_secret`), and normalizes `visitedRealPaths` via `.toLowerCase()` on `win32`. Verified in `bib-verification-flow.test.mjs:846`, `TC-055`, and independent CLI PoC. |
| **REV-110-02** / CSO `0955e0e2e1a12fadccf00dda1b3c6fc5` | **CRITICAL** (CSO Medium) | `plugin/hooks/paper-tools-cli.mjs:2800-2875` | **`lit-lookup` IPv6 SSRF Blocklist Bypass**: WHATWG `new URL()` canonicalized `http://[::127.0.0.1]/` to `[::7f00:1]` and NAT64 `http://[64:ff9b::169.254.169.254]/` to `[64:ff9b::a9fe:a9fe]`, bypassing prefix checks and allowing `302` redirects from `doi.org` to loopback/NAT64/6to4/multicast targets. | **RESOLVED**: `isBlockedPrivateOrLoopbackHost` & `sanitizeExternalUrl` (`node:net` `isIP`) reject `%`/`%25` zone indices and enforce a strict **Global Public Unicast `2000::/3` allowlist** (`!/^[23][0-9a-f]{3}:/i`), plus explicit blocks on `2001:db8::/32`, `2001::/32` Teredo, `2002::/16` 6to4, and benchmarking/ORCHID ranges. Verified across 20 IPv6 SSRF vectors + mocked `302` NAT64 redirect (`bib-verification-flow.test.mjs:872`, `TC-056`). |
| **REV-110-03** / CSO `88811189c55fbcab75cbde0cc27835ed` | **CRITICAL** (CSO Medium) | `plugin/hooks/paper-tools-cli.mjs:465, 658, 820-860, 1301, 1396, 1896, 2899` | **Quadratic $O(N^2)$ ReDoS & Bracket-Trimming Stalls**: Unanchored leading `\s*` in `/\s*\n\s*/g` (`parseBibtex`) and four `/\s*;\s*/g` sites (`inferBibStyle`, `normalizeStrictFieldValue`, `bibCanonicalize`, `extractCandidateFirstAuthorSurname`) stalled `1.48–3.61 s` on 45 KB space-padded strings; `trimUnbalancedTrailingClosers` re-scanned strings in $O(N^2)$. | **RESOLVED**: Added negative lookbehind `(?<!\s)` to all 5 regex sites, rewrote `trimUnbalancedTrailingClosers` to single-pass $O(N)$ pre-counting with $O(1)$ tail decrements, and made `topLevelSplit` slice-based. Combined 45 KB whitespace + 20 K closer benchmark dropped from `> 7,300 ms` to **`15–72 ms`** (`< 100 ms` assertion in `bib-verification-flow.test.mjs:908`). |
| **REV-110-04** (`REVIEW-FUNC-01`) | High (Functional) | `plugin/hooks/paper-tools-cli.mjs:1138-1149, 1601` | **Skipped Metadata Reconciliation for Formal Cards in `--upgrade-preprints suggest` Mode**: `upgradeFromMetadata` returned `false` on `upgradePreprints === 'suggest'` even when `!entryIsPreprint`, skipping published author/title reconciliation on formal `@article`/`@inproceedings` cards carrying `raw_bibtex`. | **RESOLVED**: `upgradeFromMetadata` defers only actual preprints (`if (entryIsPreprint && upgradePreprints === 'suggest') return false;`) and `bibCanonicalize` reconciles whenever `upgradePreprints === 'auto' || !wasCardPreprint`, logging author/title corrections to `substantiveFixes[]` (`bib-verification-flow.test.mjs:940`, `TC-045`). |

*(Historical `v1.0.0` Round 1 closures `REV-001`..`REV-005` — worker birth-identity locking, `manuscriptLint` linear regexes, `nullDict` prototype safety, stringified `PreToolUse` args, and atomic `.tmp` `finally` cleanup — remain 100% intact and regression-tested.)*

### 3. 9-Specialist Detailed Assessment (`10.0 / 10`)

#### Specialist 1 — Testing (`testing.md`)
- **Verdict**: **10/10 — Zero gaps**
- **Evidence**:
  - **174 / 174 automated tests PASS** across 33 suites in 7 test files (`bib-verification-flow.test.mjs`, `collaboration-and-state.test.mjs`, `ownership-and-stop-gate.test.mjs`, `paper-tools-cli.test.mjs`, `pre-tool-write.test.mjs`, `swarm-lock-cli.test.mjs`, `template-plugin.test.mjs`) plus **60 / 60 sealed local QA cases PASS** (`docs/qa/local-qa-report.md`).
  - Covers every `v1.1.0` Flow 1 capability and edge case: 3 historical CLI bug fixes (`upgradeFromMetadata` author order, 5-class preprint detection + `10.48550` anti-pollution, Windows ADS-safe `cardFilenameForKey`), recursive `citation-map`, `0.6` dominant style inference, SICI/Lancet balanced-paren bare DOIs, mocked `lit-lookup` HTTP waterfall + `429` retry + `/pii/` refusal, 5-state mathematical conservation (`SUPPORTED + PARTIAL + UNSUPPORTED + UNVERIFIABLE + UNCITED === N`), and all 4 Round 1 CSO/Review regressions.

#### Specialist 2 — Maintainability (`maintainability.md`)
- **Verdict**: **10/10 — Cohesive modular design**
- **Evidence**:
  - Clean separation between deterministic local CLI primitives (`paper-tools-cli.mjs`), zero-trust hook enforcement (`lib-swarm-scope.mjs`, `pre-tool-write.mjs`, `stop-gate.mjs`), progressive-disclosure scholarly guidance (`scholarly-sources-playbook.md`), and template scaffolding (`scripts/scaffold.mjs` recursively rewrites nested skill `references/`).
  - Dual ledgers (`substantiveFixes` vs `formattingNormalizations`) and explicit `preprintUpgradeSuggestions[]` / `duplicateKeyAliases[]` make standalone `.bib` curation auditable without entangled heuristics.

#### Specialist 3 — Security (`security.md`)
- **Verdict**: **10/10 — Zero open findings**
- **Evidence**:
  - **Workspace & Recursive Include Containment**: `resolveInsideWorkspace` (`realpathSync.native` + `hasWindowsAdsStream`) combined with unconditional `boundaryRoot` in `collectManuscriptFiles` and `visitedRealPaths` (`win32` case-normalized, `MAX_INCLUDE_DEPTH = 16`) blocks traversal, symlink escapes, NTFS ADS streams, and include cycles regardless of whether `--cwd` is passed.
  - **SSRF & `OPENALEX_API_KEY` Isolation**: `safeScholarFetch` follows redirects manually (`redirect: 'manual'`, max 4 hops), validates every target via `sanitizeExternalUrl` (`https:/http:` only, no URL credentials, no `%` zone IDs, RFC1918/loopback/link-local/CGNAT/integer IPv4 blocked, IPv6 locked to global public unicast `2000::/3` minus `2001:db8::/32`, Teredo `2001::/32`, and 6to4 `2002::/16`), attaches `api_key` **exclusively** when `u.hostname === 'api.openalex.org'`, and scrubs secrets in `scrubApiSecrets`.
  - **Safe Card Filenames & Backups**: `cardFilenameForKey` rejects empty/NUL keys, escapes Windows reserved device names (`CON`, `NUL`, `COM1`, `LPT1`) and `FORBIDDEN_OBJECT_KEYS`, replaces non-`[A-Za-z0-9._-]` characters (`:` / `/` in `DBLP:conf/...`), and appends a 10-hex SHA-256 suffix; `--backup` writes `${bibAbs}.bak` strictly inside workspace bounds via `atomicWriteFile`.
  - **Read-Only Manuscript & Root `.bib` Guarantee**: Symmetric Hard Kernel Invariants keep user `.tex`/`.md` and root `.bib`/`.bib.bak` 100% read-only for all spawned workers (`TC-057`).

#### Specialist 4 — Performance (`performance.md`)
- **Verdict**: **10/10 — Sub-millisecond hooks & strictly linear $O(N)$ parsers**
- **Evidence**:
  - Foreign-swarm / ordinary-chat `PreToolUse` fast path averages **`0.698 ms`** (`< 5 ms` budget).
  - All BibTeX, LaTeX citation (`scanTexCitationsLinear`), sentence boundary (`splitIntoSentencesWithOffsets`), numeric-claim (`detectHasNumber`), semicolon-author, and bracket-trimming routines execute in $O(N)$ time (`28–72 ms` on 45 KB whitespace + 20 K closer stress; `344 ms` on 60 KB `citation-map` stress).
  - Balanced LPT shard planner (`buildBalancedShards`) distributes full-text escalation and preprint workloads evenly across `lit-researcher-1..k`.

#### Specialist 5 — Data Migration & Backward Compatibility (`data-migration.md`)
- **Verdict**: **10/10 — Non-breaking v1.0 $\rightarrow$ v1.1 schema evolution**
- **Evidence**:
  - Legacy `v1.0.0` literature cards (missing `retraction_checked` or `citation_verdicts`) continue to pass greenfield `bib-audit` with non-blocking warnings unless `--require-retraction-check` or `--citation-map` is explicitly enabled (`TC-054`).
  - `bib-canonicalize --preserve-keys --preserve-order` never deletes duplicate-work alias keys (`duplicateKeyAliases[]`) and creates atomic byte-identical `.bib.bak` backups when `--backup` is requested.

#### Specialist 6 — API & CLI Contract (`api-contract.md`)
- **Verdict**: **10/10 — Deterministic CLI + ESM contracts**
- **Evidence**:
  - All 8 `paper-tools-cli.mjs` subcommands (`init-workspace`, `bib-canonicalize`, `bib-audit`, `citation-map`, `lit-lookup`, `template-probe`, `log-audit`, `manuscript-lint`) expose clean ESM functions and obey exit codes `0` (ok), `1` (domain audit failure / unresolved lookup), and `2` (usage / boundary / ADS violation).
  - `lit-lookup` refuses opaque publisher PII URLs (`/pii/...`) and ambiguous multi-candidate title matches (`resolvedDoi: null`, exit `1`) rather than hallucinating DOIs.

#### Specialist 7 — Design & Author HITL UX (`design-checklist.md`)
- **Verdict**: **Scope N/A (Frontend UI) / 10/10 (Audit Readability & HITL UX)**
- **Evidence**:
  - Dual JSON + human-readable Markdown outputs (`00_entry_index.md`, `00_citation_map.md`, `FINAL_verification_report.md`) surface 5-state icons (`✅`, `⚠️`, `❌`, `🚫`, `📎`), separate `substantiveFixes` from `formattingNormalizations`, and present ready-to-copy `suggestedBibtex` blocks for preprint upgrades without silently rewriting author intent.

#### Specialist 8 — Simplification (`simplification.md`)
- **Verdict**: **10/10 — Zero external dependencies**
- **Evidence**:
  - Entire v1.1.0 scholarly waterfall (`fetch` + `AbortSignal.timeout`), BibTeX style inference, LaTeX include graph scanner, and 5-state conservation auditor are implemented using pure Node.js $\ge 20$ built-ins (`package.json` `dependencies: 0`, `devDependencies: 0`).

#### Specialist 9 — State Machines & Multi-Agent Protocol (`state-machines.md`)
- **Verdict**: **10/10 — Deadlock-free Scene A & Scene B choreography**
- **Evidence**:
  - `stop-gate.mjs` cleanly supports both Scene A (`work/04-literature/audit/bib-audit-report.md`) and Scene B standalone Flow 1 (`work/04-literature/FINAL_verification_report.md` + `audit/bib-audit.json`) for `@lit-checker`, as well as bounded `[query]` turns (`hop_ttl <= 2`, 3-Strike breaker) for `@draft-checker` and `@revision-checker`.

### 4. Gate Integrity & In-Host Adversarial Review Pass

- **Gate Integrity (`gstack gate-diff HEAD`)**: `listed=21 eligible=14 inspected=14 unread=0 tagged={RH-16:2}` (`0` weakened or deleted assertions; test count grew from `13` template baseline $\rightarrow$ `155` in v1.0.0 $\rightarrow$ `174` in v1.1.0).
- **Adversarial Pass (`adversarial-review` passport logged)**: Executed second-order bypass probes against the Round 2 code:
  1. Directory-mode `citation-map --bib refs.bib --tex .` without `--cwd` containing `\input{../outside_secret}` $\rightarrow$ `boundaryRoot` locked to `process.cwd()`, exited `2` with zero leakage.
  2. Dangling non-existent `\input{../../nonexistent_probe}` without `--cwd` $\rightarrow$ caught at line `2225` (`resolveInsideWorkspace(..., boundaryRoot, '\\input')`) and exited `2` instead of leaking existence via "not found" vs "cycle" warnings.
  3. IPv6 zone-index URL encoding `http://[2606:4700:4700::1111%25eth0]/` on otherwise valid public unicast prefix $\rightarrow$ rejected at `sanitizeExternalUrl` (`:2859`) and `isBlockedPrivateOrLoopbackHost` (`:2802`), returning `null`.
  4. Public unicast IPv6 `https://[2606:4700:4700::1111]/paper.pdf?api_key=SECRET&x=1` $\rightarrow$ allowed with `api_key` stripped (`https://[2606:4700:4700::1111]/paper.pdf?x=1`).

---

## Part II — Chief Security Officer (CSO) Audit Report (`gstack-cso`)

### 1. Audit Completeness, Scope & Provenance

- **Completion Status**: **partial** *(helper-computed `snapshot-inputs: partial` solely because 3 legacy v0.2.0 placeholder skill files — `plugin/skills/accept-paper-swarm-{planner,producer,verifier}/SKILL.md` — are uncommitted git deletions from `4114b97c` in the pre-commit working tree and were assessed via retained Git history, plus 1 helper-policy exclusion of `plugin/rules/AGENTS.md`; **0 unread in-scope files** across all 58 captured source entries and **12 / 12 assessable security domains completed**)*
- **Final Outcome**: **No supported findings in the assessed scope.** (`findings: 0`, `hypotheses: 0`)
- **v1.1.0 Helper Run Lineage**:
  1. `1796073688514-404840205a9f1c42` — Round 1 full static audit (`snapshotHash: afed279260984b26d9e86bbec124e2c9699075780c310c993a6c5a984ad7d2fc`, **3 supported findings** identified & bounced)
  2. `1796076089829-5585cb649a723c90`, `1796076091833-a14bd9072fcadc5f`, `1796076093765-2a6c1d0cac5f965c` — Current-source `recheck` runs linked to all 3 Round 1 stable finding IDs (remediations verified in fresh source)
  3. `1796076095860-12791067d18971cf` — Round 2 post-fix full static audit (`snapshotHash: 161290ff4017e55b998560747c5d0e0ce5fa6b25449c1276b950f85bc0b53376`, **0 supported findings, 0 hypotheses**, `status: finished`)

### 2. SECURITY FINDINGS — v1.1.0 Round 1 Discovery to Round 2 Closure Table

| Stable Finding ID | Severity | Confidence & Rationale | Evidence State | Location | Round 1 Impact & Attacker Scenario | Round 2 Remediation & Verification |
| :--- | :---: | :--- | :---: | :--- | :--- | :--- |
| `72fd1daa9b363306eedce3e22bb79239` | **HIGH** | **High** (CLI call-chain trace + live reproduction; sequential challenge) | Supported (R1) $\rightarrow$ **Remediated (R2)** | `plugin/hooks/paper-tools-cli.mjs:2182-2246` (`collectManuscriptFiles`) | Omitting optional `--cwd` on `citation-map` or `bib-audit` left `cwd = undefined`, allowing `\input{../outside_secret}` in an untrusted `.tex` manuscript to read files outside `process.cwd()` with exit code `0` and expose paths/sentences in `citation-map.json`. | Derived unconditional non-null `boundaryRoot` per top-level spec (`process.cwd()` when inside CWD, else `rootTexDir`/`abs`), passed `boundaryRoot` to all recursive include checks, and normalized `visitedRealPaths` on `win32`. |
| `0955e0e2e1a12fadccf00dda1b3c6fc5` | **MEDIUM** | **High** (WHATWG `URL` canonicalization proof + `302` redirect trace; sequential challenge) | Supported (R1) $\rightarrow$ **Remediated (R2)** | `plugin/hooks/paper-tools-cli.mjs:2800-2848` (`isBlockedPrivateOrLoopbackHost`) | `doi.org` `302` redirect or input URL targeting `[::127.0.0.1]` (`[::7f00:1]`), NAT64 `[64:ff9b::169.254.169.254]` (`[64:ff9b::a9fe:a9fe]`), 6to4 `2002::/16`, or multicast `ff02::1` bypassed IPv6 prefix checks in `sanitizeExternalUrl` / `safeScholarFetch`. | Replaced partial IPv6 blocklist with `node:net` `isIP` + strict global public unicast `2000::/3` allowlist (`!/^[23][0-9a-f]{3}:/i`), explicit `2001:db8::/32`, `2001::/32` Teredo, and `2002::/16` 6to4 blocks, and `%` zone-ID rejection. |
| `88811189c55fbcab75cbde0cc27835ed` | **MEDIUM** | **High** (V8 timing PoC `1.48–3.61 s` on 45 KB strings; sequential challenge) | Supported (R1) $\rightarrow$ **Remediated (R2)** | `plugin/hooks/paper-tools-cli.mjs:465, 820, 1301, 1396, 1896, 2899` | Untrusted `.bib` / metadata strings with 45 KB whitespace runs or 20 K trailing closers stalled the synchronous Node CLI event loop for multiple seconds per entry via unanchored `\s*` backtracking and $O(N^2)$ `countChar` rescanning. | Anchored all 5 regex sites with `(?<!\s)` negative lookbehind and rewrote `trimUnbalancedTrailingClosers` to single-pass $O(N)$ bracket counting (`15–72 ms` total on 45 KB + 20 K adversarial suite). |

*Hypotheses (unconfirmed)*: **None (0).**

### 3. Coverage Matrix Across All 14 CSO Domains (`Run 1796076095860-12791067d18971cf`)

| Domain | Scope | Status | Method & Key Evidence |
| :--- | :---: | :---: | :--- |
| `snapshot-inputs` | `default` | `partial` (helper) | 57 sanitized execution inputs captured; **0 unread in-scope inputs**; 1 helper exclusion (`plugin/rules/AGENTS.md`); 3 tracked v0.2.0 deletions assessed via retained Git history. |
| `history-inputs` | `default` | `assessed` (helper) | Bounded helper-retained Git history captured from `4114b97cbc27e66b959625050e71f29afcc31886` (zero historical secrets). |
| `application-model` | `default` | `assessed` | Mapped Coordinator + 17 specialist roles, PreToolUse/Stop hooks, 8-subcommand `paper-tools-cli.mjs`, and workspace/SSRF/credential boundaries. |
| `attack-surface` | `default` | `assessed` | Audited hook stdin parsers, all 8 CLI subcommands, recursive LaTeX includes, outbound `safeScholarFetch` redirects, and `probeBinaries`. |
| `secrets` | `default` | `assessed` | Helper `sensitiveEvidence` + regex search across snapshot & Git history: **0 live secrets**; `OPENALEX_API_KEY` attached strictly to `api.openalex.org` and scrubbed by `scrubApiSecrets` & `sanitizeExternalUrl`. |
| `dependencies` | `default` | `assessed` | `package.json` declares **0 `dependencies` and 0 `devDependencies`**; runtime imports use Node $\ge 20$ `node:*` built-ins exclusively. |
| `ci-cd` | `default` | `assessed` | `.github/workflows/ci.yml` (`push`/`pull_request`, `actions/checkout@v4`, `actions/setup-node@v4`, zero untrusted event interpolation). |
| `infrastructure` | `default` | `not_applicable` | Local Antigravity IDE plugin repository with zero containers, IaC, cloud IAM, or listening network ports. |
| `integrations` | `default` | `assessed` | Audited `lit-lookup` waterfall (`CrossRef`, `OpenAlex`, `doi.org`, `Unpaywall`, `arXiv`): `https:/http:` allowlist, IPv4 + `2000::/3` IPv6 SSRF guard, manual redirect validation, `AbortSignal.timeout`, and zero paid `content.openalex.org` calls. |
| `llm-agentic-mcp` | `default` | `assessed` | Assessed against **OWASP LLM Top 10 2026** (`56857`), **OWASP Agentic Top 10 2026** (`52117`, v2026), and **MCP security guidance `2026-07-28`**: birth-identity role locking, 5 symmetric Hard Kernel Invariants, anti-impersonation Stop-gate, and `source_excerpt` anti-hallucination verification. |
| `skill-supply-chain` | `default` | `assessed` | Inspected all 18 `SKILL.md` files, `scholarly-sources-playbook.md`, `brief-templates.md`, `collaboration-playbooks.md`, `hooks.json`, `plugin.json`, and `install.*`/`uninstall.*`: zero remote script execution or personal paths. |
| `owasp-2025` | `default` | `assessed` | Mapped `A01`–`A10` (**OWASP Top 10:2025**) + **ASVS `v5.0.0`**: `1.2.5` (`spawnSync` `shell:false`), `1.3.6` (IPv4 + `2000::/3` IPv6 SSRF allowlist), `2.4.1` ($O(N)$ lookbehind regexes & bracket trimming), `5.3.2` (`boundaryRoot` + `realpathSync.native` + NTFS ADS block), `8.2.2` (worker invariants), `16.5.3` (`nullDict` & fail-closed guards). |
| `stride` | `default` | `assessed` | Verified Spoofing, Tampering (`.bib.bak` & `atomicWriteFile`), Repudiation (`FINAL_verification_report.md` & `bib-audit.json`), Info Disclosure (`boundaryRoot` & `scrubApiSecrets`), DoS ($O(N)$ parsers & `MAX_INCLUDE_DEPTH = 16`), and Elevation of Privilege. |
| `data-classification` | `default` | `assessed` | Standalone Flow 1 keeps user manuscripts and root `.bib` read-only for workers; `OPENALEX_API_KEY` never leaves `api.openalex.org`; `plugin/` contains zero personal user paths. |

### 4. Scanner & Control Hygiene Disclosure

- Containerized scanners (`Gitleaks`, `OSV-Scanner`, `Semgrep`, `zizmor`, `Trivy`, `Schemathesis`) were unavailable on native Windows Docker transport in this offline environment; equivalent manual static verification was completed across all 57 captured execution inputs, zero-dependency `package.json`, `.github/workflows/ci.yml`, and retained Git history.
- All temporary CSO control directories in `$TEMP` were purged immediately after `finish`.
