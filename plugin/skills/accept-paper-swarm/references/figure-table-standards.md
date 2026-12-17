# 学术图表、极简零括号标题、纯净三线表与多模板几何排版规范（Figure & Table Standards · v1.6.0）

本手册为全集群图表与生产排版**唯一真值源**（默认覆盖**模式 A 写新稿 + 模式 E 改论文**、**主稿 + 《补充材料 / 独立附录》**），供 `asset-organizer`、`outline-planner`、`critic-checker`、`draft-writer`、`draft-checker`、`paper-reviser`、`revision-checker`、`latex-typesetter` 与 `latex-checker` 挂载遵循。

路径推导约定：本文件位于 `<plugin-root>/skills/accept-paper-swarm/references/figure-table-standards.md`（向上三级为 `<plugin-root>`）。终端运行检查统一使用推导出的绝对路径：

```bash
node "<plugin-root>/hooks/paper-tools-cli.mjs" <subcommand> --cwd "<project-cwd>" [flags] --pretty
```

---

## 1. 文档类兼容矩阵、自适应 `\authorcheck` 与剥离草稿留白开关铁律

排版前必读 `work/07-latex/venue-profile.json`（及模式 E 的 `work/09-revisions/baseline/baseline-profile.json`）中的 `venue_id`、`layout_columns`、`captionAlignmentMode`、`float_placement_syntax` 与 `preferred_subfig_package`：

| 目标文档类 / 模板族 | 表题默认对齐与表格宽度契约 | 浮动体放置语法 | 唯一合法子图方案（全稿三选一，禁混载！） | 关键排雷红线（违者 `manuscript-lint` T5/T12 或 `log-audit` 阻断） |
| :--- | :--- | :--- | :--- | :--- |
| **Elsevier CAS 系列**<br>（`cas-sc.cls` 单栏 / `cas-dc.cls` 双栏） | **表题左对齐** → 独立表统一满宽 `tabularx{\textwidth}` 或 `tabular*{\textwidth}{@{\extracolsep{\fill}}...@{}}`（双栏单栏位用 `\linewidth`），**左右边线齐平 `|dx| <= 1.0 pt`** | **强制键值语法 `[pos=htbp]`**（或 `[pos=!t]`） | 优先 `subcaption`（除非模板已预载其他子图包） | 在 `cas-sc`/`cas-dc` 中写传统 `[!htbp]` 会失效报错；横排 `sidewaystable` 用 `[htbp]`；**生产编译必设 `\inlinefloatsfalse` 剥离草稿留白**。 |
| **IEEE 系列**<br>（`IEEEtran.cls`） | **表题居中** → 窄表保持自然宽度 `\centering` 居中，绝不强拉大空白或暴力缩窄 | 单栏 `[!t]` 或 `[!htbp]`；跨双栏 `figure*[!t]` / `table*[!t]` | **强制 `\usepackage[caption=false,font=footnotesize]{subfig}`** + `\subfloat[子题]{...}\hfill` | **绝对禁止在 `IEEEtran` 中加载 `caption` 或 `subcaption` 宏包**（破坏官方题注样式并报错）！ |
| **标准顶会/顶刊类**<br>（`neurips`, `icml`, `iclr`, `acl`, `cvpr`, `acmart`, `llncs`, `elsarticle`） | 按模板 `captionAlignmentMode` 自适应：左对齐模板满宽齐边（`dx = 0`），居中模板自然 `\centering` | 单栏 `[!htbp]`；跨双栏 `figure*[!t]` / `table*[!t]` | `\usepackage{subcaption}`（若未预载）+ `\begin{subfigure}{0.48\linewidth}...\end{subfigure}\hfill` | 严禁混载 `subfigure`、`subfig`、`subcaption` 中任意两个；伪代码在 `algorithm2e` 与 `algpseudocode` 中严格择一。 |

### 1.1 生产编译剥离草稿浮动留白开关（`T12_draft_float_lock_toggle`）
- **彻底消除页面下半部大片空白**：正式生产编译（Mode A Pass B / Mode E Wave 4）必须自动检查并关闭原稿遗留的草稿态强制固定浮动开关——若导言区存在 `\inlinefloatstrue`，立即切换为 **`\inlinefloatsfalse`**；移除未关闭的 `\usepackage{endfloat}`；严禁全稿连续使用 `>= 4` 个强制 `[H]` 锁死浮动体（统一改为 `[!htbp]` 或 Elsevier `[pos=htbp]`，并在 `\bibliography{...}` 或附录前配 `\FloatBarrier` 防浮动体漂入参考文献区）。

