# `accept-paper-swarm` v1.0.0 → v1.6.0 产品规格说明书（Product Specification）

- **产品名称**：Accept Paper Swarm（`accept-paper-swarm`）
- **目标版本**：`v1.6.0`（在 `v1.0.0–v1.3.0` 四大投稿前净室模式、`v1.4.0` 模式 E `paper-revision` 严格限域返修与双色审稿回信闭环［见 [flow5-paper-revision-arch.md](./flow5-paper-revision-arch.md)］及 `v1.5.0` 四宿主同源打包与 `aps-swarm` 编排底座［见 [multi-host-arch.md](./multi-host-arch.md)］之上，全面落地**全模式通用标点/极简图表标题/纯净表格硬标准、“删 4 · 改 5 · 增 5”去糟粕取精华工程底座与 `Wave 0 → Wave 4` 五波段精密协作流水线**）
- **宿主环境**：Google Antigravity 2.0 原生 `/swarm` 插件体系（并经 `build:targets` 同源分发至 Claude Code、OpenAI Codex CLI 与 Gemini CLI；Node.js >= 20，零外部 NPM / Python 运行时依赖）
- **文档状态**：已定稿（第 1–8 章 `v1.0.0` 基线 + 第 9 章 `v1.1.0` Flow 1 + 第 10 章 `v1.2.0` Flow 2 + 第 11 章 `v1.3.0` Flow 3/4 + **第 12 章 `v1.6.0` 通用优化产品需求规格说明书［PRD］**）

---

## 1. 产品定位、痛点破局与版本边界锁定

### 1.1 核心痛点与产品使命
科研人员在完成核心代码实现与实验图表后，将散乱的研究素材转化为符合目标顶刊/顶会标准的可投稿 LaTeX 论文时，普遍面临四大痛点：
1. **单模型长文写作幻觉重灾区**：AI 容易捏造不存在的参考文献、张冠李戴曲解他人观点、抄错实验小数点，或残留浓重的 AI 空话套话。
2. **职责混杂导致互相污染**：同一个 Agent 边写正文边搜文献边改 LaTeX 模板，遇到编译报错或超页时往往粗暴删减核心实验段落，甚至偷改官方 `.cls/.sty` 页边距作弊。
3. **死板单向流水线无法应对写中突发问题**：真实写论文过程中必然遇到“写到半途缺某篇引理文献”“拿不准某行源码超参”“套入双栏模板后超了 0.8 页或大表太宽”等跨角色问题；若做完一环就销毁上游角色，下游只能盲猜硬凑。
4. **模拟审稿流于表面或漫天要价**：普通 AI 审稿要么给满篇客套空话，要么不看附录冤枉作者，甚至在纯写稿阶段强逼“重跑十个大型对比实验”。

**产品使命**：依托 Google Antigravity 2.0 原生 `/swarm` 的**多路并行分片（`tasks[]`）**、**休眠态零开销驻留（`swarm_wait` = 0 Token）**与**零信任文件主权锁（`ownership.json`）**，吸收 22 个持续迭代的成熟开源项目精华，打造一套**「职责边界如刀切、关键内容必配独立检查、能并行的环节全面并行、遇事跨角色随时会诊、全程最多打扰作者两次」**的投稿前全自动论文写作集群。

---

### 1.2 `v1.0.0` 产品范围锁定 vs. `v2.0.0` 路线图预留

> [!IMPORTANT]
> **严格版本边界铁律**：`v1.0.0` 初版 100% 聚焦**投稿前（Pre-Submission）的全自动论文写作、排版、模拟审稿与无痕修稿闭环**。严禁在 `v1.0.0` 的 `plugin/plugin.json`、`rules/AGENTS.md`、任何 `SKILL.md` 或派单模板中混入“投稿后真实审稿人返修信（Rebuttal）”逻辑（须同步清理仓库 `v0.2.0` 模板期残留的 Rebuttal 描述）。

| 维度 | `v1.0.0` 初版锁定范围（In Scope — 必须 100% 闭环交付） | `v2.0.0` 路线图预留（Out of Scope — 严禁混入初版） |
| :--- | :--- | :--- |
| **核心业务闭环** | **投稿前全流程 7 大环节**：<br>1. 3~5 篇参考范文 PDF 高保真转 Markdown 与检查<br>2. 领域专业术语、句式骨架与篇章结构标准提炼与防洗稿检查<br>3. 源代码、方法说明、实验 CSV 与结果图表的公式/符号/准确数据清单整理与逐数核对<br>4. 独立检索精读真实学术论文、撰写观点卡片并构建 Google Scholar 标准 `references.bib`<br>5. 全文故事线大纲设计与多章节并行初稿撰写<br>6. 套用目标期刊/顶会官方 LaTeX 模板编译 PDF 与逐页画面检查<br>7. 多角度并行模拟审稿、审稿意见客观性把关分级、投稿前专职无痕修稿与终版 PDF/源码净室打包 | **投稿后返修闭环（Post-Submission Rebuttal）**：<br>1. 期刊/会议真实外部审稿人意见（Review #1..#K + Meta-Review）导入解析<br>2. 面向外部审稿人的逐点回复信（Point-by-Point Response Letter）撰写与语气校准<br>3. 双色修订留痕对比稿（`latexdiff` Tracked-Changes PDF）生成<br>4. 跨周期补跑全新 GPU 实验调度（注：从零科研探索归属兄弟插件 `eureka-research-swarm`） |
| **代码与实验边界** | 只读消费用户现有的源代码、配置、日志、CSV 表格与实验图；允许从已有原始日志/多随机种子 CSV 中确定性补算均值/标准差，**绝不修改用户原始代码与实验数据，绝不替用户捏造未做过的实验结果**。 | 自动修改模型训练代码并提交集群重跑新实验。 |
| **终版交付物** | `work/deliverables/` 下的可投稿净室包：洁净 LaTeX 源码树、Google Scholar 标准 `references.bib`、预编译 `.bbl`、零报错零超页终版 `paper.pdf`、《全链路质量与事实核验总表》、《作者终核确认清单》（含基金号/邮箱等占位项提示）。 | `response-to-reviewers.pdf`、`manuscript-marked-diff.pdf`。 |

---

## 2. 成熟活跃 GitHub 开源标杆项目取经总表（22 项实证映射）

本产品拒绝闭门造车，系统性吸收了 **2024–2026 年持续维护迭代的 22 个真实 GitHub 开源项目及框架**的核心方法论与工程原语，同时针对性规避其已知缺陷：

| # | 开源项目与仓库地址 | 所属领域 | 核心精华机制（我们吸收什么） | 显式规避的缺陷（我们改进什么） | 赋能本集群的目标角色 / 模块 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | **MinerU**<br>`opendatalab/MinerU` | 双栏学术 PDF 解析 | 学术双栏阅读流解缠绕、页眉页脚边注剥离、复杂行内/块级数学公式高精度还原为 LaTeX | 纯工具无独立复核易漏检跨页断表 | `pdf-reader`, `pdf-checker` |
| 2 | **Docling**<br>`docling-project/docling` | 文档语义与坐标树 | 保留完整章节层级、表格行列结构与原 PDF 页码 + Bounding Box 局部坐标语义映射 | 不直接提炼学术写作风格 | `pdf-reader`（供 `style-builder` 与 `latex-typesetter` 回查原页版式） |
| 3 | **Marker**<br>`datalab-to/marker` | 高速 PDF 转 Markdown | 极速批量转换吞吐与跨页复杂表格、公式的视觉对照修补思路 | 单次转换对极端排版偶有粘连 | `pdf-reader`, `pdf-checker` |
| 4 | **Claude Scientific Writer**<br>`K-Dense-AI/claude-scientific-writer` & `scientific-agent-skills` | 模块化科研写作技能 | 同构 `plugin.json + SKILL.md + scripts/` 架构；基于 3+ 篇范文的句法节奏校准（Style Calibration）；Research-First 先查后写铁律；IMRaD 连续散文禁列表体；本地确定性脚本清扫悬空与僵尸 `.bib` 条目 | 单智能体切换技能易自我放水，需拆为独立 Maker↔Checker | `style-builder`, `draft-writer`, `draft-checker`, `paper-tools-cli.mjs` |
| 5 | **SurveyForge** *(及 SurveyX)*<br>`InternScience/SurveyForge` | 范文结构树与增量检索 | 从人类高质量范文抽取 `AttributeTree` 章节-段落修辞结构树；写作中途按节点记忆驱动动态增量补检索 | 仅面向综述，无原创代码与实验资产对账 | `style-builder`, `outline-planner`, `lit-researcher` |
| 6 | **data-to-paper**<br>`Technion-Kishony-lab/data-to-paper` | 数据可核验论文生成 | **反向可追溯数据链（Backward Data-Chaining）**：正文每个实验数值与统计量强绑定原始 CSV 行列与源码行号锚点；审校存疑时回溯原件消歧 | 偏统计短文，缺复杂算法叙事与多栏视觉排版 | `asset-organizer`, `asset-checker`, `draft-checker`, `paper-tools-cli.mjs` |
| 7 | **AutoResearchClaw**<br>`aiming-lab/AutoResearchClaw` | 细粒度科研流水线 | **数值注册表硬审计（Numeric Registry Audit）**防改错小数点；`PROCEED / REFINE / PIVOT` 动态路由闸门；`SmartPause` 按需人工挂起 | 中央串行编排偏重，我们改为并行分片 + 点对点会诊 | `asset-organizer`, `coordinator`, `revision-checker`, `paper-tools-cli.mjs` |
| 8 | **PaperQA2**<br>`Future-House/paper-qa` | 科学文献深度寻证 | `PaperSearch`（含撤稿/发表状态核查）+ **`GatherEvidence`（RCS 相关性重排与面向具体问题的原文定向摘要）** + `CitationTraversal` + **`InsufficientInformation` 拒答/反向纠偏信号** | 需与 `.bib` 确定性格式工具结合 | `lit-researcher`, `lit-checker` |
| 9 | **ScholarCopilot** *(及 OpenScholar)*<br>`TIGER-AI-Lab/ScholarCopilot` | 写中按需补引对齐 | 揭示大纲无法 100% 预判微观引文：写正文途中遇引文缺口即时抛出 **`[RET]`（本系统为 `[CITE_NEEDED]`）检索中断信号**，按需精准补引回填 | 写手不直接搜网，改为唤醒专职待命 `lit-researcher` | `draft-writer`, `paper-reviser` ↔ `lit-researcher` |
| 10 | **WriteHERE**<br>`principia-ai/WriteHERE` | 异构递归规划写作 | 将任务分为 `Search`、`Reasoning`、`Composition` 异构节点；写作遇事实或文献断层时挂起（`swarm_wait`），唤醒检索/取证节点补齐后原地续写 | 需加文件写锁防止多节点覆写同一章节 | `draft-writer`, `paper-reviser`, `coordinator` |
| 11 | **rebiber**<br>`yuchenlin/rebiber` | BibTeX 正式版升格 | 将粗糙的 `arXiv preprint` 自动核查升格为 DBLP / ACL Anthology 等同行评审正式会议或期刊记录，且保持 Citation Key 稳定 | 需配合多源核验防止同名论文误匹配 | `lit-researcher`, `lit-checker`, `paper-tools-cli.mjs` |
| 12 | **bibtex-tidy** *(及 bibtex-verifier)*<br>`FlamingTempura/bibtex-tidy` | 确定性 `.bib` 清洗防幻觉 | 确定性去重、字段标准化、专有名词（如 `{BERT}`, `{3D}`, `{LLM}`, `{NeRF}`）自动花括号大小写保护、特殊字符转义与元数据防幻觉核对 | 纯命令行逻辑内化至零依赖 Node CLI | `lit-researcher`, `lit-checker`, `paper-tools-cli.mjs` |
| 13 | **PaperOrchestra**<br>`google-research/paper-orchestra` | 顶会论文多智能体编排 | 大纲、文献、图表、分节执笔、精炼五权分立；`Outline Agent` 同时下发**宏观背景引文槽位 vs. 微观方法对比引文槽位**及图表排布计划，支撑多章节并行执笔 | 补齐用户指定 3~5 篇范文的风格解构与范文私有假设检疫 | `outline-planner`, `draft-writer` |
| 14 | **STORM & Co-STORM**<br>`stanford-oval/storm` | 共享黑板与人机协同 | **共享动态心智图/黑板（Shared Blackboard）**统一挂载事实与未决问题；低打扰漏斗提问 + **支持人类作者随时插话微调并触发局部涟漪热更新（HITL Steering）** | 补强源码公式对齐与双栏 LaTeX 编译闭环 | `coordinator`, `asset-checker`, `critic-checker`, `work/blackboard/` |
| 15 | **Paper2Poster**<br>`Paper2Poster/Paper2Poster` | 视觉空间约束排版 | `Painter ↔ Commenter` 空间容量闭环：严格区分**「纯几何微调本组自闭环」**与**「内容超载发《版面容量诊断单》拉大纲与修稿三方协商裁剪」**，严禁缩成不可读蚊子字 | 从海报扩展至多页单/双栏学术期刊与会议模板 | `latex-typesetter`, `latex-checker`, `outline-planner`, `paper-reviser` |
| 16 | **AI-Scientist-v2**<br>`SakanaAI/AI-Scientist-v2` | 独立盲审与图文 VLM 巡检 | 全新干净上下文审视防自我催眠；提取渲染 PDF 的 **`{图片PNG, Caption, 正文引用段}` 三元组** 进行多模态视觉巡检，猎杀图文劈叉、图例遮挡与页边溢出 | **重大规避**：严禁单 Agent 混改正文与 LaTeX 导致写坏 `template.tex` 或乱砍实验段 | `latex-checker`, `sim-critic` |
| 17 | **MARG (`MARG-S`)**<br>`allenai/marg-reviewer` | 跨章节交叉核实审稿 | 审稿员抛出“某符号未定义 / 缺某消融”批评前，先跨章节与附录交叉核实并做粒度拆细精炼，将空泛套话率从 >60% 压降至 29% | 叠加本系统冻结素材清单，防止脱离资产乱提要求 | `sim-critic`, `critic-checker` |
| 18 | **AgentReview**<br>`Ahren09/AgentReview` | 审稿抗辩与校准 | 揭示 37.1% 审稿方差源于偏见与误读；在定级前引入**内部事实澄清抗辩（向源码组与文献组求证事实）** + 客观校准把关，当场化解冤案 | 禁止多个 `sim-critic` 盲审期间串通从众 | `critic-checker` ↔ `asset-organizer`, `lit-researcher` |
| 19 | **DeepReviewer-v2**<br>`ResearAI/DeepReviewer-v2` | 实时查新与锚点审稿 | 审稿质疑创新性或漏比基线时**实时检索核查真实文献**（不靠大模型过时记忆瞎判），强制每条审稿意见附原文精确段落/行号锚点 | 过滤刚挂网数日未经同行评议预印本的苛责 | `sim-critic`, `critic-checker` ↔ `lit-researcher` |
| 20 | **TreeReview**<br>`YuanChang98/tree-review` | 可证伪问题树审稿 | 将平铺散文挑刺建模为「主张-公式-实验-图表」可证伪问题树，仅对存在实质证据矛盾的分支深挖，剪枝凑字数水评 | 叶节点存疑直接转为内部求证单 | `sim-critic`, `critic-checker` |
| 21 | **AgentLaboratory**<br>`SamuelSchmidgall/AgentLaboratory` | 实验室常驻会诊与无痕修稿 | 专家全程常驻待命不提前销毁，支持双人点对点会诊与审后跨阶段动态回溯（Phase Revisit）；提供 **`PaperReplace` 最小爆炸半径增量手术编辑** | 规避其 `PhD` 单角色包揽过多杂活，坚持 17 专职角色 + 写锁 | `paper-reviser`, `revision-checker`, 全集群常驻待命机制 |
| 22 | **MetaGPT / LangGraph-Swarm / Magentic-One / CAMEL**<br>`FoundationAgents/MetaGPT`, `langchain-ai/langgraph-swarm-py`, `microsoft/autogen`, `camel-ai/camel` | 工业级多智能体治理原语 | `MetaGPT` 角色私有文档写权；`LangGraph` 白名单点对点动态交接；`Magentic-One` 双层进度账本与 `max_stalls=3` 停滞熔断；`CAMEL Workforce` 下游受阻抛回增量补给单 | 不造重型 Python 运行时，100% 原生映射至 Antigravity `/swarm` + Node Hooks | `coordinator`, `lib-swarm-scope.mjs`, `stop-gate.mjs` |

---

## 3. 集群编制全景：1 个总控 + 9 个职能组（17 个专职 Agent）全量规格

> [!NOTE]
> **角色命名防冲突保证**：全部 17 个专职角色命名均严格避开 `gstack-swarm` 全局守卫正则（`^(pm-|qa-|reviewer)`），均为清晰易懂的小写连字符英文岗位名（`<= 24` 字符），对应独立技能目录 `plugin/skills/accept-paper-swarm-<role>/SKILL.md`；旧模板期的 3 个占位技能目录（`accept-paper-swarm-planner`、`accept-paper-swarm-producer`、`accept-paper-swarm-verifier`）在 `v1.0.0` 中正式废弃移除。

### 3.0 总控编排官（Coordinator）规格

| 属性 | 规格定义 |
| :--- | :--- |
| **角色标识与技能路径** | `coordinator` · 加载 `plugin/skills/accept-paper-swarm/SKILL.md`（附 `references/brief-templates.md`、`references/collaboration-playbooks.md`） |
| **核心职责** | 1. 首轮调用 `paper-tools-cli.mjs init-workspace` 与 `template-probe` 初始化 `work/` 目录树、`.accept-paper-swarm/ownership.json`、共享黑板 `work/blackboard/state.json` 及期刊模板配置 `venue-profile.json`。<br>2. 设置集群标题（`swarm{action:"title"}`）、维护右侧进度面板 `plan.json`、按需拉起内置 `monitor`，并在首轮末尾透传原生 `open_board` 卡片。<br>3. 按四步里程碑拉起各职能组（支持 `tasks[]` 并行分片），保持已完成首轮任务的职能组处于 `waiting`（0 Token）常驻待命状态，直到终版交付才统一收尾。<br>4. **唯一对人窗口**：承接开局 `asset-checker`（HITL #1）与审稿后 `critic-checker`（HITL #2）上报的必问清单，调用 `ask_question` 向人类作者确认并写入 `work/blackboard/author-decisions.json`；处理 3-Strike / 跳数超限的 `[escalate]` 熔断裁决；响应人类中途插话触发局部热更新。 |
| **严格禁区** | **绝不**亲自代写论文正文、代转 PDF、代查文献改 `.bib` 或代改核验报告；**绝不**在日常调度中滥用 `@all` 唤醒无关休眠组；**绝不**在阶段中途提前 `kill` 后续可能被会诊呼叫的专职角色。 |
| **吸收的开源精华** | `Co-STORM`（共享黑板与非阻塞 HITL 引导）、`AutoResearchClaw`（`PROCEED / REFINE / PIVOT` 路由与 `SmartPause`）、`Magentic-One`（外层任务账本与 `max_stalls=3` 停滞重规划）、`LangGraph-Swarm`（主干统筹 + 授权点对点交接）。 |

---

### 3.1 第一阶段：准备工作（三路同时开工，互不等待 — 4 组 8 角色）

#### 组 1：范文转换组（`pdf-reader` + `pdf-checker`）

| 角色名（Skill 后缀） | 并行与配对模式 | 输入文件 | 独占可写输出路径 | 允许职责（只管什么） | 严格禁区（绝不管什么） | 成对打回标准（`REVISE` 触发红线） | 吸收的开源精华 |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **`pdf-reader`**<br>范文转换员 | 按范文篇数开启 `tasks[]` 多路并行（`pdf-reader-1..N`） | 用户提供的 3~5 篇参考论文原始 PDF（`inputs/exemplars/*.pdf` 或用户指定路径） | `work/01-exemplars/parsed/paper-XX.md` 及配套页码/版式索引 `paper-XX.layout.json` | 逐篇将参考论文 PDF 1:1 完整转为结构化 Markdown，完整保留章节标题层级、行内与块级 LaTeX 数学公式、表格行列结构、图表说明与文末参考文献列表，并记录原 PDF 页码及复杂图表/伪代码所在页位置；下游询问范文某类复杂图表怎么排时提供原页版式参考。 | **绝不**删减、缩写或总结原文；**绝不**提炼写作模板或评价范文优劣；**绝不**触碰用户代码或写任何论文正文；**绝不**写 `audit/` 目录。 | —（生产端，接 `pdf-checker` 单篇打回指令重修指定页/段落） | **`MinerU`**（双栏阅读流解缠绕、页眉页脚剥离、复杂公式高精度转 LaTeX）、**`Docling`**（保留章节树与原页码/局部版式索引）、**`Marker`**（跨页表格与公式还原策略）。 |
| **`pdf-checker`**<br>转换检查员 | `N : 1` 流式把关（1 人检查多篇：谁先转完先查谁，哪篇错只退哪篇） | 原始范文 PDF + `work/01-exemplars/parsed/paper-XX.md` & `.layout.json` | `work/01-exemplars/audit/paper-XX-check.md` | 拿着原版 PDF（抽样或关键页渲染图像对照）逐篇核查转换出的 Markdown 是否有漏页漏段、双栏文字左右串行、公式变乱码、跨页表格截断或参考文献丢失；合格签发单篇 `VERDICT: PASS`，立刻解锁 `style-builder` 增量读取。 | **绝不**自己动手修改 `parsed/*.md`（零信任钩子硬拦截）；**绝不**因单篇返工而卡住其余已合格范文的流转。 | 1. 存在任意漏页、漏节或双栏段落交错串行；<br>2. 核心数学公式出现未闭合花括号或乱码符号；<br>3. 表格列数错位、数据行截断或文末参考文献区缺失。 | **`MinerU` / `OmniDocBench`** 质检维度 + **`AI-Scientist-v2`** 原 PDF 页面多模态抽样视觉盲核机制。 |

#### 组 2：写作标准组（`style-builder` + `style-checker`）

| 角色名（Skill 后缀） | 并行与配对模式 | 输入文件 | 独占可写输出路径 | 允许职责（只管什么） | 严格禁区（绝不管什么） | 成对打回标准（`REVISE` 触发红线） | 吸收的开源精华 |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **`style-builder`**<br>写作标准提炼员 | `1 : 1` 精审配对（随 `pdf-checker` 流式通过范文增量提炼） | 经 `pdf-checker` 核验通过的 `work/01-exemplars/parsed/*.md` + `work/07-latex/venue-profile.json` | `work/02-style/output/writing-standard.md`、`terminology-glossary.json`、`quarantine-blacklist.json` | 从核对无误的范文里提炼本领域的**标准专业术语表、高频学术词组、去词汇化的学术句式骨架（如引言每段怎么起承转合）、各章节段落结构树与图表命名惯例**，同时建立**《范文私有名称与特定假设检疫黑名单》**（列出只属于范文方法名、私有数据集设定或特定实验结论，严禁下游照搬）；常驻待命解答下游术语风格疑问。 | **绝不**照抄范文整句原话当模板（防查重洗稿）；**绝不**把范文的实验结论或私有强假设混入通用标准；**绝不**触碰用户源代码与实验数据。 | —（生产端，按 `style-checker` 审校意见清洗超纲术语或残留原句） | **`claude-scientific-writer`**（基于 3+ 篇范文的句法节奏与引文密度校准 Style Calibration、IMRaD 散文规范）、**`SurveyForge`**（从人类范文抽取 `AttributeTree` 层级修辞结构树）。 |
| **`style-checker`**<br>写作标准检查员 | `1 : 1` 独立核验 | `work/01-exemplars/parsed/*.md` + `work/02-style/output/*` | `work/02-style/audit/style-check.md` | 核查《领域写作标准》的纯度与安全性：检查专业术语是否准确地道、句式骨架是否残留范文连续原句（运行 `manuscript-lint` 拦截 `>=10-gram` 原句照搬）、是否混入了只属于某篇范文的特殊假设或数据集偏见、`quarantine-blacklist.json` 是否完整覆盖了所有范文的方法专名。 | **绝不**直接修改 `work/02-style/output/**`；**绝不**参与后续大纲设计或论文执笔。 | 1. 句式模板与任意范文存在连续 `>= 10` 个英文实词（或 `>= 18` 汉字）原句雷同；<br>2. 将某篇范文特有的任务假设/模块名称误列为领域通用准则；<br>3. `quarantine-blacklist.json` 漏收范文专有模型名或捏造了范文中不存在的规则。 | **`claude-scientific-writer`** 确定性风格与反抄袭审计脚本思想 + **`AI-Scientist-v2`** 独立干净上下文盲审。 |

#### 组 3：研究素材组（`asset-organizer` + `asset-checker`）

| 角色名（Skill 后缀） | 并行与配对模式 | 输入文件 | 独占可写输出路径 | 允许职责（只管什么） | 严格禁区（绝不管什么） | 成对打回标准（`REVISE` 触发红线） | 吸收的开源精华 |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **`asset-organizer`**<br>研究素材整理员 | 与组 1、组 4 在开局第 0 秒同时启动；`1 : 1` 严核配对 | 用户的源代码仓库（`src/` 等）、方法说明草稿、实验结果表格（`.csv/.xlsx/.json/.log`）、实验结果图、LaTeX 模板目录 | `work/03-assets/output/formula-symbol-ledger.md`、`frozen-metrics.json`、`figure-table-manifest.json`、`conflicts-and-gaps.json` | 完整梳理现有代码与实验材料，输出统一的**《核心公式与双射符号表》（每个公式绑定源码文件与行号）、《实验准确数据清单 `frozen-metrics.json`》（每个数字绑定原始 CSV 行列或日志行号，区分百分点 `pp` 与相对百分比 `%`）、《可用图表资产表》以及《缺失/矛盾待确认记录》**；全程常驻待命，随时响应下游翻查源码细节或从存量多随机种子 CSV 补提标准差/开销指标。 | **绝不**修改用户的原始代码、原始 CSV 和原始实验图（内核钩子硬锁）；遇到代码实现与文字说明对不上时**绝不**自己瞎猜掩盖，必须如实记入 `conflicts-and-gaps.json`。 | —（生产端，按 `asset-checker` 逐数反查报告修正抄录偏差、死代码误录或单位混算） | **`data-to-paper`**（反向可追溯数据链 Backward Data-Chaining：每个数值/公式直连源码行号与原始 CSV 单元格）、**`AutoResearchClaw`**（数值注册表 Numeric Registry 防后续写稿改错数）。 |
| **`asset-checker`**<br>素材核对员 | `1 : 1` 逐数反查 + **开局 HITL 节点 #1 唯一汇总官** | 用户原始代码/CSV/图表/模板 + `work/03-assets/output/*` | `work/03-assets/audit/asset-check.md`、`work/blackboard/hitl-wave1-questions.json` | 1. **事实反查**：下沉对照原始 `.py` 代码行（防把未调用的死代码写进公式表）与原始 CSV/图表逐个数、逐个符号核对有没有抄错、算错提升幅度或混淆 `pp` 与 `%`。<br>2. **开局必问打包（HITL #1）**：若发现**代码与方法说明矛盾、反常实验数据无解释、或用户忘给目标期刊 LaTeX 模板**，整理为带 `(Recommended)` 首选项的结构化问题包上报 `@coordinator` 请作者一次性确认；基金号/作者邮箱等非阻断细项记入 `assumption-ledger.json` 留待终核。 | **绝不**放过任何一个小数点抄错或死代码混入；**绝不**替人类作者编造异常实验数据的解释；**绝不**直接修改 `work/03-assets/output/**`。 | 1. `frozen-metrics.json` 任一数值与原始 CSV/图表不一致，或缺少源文件行列指针；<br>2. 公式表收录了实际训练入口未调用的废弃代码分支，或同一符号表示两个冲突含义；<br>3. 存在代码≠说明文档的硬矛盾却未列入 `conflicts-and-gaps.json` 擅自脑补。 | **`data-to-paper`**（原件下钻核验与对话消歧）、**`Co-STORM`**（共享决策黑板与低打扰集中提问）、**`AutoResearchClaw`**（`SmartPause` 精准挂起）。 |

