# 审稿回信同侪说服策略、内置 `response-template.sty` 宏与蓝/橙双色闭环手册（`reviewer-response-playbook.md` · v1.4.0）

本手册供模式 E（`paper-revision`）下的 `@critic-checker`（Strategy Mode）、`@paper-reviser-1..P`（Draft Mode）、`@revision-checker`（Audit Mode）及 `@latex-typesetter` / `@latex-checker` 挂载遵循。

---

## 一、根本定位与 6 条不可妥协输出铁律（Persuasion Document, NOT a Change Log）

### 1.1 同侪学术对话定位与正本清源边界
1. **说服性学术文书而非机械改稿流水账**：审稿回信是论文作者与主编（AE/Editor）及匿名审稿人之间的同侪学术对话。每一条实质性回复必须同时实现两项硬目标：
   - **化解底层真实疑虑（Resolve Underlying Doubt）**：从科学机理、数学推导、公平对比与实证数据上正面拆解审稿人字面问题背后的核心担忧，而非仅仅汇报“我们在第几页加了一段话”；
   - **零阻力原地核验（Immediate Verifiable Evidence）**：让编辑与审稿人无需在几十页正文中来回翻找，即可在紧接回复下方的证据框内直接核对精确页码行号与修改后的逐字原文、三线表、矢量图或 300 DPI 局部截图。
2. **双端隔离红线（`paperBodyPolicy`）**：所有面向编辑与审稿人的致谢、争鸣、条款编号与修改定位说明 **100% 严格限制在独立的 `response-to-reviewers/` 与 `revision-changelog.md` 内**；论文 `.tex` 正文必须维持纯粹的独立学术著作口吻，严禁混入任何 *"As suggested by Reviewer 2"*、*"In this revised manuscript"*、*"Compared with the previous submission"* 等审稿补丁腔（由 `manuscript-lint` 与物理盲读 `@deai-checker` 双重拦截）。

### 1.2 6 条不可妥协输出铁律（Non-Negotiable Output Rules）
1. **纯粹作者第一人称视角**：对外回信统一使用 `we`、`our manuscript`、`our formulation` 与本学科标准学术英语（中文期刊回信使用对应规范学术中文），严禁出现第三人称旁白或对“用户”说话的第二人称（`the user` / `your task` / `your prompt`）。
2. **零起草溯源与任务过程元数据泄漏**：严禁出现 AI、LLM、language model、assistant、agent、prompt、tool、chat history、generated/drafted by、completed the task 等起草过程话术；严禁泄漏内部工作流文件名（如 `revision-contract.json`、`revision-trace`、`frozen-metrics.json`）或任何跨平台本机磁盘路径。（*精准豁免边界*：当论文自身研究课题即为人工智能或大模型算法时，探讨模型机理的正常学科术语完全保留，仅封杀“起草来源与任务执行过程话术”。）
3. **零虚构与诚实边界铁律**：严禁编造审稿人原话、实验结果、统计指标、参考文献、正文页码行号或虚假声称“已完成修改”。若存在尚未补跑的实验或待作者确认事项，必须走模式 E 蓝/橙双色三阶状态机（优先 `ask_question` 询问作者；暂未反馈时以受控深橙色 `\authorcheck{TBD: ...}` 诚实标记并附恢复验收条件）。
4. **已完成动作时态（Completed-Action Tense）**：对已在 `working-copy/` 落盘的期刊/会议返修动作，强制使用现在完成时（`we have added`、`we have revised`、`we have clarified`、`we have corrected`、`we have narrowed`），严禁将已完成的修改写成将来时空头承诺（`we will add/revise...`，仅纯文本无改稿权限的短周期 Conference Rebuttal 显式开启 `--allow-future-commitments` 时例外）。
5. **审稿意见逐字原样保序 + 复合问题原子化拆解**：外部 `reviewcomment` 框必须 **100% 逐字原样、按原审稿信顺序**保留每一条编辑与审稿人意见（严禁删改、缩写或静默合并两条意见）；当单条长意见包含多个子问题时，内部拆解为原子子项（如 `R1-C2a`、`R1-C2b`）并在同一回复块内显式分点逐一闭环作答，同时标注 `% REQ-ID: REQ-02, REQ-03` 保持与合同 `100%` 可追溯。
6. **承担表达责任（Own the Presentation）+ 100% 摘录字面同步**：绝不指责审稿人漏读或误读；当审稿人产生误解时，一律归因于前版稿件表述边界不够清晰（如 *"Our previous description did not make this distinction sufficiently clear"*）。回信声称的每一处修改必须真实存在于终版论文中，且 `\begin{revisedexcerpt}...\end{revisedexcerpt}` 内的修订文字除换行与必要转义外必须与终版论文 `.tex` **逐字符完全一致**。

