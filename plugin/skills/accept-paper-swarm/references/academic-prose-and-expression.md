# 英文学术散文表达、去 AI 汇报腔与微观论证实战规范（Academic Prose & Expression）

本手册供 `style-builder`、`style-checker`、`draft-writer`、`draft-checker`、`deai-checker`、`paper-reviser` 与 `revision-checker` 按职责挂载查阅。核心目标：**根除 LLM 常见的标点破绽、乙方汇报腔、代码审计腔与机械广播体操节奏，写出符合顶刊/顶会人类学者语感的克制严谨散文**。

路径推导约定：本文件位于 `<plugin-root>/skills/accept-paper-swarm/references/academic-prose-and-expression.md`（向上三级目录即为 `<plugin-root>`）。终端运行静态检查一律使用推导出的绝对路径，禁止裸引宿主环境变量：

```bash
node "<plugin-root>/hooks/paper-tools-cli.mjs" manuscript-lint --cwd "<project-cwd>" --tex <target> --pretty
```

---

## 1. 英文学术表达十大硬禁令与正反例对照（对齐 `manuscript-lint` M1–M7）

| # | 禁令与机器规则码 | 典型违规反例（Bad — 直接打回） | 人类顶会学者正例（Good — 自然严谨） | 豁免边界（零误伤） |
| :--- | :--- | :--- | :--- | :--- |
| **1** | **禁叙述正文破折号**（`M1` `error`） | `Our encoder drops redundant tokens --- a design that halves latency --- before attention.` | `Our encoder drops redundant tokens before attention, which halves inference latency.` | 复合词连字符 `end-to-end`、数学减号 `$-x$`、数值/页码区间 `3--5`、表格空值占位 |
| **2** | **禁正文粗体强调与斜体假编号**（`M2` `error`） | `\textit{First,} we achieve \textbf{strong accuracy} via \underline{dual gating}.` | `First, dual gating improves accuracy across all evaluated graph benchmarks.` | 章节/段落标题命令、表格最优值 `\textbf{}` 与次优值 `\underline{}` |
| **3** | **禁解释性长括号与嵌套/堆叠括号**（`M3` `error/warn`） | `We apply spectral filtering (which suppresses noise (especially on heterophilic edges)) (Sec. 3.2).` | `As detailed in Section~\ref{sec:filter}, we apply spectral filtering to suppress high-frequency noise on heterophilic edges.` | **仅限 3 类白名单**：①缩写首展 `Graph Neural Networks (GNNs)`；②简短 `e.g.,` / `i.e.,`；③数学符号、公式引用 `Eq.~(2)`、子图 `(a)` |
| **4** | **禁散文装饰箭头与符号代造句**（`M4` `error`） | `Coarse pruning -> fine reranking + residual fusion yields higher recall.` | `Combining coarse pruning with fine reranking and residual fusion improves recall.` | 数学环境 `$x \to y$`、代码块、正式术语 `train/test` 与 `input/output`、表头 `↑/↓` |
| **5** | **禁英文非正式口语缩略**（`M5` `error`） | `The auxiliary branch doesn't update the backbone, so it won't inflate memory.` | `The auxiliary branch does not update the backbone and therefore avoids extra memory overhead.` | 数据集原始对话样本或明确带引号的自然语言语料示例 |
| **6** | **禁 ASCII 直双引号与硬编码图表号**（`M6` `warn/error`） | `As shown in Figure 2, the "hard" negatives dominate Section 3.` | `As shown in Figure~\ref{fig:hard-neg}, ``hard'' negatives dominate Section~\ref{sec:method}.` | `\includegraphics` / `\url` 参数；引述他文图表如 `Table 2 of \citet{kipf2017semisupervised}` |
| **7** | **禁数学公式斜体裸写多字母算子**（`M7` `error`） | `$\alpha = softmax(QK^\top / \sqrt{d}), \quad z = layernorm(h)$` | `$\alpha = \operatorname{softmax}(QK^\top / \sqrt{d}), \quad z = \operatorname{LayerNorm}(h)$` | `\operatorname{}`、`\mathrm{}`、`\text{}`、标准宏 `\log/\exp/\min/\max` 及上下标文本 `_{\mathrm{mse}}` |
| **8** | **禁碎片化「短标签：一句解释」周报体**（`D4` `error`） | `\item \textbf{Efficiency:} Our kernel runs fast.` 或连续三行 `Module A: encodes X.` | `\item We design a block-sparse kernel that reduces wall-clock decoding latency by $28\%$ on $32$K contexts (Table~\ref{tab:lat}).` | 附录超参数字典表或标准算法框图的 `Input:` / `Output:` 声明 |
| **9** | **禁机械排比、串烧括注与空泛废话** | `With the rapid development of AI... Moreover, X... Furthermore, Y...` | 开篇首句直入具体技术瓶颈；段间靠因果与指代衔接；删掉无增量信息的段尾口号与章节路标废话。 | 有真实因果或时空递进关系的精简列举 |
| **10** | **禁模糊裸指代、丢中心词与名词硬堆** | `This improves performance. Increasing the trainable from 4 to 8 fixes graph node neighborhood feature aggregation bottleneck.` | `This variance-reduction penalty reduces test error. Increasing the number of trainable layers from $4$ to $8$ alleviates the bottleneck in aggregating multi-hop neighborhood features.` | 前文唯一单数先行词零歧义场景 |

