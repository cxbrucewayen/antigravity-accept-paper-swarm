# `accept-paper-swarm` `v1.4.0` 流程 5（模式 E：审稿人/导师意见严格限域返修与审稿回信双色闭环）工程架构与冻结接口契约说明书

- **目标版本**：`v1.4.0`（在 `v1.3.0` 四大同源净室模式、18 专职角色与 13 确定性 CLI 子命令底座上，新增**模式 E：`paper-revision` 严格限域返修与审稿回信双色闭环**）
- **上游批准基线**：用户定稿方案 `flow5_paper_revision_upgrade_plan.md`（修订版 v2）、5 份 Flow 5 底层拆解报告（`01`、`02`、`03`、`05`、`06`）及只读参考源 `FlowCopilot/templates/res/LaTeX论文审稿回信模板`（对外部参考仓全程保持 **100% 绝对物理只读**）
- **运行时与零外部依赖铁律**：Google Antigravity 2.0 原生 `/swarm` 插件规范 · Node.js `>= 20.0.0` 标准库（**零外部 NPM 运行时依赖、零 Python 运行时依赖**）
- **架构守恒红线**：
  1. `PAPER_SWARM_ROLES` 严格维持 **18 个专职角色零膨胀**（`1 总控 + 18 专职 = 19` 技能目录，绝不新增 `reviewer-*` 等与 `gstack-swarm` 冲突的角色名）；
  2. `SUBCOMMANDS` 在保持前 **13 个子命令原序 100% 不变**的前提下，按固定顺序追加 **4 个新确定性子命令**（共 **17** 个子命令及同名 camelCase ESM 导出函数）；
  3. 跨论文正文与审稿回信全链路统一**「已确认修改标标准纯蓝 `RGB(0,0,255)` + 不确定待作者决策项标醒目粗体深橙 `RGB(230,97,0)` `\authorcheck{TBD: ...}`（内层橙色优先级布尔锁 `\ifAPSInAuthorCheck`）」**。

---

## 0. Scope Challenge、历史教训复盘（Prior Learnings）、现实核验（Reality Check）与两次设计比选（Design-Twice）

### 0.1 Scope Challenge 与最小完备架构边界
1. **业务范围精准解禁 vs 正文纯净度绝对坚守**：
   - 解除 `v1.0.0–v1.3.0` 在清单、路由规则、总控技能、派单模板、文档与对应旧测试中写死的“不处理投稿后审稿回复 / 禁 `rebuttal | response letter | point-by-point`”业务范围锁，正式引入**模式 E（`paper-revision`）**，覆盖 `normal`（导师/合作者修改意见）与 `review`（期刊/会议审稿人返修意见）双轨场景；
   - **100% 保留并加固论文正文零补丁腔门禁（`paperBodyPolicy`）**：论文 `.tex` 正文严禁出现任何 *"As suggested by Reviewer 2"*、*"In this revised manuscript"* 等审稿对话腔（所有回应仅允许出现在独立的 `response-to-reviewers/` 与 `revision-changelog.md` 中），盲读角色 `@deai-checker` 继续对审稿意见、返修合同与审稿回信实施物理隔离盲审。
2. **淘汰串行冷会话与隐藏过程目录污染**：
   - 摒弃原单线程流程 `parallel: false + newChatPerItem: true`（25 条意见串行重开 27 次冷会话、同章前后互相覆盖）的缺陷，升级为**「`1 REQ : 1 Contract Item` 账本守恒 + 二分图无交集文件分片真并行（Wave 1）+ `paper-reviser-1` 首尾脊梁同步屏障（Wave 2）」**；
   - 摒弃在用户副本根目录塞入 `.flowcopilot-revision/` 隐藏文件夹的做法，所有基线快照、合同、溯源账本与构建中间树 100% 隔离在群智沙箱 `work/` 内，通过 `stage-deliverable --mode paper-revision` 向 `deliverables/<lockedRevisionFolderName>/` 导出零过程垃圾的出版级净室包。

### 0.2 `v1.2.0` / `v1.3.0` 安全、性能与工程教训强制复盘（`gstack learnings-search` + CSO 红线）

下游 `be-dev-16..19` 在编码时必须逐条落实以下 7 项已验证铁律，严禁重犯历史缺陷：

| 编号 | 历史教训来源 | 强制工程防线（违反即阻断合入） |
| :-: | :--- | :--- |
| **L1** | `[CSO-120-01]` / `[CSO-130-01]`<br>省略 `--cwd` 时相对/外部路径逃逸 | `resolveInsideWorkspace(p, cwd, label)` 在未显式传 `--cwd` 时**必须锚定 `process.cwd()`**，拒绝 `../outside` 越界路径并抛 `PaperToolsError(..., 2)`（退出码 `2`）。仅当子命令显式支持且传入 `--allow-external-input` 时，才允许通过专用的只读源守卫读取工作区外路径（**一切写输出路径永远严禁逃出 `--cwd`**）。`tests/flow34-ocr-style-fusion.test.mjs:1542` 强断言 `cliInvocations.length === SUBCOMMANDS.length`（必须同步补齐全部 17 项无 `--cwd` 越界拦截用例）。 |
| **L2** | `[CSO-130-02]`<br>软链 / Windows NTFS Junction 写穿与设备名注入 | 所有文件与目录落盘必须前置调用 `assertSafeOutputTarget(destAbs, outRootAbs, root, label)`（从 `root` 到 `destAbs` **逐级 `fs.lstatSync`** 拦截符号链接与 NTFS Junction，拒绝写入 `READ_ONLY_TOP_DIRS` 与 `.accept-paper-swarm/`）；所有源目录遍历必须使用 `inspectSafeSourcePath` / `walkSafeSourceFiles`（`lstatSync` + `resolveDeepestRealPath` / `fs.realpathSync.native`），全面拦截 NUL 字节、NTFS ADS 流（`file.tex:stream`）与 Windows 保留设备名（`CON/PRN/AUX/NUL/COM1..9/LPT1..9`）。 |
| **L3** | `[CSO-130-04]` / `CSO #70`<br>60KB 恶意单行触发灾难性回溯（ReDoS） | 新增 `marked-manuscript` 与 `response-letter-lint` 严禁使用跨行惰性量词 `[\s\S]*?`、嵌套不定长量词或无界 `\s+` 匹配大文本块！环境切片一律采用 `indexOf('\\begin{...}')` + `indexOf('\\end{...}')` 或 `readBalanced(...)` 线性扫描，词间空白统一使用有界字符类 `[ \t\n]{1,12}`，单次 60KB 恶意单行负载耗时必须严格 **`< 100 ms`**（时间复杂度 $O(N)$）。 |
| **L4** | `validate-plugin.mjs:323` & `template-plugin.test.mjs:601`<br>个人路径字面量与裸环境变量泄漏 | `plugin/` 下任何代码、模板（含 `.tex`/`.sty`）与技能文档严禁出现本机个人主目录字面量（正则构造须采用字符串分段拼接）；所有 `SKILL.md` 与 `references/*.md` 中的 CLI 示例统一写 `<plugin-root>` 与 `<project-cwd>`，**严禁在 `run_command` 示例中裸写 `$PLUGIN_ROOT`**。 |
| **L5** | `validate-plugin.mjs:122-130` & `template-plugin.test.mjs:578-579`<br>`AGENTS.md` 预算超限或误加 Frontmatter | `plugin/rules/AGENTS.md` 必须是**无 YAML frontmatter（严禁 `---` 开头）**的纯 Markdown，且 UTF-8 字节长度严格 **`<= 2048` bytes**（触发任何 `warnings` 均会导致 `validatePlugin` 零警告单测失败）。 |
| **L6** | `scripts/scaffold.mjs:42`<br>派生新领域 Swarm 时 `.sty` 哈希漂移 | `scripts/scaffold.mjs` 的 `TEXT_EXT_RE` 会重写文本文件中的 `accept-paper-swarm` 字面量。因此：① **内置 `plugin/assets/templates/response-letter/response-template.sty` 内部注释、包名与宏名严禁出现 `accept-paper-swarm` 字面量**（统一用中立前缀 `APS...` 与 `response-template`）；② **严禁将 `.sty` 加入 `scaffold.mjs` 的 `TEXT_EXT_RE`**，确保 `npm run scaffold` 派生后 `response-template.sty` 字节级 SHA-256 与 `template-manifest.json.stySha256` 100% 恒等！ |
| **L7** | `gstack learnings-search`<br>`[pregate-unimported-hook-test-stem]` | 独立通过 `spawnSync` 调用但未被单测 ESM `import` 的 `plugin/hooks/*.mjs` 脚本会被 `gstack-checks` 标为 `UNMAPPED`。本轮**不新增任何独立 `plugin/hooks/*.mjs` 文件**，全部 4 个新子命令统一内聚在 `plugin/hooks/paper-tools-cli.mjs` 中并导出同名 ESM 函数由测试集直接 `import` 覆盖。 |

### 0.3 Reality Check（`gstack-plan-reality` Tier-1 Receipts）

| Premise / Check | Claim | Receipt (`file:line`) | Verdict |
| :--- | :--- | :--- | :--- |
| `SUBCOMMANDS` 当前精确注册 13 项 | `paper-tools-cli.mjs` 冻结了 13 个子命令，且 `paper-tools-cli.test.mjs` 与 `flow34-ocr-style-fusion.test.mjs` 双重硬锁数组长度与顺序 | `plugin/hooks/paper-tools-cli.mjs:11862-11876`, `tests/paper-tools-cli.test.mjs:1165-1180`, `tests/flow34-ocr-style-fusion.test.mjs:1542` | VERIFIED |
| 存量测试存在 2 处反 Rebuttal 字面量锁 | `template-plugin.test.mjs` 与 `flow34-ocr-style-fusion.test.mjs` 对清单/技能/文档断言 `doesNotMatch(/rebuttal\|response letter\|point-by-point/i)` | `tests/template-plugin.test.mjs:581-592`, `tests/flow34-ocr-style-fusion.test.mjs:1501-1502` | VERIFIED |
| 正文补丁腔拦截单测仅校验 `revisionPatchPhrases` 非空与 `ok:false` | 将 `paper-tools-cli.mjs:6683` 报错文案改为 `"in manuscript body prose"` 对原单测 100% 零破坏兼容 | `plugin/hooks/paper-tools-cli.mjs:6683`, `tests/paper-tools-cli.test.mjs:1025-1030` | VERIFIED |
| `\authorcheck` 既有调用端自带 `TBD:` 前缀 | 存量测试调用写 `\authorcheck{TBD: ...}`，宏体必须渲染为 `[#1]` 而非 `[TBD: #1]` 以避免 `[TBD: TBD: ...]` 双重前缀 | `tests/flow2-latex-paper-fusion.test.mjs:473,725-737`, `plugin/hooks/paper-tools-cli.mjs:4836-4870` | VERIFIED |
| 原回信模板存在跨页表格丢蓝、图题孤立分页与缺图静默灰框 | `response-template.sty` 未设 `colupper`、`\ChangeScreenshot/\ChangeFigure` 用可分页 `center`、缺图走 `\IfFileExists` 静默输出提示框且强绑 `FandolSong-Regular` | `G:/vscode/FlowCopilot/templates/res/LaTeX论文审稿回信模板/response-template.sty:20-22,188-200,250-272` | VERIFIED |
| `LATEX_BUILD_GARBAGE_RE` 尚未剥离 XeLaTeX `.xdv` 中间文件 | 当前垃圾剥离正则包含 `aux/log/out/bbl/...` 共 16 类后缀但缺少 `xdv` | `plugin/hooks/paper-tools-cli.mjs:6749-6750` | VERIFIED |

```text
REALITY: premise-table pass 6/6 core architectural & compatibility premises verified against v1.3.0 repo and read-only reference template unverified=0 plugin/hooks/paper-tools-cli.mjs:11862
REALITY: already-done pass git HEAD is v1.3.0 baseline; Mode E CLI subcommands and response-letter template not yet built plugin/plugin.json:4
REALITY: surface-check pass Verified all 13 existing CLI flags, stop-gate ROLE_CONTRACTS, lib-swarm-scope invariants, and validate-plugin rules plugin/hooks/stop-gate.mjs:118
REALITY: binding-decisions pass Locked user v2 plan: built-in response-template.sty, pure blue RGB(0,0,255) + deep orange RGB(230,97,0) \authorcheck, 1+18 roles, strict_explicit_only plugin/rules/AGENTS.md:3
REALITY: numbers pass 17 CLI subcommands [measured: plugin/hooks/paper-tools-cli.mjs:11862], 16 Mode E state-matrix cells [measured: .gstack/state-matrix-arch.jsonl:20], <=2048B AGENTS.md cap [measured: scripts/validate-plugin.mjs:128] .gstack/state-matrix-arch.jsonl:20
REALITY: deferred-asks pass Unattended multi-GPU training execution remains delegated to eureka-research-swarm; Mode E handles missing experiments via HITL or controlled orange \authorcheck + recovery conditions plugin/skills/accept-paper-swarm/SKILL.md:38
REALITY: pr-count pass Single v1.4.0 release wave partitioned into 4 strictly disjoint parallel implementation shards (be-dev-16..19) .gstack/swarm-ownership.json:656
```

### 0.4 两次设计比选（Two Shapes Before One）与八大架构红旗筛查

- **候选形态 A（单源码编译开关 + 外部 Python 审计脚本 + 串行逐题改稿）**：
  - 在洁净论文 `main.tex` 中常驻 `\newif\ifAPSRevisionMarked` 并把 `\apsrev{...}` 留在正式投稿源码内；直接拷贝 `audit_response.py` 通过 `spawnSync('python', ...)` 执行回信检查；沿用逐条 `REQ` 串行会话修改。
  - *否决原因*：① 洁净投稿源码残留自定义审阅宏，违背出版社/arXiv 纯净源码要求且干扰 `manuscript-lint`；② 引入 Python 运行时依赖破坏本插件 Node `>=20` 零外部依赖承诺，且无法校验 `revisedexcerpt` 与终稿 `.tex` 同步；③ 同章多条 `REQ` 串行冷启动易引发前后覆盖。
- **候选形态 B（独立标蓝构建树 + 零依赖纯 Node 17 子命令深模块 + 二分图分片并行 — 选定方案）**：
  - **论文洁净稿零审阅宏**：`working-copy` 与 `pass-b/build` 100% 保持原生学术 LaTeX（仅在存在未决缺口时含受控 `\authorcheck{TBD: ...}`）；`marked-manuscript --action prepare` 在独立沙箱 `work/07-latex/pass-marked/build/` 按基线与洁净终稿的真实差异注入纯蓝 `\apsrev{...}` / `apsrevblock`（内嵌 `\ifAPSInAuthorCheck` 保护内层橙色 `\authorcheck` 跳出），再由 `marked-manuscript --action verify` 机械剥除蓝色标记验证与洁净稿 **100% 词法 token 恒等**；
  - **零 Python 纯 Node `response-letter-lint`（`RL-1..RL-12`）**：100% 覆盖原 `audit_response.py` 7 项检查并补齐空位置头、漏 `\Set*`、缺图静默灰框、逐题配对状态机、`revisedexcerpt` 逐字同步、终稿页码越界与合同 `REQ` 全覆盖；
  - **双层物理限域锁**：事前由 `revision-init` 生成窄化到单文件的 `.accept-paper-swarm/ownership.json` + `lib-swarm-scope.mjs` 内核不变量拦截越权写；事后由 `revision-scope-audit` 做全树字节级 SHA-256 密码学审计。

- **八大架构红旗筛查结论（Eight Red Flags — 0 Open Flags）**：
  1. *Shallow module* → 消除：4 个新子命令各自封装完整密码学快照、二分图连通分量规划、LaTeX 8 防防爆注入与 12 引擎回信审计。
  2. *Information leakage* → 消除：`\authorcheck` 提取与掩码统一复用增强后的 `extractAuthorChecksAndMask`，横跨 `manuscript-lint`、`response-letter-lint` 与 `stage-deliverable`。
  3. *Temporal decomposition* → 消除：`marked-manuscript` 将标蓝树构建（`prepare`）与剥蓝恒等验证（`verify`）内聚在同一领域模块下，共享同一套宏语法 AST 规则。
  4. *Pass-through method* → 消除：`runCli` 直接参数归一后调用同名导出函数（`revisionInit` 等），零冗余包装层。
  5. *Split ownership* → 消除：`work/09-revisions/baseline/**` 与 `work/09-revisions/revision-contract.json` 由内核不变量锁死为全体 Worker 只读；同一 `.tex` 文件的所有 `revise` `REQ` 归并至唯一 `paper-reviser-k` 分片。
  6. *Two ways to do one task* → 消除：废止外部 Python 脚本与手工拷目录，统一收口至 `paper-tools-cli.mjs`。
  7. *Importable internals / Slug mutation* → 消除：`response-template.sty` 零插件 slug 字面量，由 `template-manifest.json` + `validate-plugin.mjs` + `stage-deliverable` 三重 SHA-256 校验守护。
  8. *Hand-synced list* → 消除：`SUBCOMMANDS`、`PAPER_SWARM_ROLES` 与 `DEFAULT_OWNERSHIP` 保持单一真值源，单测自动双向交叉断言。

---

## 1. 模式 E（`paper-revision`）全景架构、三区拓扑与 16 格完备状态机

### 1.1 三区物理隔离拓扑（零隐藏目录泄漏）

