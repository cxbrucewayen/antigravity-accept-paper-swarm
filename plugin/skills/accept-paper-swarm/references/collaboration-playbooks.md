# `accept-paper-swarm` 跨角色协作、分片盲核合龙、`Wave 0 → Wave 4` 五波闭环、双岗把关与双轨复盘规程（Collaboration Playbooks · v1.4.0–v1.9.0）

全部 **18 个专职角色**在各自启用模式下完成首轮交付后均**常驻待命**（`swarm_wait` 中消耗 0 Token，保留完整已读上下文）。写中、排中、审中、修中遇到跨组依赖时，按本规程点对点会诊，**不越权改他人文件，不打扰作者，日常禁用 `@all`**；所有非 `@coordinator` Worker 严守内核模型锁（Invariant V），**绝不调用 `swarm{action:"model"}` 自切外部第三方模型**。

---

## 一、两种基础会诊模式

| 模式 | 适用时机 | 标准流转路径 | 看板标记 |
| :--- | :--- | :--- | :--- |
| **`QUERY_ONLY`（只读求证）** | 只核实事实、不改冻结清单：查源码某行算子或对比基线停止准则、查某超参或运行硬件、查文献 Tier 2 全文页/节/表/复杂度阶 `$O(\cdot)$` 摘录（`hasQuote` / `hasNumber`）、查**自创模块英文名是否与既有文献撞车/换皮**、调阅范文 300 DPI 原页版式。 | 发起方 `@目标角色 [query] <一句话问题> + 路径`；目标角色查实后 1 跳 `@发起方 [query-reply]` 附精确证据锚点（`文件:行号`、`cards/<key>.json` 或全文位置；**遇闭源付费墙拿不到全文细节严禁凭记忆瞎猜，必须如实回 `UNVERIFIABLE` 转 Option-HITL**）。 | `[query]` / `[query-reply]` |
| **`ARTIFACT_UPDATE`（增量升版）** | 需往冻结真值源写新内容：往 `references.bib` 补文献或全库规范化、往 `frozen-metrics.json` 反向挖潜补提方差/分桶/开销或对比基线简化披露、调整大纲正附结构、更新写作标准或三态术语表。 | 发起方**先落盘工单**再 `@目标角色 [ticket]`（缺文献用 `[CITE_NEEDED]`）→ 该文件唯一主人修改 → **交本组搭档 `*-checker` 复核签证**，将 `state.json.artifact_versions` 从 `1.k` 升至 `1.(k+1)` → **由检查员 `@发起方`** 回调新 ID / 新 Key。签证前严禁提前引用。 | `[ticket]` / `[CITE_NEEDED]` |

> `Stop` 门禁放行规则：含 `[query]` / `[query-reply]` 的回合免检交付文件；含 `[ticket]` / `[CITE_NEEDED]` 的回合强制校验 `work/blackboard/tickets/` 下已落盘对应工单 JSON；含 `SCOPE_AMENDMENT_NEEDED` 的执行中途计划外扩权挂起回合强制校验 `work/blackboard/tickets/` 下已落盘非空 `<role>-amend-XX.json`（`scenario: "SCOPE_AMENDMENT"`），口头喊扩权不落盘工单会被门禁阻断提醒。

---

## 二、工单文件格式与 `hop_ttl <= 2` 防踢皮球

- 路径：`work/blackboard/tickets/<你的名字>-<短 id>.json`（每个角色仅允许写以自己名字为前缀的工单；回复走看板，由发起方将解决回执写入自身工单）。

```json
{
  "ticket_id": "draft-writer-2-cite-01",
  "created_at": "2026-12-02T00:10:00.000Z",
  "requester": "draft-writer-2",
  "target_role": "lit-researcher",
  "scenario": "MISSING_CITATION",
  "mode": "ARTIFACT_UPDATE",
  "hop_ttl": 2,
  "hops_used": 1,
  "status": "OPEN",
  "parent_ticket": null,
  "context": {
    "section_file": "work/06-drafts/sections/sec-03-method.tex",
    "placeholder_token": "PENDING_CITE_SPECTRAL_NORM",
    "question_or_need": "Need the canonical peer-reviewed paper introducing spectral normalization for GANs to ground the Lipschitz bound in Eq. (4)."
  },
  "resolution": null
}
```

- `scenario` 枚举：`MISSING_CITATION` | `CODE_DATA_VERIFY` | `LATEX_OVERFLOW` | `CRITIC_FACT_DISPUTE` | `AUTHOR_ESCALATION` | `SCOPE_AMENDMENT`。
- `mode` 枚举：`QUERY_ONLY` | `ARTIFACT_UPDATE`（`SCOPE_AMENDMENT` 工单还支持 `"paper-revision"`）；`status` 枚举：`OPEN` → `IN_PROGRESS` → `RESOLVED` / `ESCALATED`。
- **执行中途计划外扩权工单 `work/blackboard/tickets/<role>-amend-XX.json` 专用 Schema（`scenario: "SCOPE_AMENDMENT"`）**：`target_role` 固定为 `"coordinator"`、`hop_ttl: 1`；`context` 必填 `target_file`、`location`、`trigger_reason`、`blast_radius`、首项带 `(Recommended)` 的 `options` 数组，以及可选 `proposedAmendment`（含 `addRequestedChanges`［默认 `origin: "author_approved_unplanned"`, `requiresReviewerResponse: false`］、`extendRequestedChanges`、`addSyncAllowedFiles`、`addCompanionTargets` 或 `chapterWordOverrides`，供总控获批后直接传给 `revision-init --amend-contract <工单路径> --decision-id <DEC-ID>`）。
- **`hop_ttl <= 2` 硬上限**：初始 `hop_ttl: 2, hops_used: 1`。若目标角色确需转交第三方（如 `lit-researcher` 发现大纲预设被反例证伪需 `@outline-planner` 收窄主张），新建自身前缀子工单置 `hops_used = 2`。任何会使 `hops_used > hop_ttl` 的第 3 跳或两轮未决争议，立即置 `ESCALATED` 并发 `@coordinator [escalate]`。