---

## 二、三大工作模式与动笔前必建的 10 列私有问题矩阵

### 2.1 三大模式与 `/swarm` 角色精准映射
- **`Strategy Mode`（`@critic-checker` · Phase 1）**：在动笔改稿前执行。**将编辑决定信（Editor's Decision Letter）视为整轮返修的最高裁决标尺（Decision Rubric）**，即使编辑信仅有一段总括或点名某几位审稿人的关键关切，也必须将其列为最高优先级；联调 `@asset-organizer`（核源码/CSV 真值）与 `@lit-researcher`（核最近工作真文献），构建 10 列问题矩阵并冻结 `v1.1` 返修合同，绝不在证据未齐时空写定稿话术。
- **`Draft Mode`（`@paper-reviser-1..P` · Wave 1 & Wave 2）**：先在授权锚点内完成论文 `.tex` 精确修改，再起草逐点说服回复与逐字同步摘录；Wave 2 由 `paper-reviser-1` 同步首尾脊梁六位面并完成五段式回信总装。
- **`Audit Mode`（`@revision-checker` + `@latex-checker` · Wave 3 & Wave 4）**：以挑剔副主编视角叠加确定性 CLI（`revision-scope-audit` + `manuscript-lint --diff-only-against` + `response-letter-lint` + `marked-manuscript verify`），核验全覆盖、说服深度、数据真值、同侪语气、终稿分页坐标与双色视觉呈现。

### 2.2 私有 10 列原子问题矩阵（Private Issue Matrix）
在 `work/08-reviews/audit/revision-design.md` 中，每条原子关切必须建齐以下 10 列：

| 列名 | 必填规范与诊断要求 |
| :--- | :--- |
| `1. ID` | 外部溯源编号（如 `AE-C1`, `R1-C1`, `R2-C3a`）及唯一合同键 `REQ-01..NN` |
| `2. Verbatim anchor` | 审稿人/编辑/导师原话精确锚点（对应合同 `requestVerbatim` 非空原文） |
| `3. Explicit request` | 审稿人字面要求的具体动作（如“增加与某方法的对比”、“解释公式 (4) 分母”） |
| **`4. Underlying doubt`** | **字面请求背后的底层真实科学疑虑**：`novelty`（怀疑换皮/拼盘）\| `technical_validity`（怀疑推导漏洞/隐含强假设）\| `fairness`（怀疑涨点靠算力/调参不公）\| `evidence`（怀疑混杂因素未隔离/统计噪声）\| `scope`（怀疑结论外推过度）\| `clarity`（符号/边界含糊引发误读）\| `reproducibility`（缺关键超参协议）\| `literature`（漏流派或边界不清） |
| `5. Decision impact` | `Critical`（决定录拒生死线）/ `Major` / `Moderate` / `Minor` |
| `6. Position` | 四选一：`Concede`（诚实采纳补齐）\| `Clarify`（原文已有但需重写讲清）\| `Rebut respectfully`（基于研究设计与实证有原则礼貌异议）\| `Partly concede`（承认外部边界成立并精准收窄核心主张） |
| `7. Evidence` | 经组 3/组 4 核实的源码行号、CSV 统计值、定理推导、最近邻文献差分或客观局限 |
| `8. Manuscript action` | `revise`（`replace / insert / delete` + 唯一 `anchorBefore..anchorAfter`）或 `report_only`（六零铁锁） |
| `9. Location` | 终稿固定分页后的精确坐标：`Section X, Page Y, Lines A--B`（含 `Table N / Figure M / Eq. (K) / Appendix A`） |
| `10. Status` | 状态流转：`Open` → `Evidence-ready` → `Revised` → `Excerpt-verified` → `Audited` |

---

## 三、五段式回信宏观结构与单题「6 步说服序列」

### 3.1 五段式宏观结构规范

