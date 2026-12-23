# Accept Paper Swarm (`v1.6.0`) · iOS 26 果冻式液态玻璃推广页技术架构与四路并行冻结契约

- **文档路径**：`docs/specs/showcase-ui-arch.md`
- **架构版本**：`1.0.0-frozen`
- **责任角色**：`@architect`（基于 `gstack-plan-eng-review` 工程评审规范、用户 v2 全人话定稿方案、`docs/specs/showcase-ui-spec.md` 与 `DESIGN.md`）
- **服务下游**：Wave 2 四路并行开发（`fe-dev-1`、`fe-dev-2`、`fe-dev-3`、`be-dev`）及 Wave 3 测试/审计（`test-designer`、`qa-tester`、`reviewer-cso`、`debugger`）
- **最高工程红线**：**全程 0 字节触碰既有仓库业务资产**（严禁修改 `plugin/**`、`scripts/**`、`tests/**`、`hosts/**`、`orchestrator/**`、`examples/**`、`README.md`、`ARCHITECTURE.md`、`package.json`、`install.*`、`uninstall.*`）。

---

## 1. 架构总览、双方案比选（Design-Twice）与模块职责边界

### 1.1 双方案比选（Two Shapes Before One）

| 评估维度 | **方案 A（采纳）：声明式双语纯数据 SSOT + 无状态视图编排 + 独立物理引擎 + 安全内联打包器** | 方案 B（否决）：静态双语双节点 HTML（`<span lang="zh">...</span><span lang="en">...</span>`）+ CSS 显隐 |
| :--- | :--- | :--- |
| **高内聚 / 单一职责** | `showcase-content.js` 独占中英双语全人话文案与结构化元数据；`styles/*.css` 独占 L1–L6 光学材质与响应式 Bento 布局；`liquid-physics.js` 独占指针追光、微倾角与果冻弹簧滑块几何；`app.js` 独占状态机、DOM 渲染与三级剪贴板降级。 | 文案硬编码进 `index.html`，单文件膨胀至 `>2500` 行，视图结构与双语文案严重纠缠。 |
| **低耦合 / 并行度** | **100% 四路无锁并行**：`fe-dev-1`、`fe-dev-2`、`fe-dev-3`、`be-dev` 物理文件零交集，通过本文档冻结的 `window.APS_SHOWCASE_DATA`、DOM ID 与 CSS 类名契约一次性合拢。 | `fe-dev-1` 与 `fe-dev-3` 争抢 `index.html`，破坏单写者隔离边界，且极易发生中英文 DOM 结构漂移。 |
| **双协议兼容（`file://` & `https://`）** | 经典 `<script defer src="./...">` 顺序挂载 `window.*` 命名空间，Windows/macOS 本地双击 `file://` 零 CORS 报错；`build-portable.mjs` 函数式替换内联生成单文件便携版。 | 双份 DOM 导致无障碍阅读器（Screen Reader）与复制选区存在隐藏节点干扰，且难以用 `node:vm` 对中英同构度做 `O(N)` 静态断言。 |

### 1.2 八项架构坏味道自检（8 Red Flags Screen）

1. **Shallow module（浅模块）**：已消除。`APSLiquidPhysics` 对外仅暴露 `init()`、`syncSegmented()`、`refresh()` 三个方法，内部完整封装 RAF 节流、Safari/Firefox 折射探测、`±2deg` 倾角限幅与 `prefers-reduced-motion` 监听。
2. **Information leakage（信息泄漏）**：已消除。`showcase-content.js` 不含任何 HTML 标签或 CSS 类名；语义图标仅传递枚举键 `IconKey`，由 `app.js` 的 `ICON_MAP` 统一渲染双色光学内联 SVG。
3. **Temporal decomposition（按时间切分）**：已消除。模块按知识域（数据契约 / 光学样式 / 物理引擎 / 交互状态机 / 构建与校验）切分，而非按生命周期步骤切分。
4. **Pass-through method（透传空壳）**：已消除。无多余包装层。
5. **Split ownership（状态双写）**：已消除。所有持久化 UI 状态由 `app.js` 的 `ShowcaseStateStore` 唯一持有并同步根属性（`html[data-theme]`、`html[lang]`、`body[data-poster-mode]`）。
6. **Two ways to do one task（同责双路）**：已消除。全站 4 处分段胶囊控制器统一复用 `.lg-segmented` + `.lg-segmented-thumb` + `APSLiquidPhysics.syncSegmented()`；全站所有复制按钮统一走 `[data-copy-target]` / `[data-copy-kind]` 三级剪贴板管线。
7. **Importable internals（私有实现外泄）**：已消除。全部浏览器脚本使用 IIFE 闭包隔离内部函数，仅向 `window` 暴露 `Object.freeze` 冻结的显式公共契约对象。
8. **Hand-synced list（手工双份列表）**：已消除。`zh` 与 `en` 共享同一套 ID 枚举，且由 `verify-showcase.mjs` 递归执行 `assertIsomorphicShape(data.zh, data.en)` 构建期强校验，任何字段缺失直接报错阻断。

### 1.3 目录拓扑与 Wave 2 四路并行单写者矩阵

```text
antigravity-accept-paper-swarm/
├── showcase/
│   ├── index.html                    # [fe-dev-3] 薄语义骨架 + 防闪烁首帧脚本 + 内联 #ios26-liquid-refract SVG 滤镜
│   ├── data/
│   │   └── showcase-content.js       # [fe-dev-1] window.APS_SHOWCASE_DATA（中英 100% 同构全人话数据 SSOT）
│   ├── styles/
│   │   ├── tokens.css                # [fe-dev-2] 深空/昼光双主题设计令牌、AAA 对比度色板、圆角层级与物理曲线变量
│   │   ├── liquid-glass.css          # [fe-dev-2] L1-L6 液态果冻玻璃原语、菲涅尔亮唇边、分段滑块、拟真 PDF 样式、Toast
│   │   └── layout.css                # [fe-dev-2] 第 0-6 幕非对称 Apple Bento 布局、海报紧凑模式、1440/768/375 零溢出响应式
│   ├── scripts/
│   │   ├── liquid-physics.js         # [fe-dev-3] window.APSLiquidPhysics（折射降级探测、RAF 指针追光/微倾角、滑块果冻拉伸）
│   │   └── app.js                    # [fe-dev-3] window.APSShowcaseApp（状态持久化、双语渲染、SVG 图标库、三级剪贴板降级）
│   ├── build-portable.mjs            # [be-dev]   零依赖单文件便携 HTML 打包器 -> dist/accept-paper-swarm-showcase.html
│   └── verify-showcase.mjs           # [be-dev]   零依赖自动化校验套件（同构度 / 58 项黑话词界拦截 / 零 Emoji / 便携包语法）
└── dist/
    └── accept-paper-swarm-showcase.html # [be-dev] 可微信/邮件单文件直发的离线便携版（与 showcase/index.html 100% 等价）
```

| 并行角色 | 独占可写路径（Allow） | 输入依赖契约 | 交付自检命令 |
| :--- | :--- | :--- | :--- |
| **`fe-dev-1`** | `showcase/data/showcase-content.js` | 本文档 §3 `window.APS_SHOWCASE_DATA` + PRD §2–§3 定稿文案 | `node -e "const vm=require('node:vm'),fs=require('node:fs');const ctx={window:{}};vm.runInNewContext(fs.readFileSync('showcase/data/showcase-content.js','utf8'),ctx);console.log(Object.keys(ctx.window.APS_SHOWCASE_DATA));"` |
| **`fe-dev-2`** | `showcase/styles/tokens.css`<br>`showcase/styles/liquid-glass.css`<br>`showcase/styles/layout.css` | 本文档 §4 DOM ID / CSS 类名 / CSS 变量表 + `DESIGN.md` L1–L6 | 检查 3 个 CSS 文件零外部 `@import`、零未定义核心变量、完整覆盖 Dark/Light/Poster/Reduced-Motion/375px |
| **`fe-dev-3`** | `showcase/index.html`<br>`showcase/scripts/liquid-physics.js`<br>`showcase/scripts/app.js` | 本文档 §2–§5 数据读取、DOM 结构、类名与四路径降级规范 | `node -e "const vm=require('node:vm'),fs=require('node:fs');new vm.Script(fs.readFileSync('showcase/scripts/liquid-physics.js','utf8'));new vm.Script(fs.readFileSync('showcase/scripts/app.js','utf8'));console.log('SYNTAX_OK');"` |
| **`be-dev`** | `showcase/build-portable.mjs`<br>`showcase/verify-showcase.mjs`<br>`dist/accept-paper-swarm-showcase.html` | 本文档 §2.3 & §6 打包转义与 V1–V8 校验契约 | `node showcase/build-portable.mjs && node showcase/verify-showcase.mjs` |

---

## 2. 双协议（`file://` & `http(s)://`）零跨域运行与单文件打包契约

### 2.1 严禁事项（防止 Windows / macOS 双击 `file://` 崩溃）

