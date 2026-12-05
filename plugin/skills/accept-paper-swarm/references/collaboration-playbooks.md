# `accept-paper-swarm` 跨角色协作、分片盲核合龙与双岗把关规程（Collaboration Playbooks · v1.4.0）

全部 **18 个专职角色**在各自启用模式下完成首轮交付后均**常驻待命**（`swarm_wait` 中消耗 0 Token，保留完整已读上下文）。写中、排中、审中、修中遇到跨组依赖时，按本规程点对点会诊，**不越权改他人文件，不打扰作者，日常禁用 `@all`**。

---

## 一、两种基础会诊模式

| 模式 | 适用时机 | 标准流转路径 | 看板标记 |
| :--- | :--- | :--- | :--- |
| **`QUERY_ONLY`（只读求证）** | 只核实事实、不改冻结清单：查源码某行逻辑（如 `stop_gradient`）、查某超参或运行硬件、查文献 Tier 2 全文页/节/表摘录（`hasQuote` / `hasNumber`）、查**自创模块英文名是否与既有文献撞车/换皮**、调阅范文 300 DPI 原页版式。 | 发起方 `@目标角色 [query] <一句话问题> + 路径`；目标角色查实后 1 跳 `@发起方 [query-reply]` 附精确证据锚点（`文件:行号`、`cards/<key>.json` 或全文位置；闭源不可核如实回 `UNVERIFIABLE`）。 | `[query]` / `[query-reply]` |
| **`ARTIFACT_UPDATE`（增量升版）** | 需往冻结真值源写新内容：往 `references.bib` 补文献、往 `frozen-metrics.json` 反向挖潜补提方差/分桶/开销指标、调整大纲正附结构、更新写作标准或三态术语表。 | 发起方**先落盘工单**再 `@目标角色 [ticket]`（缺文献用 `[CITE_NEEDED]`）→ 该文件唯一主人修改 → **交本组搭档 `*-checker` 复核签证**，将 `state.json.artifact_versions` 从 `1.k` 升至 `1.(k+1)` → **由检查员 `@发起方`** 回调新 ID / 新 Key。签证前严禁提前引用。 | `[ticket]` / `[CITE_NEEDED]` |

> `Stop` 门禁放行规则：含 `[query]` / `[query-reply]` 的回合免检交付文件；含 `[ticket]` / `[CITE_NEEDED]` 的回合强制校验 `work/blackboard/tickets/` 下已落盘对应工单 JSON，口头发单不落盘会被门禁拦截。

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

- `scenario` 枚举：`MISSING_CITATION` | `CODE_DATA_VERIFY` | `LATEX_OVERFLOW` | `CRITIC_FACT_DISPUTE` | `AUTHOR_ESCALATION`。
- `mode` 枚举：`QUERY_ONLY` | `ARTIFACT_UPDATE`；`status` 枚举：`OPEN` → `IN_PROGRESS` → `RESOLVED` / `ESCALATED`。
- **`hop_ttl <= 2` 硬上限**：初始 `hop_ttl: 2, hops_used: 1`。若目标角色确需转交第三方（如 `lit-researcher` 发现大纲预设被反例证伪需 `@outline-planner` 收窄主张），新建自身前缀子工单置 `hops_used = 2`。任何会使 `hops_used > hop_ttl` 的第 3 跳或两轮未决争议，立即置 `ESCALATED` 并发 `@coordinator [escalate]`。

---

## 三、`v1.4.0` 五大核心质控协同闭环（覆盖 Mode A–E）