| 顺序 | 对应模板文件与核心宏 | 强制职责与排版要求 |
| :-: | :--- | :--- |
| **1** | **元数据题头**<br>`metadata.tex` + `\MakeResponseTitle` | 完整调用 `\SetJournal`、`\SetManuscriptID`、`\SetArticleType`、`\SetPaperTitle`、`\SetResponseDate`、`\SetRevisionRound`、`\SetAuthorName` 七个 Setter（严禁漏调触发 `.sty` 默认 `TODO:` 穿透；暂缺稿号时填 `\SetManuscriptID{\authorcheck{TBD: Manuscript ID}}`），右上角页眉全程自动显示稿件编号。 |
| **2** | **首页总说明与可点击目录**<br>`responses/cover-letter.tex` (`covernote` + `\ResponseContents` + `\clearpage`) | 与目录同处首页：① 简短诚挚致谢编辑与全体审稿人；② 将多位审稿人反复提及的共性关切提炼为 **2–4 个全局修订主题（Global Revision Themes）** 高屋建瓴概述核心提升；③ 明确声明**三色与证据框阅读图例**（审稿意见为灰底黑字、作者正式回复与修订证据框为标准纯蓝 `RGB(0,0,255)`，标蓝对比稿同步纯蓝高亮；若草稿阶段含待作者确认项则标深橙粗体 `[TBD: ...]` 并在正式上传前清零）；④ 自动生成章节跳转目录后换页。 |
| **3** | **编辑决定信逐点响应**<br>`responses/editor.tex` (`\EditorSection`) | 置顶逐条回应主编/副主编点名的决定性问题（Decisive Concerns）；**凡遇多位审稿人意见方向矛盾，必须在此向编辑公开陈述冲突事实并阐明原则性取舍（Principled Tradeoff）**。 |
| **4** | **审稿人 1..K 逐点闭环响应**<br>`responses/reviewer-1..K.tex` (`\ReviewerSection{k}`) | 每位审稿人独立成节，严格按原序排列；每道题上方写 `% REQ-ID: REQ-XX` 合同追踪注释，严格遵循 `reviewcomment` → `response` → `manuscriptchange[精确坐标]`（或纯澄清零改稿时的 `\NoChangeNeeded{...}`）三元局部配对状态机。 |
| **5** | **结尾致谢与作者署名**<br>`responses/closing.tex` (`\ClosingBlock`) | 克制得体致谢，以 `Sincerely,` + `\AuthorNameText` 收束（单盲填通讯作者代表全体作者；双盲会议/期刊返修填 `The Authors`）。 |

### 3.2 单题「6 步说服序列（6-Step Persuasive Sequence）」
实质性审稿意见严禁写成“感谢建议，我们在第 5 页加了一段讨论”的空洞敷衍式回复，必须按 **Step 1 → Step 6** 递进展开：
1. **定制化单句致谢（Brief Tailored Acknowledgment）**：针对该条具体科学问题写 1 句自然致谢（**严禁同一文件内连续 `>= 3` 条机械粘贴一模一样的前 8 词开场白**，否则触发 `RL-6 repetitive-opening` 告警）。
2. **首句实质直答（Direct Answer / Position）**：在第一句实质内容中开门见山亮明明确回答或立场（如 *"We agree that zero-degree nodes require explicit clamping..."* / *"Yes, all six baselines were evaluated across the exact same five random seeds..."* / *"The intended claim is bounded to stationary graphs rather than dynamic topologies..."*）。
3. **化解底层疑虑的科学推理与实证（Reasoning & Evidence）**：围绕论文内在机制、数学推导、隔离消融实验、源码实现或文献对比把科学道理讲深讲透——**先在回信里赢得科学说服，再谈文本编辑动作**。
4. **推论与主张校准（Implication）**：指明上述证据如何稳固支撑原结论、将结论精确收窄至何种成立条件，或修正了哪处公式/表述。
5. **已完成改稿动作与终稿精确坐标（Completed Action & Exact Final Location）**：使用现在完成时指明具体修订位置，精确到终稿固定分页后的 `Section X, Page Y, Lines A--B`（及对应 `Equation (K) / Table N / Figure M / Appendix A`）。
6. **紧随其后的可见修订证据（Immediate Visible Evidence）**：在紧接的 `\begin{manuscriptchange}[Section X, Page Y, Lines A--B]` 框中直接展示终版内容（纯文本/行内公式用 `revisedexcerpt` 逐字摘录；新增表用内嵌 `booktabs` 表；修改图用 `\ChangeFigure`；复杂双栏排版/跨栏公式用 300 DPI 裁剪图 `\ChangeScreenshot`）。

---

## 四、全部 12 类审稿意见应对策略与话术战术库

### 类型 1：创新性与贡献挑战（Novelty & Contribution Challenges）
- **底层疑虑诊断**：① 贡献写成模块罗列拼盘（A + B + C）而非统一科学推进；② 漏引或仅表面对比最接近工作；③ 旧机制换新名字（换皮造词）；④ 消融实验未单独剥离所声称的新机制；⑤ 主张跨度超出实证增量。
- **动笔前强制私有工件 —— 5 列最近工作差分表（5-Column `Nearest-Work Delta Table`）**：
  必须选择领域内**真正最强、最接近的代表作**（严禁挑弱工作充当稻草人），逐篇核实原文后填表：

  | Closest work | What is genuinely shared | Exact structural difference | Why the difference matters | Verified evidence in this paper |
  | :--- | :--- | :--- | :--- | :--- |
  | `[Author et al., Venue'YY]` | 共享问题设定 / 骨干族 / 基础目标 | 假设条件、耦合算子、信息流向、优化目标或理论保证的精确结构差异 | 解锁了何种新能力，或消除了原方法的哪项失效边界/复杂度瓶颈 | 定理编号、单变量剥离消融表行号、匹配对比数值 |