### 1.2 零冲突自适应深橙 `\authorcheck` 导言区标准定义
为杜绝强行 `\usepackage{xcolor}` 引发 `Option clash for package xcolor`，`latex-typesetter` 在导言区宏包加载完毕后采用自适应定义（模式 E 配合 `\ifAPSInAuthorCheck` 锁定深橙 `RGB(230,97,0)` 且渲染单层 `[#1]` 防双重 `TBD:`）：

```latex
\providecommand{\authorcheck}[1]{\textbf{[#1]}}
\makeatletter
\@ifpackageloaded{xcolor}{%
  \definecolor{APSAuthorOrange}{RGB}{230,97,0}%
  \renewcommand{\authorcheck}[1]{\textcolor{APSAuthorOrange}{\textbf{[#1]}}}%
}{}
\makeatother
```

---

## 2. 极简图表标题（Caption）与正文无冗余衔接硬标准（`T3_caption_conciseness`）

1. **单句精炼名词短语（彻底废除多句长导读图题旧教条！）**：
   - 主稿与《补充材料》的所有图题（Figure `\caption`）和表题（Table `\caption`）统一**只写 1 句精炼的名词短语**，准确点明展示对象与核心对比维度即可；
   - **绝对禁止**在 `\caption{...}` 中写第二句实验参数解释、特殊取值说明、颜色/线型/阴影带读法或实验结论（`>= 2` 句直接触发 `T3_caption_conciseness:error` 硬阻断）。
2. **默认零圆括号 `()`、零方括号 `[]`、零引文 `\cite*`**：
   - 全部 `\caption{...}` 在数学模式外默认必须满足：**0 个圆括号 `(...)`、0 个方括号 `[...]`、0 个 `\cite*`（`\cite`/`\citep`/`\citet`）**，表题也不写 `(%)` 或 `(ms)` 括号单位；
   - *唯一模板豁免开关*：仅当某特定期刊官方投稿指南硬性要求在主图题内标注 `(a)` `(b)` 子图序号时，才允许显式开启 `--allow-caption-parens`（或在 `venue-profile.json` 中设 `captionRequiresSubfigParens: true`），此时**仅精准豁免纯子图序号 `(a)`、`((a)--(d))`**，任何统计数据括号、`[...]`、`\cite*` 与多句赘述照常硬拦截！
3. **细节入正文、禁孤立单句表导语、禁机械复读标题**：
   - 实验超参设置、子图 `(a)` `(b)` 逐面板读法、误差阴影带口径（如 `$\pm 1$ SD over five seeds`）与机制归因全部自然融入正文分析段落；
   - **严禁孤立一句话导语段**：禁止在正文单起一段仅写 `Table 6 reports the ablation study results.`；
   - **严禁复读标题**：禁止把 `\caption` 原句在正文段落开头再照抄一遍。

```latex
% ❌ BAD（旧版多句长导读图题 + 塞圆括号线型/单位 + 塞引文 -> T3_caption_conciseness 直接阻断）：
% \caption{Convergence profiles (mean $\pm$ std, \%) compared with \citet{smith2024} (dashed blue). Shaded bands denote $1$ SD over $30$ runs.}

% ✅ GOOD（单句精炼名词短语，0 圆括号、0 方括号、0 引文；线型与误差带读法自然融入正文）：
\caption{Convergence trajectories and runtime scaling across high-dimensional benchmark functions.}
\label{fig:convergence}
```

---

## 3. 纯净 `booktabs` 三线表、`T1–T12` 确定性规则与复合格拆列范式

### 3.1 `T1–T12` 机器门禁全表