### 闭环 0A · Group 1 每 `<=10` 页专属 `pdf-checker-1..V` 300 DPI 真源盲核、脏页指纹锁与合龙规程
1. **确定性切分防注意力发散**：总控 Step 0 运行 `pdf-probe`，生成每片严格 `<=10` 页且零跨 PDF 混装的 `checkerTasks[]` 并拉起 `pdf-checker-1..V`；`pdf-reader-k` 跑通 `pdf-md-lint --split-chapters-out` 后一次性 `@` 归属本篇的全部检查员分片。
2. **独立 300 DPI 真源 + 跨片 5 行衔接锚点**：每个 `pdf-checker-v` 先跑 `pdf-md-lint` 锁死每页 SHA-256 指纹基线（首轮不提前短路），再调 `pdf-render-pages --dpi 300 --pages <shard> --md ...` 仅渲染本片 `<=10` 张 `page_NNN.png` 至自身 `scratch/`，结合 `prevBoundaryContext / nextBoundaryContext` 上下 5 行衔接文本逐页核查零漏段、零串栏、**语言零翻译**、全公式角标与全量表格数值。
3. **局部外科手术返修 + 秒级脏页复核 + 100% 覆盖率合龙**：
   - 分片有错时，该 `pdf-checker-v` 在 `work/01-exemplars/audit/shards/paper-XX-pAAA-BBB-check.md` 写出精确行号 + 300 DPI `Expected` 标准答案 + 锁定通过页，点对点发 `@pdf-reader-k VERDICT: REVISE`（其余检查员分片 0 Token 安睡）；`pdf-reader-k` 只用 `edit_file` 修脏页行段，复核时 `pdf-checker-v` 用 `--baseline --allowed-dirty-pages` 校验锁定页未动后**仅重看脏页 PNG** 秒级签发 `VERDICT: PASS`。
   - 任一分片签出 `VERDICT: PASS` 后必跑 `pdf-md-lint --check-audit-coverage work/01-exemplars/audit/shards`：当该篇全部分片 100% 覆盖且全 `PASS` 时，自动归并生成整篇 `work/01-exemplars/audit/paper-XX-check.md`，立即流式 `@style-builder`（模式 A/C）或 `@coordinator`（模式 B）！

### 闭环 0B · Group 2 `process/` vs `output/` 双区隔离与下游按章最小上下文切片规程
1. **双目录零污染**：`style-builder`（重型语料可拉起 `style-builder-1..C` 并行写章节并在合拢后 `kill`）将语料登记、三态候选术语与四项实质自检回执写入 `work/02-style/process/`（内核硬锁禁止 `style-checker` 篡改，下游写手禁读），在 `work/02-style/output/` 输出纯净总纲、按章 `0—7` 标准 `sections/std-*.md`（第 4 栏 `[SLOT]` 骨架绑成立条件与 `<=35` 词带坐标短例证分列）与六位面短表 `sections/std-cross-check.md`，经六引擎 `style-lint` 与 `style-checker` 七维盲审签证（若已提供 `inputs/writing-standards/` 则秒级热校准）。
2. **Stage 2–4 按章精准投喂（上下文瘦身 70%+）**：`outline-planner` 读 `std-cross-check.md` 与各章栏目 0–2，在每张任务卡绑定 `style_section_paths[]`；`draft-writer-k` 与 `paper-reviser-k` 仅加载负责章节的 `sections/std-XX-*.md`；`draft-checker` 与 `revision-checker` 单章核栏目 0/6/7、全稿核 `std-cross-check.md` 六位面闭环。

### 闭环 A · Stage 2b 动笔前 200 行大纲预审（Shift-Left 拔高思路，防多路初稿返工）
1. `outline-planner` 完成大纲四件套后，发 `OUTLINE_STATUS: READY_FOR_PREREVIEW` 唤醒预审组。
2. `sim-critic-1,2` 独立盲审大纲，落盘 `work/08-reviews/critics/prereview-critic-{1,2}.json` 并发 `@critic-checker CRITIC_STATUS: PREREVIEW_READY`。
3. `critic-checker` 落盘 40–100 行《写作前修改清单》`work/05-outline/audit/outline-prereview.md`：存在阻断硬伤发 `@outline-planner VERDICT: PREREVIEW_REVISE`（1 跳改完重报 `OUTLINE_STATUS: READY`）；零阻断硬伤发 `@coordinator VERDICT: PREREVIEW_PASS`，随后组 8 原地 `swarm_wait` 0-Token 待命供 Stage 3 热复用。

