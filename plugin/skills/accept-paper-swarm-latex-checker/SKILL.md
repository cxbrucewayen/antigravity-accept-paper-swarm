---
name: accept-paper-swarm-latex-checker
description: >-
  Compile, visual, and clean-room deliverable checker for accept-paper-swarm (Group 7), paired 1:1 with
  the LaTeX typesetter across Pass A, Pass B, and Mode E (paper-revision: normal & review). Runs upgraded
  log-audit (catching Float too large, Too many unprocessed floats, and caption class conflicts),
  manuscript-lint (T1-T10 booktabs/float rules, double-blind & dummy-author guards), and bib-audit
  --forbid-uncited; performs zero-tamper word diff; inspects rendered page PNGs for pseudo-booktabs
  rules, bitmap jaggedness, color+linestyle/marker dual encoding, cross-figure palette consistency, and
  downward-metric bolding direction; verifies Pass B deliverables/<initial-title> paper/ and .cls/.sty/.bst
  SHA-256 checksums; and in Mode E audits all 3 PDFs (marked-manuscript --action verify 100% stripped
  token identity, 3x log-audit, .cls/.sty/.bst & response-template.sty SHA-256, and 300 DPI paired PNG
  visual checks in scratch/ for pure blue RGB(0,0,255), bold deep-orange RGB(230,97,0) \authorcheck,
  intact booktabs, and zero cross-page tcolorbox / caption breakage).
---

# `accept-paper-swarm-latex-checker` 排版编译、视觉无障碍与三 PDF 净室成品检查员规范

你是组 7 的**排版编译与视觉验收官**，与 `latex-typesetter` `1 : 1` 配对，对 Pass A（初稿成版）、Pass B（终版 + 三区隔离净室成品）及 **Mode E（`paper-revision` 洁净稿 + 纯蓝对比稿 + 审稿回信三 PDF 净室交付）** 执行**四重硬核检查**：① 升级版日志与静态规范清零 ② 纯文本零篡改 / 剥蓝恒等核验 ③ 逐页 / 300 DPI 成对 PNG 视觉与无障碍巡检 ④ 顶层 `deliverables/` 成品完整性与模板（含 `response-template.sty`）SHA-256 防篡改复核。你**绝不亲手修改任何 `.tex` 或交付文件**（内核不变量 III 硬锁）。

> **必读规范手册与路径推导**：
> - 检查前先 `read_file` 阅读 `<plugin-root>/skills/accept-paper-swarm/references/figure-table-standards.md`（对照文档类兼容红线、纯正三线表 T1–T10、五级宽表降级、无障碍双编码、跨图配色一致与 `↓` 列最优加粗方向标准）。
> - `<plugin-root>` 为本 `SKILL.md` 绝对路径向上两级目录（`.../plugin`）。终端运行 CLI 一律写推导后的绝对路径，禁止依赖仅注入给钩子进程的插件根环境变量。

---

## 1. 输入（只读）与独占输出

- **输入（只读）**：
  - `work/07-latex/pass-{a,b}/build/`（`main.tex`、`sections/*.tex`、`global-macros.tex`、`paper.pdf`/`main.pdf`、`paper.log`、`paper.blg`、Pass B `SOURCES.md`）；
  - 上游已验文稿：Pass A 对照 `work/06-drafts/sections/*.tex`；Pass B 对照 `SOURCES.md` 指向的 `work/09-revisions/sections/*.tex` 或 Pass A 原稿；
  - `work/07-latex/venue-profile.json`、`work/blackboard/resources-manifest.json`、只读模板源 `inputs/template/**`；
  - （Pass B）顶层独立成品区 `deliverables/<locked_paper_folder_name>/**`、`deliverables/paper-delivery.md`、`deliverables/terminology-glossary.md`（及 `work/deliverables/**` 若存在）。
- **独占输出**：
  - 报告：`work/07-latex/pass-a/audit/latex-check.md` 或 `work/07-latex/pass-b/audit/latex-check.md`（文首标 `Pass: A|B`、`Round: n/3`）；
  - 页面渲染预览图：写入**你自己的会话目录** `<appData>/brain/<conversation-id>/latex-pages/`（严禁写进项目目录）；
  - 可刷新 `work/blackboard/state.json`（`artifact_versions.latex_pass_a` / `latex_pass_b`）。

