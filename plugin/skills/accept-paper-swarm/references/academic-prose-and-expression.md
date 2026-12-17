# 英文学术散文表达、标点洁净度、全稿一致性与去 AI 汇报腔实战规范（Academic Prose & Expression · v1.6.0）

本手册为全集群英文学术文风与标点符号**唯一真值源**（默认覆盖**模式 A 写新稿 + 模式 E 改论文**、**主稿 + 《补充材料 / 独立附录》**），供 `style-builder`、`style-checker`、`outline-planner`、`critic-checker`、`draft-writer`、`draft-checker`、`deai-checker`、`paper-reviser` 与 `revision-checker` 挂载查阅。

路径推导约定：本文件位于 `<plugin-root>/skills/accept-paper-swarm/references/academic-prose-and-expression.md`（向上三级即为 `<plugin-root>`）。终端运行静态检查一律使用推导出的绝对路径，禁止裸引宿主环境变量：

```bash
node "<plugin-root>/hooks/paper-tools-cli.mjs" manuscript-lint --cwd "<project-cwd>" --tex <target> [--consistency-lock <lock.json>] [--baseline-profile <profile.json>] --pretty
```

---

## 1. 正文标点洁净度与十大表达硬禁令（对齐 `manuscript-lint` `M1–M9` & `D4`）

> **核心原则**：严禁拿圆括号 `(...)`、方括号 `[...]` 和斜杠 `/` 当“偷懒塞实验数据、区间、备注与拼词的筐”！所有实验指标与机制条件一律织入结构清晰、句式自然交替的英文学术从句。