1. **严禁 `<script type="module">` 与 ES Module 语法**：浏览器在 `file://` 协议下加载 `<script type="module" src="./...">` 会直接触发 `CORS policy: Cross origin requests are only supported for protocol schemes: http, https` 致命拦截！因此 `showcase/data/*.js` 与 `showcase/scripts/*.js` **必须采用经典 IIFE 脚本**（严禁出现顶层 `import` / `export` 语句）。
2. **严禁 `fetch()` / `XMLHttpRequest` 读取本地 JSON 或 SVG**：所有数据通过 `<script defer src="./data/showcase-content.js">` 同步注入 `window.APS_SHOWCASE_DATA`；所有图标内联在 `app.js` 的 `ICON_MAP` 与 `index.html` 中。
3. **严禁外部联网阻塞资源**：严禁加载 Google Fonts CDN、unpkg/jsdelivr 脚本或外链图片；断网飞行模式下双击 `showcase/index.html` 或 `dist/accept-paper-swarm-showcase.html` 必须 `<50ms` 首屏完整渲染且 Console 零报错。
4. **严禁硬编码 `http://localhost` 或绝对磁盘路径**：静态资源引用统一使用相对路径 `./styles/...`、`./data/...`、`./scripts/...`。

### 2.2 `showcase/index.html` 资源加载顺序与首帧防闪烁契约

`showcase/index.html` 必须严格遵守以下 `<head>` 与 `<body>` 挂载顺序：

```html
<!DOCTYPE html>
<html lang="zh-CN" data-lang="zh" data-theme="dark" data-refract="svg">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Accept Paper Swarm · 19 人 AI 论文写作与审稿返修团队</title>
  <meta name="description" content="把代码、实验表格和几篇顶刊范文交给我们，还你一篇能直接投稿的 LaTeX 论文。">
  <link rel="stylesheet" href="./styles/tokens.css">
  <link rel="stylesheet" href="./styles/liquid-glass.css">
  <link rel="stylesheet" href="./styles/layout.css">
  <!-- 同步首帧状态恢复（<1ms，彻底消除 F5 刷新昼夜主题/语言闪烁，try/catch 兜底 file:// 隐私沙箱） -->
  <script id="aps-boot-state">
    (function () {
      var defaults = {
        lang: 'zh',
        theme: 'dark',
        posterMode: false,
        painFilter: 'compare',
        activeScenario: 'full-paper',
        activeTeamGroup: 'group-1',
        activeHost: 'antigravity',
        activeShell: 'powershell'
      };
      var restored = {};
      try {
        var raw = window.localStorage && window.localStorage.getItem('aps_showcase_state_v1');
        if (raw) restored = JSON.parse(raw) || {};
      } catch (_err) {
        restored = {};
      }
      var lang = restored.lang === 'en' ? 'en' : defaults.lang;
      var theme = restored.theme === 'light' ? 'light' : defaults.theme;
      var root = document.documentElement;
      root.setAttribute('data-theme', theme);
      root.setAttribute('data-lang', lang);
      root.setAttribute('lang', lang === 'en' ? 'en' : 'zh-CN');
      window.__APS_BOOT_STATE__ = {
        lang: lang,
        theme: theme,
        posterMode: Boolean(restored.posterMode),
        painFilter: ['compare', 'pain', 'solution'].indexOf(restored.painFilter) >= 0 ? restored.painFilter : defaults.painFilter,
        activeScenario: ['full-paper', 'paper-revision', 'style-pack', 'pdf-to-md', 'bib-audit'].indexOf(restored.activeScenario) >= 0 ? restored.activeScenario : defaults.activeScenario,
        activeTeamGroup: typeof restored.activeTeamGroup === 'string' && /^group-[1-9]$/.test(restored.activeTeamGroup) ? restored.activeTeamGroup : defaults.activeTeamGroup,
        activeHost: ['antigravity', 'claude-code', 'codex', 'gemini-cli', 'aps-swarm'].indexOf(restored.activeHost) >= 0 ? restored.activeHost : defaults.activeHost,
        activeShell: ['powershell', 'bash'].indexOf(restored.activeShell) >= 0 ? restored.activeShell : defaults.activeShell
      };
    })();
  </script>
</head>
<body data-poster-mode="false">
  <!-- 1. 无障碍首焦点跳链 -->
  <!-- 2. 零布局占地 #ios26-liquid-refract 内联 SVG 滤镜 -->
  <!-- 3. L1 .lg-aurora-canvas 弥散极光底 -->
  <!-- 4. #lg-toast 顶部动态岛反馈胶囊 -->
  <!-- 5. Act 0 #top-nav -->
  <!-- 6. <main id="main-content"> Act 1..Act 6 </main> -->
  <!-- 7. #site-footer -->
  <script defer src="./data/showcase-content.js"></script>
  <script defer src="./scripts/liquid-physics.js"></script>
  <script defer src="./scripts/app.js"></script>
</body>
</html>
```

### 2.3 单文件便携版打包转义契约（`showcase/build-portable.mjs`）

`be-dev` 在实现 `showcase/build-portable.mjs` 将 `showcase/index.html` 合并输出至 `dist/accept-paper-swarm-showcase.html` 时，**必须遵守以下 4 条防损坏铁律**：

1. **必须使用函数式 `replace(regex, () => replacement)`**：
   - `showcase-content.js` 中包含 `$HOME\.accept-paper-swarm\repo`、`$accept-paper-swarm` 等含 `$` 字符的真实命令。若直接写 `html.replace(tagRegex, jsText)`，JavaScript `String.prototype.replace` 会把 `$&`、`$` `、`$' ` 解析为正则替换宏导致打包后的代码被静默篡改！**必须写作 `html.replace(tagRegex, () => inlinedTag)`**。
2. **安全转义闭合标签序列**：
   - 内联 CSS 时，将内容中任何 `</style`（不区分大小写）安全转义为 `<\/style`；
   - 内联 JS 时，将内容中任何 `</script`（不区分大小写）安全转义为 `<\/script`，并剥离原 `<script>` 标签上的 `defer` 与 `src` 属性（输出 `<script data-bundled-src="./data/showcase-content.js">\n...\n</script>`），保证在 `</body>` 前按 `showcase-content.js` → `liquid-physics.js` → `app.js` 同步顺序执行。
3. **路径安全边界**：
   - 解析 `href` / `src` 时使用 `path.resolve(showcaseDir, relPath)` 并断言目标路径位于 `showcaseDir` 内部（阻断 `..` 路径穿越）。
4. **打包后自检**：
   - 断言生成的 `dist/accept-paper-swarm-showcase.html` 中不再残留任何 `<link[^>]+rel=["']stylesheet["']` 或 `<script[^>]+src=` 外链引用，且所有内联 `<script>` 块均可通过 `new vm.Script(code)` 语法编译。

---

## 3. 双语纯人话数据契约（`window.APS_SHOWCASE_DATA` —— `fe-dev-1` 唯一交付接口）

### 3.1 总体约束

1. `showcase/data/showcase-content.js` 使用 IIFE 包裹，将完整数据深冻结（递归 `deepFreeze`）后挂载到 `window.APS_SHOWCASE_DATA`。
2. **`zh` 与 `en` 必须 100% 键结构与数组长度同构**：`window.APS_SHOWCASE_DATA.zh` 与 `window.APS_SHOWCASE_DATA.en` 的每一个对象键名、嵌套层级、数组长度、对应元素的 `id` / `icon` / `bentoSpan` / `kind` 枚举值必须完全一致。
3. **零黑话与零 AI 套话**：
   - 主阅读流（除 `locale.geekDrawer` 以外的所有字段）**严禁命中 `docs/specs/showcase-ui-spec.md` §2.2 中的 58 项 `BANNED_MAIN_JARGON` 与 6 项 `BANNED_EN_AI_SLOP`**！
   - **特别排雷提醒 `fe-dev-1`**：切勿在英文或中文主界面（包括反面举例！）中写出 `"delve"`、`"tapestry"`、`"SHA-256"`、`"TCB"`、`"Mode A"`..`"Mode E"`、`"模式 A"`..`"模式 E"`、`"Wave 0"`..`"Wave 4"` 等词条，确保自动化扫描 100% 零命中！
   - **特别注意**：`BANNED_MAIN_JARGON` 列表本身**绝对不要**放进 `showcase-content.js` 文件内（该词表由 `showcase/verify-showcase.mjs` 独立持有），避免源码扫描自命中。
4. **零原生彩色 Emoji**：所有字符串中严禁包含彩色 Emoji（如 `🚀`、`🔥`、`✨`、`📄`、`🔒`、`🔴`、`🟢`、`✅`、`⚠️`、`❌`）；允许使用标准单色排版符号（`①`–`⑤`、`↓`、`⇄`、`·`、`—`、`⌘`），所有图标统一通过下表冻结的 `IconKey` 字段声明。

### 3.2 冻结光学 SVG 图标键枚举（`IconKey` —— `fe-dev-1` 与 `fe-dev-3` 严格对齐）

`fe-dev-1` 在数据对象中的所有 `icon` 字段只能取值自以下 **30 个冻结 `IconKey`**；`fe-dev-3` 在 `app.js` 的 `ICON_MAP` 中必须完整实现这 30 个双色光学 SVG 图标（`viewBox="0 0 24 24"`，`1.75px` 描边 + `0.16` 透明度光学内芯填充，并提供默认晶体回退图标防止空指针）：

