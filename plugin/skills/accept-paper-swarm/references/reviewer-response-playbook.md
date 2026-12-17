# 审稿回信同侪说服策略、`main.aux` 真编号桥接、内置 `response-template.sty` 宏与高情商话术手册（`reviewer-response-playbook.md` · v1.6.0）

本手册供模式 E（`paper-revision`，`Wave 0 → Wave 4`）下的 `@critic-checker`（Strategy Mode）、`@paper-reviser-1..P`（Draft Mode）、`@revision-checker`（Audit Mode）、`@sim-critic`（Wave 3 只读二审挑刺）及 `@latex-typesetter` / `@latex-checker` 挂载遵循。

---

## 一、根本定位、双格式交付红线与 6 条不可妥协输出铁律

### 1.1 同侪学术对话定位、双端隔离与双格式同源交付契约
1. **说服性学术文书而非机械改稿流水账**：审稿回信是论文作者与主编（AE/Editor）及匿名审稿人之间的同侪学术对话。每一条实质性回复必须同时实现两项硬目标：
   - **化解底层真实疑虑（Resolve Underlying Doubt）**：从科学机理、数学推导、公平对比与实证数据上正面拆解审稿人字面问题背后的核心担忧，而非仅仅汇报“我们在第几页加了一段话”；
   - **零阻力原地核验（Immediate Verifiable Evidence）**：让编辑与审稿人无需在几十页正文中来回翻找，即可在紧接回复下方的证据框内直接核对精确终稿页码行号、**经 `manuscript-aux-labels.tex` 桥接渲染出真实 `Table/Eq/[N]` 编号的逐字原文摘录**、三线表、矢量图或 300 DPI 局部截图。
2. **双端隔离红线（`paperBodyPolicy`）**：所有面向编辑与审稿人的致谢、争鸣、条款编号与修改定位说明 **100% 严格限制在独立的 `response-to-reviewers/`、`response-to-reviewers.md` 与 `revision-changelog.md` 内**；论文主稿与《补充材料》`.tex` 正文必须维持纯粹的独立学术著作口吻，严禁混入任何 *"As suggested by Reviewer 2"*、*"In this revised manuscript"*、*"Compared with the previous submission"* 等审稿补丁腔（由 `manuscript-lint` 与物理盲读 `@deai-checker` 双重拦截）。
3. **审稿回信双格式同源交付不可妥协红线**：
   - 任何 `review` 返修任务必须同时完整产出并导出两套同源一致的回信格式：**① 可独立 XeLaTeX 编译的 LaTeX 工程 `response-to-reviewers/*.tex`（含 `manuscript-aux-labels.tex` 与编译成品 `response-to-reviewers.pdf`，`response-template.sty` 保持 0 字节修改 SHA-256 恒等）** + **② 同源 Markdown 版 `response-to-reviewers.md`**（落盘于 `work/09-revisions/reports/response-to-reviewers.md` 并随 `stage-deliverable` 同步导出），严禁只交其一！

