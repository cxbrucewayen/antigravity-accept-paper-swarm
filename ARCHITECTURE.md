# Architecture / 架构说明（`accept-paper-swarm` v1.5.0）

This document describes how the `1 + 18` role academic paper writing, 300 DPI PDF-to-Markdown conversion, per-chapter `0—7` writing-standard distillation, BibTeX verification, and contract-scoped LaTeX revision & dual-color response-letter swarm is layered on Google Antigravity 2.0's native `/swarm`, which invariants the hooks enforce, how the Stop gate settles sharded vs. main worker turns, what the **17-subcommand** deterministic `paper-tools-cli.mjs` engine owns, how 3-zone clean-room isolation works across Modes A / B / C / D / E (`paper-revision`), and how this plugin coexists with other swarm plugins.
本文档说明 `1 + 18` 角色学术论文写作、300 DPI 高保真 PDF 转 Markdown、按章 `0—7` 写作标准包提炼、文献核查与严格限域返修及双色审稿回信集群如何分层构建在 Antigravity 2.0 原生 `/swarm` 之上、钩子强制执行哪些硬不变量、Stop 门禁如何结算分片与主实例回合、17 子命令确定性 CLI 引擎负责什么、五大同源模式的三区物理隔离如何运作，以及如何与其它 Swarm 插件共存。完整契约见 [docs/specs/accept-paper-swarm-arch.md](./docs/specs/accept-paper-swarm-arch.md) 与 [docs/specs/flow5-paper-revision-arch.md](./docs/specs/flow5-paper-revision-arch.md)。

---

## 1. Native `/swarm` Protocol vs. Plugin Layer / 分层职责

| Layer / 层级 | Owner / 负责方 | Responsibility / 职责 |
| :--- | :--- | :--- |
| Scheduling and board / 调度与看板 | **Antigravity native `/swarm`** | `swarm{add,status,model,kill,title}`, `@mention`, `post_message`, `read_board`, `swarm_wait` (0 tokens while parked), `tasks[]` shards, workspace isolation, overview pane, monitor |
| Organization, 5 Modes & Manuals / 编制、五模式路由与规范库 | `plugin/skills/` + `plugin/rules/AGENTS.md` + `plugin/assets/templates/response-letter/` | coordinator skill (**Mode A** full paper + `inputs/writing-standards/` hot reuse · **Mode B** batch PDF → MD · **Mode C** writing-standards pack · **Mode D** standalone `.bib` audit · **Mode E** `paper-revision`: `normal` advisor & `review` peer-review scoped revision + dual-color response letter), 18 specialist skills, brief templates, collaboration playbooks, `scholarly-sources-playbook.md`, **5 shared reference manuals** (incl. `reviewer-response-playbook.md`), built-in XeLaTeX `response-template.sty` (`stySha256`-locked), HITL nodes |
| Deterministic engine / 确定性引擎 | `plugin/hooks/paper-tools-cli.mjs` | **17 subcommands**: `init-workspace`, `bib-canonicalize`, `bib-audit`, `citation-map`, `lit-lookup`, `template-probe`, `log-audit`, `manuscript-lint`, `stage-deliverable` (`--mode paper \| pdf-markdown \| writing-standards \| paper-revision`), `pdf-probe`, `pdf-render-pages`, `pdf-md-lint`, `style-lint`, `revision-init`, `revision-scope-audit`, `marked-manuscript`, and `response-letter-lint` |
| Zero-trust and gates / 零信任与门禁 | `plugin/hooks.json` + `lib-swarm-scope.mjs`, `pre-tool-write.mjs`, `stop-gate.mjs` | per-role & per-shard write locks (`PreToolUse`), Mode E TCB (`baseline/**`, `revision-contract.json`, `<source_paper_dir>/**`) read-only guards, `work/02-style/process/**` & blind `deai-checker` isolation, 3-zone clean-room guards, and 18-role delivery contracts (`Stop`) |
| Optional tools / 可选工具 | `plugin/mcp_config.example.json` | academic search MCP servers, always prefixed `accept-paper-swarm-` |

We never rebuild messaging or scheduling. Groups that finished their main task park in `swarm_wait(mentions_only: true)`; they keep their loaded context and cost nothing until a ticket names them.

---