| 规则码 | 硬性规范细则 | 违规阻断写法（`manuscript-lint` / `log-audit --pdf` 拦截） |
| :--- | :--- | :--- |
| **`T1` 纯正三线表** | 仅用 `\toprule`、`\midrule`、`\bottomrule`；多级分组表头用 `\multicolumn{k}{c}{...}` 配左右修剪 `\cmidrule(lr){a-b}`。 | 列格式含竖线 `\|`（如 `{\|l\|c\|}`）或使用 `\hline`、`\cline`（`error`）。 |
| **`T2` 标签必在题注后** | 任何浮动体及子图内，**`\label{...}` 必须紧跟在 `\caption{...}` 之后**。 | `\label` 置于 `\caption` 之前导致交叉引用错指节号（`error`）。 |
| **`T3` 单句零括号题注** | Table 表题置表上、Figure 图题置图下；**单句名词短语，0 `()`、0 `[]`、0 `\cite*`**。 | 题注含 `(...)`、`[...]`、`\cite*` 或 `>= 2` 句长篇导读（`error`）。 |
| **`T4` 封杀 `<6.2pt` 缩表** | 双栏单栏位上限 `\linewidth`；**静态预估与 PDF 实测表格有效字号硬底线 `>= 6.2 pt`**；禁 `\tiny`。 | 表格用 `\tiny`/`\scriptscriptstyle` 或 `\resizebox` 强缩宽表致有效字号 **`< 6.2 pt`**（`T4_extreme_tabular_resizebox:error` 硬阻断！）。 |
| **`T5` 宏包与文档类兼容** | 子图宏包三选一；伪代码二选一；`IEEEtran` 禁 `caption/subcaption`；`cas-sc`/`cas-dc` 必用 `[pos=...]`。 | 混载冲突宏包或错用浮动体位置语法（`error`）。 |
| **`T6` 零孤儿图表与顺序** | 每张图、表、算法框在正文中至少被 `\ref/\cref` 引用 1 次，登场顺序与首次引用顺序一致。 | 未被引用的孤儿图表（`error`）或编号乱序登场（`warning`）。 |
| **`T7` `siunitx` 表头保护** | `S[table-format=...]` 数值对齐列中，非数字表头必须用 `{...}` 包裹（如 `{RMSE / mV $\downarrow$}`）。 | 在 `S` 列裸写文字表头导致编译崩溃（`error`）。 |
| **`T8` 同列小数精度统一** | 同一指标列的有效小数位数或科学计数法阶数必须全列统一（如统一 `85.42`）。 | 同列混写 `85.4`、`85.42` 与 `86`（`warning`）。 |
| **`T9` 优劣箭头与防标反** | 表头标明 `$\uparrow$` 或 `$\downarrow$`；最优值 `\textbf{...}` / `\mathbf{...}` 严格按优劣方向核验。 | 在 `Error / RMSE / Loss / Time` $\downarrow$ 列把最大值误加粗（`warning`）。 |
| **`T10` 显著性与 `W/T/L`** | 显著性符号用 `$+$ / $-$ / $\approx$`，胜平负汇总列写纯三元数 `24/4/2`，各行 `W+T+L` 总和守恒。 | 各行 `W+T+L` 加总不等或把 `$\approx$` 吹成“证明两方法数学等价”（`warning`）。 |
| **`T11` 表内零括号与拆列** | **表内 0 `()` / `[]` 文字备注**；**复合格拆为双层纯数字子列**；**表头单位用 `/ A`、`/ \mu s`、`/ \%` 去括号**。 | 单元格含 `[#1 tie]`、`(tied #1)`、`(*default)`、`(default)`、`(Ours)`，表头含 `(ms)`/`(%)`，或混装格 `10.4 (7.7%)`（`error`）。 |
| **`T12` 禁草稿浮动锁留白** | 生产编译设 `\inlinefloatsfalse`，采用 `[!htbp]` / `[pos=htbp]` + `\FloatBarrier`。 | 遗留 `\inlinefloatstrue`、`endfloat` 或连串 `>= 4` 个 `[H]` 造成半页大白块（`--strict-submission` 下 `error`）。 |

### 3.2 复合格拆双纯数子列、表内零括号备注与除号单位 Before vs. After

- **综述对比表精炼准则**：围绕审稿人关心的核心科学维度精选代表算法入表（其余同类文献在正文分组引用，保证 **0 文献丢失**）；方法列已带 `\cite` 时不再单设冗余 `Year` 列；每格使用统一标准短词控制在 **1 行内零折行**；遇闭源付费墙查不到原文复杂度/机制细节时**严禁猜测填表**，必标 `UNVERIFIABLE` 上报 Option-HITL。

