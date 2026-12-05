# accept-paper-swarm 运行规程 · OpenAI Codex CLI 专页

> 宿主标识：`codex`（用于 `aps run start --host codex`）。本页给出 Codex 的具体做法；下方通用部分给出对照表和总控、worker 规程。

## Codex 工具对照

| 需求 | Codex 做法 |
| :--- | :--- |
| 派出角色子代理 | 使用 Codex 子代理功能，派出名为 `aps-<role>` 的**自定义代理**。安装脚本已把 18 个 TOML 写入 `~/.codex/agents/`，或项目的 `.codex/agents/`。派单消息就是完整 brief，首行写 `[swarm:accept-paper-swarm] @<role>[-k]`。同一角色有多个分片时，派多个代理，每份 brief 写明自己的 task 行 |
| 并行一个波次 | 一次派出本波所有子代理，**等待全部返回**后再汇总；并发上限由 `[agents] max_concurrent_threads_per_session` 控制 |
| 续派 / 打回 | 向该子代理线程追加消息（保留上下文）；线程已关闭时重新派单，并附上次报告路径和打回意见 |
| 问作者（HITL） | 交互会话中，在对话里一次列出全部问题（推荐项标 `(Recommended)`），然后结束本轮等待作者回复；无头 `codex exec` 中不提问，按 SKILL.md 采用推荐项或受控 `\authorcheck{TBD: ...}` 兜底 |
| 进度看板 | 计划工具（update_plan） |
| 查看 300 DPI 页面 PNG | 本地看图工具（view_image）；无法看图时报 `UNREADABLE` / `BLOCKED` |
| 读写文件、运行 CLI | shell 工具和 `apply_patch` |

## Codex 上的自动保障与限制

- **钩子装在工作区，不随插件生效**：Codex CLI 不加载 `codex plugin add` 安装的插件里自带的钩子（codex-cli 0.173 实测）。零信任钩子写在**论文工作区**的 `<project-cwd>/.codex/hooks.json`，有两种安装方式：
  - `node scripts/install.mjs --host codex --workspace <project-cwd>`；
  - 或 `aps workspace-hooks install --cwd "<project-cwd>"`。
  启用钩子还需两步：Codex 询问时**信任该项目文件夹**，然后在 `/hooks` 里批准 accept-paper-swarm 的钩子。无头运行用 `codex exec --trust --dangerously-bypass-hook-trust`。
  总控开工时若发现 `<project-cwd>/.codex/hooks.json` 不存在，先提醒用户安装；未安装时只能依赖快照审计。
- **写前钩子**：
  - codex-cli 0.173 实测：子代理的 PreToolUse 带 `agent_type: aps-<role>`，因此 `apply_patch` 写入按**角色**执行五条硬不变量和 `.accept-paper-swarm/ownership.json`，与 Claude Code 同级。
  - 主代理（总控）和不带 `agent_type` 的旧版 Codex，只在 `aps run start` 之后执行与角色无关的不变量：用户源码/数据、返修基线与合同、插件控制目录、官方模板只读。
  - shell 重定向写入不经过 `apply_patch`，分片级收窄同样无法在写前拦截，这两类都依赖第 3 节第 3 步的快照审计，**每个波次都必须执行**。
- **交付门禁**：SubagentStop 钩子按 `aps-<role>` 识别角色，检查状态令牌和磁盘产物，不合格时自动打回一次。
- **子代理开关**：如果子代理没有出现，检查 `~/.codex/config.toml` 的 `[agents] enabled` 是否为 `true`。
- 子代理不能再派子代理。pdf-reader 的 OCR 子助手、style-builder 的按章分片，都由总控直接派出。
