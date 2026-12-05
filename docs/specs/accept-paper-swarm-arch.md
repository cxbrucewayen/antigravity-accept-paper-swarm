# `accept-paper-swarm` v1.0.0 → v1.3.0 技术架构与接口契约说明书（Engineering Architecture Specification）

- **目标版本**：`v1.3.0`（在 `v1.0.0` 全建制底座、`v1.1.0` Flow 1 文献核查引擎与 `v1.2.0` Flow 2 学术引擎及 `deai-checker` 之上，增量融入 Flow 3 & Flow 4 的 300 DPI 每 `<=10` 页独立检查员分片并发盲核、按章 `0—7` 栏目写作标准体系、4 个新确定性 CLI 子命令与四大同源编排模式）
- **上游规格基准**：`docs/specs/accept-paper-swarm-spec.md`（含第 9 章 `v1.1.0`、第 10 章 `v1.2.0` 与第 11 章 `v1.3.0` 用户已拍板最终方案）
- **运行时约束**：Google Antigravity 2.0 原生 `/swarm` 插件规范 · Node.js `>= 20.0.0` 标准库（**零外部 NPM 运行时依赖**）
- **状态机与回归约束**：`PAPER_SWARM_ROLES` 严格保持 **18 个专职角色**零膨胀（`1 + 18 = 19` 技能目录），`SUBCOMMANDS` 由 9 扩展至 **13 个确定性子命令**（新增 `pdf-probe`、`pdf-render-pages`、`pdf-md-lint`、`style-lint`），保持现有 **195 项单测 100% 向下兼容与精准同步迁移**

---

## 0. Scope Challenge、现实核验（Reality Check）与两次设计比选（Design-Twice）

### 0.1 Scope Challenge 与版本边界锁定
1. **严格锁定投稿前（Pre-Submission）闭环**：`v1.0.0` 仅覆盖范文 PDF 转 Markdown → 领域写作标准提取 → 代码/方法/图表素材核对 → 独立真实文献精读与 Google Scholar `.bib` 构建 → 大纲设计与多章并行初稿 → 目标期刊 LaTeX 编译与逐页视觉验收 → 多视角模拟审稿客观分级 → 投稿前专职无痕修稿与净室交付。**清理仓库 `v0.2.0` 残留的全部 Rebuttal / Response Letter 文案**（`v2.0.0` 路线图预留）。
2. **复用优先（Reuse Ladder）**：
   - 复用当前仓库已验证的 `plugin/hooks/pre-tool-write.mjs`、`plugin/hooks/swarm-lock-cli.mjs`、`scripts/validate-plugin.mjs`、`scripts/scaffold.mjs` 骨架；
   - 吸收兄弟插件 `eureka-research-swarm` 已验证的三大内核加固模式：`enforceHardKernelInvariants` 先于 `ownership.json` 执行、`atomicWriteJson`（`tmp + rename` 跨平台原子落盘）、`resolveDeepestRealPath` + Windows NTFS ADS 流拦截 + 原型污染安全字典（`FORBIDDEN_OBJECT_KEYS`）。

### 0.2 Reality Check（`gstack-plan-reality` Tier-1 Receipts）

| Premise / Check | Claim | Receipt (`file:line`) | Verdict |
| :--- | :--- | :--- | :--- |
| `v0.2.0` `stop-gate.mjs` 存在 `swarm_wait` 绕过漏洞 | 同回合调用 `post_message` + `swarm_wait` 时无条件返回 `{}` 跳过契约与磁盘文件检查 | `plugin/hooks/stop-gate.mjs:201-203` | VERIFIED |
| `v0.2.0` 占位技能仍为 3 个模板目录 | 当前 `plugin/skills/` 下仅有 `-planner`、`-producer`、`-verifier` 三个角色目录 | `tests/template-plugin.test.mjs:319-321` | VERIFIED |
| 插件校验器强扫个人主目录路径字面量 | `plugin/` 内任何文本文件一旦出现字面量 `C:\Users\<x>`、`/Users/<x>/` 或 `/home/<x>/` 即判定 Error | `scripts/validate-plugin.mjs:251-257` | VERIFIED |
| 脚手架复制目录时未排除 `.gstack/` 与 `work/` | `EXCLUDE_TOP` 目前仅含 `.git` 与 `node_modules`，且 `TEXT_EXT_RE` 未匹配 `.gitignore` | `scripts/scaffold.mjs:32-33` | VERIFIED |
| `gstack-swarm` 角色名冲突边界 | 角色名不得匹配 `/^(pm-\|qa-\|reviewer)/i`，且须 `<= 24` 字符 | `scripts/validate-plugin.mjs:24` | VERIFIED |

```text
REALITY: premise-table pass 5/5 core architectural premises verified against codebase unverified=0 plugin/hooks/stop-gate.mjs:201
REALITY: already-done pass git HEAD 4114b97 is v0.2.0 template baseline; v1.0.0 modules not yet built plugin/plugin.json:4
REALITY: surface-check pass validate-plugin.mjs, scaffold.mjs, gstack-state-matrix CLI flags probed scripts/validate-plugin.mjs:295
REALITY: binding-decisions pass Pre-submission scope, 1+17 roles, 2-node HITL, GS .bib sole-writer locked docs/specs/accept-paper-swarm-spec.md:26
REALITY: numbers pass 1+17=18 skills [measured: docs/specs/accept-paper-swarm-spec.md:298], <5ms hook skip [measured: plugin/hooks/lib-swarm-scope.mjs:6], 55 state cells [measured: .gstack/state-matrix-arch.jsonl:1] docs/specs/accept-paper-swarm-spec.md:298
REALITY: deferred-asks pass Post-submission reviewer rebuttal & latexdiff explicitly deferred to v2.0.0 docs/specs/accept-paper-swarm-spec.md:28
REALITY: pr-count pass Single cohesive v1.0.0 wave partitioned into 4 zero-overlap developer shards .gstack/swarm-ownership.json:1
```

### 0.3 两次设计比选（Two Shapes Before One）与八大红旗筛查

- **候选形态 A（浅模块 / 提示词自律型）**：不设统一领域 CLI，由各 `SKILL.md` 用自然语言叮嘱大模型遵守 Google Scholar `.bib` 格式、核对 CSV 数字、解析 `.log`；多个 `lit-researcher` 分片直接对同一个 `references.bib` 并发调用 `edit_file`；保留 `ownership.json` 作为唯一写守卫。
  - *缺陷*：并发 `lit-researcher-1..k` 直接 `edit_file` 同一 `references.bib` 必发写覆盖竞争；大模型目测核对浮点数和 `10-gram` 原句极易漏检；一旦 `ownership.json` 未初始化或被误配，零信任边界失效。
- **候选形态 B（深模块内核 + 确定性引擎型 — 选定方案）**：
  1. **深模块 1（`paper-tools-cli.mjs`）**：将工作区初始化、BibTeX 语法树清洗与分片卡片原子归并、引文悬空/僵尸双向对账、期刊 `.cls/.sty` 探针、`.log/.blg` 溢出定位、以及实验数值/`10-gram`/匿名性扫描全部收敛在 6 个零依赖确定性子命令与同名 ESM 导出函数之后。
  2. **深模块 2（`lib-swarm-scope.mjs`）**：在 `ownership.json` 之前前置执行**不可绕过的内核级硬不变量（`enforceHardKernelInvariants`）**，用统一谓词锁死 8 个 `*-checker` + `sim-critic*` 禁写产出、非 `-checker` 禁写 `audit/`、`lit-researcher*` 独占 `references.bib`、以及用户 `src/**`/`data/**`/`*.cls/*.sty/*.bst` 全局只读。
  3. **深模块 3（`stop-gate.mjs`）**：精确区分“前序已完成唤醒边界”与“当前回合尾部 `post_message + swarm_wait` 交卷挂起”，彻底堵死绕过门禁漏洞，并对全部 17 个角色施加“状态码 + 物理非空文件 + 角色防冒充”三重校验。

- **八大架构红旗逐项清零（Eight Red Flags Screen）**：
  1. *Shallow module* → 已消除：`paper-tools-cli.mjs` 对外仅暴露 6 个高层子命令，内部封装完整 BibTeX 词法解析、Google Scholar Key 消歧、花括号保护与 `O(N+M)` 滚动哈希查重。
  2. *Information leakage* → 已消除：所有路径归一、角色识别与分片回退集中在 `lib-swarm-scope.mjs`，`pre-tool-write.mjs` 与 `stop-gate.mjs` 统一调用，无重复正则。
  3. *Temporal decomposition* → 已消除：按领域实体（Workspace/State、BibTeX、LaTeX Build、Manuscript Prose）而非流水线先后切分引擎模块。
  4. *Pass-through method* → 已消除：CLI 解析层直接映射至导出的纯业务函数，便于 `node:test` 进程内直测。
  5. *Split / Concurrent ownership* → **关键修复**：多路并行 `lit-researcher-1..k` 各自写独立 `work/04-literature/cards/<slug>.json`（含 `raw_bibtex`），再调用 `paper-tools-cli.mjs bib-canonicalize --cards-dir ... --bib ... --in-place` 经原子 `tmp + rename` 归并生成唯一 `references.bib`，彻底消除多 Worker 并发踩踏同一 `.bib` 文件！
  6. *Two ways to do one task* → 已消除：废弃旧 `planner/producer/verifier` 占位技能与旧 `work/plan|drafts|reviews` 路径，全仓统一至 `work/01-exemplars` ~ `work/09-revisions` + `work/blackboard` + `work/deliverables`。
  7. *Importable internals / Personal-path trap* → **关键跨分片护栏**：`scripts/validate-plugin.mjs:251` 严禁 `plugin/` 内任何文件出现字面量 `C:\Users\<x>`、`/Users/<x>/`、`/home/<x>/`。`paper-tools-cli.mjs` 的双盲路径正则必须用字符类分段拼接构造，全部 18 个 `SKILL.md` 统一用 `<home>/` 或 `<appData>/` 示意。
  8. *Hand-synced list* → 已消除：导出常量 `PAPER_SWARM_ROLES`（17 角色元数据表）作为 `lib-swarm-scope.mjs`、`stop-gate.mjs`、`paper-tools-cli.mjs init-workspace` 与 `validate-plugin.mjs` 的单一真值源。

---

## 1. 仓库与 `plugin/` 完整目录树契约

### 1.1 目标目录结构（`v1.0.0`）

```text
antigravity-accept-paper-swarm/
├── .gitignore                                               # 忽略 node_modules/, .gstack/, .accept-paper-swarm/, work/, *.log
├── package.json                                             # v1.0.0, Node >=20, validate / test / scaffold 脚本
├── README.md                                                # 中英双语使用指南（1+17 角色、投稿前闭环、快速上手）
├── ARCHITECTURE.md                                          # 原生 /swarm 分层协议、多插件共存、零信任钩子与状态机架构
├── install.ps1 / install.sh / uninstall.ps1 / uninstall.sh  # 全局或 -Workspace 级安装卸载脚本
├── docs/
│   ├── specs/
│   │   ├── accept-paper-swarm-spec.md                       # 产品规格说明书（已定稿）
│   │   └── accept-paper-swarm-arch.md                       # 本技术架构说明书
│   └── qa/                                                  # @test-designer / @qa-tester 测试计划与报告目录
├── examples/
│   └── swarm-ownership.example.json                         # 17 角色完整声明式权限表标准示例（零 gstack 角色撞名）
├── scripts/
│   ├── validate-plugin.mjs                                  # 官方规范 + 多 Swarm 共存 + 18 技能完整性校验器
│   └── scaffold.mjs                                         # 动态重命名全部 <slug>-<role> 目录并排除 .gstack/work 的脚手架
├── tests/
│   ├── template-plugin.test.mjs                             # 插件规范、多插件共存、Coordinator 豁免与脚手架回归测试
│   ├── ownership-and-stop-gate.test.mjs                     # 17 角色对称零信任锁 + stop-gate 同回合 swarm_wait 防绕过全矩阵测试
│   ├── paper-tools-cli.test.mjs                             # paper-tools-cli.mjs 六大子命令确定性单元测试
│   └── collaboration-and-state.test.mjs                     # 5 大跨角色会诊场景、hop_ttl<=2、3-Strike 与双节点 HITL 状态流转测试
└── plugin/                                                  # Antigravity 2.0 正式插件载荷（PLUGIN_ROOT）
    ├── plugin.json                                          # v1.0.0 清单（严格官方白名单字段，移除 Rebuttal 表述）
    ├── hooks.json                                           # PreToolUse (write_file|edit_file) + Stop 门禁配置
    ├── mcp_config.example.json                              # 带 accept-paper-swarm- 前缀的可选学术检索 MCP 示例
    ├── assets/
    │   └── logo.svg                                         # 插件图标
    ├── rules/
    │   └── AGENTS.md                                        # 纯 Markdown（禁 YAML frontmatter，<= 2 KB），按需领域触发与礼让规则
    ├── hooks/
    │   ├── lib-swarm-scope.mjs                              # 17 角色枚举、毫秒级短路、对称零信任内核硬锁与 ownership 引擎
    │   ├── pre-tool-write.mjs                               # PreToolUse 钩子入口（透传 toolName 与 Append 标志）
    │   ├── stop-gate.mjs                                    # Stop 门禁入口（修复 swarm_wait 短路漏洞 + 17 角色物理契约 + 防冒充）
    │   ├── swarm-lock-cli.mjs                               # 会话级临时锁与 freeze-session 管理 CLI
    │   └── paper-tools-cli.mjs                              # 零依赖领域确定性 CLI（6 大子命令 + 同名 ESM 导出）
    └── skills/                                              # 共 1 + 17 = 18 个技能目录（废弃并删除 planner/producer/verifier）
        ├── accept-paper-swarm/                              # [总控] Coordinator 编排主技能
        │   ├── SKILL.md
        │   └── references/
        │       ├── brief-templates.md                       # 17 专职角色 + monitor 自包含派单模板（首行含 [swarm:accept-paper-swarm]）
        │       └── collaboration-playbooks.md               # 5 大跨角色协作剧本、QUERY_ONLY vs ARTIFACT_UPDATE、双节点 HITL 规程
        ├── accept-paper-swarm-pdf-reader/SKILL.md           # [组1-生产] 范文转换员（MinerU/Docling/Marker 原语）
        ├── accept-paper-swarm-pdf-checker/SKILL.md          # [组1-检查] 转换检查员（N:1 流式把关 + 视觉抽检）
        ├── accept-paper-swarm-style-builder/SKILL.md        # [组2-生产] 写作标准提炼员（claude-scientific-writer/SurveyForge）
        ├── accept-paper-swarm-style-checker/SKILL.md        # [组2-检查] 写作标准检查员（10-gram 防洗稿 + 检疫黑名单审计）
        ├── accept-paper-swarm-asset-organizer/SKILL.md      # [组3-生产] 研究素材整理员（data-to-paper 反向数据链 + AutoResearchClaw）
        ├── accept-paper-swarm-asset-checker/SKILL.md        # [组3-检查] 素材核对员（逐数反查源码/CSV + 开局 HITL #1 汇总）
        ├── accept-paper-swarm-lit-researcher/SKILL.md       # [组4-生产] 文献调研员（PaperQA2 + rebiber + bibtex-tidy，唯一 .bib 写者）
        ├── accept-paper-swarm-lit-checker/SKILL.md          # [组4-检查] 文献核查员（真伪/原意/bib-audit 三重铁闸）
        ├── accept-paper-swarm-outline-planner/SKILL.md      # [组5-单人] 大纲设计师（PaperOrchestra 双层引文槽位 + 空间容量预算）
        ├── accept-paper-swarm-draft-writer/SKILL.md         # [组6-生产] 初稿撰写员（按章并行执笔 + ScholarCopilot 写中补引）
        ├── accept-paper-swarm-draft-checker/SKILL.md        # [组6-检查] 初稿检查员（S:1 流式白盒核数/核引/反 AI 套话）
        ├── accept-paper-swarm-latex-typesetter/SKILL.md     # [组7-生产] LaTeX 排版员（Pass A/B 模板编译 + Paper2Poster 超载分流）
        ├── accept-paper-swarm-latex-checker/SKILL.md        # [组7-检查] 排版检查员（log-audit + 文本零篡改 + 逐页 PNG 视觉巡检）
        ├── accept-paper-swarm-sim-critic/SKILL.md           # [组8-生产] 模拟审稿员（MARG 跨章核实 + TreeReview + DeepReviewer 锚点）
        ├── accept-paper-swarm-critic-checker/SKILL.md       # [组8-检查] 审稿把关分级员（AgentReview 内部求证 + 三级分流 + HITL #2）
        ├── accept-paper-swarm-paper-reviser/SKILL.md        # [组9-生产] 专职修稿员（AgentLaboratory 无痕增量手术 + 五处首尾同步）
        └── accept-paper-swarm-revision-checker/SKILL.md     # [组9-检查] 修稿检查员（MUST_FIX 100% 闭环 + 数值守恒终验）
```

### 1.2 废弃旧占位目录清理归属与跨模块联动更新清单

| 变更项 | 负责分片 | 精确执行要求 |
| :--- | :--- | :--- |
| **物理删除 3 个旧模板技能目录** | **`be-dev-2`**（唯一执行人） | 删除 `plugin/skills/accept-paper-swarm-planner/`、`plugin/skills/accept-paper-swarm-producer/`、`plugin/skills/accept-paper-swarm-verifier/` 整个目录（通过 `rm -rf` 或 `git rm -rf`）。 |
| **`examples/swarm-ownership.example.json` 升级** | **`be-dev-1`** | 替换旧 `lead-planner/producer/auditor` 为全部 17 个角色（`pdf-reader` .. `revision-checker`）的标准 `allow`/`deny` 配置，确保 `validate-plugin.mjs` 第 7 项零告警。 |
| **`scripts/validate-plugin.mjs` 升级** | **`be-dev-1`** | 1) 保留全部官方规范检查；2) 当 `manifest.name === 'accept-paper-swarm'`（或存在 `references/brief-templates.md`）时，校验不存在悬空旧占位技能引用、校验 `collaboration-playbooks.md` 存在且全部 `SKILL.md` 的 YAML `name` 与目录名 100% 一致、角色后缀长度 `<= 24` 且不命中 `GSTACK_COLLISION_RE`。 |
| **`scripts/scaffold.mjs` 适配升级** | **`be-dev-4`** | 1) 将 `EXCLUDE_TOP` 扩展为 `new Set(['.git', 'node_modules', '.gstack', 'work', '.accept-paper-swarm'])`，防止脚手架把开发期 `.gstack/` 或运行期 `work/` 拷入衍生仓库；<br>2) 在 `replaceInTree` 中额外匹配 `entry.name === '.gitignore'`，使 `.accept-paper-swarm/` 自动替换为 `.<slug>/`；<br>3) 保留动态遍历 `plugin/skills/` 重命名 `${currentSlug}-* -> ${slug}-*` 的通用逻辑，使其天然支持 1+17 个目录。 |
| **`tests/template-plugin.test.mjs` 迁移与扩充** | **`be-dev-4`** | 1) 将原 Test 3/4/6/9/10/11 中的 `producer`/`auditor`/`verifier`/`planner` 迁移至真实 v1.0.0 角色（如 `draft-writer-2`、`draft-checker`、`outline-planner`、`lit-researcher`）；<br>2) 将 Test 7 脚手架断言从硬编码检查 `${targetSlug}-{planner,producer,verifier}` 升级为断言 `${targetSlug}` + 全部 17 个 `${targetSlug}-<role>` 的 `SKILL.md` 均生成且嵌套测试通过；<br>3) 新增 `ownership-and-stop-gate.test.mjs`、`paper-tools-cli.test.mjs`、`collaboration-and-state.test.mjs`。 |

### 1.3 全集群跨平台 CLI 调用路径铁律（供 `be-dev-2` & `be-dev-3` 写入全部 `SKILL.md`）

1. **禁止在终端 `run_command` 中裸引 `$PLUGIN_ROOT`**：Antigravity 宿主仅在触发 `hooks.json` 进程时自动注入 `PLUGIN_ROOT` 环境变量；Coordinator 与各 Worker 在 `run_command` 中调用 CLI 时，必须从自己已读取的 `SKILL.md` 绝对路径向上推导两级目录作为 `<plugin-root>`：
   - 对总控 `.../plugin/skills/accept-paper-swarm/SKILL.md` → `<plugin-root>` 为 `.../plugin`；
   - 对专职角色 `.../plugin/skills/accept-paper-swarm-<role>/SKILL.md` → `<plugin-root>` 同样为 `.../plugin`；
   - 标准调用格式：`node "<plugin-root>/hooks/paper-tools-cli.mjs" <subcommand> --cwd "<project-cwd>" ...`。
2. **禁止在 `plugin/**` 内出现任何个人目录字面量**：所有 `SKILL.md`、参考手册与 `.mjs` 代码内严禁写出真实或示例个人路径（如 `/Users/alice/`、`C:\Users\demo`、`/home/bob/`），统一写 `<appData>/brain/<conversation-id>/` 或 `<workspace>/`，确保 `npm run validate` 100% 零报错通过。

---

## 2. 工作区运行期目录契约与全量 JSON 数据结构（Schemas）

### 2.1 用户项目工作区运行期目录树（`init-workspace` 标准生成）

```text
<project-cwd>/
├── inputs/                                      # [全局只读保护] 用户放置的范文 PDF、期刊模板、原始笔记
├── src/ , data/ , results/                      # [全局只读保护] 用户原始代码、数据集、实验原始日志/CSV/图表
├── .accept-paper-swarm/
│   └── ownership.json                           # [只读保护：仅 init-workspace / Coordinator 写] 17 角色目录主权表
└── work/
    ├── 01-exemplars/
    │   ├── parsed/                              # @pdf-reader-* 独占写: paper-01.md, paper-01.layout.json
    │   └── audit/                               # @pdf-checker 独占写: paper-01-check.md
    ├── 02-style/
    │   ├── output/                              # @style-builder 独占写: writing-standard.md, terminology-glossary.json, quarantine-blacklist.json
    │   └── audit/                               # @style-checker 独占写: style-check.md
    ├── 03-assets/
    │   ├── output/                              # @asset-organizer 独占写: formula-symbol-ledger.md, frozen-metrics.json, figure-table-manifest.json, conflicts-and-gaps.json
    │   └── audit/                               # @asset-checker 独占写: asset-check.md
    ├── 04-literature/
    │   ├── cards/                               # @lit-researcher-* 独占写: <citeKey>.json
    │   ├── references.bib                       # @lit-researcher-* 全局唯一合法写者（由 bib-canonicalize 原子归并）
    │   └── audit/                               # @lit-checker 独占写: lit-check.md
    ├── 05-outline/
    │   └── output/                              # @outline-planner 独占写: outline-blueprint.md, section-task-cards.json, global-macros.tex, claim-evidence-map.json
    ├── 06-drafts/
    │   ├── sections/                            # @draft-writer-* 独占写: sec-01-intro.tex .. sec-XX-<slug>.tex
    │   └── audit/                               # @draft-checker 独占写: sec-XX-check.md, full-draft-coherence-check.md
    ├── 07-latex/
    │   ├── venue-profile.json                   # template-probe / @latex-typesetter 输出
    │   ├── pass-a/
    │   │   ├── build/                           # @latex-typesetter 独占写（初稿编译工程与 paper.pdf）
    │   │   └── audit/                           # @latex-checker 独占写: latex-check.md
    │   └── pass-b/
    │       ├── build/                           # @latex-typesetter 独占写（修稿后终版编译工程与 paper.pdf）
    │       └── audit/                           # @latex-checker 独占写: latex-check.md
    ├── 08-reviews/
    │   ├── critics/                             # @sim-critic-* 独占写: critic-1.json .. critic-3.json
    │   └── audit/                               # @critic-checker 独占写: triage-report.md, actionable-tickets.json, filtered-unrealistic.json
    ├── 09-revisions/
    │   ├── sections/                            # @paper-reviser-* 独占写: sec-XX-<slug>.tex
    │   ├── trace/                               # @paper-reviser-* 独占写: revision-trace-X.json
    │   └── audit/                               # @revision-checker 独占写: revision-check.md
    ├── blackboard/
    │   ├── state.json                           # 全局阶段与制品版本账本（Coordinator + 各 *-checker / outline-planner 签证更新）
    │   ├── author-decisions.json                # @coordinator 独占写：HITL #1 / #2 及中途插话确认结果
    │   ├── assumption-ledger.json               # @asset-checker / @coordinator 写：非阻断默认占位项（基金号/邮箱等）
    │   ├── hitl-wave1-questions.json            # @asset-checker 写：开局集中必问问题包
    │   ├── hitl-wave3-questions.json            # @critic-checker 写：审后按需 AUTHOR_DECISION 问题包
    │   ├── progress-ledger.jsonl                # @critic-checker / @revision-checker / @coordinator 追加：收敛与停滞计数
    │   └── tickets/                             # 各角色写自身前缀工单: <role>-<slug>.json（如 draft-writer-1-cite-01.json）
    └── deliverables/                            # @latex-typesetter (Pass B) + @coordinator 输出可投稿净室包
        ├── paper.pdf                            # 零报错终版 PDF（宿主机具备 TeX 编译器时）
        ├── latex-source/                        # 洁净源码目录（main.tex, sections/, figures/, references.bib, paper.bbl）
        ├── quality-verification-summary.md      # 全链路核验总表
        └── author-final-checklist.md            # 作者投稿前终核清单（对齐 assumption-ledger.json）
```

### 2.2 核心 JSON 数据结构契约（All Runtime JSON Schemas）

#### (1) 共享黑板状态 `work/blackboard/state.json`
```json
{
  "schema_version": "1.0.0",
  "plugin": "accept-paper-swarm",
  "title": "Paper Title or Working Topic",
  "phase": "STAGE_1_PREP",
  "compile_mode": "pending_probe",
  "artifact_versions": {
    "exemplars": "0.0",
    "style": "0.0",
    "assets": "0.0",
    "literature": "0.0",
    "outline": "0.0",
    "drafts": "0.0",
    "latex_pass_a": "0.0",
    "reviews": "0.0",
    "revisions": "0.0",
    "latex_pass_b": "0.0"
  },
  "exemplars_passed": [],
  "exemplars_unreadable": [],
  "hitl_gates": {
    "wave1_triggered": false,
    "wave1_completed": false,
    "wave3_required": false,
    "wave3_completed": false
  },
  "strike_counters": {},
  "updated_at": "2026-11-30T00:00:00.000Z"
}
```
- `phase` 枚举：`"STAGE_1_PREP" | "STAGE_2_OUTLINE" | "STAGE_2_DRAFTING" | "STAGE_2_LATEX_PASS_A" | "STAGE_3_CRITIC" | "STAGE_3_REVISION" | "STAGE_3_LATEX_PASS_B" | "COMPLETED"`。
- `compile_mode` 枚举：`"pending_probe" | "full_tex_binary" | "source_only_no_tex_binary"`。

#### (2) 跨组协作工单 `work/blackboard/tickets/<role>-<id>.json`（支撑 5 大协作场景与 `hop_ttl <= 2`）
```json
{
  "ticket_id": "draft-writer-2-cite-01",
  "created_at": "2026-11-30T00:10:00.000Z",
  "requester": "draft-writer-2",
  "target_role": "lit-researcher",
  "scenario": "MISSING_CITATION",
  "mode": "ARTIFACT_UPDATE",
  "hop_ttl": 2,
  "hops_used": 1,
  "status": "OPEN",
  "context": {
    "section_file": "work/06-drafts/sections/sec-03-method.tex",
    "placeholder_token": "PENDING_CITE_SPECTRAL_NORM",
    "question_or_need": "Need the canonical peer-reviewed paper introducing spectral normalization for GANs to ground Lipschitz bound in Eq. (4)."
  },
  "resolution": {
    "resolved_by": "lit-checker",
    "artifact_version": "1.1",
    "cite_keys": ["miyato2018spectral"],
    "evidence_anchor": "work/04-literature/cards/miyato2018spectral.json",
    "summary": "Verified ICLR 2018 paper by Miyato et al.; added to references.bib (v1.1) and audited."
  }
}
```
- `scenario` 枚举：`"MISSING_CITATION" | "CODE_DATA_VERIFY" | "LATEX_OVERFLOW" | "CRITIC_FACT_DISPUTE" | "AUTHOR_ESCALATION"`。
- `mode` 枚举：`"QUERY_ONLY"`（只读查证，1 跳直回，不改冻结文件） | `"ARTIFACT_UPDATE"`（须经目标组 `*-checker` 签证升版 `v1.k -> v1.(k+1)` 后方可回调）。
- `hop_ttl` 硬约束：初始固定为 `2`，每次跨组转发 `hops_used += 1`；当 `hops_used > hop_ttl` 仍未闭环时，强制发 `@coordinator [escalate]`，严禁第 3 跳连环转包。

#### (3) 范文版式索引 `work/01-exemplars/parsed/paper-XX.layout.json`
```json
{
  "exemplar_id": "paper-01",
  "source_pdf": "inputs/exemplars/paper-01.pdf",
  "page_count": 10,
  "sections": [
    { "heading": "1 Introduction", "level": 1, "start_page": 1, "word_count": 920 }
  ],
  "visual_anchors": [
    { "kind": "table", "label": "Table 2", "page": 6, "span_columns": "double", "note": "booktabs multi-dataset comparison with mean±std" },
    { "kind": "algorithm", "label": "Algorithm 1", "page": 4, "span_columns": "single", "note": "algorithm2e compact block" }
  ]
}
```

#### (4) 领域术语表与范文检疫黑名单 `work/02-style/output/{terminology-glossary.json, quarantine-blacklist.json}`
```json
// terminology-glossary.json
{
  "domain": "Graph Neural Networks",
  "preferred_terms": [
    { "canonical": "message-passing layer", "avoid_variants": ["MP layer", "graph conv step"], "notes": "Spell out on first use" }
  ],
  "phrase_skeletons": [
    { "move": "intro_gap_statement", "pattern": "Despite achieving strong performance on [TASK], existing [CATEGORY] approaches remain bottlenecked by [LIMITATION] when scaling to [REGIME]." }
  ]
}
```
```json
// quarantine-blacklist.json
{
  "forbidden_terms": [
    { "term": "HyperGraphFormer-XL", "source_exemplar": "paper-01", "reason": "Exemplar-private model name" },
    { "term": "BioMol-27K", "source_exemplar": "paper-02", "reason": "Exemplar-private dataset not used in user's code" }
  ],
  "forbidden_assumptions": [
    "Assumes homophilic edge distribution > 0.85 (specific to paper-01 Theorem 2, absent in user's method)"
  ],
  "allowed_standard_phrases": [
    "cross-entropy loss function",
    "stochastic gradient descent with momentum"
  ]
}
```

#### (5) 实验准确数值冻结账本 `work/03-assets/output/frozen-metrics.json`、`figure-table-manifest.json`、`conflicts-and-gaps.json`
```json
// frozen-metrics.json
{
  "version": "1.0",
  "metrics": [
    {
      "metric_id": "main_cora_acc_ours",
      "dataset": "Cora",
      "method": "Ours",
      "metric_name": "Accuracy",
      "value": 88.42,
      "std": 0.31,
      "unit": "%",
      "allowed_strings": ["88.42", "88.4", "88.42 \\pm 0.31", "88.42±0.31"],
      "source_anchor": "results/main_table.csv:row=6,col=Cora_mean"
    },
    {
      "metric_id": "delta_cora_vs_sota_pp",
      "dataset": "Cora",
      "method": "Ours vs. BaselineA",
      "metric_name": "Absolute Gain",
      "value": 2.15,
      "unit": "pp",
      "allowed_strings": ["2.15", "+2.15"],
      "source_anchor": "derived(main_cora_acc_ours=88.42 - baselineA=86.27)"
    }
  ],
  "hyperparameters": [
    { "name": "learning_rate", "symbol": "\\eta", "value_string": "0.001", "alt_strings": ["1e-3", "10^{-3}"], "source_anchor": "src/train.py:48" }
  ]
}
```
```json
// figure-table-manifest.json
{
  "figures": [
    { "fig_id": "fig-arch", "path": "results/figures/overview.pdf", "recommended_span": "double", "verified_exists": true }
  ],
  "tables": [
    { "tab_id": "tab-main", "source_csv": "results/main_table.csv", "recommended_span": "double", "row_count": 9, "col_count": 8 }
  ]
}
```
```json
// conflicts-and-gaps.json
{
  "blocking_conflicts": [
    {
      "conflict_id": "CFG-01",
      "severity": "BLOCKING_HITL",
      "code_anchor": "src/loss.py:87 (uses cosine temperature tau=0.07)",
      "note_anchor": "inputs/notes/method.md:22 (claims tau=0.5)",
      "recommended_option": "(Recommended) Follow src/loss.py:87 (tau=0.07) which produced results/main_table.csv"
    }
  ],
  "missing_template": false,
  "non_blocking_assumptions": ["Grant number not provided; marked with \\authorcheck{TBD: Grant ID}"]
}
```

#### (6) 单篇真实文献证据卡片 `work/04-literature/cards/<citeKey>.json`
```json
{
  "cite_key": "vaswani2017attention",
  "verified_status": "VERIFIED_PUBLISHED",
  "evidence_depth": "full_text",
  "arxiv_only_confirmed": false,
  "metadata": {
    "entry_type": "inproceedings",
    "title": "Attention Is All You Need",
    "authors": ["Vaswani, Ashish", "Shazeer, Noam", "Parmar, Niki", "Uszkoreit, Jakob", "Jones, Llion", "Gomez, Aidan N.", "Kaiser, Lukasz", "Polosukhin, Illia"],
    "year": 2017,
    "venue": "Advances in Neural Information Processing Systems (NeurIPS)",
    "pages": "5998--6008",
    "doi": "",
    "url": "https://papers.nips.cc/paper/2017/hash/3f5ee243547dee91fbd053c1c4a845aa-Abstract.html",
    "original_arxiv_id": "1706.03762"
  },
  "raw_bibtex": "@inproceedings{vaswani2017attention,\n  title={Attention Is All You Need},\n  author={Vaswani, Ashish and Shazeer, Noam and Parmar, Niki and Uszkoreit, Jakob and Jones, Llion and Gomez, Aidan N and Kaiser, {\\L}ukasz and Polosukhin, Illia},\n  booktitle={Advances in Neural Information Processing Systems},\n  pages={5998--6008},\n  year={2017}\n}",
  "core_finding": "Replaces recurrence entirely with scaled dot-product multi-head self-attention for sequence transduction.",
  "scope_and_limitations": "Quadratic O(L^2) memory/compute complexity with respect to sequence length L.",
  "evidence_quotes": [
    { "location": "Section 3.2.1, Eq. (1) & Table 1", "summary": "Defines Attention(Q,K,V)=softmax(QK^T/sqrt(d_k))V and complexity per layer O(n^2 d)." }
  ]
}
```
- `evidence_depth` 强约束：`"full_text"` 允许支撑方法细节、公式与定量对比；`"abstract_and_verified_metadata_only"` 仅允许支撑相关工作宏观定性归类，严禁用于细粒度公式/超参评述。

#### (7) 大纲章节任务卡 `work/05-outline/output/{section-task-cards.json, claim-evidence-map.json}`
```json
// section-task-cards.json
{
  "storyline_thesis": "One-sentence falsifiable core contribution statement.",
  "total_page_budget": 9.0,
  "sections": [
    {
      "shard_index": 1,
      "section_id": "sec-01-intro",
      "output_file": "work/06-drafts/sections/sec-01-intro.tex",
      "title": "Introduction",
      "word_budget": 950,
      "page_budget": 1.5,
      "required_metric_ids": ["main_cora_acc_ours", "delta_cora_vs_sota_pp"],
      "macro_citation_keys": ["vaswani2017attention"],
      "micro_citation_keys": [],
      "pending_cite_requests": [],
      "figures_tables": ["fig-arch"],
      "paragraph_plan": [
        "P1: Context & importance (Swales Move 1)",
        "P2: Concrete bottleneck of prior methods (Swales Move 2)",
        "P3: Key insight & architectural overview referencing Fig. 1 (Swales Move 3a)",
        "P4: Empirical highlights & 3 falsifiable contribution bullets woven in prose"
      ]
    }
  ]
}
```

#### (8) 期刊/会议模板画像 `work/07-latex/venue-profile.json`
```json
{
  "venue_id": "neurips",
  "detected_from": "inputs/template/neurips_2025.sty",
  "compile_mode": "full_tex_binary",
  "available_binaries": { "pdflatex": true, "xelatex": true, "bibtex": true, "biber": true, "latexmk": true, "pdftoppm": true },
  "recommended_engine": "pdflatex",
  "bib_backend": "bibtex",
  "layout_columns": "single",
  "cite_command_style": "natbib_citep_citet",
  "max_main_pages": 9,
  "double_blind": true,
  "preloaded_packages": ["natbib", "geometry", "environ"],
  "banned_packages": ["fullpage", "savetrees", "times", "pslatex"],
  "min_table_font_cmd": "\\footnotesize"
}
```

#### (9) 模拟审稿与客观分级 `work/08-reviews/critics/critic-X.json`、`work/08-reviews/audit/{actionable-tickets.json, filtered-unrealistic.json}`
```json
// critics/critic-1.json
{
  "critic_id": "sim-critic-1",
  "dimension": "methodology_and_math_rigor",
  "checked_appendix": true,
  "issues": [
    {
      "issue_id": "C1-01",
      "severity_raw": "major",
      "location_anchor": "Section 3.2, Eq. (5), lines 142-148",
      "verbatim_quote": "We normalize the adjacency matrix via D^{-1/2} A D^{-1/2}...",
      "critique": "Eq. (5) omits self-loops (A + I) whereas Section 3.1 text states self-loops are added; clarify whether I is included.",
      "falsifiable_evidence": "Mismatch between Section 3.1 paragraph 2 and Eq. (5) notation."
    }
  ]
}
```
```json
// audit/actionable-tickets.json
{
  "round": 1,
  "must_fix": [
    {
      "ticket_id": "REV-01",
      "source_issues": ["C1-01"],
      "tier": "MUST_FIX",
      "target_reviser_shard": "paper-reviser-2",
      "target_files": ["work/09-revisions/sections/sec-03-method.tex"],
      "sync_spine_required": false,
      "verified_fact": "Checked with @asset-organizer: src/model.py:63 uses tilde{A} = A + I_N.",
      "required_action": "Update Eq. (5) and symbol definition in Section 3.2 to explicitly write \\tilde{A} = A + I_N and \\tilde{D}."
    }
  ],
  "optional": [],
  "author_decision": []
}
```

