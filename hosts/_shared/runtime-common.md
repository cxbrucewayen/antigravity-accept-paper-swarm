# accept-paper-swarm 跨宿主运行规程（通用部分）

> 适用于 Claude Code、OpenAI Codex CLI、Gemini CLI 的原生插件模式。各 SKILL.md 和 `references/` 原文按 Google Antigravity `/swarm` 编写；在这些宿主上，**本规程及上方的宿主专页优先**于原文里的 Antigravity 专有说法。业务规范（五大模式、三区隔离、18 角色职责、状态令牌、工单与 HITL 协议、17 个 CLI 子命令）一律以 SKILL.md 为准，不受本规程影响。

## 1. 路径约定

- `<plugin-root>`：本插件包根目录，即任一 `skills/<name>/SKILL.md` 向上两级。下列两个 CLI 都在 `<plugin-root>/hooks/` 下：
  - 业务 CLI：`node "<plugin-root>/hooks/paper-tools-cli.mjs" <子命令> --cwd "<project-cwd>" ...`（与 SKILL.md 完全相同）
  - 运行时 CLI：`node "<plugin-root>/hooks/aps-runtime-cli.mjs" <子命令> ...`（下文简写为 `aps`）
- `<project-cwd>`：用户论文工作区根目录。
- 不确定 `<plugin-root>` 时，运行 `node "<SKILL.md 上两级>/hooks/aps-runtime-cli.mjs" host-info`，它会打印插件根目录、插件标识和两个 CLI 的绝对路径。

## 2. Antigravity 原语对照表

| SKILL.md 原文（Antigravity） | 在本宿主上的做法 |
| :--- | :--- |
| `/swarm` 会话、总控 | 当前 CLI 会话的主代理就是总控（coordinator） |
| `swarm{action:"add", name:"<role>", tasks:[...], brief}` | 派出子代理 `aps-<role>`，具体工具见宿主专页。`tasks[]` 的每一项单独派一个子代理，在该 brief 中写入 `【本分片 task 行】<该项内容>`，并在首行标注分片名 `@<role>-k` |
| 分片名 `<role>-k`、`[swarm:accept-paper-swarm]` | 保留：每份 brief 首行写 `[swarm:accept-paper-swarm] @<role>[-k]`，最终回复与看板消息也使用这个名字 |
| `swarm_wait` / 待命 / 0 Token 驻留 | 交付后**结束本次任务**，返回最终回复。需要再次工作时，由总控续派（同一子代理续聊，或新派单并附上次报告路径） |
| `read_board(since)` / Drain-Before-Park | `aps board read --cwd "<project-cwd>" --for <你的名字> --since <seq>` |
| 在看板发帖 / `@role` 点名 | `aps board post --cwd "<project-cwd>" --from <你的名字> --text "<消息>"`，**并在最终回复里写出同一条消息**，总控据此转派 |
| `ask_question`（问作者） | 只有总控能问人，工具见宿主专页。worker 写好 hitl 问题 JSON，发 `[escalate] NEEDS_INPUT @coordinator` 后结束 |
| `read_file` / `write_file` / `edit_file` / `run_command` | 宿主自带的读、写、改、shell 工具。`Append: true` 分段写入改为"先写首段，再用编辑工具追加" |
| 用 `read_file` 查看 PNG 页面图 | 宿主的看图能力，见宿主专页。必须真正看到图片再下结论；看不到就报 `UNREADABLE` / `BLOCKED`，不得臆断 |
| `<appData>/brain/<conversation-id>/scratch/...`、`.../latex-pages/...` | `<project-cwd>/work/.scratch/<你的名字>/...`（所有角色可写，不进入交付物） |
| `search_web` | 宿主的联网搜索工具；没有时用 `paper-tools-cli lit-lookup` |
| `swarm{action:"title"}`、`open_board`、`plan.json` / `swarm_pane`、`monitor` / `narrator`、`swarm{action:"kill"}` | 不适用。进度用宿主的待办或计划工具记录；不回显 `open_board`；子代理任务结束即释放 |
| Stop 门禁 | 子代理结束钩子（宿主支持时会自动打回），外加 `aps role-gate` 自检 |
| 写锁 / 零信任钩子 | 写前钩子按宿主能力拦截，外加每个波次的快照审计（第 3 节第 3 步） |
| `/goal` 无人值守 | 改用 aps-swarm 编排器（见 README） |

## 3. 总控规程

