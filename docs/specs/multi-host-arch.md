# Multi-host Architecture / 多宿主架构（accept-paper-swarm v1.5.0）

本文说明 accept-paper-swarm 如何在以下宿主上运行，以及各宿主能提供的保障与已知限制。适配结论都在 Windows 本机上实测过：

- Google Antigravity
- Claude Code 2.1.336
- OpenAI Codex CLI 0.173
- Gemini CLI 0.72（因用户本机配置原因，只做了离线校验）

---

## 1. 分层

```text
plugin/                         Antigravity 插件本体 = 唯一源（skills、references、assets、hooks、rules）
  hooks/
    lib-swarm-scope.mjs         零信任内核：角色表、ownership 矩阵、五条硬不变量
                                与宿主无关的判定入口：evaluateWorkerWrite / evaluateRoleAgnosticWrite / evaluateSessionGuards
    stop-gate.mjs               18 份 ROLE_CONTRACTS
                                Antigravity transcript 回合结算 + evaluateDeliveryText（纯文本交付门禁）
    core/                       host-profile（宿主差异）、identity（身份链）、run-state（运行标记）、codex-workspace
    adapters/                   claude-code、codex（解析 apply_patch 补丁头）、gemini-cli：输入归一化 + 输出编码
    hook-entry.mjs              统一入口：--host <h> --event pre-tool|subagent-stop|stop
    aps-runtime-cli.mjs         文件看板、role-gate、snapshot / ownership-audit、run、register-session、workspace-hooks
    pre-tool-write.mjs          Antigravity 原生入口（行为不变）
    paper-tools-cli.mjs         17 个业务子命令（未改动）
hosts/<host>/                   各宿主覆盖层：runtime.md（工具对照 + 调度规程）、子代理模板、命令、manifest 片段
scripts/build-targets.mjs       由 plugin/ + hosts/ 生成 dist/<host>/
scripts/validate-targets.mjs    分宿主结构校验（--with-cli 时追加调用官方 validate）
scripts/install.mjs             各宿主的安装 / 卸载
orchestrator/                   aps-swarm 无头编排器（doctor、run --mode bib-audit）
```

**原则**：

1. `plugin/` 的路径、Antigravity 用词和测试断言都保持不变。其他宿主的包全部由构建脚本生成；skill 正文不复制、不改写，只在每个 SKILL.md 开头注入一段宿主前言。
2. `<plugin-root>` = SKILL.md 上两级目录，这条规则在所有宿主包里都成立。
3. 写前钩子只是快速反馈，**每个波次的快照审计才是主防线**。原因是 shell 重定向、子进程写入都能绕过写前钩子。

## 2. 身份链（谁在写、谁在交付）

身份按以下顺序解析，先命中者生效：

1. 环境变量 `APS_ROLE`：由 `aps-swarm` 设置，Claude Code 和 Codex 的钩子进程会继承它。
2. 会话角色登记：`~/.accept-paper-swarm/state/<slug>/sessions/<session>.json`，用于 Gemini CLI（它的扩展钩子只能拿到白名单环境变量）。
3. 宿主提供的 `agent_type`，取值为 `[plugin:]aps-<role>`。Claude Code 的 PreToolUse 和 SubagentStop 都带这个字段。Codex 0.173 实测同样带，文档却没有写明；Codex 风格的下划线名（如 `aps_draft_writer`）也兼容。
4. Claude Code 主线程（不带 `agent_type`）视为总控。
5. Antigravity 原生 transcript（现有的 `detectSwarmWorkerRole`）。

以上都不命中时，身份为 `unknown`。此时只要工作区存在 `.accept-paper-swarm/ownership.json`，且 `aps-runtime-cli run start` 已开启运行标记，就执行与角色无关的不变量：用户源码/数据、返修基线与合同、插件控制目录只读，模板守卫生效。没有运行标记时钩子不做任何拦截，所以同一项目里的普通编码会话不受影响。

## 3. 各宿主适配要点（实测结论）

| | Claude Code | Codex CLI | Gemini CLI |
| :--- | :--- | :--- | :--- |
| 包形态 | `.claude-plugin/plugin.json` + skills + 18 个 agents + commands + hooks（exec 形式 `node ${CLAUDE_PLUGIN_ROOT}/...`） | Agent Plugins `plugin.json` + skills（角色 skill 用 `agents/openai.yaml` 关闭隐式调用）+ 18 个 `~/.codex/agents/aps-*.toml` | `gemini-extension.json` + `GEMINI.md` + skills + agents + commands + hooks（`${extensionPath}`，超时单位毫秒） |
| 钩子加载 | 插件钩子直接生效 | **插件自带钩子不加载**。钩子要写入工作区的 `.codex/hooks.json`，且该项目已被信任（`--trust`）、钩子已批准（`/hooks`，无头运行用 `--dangerously-bypass-hook-trust`） | 扩展钩子生效 |
| 写前身份 | `agent_type` | `agent_type`（0.173 实测） | 无 |
| 子代理交付门禁 | SubagentStop：`last_assistant_message` 加 `stop_hook_active` 防循环 | SubagentStop（同左） | 无此事件，由总控调用 `role-gate` |
| 真机验证 | 写前锁拦截检查员写正文（Invariant III）；门禁打回；模式 D 小样（$1.68）通过 | 主线程不拦截；工作区钩子拦截子代理写 `inputs/`（Invariant I）；门禁打回一次后 `stop_hook_active` 放行；模式 D 小样通过 | `gemini extensions validate` 通过；未做真机测试 |