#### (10) 修稿溯源账本 `work/09-revisions/trace/revision-trace-X.json` 与双节点 HITL 问题包 `hitl-wave{1,3}-questions.json`
```json
// trace/revision-trace-1.json
{
  "reviser_shard": "paper-reviser-1",
  "owned_sections": ["sec-00-abstract.tex", "sec-01-intro.tex", "sec-05-conclusion.tex"],
  "resolved_tickets": [
    {
      "ticket_id": "REV-03",
      "tier": "MUST_FIX",
      "files_modified": ["work/09-revisions/sections/sec-00-abstract.tex", "work/09-revisions/sections/sec-01-intro.tex", "work/09-revisions/sections/sec-05-conclusion.tex"],
      "before_summary": "Claimed universal real-time scalability on billion-edge graphs.",
      "after_summary": "Scoped claim seamlessly to medium-to-large graphs up to 10M edges matching evaluated benchmarks.",
      "patch_cliche_free": true
    }
  ]
}
```
```json
// hitl-wave1-questions.json (compatible with Antigravity ask_question schema)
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

---

## 3. 零外部依赖确定性 CLI 引擎契约（`plugin/hooks/paper-tools-cli.mjs`）

### 3.1 公共工程准则与导出签名
- **运行时依赖**：100% 仅使用 Node.js `>= 20` 内置模块（`node:fs`、`node:path`、`node:crypto`、`node:child_process`、`node:os`），**严禁引入任何 `node_modules` 第三方包**。
- **双模接口**：既支持命令行 `node "<plugin-root>/hooks/paper-tools-cli.mjs" <subcommand> [flags]`（默认向 `stdout` 输出结构化 JSON，支持 `--pretty`），又导出 6 个纯异步/同步 ESM 函数供 `tests/paper-tools-cli.test.mjs` 直接单测：
  ```js
  export function initWorkspace({ cwd, force = false })
  export function bibCanonicalize({ bibPath, cardsDir, outPath, inPlace = false })
  export function bibAudit({ bibPath, cardsDir, texDir, strictArxiv = false })
  export function templateProbe({ cwd, templateDir, outPath })
  export function logAudit({ logPath, blgPath, maxOverfullPt = 3.0 })
  export function manuscriptLint({ texPaths, frozenMetricsPath, quarantinePath, exemplarsDir, doubleBlind = false, authorTerms = [] })
  ```
- **退出码契约**：`0` = 执行成功且零阻断违规；`1` = 审计/静态检查发现阻断性违规（`ok: false`，详细定位在 JSON `errors[]` 中）；`2` = CLI 参数缺失或输入路径越界/不存在。
- **原子写入与路径安全**：所有文件落盘统一通过 `atomicWriteFile(targetPath, content)`（写入同目录 `.tmp.<pid>.<rand>` 后 `fs.renameSync`，Windows 占用回退 `copyFileSync + unlinkSync`）；所有输入路径经 `resolveInsideWorkspace` 拦截路径穿越与 NTFS ADS 冒号流。

### 3.2 六大子命令详细算法契约

#### 子命令 1：`init-workspace`
- **命令行**：`node "<plugin-root>/hooks/paper-tools-cli.mjs" init-workspace [--cwd <dir>] [--title "<title>"] [--force]`
- **行为**：
  1. 幂等创建第 `2.1` 节定义的全部 `work/01-exemplars/{parsed,audit}` ~ `work/09-revisions/{sections,trace,audit}`、`work/blackboard/tickets`、`work/deliverables/latex-source` 及 `.accept-paper-swarm/` 目录；
  2. 生成 `.accept-paper-swarm/ownership.json`（覆盖全部 17 个专职角色的 `allow` 与 `deny` 规则，与 `examples/swarm-ownership.example.json` 同源生成；已存在且未传 `--force` 时保留原文件）；
  3. 初始化 `work/blackboard/state.json`、`author-decisions.json`、`assumption-ledger.json`（幂等不覆盖已有进度，除非 `--force`）。
- **返回 JSON**：`{ ok: true, cwd, createdDirs: string[], ownershipPath: string, statePath: string }`。

#### 子命令 2：`bib-canonicalize`
- **命令行**：`node "<plugin-root>/hooks/paper-tools-cli.mjs" bib-canonicalize --bib <work/04-literature/references.bib> [--cards-dir <work/04-literature/cards>] [--out <path> | --in-place]`
- **核心确定性算法（融合 `rebiber` + `bibtex-tidy` + Google Scholar 标准）**：
  1. **手写零依赖 BibTeX 解析器**：支持 `@article`、`@inproceedings`、`@book`、`@incollection`、`@phdthesis`、`@techreport`、`@misc`，正确处理嵌套花括号 `{...}`、双引号 `"..."` 及跨行字符串拼接。
  2. **分片观点卡无锁归并（`--cards-dir`）**：按文件名字母序扫描 `cards/*.json`；若卡片含 `raw_bibtex` 或 `metadata` 结构化字段则合入条目池；若卡片声明了正式同行评审刊物（如 `metadata.entry_type === "inproceedings"` 且含 `original_arxiv_id`），自动执行 **`rebiber` 式正式版升格**（将残缺 `@misc` / `arXiv preprint` 替换为正式会议/期刊 `@inproceedings` / `@article`）。
  3. **Google Scholar 标准 Citation Key 生成（`firstauthorYEARfirstword`）**：
     - 提取第一作者姓氏：兼容 `"Last, First and ..."` 与 `"First Middle Last and ..."` 两种写法，剥离 LaTeX 重音宏（如 `{\"o} -> o`, `{\L} -> l`）与连字符，转小写字母数字；
     - 提取 4 位年份 `YYYY`（缺失记 `nd`）；
     - 提取标题首个实义词：剥离花括号与标点后转小写，跳过英文虚词前缀集合 `{a, an, the, on, in, of, for, to, towards, toward, via, with, from, by, at, into, beyond, under, over}`（例如 `"On the Convergence of Adam"` + `Reddi 2018` → `reddi2018convergence`）；
     - 碰撞确定性消歧：去重后若两篇不同论文仍同 Key，按标题字典序稳定追加后缀 `a`, `b`, `c`（首篇保留无后缀或按序标定，并在 `--in-place` 且指定 `--cards-dir` 时自动将最终 `cite_key` 回写同步至对应卡片 JSON）。
  4. **专有名词与缩写自动双花括号大小写保护（`bibtex-tidy` 精华）**：
     - 对 `title` 字段中尚未被花括号 `{...}` 或数学环境 `$...$` 包裹的词元，凡满足：① 含 `>=2` 个大写字母或数字+大写组合（如 `BERT`, `GPT-4`, `LLaMA`, `LoRA`, `NeRF`, `3D`, `2D`, `ViT`, `ResNet`, `GNN`, `LLM`, `RLHF`, `DPO`, `IoU`, `mAP`, `CUDA`, `API`, `SQL`），或 ② 命中内置科学专名表（`Bayesian`, `Gaussian`, `Markov`, `Monte Carlo`, `Laplacian`, `Fourier`, `Euclidean`, `Riemannian`, `Boltzmann`, `Transformer`, `ImageNet`, `CIFAR-10`, `CIFAR-100`），自动包裹为 `{BERT}`、`{3D}`、`{Monte Carlo}`，严禁产生多层冗余 `{{{BERT}}}`。
  5. **特殊字符转义与确定性去重**：
     - 对 `title`、`booktitle`、`journal`、`publisher` 中非数学模式且未转义的 `&`、`%`、`_` 自动转义为 `\&`、`\%`、`\_`（跳过 `url`、`doi` 字段）；
     - 按归一化 DOI（优先）或「归一化纯字母数字标题 + 年份」去重，同篇同时存在 `arXiv` 与正式会议版时无条件保留正式版。
- **返回 JSON**：`{ ok: true, entryCount, deduplicatedCount, upgradedFromArxivCount, protectedTokensCount, keyMap: Record<string,string>, outputPath }`。

#### 子命令 3：`bib-audit`
- **命令行**：`node "<plugin-root>/hooks/paper-tools-cli.mjs" bib-audit --bib <work/04-literature/references.bib> [--cards-dir <work/04-literature/cards>] [--tex-dir <dir-or-file>] [--strict-arxiv]`
- **核心核查逻辑（融合 `claude-scientific-writer` + `bibtex-verifier`）**：
  1. **语法与必填字段审计**：检查花括号配平、重复 Key，以及必填字段完备性（`@article` 必含 `author, title, journal, year`；`@inproceedings` 必含 `author, title, booktitle, year`）。
  2. **Google Scholar 格式与花括号保护复核**：校验所有 Key 符合 `/^[a-z][a-z0-9]*(\d{4}|nd)[a-z0-9]+$/`，检查标题中是否残留未加 `{}` 保护的全大写缩写词。
  3. **`arXiv preprint` 僵尸预警**：检测 `journal` / `howpublished` / `note` 含 `arXiv` 的条目，若对应卡片未显式标记 `arxiv_only_confirmed: true`，列入 `arxivPreprints[]`（传 `--strict-arxiv` 时升级为 `errors[]` 阻断）。
  4. **卡片一对一证据完备度核对**（指定 `--cards-dir` 时）：校验每条 `.bib` 记录均存在同名/同 `cite_key` 的 `cards/*.json`，且 `verified_status` 非空、`evidence_quotes.length >= 1`。
  5. **正文 `\cite` 双向悬空与僵尸核对**（指定 `--tex-dir` 时）：
     - 先剥离 `.tex` 行内注释（`(?<!\\)%.*$`），提取全部 `\cite`、`\citet`、`\citep`、`\citealp`、`\citeauthor`、`\citeyear`、`\nocite`（兼容 `\citep[see][p.~4]{k1, k2}` 多参数多 Key 语法）以及残留占位符 `PENDING_CITE\w*` / `\[CITE_NEEDED[^\]]*\]`；
     - **`missingCitations[]`（悬空未定义引用 — 硬阻断 Error）**：`.tex` 中引用但 `references.bib` 中不存在的 Key；
     - **`unresolvedPlaceholders[]`（未填补引槽位 — 硬阻断 Error）**：正文中残留的 `PENDING_CITE` 或 `[CITE_NEEDED]`；
     - **`uncitedEntries[]`（未引用僵尸条目 — 终稿模式 Error / 阶段模式 Warning）**：存在于 `references.bib` 但全稿零引用的条目（支持 `--forbid-uncited` 在 Pass A/B 排版与终稿审计中设为硬阻断 Error）。
- **返回 JSON**：`{ ok: boolean, entryCount, citedCount, missingCitations, uncitedEntries, unresolvedPlaceholders, incompleteEntries, arxivPreprints, formatViolations, missingCards, errors, warnings }`。

#### 子命令 4：`template-probe`
- **命令行**：`node "<plugin-root>/hooks/paper-tools-cli.mjs" template-probe --cwd <dir> [--template-dir <dir>] [--out <work/07-latex/venue-profile.json>]`
- **行为**：
  1. 扫描 `--template-dir`（默认探测 `inputs/template` 及工作区顶层 `.cls/.sty/.bst/.tex`）识别模板家族特征：
     - `neurips_*.sty` → `single` 栏、`natbib` (`\citep`/`\citet`)、正文 `9` 页上限、检测 `[final]`/`[preprint]` 缺失即 `double_blind: true`；
     - `icml*.sty` → `double` 栏、`natbib`、正文 `8` 页上限、`[accepted]` 缺失即 `double_blind: true`；
     - `iclr*_conference.sty` → `single` 栏、`natbib`、`9`~`10` 页、`\iclrfinalcopy` 缺失即 `double_blind: true`；
     - `acl.sty` / `emnlp*.sty` / `naacl*.sty` → `double` 栏、`natbib`、`8` 页、`[review]` 含 `double_blind: true`；
     - `cvpr.sty` / `iccv.sty` / `eccv.sty` → `double` 栏、`8` 页（或 `14` 页 LNCS）、`[review]` 含 `double_blind: true`；
     - `IEEEtran.cls` → `double` 栏、标准 `\cite{}`（禁误用未加载的 `\citep`！）、禁用 `natbib` 冲突宏；
     - `acmart.cls` → 识别 `sigconf`/`manuscript`、`natbib` 预载、`anonymous` 选项检测；
     - 若未提供任何 `.cls/.sty`，标记 `template_missing: true` 并生成通用 `article` 兜底配置供 `asset-checker` 纳入开局 HITL #1。
  2. 探测宿主机可用命令（通过 `spawnSync(process.platform === 'win32' ? 'where.exe' : 'which', [bin])`）：检测 `pdflatex`, `xelatex`, `lualatex`, `latexmk`, `bibtex`, `biber`, `tectonic`, `pdftoppm`, `magick`；若无任何 TeX 引擎，自动设置 `compile_mode: "source_only_no_tex_binary"`（零崩溃降级）。
  3. 扫描模板已预加载的 `\RequirePackage` / `\usepackage` 列表写入 `preloaded_packages[]`，并写入 `banned_packages`（`fullpage`, `savetrees`, `times`, `vspace_negative_hack`）。
  4. 原子写入 `work/07-latex/venue-profile.json` 并同步刷新 `work/blackboard/state.json` 中的 `compile_mode`。

#### 子命令 5：`log-audit`
- **命令行**：`node "<plugin-root>/hooks/paper-tools-cli.mjs" log-audit --log <paper.log> [--blg <paper.blg>] [--max-overfull-pt 3.0] [--max-pages <int>]`
- **行为**：
  1. 解析 `.log`：
     - 拦截所有以 `! ` 开头的编译错误（`! LaTeX Error`, `! Undefined control sequence`, `! Missing $ inserted`, `! Emergency stop`, `! Package .* Error`），向后关联最近 `l.<num>` 行号；
     - 拦截未解析引用与标签：`LaTeX Warning: Citation \`...' .* undefined`、`LaTeX Warning: Reference \`...' .* undefined`、`There were undefined references`、`There were multiply-defined labels`（对应 PDF 中的 `[?]` 与 `??`）；
     - 拦截缺图/缺字体警告：`File \`...' not found`；
     - 解析全部 `Overfull \hbox (<X>pt too wide) in paragraph at lines <A>--<B>`，凡 `X > maxOverfullPt`（默认 `3.0` pt）均计入阻断错误 `overfullHboxes[]`；同时提取 `Overfull \vbox`；
     - 提取总页数 `Output written on .* \((\d+) pages?`；若传入 `--max-pages` 且超出（当未拆分附录 PDF 时对照正文截止页或总页数），生成 `pageBudgetExceeded` 告警/错误。
  2. 解析 `.blg`（若存在）：拦截 `I didn't find a database entry for`、`Repeated entry`、`syntax error`、`error message`（计数 `> 0`）及关键空字段 `Warning--empty journal/booktitle/year`。
- **退出码**：存在任意 `latexErrors`、`undefinedCitations`、`undefinedReferences`、`missingFiles`、`overfullHboxes (> threshold)` 或 `blgErrors` 时返回退出码 `1`（`ok: false`）。

#### 子命令 6：`manuscript-lint`
- **命令行**：`node "<plugin-root>/hooks/paper-tools-cli.mjs" manuscript-lint --tex <file-or-dir> [--metrics <frozen-metrics.json>] [--quarantine <quarantine-blacklist.json>] [--exemplars-dir <work/01-exemplars/parsed>] [--double-blind] [--author-terms "Alice Smith,MIT"]`
- **四合一确定性防幻觉与文风审计引擎（`< 100ms`）**：
  1. **实验数值漂移与单位混算核查（`numericDrift[]`）**：
     - 从 `frozen-metrics.json` 构建合法数值白名单集合（含 `value`、`std`、`allowed_strings[]` 及自动推导的 1~2 位小数四舍五入字符串，以及 `hyperparameters[].value_string/alt_strings`）；
     - 剥离 `.tex` 注释、`\cite{...}`、`\ref{...}`、`\eqref{...}`、`\label{...}`、`\includegraphics[width=0.95\textwidth]{...}` 等排版几何参数（如 `0.48\textwidth`, `3pt`, `2mm`, `0.9\linewidth`）及章节编号后，扫描正文与 `tabular` 单元格中的实验带小数点指标值（`\b\d+\.\d+\b`）与百分比/提升值；
     - 凡未在 `frozen-metrics.json` 登记的可疑实验小数计入 `numericDrift[]`；凡 `unit === "pp"` 的绝对差值在同句中被紧跟写作 `%` / `\%` 而非 `pp` / `percentage points`，计入 `unitMismatch` 错误！
  2. **AI 套话黑名单、散文纯度与返修补丁腔扫描（`aiSlop[]`）**：
     - 阻断级 AI 套话词典（不区分大小写）：`delve into`, `delves into`, `delving into`, `testament to`, `a tapestry of`, `rich tapestry`, `pivotal role`, `underscores the importance`, `in the realm of`, `comprehensive landscape`, `intricate interplay`, `meticulously crafted`, `groundbreaking`, `paradigm-shifting`；以及高频口头禅 `it is worth noting that` / `notably,` 单文件出现 `>= 3` 次；
     - **返修补丁腔硬拦截（`revisionPatchPhrases[]`）**：投稿前初版/修稿严禁残留面向审稿人的对话痕迹（`as pointed out by the reviewer`, `in response to the reviewer`, `we have added a paragraph`, `to address the concern of`）；
     - 非散文列表堆砌检查：非引言章节单节出现 `>= 3` 个 `\begin{itemize}`/`\begin{enumerate}` 环境时发出散文连贯性告警。
  3. **范文检疫黑名单词汇 + `O(N+M)` 滚动哈希 `>= 10-gram` 防洗稿查重（`quarantineHits[]`, `ngramOverlaps[]`）**：
     - 精确扫描 `quarantine-blacklist.json` 中的 `forbidden_terms[]`（词边界匹配），命中即阻断；
     - **`>= 10-gram` 原句雷同检测**：将 `work/01-exemplars/parsed/*.md`（自动裁掉末尾 `References / Bibliography` 节与块级公式 `$$...$$`）归一化为小写英文词序列，用滑动窗口构建 `10-gram` 哈希索引表（排除 `allowed_standard_phrases[]`）；再将待检 `.tex` 剥离 LaTeX 命令外壳后滑动匹配连续 `>= 10` 个英文词（中文场景同步支持连续 `>= 18` 个汉字子串）完全一致的片段，精确报告 `.tex` 行号、匹配原句与来源范文文件名！
  4. **双盲匿名泄密扫描（`anonymityLeaks[]`，当 `--double-blind` 启用时）**：
     - **连同 `.tex` 注释行一起扫描**（防止 arXiv / OpenReview 打包 `.tex` 源码时通过 `%` 注释泄密！）；
     - 检测本地个人路径（正则通过字符类拼接动态构造：`new RegExp('(?:[A-Za-z]:\\\\{1,2}' + 'Users\\\\{1,2}[^\\\\"\\s{}]+|/' + 'Users/[^/"\\s{}]+/|/' + 'home/[^/"\\s{}]+/)', 'g')`，**确保 `paper-tools-cli.mjs` 自身 100% 通过 `validate-plugin.mjs` 检查**）；
     - 检测非匿名代码仓库链接（匹配 `github\.com/(?!anonymous)`、`gitlab\.com/`、`huggingface\.co/` 等非 `anonymous.4open.science` 实名链接）；
     - 检测未匿名化的 `\thanks{...Grant...}`、非匿名 `\author{...}`（排除 `Anonymous Author(s)`）以及 `--author-terms` 传入的自定义作者/机构词。

---

## 4. 零信任内核钩子精确升级契约（`lib-swarm-scope.mjs`、`pre-tool-write.mjs`、`stop-gate.mjs`）

### 4.1 `plugin/hooks/lib-swarm-scope.mjs` 升级规格

1. **单一真值 17 角色注册表（`PAPER_SWARM_ROLES`）**：
   ```js
   export const PAPER_SWARM_ROLES = Object.freeze([
     'pdf-reader', 'pdf-checker',
     'style-builder', 'style-checker',
     'asset-organizer', 'asset-checker',
     'lit-researcher', 'lit-checker',
     'outline-planner',
     'draft-writer', 'draft-checker',
     'latex-typesetter', 'latex-checker',
     'sim-critic', 'critic-checker',
     'paper-reviser', 'revision-checker',
   ]);
   ```
   导出分类谓词：
   - `export function isCheckerRole(role, baseRole)`：`baseRole.endsWith('-checker') && PAPER_SWARM_ROLES.includes(baseRole)`（精确覆盖全部 8 个检查员）。
   - `export function isCriticRole(role, baseRole)`：`baseRole === 'sim-critic'`。
   - `export function isCheckerOrCriticRole(role, baseRole)`：`isCheckerRole(role, baseRole) || isCriticRole(role, baseRole)`。

2. **增强 Worker 身份提取（`detectSwarmWorkerRole`）**：
   - 同时兼容两种原生 `/swarm` 首条消息格式：
     a) 首行 `@<role> [swarm:accept-paper-swarm] ...`；
     b) 系统包装消息 `Your assignment (recorded on the board as #42 for @<role>):`（与 `eureka-research-swarm` 同款正则加固）；
   - 处理 `>24KB` 超长首行 JSON 截断容错；使用 `Object.create(null)` + `FORBIDDEN_OBJECT_KEYS` 防原型污染；
   - **Coordinator 绝对豁免**：命中 `isCoordinatorTranscript(head, slug)`、首条消息为 `/swarm`、或历史调用过 `swarm{action:"title"}` 时始终返回 `null`（永不误锁 Coordinator）。

3. **毫秒级多插件共存短路（`< 5ms` Fast-Path）**：
   - 当无本会话 `freeze-sessions` / `locks` 文件，且工作区不存在 `.accept-paper-swarm/ownership.json`、且 `transcriptPath` 首段不命中 `transcriptMatchesThisPlugin(head, 'accept-paper-swarm')` 时，在 `1~2ms` 内立即返回 `{ allowed: true, skipped: true }`，对 `gstack-swarm`、`eureka-research-swarm` 及普通对话零开销、零阻塞。

4. **前置对称零信任硬内核不变量（`enforceHardKernelInvariants` — 先于 `ownership.json` 执行！）**：
   当会话归属本插件且识别出 Worker 角色 `role`（基类 `baseRole = baseShardRole(role)`）时，在读取 `.accept-paper-swarm/ownership.json` 之前强制执行以下 5 条不可覆盖不变量：
   - **不变量 I（用户原始代码/数据与官方模板宏包全局只读锁）**：
     任何 Worker 角色尝试写入 `src/**`、`data/**`、`inputs/**`、`results/**`、`raw/**`、`code/**`、`datasets/**`、`**/*.cls`、`**/*.sty`、`**/*.bst`、`.accept-paper-swarm/**`、`<stateRoot>/**` 或含 Windows NTFS ADS 冒号流的路径 → **无条件 `deny`**！
   - **不变量 II（全局 `references.bib` / `**/*.bib` 唯一写者锁）**：
     当目标路径匹配 `**/references.bib` 或 `**/*.bib`（排除 `work/deliverables/latex-source/references.bib` 仅在 Pass B 由 `paper-tools-cli` 净室复制或若经 `write_file` 则**同样禁止任何非 `lit-researcher` 角色直接 `write_file`/`edit_file` 任何 `.bib` 文件**！）→ 仅 `baseRole === 'lit-researcher'` 且路径位于 `work/04-literature/**` 允许，其余 **16 个角色无条件 `deny`**！
     *(注：`latex-typesetter` 在 `work/07-latex/pass-{a,b}/build/main.tex` 中直接使用相对路径 `\bibliography{../../../04-literature/references}` 引用唯一真源，导出 `work/deliverables/` 时通过 `paper-tools-cli` 字节级校验拷贝，绝不用 `write_file` 手写 `.bib`！)*
   - **不变量 III（检查员与模拟审稿员禁改任何生产产出与正文 — 正向零信任）**：
     凡 `isCheckerOrCriticRole(role, baseRole) === true`（全部 8 个 `*-checker` + `sim-critic*`），严禁写入以下任何目录/文件：
     `work/01-exemplars/parsed/**`、`work/02-style/output/**`、`work/03-assets/output/**`、`work/04-literature/cards/**`、`work/04-literature/references.bib`、`work/05-outline/output/**`、`work/06-drafts/sections/**`、`work/07-latex/venue-profile.json`、`work/07-latex/pass-a/build/**`、`work/07-latex/pass-b/build/**`、`work/09-revisions/sections/**`、`work/09-revisions/trace/**`、`work/deliverables/**`；
     且 `sim-critic*` 额外硬禁止写任何 `work/**/audit/**`，`*-checker` 额外硬禁止篡改盲审原件 `work/08-reviews/critics/**`！
   - **不变量 IV（非检查员禁写 `audit/` 核验报告 — 反向防自审零信任）**：
     当目标路径匹配 `work/*/audit/**` 或 `work/07-latex/*/audit/**` 时，若 `!isCheckerRole(role, baseRole)`（即全部 9 个生产/规划/盲审角色：`pdf-reader`, `style-builder`, `asset-organizer`, `lit-researcher`, `outline-planner`, `draft-writer`, `latex-typesetter`, `sim-critic`, `paper-reviser`）→ **无条件 `deny`**！
   - **不变量 V（初稿与修稿阶段物理隔离锁）**：
     `draft-writer*` 硬禁止写 `work/09-revisions/**` 与 `work/deliverables/**`；`paper-reviser*` 硬禁止写 `work/06-drafts/**` 与 `work/deliverables/**`；`outline-planner` 硬禁止写 `work/06-drafts/**`、`work/07-latex/*/build/**`、`work/09-revisions/**`、`work/deliverables/**`。

5. **默认 `.accept-paper-swarm/ownership.json` 精细角色分权表（由 `init-workspace` 生成并同步至 `examples/swarm-ownership.example.json`）**：

   | 角色键名（支持 `-1..k` 自动回退） | `allow` 允许写入列表 | `deny` 显式拒绝列表（双保险） |
   | :--- | :--- | :--- |
   | `pdf-reader` | `["work/01-exemplars/parsed/**", "work/blackboard/tickets/pdf-reader*.json"]` | `["work/**/audit/**", "src/**", "data/**", "inputs/**"]` |
   | `pdf-checker` | `["work/01-exemplars/audit/**", "work/blackboard/state.json", "work/blackboard/tickets/pdf-checker*.json"]` | `["work/01-exemplars/parsed/**", "work/deliverables/**"]` |
   | `style-builder` | `["work/02-style/output/**", "work/blackboard/tickets/style-builder*.json"]` | `["work/**/audit/**", "src/**", "data/**"]` |
   | `style-checker` | `["work/02-style/audit/**", "work/blackboard/state.json", "work/blackboard/tickets/style-checker*.json"]` | `["work/02-style/output/**", "work/deliverables/**"]` |
   | `asset-organizer` | `["work/03-assets/output/**", "work/blackboard/tickets/asset-organizer*.json"]` | `["work/**/audit/**", "src/**", "data/**", "inputs/**", "results/**"]` |
   | `asset-checker` | `["work/03-assets/audit/**", "work/blackboard/hitl-wave1-questions.json", "work/blackboard/assumption-ledger.json", "work/blackboard/state.json", "work/blackboard/tickets/asset-checker*.json"]` | `["work/03-assets/output/**", "src/**", "data/**"]` |
   | `lit-researcher` | `["work/04-literature/cards/**", "work/04-literature/references.bib", "work/blackboard/tickets/lit-researcher*.json"]` | `["work/**/audit/**", "work/06-drafts/**", "work/09-revisions/**"]` |
   | `lit-checker` | `["work/04-literature/audit/**", "work/blackboard/state.json", "work/blackboard/tickets/lit-checker*.json"]` | `["work/04-literature/cards/**", "work/04-literature/references.bib"]` |
   | `outline-planner` | `["work/05-outline/output/**", "work/blackboard/state.json", "work/blackboard/tickets/outline-planner*.json"]` | `["work/**/audit/**", "work/06-drafts/**", "work/09-revisions/**", "work/deliverables/**"]` |
   | `draft-writer` | `["work/06-drafts/sections/**", "work/blackboard/tickets/draft-writer*.json"]` | `["work/**/audit/**", "**/references.bib", "work/09-revisions/**", "work/deliverables/**"]` |
   | `draft-checker` | `["work/06-drafts/audit/**", "work/blackboard/state.json", "work/blackboard/tickets/draft-checker*.json"]` | `["work/06-drafts/sections/**", "work/deliverables/**"]` |
   | `latex-typesetter` | `["work/07-latex/venue-profile.json", "work/07-latex/pass-a/build/**", "work/07-latex/pass-b/build/**", "work/deliverables/**", "work/blackboard/tickets/latex-typesetter*.json", "work/blackboard/tickets/latex-overflow*.json"]` | `["work/**/audit/**", "**/references.bib", "**/*.cls", "**/*.sty", "**/*.bst", "work/06-drafts/**", "work/09-revisions/**"]` |
   | `latex-checker` | `["work/07-latex/pass-a/audit/**", "work/07-latex/pass-b/audit/**", "work/blackboard/state.json", "work/blackboard/tickets/latex-checker*.json"]` | `["work/07-latex/pass-a/build/**", "work/07-latex/pass-b/build/**", "work/deliverables/**"]` |
   | `sim-critic` | `["work/08-reviews/critics/**", "work/blackboard/tickets/sim-critic*.json"]` | `["work/**/audit/**", "work/06-drafts/**", "work/07-latex/**", "work/09-revisions/**", "work/deliverables/**"]` |
   | `critic-checker` | `["work/08-reviews/audit/**", "work/blackboard/hitl-wave3-questions.json", "work/blackboard/progress-ledger.jsonl", "work/blackboard/state.json", "work/blackboard/tickets/critic-checker*.json"]` | `["work/08-reviews/critics/**", "work/09-revisions/**"]` |
   | `paper-reviser` | `["work/09-revisions/sections/**", "work/09-revisions/trace/**", "work/blackboard/tickets/paper-reviser*.json"]` | `["work/**/audit/**", "**/references.bib", "work/06-drafts/**", "work/deliverables/**"]` |
   | `revision-checker` | `["work/09-revisions/audit/**", "work/blackboard/progress-ledger.jsonl", "work/blackboard/state.json", "work/blackboard/tickets/revision-checker*.json"]` | `["work/09-revisions/sections/**", "work/09-revisions/trace/**", "work/deliverables/**"]` |

### 4.2 `plugin/hooks/stop-gate.mjs` 漏洞修复与 17 角色物理契约规格

#### (A) 根因剖析与同回合 `post_message + swarm_wait` 绕过漏洞精确修复
在 `v0.2.0` 的 `plugin/hooks/stop-gate.mjs` 中存在**两处耦合缺陷**：
1. **缺陷 1（无条件短路）**：第 `201` 行 `if (tName === 'ask_question' || tName === 'swarm_wait') return {};` 导致 Worker 在同一回合发出 `post_message("@draft-checker [done] ...")` 并紧跟调用 `swarm_wait` 挂起时，`Stop` 门禁直接提前返回 `{}`，完全跳过状态码与磁盘非空产物检查！
2. **缺陷 2（唤醒边界误切）**：第 `168` 行 `if (tName === 'swarm_wait' && i < steps.length - 1)` 将所有非最后一行的 `swarm_wait` 都当成“上一回合结束点”。若当前回合 `steps[k]` 调用 `[post_message, swarm_wait]`，而 `steps[k+1]` 记录了 `swarm_wait` 的即时 `TOOL_RESPONSE`（`"Waiting for a message..."`），此时 `k < steps.length - 1`，会把 `steps[k]` 的 `post_message` 直接裁出 `turnSteps`！

**`v1.0.0` 修复算法（`be-dev-1` 必须严格按此逻辑实现）**：
1. **精确唤醒边界判定（`isCompletedPriorSwarmWait(steps, idx)`）**：
   某步 `steps[idx]` 中的 `swarm_wait` 仅当满足以下条件时才属于**已唤醒的历史回合边界**（用于推进 `lastWakeIdx = Math.max(lastWakeIdx, idx)`）：
   在 `j > idx` 的后续步骤中，存在至少一个 `steps[j]`，其 `type` 属于 `'USER_INPUT' | 'SYSTEM_MESSAGE' | 'WAKEUP' | 'TOOL_CALL'`，或 `type === 'PLANNER_RESPONSE'` 且 `steps[j].content.trim().length > 0`。若 `idx` 之后仅有即时 `TOOL_RESPONSE` 或空文本，则 `steps[idx]` 属于**当前回合正在挂起的 `swarm_wait`**，保留在 `turnSteps` 内！
2. **五路回合结算分流（彻底移除 `swarm_wait` 盲目短路）**：
   收集当前回合 `turnSteps` 中的 `hasAskQuestion`、`hasSwarmWait`、`hasPostMessage`、`lastPlannerText`、`lastBoardText` 与 `combined`：
   - **分支 1（人工提问）**：`if (hasAskQuestion) return {};`
   - **分支 2（纯待命休眠 / 排空休眠）**：`if (hasSwarmWait && !hasPostMessage && !lastPlannerText.trim()) return {};`（Worker 唤醒后发现上游未齐或排空看板无新活，未发帖直接继续睡，合法放行）。
   - **分支 3（熔断升级 / 阻塞 / 只读问答豁免）**：若 `combined` 匹配 `/NEEDS_INPUT|STATUS:\s*BLOCKED|\[escalate\]|\[query\]|\[query-reply\]/i`，或者（`!hasPostMessage` 且 `lastPlannerText.trim()` 以 `?`/`？` 结尾）→ 合法放行 `return {};`（确保 3-Strike `[escalate]` 与 1 跳只读求证永不死锁）。
   - **分支 4（写中/审中跨组工单挂起 `[ticket]` / `[CITE_NEEDED]`）**：若 `combined` 匹配 `/\[ticket\]|\[CITE_NEEDED/i`：
     - 当 `ctx.hasExplicitCwd` 为真时，核验 `hasNonEmptyFileIn(path.join(ctx.cwd, 'work', 'blackboard', 'tickets'))`！若工单 JSON 已落盘则记录 `met` 并返回 `{}`；若口头发了 `[ticket]` 却未落盘工单 JSON，则拦截续跑一次（`blocked_once`）提示补写工单文件！
   - **分支 5（常规交卷 / 送审 / 核验放行 — 无论是否同回合调用 `swarm_wait`！）**：
     **绝不因为 `hasSwarmWait === true` 跳过检查**！强制执行角色防冒充校验（核对 `workerBaseRole === loadedRoleSuffix`，禁止 `draft-writer` 偷读 `draft-checker/SKILL.md` 伪造 `VERDICT: PASS`）并执行 `ROLE_CONTRACTS[loadedRoleSuffix].check(combined, ctx)`！未满足时写 `rec[turnKey] = 'blocked_once'` 并返回 `{ decision: 'continue', reason: ... }`（每回合至多拦截 1 次）。

#### (B) 全部 17 个专职角色的 `ROLE_CONTRACTS` 状态码与物理文件核验表

| # | 角色后缀 (`loadedRoleSuffix`) | 必填状态码正则（`combined` 匹配） | 物理磁盘非空文件校验（当 `ctx.hasExplicitCwd === true` 且非 `BLOCKED` 时） |
| :--- | :--- | :--- | :--- |
| 1 | `pdf-reader` | `/PDF_STATUS:\s*(READY_FOR_CHECK\|REVISED\|UNREADABLE\|BLOCKED)/i` | 状态为 `READY_FOR_CHECK\|REVISED` 时：`work/01-exemplars/parsed/` 下至少存在 1 个非空 `.md` 文件 |
| 2 | `pdf-checker` | `/VERDICT:\s*(PASS\|REVISE\|UNREADABLE)/i` | `work/01-exemplars/audit/` 下至少存在 1 个非空 `.md` 核验报告 |
| 3 | `style-builder` | `/STYLE_STATUS:\s*(READY_FOR_CHECK\|REVISED\|BLOCKED)/i` | `work/02-style/output/` 下同时存在非空 `writing-standard.md`、`terminology-glossary.json`、`quarantine-blacklist.json` |
| 4 | `style-checker` | `/VERDICT:\s*(PASS\|REVISE)/i` | `work/02-style/audit/` 下存在非空 `.md` 核验报告 |
| 5 | `asset-organizer` | `/ASSET_STATUS:\s*(READY_FOR_CHECK\|REVISED\|BLOCKED)/i` | `work/03-assets/output/` 下同时存在非空 `formula-symbol-ledger.md`、`frozen-metrics.json`、`figure-table-manifest.json`、`conflicts-and-gaps.json` |
| 6 | `asset-checker` | `/VERDICT:\s*(PASS\|REVISE\|NEEDS_AUTHOR_CONFIRMATION)/i` | `work/03-assets/audit/` 下存在非空 `.md` 报告；且当状态为 `NEEDS_AUTHOR_CONFIRMATION` 时，`work/blackboard/hitl-wave1-questions.json` 非空 |
| 7 | `lit-researcher` | `/LIT_STATUS:\s*(READY_FOR_CHECK\|REVISED\|INSUFFICIENT_EVIDENCE\|BLOCKED)/i` | 状态为 `READY_FOR_CHECK\|REVISED` 时：`work/04-literature/references.bib` 非空 **且** `work/04-literature/cards/` 下至少存在 1 个非空 `.json` 卡片 |
| 8 | `lit-checker` | `/VERDICT:\s*(PASS\|REVISE)/i` | `work/04-literature/audit/` 下存在非空 `.md` 报告 |
| 9 | `outline-planner` | `/OUTLINE_STATUS:\s*(READY\|UPDATED\|NEEDS_CITE\|BLOCKED)/i` | 状态为 `READY\|UPDATED` 时：`work/05-outline/output/` 下同时存在非空 `outline-blueprint.md`、`section-task-cards.json`、`global-macros.tex`、`claim-evidence-map.json` |
| 10 | `draft-writer` | `/DRAFT_STATUS:\s*(READY_FOR_CHECK\|REVISED\|BLOCKED)/i` | `work/06-drafts/sections/` 下至少存在 1 个非空 `.tex` 章节文件 |
| 11 | `draft-checker` | `/VERDICT:\s*(PASS\|REVISE)/i` | `work/06-drafts/audit/` 下至少存在 1 个非空 `.md` 核验报告 |
| 12 | `latex-typesetter` | `/LATEX_STATUS:\s*(PASS_A_READY\|PASS_B_READY\|SOURCE_ONLY_READY\|OVERFLOW_DIAGNOSED\|REVISED\|BLOCKED)/i` | `OVERFLOW_DIAGNOSED` → `work/blackboard/tickets/` 非空；`PASS_A_READY\|REVISED\|SOURCE_ONLY_READY` → `work/07-latex/pass-a/build/` 或 `pass-b/build/` 下存在非空 `.tex`；`PASS_B_READY` → `work/07-latex/pass-b/build/` 存在非空 `.tex` **且** `work/deliverables/` 下存在非空交付文件 |
| 13 | `latex-checker` | `/VERDICT:\s*(PASS\|REVISE\|OVERFLOW_CONFIRMED)/i` | `work/07-latex/pass-a/audit/` 或 `work/07-latex/pass-b/audit/` 下存在非空 `.md` 报告 |
| 14 | `sim-critic` | `/CRITIC_STATUS:\s*(READY_FOR_TRIAGE\|REVISED\|BLOCKED)/i` | `work/08-reviews/critics/` 下至少存在 1 个非空 `.json` 审稿文件 |
| 15 | `critic-checker` | `/VERDICT:\s*(PASS\|REVISE\|NEEDS_AUTHOR_DECISION)/i` | `work/08-reviews/audit/` 下存在非空 `triage-report.md`（且 `PASS\|NEEDS_AUTHOR_DECISION` 时存在非空 `actionable-tickets.json`）；`NEEDS_AUTHOR_DECISION` 时额外要求 `work/blackboard/hitl-wave3-questions.json` 非空 |
| 16 | `paper-reviser` | `/REVISION_STATUS:\s*(READY_FOR_CHECK\|REVISED\|BLOCKED)/i` | `work/09-revisions/sections/` 下存在非空 `.tex` **且** `work/09-revisions/trace/` 下存在非空 `.json` 溯源记录 |
| 17 | `revision-checker` | `/VERDICT:\s*(PASS\|REVISE)/i` | `work/09-revisions/audit/` 下存在非空 `.md` 终验报告 |

---

## 5. 状态机矩阵校验、测试架构、性能边界与故障恢复

### 5.1 全流程状态流转与 `Stop` 门禁结算图（ASCII State Diagrams）

```text
[Stage 1: Parallel Prep (t=0s)]
  ├─ pdf-reader-1..N ──(PDF_STATUS)──► pdf-checker ──(PASS per paper)──► style-builder ──► style-checker (v1.0)
  ├─ asset-organizer ──(ASSET_STATUS)─► asset-checker ─┬─(conflicts/no-tpl)─► @coordinator [HITL #1] ─► author-decisions.json
  │                                                    └─(VERDICT: PASS)────► frozen-metrics.json (v1.0)
  └─ lit-researcher-1..M ─(cards/*.json -> bib-canonicalize)─► lit-checker ──► references.bib (v1.0)
         │
         ▼  (All 9 groups stay in swarm_wait = 0 Token on-call!)
[Stage 2: Outline -> Parallel Drafting -> LaTeX Pass A]
  outline-planner (OUTLINE_STATUS: READY)
         │
         ▼
  draft-writer-1..S ◄──([ticket]/[query] hop_ttl<=2)──► {lit-researcher, asset-organizer, style-builder}
         │ (DRAFT_STATUS: READY_FOR_CHECK + manuscript-lint)
         ▼
  draft-checker (S:1 Drain-Before-Park, <=3-Strike) ──(VERDICT: PASS)──► latex-typesetter (Pass A)
         │                                                                       │
         │   ┌────(OVERFLOW_DIAGNOSED -> outline-planner + writer/reviser)───────┘
         │   ▼
         └──► latex-checker (log-audit + text-diff + PNG VLM) ──(VERDICT: PASS)──► Pass A PDF
                                                                                      │
[Stage 3: Blind Critics -> Fact-Checked Triage -> Surgical Revision -> Pass B]        ▼
  sim-critic-1..3 ──► critic-checker ◄──(AgentReview/DeepReviewer query)──► {asset-organizer, lit-researcher}
                             │
                             ├─(AUTHOR_DECISION > 0)──► @coordinator [HITL #2] ──► author-decisions.json
                             └─(MUST_FIX tickets)────► paper-reviser-1..P ──► revision-checker (v1.0)
                                                                                     │
                                                                                     ▼
                                                       latex-typesetter (Pass B) ──► latex-checker ──► work/deliverables/
```

```text
[Stop-Gate Turn Settlement Machine (plugin/hooks/stop-gate.mjs)]
  evaluateStopContract(payload)
    ├── continuationActive || reason !== 'NO_TOOL_CALL' || !fullyIdle ──► {} (Allow)
    ├── !workerRole || isCoordinator || foreign [swarm:other] ──────────► {} (Fast-path Allow)
    └── Slice turnSteps after lastWakeIdx (isCompletedPriorSwarmWait)
          ├── hasAskQuestion ───────────────────────────────────────────► {} (Allow)
          ├── hasSwarmWait && !hasPostMessage && !lastPlannerText ──────► {} (Valid Standby Allow)
          ├── /[escalate]|NEEDS_INPUT|STATUS: BLOCKED|\[query(-reply)?\]/► {} (Circuit-Breaker / Query Allow)
          ├── /\[ticket\]|\[CITE_NEEDED/ ──► check tickets/*.json exists ─┬─ Yes ► {} (Allow Consult Wait)
          │                                                               └─ No  ► {decision:"continue"} (Block Once)
          └── Delivery / Verdict Turn (WITH OR WITHOUT swarm_wait!)
                ├── workerBaseRole !== loadedRoleSuffix ────────────────► {decision:"continue"} (Anti-Impersonation)
                └── ROLE_CONTRACTS[suffix].check(combined, ctx)
                      ├── ok: true  ──► rec[turnKey]='met' ─────────────► {} (Allow Park/Finish)
                      └── ok: false ──► rec[turnKey]='blocked_once' ────► {decision:"continue"} (Block Once)
```

> **State-Matrix 工具核验回执**：已运行 `~/.gemini/gstack/bin/gstack-state-matrix check .gstack/state-matrix-arch.jsonl --repo g:/vscode/antigravity-accept-paper-swarm --json`，输出 `exit code 0`、`gaps: []`（覆盖 `maker-checker-stage-gate` 40 单元 + `stop-gate-turn-settlement` 15 单元，其中当前 `v0.2.0` 已覆盖 3 单元，新增 52 单元全部转化为 Wave 2 必测项）。

### 5.2 代码路径与用户流测试覆盖矩阵（Test Review Diagram & Value Cards）

```text
CODE PATHS                                                       USER / SWARM FLOWS
[+] plugin/hooks/lib-swarm-scope.mjs                             [+] Flow 1: Coexistence & Fast-Path
  ├── checkSwarmOwnership()                                        ├── [★★★ TESTED] Foreign swarm <5ms allow — template-plugin.test.mjs:39
  │   ├── [★★  TESTED] shard fallback — :66                        └── [★★★ TESTED] Coordinator immunity — template-plugin.test.mjs:391
  │   ├── [GAP]        8 *-checker + sim-critic no-output lock   [+] Flow 2: Prep & Deterministic CLI
  │   ├── [GAP]        non-checker anti-self-audit lock            ├── [GAP] [→E2E] init-workspace -> template-probe -> 17-role ownership
  │   ├── [GAP]        lit-researcher sole references.bib lock     ├── [GAP] [→E2E] Sharded cards/*.json -> bib-canonicalize -> bib-audit
  │   └── [GAP]        src/**, data/**, *.cls/*.sty/*.bst lock     └── [GAP] [→E2E] manuscript-lint (metrics + AI-slop + 10-gram + blind)
[+] plugin/hooks/stop-gate.mjs                                   [+] Flow 3: Anti-Bypass Stop Gate & 5 Playbooks
  ├── evaluateStopContract()                                       ├── [GAP] [→E2E] post_message + swarm_wait missing file blocked once
  │   ├── [★★★ TESTED] non-wait block once + continuation — :219   ├── [GAP] [→E2E] [ticket] + swarm_wait consult & v1.1 callback
  │   ├── [GAP]        same-turn post_message + swarm_wait gate    └── [GAP] [→E2E] 3-Strike [escalate] & 2-node HITL non-deadlock
  │   └── [GAP]        all 17 ROLE_CONTRACTS + anti-impersonate  [+] Flow 4: Plugin Validation & Scaffolding
[+] plugin/hooks/paper-tools-cli.mjs                               ├── [★★★ TESTED] validatePlugin spec checks — template-plugin.test.mjs:348
  └── [GAP] init-workspace / bib-* / template-probe / log / lint   └── [★★  TESTED] scaffoldSwarm (needs 17-role migration) — :299

LLM/Prompt Surface: [GAP] [→EVAL] 18 SKILL.md + brief-templates.md + collaboration-playbooks.md structural contract assertions

COVERAGE (pre-Wave-2 baseline): 5/19 paths tested (26%)  |  Target post-Wave-2: 19/19 paths (100% ★★★)
```
Legend: `★★★` behavior + edge + error | `★★` happy path | `[GAP]` Wave 2 required test | `[→E2E]` multi-module integration test | `[→EVAL]` prompt/skill contract verification

**核心测试价值卡（Test Value Cards — 供 `be-dev-4` 与 `test-designer` 落地）**：
- **Card 1（`stop-gate` 同回合 `swarm_wait` 防绕过回归）**：
  `Value: protects=evaluateStopContract blocks incomplete delivery even with same-turn swarm_wait; fails_when=swarm_wait short-circuits before ROLE_CONTRACTS; why_new=v0.2.0 line 201 had this exact bug; seam=none; no_claim=live LLM generation`
- **Card 2（双向对称零信任写锁矩阵）**：
  `Value: protects=checkSwarmOwnership blocks checkers editing outputs, producers editing audit/, non-lit editing .bib, and any worker editing src/ or .cls; fails_when=invariant order or glob breaks; why_new=17-role domain invariants are new; seam=none; no_claim=OS ACLs outside tool hooks`
- **Card 3（`bib-canonicalize` & `bib-audit` 防幻觉与并发归并）**：
  `Value: protects=deterministic GS keys, {BERT}/{3D} brace protection, arXiv upgrade, and missing/zombie cite detection; fails_when=regex corrupts nested braces or drops sharded cards; why_new=new CLI module; seam=none; no_claim=live external HTTP search`
- **Card 4（`manuscript-lint` 四维审计）**：
  `Value: protects=numeric drift vs frozen-metrics, pp/% unit check, >=10-gram exemplar overlap, and double-blind leak detection; fails_when=rolling hash misses 10-word copy or flags TeX widths; why_new=new CLI module; seam=none; no_claim=semantic paraphrase similarity`
- **Card 5（`template-probe` & `log-audit` 排版门禁与无 TeX 降级）**：
  `Value: protects=venue rule extraction, graceful source_only_no_tex_binary fallback, and >3.0pt Overfull/?? log blocking; fails_when=missing TeX binary crashes or log parser misses undefined cite; why_new=new CLI module; seam=none; no_claim=pixel-level VLM OCR`

### 5.3 性能边界与故障模式核查（Performance & Failure Modes）

1. **Hook 热路径延迟 `< 5ms`**：`lib-swarm-scope.mjs` 仅用 `fs.openSync + fs.readSync` 读取 `transcriptPath` 前 `24 KB` 字节（`O(1)` I/O），非本插件会话绝不解析全量 JSONL，实测单次调用 `< 2ms`。
2. **`>= 10-gram` 查重 `O(N + M)` 线性时间复杂度**：严禁对每篇范文做 `O(N * M)` 子串嵌套搜索；统一将 5 篇范文（约 `40,000` 词）预先构建 `Map<tenGramKey, { exemplar, preview }>`，单篇初稿（`8,000` 词）扫描耗时 `< 15ms`，内存占用 `< 8 MB`。
3. **关键故障模式与显式恢复（Zero Silent Failures）**：
   - *宿主机无 `pdflatex`/`xelatex`* → `template-probe` 自动写入 `compile_mode: "source_only_no_tex_binary"`，`latex-typesetter` 完整产出 `.tex` 并以 `LATEX_STATUS: SOURCE_ONLY_READY` 通过门禁，终版清单明确提示 Overleaf 上传路径（零静默假编译）。
   - *并发 `lit-researcher` 分片写冲突* → 分片仅写独立 `cards/<slug>.json`，由 `bib-canonicalize` 原子 `tmp + rename` 聚合成唯一 `references.bib`（零丢卡）。
   - *`ownership.json` 损坏或非对象 JSON* → `lib-swarm-scope.mjs` 严格 `fail-closed` 返回 `decision: "deny"` 并给出清晰修复提示。

---

## 6. Wave 2 四路零重叠并行研发分片矩阵与实施任务单

### 6.1 模块依赖与四路并行车道表（Worktree / Swarm Parallelization Strategy）

| 并行分片 Worker | 独占可写路径（100% 物理互斥、零重叠） | 核心交付职责 | 跨分片契约锚点 |
| :--- | :--- | :--- | :--- |
| **`be-dev-1`**<br>内核钩子与领域 CLI 引擎 | `plugin/hooks/**`<br>`plugin/hooks.json`<br>`examples/**`<br>`scripts/validate-plugin.mjs` | 1. 升级 `lib-swarm-scope.mjs`（17 角色常量、对称零信任 5 大硬不变量、`references.bib` 唯一写锁、`src/**` & `*.cls/*.sty/*.bst` 保护锁、`<5ms` 短路）与 `pre-tool-write.mjs`；<br>2. 升级 `stop-gate.mjs`（修复同回合 `post_message + swarm_wait` 绕过漏洞 + 17 角色 `ROLE_CONTRACTS` + 防冒充）；<br>3. 新建零依赖 `paper-tools-cli.mjs`（实现全部 6 大子命令与同名 ESM 导出，注意双盲路径正则禁写字面量个人路径！）；<br>4. 更新 `examples/swarm-ownership.example.json` 与 `scripts/validate-plugin.mjs`。 | CLI 子命令名、参数与 `ROLE_CONTRACTS` 状态码严格对齐本文第 3、4 节 |
| **`be-dev-2`**<br>清单、规则、总控与阶段一 8 角色技能 | `plugin/plugin.json`<br>`plugin/rules/**`<br>`plugin/skills/accept-paper-swarm/**`<br>`plugin/skills/accept-paper-swarm-{pdf-reader,pdf-checker,style-builder,style-checker,asset-organizer,asset-checker,lit-researcher,lit-checker}/**`<br>*(兼负责物理删除旧 `accept-paper-swarm-{planner,producer,verifier}`)* | 1. 升级 `plugin/plugin.json` 至 `1.0.0`（移除全部 Rebuttal 描述，3 条投稿前 `suggestedPrompts`）与 `plugin/rules/AGENTS.md`（纯 Markdown 无 frontmatter，`<= 2 KB`）；<br>2. **物理删除旧占位目录 `plugin/skills/accept-paper-swarm-{planner,producer,verifier}`**；<br>3. 重写总控 `accept-paper-swarm/SKILL.md`、`references/brief-templates.md`（含全部 17 角色 `[swarm:accept-paper-swarm]` 模板、`Screenshot:`、`[escalate]`）及新建 `references/collaboration-playbooks.md`；<br>4. 编写准备阶段 4 组 8 个角色的完整 `SKILL.md`（嵌入开源标杆原语、`paper-tools-cli.mjs` 调用命令与第 4.2 节状态码）。 | 严禁在 `plugin/**` 内出现任何 `/Users/xxx/` 等个人路径字面量；状态码严格对齐第 4.2 节 |
| **`be-dev-3`**<br>阶段二 & 阶段三 9 角色技能 | `plugin/skills/accept-paper-swarm-{outline-planner,draft-writer,draft-checker,latex-typesetter,latex-checker,sim-critic,critic-checker,paper-reviser,revision-checker}/**` | 完整编写写稿排版阶段（`outline-planner`、`draft-writer`、`draft-checker`、`latex-typesetter`、`latex-checker`）与模拟审稿修稿阶段（`sim-critic`、`critic-checker`、`paper-reviser`、`revision-checker`）共 9 个专职角色的 `SKILL.md`（精确写明输入输出路径、允许职责、严格禁区、开源原语、5 大跨角色协作工单协议、Drain-Before-Park 排空纪律、本地 CLI 调用命令与第 4.2 节 `Stop` 门禁状态码）。 | 严禁触碰 `be-dev-2` 的总控目录；`latex-typesetter` 严禁直接写 `.bib`，使用相对路径引用 `04-literature/references` |
| **`be-dev-4`**<br>双语文档、脚手架适配与全量测试套件 | `README.md`<br>`ARCHITECTURE.md`<br>`package.json`<br>`scripts/scaffold.mjs`<br>`tests/**` | 1. 升级 `package.json` 至 `1.0.0`（更新描述，清理 Rebuttal 表述）及中英双语 `README.md`、`ARCHITECTURE.md`；<br>2. 升级 `scripts/scaffold.mjs`（`EXCLUDE_TOP` 加入 `.gstack`、`work`、`.accept-paper-swarm`；支持替换 `.gitignore` 内的 slug）；<br>3. 迁移 `tests/template-plugin.test.mjs` 至 1+17 角色结构，并新建 `tests/ownership-and-stop-gate.test.mjs`、`tests/paper-tools-cli.test.mjs`、`tests/collaboration-and-state.test.mjs` 全量覆盖 55 个状态机单元。 | 以第 3、4 节导出的函数签名、CLI 参数与状态码契约为准编写测试，四路合拢后 `npm run validate && npm test` 全绿 |

- **执行拓扑**：`Launch [be-dev-1 ∥ be-dev-2 ∥ be-dev-3 ∥ be-dev-4] concurrently` → 四路全部落盘并通过各自单测后 → `test-designer` 全量盘点封板 `.gstack/qa-matrix.json` → `qa-tester` 本地逐条实测清零 → `reviewer-cso` 9 专家代码与安全终审（遇缺陷拉起 `debugger` 定向排障）。

---

## Implementation Tasks

Synthesized from this architecture and engineering review.

- [ ] **T1 (P1, human: ~12h / CC: ~25min)** — `plugin/hooks` — Upgrade `lib-swarm-scope.mjs`, `pre-tool-write.mjs`, `stop-gate.mjs` (fixing same-turn `swarm_wait` bypass + 17 `ROLE_CONTRACTS`), `examples/swarm-ownership.example.json`, and `scripts/validate-plugin.mjs`
  - Surfaced by: Architecture & Security Review — `plugin/hooks/stop-gate.mjs:201` bypass fix + 5 symmetric Zero-Trust kernel invariants
  - Files: `plugin/hooks/lib-swarm-scope.mjs`, `plugin/hooks/pre-tool-write.mjs`, `plugin/hooks/stop-gate.mjs`, `examples/swarm-ownership.example.json`, `scripts/validate-plugin.mjs`
  - Verify: `node --test tests/ownership-and-stop-gate.test.mjs`
- [ ] **T2 (P1, human: ~16h / CC: ~30min)** — `plugin/hooks/paper-tools-cli.mjs` — Implement zero-dependency deterministic engine (`init-workspace`, `bib-canonicalize`, `bib-audit`, `template-probe`, `log-audit`, `manuscript-lint`)
  - Surfaced by: Architecture & Performance Review — atomic `.bib` card aggregation, GS citation keys, `{BERT}` case protection, `O(N+M)` 10-gram rolling hash, dynamic personal-path regex
  - Files: `plugin/hooks/paper-tools-cli.mjs`
  - Verify: `node --test tests/paper-tools-cli.test.mjs && npm run validate`
- [ ] **T3 (P1, human: ~10h / CC: ~25min)** — `plugin/skills` (Wave 2 Shard 2) — Upgrade `plugin.json` (v1.0.0), `rules/AGENTS.md`, orchestrator `SKILL.md` + `references/{brief-templates,collaboration-playbooks}.md`, build 8 Stage-1 `SKILL.md` files, and delete deprecated `planner/producer/verifier` folders
  - Surfaced by: Scope & Plugin Spec Review — `plugin/plugin.json:4`, `scripts/validate-plugin.mjs:181`
  - Files: `plugin/plugin.json`, `plugin/rules/AGENTS.md`, `plugin/skills/accept-paper-swarm/**`, `plugin/skills/accept-paper-swarm-{pdf-reader,pdf-checker,style-builder,style-checker,asset-organizer,asset-checker,lit-researcher,lit-checker}/SKILL.md`
  - Verify: `npm run validate`
- [ ] **T4 (P1, human: ~10h / CC: ~25min)** — `plugin/skills` (Wave 2 Shard 3) — Author 9 Stage-2 & Stage-3 specialist `SKILL.md` files with OSS primitives, CLI invocations, collaboration tickets, and Stop-gate status tokens
  - Surfaced by: Architecture & Role Boundary Review — `docs/specs/accept-paper-swarm-spec.md:115-154`
  - Files: `plugin/skills/accept-paper-swarm-{outline-planner,draft-writer,draft-checker,latex-typesetter,latex-checker,sim-critic,critic-checker,paper-reviser,revision-checker}/SKILL.md`
  - Verify: `npm run validate`
- [ ] **T5 (P1, human: ~12h / CC: ~25min)** — `scripts/scaffold.mjs`, `tests/**`, `README.md`, `ARCHITECTURE.md`, `package.json` — Adapt scaffold (`EXCLUDE_TOP` + `.gitignore`), update bilingual docs to v1.0.0, and implement 100% test suite across all 55 state-matrix cells
  - Surfaced by: Test & Distribution Review — `scripts/scaffold.mjs:32`, `tests/template-plugin.test.mjs:319`
  - Files: `package.json`, `README.md`, `ARCHITECTURE.md`, `scripts/scaffold.mjs`, `tests/template-plugin.test.mjs`, `tests/ownership-and-stop-gate.test.mjs`, `tests/paper-tools-cli.test.mjs`, `tests/collaboration-and-state.test.mjs`
  - Verify: `npm run validate && npm test`

### NOT in scope (Explicit v2.0.0 Deferrals)
- **Post-submission reviewer rebuttal & response letters**: Real external peer-review parsing, point-by-point response letters, and `latexdiff` tracked-changes compilation are deferred to `v2.0.0` to keep `v1.0.0` 100% focused on pre-submission manuscript creation.
- **Automated GPU training / new experiment execution**: Running new training jobs belongs to sibling plugin `eureka-research-swarm`; `accept-paper-swarm` strictly reads existing code, logs, and CSVs without fabricating or re-training models.

### Completion summary
- Step 0: Scope Challenge — scope accepted as-is (pre-submission boundary locked; legacy Rebuttal strings slated for cleanup)
- Reality rows: 7/7 applicable rows emitted, 0 unverified premises
- Architecture Review: 4 issues found & resolved in spec (`stop-gate` `swarm_wait` bypass, concurrent `.bib` shard write race, `validate-plugin` personal-path regex trap, non-`lit` `.bib` copy rule)
- Code Quality Review: 2 issues found & resolved (`PAPER_SWARM_ROLES` single source of truth, `scaffold.mjs` `EXCLUDE_TOP` & `.gitignore` handling)
- Test Review: diagram produced, 14 gaps identified and mapped to T1–T5 & 55 `gstack-state-matrix` cells
- Performance Review: 1 issue prevented (`O(N+M)` rolling hash mandated for `>=10-gram` scan, `<5ms` hook fast-path preserved)
- Failure modes: 0 silent critical gaps remaining
- Unresolved decisions: 0 in this review
- Parallelization: 4 parallel developer lanes (`be-dev-1..4`), 0 file overlaps

---

## 7. `v1.1.0` · Flow 1 (`bib-verification`) 架构增量契约章节

### 7.0 Scope Challenge、现实核验（Reality Check）与二次形态设计比选（Design-Twice）

1. **Scope Challenge & 零破坏架构边界**：
   - **不新增第 18 个专职角色**：维持 `PAPER_SWARM_ROLES`（17 角色）与 `lib-swarm-scope.mjs` / `pre-tool-write.mjs` / `stop-gate.mjs` 的 5 条对称零信任内核硬不变量 100% 稳定。
   - **兼容现有 155 项单测铁律**：所有新增 CLI 选项均以 `v1.0.0` 行为作为默认回退（如 `--style google-scholar`、`--key-policy google-scholar`、`--upgrade-preprints auto`）；针对现有 `tests/paper-tools-cli.test.mjs:511` 卡片 fixture 未显式写 `retraction_checked` 的现实，锁定精确兼容门禁（见 `7.2.4`）。

2. **Reality Check（`v1.1.0` Tier-1 代码实证回执）**：

| Premise / Check | Claim | Receipt (`file:line`) | Verdict |
| :--- | :--- | :--- | :--- |
| CLI Bug #1：发表版署名被跳过 | `upgradeFromMetadata()` 在原条目已有 `author`/`title` 时直接 `continue`，丢弃卡片核准的发表版署名与标题 | `plugin/hooks/paper-tools-cli.mjs:743-745` | VERIFIED |
| CLI Bug #2：预印本漏检与 `10.48550` 反向污染 | `isArxivEntry()` 仅查 `/arxiv\|\bcorr\b/i`，漏检 `10.48550` DOI、SSRN/bioRxiv、纯 `eprint`；`mergeMissing()` 会把预印本 DOI 拷入无 DOI 正式会议条目 | `plugin/hooks/paper-tools-cli.mjs:684-693,754-758` | VERIFIED |
| CLI Bug #3：存量断引与冒号 Key 拦截 | `bibCanonicalize()` 强制重写 GS Key 并按字母排序；`DBLP:conf/...` 含冒号 Key 写卡会撞 Windows 非法文件名及 `hasWindowsAdsStream` | `plugin/hooks/paper-tools-cli.mjs:78,888-898,1034` | VERIFIED |
| 上下文提取与 `\supercite` 缺口 | `CITE_CMD_RE` 缺 `\supercite/\smartcite/\cites`；`extractCitations()` 仅返回 `{ key, line }`，不递归展开主文件 `\input/\include` | `plugin/hooks/paper-tools-cli.mjs:958-959,978-991` | VERIFIED |
| 存量 `v1.0.0` 单测 fixture 兼容性 | 现有 `bib-audit` 单测 `card()` 辅助函数仅含 `cite_key, verified_status, evidence_depth, evidence_quotes`，不含 `retraction_checked` | `tests/paper-tools-cli.test.mjs:511-530` | VERIFIED |

```text
REALITY: premise-table pass 5/5 v1.1.0 Flow-1 defects & baseline interfaces verified against live code unverified=0 plugin/hooks/paper-tools-cli.mjs:743
REALITY: already-done pass git log confirms citation-map, lit-lookup, 0.6 style inference and 3 bug fixes are not yet implemented plugin/hooks/paper-tools-cli.mjs:1828
REALITY: surface-check pass Existing 6 CLI subcommands, parseSafeFlags, and 155 baseline unit tests verified plugin/hooks/paper-tools-cli.mjs:1844
REALITY: binding-decisions pass User approved all 3 recommended Flow-1 policies (auto/suggest preprints, GS/0.6-infer+preserve-keys, .bib.bak+read-only manuscript) docs/specs/accept-paper-swarm-spec.md:328
REALITY: numbers pass 8 total CLI subcommands [measured: §7.2], 5 preprint signal classes [measured: §7.1.2], 10 strictFields vs 5 ignoredDiffPatterns [measured: §7.2.3], 5-state conservation = N [measured: §7.2.4] docs/specs/accept-paper-swarm-spec.md:360
REALITY: deferred-asks pass External MySQL reference-harvest schema & paid 330GB/$0.01 OpenAlex content cache explicitly excluded docs/specs/accept-paper-swarm-spec.md:386
REALITY: pr-count pass Single cohesive v1.1.0 wave partitioned into 3 zero-overlap developer shards (be-dev-5..7) .gstack/swarm-ownership.json:1
```

3. **二次形态设计比选（Two Shapes Before One）**：
   - **候选形态 A（串行 Prompt 移植型）**：照搬旧版 `bib-verification-plan.prompt.md`，让总控或专职规划 Agent 用大模型肉眼通读 `.bib` 与多章 `.tex` 手拼 `00_entry_index.md`、`00_citation_map.md`，再让 Worker 逐批串行编辑同一个 `.bib`。
     - *否决原因*：100 条文献耗费大量 Token 与 40+ 分钟串行等待，易漏扫 `\input` 子文件、心算错 `0.6` 比例、手改损坏 BibTeX 花括号，且触发 *Shallow module* 与 *Split ownership* 红旗。
   - **候选形态 B（确定性 AST 引擎 + 分片无锁卡片原子归并型 — 选定方案）**：
     - 将条目索引、5 类预印本检测、`0.6` 主导风格推断、递归 `\input` 引用前后 2 句摘录与工作量均衡分片全部下沉至零依赖 `paper-tools-cli.mjs citation-map`（`< 100ms`，0 Token）；
     - 将 OpenAlex 倒排摘要解码、URL 内嵌 DOI 提取与四要素唯一匹配打分封装进 `paper-tools-cli.mjs lit-lookup`；
     - 多路 `lit-researcher-1..K` 并发仅写各自安全编码的 `cards/<safeFile>.json`，由双模式 `bib-canonicalize` 原子输出 `.bib`，由 `bib-audit` 硬校验五态数学守恒。接口极窄、隐藏复杂度极深，八大架构红旗 0 触发。

---

### 7.1 `plugin/hooks/paper-tools-cli.mjs` 三处历史 Bug 修复精确契约

#### 7.1.1 Bug Fix #1：`upgradeFromMetadata` 覆盖发表版完整 `author`（名单+顺序）与 `title`
- **根因定位**：`paper-tools-cli.mjs:743-745` 原逻辑在 `e.fields.get('author')` 或 `e.fields.get('title')` 非空时直接 `continue` 跳过，导致预印本转正式版后仍残留旧 arXiv 的错误作者名单、错误共一顺序或旧标题。
- **修复契约**：
  ```js
  export function upgradeFromMetadata(e, md, { verifiedStatus = '', upgradePreprints = 'auto', explicitPreprintIntent = false } = {})
  ```
  1. 预印本判定条件从旧 `isArxivEntry(e)` 升级为 `isPreprintEntry(e) || e.type === 'misc' || e.type === 'unpublished' || Boolean(md?.original_arxiv_id)`。
  2. 若 `explicitPreprintIntent === true`（正文显式特指引用预印本版本），则跳过条目类型升格，保留预印本属性。
  3. 当满足升格条件（`FORMAL_TYPES.has(type) && Boolean(md?.venue)`，且 `upgradePreprints === 'auto'`）时：
     - 清除预印本专属残留字段：`eprint`、`archiveprefix`、`primaryclass`、`eprinttype`；若 `note`/`journal`/`howpublished` 命中预印本信号关键词则一并清除；若 `url` 指向预印本域名（`arxiv.org`、`ar5iv.org`、`*rxiv.org`、`ssrn.com`）则清除；**若原 `doi` 满足 `isPreprintDoi(oldDoi)`（如 `10.48550/arXiv...`、`10.1101/...`）且 `md.doi` 未提供正式出版物 DOI，必须删除该预印本 `doi`！**
     - **强制覆盖署名与标题**：只要 `formal.fields.get('author')` 非空（即卡片 `md.authors` 提供了核准的发表版完整作者数组或字符串），**无条件覆盖** `e.fields.set('author', formal.fields.get('author'))`；只要 `formal.fields.get('title')` 非空，**无条件覆盖** `e.fields.set('title', formal.fields.get('title'))`（彻底删除原第 `743-744` 行的两个 `continue` 跳过语句！）。

#### 7.1.2 Bug Fix #2：5 类预印本全信号识别（`detectPreprintSignals` / `isPreprintEntry`）与防 `10.48550` 反向污染
- **新增并导出纯函数**：
  ```js
  export function isPreprintDoi(doi)
  export function detectPreprintSignals(entry)
  export function isPreprintEntry(entry)
  export function extractArxivId(entryOrCard)
  ```
  *(同时保留 `export function isArxivEntry(entry)` 向下兼容，内部同步补齐对 `10.48550/` DOI 与 `^\d{4}\.\d{4,5}(?:v\d+)?$` 纯数字 `eprint` 的识别。)*
- **`detectPreprintSignals(entry)` 精确返回值与 5 类信号判定表**：
  - 返回结构：`{ isPreprint: boolean, provider: 'arxiv' | 'biorxiv' | 'medrxiv' | 'ssrn' | 'chemrxiv' | 'researchsquare' | 'other' | null, signals: string[] }`（其中 `isPreprint = signals.length > 0`）。
  - **信号类 1（`type_unpublished` / `type_misc`）**：`entry.type === 'unpublished'` 记 `'type_unpublished'`；`entry.type === 'misc'` 且无正式非预印本 `journal`/`booktitle`（且无非预印本正式出版物 `doi`）时记 `'type_misc'`。
  - **信号类 2（`venue_or_note_keyword`）**：`journal`、`booktitle`、`howpublished`、`note`、`series` 任一字段匹配线性正则 `/\b(?:arxiv|corr|preprint|biorxiv|medrxiv|chemrxiv|techrxiv|ssrn|research\s*square|working\s+paper)\b/i`。
  - **信号类 3（`eprint_fields`）**：`eprint`、`archiveprefix`、`primaryclass`、`eprinttype` 任一字段非空。
  - **信号类 4（`preprint_doi` — `isPreprintDoi(doi)`）**：归一化裸 DOI 匹配 `/^(?:10\.48550\/|10\.1101\/|10\.2139\/ssrn|10\.26434\/|10\.21203\/)/i`。
  - **信号类 5（`preprint_url`）**：`url` 或 `howpublished` 指向 `arxiv.org`、`ar5iv.org`、`ssrn.com`、`biorxiv.org`、`medrxiv.org`、`chemrxiv.org`、`techrxiv.org`、`researchsquare.com`（且无非预印本正式 `journal`/`booktitle`）。
- **`mergeMissing(winner, loser)` 防反向污染硬红线**：
  - 当 `!isPreprintEntry(winner)`（正式会议/期刊版）且 `isPreprintEntry(loser)`（同篇预印本）归并时：
    1. **严禁**将 `isPreprintDoi(loser.fields.get('doi'))`（例如 `10.48550/arXiv.2305.14314` 或 `10.1101/...`）拷入 `winner.fields`！无 DOI 的 NeurIPS / ICLR / ICML `@inproceedings` 升格后 `doi` 必须保持为空（不写假/预印本 DOI）。
    2. **严禁**将指向预印本域名的 `loser.fields.get('url')` 拷入 `winner.fields`。
  - **跨版本同篇匹配增强**：在非 `--preserve-keys` 模式下，除按正式 DOI 与 `normalizeTitleKey + year` 去重外，若两条记录的 `extractArxivId(...)`（提取自 `metadata.original_arxiv_id`、`eprint`、`10.48550/arXiv.<id>` 或 `arxiv.org/abs/<id>`，去版本号 `v\d+` 后小写比较）相同，即使正式版微调了标题或跨年发表，也确定性识别为同一篇作品并保留正式发表版！

#### 7.1.3 Bug Fix #3：`cardFilenameForKey(citeKey)` 安全文件名编码（兼容 `DBLP:` 冒号/斜杠 Key 与 Windows ADS 守卫）
- **导出纯函数签名**：
  ```js
  export function cardFilenameForKey(citeKey)
  ```
- **精确编码算法（100% 确定性、防碰撞、跨平台安全）**：
  1. 校验输入：`citeKey` 须为非空字符串且不含 `\0`（否则抛 `PaperToolsError(..., 2)`），去首尾空白得 `k`。
  2. **常规直通路径（100% 兼容存量卡片）**：若 `k` 同时满足：
     - `/^[A-Za-z0-9._-]+$/.test(k)` 且 `k !== '.'` 且 `k !== '..'` 且 `k.length <= 120`；
     - 不匹配 Windows 保留设备名 `/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\..*)?$/i`；
     - `!FORBIDDEN_OBJECT_KEYS.has(k)`；
     则直接返回 `${k}.json`（例如 `vaswani2017attention.json`）。
  3. **特殊字符安全转义路径（针对 `DBLP:conf/iclr/KipfW17`、`smith/2024:gnn`、超长 Key 等）**：
     - 将所有非 `[A-Za-z0-9._-]` 连续字符替换为单个 `_`，裁去首尾 `[._-]+`，截取前 `80` 字符作为可读前缀 `prefix`（若为空或命中 Windows 保留设备名则回退为 `'key'`）；
     - 计算 `hash10 = crypto.createHash('sha256').update(k, 'utf8').digest('hex').slice(0, 10)`；
     - 返回 `${prefix}__${hash10}.json`（不含任何 `:`、`/`、`\`、`..`，100% 通过 `resolveInsideWorkspace` 与 `hasWindowsAdsStream`！）。
  4. **读写契约**：卡片 JSON 内部字段 `"cite_key"` 始终原样存储未转义的原始 Key（如 `"DBLP:conf/iclr/KipfW17"`）；`loadCards(cardsAbs)` 优先按 `card.cite_key`（回退 `stem`）构建 `Map<string, CardRecord>`（绝不使用普通对象字面量索引，彻底免疫原型污染）。

---

### 7.2 `paper-tools-cli.mjs` 新增与升级子命令精确签名及返回 JSON Schema

- **子命令注册表升级（共 8 个）**：
  ```js
  export const SUBCOMMANDS = Object.freeze([
    'init-workspace',
    'bib-canonicalize',
    'bib-audit',
    'citation-map',
    'lit-lookup',
    'template-probe',
    'log-audit',
    'manuscript-lint',
  ]);
  ```
- **`runCli(argv)` 同步/异步兼容约定**：对除 `'lit-lookup'` 外的其余 **7 个纯本地同步子命令**，`runCli(argv)` 保持**同步返回** `{ exitCode, output, pretty?, raw? }`，确保任何进程内同步调用 `runCli(...)` 的测试零破坏；当 `cmd === 'lit-lookup'` 时返回 `Promise<{ exitCode, output, pretty? }>`，`isMain` 入口通过 `Promise.resolve(runCli(process.argv.slice(2)))` 统一处理。

#### 7.2.1 新增子命令：`citation-map` / `export function citationMap(options)` + `export function inferBibStyle(...)`
- **CLI 命令格式**：
  ```bash
  node "<plugin-root>/hooks/paper-tools-cli.mjs" citation-map [--cwd <dir>] \
    --bib <path> [--tex <file-or-dir[,...]> | --manuscript <file-or-dir[,...]>] \
    [--out-dir <dir>] [--context-sentences 2] [--dominance-threshold 0.6] [--batch-size 15] [--pretty]
  ```
- **ESM 导出签名**：
  ```js
  export function inferBibStyle(entries, rawBibText = '', { dominanceThreshold = 0.6 } = {})
  export function citationMap({
    bibPath,
    texPaths,             // string | string[] | undefined (CLI 接受 --tex, --tex-dir, --manuscript 别名)
    manuscriptPath,       // texPaths 的可选别名
    outDir,               // 可选；传入时在 outDir 下原子落盘 4 个标准产物文件
    contextSentences = 2,
    dominanceThreshold = 0.6,
    batchSize = 15,
    cwd,
  } = {})
  ```
- **核心确定性算法契约**：
  1. **递归子文件展开与防穿越/防死循环安全锁（CSO 硬要求）**：
     - 若未传 `texPaths`/`manuscriptPath`（或为空），优雅降级为纯 `.bib` 索引模式（`manuscriptPresent: false`，不报错退出）。
     - 若传入 `.tex` 单文件（如 `main.tex`），在剥离 `%` 注释后递归解析 `\input{...}`、`\include{...}`、`\subfile{...}`（省略后缀时自动补 `.tex`）：
       - 每个被引入子路径必须相对于主 `.tex` 所在目录（或 `cwd`）解析，并强制通过 `resolveInsideWorkspace(subPath, cwd, '\\input')` 校验（越出 `cwd` 或命中 NTFS ADS 直接抛 `PaperToolsError` 退出码 `2` 阻断！）；
       - 维护 `visitedRealPaths = new Set()`（存 `resolveDeepestRealPath(abs)`）及最大递归深度 `maxIncludeDepth = 16`：遇到环路（如 `a.tex` 与 `b.tex` 互相 `\input`）时自动跳过已访问节点并在 `warnings[]` 记录环路提示，严禁死循环栈溢出；子文件不存在时记入 `warnings[]` 继续扫描其余文件。
     - 若传入目录，扫描目录下全部 `.tex` / `.md`（若目录中存在含 `\documentclass` 或 `\begin{document}` 的主 `.tex`，优先按主文件 `\input` 拓扑顺序排列，再补齐同目录其余未被引用的 `.tex`）。
     - 同时支持 `.md` / `.markdown` 正文：识别 Pandoc 引用 `[@key1; @key2]` 与数字角标 `[1]`、`[3, 5]`、`[7-9]`/`[7–9]`（按 `.bib` 条目 1-based 序号映射回 Key）。
  2. **13+ 种引用命令全覆盖与 `\cref/\Cref` 显式排除（同步升级全局 `extractCitations`）**：
     - 匹配标准与 `natbib` 命令：`\cite`, `\citet`, `\citep`, `\citealp`, `\citealt`, `\citeauthor`, `\citeyear`, `\citeyearpar`, `\citenum`, `\nocite`（含首字母大写 `\Cite`, `\Citet`, `\Citep`, `\Citealp`, `\Citealt`, `\Citeauthor` 及星号 `*` 变体）；
     - 匹配 `biblatex` 单组命令：`\autocite`, `\parencite`, `\textcite`, `\footcite`, `\supercite`, `\smartcite`（含首字母大写 `\Autocite`, `\Parencite`, `\Textcite`, `\Footcite`, `\Supercite`, `\Smartcite` 及星号 `*` 变体）；
     - 匹配 `biblatex` 多组命令：`\cites`, `\parencites`, `\textcites`, `\autocites`, `\supercites`, `\smartcites`, `\footcites`（含首字母大写变体，线性扫描其后连续的 `(?:\[[^\]]*\]\s*){0,2}\{([^}]*)\}` 参数组，零回溯风险）；
     - **硬排除**：`\cref`, `\Cref`, `\ref`, `\eqref`, `\autoref`, `\pageref`, `\label` **严禁**被识别为文献引用！
  3. **前后 `±contextSentences`（默认 `2`）原话摘录与三大高危标记**：
     - 段落内分句时保护常见学术缩写（`et al.`, `e.g.`, `i.e.`, `Fig.`, `Figs.`, `Tab.`, `Sec.`, `Eq.`, `Eqs.`, `vs.`, `cf.`, `Dr.`, `Prof.`, `No.`, `Vol.`, `pp.`, `al.`）与小数点不误切；逐字保留所在句 `sentence` 与 `[idx - contextSentences .. idx + contextSentences]` 窗口原话 `context`。
     - 计算单次引用的风险标记：
       - `hasQuote: boolean`：所在句（或紧邻引语前句）含双引号引语 `"..."`（`>= 8` 字符）、中文/弯引号 `“…”`、LaTeX 引号 `` ``...'' `` 或 `\enquote{...}` / `quote` 环境；
       - `hasNumber: boolean`：所在句剥离 `\cite*{...}`、图表公式编号（`Fig. 1`, `Table 2`, `Sec. 3.1`, `Eq. (4)`）与 4 位年份后，仍含归因数字/指标（百分比 `\d+(?:\.\d+)?\s*\\?%`、带小数实验值 `\b\d+\.\d+\b`、倍率 `\b\d+(?:\.\d+)?\s*(?:x|\\times)\b`、或带 `pp / dB / ms / FPS / BLEU / ROUGE / F1 / mAP` 的定量数值）；
       - `multiKey: boolean`：同一引用命令括号组内含 `>= 2` 个不同 Key（同时记录 `coCitedKeys: string[]`）；
       - `explicitPreprintIntent: boolean`：引用上下文显式提及 `/\b(?:arxiv|preprint|biorxiv|medrxiv|ssrn|working\s+paper)\b/i`。
  4. **`inferBibStyle`（`dominanceThreshold = 0.6`）主导格式推断契约**：
     - 遍历原 `.bib` 条目统计各维度占比，占比 `>= dominanceThreshold`（默认 `0.6`）锁为主导值，`< 0.6` 记 `'mixed'`（保留各条目原貌）：
       ```json
       {
         "dominanceThreshold": 0.6,
         "indent": "  ",
         "equalsSpacing": "spaced",
         "valueDelimiter": "braces",
         "trailingComma": false,
         "authorNameStyle": "last_first",
         "authorGivenNameStyle": "full",
         "journalNameStyle": "full",
         "fieldOrderByType": { "article": ["author", "title", "journal", "year", "volume", "number", "pages", "doi"] }
       }
       ```
       （其中 `indent`: `'  ' | '    ' | '\t' | 'mixed'`；`equalsSpacing`: `'spaced' | 'compact' | 'mixed'`；`valueDelimiter`: `'braces' | 'quotes' | 'mixed'`；`authorNameStyle`: `'last_first' | 'first_last' | 'mixed'`；`authorGivenNameStyle`: `'full' | 'initials' | 'mixed'`；`journalNameStyle`: `'full' | 'abbreviated' | 'mixed'`）。
  5. **落盘文件（当指定 `--out-dir` 时）与返回 JSON Schema**：
     - 原子写入 4 个文件：`entry-index.json`、`00_entry_index.md`、`citation-map.json`、`00_citation_map.md`。
     - 返回 JSON：
       ```json
       {
         "ok": true,
         "bibPath": "inputs/refs.bib",
         "manuscriptPresent": true,
         "scannedFiles": ["main.tex", "sections/intro.tex"],
         "entryCount": 42,
         "citedKeyCount": 38,
         "uncitedKeys": ["zombie2021foo"],
         "danglingKeys": [],
         "totalCiteOccurrences": 94,
         "identifierCoverage": { "doi": 30, "url": 6, "eprint": 4, "isbn": 1, "none": 1, "total": 42 },
         "preprintKeys": ["smith2024arxiv"],
         "missingDoiPublishedKeys": ["vaswani2017attention"],
         "duplicateDoiUrlKeys": ["he2016deep"],
         "entries": [
           {
             "index": 1,
             "key": "vaswani2017attention",
             "cardFile": "vaswani2017attention.json",
             "type": "inproceedings",
             "line": 1,
             "title": "Attention Is All You Need",
             "firstAuthor": "vaswani",
             "year": "2017",
             "venue": "Advances in Neural Information Processing Systems",
             "doi": "",
             "preferredIdentifier": "url",
             "preprint": { "isPreprint": false, "provider": null, "signals": [] },
             "hasDuplicateDoiUrl": false,
             "needsDoiLookup": true,
             "citedCount": 4
           }
         ],
         "inferredStyle": { "...": "see item 4 above" },
         "byKey": {
           "vaswani2017attention": {
             "citedCount": 4,
             "mustEscalateFullText": true,
             "explicitPreprintIntent": false,
             "occurrences": [
               {
                 "occurrenceIndex": 1,
                 "file": "sections/intro.tex",
                 "line": 28,
                 "command": "\\citep",
                 "sentence": "Prior work achieves 28.4 BLEU on WMT14 \\citep{vaswani2017attention, gehring2017convolutional}.",
                 "context": "Prev2. Prev1. Prior work achieves 28.4 BLEU on WMT14 \\citep{vaswani2017attention, gehring2017convolutional}. Next1. Next2.",
                 "hasQuote": false,
                 "hasNumber": true,
                 "multiKey": true,
                 "coCitedKeys": ["vaswani2017attention", "gehring2017convolutional"],
                 "explicitPreprintIntent": false
               }
             ]
           }
         },
         "shards": [
           {
             "shardIndex": 1,
             "shardId": "lit-researcher-1",
             "keys": ["..."],
             "preprintKeys": ["..."],
             "mustReadFullTextKeys": ["vaswani2017attention"],
             "uncitedKeys": ["..."],
             "estimatedWeight": 26
           }
         ],
         "writtenFiles": ["entry-index.json", "00_entry_index.md", "citation-map.json", "00_citation_map.md"],
         "errors": [],
         "warnings": []
       }
       ```
       *(注意：`byKey` 字典在构造时必须使用 `Object.create(null)` 并过滤 `FORBIDDEN_OBJECT_KEYS`！)*

#### 7.2.2 新增子命令：`lit-lookup` / `export async function litLookup(options)` 与离线纯函数导出
- **CLI 命令格式**：
  ```bash
  node "<plugin-root>/hooks/paper-tools-cli.mjs" lit-lookup [--cwd <dir>] \
    [--doi <doi-or-url>] [--arxiv <arxiv-id>] [--title "<title>"] [--author "<first-author>"] [--year <YYYY>] \
    [--timeout-ms 10000] [--mailto "<email>"] [--pretty]
  ```
- **必须导出的 5 个离线纯函数 + 1 个在线异步函数**：
  ```js
  export function reconstructOpenAlexAbstract(invertedIndex)
  export function extractEmbeddedDoiFromUrl(url)
  export function stripBareDoi(rawDoi)
  export function scoreBibliographicMatch(query, candidate)
  export function sanitizeExternalUrl(rawUrl)
  export async function litLookup({
    doi,
    arxivId,
    title,
    author,
    year,
    timeoutMs = 10000,
    mailto = 'accept-paper-swarm@example.org',
    fetchImpl = globalThis.fetch,
  } = {})
  ```
- **纯函数精确行为规范**：
  1. `reconstructOpenAlexAbstract(invertedIndex)`：输入非普通对象或空对象返回 `""`；忽略 `FORBIDDEN_OBJECT_KEYS`；校验位置索引为整数且 `0 <= p <= 100000`；将每个词元按全部出现位置写入 `tokens[p] = word`（完整保留原词附带的标点符号及同一词在多个下标的重复出现），过滤空槽后以单空格拼接返回。
  2. `extractEmbeddedDoiFromUrl(url)`：
     - **ScienceDirect `/pii/` 禁猜红线**：凡 URL 匹配 `/\/science\/article\/(?:abs\/)?pii\/S?[0-9X-]+/i` 且不含显式 `10.\d{4,9}/` 段，必须直接返回 `null`（严禁把 PII 号拼成假 DOI！）；
     - 从 Springer / ACS / PNAS / IEEE / Nature / Wiley / `doi.org` 等 URL 提取 `10.\d{4,9}/...`，解码 `%2F`/`%28`/`%29`，剥除路径后缀 `/full`、`/html`、`/pdf`、`.pdf` 及末尾句读符 `[.,;]`，同时**配平保护合法括号后缀**（如 `10.1002/(SICI)1097-0142(19990101)85:1<1::AID-CNCR1>3.0.CO;2-P` 或 `10.1016/S0140-6736(20)30183-5`）。
  3. `stripBareDoi(rawDoi)`：剥离 `^https?:\/\/(?:dx\.)?doi\.org\/`i 与 `^doi:\s*`i 外壳，解码百分号编码，保留原 suffix 合法括号与大小写；若结果不匹配 `/^10\.\d{4,9}\/\S+$/` 返回 `""`。
  4. `scoreBibliographicMatch(query, candidate)`：
     - 输入 `query = { title, author, authors, year, venue }` 与 `candidate = { title, author, authors, year, venue, doi }`；
     - 归一化比对时自动消除 **5 类 `ignoredDiffPatterns`**（大小写风格、`--`/`–` vs `-`、`{WORD}` 花括号、`and` vs `;`、末尾标点）；
     - 返回 `{ score: number, confidentUniqueMatch: boolean, titleScore: number, authorMatch: boolean, yearDiff: number | null, reasons: string[] }`：要求 `titleScore >= 0.90`、第一作者姓氏匹配（若 `query` 提供了作者）、年份差 `<= 1`（兼容预印本/Online-First 与正式卷期跨年）时 `confidentUniqueMatch = true`。多候选列表筛选时，仅当最高分候选 `confidentUniqueMatch === true` 且次高分不同作品候选 `< 0.80` 时才采信，否则归入 `ambiguousCandidates[]` 宁缺毋滥！
  5. **安全护栏（CSO 硬要求 — 协议白名单、防 SSRF、外链剥离 `OPENALEX_API_KEY`）**：
     - 仅允许请求 `https:`（及公开学术源受控 `http:` 跳转），硬拦截 `file:`、`ftp:`、`data:`、`javascript:` 及任何内网/回环/链路本地地址（`localhost`、`127.*`、`0.0.0.0`、`10.*`、`172.16.0.0/12`、`192.168.*`、`169.254.*`、`[::1]`、`fc00::/7`、`fe80::/10`）；
     - `process.env.OPENALEX_API_KEY` **仅允许在请求主机名严格等于 `api.openalex.org` 时附加**；使用 `redirect: 'manual'` 跟随重定向或构造任何返回的外部链接（`sanitizeExternalUrl`）时，**必须剥离 `api_key` 查询参数与 `Authorization` 请求头**，返回 JSON 与错误信息中绝对零密钥残留！

#### 7.2.3 升级子命令：`bib-canonicalize` / `export function bibCanonicalize(options)`
- **CLI 命令格式**：
  ```bash
  node "<plugin-root>/hooks/paper-tools-cli.mjs" bib-canonicalize [--cwd <dir>] \
    --bib <path> [--cards-dir <dir>] [--out <path> | --in-place] \
    [--bare-doi | --no-bare-doi] [--dedupe-doi-url | --no-dedupe-doi-url] \
    [--preserve-keys] [--preserve-order] [--style <google-scholar|infer>] \
    [--upgrade-preprints <auto|suggest>] [--backup] [--citation-map <path>] [--pretty]
  ```
- **导出常量与函数签名**：
  ```js
  export const STRICT_FIELDS = Object.freeze([
    'title', 'author', 'journal', 'booktitle', 'year', 'volume', 'number', 'pages', 'doi', 'publisher',
  ]);
  export const IGNORED_DIFF_PATTERNS = Object.freeze([
    'title_case_style', 'page_dash_style', 'brace_protection', 'author_separator', 'trailing_punctuation',
  ]);
  export function bibCanonicalize({
    bibPath,
    cardsDir,
    outPath,
    inPlace = false,
    bareDoi = true,               // 默认开启：剥离 https://(dx.)doi.org/ 与 doi: 外壳，保留合法尾部括号，绝不转义 _ 或 &
    dedupeDoiUrl = true,          // 默认开启：仅删除与同条目 doi 等价的 doi.org 解析 url，保留 OpenReview/GitHub/PDF 等非 DOI URL
    preserveKeys = false,         // true: 100% 保留原 Citation Key，不重写 GS Key，同篇异名 Key 输出 duplicateKeyAliases[] 不删条目
    preserveOrder = false,        // true: 100% 保留原 .bib 条目顺序（仅存在于新卡片的条目追加在末尾）
    style = 'google-scholar',     // 'google-scholar' | 'infer'（按 inferBibStyle 0.6 阈值推断缩进、包裹符、等号空格、字段序、作者/刊名风格）
    dominanceThreshold = 0.6,
    upgradePreprints = 'auto',    // 'auto' | 'suggest'（suggest 保留原 @misc/@unpublished 类型，输出 preprintUpgradeSuggestions[]）
    backup = false,               // true 且写出目标文件已存在时，先原子备份为 <target>.bak（经 resolveInsideWorkspace 校验）
    citationMapPath,              // 可选：读取 explicitPreprintIntent 保护正文特指预印本的条目
    cwd,
  } = {})
  ```
- **返回 JSON Schema（100% 兼容 `v1.0.0` 原字段并扩展双账本）**：
  ```json
  {
    "ok": true,
    "entryCount": 42,
    "deduplicatedCount": 0,
    "upgradedFromArxivCount": 4,
    "protectedTokensCount": 15,
    "bareDoiNormalizedCount": 11,
    "dedupedDoiUrlCount": 8,
    "substantiveFixes": [
      { "key": "kipf2017semisupervised", "field": "author", "before": "Kipf, Thomas N.", "after": "Kipf, Thomas N. and Welling, Max", "reason": "verified_published_reconciliation" }
    ],
    "formattingNormalizations": [
      { "key": "he2016deep", "kind": "bare_doi", "detail": "stripped https://doi.org/ prefix" },
      { "key": "he2016deep", "kind": "dedupe_doi_url", "detail": "removed duplicate https://doi.org/10.1109/CVPR.2016.90 url" }
    ],
    "preprintUpgradeSuggestions": [
      {
        "key": "DBLP:journals/corr/VaswaniSPUJGKP17",
        "fromType": "misc",
        "toType": "inproceedings",
        "venue": "Advances in Neural Information Processing Systems",
        "year": "2017",
        "doi": "",
        "suggestedBibtex": "@inproceedings{DBLP:journals/corr/VaswaniSPUJGKP17,\n  ...\n}"
      }
    ],
    "duplicateKeyAliases": [],
    "inferredStyle": null,
    "keyMap": {},
    "outputPath": "work/04-literature/references.bib",
    "backupPath": "inputs/refs.bib.bak",
    "syncedCards": [],
    "errors": [],
    "warnings": []
  }
  ```

#### 7.2.4 升级子命令：`bib-audit` / `export function bibAudit(options)`
- **CLI 命令格式**：
  ```bash
  node "<plugin-root>/hooks/paper-tools-cli.mjs" bib-audit [--cwd <dir>] \
    --bib <path> [--cards-dir <dir>] [--tex-dir <file-or-dir>] \
    [--key-policy <google-scholar|preserve>] [--citation-map <citation-map.json>] \
    [--strict-arxiv] [--forbid-uncited] [--require-retraction-check] [--pretty]
  ```
- **ESM 导出签名**：
  ```js
  export function bibAudit({
    bibPath,
    cardsDir,
    texDir,
    keyPolicy = 'google-scholar',    // 'google-scholar' (默认) | 'preserve' (放行 DBLP:conf/... 等任意合法非空 BibTeX Key)
    citationMapPath,                 // 可选：citation-map.json 路径（或内联对象 citationMap）
    citationMap: inlineCitationMap,  // 可选：直接传内存 citationMap 结果对象供单测直调
    strictArxiv = false,
    forbidUncited = false,
    requireRetractionCheck = false,
    cwd,
  } = {})
  ```
- **新增核查门禁与精确兼容契约**：
  1. **`--key-policy preserve`**：放行符合 BibTeX 语法的非空自定义 Key（如 `DBLP:conf/iclr/KipfW17`、`Vaswani2017`、`he_2016`）；标题未加花括号缩写在 `preserve` 下记为 `warnings[]`（在默认 `google-scholar` 下仍为 `errors[]`）；同文件重复定义相同 Key（`duplicateKeys`）始终为阻断 `errors[]`，而异名同篇（`duplicateWorks`）在 `preserve` 下记为 `warnings[]`（配合 `--preserve-keys` 防断引）。
  2. **5 类预印本全信号审计**：使用 `detectPreprintSignals(e)` 输出结构化 `preprintEntries: [{ key, provider, signals }]`，同时保留 `arxivPreprints: string[]` 兼容字段；卡片标记 `arxiv_only_confirmed: true`、`preprint_only_confirmed: true` 或 `preprint_intent_in_text: true` 时免除告警。
  3. **裸 DOI 与重复 DOI-URL 检查**：若 `doi` 字段仍含 `https://(dx.)doi.org/` 或 `doi:` 前缀，记入 `nonBareDois[]` 与 `formatViolations[]` 并推入 `errors[]`；若 `url` 与同条目 `doi` 重复，记入 `duplicateDoiUrls[]` 与 `warnings[]`（`--citation-map` 专项收口时推入 `errors[]`）；同时返回 `identifierCoverage`。
  4. **撤稿核查硬门禁（`retractedEntries[]`）**：
     - 凡卡片 `is_retracted === true` 或 `verified_status === 'RETRACTED'` → **在任何模式下无条件推入 `retractedEntries[]` 与阻断 `errors[]`**！
     - 凡卡片 `retraction_checked === false`（显式为假） → **无条件推入阻断 `errors[]`**！
     - 当卡片 `retraction_checked === undefined` 时：若传入了 `--require-retraction-check` 或 `--citation-map` 则推入阻断 `errors[]`；在未传这两个参数的 `v1.0.0` 旧式调用下仅推入 `warnings[]`（确保 `tests/paper-tools-cli.test.mjs:519` 等原 155 项单测 100% 绿灯无回归！）。
  5. **`--citation-map` 联动核查：全文升级硬门禁 + 反幻觉校验 + 五态数学守恒**：
     - **`hasQuote / hasNumber` 必配 `full_text` 硬门禁（`fullTextEscalationViolations[]`）**：对 `citationMap.byKey[key]` 中任一引用点命中 `hasQuote === true` 或 `hasNumber === true` 的条目，若对应卡片 `evidence_depth !== 'full_text'`，且该引用点（或整卡）未被诚实降级标注为 `UNVERIFIABLE`（`'🚫'`），**直接推入 `fullTextEscalationViolations[]` 与阻断 `errors[]`**！
     - **反幻觉原文依据校验**：在卡片 `citation_verdicts[]` 中，凡结论为 `SUPPORTED`（`✅`）、`PARTIAL`（`⚠️`）或 `UNSUPPORTED`（`❌`）却缺失非空 `source_excerpt` 的，直接推入阻断 `errors[]`。
     - **五态数学守恒校验（`verdictConservation`）**：
       - 标准五态枚举（大小写与 Emoji 别名自动归一）：`SUPPORTED` (`✅`/`✅支持`)、`PARTIAL` (`⚠️`/`⚠️部分支持`)、`UNSUPPORTED` (`❌`/`❌不支持`/`❌不支持/疑似误引`)、`UNVERIFIABLE` (`🚫`/`🚫无法核查`)、`UNCITED` (`📎`/`📎未被正文引用`)。
       - 当卡片集中包含专项核查裁决（任一卡片含 `citation_verdicts` 数组或 `overall_citation_verdict`）时，对全库 `N = parsed.entries.length` 条文献逐一归并最严等级（优先级 `UNSUPPORTED > PARTIAL > UNVERIFIABLE > SUPPORTED`；零引用条目必须为 `UNCITED`，被引用 `m > 0` 次的条目必须具备全部 `m` 处的裁决且不得标为 `UNCITED`）：
         ```json
         "verdictConservation": {
           "enforced": true,
           "totalEntries": 42,
           "citedKeys": 38,
           "totalOccurrences": 94,
           "counts": {
             "SUPPORTED": 31,
             "PARTIAL": 4,
             "UNSUPPORTED": 2,
             "UNVERIFIABLE": 1,
             "UNCITED": 4
           },
           "sum": 42,
           "conservationOk": true
         }
         ```
         若 `sum !== totalEntries` 或存在漏判引用点，`conservationOk = false` 并推入阻断 `errors[]`！

---

### 7.3 证据卡片扩展 Schema 与 9 节 `FINAL_verification_report.md` 契约

#### 7.3.1 扩展证据卡 `work/04-literature/cards/<cardFilenameForKey(citeKey)>`（向下兼容 `v1.0.0`）
```json
{
  "cite_key": "DBLP:conf/iclr/KipfW17",
  "verified_status": "VERIFIED_PUBLISHED",
  "authenticity_verdict": "FIXED_SUBSTANTIVE",
  "evidence_depth": "full_text",
  "arxiv_only_confirmed": false,
  "preprint_only_confirmed": false,
  "preprint_intent_in_text": false,
  "retraction_checked": true,
  "is_retracted": false,
  "retraction_source": "openalex+crossref",
  "author_order_verified_from": "openalex_authorships",
  "metadata": {
    "entry_type": "inproceedings",
    "title": "Semi-Supervised Classification with Graph Convolutional Networks",
    "authors": ["Kipf, Thomas N.", "Welling, Max"],
    "year": 2017,
    "venue": "International Conference on Learning Representations (ICLR)",
    "pages": "",
    "doi": "",
    "url": "https://openreview.net/forum?id=SJU4ayYgl",
    "original_arxiv_id": "1609.02907"
  },
  "raw_bibtex": "@inproceedings{DBLP:conf/iclr/KipfW17,\n  author = {Kipf, Thomas N. and Welling, Max},\n  title = {Semi-Supervised Classification with Graph Convolutional Networks},\n  booktitle = {International Conference on Learning Representations},\n  year = {2017},\n  url = {https://openreview.net/forum?id=SJU4ayYgl}\n}",
  "core_finding": "First-order localized spectral graph convolution layer with renormalization trick.",
  "scope_and_limitations": "Transductive node classification on citation graphs; shallow 2-layer depth.",
  "evidence_quotes": [
    { "location": "Table 2, Section 5", "summary": "Reports 81.5% classification accuracy on Cora." }
  ],
  "citation_verdicts": [
    {
      "occurrence_index": 1,
      "file": "sections/experiments.tex",
      "line": 44,
      "command": "\\cite",
      "context_excerpt": "GCN achieves 84.2\\% accuracy on Cora \\cite{DBLP:conf/iclr/KipfW17}.",
      "flags": { "hasQuote": false, "hasNumber": true, "multiKey": false },
      "tier_used": "tier2_full_text",
      "verdict": "UNSUPPORTED",
      "source_excerpt": "Table 2: GCN achieves 81.5% on Cora, 70.3% on Citeseer, and 79.0% on Pubmed.",
      "source_location": "Section 5, Table 2 (p. 6)",
      "source_url": "https://ar5iv.org/abs/1609.02907",
      "fix_suggestion": "Update attributed Cora accuracy from 84.2% to 81.5% to match Kipf & Welling (ICLR 2017) Table 2."
    }
  ],
  "overall_citation_verdict": "UNSUPPORTED",
  "sources_checked": ["https://openreview.net/forum?id=SJU4ayYgl", "https://ar5iv.org/abs/1609.02907"]
}
```

#### 7.3.2 9 章节终审总报告 `work/04-literature/audit/FINAL_verification_report.md` 结构契约
存量 `.bib` 专项核查模式下，`lit-checker` 产出的 `FINAL_verification_report.md` 必须严格包含以下 9 个一级章节与三大闭环公式回执：
1. **`## 1. 参考文献真实性核查总览`**：总条目数 `N`、四态真实性守恒表（`✅正确 + ⚠️已修正 + ❌仍有错误 + 🚫无法访问 = N`）、正交独立项 `📰预印本但已正式发表` 计数、撤稿排查结论。
2. **`## 2. 实质性元数据修正清单（strictFields 账本）`**：逐条列明 `key | 修改字段 | 原值 -> 核定值 | 权威依据 URL`；下设 **`### 2.1 📰 预印本 → 正式发表版升级建议清单（附完整 BibTeX 代码块）`** 与 **`### 2.2 格式统一、裸 DOI 覆盖统计与多候选歧义待人工确认清单`**（含格式守恒 `已规范 + 待人工确认 = N`）。
3. **`## 3. 🚫 无法访问或受限验证文献清单`**：列出闭源/查无摘要或全文不可得的条目与已尝试过的全部权威源路径。
4. **`## 4. 正文引用内容对应性统计总表`**：五态守恒表（`✅支持 + ⚠️部分支持 + ❌不支持/疑似误引 + 🚫无法核查 + 📎未被正文引用 = N`）、被引用 Key 数 `k` 与总引用点数 `m`、Tier 1 摘要 vs Tier 2 全文核验分布（无正文时注明纯 `.bib` 模式跳过）。
5. **`## 5. ❌不支持（疑似误引）与 ⚠️部分支持 核心修订建议表`**：每处问题精确给出 `Key | 文件:行号 | 正文前后2句原话 | 风险标签(hasQuote/hasNumber/multiKey) | 被引原文真实内容与位置 | 具体修改建议`（**严守正文只读红线，绝不直接改 `.tex/.md`**）。
6. **`## 6. 📎 未被正文引用的僵尸条目与同篇异名 Key 清单`**：列出 `uncitedEntries` 与 `duplicateKeyAliases` 供作者决定去留。
7. **`## 7. 文献库整体健康度评估与高频错误画像`**：总结署名错序、Online-First 年份偏差、合引搭便车等集中问题。
8. **`## 8. 面向作者的后续操作指南`**：说明 `<原名>.bib.bak` 备份路径、预印本一键升格确认方式及可选唤起修稿流程。
9. **`## 9. 工具链核验回执与 15 项硬性自检表`**：记录时间戳、`bib-audit` JSON 守恒回执与 15 项完备性勾稽清单。

---

### 7.4 CSO 安全边界与性能硬约束（Security & Performance Guardrails）

1. **递归 `\input/\include` 防目录穿越与防环死锁**：所有子文件路径必须通过 `resolveInsideWorkspace(..., cwd)` 限制在工作区根内，并用 `resolveDeepestRealPath` 的 `visited` 集合 + `maxIncludeDepth = 16` 阻断符号链接逃逸与相互包含死循环。
2. **`lit-lookup` 防 SSRF 与 `OPENALEX_API_KEY` 零泄露**：仅放行 `https:`/`http:` 公网学术域名，硬拦截私网/回环/元数据 IP（`127.0.0.0/8`、`10.0.0.0/8`、`172.16.0.0/12`、`192.168.0.0/16`、`169.254.0.0/16`、`::1`、`fc00::/7`、`fe80::/10`）；`OPENALEX_API_KEY` 仅允许发往 `api.openalex.org`，手动跟随重定向或输出外链时强制剥离凭证。
3. **100% 线性时间正则（防 45KB+ ReDoS）**：新增的引用扫描、分句、`hasQuote`/`hasNumber`、内嵌 DOI 提取与预印本关键词正则严禁出现嵌套不确定量词（如 `(a+)+` 或 `(\s*[^\s]+)+`），单篇 100KB 文稿 `citation-map` 执行耗时须 `< 100ms`。
4. **原型污染全面免疫**：`reconstructOpenAlexAbstract`、`inferBibStyle`、`citationMap.byKey`、`bibCanonicalize.keyMap`、`loadCards` 统一使用 `Map` 或 `Object.create(null)` + `Object.hasOwn` + `FORBIDDEN_OBJECT_KEYS` 过滤。
5. **插件目录零个人路径字面量**：`plugin/**` 下新增的 `scholarly-sources-playbook.md`、更新的 `SKILL.md` 与 `paper-tools-cli.mjs` 严禁出现任何 `/Users/<x>/`、`C:\Users\<x>`、`/home/<x>/` 字面量，严禁裸写 `$PLUGIN_ROOT`，严禁混入投稿后 Rebuttal 字样。

---

### 7.5 `v1.1.0` 三路零重叠并行研发矩阵与测试覆盖图

#### 7.5.1 三路并行研发分片锁（同步写入 `.gstack/swarm-ownership.json`）

| 并行分片 Worker | 独占可写路径（100% 物理互斥、零重叠） | 核心交付任务 |
| :--- | :--- | :--- |
| **`be-dev-5`**<br>确定性 CLI 引擎升级 | `plugin/hooks/**`（聚焦 `plugin/hooks/paper-tools-cli.mjs`） | 1. 修复 3 处历史 Bug（`upgradeFromMetadata` 覆盖发表版完整 `author`+`title`；5 类预印本 `detectPreprintSignals`/`isPreprintEntry` + 禁 `10.48550` 污染正式版；`cardFilenameForKey` 安全编码冒号/斜杠 Key）；<br>2. 实现并导出 `citationMap`/`citation-map` 与 `inferBibStyle`；<br>3. 实现并导出 `litLookup`/`lit-lookup` 及纯函数 `reconstructOpenAlexAbstract`、`extractEmbeddedDoiFromUrl`、`stripBareDoi`、`scoreBibliographicMatch`、`sanitizeExternalUrl`；<br>4. 升级双模式 `bibCanonicalize` 与 `bibAudit`（100% 兼容原 155 项单测）。 |
| **`be-dev-6`**<br>学术检索手册、5 技能与清单升级 | `plugin/plugin.json`<br>`plugin/skills/accept-paper-swarm/**`<br>`plugin/skills/accept-paper-swarm-lit-researcher/**`<br>`plugin/skills/accept-paper-swarm-lit-checker/**`<br>`plugin/skills/accept-paper-swarm-draft-checker/**`<br>`plugin/skills/accept-paper-swarm-revision-checker/**` | 1. 新建 `accept-paper-swarm-lit-researcher/references/scholarly-sources-playbook.md`（沉淀 OpenAlex、CrossRef/PII 防坑、Firecrawl Scholar、`ar5iv`/Unpaywall 瀑布流）；<br>2. 升级 `lit-researcher` 与 `lit-checker` 的 `SKILL.md`（发表版全署名、双账本、三级查全文、五态裁决与 9 节总报告）；<br>3. 升级 `draft-checker` 与 `revision-checker` 的 `SKILL.md`（接入 `citation-map` 逐处前后 2 句与 `[query]` 全文核查）；<br>4. 升级 `plugin/plugin.json` 至 `1.1.0` 及总控 `SKILL.md` / `brief-templates.md` 存量 `.bib` 并行专项模式。 |
| **`be-dev-7`**<br>双语文档、全量单测与合龙守门 | `package.json`<br>`README.md`<br>`ARCHITECTURE.md`<br>`tests/**` | 1. 升级 `package.json` 至 `1.1.0`，同步更新 `README.md` 与 `ARCHITECTURE.md`；<br>2. 扩充 `tests/paper-tools-cli.test.mjs` 并新建 `tests/bib-verification-flow.test.mjs`，100% 覆盖 3 处 Bug 回归、`citation-map`、`lit-lookup` 纯函数与安全剥 Key、双模式 `bib-canonicalize`/`bib-audit` 及五态守恒；<br>3. 等 `be-dev-5` 与 `be-dev-6` 完成后执行 `npm run validate && npm test` 合龙验证并移交 `@test-designer-2`。 |

#### 7.5.2 `v1.1.0` 新增代码路径与用户流测试图（Test Review Diagram & Value Cards）

```text
NEW / UPGRADED CODE PATHS (v1.1.0)                               USER / SWARM FLOWS (v1.1.0)
[+] plugin/hooks/paper-tools-cli.mjs                             [+] Flow A: Greenfield New-Paper Citation Integrity
  ├── upgradeFromMetadata() ──► overwrite published author/title   ├── [GAP] [→E2E] arXiv card -> auto upgrade + full author order
  ├── detectPreprintSignals() / mergeMissing()                     └── [GAP] [→E2E] draft-checker citation-map -> hasNumber/hasQuote
  │   └── 5 signal classes + block 10.48550 reverse pollution                       + abstract_only blocked by bib-audit
  ├── cardFilenameForKey() ──► DBLP:conf/iclr/foo safe slug      [+] Flow B: Standalone Existing .bib + .tex Parallel Audit
  ├── citationMap() + inferBibStyle()                              ├── [GAP] [→E2E] citation-map (\input tree, \supercite, !\cref,
  │   ├── recursive \input (workspace guard + cycle visited set)   │                0.6 inferredStyle, balanced shards[])
  │   ├── no-manuscript graceful fallback                          ├── [GAP] [→E2E] DBLP: colon cards -> bib-canonicalize
  │   └── ±2 sentences + hasQuote / hasNumber / multiKey           │                (--preserve-keys --preserve-order --style infer
  ├── litLookup() + offline pure helpers                           │                 --upgrade-preprints suggest --backup .bak)
  │   ├── reconstructOpenAlexAbstract() (multi-pos + punct)        └── [GAP] [→E2E] bib-audit (--key-policy preserve --citation-map)
  │   ├── extractEmbeddedDoiFromUrl() (reject /pii/ guessing!)                      5-state conservation (✅+⚠️+❌+🚫+📎 === N)
  │   ├── scoreBibliographicMatch() (ignore 5 surface patterns)  [+] Flow C: Security & Plugin Validation
  │   └── sanitizeExternalUrl() (strip OPENALEX_API_KEY + SSRF)    └── [GAP] [→EVAL] scholarly-sources-playbook.md + 0 personal paths
  └── bibCanonicalize() / bibAudit() dual-mode + retraction gate                     + 45KB ReDoS & prototype-pollution guards
```

**新增核心测试价值卡（v1.1.0 Test Value Cards — 供 `be-dev-7` 与 `test-designer-2` 落地）**：
- **Card 6（3 处历史 Bug 精确回归）**：
  `Value: protects=published author/title overwrite, 5-class preprint detection without 10.48550 leakage, and Windows-safe DBLP: card filenames; fails_when=upgradeFromMetadata skips author, mergeMissing copies 10.48550 DOI, or colon key hits ADS error; why_new=v1.0 had all 3 bugs; seam=none; no_claim=live publisher scraping`
- **Card 7（`citation-map` 递归子文件、防环防穿越与 `0.6` 风格推断）**：
  `Value: protects=recursive \input context extraction (\supercite included, \cref excluded), cycle/traversal immunity, and 0.6 majority style inference; fails_when=\input cycle hangs, \cref triggers false missing cite, or <0.6 mixed style overwrites entries; why_new=new citation-map engine; seam=none; no_claim=TeX macro Turing expansion`
- **Card 8（`lit-lookup` 离线解码、防 `/pii/` 瞎猜与 `OPENALEX_API_KEY` 剥离）**：
  `Value: protects=lossless OpenAlex inverted-index reconstruction, ScienceDirect /pii/ non-fabrication, 4-factor unique match, and external redirect API-key stripping; fails_when=repeated tokens drop, /pii/ fabricates DOI, or API key leaks to external host; why_new=new lit-lookup module; seam=fetchImpl; no_claim=live third-party API uptime`
- **Card 9（存量双模式无损保 Key/保序/备份与五态数学守恒）**：
  `Value: protects=--preserve-keys --preserve-order --backup, bare-DOI SICI paren preservation, retraction blocking, hasQuote/hasNumber full_text gate, and 5-state sum===N; fails_when=custom keys rewrite, abstract_only passes hasNumber, or conservation math drifts; why_new=Flow 1 core contract; seam=none; no_claim=LLM prose editing`

---

## 8. `v1.2.0` · Flow 2 (`latex-paper-workflow`) + 第 18 专职角色 `deai-checker` 架构增量契约

### 8.0 Scope Challenge、现实核验（Reality Check）与二次形态设计比选（Design-Twice）

1. **Scope Challenge & 用户拍板最高准则锁定**：
   - 以用户最终拍板方案（`flow2_latex_paper_upgrade_plan.md`）为最高准绳，覆盖早期草稿中的旧假设：
     a) **保留双模式受控橙色 `\authorcheck{TBD: ...}`**（平时写作模式合法放行并收集行号至 `pendingAuthorChecks[]`；`--strict-submission` 模式升级为阻断 `errors[]`；裸 `TODO/FIXME/PLACEHOLDER` 与内部流程文件名始终阻断）；
     b) **新增第 18 专职角色 `deai-checker`**（`accept-paper-swarm-deai-checker`），实行信息隔离盲读，与 `draft-checker`（Stage 2）和 `revision-checker`（Stage 4）双岗并行把关；
     c) **落地三区物理隔离交付**（只读 `inputs/template/` + 内部过程 `work/` + 顶层干净独立成品 `deliverables/<初始标题> paper/`）与第 9 个确定性子命令 `stage-deliverable`；
     d) **保持投稿前（Pre-Submission）范围纯洁性**：严禁在 `plugin/**`、`README.md`、`package.json` 中引入任何 `rebuttal / response letter / point-by-point` 字样（`tests/template-plugin.test.mjs:590` 硬校验！）。

2. **Reality Check（`v1.2.0` Tier-1 代码与测试实证回执）**：

| Premise / Check | Claim | Receipt (`file:line`) | Verdict |
| :--- | :--- | :--- | :--- |
| 硬编码 17 角色与 8 检查员断言 | `EXPECTED_ROLES` 固定 17 项且 `ownership-and-stop-gate.test.mjs` 断言 `CHECKER_ROLES.length === 8` 及精确顺序 `deepEqual` | `tests/helpers/swarm-fixtures.mjs:22-35`, `tests/ownership-and-stop-gate.test.mjs:170,185` | VERIFIED |
| 硬编码 8 子命令与 `1.1.0` 版本断言 | `paper-tools-cli.test.mjs` 断言 `SUBCOMMANDS` 精确等于 8 项数组；`template-plugin.test.mjs` 断言 `version === '1.1.0'` | `tests/paper-tools-cli.test.mjs:1161-1170`, `tests/template-plugin.test.mjs:568-569` | VERIFIED |
| `state.json` `artifact_versions` 10 键锁死 | `init-workspace` 单测用 `assert.deepEqual` 锁死 `state.artifact_versions` 精确 10 个键名，新增键会破坏存量单测 | `tests/paper-tools-cli.test.mjs:166-168` | VERIFIED |
| `CLEAN_TEX` 与 `notably` 存量单测兼容边界 | `CLEAN_TEX` 含无 `\label` 的 `figure` 与单栏 `0.48\textwidth`（无 `venue-profile`）；`notably` 测试要求出现 2 次时 `aiSlop` 与 `warnings` 均为空 | `tests/paper-tools-cli.test.mjs:968-989,1014-1017` | VERIFIED |
| `stop-gate.mjs` `PASS_B_READY` 交付目录检查 | `latex-typesetter` 原门禁仅查 `work/deliverables/`，升级三区隔离后须兼容顶层 `deliverables/` 或 `work/deliverables/` | `plugin/hooks/stop-gate.mjs:199-201` | VERIFIED |
| `manuscript-lint` 双盲致谢仅报警告且缺 `elsevier-cas` | 双盲模式下 `\section*{Acknowledgments}` 目前仅推入 `warnings[]`；`VENUE_RULES` 缺 `cas-sc.cls` / `cas-dc.cls` | `plugin/hooks/paper-tools-cli.mjs:3866-3878,4496` | VERIFIED |

```text
REALITY: premise-table pass 6/6 v1.2.0 baseline contracts & test regression landmines verified against live code unverified=0 tests/paper-tools-cli.test.mjs:968
REALITY: already-done pass git HEAD is v1.1.0 (17 roles, 8 subcommands); deai-checker, stage-deliverable, D1-D5/M1-M7/T1-T10 not yet implemented plugin/hooks/lib-swarm-scope.mjs:26
REALITY: surface-check pass Probed all 8 existing CLI subcommands, validate-plugin.mjs, and 174 passing baseline tests plugin/hooks/paper-tools-cli.mjs:4528
REALITY: binding-decisions pass User-approved v4 plan locked: dual-mode \authorcheck{TBD:...}, 18th role deai-checker, 3-zone deliverables/<title> paper/, caption/Mean-Std rules docs/specs/accept-paper-swarm-spec.md:402
REALITY: numbers pass 1+18=19 skills [measured: §8.1], 9 CLI subcommands [measured: §8.2], 174 baseline tests [measured: npm test], <200ms 45KB ReDoS budget [measured: tests/paper-tools-cli.test.mjs:1151] plugin/hooks/paper-tools-cli.mjs:4528
REALITY: deferred-asks pass Post-submission reviewer rebuttal & automated GPU training remain explicitly deferred to v2.0.0 docs/specs/accept-paper-swarm-spec.md:28
REALITY: pr-count pass Single cohesive v1.2.0 wave partitioned into 4 zero-overlap developer shards (be-dev-8..11) .gstack/swarm-ownership.json:1
```

3. **二次形态设计比选（Two Shapes Before One）与八大红旗筛查**：
   - **候选形态 A（单线程 Loop 移植 + 把反汇报腔塞进 `draft-checker`）**：照搬原 `latex-paper-workflow` 的串行 `steps[]` JSON，不设独立 `deai-checker`，仅在 `draft-checker/SKILL.md` 末尾追加几十条文风与三线表叮嘱，由 `latex-typesetter` 用 `write_file` 手动拷贝 `.cls/.sty` 与 `.bib` 到 `deliverables/`。
     - *否决原因*：串行会话丢失并行吞吐且每次重读百 KB 规范；`draft-checker` 自身深陷核数/核公式审计语境，对“代码审计腔”天然脱敏；且 `latex-typesetter` 调用 `write_file` 拷贝 `.cls/.sty/.bst` 或 `.bib` 会直接撞上内核不变量 I 与 II 被拦截！
   - **候选形态 B（确定性四维静态引擎 + 信息隔离盲读 `deai-checker` + `stage-deliverable` 净室组装器 — 选定方案）**：
     - 在 `paper-tools-cli.mjs` 内聚实现 `stage-deliverable`（绕开 LLM 手写 `.cls/.bib` 风险，带 SHA-256 防篡改校验、符号链接防逃逸与编译垃圾剥离）及 `manuscript-lint` 四维线性扫描引擎（`D1–D5` + `M1–M7` + `T1–T10` + 阅读序双作用域缩写状态机）；
     - 新增第 18 专职角色 `deai-checker` 物理隔离内部工单盲读把关；
     - 将 110+ KB 学术真经压缩为 `plugin/skills/accept-paper-swarm/references/` 下的 4 册专题手册按角色挂载，零上下文膨胀、零跨分片权限冲突。
   - **八大红旗筛查结果**：
     1. *Shallow module* → 消除：9 个高层 CLI 子命令隐藏全部 LaTeX 散文剥离、表格列对齐解析、阅读序 `\input` 展开与 SHA-256 净室打包细节。
     2. *Information leakage* → 消除：18 角色枚举、9 个 `*-checker` 判定与三区隔离路径统一收敛在 `lib-swarm-scope.mjs`。
     3. *Temporal decomposition* → 消除：按职责域（Ownership Kernel、Stop Gate、Paper Tools CLI、Reference Library）划分模块。
     4. *Pass-through method* → 消除：`stageDeliverable` 等新增子命令直接导出同名 ESM 函数供单测直调。
     5. *Split ownership* → **关键预防**：4 份新增参考手册统一置于 `plugin/skills/accept-paper-swarm/references/`（100% 归 `be-dev-9` 独占写入，`be-dev-10` 仅在 13 个专职角色 `SKILL.md` 中添加只读路径引用），彻底消除跨分片写冲突。
     6. *Two ways to do one task* → 消除：保留 `work/deliverables/latex-source` 兼容旧单测，正式交付统一经 `stage-deliverable` 输出至 `deliverables/<locked_paper_folder_name>/`。
     7. *Importable internals / Personal-path trap* → 强制护栏：所有新增文件禁含字面量个人主目录路径与裸 `$PLUGIN_ROOT`。
     8. *Hand-synced list* → 锁定精确顺序：`PAPER_SWARM_ROLES` 第 18 项 `'deai-checker'` 固定追加在末尾（索引 `17`），与 `examples/swarm-ownership.example.json` 和 `tests/helpers/swarm-fixtures.mjs` 同序对齐。

---

### 8.1 零信任内核钩子与门禁升级精确契约（`lib-swarm-scope.mjs`、`examples/swarm-ownership.example.json`、`stop-gate.mjs`）

#### 8.1.1 `plugin/hooks/lib-swarm-scope.mjs` 升级规格（归属 `be-dev-8`）

1. **`PAPER_SWARM_ROLES` 扩展至 18 个专职角色（精确顺序锁死！）**：
   > ⚠️ **跨分片顺序铁律**：`tests/ownership-and-stop-gate.test.mjs:170` 使用 `assert.deepEqual([...PAPER_SWARM_ROLES], [...EXPECTED_ROLES])` 校验精确顺序！`'deai-checker'` **必须固定作为第 18 个元素追加在 `'revision-checker'` 之后**（保持前 17 个元素下标 `0..16` 完全不变）：
   ```js
   export const PAPER_SWARM_ROLES = Object.freeze([
     'pdf-reader', 'pdf-checker',
     'style-builder', 'style-checker',
     'asset-organizer', 'asset-checker',
     'lit-researcher', 'lit-checker',
     'outline-planner',
     'draft-writer', 'draft-checker',
     'latex-typesetter', 'latex-checker',
     'sim-critic', 'critic-checker',
     'paper-reviser', 'revision-checker',
     'deai-checker',
   ]);
   ```
   - `isCheckerRole(role, baseRole)` 逻辑 `b.endsWith('-checker') && PAPER_SWARM_ROLES.includes(b)` 天然自动覆盖 `'deai-checker'`（检查员总数由 `8` 升为 **`9`**，非检查员保持 **`9`**，`isCheckerOrCriticRole` 覆盖 **`10`** 个角色）。

2. **三区物理隔离内核硬不变量同步升级（`PRODUCTION_OUTPUT_GLOBS` & `PHASE_ISOLATION`）**：
   - 在 `PRODUCTION_OUTPUT_GLOBS` 中新增顶层 `'deliverables/**'`（保留原 `'work/deliverables/**'`）：确保全部 **9 个 `*-checker`（含 `deai-checker`）+ `sim-critic*`** 在内核层被硬禁止写入顶层 `deliverables/**`！
   - 在 `PHASE_ISOLATION` 中同步把 `'deliverables/**'` 加入 `draft-writer`、`paper-reviser`、`outline-planner` 的隔离列表：
     ```js
     export const PHASE_ISOLATION = deepFreeze({
       'draft-writer': ['work/09-revisions/**', 'work/deliverables/**', 'deliverables/**'],
       'paper-reviser': ['work/06-drafts/**', 'work/deliverables/**', 'deliverables/**'],
       'outline-planner': ['work/06-drafts/**', 'work/07-latex/*/build/**', 'work/09-revisions/**', 'work/deliverables/**', 'deliverables/**'],
     });
     ```
   - `USER_READ_ONLY_GLOBS` 保持 `'inputs/**'` 只读，且 `TEMPLATE_READ_ONLY_EXT_RE = /\.(cls|sty|bst)$/i` 保持全局拦截任何 Worker 通过 `write_file`/`edit_file` 手改模板宏文件（`inputs/template/` 100% 物理只读；成品区模板由 CLI `stage-deliverable` 在进程内校验 SHA-256 只读复制）。

3. **`DEFAULT_OWNERSHIP`（及 `examples/swarm-ownership.example.json`）精确变更项**：
   - **新增第 18 角色 `'deai-checker'`**：
     ```js
     'deai-checker': {
       allow: [
         'work/06-drafts/audit/deai-*.md',
         'work/09-revisions/audit/deai-*.md',
         'work/blackboard/state.json',
         'work/blackboard/tickets/deai-checker*.json',
       ],
       deny: [
         'work/06-drafts/sections/**',
         'work/09-revisions/sections/**',
         'work/05-outline/**',
         'work/08-reviews/**',
         'deliverables/**',
         'work/deliverables/**',
       ],
     },
     ```
   - **扩充 `'critic-checker'`**：在 `allow` 数组首部或尾部新增 `'work/05-outline/audit/**'`（赋能写前大纲预审落盘 `work/05-outline/audit/outline-prereview.md`，天然契合 `AUDIT_GLOBS = ['work/*/audit/**', ...]`）；在 `deny` 中补入 `'deliverables/**'`、`'work/deliverables/**'`。
   - **扩充 `'latex-typesetter'`**：在 `allow` 数组中新增顶层 `'deliverables/**'`（保留原 `'work/deliverables/**'`）。
   - **其余角色防御性加固**：在原 `deny` 含 `'work/deliverables/**'` 的角色（`pdf-checker`, `style-checker`, `outline-planner`, `draft-writer`, `draft-checker`, `latex-checker`, `sim-critic`, `paper-reviser`, `revision-checker`）中同步追加 `'deliverables/**'`，并运行生成/同步更新 `examples/swarm-ownership.example.json` 确保与 `DEFAULT_OWNERSHIP` 100% 一致（`tests/paper-tools-cli.test.mjs:180` 硬断言两者逐角色 `deepEqual`！）。

#### 8.1.2 `plugin/hooks/stop-gate.mjs` 升级规格（18 个 `ROLE_CONTRACTS`，归属 `be-dev-8`）

在保留现有回合边界判定与防绕过机制 100% 不变的基础上，精确更新 4 处角色契约并新增第 18 角色契约：

| 角色键名 | `statusRe` 精确正则 | 磁盘物理非空文件校验逻辑（`ctx.hasExplicitCwd === true`） |
| :--- | :--- | :--- |
| **`deai-checker`** *(新增 #18)* | `/DEAI_VERDICT:\s*(PASS\|REVISE)\b/i` | `passThrough: []`；校验 `work/06-drafts/audit/` 或 `work/09-revisions/audit/` 下至少存在 1 个匹配 `/^deai-.+\.md$/i` 的非空文件（注意：必须用 `/^deai-.+\.md$/i` 而非宽泛 `MD_RE`，防止 `draft-checker` 已写的 `sec-01-check.md` 让未写报告的 `deai-checker` 蒙混过关！） |
| **`outline-planner`** *(扩充)* | `/OUTLINE_STATUS:\s*(READY_FOR_PREREVIEW\|READY\|UPDATED\|NEEDS_CITE\|BLOCKED)\b/i` | `passThrough: ['BLOCKED', 'NEEDS_CITE']`；当状态为 `READY_FOR_PREREVIEW \| READY \| UPDATED` 时，校验 `work/05-outline/output/` 下四件套（`outline-blueprint.md`, `section-task-cards.json`, `global-macros.tex`, `claim-evidence-map.json`）全部非空 |
| **`sim-critic`** *(扩充)* | `/CRITIC_STATUS:\s*(PREREVIEW_READY\|READY_FOR_TRIAGE\|REVISED\|BLOCKED)\b/i` | `passThrough: ['BLOCKED']`；当状态为 `PREREVIEW_READY \| READY_FOR_TRIAGE \| REVISED` 时，校验 `work/08-reviews/critics/` 下至少存在 1 个非空 `.json` 文件（兼容 `prereview-critic-1.json` 与 `critic-1.json`） |
| **`critic-checker`** *(扩充)* | `/VERDICT:\s*(PREREVIEW_PASS\|PREREVIEW_REVISE\|PASS\|REVISE\|NEEDS_AUTHOR_DECISION)\b/i` | `passThrough: []`；**分支 A**：当 `s === 'PREREVIEW_PASS' \|\| s === 'PREREVIEW_REVISE'` 时，**仅校验** `requireFiles(ctx, ['05-outline/audit/outline-prereview.md'])` 非空；**分支 B**：当 `s` 为 `PASS \| REVISE \| NEEDS_AUTHOR_DECISION` 时，100% 保持原 Stage 3 校验（`08-reviews/audit/triage-report.md` + `PASS\|NEEDS_AUTHOR_DECISION` 需 `actionable-tickets.json` + `NEEDS_AUTHOR_DECISION` 需 `blackboard/hitl-wave3-questions.json`） |
| **`latex-typesetter`** *(兼容扩充)* | 保持原正则不变 | 当 `s === 'PASS_B_READY'` 时：`requireDir(ctx, '07-latex/pass-b/build', TEX_RE, '.tex build source')` **且**（`hasNonEmptyFileIn(path.join(ctx.cwd, 'deliverables'))` **或** `hasNonEmptyFileIn(w(ctx, 'deliverables'))`）——同时兼容顶层 `deliverables/` 三区隔离成品与旧单测 `work/deliverables/paper.pdf`！ |

---

### 8.2 `plugin/hooks/paper-tools-cli.mjs` 全方位确定性升级契约（9 子命令，归属 `be-dev-8`）

#### 8.2.1 子命令注册表升级（8 → 9）
```js
export const SUBCOMMANDS = Object.freeze([
  'init-workspace',
  'bib-canonicalize',
  'bib-audit',
  'citation-map',
  'lit-lookup',
  'template-probe',
  'log-audit',
  'manuscript-lint',
  'stage-deliverable',
]);
```
- `runCli(argv)` 对新增的 `'stage-deliverable'` 保持**同步返回** `{ exitCode, output, pretty? }`（仅 `'lit-lookup'` 返回 Promise）。

#### 8.2.2 `init-workspace` 升级与 `sanitizePaperFolderName`
1. **新增导出纯函数 `export function sanitizePaperFolderName(title = 'Paper Title or Working Topic')`**：
   - 剥离控制字符与跨平台非法路径字符 `[<>:"/\\|?*\x00-\x1f]`，将连续空白折叠为单空格，裁去首尾 `[ ._-]+`，截取前 `80` 字符作为 `base`（若为空或匹配 Windows 保留设备名 `/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\..*)?$/i` 或命中 `FORBIDDEN_OBJECT_KEYS` 则回退为 `'Manuscript'`），返回 `${base} paper`（例如 `"Graph Scaling: A Study?"` → `"Graph Scaling A Study paper"`）。
2. **`WORKSPACE_DIRS` 扩充**：
   - 新增 `'work/05-outline/audit'` 与顶层 `'deliverables'`；
   - **必须继续保留 `'work/deliverables/latex-source'`**（确保 `tests/paper-tools-cli.test.mjs:143` 100% 绿灯！）。
3. **`initWorkspace({ cwd = process.cwd(), force = false, title, templateDir, authorInfoPath, paperOutputRoot } = {})`**（CLI 新增可选参数 `[--template-dir <dir>] [--author-info <path>] [--paper-output-root <dir>]`）：
   - ⚠️ **存量单测红线**：`defaultStateJson()` 中的 `artifact_versions` **严禁增删任何键名**（必须保持原有的 10 个键以通过 `tests/paper-tools-cli.test.mjs:166` 的 `assert.deepEqual`）！
   - 在 `work/blackboard/` 幂等初始化种子文件 `resources-manifest.json`（与 `author-decisions.json`、`assumption-ledger.json` 并列写入 `seededFiles`）：
     ```json
     {
       "schema_version": "1.2.0",
       "template_dir": "inputs/template",
       "author_info_path": null,
       "paper_output_root": "deliverables",
       "survey_doc_path": null,
       "experiment_design_path": null,
       "method_material_path": null,
       "experiment_material_path": null,
       "code_path": null,
       "locked_paper_folder_name": "<sanitizePaperFolderName(effectiveTitle)>",
       "code_vs_results_version_check": {
         "status": "pending",
         "code_version": null,
         "results_version": null,
         "notes": ""
       },
       "updated_at": "2026-12-01T00:00:00.000Z"
     }
     ```
   - **路径稳定锁（Path Stability）**：当 `resources-manifest.json` 已存在且 `force === false` 时，即使再次调用 `initWorkspace` 传入了新 `title`，也**严禁覆盖已锁定的 `locked_paper_folder_name`**！

#### 8.2.3 新增第 9 子命令：`stage-deliverable` / `export function stageDeliverable(options)`
- **CLI 命令格式**：
  ```bash
  node "<plugin-root>/hooks/paper-tools-cli.mjs" stage-deliverable --cwd <dir> \
    [--template-dir <dir>] [--tex-dir <dir>] [--bib <path>] [--pdf <path>] \
    [--glossary <path>] [--delivery-note <path>] [--paper-output-root <dir>] \
    [--title "<str>"] [--keep-bbl] [--pretty]
  ```
- **ESM 导出签名**：
  ```js
  export function stageDeliverable({
    cwd = process.cwd(),
    templateDir,          // 默认读取 resources-manifest.template_dir || 'inputs/template'（若存在）
    texDir,               // 默认优先 'work/07-latex/pass-b/build'（不存在则回退 'work/07-latex/pass-a/build'）
    bibPath,              // 默认 'work/04-literature/references.bib'（若存在）
    pdfPath,              // 可选；未传时自动探测 <texDir>/main.pdf 或 <texDir>/paper.pdf
    glossaryPath,         // 可选；未传时自动探测 'work/02-style/output/terminology-glossary.json'
    deliveryNotePath,     // 可选；未传时自动生成含 pendingAuthorChecks[] 与 SHA-256 回执的四节骨架
    paperOutputRoot,      // 默认读取 resources-manifest.paper_output_root || 'deliverables'
    title,                // 仅当 resources-manifest.json 不存在或无 locked_paper_folder_name 时用于生成目录名
    keepBbl = false,      // 默认 false（严格剥离 .bbl 等编译产物）
  } = {})
  ```
- **核心确定性与安全组装算法**：
  1. **防路径穿越、防符号链接逃逸与防污染源目录（CSO 硬门禁）**：
     - 所有传入路径及 `paperOutputRoot` 必须通过 `resolveInsideWorkspace(..., root, label)` 校验（越出 `cwd` 或含 NTFS ADS `:` 直接抛 `PaperToolsError(..., 2)` 退出码 `2`）；
     - `paperOutputRoot` 与最终 `paperDir` **严禁**解析落入只读保护目录（`inputs/**`, `src/**`, `data/**`, `results/**`, `raw/**`, `code/**`, `datasets/**`），否则抛退出码 `2`；
     - 遍历 `templateDir` 与 `texDir` 或拷贝任何单文件前，必须先调 `fs.lstatSync(entry)`：**凡 `entry.isSymbolicLink()`，先解析 `fs.realpathSync(entry)` 校验 `!isInside(root, realTarget)`（逃逸或悬空链接直接抛 `PaperToolsError(..., 2)` 阻断！），且拷贝时只以普通文件方式复制字节内容，绝不在 `deliverables/` 中创建符号链接**。
  2. **目录名锁定**：优先取 `work/blackboard/resources-manifest.json` 中的 `locked_paper_folder_name`（后续改标题物理文件夹名不变）；若无则用 `sanitizePaperFolderName(title || state.title || 'Manuscript')` 计算并写回 `resources-manifest.json`。成品工程路径为 `<paperOutputRootAbs>/<locked_paper_folder_name>/`。
  3. **模板 `.cls/.sty/.bst` SHA-256 防篡改核验与只读拷贝（`templateChecksums[]`）**：
     - 扫描 `templateDir`（若存在）：对每个 `.cls/.sty/.bst` 计算原始 SHA-256；若 `texDir` 中存在同名 `.cls/.sty/.bst` 且其 SHA-256 与 `templateDir` 原件不一致，**立即记入 `tamperedTemplateFiles[]` 与阻断 `errors[]`（返回 `ok: false`，退出码 `1`）**！
     - 将 `templateDir` 下的 `.cls/.sty/.bst`（及未被 `texDir` 覆盖的静态样式附件，跳过编译垃圾）字节级只读复制到 `<paperDir>/`，再次校验目标文件 SHA-256 一致，写入 `templateChecksums: [{ file, sha256, verified: true }]`。
  4. **终稿 `.tex`、图表、`references.bib` 与 `main.pdf` 净室拷贝（剥离编译垃圾）**：
     - 编译垃圾正则 `LATEX_BUILD_GARBAGE_RE = /\.(?:aux|log|out|bbl|blg|synctex(?:\.gz)?|fdb_latexmk|fls|toc|lof|lot|bcf|run\.xml|nav|snm|vrb|bak)$/i`（当 `keepBbl === true` 时豁免 `.bbl`）：遍历 `texDir` 时凡命中该正则的中间产物一律跳过并记录相对路径至 `strippedGarbageFiles[]`；
     - 复制 `texDir` 中干净的 `.tex`、`sections/**`、`figures/**` 及图像文件（`.pdf/.png/.jpg/.jpeg/.eps/.svg`，排除构建输出 `paper.pdf`/`main.pdf` 后单独处理）到 `<paperDir>/`（跳过已在步骤 3 处理的 `.cls/.sty/.bst`）；
     - 若 `bibPath` 存在，字节级复制至 `<paperDir>/references.bib`；
     - 若显式传入 `pdfPath`（或 `<texDir>/main.pdf` / `<texDir>/paper.pdf` 存在），复制至 `<paperDir>/main.pdf`。
  5. **外层随稿双文档落盘（`<paperOutputRoot>/paper-delivery.md` & `terminology-glossary.md`）**：
     - 扫描 `<paperDir>` 内全部 `.tex`（剥离 `%` 注释后）提取 `\authorcheck{...}` 为 `pendingAuthorChecks: [{ file, line, content }]`；
     - 若传入 `glossaryPath` 为 `.md` 则复制到 `<paperOutputRoot>/terminology-glossary.md`；若为 `.json`（或存在默认 `work/02-style/output/terminology-glossary.json`）则自动渲染为独立可读的七节 Markdown 专业术语速查表（`## 1. 任务与领域术语` ~ `## 7. 来源简表`）；若均不存在则生成标准七节空骨架；
     - 若传入 `deliveryNotePath` 则复制到 `<paperOutputRoot>/paper-delivery.md`；否则自动生成固定四节高信噪比交付说明：
       - `## 1. 成果与入口`（列出 `<locked_paper_folder_name>/` 主 `.tex`、`main.pdf`、`references.bib` 与 `terminology-glossary.md` 路径）；
       - `## 2. 已完成的验证`（列出 `.cls/.sty/.bst` SHA-256 防篡改回执与已剥离编译垃圾统计）；
       - `## 3. 待处理事项及影响`（精确列出全部 `pendingAuthorChecks[]` 的 `file:line — content`，无挖空时写明 `0 项待填 \authorcheck`）；
       - `## 4. 继续使用`（本地 `latexmk` / `pdflatex + bibtex` 编译命令、Overleaf 上传指引与 `--strict-submission` 清零终检命令）。
- **返回 JSON Schema**：
  ```json
  {
    "ok": true,
    "paperFolderName": "Graph Scaling A Study paper",
    "paperDir": "deliverables/Graph Scaling A Study paper",
    "deliveryNotePath": "deliverables/paper-delivery.md",
    "glossaryOutputPath": "deliverables/terminology-glossary.md",
    "copiedFiles": ["neurips_2025.sty", "main.tex", "sections/sec-01-intro.tex", "references.bib", "main.pdf"],
    "strippedGarbageFiles": ["main.aux", "main.log", "main.out", "main.bbl", "main.blg", "main.synctex.gz", "main.fdb_latexmk", "main.fls"],
    "templateChecksums": [{ "file": "neurips_2025.sty", "sha256": "...", "verified": true }],
    "tamperedTemplateFiles": [],
    "pendingAuthorChecks": [{ "file": "sections/sec-01-intro.tex", "line": 12, "content": "TBD: Grant Number" }],
    "errors": [],
    "warnings": []
  }
  ```

#### 8.2.4 `template-probe` 升级契约（`templateProbe` + `parseAuthorInfo`）
- **CLI 命令格式**：
  ```bash
  node "<plugin-root>/hooks/paper-tools-cli.mjs" template-probe [--cwd <dir>] \
    [--template-dir <dir>] [--out <work/07-latex/venue-profile.json>] \
    [--venue "<target-venue>"] [--field-reference "<ref-venue>"] [--author-info <path>] [--pretty]
  ```
- **新增能力与输出字段（100% 保留原有字段）**：
  1. **`elsevier-cas` 文档类识别**：在 `VENUE_RULES` 新增 `{ id: 'elsevier-cas', re: /^cas-(sc|dc)\.cls$/i, cls: /^cas-(sc|dc)$/i, columns: (c) => (/cas-dc/i.test(c.detectedFile || c.className || '') ? 'double' : 'single'), cite: 'natbib_citep_citet', pages: null, blind: (c) => /\breview\b/i.test(c.classOpts ?? ''), blindDefault: false }`（`cas-sc.cls` → `'single'`，`cas-dc.cls` → `'double'`）。
  2. **投稿基准与图表排版契约字段（写入 `venue-profile.json`）**：
     - `effective_venue`: `venue?.trim() || (rule ? rule.id : (fieldReference?.trim() || 'generic-article'))`
     - `venue_source`: `(venue?.trim() || rule) ? 'user-specified' : 'field-reference'`
     - `limit_source`: `(rule && rule.pages !== null) ? 'official' : 'estimated_budget'`
     - `float_placement_syntax`: `rule?.id === 'elsevier-cas' ? 'cas_pos_keyval' : 'standard_bracket'`（分别对应 `[pos=htbp]` 与 `[!htbp]`）
     - `preferred_subfig_package`: 模板预载 `subfigure` → `'subfigure'`；预载 `subcaption` → `'subcaption'`；预载 `subfig` 或 `rule?.id === 'ieee'` → `'subfig_caption_false'`（即 `\usepackage[caption=false]{subfig}`）；其余默认 `'subcaption'`
     - `table_caption_position`: `'above'`
  3. **`--author-info <path>` 解析与模板假作者识别（导出 `export function parseAuthorInfo(absPath)`）**：
     - 支持 JSON（`{ authors: [{ name, affiliation, email, orcid, corresponding }], affiliations: [], emails: [], grants: [] }`）与 Markdown/纯文本列表解析，输出 `author_info: { present: boolean, path: string | null, confirmed_authors: string[], affiliations: string[], emails: string[], anonymization_terms: string[] }`；
     - 扫描模板 `main.tex` 的 `\author{...}` / `\affiliation{...}` / `\address{...}` / `\email{...}` 中的示例假作者词（匹配 `DUMMY_AUTHOR_RE = /\b(?:First\s+Author|Second\s+Author|Third\s+Author|Author\s+Name|Sample\s+Institute|Anonymous\s+Institute|Affiliation\s+Name|Your\s+(?:Name|University|Institute)|John\s+Doe|Jane\s+Doe|author@example\.com|user@domain\.com|firstname\.lastname@)/i`），记录于 `template_dummy_authors: string[]`。

#### 8.2.5 `log-audit` 升级契约（`logAudit`）
在保持现有 `latexErrors`、`undefinedCitations`、`undefinedReferences`、`missingFiles`、`overfullHboxes`、`.blg` 检查 100% 兼容的基础上，新增三项排版事故硬拦截（均推入 `errors[]` 使 `ok: false`）：
1. **`Float too large for page`**：匹配 `/LaTeX Warning:\s*Float too large for page by ([\d.]+)pt(?: on input line (\d+))?/i` → 记入返回字段 `floatIssues: [{ kind: 'float_too_large', overflowPt, sourceLine, logLine }]` 并推入 `errors[]`；
2. **`Too many unprocessed floats`**：匹配 `/Too many unprocessed floats/i` → 确保同时记入 `latexErrors[]` 与 `floatIssues[]`（`kind: 'too_many_unprocessed_floats'`）并推入 `errors[]`；
3. **`Package caption Warning: Unsupported document class`**：匹配 `/Package caption Warning:\s*Unsupported document class/i` → 记入返回字段 `packageConflicts: [{ package: 'caption', message, logLine }]` 并推入 `errors[]`（防止在 `IEEEtran` 等排斥 `caption` 的文档类中破坏官方题注样式！）；同时将 `/LaTeX Font Warning:\s*Font shape .* undefined/i` 记入 `warnings[]`。

#### 8.2.6 `manuscript-lint` 全方位确定性升级契约（100% $O(N)$ 线性防 ReDoS & 100% 兼容旧单测）
- **CLI 命令格式**：
  ```bash
  node "<plugin-root>/hooks/paper-tools-cli.mjs" manuscript-lint [--cwd <dir>] \
    --tex <file|dir[,..]> [--metrics <frozen-metrics.json>] [--quarantine <quarantine-blacklist.json>] \
    [--exemplars-dir <dir>] [--glossary <terminology-glossary.json>] [--task-card <section-task-cards.json>] \
    [--venue-profile <venue-profile.json>] [--author-info <path>] \
    [--double-blind] [--author-terms "Alice Smith,MIT"] [--strict-submission] [--allow-prose-bold] [--pretty]
  ```
- **ESM 导出签名**：
  ```js
  export function manuscriptLint({
    texPaths,
    frozenMetricsPath,
    quarantinePath,
    exemplarsDir,
    glossaryPath,
    taskCardPath,
    venueProfilePath,
    authorInfoPath,
    doubleBlind = false,
    authorTerms = [],
    strictSubmission = false,
    allowProseBold = false,
    cwd,
  } = {})
  ```
- **散文安全剥离视图 `buildProseView(strippedWithoutAuthorcheck)`（零行号偏移！）**：
  用 `blank(match)`（保留全部 `\n` 换行符，非换行符替换为空格，确保 `lineOf(idx)` 行号 100% 精确）依次掩码剥离：
  1) 陈列数学环境（`equation*?`, `align*?`, `gather*?`, `multline*?`, `eqnarray*?`, `flalign*?`, `alignat*?`, `displaymath`, `\[...\]`, `$$...$$`）；
  2) 行内数学（`$[^$\n]*$` 与 `\([^\n]*?\)`）；
  3) 代码与原样环境（`verbatim`, `lstlisting`, `minted`, `\verb|...|`, `\texttt{...}`）及伪代码环境（`algorithm*?`, `algorithmic`, `algorithm2e`）；
  4) 表格主体环境（`tabular`, `tabular*`, `tabularx`, `longtable`, `array`）；
  5) 导言、章节标题与引用/路径命令参数（`\documentclass`, `\usepackage`, `\RequirePackage`, `\newcommand`, `\renewcommand`, `\providecommand`, `\DeclareMathOperator`, `\section*?{...}`, `\subsection*?{...}`, `\subsubsection*?{...}`, `\paragraph*?{...}`, `\title{...}`, `\author{...}`, `\affiliation{...}`, `\thanks{...}`, `\cite*{...}`, `\ref{...}`, `\eqref{...}`, `\cref{...}`, `\Cref{...}`, `\autoref{...}`, `\label{...}`, `\url{...}`, `\href{...}{...}`, `\includegraphics[...]{...}`, `\input{...}`, `\include{...}`, `\bibliography*{...}`）。

- **七大新增确定性子引擎精确规则**：
  1. **受控 `\authorcheck{TBD:...}` + `--strict-submission` + `bodyCleanlinessViolations[]`**：
     - 先在剥除 `%` 注释后的文本（跳过 `\providecommand{\authorcheck}` / `\newcommand{\authorcheck}` 宏定义行！）上用 `balancedArgs(stripped, /\\authorcheck\s*\{/g)` 提取全部挖空项为 `pendingAuthorChecks: [{ file, line, content }]`；
     - **默认写作模式（`strictSubmission === false`）**：`pendingAuthorChecks[]` 合法放行（**不计入 `errors[]`**），并在后续扫描前将 `\authorcheck{...}` 整体 `blank(...)` 掩码，使内部的 `TBD:` 不会误触发裸 `TBD` 阻断；
     - **投稿清零终检模式（`strictSubmission === true`）**：每处 `pendingAuthorChecks` 推入 `bodyCleanlinessViolations[]`（`kind: 'unresolved_authorcheck'`, `severity: 'error'`）与 `errors[]`（`ok: false`）；
     - **正文洁净度硬阻断（`bodyCleanlinessViolations[]`，默认即 `error`）**：在掩码 `\authorcheck{...}` 后的文本上扫描裸 `\b(?:TODO|FIXME|PLACEHOLDER|TBD|PENDING_CITE\w*)\b`、`\[(?:INSERT|TODO|TBD)\b[^\]]*\]`、`待补|待核查|候选贡献|此处占位`、以及内部工作流文件名泄漏 `\b(?:section-task-cards|frozen-metrics|quarantine-blacklist|claim-evidence-map|venue-profile|writing-standard|actionable-tickets|triage-report|outline-prereview|resources-manifest)(?:\.json|\.md)?\b`、`\b(?:task\s+card|candidate\s+contributions?|author\s+notes?|writing\s+notes?|AI\s+(?:audit|summary|report)|AI\s*(?:审计|总结|报告)|根据任务卡)\b`，命中即推入 `errors[]`。
  2. **跨分片与全稿阅读序双作用域缩写状态机（`acronymViolations[]`）**：
     - **阅读序展开**：当 `--tex` 指向含 `\input/\include/\subfile` 的主 `.tex` 时，复用 `citation-map` 的安全拓扑展开（`resolveInsideWorkspace` + `visitedRealPaths` 环路保护）按真实阅读顺序排列文件；当指向目录时优先按目录内主 `.tex` 的 `\input` 顺序（无主文件则按文件名字母序 `sec-00* -> sec-01* ...`）排列；
     - **双独立作用域状态机**：将 `abstract`（`\begin{abstract}...\end{abstract}` 或 `sec-00-abstract.tex`）与 `body`（正文其余部分）作为**两个完全独立的状态机**（摘要中展开过**不抵扣**正文首次展开！）；免检通用缩写白名单 `COMMON_ACRONYM_ALLOWLIST`（覆盖 `GPU, CPU, TPU, RAM, API, URL, PDF, CSV, JSON, HTML, HTTP, SQL, RGB, FPS, FLOPs, OOM, IID, SOTA, LLM, NLP, CNN, RNN, GNN, MLP, GCN, GAT, VAE, GAN, SGD, Adam, AdamW, ReLU, GELU, BERT, GPT, CLIP, ViT, ResNet, CIFAR, MNIST, WMT, BLEU, ROUGE, RMSE, MAE, MSE, PPL, FID, AUC, AUROC, AUPRC, IQR, IEEE, ACM, AAAI, ICML, ICLR, CVPR, ICCV, ECCV, ACL, EMNLP, NAACL, NeurIPS` 等）；
     - **`--task-card <section-task-cards.json>` 分片契约校验**：读取顶层 `acronym_registry[]`（`[{ acronym, full_name, first_expand_in }]`）。单分片模式下定位当前分片 `section_id`：若 `first_expand_in === currentSectionId`，当前章出现该缩写时必须含首次全称展开 `Full Name (ACR)`（漏展开报 `unexpanded_first_use` `error`，展开 `>=2` 次报 `duplicate_expansion` `error`）；若 `first_expand_in !== currentSectionId`，当前章严禁再次写括号全称展开（重展报 `duplicate_expansion` `error`，直接裸用 `ACR` 合法放行！）；
     - **全稿状态机三类输出**：
       - `duplicate_expansion`（同一作用域内对同一缩写展开 `>= 2` 次）：`severity: 'error'`（推入 `errors[]`）；
       - `unexpanded_first_use`：若某缩写 ① 在 `acronym_registry` 注册却未按约首展、或 ② 在 `abstract` 展开过但在 `body` 直接裸用未展开、或 ③ 在 `body` 前文先裸用后文才迟到展开 → `severity: 'error'`（推入 `errors[]`）；若全稿从未定义过的未知全大写词元（可能是未登记数据集名）→ `severity: 'warning'`（推入 `warnings[]`，避免误杀数据集专名）；
       - `single_use_acronym`（显式定义了 `Full Name (ACR)` 但该作用域内总计仅出现这 `1` 次，从不复用）：`severity: 'warning'`（推入 `warnings[]`）。
  3. **术语禁用变体扫描（`--glossary <terminology-glossary.json>`，`terminologyViolations[]`）**：
     - 读取 `preferred_terms[]` 中的 `{ canonical, avoid_variants: [] }`；对每个 `variant` 在注释剥离后的散文中按词边界扫描（注意：**若 `variant.toLowerCase() === canonical.toLowerCase()` 则启用大小写敏感匹配，否则启用大小写不敏感匹配**，防止 `canonical: "AdamW"` 误杀自身！），每处命中记入 `terminologyViolations[]`（`severity: 'error'`）并推入 `errors[]`。
  4. **`D1–D5` 去 AI 味与反汇报/反审计腔静态引擎（`deaiViolations[]`）**：
     - **`D1` 乙方交差汇报腔（`severity: 'error'`）**：拦截 `in this report`, `this report presents`, `this technical report`, `summary of findings`, `key takeaways`, `main takeaways`, `below is a breakdown`, `here is a breakdown`, `as requested`, `per your request`, `let us walk through`, `here we summarize our audit`, `executive summary`, `action items`, `在本报告中`, `汇报如下`, `核心要点总结`；
     - **`D2` 代码/日志审计单腔（`severity: 'error'`）**：拦截 `upon inspecting the source code`, `upon inspecting the implementation`, `upon checking the codebase`, `verified against the logs`, `verified against the csv`, `code audit confirms`, `source-code audit`, `cross-checking with the codebase`, `cross-checked against the logs`, `leakage check confirms`, `after auditing the repository`, `经核查源码`, `代码审计表明`, `核对日志确认`；
     - **`D3` 提示词复读与生硬免责补丁腔**：`to address potential reviewer concerns`, `to preempt reviewer concerns`, `we conservatively restrict our claim`, `we explicitly separate training and inference here to` 记 `severity: 'error'`；`should not be over-interpreted as`, `should not be interpreted as`, `should not be read as`, `rather than overclaiming`, `rather than claiming`, `strongest claim supported by` 记 `severity: 'warning'`；
     - **`D4` PPT 周报粗体短标签列表与机械过渡/口号预警**：
       - `\item\s*\\textbf\{[^}\n]{1,45}:\}`（如 `\item \textbf{Motivation:}`）→ `severity: allowProseBold ? 'warning' : 'error'`；
       - 句首万能过渡词（`Furthermore, | Moreover, | Additionally, | Crucially, | Importantly, | Notably,`）单文件出现总数 **`>= 4` 且占总句数比例 `>= 0.25`**（或连续 `>= 3` 个自然段首词命中）→ `severity: 'warning'`（⚠️ 铁律：总数 `< 4` 时严禁告警，确保 `tests/paper-tools-cli.test.mjs:1014` 的 2 次 `Notably,` 测试 100% 通过！同时保留原有 `AI_TIC_PHRASES` `>= 3` 逻辑兼容 `aiSlop[]`）；
       - 段尾机械口号 `\bOverall,\s+these\s+results\s+(?:underscore|demonstrate|highlight|confirm|validate)\s+the\s+(?:effectiveness|superiority|robustness)\b` → `severity: 'warning'`；
     - **`D5` 60+ 项学术重灾区 AI 塑料指纹词库**：完整保留原有 `AI_SLOP_PHRASES` 写入 `aiSlop[]`（100% 兼容旧断言），并扩充至 60+ 词条写入 `deaiViolations[]`（其中 `delve/delves/delving`, `tapestry`, `pivotal`, `in the realm of`, `intricate interplay`, `meticulously`, `unleash*`, `revolutioniz*`, `spearhead*`, `game-chang*`, `silver bullet`, `paradigm shift`, `paradigm-shifting`, `groundbreaking`, `testament to`, `beacon of`, `synergistic`, `uncharted territory`, `watershed moment`, `seamless integration`, `seamlessly integrates`, `holistic framework`, `overarching goal`, `multifaceted nature` 等重度套话为 `error`；`underscore*`, `seamless(ly)`, `harness*`, `multifaceted`, `overarching`, `holistic`, `foster*`, `bolster*`, `garner*`, `cornerstone`, `catalyz*`, `paramount`, `myriad of`, `plethora of`, `pave(s) the way`, `shed(s) light on`, `at the forefront of`, `embark on` 等高频塑料词为 `warning`）。
  5. **`cs-paper` M1–M7 文风与数学算子静态引擎（`styleViolations[]`）**：
     - **`M1` 叙述散文破折号（`error`）**：在 `proseOnly` 视图中拦截 Unicode `—`（`\u2014`）、`---`、`\textemdash\b`（数学减号、表格占位 `---`、注释、数值区间 `--` 与连字符 `-` 均已安全豁免）；
     - **`M2` 叙述散文滥用强调与斜体假编号**：在 `proseOnly` 中拦截 `\textit\{\s*(?:First|Second|Third|Fourth|Fifth|Finally|Lastly)\b`（`error`）、`\underline\{`（`error`）、以及散文 `\textbf\{`（默认 `error`，传入 `--allow-prose-bold` 时降级为 `warning`；章节标题与表格内加粗已在 `proseOnly` 中自动豁免）；
     - **`M3` 散文嵌套或连续圆括号**：在 `proseOnly` 中按自然段线性扫描括号深度：深度 `>= 2` 的嵌套圆括号 `(...(...)...)` 报 `error`；紧邻连续括号 `\)[ \t]*\(`（豁免 `(a) (b)` 子图枚举）报 `warning`；
     - **`M4` 散文装饰箭头（`error`）**：在 `proseOnly` 中拦截 `→`（`\u2192`）、`⇒`（`\u21d2`）、`⟶`（`\u27f6`）及带空格的 ` -> ` / ` => `；
     - **`M5` 英文非正式口语缩写（`error`）**：在 `proseOnly` 中拦截 `\b(?:don't|doesn't|didn't|can't|won't|wouldn't|shouldn't|couldn't|isn't|aren't|wasn't|weren't|haven't|hasn't|hadn't|it's|let's|we're|they're|you're|i'm|we've|they've|we'll|they'll)\b`（不区分大小写）；
     - **`M6` 散文直双引号与硬编码图表/章节引用（`warning`，`--strict-submission` 下硬编码引用与直双引号可升 `error`）**：在 `proseOnly` 中检测未转义 ASCII `"`、硬编码 `\b(?:Figure|Fig\.|Table|Tab\.|Section|Sec\.|Algorithm|Alg\.)[ \t]+\d+\b`（豁免后接 `of/in \cite` 的他文图表引用）以及 `\b(?:Figure|Table|Section|Algorithm)[ \t]+\\ref\{`（漏写 `~`）；
     - **`M7` 数学公式内裸写多字母算子（`error`）**：在行内 `$...$` 与陈列数学块中（先掩码剥离 `\operatorname*?{...}`, `\mathrm{...}`, `\text{...}`, `\mathbf{...}`, `\mathsf{...}`, `\mathtt{...}` 及上下标标签 `[_^]{...}`），拦截未带前导 `\` 的 `(?<!\\)\b(?:softmax|argmax|argmin|sigmoid|layernorm|batchnorm|relu|gelu|concat|diag|trace)\s*\(`。
  6. **`paper-figure-table` T1–T10 三线表与浮动体静态引擎（`tableFigureViolations[]`）**：
     - **`T1` 伪三线表拦截（`error`）**：`tabular / tabular* / tabularx / longtable` 列格式参数（剥离 `@{...}` 与 `!{...}` 后）含竖线 `|`，或表体含 `\hline\b`、`\cline\s*\{`；
     - **`T2` 浮动体 `\label` 早于 `\caption`（`error`）与缺 `\label`（`warning`）**：在同一 `figure*? / table*? / sideways(figure|table)` 环境内（先掩码内部 `subfigure` 子环境独立核查），若 `\label` 出现在 `\caption` 之前报阻断 `error`；若有 `\caption` 无 `\label` 仅报 `warning`（**绝不报 `error`，确保 `CLEAN_TEX` 100% 兼容**！）；
     - **`T3` 表下题 / 图上注位置颠倒（`warning`）**：`table*?` 中 `\caption` 出现在 `\end{tabular` 之后（当 `table_caption_position !== 'below'` 时），或 `figure*?` 中 `\caption` 出现在 `\includegraphics` 之前；
     - **`T4` 双栏穿透、非等比畸形缩放与盒装 `longtable`**：
       - 仅当 `venueProfile?.layout_columns === 'double'`（或所扫 `.tex` 含 `\documentclass[...twocolumn...]`）时，非星号单栏 `\begin{figure}` / `\begin{table}` 内出现 `\textwidth` 报 `error`（未传 `venue-profile` 且非 `twocolumn` 时不误报，**100% 兼容 `CLEAN_TEX`**！）；
       - `\resizebox*?{w}{h}` 第二个高度参数非 `!` → 非等比拉伸字体变形，报 `error`；
       - 无条件 `\resizebox{\linewidth}{!}` 包裹 `tabular` → 窄表放大风险，报 `warning`（推荐 `adjustbox{max width=\linewidth}`）；
       - `longtable` 被包裹在 `table*?`、`\resizebox` 或 `adjustbox` 内 → 报 `error`；
     - **`T5` 冲突宏包与文档类浮动体语法拦截（`error`）**：同时加载 `>= 2` 个子图宏包（`subfigure`, `subfig`, `subcaption`）；`IEEEtran`（`venue_id === 'ieee'` 或 `\documentclass...{IEEEtran}`）加载 `subcaption` 或 `caption`；同时混载 `algorithm2e` 与 `algpseudocode`/`algorithmic`；`elsevier-cas`（`venue_id === 'elsevier-cas'` 或 `cas-sc/cas-dc`）的 `figure/table` 可选参数未用 `[pos=...]`；
     - **`T6` 跨文件孤儿图表**：收集全部扫描文件的 `\label{(fig|tab|alg):...}` 与 `\ref/\cref/\Cref/\autoref`：零引用的图表标签在多文件或含 `\documentclass` 的全稿扫描下报 `error`，在无 `\documentclass` 的单章节分片扫描下报 `warning`（防跨分片引用误伤）；
     - **`T7` `siunitx` `S` 列表头漏花括号保护（`error`）**：`tabular` 列定义含 `S` 列时，首行对应表头含字母却未用 `{...}` 或 `\multicolumn` 包裹；
     - **`T8` 同列小数位数不一致告警（`warning`）**：同一数值数据列（`>= 3` 行有效浮点数）出现混合小数精度（如 `88.4` 与 `88.42` 同列混排）；
     - **`T9` `↓` 越小越优列加粗最大值标反预警（`warning`）**：表头含 `↓` / `\downarrow` 或 `Loss / Error / RMSE / MAE / MSE / PPL / Perplexity / FID / Latency`（且不含 `↑` / `Speedup` / `Gain`）的数据列（`>= 2` 个不同数值），若 `\textbf{...}` 加粗的是全列最大值而非最小值，发出标反预警；
     - **`T10` `Win / Tie / Loss`（`W/T/L`）行和守恒核验（`warning`）**：连续 `Win & Tie & Loss`（或 `W & T & L` 或 `w/t/l` 斜杠三元组）各数据行 `W + T + L` 总数不一致时告警。
  7. **强主张词索引 `strongClaimScan[]` + `--double-blind` 致谢阻断 + `--author-info` 双向防呆**：
     - `strongClaimScan[]`：扫描 `proseOnly` 中的 `\b(?:significant|significantly|superior|robust|scalable|efficient|state-of-the-art|novel|first|always|never|prove|proves|proved)\b`，输出 `{ file, line, term, sentence }` 供检查员逐处核对证据（本身不置 `ok: false`）；
     - **双盲致谢升级阻断**：`doubleBlind === true` 时，匹配 `/\\section\*?\{\s*Acknowledg|\\begin\{acks\}/i` 从旧版 `warnings` **升级为 `anonymityLeaks[]`（`kind: 'acknowledgments_in_double_blind'`）+ 阻断 `errors[]`**！
     - **`--author-info` 联动**：传入 `--author-info` 时，若 `doubleBlind === true`，自动将其中的实名作者、单位、邮箱并入 `authorTerms` 全文（含 `%` 注释）查泄密；若 `doubleBlind === false`，扫描 `\author / \affiliation / \address / \institute / \email` 是否残留 `DUMMY_AUTHOR_RE` 模板假作者（如 `First Author`, `Sample Institute`, `author@example.com`）或未填入确认作者，命中记入 `dummyAuthorViolations[]` 与阻断 `errors[]`（注意：如 `\author{Alice Smith}` 等正常姓名绝不误报，确保 `tests/paper-tools-cli.test.mjs:1088` 100% 绿灯！）。

---

### 8.3 模块化参考手册与 19 份技能文件升级边界（归属 `be-dev-9` & `be-dev-10`）

> [!IMPORTANT]
> **零跨分片写冲突铁律**：全部 4 份新增参考手册**统一放置在 `plugin/skills/accept-paper-swarm/references/` 下（100% 由 `be-dev-9` 创建写入）**！`be-dev-10` 在升级 13 个专职角色 `SKILL.md` 时通过 `<plugin-root>/skills/accept-paper-swarm/references/<name>.md` 引用读取，绝不在各自角色目录下重复建手册，也绝不跨界写 `accept-paper-swarm/**`。

1. **`be-dev-9` 交付清单（`plugin/plugin.json`、`plugin/rules/**`、`plugin/skills/accept-paper-swarm/**`、`plugin/skills/accept-paper-swarm-deai-checker/**`）**：
   - `plugin/plugin.json`：`version` 升至 `"1.2.0"`，更新描述体现 `1+18` 专职角色（含盲读 `deai-checker`）、写前大纲预审与三区隔离交付（严禁出现 `rebuttal / response letter / point-by-point`！）；
   - `plugin/rules/AGENTS.md`：保持纯 Markdown 无 YAML frontmatter、字节数 **`<= 2048` bytes**；
   - 新建第 18 专职角色 `plugin/skills/accept-paper-swarm-deai-checker/SKILL.md`：完整定义 YAML `name: accept-paper-swarm-deai-checker`、信息隔离盲读红线（严禁读 `05-outline/**`、`08-reviews/**`、`frozen-metrics.json`、`conflicts-and-gaps.json`）、5 大学者叙事审查法、`paper-tools-cli.mjs manuscript-lint` 调用命令、独占输出 `work/{06-drafts,09-revisions}/audit/deai-*.md`、Drain-Before-Park 排空纪律与门禁状态码 `DEAI_VERDICT: PASS | REVISE`；
   - 在 `plugin/skills/accept-paper-swarm/references/` 下新建 4 份高密度规范手册（禁含个人路径字面量与裸 `$PLUGIN_ROOT`）：
     1) `academic-prose-and-expression.md`（`cs-paper` 十大文风硬禁令正反例、五步微观论证链、摘要/正文独立缩写规则、多字母算子正体、地道动词搭配、反机械填槽声明）；
     2) `rigor-and-writing-pitfalls.md`（`paper-rigor` 15 条逻辑、五位面对齐、3–4 独立贡献反凑数、Intro 八步索引、公式 10 要素与 11 数学边界 + 《写作常见问题总结》黑盒动词拆解、公式三明治、训练/推理与冻结参数分写、小基数 `pp` 双报、观察/推测/证明三级语气、四步修改序）；
     3) `figure-table-standards.md`（`paper-figure-table` 模板兼容层、纯正 `booktabs` 三线表、双模式 `Mean/Std`、表上短题+图下自包含导读、五级宽表优雅降级、`adjustbox` vs 禁窄表 `resizebox`、无障碍颜色+线型/Marker 双编码、图文四方一致性）；
     4) `iclr-review-defect-catalog.md`（《内容与论证常见问题总结》按 `sim-critic-1/2/3` 切分的 12 大高频拒稿死穴 + **25 个细分研究方向专属漏项探针** + 动笔前 8 项预审表 + 三分流裁决矩阵）；
   - 升级总控 `accept-paper-swarm/SKILL.md`、`references/brief-templates.md`（补齐第 18 角色 `deai-checker` 的 `[swarm:accept-paper-swarm]` 派单模板及大纲预审派单模板）与 `references/collaboration-playbooks.md`（接入 Stage 2b 大纲预审闭环、Stage 2d/4 `deai-checker` 双岗并行把关、双模式橙色 `\authorcheck{TBD:...}` 与 `stage-deliverable` 三区隔离交付）。

2. **`be-dev-10` 交付清单（13 个需升级的专职角色 `SKILL.md`）**：
   - `style-builder`：增加动词搭配与范文真实表题/`Mean±Std`/子图惯例提取，声明骨架仅作可选参考禁机械填槽，写入 `cs-paper §7` 禁令；
   - `asset-organizer` & `asset-checker`：接入 `resources-manifest.json` 代码 vs 结果版本核对、自提方法/模块唯一主名称与五步溯源链（拿不准发 `[query]` `@lit-researcher` 查重）、`frozen-metrics.json` 评测协议块与 `negative_or_mixed_findings[]` 诚实退化项、图片矢量/符号核查及 HITL #1 排雷；
   - `lit-researcher`：增加响应上游自创模块英文名文献撞车/换皮查重 `[query]` 职责；
   - `outline-planner`：接入 `venuePolicy` 参考顶会锚定、五位面对齐表、3–4 条独立贡献反凑数、五行章节卡、`acronym_registry[]`（唯一 `first_expand_in`）、`concept_ownership[]` + `do_not_repeat[]`、首尾衔接 `entry_hook/exit_bridge`、25 子方向探针挂载、混合弹性分片（主附同源），以及 `OUTLINE_STATUS: READY_FOR_PREREVIEW` 送交写前大纲预审闭环；
   - `draft-writer` & `draft-checker`：执行双模式受控橙色 `\authorcheck{TBD:...}`（严禁裸 `TODO` 或偷懒乱挖空，`draft-checker` 严查假缺口）、消灭黑盒动词、公式三明治、训练/推理分离、退化项诚实讨论、小基数双报、与 `@deai-checker` 并行双审；`draft-checker` 前置「脱离任务卡冷读者盲读 6 问复述测试」并运行扩充版 `manuscript-lint`（含 `--task-card`、`--glossary` 与 `strongClaimScan` 核对）；
   - `latex-typesetter` & `latex-checker`：使用 `\@ifpackageloaded{xcolor}` 自适应定义橙色 `\authorcheck` 宏防模板冲突；按 `venue-profile` 适配 `IEEEtran`（`subfig` `caption=false`）与 `elsevier-cas`（`[pos=htbp]`）；执行宽表五级优雅降级；Pass B 调用 `stage-deliverable` 导出至顶层 `deliverables/<locked_paper_folder_name>/` 并跑 `log-audit` 拦截浮动体过大与 `caption` 类冲突；
   - `sim-critic` & `critic-checker`：支持第一波写前大纲预审（`CRITIC_STATUS: PREREVIEW_READY` → `work/05-outline/audit/outline-prereview.md` + `VERDICT: PREREVIEW_PASS | PREREVIEW_REVISE`）与第二波挂载 `iclr-review-defect-catalog.md`（12 大死穴 + 25 子方向探针 + 存量代码/CSV 反向挖潜 + 三分流裁决）；
   - `paper-reviser` & `revision-checker`：执行四步修改序与四维变更爆炸半径联动表（同步含标题在内的五位面），自然学术条件句收窄主张，改完后与 `@deai-checker` 并行终审洗净改稿补丁味。

---

### 8.4 存量测试套件（`tests/*.test.mjs`）写死常量盘点与同步迁移专节（供 `be-dev-11` 精确执行）

通过对当前全量 7 个测试文件（共 174 项测试）逐行审计，以下 **6 处写死角色数/子命令数/版本号的断言位置** 已全部锁定。`be-dev-11` 必须逐项同步迁移，并新建 `tests/flow2-latex-paper-fusion.test.mjs`：

| 序号 | 文件路径与精确行号 | 当前存量写死内容 | `v1.2.0` 精确迁移要求（`be-dev-11` 执行） |
| :--- | :--- | :--- | :--- |
| **1** | `tests/helpers/swarm-fixtures.mjs:22-35` | `EXPECTED_ROLES` 硬编码 17 个角色（`CHECKER_ROLES` 推导为 8 项） | 在 `EXPECTED_ROLES` 数组末尾（`'revision-checker'` 之后）追加 `'deai-checker'`（共 **18** 项，`CHECKER_ROLES` 自动变为 **9** 项，`CHECKER_OR_CRITIC_ROLES` 自动变为 **10** 项） |
| **2** | `tests/helpers/swarm-fixtures.mjs:207-267` | `ROLE_DELIVERY_FIXTURES` 仅含 17 个角色交付夹具（被 `ownership-and-stop-gate.test.mjs:690` 循环遍历） | 新增 `'deai-checker': { token: 'DEAI_VERDICT: PASS', files: ['work/06-drafts/audit/deai-sec-01.md'] }`（漏加会导致 `fx.token` 抛 `TypeError`！） |
| **3** | `tests/ownership-and-stop-gate.test.mjs:185` *(及 L112, L150)* | `assert.equal(CHECKER_ROLES.length, 8);`（L186 `NON_CHECKER_ROLES.length` 为 `9`） | 将 L185 更新为 `assert.equal(CHECKER_ROLES.length, 9);`（L186 保持 `9` 不变）；在 `PRODUCER_OUTPUT_PATHS` 追加 `'deliverables/Sample Paper paper/main.tex'`，在 `OWN_AUDIT` 追加 `'deai-checker': 'work/06-drafts/audit/deai-sec-01.md'` |
| **4** | `tests/template-plugin.test.mjs:275,568-569` | L275 提示文本写 `expected 18 skills`；**L568–569 硬编码 `assert.equal(manifest.version, '1.1.0')` 与 `assert.equal(pkg.version, '1.1.0')`** | 将 L275 提示文本更新为 `expected 19 skills`；**将 L568 与 L569 版本断言同步更新为 `'1.2.0'`**！（同时在 `README.md` 角色表补齐 `` `deai-checker` `` 以满足 L598 循环断言） |
| **5** | `tests/collaboration-and-state.test.mjs:447-452` | `tokens` 字典列出 17 个角色的门禁状态前缀 | 在 `tokens` 字典新增 `'deai-checker': 'DEAI_VERDICT'`，验证全部 18 个专职角色 `SKILL.md` 均声明各自门禁状态码 |
| **6** | `tests/paper-tools-cli.test.mjs:1161-1170` | `assert.deepEqual([...SUBCOMMANDS], [ /* 8 项 */ ])` 硬编码 8 个子命令 | 在断言数组末尾追加第 9 项 `'stage-deliverable'`（同时保持 L166–168 `state.artifact_versions` 10 键断言、L968 `CLEAN_TEX` 断言、L1014 两次 `Notably,` 断言原封不动通过！） |

*(附：`be-dev-11` 同步更新 `package.json` 版本号至 `"1.2.0"`、更新 `scripts/validate-plugin.mjs` 顶部注释 `19-Skill / 1+18`，并更新双语 `README.md` 与 `ARCHITECTURE.md` 补入 `deai-checker`、`stage-deliverable`、写前大纲预审与三区物理隔离说明。)*

---

### 8.5 状态机扩充、代码路径与测试覆盖图（State Matrix & Test Review Diagram）

```text
[v1.2.0 Stage 2 -> Stage 4 Enhanced State Flow]
  Stage 1 Prep (style-builder + asset-organizer + lit-researcher) + resources-manifest.json
       │
       ▼
  Stage 2a: outline-planner (5-line cards + acronym_registry + concept_ownership)
       │  OUTLINE_STATUS: READY_FOR_PREREVIEW
       ▼
  Stage 2b: Outline Pre-Review [NEW]
       ├─ sim-critic-1,2 ──(CRITIC_STATUS: PREREVIEW_READY)──► prereview-critic-{1,2}.json
       └─ critic-checker ─┬─(VERDICT: PREREVIEW_REVISE)──────► @outline-planner (1-hop blueprint fix)
                          └─(VERDICT: PREREVIEW_PASS)────────► work/05-outline/audit/outline-prereview.md
                                                                      │
       ┌──────────────────────────────────────────────────────────────┘
       ▼
  Stage 2c/2d: Parallel Drafting + Dual-Gate Blind Audit [NEW]
       draft-writer-1..S (controlled \authorcheck{TBD:...} + manuscript-lint D/M/T/Acronym)
            ├──► draft-checker (cold-reader 6Q + facts/metrics/citations) ──► VERDICT: PASS|REVISE
            └──► deai-checker  (blind prose-only: anti-report/anti-audit) ──► DEAI_VERDICT: PASS|REVISE
                      │ (BOTH PASS)
                      ▼
  Stage 3: Pass A PDF -> ICLR 12-Cat + 25-Domain Blind Critics -> Asset Back-Mining Triage
                      │
                      ▼
  Stage 4: Surgical Revision + Dual-Gate Final Audit + 3-Zone Clean-Room Delivery [NEW]
       paper-reviser-1..P ──► [revision-checker (VERDICT: PASS) ∥ deai-checker (DEAI_VERDICT: PASS)]
                                      │
                                      ▼
       latex-typesetter (stage-deliverable -> deliverables/<locked_paper_folder_name>/ + SHA-256 receipt)