| # | 禁令与机器规则码 | 典型违规反例（Bad — 直接阻断打回） | 人类顶刊学者正例（Good — 自然平实直述） | 唯一合法保留白名单（零误伤边界） |
| :--- | :--- | :--- | :--- | :--- |
| **1** | **禁叙述正文破折号**（`M1` `error`） | `Our encoder drops redundant tokens --- a design that halves latency --- before attention.` | `Our encoder drops redundant tokens before attention, which halves inference latency.` | 复合词连字符 `pre-screening`、数学减号 `$-x$`、数值/对偶短横 `10--30`、表格空值占位 `---` |
| **2** | **禁正文粗体强调与斜体假编号**（`M2` `error`） | `\textit{First,} we achieve \textbf{strong accuracy} via \underline{dual gating}.` | `First, dual gating improves accuracy across all evaluated graph benchmarks.` | 章节/段落标题宏、表格最优值 `\textbf{}` 与次优值 `\underline{}` |
| **3** | **圆括号三大白名单：禁括号塞统计数据/算式/连环 `e.g.`**（`M3_prose_data_parens` / `M3_prose_paren_density` `error`） | `Our solver dominates all baselines (rank 1.45, p < 0.01, W/T/L = 24/4/2) with low error ($85.4 \pm 0.3\%$) and seven operators (3+3+1=7) (e.g., mutation) (e.g., crossover).` | `Our solver achieves a top mean rank of $1.45$ at $p < 0.01$, recording $24$ wins, $4$ ties, and $2$ losses while reaching $85.4 \pm 0.3\%$ accuracy across the seven combined mutation, crossover, and local-search operators.` | **严格仅限 3 类白名单**：<br>① 数学公式函数参数与运算分组 `$f(x)$`、`$(a+b)/c$`；<br>② 标准交叉引用与枚举号 `Eq.~(12)`、`\eqref{...}`、`Figure~10(a)`、`(i)`–`(iv)`；<br>③ 全稿唯一首次英文缩写展开 `Function Evaluations (FEs)`（`Abstract` 与 `Body` 各最多 1 次） |
| **4** | **禁散文与表内方括号写区间或备注**（`M3_prose_square_brackets` `error`） | `The effect size has a 95\% CI [-0.32, +0.49] over normalized inputs [0, 1] [#1 tie].` | `The effect size spans a $95\%$ confidence interval from $-0.32$ to $+0.49$ over normalized inputs $z \in [0, 1]^D$, tying for first rank.` | **仅限 2 类**：① `\cite*` 文献引用与 LaTeX 宏语法可选参数；② 纯数学模式内的定义域或期望算子 `$z \in [0, 1]^D$`、`$\mathbb{E}[X]$` |
| **5** | **禁斜杠偷懒拼词与装饰箭头代造句**（`M4_prose_slash_abuse` / `M4` `error`） | `Balancing exploration/exploitation and precision/speed via coarse pruning -> fine reranking.` | `Balancing exploration and exploitation as well as precision and speed by coupling coarse pruning with fine reranking.` | 领域固定公认复合缩写 `W/T/L`、`I/O`、`and/or`、`TCP/IP`、`CI/CD`、`DC/DC`、`train/val/test`、URL/路径及表头除号单位 `/ A`、`/ \mu s` |
| **6** | **禁英文非正式口语缩略**（`M5` `error`） | `The auxiliary branch doesn't update the backbone, so it won't inflate memory.` | `The auxiliary branch does not update the backbone and therefore avoids extra memory overhead.` | 数据集原始自然语言样本或带引号的语料引文 |
| **7** | **禁 ASCII 直双引号与硬编码图表号**（`M6` `warn/error`） | `As shown in Figure 2, the "hard" negatives dominate Section 3.` | `As shown in Figure~\ref{fig:hard-neg}, ``hard'' negatives dominate Section~\ref{sec:method}.` | `\includegraphics` / `\url` 参数；引述他文图表如 `Table 2 of \citet{kipf2017semisupervised}` |
| **8** | **禁数学公式斜体裸写多字母算子**（`M7` `error`） | `$\alpha = softmax(QK^\top / \sqrt{d}), \quad z = layernorm(h)$` | `$\alpha = \operatorname{softmax}(QK^\top / \sqrt{d}), \quad z = \operatorname{LayerNorm}(h)$` | `\operatorname{}`、`\mathrm{}`、`\text{}`、标准宏 `\log/\exp/\min/\max` 及正体角标 `_{\mathrm{rms}}` |
| **9** | **禁算法名乱套 `\texttt` 与单双连字符分裂**（`M8_entity_font_and_hyphen_consistency` `error`） | 同稿混写 `\texttt{AdamW}` 与正体 `AdamW`；混写 `$1$-NN` 与 `1-NN`；混写 `I-V` 与 `I--V`、`Vargha-Delaney` 与 `Vargha--Delaney`。 | 算法/模型名全稿统一正体 `AdamW`；复合定语统一 `1-NN`；对偶物理量与双人姓氏统一双连字符 `I--V`、`Vargha--Delaney`。 | 真实源码函数标识符、CLI 标志或文件路径（如 `lstlisting`、`\url`、`\path`） |
| **10** | **禁「短标签：一句解释」周报体与全章节词数越界**（`D4` / `M9_section_word_envelope` `error/warn`） | `\item \textbf{Efficiency:} Fast.`；写新稿突破 6 大章三级预算上限或严重漏写；返修突破首尾章 `±15%` / 其余正文章 `±25%` 包络。 | 连续连贯学术散文；写新稿严守 6 大章三级动态预算，返修严守 `baseline-profile.json` 全章节比例锁（`Abstract/Conclusion ±15%`，其余正文章 `+25% / -25%`）。 | 附录/`companionTargets[]`《补充材料》物理隔离不计入主稿词数；合同 `allowSectionWordExpansion` / `chapterWordOverrides` 显式授权的节 |

---

## 2. 去数据括号后的多样化自然学术从句替换库（严防机械同构！）

把实验统计量从圆括号 `(mean ± std, rank, p-value, W/T/L)` 解放出来时，**绝对禁止连续 3 句机械重复同一个 `with ...` 介词短语**！必须根据语义逻辑灵活交替以下 7 类地道学术句法：