## 4. 文件看板与快照审计

- **看板**：`work/blackboard/board.jsonl` 只追加不改写；`seq` 在读取时按行号赋值，所以并行写入不需要加锁。`@role`、`[ticket]`、`[escalate]`、`[query]`、`[done]` 这套协议原样沿用。
- **快照**：`aps-runtime-cli snapshot` 对工作区所有文件做 SHA-256（大于 8 MB 的文件改用 size + mtime）。只读区文件会备份到 `~/.accept-paper-swarm/state/.../snapshots/`，单文件上限 25 MB，总量上限 512 MB。
- **审计**：`ownership-audit --roles <本波角色> [--revert]` 把变更分两级：
  - **HARD**：写入只读区。加 `--revert` 时，有备份的文件被回滚，新增文件被移入 `work/.quarantine/`。
  - **SOFT**：越出本波角色的可写清单。只报告；加 `--strict` 时视为失败。
- 审计跳过 `work/.scratch/`、`work/.quarantine/`、`work/.aps-swarm/`。

## 5. aps-swarm 编排器

| 子命令 | 功能 |
| :--- | :--- |
| `doctor --worker <id>` | 逐项检查 cli、headless、write、resume、hooks（在 `APS_ROLE=draft-checker` 下写正文应被拦截）、vision（零依赖渲染的 6 位数字 PNG 金丝雀），结果写入 `~/.accept-paper-swarm/doctor/<worker>.json` |
| `run --mode bib-audit` | 见下文流程 |

`run --mode bib-audit` 的流程：

1. 执行 `init-workspace`、`citation-map`、`run start`。
2. 并行运行 `lit-researcher-k`（brief 模板 #7B 加本分片 task 行，再附上无头 worker 规程）。
3. 每个 worker 结束后跑 `role-gate`；不通过就在同一会话续跑返工，最多 N 次。
4. 每个波次结束后跑 `ownership-audit --revert`。
5. 运行 `lit-checker`（模板 #8B）。结论为 REVISE 时，续跑被点名的分片，再让检查员复核，最多 M 轮。
6. 结论为 PASS 后执行 `bib-canonicalize --backup --preserve-keys --preserve-order` 写回原 `.bib`，最后 `run stop`。运行汇总写入 `work/.aps-swarm/<run>/summary.json`。

**Windows**：三家 CLI 都是 npm `.cmd` 包装脚本。编排器解析包装脚本，直接调用真实程序（`claude.exe`，或 `node codex.js` / `node gemini.js`），提示词通过 stdin 传入，因此不经过 cmd 的引号和转义处理，也没有命令行长度上限的问题。

**真机验证**：Claude Code 和 Codex 的 doctor 6 项全部通过，结果均为 READY。确定性测试使用 `tests/helpers/fake-worker.mjs`，可模拟三家 CLI 的输出格式和四类场景（ok / revise-once / missing-token-once / trespass）。

## 6. 已知限制与后续

- `aps-swarm` 目前只支持模式 D。模式 A/B/C/E 请在宿主 CLI 中使用原生插件（总控即主代理）。
- 分片级收窄（例如 `paper-reviser-2` 只能改一个文件）只有 Antigravity 和编排器能在写前执行；Claude Code 和 Codex 原生模式下，依靠快照审计和 `revision-scope-audit` 兜底。
- Gemini CLI 原生模式下的门禁是软约束，需要强约束时请用编排器。
- 既有问题（与多宿主无关）：`bib-canonicalize` 把 arXiv 预印本升格为会议正式版时，会把旧的 `journal` 字段并回条目。
  - 原生模式：Claude Code、Codex 两次真机运行中，总控模型都发现并绕开了这个问题。
  - 编排器（无模型兜底）：真机混合运行（Codex 调研 + Claude 核查）复现了这个问题。因此编排器在写回 `.bib` 后会对实际写出的文件再跑一次 `bib-audit`：有错误则判失败，有警告则在结论中标为 "done with warnings"，并在 `summary.json` 的 `finalAudit` 中逐条列出。
  - 根因修复属于 `paper-tools-cli.mjs` 的业务逻辑，在下方第 7 节 Phase 0+1 契约中正式收口。

---

## 7. Phase 0 + Phase 1 冻结接口契约（Frozen Interface Contract）