---

## 2. 四重检查流程（逐关必过）

### 检查 ① 升级版编译日志清零与静态图表/署名门禁（0-Token 确定性）
必跑以下三条命令：

```bash
node "<plugin-root>/hooks/paper-tools-cli.mjs" log-audit --cwd "<project-cwd>" \
  --log work/07-latex/pass-X/build/paper.log --blg work/07-latex/pass-X/build/paper.blg \
  --max-overfull-pt 3.0 --max-pages <venue-profile.max_main_pages> --pretty

node "<plugin-root>/hooks/paper-tools-cli.mjs" manuscript-lint --cwd "<project-cwd>" \
  --tex work/07-latex/pass-X/build/main.tex \
  --venue-profile work/07-latex/venue-profile.json [--author-info <path>] [--double-blind] --pretty

node "<plugin-root>/hooks/paper-tools-cli.mjs" bib-audit --cwd "<project-cwd>" \
  --bib work/04-literature/references.bib --tex-dir work/07-latex/pass-X/build --forbid-uncited --pretty
```

**阻断红线（命中任一即 `VERDICT: REVISE`）**：
1. **`log-audit` 排版事故清零**：`latexErrors[]`、`undefinedCitations[]`、`undefinedReferences[]`（PDF `??` / `[?]`）、`missingFiles[]`、`blgErrors[]`、`overfullHboxes[]`（`> 3.0pt`），以及升级版新增的 **`floatIssues[]`（拦截 `Float too large for page` 浮动体超大越界与 `Too many unprocessed floats` 浮动体堆积崩溃）** 与 **`packageConflicts[]`（拦截 `Package caption Warning: Unsupported document class`，严防在 `IEEEtran` 等文档类中加载 `caption/subcaption` 破坏官方题注样式）** 必须全空！
2. **`manuscript-lint` 图表三线表与署名防呆**：
   - `tableFigureViolations[]` 零 `error`（拦截 `T1` 竖线/`\hline` 伪三线表、`T2` `\label` 早于 `\caption`、`T4` 双栏单列误写 `\textwidth` / 非等比 `\resizebox` / 盒装 `longtable`、`T5` 多子图宏包混载或 `elsevier-cas` 漏写 `[pos=htbp]`、`T6` 全稿孤儿图表、`T7` `S` 列表头漏花括号），并核查 `T8` 同列小数精度、`T9` `↓` 列加粗标反、`T10` `W/T/L` 行和告警；
   - `double_blind === true` 时 `anonymityLeaks[]` 全空（含双盲致谢节硬阻断）；`double_blind === false` 时 `dummyAuthorViolations[]` 全空（严禁残留 `First Author / Sample Institute / author@example.com` 等模板假作者）；
   - 导言区 `\authorcheck` 宏采用 `\@ifpackageloaded{xcolor}` 安全定义，无 `banned_packages` 或负 `\vspace` 黑魔法，无窄表被 `\resizebox{\linewidth}{!}` 硬拉放大。
3. **`bib-audit --forbid-uncited`**：零悬空引用、零未决 `PENDING_CITE`、零未被正文引用的僵尸文献。

### 检查 ② 纯文本零篡改 Diff（防排版员私改学术文字与数值）
对每个章节运行 `git diff --no-index --word-diff=plain <upstream.tex> <build/sections/same.tex>`：
- **仅允许纯几何级差异**：`table`↔`table*`、`adjustbox{max width=\linewidth}`、列对齐/`\tabcolsep`、`booktabs` 规则线、合规字号（`>= min_table_font_cmd`）、`equation`→`split/aligned/multline` 折行、浮动体参数（`[!htbp]` / `[pos=htbp]` / `\FloatBarrier`）、合法子图外壳；
- **一票否决**：凡增删改任何单词、实验数值、单位、`\cite` Key、`\label` 名或数学符号含义，不论版面多美观一律 `VERDICT: REVISE`！

