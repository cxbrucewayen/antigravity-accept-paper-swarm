# ICLR 审稿检查维度、25 个研究方向检查项与分诊手册（ICLR Review Defect Catalog）

本手册整理《论文内容与论证常见问题总结》与《论文写作常见问题总结》中的审稿检查项，供 `sim-critic`（Stage 2b 动笔前大纲预审 & Stage 3 成稿三视角盲审）、`critic-checker`（存量代码/CSV 反向挖潜与三分流裁决）及 `outline-planner`（挂载子方向必答要求）按需查阅。

> **使用方式**：检查项是线索，不是结论，也不是必须填满的清单。只检查与本文主张和研究类型有关的项目；是否构成问题、严重程度与把握程度，一律按 `review-judgment-guide.md` 判断。检查后没有问题的维度直接通过。

---

## 1. 第一波（Stage 2b）：动笔前 200 行大纲预审 8 项核查与输出契约

在扇出多路 `draft-writer` 写几千词正文前，`sim-critic-1,2` 与 `critic-checker` 对 `work/05-outline/output/*` 核对**每条计划主张是否有对应证据**：列出主要主张，判断依据充分、部分、不足或无法判断，再按下表检查：

### 1.1 动笔前 8 项核心预审表
1. **主线是否连贯**：大纲能否说清「现有方法遇到什么困难 $\rightarrow$ 本文怎样处理 $\rightarrow$ 已有结果支持什么」？若只是并列模块，建议结合源码与实验说明各模块共同针对的问题；确有多个独立贡献时可以并列，不强行合并。
2. **贡献是否独立**：同一改动是否按“提出+实现+验证”拆成多条？沿用已有机制时是否说明来源，新名称是否解释了与已有概念的关系？
3. **五位面边界前置锁死**：标题、摘要、贡献点、主表/定理证据、结论五处的任务范围（如代理任务 vs 完整应用、同配静态图 vs 异配动态图）是否完全一致？
4. **与最接近工作的比较**：Related Work 与 Method 是否已点名锁定 `Closest Prior Work`，并切分「沿用部分 vs 本文改动 vs 真实理论/经验/工程动机」？
5. **方法闭环与训练/推理分离**：五行章节卡是否写清输入→输出操作链、更新参数 vs 冻结参数（`stop-gradient`）、初始化与停止准则？公式与源码真实调用链是否吻合？
6. **理论层次诚实度**：若有理论分析，是否严格区分「存在解 / 可构造 / 实际算法可达」，是否如实标注了代码近似与理想定理假设的差距？
7. **评测防漏与全口径成本计划**：是否排除了测试集选模/调阈值风险？是否规划了搜索/重试/多轮上下文全口径开销、随机源波动与 `negative_or_mixed_findings` 退化项讨论？
8. **25 细分方向专属探针注入**：是否已从第 3 节匹配 1–2 个细分方向，将其必答协议写入对应章节卡 `pre_review_guardrails[]`？

### 1.2 预审输出契约（40–100 行极简四节《写作前修改清单》）
- `sim-critic-1,2` 落盘 `work/08-reviews/critics/prereview-critic-{1,2}.json`（状态码 `CRITIC_STATUS: PREREVIEW_READY`）；
- `critic-checker` 汇总落盘 `work/05-outline/audit/outline-prereview.md`，固定四节结构：
  1. `## 1. 预审结论`（签发 `VERDICT: PREREVIEW_PASS` 或 `VERDICT: PREREVIEW_REVISE`，概述主要主张的依据状态）；
  2. `## 2. 写作前必须处理（MUST_FIX_BEFORE_WRITING）`（会影响主要结论或全文结构的大纲问题，交 `@outline-planner` 修改，无则写 `无`）；
  3. `## 3. 可在写作中处理（HANDLE_IN_WRITING）`（随对应章节执笔一并落实的细节防护栏）；
  4. `## 4. 需要研究材料的缺口与主张收窄边界`（对无法补实验的边界要求大纲直接收窄口径）。

---

## 2. 第二波（Stage 3）：按 `sim-critic-1/2/3` 分工的 12 类内容检查维度与 8 类写作检查维度

每条盲审 `issue` 必须包含精确原文锚点、严重程度、把握程度、受影响的结论与分类标签（完整结构见 `sim-critic` 技能 §2.2）：