```text
[Zone 1: 100% 物理只读源区]
  ├── <sourcePaperDir>/                    # 用户存量 LaTeX 论文原目录（支持工作区内或 --allow-external-input 外部目录，0 字节改动）
  ├── inputs/response-template/            # [可选 P2] 用户工作区自定义回信模板（只读）
  └── plugin/assets/templates/response-letter/ # [默认 P3] 插件内置纯净回信模板（附 template-manifest.json SHA-256 锁）

[Zone 2: 群智内部过程与构建沙箱 work/**]
  ├── work/08-reviews/audit/
  │   └── revision-design.md               # critic-checker 产出的全要素取证设计与策略矩阵报告
  ├── work/09-revisions/
  │   ├── revision-contract.json           # v1.1 冻结执行合同（Kernel Invariant I 锁死 Worker 只读！）
  │   ├── hitl-revision-questions.json     # [按需] 缺实验/多审稿人冲突/缺稿号待作者拍板问题单
  │   ├── baseline/                        # revision-init 生成的只读密码学基线（Kernel Invariant I 锁死 Worker 只读！）
  │   │   ├── source-tree-sha256.json      # 原目录全量文件 SHA-256 快照
  │   │   ├── working-copy-sha256.json     # 工作副本初始全量文件 SHA-256 + EOL/BOM 快照
  │   │   └── snapshot/**                  # 剥离编译垃圾后的原字节初始只读备份（供 AST 锚点与标蓝 diff 比对）
  │   ├── working-copy/**                  # 原字节无损克隆工作副本（paper-reviser-1..P 严格按单文件白名单限域修改）
  │   ├── response-letter/**               # [review 模式] 模块化回信源码（main.tex, metadata.tex, responses/*.tex, assets/*）
  │   ├── reports/                         # 四板块闭环台账 revision-changelog.md 与同源 response-to-reviewers.md
  │   ├── trace/revision-trace-*.json      # 各分片逐 REQ 修改证据与完成状态回执
  │   └── audit/{revision-check.md, deai-*.md, scope-audit.json, response-lint.json}
  └── work/07-latex/
      ├── pass-b/build/**                  # 洁净修改版论文编译沙箱 -> <mainStem>_revised.pdf（零标蓝宏）
      ├── pass-marked/build/**             # [review 模式] marked-manuscript prepare 独立标蓝沙箱 -> <mainStem>_marked_for_reviewers.pdf
      └── response-letter/build/**         # [review 模式] XeLaTeX 双遍编译沙箱 -> response-to-reviewers.pdf

[Zone 3: 出版级净室成品交付区 deliverables/**]
  ├── deliverables/<sourceFolderName>_revision_<yyyyMMdd_HHmmss>/
  │   ├── <洁净修改版 LaTeX 全部工程源码>    # 未授权文件与原稿 SHA-256 100% 恒等，0 编译垃圾，0 隐藏目录，0 标蓝宏
  │   ├── <mainStem>_revised.pdf           # [含 revise 时] 正常洁净修改版 PDF
  │   ├── <mainStem>_marked_for_reviewers.pdf # [review 模式且含 revise 时] RGB(0,0,255) 纯蓝对比版 PDF
  │   └── response-to-reviewers/           # [review 模式] 完整可独立编译回信工程 + response-to-reviewers.pdf + response-to-reviewers.md
  ├── deliverables/revision-changelog.md   # 四板块逐条修改与核查闭环报告（Resolved / Deletions&Assets / Pending&Recovery / Out-of-Scope）
  └── deliverables/revision-delivery.md    # 净室交付回执 + 模板 SHA-256 校验表 + 论文端与回信端橙色 \authorcheck 精确 文件:行号 汇总索引
```

### 1.2 模式 E 端到端数据流与波次编排图（ASCII Pipeline）

```text
User Input (sourcePaperDir + Reviewer/Advisor Comments + Optional Code/CSV/Standards)
   │
   ▼
[Step 0: @coordinator] ──► paper-tools-cli.mjs init-workspace + revision-init (Pass 1: pre-contract probe)
   │                       • Freezes source-tree-sha256.json + clones byte-identical working-copy/ + baseline/snapshot/
   │                       • Detects mainTex & inheritedVenue + stages 3-tier response-letter/ skeleton
   ▼
[Phase 1: @critic-checker (Strategy Mode)] ◄──► Concurrent Read-Only Evidence Checks:
   │  • Treats Editor Letter as Rubric             ├─► @asset-organizer + @asset-checker (code vs results version, CSV/math)
   │  • Freezes REQ-01..NN v1.1 Contract           └─► @lit-researcher + @lit-checker (--preserve-keys, Nearest-Work 5-col delta)
   │  • Verifies unique anchorBefore..anchorAfter (count === 1) & report_only 6-zero lock
   ▼
[Step 1.5: @coordinator] ──► HITL Gate (ask_question if Type-III missing experiment / conflicting reviewers / missing ID)
   │                         + revision-init --contract work/09-revisions/revision-contract.json (Pass 2: lock shards & ownership.json)
   │
   ├──► [Branch A: allReportOnly === true]
   │       └─► 0 paper-revisers spawned (or response-only in review mode using \NoChangeNeeded)
   │           ──► @revision-checker runs revision-scope-audit ((0,0,0) byte lock)
   │           ──► stage-deliverable --mode paper-revision --report-only
   │
   └──► [Branch B: has action === "revise"]
           │
           ▼
        [Wave 1: @paper-reviser-2..P (Disjoint Body File Shards — True Parallel)]
           │  • Same-file REQs merged into 1 warm session (4-step order, strict anchorBefore..anchorAfter)
           │  • Drafts per-REQ 6-step persuasive response units + revisedexcerpt (confirmed=blue, unresolved=\authorcheck{TBD:...})
           ▼
        [Wave 2: @paper-reviser-1 (Spine Barrier & Response Assembly)]
           │  • Syncs Title/Abstract/Intro/Conclusion 6 surfaces + acronym FSM
           │  • Assembles metadata.tex, cover-letter.tex, editor.tex (conflict tradeoffs), reviewer-1..K.tex, closing.tex
           ▼
        [Wave 3: Dual Zero-Trust Final Audit — BOTH MUST PASS]
           ├──► @revision-checker (Audit Mode):
           │      1. revision-scope-audit (source untouched + unauthorized SHA-256 identical + in-anchor diff + anti-whitewashing)
           │      2. manuscript-lint --diff-only-against work/09-revisions/baseline/snapshot
           │      3. response-letter-lint (RL-1..RL-12: pairing, provenance, exact revisedexcerpt match, REQ coverage)
           └──► @deai-checker (Context-Isolated Blind Persona Audit):
                  • Physically blocked from reading review comments, contract, traces, or response letter
                  • Blind-reads working-copy/**/*.tex + manuscript-lint -> 100% kills "As suggested by Reviewer" patch prose
           │
           ▼ (VERDICT: PASS + DEAI_VERDICT: PASS)
        [Wave 4: @latex-typesetter + @latex-checker]
           │  1. Compiles clean <stem>_revised.pdf in work/07-latex/pass-b/build/
           │  2. [review mode] marked-manuscript --action prepare -> compiles <stem>_marked_for_reviewers.pdf RGB(0,0,255)
           │  3. [optional evidence crop] pdf-render-pages (300 DPI) crops marked PDF into response-letter/assets/ -> XeLaTeX 2-pass response-to-reviewers.pdf
           │  4. marked-manuscript --action verify (0 clean leak + 100% stripped token identity + 0 syntax hazards)
           │  5. @latex-checker runs log-audit on all PDFs + 300 DPI PNG visual check (pure blue + bold orange priority + page breaks)
           │  6. stage-deliverable --mode paper-revision -> exports clean-room package + dual-surface pendingAuthorChecks index
```

### 1.3 模式 E 核心状态机完备性矩阵（已落盘 `.gstack/state-matrix-arch.jsonl` 并通过 `gstack-state-matrix check`）

四维笛卡尔积：`action ∈ {revise, report_only}` × `reviewMode ∈ {normal, review}` × `HITL ∈ {resolved, pending_orange_authorcheck}` × `strictSubmission ∈ {false, true}`，共 **16 个确定性状态单元**（`STATE_MATRIX_CHECK: ok machines=5`, `gaps=0`）：

| `action` × `reviewMode` | `HITL=resolved`, `strict=false` | `HITL=resolved`, `strict=true` | `HITL=pending_orange`, `strict=false` | `HITL=pending_orange`, `strict=true` |
| :--- | :--- | :--- | :--- | :--- |
| **`revise` × `normal`** | 限域修改通过 `revision-scope-audit`；产出洁净 `<stem>_revised.pdf` + `revision-changelog.md`（`exit 0`） | `manuscript-lint --diff-only-against --strict-submission` 验 0 橙色项封板放行（`exit 0`） | 未决缺口标粗体深橙 `\authorcheck{TBD: ...}`，`manuscript-lint` 记录 `pendingAuthorChecks[]`（`exit 0`），`revision-delivery.md` 汇总行号 | `manuscript-lint --strict-submission` 硬阻断（`ok:false, exit 1, unresolved_authorcheck`），精确列出未清零 `file:line` |
| **`revise` × `review`** | 产出洁净 PDF + 纯蓝对比 PDF（`tokenIdentical:true`）+ XeLaTeX 回信 PDF（`RL-1..12` `ok:true, exit 0`） | `manuscript-lint` + `response-letter-lint --strict-submission` 双门禁验 0 橙色项、摘录逐字一致、页码合规封板（`exit 0`） | 蓝字修改块内嵌 `\ifAPSInAuthorCheck` 橙色 `\authorcheck` 醒目跳出；`marked-manuscript verify` 保橙色 token 恒等；`revision-delivery.md` 双端分栏索引（`exit 0`） | 论文端与回信端 `--strict-submission`（含 `RL-1` `unresolved_authorcheck`）同步硬阻断（`ok:false, exit 1`） |
| **`report_only` × `normal`** | 六零锁封禁 `working-copy/**` 写权限；0 启动修稿员；`revision-scope-audit` 验 `(0,0,0)` 字节守恒；`--report-only` 仅导出核查报告（`exit 0`） | `(0,0,0)` 字节守恒 + 核查报告 0 橙色待定项复验放行（`exit 0`） | 原稿/副本/词表/`.bib` 100% 零改动；待定核查点以受控 `\authorcheck{TBD: ...}` 记入独立报告并汇总行号（`exit 0`） | 正文维持 0 字节改动，报告面 `--strict-submission` 硬阻断未决 `\authorcheck`（`ok:false, exit 1`） |
| **`report_only` × `review`** | 正文 0 字节改动守恒；回信采用 `\NoChangeNeeded{...}` 灰框 + 6 步实证澄清通过 `RL-1..12`（`exit 0`） | 正文 0 字节改动 + `response-letter-lint --strict-submission` 验 `\NoChangeNeeded` 配对与 0 橙色项放行（`exit 0`） | 正文 0 字节改动 + 回信已定澄清标纯蓝 `RGB(0,0,255)`、待确认元数据/立场标橙色 `\authorcheck`（`RL-1` 记录，`exit 0`） | 正文 0 字节改动，`response-letter-lint --strict-submission`（`RL-1` `unresolved_authorcheck`）硬阻断（`ok:false, exit 1`） |

---

## 2. `plugin/hooks/paper-tools-cli.mjs` 唯一冻结接口契约（归属 `be-dev-16`）

### 2.1 全部 17 个 `SUBCOMMANDS` 精确有序列表与同名 ESM 导出函数

`SUBCOMMANDS` 必须逐字、逐位冻结为以下 **17 项有序常量数组**（索引 `0..12` 保持 `v1.3.0` 原序一字不动，索引 `13..16` 追加 4 个新子命令），且每个子命令必须同步导出对应的 camelCase ESM 函数供单测进程内直调：

```js
export const SUBCOMMANDS = Object.freeze([
  'init-workspace',        // [0]  export function initWorkspace(options)
  'bib-canonicalize',      // [1]  export function bibCanonicalize(options)
  'bib-audit',             // [2]  export function bibAudit(options)
  'citation-map',          // [3]  export function citationMap(options)
  'lit-lookup',            // [4]  export async function litLookup(options)
  'template-probe',        // [5]  export function templateProbe(options)
  'log-audit',             // [6]  export function logAudit(options)
  'manuscript-lint',       // [7]  export function manuscriptLint(options)
  'stage-deliverable',     // [8]  export function stageDeliverable(options)
  'pdf-probe',             // [9]  export function pdfProbe(options)
  'pdf-render-pages',      // [10] export function pdfRenderPages(options)
  'pdf-md-lint',           // [11] export function pdfMdLint(options)
  'style-lint',            // [12] export function styleLint(options)
  'revision-init',         // [13] export function revisionInit(options)
  'revision-scope-audit',  // [14] export function revisionScopeAudit(options)
  'marked-manuscript',     // [15] export function markedManuscript(options)
  'response-letter-lint',  // [16] export function responseLetterLint(options)
]);
```

- **全局统一退出码契约（全 17 个子命令严格一致）**：
  - `0`：`ok === true`（执行成功且零阻断错误 `errors.length === 0`）；
  - `1`：`ok === false`（业务规则/合同/限域/语法/审计阻断违规，详情写入返回 JSON 的 `errors: string[]`）；
  - `2`：参数缺失/非法、输入路径不存在、未带 `--allow-external-input` 访问 `--cwd` 外部路径、输出路径逃逸 `--cwd`、命中软链/NTFS Junction/NTFS ADS 流/Windows 保留设备名（抛出 `new PaperToolsError(message, 2)`，CLI 捕获输出 `{ ok: false, error: err.message }` 并以状态码 `2` 退出）。
- **新增通用 `--out <rel>` 落盘约定**：新增的 4 个子命令均支持可选 `--out <rel>`（ESM 参数 `outPath`）：传入时必须经 `resolveInsideWorkspace(outPath, root, '--out')` + `assertSafeOutputTarget` 校验后，调用 `atomicWriteJson` 将返回的完整 JSON 结果原子写入该路径。

---

### 2.2 返修执行合同 `v1.1`（`revision-contract.json`）冻结 Schema

`revision-init`（传入 `--contract` 时）、`revision-scope-audit` 与 `response-letter-lint`（传入 `--contract` 时）共同消费以下 `v1.1` JSON 契约（支持直接传 `.json` 文件，或传末尾含 ```` ```json ... ``` ```` 代码块的 `revision-design.md`）：

```json
{
  "contractVersion": "1.1",
  "reviewMode": "review",
  "reviewModeReason": "Formal journal peer-review comments from Editor and 2 Reviewers",
  "scopeMode": "strict_explicit_only",
  "venueSource": "inherited",
  "effectiveVenue": "IEEE Transactions on Pattern Analysis and Machine Intelligence",
  "venueSelectionReason": "Inherited from IEEEtran.cls in source manuscript",
  "generateCleanPdf": true,
  "generateMarkedPdf": true,
  "requestedChangeCount": 2,
  "allowedNewFiles": [],
  "requestedChanges": [
    {
      "changeId": "REQ-01",
      "reviewerId": "Reviewer 1",
      "commentIndex": 1,
      "underlyingDoubt": "technical_validity",
      "requestVerbatim": "Clarify the normalization denominator in Eq. (4) when degree is zero.",
      "action": "revise",
      "operation": "replace",
      "inspectionTargets": ["sections/method.tex", "src/layers.py"],
      "allowedFiles": ["sections/method.tex"],
      "allowedLocations": [
        {
          "file": "sections/method.tex",
          "section": "3.2 Degree-Calibrated Message Passing",
          "anchorBefore": "Specifically, the normalized aggregation weight is defined as",
          "baselineExcerpt": "\\alpha_{ij} = \\frac{1}{\\sqrt{d_i d_j}}",
          "anchorAfter": "where $d_i$ denotes the in-degree of node $v_i$."
        }
      ],
      "allowedAuxiliaryFiles": [],
      "allowBibChange": false,
      "allowFigureChange": false,
      "allowLinkedSectionChange": false,
      "standardRefs": ["cs-paper §4", "paper-rigor Logic 5"],
      "evidenceNeeds": ["Verify epsilon clamping in src/layers.py:42"],
      "verificationItems": ["Toy example d_i=0 check", "Incremental diff inside anchor"],
      "acceptance": "Denominator explicitly includes max(d_i, 1) matching src/layers.py:42"
    },
    {
      "changeId": "REQ-02",
      "reviewerId": "Reviewer 2",
      "commentIndex": 1,
      "underlyingDoubt": "fairness",
      "requestVerbatim": "Confirm whether all baselines use the exact same 5 random seeds without modifying the text if already stated.",
      "action": "report_only",
      "operation": "none",
      "inspectionTargets": ["sections/experiments.tex", "results/seeds.log"],
      "allowedFiles": [],
      "allowedLocations": [],
      "allowedAuxiliaryFiles": [],
      "allowBibChange": false,
      "allowFigureChange": false,
      "allowLinkedSectionChange": false,
      "standardRefs": ["paper-rigor Logic 9"],
      "evidenceNeeds": ["Check results/seeds.log"],
      "verificationItems": ["Zero-byte diff on sections/experiments.tex"],
      "acceptance": "Verified in response/report with zero manuscript modification"
    }
  ],
  "observedButNotApplied": [
    {
      "location": "sections/related.tex:88",
      "observation": "Preprint citation smith2023arxiv has a 2024 ICML published version",
      "impact": "Advisory metadata completeness outside requested scope",
      "suggestion": "Upgrade BibTeX entry if author authorizes full bib refresh",
      "outOfScopeHandling": "record_only"
    }
  ]
}
```

- **跨平台 `contractSha256` 确定性算法**：读取合同原始文本（若从 `.md` 提取则取最后一个 JSON 代码块内容），执行 `rawJsonText.replace(/\r\n?/g, '\n').trim()` 后按 UTF-8 计算 `crypto.createHash('sha256').update(normalized, 'utf8').digest('hex')`。
- **合同字段兼容与硬校验规则**：
  - `scopeMode` 兼容读取 `contract.scopeMode || contract.revisionScopeMode || 'strict_explicit_only'`，合法枚举仅限 `'strict_explicit_only' | 'full_user_requested'`；
  - `reviewMode` 合法枚举仅限 `'normal' | 'review'`（若传入未归一旧别名 `advisor_direct` / `journal_review` 或其他值，直接报阻断错误 `INVALID_REVIEW_MODE`，不静默猜测）；
  - `venueSource`（可选，若提供则校验）合法枚举为 `'user-specified' | 'inherited' | 'field-reference'`；
  - `requestedChangeCount === requestedChanges.length` 且 `requestedChanges.length >= 1`；`changeId` 必须按 `1..N` 严格连续唯一编号（宽度 `N >= 100` 允许 `REQ-001` 或统一支持 `/^REQ-0*([1-9]\d*)$/` 且序号 `=== idx + 1`），`requestVerbatim` 必须为非空字符串；
  - **`report_only` 六零刚性铁锁**：凡 `req.action === 'report_only'`，必须同时满足 `req.operation === 'none'`、`req.allowedFiles.length === 0`、`req.allowedLocations.length === 0`、`req.allowedAuxiliaryFiles.length === 0`、`req.allowBibChange === false`、`req.allowFigureChange === false`、`req.allowLinkedSectionChange === false`（任一违反报 `REPORT_ONLY_SIX_ZERO_VIOLATION`）；
  - **`revise` 唯一锚点铁锁**：凡 `req.action === 'revise'`：
    - `req.operation` 必须属于 `'replace' | 'insert' | 'delete'`；`req.allowedFiles` 非空（仅例外：允许纯有据澄清不改文件的场景在后续 `trace` 中标 `clarified_no_edit`，但合同若声明修改正文则每个 `allowedFiles` 必须为工作副本内安全相对路径，严禁含 `..`、绝对路径或匹配 `/\.(?:cls|sty|bst)$/i`，否则报 `FORBIDDEN_TEMPLATE_EDIT`）；
    - 对每个 `loc` in `req.allowedLocations`：`loc.file` 必须包含在 `req.allowedFiles` 中；除非该文件属于 `allowedNewFiles` 且 `req.operation === 'insert'`，否则在基线原文件中拼接 `loc.anchorBefore + loc.baselineExcerpt + loc.anchorAfter`（统一将文件与锚点的 `\r\n` 归一为 `\n` 比对子串出现次数）：若出现次数 `=== 0` 报 `ANCHOR_NOT_FOUND`，若出现次数 `> 1` 报 `ANCHOR_NOT_UNIQUE`（且 `loc.anchorBefore.trim()` 与 `loc.anchorAfter.trim()` 至少一个非空，防止空锚点退化为全文匹配）。