#### 组 4：文献调研组（`lit-researcher` + `lit-checker` · **与写论文完全物理分开**）

| 角色名（Skill 后缀） | 并行与配对模式 | 输入文件 | 独占可写输出路径 | 允许职责（只管什么） | 严格禁区（绝不管什么） | 成对打回标准（`REVISE` 触发红线） | 吸收的开源精华 |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **`lit-researcher`**<br>文献调研员 | 开局与组 1、组 3 同时启动（支持多路并行检索）；**全局唯一 `references.bib` 合法写者** | 研究主题、实验对比 Baseline 名单、范文参考文献线索、后续 `outline-planner` 引文槽位及写中/审中/修中补引工单 | `work/04-literature/cards/*.json`（单篇真实观点卡）、**`work/04-literature/references.bib`** | 根据课题方向、对比方法与引文需求，去检索并**精读真实的学术论文原文/摘要与关键章节**，为每篇论文建立《真实观点与证据卡片》（含原文核心方法、适用条件、真实局限与原文引证锚点），经正式出版物升格（将已有顶会/期刊正式版的 `arXiv` 预印本替换为正式出版信息）与专有名词花括号保护后，按 **Google Scholar 标准 BibTeX 格式**维护全局唯一的 `references.bib`；全程常驻待命，响应写稿、审稿、修稿阶段的按需补引与实时查新。 | **只管找真文献、读原文、写观点卡、维护唯一的 `references.bib`**；**绝不**写任何一句论文正文或相关工作段落；**绝不**只看论文标题不看内容就瞎引；**绝不**捏造 DOI、作者、年份或会议名。 | —（生产端，按 `lit-checker` 核查结果剔除存疑文献、修正曲解卡片或修复 `.bib` 格式） | **`PaperQA2`**（检索撤稿核查 + RCS 原文定向证据摘要 + `InsufficientInformation` 查无实据反向提醒大纲）、**`rebiber`**（去 `arXiv` 自动升格正式会议/期刊版且保住 Key）、**`bibtex-tidy`**（Google Scholar 规范化与 `{BERT}` 大小写保护）、**`ScholarCopilot`**（响应写中补引中断）。 |
| **`lit-checker`**<br>文献核查员 | `M : 1` 逐篇严审铁闸（所有新增/增量 `.bib` 条目必经此关） | `work/04-literature/references.bib` + `work/04-literature/cards/*.json` + `paper-tools-cli.mjs bib-audit` 输出 | `work/04-literature/audit/lit-check.md` | 逐篇核查三件事：<br>1. **真伪核查**：文献是否真实存在、作者/年份/刊物名是否真实无拼凑（防假文献幻觉）、是否已将明明正式发表的论文升格脱去粗糙 `arXiv preprint` 外壳；<br>2. **原意核查**：观点卡片的总结跟原论文真实意思、正负极性是否一致（严防张冠李戴）；<br>3. **格式核查**：运行 `bib-audit` 校验 Google Scholar 引用 Key 规范、专有名词花括号保护、零重复条目与 BibTeX 语法 0 报错。 | **绝不**放行任何一篇存疑、撤稿或未核实原文的文献进入正文；**绝不**自己动手改 `references.bib` 或观点卡。 | 1. 发现任意 1 条无法在真实学术源核实的幻觉文献或拼凑元数据；<br>2. 观点卡片曲解原论文结论（如原论文说不支持 X，卡片写成支持 X）或缺乏原文证据摘要；<br>3. 存在已正式发表于顶会/期刊却仍挂着残缺 `arXiv` 条目、Google Scholar 格式违规或 `bib-audit` 报错。 | **`PaperQA2`**（证据相关性与忠实度核验）、**`bibtex-verifier` / `Bib-Hallucination-Checker`**（多字段加权防幻觉校验）、**`claude-scientific-writer`**（确定性引用审计脚本）。 |

---

### 3.2 第二阶段：定大纲、写初稿与套模板排版（3 组 5 角色）

#### 组 5：大纲统筹（`outline-planner` · 单角色推进，不设重复检查员）

| 角色名（Skill 后缀） | 并行与配对模式 | 输入文件 | 独占可写输出路径 | 允许职责（只管什么） | 严格禁区（绝不管什么） | 确定性自检红线（替代冗余检查员） | 吸收的开源精华 |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **`outline-planner`**<br>大纲设计师 | **单角色协调枢纽（不配对）** | 合格的 `writing-standard.md`、`frozen-metrics.json`、`formula-symbol-ledger.md`、`figure-table-manifest.json`、`references.bib` + `cards/*.json`、`venue-profile.json`、`author-decisions.json` | `work/05-outline/output/outline-blueprint.md`、`section-task-cards.json`、`global-macros.tex`、`claim-evidence-map.json` | 汇总前序全部合格清单，定下**整篇论文的核心故事线（Storyline）、全局统一数学符号宏 `global-macros.tex`、每一章每一自然段写什么核心论点、绑定哪个实验数据 ID、引用哪篇真实文献 Key（区分宏观背景引用与微观对比引用）、放哪张图/哪张表，以及各章字数与正附篇幅预算**，输出互不冲突的章节任务卡分给并行 `draft-writer`；后续遇排版超页时负责拍板把哪段次要证明或子表移入附录。 | **只管**定全局结构、统一术语符号、分配章节任务（纯协调统筹工作，无捏造数据渠道，不设重复检查员拖慢进度）；**绝不**编造没有 `frozen-metrics.json` 实验支撑的结论；**绝不**编造未入库文献 Key；**绝不**代写各章节正文。 | 落盘前必须通过静态一致性自检：100% 核心主张均映射至已核验 `frozen-metrics.json` 或源码公式 ID；引用的正式 Key 100% 存在于 `references.bib`（确需补引的槽位显式标 `PENDING_CITE` 发文献组）；各章总预算页数 `<= venue-profile.json` 页数上限。 | **`PaperOrchestra`**（大纲内嵌宏观/微观双层引文槽位与图表排布蓝图、支撑分节并发执笔）、**`SurveyForge`**（范文结构树驱动篇章规划）、**`Paper2Poster`**（全局空间容量预算与主附分流决策）。 |

#### 组 6：初稿编写组（`draft-writer` + `draft-checker` · 多章节同时写）

| 角色名（Skill 后缀） | 并行与配对模式 | 输入文件 | 独占可写输出路径 | 允许职责（只管什么） | 严格禁区（绝不管什么） | 成对打回标准（`REVISE` 触发红线） | 吸收的开源精华 |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **`draft-writer`**<br>初稿撰写员 | 按章节开启 `tasks[]` 多路并行（`draft-writer-1..S`，如摘要引言/相关工作/方法/实验/结论附录并行写） | `writing-standard.md` + `quarantine-blacklist.json`、`frozen-metrics.json` + `formula-symbol-ledger.md`、`outline-blueprint.md` + 本章任务卡、`references.bib` + `cards/*.json`、`global-macros.tex` | 本分片专属章节文件 `work/06-drafts/sections/sec-XX-<slug>.tex`（及跨组求助工单 `work/blackboard/tickets/draft-writer-X-*.json`） | 严格照着《领域写作标准》《研究素材清单》《大纲任务卡》和《真实文献观点卡》，分章节同时写出学术散文连贯的论文初稿及四要素自包含图表说明（Caption）；写到中途若发现缺某篇关键支撑文献或拿不准某处代码细节，发工单呼叫待命的 `lit-researcher` 或 `asset-organizer` 核实回填；交卷前运行 `manuscript-lint` 自检。 | **只管写初稿**；**绝不**自己上网搜文献或私改 `references.bib`；**绝不**私造 `\cite{}` Key；**绝不**在章节里乱塞 `\usepackage`、`\vspace{-...}` 等期刊排版黑魔法；**绝不**改他人负责的章节；**初稿检查通过交卷后即功成身退，绝不掺和后续模拟审稿后的改稿工作**。 | —（生产端，哪章被 `draft-checker` 打回就只重修哪章，不阻塞其他章节） | **`PaperOrchestra`**（按蓝图分节并行执笔）、**`claude-scientific-writer`**（IMRaD 连贯学术散文禁生硬列表体、范文节奏对齐）、**`ScholarCopilot` & `WriteHERE`**（写中遇引文/代码细节缺口抛工单按需协同，绝不盲编）。 |
| **`draft-checker`**<br>初稿检查员 | `S : 1` 流式把关（写完一章立刻查一章，最后做一次跨章衔接总核） | `work/06-drafts/sections/*.tex` + `writing-standard.md` + `quarantine-blacklist.json` + `frozen-metrics.json` + `references.bib` + `manuscript-lint` 报告 | `work/06-drafts/audit/sec-XX-check.md`、`full-draft-coherence-check.md` | 逐章对照标准和清单做内部白盒验收：<br>1. 专业术语、数学符号与句式风格是否严格遵循标准，有无 AI 套话（如 `delve into`, `testament to`）或误用范文检疫黑名单词汇；<br>2. 正文出现的每一个实验数字、提升幅度与公式跟 `frozen-metrics.json` / `formula-symbol-ledger.md` 是否 **100% 一致**；<br>3. 所有 `\cite{}` 是否 100% 在 `references.bib` 中且符合观点卡原意；<br>4. 全章收齐后检查各章节前后过渡、符号指代与首尾主张是否连贯一致。 | **只管检查初稿合不合格**，哪章有问题精准打回对应 `draft-writer-k` 重写；**绝不**自己动手修改 `sections/*.tex`；**不负责**扮演外部挑剔审稿人评价创新高低（外部挑刺归 `sim-critic`）。 | 1. 出现任意 1 处与 `frozen-metrics.json` 不符的实验数字、单位混算或符号冲突；<br>2. 出现未入库/悬空 `\cite{}`、未解 `PENDING_CITE` 或曲解文献卡片原意；<br>3. 命中 AI 套话黑名单、残留范文 `>=10-gram` 原句或混入范文检疫专名；<br>4. 大段生硬项目符号堆砌代替学术散文、图表说明不自包含，或跨章前后说法自相矛盾。 | **`data-to-paper` & `AutoResearchClaw`**（数值与源码公式零偏差白盒对账）、**`claude-scientific-writer`**（文风、引用完备性与反 AI 腔静态扫描 + 语义复核）。 |

#### 组 7：LaTeX 排版组（`latex-typesetter` + `latex-checker` · 负责初稿 Pass A 与终版 Pass B）

| 角色名（Skill 后缀） | 并行与配对模式 | 输入文件 | 独占可写输出路径 | 允许职责（只管什么） | 严格禁区（绝不管什么） | 成对打回标准（`REVISE` 触发红线） | 吸收的开源精华 |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **`latex-typesetter`**<br>LaTeX 排版员 | `1 : 1` 编译与视觉配对（Pass A 排合格初稿；Pass B 排合格修订终稿并打净室投稿包） | 目标期刊/会议官方 LaTeX 模板 + `venue-profile.json` + 核对通过的文稿（Pass A 读 `06-drafts/sections/`，Pass B 读 `09-revisions/sections/`）+ `frozen-metrics.json` + `references.bib` + 结果图 | `work/07-latex/pass-a/build/**`（初稿版）、`work/07-latex/pass-b/build/**`（终稿版）、`work/deliverables/**` | 把核对通过的文稿套进目标期刊官方 LaTeX 模板里，排好单双栏、长公式优雅换行（`split/aligned`）、`booktabs` 标准三线表、多子图对齐与浮动体位置，运行完整编译链（`pdflatex/xelatex` + `bibtex/biber`）生成正式 PDF（终版同步导出含 `.bbl` 的净室投稿包）；若遇到**正文超页或超宽大表合规字号下放不下**，出具《版面容量诊断单》发给 `outline-planner` 与 `paper-reviser`（初稿期为 `draft-writer`）商量移附录或精炼字句。 | **只管模板套用、版面美观与正常编译**；**绝不**私自增删改写正文里的任何学术观点、公式含义和实验数字；**绝不**偷改官方 `.cls/.sty/.bst` 页边距/行距，**绝不**用 `\vspace{-15pt}` 负间距黑魔法硬挤导致压字，或把表格缩成 `<7pt` 蚊子字蒙混过关。 | —（生产端，对纯几何/宏包报错本组内立刻修复；对内容超页启动三方协商裁剪） | **`Paper2Poster`**（`Painter` 空间排版与「几何自愈 vs 内容超载退回协商」双轨分流）、**`Docling`**（必要时向 `pdf-reader` 调阅同刊范文复杂大表/伪代码原页版式）。 |
| **`latex-checker`**<br>排版检查员 | `1 : 1` 日志 + 文本零篡改 + 逐页视觉严审 | `work/07-latex/pass-{a,b}/build/` 下的 `.tex`、`.pdf`、`.log`、`.blg` + 上游已验章节文稿 + `venue-profile.json` | `work/07-latex/pass-{a,b}/audit/latex-check.md` + 渲染页面预览图（自身 `<brain>/` 目录并在看板发 `Screenshot:`） | 执行三重硬核检查：<br>1. **日志清零**：运行 `log-audit` 检查是否有 LaTeX/BibTeX 编译报错、问号乱码（`??` / `[?]`）或超宽告警（`Overfull \hbox > 3pt`）；<br>2. **纯文本零篡改校验**：比对套模板前后的纯文本词流，确保 `latex-typesetter` 未私删篡改学术词句与数字；<br>3. **逐页 PDF 画面视觉巡检**：将生成的每一页 PDF 渲染为 PNG 逐页查看，排查表格/公式超出页边、图片压字遮挡、孤行寡字、双盲匿名违规或总页数超标，并在看板推送关键页 `Screenshot:`。 | **只管检查编译、零篡改和版面视觉问题**，不合格打回 `latex-typesetter` 重调（或确认超页诊断单触发跨组瘦身）；**绝不**评价论文学术创新性，**绝不**自己改 `.tex` 文稿。 | 1. 存在任何编译 Error、未解析引用/交叉引用 `??` 或 `[?]`、缺图框；<br>2. 页面 PNG 存在公式/表格超出栏宽或页边、图文重叠压字、字号缩至不可读（`<7pt`）或使用违规页边距缩放宏；<br>3. 正文页数超出目标期刊/会议硬上限，或套模板后正文学术词句/数字与上游定稿发生非格式篡改。 | **`AI-Scientist-v2`**（PDF 逐页转 PNG 多模态视觉巡检闭环）、**`Paper2Poster`**（`Commenter` 视觉溢出与留白审美核验）、**`claude-scientific-writer`**（`.log` 确定性审计）。 |

---

### 3.3 第三阶段：模拟审稿与投稿前改稿（2 组 4 角色）

#### 组 8：模拟审稿组（`sim-critic` + `critic-checker`）

| 角色名（Skill 后缀） | 并行与配对模式 | 输入文件 | 独占可写输出路径 | 允许职责（只管什么） | 严格禁区（绝不管什么） | 成对打回标准（`REVISE` 触发红线） | 吸收的开源精华 |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **`sim-critic`**<br>模拟审稿员 | 开 2~3 个正交视角分片同时盲审（`sim-critic-1`: 方法与数学推导严谨性；`sim-critic-2`: 实验说服力、消融充分性与是否夸大结论；`sim-critic-3`: 创新性、逻辑可读性与 `{图表PNG, Caption, 正文}` 图文一致性） | `work/07-latex/pass-a/build/paper.pdf`（及对应 `.tex`、附录与页面 PNG）+ `venue-profile.json` | `work/08-reviews/critics/critic-X.json` | 站在目标期刊/顶会苛刻但专业的真实审稿人角度，从各自分工维度独立找论文漏洞；在怀疑“某符号未定义/缺某细节”前必须先通查全文与附录；**每一条批评意见都必须指出原文具体章节、段落/公式号或图表编号并附上原文引证**。 | **只管客观犀利地找论文漏洞**；**绝不**写空洞万金油客套话（如“论文很有趣但还可以多做点实验”）；**绝不**与其他 `sim-critic` 盲审串通；**绝不**自己动手改稿。 | —（审稿分片若被 `critic-checker` 判定为看漏原文冤枉作者或纯属空话，单点退回该分片重审） | **`MARG`**（抛批评前跨章节/附录核实，压降套话率）、**`TreeReview`**（沿可证伪问题树深挖实质证据矛盾）、**`AI-Scientist-v2`**（`{图片PNG, Caption, 正文引用}` 三元组图文对齐挑刺）、**`DeepReviewer-v2`**（强制原文精确位置锚点）。 |
| **`critic-checker`**<br>审稿把关与分级员 | `3 : 1` 流式质检把关 + 内部求证 + **审后按需 HITL 节点 #2 汇总官** | `work/08-reviews/critics/critic-*.json` + Pass A 文稿与附录 + `frozen-metrics.json` + `references.bib` | `work/08-reviews/audit/triage-report.md`、`actionable-tickets.json`、`filtered-unrealistic.json`、（按需）`work/blackboard/hitl-wave3-questions.json` | **专门检查模拟审稿员提的意见客不客观**：<br>1. **打回失职审稿**：若某 `sim-critic` 没看清原文/附录冤枉作者，或只说无具体位置空话，直接打回该审稿员重审；<br>2. **内部事实求证**：对涉及代码实现细节或疑似漏引新文献的争议意见，先找待命的 `asset-organizer` 查源码/原始日志、找 `lit-researcher` 实时查证真实文献；<br>3. **剔除无理苛求与三级分类**：把脱离现有素材做不到的要求（如“重跑十个大实验”）直接剔除进 `filtered-unrealistic.json`（若因正文吹太满诱发，则将其转化为“收窄正文夸大表述”的必改项）；把合理意见清晰分为 **① 必须改（`MUST_FIX`）、② 可改可不改（`OPTIONAL`）、③ 需作者决定（`AUTHOR_DECISION`）** 三类，并为修改任务切分互不冲突的章节工单。 | **只管给审稿意见把关过滤、核实事实与客观分级**；**绝不**把纯写稿阶段做不到的补大实验要求强塞给 `paper-reviser`；无 `AUTHOR_DECISION` 时**绝不**无故打扰人类作者。 | *对 `sim-critic` 的打回红线*：<br>1. 任意批评缺少原文精确章节/段落/公式/图表位置引证；<br>2. 指责缺失的定义、超参或消融其实已写在正文其他节或附录中（漏读冤案）；<br>3. 超过 20% 篇幅为无具体可证伪指向的万金油套话。 | **`AgentReview`**（定级前发起内部源码/文献事实澄清抗辩，消除偏见误读）、**`DeepReviewer-v2`**（联动文献组实时查新辨别伪基线苛求）、**`MARG`**（意见拆细精炼）。 |

#### 组 9：专职修稿组（`paper-reviser` + `revision-checker` · **与初稿编写角色完全分开**）

| 角色名（Skill 后缀） | 并行与配对模式 | 输入文件 | 独占可写输出路径 | 允许职责（只管什么） | 严格禁区（绝不管什么） | 成对打回标准（`REVISE` 触发红线） | 吸收的开源精华 |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **`paper-reviser`**<br>专职修稿员 | 按互不冲突的章节板块开启并行（`paper-reviser-1..P`，其中首尾脊梁摘要/引言/结论固定归同一分片确保口径统一） | Pass A 基准章节文稿 + `actionable-tickets.json`（全部 `MUST_FIX` 及作者拍板通过的 `AUTHOR_DECISION`）+ `author-decisions.json` + `writing-standard.md` + `frozen-metrics.json` + `references.bib` | `work/09-revisions/sections/sec-XX-<slug>.tex`、`work/09-revisions/trace/revision-trace-X.json` | 只针对「必须改」的硬伤和作者拍板的意见做**最小爆炸半径精准修改**，同时把**摘要、引言、方法、实验、结论**里所有相关联的表述同步改一致；注重**投稿前无痕融入原文**（绝不留“正如审稿人所指出的 / We added a paragraph to clarify...”这类生硬返修补丁腔）；若修稿需补新引用或补提存量 CSV 切片数据，呼叫待命的 `lit-researcher` 或 `asset-organizer` 正规入库后再填入；遇排版超页时配合精炼冗余字句。 | **只管按审稿清单精准修补与无痕融合**；**绝不**无故推翻没问题的稳定段落重写；**绝不**篡改 `frozen-metrics.json` 实验数字或破坏《领域写作标准》；**绝不**自己搜文献或私改 `references.bib`。 | —（生产端，按 `revision-checker` 核验意见补齐漏改项、跨章未同步处或消除生硬补丁感） | **`AgentLaboratory`**（`PaperReplace` 最小范围增量手术编辑与跨阶段呼叫上游补证）、**`claude-scientific-writer`**（全文连贯散文融合与反补丁腔）。 |
| **`revision-checker`**<br>修稿检查员 | `P : 1` 全局一致性与守恒终审（合格后交回组 7 输出终版 PDF） | Pass A 基准文稿 vs. `work/09-revisions/sections/*.tex` 行级 Diff + `actionable-tickets.json` + `revision-trace-*.json` + `frozen-metrics.json` + `writing-standard.md` + `manuscript-lint` 报告 | `work/09-revisions/audit/revision-check.md` | 逐条执行全稿 Diff 终验：<br>1. **必改闭环**：所有 `MUST_FIX` 与作者拍板项是否 100% 真正落实到位（拒绝敷衍糊弄）；<br>2. **首尾同步**：修改某结论或公式设定后，摘要、引言贡献点、正文、图表说明与结论五处说法是否 100% 同步一致；<br>3. **守恒防坏**：有无不小心改错原有正确实验数字、引入未验证新引用、破坏领域术语风格、超出字数预算，或残留生硬补丁痕迹；全部合格后签发 `VERDICT: PASS`，移交组 7（Pass B）编译输出终版 PDF。 | **只管验收改稿质量**；**绝不**自己动手修改修订稿；**绝不**临时新增 `actionable-tickets.json` 之外的新审稿要求（严防球门移动没完没了折腾）；**绝不**因未改 `OPTIONAL` 项而打回。 | 1. 存在任意 1 条 `MUST_FIX` 或已确认 `AUTHOR_DECISION` 漏改或仅做表面文字敷衍；<br>2. 正文收窄/修改了主张但摘要、引言或结论仍保留旧矛盾说法（首尾分裂）；<br>3. Diff 显示误改了 `frozen-metrics.json` 数字、引入悬空引用/AI 套话，或出现明显段落拼接断裂感（如残留返修回应腔）。 | **`AutoResearchClaw`**（数值与契约守恒门禁）、**`data-to-paper`**（前后版本数据链完整性比对）、**`Magentic-One`**（进度收敛核验防无限拉锯）。 |

---

## 4. 并行提速策略与选择性成对把关机制

### 4.1 四个环节全面并行（最大化释放 Swarm 集群吞吐）

```mermaid
flowchart LR
    subgraph P1["第一步：三路同时准备 (t=0s 并行开工)"]
        direction TB
        G12["1. 范文转换组 (多篇PDF并行转)<br/>──流式逐篇推入──▶ 2. 写作标准组"]
        G3["3. 研究素材组<br/>(代码/方法/图表整理核对)"]
        G4["4. 文献调研组<br/>(多路读真文献建 .bib)"]
    end

    P1 --> P2["第二步：5. 大纲设计师<br/>汇总标准·素材·文献并切分章节任务"]

    subgraph P3["第三步：多章同写与套模板出初稿 PDF"]
        G6["6. 初稿编写组<br/>(4~5个章节同时并行写，完一章查一章)"] --> G7A["7. LaTeX 排版组 (Pass A)<br/>套期刊模板编译 + 逐页画面检查"]
    end

    P2 --> P3

    subgraph P4["第四步：多视角审稿、并行修稿与终版交付"]
        G8["8. 模拟审稿组<br/>(2~3个角度并行挑刺 + 客观分级)"] --> G9["9. 专职修稿组<br/>(无冲突章节并行无痕修改 + 全局核对)"] --> G7B["7. LaTeX 排版组 (Pass B)<br/>终版 PDF 视觉验收 + 净室投稿包"]
    end

    P3 --> P4
```

1. **开局三路齐发（消除串行傻等）**：第 0 秒由确定性脚本瞬时完成期刊模板规则探测（输出 `venue-profile.json`），同时并发拉起 **① 范文转换组（3~5 篇 PDF 同时转，转完一篇 `pdf-checker` 立刻查一篇并流式喂给 `style-builder`）∥ ② 研究素材组（梳理源代码、方法说明与实验图表；即使等待人类回答开局确认卡片，另外两路也在后台全速运转）∥ ③ 文献调研组（按课题与对比方法先行精读真实文献，提前建好 80%+ 核心 `references.bib`）**。
2. **初稿多章同写（流式边出边查）**：`outline-planner` 锁定统一符号宏与各章任务卡后，4~5 个章节分给多个 `draft-writer` 分片同时执笔；写完一章 `draft-checker` 立刻查一章，哪章不合格只单点退回哪章，绝不阻塞其余健康章节。
3. **多角度同时模拟审稿**：2~3 个 `sim-critic` 分片从方法数学严谨性、实验说服力、创新与图文表达清晰度三个正交维度同时审读，流式交由 `critic-checker` 把关定级。
4. **分章节同时精准改稿**：互不冲突的章节修稿单分给多个 `paper-reviser` 同时修改（摘要/引言/结论首尾脊梁锁定给同一分片防止前后打架），最后汇入 `revision-checker` 统一核对全篇一致性。

---

### 4.2 选择性成对把关原则（怕出错的 8 处内容配专人检查，纯协调工作不配对）