```json
{
  "issue_id": "C2-03",
  "severity_raw": "moderate",
  "confidence": "high",
  "affected_claim": "CL-2",
  "iclr_category": "CAT-06_full_compute_budget",
  "gap_nature": "overclaimed_scope",
  "location_anchor": "Section 4.2, Table 2 & lines 188-195",
  "verbatim_quote": "Our agent solves 64.2% of tasks with fewer output tokens than React...",
  "critique": "Table 2 reports final trajectory output tokens only, omitting Best-of-4 reranking and retry history recomputation.",
  "falsifiable_evidence": "Section 3.3 states k=4 candidate rollouts are sampled per step; reporting total tokens would resolve this.",
  "counter_evidence": "none_found",
  "suggested_resolution": "Report total tokens including reranking and retries, or limit the claim to final trajectory tokens."
}
```

### 2.1 `sim-critic-1` 重点：研究问题边界、设计依据与数学理论（`CAT-01, CAT-03, CAT-04`）
- **`CAT-01` 研究问题与数据边界**：
  - ① 训练/验证/测试可见信息混同；② 配对实体、近重复样本或同源文档跨划分泄漏；
  - ③ **只测代理任务（Proxy）却宣称解决完整下游应用**；
  - ④ 合成/自动标注数据与自动生成测试无抽检质控（编译通过 $\neq$ 语义正确，最终答案对 $\neq$ 中间推理对）；
  - ⑤ 用近似求解器结果充当真值却不分离参照误差与方法误差；⑥ 数据增强破坏原任务标签语义；⑦ 多模态未写清实例配对配准 vs 分布非配对对齐；
  - ⑧ 参考标注有歧义，却未说明分歧、复核和样本纳入依据；⑨ 真值不能支持所评估的对象或粒度。
- **`CAT-03` 设计选择与估计器偏差**：
  - ① 关键模块/损失/阈值/近似拍脑袋给出，未答「针对什么困难、为何这样选、依据是什么」；
  - ② 给经验调参硬编事后伪数学推导；③ 增加系统复杂度却不对比最直接的简单替代方案；
  - ④ 运行或调参依赖未知最优值/先验界却不交代估计方法与开销；
  - ⑤ **用小 Batch 估计特征有效维度或矩阵秩并调参，把 Batch Size 造成的秩上限（$\le B$）误当成模型表征内在性质**。
- **`CAT-04` 理论推导 11 项检查**：
  - ① 漏写假设、量词、概率范围或隐藏维度/条件数常数；② 借用引理不适用于当前非独立/非凸对象；
  - ③ 所给上下界在常规样本规模下是平凡空界（vacuous bound）；④ 比收敛率未对齐目标误差 $\epsilon$ 与可用信息；
  - ⑤ **混淆“存在某个解 / 可构造该解 / 当前训练算法能找到该解”**；
  - ⑥ 证明用的是理想化简化算法，与实际代码脱节，或数据驱动选参破坏了统计独立性保证；
  - ⑦ **误读上界：上界变大不证明真实误差变大，两方法上界高低不代表真实性能排序**；
  - ⑧ 参数取退化特例时无法恢复已知经典结论；⑨ 平滑/代理目标收敛不代表原目标同精度收敛；
  - ⑩ 用理论界启发损失却忽略关键松弛项；⑪ **无偏估计仅保证均值正确，未核查单次或小样本采样下方差是否失控**。

### 2.2 `sim-critic-2` 重点：评测协议、公平对比、消融统计、泛化效率与局限（`CAT-05` ~ `CAT-10`, `CAT-12`）
- **`CAT-05` 实验与评分过程**：
  - ① 抽帧/裁剪/检索截断了关键解题信息就判基线差，或人机对照可见信息不等；
  - ② 分数挤在 0%/100% 缺区分力，或简单模板捷径可拿高分；③ 多合法答案用死板 Exact Match 误判；
  - ④ **自拟指标且训练直接优化该指标，无独立外部指标交叉核验**；
  - ⑤ 声称“数据去噪/筛选”只报下游总分，不给筛选前后噪声率直接证据；⑥ 用测试集调参/选阈值；
  - ⑦ **样本过滤、拒答/弃答（abstention）或解析失败偷偷缩小分母却隐瞒覆盖率**；
  - ⑧ LLM-as-a-Judge 同族自夸偏差；⑨ 人工评测未控顺序/疲劳效应；⑩ “接近随机”未按真实候选空间核算；
  - ⑪ 投票聚合未说明如何合并同一答案的等价表达；⑫ 声称“学得更快、样本更省”，却没有同预算学习曲线，或把早期领先当作最终性能；⑬ 声称基准已饱和而无依据；⑭ 正文、摘要与表格中的同一数字不一致，或各方法的评价样本不同。