### 1.2 6 条不可妥协输出铁律（Non-Negotiable Output Rules）
1. **纯粹作者第一人称与冷静学者语气（`RL-6e`）**：对外回信统一使用 `we`、`our manuscript`、`our formulation` 与克制得体的标准学术英语；**严禁出现非数学感叹号 `!`**，**严禁使用过度口语化奉承词**（如 `spot-on`、`completely on target`、`hit the nail on the head`、`great catch`、`super helpful`、`totally agree`），**严禁对审稿人裸写内部排版色值代码**（如散文中禁止写 `RGB(0,0,255)`、`HTML #0000FF` 或 `\definecolor`，一律用自然英文 `highlighted in blue` / `shown in pure blue`），**严禁出现生硬对抗性拒引/拒改词**（如 `declined to cite`、`refuse to cite`、`chose not to cite`、`unrelated`、`completely unrelated`、`off-topic`、`irrelevant`、`out of nowhere`）。
2. **零起草溯源、零本地素材文件名与裸标识符泄漏（`RL-3` / `RL-3b` / `RL-4`）**：严禁出现 AI、LLM、assistant、agent、prompt、tool、generated/drafted by 等起草过程话术；严禁泄漏内部工作流文件名（`revision-contract.json`、`consistency-lock.json`、`frozen-metrics.json`）或本机磁盘路径；**作者回复散文（`response` / `covernote` 及 `.md` 回复段）中绝对禁止出现任何本地图片/脚本/数据/TeX 文件名（如 `fig10_boxplot.pdf`、`run_ablation.py`、`results.csv`、`experiments.tex`）、裸 BibTeX Citation Key（如 `Smith2024Foo_PV`）或裸 LaTeX `\label`（如 `tab:ablation`、`fig:arch`、`sec:setup`）**——必须统一使用正式学术指代 `Figure 10`、`Table 5`、`Section 4.2` 与 `\cite{...}` / `Smith et al. (2024)`！
3. **零虚构与 4 类冲突前置 Option-HITL 铁律**：严禁编造审稿人原话、实验结果、参考文献或页码行号。遇规范/篇幅与审稿意见冲突、付费墙文献不可达（`UNVERIFIABLE`）、宽表删列取舍或二审点睛拍板时，优先通过 `@coordinator` `ask_question`（带 `(Recommended)` 的 A/B/C 选项）请作者拍板；真实未反馈槽位用受控深橙 `\authorcheck{TBD: [REQ-XX] ...}` 诚实托底。
4. **已完成动作时态（`RL-5`）**：对已落盘的返修动作强制使用现在完成时（`we have added`、`we have revised`、`we have clarified`、`we have corrected`、`we have narrowed`），严禁写成 `we will add/revise...` 空头承诺。
5. **审稿意见逐字原样保序 + 复合问题原子化拆解**：外部 `reviewcomment` 框必须 **100% 逐字原样、按原审稿信顺序**保留每一条编辑与审稿人意见（严禁删改、缩写或静默吞并原编号）。
6. **承担表达责任 + 严禁句内 `...` 省略涂抹的 100% 摘录同步（升级版 `RL-9`）**：绝不指责审稿人漏读或误读（一律温和归因于前版表述位置或边界不够突出）；`\begin{revisedexcerpt}...\end{revisedexcerpt}` 内的修订段落必须与终版论文 `.tex` **连续逐字符完全一致**——**绝对禁止在句子或段落内部用 `...`、`\ldots`、`\dots`、`[...]` 涂抹跳过 `\ref/\cite` 或不一致词句**（仅允许在独立成行处显式标记跨段分隔 `[\ldots]`）！

---

## 二、`Wave 0 → Wave 4` 角色映射与动笔前必建的 10 列私有问题矩阵

### 2.1 五波段流水线中的回信职责分工
- **`Strategy Mode`（`@critic-checker` · `Wave 1`）**：将编辑决定信视为最高裁决标尺（Decision Rubric），联动组 3（源码/CSV + **对比基线代码算子对账**）与组 4（**新旧文献全库 1:1 核查 + 综述表付费墙禁瞎猜**），构建 10 列问题矩阵（创新性质疑必建 5 列 `Nearest-Work Delta Table`），锁死《全稿统一词典》`consistency-lock.json` 与双层 `v1.2`（兼容 `v1.1`）返修合同，汇总 Wave 1 `Option-HITL #1`。
- **`Draft Mode`（`@paper-reviser-1..P` · `Wave 2`）**：主稿与《补充材料》同权去括号精修后，由 `paper-reviser-1` 守住摘要/结论 `±15%` 词数包络、对齐 `consistency-lock.json`、通过 **`manuscript-aux-labels.tex` 桥接主稿 `main.aux` 真编号**，同步总装五段式 `response-letter/*.tex` 工程与同源 `reports/response-to-reviewers.md`。
- **`Audit & Round-2 Challenge Mode`（`@revision-checker` ∥ `@deai-checker` ∥ 只读 `@sim-critic` · `Wave 3`）**：双层 `revision-scope-audit` + 主附 `manuscript-lint` + 升级版 `response-letter-lint`（`RL-1..RL-12` 含 `RL-3b`/`RL-6e`/严禁句内 `...`）+ 只读二审 `sim-critic` 专盯本轮新补实验表排查二审潜在逻辑追问破绽（按需触发 `Option-HITL #2` 点睛）。
- **`Production Typeset & Verification Mode`（`@latex-typesetter` ↔ `@latex-checker` · `Wave 4`）**：主稿编译后由 `marked-manuscript --action prepare` 自动刷新 `manuscript-aux-labels.tex`，XeLaTeX 双遍编译零 `??` 的 `response-to-reviewers.pdf`，经 `log-audit --pdf` 物理几何实测与 `stage-deliverable` 防 Windows 阅读器锁死（`.latest.pdf`）净室导出。

### 2.2 私有 10 列原子问题矩阵（Private Issue Matrix）
在 `work/08-reviews/audit/revision-design.md` 中，每条原子关切必须建齐以下 10 列：

