# accept-paper-swarm 运行规程 · OpenAI Codex CLI 专页

> 宿主标识：`codex`（用于 `aps run start --host codex`）。最低验证版本：**`codex-cli >= 0.173`**（实测 `PreToolUse` / `SubagentStop` 在子代理内携带 `agent_id` 与 `agent_type`）。下方通用部分给出跨宿主规程与总控 / worker 流程。

## 启动与配置前置条件

1. **技能触发方式**：Codex CLI 没有自定义斜杠命令，交互会话中用 **`$accept-paper-swarm <模式与任务>`** 显式唤起总控技能（或直接用自然语言说明“用 accept-paper-swarm 模式 D …”）。
2. **多代理与并发线程配置（`~/.codex/config.toml`）**：Codex 默认并发线程上限仅 3–6，模式 A Stage 1（`pdf-reader-1..N` + `pdf-checker-1..V` + `style`/`asset`/`lit`）极易触顶，建议在 `~/.codex/config.toml` 中调高至 `12`：
   ```toml
   [agents]
   enabled = true
   max_concurrent_threads_per_session = 12   # 旧版别名：max_threads = 12

   [sandbox_workspace_write]
   network_access = true                     # lit-researcher / lit-checker 调用 lit-lookup 联网查 CrossRef/OpenAlex 所需
   ```
   - 特性开关说明（`codex features list`）：旧版 `multi_agent` 已标记为 deprecated，新版为 `multi_agent_v2`；按本地 `codex-cli` 版本保持多代理启用即可。
3. **BYOK / 自定义端点重要提示**：Codex CLI 强制要求 **`wire_api = "responses"`**（`/v1/responses`），不兼容旧版 `/v1/chat/completions`；且项目本地 `.codex/config.toml` 中的 `openai_base_url` / `model_providers` 会被忽略，必须配置在用户级 `~/.codex/config.toml` 或经 CLI `-c` 传入。

## Codex 工具对照

| 需求 | Codex 做法 |
| :--- | :--- |
| 派出角色子代理 | 使用 Codex 子代理功能，派出名为 `aps-<role>` 的**自定义代理**（安装脚本已把 18 个 TOML 写入 `~/.codex/agents/` 或项目 `.codex/agents/`）。派单消息即完整 brief，**首行必须写 `[swarm:accept-paper-swarm] @<role>[-k]`**。同一角色多个分片时派多个代理，每份 brief 写明自己的 task 行 |
| 并行一个波次 | 一次派出本波所有子代理，**等待全部返回**后再汇总；并发上限由 `[agents] max_concurrent_threads_per_session`（别名 `max_threads`）控制 |
| 续派 / 打回 | 向该子代理线程追加消息（保留上下文）；线程已关闭时重新派单，并附上次报告路径和打回意见 |
| 问作者（HITL） | 交互会话中，在对话里一次列出全部问题（推荐项标 `(Recommended)`），结束本轮等待作者回复；无头 `codex exec` 中不提问，按 `SKILL.md` 采用推荐项或受控 `\authorcheck{TBD: ...}` 兜底 |
| 进度看板 | 计划工具（`update_plan`） |
| 查看 300 DPI 页面 PNG | 本地看图工具（`view_image`）；无法看图时如实报 `UNREADABLE` / `BLOCKED` |
| 读写文件、运行 CLI | `Bash`（shell 工具）和 `apply_patch` |

## Codex 上的自动保障、沙箱与模式 E 说明

- **工作区钩子与 `.gitignore` 提示**：Codex CLI 不加载 `codex plugin add` 安装的插件内自带钩子（`plugin_hooks` 已移除）。零信任钩子安装在**论文工作区**的 `<project-cwd>/.codex/hooks.json`：
  - `node scripts/install.mjs --host codex --workspace "<project-cwd>"`；
  - 或 `node "<plugin-root>/hooks/aps-runtime-cli.mjs" workspace-hooks install --cwd "<project-cwd>"`（Windows 自动写入 PowerShell 单引号安全的 `commandWindows`）。
  - 启用钩子需两步：Codex 询问时**信任该项目文件夹**，并在 `/hooks` 里批准 accept-paper-swarm 钩子（无头运行用 `codex exec --trust --dangerously-bypass-hook-trust`）。
  - **Git 提示**：`.codex/hooks.json` 含本机绝对路径，请务必将 `.codex/hooks.json`（或 `.codex/`）加入论文项目的 `.gitignore`，避免提交本机路径。
- **全覆盖写前钩子（`Bash|apply_patch|Edit|Write|swarm|mcp__.*__swarm`）**：
  - `codex-cli >= 0.173` 中子代理携带 `agent_id`、`agent_type: aps-<role>` 与子代理 `transcript_path`；钩子从首部提取 `@<role>-k` 并缓存分片身份，在 `apply_patch` 与 `Bash` 上同步强制五条硬不变量、`.accept-paper-swarm/ownership.json`、控制面只读（`.codex/**`、`.claude/**`、`.gemini/**`、`.accept-paper-swarm/**`）、`shell-guard` 及 `deai-checker` 严格白名单盲读隔离；
  - 无法解析出目标路径的写工具载荷默认 Fail-Closed 拒绝；主线程（或旧版无 `agent_type`）在 `aps run start` 之后执行与角色无关的不变量与 Shell 守卫。
- **关于 `sandbox_mode` 继承**：Codex `0.149+` 中子代理通常继承父会话的 `sandbox_mode`，且检查员需要写入 `work/*/audit/**`，因此 `codex-agents/*.toml` **不依赖** `sandbox_mode = "read-only"` 做角色隔离——真正的隔离由工作区 `.codex/hooks.json` 与每波 `aps snapshot --backup-work` / `ownership-audit --strict --revert --revert-soft` 双重兜底。
- **模式 E 返修合同原子封存（`--seal-contract-from`）**：在 Codex 原生模式下，`aps run start` 开启后只读 TCB 保护会对主线程同样拦截对 `work/09-revisions/revision-contract.json` 的直接编辑。请先把合同草案写到 `work/.scratch/coordinator/revision-contract-draft.json`，再运行：
  ```bash
  node "<plugin-root>/hooks/paper-tools-cli.mjs" revision-init --cwd "<project-cwd>" \
    --source-paper-dir "<原论文目录>" \
    --seal-contract-from work/.scratch/coordinator/revision-contract-draft.json --pretty
  ```
  由 CLI 校验并原子封存至只读 TCB `work/09-revisions/revision-contract.json` 并收窄分片 `ownership.json`。
- **交付门禁**：`SubagentStop` 钩子按分片/基础角色检查状态令牌与磁盘产物（含 `style-builder-k` 分片放行），不合格时自动打回一次。
- 子代理不能再派子代理。`pdf-reader` 的 OCR 子助手、`style-builder` 的按章分片，均由总控直接派出。
