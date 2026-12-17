# accept-paper-swarm 运行规程 · Claude Code 专页

> 宿主标识：`claude-code`（用于 `aps run start --host claude-code`）。最低验证版本：**Claude Code `>= 2.1.139`**（插件 `hooks/hooks.json` 使用 exec-form `command: "node", args: [...]`）。下方通用部分给出跨宿主规程与总控 / worker 流程。

## Claude Code 工具对照

| 需求 | Claude Code 做法 |
| :--- | :--- |
| 派出角色子代理（默认模式） | `Agent` 工具，`subagent_type: "accept-paper-swarm:aps-<role>"`，`prompt` 填写完整 brief（**首行必须写 `[swarm:accept-paper-swarm] @<role>[-k]`**，钩子据此登记分片身份）。同一角色多个分片就多次调用，每份 brief 写明自己的 task 行 |
| 并行一个波次 | 在同一条消息里发出多个 `Agent` 调用。耗时长的分片可设 `run_in_background: true`，完成后会收到通知 |
| 续派 / 打回（保留上下文） | 用 `SendMessage` 发给该子代理返回的 `agentId`；不可用时重新派单，并附上次报告路径和打回意见 |
| 问作者（HITL） | `AskUserQuestion`：每题 2–4 个选项，推荐项放第一个并标 `(Recommended)`，与 `hitl-*.json` 的 `questions[]` 一一对应 |
| 进度看板 | 用内置待办 / 任务工具记录各阶段与波次 |
| 查看 300 DPI 页面 PNG | `Read` 工具直接读取图片文件（注意多图单会话上限与自动缩放：严守每分片 `<=10` 张 300 DPI PNG） |
| 读写文件、运行 CLI | `Read` / `Write` / `Edit` / `Grep` / `Glob`，以及 `Bash`（Windows 上也可用 `PowerShell`） |

## 两种编排形态：Subagents（默认）与 Agent Teams（可选）

1. **Subagents（默认，推荐所有模式）**：
   - 主代理即总控，通过 `Agent` 工具按波次派出 `accept-paper-swarm:aps-<role>`，所有角色自动预加载对应 `skills/accept-paper-swarm-<role>/SKILL.md`，并受 `disallowedTools`（全员禁 `Agent, AskUserQuestion, NotebookEdit`，非文献角色另禁 `WebSearch, WebFetch`）和按角色 `maxTurns` 约束。
2. **Agent Teams（可选，适合模式 A/E 密集点对点返工）**：
   - 在环境启用 `CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS=1` 后，可创建持久化队友（teammates），直接基于 `agents/aps-*.md` 生成并支持队友间 `SendMessage` 减少总控中转上下文膨胀。
   - **重要差异**：Agent Teams 队友继承 `agents/aps-*.md` 的工具限制与提示词，但**不自动预加载 `skills:`**——每个代理正文第 1 条已写明用 `Read` 读取 `skills/accept-paper-swarm-<role>/SKILL.md` 的回退指令。
   - **完整零信任纳管**：插件 `hooks/hooks.json` 已同时挂接 `TeammateIdle` 与 `TaskCompleted` 钩子；当队友未满足 `ROLE_CONTRACTS` 状态令牌或磁盘产物时，以 **exit code `2` + `stderr`** 拦回（带单次防死循环记录），且 `PreToolUse` 通过 `teammate_name` / `agent_type` 同样强制写锁、Shell 守卫与 `deai-checker` 盲读隔离。

## Claude Code 上的自动保障

- **全覆盖写前钩子（`PreToolUse`）**：匹配 `Write|Edit|MultiEdit|NotebookEdit|Bash|PowerShell|Read|Grep|Glob|Agent|swarm|mcp__.*__swarm`：
  - 对 `aps-<role>` 子代理与队友强制五条硬不变量、`.accept-paper-swarm/ownership.json`、控制面只读（`.claude/**`、`.codex/**`、`.gemini/**`、`.accept-paper-swarm/**`）与 `shell-guard`（拦截 `Bash` / `PowerShell` 重定向及 `Set-Content`/`Out-File`/`Move-Item`/`Remove-Item`/`sed -i`/内联脚本越权写）；
  - 对 `aps-deai-checker` 在 `Read`/`Grep`/`Glob`/`Bash`/`PowerShell` 全链路强制盲读隔离（拦截 `05-outline/**`、`08-reviews/**`、`revision-contract.json`、`baseline/**`、`response-letter/**`、`work/blackboard/board.jsonl`、他人 `work/.scratch/**` 及无路径限定的根目录 `Grep`/`Glob`）；
  - 活跃运行期（`aps run start` 之后），非 `aps-*` 内置子代理（如 `general-purpose`、`Explore`）同样受与角色无关的不变量与 Shell 守卫保护。
- **分片 `-k` 实时身份缓存**：通过 `PreToolUse(Agent)` + `SubagentStart` + `agent_id` / `agent_transcript_path` 缓存具体分片名（如 `style-builder-1`、`paper-reviser-2`），使 `style-builder-k` 的 `SubagentStop` 门禁与模式 E `paper-reviser-k` 的单文件写锁在写前实时生效。
- **交付门禁**：`SubagentStop`、`Stop`（含 `claude --agent accept-paper-swarm:aps-<role>` 主线程模式）、`TeammateIdle` 与 `TaskCompleted` 均核验状态令牌与磁盘产物，每回合最多打回一次。
- **模式 E 合同封存**：通过 `paper-tools-cli.mjs revision-init --seal-contract-from <draft>` 原子写入只读 TCB `work/09-revisions/revision-contract.json`。

## Windows 与 PowerShell 注意事项

- 插件全部钩子采用 exec-form（`command: "node", args: ["${CLAUDE_PLUGIN_ROOT}/hooks/hook-entry.mjs", ...]`），不经由 Windows Git Bash / `cmd.exe` 字符串拼接，避免路径空格与反斜杠转义损坏（要求 Claude Code `>= 2.1.139`）。
- Windows 上 Claude Code 同时暴露 `Bash` 与 `PowerShell` 工具，二者均已在 `PreToolUse` 白名单与 `shell-guard` 管控之下；写 Markdown/LaTeX/JSON 仍必须优先使用 `Write` / `Edit`，严禁靠 PowerShell `Out-File` / `Set-Content` 或 `>` 重定向落盘。
- 本地重新安装同一版本（如 `1.5.0`）时，请运行 `node scripts/install.mjs --host claude-code --force-reinstall` 刷新 `~/.claude/plugins/cache/` 缓存。
- 不要使用 `claude --bare` 运行本插件，它会跳过插件钩子。