```latex
% ❌ BAD（题注带括号单位、表头带 (μs)/(%) 括号、方法名塞 (default)/(Ours)、数据格塞 10.4 (7.7%) 复合格与 [#1 tie] 批注）：
% \caption{Runtime breakdown (\mu s) and share (\%) across modules.}
% Method & Screening (\mu s) & Total (\mu s) \\
% BaselineA (default) & 10.4 (7.7\%) & 135.2 [#1 tie] \\
% \methodname{} (Ours) & \textbf{6.8 (5.9\%)} & \textbf{115.3} (tied #1) \\

% ✅ GOOD（单句 0 括号题注 + 表头 / μs 与 / % 去括号 + 复合格拆为双层纯数字子列 + 0 文字括号备注）：
\begin{table}[!htbp]
  \centering
  \caption{Module-level runtime breakdown and relative overhead across benchmark suites.}
  \label{tab:runtime-breakdown}
  \small
  \begin{tabular}{@{}lrrrr@{}}
    \toprule
    \multirow{2}{*}{Method} & \multicolumn{2}{c}{Pre-screening Stage} & \multicolumn{2}{c}{End-to-End Solve} \\
    \cmidrule(lr){2-3} \cmidrule(lr){4-5}
    & Time / $\mu\mathrm{s}$ $\downarrow$ & Share / \% & Time / $\mu\mathrm{s}$ $\downarrow$ & Speedup / $\times$ $\uparrow$ \\
    \midrule
    DE-Surrogate~\citep{ baseline2023 } & $10.4$ & $7.7$ & $135.2$ & $1.00$ \\
    PSO-Refine~\citep{ baseline2024 }   & $9.1$  & $7.1$ & $128.4$ & $1.05$ \\
    \midrule
    \methodname{}                       & $\mathbf{6.8}$ & $5.9$ & $\mathbf{115.3}$ & $\mathbf{1.17}$ \\
    \bottomrule
  \end{tabular}
\end{table}
```

*(补充：AI/ML 单行 `$85.42 \pm 0.31$` 制与演化计算 `\multirow{2}{*}{Method}` + `Mean / Std` 两行制继续按领域惯例统一选用，仅在最优均值处加粗，`Std` 行绝不加粗，方法列统一写纯净方法名 `\methodname{}` 而不写 `(Ours)` 括号后缀。)*

---

## 4. 超宽表合规排版阶梯（彻底封杀 `< 6.2 pt` 暴力 `\resizebox` 蚊子字）

所有表格渲染后的物理有效字号硬底线为 **`>= 6.2 pt`**（推荐常规目标 `7.5 pt–9.0 pt`）。遇到多列宽表时严格按以下阶梯处理，**严禁一上来套 `\resizebox{\textwidth}{!}` 硬压过关**：

1. **第 1 级 · 去括号瘦身与自动折行**：剥离表头括号单位为 `/ A`、剔除表内全部文字备注，使用 `tabularx` 的自适应列（`>{\raggedright\arraybackslash}X`）让长短语自然折行。
2. **第 2 级 · 合规字号与列距微调**：表内设 `\small` 或 `\footnotesize`（严禁 `\tiny`）+ `\setlength{\tabcolsep}{3.5pt}` + 首末列 `@{}` 贴齐版芯边界。
3. **第 3 级 · 跨双栏升级或安全微缩**：双栏稿 `>= 6` 列表升级为 `\begin{table*}[!t]`；仅当自然表宽微超版芯几 pt 至十几 pt、且缩放后实测字号仍稳超 `>= 6.2 pt`（理想 `>= 7.0 pt`）时，才允许用 `\begin{adjustbox}{max width=\linewidth}...\end{adjustbox}` 微幅限宽（窄表绝不放大）。
4. **第 4 级 · 主附拆表、横排长表或触发 Option-HITL**：若列数过多导致不缩到 `< 6.2 pt` 就放不下，必须拆分为“正文核心指标表 + 《补充材料》/单栏 `landscape + longtable` 全量详表”（`longtable` 严禁套入 `table`/`resizebox`/`adjustbox`），或上报 **Option-HITL（冲突 ③）** 给带 `(Recommended)` 的 A/B/C 选项请作者拍板删哪列！

---

## 5. 多模板几何边界对齐（`dx = 0` / `dy = 0`）标准 LaTeX 代码模板

### 5.1 表题左对齐模板（Elsevier `cas-sc` 等）：满宽齐边 `dx = 0`（`|dx| <= 1.0 pt`）

