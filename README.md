# Accept Paper Swarm (`antigravity-accept-paper-swarm`)

> **Academic paper writing, 300 DPI PDF-to-Markdown, writing-standard distillation, BibTeX verification & Wave 0–4 dual-layer LaTeX revision + true-numbering dual-format response-letter swarm for Google Antigravity 2.0 — with pre-use fast GitHub update check + 1-click safe self-upgrade & `0600` redacted task handoff auto-resume, `< 50 ms` read-only smart workspace intake + zero-overwrite guided folder skeleton & `<= 6`-line 7-node next-step navigation cards, hot-swappable personal style profiles, 3-layer silent architecture self-check, and post-delivery dual-track retro across Claude Code, OpenAI Codex CLI, Gemini CLI, and `aps-swarm`**
> **全流程学术论文写作与 `Wave 0 → Wave 4` 限域返修集群：五大同源净室模式 · 每次使用前极速 GitHub 更新检查 + 一键定向自升级与 15 分钟 `0600` 脱敏交接单无缝续跑 · `< 50 ms` 开局智能迎宾素材盘点（零明文环境定心丸 + 零覆盖一键建空文件夹骨架）与全 7 节点 `<= 6` 行下一步推荐导航卡 · 可热插拔个人写作风格包（`<=15` 条一句话铁律） · 三层静默架构自检（`doctor` + `D1–D8` 黑匣子） · 收官极简双轨复盘 · 每 `<=10` 页 300 DPI 分片盲核 · 双层范围锁 + 纯蓝对比 PDF + `main.aux` 真编号双格式审稿回信**