```ts
type IconKey =
  | 'crystal-logo'     // 品牌多面光学晶体图标
  | 'shield-lock'      // 只读锁 / 原稿保护
  | 'search-check'     // 联网文献真伪核查
  | 'eye-off'          // 独立盲读隔离 / 洗 AI 翻译腔
  | 'files-trio'       // 三份成品 PDF 齐出
  | 'copy'             // 复制指令
  | 'check'            // 复制成功对勾
  | 'arrow-down'       // 向下跳转锚点
  | 'external-link'    // 新窗口外链箭头
  | 'github'           // GitHub 徽标
  | 'sun'              // 昼光冰晶主题图标
  | 'moon'             // 深空极光主题图标
  | 'frame-poster'     // 海报紧凑截图模式图标
  | 'alert-octagon'    // 单 AI 翻车痛点警示图标（替代红点 Emoji）
  | 'shield-check'     // 19 人团队兜底盾牌图标（替代绿点 Emoji）
  | 'code-csv'         // 实验代码与 CSV 表格
  | 'book-exemplar'    // 顶刊参考范文 PDF
  | 'layout-template'  // 官方 LaTeX 模板 / 版面测量
  | 'sparkles-clean'   // 去 AI 味 / 文风提炼
  | 'file-check'       // 洁净终稿 PDF
  | 'file-diff'        // 纯蓝高亮对比 PDF
  | 'mail-reply'       // 逐条审稿回复信 PDF
  | 'pen-paper'        // 场景 1：从零写新论文
  | 'git-revision'     // 场景 2：按审稿意见改稿+写回信
  | 'layers-playbook'  // 场景 3：顶刊写作套路打包
  | 'file-markdown'    // 场景 4：PDF 无损转 Markdown
  | 'bib-audit'        // 场景 5：参考文献全面体检
  | 'compass-editor'   // 总编管家 / 统筹导航
  | 'users-pair'       // 一人干活 ⇄ 一人挑刺搭档
  | 'terminal-cli';    // 命令行 / 极客子命令 / 宿主终端
```

### 3.3 `window.APS_SHOWCASE_DATA` 精确 TypeScript / JSDoc 接口定义

