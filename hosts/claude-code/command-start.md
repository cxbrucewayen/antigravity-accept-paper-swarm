---
description: 启动 accept-paper-swarm 学术论文 swarm（模式 A 写论文 / B PDF 转 MD / C 写作标准包 / D 文献核查 / E 审稿返修与回信）
argument-hint: <模式与任务说明，例如 "模式 D：核查 refs/references.bib">
---

以 accept-paper-swarm 总控身份启动本次任务：$ARGUMENTS

1. 加载 skill `{{SLUG}}:{{SLUG}}`（总控规范），并用 `Read` 读取 `${CLAUDE_PLUGIN_ROOT}/runtime/claude-code.md`（Claude Code 运行规程）。两个 CLI 的显式路径为：
   - 运行时 CLI：`node "${CLAUDE_PLUGIN_ROOT}/hooks/aps-runtime-cli.mjs"`
   - 业务 CLI：`node "${CLAUDE_PLUGIN_ROOT}/hooks/paper-tools-cli.mjs"`
2. 按总控规范识别模式（A–E），先执行运行登记，再运行对应的 Step 0 探针：
   ```bash
   node "${CLAUDE_PLUGIN_ROOT}/hooks/aps-runtime-cli.mjs" run start --host claude-code --cwd "<project-cwd>" --mode <A|B|C|D|E>
   ```
   （模式 E 锁定返修合同时，将合同草案写入 `work/.scratch/coordinator/revision-contract-draft.json`，再调用 `paper-tools-cli.mjs revision-init --seal-contract-from work/.scratch/coordinator/revision-contract-draft.json` 原子封存至只读 TCB。）
3. 用 `Agent` 工具按波次并行派出 `{{SLUG}}:aps-<role>` 子代理（brief 首行必须写 `[swarm:accept-paper-swarm] @<role>[-k]`）。每个波次前后分别执行 `aps-runtime-cli.mjs snapshot --backup-work` 与 `ownership-audit --strict --revert --revert-soft`。需要作者决策时用 `AskUserQuestion`，全部完成后执行 `aps-runtime-cli.mjs run stop`。