---

## 2. 去汇报腔 / 去审计腔 / 去补丁腔五维诊断对照（对齐 `D1–D5`）

写手与修稿员必须全程锚定**第一人称人类学者身份（`We` = 提出科学问题、设计机制、推导边界并解释实验规律的研究者）**，严禁把内部任务卡或审稿工单演成正文台词：

### 2.1 `D1–D4` 身份跑偏与结构性 AI 腔改写范式

```latex
% ❌ BAD (D1 乙方交差汇报腔 + D2 代码审计单腔):
% Below is a breakdown of our key takeaways. Upon inspecting the source code and
% verifying against the CSV logs, we confirm that loss L2 applies stop-gradient at tau=0.07.

% ✅ GOOD (第一人称研究者直陈设计意图与实验规律):
To prevent representation collapse without backpropagating into the target branch,
we apply a stop-gradient operator to the target projection and fix the temperature at $\tau = 0.07$.
```

```latex
% ❌ BAD (D3 提示词复读与生硬免责补丁腔 + M1 破折号):
% To address potential reviewer concerns --- rather than overclaiming universal scalability ---
% this result should not be over-interpreted as holding beyond 10M edges.

% ✅ GOOD (自然学术条件句直接交代成立边界与开放方向):
On homophilic benchmarks up to $10^7$ edges, the sparse solver matches exact message passing
within $0.2$ pp while halving peak memory; extending it to dynamic billion-edge streams remains open.
```

```latex
% ❌ BAD (实验章“读表播音员/报菜名流水账” + D4 口号收尾):
% On Cora, GCN gets 81.5%, GAT gets 83.0%, and Ours achieves 85.4%.
% Furthermore, on CiteSeer, GCN gets 70.3%, GAT gets 72.5%, and Ours gets 74.8%.
% Overall, these results underscore the effectiveness and superiority of our holistic framework.

% ✅ GOOD (观察对比规律 -> 机制成因归因 -> 边界/退化点剖析):
Across homophilic citation graphs (Table~\ref{tab:main}), decoupling structural smoothing from
channel mixing consistently outperforms coupled baselines by $2.3$--$2.4$ pp. The largest margin
emerges on sparser graphs such as CiteSeer, where degree-normalized gating prevents isolated
nodes from over-smoothing. On the strongly heterophilic Actor graph, however, our accuracy trails
specialized signed-edge models by $0.6$ pp, reflecting the local smoothness prior in Eq.~\eqref{eq:prior}.
```

### 2.2 `D5` 60+ 项学术重灾区 AI 塑料指纹词库与平实替换表

- **阻断级重灾词（`error` — 正文零容忍）**：
  - *动词与短语*：`delve` / `delves` / `delving into`, `unleash`, `revolutionize`, `spearhead`, `pave the way`, `shed light on`, `embark on`
  - *空洞隐喻名词*：`tapestry`, `in the realm of`, `intricate interplay`, `game-changer`, `silver bullet`, `paradigm shift`, `testament to`, `beacon of`, `uncharted territory`, `watershed moment`
  - *浮夸修饰组合*：`meticulously`, `groundbreaking`, `synergistic`, `paradigm-shifting`, `seamless integration`, `seamlessly integrates`, `holistic framework`, `overarching goal`, `multifaceted nature`
- **高频塑料预警词（`warning` — 无实据支撑时一律替换为具体技术词）**：
  - *泛化动词*：`underscore` ($\to$ `indicate / show`), `harness` ($\to$ `use / exploit`), `foster` / `bolster` ($\to$ `improve / strengthen`), `garner` ($\to$ `attract / receive`), `catalyze` ($\to$ `accelerate / enable`)
  - *虚胖形容词/量词*：`pivotal`, `seamless`, `seamlessly`, `multifaceted`, `overarching`, `holistic`, `cornerstone`, `paramount`, `myriad of` ($\to$ `many`), `plethora of` ($\to$ `diverse`), `at the forefront of`, `noteworthy`, `remarkable`