```ts
interface ShowcaseDataRoot {
  readonly schemaVersion: '1.0.0';
  readonly meta: ShowcaseMeta;
  readonly zh: ShowcaseLocaleBundle;
  readonly en: ShowcaseLocaleBundle;
}

interface ShowcaseMeta {
  readonly productName: 'Accept Paper Swarm';
  readonly versionFull: 'v1.6.0';
  readonly versionShort: 'v1.6';
  readonly repoUrl: 'https://github.com/cxbrucewayen/antigravity-accept-paper-swarm';
  readonly license: 'MIT';
  readonly nodeRequirement: 'Node.js >= 20';
  readonly storageKey: 'aps_showcase_state_v1';
  readonly defaultLang: 'zh';
  readonly defaultTheme: 'dark';
  readonly defaultPosterMode: false;
  readonly defaultPainFilter: 'compare';
  readonly defaultScenarioId: 'full-paper';
  readonly defaultTeamGroupId: 'group-1';
  readonly defaultHostId: 'antigravity';
  readonly defaultShellId: 'powershell';
}

interface ShowcaseLocaleBundle {
  readonly ui: UiStrings;
  readonly nav: NavContent;
  readonly hero: HeroContent;
  readonly painSection: PainSectionMeta;
  readonly painPoints: readonly PainPointCard[];          // 精确长度 = 6
  readonly scenariosSection: ScenariosSectionMeta;
  readonly scenarios: readonly ScenarioItem[];            // 精确长度 = 5
  readonly team: TeamContent;                             // 1 总编 + 4 阶段 + 9 组(18人) + 5 突发协同
  readonly guaranteesSection: SectionHeaderMeta;
  readonly guarantees: readonly GuaranteeCard[];          // 精确长度 = 4
  readonly acknowledgements: AcknowledgementsContent;     // 精确长度 = 22
  readonly geekDrawer: GeekDrawerContent;                 // 精确长度 = 17（唯一允许出现 CLI 子命令名并挂载于 #geek-drawer）
  readonly quickstart: QuickstartContent;                 // 5 宿主 + 懒人提示词 + PS/Bash + 6 行目录图
  readonly footer: FooterContent;                         // 纯 GitHub + 6 兄弟开源集群，零个人社交引流
}

interface UiStrings {
  readonly pageTitle: string;
  readonly pageDescription: string;
  readonly skipToContent: string;
  readonly copyBtn: string;                 // zh: "一键复制" | en: "Copy"
  readonly copiedBtn: string;               // zh: "已复制" | en: "Copied"
  readonly copyInstallPromptBtn: string;    // zh: "一键复制自动安装提示词" | en: "Copy Auto-Install Prompt"
  readonly copyLaunchPromptBtn: string;     // zh: "一键复制启动话术" | en: "Copy Launch Prompt"
  readonly copyShellCmdBtn: string;         // zh: "复制终端命令" | en: "Copy Shell Command"
  readonly copyHostCmdBtn: string;          // zh: "复制当前环境安装命令" | en: "Copy Host Install Command"
  readonly toastCopySuccess: string;        // zh: "已复制到剪贴板，直接粘贴发给 AI 即可" | en: "Copied to clipboard—paste directly into your AI tool"
  readonly toastCopyFallback: string;       // zh: "已为你选中全部指令，请按 Ctrl+C / ⌘C 复制" | en: "Command selected—press Ctrl+C / ⌘C to copy"
  readonly toastPosterOn: string;           // zh: "已开启紧凑截图排版" | en: "Compact screenshot layout active"
  readonly toastPosterOff: string;          // zh: "已恢复标准舒展排版" | en: "Standard reading layout restored"
  readonly manualCopyInlineHint: string;    // 剪贴板完全受限时的框内内联温和提示（零 alert）
  readonly langSwitchAria: string;
  readonly themeSwitchAria: string;
  readonly posterSwitchAria: string;
  readonly githubLinkAria: string;
  readonly expandGroupLabel: string;        // zh: "展开职责与死规矩" | en: "Inspect duties & red lines"
  readonly expandedGroupLabel: string;      // zh: "当前展开" | en: "Expanded"
}

/* ---------------- 第 0 幕：悬浮果冻胶囊导航栏 ---------------- */
interface NavContent {
  readonly brandName: 'Accept Paper Swarm';
  readonly versionBadge: 'v1.6';
  readonly backToTopAria: string;
  readonly anchors: readonly [
    { readonly id: 'pain-points'; readonly href: '#pain-points'; readonly label: string },
    { readonly id: 'scenarios';   readonly href: '#scenarios';   readonly label: string },
    { readonly id: 'team';        readonly href: '#team';        readonly label: string },
    { readonly id: 'guarantees';  readonly href: '#guarantees';  readonly label: string },
    { readonly id: 'quickstart';  readonly href: '#quickstart';  readonly label: string }
  ];
  readonly langToggle: { readonly zhLabel: '中'; readonly enLabel: 'EN' };
  readonly themeToggle: { readonly darkLabel: string; readonly lightLabel: string };
  readonly posterToggle: { readonly label: string; readonly activeLabel: string };
  readonly githubLabel: 'GitHub';
}

/* ---------------- 第 1 幕：Hero 主舞台 ---------------- */
interface HeroContent {
  readonly eyebrow: string;
  readonly headlineLines: readonly [string, string]; // 两行主标题（PRD §3 Act 1）
  readonly subheadline: string;
  readonly badges: readonly [
    { readonly id: 'readonly';   readonly icon: IconKey; readonly label: string },
    { readonly id: 'literature'; readonly icon: IconKey; readonly label: string },
    { readonly id: 'blind-deai'; readonly icon: IconKey; readonly label: string },
    { readonly id: 'trio-pdf';   readonly icon: IconKey; readonly label: string }
  ];
  readonly primaryCta: { readonly label: string; readonly icon: IconKey };
  readonly secondaryCta: { readonly label: string; readonly href: '#scenarios'; readonly icon: IconKey };
  readonly pipeline: {
    readonly ariaLabel: string;
    readonly inputPod: {
      readonly stepTag: string;
      readonly title: string;
      readonly lockBadge: string; // zh: "全程只读不碰" | en: "Strictly Read-Only"
      readonly icon: IconKey;
      readonly items: readonly [
        { readonly icon: IconKey; readonly title: string; readonly detail: string },
        { readonly icon: IconKey; readonly title: string; readonly detail: string },
        { readonly icon: IconKey; readonly title: string; readonly detail: string }
      ];
    };
    readonly gatesPod: {
      readonly stepTag: string;
      readonly title: string;
      readonly statusBadge: string;
      readonly gates: readonly [
        { readonly step: '01'; readonly icon: IconKey; readonly label: string },
        { readonly step: '02'; readonly icon: IconKey; readonly label: string },
        { readonly step: '03'; readonly icon: IconKey; readonly label: string },
        { readonly step: '04'; readonly icon: IconKey; readonly label: string }
      ];
    };
    readonly outputPod: {
      readonly stepTag: string;
      readonly title: string;
      readonly cleanBadge: string; // zh: "独立目录交付" | en: "Clean Output Folder"
      readonly icon: IconKey;
      readonly items: readonly [
        { readonly icon: IconKey; readonly title: string; readonly tag: string },
        { readonly icon: IconKey; readonly title: string; readonly tag: string },
        { readonly icon: IconKey; readonly title: string; readonly tag: string }
      ];
    };
  };
}

/* ---------------- 第 2 幕：6 大痛点共鸣对比舱 ---------------- */
interface PainSectionMeta {
  readonly eyebrow: string;
  readonly title: string;
  readonly subtitle: string;
  readonly singleAiBadge: string; // zh: "平时用单 AI" | en: "Solo AI Chatbot"
  readonly teamBadge: string;     // zh: "交给 19 人团队" | en: "19-Agent Editorial Team"
  readonly filters: readonly [
    { readonly id: 'compare';  readonly label: string },
    { readonly id: 'pain';     readonly label: string },
    { readonly id: 'solution'; readonly label: string }
  ];
}

interface PainPointCard {
  readonly id: 'fake-citations' | 'drifted-decimals' | 'ai-cliches' | 'lazy-pdf' | 'collateral-edits' | 'desynced-reply';
  readonly indexLabel: '01' | '02' | '03' | '04' | '05' | '06';
  readonly icon: IconKey;
  readonly title: string;
  readonly painText: string;
  readonly solveLead: string; // 加粗的一句话核心兜底结论
  readonly solveText: string; // 紧接在 solveLead 后的详细大白话解释
}

/* ---------------- 第 3 幕：5 大日常科研场景交互沙盘 ---------------- */
interface ScenariosSectionMeta {
  readonly eyebrow: string;
  readonly title: string;
  readonly subtitle: string;
  readonly fieldLabels: {
    readonly whenToUse: string;
    readonly youProvide: string;
    readonly teamDoes: string;
    readonly youGet: string;
    readonly launchPrompt: string;
  };
}

type ScenarioId = 'full-paper' | 'paper-revision' | 'style-pack' | 'pdf-to-md' | 'bib-audit';

interface ScenarioItem {
  readonly id: ScenarioId;
  readonly tabLabel: string;        // 如 "① 从零写一篇新论文"（严禁含 Mode A..E！）
  readonly shortBadge: string;      // 如 "写新论文" / "New Manuscript"
  readonly icon: IconKey;
  readonly title: string;
  readonly whenToUse: string;
  readonly youProvide: readonly string[];
  readonly teamDoes: readonly string[];   // 3~4 条有序人话步骤
  readonly youGet: readonly string[];
  readonly launchPrompt: string;          // 100% 零黑话真实可运行启动话术
  readonly revisionTriptych: RevisionTriptychSpec | null; // 仅 id === 'paper-revision' 时非 null
}

/* 场景 ② 专属：返修三联拟真 PDF 预览窗数据结构 */
interface RevisionTriptychSpec {
  readonly heading: string;
  readonly subheading: string;
  readonly sheets: readonly [
    RevisionCleanSheet,
    RevisionMarkedSheet,
    RevisionResponseSheet
  ];
}

interface RevisionCleanSheet {
  readonly kind: 'clean';
  readonly fileName: 'paper_revised.pdf';
  readonly badge: string;           // zh: "直接上传期刊主稿" | en: "Upload as Main Manuscript"
  readonly icon: 'file-check';
  readonly paperSectionTitle: string; // 如 "3.2 Ablation on Dynamic Routing"
  readonly paragraphBefore: string;
  readonly equationTex: string;     // 如 "L_total = L_task + λ · L_reg"
  readonly tableCaption: string;    // 如 "Table 2: Accuracy & Latency on Benchmark-X"
  readonly tableRows: readonly [
    readonly [string, string, string],
    readonly [string, string, string]
  ];
  readonly cleanParagraphAfter: string;
}

interface RevisionMarkedSheet {
  readonly kind: 'marked';
  readonly fileName: 'paper_marked_for_reviewers.pdf';
  readonly badge: string;           // zh: "供审稿人秒看改了哪" | en: "Upload as Marked Copy"
  readonly icon: 'file-diff';
  readonly legendBlue: string;      // zh: "纯蓝：精准修改处" | en: "Blue: Surgical Edit"
  readonly legendOrange: string;    // zh: "深橙：待作者确认" | en: "Orange: Author Confirm"
  readonly untouchedTag: string;    // zh: "未动段落 · 标点零改动" | en: "Untouched · 0 Bytes Changed"
  readonly untouchedExcerpt: string;
  readonly blueAddedText: string;   // 使用 .pdf-mark-blue (#0000FF) 渲染的修改后学术语句
  readonly orangeAuthorCheck: string; // 使用 .pdf-mark-orange (#E66100) 渲染的待作者确认胶囊文案
}

interface RevisionResponseSheet {
  readonly kind: 'response';
  readonly fileName: 'response-to-reviewers.pdf';
  readonly badge: string;           // zh: "图表页码随正文自动联动" | en: "Auto-Synced Numbers & Excerpts"
  readonly icon: 'mail-reply';
  readonly reviewerHeader: string;  // "Reviewer #2 · Comment 3"
  readonly reviewerQuote: string;
  readonly politeReply: string;
  readonly xrefBadges: readonly ['Fig. 4', 'Table 2', 'Page 6, Sec 3.2'];
  readonly verbatimLabel: string;
  readonly verbatimQuote: string;   // 与 MarkedSheet.blueAddedText 逐字吻合的摘录句
}

/* ---------------- 第 4 幕：19 人学术编辑部分工图景 ---------------- */
interface TeamContent {
  readonly eyebrow: string;
  readonly title: string;
  readonly subtitle: string;
  readonly coordinator: {
    readonly badge: string;         // zh: "全局统筹 · 1 人" | en: "Global Orchestration · 1 Agent"
    readonly icon: 'compass-editor';
    readonly title: string;         // zh: "总编管家（总控）" | en: "Managing Editor (Coordinator)"
    readonly summary: string;
    readonly highlights: readonly [string, string, string];
  };
  readonly fieldLabels: {
    readonly maker: string;         // zh: "谁负责干活产出" | en: "Who Produces"
    readonly checker: string;       // zh: "谁负责铁面挑刺" | en: "Who Scrutinizes"
    readonly redLine: string;       // zh: "绝不越界的死规矩" | en: "Hard Red Line"
  };
  readonly stages: readonly [
    { readonly id: 'stage-1'; readonly stepBadge: 'Stage 1'; readonly title: string },
    { readonly id: 'stage-2'; readonly stepBadge: 'Stage 2'; readonly title: string },
    { readonly id: 'stage-3'; readonly stepBadge: 'Stage 3'; readonly title: string },
    { readonly id: 'stage-4'; readonly stepBadge: 'Stage 4'; readonly title: string }
  ];
  readonly groups: readonly TeamGroupCard[]; // 精确长度 = 9，headcount 之和必须 === 18
  readonly emergenciesTitle: string;
  readonly emergenciesSubtitle: string;
  readonly emergencies: readonly EmergencyCard[]; // 精确长度 = 5
}

interface TeamGroupCard {
  readonly id: 'group-1' | 'group-2' | 'group-3' | 'group-4' | 'group-5' | 'group-6' | 'group-7' | 'group-8' | 'group-9';
  readonly stageId: 'stage-1' | 'stage-2' | 'stage-3' | 'stage-4';
  readonly groupNumber: '01' | '02' | '03' | '04' | '05' | '06' | '07' | '08' | '09';
  readonly headcount: 1 | 2 | 3;    // 2+2+2+2 + 1+3+2 + 2 + 2 === 18
  readonly countBadge: string;      // 如 "2 人搭档" / "3 人双审组"
  readonly icon: IconKey;
  readonly name: string;
  readonly tagline: string;         // 卡片折叠态也可见的一句话通俗配对摘要
  readonly makerDuty: string;
  readonly checkerDuty: string;
  readonly redLine: string;
}

interface EmergencyCard {
  readonly id: 'missing-cite' | 'code-verify' | 'page-overflow' | 'reviewer-misread' | 'author-call';
  readonly number: '01' | '02' | '03' | '04' | '05';
  readonly icon: IconKey;
  readonly trigger: string;
  readonly resolution: string;
}

/* ---------------- 第 5 幕：4 大防翻车硬保障 + 22 开源致谢 + 极客折叠抽屉 ---------------- */
interface SectionHeaderMeta {
  readonly eyebrow: string;
  readonly title: string;
  readonly subtitle: string;
}

interface GuaranteeCard {
  readonly id: 'readonly-lock' | 'maker-checker-separation' | 'measured-pdf-geometry' | 'three-round-cap';
  readonly bentoSpan: 'wide' | 'narrow'; // Row 1: ['wide','narrow'] (7:5), Row 2: ['narrow','wide'] (5:7)
  readonly icon: IconKey;
  readonly chip: string;
  readonly title: string;
  readonly description: string;
}

interface AcknowledgementsContent {
  readonly title: string;
  readonly subtitle: string;
  readonly items: readonly AcknowledgementItem[]; // 精确长度 = 22（PRD §3 Act 5 全部 22 项）
}

interface AcknowledgementItem {
  readonly index: number;           // 1..22
  readonly name: string;
  readonly url: string;             // https://github.com/...
  readonly borrowedIdea: string;    // 一句话说明吸收的优秀思路（主阅读流中同样保持零内部黑话代号）
}

interface GeekDrawerContent {
  readonly summaryLabel: string;
  readonly introNote: string;
  readonly cliBadge: string;        // "Node.js >= 20 · Zero Dependencies · <100ms"
  readonly subcommands: readonly GeekSubcommandItem[]; // 精确长度 = 17
}

interface GeekSubcommandItem {
  readonly index: number;           // 1..17
  readonly name: string;            // 如 "init-workspace" .. "stage-deliverable"
  readonly summary: string;
}

/* ---------------- 第 6 幕：30 秒极速上手舱 & 纯净页脚 ---------------- */
type HostId = 'antigravity' | 'claude-code' | 'codex' | 'gemini-cli' | 'aps-swarm';

interface QuickstartContent {
  readonly eyebrow: string;
  readonly title: string;
  readonly subtitle: string;
  readonly step1Title: string;
  readonly hosts: readonly HostEnvItem[]; // 精确长度 = 5
  readonly step2Title: string;
  readonly autoPromptCard: {
    readonly recommendedBadge: string;
    readonly title: string;
    readonly description: string;
    readonly promptText: string;          // 必须 100% 保留 PRD §3 Act 6 真实可运行 GitHub 自动安装提示词原文！
  };
  readonly manualShellCard: {
    readonly title: string;
    readonly hostSpecificLabel: string;
    readonly shells: readonly [
      { readonly id: 'powershell'; readonly label: 'Windows PowerShell'; readonly code: string },
      { readonly id: 'bash';       readonly label: 'macOS / Linux';      readonly code: string }
    ];
  };
  readonly step3Title: string;
  readonly folderMap: {
    readonly projectRoot: 'my-paper-project/';
    readonly subtitle: string;
    readonly items: readonly FolderMapRow[]; // 精确长度 = 6
  };
}

interface HostEnvItem {
  readonly id: HostId;
  readonly label: string;
  readonly badge: string;
  readonly summary: string;
  readonly launchPrefixLabel: string;
  readonly launchExample: string;
  readonly hostInstallCmd: string; // 如 "node scripts/install.mjs --host claude-code --force-reinstall"
}

interface FolderMapRow {
  readonly path: string;           // 如 "inputs/exemplars/" .. "deliverables/"
  readonly purpose: string;
  readonly badge: string;          // 如 "只读" / "0 字节改动" / "洁净成品包"
  readonly kind: 'readonly' | 'zero-touch' | 'output';
  readonly icon: IconKey;
}

interface FooterContent {
  readonly tagline: string;
  readonly metaBadges: readonly [string, string, string];
  readonly githubCtaLabel: string;
  readonly matrixTitle: string;
  readonly siblingSwarms: readonly SiblingSwarmItem[]; // 精确长度 = 6
  readonly copyrightNote: string;
}

interface SiblingSwarmItem {
  readonly name: string;           // 如 "antigravity-eureka-research-swarm"
  readonly url: string;            // https://github.com/cxbrucewayen/...
  readonly domain: string;
}
```

