# accept-paper-swarm 运行规程 · Gemini CLI 专页

> 宿主标识：`gemini-cli`（用于 `aps run start --host gemini-cli`）。本页给出 Gemini CLI 的具体做法；下方通用部分给出对照表和总控、worker 规程。

## Gemini CLI 工具对照

| 需求 | Gemini CLI 做法 |
| :--- | :--- |
| 派出角色子代理 | 扩展自带 18 个子代理 `aps-<role>`，每个子代理以同名工具的形式提供。调用 `aps-<role>` 时，把完整 brief（首行 `[swarm:accept-paper-swarm] @<role>[-k]`）作为任务内容传入。同一角色有多个分片时，多次调用，每份 brief 写明自己的 task 行 |
| 并行一个波次 | 支持并行调用时一次发出本波所有子代理调用，否则依次调用；全部返回后再汇总 |
| 续派 / 打回 | 再次调用同一子代理工具（新上下文），附上次报告路径、打回意见和待处理的看板消息 |
| 问作者（HITL） | 有提问工具（如 `ask_user`）时用它一次问完（推荐项标 `(Recommended)`）；没有时在对话里列出全部问题并结束本轮；无头 `gemini -p` 中不提问，按 SKILL.md 采用推荐项或受控 `\authorcheck{TBD: ...}` 兜底 |
| 进度看板 | 待办工具（`write_todos`） |
| 查看 300 DPI 页面 PNG | `read_file` 读取图片文件（多模态） |
| 读写文件、运行 CLI | `read_file`、`write_file`、`replace`、`run_shell_command` |

## Gemini CLI 上的自动保障与限制

- **写前钩子**：Gemini CLI 的 BeforeTool 拿不到"是哪个子代理在写"。因此在 `aps run start` 之后，插件只对**所有** `write_file` / `replace` 执行与角色无关的不变量：用户源码/数据、返修基线与合同、插件控制目录、官方模板只读。**角色级写锁依赖第 3 节第 3 步的快照审计**，每个波次都必须执行。
- **交付门禁**：Gemini CLI 没有子代理结束事件，**总控必须对每个返回的 worker 运行 `aps role-gate`**（见第 3 节第 6 步），结果为 BLOCK 时打回续改。AfterAgent 钩子只对由 aps-swarm 编排器登记过角色的无头 worker 生效。
- 子代理不能再调用其他子代理。pdf-reader 的 OCR 子助手、style-builder 的按章分片，都由总控直接派出。
- 扩展钩子只能拿到安全白名单内的环境变量，因此编排器通过 `--session-id` 加会话登记（`aps register-session`）来告诉钩子 worker 的角色。