> 本节冻结 `be-dev-20`（内核与适配器）、`be-dev-21`（构建/校验/安装与宿主覆盖层）、`be-dev-22`（`orchestrator/` 与 `paper-tools-cli.mjs`）、`be-dev-23`（测试套件）四条并行开发线之间的精确契约，并预留 Phase 2（Tier 1 编辑器：`cursor` / `opencode` / `copilot` / `portable` + `route.json` v2 BYOK）与 Phase 3（`aps-swarm` Modes B → C → E → A）向前兼容扩展点。
>
> **总原则**：`plugin/` 本体对 Google Antigravity 原生 `/swarm` 保持向后兼容（`npm run validate` 与既有 Antigravity 行为零回归）。

### 7.1 统一钩子请求/决策协议与 `core/shell-guard.mjs`（`be-dev-20`）

1. **事件全集（`plugin/hooks/hook-entry.mjs`）**：
   ```js
   export const HOOK_EVENTS = Object.freeze([
     'pre-tool', 'subagent-start', 'subagent-stop', 'stop', 'teammate-idle', 'task-completed',
   ]);
   ```
   - `runHook({ host, event, payload, env })` 统一返回 `{ stdout: string, stderr?: string, exitCode: number }`。
   - `cli()` 若 `out.stderr` 非空则写入 `process.stderr`，若 `out.stdout` 非空则写入 `process.stdout`，退出码为 `out.exitCode || 0`。

2. **适配器输入归一化契约（`plugin/hooks/adapters/{claude-code,codex,gemini-cli}.mjs`）**：
   - `parsePreTool(payload)` 返回：
     ```js
     {
       sessionId: string,
       transcriptPath: string,
       agentTranscriptPath: string,   // Claude Code `agent_transcript_path`；其余宿主 ''
       cwd: string,
       toolName: string,
       agentId: string,               // Claude Code / Codex `agent_id`
       agentType: string,             // Claude Code / Codex `agent_type`；Gemini 向前兼容 `payload.agent_name || payload.agent_type`
       teammateName: string,          // Claude Code Agent Teams `teammate_name`
       op: 'write' | 'delete' | 'read' | 'search' | 'shell' | 'agent' | 'unknown',
       command: string,               // `op === 'shell'` 时的原始命令文本
       promptText: string,            // `op === 'agent'` 时的子代理派单正文 (`tool_input.prompt`)
       targets: Array<{ path: string, op: 'write' | 'delete' | 'read' | 'search' }>,
     }
     ```
     - **Claude Code**：
       - `Write|Edit|MultiEdit|NotebookEdit` → `op: 'write'`，`targets: [{ path, op: 'write' }]`；
       - `Read` → `op: 'read'`，`targets: [{ path, op: 'read' }]`；
       - `Grep|Glob` → `op: 'search'`，`targets: [{ path: input.path || '', op: 'search' }]`（保留 `''` 以识别工作区根目录全盘检索）；
       - `Bash|PowerShell` → `op: 'shell'`，`command: str(input.command)`，`targets: []`；
       - `Agent` → `op: 'agent'`，`promptText: str(input.prompt)`，同时提取 `targetAgentType: str(input.subagent_type)`（可选字段）用于登记待启动分片提示。
     - **Codex**：
       - `apply_patch`（或 `tool_input` 含 `*** (Add|Update|Delete) File:`）→ `op: 'write'`，**直接传入整个 `input`** 给 `parseApplyPatchTargets(input)`（兼容 `.command` / `.patch` / `.input` / 字符串 / argv 数组，禁止只取 `input.command`）；
       - `Edit|Write` → `op: 'write'`；
       - `Bash`（或 `shell` / `exec_command` / `shell_command`）→ `op: 'shell'`，`command: str(input.command || input.cmd)`。
     - **Gemini CLI**：
       - `write_file|replace` → `op: 'write'`；
       - `read_file` → `op: 'read'`；
       - `grep_search|glob` → `op: 'search'`；
       - `run_shell_command` → `op: 'shell'`，`command: str(input.command)`。
   - `parseStop(payload, event)` 返回：
     ```js
     {
       sessionId: string,
       cwd: string,
       agentId: string,
       agentType: string,
       teammateName: string,
       transcriptPath: string,
       agentTranscriptPath: string,
       finalText: string | null,
       stopHookActive: boolean,
     }
     ```
   - **Claude Code Agent Teams `block(reason, event)` 契约**：
     - 当 `event === 'teammate-idle' || event === 'task-completed'` 时，返回 `{ stdout: '', stderr: reason, exitCode: 2 }`（符合 Claude Code Agent Teams 钩子协议）；
     - 当 `event === 'subagent-stop' || event === 'stop'` 时，返回 `{ stdout: JSON.stringify({ decision: 'block', reason }), stderr: '', exitCode: 0 }`；
     - `hook-entry.mjs` 对无 `stop_hook_active` 字段的事件（`teammate-idle`/`task-completed`）在 `<neutralStateRoot>/stop-gate/<sanitizeId(sessionId || agentId)>-<event>.json` 做单次拦截防死循环记录；
     - `hook-entry.mjs` 的 `stop` 分支除检查 `APS_ROLE` 与 session registry 外，也回退解析 `roleFromAgentType(req.agentType)`（覆盖 `claude --agent accept-paper-swarm:aps-<role>` 主线程模式）。

