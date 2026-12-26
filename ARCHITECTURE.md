# Architecture / 架构说明（`accept-paper-swarm` v1.9.0）

This document describes how the `1 + 18` role academic paper writing, 300 DPI PDF-to-Markdown conversion, per-chapter `0—7` writing-standard distillation, BibTeX verification, and Wave `0 → 4` dual-layer contract-scoped LaTeX revision & dual-format true-numbering response-letter swarm is layered on Google Antigravity 2.0's native `/swarm` (and compiled across Claude Code, OpenAI Codex CLI, and Gemini CLI), which invariants the hooks enforce (including the 4-host Fail-Open `pre-prompt-update.mjs` `< 0.5 ms` update/handoff hook, the `PreToolUse` non-coordinator `swarm{action:"model"}`, `FORBIDDEN_WORKER_SELF_UPDATE_ACTION` & `FORBIDDEN_WORKER_GUIDE_ACTION` physical locks, coordinator-sealed style/retro TCB ledgers, and the blind `deai-checker` read-only pinhole for `work/00-intake/active-style-profile.md`), how the Stop gate settles sharded vs. main worker turns, how the **17-subcommand** deterministic `paper-tools-cli.mjs` facade orchestrates its **4 academic domain submodules** (`lib-{prose-table-lint,revision-baseline,aux-bridge,pdf-geometry}.mjs`) alongside the **5 `v1.7.0–v1.9.0` governance submodules** (`lib-{workflow-guide,self-update,swarm-diagnostics,style-profiles,retro-audit}.mjs`) mounted under `aps-runtime-cli.mjs` (`update / guide / style / doctor / diagnose / retro`), how 3-zone clean-room isolation works across Modes A / B / C / D / E (`paper-revision`), and how this plugin coexists with other swarm plugins.
本文档说明 `1 + 18` 角色学术论文写作、300 DPI 高保真 PDF 转 Markdown、按章 `0—7` 写作标准包提炼、全库文献防撤稿核查与 `Wave 0 → Wave 4` 双层限域返修及双格式真编号审稿回信集群如何分层构建在 Antigravity 2.0 原生 `/swarm`（及多宿主 CLI）之上、钩子强制执行哪些硬不变量、Stop 门禁如何结算分片与主实例回合、17 子命令学术确定性 CLI 门面与 `aps-runtime-cli.mjs` 六大治理子命令（提问前极速查更/一键定向自升级与 `0600` 脱敏交接单 `update`、`< 50 ms` 开局智能迎宾盘点/安全空文件夹骨架与全 7 节点下一步导航卡 `guide`、个人风格包 `style`、`< 200 ms` 四平台 7 项 `doctor`、`D1..D8` 静默诊断黑匣子 `diagnose` 与收官双轨复盘 `retro`）如何在零循环有向无环图（DAG，`CYCLES: []`）下高内聚分工、五大同源模式的三区物理隔离如何运作，以及如何与其它 Swarm 插件共存。完整契约见 [docs/specs/accept-paper-swarm-arch.md](./docs/specs/accept-paper-swarm-arch.md)、[docs/specs/flow5-paper-revision-arch.md](./docs/specs/flow5-paper-revision-arch.md)、[docs/specs/v1.6.0-optimization-arch.md](./docs/specs/v1.6.0-optimization-arch.md)、[docs/specs/v1.7.0-style-and-diagnostics-arch.md](./docs/specs/v1.7.0-style-and-diagnostics-arch.md)、[docs/specs/v1.8.0-github-update-check-arch.md](./docs/specs/v1.8.0-github-update-check-arch.md) 与 [docs/specs/v1.9.0-workflow-guide-arch.md](./docs/specs/v1.9.0-workflow-guide-arch.md)。

---

## 1. Native `/swarm` Protocol vs. Plugin Layer / 分层职责

