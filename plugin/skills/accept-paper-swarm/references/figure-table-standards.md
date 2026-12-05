# 学术图表、纯正三线表与多模板兼容排版规范（Figure & Table Standards）

本手册浓缩 `paper-figure-table` 工程级规范，供 `asset-organizer`（图表格式体检与指标方向登记）、`outline-planner`（全局图表排序与宽表预分流）、`draft-writer` & `draft-checker`（三线表语义、题注分流与双模 `Mean/Std`）、`latex-typesetter` & `latex-checker`（文档类兼容、五级宽表降级与逐页 PNG 视觉巡检）按职责挂载。

路径推导约定：本文件位于 `<plugin-root>/skills/accept-paper-swarm/references/figure-table-standards.md`（向上三级为 `<plugin-root>`）。终端运行检查统一使用推导出的绝对路径：

```bash
node "<plugin-root>/hooks/paper-tools-cli.mjs" <subcommand> --cwd "<project-cwd>" [flags] --pretty
```

---

## 1. 文档类兼容矩阵、自适应 `\authorcheck` 与宏包防冲突铁律

排版前必读 `work/07-latex/venue-profile.json` 的 `venue_id`、`layout_columns`、`float_placement_syntax` 与 `preferred_subfig_package`：

| 目标文档类 / 模板族 | 浮动体放置语法 | 唯一合法子图方案（全稿三选一，严禁混载！） | 关键排雷红线（违者 `manuscript-lint` T5 / `log-audit` 阻断） |
| :--- | :--- | :--- | :--- |
| **标准顶会/顶刊类**（`neurips`, `icml`, `iclr`, `acl`, `cvpr`, `acmart`, `llncs`, `elsarticle`） | 单栏 `[!htbp]`；跨双栏 `figure*[!t]` / `table*[!t]` | `\usepackage{subcaption}`（若未预载）+ `\begin{subfigure}{0.48\linewidth}...\caption{...}\label{...}\end{subfigure}\hfill` | 严禁同时加载 `subfigure`、`subfig`、`subcaption` 中任意两个；伪代码在 `algorithm2e` 与 `algpseudocode` 中择一禁混载。 |
| **IEEE 系列**（`IEEEtran.cls`） | 单栏 `[!t]` 或 `[!htbp]`；跨双栏 `figure*[!t]` / `table*[!t]` | **强制 `\usepackage[caption=false,font=footnotesize]{subfig}`** + `\subfloat[子题]{\includegraphics[width=0.48\linewidth]{...}}\hfill` | **绝对禁止在 `IEEEtran` 中加载 `caption` 或 `subcaption` 宏包**（会破坏 IEEE 官方题注字号并触发 `Unsupported document class` 阻断错误）！ |
| **Elsevier CAS 系列**（`cas-sc.cls` 单栏 / `cas-dc.cls` 双栏） | **强制键值语法 `[pos=htbp]`**（或 `[pos=!t]`） | 优先 `subcaption`（除非模板已预载其他子图包） | 在 `cas-sc`/`cas-dc` 中写传统 `[!htbp]` 会语法失效报错；横排 `sidewaystable` 统一用 `[htbp]`。 |
| **旧模板已预载 `subfigure`** | 服从模板默认 | 沿用模板预载 `\subfigure[子题]{...}\hfill` | 不得额外叠加 `subfig` 或 `subcaption`。 |

### 1.1 零冲突自适应橙色 `\authorcheck` 导言区标准定义
为杜绝强行 `\usepackage{xcolor}` 在 `IEEEtran` / `acmart` / `elsarticle` 中引发 `Option clash for package xcolor`，`latex-typesetter` 统一在 `main.tex` 导言区宏包加载完毕后写入以下安全自适应片段：

```latex
\providecommand{\authorcheck}[1]{\textbf{[TBD: #1]}}
\makeatletter
\@ifpackageloaded{xcolor}{%
  \renewcommand{\authorcheck}[1]{\textcolor{orange}{\textbf{[TBD: #1]}}}%
}{}
\makeatother
```

- **防漂移收口**：在 `\bibliography{...}`（或附录前）按需插入 `\FloatBarrier`（`placeins`），严防浮动体漂入参考文献区；`Float too large for page` 与 `Too many unprocessed floats` 由 `log-audit` 硬拦截。
- **专项统计图按需启用**：临界差异图（CD diagram，全稿最多 2 张）、Friedman 秩、胜平负（`W/T/L`）仅在优化/演化计算且已有真实实验数据时启用，**严禁为迎合版式捏造统计检验**。

