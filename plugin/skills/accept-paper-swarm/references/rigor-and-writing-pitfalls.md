# 科学论证严谨性、高频写作通病与四步修稿规范（Rigor & Writing Pitfalls）

本手册浓缩 `paper-rigor` 15 条核心科学逻辑与《论文写作常见问题总结》全部实证准则，供 `asset-organizer`、`asset-checker`、`outline-planner`、`draft-writer`、`draft-checker`、`critic-checker`、`paper-reviser` 与 `revision-checker` 按需挂载。

路径推导约定：本文件位于 `<plugin-root>/skills/accept-paper-swarm/references/rigor-and-writing-pitfalls.md`（向上三级为 `<plugin-root>`）。运行本地 CLI 一律使用推导出的绝对路径：

```bash
node "<plugin-root>/hooks/paper-tools-cli.mjs" <subcommand> --cwd "<project-cwd>" [flags] --pretty
```

---

## 1. 准则金字塔、黄金检查序与双模式洁净边界（`paperBodyPolicy`）

1. **标准优先级金字塔**：
   - **第一优先**：目标期刊/会议当年官方指南与 LaTeX 模板（未定刊时按 `venuePolicy` 自动锚定子领域代表顶会作为 `effective_venue`，并显式区分 `official` 官方硬限 vs `estimated_budget` 估算预算，严禁拿估算预算冒充硬规则乱砍核心推导）；
   - **第二优先**：从参考范文提取的 `writing-standard.md` 与 `author-decisions.json` 作者明确决策；
   - **第三优先**：本手册通用科学严谨性与 `academic-prose-and-expression.md` 表达硬规范。
2. **黄金检查顺序（严禁倒置）**：
   - **第一梯队（定生死）**：`① 新增科学价值是否成立` $\rightarrow$ `② 核心结论实证/证明是否闭合` $\rightarrow$ `③ 基线与总资源比较是否公平`；
   - **第二梯队（查闭环）**：`④ 设计动机真实性、理论假设与代码近似差距、训练/推理可复现细节与适用边界`；
   - **第三梯队（做抛光）**：`⑤ 散文流畅度与版面微调`（润色与排版阶段严禁篡改公式含义、成立前提与原始数值）。
   - 每条核心技术陈述必须同时闭环回答：**What**（操作对象是什么）、**Why**（针对何种具体失效条件而设计）、**Evidence**（绑定哪项定理/实验指标及成立范围）。
3. **双模式受控橙色 `\authorcheck{TBD: ...}` 与 `paperBodyPolicy` 洁净铁律**：
   - **真缺口受控挖空**：遇只有人类作者知道答案的事项，优先在 HITL #1 / #2 合并询问；无反馈或属基金号/邮箱/审批号等细项时，写手**仅限对真实缺失项使用 `\authorcheck{TBD: 具体待填内容}`** 顺畅完稿（由 `stage-deliverable` 与 `manuscript-lint` 自动汇总精确 `file:line` 至 `deliverables/paper-delivery.md`，正式投稿前运行 `--strict-submission` 一键清零阻断检查）。
   - **三大禁令**：① **严禁偷懒假挖空**——凡 `src/`、配置、日志或 CSV 中能查到的超参、硬件或统计量，必须查清写实，偷懒塞 `\authorcheck` 由 `draft-checker` 直接打回；② **严禁裸写** `TODO / FIXME / PLACEHOLDER / 待补` 或泄露 `section-task-cards`、`frozen-metrics`、`actionable-tickets` 等内部流程文件名；③ **向外零粉饰**——真实成立假设、额外计算/显存开销、消融持平或退化结果必须用正常学术语言**坦诚保留在正文**，严禁为消灭审稿批评而偷偷删掉不利数据！

---

## 2. `paper-rigor` 15 条核心科学逻辑、五位面对齐与七节术语溯源

### 2.1 五位面对齐矩阵（逻辑 4）与 3–4 条独立贡献反凑数（逻辑 5）

