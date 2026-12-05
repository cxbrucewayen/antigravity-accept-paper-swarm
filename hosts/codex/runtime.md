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

- **写前钩子**：Codex 的 PreToolUse 拿不到"是哪个子代理在写"。因此在 `aps run start` 之后，插件只对**所有**写操作执行与角色无关的不变量：用户源码/数据、返修基线与合同、插件控制目录、官方模板只读。**角色级写锁依赖第 3 节第 3 步的快照审计**，每个波次都必须执行。
- **交付门禁**：SubagentStop 钩子按 `aps-<role>` 识别角色，检查状态令牌和磁盘产物，不合格时自动打回一次。
- **首次使用**：Codex 只运行已信任的插件钩子。安装后打开 Codex 执行 `/hooks`，信任 accept-paper-swarm 的钩子；无头运行可加 `--dangerously-bypass-hook-trust`。
- **子代理开关**：如果子代理没有出现，检查 `codex features list` 中的多代理功能是否开启，以及 `~/.codex/config.toml` 的 `[agents] enabled` 是否为 `true`。
- 子代理不能再派子代理。pdf-reader 的 OCR 子助手、style-builder 的按章分片，都由总控直接派出。