| 类别 | 包含的组别 / 环节 | 配置策略 | 设计理由与防漏信机制 |
| :--- | :--- | :--- | :--- |
| **高危内容边界（8 处）**<br>*一旦出错直接毁掉论文* | 1. 范文 PDF 转换（`pdf-checker`）<br>2. 领域写作标准（`style-checker`）<br>3. 代码公式与实验数字（`asset-checker`）<br>4. 真实文献与 `.bib`（`lit-checker`）<br>5. 各章初稿内容（`draft-checker`）<br>6. LaTeX 编译与页面视觉（`latex-checker`）<br>7. 模拟审稿客观性（`critic-checker`）<br>8. 审后改稿结果（`revision-checker`） | **多人并行干活 + 1 名专职 `*-checker` 独立把关（`M ⇉ 1` 流式扇入）** | 生产端容易产生自回归盲区；独立 `*-checker` 在干净上下文 + 本地确定性 CLI 辅助下逐项严查。所有 `M ⇉ 1` 检查员执行**「休眠前排空看板（Drain-Before-Park）」**：每次准备调用 `swarm_wait` 前先 `read_board(since: last_seq)` 确认无刚交卷的并发分片漏检。 |
| **纯协调统筹与确定性环节**<br>*无内容造假风险* | • **组 5 大纲统筹（`outline-planner`）**<br>• 期刊模板规则探测（`template-probe`）<br>• 格式/数字/引用静态扫描（`paper-tools-cli.mjs`） | **单角色推进 + 毫秒级本地确定性脚本校验（不配重复检查员）** | `outline-planner` 只做已验标准、已验数据与已验文献的结构组装分工，不生产新事实；砍掉多余大纲审批配对可消除准备阶段到并发写稿阶段之间的串行瓶颈。 |

---

## 5. 常驻待命跨角色动态协作协议（5 大实战场景）与双节点人机交互（HITL）契约

### 5.1 常驻零开销待命生命周期（`Lazy-Spawn, On-Call Stay`）
依托 Antigravity 2.0 `/swarm` 原生特性：**处于 `swarm_wait(mentions_only: true)` 挂起态的 Worker 消耗 0 Token、0 配额，且 100% 保留其已加载的领域上下文记忆**（如源码结构、范文版式、文献图谱）。
- 各职能组在推进到需要它的阶段时按需拉起；完成主干任务并经本组 `*-checker` 签发 `VERDICT: PASS (v1.0)` 后**绝不提前 `kill` 销毁**，而是原位转入静默待命，随时响应下游发来的跨角色会诊请求。
- **两类标准跨组协作模式**：
  1. **只读求证（`QUERY_ONLY`，1 跳秒回）**：仅核实源码某行逻辑、某篇已读文献细节或某页范文版式，不改动已冻结清单文件——目标生产角色查实后附精确文件路径/行号证据直接 `@请求方` 回复。
  2. **增量更新（`ARTIFACT_UPDATE`，必经本组检查员签证 `v1.k -> v1.(k+1)`）**：凡需往 `references.bib` 加新文献、往 `frozen-metrics.json` 补提存量 CSV 统计列、或调整 `outline-blueprint.md` 正附结构，**只能由该文件的唯一主权负责人修改，且必须先经本组搭档 `*-checker` 核验通过并刷新 `work/blackboard/state.json` 版本号后**，才允许回调通知请求方使用！

---

### 5.2 五大高频跨角色协作场景契约

| 场景编号与触发问题 | 发起方 | 协同响应链（谁找谁、怎么配合） | 严守的边界红线 |
| :--- | :--- | :--- | :--- |
| **场景 1：写初稿或改稿时，突然发现缺某篇参考文献**（或大纲预设论点与真实文献冲突） | `draft-writer-*` 或 `paper-reviser-*`（大纲期可由 `lit-researcher` 反向发起） | 1. 写手/修稿员在章节中暂留占位标记，写入工单 `work/blackboard/tickets/<self>-cite-XX.json` 并 `@lit-researcher` 后进入 `swarm_wait`；<br>2. 待命的 `lit-researcher` 唤醒，检索并精读真实论文原文，写好观点卡片，跑 `bib-canonicalize` 升格正式版并追加进 `references.bib`；<br>3. `@lit-checker` 核验文献真伪、原意吻合度与 `bib-audit` 0 报错后签发增量 `PASS (v1.x)`，直接 `@发起方` 返回正式 Google Scholar 引用 Key 填入正文。<br>*(附：若检索发现真实文献证伪了大纲某句“尚无前人研究 X”的预设，`lit-researcher` 直接 `@outline-planner` 将切入点精准收窄后再配卡。)* | 写手和修稿员**绝不**自己搜文献、瞎编引用或触碰 `references.bib`；`lit-researcher` **绝不**代写正文句子。 |
| **场景 2：写公式、审稿或改稿时，拿不准某个代码细节或实验参数** | `draft-writer-*`、`critic-checker` 或 `paper-reviser-*` | 1. 发起方落盘工单并直接 `@asset-organizer` 询问具体代码逻辑（如损失函数某项是否带 `stop_gradient`、梯度裁剪阈值）或查询原始日志中是否已有某项开销/标准差数据；<br>2. 若仅需核实源码细节，`asset-organizer` 翻查源代码附精确 `文件:行号` 直接回复；若需从原始多随机种子 CSV/日志补提新统计列写入正文，则更新 `frozen-metrics.json (v1.x)` 经 `@asset-checker` 逐数核对无误后发回调用方。 | 内部翻代码和原始表能查清的事，**绝不瞎猜，也绝不去烦人类作者**；严禁篡改用户原始代码与 CSV。 |
| **场景 3：套进期刊 LaTeX 模板后，发现超了页数、或大表格太宽放不下**（含复杂版式回查范文） | `latex-typesetter`（或 `latex-checker` 视觉巡检发现后触发） | 1. `latex-typesetter` 生成精确到各节行数与各图表占栏高度的《版面容量诊断单》（`work/blackboard/tickets/latex-overflow-XX.json`），发给 `@outline-planner` 和 `@paper-reviser`（初稿期为对应 `@draft-writer`）；<br>2. `outline-planner` 从全局结构拍板把哪段次要证明或哪张超参详表移去附录（`Appendix`）并更新大纲蓝图；<br>3. 修稿员/写手将超宽大表无损拆为主表+附录详表，并精炼正文多余过渡字句，经搭档 `*-checker` 核验核心论点与数据零丢失后，交回 `@latex-typesetter` 重编译与 `@latex-checker` 视觉复验达标。<br>*(附：遇复杂算法框或多子图排版拿不准该刊惯例时，可 `@pdf-reader` / `@style-builder` 调阅范文对应原页版式参考。)* | `latex-typesetter` **绝不**私自乱删正文学术句子，**绝不**偷改模板页边距或缩成 `<7pt` 蚊子字硬塞。 |
| **场景 4：模拟审稿员提的意见有争议（看漏原文，或要求太离谱）** | `critic-checker` | 1. `critic-checker` 对存疑审稿意见先找待命的 `@asset-organizer` 核对源码与日志、找 `@lit-researcher` 实时核对相关论文（例如查明所谓“漏比新方法”只是几天前刚挂网的不同子任务预印本）；<br>2. 确认是 `sim-critic` 看漏了正文或附录 → 直接打回该 `sim-critic` 重审；<br>3. 确认是“重跑 10 个大实验”这类纯写稿阶段做不到的无理要求 → 直接剔除进 `filtered-unrealistic.json` 隔离；若因正文把话说得太满招致质疑，则转化为“把正文夸大表述收一收”的确定性 `MUST_FIX` 交给 `paper-reviser`。 | **绝不**让漏读冤案或做不到的补大实验要求流入 `paper-reviser` 制造混乱。 |
| **场景 5：遇到确实缺材料、或者只有人类作者知道答案的问题** | `asset-checker`（开局） / `critic-checker`（审后）→ `@coordinator` | 后台检查员将经内部源码/文献排雷后仍无法替作者决定的真问题整理成结构化清单，发 `@coordinator [escalate] NEEDS_INPUT` 并挂起；由 `@coordinator` 在主对话向人类作者发起集中确认，结果写入 `work/blackboard/author-decisions.json` 全集群共享生效（详见 5.3 双节点交互契约）。 | 任何后台专职 Worker **绝不**各自弹窗零散追问作者，拒绝“写一段问一句”。 |

---

### 5.3 双节点作者反馈（HITL）与随时插话热更新契约

全程对人类作者的被动提问严格收敛在 **最多 2 个战略节点**，且每道选择题第一项必须给出基于源码/领域常识推导的 `(Recommended)` 推荐选项：

1. **节点 #1：开局素材核对后集中一次（Wave 1 HITL Gate）**
   - **汇总方**：`asset-checker`（经 `@coordinator` 调用 `ask_question`）。
   - **仅限触发条件**：① 用户未提供目标期刊/会议名称或官方 LaTeX 模板（提供标准模板兜底选项）；② 源代码实际逻辑与用户方法说明草稿存在实质矛盾（如代码用了余弦退火而草稿写固定学习率）；③ 实验表中存在反常数据（如某个消融变体指标高于完整模型）且原始日志无解释。
   - **非阻断细项免打扰机制**：对于作者姓名、单位、邮箱、基金资助号、致谢或开源仓库匿名链接等不影响学术正文逻辑的常规缺失项，**严禁停机提问**——统一记入 `work/blackboard/assumption-ledger.json`，在 LaTeX 中用显眼标注宏（如 `\authorcheck{TBD: Grant Number}`）占位，汇总进终版交付包的《作者终核确认清单》一次性提示。
   - **并行掩盖延迟**：等待作者回复节点 #1 期间，范文转换组与文献调研组在后台照常并行推进，零时间浪费。

2. **节点 #2：模拟审稿把关后按需一次（Wave 3 Conditional HITL Gate）**
   - **汇总方**：`critic-checker`（经 `@coordinator` 调用 `ask_question`）。
   - **触发条件（按需触发，非必停）**：仅当 `critic-checker` 筛出第 ③ 类 **「需作者决定（`AUTHOR_DECISION`）」** 事项时才触发（例如：是否同意将全文“通用实时框架”的主张收窄为“面向中等规模图数据的近实时框架”，或作者手头是否有现成的额外消融表愿意补入）。
   - **零打扰直通路径**：若模拟审稿筛出的合理意见全部属于第 ① 类常规「必须改（`MUST_FIX`）」（如推导步骤补齐、漏引文献补评、跨章表述对齐、图表说明完善），则**完全不打扰作者**，团队内部自动完成修稿与重排版，直接交付终版 PDF！

3. **支持作者主动随时插话局部热更新（Co-STORM Steering）**
   - 因 9 个职能组常驻待命未提前销毁，若人类作者在查看看板 `Screenshot:` 预览图或终稿后临时提出增量需求（如 *“我刚补跑了一组新对比实验放在 `results/new.csv`，加进第 4.2 节”*），`@coordinator` 只需按受影响链路定向唤醒 `asset-organizer ↔ asset-checker`（验数入账升版）→ `paper-reviser ↔ revision-checker`（无痕织入章节）→ `latex-typesetter ↔ latex-checker`（重编三线表与终版 PDF），局部 3 步闭环完成，绝不推倒重跑前序阶段。

---

## 6. 五道内核级防失控护栏与底层确定性 CLI 工具规格

### 6.1 五道内核级工程护栏（`hooks/` + `ownership.json` 双重硬约束）

| 护栏编号 | 护栏名称 | 执行机制与验收硬标准 |
| :--- | :--- | :--- |
| **护栏 1** | **单写者文件主权锁**<br>(`ownership.json` + `PreToolUse`) | Step 0 即生成 `.accept-paper-swarm/ownership.json`：每个角色仅可写自身专属目录及自身名下的 `work/blackboard/tickets/<role>-*.json`（分片如 `draft-writer-1` 自动精确锁定各自章节文件或回退基类规则）；**全局硬拦截（`deny`）任何 Worker 修改用户原始代码/数据（`src/**`, `data/**`, `inputs/**`）与官方模板宏包（`**/*.cls`, `**/*.sty`, `**/*.bst`）；全局仅 `lit-researcher*` 允许写 `**/references.bib`**。 |
| **护栏 2** | **生产与检查双向对称零信任锁**<br>(`BUILT_IN_INVARIANTS`) | 1. 全部 8 个 `*-checker` 角色及 `sim-critic*` 角色在内核层硬禁止修改任何生产输出目录（`parsed/**`, `output/**`, `cards/**`, `references.bib`, `sections/**`, `build/**`, `deliverables/**`），彻底杜绝检查员越俎代庖手改文稿引发双写冲突；<br>2. 全部非 `-checker` 生产角色硬禁止写任何 `**/audit/**` 核验报告目录，彻底杜绝自审放行。 |
| **护栏 3** | **跨组白名单路由与 `hop_ttl <= 2`** | 每张跨组协作工单必须携带 `hop_ttl`（初始值 `2`），仅允许向对口职能组发起点对点 `@mention`；严禁 `A -> B -> C -> D` 连环踢皮球转包，超过 2 跳未解决强制上报 `@coordinator [escalate]` 统筹拍板。 |
| **护栏 4** | **3-Strike 返工熔断与进度账本防死循环** | 1. 同一组内生产角色与检查员针对同一文件/分片的打回修改最多 **3 轮**（第 3 轮仍未过必须发 `@coordinator [escalate]`）；<br>2. `work/blackboard/progress-ledger.jsonl` 跟踪审稿-修稿收敛度：若连续 2 轮未决 `MUST_FIX` 数量未严格下降或总停滞达 `3` 次立即熔断；`OPTIONAL`（可改可不改）意见严禁触发 `REVISE` 打回。 |
| **护栏 5** | **零日常 `@all` 广播 + `stop-gate.mjs` 门禁漏检修复** | 1. 看板通信严禁日常使用 `@all`，坚持「文件路径 + 3 行内摘要 + 精准 `@目标角色`」，保障其余休眠专家维持 0 Token；<br>2. **必修内核缺陷**：当前 `v0.2.0` 的 `stop-gate.mjs` 在检测到同回合包含 `swarm_wait` 时会无条件提前返回 `{}` 跳过契约核查，导致 Worker 同回合发 `post_message` 宣称完成并调 `swarm_wait` 时绕过磁盘产物校验！`v1.0.0` 必须修复该短路逻辑：凡本回合发出了完成/送审/核验放行看板声明，即使同回合调用 `swarm_wait`，也必须先完成全 17 角色对应的磁盘非空文件与状态码校验后才允许休眠。 |

---

### 6.2 底层零依赖确定性辅助 CLI 引擎（`plugin/hooks/paper-tools-cli.mjs`）

遵循 `claude-scientific-writer`、`rebiber`、`bibtex-tidy` 与 `data-to-paper` 的最佳实践，将机械易错的格式、数字、引用与编译日志核查全部下沉为 **Node.js >= 20 标准库编写的零外部依赖本地确定性脚本**（0 Token、`<100ms` 级执行），供生产角色交卷前自检与检查员铁证复核：

1. **`init-workspace --cwd <dir>`**：
   - 幂等创建 `work/01-exemplars/` ~ `work/09-revisions/`、`work/blackboard/tickets/`、`work/deliverables/` 标准目录树；
   - 生成覆盖全部 17 个专职角色（含分片规则与全局 `deny` 保护项）的 `.accept-paper-swarm/ownership.json` 及初始 `work/blackboard/state.json`。
2. **`bib-canonicalize` & `bib-audit`**：
   - **标准化清洗（`bib-canonicalize`）**：统一生成 Google Scholar 风格 Citation Key（`firstauthorYEARfirstword`，冲突自动加 `a/b` 后缀）；对标题中的领域专有名词/缩写（如 `{BERT}`, `{GPT-4}`, `{3D}`, `{LLM}`, `{Transformer}`, `{Monte Carlo}`, `{Bayesian}` 等）自动添加双花括号大小写保护；转义未保护的 `&`, `%`, `_` 特殊字符；按 DOI / 归一化标题去重。
   - **完整性与防幻觉审计（`bib-audit`）**：扫描必填元数据完整性（拦截缺年份/作者/刊物的残缺条目）；标记仍停留在 `arXiv preprint` 的条目提醒核查正式发表版；双向比对 `.tex` 正文 `\cite*` 与 `references.bib`，精准抓出**悬空未定义引用（Missing Citations）**与**未被正文引用的僵尸条目（Uncited Zombie Entries）**。
3. **`template-probe` & `log-audit`**：
   - **模板探针（`template-probe`）**：静态扫描用户给定的 `.cls` / `.sty` / 主 `.tex` 模板（及宿主机可用 TeX 编译器 `latexmk` / `pdflatex` / `xelatex` / `bibtex` / `biber`），输出 `work/07-latex/venue-profile.json`（含推荐编译链、单栏/双栏、引用命令 `\cite` vs `\citep`/`\citet`、正文页数上限、双盲匿名模式开关、禁止重复加载的冲突宏包列表）。
   - **编译日志审计（`log-audit`）**：解析 LaTeX `.log` 与 BibTeX `.blg`，硬拦截任何 `! LaTeX Error` / `Emergency stop`、`Citation ... undefined`、`Reference ... undefined`（正文 `??` / `[?]`）、缺字体/缺图警告，以及超出阈值的版面溢出 `Overfull \hbox (> 3.0pt)` / `Overfull \vbox`，输出结构化行号定位报告。
4. **`manuscript-lint`**：
   - **散装实验数值核对**：提取 `.tex` 正文与表格中的实验指标数值，对照 `work/03-assets/output/frozen-metrics.json` 标记未登记的可疑漂移浮点数或 `pp`/`%` 混写；
   - **AI 套话黑名单扫描**：扫描高频 AI 腔词汇与句式（如 `delve into`, `pivotal role`, `testament to`, `tapestry`, `it is worth noting that` 密集重复等）及违规非散文列表堆砌；
   - **防洗稿与检疫词扫描**：对照 `work/02-style/output/quarantine-blacklist.json` 拦截误混入的范文私有方法/假设词，并与 `work/01-exemplars/parsed/*.md` 做滑动窗口比对，硬拦截任何连续 `>= 10-gram` 英文原句照搬；
   - **双盲匿名泄密扫描**：在双盲模式下扫描绝对本地个人路径（`C:\Users\...`, `/Users/...`, `/home/...`）、真实作者名/机构名与非匿名 GitHub URL。

---

## 7. 边界异常与降级自愈矩阵（Edge-Case & Rescue Matrix）

为确保零静默失败（Zero Silent Failures），针对真实科研写作环境中的 6 类高频边界异常锁死处理规程：

| 异常类别 | 触发条件 | 系统确定性检测与自愈处理路径 | 用户侧感知结果 |
| :--- | :--- | :--- | :--- |
| **1. 宿主机未安装本地 TeX 发行版** | `template-probe` 检测到本机无 `pdflatex` / `xelatex` / `tectonic` / `latexmk` | 不崩溃、不假装已编译通过：`latex-typesetter` 仍完整生成符合目标期刊模板语法的全套 `.tex` + `references.bib` 源码工程并跑完静态语法/花括号配平/引用对齐核查；在 `state.json` 标记 `compile_mode: "source_only_no_tex_binary"`，并在终版报告明确提示本地缺 TeX 编译器及 Overleaf 一键上传包路径。 | 获得可直接拖入 Overleaf 零报错编译的标准源码 zip/目录包与清晰环境提示。 |
| **2. 用户未提供目标期刊模板或未提供范文 PDF** | 开局 `inputs/` 缺少 `.cls/.sty` 模板，或范文数量 `< 1` | 缺模板由 `asset-checker` 纳入开局 HITL #1（首推内置标准 IEEE / ACM / NeurIPS 通用学术骨架）；若用户明确不提供范文 PDF，跳过组 1 转换，`style-builder` 基于目标学科通用顶刊学术规范与 `claude-scientific-writer` 准则生成基线《领域写作标准》。 | 开局一键点选默认模板即可继续，不因缺附件卡死。 |
| **3. 范文 PDF 为纯扫描图片或加密损坏** | `pdf-reader` 提取文本为空或乱码率 `> 30%` | 若支持多模态分页读取则走页面图像直读转录；若文件损坏无法读取，`pdf-checker` 将该单篇标为 `UNREADABLE` 隔离（不影响其余正常范文流转），并附入开局 HITL #1 提示用户是否替换该篇 PDF。 | 其余合格范文照常提取标准，单篇坏件精准提示。 |
| **4. 某篇目标文献仅能获取摘要/元数据而无开放全文** | `lit-researcher` 检索遇付费墙无法拉取 PDF 全文 | 在观点卡片中诚实标记 `evidence_depth: "abstract_and_verified_metadata_only"`，仅允许支撑宏观相关工作定性归类，**严禁用于支撑具体超参细节或细粒度公式对比**；若某槽位需要全文细节则自动换选同方向有开放全文（arXiv 正式发表对应版 / PMC / OpenReview）的权威真文献。 | 100% 引用真实且表述分寸严格匹配已读证据深度，零脑补原文细节。 |
| **5. 版面严重超页（经 2 轮协商仍超硬上限）** | 正文内容极多，外迁次要图表与常规精炼 2 轮后仍超 `0.3+` 页 | 触发 `hop_ttl` 熔断上报 `@coordinator [escalate]`，由 `@coordinator` 向作者呈现结构化裁剪方案（例如是否将某组次要对比实验整节移至 Supplementary Material），拍板后 1 轮精准落定。 | 绝不私自偷砍核心实验或缩成违规蚊子字，重大篇幅取舍透明可控。 |
| **6. 组内返工满 3 轮仍存在局部争议（3-Strike）** | 某角色与搭档 `*-checker` 往返满 3 轮未获 `PASS` | `*-checker` 严禁发起第 4 轮打回，必须输出结构化分歧焦点并 `@coordinator [escalate]`，由总控裁决或合并入作者决策项，彻底杜绝无限耗费配额。 | 任何局部争议最多 3 轮必收敛，零死循环风险。 |

---

## 8. `v1.0.0` 产品交付物清单与量化验收标准（Acceptance Criteria）

### 8.1 插件工程层交付清单
1. **插件元数据与触发规则**：更新 `plugin/plugin.json`（版本号升至 `1.0.0`，描述与 3 条 `suggestedPrompts` 100% 聚焦投稿前闭环，移除 Rebuttal 表述）与 `plugin/rules/AGENTS.md`（纯 Markdown 无 YAML 头、体积 `<= 2 KB`、严格领域按需触发与多 Swarm 共存礼让）。
2. **全量角色技能库（1 + 17 = 18 个 `SKILL.md`）**：
   - 总控：`plugin/skills/accept-paper-swarm/SKILL.md` 及 `references/brief-templates.md`（含全部 17 个角色首行带 `[swarm:accept-paper-swarm]` 的自包含派单模板）、`references/collaboration-playbooks.md`（5 大跨角色协作剧本与双节点 HITL 规程）；
   - 17 个专职角色独立技能目录：`accept-paper-swarm-{pdf-reader,pdf-checker,style-builder,style-checker,asset-organizer,asset-checker,lit-researcher,lit-checker,outline-planner,draft-writer,draft-checker,latex-typesetter,latex-checker,sim-critic,critic-checker,paper-reviser,revision-checker}/SKILL.md`（每个 `SKILL.md` 均完整写明输入输出路径、允许职责、严格禁区、开源精华原语、本地 CLI 调用步骤与 `Stop` 门禁回执格式）；
   - 清理移除旧模板占位目录 `accept-paper-swarm-{planner,producer,verifier}`。
3. **零信任内核钩子与领域 CLI 引擎**：
   - `plugin/hooks/paper-tools-cli.mjs`（实现 `init-workspace`、`bib-canonicalize`、`bib-audit`、`template-probe`、`log-audit`、`manuscript-lint` 六大确定性子命令）；
   - `plugin/hooks/lib-swarm-scope.mjs`（实现 17 角色与分片自动映射、8 大 `*-checker` 与 `sim-critic*` 对称防代改/防自审不变量、`references.bib` 唯一写者锁、用户源码数据与 `.cls/.sty` 保护锁、非本插件会话 `< 5ms` 极速短路）；
   - `plugin/hooks/stop-gate.mjs`（修复同回合 `post_message + swarm_wait` 绕过门禁漏洞，覆盖全部 17 个专职角色的交付状态码与磁盘物理文件存在性核验）。
4. **文档、示例与全量自动化测试**：更新中英双语 `README.md`、`ARCHITECTURE.md`、`examples/swarm-ownership.example.json`、`scripts/scaffold.mjs` 与 `tests/` 单元及集成测试套件。

---

### 8.2 量化验收硬指标（Definition of Done）

| 验收维度 | 量化通过标准（Pass Threshold） |
| :--- | :--- |
| **1. 官方插件规范与多 Swarm 共存** | `npm run validate` **0 Errors / 0 Warnings**；插件内 **0 硬编码个人路径**；17 个角色名与 `gstack-swarm` 守卫正则 **0 冲突**；在未激活本插件的普通会话或其它 Swarm 中，钩子平均短路耗时 **`< 5ms`**。 |
| **2. 零信任权限锁与门禁闭环** | 自动化测试 100% 覆盖并验证：① 任意 `*-checker` 或 `sim-critic` 尝试写产出/正文被硬拦截；② 非 `-checker` 尝试写 `audit/` 被硬拦截；③ 除 `lit-researcher*` 外任何角色写 `references.bib` 被硬拦截；④ 任何角色改 `src/**` 或 `*.cls/*.sty` 被硬拦截；⑤ 同回合 `post_message` + `swarm_wait` 未落盘物理文件时被 `stop-gate.mjs` 精准拦截续跑一次。 |
| **3. 文献与数据零幻觉硬指标** | `bib-audit` 验证 **0 悬空未定义 `\cite{}`、0 未引用僵尸 `.bib` 条目、100% Google Scholar 标准 Key 与专有名词花括号大小写保护**；`manuscript-lint` 验证正文实验数字与 `frozen-metrics.json` **0 未登记漂移**、范文 `>= 10-gram` 原句照搬 **`0` 处**、双盲模式个人路径泄密 **`0` 处**。 |
| **4. 排版视觉与模拟审稿修稿质量** | `log-audit` 验证终版编译 **`0` Error、`0` `??` 乱码、`0` `Overfull \hbox > 3pt`**，总页数符合 `venue-profile.json` 上限；模拟审稿三级分流清晰（无理补大实验要求 100% 隔离），`MUST_FIX` 必改项闭环率 **100%** 且摘要/引言/正文/结论首尾表述一致。 |
| **5. 全量自动化测试通过率** | `npm test`（涵盖插件结构、17 角色权限矩阵、门禁防绕过、领域 CLI 六大子命令及端到端协作工作流模拟）通过率 **100%**。 |

---

## 9. `v1.1.0` · Flow 1 (`bib-verification`) 架构增量契约章节

> [!IMPORTANT]
> **版本演进原则（零破坏增量升级）**：`v1.1.0` 保持 `v1.0.0` 的 **1 个总控 + 17 个专职角色编制不变**、零外部 NPM 依赖不变、对称零信任内核钩子与原 155 项单测 100% 向下兼容；将旧串行文献核查流程中经过大量实战打磨的学术文献核验真经，提炼下沉为毫秒级确定性本地 CLI（`citation-map`、`lit-lookup`、双模式 `bib-canonicalize` & `bib-audit`）与标准检索手册（`scholarly-sources-playbook.md`），一次性打通**「场景 A：从零写新论文全链路防张冠李戴」**与**「场景 B：已有 `.bib`（+ 可选论文正文）多路并行专项体检与无损修整」**。

### 9.1 用户已拍板锁定的 3 项核心业务策略（Binding Product Decisions）