| 列名 | 必填规范与诊断要求 |
| :--- | :--- |
| `1. ID` | 外部溯源编号（如 `AE-C1`, `R1-C1`, `R2-C3a`）及唯一合同键 `REQ-01..NN` |
| `2. Verbatim anchor` | 审稿人/编辑/导师原话精确锚点（对应合同 `requestVerbatim` 非空原文） |
| `3. Explicit request` | 审稿人字面要求的具体动作（如“增加与某方法的对比”、“解释公式 (4) 分母”） |
| **`4. Underlying doubt`** | **底层真实科学疑虑**：`novelty` \| `technical_validity` \| `fairness` \| `evidence` \| `scope` \| `clarity` \| `reproducibility` \| `literature` |
| `5. Decision impact` | `Critical`（决定录拒生死线）/ `Major` / `Moderate` / `Minor` |
| `6. Position` | `Concede`（诚实采纳补齐）\| `Clarify`（原文已有但需重写讲清）\| `Rebut respectfully`（基于科学设计有原则温和异议）\| `Partly concede`（承认外部边界并收窄主张） |
| `7. Evidence` | 经组 3/组 4 核实的源码行号、基线算子对比、CSV 统计值、定理推导或全文文献实据 |
| `8. Manuscript action` | `revise`（`replace / insert / delete` + 唯一 `anchorBefore..anchorAfter`）或 `report_only`（六零铁锁） |
| `9. Location` | 终稿固定分页后的精确坐标：`Section X, Page Y, Lines A--B`（含真实 `Table N / Figure M / Equation (K)`） |
| `10. Status` | `Open` → `Evidence-ready` → `Revised` → `Excerpt-verified` → `Audited` |

---

## 三、五段式回信宏观结构与单题「6 步说服序列」

### 3.1 五段式宏观结构规范

| 顺序 | 对应模板文件与核心宏 | 强制职责与排版要求 |
| :-: | :--- | :--- |
| **1** | **元数据题头**<br>`metadata.tex` + `\MakeResponseTitle` | 完整调用 `\SetJournal`、`\SetManuscriptID`、`\SetArticleType`、`\SetPaperTitle`、`\SetResponseDate`、`\SetRevisionRound`、`\SetAuthorName` 七个 Setter（缺稿号时填 `\SetManuscriptID{\authorcheck{TBD: Manuscript ID}}`）。 |
| **2** | **首页总说明与可点击目录**<br>`responses/cover-letter.tex` (`covernote` + `\ResponseContents` + `\clearpage`) | 与目录同处首页：① 克制诚挚致谢编辑与审稿人（零感叹号 `!`）；② 提炼 **2–4 个全局修订主题（Global Revision Themes）** 概述核心提升；③ 用**自然学术英文**说明阅读图例（审稿意见为灰底黑字，作者回复与修订证据框及标记对比稿修订处均以纯蓝色 *pure blue* 醒目呈现——**注意：散文中切勿裸写 `RGB(0,0,255)` 代码以免触发 `RL-6e`！**）；④ 自动生成章节目录后换页。 |
| **3** | **编辑决定信逐点响应**<br>`responses/editor.tex` (`\EditorSection`) | 置顶逐条回应主编/副主编点名的决定性关切；凡遇多位审稿人意见矛盾，在此向编辑公开陈述冲突事实并阐明原则性取舍。 |
| **4** | **审稿人 1..K 逐点闭环响应**<br>`responses/reviewer-1..K.tex` (`\ReviewerSection{k}`) | 每位审稿人独立成节（海量清单式意见可在节首加一段主题聚类总览，下方 **100% 保序保留全部原编号三元块**）；每道题标 `% REQ-ID: REQ-XX`，严格遵循 `reviewcomment` → `response` → `manuscriptchange[精确坐标]`（或 `\NoChangeNeeded{...}`）配对状态机。 |
| **5** | **结尾致谢与作者署名**<br>`responses/closing.tex` (`\ClosingBlock`) | 平实得体致谢，以 `Sincerely,` + `\AuthorNameText` 收束（单盲填通讯作者代表全体作者；双盲填 `The Authors`）。 |

### 3.2 单题「6 步说服序列（6-Step Persuasive Sequence）」
1. **定制化单句致谢（Brief Tailored Acknowledgment）**：针对具体科学问题写 1 句自然致谢（无 `!`、无 `spot-on` 口语词、禁连续 `>= 3` 条复读同一前 8 词开场白）。
2. **首句实质直答（Direct Answer / Position）**：开门见山亮明明确回答或立场。
3. **化解底层疑虑的科学推理与实证（Reasoning & Evidence）**：先在回信里讲透数学机理、控制变量消融、基线算子公平性或文献差分（遵循正文同等去数据括号规范，用流畅学术从句陈述数据）。
4. **推论与主张校准（Implication）**：说明上述实证如何稳固支撑或精确收窄本文主张。
5. **已完成改稿动作与终稿精确坐标（Completed Action & Exact Final Location）**：用现在完成时报出终稿 `Section X, Page Y, Lines A--B` 及正式学术对象名 `Table N`、`Figure M`、`Equation (K)`（严禁写本地文件名或裸 `\label`）。
6. **紧随其后的可见修订证据（Immediate Visible Evidence）**：在 `\begin{manuscriptchange}[Section X, Page Y, Lines A--B]` 中直接嵌入与终版 `.tex` **连续逐字符一致**的 `\begin{revisedexcerpt}...\end{revisedexcerpt}`（含 `\ref/\eqref/\cite`，依托 `manuscript-aux-labels.tex` 自动渲染真编号，句内零 `...` 省略号）。