---

### 2.3 子命令 `#14`：`revision-init` / `export function revisionInit(options)`

#### （1）CLI 调用签名与 ESM 函数参数
```bash
node "<plugin-root>/hooks/paper-tools-cli.mjs" revision-init [--cwd <dir>] \
  --source-paper-dir <path> [--allow-external-input] \
  [--contract <path>] [--glossary <path>] [--mode <normal|review>] \
  [--response-template <path>] [--working-copy <rel>] [--out <rel>] [--pretty]
```

```js
export function revisionInit({
  cwd = process.cwd(),
  sourcePaperDir,
  allowExternalInput = false,
  contractPath,
  glossaryPath,
  mode, // 'normal' | 'review' (optional override when --contract is not yet provided; default 'normal')
  responseTemplatePath,
  workingCopyDir = 'work/09-revisions/working-copy',
  outPath,
} = {})
```
*(CLI 映射：`sourcePaperDir: flagStr(flags['source-paper-dir'])`, `allowExternalInput: flagBool(flags, 'allow-external-input', false)`, `contractPath: flagStr(flags.contract)`, `glossaryPath: flagStr(flags.glossary)`, `mode: flagStr(flags.mode)`, `responseTemplatePath: flagStr(flags['response-template'])`, `workingCopyDir: flagStr(flags['working-copy']) || 'work/09-revisions/working-copy'`, `outPath: flagStr(flags.out)`)*

#### （2）核心执行逻辑与边界条件
1. **路径安全与非重叠校验（违者抛 `PaperToolsError(..., 2)`）**：
   - 校验 `--source-paper-dir` 必填；若位于 `--cwd` 外部且 `allowExternalInput !== true`，立即以退出码 `2` 拒绝；使用只读安全遍历（逐级检查 `lstatSync`、拦截悬空软链、NUL、NTFS ADS 流与 Windows 保留设备名；当 `allowExternalInput === true` 时软链目标不得逃出 `realSourceDir`）；
   - `workingCopyDir` 与 `baselineDir`（固定为 `work/09-revisions/baseline`）必须严格位于 `--cwd` 内部且经 `assertSafeOutputTarget` 校验；
   - **严禁嵌套重叠**：若 `isInside(realSourceDir, workingCopyAbs) || isInside(workingCopyAbs, realSourceDir)`，立即抛退出码 `2`（防无限递归拷贝或覆盖原稿）。
2. **双基线 SHA-256 冻结与原字节无损克隆（支持两阶段幂等重跑）**：
   - 确保运行期基础目录已初始化（若 `work/blackboard/resources-manifest.json` 或 `.accept-paper-swarm/ownership.json` 尚不存在，先自动补齐等价于 `initWorkspace({ cwd })` 的目录与默认账本）；
   - 若 `baseline/source-tree-sha256.json` 已存在且记录的 `realSourceDir` 完全相同：先重扫 `sourcePaperDir` 校验原稿自首次初始化以来 **0 字节变化**（若原稿已被外部污染，报阻断错误 `SOURCE_PAPER_MODIFIED`，`ok: false` 退出码 `1`），且**不重拷覆盖** `working-copy/` 中可能存在的已确认进度（仅在首次初始化或 `workingCopyDir` 为空时执行克隆）；
   - 首次初始化时：
     - 将 `sourcePaperDir` 全量文件（含可能存在的旧 `.aux/.log` 均原样记录进 `source-tree-sha256.json` 以便后续全双射监控原目录零变动）计算 `{ rel, bytes, sha256, eolStyle, hasBom }` 落盘 `work/09-revisions/baseline/source-tree-sha256.json`；
     - 克隆至 `workingCopyDir` 与 `work/09-revisions/baseline/snapshot/` 时，跳过 `LATEX_BUILD_GARBAGE_RE` 编译中间产物与历史 `.flowcopilot-revision/**`，其余全部作者源文件、模板文件、图片与 `.bib` 一律用 `fs.readFileSync(realPath)` + `atomicWriteBuffer` **原字节流拷贝**（严禁 UTF-8 字符串重编码改变 `CRLF/LF` 或 BOM！），生成 `work/09-revisions/baseline/working-copy-sha256.json`；
     - 若传入 `--glossary <path>`（支持工作区内路径或 `--allow-external-input` 只读源），记录其初始 SHA-256 并在工作区准备只读基线对账引用；
     - 生成并锁定时间戳交付文件夹名 `lockedRevisionFolderName = "<sanitizedSourceFolder>_revision_<yyyyMMdd_HHmmss>"`（若 `resources-manifest.json.locked_revision_folder_name` 已存在且源目录未变则复用以保幂等；若 `deliverables/<name>` 同秒碰撞则追加 `_02`），同步写入 `work/blackboard/resources-manifest.json`（新增字段 `source_paper_dir`［若在 `--cwd` 内存相对路径，外部存绝对 `realSourceDir`］、`source_paper_external: boolean`、`locked_revision_folder_name`）。
3. **主 `.tex` 与刊物继承自动探测（`mainTex` & `inheritedVenue`）**：
   - 在 `workingCopyDir` 中定位含 `\documentclass` 的主入口 `.tex`（优先 `main.tex`、`paper.tex`、`manuscript.tex`，否则取根级首个含 `\documentclass` 的 `.tex`；若整个目录无任何 `.tex` 文件，报退出码 `2`）；
   - 解析 `\documentclass[...]{<cls>}`、`\usepackage{...}` 与 `\bibliographystyle{...}`，返回 `inheritedVenue: { cls, venueId, bibStyle, doubleBlind, detectedFrom }`（复用 `templateProbe` 刊物识别字典）。
4. **三级回信模板解析与装载（`responseTemplate`）**：
   - 确定有效模式 `effectiveMode = contractObj?.reviewMode || mode || 'normal'`（若非 `'normal' | 'review'` 抛退出码 `2`）；
   - 当 `effectiveMode === 'review'` 或显式传入 `--response-template` 时，按三级优先级解析模板源：
     - **P1（`"explicit"`）**：`--response-template <path>`（工作区外须带 `--allow-external-input`）；
     - **P2（`"workspace-inputs"`）**：`<cwd>/inputs/response-template`（存在且非空时命中）；
     - **P3（`"builtin"`）**：`<pluginRoot()>/assets/templates/response-letter`；
   - **SHA-256 完整性校验**：若命中 `"builtin"`，读取 `template-manifest.json` 并硬校验 `response-template.sty` 的实际 SHA-256 `=== manifest.stySha256`（不符则报 `TEMPLATE_STY_TAMPERED`，`ok: false` 退出码 `1`）；若命中含 `response-template.sty` 的 P1/P2 同构模板，`mode = "standard-sty"` 并计算锁定该 `.sty` 的 SHA-256；若命中不含 `response-template.sty` 的异构外部 LaTeX 回信模板，`mode = "custom-tex"` 并锁定其中所有 `.cls/.sty/.bst` 的 SHA-256；
   - 将模板纯净拷贝至 `work/09-revisions/response-letter/`（幂等：不覆盖已编辑的 `responses/*.tex`；若提供了 `--contract` 且从 `requestedChanges[].reviewerId` 识别出具体审稿人列表如 `Reviewer 1..K` 及是否存在 `Editor` 独立意见，则在首次实例化时由 `reviewer-N.tex` 生成缺失的 `responses/reviewer-<k>.tex`、更新 `main.tex` 的 `\input` 列表并移除未使用的样板文件 `responses/reviewer-N.tex`），同时将 `response_template_sty_sha256` 与 `response_template_dir` 写入 `resources-manifest.json`。
   - 当 `effectiveMode === 'normal'` 且未传 `--response-template` 时，`responseTemplate` 返回 `{ source: 'none', dir: null, mode: 'none', stySha256: null }`。
5. **合同校验、二分图无交集分片规划与 `ownership.json` 动态收窄（当传入 `--contract` 时）**：
   - 按 `§2.2` 完整校验合同：若存在任何合同错误，推入 `errors[]`，设 `contractValidated: false, ok: false, ownershipUpdated: false` 并返回（退出码 `1`）；
   - 计算 `allReportOnly = requestedChanges.every(r => r.action === 'report_only')`；
   - 将所有 `action === 'report_only'` 的 `changeId` 放入 `readOnlyChecks: string[]`；
   - 对 `action === 'revise'` 的条目执行**脊梁与主体二分图连通分量划分**：
     - 判定脊梁文件谓词 `isSpineFile(rel)`：文件名匹配 `/^(?:main|paper|manuscript|00[-_].*|.*(?:title|abstract|intro|introduction|conclu|conclusion|discussion).*)\.tex$/i`（当全工程仅有单文件 `main.tex` 时，全部 `revise` 条目自然归入 `spineShard` `paper-reviser-1`，`shards` 为 `[]`）；
     - 任何 `allowLinkedSectionChange === true` 或 `allowedFiles` 仅含脊梁文件的 `REQ` 绑定至 `spineShard`（角色固定为 `paper-reviser-1`）；若某 `REQ` 同时触碰主体文件与脊梁文件，主体文件归入对应主体连通分量分片，脊梁文件归入 `spineShard`；
     - 对所有触碰主体文件（非脊梁、非 `.bib`）的 `REQ`，按“共享任意同一主体文件即连通”求无向二分图连通分量，按首个 `REQ` 序号排序编号为 `paper-reviser-2`, `paper-reviser-3`, ..., `paper-reviser-P`，输出 `shards: Array<{ shardId, role, files, changeIds }>`（严格保证任意两分片 $i \neq j$ 的 `files` 交集为空集 $\emptyset$！）；
   - **原子更新 `.accept-paper-swarm/ownership.json`**（基于 `buildDefaultOwnership()` 叠加）：
     - 若 `sourcePaperDir` 位于 `--cwd` 内（相对路径 `<srcRel>`），向全部 18 个基础角色及所有动态分片角色的 `deny` 数组注入 `<srcRel>/**`；
     - 若 `allReportOnly === true`：在 `paper-reviser.deny` 中追加 `'work/09-revisions/working-copy/**'`, `'work/09-revisions/sections/**'`, `'**/terminology-glossary.*'`, `'**/*.bib'`，确保任何修稿员物理无法触碰正文或术语表半个字节；
     - 若 `allReportOnly === false`：写入分片级规则键 `paper-reviser-1`（当 `spineShard` 非空）及 `paper-reviser-2..P`，每个 `paper-reviser-k.allow` **仅精确包含**：该分片获准的 `work/09-revisions/working-copy/<file>` 列表 + 获准的 `allowedAuxiliaryFiles` + `'work/09-revisions/trace/**'` + `'work/09-revisions/response-letter/**'` + `'work/09-revisions/reports/**'` + `'work/blackboard/tickets/paper-reviser*.json'`，同时将基类 `paper-reviser.deny` 锁死未获任何 `REQ` 授权的文件（通过窄化 `paper-reviser.allow` 为仅允许获准文件并集 + `trace/response-letter/reports/tickets`），置 `ownershipUpdated: true`。

#### （3）精确 JSON 输出 Schema 与错误码枚举
```json
{
  "ok": true,
  "sourcePaperDir": "inputs/my-paper",
  "workingCopyDir": "work/09-revisions/working-copy",
  "baselineDir": "work/09-revisions/baseline",
  "lockedRevisionFolderName": "my-paper_revision_20261203_053000",
  "mainTex": "main.tex",
  "inheritedVenue": {
    "cls": "IEEEtran",
    "venueId": "ieee",
    "bibStyle": "IEEEtran",
    "doubleBlind": false,
    "detectedFrom": "main.tex"
  },
  "responseTemplate": {
    "source": "builtin",
    "dir": "work/09-revisions/response-letter",
    "mode": "standard-sty",
    "stySha256": "<64-char-lowercase-hex>"
  },
  "contractValidated": true,
  "contractSha256": "<64-char-lowercase-hex-or-null>",
  "reviewMode": "review",
  "scopeMode": "strict_explicit_only",
  "allReportOnly": false,
  "shards": [
    {
      "shardId": "paper-reviser-2",
      "role": "paper-reviser-2",
      "files": ["sections/method.tex"],
      "changeIds": ["REQ-01"]
    }
  ],
  "spineShard": null,
  "readOnlyChecks": ["REQ-02"],
  "ownershipUpdated": true,
  "errors": [],
  "warnings": []
}
```
- **`revision-init` 阻断错误码枚举（出现在 `errors[]` 字符串前缀 `[CODE]` 中，触发 `ok: false`, Exit `1`）**：
  `CONTRACT_INVALID_JSON` | `CONTRACT_VERSION_MISMATCH` | `INVALID_REVIEW_MODE` | `INVALID_SCOPE_MODE` | `INVALID_VENUE_SOURCE` | `REQ_COUNT_MISMATCH` | `INVALID_REQ_ID_SEQUENCE` | `EMPTY_REQUEST_VERBATIM` | `REPORT_ONLY_SIX_ZERO_VIOLATION` | `FORBIDDEN_TEMPLATE_EDIT` | `INVALID_ALLOWED_FILE_PATH` | `ANCHOR_FILE_NOT_FOUND` | `ANCHOR_NOT_FOUND` | `ANCHOR_NOT_UNIQUE` | `SOURCE_PAPER_MODIFIED` | `TEMPLATE_STY_TAMPERED`。

---

### 2.4 子命令 `#15`：`revision-scope-audit` / `export function revisionScopeAudit(options)`

#### （1）CLI 调用签名与 ESM 函数参数
```bash
node "<plugin-root>/hooks/paper-tools-cli.mjs" revision-scope-audit [--cwd <dir>] \
  --source-paper-dir <path> [--allow-external-input] \
  --baseline-dir <dir> \
  --working-copy <dir> \
  --contract <path> \
  [--traces-dir <dir>] [--out <rel>] [--pretty]
```
*(CLI 兼容别名：`--baseline-dir` 兼容 `--baseline`［若指向 `baseline/` 目录或 `baseline/working-copy-sha256.json` 文件均自动解析其所在 `baseline` 目录］；`--working-copy` 兼容 `--revised-dir`)*

```js
export function revisionScopeAudit({
  cwd = process.cwd(),
  sourcePaperDir,
  allowExternalInput = false,
  baselineDir,
  baseline,        // alias for baselineDir
  workingCopyDir,
  workingCopy,     // alias for workingCopyDir
  contractPath,
  contract,        // alias for contractPath
  tracesDir,
  outPath,
} = {})
```

#### （2）五大零信任确定性审计引擎
1. **Engine 1 — 原论文目录 100% 物理零触碰（`sourcePaperUntouched` & `sourceDiffs`）**：
   - 重新扫描 `--source-paper-dir` 并与 `baseline/source-tree-sha256.json` 做全双射比对：任何原文件 SHA-256 改变（`kind: "modified"`）、被删（`kind: "deleted"`）或原目录多出新文件（`kind: "added"`），均记入 `sourceDiffs[]`，设 `sourcePaperUntouched = false` 并推入 `[SOURCE_PAPER_MODIFIED]` 阻断错误。
2. **Engine 2 — 全 `report_only` 零字节绝对守恒（`allReportOnly`）**：
   - 当合同满足 `allReportOnly === true` 时，授权集合 $A_{\text{allowed}} = \emptyset$。若 `working-copy`（排除 `LATEX_BUILD_GARBAGE_RE`）相对 `working-copy-sha256.json` 存在任何修改、新增或删除（或随稿术语表哈希改变），立即推入 `[PURE_REPORT_ONLY_VIOLATION]`（同时填入对应的 `unauthorized*Files[]`）。
3. **Engine 3 — 未授权文件与模板文件字节级 SHA-256 零篡改锁**：
   - 汇总所有 `action === 'revise'` 条目的 `allowedFiles`、获准 `allowedAuxiliaryFiles[].file` 以及当存在 `allowBibChange === true` 时的 `.bib` 文件，**强制剔除一切 `.cls/.sty/.bst` 模板文件**，得到排序去重数组 `authorizedFiles: string[]`；
   - 扫描 `working-copy`（忽略 `LATEX_BUILD_GARBAGE_RE`）：
     - 凡 `.cls/.sty/.bst` 发生 SHA-256 变化 → 记入 `unauthorizedModifiedFiles[]` 并报 `[TEMPLATE_FILE_MODIFIED]`；
     - 凡 $f \in \text{Baseline} \setminus \text{authorizedFiles}$ 发生 SHA-256 变化 → 记入 `unauthorizedModifiedFiles[]` 并报 `[UNAUTHORIZED_FILE_MODIFIED]`；
     - 凡 $f \in \text{Baseline}$ 被删除（除非某条 `revise` `REQ` 显式授权该文件且 `operation === 'delete'`）→ 记入 `unauthorizedDeletedFiles[]` 并报 `[UNAUTHORIZED_FILE_DELETED]`；
     - 凡 $f \notin \text{Baseline}$ 新增（除非在合同 `allowedNewFiles` 中，或属于某条 `operation === 'insert'` 的 `allowedFiles` / `allowCreate === true` 的 `allowedAuxiliaryFiles`）→ 记入 `unauthorizedAddedFiles[]` 并报 `[UNAUTHORIZED_FILE_ADDED]`。
