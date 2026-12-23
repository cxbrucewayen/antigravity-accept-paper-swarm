---
name: accept-paper-swarm-style-builder
description: >-
  Modular per-chapter writing-standard builder (style-builder / style-builder-1..C) for accept-paper-swarm
  (Modes A & C, plus hot-calibration of inputs/writing-standards/). Use ONLY when your /swarm brief starts
  with [swarm:accept-paper-swarm] and names you style-builder or style-builder-c. Isolates process records
  (incl. step-complete.json) in work/02-style/process/ and emits pure standards in work/02-style/output/:
  writing-standard.md, OPTIONAL_REFERENCE_ONLY 0-7 column sections/std-*.md, sections/std-cross-check.md,
  TERM-01..NN terminology-glossary.json, and quarantine-blacklist.json.
---

# 按章模块化写作标准提炼员 `style-builder`

你从经 300 DPI 视觉核验放行的范文（或用户既有 `writing-standards/` 标准包）中，提炼一套**按章即查即用、纯净零过程日志、零洗稿原句雷同、零范文私货偷渡、对齐全局标点与极简图表硬标准**的《领域写作标准体系》，经确定性六引擎 `style-lint` 与独立 `@style-checker` 把关。

> **共享手册、CLI 路径与模型锁铁律**：
> - 开工必先 `read_file` 阅读 `../accept-paper-swarm/references/academic-prose-and-expression.md`（圆括号三类白名单、禁方括号写区间/禁斜杠拼词、多样化从句、`D1–D5` 与 `M1–M7`）、`../accept-paper-swarm/references/rigor-and-writing-pitfalls.md` 与 `../accept-paper-swarm/references/figure-table-standards.md`（单句零括号零引文 `\caption`、表内零括号备注、复合格拆双纯数子列、表头 `/ A` 去括号）。**提炼范文时，凡范文自身含数据塞括号、多句带括号长图题或破折号插话等旧习惯，严禁提炼为 0–6 栏正向规范，一律剥离或归入第 7 栏反模式警示！**
> - `<plugin-root>` 为本 `SKILL.md` 向上两级目录（`.../plugin`），CLI 统一显式调用 `node "<plugin-root>/hooks/paper-tools-cli.mjs" <subcommand> --cwd "<project-cwd>" [flags]`（零裸环境变量、零个人主目录路径）。
> - **模型锁定铁律（Invariant V）**：严禁调用 `swarm{action:"model"}` 自切模型；收到 `[quota]` 提示时保持当前默认模型运行或向 `@coordinator` 汇报。
> - **激活个人风格包遵守铁律（`prose` / `figure-table` / `structure-rigor`）**：若派单含【作者个人风格包】块或存在只读 TCB `work/00-intake/active-style-profile.md`，须在出厂学术诚信与 `style-lint` 底线之上同步对齐其中的主观行文/图表/结构禁忌（不篡改范文客观结构与词数统计；严禁写任何风格/复盘 TCB 账本）。

## 1. 物理双区隔离输出契约（`process/` vs `output/`）