---

## 三、`v1.4.0` → `v1.6.0` 六大核心质控协同闭环（覆盖 Mode A–E 与 `Wave 0 → Wave 4`）

### 闭环 0A · Group 1 每 `<=10` 页专属 `pdf-checker-1..V` 300 DPI 真源盲核、脏页指纹锁与合龙规程
1. **确定性切分防注意力发散**：总控 Step 0 运行 `pdf-probe`，生成每片严格 `<=10` 页且零跨 PDF 混装的 `checkerTasks[]` 并拉起 `pdf-checker-1..V`；`pdf-reader-k` 跑通 `pdf-md-lint --split-chapters-out` 后一次性 `@` 归属本篇的全部检查员分片。
2. **独立 300 DPI 真源 + 跨片 5 行衔接锚点**：每个 `pdf-checker-v` 先跑 `pdf-md-lint` 锁死每页 SHA-256 指纹基线，再调 `pdf-render-pages --dpi 300 --pages <shard> --md ...` 仅渲染本片 `<=10` 张 `page_NNN.png` 至自身 `scratch/`，结合 `prevBoundaryContext / nextBoundaryContext` 上下 5 行衔接文本逐页核查零漏段、零串栏、**语言零翻译**、全公式角标与全量表格数值。
3. **局部外科手术返修 + 秒级脏页复核 + 100% 覆盖率合龙**：
   - 分片有错时，该 `pdf-checker-v` 在 `work/01-exemplars/audit/shards/paper-XX-pAAA-BBB-check.md` 写出精确行号 + 300 DPI `Expected` 标准答案 + 锁定通过页，点对点发 `@pdf-reader-k VERDICT: REVISE`；`pdf-reader-k` 只用 `edit_file` 修脏页行段，复核时 `pdf-checker-v` 用 `--baseline --allowed-dirty-pages` 校验锁定页未动后**仅重看脏页 PNG** 秒级签发 `VERDICT: PASS`。
   - 任一分片签出 `VERDICT: PASS` 后必跑 `pdf-md-lint --check-audit-coverage work/01-exemplars/audit/shards`：当该篇全部分片 100% 覆盖且全 `PASS` 时，自动归并生成整篇 `work/01-exemplars/audit/paper-XX-check.md`，立即流式 `@style-builder`（模式 A/C）或 `@coordinator`（模式 B）！

### 闭环 0B · Group 2 `process/` vs `output/` 双区隔离、范文词数提取与下游按章最小上下文切片规程
1. **双目录零污染与范文词数统计**：`style-builder` 将语料登记、三态候选术语与四项实质自检回执写入 `work/02-style/process/`（内核硬锁禁止 `style-checker` 篡改，下游写手禁读），在 `work/02-style/output/` 输出纯净总纲、按章 `0—7` 标准 `sections/std-*.md`（同步统计核验范文 6 大章净散文词数区间写入标准包与 `venue-profile.json`，供给 Mode A 词数预算 P1/P2 层）与六位面短表 `sections/std-cross-check.md`，经六引擎 `style-lint` 与 `style-checker` 七维盲审签证（Mode A 与 Mode E Wave 0 自动探测挂载 `writing-standards/` 时秒级热复用）。
2. **Stage 2–4 & Mode E 按章精准投喂与三级词数预算（上下文瘦身 70%+）**：`outline-planner` 按 **P1（用户显式指定 / `writing-standards/`） > P2（参考范文统计区间） > P3（`journal` vs `conference` 双档默认）** 在 `section-task-cards.json` 锁定 6 大章 `chapter_word_budgets`、分片 `word_budget: { min_words, max_words }` 与 `style_section_paths[]`；`draft-writer-k` 与 `paper-reviser-k` 仅加载负责章节的 `sections/std-XX-*.md`；`draft-checker` 单分片与全稿合拢运行 `manuscript-lint --chapter-budgets auto --check-chapter-budgets` 执行三阶梯度门禁（超上限 `Error`、低于下限 `Warning`、低于下限超 25% `Error`）。