| 位面 | 必须对齐的「研究对象与任务设定」 | 必须对齐的「主张强度与成立条件」 |
| :--- | :--- | :--- |
| **1. 标题（Title）** | 准确反映真实任务与核心机制（禁把离线代理任务写成通用闭环系统） | 不含无条件最高级或未验证的全场景通吃暗示 |
| **2. 摘要（Abstract）** | 直陈具体瓶颈、核心改变、实测主结果与关键权衡/开销 | 经验提升注明基准范围，不把经验有效写成理论保证 |
| **3. 引言贡献（3–4 条）** | **锁定 3–4 条互不重叠的独立贡献**，每条锚定最接近工作切分继承 vs 新增 | 每条必含「新增什么 + 起何作用 + 对应哪组定理/实验证据」 |
| **4. 主体证据（方法/实验）** | 公式、伪代码、架构图与源码调用链一致；主表与消融覆盖所宣称条件 | 显式区分观察（observed）、推测（may/hypothesize）与证明（proved） |
| **5. 结论（Conclusion）** | 回扣主任务与核心发现，未来工作从本文真实局限引出 | 坦诚保留混合结果与适用边界，禁在结尾塞入正文未测新主张 |

- **贡献凑数三大红线**：① **严禁把同一技术改动按“提出概念 + 设计算法 + 实验验证”拆成 3 条充数**；② **严禁给既有常规组件换花哨新英文名伪装原创（Rebranding）**；③ **严禁拿“在 N 个数据集上做了广泛实验”当独立科学贡献**。

### 2.2 七节专业术语体系与核心机制五步溯源链（逻辑 2 & 8）
1. **七节术语表标准结构**（`terminology-glossary.md`）：`1. 任务与领域术语`、`2. 本文方法与组件命名`、`3. 模型、数据集与评价指标`、`4. 关键符号与复杂定义`、`5. 缩写和易混用法`、`6. 待确认与暂缓使用（pending/rejected）`、`7. 来源简表`。
2. **先查文献再命名**：拟自创模块英文名前先向 `@lit-researcher [query]` 查重；领域已有匹配概念必须沿用原名；无实据支撑的玄学造词一律归入第 6 节 `pending/rejected`，正文退回平实操作描述；同一对象全稿锁死唯一主名称，严禁同段堆叠“全称+缩写+操作别名+宣传口号”。
3. **核心机制五步溯源链**：
   `最接近先验工作 (Closest Prior Work)` $\rightarrow$ `本文沿用部分 (Adopted)` $\rightarrow$ `本文实质改动 (Modified / Proposed)` $\rightarrow$ `真实改动理由（诚实分开：理论要求 / 经验启发式 / 工程取舍）` $\rightarrow$ `源码行号与受控消融证据`。

### 2.3 15 条科学严谨性逻辑全景速查
- **L1 先问题后机制**：引入模块前必先交代既有方法在何种具体条件下失效及后果。
- **L2 术语查重与唯一主名**：沿用公认词，区分 `adopted / modified / proposed`，禁用多套近义名。
- **L3 真实任务 vs 代理任务（Proxy）**：写清输入输出、各阶段可见信息与纳入排除规则，禁拿代理任务冒充完整应用。
- **L4 五位面对齐**：标题、摘要、贡献、主证据、结论范围 100% 同步。
- **L5 3–4 条独立贡献**：锚定最接近工作，排查更大基座、更多数据或调参预算混杂。
- **L6 主张-证据强绑定**：性能主张配公平强基线+离散度；机制归因配等参数/等算力控制变量消融。
- **L7 三级语气锁死**：观测用 `show/indicate`+条件，未受控机理用 `may/suggest`，严格定理才用 `prove`+假设。
- **L8 诚实启发式**：给出超参最终值+搜索网格+选参集；经验调优直写 heuristic 并对比最简替代方案，禁编事后伪数学。
- **L9 跨设定转换条件**：代理→真实、离线→在线、单域→跨域外推时，显式交代假设、近似与开销变化。
- **L10–L11 章节名匹配与防跨章复读**：章节标题贴合实际内容；每个共同前提或局限设**唯一主讲章（`concept_ownership`）**，他章仅半句 `\cref` 回指。
- **L12 五方符号与拓扑一致**：符号先定类型/维度/索引/随机量；正文 ↔ 架构图箭头 ↔ 公式 ↔ 伪代码 ↔ 源码完全吻合。
- **L13 评测防漏与全口径成本**：训练/验证/测试严格隔离；过滤/弃答必报分母与覆盖率；全额计入搜索/重试/多轮上下文重算成本。
- **L14–L15 不掩盖退化与结论回扣**：正文诚实讨论无收益/掉点项与开销；结论不超正文实测边界。