- **强制 7 步说服链（7-Step Novelty Persuasion Sequence）**：
  1. **承担清晰度责任**：承认前版未将本文与最近邻方法的结构边界刻画得足够锋利；
  2. **一句话核心贡献主命题（Contribution Thesis）**：点明本文唯一闭合的科学缺口与核心推进（声明贡献不在于孤立使用某已知组件）；
  3. **因果层级创新链（Organized Innovation Chain）**：将 2–4 个要点组织为 `新问题形式化 -> 新核心机制 -> 解锁的新性质/理论保证 -> 隔离消融实证` 的因果链，绝不平铺罗列模块；
  4. **最近工作精确差分（Nearest-Work Delta）**：实事求是承认与 `[Work A/B]` 的表层共性，随即精准指出假设、耦合方式、信息流或优化目标的结构级不同；
  5. **技术后果阐释（Why It Matters）**：讲清该结构差异为何带来鲁棒性、复杂度、可解释性或适用边界上的实质改变；
  6. **隔离实证锚定（Verified Evidence）**：指向已核实的单因素消融表、同预算公平对比或定理分析；
  7. **报坐标并贴重写原文（Completed Revision）**：最后给出重写的 `Introduction / Related Work` 精确页码行号并逐字附上 `revisedexcerpt`。
- **标准英文骨架**：
  > Thank you for raising this central point. We agree that our previous manuscript did not distinguish our contribution from the closest methods with sufficient precision. Our contribution does not lie in the isolated use of `[shared component]`; rather, it lies in `[one-sentence contribution thesis]`. Specifically, this work establishes a causal chain from (i) `[formulation/question]`, to (ii) `[core mechanism]`, which differs structurally from `[Work A]` in `[exact assumption/information-flow/objective delta]`, enabling (iii) `[new capability/guarantee]`, isolated empirically in `[Table/Theorem]`. While `[Work B]` shares `[surface similarity]`, it requires `[Work B condition]`, whereas our formulation `[specific distinction]`. This distinction matters because `[technical consequence]`. We have rewritten Section `[X]`, Page `[Y]`, Lines `[A--B]` and added the structured comparison in `[Table/Appendix]`, reproduced verbatim below.
- **7 大绝对禁区**：① 禁写 *"novel because it combines A, B, and C"*；② 禁无因果主线罗列三个模块；③ 禁未经文献穷尽核验自封 *"the first"*；④ 禁只挑远亲或弱基线对比；⑤ 禁还没回答“究竟新在哪”就先写“我们加了一段创新性讨论”；⑥ 禁拿单纯涨点冒充概念/机制创新；⑦ 禁用空洞形容词掩盖实际较窄的贡献。

### 类型 2：技术正确性与有效性（Technical Validity & Correctness）
- **审稿人指出的确属公式/推导/边界漏洞时（6 步诚实修正法）**：① 不淡化、不掩饰地直接承认具体问题；② 给出精确修正后的公式、条件或算法步骤；③ 说明该修正对方法性质、实验结果与结论的实际影响；④ 重跑或复核受影响的分析（**严禁改了数学定义却把失效旧实验数字硬套在新公式上**）；⑤ 若适用范围缩窄则同步收窄主张；⑥ 报出精确公式/行号并展示修正后内容。
- **审稿人因隐含前置假设未写清而产生更强解读时**：先明确写出精确假设条件，将其与审稿人担忧的更强解读区分开，再给出推导、反例或实证检验；**严禁傲慢宣称 *"this is self-evident / trivial"* **。

### 类型 3：缺失实验或分析（Missing Experiment or Analysis）
- 将审稿人的实验请求转化为**待检验的科学假设（Underlying Hypothesis）**，设计能干净回答该假设的最小可信实验或存量日志反向挖潜分析。
- **8 要素完整汇报规范**：① 对齐的对比条件（骨干/数据/算力）；② 数据划分与选模协议；③ 基线配置与超参搜索预算；④ 评价指标与不确定度口径（SD/SE/CI）；⑤ 独立随机运行次数（Seeds）；⑥ 核实后的精确数值；⑦ **该结果支持什么、以及不证明什么**；⑧ 终稿精确坐标与逐字摘录/新表。
- **诚信底线**：若补充实验呈负面或混合持平结果，必须如实报告并同步收窄正文主张；若当前无法重跑新 GPU 训练，走 HITL 问作者或以受控橙色 `\authorcheck{TBD: [REQ-XX] ...}` 诚实留槽，绝不虚构实验数。