3. **Fail-Closed 与 `other-agent` 纳管规则（`plugin/hooks/hook-entry.mjs`）**：
   - **空目标写工具 Fail-Closed**：当 `req.op === 'write' || req.op === 'delete'` 且 `req.targets.length === 0` 时，若 `identity.kind === 'worker'` 或 `((identity.kind === 'unknown' || identity.kind === 'other-agent') && hasOwnership(cwd) && isRunActive(cwd))`，必须返回 `adapter.deny('[swarm-hook] Unparseable write tool payload while guard is active (fail closed).', 'pre-tool')`，**禁止静默放行**。
   - **`other-agent` 活跃运行期保护**：`identity.kind === 'unknown' || identity.kind === 'other-agent'` 在 `hasOwnership(cwd) && isRunActive(cwd)` 时一律执行 `evaluateRoleAgnosticWrite` 与角色无关 `evaluateShellCommand`。

4. **主机无关 `op` 判定与 `deai-checker` 盲读隔离（`plugin/hooks/lib-swarm-scope.mjs`）**：
   - `evaluateWorkerWrite({ role, filePath, cwd, toolName = '', op = '', slug = pluginSlug() })` 与 `enforceHardKernelInvariants({ ..., op = '' })` 统一以 `isReadOperation(op, toolName)` 判断读/搜操作（`op === 'read' || op === 'search' || /^(read_file|read|grep|glob|grep_search)$/i.test(toolName)`），保留 Antigravity `toolName: 'read_file'` 完全兼容。
   - `pluginRoot()` 查找顺序：`process.env.PLUGIN_ROOT || process.env.CLAUDE_PLUGIN_ROOT || process.env.GEMINI_EXTENSION_PATH || path.resolve(import.meta.dirname, '..')`。
   - `deai-checker` 盲读增强：
     - `inAllowedExternal` 允许 `pluginRoot()`、模块上级目录、Antigravity `brain` 及 `<neutralStateRoot>/scratch`；
     - `DEAI_BLIND_READ_EXTRA_GLOBS` 新增 `'work/blackboard/board.jsonl'`；
     - 拦截 `deai-checker` 读取非己方 `work/.scratch/**`（仅放行 `work/.scratch/deai-checker/**` 与 `work/.scratch/deai-checker-*/**`）；
     - 当 `op === 'search'` 且 `baseRole === 'deai-checker'` 时，若未指定目标路径（`filePath === ''` 或解析为工作区根 `rel === ''` / `work` 根目录），直接拒绝，要求将搜索范围限定在白名单子目录内。

5. **共享 Shell 守卫（新增 `plugin/hooks/core/shell-guard.mjs`）**：
   - 导出签名：
     ```js
     export function evaluateShellCommand({
       command,
       role = null,
       baseRole = '',
       identityKind = 'unknown',
       cwd = process.cwd(),
       host = '',
       slug = pluginSlug(),
       stateDir = neutralStateRoot(),
     } = {}) // -> { allowed: boolean, reason?: string }
     ```
   - 判定规则：
     - `identityKind === 'coordinator'` 直接放行；`identityKind !== 'worker'` 且工作区未激活运行态时由调用方跳过。
     - **通用控制面与只读区硬拦**：拦截对 `CONTROL_PLANE_GLOBS`、`.<slug>/**`、`USER_READ_ONLY_GLOBS`、`REVISION_TCB_READ_ONLY_GLOBS`、`dynamicSourcePaperGlobs`、`TEMPLATE_READ_ONLY_EXT_RE` 及 `stateDir` / `stateRoot()` 的一切写重定向（`>` / `>>` / `1>` / `2>` / `| tee`）、破坏性/写入命令（`sed -i` / `cp` / `mv` / `rm` / `del` / `rmdir` / `touch` / `chmod` / PowerShell `Set-Content` / `Add-Content` / `Out-File` / `Move-Item` / `Copy-Item` / `Remove-Item` / `New-Item` / 内联 `apply_patch` heredoc / `node -e` / `python -c` 含文件写操作），以及 worker 调用 `aps-runtime-cli.mjs` 的 `run stop` / `workspace-hooks remove|uninstall`。
     - **普通 worker 角色**：显式白名单放行合法 `paper-tools-cli.mjs` / `aps-runtime-cli.mjs` 子命令及（仅限 `latex-typesetter`）TeX 编译器（`pdflatex`/`xelatex`/`lualatex`/`bibtex`/`biber`/`latexmk`）；对可提取出写入目标路径的 shell 写操作复用 `evaluateWorkerWrite` 校验，对无法静态确认目标的模糊内联脚本写（`python -c`/`node -e` 含写文件 API）默认 Fail-Closed 拒绝。
     - **`deai-checker` 严格白名单模式**：仅放行 ① `paper-tools-cli.mjs manuscript-lint`（严禁含 `--metrics` / `--frozen-metrics` / `--task-card`）、② `aps-runtime-cli.mjs board post` / `board read --for deai-checker` / `role-gate`、③ 纯只读查看命令（`cat`/`head`/`tail`/`sed -n`/`nl`/`Get-Content`/`ls`/`dir`）且命令中每个路径参数均通过 `evaluateWorkerWrite({ role, filePath, cwd, op: 'read' })`；其余所有命令（含 `grep`/`rg`/`find`/`python`/`node -e`/任意重定向）一律拒绝。