---

## 4. DOM ID、CSS 类名、CSS 自定义属性与 JS 模块边界契约（`fe-dev-2` ⇄ `fe-dev-3` 100% 冻结对齐）

### 4.1 根节点状态属性（Root State Attributes）

| 宿主节点 | 属性名 | 允许枚举值（粗体为默认初值） | 读写职责 |
| :--- | :--- | :--- | :--- |
| `<html>` | `data-theme` | **`"dark"`** \| `"light"` | `#aps-boot-state` 首帧写入；`app.js` 切换主题时更新 |
| `<html>` | `lang` | **`"zh-CN"`** \| `"en"` | `#aps-boot-state` 首帧写入；`app.js` 切换语言时更新 |
| `<html>` | `data-lang` | **`"zh"`** \| `"en"` | 与 `lang` 同步，方便 CSS 双语微调选择器 |
| `<html>` | `data-refract` | **`"svg"`** \| `"fallback"` | `liquid-physics.js` 启动时探测：Chromium 保持 `"svg"`；Safari/WebKit 与 Firefox 设为 `"fallback"` |
| `<body>` | `data-poster-mode` | **`"false"`** \| `"true"` | `app.js` 切换「海报模式」时更新；`layout.css` 据此收紧留白并隐藏 `[data-poster-hide="true"]` 辅助块 |

### 4.2 内联 SVG 透镜折射滤镜精确定义（`fe-dev-3` 原样置入 `<body>` 顶部）

```html
<svg id="aps-svg-defs" width="0" height="0" aria-hidden="true" focusable="false" style="position:absolute;width:0;height:0;overflow:hidden;pointer-events:none">
  <defs>
    <filter id="ios26-liquid-refract" x="-12%" y="-12%" width="124%" height="124%" color-interpolation-filters="sRGB">
      <feTurbulence type="fractalNoise" baseFrequency="0.007 0.010" numOctaves="2" seed="19" result="rawNoise" />
      <feGaussianBlur in="rawNoise" stdDeviation="7" result="smoothLensMap" />
      <feDisplacementMap in="SourceGraphic" in2="smoothLensMap" scale="16" xChannelSelector="R" yChannelSelector="G" result="refracted" />
    </filter>
  </defs>
</svg>
```

### 4.3 全页面核心 DOM 容器 ID 冻结清单

`fe-dev-3` 在 `showcase/index.html` / `app.js` 中必须输出以下精确 ID；`be-dev` 与 `test-designer` 直接按此 ID 断言：