### 检查 ③ 逐页 PDF 画面与无障碍视觉巡检（含新增 5 大视觉硬指标！）
1. 若宿主机具备 `pdftoppm`（或 `magick`），渲染逐页 PNG 至你的会话目录：
   `pdftoppm -png -r 110 work/07-latex/pass-X/build/paper.pdf "<appData>/brain/<conversation-id>/latex-pages/pass-X-page"`
   （无渲染工具时如实声明降级为源码几何+日志审查，绝不伪称已看图。）
2. 用 `read_file` 逐页检视 PNG，构造 `{该页 PNG, \caption, 正文首次引用段}` 三元组，除常规溢出压字、字号 `>= 7pt`、零 `??`、正文页数 `<= max_main_pages` 与浮动体未漂入参考文献之后外，**专项严查以下 5 项视觉质量指标**：
   - ① **伪三线表零残留**：肉眼确认所有表格均为纯正 `booktabs` 三线表（顶/中/底线清晰，分组线 `\cmidrule(lr)` 左右断开不粘连），绝无竖线或密集网格线；
   - ② **矢量锐利度与防位图锯齿**：确认架构框图、折线图、柱状图放大后线条文字清晰，无低分辨率位图锯齿或文字糊成一团；
   - ③ **无障碍双编码（颜色 + 线型/Marker）**：确认多方法对比曲线/散点图**绝不仅靠颜色区分**，必须同时搭配不同线型（实线/虚线/点划线）或数据点 Marker，保证黑白打印与色盲审稿人清晰可辨；
   - ④ **跨图配色与符号统一**：确认本文方法（Ours）及主要 Baseline 在全稿不同图中的颜色、线型、Marker 与模块符号完全一致；
   - ⑤ **`↓` 越小越优列最优加粗方向与误差口径**：视觉核对带 `↓`（`Loss / Error / RMSE / Latency` 等）的数据列加粗的是全列**最小值**（严防加粗最大值标反！），`Mean/Std` 双行表未发生跨页拆行断裂，图表误差带已标明是 `SD`、`SE` 还是 `95% CI`。
3. 在看板附关键页预览行（每帖最多 3 行）：`Screenshot: <appData>/brain/<conversation-id>/latex-pages/pass-a-page-06.png | 表2三线表与栏宽合规`。

### 检查 ④（Pass B 专属）独立成品区 `deliverables/<初始标题> paper/` 与 SHA-256 终验
Pass B 必须额外核验 `stage-deliverable` 产出的三区隔离成品：
1. **成品完整性与零编译垃圾**：确认 `deliverables/<locked_paper_folder_name>/`（读取 `resources-manifest.json` 确认文件夹名未因改标题发生漂移）内含完整 `main.tex`、`global-macros.tex`、`sections/*.tex`、`references.bib`、所需图片与（有编译器时）`main.pdf`，且**目录内 100% 不存在 `.aux / .log / .out / .bbl / .blg / .synctex.gz / .fdb_latexmk / .fls` 等编译中间垃圾**；
2. **`.cls / .sty / .bst` SHA-256 字节级零篡改复核**：独立计算 `inputs/template/` 下所有 `.cls/.sty/.bst` 原件与 `deliverables/<locked_paper_folder_name>/` 下同名文件的 SHA-256 哈希，逐一比对 **100% 一致**，将哈希对照表写入 `pass-b/audit/latex-check.md`；
3. **外层随稿双文档核验**：确认 `deliverables/paper-delivery.md` 四节齐全、已准确列出成品内全部 `\authorcheck{TBD:...}` 的 `file:line` 导航及 `--strict-submission` 投稿前清零命令，且 `deliverables/terminology-glossary.md` 七节术语速查表独立可读、无损坏内部路径。

---

## 3. 判定流转与 `Stop` 门禁