---

## 2. 纯正 `booktabs` 三线表与 `T1–T10` 确定性规则全表

| 规则码 | 硬性规范细则 | 常见翻车写法（`manuscript-lint` 直接报错或告警） |
| :--- | :--- | :--- |
| **`T1` 纯正三线表** | 仅用 `\toprule`、`\midrule`、`\bottomrule`；多级表头用 `\multicolumn{k}{c}{...}` 配**带左右修剪的 `\cmidrule(lr){a-b}`**（防相邻分组线连成一片）；数据块间用 `\midrule` 或 `\addlinespace`。 | 列格式含任何竖线 `\|`（如 `{\|l\|c\|r\|}`），或表体使用 `\hline`、`\cline`（`error`）。 |
| **`T2` 标签必在题注后** | 任何 `table*?` / `figure*?` / `sideways*` 及 `subfigure` 内，**`\label{...}` 必须紧跟在 `\caption{...}` 之后**！ | `\label` 写在 `\caption` 之前，导致正文 `\ref` 错指章节号（`error`）。 |
| **`T3` 表上短题 + 图下导读** | **范文惯例优先**；无范文默认：**Table 表题置表上**（1 句精炼名词短语点明对象与指标，公共实验设置放正文，禁在表上堆长篇结论）；**Figure 图注置图下**（自包含导读：标题句 + 模块/颜色/误差带读法 + 核心看点）。 | 把表题放在 `\end{tabular}` 下方，或把图注放在 `\includegraphics` 上方（`warning`）。 |
| **`T4` 栏宽边界与禁畸形缩放** | 双栏稿单栏浮动体宽度上限是 `\linewidth`（跨栏 `table*/figure*` 才用 `\textwidth`）；窄表保持自然宽度 `\centering`；超宽微缩只用 `adjustbox{max width=\linewidth}`。 | 双栏稿单栏 `table/figure` 写 `\textwidth` 穿栏（`error`）；套 `\resizebox{\linewidth}{!}` 把窄表放大成巨人字（`warning`）；`\resizebox{w}{h}` 高度非 `!` 拉扁字体（`error`）；把 `longtable` 装入 `table`/`resizebox`/`adjustbox` 盒子（`error`）。 |
| **`T5` 宏包与文档类兼容** | 子图宏包三选一；伪代码宏包二选一；`IEEEtran` 禁 `caption/subcaption`；`elsevier-cas` 浮动体必用 `[pos=...]`。 | 混载冲突宏包或错用浮动体位置参数（`error`）。 |
| **`T6` 零孤儿图表与顺序耦合** | 每张图、表、算法框在正文中至少被 `\ref/\cref` 引用 1 次；图表登场顺序与正文首次引用顺序一致，浮动体源码紧跟首次引用段末。 | 全稿未引用的孤儿图表（全稿扫描 `error`），或先引 `Figure 3` 再引 `Figure 1`（`warning`）。 |
| **`T7` `siunitx` 表头保护** | 用 `S[table-format=...]` 对齐小数点时，非数字文字表头必须加花括号包裹（如 `{RMSE $\downarrow$}`）。 | 在 `S` 列直接裸写字母表头导致 LaTeX 编译崩溃（`error`）。 |
| **`T8` 同列小数精度统一** | 同一数值指标列的有效小数位数或科学计数法阶数必须全列统一（如统一两位小数 `88.40`）。 | 同列混写 `88.4`、`88.42` 与 `89`（`warning`）。 |
| **`T9` 优劣箭头与防加粗标反** | 表头显式标优劣方向 `↑`（`\uparrow`）或 `↓`（`\downarrow`）；最优值 `\textbf{...}`、次优 `\underline{...}` 严格按方向核验！ | 在 `Loss ↓ / Error ↓ / RMSE ↓ / MAE ↓ / PPL ↓ / FID ↓ / Latency ↓` 列把**最大值**误加粗成最优（`warning`）！ |
| **`T10` 显著性与 `W/T/L` 守恒** | `$p$-value` 与 `Sig.`（`+/=/-`）分列；`=` / `Tie` 严禁在正文吹成“证明两方法等效”；`Win/Tie/Loss` 各行 `W + T + L` 总和必等于有效任务数。 | 各行 `W + T + L` 加总不一致（`warning`）。 |

---

## 3. 双模式 `Mean / Std` 标准代码模板与真实统计量命名