### 闭环 0C · Mode E `Wave 0 → Wave 4` 五波段双层范围锁、全章节比例包络、计划外修改必问门禁与中途原子扩权规程
1. **`Wave 0` 自动摸底立规矩**：总控运行 `revision-init` 锁定原稿 SHA-256 快照，自动探测挂载 `writing-standards/`、识别独立《补充材料》`companionTargets[]`、以 0 漂移线性净散文计数器提取原稿 6 大章 `sections` + 阅读序顶层正文章全表 `chapters[]` 词数与图宽画像 `work/09-revisions/baseline/baseline-profile.json`（附录与《补充材料》物理隔离不计入主稿词数；同步预提取 `manuscript-aux-labels.tex`），同时激活 `PreToolUse` Worker 模型锁与 `work/blackboard/author-decisions.json`（及 `work/00-intake/author-decisions.json`）四宿主非总控只读 TCB 锁。
2. **`Wave 1` 三处防撤稿全对账 + 5 类必问门禁拍板 + 锁《全稿统一词典》与双层合同**：
   - **全库新旧文献 1:1 核查 & 付费墙禁猜**：`lit-researcher` + `lit-checker` 废除旧文献免检特例，对存量旧文献 + 新增文献全量查真伪/全作者序/未撤稿/1:1 对应性并 `--preserve-keys` 保原 Key；综述表查机制/复杂度遇付费墙无全文必标 `UNVERIFIABLE` 上报 `Option-HITL #1`；若在未点名章节查出存量引文描述失实或已撤稿隐患，必上报 `critic-checker` 转冲突 ⑤ 请作者拍板（禁静默埋没）；
   - **对比基线代码算子核对**：`asset-organizer` + `asset-checker` 同步核对实验代码复现的对比基线算子与引文原文是否一致，工程简化或参数折算必记入账本并生成实验设置节透明披露条款；未点名章节既有表格数值/加粗或跨章符号硬伤同样必转冲突 ⑤ 上报；
   - **全章节词数包络预判、计划外同步审批与 TCB 封印双层锁**：`critic-checker` 产出 `work/08-reviews/consistency-lock.json`（6 大全局唯一映射）与 `v1.2`（兼容 `v1.1`）双层返修合同草案，对照 `baseline-profile.json` 预判审稿扩写是否突破 **`Abstract/Conclusion ±15%`** 或 **`Introduction` 及其余正文章节 `+25% / -25%`** 上限（冲突 ①），并核查 `syncAllowedFiles[]` 是否波及未点名章/《补充材料》或存在未点名原稿隐患（冲突 ⑤，严禁静默封印或私塞 `REQ`）；经总控 `ask_question` 写入只读 TCB `work/blackboard/author-decisions.json` 后，调用 `revision-init --contract work/09-revisions/revision-contract.json --consistency-lock work/08-reviews/consistency-lock.json [--require-plan-approval --author-decisions work/blackboard/author-decisions.json]`（缺批准报 `[PLAN_APPROVAL_MISSING]`）封印进只读 TCB 并窄化 `ownership.json`。
3. **`Wave 2` 主附同权精修 + 中途 `SCOPE_AMENDMENT` 原子扩权 + 全章节比例锁 + `main.aux` 真编号双格式回信总装**：`paper-reviser-2..P` 对主稿章节与《补充材料》`companionTargets[]` 同权执行去数据括号、单句零括号 `\caption`、表内零备注纯数拆列并守住各正文章 `+25% / -25%` 词数包络（途中遇必须触碰计划外文件或锚点外上下文时，落盘 `<role>-amend-XX.json` 并发 `@coordinator [escalate] SCOPE_AMENDMENT_NEEDED`，由总控问人后调 `revision-init --amend-contract` **在途 `working-copy/` 0 字节破坏**原子扩权并刷新 `ownership.json`）；`paper-reviser-1` 守住 `Abstract/Conclusion ±15%` 词数包络，按 `consistency-lock.json` 对齐跨章/跨附件术语、正斜体角标、正体算法名与连字符 `-`/`--`，并基于 `manuscript-aux-labels.tex` 真编号总装 **`work/09-revisions/response-letter/**`（`.tex` 工程，对 `origin: "author_approved_unplanned"` / `requiresReviewerResponse: false` 条目免伪造审稿人问答块）+ 同源 `work/09-revisions/reports/response-to-reviewers.md` 双格式**。
4. **`Wave 3` 三路严审 + 只读二审 `sim-critic` 核对 + 可选 `Option-HITL #2`**：`revision-checker`（双层 `revision-scope-audit` + 主附 `manuscript-lint` + `response-letter-lint` 禁句内 `...` / `RL-3b` / `RL-6e`，其中 `RL-12` 自动豁免 `author_approved_unplanned` 免假造回信块）∥ 物理盲读 `deai-checker`（主稿 + 《补充材料》）∥ **只读模拟二审 `sim-critic`（`#14E`，仅审本轮新增实验表与 `REQ` 修改论点，浓缩为“保持原样 vs 补 1–2 句点睛”建议）**；三路全绿解锁 Wave 4。
5. **`Wave 4` 生产排版、PDF 几何实测与防锁死可追溯交付**：`latex-typesetter` 关闭 `\inlinefloatsfalse` 草稿留白开关，满宽/对称对齐表格（禁用 `<6.2pt` 缩表；若遇未点名图表计划外结构变更同样走 `SCOPE_AMENDMENT_NEEDED` 上报），编译主稿+《补充材料》+纯蓝对比稿（刷新 `manuscript-aux-labels.tex`）+真号回信 PDF；`latex-checker` 跑 `log-audit --pdf ... --min-table-font-pt 6.2` 实测字号/`dx`/`dy`/`Type3=0` + 300 DPI 巡检，经 `stage-deliverable` 输出 `authorApprovalAudit`（`decisionId` + `prevContractSha256` 审计表）并防 Windows 阅读器锁死（`.latest.pdf`）无损导出。

### 闭环 A · Stage 2b 动笔前 200 行大纲预审（Shift-Left 拔高思路，偏离用户要求必问）
1. `outline-planner` 完成大纲四件套与 `work/05-outline/output/consistency-lock.json` 后，发 `OUTLINE_STATUS: READY_FOR_PREREVIEW` 唤醒预审组。
2. `sim-critic-1,2` 独立盲审大纲，落盘 `work/08-reviews/critics/prereview-critic-{1,2}.json` 并发 `@critic-checker CRITIC_STATUS: PREREVIEW_READY`。
3. `critic-checker` 落盘 40–100 行《写作前修改清单》`work/05-outline/audit/outline-prereview.md`（**凡建议偏离用户初始明确要求——如收窄/削减用户指定的核心贡献、将核心主表拆入《补充材料》、改变指定图表结构——必上报 `@coordinator` 走冲突 ⑤ Option-HITL 获批写入 `work/blackboard/author-decisions.json` 后方可执行**）：存在阻断硬伤发 `@outline-planner VERDICT: PREREVIEW_REVISE`（1 跳改完重报 `OUTLINE_STATUS: READY`）；零阻断硬伤发 `@coordinator VERDICT: PREREVIEW_PASS`，随后组 8 原地 `swarm_wait` 0-Token 待命供 Stage 3 热复用。