4. **Engine 4 — 获准文件内锚点边界、编码换行保真与标签/引文键守恒**：
   - **EOL 与 BOM 保真（`eolOrBomDrift[]`）**：对每个发生修改的已存在获准文件，比对其当前 `hasBom` 与主导换行符（`CRLF` vs `LF`，空文件或单行无换行除外）与 `working-copy-sha256.json` 基线记录；若发生翻转，记入 `eolOrBomDrift: Array<{ file, expectedEol, actualEol, expectedBom, actualBom }>` 并报 `[EOL_OR_BOM_DRIFT]`；
   - **文件内锚点边界核验（`outOfAnchorChanges[]`）**：当 `scopeMode === 'strict_explicit_only'` 且获准 `.tex` 文件存在对应的 `baseline/snapshot/<file>` 与 `allowedLocations[]` 时：
     - 将基线文件 $B$ 与当前修改后文件 $R$（统一 LF 观察视图）比对：计算 $B$ 中所有获准定位卡区间 $[s_m, e_m]$（其中 $s_m$ 为 `anchorBefore` 起始偏移，$e_m$ 为 `anchorAfter` 结束偏移），将其合并为有序不相交获准区间序列 $I_1, \dots, I_M$；
     - 基线文件位于所有获准区间**外部**的不变走廊分段 $C_0, C_1, \dots, C_M$ 必须在修改后文件 $R$ 中**按序逐字原样出现且首尾闭合**（即修改仅发生在各个 `anchorBefore .. anchorAfter` 授权槽位内部）！若任一外部走廊文本被篡改，定位出被改走廊所在行号记入 `outOfAnchorChanges: Array<{ file, line, excerpt }>` 并报 `[OUT_OF_ANCHOR_CHANGE]`！
   - **既有 `\label{...}` 零误删守恒（`deletedLabels[]`）**：提取基线 `.tex`（剥注释后）所有 `\label{<key>}`，若某既有 `<key>` 在修订后 `.tex` 中消失且该文件无 `operation === 'delete'` 授权，记入 `deletedLabels: Array<{ file, label }>` 并报 `[DELETED_EXISTING_LABEL]`；
   - **存量 `.bib` 引用键零破坏守恒（`brokenBibKeys[]`）**：对工程内 `.bib` 文件用 `parseBibtex` 比对基线快照与当前版本：任何基线已存在的 `cite_key` 被删除或改名，记入 `brokenBibKeys: Array<{ file, key }>` 并报 `[BROKEN_BIB_KEYS]`。
5. **Engine 5 — `revise` 条目履约对账（`unfulfilledReviseReqs[]`）**：
   - 对每条 `action === 'revise'` 的 `REQ`：
     - 若传入 `--traces-dir` 且存在 `*.json` 溯源记录：读取其对应 `REQ` 状态。若溯源明确登记为 `clarified_no_edit`（查证原稿无误有据澄清）或 `pending_material`（缺实验数据挂起），视为合法履约；否则（或未提供 `traces` 且某条 `revise` `REQ` 声明 `operation !== 'none'` 但其 `allowedFiles` 全部与基线 SHA-256 完全相同无任何字节改动），记入 `unfulfilledReviseReqs: string[]`（存 `changeId`）并报 `[UNFULFILLED_REVISE_REQ]`（若未传 `--traces-dir` 且无文件改动同样报阻断，迫使写手在 `trace` 中显式声明 `clarified_no_edit` 附证据链，杜绝漏改静默蒙混过关！）。

#### （3）精确 JSON 输出 Schema 与错误码枚举
```json
{
  "ok": true,
  "sourcePaperUntouched": true,
  "sourceDiffs": [],
  "allReportOnly": false,
  "authorizedFiles": ["sections/method.tex"],
  "unauthorizedModifiedFiles": [],
  "unauthorizedAddedFiles": [],
  "unauthorizedDeletedFiles": [],
  "outOfAnchorChanges": [],
  "eolOrBomDrift": [],
  "deletedLabels": [],
  "brokenBibKeys": [],
  "unfulfilledReviseReqs": [],
  "errors": [],
  "warnings": []
}
```
- **`revision-scope-audit` 阻断错误码枚举**：
  `SOURCE_PAPER_MODIFIED` | `PURE_REPORT_ONLY_VIOLATION` | `TEMPLATE_FILE_MODIFIED` | `UNAUTHORIZED_FILE_MODIFIED` | `UNAUTHORIZED_FILE_ADDED` | `UNAUTHORIZED_FILE_DELETED` | `OUT_OF_ANCHOR_CHANGE` | `EOL_OR_BOM_DRIFT` | `DELETED_EXISTING_LABEL` | `BROKEN_BIB_KEYS` | `UNFULFILLED_REVISE_REQ`。

---

### 2.5 子命令 `#16`：`marked-manuscript` / `export function markedManuscript(options)`

#### （1）CLI 调用签名与 ESM 函数参数
```bash
# Action 1: prepare — 从洁净终稿克隆独立标蓝构建树并按 8 大防爆规则注入 RGB(0,0,255) 标蓝宏
node "<plugin-root>/hooks/paper-tools-cli.mjs" marked-manuscript [--cwd <dir>] \
  --action prepare --clean-dir <dir> --marked-dir <dir> \
  [--baseline-dir <dir>] [--out <rel>] [--pretty]

# Action 2: verify — 零信任核验洁净稿零残留 + 标蓝稿剥蓝后 100% 词法 token 恒等 + 8 类语法炸弹清零 + 双日志页数对齐
node "<plugin-root>/hooks/paper-tools-cli.mjs" marked-manuscript [--cwd <dir>] \
  --action verify --clean-dir <dir> --marked-dir <dir> \
  [--baseline-dir <dir>] [--clean-log <file>] [--marked-log <file>] [--out <rel>] [--pretty]
```
*(CLI 兼容别名：`--marked-dir` 100% 兼容 `--out-dir`：`const markedDirSpec = flagStr(flags['marked-dir']) || flagStr(flags['out-dir'])`)*

```js
export function markedManuscript({
  cwd = process.cwd(),
  action,          // 'prepare' | 'verify' (required; other values -> exitCode 2)
  cleanDir,
  markedDir,
  outDir,          // alias for markedDir
  baselineDir,     // optional for verify; required or auto-defaulted to 'work/09-revisions/baseline/snapshot' if existing for prepare
  cleanLogPath,
  markedLogPath,
  outPath,
} = {})
```

#### （2）统一双色宏导言块与橙色优先级布尔锁规范
`marked-manuscript --action prepare` 在独立目录 `markedDir` 的主入口 `.tex`（`\begin{document}` 之前紧邻处，用唯一哨兵注释 `%% BEGIN_APS_REVISION_MARKUP` .. `%% END_APS_REVISION_MARKUP` 包裹以便 `verify` 精确线性剥离）注入以下**零包选项冲突导言块**：

```latex
%% BEGIN_APS_REVISION_MARKUP
\makeatletter
\@ifpackageloaded{xcolor}{}{%
  \@ifpackageloaded{color}{}{\usepackage{xcolor}}%
}
\@ifpackageloaded{xcolor}{%
  \definecolor{revisionblue}{RGB}{0,0,255}%
  \definecolor{authorcheckorange}{RGB}{230,97,0}%
}{%
  \definecolor{revisionblue}{rgb}{0,0,1}%
  \definecolor{authorcheckorange}{rgb}{0.902,0.380,0}%
}
\newif\ifAPSInAuthorCheck
\APSInAuthorCheckfalse
\providecommand{\authorcheck}[1]{\textbf{[#1]}}
\renewcommand{\authorcheck}[1]{%
  \leavevmode\begingroup
  \APSInAuthorChecktrue
  \normalfont\upshape\bfseries\color{authorcheckorange}[#1]%
  \endgroup
}
\DeclareRobustCommand{\apsrev}[1]{%
  \ifAPSInAuthorCheck
    #1%
  \else
    \leavevmode\begingroup\color{revisionblue}#1\endgroup
  \fi
}
\newenvironment{apsrevblock}{%
  \par\begingroup
  \ifAPSInAuthorCheck\else\color{revisionblue}\fi
  \ignorespaces
}{%
  \par\endgroup\ignorespacesafterend
}
\@ifpackageloaded{hyperref}{%
  \pdfstringdefDisableCommands{%
    \def\apsrev#1{#1}%
    \def\authorcheck#1{[#1]}%
  }%
}{}
\makeatother
%% END_APS_REVISION_MARKUP
```

#### （3）8 大 LaTeX 防爆语法规则（`prepare` 注入遵守 & `verify` 静态扫描 `syntaxHazards[]` 强拦截）

| 规则码 | 防爆规则定义 | `prepare` 安全注入行为 | `verify` 命中阻断条件（记入 `syntaxHazards[]`） |
| :-: | :--- | :--- | :--- |
| **`MH-1`** | **禁 `xcolor` 带选项强载** | 仅用 `\@ifpackageloaded{xcolor}` 自适应无参加载 | 标蓝注入块内出现 `\usepackage[...]{xcolor}` 引发 Option Clash |
| **`MH-2`** | **禁 `\apsrev{...}` 内含空行 `\par` 或列表/块环境** | 单句/行内改动用 `\apsrev{...}`；跨空行分段或含 `itemize/enumerate/align/equation` 一律改用 `\begin{apsrevblock}...\end{apsrevblock}`，且段尾花括号绝不紧跟在未换行的 `%` 注释后 | `\apsrev{...}` 平衡参数内部检出空行 `\n[ \t]*\n`、`\par\b` 或 `\begin{(?:itemize\|enumerate\|description\|equation\|align\|gather\|multline)}` |
| **`MH-3`** | **禁在浮动体外壳套颜色** | 绝不在 `\begin{figure[*]\|table[*]\|algorithm[*]\|sidewaystable\|sidewaysfigure}` 外侧包裹 `\apsrev` 或 `apsrevblock`，仅深入 `\caption{...}` 内部或单元格内局部标蓝 | `\apsrev{...}` 或 `apsrevblock` 内部直接包含浮动体 `\begin{figure\|table\|algorithm\|sideways...}` |
| **`MH-4`** | **禁跨表格 `&` / `\\`、禁包 `booktabs` 线、禁包 `\multicolumn` 外壳** | 表格内按单元格独立包裹 `& \apsrev{91.2} &`；`\multicolumn{cols}{spec}{\apsrev{text}}` 必须把 `\apsrev` 置于第 3 参数内；`siunitx` `S` 列改用单元格局部 `\color{revisionblue}` | `\apsrev{...}` 参数内部出现非转义对齐符 `&`、行结束 `\\`、`\toprule\|\\midrule\|\\bottomrule\|\\cmidrule\|\\hline` 或 `\multicolumn` / `\multirow` |
| **`MH-5`** | **禁把 `\label` 包进 `\apsrev` 且保护移动参数** | `\caption{\apsrev{Updated caption.}}\label{fig:x}` 保持 `\label` 在外 | `\apsrev{...}` 参数内部包含 `\label{...}` |
| **`MH-6`** | **禁侵入引用与交叉引用键名参数** | 引用整句 `\apsrev{...~\cite{key}.}` 合法，绝不拆入键名花括号内 | `\cite*`、`\ref`、`\eqref`、`\autoref`、`\cref`、`\Cref`、`\pageref`、`\input`、`\include`、`\includegraphics` 花括号参数内出现 `\apsrev` 或 `\color` |
| **`MH-7`** | **禁多行公式跨 `&` 进宏参数与裸单层上下标标蓝** | 多行公式块外用 `apsrevblock` 或单格 `{\color{revisionblue}...}`；上下标局部着色强制双花括号 `_{...}` | 数学对齐环境内 `\apsrev{...}` 跨 `&` 或出现 `_\apsrev` / `^\apsrev` 未加外层 `{...}` |
| **`MH-8`** | **花括号与 `apsrevblock` 严格闭合配平** | 线性校验注入后全文件非注释 `{}` 与 `\begin{apsrevblock}/\end{apsrevblock}` 100% 配平 | 未闭合 `\apsrev{` 或未配对 `\begin{apsrevblock}` / `\end{apsrevblock}` |

#### （4）`prepare` 与 `verify` 行为及精确返回 Schema
- **`--action prepare`**：
  - 经 `assertSafeOutputTarget` 清空重建或安全更新 `markedDir`（严禁 `markedDir` 与 `cleanDir` 或 `baselineDir` 重叠，重叠抛退出码 `2`）；
  - 复制 `cleanDir` 全套源码与图形/模板资产至 `markedDir`（剥离 `LATEX_BUILD_GARBAGE_RE`，`.cls/.sty/.bst` 原字节拷贝零改动）；
  - 若提供 `baselineDir`（或默认存在 `work/09-revisions/baseline/snapshot`）：逐 `.tex` 文件对比基线与洁净稿的段落/行级差异，将洁净稿中新增或替换的最终留存片段按 `MH-1..MH-8` 安全包裹 `\apsrev{...}` 或 `apsrevblock`，并将纯删除片段提取记录进 `deletedSpans: Array<{ file, baselineLine, excerpt }>`（正文内绝不插入任何蓝色“已删除”说明字样！）；若全稿无 `.tex` 文本变化（如纯 `report_only` 或仅替换二进制图），保持正文原色并在 `warnings[]` 注明 `"No textual diff detected against baseline; marked manuscript retains original text color"`；
  - 返回 `{ ok: true, action: 'prepare', cleanDir, markedDir, mainTex, markedFiles, markedSpanCount, deletedSpans, errors: [], warnings }`。
- **`--action verify`**：
  1. **`cleanZeroMarkupLeak`**：扫描 `cleanDir/**/*.tex`（剥注释后），确认 **0 处**出现 `\apsrev`、`apsrevblock`、`revisionblue` 或 `BEGIN_APS_REVISION_MARKUP`（泄露则置 `cleanZeroMarkupLeak = false`，报 `[CLEAN_MARKUP_LEAK]`）；
  2. **`tokenIdentical` & `contentDivergence`**：对 `markedDir/**/*.tex` 运行线性剥离函数 `stripRevisionMarkup(tex)`（移除 `%% BEGIN_APS_REVISION_MARKUP .. %% END_APS_REVISION_MARKUP` 导言块，解包 `\apsrev{<inner>}` 还原为 `<inner>`，移除 `\begin{apsrevblock}`、`\end{apsrevblock}` 与局部 `\color{revisionblue}`，**100% 保留 `\authorcheck{...}` 及全部正文与数学符号**），与 `cleanDir` 同名相对路径 `.tex` 做去空白规范化词法 token 序列逐一比对（同时校验两目录 `.tex` 文件集合完全一致）！任何一处词/数字/公式/引用差异立即记入 `contentDivergence: Array<{ file, cleanLine, markedLine, cleanSnippet, markedSnippet }>`，置 `tokenIdentical = false` 并报 `[CONTENT_DIVERGENCE]`；
  3. **`syntaxHazards`**：对 `markedDir/**/*.tex` 执行 `MH-1..MH-8` 静态检查，命中任一项记入 `syntaxHazards: Array<{ code, file, line, detail }>` 并报 `[MARKUP_SYNTAX_HAZARD]`；
  4. **`pageCountMatch`、`cleanPageCount`、`markedPageCount`**：当传入 `--clean-log` 与 `--marked-log` 时，调用 `logAudit` 解析两份编译日志：若任一编译存在错误报 `[COMPILE_LOG_ERROR]`；提取 `cleanPageCount` 与 `markedPageCount`：若相等则 `pageCountMatch = true`；若因标蓝框微调换行导致页数相差，置 `pageCountMatch = false` 并在 `warnings[]` 输出明确页码偏移提示（提醒核对回信页码与最高页数红线）；未传日志时 `cleanPageCount: null, markedPageCount: null, pageCountMatch: true`；
  5. 若同时传入 `--baseline-dir`，计算并返回相同的 `deletedSpans[]`（未传时返回 `[]`）。

```json
{
  "ok": true,
  "action": "verify",
  "cleanZeroMarkupLeak": true,
  "tokenIdentical": true,
  "contentDivergence": [],
  "syntaxHazards": [],
  "pageCountMatch": true,
  "cleanPageCount": 12,
  "markedPageCount": 12,
  "deletedSpans": [],
  "errors": [],
  "warnings": []
}
```
- **`marked-manuscript` 阻断错误码枚举**：
  `CLEAN_MARKUP_LEAK` | `MISSING_MARKED_TEX_FILE` | `CONTENT_DIVERGENCE` | `MARKUP_SYNTAX_HAZARD` | `COMPILE_LOG_ERROR`。

---

### 2.6 子命令 `#17`：`response-letter-lint` / `export function responseLetterLint(options)`

#### （1）CLI 调用签名与 ESM 函数参数
```bash
node "<plugin-root>/hooks/paper-tools-cli.mjs" response-letter-lint [--cwd <dir>] \
  --response <dir-or-file> \
  [--revised-tex-dir <dir>] [--revised-log <file>] \
  [--contract <file>] \
  [--allow-placeholders] [--allow-future-commitments] [--strict-submission] \
  [--out <rel>] [--pretty]
```

```js
export function responseLetterLint({
  cwd = process.cwd(),
  responsePath,               // CLI --response <dir-or-file> (required)
  revisedTexDir,              // CLI --revised-tex-dir <dir>
  revisedLogPath,             // CLI --revised-log <file>
  contractPath,               // CLI --contract <file>
  allowPlaceholders = false,  // CLI --allow-placeholders
  allowFutureCommitments = false, // CLI --allow-future-commitments
  strictSubmission = false,   // CLI --strict-submission
  outPath,                    // CLI --out <rel>
} = {})
```

#### （2）输入文件发现规则（100% 兼容 `audit_response.py` + `.md` 同源回信）
- `responsePath` 必须经 `resolveInsideWorkspace(responsePath, root, '--response', { mustExist: true })` + `inspectSafeSourcePath` 校验：
  - 若为单个 `.tex` 或 `.md` 文件：直接扫描该文件；
  - 若为目录：
    - 当存在 `<dir>/main.tex` 或 `<dir>/responses/` 子目录时：纳入 `metadata.tex`（若存在）并按 `main.tex` 的 `\input{...}` 真实顺序加载 `responses/*.tex`（同时扫描 `responses/` 下未被 `main.tex` `\input` 的非样板 `.tex` 产生孤儿文件告警 `orphan-response-file`；**自动跳过未实例化样板文件 `reviewer-n.tex`［不区分大小写］与任何 `response-template.sty`**）；若目录下同时存在同源 `response-to-reviewers.md` 亦纳入过程话术/占位符/路径泄漏检查（不重复累加 LaTeX `totals.comments`）；
    - 否则递归收集目录下所有 `.tex`（无 `.tex` 时收集 `.md`）；若未发现任何 `.tex` 或 `.md` 文件，抛 `PaperToolsError(..., 2)`（退出码 `2`）。

#### （3）`RL-1 .. RL-12` 精确检查规则、`code` 名称与严重度全表（线性 $O(N) < 100\text{ms}$）

每条命中项统一写入 `findings: Array<{ engine: string, code: string, severity: 'error' | 'warning', file: string, line: number, message: string }>`；凡 `severity === 'error'` 同步格式化推入 `errors: string[]`（`"<file>:<line>: [<code] <message>"`），凡 `severity === 'warning'` 同步推入 `warnings: string[]`：