| 幕次 | 精确 DOM `id` | 标签与语义角色 | 用途说明 |
| :--- | :--- | :--- | :--- |
| 全局 | `#aps-boot-state` | `<script>` | `<head>` 同步防闪烁状态初始化脚本 |
| 全局 | `#skip-link` | `<a class="lg-skip-link" href="#main-content">` | 键盘 Tab 第一个焦点跳链 |
| 全局 | `#aps-svg-defs` / `#ios26-liquid-refract` | `<svg>` / `<filter>` | iOS 26 边缘透镜光学折射滤镜 |
| 全局 | `#aurora-canvas` | `<div class="lg-aurora-canvas" aria-hidden="true">` | L1 4 颗慢呼吸极光色球背景层 |
| 全局 | `#lg-toast` | `<div role="status" aria-live="polite">` | 动态岛果冻胶囊反馈提示（`data-state="idle\|success\|fallback\|info"`） |
| 第 0 幕 | `#top-nav` | `<header class="lg-nav-header">` | 顶部常驻悬浮果冻胶囊导航容器 |
| 第 0 幕 | `#nav-brand-link` | `<a href="#hero" class="lg-brand-link">` | 品牌晶体图标 + `Accept Paper Swarm` + `v1.6` 徽章 |
| 第 0 幕 | `#nav-wayfinding` | `<nav class="lg-segmented lg-nav-segmented">` | 5 锚点导航胶囊滑块容器（含 `.lg-segmented-thumb`） |
| 第 0 幕 | `#btn-toggle-lang` | `<button type="button" data-action="toggle-lang">` | `中 / EN` 双语无刷新切换按钮 |
| 第 0 幕 | `#btn-toggle-theme` | `<button type="button" data-action="toggle-theme">` | `深空 / 昼光` 主题切换按钮 |
| 第 0 幕 | `#btn-toggle-poster` | `<button type="button" data-action="toggle-poster">` | `海报模式` 紧凑截图排版开关（含 `aria-pressed`） |
| 第 0 幕 | `#nav-github-link` | `<a target="_blank" rel="noopener noreferrer">` | 顶部 GitHub 仓库外链按钮 |
| 主体 | `#main-content` | `<main>` | 六幕主阅读区根地标 |
| 第 1 幕 | `#hero` | `<section class="lg-act lg-hero-act">` | Hero 主舞台（左价值主张 + 右/下三段质检流光预览窗） |
| 第 1 幕 | `#hero-cta-install` | `<button type="button" class="lg-btn-primary">` | 主 CTA：复制懒人自动安装提示词并平滑滚动聚焦至 `#auto-install-pod` |
| 第 1 幕 | `#hero-cta-scenarios` | `<a href="#scenarios" class="lg-btn-secondary">` | 次 CTA：平滑滚动至 `#scenarios` |
| 第 1 幕 | `#hero-pipeline` | `<div class="lg-pod lg-hero-pipeline">` | 只读输入 → 4 道流光质检闸门 → 3 份成品果冻预览舱 |
| 第 2 幕 | `#pain-points` | `<section class="lg-act">` | 痛点共鸣对比舱 |
| 第 2 幕 | `#pain-filter-bar` | `<div class="lg-segmented" role="group">` | 3 态过滤拨杆（`compare` / `pain` / `solution`） |
| 第 2 幕 | `#pain-grid` | `<div class="lg-pain-grid" data-pain-filter="compare">` | 6 张「单 AI 翻车 vs 19 人团队兜底」Bento 矩阵 |
| 第 3 幕 | `#scenarios` | `<section class="lg-act">` | 5 大实用场景交互沙盘 |
| 第 3 幕 | `#scenario-tablist` | `<div class="lg-segmented" role="tablist">` | 5 大场景分段切换胶囊栏 |
| 第 3 幕 | `#scenario-panel` | `<div class="lg-pod lg-scenario-pod" role="tabpanel">` | 当前选中场景详情面板（含启动话术代码块 `#scenario-prompt-code` 与复制按钮 `#btn-copy-scenario-prompt`） |
| 第 3 幕 | `#revision-pdf-triptych` | `<div class="lg-pdf-triptych">` | 场景 ② 专属返修三联拟真 PDF 预览窗（非场景 ② 时 `hidden` 或不挂载） |
| 第 4 幕 | `#team` | `<section class="lg-act">` | 19 人学术编辑部分工图景 |
| 第 4 幕 | `#team-coordinator` | `<div class="lg-pod lg-coordinator-pod">` | 顶部 1 位总编管家核心统筹卡 |
| 第 4 幕 | `#team-stages-grid` | `<div class="lg-team-stages">` | 4 阶段 × 9 组黄金搭档可展开 Bento 网格 |
| 第 4 幕 | `#team-emergencies` | `<div class="lg-emergencies-grid">` | 5 种突发情况自动协同情景卡条带 |
| 第 5 幕 | `#guarantees` | `<section class="lg-act">` | 4 大防翻车硬保障 + 22 开源致谢 + 极客折叠抽屉 |
| 第 5 幕 | `#guarantees-grid` | `<div class="lg-guarantees-bento">` | 7:5 / 5:7 交错 4 大保障 Bento 网格 |
| 第 5 幕 | `#ack-ribbon` | `<div class="lg-pod lg-ack-ribbon">` | 22 个开源科研标杆静态折行致谢胶囊云（严禁无限跑马灯！） |
| 第 5 幕 | `#geek-drawer` | `<details class="lg-geek-drawer" data-geek-drawer="true" data-poster-hide="true">` | **默认折叠（严禁带 `open` 初值属性！）**的 17 子命令开发者抽屉 |
| 第 6 幕 | `#quickstart` | `<section class="lg-act">` | 30 秒极速上手舱 |
| 第 6 幕 | `#host-tablist` | `<div class="lg-segmented" role="tablist">` | 5 大运行环境果冻切换胶囊栏 |
| 第 6 幕 | `#host-detail-card` | `<div class="lg-card lg-host-card" role="tabpanel">` | 当前选中宿主特点、启动前缀与专属安装命令（含 `#host-install-code` 与 `#btn-copy-host-cmd`） |
| 第 6 幕 | `#auto-install-pod` | `<div class="lg-pod lg-prompt-pod">` | 全场高光「懒人永久免改自动安装提示词」主卡（含 `#auto-install-code` 与 `#btn-copy-auto-install`） |
| 第 6 幕 | `#shell-tablist` | `<div class="lg-segmented" role="tablist">` | `Windows PowerShell` / `macOS / Linux` 手动命令切换栏 |
| 第 6 幕 | `#manual-shell-code` | `<pre class="lg-code-well"><code>` | 手动安装终端命令框（配复制按钮 `#btn-copy-manual-shell`） |
| 第 6 幕 | `#folder-map` | `<div class="lg-card lg-folder-map">` | 6 行可视化材料摆放目录卡片 |
| 页脚 | `#site-footer` | `<footer class="lg-footer">` | 纯净 GitHub 仓库 + MIT 标识 + 6 大兄弟开源集群页脚 |

### 4.4 CSS 变量与共享类名契约表（`fe-dev-2` 必须完整实现，`fe-dev-3` 严格按类名拼装 DOM）

#### A. `showcase/styles/tokens.css` 必含 CSS 自定义属性

```css
/* 1. 基底与极光 (L1) */
--canvas-base, --canvas-elevated, --canvas-gradient;
--orb-1-color, --orb-2-color, --orb-3-color, --orb-4-color;
--orb-1-opacity, --orb-2-opacity, --orb-3-opacity, --orb-4-opacity;

/* 2. Tier A 高透折射层 & Tier B 稳态阅读内衬层 (L2, L3, L6) */
--lg-shell-bg, --lg-shell-bg-hover, --lg-track-bg, --lg-thumb-bg;
--lg-liner-bg, --lg-code-bg;
--lg-fresnel-shadow, --lg-fresnel-shadow-sm, --lg-border-gradient, --lg-glint-color;

/* 3. WCAG AAA 文本与语义状态色 (L6) */
--text-primary, --text-secondary, --text-muted, --on-primary;
--accent-primary, --accent-primary-hover, --accent-visited;
--focus-ring, --focus-halo;
--status-pain-bg, --status-pain-fg, --status-pain-border;
--status-solve-bg, --status-solve-fg, --status-solve-border;
--status-warn-bg, --status-warn-fg, --status-warn-border;

/* 4. 拟真学术 PDF 专色（严格锁定 DESIGN.md 色值） */
--pdf-sheet: #FCFDFE;
--pdf-ink: #0F172A;
--pdf-ink-muted: #64748B;
--pdf-mark-blue: #0000FF;
--pdf-mark-blue-bg: rgba(0, 0, 255, 0.08);
--pdf-mark-orange: #E66100;
--pdf-mark-orange-text: #B84D00;
--pdf-mark-orange-bg: rgba(230, 97, 0, 0.10);
--pdf-xref-bg: rgba(79, 70, 229, 0.10);
--pdf-xref-fg: #3730A3;
--pdf-xref-border: rgba(79, 70, 229, 0.28);

/* 5. 离线双语字体栈、字号、同心圆角、间距与弹簧物理曲线 (L4, L5) */
--font-sans: 'SF Pro Display', 'Inter', 'PingFang SC', 'HarmonyOS Sans SC', 'Microsoft YaHei UI', system-ui, sans-serif;
--font-mono: 'JetBrains Mono', 'SF Mono', 'Cascadia Code', Consolas, monospace;
--font-academic-serif: 'Latin Modern Roman', 'CMU Serif', 'Times New Roman', Georgia, 'Songti SC', serif;
--text-display, --text-h2, --text-h3, --text-lead, --text-body, --text-label, --text-code, --text-caption;
--radius-pod: 32px; --radius-pod-mobile: 24px; --radius-card: 22px; --radius-liner: 14px; --radius-badge: 8px; --radius-pill: 999px;
--space-2xs: 4px; --space-xs: 8px; --space-sm: 12px; --space-md: 16px; --space-lg: 24px; --space-xl: 36px; --space-2xl: 56px; --space-3xl: 96px;
--container-max: 1240px; --nav-max: 1180px; --section-gap: 96px; --bento-gap: 20px;
--ease-jelly-spring: cubic-bezier(0.22, 1.38, 0.32, 1);
--ease-jelly-settle: cubic-bezier(0.16, 1, 0.3, 1);
--dur-press: 90ms; --dur-short: 180ms; --dur-spring: 380ms; --dur-tilt-reset: 460ms;
```

#### B. `showcase/styles/liquid-glass.css` 必含组件与材质类名

