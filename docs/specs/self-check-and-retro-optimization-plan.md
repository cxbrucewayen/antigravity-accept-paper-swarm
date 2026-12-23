# `accept-paper-swarm` 新增「可热插拔多人写作风格包（写前选定 · 写后一句话进化）」与「自动查架构错误 & 架构优化复盘」定稿方案

> **一句话讲透最终定稿方案**：  
> 1. **把写作经验做成可热插拔、可互相分享的「个人写作风格包（Style Profile）」**：  
>    - 你电脑里可以**同时存多套不同人的写作风格**（比如*“我的默认风格”*、*“王老师改稿风格”*、*“师兄 B 分享给我的风格”*）；任何一套风格就是一个几 KB 的干净小文件，**我的可以发给 B，B 的可以发给 C 或发给我即插即用**；  
>    - **每次写新论文（模式 A）或修稿（模式 E）动笔前，先让你一键选定本次挂哪套风格**（也可选“新建风格”或“本次不挂个人风格”）；  
>    - 选定后，这套风格里的几句核心规矩**同时装进「写稿角色 + 审核角色（含盲读去 AI 检查员）」的系统提示词**——写手按它写，审核拿同一把尺子卡；  
>    - **五道防臃肿硬锁**：每套风格里**1 条规矩 = 干干净净 1 句话（`<=90` 字）**、同类规矩强制原地合并改写（绝不叠罗汉）、每套风格硬封顶 **`<=15` 条**，写 100 篇论文也永远只有清爽十几行！  
> 2. **配套两项系统自我进化保障（与写作风格包彻底分家，绝不污染分享文件）**：  
>    - **平时隐身的「0.2 秒本机体检 + 运行期故障黑匣子」**：自动查四平台版本撕裂、代码绕圈死锁、提示词与检查脚本左右互搏；  
>    - **每写完/改完一篇论文顺手总结「Swarm 架构自身哪里该优化」**：单独汇总进本机架构待办池，方便随时回源码仓库升级框架。

---

## 一、全流程怎么运转？（一张图看懂热插拔与双轨复盘）

```mermaid
flowchart LR
    subgraph Pool["1. 可共存、可互传的多人风格库"]
        S1["我的风格 (my-style)<br/>4 条一句话铁律"]
        S2["导师风格 (advisor-wang)<br/>6 条一句话铁律"]
        S3["合作者 B 发来的风格 (b-style)<br/>即拷即用 · 0 隐私残留"]
    end

    subgraph Pick["2. 写论文 / 修稿动笔前"]
        Pool -->|"开局弹单选卡（或启动时直接点名）"| Select["选定本次激活风格<br/>锁定至当前项目 active-style-profile"]
    end

    subgraph Run["3. 写作 / 返修执行期（写与审同一把尺子）"]
        Select -->|"直融写稿端系统提示词"| Writers["大纲 / 初稿写手 / 修稿员 / 排版员"]
        Select -->|"直融审核端系统提示词"| Checkers["初稿检查 / 返修检查 / 盲读去AI检查"]
        Writers & Checkers -->|"交付干净投稿包"| Out["deliverables/ (100%纯净不混杂物)"]
        Writers & Checkers -.->|"若系统报错 / >=2次门禁打回拉锯"| Box["静默故障黑匣子<br/>SWARM_BUG_REPORT.md"]
    end

    subgraph Retro["4. 交稿后半页纸《极简复盘卡》"]
        Out --> Card["盘点本次你新提的写作忌讳 + 系统卡壳点"]
        Card -->|"上半页：1句话规则【增/合并改写/删】<br/>可更新回当前风格，或另存为新风格包"| Pool
        Card -->|"下半页：Swarm 架构自身优化点"| Arch["本机架构优化待办池<br/>optimization-backlog.md"]
    end
```

---

## 二、重点讲透：「可热插拔多人写作风格包」是怎么用、怎么传、怎么进化的？