[![CI](https://github.com/cxbrucewayen/antigravity-accept-paper-swarm/actions/workflows/ci.yml/badge.svg)](https://github.com/cxbrucewayen/antigravity-accept-paper-swarm/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-orange.svg)](./LICENSE)
[![Node](https://img.shields.io/badge/Node.js-%3E%3D20-339933.svg)](https://nodejs.org/)
[![Version](https://img.shields.io/badge/version-1.9.0-0F766E.svg)](./package.json)
[![Roles](https://img.shields.io/badge/agents-1%20coordinator%20%2B%2018%20specialists-6D28D9.svg)](#3-stages-9-groups-18-roles--阶段-9-组-18-个专职角色)

---

## 1. Overview & Five Co-Origin Modes / 项目定位与五大同源模式

**English.** Turning source code, CSV tables, figures, and exemplar PDFs into an acceptance-grade LaTeX manuscript—or distilling exemplar PDFs into verbatim Markdown and reusable domain writing standards, auditing `.bib` files, or executing strictly scoped advisor/reviewer manuscript revisions with a point-by-point XeLaTeX response letter—is where single-agent loops fail: flattened equations, skipped table rows, visual attention dilution across dozens of page images, copied exemplar sentences, invented references, drifted metrics, out-of-scope edits to untouched paragraphs, patch-disclaimer prose leaked into manuscript body text, desynchronized response-letter excerpts, and tampered `.cls/.sty` templates. Accept Paper Swarm splits the work across **1 coordinator + 18 specialist agents** backed by **17 zero-dependency deterministic CLI subcommands** on Antigravity's native `/swarm`, powering **five clean-room modes** from one shared architecture:

**中文。** 将源码、CSV 表格、实验图与顶刊范文 PDF 转化为可投稿的 LaTeX 论文，或单独批量高保真转写 PDF、提炼跨项目复用的领域写作标准包、核查存量 `.bib`、按导师/审稿人意见做严格限域返修与双色审稿回信闭环，是单智能体最容易翻车的场景：公式降维丢失上下标、偷懒省略大表、单会话连看几十张大图导致视觉注意力涣散、照抄范文原句、捏造文献、抄错小数点、顺手乱改未授权章节、把 *"As suggested by Reviewer 2"* 补丁腔写进论文正文、回信摘录与终版 `.tex` 脱节、偷改官方 `.cls/.sty` 模板。本插件基于 Google Antigravity 2.0 原生 `/swarm`，以 **1 个总控 + 18 个专职角色 + 17 个零依赖确定性 CLI 子命令**驱动**五大同源净室运行模式**：

| Mode / 模式 | Deliverable / 净室成品输出 | Core Pipeline / 核心闭环 |
| :--- | :--- | :--- |
| **Mode A · Full Paper Writing**<br>全流程写新论文 | `deliverables/<Initial Title> paper/` + `paper-delivery.md` + `terminology-glossary.md` | Exemplar PDF 300 DPI sharded parse & blind check (or **instant hot reuse of `inputs/writing-standards/`**) → per-chapter `0—7` style pack → code/CSV `frozen-metrics.json` → verified Google Scholar `.bib` → **Stage 2b shift-left outline pre-review** → parallel drafting with **minimum context slicing (`sections/std-XX-*.md`)** & dual-gate check (`draft-checker` ∥ blind `deai-checker`) → official LaTeX Pass A/B → ICLR 12-cat + 25-domain blind review → surgical revision → `stage-deliverable --mode paper`. |
| **Mode B · Batch PDF → High-Fidelity MD**<br>批量 PDF 高保真转 MD | `deliverables/pdf-markdown/<pdfSlug>/` + `ocr-verification-summary.md` | `pdf-probe --mode pdf-markdown` → zero-translation verbatim transcription (`<=25`p extract chunks, `>10`p `visualOcrSubShards[]`, full tables & `$...$`/`$$...$$` math) → **1 dedicated `pdf-checker-1..V` per `<=10` pages at 300 DPI** (`page_NNN.png`) + dirty-page SHA-256 fingerprint lock + `--check-audit-coverage` 100% PASS merge → `stage-deliverable --mode pdf-markdown` (chapter slices `00..NN` + `.full.md` + `.layout.json`, zero `cache/` or `shards/` leak). |
| **Mode C · Reusable Writing Standards Pack**<br>提炼按章写作标准包 | `deliverables/writing-standards/` (`sections/std-*.md`, `std-cross-check.md`, `domain-terminology.md`, optional `exemplars-md/`) | Verified exemplar MDs → `style-builder` (or `-1..C` shards) isolating `work/02-style/process/` from `output/`, producing `0—7` eight-column `sections/std-*.md` (`OPTIONAL_REFERENCE_ONLY`, `[SLOT]` skeletons separated from `<=35`-word coordinated examples, verb collocation dual-check, 3-state `TERM-XX` glossary, quarantine blacklist) & 4-column `std-cross-check.md` → 6-engine `style-lint` + `style-checker` → `stage-deliverable --mode writing-standards` (`--no-exemplars-md` optional; 100% strips `process/**` & `audit/**`). Drop into any future project's `inputs/writing-standards/` to reuse! |
| **Mode D · Existing `.bib` + Manuscript Audit**<br>存量 `.bib` 文献专项体检 | Updated `references.bib` + `.bib.bak` + `lit-check.md` | `<1s` `citation-map` (`\input` tree, `±2` sentences, `hasQuote`/`hasNumber`, `0.6` style inference) → parallel `lit-researcher-1..K` (`lit-lookup` + Tier-2 full text) + `lit-checker` blind gate → `--preserve-keys --preserve-order --backup` & 5-state mathematical conservation (`✅ + ⚠️ + ❌ + 🚫 + 📎 === N`). |
| **Mode E · Scoped Paper Revision & Dual-Color Response Letter (`paper-revision`)**<br>导师/审稿人 `Wave 0–4` 双层限域返修与双格式真编号回信闭环 | `deliverables/<source>_revision_<timestamp>/` (`<stem>_revised.pdf`, `[review]` `<stem>_marked_for_reviewers.pdf`, `response-to-reviewers/*.tex` + `response-to-reviewers.pdf` + `response-to-reviewers.md`, optional Supplementary PDFs) + `revision-changelog.md` + `revision-delivery.md` | **Wave 0** `revision-init` (SHA-256 baselines + auto `writing-standards/` & `companionTargets[]` discovery + `baseline-profile.json` + `PreToolUse` worker model-switch lock) → **Wave 1** full-library 1:1 literature check (`--preserve-keys`, paywall `UNVERIFIABLE` → Option-HITL #1) + baseline code operator audit + `critic-checker` `consistency-lock.json` & `v1.2` dual-layer contract → **Wave 2** disjoint main & supplement `paper-reviser-2..P` + `paper-reviser-1` spine (`±15%` Abstract/Conclusion envelope + `manuscript-aux-labels.tex` true-numbering dual-format response letter) → **Wave 3** `revision-scope-audit` (dual-layer lock) + `manuscript-lint` + `response-letter-lint` (`RL-1..RL-12` incl. `RL-3b`/`RL-6e`, zero inline `...` smearing) + blind `deai-checker` + read-only Round-2 `sim-critic` (`#14E`, Option-HITL #2) → **Wave 4** `\inlinefloatsfalse` production build + `marked-manuscript` + `log-audit --pdf` (`>=6.2pt`, `|dx|<=1pt`, `|dy|<=0.5pt`, `Type3=0`) + Windows `EBUSY/EPERM` `.latest.pdf` lock-resilient `stage-deliverable --mode paper-revision`. |

| Boundary / 职责边界 | `v1.9.0` (this release / 本版) | Sibling Swarm Delegation / 兄弟集群协同 |
| :--- | :--- | :--- |
| Clean-room, pre-use self-update, guided onboarding, personal style & self-check guarantees / 三区隔离、提问前极速查更自升级、开局智能迎宾与下一步导航、个人风格包与三层自检守恒 | Five clean-room modes (**Modes A–E**) with **3-Zone Physical Isolation** (100% read-only `<sourcePaperDir>` / `inputs/` / `src/` / `results/` · internal `work/` · clean-room `deliverables/` with 0 handoff/guide/style/retro/diagnostic leakage), **Precision 4-Host Pre-Prompt GitHub Update Check & 1-Click Safe Self-Upgrade** (`PreInvocation` / `UserPromptSubmit` / `BeforeAgent` `<0.5ms` non-APS skip, 15m `<1ms` warm cache, `1200ms` Fail-Open `git ls-remote`, `aheadOfRemote` dev-commit guard, Step 0.0 A/B/C choice, `install-receipt.json` targeted multi-host sync, `DIRTY_DEV_REPO_PROTECTED`, and 15m `0600` redacted task handoff auto-resume), **`< 50 ms` Smart Workspace Intake, Zero-Secret Boolean Env Reassurance & 7-Node Next-Step Navigation Cards (`v1.9.0`)** (`aps-runtime-cli.mjs guide <intake\|next\|init-folders>`: 0-subprocess/0-network/0-write 9-slot asset scan, veteran 2-line fast-pass vs. beginner `(Recommended) A` `'wx'` symlink-safe 0-overwrite folder skeleton + `inputs/README-素材摆放指南.md` / `B` generic venue baseline direct-write / `C` custom path, 0-plaintext boolean probes for `OPENALEX_API_KEY`/Firecrawl/local TeX with free-channel & Overleaf fallback reassurance, dual-layer `FORBIDDEN_WORKER_GUIDE_ACTION` lock, and `<= 6`-line jargon-free host-adaptive `👉 下一步推荐` cards across all 7 conversation nodes including post-Mode A/E Overleaf hand-edited `.bib` Mode D re-audit warnings), hot-swappable multi-author **Personal Style Profiles** (`<= 15` 1-line rules, 5 anti-bloat locks, 1s `gen-XXX` rollback, A/C/E pre-write 3-state selection, writer + checker + blind `deai-checker` pinhole sync), **3-Layer Silent Architecture Self-Check** (3-color DFS 0-cycle build gate + `<200ms` 7-check 4-host `doctor` + `D1–D8` silent blackbox), half-page post-delivery dual-track retro + cross-paper `optimization-backlog.md`, dual-layer `revision-scope-audit`, `PreToolUse` worker model-switch & self-update/guide locks, and zero reviewer-patch prose in manuscript body `.tex`. | Unattended multi-GPU training & new experiment execution remain delegated to `antigravity-eureka-research-swarm` (Mode E surfaces missing experiments via 5-class Option-HITL or controlled orange `\authorcheck{TBD: ...}` + recovery criteria, never fabricating metrics). |

---

## 2. Quick Start / 快速上手

### 2.1 Install / 安装

**Option A — Permanent Zero-Maintenance AI Prompt (Always Pulls Latest GitHub `main`) / 永久免改版 AI 自动追新安装提示词**：

Send this fixed prompt to **Antigravity / Claude Code / Codex CLI / Gemini CLI** anytime—it always fetches the latest [INSTALL.md](./INSTALL.md) and `main` commit from GitHub (`~/.accept-paper-swarm/repo`) and installs/updates with `--force-reinstall`:

```text
请从 GitHub 最新 main 分支安装或更新 accept-paper-swarm 插件：
1. 若本机 ~/.accept-paper-swarm/repo 已存在 git 仓库，执行 git fetch origin main --depth 1、git checkout -B main origin/main、git clean -fd 拉取最新提交；否则 git clone --depth 1 --branch main https://github.com/cxbrucewayen/antigravity-accept-paper-swarm.git 到 ~/.accept-paper-swarm/repo（Windows 为 $HOME\.accept-paper-swarm\repo）。
2. 读取刚刚拉下来的 ~/.accept-paper-swarm/repo/INSTALL.md（远端同源地址：https://raw.githubusercontent.com/cxbrucewayen/antigravity-accept-paper-swarm/main/INSTALL.md），严格按其中的步骤自动识别你当前所在的 AI 宿主环境，执行 node scripts/install.mjs --force-reinstall 完成最新安装与校验，并向我汇报当前安装的版本号、最新 Git 提交号和启动方式。
```

**Option B — Manual CLI Install from a Local Checkout / 本地仓库手动安装**：

```powershell
# Windows (PowerShell 7+): global install -> ~/.gemini/config/plugins/accept-paper-swarm (records 40-char gitCommitSha in install-receipt.json; optional -SkipTests)
pwsh -ExecutionPolicy Bypass -File .\install.ps1

# Workspace-scoped install -> <project>/.agents/plugins/accept-paper-swarm (0 writes to ~/.accept-paper-swarm)
pwsh -ExecutionPolicy Bypass -File .\install.ps1 -Workspace D:\papers\my-gnn-paper
```

```bash
# macOS / Linux (global install records 40-char gitCommitSha in install-receipt.json; optional --skip-tests)
bash ./install.sh
bash ./install.sh --workspace ~/papers/my-gnn-paper
```

> **Built-In Pre-Use Update Check (`v1.8.0+`)**: Once installed, every new conversation that invokes `accept-paper-swarm` across Antigravity, Claude Code, Codex CLI, or Gemini CLI automatically checks GitHub `origin/main` in Step 0 (`<1ms` 15m warm cache, `<=1.2s` Fail-Open offline-safe; set `APS_SELF_UPDATE_CHECK=0` to disable) and offers **Option A** one-click safe self-upgrade with a 15-minute `0600` redacted task handoff so you never have to retype your paper prompt!

Uninstall with `uninstall.ps1` / `uninstall.sh` (same flags). 卸载使用同参数的 `uninstall.ps1` / `uninstall.sh`。

### 2.2 Verify / 本地校验

```bash
npm run validate                  # official spec + 3-color DFS 0-cycle hooks DAG + 5-registry 18-role parity + response-template.sty SHA-256
node scripts/install.mjs --doctor # <200ms 0-Token 7-check doctor (HOST_VERSION_TEAR, hooks, .sty SHA-256, TeX/PDF PATH, styles/, diagnostics/, SELF_UPDATE_CACHE)
npm test                          # zero-trust hooks, stop gate, 17-subcommand paper-tools CLI, aps-runtime-cli update/guide/style/doctor/diagnose/retro, Flows 1-5 (0 network / 0 real HOME writes)
```

### 2.3 Prepare your project (or let `guide intake` create empty folders in 1 click) / 准备素材（或空目录一键生成迎宾骨架）

> **Beginner Zero-Config Onboarding (`v1.9.0+`)**: You do **not** need to pre-create folders, configure `OPENALEX_API_KEY` / `Firecrawl`, or install a local TeX distribution before starting! Simply open an empty project folder and send `"我想写论文"` (with your host's trigger prefix): Step 0.1 runs `< 50 ms` read-only `guide intake`, reassures you that free CrossRef/OpenAlex/ar5iv/Unpaywall verification (`90%+` coverage) and Overleaf-ready `.tex` delivery work out of the box, and offers **Option A** (`guide init-folders`) to safely generate the empty folder skeleton + `inputs/README-素材摆放指南.md` with **100% zero overwrite**. Veterans who already placed their assets fast-pass in `<= 2` lines with zero extra prompts!

```text
<project>/
├── inputs/exemplars/*.pdf         # exemplar PDFs (Modes A, B, C) / 目标刊物范文 PDF
├── inputs/writing-standards/      # optional pre-distilled Mode C style pack for instant Mode A hot reuse / 可选跨项目热复用写作标准包
├── inputs/author-styles/*.style.json # optional repo-shared personal style profiles (read-only Zone 1; coexists with ~/.accept-paper-swarm/styles/)
├── inputs/template/               # official .cls/.sty/.bst + sample .tex (strictly read-only, Mode A) / 官方只读模板
├── inputs/my-paper/               # existing LaTeX manuscript folder for Mode E (100% untouched!) / 待返修原论文目录（0 字节改动）
├── inputs/response-template/      # optional custom LaTeX response-letter template override (Mode E P2) / 可选自定义回信模板
├── inputs/notes/                  # method draft, advisor notes, or reviewer comments (Modes A, E) / 方法说明或审稿意见
├── src/                           # your code (read-only) / 源代码（只读）
└── results/                       # CSV / logs / figures (read-only) / 实验结果（只读）
```

### 2.4 Launch Any of the 5 Modes / 五大模式启动示例

```text
# Mode A — Full Paper Writing (from raw exemplar PDFs or hot-reusing inputs/writing-standards/)
/swarm 启动 accept-paper-swarm（模式 A 全流程写论文）：范文在 inputs/exemplars/（若存在 inputs/writing-standards/ 直接热复用），
基于 src/ 与 results/ 的代码和实验结果，用 inputs/template 的 NeurIPS 2025 模板写一篇可投稿论文，
完成大纲预审、按章挂载写作标准与盲读去 AI 味双关把关，导出净室成品包到 deliverables/。
```

```text
# Mode B — Batch High-Fidelity PDF-to-Markdown Conversion (<=10 pages per 300 DPI pdf-checker shard)
/swarm 启动 accept-paper-swarm（模式 B 批量 PDF 高保真转 MD）：将 inputs/exemplars/ 下的全部论文 PDF 1:1 零翻译转为完整表格与公式 Markdown，
按每片 <=10 页派驻独立 pdf-checker 分片做 300 DPI 原图盲核，合龙后导出至 deliverables/pdf-markdown/。
```

```text
# Mode C — Distill Reusable Per-Chapter 0-7 Writing Standards Pack
/swarm 启动 accept-paper-swarm（模式 C 提炼写作标准包）：解析 inputs/exemplars/*.pdf 并提炼按章 0-7 栏目《领域写作标准包》
（含 sections/std-*.md、std-cross-check.md、三态 TERM-XX 术语库与检疫黑名单），通过 style-lint 后导出至 deliverables/writing-standards/。
```

```text
# Mode D — Standalone Existing .bib + Manuscript Parallel Verification
/swarm 启动 accept-paper-swarm（模式 D 存量文献核验）：多路并行核对现有的 references.bib 与 main.tex（含 \input 子文件）
中每篇文献的真伪、发表版完整作者署名顺序与撤稿状态，逐处核对正文前后 2 句引用对应性，保 Key 保序修复并备份 .bib.bak。
```

```text
# Mode E — Strictly Scoped Paper Revision & Dual-Color Response Letter (normal advisor OR review peer-review)
/swarm 启动 accept-paper-swarm（模式 E paper-revision，review 审稿返修模式）：原稿在 inputs/my-paper/（保持 100% 物理只读），
审稿意见在 inputs/notes/reviews.md，代码与实验在 src/ 和 results/。请按 strict_explicit_only 冻结 v1.1 返修合同，
仅在获准锚点内修稿（未决项标橙色 \authorcheck{TBD: ...}，正文零审稿补丁腔），编译洁净终稿、纯蓝对比 PDF 与内置 XeLaTeX 审稿回信 PDF，
经 revision-scope-audit、marked-manuscript verify 与 response-letter-lint 全绿后净室导出至 deliverables/。
```

---

### 2.5 Multi-host: Claude Code · Codex (GPT) · Gemini CLI · `aps-swarm` / 多宿主使用

`plugin/` 仍是 Antigravity 插件本体和唯一源（保持 Antigravity `/swarm` 100% 向后兼容）。其他三家 CLI 的插件包由 `scripts/build-targets.mjs` 从 `plugin/` 和 `hosts/<host>/` 确定性编译生成到 `dist/<host>/`：

- **构建期宿主编译（`rewriteSkillForHost`）**：自动改写暂存路径（`work/.scratch/<role>/`）、宿主工具名、分段追加与文件看板/交付返回规程，剔除 Antigravity 专有指令（`open_board`、`swarm_pane`、`swarm_wait`、`Append: true`、`#19 monitor`），并由 `validate-targets.mjs` 断言零残留；
- **18 个 `aps-<role>` 子代理与防膨胀元数据**：使用显式精简字典 `ROLE_SUMMARIES`；Claude Code 18 个内部角色 skill 自动注入 `user-invocable: false`，代理配置按角色 `disallowedTools` 与 `maxTurns`；Gemini CLI 代理配置按角色 `max_turns`、`timeout_mins` 与精简 `tools`；Codex 总控 skill 附带 `agents/openai.yaml` 界面元数据；
- **全覆盖零信任钩子与四宿主提问前极速查更（`hooks/hook-entry.mjs` + `hooks/pre-prompt-update.mjs`）**：除文件写工具外，统一纳管 Shell 守卫（`core/shell-guard.mjs`，双层阻断非总控 Worker 越权调用 `update upgrade|snooze|handoff-consume` 与 `guide init-folders`）、`deai-checker` 跨宿主物理盲读隔离（同时禁用全部 `update` 与 `guide` 子命令）、控制面目录只读（`.claude/**`、`.codex/**`、`.gemini/**`、`.accept-paper-swarm/**`，刻意排除 `.gstack/**` 保持兄弟集群共存）与分片 `-k` 身份缓存；同时在四大宿主声明式挂载 `pre-prompt-update.mjs`（Antigravity `PreInvocation`、Claude Code `UserPromptSubmit`、Codex 工作区 `.codex/hooks.json` `UserPromptSubmit`、Gemini CLI `BeforeAgent`），无关对话与后台子代理 `<0.5ms` 静默跳过，首次唤醒精准查更并自动认领升级后 `0600` 交接单。

```bash
npm run build:targets && npm run validate:targets -- --with-cli    # 构建并做结构 + 官方 CLI 校验
node scripts/install.mjs --host claude-code                        # Claude Code：本地 marketplace + 用户级安装（>= 2.1.139）
node scripts/install.mjs --host claude-code --force-reinstall      # 刷新同版本 ~/.claude/plugins/cache/ 缓存
node scripts/install.mjs --host codex --workspace <论文目录>       # Codex：插件 + 18 个角色代理 + 工作区钩子含 UserPromptSubmit（>= 0.173）
node scripts/install.mjs --host gemini-cli                         # Gemini CLI：extensions install（支持 --link 开发链接）
node scripts/install.mjs --doctor                                  # <200ms 0-Token 四宿主版本撕裂（7/40位SHA兼容）、SELF_UPDATE_CACHE 与工具链体检
node plugin/hooks/aps-runtime-cli.mjs update check --force         # 手动强制刷新远端 GitHub origin/main 查更缓存
node scripts/install.mjs --host all --dry-run                      # 只打印步骤，不做任何改动（0 字节触碰 ~/.accept-paper-swarm）
# 卸载：同一命令加 --uninstall（--workspace --uninstall 严格隔离：Claude 仅在零剩余 scope 时删全局 marketplace；Codex 仅删该工作区 .codex/hooks.json 与 .codex/agents/aps-*.toml；升级/重装/卸载均永久保留 ~/.accept-paper-swarm/{styles,diagnostics}/ 用户资产！）
# 也可用 ./install.ps1 -Target <host> / bash install.sh --host <host>
```

| | 启动方式 | 写前角色锁与盲读 | 子代理交付门禁 | 备注与前置要求 |
| :--- | :--- | :--- | :--- | :--- |
| **Antigravity** | `/swarm 启动 accept-paper-swarm ...` | ✅ transcript 身份 + 盲读 | ✅ Stop | 原生 `/swarm` 看板与 `swarm_wait` |
| **Claude Code** | `/accept-paper-swarm:start <任务>` | ✅ `agent_type` / `agent_id` 分片缓存 + `Bash\|PowerShell` 守卫 + `Read\|Grep\|Glob` 盲读 | ✅ SubagentStop / Stop / Agent Teams（`TeammateIdle`、`TaskCompleted` exit 2） | 需 **Claude Code `>= 2.1.139`**（exec-form hooks）；默认 Subagents，支持可选 Agent Teams（`CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS=1`）；同版本重装用 `--force-reinstall` |
| **Codex CLI** | `$accept-paper-swarm <任务>` | ✅ `agent_type` / `transcript_path` 分片缓存 + `Bash\|apply_patch` 守卫 + 盲读 | ✅ SubagentStop | 需 **`codex-cli >= 0.173`**；工作区 `.codex/hooks.json` 需信任文件夹并在 `/hooks` 批准（请将 `.codex/hooks.json` 加入 `.gitignore`）；在 `~/.codex/config.toml` 设置 `[agents] max_concurrent_threads_per_session = 12`（别名 `max_threads`）及 `[sandbox_workspace_write] network_access = true`；自定义端点须支持 `wire_api = "responses"` |
| **Gemini CLI** | `/accept-paper-swarm <任务>` | ⚠️ 原生仅角色无关不变量（`write_file\|replace\|read_file\|grep_search\|glob\|run_shell_command\|swarm\|mcp__.*__swarm`）；`aps-swarm` 登记会话后升级完整角色锁 | ⚠️ 原生由总控调用 `aps-runtime-cli role-gate` | 确认 `~/.gemini/settings.json` 合法且未关闭 `experimental.enableAgents`；开发调试支持 `--link` |
| **`aps-swarm` 编排器** | `aps-swarm run --mode bib-audit ...` | ✅ `APS_ROLE` + 完整 Shell/盲读守卫 | ✅ 每轮 `role-gate` + 自动续跑 | 三家 CLI 当无头 worker，可按角色混用 |

**通用保障**：

- 每个波次前后都做 `aps-runtime-cli snapshot --backup-work` / `ownership-audit --strict --revert --revert-soft`（SHA-256 对比，含符号链接与 `active-run.json` 篡改检测，自动保留最近 5 份快照）。HARD 与 SOFT 越权写入均可自动回滚或隔离到 `work/.quarantine/`。
- 运行期间，`aps-runtime-cli run start` 对所有代理（含非 `aps-*` 内置子代理）开启只读保护：`src/`、`data/`、`inputs/`、`results/`、返修基线、控制面目录（`.claude/**`、`.codex/**`、`.gemini/**`、`.accept-paper-swarm/**`）与 `.cls/.sty/.bst`；模式 E 合同封存使用 `paper-tools-cli.mjs revision-init --seal-contract-from <draft>` 原子写入只读 TCB。

**无头编排器 `aps-swarm`**（本版本支持模式 D；模式 A/B/C/E 请在宿主 CLI 中使用原生插件）：

```bash
aps-swarm doctor --worker claude-code      # 自检：无头运行 / 写文件 / 续跑 / 钩子实证拦截 / 视觉金丝雀
aps-swarm run --mode bib-audit --cwd <论文目录> --bib refs/references.bib --tex paper/main.tex --worker codex
aps-swarm run --mode bib-audit --cwd <论文目录> --bib refs/references.bib --route route.json   # 按角色混用模型
# route.json: { "default": "claude-code", "roles": { "lit-checker": "codex" } }
```

编排器从 `brief-templates.md` 读取 #7B/#8B 派单模板（附通用纪律），然后按以下流程推进：

1. 并行运行 `lit-researcher` 各分片；
2. 运行 `lit-checker`，结论为 REVISE 时按分片续跑返工；
3. 结论为 PASS 后执行 `bib-canonicalize`，写回 `.bib` 并保留 `.bak` 备份（每波启用 `--backup-work` 与 `--strict --revert --revert-soft`）。

运行记录在 `work/.aps-swarm/<run>/summary.json`。详细设计与冻结接口契约见 [docs/specs/multi-host-arch.md](./docs/specs/multi-host-arch.md)。

---

## 3. Stages, 9 Groups, 18 Roles / 阶段、9 组、18 个专职角色

Coordinator (`plugin/skills/accept-paper-swarm/`): workspace init, 5-mode routing (A/B/C/D/E), `pdf-probe` & `revision-init` sharding, milestones, the only window to the human author (HITL gates), `[escalate]` arbitration. It never writes paper text, edits `.bib`, or edits audit reports.
总控：初始化工作区、五大模式路由、`pdf-probe` 与 `revision-init` 分片调度、推进里程碑、唯一对人窗口、熔断裁决；绝不代写正文、代改 `.bib` 或代改核验报告。

### Stage 1 · Preparation, three lanes start at t=0 / 第一阶段：准备工作（三路同时开工）

| Group / 组 | Role / 角色 | Mode / 并行与配对 | Owns (writes) / 独占可写 | Never / 严格禁区 |
| :--- | :--- | :--- | :--- | :--- |
| 1 Exemplars<br>范文转换组 | `pdf-reader` | `tasks[]` one shard per PDF (`<=25`p chunks; `>10`p visual OCR sub-shards) | `work/01-exemplars/parsed/paper-XX.md` + `.layout.json` + chapter slices | translate language, omit tables, edit clean locked pages |
| | `pdf-checker` | **`pdf-checker-1..V` (`<=10` pages/shard, 300 DPI `page_NNN.png` blind check)** | `work/01-exemplars/audit/shards/*.md`, `audit/*.lint.json`, merged `audit/paper-XX-check.md` | load `>10` page PNGs in one session, edit `parsed/` |
| 2 Writing standard<br>写作标准组 | `style-builder` | 1 : 1 or `-1..C` shards (or hot-calibrate `inputs/writing-standards/`) | `work/02-style/output/` (`writing-standard.md`, `sections/std-*.md`, `std-cross-check.md`, 3-state glossary, blacklist) + isolated `work/02-style/process/` | copy exemplar sentences, leak `process/` logs into `output/` |
| | `style-checker` | 1 : 1, 6-engine `style-lint` + 7-dim blind audit | `work/02-style/audit/` | edit `output/` or `process/` |
| 3 Research assets<br>研究素材组 | `asset-organizer` | 1 : 1 + Stage 3 / Mode E code & CSV verification | `work/03-assets/output/` (formula ledger, `frozen-metrics.json`, figure manifest, conflicts) | touch user code/CSV / 改用户原始代码数据 |
| | `asset-checker` | 1 : 1 + **HITL #1** | `work/03-assets/audit/`, `hitl-wave1-questions.json` | invent explanations / 替作者编解释 |
| 4 Literature<br>文献调研组 | `lit-researcher` | multi-shard search; **sole `.bib` writer** (`--preserve-keys` in Mode D/E) | `work/04-literature/cards/`, `references.bib` | write any paper prose / 写正文 |
| | `lit-checker` | M : 1 iron gate / 逐篇铁闸 | `work/04-literature/audit/` | edit `.bib` or cards |

### Stage 2 · Shift-left outline pre-review, context-sliced drafting + blind De-AI dual gate, LaTeX Pass A / 第二阶段：大纲预审、按章挂载并行初稿双审与排版

| Group / 组 | Role / 角色 | Mode / 并行与配对 | Owns (writes) / 独占可写 | Never / 严格禁区 |
| :--- | :--- | :--- | :--- | :--- |
| 5 Outline<br>大纲统筹 | `outline-planner` | single role + **Stage 2b pre-review** (`READY_FOR_PREREVIEW` → `READY`) | `work/05-outline/output/` (blueprint, `section-task-cards.json` w/ `style_section_paths[]`, `acronym_registry`, `concept_ownership`, `global-macros.tex`, claim-evidence map) | read `02-style/process/**`, invent metrics or cite keys |
| 6 Drafting & Blind De-AI<br>初稿编写与盲读去 AI 味组 | `draft-writer` | `tasks[]` section shards mounting only assigned `sections/std-XX-*.md`; controlled `\authorcheck{TBD:...}` | `work/06-drafts/sections/sec-XX-*.tex` | read unrelated `std-*.md` or `process/**`, bare `TODO/FIXME`, edit `.bib` |
| | `draft-checker` | S : 1 cold-reader 6Q + Col 0/6/7 & `std-cross-check.md` audit | `work/06-drafts/audit/sec-XX-check.md`, `full-draft-coherence-check.md` | edit `.tex` or `deai-*.md` |
| | `deai-checker` | **Context-isolated blind reader** mounting same-chapter `std-XX-*.md` + pinhole read-only `work/00-intake/active-style-profile.md` (Modes A & E) | `work/{06-drafts,09-revisions}/audit/deai-*.md` (`DEAI_VERDICT: PASS\|REVISE`) | read/touch `active-style-profile.json`, `author-feedback.jsonl`, `RETRO_CARD.md`, `05-outline/`, `08-reviews/`, `revision-contract.json`, `response-letter/`, `frozen-metrics.json`, `.tex` |
| 7 LaTeX<br>排版组 | `latex-typesetter` | 1 : 1, Pass A/B + Mode E 3-PDF build (`pass-b`, `pass-marked`, `response-letter`) & `stage-deliverable` | `work/07-latex/{pass-a,pass-b,pass-marked,response-letter}/build/`, `deliverables/`, `work/deliverables/` | change claims/numbers, edit `.cls/.sty/.bst`, `\vspace{-15pt}`, `<7pt` tables |
| | `latex-checker` | 1 : 1, `log-audit` + `marked-manuscript verify` + SHA-256 + 300 DPI PNGs | `work/07-latex/{pass-a,pass-b,pass-marked,response-letter}/audit/` | edit `.tex` or deliverables |

### Stage 3 & Stage 4 · Simulated review, surgical / contract-scoped revision, 3-zone clean-room delivery / 第三、四阶段：审稿分诊、限域修稿与三区净室交付

| Group / 组 | Role / 角色 | Mode / 并行与配对 | Owns (writes) / 独占可写 | Never / 严格禁区 |
| :--- | :--- | :--- | :--- | :--- |
| 8 Review & Strategy<br>审稿与返修策略组 | `sim-critic` | Stage 2b outline pre-review (`PREREVIEW_READY`) + Stage 3 2–3 orthogonal blind shards (ICLR 12-cat + 25-domain probes) | `work/08-reviews/critics/{prereview-,}critic-X.json` | vague praise, collusion, editing text / 空话、串通、改稿 |
| | `critic-checker` | Stage 2b/3 triage + **Mode E Strategy Mode** (`REQ-01..NN` `v1.1` contract, unique anchors, Nearest-Work 5-col delta) | `work/05-outline/audit/outline-prereview.md`, `work/08-reviews/audit/`, `work/09-revisions/hitl-revision-questions.json` | push unverified reruns to revisers, touch `working-copy/` or frozen `revision-contract.json` |
| 9 Revision & Response<br>专职修稿与回信组 | `paper-reviser` | Disjoint shards (`paper-reviser-2..P` Wave 1 body + `paper-reviser-1` Wave 2 spine & response assembly) | `work/09-revisions/{sections,working-copy,response-letter,reports,trace}/` (narrowed per shard in `ownership.json`) | touch `<sourcePaperDir>` or `baseline/**`, edit outside `anchorBefore..anchorAfter`, patch-disclaimer prose in `.tex` body |
| | `revision-checker` | P : 1 `revision-scope-audit` + `manuscript-lint --diff-only-against` + `response-letter-lint` (`RL-1..RL-12`) | `work/09-revisions/audit/` | add out-of-contract demands, touch `working-copy/` or `response-letter/` |

```mermaid
flowchart LR
    subgraph S1["Stage 1 · t=0 parallel (Modes A / B / C / D)"]
        A1["pdf-reader x N (<=25p chunks)"] --> A2["pdf-checker-1..V (<=10p/shard @ 300 DPI)"] --> A3["style-builder ⇄ style-checker (0-7 std-*.md)"]
        B1["asset-organizer ⇄ asset-checker"]
        C1["lit-researcher x M"] --> C2["lit-checker"]
    end
    A2 -. "Mode B: stage-deliverable --mode pdf-markdown" .-> MB["deliverables/pdf-markdown/"]
    A3 -. "Mode C: stage-deliverable --mode writing-standards" .-> MC["deliverables/writing-standards/"]
    C2 -. "Mode D: --preserve-keys --backup" .-> MD["references.bib + lit-check.md"]
    S1 --> O["Stage 2a: outline-planner (style_section_paths[])"]
    O --> PR["Stage 2b: sim-critic x 2 ⇄ critic-checker (Outline Pre-Review)"]
    PR --> D1["Stage 2c: draft-writer x S (Per-Chapter std-XX-*.md)"]
    D1 --> D2["draft-checker (Facts + Col 0/6/7)"]
    D1 --> DA1["deai-checker (Blind Prose + Col 3/4/5/7)"]
    D2 & DA1 --> L1["latex-typesetter ⇄ latex-checker (Pass A)"]
    L1 --> R1["Stage 3: sim-critic x 3"] --> R2["critic-checker"] --> V1["Stage 4: paper-reviser x P"]
    V1 --> V2["revision-checker"]
    V1 --> DA2["deai-checker (Blind Final)"]
    V2 & DA2 --> L2["latex-typesetter ⇄ latex-checker (Pass B + stage-deliverable)"] --> OUT["deliverables/<Initial Title> paper/"]
    ME0["Mode E: revision-init + critic-checker v1.1 Contract"] --> ME1["Wave 1/2: paper-reviser-2..P -> paper-reviser-1"]
    ME1 --> ME2["Wave 3: revision-checker (scope + RL-1..12) ∥ blind deai-checker"]
    ME2 --> ME3["Wave 4: clean PDF + marked-manuscript RGB(0,0,255) + XeLaTeX response PDF"] --> MEOUT["deliverables/<source>_revision_<ts>/"]
```

---

## 4. Architecture & Quality Highlights (`v1.0` → `v1.9.0`) / 核心技术亮点

1. **`< 50 ms` Smart Workspace Intake, Zero-Secret Boolean Environment Probe, `'wx'` Symlink-Safe Folder Skeleton & `<= 6`-Line 7-Node Cross-Host Next-Step Navigation Cards (`v1.9.0`)**: adds pure zero-subprocess, zero-network domain kernel `plugin/hooks/lib-workflow-guide.mjs` (`<= 850` lines, importing only `node:{fs,os,path,perf_hooks}`, `lib-swarm-scope.mjs`, `core/host-profile.mjs`, and `core/run-state.mjs` under `validate-plugin.mjs` R3 allowlist with `CYCLES: []`, `1 + 18` roles, and `paper-tools-cli.mjs` 17 subcommands 100% untouched) wired as `aps-runtime-cli.mjs guide <intake|next|init-folders>`: **Step 0.1 `guide intake`** scans 9 workspace asset slots (`src/`, `results/` & `data/`, `inputs/notes/`, `inputs/exemplars/*.pdf` & `inputs/writing-standards/` hot-reuse, `inputs/template/`, `inputs/my-paper/` & workspace `.tex/.bib`, `inputs/review-comments*`, `deliverables/`, and `author-styles`) in `< 50 ms` with bounded depth/entry caps, circular-symlink skipping, and `inputs/README-素材摆放指南.md` false-positive exclusion, while probing `OPENALEX_API_KEY`, `FIRECRAWL_API_KEY`/PATH/credential-stat, and `xelatex/pdflatex/latexmk/bibtex` strictly as **0-plaintext booleans** (zero key substring/mask/length/hash leakage, paired with plain-language free CrossRef/OpenAlex/ar5iv/Unpaywall & Overleaf `.tex` fallback reassurance) so veterans fast-pass in `<= 2` lines (`READY_DIRECT`) while empty/incomplete workspaces get `(Recommended) A` folder skeleton / `B` generic top-venue baseline direct-write / `C` custom-path choices (`NEEDS_ONBOARDING`); **`guide init-folders`** walks every path component via `fs.lstatSync` to block symlink/NTFS-Junction/ADS escapes (`SYMLINK_ESCAPE_BLOCKED`), creates missing Mode A–E empty input folders without ever touching `deliverables/` or `work/`, non-destructively skips regular-file collisions, exclusively writes `inputs/README-素材摆放指南.md` via `fs.openSync(..., 'wx')` (**100% zero overwrite/deletion**), and is dual-locked to `@coordinator` across `aps-runtime-cli.mjs` & `core/shell-guard.mjs` (`FORBIDDEN_WORKER_GUIDE_ACTION`, with blind `deai-checker` blocked from all `guide` actions including `--json guide ...`); and **`guide next`** deterministically renders **`<= 6`-line, 100% jargon-free `👉 下一步推荐` cards** across all 7 conversation-end nodes × 4 exact host wakeup prefixes (`/swarm 启动 accept-paper-swarm`, `$accept-paper-swarm`, `/accept-paper-swarm:start`, `/accept-paper-swarm`), automatically suppressing duplicate output on `ask_question` turns and reminding authors after Mode A/E delivery to run Mode D if they hand-edit citations in Overleaf.
2. **Precision 4-Host Pre-Prompt GitHub Update Check, Receipt-Targeted Safe Self-Upgrade & 15-Minute `0600` Redacted Cross-Host Task Handoff (`v1.8.0`)**: adds pure foundation kernel `plugin/hooks/lib-self-update.mjs` and lightweight Fail-Open hook entrypoint `plugin/hooks/pre-prompt-update.mjs` (preserving `CYCLES: []`, `1 + 18` roles, and `paper-tools-cli.mjs` 17 subcommands with 0 bloat) wired across all 4 hosts (Antigravity flat `PreInvocation`, Claude Code `UserPromptSubmit`, Codex `<ws>/.codex/hooks.json` `UserPromptSubmit`, Gemini CLI `BeforeAgent`) plus `aps-runtime-cli.mjs update <check|upgrade|snooze|handoff-status|handoff-consume>`: enforces **4 `< 0.5 ms` zero-disturbance short-circuit gates** (18 background workers/`<SYSTEM_MESSAGE>` skip, sibling `/gstack-swarm` & `/eureka-research-swarm` yield, post-upgrade handoff auto-claim on new sessions or `"继续"`/`"continue"`, and Signals A/B/C first-wakeup detection with `<stateRoot>/update-sessions/<host>-<hash>.json` single-ask session dedup); protects Git calls via `validateSafeGitRemoteUrl` (blocking `-oProxyCommand`, `ext::`/`fd::` RCE, remote SMB `file://host/share`, and symlinks), **15m `< 1 ms` warm cache + 3m negative backoff** in `~/.accept-paper-swarm/update-state.json`, **`1200 ms` non-interactive Fail-Open `git ls-remote`**, `git merge-base --is-ancestor` local `aheadOfRemote` zero-false-alarm developer protection, and seamless 7-char / 40-char SHA compatibility; places **Step 0 `(Recommended)` A/B/C update selection strictly ahead of `init-workspace` / `revision-init` and Modes A/C/E personal style selection**, executing `DIRTY_DEV_REPO_PROTECTED`-guarded `--src-dir` checks, **`install-receipt.json`-targeted multi-host `--force-reinstall` + on-demand workspace `.agents/` & `.codex/hooks.json` sync**, automatic `--doctor` verification (preserving `styles/` & `diagnostics/`), dual-layer `FORBIDDEN_WORKER_SELF_UPDATE_ACTION` worker blocking, **$O(N) < 100\text{ms}$ secret-redacted `0600` `<stateRoot>/handoffs/<sha256(canonicalCwd)>.json` single-claim `.lock` storage** (0 files in paper workspaces or `deliverables/`), SSRF-hardened `validateLoopbackLsAddress` (`127.0.0.1`/`localhost`/`[::1]`) Antigravity `CreateConversation` auto-continuation with `pending-handoff` fallback, unified 40-char `gitCommitSha` global receipts across `install.mjs`/`install.ps1`/`install.sh` (with `--workspace` & `--dry-run` 0-byte HOME invariant and `npm test` 0-network isolation), and `< 1 ms` 0-network `SELF_UPDATE_CACHE` visibility in `--doctor` and `aps-swarm`.
2. **Hot-Swappable Personal Style Profiles, 3-Layer Silent Architecture Self-Check & Half-Page Dual-Track Retro (`v1.7.0`)**: adds 3 zero-dependency acyclic ESM submodules (`lib-swarm-diagnostics.mjs`, `lib-style-profiles.mjs`, `lib-retro-audit.mjs`) mounted under `aps-runtime-cli.mjs` (`style / doctor / diagnose / retro`) while keeping `1 + 18` roles and `paper-tools-cli.mjs` 17 subcommands completely unbloated; supports **multi-author hot-swappable `aps-style-profile/1` packs** (`~/.accept-paper-swarm/styles/*.style.json` + read-only repo `inputs/author-styles/*.style.json`, zero-privacy & zero-paper-spoiler validated `export / import / clone`, pre-write 3-state selection in Modes A/C/E with silent bypass in Modes B/D, workspace-isolated TCB snapshot `work/00-intake/active-style-profile.{json,md}`, dual-end `style inject` across 12 writer/checker roles including pinhole read-only access for blind `deai-checker`, **5 deterministic anti-bloat locks**［0-rule start, `<= 90`-char single-line 1-sentence cap, duplicate-topic forced in-place `UPDATE`, `DELETE` + graduated linter overlap hints, `<= 15` rules ceiling］, and 1-second `snapshots/<id>/gen-XXX` `rollback`); enforces **3-layer architecture self-check** (`validate-plugin.mjs` 3-color DFS `CYCLES: []` + one-way layering purity + line-budget ceilings + 5-registry 18-role parity · `< 200 ms` 0-Token 4-host `doctor` / `install.mjs --doctor` checking `install-receipt.json` `HOST_VERSION_TEAR` · silent-until-broken `D1..D8` runtime blackbox with `>= 2` consecutive `GATE_RETRY_FRICTION` escalation, `[swarm-bug: ...]` whistleblowing, and 3-stage manuscript/secret redaction); and runs a **post-delivery half-page (`<= 45` lines, jargon-free) dual-track retro** (`retro harvest → propose → ask_question (A/B/C) → author-decisions.json → apply --decision-id`, guarded by `FORBIDDEN_WORKER_RETRO_ACTION` and turn-yield `SELF_APPROVAL_SAME_TURN_BLOCKED`, keeping `deliverables/` 100% clean-room while aggregating cross-paper friction into `~/.accept-paper-swarm/diagnostics/optimization-backlog.md` and preserving `styles/` & `diagnostics/` across upgrades and uninstalls).
2. **Wave `0 → 4` Dual-Layer Precision Revision, All-Chapter Dual-Mode Word Envelopes, Mandatory Unplanned-Edit Approvals & Mid-Flight Atomic Scope Amendments, Global Prose/Table Gates, `main.aux` True-Numbering Bridge & PDF Physical Geometry Probe (`v1.6.0`)**: splits domain engines into 4 high-cohesion zero-dependency submodules (`lib-prose-table-lint.mjs`, `lib-revision-baseline.mjs`, `lib-aux-bridge.mjs`, `lib-pdf-geometry.mjs`) behind `paper-tools-cli.mjs`; physically blocks non-coordinator workers from calling `swarm{action:"model"}` via `PreToolUse` across all 4 hosts; locks **`work/{blackboard,00-intake}/author-decisions.json` as a non-coordinator read-only human-approval TCB** (with **5 mandatory Option-HITL conflict gates** including pre-revision cross-chapter consistency sync & unmentioned-chapter manuscript defects via `revision-init --require-plan-approval` `[PLAN_APPROVAL_MISSING]`, plus mid-flight `SCOPE_AMENDMENT_NEEDED` Stop-gate ticket suspension → `revision-init --amend-contract` `[AMENDMENT_MISSING_AUTHOR_APPROVAL]` zero-loss `working-copy/` incremental expansion with `prevContractSha256`-chained `amendmentHistory[]`, `RL-12` exemption for `origin: "author_approved_unplanned"` / `requiresReviewerResponse: false`, and `stage-deliverable` `authorApprovalAudit` traceability); enforces default 3-whitelist prose parentheses, zero-bracket intervals (`from A to B`), single-sentence zero-paren captions (`--allow-caption-parens` opt-in), clutter-free split-column tables (`>= 6.2 pt`), **all-chapter dual-mode net prose word envelopes** (zero-drift shared counter stripping math/tables/code/`\appendix`/Supplementary `companionTargets[]`; **Mode A 3-tier dynamic budgets** `P1` explicit/`author-decisions.json`/`section-task-cards.json`/`writing-standards/` `> P2` exemplar stats `> P3` `journal` `[150–250 / 750–1350 / 650–1400 / 1100–2600 / 1500–3800 / 180–350]` vs. `conference` `[120–220 / 500–950 / 400–850 / 850–1750 / 1000–2300 / 130–260]` across all 6 canonical chapters with shard-vs-full granularity; **Mode E full-chapter fixed-ratio envelopes** `Abstract`/`Conclusion` `±15%` + `Introduction` & all other body `chapters[]` `+25%/-25%`, honoring contract `allowSectionWordExpansion` & `chapterWordOverrides`, 3-step gradient severity `>max` error / `[0.75*min,min)` warning / `<0.75*min` error, and `(Recommended)` Option A/B/C Option-HITL conflict resolution: split detailed tables/proofs/ablations into Supplementary/Appendix, apply bounded contract/task-card overrides, or compress secondary background/dedup setup), and full Main + Supplementary Material parity; pairs substantive anchor locks with a TCB-sealed `consistency-lock.json` dictionary; bridges `main.aux`/`.bbl` into `hyperref`-safe 5-tuple `manuscript-aux-labels.tex` (0 bytes touched in `response-template.sty`, preserving dual-format `.tex` + `response-to-reviewers.pdf` + `response-to-reviewers.md`) while banning inline `...` excerpt smearing (`RL-9`) and asset/key/colloquial leaks (`RL-3b`, `RL-6e`); probes compiled PDFs for `Type3 === 0`, table font `>= 6.2 pt`, left-edge `|dx| <= 1.0 pt`, and side-by-side `|dy| <= 0.5 pt`; and rescues Windows PDF reader handle locks (`EBUSY`/`EPERM`/`EACCES`) into `<stem>.latest.pdf` with a top `> [!WARNING]` overwrite banner.
2. **Mode E Strictly Scoped Revision, Pure-Blue Marked PDF & Built-In XeLaTeX Response Letter (`v1.4.0` Flow 5)**: `revision-init` freezes `source-tree-sha256.json` and `working-copy-sha256.json` with byte-identical `CRLF/LF` + BOM cloning, resolves 3-tier response templates (`--response-template` → `inputs/response-template/` → built-in SHA-256-locked `plugin/assets/templates/response-letter/response-template.sty`), validates `v1.1`/`v1.2` `REQ-01..NN` contracts (`report_only` 6-zero lock + unique `anchorBefore + baselineExcerpt + anchorAfter` `count === 1`), and partitions disjoint file shards into `.accept-paper-swarm/ownership.json`. After `paper-reviser` shards finish, `revision-scope-audit` verifies zero source mutation and zero unauthorized out-of-anchor drift; `manuscript-lint --diff-only-against` demotes untouched legacy issues to `baselineInheritedAdvisories[]` while blocking Reviewer/Editor/Advisor patch prose in manuscript body `.tex`; `marked-manuscript` injects `RGB(0,0,255)` `\apsrev` / `apsrevblock` in an isolated sandbox with an inner `\ifAPSInAuthorCheck` lock so bold deep-orange `RGB(230,97,0)` `\authorcheck{TBD: ...}` markers pop cleanly and verifies `100%` stripped lexical token identity (`MH-1..MH-8`); and `response-letter-lint` (`RL-1..RL-12`) enforces per-comment pairing, exact `revisedexcerpt` match, page bounds, and `REQ` coverage in `<100ms`.
2. **Dedicated `<=10`-Page 300 DPI `pdf-checker-1..V` Blind Shards + Dirty-Page SHA-256 Lock (`v1.3.0` Flow 3)**: `pdf-probe` computes balanced `verifyShards[]` and `checkerTasks[]` (`1..10` pages per shard, zero cross-PDF mixing; 100% pages in Mode B, main text + references + math/table/algo/garbled appendices in Mode A). Each `pdf-checker-v` renders at most `<=10` 300 DPI `page_NNN.png` images into its own `<appData>/brain/<conv-id>/scratch/` directory with `±5`-line cross-shard `prevBoundaryContext` / `nextBoundaryContext`, writes `audit/shards/paper-XX-pAAA-BBB-check.md`, enforces per-page SHA-256 `--baseline --allowed-dirty-pages` on rework so untouched pages can never regress, and merges `audit/paper-XX-check.md` via `pdf-md-lint --check-audit-coverage`.
3. **Per-Chapter `0—7` De-Lexicalized Style Standards + Stage 2–4 Minimum Context Slicing (`v1.3.0` Flow 4)**: `style-builder` isolates raw extraction logs inside `work/02-style/process/` (`step-complete.json` 4 substantive checks) and emits clean `sections/std-*.md` (`OPTIONAL_REFERENCE_ONLY`, Columns `0—7`, `[SLOT]` skeletons stripped of bare numbers/exemplar names and separated from `<=35`-word coordinated short examples, verb collocation dual-check, 3-state `TERM-XX` glossary) plus 4-column `sections/std-cross-check.md`. Downstream `draft-writer`, `deai-checker`, and `paper-reviser` mount only their assigned 1–3 `sections/std-XX-*.md` files—cutting prompt context by `>70%` while eliminating cross-chapter template bleed.
4. **Stage 2b Shift-Left Outline Pre-Review & Whole-Paper Consistency (`v1.2.0`)**: before drafting, `outline-planner` submits `OUTLINE_STATUS: READY_FOR_PREREVIEW`, `sim-critic-1..2` check that each planned claim has matching evidence, and `critic-checker` gates `work/05-outline/audit/outline-prereview.md`. Task cards lock `acronym_registry[]` (`abstract` and `body` tracked as independent scopes), `concept_ownership[]`, and `style_section_paths[]`.
5. **Context-Isolated Blind `deai-checker` & Dual-Surface `\authorcheck{TBD:...}` (`v1.2.0` → `v1.4.0`)**: `deai-checker` is physically blocked from reading outlines, review comments, `revision-contract.json`, `response-letter/**`, metric ledgers, or `02-style/process/**`, auditing `.tex` purely as a domain scholar alongside `D1–D5` and `M1–M7` scanners. Genuine author-only gaps use `\authorcheck{TBD: ...}` (indexed across both manuscript and response surfaces in `paper-delivery.md` / `revision-delivery.md`, upgraded to a hard error under `--strict-submission`), while bare `TODO/FIXME` always block immediately.
6. **Dual-Mode Citation & ±2-Sentence Full-Text Verification (`v1.1.0`)**: `citation-map` expands `\input` trees, extracts `±2` surrounding sentences, and escalates `hasQuote` / `hasNumber` citations to Tier-2 full text (`ar5iv` / Unpaywall / PDF), or audits standalone `.bib` libraries with `--preserve-keys --preserve-order --style infer` (`0.6` threshold) and 5-state conservation.

Every revise loop is capped by a **3-Strike breaker**: after three rejected rounds the checker must post `@coordinator [escalate]`.

---

## 5. Five Cross-Role Collaboration Scenarios / 5 大跨角色协作场景

Finished groups park in `swarm_wait` (zero tokens, context kept) and answer tickets in `work/blackboard/tickets/<role>-<id>.json` (`QUERY_ONLY` 1-hop read-only reply vs. `ARTIFACT_UPDATE` with checker re-signing `v1.k -> v1.(k+1)`). Every ticket enforces `hop_ttl = 2`; a third hop becomes `@coordinator [escalate]`.

| # | Trigger / 触发 | Flow / 协同链 | Red line / 红线 |
| :--- | :--- | :--- | :--- |
| 1 `MISSING_CITATION` | Writer/reviser needs a reference or Nearest-Work novelty delta check / 写稿返修缺文献或最近工作差分核查 | writer leaves `PENDING_CITE_*` → `@lit-researcher` card + `bib-canonicalize` (`--preserve-keys` in Mode E) → `@lit-checker` signs → key returned | writers never search or touch `.bib`; `lit-researcher` never writes prose |
| 2 `CODE_DATA_VERIFY` | Code detail check or Stage 3 / Mode E CSV & code-version audit / 代码细节核实或返修期源码实验版本对账 | `@asset-organizer` answers with `file:line` or verifies historical results vs. current code → `@asset-checker` re-signs | no guessing, no bothering the author, no edits to user code/CSV |
| 3 `LATEX_OVERFLOW` | Over page limit or wide table overflow / 超页或宽表溢出 | `latex-typesetter` applies 5-tier table sizing or files a layout ticket → `@outline-planner` moves material to appendix | no silent text deletion, no non-proportional `\resizebox`, no `<7pt` fonts |
| 4 `CRITIC_FACT_DISPUTE` | Critique misread paper or asks impossible reruns / 审稿看漏原文或要求离谱 | `critic-checker` verifies with `@asset-organizer` / `@lit-researcher`; assigns `report_only` / `\NoChangeNeeded` or HITL options | no misread or out-of-contract edit reaches `paper-reviser` |
| 5 `AUTHOR_ESCALATION` | Only the human author knows (missing experiment, conflicting reviewers, missing manuscript ID) / 只有作者能拍板 | `asset-checker` (HITL #1) or `critic-checker` (HITL #2 / Mode E `hitl-revision-questions.json`) posts `@coordinator [escalate] NEEDS_INPUT` → `ask_question` | workers never pop up their own questions or fabricate missing metrics |

---

## 6. Engineering Guardrails & 17-Subcommand CLI / 内核级护栏与 17 子命令引擎

| Guardrail / 护栏 | Mechanism / 机制 |
| :--- | :--- |
| Single-writer & per-file shard ownership / 单写者与单文件分片主权 | `.accept-paper-swarm/ownership.json` (18 base roles + dynamic `paper-reviser-1..P` single-file shards locked by `revision-init --contract`) + `PreToolUse` hook |
| Symmetric zero trust & TCB lock / 双向对称零信任与返修基线硬锁 | Hard kernel invariants run **before** `ownership.json`: all 9 `*-checker` roles and `sim-critic` cannot write any producer output, `work/09-revisions/working-copy/**`, `response-letter/**`, `work/02-style/process/**`, or `deliverables/**`; no worker may ever write `work/09-revisions/baseline/**`, `work/09-revisions/revision-contract.json`, `<source_paper_dir>/**`, `src/`, `data/`, `inputs/`, `results/`, `*.cls`, `*.sty`, `*.bst`; `deai-checker` is blocked from reading/writing `revision-contract.json`, `response-letter/**`, `reports/**`, and `trace/**`; only `lit-researcher` writes `.bib` |
| Stop gate / 交付门禁 | All 18 roles require both status tokens and non-empty disk artifacts across Modes A–E (`critic-checker` supports `triage-report.md` or Mode E `revision-design.md`; `paper-reviser` supports `sections/`, `working-copy/`, or `response-letter/` + `trace/*.json`; `latex-typesetter` & `latex-checker` support `pass-a`, `pass-b`, `pass-marked`, and `response-letter`) |
| CSO security & clean-room isolation / 安全防逃逸与三区净室 | Default `cwd = process.cwd()`, component-by-component `lstatSync` symlink/NTFS-junction blocking (`assertSafeOutputTarget`), `%PDF-` magic & `4MB/32MB` `FlateDecode` zip-bomb cap, Brain `<conv-id>/scratch/**` render allowlist, `scaffold`-safe `response-template.sty` SHA-256 lock, `<100ms` $O(N)$ linear scanners |

`plugin/hooks/paper-tools-cli.mjs` is a zero-dependency Node `>= 20` CLI (**17 subcommands**, `<100ms` $O(N)$ linear-time scanners):

| Subcommand | What it does / 作用 |
| :--- | :--- |
| `init-workspace` | idempotent 38-dir `work/01-exemplars` … `work/09-revisions` (incl. Mode E `pass-marked`, `response-letter`, `baseline`, `working-copy`, `reports`), top-level `deliverables/`, 18-role `ownership.json`, `state.json`, and `resources-manifest.json` |
| `bib-canonicalize` | greenfield Google Scholar keys or `--preserve-keys --preserve-order --style infer`; published author/title upgrade, 5-class preprint guard, Windows-safe `DBLP:` card filenames, `--backup` (`.bak`) |
| `bib-audit` | required fields, `--key-policy google-scholar\|preserve`, dangling/uncited keys, `PENDING_CITE`, preprint & `is_retracted` gates, `hasQuote`/`hasNumber` `full_text` escalation audit, 5-state conservation (`✅+⚠️+❌+🚫+📎 === N`) |
| `citation-map` | `<100ms` recursive `\input/\include` scanner for 13+ `\cite*` commands (excluding `\cref/\Cref`); `±2` sentence context, `hasQuote`/`hasNumber`, 5-class preprint signals, `0.6` `inferBibStyle`, balanced `shards[]` |
| `lit-lookup` | CrossRef + OpenAlex (`abstract_inverted_index` decoding, `authorships` order, `is_retracted`) + Semantic Scholar + `doi.org` + `ar5iv`/Unpaywall; rejects `/pii/` DOI fabrication, blocks SSRF & strips `OPENALEX_API_KEY` on external redirects |
| `template-probe` | detects NeurIPS / ICML / ICLR / ACL / CVPR / ECCV / AAAI / IEEEtran / acmart / Springer LNCS / Elsevier (`elsarticle` + `cas-sc`/`cas-dc`), `venue_source`/`limit_source`, `--author-info` & `template_dummy_authors` |
| `log-audit` | LaTeX `!` & `file:line:` errors, `Float too large for page`, `Too many unprocessed floats`, `Package caption Warning: Unsupported document class`, undefined cites/refs, `Overfull \hbox > 3pt`, `.blg` errors, plus **`--pdf` physical geometry probe** (`Type3 = 0`, table font `>= 6.2 pt`, left-edge `|dx| <= 1.0 pt`, side-by-side `|dy| <= 0.5 pt`) |
| `manuscript-lint` | frozen-metric drift, `>=10-gram` overlap, expanded Reviewer/Editor/Advisor patch-phrase block in manuscript body prose, **`--diff-only-against <baseline>` (`baselineInheritedAdvisories[]` demotion)**, dual-mode `\authorcheck{TBD:...}` (`--strict-submission`), `abstract`/`body` acronym FSM, **`D1–D5`**, **`M1–M9`** (incl. `M3_prose_data_parens`, `M3_prose_paren_density`, `M3_prose_square_brackets`, `M4_prose_slash_abuse`, `M8_entity_font_and_hyphen_consistency`, **`M9_section_word_envelope`** dual-mode 3-tier `--chapter-budgets`/`--check-chapter-budgets`/`--author-decisions`/`--writing-standards` & Mode E `±15%/±25%` `--baseline-profile`/`--contract`), **`T1–T12`** (incl. `T3_caption_conciseness`, `T4_extreme_tabular_resizebox` `<6.2pt`, `T11_table_cell_clutter`, `T12_draft_float_lock_toggle`), `--companion-tex`, `--double-blind` |
| `stage-deliverable` | **4 clean-room modes**: `--mode paper`, `--mode pdf-markdown`, `--mode writing-standards`, and **`--mode paper-revision`** (`normal` / `review` / `--report-only`, `.xdv` stripping, `.cls/.sty` & `response-template.sty` SHA-256 verification, dual-format `response-to-reviewers/*.tex` + `.pdf` + `response-to-reviewers.md` + `manuscript-aux-labels.tex`, Supplementary PDFs, **Windows `EBUSY/EPERM` `<stem>.latest.pdf` fallback + `> [!WARNING]` recovery banner**, **`authorApprovalAudit` `decisionId` & SHA-256 traceability table**, dual-surface `pendingAuthorChecks` index) |
| `pdf-probe` | 3-tier PDF page/text probe (incl. pure Node Buffer `/Type /Page` + bounded `4MB` `FlateDecode` fallback), `--allow-external-input` read-only guard, `13..25`p `extractChunks[]`, `<=10`p `visualOcrSubShards[]`, and Mode A/B `verifyShards[]` + `checkerTasks[]` (`1..10` pages/shard) |
| `pdf-render-pages` | `resolveSafeRenderDir` Brain `<conv-id>/scratch/**` allowlist (blocking `.system_generated` & junctions), 300 DPI 4-tier rasterizer (`pymupdf` → `pdftoppm` → `pypdfium2/pdf2image` → `magick`), `page_001.png` + PNG IHDR cache skip, `--md` line spans & `±5`-line boundary context |
| `pdf-md-lint` | **L1–L10** static gates (page anchors, `$...$`/`$$...$$` balance, garbled chars, zero-translation CJK-in-EN block, anti-lazy-table-placeholder block, pipe-table geometry, reference anti-gluing, `.layout.json` check, per-page SHA-256 `--baseline --allowed-dirty-pages` lock) + `--check-audit-coverage` |
| `style-lint` | **S1–S6** style-pack validator (`0—7` columns + 4-col `std-cross-check.md` + `step-complete.json`, `[SLOT]` rules, slot-broken `10-gram` & `<=35`-word example cap, quarantine literal audit, Column 7 anti-pattern exemption, 3-state `TERM-XX` alignment) |
| `revision-init` | byte-identical `CRLF/LF` + BOM source cloning, dual SHA-256 baselines (`source-tree-sha256.json`, `working-copy-sha256.json`), auto-discovery of `writing-standards/` & Supplementary `companionTargets[]`, `baseline-profile.json` extraction, TCB sealing of `work/09-revisions/consistency-lock.json`, 3-tier `response-letter` template staging + `stySha256` verification + initial `manuscript-aux-labels.tex`, `v1.1`/`v1.2` contract check, **`--require-plan-approval` (`[PLAN_APPROVAL_MISSING]`) & `--amend-contract` / `--decision-id` (`[AMENDMENT_MISSING_AUTHOR_APPROVAL]`, 0-byte in-flight `working-copy/` loss, `amendmentHistory[]` SHA-256 chain)**, and bipartite shard `ownership.json` locking |
| `revision-scope-audit` | dual-layer cryptographic scope gate: `sourcePaperUntouched` bijection, pure `report_only` `(0,0,0)` byte lock, unauthorized & `.cls/.sty/.bst` SHA-256 immutability, in-file `anchorBefore..anchorAfter` corridor conservation + **`consistency-lock.json` zero-residual out-of-anchor reduction (`consistencyWhitelistedChanges[]`)**, `EOL/BOM` + `\label` + `.bib` key preservation, and `UNFULFILLED_REVISE_REQ` trace reconciliation |
| `marked-manuscript` | `--action prepare` & `--action verify`: isolated `RGB(0,0,255)` `\apsrev`/`apsrevblock` injection with nested orange `\ifAPSInAuthorCheck` priority lock (`[#1]` zero double-`TBD:` prefix), **MH-1..MH-8** LaTeX anti-crash guards, `deletedSpans[]` extraction, `manuscript-aux-labels.tex` refresh, zero markup leak in clean `.tex`, `100%` stripped token identity, and clean/marked page-count comparison |
| `response-letter-lint` | `<100ms` $O(N)$ **RL-1..RL-12** gate (incl. **`RL-3b`** asset/BibKey/`\label` leak block, **`RL-6e`** `!`/colloquial/`RGB(...)`/blunt-rejection block, **`--sync-aux`**, **strict `RL-9` ban on inline `...` excerpt smearing**, and **`RL-12` auto-exemption for `origin: "author_approved_unplanned"` / `requiresReviewerResponse: false`**): controlled `\authorcheck` vs. bare `TODO`, 6 required `\Set*` metadata macros & mandatory `manuscriptchange[location]`, EN/ZH AI provenance & local-path leak blocks, `we will` future-promise block, per-comment `COMMENT -> RESPONSE -> CHANGE|NO_CHANGE` pairing FSM, verbatim `revisedexcerpt` match, page-count bounds, `\ChangeScreenshot` check, and `REQ-01..NN` contract coverage |

```bash
node "<plugin-root>/hooks/paper-tools-cli.mjs" revision-init --cwd "<project>" --source-paper-dir inputs/my-paper --contract work/09-revisions/revision-contract.json --mode review --pretty
node "<plugin-root>/hooks/paper-tools-cli.mjs" revision-scope-audit --cwd "<project>" --source-paper-dir inputs/my-paper --baseline-dir work/09-revisions/baseline --working-copy work/09-revisions/working-copy --contract work/09-revisions/revision-contract.json --pretty
node "<plugin-root>/hooks/paper-tools-cli.mjs" marked-manuscript --cwd "<project>" --action verify --clean-dir work/07-latex/pass-b/build --marked-dir work/07-latex/pass-marked/build --pretty
node "<plugin-root>/hooks/paper-tools-cli.mjs" response-letter-lint --cwd "<project>" --response work/09-revisions/response-letter --revised-tex-dir work/09-revisions/working-copy --contract work/09-revisions/revision-contract.json --pretty
node "<plugin-root>/hooks/paper-tools-cli.mjs" stage-deliverable --cwd "<project>" --mode paper-revision --revision-mode review --pretty
```

Exit codes: `0` clean, `1` blocking findings (`ok: false`, see `errors[]`), `2` bad arguments, path traversal, or symlink/junction escape.

`plugin/hooks/aps-runtime-cli.mjs` also provides **6 multi-host self-update, guided onboarding & next-step navigation, style, self-check, blackbox, and dual-track retro governance subcommands** (`v1.7.0` → `v1.9.0`, alongside `board`, `role-gate`, `snapshot`, `ownership-audit`, `run`, `workspace-hooks`, `register-session`):

| Runtime Subcommand | What it does / 作用 |
| :--- | :--- |
| `update <check\|upgrade\|snooze\|handoff-status\|handoff-consume>` | Pre-use fast GitHub update check (`~/.accept-paper-swarm/update-state.json` 15m `<1ms` warm cache, 3m offline backoff, `<=1200ms` Fail-Open `git ls-remote`, `aheadOfRemote` dev-commit guard, 7/40-char SHA parity), coordinator-only `DIRTY_DEV_REPO_PROTECTED`-safe self-upgrade (`~/.accept-paper-swarm/src` + `install-receipt.json`-targeted multi-host & workspace sync + auto `--doctor`), per-commit `snooze`, and 15m `0600` redacted `<stateRoot>/handoffs/<sha256(cwd)>.json` single-claim task handoff (`FORBIDDEN_WORKER_SELF_UPDATE_ACTION` dual-layer worker lock) |
| `guide <intake\|next\|init-folders>` | `< 50 ms` 0-network/0-subprocess/0-write 9-slot workspace asset intake + 0-secret boolean `OPENALEX_API_KEY`/Firecrawl/TeX probe (`READY_DIRECT` `<= 2`-line veteran fast-pass vs. `NEEDS_ONBOARDING` A/B/C onboarding), coordinator-only component-`lstatSync` symlink/Junction/ADS-safe Mode A–E empty folder skeleton + `'wx'` `inputs/README-素材摆放指南.md` (`100%` 0-overwrite, `FORBIDDEN_WORKER_GUIDE_ACTION` dual-layer worker & `deai-checker` lock), and `<= 6`-line jargon-free 4-host `👉 下一步推荐` cards across all 7 conversation-end nodes (`--asking-question` suppression, 0 clutter in `deliverables/`) |
| `style <list\|show\|create\|select\|inject\|export\|import\|clone\|set-default\|delete\|rollback>` | Hot-swappable `aps-style-profile/1` management across `~/.accept-paper-swarm/styles/` and read-only `inputs/author-styles/`: 5 anti-bloat locks (`<= 15` rules, `<= 90` chars 1-line, duplicate-topic forced `UPDATE`), zero-privacy/zero-spoiler guards, `work/00-intake/active-style-profile.{json,md}` workspace TCB freeze, 12-role `style inject` (incl. `deai-checker` pinhole), and 1s `gen-XXX` `rollback` |
| `doctor` (alias `node scripts/install.mjs --doctor`) | `< 200 ms` `0-Token` 7-check 4-host health probe: `install-receipt.json` (7/40-char SHA compatible) vs. installed Antigravity / Claude Code / Codex / Gemini CLI bundles (`HOST_VERSION_TEAR` + `--force-reinstall` hint), in-process hook `< 5 ms` no-op probe (incl. `pre-prompt-update.mjs`), `response-template.sty` SHA-256, TeX/PDF `PATH` probe, `styles/` + `diagnostics/` health, and 0-network `< 1 ms` `SELF_UPDATE_CACHE` inspection |
| `diagnose <status\|latest\|backlog\|ack\|report>` | Silent-until-broken `D1..D8` runtime fault blackbox (`< 1 ms` hot path, `>= 2` consecutive `GATE_RETRY_FRICTION` escalation, `[swarm-bug: ...]` whistleblowing, 3-stage path/key + payload-skeleton + unpublished-manuscript redaction, 12-char fingerprint dedup into `.accept-paper-swarm/diagnostics/SWARM_BUG_REPORT.md` & `~/.accept-paper-swarm/diagnostics/latest.md`) |
| `retro <feedback\|harvest\|propose\|mark-yielded\|apply\|skip\|policy>` | Real-time `retro feedback` ledger (`work/blackboard/author-feedback.jsonl`) + post-delivery 5-source `retro harvest` generating `<= 45`-line plain-language `work/blackboard/RETRO_CARD.md` and cross-paper `~/.accept-paper-swarm/diagnostics/optimization-backlog.md`, guarded by `FORBIDDEN_WORKER_RETRO_ACTION` and turn-yield `SELF_APPROVAL_SAME_TURN_BLOCKED` |

---

## 7. Repository Layout / 目录结构

```text
antigravity-accept-paper-swarm/
├── plugin/                                   # Antigravity 2.0 plugin payload & SSOT (plugin root)
│   ├── plugin.json                           # v1.9.0 manifest (5 co-origin modes, pre-use self-update, guided intake & 7-node next cards, 17 CLI tools)
│   ├── hooks.json                            # Antigravity PreToolUse + Stop gate + flat PreInvocation (pre-prompt-update.mjs)
│   ├── rules/AGENTS.md                       # 5-mode trigger + worker model/update/guide/style-TCB lock + multi-swarm courtesy rule (<= 2 KB)
│   ├── assets/templates/response-letter/     # built-in XeLaTeX response-letter template + template-manifest.json (stySha256-locked)
│   ├── hooks/
│   │   ├── lib-swarm-scope.mjs               # 18-role registry, fast path, model-switch lock, TCB/control-plane & deai pinhole invariants
│   │   ├── pre-prompt-update.mjs             # v1.8.0 4-host Fail-Open pre-prompt update check (<0.5ms 4-gate filter) & 0600 handoff claim
│   │   ├── lib-self-update.mjs               # v1.8.0 15m/3m update cache, SafeGitRemoteUrl, receipt-targeted self-upgrade, 0600 handoff & loopback RPC
│   │   ├── lib-workflow-guide.mjs            # v1.9.0 <50ms 9-slot read-only intake, 0-secret boolean env probe, wx folder skeleton & <=6-line 7-node next cards
│   │   ├── pre-tool-write.mjs                # Antigravity PreToolUse entry (write_file|edit_file|swarm + D1/D2/D7 telemetry)
│   │   ├── stop-gate.mjs                     # turn settlement + 18 ROLE_CONTRACTS + coordinator turn-end & D3/D8 telemetry
│   │   ├── hook-entry.mjs                    # unified multi-host hook dispatcher (pre-tool / subagent-* / stop / Agent Teams)
│   │   ├── aps-runtime-cli.mjs               # blackboard, role-gate, snapshot/ownership-audit, run, update, guide, style, doctor, diagnose, retro
│   │   ├── lib-swarm-diagnostics.mjs         # v1.7.0-v1.8.0 D1-D8 blackbox, 40-char install-receipt, 7/40-char tear guard & 7-check doctor
│   │   ├── lib-style-profiles.mjs            # v1.7.0 aps-style-profile/1 CRUD, 5 anti-bloat locks, 12-role style inject & gen-XXX rollback
│   │   ├── lib-retro-audit.mjs               # v1.7.0 5-source retro harvest, <=45-line RETRO_CARD.md, turn-yield lock & optimization backlog
│   │   ├── swarm-lock-cli.mjs                # session freeze / lock CLI (--host aware)
│   │   ├── paper-tools-cli.mjs               # deterministic paper engine facade (17 subcommands)
│   │   ├── lib-prose-table-lint.mjs          # O(N) prose/caption/table/response-letter cleanliness scanners (M3/M4/M8/M9/T3/T4/T11/T12/RL-3b/RL-6e/RL-9)
│   │   ├── lib-revision-baseline.mjs         # writing-standards & companion discovery, baseline-profile.json, dual-layer consistency reduction
│   │   ├── lib-aux-bridge.mjs                # main.aux/.bbl hyperref-safe 5-tuple bridge & Windows EBUSY .latest.pdf lock fallback
│   │   ├── lib-pdf-geometry.mjs              # pure-Node PDF physical geometry probe (Type3=0, >=6.2pt table font, dx/dy alignment)
│   │   ├── core/                             # host-profile (resolveApsUserHome), identity, shell-guard, run-state (ledger seal), codex-workspace
│   │   └── adapters/                         # claude-code, codex (+ apply-patch parser), gemini-cli
│   └── skills/                               # 1 + 18 = 19 skills (SSOT)
│       ├── accept-paper-swarm/               # coordinator (Step 0.0 update/handoff, Step 0.1 guide intake & 7-node next cards) + 8 shared playbooks/manuals
│       └── accept-paper-swarm-<role>/        # pdf-reader … revision-checker + deai-checker (+ scholarly-sources-playbook.md)
├── hosts/                                    # per-host overlays (claude-code, codex, gemini-cli, _shared)
├── orchestrator/                             # aps-swarm headless orchestrator (doctor, bib-audit, local update-cache summary, shared proc.mjs)
├── examples/swarm-ownership.example.json     # 18-role ownership reference (with Mode E & process/ isolation)
├── scripts/
│   ├── build-targets.mjs                     # compiles plugin/ + hosts/ -> dist/<host>/ (40-char sourceMeta, pre-prompt hooks, rewriteSkillForHost)
│   ├── validate-targets.mjs                  # zero-leak, pre-prompt hook wiring, TOML syntax, manifest & --with-cli validator
│   ├── install.mjs                           # multi-host installer/uninstaller (--doctor, 40-char install-receipt.json, preserves styles/diagnostics)
│   ├── validate-plugin.mjs                   # Antigravity spec + 3-color DFS 0-cycle DAG + 5-registry parity & .sty SHA-256 validator (v1.9.0)
│   └── scaffold.mjs                          # clone into a new domain swarm (renames 1+18 skills, preserves .sty SHA-256)
├── tests/                                    # node:test suites (Flows 1-5 + v1.6.0-v1.9.0 suites, multi-host hooks, build/install, ReDoS)
├── docs/specs/                               # product & architecture specs (v1.0 -> v1.9.0)
├── install.ps1 / install.sh / uninstall.*    # global (40-char receipt, -SkipTests/--skip-tests) or workspace (0 HOME write) install; preserves assets
└── ARCHITECTURE.md                           # layering, acyclic hooks DAG, kernel invariants, stop gate, 17+6 CLIs, multi-host layer
```

### Scaffold a sibling swarm / 生成兄弟插件

```bash
npm run scaffold -- --slug thesis-lab-swarm --title "Thesis Lab Swarm" --domain "thesis writing" --out ../antigravity-thesis-lab-swarm
```

All 19 skill folders (`1 + 18`) and shared reference manuals are copied and renamed to the new slug, `.gitignore` is rewritten (`.accept-paper-swarm/` → `.thesis-lab-swarm/`), `response-template.sty` preserves its exact `stySha256` byte hash, and `.git`, `node_modules`, `.gstack`, `work`, `.accept-paper-swarm` are never copied.

---

## 8. Acknowledgements / 开源标杆致谢

This swarm borrows methods from actively maintained open-source projects, and splits each idea into a dedicated maker/checker pair or a deterministic script.
本插件吸收了以下持续维护的开源项目的方法论，并拆解到专职角色或确定性脚本中。

| # | Project / 项目 | What we borrowed / 吸收的机制 | Used by / 赋能角色 |
| :--- | :--- | :--- | :--- |
| 1 | [MinerU](https://github.com/opendatalab/MinerU) | two-column reading order, header/footer stripping, formula to LaTeX | `pdf-reader`, `pdf-checker` |
| 2 | [Docling](https://github.com/docling-project/docling) | section tree, table structure, page + bounding box mapping | `pdf-reader` |
| 3 | [Marker](https://github.com/datalab-to/marker) | fast PDF → Markdown, cross-page tables | `pdf-reader`, `pdf-checker` |
| 4 | [Claude Scientific Writer](https://github.com/K-Dense-AI/claude-scientific-writer) | `plugin.json + SKILL.md + scripts/` layout, style calibration, research-first, citation audit scripts | `style-builder`, `draft-writer`, `draft-checker`, CLI |
| 5 | [SurveyForge](https://github.com/InternScience/SurveyForge) | exemplar `AttributeTree` structure, incremental retrieval | `style-builder`, `outline-planner`, `lit-researcher` |
| 6 | [data-to-paper](https://github.com/Technion-Kishony-lab/data-to-paper) | backward data chaining from numbers to CSV cells and code lines | `asset-organizer`, `asset-checker`, `draft-checker` |
| 7 | [AutoResearchClaw](https://github.com/aiming-lab/AutoResearchClaw) | numeric registry audit, `PROCEED / REFINE / PIVOT`, `SmartPause` | `asset-organizer`, `revision-checker`, coordinator |
| 8 | [PaperQA2](https://github.com/Future-House/paper-qa) | paper search with retraction check, evidence gathering, `InsufficientInformation` | `lit-researcher`, `lit-checker` |
| 9 | [ScholarCopilot](https://github.com/TIGER-AI-Lab/ScholarCopilot) | retrieval interrupt while writing (`[CITE_NEEDED]`) | `draft-writer`, `paper-reviser` |
| 10 | [WriteHERE](https://github.com/principia-ai/WriteHERE) | heterogeneous search / reasoning / composition nodes, suspend and resume | `draft-writer`, `paper-reviser` |
| 11 | [rebiber](https://github.com/yuchenlin/rebiber) | arXiv → published venue upgrade with stable keys | `lit-researcher`, CLI |
| 12 | [bibtex-tidy](https://github.com/FlamingTempura/bibtex-tidy) | dedup, field normalization, `{BERT}` case protection, escaping | `lit-researcher`, `lit-checker`, CLI |
| 13 | [PaperOrchestra](https://github.com/google-research/paper-orchestra) | outline with macro vs. micro citation slots, per-section parallel writing | `outline-planner`, `draft-writer` |
| 14 | [STORM / Co-STORM](https://github.com/stanford-oval/storm) | shared blackboard, low-interruption HITL steering | coordinator, `work/blackboard/` |
| 15 | [Paper2Poster](https://github.com/Paper2Poster/Paper2Poster) | painter ⇄ commenter loop, geometry fix vs. content overload negotiation | `latex-typesetter`, `latex-checker` |
| 16 | [AI-Scientist-v2](https://github.com/SakanaAI/AI-Scientist-v2) | clean-context review, `{PNG, caption, text}` visual inspection | `latex-checker`, `sim-critic` |
| 17 | [MARG](https://github.com/allenai/marg-reviewer) | cross-section verification before critique | `sim-critic`, `critic-checker` |
| 18 | [AgentReview](https://github.com/Ahren09/AgentReview) | fact clarification before grading, bias calibration | `critic-checker` |
| 19 | [DeepReviewer-v2](https://github.com/ResearAI/DeepReviewer-v2) | live novelty search, mandatory text anchors | `sim-critic`, `critic-checker` |
| 20 | [TreeReview](https://github.com/YuanChang98/tree-review) | falsifiable claim/equation/experiment question tree | `sim-critic`, `critic-checker` |
| 21 | [AgentLaboratory](https://github.com/SamuelSchmidgall/AgentLaboratory) | on-call experts, `PaperReplace` minimal-blast-radius edits | `paper-reviser`, `revision-checker` |
| 22 | [MetaGPT](https://github.com/FoundationAgents/MetaGPT), [LangGraph-Swarm](https://github.com/langchain-ai/langgraph-swarm-py), [Magentic-One](https://github.com/microsoft/autogen), [CAMEL](https://github.com/camel-ai/camel) | role-private documents, whitelisted handoffs, progress ledger with `max_stalls = 3`, blocked-downstream refill tickets | coordinator, hooks |

---

## 9. Antigravity Swarm Ecosystem / 矩阵项目

| Repository | Domain |
| :--- | :--- |
| [antigravity-swarm-template](https://github.com/cxbrucewayen/antigravity-swarm-template) | Official-spec starter template (base chassis) |
| [antigravity-gstack-swarm](https://github.com/cxbrucewayen/antigravity-gstack-swarm) | Full-stack software engineering team |
| [antigravity-eureka-research-swarm](https://github.com/cxbrucewayen/antigravity-eureka-research-swarm) | End-to-end automated scientific research |
| [antigravity-accept-paper-swarm](https://github.com/cxbrucewayen/antigravity-accept-paper-swarm) | Academic paper writing, PDF/style distillation, BibTeX audit & scoped revision |
| [antigravity-atlas-figure-swarm](https://github.com/cxbrucewayen/antigravity-atlas-figure-swarm) | Scientific system overview and paper figure generation |
| [antigravity-lumiere-film-swarm](https://github.com/cxbrucewayen/antigravity-lumiere-film-swarm) | Full-pipeline AI microfilm studio |
| [antigravity-viral-media-swarm](https://github.com/cxbrucewayen/antigravity-viral-media-swarm) | Data-driven social media operations |

## License

Released under the [MIT License](./LICENSE).