1. **开工**：读完总控 SKILL.md 和本规程，按 SKILL.md 识别模式（A–E）和需要拉起的最小角色集。
2. **登记运行**：`aps run start --cwd "<project-cwd>" --host <本宿主> --mode <模式>`，开启运行期只读保护。全部结束后执行 `aps run stop --cwd "<project-cwd>"`。
3. **每个波次的快照审计**：
   - 派出本波子代理之前：`aps snapshot --cwd "<project-cwd>"`，记下输出的快照文件路径。
   - 本波子代理全部返回后：`aps ownership-audit --cwd "<project-cwd>" --before <快照> --roles <本波角色,逗号分隔>`。
   - 结果为 HARD 违规（篡改用户源码/数据/模板/返修基线）时，加 `--revert` 回滚，并把违规原因发回对应角色返工。SOFT 违规（越出角色可写清单）要逐条核实：确属越权就打回。
   - 总控自己运行的 CLI（如 `revision-init` 窄化 `ownership.json`）放在快照**之前**执行。
4. **派单**：
   - 从 `references/brief-templates.md` 取对应模板，把 `<plugin-root>`、`<project-cwd>` 等占位符全部替换为真实绝对路径。
   - 首行保留 `[swarm:accept-paper-swarm] @<role>[-k]`。
   - 在【必读技能】之后加一行：`【宿主规程】read "<plugin-root>/runtime/<本宿主>.md"`。
   - 原模板【通用纪律】中的 `read_board` / `swarm_wait` 一律按第 2 节对照执行。
   - 同一波次互不依赖的角色和分片要并行派出。
5. **收件与转派**：
   - 子代理返回后，读它的最终回复，再执行 `aps board read --cwd "<project-cwd>" --for coordinator --since <上次 seq>`。
   - 按 `@` 对象和状态令牌决定下一步，规则同 `references/collaboration-playbooks.md`：
     - `REVISE` → 打回原作者；
     - `PASS` → 进入下一阶段；
     - `[ticket]` / `[query]` → 派给目标角色，拿到答复后再续派请求方。
6. **门禁**：
   - 宿主有子代理结束钩子（Claude Code、Codex）时，缺状态令牌或缺产物会被自动打回一次。
   - 宿主没有这种钩子（Gemini CLI）时，总控必须对每个返回的 worker 跑一次：把最终回复存到 `work/.scratch/coordinator/<名字>.txt`，再执行 `aps role-gate --cwd "<project-cwd>" --role <role> --text-file <该文件>`。结果为 BLOCK 时，把原因发回该 worker 续改。
7. **HITL**：worker 发出 `[escalate] NEEDS_INPUT` 并写好 `hitl-*.json` 后，总控用宿主的提问工具一次问完（首选项标 `(Recommended)`），把答复写入 `work/blackboard/author-decisions.json`，再续派相关角色。作者没有回应时，按 SKILL.md 用受控橙色 `\authorcheck{TBD: ...}` 兜底。
8. **收尾**：按 SKILL.md 执行 `stage-deliverable` 和终检，向用户汇报 `[done] ...`，最后 `aps run stop`。

## 4. Worker 规程（所有 `aps-<role>` 子代理）

1. 先读 brief【必读技能】里的 SKILL.md（可能已预加载）和本规程；你的名字就是 brief 首行的 `@<role>[-k]`。
2. 只写你的独占输出。临时文件放 `work/.scratch/<你的名字>/`。越权写入会被写前钩子拒绝，或在事后审计中被回滚。
3. 不要再派子代理。SKILL.md 里"派出子助手 / 分片"一类的步骤，改为在最终回复里请总控代派，写明每个分片的 task 行。
4. 需要其他角色协助时，按 SKILL.md 写工单 JSON，执行 `aps board post`，在最终回复写 `[ticket] @<role> ...` 或 `[query] @<role> ...` 后结束，由总控转派。
5. **交付**：最终回复必须包含：
   - 状态令牌行（例如 `LIT_STATUS: READY_FOR_CHECK`）；
   - 产物路径；
   - 下一位 `@角色`；
   - 必跑 CLI 的回执摘要。
   同一条消息也要 `aps board post` 一份。交卷前可自检：`aps role-gate --cwd "<project-cwd>" --role <role> --text "<你的最终回复>"`。
6. 被打回或续派时：先 `aps board read --for <你的名字>` 读待处理消息，再按意见修改并重新交付。
