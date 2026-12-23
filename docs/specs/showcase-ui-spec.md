# Accept Paper Swarm (`v1.6.0`) · 科研推广转化页产品需求规格说明书（PRD）

- **文档路径**：`docs/specs/showcase-ui-spec.md`
- **产品版本**：`Accept Paper Swarm v1.6.0`（页面导航胶囊简称 `v1.6`）
- **责任角色**：`@pm-ceo`（基于 `gstack-office-hours` 产品诊断与用户已确认锁定的 v2 全人话定稿方案）
- **目标受众**：博士生、硕士生、博士后、高校导师（PI）及一线科研工作者
- **核心转化漏斗**：**5 秒看懂价值（Hero 一句话直击科研交付）→ 15 秒产生强烈痛点共鸣（6 大单 AI 写论文翻车对比）→ 30 秒看清能干什么与为什么敢信（5 大日常任务沙盘 + 19 人编辑部分工 + 4 大防翻车硬保障）→ 1 秒一键复制安装提示词开用**

---

## 1. 产品定位、已锁定全局配置与范围边界

### 1.1 核心痛点与推广主张（Office Hours Premise & Narrowest Wedge）
一线科研人员并不关心多智能体底层用了什么哈希锁、状态机代号或钩子协议；他们真正被折磨的日常现状是：
1. 直接把代码和想法塞给单个大模型写论文，出来的文献一半是编的、实验小数点抄串行、满篇一眼假的 AI 翻译腔；
2. 收到审稿人意见让 AI 帮忙改稿，结果它顺手把没让动的摘要和引言改得面目全非，还把 *"正如审稿人 2 建议的那样"* 直接写进了论文正文，最后回信里的图表编号还跟新版 PDF 对不上。

**核心推广主张**：把 `Accept Paper Swarm` 呈现为**「一支住进你本地电脑里的 19 人专职学术论文编辑部与质检团队」**——你只管交出只读保护的代码、实验表和几篇目标顶刊范文（或原稿与审稿意见），团队分工完成查文献、核小数点、学顶刊行文骨架、盲读洗掉 AI 腔、官方 LaTeX 编译排版与逐条审稿回信交付。

### 1.2 用户已确认锁定的 4 项全局配置（不可偏离）

| 配置项 | 锁定默认值 | 交互切换能力 | 硬性约束 |
| :--- | :--- | :--- | :--- |
| **1. 主题视觉** | **深空极光果冻（Dark Liquid Glass，`dark`）** | 顶部胶囊一键切换 **昼光冰晶果冻（Light Liquid Glass，`light`）** | 昼光模式专为学术组会白底投影优化；两套主题均须保证正文对比度清晰易读 |
| **2. 双语规范** | **中文科研大白话（`zh`）** | 顶部胶囊一键切换 **地道自然学术英文（`en`）** | 中英文均须 100% 遵循「说人话、去黑话」铁律，英文版严禁直译内部工程变量或堆砌 AI 套话 |
| **3. 工程交付形态** | **独立 `showcase/` 模块化源码** | 本地双击 `showcase/index.html` 免服务秒开 + GitHub Pages 直接部署 + 一键构建单文件便携版 `dist/accept-paper-swarm-showcase.html` | 零外部联网 CDN 强依赖；离线双击 `showcase/index.html` 与单文件便携版 `.html` 功能、动效、双语与复制体验 100% 一致 |
| **4. 纯粹开源引流** | **仅保留开源仓库与矩阵链接** | 顶部导航与页脚均指向 `https://github.com/cxbrucewayen/antigravity-accept-paper-swarm` | **严禁出现任何个人社交引流账号**（不放微信号、公众号、小红书、B 站、知乎、X/Twitter、个人邮箱或打赏二维码） |

### 1.3 仓库零污染硬边界
本次推广展示页仅落地于 `showcase/**`、单文件产物 `dist/accept-paper-swarm-showcase.html` 及配套设计/测试文档，**全程严禁修改仓库既有 `plugin/**`、`scripts/**`、`tests/**`、`hosts/**`、`orchestrator/**`、`README.md`、`ARCHITECTURE.md` 或 `package.json`**。

---

## 2. 「说人话、去黑话」最高红线与自动化拦截清单

### 2.1 主阅读流去黑话原则
在页面**主阅读流**（包含第 0 幕导航、第 1 幕 Hero、第 2 幕 6 大痛点卡、第 3 幕 5 大功能场景与启动指令、第 4 幕 19 人分工与 5 种突发协同、第 5 幕 4 大保障卡与致谢飘带、第 6 幕 30 秒上手舱与页脚）的中文 `zh` 与英文 `en` 文案中：
- **严禁直接堆砌 `README.md` / `ARCHITECTURE.md` 中的内部工程黑话、协议编号、钩子事件名或内部状态文件名**；
- 唯一例外：仅在**第 5 幕底部默认折叠（`open = false`）的低调开发者小抽屉**（DOM 显式标记 `id="geek-drawer"` / `data-geek-drawer="true"`）内，允许面向极客开发者用简明易懂的语言介绍 17 个本地校验子命令名称与 22 个开源项目吸收机制。

### 2.2 主界面禁用黑话清单 `BANNED_MAIN_JARGON`（供 `verify-showcase.mjs` 自动化扫描拦截）
自动化校验脚本在扫描主阅读流（剔除 `#geek-drawer` 内部节点后的全部 `zh` 与 `en` 渲染文本及 `showcase-content.js` 主界面字段）时，以下任一词条命中即判定 **FAIL**：

```json
{
  "BANNED_MAIN_JARGON": [
    "Wave 0-4",
    "Wave 0–4",
    "Wave 0",
    "Wave 1",
    "Wave 2",
    "Wave 3",
    "Wave 4",
    "consistency-lock.json",
    "revision-contract.json",
    "author-decisions.json",
    "frozen-metrics.json",
    "baseline-profile.json",
    "venue-profile.json",
    "resources-manifest.json",
    "step-complete.json",
    "ownership.json",
    "active-run.json",
    "main.aux",
    "manuscript-aux-labels.tex",
    "5-tuple",
    "response-template.sty",
    "RL-1..RL-12",
    "RL-1..12",
    "RL-3b",
    "RL-6e",
    "RL-9",
    "RL-12",
    "M1-M9",
    "M1–M9",
    "M9_section_word_envelope",
    "T1-T12",
    "T1–T12",
    "L1-L10",
    "L1–L10",
    "S1-S6",
    "S1–S6",
    "MH-1..MH-8",
    "D1-D5",
    "D1–D5",
    "TERM-XX",
    "0-7 栏目",
    "0—7 栏目",
    "去词汇化",
    "de-lexicalized",
    "delexicalized",
    "最小上下文切片",
    "minimum context slicing",
    "TCB",
    "Option-HITL",
    "HITL #1",
    "HITL #2",
    "pdf-checker-1..V",
    "10-gram",
    "SHA-256 脏页锁",
    "dirty-page SHA-256",
    "三区物理隔离",
    "3-Zone Physical Isolation",
    "strict_explicit_only",
    "PreToolUse",
    "SubagentStop",
    "3-Strike",
    "Mode A",
    "Mode B",
    "Mode C",
    "Mode D",
    "Mode E",
    "模式 A",
    "模式 B",
    "模式 C",
    "模式 D",
    "模式 E"
  ],
  "BANNED_EN_AI_SLOP": [
    "delve",
    "tapestry",
    "testament to",
    "ever-evolving",
    "game-changer",
    "revolutionize"
  ]
}
```

> **扫描匹配精度与真实命令豁免规则（供 `verify-showcase.mjs` 严格实现）**：
> 1. 英文短代号（如 `Mode A`..`Mode E`、`TCB`、`D1-D5`、`S1-S6`）必须按**单词边界（Word Boundary，如 `/\bMode\s+[A-E]\b/`、大小写敏感或独立词元）**匹配，避免把第 6 幕真实 CLI 参数 `aps-swarm run --mode bib-audit` 的子串 `--mode b` 误判为 `Mode B`。
> 2. 第 6 幕中真实可执行的安装与运行命令路径（如 `~/.accept-paper-swarm/repo`、`INSTALL.md`、`node scripts/install.mjs --force-reinstall`、`aps-swarm run --mode bib-audit`）属于用户安装必填命令，不在禁用黑话之列，必须原样保留以确保用户复制即装成。

### 2.3 核心概念「人话翻译对照表」（中英双语基准）

| 内部机制（严禁直出主界面） | 中文科研大白话（`zh`） | 地道英文表达（`en`） |
| :--- | :--- | :--- |
| `Wave 0-4` 双层限域返修、`consistency-lock.json` | **指哪改哪，没让你动的段落一个标点都不乱碰** | **Edits only the exact passages you approved—untouched paragraphs stay byte-for-byte intact** |
| `main.aux` 5-tuple 真编号回信、`RL-1..RL-12` | **自动生成审稿回信 PDF，图表页码随正文自动对齐，引用摘录一字不差** | **Generates a typeset response-letter PDF with auto-synced figure/table/page numbers and verbatim manuscript excerpts** |
| `pdf-checker-1..V` 300 DPI 分片与脏页锁 | **每 10 页派专人拿高清原图逐页核对，不吞大表格、不丢公式上下标** | **Every 10 pages get a dedicated checker comparing against high-res page renders—no dropped wide tables or broken math** |
| `0-7` 去词汇化写作标准包与最小上下文切片 | **只学顶刊怎么铺垫和转折的“骨架套路”，绝不照抄原句惹查重麻烦** | **Learns how top papers structure and transition arguments without ever copying original sentences** |
| 物理盲读隔离 `deai-checker`、`10-gram` 拦截 | **专门请一位没看过大纲的“独立盲审员”通读挑刺，把浓重的 AI 翻译腔洗干净** | **An independent blind reader who never saw the outline audits the prose like a peer reviewer to strip out AI clichés** |
| `frozen-metrics.json` 反向数据链、`M1-M9` | **正文里的每个实验数字都能追回你的代码和表格，抄错一个小数点当场打回** | **Every metric in the prose traces back to your code and CSV tables—one wrong decimal gets rejected on the spot** |
| `author-decisions.json` 只读 TCB、`Option-HITL` | **遇到缺实验或两位审稿人意见冲突的大事，先停下来做成选择题请你拍板，绝不自作主张瞎编** | **Pauses with clear multiple-choice options whenever missing experiments or conflicting reviews need your call—never fabricates answers** |
| 三区物理隔离、`.cls/.sty` SHA-256 硬锁 | **你的源代码、实验数据、原论文和官方模板全程只读加锁，零损坏风险** | **Your source code, data tables, original paper, and official LaTeX templates stay 100% read-only—zero risk of corruption** |