- **连接副词密度红线（`D4`）**：单文件句首万能过渡词（`Furthermore, / Moreover, / Additionally, / Crucially, / Importantly, / Notably,`）出现总数 **`>= 4` 且占总句数比例 `>= 0.25`**（或连续 `>= 3` 个自然段同构起首）即触发密度告警。

---

## 3. 五步微观论证链、相关工作对比句法与「反机械填槽」铁律

### 3.1 段落级五步微观论证链
任何核心技术论述单元遵循五步因果推进（**先动机，后符号**）：
1. **具体问题（Concrete Problem）**：锚定输入输出与任务场景，砍掉“近年来深度学习飞速发展”式宏大开场；
2. **已有不足（Specific Prior Limitation）**：指明现有代表路线在**何种具体条件**下因何失效；
3. **本文改变（Specific Change）**：先给直观设计动机，再在首次使用处定义数学符号与输入→输出运算；
4. **实测/理论证据（Grounded Evidence）**：绑定具体定理编号或实验表指标差值；
5. **成立范围（Valid Scope）**：交代前提条件、计算开销或适用边界。

### 3.2 Related Work 分组演进与点名对比最接近工作
- **严禁按年份记流水账**（禁写 `Author A (2021) proposed X. Author B (2022) proposed Y.`）：必须按**核心假设、技术路线或瓶颈成因**分簇比较。
- **最接近工作（Closest Prior Work）正面点名对比**：每条路线末尾必须写清已有方法的共同局限，并对最接近工作做具象操作级区分：
  - 推荐句式：`While \citet{closest2024} also exploits low-rank projections, it recomputes the basis at every step ($O(Td^2)$); in contrast, we amortize subspace tracking across epochs and bound drift via Proposition~\ref{prop:drift}.`
- **慎用全称否定**：写 `Prior studies ignore X` 前必须核实全部文献卡；无十足把握时收窄为 `Representative methods~\citep{a,b} primarily optimize A, leaving B under-explored under budget constraint C.`

### 3.3 句式骨架仅作可选参考（Anti-Slot-Stuffing 铁律）
- `writing-standard.md` 与 `terminology-glossary.json` 中的 `phrase_skeletons` **仅作语感参考，严禁死板填槽或考核骨架命中率**！
- **取消一切机械形式定额**：不设固定段数、不设每段固定 4–5 句；词数预算上限用于防超页，下限以“把论证链讲透且零车轱辘话”为准，**严禁为凑够词数下限反复重述同一动机**。

---

## 4. 摘要与正文双作用域独立缩写状态机规则

并行写稿最易出现“缩写未展开裸用”或“五章各展开一遍”，全集群严格执行以下状态机契约（由 `manuscript-lint --task-card` 自动核查）：

1. **双独立作用域（`Abstract` $\perp$ `Body`）**：
   - `\begin{abstract}...\end{abstract}`（或 `sec-00-abstract.tex`）与正文其余章节作为**两个完全独立的状态机**运行；
   - **摘要中展开过绝不抵扣正文首次展开**！若非通用缩写在摘要与正文中均出现，必须在摘要首次出现处展开一次，并在正文指定的首展章节再次完整展开一次；摘要中仅出现 `1` 次的概念直接写全称，不在摘要造缩写。
2. **唯一正文首展锁（`acronym_registry`）**：
   ```json
   "acronym_registry": [
     { "acronym": "SGC", "full_name": "Spectral Graph Calibration", "first_expand_in": "sec-01-intro" }
   ]
   ```
   - **首展章（`sec-01-intro`）**：首次出现必须写 `Spectral Graph Calibration (SGC)`，本章后续只写 `SGC`（二次展开触发 `duplicate_expansion` `error`）；
   - **其余并行章（`sec-02..05`）**：直接写 `SGC`，**严禁再次写括号全称展开**！
3. **通用白名单与禁一次性废缩写**：`GPU, CPU, TPU, RAM, API, URL, PDF, CSV, JSON, RGB, FPS, FLOPs, OOM, IID, SOTA, LLM, NLP, CNN, RNN, GNN, MLP, GCN, GAT, VAE, GAN, SGD, Adam, AdamW, ReLU, GELU, BERT, GPT, CLIP, ViT, ResNet, BLEU, ROUGE, RMSE, MAE, MSE, PPL, FID, AUROC` 等公认词直接裸用免展开；某作用域内总计仅出现 `1` 次的术语保留英文全称，禁造 `single_use_acronym`。

---

## 5. 数学排版细节与地道学术动词搭配速查