| 决策项 | 锁定策略（必须 100% 严格按此落地） |
| :--- | :--- |
| **策略 ①：预印本已正式发表时的条目升格规则** | • **场景 A（从零写新论文，新建库）**：无历史引用包袱，默认开启 `--upgrade-preprints auto` **全自动一步升格**为正式会议/期刊版（`@article` / `@inproceedings`），**强制用发表版核准的完整作者名单+严格顺序与标题覆盖旧预印本字段**，剥离 `10.48550` 预印本 DOI 与 `eprint` 字段，并在卡片留底 `metadata.original_arxiv_id`。<br>• **场景 B（核查存量 `.bib`）**：先由 `citation-map` 检查正文引用句是否显式特指预印本（含 `arXiv / preprint / bioRxiv / medRxiv / SSRN / working paper` 字样 → 自动保留预印本并标注 `preprint_intent_in_text: true`）；对**无预印本特指**但已正式发表的条目，首轮默认以 `--upgrade-preprints suggest` 保守运行（核定作者全序/年份/DOI 等字段，保留原 `@misc/@unpublished` 不盲改类型，生成含完整发表版 BibTeX 代码块的 `preprintUpgradeSuggestions[]` 列入报告 §2.1），再由 `@coordinator` 调用 `ask_question` 向作者集中询问一次**「是否将这 N 条无特指预印本一键升格为正式发表版」**（确认则以 `--upgrade-preprints auto` 落盘，不确认则仅保留建议清单）。 |
| **策略 ②：`.bib` 格式风格基线与保 Key 保序规则** | • **场景 A（新建文献库）**：默认采用统一 **Google Scholar 风格**（`--style google-scholar`：`firstauthorYEARfirstword` Key + 冲突 `a/b` 后缀、刊物全称、`Last, First` 作者格式、裸 DOI、专名 `{BERT}` 花括号保护、全局字母排序）。<br>• **场景 B（核查或沿用用户已有 `.bib`）**：默认启用 **`0.6`（60%）多数派主导风格推断（`--style infer`）+ 100% 保留原 Citation Key（`--preserve-keys`）+ 100% 保留原条目顺序（`--preserve-order`）**，统一剥壳为裸 DOI `10.xxxx/...` 并删除与同条目 DOI 等价的重复解析 `url`；占比 `< 0.6` 无主导项保留各条目原写法绝不强改制造伪 Diff；同篇异名 Key 输出 `duplicateKeyAliases[]` 告警而绝不静默删 Key 导致正文断引。任何时候若用户口头指定特定风格，以用户指定为最高优先。 |
| **策略 ③：存量专项核查写回与正文只读红线** | • **`.bib` 安全备份与原子更新**：全部核查经 `lit-checker` 签发 `VERDICT: PASS` 后，先将用户原文件备份为 **`<原名>.bib.bak`**（支持 `--backup` 原子备份），再原子写回修整后的 `<原名>.bib`。<br>• **论文正文（`.tex/.md`）绝对只读**：查出 `❌不支持/疑似误引` 或 `⚠️部分支持` 时，**默认绝不修改用户正文半个字符**，仅在 `FINAL_verification_report.md` §5 精确列出 `文件:行号 + 前后2句原话 + 原文真实依据 + 具体修改建议`；仅当作者阅后主动指令改稿时才唤醒修稿角色。 |

---

### 9.2 双场景无缝融合编排（1 + 17 角色零膨胀）

1. **场景 A：全流程从零写新论文（内嵌三道防张冠李戴闸门）**
   - **Stage 1（建卡源头净水）**：`lit-researcher-1..M` 强制核定发表版完整作者名单+顺序、排查 OpenAlex `is_retracted` / CrossRef 撤稿、一步升格 5 类预印本、写入权威裸 DOI；`lit-checker` 独立盲核外部权威源真伪与原意。
   - **Stage 2（初稿逐点引文验收）**：`draft-checker` 不再仅凭肉眼抽查卡片两句话摘要，而是必跑 `paper-tools-cli.mjs citation-map` 提取各章全部 13+ 种 `\cite*` 的**所在句 + 前后 2 句完整语境**及 `hasQuote / hasNumber / multiKey` 标记；逐处核查 `multiKey` 合引分摊；凡命中 **`hasQuote`（带引号原话）**、**`hasNumber`（把具体数字/百分比归因给被引文献）** 或摘要不足判定且卡片缺对应全文锚点时，立即发 1 跳 `[query]` 唤醒常驻 `lit-researcher` 走 Tier 2 全文通道（`ar5iv` HTML → Unpaywall OA PDF → 本地 PDF → Firecrawl）核实，查无实据或闭源不可核（`🚫`）当场签发 `VERDICT: REVISE` 打回 `draft-writer-k` 修正。
   - **Stage 3（修稿增量引文守恒与僵尸清理）**：`revision-checker` 对修订 Diff 中所有新增或改动的含 `\cite*` 句子复跑前后 2 句五态核对；终检运行 `bib-audit --forbid-uncited` 清零 `📎` 僵尸条目。

2. **场景 B：存量 `.bib`（+ 可选 `.tex/.md` 正文）专项并行体检模式**
   - **轻量极速拉起**：总控识别用户仅需核查修整现有 `.bib`（及可选论文稿）时，**不拉起其余 15 个写论文角色**，全场仅拉起并行分片 **`lit-researcher-1..K` + 独立把关 `lit-checker`**（100 篇文献从旧串行 40~60 分钟缩短至单波并行 **5~8 分钟**）：
     - **Step 0（Coordinator，`< 1s`，0 Token）**：`init-workspace` → 运行 `paper-tools-cli.mjs citation-map --bib <用户.bib> [--tex <主.tex或目录>] --out-dir work/04-literature --context-sentences 2 --dominance-threshold 0.6 --batch-size 15`，瞬时产出条目索引、5 类预印本筛查、`0.6` 主导风格基线 `inferredStyle`、按 Key 倒排聚合的前后 2 句引用映射（无正文时优雅降级纯 `.bib` 核查）及工作量均衡分片 `shards[]`。
     - **Step 1（`lit-researcher-1..K` 真并行，单篇三事合一）**：各分片按 `shards[]` 领取 15~20 个 Key，每篇文献一次调取权威源同步完成 **① 10 个 `strictFields` 真伪与发表版全署名核定 + ② 全文引用点 `1..m` 三级递进五态裁决（`📎未引用` 零网络请求跳过）+ ③ 落盘安全编码独占卡片 `work/04-literature/cards/<safeFile>.json`**；随后调用 `bib-canonicalize --bib <用户.bib> --cards-dir work/04-literature/cards --out work/04-literature/references.bib --preserve-keys --preserve-order --style infer --upgrade-preprints suggest --citation-map work/04-literature/citation-map.json` 原子归并候选 `.bib`。
     - **Step 2（`lit-checker` 流式独立盲审与守恒终验）**：独立抽检外部源复核真伪、署名顺序与全文证据，不合格点对点 `@lit-researcher-k VERDICT: REVISE` 打回；全部通过后运行 `bib-audit --key-policy preserve --citation-map work/04-literature/citation-map.json` 硬校验三大数学统计守恒公式，产出 9 章节终审报告 `work/04-literature/audit/FINAL_verification_report.md`。
     - **Step 3（Coordinator 安全交付）**：按策略 ① 询问无特指预印本是否一键升格（若确认重跑 `--upgrade-preprints auto`），备份 `<原名>.bib.bak` 后原子更新原 `.bib`，向用户清晰呈报 `❌/⚠️` 正文误引定位修改建议表、`📰` 预印本升级清单与实质纠错 vs 格式统一双账本摘要。

---

### 9.3 文献核查 8 大领域业务规则契约（Domain Rules）

1. **发表版优先与完整作者署名硬核定**：不论原条目是否为预印本，`author`（完整作者名单 + 严格署名顺序 + 中间名缩写）与 `title` 一律按发表版 PDF 署名页 / CrossRef `message.author` / OpenAlex `authorships[]` 核定，严禁采信预印本作者名单。
2. **5 类预印本信号全景识别（`detectPreprintSignals`）**：
   - ① 条目类型为 `@misc`（无正式 `journal`/`booktitle`）或 `@unpublished`；
   - ② `journal/booktitle/howpublished/note/series` 含 `arXiv / CoRR / preprint / SSRN / bioRxiv / medRxiv / chemRxiv / techRxiv / Research Square / working paper`；
   - ③ 含 `eprint / archivePrefix / primaryClass / eprinttype` 任一字段；
   - ④ `doi` 前缀属预印本注册段：`10.48550`（arXiv DataCite）、`10.1101`（bioRxiv/medRxiv）、`10.2139/ssrn`（SSRN）、`10.26434`（ChemRxiv）、`10.21203`（Research Square）；
   - ⑤ `url / howpublished` 指向 `arxiv.org / ar5iv.org / ssrn.com / *rxiv.org / researchsquare.com`（无正式刊名时）。
   - **严禁污染红线**：正式会议/期刊条目（如无 DOI 的 NeurIPS/ICLR `@inproceedings`）与同篇预印本归并去重时，**严禁将 `10.48550/*` 预印本 DOI 或 `arxiv.org` URL 反向拷入正式版**！
3. **标识符四级优先级（`doi > url > eprint > isbn`）、裸 DOI 剥壳与防伪造**：
   - 权威核实有正式出版物 DOI 时必补齐，统一剥离 `https://(dx.)doi.org/` 与 `doi:` 外壳写成裸格式 `doi = {10.xxxx/...}`（完整保留合法括号如 Wiley SICI `10.1002/(SICI)...`）；
   - **仅删除与同条目 `doi` 不区分大小写完全等价的解析 `url`**，严禁删除 OpenReview、PMLR、ACL Anthology、GitHub 或无 DOI 条目的有效访问 URL；
   - CrossRef 书目检索必须通过「归一化标题 + 第一作者姓 + 年份（容差 `±1` 辨析 Online-First）+ venue」**唯一高置信匹配门禁**，多候选歧义宁缺毋滥；**严禁根据 ScienceDirect `/pii/S...` 链接或页码规律猜测伪造 DOI**。
4. **`strictFields`（10 个实质字段）vs `ignoredDiffPatterns`（5 类表面差异）双账本隔离**：
   - **实质字段账本（`substantiveFixes`）**：仅 `title, author, journal, booktitle, year, volume, number, pages, doi, publisher` 10 个字段去除表面差异后的真实错漏（须附权威 URL 证据）计入真实性错误/实质修正；
   - **格式统一账本（`formattingNormalizations`）**：① 句子大小写 vs 标题大小写、② 页码 `--` vs `-`、③ `{WORD}` 花括号保护、④ 作者分隔符 `and` vs `;`、⑤ 末尾标点，以及剥裸 DOI / 删重复 DOI-URL 统一归入格式规范化账本，严禁虚报为真实性错误。
5. **13+ 种引用命令递归扫描与前后 2 句上下文聚合（`citation-map`）**：
   - 递归解析主 `.tex` 的 `\input / \include / \subfile`（限制在 `--cwd` 内并用真实路径 `visited` 集合防循环死锁）及 `.md` 引用；完整覆盖标准/`natbib`/`biblatex` 单组与多组命令（含 `\supercite`、`\smartcite`、`\cites`、`\parencites`、`\textcites`），**显式排除交叉引用 `\cref / \Cref`**；
   - 逐处提取**所在句 + 前后各 2 句原话**，自动标注 `hasQuote`（引号原话）、`hasNumber`（外引他文具体数字/百分比）、`multiKey`（多篇合引），按 `bib key` 倒排聚合并单列 `uncitedKeys`（`📎`）。
6. **学术权威源检索防坑手册（`scholarly-sources-playbook.md`）**：
   - **Tier 1 元数据与摘要层**：URL 内嵌 DOI 直提 → `doi.org` (`Accept: application/x-bibtex`) → CrossRef `/works/{doi}`（含 `update-to` 撤稿核查）→ **OpenAlex 免费 Singleton `/works/https://doi.org/{doi}`**（无损还原 `abstract_inverted_index` 倒排摘要、读 `authorships[]` 署名顺序、`is_retracted` 撤稿布尔值、`referenced_works` 溯源；辨析 `is_oa / has_fulltext / has_content.pdf($0.01禁自动调) / has_content.grobid_xml`；**重定向外链强制剥离 `OPENALEX_API_KEY`**）→ Semantic Scholar / arXiv Atom。
   - **Tier 2 全文获取瀑布流**：`https://ar5iv.org/abs/{id}`（及 `arxiv.org/html/{id}`）结构化 HTML 全文 → Unpaywall `/v2/{doi}` 与 OpenAlex `best_oa_location.pdf_url` 免费 OA PDF → 工作区本地 PDF → Firecrawl 抓取出版社页（Windows 下设 `PYTHONIOENCODING=utf-8`；Google Scholar 禁用失稳 `sort by date` 改用 `as_ylo/as_yhi`；**严禁将 Scholar 列表截断的 `...` 标题/作者直接当真值入库**；识别 LNCS/LNNS 为会议书系而非 JCR Q1 期刊）。
7. **3 条硬触发必查全文条件 + 五态裁决与反幻觉红线**：
   - 凡命中 **① Tier 1 摘要判 `⚠️部分支持` 或 `❌不支持`、② `hasQuote === true`、③ `hasNumber === true`**，强制升级 Tier 2 查全文具体章节/表/图！
   - 若闭源付费墙且无 OA/本地全文，必须诚实降级标注为 **`🚫无法核查（仅摘要，全文不可得）`**（`UNVERIFIABLE`），**严禁凭大模型记忆判 `✅支持`**；所有 `✅/⚠️/❌` 裁决必须附真实抓到的原文摘录 `source_excerpt` 与位置/URL。
8. **三大统计守恒与 9 章节终审报告契约（`FINAL_verification_report.md`）**：
   - **守恒公式 1（真实性四态闭合）**：`✅正确 + ⚠️已修正 + ❌仍有错误 + 🚫无法访问 === N`（`📰预印本但已发表` 作为正交独立维度单独统计）；
   - **守恒公式 2（格式与标识符闭合）**：`已按统一基线规范（含无 DOI 合规 fallback） + 待人工确认（多候选歧义 / 无可用标识符） === N`；
   - **守恒公式 3（引用对应性五态闭合）**：按条目最严结论归并（严重度 `❌ > ⚠️ > 🚫 > ✅`），**`✅支持 + ⚠️部分支持 + ❌不支持/疑似误引 + 🚫无法核查 + 📎未被正文引用 === N`**（同时双轨汇报被引用 Key 数 `k` 与总引用点数 `m`）。
   - **`work/04-literature/audit/FINAL_verification_report.md` 固定 9 章节结构**：
     1. `§1 参考文献真实性核查总览`（四态守恒统计表 + `📰` 独立计数 + 撤稿核查结果）
     2. `§2 实质性元数据修正清单`（`strictFields` 修改前后对比 + 权威源 URL；含 `§2.1 📰 预印本 → 正式发表版升级清单（附完整 BibTeX）` 与 `§2.2 格式统一、裸 DOI 覆盖与多候选待确认清单`）
     3. `§3 无法访问或受限验证文献清单`（`🚫` 条目及已尝试检索源记录）
     4. `§4 正文引用内容对应性统计总表`（五态守恒校验 `= N`、被引用 Key 数 `k` vs 总引用点数 `m`、Tier 1 vs Tier 2 全文核验占比）
     5. `§5 ⚠️部分支持 / ❌不支持（疑似误引）核心修订建议清单`（按 `文件:行号` 列明前后 2 句原话、风险标签、被引原文真实摘录与具体改法建议——**绝不私改正文**）
     6. `§6 📎 未被正文引用的僵尸条目与同篇异名 Key 清单`（`uncitedEntries` 与 `duplicateKeyAliases`）
     7. `§7 文献库整体健康度评估与高频问题画像`
     8. `§8 面向作者的后续操作建议`（含 `.bib.bak` 回滚说明与可选一键改稿引导）
     9. `§9 核查环境、工具链回执与 15 项硬性自检表`（时间戳、`bib-audit` 退出码与三道守恒公式核验回执）

---

## 10. `v1.2.0` · Flow 2 (`latex-paper-workflow`) 深度融合与第 18 专职角色产品规格增量契约

> [!IMPORTANT]
> **版本演进原则（去单线程旧壳、留硬核学术真经 + 第 18 角色专职反汇报/去 AI 味）**：
> `v1.2.0` 彻底摒弃原 `latex-paper-workflow` 笨重的 `parallel: false` + `newChatPerItem: true` 单线程失忆循环外壳，将其**七节专业术语表、未定刊参考基准（`venuePolicy`）、五行章节卡、动笔前审稿视角预审（Outline Pre-Review）以及四大压箱底规范库（`cs-paper`、`paper-rigor`、`paper-figure-table`、`ICLR_review_problem`）**100% 吸收进并行 `/swarm` 与确定性本地 CLI；同时按用户最终拍板，**精准新增第 18 个专职角色 `deai-checker`（`accept-paper-swarm-deai-checker`）**、保留**双模式受控橙色 `\authorcheck{TBD: ...}`**，并升级 **`inputs/template/` vs `work/` vs `deliverables/<初始标题> paper/` 三区物理隔离交付**，保持原 174 项自动化测试零回归！

### 10.1 用户已拍板锁定的 4 项核心业务决策（Binding Product Decisions）

| 拍板事项 | 用户最终确认方案（最高优先级，全仓唯一准绳） | 工程防翻车配套 |
| :--- | :--- | :--- |
| **1. 双模式作者交互与受控橙色 `\authorcheck{TBD: ...}`** | **模式 A（互动优先）**：遇不确定项或重大立意取舍时，总控优先在战略节点停下来合并询问作者，确认后直接写实；<br>**模式 B（无反馈/全自动兜底）**：若作者未反馈或无人值守，顺畅写完整篇并用显眼橙色 **`\authorcheck{TBD: 需补充的具体说明}`** 挖空交给作者决定（绝不瞎编；**严禁裸写 `TODO/FIXME/PLACEHOLDER` 或把内部流程话术抄进正文**）。 | ① `\@ifpackageloaded{xcolor}` 自适应定义橙色 `\authorcheck` 宏，杜绝 `IEEEtran`/`acmart` 宏包选项冲突；<br>② `draft-checker` 逐处对照 `03-assets` 反查——源码或 CSV 明明能查到却偷懒挖空的，一律 `REVISE` 打回；<br>③ `manuscript-lint` 默认合法放行 `\authorcheck{...}` 并自动提取为 `pendingAuthorChecks: [{file, line, content}]` 汇总进 `paper-delivery.md`，投稿前支持 `--strict-submission` 一键清零阻断检查。 |
| **2. 图表题注与 `Mean / Std` 排版风格** | **范文实测惯例最高优先**；无范文时默认采用**「Table 表上 1 句精炼短标题 + Figure 图下自包含导读」**分流；均值与标准差在 AI/ML/CV/NLP 默认单行 `$88.42 \pm 0.31$`（防爆页），在演化计算/多基准科学计数法大表中切换为 `\multirow` `Mean / Std` 上下两行制，且**全稿严格统一**。 | `manuscript-lint` T1–T10 静态核查纯正 `booktabs` 三线表、`\label` 必在 `\caption` 后、表题图注上下位置、同列小数精度对齐、以及 `↓` 越小越优指标列加粗最大值标反预警。 |
| **3. 模板、草稿、成品三区物理隔离** | • **`inputs/template/`**：原始空白官方模板（**100% 物理只读**）；<br>• **`work/`**：Swarm 内部过程草稿、黑板账本与各组 `audit/` 审查单；<br>• **`deliverables/<初始标题> paper/`**：干净独立、可直接本地编译或上传 Overleaf 的**最终成品工程**（同级外层交付 `paper-delivery.md` 与 `terminology-glossary.md`）。 | 新增第 9 个确定性 CLI 子命令 `stage-deliverable`：字节级只读拷贝原模板 `.cls/.sty/.bst`（附 SHA-256 防篡改回执）+ 终稿 `.tex`、`references.bib`、图表与可选 `main.pdf`，自动剥离 `.aux/.log/.out/.bbl/.blg/.synctex.gz/.fdb_latexmk/.fls` 编译垃圾；标题后续精炼变更时物理文件夹名 `<初始标题> paper` 全程锁死不变。 |
| **4. 新增第 18 专职角色 `deai-checker` + `D1–D5` 静态引擎** | 在原 17 专职角色基础上新增第 18 专职角色 **`deai-checker`（去 AI 味与学者作者身份专属检查员）**，采用**「信息隔离盲读」**机制，在 Stage 2 初稿关（与 `draft-checker` 并行）和 Stage 4 修稿终关（与 `revision-checker` 并行）双关死守第一人称人类学者叙事身份。 | ① 物理权限锁与规则双重禁止 `deai-checker` 读写任何 `.tex` 正文及读取内部任务卡/审稿工单；<br>② `manuscript-lint` 新增 `D1–D5` 反乙方交差汇报腔、反代码/日志审计腔、反提示词免责复读腔、反 PPT 周报短标签体与 60+ AI 塑料词静态扫描。 |

---

### 10.2 第 18 专职角色规格：`deai-checker`（去 AI 味与学者作者身份专属检查员）

| 角色名（Skill 目录） | 并行与配对模式 | 允许读取输入（信息隔离盲读白名单） | 独占可写输出路径 | 核心职责（5 大学者叙事把关法） | 严格禁区（物理钩子 + 协议双锁） | 打回标准（`DEAI_VERDICT: REVISE`） |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **`deai-checker`**<br>`accept-paper-swarm-deai-checker` | Stage 2 与 `draft-checker` **双岗并行审初稿**；Stage 4 与 `revision-checker` **双岗并行审修订终稿**（零串行排队延迟） | 仅允许读取：<br>1. 待审章节 `.tex`（`work/06-drafts/sections/*.tex` 或 `work/09-revisions/sections/*.tex`）；<br>2. 人类范文提炼的 `work/02-style/output/writing-standard.md` + `terminology-glossary.json`；<br>3. `references/academic-prose-and-expression.md`；<br>4. `manuscript-lint` 的 `deaiViolations[]` / `styleViolations[]` 输出。 | `work/06-drafts/audit/deai-*.md`、`work/09-revisions/audit/deai-*.md`、`work/blackboard/state.json`、`work/blackboard/tickets/deai-checker*.json` | 1. **作者身份锚定**：确保全文 `We` 始终是提出科学问题与剖析机制的第一人称研究者，严抓滑向“向用户交差汇报的助理”或“核对源码日志的审计员”；<br>2. **实验章去播音员报菜名腔**：打回 *"A gets 81%, B gets 83%, ours gets 85%"* 纯报数流水账，要求改为「对比规律 → 机制成因解释 → 边界/反常点分析」；<br>3. **段落呼吸感与去广播体操节奏**：打碎固定句数、段首扎堆 `Moreover/Furthermore`、段尾机械喊有效性口号与满篇 `Not only... but also...`；<br>4. **自然学术分寸感**：将生硬“特此声明不代表……”免责补丁腔改为自然学术条件句；<br>5. **去空洞自吹修饰词**：清扫无实据的 `remarkable, seamless, holistic, superior` 等塑料词。 | **绝不读取**任何内部派单与审计文件（严禁读 `work/05-outline/**`、`work/08-reviews/**`、`conflicts-and-gaps.json`、`frozen-metrics.json`），保持 100% 纯净人类编辑盲读视角；**绝不亲手修改**任何 `.tex` 正文或 `deliverables/**`；**不掺和**核对实验数字与文献真伪（由搭档 `draft-checker`/`revision-checker` 专责）。 | 1. 存在任意 `D1/D2` 乙方汇报腔或代码/日志审计单腔残留；<br>2. 实验段落连续 `>= 3` 句纯报表格数字而无机制或规律分析；<br>3. 残留生硬提示词复读免责句、审稿回复补丁腔或 PPT 粗体标签列表；<br>4. 段落句首连接词机械堆砌或段尾重复口号化总结。 |

---

### 10.3 并行写论文的全稿一致性六重保障与模拟审稿双波段赋能

#### 10.3.1 多写手并发执笔的全稿一致性六重锁
1. **混合弹性分片策略**：「首尾同人（`Abstract + Intro + Conclusion` 默认绑给 `draft-writer-1`，确保全篇立意与五位面天然统一）+ 主干并行（`Related Work / Method / Experiments`，其中 `> 1500` 词重型长章按相邻 `\subsection` 拆分为 `sec-03a/03b` 并行写）+ 主附同源（支撑某章的定理证明或详表附录直接绑给写该章正文的同一分片写手）」。词数上限硬控防超页，下限以讲透论证为准，**严禁凑字数灌水或机械填槽**。
2. **缩写首次展开零撞车（`acronym_registry[]` + 阅读序双作用域状态机）**：`outline-planner` 在 `section-task-cards.json` 为每个缩写指定唯一首次展开章节 `first_expand_in`（摘要独立单算；首展章必须写全称+括号缩写，后续并行章直接用缩写严禁二次展开）；`manuscript-lint` 支持单章 `--task-card` 契约核查及全稿按 `main.tex` `\input` 真实阅读序扫描 `abstract` 与 `body` 独立作用域（精准捕获 `duplicate_expansion`、`unexpanded_first_use`、`single_use_acronym`）。
3. **防跨章车轱辘话（`concept_ownership[]` + `do_not_repeat[]`）**：每个核心背景痛点、符号定义、公共实验设置或主要局限在大纲中指定**唯一主讲章**，其余并行章任务卡写入 `do_not_repeat` 禁讲清单（提及时仅限半句 `Section~\ref{...}` 回指）。
4. **上下章丝滑衔接契约**：每张五行章节卡显式定义承上句（`entry_hook`）、启下句（`exit_bridge`）与预分配跨章 `\label{sec|eq|tab|fig:...}`；合稿后由 `draft-checker` 先执行**脱离任务卡的「冷读者盲读 6 问复述测试」**再做白盒核账。
5. **专名/符号/数字/引文四大唯一真值源**：升级七节术语体系（锁定**本文自提方法与子模块唯一英文主名称**，按 `adopted / modified / proposed` 三分法溯源，无文献依据的花哨造词标 `pending/rejected` 退回平实描述，扫描 `avoid_variants` 混写词）+ `global-macros.tex` + `frozen-metrics.json`（含评测协议、全口径成本与 `negative_or_mixed_findings[]` 诚实退化项）+ `citation-map` 前后 2 句跨章聚合。
6. **双岗并行终审缝合**：Stage 2 初稿（`draft-checker ∥ deai-checker`）与 Stage 4 修稿（`revision-checker ∥ deai-checker`）双重把关，确保标题、摘要、3–4 条独立贡献、主证据与结论**五位面 100% 同步**且零补丁痕迹。