### 类型 4：缺失或不公平基线（Missing or Unfair Baseline）
- **先证公平性，再谈优劣**：逐项核对并摆明 11 项公平性维度——训练数据、骨干网络、参数量、训练/推理算力预算、超参调优预算、早停准则、数据增广、预处理流水线、随机种子、指标代码实现与验证集选模协议。
- 若审稿人点名的基线在任务假设、输入模态或评测体制上确实不兼容：从科学机制与问题定义层面解释不兼容原因，并主动补充同体制下最接近的有效对比基线。

### 类型 5：统计可靠性（Statistical Reliability）
- 严格区分**实际效应幅度（Practical Magnitude）**与**统计证据（Statistical Evidence）**。完整报告聚合单元、独立运行次数 `N`、均值与离散度（SD/SE）、置信区间或配对检验结果及效应量。
- **禁区**：未经配对统计检验支撑时严禁使用 *"statistically significant"*；当方差较大或样本受限时，主动将绝对化措辞收窄为审慎观察表述，而非堆砌强调副词。

### 类型 6：表述引发的审稿人误读（Misunderstanding Caused by Presentation）
- **核心心法**：**把审稿人的困惑视为原稿表述不够清晰的直接证据**——一位认真审稿的同侪会读偏，意味着发表后广大读者同样会读偏。
- **标准回应范式**：
  > We appreciate this question. The intended claim is `[precise claim X]`, rather than `[stronger/different interpretation Y]`. Our previous explanation in Section `[X]` did not make this boundary sufficiently clear. `[Concise mechanism or mathematical clarification.]` We have rewritten Section `[X]`, Page `[Y]`, Lines `[A--B]` and added `[explicit definition / illustrative example / schematic]` so that this distinction is unmistakable.
- **绝对红线**：严禁写 *"The reviewer misunderstood..."*、*"The reviewer missed/overlooked Section 3"*、*"As already clearly stated on Page 4"*（命中 `RL-6 reviewer-blame` 直接判 **`error`** 阻断！）。

### 类型 7：适用范围与局限性（Scope & Limitation）
- 当审稿人指出方法在已评测分布/规模/模态之外未必成立时，采用 **6 步诚实收窄法**：① 坦诚接受该外部边界；② 陈述现有实证完全支撑的最强精确主张；③ 明确点出尚未验证的外推场景；④ 解释该外部边界是否影响本文在目标场景下的核心结论；⑤ **全稿一致同步修订 `Title / Abstract / Introduction / Discussion / Conclusion` 六位面**；⑥ 在局限性小节给出精确坐标与落盘摘录。精准诚实的窄主张永远比空洞设防的宽泛主张更具说服力。

### 类型 8：可复现性与实现细节（Reproducibility & Implementation）
- 逐项补齐复现实验所需的真实参数：网络深度与隐藏维度、优化器、学习率调度、停止准则、初始化方法、随机种子策略、硬件显存与墙钟耗时预算、预处理细节、训练/验证/测试划分比例、代码版本及选模协议。
- **四方一致原则**：确保审稿回信、论文正文、附录（Supplement/Appendix）与代码仓库配置四处参数 **100% 数值一致**，严禁仅用一句“详见开源代码”打发审稿人而不将核心实验超参落盘正文或附录。

### 类型 9：文献漏引与增引请求（Literature & Citation Requests）
- **先读原文再落笔**：凡审稿人推荐或要求对比的文献，必先交 `@lit-researcher` 检索权威源、核查撤稿状态（`retraction_checked: true`）并精读原文，用 `bib-canonicalize --preserve-keys --preserve-order` 安全并入 `.bib`（绝不破坏原稿已有引用 Key）。
- 严格区分“知悉并引用相关工作（Acknowledgement）”与“认同其假设或结论（Agreement）”；仅在确有学术关联时增引并精准写出与本文的技术联系；若被荐文献与本文距离极近，必须同步收紧本文贡献边界说明；严禁宣称“本文已穷尽全部相关文献”。