---

## 3. 全页面 6 幕 + 顶部胶囊栏结构与双语定稿文案（`zh` & `en`）

### 3.0 页面整体信息架构

```mermaid
flowchart LR
    Act0["第 0 幕：悬浮果冻胶囊导航栏"] --> Act1["第 1 幕：Hero 主舞台 + 流光质检预览窗"]
    Act1 --> Act2["第 2 幕：6 大单 AI 翻车 vs 团队兜底对比舱"]
    Act2 --> Act3["第 3 幕：5 大日常科研场景沙盘 + 返修三联预览"]
    Act3 --> Act4["第 4 幕：19 人编辑部分工 + 5 大突发会诊"]
    Act4 --> Act5["第 5 幕：4 大防翻车硬保障 + 22 开源致谢 + 极客折叠抽屉"]
    Act5 --> Act6["第 6 幕：30 秒极速上手舱 + 纯净页脚"]
```

---

### 第 0 幕：顶部悬浮果冻胶囊栏（Act 0 · Floating Liquid Pill Navbar，`#top-nav`）

#### 交互与功能规格
1. **顶部常驻悬浮**（`position: sticky` / `fixed`），带 iOS 26 液态玻璃折射底衬，页面滚动时保持通透不遮挡阅读视线。
2. **左侧品牌区**：精致内联光学晶体 SVG 图标 + 品牌名 `Accept Paper Swarm` + `v1.6` 晶莹小胶囊（点击平滑回到页面顶部）。
3. **中部 5 个平滑滚动锚点**（配弹性果冻跟随滑块，点击或随页面滚动 `IntersectionObserver` 自动丝滑位移并产生果冻拉伸回弹）：
   - `#pain-points` → `zh`: **`痛点对比`** | `en`: **`Why Teams Win`**
   - `#scenarios` → `zh`: **`5 大功能`** | `en`: **`5 Workflows`**
   - `#team` → `zh`: **`19 人分工`** | `en`: **`19-Agent Team`**
   - `#guarantees` → `zh`: **`防翻车保障`** | `en`: **`4 Safeguards`**
   - `#quickstart` → `zh`: **`30 秒上手`** | `en`: **`30s Setup`**
4. **右侧工具胶囊组**：
   - **双语切换按钮**（`[data-action="toggle-lang"]`）：直观显示 `中 / EN`（高亮当前激活语言），点击无刷新即时切换全站文案并写入持久化状态。
   - **主题切换按钮**（`[data-action="toggle-theme"]`）：默认激活 **深空（Dark）**，点击一键切换 **昼光（Light）**：
     - `zh`: `深空` / `昼光`（`aria-label`: `切换深空极光或昼光冰晶主题`）
     - `en`: `Dark` / `Light`（`aria-label`: `Switch between Dark Aurora and Light Crystal theme`）
   - **海报截图模式开关**（`[data-action="toggle-poster"]`）：一键切换高密度紧凑出片排版（收紧幕间留白、锁定流光为静态高对比出片态、单屏高信息密度展示核心 Bento 卡片，方便组会 PPT 截图或社媒分享）：
     - `zh`: `海报模式`（开启态提示：`已开启紧凑截图排版`）
     - `en`: `Poster View`（开启态提示：`Compact screenshot layout active`）
   - **GitHub 仓库链接按钮**：内联 GitHub SVG 图标 + `GitHub`，新标签页跳转 `https://github.com/cxbrucewayen/antigravity-accept-paper-swarm`（`target="_blank" rel="noopener noreferrer"`）。
5. **窄屏（`375x812`）适配**：手机端导航栏保持零横向溢出，中部 5 个锚点转为底部或次行横向可滑动果冻胶囊条，右侧核心开关（语言/主题/海报/GitHub）完整触达且点击热区 `>= 44x44px`。

---

### 第 1 幕：Hero 主舞台（Act 1 · Hero Stage，`#hero`）

#### 双语定稿文案

| 字段 | 中文定稿（`zh`） | 英文定稿（`en`） |
| :--- | :--- | :--- |
| **顶部徽章 (`eyebrow`)** | `开源免费 · MIT 协议 · 支持 Antigravity / Claude Code / Codex / Gemini CLI` | `Free & Open Source (MIT) · Runs on Antigravity, Claude Code, Codex & Gemini CLI` |
| **主标题 (`headline`)** | `把代码、实验表格和几篇顶刊范文交给我们，`<br>`还你一篇能直接投稿的 LaTeX 论文。` | `Hand over your code, result tables, and a few target-venue papers.`<br>`Get back a submission-ready LaTeX manuscript.` |
| **副标题 (`subheadline`)** | `这不是一个人在对话框里瞎编的聊天助手，而是一支由 19 个专职 AI 组成的「论文写作与审稿质检团队」。有人专门读你的代码核对小数点，有人专门联网查每条参考文献真不真，有人专门揣摩顶刊行文逻辑，还有人专门帮你按审稿意见改稿、写逐条回复信——不编假数据、不造假文献、更不会乱动你原稿一分一毫。` | `Not a solo chatbot improvising in a prompt box, but a coordinated 19-specialist writing and quality-control editorial team. Dedicated agents trace every decimal back to your code, verify every citation online, study how top venues build arguments, and revise manuscripts with point-by-point response letters—no fabricated metrics, no fake references, and not a single unapproved edit to your original files.` |
| **4 个直白优势胶囊 (`badges[4]`)** | 1. `原稿与代码 100% 只读保护`<br>2. `每篇文献联网真查防撤稿`<br>3. `独立盲审洗净 AI 翻译腔`<br>4. `改稿 + 标蓝对比 + 回信一次出齐` | 1. `100% Read-Only Code & Originals`<br>2. `Every Reference Verified Online`<br>3. `Blind Review Strips AI Clichés`<br>4. `Clean PDF + Blue Diff + Reply Letter` |
| **主行动按钮 (`primaryCta`)** | `立即复制安装提示词`（点击直接将第 6 幕懒人自动安装提示词写入剪贴板、弹出果冻成功胶囊 Toast，并平滑滚动聚焦至第 6 幕安装大卡片） | `Copy Auto-Install Prompt` |
| **次行动按钮 (`secondaryCta`)** | `看看它能干哪 5 件事 ↓`（点击平滑滚动至 `#scenarios`） | `See All 5 Workflows ↓` |

#### 右侧 / 下方动态果冻流转预览窗（`Hero Pipeline Jelly Window`）
以直观三段式果冻视觉卡片展示**「只读输入 → 4 道质检流光闸门 → 3 份可投稿成品」**（不堆任何代码命令）：
1. **左舱 · 你放入的材料（右上角锁标：`全程只读不碰` / `Strictly Read-Only`）**：
   - `实验代码与 CSV 结果表` / `Source Code & CSV Result Tables`
   - `3~5 篇目标顶刊参考 PDF` / `3–5 Target-Venue Exemplar PDFs`
   - `官方 LaTeX 模板或审稿意见` / `Official LaTeX Template or Reviews`
2. **中舱 · 4 道液态折射质检闸门（依次流光点亮）**：
   - 闸门 1：`逐数核对真实代码与原表` / `Trace Every Number to Code & CSVs`
   - 闸门 2：`联网查验文献真伪与撤稿` / `Verify References & Retractions Online`
   - 闸门 3：`独立盲读洗掉 AI 翻译腔` / `Blind Peer Read Strips AI Tone`
   - 闸门 4：`官方模板编译与字号体检` / `Official LaTeX Build & Font Check`
3. **右舱 · 交到你手里的成品（右上角徽标：`独立目录交付` / `Clean Output Folder`）**：
   - `可直接投稿的洁净终稿 PDF` / `Submission-Ready Clean PDF`
   - `修改处纯蓝高亮的对比 PDF` / `Pure-Blue Highlighted Diff PDF`
   - `图表号自动对齐的审稿回信 PDF` / `Number-Synced Response Letter PDF`

---

### 第 2 幕：痛点共鸣对比舱（Act 2 · Pain-Point Resonance Pod，`#pain-points`）

#### 章节标题与顶部果冻过滤拨杆
- **主标题**：
  - `zh`：`平时直接让单个 AI 写论文，为什么总是越帮越忙？`
  - `en`：`Why Asking a Single AI Chatbot to Write Your Paper Always Backfires`
- **副标题**：
  - `zh`：`一个人既当写手又当裁判，聊多几轮必然开始胡编和偷懒。看看 19 人专职团队怎么把这 6 大崩溃瞬间彻底堵死：`
  - `en`：`When one model acts as writer, researcher, typesetter, and referee all at once, hallucinations and sloppy edits are inevitable. Here is how a 19-specialist team shuts down all six failure modes:`
- **顶部果冻分段拨杆（3 态过滤模式，`painFilter`）**：
  1. `compare`（默认）：`zh` `左右对比视图` | `en` `Side-by-Side`（同时展示 🔴 翻车现场 与 🟢 团队兜底）
  2. `pain`：`zh` `只看翻车痛点` | `en` `Single-AI Failures`（聚焦高亮 🔴 痛点面，折叠或弱化右侧）
  3. `solution`：`zh` `只看团队解法` | `en` `Team Safeguards`（聚焦高亮 🟢 团队兜底面）

#### 6 大「单 AI 翻车现场 🔴 vs 19 人团队兜底 🟢」双语定稿卡片