---

## 3. Introduction 八步逻辑链、公式 10 要素与全口径成本协议

### 3.1 Introduction 八步完整性索引
引言行文不求死板套股，但必须完整回答 8 个逻辑节点：
1. **问题定性**（对象、输入输出、成功标准） $\rightarrow$ 2. **具体实例**（真实失效场景） $\rightarrow$ 3. **现有路线与最接近工作** $\rightarrow$ 4. **具体不足**（何种条件下出现何种瓶颈） $\rightarrow$ 5. **解决洞察**（需要何种结构性改变及理由） $\rightarrow$ 6. **基座选择**（沿用什么框架及原因） $\rightarrow$ 7. **本文方法映射**（新增组件如何精准消解第 4 步瓶颈） $\rightarrow$ 8. **3–4 条贡献 + 实证依据 + 成立范围**。

### 3.2 公式 10 要素、11 项数学边界与「存在解 $\neq$ 算法可达」
- **公式 10 要素自查**：①操作对象、②数学类型（标量/向量/矩阵/张量/集合/分布/函数）、③维度与单位、④上下标起止范围、⑤差分/梯度正负方向、⑥窗口大小与对齐、⑦越界/Padding 处理、⑧初始化值、⑨更新先后次序、⑩停止准则。
- **11 项易漏退化边界**：定义域约束、物理量纲、集合基数 $|\mathcal{S}|$、$0/1$-based 索引、差分方向、滑动窗口截断、分段函数衔接点、奇偶切分、小样本 $N < k$、**零分母/零方差保护 $+\varepsilon$**、**空集 $\emptyset$ 与并列极值（ties）打破规则**。
- **理论层次防越界**：严格区分**存在解（Existence） $\neq$ 可构造（Constructibility） $\neq$ 本文随机近似算法可达（Algorithmic Reachability）**！核查定理界在常规维度下是否非平凡（non-vacuous），禁犯“方法 A 上界低于方法 B 上界 $\Rightarrow$ A 真实性能优于 B”的逻辑谬误；代码若用有限 Batch、`detach` 或松弛近似偏离定理假设，必须诚实说明差距。

### 3.3 全口径成本核算与评测防漏 5 要素
- **三层效率口径分离**：理论渐近复杂度（Big-O） $\neq$ 操作计数（FLOPs / 参数量 / 步数 / 生成 Token 数） $\neq$ **实测墙钟耗时（必须带 GPU 型号、Batch Size、FP16/BF16/INT8 精度与输入长度）**；局部算子提速严禁冒充端到端总耗时提速。
- **全链路计费**：必须计入超参网格搜索、Best-of-N / Reranking 候选筛选、内层求解、跨卡通信、失败重试以及**多轮 Agent / 对话对历史上下文的重复计算**，并分开报告一次性离线构建成本、在线查询成本、磁盘压缩体积与运行期峰值显存。
- **统计与协议闭合**：严禁用测试集选 checkpoint 或调阈值；凡过滤、弃答（abstention）或解析失败改变样本数，必报**分母与覆盖率**；写明随机性来自训练种子、数据划分、解码采样、环境还是人类评分者；同表同行若拼自不同配置/checkpoint 必须显式角标声明。

---