```

```text
NEW / UPGRADED CODE PATHS (v1.2.0)                               USER / SWARM FLOWS (v1.2.0)
[+] plugin/hooks/lib-swarm-scope.mjs                             [+] Flow D: 18th Role Blind De-AI Dual Gate
  ├── PAPER_SWARM_ROLES (18 roles, 'deai-checker' @ idx 17)        ├── [GAP] [→E2E] deai-checker writes audit/deai-*.md, blocked on
  ├── PRODUCTION_OUTPUT_GLOBS / PHASE_ISOLATION (+deliverables/**) │                sections/**, 05-outline/**, deliverables/**
  └── DEFAULT_OWNERSHIP (deai-checker, critic-checker, typesetter) └── [GAP] [→E2E] Stop gate DEAI_VERDICT requires deai-*.md (not
[+] plugin/hooks/stop-gate.mjs                                                      satisfied by draft-checker's sec-01-check.md!)
  ├── deai-checker (DEAI_VERDICT + /^deai-.+\.md$/i)             [+] Flow E: Shift-Left Outline Pre-Review Loop
  ├── outline-planner (+READY_FOR_PREREVIEW)                       └── [GAP] [→E2E] READY_FOR_PREREVIEW -> PREREVIEW_READY ->
  ├── sim-critic (+PREREVIEW_READY)                                                 PREREVIEW_REVISE / PREREVIEW_PASS (05-outline/audit)
  ├── critic-checker (+PREREVIEW_PASS|PREREVIEW_REVISE)          [+] Flow F: 3-Zone Isolation & stage-deliverable
  └── latex-typesetter (PASS_B_READY: deliverables/ || work/...)   ├── [GAP] [→E2E] stage-deliverable copies template w/ SHA-256,
[+] plugin/hooks/paper-tools-cli.mjs                               │                strips .aux/.log/.bbl/.synctex.gz, locks folder
  ├── initWorkspace() (+05-outline/audit, +deliverables, manifest) │                name across title edits, writes paper-delivery.md
  ├── stageDeliverable() (SHA-256, strip garbage, symlink guard)   └── [GAP]        blocks ../ traversal & symlink escape (exit 2)
  ├── templateProbe() (+elsevier-cas, venue_source, --author-info)[+] Flow G: Deterministic Manuscript-Lint Engines
  ├── logAudit() (+Float too large, +Too many floats, +caption)    ├── [GAP]        \authorcheck allowed default vs --strict-submission
  └── manuscriptLint()                                             ├── [GAP]        Acronym FSM (--task-card + abstract/body scopes)
      ├── \authorcheck -> pendingAuthorChecks + bodyCleanliness    ├── [GAP]        D1-D5 anti-report/anti-audit + 60+ AI plastic words
      ├── Reading-order acronym FSM + --glossary avoid_variants    ├── [GAP]        M1-M7 prose/math style + T1-T10 booktabs/float rules
      └── D1-D5 + M1-M7 + T1-T10 + strongClaimScan + author-info   └── [GAP]        45KB adversarial ReDoS < 200ms + 174 legacy green
```

**新增核心测试价值卡（v1.2.0 Test Value Cards — 供 `be-dev-11` 与 `test-designer-3` 落地于 `tests/flow2-latex-paper-fusion.test.mjs`）**：
- **Card 10（`deai-checker` 零信任锁与 `DEAI_VERDICT` 专属文件门禁）**：
  `Value: protects=deai-checker writes only audit/deai-*.md and Stop gate requires /^deai-.+\.md$/; fails_when=deai-checker edits .tex or piggybacks on sec-01-check.md; why_new=18th specialist role; seam=none; no_claim=LLM stylistic judgment`
- **Card 11（写前大纲预审 `PREREVIEW_*` 状态机流转）**：
  `Value: protects=outline-planner/sim-critic/critic-checker pre-review tokens & 05-outline/audit/outline-prereview.md gate; fails_when=PREREVIEW_PASS requires Stage-3 triage-report or skips outline-prereview.md; why_new=Stage 2b pre-review loop; seam=none; no_claim=live multi-agent chat`
- **Card 12（`stage-deliverable` 三区隔离、目录名锁定、SHA-256 防篡改与防符号链接逃逸）**：
  `Value: protects=clean <locked_paper_folder_name> export, .aux/.bbl/.log stripping, .cls/.sty SHA-256 match, and symlink/traversal rejection; fails_when=title edit renames folder, .bbl leaks, tampered .sty passes, or symlink escapes cwd; why_new=9th CLI subcommand; seam=none; no_claim=Overleaf cloud compile`
- **Card 13（`manuscript-lint` D1–D5 / M1–M7 / T1–T10 / 缩写状态机 / 受控 `\authorcheck`）**：
  `Value: protects=dual-mode \authorcheck, abstract/body & --task-card acronym FSM, avoid_variants, D1-D5, M1-M7, T1-T10, and double-blind acks/dummy-author gates; fails_when=prose math/tables false-trigger M1/M2, abstract expansion leaks to body, or 45KB payload exceeds 200ms; why_new=Flow 2 static engine; seam=none; no_claim=semantic naturalness`

---

### 8.6 Wave 2 四路零重叠并行研发分片矩阵（同步写入 `.gstack/swarm-ownership.json`）

| 并行分片 Worker | 独占可写路径（100% 物理互斥、零重叠） | 核心交付任务 |
| :--- | :--- | :--- |
| **`be-dev-8`**<br>内核钩子与 9 子命令确定性 CLI | `plugin/hooks/**`<br>`examples/**` | 1. 升级 `lib-swarm-scope.mjs`（18 角色 `PAPER_SWARM_ROLES`、`deai-checker` / `critic-checker` / `latex-typesetter` 权限、顶层 `deliverables/**` 纳入 `PRODUCTION_OUTPUT_GLOBS` 与 `PHASE_ISOLATION`）并同步 `examples/swarm-ownership.example.json`；<br>2. 升级 `stop-gate.mjs`（新增 `deai-checker` `DEAI_VERDICT` + `/^deai-.+\.md$/i` 校验、扩充大纲预审 `PREREVIEW_*` 契约、兼容顶层 `deliverables/`）；<br>3. 升级 `paper-tools-cli.mjs`（`init-workspace` + `resources-manifest.json`、新增第 9 子命令 `stage-deliverable`、升级 `template-probe`、`log-audit` 与全量 `manuscript-lint` D1–D5 / M1–M7 / T1–T10 / 阅读序缩写状态机 / `--glossary` / 受控 `\authorcheck` / `--strict-submission`）。 |
| **`be-dev-9`**<br>清单、规则、总控、第 18 角色与 4 册规范库 | `plugin/plugin.json`<br>`plugin/rules/**`<br>`plugin/skills/accept-paper-swarm/**`<br>`plugin/skills/accept-paper-swarm-deai-checker/**` | 1. 升级 `plugin/plugin.json` 至 `1.2.0`（禁含 Rebuttal 词条），核对 `plugin/rules/AGENTS.md`（`<= 2 KB` 无 frontmatter）；<br>2. 新建 `plugin/skills/accept-paper-swarm-deai-checker/SKILL.md`（信息隔离盲读 + 5 大学者叙事把关法 + `DEAI_VERDICT`）；<br>3. 在 `plugin/skills/accept-paper-swarm/references/` 下新建 4 份共享规范手册（`academic-prose-and-expression.md`, `rigor-and-writing-pitfalls.md`, `figure-table-standards.md`, `iclr-review-defect-catalog.md`）；<br>4. 升级总控 `SKILL.md`、`brief-templates.md`（18 角色模板）与 `collaboration-playbooks.md`。 |
| **`be-dev-10`**<br>13 个专职角色 `SKILL.md` 升级 | `plugin/skills/accept-paper-swarm-{style-builder,asset-organizer,asset-checker,lit-researcher,outline-planner,draft-writer,draft-checker,latex-typesetter,latex-checker,sim-critic,critic-checker,paper-reviser,revision-checker}/**` | 按 `§8.3` 逐一升级 13 个专职角色的 `SKILL.md`：挂载 `accept-paper-swarm/references/*.md` 对应手册，写入七节术语表、五行章节卡、`acronym_registry`、概念主讲锁、写前大纲预审闭环、双模式受控橙色 `\authorcheck{TBD:...}`、冷读者盲读 6 问、ICLR 12 死穴 + 25 子方向探针、与 `@deai-checker` 双岗并行调度及 `stage-deliverable` 三区隔离交付（严禁出现个人路径字面量与裸 `$PLUGIN_ROOT`）。 |
| **`be-dev-11`**<br>双语文档、校验器注释与全量测试套件 | `package.json`<br>`README.md`<br>`ARCHITECTURE.md`<br>`scripts/**`<br>`tests/**` | 1. 升级 `package.json` 至 `1.2.0`，更新 `README.md`（含 18 角色表 `` `deai-checker` `` 与 `stage-deliverable`）、`ARCHITECTURE.md` 及 `scripts/validate-plugin.mjs` 注释；<br>2. 严格按 `§8.4` 表格同步更新存量测试中写死的 6 处常量（17→18 角色、8→9 检查员、8→9 子命令、`1.1.0`→`1.2.0`），确保原 174 项测试 100% 绿灯；<br>3. 新建 `tests/flow2-latex-paper-fusion.test.mjs` 全面覆盖 Card 10–13 及 `.gstack/state-matrix-arch.jsonl` 新增状态单元，四路合拢后跑通 `npm run validate && npm test`。 |

---

## 9. `v1.3.0` · Flow 3 & Flow 4（`<=10` 页专属 `pdf-checker-v` 盲核 + 按章 `0—7` 写作标准体系）架构增量契约

### 9.0 Scope Challenge、现实核验（Reality Check）与二次形态设计比选（Design-Twice）

#### 9.0.1 Scope Challenge 与用户拍板铁律锁定
1. **最高优先级铁律（用户修订版 v2 拍板）**：
   - **铁律 ①（每 `<=10` 页独立派驻 1 个专属 `pdf-checker-v` 分片并发盲核）**：严禁让单个 `pdf-checker` 会话循环加载多批几十张大图！由 `pdf-probe` 按 `ceil(targetPages / 10)` 均分生成 `verifyShards[]` 与 `checkerTasks[]`（每片严格 `<= 10` 页，绝不跨 PDF 混装），每个 `pdf-checker-v` 全生命周期最多只读取 `<= 10` 张 300 DPI `page_NNN.png` + 跨片交界上下 5 行纯文本衔接锚点；提取端 `pdf-reader` 遇 `> 10` 页视觉 OCR 时同步生成 `visualOcrSubShards[]`（每片 `<= 10` 页）派生子分片防发散；全片完成后由 `pdf-md-lint --check-audit-coverage` 硬核验 100% 必检页无缺口且全 `VERDICT: PASS`，自动汇总产出整篇 `audit/paper-XX-check.md`。
   - **铁律 ②（专项成品净室目录与跨项目热复用）**：打通 **模式 A（全流程写论文）/ 模式 B（批量 PDF 转高保真 MD → `deliverables/pdf-markdown/<pdfSlug>/`）/ 模式 C（按章写作标准包提炼 → `deliverables/writing-standards/`，默认附带 `exemplars-md/`，可选 `--no-exemplars-md`）/ 模式 D（存量 `.bib` 体检）**，并支持将沉淀标准包放入 `inputs/writing-standards/` 免重提炼热复用；净室导出 100% 剥离 `process/**` 与 `audit/**`。
   - **铁律 ③（第 4 栏 `[SLOT]` 骨架与 `<=35` 词短例证分列隔离）**：左侧主列 100% 去专名、去裸实验数字并绑死使用场景与成立条件；右侧独立列放带 `[P1 §3.2 ¶1]` 坐标的短例证（硬限 `<= 35` 英文词）。
   - **铁律 ④（超长范文 300 DPI 看图盲核范围）**：模式 B 无条件 100% 全页盲核；模式 A 对「主正文 + 参考文献 + 含公式/表格/算法框/扫描乱码的附录页」100% 300 DPI 分片盲核，纯散文长附录页走 `pdf-md-lint` 静态门禁。
2. **维持 `1 + 18` 角色编制零膨胀与投稿前范围纯洁性**：`PAPER_SWARM_ROLES` 严格保持现有 18 个专职角色（顺序下标 `0..17` 一字不动），严禁在 `plugin/**`、`README.md`、`package.json` 引入 `rebuttal / response letter / point-by-point`。

#### 9.0.2 Reality Check（`v1.3.0` Tier-1 代码与存量 195 单测实证回执）

| Premise / Check | Claim | Receipt (`file:line`) | Verdict |
| :--- | :--- | :--- | :--- |
| `SUBCOMMANDS` 精确数组与版本硬断言 | `paper-tools-cli.test.mjs` 精确断言 9 项 `SUBCOMMANDS`；`template-plugin.test.mjs` 精确断言 `manifest.version === '1.2.0'` 与 `pkg.version === '1.2.0'` | `tests/paper-tools-cli.test.mjs:1161-1171`, `tests/template-plugin.test.mjs:568-569` | VERIFIED |
| `ROLE_DELIVERY_FIXTURES` 遍历门禁雷区 | `ownership-and-stop-gate.test.mjs` 对全部 18 角色逐一挂载 `ROLE_DELIVERY_FIXTURES[role].files` 测 `stop-gate`；当前 `pdf-reader` 缺 `.layout.json`，`style-builder` 缺 `sections/std-*.md` | `tests/helpers/swarm-fixtures.mjs:209-218`, `tests/ownership-and-stop-gate.test.mjs:692-708` | VERIFIED |
| `state.json` 与 `resources-manifest.json` Schema 锁死 | 存量测试锁死 `state.artifact_versions` 精确 10 键、`state.schema_version === '1.0.0'` 以及 `resources-manifest.schema_version === '1.2.0'` | `tests/paper-tools-cli.test.mjs:162,166-168`, `tests/flow2-latex-paper-fusion.test.mjs:429` | VERIFIED |
| 七节术语表键名静默错位与章节标题断言 | `renderSevenSectionGlossaryMarkdown` 仅读旧键 `method_terms / datasets_and_baselines / math_notation[] / notes`，且测试正则锁死 `^## 1..7\.\s+` 七节标题 | `plugin/hooks/paper-tools-cli.mjs:6749-6820`, `tests/flow2-latex-paper-fusion.test.mjs:538-542` | VERIFIED |
| `manuscript-lint` 对 `.md` 未豁免代码块与反例区 | `.md` 输入下 `isTex = false`，未屏蔽围栏代码块与反例标记，直接扫 `WORKFLOW_FILENAME_LEAK_RE` / `D1–D5` 导致标准第 7 节误报 | `plugin/hooks/paper-tools-cli.mjs:5997,6074-6097,6208` | VERIFIED |
| CSO 边界：`process.cwd()` 默认锚定、Junction 防逃逸与零个人路径 | 省略 `--cwd` 默认锚定 `process.cwd()`；`assertSafeOutputTarget` 逐级 `lstatSync` 拦软链/Junction；`validate-plugin.mjs` 硬拦 `plugin/` 内个人主目录字面量 | `plugin/hooks/paper-tools-cli.mjs:74-84,6673-6699`, `scripts/validate-plugin.mjs:323-335` | VERIFIED |

```text
REALITY: premise-table pass 6/6 v1.3.0 codebase & 195-test compatibility premises verified against source unverified=0 plugin/hooks/paper-tools-cli.mjs:6673
REALITY: already-done pass git working tree is v1.2.0 (9 subcommands, 195 tests); pdf-probe/pdf-render-pages/pdf-md-lint/style-lint not yet built plugin/hooks/paper-tools-cli.mjs:7222
REALITY: surface-check pass Verified all 9 existing CLI subcommands, stop-gate contracts, and validate-plugin rules plugin/hooks/stop-gate.mjs:116
REALITY: binding-decisions pass User v2 plan locked: <=10-page dedicated pdf-checker-v shards, Mode B/C deliverables + exemplars-md, [SLOT] vs <=35w example, appendix scope docs/specs/accept-paper-swarm-spec.md:459
REALITY: numbers pass 1+18=19 skills [measured: plugin/hooks/lib-swarm-scope.mjs:26], 9->13 CLI subcommands [measured: §9.2], 195 baseline tests [measured: board #148], <100ms 60KB O(N) budget [measured: tests/flow2-latex-paper-fusion.test.mjs:1341] plugin/hooks/lib-swarm-scope.mjs:26
REALITY: deferred-asks pass Post-submission reviewer rebuttal & automated GPU training remain explicitly deferred to v2.0.0 docs/specs/accept-paper-swarm-spec.md:28
REALITY: pr-count pass Single cohesive v1.3.0 wave partitioned into 4 zero-overlap developer shards (be-dev-12..15) .gstack/swarm-ownership.json:1
```

#### 9.0.3 二次形态设计比选（Two Shapes Before One）与八大红旗筛查
- **候选形态 A（单实例循环看图 + 勉强魔改 `manuscript-lint` 扫写作标准）**：
  - 让单个 `pdf-checker` 在同一上下文连续读取 3~6 批共 30~50 张 300 DPI PNG；不建独立 `style-lint`，给 `manuscript-lint` 打一堆 `--is-style-doc` 分支补丁；用 LLM 手算页码切分并手写 Python 渲染命令。
  - *否决原因*：单会话累图直接触发多模态视觉注意力稀释（Visual Lost-in-the-Middle），违反用户第 1 铁律；把“检查按章 `0—7` 栏模板结构/槽位去词汇化/三态术语”硬塞进面向 `.tex` 手稿的 `manuscript-lint` 会造成严重职责耦合与回归风险。
- **候选形态 B（确定性分片规划器 + 独立 `<=10` 页 `pdf-checker-v` 盲核合龙 + 专职 `style-lint` 六引擎 — 选定方案）**：
  - 在 `paper-tools-cli.mjs` 新增 4 个职责正交的深模块子命令：`pdf-probe`（三层测页数 + `<=25` 页提取段 + `<=10` 页 `verifyShards[]` / `checkerTasks[]` 零跨篇派单生成）、`pdf-render-pages`（受控 Brain Scratch 白名单 + 300 DPI 四级零安装降级渲染 + 跨片 5 行衔接锚点）、`pdf-md-lint`（L1–L10 静态门禁 + 按章派生 + `--check-audit-coverage` 多片 100% 合龙归并）、`style-lint`（S1–S6 作用域感知写作标准门禁）；
  - 复用 `lib-swarm-scope.mjs` 原生 `baseShardRole('pdf-checker-v') -> 'pdf-checker'` 与 `baseShardRole('style-builder-c') -> 'style-builder'`，实现 **0 角色膨胀、100% 并发分片隔离**。
- **八大架构红旗逐项清零（Eight Red Flags Screen）**：
  1. *Shallow module* → 消除：4 个高层 CLI 子命令隐藏 PDF 二进制流页树解析、Poppler 补零重命名归一化、PNG IHDR 像素校验、SHA-256 脏页比对与槽位断词 10-gram 哈希细节。
  2. *Information leakage* → 消除：平衡切分算法收敛于单一纯函数 `computeBalancedRanges`，Brain Scratch 白名单收敛于 `resolveSafeRenderDir`。
  3. *Temporal decomposition* → 消除：按领域实体（PDF Probe/Plan、Page Rasterizer、Exemplar MD Lint、Style Pack Lint、Clean-Room Stager）正交划分。
  4. *Pass-through method* → 消除：新增 4 子命令全部导出同名纯同步 ESM 函数供进程内单测直接调用。
  5. *Split ownership* → 消除：每个 `pdf-checker-v` 独占写自己的 `work/01-exemplars/audit/shards/paper-XX-pAAA-BBB-check.md`，互不抢写同一文件；整篇 `audit/paper-XX-check.md` 由 `--check-audit-coverage` 确定性归并生成。
  6. *Two ways to do one task* → 消除：废除 `style-checker` 临时手写 `node -e` 抽骨架脚本与 `110 DPI` 抽样命令，统一收口至 `style-lint` 与 `pdf-render-pages --dpi 300`。
  7. *Importable internals / Personal-path trap* → 强制护栏：`resolveSafeRenderDir` 动态调用 `path.join(homeDir(), '.gemini', 'antigravity', 'brain')`，`plugin/**` 全境零个人目录字面量。
  8. *Hand-synced list* → 消除：`DEFAULT_OWNERSHIP` 与 `examples/swarm-ownership.example.json` 同源同步，`SUBCOMMANDS` 13 项注册表单一真值源。

---

### 9.1 零信任内核钩子与门禁微调精确契约（`lib-swarm-scope.mjs`、`examples/swarm-ownership.example.json`、`stop-gate.mjs` — 归属 `be-dev-12`）

#### 9.1.1 `plugin/hooks/lib-swarm-scope.mjs` & `examples/swarm-ownership.example.json`
1. **`PAPER_SWARM_ROLES` 保持 18 个专职角色不变（下标 `0..17` 零改动）**：
   - 原生 `baseShardRole(role)`（`String(role).toLowerCase().replace(/-\d+$/, '')`）自动将 `pdf-checker-1..V` 映射为 `'pdf-checker'`、将 `style-builder-1..C` 映射为 `'style-builder'`、将 `pdf-reader-1..N` 映射为 `'pdf-reader'`。
2. **`PRODUCTION_OUTPUT_GLOBS` 扩充（激活 Invariant III 保护 `work/02-style/process/**`）**：
   - 在 `'work/02-style/output/**'` 之后新增 `'work/02-style/process/**'`：确保 `style-checker` 及全部 `*-checker` / `sim-critic` 在内核硬不变量层被 **100% 硬拦截篡改 `work/02-style/process/**`**（即使 `ownership.json` 缺失或误配也无法绕过）。
3. **`DEFAULT_OWNERSHIP` 精确增量（并 1:1 同步写入 `examples/swarm-ownership.example.json`）**：
   - **`'style-builder'`**：`allow` 升级为 `['work/02-style/output/**', 'work/02-style/process/**', 'work/blackboard/tickets/style-builder*.json']`，`deny` 保持 `['work/**/audit/**', 'src/**', 'data/**']`；
   - **`'style-checker'`**：`deny` 升级为 `['work/02-style/output/**', 'work/02-style/process/**', 'work/deliverables/**', 'deliverables/**']`（显式声明禁写 `process/**`）；
   - **`'pdf-checker'`**：保持 `allow: ['work/01-exemplars/audit/**', 'work/blackboard/state.json', 'work/blackboard/tickets/pdf-checker*.json']`（通配符 `'work/01-exemplars/audit/**'` 天然覆盖分片报告 `'work/01-exemplars/audit/shards/**'`、批次记录 `'work/01-exemplars/audit/batches/**'`、指纹基线 `'work/01-exemplars/audit/*.lint.json'` 与整篇汇总 `'work/01-exemplars/audit/*.md'`）。

#### 9.1.2 `plugin/hooks/stop-gate.mjs` 精确升级规格
新增常量：
```js
const LAYOUT_JSON_RE = /\.layout\.json$/i;
const STD_CHAPTER_MD_RE = /^std-(?!cross-check\.md$)[a-z0-9-]+\.md$/i;
```
精确升级以下 3 个角色契约（其余 15 个角色契约一字不动）：

| 角色键名 | `statusRe` 与 `passThrough` | 磁盘物理非空文件校验逻辑（`ctx.hasExplicitCwd === true`） |
| :--- | :--- | :--- |
| **`pdf-reader`** | `PDF_STATUS:\s*(READY_FOR_CHECK\|REVISED\|UNREADABLE\|BLOCKED)\b/i`<br>`passThrough: ['BLOCKED', 'UNREADABLE']` | 同时校验非空 `.md` 与非空 `.layout.json`：<br>`requireDir(ctx, '01-exemplars/parsed', MD_RE, '.md parsed exemplar') \|\| requireDir(ctx, '01-exemplars/parsed', LAYOUT_JSON_RE, '.layout.json layout index')` |
| **`pdf-checker`** | `VERDICT:\s*(PASS\|REVISE\|UNREADABLE)\b/i`<br>`passThrough: []` | 保持递归目录扫描 `requireDir(ctx, '01-exemplars/audit', MD_RE, '.md check report')`（因 `hasNonEmptyFileIn` 递归遍历子目录 `depth <= 8`，天然同时兼容分片 `pdf-checker-1..V` 产出的 `work/01-exemplars/audit/shards/*.md` 与整篇汇总 `work/01-exemplars/audit/*.md`） |
| **`style-builder`** | `STYLE_STATUS:\s*(READY_FOR_CHECK\|REVISED\|BLOCKED)\b/i`<br>`passThrough: ['BLOCKED']` | 区分分片助手与主实例：<br>• **分片助手（`/^style-builder-\d+$/i.test(ctx.workerRole)`）**：校验 `requireDir(ctx, '02-style/output/sections', STD_CHAPTER_MD_RE, 'sections/std-*.md chapter standard') \|\| requireDir(ctx, '02-style/process', JSON_RE, 'process/*.json shard record')`；<br>• **主 `style-builder`**：校验 `requireFiles(ctx, ['02-style/output/writing-standard.md', '02-style/output/terminology-glossary.json', '02-style/output/quarantine-blacklist.json', '02-style/output/sections/std-cross-check.md']) \|\| requireDir(ctx, '02-style/output/sections', STD_CHAPTER_MD_RE, 'sections/std-*.md chapter standard')`（注：`STD_CHAPTER_MD_RE` 显式排除 `std-cross-check.md`，防止仅写 `std-cross-check.md` 而无任何章节 `std-*.md` 时蒙混过关！） |

---

### 9.2 `plugin/hooks/paper-tools-cli.mjs` 全方位升级契约（9 → 13 子命令 + CSO 加固 — 归属 `be-dev-12`）

#### 9.2.0 子命令注册表（9 → 13）与全局 CSO 安全/性能硬红线
```js
export const SUBCOMMANDS = Object.freeze([
  'init-workspace',
  'bib-canonicalize',
  'bib-audit',
  'citation-map',
  'lit-lookup',
  'template-probe',
  'log-audit',
  'manuscript-lint',
  'stage-deliverable',
  'pdf-probe',
  'pdf-render-pages',
  'pdf-md-lint',
  'style-lint',
]);
```
- **CSO 五大强制安全护栏（全 13 子命令统一执行，`reviewer-cso-4` 逐条对抗验收）**：
  1. **省略 `--cwd` 默认锚定 `process.cwd()`**：`runCli` 与全部导出函数默认 `cwd = process.cwd()`；未显式开启 `--allow-external-input` 时，任何 `../` 越出 `cwd` 的输入或输出路径一律抛 `PaperToolsError(..., 2)`（退出码 `2`）。
  2. **逐级 `assertSafeOutputTarget` 防软链 / Windows Junction 写逃逸**：所有落盘目标（`pdf-plan.json`、`cache/`、`pdf-render-pages --out-dir`、`--split-chapters-out`、`--summary-report-out`、`--out`、`stage-deliverable` 三种模式全部目标树）写入前必须逐级 `fs.lstatSync` 检查路径分量，凡存在 `isSymbolicLink()`（含 Windows Junction）或落入只读保护目录（`inputs/**, src/**, data/**, results/**, raw/**, code/**, datasets/**, .accept-paper-swarm/**`）一律抛退出码 `2`，零字节穿透写入。
  3. **NTFS ADS、NUL 字节、设备文件与 `%PDF-` 魔数校验**：拒绝含 `\0`、Windows NTFS 交替数据流 `:`、Windows 保留设备名（`CON/PRN/AUX/NUL/COM1..9/LPT1..9`）、非普通文件（FIFO/设备节点）与悬空软链；读取任何 `.pdf` 前校验前 1024 字节必含 `%PDF-` 魔数，防伪装文本泄露；纯 Node 解析 PDF 压缩流时 `zlib.inflateSync` 必须设置 `{ maxOutputLength: 4 * 1024 * 1024 }`（单 PDF 累计上限 `32 MB`）防解压炸弹。
  4. **零命令注入与零宿主污染**：外部工具探测与渲染一律使用 `spawnSync(bin, argsArray, { shell: false, timeout: ... })`；Python `-c` 脚本使用静态常量字符串并将文件路径通过 `sys.argv[1..]` 传入（**严禁将路径拼接进代码字符串**）；**严禁执行 `pip install`**。
  5. **全线性 $O(N)$ 防 ReDoS 与原型污染免疫**：严禁嵌套不确定量词正则，60KB 恶意长行压测耗时严格 **`< 100 ms`**；全部动态字典使用 `Map` 或 `Object.create(null)` + `FORBIDDEN_OBJECT_KEYS` 过滤。

#### 9.2.1 `init-workspace` 升级契约
- **`WORKSPACE_DIRS` 扩充（25 → 30 项）**：新增 `'work/01-exemplars/cache'`、`'work/01-exemplars/audit/shards'`、`'work/01-exemplars/audit/batches'`、`'work/02-style/output/sections'`、`'work/02-style/process'`（**必须保留 `'work/deliverables/latex-source'` 与顶层 `'deliverables'`**）。
- **存量单测零破坏红线**：`defaultStateJson()` 中的 `schema_version` 保持 `'1.0.0'`、`artifact_versions` **严格保持原有 10 个键名不变**；`defaultResourcesManifest()` 中的 `schema_version` **严格保持 `'1.2.0'` 不变**（保护 `tests/flow2-latex-paper-fusion.test.mjs:429` 断言！）。

#### 9.2.2 新增第 10 子命令：`pdf-probe` / `export function pdfProbe(options)`
- **CLI 命令格式**：
  ```bash
  node "<plugin-root>/hooks/paper-tools-cli.mjs" pdf-probe [--cwd <dir>] \
    --input <pdfDirOrCommaSeparatedFiles> [--allow-external-input] \
    [--mode <full-paper|pdf-markdown>] [--out-plan <work/01-exemplars/pdf-plan.json>] \
    [--cache-dir <work/01-exemplars/cache>] [--max-extract-pages 25] \
    [--max-verify-pages 10] [--preextract] [--pretty]
  ```
- **ESM 导出函数签名**：
  ```js
  export function computeBalancedRanges(pagesOrCount, maxPerChunk)
  export function pdfProbe({
    cwd = process.cwd(),
    input,                                          // 必填：目录路径、单文件路径或逗号分隔/数组路径
    allowExternalInput = false,                     // 默认 false 强制位于 cwd 内；true 允许只读解析外部真实 .pdf（严验 %PDF- 魔数、绝不写源目录）
    mode = 'full-paper',                            // 'full-paper' | 'pdf-markdown'
    outPlanPath = 'work/01-exemplars/pdf-plan.json',// 传 null/false 时仅返回内存对象不写盘
    cacheDir = 'work/01-exemplars/cache',
    maxExtractPages = 25,                           // 合法范围 1..50，默认 25
    maxVerifyPages = 10,                            // 硬约束 1..10（<1 或 >10 直接抛 PaperToolsError exitCode=2，物理锁死单片 <=10 页铁律！）
    preextract = false,
    probeTools = true,
    toolsOverride = null,                           // 单测注入桩：允许离线模拟无外部工具或指定工具可用性
  } = {})
  ```
- **核心确定性算法与返回契约**：
  1. **输入枚举与安全校验**：扫描目录（按文件名字母序稳定排列 `.pdf`）或文件列表；逐个校验非 ADS、非设备名、非悬空软链（`allowExternalInput === false` 时真实路径必须在 `cwd` 内）、普通文件且前 1024 字节含 `%PDF-` 魔数（违规抛退出码 `2`；目录内无 `.pdf` 时抛退出码 `2`）。为每篇分配 `exemplarId: "paper-01" .. "paper-NN"` 与碰撞消歧后的安全 `pdfSlug`。
  2. **零安装工具链探测（`availableTools`）**：只读探测 `pdfinfo`、`pdftotext`、`pdftoppm`、`magick`、`mineru`、`marker_single`、`docling` 及 `python/python3/py` 模块 `{ fitz, pdfplumber, pypdfium2, pdf2image, pypdf }`。
  3. **三层兜底页数与单页特征探测**：
     - Tier 1：`pymupdf (fitz)` / `pdfplumber`；Tier 2：`pdfinfo` + `pdftotext`；
     - **Tier 3（纯 Node.js Buffer 零外部依赖兜底 — 保证任何无 Python/Poppler 环境精确跑通单测！）**：线性扫描 PDF Buffer 统计 `/Type\s*\/Page\b(?!s)` 叶子页对象数（若 PDF 1.5+ 使用压缩对象流导致叶子匹配为 `0`，回退提取 `/Type\s*\/Pages\b[\s\S]{0,300}?\/Count\s+(\d+)` 的最大根计数），检测 `/Encrypt\b` 字典，并支持从非压缩流及受控 `FlateDecode` 流（`maxOutputLength: 4MB`）提取单页文本以供无外部工具环境下的 `--preextract` 与附录特征识别！
  4. **提取段规划（`extractChunks[]`）与 `>10` 页视觉 OCR 子分片（`visualOcrSubShards[]`）**：
     - `pageCount <= maxExtractPages`（默认 `25`）：单段 `1..pageCount`（`chunkCount = 1`）；
     - `pageCount > 25`：调用 `computeBalancedRanges(pageCount, 25)` 按 `chunks = Math.ceil(P / 25)` 均摊余数，每段页数严格落在 **`13..25` 页**（相邻段差 `<= 1` 页，闭区间零重叠）；
     - 识别空白扫描页 `emptyTextPages[]` 与含 `\uFFFD` / `(cid:\d+)` / PUA `[\uE000-\uF8FF]` 高乱码页 `garbledTextPages[]` 的并集 `visualOcrPages[]`：当 `visualOcrPages.length > 10` 时，调用 `computeBalancedRanges(visualOcrPages, 10)` 生成 `visualOcrSubShards[]`（**每片严格 `<= 10` 页**），供 `pdf-reader-k` 派生视觉子分片防累图发散。
  5. **必看图页集计算与独立检查员分片（`verifyShards[]` & 顶层 `checkerTasks[]`）**：
     - **`mode === 'pdf-markdown'`（模式 B）**：`targetVerifyPages = [1..pageCount]`（100% 全页无条件必查），`staticOnlyAppendixPages = []`。
     - **`mode === 'full-paper'`（模式 A）**：当 `pageCount <= 20` 或缺乏可靠文本层（如扫描件）时 `targetVerifyPages = [1..pageCount]`；当 `pageCount > 20` 且存在附录（`References / Bibliography` 之后或匹配 `/^(?:Appendix|Supplementary)\b/im` 的起始页 `appendixStartPage`）时，主正文与参考文献页 `1 .. appendixStartPage - 1` **100% 纳入**，附录页中凡含数学公式符号/方程环境、`Table \d+`/对齐数值列、`Algorithm \d+`、`Theorem/Lemma/Proposition/Proof` 或扫描乱码特征的页面 **100% 纳入 `targetVerifyPages`**，仅纯散文附录页归入 `staticOnlyAppendixPages[]`。
     - 对每篇论文的 `targetVerifyPages` 调用 `computeBalancedRanges(targetVerifyPages, maxVerifyPages)`（`maxVerifyPages <= 10`）生成本篇专属 `verifyShards[]`（**绝不跨 PDF 混装，每片严格 `1 <= pages.length <= 10`**），并跨全部论文按序编号生成顶层 `checkerTasks[]`（对应 `pdf-checker-1 .. pdf-checker-V`，含 `checkerIndex`, `checkerRole`, `exemplarId`, `pdfSlug`, `pdfPath`, `parsedMdPath`, `layoutPath`, `paperShardIndex`, `paperTotalShards`, `pages`, `pageStart`, `pageEnd`, `pageSpec`, `auditShardReportPath: "work/01-exemplars/audit/shards/paper-XX-pAAA-BBB-check.md"`, `auditPaperSummaryPath: "work/01-exemplars/audit/paper-XX-check.md"`, `taskBrief`）。
     - 启用 `--preextract` 时，将每页预提取文本原子写入 `work/01-exemplars/cache/paper-XX/pages/page_001.txt .. page_PPP.txt`（经 `assertSafeOutputTarget` 校验）。

#### 9.2.3 新增第 11 子命令：`pdf-render-pages` / `export function pdfRenderPages(options)`
- **CLI 命令格式**：
  ```bash
  node "<plugin-root>/hooks/paper-tools-cli.mjs" pdf-render-pages [--cwd <dir>] \
    --pdf <path> --out-dir <scratchOrWorkspaceDir> [--allow-external-input] \
    [--dpi 300] [--pages <all|1-8|4,6,15>] [--max-batch-size 10] \
    [--md <work/01-exemplars/parsed/paper-01.md>] [--boundary-context-lines 5] \
    [--no-render] [--force] [--pretty]
  ```
- **ESM 导出函数签名**：
  ```js
  export function resolveSafeRenderDir(outDir, cwd)
  export function readPngDimensions(filePath)
  export function pdfRenderPages({
    cwd = process.cwd(),
    pdfPath,
    outDir,
    allowExternalInput = false,
    dpi = 300,
    pages = 'all',                // 'all' | '1-8' | '4,6,15' | number[]
    maxBatchSize = 10,            // 硬约束 1..10（越界抛退出码 2）
    mdPath,                       // 可选：传入时绑定 mdStartLine..mdEndLine 与上下 5 行跨片衔接锚点
    boundaryContextLines = 5,
    noRender = false,
    force = false,
    probeTools = true,
    toolsOverride = null,
    renderImpl = null,            // 单测注入桩：可在无渲染器宿主机模拟落盘测试 PNG
  } = {})
  ```
- **核心契约**：
  1. **`resolveSafeRenderDir(outDir, cwd)` 安全白名单（严禁字面量个人路径！）**：
     - 动态计算 `const brainRoot = path.join(homeDir(), '.gemini', 'antigravity', 'brain');`；
     - 仅放行两类目录：① `cwd` 内非只读保护目录（排除 `inputs, src, data, results, raw, code, datasets, .accept-paper-swarm`），或 ② `brainRoot` 下匹配 `<conv-id>/scratch` 或 `<conv-id>/scratch/**` 的子目录（**严禁放行 `<conv-id>/.system_generated/**` 等非 `scratch` 路径**！）；
     - 对上述两类路径均执行逐级 `fs.lstatSync` 软链/Windows Junction 拦截，违规一律抛退出码 `2`。
  2. **300 DPI 四级自动降级渲染与无渲染器优雅降级**：
     - 降级顺序：`pymupdf (fitz)` → `pdftoppm -png -r <dpi>` → `pypdfium2 / pdf2image` → `magick -density <dpi>`；
     - 输出统一原子重命名为至少 3 位零填充 `page_001.png`（`pageCount >= 1000` 时 4 位），彻底抹平 Poppler `p-1.png` / `p-01.png` 差异；
     - **PNG IHDR 校验与缓存跳过**：`readPngDimensions` 校验 8 字节 PNG 签名 `\x89PNG\r\n\x1a\n` 与 `IHDR` 块 `width > 0 && height > 0`；非 `force` 模式下已有合格 PNG 直接 `cachedCount++` 毫秒跳过；
     - **无渲染器不崩溃契约**：当宿主机上述四类渲染器均不可用且未传 `renderImpl` 时，**绝不抛异常崩溃**，返回 `{ ok: true, rendererAvailable: false, rendererUsed: null, renderedCount: 0, cachedCount, renderWarnings: [...], verifyBatches, errors: [], warnings: [...] }`（退出码 `0`）。
  3. **分片行号绑定与跨片交界 5 行衔接锚点（`prevBoundaryContext` / `nextBoundaryContext`）**：
     - 将目标页按 `computeBalancedRanges(targetPages, maxBatchSize)` 切为 `verifyBatches[]`（每批 `<= 10` 页）；
     - 传入 `mdPath` 时，解析 `<!-- page: N -->` 行号区间 `pageSpans`，为每个批次填充精确 `mdStartLine`、`mdEndLine`，以及紧邻 `mdStartLine` 之前的最多 `boundaryContextLines`（默认 `5`）行非空纯文本 **`prevBoundaryContext: { lines: [{ line, text }], text } | null`**（首片 `pageStart === 1` 时为 `null`）和紧邻 `mdEndLine` 之后的最多 `5` 行非空纯文本 **`nextBoundaryContext: { lines: [{ line, text }], text } | null`**（末片 `pageEnd >= totalMdPages` 时为 `null`）。

#### 9.2.4 新增第 12 子命令：`pdf-md-lint` / `export function pdfMdLint(options)`
- **CLI 命令格式**：
  ```bash
  node "<plugin-root>/hooks/paper-tools-cli.mjs" pdf-md-lint [--cwd <dir>] \
    --md <work/01-exemplars/parsed/paper-01.md> \
    [--layout <work/01-exemplars/parsed/paper-01.layout.json>] \
    [--pdf <path> | --expected-pages <P>] [--allow-external-input] \
    [--expected-lang <auto|en|zh>] \
    [--baseline <work/01-exemplars/audit/paper-01.lint.json>] \
    [--allowed-dirty-pages "4,6,15"] \
    [--split-chapters-out <work/01-exemplars/parsed/paper-01>] \
    [--check-audit-coverage <work/01-exemplars/audit/shards>] \
    [--plan <work/01-exemplars/pdf-plan.json>] [--exemplar-id <paper-01>] \
    [--summary-report-out <work/01-exemplars/audit/paper-01-check.md>] \
    [--out <work/01-exemplars/audit/paper-01.lint.json>] [--pretty]
  ```
- **ESM 导出签名与 10 项静态门禁 + 2 项派生/合龙动作**：
  ```js
  export function pdfMdLint({
    cwd = process.cwd(),
    mdPath,
    layoutPath,
    pdfPath,
    allowExternalInput = false,
    expectedPages,
    expectedLang = 'auto',        // 'auto' | 'en' | 'zh'
    baselinePath,
    allowedDirtyPages,            // string "4,6,15" | number[]
    splitChaptersOut,
    checkAuditCoverageDir,
    planPath,
    exemplarId,
    summaryReportOut,
    outPath,
  } = {})
  ```
  - **L1（连续页锚点）**：校验 `<!-- page: 1 --> .. <!-- page: P -->` 从 `1` 起严格连续递增、无缺号、无重号、无乱序，且与 `expectedPages` / `layout.page_count` 一致（违规报 `error`），生成 `pageSpans[]`。
  - **L2（来源元数据注释）**：检查顶部 `<!-- source: ... | pages: P ... -->`（缺失报 `warning`，声明页数与 `P` 冲突报 `error`）。
  - **L3（公式/环境配平与禁 `\(...\)/\[...\]`）**：屏蔽代码块后，硬拦违禁定界符 `\(`、`\)`、`\[`、`\]`（`error`），逐段核验 `$$...$$`、行内 `$...$`（排除货币 `$100` 与转义 `\$`）、花括号 `{}`、`\left/\right`、`\begin{env}/\end{env}` 成对配平（未闭合报 `error` 含精确 `page` + `line`）。
  - **L4（乱码字符硬拦截）**：扫描 `U+FFFD` (`\uFFFD`)、`/\(cid:\d+\)/g`、PUA 私用区 `[\uE000-\uF8FF]` 及非法控制字符（命中报 `error`）。
  - **L5（语言零翻译守恒探针 + 禁表格偷懒占位符）**：
     - 剥离 HTML 注释 `<!-- ... -->` 与代码块后：当主导语种为英文（`expectedLang === 'en'`，或 `'auto'` 下拉丁学术词 `>= 60` 且拉丁字母数 `>= 3 *` 汉字数）时，正文中出现任何连续中文短语 `[\u4e00-\u9fff]{4,}`（排除顶栏允许的 `> 来源:` 元信息头）立即报阻断 `error`（`kind: 'language_translation_violation'`）；
     - 硬拦一切偷懒省略与表格占位符：`/\[\s*(?:Table|表)\s*\d+[^\]]*(?:详见原文|see original|omitted|placeholder)[^\]]*\]/i`、`/详见原文\s*PDF/i`、`/\.\.\.\s*rest of (?:table|section) omitted/i`、`/^\s*>\s*\*\*\[Table\s+\d+.*\]\*\*/im`、`/\[\s*(?:TODO|TBD|略|此处省略)\s*\]/i`（命中报阻断 `error`，`kind: 'lazy_table_placeholder'`）。
  - **L6（管道表几何列对齐）**：线性解析所有 Markdown 管道表，校验分隔行存在且每行非转义 `|` 单元格列数严格等于表头列数（错列报 `error`）。
  - **L7（参考文献区连号与反粘连）**：检查 `References / Bibliography / 参考文献` 章节，若采用 `[1]..[R]` 编号制，硬拦跳号缺条与同行粘连多个 `[k]` 条目（如同一行出现 `[43] ... [44]` 报 `error`）。
  - **L8（`.layout.json` 交叉对账）**：传入 `layoutPath` 时校验 `page_count === P`、`reference_count`（若声明）等于实际文献条目数、`sections[]` 标题在正文中存在（不符报 `error`；表/图计数微差报 `warning`）。
  - **L9（跨页重复页眉/行号残留告警）**：检测跨 `>= 3` 页在页锚点首尾重复出现的相同短行或连续 `>= 5` 行递增审稿行号（报 `warning`）。
  - **L10（每页归一化 SHA-256 `pageFingerprints` 与越界篡改锁）**：输出 `pageFingerprints: Record<string, string>`；传入 `baselinePath` 时对比输出 `actuallyModifiedPages: number[]`；同时传入 `allowedDirtyPages` 时，任何不在白名单内的被改页记入 `unexpectedlyModifiedPages: number[]` 并推入阻断 `errors[]`！
  - **`--split-chapters-out <dir>` 按章切片自动派生**：经 `assertSafeOutputTarget` 校验后，按顶层章节切分生成 `00-frontmatter.md`、`01-<slug>.md` .. `NN-references.md` + `README.md` 导航索引表，返回 `chapterFiles: string[]`。
  - **`--check-audit-coverage <shards-dir>` 分片覆盖率合龙与整篇报告归并**：
     - 从 `planPath`（或默认 `work/01-exemplars/pdf-plan.json` 对应 `exemplarId`，无计划文件时默认全页 `[1..P]`）读取必检页集 `targetVerifyPages`；
     - 扫描 `<shards-dir>` 下归属该 `exemplarId` 的分片报告（如 `paper-01-p001-008-check.md`）：硬校验 ① 每个分片覆盖页数 **`<= 10` 页**（超 10 页报 `error`）；② 每个分片最终结论均为 **`VERDICT: PASS`**（含 `REVISE`/`UNREADABLE`/无结论报 `error`）；③ 全部分片覆盖页并集 100% 覆盖 `targetVerifyPages` 无任何漏页或重叠（缺页记入 `missingAuditPages[]` 并报 `error`）；
     - 全部通过时，`auditCoverage: { ok: true, shardCount, coveredPages, missingAuditPages: [], summaryReportPath }`，自动将各分片报告汇总写入 `summaryReportOut`（默认 `work/01-exemplars/audit/<exemplarId>-check.md`，末尾签发 `VERDICT: PASS`）！

#### 9.2.5 新增第 13 子命令：`style-lint` / `export function styleLint(options)`
- **CLI 命令格式**：
  ```bash
  node "<plugin-root>/hooks/paper-tools-cli.mjs" style-lint [--cwd <dir>] \
    [--style-dir <work/02-style/output>] [--process-dir <work/02-style/process>] \
    [--exemplars-dir <work/01-exemplars/parsed>] [--user-dirs "src,results,inputs/notes"] \
    [--mode <full|standalone>] [--pretty]
  ```
- **ESM 导出签名**：
  ```js
  export function styleLint({
    cwd = process.cwd(),
    styleDir = 'work/02-style/output',
    processDir = 'work/02-style/process',
    exemplarsDir = 'work/01-exemplars/parsed',
    userDirs = ['src', 'results', 'inputs/notes'],
    mode = 'full',                // 'full' | 'standalone'
  } = {})
  ```
- **6 大确定性引擎规则（全线性 `< 100 ms`）**：
  1. **S1 结构与过程必检完备性（`structureViolations[]`）**：
     - 校验 `writing-standard.md`、`terminology-glossary.json`、`quarantine-blacklist.json`、`sections/std-cross-check.md`（含 `>=4` 列跨章对齐 Markdown 表）及 `>= 1` 份 `sections/std-*.md` 存在且非空；
     - 校验每份普通章 `sections/std-*.md` 顶部含 `OPTIONAL_REFERENCE_ONLY` 声明，且完整包含 **`## 0.` 至 `## 7.` 八个编号栏目**（正文非空；如 `Title` 无小节则在 `## 2.` 显式写明 `不适用` / `N/A` 及短语序说明）；
     - 校验 `processDir/step-complete.json` 存在、`status === 'completed'`，且 `checks` 对象内四项必检键（`prose_record_boundary`, `no_forced_tail_limitation`, `name_label_density`, `english_collocation_dual_check`）均为长度 `>= 10` 的非空实质字符串（严禁布尔值或空串敷衍）。
  2. **S2 `[SLOT]` 句式骨架深度去词汇化与双轨分列（`delexicalizationViolations[]`）**：
     - 提取 `terminology-glossary.json` 的 `phrase_skeletons[]` 与各章 `sections/std-*.md` 第 4 栏表格中的骨架列：
       - 必含至少 1 个大写方括号语义槽位 `\[[A-Z][A-Z0-9_]{1,30}\]`，禁含 `TODO/FIXME/TBD/xxx/???`；
       - **零裸实验数字**：硬拦小数 `\b\d+\.\d+\b`、百分比 `[+-]?\d+(?:\.\d+)?\s*%`、`pp` 增幅 `\b\d+(?:\.\d+)?\s*pp\b`、显著性 `\bp\s*[<=>]\s*0\.\d+\b`、倍数 `\b\d+(?:\.\d+)?x\b`；
       - **零黑名单专名**：骨架文本与 `quarantine-blacklist.json.forbidden_terms` 零命中；
       - **必绑场景与成立条件**：对应场景/条件列（或 `scenario_or_condition` / `conditions` 字段）非空（`>= 8` 字符）；
       - **与短例证物理分列**：原文短例证必须位于独立参考列（或独立 `example` 字段）且附 `[P\d+ ...]` / `[paper-\d+ ...]` 溯源坐标，严禁混入骨架列。
  3. **S3 槽位感知 10-gram 防洗稿 + 短例证 `<= 35` 词硬上限（`ngramOverlaps[]`, `exampleLengthViolations[]`）**：
     - 将骨架中的 `[SLOT]` 替换为断词哨兵符 `\u2063` 后，对全部非例证规则叙述与骨架执行滚动哈希比对（仅扫描 `parsed/paper-*.md` 主文件避免分章副本重复计数）：连续 `>= 10` 英文词（或 `>= 18` 汉字）重合报阻断 `error`；
     - 对第 4 栏独立例证列中带合法坐标的原文短例证豁免 10-gram 阻断，但**严格统计去坐标后的英文词数：凡 `> 35` 词立即推入 `exampleLengthViolations[]` 与阻断 `errors[]`**！
  4. **S4 检疫黑名单字面核验、零误伤与漏收探针（`quarantineAudit`）**：
     - `forbidden_terms[].term` 必须在对应范文 `.md` 中 100% 字面存在（否则报 `fabricated_quarantine_term` `error`）；
     - `mode === 'full'` 时扫描现有 `userDirs`（`src, results, inputs/notes`），若黑名单词命中用户自有代码/实验/笔记，立即报 `quarantine_blocks_user_asset` `error`（`mode === 'standalone'` 自动跳过用户目录扫描，零误伤）；
     - 线性扫描范文标题冒号前缩写与 `we propose/introduce/present/dub/term/call` 后专名，输出未收录候选 `suspectedMissedTerms[]`（`warning`）。
  5. **S5 作用域感知主 MD 纯净度（自动豁免第 7 栏反例区与代码块，`purityViolations[]`）**：
     - 先用 `blank(...)` 屏蔽全部围栏代码块 ```` ```...``` ````、`<!-- lint-exempt-anti-pattern --> ... <!-- /lint-exempt-anti-pattern -->`、各章 `## 7.` 反模式栏目全文（及 `writing-standard.md` 的第 7 节禁令反例区和表格中的 `禁用/Avoid/Bad` 列）；
     - 在剩余的 **0–6 栏正向规则区** 严拦 `AI_SLOP_PHRASES`、`D1–D5` 阻断词、英文散文 `M1` 破折号、过程日志泄漏（`step-complete`、`corpus-registry`、`OCR 缺口`、`\bWS-\d{2,}\b`）以及固定句数/段尾强制局限等八股自噬话术（如 `每段固定 N 句`、`段尾必须写局限`、`must end every paragraph with a limitation`），命中一律报 `error`！
  6. **S6 术语三态隔离与 `TERM-XX` 稳定 ID 对齐（`glossaryViolations[]`）**：
     - 校验 `preferred_terms[]` 每项具备唯一 `id`（`/^TERM-\d{2,4}$/`）且不含 `status: 'pending' | 'rejected'`（待核或否定词混入推荐区报 `error`）；
     - 校验 `pending_or_rejected_terms[]` 必带 `status` 与非空 `usage_restriction / rejection_reason`；
     - 扫描 `writing-standard.md` 与 `sections/std-*.md` 引用的全部 `TERM-\d{2,4}`，核验 100% 在 `terminology-glossary.json` 中存在且零重名（悬空或重复 ID 报 `error`）。

#### 9.2.6 增强现有 `manuscript-lint` 与 `stage-deliverable`
1. **`manuscript-lint` Markdown 反例安全豁免**：
   - 当 `!isTex`（输入为 `.md` / `.markdown`）时，在 `codeMasked` 构造阶段同步用 `blank(...)` 掩码围栏代码块 ```` ```[\s\S]*?``` ```` 与 `<!-- lint-exempt-anti-pattern -->[\s\S]*?<!-- \/lint-exempt-anti-pattern -->` 区间，再执行 `bodyCleanlinessViolations`、`aiSlop`、`quarantineHits` 与 `deaiViolations` 扫描（保持精确行号不变，对 `.tex` 行为 0 影响）。
2. **`stage-deliverable` 七节术语表双向兼容与三模式净室导出**：
   - **修平 `renderSevenSectionGlossaryMarkdown()`**：保持 `## 1. 任务与领域术语` ~ `## 7. 来源简表` 精确一级/二级标题前缀不变（100% 兼容 `tests/flow2-latex-paper-fusion.test.mjs:538-542`），双向读取新旧键名：
     - 第 1 节：`preferred_terms[]`（渲染可选 `id: TERM-XX`、`canonical`、`usage_conditions_and_pitfalls || notes`）；
     - 第 2 节：`project_method_terms || method_terms`（渲染 `id`、`canonical || name`、`origin_type`、`usage_conditions_and_pitfalls || notes || role`）；
     - 第 3 节：`acronyms || acronym_registry`，且若存在 `verb_collocations || acronyms_and_collocations` 数组则在同节渲染地道动词搭配子表；
     - 第 4 节：同时兼容数组 `math_notation[]` 与对象 `notation_conventions`（遍历 `{ scalar, vector, matrix, tensor, set, upright_operators, ... }` 键值渲染为表格行）；
     - 第 5 节：`models_datasets_metrics || datasets_and_baselines`；
     - 第 6 节：渲染 `avoid_variants` 对照表，且当 `pending_or_rejected_terms[]` 非空时追加渲染三态受限/隔离词子表；
     - 第 7 节：输出源账本路径与可选 `corpus_sources[]` 简称索引。
   - **新增 `--mode paper | pdf-markdown | writing-standards` 与 `--no-exemplars-md`**（默认 `mode = 'paper'` 100% 保持原行为）：
     - **`--mode pdf-markdown`**：默认输出根 `paperOutputRoot || 'deliverables/pdf-markdown'`（全程经 `assertSafeOutputTarget` 防软链/Junction 逃逸）；校验每篇待导出范文具备含 `VERDICT: PASS` 的 `audit/paper-XX-check.md`（否则报阻断 `errors[]` 退出码 `1`）；将按章切片 `00-frontmatter.md .. NN-references.md + README.md`（若未预切分则现场调用切分器生成）、完整版 `<pdfSlug>.full.md`、`<pdfSlug>.layout.json` 与 `VERIFICATION-REPORT.md` 导出至 `<outRoot>/<pdfSlug>/`，生成总表 `<outRoot>/ocr-verification-summary.md`（**100% 剥离 `cache/**`、`audit/shards/**`、`audit/batches/**`、`*.lint.json`**）。
     - **`--mode writing-standards`**：默认输出根 `paperOutputRoot || 'deliverables/writing-standards'`（全程经 `assertSafeOutputTarget` 保护）；核验并拷贝 `writing-standard.md`、`terminology-glossary.json`、`quarantine-blacklist.json`、`sections/std-*.md`、`sections/std-cross-check.md`，渲染生成 `<outRoot>/domain-terminology.md`；默认（`includeExemplarsMd = true`，传 `--no-exemplars-md` 关闭）将已核验 `parsed/paper-*.md` + `.layout.json`（及按章目录）拷入 `<outRoot>/exemplars-md/`；**100% 物理剥离 `work/02-style/process/**` 与一切 `audit/**` 目录**！

---

### 9.3 技能库、规则与派单模板升级边界（归属 `be-dev-13` & `be-dev-14`）

1. **`be-dev-13` 独占升级范围（`plugin/plugin.json`、`plugin/rules/**`、`accept-paper-swarm` 总控及组 1 & 组 2 四大角色）**：
   - `plugin/plugin.json`：`version` 升至 `"1.3.0"`，描述与 `suggestedPrompts`（`<= 3` 条）体现四大运行模式、每 `<=10` 页独立 `pdf-checker-v` 300 DPI 盲核与按章 `0—7` 写作标准包（**严禁出现 `rebuttal / response letter / point-by-point`**）；
   - `plugin/rules/AGENTS.md`：纯 Markdown 无 YAML frontmatter，体积严格 **`<= 2048` bytes**，补充批量 PDF 转高保真 MD 与提炼按章写作标准包的按需路由词；
   - `accept-paper-swarm/SKILL.md` & `references/{brief-templates.md,collaboration-playbooks.md}`：升级为 `v1.3.0` 四大编排模式（A/B/C/D）与 `inputs/writing-standards/` 热复用路由；Step 0 接入 `pdf-probe` 并按返回的 `checkerTasks[]` 一次性并发派驻 `pdf-checker-1..V`（每片 `<=10` 页）；更新 13 子命令速查表及模式 B/C 派单变体；
   - `accept-paper-swarm-pdf-reader/SKILL.md`：置顶语言零翻译铁律、`<=25` 页直抽 vs `>25` 页同会话步进追加（单次 `<=200` 行）、`>10` 页视觉 OCR 按 `visualOcrSubShards[]` 拆 `<=10` 页子分片、10 类公式重建、禁 `\(...\)/\[...\]`、模糊标 `<!-- ocr-ambiguous -->`、全量表格转录禁占位符、交卷必跑 `pdf-md-lint --split-chapters-out`、返工仅修脏页；
   - `accept-paper-swarm-pdf-checker/SKILL.md`：执行**单分片全生命周期最多加载 `<=10` 张 300 DPI `page_NNN.png` 铁律**，调 `pdf-render-pages --dpi 300 --pages <shard> --md ...` 渲染至自身 `<appData>/brain/<conv-id>/scratch/` 并核对跨片上下 5 行衔接文本，写 `work/01-exemplars/audit/shards/paper-XX-pAAA-BBB-check.md`（含精确行号与 300 DPI 原图 `Expected` 真源），返工启用 `--baseline --allowed-dirty-pages` 脏页指纹复核，末片/收口运行 `pdf-md-lint --check-audit-coverage` 归并整篇 `audit/paper-XX-check.md`；
   - `accept-paper-swarm-style-builder/SKILL.md` & `accept-paper-swarm-style-checker/SKILL.md`：落地 `process/` 与 `output/` 物理隔离、`sections/std-*.md` 按章 `0—7` 八栏标准、`sections/std-cross-check.md` 四列表、第 4 栏 `[SLOT]` 骨架绑成立条件与 `<=35` 词带坐标短例证分列、第 5 栏动词搭配双检、第 6 栏三态术语与 `TERM-XX` 一次锁定、重型语料 `-1..C` 分片并行，以及 `style-lint` 六引擎 + 7 维盲审。

2. **`be-dev-14` 独占升级范围（Stage 2–4 六大下游消费角色按章最小上下文挂载）**：
   - `outline-planner/SKILL.md`：读取 `writing-standard.md` + `sections/std-cross-check.md` + 各章 `std-*.md` 栏目 0–2，在 `section-task-cards.json` 每张章节卡写入 `style_section_paths: ["work/02-style/output/sections/std-XX-*.md"]`（严禁读 `work/02-style/process/**`）；
   - `draft-writer/SKILL.md` & `paper-reviser/SKILL.md`：按负责章节仅挂载 `style_section_paths` 指定的 1~2 份 `sections/std-XX-*.md` + `terminology-glossary.json`（修稿脊梁分片加读 `std-cross-check.md`），严禁通读无关章节标准或 `process/**`；
   - `draft-checker/SKILL.md` & `revision-checker/SKILL.md`：单章对照对应 `std-XX-*.md` 栏目 0/6/7 核验科研要素完备度，全稿合拢对照 `sections/std-cross-check.md` 核验六位面口径闭环；
   - `deai-checker/SKILL.md`：**100% 保留盲读防火墙硬禁令（必须继续保留对 `05-outline`、`08-reviews`、`manuscript-lint` 与 `DEAI_VERDICT: PASS | REVISE` 的显式声明以通过 `tests/flow2-latex-paper-fusion.test.mjs:1230-1234`！）**，严禁读任务卡与 `process/**`，按待审 `.tex` 章节文件名自主匹配挂载同章 `work/02-style/output/sections/std-XX-*.md`（栏目 3、4、5、7）作为人类学者正面语感标尺。
   - **跨分片硬禁令**：`be-dev-13` 与 `be-dev-14` 编写的所有 Markdown 严禁出现裸 `$PLUGIN_ROOT`（统一写 `<plugin-root>`）和任何字面量个人主目录路径！

---

### 9.4 存量测试套件（`tests/*.test.mjs` 与 `swarm-fixtures.mjs`）写死常量逐行盘点与迁移表（归属 `be-dev-15`）

经对全仓 8 个测试文件（当前共 **195 项测试**）与 `tests/helpers/swarm-fixtures.mjs` 逐行静态审计，以下全部写死常量、夹具与兼容红线已 100% 锁定，供 `be-dev-15` 零遗漏同步迁移：

| 序号 | 文件路径与精确行号 | 当前 `v1.2.0` 存量写死内容 | `v1.3.0` 精确迁移或兼容保护要求 |
| :-: | :--- | :--- | :--- |
| **1** | `tests/helpers/swarm-fixtures.mjs:209` | `'pdf-reader': { token: 'PDF_STATUS: READY_FOR_CHECK', files: ['work/01-exemplars/parsed/paper-01.md'] }` | **【必改】** 补齐 `.layout.json`：`files: ['work/01-exemplars/parsed/paper-01.md', 'work/01-exemplars/parsed/paper-01.layout.json']`（否则 `ownership-and-stop-gate.test.mjs:692-708` 因新门禁要求 `.layout.json` 而失败！） |
| **2** | `tests/helpers/swarm-fixtures.mjs:211-218` | `'style-builder'` 的 `files` 仅含 `writing-standard.md`、`terminology-glossary.json`、`quarantine-blacklist.json` 共 3 项 | **【必改】** 在 `files` 数组中追加 `'work/02-style/output/sections/std-cross-check.md'` 与 `'work/02-style/output/sections/std-01-intro.md'`（共 5 项，匹配主 `style-builder` 新 Stop 门禁！） |
| **3** | `tests/paper-tools-cli.test.mjs:1160-1171` | `assert.deepEqual([...SUBCOMMANDS], [ /* 9 项 */ ])` | **【必改】** 更新描述文本并在断言数组末尾按序追加 `'pdf-probe'`, `'pdf-render-pages'`, `'pdf-md-lint'`, `'style-lint'`（共 **13** 项） |
| **4** | `tests/template-plugin.test.mjs:568-569` | `assert.equal(manifest.version, '1.2.0');`<br>`assert.equal(pkg.version, '1.2.0');` | **【必改】** 同步将 L568 与 L569 断言更新为 `'1.3.0'`（同时 `be-dev-15` 将 `package.json:3` 升至 `"1.3.0"`，`be-dev-13` 将 `plugin/plugin.json:4` 升至 `"1.3.0"`） |
| **5** | `tests/ownership-and-stop-gate.test.mjs:98-113,156,722-748` | `PRODUCER_OUTPUT_PATHS`（14 项，未含 `work/02-style/process/**`）；L724 测试 `style-builder` 仅写 1 个文件被拒 | **【同步扩充】** 在 `PRODUCER_OUTPUT_PATHS` 追加 `'work/02-style/process/corpus-registry.json'`（验证全部 9 个 `*-checker` + `sim-critic` 禁写 `process/**`）；在 L723 `cases` 可追加 `['pdf-reader', ['work/01-exemplars/parsed/paper-01.md']]` 与缺 `std-*.md` 的 `style-builder` 部分产物拦截断言 |
| **6** | `tests/paper-tools-cli.test.mjs:121-147,162,166-168,176-184` | L121–147 检查 `init-workspace` 目录子集；**L162 锁死 `state.schema_version === '1.0.0'`**；**L166–168 锁死 `state.artifact_versions` 精确 10 键**；L180 锁死 `ownership.json` 与 `examples/swarm-ownership.example.json` 逐角色 `deepEqual` | **【兼容红线 + 扩充】** L121–147 可补入新增的 5 个 `WORKSPACE_DIRS` 目录断言；`be-dev-12` 严禁改动 `state.schema_version` 与 `artifact_versions` 10 键，且必须同步更新 `examples/swarm-ownership.example.json` |
| **7** | `tests/flow2-latex-paper-fusion.test.mjs:429,501-558,1230-1242` | **L429 锁死 `rm1.schema_version === '1.2.0'`**；L538–542 锁死 `terminology-glossary.md` `^## 1..7\.\s+` 七节标题；L1230–1234 锁死 `deai-checker/SKILL.md` 关键词；L1239–1242 锁死 `README.md` / `ARCHITECTURE.md` 关键词 | **【兼容红线】** `defaultResourcesManifest().schema_version` 保持 `'1.2.0'` 不变；`renderSevenSectionGlossaryMarkdown` 保持 `## 1.`..`## 7.` 标题结构；`README.md` 与 `ARCHITECTURE.md` 更新 `v1.3.0` 四模式与 13 子命令时保留原有 `citation-map`、`lit-lookup`、`deai-checker`、`stage-deliverable`、`authorcheck` 词条 |
| **8** | `package.json:3`、`README.md`、`ARCHITECTURE.md`、`scripts/validate-plugin.mjs:2` | 版本与架构说明停留在 `v1.2.0` / 9 子命令 | **【必改】** `package.json` 升至 `"1.3.0"`；更新 `README.md` 与 `ARCHITECTURE.md` 完整记录 13 子命令、`<=10` 页专属 `pdf-checker-v` 盲核、按章 `0—7` 写作标准体系与四大运行模式；更新 `scripts/validate-plugin.mjs` 顶部版本注释至 `v1.3.0` |

---

### 9.5 工程评审全维度分析（Code Quality · Test Coverage Diagram · Value Cards · Performance · Failure Modes）

#### 9.5.1 代码质量与共享代码评估（Shared-Code Rubric）
- **复用现有基础设施（零重复造轮子）**：
  1. 路径安全与防软链逃逸：新子命令 `pdf-probe`、`pdf-md-lint`、`style-lint` 及 `stage-deliverable` 新模式直接复用 `paper-tools-cli.mjs:74` `resolveInsideWorkspace`、`:6673` `assertSafeOutputTarget`、`:6701` `inspectSafeSourcePath` 与 `:6724` `walkSafeSourceFiles`（4+ 真实调用点共享同一套逐级 `lstatSync` 防护，消除漏检风险）。
  2. 滚动哈希 10-gram 引擎：`style-lint` Engine S3 直接复用 `paper-tools-cli.mjs` 现有 `buildExemplarIndex` / `findNgramOverlaps` 内核（仅前置一步 `[SLOT] -> \u2063` 槽位断词映射），预计净节省 ~90 行重复哈希代码。
  3. 均衡切分纯函数：提取单一纯函数 `computeBalancedRanges(pagesOrCount, maxPerChunk)` 同时服务于 `pdf-probe`（25 页提取段、`<=10` 页视觉 OCR 子分片、`<=10` 页 `verifyShards`）与 `pdf-render-pages`（`<=10` 页渲染批次），4 处调用零算术偏差。

#### 9.5.2 新增代码路径与用户流测试覆盖图（Test Coverage Diagram）

```text
NEW / UPGRADED CODE PATHS (v1.3.0)                               USER / SWARM FLOWS (v1.3.0)
[+] plugin/hooks/lib-swarm-scope.mjs & stop-gate.mjs             [+] Flow H: Dedicated <=10-Page pdf-checker-v Shards
  ├── style-builder allow +process/** | PRODUCTION_OUTPUT_GLOBS    ├── [GAP] [→E2E] 24p PDF -> pdf-probe emits 3 checkerTasks
  ├── pdf-reader contract (+require .layout.json)                  │                (1-8, 9-16, 17-24; never >10p, zero cross-PDF)
  ├── pdf-checker contract (recursive audit/shards/*.md + *.md)    ├── [GAP] [→E2E] Shard 2 REVISE -> dirty-page SHA-256 lock ->
  └── style-builder contract (shard /^style-builder-\d+$/ vs main) │                --check-audit-coverage merges paper-01-check.md
[+] plugin/hooks/paper-tools-cli.mjs (9 -> 13 subcommands)       [+] Flow I: Mode B & Mode C Clean-Room Deliverables
  ├── pdfProbe()                                                   ├── [GAP] [→E2E] stage-deliverable --mode pdf-markdown exports
  │   ├── --allow-external-input + %PDF- magic + ADS/device block  │                00..NN chapters + .full.md + summary, strips cache
  │   ├── 3-tier page count (Node Buffer /Type /Page fallback)     └── [GAP] [→E2E] stage-deliverable --mode writing-standards exports
  │   ├── extractChunks (13..25p) + visualOcrSubShards (<=10p)                      0-7 std-*.md + domain-terminology.md (+exemplars-md,
  │   └── Mode A vs B targetVerifyPages -> verifyShards (<=10p)                     --no-exemplars-md), 100% strips process/ & audit/
  ├── pdfRenderPages() + resolveSafeRenderDir()                  [+] Flow J: Per-Chapter 0-7 Style Pack & style-lint
  │   ├── Brain <conv>/scratch/** allowlist + lstat junction block ├── [GAP]        S1-S6: missing col, bare number/+2.4% in skeleton,
  │   ├── 4-tier 300 DPI fallback + rendererAvailable:false        │                >35w example, Col-7 anti-pattern exempt vs Col-1..6
  │   ├── page_001.png normalization + PNG IHDR cache skip         └── [GAP]        TERM-XX dangling ID & pending/rejected leak blocked
  │   └── --md line spans + 5-line prev/nextBoundaryContext      [+] Flow K: CSO Adversarial Security & Performance
  ├── pdfMdLint() (L1-L10 + --split-chapters-out + coverage gate)  ├── [GAP]        External input without --allow-external-input -> 2;
  ├── styleLint() (S1-S6 deterministic style-pack validator)       │                disguised non-%PDF file -> 2; Brain non-scratch -> 2
  └── manuscriptLint(.md fence/anti-pattern) + stageDeliverable()  └── [GAP]        60KB adversarial MD/style payload < 100ms + 195 pass

LLM integration: [GAP] [→EVAL] Updated Group 1/2 & Stage 2-4 SKILL.md context-slicing contracts (verified via prompt-contract assertions)
```

#### 9.5.3 新增核心测试价值卡（v1.3.0 Test Value Cards 14–18 — 落地于 `tests/flow34-ocr-style-fusion.test.mjs`）
- **Card 14（`pdf-probe` 三层零依赖测页数、`<=10` 页专属 `verifyShards / checkerTasks` 与 CSO 输入守卫）**：
  `Value: protects=Node Buffer page count, 13..25p extract chunks, <=10p zero-cross-PDF checkerTasks (Mode A/B), and %PDF-/--allow-external-input guard; fails_when=any shard >10 pages, two PDFs mix, or ../secret leaks; why_new=10th subcommand & user Iron Rule #1; seam=toolsOverride; no_claim=host Poppler binary install`
- **Card 15（`pdf-render-pages` Brain Scratch 白名单、PNG IHDR 缓存、无渲染器降级与跨片 5 行衔接锚点）**：
  `Value: protects=Brain <conv>/scratch allowlist (blocking .system_generated & junctions), page_001.png + IHDR check, rendererAvailable:false fallback, and ±5-line boundary context; fails_when=non-scratch path writes, no-renderer crashes, or seam lines drift; why_new=11th subcommand; seam=renderImpl; no_claim=fitz C++ pixel fidelity`
- **Card 16（`pdf-md-lint` L1–L10、语言零翻译守恒、脏页 SHA-256 指纹锁与 `--check-audit-coverage` 合龙归并）**：
  `Value: protects=L1-L10 (CJK translation block in EN paper, [Table N] placeholder block, math/table checks), dirty-page SHA-256 lock, chapter splitting, and 100% shard PASS coverage merge; fails_when=missing shard page or REVISE shard passes coverage, or clean page tampering slips; why_new=12th subcommand; seam=none; no_claim=visual OCR glyph accuracy`
- **Card 17（`style-lint` S1–S6：按章 `0—7` 栏、`[SLOT]` 去词汇化、`<=35` 词例证硬限、第 7 栏反例豁免与三态 `TERM-XX`）**：
  `Value: protects=0-7 column & process 4-check completeness, [SLOT] zero-number/zero-blacklist/condition rules, <=35w example cap, Col-7 anti-pattern exemption, and 3-state TERM-XX integrity; fails_when=Col-7 delve false-fires, Col-2 AI slop passes, or >35w example slips; why_new=13th subcommand; seam=none; no_claim=prose elegance`
- **Card 18（`stage-deliverable` 三模式净室导出、七节术语表双向键名兼容与 `process/` 零信任门禁）**：
  `Value: protects=7-section glossary legacy+v1.3 key rendering, --mode pdf-markdown & writing-standards (--no-exemplars-md) clean-room export stripping process/ & audit/, and style-builder/pdf-reader hooks; fails_when=process/ leaks to deliverables, checker edits process/, or shard Stop gate deadlocks; why_new=Flow 3&4 delivery; seam=none; no_claim=Overleaf TeX compile`

#### 9.5.4 性能评估（Performance Review）与故障模式矩阵（Failure Modes）
- **性能边界**：
  - `pdf-probe` 在纯 Node Buffer 模式下仅顺序扫描文件字节与有限解压流（单篇 5MB PDF `< 25 ms`）；
  - `pdf-md-lint` 与 `style-lint` 全程采用单遍行索引 `buildLineIndex` + 线性状态机/无回溯正则 + `Map` 滚动哈希，60KB 对抗载荷预算 **`< 100 ms`**；
  - `pdf-render-pages` 对已通过 PNG IHDR 校验的 `page_NNN.png` 仅读取首部 **24 字节** 即跳过重渲（10 页缓存命中 `< 2 ms`）。
- **关键新增路径生产故障与兜底核查表（0 Critical Silent Gaps）**：

| 新增路径 | 真实生产故障场景 | 确定性检测与自愈机制 | 用户/总控可见反馈 |
| :--- | :--- | :--- | :--- |
| `pdf-render-pages` 宿主机无任何 PDF 渲染工具 | 纯净 Windows 机器未装 `pymupdf`、`pdftoppm`、`magick` | 四级探测均未命中时不抛未捕获异常，返回 `ok: true, rendererAvailable: false` 与明确 `renderWarnings[]` | 清晰结构化告警提示安装 `pymupdf` 或 `poppler`，绝不静默崩溃 |
| 某 `pdf-checker-v` 分片漏跑或签发 `REVISE` | 24 页论文 3 个分片中第 2 片（9–16 页）缺失或为 `VERDICT: REVISE` | `pdf-md-lint --check-audit-coverage` 精确计算 `missingAuditPages: [9..16]` 或非 `PASS` 分片，返回 `ok: false`（退出码 `1`）硬阻断合龙 | JSON `errors[]` 精确点名缺失页码与分片文件名，零漏检放行 |
| `pdf-reader-k` 返工时误改已通过页 | 修第 6 页表格时顺手删改了已锁定的第 7 页公式 | `pdf-md-lint --baseline --allowed-dirty-pages "6"` 通过每页归一化 SHA-256 揪出 `unexpectedlyModifiedPages: [7]` 并返回退出码 `1` | 检查员立即拦截并强制复看第 7 页 PNG，零静默回退污染 |
| 外部 PDF 源路径指向伪装敏感文件或坏软链 | 传入 `--allow-external-input --input secret.txt` 或悬空软链 | 校验 `.pdf` 后缀、`fs.realpathSync` 存在性、`st.isFile()` 与首 1KB `%PDF-` 魔数，不满足立即抛 `PaperToolsError`（退出码 `2`） | 明确报错拒绝读取，零敏感字节写入 `cache/` |

#### 9.5.5 What Already Exists & NOT in Scope
- **What Already Exists（直接复用清单）**：`lib-swarm-scope.mjs`（18 角色、五道硬内核不变量、`homeDir()`、原子写函数）、`stop-gate.mjs`（回合边界与防冒充门禁）、`paper-tools-cli.mjs`（`resolveInsideWorkspace`、`assertSafeOutputTarget`、`inspectSafeSourcePath`、`walkSafeSourceFiles`、10-gram 滚动哈希索引、`renderSevenSectionGlossaryMarkdown`）。
- **NOT in Scope（明确延后项）**：
  1. **投稿后真实审稿人 Rebuttal / Response Letter / `latexdiff`**：继续严格锁定在 `v2.0.0` 路线图之外，保持 `v1.3.0` 投稿前纯洁性。
  2. **自动修改环境变量或会话内自动 `pip install PyMuPDF`**：为保障受控沙箱安全与离线确定性，CLI 仅探测调用宿主机已安装工具并在缺失时结构化降级，绝不自动安装第三方包。

#### 9.5.6 Implementation Tasks & Worktree Parallelization Strategy

##### Parallelization Dependency Table
| Step | Modules touched | Depends on |
|------|----------------|------------|
| **Lane A (`be-dev-12`)** | `plugin/hooks/`, `examples/` | — (independent; starts immediately) |
| **Lane B (`be-dev-13`)** | `plugin/plugin.json`, `plugin/rules/`, `plugin/skills/accept-paper-swarm{,-pdf-reader,-pdf-checker,-style-builder,-style-checker}/` | — (independent; starts immediately) |
| **Lane C (`be-dev-14`)** | `plugin/skills/accept-paper-swarm-{outline-planner,draft-writer,draft-checker,deai-checker,paper-reviser,revision-checker}/` | — (independent; starts immediately) |
| **Lane D (`be-dev-15`)** | `package.json`, `README.md`, `ARCHITECTURE.md`, `scripts/`, `tests/` | Drafts docs/tests in parallel; final `npm run validate && npm test` gate waits for Lanes A + B + C |

- **Execution order:** Launch Lanes A (`be-dev-12`) + B (`be-dev-13`) + C (`be-dev-14`) + D (`be-dev-15`) concurrently. Once A, B, and C land, `be-dev-15` executes full integration `npm run validate && npm test`, then hands off to `test-designer-4` → `qa-tester-4` → `reviewer-cso-4`.
- **Conflict flags:** Zero cross-lane shared files (enforced by `.gstack/swarm-ownership.json`).

## Implementation Tasks
Synthesized from this review's architectural contracts and codebase/test audit.

- [ ] **T1 (P1, human: ~2d / CC: ~25min)** — `plugin/hooks` & `examples` (`be-dev-12`) — Upgrade ownership/Stop-gate contracts and implement 4 new deterministic CLI subcommands (`pdf-probe`, `pdf-render-pages`, `pdf-md-lint`, `style-lint`) + enhanced `manuscript-lint` & `stage-deliverable`
  - Surfaced by: Architecture & CSO Security Review (`§9.1–§9.2`)
  - Files: `plugin/hooks/lib-swarm-scope.mjs`, `plugin/hooks/stop-gate.mjs`, `plugin/hooks/paper-tools-cli.mjs`, `examples/swarm-ownership.example.json`
  - Verify: `node scripts/validate-plugin.mjs`
- [ ] **T2 (P1, human: ~1d / CC: ~20min)** — `plugin/skills` Core & Group 1/2 (`be-dev-13`) — Bump `plugin.json` to `1.3.0`, update `AGENTS.md` (`<=2KB`), orchestrator 4-mode routing (`checkerTasks[]` `<=10`-page shards), and Group 1/2 `SKILL.md` + `references/`
  - Surfaced by: Architecture Review (`§9.3.1`)
  - Files: `plugin/plugin.json`, `plugin/rules/AGENTS.md`, `plugin/skills/accept-paper-swarm/**`, `plugin/skills/accept-paper-swarm-{pdf-reader,pdf-checker,style-builder,style-checker}/SKILL.md`
  - Verify: `node scripts/validate-plugin.mjs`
- [ ] **T3 (P1, human: ~4h / CC: ~15min)** — `plugin/skills` Stage 2–4 Consumers (`be-dev-14`) — Upgrade 6 downstream `SKILL.md` files for per-chapter `sections/std-XX-*.md` context slicing while preserving `deai-checker` blind-audit firewall tokens
  - Surfaced by: Architecture & Test Compatibility Review (`§9.3.2`, `tests/flow2-latex-paper-fusion.test.mjs:1230-1234`)
  - Files: `plugin/skills/accept-paper-swarm-{outline-planner,draft-writer,draft-checker,deai-checker,paper-reviser,revision-checker}/SKILL.md`
  - Verify: `node scripts/validate-plugin.mjs`
- [ ] **T4 (P1, human: ~1.5d / CC: ~25min)** — Docs, Fixtures & Test Suite (`be-dev-15`) — Migrate all hardcoded test constants/fixtures per `§9.4`, bump `package.json` to `1.3.0`, update `README.md` / `ARCHITECTURE.md` / `validate-plugin.mjs`, and add `tests/flow34-ocr-style-fusion.test.mjs` covering Cards 14–18
  - Surfaced by: Test & Regression Review (`§9.4–§9.5`)
  - Files: `package.json`, `README.md`, `ARCHITECTURE.md`, `scripts/validate-plugin.mjs`, `tests/helpers/swarm-fixtures.mjs`, `tests/*.test.mjs`
  - Verify: `npm run validate && npm test`

---

### 9.6 Wave 2 四路零重叠并行研发与质检分片矩阵（同步写入 `.gstack/swarm-ownership.json`）

| 角色名称 | 独占可写路径（`allow`，其余路径一律硬拦截 `deny`） | 核心职责摘要 |
| :--- | :--- | :--- |
| **`architect-4`** | `docs/specs/**`, `.gitignore`, `.gstack/swarm-ownership.json`, `.gstack/state-matrix-arch.jsonl`, `.gstack/tmp/**` | 锁定 `v1.3.0` 规格书（`spec.md §11`）、工程架构与逐行测试迁移表（`arch.md §9`）、状态矩阵与分片写锁 |
| **`be-dev-12`** | `plugin/hooks/**`, `examples/**` | 升级 `lib-swarm-scope.mjs`、`stop-gate.mjs`、`examples/swarm-ownership.example.json` 与 `paper-tools-cli.mjs`（9→13 子命令 + CSO 加固） |
| **`be-dev-13`** | `plugin/plugin.json`, `plugin/rules/**`, `plugin/skills/accept-paper-swarm/**`, `plugin/skills/accept-paper-swarm-{pdf-reader,pdf-checker,style-builder,style-checker}/**` | 升级 `plugin.json` (`1.3.0`)、`AGENTS.md`、总控四模式与 `<=10` 页分片派单、组 1 与组 2 技能规范 |
| **`be-dev-14`** | `plugin/skills/accept-paper-swarm-{outline-planner,draft-writer,draft-checker,deai-checker,paper-reviser,revision-checker}/**` | 升级 Stage 2–4 六大下游消费角色按章 `sections/std-XX-*.md` 最小上下文挂载（严保 `deai-checker` 盲读防火墙） |
| **`be-dev-15`** | `package.json`, `README.md`, `ARCHITECTURE.md`, `scripts/**`, `tests/**` | 升级 `package.json` (`1.3.0`)、双语文档、按 `§9.4` 同步迁移存量测试常量、新建 `tests/flow34-ocr-style-fusion.test.mjs` 并执行全量合龙验证 |
| **`test-designer-4`** | `.gstack/qa-matrix.json`, `docs/qa/**` | 设计 `v1.3.0` 本地确定性 QA 验收矩阵与测试计划 |
| **`qa-tester-4`** | `docs/qa/**`, `.gstack/qa-reports/**` | 实跑 CLI/Hooks/Swarm 契约与恶意边界 PoC 验证，更新 QA 报告与矩阵门禁 |
| **`reviewer-cso-4`** | `docs/qa/**`, `.gstack/reviews/**` | 执行 `gstack-review` + `gstack-cso` 终审安全与代码审计 |
| **`debugger-3`** | 业务源码（`plugin/**`, `scripts/**`, `tests/**`, `examples/**`, `README.md`, `ARCHITECTURE.md`, `package.json`）与 `docs/qa/**` | 按需响应 QA / CSO 实锤缺陷的最小爆炸半径修复 |

## GSTACK REVIEW REPORT

| Review | Trigger | Why | Runs | Status | Findings |
|--------|---------|-----|------|--------|----------|
| CEO Review | `/plan-ceo-review` | Scope & strategy | 4 | CLEAR | Locked v1.3.0 Flow-3 & Flow-4 user-approved v2 plan (<=10-page dedicated `pdf-checker-v` shards + 4 modes + 0–7 per-chapter standards) |
| Outside Review | `in-host swarm review` | Independent 2nd opinion | 0 | skipped (swarm spawned architect-4) | — |
| Eng Review | `/plan-eng-review` | Architecture & tests (required) | 3 | CLEAR | 0 unresolved gaps: locked 13 CLI subcommands, CSO `assertSafeOutputTarget` + Brain `<conv>/scratch` allowlist, 8-row exact test migration & schema-version compat table (`be-dev-12..15`) |
| Design Review | `/plan-design-review` | UI/UX gaps | 0 | — | N/A (CLI & Swarm plugin architecture) |
| DX Review | `/plan-devex-review` | Developer experience gaps | 0 | — | Zero-dep Node >=20 CLI (13 subcommands), `<100ms` $O(N)$ lints, clean-room Mode A/B/C/D deliverables |

- **OUTSIDE COVERAGE:** skipped in spawned `/swarm` worker mode (`architect-4`).
- **VERDICT:** CEO + ENG CLEARED — `v1.3.0` Flow-3 & Flow-4 architecture, CSO security guardrails, exact 195-test compatibility table, and 4-shard zero-overlap contracts (`be-dev-12..15`) locked and ready for parallel implementation.

NO UNRESOLVED DECISIONS


