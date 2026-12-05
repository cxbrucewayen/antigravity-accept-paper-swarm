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
  - 根因修复属于 `paper-tools-cli.mjs` 的业务逻辑，留作后续。