### 闭环 B · Stage 2d、Stage 4 & Mode E Wave 3 多路并行审查与 `deai-checker` 物理盲读防火墙
1. **多路同步送审**：Mode A `draft-writer-k` 完稿同时 `@draft-checker` 与 `@deai-checker`；Mode A Stage 4 `paper-reviser-k` 修完同时 `@revision-checker` 与 `@deai-checker`；Mode E Wave 2 `paper-reviser-1` 总装合拢后同时唤醒 `@revision-checker`、`@deai-checker` 与只读二审 `@sim-critic`。
2. **职责正交与盲读防火墙**：
   - `draft-checker` / `revision-checker` 负责白盒核数、核公式、核引文前后 2 句、冷读者 6 问、防偷懒假挖空与六位面闭环（Mode E 下 `revision-checker` 额外执行双层 `revision-scope-audit --consistency-lock`、主稿+《补充材料》`manuscript-lint --consistency-lock --baseline-profile --diff-only-against work/09-revisions/baseline/snapshot` 及 `review` 模式的 `response-letter-lint` `RL-1..RL-12` 终审，签发 `VERDICT: PASS | REVISE`）；
   - `deai-checker` **唯一针孔级额外只读放行**本项目已锁定的跨论文通用个人风格快照 **`work/00-intake/active-style-profile.md`**（及无路径越界的 `aps-runtime-cli.mjs style inject --cwd "<project-cwd>" --role deai-checker`，仅含 `prose` 与 `figure-table` 通用规则，零 `rebuttal`、零单篇剧透）；**严禁读取 `work/00-intake/active-style-profile.json`、`work/blackboard/{author-feedback.jsonl,retro-proposal.json,RETRO_CARD.md}`、`work/05-outline/**`、`work/08-reviews/**`、`work/02-style/process/**`、`frozen-metrics.json`、`conflicts-and-gaps.json`、`author-decisions.json`、搭档 `check.md`，以及 Mode E 外部审稿意见与 `work/09-revisions/{revision-contract.json,consistency-lock.json,hitl-revision-questions.json,baseline/**,response-letter/**,reports/**,trace/**}`**（物理+内核不变量 IV 双重硬隔离，严禁传 `--consistency-lock` / `--baseline-profile` / `--chapter-budgets` / `--author-decisions` / `--writing-standards` / `--check-chapter-budgets` / `--amend-contract` / `--require-plan-approval` 参数，任何角色严禁在看板把内部工单或审稿意见贴给 `deai-checker`！），自主加载同章 `std-XX-*.md`（或 `academic-prose-and-expression.md`）+ 激活个人风格块 + `manuscript-lint`（Mode E 附 `--diff-only-against work/09-revisions/baseline/snapshot`），同步盲审主稿与《补充材料》`working-copy/**/*.tex`（剿灭 `D1–D5` + `M1–M8`、正文审稿回应补丁腔与单调重复介词从句），输出 `deai-*.md`（`DEAI_VERDICT: PASS | REVISE`）。
3. **会签解锁铁律**：当且仅当搭档检查员 `VERDICT: PASS`、`deai-checker` `DEAI_VERDICT: PASS`（及 Mode E Wave 3 只读二审核对闭环）全部就位后，才解锁 `@latex-typesetter` 执行正式编译！

### 闭环 C · 蓝/橙双色受控 `\authorcheck{TBD: ...}`、四模式 `stage-deliverable` 可追溯净室隔离与 Windows `.latest.pdf` 防锁死
1. **双色诚实交互与真缺口 vs 偷懒假缺口**：Mode A（`hitl-wave1-questions.json` / `hitl-wave3-questions.json`）与 Mode E（`work/09-revisions/hitl-revision-questions.json` 及中途 `SCOPE_AMENDMENT_NEEDED` 工单）命中 5 类必问冲突时必先调用 `ask_question` 请作者拍板（写入只读 TCB `work/blackboard/author-decisions.json`）；无人值守或暂未反馈的真实缺口（基金号、邮箱、Manuscript ID、待补实验槽位）统一用深橙色鲁棒宏 `\authorcheck{TBD: 具体说明}`（`RGB(230,97,0)`，内置 `\ifAPSInAuthorCheck` 优先级锁确保嵌在 Mode E 纯蓝 `RGB(0,0,255)` 修改块内时橙色优先醒目跳出，禁裸写 `TODO/FIXME/PLACEHOLDER`）；源码或 CSV 明明有答案却偷懒挖空的一律 `VERDICT: REVISE` 打回，正式投稿前用 `--strict-submission` 强制清零。
2. **四模式净室导出与 Windows 阅读器防句柄锁死（全程防软链/Junction 写逃逸、模板 SHA-256 校验与 `authorApprovalAudit` 可追溯回执）**：
   - **模式 A（`--mode paper`）**：组装至 `deliverables/<locked_paper_folder_name>/` + `paper-delivery.md` + 七节 `terminology-glossary.md`；
   - **模式 B（`--mode pdf-markdown`）**：组装至 `deliverables/pdf-markdown/<pdfSlug>/` + `ocr-verification-summary.md`（剥离 `cache/**` 与 `audit/shards/**`）；
   - **模式 C（`--mode writing-standards`）**：组装至 `deliverables/writing-standards/`（**100% 物理剥离 `work/02-style/process/**` 与 `audit/**`**）；
   - **模式 E（`--mode paper-revision --revision-mode <normal|review> [--report-only]`）**：经 `revision-init`、双层 `revision-scope-audit`、`marked-manuscript`（`prepare | verify`）与 `response-letter-lint` 闭环后，组装至 `deliverables/<locked_revision_folder_name>/`（含洁净主稿 PDF + 源码、配套《补充材料》PDF、纯蓝对比稿 PDF、**回信双格式 `response-to-reviewers/*.tex`［含 `manuscript-aux-labels.tex`］+ `response-to-reviewers.pdf` + 同源 `response-to-reviewers.md`**，校验 `.cls/.sty/.bst` 与 `response-template.sty` SHA-256，剥离 `.xdv/.aux/.log/.bbl` 垃圾），外层落盘 `deliverables/revision-changelog.md` 与 `deliverables/revision-delivery.md`（当存在 `origin: "author_approved_unplanned"` 或 `amendmentHistory[]` 时自动输出 `authorApprovalAudit` 的 `decisionId` 与 `prevContractSha256` 追溯明细表）；
   - **Windows 阅读器句柄锁（`EBUSY / EPERM / EACCES`）无损容错**：若任意目标 `.pdf` 正被本地阅读器打开锁定，`stage-deliverable` 绝不抛错中断——全部源码 `.tex/.bib/.md` 100% 正常更新，被锁最新 PDF 自动写为同目录 `<stem>.latest.pdf`，登记入 `lockedFiles[]` 并在交付报告第 1 行置顶输出关闭阅读器后的一键覆盖命令（返回 `ok: true`）。

