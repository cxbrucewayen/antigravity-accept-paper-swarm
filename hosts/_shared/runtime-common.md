# accept-paper-swarm 跨宿主运行规程（通用部分）

> 适用于 Claude Code、OpenAI Codex CLI、Gemini CLI 的原生插件模式。构建产物中的各 `SKILL.md` 与 `references/*.md` 已面向本宿主完成工具名、暂存目录与协议编译；若存在歧义，**本规程及上方的宿主专页优先**。业务规范（五大模式、三区隔离、18 角色职责、状态令牌、工单与 HITL 协议、17 个 CLI 子命令）一律以 `SKILL.md` 为准。

## 1. 路径约定

- `<plugin-root>`：本插件包根目录，即任一 `skills/<name>/SKILL.md` 向上两级。下列两个 CLI 都在 `<plugin-root>/hooks/` 下：
  - 业务 CLI：`node "<plugin-root>/hooks/paper-tools-cli.mjs" <子命令> --cwd "<project-cwd>" ...`
  - 运行时 CLI：`node "<plugin-root>/hooks/aps-runtime-cli.mjs" <子命令> ...`（下文简写为 `aps`）
- `<project-cwd>`：用户论文工作区根目录。
- Worker 临时渲染图与辅助脚本目录：`<project-cwd>/work/.scratch/<你的名字>/`（所有角色可写、不进入净室交付物，且通过 `pdf-render-pages` 的安全路径校验；亦支持宿主中性状态目录 `~/.accept-paper-swarm/state/accept-paper-swarm/scratch/`）。
- 不确定 `<plugin-root>` 时，运行 `node "<SKILL.md 上两级>/hooks/aps-runtime-cli.mjs" host-info`，它会打印插件根目录、插件标识和两个 CLI 的绝对路径。

## 2. 跨宿主协作与原语映射

| 协作需求 | 在本宿主上的做法 |
| :--- | :--- |
| 总控（coordinator） | 当前 CLI 会话的主代理就是总控 |
| 派发分片子代理 `<role>-k` | 派出子代理 `aps-<role>`（具体工具见宿主专页）。每个分片单独派一个子代理，在 brief 首行写 `[swarm:accept-paper-swarm] @<role>-k`，并在正文中给出 `【本分片 task 行】<该项内容>` |
| 看板读 / 写 | 读：`aps board read --cwd "<project-cwd>" --for <你的名字> --since <seq>`；写：`aps board post --cwd "<project-cwd>" --from <你的名字> --text "<消息>"`，**并在最终回复里输出同一条消息** |
| 交付与返工 | 交付后**结束本次任务**并返回最终回复；需要返工或处理工单时，由总控续派（原线程续聊，或新派单附上次报告路径） |
| 问作者（HITL） | 只有总控能向作者提问（工具见宿主专页）。worker 写好 `hitl-*.json`，发 `[escalate] NEEDS_INPUT @coordinator` 后结束 |
| 长文件分批写与看图 | 分段写入采用「先写首段，再用宿主编辑工具追加」；查看 300 DPI 页面 PNG 用宿主看图能力，看不到就如实报 `UNREADABLE` / `BLOCKED` |
| 模式 E 锁定返修合同 | 总控先将合同草案写到 `work/.scratch/coordinator/revision-contract-draft.json`，再运行 `paper-tools-cli.mjs revision-init --cwd "<project-cwd>" --source-paper-dir "<原论文目录>" --seal-contract-from work/.scratch/coordinator/revision-contract-draft.json` 原子封存至只读 TCB `work/09-revisions/revision-contract.json` |
| 写锁、Shell 守卫与盲读 | 写前钩子拦截文件工具与 Shell 重定向/破坏命令，强制五条硬不变量、控制面只读（`.claude/**`、`.codex/**`、`.gemini/**`、`.accept-paper-swarm/**`）与 `deai-checker` 物理盲读；外加每个波次的快照审计 |
| 交付门禁 | 支持子代理结束钩子的宿主自动核验（Claude Code / Codex），不支持的宿主由总控调用 `aps role-gate` |
| 无人值守批量跑 | 改用 `aps-swarm` 无头编排器（见 README） |