---

## 四、全部 12 类常规审稿意见应对策略速查

1. **类型 1 · 创新性与贡献挑战（Novelty）**：动笔前必建 **5 列 `Nearest-Work Delta Table`**（`Closest work | What is genuinely shared | Exact structural difference | Why the difference matters | Verified evidence`），按 **7 步说服链**（承担清晰度责任 $\to$ 一句话核心贡献主命题 $\to$ `形式化 -> 核心机制 -> 新性质 -> 隔离消融` 因果链 $\to$ 最近邻精确结构差分 $\to$ 技术后果 $\to$ 实证锚定 $\to$ 报坐标贴原文）作答；严禁写 *"novel because it combines A, B, and C"* 或未经穷尽核验自封 *"the first"*。
2. **类型 2 · 技术正确性与有效性（Technical Validity）**：确有推导/边界疏漏时坦诚修正并同步复核受影响数字；属隐含前置假设未写明时，显式补齐精确假设条件并与更强解读区分，禁写 *"self-evident / trivial"*。
3. **类型 3 · 缺失实验或分析（Missing Experiment）**：按 8 要素（对齐条件、数据划分、搜索预算、指标与 SD/SE/CI、独立运行次数、精确数值、支持什么与不证明什么、终稿坐标与新表）完整汇报；混合或局部退化结果如实保留并点明跨场景折中价值。
4. **类型 4 · 缺失或不公平基线（Fairness & Baselines）**：摆明预算、停止准则与参数配置公平性；结合组 3 对比基线代码算子核对结果，若工程复现存在合理简化或预算折算，在实验设置节与回信中坦诚透明披露。
5. **类型 5 · 统计可靠性（Statistical Reliability）**：区分实际效应幅度与配对检验证据；置信区间在散文与表格中统一写 `from A to B`（不用方括号 `[A, B]`），无配对统计检验支撑时禁写 *"statistically significant"*。
6. **类型 6 · 表述引发的审稿人误读（Presentation Clarity）**：把误读视为前版边界不够醒目的信号，用 *"The intended claim is [X] rather than [Y]; our previous description in Section [S] did not make this distinction sufficiently prominent"* 温和澄清，严禁写 *"The reviewer misunderstood / missed"*（`RL-6` `error`）。
7. **类型 7 · 适用范围与局限性（Scope & Limitation）**：坦诚接受外部边界，同步校准 `Title / Abstract / Introduction / Discussion / Conclusion`（守住摘要/结论 `±15%` 词数包络），精确窄主张远胜空洞宽主张。
8. **类型 8 · 可复现性与实现细节（Reproducibility）**：确保回信、主稿、《补充材料》与代码仓库四处超参 100% 一致，禁仅写“详见代码”打发。
9. **类型 9 · 文献增引请求（Literature Requests）**：必先经 `@lit-researcher` 查权威源、核未撤稿、读原文并用 `bib-canonicalize --preserve-keys` 安全入库；确有技术关联才引，**遇强引无关领域文献严格转入第七节模板 B 高情商处理**。
10. **类型 10 · 不可行或破坏逻辑的重型请求（Infeasible Requests）**：采用 6 步礼貌异议（肯定科学初衷 $\to$ 平和直陈本轮范围边界 $\to$ 研究设计/控制变量理由 $\to$ 最强存量实证兜底 $\to$ 落盘有界局限/未来方向 $\to$ 贴摘录），**严禁拿“截稿时间紧”当理由**。
11. **类型 11 · 多位审稿人意见矛盾（Conflicting Reviewers）**：经 Option-HITL 请作者确认主方向后，在 `responses/editor.tex` 公开陈述冲突与原则性权衡，并在各自 `reviewer-k.tex` 给出完整独立回复（禁写 *"See Editor response"* 敷衍）。
12. **类型 12 · 细微笔误与排版修正（Minor Corrections）**：确认无隐性科学质疑后，紧凑直答 + 终稿精确坐标 + 修正后逐字摘录（统一写入 `consistency-lock.json` 跨全稿同步）。