## 4. 高频写作通病 Before/After 手术范式

### 4.1 消灭“融合/对齐/筛选”黑盒动词 + 公式三明治 + 训练/推理分离

```latex
% ❌ BAD (黑盒动词 + 裸贴公式 + 训练/推理与冻结状态不明):
% We fuse the graph and text features, align them via L_align, and properly select
% top nodes:
%   L = || f(x) - g(y) ||_2^2 + \lambda H(p)

% ✅ GOOD (白盒输入->规则->输出 + 公式三明治 + 显式区分训练/推理与冻结参数):
Given node embeddings $\mathbf{H} \in \mathbb{R}^{N \times d}$ and frozen text prototypes
$\mathbf{P} \in \mathbb{R}^{C \times d}$, we compute cosine similarity logits
$S_{ic} = \mathbf{h}_i^\top \mathbf{p}_c / (\|\mathbf{h}_i\|_2 \|\mathbf{p}_c\|_2 + \varepsilon)$
and retain the top-$k$ nodes per class with the highest margin. During training, we minimize
the prototype alignment objective
\begin{equation}
  \mathcal{L}_{\mathrm{align}}(\theta) = \frac{1}{|\mathcal{B}|} \sum_{i \in \mathcal{B}}
  \left\| f_\theta(\mathbf{h}_i) - \operatorname{sg}[\mathbf{p}_{y_i}] \right\|_2^2
  + \lambda \, \mathcal{H}(\hat{\mathbf{q}}_i),
  \label{eq:align}
\end{equation}
where $f_\theta: \mathbb{R}^d \to \mathbb{R}^d$ is a two-layer projector, $\operatorname{sg}[\cdot]$
denotes the stop-gradient operator that keeps $\mathbf{P}$ frozen, and the entropy regularizer
$\mathcal{H}(\hat{\mathbf{q}}_i)$ prevents prototype collapse. At inference time, the auxiliary
regularizer is dropped and classification requires a single matrix multiplication over $\mathbf{P}$.
```

### 4.2 小基数相对增幅必配基准值或绝对百分点 `pp`
- **违规误导写法**：*“Our method achieves a massive $25\%$ improvement in tail-class recall.”*（实际是从 $4.0\%$ 升至 $5.0\%$）
- **合规透明写法**：*“Our method improves tail-class recall by $+1.0$ pp (from $4.0\%$ to $5.0\%$, a $25.0\%$ relative gain).”*

---

## 5. 投稿前四步修改序与四维变更爆炸半径联动表

`paper-reviser` 执行修稿工单时，严格遵守**「① 理顺研究逻辑与主张范围 $\rightarrow$ ② 补全方法操作链与公式边界 $\rightarrow$ ③ 核对图表、统计口径与退化讨论 $\rightarrow$ ④ 最后润色句子（零篡改数值与技术原意）」**四步顺序，并按变更类型逐项清扫关联爆炸半径：

| 变更类别 | 强制同步扫描与更新的关联位置（`revision-checker` 逐处比对 Diff + 最小算例验算） |
| :--- | :--- |
| **1. 定义 / 模块命名 / 缩写** | 七节术语表、`acronym_registry` 首展章、全稿所有复用处、图表题注与图例、伪代码输入输出头。 |
| **2. 公式 / 算子 / 训练推理规则** | 上下游推导步骤、前置假设、最小玩具算例（minimal toy example）维度核验、算法伪代码、架构图说明、`formula-symbol-ledger.md` 源码锚点、消融解释。 |
| **3. 实验数值 / 误差统计口径** | `frozen-metrics.json` 与原始 CSV、表格对应单元格与 `↑/↓` 最优加粗、摘要/引言贡献/实验正文/结论四处引述数字。 |
| **4. 引用归因 / 结论成立范围** | 引用所在句及前后 2 句语境（`citation-map`）、`claim-evidence-map.json`、以及 **标题—摘要—贡献—实验小结—结论** 全部五位面。 |

---