## 2. Role Topology & Context Slicing: 1 Coordinator + 18 Specialists / 角色拓扑与最小上下文切片

`PAPER_SWARM_ROLES` in `lib-swarm-scope.mjs` stays strictly at **18 specialist roles** (indices `0..17` unchanged) and serves as the single source of truth for the stop gate, the ownership engine, `init-workspace`, and `validate-plugin.mjs`:

```js
export const PAPER_SWARM_ROLES = Object.freeze([
  'pdf-reader', 'pdf-checker',            // Group 1  exemplar conversion + <=10p 300 DPI blind verification shards
  'style-builder', 'style-checker',       // Group 2  per-chapter 0-7 writing standards + S1-S6 style-lint gate
  'asset-organizer', 'asset-checker',     // Group 3  code / metrics / figures   (HITL #1 & Mode E evidence check)
  'lit-researcher', 'lit-checker',        // Group 4  real literature + .bib     (--preserve-keys in Modes D & E)
  'outline-planner',                      // Group 5  outline + Stage 2b pre-review + style_section_paths[]
  'draft-writer', 'draft-checker',        // Group 6  context-sliced parallel drafting + cold-reader check
  'latex-typesetter', 'latex-checker',    // Group 7  Pass A/B + Mode E 3-PDF (clean, marked, response) & stage-deliverable
  'sim-critic', 'critic-checker',         // Group 8  Stage 2b/3 triage + Mode E Strategy Mode v1.1 contract (HITL #2)
  'paper-reviser', 'revision-checker',    // Group 9  Mode A surgical & Mode E anchor-scoped revision + RL-1..12 audit
  'deai-checker',                         // Role 18  context-isolated blind prose & zero-patch-phrase gate (Modes A & E)
]);
```

- **Zero role bloat via `baseShardRole()`**: shards spawned by `tasks[]` (`pdf-reader-2`, `pdf-checker-3`, `style-builder-1`, `draft-writer-2`, `sim-critic-3`, `paper-reviser-2`) automatically map to their base role via `baseShardRole()`, inheriting kernel invariants and `ownership.json` rules (or per-shard narrowings such as `paper-reviser-2` locked to a single `working-copy/<file>`) without inflating the 19-skill directory layout (`1 + 18`).
- **Mode E bipartite disjoint file sharding**: `revision-init --contract` merges all `revise` `REQ`s touching the same body `.tex` file into one warm `paper-reviser-k` shard (`k >= 2`, Wave 1 true parallel, disjoint file sets) while assigning `Title/Abstract/Introduction/Conclusion` and `allowLinkedSectionChange` synchronization plus response-letter assembly (`metadata.tex`, `cover-letter.tex`, `editor.tex`, `reviewer-1..K.tex`, `closing.tex`) to `paper-reviser-1` (Wave 2 spine barrier).
- **Dedicated `<=10`-page 300 DPI `pdf-checker-1..V` shards**: `pdf-probe` partitions each paper's `targetVerifyPages` into `1..10`-page `verifyShards[]` (never mixing two PDFs in one shard), and each `pdf-checker-v` inspects only its assigned `<=10` 300 DPI PNGs plus `±5` boundary lines.
- **Stage 2–4 minimum context slicing**: `outline-planner` records `style_section_paths[]` on every card in `section-task-cards.json`; downstream `draft-writer`, `draft-checker`, `deai-checker`, `paper-reviser`, and `revision-checker` mount only the 1–3 `sections/std-XX-*.md` files matching their owned section(s).