优先服从 `writing-standard.md` 从范文提取的惯例；无范文时按学科择一并**全稿严格统一**，严禁把标准误（`SE`）、`95% CI` 或 `IQR` 混标为 `Std`：

### 3.1 模式 A · AI / ML / CV / NLP 单行 `±` 制（默认推荐，紧凑防爆页）

```latex
\begin{table}[!t]
  \centering
  \caption{Node classification accuracy (\%) and inference latency on citation benchmarks.}
  \label{tab:main-results}
  \small
  \setlength{\tabcolsep}{4.2pt}
  \begin{tabular}{@{}lccc@{}}
    \toprule
    \multirow{2}{*}{Method} & \multicolumn{2}{c}{Accuracy (\%) $\uparrow$} & Latency (ms) $\downarrow$ \\
    \cmidrule(lr){2-3}
    & Cora & CiteSeer & Cora \\
    \midrule
    GCN~\citep{kipf2017semisupervised} & $81.50 \pm 0.45$ & $70.30 \pm 0.52$ & $4.80$ \\
    GAT~\citep{velickovic2018graph}    & $\underline{83.00} \pm 0.40$ & $\underline{72.50} \pm 0.48$ & $11.20$ \\
    \midrule
    \methodname{} (Ours)               & $\mathbf{85.42} \pm 0.31$ & $\mathbf{74.80} \pm 0.36$ & $\mathbf{4.35}$ \\
    \bottomrule
  \end{tabular}
\end{table}
```

### 3.2 模式 B · 演化计算 / 多基准函数科学计数法 `Mean / Std` 两行制
- 方法列用 `\multirow{2}{*}{Method}`，增设 `Stat.` 列分 `Mean` 与 `Std` 两行；跨页处 `Mean` 行尾用 `\\*` 锁死同页；**仅在 `Mean` 行加粗最优值，`Std` 行严禁加粗**：

```latex
    \midrule
    \multirow{2}{*}{CMA-ES} & Mean & $1.42\times 10^{-3}$ & $\mathbf{0.00\times 10^{0}}$ \\*
                            & Std  & $3.10\times 10^{-4}$ & $0.00\times 10^{0}$ \\
```

---

## 4. 超宽表五级优雅降级阶梯（按序尝试，严禁压成 `<7pt` 蚊子字）

1. **第 1 级 · 结构精简与主附拆表**：精简冗余表头词（保留核心名词）、用 `\makecell{...}` 折行长表头、把全表共享参数提入正文；超容量次要变体拆为“正文核心表 + 附录详表”。
2. **第 2 级 · 合规字号与列距微调**：表环境内设 `\small` 或 `\footnotesize`（**渲染视觉字号底线 `>= 7pt`，严禁 `\tiny`**）+ `\setlength{\tabcolsep}{3.5pt}`（`3.5pt–4.5pt`）+ 首末列 `@{}` 贴齐栏边。
3. **第 3 级 · 跨双栏升级**：双栏模板中 `>= 6–7` 列的主表升级为 `\begin{table*}[!t]`。
4. **第 4 级 · 安全上限微缩（仅限差几 pt 至十几 pt 时）**：使用 `\begin{adjustbox}{max width=\linewidth} ... \end{adjustbox}`（只对超宽表等比微缩，窄表保持自然原寸绝不放大，缩后字号 `>= 7pt`）。
5. **第 5 级 · 整页横排或附录跨页长表**：单页 `> 8–10` 列大表用 `\begin{sidewaystable}[htbp]`；跨多页长表放单栏附录，用 `\begin{landscape}\begin{longtable}{...}` 配齐 `\endfirsthead`、`\endhead`（含 `(continued)`）与 `\endfoot`。

---

## 5. 矢量图、无障碍双编码与 `latex-checker` 逐页 PNG 视觉巡检 8 项必查表