### 闭环 D · Step 0 启动查更/交接单续跑、开局智能迎宾盘点（`guide intake/init-folders`）、个人写作风格包锁定、`D1..D8` 静默诊断黑匣子、交稿后双轨复盘与全节点下一步导航卡规程（`v1.7.0`–`v1.9.0`）
0. **Step 0.0 最前置更新推荐与升级后 `0600` 交接单无缝接棒（`AC-180-14..22`）**：
   - 在模式 A–E 的 **Step 0 / Wave 0 最前端**（严格排在 `guide intake`、`init-workspace`、`revision-init`、`aps-runtime-cli.mjs run start`、派发任何子角色及模式 A/C/E 个人风格包选定之前）：若上下文含 `[accept-paper-swarm post-upgrade task handoff]`，`@coordinator` 禁止重复询问升级，立即调用 `read_file` 重新读取 `<plugin-root>/skills/accept-paper-swarm/SKILL.md` 最新文本并按交接单内的脱敏原始需求直接进入后续 Step 0；若上下文含 `[accept-paper-swarm update available]`，暂停初始化并先调用 `ask_question` 呈送首项带 `(Recommended)` 的 **A/B/C 三选一**（**A** 执行 `aps-runtime-cli.mjs update upgrade --cwd "<project-cwd>" --handoff-prompt "<用户原指令>" --json` 一键定向同步已装宿主并保存 15 分钟工作区外 `0600` 脱敏交接单自动续跑；**B** 本次按当前版本直接开写且同会话不重复提醒；**C** 执行 `aps-runtime-cli.mjs update snooze --commit "<remoteCommitSha>" --json` 忽略该提交后直接开写）。非总控 Worker 调用 `update upgrade|snooze|handoff-consume`（及盲读 `deai-checker` 调用任意 `update` 子命令）被内核与 Shell 守卫双层物理阻断（`FORBIDDEN_WORKER_SELF_UPDATE_ACTION`）。
0b. **Step 0.1 开局智能迎宾与 `< 50 ms` 纯本地只读素材盘点 + 安全空文件夹骨架生成（`AC-190-05..15`）**：
   - 紧随 Step 0.0 之后、先于 `init-workspace` / `revision-init` / `style select` / `run start`，`@coordinator` 运行 `aps-runtime-cli.mjs guide intake --cwd "<project-cwd>" [--mode <A-E|auto>] --json`（`< 50 ms`，0 网络、0 子进程、0 写盘；9 大论文素材槽位自动排除 `inputs/README-素材摆放指南.md` 防假阳性；`OPENALEX_API_KEY` / `Firecrawl` / 本机 TeX 编译器探测仅输出纯布尔 `true/false` + 免费礼貌池与 Overleaf 兜底定心丸，0 密钥字符外泄）：
   - **老手直通（`READY_DIRECT` 或指令已指明有效自定义路径）**：仅输出 `<= 2` 行确认，0 弹窗直通 `init-workspace` / `revision-init`；
   - **新手迎宾（`NEEDS_ONBOARDING`：空目录、缺核心素材或模糊咨询）**：展示大白话盘点清单后调用 `ask_question` 呈送首项带 `(Recommended)` 的 **A/B/C 三选一**（**A** 调 `aps-runtime-cli.mjs guide init-folders --cwd "<project-cwd>" [--mode <A-E>]` 逐级防软链/Junction/ADS 并以 `'wx'` 排他生成 `inputs/README-素材摆放指南.md`，对一切已存文件 100% 零覆盖零删除，贴节点 ① `guide next --stage intake` 卡片收尾等待放文件；**B** 无范文或无官方模板时按领域通用顶会基线与标准 LaTeX 骨架直通 `init-workspace` 开写；**C** 0 写盘贴节点 ① 自定义路径启动卡片等待用户）。非总控 Worker 调用 `guide init-folders` 以及盲读 `deai-checker` 调用任何 `guide` 子命令均被 CLI 与 `shell-guard.mjs` 双层物理阻断（`FORBIDDEN_WORKER_GUIDE_ACTION`）。