| 语义关系 | 推荐多样化句法结构（交替使用） | 规范学术示例（零数据括号） |
| :--- | :--- | :--- |
| **主指标 + 离散度** | `achieving / reaching X ± Y on Z` | `\methodname{} reaches $94.6 \pm 0.4\%$ accuracy on Cora, outperforming GAT by $1.6$ pp.` |
| **排名 + 显著性检验** | `attaining a mean rank of R, which is significant at p < ...` | `Across all $30$ functions, our solver attains the best Friedman rank of $1.62$, with Wilcoxon $p < 0.01$ against every peer.` |
| **胜平负（W/T/L）分布** | `recording W wins, T ties, and L losses against ...` | `Relative to L-SHADE, the dual-stage screen records $22$ wins, $6$ ties, and $2$ losses.` |
| **置信区间 / 波动范围** | `spanning from A to B` / `ranging between A and B` | `The paired effect size spans a $95\%$ confidence interval from $+0.18$ to $+0.46$.` |
| **精度与开销双指标权衡** | `yielding X while reducing / maintaining Y at ...` | `Subspace pruning reduces wall-clock runtime to $18.4$ ms while preserving $99.2\%$ of the exact-solve accuracy.` |
| **算式构成 / 预算拆解** | `comprising A, B, and C for a total of N ...` | `Each generation evaluates $30$ global candidates and $6$ local refinements, totaling $36$ function evaluations.` |
| **举例阐释（替代 `(e.g., ...)`）** | `such as A and B` / `for instance, when ...` / `notably on ...` | `The margin widens on multimodal landscapes such as $F_8$ and $F_{12}$, where local basins trap greedy baselines.` |

---

## 3. 《全稿统一词典》（`consistency-lock.json`）：单双连字符 `-`/`--` 与正体专名规范

并行执笔或跨章返修前，必须由 `outline-planner`（Mode A）或 `critic-checker`（Mode E Wave 1，经总控 `revision-init --consistency-lock` 封印为 TCB）锁定 `consistency-lock.json` 六大唯一映射，全稿与《补充材料》100% 同步执行：

### 3.1 单连字符 `-` vs 双连字符 `--` vs 数学减号 `$-$` 全稿统一表

| 符号形态 | LaTeX 源码写法 | 适用语法场景 | 标准正例（Canonical） | 严禁混用的分裂反例（`M8` 阻断） |
| :--- | :---: | :--- | :--- | :--- |
| **单连字符**（Hyphen） | `-` | 复合前置定语、数字+缩写定语、前缀词 | `1-NN classifier`, `k-fold`, `pre-screening`, `real-time`, `Track-1 operator`（独立作名词宾语时写 `in Track 1`） | 同稿混写 `$1$-NN`、`1-NN` 与 `1NN`；同语法位混写 `Track 1 operator` 与 `Track-1 operator` |
| **双连字符**（En-dash） | `--` | 数值/页码区间、对偶物理量关系、**双人并列姓氏算法/检验名** | `10--30 runs`, `Lines 142--156`, `I--V` and `P--V` curves, `Vargha--Delaney` $A_{12}$, `Mann--Whitney` test, `Nelder--Mead` simplex | 把对偶物理量或双人姓氏写成单连字符 `I-V`、`P-V`、`Vargha-Delaney`、`Nelder-Mead` 或与 `--` 混用 |
| **数学减号/负号** | `$-$` | 一切负数、减法运算与负指数 | `from $-0.32$ to $+0.49$`, `$10^{-4}$`, `$z - b$` | 在数学模式外裸写 ASCII 短横 `-0.32` 充当负号 |

### 3.2 算法/模型专名正体规则 & 公式正斜体角标规则
1. **正体算法名禁乱套 `\texttt{...}`（`uprightEntityWhitelist`）**：所有对比算法、优化器、神经网络模型与基准测试集名称（如 `AdamW`、`L-SHADE`、`ResNet-50`、`GraphSAGE`）在正文散文与表格中**一律使用标准罗马正体**，严禁部分章节写 `AdamW` 而另一章节写 `\texttt{AdamW}`！`\texttt{...}` 仅限包裹真实源代码函数名、配置键或文件路径。
2. **数学上下标正斜体铁律（`symbolSubscriptMap`）**：代表**数学变量或索引**的角标用斜体（如 `$x_i, h_{t-1}, \mathbf{W}_k$`）；代表**英文单词缩写或物理修饰标签**的角标一律用正体 `\mathrm{...}`（如 `$E_{\mathrm{rms}}, \mathcal{L}_{\mathrm{aux}}, T_{\mathrm{max}}$`，严禁同稿混写 `$E_{rms}$`、`$E_{\text{RMS}}$` 与 `$E_{\mathrm{rms}}$`）。
3. **公共实验环境唯一主讲节（`sharedSetupCanonicalSection`）**：CPU/GPU 硬件型号、操作系统、计时协议与公共随机种子仅在实验设置主节完整陈述一次；后续消融或耗时小节一律用 `under the setup in Section~\ref{sec:setup}` 半句回指，消除跨节复制粘贴模板句。