```mermaid
flowchart TD
    C["coordinator (Modes A / B / C / D / E)"] --> P["pdf-probe / revision-init"]
    P --> S1["Stage 1: pdf-reader x N → pdf-checker-1..V (300 DPI) → style-builder ⇄ style-checker · asset · lit"]
    S1 -. "Mode B" .-> MB["stage-deliverable --mode pdf-markdown → deliverables/pdf-markdown/"]
    S1 -. "Mode C" .-> MC["stage-deliverable --mode writing-standards → deliverables/writing-standards/"]
    S1 -. "Mode D" .-> MD["bib-canonicalize (--preserve-keys --backup) + bib-audit → references.bib"]
    S1 --> S2A["Stage 2a: outline-planner (style_section_paths + acronym_registry + concept_ownership)"]
    S2A --> S2B["Stage 2b: sim-critic x 2 → critic-checker (outline-prereview.md)"]
    S2B --> S2C["Stage 2c/2d: draft-writer x S → [draft-checker ∥ blind deai-checker]"]
    S2C --> PA["LaTeX Pass A → Stage 3 sim-critic x 3 → Stage 4 paper-reviser x P"]
    PA --> PB["LaTeX Pass B + stage-deliverable --mode paper → deliverables/<locked-title> paper/"]
    P -. "Mode E (paper-revision)" .-> E1["critic-checker v1.1 Contract → revision-init --contract (disjoint shards)"]
    E1 --> E2["Wave 1 paper-reviser-2..P → Wave 2 paper-reviser-1 → [revision-checker ∥ blind deai-checker]"]
    E2 --> E3["Wave 4: clean PDF + marked-manuscript RGB(0,0,255) + XeLaTeX response PDF → stage-deliverable --mode paper-revision"]
```

---

## 3. Three-Zone Physical Isolation & Multi-Mode Deliverables / 三区物理隔离与多模式净室产物

`init-workspace` creates (idempotently) the **38-directory** runtime layout below, the 18-role `.accept-paper-swarm/ownership.json`, `state.json` (`schema_version: "1.0.0"`, 10 `artifact_versions` keys), and `resources-manifest.json` (`schema_version: "1.2.0"`):

```text
<project>/
├── inputs/ src/ data/ results/ <sourcePaperDir>/ # [Zone 1: Read-Only] exemplars, writing-standards/, template, source paper, response-template/
├── .accept-paper-swarm/ownership.json            # written only by init-workspace / revision-init / coordinator
├── work/                                         # [Zone 2: Internal Process] intermediate drafts, baselines, traces, builds & audits
│   ├── 01-exemplars/{parsed,cache,audit/{shards,batches}}
│   ├── 02-style/{output/sections,process,audit}
│   ├── 03-assets/{output,audit}                  04-literature/{cards,audit,references.bib}
│   ├── 05-outline/{output,audit}                 06-drafts/{sections,audit/{sec-*-check.md,deai-*.md}}
│   ├── 07-latex/{venue-profile.json,pass-a/{build,audit},pass-b/{build,audit},pass-marked/{build,audit},response-letter/{build,audit}}
│   ├── 08-reviews/{critics,audit/{triage-report.md,revision-design.md}}
│   ├── 09-revisions/{revision-contract.json,hitl-revision-questions.json,baseline/{source-tree-sha256.json,working-copy-sha256.json,snapshot/},
│   │                 sections,working-copy,response-letter,reports,trace,audit/{revision-check.md,deai-*.md}}
│   ├── blackboard/{state.json, resources-manifest.json, author-decisions.json, assumption-ledger.json,
│   │               hitl-wave1-questions.json, hitl-wave3-questions.json, progress-ledger.jsonl, tickets/*.json}
│   └── deliverables/latex-source/                # legacy internal staging compatibility
└── deliverables/                                 # [Zone 3: Clean-Room Output] assembled via stage-deliverable
    ├── <locked_paper_folder_name>/               # [Mode A: --mode paper] Overleaf-ready LaTeX folder + SHA-256 verified .cls/.sty/.bst
    ├── paper-delivery.md & terminology-glossary.md
    ├── pdf-markdown/                             # [Mode B: --mode pdf-markdown] 00..NN chapters + <pdfSlug>.full.md + summary
    ├── writing-standards/                        # [Mode C: --mode writing-standards] 0-7 std-*.md + std-cross-check.md + domain-terminology.md
    └── <source>_revision_<yyyyMMdd_HHmmss>/      # [Mode E: --mode paper-revision] clean revised LaTeX + <stem>_revised.pdf +
        │                                         #   [review] <stem>_marked_for_reviewers.pdf + response-to-reviewers/ (0 .xdv / 0 markup leak)
        └── (paired with deliverables/revision-changelog.md & deliverables/revision-delivery.md)
```