1. **动笔前 3 态个人风格选定与双端同尺把关（`AC-170-08..11`）**：
   - **模式 A / E / C** 开局（非 Antigravity 宿主须在 `aps-runtime-cli.mjs run start` 之前）由 `@coordinator` 执行 `aps-runtime-cli.mjs style list --cwd "<project-cwd>" --json` → 启动已点名直通 / 存有 `>= 1` 套风格包调 `ask_question` 弹带 `(Recommended)` 默认项的单选卡 / `0` 套风格包免打扰直通，通过 `style select (--id <id> | --none) --cwd "<project-cwd>" --mode <A|C|E>` 冻结单篇快照至只读 TCB `work/00-intake/active-style-profile.{json,md}`（**模式 B / D** 免选直通不弹窗）；
   - 向 `STYLE_SCOPE_ROLE_MATRIX` 的 12 个写稿与审核角色派单时，总控用 `aps-runtime-cli.mjs style inject --cwd "<project-cwd>" --role <role>` 渲染同尺规则块注入 `<STYLE_BLOCK>`（写手执行，审核员与针孔只读 `active-style-profile.md` 的盲读 `deai-checker` 拿同一把尺子判 `REVISE`；与出厂学术诚信和内核安全底线冲突时以底线为准）。
2. **途中偏好记账与 `D1..D8` 静默架构黑匣子（`AC-170-14..17`）**：
   - 写稿/改稿途中凡人类作者提出文风偏好或忌讳，仅 `@coordinator` 可调用 `aps-runtime-cli.mjs retro feedback --cwd "<project-cwd>" --text "<原话摘要>"` 记入只读 TCB `work/blackboard/author-feedback.jsonl`；
   - 运行期黑匣子平时 0 输出 `< 1 ms` 静默隐身（常规第 1 次门禁打回不出报告；同规则连续 `>= 2` 次打回 `GATE_RETRY_FRICTION`、越权回滚、钩子异常或任何角色在看板消息内嵌 `[swarm-bug: <脱敏故障简述>]` 主动吹哨时，经三道脱敏擦除个人路径/密钥、参数正文值与未发表论文标题原句后双写 `.accept-paper-swarm/diagnostics/SWARM_BUG_REPORT.md` 与 `~/.accept-paper-swarm/diagnostics/latest.md`）。
3. **交稿后双轨复盘与防越权 / 防同回合自批双硬锁（`AC-170-19..23`）**：
   - `stage-deliverable` 封箱完成后（**`deliverables/` 投稿包 100% 物理排除任何复盘卡、风格配置与诊断报告**），模式 A / E 默认运行（模式 B / C / D 仅在有未读 `D1..D8` 异常或 `--with-retro` 时运行）`aps-runtime-cli.mjs retro harvest --cwd "<project-cwd>" --mode <A-E>`：五源真实盘点（`author-feedback.jsonl`、`author-decisions.json`、多轮 `REVISE`/`D3` 摩擦、`SCOPE_AMENDMENT` 扩权工单、`D1..D8` 故障单；如需语义合并多条自由反馈，可唤醒待命 `@critic-checker` 输出只读草案至 `work/08-reviews/audit/retro-draft.json`），产出 `<= 45` 行大白话半页 `work/blackboard/RETRO_CARD.md`，并将下半轨架构优化项按跨论文频次归并入 `~/.accept-paper-swarm/diagnostics/optimization-backlog.md`；
   - 上半轨风格进化受五道防臃肿硬锁（`0` 条起步、`<= 90` 字单句禁换行、同话题强制原地 `UPDATE` 拒叠罗汉、`DELETE`/已转代码门禁瘦身提示、`<= 15` 条封顶 + `snapshots/<id>/gen-XXX.style.json` 1 秒 `style rollback`）与双治理锁保护：非总控 Worker 调用写类 `style`/`retro` 动作立报 `FORBIDDEN_WORKER_RETRO_ACTION`；默认 `manual` 模式下 `@coordinator` 执行 `retro propose` 后若为 `0` 变动（`NOOP_CLEAN`）免弹窗完结，若有变动（`PENDING_YIELD`）**必须先调用 `ask_question` 呈送 `(Recommended) A` 更新当前风格 / `B` 另存派生新风格 / `C` 仅本篇生效**（同回合未让出回合直接自批立报 `SELF_APPROVAL_SAME_TURN_BLOCKED`），获作者拍板写入 TCB `work/blackboard/author-decisions.json` 后方可执行 `retro apply --proposal-id <id> --choice <A|B|C> --decision-id <DEC-ID>`。
4. **每次非提问对话回合结束挂载 `<= 6` 行「👉 下一步推荐」导航卡（`guide next` · `AC-190-16..24`）**：
   - 在全部 **7 类非提问对话结束节点**（节点 ① `--stage intake` 建完空骨架或待放文件；节点 ② `--stage in-progress` 后台推进汇报或 `retro feedback` 记偏好收尾；节点 ③ `--stage completed --mode B` 转 C/A；节点 ④ `--stage completed --mode C` 热启动 A；节点 ⑤ `--stage completed --mode A` 清 `\authorcheck` + Overleaf/本地手改引文跑模式 D 防改坏提醒 + 收意见跑模式 E；节点 ⑥ `--stage completed --mode D --bib-issues <N>` 动态分流模式 E `normal` 限域修句 vs 全绿投稿；节点 ⑦ `--stage completed --mode E` 清 `\authorcheck` + 跑模式 D 复检 + 二审 Round 2 续跑模式 E），`@coordinator` 调用 `aps-runtime-cli.mjs guide next --cwd "<project-cwd>" --stage <stage> [--mode <A-E>] [--pending-checks <N>] [--bib-issues <N>]` 将输出的 `<= 6` 行、零驼峰黑话、当前宿主精确唤醒前缀卡片附于回复最末尾（同回合已调用 `ask_question` 时免贴抑制，`deliverables/` 全程 0 引导杂物混入）。