---

## 4. 去汇报腔 / 去审计腔 / 去补丁腔五维诊断对照（对齐 `D1–D5`）

写手与修稿员必须全程锚定**第一人称人类学者身份（`We` = 提出科学问题、设计机制、推导边界并解释实验规律的研究者）**，严禁把内部任务卡或审稿工单演成正文台词：

### 4.1 `D1–D4` 身份跑偏与结构性 AI 腔改写范式

```latex
% ❌ BAD (D1 乙方汇报腔 + D2 代码审计腔):
% Below is a breakdown of our key takeaways. Upon inspecting src/loss.py and verifying
% against the CSV logs, we confirm that loss L2 applies stop-gradient at tau=0.07.

% ✅ GOOD (第一人称研究者直陈设计动机与算子参数):
To prevent representation collapse without backpropagating into the target branch,
we apply a stop-gradient operator to the target projection and fix the temperature at $\tau = 0.07$.
```

```latex
% ❌ BAD (D3 审稿回应补丁腔 + 免责套话 + M1 破折号):
% As pointed out by Reviewer 2 --- rather than overclaiming universal scalability ---
% in this revised manuscript this result should not be over-interpreted beyond 10M edges.

% ✅ GOOD (自然学术条件句直接交代成立边界与开放方向，零补丁痕迹):
On homophilic benchmarks up to $10^7$ edges, the sparse solver matches exact message passing
within $0.2$ pp while halving peak memory; extending it to dynamic billion-edge streams remains open.
```

```latex
% ❌ BAD (实验章“读表报菜名” + 括号堆数据 + D5 口号收尾):
% On Cora, GCN gets 81.5%, GAT gets 83.0%, and Ours achieves 85.4% (±0.3%, rank 1, p<0.01).
% Overall, these results underscore the superiority of our holistic framework.

% ✅ GOOD (观察对比规律 -> 机制成因归因 -> 边界/退化点诚实剖析):
Across homophilic citation graphs in Table~\ref{tab:main}, decoupling structural smoothing from
channel mixing outperforms coupled baselines by $2.3$--$2.4$ pp, reaching $85.4 \pm 0.3\%$ on Cora
at $p < 0.01$. The largest margin emerges on sparser graphs such as CiteSeer, where degree-normalized
gating prevents isolated nodes from over-smoothing. On the strongly heterophilic Actor graph, however,
accuracy trails signed-edge models by $0.6$ pp, reflecting the local smoothness prior in Eq.~\eqref{eq:prior}.
```

### 4.2 `D5` 高频 AI 塑料指纹词库与平实技术替换表
- **阻断级重灾词（`error` — 正文零容忍）**：`delve` / `delves` / `delving into`, `unleash`, `revolutionize`, `spearhead`, `pave the way`, `shed light on`, `embark on`, `tapestry`, `in the realm of`, `intricate interplay`, `game-changer`, `silver bullet`, `paradigm shift`, `testament to`, `beacon of`, `uncharted territory`, `watershed moment`, `meticulously`, `groundbreaking`, `synergistic`, `paradigm-shifting`, `seamless integration`, `seamlessly integrates`, `holistic framework`, `overarching goal`, `multifaceted nature`。
- **高频预警词（`warning` — 替换为精确动词）**：`underscore` ($\to$ `indicate / show`), `harness` ($\to$ `use / exploit`), `foster` / `bolster` ($\to$ `improve / strengthen`), `garner` ($\to$ `receive`), `catalyze` ($\to$ `accelerate`), `pivotal`, `seamless`, `holistic`, `cornerstone`, `paramount`, `myriad of` ($\to$ `many`), `plethora of` ($\to$ `diverse`)。
- **连接副词密度红线（`D4`）**：单文件句首 `Furthermore, / Moreover, / Additionally, / Crucially, / Importantly, / Notably,` 总数 `>= 4` 且占总句数 `>= 0.25`（或连续 `>= 3` 段同构起首）即告警打回。

---

## 5. 双作用域缩写状态机、全章节双模式字数包络（`M9`）与交卷自检

