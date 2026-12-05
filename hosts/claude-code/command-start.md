---
description: 启动 accept-paper-swarm 学术论文 swarm（模式 A 写论文 / B PDF 转 MD / C 写作标准包 / D 文献核查 / E 审稿返修与回信）
argument-hint: <模式与任务说明，例如 "模式 D：核查 refs/references.bib">
---

以 accept-paper-swarm 总控身份启动本次任务：$ARGUMENTS

1. 加载 skill `{{SLUG}}:{{SLUG}}`（总控规范），并读取同一插件包里的 `runtime/claude-code.md`（Claude Code 运行规程，其中的工具对照优先于 SKILL.md 里的 Antigravity 说法）。
2. 按总控规范识别模式，执行 `aps-runtime-cli run start --host claude-code`，再完成 Step 0 探针。
3. 用 Agent 工具派出 `{{SLUG}}:aps-<role>` 子代理，按波次推进。每个波次前后分别做快照和越权审计。需要作者决策时用 AskUserQuestion。