| # | 卡片标题 (`zh` / `en`) | 🔴 平时用单 AI 翻车现场 (`zh` / `en`) | 🟢 交给 19 人写作团队怎么兜底 (`zh` / `en`) |
| :--- | :--- | :--- | :--- |
| **1** | **假文献与撤稿文章害死人**<br>`Fake Citations & Retracted Papers` | **zh**：看着像模像样的顶会引用，一查要么作者和年份是编造的，要么根本不存在，甚至不小心引用了早已被撤稿的问题论文。<br>**en**：Plausible-looking conference references turn out to have invented authors, wrong years, non-existent DOIs, or embarrassing retraction notices. | **zh**：**每篇文献联网真查实核**。专人去权威学术数据库逐条比对真伪、补齐正式发表信息、拦截撤稿论文，连正文引用的那两句话和原文意思对不对得上都逐处核实。<br>**en**：**Every citation verified online against scholarly databases**. Dedicated checkers confirm real authorship, upgrade preprints to published venues, block retracted papers, and verify that each in-text claim actually matches the cited source. |
| **2** | **聊几轮就抄错实验小数点**<br>`Drifted Decimals & Stale Formulas` | **zh**：多改几轮后，表格里的 `94.2%` 在正文里偷偷变成了 `94.8%`；或者代码早就更新了超参数，正文里写的还是旧公式。<br>**en**：After a few chat turns, `94.2%` in your CSV quietly drifts to `94.8%` in the text, or the prose still describes an old equation you changed in code last week. | **zh**：**所有数字死锁你的代码和原表**。动笔前先把实验结果钉成“铁账本”，正文里但凡抄错一个小数点、符号和代码对不上，质检员当场拦截打回。<br>**en**：**Every number locked to your code and CSV tables**. Before drafting begins, all metrics and equations are cataloged from your repo; any mismatched decimal or symbol in the prose is rejected immediately. |
| **3** | **满篇 AI 翻译腔 & 照抄原句爆查重**<br>`Obvious AI Clichés & Plagiarism Risk` | **zh**：给它几篇范文学习，它要么直接照抄别人的长句惹出查重麻烦，要么满篇生硬套话，审稿人扫一眼就看出是 AI 糊弄的。<br>**en**：Feed a single AI exemplar papers and it either copies long sentences verbatim—risking plagiarism flags—or fills every paragraph with stiff, unmistakable AI boilerplate. | **zh**：**只学顶刊行文骨架，写完再过“盲审关”**。先把范文的论证节奏拆解成句式指南（绝不抄原句）；初稿写完后，交给完全没看过大纲的独立盲审员按同行眼光挑刺，把 AI 套话彻底洗净。<br>**en**：**Structural playbooks plus an independent blind prose audit**. Exemplars are distilled into argument skeletons without copying phrases; then a blind reviewer who never saw the outline strips away robotic phrasing. |
| **4** | **读长 PDF 偷懒吞大表、丢公式**<br>`Skipped Wide Tables & Broken Math in PDFs` | **zh**：扔进去一篇 30 页的双栏论文，读到后半段就开始敷衍，跨页大表写个“略”，复杂公式上下标全丢，还擅自给你翻译成中文。<br>**en**：Drop in a 30-page two-column PDF and a single model gets lazy halfway through—summarizing cross-page tables as "omitted," flattening subscripts, or translating text without permission. | **zh**：**每 10 页派专人拿高清原图逐页对着看**。保持原文不乱翻译、不漏一行表格数据、不丢一个数学符号，哪一页没核对过关就不准合稿。<br>**en**：**Dedicated checkers inspect high-res page images every 10 pages**. Zero unwanted translation, zero skipped table rows, and zero lost math symbols—every page batch must pass visual verification before merging. |
| **5** | **改审稿意见到处乱改，还把回信写进正文**<br>`Collateral Edits & Reply Phrases in Body Text` | **zh**：明明只让它改第 3 节的一段话，它顺手把你打磨好的摘要也重写了，甚至把 *“正如审稿人 2 建议的那样”* 这种回信话术直接写进了论文正文！<br>**en**：Ask for a fix in Section 3 and it rewrites your polished Abstract too—or worse, pastes *"As suggested by Reviewer 2"* straight into the manuscript body! | **zh**：**指哪打哪，圈外多动一个标点都不行**。原稿文件夹全程只读；每条修改只准在划定段落内动刀，越界立刻报警拦截，论文正文绝不混入半句应付审稿人的补丁腔。<br>**en**：**Surgical edits confined strictly to approved passages**. Your original folder stays untouched; edits outside designated paragraphs are blocked automatically, and reviewer-reply phrasing is banned from manuscript prose. |
| **6** | **审稿回信与正文图表号脱节**<br>`Response Letter Desynced from New Figure Numbers` | **zh**：返修时正文新插了一张图，审稿回信里写的还是旧图号 `Fig. 3`；回信里贴的修改后段落跟最终 PDF 对不上，直接惹恼审稿人。<br>**en**：Insert one new figure during revision and the response letter still cites old `Fig. 3`, while quoted excerpts in the reply no longer match the final compiled PDF. | **zh**：**洁净终稿 + 纯蓝高亮对比稿 + 逐条回复信一次出齐**。图表编号和页码随编译结果自动联动更新，回信摘录与终稿逐字吻合；拿不准的地方贴心标成醒目橙色提醒你亲手确认。<br>**en**：**Clean PDF, pure-blue diff PDF, and synced response letter built together**. Figure, table, and page references update automatically from the compiled paper, quoted excerpts match word-for-word, and author-only unknowns stand out in bold orange. |

---

### 第 3 幕：5 大实用场景交互沙盘（Act 3 · 5 Practical Workflows Sandbox，`#scenarios`）

#### 章节标题与果冻分段胶囊栏
- **主标题**：
  - `zh`：`具体能帮你干哪 5 件事？按需点选，不用每次跑全套`
  - `en`：`Five Everyday Research Workflows—Run the Full Pipeline or Just One Tool`
- **副标题**：
  - `zh`：`无论是写新论文、熬夜回审稿意见，还是单纯想把几十篇 PDF 转成笔记、给文献库捉虫，切换下方标签即可查看材料清单并一键复制启动话术：`
  - `en`：`Whether you are drafting a new submission, answering tough peer reviews, or simply converting PDFs and cleaning up a .bib file, pick a workflow below and copy its ready-to-run prompt:`
- **5 个果冻分段切换胶囊（严格按用户锁定顺序排列，严禁用 `Mode A~E` 当标题）**：
  1. `full-paper`：`zh` **`① 从零写一篇新论文`** | `en` **`① Write a New Paper`**
  2. `paper-revision`：`zh` **`② 按审稿/导师意见改稿+写回信`** | `en` **`② Revise & Write Response Letter`**
  3. `style-pack`：`zh` **`③ 把顶刊写作套路打包复用`** | `en` **`③ Package Venue Writing Playbook`**
  4. `pdf-to-md`：`zh` **`④ 论文 PDF 无损转 Markdown`** | `en` **`④ Lossless PDF to Markdown`**
  5. `bib-audit`：`zh` **`⑤ 给现有参考文献做全面体检`** | `en` **`⑤ Full Reference Health Check`**

#### 5 大场景完整结构化双语内容规范
每个场景面板统一包含 5 个高清晰度模块：**「什么时候用」+「你只需放什么材料」+「团队自动干什么」+「最终交给你什么文件」+「现成大白话启动指令（带一键复制按钮）」**。

##### 场景 ①：从零写一篇新论文 (`full-paper`)
- **什么时候用 (`whenToUse`)**：
  - `zh`：代码跑通了、实验结果表格和配图已经就绪，想参考几篇同领域顶刊/顶会的行文水准，套用官方 LaTeX 模板直接生成一篇结构地道、数据零差错、能直接投稿的完整论文。
  - `en`：Your code works and your experiment tables/figures are ready—now you want a complete, venue-compliant LaTeX paper written in authentic domain style with zero metric or citation errors.
- **你只需放什么材料 (`youProvide`)**：
  - `zh`：`src/`（你的实验源代码） · `results/`（CSV 结果表、日志与实验图） · `inputs/exemplars/`（3~5 篇目标期刊/会议参考论文 PDF，或已提炼好的写作指南包） · `inputs/template/`（目标刊物官方 LaTeX 模板） · `inputs/notes/`（可选的方法草稿或核心思路说明）
  - `en`：`src/` (your experiment code) · `results/` (CSV tables, logs & figures) · `inputs/exemplars/` (3–5 target-venue PDFs, or an existing writing playbook) · `inputs/template/` (official venue LaTeX template) · `inputs/notes/` (optional method notes)
- **团队自动干什么 (`teamDoes`)**：
  - `zh`：1. 精读参考范文拆解各章节论证节奏，同时进代码和原表把所有实验指标立成铁账本；2. 联网检索真实文献并核查撤稿记录，动笔前先做一轮大纲挑刺排雷；3. 多章节并行写初稿，由数据核对员和独立盲审员双关把关，彻底洗掉 AI 翻译腔；4. 套用官方模板编译排版、发起多视角模拟审稿并精准打磨定稿。
  - `en`：1. Distills target-venue argument structure while locking every metric and formula to your code and CSVs; 2. Verifies real scholarly citations online and stress-tests the outline before drafting; 3. Drafts chapters in parallel under dual fact-checking and blind anti-AI prose review; 4. Compiles with the official LaTeX template, runs multi-angle simulated peer review, and polishes the final manuscript.
- **最终交给你什么文件 (`youGet`)**：
  - `zh`：`deliverables/<论文标题> paper/` 下的完整可投稿 LaTeX 源码树、核验无误的 `references.bib`、零报错零超页的终版 `paper.pdf`，以及《质量核验交付总表》与《领域专业术语表》。
  - `en`：Clean submission folder under `deliverables/<Paper Title> paper/` containing full LaTeX sources, verified `references.bib`, zero-error compiled `paper.pdf`, delivery quality summary, and domain terminology glossary.
- **现成大白话启动指令 (`launchPrompt`)**：
  - `zh`：
    ```text
    /swarm 启动 accept-paper-swarm：帮我从零写一篇新论文。参考顶刊范文在 inputs/exemplars/，源代码在 src/，实验结果表格在 results/，目标期刊官方模板在 inputs/template/。请先核对所有实验数据与真实文献，写完经过独立盲审洗掉 AI 翻译腔，把可直接投稿的 LaTeX 源码与 PDF 导出到 deliverables/。
    ```
  - `en`：
    ```text
    /swarm Launch accept-paper-swarm to write a new paper from scratch: target-venue exemplar PDFs are in inputs/exemplars/, source code is in src/, result tables are in results/, and the official LaTeX template is in inputs/template/. Verify every metric against our code and check all citations online, run a blind prose pass to remove AI clichés, and export the submission-ready LaTeX package and PDF to deliverables/.
    ```

##### 场景 ②：按审稿/导师意见改稿 + 写回信 (`paper-revision`) —— **含三联果冻视觉预览窗**
- **什么时候用 (`whenToUse`)**：
  - `zh`：收到期刊/会议审稿人返修意见（Major / Minor Revision）或导师批注，需要在绝对不碰坏原稿的前提下指哪改哪，并同步交出标蓝高亮对比稿和排版精美的逐条回复信。
  - `en`：You received peer-review comments (Major/Minor Revision) or advisor feedback and need surgical manuscript edits without touching unapproved text, paired with a highlighted diff PDF and a polished point-by-point response letter.