### 5.1 摘要与正文双独立缩写作用域（`Abstract` $\perp$ `Body`）
- `Abstract` 与正文 `Body` 作为两个独立状态机运行：摘要中展开过绝不抵扣正文首次展开；正文中仅在 `consistency-lock.json` / `acronym_registry` 指定的唯一首展章展开 1 次，后续章节直接用缩写，严禁跨章重复展开；作用域内仅出现 1 次的词直接写英文全称，禁造一次性废缩写（`GPU, CPU, RAM, API, PDF, CSV, LLM, CNN, GNN, MLP, SGD, Adam, AdamW, RMSE, MAE` 等公认词免展开）。

### 5.2 全章节双模式净散文词数包络与三级优先级动态预算（`M9_section_word_envelope` · `AC-160-16..18`）

1. **统一线性净散文统计口径（0 统计漂移铁律）**：
   - `extractBaselineStyleProfile`（生成 `baseline-profile.json`）与 `manuscript-lint` 共用唯一同源线性 $O(N)$ 净散文计数器：仅统计主稿正文章节叙述散文词，自动剥离 `%` 注释、导言区、表格数据环境（`tabular/tabular*/tabularx/longtable/tblr`）与 `\caption`、全部行内/块级数学公式、伪代码与代码块（`algorithm/algorithmic/algpseudocode/algorithm2e/lstlisting/verbatim/minted`）、各级章节标题命令本身及 `\cite*/\ref/\eqref/\cref/\label/\url/\path/\includegraphics/\authorcheck` 宏参数；
   - **附录与《补充材料》物理减重隔离**：`\appendix` 之后的附录、致谢、参考文献区以及独立《补充材料》（`companionTargets[]` / `--companion-tex`）**一律不计入主稿正文章节词数**（但其内部仍照常受 `M3/M4/M8/T3/T4/T11/T12` 标点与图表洁净门禁约束），从而确保将大型详表、完整推导或次要消融分流至《补充材料》/附录是合法有效的减重路径。

2. **首次编写模式（Mode A 初稿/内审）六大标准章三级优先级动态预算（`P1 > P2 > P3`）**：
   - **覆盖全部 6 大标准正文章节**：`abstract`、`introduction`、`related_work`（涵盖 `Related Work(s) / Background / Preliminaries / Literature Review / Prior Work`）、`method`、`experiments`、`conclusion`。
   - **三级瀑布解析（按章独立取最高命中层级）**：
     - **优先级 1（最高）**：用户在 `work/blackboard/author-decisions.json`、`--chapter-budgets`、`work/05-outline/output/section-task-cards.json`（`chapter_word_budgets` / 分片 `word_budget`）中的显式指定，或 `writing-standards/`（`writing-standard.md` / `sections/std-*.md`）定义的章节词数区间；
     - **优先级 2（次高）**：`style-builder` 从核验范文提取并写入 `work/07-latex/venue-profile.json`（`exemplar_chapter_word_ranges`）的范文各章实测统计区间；
     - **优先级 3（兜底默认）**：按 `venue-profile.json`、`\documentclass` 与 `max_main_pages` 自动识别 `journal`（长文期刊档）与 `conference`（8–9 页顶会短文档），套用以下内置双档默认上下限表：

   | 标准章节键 (`chapterKey`) | `journal` 长文期刊档默认 `[minWords, maxWords]` | `conference` 8–9 页顶会档默认 `[minWords, maxWords]` |
   | :--- | :---: | :---: |
   | **`abstract`** | `150 – 250` | `120 – 220` |
   | **`introduction`** | `750 – 1350` | `500 – 950` |
   | **`related_work`** | `650 – 1400` | `400 – 850` |
   | **`method`** | `1100 – 2600` | `850 – 1750` |
   | **`experiments`** | `1500 – 3800` | `1000 – 2300` |
   | **`conclusion`** | `180 – 350` | `130 – 260` |

   - **单分片 vs 全稿合拢双粒度**：多子分片拆章单跑子分片（如 `sec-04a` 配 `--task-card`）时仅按该子分片 `word_budget` 核验（绝不拿整章 `minWords` 误报单个子分片过短）；全稿合拢扫描时按阅读序归并 6 大章逐章核验 `[minWords, maxWords]`。

