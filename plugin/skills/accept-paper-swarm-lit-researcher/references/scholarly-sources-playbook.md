# 学术权威源检索、防反爬与分级全文获取实战手册（Scholarly Sources Playbook）

本手册供 `lit-researcher`（及独立盲核的 `lit-checker`）在执行文献检索、10 字段真伪与发表版署名核定、撤稿排查、以及「Tier 1 摘要 → Tier 2 全文」三级递进引用核查时按章查阅。核心原则：**权威源原始返回优先、零凭空猜测、免费确定性端点优先、凭证严格隔离**。

> **路径推导约定**：本文件位于 `<plugin-root>/skills/accept-paper-swarm-lit-researcher/references/scholarly-sources-playbook.md`（向上三级目录即为 `<plugin-root>`）。调用本地 CLI 一律显式传入推导出的绝对路径，禁止依赖仅注入钩子进程的环境变量：
> ```bash
> node "<plugin-root>/hooks/paper-tools-cli.mjs" lit-lookup --cwd "<project-cwd>" [flags] --pretty
> ```

---

## 1. 首选确定性辅助 CLI（`lit-lookup`）与 6 级权威 DOI / BibTeX 瀑布流

需要核验单篇文献元数据、还原摘要或定位开放全文入口时，优先调用零外部依赖的 `lit-lookup` 子命令（内置礼貌池 Header、超时控制、429 退避、OpenAlex 倒排摘要无损还原、四要素唯一匹配打分与外链自动剥 Key）：

```bash
# 已知 DOI（支持裸 DOI 或 doi.org 链接）
node "<plugin-root>/hooks/paper-tools-cli.mjs" lit-lookup --cwd "<project-cwd>" \
  --doi "10.1109/CVPR.2016.90" --pretty

# 已知 arXiv ID
node "<plugin-root>/hooks/paper-tools-cli.mjs" lit-lookup --cwd "<project-cwd>" \
  --arxiv "1706.03762" --pretty

# 无 DOI 条目按「标题 + 第一作者姓 + 年份」执行高置信唯一匹配查询
node "<plugin-root>/hooks/paper-tools-cli.mjs" lit-lookup --cwd "<project-cwd>" \
  --title "Semi-Supervised Classification with Graph Convolutional Networks" \
  --author "Kipf" --year 2017 --pretty
```

### 6 级递进 DOI 与权威 BibTeX 获取顺序（防 429 限流、防张冠李戴）

按从最可靠、最低请求成本到兜底的顺序依次推进，**命中可验证真值即停**：

1. **Level 1 · URL 内嵌 DOI 直接提取（0 网络请求，最防 CrossRef 429）**
   - Springer（`10.1007/...`）、ACS（`10.1021/...`）、PNAS（`10.1073/...`）、IEEE、Nature、Wiley、MDPI 等出版社落地页 URL 常直接内嵌真实 DOI。
   - 提取时解码 `%2F`/`%28`/`%29`，剥除末尾 `/full`、`/html`、`/pdf`、`.pdf` 及句读标点，但**必须完整保留合法括号后缀**（如 Wiley SICI `10.1002/(SICI)1097-0142(19990101)85:1<1::AID-CNCR1>3.0.CO;2-P` 或 Lancet `10.1016/S0140-6736(20)30183-5`）。
   - 能从 URL 提取并经 `doi.org` 解析核实的，**绝不再发按标题搜索请求**。
   - **ScienceDirect `/pii/` 严禁瞎猜红线**：Elsevier / ScienceDirect 链接形如 `.../science/article/pii/S0925231223001234`，其中 `S0925...` 是出版商内部 PII 编号，**绝不是 DOI**！严禁根据 PII、期刊缩写或页码规律拼接猜测 DOI；必须抓取落地页读取显式 DOI，或通过 `https://doi.org/<doi>` 跳转验证是否落回同一 PII 页面。
2. **Level 2 · `doi.org` 官方内容协商直取出版商 BibTeX**
   - 请求 `https://doi.org/<url_encoded_bare_doi>`，携带请求头：
     - `Accept: application/x-bibtex`
     - `User-Agent: accept-paper-swarm/1.1 (mailto:accept-paper-swarm@example.org)`
   - IEEE、Springer、ACS、PNAS、ACM、MDPI 等会直接返回含完整作者名单、卷期、起止页码或电子刊 Article Number 的官方 BibTeX。