### 2.1 它和原有的 `writing-standards/`（期刊范文标准包）有什么区别？
两句话彻底分清，两者完美互补、互不冲突：
- **原有的 `writing-standards/`（模式 C 提炼的期刊客观版型）**：管的是**“这本目标期刊长什么样”**（章节结构、字数预算、专业领域词汇）；
- **新增的 `style-profile`（个人主观写作风格包）**：管的是**“这位作者/导师个人的写作脾气和硬忌讳”**（比如*“我讨厌正文用括号或符号塞数据”*、*“我要求摘要第一句直奔痛点不写背景空话”*）。
- **热插拔自由组合**：你可以带着**“你自己的风格包”**今天投 IEEE、明天投 Elsevier；也可以投同一本期刊时，今天挂**“你的风格包”**写一作论文，明天热插拔切换成**“B 老师发给你的风格包”**帮 B 老师改稿！

---

### 2.2 一套风格包里面长什么样？（极简透明，人眼直接能看懂，封顶 15 句话）

每套风格包就是一个几 KB 的独立文件（存放在电脑全局 `~/.accept-paper-swarm/styles/<风格名>.style.json`，或随项目放在 `inputs/author-styles/` 下），打开清清爽爽，没有任何多余废话：

```json
{
  "schema": "aps-style-profile/1",
  "id": "bruce-clean",
  "label": "Bruce 极简无符号直述风格",
  "updatedAt": "2026-12-22",
  "rules": [
    {
      "id": "R-01",
      "scope": "prose",
      "rule": "严禁在正文中用圆括号、方括号、斜杠或破折号等符号描述实验数据与区间，所有数据一律用自然英文从句平实直述。"
    },
    {
      "id": "R-02",
      "scope": "structure-rigor",
      "rule": "摘要第一句直接点明具体技术痛点与失效场景，严禁写泛泛而谈的行业大背景铺垫。"
    },
    {
      "id": "R-03",
      "scope": "figure-table",
      "rule": "汇报精度提升时必须同句交代参数量或耗时折中代价，严禁连写单方面报喜的排比句。"
    }
  ]
}
```

每条规则通过 `scope`（4 选 1：`prose` 行文标点 / `figure-table` 图表排版 / `structure-rigor` 结构论证 / `rebuttal` 审稿回信），**自动配对同时注入给「写稿端 + 审核端」的系统提示词**：
- **写稿端**（大纲、写手、修稿员、排版员）在系统提示词头部看到这几句话 → **落笔严格照做**；
- **审核端**（初稿检查员、返修检查员、**盲读去 AI 检查员 `deai-checker`**、排版检查员）在系统提示词头部看到完全相同的这几句话 → **拿同一把尺子严格把关，违者直接打回 `REVISE`**！

*(安全细节：代码校验器硬性保证风格包里**只准写跨论文通用的纯写作/格式规矩**，一旦混入具体论文题目、实验数字、个人电脑路径或密钥直接拦截清洗——既保证盲读 `deai-checker` 0 剧透，又保证你把文件发给 B 或 C 时 **100% 零隐私泄露**！)*

---

### 2.3 怎么在写作或修稿前「先选定风格」？（各模式开局体验）

- **需要选风格的模式**：**模式 A（写新论文）**、**模式 E（审稿/导师意见返修）**（以及模式 C 提炼标准包时可选参考；模式 B 纯 PDF 转录与模式 D 纯查 `.bib` 文献属于忠实原文核对，不弹多余选单打扰你）。
- **开局三态聪明处理**：
  1. **你启动时已经点名了**（例如：*“用王老师的写作风格帮我返修这篇论文”* 或 `--style advisor-wang`）→ 直接挂载该风格开跑，不多问一句废话；
  2. **你没点名，且电脑或项目里存有 1 套或多套风格** → 总控在动笔前第一回合弹一个清爽的单选卡让你先拍板：
     - `(Recommended) 挂载「Bruce 极简无符号直述风格 (bruce-clean · 3 条规则)」`（你设定的默认风格自动排第一）
     - `挂载「王老师严谨改稿风格 (advisor-wang · 6 条规则)」`
     - `挂载「合作者 B 分享风格 (collaborator-b · 4 条规则)」`
     - `新建一套空白风格包（边写边攒，写完保存为新风格）`
     - `本次不挂载任何个人风格（仅按插件基础标准执行）`
  3. **第一次刚装插件、电脑里还是 0 套个人风格** → 直接按基础标准开跑不打扰；等第一篇写完你在过程中提了要求，复盘时一键存成你的第一套专属风格包。