---

### 7.2 分片 `-k` 身份缓存协议与优先级（`plugin/hooks/core/identity.mjs`）

1. **缓存文件路径**：`<neutralStateRoot>/sessions/agent-<sanitizeId(agentId)>.json`
2. **文件 Schema**：
   ```json
   {
     "schema": "aps-agent-shard/1",
     "agentId": "subagent-uuid",
     "role": "paper-reviser-2",
     "baseRole": "paper-reviser",
     "host": "claude-code",
     "sessionId": "parent-session-id",
     "source": "pre-tool-agent | subagent-start | transcript | last-message",
     "updatedAt": "2026-12-06T00:00:00.000Z"
   }
   ```
   - 配套短期等待队列（仅用于 `PreToolUse(Agent)` 到 `SubagentStart` 之间的 `agent_id` 关联，TTL 120s）：`<neutralStateRoot>/sessions/pending-<sanitizeId(sessionId)>-<baseRole>.json`（FIFO 数组 `[{ role, createdAt }]`）。
3. **分片名提取与防冒充规则**：
   - `extractShardFromText(text, expectedBaseRole, slug = pluginSlug())`：按顺序匹配 `[swarm:<slug>]\s+@([a-z0-9][a-z0-9-]*-\d+)\b` 或行首 `@([a-z0-9][a-z0-9-]*-\d+)\b`，经 `normalizeRoleValue` 校验且**必须满足 `baseShardRole(matched) === expectedBaseRole`**（防止伪造其他角色分片）。
4. **解析优先级（先命中有效分片者胜出）**：
   1. 环境变量 `APS_ROLE`（`aps-swarm` 场景已含完整分片名）；
   2. 会话登记 `<neutralStateRoot>/sessions/<sanitizeId(sessionId)>.json`（`register-session`）；
   3. 已落盘的 `agent-<sanitizeId(agentId)>.json` 缓存（一旦记录具体分片名即不可降级）；
   4. `PreToolUse(Agent)` 入队 + `SubagentStart` 按 `(sessionId, baseRole)` FIFO 消费并写入 `agent-<agentId>.json`；
   5. 读取 `agentTranscriptPath`（Claude Code）或子代理 `transcriptPath`（Codex）前 24 KB 首部提取 `@<role>-<k>` 并落盘缓存；
   6. `SubagentStop` 场景回退从 `last_assistant_message` 首部提取 `@<role>-<k>`；
   7. 回退到 `roleFromAgentType(agentType)` 或 `teammateName` 对应的基础角色（`aps-<role>` / `<role>`）。
5. **导出 API**：`registerAgentShard`、`lookupAgentShard`、`queuePendingShard`、`consumePendingShard`、`extractShardFromText`、`resolveShardRole`、`resolveIdentity({ host, env, sessionId, agentId, agentType, teammateName, conversationId, transcriptPath, agentTranscriptPath, head })`。
6. **`swarm-lock-cli.mjs` 状态根对齐**：新增可选 `--host <host>` 参数——未传或为 `antigravity` 时沿用既有 `stateRoot()`（零回归）；传入非 Antigravity 宿主（或设置 `SWARM_STATE_ROOT`）时读写 `neutralStateRoot()`；`set` 子命令会话 ID 回退链扩充为 `flags.id || process.env.APS_SESSION_ID || process.env.CLAUDE_SESSION_ID || process.env.ANTIGRAVITY_CONVERSATION_ID`。

---

### 7.3 控制面 `CONTROL_PLANE_GLOBS` 保护契约（`be-dev-20`）

在 `plugin/hooks/lib-swarm-scope.mjs` 导出并在 Invariant I（`enforceHardKernelInvariants`、`evaluateRoleAgnosticWrite`）、`shell-guard.mjs` 及 `aps-runtime-cli.mjs:isHardZone()` 中统一强制只读与备份回滚：

```js
export const CONTROL_PLANE_GLOBS = Object.freeze([
  '.codex/**',
  '.claude/**',
  '.gemini/**',
  '.cursor/**',
  '.opencode/**',
  '.github/hooks/**',
]);
```