3. **返修修改模式（Mode E `paper-revision`）全章节固定比例基线包络**：
   - `baseline-profile.json` 完整提取 6 大标准章 `sections` 及按主稿阅读序排列的顶层正文章节全表 `chapters[]`（即使 `Preliminaries` 与 `Related Work` 分立或含自定义顶层章名亦 0 漏管）；
   - **`Abstract` 与 `Conclusion`（首尾精炼脊梁章）**：严格锁在原稿基线词数的 **`±15%`** 以内（保留短节安全 grace 余量，严禁盲目塞细碎实验数）；
   - **`Introduction` 及所有其余正文章节（`Related Work / Preliminaries`、`Method`、`Experiments` 及 `chapters[]` 全部其余顶层正文章）**：统一锁在原稿该章基线词数的 **`+25%` 上限 / `-25%` 下限**以内（既防注水爆页，又防偷删核心推导与负面退化讨论）；
   - **合同专项豁免**：仅当审稿意见确需大幅扩写某章且经作者拍板后，方可在 `revision-contract.json` 中通过 `REQ.allowSectionWordExpansion`（支持标准章键、章节 `slug` 或相对文件名）或顶层 `chapterWordOverrides` 单独豁免/设定有界新上限。

4. **三阶梯度拦截力度与字数冲突前置 A/B/C 选择题（Option-HITL 铁律）**：
   - **超上限** `curWords > maxWords`（无显式豁免）$\to$ **`error`（退出码 `1` 硬阻断）**；
   - **略低于下限** `Math.floor(minWords * 0.75) <= curWords < minWords` $\to$ **`warning`（软预警，提示排查跳步或论证单薄；`--strict-concise` 下为 `error`）**；
   - **严重过短（低于下限超 25%）** `curWords < Math.floor(minWords * 0.75)` $\to$ **`error`（退出码 `1` 硬阻断，拦截严重漏写或违规大段删减）**；
   - **冲突必问 A/B/C 选项**：当审稿扩写要求或必放实验素材体量与某章 `maxWords` 冲突时，严禁硬闯门禁或偷删必答论证，必须上报 `@coordinator` 用 `ask_question` 提供 **A `(Recommended)` 精炼本章正文并将详表/完整证明/次要消融拆入《Supplementary Material / Appendix》守住 `maxWords`** / **B 在合同 `allowSectionWordExpansion`/`chapterWordOverrides` 或任务卡专项有界放宽该章上限** / **C 定向压缩同章次要铺垫或跨节重复实验设置描述（配 `consistency-lock.json` 回指）腾出词数额度** 交作者拍板。

### 5.3 五步微观论证、动词搭配与交卷前 8 项必过自检
- 核心段落遵循 `具体问题 -> 已有方法具体失效条件 -> 本文机制改变（先动机后符号，多字母算子必用 \operatorname{...}） -> 定理/实验差值证据 -> 成立边界与开销`；陈述实验观测用 `demonstrate under [setting] / indicate / show`（禁无证明写 `prove / guarantee`）；未受控机理用 `may stem from / suggest`；严格定理用 `Under Assumptions 1--2, Theorem~\ref{thm:1} proves that ...`。
- **交卷前 8 项必过自检清单**：
  - [ ] 全文 `We` 100% 研究者视角，零汇报腔/审计腔/审稿补丁腔（`D1–D3 = 0`）；
  - [ ] 圆括号 100% 属于三大白名单，**0 个括号塞统计量/排名/均值±标准差/算式/连环 `e.g.`**，句式自然交替不重复（`M3 = 0`）；
  - [ ] 散文与表内 **0 个方括号区间或文字备注**（区间全改 `from A to B`），**0 个斜杠偷懒拼词**（`M3/M4 = 0`）；
  - [ ] 算法/模型名全稿统一正体（零乱套 `\texttt`），单双连字符 `-` vs `--` 与公式角标正斜体 100% 对齐 `consistency-lock.json`（`M8 = 0`）；
  - [ ] 叙述散文零破折号 `---`、零额外粗体/下划线、零口语缩略、零直双引号、多字母算子全正体 `\operatorname{}`（`M1, M2, M5–M7 = 0`）；
  - [ ] **全章节词数合规**：Mode A 符合 6 大章三级动态预算，Mode E 符合首尾章 `±15%` 与其余正文章 `+25% / -25%` 比例锁（`M9` 零 `error`）；
  - [ ] 图表 `\caption` 全部单句零括号零引文，正文无孤立单句表导语、无机械复读标题（`T3 = 0`）；
  - [ ] 主稿与《补充材料》同步跑通 `manuscript-lint` **0 error**。