- **Zero hidden folder pollution in Mode E**: unlike single-agent revision tools that drop `.flowcopilot-revision/` inside the author's paper directory, all cryptographic baselines, contracts, traces, and marked-manuscript sandboxes stay strictly inside `work/`, while `<sourcePaperDir>` remains **100% byte-untouched** (`sourcePaperUntouched: true`).
- **Path stability (`locked_paper_folder_name` & `locked_revision_folder_name`)**: computed once and persisted in `resources-manifest.json` for idempotent re-staging.

---

## 4. Symmetric Zero-Trust Kernel / 对称零信任内核

### 4.1 Evaluation order (`checkSwarmOwnership`)

1. Brain/artifact writes and this plugin's own state directory: allow (except frozen/locked sessions and worker TCB writes).
2. Session freeze (`<stateRoot>/freeze-sessions/<conversationId>.txt`) and explicit locks (`<stateRoot>/locks/<conversationId>.json`).
3. **Coexistence fast path (`< 5ms`)**: no lock, no `.accept-paper-swarm/ownership.json`, and the transcript head does not match `[swarm:accept-paper-swarm]` or this plugin's skills → `{ allowed: true, skipped: true }`.
4. Worker role detection from birth identity (`@<role> [swarm:accept-paper-swarm]` or native `Your assignment (recorded on the board as #N for @<role>)`), immune to post-spawn coordinator escalation.
5. **`enforceHardKernelInvariants` runs before `ownership.json`** and cannot be overridden by it.
6. `.accept-paper-swarm/ownership.json` (`map[role] → map[baseRole]` fallback). A corrupt manifest fails closed.

### 4.2 Hard invariants / 五条硬不变量

| # | Invariant | Effect |
| :--- | :--- | :--- |
| I | User material, templates & Mode E TCB read-only | any worker writing `src/**`, `data/**`, `inputs/**`, `results/**`, `raw/**`, `code/**`, `datasets/**`, dynamic in-workspace `<source_paper_dir>/**` (from `resources-manifest.json`), **`work/09-revisions/baseline/**`**, **`work/09-revisions/revision-contract.json`**, `**/*.cls`, `**/*.sty` (incl. `response-template.sty`), `**/*.bst`, `.accept-paper-swarm/**`, the state root, or an NTFS ADS path (`file.tex:stream`) is denied |
| II | Sole `.bib` writer | only `lit-researcher*` may write `*.bib`, and only under `work/04-literature/`; the other 17 roles are denied |
| III | Checkers and critics never touch outputs or `process/` | all 9 `*-checker` roles and `sim-critic*` cannot write `parsed/`, `output/`, `work/02-style/process/**`, `cards/`, `references.bib`, `sections/`, `venue-profile.json`, `pass-{a,b,marked}/build/**`, `response-letter/build/**`, **`work/09-revisions/{working-copy,response-letter,reports,trace}/**`**, `work/deliverables/**`, or `deliverables/**` |
| IV | No self-audit + blind `deai-checker` isolation | the 9 non-checker roles cannot write any `audit/`; **`deai-checker` may write only `work/{06-drafts,09-revisions}/audit/deai-*.md` and is physically blocked on `05-outline/**`, `08-reviews/**`, `09-revisions/revision-contract.json`, `09-revisions/baseline/**`, `09-revisions/response-letter/**`, `09-revisions/reports/**`, `09-revisions/trace/**`, and non-`deai-*` audit files** |
| V | Drafting, revision & delivery separation | `draft-writer*` cannot write `09-revisions/**` or `{work/,}deliverables/**`; `paper-reviser*` cannot write `06-drafts/**` or `{work/,}deliverables/**`; `outline-planner` cannot write drafts, builds, revisions or `{work/,}deliverables/**` |

---

## 5. Stop Gate Turn Settlement / Stop 门禁回合结算

`stop-gate.mjs` enforces `isCompletedPriorSwarmWait(steps, idx)` wake boundaries, anti-impersonation (`workerBaseRole === loadedRoleSuffix`), and physical non-empty file checks across all **18 `ROLE_CONTRACTS`**, blocking at most once per turn:

| Role | Token(s) | Disk check (when `cwd` is known) |
| :--- | :--- | :--- |
| `pdf-reader` | `PDF_STATUS: READY_FOR_CHECK \| REVISED` | non-empty `.md` **and** non-empty `.layout.json` under `work/01-exemplars/parsed/` (`BLOCKED`/`UNREADABLE` pass through) |
| `pdf-checker` | `VERDICT: PASS \| REVISE \| UNREADABLE` | recursive check under `work/01-exemplars/audit/` (satisfies both shard reports `audit/shards/*.md` and merged `audit/*.md`) |
| `style-builder` | `STYLE_STATUS: READY_FOR_CHECK \| REVISED` | **Shard (`style-builder-\d+`)**: `sections/std-*.md` (excl. `std-cross-check.md`) + `process/*.json`;<br>**Main (`style-builder`)**: `writing-standard.md` + `terminology-glossary.json` + `quarantine-blacklist.json` + `sections/std-cross-check.md` + `>=1` chapter `sections/std-*.md` |
| `outline-planner` | `OUTLINE_STATUS: READY_FOR_PREREVIEW \| READY \| UPDATED` | all 4 files under `work/05-outline/output/` non-empty (`BLOCKED`/`NEEDS_CITE` pass through) |
| `sim-critic` | `CRITIC_STATUS: PREREVIEW_READY \| READY_FOR_TRIAGE \| REVISED` | at least one non-empty `.json` under `work/08-reviews/critics/` |
| `critic-checker` | `VERDICT: PREREVIEW_PASS \| PREREVIEW_REVISE` *(Stage 2b)*<br>`VERDICT: PASS \| REVISE \| NEEDS_AUTHOR_DECISION` *(Stage 3 / Mode E)* | Stage 2b: `work/05-outline/audit/outline-prereview.md`;<br>Stage 3 / Mode E: Mode A (`triage-report.md` + `actionable-tickets.json`) **or** Mode E (`work/08-reviews/audit/revision-design.md`), plus `hitl-wave3-questions.json` **or** `09-revisions/hitl-revision-questions.json` on `NEEDS_AUTHOR_DECISION` |
| `paper-reviser` | `REVISION_STATUS: READY_FOR_CHECK \| REVISED` | non-empty `.tex` in `09-revisions/sections/`, `09-revisions/working-copy/`, **or** `09-revisions/response-letter/`, **and** non-empty `.json` in `09-revisions/trace/` |
| `deai-checker` | `DEAI_VERDICT: PASS \| REVISE` | non-empty file matching **`/^deai-.+\.md$/i`** under `work/06-drafts/audit/` or `work/09-revisions/audit/` |
| `latex-typesetter` | `LATEX_STATUS: PASS_A_READY \| PASS_B_READY \| REVISED` | `PASS_B_READY`: non-empty `.tex` in `pass-b/build/` or `09-revisions/working-copy/` **and** non-empty deliverable under `deliverables/` or `work/deliverables/`; other active states accept `pass-a`, `pass-b`, `pass-marked`, or `response-letter` builds |
| `latex-checker` | `VERDICT: PASS \| REVISE` | non-empty `.md` audit report under `work/07-latex/{pass-a,pass-b,pass-marked,response-letter}/audit/` |

---

## 6. Deterministic Engine: `paper-tools-cli.mjs` / 确定性引擎（17 Subcommands）

Zero npm dependencies (Node `>= 20` built-ins only). Every subcommand (`SUBCOMMANDS`, 17 ordered entries) and key helper is exported for in-process testing:

```js
export function initWorkspace({ cwd, force = false, title, templateDir, authorInfoPath, paperOutputRoot })
export function bibCanonicalize({ bibPath, cardsDir, outPath, inPlace = false, bareDoi = true, dedupeDoiUrl = true, preserveKeys = false, preserveOrder = false, style = 'google-scholar', upgradePreprints = 'auto', backup = false, citationMapPath, cwd })
export function bibAudit({ bibPath, cardsDir, texDir, keyPolicy = 'google-scholar', citationMapPath, strictArxiv = false, forbidUncited = false, requireRetractionCheck = false, cwd })
export function citationMap({ bibPath, texPaths, manuscriptPath, outDir, contextSentences = 2, dominanceThreshold = 0.6, batchSize = 15, cwd })
export async function litLookup({ doi, arxivId, title, author, year, timeoutMs = 10000, mailto, fetchImpl })
export function templateProbe({ cwd, templateDir, outPath, venue, fieldReference, authorInfoPath, probeBinaries, binaries })
export function logAudit({ logPath, blgPath, maxOverfullPt = 3.0, maxPages, cwd })
export function manuscriptLint({ texPaths, frozenMetricsPath, quarantinePath, exemplarsDir, glossaryPath, taskCardPath, venueProfilePath, authorInfoPath, diffOnlyAgainstDir, doubleBlind = false, authorTerms = [], strictSubmission = false, allowProseBold = false, cwd })
export function stageDeliverable({ cwd, mode = 'paper', revisionMode, reportOnly = false, markedPdfPath, responseDir, responsePdfPath, changelogPath, includeExemplarsMd = true, exemplarsDir, auditDir, styleDir, templateDir, texDir, bibPath, pdfPath, glossaryPath, deliveryNotePath, paperOutputRoot, title, keepBbl = false })
export function pdfProbe({ cwd, input, allowExternalInput = false, mode = 'full-paper', outPlanPath, cacheDir, maxExtractPages = 25, maxVerifyPages = 10, preextract = false, probeTools = true, toolsOverride = null })
export function pdfRenderPages({ cwd, pdfPath, outDir, allowExternalInput = false, dpi = 300, pages = 'all', maxBatchSize = 10, mdPath, boundaryContextLines = 5, noRender = false, force = false, probeTools = true, toolsOverride = null, renderImpl = null })
export function pdfMdLint({ cwd, mdPath, layoutPath, pdfPath, allowExternalInput = false, expectedPages, expectedLang = 'auto', baselinePath, allowedDirtyPages, splitChaptersOut, checkAuditCoverageDir, planPath, exemplarId, summaryReportOut, outPath })
export function styleLint({ cwd, styleDir = 'work/02-style/output', processDir = 'work/02-style/process', exemplarsDir = 'work/01-exemplars/parsed', userDirs = ['src', 'results', 'inputs/notes'], mode = 'full' })
export function revisionInit({ cwd, sourcePaperDir, allowExternalInput = false, contractPath, glossaryPath, mode, responseTemplatePath, workingCopyDir = 'work/09-revisions/working-copy', outPath })
export function revisionScopeAudit({ cwd, sourcePaperDir, allowExternalInput = false, baselineDir, baseline, workingCopyDir, workingCopy, contractPath, contract, tracesDir, outPath })
export function markedManuscript({ cwd, action, cleanDir, markedDir, outDir, baselineDir, cleanLogPath, markedLogPath, outPath })
export function responseLetterLint({ cwd, responsePath, revisedTexDir, revisedLogPath, contractPath, allowPlaceholders = false, allowFutureCommitments = false, strictSubmission = false, outPath })
```