---

## 五、主稿 `main.aux` 真编号零冲突桥接与内置 `response-template.sty` 双色规范

### 5.1 `manuscript-aux-labels.tex` 真编号零冲突桥接规程（`response-template.sty` 0 字节改动！）
当回信 `\begin{revisedexcerpt}` 原样摘录含 `Table~\ref{tab:ablation}`、`Eq.~\eqref{eq:gate}`、`\cite{kipf2017semisupervised}` 的主稿 `.tex` 源码时，过去独立编译回信会产生 `??`（或诱使写手用 `...` 涂抹引用、手工硬编码容易失步的假数字）。`v1.6.0` 通过外部辅助映射文件彻底根治：
1. **锁死样式哈希不变**：内置 `<plugin-root>/assets/templates/response-letter/response-template.sty` **严禁修改半个字节**（`template-manifest.json.stySha256` 100% 恒等）。
2. **确定性提取与消毒**：主稿（及《补充材料》）编译产出 `main.aux`（递归追踪 `\@input{sections/*.aux}`）与 `.bbl` 后，工具自动提取全部 `\newlabel` 与 `\bibcite`（经防 TeX 注入安全消毒），归一化生成 `hyperref` 100% 兼容且无死链 PDF destination 的 5 元组映射文件 **`work/09-revisions/response-letter/manuscript-aux-labels.tex`**（内附 `\providecommand{\citep}` / `\providecommand{\citet}` 兼容兜底）。
3. **无侵入按需加载与净室随包导出**：回信 `main.tex` 在 `\usepackage{response-template}` 后通过一行 `\InputIfFileExists{manuscript-aux-labels.tex}{}{}` 自动加载（无 `.aux` 纯源码环境下静默跳过零报错）；Wave 4 `marked-manuscript --action prepare`（或 `response-letter-lint --sync-aux <path-to-main.aux>`）在终稿定页后一键刷新该文件，`stage-deliverable` 将 `manuscript-aux-labels.tex` 随 `deliverables/<rev>/response-to-reviewers/` 一并导出，确保作者上传 Overleaf 独立编译回信 **0 个 `??`、编号与终版主稿 100% 同步**！

### 5.2 标准 LaTeX 宏签名与双色协同规范
- **`metadata.tex` 必填 7 项 Setter**：`\SetJournal`、`\SetManuscriptID`、`\SetArticleType`、`\SetPaperTitle`、`\SetResponseDate`、`\SetRevisionRound`、`\SetAuthorName` 缺一不可。
- **`responses/reviewer-k.tex` 标准三元配对块（含真实 `\ref/\eqref/\cite` 零省略摘录）**：
  ```latex
  \ReviewerSection{1}

  % REQ-ID: REQ-01
  \begin{reviewcomment}[ Clarifying denominator clamping and complexity ]
  Verbatim reviewer comment preserved word-for-word in its original numbering and order.
  \end{reviewcomment}

  \begin{response}
  Thank you for highlighting this boundary condition. We agree that zero in-degree vertices
  require explicit clamping so that isolated nodes remain numerically stable during propagation.
  ... [6-step scientific reasoning and verified empirical evidence, zero filename/key leaks, zero '!'] ...
  Accordingly, we have revised Section 3.2, Page 4, Lines 142--150 and Equation (4), and summarized
  the runtime overhead in Table 5.
  \end{response}

  \begin{manuscriptchange}[Section 3.2, Page 4, Lines 142--150; Equation (4)]
  \begin{revisedexcerpt}
  Specifically, as formalized in Equation~\eqref{eq:clamped-norm} and benchmarked against
  \citet{kipf2017semisupervised} in Table~\ref{tab:runtime-breakdown}, the normalized weight
  clamps zero-degree denominators at unity without increasing asymptotic complexity.
  \end{revisedexcerpt}
  \end{manuscriptchange}
  ```
- **零改稿澄清宏**：`\NoChangeNeeded{No manuscript edit required; the five-seed evaluation protocol is stated in Section 4.1, Page 6, Lines 210--215.}`。
- **跨段落显式分隔（唯一合法的 `revisedexcerpt` 省略写法）**：当同一 `REQ` 修改了同一节相距较远的两整段时，优先拆为两个子段框，或**必须在独立成行处**写跨段分隔标记：
  ```latex
  \begin{revisedexcerpt}
  First revised paragraph copied verbatim character-for-character from the final manuscript.

  [\ldots]

  Second non-adjacent revised paragraph copied verbatim character-for-character from the final manuscript.
  \end{revisedexcerpt}
  ```
  **严禁在同一行/同一句内部写 `Specifically, as shown in ... the weight clamps`**（触发 `RL-9 inline-ellipsis-smearing-forbidden` 直接阻断！）。