表题左对齐的单栏/双栏模板中，若独立表写成窄 `tabular` 居中，会导致表题贴左边距而表格悬在中间形成丑陋阶梯错位。**独立表必须采用满宽 `tabularx{\textwidth}` 或 `tabular*{\textwidth}{@{\extracolsep{\fill}}...@{}}`**（双栏单栏位将 `\textwidth` 换为 `\linewidth`），使 `\toprule` 左右端点与左对齐表题及正文页边距 100% 严丝合缝（`dx = 0`）：

```latex
% 方案 A（推荐含文本对比列）：Elsevier cas-sc 满宽 tabularx{\textwidth}，左右外边线与表题 100% 齐平 (dx = 0)
\begin{table}[pos=htbp]
  \caption{Structural comparison of representative optimization frameworks across four criteria.}
  \label{tab:lit-comparison}
  \footnotesize
  \begin{tabularx}{\textwidth}{@{}l >{\raggedright\arraybackslash}X c c r@{}}
    \toprule
    Method & Surrogate Coupling Mechanism & Screening Complexity & Bound Guarantee & Budget / FEs \\
    \midrule
    SAEA-Local~\citep{refA2022} & Local radial basis interpolation & $\mathcal{O}(N d^2)$ & No  & $5000$ \\
    GlobalGP~\citep{refB2023}   & Full kriging covariance update   & $\mathcal{O}(N^3)$   & Yes & $3000$ \\
    \methodname{}               & Dual-stage subspace pre-screen   & $\mathcal{O}(N d)$   & Yes & $3000$ \\
    \bottomrule
  \end{tabularx}
\end{table}

% 方案 B（推荐纯数值列）：Elsevier cas-sc 满宽 tabular*{\textwidth}{@{\extracolsep{\fill}}...} (dx = 0)
\begin{table}[pos=htbp]
  \caption{Parameter extraction error and execution time across three photovoltaic module models.}
  \label{tab:pv-accuracy}
  \small
  \setlength{\tabcolsep}{0pt}
  \begin{tabular*}{\textwidth}{@{\extracolsep{\fill}}lrrrr@{}}
    \toprule
    Algorithm & RMSE / A $\downarrow$ & MAE / A $\downarrow$ & Time / ms $\downarrow$ & W/T/L \\
    \midrule
    ABC-DE~\citep{refC2021} & $9.86\times 10^{-4}$ & $8.12\times 10^{-4}$ & $42.5$ & $21/6/3$ \\
    \methodname{}           & $\mathbf{7.73\times 10^{-4}}$ & $\mathbf{6.45\times 10^{-4}}$ & $\mathbf{18.4}$ & --- \\
    \bottomrule
  \end{tabular*}
\end{table}
```

### 5.2 表题居中模板（`IEEEtran` 等）：窄表自然 `\centering` + `\subfloat` 双子图

```latex
% IEEEtran 表题天生居中：窄表保持自然宽度 \centering，严禁强拉 @{\extracolsep{\fill}} 造成列间大白洞
\begin{table}[!t]
  \centering
  \caption{Classification accuracy and peak memory on citation graph benchmarks.}
  \label{tab:ieee-clean}
  \footnotesize
  \setlength{\tabcolsep}{4.5pt}
  \begin{tabular}{@{}lccc@{}}
    \toprule
    Method & Cora / \% $\uparrow$ & CiteSeer / \% $\uparrow$ & VRAM / GB $\downarrow$ \\
    \midrule
    GCN~\cite{kipf2017semisupervised} & $81.50 \pm 0.45$ & $70.30 \pm 0.52$ & $1.8$ \\
    \methodname{}                     & $\mathbf{85.42} \pm 0.31$ & $\mathbf{74.80} \pm 0.36$ & $\mathbf{1.6}$ \\
    \bottomrule
  \end{tabular}
\end{table}

% IEEEtran 双子图（导言区：\usepackage[caption=false,font=footnotesize]{subfig}，严禁加载 subcaption！）
\begin{figure}[!t]
  \centering
  \subfloat[Temperature sensitivity]{\includegraphics[width=0.48\linewidth]{figures/sens_tau.pdf}\label{fig:sens-a}}\hfill
  \subfloat[Memory scaling]{\includegraphics[width=0.48\linewidth]{figures/mem_scale.pdf}\label{fig:sens-b}}
  \caption{Hyperparameter sensitivity and peak memory scaling across sequence lengths.}
  \label{fig:sensitivity}
\end{figure}
```

### 5.3 并排双表等高顶线对齐模板：顶线完全水平共线 `dy = 0`（`|dy| <= 0.5 pt`）