#### 10.3.2 模拟审稿组（`sim-critic` + `critic-checker`）双波段介入机制
1. **第一波：动笔前 200 行大纲快速预审（Stage 2b `Outline Pre-Review` —— 拔高全篇思路）**
   - `outline-planner` 输出初版大纲四件套（`OUTLINE_STATUS: READY_FOR_PREREVIEW`）后，在扇出多路 `draft-writer` 之前，先行唤醒 `sim-critic-1`（审方法闭环、训练/推理分离、公式↔源码一致性、理论存在性 vs 算法可达性）与 `sim-critic-2`（审五位面对齐、3–4 条贡献反拆条注水/反换皮造词、主张边界与 25 个子方向必答探针），输出 `prereview-critic-{1,2}.json`（`CRITIC_STATUS: PREREVIEW_READY`）。
   - `critic-checker` 交叉核实后产出 40–100 行四节《写作前修改清单》`work/05-outline/audit/outline-prereview.md`：存在阻断硬伤签发 `VERDICT: PREREVIEW_REVISE` 点对点打回 `@outline-planner` 1 跳秒改大纲；零阻断硬伤签发 `VERDICT: PREREVIEW_PASS`（将写作注意事项注入章节卡 `pre_review_guardrails[]`），再由 `@coordinator` 扇出 `draft-writer-1..S` 全速写初稿。预审完后组 8 原地 `swarm_wait` 0-Token 待命，Stage 3 直接热复用。
2. **第二波：Pass A 成稿后 ICLR 题库靶向盲审与反向挖潜（Stage 3 —— 把内容写厚写透）**
   - `sim-critic-1..3` 按分片挂载 **ICLR 12 大高频拒稿死穴 + 25 个细分研究方向专属漏项探针**（每条意见标注 `iclr_category` 与 `gap_nature: presentation_unclear | overclaimed_scope | missing_material`）。
   - `critic-checker` 执行**三分流智能分诊 + 存量资产反向挖潜**：对代码/CSV 日志中已有但初稿未写透的方差稳定性、分桶规律、耗时显存与算子机制，发工单联动 `@asset-organizer` / `@lit-researcher` 提取实证后转为无痕 `MUST_FIX` 交 `paper-reviser` 写深写透；超界主张转为收窄范围与五位面同步的 `MUST_FIX`；外围苛求补实验隔离进 `filtered-unrealistic.json`；唯独核心立意致命缺口整理为具体 A/B 双选项进入 HITL #2（`NEEDS_AUTHOR_DECISION`）。

---

### 10.4 `v1.2.0` 新增量化验收指标补充（Incremental DoD）

| 验收维度 | `v1.2.0` 量化通过标准 |
| :--- | :--- |
| **1. 1 + 18 角色编制与门禁完备性** | `PAPER_SWARM_ROLES` 扩展为 **18 个专职角色**（`1 + 18 = 19` 个 `SKILL.md`），`npm run validate` **0 Errors / 0 Warnings**；`deai-checker` 物理禁写正文与交付区、禁读内部任务卡与审稿工单，`DEAI_VERDICT: PASS\|REVISE` 及大纲预审 `PREREVIEW_*` 状态门禁 100% 拦截无文件空口交卷。 |
| **2. 三区物理隔离与防篡改交付** | `stage-deliverable` 将模板、终稿 `.tex`、`references.bib`、图表与可选 `main.pdf` 干净组装至 `<paperOutputRoot \|\| deliverables>/<locked_paper_folder_name>/`，**0 残留** `.aux/.log/.out/.bbl/.blg/.synctex.gz/.fdb_latexmk/.fls`，生成 `.cls/.sty/.bst` SHA-256 只读一致性回执、四节 `paper-delivery.md`（含 `pendingAuthorChecks[]` 行号清单）与独立 `terminology-glossary.md`，且拦截任何路径穿越与符号链接逃逸。 |
| **3. 静态学术引擎零误伤与线性性能** | `manuscript-lint` 完整覆盖受控 `\authorcheck` + `--strict-submission`、阅读序双作用域缩写状态机、`avoid_variants` 术语扫描、`D1–D5` 去 AI/反汇报审计引擎、`M1–M7` 文风引擎、`T1–T10` 三线表与图表引擎、双盲致谢阻断与单盲假作者检测；全部正则保持 $O(N)$ 线性复杂度（45KB 对抗样本 `< 200ms`），且现有 **174 项存量单测 100% 绿灯通过**。 |

---

## 11. `v1.3.0` · Flow 3 & Flow 4（`pdf-ocr-workflow` + `writing-standard-workflow`）深度融合产品规格增量契约

> [!IMPORTANT]
> **版本演进原则（严格维持 `1 总控 + 18 专职角色` 零角色膨胀、原生分片并发、严守五道零信任内核锁）**：
> `v1.3.0` 彻底淘汰原单线程工作流 `parallel: false + newChatPerItem: true` 串行失忆外壳、「`[Table N — 详见原文]` 偷懒跳过表格转录」以及「核查员既看图又手改文件 / 写作标准自产自检」的设计糟粕；将 **300 DPI 高清页图唯一事实真源、每 `<=10` 页独立派驻专属 `pdf-checker-v` 分片并发盲核、SHA-256 脏页指纹锁、语言零翻译最高铁律、按章独立 `0—7` 栏目去内容化写作标准体系与四大同源运行模式** 无损熔铸进 `accept-paper-swarm`，保持现有 **195 项存量单测 100% 向下兼容零回归**！

### 11.1 用户已拍板锁定的 4 项核心铁律与业务决策（Binding Product Decisions）

| 拍板事项 | 用户亲自拍板锁定的唯一方案（最高优先级准绳） | 底层确定性硬保障 |
| :--- | :--- | :--- |
| **1. 每 `<=10` 页独立派驻 1 个专属 `pdf-checker-v` 分片并发盲核（第 1 铁律！）** | **严禁让同一个 `pdf-checker` 会话循环累积几十张高清大图**！由 `pdf-probe` 按 `ceil(targetPages / 10)` 自动均衡切出独立检查员分片 `verifyShards[]` 与 `checkerTasks[]`（绝不跨 PDF 混装；例如 24 页论文自动拉起 `pdf-checker-1`［1–8 页］、`pdf-checker-2`［9–16 页］、`pdf-checker-3`［17–24 页］并发盲核），**每个 `pdf-checker-v` 在全新独立上下文里全生命周期最多只加载 `<=10` 张 300 DPI 原图**！提取端 `pdf-reader` 遇 `>10` 页扫描/乱码需看图视觉 OCR 时，同样按每片 `<=10` 页生成 `visualOcrSubShards[]` 派生子分片防注意力发散。 | ① **零视觉注意力发散**：单会话永远 `<=10` 张 300 DPI `page_NNN.png`，二级角标、公式符号、三线表小数点逐字盯死，多片并发吞吐提速 2~4 倍；<br>② **跨片交界零断裂**：`pdf-render-pages --md` 自动附带分片交界处上下各 **5 行纯文本衔接锚点（`prevBoundaryContext` / `nextBoundaryContext`）**，跨页断句与续表零漏检；<br>③ **局部打回 + 全覆盖合龙**：第 9–16 页有错仅由 `pdf-checker-2` 打回修该段并按 SHA-256 脏页指纹锁复看脏页 PNG，其余分片 0 Token 休眠；`pdf-md-lint --check-audit-coverage` 硬校验全部分片 100% 覆盖必检页集且全部 `VERDICT: PASS` 后自动归并生成整篇 `audit/paper-XX-check.md`。 |
| **2. 专项成品净室目录与范文备查热复用** | • **模式 B（批量 PDF 转高保真 MD）** 导出至 `deliverables/pdf-markdown/<pdfSlug>/` + 批次总表 `ocr-verification-summary.md`；<br>• **模式 C（提炼写作标准包）** 导出至 `deliverables/writing-standards/`（默认附带已核验 `exemplars-md/` 备查，支持 `--no-exemplars-md` 省略及 `--paper-output-root` 自定义输出目录）；沉淀出的标准包后续放入新项目 `inputs/writing-standards/` 可免重提炼秒进大纲阶段。 | `stage-deliverable --mode paper \| pdf-markdown \| writing-standards` 全程经 `assertSafeOutputTarget` 逐级 `lstatSync` 拦截符号链接 / Windows Junction 写逃逸，且 **100% 物理剥离 `work/02-style/process/**` 与 `audit/**` 内部过程文件**。 |
| **3. 第 4 栏句式骨架与带坐标短例证分列隔离** | 主列放置 **100% 剥净范文专名与裸实验数字的 `[SLOT]` 去内容化英文骨架（强制绑死使用场景与必要成立条件）**；右侧独立参考列放置带 `[P1 §3.2 ¶1]` 精简坐标的原文短例句切片（**硬限 `<=35` 英文词**，醒目标注仅供体会语法搭配、严禁改词搬入新稿）。 | `style-lint` Engine S2 & S3 确定性硬查：骨架列必含 `[UPPERCASE_SLOT]`、零裸数字（小数/百分比/`pp`/`p<0.05`/倍数）、零黑名单专名、必配场景与成立条件、零 `>=10-gram` 重合；例证列超 `35` 词或无坐标直接报错阻断。 |
| **4. 超长范文 300 DPI 看图盲核范围** | • **模式 B（`--mode pdf-markdown`）**：无条件对 **100% 全页** 按 `<=10` 页独立分片执行 300 DPI 视觉真源盲核；<br>• **模式 A（`--mode full-paper`）**：对 **「主正文 + 参考文献 + 全部含数学公式/表格/算法框/扫描乱码的附录页」** 100% 按 `<=10` 页分片 300 DPI 盲核，仅纯散文长附录页走 `pdf-md-lint` 静态门禁核验。 | `pdf-probe` 自动检测附录起始页并扫描每页公式/表格/算法/乱码特征，精确输出必看图页集 `targetVerifyPages[]` 与对应 `verifyShards[]` / `checkerTasks[]`，核心公式与实验表零漏检。 |

---

### 11.2 四大同源编排模式路由与 `inputs/writing-standards/` 热复用契约

在不新增任何专职角色（严格保持 `PAPER_SWARM_ROLES` **18 个专职角色**不变）的前提下，总控 `coordinator` 按用户意图智能拉起最小必要职能组（无关角色 0 启动、0 Token）：

| 编排模式 | 用户触发场景 | 实际拉起的专职角色集合 | 确定性收口与净室交付产物（`deliverables/`） |
| :--- | :--- | :--- | :--- |
| **模式 A：全流程写论文直通车**（`full-paper`） | 提供范文 PDF（或已沉淀的 `inputs/writing-standards/` 标准包）+ 源码/实验数据/笔记 + 目标刊物/模板，撰写投稿级 LaTeX 论文 | **全 9 组 18 角色**按 Stage 1 → 2a/2b/2c/2d → 3 → 4 推进（组 1 按 `checkerTasks[]` 并发拉起 `pdf-checker-1..V`；若已提供 `inputs/writing-standards/` 且无新范文 PDF，跳过组 1，`style-builder` 仅结合当前 `venue-profile.json` 与 `src/results` 做轻量项目级校准） | `deliverables/<locked_paper_folder_name>/`（洁净 `.tex` + `.cls/.sty/.bst` + 图 + `references.bib` + `main.pdf`）+ `paper-delivery.md` + `terminology-glossary.md` |
| **模式 B：批量 PDF 高保真转 MD 专项**（`pdf-markdown`） | 提供 PDF 文件夹或文件列表，要求批量高保真转录为结构化 Markdown 并逐页 300 DPI 盲核 | **仅拉起组 1**：`pdf-reader-1..N`（多篇 100% 并发）+ **`pdf-checker-1..V`**（严格按 `pdf-probe --mode pdf-markdown` 的 `checkerTasks[]` 每 `<=10` 页 1 个独立分片并发盲核） | `stage-deliverable --mode pdf-markdown` 导出至 `deliverables/pdf-markdown/<pdfSlug>/`（`00-frontmatter.md .. NN-references.md` + `README.md` + `<pdfSlug>.full.md` + `<pdfSlug>.layout.json` + `VERIFICATION-REPORT.md`）+ 批次总表 `deliverables/pdf-markdown/ocr-verification-summary.md` |
| **模式 C：按章写作标准包提炼专项**（`writing-standards`） | 提供领域参考论文 PDF 文件夹（或已核验 MD 文件夹），要求提炼可跨项目复用的按章《领域写作标准包》 | **仅拉起组 1 + 组 2**（输入已是高保真 MD 时跳过组 1，仅拉起 `style-builder`［`>=5` 篇时可分片 `style-builder-1..C`］+ `style-checker`，运行 `style-lint --mode standalone`） | `stage-deliverable --mode writing-standards` 导出至 `deliverables/writing-standards/`（`writing-standard.md` + `sections/std-*.md` + `sections/std-cross-check.md` + 七节可读版 `domain-terminology.md` + `terminology-glossary.json` + `quarantine-blacklist.json` + 默认附带 `exemplars-md/`［传 `--no-exemplars-md` 可省略］；**100% 剥离 `process/**` 与 `audit/**`**） |
| **模式 D：存量 `.bib` 体检与统一专项**（`bib-audit`） | 提供已有 `.bib`（及可选 `.tex/.md`），要求多路并行核查文献真伪/撤稿/前后 2 句对应性并统一格式 | **仅拉起组 4**：`lit-researcher-1..K` + `lit-checker` | 备份 `<用户.bib>.bak` 后原子更新 `<用户.bib>`（正文零改动）+ 九节报告 `work/04-literature/audit/FINAL_verification_report.md` |

---

### 11.3 Group 1 升级规格：高保真 PDF 转 Markdown 与每 `<=10` 页独立 `pdf-checker-v` 视觉真源盲核

1. **规划与无失忆弹性提取（`pdf-probe` + `pdf-reader-1..N`）**：
   - **确定性分段**：`<=25` 页整篇直抽；`>25` 页由 `pdf-probe` 按 `chunks = ceil(P / 25)` 均衡切分（每段严格落在 `13..25` 页，杜绝尾段碎片），并在同一 `pdf-reader-k` 会话内按段步进 `write_file(Append: true)` 追加（单次写入 `<=200` 行防截断，完整保留前文标题树与数学符号约定）；遇扫描/乱码需看图视觉 OCR 且 `>10` 页时，按 `visualOcrSubShards[]`（每片 `<=10` 页）派生子分片并发转写后再统一合拢，杜绝提取端累图失焦。
   - **语言零翻译最高铁律（违反即定性 `critical`）**：原文什么语言就必须 100% 输出什么语言（英文 SCI 论文 100% 输出英文、中文输出中文、多语混排各自保留原语种），严禁因中文提示词将英文段落或图注误译为中文。
   - **10 类扁平化公式重建 + 全量三线表转录铁律**：所有行内与块级公式统一重建为合法 `$...$` 与 `$$... \tag{n}$$`（严禁 `\(...\)` 或 `\[...\]`）；原图物理印刷模糊无法 100% 确信处诚实插入 `<!-- ocr-ambiguous: page N, detail -->` 绝不脑补；**表格必须 100% 完整还原全部行列、多级表头、`±` 误差与加粗标记（超宽/跨行列合并表允许标准 HTML `<table>`），严禁出现 `[Table N — 详见原文]` 等任何偷懒占位符**！
   - **双视图范文产物**：`pdf-reader-k` 落盘带连续 `<!-- page: 1 --> .. <!-- page: P -->` 的 `work/01-exemplars/parsed/paper-XX.md` 与 `paper-XX.layout.json`，并在交卷前必跑 `pdf-md-lint --split-chapters-out work/01-exemplars/parsed/paper-XX` 清零静态错误且自动派生 `00-frontmatter.md .. NN-references.md + README.md` 分章视图。

2. **独立 300 DPI 真源渲染、每 `<=10` 页专属 `pdf-checker-v` 盲核与脏页指纹锁**：
   - **独立真源渲染**：每个专属分片 `pdf-checker-v` 绝不信任上游截图，直接对原始只读 PDF 调用 `pdf-render-pages --dpi 300 --pages <shardPages> --md work/01-exemplars/parsed/paper-XX.md`，将本分片负责的 **`<=10` 张 `page_NNN.png`** 渲染至自身 `<appData>/brain/<conv-id>/scratch/pdf-verify/paper-XX/images/`（跨轮次缓存复用），并获取本分片精确 `mdStartLine..mdEndLine` 及跨片交界上下 5 行纯文本衔接锚点（`prevBoundaryContext` / `nextBoundaryContext`）。
   - **三维逐页视觉盲核与零信任差异单**：`pdf-checker-v` 打开本分片 `<=10` 张 300 DPI 原图与对应 Markdown 行段，逐页核对 **① 原文完整性/双栏顺序/语言零互译、② 行内与块级公式上下标/符号/`\tag{n}` 等价、③ 标题树/全表数值逐格对齐/图题算法框/参考文献连号无粘连**，落盘分片报告 `work/01-exemplars/audit/shards/paper-XX-pAAA-BBB-check.md`（若触发 `VERDICT: REVISE`，在表中精确写出 `页码 | 行号 | 严重度 | Actual | 300 DPI 原图 Expected 标准答案` 及锁定通过页清单，**绝不亲手修改 `parsed/*.md`**）。
   - **局部外科手术返修 + SHA-256 脏页指纹秒级复核 + 100% 覆盖率合龙**：某分片报错仅唤醒对应 `pdf-reader-k` 外科手术修补涉事脏页行段，复核时涉事 `pdf-checker-v` 运行 `pdf-md-lint --baseline ... --allowed-dirty-pages ...` 确认未改动页 SHA-256 指纹未变后，**仅重看改过的脏页 PNG 秒级签发 `VERDICT: PASS`**（其余已通过分片全程 0 Token 安睡）；当某篇论文全部分片均 `PASS` 后，运行 `pdf-md-lint --check-audit-coverage work/01-exemplars/audit/shards` 硬核验必检页集 100% 覆盖无缺口并自动归并生成整篇 `work/01-exemplars/audit/paper-XX-check.md` 放行下游！

---

### 11.4 Group 2 升级规格：按章独立 `0—7` 栏目写作标准体系与下游最小上下文切片

1. **`work/02-style/process/` 与 `work/02-style/output/` 物理双目录隔离**：
   - **过程隔离区 `work/02-style/process/`**（仅 `style-builder*` 可写，`style-checker` 只读审计，下游写手禁读，净室导出 100% 剥离）：存放 `corpus-registry.json`（语料简称 `P1..Pm`、刊物、结构变体、局部 OCR 存疑备注）、候选术语三态归并记录及 `step-complete.json`（含 `prose_record_boundary`、`no_forced_tail_limitation`、`name_label_density`、`english_collocation_dual_check` 四项实质自检说明）。
   - **纯净交付区 `work/02-style/output/`**（零执行日志、零哈希、零 `WS-XX` 八字段官僚表，人类与下游 Agent 开箱即查）：存放全局总纲 `writing-standard.md`、机器可读术语库 `terminology-glossary.json`、检疫黑名单 `quarantine-blacklist.json`、**按章独立标准 `sections/std-*.md`** 以及 **跨章同构闭环短表 `sections/std-cross-check.md`**。

2. **按章 `0—7` 八栏标准（`10 模块 × 8 抽象层级 × 6 底层逻辑`）与核心防翻车规则**：
   - 遵循 `venuePolicy`（**写法从选定范文提炼，格式遵循目标投稿刊物**）动态生成适用章节标准（如 `std-00-title-abstract.md`、`std-01-intro.md`、`std-02-related-work.md`、`std-03-method.md`、`std-04-experiments-results.md`、`std-05-discussion-conclusion.md` 等），页首置顶 `[OPTIONAL_REFERENCE_ONLY]` 反机械填槽声明，固定包含 **0—7 八个栏目**：
     - `## 0. 全文同构与闭环`（本章与六位面的口径咬合短表）
     - `## 1. 宏观结构`（章节使命、主推荐功能块顺序、范文真实合法变体及选用条件）
     - `## 2. 小节组织`（子节拆分依据、去词汇化标题范式；`Title/Abstract` 无小节模块显式简注并按短语/信息顺序提炼）
     - `## 3. 段落模式与段间逻辑`（按论证功能给展开链与自然段间钩子；**严禁规定每段固定句数或段尾必加限制句**）
     - `## 4. 句式模板与句间逻辑`（四列物理分离：`写作功能 | 去内容化 [SLOT] 英文骨架 | 使用场景与成立条件 | 带 [Px §Y ¶Z] 坐标短例证 <=35 词`）
     - `## 5. 通用学术词汇与短语`（普通连接词与高频动宾搭配归入本栏，必须通过**「技术语义准确 + 英语母语搭配自然」双检**）
     - `## 6. 本章核心领域术语速查`（绑定一次锁定的全局稳定 ID `TERM-01..NN`；候选术语严格执行 `verified / pending / rejected` 三态隔离，`pending / rejected` 严禁混入 `preferred_terms` 常规推荐区）
     - `## 7. 本章专属反模式与避坑自查`（将方法对象/操作/输出、公式对象/索引/条件/边界、结果比较对象/误差、观察/解释/证明三级区分内嵌为本章简短自然语言红线与正反例；`style-lint` 对第 7 栏反例区与代码块自动豁免禁词误报）
   - **`sections/std-cross-check.md`**：以 `对应位置 | 应一致的信息与口径 | 衔接写法惯例 | 常见脱节错误` 四列短表锁死 **标题—摘要—引言贡献—方法—实验结果—结论** 六位面同构、共同前提唯一主讲位与独立图表最小自包含条件。

3. **Stage 2–4 下游按章最小上下文精准投喂矩阵（Context Slicing）**：
   - **`outline-planner`**：读取 `writing-standard.md` + `sections/std-cross-check.md` + 各章 `std-*.md` 栏目 0–2 + `terminology-glossary.json`，在 `section-task-cards.json` 每张章节卡显式绑定 `style_section_paths: ["work/02-style/output/sections/std-XX-*.md"]`。
   - **`draft-writer-1..S` & `paper-reviser-1..P`**：仅按负责章节挂载对应的 1~2 份 `sections/std-XX-*.md` + `terminology-glossary.json`（不加载无关章节标准，无关规则噪音降低 70%+）。
   - **`draft-checker` & `revision-checker`**：单章核对对应 `std-XX-*.md` 栏目 0/6/7 科研完备度；全稿合拢核对 `sections/std-cross-check.md` 六位面闭环。
   - **`deai-checker`（坚守盲读防火墙）**：在**严禁读取 `05-outline/**`、`08-reviews/**`、`process/**`、`frozen-metrics.json`** 的前提下，按待审 `.tex` 章节文件名自主匹配挂载同章 `sections/std-XX-*.md`（重点读栏目 3、4、5、7 人类顶刊语感标尺），实现「破 AI 汇报/审计腔 + 立人类学者叙事节奏」双重把关。

---

### 11.5 `v1.3.0` 新增量化验收指标补充（Incremental DoD）

| 验收维度 | `v1.3.0` 量化通过标准 |
| :--- | :--- |
| **1. 每 `<=10` 页专属 `pdf-checker-v` 并发盲核与全覆盖合龙** | `pdf-probe` 对任意页数 PDF 生成的 `verifyShards[]` 与 `checkerTasks[]` 单片严格 `<=10` 页且零跨 PDF 混装；`pdf-render-pages` 支持 Brain Scratch 安全白名单、300 DPI 四级降级渲染（无渲染器结构化优雅降级）、PNG IHDR 校验及跨片上下 5 行衔接上下文；`pdf-md-lint` 拦截误译、乱码、未配平公式、`[Table N — 详见原文]` 偷懒占位与未授权脏页篡改，`--check-audit-coverage` 硬拦截任何漏页或非 `PASS` 分片并自动汇总整篇核查报告。 |
| **2. 按章 `0—7` 写作标准与 `style-lint` 6 引擎零误报** | `style-lint` 在 `<100ms` 线性时间内完成 `sections/std-*.md` `0—7` 八栏完备性、`std-cross-check.md` 四列表、`process/` 四项必检回执、骨架 `[SLOT]` 去专名去裸数绑成立条件、槽位感知 10-gram + `<=35` 词短例证硬限、检疫黑名单零捏造零误伤、**第 7 栏反例区自动豁免**及 `verified/pending/rejected` 三态与 `TERM-XX` 稳定 ID 对齐核验。 |
| **3. 四大模式净室交付与 195 项存量单测零回归** | `PAPER_SWARM_ROLES` 保持 **18 个专职角色**零膨胀，`SUBCOMMANDS` 升级为 **13 个确定性子命令**；`stage-deliverable` 修平七节术语表新旧键名双向兼容并支持 `--mode paper \| pdf-markdown \| writing-standards`（100% 剥离 `process/**` 与 `audit/**`，全程拦截软链/Junction 逃逸）；`npm run validate` **0 Errors / 0 Warnings**，原 **195 项存量单测 + 新增 `flow34-ocr-style-fusion.test.mjs` 全量 100% 绿灯通过**。 |

---

## 12. `v1.6.0` · 全模式通用学术品质优化与五波段（`Wave 0 → Wave 4`）精密写作/返修升级 PRD 契约

> [!IMPORTANT]
> **版本演进总纲（跨学科 100% 通用 · 零个案过拟合 · 零破坏向后兼容）**：
> `v1.6.0` 基于用户正式批准的完整通用优化蓝图（[mode-e-wave-optimization-plan.md](./mode-e-wave-optimization-plan.md)），在**不破坏既定净室交付物结构、不改变 `1 总控 + 18 专职角色` 编制、不引入任何外部 NPM/Python 依赖、不破坏全部 17 个既有 CLI 子命令向后兼容性**的前提下，将高密度顶刊/顶会新稿写作（模式 A）与同行评审返修（模式 E）实战锤炼出的**正文标点洁净度、单句零括号图表标题、表内零备注纯数拆列与物理几何排版硬标准**上升为全系统默认出厂规则，同步落地 **“删 4 项糟粕 · 改 5 项智能护栏 · 增 5 项实战底座”** 与 **`Wave 0 → Wave 4` 五波段标准流水线**。所有规则面向全部理工/计算机/工程学科与主流模板（Elsevier `cas-sc`/`cas-dc`/`elsarticle`、IEEE `IEEEtran`、ACM `acmart`、NeurIPS/ICLR/ICML、CVPR、Springer `llncs` 等）参数化自适应，**绝对禁止硬编码任何单篇论文的专属词数、专题术语或个案算法名**。

---

### 12.0 CEO Premise Challenge、Dream State 演进与历史安全性能铁律（CSO Guardrails）

#### 12.0.1 Premise Challenge（直击真实学术交付痛点）
1. **为什么仅靠提示词软约束不够，必须将文风、图表与回信细节下沉为确定性门禁？**
   - 在多智能体并发撰写或返修长篇学术论文时，大模型天然倾向于拿括号 `(...)` / `[...]` 当“偷懒塞统计数据、排名、均值±标准差与备注的垃圾筐”，习惯写出多句冗长图题、带 `10.4 (7.7%)` 复合格的拥挤表格，遇到宽表直接套 `\resizebox{\textwidth}{!}` 硬缩成 `< 5 pt` 的不可读“蚊子字”。若无 `manuscript-lint` 与 PDF 物理字号/几何探针硬拦截，人工返工成本极高。