- **你只需放什么材料 (`youProvide`)**：
  - `zh`：`inputs/my-paper/`（你现有的 LaTeX 论文文件夹，**全程 100% 只读保护，零改动**） · `inputs/notes/reviews.md`（审稿人或导师的具体修改意见） · `src/` 与 `results/`（可选，供核对代码细节与已有实验数据）
  - `en`：`inputs/my-paper/` (your existing LaTeX manuscript folder—**kept 100% read-only, zero bytes touched**) · `inputs/notes/reviews.md` (reviewer or advisor comments) · `src/` & `results/` (optional, for code and data cross-checks)
- **团队自动干什么 (`teamDoes`)**：
  - `zh`：1. 先复制独立工作副本并核实每条审稿意见（看漏原文的礼貌澄清，缺实验或有冲突的先请示你拍板）；2. 划定允许修改的精确段落范围，在圈内精准改稿，绝不在正文混入应付审稿人的回复话术；3. 自动把最新编译出的图表号、公式号和页码同步进逐条回复信，确保回信摘录与终稿一字不差；4. 经越界检查、盲读去 AI 味与版面字号实测全绿后打包交付。
  - `en`：1. Clones an isolated working copy and triages every comment—politely clarifying misreadings and asking your call on missing experiments; 2. Confines edits strictly to approved passages with zero reviewer-reply phrasing leaked into body prose; 3. Automatically syncs compiled figure, table, equation, and page numbers into the response letter with verbatim excerpts; 4. Verifies zero out-of-bounds drift, clean academic tone, and crisp PDF typography before delivery.
- **最终交给你什么文件 (`youGet`)**：
  - `zh`：`deliverables/` 返修成品包：① 可直接上传投稿系统的**干净新版 PDF**；② 修改处纯蓝高亮、待作者确认处醒目橙色标记的**审稿人对比 PDF**；③ 图表页码自动对齐的**逐条审稿回复信（`.pdf` + `.tex` + `.md`）**与修改详单。
  - `en`：Clean delivery bundle in `deliverables/`: ① **Clean Revised PDF** ready for portal upload; ② **Tracked Diff PDF** with pure-blue edits and bold-orange author-confirm tags; ③ **Point-by-Point Response Letter (`.pdf` + `.tex` + `.md`)** with auto-synced figure/page numbers, plus a full revision changelog.
- **现成大白话启动指令 (`launchPrompt`)**：
  - `zh`：
    ```text
    /swarm 启动 accept-paper-swarm：帮我按审稿意见改稿并写回复信。原论文在 inputs/my-paper/（请保持原文件夹只读不碰），审稿意见在 inputs/notes/reviews.md，代码与实验表在 src/ 和 results/。请只针对审稿意见指出的段落精准修改，拿不准的数据用醒目橙色标出待我确认，在 deliverables/ 一次性生成干净新版 PDF、修改处标蓝的对比 PDF 和图表号自动对齐的逐条审稿回复信 PDF。
    ```
  - `en`：
    ```text
    /swarm Launch accept-paper-swarm to revise my manuscript and write a point-by-point response letter: my original LaTeX paper is in inputs/my-paper/ (keep it strictly read-only), reviewer comments are in inputs/notes/reviews.md, and code/results are in src/ and results/. Edit only the specific passages requested by reviewers, mark any author-only unknowns in bold orange for my confirmation, and export the clean revised PDF, pure-blue highlighted diff PDF, and figure-number-synced response letter PDF to deliverables/.
    ```
- **场景 ② 专属必配组件 ——「返修三联成品果冻视觉预览窗」（`Revision Trio PDF Preview Deck`）**：
  当切换到场景 ② 时，面板内必须醒目渲染一组 **3 张并排（移动端自适应堆叠/滑动）的拟真学术 PDF 页面果冻预览卡**，让科研人员一眼看清三份成品的直观区别：
  1. **预览卡 1 · 干净新版 PDF (`paper_revised.pdf`)**：
     - 顶部徽章：`zh` `直接上传期刊主稿` | `en` `Upload as Main Manuscript`
     - 拟真双栏论文微缩页：无任何标记杂色、排版整洁对齐、公式图表清清爽爽。
  2. **预览卡 2 · 标蓝高亮 + 待确认标橙对比 PDF (`paper_marked_for_reviewers.pdf`)**：
     - 顶部徽章：`zh` `供审稿人秒看改了哪` | `en` `Upload as Marked Copy`
     - 拟真双栏论文微缩页：未改动段落保持深灰黑原貌；新增与重写语句呈现**纯正学术蓝高亮（`#0000FF`）**；需要作者拍板填入的空缺项呈现**醒目深橙色胶囊标签（`#E66100`）**：
       - `zh` 示例：`[待作者确认：补充 batch=64 实测耗时]`
       - `en` 示例：`[Author Check: fill measured runtime for batch=64]`
  3. **预览卡 3 · 图表号自动对齐逐条回复信 PDF (`response-to-reviewers.pdf`)**：
     - 顶部徽章：`zh` `图表页码随正文自动联动` | `en` `Auto-Synced Numbers & Excerpts`
     - 拟真审稿回信微缩页：清晰展示 `Reviewer #2 · Comment 3` 原文框 → 礼貌得体的学术答复 → 自动对齐的晶莹引用徽章 **`Fig. 4 · Table 2 · Page 6`** → 与终稿逐字一致的修改后摘录框。

##### 场景 ③：把顶刊写作套路打包复用 (`style-pack`)
- **什么时候用 (`whenToUse`)**：
  - `zh`：手头攒了几篇本领域公认写得极好的顶刊/顶会代表作，想把它们的论证节奏、高频术语搭配和各章句式骨架提炼成一套长期可复用的“课题组写作秘籍”。
  - `en`：You collected several exemplar papers from your target journal or conference and want to turn their rhetorical flow, terminology conventions, and sentence skeletons into a reusable writing guide for yourself or your lab.
- **你只需放什么材料 (`youProvide`)**：
  - `zh`：`inputs/exemplars/*.pdf`（3~5 篇你欣赏的同领域高水平英文论文 PDF）
  - `en`：`inputs/exemplars/*.pdf` (3–5 well-written papers from your target venue)
- **团队自动干什么 (`teamDoes`)**：
  - `zh`：1. 先把每篇范文 PDF 高清无损转成结构化全文；2. 按摘要、引言、相关工作、方法、实验、结论逐章提炼论证铺垫逻辑与填空式句式骨架；3. 自动剔除范文私有的模型名和特殊设定，严查确保没有连续照抄范文原句。
  - `en`：1. Converts each exemplar PDF into verified full-text Markdown; 2. Extracts chapter-by-chapter argument flows, transition skeletons, and domain verb collocations; 3. Strips out exemplar-specific model names and verifies zero copied sentences.
- **最终交给你什么文件 (`youGet`)**：
  - `zh`：`deliverables/writing-standards/`《领域写作指南包》（含按章写作手册、跨章衔接清单与领域专业术语表）——以后写任何新论文，直接放进新项目的 `inputs/writing-standards/` 就能免解析秒速复用！
  - `en`：`deliverables/writing-standards/` reusable playbook (per-chapter guides, cross-chapter checklist, and domain glossary)—drop it into `inputs/writing-standards/` in any future paper project for instant reuse.
- **现成大白话启动指令 (`launchPrompt`)**：
  - `zh`：
    ```text
    /swarm 启动 accept-paper-swarm：帮我把 inputs/exemplars/ 里的几篇顶刊 PDF 提炼成一套可复用的《领域写作指南包》（只提炼各章节的论证结构、专业术语和地道句式骨架，绝不照抄范文原句），检查合格后导出到 deliverables/writing-standards/，方便我以后写新论文直接复用。
    ```
  - `en`：
    ```text
    /swarm Launch accept-paper-swarm to distill the top-venue PDFs in inputs/exemplars/ into a reusable domain writing playbook (extracting chapter-by-chapter argument structure, domain terminology, and sentence skeletons without copying original sentences), and export the verified pack to deliverables/writing-standards/ for future papers.
    ```

##### 场景 ④：论文 PDF 无损转 Markdown (`pdf-to-md`)
- **什么时候用 (`whenToUse`)**：
  - `zh`：需要批量精读几十页复杂的双栏英文论文 PDF、做文献笔记或搭建本地知识库，受够了普通转换工具把公式变乱码、跨页大表格吞掉一半。
  - `en`：You want to batch-convert dense two-column academic PDFs into clean Markdown notes or a local knowledge base without losing math subscripts, wide tables, or bibliography entries.
- **你只需放什么材料 (`youProvide`)**：
  - `zh`：`inputs/exemplars/*.pdf`（1 篇或多篇需要转换的学术论文 PDF）
  - `en`：`inputs/exemplars/*.pdf` (one or more academic paper PDFs to convert)
- **团队自动干什么 (`teamDoes`)**：
  - `zh`：1. 解开双栏排版缠绕，剥离页眉页脚干扰，1:1 原文转写（绝不擅自翻译或缩写省略）；2. 完整还原复杂行内/块级 LaTeX 数学公式、跨页大表格与文末参考文献；3. 每 10 页派一位独立核对员拿着高清页面截图逐页找茬，全部过关才合稿导出。
  - `en`：1. Unwraps two-column reading order, strips headers/footers, and transcribes original text verbatim without unwanted translation or summarization; 2. Preserves inline/display LaTeX equations, cross-page tables, and full reference lists; 3. Assigns a dedicated checker per 10-page batch to verify against high-res page renders before merging.
- **最终交给你什么文件 (`youGet`)**：
  - `zh`：`deliverables/pdf-markdown/<论文名>/` 下的完整 `.full.md` 全文、按章节切分好的 Markdown 切片、原页版式索引及《逐页核验报告》。
  - `en`：`deliverables/pdf-markdown/<paper-slug>/` containing the complete `.full.md`, per-section Markdown files, page layout index, and page-by-page verification report.
- **现成大白话启动指令 (`launchPrompt`)**：
  - `zh`：
    ```text
    /swarm 启动 accept-paper-swarm：帮我把 inputs/exemplars/ 下的全部英文论文 PDF 1:1 无损转换成 Markdown（保持英文原文不乱翻译，完整保留所有数学公式上下标、跨页大表格与参考文献），每 10 页派专人对照高清页面原图逐页核对无误后，导出到 deliverables/pdf-markdown/。
    ```
  - `en`：
    ```text
    /swarm Launch accept-paper-swarm to convert all paper PDFs in inputs/exemplars/ 1:1 into lossless Markdown (keep original English verbatim without translation, preserving every equation, cross-page table, and reference list), verify every 10-page batch against high-resolution page renders, and export to deliverables/pdf-markdown/.
    ```

