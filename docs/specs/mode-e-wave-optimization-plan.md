# `accept-paper-swarm` 完整通用优化与实施方案（定稿待确认版）

## 一、先锁死不变的底座（改任何代码都不能破坏的 3 条红线）
1. **既定交付物与格式 100% 不变**：
   - 原论文目录全程 **100% 物理只读**（0 字节改动）；
   - 净室成品区 `deliverables/` 原定输出结构完全保留：洁净修改稿 PDF 与源码、纯蓝 `RGB(0,0,255)` 标记对比稿 PDF、**审稿回信双格式（`response-to-reviewers/*.tex` 可独立编译工程 + `response-to-reviewers.pdf` + 同源 `response-to-reviewers.md`）**、配套《Supplementary Material》（若项目存在）、`revision-changelog.md` 与 `revision-delivery.md`。
2. **角色编制与零外部依赖不变**：
   - 严格维持 **`1 总控 + 18 专职角色`** 零膨胀（不新增与其它插件冲突的角色名）；
   - 纯 Node.js `>= 20` 标准库实现，零外部 NPM / Python 运行时依赖，17 个既有 CLI 子命令保持向后兼容。
3. **跨学科、跨期刊 100% 通用**：
   - 所有规则面向全部理工/计算机/工程学术论文与主流模板（Elsevier、IEEE、ACM、NeurIPS/ICLR/ICML、CVPR、Springer 等），不硬编码单篇论文的词数或专题词。

---

## 二、全局默认硬标准：标点符号、极简图表标题与纯净表格规范
> **适用范围**：写新论文（模式 A）与改论文（模式 E）、主稿与《补充材料 / 独立附录》**默认全开、一视同仁**。

### 2.1 正文标点符号标准（严禁拿括号等符号当“偷懒塞内容的筐”）
| 符号类别 | 禁止写法（`manuscript-lint` 自动拦截） | 标准论文写法（默认硬要求） | 唯一允许保留的场景 |
| :--- | :--- | :--- | :--- |
| **圆括号 `(...)`** | 在正文里用括号塞实验数值、排名、均值±标准差、`W/T/L`、`$p$` 值、百分比、区间、算式（如 `(rank 2.45, p < 0.01)`、`(3+3+1=7)`）或连环 `(e.g., ...)` 补充描述 | 全部改用多样化的英文学术从句平实直述（如 `with`, `at`, `yielding`, `recording`, `spanning`, `for instance`），注意变换句式避免单调重复 | **仅限 3 处**：① 数学公式参数与代数分组 `$f(x)$`；② 标准公式/子图交叉引用 `Eq.~(12)`、`Figure~10(a)`；③ 全稿唯一首次英文缩写定义 `(FEs)`（摘要与正文各独立最多首展 1 次） |
| **方括号 `[...]`** | 在散文正文或表格里用方括号写置信区间 `CI [-0.32, +0.49]` 或文字备注 `[tie]`（易与文献引用 `[12]` 混淆） | 区间在正文和表格中统一写为 `from -0.32 to +0.49` 或 `-0.32 to +0.49` | 仅限 `\cite` 文献引用号与纯数学定义域 `$z \in [0, 1]^D$` |
| **斜杠 `/`、破折号 `—`、冒号 `:`** | 用斜杠偷懒拼词 `exploration/exploitation`、`generation/selection`；散文用长破折号 `---` 插话；用 `短标签：一句话` 写清单体 | 用规范连词写出完整短语 `exploration and exploitation`；用从句替代破折号插话 | 固定公认缩写（如 `W/T/L`、`I/O`）除外 |
| **连字符 `-` vs 短横 `--`** | 全稿混用单连字符 `I-V` 和双连字符 `I--V`、混用名词 `Track 1` 与定语 `Track-1` | **全稿严格统一**：复合定语用单连字符 `-`（`1-NN`, `pre-screening`, `Track-1 operator`）；数值区间、对偶物理量与双人姓氏一律用双连字符 `--`（`10--30`, `I--V`, `Vargha--Delaney`） | 数学减号用 `$-$` |