2. **为什么返修范围锁必须从“一刀切单层锚点锁”升级为“实质锚点锁 + 全稿一致性词典双层锁”？**
   - 单层锚点锁虽然防住了修稿员乱改未授权段落，但当返修需要统一全稿术语、数学角标正斜体、算法名正体（消除局部乱套 `\texttt`）、连字符 `-`/`--` 或调整缩写首次展开位置时，单层锁会造成“不改则全稿前后分裂、改则触发 `OUT_OF_ANCHOR_CHANGE` 阻断”的工程死锁。双层锁（锚点锁死实质论点修改 + `consistency-lock.json` 白名单放行跨章及《补充材料》形式一致性同步）从根源上解开这一死结。
3. **为什么回信引用编号、模型锁定与 Windows PDF 文件句柄占用属于底座级产品需求？**
   - 审稿回信 `revisedexcerpt` 直接摘录含 `\ref/\eqref/\cite` 的正文 `.tex` 时，若回信独立工程未桥接主稿 `main.aux`，编译必出 `??` 或被迫手工硬编码假编号导致与终稿失步；后台 Worker 收到 `[quota]` 提示若自行调用 `swarm{action:"model"}` 乱切未授权外部模型会直接触发 429 锁死整条流水线；Windows 用户边用阅读器打开旧 PDF 审阅边跑导出时，`EBUSY/EPERM` 若直接抛错崩溃会导致最后一步功亏一篑。三者均必须在内核与工具层物理根治。

#### 12.0.2 Dream State Mapping
```text
  CURRENT STATE (v1.5.0)                     THIS PLAN (v1.6.0)                         12-MONTH IDEAL
  • 5 modes (A-E), 1+18 roles, 17 CLIs       • Default strict prose/caption/table       • Zero-defect publication engine across
  • Legacy long-caption dogma & inline         cleanliness across Main + Supplement       all STEM venues & multi-host runtimes
    RL-9 "..." bypass still present          • Dual-layer scope lock + consistency      • Deterministic typography & citation
  • Single-layer anchor lock blocks            dictionary + 3-way anti-retraction         verification on par with human copy-
    global symbol/hyphen unification         • Hook blocks worker model-switching;        editors & senior associate editors
  • Unbridged response .aux & Windows          main.aux bridge + PDF >=6.2pt/dx/dy/
    PDF reader EBUSY crash risk                Type3 probe + .latest.pdf lock rescue
```

#### 12.0.3 历史工程与安全教训强制继承红线（`gstack learnings-search` · CSO L1–L7）
所有 `v1.6.0` 新增与改造模块必须 100% 满足以下已验证不变量（违反任一条即阻断验收）：
- **L1（无 `--cwd` 外部越界硬拦截）**：17 个 CLI 子命令省略 `--cwd` 时锚定 `process.cwd()`，任何未显式授权 `--allow-external-input` 的外部输入路径及**一切逃出 `--cwd` 的输出路径**一律抛 `PaperToolsError(..., 2)`（退出码 `2`）。
- **L2（逐级 `lstatSync` 防软链 / NTFS Junction / ADS / 保留设备名）**：所有落盘（含新增 `.latest.pdf` 容错写入、`manuscript-aux-labels.tex` 桥接生成、`consistency-lock.json` 与《补充材料》导出）必须经 `assertSafeOutputTarget` 校验。
- **L3（线性复杂度 $O(N)$，60KB 恶意单行 `< 100 ms` 防 ReDoS）**：全部新增 `manuscript-lint`、`response-letter-lint` 与 PDF 流扫描规则严禁跨行惰性量词 `[\s\S]*?` 或嵌套不定长回溯正则；统一采用平衡括号索引表（`readBalanced` / 预构建配对表）与有界空白字符类；全套测试维持 `--test-concurrency=1` 稳定计时。
- **L4 & L5（零个人路径字面量 & `AGENTS.md <= 2048 B`）**：`plugin/` 全树（含 `.mjs/.md/.json/.tex/.sty`）零本机个人目录字面量、零裸 `$PLUGIN_ROOT`；`plugin/rules/AGENTS.md` 保持零 YAML frontmatter 纯 Markdown 且 UTF-8 字节长度严格 **`<= 2048` bytes**。
- **L6（`response-template.sty` 字节级 SHA-256 100% 恒等守恒）**：内置 `plugin/assets/templates/response-letter/response-template.sty` **严禁改动半个字节**（确保 `template-manifest.json.stySha256`、`validate-plugin.mjs` 与 `npm run scaffold` 派生校验 100% 零漂移）；主稿真编号桥接一律在回信工作副本层通过外部辅助映射文件注入。
- **L7（高内聚低耦合模块化 & 防 `UNMAPPED` 门禁）**：遵循全局高内聚低耦合开发规范，从巨型 CLI 抽离的子模块或独立钩子必须具备单一清晰职责、无循环依赖，并配齐对应单测 ESM `import` 或同名 `tests/<stem>.test.mjs`（如 `tests/pre-tool-write.test.mjs`），且保留模板静态资产仓库相对路径字面量边；LaTeX 含 `\newif` 状态切换宏在移动参数（`\caption`/`\section`）中一律使用 `\DeclareRobustCommand`，表格 `\multicolumn` 坚持置于单元格首 token 并使用平衡花括号解析列规格，`deai-checker` 严守外部路径与动态清单物理盲读隔离。

---

### 12.1 三条不可破坏的架构与交付底座红线（Non-Negotiable Foundation Red Lines）

任何 `v1.6.0` 代码、规则或技能修改均不得触碰以下三条产品底座红线：

| 红线编号 | 锁死契约 | 刚性验收准则 |
| :-: | :--- | :--- |
| **红线 ①** | **原论文与用户原始资产目录 100% 物理只读（0 字节改动）** | 用户提供的原论文目录 `<sourcePaperDir>`（无论位于工作区内或 `--allow-external-input` 外部路径）、`src/`、`data/`、`inputs/`、`results/` 以及一切期刊/会议官方 `.cls/.sty/.bst` 样式文件全程 **0 字节改动、0 新增文件、0 删除文件**（事前 `PreToolUse` 内核不变量硬拦截 + 事后 `revision-scope-audit` `source-tree-sha256.json` 全双射校验 `sourcePaperUntouched === true`）。 |
| **红线 ②** | **既定净室交付物结构与格式 100% 完整保留（特别是审稿回信 `.tex + .pdf + .md` 双格式同源交付）** | `deliverables/` 原定输出结构零删减：<br>1. 洁净修改稿全部 LaTeX 工程源码（0 编译垃圾、0 隐藏过程目录、0 标蓝审阅宏泄漏）与 `<mainStem>_revised.pdf`；<br>2. 标准纯蓝 `RGB(0,0,255)` 标记对比稿 `<mainStem>_marked_for_reviewers.pdf`（内嵌深橙 `RGB(230,97,0)` `\authorcheck{TBD: ...}` 优先级锁，剥蓝后与洁净稿 100% 词法 token 恒等）；<br>3. **审稿回信双格式同源交付原样保留**：`response-to-reviewers/*.tex` 可独立 XeLaTeX 编译完整工程 + `response-to-reviewers.pdf` + **同源 `response-to-reviewers.md`** 缺一不可；<br>4. 配套《Supplementary Material / 独立附录》洁净源码与编译 PDF（当原项目或返修合同包含补充材料时同步导出）；<br>5. 外层 `revision-changelog.md` 与 `revision-delivery.md`（Mode A–D 既有交付目录契约亦 100% 保留）。 |
| **红线 ③** | **`1 总控 + 18 专职角色` 编制零膨胀、零外部依赖、17 个 CLI 子命令向后兼容** | 1. `PAPER_SWARM_ROLES` 严格维持 **18 个专职角色**不变（绝不新增与 `gstack-swarm` 守卫正则冲突的角色名）；<br>2. 纯 Node.js `>= 20.0.0` 标准库实现，**零外部 NPM 运行时依赖、零 Python 运行时依赖**；<br>3. `SUBCOMMANDS` 全部 **17 个有序 CLI 子命令**及同名 camelCase ESM 导出函数的既有调用签名、退出码（`0 / 1 / 2`）与返回 JSON 核心键 100% 向后兼容，存量全部自动化单元测试零回归。 |

---

### 12.2 全局默认硬标准：正文标点洁净度、极简图表标题与纯净表格排版规范

> **全局默认生效范围**：写新论文（**模式 A `full-paper`**）与改论文（**模式 E `paper-revision`**）、**主稿（Main Manuscript）**与**《补充材料 / 独立附录》（Supplementary Material / Standalone Appendix）**默认全开、同权纳管、一视同仁。

#### 12.2.1 正文标点符号洁净度标准（严禁拿括号与斜杠当“偷懒塞内容的筐”）

| 标点与符号类别 | 严禁写法（`manuscript-lint` 自动检测拦截） | 默认学术正文标准写法 | 唯一合法保留白名单 |
| :--- | :--- | :--- | :--- |
| **圆括号 `(...)`** | 在叙述散文中用括号塞实验数值、排名、均值±标准差、`W/T/L`、`$p$` 值、百分比、置信区间、算式（如泛例 `(rank 2.45, p < 0.01)`、`($85.4 \pm 0.3\%$)`、`(3+3+1=7)`）或在单段内连环堆砌 `(e.g., ...)` 补充说明 | 全部改用多样化、句式自然交替的英文学术从句平实直述（如灵活交替使用 `with`, `at`, `yielding`, `recording`, `spanning`, `for instance`, `where`，严禁机械重复同一介词结构） | **严格仅限 3 类**：<br>① 数学公式函数参数与代数运算分组（如 `$f(x)$`、`$(a+b)/c$`）；<br>② 标准公式/图表/子图交叉引用（如 `Eq.~(12)`、`\eqref{...}`、`Figure~10(a)`、`Table~2(b)`）；<br>③ 全稿唯一首次英文缩写定义（如 `Function Evaluations (FEs)`；`Abstract` 与 `Body` 双独立作用域各自最多首展 1 次） |
| **方括号 `[...]`** | 在散文正文或表格单元格内用方括号写数值/置信区间（如 `CI [-0.32, +0.49]`）或文字批注（如 `[tie]`、`[#1]`），易与文献引用 `[12]` 视觉混淆 | 区间在正文与表格中统一写为 `from -0.32 to +0.49`（表内紧凑列可写 `-0.32 to +0.49`）；文字说明移入正文句子 | **仅限 2 类**：<br>① `\cite*` 文献引用生成的方括号与 LaTeX 宏可选参数语法；<br>② 纯数学公式内的定义域/闭区间/算子（如 `$z \in [0, 1]^D$`、`$\mathbb{E}[X]$`） |
| **斜杠 `/`、破折号 `—`、冒号 `:`** | 用斜杠偷懒拼词（如 `exploration/exploitation`、`generation/selection`、`precision/speed`）；散文使用长破折号 `---` / `—` 插话；使用 `短标签：一句话` 写周报清单体 | 使用精确连词写出完整短语（如 `exploration and exploitation`、`trade-off between generation and selection`）；用定语/状语从句替代破折号插话 | 领域固定公认复合缩写与标准记号除外（如 `W/T/L`、`I/O`、`and/or`、TCP/IP、URL/路径，以及表头/物理量除号单位如 `/ A`、`/ \mu s`） |
| **单连字符 `-` vs 双连字符 `--`** | 全稿混用单连字符 `I-V` 与双连字符 `I--V`；混用数学/正体连字符如 `$1$-NN` 与 `1-NN`；在同一语法位置混写 `Track 1` 与 `Track-1` | **全稿严格统一**：<br>• 复合定语统一用单连字符 `-`（如 `1-NN`, `pre-screening`, `Track-1 operator`；作独立主宾名词时写 `Track 1`）；<br>• 数值/页码区间、对偶物理量关系与双人并列姓氏统一用双连字符 `--`（如 `10--30`, `I--V`, `Vargha--Delaney`） | 数学减号与负号统一置于数学模式 `$-$` |

#### 12.2.2 极简图表标题（Caption）与正文无冗余衔接硬标准
1. **单句精炼短标题**：主稿与《补充材料》的所有图标题（Figure `\caption`）和表标题（Table `\caption`）统一只写 **1 句精炼的名词短语**，准确点明展示对象与核心对比维度即可；**绝不在 `\caption{...}` 内写第二句参数解释、特殊取值说明、颜色/线型读法或实验结论**。
2. **默认零圆括号、零方括号、零引文**：全部 `\caption{...}` 默认满足 **0 个圆括号 `()`、0 个方括号 `[]`、0 个 `\cite*`**。
   - *模板显式豁免机制*：预留确定性开关（如 CLI `--allow-caption-parens` 或 `venue-profile.json` 中显式标记 `captionRequiresSubfigParens: true`），仅当目标期刊官方模板硬性规定必须在主图题内书写 `(a)` `(b)` 子图标签时才按开关精准豁免子图序号括号，其余括号备注与引文一律禁止。
3. **细节入正文、禁孤立单句表导语、禁复读标题**：
   - 实验参数设置、子图 `(a)(b)` 逐项读法、误差带含义与趋势成因归因全部自然融入正文分析段落；
   - **严禁孤立单句导语**：禁止在正文开头单独列一句空洞导语段（如孤立一段 `Table 6 reports the ablation results.`）；
   - **严禁复读标题**：禁止将 `\caption` 原句在正文中机械照抄复述一遍。

#### 12.2.3 纯净表格内容、多模板几何对齐与插图排版硬标准
1. **表内零括号文字备注、复合数据自动拆列、表头单位去括号**：
   - **表内零括号批注**：表头、行名、数据单元格及表注中**严禁塞入 `()` 或 `[]` 描述性文字标记**（诸如 `[#1 tie]`、`(tied #1)`、`(full)`、`(*default)`、`(Ours)`、`none (deg.)` 必须 100% 清零，相关解释移入正文）；
   - **纯粹视觉强调**：表格内部仅允许通过**按指标优劣方向核验的最优值加粗 `\textbf{...}` / `\mathbf{...}`**（越小越优列严防把最大值误加粗标反；次优值按需 `\underline{...}`）与**规范显著性符号（`+ / - / \approx` 或独立 `W/T/L` 汇总列/表）**突出重点；
   - **复合格强制拆分为纯数字子列**：禁止在单个单元格混装双指标如 `10.4 (7.7%)`，必须统一拆分为双层分组表头（`\multicolumn` + `\cmidrule(lr)`）下的两个独立纯数字子列（如耗时子列与占比子列）；
   - **表头物理单位去括号**：表头单位禁用 `(A)`、`(\Omega)`、`(\mu s)`、`(\%)`，统一采用简洁除号式 `/ A`、`/ \Omega`、`/ \mu s`、`/ \%`（或独立纯符号单位行）。
2. **综述表精炼标准化 & 彻底封杀 `< 6.2 pt` 暴力 `\resizebox` 缩表**：
   - **综述/特性对比表精炼原则**：严格围绕科学对比维度精选核心代表算法入表（其余同类文献在相关工作/正文段落分组引用，确保 **0 文献丢失**）；剔除冗余列（例如方法列已带 `\cite` 时不再单设 `Year` 列）；每个单元格采用标准化精炼短词，控制在 **1 行内零折行**；
   - **封杀暴力 `\resizebox` 蚊子字**：所有表格静态预估与 PDF 渲染实测字号的硬底线为 **`>= 6.2 pt`**。凡低于 `6.2 pt` 的 `\resizebox` / `adjustbox` 缩放直接判 **`error`** 阻断打回，必须改用 `tabularx` 自动折行、主附拆表，或触发 Option-HITL 请作者拍板精简列。
3. **多模板表格边界严丝合缝几何标准（`dx` / `dy` 零错位）**：
   - **表题左对齐模板**（如 Elsevier `cas-sc` 单栏等）：独立表统一采用满宽 `tabularx{\textwidth}{...}` 或 `tabular*{\textwidth}{@{\extracolsep{\fill}}...@{}}`（单双栏分别对齐当前版芯宽度 `\textwidth` / `\linewidth`），确保表格左右外边线与左对齐表题及正文左右页边距 **100% 齐平（目标 `dx = 0`，PDF 实测容差 `|dx| <= 1.0 pt`）**；
   - **表题居中模板**（如 IEEE `IEEEtran` 双栏等）：窄表保持自然宽度 `\centering` 居中排布，绝不强拉大空白或反向缩窄；
   - **并排双表顶线平齐**：双栏并排小表统一采用顶对齐对称 `minipage[t]` + 等高单行标题，确保左右两表顶线 `\toprule` **完全水平共线（目标 `dy = 0`，PDF 实测容差 `|dy| <= 0.5 pt`）**。
4. **矢量图清晰饱满 & 生产编译自动剥离草稿留白开关**：
   - 全部矢量图 PDF 必须满足 **零 Type3 位图字体（`Type3 = 0`）**；多子图网格大图（收敛曲线、箱线图、热力图、架构全图等）按 `0.85–1.00\textwidth`（单栏对应 `\linewidth`）饱满排布，确保坐标轴与图例小字清晰可读，且在返修模式下**绝不缩得比原投稿基线图宽更小**；
   - 正式生产编译（Wave 4）自动识别并关闭/剥离原稿遗留的草稿态强制固定浮动或留白开关（如 `\inlinefloatsfalse`、死锁浮动参数等，切换为模板合规 `htbp` / `[pos=htbp]` + 参考文献前 `\FloatBarrier`），消除页面下半部大片异常空白。

---

### 12.3 去糟粕 · 取精华：全系统“删（4 项）· 改（5 项）· 增（5 项）”完整演进契约

#### 12.3.1 【删 · DELETE】彻底清除原系统 4 项历史糟粕与偷懒后门
1. **D-1 删除“长导读图题”旧教条**：
   移除 `plugin/skills/accept-paper-swarm/references/figure-table-standards.md` 中要求在 Figure `\caption` 内写多句颜色/误差带读法与实验看点的旧规定及多句带括号示例，全仓图表题注规范唯一收敛至 `§12.2.2` 单句极简零括号标准。
2. **D-2 删除返修模式“旧文献免检”与“`no sim-critic` 禁用模拟审稿人”两处偷懒特例**：
   - 移除 `accept-paper-swarm-lit-researcher/SKILL.md` 在 Mode E 下仅核查新增引文的限制——原稿存量旧文献与新增文献统一执行全库 1:1 防撤稿与对应性核查；
   - 移除 `accept-paper-swarm-critic-checker/SKILL.md` 中 Mode E `no sim-critic` 的硬禁令——新实验与修订论点入稿后，在 Wave 3 必过一轮轻量只读模拟二审挑刺关。
3. **D-3 删除 `response-letter-lint` `RL-9` 单句内 `...` 涂抹引用蒙混过关后门**：
   移除 `plugin/hooks/paper-tools-cli.mjs` `RL-9` 允许在单句内部用 `...` / `\ldots` / `\dots` 随意切碎文本从而绕过 `\ref/\cite` 或局部失配校验的切片豁免；**仅允许显式跨段落独立分隔**（如独立成行或段间显式分隔块 `\ldots` / `[...]`），同一句子/段落内的 `revisedexcerpt` 必须与终版论文 `.tex` 连续逐字吻合。
4. **D-4 删除 18 个专职角色 `SKILL.md` 中重复粘贴的规则长表与盲目扩写暗示**：
   - 将散落在 18 个角色 `SKILL.md` 中重复枚举的标点/表格/去 AI 细则长表唯一归口至共享 `references/*.md` 手册与 CLI 确定性报错回执（实现单角色 `SKILL.md` 提示词减重约 30%，高内聚易维护）；
   - 彻底清理诱导模型往摘要、结论、综述表里盲目堆塞细碎实验数字、次要对比算法和凑字数扩写的水分暗示。

#### 12.3.2 【改 · MODIFY】将死板机制升级为智能护栏的 5 项通用改造
1. **M-1 自动探测挂载 `writing-standards/` + 原稿篇幅与图片宽度基线守恒（默认 `±15%`）**：
   - `revision-init` 自动扫描工作区 `inputs/writing-standards/`、原稿同级目录及父级目录中的 `writing-standards/` 标准包并自动登记挂载至 `resources-manifest.json`；
   - 初始化基线快照时同步生成原投稿基线画像 `work/09-revisions/baseline/baseline-profile.json`（自动提取原稿 `Abstract` 词数、`Conclusion` 词数及各 `\includegraphics` 宽度基线）；
   - `manuscript-lint` 新增 `M9_section_word_envelope`（支持 `--baseline-profile`）：拦截返修后 `Abstract` 或 `Conclusion` 词数无故暴涨（**默认词数包络容差 `±15%`**，并对极短节设合理最小绝对词数裕度；仅当审稿合同某 `REQ` 显式授权扩写对应节时可按合同豁免），同时守护插图排布宽度相对原稿零缩水。
2. **M-2 修改范围锁升级为“实质内容锚点锁死 + 全稿一致性词典跨章/跨附件放行”双层范围锁**：
   - **第一层（实质修改锚点锁）**：实质科学主张、公式推导修改与新增实验段落继续严格锁死在 `revision-contract.json` 各 `REQ` 授权的 `anchorBefore..anchorAfter` 槽位内；
   - **第二层（全稿一致性同步白名单）**：返修合同升级支持 `v1.2`（100% 向下兼容 `v1.1`），新增 `consistencyLockPath` / `globalConsistencyRules[]` 与 `companionTargets[]`（《补充材料》文件列表）；`revision-init` 将获准同步文件与《补充材料》安全纳入 `ownership.json`，`revision-scope-audit` 对锚点外部走廊的变更进行规则匹配——凡 100% 属于 `consistency-lock.json` 授权的**术语主名统一、数学符号/正斜体角标统一、正体算法名去 `\texttt`、连字符 `-`/`--` 统一、缩写首次展开位置迁移、跨节重复铺垫删减改为 `Section~\ref{...}` 回指**，予以合法验证放行；任何试图借一致性通道夹带未授权实质论点篡改或数字篡改的行为仍报 `[OUT_OF_ANCHOR_CHANGE]` 硬阻断。
3. **M-3 防撤稿核查升级为“全库文献 + 综述表全文 + 对比基线代码算子”三处全对账**：
   - **① 全库文献 1:1 核查**：`lit-researcher` + `lit-checker` 对**原稿存量旧文献 + 新增文献**全量核查真实存在性、发表版完整作者名单与严格署名顺序、未撤稿状态（`retraction_checked: true`）以及正文/表格引用点 1:1 内容对应性；按作者指定风格（如 Google Scholar）或原稿 `0.6` 主导风格全库规范化，并 **100% 保留原稿既有 Citation Key 零破坏（`--preserve-keys`）**；
   - **② 综述表付费墙禁瞎猜（强制转 Option-HITL）**：综述/对比表中涉及他人方法的内部机制、时间/空间复杂度阶（`$O(\cdot)$`）、评估预算或算子属性，必须由 OpenAlex / `ar5iv` / Unpaywall / 本地 PDF / Firecrawl 拿到**原文全文或伪代码实据**；遇闭源付费墙拿不到全文细节时，**严禁大模型凭记忆猜测填表**，必须在卡片标 `UNVERIFIABLE` 并升级至 Wave 1 Option-HITL 交作者拍板；
   - **③ 对比基线代码算子对账与透明披露**：`asset-organizer` 同步扫描实验代码库中复现/调用的对比算法（Baselines）算子逻辑、停止准则与参数折算是否与被引原文一致；凡存在工程简化、代理实现或预算折算，如实记入资产账本并自动生成规范透明披露说明织入实验设置节。
4. **M-4 `manuscript-lint` 全面补盲 + 《补充材料》同权纳管**：
   - 在 `manuscript-lint` 中以线性 $O(N)$（60KB `< 100 ms`）编码落地 `§12.2` 全套确定性规则码：
     - `M3_prose_data_parens` / `M3_prose_paren_density`：拦截圆括号三类白名单外塞实验统计量（`±`, `\pm`, `p <`, `p =`, `rank`, `W/T/L`, `CI`, 算式 `=`）及单段非白名单解释括号超限；
     - `M3_prose_square_brackets` & `M4_prose_slash_abuse`：拦截散文/表内 `[...]` 区间或文字批注、拦截散文 `word/word` 斜杠偷懒拼词（豁免 `W/T/L`, `I/O`, `and/or`, URL/路径及 `/ A` 单位）；
     - `M8_entity_font_and_hyphen_consistency`：读取 `--consistency-lock`（或自动扫描全稿主导写法）拦截同名算法/实体正体与 `\texttt{...}` 混用、`$1$-NN` vs `1-NN`、`I-V` vs `I--V` 连字符分裂；
     - `M9_section_word_envelope`：对照 `--baseline-profile` 拦截 `Abstract` / `Conclusion` 词数膨胀超限（默认 `> +15%` 且超出短节最小绝对裕度）；
     - `T3_caption_conciseness`：拦截 `\caption{...}` 内 `()`、`[]`、`\cite*` 及多句冗长题注（支持 `--allow-caption-parens` 模板豁免开关；通过与 `--strict-concise` / 默认分级或既有基线豁免的精细协同，确保 100% 覆盖新规范的同时对仓库存量单测 fixtures 零破坏）；
     - `T4_extreme_tabular_resizebox`：预估缩放后表格字号 `< 6.2 pt` 直接报 `error` 阻断；
     - `T11_table_cell_clutter`：拦截表格单元格内 `()` / `[]` 文字备注及 `10.4 (7.7%)` 式复合格。
   - **《补充材料》同权纳管**：`revision-init` 自动识别独立《Supplementary Material / Appendix》`.tex` 入口，纳入 `companionTargets[]`；`manuscript-lint`、`deai-checker`、`latex-typesetter`、`latex-checker` 与 `stage-deliverable` 对主稿与《补充材料》同步执行同等标准的检查、盲读、编译与导出。
5. **M-5 固化“4 类冲突必先给 A/B/C 选择题问作者，确认后再动手”的人机协同铁律（Option-HITL）**：
   - 无冲突时全自动静默推进；一旦命中以下 **4 类冲突或重大取舍**，`@coordinator` 必须在执行改动前暂停，调用 `ask_question` 呈送带 `(Recommended)` 首选项的清晰 A/B/C 选择题由作者拍板：
     1. **写作规范/篇幅守恒与审稿要求冲突（或多审稿人意见矛盾）**（如极简零括号/摘要词数守恒与某审稿人要求往摘要/标题塞长串细碎数据的冲突，或不同审稿人修改方向相反）；
     2. **付费墙文献全文细节不可达，或实验代码实现与论文历史数据/引文算子存在出入**；
     3. **超宽表格删哪一列、或综述对比表精选哪几行核心代表算法的版式取舍**；
     4. **Wave 3 模拟二审 `sim-critic` 检出新补实验表存在潜在逻辑追问缺口时，“保持原样”还是“补 1–2 句话最小化点睛”**。

#### 12.3.3 【增 · ADD】新增 5 项实战高可靠工程底座
1. **A-1 钩子级“禁止非总控 Worker 乱切第三方模型”物理硬锁**：
   - 将 `plugin/hooks.json` 的 `PreToolUse` `matcher` 扩展为 `"write_file|edit_file|swarm"`；
   - 在 `plugin/hooks/pre-tool-write.mjs` 与多宿主统一入口 `plugin/hooks/hook-entry.mjs`（并经 `scripts/build-targets.mjs` 同步至多宿主配置）中识别 `swarm` 工具调用：凡当前处于 `accept-paper-swarm` 活跃会话的**非 `coordinator` Worker 角色**发起 `swarm{action:"model"}` 调用，一律在 `PreToolUse` 层直接返回 `deny` 硬拦截（附清晰原因：模型路由仅限 `@coordinator` 统一调度，Worker 严禁自切外部模型），从底层物理杜绝工人误切 Claude 等受限配额模型触发 429 卡死；非本插件会话保持 `< 5 ms` 短路放行。