## 3. 总控规程

1. **开工**：读完总控 `SKILL.md` 和本规程，按 `SKILL.md` 识别模式（A–E）和需要拉起的最小角色集。
2. **登记运行**：`aps run start --cwd "<project-cwd>" --host <本宿主> --mode <模式>`，开启运行期只读保护（保护用户源码/数据/模板、返修基线、控制面目录与活跃运行标记）。全部结束后执行 `aps run stop --cwd "<project-cwd>"`。
3. **每个波次的快照审计（主防线）**：
   - 派出本波子代理之前：`aps snapshot --cwd "<project-cwd>" --backup-work`（自动保留最新 5 份并清理旧快照；也可用 `aps snapshot prune --cwd "<project-cwd>" --keep 5` 手动清理），记下输出的快照文件路径。
   - 本波子代理全部返回后：`aps ownership-audit --cwd "<project-cwd>" --before <快照> --roles <本波角色,逗号分隔> --strict --revert --revert-soft`。
   - HARD 违规（篡改用户源码/数据/模板/返修基线/控制面/符号链接或删除 `active-run.json`）与 SOFT 违规（越出本波角色可写清单）会被自动回滚或隔离至 `work/.quarantine/`，总控把违规原因发回对应角色返工。
   - 总控自己运行的 CLI（如 `init-workspace`、`revision-init --seal-contract-from`）放在快照**之前**执行。
4. **派单**：
   - 从 `references/brief-templates.md` 取对应模板，把 `<plugin-root>`、`<project-cwd>` 等占位符全部替换为真实绝对路径。
   - 首行保留 `[swarm:accept-paper-swarm] @<role>[-k]`（钩子据此缓存分片 `-k` 身份，使 `style-builder-k` 门禁与模式 E `paper-reviser-k` 单文件写锁在写前实时生效）。
   - 在【必读技能】之后加一行：`【宿主规程】先读取 "<plugin-root>/runtime/<本宿主>.md"`。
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
7. **HITL**：worker 发出 `[escalate] NEEDS_INPUT` 并写好 `hitl-*.json` 后，总控用宿主的提问工具一次问完（首选项标 `(Recommended)`），把答复写入 `work/blackboard/author-decisions.json`，再续派相关角色。作者没有回应时，按 `SKILL.md` 用受控橙色 `\authorcheck{TBD: ...}` 兜底。
8. **收尾**：按 `SKILL.md` 执行 `stage-deliverable` 和终检，向用户汇报 `[done] ...`，最后 `aps run stop --cwd "<project-cwd>"`。

## 4. Worker 规程（所有 `aps-<role>` 子代理）

1. 先读 brief【必读技能】里的 `SKILL.md`（可能已预加载）和本规程；你的名字就是 brief 首行的 `@<role>[-k]`。
2. 只写你的独占输出。临时文件与 300 DPI 页面渲染图放 `work/.scratch/<你的名字>/`。越权文件写与 Shell 重定向会被写前钩子直接拦截，并在波次审计中被回滚。
3. **不要再派子代理**。`pdf-reader` 的 `>10` 页 `visualOcrSubShards[]`、`style-builder` 的 `style-builder-1..3` 按章分片，均由你在回复中列出各分片 task 行请求 `@coordinator` 统一派发。
4. 需要其他角色协助时，按 `SKILL.md` 写工单 JSON，执行 `aps board post`，在最终回复写 `[ticket] @<role> ...` 或 `[query] @<role> ...` 后结束，由总控转派。
5. **交付**：最终回复必须包含：
   - 状态令牌行（例如 `LIT_STATUS: READY_FOR_CHECK`）；
   - 产物路径；
   - 下一位 `@角色`；
   - 必跑 CLI 的回执摘要。
   同一条消息也要 `aps board post` 一份。交卷前可自检：`aps role-gate --cwd "<project-cwd>" --role <role> --text "<你的最终回复>"`。
6. 被打回或续派时：先 `aps board read --for <你的名字>` 读待处理消息，再按意见修改并重新交付。