- **四端双色优先级锁**：正式回复与标蓝对比稿由底层样式渲染纯蓝，未决 `\authorcheck{TBD: [REQ-XX] ...}` 由 `\ifAPSInAuthorCheck` 渲染粗体深橙色单层 `[TBD: ...]`，论文端与 `revisedexcerpt` 端必须逐字同步保留该宏。

---

## 六、两套高难度棘手审稿场景高情商实战回复标准模板（必背范式！）

### 6.1 模板 A：海量清单式 / 宽泛发散审稿意见（如单人抛出一二十条乃至数十条编号清单）

当某位审稿人给出超长编号清单（其中既有高价值技术建议，又夹杂重复交叉提问、看漏原文细节的误解、甚至超出本文课题边界的宏大新实验构想）时，必须严守 **「节首主题聚类统筹 + 下方 100% 保原编号逐条闭环 + 温和澄清偏差 + 超界诚恳归入未来工作 + 全程零提 AI」** 五步高情商法则：

1. **节首主题聚类总览（Thematic Overview Paragraph）**：在 `\ReviewerSection{k}` 标题下方、第一条 `reviewcomment` 之前，先写一段紧凑的统筹导言，将该审稿人的全部 `N` 条意见归纳为 **3–5 个逻辑清晰的改进主题簇**，向主编与审稿人展现作者极其认真、系统化的全局吸收态度；
2. **100% 保留原审稿编号与逐字 `reviewcomment`（零吞号、零静默合并！）**：下方仍严格按原编号 `Comment k.1 .. Comment k.N` 逐一建立三元配对块；对同属一个主题簇的关联子题，先在本条首句给出针对该具体问点的**自包含精确回答与终稿坐标**，再自然呼应主干修订节（严禁仅写一句 *"See Comment 2.3"* 打发！）；
3. **事实偏差高情商温和澄清**：审稿人在长清单中漏看原文已有的参数或定义时，一律先承担前版呈现位置不够醒目的责任，再报出精确坐标并做小幅可读性强化（或用 `\NoChangeNeeded{...}` 礼貌指路）；
4. **超界宏大新实验有界归入 Future Work**：对超出本文核心问题形式化的发散设想（如在静态图算法论文中要求接入实时硬件控制闭环），诚恳肯定其工程延展价值，从研究边界与控制变量角度说明本文聚焦范围，并在结论/局限性节正式落盘为有界后续研究方向；
5. **绝对禁区**：全程零提 AI/自动化工具、零抱怨意见数量多、零感叹号 `!`、零生硬顶撞。

```latex
\ReviewerSection{2}

We sincerely thank Reviewer 2 for the thorough reading of our manuscript and the comprehensive set of
twenty-four constructive comments. To ensure systematic and coherent improvements across the manuscript,
we have organized our revisions around four thematic clusters highlighted by your review:
(i) mathematical formulation and boundary conditions in Section 3 (Comments 2.1--2.6),
(ii) baseline operator alignment and computational complexity in Section 4.1 (Comments 2.7--2.14),
(iii) statistical reporting and pure-number table presentation in Section 4.3 (Comments 2.15--2.20), and
(iv) deployment scope and future extensions in Section 5 (Comments 2.21--2.24).
Below, we address every comment individually in its exact original numbering and order.

% REQ-ID: REQ-08
\begin{reviewcomment}[Comment 2.4: Stopping criterion and budget parity]
The manuscript never states the stopping criterion for the baselines, making the comparison questionable.
\end{reviewcomment}

\begin{response}
Thank you for emphasizing evaluation parity. All compared algorithms were terminated at the exact same
maximum budget of $3.0 \times 10^4$ function evaluations per run without early stopping. Our previous
manuscript placed this protocol brief inside a footnote in Section 4.1, which did not make the shared
budget sufficiently prominent. We have elevated the stopping criterion and operator settings into the
opening paragraph of Section 4.1, Page 7, Lines 218--226 so that the evaluation protocol is immediately clear.
\end{response}

\begin{manuscriptchange}[Section 4.1, Page 7, Lines 218--226]
\begin{revisedexcerpt}
To ensure strict budget parity across all methods in Table~\ref{tab:main-results}, every algorithm
terminates at an identical budget of $3.0 \times 10^4$ function evaluations per independent run.
\end{revisedexcerpt}
\end{manuscriptchange}

% REQ-ID: REQ-24
\begin{reviewcomment}[Comment 2.23: Real-time hardware-in-the-loop deployment under non-stationary drift]
The authors should also test the solver on a physical hardware-in-the-loop testbed with time-varying drift.
\end{reviewcomment}

\begin{response}
Thank you for pointing out this valuable engineering extension. In the present study, our mathematical
formulation and theoretical convergence analysis focus specifically on offline stationary parameter
identification under a fixed evaluation budget, allowing us to isolate the effect of subspace pre-screening
without confounding sensor-latency or drift-tracking heuristics. Extending the pre-screening operator to
online non-stationary hardware-in-the-loop environments requires dedicated drift-detection mechanisms that
lie beyond the scope of stationary identification. To define this boundary transparently, we have explicitly
stated the stationary scope and outlined online hardware validation as a concrete direction for future work
in Section 5, Page 14, Lines 462--469.
\end{response}

\begin{manuscriptchange}[Section 5, Page 14, Lines 462--469]
\begin{revisedexcerpt}
Finally, the current formulation assumes stationary target distributions during offline identification;
adapting subspace pre-screening to online time-varying hardware-in-the-loop systems constitutes a promising
direction for future investigation.
\end{revisedexcerpt}
\end{manuscriptchange}
```