3. **Level 3 · CrossRef Works JSON 与 Transform API**
   - JSON 元数据对账：`GET https://api.crossref.org/works/<url_encoded_bare_doi>`，读取 `message.{title, author, container-title, published, volume, issue, page, article-number, DOI, abstract, update-to}`，以返回的 `message.DOI` 作为权威裸 DOI。
   - BibTeX 转换兜底：`GET https://api.crossref.org/works/<url_encoded_bare_doi>/transform/application/x-bibtex`。
4. **Level 4 · CrossRef / OpenAlex / Semantic Scholar 书目检索与「四要素唯一匹配硬门禁」**
   - 端点示例：`https://api.crossref.org/works?query.bibliographic=<encoded_title_author_year>&rows=5`（批量调用时请求间隔 `0.25~1.0s`，遇 `429 Too Many Requests` 指数退避，禁止密集轰炸）。
   - **四要素唯一匹配硬门禁（`scoreBibliographicMatch`）**：**严禁看到第一条候选标题相似就直接认领 DOI**！必须忽略 5 类表面格式差异后交叉核对：
     1. **归一化标题相似度** `>= 0.90`（无缺词、错词或副标题偷换）；
     2. **第一作者姓氏**一致；
     3. **出版年份**一致（允许 `±1` 年容差以兼容预印本/Online-First 与正式卷期跨年）；
     4. **期刊/会议（venue）**吻合。
   - **歧义宁缺毋滥**：若存在多条相近候选（如会议短文 vs 期刊扩展版、同名综述、勘误条目）且次高分不同作品 `>= 0.80` 无法唯一锁定，**严禁强绑写入 `doi`**，保留原无歧义字段并将候选 URL 列入待人工确认清单。
   - **Online-First 年份辨析**：不少期刊论文在 2025 年 Online-First 上线分配了含 `2025` 字样的 DOI（如 `10.1007/...-025-...`），2026 年正式编入卷期时年份变为 `2026`。此时应**同时保留该真实 DOI 与正式卷期出版年份 `2026`**，不得误判为年份冲突或篡改 DOI。
5. **Level 5 · 出版商落地页抓取核验**
   - 对 CrossRef 元数据缺页码/摘要或 ScienceDirect PII 页面，按第 3 节规程用 Firecrawl 抓取落地页核对首页署名、DOI 与卷期。
6. **Level 6 · 无 DOI 顶会官方论文集兜底与异常 Key 自检**
   - NeurIPS（`papers.nips.cc` / `proceedings.neurips.cc`）、ICLR / TMLR（`openreview.net`）、ICML / AISTATS / COLT（`proceedings.mlr.press` PMLR）、部分早期 ACL Anthology 或纯预印本确无正式出版物 DOI 时：**`doi` 保持留空**，保留核验无误的 `url` 或 `eprint` 作为首选标识符，并在卡片 `sources_checked[]` 记录官方页面 URL。
   - 落盘前检查 `raw_bibtex` 是否残留 `Unknown_` 等异常占位 Key。

---

## 2. OpenAlex Works API 高阶实战规范

OpenAlex 覆盖超 2.5 亿学术作品，集成了发表版完整署名顺序、Retraction Watch 撤稿标记、开放获取 PDF 定位与引文图谱，是 CrossRef 与 Semantic Scholar 之外的头号免费主力源。

### 2.1 免费 Singleton 优先与配额护栏
- **Singleton 查询 `$0` 完全免费**：已知裸 DOI 或 OpenAlex Work ID（`W...`）时，**必须直接请求 Singleton 端点**，绝不要绕路调计费搜索：
  - 按 DOI：`GET https://api.openalex.org/works/https://doi.org/<bare_doi>?mailto=accept-paper-swarm@example.org`
  - 按 ID：`GET https://api.openalex.org/works/W2741809807?mailto=accept-paper-swarm@example.org`
  - 已知一批 DOI / Work ID 时，逐条请求免费 Singleton 依然 `$0`，**不要为了凑单次请求改成按次计费的 `list/filter`**。