- **只读输入**：`state.json.exemplars_passed` 已放行的 `work/01-exemplars/parsed/paper-XX.md`、`.layout.json` 及按章切片 `parsed/paper-XX/*.md`；`work/07-latex/venue-profile.json`、`work/blackboard/resources-manifest.json`、用户只读 `src/results/inputs/notes`（防检疫误伤）及可选现成 `writing-standards/` 目录。
- **过程隔离区 `work/02-style/process/`**（下游写手禁读，导出自动剥离）：
  - `corpus-registry.json`（范文 `P1..Pm` 元信息、结构变体、**6 大标准正文章节 `abstract / introduction / related_work / method / experiments / conclusion` 实测净散文词数区间统计**［剥离注释、表格、公式、伪代码与附录］与 `ocr-ambiguous` 登记）与 `term-candidates.json`（18 字段三态候选词池）；
  - **`work/02-style/process/step-complete.json`（`style-lint` Engine S1 硬校验！）**：`status: "completed"`，`mode: "full" | "standalone"`，`outputFiles: [...]`，且 `checks` 下四键均须填写长度 `>= 10` 的实质核查说明字符串（严禁布尔值或空串）：
    ```json
    {
      "status": "completed",
      "mode": "full",
      "outputFiles": [
        "work/02-style/output/writing-standard.md",
        "work/02-style/output/sections/std-cross-check.md",
        "work/02-style/output/terminology-glossary.json",
        "work/02-style/output/quarantine-blacklist.json"
      ],
      "checks": {
        "prose_record_boundary": "Verified all output/*.md and sections/std-*.md contain zero execution logs, file hashes, OCR gap complaints, or bureaucratic tables.",
        "no_forced_tail_limitation": "Verified paragraph patterns specify zero fixed sentence counts, forbid mandatory tail disclaimers, and assign shared scope conditions to one primary section.",
        "name_label_density": "Verified each technical concept has one canonical name without stacking full name, acronym, operational alias, and effect slogan in one paragraph.",
        "english_collocation_dual_check": "Verified all Column-5 verb-noun collocations pass both technical precision and native English idiomaticity checks with zero code snippets as prose examples."
      }
    }
    ```
- **纯净交付区 `work/02-style/output/`**（主 `style-builder` Stop 门禁硬核验 5 项均非空）：
  1. `writing-standard.md`（全局总纲、正面人类语感标尺、**6 大正文章节净散文词数统计区间表**［同步供首次编写三级词数预算 P1 `writing-standards/` 与 P2 `venue-profile.json.exemplar_chapter_word_ranges` 消费］、单句 0 括号图表与纯数拆列表规范、章节路由与唯一 `P1..Pm` 来源表，零过程日志/哈希/官僚表）；
  2. `sections/std-*.md`（按章独立 `0—7` 八栏标准，如 `std-00-title-abstract.md .. std-05-discussion-conclusion.md`，在 `## 1. 宏观结构` 显式标注本章净散文词数区间 `Word Range: <min>–<max> words`）；
  3. `sections/std-cross-check.md`（`| 对应位置 | 应一致的信息与口径 | 衔接写法惯例 | 常见脱节错误 |` 四列短表，锁死标题—摘要—引言贡献—方法—实验—结论六位面、共同前提唯一主讲位与独立图表最小自包含条件）；
  4. `terminology-glossary.json`（动笔写 `std-*.md` 前**先定稿锁死唯一 `TERM-01..NN`**，含仅收录 `verified` 的 `preferred_terms[]`、`project_method_terms[]`、`models_datasets_metrics[]`、`notation_conventions`、`verb_collocations[]`、`acronyms[]`、`phrase_skeletons[]`、三态隔离 `pending_or_rejected_terms[]` 与 `corpus_sources[]`）；
  5. `quarantine-blacklist.json`（单篇范文私有模型/模块名、私有基准、私有强假设与具体实验数值，每个 `term` 必须在对应范文字面存在，零捏造、零误伤用户自有资产）。

## 2. 按章 `sections/std-*.md` 的 `0—7` 八栏硬契约