## 6. 并行防撞车任务卡契约与强评价词（`strongClaimScan`）核验范式

### 6.1 `section-task-cards.json`（含六大章三级动态词数预算）与 `claim-evidence-map.json` 核心契约片段
`outline-planner` 按 **P1（用户显式指定 / `writing-standards/`） > P2（参考范文实测统计区间 `venue-profile.json`） > P3（内置 `journal` vs `conference` 双档默认）** 在 `section-task-cards.json` 锁定全稿 6 大章 `chapter_word_budgets` 与各分片 `word_budget: { min_words, max_words }`（返修模式 Mode E 则由 `baseline-profile.json` 锁定 `Abstract/Conclusion ±15%` 与 `Introduction` 及其余全部正文章节 `+25% / -25%` 比例包络；三阶梯度门禁：超上限 `Error`、低于下限 `Warning`、低于下限超 25% `Error`；当素材体量或审稿扩写需求突破 `maxWords` 时严禁偷删论证或硬闯门禁，必走 A/B/C `(Recommended)` Option-HITL 拍板分流《补充材料》或专项有界放宽）：

```json
{
  "chapter_word_budgets": {
    "abstract": { "min": 150, "max": 250 },
    "introduction": { "min": 750, "max": 1350 },
    "related_work": { "min": 650, "max": 1400 },
    "method": { "min": 1100, "max": 2600 },
    "experiments": { "min": 1500, "max": 3800 },
    "conclusion": { "min": 180, "max": 350 }
  },
  "acronym_registry": [
    { "acronym": "SGC", "full_name": "Spectral Graph Calibration", "first_expand_in": "sec-01-intro" }
  ],
  "concept_ownership": [
    { "concept_id": "over_smoothing_def", "primary_section": "sec-03-method", "other_sections_rule": "Half-sentence \\cref{sec:method} pointer only" }
  ],
  "sections": [
    {
      "shard_index": 3,
      "section_id": "sec-03-method",
      "word_budget": { "min_words": 1100, "max_words": 2600 },
      "style_section_paths": ["work/02-style/output/sections/std-03-method.md"],
      "reader_question": "How does SGC decouple spectral filtering from channel mixing under O(|E|d) complexity?",
      "entry_hook": "Bridge from Section 2's observation that coupled message passing conflates edge noise with feature rank.",
      "exit_bridge": "Establish the O(|E|d) complexity bound to motivate the large-graph latency benchmark in Section 4.",
      "mandatory_facts_and_conditions": [
        "Separate training objective Eq. (4) (updates projector theta, freezes prototype P via stop-gradient) from single-pass inference",
        "State +1e-6 denominator guard for isolated zero-degree nodes"
      ],
      "do_not_repeat": ["generic_gnn_application_background", "dataset_split_statistics"],
      "pre_review_guardrails": ["DOM-10: explicitly distinguish transductive Cora/CiteSeer from inductive PPI splits"]
    }
  ]
}
```

### 6.2 `manuscript-lint` `strongClaimScan[]` 强词逐处核对准则
凡正文命中以下强主张词，`draft-checker` 与 `revision-checker` 必须逐行核验对应硬证据，缺证据一律收窄或删除：
- `significant / significantly` $\rightarrow$ 必须绑定显式统计检验（如 paired $t$-test / Wilcoxon $p < 0.05$）或明确改为 `consistent / substantial ($+2.4$ pp)`；
- `novel / first` $\rightarrow$ 必须经 `@lit-researcher` 查新确认且限定具体技术条件，禁空泛自封 `a novel framework`；
- `scalable / efficient / fast` $\rightarrow$ 必须绑定带硬件/Batch/精度的实测墙钟耗时与峰值显存对比表；
- `robust` $\rightarrow$ 必须指明具体测试过的噪声分布、对抗威胁模型或分布偏移类型；
- `prove / establish / always / never` $\rightarrow$ 仅限具备完整前置假设与严密数学推导的命题，经验观测一律降格为 `demonstrate / indicate`。