- **列表、过滤与搜索护栏**：
  - 常见端点参考成本：Singleton `$0`；`list/filter` 约 `$0.0001/call`；`keyword search` 约 `$0.001/call`；`semantic search` 预算按 `$0.01/call` 计（仅限 `works`，输入 `<= 2000` 字符、返回 `<= 50` 条、速率 `<= 1 req/s`，且不可与其它 `search` 参数混用）。
  - 过滤语法（snake_case）：多条件 AND 用逗号 `,`（如 `filter=publication_year:2024,is_oa:true`）；同字段 OR 用 `|`（单 filter 最多 100 个值）；否定用 `!`；单页 `per_page=100`；超过 10,000 条必须使用 `cursor=*` 游标分页。
  - 概念分类迁移：旧 `concepts` 端点已弃用，主题过滤一律使用 `topics`。

### 2.2 `abstract_inverted_index` 倒排索引摘要无损还原
- 因出版商版权限制，OpenAlex Work JSON **不返回明文 `abstract` 字符串**，而是返回词元到下标数组的映射表 `abstract_inverted_index`（如 `{"Graph": [0], "neural": [1], "networks": [2, 19], "achieve": [3]}`）。
- **严禁看到无 `abstract` 字段就误判“无摘要”，也严禁肉眼拼凑词序**！优先直接用 `paper-tools-cli.mjs lit-lookup`（或导入纯函数 `reconstructOpenAlexAbstract(invertedIndex)`）按整数下标 `O(W)` 无损还原包含原标点与多位置重复词的完整摘要文本。在 Semantic Scholar 429 限流或 CrossRef 缺摘要时，这是 Tier 1 摘要初筛最稳定的免费来源。

### 2.3 `authorships[]` 发表版完整作者名单与顺序核定
- Work 对象的 `authorships[]` 严格按正式出版物署名页顺序排列，每项包含 `author_position`（`first` / `middle` / `last`）、`raw_author_name`、`author.display_name`、`author.orcid` 与 `institutions[]`。
- 核定 `.bib` 的 `author` 字段时，将 `authorships[]` 与 CrossRef `message.author`（`sequence: "first" | "additional"`）或发表版 PDF 首页署名交叉比对，确保**完整作者人数、全部合作者姓名拼写、中间名缩写及严格署名顺序**与发表版 100% 一致。

### 2.4 `is_retracted` 撤稿布尔硬拦截与发表状态识别
- **撤稿硬阻断**：检查 OpenAlex `work.is_retracted`（布尔值，直接聚合 Retraction Watch 与出版商撤稿声明）以及 CrossRef `message.update-to`（`type` 为 `retraction` / `withdrawal` / `expression-of-concern`）和 OpenReview 的 `Desk Rejected / Withdrawn`。凡确认撤稿，卡片必须标 `is_retracted: true`（在写新稿模式下严禁入库支撑论点；在存量 `.bib` 核查模式下触发硬告警供作者剔除）。
- **预印本转正识别**：结合 `work.type`、`primary_location.source.{display_name, type}` 与 `best_oa_location.version`（`publishedVersion` 正式发表版 vs `acceptedVersion` 录用稿 vs `submittedVersion` 预印本），快速判定预印本是否已在同行评审期刊/会议正式出版。

### 2.5 开放获取（OA）4 个极易混淆布尔信号的精确辨析
读取 OpenAlex JSON 寻找免费全文时，**必须严格区分以下 4 个字段，严禁混为一谈**：

| OpenAlex 字段 | 真实工程含义 | 实操行动准则 |
| :--- | :--- | :--- |
| `open_access.is_oa = true`<br>(`oa_status`: `gold\|green\|hybrid\|bronze\|closed`) | 存在至少一处开放获取落地页或仓储记录 | **优先读取 `best_oa_location.pdf_url`、`open_access.oa_url`、`locations[].pdf_url`** 免费拉取外部出版社/arXiv/PMC/OpenReview 全文；注意外部直链偶有重定向或反爬，需实测可达性。 |
| `has_fulltext = true` | 仅代表 OpenAlex 内部建有全文检索倒排索引 | **绝不等于有可下载 PDF**！不要据此以为能拿到全文文件。 |
| `has_content.pdf = true` | OpenAlex Content API 存有缓存 PDF，但**按文件收费 `$0.01/file`** | **默认严禁自动调用 `content_urls.pdf` 扣费下载**（除非人类作者显式授权付费内容）；且缓存存在不授予额外版权许可，须看 `license`（如 `cc-by`）。 |
| `has_content.grobid_xml = true` | 存在 GROBID 解析的 TEI XML（同样属付费 Content 端点） | **GROBID 不是 OCR**，对扫描版 PDF、双栏跨页表格与复杂多行数学公式解析错漏多，**严禁盲信其公式或表格数字**。 |