| 引擎 | `finding.code` 精确枚举名 | 默认模式严重度 | `--strict-submission` 严重度 | 确定性判定逻辑与边界豁免规则 |
| :-: | :--- | :-: | :-: | :--- |
| **`RL-1`** | `unresolved_authorcheck` | 记录入 `pendingAuthorChecks[]`（不进 `errors`） | **`error`** | 扩展 `extractAuthorChecksAndMask` 同时支持 `xparse` 宏定义（`\(?:New\|Renew\|Provide\|Declare)DocumentCommand\s*\{\s*\\authorcheck\s*\}`）与 `.md`（先掩码围栏代码块）；提取所有 `\authorcheck{...}` 的 `{ file, line, content }` 并用空白掩码原区间（保 `\n` 行号不变），防止内部 `TBD` 误触发 `RL-2`！ |
| **`RL-2`** | `placeholder`<br>`missing-metadata`<br>`missing-location` | **`error`**<br>*(传 `--allow-placeholders` 时降为 `warning`)* | **`error`**<br>*(即使传了 `--allow-placeholders`，在 `--strict-submission` 下仍强制为 **`error`**！)* | ① `placeholder`：在 `RL-1` 掩码后且**排除 `\begin{reviewcomment}..\end{reviewcomment}` 审稿人原话内部**的作者文本上扫描 `\b(?:TODO\|TBD\|TBC\|FIXME\|PLACEHOLDER\|MANUSCRIPT-ID\|PENDING_CITE\w*)\b`、`INSERT[ \t]+HERE`、`\[(?:INSERT\|TODO\|TBD\|FIXME\|PLACEHOLDER)\b[^\]]*\]` 及中文 `待补\|待核查\|此处占位`；<br>② `missing-metadata`：若扫描目录含 `metadata.tex`（或加载了 `response-template` 的 `main.tex`），硬校验 `\SetJournal`、`\SetManuscriptID`、`\SetArticleType`、`\SetPaperTitle`、`\SetRevisionRound`、`\SetAuthorName` 6 个 Setter 全部被调用且去除空白后实参非空（允许草稿态实参为 `\authorcheck{TBD: ...}`，在掩码前校验非空、掩码后校验无裸 `TODO`）；<br>③ `missing-location`：每个 `\begin{manuscriptchange}` 紧随其后必须显式带有非空可选参数 `[...]`，且方括号内去空白后非空、不含裸 `TODO`（封死 `.sty` 默认 `TODO: Section and page...` 静默印入 PDF）！ |
| **`RL-3`** | `as-an-ai`<br>`generated-provenance`<br>`task-process`<br>`user-address`<br>`prompt-meta`<br>`zh-as-ai`<br>`zh-task-process`<br>`zh-user-address`<br>`zh-generated-provenance`<br>`workflow-leak` | **`error`** | **`error`** | 在**排除 `reviewcomment` 审稿原话**后的文本上 100% 覆盖 `audit_response.py` 9 类中英 AI 溯源模式（空白统一用有界 `[ \t\n]{1,12}` 防跨段回溯）：<br>• `as-an-ai`: `\bas[ \t\n]{1,6}an?[ \t\n]{1,6}(?:ai\|language[ \t\n]{1,6}model)\b`<br>• `generated-provenance`: `\b(?:generated\|drafted\|written\|rewritten\|produced)[ \t\n]{1,6}(?:by\|with\|using)[ \t\n]{1,6}(?:an?[ \t\n]{1,6})?(?:AI\|LLM\|language[ \t\n]{1,6}model\|assistant\|agent\|prompt)\b`<br>• `task-process`: `\b(?:I\|we)[ \t\n]{1,6}(?:have[ \t\n]{1,6})?(?:completed\|processed\|executed)[ \t\n]{1,6}(?:the[ \t\n]{1,6})?(?:task\|prompt\|request)\b`<br>• `user-address`: `\b(?:the[ \t\n]{1,6}user\|your[ \t\n]{1,6}prompt\|your[ \t\n]{1,6}task)\b`<br>• `prompt-meta`: `\b(?:system[ \t\n]{1,6}prompt\|prompt[ \t\n]{1,6}instruction\|chat[ \t\n]{1,6}history)\b`<br>• `zh-as-ai` / `zh-task-process` / `zh-user-address` / `zh-generated-provenance`（同原脚本 4 条中文式）；<br>• `workflow-leak`：命中内部工作流账本文件名（`revision-contract\.json`、`revision-trace`、`source-tree-sha256`、`working-copy-sha256`、`hitl-revision-questions`、`frozen-metrics\.json`、`section-task-cards\.json`、`actionable-tickets\.json`）。论文正常讨论 AI/LLM 模型算法的学术词句 100% 零误伤。 |
| **`RL-4`** | `local-path` | **`error`** | **`error`** | 扫描非注释文本（含注释若为双盲/投稿洁净需要：对非注释正文强制拦截），用分段拼接正则拦截 Windows 盘符路径 `[A-Za-z]:[\\/][^\s{}[\]"']+` 与 Unix 本机目录 `/(?:home\|Users\|workspace\|tmp\|var\|private)/[^\s{}[\]"']+`（排除 `http://` / `https://` URL）。 |
| **`RL-5`** | `future-revision` | **`error`**<br>*(传 `--allow-future-commitments` 时豁免)* | **`error`**<br>*(传 `--allow-future-commitments` 时豁免)* | 在 `response` 与 `covernote` 块内拦截将来时空头改稿承诺 `\bwe[ \t\n]{1,6}will[ \t\n]{1,6}(?:add\|revise\|modify\|clarify\|include\|correct\|replace\|update\|rewrite\|expand\|highlight\|insert\|remove\|report\|provide)\b`（`gi`）及中文 `(?:我们\|本文)将(?:在修改稿中)?(?:补充\|增加\|修改\|重写\|完善\|修正\|添加)`。 |
| **`RL-6`** | `reviewer-blame`<br>`score-pressure`<br>`dismissive`<br>`repetitive-opening` | `reviewer-blame` & `score-pressure`: **`error`**；<br>`dismissive` & `repetitive-opening`: **`warning`** | 同左 | 在作者回复区（排除 `reviewcomment`）扫描：<br>• `reviewer-blame`（**`error`**）：`(?:the[ \t\n]{1,6}reviewer\|reviewer[ \t\n]{0,4}#?\d*)[ \t\n]{1,6}(?:misunderstood\|failed\|ignored\|overlooked\|did[ \t\n]{1,6}not[ \t\n]{1,6}read\|missed)\b` 及 `审稿人(?:误解\|误读\|未仔细阅读\|忽略\|漏看)`；<br>• `score-pressure`（**`error`**）：`\b(?:change\|increase\|raise\|reconsider\|upgrade)[ \t\n]{1,6}(?:the[ \t\n]{1,6}\|your[ \t\n]{1,6})?(?:score\|rating\|recommendation)\b`；<br>• `dismissive`（`warning`）：`\b(?:obviously\|trivially\|clearly[ \t\n]{1,6}wrong\|unfair[ \t\n]{1,6}criticism\|self-evident)\b`；<br>• `repetitive-opening`（`warning`）：同一文件内连续 `>= 3` 个 `response` 块去宏首句前 8 个英文词（小写归一）完全一致。 |
| **`RL-7`** | `coverage-response-count`<br>`coverage-action-count`<br>`unpaired-unit`<br>`orphan-response-file` | `orphan-response-file`: `warning`；其余三项: **`error`** | 同左 | 在每个审稿回复分片文件内用 `indexOf` 线性提取有序结构事件流（`COMMENT` = `\begin{reviewcomment}`、`RESPONSE` = `\begin{response}`、`CHANGE` = `\begin{manuscriptchange}`、`NO_CHANGE` = `\NoChangeNeeded{`）：<br>① 文件级 `comments !== responses` 报 `coverage-response-count`；`(manuscriptChanges + noChangeNeeded) < comments` 报 `coverage-action-count`；<br>② **逐题状态机**：每条 `COMMENT` 到下一条 `COMMENT`（或文件末尾）之间，必须包含**恰好 1 个 `RESPONSE`** 且 **`>= 1` 个 `CHANGE` 或 `NO_CHANGE`**（防第 1 题贴两框掩盖第 2 题漏框！违者报 `unpaired-unit`）；若扫描纯 `.md` 回信（含 `### Comment` 标题时），同步校验每条 `Comment` 后具备 `Response` 与 `Changes in Manuscript / Manuscript Action` 段。 |
| **`RL-8`** | `thin-response`<br>`thanks-only`<br>`one-word-brushoff` | `thin-response`: `warning`；<br>`thanks-only` & `one-word-brushoff`: **`error`** | 同左 | 用 `indexOf('\\begin{response}')` 与 `indexOf('\\end{response}')` 线性切片，经 `texToPlain` 去宏折叠空白：<br>• 纯文本仅含 `done / fixed / corrected / updated / addressed / revised (as suggested)` 报 `one-word-brushoff`（**`error`**）；<br>• 长度 `< 180` 字符且以 `thank you / we thank / thanks for` 开头、同时不含实质论证动词（`because\|since\|therefore\|evidence\|result\|experiment\|table\|figure\|equation\|section\|revised\|added\|expanded\|clarified\|corrected\|analyzed\|shows\|demonstrates\|clarify`）报 `thanks-only`（**`error`**）；<br>• 其他长度 `< 140` 字符（且掩码前不含 `\authorcheck`）报 `thin-response`（`warning`）。 |
| **`RL-9`** | `empty-excerpt`<br>`excerpt-mismatch` | **`error`** | **`error`** | 提取所有 `\begin{revisedexcerpt} .. \end{revisedexcerpt}`：<br>① 去宏与空白后为空串（且原块不含 `\authorcheck`）报 `empty-excerpt`；<br>② 当传入 `--revised-tex-dir` 时：将修订后论文全树 `.tex`（去注释、解包展示样式宏如 `\textbf/\textit/\emph/\apsrev`、折叠连续空白为单空格）拼合为归一化搜索语料；将每个 `revisedexcerpt` 按省略号（`\ldots` / `\dots` / `...` / `[...]`）切分为有效子段（过滤 `< 20` 字符的纯连接短碎片），对每个 `>= 20` 字符的子段执行同规则归一化并在论文语料中执行精确 `includes` 检索——凡查无匹配立即报 `excerpt-mismatch`（附回信 `file:line` 与失配前 80 字符预览）！ |
| **`RL-10`** | `page-out-of-bounds`<br>`dangling-manuscript-ref` | **`error`** | **`error`** | ① 当传入 `--revised-log` 时，调用 `logAudit` 获取终稿总页数 `pageCount`（`> 0` 时生效）：扫描 `manuscriptchange[...]` 位置头与 `response` 正文中的 `\bPages?[ \t~]*(\d+)(?:[ \t]*[-–—]+[ \t]*(\d+))?\b`（`gi`），任一页码 `< 1` 或 `> pageCount`（或起页 `>` 止页）报 `page-out-of-bounds`；<br>② 扫描回信所有非注释文本中的未解析断链字面量 `\?\?`（如 `Page ??`、`Section ??`、`Table ??`、`[?]`）直接报 `dangling-manuscript-ref`。 |
| **`RL-11`** | `missing-evidence-image`<br>`dummy-template-image`<br>`low-res-screenshot` | 前两项: **`error`**；<br>`low-res-screenshot`: `warning` | 前两项: **`error`**；<br>`low-res-screenshot`: `warning` | 用 `readBalanced` 线性解析 `\ChangeScreenshot[opt]{<imgPath>}{<caption>}` 与 `\ChangeFigure[opt]{<imgPath>}{<caption>}{<label>}`：<br>① `<imgPath>` 文件名匹配 `/^example-(?:modified-figure\|manuscript-screenshot)\./i` 报 `dummy-template-image`（**`error`**）；<br>② 相对回信根目录（`main.tex` 所在目录，若单文件则为其父目录）经安全路径解析检查物理文件存在且 `size > 0`（支持省略后缀时探测 `.pdf/.png/.jpg/.jpeg`），不存在或越界报 `missing-evidence-image`（**`error`**，彻底封死 `.sty` `\IfFileExists` 静默画灰框漏洞！）；<br>③ 若存在且为 `.png`，读取 PNG IHDR 头宽度：`< 600` 像素报 `low-res-screenshot`（`warning`）。 |
| **`RL-12`** | `contract-coverage-gap` | **`error`** | **`error`** | 当传入 `--contract` 时：读取 `requestedChanges[]` 总条数 $N$；检查回信中：① 若回信使用了 `% REQ-ID: REQ-XX`（或 `REQ-XX` 显式标记，扫描**原始未剥注释文本**以捕获 `% REQ-ID: REQ-01` 追踪注释！），核验合同中每一条 `REQ-01..NN` 均至少被绑定 1 次（缺失的 `REQ-ID` 逐一列出报 `contract-coverage-gap`）；② 若回信未写 `% REQ-ID` 注释，则核验 `totals.responses >= N`（当某条审稿意见合并覆盖多条子 `REQ` 时须加 `% REQ-ID: REQ-01, REQ-02` 注释声明，否则 `responses < N` 报 `contract-coverage-gap`）。 |

#### （4）精确 JSON 输出 Schema
```json
{
  "ok": true,
  "strictSubmission": false,
  "files": [
    "work/09-revisions/response-letter/metadata.tex",
    "work/09-revisions/response-letter/responses/cover-letter.tex",
    "work/09-revisions/response-letter/responses/editor.tex",
    "work/09-revisions/response-letter/responses/reviewer-1.tex",
    "work/09-revisions/response-letter/responses/closing.tex"
  ],
  "totals": {
    "comments": 4,
    "responses": 4,
    "manuscriptChanges": 3,
    "noChangeNeeded": 1,
    "excerptsVerified": 3,
    "evidenceImagesVerified": 1,
    "pendingAuthorChecks": 1
  },
  "pendingAuthorChecks": [
    {
      "file": "work/09-revisions/response-letter/metadata.tex",
      "line": 7,
      "content": "TBD: Fill journal Manuscript ID before submission"
    }
  ],
  "findings": [],
  "errors": [],
  "warnings": []
}
```

---

### 2.7 存量三大子命令精准增强契约（100% 向后兼容旧单测）

#### 1. `manuscript-lint`（`export function manuscriptLint(options)`）
- **新增 CLI 参数与 ESM 选项**：
  - CLI：`[--diff-only-against <baseline-dir>]`（`runCli` 传入 `diffOnlyAgainstDir: flagStr(flags['diff-only-against'])`）；
  - ESM 签名新增可选键 `diffOnlyAgainstDir`（默认 `undefined`；未传时行为与 `v1.3.0` 100% 完全一致）。
- **`--diff-only-against <baseline-dir>` 增量限域过滤算法**：
  - 经 `resolveInsideWorkspace(diffOnlyAgainstDir, cwd, '--diff-only-against', { mustExist: true })` 解析基线目录；
  - 对每个被扫描的 `.tex` 文件 `f`，在 `baselineDir` 中查找同名相对路径文件（若 `--tex` 传目录则按相对 `--tex` 目录的路径匹配；若传单文件则按文件名匹配）：
    - 若基线文件不存在（本次新增文件）：该文件全部行均视为已变更行（100% 维持原阻断级别）；
    - 若基线文件存在：按行（去行尾 `\r`）计算精确変更行集合 `changedLines: Set<number>`（采用 LCS / 首尾公共前缀后缀剥离 + 段落级精确比对，凡与基线完全相同的未触碰段落内的行不属于 `changedLines`）；
  - **分流规则**：
    - **全文件始终阻断项（即使在旧行也不豁免的严重错误）**：无——注意！为了彻底解决“老论文第 2 章未获准修改处原本有一个 `---` 破折号或 `pivotal` 词，改则触发 `revision-scope-audit` 越界报错、不改则触发 `manuscript-lint` 报错”的数学死锁，凡命中位置 `(hit.file, hit.line)` 落在**未改动基线行（`!changedLines.has(hit.line)`）**的违规项（涵盖 `numericDrift`, `unitMismatch`, `aiSlop`, `revisionPatchPhrases`, `quarantineHits`, `ngramOverlaps`, `bodyCleanlinessViolations`, `acronymViolations`, `terminologyViolations`, `deaiViolations`, `styleViolations`, `tableFigureViolations`），统一从对应阻断列表与 `errors[]` 中移出，转入新增返回数组 **`baselineInheritedAdvisories: Array<{ category: string, file: string, line: number, detail: string }>`**！（唯一例外：当显式开启 `--strict-submission` 时，`unresolved_authorcheck` 在全文件范围均维持阻断 `error`）；
    - 未传 `--diff-only-against` 时，`baselineInheritedAdvisories` 仍固定返回空数组 `[]`，保证返回结构一致。
- **扩充 `REVISION_PATCH_PHRASES` 与更新报错文案**：
  - 保留原有全部 12 个短语一字不漏，追加编号审稿人、编辑、导师及版本对比短语：
    ```js
    export const REVISION_PATCH_PHRASES = Object.freeze([
      'as pointed out by the reviewer', 'as pointed out by reviewer', 'in response to the reviewer', 'in response to reviewer',
      'we have added a paragraph', 'we added a paragraph', 'to address the concern of', 'as suggested by the reviewer',
      'as requested by the reviewer', 'we thank the reviewer', 'in the revised manuscript', 'in this revised version',
      'as suggested by reviewer', 'as requested by reviewer', 'as recommended by the reviewer', 'as recommended by reviewer',
      'following the reviewer', 'following reviewer', 'to address the reviewer', 'to address reviewer',
      'in response to the editor', 'in response to the associate editor', 'in response to the area chair',
      'as suggested by the editor', 'as requested by the editor', 'as suggested by the advisor', 'as requested by the advisor',
      'we thank the anonymous reviewer', 'we thank the reviewers', 'we thank the editor',
      'compared with the previous submission', 'compared with the initial submission', 'compared with the earlier version',
      'newly added in section', 'we have revised section', 'we have updated section',
    ]);
    ```
  - 将 `paper-tools-cli.mjs:6683` 的错误格式化字符串由：
    `` `${r.file}:${r.line}: reviewer-facing patch phrase "${r.phrase}" must not appear in a pre-submission manuscript` ``
    更新为：
    `` `${r.file}:${r.line}: reviewer-facing patch phrase "${r.phrase}" must not appear in manuscript body prose` ``
    （原单测 `tests/paper-tools-cli.test.mjs:1025-1030` 仅断言 `res.revisionPatchPhrases.length >= 1` 与 `res.ok === false`，100% 零改动通过！）。