##### 场景 ⑤：给现有参考文献做全面体检 (`bib-audit`)
- **什么时候用 (`whenToUse`)**：
  - `zh`：自己写好了论文初稿，投稿前想给 `.bib` 文献库做一次彻底大扫除——怕里面混进了假文献、撤稿论文、作者名字拼错，或者正文里引用的意思跟人家原文根本对不上。
  - `en`：Your manuscript draft is written, and before hitting submit you want a thorough audit of your `.bib` file to catch hallucinated entries, retracted papers, outdated arXiv preprints, or mismatched in-text citations.
- **你只需放什么材料 (`youProvide`)**：
  - `zh`：你现有的 `references.bib` 文献文件 + 论文 `.tex` 源码（支持包含 `\input` 子章节的多文件工程）
  - `en`：Your existing `references.bib` + manuscript `.tex` files (fully supports multi-file LaTeX projects with `\input` sections)
- **团队自动干什么 (`teamDoes`)**：
  - `zh`：1. 扫描全文每一处引用上下文，保持你原有的引用标签（Citation Key）和条目顺序分毫不变；2. 多路并行联网查验每篇文献真伪、补齐完整作者署名顺序、筛查撤稿记录，并把 arXiv 预印本自动升级为正式发表的顶会/期刊版本；3. 逐处核对正文引用的前后语句是否与原论文真实内容吻合。
  - `en`：1. Scans every citation across all `.tex` files while keeping your existing citation keys and entry order intact; 2. Checks scholarly databases in parallel for authenticity, complete author order, and retraction notices, automatically upgrading arXiv preprints to published journal/conference editions; 3. Verifies each in-text claim against the cited paper's actual content.
- **最终交给你什么文件 (`youGet`)**：
  - `zh`：清理升级后的 `references.bib` + 自动保留的原文件备份 `references.bib.bak` + 逐条标注核验结果的《文献体检报告（`lit-check.md`）》。
  - `en`：Cleaned and upgraded `references.bib` + automatic backup `references.bib.bak` + itemized verification report (`lit-check.md`).
- **现成大白话启动指令 (`launchPrompt`)**：
  - `zh`：
    ```text
    /swarm 启动 accept-paper-swarm：帮我给现有的 references.bib 和论文正文 main.tex 做一次参考文献全面体检。保持我原有的引用标签和顺序不变，联网逐篇核查文献真伪、完整作者顺序与撤稿记录，把预印本自动升级为正式发表版本，核对正文每处引用有没有张冠李戴，并自动备份原文件。
    ```
  - `en`：
    ```text
    /swarm Launch accept-paper-swarm to run a full health check on references.bib against main.tex: keep all my existing citation keys and entry order intact, verify every paper online for authenticity, full author order, and retraction status, upgrade preprints to official published venues, check that each in-text citation matches the cited paper, and save a backup of my original .bib file.
    ```

---

### 第 4 幕：19 人学术编辑部分工图景（Act 4 · 19-Specialist Editorial Office，`#team`）

#### 章节标题与总编管家卡片
- **主标题**：
  - `zh`：`为什么 19 个专职角色互相盯防，比单个大模型靠谱得多？`
  - `en`：`Why 19 Specialists Checking Each Other Beat Any Solo AI Model`
- **副标题**：
  - `zh`：`就像顶级学术期刊编辑部一样：1 位总编管家统筹全局，4 个阶段下的 9 组黄金搭档（共 18 位专职专家）严格执行「一人干活 ⇄ 一人铁面挑刺」。点击任意一组查看他们的职责与死规矩：`
  - `en`：`Modeled after an elite academic editorial office: 1 Managing Editor coordinates 9 maker-checker groups (18 specialists across 4 stages). Click any group to inspect what they produce, what their partner scrutinizes, and the red lines neither can cross:`
- **顶部核心统筹卡 —— 1 位总编管家（总控 / Managing Editor）**：
  - `zh`：**总编管家（1 人）**：只管排期派活、分派任务和汇总进度，**绝不自己动手写半句论文正文、改文献库或涂改质检报告**。只有遇到必须作者本人拿主意的大事（比如缺某组实验、两位审稿人要求正好相反），才会整理成清晰的选择题请你拍板，绝不自作主张胡编。
  - `en`：**Managing Editor (1 Coordinator)**: Schedules tasks, routes handoffs, and tracks milestones—**never writes paper prose, edits `.bib` files, or alters audit reports**. Only interrupts you with clear multiple-choice decisions when an author-only call arises (like missing experiments or conflicting reviewers).

#### 4 个流水线阶段 × 9 组黄金搭档（共 18 位专职专家，点击任意一组展开三栏职责详情）
交互要求：默认第一组（或当前高亮组）处于展开态，点击任意一组果冻卡片平滑展开其 **「谁负责产出什么 vs 谁负责铁面挑什么刺 vs 绝不允许越界的规矩」**（支持键盘 `Enter/Space` 与 `aria-expanded`）。

| 阶段 (`zh` / `en`) | 组号与名称 (`zh` / `en` · 人数) | 谁负责产出什么（干活端 `maker`） | 谁负责铁面挑什么刺（挑刺端 `checker`） | 绝不允许越界的死规矩（`redLine`） |
| :--- | :--- | :--- | :--- | :--- |
| **阶段 1：资料精读与数据立账**<br>`Stage 1 · Reading, Data & Literature` | **1. 资料精读组（2 人）**<br>`PDF Transcription Pair (2)` | **zh**：范文转写员把双栏 PDF 1:1 还原为结构化文字、完整 LaTeX 数学公式、跨页大表格与页码索引。<br>**en**：Transcribes two-column PDFs verbatim into structured text, full LaTeX equations, cross-page tables, and page indexes. | **zh**：原图核对员每 10 页一组，拿着高清页面截图逐页检查有没有漏段、串行、丢上下标或偷懒省略表格。<br>**en**：Inspects high-res page images in 10-page batches to catch dropped rows, garbled subscripts, or column mix-ups. | **zh**：严禁擅自翻译语种或缩写原文；核对员只准提意见打回，绝不准自己动手改转写稿。<br>**en**：Never translate or summarize source papers; checkers reject faulty pages without directly editing transcripts. |
| 同上 | **2. 文风提炼组（2 人）**<br>`Venue Style Playbook Pair (2)` | **zh**：文风提炼员按章节拆解顶刊范文的论证铺垫套路、句式骨架与专业术语表，并把范文私有模型名列入禁用黑名单。<br>**en**：Distills chapter-by-chapter argument flows, sentence skeletons, and domain terms while blacklisting exemplar-only model names. | **zh**：防抄袭检查员逐条比对指南与范文原文，严查有没有连续照抄原句或把单篇范文的特殊假设当成通用规律。<br>**en**：Audits the playbook against source papers to block copied phrases and over-generalized exemplar assumptions. | **zh**：严禁把范文原句当模板照搬；检查员无权直接修改写作指南文件。<br>**en**：Zero verbatim sentence copying from exemplars; the checker cannot edit playbook files directly. |
| 同上 | **3. 实验数据组（2 人）**<br>`Code & Metrics Ledger Pair (2)` | **zh**：素材立账员只读扫描你的源代码、配置与 CSV 表格，把所有公式符号、实验数值与图表清单钉成“铁账本”。<br>**en**：Scans your code and CSVs read-only to build a verified ledger of every equation symbol, metric, and figure. | **zh**：数据复核员逐项核对公式与代码实现、表格均值与原始记录是否完全一致，把存疑冲突汇总成作者确认题。<br>**en**：Cross-checks every equation and table cell against raw code/logs and flags genuine ambiguities for the author. | **zh**：严禁改动用户一行源代码或一个 CSV 数据格；严禁替作者瞎编实验异常解释。<br>**en**：Never modify user source code or CSV data; never invent explanations for missing metrics. |
| 同上 | **4. 文献核查组（2 人）**<br>`Scholarly Bibliography Pair (2)` | **zh**：文献检索员联网查询权威学术库，整理观点卡片并生成格式规范的 `.bib` 文献库（返修与体检时严格保留原引用标签）。<br>**en**：Queries scholarly databases, writes evidence cards, and maintains `references.bib` (preserving existing keys during audits/revisions). | **zh**：文献把关员逐篇严查文献是否真实存在、作者署名顺序是否完整、是否已被撤稿，以及正文引用是否张冠李戴。<br>**en**：Verifies existence, full author order, retraction status, and exact in-text citation accuracy for every single entry. | **zh**：全团队只有文献检索员能写 `.bib`；写正文的人严禁自己手敲文献，文献员也严禁代写论文正文。<br>**en**：Only the bibliographer can write `.bib`; prose writers never hand-craft citations, and bibliographers never write manuscript text. |
| **阶段 2：大纲排雷、盲审去 AI 味与排版**<br>`Stage 2 · Outline, Drafting & Typesetting` | **5. 大纲统筹组（1 人 + 预审会诊）**<br>`Blueprint & Pre-Check Lead (1)` | **zh**：大纲总师在动笔前排好全篇故事线、全文缩写词表、各章字数预算与论点-证据映射表。<br>**en**：Designs the full-paper narrative arc, acronym registry, chapter length budgets, and claim-evidence map before drafting starts. | **zh**：开写前先拉两位模拟审稿人给大纲“左移挑刺”，提前堵住逻辑断层和结构硬伤，合格后才准分头动笔。<br>**en**：Simulated reviewers stress-test the outline early to catch structural gaps before a single paragraph is drafted. | **zh**：严禁捏造账本里没有的实验指标或未核实的文献标签。<br>**en**：Never plan around unverified citations or metrics absent from the verified data ledger. |
| 同上 | **6. 初稿与去 AI 味组（3 人）**<br>`Drafting & Blind De-AI Trio (3)` | **zh**：章节主笔按各自负责的章节并行执笔，严格照着数据铁账本和对应章节的写作指南落笔。<br>**en**：Chapter writers draft assigned sections in parallel, strictly bound to the verified data ledger and chapter style guide. | **zh**：**双裁判把关**：1 位事实核对员逐句查实验小数点与术语一致性 + **1 位完全没看过大纲的独立盲审员**专门通读挑刺，洗掉浓重 AI 翻译腔。<br>**en**：**Dual gatekeepers**: a Fact Checker verifies every number and term, while an **isolated Blind Reader** who never saw the outline strips away AI clichés. | **zh**：盲审员从程序上被隔离，看不到大纲和审稿单，杜绝先入为主放水；两位裁判均无权直接动手改 `.tex` 正文。<br>**en**：The blind reader is isolated from outlines and review notes to prevent bias; neither checker can edit `.tex` prose directly. |
| 同上 | **7. LaTeX 排版组（2 人）**<br>`Official LaTeX Typesetting Pair (2)` | **zh**：排版师套用目标期刊/会议官方模板编译 PDF（返修时同步构建洁净终稿、纯蓝对比稿与审稿回信三份 PDF）。<br>**en**：Compiles manuscripts with the official venue LaTeX template (plus clean, blue-marked, and response-letter PDFs in revisions). | **zh**：版面质检员用本地测量程序加高清页面图逐页严查：编译报错、超页、表格冲出边距、字号缩成“蚊子字”或并排图歪斜。<br>**en**：Runs local PDF geometry checks and visual page inspections for errors, page overflows, tiny table fonts, or misaligned figures. | **zh**：严禁偷改官方 `.cls/.sty` 模板页边距作弊；严禁为了凑页数擅自删减正文实验结论或改数字。<br>**en**：Never tamper with official `.cls/.sty` templates or silently delete scientific claims to fit page limits. |
| **阶段 3：多视角同行模拟审稿**<br>`Stage 3 · Simulated Peer Review` | **8. 模拟审稿组（2 人）**<br>`Peer Review & Triage Pair (2)` | **zh**：多位模拟审稿人互不通气，分别从创新性、方法严密性、实验说服力等挑剔同行视角独立找硬伤。<br>**en**：Independent simulated reviewers critique novelty, mathematical rigor, and experimental evidence without colluding. | **zh**：审稿核实员先向代码组和文献组求证事实——审稿人看漏原文的当场澄清，真硬伤拆解成可执行、不越界的改稿清单。<br>**en**：Verifies critiques against code and literature first—dismissing misreadings and turning valid flaws into scoped revision tasks. | **zh**：严禁空泛吹捧或串通放水；严禁不核实已有资产就盲目逼作者重跑大实验。<br>**en**：No vague praise or reviewer collusion; never push unverified experiment demands onto revisers. |
| **阶段 4：精准动刀与净室交付**<br>`Stage 4 · Surgical Revision & Delivery` | **9. 精准改稿与回信组（2 人）**<br>`Scoped Revision & Reply Pair (2)` | **zh**：改稿主笔严格在划定的段落锚点内动刀修稿，并编写图表页码自动对齐、语气不卑不亢的逐条审稿回复信。<br>**en**：Applies surgical edits strictly inside approved paragraph corridors and drafts a polite, number-synced point-by-point response letter. | **zh**：返修质检员逐字比对原稿与改后稿：严查有没有乱动未授权段落、正文有没有混入回信话术、回信摘录与终稿是否逐字吻合。<br>**en**：Verifies zero edits outside approved passages, zero reply-letter phrases in body text, and 100% verbatim excerpt parity. | **zh**：原论文文件夹全程 0 字节改动；任何越界修改或回信图文不一致直接拦截不准出厂。<br>**en**：Zero bytes touched in your original paper folder; any out-of-scope edit or mismatched excerpt blocks delivery. |