### 闭环 B · Stage 2d、Stage 4 & Mode E 双岗并行审查与 `deai-checker` 盲读正面语感会签
1. **双路同步送审**：`draft-writer-k` 完稿同时 `@draft-checker` 与 `@deai-checker`；`paper-reviser-k`（Mode A Stage 4 或 Mode E Wave 2 `paper-reviser-1` 总装合拢）修完同时 `@revision-checker` 与 `@deai-checker`。
2. **职责正交与盲读防火墙**：
   - `draft-checker` / `revision-checker` 负责白盒核数、核公式、核引文前后 2 句、冷读者 6 问、防偷懒假挖空与六位面闭环（Mode E 下 `revision-checker` 额外执行 `revision-scope-audit`、`manuscript-lint --diff-only-against work/09-revisions/baseline/snapshot` 及 `review` 模式的 `response-letter-lint` `RL-1..RL-12` 终审，签发 `VERDICT: PASS | REVISE`）；
   - `deai-checker` **严禁读取 `work/05-outline/**`、`work/08-reviews/**`、`work/02-style/process/**`、`frozen-metrics.json`、`conflicts-and-gaps.json`、搭档 `check.md`，以及 Mode E 外部审稿人/编辑/导师原始意见源与 `work/09-revisions/{revision-contract.json,hitl-revision-questions.json,baseline/**,response-letter/**,reports/**,trace/**}`**（物理+内核不变量 IV 双重硬隔离，任何角色严禁在看板把内部工单或审稿意见贴给 `deai-checker`！），根据待审 `.tex` 章节名（Stage 2d `work/06-drafts/sections/*.tex`、Stage 4 `work/09-revisions/sections/*.tex` 或 Mode E `work/09-revisions/working-copy/**/*.tex`）自主加载同章 `work/02-style/output/sections/std-XX-*.md`（栏目 3/4/5/7 人类顶会语感标尺；Mode E 未运行 `02-style` 时挂载 `academic-prose-and-expression.md`）+ `manuscript-lint`（Mode E 附 `--diff-only-against work/09-revisions/baseline/snapshot`，剿灭 `D1–D5` + `M1–M7` 与正文审稿回应补丁腔），输出 `deai-*.md`（`DEAI_VERDICT: PASS | REVISE`）。
3. **双签解锁铁律**：当且仅当搭档检查员 `VERDICT: PASS` 与 `deai-checker` `DEAI_VERDICT: PASS` 全稿双双就位后，才解锁 `@latex-typesetter` 执行 Pass A / Pass B 或 Mode E 双轨/三 PDF 编译！