### 2.6 引文图谱追溯（`CitationTraversal`）
- **向上追本溯源（出向引用）**：读取免费 Singleton 返回的 `referenced_works[]`（OpenAlex Work ID 数组），对核心候选逐个走免费 Singleton 核实，定位最早提出某算法/定理的**开山原始论文**，杜绝引二手综述代替原始出处。
- **向下查新追踪（入向引用）**：`GET https://api.openalex.org/works?filter=cites:W2741809807&sort=publication_year:desc&per_page=25`，用于核查某基线的最新同行评审改进或响应 `critic-checker` 的审稿查新 `[query]`。
- **严防概念混淆**：`related_works[]` 是基于主题词计算的语义相近作品列表，**不是真实引用关系**，严禁当作“本文引用了谁/被谁引用”。

### 2.7 外链凭证剥离安全铁律（`sanitizeExternalUrl`）
- 若宿主机环境变量配置了 `OPENALEX_API_KEY`，该密钥**仅允许发往 `api.openalex.org`（`*.openalex.org`）官方域名**。
- 当跟随 `best_oa_location.pdf_url`、`oa_url` 或 `doi.org` 重定向跳转到外部出版社、仓储或 CDN 时，**必须使用手动重定向或经 `sanitizeExternalUrl` 强制剥离 URL 中的 `api_key` 参数与请求头中的 `Authorization` 令牌**，且严禁在任何证据卡 JSON、`sources_checked`、终端回显或审计报告中打印明文 API Key。

---

## 3. Firecrawl 抓取 Google Scholar 与动态出版商页防坑规范

当 API 元数据残缺、需要按特定年份段摸排最新文献，或目标全文位于动态渲染的开放获取出版社网页时，按以下防反爬与防乱码规范调用 Firecrawl。

### 3.1 启动前探活与 Windows / Shell 四条防崩铁律
1. **状态探活**：调用前先执行 `firecrawl --status` 确认 CLI 与认证状态正常。
2. **Windows UTF-8 防乱码/防崩溃**：在 Windows PowerShell 中运行任何处理论文标题、作者姓名或 BibTeX 的脚本前，**必须先设置**：
   ```powershell
   $env:PYTHONIOENCODING = "utf-8"
   ```
   彻底避免论文标题中的长破折号 `—`、en-dash `–`、不间断空格 `\u00a0`、省略号 `…` 及欧洲学者变音字母（如 `Łukasz`, `Schölkopf`）触发 `UnicodeEncodeError: 'gbk'` 崩溃。
3. **URL 强制双引号包裹**：所有含 `?`、`&`、`%2C`、`=` 的检索 URL 在命令行中**必须用英文双引号 `"..."` 完整包裹**，防止被 PowerShell 或 Bash 截断成后台作业或变量替换。
4. **防重复扣费**：`firecrawl search --scrape` 已经包含正文抓取，严禁对同一批返回 URL 再次重复执行 `firecrawl scrape`。临时抓取缓存只放你自己的草稿区或 `.firecrawl/`，绝不污染 `work/` 交付目录。

### 3.2 Google Scholar 确定性 URL 参数模板（禁用 `sort by date`！）
- **反爬与稳定性踩坑结论**：Google Scholar 网页端的“按日期排序（sort by date / `scisbd=1`）”极不稳定，高频返回空结果页或无关错配条目。限定发表年份区间时，**一律禁用 `sort by date`，强制使用 `as_ylo` 与 `as_yhi` URL 参数**：
  ```text
  # 第 1 页（hl=en 固定英文解析，as_sdt=0%2C5 过滤专利）
  https://scholar.google.com/scholar?hl=en&as_sdt=0%2C5&as_ylo=<START_YEAR>&as_yhi=<END_YEAR>&q=<URL_ENCODED_QUERY>

  # 翻页使用 start=10, start=20 ...
  https://scholar.google.com/scholar?start=10&hl=en&as_sdt=0%2C5&as_ylo=<START_YEAR>&as_yhi=<END_YEAR>&q=<URL_ENCODED_QUERY>
  ```