- 与动态 `[`.${slug}/**`]`（即 `.accept-paper-swarm/**`）合并生效。
- **多集群共存约束**：刻意**不包含** `.gstack/**`，避免误拦截兄弟集群 `gstack-swarm` 写入 `.gstack/qa-reports/**` 与 `.gstack/reviews/**`。

---

### 7.4 `aps-runtime-cli.mjs`（`be-dev-20`）与 `paper-tools-cli.mjs`（`be-dev-22`）CLI 契约

1. **`aps-runtime-cli.mjs`**：
   - `snapshot --cwd <ws> [--out <file>] [--no-backup] [--backup-work] [--keep <N>] [--json]`
     - `--backup-work`：在默认备份 `isHardZone()` 之外，额外备份 `work/` 下受管文本/产物文件（排除 `work/.scratch` / `work/.quarantine` / `work/.aps-swarm`，仍受单文件 25 MB / 总量 512 MB 上限保护），记录于 `snapshot.workBackedUp[]`。
     - `--keep <N>`（默认 `5`，`0` 表示不自动清理）：快照落盘后自动清理同工作区快照目录下超出的最旧 `.json` 及配套 `.files` 目录。
     - `walkWorkspace()` 不再静默跳过符号链接/NTFS junction，改为记录 `{ symlink: true, target }`；快照同时记录 `runActive: boolean`（拍摄时是否存在 `.accept-paper-swarm/active-run.json`）。
   - `snapshot prune --cwd <ws> [--keep <N>] [--json]`
     - 显式清理旧快照，保留最新 `N` 份（默认 `5`），输出 `{ removed, kept, freedBytes }`。
   - `ownership-audit --cwd <ws> --before <snapshot.json> [--roles r1,r2] [--revert] [--revert-soft] [--strict] [--json]`
     - 新增 `controlPlaneTamper[]`：若快照时 `runActive === true` 而审计时 `active-run.json` 消失，记入 `hardViolations` 与 `controlPlaneTamper`；
     - 新增符号链接/NTFS junction 变更检测（`change: 'symlink'`），划归 `HARD` 违规，`--revert` 时直接解除链接并记录于 `quarantined`；
     - Windows 安全隔离移动：`moveToQuarantine()` 先试 `fs.renameSync`，遇 `EXDEV`/`EPERM`/`EBUSY` 回退 `copyFileSync + unlinkSync`；
     - `--revert-soft`：对 `softViolations` 执行隔离新增文件、从 `workBackedUp` 恢复被改/被删文件，无法恢复的写入 `unrecoverable[]`；
     - `--strict`：`softViolations.length > 0` 时返回 `ok: false`（exit `1`）。
   - `workspace-hooks install|remove|uninstall|status --cwd <ws> [--host <codex|cursor|copilot|windsurf|cline|opencode>] [--json]`
     - `uninstall` 为 `remove` 别名；`status` 返回 `{ host, installed: boolean, file, events }`；
     - 内部通过 `WORKSPACE_HOOK_HANDLERS` 分发（Phase 0+1 实现 `codex`，同步输出 `command` 与 PowerShell 单引号安全的 `commandWindows` 及 `.gitignore` 提示；未实现宿主返回明确 exit 2 提示，供 Phase 2 零改动挂载）。
   - `board post`：`MENTION_RE` 支持中文标点（`：；、，。！？（【「『`）与反引号（`` `@role` ``）前导的 `@mention`。

2. **`paper-tools-cli.mjs`**：
   - `revision-init --seal-contract-from <draft>`（JS 参数 `sealContractFrom`）：
     - 允许非 Antigravity 总控在活跃运行态下把草稿合同写到非 TCB 路径（如 `work/.scratch/coordinator/revision-contract-draft.json` 或 `work/08-reviews/audit/revision-contract-draft.json`），经 `revision-init --seal-contract-from <draft>` 校验后原子落盘到只读 TCB `work/09-revisions/revision-contract.json`（与 `--contract` 互斥，同传报 exit 2），返回值新增 `sealedContractPath` 与 `sealedFrom`。
   - `resolveSafeRenderDir(outDir, cwd = process.cwd())`：
     - **Zone 1（`--cwd` 内）**：收紧为**仅允许** `work/.scratch/**` 与 `work/01-exemplars/cache/**`（拒绝 `work/01-exemplars/parsed/**`、`work/06-drafts/**`、`deliverables/**` 等产出/交付区，同时保持所有既有测试路径 `work/01-exemplars/cache/...` 100% 通过）；
     - **Zone 2a（Antigravity Brain）**：保留 `<homeDir>/.gemini/antigravity/brain/<conv-id>/scratch/**`；
     - **Zone 2b（非 Antigravity 宿主中性暂存区）**：新增允许 `<neutralStateRoot>/scratch/**`（即 `SWARM_STATE_ROOT/scratch/**` 或 `~/.accept-paper-swarm/state/<slug>/scratch/**`），执行同等逐级 `fs.lstatSync` 防符号链接/NTFS junction 与非法路径段校验；报错文案改为宿主无关描述。
   - `bib-canonicalize` 预印本升格 `journal` 合并根因修复（`paper-tools-cli.mjs:1860-1868`）：
     - 在 `preserveKeys` 合并路径中，当 `winner.upgradedFromArxiv === true`（或 `bibWasPreprint && !isPreprintEntry(winner)`）时，跳过旧条目残留的 `journal` / `booktitle` / `series`（以及所有命中 `PREPRINT_KEYWORD_RE` 的字段），根治 `@article(arXiv)` 升格为 `@inproceedings` 后旧 `journal` 被回填的缺陷。

---

### 7.5 跨脚本共享进程解析契约（`orchestrator/lib/proc.mjs` — `be-dev-22` 导出，`be-dev-21` 复用）

1. **`resolveCommand(bin)`**（既有导出升级）：
   - 签名：`export function resolveCommand(bin) // -> { cmd: string, prefixArgs: string[], shell: boolean }`
   - `parseCmdShim(shimPath)` 扩展支持 npm（`"%dp0%\..."`）与 pnpm / volta / scoop（`"%~dp0..."` / `%~dp0\...`）两类 Windows `.cmd` 包装脚本。
2. **`quoteForShell(arg)`**（新增导出）：
   - 签名：`export function quoteForShell(arg) // -> string`
   - 修复空字符串 Bug：当 `String(arg) === ''` 时必须返回 `'""'`（杜绝 `gemini -p '' -o json` 回退 `shell: true` 时退化为 `-p -o json`）。
3. **`spawnCliSync(bin, args = [], opts = {})`**（新增导出）：
   - 签名：`export function spawnCliSync(bin, args = [], { cwd, env, encoding = 'utf8', timeout } = {})`
   - 统一经 `resolveCommand(bin)` 解包直接执行（仅在无法解包的未知 shim 时才回退 `shell: true` + `quoteForShell`），供 `scripts/install.mjs` 与 `scripts/validate-targets.mjs` 直接复用，彻底移除两处的脆弱 `cmd.exe` 手工拼接。

---

### 7.6 `orchestrator/` 协议与向前兼容契约（`be-dev-22`）

- **Claude Code worker（`workers.mjs`）**：自动传入 `--plugin-dir <dist/claude-code/accept-paper-swarm>`（存在时，支持 `opts.pluginDir` 覆盖）与 `--disallowedTools Agent,AskUserQuestion`，支持 `model` / `maxBudgetUsd` / `effort` / `env` 透传（预留 Phase 2 `route.json` v2）。
- **Codex worker（`workers.mjs`）**：
  - 修复 `-i` 可变参吞并 `resume` Bug：`resumeId` 存在时严格拼为 `['exec', '-C', cwd, '--sandbox', perm, ...configOverrides, 'resume', resumeId, '--json', '--trust', '--dangerously-bypass-hook-trust', '--skip-git-repo-check', '-o', lastFile, ...(model ? ['-m', model] : []), ...imageFlags, ...extra, '-']`；
  - 对需联网角色（`lit-researcher` / `lit-checker` 或 `opts.networkAccess === true`）自动附加 `-c sandbox_workspace_write.network_access=true`；附加 `--add-dir <neutralStateRoot>` 使沙箱内可写运行状态目录。
- **Gemini CLI worker（`workers.mjs`）**：附加 `--skip-trust` 与 `-e accept-paper-swarm`（可经 `opts.extension` 覆盖）。
- **`doctor.mjs`**：`hooks` 探针必须同时验证 `t4.ok === true && !fs.existsSync(target)` 且 `APS_HOOK_LOG` 记录了真实的 `deny` 决策（或输出包含锁拒绝原因），彻底消除崩溃/超时假阳性；探针不要求伪造 `VERDICT: REVISE` 触发多余 `Stop` 拦截；所有 `register-session` 在 `finally` 中配对 `unregister-session`。
- **`bib-audit.mjs`**：向 `#7B`/`#8B` 附带通用纪律，统一 `--upgrade-preprints` 口径，快照加 `--backup-work`，波次审计加 `--strict --revert --revert-soft`，`finally` 中清理全部已注册会话。

---

### 7.7 `dist/<host>/` 构建期宿主无关化编译与校验契约（`be-dev-21`）

1. **构建期确定性编译（`scripts/build-targets.mjs`）**：
   - 保持 `plugin/` 原文不变（仅修正 `plugin/skills/accept-paper-swarm-latex-checker/SKILL.md:34,72,80` 将 `<appData>/brain/<conversation-id>/latex-pages/` 对齐为 `<appData>/brain/<conversation-id>/scratch/latex-pages/`，使其在 Antigravity 下也符合 `resolveSafeRenderDir` 的 `segs[1] === 'scratch'` 约束）。
   - 在输出 `dist/<host>/<slug>/skills/**`（含 `SKILL.md` 及 `references/*.md`）时，应用确定性 `rewriteSkillForHost(text, host, meta)` 编译规则：
     - 路径改写：`<appData>/brain/<conversation-id>/scratch/...` 与 `<appData>/brain/<conversation-id>/latex-pages/...` → `work/.scratch/<your-role>/...`；
     - 工具名映射：`read_file` / `write_file` / `edit_file` / `run_command` / `search_web` 按宿主工具表替换（Claude Code：`Read`/`Write`/`Edit`/`Bash`/`WebSearch`；Codex：`Bash`/`apply_patch`/`Bash`/`view_image`；Gemini CLI：`read_file`/`write_file`/`replace`/`run_shell_command`/`google_web_search`），并移除非 Antigravity 宿主不存在的 `Append: true` 指令；
     - 协议改写：剔除或重写 `open_board`、`swarm_pane`、`plan.json`、`#19 monitor` 噪声段落，将 `swarm_wait`（0 Token 驻留）重写为交付返回 + `aps-runtime-cli board post`。
   - **元数据与防膨胀修复**：
     - 用显式 `ROLE_SUMMARIES` 18 角色精简字典替代 `build-targets.mjs:129-132` 的损坏正则（解决三家宿主 16/18 代理 description 截断乱码）；
     - Claude Code 18 个内部角色 `SKILL.md` frontmatter 注入 `user-invocable: false`（不加 `disable-model-invocation: true`）；`agents/aps-*.md` 补全 `disallowedTools`（全员禁 `Agent, AskUserQuestion, NotebookEdit`，非文献角色另禁 `WebSearch, WebFetch`）与按角色 `maxTurns`；`hooks/hooks.json` 挂接 `PreToolUse(Write|Edit|MultiEdit|NotebookEdit|Read|Grep|Glob|Bash|PowerShell|Agent)`、`SubagentStart`、`SubagentStop`、`Stop`、`TeammateIdle`、`TaskCompleted`；`.claude-plugin/marketplace.json` 补 `description`；`commands/start.md` 写明 `${CLAUDE_PLUGIN_ROOT}/hooks/aps-runtime-cli.mjs`。
     - Codex：总控 skill 补 `agents/openai.yaml`（`interface`）；`hosts/codex/runtime.md` 补充 `max_concurrent_threads_per_session = 12`、`$accept-paper-swarm`、Mode E `--seal-contract-from` 与 `sandbox_mode` 继承说明；`scripts/install.mjs` 修复 `--workspace --uninstall` 隔离（Claude 检查剩余范围安装数、Codex 仅删工作区 `.codex/hooks.json` 与 `.codex/agents/aps-*.toml`）、本地重装刷新缓存与非零失败退出码，并校验 Claude Code `>= 2.1.139` / Codex `>= 0.173`。
     - Gemini CLI：`hooks/hooks.json` `BeforeTool` 扩展为 `write_file|replace|read_file|grep_search|glob|run_shell_command`；`hosts/gemini-cli/agent.md.tmpl` 补 `max_turns` / `timeout_mins` / `tools`；`command-start.toml` 补显式 `aps-runtime-cli.mjs` 路径。

2. **零残留校验断言（`scripts/validate-targets.mjs`）**：
   - 对 `dist/<host>/<slug>/skills/**` 扫描断言零残留以下 Antigravity 专有词元：`<appData>/brain/`、`open_board`、`swarm_pane`、`Append:\s*true`（除显式对照说明外），确保模型不再照抄崩溃命令；
   - 断言 18 个代理 description 均不含 `).bib` / `)(` 等正则截断畸形；
   - `--with-cli` 同时校验 Claude Code 的 marketplace 根目录与 plugin 目录，并对 Codex `codex-agents/*.toml` 做语法解析校验；
   - 复用 `orchestrator/lib/proc.mjs` 的 `spawnCliSync`。

3. **测试同步说明（`be-dev-23`）**：
   - 更新 `tests/build-and-install.test.mjs:43`（由“verbatim bodies”升级为“宿主编译改写 + 零 Antigravity 残留断言”）与 `:202`（多工作区卸载隔离）；
   - 更新 `tests/orchestrator.test.mjs:126`（`he2016resnet` 升格后不再产生旧 `journal` 告警，另建用例验证 `finalAudit` 告警透出）；
   - 扩充 Phase 0+1 全覆盖测试：`shell-guard` 对抗集、`deai-checker` 跨宿主盲读矩阵、分片 `-k` 身份缓存与 Mode E 单文件锁、`CONTROL_PLANE_GLOBS` 与 `active-run.json` 篡改检测、`other-agent` 拦截、`apply_patch` 空目标 Fail-Closed、Claude Agent Teams `exitCode: 2`、`codex exec -i ... resume` 与 `gemini -p ''` 参数构造、`revision-init --seal-contract-from`、`resolveSafeRenderDir` Zone 1 收紧 + Zone 2b、`snapshot --backup-work` / `prune` / `--revert-soft` / `--strict`。