### 6.2 模板 B：强制要求引用无关领域文献（Coercive Off-Domain Citation Requests）

当审稿人塞入数篇与本文任务、数学模型及应用领域毫无技术交集的外部文献（如在光伏参数辨识或图神经网络论文中要求引用某篇毫不相干的土木混凝土或金融问卷论文）时：
- **两条铁律同时满足**：① **学术洁净底线**：经 `@lit-researcher` 查核原文确认确无技术关联并经 Option-HITL 作者确认后，**绝不将无关文献强行塞入 `references.bib` 与正文污染学术声誉**；② **高情商零对抗底线**：**绝对禁止**使用 `declined to cite`、`refuse to cite`、`chose not to cite`、`unrelated`、`completely unrelated`、`irrelevant`、`off-topic`、`out of nowhere` 等任何生硬对抗词（`RL-6e` 硬阻断）！
- **三步高情商破局话术**：
  1. **诚挚致谢跨领域视角启发**：先温和致谢审稿人分享更宽广的跨学科工程/科学参考视角；
  2. **借力“聚焦核心主题与精炼篇幅”委婉说明选文准则**：自然援引本轮修订中（审稿人自身、主编或目标期刊对本文提出的）“保持相关工作紧扣核心问题定义、维持叙述紧凑聚焦与篇幅精炼”的原则，礼貌说明本文文献讨论严格限定在与本文共享同一数学形式化与基准评测协议的直接近邻方法上；
  3. **优雅闭环**：若顺手把相关工作段的聚焦范围写得更清晰则贴出精炼后的 `revisedexcerpt`，若正文无需改动则配措辞温和的 `\NoChangeNeeded{...}`。

```latex
% REQ-ID: REQ-15
\begin{reviewcomment}[Suggested additional references on external applications]
The authors should broaden the introduction by citing the following recent studies: [List of external works].
\end{reviewcomment}

\begin{response}
We appreciate your sharing these broader cross-disciplinary perspectives on optimization applications in
neighboring engineering domains. Reviewing those works provided helpful context as we refined the positioning
of our introduction. In alignment with the editorial guidance and your valuable recommendation to keep our
literature review tightly focused on core methodological advances while maintaining a concise manuscript
footprint, we have anchored our bibliography strictly on studies that directly address the same mathematical
formulation and benchmark protocol examined in this paper. Keeping the related-work discussion concentrated
on this immediate problem class ensures a sharp comparison with our closest methodological counterparts
without expanding the manuscript length. We have refined the scope statement at the beginning of Section 2,
Page 3, Lines 88--93 to make this focused selection criterion transparent to readers.
\end{response}

\begin{manuscriptchange}[Section 2, Page 3, Lines 88--93]
\begin{revisedexcerpt}
To maintain a direct methodological comparison under a unified evaluation protocol, this section focuses
specifically on algorithms formulated for bounded continuous parameter identification and closely coupled
surrogate pre-screening schemes.
\end{revisedexcerpt}
\end{manuscriptchange}
```

---

## 七、质量审计红线与升级版 `response-letter-lint`（`RL-1..RL-12`）门禁总表