| 类名 / 选择器 | 视觉与交互职责 |
| :--- | :--- |
| `.lg-skip-link` | 默认屏幕外隐藏，`:focus-visible` 时在左上角浮出高对比果冻胶囊 |
| `.lg-aurora-canvas`, `.lg-aurora-orb`, `.lg-orb-1..4` | `position: fixed; inset: 0; z-index: -1; pointer-events: none` + `blur(120px)` 4 色球 `28s–38s` 呼吸漂浮 |
| `.lg-surface` | Tier A 半透明玻璃底 + `-webkit-backdrop-filter: blur(24px) saturate(190%)` 基础光学层 |
| `.lg-refract` | 在 `html[data-refract="svg"]` 且 `@supports (backdrop-filter: url(#ios26-liquid-refract))` 下叠加 `url(#ios26-liquid-refract) blur(22px) saturate(195%) brightness(1.06)`；`fallback` 态回退纯光学高饱和毛玻璃 |
| `.lg-fresnel-rim` | `--lg-fresnel-shadow` 多重迎光内高光 + `::before` `1px` 斜向高光边框遮罩（`-webkit-mask-composite: xor; mask-composite: exclude`） |
| `.lg-pod` | `border-radius: var(--radius-pod)`（移动端 `var(--radius-pod-mobile)`）大舞台果冻舱体 |
| `.lg-card` | `border-radius: var(--radius-card)` Bento 卡片容器（注意：内部套 `.lg-reading-liner` 时只在 `.lg-card` 外壳启用 `backdrop-filter`，避免 Chromium 嵌套 `backdrop-filter` 失效） |
| `[data-liquid-card]` | L4 指针追光 `::after` 径向镜面层（`--glint-x`, `--glint-y`, `--glint-opacity`）与 `perspective(1100px) rotateX(var(--tilt-x, 0deg)) rotateY(var(--tilt-y, 0deg))` 微倾角 |
| `.lg-reading-liner` | Tier B 稳态阅读内衬层（`background: var(--lg-liner-bg); border-radius: var(--radius-liner)`，确保正文对比度 `>= 11.8:1` AAA） |
| `.lg-code-well`, `.lg-code-well[data-copy-fallback="true"]` | Tier B 代码与提示词内衬槽（`--font-mono`）；`data-copy-fallback="true"` 时高亮琥珀色 `#F59E0B` 菲涅尔边框提示手动按 `Ctrl+C / ⌘C` |
| `.lg-pill-nav`, `.lg-brand-link`, `.lg-version-pill`, `.lg-nav-utilities` | Act 0 顶部悬浮果冻胶囊导航条及左中右三区胶囊 |
| `.lg-segmented`, `.lg-segmented-thumb`, `.lg-segmented-thumb.is-stretching`, `.lg-segmented-btn` | L5 弹性分段胶囊轨道、跟随滑块（含 `--thumb-x`, `--thumb-w`, `--thumb-prev-x`, `--thumb-mid-x` 与 `scaleX(1.08) scaleY(0.94)` `lg-gel-flight` 拉伸过冲动画）与选项按钮（`[aria-selected="true"]` / `[aria-pressed="true"]` / `.is-active`） |
| `.lg-btn-primary`, `.lg-btn-secondary`, `.lg-pill-toggle`, `.lg-copy-btn`, `.is-copied` | L5 果冻按钮（`min-height: 44px~48px`, `:active` `scale(0.96, 1.02)` 按压回弹；`.is-copied` 呈现翠绿成功态） |
| `.lg-icon` | 统一内联双色光学 SVG 图标（`width: 20px; height: 20px; flex-shrink: 0`） |
| `.lg-chip`, `.lg-badge-pain`, `.lg-badge-solve`, `.lg-badge-readonly`, `.lg-badge-output` | 语义状态微胶囊（翻车警示红 / 团队兜底翠绿 / 只读保护 / 洁净成品输出） |
| `.lg-pdf-triptych`, `.lg-pdf-sheet`, `.lg-pdf-header`, `.lg-pdf-body`, `.lg-pdf-cols`, `.pdf-mark-blue`, `.pdf-mark-orange`, `.pdf-xref-badge`, `.pdf-verbatim-quote` | 场景 ② 返修三联拟真学术 PDF 预览窗（`--pdf-sheet: #FCFDFE` 纸张、`--font-academic-serif` 学术衬线、`#0000FF` 纯蓝修改高亮、`#E66100` 深橙待作者确认虚线框、`Fig. 4 / Table 2` 等宽徽章） |
| `.lg-geek-drawer`, `.lg-geek-summary`, `.lg-geek-grid`, `.lg-geek-item` | Act 5 默认折叠开发者 `<details>` 抽屉及 17 子命令网格 |
| `.lg-toast` | 顶部动态岛果冻通知胶囊（`data-state="idle\|success\|fallback\|info"`，弹簧滑入与淡出） |

#### C. `showcase/styles/layout.css` 必含六幕布局与多视口类名

| 类名 / 选择器 | 空间与响应式职责 |
| :--- | :--- |
| `.lg-container` | `max-width: var(--container-max); margin-inline: auto; padding-inline: 32px`（768px 为 `24px`，375px 为 `16px`） |
| `.lg-act`, `.lg-act-header`, `.lg-eyebrow`, `.lg-act-title`, `.lg-act-subtitle` | 六幕统一左对齐章节头与垂直间距 `--section-gap` |
| `.lg-hero-grid`, `.lg-hero-copy`, `.lg-hero-badges`, `.lg-hero-actions`, `.lg-hero-pipeline`, `.lg-pipeline-stage`, `.lg-pipeline-gates`, `.lg-gate-pill` | Act 1 12 栏非对称 `7:5` Bento（`<=1079px` 上下堆叠）与 4 道流光质检闸门脉冲动画 |
| `.lg-pain-toolbar`, `.lg-pain-grid`, `.lg-pain-card`, `.lg-pain-pair`, `.lg-pain-side` | Act 2 2×3 痛点对比网格；根据 `#pain-grid[data-pain-filter="compare\|pain\|solution"]` 纯 CSS 切换左右双栏对比 / 单侧聚焦展开 |
| `.lg-scenario-pod`, `.lg-scenario-io-grid`, `.lg-scenario-col`, `.lg-scenario-prompt-bar` | Act 3 场景沙盘三列（何时用&你放什么 / 团队干什么 / 交付什么）+ 返修三联 PDF 插槽 + 底部一键复制启动话术栏 |
| `.lg-coordinator-pod`, `.lg-team-stages`, `.lg-stage-block`, `.lg-stage-groups`, `.lg-team-card`, `.lg-team-card.is-expanded`, `.lg-team-trigger`, `.lg-team-details`, `.lg-emergencies-grid`, `.lg-emergency-card` | Act 4 1 位总编全宽舱 + 4 阶段 9 组可点击展开三栏（产出 / 挑刺 / 死规矩）Bento 卡片 + 5 突发会诊条带 |
| `.lg-guarantees-bento`, `.lg-guarantee-card[data-span="wide"]` (`7` 栏), `.lg-guarantee-card[data-span="narrow"]` (`5` 栏), `.lg-ack-ribbon`, `.lg-ack-cloud`, `.lg-ack-pill` | Act 5 `7:5` / `5:7` 交错保障卡 + 22 开源项目静态折行胶囊云 |
| `.lg-quickstart-stack`, `.lg-host-card`, `.lg-prompt-pod`, `.lg-manual-shell-card`, `.lg-folder-map`, `.lg-folder-row` | Act 6 三步极速上手布局（5 宿主切换 + 懒人自动安装高光大舱 + 双平台终端命令卡 + 6 行可视化文件夹地图） |
| `.lg-footer`, `.lg-footer-main`, `.lg-sibling-grid`, `.lg-sibling-card` | 纯净页脚与 6 兄弟开源集群 Bento 链接卡 |
| `body[data-poster-mode="true"]`, `[data-poster-hide="true"]` | 海报紧凑出片模式：`--section-gap: 32px`，收紧内边距，冻结极光动画，`[data-poster-hide="true"]` 设为 `display: none !important` |

### 4.5 `liquid-physics.js` 与 `app.js` 跨文件公共接口契约

1. **`window.APSLiquidPhysics`（由 `showcase/scripts/liquid-physics.js` 导出）**：
   ```ts
   interface APSLiquidPhysicsAPI {
     init(): void;
     /**
      * 重新测量指定 .lg-segmented 内当前激活按钮 ([aria-selected="true"] | [aria-pressed="true"] | .is-active)
      * 更新 --thumb-prev-x, --thumb-mid-x, --thumb-x, --thumb-w 并在 animate=true 且未开启 reduced-motion 时触发 .is-stretching。
      * 【关键防跳滚约束】：在窄屏横向滚动轨道中居中激活胶囊时，严禁调用 btn.scrollIntoView()（会导致页面垂直乱跳）！
      * 必须仅计算轨道自身水平偏移：segmentedEl.scrollTo({ left: targetLeft, behavior: animate ? 'smooth' : 'auto' })。
      */
     syncSegmented(segmentedEl: HTMLElement | null, options?: { animate?: boolean }): void;
     /** 批量同步页面所有 .lg-segmented 滑块（用于双语切换、字体加载与窗口 resize 后校准） */
     syncAllSegmented(options?: { animate?: boolean }): void;
   }
   ```
2. **`window.APSShowcaseApp`（由 `showcase/scripts/app.js` 导出）**：
   ```ts
   interface APSShowcaseAppAPI {
     getState(): Readonly<ShowcaseUIState>;
     setState(patch: Partial<ShowcaseUIState>): void;
     copyText(text: string, triggerBtn?: HTMLElement | null, codeContainer?: HTMLElement | null): Promise<'clipboard' | 'execCommand' | 'manual-select'>;
   }
   ```

---

## 5. Happy / Empty / Error / Fallback 四路径韧性与状态流转矩阵

### 5.1 四路径工程兜底矩阵（零未捕获异常、零 `window.alert`、零空白屏）