#### 2. `stage-deliverable`（`export function stageDeliverable(options)`）与 `.xdv` 垃圾剥离
- **升级 `LATEX_BUILD_GARBAGE_RE`（补入 `xdv`）**：
  ```js
  export const LATEX_BUILD_GARBAGE_RE =
    /\.(?:aux|log|out|bbl|blg|synctex(?:\.gz)?|fdb_latexmk|fls|toc|lof|lot|bcf|run\.xml|nav|snm|vrb|xdv|bak)$/i;
  ```
- **新增 `--mode paper-revision` 与配套参数**：
  - CLI 新增参数：`--mode <paper|pdf-markdown|writing-standards|paper-revision>`、`[--revision-mode <normal|review>]`、`[--report-only]`、`[--marked-pdf <path>]`、`[--response-dir <dir>]`、`[--response-pdf <path>]`、`[--changelog <path>]`；
  - ESM `stageDeliverable` 参数对象新增：`revisionMode`, `reportOnly = false`, `markedPdfPath`, `responseDir`, `responsePdfPath`, `changelogPath`；
  - **`normMode === 'paper-revision'` 执行规程**：
    1. 读取 `work/blackboard/resources-manifest.json` 获取 `locked_revision_folder_name`（无则按 `--title` 或源目录名构造 `<name>_revision_<yyyyMMdd_HHmmss>` 并写回锁定）、`response_template_sty_sha256`；解析输出根目录 `outRootAbs = resolveInsideWorkspace(paperOutputRoot || 'deliverables', root, '--paper-output-root')`（全程经 `assertSafeOutputTarget` 校验）；
    2. 确定 `effectiveRevisionMode = revisionMode || contract?.reviewMode || 'normal'`；
    3. **纯报告模式（`reportOnly === true`）**：
       - 不创建/不导出修改版 LaTeX 源码目录（或仅当 `effectiveRevisionMode === 'review'` 且存在 `responseDir` 时将净化后的 `response-to-reviewers/` 导出至 `<outRoot>/<lockedRevisionFolderName>/response-to-reviewers/`）；
       - 导出外层 `deliverables/revision-changelog.md`（若传入 `--changelog` 或存在 `work/09-revisions/reports/revision-changelog.md` 则拷贝，否则生成标准四板块核查报告模板）与 `deliverables/revision-delivery.md`；
    4. **常规返修模式（`reportOnly === false`）**：
       - 源工程目录默认取 `texDir || 'work/07-latex/pass-b/build'`（不存在时回退 `'work/09-revisions/working-copy'`）；
       - **模板 `.cls/.sty/.bst` SHA-256 防篡改核验**：对照 `work/09-revisions/baseline/working-copy-sha256.json`（及可选 `--template-dir`）逐字节比对所有 `.cls/.sty/.bst` 哈希；若任一不匹配，填入 `tamperedTemplateFiles[]` 并报阻断 `errors[]`（`ok: false`，退出码 `1`）；
       - 将洁净工程源码（剥离 `LATEX_BUILD_GARBAGE_RE` 含 `.xdv`、剥离任何 `.flowcopilot-revision` 残留）导出至 `<outRoot>/<lockedRevisionFolderName>/`；
       - 确定主 `.tex` 词干 `<mainStem>`（如 `main` 或 `paper`）：若提供 `--pdf`（或构建目录存在 `<mainStem>.pdf` / `<mainStem>_revised.pdf`），导出为 `<revisionDir>/<mainStem>_revised.pdf`；
       - 当 `effectiveRevisionMode === 'review'` 或显式传入 `--marked-pdf` 时：若存在 `markedPdfPath`（或默认 `work/07-latex/pass-marked/build/<mainStem>.pdf` / `<mainStem>_marked_for_reviewers.pdf`），导出为 `<revisionDir>/<mainStem>_marked_for_reviewers.pdf`；
       - 当 `effectiveRevisionMode === 'review'` 或显式传入 `--response-dir` 时：扫描 `responseDir`（默认 `work/07-latex/response-letter/build` 或 `work/09-revisions/response-letter`），**核验其中 `response-template.sty` 的 SHA-256 严格等于 `resources-manifest.json.response_template_sty_sha256`（或内置 `template-manifest.json.stySha256`）**（被篡改则记入 `tamperedTemplateFiles[]` 阻断导出！），剥离 `LATEX_BUILD_GARBAGE_RE`（含 `.xdv`）后将纯净 `.tex/.sty/assets/*`、编译好的 `response-to-reviewers.pdf`（来自 `--response-pdf` 或构建目录）及同源 `response-to-reviewers.md`（若存在）导出至 `<revisionDir>/response-to-reviewers/`；
    5. **双端橙色 `pendingAuthorChecks[]` 自动扫描与 `revision-delivery.md` 索引生成**：
       - 扫描已导出的洁净论文 `.tex`（标记 `surface: "manuscript"`）与已导出的回信/报告 `.tex` + `.md`（标记 `surface: "response"`），提取全部 `\authorcheck{...}` 条目 `{ surface, file, line, content }`；
       - 原子写入 `<outRoot>/revision-changelog.md` 与 `<outRoot>/revision-delivery.md`（在 `revision-delivery.md` 中完整打印：① 交付目录与模式回执、② 洁净/标蓝/回信 PDF 清单与垃圾剥离回执、③ `.cls/.sty/.bst` 与 `response-template.sty` SHA-256 校验表、④ **分「A. 论文正文待确认项」与「B. 审稿回信/报告待确认项」两栏列出每一处橙色 `\authorcheck` 的精确 `file:line` 与内容，以及 `--strict-submission` 复验命令**）；
    6. 返回 `{ ok: errors.length === 0, mode: 'paper-revision', revisionMode: effectiveRevisionMode, reportOnly, paperFolderName: lockedRevisionFolderName, paperDir, responseOutputDir, changelogOutputPath, deliveryNotePath, copiedFiles, strippedGarbageFiles, templateChecksums, tamperedTemplateFiles, pendingAuthorChecks, manuscriptAuthorChecks, responseAuthorChecks, errors, warnings }`。

#### 3. `WORKSPACE_DIRS` 增量目录扩展（100% 保持既有状态 Schema 版本号不变）
- 在 `WORKSPACE_DIRS` 末尾追加以下 Mode E 目录：
  `'work/07-latex/pass-marked/build'`, `'work/07-latex/pass-marked/audit'`, `'work/07-latex/response-letter/build'`, `'work/07-latex/response-letter/audit'`, `'work/09-revisions/baseline'`, `'work/09-revisions/working-copy'`, `'work/09-revisions/response-letter'`, `'work/09-revisions/reports'`；
- **兼容铁律**：`defaultStateJson().schema_version` **严禁修改**（必须保持 `'1.0.0'`，且 `artifact_versions` 保持既有 10 键以兼容 `tests/paper-tools-cli.test.mjs:167-173`）；`defaultResourcesManifest().schema_version` **严禁修改**（必须保持 `'1.2.0'` 以兼容 `tests/flow2-latex-paper-fusion.test.mjs:429`）。

---

## 3. 内置回信模板 `plugin/assets/templates/response-letter/` 与双色宏规范（归属 `be-dev-16`）

### 3.1 精确内置文件清单（共 8 个纯文本文件，总大小 ~14 KB，零示例 PDF / 零示例 PNG）

```text
plugin/assets/templates/response-letter/
├── template-manifest.json       # 权威元数据与 response-template.sty 的 64 位小写 hex SHA-256 锁
├── response-template.sty        # 加固版核心样式包（严禁含 "accept-paper-swarm" 字面量！严禁含个人路径！）
├── main.tex                     # 模块化主控入口（\documentclass[11pt,a4paper]{article} + \usepackage{response-template}）
├── metadata.tex                 # 7 个 \Set* 元数据声明（未决项采用受控 \authorcheck{TBD: ...}，零裸 TODO！）
└── responses/
    ├── cover-letter.tex         # \begin{covernote} 首页致谢、全局修订主题槽位与黑/纯蓝/醒目橙三色图例说明
    ├── editor.tex               # \EditorSection 编辑决定信响应骨架（受控 \authorcheck 占位，零裸 TODO）
    ├── reviewer-N.tex           # \ReviewerSection{N} 单审稿人复制样板（供 CLI 实例化 reviewer-1..K.tex）
    └── closing.tex              # \ClosingBlock
```

- **`template-manifest.json` 精确格式**：
  ```json
  {
    "schemaVersion": "1.0.0",
    "templateId": "response-letter",
    "engine": "xelatex",
    "styFile": "response-template.sty",
    "stySha256": "<64-char-lowercase-sha256-of-exact-response-template.sty-bytes>",
    "files": [
      "response-template.sty",
      "main.tex",
      "metadata.tex",
      "responses/cover-letter.tex",
      "responses/editor.tex",
      "responses/reviewer-N.tex",
      "responses/closing.tex"
    ]
  }
  ```
  *(注：`be-dev-16` 写定 `response-template.sty` 后（注意统一使用 LF `\n` 换行写入），现场用 Node `crypto.createHash('sha256')` 计算其真实字节哈希填入 `stySha256`。)*

### 3.2 `response-template.sty` 必改加固项与双色宏精确规范

基于只读源 `FlowCopilot/templates/res/LaTeX论文审稿回信模板/response-template.sty`（295 行），在 `100%` 保留其全部公开命令/环境签名（`\SetJournal`、`\SetManuscriptID`、`\SetArticleType`、`\SetPaperTitle`、`\SetResponseDate`、`\SetRevisionRound`、`\SetAuthorName`、`\MakeResponseTitle`、`covernote`、`\ResponseContents`、`\EditorSection`、`\ReviewerSection`、`reviewcomment`、`response`、`manuscriptchange`、`\NoChangeNeeded`、`revisedexcerpt`、`\ChangeScreenshot`、`\ChangeFigure`、`\ChangeLocation`、`\ClosingBlock`）的基础上，执行以下 **5 项精确工程升级**：

1. **修复环境隐患 E1（精简 TeX 环境缺 `Fandol` 中文字体崩溃）**：
   将无条件 `\setCJKmainfont{FandolSong-Regular}` 等三行升级为按需存在性保护：
   ```latex
   \IfFontExistsTF{FandolSong-Regular}{%
     \setCJKmainfont{FandolSong-Regular}%
     \IfFontExistsTF{FandolHei-Regular}{\setCJKsansfont{FandolHei-Regular}}{}%
     \IfFontExistsTF{FandolFang-Regular}{\setCJKmonofont{FandolFang-Regular}}{}%
   }{}
   ```
2. **双端零色差配色校准（标准纯蓝 `RGB(0,0,255)` + 高对比深橙 `RGB(230,97,0)`）**：
   ```latex
   \definecolor{APSRevBlue}{RGB}{0,0,255}
   \definecolor{ResponseBlue}{RGB}{0,0,255}
   \definecolor{APSAuthorOrange}{RGB}{230,97,0}
   \definecolor{AuthorCheckOrange}{RGB}{230,97,0}
   \definecolor{HeadingNavy}{HTML}{153A63}
   \definecolor{CommentBack}{HTML}{F5F6F8}
   \definecolor{RevisionBack}{HTML}{F2F7FF}
   \definecolor{RuleGray}{HTML}{C8CED6}
   \definecolor{MutedText}{HTML}{5E6875}
   ```
3. **内置橙色优先级锁 `\ifAPSInAuthorCheck` + 统一语义宏（`\apsrev` / `apsrevblock` / `\authorcheck` / `contextexcerpt`）**：
   - 严格采用 `\providecommand{\authorcheck}[1]{...}` + `\renewcommand{\authorcheck}[1]{...}`（匹配 `AUTHORCHECK_MACRO_DEF_RE` 静态掩码），且渲染格式固定为 **`[#1]`**（**严禁写 `[TBD: #1]`**，杜绝调用端 `\authorcheck{TBD: ...}` 产生 `[TBD: TBD: ...]` 双重前缀！）：
   ```latex
   \newif\ifAPSInAuthorCheck
   \APSInAuthorCheckfalse
   \providecommand{\authorcheck}[1]{\textbf{[#1]}}
   \renewcommand{\authorcheck}[1]{%
     \leavevmode\begingroup
     \APSInAuthorChecktrue
     \normalfont\upshape\bfseries\color{APSAuthorOrange}[#1]%
     \endgroup
   }
   \DeclareRobustCommand{\apsrev}[1]{%
     \ifAPSInAuthorCheck
       #1%
     \else
       \leavevmode\begingroup\color{ResponseBlue}#1\endgroup
     \fi
   }
   \newenvironment{apsrevblock}{%
     \par\begingroup
     \ifAPSInAuthorCheck\else\color{ResponseBlue}\fi
     \ignorespaces
   }{%
     \par\endgroup\ignorespacesafterend
   }
   \NewDocumentEnvironment{contextexcerpt}{}{%
     \par\begingroup\normalfont\color{black}``\ignorespaces
   }{%
     \unskip''\par\endgroup
   }
   \pdfstringdefDisableCommands{%
     \def\apsrev#1{#1}%
     \def\authorcheck#1{[#1]}%
   }
   ```
4. **修复版式缺陷 V1（`tcolorbox` 跨页拆断后表格丢蓝变黑）**：
   在 `\tcbset` 的 `authorresponse/.style`、`manuscriptevidence/.style` 以及 `\ClosingBlock` 的 `tcolorbox` 选项中显式加入 **`colupper=ResponseBlue`**（`reviewercomment` 显式加 `colupper=black`），由 `tcolorbox` 内核在每一页分片头自动压入蓝色栈。
5. **修复版式缺陷 V2（`\ChangeScreenshot` 与 `\ChangeFigure` 图与图题跨页孤立断裂）**：
   将 `\ChangeScreenshot` 与 `\ChangeFigure` 内部的 `\begin{center} ... \end{center}` 替换为不可分页的 `\par\medskip\noindent\begin{minipage}{\linewidth}\centering ... \end{minipage}\par\medskip`，确保证据图片与 `\captionof{figure}{#3}` 100% 同页共进退。
6. **内置骨架 `.tex` 零裸 `TODO` 净化**：
   - `metadata.tex`：7 项 Setter 默认填入受控 `\authorcheck{TBD: Journal Name}`、`\authorcheck{TBD: Manuscript ID}`、`\SetArticleType{Regular Paper}`、`\authorcheck{TBD: Full Manuscript Title}`、`\SetResponseDate{\today}`、`\SetRevisionRound{First Revision}`、`\authorcheck{TBD: Corresponding Author on behalf of all authors}`（使得初始模板跑默认模式 `response-letter-lint` 报 `0 error` 并精确输出 `pendingAuthorChecks[]`，而在 `--strict-submission` 下若作者漏填任何一项立即硬阻断！）；
   - `responses/cover-letter.tex`：明确说明三色约定（审稿意见为黑色，作者回复与修订后证据为蓝色，若有尚待作者最终确认项则以橙色粗体 `[TBD: ...]` 标出且正式提交前清零）。

---

## 4. 零信任钩子、插件校验器、技能手册与存量测试解禁精确规范

### 4.1 `plugin/hooks/lib-swarm-scope.mjs` 与 `examples/swarm-ownership.example.json`（归属 `be-dev-16`）

1. **`enforceHardKernelInvariants` 内核级硬锁升级（不可被 `ownership.json` 绕过）**：
   - **Invariant I（TCB 防篡改与原稿只读保护）**：
     - 新增常量 `REVISION_TCB_READ_ONLY_GLOBS = Object.freeze(['work/09-revisions/baseline/**', 'work/09-revisions/revision-contract.json'])`：任何 18 个专职 Worker 角色试图 `write_file` / `edit_file` 触碰基线哈希快照或返修合同，立即在 `PreToolUse` 层硬拒绝（仅 `@coordinator` 或总控运行的 CLI 可写）；
     - 动态读取 `<baseDir>/work/blackboard/resources-manifest.json`（带轻量缓存或安全读取）：若存在工作区内相对路径 `source_paper_dir`（且 `source_paper_external !== true`），将该 `<source_paper_dir>/**` 视同 `USER_READ_ONLY_GLOBS` 在 Invariant I 层对全体 Worker 无豁免硬拦截；
     - 既有 `TEMPLATE_READ_ONLY_EXT_RE = /\.(cls|sty|bst)$/i` 天然拦截一切对 `response-template.sty` 的写操作。
   - **Invariant III（`PRODUCTION_OUTPUT_GLOBS` 扩充）**：
     追加 `'work/07-latex/pass-marked/build/**'`, `'work/07-latex/response-letter/build/**'`, `'work/09-revisions/working-copy/**'`, `'work/09-revisions/response-letter/**'`, `'work/09-revisions/reports/**'`，严禁任何 `*-checker` 或 `sim-critic` 角色触碰返修副本、标蓝构建树或审稿回信。
   - **Invariant IV（`deai-checker` 物理盲读隔离扩展）**：
     将 `b === 'deai-checker'` 的禁止触碰范围扩展为 `['work/05-outline/**', 'work/08-reviews/**', 'work/09-revisions/revision-contract.json', 'work/09-revisions/baseline/**', 'work/09-revisions/response-letter/**', 'work/09-revisions/reports/**', 'work/09-revisions/trace/**']`。
2. **`DEFAULT_OWNERSHIP` 与 `examples/swarm-ownership.example.json` 同步升级（必须 100% `deepEqual`！）**：
   保持其余 12 个角色不变，精准扩展以下 6 个角色在 Mode E 下的默认声明（注意保持 `critic-checker` 对 `work/09-revisions/working-copy/**` 与 `sections/**` 严禁写入，仅开放 `hitl-revision-questions.json`）：
   - `'latex-typesetter'`：`allow` 追加 `'work/07-latex/pass-marked/build/**'`, `'work/07-latex/response-letter/build/**'`；
   - `'latex-checker'`：`allow` 追加 `'work/07-latex/pass-marked/audit/**'`, `'work/07-latex/response-letter/audit/**'`；`deny` 追加 `'work/07-latex/pass-marked/build/**'`, `'work/07-latex/response-letter/build/**'`；
   - `'critic-checker'`：`allow` 追加 `'work/09-revisions/hitl-revision-questions.json'`；`deny` 将宽泛 `'work/09-revisions/**'` 细化为 `'work/09-revisions/sections/**'`, `'work/09-revisions/working-copy/**'`, `'work/09-revisions/response-letter/**'`, `'work/09-revisions/reports/**'`, `'work/09-revisions/trace/**'`, `'work/09-revisions/baseline/**'`, `'work/09-revisions/revision-contract.json'`（注：在 Mode E 中，`critic-checker` 将合同草案写在 `work/08-reviews/audit/revision-design.md` 末尾 JSON 代码块或 `work/08-reviews/audit/revision-contract.draft.json`，由 `@coordinator` 审阅 HITL 后运行 `revision-init --contract` 锁定写入只读 TCB `work/09-revisions/revision-contract.json`！这样既保证 `critic-checker` 100% 顺畅签出设计合同，又保证冻结后的 `work/09-revisions/revision-contract.json` 对全体 Worker 绝对只读！）；
   - `'paper-reviser'`：`allow` 升级为 `['work/09-revisions/sections/**', 'work/09-revisions/working-copy/**', 'work/09-revisions/response-letter/**', 'work/09-revisions/reports/**', 'work/09-revisions/trace/**', 'work/blackboard/tickets/paper-reviser*.json']`；`deny` 追加 `'work/09-revisions/baseline/**'`, `'work/09-revisions/revision-contract.json'`, `'**/*.cls'`, `'**/*.sty'`, `'**/*.bst'`；
   - `'revision-checker'`：`deny` 追加 `'work/09-revisions/working-copy/**'`, `'work/09-revisions/response-letter/**'`, `'work/09-revisions/reports/**'`；
   - `'deai-checker'`：`deny` 追加 `'work/09-revisions/working-copy/**'`, `'work/09-revisions/response-letter/**'`, `'work/09-revisions/reports/**'`, `'work/09-revisions/trace/**'`。