- 调用示例：
  ```powershell
  firecrawl scrape "https://scholar.google.com/scholar?hl=en&as_sdt=0%2C5&as_ylo=2024&as_yhi=2026&q=%22graph+transformer%22+oversmoothing"
  ```

### 3.3 严禁将 Scholar 列表截断信息直接当真值入库（`title` vs `verified_title` 隔离）
- Google Scholar 搜索结果列表会系统性截断三项核心元数据：
  1. 长标题末尾被截断为 `...`；
  2. 多作者列表中间被截断为 `A Vaswani, N Shazeer, N Parmar...`；
  3. 会议/期刊名被截断为 `Advances in neural...` 或 `IEEE Transactions on...`。
- **硬性隔离准则**：Google Scholar 列表页抓取到的 `title / authors / venue` **只能作为检索线索**，**严禁直接写入 `cards/*.json` 的 `metadata` 或 `references.bib`**！必须顺着结果链接或标题走第 1 节 DOI / CrossRef / OpenAlex / 会议官网拿到未截断的完整发表版标题与完整作者序列后方可入库。

### 3.4 刊物类型与 LNCS / LNNS 会议书系识别规范
- **识别会议书系（严禁误吹顶刊）**：Springer 的 `Lecture Notes in Computer Science (LNCS)`（如 ECCV、MICCAI 论文集）、`Lecture Notes in Artificial Intelligence (LNAI)`、`Lecture Notes in Networks and Systems (LNNS)`、`Communications in Computer and Information Science (CCIS)` 本质是 **会议论文集书系（Book Series / Proceedings，通常对应 `@inproceedings`）**，在 SJR/Scopus 中按书系收录，**绝不能误判或吹嘘为普通 SCI / JCR Q1 期刊论文（`@article`）**！
- **分区体系诚实标注**（当响应审稿查新或评估文献声望时）：严格区分 `JCR <year>`（Web of Science 期刊）、`SJR <year>`（Scopus 期刊/书系）、中科院分区；会议论文与预印本在期刊分区维度一律记 `N/A`，无公开权威依据的一律记 `unknown`，严禁凭印象编造分区。

---

## 4. Tier 1 摘要初筛 → Tier 2 全文获取四级瀑布流（SOP）

无论是写新稿时建立高分（`rcs_score >= 6`）证据卡，还是存量 `.bib` 核查 / 响应 `draft-checker`、`revision-checker` 的 `[query]` 核对正文引用对应性，均严格按以下两级漏斗获取原文证据：

### 4.1 Tier 1 · 零成本摘要与元数据初筛层
1. **`lit-lookup` 一站式拉取**：一次获取 CrossRef `message.abstract`（剔除 JATS `<jats:p>` XML 标签后明文）、OpenAlex `abstract_inverted_index` 还原明文摘要、Semantic Scholar `abstract` + `tldr`。
2. **Semantic Scholar Graph API 直查**（已知 DOI 或 `ArXiv:{id}`）：
   `GET https://api.semanticscholar.org/graph/v1/paper/DOI:<bare_doi>?fields=title,abstract,tldr,year,authors,venue,externalIds,isOpenAccess,openAccessPdf`
3. **arXiv Atom API 直查**（已知 `eprint` / `10.48550/arXiv.<id>`）：
   `GET https://export.arxiv.org/api/query?id_list=<arxiv_id>`（读取 `<title>`、`<author>`、`<summary>` 与 `<arxiv:doi>`）。