2. **A-2 动笔前必锁《全稿统一词典》（`consistency-lock.json`）**：
   - 在 Wave 1 结束、多路 `paper-reviser`（或 Mode A `draft-writer`）动笔前，由 `critic-checker`（Mode A 为 `outline-planner`）产出结构化《全稿统一词典》`consistency-lock.json`，锁定 6 大全局唯一映射：
     ① 专业术语唯一英文主名表（`canonicalTerms[]`）；② 数学公式符号与正斜体上下标映射表（`symbolSubscriptMap[]`）；③ 正体算法/模型/基准名白名单（`uprightEntityWhitelist[]`，禁乱套 `\texttt`）；④ 单双连字符规范表（`hyphenationRules[]`）；⑤ 摘要与正文缩写首次展开唯一章节表（`acronymFirstExpansionMap`）；⑥ 公共实验环境唯一主讲章节（`sharedSetupCanonicalSection`，如服务器硬件与计时协议仅在实验设置节详述一次，后续小节仅回指）。
3. **A-3 回信自动桥接主稿 `main.aux` 真编号 + 泄漏/语气深度拦截 + 两类棘手审稿高情商话术模板**：
   - **主稿 `main.aux` 真编号零冲突桥接（`aux-bridge`）**：在主稿（及《补充材料》）编译产出最新 `.aux` / `.bbl` 后，确定性提取全部 `\newlabel`（节、图、表、公式、算法框真实编号）与 `\bibcite`（参考文献真实序号），在回信构建工程中生成辅助映射文件（如 `manuscript-aux-labels.tex`，由回信 `main.tex` 安全 `\InputIfFileExists` 引入，**100% 保持 `response-template.sty` 字节级 SHA-256 零改动**），使回信 `revisedexcerpt` 原样复制主稿 `.tex` 源码即可精确渲染出真实的 `Table 5`、`Eq. (20)`、`[70]`，同时同步生成同源 `response-to-reviewers.md`；
   - **`response-letter-lint` 新增 `RL-3b` 与 `RL-6e` 引擎**：
     - `RL-3b`（`internal-asset-or-key-leak`，`error`）：拦截回信 `response` / `covernote` 说明散文中裸露的 `.pdf/.png/.jpg/.py/.csv/.json/.tex` 本地素材文件名、裸 BibTeX Citation Key（如 `Author2024Foo_PV`）及裸 `\label` 标识符（如 `tab:foo`、`fig:bar`、`sec:baz`）；
     - `RL-6e`（`colloquial-or-blunt-rejection`，`error`）：拦截作者回复区中的非数学感叹号 `!`、过度口语化奉承词（如 `spot-on`, `completely on target`）、对审稿人散文中裸写内部排版色值代码（如 `RGB(0,0,255)`）以及生硬对抗性拒引词（如 `declined to cite`, `refuse to cite`, `unrelated`, `off-topic`, `irrelevant`）；
   - **`reviewer-response-playbook.md` 固化两套高情商实战回复模板**：
     - **海量清单式/宽泛审稿意见（如单人数十条碎意见）**：节首按 3–5 个主题簇统筹概述系统性改进 + 下方 **100% 逐条保留原审稿编号索引与逐字 `reviewcomment`** + 事实偏差温和澄清（归因前版位置/清晰度并报精确坐标）+ 超界发散大实验诚恳划定本文研究边界并归入有界未来工作 + 零提 AI/工具；
     - **强制要求引用无关领域文献**：先诚挚致谢审稿人跨领域视角启发 + 借审稿人自身（或期刊）要求综述紧扣主线、精炼聚焦的建议，礼貌说明本文选文的严格问题域边界，达成 **0 强塞无关文献、0 生硬对抗拒引词**。
4. **A-4 Wave 3 轻量只读“模拟二审审稿人挑刺”关（Read-Only Round-2 `sim-critic`）**：
   - 在 Mode E Wave 3 唤醒 1 个只读 `sim-critic`，严格限定只审视**本轮新增/修改的实验表、消融分析与修订论点**（严禁对未改动原稿老段落追加新需求防球门移动）；专门捕捉新补数据可能诱发的二审追问漏洞（如新消融表局部掉点未点破跨场景防崩盘折中价值、新耗时表未点明精度收益与微秒级开销的盈亏平衡点），提炼为“保持原样 vs 补 1–2 句最小化点睛”的 Option-HITL 勾选项交作者定夺。
5. **A-5 PDF 物理字号/几何对齐/Type3 程序实测 + Windows 阅读器防句柄锁死（`EBUSY / EPERM`）容错导出**：
   - **确定性 PDF 物理几何探针**（纯 Node 标准库解析 PDF 对象与压缩内容流，零外部依赖）：
     - 实测矢量图与全稿 **Type3 位图字体数 `Type3 === 0`**（扫描 `/Subtype /Type3`）；
     - 实测表格区域最小有效渲染字号 **`>= 6.2 pt`**（低于 `6.2 pt` 硬阻断打回）；
     - 实测左对齐模板表题与表格左边界对齐误差 **`|dx| <= 1.0 pt`**、双栏并排小表顶线 `\toprule` 垂直误差 **`|dy| <= 0.5 pt`** 及 `Overfull \hbox <= 3.0 pt`；
   - **`stage-deliverable` Windows 阅读器占用锁（`EBUSY / EPERM / EACCES`）无损容错**：
     - 导出任何目标 `.pdf`（含洁净修改稿、纯蓝对比稿、审稿回信与《补充材料》PDF）时，若目标路径被本地 PDF 阅读器占用锁死，**绝不抛错中断**：100% 正常导出更新全部 `.tex/.bib/.sty/.md` 源码，自动将被锁定的最新 PDF 写入同目录 **`<stem>.latest.pdf`**，记入返回 JSON `lockedFiles[]`，并在 `revision-delivery.md` / `paper-delivery.md` **置顶打印醒目提示与关闭阅读器后的一键覆盖命令**，整体返回 `ok: true`（退出码 `0`）。

---

### 12.4 重构后的 5 个 Wave 标准执行流水线（`Wave 0 → Wave 4`）

#### 12.4.1 五波段全景编排与双条件 Option-HITL 流程图

```mermaid
flowchart TD
    IN["输入：原论文目录(只读) + 审稿意见 + 补实验数据/新图 + 作者要求"] --> W0

    W0["Wave 0 · 自动摸底立规矩 (Coordinator + revision-init)<br/>• 冻结原稿 SHA-256 只读快照，识别主稿与《补充材料》<br/>• 自动探测挂载 writing-standards/，提取原稿摘要/结论词数与图宽基线<br/>• 默认开启标点洁净与极简零括号图表硬标准，激活 PreToolUse 禁 Worker 乱切模型锁"] --> W1

    W1["Wave 1 · 三处防撤稿全对账 + 锁《全稿统一词典》与双层改稿合同<br/>• 文献组：新旧文献全查真伪/发表版全作者序/未撤稿/1:1对应性，综述表查全文(付费墙禁瞎猜)<br/>• 素材组：核准补实验数值零误差 + 扫描对比基线代码算子与引文原文一致性<br/>• 策略总师(critic-checker)：精简设计对比表，生成 consistency-lock.json 与双层范围合同"] --> H1

    H1{"Option-HITL #1 (前置 A/B/C 选择题拍板)<br/>命中规范冲突 / 付费墙待定文献 / 代码出入 / 宽表删列取舍？"}
    H1 -- "呈现带 (Recommended) 选项，作者一次勾选确认" --> W2
    H1 -- "零冲突自动静默直通" --> W2

    W2["Wave 2 · 主附分头精修 + 脊梁词典合拢 + main.aux 真编号回信总装<br/>• 各章与《补充材料》无交集并行精修：正文从句直述0数据括号，标题单句0括号，表内0备注纯数拆列<br/>• 脊梁合拢(paper-reviser-1)：守住摘要/结论 ±15% 词数包络，按《全稿统一词典》对齐术语/角标/字体/连字符<br/>• 回信总装：aux-bridge 绑定主稿 main.aux 真实编号，同步输出回信 .tex 工程 + response-to-reviewers.md"] --> W3

    W3["Wave 3 · 三路严审 + 只读模拟二审审稿人冷眼挑刺<br/>• 合规终审(revision-checker)：双层范围锁 + 标点/图表/字体/篇幅 manuscript-lint + 回信零句内省略号/零泄漏 lint<br/>• 盲读去AI(deai-checker)：物理隔离盲读主稿与《补充材料》，洗净补丁腔与单调重复介词从句<br/>• 模拟二审(只读 sim-critic)：专盯本轮新补实验表与修改论点排查二审潜在逻辑追问破绽"] --> H2

    H2{"Option-HITL #2 (可选点睛拍板)<br/>模拟二审发现新补数据有潜在追问漏洞？"}
    H2 -- "呈送'保持原样 vs 补1-2句最小化点睛'选项，作者拍板后秒改" --> W4
    H2 -- "零漏洞自动静默直通" --> W4

    W4["Wave 4 · 正式生产排版 + PDF 物理几何实测 + 防阅读器锁死净室交付<br/>• 剥离草稿浮动留白开关，满宽/对称对齐全部表格(封杀<6.2pt缩表)，饱满排布多子图，编译主稿+补充材料+对比稿+回信 PDF<br/>• 程序实测表格字号(>=6.2pt)、左边界(|dx|<=1pt)与并排顶线(|dy|<=0.5pt)、矢量图 Type3=0、剥蓝100%恒等 + 300 DPI 巡检<br/>• Windows 阅读器句柄锁(EBUSY/EPERM)自动容错写出 .latest.pdf 并置顶提示，无损导出全套净室成品"]
```

#### 12.4.2 各波段职责边界、输入输出与门禁对照表（含 Mode A 同源映射）

| 波段 | 核心参与角色 | 关键确定性 CLI 与内核门禁 | 冻结产物与放行条件 | Mode A（写新稿）同源复用映射 |
| :--- | :--- | :--- | :--- | :--- |
| **`Wave 0`**<br>摸底立规矩 | `@coordinator` | `init-workspace` + `revision-init`（自动探测 `writing-standards/`、《补充材料》与 `baseline-profile.json`）+ `PreToolUse` 模型锁 | `source-tree-sha256.json`、`working-copy/`、`baseline-profile.json`、`resources-manifest.json` | Stage 0 自动挂载 `inputs/writing-standards/`、探测模板 `venue-profile.json`、开启同源标点/图表硬标准与 Worker 模型锁 |
| **`Wave 1`**<br>对账锁词典 | `lit-researcher` / `lit-checker` ∥ `asset-organizer` / `asset-checker` ∥ `critic-checker` | `citation-map` + `lit-lookup` + `bib-canonicalize --preserve-keys` + `bib-audit` + `revision-init --contract` | 全库已核验 `references.bib`、基线代码对账记录、`consistency-lock.json`、双层 `revision-contract.json`（有冲突进 `Option-HITL #1`） | Stage 1 素材/基线代码对账 + 全量真文献核查 + Stage 2a `outline-planner` 生成 `consistency-lock.json` |
| **`Wave 2`**<br>精修与真号回信 | `paper-reviser-2..P`（主附分片并行）→ `paper-reviser-1`（脊梁合拢与回信总装） | 单文件/主附窄化 `ownership.json` + 主稿预编译 `aux-bridge`（生成 `manuscript-aux-labels.tex`） | 主稿与《补充材料》洁净 `.tex`、`trace/*.json`、真编号回信 `response-letter/*.tex` + 同源 `response-to-reviewers.md` | Stage 2c `draft-writer-1..S` 按 `consistency-lock.json` 执笔单句零括号图表与零数据括号散文 |
| **`Wave 3`**<br>三路严审与二审挑刺 | `revision-checker` ∥ 盲读 `deai-checker` ∥ 只读二审 `sim-critic` | `revision-scope-audit`（双层锁）+ `manuscript-lint`（主稿 + 补充材料）+ `response-letter-lint`（`RL-1..RL-12` 含 `RL-3b`/`RL-6e`、严禁句内 `...`） | 三路全部 `PASS`（若二审 `sim-critic` 检出新表追问破绽，经 `Option-HITL #2` 作者拍板点睛后复验全绿） | Stage 2d/3/4 `draft-checker` ∥ `deai-checker` + `sim-critic-1..3` 靶向盲审 |
| **`Wave 4`**<br>实测排版与防锁交付 | `latex-typesetter` ↔ `latex-checker` → `@coordinator` | `marked-manuscript prepare/verify` + `log-audit`（含 PDF `>=6.2pt` / `dx` / `dy` / `Type3=0` 探针）+ `pdf-render-pages` 300 DPI + `stage-deliverable`（含 `.latest.pdf` 容错） | `deliverables/<lockedRevisionFolderName>/` 全套 PDF/源码/双格式回信/《补充材料》+ `revision-changelog.md` + `revision-delivery.md` | Stage 4 Pass B 同样执行剥离草稿浮动开关、PDF `>=6.2pt`/`dx`/`dy`/`Type3=0` 探针与 `.latest.pdf` 防锁导出 |

---

### 12.5 边界异常与零静默失败自愈矩阵（`v1.6.0` Error & Rescue Matrix）

| 异常 / 边界场景 | 触发条件 | 系统确定性拦截与自愈路径 | 作者 / 总控可见结果 |
| :--- | :--- | :--- | :--- |
| **1. 非总控 Worker 尝试调用 `swarm{action:"model"}`** | 某后台 Worker 收到 `[quota]` 低配额提示后试图自切模型 | `PreToolUse` 钩子（`pre-tool-write.mjs` / `hook-entry.mjs`）识别非 `coordinator` 身份 + `action === "model"`，当场返回 `deny` 阻断 | Worker 继续在当前已分配模型完成本轮任务或正常向 `@coordinator` 汇报，**0 外部未授权模型 429 死锁** |
| **2. 目标期刊模板硬性要求主图题写 `(a)(b)`** | 特定期刊官方投稿指南强制在主 `\caption` 内标注 `(a)` `(b)` | 通过 `--allow-caption-parens`（或 `venue-profile.json` 模板规则）显式开启子图序号括号豁免，仍继续拦截标题内实验数据括号、`[]` 与 `\cite` | 100% 兼容特殊期刊官方硬性排版要求，同时零放松标题精炼度 |
| **3. 综述表对比方法遇闭源付费墙无全文** | `lit-researcher` 走完 Tier 2 全文瀑布流仍拿不到某闭源论文内部复杂度或伪代码细节 | 严禁猜测填表；文献卡标 `UNVERIFIABLE`，`critic-checker` 汇入 Wave 1 `Option-HITL #1` 提供 A) 换同流派有全文实据代表作 `(Recommended)` / B) 调整列定义 / C) 作者提供本地 PDF | 综述对比表每一个单元格 100% 有原文实据支撑，**零幻觉撤稿隐患** |
| **4. 仓库存量单测 Fixtures 含传统写法** | 既有 `tests/*.test.mjs` 测试夹具含旧式图题或句间省略号样本 | 新增规则精确区分语法边界（如 `RL-9` 保留显式跨段独立省略块、拦截单句内涂抹；`T3_caption_conciseness` 合理衔接严格模式与既有夹具契约），严禁删改弱化既有安全断言 | 新规范 100% 自动化单测覆盖拦截，同时存量全部测试套件 **0 破坏全绿** |
| **5. 回信构建时主稿尚未预编译缺 `main.aux`** | 在未跑主稿 LaTeX 编译的纯源码环境下构建回信摘录 | `aux-bridge` 检测主稿 `.aux` 缺失时输出结构化告警（宿主机有 TeX 编译器时先对主稿执行快速预编译生成 `.aux`；无 TeX 编译器 `source_only` 模式生成空安全占位 `\InputIfFileExists` 不崩编译） | 有 TeX 环境 100% 渲染真实 `Table/Eq/[N]` 编号且 `RL-10` 零 `??`；无 TeX 环境优雅降级零崩溃 |
| **6. Wave 3 只读 `sim-critic` 越界挑老章节毛病** | 二审模拟审稿人试图对原稿未改动且无审稿人问及的旧段落提扩写要求 | `sim-critic` 派单与 `critic-checker` 过滤规则硬锁定“仅审本轮新增实验表与 `REQ` 修改区间”，越界老段意见自动丢弃进 `observedButNotApplied` | 严防返修尾声“球门移动”与无休止循环，仅保留高价值新表防御点睛建议 |
| **7. 宽表禁用 `<6.2pt` `\resizebox` 后仍超栏宽** | 列数过多导致常规 `\footnotesize` + `tabularx` 仍发生 `Overfull \hbox > 3pt` 或折行丑陋 | `T4_extreme_tabular_resizebox` 与 PDF 字号探针阻断暴力缩放，升级为 `Option-HITL` 提供精简次要列、拆分子表入《补充材料》或 `sidewaystable` 选项 | 终版 PDF 每一张表字号清晰可读（`>= 6.2 pt`）且左右边界严丝合缝 |
| **8. Windows 阅读器打开旧 PDF 导致写入被锁** | `stage-deliverable` 覆盖 `deliverables/**/*.pdf` 时捕获 `EBUSY` / `EPERM` / `EACCES` | 源码 100% 照常更新；被锁 PDF 自动写为同目录 `<stem>.latest.pdf`，写入 `lockedFiles[]` 并在 `revision-delivery.md` 置顶输出一键覆盖命令，返回 `ok: true` | 交付流程零崩溃，作者看完关闭阅读器后复制一行命令即可秒级覆盖原 PDF |

---

### 12.6 全章节双模式字数包络与三级动态预算契约（`AC-160-16..18`）

> [!IMPORTANT]
> **设计目标（首次写稿防注水防残缺 + 返修全章节防膨胀防误删 + 零统计漂移）**：
> 在 `AC-160-07` 仅约束返修模式摘要/结论词数的基线上，将章节字数治理全面扩展至**论文全部正文章节**，并严格区分**首次编写模式（三级优先级动态区间）**与**返修修改模式（原稿全章节固定比例基线包络）**。两套模式共享同一线性 $O(N)$（60KB `< 100 ms`）净散文词数统计内核、同一三阶梯度拦截法则与同一冲突前置 Option-HITL 选择题协议，版本号维持 `v1.6.0`，且对存量全部单测 100% 零破坏向后兼容。

#### 12.6.0 统一线性净散文词数统计口径（0 统计漂移铁律）
`extractBaselineStyleProfile`（生成 `baseline-profile.json`）与 `manuscript-lint`（`M9_section_word_envelope`）必须共用**唯一同源的线性 $O(N)$ 净散文词数统计函数**，确保任何未改动章节的基线词数与实测词数差值严格为 `0`：
1. **统计对象**：仅计入主稿（Main Manuscript）各正文章节的叙述性学术散文词 token。
2. **自动剥离与隔离范围（不计入正文章节散文词数）**：
   - LaTeX `%` 注释与 `\begin{document}` 之前的导言区；
   - 表格结构体与题注（`tabular`, `tabular*`, `tabularx`, `longtable`, `tblr` 及浮动体 `\caption{...}`）；
   - 独立陈列数学公式环境（`equation*?`, `align*?`, `gather*?`, `multline*?`, `eqnarray*?`, `flalign*?`, `alignat*?`, `displaymath`, `\[...\]`, `$$...$$`）与行内数学公式（`$...$`, `\(...\)`）；
   - 伪代码与代码块环境（`algorithm*?`, `algorithmic`, `algpseudocode`, `lstlisting`, `verbatim`, `minted`）；
   - 引用、交叉引用、标签、路径与受控待确认宏参数（`\cite*`, `\ref`, `\eqref`, `\cref`, `\Cref`, `\autoref`, `\pageref`, `\label`, `\url`, `\path`, `\includegraphics`, `\input`, `\include`, `\subfile`, `\bibliography*`, `\authorcheck`）；
   - **附录与《补充材料》物理隔离**：`\appendix` 之后的附录章节、参考文献区（`thebibliography` / `\bibliography`）、致谢区（`acks` / `acknowledgments`）以及独立《补充材料》（`companionTargets[]`）**一律不计入主稿 6 大正文章节词数**，保障将超长详表、次要消融或完整证明分流至附录/《补充材料》是合法有效的减重路径。

#### 12.6.1 首次编写（Mode A 初稿与内审及关联写稿校验）六大章节三级优先级动态字数限制（用户拍板决策 A1 · `AC-160-16`）

1. **全覆盖的 6 大标准正文章节（Canonical Six Chapters）**：
   - `abstract`（摘要：`abstract` 环境、`\abstract{...}` 或独立 `*abstract*.tex`）；
   - `introduction`（引言：`Introduction` 节或 `*intro*.tex`）；
   - `related_work`（相关工作与背景：涵盖 `Related Work(s)`、`Background`、`Preliminaries`、`Literature Review`、`Prior Work`）；
   - `method`（方法论：涵盖 `Method(s)`、`Methodology`、`Approach`、`Proposed Framework / Model / Formulation / Algorithm` 等核心技术章）；
   - `experiments`（实验与评估：涵盖 `Experiment(s)`、`Experimental Setup / Evaluation / Results`、`Empirical Study / Analysis`、`Evaluation` 等实证章）；
   - `conclusion`（结论：涵盖 `Conclusion(s)`、`Concluding Remarks`、`Summary and Conclusions`、`Discussion and Conclusion`）。

2. **三级优先级动态预算解析瀑布流（高优先级覆盖低优先级，支持按章局部覆盖 + 其余章自动回退）**：

   | 优先级 | 预算来源 | 确定性解析路径与覆盖规则 |
   | :-: | :--- | :--- |
   | **优先级 1**<br>*（最高）* | **用户显式指定 或 `writing-standards/` 标准包** | ① 用户在 `work/blackboard/author-decisions.json`、CLI `--chapter-budgets <path-or-json>` 或 `work/05-outline/output/section-task-cards.json` 中显式给定的章节 `word_budget: { min, max }`；<br>② 若用户未显式给定某章数字，则读取 `work/02-style/output/` 或 `inputs/writing-standards/` 按章规范（`writing-standard.md` / `sections/std-00..05-*.md`）中定义的词数区间。 |
   | **优先级 2**<br>*（次高）* | **目标期刊/顶会参考范文实测统计区间** | 当优先级 1 未定义某章区间且项目提供了参考范文时，采用 `style-builder` 从经核验范文（`work/01-exemplars/parsed/*.md`）提取并写入 `work/07-latex/venue-profile.json`（或 `writing-standard.md` 元数据）的范文各章统计词数区间。 |
   | **优先级 3**<br>*（兜底）* | **内置双档通用学术默认标准（`journal` vs `conference`）** | 当前两级均未提供时，按 `venue-profile.json`、`\documentclass` 与 `max_main_pages` 自动识别 **`journal`（长文期刊档）** 与 **`conference`（8–9 页顶会短文档）**，套用下方冻结默认区间表。 |

3. **优先级 3 内置双档通用默认词数区间冻结表（净散文英文词 `words`）**：

   | 标准章节键 (`chapterKey`) | `journal` 长文期刊档默认区间 `[minWords, maxWords]` | `conference` 8–9 页顶会档默认区间 `[minWords, maxWords]` |
   | :--- | :---: | :---: |
   | **`abstract`** | `150 – 250` | `120 – 220` |
   | **`introduction`** | `750 – 1350` | `500 – 950` |
   | **`related_work`** | `650 – 1400` | `400 – 850` |
   | **`method`** | `1100 – 2600` | `850 – 1750` |
   | **`experiments`** | `1500 – 3800` | `1000 – 2300` |
   | **`conclusion`** | `180 – 350` | `130 – 260` |

4. **单分片 vs 全稿合拢双粒度无误报机制**：
   - **单分片交卷粒度**（如重型长章拆为 `sec-04a`、`sec-04b` 并传入单分片 `--task-card`）：仅按任务卡分配给该子分片的专属 `word_budget` 核验，**绝不拿整章总下限（如 `experiments` `1500` 词）误判单个子分片过短**；
   - **全稿合拢粒度**（`draft-checker` 全稿总核、Pass A / Pass B 全树扫描）：按主稿 `\input / \include` 阅读序归并同章全部子分片后，对照完整 6 大标准章的 `[minWords, maxWords]` 逐章核验（同时对未开启章节预算参数的微型单测玩具 `.tex` 夹具保持 100% 向后兼容零误伤）。

#### 12.6.2 修改论文（Mode E `paper-revision` 返修模式）全章节固定比例基线包络（用户拍板决策 A2 · `AC-160-17`）

1. **`baseline-profile.json` 全章节无死角基线扩展（100% 向后兼容）**：
   - `extractBaselineStyleProfile` 在**原样保留既有 `sections.abstract` 与 `sections.conclusion` 键值结构**的基础上，扩展提取全部 6 大标准章（`sections.{abstract, introduction, related_work, method, experiments, conclusion}`），并同步输出按主稿阅读序排列的顶层正文章节全表 **`chapters: Array<{ index, slug, title, canonicalRole, file, line, words }>`**；
   - 即使原稿将 `Preliminaries` 与 `Related Work` 拆成独立两章，或包含领域自定义顶层章名（如 `Theoretical Analysis`、`Case Study`、`Discussion`），原稿每一章均拥有精确基线词数记录，**0 漏管章节、0 统计漂移**。
2. **全章节固定比例基线包络硬标准**：
   - **`Abstract` 与 `Conclusion`（首尾精炼脊梁章）**：严格控制在原稿基线词数的 **`±15%`** 以内（上限 `+15%`，保留短节小样本安全 grace 余量；下限 `-15%`）；
   - **`Introduction` 及所有其他正文章节（`Related Work / Preliminaries`、`Method`、`Experiments` 及 `chapters[]` 全部其余顶层正文章）**：统一控制在原稿该章基线词数的 **`+25%` 上限**与 **`-25%` 下限**以内（既严防返修无节制注水扩写导致爆页，又严防修稿员偷删核心数学推导或负面退化讨论）。
3. **审稿人点名大幅扩写时的合同专项豁免**：
   - 若审稿意见确需对某特定章节大幅扩写，必须经作者确认后在 `revision-contract.json` 中通过 `REQ.allowSectionWordExpansion`（支持标准章键如 `"introduction"`, `"experiments"` 或具体章节 `slug` / 相对文件名）或顶层 `chapterWordOverrides` 显式单独豁免/设定新有界上限，其余未豁免章节继续严守原比例锁。

#### 12.6.3 `manuscript-lint` 梯度拦截力度与字数冲突 Option-HITL 拍板协议（用户拍板决策 A3 · `AC-160-18`）

