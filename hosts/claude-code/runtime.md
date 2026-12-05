# accept-paper-swarm 运行规程 · Claude Code 专页

> 宿主标识：`claude-code`（用于 `aps run start --host claude-code`）。本页给出 Claude Code 的具体工具，下方的通用部分给出对照表和总控、worker 规程。

## Claude Code 工具对照

| 需求 | Claude Code 做法 |
| :--- | :--- |
| 派出角色子代理 | Agent 工具，`subagent_type: "accept-paper-swarm:aps-<role>"`，`prompt` 填写完整 brief（首行 `[swarm:accept-paper-swarm] @<role>[-k]`）。同一角色多个分片就多次调用，每份 brief 写明自己的 task 行 |
| 并行一个波次 | 在同一条消息里发出多个 Agent 调用。耗时长的分片可以设 `run_in_background: true`，完成后会收到通知 |
| 续派 / 打回（保留上下文） | 用 SendMessage 发给该子代理返回的 agent id；不可用时重新派单，并附上次报告路径和打回意见 |
| 问作者（HITL） | AskUserQuestion：每题 2–4 个选项，推荐项放第一个并标 `(Recommended)`，与 `hitl-*.json` 的 `questions[]` 一一对应 |
| 进度看板 | 用待办 / 任务工具（如可用）记录各阶段和波次 |
| 查看 300 DPI 页面 PNG | Read 工具直接读取图片文件 |
| 读写文件、运行 CLI | Read / Write / Edit，以及 Bash（Windows 上也可用 PowerShell） |

## Claude Code 上的自动保障

- **写前角色锁**：插件的 PreToolUse 钩子按子代理类型 `accept-paper-swarm:aps-<role>` 识别角色，执行五条硬不变量和 `.accept-paper-swarm/ownership.json`。被拒绝时，子代理会看到拒绝原因。主代理（总控）不受角色锁限制。
- **交付门禁**：SubagentStop 钩子检查子代理最终回复中的状态令牌和磁盘产物，不合格时自动打回一次（"blocks at most once"）。
- **分片级收窄**（例如 `paper-reviser-2` 只能改一个文件）在写前钩子里只能按基础角色执行，必须依靠第 3 节的快照审计和模式 E 的 `revision-scope-audit` 兜底。
- 子代理不能再派子代理。pdf-reader 的 OCR 子助手、style-builder 的按章分片，都由总控直接派出。
- 不要用 `claude --bare` 运行本插件，它会跳过插件钩子。