| 审计红线维度 | 白盒必查要点（`@revision-checker` & `@latex-checker`） | 对应 `response-letter-lint` 引擎与阻断码 |
| :--- | :--- | :--- |
| **1. 覆盖率与双格式**<br>(`Coverage & Dual Format`) | 全部编辑与审稿意见 100% 逐字保序覆盖（含海量清单逐条保留原编号）；**`response-to-reviewers/*.tex` + `response-to-reviewers.pdf` + 同源 `response-to-reviewers.md` 双格式齐备** | **`RL-7`** (`coverage-response-count`, `coverage-action-count`, `unpaired-unit`) + **`RL-12`** (`contract-coverage-gap`) |
| **2. 说服力审计**<br>(`Persuasion`) | 首句实质直答；先讲科学机理再报编辑动作；创新性具备 5 列差分表与 7 步链；去数据括号从句自然流畅 | **`RL-8`** (`one-word-brushoff` [**error**], `thanks-only` [**error**], `thin-response` [warning]) |
| **3. 证据与诚信审计**<br>(`Evidence & Integrity`) | 全库新旧文献已核查且 100% 保原 Key；综述表零付费墙瞎猜；基线代码简化已透明披露；零偷删退化项、零偷懒假 `\authorcheck` | 配合 `manuscript-lint`、`bib-audit --key-policy preserve --require-retraction-check` |
| **4. 论文—回信真编号同步 & 禁句内 `...`**<br>(`Aux-Bridge & Strict Excerpt`) | **`manuscript-aux-labels.tex` 已同步注入真编号**，编译零 `??`；**`revisedexcerpt` 严禁句内 `...` / `\ldots` 涂抹**，仅允许独立成行跨段分隔，句内逐字吻合终版 `.tex` | **`RL-9`** (`empty-excerpt`, `excerpt-mismatch`, **`inline-ellipsis-smearing-forbidden` [error]**) + **`RL-10`** (`page-out-of-bounds`, `dangling-manuscript-ref` `??`) |
| **5. 零溯源与零文件名/裸 Key 泄漏**<br>(`Provenance & Asset Cleanliness`) | 零 AI/prompt/agent 起草话术；零本机路径；**作者散文零 `.pdf/.png/.py/.csv/.tex` 本地文件名、零裸 BibKey、零裸 `tab:*/fig:*` 标签** | **`RL-1`** (`unresolved_authorcheck`) + **`RL-2`** (`placeholder`) + **`RL-3`** (AI 溯源) + **`RL-3b` (`internal-asset-or-key-leak` [error])** + **`RL-4`** (`local-path`) |
| **6. 同侪高情商语气审计**<br>(`Peer Tone & Diplomacy`) | 零指责审稿人误读/漏读；零催提分；**零非数学感叹号 `!`、零 `spot-on` 等口语奉承词、零散文裸写 `RGB(...)` 色值代码、零 `declined to cite / unrelated / off-topic` 等生硬对抗拒引词** | **`RL-6`** (`reviewer-blame` [**error**], `score-pressure` [**error**]) + **`RL-6e` (`colloquial-or-blunt-rejection` [error])** |
| **7. 时态与承诺边界**<br>(`Tense & Commitment`) | 已落盘修订统一用现在完成时 `we have revised/added/clarified`；超界扩展明确归入有界未来工作 | **`RL-5`** (`future-revision` [**error**]) |
| **8. LaTeX 与视觉版面**<br>(`LaTeX & Visual`) | `response-template.sty` SHA-256 0 字节改动；黑/纯蓝/深橙三色清晰无双重 `[TBD: TBD:]`；零缺图灰框 | **`RL-11`** (`missing-evidence-image` [**error**], `dummy-template-image` [**error**]) + `log-audit` + 300 DPI PNG 巡检 |

### 标准审计与真编号同步 CLI 调用模板
```text
# 1. 主稿预编译后同步刷新回信真编号映射 + 日常全引擎审计（RL-1..RL-12 含 RL-3b/RL-6e/严禁句内 ...）：
node "<plugin-root>/hooks/paper-tools-cli.mjs" response-letter-lint --cwd "<project-cwd>" \
  --response work/09-revisions/response-letter \
  --revised-tex-dir work/09-revisions/working-copy \
  [--sync-aux work/07-latex/pass-b/build/main.aux] \
  [--revised-log work/07-latex/pass-b/build/main.log] \
  --contract work/09-revisions/revision-contract.json \
  --out work/09-revisions/audit/response-lint.json --pretty

# 2. 正式投稿封板门禁（额外强制双端橙色 \authorcheck 100% 清零，任一残留即 exit 1 阻断）：
node "<plugin-root>/hooks/paper-tools-cli.mjs" response-letter-lint --cwd "<project-cwd>" \
  --response "<deliverable-revision-dir>/response-to-reviewers" \
  --revised-tex-dir "<deliverable-revision-dir>" \
  --revised-log work/07-latex/pass-b/build/main.log \
  --contract work/09-revisions/revision-contract.json \
  --strict-submission --pretty
```