1. **`M9_section_word_envelope` 三阶梯度判定表（首次编写与返修模式统一适用）**：

   | 实测章节净散文词数 `curWords` 区间 | 默认严重度 (`severity`) | `--strict-concise` 下严重度 | 门禁退出行为与强制处置要求 |
   | :--- | :-: | :-: | :--- |
   | **超出上限**：`curWords > maxWords`（且无显式豁免） | **`error`** | **`error`** | **硬阻断（退出码 `1`，`ok: false`）**：强制打回精简冗余表述，或将详表/次要消融/长证明拆入《补充材料》/附录 |
   | **略低于下限**：`Math.floor(minWords * 0.75) <= curWords < minWords` | **`warning`** | **`error`** | **软预警**：提示检查员与写手核查是否存在机制解释跳步、论证单薄或漏写对比规律分析 |
   | **严重过短（低于下限超 25%）**：`curWords < Math.floor(minWords * 0.75)`（非极小玩具夹具） | **`error`** | **`error`** | **硬阻断（退出码 `1`，`ok: false`）**：拦截严重漏写章节或返修违规大段偷删核心内容 |

2. **字数冲突前置弹出 A/B/C 选择题铁律（Option-HITL 闭环）**：
   - 当审稿人扩写要求或必放核心实验素材体量与某章 `maxWords` 上限发生冲突时，`outline-planner`、`critic-checker` 与 `paper-reviser` **严禁擅自突破上限硬闯门禁，更严禁偷删必答科学论证或负面实验数据**；
   - 必须立即向 `@coordinator` 上报冲突章节、当前/预计词数与 `maxWords` 差额，由 `@coordinator` 调用 `ask_question` 向人类作者呈现带 `(Recommended)` 首选项的 **A/B/C 选择题**拍板：
     - **A `(Recommended)`**：精炼本章散文叙述，并将详细分表、完整推导或次要消融实验拆入《Supplementary Material / Appendix》，正文章内仅保留核心结论与交叉引用，严格守住 `maxWords` 上限；
     - **B**：在 `revision-contract.json`（`allowSectionWordExpansion` / `chapterWordOverrides`）或 `section-task-cards.json` 中对该章节专项放宽至明确有界的目标词数上限；
     - **C**：定向压缩同章既有次要背景铺垫或跨节重复实验设置描述（配合 `consistency-lock.json` 回指），在不突破总词数上限的前提下为新增内容腾出额度。

---

### 12.7 计划外修改必问门禁与中途原子扩权契约（`AC-160-19..21`）

> [!IMPORTANT]
> **最高产品铁律（Zero Unapproved Unplanned Edits · 论文主权 100% 归属人类作者）**：
> 无论在返修模式（Mode E）还是首次编写模式（Mode A），智能体集群仅在“审稿意见显式点名事项 / 用户明确需求指令 / 经作者确认锁定的大纲与合同”边界内拥有执行权，**绝无静默跨章动刀、静默埋没原稿隐患、或执行中途擅自越界硬改的自由裁量权**。本节系统性封堵**「开改前跨章同步波及未点名章（盲区 1）」「开改前发现原稿未点名硬伤静默不报或偷改（盲区 2）」「执行中途暴露计划外联动修改需求无合法出路（盲区 3）」**三大盲区，版本号维持 `v1.6.0`，且 100% 向后兼容既有 `AC-160-01..18` 与全部存量单测。

#### 12.7.1 开改前“计划外改动与跨章同步必经作者批准”门禁（消除盲区 1 & 2 · `AC-160-19`）

1. **跨章/跨附件一致性同步先问人（Option-HITL 扩展冲突类别 ⑤）**：
   - 在 Mode E Wave 1 中，只要 `critic-checker` 拟定的《全稿统一词典》（`consistency-lock.json`）、`globalConsistencyRules[]` 或 `syncAllowedFiles[]` 会触碰**审稿意见或用户返修需求未直接点名的章节文件或《补充材料》（`companionTargets[]`）**，**严禁静默直通封印执行**；
   - 必须汇总写入 `work/09-revisions/hitl-revision-questions.json`（作为 Option-HITL **第 ⑤ 类必问冲突：计划外跨章同步与原稿未点名隐患处置**），由 `@coordinator` 调用 `ask_question` 弹出带 `(Recommended)` 首选项的 **A/B/C 选择题**请作者拍板：
     - **A `(Recommended)`**：批准跨全稿所有受影响章节与《补充材料》同步统一该批术语/符号/字体/连字符；
     - **B**：仅在审稿意见直接点名的获准修改锚点段内应用新规范，其余未点名章节与《补充材料》保持 **0 字节改动**；
     - **C**：仅对作者指定的少数高危核心数学符号或主方法名执行跨章统一，其余次要写法保持原状。

2. **原稿未点名章节自身隐患先问人（禁静默埋没、禁偷塞 `REQ` 擅改）**：
   - 当 Wave 1 全库文献核查（`lit-researcher` / `lit-checker`）、代码与基线算子对账（`asset-organizer` / `asset-checker`）或策略核查（`critic-checker`）在**未点名章节**查出原稿自身隐患（如存量引文描述失实/撤稿、跨章公式符号断层、既有表格汇总数或最优加粗硬错）时：
     - **严禁**静默丢进 `observedButNotApplied[]` 而不向作者报告；
     - **严禁**未经作者同意私自塞进 `requestedChanges[]` 擅自修改原稿；
     - 必须弹窗请作者拍板：
       - **A `(Recommended)`**：作为**作者批准的主动勘误项**（标记 `origin: "author_approved_unplanned"`、绑定 `decisionId` 与唯一 `anchorBefore..anchorAfter` 锚点，默认 `requiresReviewerResponse: false`）纳入返修合同精准修复；
       - **B**：原稿保持 **0 字节改动**，仅将该隐患完整记入 `observedButNotApplied[]` 与核查报告备查。

3. **Mode A 首次编写同权覆盖（偏离用户既定要求或已锁大纲必问）**：
   - 在 Mode A 的 Stage 2b / Stage 3 / Stage 4 内审、修稿或排版阶段，凡需偏离用户初始明确要求或已锁定大纲（`outline-blueprint.md` / `section-task-cards.json`）——如收窄/削减用户指定的核心贡献主张、将主稿核心实验表或正文章节拆入《补充材料》、改动用户指定的图表结构与对比维度——**必经 Option-HITL 获作者批准并写入 `work/blackboard/author-decisions.json` 后方可执行**。

4. **确定性审批校验开关（`revision-init --require-plan-approval`）**：
   - `revision-init` 新增可选参数 `--require-plan-approval [--author-decisions <path>]`（默认读取 `work/blackboard/author-decisions.json`）：开启该门禁时，若合同包含任何 `origin === "author_approved_unplanned"` 条目或非空 `syncAllowedFiles[]`，硬校验 `author-decisions.json` 中存在对应有效批准记录（缺失或未批准直接报阻断错误退出码 `1`；未开启该标志的存量自动化单测 100% 向后兼容）。

#### 12.7.2 修改/排版中途「计划外变更申请（Mid-Flight Scope Amendment）」与 `revision-init --amend-contract` 原子扩权（消除盲区 3 · `AC-160-20`）

1. **全执行角色中途熔断上报权（`SCOPE_AMENDMENT_NEEDED`）**：
   - 赋予全部执行角色——**`paper-reviser-1..P`、`draft-writer-1..S`、`latex-typesetter`**——在执行途中的正式暂停上报权：
   - 写稿、改稿或排版途中只要发现必须触碰合同/任务卡计划外的文件、锚点外上下文段落、跨章公式符号或未点名图表版式/尺寸，**绝对严禁委曲硬凑或越界硬改**，必须立即执行三步熔断上报：
     1. 落盘扩权申请工单 `work/blackboard/tickets/<role>-amend-XX.json`（固定 `scenario: "SCOPE_AMENDMENT"`，含精确位置、触发原因、爆炸半径及带 `(Recommended)` 的 A/B/C 选项）；
     2. 发帖 `@coordinator [escalate] SCOPE_AMENDMENT_NEEDED`（附工单路径与简明摘要）；
     3. 同回合调用 `swarm_wait` 零开销挂起（`Stop` 门禁 `stop-gate.mjs` / `hook-entry.mjs` 对已落盘非空工单的 `SCOPE_AMENDMENT_NEEDED` 回合合法放行，未落盘工单则提示补齐工单防空口挂起）。

2. **确定性原子增补合同 CLI（`revision-init --amend-contract`）**：
   - `@coordinator` 调用 `ask_question` 取得人类作者批准并将决策（含唯一 `decisionId`）写入 `work/blackboard/author-decisions.json` 后，执行：
     `revision-init --amend-contract <amendment.json> --author-decisions work/blackboard/author-decisions.json`
   - **原子扩权刚性契约**：
     - **真审批核验**：强制校验 `<amendment.json>` 引用的 `decisionId` 真实存在于 `author-decisions.json` 且为批准态，缺失或未批准立即报 **`[AMENDMENT_MISSING_AUTHOR_APPROVAL]`**（`ok: false`，退出码 `1`）；
     - **增量合入与审计链**：在不破坏 `working-copy/` 在途已改内容的前提下，向只读 `work/09-revisions/revision-contract.json` 原子增量追加获批的新 `REQ` 或扩充既有 `REQ` 的 `allowedLocations[]` / `allowedFiles[]` / `allowSectionWordExpansion` / `chapterWordOverrides` / `syncAllowedFiles[]`（同样校验唯一合法锚点与禁改 `.cls/.sty/.bst`），追加不可篡改的 `amendmentHistory[]`（记录 `amendmentId`、`decisionId`、变更前后合同 SHA-256 与时间戳），并原子刷新 `.accept-paper-swarm/ownership.json` 解锁对应角色写权限。

3. **回信门禁智能联动免假造（`requiresReviewerResponse: false`）**：
   - 对所有 `origin: "author_approved_unplanned"`（默认 `requiresReviewerResponse: false`）的作者批准主动修改/扩权项：`revision-scope-audit` 正常放行其获批锚点修改并核验履约；同时 **`response-letter-lint`（`RL-12`）自动豁免其审稿回信必答计数**（仅强制核验 `origin !== "author_approved_unplanned"` 且 `requiresReviewerResponse !== false` 的真实外部审稿意见 100% 回复），彻底杜绝为过回信门禁而伪造假审稿人问答块。

#### 12.7.3 CSO 内核级防伪造批准与交付可追溯回执（`AC-160-21`）

1. **防 Worker 伪造人类审批自授权限（TCB 只读锁 + Shell 提权阻断）**：
   - 将 **`work/blackboard/author-decisions.json`** 正式纳入非总控 Worker 只读 TCB 保护（`lib-swarm-scope.mjs` `PreToolUse` 与 `core/shell-guard.mjs` 四宿主统一拦截）：任何非 `coordinator` Worker 试图写入、覆盖或重定向篡改 `author-decisions.json` 一律物理 `deny`；
   - `core/shell-guard.mjs` 同步物理阻断任何非 `coordinator` Worker 在 Shell 中自行调用 `revision-init --amend-contract`（及 TCB 合同封印命令），并禁止盲读角色 `deai-checker` 传入 `--amend-contract`、`--require-plan-approval`、`--author-decisions`。
2. **净室交付可追溯审计回执**：
   - 当存在 `amendmentHistory[]` 或 `origin: "author_approved_unplanned"` 修订项时，`stage-deliverable` 与 `revision-changelog.md` / `revision-delivery.md` 自动生成带 `decisionId` 与前后合同 SHA-256 链的可追溯审计摘要。

---

### 12.8 `v1.6.0` 逐项可测试量化验收标准总表（Itemized Testable Acceptance Criteria · `AC-160-01` ~ `AC-160-21`）

下游架构设计（`@architect`）、并行编码（`@be-dev-*`）、测试设计（`@test-designer-*`）、黑盒 QA（`@qa-tester-*`）与安全审计（`@reviewer-cso-*`）必须逐条对照以下 **21 项确定性验收标准（`AC-160-01` ~ `AC-160-21`）** 闭环核验：

| 验收编号 | 验收模块与需求锚点 | 可自动化执行的测试输入与量化通过阈值（Pass Criteria） |
| :-: | :--- | :--- |
| **`AC-160-01`** | **三条底座红线与 `response-template.sty` 哈希守恒** | 1. 跑完完整 Mode E `review` 流程后，`<sourcePaperDir>` 全树 SHA-256 0 字节变化（`sourcePaperUntouched: true`）；<br>2. `deliverables/<revDir>/` 同时完整产出洁净稿 PDF+源码、纯蓝对比稿 PDF、**`response-to-reviewers/*.tex` + `response-to-reviewers.pdf` + 同源 `response-to-reviewers.md`**、《补充材料》（当存在时）、`revision-changelog.md` 与 `revision-delivery.md`；<br>3. `PAPER_SWARM_ROLES.length === 18`、`SUBCOMMANDS.length === 17`、`package.json` 零 `dependencies`、`plugin/rules/AGENTS.md` 无 frontmatter 且 `<= 2048` bytes、`response-template.sty` SHA-256 与 `template-manifest.json.stySha256` 100% 恒等。 |
| **`AC-160-02`** | **钩子级禁非总控 Worker 乱切模型锁** | `plugin/hooks.json` 的 `PreToolUse` `matcher` 包含 `swarm`；向 `pre-tool-write.mjs` 与 `hook-entry.mjs`（覆盖 Antigravity / Claude Code / Codex / Gemini CLI）注入 Worker 身份调用 `swarm{action:"model", model:"..."}` 负载时 **100% 返回 `deny`**；注入 `@coordinator` 身份或 `swarm{action:"status"}` 时正常 `allow`；非本插件会话 `< 5 ms` `allow`。 |
| **`AC-160-03`** | **正文圆括号三类白名单与去数据括号门禁** | `manuscript-lint` 对含 `$f(x)$`、`Eq.~(12)`、`Figure~10(a)` 及首次缩写展开 `(FEs)` 的合规学术段落报 **0 违规**；对散文括号塞实验统计量如 `(rank 2.45, p < 0.01)`、`($85.4 \pm 0.3\%$)`、`(W/T/L = 24/4/2)`、`(3+3+1=7)` 或连环 `(e.g., ...)` 准确命中 `M3_prose_data_parens` / `M3_prose_paren_density`。 |
| **`AC-160-04`** | **方括号区间、斜杠拼词与连字符/算法名字体一致性门禁** | `manuscript-lint`：① 准确拦截散文/表内 `CI [-0.32, +0.49]`（放行 `\cite{...}` 与 `$z \in [0,1]^D$`）；② 准确拦截 `exploration/exploitation` 斜杠拼词（放行 `W/T/L`、`I/O`、`and/or`、`/ A` 单位与 URL）；③ 读取 `--consistency-lock`（或全稿主导扫描）准确拦截算法名混用 `\texttt{AlgName}`、`$1$-NN` vs `1-NN` 及 `I-V` vs `I--V` 分裂（`M8_entity_font_and_hyphen_consistency`）。 |
| **`AC-160-05`** | **极简图表标题（单句、0 括号、0 引文）与模板豁免开关** | `manuscript-lint` `T3_caption_conciseness` 默认拦截 `\caption{...}` 中包含 `(...)`、`[...]`、`\cite{...}` 或 `>= 2` 句的冗长标题；当显式传入 `--allow-caption-parens` 时仅精准豁免合规子图括号说明而继续拦截 `\cite` 与多句赘述；共享手册 `figure-table-standards.md` 已彻底清除旧“长导读图题”教条。 |
| **`AC-160-06`** | **表内零括号备注、复合格拆列与封杀 `< 6.2 pt` 缩表** | `manuscript-lint`：① `T11_table_cell_clutter` 准确拦截表内 `[#1 tie]`、`(tied #1)`、`(*default)` 文字备注及 `10.4 (7.7%)` 复合格，放行纯数字拆列与 `/ \mu s` 去括号单位表头；② `T4_extreme_tabular_resizebox` 对预估渲染字号 `< 6.2 pt` 的宽表 `\resizebox` 直接报 **`error`（`ok: false`）**。 |
| **`AC-160-07`** | **自动挂载 `writing-standards/` 与原稿摘要/结论词数包络守恒** | 1. `revision-init` 自动发现在工作区 `inputs/writing-standards/` 或原稿同级/父级目录的写作标准包并写入 `resources-manifest.json`，同时产出含原稿摘要/结论词数与图宽的 `baseline-profile.json`；<br>2. `manuscript-lint --baseline-profile` 在返修稿摘要或结论词数无授权膨胀超过 `+15%`（且超最小绝对裕度）时触发 `M9_section_word_envelope` 拦截。 |
| **`AC-160-08`** | **双层范围锁（实质锚点锁 + `consistency-lock.json` 跨章/跨附件放行）** | `revision-scope-audit`：① 对未授权章节的实质句子篡改继续 100% 报 `[OUT_OF_ANCHOR_CHANGE]` 阻断；② 当提供 `consistency-lock.json` / 合同 `globalConsistencyRules[]` 与 `companionTargets[]` 时，对锚点外及《补充材料》中严格匹配一致性词典的术语/符号角标/去 `\texttt`/连字符统一与缩写校准 **100% 合法校验放行（`ok: true`）**。 |
| **`AC-160-09`** | **三处防撤稿对账（全库文献 + 付费墙禁瞎猜 + 基线代码算子披露）** | 核验 `lit-researcher`、`lit-checker`、`asset-organizer`、`critic-checker` 技能与手册契约：① Mode E 旧文献与新文献全量 `1:1` 查真伪/发表版全作者序/未撤稿且 `--preserve-keys` 100% 保原 Key；② 综述表遇付费墙无全文细节严禁猜测填表，必转 Option-HITL；③ `asset-organizer` 覆盖对比基线代码算子核对与工程简化透明披露。 |
| **`AC-160-10`** | **《补充材料》全链路同权纳管** | 含独立《Supplementary Material》的论文工程在 `revision-init`、`manuscript-lint`、`deai-checker` 盲读、`latex-typesetter` 编译与 `stage-deliverable` 导出中与主稿同权受检并完整落盘至净室成品目录。 |
| **`AC-160-11`** | **回信 `main.aux` 真编号桥接、废止句内 `...` 后门与 `RL-3b`/`RL-6e` 门禁** | 1. `aux-bridge` 从主稿 `.aux`/`.bbl` 生成标签映射供回信加载，回信 `revisedexcerpt` 原样含 `\ref/\eqref/\cite` 编译后零 `??` 且编号与主稿一致，`response-template.sty` 0 字节改动；<br>2. `response-letter-lint` `RL-9` **硬阻断单句内用 `...` / `\ldots` 涂抹绕过不一致词句或引用的样本**（仅放行显式跨段独立分隔）；<br>3. `RL-3b` 准确拦截 `response` 散文中的 `fig1.pdf` / `run.py` / `data.csv`、裸 BibKey 与裸 `tab:foo`；`RL-6e` 准确拦截 `!`、`spot-on`、裸 `RGB(0,0,255)` 及 `declined to cite` / `unrelated` / `off-topic`；<br>4. `reviewer-response-playbook.md` 完整包含“海量清单式审稿”与“强引无关领域文献”两套标准高情商话术模板。 |
| **`AC-160-12`** | **Wave 3 只读 `sim-critic` 二审挑刺与 4 类冲突前置 Option-HITL** | 总控 `accept-paper-swarm/SKILL.md`、`critic-checker/SKILL.md`、`sim-critic/SKILL.md` 与 `brief-templates.md` 完整固化 `Wave 0 → Wave 4` 五波编排、4 类冲突前置 `ask_question`（带 `(Recommended)`）A/B/C 选择题协议，以及 Wave 3 只读模拟二审 `#14E` 派单与点睛拍板闭环；18 个专职 `SKILL.md` 完成去重瘦身。 |
| **`AC-160-13`** | **PDF 物理字号 / 几何对齐 / `Type3 = 0` 探针 & 剥离草稿浮动开关** | 纯 Node PDF 探针与 `log-audit` 准确检出：① 内嵌 `/Subtype /Type3` 位图字体（`type3FontCount > 0`）；② 表格最小有效渲染字号 `< 6.2 pt`；③ 左对齐模板表题-表格左边界偏差 `|dx| > 1.0 pt`、并排双表顶线偏差 `|dy| > 0.5 pt`；排版规范与技能明确在生产编译剥离 `\inlinefloatsfalse` 等草稿留白开关。 |
| **`AC-160-14`** | **Windows 阅读器文件句柄锁（`EBUSY / EPERM / EACCES`）`.latest.pdf` 容错导出** | 单测模拟目标 `deliverables/**/*.pdf` 写入抛 `EBUSY` / `EPERM` 时：`stage-deliverable` **不崩溃且返回 `ok: true`（退出码 `0`）**，`.tex/.bib/.md` 源码 100% 更新，最新 PDF 成功落盘为同目录 `<stem>.latest.pdf`，`lockedFiles[]` 非空且 `revision-delivery.md` 置顶包含清晰覆盖指令。 |
| **`AC-160-15`** | **60KB `< 100 ms` 抗 ReDoS 线性性能与四宿主全量测试 100% 绿灯** | 1. 全部新增 `manuscript-lint` 与 `response-letter-lint` 引擎在 60KB 恶意未闭合单行对抗样本下耗时严格 **`< 100 ms`**；<br>2. `npm run validate`、`npm run build:targets`、`npm run validate:targets` 与 `npm test` 全部 **0 Error / 0 Warning、100% 通过**。 |
| **`AC-160-16`** | **首次编写六大章节三级优先级动态字数限制（用户决策 A1）** | 1. 覆盖 `abstract`、`introduction`、`related_work`（含 `Background/Preliminaries/Literature Review`）、`method`、`experiments`、`conclusion` 全部 6 大正文章节（自动剥离注释、表格、公式、伪代码/代码块、附录与《补充材料》）；<br>2. 严格按 **优先级 1（用户显式指定 / `writing-standards/`） > 优先级 2（参考范文统计区间） > 优先级 3（内置双档默认：`journal` `150–250 / 750–1350 / 650–1400 / 1100–2600 / 1500–3800 / 180–350` vs `conference` `120–220 / 500–950 / 400–850 / 850–1750 / 1000–2300 / 130–260`）** 动态解析预算；<br>3. 单分片（如 `sec-04a` 绑定分片任务卡 `word_budget`）不误触发整章 `minWords`，全稿合拢逐章完整校验 `[minWords, maxWords]`，且存量微型玩具夹具单测 0 误伤。 |
| **`AC-160-17`** | **返修修改全章节固定比例基线包络（用户决策 A2）** | 1. `extractBaselineStyleProfile`（`baseline-profile.json`）在保持 `sections.abstract` / `sections.conclusion` 100% 向后兼容基础上，完整提取 6 大标准章及阅读序顶层正文章节全表 `chapters[]`，并与 `manuscript-lint` 共用同一线性净散文词数统计口径（未改章 0 统计漂移）；<br>2. `Abstract` 与 `Conclusion` 严守原稿基线 **`±15%`**（保留短节 grace 余量），`Introduction` 及所有其他正文章节（`Related Work/Preliminaries`、`Method`、`Experiments` 及 `chapters[]` 各顶层正文节）严守原稿基线 **`+25%` 上限 / `-25%` 下限**；<br>3. 支持 `revision-contract.json` 通过 `REQ.allowSectionWordExpansion`（标准章键或章节 slug/文件名）或 `chapterWordOverrides` 进行单章显式豁免/有界覆写。 |
| **`AC-160-18`** | **`manuscript-lint` 梯度拦截力度与字数冲突 Option-HITL（用户决策 A3）** | 1. 首次编写与返修模式中：任何未豁免章节 `curWords > maxWords` 时 `M9_section_word_envelope` 一律报 **`severity: "error"`（退出码 `1`）**；`Math.floor(minWords * 0.75) <= curWords < minWords` 时报 **`severity: "warning"`**（`--strict-concise` 下为 `error`）；`curWords < Math.floor(minWords * 0.75)`（非玩具夹具）时直接报 **`severity: "error"`（退出码 `1`）**；<br>2. 总控与大纲/策略/修稿角色技能及共享手册明确固化字数冲突前置 A/B/C `(Recommended)` 选择题协议（A 精炼正文+拆详表/次要消融入《补充材料》守上限；B 合同/任务卡专项有界放宽；C 压缩同章既有冗余铺垫腾额度）。 |
| **`AC-160-19`** | **开改前计划外改动、跨章同步与原稿未点名隐患必问门禁** | 1. 总控与 `critic-checker` / `lit-researcher` / `asset-organizer` / `outline-planner` 技能及手册明确固化冲突 ⑤：① 跨未点名章/《补充材料》的 `consistency-lock` / `syncAllowedFiles[]` 必先弹 A/B/C 选择题；② 未点名章查出原稿隐患严禁静默不报或偷改，必由作者拍板（A 以 `origin: "author_approved_unplanned"` 入合同修复；B 原文 0 改动仅记报告）；③ Mode A 偏离用户要求或已锁大纲必经 Option-HITL；<br>2. `revision-init --require-plan-approval [--author-decisions <path>]` 对含 `origin: "author_approved_unplanned"` 或非空 `syncAllowedFiles[]` 的合同硬校验 `author-decisions.json` 有效批准记录（缺批准报阻断退出码 `1`，未传该标志时存量单测 100% 兼容）。 |
| **`AC-160-20`** | **中途计划外变更熔断（`SCOPE_AMENDMENT_NEEDED`）与 `--amend-contract` 原子扩权** | 1. `paper-reviser` / `draft-writer` / `latex-typesetter` 遇计划外修改需求时落盘 `work/blackboard/tickets/<role>-amend-XX.json`（`scenario: "SCOPE_AMENDMENT"`）并发 `SCOPE_AMENDMENT_NEEDED` 挂起，`Stop` 门禁校验工单存在后正常放行（无工单则阻断提示）；<br>2. `revision-init --amend-contract <amendment.json> --author-decisions <decisions.json>` 强制核验 `decisionId` 已批准（缺失报 `[AMENDMENT_MISSING_AUTHOR_APPROVAL]` 退出码 `1`），在不破坏在途 `working-copy/` 前提下原子追加 `REQ` / 锚点 / 字数豁免、记录含前后合同 SHA-256 的 `amendmentHistory[]` 并刷新 `ownership.json`；<br>3. `origin: "author_approved_unplanned"`（`requiresReviewerResponse: false`）修改通过 `revision-scope-audit`，且 `response-letter-lint` `RL-12` 自动豁免无需伪造审稿人问答块。 |
| **`AC-160-21`** | **CSO 内核级防伪造人类审批锁与交付可追溯回执** | 1. 四宿主 `PreToolUse` 与 `core/shell-guard.mjs` 将 `work/blackboard/author-decisions.json` 锁死为非总控 Worker 只读 TCB，并物理阻断任何 Worker 在 Shell 调用 `revision-init --amend-contract`（`deai-checker` 同步禁传 `--amend-contract` / `--require-plan-approval` / `--author-decisions`）；<br>2. `stage-deliverable` 对含 `amendmentHistory[]` 或 `author_approved_unplanned` 的修订在交付回执/变更台账中输出可追溯 `decisionId` 与合同哈希审计摘要；全仓单测与四宿主校验 **100% 0 Error / 0 Warning**。 |