- **`CAT-06` 基线公平比较与全口径算力**：
  - ① 漏掉强匹配基线，或基线配置不当导致异常低分；② 照抄他文数字但数据划分/分辨率/骨干网不可比；
  - ③ 隐瞒额外数据、标注、调参预算或外部工具不对称；
  - ④ **算力核算漏算搜索、Best-of-N 筛选、失败重试、预处理及多轮推理对历史上下文的重复计算（输出 Token 数相同 $\neq$ 总算力相同）**；
  - ⑤ 混淆两类比较：**归因比较**（说明某个设计带来提升）应控制其他变化；**整套系统比较**可以采用各自合理的配置，但应披露资源差异与性能—成本取舍。
- **`CAT-07` 消融实验严谨性**：
  - ① 全模型本身接近随机分却硬做消融解读机理；② 只给单一归因不排除直接替代解释；
  - ③ 删模块同时砍了参数量、输入信息或训练步数（缺等容量/等预算替代对照）；④ 耦合模块未测组合效应；
  - ⑤ `0.1–0.2` 波动内微差写成核心贡献；⑥ **不变性/稳定性分数提升是靠“丢弃任务判别信息或单模态坍缩”退化换来的，未同时联查主任务效用**。
- **`CAT-08` 重复运行与统计独立性**：① 未交代随机性来自训练、划分、采样、环境还是评分者；② 只挑最佳单次 seed 不报均值与离散度；③ 把同一实体的多个增强视图或重复测量当独立样本做显著性检验；④ 只看 $p$ 值忽略效应量与多重比较。
- **`CAT-09` 泛化与鲁棒性**：① 测几个同分布数据集就宣称“跨域通用”；② 混淆自然噪声、对抗扰动与分布偏移；③ 经验表现写成形式化鲁棒保证；④ 只报鲁棒分隐瞒干净样本效用下降或推理开销暴涨；⑤ 靠伪标签提鲁棒却不测伪标签出错时的级联放大；⑥ 各测试集来自同一来源，却宣称跨域。
- **`CAT-10` 效率、显存与“免调参”陷阱**：① 把参数少/步数少/Token 少直接写成“端到端更快”；② 实测耗时缺 GPU 型号、Batch Size、精度与长度；③ 漏算内层优化、检索、通信、解压与辅助模型开销；④ 压缩只报磁盘体积隐瞒峰值显存；⑤ 混离线构建成本与在线查询成本；⑥ **宣称“免调参/零人工”，实则把负担转移给新阈值、长 Prompt 或外部验证器**；⑦ 局部算子加速写成全流程加速。
- **`CAT-12` 局限与失败剖析**：① 选择性隐瞒退化数据集；② 总体均值掩盖关键长尾子类崩溃；③ 多阶段流水线不定位误差源；必要时应比较正确中间输入与实际中间输入的结果；④ 混淆“已观测失败 / 推测风险 / 未测范围”；⑤ 局限只写“未来用更大模型更多数据”废话。