- **Exit codes & CSO guardrails**: `0` clean, `1` blocking findings (`ok: false`), `2` bad arguments, path traversal, or symlink/NTFS-junction escape. Omitting `--cwd` across all **17** subcommands anchors strictly to `process.cwd()`. Every output write passes `assertSafeOutputTarget` (`lstatSync` component walk), PDF inputs check `%PDF-` magic bytes and cap `FlateDecode` streams at `4 MB` (`32 MB` total), external renders use `spawnSync(..., { shell: false })`, and 60 KB adversarial single-line inputs finish in `< 100 ms`.
- **Flow 5 (`v1.4.0`) — Mode E Contract-Scoped Revision, Pure-Blue Marked PDF & Dual-Color Response Letter**:
  1. **`revision-init`**: freezes `source-tree-sha256.json` and `working-copy-sha256.json` via byte-identical `Buffer` copies (preserving `CRLF/LF` and UTF-8 BOM while stripping `LATEX_BUILD_GARBAGE_RE` incl. `.xdv`), resolves 3-tier response templates (`explicit` → `workspace-inputs` → `builtin` `response-template.sty` SHA-256 verified against `template-manifest.json`), validates `v1.1` `REQ-01..NN` contracts (`report_only` 6-zero lock + unique `anchorBefore + baselineExcerpt + anchorAfter`), and narrows `.accept-paper-swarm/ownership.json` into disjoint `paper-reviser-2..P` body shards + `paper-reviser-1` spine shard (or total `working-copy/**` write lock when `allReportOnly === true`).
  2. **`revision-scope-audit`**: enforces 5 zero-trust gates—`sourcePaperUntouched` bijection (`SOURCE_PAPER_MODIFIED`), `allReportOnly` `(0,0,0)` byte conservation (`PURE_REPORT_ONLY_VIOLATION`), unauthorized & `.cls/.sty/.bst` SHA-256 immutability, in-file `anchorBefore..anchorAfter` corridor conservation (`OUT_OF_ANCHOR_CHANGE`) + `EOL/BOM` + `\label` + `.bib` key preservation, and `UNFULFILLED_REVISE_REQ` trace reconciliation.
  3. **`marked-manuscript`**: `--action prepare` clones `cleanDir` into `markedDir` and injects standard pure blue `RGB(0,0,255)` (`\apsrev` / `apsrevblock`) guarded by an inner `\ifAPSInAuthorCheck` boolean lock so nested deep-orange `RGB(230,97,0)` `\authorcheck{TBD: ...}` (`[#1]`, zero double `TBD:` prefix) pops cleanly while obeying **MH-1..MH-8** LaTeX safety rules and recording pure deletions in `deletedSpans[]`. `--action verify` checks zero markup leakage in `cleanDir`, `100%` stripped lexical token identity (`tokenIdentical: true`), zero `syntaxHazards[]`, and clean vs. marked page-count alignment.
  4. **`response-letter-lint`**: zero-Python `<100ms` $O(N)$ auditor implementing **RL-1..RL-12**—controlled `\authorcheck` (`pendingAuthorChecks[]` vs. `--strict-submission` block), bare `TODO` / 6 required `\Set*` macros / mandatory `manuscriptchange[location]`, EN/ZH AI-provenance & workflow-filename leak blocks, local path block, `we will` future-promise block (`--allow-future-commitments`), reviewer-blame/score-pressure/thanks-only/one-word-brushoff blocks, per-comment `COMMENT -> RESPONSE -> CHANGE|NO_CHANGE` pairing FSM, exact normalized `revisedexcerpt` matching against `--revised-tex-dir`, `--revised-log` page-bound & `??` checks, missing/dummy `\ChangeScreenshot` blocks + `<600px` PNG warning, and `REQ-01..NN` contract coverage.
  5. **Enhanced `manuscript-lint` & `stage-deliverable`**: `manuscript-lint --diff-only-against <baseline>` demotes untouched legacy findings to `baselineInheritedAdvisories[]` (preventing scope-vs-lint deadlocks) while expanding `REVISION_PATCH_PHRASES` (`Reviewer #2`, `Associate Editor`, `advisor`, `compared with the previous submission`) in manuscript body prose. `stage-deliverable --mode paper-revision` exports clean-room packages (`normal`, `review`, `--report-only`), strips `.xdv`, verifies `.cls/.sty/.bst` and `response-template.sty` SHA-256, and indexes both manuscript and response-letter orange `\authorcheck` line numbers in `revision-delivery.md`.
- **Flow 3 (`v1.3.0`) & Flow 4 (`v1.3.0`)**: `pdf-probe`, `pdf-render-pages` (Brain `scratch/**` allowlist), `pdf-md-lint` (`L1–L10` + `--check-audit-coverage`), and `style-lint` (`S1–S6` per-chapter `0—7` `sections/std-*.md` + Column 7 anti-pattern auto-exemption).
- **Flow 1 (`v1.1.0`) & Flow 2 (`v1.2.0`)**: `citation-map`, `lit-lookup`, `bib-canonicalize`, `bib-audit` (5-state conservation), `template-probe`, `log-audit`, and `manuscript-lint` (`buildProseView`, controlled `\authorcheck{TBD:...}`, `abstract`/`body` acronym FSM, `D1–D5`, `M1–M7`, `T1–T10`).

---

## 7. Multi-Swarm Coexistence & Official Plugin Spec / 多插件共存与官方规范

`npm run validate` ([scripts/validate-plugin.mjs](./scripts/validate-plugin.mjs)) enforces:

1. `plugin.json` official field allowlist (`name`, `displayName`, `version`, `description`, `logo`, `suggestedPrompts` max 3, `author`, `homepage`, `repository`, `disabled`).
2. `rules/AGENTS.md` plain Markdown without YAML frontmatter (`<= 2 KB`), yielding cleanly when another swarm is named.
3. `hooks.json` at plugin root (`PreToolUse` grouped `{ matcher, hooks[] }`; `Stop` flat handler array) with `< 5ms` foreign-session fast path.
4. Zero personal home-directory path literals anywhere under `plugin/` (including `.tex` and `.sty` assets).
5. All **19 skills (`1 + 18`)**, `brief-templates.md`, `collaboration-playbooks.md`, and all **5 shared reference manuals** (incl. `reviewer-response-playbook.md`) exist, match folder names, and avoid `gstack-swarm` role collisions (`^(pm-|qa-|reviewer)`).
6. Built-in `plugin/assets/templates/response-letter/` integrity: `template-manifest.json` + all 7 declared files exist and are non-empty, `response-template.sty` byte SHA-256 matches `manifest.stySha256`, `response-template.sty` contains zero plugin-slug literals (`scaffold`-safe), and zero binary `.pdf/.png/.jpg` or `.ps1` leftovers exist under the template directory.

---

## 8. Stop Gate Safe-Loop Checklist / 防死循环清单

1. `continuationActive === true` → allow (already continued once this turn).
2. `terminationReason !== 'NO_TOOL_CALL'` or `fullyIdle === false` → allow.
3. `ask_question`, pure standby `swarm_wait`, `[escalate]`, `NEEDS_INPUT`, `STATUS: BLOCKED`, `[query]`, `[query-reply]`, or a trailing question mark → allow.
4. No skill of this plugin loaded, or a foreign `[swarm:<other>]` marker → allow.
5. Per-turn record key → block at most once.

---

## 9. When to Choose `/swarm` vs. `run_workflow` vs. `invoke_subagent`

| Collaboration shape | Native mechanism | Example |
| :--- | :--- | :--- |
| Multi-role negotiation, revise loops, blind dual-gate checks, mid-run human steering | `/swarm` plugin (this repo) | paper writing, sharded 300 DPI PDF blind checks, and Mode E scoped revision + dual-color response letters |
| Fixed DAG or large deterministic map-reduce | `run_workflow` | fixed scripted pipeline without peer-to-peer revision negotiation |
| One delegated task | `invoke_subagent` | one deep code search, one browser session |

---

## 10. Multi-host Layer (v1.5.0) / 多宿主层

`plugin/` 仍是 Antigravity 插件本体和唯一源。v1.5.0 在不改变上述任何 Antigravity 行为的前提下，新增以下三部分：

- **宿主无关判定**：`evaluateWorkerWrite` / `evaluateRoleAgnosticWrite` / `evaluateSessionGuards`（`lib-swarm-scope.mjs`），以及 `evaluateDeliveryText`（`stop-gate.mjs`）。
- **身份链与宿主适配器**：`hooks/core/`、`hooks/adapters/`、统一入口 `hooks/hook-entry.mjs --host <h>`。
- **运行时 CLI** `hooks/aps-runtime-cli.mjs`：文件看板、role-gate、快照越权审计、运行标记、Codex 工作区钩子。

`scripts/build-targets.mjs` 由此生成 Claude Code、Codex、Gemini CLI 三家插件包；`orchestrator/aps-swarm.mjs` 把三家 CLI 当作无头 worker 调度。

| 宿主 | 写前角色锁 | 交付门禁 | 钩子位置 |
| :--- | :--- | :--- | :--- |
| Antigravity | transcript 身份 | Stop（本文第 5 节） | `plugin/hooks.json` |
| Claude Code | `agent_type` | SubagentStop | 插件 `hooks/hooks.json` |
| Codex CLI | `agent_type`（0.173 实测） | SubagentStop | 工作区 `.codex/hooks.json`（插件自带钩子不被 CLI 加载） |
| Gemini CLI | 仅角色无关不变量 | 总控调用 `role-gate` | 扩展 `hooks/hooks.json` |
| `aps-swarm` | `APS_ROLE` | 每轮 `role-gate` + 续跑 | 继承所用宿主 |

所有宿主共用同一道主防线：每个波次的 `snapshot` / `ownership-audit`（SHA-256 对比，HARD 违规自动回滚或隔离）。完整设计与实测结论见 [docs/specs/multi-host-arch.md](./docs/specs/multi-host-arch.md)。