#### 5 种突发情况自动协同机制（`遇到这 5 种突发情况，团队怎么自动配合？`）
用 5 张紧凑果冻情景卡展示团队不是死板的单向流水线，而是随时点对点会诊：
1. **写到一半发现缺篇关键文献**（`Missing a Citation Mid-Draft`）：
   - `zh`：写手绝不自己瞎编引用，而是留下待补标记并呼叫待命的**文献检索员**联网补查、经**文献把关员**核验真伪后再精准回填。
   - `en`：Writers never invent references—they flag the gap, wake the **Bibliographer** to search and the **Literature Checker** to verify online, then slot in the real key.
2. **改稿时需要核对代码细节或实验版本**（`Checking Code Details or Data Versions`）：
   - `zh`：直接唤醒**实验数据组**回查源码行号与原始 CSV 表格给出确凿证据，既不靠猜，也不用小事频繁打扰作者。
   - `en`：Wakes the **Code & Metrics Pair** to trace exact source lines and raw CSV cells—no guessing and no bothering you over routine lookups.
3. **套进模板后超页或大表格太宽**（`Over Page Limit or Wide Table Overflow`）：
   - `zh`：**排版师**绝不偷偷删你的正文或把表格缩成看不清的蚊子字，而是联合**大纲总师**把次要证明或详表规范移入附录/补充材料。
   - `en`：Instead of shrinking tables to unreadable micro-fonts or deleting claims, the **Typesetter** and **Outline Lead** cleanly relocate secondary proofs or wide tables to the Appendix.
4. **审稿人看漏了原文或提出离谱要求**（`Reviewer Misread the Paper`）：
   - `zh`：**审稿核实员**先拉代码组与文献组核清事实：原文已有的内容不乱改正文，直接在回复信中礼貌指出具体章节与图表位置化解误会。
   - `en`：**Review Triage** verifies the facts first: when the paper already answers the critique, the manuscript stays untouched and the response letter politely cites the exact section and figure.
5. **遇到只有作者本人能拍板的大事**（`Author-Only Major Decisions`）：
   - `zh`：遇到缺某组新实验、两位审稿人要求矛盾或需跨章节同步调整时，**总编管家**汇总成带推荐方案的选择题请你拍板；暂未补齐的数据在对比稿中标为醒目橙色提醒你确认。
   - `en`：When an experiment is missing or two reviewers conflict, the **Managing Editor** presents clear multiple-choice options for your call, marking pending items in bold orange rather than fabricating numbers.

---

### 第 5 幕：4 大防翻车硬保障 + 22 个开源致谢飘带 + 默认折叠开发者抽屉（Act 5 · Hard Safeguards，`#guarantees`）

#### 章节标题
- **主标题**：
  - `zh`：`为什么敢保证不胡编乱改？不只是提示词，背后有 17 个本地质检程序替你把死关`
  - `en`：`Why It Won't Hallucinate or Wreck Your Files: 17 Local Check Programs Back Every Promise`
- **副标题**：
  - `zh`：`光靠叮嘱大模型“请认真一点”是没有用的。我们在你本地电脑上内置了毫秒级确定性校验程序，从物理权限上把翻车路子堵死：`
  - `en`：`Telling an LLM "please be careful" is not a safeguard. Every agent runs behind deterministic local verification scripts on your machine that enforce hard physical rules:`

#### 4 张通透果冻保障卡（Bento 2×2 布局）

| # | 保障卡标题 (`zh` / `en`) | 核心说明文案 (`zh` / `en`) |
| :--- | :--- | :--- |
| **1** | **你的原文件与官方模板 100% 只读加锁**<br>`100% Read-Only Lock on Originals & Templates` | **zh**：你的实验源代码、CSV 数据表、待返修的原论文文件夹，以及期刊官方 `.cls/.sty` 排版模板全程处于程序级只读保护之下。所有草稿在独立工作区流转，最终成品导出到干净的 `deliverables/` 目录，绝无改坏原稿的可能。<br>**en**：Your source code, CSV tables, original manuscript folder, and official `.cls/.sty` venue templates are read-only locked at runtime. Drafts stay in an isolated workspace and clean outputs export to `deliverables/`—zero chance of corrupting your files. |
| **2** | **干活与挑刺程序级分权，绝无“自写自审”**<br>`Hard Separation Between Writers and Checkers` | **zh**：写正文的人从底层权限上就被禁止触碰质检报告和 `.bib` 文献库；负责挑刺的质检员也被禁止顺手修改你的稿子；连洗 AI 翻译腔的盲审员都看不到大纲和审稿单——谁也别想既当运动员又当裁判员。<br>**en**：Writers are programmatically blocked from editing audit reports or `.bib` files; checkers are blocked from editing manuscript prose; and the blind prose reviewer cannot even see the outline—nobody gets to grade their own homework. |
| **3** | **真刀真枪量出来的排版与字号质量**<br>`Measured PDF Typography, Not AI Guesswork` | **zh**：不靠大模型肉眼瞎猜版面好不好看。内置本地 PDF 几何测量程序，毫秒级实测生成 PDF 的表格字号清不清楚、并排子图有没有歪斜、公式表格有没有冲出页边距，连 Windows 下 PDF 阅读器占用了文件都能自动安全另存不崩盘。<br>**en**：Layout quality isn't left to LLM guesswork. A local PDF geometry inspector measures actual table font sizes, side-by-side figure alignment, margin overflows, and font embedding in milliseconds—and safely handles locked PDF files on Windows. |
| **4** | **最多打回 3 轮防死循环，缺数据标橙绝不瞎编**<br>`3-Round Cap Prevents Loops; Unknowns Marked Orange` | **zh**：任何一轮质检打回重改最多不超过 3 次，绝不陷入死循环白烧额度；遇到确实需要你补充实验或确认基金号的地方，要么弹窗请你拍板，要么在 PDF 里用醒目深橙色标出待确认项，绝不偷偷编造数字糊弄过去。<br>**en**：Every revision loop is capped at 3 rounds so agents never spin burning tokens. When only you know an answer—like a grant number or new experiment—it asks you directly or marks a bold-orange confirmation tag in the PDF, never inventing data. |

#### 22 个开源科研标杆致谢飘带（`Open-Source Benchmarks Ribbon`）
在 4 张保障卡下方设计一条晶莹精致的致谢飘带（可平铺标签云或优雅双行果冻胶囊流，悬停显示所吸收的一句话思路，点击跳转对应 GitHub 仓库）：
- **引导标题**：
  - `zh`：`站在开源巨人的肩膀上 —— 深度吸收并工程化落地了 22 个知名开源科研项目的优秀思路`
  - `en`：`Standing on Open-Source Shoulders — Distilling Proven Ideas from 22 Leading Research & Agent Projects`
