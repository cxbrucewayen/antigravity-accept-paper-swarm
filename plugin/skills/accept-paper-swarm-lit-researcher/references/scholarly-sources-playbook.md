# 学术权威源检索、防反爬与分级全文获取实战手册（Scholarly Sources Playbook）

本手册供 `lit-researcher` 与独立盲核的 `lit-checker` 在全模式（写新稿建库、存量 `.bib` 专项核查、以及现有稿件全库文献核验）中按章查阅。核心铁律：**权威源原始返回优先、新旧条目全量 1:1 核验、综述表付费墙严禁瞎猜、凭证严格外链剥离**。

> **路径推导**：本文件位于 `<plugin-root>/skills/accept-paper-swarm-lit-researcher/references/scholarly-sources-playbook.md`（向上三级为 `<plugin-root>`）。终端统一显式调用绝对路径，严禁裸写环境变量或本机个人主目录字面量：
> ```bash
> node "<plugin-root>/hooks/paper-tools-cli.mjs" lit-lookup --cwd "<project-cwd>" [flags] --pretty
> ```

---

## 1. 确定性辅助 CLI（`lit-lookup`）与 6 级权威 DOI / BibTeX 瀑布流

单篇元数据核验、倒排摘要还原与开放全文入口定位优先调用 `lit-lookup`（内置礼貌池 Header、429 指数退避、四要素唯一匹配打分与外链自动剥 Key）：

```bash
# 按裸 DOI / arXiv ID / 四要素高置信检索
node "<plugin-root>/hooks/paper-tools-cli.mjs" lit-lookup --cwd "<project-cwd>" --doi "10.1109/CVPR.2016.90" --pretty
node "<plugin-root>/hooks/paper-tools-cli.mjs" lit-lookup --cwd "<project-cwd>" --arxiv "1706.03762" --pretty
node "<plugin-root>/hooks/paper-tools-cli.mjs" lit-lookup --cwd "<project-cwd>" \
  --title "Semi-Supervised Classification with Graph Convolutional Networks" --author "Kipf" --year 2017 --pretty
```

### 6 级递进获取顺序（命中可验证真值即停）
1. **Level 1 · URL 内嵌 DOI 直接提取（0 请求防 429）**：从 Springer/ACS/PNAS/IEEE/Nature/Wiley 等落地页 URL 解码提取真实 DOI，剥除末尾 `/full`、`/pdf`、`.pdf`，**完整保留合法括号后缀**（如 Wiley SICI `10.1002/(SICI)...`）。
   - **ScienceDirect `/pii/` 严禁瞎猜红线**：Elsevier 链接 `.../science/article/pii/S09252312...` 中的 `S0925...` 是内部 PII 而非 DOI！严禁凭 PII 或页码规律拼接猜测 DOI，必须抓取落地页读取显式 DOI 并经 `https://doi.org/<doi>` 验证。
2. **Level 2 · `doi.org` 官方内容协商**：请求 `https://doi.org/<url_encoded_bare_doi>`（`Accept: application/x-bibtex`），直取出版商官方完整作者序与卷期页码。
3. **Level 3 · CrossRef Works JSON 与 Transform API**：请求 `GET https://api.crossref.org/works/<url_encoded_bare_doi>`，核对 `message.{title, author, container-title, published, volume, issue, page, article-number, DOI, abstract, update-to}`。
4. **Level 4 · 书目检索与「四要素唯一匹配硬门禁」（`scoreBibliographicMatch`）**：无 DOI 条目检索时，忽略 5 类表面格式差异后必须同时满足：① 归一化标题相似度 `>= 0.90`；② 第一作者姓氏一致；③ 年份一致（允许 `±1` 年兼容 Online-First 跨年卷期，同时保留真实 Online-First DOI 与正式卷期年份）；④ 期刊/会议（venue）吻合。多候选歧义（次高分不同作品 `>= 0.80`）宁缺毋滥，保留无歧义原字段并列入待人工确认清单。
5. **Level 5 · 出版商落地页抓取**：CrossRef 缺页码/摘要或 PII 页面时，按 §3 用 Firecrawl 抓取核对首页署名与卷期。
6. **Level 6 · 无 DOI 顶会官方论文集兜底**：NeurIPS、ICLR / TMLR（`openreview.net`）、ICML / PMLR、早期 ACL Anthology 或纯预印本确无正式 DOI 时，`doi` 留空，保留核验无误的官方 `url` 或 `eprint`（严禁把 `10.48550/arXiv...` 塞进正式版条目），并确认无 `Unknown_` 异常占位 Key。