当两个紧凑小表左右并排放置时，若一侧标题 1 行、另一侧标题折成 2 行或使用默认 `[c]` 垂直居中，会导致两侧 `\toprule` 高低错位（`dy != 0`）。**必须统一使用顶对齐 `\begin{minipage}[t]{0.48\textwidth}` + 等高单行精炼 `\caption`**：

```latex
\begin{table*}[!t]
  \begin{minipage}[t]{0.48\textwidth}
    \caption{Wilcoxon signed-rank summary at $D = 30$.}
    \label{tab:wilcoxon-30d}
    \footnotesize
    \setlength{\tabcolsep}{0pt}
    \begin{tabular*}{\linewidth}{@{\extracolsep{\fill}}lccc@{}}
      \toprule
      Pairwise Comparison & $R^+$ & $R^-$ & $p$-value \\
      \midrule
      \methodname{} vs.\ Alg-A & $435.0$ & $30.0$ & $1.8\times 10^{-5}$ \\
      \methodname{} vs.\ Alg-B & $412.5$ & $52.5$ & $6.4\times 10^{-5}$ \\
      \bottomrule
    \end{tabular*}
  \end{minipage}\hfill
  \begin{minipage}[t]{0.48\textwidth}
    \caption{Wilcoxon signed-rank summary at $D = 50$.}
    \label{tab:wilcoxon-50d}
    \footnotesize
    \setlength{\tabcolsep}{0pt}
    \begin{tabular*}{\linewidth}{@{\extracolsep{\fill}}lccc@{}}
      \toprule
      Pairwise Comparison & $R^+$ & $R^-$ & $p$-value \\
      \midrule
      \methodname{} vs.\ Alg-A & $451.0$ & $14.0$ & $3.7\times 10^{-6}$ \\
      \methodname{} vs.\ Alg-B & $428.0$ & $37.0$ & $2.5\times 10^{-5}$ \\
      \bottomrule
    \end{tabular*}
  \end{minipage}
\end{table*}
```

---

## 6. 矢量图 `Type3 = 0`、多子图饱满宽度与 PDF 物理几何实测清单

1. **矢量图零 Type3 位图字体（`Type3 = 0` 硬红线）**：
   - 架构图、折线图、箱线图、热力图一律优先导出 `.pdf` 矢量图（高密散点位图 `>= 300 DPI`）；
   - Matplotlib / Seaborn 绘图脚本必须显式设置 `matplotlib.rcParams['pdf.fonttype'] = 42` 与 `ps.fonttype = 42`（嵌入 TrueType/Type1 轮廓字体），严禁生成 `/Subtype /Type3` 位图字体（出版商系统直接拒收，`log-audit --pdf` 自动扫描阻断）。
2. **多子图饱满排布与返修图宽零缩水守恒（`M9_figure_width_shrinkage`）**：
   - 多面板网格大图（如 $2\times 3$ 收敛曲线、多数据集箱线图、全局架构框图）统一按 **`0.85–1.00\textwidth`**（单栏局部图 `0.90–1.00\linewidth`）饱满排布，确保坐标轴刻度与图例字号渲染后清晰可读；
   - 返修模式（Mode E）下，任何插图的归一化宽度比相对 `baseline-profile.json` 原稿基线**严禁无故缩小超过 `0.05`**（绝不把原稿 `0.95\textwidth` 大图缩成 `0.70\textwidth` 小邮票）。
3. **`latex-checker` 程序物理实测 + 300 DPI PNG 视觉巡检必过门禁**：
   - 运行 `node "<plugin-root>/hooks/paper-tools-cli.mjs" log-audit --cwd "<project-cwd>" --log <build.log> --pdf <compiled.pdf> --min-table-font-pt 6.2 --strict-geometry --pretty`，确认 **`type3FontCount === 0`**、**全部表格最小有效字号 `>= 6.2 pt`**、**左对齐偏差 `|dx| <= 1.0 pt`**、**并排双表顶线偏差 `|dy| <= 0.5 pt`**、`Overfull \hbox <= 3.0 pt`；
   - 渲染 300 DPI PNG 逐页核查：无页面下半部异常草稿大白块、无超栏压字、多曲线具备“颜色 + 线型/Marker”无障碍双编码且 `Ours` 跨图配色一致、`↓` 列最优加粗零标反、`{页面 PNG, Caption, 公式/伪代码, 正文}` 四方符号数值 100% 吻合。