### 类型 10：不可行或破坏逻辑的重型请求（Infeasible or Logic-Breaking Requests）
- 当审稿人要求改动脱离本文核心问题定义、要求全盘推翻既有实验体制，或盲从修改会自毁论文内在科学逻辑时，**有原则的礼貌异议（Respectful Principled Disagreement）远胜于削弱论文逻辑的空洞妥协**。
- **强制 6 步礼貌异议序列**：
  1. **肯定科学初衷**：认可审稿人提出该请求背后希望检验的科学目标；
  2. **首句直陈立场**：清晰、平和地表明为何不在本轮引入该特定改动；
  3. **给出科学设计理由**：从问题边界、数学假设、数据体制或实验控制变量层面解释内在原因；
  4. **用最强存量实证兜底**：提供现有实验、理论性质或敏感性分析中最能回应其底层担忧的证据；
  5. **落盘有界澄清或局限声明**：在正文中明确界定适用范围或将该扩展列为有界后续方向；
  6. **给出精确坐标与摘录**：展示新增的范围界定或讨论段落。
- **绝对红线**：**严禁把“返修时间不够 / 截稿期太赶（schedule / deadline pressure）”当作主要理由**！编辑与审稿人只认可科学边界与研究设计理由。

### 类型 11：多位审稿人意见互相矛盾（Conflicting Reviewers）
- 当例如 Reviewer 1 要求扩写理论推导为主卖点、而 Reviewer 2 要求压缩理论篇幅聚焦工程应用时，严禁暗中讨好一方而敷衍另一方，执行 **5 步公开调和法**：
  1. **在 `responses/editor.tex` 公开点明冲突**：向主编客观、不带偏见地陈述两位审稿人在该点上的相反建议；
  2. **选择主路径**：选定最契合本文核心科学问题与实证证据的主修订方案（重大方向取舍须经总控 HITL 由作者确认）；
  3. **阐明原则性权衡（Principled Tradeoff）**：向主编清晰解释取舍依据；
  4. **双向兼顾落盘**：通过正文精准定位 + 附录补充推导/敏感性分析或范围说明，同时吸纳另一位审稿人的合理内核；
  5. **独立完整回复双方**：在 `reviewer-1.tex` 与 `reviewer-2.tex` 中各自给出完整、自包含、尊重的回复与对应终稿坐标（严禁用一句 *"See Editor response"* 打发）。

### 类型 12：细微笔误与符号排版修正（Minor Corrections）
- 对纯拼写笔误、记号统一、参考文献格式或图表字号调整，采用紧凑直答 + 已修正的具体终稿坐标 + 修正后摘录。**注意**：唯有确认该意见背后确实不含隐性科学质疑时方可简短作答；若表层挑符号实则质疑定义自洽性，必须升级按类型 2 完整论证。

---

## 五、内置 `response-template.sty` 宏签名与「纯蓝 + 深橙」双色规范

### 5.1 三级回信模板解析与 SHA-256 防篡改铁律
`revision-init` 按以下优先级装载回信工程至 `work/09-revisions/response-letter/`（Worker 严禁触碰任何 `.sty/.cls/.bst` 文件）：
1. **P1 显式指定**：`--response-template <dir>`（工作区外只读路径须加 `--allow-external-input`）；
2. **P2 工作区自定义**：`<project-cwd>/inputs/response-template/`（非空时自动命中）；
3. **P3 插件内置加固版**：`<plugin-root>/assets/templates/response-letter/`（由 `template-manifest.json.stySha256` 锁定字节级 SHA-256，编译引擎为 **XeLaTeX**，已内置 `\IfFontExistsTF{FandolSong-Regular}` 兼容无 CJK 字体的精简 TeX 环境、`colupper=ResponseBlue` 防跨页表格丢蓝、不可分页 `minipage` 防图题孤立断裂）。

### 5.2 标准 LaTeX 宏签名与逐题编写范式
- **`metadata.tex` 必填 7 项声明**（缺稿号等元数据且未获作者反馈时，必须包裹受控 `\authorcheck{TBD: ...}`，严禁注释掉 Setter 或留裸 `TODO`）：
  ```latex
  \SetJournal{IEEE Transactions on Pattern Analysis and Machine Intelligence}
  \SetManuscriptID{\authorcheck{TBD: Fill journal Manuscript ID before submission}}
  \SetArticleType{Regular Paper}
  \SetPaperTitle{Exact Final Revised Manuscript Title}
  \SetResponseDate{\today}
  \SetRevisionRound{First Revision}
  \SetAuthorName{Corresponding Author (on behalf of all authors)} % 双盲返修写 The Authors
  ```