| 运行链路 | Happy Path（正常态） | Empty / Boundary Path（边界态） | Error Path（异常拦截） | Fallback Path（优雅降级体验） |
| :--- | :--- | :--- | :--- | :--- |
| **1. `F5` 状态持久化 (`localStorage`)** | 读写 `aps_showcase_state_v1` JSON，刷新 100% 保持 `lang`、`theme`、`posterMode`、`painFilter`、`activeScenario`、`activeTeamGroup`、`activeHost`、`activeShell`。 | 首次访问无存储记录时采用 `ShowcaseMeta` 锁定默认值（`zh` + `dark` + `full-paper` + `antigravity`）。 | `file://` 严格隐私模式抛 `SecurityError`、配额满抛 `QuotaExceededError` 或存储 JSON 被手工损坏。 | `try/catch` 静默降级至进程内 `memoryState` 对象并执行枚举白名单清洗（`sanitizeState`），交互 100% 正常可用，零报错。 |
| **2. 一键复制指令 (`Clipboard`)** | `navigator.clipboard.writeText(text)` 成功 → 按钮切换 `.is-copied` (`2200ms`) + 顶部弹出翠绿 `.lg-toast[data-state="success"]`。 | 快速连点同一复制按钮时清理前序 `clearTimeout` 计时器，不堆叠多个定时器或闪烁。 | `file://` 非安全上下文无 `navigator.clipboard` 或权限被拒（Promise reject）。 | **二级降级**：动态创建屏幕外 `<textarea readonly>` 执行 `document.execCommand('copy')`；若仍失败进入**三级降级**：使用 `Selection` / `Range` 自动全选目标代码框文本，设置 `.lg-code-well[data-copy-fallback="true"]` 琥珀色高亮框并弹出 `.lg-toast[data-state="fallback"]` 引导按 `Ctrl+C / ⌘C`（**严禁 `alert()`**）。 |
| **3. L2 边缘透镜折射 (`SVG Backdrop`)** | Chromium 内核 `html[data-refract="svg"]` 启用 `backdrop-filter: url(#ios26-liquid-refract) blur(22px) saturate(195%) brightness(1.06)`。 | `body[data-poster-mode="true"]` 海报截图态保持静态清晰折射边框，冻结背景极光位移。 | Safari WebKit 或 Firefox 不支持在 `backdrop-filter` 中稳定渲染 SVG `feDisplacementMap`。 | `liquid-physics.js` 识别非 Chromium 引擎自动切换 `html[data-refract="fallback"]`，无缝使用 `-webkit-backdrop-filter: blur(24px) saturate(190%)` + 双层菲涅尔亮唇边，零花屏伪影。 |
| **4. L4/L5 弹簧物理与动效 (`Reduced Motion`)** | 桌面精细指针下 RAF 驱动 `--glint-x/y` 与 `[-2deg, +2deg]` 倾角；滑块切换触发 `380ms` `scaleX(1.08) scaleY(0.94)` 果冻过冲。 | `375x812` 触屏设备（`pointer: coarse`）自动跳过指针倾角监听，节省移动端电量并保持触控干脆。 | 用户系统开启 `@media (prefers-reduced-motion: reduce)`。 | CSS 与 `liquid-physics.js` 双重停用极光漂浮动画、`±2deg` 倾角与滑块过冲拉伸，切换为 `120ms ease-out` 平稳过渡。 |
| **5. 多视口与超长文本防溢出 (`375×812`)** | `1440px` 12 栏 Bento 舒展排布；`768px` 双列自适应；`375px` 单列 + 横向吸附胶囊轨 + 84% 露边三联 PDF 滑卡。 | 中英切换引发标签字长变化（英文标签普遍长 25%~40%）。 | 长命令行或 URL 试图撑破 `375px` 卡片宽度。 | `app.js` 在语言切换后立即调用 `APSLiquidPhysics.syncAllSegmented({ animate: false })` 重测滑块宽度；自然语言提示词 `pre-wrap` 自动折行，单行 Shell 命令框内部横向滚动，确保 `document.documentElement.scrollWidth <= window.innerWidth`。 |

### 5.2 状态机校验落盘回执

已通过 `gstack state-matrix check .gstack/state-matrix-arch.jsonl --json` 完成 Showcase UI 交互状态机（`10 kinds × 4 actions = 40 cells`）完整性核验（`gaps: []`, `exit 0`），矩阵留存于 `.gstack/state-matrix-arch.jsonl`，供 Wave 2 `be-dev` 与 Wave 3 `test-designer` / `qa-tester` 逐格核销。

---

## 6. 自动化打包与门禁校验脚本契约（`be-dev` 交付规范）

### 6.1 `showcase/build-portable.mjs` 命令行规范

- **调用方式**：`node showcase/build-portable.mjs`（零外部 npm 依赖，仅用 `node:fs`、`node:path`、`node:url`、`node:vm`）
- **产物路径**：`dist/accept-paper-swarm-showcase.html`（自动创建 `dist/` 目录，不得删除 `dist/` 下可能存在的其它目录）
- **退出码**：`0` 打包成功并打印字节大小与内联资源统计；非 `0` 任何资源缺失或内联脚本语法错误。

### 6.2 `showcase/verify-showcase.mjs` 八大自动化校验门禁（V1–V8）

- **调用方式**：`node showcase/verify-showcase.mjs`（零外部依赖，退出码 `0` 全绿通过，`1` 任一断言失败并输出精确违规项定位）
- **必检 8 大测试套件**：
  1. **V1 · 模块完整性与 `file://` 零跨域门禁**：断言 `showcase/index.html`、3 个 CSS、1 个数据 JS、2 个交互 JS 全部存在且非空；断言无 `<script type="module">`、浏览器 JS 无顶层 `import/export`、无外部 `http(s)://` 阻塞 `<script src>` / `<link rel="stylesheet">` / CSS `@import`、无 `localhost` 硬编码；断言 `<details id="geek-drawer"` 默认不含 `open` 属性；断言 `#ios26-liquid-refract` 含 `feTurbulence` + `feGaussianBlur` + `feDisplacementMap`。
  2. **V2 · `window.APS_SHOWCASE_DATA` 双语 100% 同构与基数门禁**：在 `node:vm` 沙箱执行 `showcase-content.js`，递归验证 `data.zh` 与 `data.en` 键集合、值类型与数组长度 100% 一致；验证核心基数：`nav.anchors=5`、`hero.badges=4`、`painPoints=6`、`scenarios=5`（且 `paper-revision` 含 3 张 PDF 预览卡）、`team.stages=4`、`team.groups=9`（且 `headcount` 总和 `=== 18`）、`team.emergencies=5`、`guarantees=4`、`acknowledgements.items=22`、`geekDrawer.subcommands=17`、`quickstart.hosts=5`、`quickstart.folderMap.items=6`、`footer.siblingSwarms=6`；验证所有 `icon` 值均属于 §3.2 冻结的 30 个 `IconKey`。
  3. **V3 · 主阅读流「去黑话 & 去 AI 套话」扫描门禁**：提取 `data.zh` 与 `data.en` 剔除 `geekDrawer` 后的全部主界面字符串（以及 `index.html` 剔除 `#geek-drawer` 后的静态可见文本），扫描 PRD §2.2 的 **58 项 `BANNED_MAIN_JARGON`** 与 **6 项 `BANNED_EN_AI_SLOP`**：
     - 对英文短代号（`Mode A`..`Mode E`、`TCB`、`D1-D5`、`D1–D5`、`S1-S6`、`S1–S6`、`L1-L10`、`L1–L10`、`M1-M9`、`M1–M9`、`T1-T12`、`T1–T12`、`RL-3b`、`RL-6e`、`RL-9`、`RL-12`）使用**精确单词边界正则**（例如 `/\bMode\s+[A-E]\b/`），确保第 6 幕真实 CLI 参数 `aps-swarm run --mode bib-audit` 零误判，而任何主界面黑话代号 100% 拦截！
  4. **V4 · 零原生彩色 Emoji 门禁**：使用 `/\p{Emoji_Presentation}|\uFE0F/u` 扫描 `showcase/index.html`、`showcase/data/showcase-content.js`、`showcase/scripts/*.js` 与 `showcase/styles/*.css`，断言 0 处彩色 Emoji（单色排版字符 `①..⑤ ↓ ⇄ · — ⌘` 合法放行）。
  5. **V5 · 真实自动安装提示词保真与纯粹开源引流门禁**：断言 `zh` 与 `en` 的 `quickstart.autoPromptCard.promptText` 完整包含 `~/.accept-paper-swarm/repo`、`https://github.com/cxbrucewayen/antigravity-accept-paper-swarm.git`、`INSTALL.md` 与 `node scripts/install.mjs --force-reinstall`；断言全套 `showcase/**` 中不含任何个人社交引流链接或字样（`xiaohongshu`、`bilibili`、`weibo`、`zhihu`、`twitter.com`、`x.com`、`mailto:`、`微信号`、`公众号`、`小红书`、`打赏`）。
  6. **V6 · iOS 26 液态玻璃光学与反塑料感 CSS 门禁**：断言 `styles/*.css` 完整定义 `html[data-theme="dark"]`、`html[data-theme="light"]`、`#ios26-liquid-refract`、`-webkit-backdrop-filter`、`mask-composite: exclude`、`cubic-bezier(0.22, 1.38, 0.32, 1)`、`#0000FF`、`#E66100`、`body[data-poster-mode="true"]`、`prefers-reduced-motion: reduce`、`overflow-x: clip` 与 `375px`/`640px` 响应式断点，且零 `text-shadow` 霓虹发光字。
  7. **V7 · 单文件便携包构建与等价性门禁**：调用或验证 `dist/accept-paper-swarm-showcase.html` 存在、体积合理（`> 35 KB`）、零外部相对 CSS/JS 引用残留、所有内联 `<script>` 通过 `new vm.Script()` 语法解析，且在模拟 DOM/VM 环境中 `window.APS_SHOWCASE_DATA` 完整挂载。
  8. **V8 · 既有仓库零污染门禁**：校验 `git status --porcelain` 中 `plugin/`、`scripts/`、`tests/`、`hosts/`、`orchestrator/`、`README.md`、`ARCHITECTURE.md`、`package.json` 零修改记录。
