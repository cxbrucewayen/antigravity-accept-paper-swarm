# accept-paper-swarm 运行规程 · Gemini CLI 专页

> 宿主标识：`gemini-cli`（用于 `aps run start --host gemini-cli`）。下方通用部分给出跨宿主规程与总控 / worker 流程。

## Gemini CLI 工具对照

| 需求 | Gemini CLI 做法 |
| :--- | :--- |
| 派出角色子代理 | 扩展自带 18 个本地子代理 `aps-<role>`（已配置按角色 `max_turns`、`timeout_mins` 与精简 `tools` 白名单）。调用 `aps-<role>` 时，把完整 brief（首行 `[swarm:accept-paper-swarm] @<role>[-k]`）作为任务内容传入。同一角色有多个分片时多次调用，每份 brief 写明自己的 task 行 |
| 并行一个波次 | 支持并行调用时一次发出本波所有子代理调用，否则依次调用；全部返回后再汇总 |
| 续派 / 打回 | 再次调用同一子代理工具（新上下文），附上次报告路径、打回意见和待处理的看板消息 |
| 问作者（HITL） | 有提问工具（如 `ask_user`）时用它一次问完（推荐项标 `(Recommended)`）；没有时在对话里列出全部问题并结束本轮；无头 `gemini -p` 中不提问，按 `SKILL.md` 采用推荐项或受控 `\authorcheck{TBD: ...}` 兜底 |
| 进度看板 | 待办工具（`write_todos`） |
| 查看 300 DPI 页面 PNG | `read_file` 读取图片文件（多模态） |
| 读写文件、运行 CLI | `read_file`、`write_file`、`replace`、`grep_search`、`glob`、`run_shell_command`（文献角色另含 `google_web_search`） |

## Gemini CLI 上的自动保障与限制

- **前置配置检查**：确认 `~/.gemini/settings.json` 合法且未关闭 `"experimental": { "enableAgents": false }`，否则本地 `aps-<role>` 子代理不会注册。开发调试可用 `node scripts/install.mjs --host gemini-cli --link` 链接本地扩展目录。
- **全覆盖写前钩子（`BeforeTool`）**：匹配 `write_file|replace|read_file|grep_search|glob|run_shell_command|swarm|mcp__.*__swarm`：
  - 在原生模式下，若宿主未传入子代理身份字段，开启 `aps run start` 后对所有 `write_file`/`replace`/`run_shell_command` 强制与角色无关的不变量（用户源码/数据、返修基线与合同、`.gemini/**` 与 `.accept-paper-swarm/**` 控制面、官方模板只读）；**角色级写锁依赖每个波次的 `snapshot --backup-work` 与 `ownership-audit --strict --revert --revert-soft`**；
  - 在 `aps-swarm` 无头编排（已通过 `aps register-session` 登记会话角色）或未来宿主注入 `agent_name`/`agent_type` 时，自动升级为完整角色锁、Shell 守卫与 `deai-checker` 盲读隔离。
- **模式 E 返修合同封存**：在 `aps run start` 开启后，先写草稿到 `work/.scratch/coordinator/revision-contract-draft.json`，再用 `paper-tools-cli.mjs revision-init --seal-contract-from work/.scratch/coordinator/revision-contract-draft.json` 原子写入只读 TCB。
- **交付门禁**：Gemini CLI 没有子代理结束事件，**总控必须对每个返回的 worker 运行 `aps role-gate`**（见通用规程第 3 节第 6 步），结果为 BLOCK 时打回续改。`AfterAgent` 钩子对由 `aps-swarm` 登记过角色的无头 worker 自动生效。
- 子代理不能再调用其他子代理。`pdf-reader` 的 OCR 子助手、`style-builder` 的按章分片，均由总控直接派出。
- 扩展钩子只能拿到安全白名单内的环境变量，因此编排器通过 `--session-id` 加会话登记（`aps register-session`）传递 worker 角色。