- **锁定防串味**：一旦选定，系统立刻把该套风格复制锁定到当前项目的 `work/00-intake/active-style-profile.json`（及可读的 `.md`），本篇论文全程只认这套风格，哪怕你同时开另一个窗口用 B 的风格写另一篇论文，两边也 **100% 物理隔离不串味**。

---

### 2.4 多人之间怎么热插拔互传？（A 给 B、B 给 C、C 给我，两种零门槛方式）

1. **方式一：直接发文件即拷即用（连命令都不用敲！）**
   - 你把 `~/.accept-paper-swarm/styles/bruce-clean.style.json` 直接微信/邮件发给 B（或者放在共享论文仓库的 `inputs/author-styles/` 文件夹里）；
   - B 把这个文件丢进他电脑的 `~/.accept-paper-swarm/styles/` 或当前论文的 `inputs/author-styles/`，一启动 Swarm，选单里立刻自动出现这套风格！
2. **方式二：一行命令导入 / 导出 / 派生微调（不怕改坏别人给的原版）**
   ```bash
   # 把我的风格导出成一个干净文件发给 B
   node plugin/hooks/aps-runtime-cli.mjs style export --id bruce-clean --out ./bruce-clean.style.json

   # 把 B 发给我的文件装进我的电脑（可自己重命名，绝不覆盖我原有的风格）
   node plugin/hooks/aps-runtime-cli.mjs style import --in ./b-style.json --as collaborator-b

   # 觉得 B 的风格不错，想在他的基础上改一套自己的版本（保留 B 原版不动）
   node plugin/hooks/aps-runtime-cli.mjs style clone --from collaborator-b --to my-b-variant

   # 查看我电脑里现在共存的所有风格 / 切换默认首选风格
   node plugin/hooks/aps-runtime-cli.mjs style list
   node plugin/hooks/aps-runtime-cli.mjs style set-default --id bruce-clean
   ```

---

### 2.5 五道「防臃肿硬锁」：保证任何人的风格包永远只有精炼几句话

每写完或改完一篇论文，复盘员对照你在本篇聊天/拍板中提的新要求（自动记在 `work/blackboard/author-feedback.jsonl`），严格按 **5 条代码硬锁**维护当前这套风格包：
1. **没提新规矩就 `0` 变动**：本篇没新要求就直接报“当前风格无需增改”，严禁没话找话硬塞；
2. **单条硬限 1 句话（`<= 90` 字、严禁换行分段）**：超长或拆多段直接被代码打回浓缩；
3. **同类话题强制「原地合并改写（`UPDATE`）」**：比如你风格包里已有“禁圆括号塞数据”，这次你又说“方括号和斜杠描述数据也不行”，系统**禁止新加第 2 条**，直接把原第 1 条原地合并升级成一句话（**条数 `+0`，零膨胀！**）；
4. **支持「删（`DELETE`）」与“转代码后瘦身”**：不要的旧要求直接删；如果某条通用规矩后来写进了 `manuscript-lint` 代码硬检查器，复盘自动提醒从风格包删掉腾位置；
5. **每套风格硬封顶 `<= 15` 条 + 每次修改前自动备份快照**：装进 Agent 系统提示词永远不超过十几行；改得不满意随时 `style rollback --id <风格名>` **1 秒退回上一版**！

---

## 三、配套的另一半：自动查 Swarm 架构错误 + 写后总结架构优化点

个人风格包只管干净利落的写作规矩；而**“我们这套多智能体系统自己有没有 Bug、哪里设计得卡壳该优化”**则走完全独立的本机诊断通道（绝不写进任何风格包里）：