### 4.2 强制升级 Tier 2 查全文的 3 条硬触发条件（`escalateToFullTextWhen`）
在对正文引用点做对应性核查时，只要命中以下**任意一条**，**严禁停留在 Tier 1 摘要层下结论，必须升级到 Tier 2 拉取全文定位具体章节、公式或图表**：
1. **条件 1（防冤案复核）**：Tier 1 摘要初筛觉得 `⚠️部分支持` 或 `❌不支持/疑似误引`——150 词摘要未提及某消融结论或次要性质，不代表 8~14 页正文或附录没有写，必须查全文确认是否真误引！
2. **条件 2（`hasQuote === true` 逐字引语防伪）**：正文用双引号 `"..."`、弯引号 `“…”`、LaTeX 引号 `` ``...'' `` 或 `\enquote{...}` 引述了被引用论文的原话——摘要无法验证内文引语，必须在全文中逐字搜出原句并核对措辞。
3. **条件 3（`hasNumber === true` 外引数字溯源）**：正文把具体实验指标、百分比、倍数（如 `81.5%`、`2.4x`、`+3.2 pp`、`28.4 BLEU`）归因给该被引用文献——基线对比与消融数字通常在原文 Section 4/5 的 `Table` 或 `Figure` 中，必须在全文对应图表核实精确数值。

### 4.3 Tier 2 · 全文获取四级瀑布流（按机器可读性与零付费优先级排序）

1. **第一顺位 · `ar5iv.org` / `arxiv.org/html` 结构化 HTML 全文（有 arXiv ID 时最优先！）**
   - 若条目本身或通过 OpenAlex / Semantic Scholar `externalIds.ArXiv` 关联到合法的同版本/已核对 arXiv ID（如 `1706.03762`），优先访问：
     - `https://ar5iv.org/abs/<arxiv_id>` 或 `https://arxiv.org/html/<arxiv_id>`
   - **实战优势**：纯语义化 HTML 正文，无双栏 PDF 断行连字符噪声，所有章节标题、数学公式 LaTeX 源码与 `<table>` 单元格一目了然，可瞬间精准定位 `hasQuote` 原句与 `hasNumber` 表格数值！
   - *(注：若该文已正式发表，作者署名、年份、刊名等元数据仍严格以正式发表版为准；核对正文深层技术细节或表格数值时可结合公开全文，若正式版与预印本实验数字有修订，以正式版为准。)*
2. **第二顺位 · Unpaywall `/v2/{doi}` 与 OpenAlex / 顶会官方免费 OA PDF**
   - Unpaywall 免费查询：`GET https://api.unpaywall.org/v2/<url_encoded_bare_doi>?email=accept-paper-swarm@example.org`，读取 `best_oa_location.url_for_pdf` 或遍历 `oa_locations[].url_for_pdf`。
   - OpenAlex 免费 OA 链接：读取 Singleton 返回的 `best_oa_location.pdf_url` / `open_access.oa_url`（遵守 2.7 节剥离 API Key 规则）。
   - 顶会官方开放全文直链：OpenReview（`https://openreview.net/pdf?id=<forum_id>`）、ACL Anthology（`<url>.pdf`）、PMLR、CVF Open Access（`openaccess.thecvf.com`）、NeurIPS Proceedings、PubMed Central（PMC）。
3. **第三顺位 · 工作区只读本地 PDF 文献**
   - 若用户在只读输入目录（如 `inputs/` 或本地文献文件夹）中已提供对应的原文 PDF，直接按页读取核对首页署名与正文图表。
4. **第四顺位 · Firecrawl 抓取开放获取出版商正文页**
   - 对 Gold / Hybrid / Bronze OA 期刊文章（如 Nature Communications、Science Advances、IEEE Access、PLOS、Springer Open、ACM Open），使用 `firecrawl scrape "<publisher_article_url>"` 提取正文章节与表格。

### 4.4 闭源付费墙下的诚实降级反幻觉铁律
- 若某条目触发了 4.2 节的全文核查条件，但走完上述四级瀑布流后因闭源付费墙且本地无 PDF 而**确实拿不到全文**：
  1. 卡片 `evidence_depth` 必须诚实保持为 `"abstract_and_verified_metadata_only"`（严禁虚标 `"full_text"`）；
  2. 对该处需要全文才能证实的引用点，五态裁决必须诚实降级标注为 **`UNVERIFIABLE`（`🚫无法核查（仅摘要，全文不可得）`）**，并在 `sources_checked` 中如实列出已尝试的全部检索端点；
  3. **绝对红线**：严禁凭大模型训练记忆“印象里这篇名作好像是这个数/说过这句话”就签发 `SUPPORTED`（`✅支持`）！每一个 `SUPPORTED`、`PARTIAL` 或 `UNSUPPORTED` 裁决都必须附带本次真实抓取到的 `source_excerpt` 原文摘录与章节/页表/URL 出处。