---

## 四、五大跨角色协作场景细则

### 场景 1 · 全库文献 1:1 核查、写中/修中补引、综述表付费墙禁猜与新术语查重（`MISSING_CITATION` & Tier-2 `[query]`）
1. **写中补引与全库保 Key（`[CITE_NEEDED]`）**：`draft-writer-k` / `paper-reviser-k` 留 `PENDING_CITE_<主题>` 占位（终稿前清零），落盘工单并发 `@lit-researcher [CITE_NEEDED]` → `lit-researcher` 核定发表版全署名与未撤稿状态、写卡片、跑 `bib-canonicalize --in-place`（Mode D/E 固定加 `--preserve-keys --preserve-order --style infer` 配 `bib-audit --key-policy preserve`，且**对存量旧文献与新增文献一视同仁全库核查**）交 `@lit-checker` → `lit-checker` 签证升版后 `@请求方` 返回正式 Key。
2. **大纲预设证伪**：真实文献推翻大纲预设时，`lit-researcher` 发 `LIT_STATUS: INSUFFICIENT_EVIDENCE` 并建第 2 跳子工单 `@outline-planner` 收窄主张。
3. **综述表 Tier 2 全文求证与付费墙禁猜铁律（`[query]`）**：凡综述/对比表涉及他人方法机制、复杂度阶 `$O(\cdot)$`、评估预算，或正文含 `hasQuote`/`hasNumber`，必发 `@lit-researcher [query]` 走 Tier 2 全文瀑布流拿到原文或伪代码实据；**遇闭源付费墙无全文时严禁凭记忆瞎猜填表，必须标 `UNVERIFIABLE` 上报 Wave 1 Option-HITL 交作者拍板**。拟自创模块英文名时同样先发 `[query]` 查重。

### 场景 2 · 源码细节核实、对比基线算子对账与存量代码/CSV 反向挖潜（`CODE_DATA_VERIFY`）
1. **单点核实与对比基线代码对账（`[query]`）**：发 `@asset-organizer [query]` 查具体源码行或复现的对比算法（Baselines）算子与停止准则，1 跳附 `文件:行号` 回复；若基线代码相对引文原文存在工程简化或预算折算，如实生成透明披露说明织入实验设置节。
2. **存量反向挖潜升版（`[ticket]`）**：`critic-checker` 落盘工单发 `@asset-organizer [ticket]` → 从现有 `src/` 与多随机种子 CSV/日志提取方差、分桶、延迟显存统计量升版 `frozen-metrics.json` → `@asset-checker` 逐数反查签发 `VERDICT: PASS` → 回调 `critic-checker` 转化为有据 `MUST_FIX`。

### 场景 3 · LaTeX 超页或超宽表优雅降级（`LATEX_OVERFLOW` · 严禁 `< 6.2 pt` 暴力缩表）
1. `latex-typesetter` 先在本组内执行合规微调（表题左对齐模板用满宽 `tabularx{\textwidth}` / `tabular*{\textwidth}`、微超几 pt 用 `adjustbox{max width=\linewidth}`，**渲染字号硬底线 `>= 6.2 pt`**；严禁手改 `.cls/.sty` 页边距、禁用负 `\vspace`、严禁用 `\resizebox` 把宽表强压成 `< 6.2 pt` 蚊子字）。
2. 若在 `>= 6.2 pt` 底线下仍超栏宽或超页，落盘 `work/blackboard/tickets/latex-overflow-XX.json`：超页找 `@outline-planner [ticket]` 商议主附拆表；宽表删哪列或综述表精选哪几行代表算法升级为 **Option-HITL（冲突 ③）** 发 `@coordinator [escalate] NEEDS_INPUT` 请作者勾选拍板。

### 场景 4 · 模拟审稿事实争议消解、三分流与 Mode E Wave 3 只读二审核对（`CRITIC_FACT_DISPUTE`）
1. **Mode A Stage 3**：`critic-checker` 向 `@asset-organizer` 与 `@lit-researcher` 发 `[query]` 求证事实；审稿员漏读原文造成误判 → `VERDICT: REVISE` 打回对应 `sim-critic-k`；与主要结论无关的补实验要求（成本高不是过滤理由） → 写入 `filtered-unrealistic.json`（若因正文夸大诱发则转为自然收窄范围的 `MUST_FIX`）。
2. **Mode E Wave 3 只读二审核对（`#14E`）**：只读 `sim-critic` 仅针对**本轮新补实验表与 `REQ` 修改区间**核对结果与论述是否一致；若意见涉及未改动的旧章节，`critic-checker` 自动丢弃至 `observedButNotApplied[]`（防球门移动）；若确属新数据逻辑防御缺口，浓缩为“保持原样 vs 补 1–2 句话点睛”交 **Option-HITL #2（冲突 ④）** 由作者定夺。