### 2.3 `sim-critic-3` 重点：新增价值、复现信息与表达（`CAT-02, CAT-11`, `WRI-01` ~ `WRI-08`）
- **`CAT-02` 创新点成色**：① 没有与最接近的工作作具体比较；② 沿用已有机制却没有说明来源；③ 涨点实则源于更大基座、更多数据或工程 trick；④ 贡献类型与证据错配。
- **`CAT-11` 复现信息与表格配置**：① 缺清洗、初始化或停止准则；② 超参缺搜索网格与选参集；③ 缺 LLM 精确快照版本、Prompt、温度或工具权限；④ **同一张表同一行的不同列指标实际取自不同超参或不同 Checkpoint 却未显式声明**。
- **`WRI-01` 摘要与引言**：能否看出具体问题、关键做法、主要结果和适用范围；提出的困难是否都有对应设计。
- **`WRI-02` 贡献与相关工作**：每项贡献是否写明具体变化；相关工作是否围绕差异比较，沿用部分是否注明来源。
- **`WRI-03` 术语与缩写**：同一对象是否使用同一名称；相关性与因果性、准确率与校准等概念是否混用。
- **`WRI-04` 符号与公式**：符号首次使用时是否定义；公式、伪代码与正文的上下标和更新顺序是否一致。
- **`WRI-05` 方法流程**：能否从输入还原到输出；损失更新哪些参数、训练与推理有何区别是否清楚。
- **`WRI-06` 语言与引用**：指代、引文归属、编号和交叉引用是否造成误读；只列影响理解的问题，不逐句润色。
- **`WRI-07` 图表**：指标方向、单位、误差含义和标记是否说明；相对增幅是否同时给出基准值或百分点。
- **`WRI-08` 主张措辞**：摘要、贡献与结论的强度是否超出实验和理论支持；观察、解释与证明是否分开。
- **跨层一致性**：核查新术语与已有概念的关系是否说明、五位面是否一致、以及 `{PDF 页面 PNG, Caption, 正文引用段}` 三元组中的符号、箭头、加粗和结论是否一致。

---

## 3. 25 个研究方向检查项（`DOM-01` ~ `DOM-25`）

| 编号与细分方向 | 额外检查项（只选与本文主张有关的方向，通常 1–3 项） |
| :--- | :--- |
| **`DOM-01` 优化算法** | 统一初始点与停止准则；按函数值/梯度评估次数（Oracle calls）对齐预算；核对凸性/光滑性假设与实际目标。 |
| **`DOM-02` 进化计算与搜索** | 交代个体编码、变异交叉算子与选择规则；总预算全额计入种群评估、预筛选、重启及外部调用。 |
| **`DOM-03` 多目标或约束问题** | 写清目标升降方向、尺度归一化与解集选择规则；宣称 Pareto 前沿须核非支配性；区分软惩罚与硬可行保证，报可行率或约束违反度。 |
| **`DOM-04` 计算机视觉（CV）** | 对齐输入分辨率、增强策略、预训练权重及多尺度/翻转测试设置；定性可视化交代选样规则并**必含困难或失败案例**。 |
| **`DOM-05` 自然语言处理（NLP）** | 交代语种、领域、分词器与评价粒度；排查跨语言/跨源泄漏；核验 BLEU/ROUGE 等自动指标与真实任务质量的一致性。 |
| **`DOM-06` 大模型与代码代理（LLM & Agents）** | 锁定模型精确快照、完整 Prompt、温度、上下文窗口、工具权限与**测试集单测对 Agent 可见性**；计入失败重试、Pass@k 采样筛选与历史上下文重算 Token 成本；排查预训练污染与评判模型偏见。 |
| **`DOM-07` 强化学习（RL）** | 写清环境版本、状态观测、动作空间、奖励塑造与终止条件；严格对齐环境交互总步数；分开报告训练种子波动与评估 Episode 波动。 |
| **`DOM-08` 离线强化学习（Offline RL）** | 核查离线数据集状态-动作覆盖度与示范质量；**紧贴行为策略分布 $\neq$ 物理安全**，安全主张须另核约束依据。 |
| **`DOM-09` 多智能体协作（MARL）** | 逐阶段写清全局状态、他体信息与通信信道可见性；区分 CTDE，对齐基线通信/协作协议权限。 |
| **`DOM-10` 图学习（Graph Learning）** | 写清构图规则、特征来源及训练/测试可见边，严格区分**直推式（Transductive）与归纳式（Inductive）**防边泄漏；报大图采样显存与预处理开销。 |
| **`DOM-11` 图模型能力主张** | 声称置换不变/等变须核节点排序与 Padding 全链路是否破坏性质（写明逐样本确定成立或分布成立）；声称长程依赖须核消息传递步数（**节点多 $\neq$ 存在远距依赖**）。 |
| **`DOM-12` 机器学习理论** | 检查隐藏维度/条件数参数依赖、界非空范围及假设可满足性；厘清理想分析对象与实际所跑算法的差异。 |
| **`DOM-13` 机器学习系统（MLSys）** | 交代 Warm-up、跨节点通信与端到端完整开销；按真实负载报告**尾延迟分布（P50/P95/P99）、吞吐量与峰值显存**及精度权衡。 |
| **`DOM-14` 生成与表征学习** | 分开评估似然、生成画质、多样性、保真度与下游任务效用；交代样本挑选规则（禁 cherry-picking）与预训练先验依赖。 |
| **`DOM-15` 视频与音视频生成** | 声称运动/时序/同步能力必须测运动幅度、时序连贯性与音画同步指标（**单帧画质高 $\neq$ 时序连贯，单模态高分 $\neq$ 音画同步**）。 |
| **`DOM-16` 不确定性与可靠性** | 用采样方差/熵预警错误时，必须验证其与真实错误率、校准度（ECE）及误报/漏报率的直接关联。 |
| **`DOM-17` 预测区间（Conformal）** | 必须同时报告**目标覆盖率、实测覆盖率与平均区间宽度**，排查靠无限拉宽区间换取的“无用高覆盖”。 |
| **`DOM-18` 在线或实时适应（TTA）** | 写清测试流样本允许遍历次数（One-pass vs Multi-epoch）、人工反馈频率与延迟，按真实流式约束评测。 |
| **`DOM-19` 低发生率事件检测** | 按真实极低先验发生率核算精确率（Precision/AUPRC）、误报率及正常用户误伤代价；基础发生率未知时做敏感性分析。 |
| **`DOM-20` 鲁棒性与对抗防御** | 同步报告干净样本效用折损；**对抗防御必须在声明威胁模型内测试针对该防御定制的自适应攻击（Adaptive Attack），严查步长不当或梯度遮蔽（Gradient Masking）造成的假鲁棒**；关注弱势子类。 |
| **`DOM-21` 隐私防护** | 生成/共享场景直测输出敏感信息；排查长度/拒答限制造成的记忆率假零分；对比 DP 基线必报 $(\epsilon,\delta)$ 与形式保证差异；先确认成员推理/重构攻击在无防护基线上确实有效。 |
| **`DOM-22` 自报验证集奖励/费用分摊** | 核查参与方策略性挑选难例或错标样本能否少付费/多拿奖励，以及对全局训练的毒化影响。 |
| **`DOM-23` 机器遗忘（Unlearning）** | 严格区分**概念表面抑制与特定训练子集影响擦除**（遗忘集准确率归零不证明成功遗忘）；必比**从头重训练（Retrain-from-scratch）黄金参照**，检查相近保留集连带受损、缓存/辅助生成器记忆残留及多轮连续遗忘稳定性。 |
| **`DOM-24` 物理建模（AI4Science）** | 把学到的潜变量或控制参数解释为真实物理量时，必须建立可测量物理对应并实验核验（**轨迹预测拟合准 $\neq$ 学到的物理参数真实**）。 |
| **`DOM-25` 患者/受试者与个人数据** | 必须核查并交代真实 IRB/伦理审批或豁免编号、知情同意依据与脱敏合规流程；缺失时必须向作者索取真实记录。 |