---

## 2. OpenAlex Works API 核心规范

1. **免费 Singleton `$0` 优先**：已知裸 DOI 或 Work ID（`W...`）时直接请求 `GET https://api.openalex.org/works/https://doi.org/<bare_doi>?mailto=accept-paper-swarm@example.org`（批量已知 ID 逐条调 Singleton 仍 `$0`，勿绕路调计费 `list/filter` 或 `search`；主题过滤统一用 `topics`）。
2. **`abstract_inverted_index` 倒排摘要无损还原**：OpenAlex 返回词元位置表 `abstract_inverted_index` 而非明文 `abstract`；统一由 `lit-lookup`（`reconstructOpenAlexAbstract`）按整数下标 `O(W)` 无损还原完整摘要，严禁误判“无摘要”或肉眼拼词。
3. **`authorships[]` 发表版完整署名顺序核定**：将 `authorships[]`（`first / middle / last`）与 CrossRef `message.author` 或发表版 PDF 首页交叉核对，确保**完整作者人数、姓名拼写、中间名缩写及严格署名顺序**与正式发表版 100% 一致。
4. **`is_retracted` 撤稿硬拦截与预印本转正识别**：核查 OpenAlex `work.is_retracted`、CrossRef `update-to`（`retraction / withdrawal / expression-of-concern`）及 OpenReview 状态；结合 `primary_location.source` 与 `best_oa_location.version`（`publishedVersion`）识别预印本是否已正式发表。
5. **OA 四字段严格区分**：
   - `open_access.is_oa = true`：优先读 `best_oa_location.pdf_url`、`open_access.oa_url` 免费取全文；
   - `has_fulltext = true`：仅代表内部检索索引，**不等于有可下载 PDF**；
   - `has_content.pdf` / `has_content.grobid_xml`：属按文件计费端点（`$0.01/file`），默认严禁自动扣费调用，且 GROBID 对复杂公式与跨页表格易错漏，严禁盲信其公式或表格数字。
6. **引文图谱追溯**：读 `referenced_works[]` 向上追溯开山原始论文（禁引二手综述顶替）；用 `filter=cites:W...` 向下追踪最新同行评审进展（切勿将语义相近 `related_works[]` 误当真实引用关系）。
7. **外链凭证剥离铁律（`OPENALEX_API_KEY`）**：`OPENALEX_API_KEY` **仅限发往 `*.openalex.org`**；跟随重定向跳转外部出版社或仓储时必须经 `sanitizeExternalUrl` 剥净 `api_key` 与 `Authorization`，严禁写入证据卡、日志或报告。

---

## 3. Firecrawl 抓取与 Google Scholar 防截断规范

1. **防崩四铁律**：① 调用前跑 `firecrawl --status`；② Windows PowerShell 脚本先设 `$env:PYTHONIOENCODING = "utf-8"` 防变音字母/破折号 `gbk` 崩溃；③ 含 `?&=` 的 URL 强制英文双引号 `"..."` 包裹；④ `firecrawl search --scrape` 已含正文，禁重复 `scrape`，缓存绝不写入 `work/`。
2. **Google Scholar 参数模板（禁用 `sort by date` / `scisbd=1`）**：统一用 `as_ylo` 与 `as_yhi` 限定年份，`start=10,20...` 翻页：
   `https://scholar.google.com/scholar?hl=en&as_sdt=0%2C5&as_ylo=<START>&as_yhi=<END>&q=<ENCODED_QUERY>`