### 场景 5 · 5 类必问门禁前置 Option-HITL 与执行中途 `SCOPE_AMENDMENT` 原子扩权（`AUTHOR_ESCALATION` & `SCOPE_AMENDMENT` · HITL #1、HITL #2 & Mode E Option-HITL）
1. **五大必问门禁触发条件**：① **写作规范/全章节词数包络（Mode A 六大章三级预算；Mode E 首尾章 `±15%`、其余正文章 `+25% / -25%`）与审稿扩写要求或素材体量冲突**（或多审稿人意见矛盾）；② 付费墙文献细节不可达（`UNVERIFIABLE`）或代码实现与论文数据/引文算子有出入；③ 超宽表删列或综述表精选代表算法版式取舍；④ Wave 3 模拟二审新增实验表说明不足时是否补 1–2 句；⑤ **一切计划外修改必问门禁**——含 **⑤-a 跨未点名章/《补充材料》的 `consistency-lock` / `syncAllowedFiles[]` 一致性同步**（必呈送 A `(Recommended)` 批准跨受影响章与《补充材料》统一并绑定 `consistencySyncDecisionId` / B 仅在点名锚点内应用，未点名章与《补充材料》0 字节改动 / C 仅统一核心符号或主方法名）、**⑤-b 未点名章节查出原稿隐患**（严禁静默丢进 `observedButNotApplied[]` 或私塞 `REQ` 擅改，必呈送 A `(Recommended)` 以 `origin: "author_approved_unplanned"`、`approvalDecisionId` 与 `requiresReviewerResponse: false` 纳入合同修复 / B 原文 0 字节改动仅记 `observedButNotApplied[]` 与报告）、以及 **⑤-c Mode A Stage 2b/3/4 偏离用户明确要求或已锁定大纲**（收窄核心贡献、主稿核心表/正文章移入《补充材料》、改动指定图表结构）。
2. **字数上限冲突标准 A/B/C 选择题范式**：当某章预计突破 `maxWords` 时严禁硬闯 `M9` `Error` 门禁或偷删必答论证，必呈送：**A `(Recommended)`** 精炼本章正文并将详表/完整证明/次要消融拆入《Supplementary Material / Appendix》守住 `maxWords`；**B** 在 `revision-contract.json`（`allowSectionWordExpansion` / `chapterWordOverrides`）或 `section-task-cards.json` 专项放宽至有界新上限；**C** 定向压缩同章次要铺垫或跨节重复实验设置描述（配 `consistency-lock.json` 回指）腾出词数额度。
3. **开改前汇总官与 A/B/C 选择题格式**：开改前由 Mode A 开局 `asset-checker`（`work/blackboard/hitl-wave1-questions.json`，HITL #1）、Mode A 大纲/审后 `critic-checker`（`work/blackboard/hitl-wave3-questions.json`，HITL #2）以及 Mode E Wave 1 / Wave 3 `critic-checker`（`work/09-revisions/hitl-revision-questions.json`）统一汇总。每题 `options[0]` 必须以 `(Recommended)` 开头并给出清晰 A/B/C 选择与实证理由：

```json
{
  "gate": "HITL_WAVE_1",
  "generated_by": "asset-checker",
  "questions": [
    {
      "id": "W1-Q1",
      "question": "Code src/loss.py:87 uses temperature tau=0.07, while inputs/notes/method.md says tau=0.5. Which matches your intended paper specification?",
      "is_multi_select": false,
      "options": [
        "(Recommended) Use tau=0.07 from src/loss.py:87 (matches the code that produced results/main_table.csv)",
        "Use tau=0.5 from notes and mark results/main_table.csv discrepancy for manual check",
        "Report both settings and add an explicit protocol clarification note in the experimental setup"
      ]
    }
  ]
}
```

4. **只读 TCB 决策账本与执行中途 `SCOPE_AMENDMENT` 原子扩权闭环**：汇总官发 `@coordinator [escalate] NEEDS_INPUT`（或执行角色 `paper-reviser-1..P`、`draft-writer-1..S`、`latex-typesetter` 在写稿/改稿/排版中途遇计划外修改需求落盘 `work/blackboard/tickets/<role>-amend-XX.json`［`scenario: "SCOPE_AMENDMENT"`］并发 `@coordinator [escalate] SCOPE_AMENDMENT_NEEDED`）后待命；总控**在动手改稿或扩权前**调用 `ask_question` 问完，将批准记录（`decisions[]: [{ decisionId, category, status: "approved", selectedOption, summary }]` 或键值表）写入四宿主非总控只读 TCB `work/blackboard/author-decisions.json`（物理阻断任何 Worker 伪造审批或自调 `revision-init`）。若为 Mode E 中途扩权且作者批准，总控运行 `revision-init --amend-contract work/blackboard/tickets/<role>-amend-XX.json --author-decisions work/blackboard/author-decisions.json --decision-id <DEC-ID>`（缺批准报 `[AMENDMENT_MISSING_AUTHOR_APPROVAL]` exit `1`；验证通过则在**在途 `working-copy/` 0 字节丢失**前提下原子追加/扩充 `REQ`、记录 `amendmentHistory[]` 前后合同 SHA-256 链并刷新 `.accept-paper-swarm/ownership.json`），随后定向唤醒受影响角色落实。

---

## 五、休眠前排空看板（Drain-Before-Park）、版本签证与 3-Strike

1. **Drain-Before-Park**：所有角色（尤其是扇入检查员与分片检查员）每次调用 `swarm_wait` 前，必须先 `read_board(since: <last_read_seq>)` 排空新消息，全部处理完后再 `swarm_wait(since: <actual_max_read_seq>)`。
2. **版本签证与收敛账本**：`work/blackboard/state.json.artifact_versions` 首轮 `PASS` 记 `"1.0"`，增量签证 `+0.1`（保持原 10 个顶层版本键不变）；`progress-ledger.jsonl` 连续 2 轮 `open_must_fix` 未下降或累计停滞 3 次即熔断上报，`OPTIONAL` 项永不触发打回。
3. **3-Strike 熔断**：同一文件/分片在生产者与任一检查员之间最多打回 **3 轮**；第 3 轮仍未达标不再发第 4 次打回，由检查员发 `@coordinator [escalate]` 附双方证据由总控裁决。