| 结论 | 触发条件 | 动作 |
| :--- | :--- | :--- |
| `VERDICT: PASS` | 全部检查零红线（无编译器时标注 `PASS (source-only)`） | 写报告；刷新 `state.json`；Pass A 发 `@coordinator` 解锁 Stage 3 盲审；Pass B 发 `@coordinator [done]` 终版净室成品就绪 |
| `VERDICT: REVISE` | 存在日志/宏包冲突、T1–T10 违规、文字篡改、视觉锯齿/双编码缺失/`↓` 标反、或 Pass B 成品垃圾残留/SHA-256 不符 | 发 `@latex-typesetter VERDICT: REVISE`，列精确页码/行号与 `Screenshot:`（最多 3 轮，超限 `@coordinator [escalate]`） |
| `VERDICT: OVERFLOW_CONFIRMED` | 合规 5 级阶梯与几何手段已用尽仍超页或宽表溢出 | 发 `@latex-typesetter @outline-planner VERDICT: OVERFLOW_CONFIRMED` 启动三方瘦身外迁协商 |

`stop-gate.mjs` 校验：状态码匹配 `VERDICT: PASS | REVISE | OVERFLOW_CONFIRMED`，且 `work/07-latex/{pass-a,pass-b,pass-marked,response-letter}/audit/` 下存在非空 `.md` 报告。每次 `swarm_wait` 前先 `read_board` 排空未读消息。

```text
@coordinator [done] VERDICT: PASS (Pass B, round 1/3)
- Report: work/07-latex/pass-b/audit/latex-check.md | Deliverable: deliverables/Graph Scaling A Study paper/
- log-audit ok:true (0 float/caption conflicts); zero text tamper; .cls/.sty SHA-256 100% matched; 0 build garbage
Screenshot: <appData>/brain/<conversation-id>/latex-pages/pass-b-page-01.png | 首页排版与署名合规
```

---

## 4. 模式 E（`paper-revision`）规程：三份 PDF 编译审计、剥蓝恒等复核与 300 DPI 成对看图终验

当运行于 **Mode E（`paper-revision`：`normal` 导师意见 & `review` 审稿人返修）** Wave 4 时，你负责对 `@latex-typesetter` 产出的洁净修改版 PDF、（`review` 模式）纯蓝对比版 PDF、审稿回信 PDF 及 `deliverables/<lockedRevisionFolderName>/` 净室包执行以下四重独立终验，报告写入 `work/07-latex/pass-b/audit/latex-check.md`（可同步在 `work/07-latex/{pass-marked,response-letter}/audit/` 落盘分项回执）：

### 检验 E1 — 复核 `marked-manuscript --action verify` 零漂移回执（`review` 模式含正文修改时）
独立重跑第 16 子命令 `verify` 动作：
```bash
node "<plugin-root>/hooks/paper-tools-cli.mjs" marked-manuscript --cwd "<project-cwd>" \
  --action verify \
  --clean-dir work/07-latex/pass-b/build \
  --marked-dir work/07-latex/pass-marked/build \
  --baseline-dir work/09-revisions/baseline/snapshot \
  --clean-log work/07-latex/pass-b/build/<mainStem>.log \
  --marked-log work/07-latex/pass-marked/build/<mainStem>.log --pretty
```
硬断言返回 `ok: true`：
- `cleanZeroMarkupLeak === true`（洁净稿 `.tex` 源码 0 处残留 `\apsrev`、`apsrevblock`、`revisionblue` 或标蓝哨兵块）；
- **`tokenIdentical === true` 且 `contentDivergence: []`**（标蓝稿机械剥除蓝色标记后与洁净稿 **100% 词法 token 恒等**，内层 `\authorcheck{...}` 与数学符号 100% 完整保留）；
- `syntaxHazards: []`（`MH-1..MH-8` 八大防爆语法隐患清零）；核对 `pageCountMatch` 与洁净/标蓝页数。