1. **三层自动查架构错误**：
   - **打包校验层（升级 [validate-plugin.mjs](file:///g:/vscode/antigravity-accept-paper-swarm/scripts/validate-plugin.mjs)）**：自动查 `plugin/hooks/` 模块有没有绕圈互相引用死锁、全角色在四平台配置和权限表里有没有漏配、控制新模块文件行数上限；
   - **开工前 0.2 秒体检层（`install.mjs --doctor` / `aps-runtime-cli.mjs doctor`）**：不花 Token，0.2 秒查清 Antigravity / Claude / Codex / Gemini 四平台装的版本和 Git 提交号一不一致、拦截钩子通不通、回信模板与本机 `xelatex`/PDF 工具齐不齐、所有已装风格包格式健不健康；
   - **运行期隐身黑匣子层（`plugin/hooks/lib-swarm-diagnostics.mjs`）**：平时顺利写稿 **0 输出、0 耗时**；一旦遇到**越权碰只读文件被回滚、钩子抛错、写好文件漏状态码被拦、同一规则连续打回 `>=2` 次左右互搏、外部编译进程挂死、脚本代码崩溃、宿主接口变化、或 Agent 主动发 `[swarm-bug: ...]` 吹哨**这 8 类真系统问题，当场自动脱敏生成《系统故障诊断单》（项目 `.accept-paper-swarm/diagnostics/SWARM_BUG_REPORT.md` + 全局 `~/.accept-paper-swarm/diagnostics/latest.md`，附一键修复提示词）。
2. **每写完一篇论文，顺手总结「Swarm 架构有哪些地方需要优化」**：
   - 在交稿后的同一张半页复盘卡下半部分，根据本篇真实运行数据（黑匣子记录、哪处反复打回、哪里中途被迫暂停申请扩大修改范围 `SCOPE_AMENDMENT`、哪项重复手工活该变脚本）列出 **1~3 条实打实的架构优化建议**（全程顺畅就写“本次架构零卡点”），自动按跨论文出现次数排优先级存入全局 **`~/.accept-paper-swarm/diagnostics/optimization-backlog.md`**。

---

## 四、眼见为实：写完一篇论文后你看到的那半页《极简复盘卡》样板

```markdown
# 论文收官极简复盘卡（RETRO-001 · 本次使用风格：bruce-clean「Bruce 极简无符号直述风格」）

## 一、个人写作风格包更新提案（共 1 条变动 · 更新后仍为 3/15 条，0 膨胀）
- **`OP-1` 【原地合并改写 `R-01` · 行文与标点】**（同步管住：写稿组 + 初稿/返修/盲读去AI审核组）
  - **原 `R-01`**：严禁在正文中用圆括号塞实验数据，一律用英文从句直述。
  - **新 `R-01`（1句话）**：严禁在正文中用圆括号、方括号、斜杠或破折号等符号描述实验数据与区间，所有数据一律用自然英文从句平实直述。
  - *依据*：本次写作中你提出不喜欢用括号或各种符号方式描述数据。

## 二、本次暴露的 Swarm 架构自身可优化点（已记入本机架构待办池，不进入风格包）
1. **🟡 [返修合同预判优化]**：本次 `@paper-reviser-2` 因《补充材料》同名角标中途暂停申请了 1 次扩权；建议优化 Wave 1 `critic-checker` 开局自动扫描补充材料同名符号一次性请示。
2. **🟢 [可选转代码硬门禁]**：若希望该无符号数据规则成为全插件所有风格的出厂硬底线，可回源码仓同步加固 `lib-prose-table-lint.mjs` (`M3`)。

## 三、请确认如何保存第一部分的风格变更？
- **(Recommended) A**：更新进当前使用的「Bruce 极简无符号直述风格 (`bruce-clean`)」（自动拍快照备份）
- **B**：不改原风格包，另存为一套新风格包（适合在别人分享给你的风格上派生自己的版本）
- **C**：仅作本篇单次要求，不修改任何风格包
```

---

## 五、高内聚模块划分与 6 步实施计划（[paper-tools-cli.mjs](file:///g:/vscode/antigravity-accept-paper-swarm/plugin/hooks/paper-tools-cli.mjs) 零增肥）

| 步骤 | 具体做什么 | 涉及文件 | 验收标准 |
| :-: | :--- | :--- | :--- |
| **第 1 步** | 新建**“隐身故障黑匣子 + 0.2 秒四平台体检医生”**独立模块，升级 `validate-plugin.mjs` 模块防绕圈与全角色对齐检查 | 新增 `plugin/hooks/lib-swarm-diagnostics.mjs`；更新 [validate-plugin.mjs](file:///g:/vscode/antigravity-accept-paper-swarm/scripts/validate-plugin.mjs) | 平时 0 开销；钩子报错与连续 `>=2` 次门禁打回自动出脱敏诊断单；模块循环引用 100% 阻断 |
| **第 2 步** | 新建**“可热插拔多人写作风格包引擎 + 写后极简复盘与架构待办池”**独立模块（支持多风格并存、即拷即用、导入/导出/派生克隆、5 道防臃肿硬锁、写+审含 `deai-checker` 双端系统提示词生成、1 秒快照回退） | 新增 `plugin/hooks/lib-style-profiles.mjs`（或 `lib-retro-curator.mjs` 高内聚模块） | 单条超 1 行/90 字拒收；同类规则强制合并；导入导出 100% 零隐私残留；多项目并行选不同风格互不串味 |
| **第 3 步** | 在 [aps-runtime-cli.mjs](file:///g:/vscode/antigravity-accept-paper-swarm/plugin/hooks/aps-runtime-cli.mjs) 挂载 `style`（热插拔风格管理）、`doctor`（体检）、`diagnose`（故障单）、`retro`（写后复盘），接通四平台钩子埋点与第 19 角色 `retro-curator` 权限锁，并为 `deai-checker` 白名单精准放行只读 `work/00-intake/active-style-profile.md` | [aps-runtime-cli.mjs](file:///g:/vscode/antigravity-accept-paper-swarm/plugin/hooks/aps-runtime-cli.mjs)、[lib-swarm-scope.mjs](file:///g:/vscode/antigravity-accept-paper-swarm/plugin/hooks/lib-swarm-scope.mjs)、[pre-tool-write.mjs](file:///g:/vscode/antigravity-accept-paper-swarm/plugin/hooks/pre-tool-write.mjs)、[hook-entry.mjs](file:///g:/vscode/antigravity-accept-paper-swarm/plugin/hooks/hook-entry.mjs)、[stop-gate.mjs](file:///g:/vscode/antigravity-accept-paper-swarm/plugin/hooks/stop-gate.mjs)、[shell-guard.mjs](file:///g:/vscode/antigravity-accept-paper-swarm/plugin/hooks/core/shell-guard.mjs) | `paper-tools-cli.mjs` 0 增肥；`deliverables/` 投稿包 0 杂物；`deai-checker` 能按选定风格严审但绝对读不到大纲/合同等剧透文件 |
| **第 4 步** | 编写 `retro-curator` 极简说明书，在总控加入**“模式 A/E 动笔前先选定写作风格 → 途中记录你的新偏好 → 交稿后半页复盘卡更新回当前风格或另存新风格”**，并在写稿组与审核组系统提示词接入当前激活风格槽 | 新增 `plugin/skills/accept-paper-swarm-retro-curator/SKILL.md`；更新总控与写审角色 `SKILL.md`、[brief-templates.md](file:///g:/vscode/antigravity-accept-paper-swarm/plugin/skills/accept-paper-swarm/references/brief-templates.md)、[briefs.mjs](file:///g:/vscode/antigravity-accept-paper-swarm/orchestrator/lib/briefs.mjs) | 动笔前可一键选你/B/C 的风格；选定后写手与审核员 100% 同步执行该风格 |
| **第 5 步** | 同步四平台（Antigravity / Claude / Codex / Gemini）编译打包、安装回执与卸载保护（升级或卸载插件默认永久保留 `~/.accept-paper-swarm/{styles,diagnostics}/`） | [build-targets.mjs](file:///g:/vscode/antigravity-accept-paper-swarm/scripts/build-targets.mjs)、[validate-targets.mjs](file:///g:/vscode/antigravity-accept-paper-swarm/scripts/validate-targets.mjs)、[install.mjs](file:///g:/vscode/antigravity-accept-paper-swarm/scripts/install.mjs)、`uninstall.{ps1,sh}`、`README.md`、`ARCHITECTURE.md` | 四平台编译与校验 100% 全绿、零原语残留 |
| **第 6 步** | 编写覆盖「多风格并存热插拔 + 跨人导入导出派生 + 写前选定不串味 + 5 道防臃肿锁 + 黑匣子抓错 + 架构待办池」的完整自动化测试 | 新增 `tests/style-profiles-and-diagnostics.test.mjs` 并同步既有角色数断言 | `npm run validate`、`npm run validate:targets`、`npm test` **100% 全绿通过** |