- **完整 22 个致谢项目清单（一项不漏）**：
  1. `MinerU` (`https://github.com/opendatalab/MinerU`)
  2. `Docling` (`https://github.com/docling-project/docling`)
  3. `Marker` (`https://github.com/datalab-to/marker`)
  4. `Claude Scientific Writer` (`https://github.com/K-Dense-AI/claude-scientific-writer`)
  5. `SurveyForge` (`https://github.com/InternScience/SurveyForge`)
  6. `data-to-paper` (`https://github.com/Technion-Kishony-lab/data-to-paper`)
  7. `AutoResearchClaw` (`https://github.com/aiming-lab/AutoResearchClaw`)
  8. `PaperQA2` (`https://github.com/Future-House/paper-qa`)
  9. `ScholarCopilot` (`https://github.com/TIGER-AI-Lab/ScholarCopilot`)
  10. `WriteHERE` (`https://github.com/principia-ai/WriteHERE`)
  11. `rebiber` (`https://github.com/yuchenlin/rebiber`)
  12. `bibtex-tidy` (`https://github.com/FlamingTempura/bibtex-tidy`)
  13. `PaperOrchestra` (`https://github.com/google-research/paper-orchestra`)
  14. `STORM / Co-STORM` (`https://github.com/stanford-oval/storm`)
  15. `Paper2Poster` (`https://github.com/Paper2Poster/Paper2Poster`)
  16. `AI-Scientist-v2` (`https://github.com/SakanaAI/AI-Scientist-v2`)
  17. `MARG` (`https://github.com/allenai/marg-reviewer`)
  18. `AgentReview` (`https://github.com/Ahren09/AgentReview`)
  19. `DeepReviewer-v2` (`https://github.com/ResearAI/DeepReviewer-v2`)
  20. `TreeReview` (`https://github.com/YuanChang98/tree-review`)
  21. `AgentLaboratory` (`https://github.com/SamuelSchmidgall/AgentLaboratory`)
  22. `MetaGPT · LangGraph-Swarm · Magentic-One · CAMEL` (`https://github.com/FoundationAgents/MetaGPT`)

#### 默认折叠的开发者底层探秘小抽屉（`#geek-drawer` · `data-geek-drawer="true"`）
- **交互约束**：**必须默认折叠（`open = false`）**，视觉低调精致，绝不喧宾夺主干扰博士生与导师的主阅读流；仅当感兴趣的开发者主动点击时展开。
- **折叠触发栏文案**：
  - `zh`：`想看底层硬核技术细节？（开发者展开：17 个零依赖本地校验子命令一览）`
  - `en`：`Curious about the underlying engineering? (Expand for developers: 17 zero-dependency local verification subcommands)`
- **展开内容（简明人话版 17 子命令职责清单，`Node.js >= 20` 零外部依赖 `<100ms` 线性扫描）**：
  1. `init-workspace`：`zh` 初始化隔离工作区、成品目录与 18 个专职角色文件写权限表 | `en` Initializes isolated workspace folders and per-role file write permissions
  2. `pdf-probe`：`zh` 探测 PDF 页数与版面复杂度，自动规划每 10 页一组的核对分片 | `en` Probes PDF page counts and plans balanced 10-page visual verification batches
  3. `pdf-render-pages`：`zh` 将指定 PDF 页渲染为 300 DPI 高清图像供核对员逐页比对 | `en` Renders PDF pages at 300 DPI for page-by-page visual checking
  4. `pdf-md-lint`：`zh` 静态检查转写 Markdown 的公式闭合、表格结构、未翻译完整性与逐页核验覆盖率 | `en` Checks Markdown formula balance, table structure, verbatim language, and page audit coverage
  5. `style-lint`：`zh` 校验《领域写作指南包》章节完整性、术语一致性，拦截原句照搬与范文私有词泄漏 | `en` Validates writing playbooks for completeness, terminology consistency, and zero sentence copying
  6. `citation-map`：`zh` 毫秒级递归扫描多文件 LaTeX 引用树，提取每处引用的前后两句上下文 | `en` Scans multi-file LaTeX citation trees and extracts surrounding sentence context
  7. `lit-lookup`：`zh` 联合 CrossRef、OpenAlex、Semantic Scholar 与 Unpaywall 核查真实元数据与撤稿状态 | `en` Queries CrossRef, OpenAlex, Semantic Scholar, and Unpaywall for metadata and retraction status
  8. `bib-canonicalize`：`zh` 规范化 `.bib` 字段、保护专有名词大小写、将预印本升级为正式版并支持原文件备份 | `en` Normalizes `.bib` entries, protects acronym casing, upgrades preprints, and creates backups
  9. `bib-audit`：`zh` 核查悬空引用、未决占位符、撤稿拦截与全库文献核验状态守恒 | `en` Audits dangling keys, retraction blocks, and 100% bibliography verification coverage
  10. `template-probe`：`zh` 自动识别 NeurIPS/ICML/ICLR/ACL/CVPR/IEEE/ACM/Springer/Elsevier 等官方模板与页数规范 | `en` Detects major conference/journal LaTeX templates and page-limit profiles
  11. `manuscript-lint`：`zh` 核查实验数值漂移、缩写首次定义、章节字数区间、图表标题规范，并拦截正文中的审稿回复话术 | `en` Checks metric drift, acronym definitions, section length bounds, clean captions, and reply-phrase leaks
  12. `log-audit`：`zh` 解析编译日志报错、未定义引用与超宽行，并直接测量 PDF 字体嵌入、表格字号与并排图对齐精度 | `en` Audits LaTeX logs and probes compiled PDF geometry for font sizes, margins, and figure alignment
  13. `revision-init`：`zh` 建立原稿字节级指纹快照、克隆隔离返修副本、预置审稿回信模板并锁定单文件改稿范围 | `en` Freezes original paper checksums, clones working copies, and locks per-file revision corridors
  14. `revision-scope-audit`：`zh` 校验原论文文件夹 0 字节改动，确保所有修改严格落在获准段落与术语同步白名单内 | `en` Verifies zero source-folder mutation and confirms all edits stay inside approved corridors
  15. `marked-manuscript`：`zh` 在独立沙盒生成纯蓝高亮修改对比稿并保留醒目深橙色待作者确认标记，核验正文词汇 100% 一致 | `en` Builds pure-blue highlighted diff PDFs with deep-orange author-check tags and verifies token parity
  16. `response-letter-lint`：`zh` 校验审稿回信是否逐条配对、图表页码是否与终稿联动同步、引用摘录是否与新版 `.tex` 一字不差 | `en` Checks response letters for complete comment pairing, synced figure/page numbers, and verbatim excerpts
  17. `stage-deliverable`：`zh` 剥离编译临时文件、复核模板完整性、汇总待确认项清单，将洁净成品包安全导出至 `deliverables/` | `en` Strips build clutter, verifies template integrity, indexes author checks, and stages clean deliverables

---

### 第 6 幕：30 秒极速上手舱 & 纯净页脚（Act 6 · 30-Second Quickstart & Pure Footer，`#quickstart`）

#### 章节标题
- **主标题**：
  - `zh`：`复制一段话发给你的 AI 工具，30 秒装好开用`
  - `en`：`Paste One Prompt into Your AI Tool—Installed and Ready in 30 Seconds`
- **副标题**：
  - `zh`：`前置要求仅需本机装有 Node.js（>= 20）和 Git（如需本地编译 PDF 可配 TeX Live / MiKTeX）。零第三方运行时依赖，永远自动拉取 GitHub 最新版：`
  - `en`：`Requires only Node.js (>= 20) and Git (plus TeX Live / MiKTeX for local PDF compilation). Zero external npm dependencies, and always pulls the latest release from GitHub:`

#### 第一步：5 大运行环境果冻标签切换（`Host Environment Switcher`，`activeHost`）
切换不同标签时，联动展示该环境的一句话特点、启动指令前缀与对应手动安装命令：

| `hostId` | 标签名 (`zh` / `en`) | 环境说明与版本要求 (`zh` / `en`) | 启动指令前缀示例 |
| :--- | :--- | :--- | :--- |
| `antigravity`（默认） | **Antigravity**<br>`Antigravity` | **zh**：Google Antigravity 2.0 原生体验（推荐）：自带可视化多智能体协作看板，角色待命零开销。<br>**en**：Native Google Antigravity 2.0 experience (Recommended): live visual agent board with zero-cost idle waiting. | `/swarm 启动 accept-paper-swarm：...`<br>`/swarm Launch accept-paper-swarm: ...` |
| `claude-code` | **Claude Code**<br>`Claude Code` | **zh**：支持 Claude Code `>= 2.1.139`：自动配置 18 个专职子代理与文件只读保护锁（可选开启 Agent Teams）。<br>**en**：Supports Claude Code `>= 2.1.139`: wires 18 specialist subagents and read-only file protection hooks automatically. | `/accept-paper-swarm:start <你的任务>`<br>`/accept-paper-swarm:start <your task>` |
| `codex` | **Codex CLI**<br>`Codex CLI` | **zh**：支持 OpenAI Codex CLI `>= 0.173`：支持按论文目录挂载工作区保护钩子与最多 12 路并发代理。<br>**en**：Supports OpenAI Codex CLI `>= 0.173`: wires workspace protection hooks and parallel specialist agents. | `$accept-paper-swarm <你的任务>`<br>`$accept-paper-swarm <your task>` |
| `gemini-cli` | **Gemini CLI**<br>`Gemini CLI` | **zh**：支持 Google Gemini CLI：一键构建并注册为原生扩展（保持 `experimental.enableAgents` 开启即可）。<br>**en**：Supports Google Gemini CLI: compiles and installs cleanly as a native Gemini CLI extension. | `/accept-paper-swarm <你的任务>`<br>`/accept-paper-swarm <your task>` |
| `aps-swarm` | **无头混模编排**<br>`Headless Multi-Model` | **zh**：内置 `aps-swarm` 命令行编排器：支持把 Claude、Codex、Gemini 混搭分工（当前率先支持「参考文献全面体检」后台批处理）。<br>**en**：Built-in `aps-swarm` CLI orchestrator: mix Claude, Codex, and Gemini across roles (currently supports headless `.bib` health checks). | `aps-swarm run --mode bib-audit --cwd <论文目录> --bib references.bib --tex main.tex` |

#### 第二步：全场高光 ——「懒人永久免改自动安装/更新提示词」一键复制大卡片
- **视觉优先级**：第 6 幕最大、最醒目的高透极光果冻主卡，配超大果冻高光复制按钮（`一键复制自动安装提示词` / `Copy Auto-Install Prompt`）。
- **引导说明**：
  - `zh`：**推荐方式（永久免改，安装和日后更新都是这一段话）**：直接点击复制，粘贴发给 **Antigravity / Claude Code / Codex CLI / Gemini CLI** 对话框，AI 会自动识别当前环境、从 GitHub 拉取最新版完成安装并向你汇报启动方式。
  - `en`：**Recommended (Zero maintenance—use the exact same prompt to install or update anytime)**: Copy and paste directly into **Antigravity, Claude Code, Codex CLI, or Gemini CLI**. Your AI agent will pull the latest GitHub `main` commit, auto-detect its host environment, verify installation, and report how to start.