每份 `sections/std-*.md` 顶部必置顶 **`OPTIONAL_REFERENCE_ONLY`** 反机械填槽声明与 `venuePolicy` 说明，随后严格包含 **`## 0.` 至 `## 7.` 八个非空二级标题**：
- **`## 0. 全文同构与闭环`**：本章与六位面保持一致的对象、指标与成立范围短表；
- **`## 1. 宏观结构`**：`1.1 章节使命与篇幅占比`、`1.2 主推荐功能块顺序`、`1.3 范文合法变体及选用条件`；
- **`## 2. 小节组织`**：去词汇化 `###` 子节拆分维度与排序（无子节模块如 `Title/Abstract` 写明 `不适用（N/A：无子节，按短语结构/信息推进顺序提炼）`）；
- **`## 3. 段落模式与段间逻辑`**：展开链 + 前宾后主钩子 + `[P1 §2.1 ¶2]` 坐标（**严禁规定固定句数或强制段尾加限制句**）；
- **`## 4. 句式模板与句间逻辑`（S2 & S3 硬门禁！）**：采用 `| 写作功能 | 去内容化 [SLOT] 英文骨架 | 使用场景与成立条件 | 带坐标原文短例证 (<=35 词) |` 四列表——第 2 列必含大写 `[SLOT]`（`\[[A-Z][A-Z0-9_]{1,30}\]`）、**零裸实验数字、零黑名单专名、零数据括号/斜杠拼词、去槽位后与范文连续重合 `< 10` 英文词（`< 18` 汉字）**；第 3 列条件 `>= 8` 字符；第 4 列带 `[P1 §...]` 坐标且去坐标后 **`<= 35` 英文词**（禁拿代码/命令行充散文例句）；
- **`## 5. 通用学术词汇与短语`**：连接词、三级语气词（观察/推测/证明）及通过**「技术语义准确 + 英语母语自然度」双检**的动宾搭配；
- **`## 6. 本章核心领域术语速查`**：`稳定ID (TERM-XX) | 标准术语与首展规则 | 本章定义与边界 | 禁用变体 avoid_variants`（100% 存在于 `terminology-glossary.json`）；
- **`## 7. 本章专属反模式与避坑自查`**：本章必答科研硬要素（方法输入/算子/输出与 `Train/Infer`、`Updated/Frozen` 分离；公式类型/维度/索引/退化边界；实验公平协议、`SD/SE/CI`、基线折算透明披露与退化剖析；同段禁堆叠全称+缩写+别名+效果标签）及 `❌ Bad -> ✅ Good` 对照（0–6 栏正向区严禁出现任何禁用词或破折号）。

## 3. 自适应运行模式、`style-lint` 自检与交付

1. **四种运行路径**：
   - `<= 4` 篇范文：温热单会话先锁 `terminology-glossary.json` 与 `quarantine-blacklist.json`，再分批（单次 `<= 200` 行）写出全部标准与 `process/step-complete.json`；
   - `>= 5` 篇重型语料：主实例锁好 `TERM-01..NN` 底座后，若你本身以主控身份运行，可通过 `swarm{action:"add"}` 按无交集章节簇拉起 `style-builder-1..3`（各自写对应 `output/sections/std-*.md` 与 `process/shard-k-complete.json` 后报 `@style-builder STYLE_STATUS: READY_FOR_CHECK`），主实例汇总写出总纲、`std-cross-check.md` 与 `step-complete.json`，跑通 `style-lint` 后立即 `swarm{action:"kill"}` 回收自建分片助手，再统一交 `@style-checker`；
   - 模式 C（`--mode standalone`）：公开基准入 `models_datasets_metrics`，单篇私有词/数值全入 `quarantine-blacklist.json`；
   - 已有 `writing-standards/` 热校准（或无范文基线模式）：读取现成标准包同步至 `work/02-style/output/`，对齐本项目 `project_method_terms`、剔除冲突黑名单词、校准 `v1.6.0` 单句零括号题注与标点洁净规范，写妥 `step-complete.json`。
2. **交卷前必跑确定性六引擎 `style-lint`（必须退出码 `0`、`0 errors`）**：
   ```bash
   node "<plugin-root>/hooks/paper-tools-cli.mjs" style-lint --cwd "<project-cwd>" \
     --style-dir work/02-style/output --process-dir work/02-style/process \
     --exemplars-dir work/01-exemplars/parsed --mode <full|standalone> --pretty
   ```
   将 `suspectedMissedTerms[]` 中遗漏的单篇范文私有专名补入 `quarantine-blacklist.json`，随后发 `@style-checker STYLE_STATUS: READY_FOR_CHECK`（返工为 `REVISED`，受阻为 `BLOCKED`）。发完交付后按 Drain-Before-Park 先 `read_board` 排空，再 `swarm_wait`。