1. **字形与公式句读**：标量斜体 `$x, N$`；向量粗体 `$\mathbf{x}, \boldsymbol{\theta}$`；矩阵粗体大写 `$\mathbf{W}$`；集合花体 `$\mathcal{D}$`；数域/期望空心体 `$\mathbb{R}^d, \mathbb{E}_{x \sim p}[\cdot]$`；多字母算子一律正体 `\operatorname{softmax}`、`\operatorname{argmin}`、`\mathrm{KL}`。**仅对后文被 `\eqref/\cref` 引用的公式编号**（其余用 `equation*` 或 `\nonumber`）；陈列公式末尾按句子语法带 `,` 或 `.`，后接顶格小写 `where`。
2. **伪代码唯一宏包**：全稿在 `algorithm + algpseudocode` 与 `algorithm2e` 中严格择一，严禁混载。

| 语义场景 | 禁用生硬/塑料/越界词 | 推荐地道学术动词搭配（Collocations） |
| :--- | :--- | :--- |
| **陈述实验观测结果** | `prove`, `guarantee`, `undeniably confirm`, `underscore` | `demonstrate under [setting]`, `indicate that`, `empirical results show`, `align with` |
| **探讨未受控验证的内部机理** | `this proves X causes Y`, `undoubtedly stems from` | `we hypothesize that`, `this gain may stem from`, `suggesting that [X] mitigates [Y]` |
| **陈述带严格证明的数学命题** | 漏写假设裸称 `always optimal` | `Under Assumptions 1--2, Theorem~\ref{thm:1} establishes / proves that ...` |
| **描述模块组合与参数化** | `harness`, `unleash`, `seamlessly integrate` | `incorporate [A] into [B]`, `couple [A] with [B]`, `parameterize [f] via`, `condition [g] on` |
| **描述缓解退化或分摊开销** | `eradicate`, `completely solve`, `silver bullet` | `alleviate`, `mitigate`, `attenuate`, `amortize preprocessing cost across`, `bound growth` |

---

## 6. 段落呼吸感、反“广播体操节奏”与交卷前 8 项自检清单

### 6.1 打碎对称排比与模块标签堆叠（Before vs. After）

```latex
% ❌ BAD (滥用 Not only...but also... + 连续 We 起首 + 同段堆叠全称/缩写/别名/口号):
% Not only does our Dynamic Spectral Router (DSR) filter noisy edges, but it also preserves
% global topology. We design DSR as a plug-and-play frequency gate. We further equip this
% adaptive graph denoiser with degree scaling. We show that our superior DSR module works well.

% ✅ GOOD (长短句交错 + 前宾后主自然衔接 + 唯一主名称固定复用):
Dynamic Spectral Routing (DSR) suppresses high-frequency edge noise without severing long-range
paths. Specifically, DSR rescales each message weight by the endpoint degree ratio before
channel projection, preventing hub nodes from dominating sparse neighborhoods. Table~\ref{tab:ablation}
shows that removing this degree scaling degrades accuracy by $1.9$ pp on Chameleon.
```

### 6.2 写手与修稿员交卷前 8 项文风必过自检
- [ ] **身份纯正**：全文 `We` 100% 处于研究者视角，零 `in this report / key takeaways / verified against logs` 汇报或审计句（`D1/D2 = 0`）。
- [ ] **零补丁腔**：收窄范围或写局限全部采用自然学术条件句，零 `to address reviewer concerns / should not be over-interpreted as`（`D3 = 0`）。
- [ ] **标点干净**：叙述散文零破折号 `— / --- / \textemdash`、零嵌套解释括号、零装饰箭头 `->`、零口语缩略 `don't`、零直双引号 `"..."`（`M1, M3–M6 = 0`）。
- [ ] **强调克制**：叙述散文零额外 `\textbf{}` / `\underline{}`、零 `\textit{First,}` 斜体假编号、零 `\item \textbf{Tag:}` 周报体（`M2, D4 = 0`）。
- [ ] **算子正体**：所有多字母数学算子均已包裹 `\operatorname{...}` 或 `\mathrm{...}`，无 `$softmax(x)$` 裸斜体（`M7 = 0`）。
- [ ] **缩写合规**：`Abstract` 与 `Body` 各自独立首展，严格对齐 `acronym_registry.first_expand_in`，零二次展开、零一次性废缩写。
- [ ] **实验有洞察**：实验段落零连续 3 句“读表报菜名”，每段均含对比规律、机制成因与边界/退化剖析。
- [ ] **指代与塑料词清零**：跨句 `This / Such` 均带具体中心名词，60+ AI 塑料高频词已替换为精确技术动词（`D5 = 0`）。