### 4.2 `plugin/hooks/stop-gate.mjs` 交付物理契约兼容扩展（归属 `be-dev-16`）

保持全部 18 个角色状态码正则 100% 不变，仅无损扩展以下 4 个角色在 Mode E 下的磁盘产物存在性判定：
1. **`critic-checker`**：
   - `PREREVIEW_PASS | PREREVIEW_REVISE`：保持要求 `05-outline/audit/outline-prereview.md`；
   - `PASS | REVISE | NEEDS_AUTHOR_DECISION`：满足 **Mode A 产物**（`08-reviews/audit/triage-report.md`，且 `PASS/NEEDS_AUTHOR_DECISION` 含 `08-reviews/audit/actionable-tickets.json`）**或 Mode E 产物**（`08-reviews/audit/revision-design.md` 非空）；当状态为 `NEEDS_AUTHOR_DECISION` 时，要求 `blackboard/hitl-wave3-questions.json` **或** `09-revisions/hitl-revision-questions.json` 非空。
2. **`paper-reviser`**：
   - 要求（`09-revisions/sections` 含 `.tex` **或** `09-revisions/working-copy` 含 `.tex` **或** `09-revisions/response-letter` 含 `.tex`）**且** `09-revisions/trace` 含非空 `.json`。
3. **`latex-typesetter`**：
   - `PASS_B_READY`：要求（`07-latex/pass-b/build` **或** `09-revisions/working-copy` 含非空 `.tex`）且（`deliverables/` **或** `work/deliverables/` 含非空成品文件）；
   - 其他非 `BLOCKED/OVERFLOW_DIAGNOSED` 状态：认可 `pass-a/build`、`pass-b/build`、`pass-marked/build` 或 `response-letter/build` 中存在非空 `.tex`。
4. **`latex-checker`**：
   - 认可 `07-latex/{pass-a,pass-b,pass-marked,response-letter}/audit` 任一目录下存在非空 `.md` 报告。

### 4.3 `scripts/validate-plugin.mjs` 自检增强规则（归属 `be-dev-19`）

在 `validatePlugin(pluginDir)` 中新增以下确定性自检断言（确保 `warnings.length === 0 && errors.length === 0`）：
1. **共享参考手册检查（L261 `sharedManuals`）**：追加 `'reviewer-response-playbook.md'`（共 5 份必存手册）；
2. **内置审稿回信模板完整性与 SHA-256 防篡改锁**：
   - 当 `isPaperSwarmLayout` 为真时，硬校验 `assets/templates/response-letter/template-manifest.json` 存在且 JSON 合法；
   - 校验 `manifest.files` 中声明的全部 7 个模板文件真实存在且非空；
   - 计算 `assets/templates/response-letter/response-template.sty` 的实际字节 SHA-256，硬断言其 `=== manifest.stySha256`；
   - 硬断言 `response-template.sty` 内容**不包含**插件名 `pluginName`（如 `accept-paper-swarm`），保证 `npm run scaffold` 派生安全；
   - 硬断言 `assets/templates/response-letter/` 下**不存在**任何 `.pdf`、`.png`、`.jpg` 示例二进制残留或 `.ps1` 脚本。
3. **全文件个人路径扫描覆盖 `.tex` 与 `.sty`**：
   将 L330 后缀正则由 `/\.(mjs|js|ts|json|md|sh|ps1|svg)$/i` 扩展为 `/\.(mjs|js|ts|json|md|sh|ps1|svg|tex|sty)$/i`。

---

### 4.4 路由规则、总控与专职技能升级边界（归属 `be-dev-17` & `be-dev-18`）

#### （1）`be-dev-17` 独占升级契约（`plugin/plugin.json`, `plugin/rules/**`, `plugin/skills/accept-paper-swarm/**`）
1. **`plugin/plugin.json`**：
   - `version` 更新为 `"1.4.0"`；
   - `description` 与 `suggestedPrompts`（严格 `<= 3` 条）升级为五大同源学术净室模式（Mode A–E）与 17 个零外部依赖确定性 CLI 工具，明确体现严格限域 LaTeX 返修、纯蓝对比稿与模块化审稿回信双色闭环。
2. **`plugin/rules/AGENTS.md`**：
   - **铁律**：零 YAML frontmatter（严禁 `---` 开头），总字节数严格 **`<= 2048` UTF-8 bytes**（建议控制在 `1650–1850` bytes）；
   - 将 L3 `"four pre-submission academic modes ... (18 specialist roles, 13 CLI subcommands)"` 升级为 `"five academic modes ... (18 specialist roles, 17 CLI subcommands)"`；新增第 5 项 **Mode E (`paper-revision`)**（导师 `normal` / 审稿人 `review` 严格限域修稿、SHA-256 范围锁、纯蓝标改 PDF 与模块化审稿回信）；在 `Never:` 行追加 `modify original source manuscript dirs or files outside REQ contract`。
3. **`plugin/skills/accept-paper-swarm/SKILL.md`**：
   - 删除原 L22 拒单声明（`投稿后与外部真实审稿人的往来回复不在本版本范围内...`），替换为 Mode E 严格限域（`strict_explicit_only`）与双色诚实交互原则；
   - 更新五大模式总表（新增模式 E：`paper-revision`）、17 个确定性 CLI 子命令速查表（含 `#14 revision-init`、`#15 revision-scope-audit`、`#16 marked-manuscript`、`#17 response-letter-lint` 及增强版 `manuscript-lint --diff-only-against`、`stage-deliverable --mode paper-revision`）；
   - 新增 `### 3.4 模式 E：审稿人/导师意见严格限域返修与审稿回信双色闭环（paper-revision）` 完整编排规程（Step 0 探针 → Phase 1 `critic-checker` 设计合同 → HITL 优先问作者 / 未反馈受控橙色 `\authorcheck{TBD: ...}` → `revision-init --contract` 分片与窄化 `ownership.json` → `allReportOnly` 快车道 vs Wave 1/2 分片并行改稿与回信总装 → Wave 3 `revision-checker` + 盲读 `deai-checker` 双签 → Wave 4 三 PDF 构建、300 DPI 看图与 `stage-deliverable --mode paper-revision` 导出）。
4. **`plugin/skills/accept-paper-swarm/references/`**：
   - **新建 `reviewer-response-playbook.md`**：完整沉淀 `author-reviewer-response` 的学术同侪对话定位、6 条不可妥协铁律（纯第一人称 `we`、零 AI/过程话术泄漏、零虚构、现在完成时态 `we have revised`、原话逐字保序+复合问题原子化、承担表达清晰度责任+摘录逐字一致）、10 列私有问题矩阵（直击 `underlyingDoubt`）、五段式宏观结构、**6 步说服序列**、**12 类审稿意见战术矩阵**（含创新性质疑必建 **5 列 Nearest-Work Delta Table + 7 步展开法**、多审稿人冲突在 `editor.tex` 5 步公开权衡、严禁拿截稿时间紧当理由）以及 8 大质量审计红线；
   - 更新 `brief-templates.md` 与 `collaboration-playbooks.md`：增补模式 E 专用派单模板（`#15E` `critic-checker` 合同设计、`#16E` `paper-reviser-k` 分片限域修稿与回信执笔、`#17E` `revision-checker` 合同与回信终审、`#12E/#13E` 三 PDF 标蓝与回信排版验收，全程保持 `[swarm:accept-paper-swarm]` 隔离头与 `<plugin-root>` 占位符）。

#### （2）`be-dev-18` 独占升级契约（8 个专职角色 `SKILL.md`）
1. **`accept-paper-swarm-critic-checker/SKILL.md`**：新增 Mode E `Strategy Mode` 职责——挂载 `reviewer-response-playbook.md`，以编辑决定信为 Rubric，逐条保序拆解 `REQ-01..NN`（`requestVerbatim` 计数守恒），区分五类问题定性与 `revise` vs `report_only`（严守六零铁锁），执行三级 `venuePolicy`（换模板未入合同禁动），精确提取唯一 `anchorBefore + baselineExcerpt + anchorAfter`，对创新性争议联调组 3/组 4 建立 5 列最近工作差分表，将范围外发现隔离进 `observedButNotApplied[]`，签出 `work/08-reviews/audit/revision-design.md`（末尾含合法 `v1.1` 合同 JSON 代码块）及按需 `work/09-revisions/hitl-revision-questions.json`。
2. **`accept-paper-swarm-paper-reviser/SKILL.md`**：新增 Mode E `Draft Mode` 职责——严格只在获准文件的 `anchorBefore..anchorAfter` 内执行四步修稿序（保持原文件 BOM、`CRLF/LF` 与已有 `\label` 不变，严守 `paperBodyPolicy` 正文零对话腔、防删退化结果）；`review` 模式下挂载 `reviewer-response-playbook.md` 按 6 步说服序列同步撰写本分片经手 `REQ` 的 `reviewcomment + response + manuscriptchange(revisedexcerpt)`（真缺口未获拍板时双端同步用 `\authorcheck{TBD: ...}`，严禁偷懒假挖空）；`paper-reviser-1` 在 Wave 2 统管首尾脊梁同步并总装 `metadata.tex`、`cover-letter.tex`、`editor.tex`、`reviewer-1..K.tex`、`closing.tex` 与 `revision-changelog.md`。
3. **`accept-paper-swarm-revision-checker/SKILL.md`**：新增 Mode E `Audit Mode` 终审职责——必跑 `revision-scope-audit`（核验原稿未动、未授权文件 SHA-256 恒等、全 `report_only` 零改动、锚点不越界）+ `manuscript-lint --diff-only-against`（将基线遗留问题汇入 `observedButNotApplied` 报告栏）+ `response-letter-lint`（`RL-1..RL-12` 全绿），严抓偷懒假 `\authorcheck` 挖空、偷删负面退化结果与空洞敷衍回复。
4. **`accept-paper-swarm-deai-checker/SKILL.md`**：扩展支持盲读 Mode E `work/09-revisions/working-copy/**/*.tex`（可带 `--diff-only-against work/09-revisions/baseline/snapshot` 运行无 `--metrics` 的 `manuscript-lint`），严禁读取审稿意见、`revision-contract.json`、`response-letter/**` 与 `reports/**`；**必须 100% 保留原有 `DEAI_VERDICT: PASS | REVISE`、`05-outline`、`08-reviews`、`manuscript-lint` 字面量以兼容 `tests/flow2-latex-paper-fusion.test.mjs:1230-1234`！**
5. **`accept-paper-swarm-latex-typesetter/SKILL.md`**：① 将 §3.1 橙色 `\authorcheck` 导言定义升级为 `RGB(230,97,0)` + `\ifAPSInAuthorCheck` + `[#1]`（修复旧版 `[TBD: #1]` 双重前缀）；② 新增 Mode E 三轨构建规程：`pass-b/build` 编译洁净稿 → `marked-manuscript --action prepare` 在 `pass-marked/build` 编译纯蓝对比稿 → 按需用 `pdf-render-pages --dpi 300` 从标蓝 PDF 裁剪高清局部截图存入回信 `assets/` 并用 `latexmk -xelatex` 双遍编译 `response-to-reviewers.pdf` → 运行 `marked-manuscript --action verify` → 运行 `stage-deliverable --mode paper-revision`。
6. **`accept-paper-swarm-latex-checker/SKILL.md`**：新增 Mode E 三 PDF 终验规程——复核 `marked-manuscript verify`（`cleanZeroMarkupLeak: true`, `tokenIdentical: true`, `syntaxHazards: []`）、对洁净稿/标蓝稿/回信稿全部运行 `log-audit`、核验 `.cls/.sty/.bst` 与 `response-template.sty` SHA-256，并用 `pdf-render-pages`（300 DPI）成对抽检关键修改页与回信跨页框（确认纯蓝 `RGB(0,0,255)` 与橙色 `RGB(230,97,0)` 清晰跳出、无跨页表格丢蓝、无图题孤立断裂）。
7. **`accept-paper-swarm-asset-organizer/SKILL.md` & `accept-paper-swarm-lit-researcher/SKILL.md`**：在 `asset-organizer` 补充 Mode E 只读源码/历史实验版本分离核查与隔离最小算例复核规范；在 `lit-researcher` 补充 Mode E 返修增补引文时固定使用 `bib-canonicalize --preserve-keys --preserve-order --style infer --upgrade-preprints suggest` 与 `bib-audit --key-policy preserve`，严保原稿既有 `cite_key` 零破坏。

---

### 4.5 存量测试套件解禁、常量迁移与文档同步精确表（归属 `be-dev-19`）

| 序号 | 文件路径与精确行号 | 当前 `v1.3.0` 写死断言 / 内容 | `v1.4.0` 精确迁移与解禁动作 |
| :-: | :--- | :--- | :--- |
| **1** | `tests/template-plugin.test.mjs:565-592` | L568–569：`version === '1.3.0'`；<br>L581–590：对 `plugin.json`、`package.json`、`rules/AGENTS.md`、`coordinator SKILL.md`、`brief-templates.md`、`scholarly-sources-playbook.md` 6 处断言 `doesNotMatch(/rebuttal\|response letter\|point-by-point/i)` | 1. L568–569 版本号断言更新为 `'1.4.0'`；<br>2. **解禁前 5 个表面**的 `/rebuttal\|response letter\|point-by-point/i` 负向禁令，**仅对纯文献检索手册 `scholarly-sources-playbook.md` 保留该负向禁令**，并继续对全部 6 个表面保留 L591 未替换模板占位符检查与 L578–579 `AGENTS.md <= 2048` 字节锁；<br>3. 新增正向断言：`AGENTS.md` 与 `coordinator SKILL.md` 包含 `paper-revision`、`revision-init`、`response-letter-lint` |
| **2** | `tests/template-plugin.test.mjs:601-613` | 扫描 `plugin/` 下 `.(md\|json\|mjs\|js\|svg)` 无个人路径字面量 | 将 L608 后缀正则同步扩展为 `/\.(md\|json\|mjs\|js\|svg\|tex\|sty)$/i` |
| **3** | `tests/flow34-ocr-style-fusion.test.mjs:1495-1503` | L1497–1500 遍历 `SUBCOMMANDS` 校验在 `README.md` 与 `ARCHITECTURE.md` 出现；<br>L1501–1502 对两者断言 `doesNotMatch(/rebuttal\|response letter\|point-by-point/i)` | **移除 L1501–1502 反 Rebuttal 负向断言**，改为正向断言 `README.md` 与 `ARCHITECTURE.md` 包含 `paper-revision`、`revision-init`、`revision-scope-audit`、`marked-manuscript`、`response-letter-lint`（保留 L1497–1500 全量 `SUBCOMMANDS` 文档覆盖循环！） |
| **4** | `tests/flow34-ocr-style-fusion.test.mjs:1511-1547` | `[CSO-130-01]` 硬编码 13 条省略 `--cwd` 传 `../outside/...` 期望退出码 `2` 的调用，L1542 断言 `cliInvocations.length === SUBCOMMANDS.length` | 在 `cliInvocations` 末尾按序追加 4 条新子命令越界拦截用例（共 **17** 条）：<br>• `['revision-init', '--source-paper-dir', '../outside']`<br>• `['revision-scope-audit', '--source-paper-dir', '../outside', '--baseline-dir', '../outside', '--working-copy', '../outside', '--contract', '../outside/c.json']`<br>• `['marked-manuscript', '--action', 'prepare', '--clean-dir', '../outside', '--marked-dir', '../outside/m']`<br>• `['response-letter-lint', '--response', '../outside/secret.tex']` |
| **5** | `tests/paper-tools-cli.test.mjs:1165-1180` | `assert.deepEqual([...SUBCOMMANDS], [ /* 13 项 */ ])` | 在预期数组末尾按序追加 `'revision-init'`, `'revision-scope-audit'`, `'marked-manuscript'`, `'response-letter-lint'`（共 **17** 项） |
| **6** | `tests/paper-tools-cli.test.mjs:1025-1030` | 校验 `.tex` 正文含 `"As pointed out by the reviewer..."` 时 `revisionPatchPhrases.length >= 1` 且 `ok === false` | **100% 原样保留，严禁删除或弱化！** |
| **7** | `tests/ownership-and-stop-gate.test.mjs:98-142` | `PRODUCER_OUTPUT_PATHS` 与 `READ_ONLY_PATHS` | 在 `PRODUCER_OUTPUT_PATHS` 追加 `'work/09-revisions/working-copy/main.tex'`, `'work/09-revisions/response-letter/main.tex'`；在 `READ_ONLY_PATHS` 追加 `'work/09-revisions/baseline/source-tree-sha256.json'`, `'work/09-revisions/revision-contract.json'`, `'work/09-revisions/response-letter/response-template.sty'` |
| **8** | `tests/bib-verification-flow.test.mjs:17` | 顶部文件注释 `zero post-submission rebuttal leakage` | 更新注释措辞为 `zero manuscript-body patch-phrase leakage` |
| **9** | `package.json`, `README.md`, `ARCHITECTURE.md` | `version: "1.3.0"`，描述 4 模式 / 13 子命令，`README.md:29` 将审稿回信与标改稿列为不做 | `package.json` 升至 `"1.4.0"`；`README.md` 与 `ARCHITECTURE.md` 升级为五大同源净室模式（Mode A–E）与全部 17 个 CLI 子命令说明（保留 `citation-map`、`lit-lookup`、`deai-checker`、`stage-deliverable`、`authorcheck` 等既有检索词以兼容 `flow2` 单测 L1239–1242） |