### 2.2 图和表标题（Caption）标准（单句极简、零括号、不与正文重复）
1. **一句话极简短标题**：所有图标题和表标题统一只写 **1 句精炼的名词短语**，点明展示对象即可；绝不在标题里写第二句参数解释、特殊取值说明或实验结论。
2. **标题零括号、零引文**：主稿与《补充材料》全部 `\caption{...}` 默认 **0 个圆括号 `()`、0 个方括号 `[]`、0 个 `\cite{...}`**（仅当某特定期刊官方模板硬性规定子图必须在主标题写 `(a)` 时才按模板豁免）。
3. **细节归正文，且零重复废话**：实验参数设置、子图 `(a)(b)` 逐项读法与趋势归因全部自然融入正文段落；严禁在正文开头写孤立的一句话表格导语（如单独一段 `Table 6 reports...`），也严禁把标题原话在正文里再抄一遍。

### 2.3 表格内容与图表版面标准（表内纯净、边界对齐、字号清晰）
1. **表内零括号文字备注**：
   - 表头、行名、数据单元格及表注中**严禁塞入 `()` 或 `[]` 描述性文字标记**（如 `[#1 tie]`、`(tied #1)`、`(full)`、`(*default)`、`none (deg.)` 全部清零，说明文字移入正文）；
   - 表格内部仅通过**最优值加粗 `\textbf{...}`**（越小越优列严防加粗最大值标反）和**规范显著性标记（`+ / - / ≈` 或独立 `W/T/L` 汇总表/列）**突出重点；
   - **复合数据自动拆列 & 单位去括号**：禁止写 `10.4 (7.7%)` 混装单元格，统一拆为两个独立的纯数字子列（如 `\mu s` 子列与 `%` 子列）；表头物理单位不用括号，统一用 `/ A`、`/ \Omega`、`/ \mu s` 等简洁写法。
2. **表格结构精简 & 彻底封杀 `\resizebox` 蚊子字**：
   - 综述对比表按审稿人真实诉求保持**精炼标准化**：精选核心代表算法（其余同类文献在正文引用，保证 0 文献丢失），删去冗余列（如已有文献引用时无需单列 `Year`），每格采用统一标准短词控制在 **1 行内零折行**；
   - **严禁用 `\resizebox` 硬缩宽表**：所有表格渲染后的实际字号硬底线 **`>= 6.2 pt`**（低于底线直接报错打回，改用 `tabularx` 自动换行或请作者确认删列）；
   - **边界严丝合缝**：表题左对齐的期刊模板（如 Elsevier `cas-sc` 单栏），独立表统一采用满宽 `tabularx{\textwidth}` 或 `tabular*{\textwidth}{@{\extracolsep{\fill}}...@{}}`，使表格左右边线与表题、正文 100% 齐平（`dx = 0`）；表题居中的模板（如 IEEE 双栏），窄表自然居中；双栏并排小表采用对称 `minipage` + 等高标题，确保左右顶线 `\toprule` 完全平齐（`dy = 0`）。
3. **插图饱满清晰 & 关闭草稿留白开关**：
   - 所有矢量图必须零 Type3 位图字体（`Type3 = 0`）；多子图网格大图（收敛图、箱线图、热力图等）按 `0.85–1.00\textwidth` 饱满排布，确保坐标轴小字清晰可读，绝不缩得比原稿还小；
   - 正式编译自动关闭原稿遗留的草稿强制固定浮动开关（如 `\inlinefloatsfalse` / `htbp` + `\FloatBarrier`），消除页面下半部大片空白。

---

## 三、去糟粕 · 取精华：全系统“删、改、增”完整清单