3. **截断元数据硬隔离**：Scholar 列表页截断的 `...` 标题、作者与刊名**仅作检索线索**，严禁直接写入 `cards/*.json` 或 `references.bib`，必须回溯 §1 权威源取完整发表版元数据。
4. **LNCS / LNNS 会议书系辨析**：Springer `LNCS / LNAI / LNNS / CCIS` 属会议论文集书系（`@inproceedings`），严禁误标或吹嘘为普通 SCI 期刊论文（`@article`）；会议与预印本在期刊分区维度一律记 `N/A`。

---

## 4. Tier 1 摘要 → Tier 2 全文瀑布流与「综述表付费墙禁瞎猜」铁律

### 4.1 Tier 1 初筛与强制升级 Tier 2 全文的 4 条硬触发条件
先通过 `lit-lookup`、Semantic Scholar Graph API 或 arXiv Atom API 获取 Tier 1 摘要。凡正文或表格引用点命中以下**任一条**，**严禁停留在摘要层下结论，必须升级 Tier 2 获取全文**：
1. **防冤案复核**：Tier 1 摘要初筛判为 `PARTIAL`（`⚠️`）或 `UNSUPPORTED`（`❌`）；
2. **`hasQuote === true` 逐字引语防伪**：引用了被引用文献的原话引号内容；
3. **`hasNumber === true` 外引数字溯源**：将具体实验指标、百分比、倍数或百分点归因给被引用文献；
4. **综述表 / 方法特性对比表机制与复杂度核验（`v1.6.0` 硬红线！）**：综述表或对比表中涉及他人方法的**内部机制、算子结构、时间/空间复杂度阶（`$O(\cdot)$`）、评估预算或超参设定**，必须定位到原文具体章节、表格或算法伪代码核实！

### 4.2 Tier 2 免费全文四级瀑布流
1. **`ar5iv.org` / `arxiv.org/html` 结构化 HTML 全文**（有核准同版本 arXiv ID 时首选，无双栏断行噪声，公式与 `<table>` 精确可读；元数据仍以正式发表版为准）；
2. **Unpaywall `/v2/{doi}` 与 OpenAlex / 顶会官方免费 OA PDF**（`https://api.unpaywall.org/v2/<doi>?email=accept-paper-swarm@example.org`、OpenReview、ACL Anthology、PMLR、CVF、NeurIPS、PMC）；
3. **工作区只读本地 PDF 文献**（`inputs/` 等只读目录中用户已提供的原文 PDF）；
4. **Firecrawl 抓取开放获取出版商正文页**（Gold / Hybrid / Bronze OA 文章网页）。

### 4.3 闭源付费墙诚实降级与强制上报 Option-HITL 红线
若命中 §4.1 的 4 条必查全文条件之一（尤其是**综述/特性对比表中的机制、复杂度 `$O(\cdot)$` 或预算属性**），走完四级瀑布流后仍因闭源付费墙且无本地 PDF 而**拿不到全文细节**：
1. 证据卡 `evidence_depth` 必须诚实记为 `"abstract_and_verified_metadata_only"`，对应引用点/表格属性裁决强制标为 **`UNVERIFIABLE`（`🚫无法核查（仅摘要，全文不可得）`）**，并在 `sources_checked[]` 如实列出全部已查端点；
2. **绝对禁止凭大模型训练记忆猜测填表或签发 `SUPPORTED`**！每个 `SUPPORTED / PARTIAL / UNSUPPORTED` 必须附本次真实抓取的 `source_excerpt` 与精确章节/表/伪代码坐标；
3. 对综述/对比表中标 `UNVERIFIABLE` 的付费墙条目，必须立即登记并上报 Wave 1 **Option-HITL**，提供带 `(Recommended)` 首选项的选择题（如：A 替换为同技术流派具备开放全文实据的代表作 `(Recommended)` / B 调整对比表列定义仅保留已证实公开属性 / C 由作者提供本地原文 PDF 后复核）交人类作者拍板。