---

## 4. `critic-checker` 存量代码/CSV 反向挖潜与三分流（四路径）裁决矩阵

`critic-checker` 收到 3 份盲审 JSON 后，先按 `review-judgment-guide.md` 第 7 节逐条回原文复核，得出 `upheld / adjusted / merged / dismissed` 并写明理由；漏读正文或附录的分片退回补查；再对成立的意见执行**「存量反向挖潜 + 三分流裁决」**：

| 分诊路径 | 判定标准 | `critic-checker` 必做内部核查与反向挖潜动作 | 最终工单落地形态 |
| :--- | :--- | :--- | :--- |
| **路径 A · 存量资产反向挖潜补厚**（`presentation_unclear` + 仓库有据） | 初稿只干巴巴报了主表均值，而源码/日志/多 seed CSV 中其实躺着未写出的关键证据 | 发 `[query]` 或 `[ticket]` 唤醒 `@asset-organizer` 从现有 `src/` 与 CSV 日志挖掘：**多随机种子方差稳定性、按图密度/序列长度分桶规律、峰值显存/墙钟耗时、零分母保护、`stop-gradient` 算子、超参网格**（或找 `@lit-researcher` 补核文献对比坐标系） | 经 `asset-checker`/`lit-checker` 升版真值账本后，生成 **`MUST_FIX`** 交 `paper-reviser` 无痕写深写透（**0 打扰作者**） |
| **路径 B · 证据仅支撑较小范围**（`overclaimed_scope`） | 核心发现在已测范围内真实成立，但摘要/引言/结论外推过猛或把推测写成了 `prove` | 对照 `claim-evidence-map.json` 锁定真实已测数据集、规模与威胁模型边界 | 生成带 `sync_spine_required: true` 的 **`MUST_FIX`**：用自然学术条件句收窄主张、降格推测语气，同步**标题—摘要—贡献—正文—结论**五位面 |
| **路径 C · 与主要结论无关的要求** | 要求的实验、模型或数据集不检验论文的任何主要结论，或对比数日前未审稿预印本。**成本高不是归入本路径的理由** | 确认主结论在限定范围内已自洽（若因正文吹太满诱发，同步派生一条路径 B 工单） | 写入 **`filtered-unrealistic.json`** 并记录理由，不派给 `paper-reviser`；经复核驳回的误报也记入此文件 |
| **路径 D · 核心主张缺少必要材料**（`missing_material` 且无法靠收窄绕过） | 唯一主定理证明断裂、唯一核心机制缺最基本同预算对照且未授权降格、或医疗个人数据缺 IRB 编号 | 复核 `03-assets` 确认现有仓库确实无此材料 | 写入 `work/blackboard/hitl-wave3-questions.json` 触发 **`NEEDS_AUTHOR_DECISION`（HITL #2）**：每题必须给出精确缺项与带 `(Recommended)` 首选项的可执行 A/B 双选项（如收窄为经验启发式 vs 作者提供补充材料路径） |