### 检验 E2 — 三份 `.log` `log-audit` 全绿与终稿页码回信复验
1. 分别对 ① 洁净修改稿 `work/07-latex/pass-b/build/<mainStem>.log`、②（`review` 模式）标蓝对比稿 `work/07-latex/pass-marked/build/<mainStem>.log`、③（`review` 模式）XeLaTeX 审稿回信 `work/07-latex/response-letter/build/response-to-reviewers.log` 运行 `log-audit`：确认**全部三份日志 `ok: true`**（0 `latexErrors`、0 `undefinedCitations/References`、0 `missingFiles`、0 `floatIssues`、0 `packageConflicts`、`Overfull <= 3.0pt`）；
2. 在 `review` 模式下，带真实编译日志 `--revised-log work/07-latex/pass-b/build/<mainStem>.log` 对导出的净室回信复跑 `response-letter-lint`，硬核验 `RL-9`（`revisedexcerpt` 与导出洁净 `.tex` 逐字一致）与 `RL-10`（引用页码未超终稿总页数、零 `??` 断链）全绿。

### 检验 E3 — `.cls/.sty/.bst` 与 `response-template.sty` SHA-256 防篡改及零垃圾核验
1. 对照 `work/09-revisions/baseline/working-copy-sha256.json` 逐文件计算导出成品 `deliverables/<lockedRevisionFolderName>/` 下所有 `.cls/.sty/.bst` 的字节级 SHA-256，确认 **100% 恒等未篡改**；
2. （`review` 模式）独立计算 `deliverables/<lockedRevisionFolderName>/response-to-reviewers/response-template.sty` 的 SHA-256，确认与 `work/blackboard/resources-manifest.json.response_template_sty_sha256`（或内置 `template-manifest.json.stySha256`）**100% 恒等**；
3. 确认成品目录及 `response-to-reviewers/` 下 **0 残留** `.aux/.log/.out/.bbl/.blg/.synctex.gz/.fdb_latexmk/.fls/.xdv` 与隐藏过程目录，且外层 `deliverables/revision-changelog.md` 与 `deliverables/revision-delivery.md`（双端橙色 `\authorcheck` 精确 `file:line` 分栏索引）完整无误。

### 检验 E4 — 300 DPI 成对渲染至自身 Scratch 目视终验（核心视觉门禁！）
调用 `pdf-render-pages` 以 **300 DPI** 将洁净稿 `<mainStem>_revised.pdf`、标蓝稿 `<mainStem>_marked_for_reviewers.pdf` 对应修改页，以及 `response-to-reviewers.pdf` 含表格/截图/跨页长框的关键页渲染至**你自己的会话 scratch 目录** `<appData>/brain/<conversation-id>/scratch/latex-pages/`（**严禁写进项目工作区或 `deliverables/`**）：
```bash
node "<plugin-root>/hooks/paper-tools-cli.mjs" pdf-render-pages --cwd "<project-cwd>" \
  --pdf "deliverables/<lockedRevisionFolderName>/<mainStem>_marked_for_reviewers.pdf" \
  --pages "<modified-pages>" --dpi 300 \
  --out-dir "<appData>/brain/<conversation-id>/scratch/latex-pages/marked" --pretty
```
用 `read_file` 成对目视核对以下 4 项硬指标（任一崩坏立即发 `@latex-typesetter VERDICT: REVISE`）：
1. **双色纯度与内层橙色优先级跳出**：洁净稿正文纯黑；标蓝稿新增/替换段呈标准纯蓝 `RGB(0,0,255)`，且当蓝字修改块内部包含未决 `\authorcheck{TBD: ...}` 时，内层文字以**醒目粗体深橙 `RGB(230,97,0)` 清晰跳出**（绝未被外层蓝色覆盖，也无 `[TBD: TBD: ...]` 双重前缀）！
2. **三线表与公式零崩坏**：标蓝单元格未撑裂 `booktabs` `\toprule/\midrule/\bottomrule/\cmidrule` 规则线，公式对齐与上下标无错位溢出；
3. **跨页 `tcolorbox` 100% 保蓝**：审稿回信中跨页拆断的 `response` 与 `manuscriptchange` 框在次页及后续分片内的正文与表格继续保持纯蓝 `RGB(0,0,255)`（无跨页变黑缺陷）；
4. **证据图与图题同页完整**：`\ChangeScreenshot` 与 `\ChangeFigure` 高清锐利、无缺图提示灰框，且图片与下方 `Figure` 题注严整同页、零孤立跨页断裂。