### 3.1 【删 · DELETE】砍掉原系统帮倒忙的 4 样糟粕
1. **删掉原手册唱反调的“长导读图题”教条**：删除 [figure-table-standards.md](file:///g:/vscode/antigravity-accept-paper-swarm/plugin/skills/accept-paper-swarm/references/figure-table-standards.md#L47) 中要求在图题里写多句读法和看点的旧规定，统一改为 §2.2 极简无括号标题标准。
2. **删掉返修模式“旧文献免检”和“禁用模拟审稿人”两处偷懒特例**：删除 [lit-researcher](file:///g:/vscode/antigravity-accept-paper-swarm/plugin/skills/accept-paper-swarm-lit-researcher/SKILL.md#L198) 仅查新增引文的局限与 [critic-checker](file:///g:/vscode/antigravity-accept-paper-swarm/plugin/skills/accept-paper-swarm-critic-checker/SKILL.md#L9) 的 `no sim-critic` 禁令——存量旧文献与新增文献同样全查，新实验入稿后同样过一轮模拟二审挑刺。
3. **删掉回信检查允许单句内写 `...` 蒙混过关的后门**：删除 [paper-tools-cli.mjs](file:///g:/vscode/antigravity-accept-paper-swarm/plugin/hooks/paper-tools-cli.mjs#L16707) `RL-9` 允许在句中用 `...` 涂抹 `\ref/\cite` 的切片豁免（仅允许显式跨段落分隔）。
4. **删掉 18 个角色 `SKILL.md` 中重复粘贴十几遍的规则细则与盲目扩写暗示**：规则枚举唯一归口至共享手册与 CLI 报错回执（给单角色提示词减重约 30%），同时删掉诱导 AI 往摘要、结论、综述表里猛塞碎数字和次要算法的水分。

### 3.2 【改 · MODIFY】把死板机制改聪明的 5 项升级
1. **自动探测挂载 `writing-standards` + 守住原稿篇幅与图片基线**：
   `revision-init` 自动扫描工作区及原稿同级/父级目录的 `writing-standards/` 并挂载；同时提取原投稿版的摘要词数、结论词数与插图宽度基线，限制返修后摘要/结论无故暴涨（默认词数包络 `±15%`）。
2. **修改范围锁升级为“实质内容锚点锁死 + 全稿术语符号放行统一”**：
   实质论点、公式推导与新增实验段落继续严格锁在审稿意见授权锚点槽内；同时在合同中增设“全稿一致性同步白名单”，允许跨全稿所有章节与《补充材料》同步统一专业术语、数学符号、角标正斜体、算法名字体、连字符、缩写首次展开位置与跨节重复铺垫回指。
3. **防撤稿核查升级为“全库文献 + 综述表全文 + 对比算法代码”三处全对账**：
   - **全库文献 1:1 核查**：原稿旧文献 + 新增文献全部核查真伪、完整作者顺序、未撤稿及正文/表格 1:1 对应性；按你指定的格式（如 Google Scholar）或原稿主导格式全库规范化并 100% 保留原引用 Key；
   - **综述表付费墙禁瞎猜**：对比表中涉及他人方法的机制、复杂度阶（`$O(\cdot)$`）、评估次数，必须由 OpenAlex / Unpaywall / Firecrawl 拿到原文全文或伪代码实据；**遇付费墙查不到全文细节时，严禁大模型凭记忆猜测填表，强制标出交你拍板**；
   - **对比基线代码算子对账**：`asset-organizer` 同步扫描实验代码里复现的对比算法（基线）算子与引文原文是否一致；凡存在工程简化或参数折算，自动生成透明披露说明写入实验设置节。
4. **`manuscript-lint` 全面补盲 + 《补充材料》同权纳管**：
   将 §2 的**正文括号塞数据拦截、方括号/斜杠滥用拦截、图表标题零括号检查、表内零括号备注检查、算法名字体（禁乱用 `\texttt`）与角标/连字符一致性检查、摘要结论防暴涨检查、禁 `<6.2pt` `\resizebox` 缩表**全部编码进 `manuscript-lint`，并对主稿与《补充材料》同步强制执行。
5. **固化“4 类冲突必先给 A/B/C 选项问你，确认后再动手”的人机协同铁律**：
   无冲突全自动推进；一旦遇到 **① 写作标准/篇幅控制与审稿要求冲突（或多审稿人意见矛盾）、② 付费墙文献细节不可达或代码与历史数据有出入、③ 宽表删哪列/精选哪几行代表算法的版式取舍、④ 模拟二审发现的逻辑追问缺口是否补强**，必须暂停并用 `ask_question` 给出带 `(Recommended)` 的清晰选项由你拍板。

### 3.3 【增 · ADD】固化实战最管用的 5 项新底座
1. **钩子级“禁止工人乱切第三方模型”硬锁**：
   将 [plugin/hooks.json](file:///g:/vscode/antigravity-accept-paper-swarm/plugin/hooks.json) 的 `PreToolUse` 匹配器扩展为 `write_file|edit_file|swarm`，在 [pre-tool-write.mjs](file:///g:/vscode/antigravity-accept-paper-swarm/plugin/hooks/pre-tool-write.mjs)（及多宿主 [hook-entry.mjs](file:///g:/vscode/antigravity-accept-paper-swarm/plugin/hooks/hook-entry.mjs)）中直接拦截非 `coordinator` 角色发起的 `swarm{action:"model"}` 调模型调用，从底层物理杜绝工人乱切 Claude 触发 429 卡死。
2. **动笔前必锁《全稿统一词典》（`consistency-lock.json`）**：
   在 Wave 1 结束、多路修稿员动笔前，由 `critic-checker` 产出全稿唯一的术语主名表、公式符号与正斜体角标映射表、正体算法名白名单、连字符规范、缩写首次展开章节表、以及公共实验环境唯一主讲节（如服务器计时环境只在实验设置节讲一次，后续小节只回指）。
3. **回信自动桥接主稿 `main.aux` 真编号 + 棘手审稿意见高情商回复模板**：
   - 预编译主稿提取 `main.aux` 中全部图表、公式、小节与参考文献真实编号注入回信构建环境，使回信 `revisedexcerpt` 原样复制正文 `.tex` 即可渲染出真实的 `Table 5`、`Eq. (20)`、`[70]`（同步产出既定 `.tex` + `response-to-reviewers.md`）；
   - `response-letter-lint` 新增拦截回信说明文字中的 `.pdf/.png/.py/.csv` 本地素材文件名、裸 BibTeX Key、裸 `\label`（如 `tab:*`）、感叹号 `!`、口语词（如 `spot-on`）及生硬拒引词（如 `declined`, `unrelated`, `off-topic`）；
   - 在 [reviewer-response-playbook.md](file:///g:/vscode/antigravity-accept-paper-swarm/plugin/skills/accept-paper-swarm/references/reviewer-response-playbook.md) 固化两类标准话术：① **超高数量清单式/宽泛审稿意见**（按主题簇归并 + 100% 保留原编号索引 + 事实偏差温和澄清 + 超界实验归入未来工作 + 零提 AI）；② **强制要求引用无关领域文献**（先诚挚致谢跨领域视角 + 借审稿人自身精简聚焦建议礼貌说明选文边界，0 收录无关文献且 0 生硬对抗词）。
4. **Wave 3 轻量只读“模拟二审审稿人挑刺”关**：
   改完稿后唤醒 1 个只读 `sim-critic` 专门审视**本轮新补的实验表与修改论点**（例如新消融表是否显得某项在半个领域掉点而未点破跨领域防崩盘折中价值、新耗时表是否未点明划算的盈亏平衡点），提炼为“保持原样 vs 补 1–2 句话最小化点睛”勾选项交你定夺。
5. **PDF 真实字号/几何对齐程序实测 + Windows 阅读器防锁死导出**：
   - 新增确定性 PDF 排版几何检查：程序实测表格最小字号（`< 6.2 pt` 直接打回）、表题与表格左边界对齐误差（`|dx| <= 1.0 pt`）、并排表顶线垂直误差（`|dy| <= 0.5 pt`）与图片 `Type3 = 0`；
   - `stage-deliverable` 写入 PDF 时自动探测 Windows 文件句柄占用锁（`EBUSY / EPERM`）：若你正在阅读器里打开旧版 PDF，绝不报错中断，100% 更新全部 `.tex/.bib/.md` 源码，同时将被锁定的最新 PDF 输出为 `<文件名>.latest.pdf` 并在报告置顶给出关闭阅读器后的一键覆盖命令。

---

## 四、重构后的 5 个 Wave 标准执行流水线（`Wave 0` → `Wave 4`）

```mermaid
flowchart TD
    IN["输入：原论文目录 + 审稿意见 + 补实验数据/新图 + 你的要求"] --> W0

    W0["Wave 0 · 自动摸底立规矩 (Coordinator + revision-init)<br/>• 锁定原稿只读快照，识别主稿与《补充材料》<br/>• 自动探测挂载 writing-standards，记录原稿摘要/结论词数与原图宽度<br/>• 开启标点去括号与简洁图表硬标准，激活钩子禁工人乱切模型锁"] --> W1

    W1["Wave 1 · 全盘查真伪 + 锁《全稿统一词典》与双层改稿合同<br/>• 文献组：新旧文献全查真伪/作者序/未撤稿/1:1对应性，综述表逐格查全文(付费墙不瞎猜)<br/>• 素材组：核准新实验数据零误差 + 核对对比算法代码与引文原文算子是否一致<br/>• 策略总师：按审稿原话精简设计对比表，生成《全稿统一词典》与双层范围合同"] --> H1

    H1{"第一次问你 (A/B/C 选择题拍板)<br/>存在规范冲突 / 付费墙待定文献 / 宽表删列取舍？"}
    H1 -- "呈现带(Recommended)选项，你一次勾选确认" --> W2
    H1 -- "无冲突自动直通" --> W2

    W2["Wave 2 · 主附分头精修 + 全稿统一合拢 + 真编号回信总装<br/>• 各章与补充材料分头改：正文数据用从句直述不堆括号，图表标题单句0括号，表内0括号备注<br/>• 脊梁合拢：守住摘要/结论原稿词数量级，按《统一词典》把全稿术语/角标/字体/过渡句改齐<br/>• 回信总装：绑定主稿 main.aux 真实编号，同步输出回信 .tex + response-to-reviewers.md"] --> W3

    W3["Wave 3 · 三路严审 + 模拟二审审稿人冷眼挑刺<br/>• 合规检查员：跑双层范围锁 + 标点括号/图表整洁度/字体一致性 lint + 回信零省略号零泄漏 lint<br/>• 盲读去AI检查员：物理隔离盲读正文与补充材料，洗净补丁腔与单调重复从句<br/>• 模拟二审审稿人(只读)：专盯新补实验表找二审潜在逻辑追问破绽"] --> H2

    H2{"第二次问你 (可选点睛拍板)<br/>模拟二审发现新数据有潜在追问漏洞？"}
    H2 -- "给'保持原样 vs 补1-2句话'勾选项，你定夺后秒改" --> W4
    H2 -- "无漏洞自动直通" --> W4

    W4["Wave 4 · 正式排版 + 程序测字号对齐 + 防阅读器锁死交付<br/>• 关掉草稿留白开关，满宽/对称对齐全部表格(严禁暴力缩出蚊子字)，饱满排布多子图，编译全套 PDF<br/>• 程序实测表格字号(>=6.2pt)、左右与顶线 0 错位、矢量图 Type3=0、剥蓝 100% 一致 + 300 DPI 巡检<br/>• 防 Windows 阅读器占用锁死，无损导出全部净室成品"]
```

---

## 五、确认后即将修改的仓库文件清单与验收门禁（照单施工表）

你确认后，我将严格按高内聚、低耦合原则对以下 **5 组文件** 执行改造并跑通全量测试：

| 模块分组 | 具体修改文件 | 具体改动内容 |
| :--- | :--- | :--- |
| **1. 内核钩子层**<br>*(锁模型 + 保边界)* | • [plugin/hooks.json](file:///g:/vscode/antigravity-accept-paper-swarm/plugin/hooks.json)<br>• [plugin/hooks/pre-tool-write.mjs](file:///g:/vscode/antigravity-accept-paper-swarm/plugin/hooks/pre-tool-write.mjs)<br>• [plugin/hooks/hook-entry.mjs](file:///g:/vscode/antigravity-accept-paper-swarm/plugin/hooks/hook-entry.mjs)<br>• [plugin/hooks/lib-swarm-scope.mjs](file:///g:/vscode/antigravity-accept-paper-swarm/plugin/hooks/lib-swarm-scope.mjs) | 1. 拦截非总控 Worker 调用 `swarm{action:"model"}` 自切模型；<br>2. 支持 `revision-init` 将配套《补充材料》与《全稿统一词典》跨章同步文件安全纳入 `ownership.json` 白名单。 |
| **2. 确定性引擎层**<br>*(核心自动门禁)* | • [plugin/hooks/paper-tools-cli.mjs](file:///g:/vscode/antigravity-accept-paper-swarm/plugin/hooks/paper-tools-cli.mjs) | 1. **`revision-init`**：自动探测挂载 `writing-standards/` 与《补充材料》，生成原稿篇幅/图宽基线画像，支持 `consistency-lock.json`；<br>2. **`revision-scope-audit`**：支持“锚点实质修改 + 全稿术语符号一致性白名单”双层校验；<br>3. **`manuscript-lint`**：新增散文括号塞数据/方括号区间/斜杠拼词拦截、图表 `\caption` 零括号单句检查、表内零括号备注与复合格检查、算法名字体/角标/连字符一致性检查、摘要/结论词数暴涨检查、以及 `<6.2pt` 暴力 `\resizebox` 阻断报错；<br>4. **`response-letter-lint`**：废除单句内 `...` 省略号后门，新增 `.pdf/.py` 本地文件名、裸 BibKey、裸 `\label`、感叹号口语与生硬拒引词拦截，并提供主稿 `main.aux` 真实标签/文献号解析辅助；<br>5. **`log-audit` / PDF 几何检测**：增加 PDF 表格最小渲染字号、表题与表格左对齐偏差、并排表顶线偏差与 `Type3` 字体检测；<br>6. **`stage-deliverable`**：纳管《补充材料》导出，并增加 Windows 阅读器文件句柄占用（`EBUSY/EPERM`）容错写入 `.latest.pdf` 机制。 |
| **3. 共享规范手册层**<br>*(单一真值源)* | • [figure-table-standards.md](file:///g:/vscode/antigravity-accept-paper-swarm/plugin/skills/accept-paper-swarm/references/figure-table-standards.md)<br>• [academic-prose-and-expression.md](file:///g:/vscode/antigravity-accept-paper-swarm/plugin/skills/accept-paper-swarm/references/academic-prose-and-expression.md)<br>• [reviewer-response-playbook.md](file:///g:/vscode/antigravity-accept-paper-swarm/plugin/skills/accept-paper-swarm/references/reviewer-response-playbook.md)<br>• [brief-templates.md](file:///g:/vscode/antigravity-accept-paper-swarm/plugin/skills/accept-paper-swarm/references/brief-templates.md) | 1. 图表手册删除长导读图题教条，换上极简零括号标题、表内零括号纯数拆列、禁暴力 `\resizebox` 及 Elsevier/IEEE 多模板对齐标准代码；<br>2. 文风手册补齐圆括号三类白名单、禁方括号写区间、少用斜杠与连字符 `-`/`--` 统一表；<br>3. 回信手册补齐 `main.aux` 真编号绑定方法及“海量清单式审稿 / 强引无关文献”两套高情商回复模板；<br>4. 派单模板补齐禁切模型纪律与 Wave 3 模拟二审 `#14E` 派单卡。 |
| **4. 角色技能层**<br>*(五波编排与瘦身)* | • [accept-paper-swarm/SKILL.md](file:///g:/vscode/antigravity-accept-paper-swarm/plugin/skills/accept-paper-swarm/SKILL.md)<br>• `critic-checker` / `lit-researcher` / `lit-checker` / `asset-organizer` / `paper-reviser` / `revision-checker` / `deai-checker` / `sim-critic` / `latex-typesetter` / `latex-checker` 的 `SKILL.md` | 1. 总控升级为 Wave 0 → Wave 4 五波流水线与“4 类冲突必给 A/B/C 选项先问人”协议；<br>2. 文献与素材角色补齐新旧文献全查、付费墙禁瞎猜与对比基线代码对账；<br>3. 修稿、检查、排版与模拟二审角色对齐新门禁（保留回信 `.tex` + `.md` 双格式），并清理各 `SKILL.md` 中重复粘贴的规则长表。 |
| **5. 多宿主构建与回归单测层** | • `dist/**`（经 `npm run build:targets` 自动生成）<br>• [tests/paper-tools-cli.test.mjs](file:///g:/vscode/antigravity-accept-paper-swarm/tests/paper-tools-cli.test.mjs)<br>• [tests/flow5-paper-revision.test.mjs](file:///g:/vscode/antigravity-accept-paper-swarm/tests/flow5-paper-revision.test.mjs)<br>• [tests/pre-tool-write.test.mjs](file:///g:/vscode/antigravity-accept-paper-swarm/tests/pre-tool-write.test.mjs) | 补齐本次全部新增拦截规则、双层范围锁、回信真编号/禁句内省略号、模型切换拦截与 Windows 文件锁容错的单元测试，确保 `npm run validate`、`npm run build:targets`、`npm run validate:targets` 与 `npm test` 全部 **0 error / 0 warning** 全绿通过。 |