### 闭环 C · 蓝/橙双色受控 `\authorcheck{TBD: ...}` 与四模式 `stage-deliverable`（`paper | pdf-markdown | writing-standards | paper-revision`）净室隔离
1. **双色诚实交互与真缺口 vs 偷懒假缺口**：Mode A（`hitl-wave1-questions.json` / `hitl-wave3-questions.json`）与 Mode E（`work/09-revisions/hitl-revision-questions.json`）优先调用 `ask_question` 请作者拍板；无人值守或暂未反馈的真实缺口（基金号、邮箱、Manuscript ID、待补实验槽位）统一用深橙色鲁棒宏 `\authorcheck{TBD: 具体说明}`（`RGB(230,97,0)`，内置 `\ifAPSInAuthorCheck` 优先级锁确保嵌在 Mode E 纯蓝 `RGB(0,0,255)` 修改块内时橙色优先醒目跳出，禁裸写 `TODO/FIXME/PLACEHOLDER`）；`draft-checker` / `revision-checker` 逐条反查 `pendingAuthorChecks[]`，源码或 CSV 明明有答案却偷懒挖空的一律 `VERDICT: REVISE` 打回，正式投稿前用 `--strict-submission` 强制清零。
2. **四模式净室导出（全程防软链/Junction 写逃逸与模板 SHA-256 校验）**：
   - **模式 A（`--mode paper`）**：组装至 `deliverables/<locked_paper_folder_name>/`（附 `.cls/.sty/.bst` SHA-256 回执，剥离 `.aux/.log/.out/.bbl/.blg/.synctex.gz`）+ `paper-delivery.md` + 七节 `terminology-glossary.md`；
   - **模式 B（`--mode pdf-markdown`）**：由总控组装至 `deliverables/pdf-markdown/<pdfSlug>/` + `ocr-verification-summary.md`（剥离 `cache/**` 与 `audit/shards/**`）；
   - **模式 C（`--mode writing-standards`）**：由总控组装至 `deliverables/writing-standards/`（默认附带 `exemplars-md/`，传 `--no-exemplars-md` 可省，**100% 物理剥离 `work/02-style/process/**` 与 `audit/**`**）；
   - **模式 E（`--mode paper-revision --revision-mode <normal|review> [--report-only]`）**：经 `revision-init`（原字节保 `CRLF/LF` 克隆、三级回信模板装载与二分图无交集分片锁）、`revision-scope-audit`（原稿 0 触碰、未授权文件 SHA-256 守恒与锚点范围锁）、`marked-manuscript`（`prepare | verify` 独立标蓝对比稿 `RGB(0,0,255)` + 剥蓝 100% `tokenIdentical` 恒等核验）与 `response-letter-lint`（`RL-1..RL-12` 审稿回信静态门禁）闭环后，组装至 `deliverables/<locked_revision_folder_name>/`（覆盖导师 `normal` 洁净修稿与审稿人 `review` 洁净稿 + 标蓝对比稿 + XeLaTeX `response-to-reviewers.pdf` 双轨，校验 `.cls/.sty/.bst` 与 `response-template.sty` SHA-256，剥离 `.xdv/.aux/.log/.bbl/.synctex.gz` 编译垃圾），并在外层落盘 `deliverables/revision-changelog.md` 与论文+回信双端橙色 `\authorcheck` 行号汇总索引 `deliverables/revision-delivery.md`（分列 `manuscriptAuthorChecks` 与 `responseAuthorChecks`）。

---

## 四、五大跨角色协作场景细则

### 场景 1 · 写中/修中缺文献、新术语查重与引文全文核实（`MISSING_CITATION` & Tier-2 `[query]`）
1. **写中补引（`[CITE_NEEDED]`）**：`draft-writer-k` / `paper-reviser-k` 留 `PENDING_CITE_<主题>` 占位（终稿前清零），落盘工单并发 `@lit-researcher [CITE_NEEDED]` → `lit-researcher` 核定发表版全署名与未撤稿状态、写卡片、跑 `bib-canonicalize --in-place`（Mode D/E 返修保既有 `cite_key` 时固定加 `--preserve-keys --preserve-order --style infer` 配 `bib-audit --key-policy preserve`）交 `@lit-checker` → `lit-checker` 签证升版后 `@请求方` 返回正式 Key。
2. **大纲预设证伪**：真实文献推翻大纲预设时，`lit-researcher` 发 `LIT_STATUS: INSUFFICIENT_EVIDENCE` 并建第 2 跳子工单 `@outline-planner` 收窄主张。
3. **Tier 2 全文求证与新词查重（`[query]`）**：遇 `hasQuote`、`hasNumber` 或摘要不足判定时发 `@lit-researcher [query]` 走 Tier 2 全文瀑布流核实（无全文回 `UNVERIFIABLE`）；拟自创模块英文名时发 `@lit-researcher [query]` 查重。