- **`responses/reviewer-k.tex` 标准三元配对单元**：
  ```latex
  \ReviewerSection{1}

  % REQ-ID: REQ-01
  \begin{reviewcomment}[Normalization under zero-degree nodes]
  Verbatim reviewer comment preserved word-for-word in its original order.
  \end{reviewcomment}

  \begin{response}
  Thank you for highlighting this boundary condition. We agree that zero in-degree
  nodes require explicit denominator clamping so that isolated vertices remain well-defined.
  ... [6-step persuasive reasoning, verified code/experiment evidence, and implication] ...
  Accordingly, we have revised Section 3.2, Page 4, Lines 142--156 and Equation (4).
  \end{response}

  \begin{manuscriptchange}[Section 3.2, Page 4, Lines 142--156; Equation (4)]
  \begin{revisedexcerpt}
  Specifically, the normalized aggregation weight is defined as
  $\alpha_{ij} = \frac{1}{\sqrt{\max(d_i, 1)\max(d_j, 1)}}$, where $d_i$ denotes the in-degree of node $v_i$.
  \end{revisedexcerpt}
  \end{manuscriptchange}
  ```
- **特殊证据宏调用规范**：
  - **纯有据澄清、正文零改动（`report_only` 或 `clarified_no_edit`）**：在完整 6 步澄清 `response` 后紧接 `\NoChangeNeeded{No manuscript edit required; the five-seed protocol is already stated verbatim in Section 4.1, Page 6, Lines 210--215.}`（严禁漏写动作框导致 `RL-7 unpaired-unit` 报错）；
  - **未改上下文对照引用**：在 `manuscriptchange` 内需要引用紧邻未改动的黑字原句作上下文时，用 `\begin{contextexcerpt}...\end{contextexcerpt}`；
  - **内嵌修订矢量图/新图**：`\ChangeFigure[0.88\linewidth]{assets/fig3_updated.pdf}{Exact figure caption matching the revised manuscript.}{fig:rev-ablation}`；
  - **内嵌终版 PDF 高清局部裁剪截图**：先用 `pdf-render-pages --dpi 300` 从编译好的标蓝对比稿或洁净终稿渲染裁剪（宽度 `>= 600` px，存放入 `work/09-revisions/response-letter/assets/`），再调用 `\ChangeScreenshot[0.96\linewidth]{assets/eq4_crop.png}{Cropped view of revised Section 3.2 (Page 4) in the marked manuscript.}`。**严禁传入不存在的图片路径触发灰框（`RL-11 missing-evidence-image` 硬拦截），严禁残留 `example-*.png` 样板名**！

### 5.3 四端零色差「纯蓝 `RGB(0,0,255)` + 深橙 `RGB(230,97,0)`」双色协同规则
1. **统一色值与优先级锁**：
   - **已确认修订与正式回复**：标蓝对比稿（`revisionblue`）与审稿回信（`ResponseBlue`）统一锁定为标准纯蓝 **`RGB(0,0,255)`**；
   - **待作者确认/补料槽位**：洁净稿、标蓝对比稿与审稿回信统一使用 `\authorcheck{TBD: [REQ-XX] 具体说明}`，渲染为粗体深橙色 **`RGB(230,97,0)` `[TBD: [REQ-XX] 具体说明]`**。
   - **防双重前缀铁律**：内置宏体定义为 `[#1]`（而非 `[TBD: #1]`），因此调用端统一写 `\authorcheck{TBD: ...}`，渲染结果恰好为单层 `[TBD: ...]`；布尔锁 `\ifAPSInAuthorCheck` 保证即使 `\authorcheck{...}` 嵌套在外层纯蓝 `\apsrev{...}`、`apsrevblock`、`response` 或 `revisedexcerpt` 内部，内层深橙色也会 `100%` 覆盖外层蓝色醒目跳出，闭合后自动弹栈恢复纯蓝！
2. **双端摘录同步铁律**：若某处修订段因等待作者补填真实数字而含有 `\authorcheck{TBD: ...}`，复制到回信 `\begin{revisedexcerpt}` 时**必须原样保留该 `\authorcheck{TBD: ...}`**——这既保证 `response-letter-lint` 的 `RL-9` 摘录逐字核验与 `marked-manuscript verify` 的剥蓝词法恒等双双通过，又让 `stage-deliverable --mode paper-revision` 同时捕获论文端与回信端的精确行号写入 `deliverables/revision-delivery.md`。

---

## 六、8 大质量审计红线与 `response-letter-lint`（`RL-1..RL-12`）门禁映射

交卷前必须同时通过以下 **8 大语义与排版红线审查**及纯 Node 确定性子命令 `response-letter-lint`（60KB 负载 `< 100 ms`）：