- **必须 100% 原样保留的真实可用安装提示词原文（确保复制即装成！）**：
  - **中文版 (`zh`)**：
    ```text
    请从 GitHub 最新 main 分支安装或更新 accept-paper-swarm 插件：
    1. 若本机 ~/.accept-paper-swarm/repo 已存在 git 仓库，执行 git fetch origin main --depth 1、git checkout -B main origin/main、git clean -fd 拉取最新提交；否则 git clone --depth 1 --branch main https://github.com/cxbrucewayen/antigravity-accept-paper-swarm.git 到 ~/.accept-paper-swarm/repo（Windows 为 $HOME\.accept-paper-swarm\repo）。
    2. 读取刚刚拉下来的 ~/.accept-paper-swarm/repo/INSTALL.md（远端同源地址：https://raw.githubusercontent.com/cxbrucewayen/antigravity-accept-paper-swarm/main/INSTALL.md），严格按其中的步骤自动识别你当前所在的 AI 宿主环境，执行 node scripts/install.mjs --force-reinstall 完成最新安装与校验，并向我汇报当前安装的版本号、最新 Git 提交号和启动方式。
    ```
  - **英文版 (`en`)**：
    ```text
    Please install or update the accept-paper-swarm plugin from the latest GitHub main branch:
    1. If ~/.accept-paper-swarm/repo already exists as a git repo on this machine, run git fetch origin main --depth 1, git checkout -B main origin/main, and git clean -fd to pull the latest commit; otherwise run git clone --depth 1 --branch main https://github.com/cxbrucewayen/antigravity-accept-paper-swarm.git into ~/.accept-paper-swarm/repo ($HOME\.accept-paper-swarm\repo on Windows).
    2. Read the freshly pulled ~/.accept-paper-swarm/repo/INSTALL.md (live mirror: https://raw.githubusercontent.com/cxbrucewayen/antigravity-accept-paper-swarm/main/INSTALL.md), follow its steps to auto-detect your current AI host environment, run node scripts/install.mjs --force-reinstall to complete installation and verification, and report the installed version, latest Git commit hash, and launch command.
    ```

- **附带终端手动安装切换卡（`Windows PowerShell` / `macOS & Linux` 双标签一键复制）**：
  - **Windows PowerShell**：
    ```powershell
    git clone https://github.com/cxbrucewayen/antigravity-accept-paper-swarm.git
    cd antigravity-accept-paper-swarm
    pwsh -ExecutionPolicy Bypass -File .\install.ps1
    ```
  - **macOS & Linux**：
    ```bash
    git clone https://github.com/cxbrucewayen/antigravity-accept-paper-swarm.git
    cd antigravity-accept-paper-swarm
    bash ./install.sh
    ```
  - *(同时随上方选中的宿主环境动态展示对应的 `node scripts/install.mjs --host <host> --force-reinstall` 精确命令，方便进阶用户一键复制。)*

#### 第三步：直观的材料摆放文件夹图示卡（`Folder Placement Visual Map`）
用清晰带果冻徽章（`只读保护` vs `成品输出`）的可视化目录卡片代替干瘪路径说明：
- `my-paper-project/`（你的论文文件夹 / Your Paper Project Folder）
  - `inputs/exemplars/` —— **放 3~5 篇目标顶刊参考 PDF** / *Drop 3–5 target-venue exemplar PDFs*（`只读` / `Read-Only`）
  - `inputs/template/` —— **放期刊/会议官方 LaTeX 模板** / *Official venue `.cls/.sty` template*（`只读` / `Read-Only`）
  - `inputs/my-paper/` —— **返修时放原论文 LaTeX 文件夹** / *Existing LaTeX paper for revision*（`0 字节改动` / `0 Bytes Touched`）
  - `inputs/notes/` —— **放方法草稿或审稿人意见 `reviews.md`** / *Method notes or reviewer comments*（`只读` / `Read-Only`）
  - `src/` & `results/` —— **放实验代码、CSV 表格与结果图** / *Your source code, CSV tables & figures*（`只读` / `Read-Only`）
  - `deliverables/` —— **团队自动在这里交出洁净终稿、对比稿与审稿回信！** / *Clean PDFs, marked diff & response letter appear here!*（`洁净成品包` / `Clean Output`）

#### 纯净页脚（`Pure Open-Source Footer`）
1. **主项目信息**：
   - `Accept Paper Swarm v1.6.0` · `MIT License` · `Node.js >= 20 · Zero Runtime Dependencies`
   - GitHub 仓库按钮：`https://github.com/cxbrucewayen/antigravity-accept-paper-swarm`
2. **同系列兄弟开源集群链接（Sibling Open-Source Swarms Matrix，共 6 个兄弟仓库）**：
   - [`antigravity-eureka-research-swarm`](https://github.com/cxbrucewayen/antigravity-eureka-research-swarm) —— `zh`: 端到端自动化科研探索与实验集群 | `en`: End-to-end automated scientific research & experiments
   - [`antigravity-atlas-figure-swarm`](https://github.com/cxbrucewayen/antigravity-atlas-figure-swarm) —— `zh`: 科研系统架构图与论文配图生成集群 | `en`: Scientific architecture & publication figure generation
   - [`antigravity-gstack-swarm`](https://github.com/cxbrucewayen/antigravity-gstack-swarm) —— `zh`: 全栈软件工程研发团队集群 | `en`: Full-stack software engineering team
   - [`antigravity-lumiere-film-swarm`](https://github.com/cxbrucewayen/antigravity-lumiere-film-swarm) —— `zh`: 全流程 AI 微电影制作工作室集群 | `en`: Full-pipeline AI microfilm studio
   - [`antigravity-viral-media-swarm`](https://github.com/cxbrucewayen/antigravity-viral-media-swarm) —— `zh`: 数据驱动内容创作与运营集群 | `en`: Data-driven content operations studio
   - [`antigravity-swarm-template`](https://github.com/cxbrucewayen/antigravity-swarm-template) —— `zh`: 官方规范多智能体插件启动底座 | `en`: Official-spec multi-agent plugin starter template
3. **纯净性硬约束**：页脚**严禁出现任何个人社交引流账号、群二维码、邮箱或商业推广外链**。

---

## 4. 状态持久化、剪贴板降级、多视口与离线双形态验收标准

### 4.1 `F5` 状态持久化规范
- 使用 `localStorage`（命名空间键建议 `aps_showcase_state_v1`，外包 `try/catch` 兼容隐私无痕及严格 `file://` 沙箱）实时保存并恢复用户交互状态：
  1. `lang`：`'zh' | 'en'`（首次打开默认 `'zh'`）
  2. `theme`：`'dark' | 'light'`（首次打开默认 `'dark'` 深空极光果冻）
  3. `posterMode`：`boolean`（首次打开默认 `false`）
  4. `painFilter`：`'compare' | 'pain' | 'solution'`（默认 `'compare'`）
  5. `activeScenario`：`'full-paper' | 'paper-revision' | 'style-pack' | 'pdf-to-md' | 'bib-audit'`（默认 `'full-paper'`）
  6. `activeHost`：`'antigravity' | 'claude-code' | 'codex' | 'gemini-cli' | 'aps-swarm'`（默认 `'antigravity'`）
- **验收标准**：切换任意语言、主题、海报模式、当前选中场景与运行宿主后按 `F5` 刷新页面，100% 原样保持用户刚才的选择，且首帧主题/语言切换无闪烁。

### 4.2 一键复制反馈与离线 `file://` 优雅降级
- 页面所有「一键复制」按钮（Hero 主 CTA、第 3 幕 5 大场景启动话术、第 6 幕懒人安装提示词、Windows/macOS 手动安装命令、各宿主专属安装命令）点击后：
  1. 优先调用 `navigator.clipboard.writeText(text)`，成功时按钮产生果冻回弹反馈并在顶部弹出晶莹果冻胶囊 Toast（`zh`: `已复制到剪贴板！直接粘贴发给 AI 即可` / `en`: `Copied to clipboard! Paste directly into your AI tool`）；
  2. 当用户在本地 `file://` 双击打开导致浏览器限制 `navigator.clipboard` 时，自动回退至隐藏 `<textarea>` `document.execCommand('copy')`；
  3. 若极端受限环境仍拦截写入，则自动高亮全选目标文本框并弹出友好提示（`zh`: `已为你全选指令，请按 Ctrl+C / ⌘+C 复制` / `en`: `Command selected—press Ctrl+C / ⌘+C to copy`），绝不静默失败或抛未捕获异常。

### 4.3 多视口响应式与无障碍硬指标
- **`1440×900`（桌面端）**：Bento 网格错落舒展，Hero 流转窗与场景 ② 返修三联 PDF 预览卡横向完整呈现，指针追光与 3D 微倾角流畅响应。
- **`768×1024`（平板端）**：双列自适应折叠，分段胶囊完整可点，零图文挤压重叠。
- **`375×812`（手机端）**：**全页面零横向滚动条溢出（`scrollWidth <= innerWidth`）**；5 大场景胶囊、5 大宿主胶囊及导航锚点支持丝滑横向滑动或自适应换行；所有按钮点击热区高度 `>= 44px`；代码与提示词框自动折行或内部滚动，绝不撑破卡片边界。
- **海报截图模式（`posterMode = true`）**：一键收紧幕间大留白、冻结流光动画为高清晰度静态态、提升 Bento 卡片信息密度，适合一屏截图发课题组群或做组会幻灯片展示。
- **无障碍与动效尊重**：完整支持 `prefers-reduced-motion: reduce`（关闭背景色球漂浮与弹簧过冲形变）、语义化标题层级（`h1` → `h2` → `h3`）、所有交互控件具备 `aria-label` / `aria-selected` / `aria-expanded` 及高对比焦点环，正文对比度满足学术级长文阅读清晰度（拒绝“背景极光太花看不清字”）。

### 4.4 本地免服务直开与单文件便携版 100% 一致性验收
1. **零外部联网依赖**：所有图标均为精致内联 SVG（严禁用粗糙 Emoji 充当主功能图标），所有字体栈均使用本地高质量系统无衬线与等宽回退栈，所有样式与脚本均无外部 CDN 引用——断网状态下双击 `showcase/index.html` 秒开零报错。
2. **单文件便携版一致**：运行 `node showcase/build-portable.mjs` 生成的 `dist/accept-paper-swarm-showcase.html` 将 CSS、SVG 折射滤镜、双语纯人话数据与交互物理脚本内联打包为单个独立 `.html` 文件，微信/邮件发给同学或导师双击即可打开，其视觉质感、6 幕内容、双语切换、海报模式、返修三联预览与一键复制功能须与 `showcase/index.html` **100% 完全一致**。