---

## 5. 代码质量、测试覆盖图、测试价值卡、性能与故障模式评审

### 5.1 共享代码复用评估（Shared-Code Rubric）
1. **安全路径与原子落盘内核（4 个新子命令 100% 复用）**：直接调用 `paper-tools-cli.mjs` 既有 `resolveInsideWorkspace`（L90）、`assertSafeOutputTarget`（L6797）、`inspectSafeSourcePath`（L6825）、`walkSafeSourceFiles`（L6848）、`atomicWriteBuffer`（L6756）与 `atomicWriteJson`（`lib-swarm-scope.mjs:328`），零重复路径拼装逻辑。
2. **注释剥离、平衡括号与 `\authorcheck` 提取引擎（3 处跨子命令复用）**：`response-letter-lint`（`RL-1`/`RL-9`/`RL-11`）、`manuscript-lint` 与 `stage-deliverable --mode paper-revision` 共用 `stripTexComments`（L164）、`buildLineIndex`（L144）、`readBalanced` 与升级版 `extractAuthorChecksAndMask`（L4844），消除偏移换算与双重前缀偏差。
3. **编译日志与 PNG 尺寸读取复用**：`marked-manuscript verify`（页数对齐）与 `response-letter-lint`（`RL-10` 终稿页码越界、`RL-11` PNG 截图分辨率检查）直接复用既有 `logAudit` 与 `readPngDimensions` 内核。

### 5.2 新增代码路径与用户流测试覆盖图（Test Coverage Diagram）

```text
NEW / UPGRADED CODE PATHS (v1.4.0)                               USER / SWARM FLOWS (v1.4.0)
[+] plugin/assets/templates/response-letter/                     [+] Flow L: Mode E Normal (Advisor Scoped Revision)
  ├── response-template.sty (colupper + minipage + Fandol guard)   ├── [GAP] [→E2E] revision-init -> anchor edit -> scope-audit ->
  └── template-manifest.json (SHA-256 lock, scaffold-safe)         │                diff-only manuscript-lint -> stage-deliverable
[+] plugin/hooks/lib-swarm-scope.mjs & stop-gate.mjs               └── [GAP] [→E2E] Pure report_only -> 6-zero lock -> ownership
  ├── TCB guard (baseline/** + revision-contract.json + srcPaper)                   denies working-copy -> (0,0,0) SHA-256 verified
  ├── deai-checker blind isolation (+contract/response/reports)  [+] Flow M: Mode E Review (3-PDF + Dual-Color Closure)
  └── Mode E Stop-gate paths (working-copy, pass-marked, resp)     ├── [GAP] [→E2E] marked-manuscript prepare/verify: RGB(0,0,255)
[+] plugin/hooks/paper-tools-cli.mjs (13 -> 17 subcommands)        │                + nested \ifAPSInAuthorCheck orange priority +
  ├── revisionInit() (byte clone, SHA-256, 3-tier tpl, shards)     │                100% stripped token identity & MH-1..8 hazards
  ├── revisionScopeAudit() (source + unauth + anchor + EOL/label)  ├── [GAP] [→E2E] response-letter-lint RL-1..RL-12: missing [loc],
  ├── markedManuscript() (prepare + verify + MH-1..MH-8)           │                missing \Set*, missing/dummy image, unpaired unit,
  ├── responseLetterLint() (RL-1..RL-12, <100ms linear O(N))       │                revisedexcerpt mismatch, page bounds & REQ gap
  ├── manuscriptLint(--diff-only-against + expanded patch phrases) └── [GAP] [→E2E] Dual-surface orange \authorcheck index in
  └── stageDeliverable(--mode paper-revision + .xdv + dual index)                   revision-delivery.md + --strict-submission gate
                                                                 [+] Flow N: CSO Adversarial Security, Scaffold & ReDoS
                                                                   ├── [GAP]        17-cmd no-cwd ../outside -> exit 2; junction -> 2
                                                                   └── [GAP]        60KB adversarial response/marked line < 100ms

LLM integration: [GAP] [→EVAL] Mode E Strategy/Draft/Audit SKILL.md & reviewer-response-playbook.md contracts (verified via static assertions)
```

### 5.3 新增核心测试价值卡（Test Value Cards 19–24 — 落地于 `tests/flow5-paper-revision.test.mjs`）
- **Card 19（`revision-init` 原字节克隆、三级回信模板装载、唯一锚点校验与二分图分片窄化 `ownership.json`）**：
  `Value: protects=byte-identical CRLF/LF clone, 3-tier response template SHA-256 lock, unique anchor===1 & report_only 6-zero contract validation, and disjoint shard ownership; fails_when=CRLF mutates, duplicate anchor slips, or shards share a file; why_new=14th subcommand; seam=none; no_claim=live XeLaTeX font rendering`
- **Card 20（`revision-scope-audit` 原稿零触碰、未授权文件 SHA-256 守恒、全 `report_only` `(0,0,0)` 锁与块内锚点边界）**：
  `Value: protects=sourcePaperUntouched bijection, unauthorized file SHA-256 immutability, pure report_only 0-byte guard, in-file out-of-anchor detection, and label/bib-key conservation; fails_when=1-byte drift outside anchor or in sourcePaperDir passes; why_new=15th subcommand; seam=none; no_claim=semantic prose quality`
- **Card 21（`marked-manuscript` 独立标蓝构建、`MH-1..MH-8` 防爆规则、内层橙色优先级锁与剥蓝 100% Token 恒等）**：
  `Value: protects=zero markup leak in cleanDir, 100% stripped token identity between markedDir and cleanDir (preserving \authorcheck), MH-1..8 hazard detection, and deletedSpans extraction; fails_when=marked word drifts from clean or \apsrev crosses &/\par/\cite; why_new=16th subcommand; seam=none; no_claim=PDF viewer RGB calibration`
- **Card 22（`response-letter-lint` `RL-1..RL-12` 全引擎：6 大静默盲区封堵、`revisedexcerpt` 逐字同步与 `--strict-submission`）**：
  `Value: protects=RL-1..RL-12 (controlled \authorcheck vs bare TODO, missing \Set* & [loc], AI/path/we-will/blame blocks, per-comment pairing FSM, exact revisedexcerpt match, page bounds, missing/dummy image block, REQ coverage); fails_when=any of 6 legacy audit_response.py blind spots passes; why_new=17th subcommand; seam=none; no_claim=scientific persuasion depth`
- **Card 23（`manuscript-lint --diff-only-against` 增量豁免、`stage-deliverable --mode paper-revision` 净室导出与内置模板 `scaffold` SHA-256 恒等）**：
  `Value: protects=baselineInheritedAdvisories demotion vs new-edit blocking, .xdv stripping, .cls/.sty/response-template.sty SHA-256 check, dual-surface pendingAuthorChecks index, and post-scaffold stySha256 identity; fails_when=legacy typo deadlocks scoped edit or scaffold mutates .sty; why_new=Mode E delivery & scaffold safety; seam=none; no_claim=Overleaf cloud upload`
- **Card 24（`lib-swarm-scope` TCB 只读锁、`deai-checker` 盲读隔离扩展、CSO 软链/Junction 防护与 60KB `<100ms` 线性抗回溯）**：
  `Value: protects=worker write block on baseline/**, revision-contract.json & sourcePaperDir, deai-checker block on contract/response, 17-subcommand omitted --cwd exit 2, junction block, and 60KB <100ms O(N) runtime; fails_when=worker tampers baseline or 60KB line hangs regex; why_new=Mode E zero-trust & CSO gate; seam=none; no_claim=OS kernel ACLs`

### 5.4 性能预算（Performance Review）与生产故障兜底矩阵（Failure Modes — 0 Silent Gaps）
- **性能指标**：
  - `revision-init` 与 `revision-scope-audit` 采用流式 `Buffer` SHA-256 与单遍行偏移映射，100 个文件（~5 MB）论文工程初始化与全树校验耗时 **`< 40 ms`**；
  - `marked-manuscript` 与 `response-letter-lint` 全程使用 `indexOf` 切片 + `readBalanced` + 预编译有界空白正则，60KB 恶意未闭合单行输入耗时严格 **`< 100 ms`**。
- **关键故障模式与显式恢复表（0 Critical Silent Gaps）**：

| 新增路径 / 集成点 | 真实生产故障场景 | 检测与阻断机制 | 用户 / 总控可见反馈 |
| :--- | :--- | :--- | :--- |
| `response-template.sty` 在精简 TeX 环境编译 | 机器仅装 BasicTeX 未装 `fandol` 中文字体包 | `\IfFontExistsTF{FandolSong-Regular}` 自动跳过缺失 CJK 字体绑定 | 纯英文审稿回信零报错正常产出 PDF，绝不崩在 `font-not-found` |
| 写手漏写 `manuscriptchange[位置]` 或 `\ChangeScreenshot` 缺图 | 原模板静默印出 `TODO:` 标题或画 `Missing evidence image` 灰框且 `xelatex` 退出 `0` | `response-letter-lint` `RL-2`（`missing-location`）与 `RL-11`（`missing-evidence-image`）静态硬拦截 | 返回 `ok: false`（退出码 `1`）并精确报出 `file:line`，零静默带病出厂 |
| 原论文未获准修改章节自带旧破折号 `---` | 全稿跑阻断 lint 会逼迫写手越界改旧段进而触发 `revision-scope-audit` 死锁 | `manuscript-lint --diff-only-against` 自动识别未改动基线行并转入 `baselineInheritedAdvisories[]` | 本次改动段 0 容忍严审，旧段问题安全汇入 `observedButNotApplied` 报告栏 |
| `npm run scaffold` 派生新领域 Swarm | 文本替换器若触碰 `.sty` 会导致内置模板 SHA-256 失配 | `.sty` 不入 `TEXT_EXT_RE` 且内部零 `accept-paper-swarm` 字面量，`validate-plugin.mjs` 自检兜底 | 派生仓 `npm run validate` 100% 一次全绿 |

---

## 6. 并行研发分片策略（Worktree / Ownership Parallelization）与实施任务清单

### 6.1 四路严格正交零重叠并行车道（由 `.gstack/swarm-ownership.json` 硬锁强制）

| Step / Lane | Modules touched | Depends on |
|---|---|---|
| **Lane A (`be-dev-16`)** | `plugin/assets/templates/response-letter/**`, `plugin/hooks/**`, `examples/**` | —（独立立即开工：内置纯净回信模板 + 4 新 CLI 子命令 + 存量增强 + TCB/Stop 钩子） |
| **Lane B (`be-dev-17`)** | `plugin/plugin.json`, `plugin/rules/**`, `plugin/skills/accept-paper-swarm/**` | —（独立立即开工：`1.4.0` 清单、`<=2048B` `AGENTS.md`、总控 Mode E 编排与 `reviewer-response-playbook.md`） |
| **Lane C (`be-dev-18`)** | `plugin/skills/accept-paper-swarm-{critic-checker,paper-reviser,revision-checker,deai-checker,latex-typesetter,latex-checker,asset-organizer,lit-researcher}/**` | —（独立立即开工：升级 8 个关联专职技能支持 Mode E 与双色回信闭环，严保 `deai-checker` 盲读词条） |
| **Lane D (`be-dev-19`)** | `package.json`, `README.md`, `ARCHITECTURE.md`, `scripts/**`, `tests/**` | 并行编写文档、`validate-plugin.mjs` 升级、旧单测解禁迁移与 `tests/flow5-paper-revision.test.mjs`；待 Lane A+B+C 落盘后执行 `npm run validate && npm test` 全量合龙 |

- **Execution order:** 并发启动 `be-dev-16` + `be-dev-17` + `be-dev-18` + `be-dev-19` → `be-dev-19` 完成全量回归验证后移交 `test-designer-5` → `qa-tester-5` → `reviewer-cso-5`（如检出实锤缺陷由 `debugger-4` 闭环）。
- **Conflict flags:** 任意两个 `be-dev-16..19` 的可写路径交集严格为 $\emptyset$（零共享文件冲突）。

## Implementation Tasks
Synthesized from this architecture specification for `v1.4.0` parallel execution.

- [ ] **T1 (P1, human: ~2.5d / CC: ~30min)** — `plugin/assets/templates/response-letter`, `plugin/hooks`, `examples` (`be-dev-16`) — Build clean built-in `response-letter` LaTeX template (`stySha256`-locked), upgrade `lib-swarm-scope.mjs` / `stop-gate.mjs` / `examples/swarm-ownership.example.json`, and implement `#14 revision-init`, `#15 revision-scope-audit`, `#16 marked-manuscript`, `#17 response-letter-lint` + enhanced `manuscript-lint` & `stage-deliverable`
  - Surfaced by: Frozen CLI, Template & Hook Contracts (`§2`, `§3`, `§4.1–§4.2`)
  - Files: `plugin/assets/templates/response-letter/**`, `plugin/hooks/lib-swarm-scope.mjs`, `plugin/hooks/stop-gate.mjs`, `plugin/hooks/paper-tools-cli.mjs`, `examples/swarm-ownership.example.json`
  - Verify: `node plugin/hooks/paper-tools-cli.mjs --help`
- [ ] **T2 (P1, human: ~1d / CC: ~20min)** — `plugin/plugin.json`, `plugin/rules`, Orchestrator Skill & Playbooks (`be-dev-17`) — Bump `plugin.json` to `1.4.0`, update `AGENTS.md` (`<=2048` bytes, no frontmatter), add Mode E orchestration & 17-CLI table to `accept-paper-swarm/SKILL.md`, update `brief-templates.md` / `collaboration-playbooks.md`, and author `references/reviewer-response-playbook.md`
  - Surfaced by: Routing, Orchestrator & Persuasion Playbook Contracts (`§4.4.1`)
  - Files: `plugin/plugin.json`, `plugin/rules/AGENTS.md`, `plugin/skills/accept-paper-swarm/**`
  - Verify: `node scripts/validate-plugin.mjs`
- [ ] **T3 (P1, human: ~1d / CC: ~20min)** — 8 Specialist Role Skills (`be-dev-18`) — Upgrade `critic-checker`, `paper-reviser`, `revision-checker`, `deai-checker`, `latex-typesetter`, `latex-checker`, `asset-organizer`, and `lit-researcher` `SKILL.md` files for Mode E Strategy/Draft/Audit, `[#1]` orange `\authorcheck` priority lock, and 3-PDF visual inspection
  - Surfaced by: Specialist Role Contracts & `deai-checker` Compatibility (`§4.4.2`)
  - Files: `plugin/skills/accept-paper-swarm-{critic-checker,paper-reviser,revision-checker,deai-checker,latex-typesetter,latex-checker,asset-organizer,lit-researcher}/SKILL.md`
  - Verify: `node scripts/validate-plugin.mjs`
- [ ] **T4 (P1, human: ~2d / CC: ~30min)** — Validator, Docs, Legacy Unlock & Full Mode E Test Suite (`be-dev-19`) — Upgrade `scripts/validate-plugin.mjs` (template SHA-256 + `.tex/.sty` personal-path check + 5th manual), bump `package.json` to `1.4.0`, update `README.md` & `ARCHITECTURE.md`, migrate legacy test assertions per `§4.5`, and implement `tests/flow5-paper-revision.test.mjs` covering Cards 19–24 + all 16 state-matrix cells + 60KB `<100ms` ReDoS & `scaffold` SHA-256 identity
  - Surfaced by: Validator, Legacy Migration & Test Value Cards (`§4.3`, `§4.5`, `§5.3`)
  - Files: `package.json`, `README.md`, `ARCHITECTURE.md`, `scripts/validate-plugin.mjs`, `tests/*.test.mjs`
  - Verify: `npm run validate && npm test`

### What Already Exists & NOT in Scope
- **What Already Exists（直接复用）**：`lib-swarm-scope.mjs`（18 角色、5 道对称内核不变量、原子写与软链真实路径解析）、`stop-gate.mjs`（防 `swarm_wait` 绕过门禁）、`paper-tools-cli.mjs`（13 个既有子命令、`extractAuthorChecksAndMask`、`stripTexComments`、`logAudit`、`pdfRenderPages`、`assertSafeOutputTarget`）。
- **NOT in Scope（明确非目标边界）**：跨周期无人值守重跑全新多卡 GPU 训练实验继续归属兄弟插件 `eureka-research-swarm`（模式 E 遇到缺失实验时通过 HITL 问询或受控橙色 `\authorcheck{TBD: ...}` + 恢复验收条件诚实托底，绝不捏造数据）；绝不执行脱离合同 `REQ` 授权的开放式全文重写。

## GSTACK REVIEW REPORT

| Review | Trigger | Why | Runs | Status | Findings |
|--------|---------|-----|------|--------|----------|
| CEO Review | `/plan-ceo-review` | Scope & strategy | 5 | CLEAR | Locked user-approved v2 Mode E upgrade plan (`flow5_paper_revision_upgrade_plan.md`: built-in `response-template.sty` + pure blue `RGB(0,0,255)` + deep orange `RGB(230,97,0)` `\authorcheck` + 1+18 roles) |
| Outside Review | `in-host swarm review` | Independent 2nd opinion | 0 | skipped (swarm spawned architect-5) | — |
| Eng Review | `/plan-eng-review` | Architecture & tests (required) | 4 | CLEAR | 0 unresolved gaps: locked 17 ordered `SUBCOMMANDS`, `RL-1..RL-12` & `MH-1..MH-8` rules, `[#1]` anti-double-prefix `\authorcheck` priority lock, 16-cell Mode E state matrix, and 4-lane disjoint ownership (`be-dev-16..19`) |
| Design Review | `/plan-design-review` | UI/UX gaps | 0 | — | N/A (CLI, LaTeX macro & Swarm plugin architecture; 3 PDF layout bugs in reference `.sty` fixed) |
| DX Review | `/plan-devex-review` | Developer experience gaps | 0 | — | Zero-dep Node >=20 CLI (zero Python required), `<100ms` $O(N)$ lints, 3-tier custom response template override |

- **OUTSIDE COVERAGE:** skipped in spawned `/swarm` worker mode (`architect-5`).
- **VERDICT:** CEO + ENG CLEARED — `v1.4.0` Mode E (`paper-revision`) engineering specification, 17-CLI contracts, built-in response-letter template dual-color specification, 9-row legacy test migration table, and 4-shard zero-overlap ownership (`be-dev-16..19`) locked and ready for parallel implementation.

NO UNRESOLVED DECISIONS