| Layer / 层级 | Owner / 负责方 | Responsibility / 职责 |
| :--- | :--- | :--- |
| Scheduling and board / 调度与看板 | **Antigravity native `/swarm`** | `swarm{add,status,model,kill,title}`, `@mention`, `post_message`, `read_board`, `swarm_wait` (0 tokens while parked), `tasks[]` shards, workspace isolation, overview pane, monitor |
| Organization, 5 Modes & Manuals / 编制、五模式路由与规范库 | `plugin/skills/` + `plugin/rules/AGENTS.md` + `plugin/assets/templates/response-letter/` | coordinator skill (Step 0.0 pre-init update A/B/C & post-upgrade handoff auto-resume → Step 0.1 `< 50 ms` `guide intake` / `guide init-folders` onboarding & turn-end 7-node `<= 6`-line `guide next` navigation cards · **Mode A** full paper + `inputs/writing-standards/` hot reuse · **Mode B** batch PDF → MD · **Mode C** writing-standards pack · **Mode D** standalone `.bib` audit · **Mode E** `paper-revision`: `Wave 0 → Wave 4` dual-layer scoped revision + `manuscript-aux-labels.tex` true-numbering dual-format `.tex`/`.pdf`/`.md` response letter), 18 deduplicated specialist skills, brief templates (incl. `#14E` Wave 3 read-only Round-2 `sim-critic`), collaboration playbooks, `scholarly-sources-playbook.md`, **5 shared reference manuals** (incl. `reviewer-response-playbook.md`), built-in XeLaTeX `response-template.sty` (0-byte untouched `stySha256`-locked), 5-class Option-HITL nodes |
| Deterministic engine & 4 pure domain libs / 确定性引擎门面与 4 大领域子模块 | `plugin/hooks/paper-tools-cli.mjs` + `lib-{prose-table-lint,revision-baseline,aux-bridge,pdf-geometry}.mjs` | **17 subcommands** (0 bloat in `v1.7.0–v1.9.0`): `init-workspace`, `bib-canonicalize`, `bib-audit`, `citation-map`, `lit-lookup`, `template-probe`, `log-audit` (incl. `--pdf` physical geometry probe), `manuscript-lint`, `stage-deliverable` (`--mode paper \| pdf-markdown \| writing-standards \| paper-revision` + Windows `EBUSY/EPERM` `.latest.pdf` lock rescue + 0 handoff/guide/style/retro/diagnostic leakage guarantee), `pdf-probe`, `pdf-render-pages`, `pdf-md-lint`, `style-lint`, `revision-init` (auto `writing-standards/`, `companionTargets[]`, `baseline-profile.json`, sealed `consistency-lock.json`), `revision-scope-audit` (dual-layer consistency reduction), `marked-manuscript`, and `response-letter-lint` |
| Runtime governance CLI & 5 `v1.7.0–v1.9.0` domain libs / 多宿主运行期治理门面与 5 大子模块 | `plugin/hooks/aps-runtime-cli.mjs` + `lib-{workflow-guide,self-update,swarm-diagnostics,style-profiles,retro-audit}.mjs` | **`update`** (5 actions: `check`, `upgrade`, `snooze`, `handoff-status`, `handoff-consume`; 15m/3m dual cache, `1200ms` Fail-Open `git ls-remote`, `aheadOfRemote` guard, `DIRTY_DEV_REPO_PROTECTED`, receipt-targeted multi-host sync, 15m `0600` redacted handoff store & SSRF-safe Antigravity loopback RPC), **`guide`** (3 actions: `intake`, `next`, `init-folders`; `< 50 ms` 0-network/0-subprocess/0-write 9-slot scan + 0-secret boolean env probe, `'wx'` component-`lstatSync` symlink/Junction/ADS-safe folder skeleton with 100% 0-overwrite, and `<= 6`-line jargon-free 4-host 7-node navigation cards), **`style`** (11 actions, 5 anti-bloat locks, 12-role `style inject`, 1s `gen-XXX` `rollback`), **`doctor`** (`< 200 ms` 0-Token 7-check 4-host `HOST_VERSION_TEAR`, `SELF_UPDATE_CACHE` & toolchain check), **`diagnose`** (`D1..D8` silent-until-broken blackbox + 3-stage manuscript/secret redaction), and **`retro`** (5-source `harvest`, `<= 45`-line `RETRO_CARD.md`, turn-yield `SELF_APPROVAL_SAME_TURN_BLOCKED` lock, cross-paper `optimization-backlog.md`), alongside `board`, `role-gate`, `snapshot`, `ownership-audit`, `run`, `workspace-hooks` |
| Zero-trust, pre-prompt & delivery gates / 零信任、提问前查更与交付门禁 | `plugin/hooks.json` + `lib-swarm-scope.mjs`, `pre-prompt-update.mjs`, `pre-tool-write.mjs`, `hook-entry.mjs`, `stop-gate.mjs` | 4-host Fail-Open pre-prompt hook `pre-prompt-update.mjs` (`PreInvocation` / `UserPromptSubmit` / `BeforeAgent`, `< 0.5 ms` 4-gate filter + session dedup + `0600` handoff auto-claim), per-role & per-shard write locks (`PreToolUse` matching `write_file\|edit_file\|swarm`), non-coordinator worker `swarm{action:"model"}` physical lock (Invariant V) & dual-layer `FORBIDDEN_WORKER_SELF_UPDATE_ACTION` / `FORBIDDEN_WORKER_GUIDE_ACTION` guards, Mode E & `v1.7.0` TCB (`baseline/**`, `revision-contract.json`, `work/09-revisions/consistency-lock.json`, `author-decisions.json`, `active-style-profile.*`, `author-feedback.jsonl`, `retro-proposal.json`, `RETRO_CARD.md`, `<source_paper_dir>/**`) read-only guards, `work/02-style/process/**` & blind `deai-checker` isolation (blocking `handoffs/**`, `update-state.json`, `install-receipt.json`, `update-sessions/**`, all `update` & `guide` CLI subcommands, with read-only pinhole solely for `work/00-intake/active-style-profile.md`), 3-zone clean-room guards, and 18-role delivery contracts (`Stop`) |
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
├── inputs/ src/ data/ results/ <sourcePaperDir>/ # [Zone 1: Read-Only] exemplars, writing-standards/, author-styles/*.style.json, template, source paper
├── .accept-paper-swarm/                          # ownership.json + silent diagnostics/ (SWARM_BUG_REPORT.md, incidents.jsonl; skipped by ownership-audit)
├── work/                                         # [Zone 2: Internal Process] intermediate drafts, baselines, traces, builds & audits
│   ├── 00-intake/{active-style-profile.json,active-style-profile.md,author-decisions.json} # TCB read-only (deai-checker pinhole: active-style-profile.md only)
│   ├── 01-exemplars/{parsed,cache,audit/{shards,batches}}
│   ├── 02-style/{output/sections,process,audit}
│   ├── 03-assets/{output,audit}                  04-literature/{cards,audit,references.bib}
│   ├── 05-outline/{output,audit}                 06-drafts/{sections,audit/{sec-*-check.md,deai-*.md}}
│   ├── 07-latex/{venue-profile.json,pass-a/{build,audit},pass-b/{build,audit},pass-marked/{build,audit},response-letter/{build,audit}}
│   ├── 08-reviews/{critics,audit/{triage-report.md,revision-design.md,retro-draft.json}}
│   ├── 09-revisions/{revision-contract.json,hitl-revision-questions.json,baseline/{source-tree-sha256.json,working-copy-sha256.json,snapshot/},
│   │                 sections,working-copy,response-letter,reports,trace,audit/{revision-check.md,deai-*.md}}
│   ├── blackboard/{state.json, resources-manifest.json, author-decisions.json, author-feedback.jsonl, retro-proposal.json, RETRO_CARD.md,
│   │               assumption-ledger.json, hitl-wave1-questions.json, hitl-wave3-questions.json, progress-ledger.jsonl, tickets/*.json}
│   └── deliverables/latex-source/                # legacy internal staging compatibility
└── deliverables/                                 # [Zone 3: Clean-Room Output] assembled via stage-deliverable (0 style/retro/diagnostic files!)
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
| I | User material, templates, Mode E & Update/Guide/Style/Retro TCB read-only | any worker writing `src/**`, `data/**`, `inputs/**` (incl. `inputs/author-styles/**`), `results/**`, `raw/**`, `code/**`, `datasets/**`, dynamic in-workspace `<source_paper_dir>/**` (from `resources-manifest.json`), **`work/09-revisions/baseline/**`**, **`work/09-revisions/revision-contract.json`**, **`work/09-revisions/consistency-lock.json`**, **`work/blackboard/author-decisions.json`**, **`work/00-intake/author-decisions.json`**, **`work/00-intake/active-style-profile.{json,md}`**, **`work/blackboard/{author-feedback.jsonl,retro-proposal.json,RETRO_CARD.md}`** (non-coordinator read-only TCB with SHA-256 coordinator ledger seals in `core/run-state.mjs`, plus `core/shell-guard.mjs` & CLI `FORBIDDEN_WORKER_SELF_UPDATE_ACTION` / `FORBIDDEN_WORKER_GUIDE_ACTION` / `FORBIDDEN_WORKER_RETRO_ACTION` physical denial of non-coordinator `revision-init`, `update upgrade|snooze|handoff-consume`, `guide init-folders`, or write-class `style`/`retro`/`diagnose ack` invocations), `**/*.cls`, `**/*.sty` (incl. `response-template.sty`), `**/*.bst`, `.accept-paper-swarm/**`, the state root, or an NTFS ADS path (`file.tex:stream`) is denied |
| II | Sole `.bib` writer | only `lit-researcher*` may write `*.bib`, and only under `work/04-literature/`; the other 17 roles are denied |
| III | Checkers and critics never touch outputs or `process/` | all 9 `*-checker` roles and `sim-critic*` cannot write `parsed/`, `output/`, `work/02-style/process/**`, `cards/`, `references.bib`, `sections/`, `venue-profile.json`, `pass-{a,b,marked}/build/**`, `response-letter/build/**`, **`work/09-revisions/{working-copy,response-letter,reports,trace}/**`**, `work/deliverables/**`, or `deliverables/**` |
| IV | No self-audit + blind `deai-checker` isolation (with active-style `.md` pinhole) | the 9 non-checker roles cannot write any `audit/`; **`deai-checker` may write only `work/{06-drafts,09-revisions}/audit/deai-*.md` (while auditing both main and Supplementary `.tex` under `working-copy/**/*.tex`), has read-only pinhole access solely to `work/00-intake/active-style-profile.md` (and `aps-runtime-cli.mjs style inject --role deai-checker` emitting `prose` + `figure-table` rules only, never `rebuttal`), and remains physically blocked on `work/00-intake/active-style-profile.json`, `work/blackboard/{author-feedback.jsonl,retro-proposal.json,RETRO_CARD.md}`, `05-outline/**`, `08-reviews/**` (incl. `work/08-reviews/consistency-lock.json`), `09-revisions/revision-contract.json`, `09-revisions/consistency-lock.json`, `09-revisions/baseline/**`, `09-revisions/response-letter/**`, `09-revisions/reports/**`, `09-revisions/trace/**`, `work/{blackboard,00-intake}/author-decisions.json`, `.accept-paper-swarm/**`, `**/handoffs/**`, `**/update-sessions/**`, `**/update-state.json`, `**/install-receipt.json`, external `~/.accept-paper-swarm/**` (plus any `aps-runtime-cli.mjs update` or `aps-runtime-cli.mjs guide` subcommands and Shell flags `--author-decisions`, `--amend-contract`, `--require-plan-approval`, `--chapter-budgets`, `--writing-standards`, `--check-chapter-budgets`), and non-`deai-*` audit files** |
| V | Drafting, revision, delivery & model-switch separation | `draft-writer*` cannot write `09-revisions/**` or `{work/,}deliverables/**`; `paper-reviser*` cannot write `06-drafts/**` or `{work/,}deliverables/**`; `outline-planner` cannot write drafts, builds, revisions or `{work/,}deliverables/**`; **any non-`coordinator` worker calling `swarm{action:"model"}` is physically denied by `PreToolUse` (`pre-tool-write.mjs` & `hook-entry.mjs`) across all 4 hosts, while `action !== "model"` or foreign swarms short-circuit in `< 1 ms`** |

---

## 5. Stop Gate Turn Settlement / Stop 门禁回合结算

`stop-gate.mjs` enforces `isCompletedPriorSwarmWait(steps, idx)` wake boundaries, anti-impersonation (`workerBaseRole === loadedRoleSuffix`), mid-flight **`SCOPE_AMENDMENT_NEEDED` ticket verification** (`settled: 'scope-amendment'` only when a non-empty `work/blackboard/tickets/<role>*amend*.json` or `scenario === "SCOPE_AMENDMENT"` ticket for the requester exists on disk, blocking empty-handed pauses once per turn), and physical non-empty file checks across all **18 `ROLE_CONTRACTS`**, blocking at most once per turn:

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
- **Modular High-Cohesion Submodules & `Wave 0 → Wave 4` Pipeline (`v1.6.0`)**:
  - `paper-tools-cli.mjs` delegates v1.6.0 pure domain logic to **4 zero-circular-dependency internal ESM submodules** under `plugin/hooks/` (unidirectional DAG `paper-tools-cli.mjs -> lib-revision-baseline.mjs -> lib-prose-table-lint.mjs`, preserving all 17 `SUBCOMMANDS` and 51 existing exports):
    1. **`lib-prose-table-lint.mjs`**: linear $O(N)$ (`<100ms` on 60 KB single-line inputs) prose punctuation, caption, table, response-letter, and **all-chapter dual-mode word-envelope** scanners—`M3_prose_data_parens` (3-whitelist enforcement), `M3_prose_paren_density`, `M3_prose_square_brackets`, `M4_prose_slash_abuse`, `M8_entity_font_and_hyphen_consistency`, **`M9_section_word_envelope`** (shared zero-drift net prose counter `countCleanTexWordsLinear` stripping comments/tables/captions/math/algorithms/backmatter/`\appendix`/Supplementary `companionTargets[]`; **Mode A first-write 3-tier waterfall `P1` explicit/`author-decisions.json`/`section-task-cards.json`/`writing-standards/` `> P2` exemplar stats `> P3` `journal` `[150–250 / 750–1350 / 650–1400 / 1100–2600 / 1500–3800 / 180–350]` vs. `conference` `[120–220 / 500–950 / 400–850 / 850–1750 / 1000–2300 / 130–260]`** across all 6 canonical chapters with shard-vs-full granularity; **Mode E revision fixed-ratio envelopes**: `Abstract`/`Conclusion` `±15%` + `Introduction` & all other top-level body `chapters[]` `+25%/-25%`, honoring `REQ.allowSectionWordExpansion` & `chapterWordOverrides`; **3-step gradient severity**: `> maxWords` `error`, `[floor(0.75*minWords), minWords)` `warning` / `--strict-concise` `error`, `< floor(0.75*minWords)` `error` + A/B/C Option-HITL conflict resolution; plus `M9_figure_width_shrinkage`), `T3_caption_conciseness` (single-sentence, 0-paren, 0-bracket, 0-`\cite`, with `--allow-caption-parens` subfigure opt-in), `T4_extreme_tabular_resizebox` (`< 6.2 pt` error while keeping 4-column narrow tables at `T4_unconditional_tabular_resizebox` warning), `T11_table_cell_clutter`, `T12_draft_float_lock_toggle` (`\inlinefloatstrue` / `endfloat` / `>=4` `[H]` floats), strict `RL-9` inline `...` smearing block (`splitExcerptParagraphBlocksStrict`), `RL-3b` (`.pdf/.py/.csv` asset names, bare BibKeys, bare `\label`), and `RL-6e` (`!`, colloquialisms, bare `RGB(...)`, blunt citation rejections).
    2. **`lib-revision-baseline.mjs`**: Wave 0 `discoverWritingStandardsPackage` (strict CSO L1 parent probe guard unless `--allow-external-input`), `discoverCompanionTexTargets` (standalone Supplementary Material / Appendix `.tex`), `extractBaselineStyleProfile` (`baseline-profile.json` + `baseline-style-profile.json`, sharing `extractManuscriptSectionMetricsLinear` for **0 word-count drift** across all 6 canonical `sections` + reading-order top-level body `chapters[]`), `validateConsistencyLockSchema` (6 canonical mappings), dual-layer `revision-scope-audit` out-of-anchor zero-residual reduction (`compileConsistencyTransformRules` / `isOutOfAnchorDiffConsistencyWhitelisted`), and **unplanned-edit & mid-flight scope-amendment approval engines (`lookupApprovedAuthorDecision`, `validateContractPlanApprovals` for `revision-init --require-plan-approval` `[PLAN_APPROVAL_MISSING]`, and `applyAtomicContractAmendment` for `revision-init --amend-contract` `[AMENDMENT_MISSING_AUTHOR_APPROVAL]` preserving in-flight `working-copy/` with 0-byte loss, SHA-256 hash-chained `amendmentHistory[]`, `origin: "author_approved_unplanned"` `RL-12` response-letter exemption, and `stage-deliverable` `authorApprovalAudit` traceability)**.
    3. **`lib-aux-bridge.mjs`**: deterministic `main.aux` (recursive `\@input{*.aux}`) + `.bbl` parser generating `hyperref`-safe 5-tuple `manuscript-aux-labels.tex` (loaded via `\InputIfFileExists{manuscript-aux-labels.tex}{}{}` in `response-letter/main.tex` with **0 bytes changed in `response-template.sty`** and dangerous `\write18` TeX primitive rejection at exit code `2`), preserving dual-format `.tex` + `response-to-reviewers.pdf` + `response-to-reviewers.md` deliverables, plus `copyOrWritePdfWithLockFallback` / `renderLockedPdfRecoveryBanner` for Windows PDF reader lock (`EBUSY`/`EPERM`/`EACCES`) `<stem>.latest.pdf` fallback.
    4. **`lib-pdf-geometry.mjs`**: pure Node `inspectPdfPhysicalGeometry` (wired into `log-audit --pdf`) inspecting bounded `FlateDecode` streams and `/ObjStm` dictionaries for `/Subtype /Type3` bitmap fonts (`type3FontCount === 0`), table minimum effective rendered font size (`minTableEffectiveFontPt >= 6.2 pt`), left-aligned caption-to-table edge offset (`|dx| <= 1.0 pt`), and side-by-side dual-table top-rule collinearity (`|dy| <= 0.5 pt`).
  - **Mode E `Wave 0 → Wave 4` pipeline**: Wave 0 baseline + `writing-standards/` + `companionTargets[]` + model lock → Wave 1 full-library 1:1 literature audit (`--preserve-keys`, paywall `UNVERIFIABLE` → Option-HITL #1) + baseline code operator reconciliation + sealed `consistency-lock.json` & `v1.2` contract → Wave 2 disjoint main/supplement editing + `manuscript-aux-labels.tex` true-numbering dual-format response letter → Wave 3 `revision-checker` ∥ blind `deai-checker` ∥ read-only Round-2 `sim-critic` (`#14E`, Option-HITL #2) → Wave 4 `\inlinefloatsfalse` production build + `log-audit --pdf` geometry probe + `.latest.pdf` lock-resilient `stage-deliverable`.
- **Flow 5 (`v1.4.0` → `v1.6.0`) — Mode E Contract-Scoped Revision, Pure-Blue Marked PDF & Dual-Color Response Letter**:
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
3. `hooks.json` at plugin root (`PreToolUse` grouped `{ matcher, hooks[] }`; `Stop` and `PreInvocation` flat handler arrays) with `< 5ms` foreign-session fast path (`< 0.5ms` on `pre-prompt-update.mjs`).
4. Zero personal home-directory path literals anywhere under `plugin/` (including `.tex` and `.sty` assets).
5. All **19 skills (`1 + 18`)**, `brief-templates.md`, `collaboration-playbooks.md`, and all **6 shared reference manuals** (incl. `reviewer-response-playbook.md` and `review-judgment-guide.md`) exist, match folder names, and avoid `gstack-swarm` role collisions (`^(pm-|qa-|reviewer)`).
6. Built-in `plugin/assets/templates/response-letter/` integrity: `template-manifest.json` + all 7 declared files exist and are non-empty, `response-template.sty` byte SHA-256 matches `manifest.stySha256`, `response-template.sty` contains zero plugin-slug literals (`scaffold`-safe), and zero binary `.pdf/.png/.jpg` or `.ps1` leftovers exist under the template directory.
7. **3-Color DFS 0-Cycle Hooks DAG & One-Way Layering Purity (`validateHooksArchitectureContract`, `v1.7.0–v1.9.0`)**: recursively parses all static `import`/`export ... from` and dynamic `import('./...')` edges across `plugin/hooks/**/*.mjs`, asserting `CYCLES: []`, forbidding any domain/core/adapter module from upward-importing CLI or hook entrypoints (`*-cli.mjs`, `hook-entry.mjs`, `pre-prompt-update.mjs`, `pre-tool-write.mjs`, `stop-gate.mjs`), enforcing pure dependency allowlists on `lib-workflow-guide.mjs`, `lib-self-update.mjs`, `pre-prompt-update.mjs`, `lib-swarm-diagnostics.mjs`, `lib-style-profiles.mjs`, and `lib-retro-audit.mjs`, and checking `HOOK_MODULE_LINE_CEILINGS` to prevent God-file regressions.
8. **5-Registry 18-Role SSOT Parity (`validateRoleRegistryParity`, `v1.7.0`)**: asserts exact set equality across `PAPER_SWARM_ROLES`, `DEFAULT_OWNERSHIP`, `stop-gate.mjs` `ROLE_CONTRACTS`, `plugin/skills/<slug>-<role>/SKILL.md`, `scripts/build-targets.mjs` `ROLE_SUMMARIES` & `ROLE_LIMITS`, and `examples/swarm-ownership.example.json`.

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

## 10. Multi-host Layer (`v1.5.0` → `v1.9.0`) / 多宿主层

`plugin/` 仍是 Antigravity 插件本体和唯一源。`v1.5.0` → `v1.9.0` 在保持上述全部 Antigravity 原生 `/swarm` 行为零回归的前提下，构建了分层多宿主零信任、极速自更新与智能迎宾导航架构：

- **构建期宿主编译（`scripts/build-targets.mjs` & `scripts/validate-targets.mjs`）**：保持 `plugin/` 原文不变，编译输出 `dist/{claude-code,codex,gemini-cli}/accept-paper-swarm/`（`aps-bundle.json` 含 40 位 `gitCommitSha`、`remoteUrl`、`sourceRepoDir`）时通过 `rewriteSkillForHost()` 确定性改写暂存路径（`work/.scratch/<role>/`）、宿主工具名、`swarm{action:"model"}` 宿主无关表述与文件看板/交付返回规程，移除 `open_board`、`swarm_pane`、`swarm_wait`、`Append: true` 与 `#19 monitor`，递归拷贝整个 `plugin/hooks/`（含 `pre-prompt-update.mjs`、`lib-workflow-guide.mjs` 与其余 `lib-*.mjs` 子模块），在 Claude Code `hooks/hooks.json`（`UserPromptSubmit`）与 Gemini CLI `hooks/hooks.json`（`BeforeAgent`）同步注册提问前钩子，用 `ROLE_SUMMARIES` 18 角色精简字典替代脆弱正则，并由 `validate-targets.mjs`（含 `hooks/lib-workflow-guide.mjs` 打包核验、`checkPrePromptHook`、TOML 语法解析与 `--with-cli` 官方严格校验）断言零残留。
- **统一钩子协议、提问前极速查更、Shell 守卫与跨宿主盲读（`hooks/pre-prompt-update.mjs`、`hooks/core/`、`hooks/adapters/`、`hooks/hook-entry.mjs`）**：
  - `pre-prompt-update.mjs` 独立承载四宿主 100% Fail-Open 提问前钩子（Antigravity `PreInvocation`、Claude Code `UserPromptSubmit`、Codex `.codex/hooks.json` `UserPromptSubmit`、Gemini CLI `BeforeAgent`），与 Fail-Closed 工具守卫 `hook-entry.mjs` 物理分离，确保无关会话 `< 0.5 ms` 退出且断网/坏输入绝不卡死聊天框；
  - `hook-entry.mjs` 统一支持 `pre-tool`、`subagent-start`、`subagent-stop`、`stop`、`teammate-idle`、`task-completed` 六类事件；
  - `lib-swarm-scope.mjs` 采用宿主无关 `isReadOperation(op, toolName)` 驱动 `deai-checker` 跨宿主物理盲读隔离（含拦截 `work/blackboard/board.jsonl`、他人 `work/.scratch/**`、`handoffs/**`、`update-state.json`、`install-receipt.json` 与根目录全盘 `Grep`/`Glob`），并导出 `CONTROL_PLANE_GLOBS`（`.codex/**`、`.claude/**`、`.gemini/**`、`.cursor/**`、`.opencode/**`、`.github/hooks/**`，刻意排除 `.gstack/**` 保持兄弟集群共存）；
  - `core/shell-guard.mjs` 拦截 `Bash` / `PowerShell` / `run_shell_command` 写重定向、破坏命令、内联脚本越权写以及非总控 `aps-runtime-cli.mjs update <upgrade|snooze|handoff-consume>`（`FORBIDDEN_WORKER_SELF_UPDATE_ACTION`）与 `aps-runtime-cli.mjs guide init-folders`（`FORBIDDEN_WORKER_GUIDE_ACTION`，含 `--json guide init-folders` 前置 flag 漂移防护）调用，对 `deai-checker` 执行严格白名单模式（禁用一切 `update` 与 `guide` 子命令）；无法解析目标路径的写工具载荷默认 Fail-Closed；非 `aps-*` 代理（`other-agent`）在活跃运行期同样受与角色无关的不变量与 Shell 守卫约束。
- **分片 `-k` 身份缓存（`core/identity.mjs`）**：按 `APS_ROLE` > 会话登记 > `<neutralStateRoot>/sessions/agent-<agentId>.json` > `PreToolUse(Agent)`+`SubagentStart` FIFO > `agentTranscriptPath`/`transcriptPath` 首部 > `last_assistant_message` > 基础 `agent_type`/`teammate_name` 顺序恢复具体分片（如 `style-builder-1`、`paper-reviser-2`），使分片交付门禁与 Mode E 单文件锁在写前实时生效。
- **运行时 CLI 与 TCB 封存（`hooks/aps-runtime-cli.mjs` & `hooks/paper-tools-cli.mjs`）**：提供 `update`（5 子动作）、`guide`（3 子动作：`intake | next | init-folders`）、`style`、`doctor`、`diagnose`、`retro`、文件看板（`MENTION_RE` 支持中文标点与反引号）、`role-gate`、`snapshot --backup-work [--keep N]` / `snapshot prune`、`ownership-audit --strict --revert --revert-soft`（含符号链接与 `active-run.json` 篡改检测、Windows `EXDEV`/`EPERM` 隔离回退）、多宿主分发 `workspace-hooks`（Codex 含 `UserPromptSubmit` 与 PowerShell 单引号安全 `commandWindows`），以及 `revision-init --seal-contract-from <draft>` 原子封存只读 TCB 合同与 `resolveSafeRenderDir` Zone 1 收紧 + Zone 2b `<neutralStateRoot>/scratch/**`。
- **无头编排器与统一 40 位回执安全安装器（`orchestrator/`、`scripts/install.mjs`、`install.ps1`、`install.sh`）**：共用 `orchestrator/lib/proc.mjs` 的 `resolveCommand` / `quoteForShell` / `spawnCliSync` 解包 Windows npm/pnpm/volta/scoop `.cmd` 垫片；三大全局安装器统一在 `~/.accept-paper-swarm/install-receipt.json` 记录 `version: "1.9.0"`、40 位 `gitCommitSha`、7 位 `gitCommit`、`remoteUrl` 与 `sourceRepoDir`（严守 K7：`--workspace` 局部 Antigravity 安装与 `--dry-run` 绝不写 `~/.accept-paper-swarm`）；`aps-swarm` 在 `doctor` 与 `run` 启动时 `< 1 ms` 零网络输出本地查更缓存状态摘要。

| 宿主 | 提问前查更与交接单认领 | 写前角色锁、Shell 守卫与盲读 | 交付门禁 | 钩子位置与最低版本 |
| :--- | :--- | :--- | :--- | :--- |
| Antigravity | `PreInvocation` (`pre-prompt-update.mjs`) | transcript 身份 + 盲读 | Stop（本文第 5 节） | `plugin/hooks.json` |
| Claude Code | `UserPromptSubmit` (`--host claude-code`) | `PreToolUse(Write\|Edit\|MultiEdit\|NotebookEdit\|Bash\|PowerShell\|Read\|Grep\|Glob\|Agent\|swarm\|mcp__.*__swarm)` + `SubagentStart` 分片缓存 | `SubagentStop` / `Stop` / Agent Teams（`TeammateIdle`、`TaskCompleted` exit 2） | 插件 `hooks/hooks.json`（exec-form，需 `>= 2.1.139`）；18 内部角色 skill 设 `user-invocable: false`，代理设 `disallowedTools` + `maxTurns` |
| Codex CLI | `UserPromptSubmit` (`--host codex`) | `PreToolUse(Bash\|apply_patch\|Edit\|Write\|swarm\|mcp__.*__swarm)` + `transcript_path` 分片缓存 | `SubagentStop` | 工作区 `.codex/hooks.json`（需 `>= 0.173`，建议加入 `.gitignore`；插件自带钩子不被 CLI 加载） |
| Gemini CLI | `BeforeAgent` (`--host gemini-cli`) | `BeforeTool(write_file\|replace\|read_file\|grep_search\|glob\|run_shell_command\|swarm\|mcp__.*__swarm)`（原生为角色无关不变量，`aps-swarm` 会话登记后升级完整角色锁） | 原生由总控调用 `role-gate`；无头走 `AfterAgent` | 扩展 `hooks/hooks.json`（`${extensionPath}`）；代理设 `max_turns` / `timeout_mins` / 精简 `tools` |
| `aps-swarm` | `< 1 ms` 0-network `inspectSelfUpdateCacheForDoctor` | `APS_ROLE` + 完整 Shell/盲读守卫 | 每轮 `role-gate` + 自动续跑 | 继承所用宿主（Claude `--plugin-dir`；Codex `-C`/`--sandbox` 先于 `resume`、`-i` 后于 `resume` + `network_access=true` + `--add-dir`；Gemini `--skip-trust -e`） |

所有宿主共用同一道主防线：每个波次的 `snapshot --backup-work` / `ownership-audit --strict --revert --revert-soft`（SHA-256 对比，HARD/SOFT 违规均可自动回滚或隔离）。完整设计与冻结接口契约见 [docs/specs/multi-host-arch.md](./docs/specs/multi-host-arch.md)、[docs/specs/v1.8.0-github-update-check-arch.md](./docs/specs/v1.8.0-github-update-check-arch.md) 与 [docs/specs/v1.9.0-workflow-guide-arch.md](./docs/specs/v1.9.0-workflow-guide-arch.md)。

---

## 11. `v1.7.0`–`v1.9.0` Acyclic Hooks Module DAG & `aps-runtime-cli.mjs` Six Governance Subcommands / 无环模块依赖图与六大治理子命令

### 11.1 Strict Unidirectional Acyclic Dependency Graph (`CYCLES: []`)

`validate-plugin.mjs` enforces a strict three-tier unidirectional DAG across `plugin/hooks/**/*.mjs` (Entry → Domain → Core, with `lib-swarm-scope.mjs` having zero local imports):

```mermaid
flowchart TD
    subgraph Entry["Entry Layer (may import Domain/Core; never imported by lower layers)"]
        PPU["pre-prompt-update.mjs<br/>4-host Fail-Open pre-prompt update & handoff hook"]
        RT["aps-runtime-cli.mjs<br/>update / guide / style / doctor / diagnose / retro facade"]
        PTC["paper-tools-cli.mjs<br/>17 academic subcommands + telemetry hook"]
        HE["hook-entry.mjs"]
        PTW["pre-tool-write.mjs"]
        SG["stop-gate.mjs"]
    end
    subgraph Domain["Domain Layer (v1.6.0 - v1.9.0 pure ESM submodules)"]
        WFG["lib-workflow-guide.mjs"]
        UPD["lib-self-update.mjs"]
        RETRO["lib-retro-audit.mjs"]
        STYLE["lib-style-profiles.mjs"]
        DIAG["lib-swarm-diagnostics.mjs"]
        RB["lib-revision-baseline.mjs"]
        PTL["lib-prose-table-lint.mjs"]
        AUX["lib-aux-bridge.mjs"]
        GEOM["lib-pdf-geometry.mjs"]
    end
    subgraph Core["Core Foundation Layer"]
        ID["core/identity.mjs"]
        RS["core/run-state.mjs"]
        CW["core/codex-workspace.mjs"]
        SHG["core/shell-guard.mjs"]
        HP["core/host-profile.mjs"]
        SCOPE["lib-swarm-scope.mjs (zero local imports)"]
    end
    PPU --> UPD & ID & RS & HP & SCOPE
    RT --> WFG & UPD & PPU & RETRO & STYLE & DIAG & CW & SG & PTW & RS
    PTC --> DIAG
    PTC --> RB --> PTL
    PTC --> AUX
    PTC --> GEOM
    HE --> PTW & SG & DIAG & RS & SHG
    PTW --> DIAG
    SG --> DIAG & RS
    WFG --> RS & HP & SCOPE
    UPD --> HP & SCOPE
    RETRO --> STYLE & DIAG & RB & RS & HP & SCOPE
    STYLE --> RS & HP & SCOPE
    DIAG --> HP & SCOPE
    CW --> SCOPE
    ID --> HP & SCOPE
    RS --> HP & SCOPE
    SHG --> HP & SCOPE
    HP --> SCOPE
```

### 11.2 Six `aps-runtime-cli.mjs` Governance Subcommand Families (`v1.7.0` → `v1.9.0`)

1. **`guide <intake|next|init-folders>` (`lib-workflow-guide.mjs`, `v1.9.0`)**:
   - **`< 50 ms` Pure Read-Only 9-Slot Workspace Intake & Zero-Secret Boolean Environment Probe**: `guide intake` imports zero subprocess or network modules (`0` `spawnSync`, `0` sockets, `0` disk writes), scanning `src/`, `results/` & `data/`, `inputs/notes/`, `inputs/exemplars/` & `inputs/writing-standards/` (`hotReusable`), `inputs/template/`, `inputs/my-paper/` & workspace `.tex/.bib`, `inputs/review-comments*`, `deliverables/`, and `author-styles` under bounded depth/entry caps while skipping symlinks and excluding `inputs/README-素材摆放指南.md` (`skeletonInitialized: true`, zero false-positive notes); `probeGuideEnvironment` reports `openalexApiKeyConfigured`, `firecrawlConfigured`, and `xelatex/pdflatex/latexmk/bibtex` strictly as booleans (never reading credential contents or echoing any key character/mask/length/hash) with plain-language free CrossRef/OpenAlex/ar5iv/Unpaywall & Overleaf `.tex` fallback reassurance, routing veterans via `READY_DIRECT` (`<= 2` lines, 0 popups) and beginners via `NEEDS_ONBOARDING` (`(Recommended) A / B / C`);
   - **`'wx'` Symlink/Junction/ADS-Safe Folder Skeleton & Dual-Layer `FORBIDDEN_WORKER_GUIDE_ACTION` Lock**: `guide init-folders` walks `<cwd>` and every target segment via `fs.lstatSync` (blocking symlinks/NTFS Junctions with `SYMLINK_ESCAPE_BLOCKED` exit `1` and Windows ADS/reserved device names with `UNSAFE_CWD_PATH` exit `2`), creates missing Mode A–E empty input folders (never touching `deliverables/` or `work/`), non-destructively records regular-file collisions in `skippedFileCollisions[]`, and writes `inputs/README-素材摆放指南.md` exclusively via `fs.openSync(..., 'wx', 0o644)` (**100% zero overwrite/deletion**); non-coordinator workers are blocked from `guide init-folders` and blind `deai-checker` is blocked from all `guide` actions across both `aps-runtime-cli.mjs` and `core/shell-guard.mjs` (`touchesGuideCli`);
   - **Deterministic `<= 6`-Line Jargon-Free 7-Node × 4-Host Next-Step Cards**: `guide next` resolves the exact host wakeup prefix (`/swarm 启动 accept-paper-swarm`, `$accept-paper-swarm`, `/accept-paper-swarm:start`, `/accept-paper-swarm`) and renders all 7 conversation-end nodes (`NODE_1_INTAKE`, `NODE_2_IN_PROGRESS`, `NODE_3_COMPLETED_B`, `NODE_4_COMPLETED_C`, `NODE_5_COMPLETED_A`, `NODE_6A/6B_COMPLETED_D`, `NODE_7_COMPLETED_E`, including Overleaf hand-edited `.bib` Mode D re-audit warnings and `--asking-question` duplicate suppression) under hard exit checks for `1 <= lineCount <= 6` and `findBannedUserJargon === []`.
2. **`update <check|upgrade|snooze|handoff-status|handoff-consume>` (`lib-self-update.mjs` + `pre-prompt-update.mjs`, `v1.8.0`)**:
   - **4-Host Fail-Open Pre-Prompt Hook & `< 0.5 ms` 4-Gate Short-Circuit**: `pre-prompt-update.mjs` skips 18 background workers / `<SYSTEM_MESSAGE>`, yields to sibling swarms (`/gstack-swarm`, `/eureka-research-swarm`), auto-claims valid `<stateRoot>/handoffs/<sha256(canonicalCwd)>.json` handoffs on fresh conversations or explicit `"继续"`/`"continue"` resume prompts, and runs `checkRemoteUpdateFast` at most once per conversation (`<stateRoot>/update-sessions/<host>-<hash>.json`), guaranteeing `exit 0` empty output on malformed JSON, read-only disks, or offline networks;
   - **Dual Cache, `1200 ms` Non-Interactive `git ls-remote`, `aheadOfRemote` & 7/40-Char SHA Parity**: `validateSafeGitRemoteUrl` blocks `-oProxyCommand`, `ext::`/`fd::` RCE, remote SMB `file://host/share`, and symlinks; `~/.accept-paper-swarm/update-state.json` serves 15m positive hits and 3m negative backoff hits in `< 1 ms` (0 subprocesses); `git merge-base --is-ancestor` suppresses false alarms on local ahead-of-remote dev commits; `commitsCompatible` aligns legacy 7-char `gitCommit` receipts with 40-char `gitCommitSha`; `APS_SELF_UPDATE_CHECK=0` and `NODE_TEST_CONTEXT` short-circuit in `< 0.05 ms` with 0 public-network calls and 0 real-HOME writes;
   - **Receipt-Targeted Safe Self-Upgrade, `0600` Redacted Handoff & SSRF-Safe Loopback Continuation**: coordinator-only `update upgrade` (dual-blocked for workers via `FORBIDDEN_WORKER_SELF_UPDATE_ACTION`) enforces `DIRTY_DEV_REPO_PROTECTED` on custom `--src-dir`, syncs `~/.accept-paper-swarm/src`, runs `scripts/install.mjs --force-reinstall` strictly for hosts marked `installed: true` in `install-receipt.json` (plus active workspace `.agents/` & `.codex/hooks.json`), verifies `--doctor` while preserving `styles/` & `diagnostics/`, writes $O(N) < 100\text{ms}$ credential-redacted `0600` handoffs (15m TTL, `wx` `.lock` single-claim, `originSessionKeys` anti-swallow), and invokes `validateLoopbackLsAddress`-checked (`127.0.0.1` / `localhost` / `[::1]`) Antigravity `CreateConversation` with seamless `pending-handoff` fallback.
3. **`style <list|show|create|select|inject|export|import|clone|set-default|delete|rollback>` (`lib-style-profiles.mjs`, `v1.7.0`)**:
   - Dual-tier discovery across read-only project `<cwd>/inputs/author-styles/*.style.json` (Zone 1) and global `~/.accept-paper-swarm/styles/*.style.json` (auto-mirrored to readable `<id>.md`; sandbox-isolated via `APS_STYLES_HOME` / non-default `SWARM_STATE_ROOT` / `NODE_TEST_CONTEXT` so tests never touch real `~/.accept-paper-swarm/`);
   - Pre-write 3-state selection in **Modes A / C / E** (after Step 0.0 update check and Step 0.1 `guide intake`, silent bypass in **Modes B / D**; executed before `run start` on non-Antigravity hosts) freezes a TCB-sealed snapshot to `work/00-intake/active-style-profile.{json,md}`, while `style inject --role <role>` synchronizes the 12 roles in `STYLE_SCOPE_ROLE_MATRIX` (`deai-checker` receives `prose` + `figure-table` only, zero `rebuttal`);
   - **5 deterministic anti-bloat locks**: `0`-rule clean start (`create`), `<= 90`-char single-line 1-sentence cap, bigram/topic-slot duplicate interception forcing in-place `UPDATE` (`STYLE_DUPLICATE_TOPIC_MUST_UPDATE`), `DELETE` + `detectGraduatedLintOverlap` hints against built-in `M3/M4/T3/T4/T11/RL-3b/6e/9` linters, and `<= 15` rules ceiling with 20-generation `snapshots/<id>/gen-NNN.style.json` 1-second `rollback` + zero-privacy (`STYLE_PRIVACY_VIOLATION`) and zero-paper-spoiler (`STYLE_PAPER_SPECIFIC_SPOILER`) guards.
4. **`doctor [--cwd <ws>] [--json]` & `node scripts/install.mjs --doctor` (`lib-swarm-diagnostics.mjs`, `v1.7.0`–`v1.8.0`)**:
   - `< 200 ms`, `0` network subprocesses, `0` tokens across **7 checks**: compares 40-char/7-char `install-receipt.json` (`aps-install-receipt/1`) against live Antigravity, Claude Code, Codex, and Gemini CLI bundles via `commitsCompatible` to catch `HOST_VERSION_TEAR` (printing exact `--force-reinstall` commands), probes in-process `PreToolUse` + `pre-prompt-update.mjs` `< 5 ms` no-op pass-through (`HOOK_CONNECTIVITY`), verifies `response-template.sty` SHA-256, checks TeX/PDF `PATH` binaries, validates `styles/` & `diagnostics/` health, and inspects local `update-state.json` (`SELF_UPDATE_CACHE`: `UP_TO_DATE / UPDATE_CACHED / SNOOZED / AHEAD_OF_REMOTE / OFFLINE_BACKOFF / UNCHECKED`).
5. **`diagnose <status|latest|backlog|ack|report>` (`lib-swarm-diagnostics.mjs`, `v1.7.0`)**:
   - Silent-until-broken `D1..D8` runtime blackbox (`< 1 ms` hot-path overhead; 1st-round lint `REVISE` produces 0 files, escalating to `D3` `GATE_RETRY_FRICTION` only on `>= 2` consecutive failures on the same rule/target and resetting on pass; inline `[swarm-bug: ...]` board posts record `D8`);
   - 3-stage redaction (`redactManuscriptDiagnosticText` + `extractPayloadKeySkeleton`) strips home paths/API keys, retains only JSON key skeletons on `D7`, and scrubs unpublished paper titles/excerpts (`deliverables/<paper-bundle>/...`) before 12-char fingerprint-deduped dual writes to `.accept-paper-swarm/diagnostics/SWARM_BUG_REPORT.md` and `~/.accept-paper-swarm/diagnostics/latest.md`.
6. **`retro <feedback|harvest|propose|mark-yielded|apply|skip|policy>` (`lib-retro-audit.mjs`, `v1.7.0`)**:
   - Harvests 5 real workspace signal sources (`author-feedback.jsonl`, `author-decisions.json`, `REVISE`/`D3` friction, `SCOPE_AMENDMENT` tickets, `D1..D8` incidents; optional read-only `@critic-checker` condensation draft at `work/08-reviews/audit/retro-draft.json`), rendering a `<= 45`-line jargon-free `work/blackboard/RETRO_CARD.md` (0 files ever copied into `deliverables/`) and updating cross-paper `~/.accept-paper-swarm/diagnostics/optimization-backlog.{json,md}`;
   - Enforces dual governance locks: non-coordinator workers are blocked (`FORBIDDEN_WORKER_RETRO_ACTION`), and default `manual` mode blocks same-turn unapproved self-application (`SELF_APPROVAL_SAME_TURN_BLOCKED`) until coordinator turn-end or an approved `decisionId` in TCB `author-decisions.json` unlocks `retro apply --choice A|B|C --decision-id <DEC-ID>` (read-only `inputs/author-styles/` profiles safely promote to global `styles/` on Choice A without touching `inputs/`). Upgrades and uninstallers permanently preserve `~/.accept-paper-swarm/{styles,diagnostics}/`.