---

## 5. 反向挖潜 `MUST_FIX` 工单与 HITL #2 具体问询标准模板

### 5.1 路径 A（存量 CSV/源码反向挖潜）与路径 B（五位面收窄）工单示例（`actionable-tickets.json`）

```json
{
  "round": 1,
  "must_fix": [
    {
      "ticket_id": "REV-01",
      "source_issues": ["C2-04"],
      "tier": "MUST_FIX",
      "target_reviser_shard": "paper-reviser-3",
      "target_files": ["work/09-revisions/sections/sec-04-experiments.tex"],
      "sync_spine_required": false,
      "verified_fact": "Back-mined via @asset-organizer (frozen-metrics v1.1, results/degree_buckets.csv): accuracy gain on low-degree nodes (deg<=3) is +4.1 pp (78.6% vs 74.5%), whereas high-degree hubs (deg>20) differ by +0.4 pp; peak VRAM is 6.4 GB vs GAT 9.1 GB on RTX 4090 FP16.",
      "required_action": "Replace the generic table-reading paragraph in Section 4.2 with a stratified mechanism analysis linking degree-bucket gains and peak VRAM savings to Eq. (4)."
    },
    {
      "ticket_id": "REV-02",
      "source_issues": ["C1-02", "C2-07"],
      "tier": "MUST_FIX",
      "target_reviser_shard": "paper-reviser-1",
      "target_files": [
        "work/09-revisions/sections/sec-00-abstract.tex",
        "work/09-revisions/sections/sec-01-intro.tex",
        "work/09-revisions/sections/sec-05-conclusion.tex"
      ],
      "sync_spine_required": true,
      "verified_fact": "Evaluated benchmarks cover static graphs up to 2.4M edges; dynamic streaming graphs were not tested.",
      "required_action": "Synchronize Title, Abstract, Contribution 3, and Conclusion using natural conditional clauses to scope claims to static graphs up to million-edge scale, without defensive meta-disclaimers."
    }
  ],
  "optional": [],
  "author_decision": []
}
```

### 5.2 路径 D 核心材料缺口 HITL #2 问询示例（`hitl-wave3-questions.json`，禁空泛提问）

```json
{
  "gate": "HITL_WAVE_3",
  "generated_by": "critic-checker",
  "questions": [
    {
      "id": "W3-Q1",
      "question": "Theorem 1 assumes Lipschitz continuity on the unnormalized adjacency, whereas src/model.py:112 applies row-softmax with clipping. No proof for the clipped operator exists in inputs/notes/. How should we align Section 3.3?",
      "is_multi_select": false,
      "options": [
        "(Recommended) Reframe Theorem 1 as analyzing the idealized linear surrogate to motivate the clipped operator, explicitly stating the clipping gap in Section 3.3 and Contribution 2",
        "I have a full proof covering the clipped row-softmax operator and will provide the note path"
      ]
    }
  ]
}
```