1. **矢量图优先与图源编辑**：架构框图、流程图、折线图、柱状图一律优先 `.pdf` / `.eps` 矢量图（位图 `>= 300 DPI`）；修改图内文字/箭头优先改绘图源脚本重导，禁在 LaTeX 内变形裁切。
2. **多子图等高对齐与共享图例**：相关小图拼为多面板（`0.48\linewidth` + `\hfill`）并共享统一图例，缩至栏宽后图内坐标与模块字号须 `>= 7pt–8pt`。
3. **`latex-checker` PNG 视觉巡检 8 项清单**：
   - ① 无公式、表格或长代码行冲出栏宽/页边距；
   - ② 无伪三线表残留竖线或粘连横线；
   - ③ 折线图/框图放大无位图马赛克锯齿，图内字号清晰可读（`>= 7pt`）；
   - ④ **无障碍双编码**：多曲线图同时具备**颜色 + 线型（实/虚/点划）或 Marker（`o/s/^/*`）**，黑白打印可辨；
   - ⑤ **跨图一致性**：本文方法（`Ours`）在全稿所有图中的颜色、线型与 Marker 100% 一致；
   - ⑥ 坐标轴带物理/百分比单位，对数轴（log-scale）仅含严格正值，误差阴影带注明 `SD` / `SE` / `95% CI`；
   - ⑦ 核对 `↓` 越小越优列最优加粗未标反，`Mean/Std` 两行未跨页撕裂，无浮动体漂入 References；
   - ⑧ **图文四方一致性**：`{页面 PNG, Caption, 公式/伪代码, 正文引用段}` 的符号、上下标、箭头流向与数值 100% 吻合。

---

## 6. 多模板高频浮动体与超宽/跨页表标准 LaTeX 速查模板

### 6.1 `IEEEtran` 双子图共享图例模板（严禁加载 `subcaption`）

```latex
% 导言区：\usepackage[caption=false,font=footnotesize]{subfig}
\begin{figure}[!t]
  \centering
  \subfloat[Sensitivity to temperature $\tau$ on Cora.]{\includegraphics[width=0.48\linewidth]{figures/sens_tau.pdf}\label{fig:sens-a}}\hfill
  \subfloat[Peak GPU memory vs.\ sequence length.]{\includegraphics[width=0.48\linewidth]{figures/mem_scale.pdf}\label{fig:sens-b}}
  \caption{Hyperparameter sensitivity and memory scaling of \methodname{} (solid blue circles) versus GAT (dashed orange squares). Shaded bands denote $\pm 1$ SD over $5$ seeds.}
  \label{fig:sensitivity}
\end{figure}
```

### 6.2 `elsevier-cas` 浮动体语法与第 4 级 `adjustbox` 安全微缩模板

```latex
% Elsevier cas-sc / cas-dc 必须用 [pos=htbp]；微超栏宽用 adjustbox max width（窄表不放大！）
\begin{table}[pos=htbp]
  \centering
  \caption{Ablation study of architectural components on inductive benchmarks.}
  \label{tab:ablation}
  \footnotesize
  \begin{adjustbox}{max width=\linewidth}
    \begin{tabular}{@{}lcccc@{}}
      \toprule
      Variant & PPI (Micro-F1 $\uparrow$) & Flickr (Acc $\uparrow$) & Peak VRAM (GB) $\downarrow$ & Time/Epoch (s) $\downarrow$ \\
      \midrule
      Full \methodname{}          & $\mathbf{98.64 \pm 0.08}$ & $\mathbf{53.90 \pm 0.19}$ & $6.4$ & $1.82$ \\
      w/o Spectral Gate           & $97.10 \pm 0.14$          & $52.15 \pm 0.25$          & $\mathbf{5.9}$ & $\mathbf{1.65}$ \\
      w/o Stop-Gradient ($\operatorname{sg}$) & $94.20 \pm 0.62$ & $49.80 \pm 0.71$          & $7.8$ & $2.10$ \\
      \bottomrule
    \end{tabular}
  \end{adjustbox}
\end{table}
```

### 6.3 第 5 级单栏附录跨页 `landscape + longtable` 标准骨架（严禁套入 `table` 或 `resizebox`）

```latex
\begin{landscape}
\small
\begin{longtable}{@{}lrrrrrr@{}}
  \caption{Per-benchmark full breakdown across $30$ optimization functions.}
  \label{tab:full-suite} \\
  \toprule
  Function & Baseline A & Baseline B & Baseline C & Baseline D & Baseline E & \methodname{} \\
  \midrule
  \endfirsthead
  \multicolumn{7}{l}{\tablename~\thetable\ (continued)} \\
  \toprule
  Function & Baseline A & Baseline B & Baseline C & Baseline D & Baseline E & \methodname{} \\
  \midrule
  \endhead
  \midrule
  \multicolumn{7}{r}{\footnotesize Continued on next page} \\
  \endfoot
  \bottomrule
  \endlastfoot
  $F_1$ & $1.20\times 10^{-2}$ & $8.40\times 10^{-3}$ & $5.10\times 10^{-3}$ & $3.20\times 10^{-3}$ & $1.90\times 10^{-3}$ & $\mathbf{4.50\times 10^{-4}}$ \\
\end{longtable}
\end{landscape}
```