### 场景 2 · 源码细节核实与 Stage 3 存量代码/CSV 反向挖潜（`CODE_DATA_VERIFY`）
1. **单点核实（`[query]`）**：发 `@asset-organizer [query]` 查具体源码行，1 跳附 `文件:行号` 回复。
2. **存量反向挖潜升版（`[ticket]`）**：Stage 3 `critic-checker` 落盘工单发 `@asset-organizer [ticket]` → 从现有 `src/` 与多随机种子 CSV/日志提取方差、分桶、延迟显存统计量升版 `frozen-metrics.json` → `@asset-checker` 逐数反查签发 `VERDICT: PASS` → 回调 `critic-checker` 转化为有据 `MUST_FIX`。

### 场景 3 · LaTeX 超页或超宽表五级优雅降级（`LATEX_OVERFLOW`）
1. `latex-typesetter` 先在本组内执行合规微调（`adjustbox{max width=\linewidth}`，禁改 `.cls/.sty` 页边距、禁用负 `\vspace`、禁非等比 `resizebox`）。
2. 仍超页时落盘 `work/blackboard/tickets/latex-overflow-XX.json`，发 `@outline-planner [ticket]` 与对应写手/修稿员 → `outline-planner` 拍板移次要证明/详表入附录（`OUTLINE_STATUS: UPDATED`）→ 无损拆分并经双岗检查员复验后重编译。两轮仍超 `0.3+` 页则 `@coordinator [escalate]`。

### 场景 4 · 模拟审稿事实争议消解与三分流过滤（`CRITIC_FACT_DISPUTE`）
1. `critic-checker` 先向 `@asset-organizer` 与 `@lit-researcher` 发 `[query]` 求证事实。
2. 审稿员漏读正文/附录冤枉作者 → `VERDICT: REVISE` 打回对应 `sim-critic-k`；外围补大实验苛求 → 写入 `filtered-unrealistic.json`（若因正文夸大诱发，派生一条六位面收窄范围的 `MUST_FIX`）。

### 场景 5 · 战略节点作者拍板（`AUTHOR_ESCALATION` · HITL #1、HITL #2 & Mode E 返修 HITL）
1. 全场仅两个汇总官可发起：Mode A 开局 `asset-checker`（`work/blackboard/hitl-wave1-questions.json`，HITL #1）、Mode A 审后 `critic-checker`（`work/blackboard/hitl-wave3-questions.json`，HITL #2）以及 Mode E Strategy Mode `critic-checker`（`work/09-revisions/hitl-revision-questions.json`，缺失新实验/审稿人冲突/稿号基金号待拍板）。每题 `options[0]` 必须以 `(Recommended)` 开头并附实证理由：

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
        "Use tau=0.5 from notes and mark results/main_table.csv discrepancy for manual check"
      ]
    }
  ]
}
```

2. 汇总官发 `@coordinator [escalate] NEEDS_INPUT` 后待命；总控一次 `ask_question` 问完，写入 `work/blackboard/author-decisions.json` 并定向唤醒受影响角色。

---

## 五、休眠前排空看板（Drain-Before-Park）、版本签证与 3-Strike

1. **Drain-Before-Park**：所有角色（尤其是扇入检查员与分片检查员）每次调用 `swarm_wait` 前，必须先 `read_board(since: <last_read_seq>)` 排空新消息，全部处理完后再 `swarm_wait(since: <actual_max_read_seq>)`。
2. **版本签证与收敛账本**：`work/blackboard/state.json.artifact_versions` 首轮 `PASS` 记 `"1.0"`，增量签证 `+0.1`（保持原 10 个顶层版本键不变）；`progress-ledger.jsonl` 连续 2 轮 `open_must_fix` 未下降或累计停滞 3 次即熔断上报，`OPTIONAL` 项永不触发打回。
3. **3-Strike 熔断**：同一文件/分片在生产者与任一检查员之间最多打回 **3 轮**；第 3 轮仍未达标不再发第 4 次打回，由检查员发 `@coordinator [escalate]` 附双方证据由总控裁决。