| 审计红线维度 | 人工/白盒必查要点（`@revision-checker` & `@latex-checker`） | 对应 `response-letter-lint` 引擎与阻断码 |
| :--- | :--- | :--- |
| **1. 覆盖率审计**<br>(`Coverage`) | 每条编辑与审稿意见逐字原样保序；复合意见逐子问作答；正面表扬与小笔误均有回复；**禁静默合并、禁用 *"See Reviewer 1"* 替代本条自包含回答** | **`RL-7`** (`coverage-response-count`, `coverage-action-count`, `unpaired-unit`, `orphan-response-file`) + **`RL-12`** (`contract-coverage-gap`) |
| **2. 说服力审计**<br>(`Persuasion`) | 首句实质句直答立场；先讲科学机理与证据再列改稿动作；答中 `underlyingDoubt`；创新性争议具备 5 列差分表、7 步链与 `why it matters`；异议有科学原则 | **`RL-8`** (`one-word-brushoff` [**error**], `thanks-only` [**error**], `thin-response` `<140` chars [warning]) |
| **3. 证据与诚信审计**<br>(`Evidence & Integrity`) | 每个数字匹配源码/CSV/正文真值；无虚假“已补做实验”；对比预算公平透明；统计措辞匹配检验；增引文献真实未撤稿；**未偷删负面/退化结果，无偷懒假 `\authorcheck` 挖空** | 配合 `manuscript-lint` 数值对账、`bib-audit --require-retraction-check` 与 `@revision-checker` 真值核查 |
| **4. 论文—回信同步**<br>(`Synchronization`) | 每句 `we have added/revised` 对应真实改动；`Section/Page/Lines/Fig/Tab/Eq` 基于终稿固定分页；`revisedexcerpt` 逐字一致；跨审稿人承诺无自相矛盾；六位面口径统一 | **`RL-9`** (`empty-excerpt`, `excerpt-mismatch`) + **`RL-10`** (`page-out-of-bounds`, `dangling-manuscript-ref` `??`) |
| **5. 作者口吻与零溯源**<br>(`Provenance`) | 纯第一人称 `we`；零 AI/LLM/prompt/agent/task 起草话术；零内部账本文件名；零本机路径；零裸 `TODO/TBD/FIXME/PLACEHOLDER`；零漏填 `\Set*` 或空 `[位置]` | **`RL-1`** (`unresolved_authorcheck`：`--strict-submission` 阻断) + **`RL-2`** (`placeholder`, `missing-metadata`, `missing-location`) + **`RL-3`** (9 类中英 AI 溯源 + `workflow-leak`) + **`RL-4`** (`local-path`) |
| **6. 同侪语气审计**<br>(`Peer Tone`) | 平视冷静学者口吻；零指责审稿人误读/漏读；零 `obviously/trivially/clearly wrong/unfair`；零催提分/改推荐结论；零连续复读开场白 | **`RL-6`** (`reviewer-blame` [**error**], `score-pressure` [**error**], `dismissive` [warning], `repetitive-opening` [warning]) |
| **7. 时态与承诺边界**<br>(`Tense & Commitment`) | 已完成修订统一用 `we have revised/added/clarified/corrected`；将来时仅限明确声明在当前返修范围外的后续研究；每项承诺均有实体落盘产物 | **`RL-5`** (`future-revision`：拦截 `we will add/revise/...` 及中文空头改稿承诺) |
| **8. LaTeX 与视觉版面**<br>(`LaTeX & Visual`) | 黑/纯蓝/深橙三色语义统一；跨页 `tcolorbox` 表格保持纯蓝；图与图题 `minipage` 同页不断裂；100% 缩放截图清晰无灰框；XeLaTeX 双遍编译目录页码准确 | **`RL-11`** (`missing-evidence-image` [**error**], `dummy-template-image` [**error**], `low-res-screenshot` `<600px` [warning]) + `log-audit` + 300 DPI PNG 巡检 |

### 标准审计 CLI 调用模板
```text
# 日常闭环核验（记录受控橙色 \authorcheck 行号，拦截其余一切 RL-2..RL-12 违规）：
node "<plugin-root>/hooks/paper-tools-cli.mjs" response-letter-lint --cwd "<project-cwd>" \
  --response work/09-revisions/response-letter \
  --revised-tex-dir work/09-revisions/working-copy \
  --revised-log work/07-latex/pass-b/build/main.log \
  --contract work/09-revisions/revision-contract.json \
  --out work/09-revisions/audit/response-lint.json --pretty

# 正式投稿封板门禁（额外强制橙色 \authorcheck 100% 清零，任一残留即 exit 1 阻断）：
node "<plugin-root>/hooks/paper-tools-cli.mjs" response-letter-lint --cwd "<project-cwd>" \
  --response "<deliverable-revision-dir>/response-to-reviewers" \
  --revised-tex-dir "<deliverable-revision-dir>" \
  --revised-log work/07-latex/pass-b/build/main.log \
  --contract work/09-revisions/revision-contract.json \
  --strict-submission --pretty
```
