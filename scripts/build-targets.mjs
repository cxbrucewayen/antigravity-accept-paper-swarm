#!/usr/bin/env node
/**
 * Builds per-host bundles of accept-paper-swarm from `plugin/` (the Antigravity bundle and single source of
 * truth) plus the `hosts/<host>/` overlays.
 *
 *   node scripts/build-targets.mjs [--host claude-code|codex|gemini-cli|all] [--out <dir>]
 *
 * Output (default `dist/`, git-ignored):
 *   dist/claude-code/                 local marketplace root (.claude-plugin/marketplace.json)
 *     accept-paper-swarm/             Claude Code plugin (.claude-plugin/plugin.json, skills/, agents/, commands/, hooks/)
 *   dist/codex/                       local marketplace root (.agents/plugins/marketplace.json)
 *     accept-paper-swarm/             Codex plugin (plugin.json, skills/, hooks/) + codex-agents/*.toml
 *   dist/gemini-cli/
 *     accept-paper-swarm/             Gemini CLI extension (gemini-extension.json, GEMINI.md, skills/, agents/, commands/, hooks/)
 *
 * `plugin/` remains untouched as the Antigravity single source of truth. During compilation into `dist/<host>/`,
 * `rewriteSkillForHost()` deterministically adapts copied `skills/**\/SKILL.md` and `references/*.md` (rewriting
 * scratch paths, host tool names, `Append: true`, `swarm_wait`/`read_board`, and Antigravity-only pane/monitor
 * directives), injects a short host preface pointing at `runtime/<host>.md`, and uses curated `ROLE_SUMMARIES`
 * so every host's agent metadata is crisp and unmangled.
 */
import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PAPER_SWARM_ROLES, parseSafeFlags } from '../plugin/hooks/lib-swarm-scope.mjs';
import { ROLE_CONTRACTS } from '../plugin/hooks/stop-gate.mjs';
import { HOST_PROFILES, agentNameForRole, normalizeHost } from '../plugin/hooks/core/host-profile.mjs';

export const REPO_ROOT = path.resolve(import.meta.dirname, '..');
export const PLUGIN_DIR = path.join(REPO_ROOT, 'plugin');
export const HOSTS_DIR = path.join(REPO_ROOT, 'hosts');
export const BUILDABLE_HOSTS = Object.freeze(['claude-code', 'codex', 'gemini-cli']);
export const SKILL_DESCRIPTION_MAX = 1024;
/** Scholarly metadata APIs that `paper-tools-cli lit-lookup` contacts (declared for host network transparency). */
export const SCHOLARLY_API_HOSTS = Object.freeze(['api.crossref.org', 'api.openalex.org', 'export.arxiv.org', 'api.unpaywall.org']);

export const CLAUDE_PRE_TOOL_MATCHER = 'Write|Edit|MultiEdit|NotebookEdit|Bash|PowerShell|Read|Grep|Glob|Agent|swarm|mcp__.*__swarm';
export const GEMINI_BEFORE_TOOL_MATCHER = 'write_file|replace|read_file|grep_search|glob|run_shell_command|swarm|mcp__.*__swarm';

/** Curated concise summaries (<= 80 chars) for all 18 specialist roles, replacing brittle regex slicing. */
export const ROLE_SUMMARIES = Object.freeze({
  'pdf-reader': '1:1 exemplar PDF-to-Markdown converter with LaTeX math and tables',
  'pdf-checker': '300 DPI <=10-page visual ground-truth auditor for parsed PDFs',
  'style-builder': 'Per-chapter 0-7 academic writing-standard and glossary builder',
  'style-checker': 'Independent style-lint and 7-dimension writing-standard auditor',
  'asset-organizer': 'Read-only code, formula, frozen-metric and figure asset organizer',
  'asset-checker': 'Independent code/CSV numeric verifier and HITL #1 aggregator',
  'lit-researcher': 'Real-literature verifier and sole references.bib maintainer',
  'lit-checker': 'Independent citation authenticity, retraction and bib-audit gate',
  'outline-planner': 'Paper outline, 6-surface alignment and chapter task-card planner',
  'draft-writer': 'Context-sliced LaTeX chapter drafter mounting chapter standards',
  'draft-checker': 'Cold-reader factual, numeric and 6-surface draft compliance auditor',
  'latex-typesetter': 'LaTeX Pass A/B, Mode E 3-PDF compiler and clean-room packager',
  'latex-checker': 'Compile-log, word-diff, 300 DPI visual and SHA-256 deliverable auditor',
  'sim-critic': 'Two-wave blind simulated top-venue reviewer for outline and Pass A',
  'critic-checker': 'Review triage gatekeeper and Mode E v1.1 revision-contract architect',
  'paper-reviser': 'Scoped LaTeX reviser and Mode E point-by-point response author',
  'revision-checker': 'Revision scope-lock, response-letter-lint and closure auditor',
  'deai-checker': 'Context-isolated blind prose and zero-patch-phrase style auditor',
});

/** Per-role execution budgets (Claude Code `maxTurns`; Gemini CLI `max_turns` & `timeout_mins`). */
export const ROLE_LIMITS = Object.freeze({
  'pdf-reader': Object.freeze({ maxTurns: 80, timeoutMins: 30 }),
  'pdf-checker': Object.freeze({ maxTurns: 50, timeoutMins: 20 }),
  'style-builder': Object.freeze({ maxTurns: 80, timeoutMins: 30 }),
  'style-checker': Object.freeze({ maxTurns: 45, timeoutMins: 15 }),
  'asset-organizer': Object.freeze({ maxTurns: 70, timeoutMins: 25 }),
  'asset-checker': Object.freeze({ maxTurns: 50, timeoutMins: 20 }),
  'lit-researcher': Object.freeze({ maxTurns: 90, timeoutMins: 30 }),
  'lit-checker': Object.freeze({ maxTurns: 60, timeoutMins: 25 }),
  'outline-planner': Object.freeze({ maxTurns: 60, timeoutMins: 25 }),
  'draft-writer': Object.freeze({ maxTurns: 80, timeoutMins: 30 }),
  'draft-checker': Object.freeze({ maxTurns: 50, timeoutMins: 20 }),
  'latex-typesetter': Object.freeze({ maxTurns: 90, timeoutMins: 30 }),
  'latex-checker': Object.freeze({ maxTurns: 50, timeoutMins: 20 }),
  'sim-critic': Object.freeze({ maxTurns: 50, timeoutMins: 20 }),
  'critic-checker': Object.freeze({ maxTurns: 70, timeoutMins: 25 }),
  'paper-reviser': Object.freeze({ maxTurns: 90, timeoutMins: 30 }),
  'revision-checker': Object.freeze({ maxTurns: 55, timeoutMins: 20 }),
  'deai-checker': Object.freeze({ maxTurns: 45, timeoutMins: 15 }),
});

const LIT_ROLES = new Set(['lit-researcher', 'lit-checker']);
const GEMINI_BASE_TOOLS = Object.freeze([
  'read_file',
  'write_file',
  'replace',
  'run_shell_command',
  'list_directory',
  'glob',
  'grep_search',
]);
const GEMINI_LIT_TOOLS = Object.freeze([...GEMINI_BASE_TOOLS, 'google_web_search', 'web_fetch']);

const COORDINATOR_DESCRIPTION =
  'Coordinator skill for the accept-paper-swarm clean-room academic swarm ({{VERSION}}). Use when the user names ' +
  'accept-paper-swarm or asks for one of its five academic modes: (A) full submission-ready LaTeX paper from exemplar ' +
  'PDFs or a writing-standards pack, code, experiment results and literature; (B) batch PDF-to-Markdown conversion with ' +
  '300 DPI page verification; (C) reusable per-chapter writing-standard pack distillation; (D) .bib authenticity, ' +
  'retraction and citation-context audit; (E) strictly scoped post-review or advisor LaTeX revision with a pure-blue ' +
  'marked PDF and point-by-point response letter. Runs in the main agent and dispatches the aps-<role> specialist subagents.';

// ---------------------------------------------------------------------------------------------
// Small fs / text helpers
// ---------------------------------------------------------------------------------------------

function readText(p) {
  return fs.readFileSync(p, 'utf8');
}

function readJson(p) {
  return JSON.parse(readText(p));
}

function writeText(dest, content) {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, content.endsWith('\n') ? content : `${content}\n`, 'utf8');
}

function writeJson(dest, data) {
  writeText(dest, JSON.stringify(data, null, 2));
}

function copyDir(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.name === '.DS_Store') continue;
    const s = path.join(src, e.name);
    const d = path.join(dest, e.name);
    if (e.isDirectory()) copyDir(s, d);
    else if (e.isFile()) fs.copyFileSync(s, d);
  }
}

/** Replaces `{{KEY}}` placeholders; throws on any placeholder left unresolved. */
export function render(template, vars) {
  const out = template.replace(/\{\{([A-Z_]+)\}\}/g, (m, key) => {
    if (!Object.hasOwn(vars, key)) throw new Error(`render: no value for placeholder ${m}`);
    return String(vars[key]);
  });
  return out;
}

function yamlFolded(key, text, width = 100) {
  const words = String(text).replace(/\s+/g, ' ').trim().split(' ');
  const lines = [];
  let cur = '';
  for (const w of words) {
    if (cur && `${cur} ${w}`.length > width) {
      lines.push(cur);
      cur = w;
    } else {
      cur = cur ? `${cur} ${w}` : w;
    }
  }
  if (cur) lines.push(cur);
  return `${key}: >-\n${lines.map((l) => `  ${l}`).join('\n')}`;
}

function tomlString(text) {
  return JSON.stringify(String(text));
}

/** Parses a SKILL.md into its frontmatter fields (name + folded description + optional extras) and body. */
export function parseSkill(text) {
  const m = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(text.replace(/\r\n/g, '\n'));
  if (!m) throw new Error('SKILL.md without frontmatter');
  const fm = m[1];
  const name = /^name:\s*(.+)$/m.exec(fm)?.[1]?.trim() || '';
  let description = '';
  const folded = /^description:\s*>-?\s*\n((?:[ \t]+.*(?:\n|$))+)/m.exec(fm);
  if (folded) description = folded[1].split('\n').map((s) => s.trim()).filter(Boolean).join(' ');
  else description = /^description:\s*(.+)$/m.exec(fm)?.[1]?.trim() || '';
  return { name, description, frontmatter: fm, body: m[2] };
}

function roleSummary(role) {
  if (!Object.hasOwn(ROLE_SUMMARIES, role)) {
    throw new Error(`build-targets: missing curated ROLE_SUMMARIES entry for "${role}"`);
  }
  return ROLE_SUMMARIES[role];
}

function roleLimits(role) {
  return ROLE_LIMITS[role] || { maxTurns: 60, timeoutMins: 20 };
}

// ---------------------------------------------------------------------------------------------
// Deterministic build-time host compilation (`plugin/` SSOT -> `dist/<host>/`)
// ---------------------------------------------------------------------------------------------

const CODEX_IMAGE_LINE_RE = /PNG|png|图片|原图|页图|架构图|结果图|目视|看图/;

function mapToolNamesForHost(text, host) {
  if (host === 'claude-code') {
    return text
      .replace(/\bwrite_file\s*\/\s*edit_file\b/g, 'Write/Edit')
      .replace(/\bread_file\b/g, 'Read')
      .replace(/\bwrite_file\b/g, 'Write')
      .replace(/\bedit_file\b/g, 'Edit')
      .replace(/\brun_command\b/g, 'Bash')
      .replace(/\bsearch_web\b/g, 'WebSearch')
      .replace(/\bask_question\b/g, 'AskUserQuestion');
  }
  if (host === 'codex') {
    return text
      .split('\n')
      .map((line) => {
        const readTool = CODEX_IMAGE_LINE_RE.test(line) ? 'view_image' : 'Bash';
        return line
          .replace(/`write_file`\s*\/\s*`edit_file`/g, '`apply_patch`')
          .replace(/\bwrite_file\s*\/\s*edit_file\b/g, 'apply_patch')
          .replace(/\bread_file\b/g, readTool)
          .replace(/\bwrite_file\b/g, 'apply_patch')
          .replace(/\bedit_file\b/g, 'apply_patch')
          .replace(/\brun_command\b/g, 'Bash')
          .replace(/\bsearch_web\b/g, 'web_search')
          .replace(/\bask_question\b/g, '向作者交互提问');
      })
      .join('\n');
  }
  if (host === 'gemini-cli') {
    return text
      .replace(/\bedit_file\b/g, 'replace')
      .replace(/\brun_command\b/g, 'run_shell_command')
      .replace(/\bsearch_web\b/g, 'google_web_search')
      .replace(/\bask_question\b/g, 'ask_user');
  }
  return text;
}

/**
 * Deterministically compiles an Antigravity `SKILL.md` body or `references/*.md` file for a target host
 * (`claude-code`, `codex`, `gemini-cli`). Supports both:
 *   `rewriteSkillForHost(content, { host, role, isCoordinator, isReference })`
 *   `rewriteSkillForHost(content, host, { role, isCoordinator, isReference })`
 */
export function rewriteSkillForHost(content, hostOrOpts, maybeMeta = {}) {
  const opts = typeof hostOrOpts === 'string'
    ? { host: hostOrOpts, ...(maybeMeta || {}) }
    : (hostOrOpts || {});
  const host = normalizeHost(opts.host) || String(opts.host || '');
  if (!host || host === 'antigravity') return String(content);

  const role = opts.role ? String(opts.role) : '';
  const version = opts.version ? String(opts.version).replace(/^v/i, '') : '1.8.0';
  const hostLabel = HOST_PROFILES[host]?.label || host;
  const scratchDir = role ? `work/.scratch/${role}` : 'work/.scratch/<your-role>';
  const editTool = host === 'claude-code' ? 'Edit' : host === 'codex' ? 'apply_patch' : 'replace';

  let out = String(content).replace(/\r\n/g, '\n');

  // 1. Strip Antigravity-only #19 monitor template section in brief-templates.md
  out = out.replace(/\n## 19\.\s*看板防卡死巡检员[^\n]*[\s\S]*?(?=\n## \d|$)/g, '\n');
  out = out.replace(/（18 个专职角色 \+ 五大模式\/预审变体 \+ `monitor` · v1\.\d+\.\d+）/g, `（18 个专职角色 + 五大模式/预审变体 · v${version}）`);

  // 2. Coordinator & shared playbooks: replace Antigravity /swarm framing, pane, plan.json, monitor, narrator, open_board
  out = out.replace(/你是 Antigravity 原生 `\/swarm` 会话的 \*\*总控（coordinator）\*\*/g, `你是 ${hostLabel} 原生插件模式下的 **总控（coordinator）**`);
  out = out.replace(/### 2\.1 三大模式与 `\/swarm` 角色精准映射/g, '### 2.1 三大模式与专职角色精准映射');
  out = out.replace(/\+ `monitor` 的自包含派单模板/g, '的自包含派单模板');
  out = out.replace(/、维护右侧 `plan\.json`/g, '、用宿主计划/待办工具维护进度');
  out = out.replace(/；阶段中途提前 `kill` 待命专职角色/g, '；阶段中途遗漏波次快照审计');
  out = out.replace(/（如 `\/goal`）/g, '（如 `aps-swarm` 无头编排）');

  out = out.replace(
    /^1\. `swarm\{action:"title"[^}]*\}`。$/gm,
    `1. 运行 \`node "<plugin-root>/hooks/aps-runtime-cli.mjs" run start --host ${host} --cwd "<project-cwd>" --mode A\` 开启运行期保护，并在本波次前拍摄 \`snapshot --backup-work\`。`
  );
  out = out.replace(
    /^3\. 读内置 `swarm_pane` 技能，写 `<appData>\/brain\/<conversation-id>\/\.system_generated\/swarm\/plan\.json`[^\n]*$/gm,
    '3. 用宿主计划/待办工具记录 4 个阶段进度（准备四件套、大纲预审与并行初稿、LaTeX 排版、ICLR 盲审与双关终修）。'
  );
  out = out.replace(
    /^4\. 若技能列表含 `swarm_monitor`，`add` 一个 `monitor`（brief-templates #19）；不默认拉 `narrator`。$/gm,
    `4. 遵循 \`runtime/${host}.md\` 的文件看板与门禁规程，在每波子代理返回后执行 \`aps-runtime-cli.mjs board read\` 与 \`ownership-audit --strict --revert --revert-soft\`。`
  );
  out = out.replace(
    /^5\. 回复用户一句话说明已启动分组与下一步，\*\*最后一行原样输出\*\*最近一次 `swarm` 工具返回的 `open_board` 字符串，结束回合等待唤醒，\*\*禁止轮询\*\*。$/gm,
    '5. 回复用户一句话说明已启动的阶段与角色分片，等待本波子代理全部返回后执行 `ownership-audit` 并汇总推进。'
  );
  out = out.replace(/休眠角色 0 Token，不必懒加载。/g, '按波次并行派出，待子代理返回后经 `ownership-audit` 验收再推进下一波。');
  out = out.replace(/调用 `swarm\{action:"title"[^}]*\}`[，；]?/g, '');
  out = out.replace(/`swarm\{action:"title"[^}]*\}`[，；]?/g, '');
  out = out.replace(/（\+\s*可选 `monitor`）|\+\s*可选 `monitor`/g, '');
  out = out.replace(/[，；]\s*写 `plan\.json`（[^）]*）并回显 `open_board`/g, '，用宿主计划/待办工具记录阶段进度');
  out = out.replace(/[，；]\s*写 `plan\.json` 并回显 `open_board`/g, '，用宿主计划/待办工具记录阶段进度');
  out = out.replace(/[，；]\s*回显 `open_board`/g, '');
  out = out.replace(
    /让 `monitor` 休眠，向用户呈报成品路径及双端橙色待办行号索引。待作者确认无需热更新后再统一 `kill` 收尾。/g,
    '并运行 `aps-runtime-cli.mjs run stop --cwd "<project-cwd>"`，向用户呈报成品路径及双端橙色待办行号索引。'
  );
  out = out.replace(/（`monitor` 除外）。`model` 留空；`workspace` 保持默认 `inherit`。/g, '。');
  out = out.replace(
    /分片角色用 `swarm\{action:"add", name:"<role>", tasks:\[\.\.\.\], brief:"<模板>"\}`，系统生成 `<role>-1\.\.k`/g,
    `分片角色按 \`runtime/${host}.md\` 为每个分片单独派出 \`aps-<role>\` 子代理（首行标注 \`[swarm:accept-paper-swarm] @<role>-k\` 与本分片 task 行）`
  );

  // 3. Rewrite worker self-spawning sub-shards (subagents on non-Antigravity hosts cannot nest-spawn)
  out = out.replace(
    /通过 `swarm\{action:"add"\}` 并行拉起短期视觉子助手（如 `ocr-sub-1\.\.m`[^）]*），由你统一校验交界断句、合拢进 `paper-XX\.md` 后立即 `swarm\{action:"kill"\}` 回收子助手！/g,
    `拆片处理；由于 ${hostLabel} 子代理不可自行嵌套派生子代理，请在回复中按 \`visualOcrSubShards[]\` 列出每个 \`<= 10\` 页分片的 task 行，请求 \`@coordinator\` 拆片派发并合拢！`
  );
  out = out.replace(
    /可按 `extractChunks\[\]` 派生短期分段助手写各自独立临时文件，汇总消解跨段断句与续表后立即 `kill` 助手。/g,
    '可按 `extractChunks[]` 请求 `@coordinator` 派发分段子代理写各自独立临时文件，汇总后再合拢交界断句与续表。'
  );
  out = out.replace(
    /（若视觉 OCR 页 >10 页，必须按 visualOcrSubShards\[\] 拆每片 <=10 页子助手防注意力发散并在合拢后 kill）/g,
    '（若视觉 OCR 页 >10 页，子代理不自派子代理，请按 visualOcrSubShards[] 列出每片 <=10 页 task 行请求 @coordinator 拆片派发）'
  );
  out = out.replace(
    /（>=5 篇(?:重型语料可拉起|范文时可拉起) style-builder-1\.\.3 (?:分片并行写章节并在汇总后|按章节簇并行提炼并在合拢后) kill）/g,
    '（>=5 篇语料时由 @coordinator 按章节簇派发 style-builder-1..3 分片并行提炼，子代理不自派子代理）'
  );
  out = out.replace(
    /若你本身以主控身份运行，可通过 `swarm\{action:"add"\}` 按无交集章节簇拉起 `style-builder-1\.\.3`/g,
    '当语料 >= 5 篇时，由 `@coordinator` 按无交集章节簇派发 `aps-style-builder` 分片（`@style-builder-1..3`）'
  );
  out = out.replace(
    /跑通 `style-lint` 后立即 `swarm\{action:"kill"\}` 回收自建分片助手，再统一交 `@style-checker`。/g,
    '跑通 `style-lint` 后再统一交 `@style-checker`。'
  );

  // 4. Scratch / Brain path rewrites (before tool mapping; also fix latex-checker project-dir contradiction)
  out = out.replace(
    /写入\*\*你自己的会话目录\*\* `<appData>\/brain\/<conversation-id>\/(?:scratch\/)?latex-pages\/`（严禁写进项目目录）/g,
    `写入**角色独立暂存目录** \`${scratchDir}/latex-pages/\`（严禁写进 \`deliverables/\` 或 \`build/\`）`
  );
  out = out.replace(
    /渲染至\*\*你自己的会话 scratch 目录\*\* `<appData>\/brain\/<conversation-id>\/(?:scratch\/)?latex-pages\/`（\*\*严禁写进项目工作区或 `deliverables\/`\*\*）/g,
    `渲染至**角色独立暂存目录** \`${scratchDir}/latex-pages/\`（**严禁写进 \`deliverables/\` 或 \`build/\`**）`
  );
  out = out.replace(/<appData>\/brain\/<conversation-id>\/scratch\//gi, `${scratchDir}/`);
  out = out.replace(/<appData>\/brain\/<conversation-id>\/latex-pages\//gi, `${scratchDir}/latex-pages/`);
  out = out.replace(/<appData>\/brain\/<conversation-id>\//gi, `${scratchDir}/`);
  out = out.replace(/<appData>\/brain\/<conv-id>\/scratch\//gi, `${scratchDir}/`);
  out = out.replace(/<appData>\/brain\/<conv-id>\//gi, `${scratchDir}/`);
  out = out.replace(/<appData>\/brain\/[^\s"'`），。]+/gi, `${scratchDir}/`);

  // 5. Remove/rewrite Antigravity-only `Append: true`
  out = out.replace(/并以 `write_file\(Append:\s*true\)` 无缝续接追加/gi, `并先写首段、再用 \`${editTool}\` 分段续接追加`);
  out = out.replace(/（长文分多次 `Append:\s*true` 步进写入防输出截断）/gi, `（长文先写首段，再分次用 \`${editTool}\` 步进追加防输出截断）`);
  out = out.replace(/`?Append:\s*true`?/gi, `分段使用 ${editTool} 追加`);

  // 6. Rewrite `swarm_wait` and `read_board` protocols to file-blackboard + turn-return semantics
  out = out.replace(
    /- 首轮交付后不要退出：按 Drain-Before-Park 先 read_board\(since=<last_seq>\) 排空待处理消息，再 swarm_wait\(since=<你实际读过的最大 seq>\) 待命。/g,
    '- 交付前先运行 `node "<plugin-root>/hooks/aps-runtime-cli.mjs" board read --cwd "<project-cwd>" --for <你的名字>` 排空待处理消息，再执行 `aps-runtime-cli.mjs board post` 发帖并在最终回复中输出状态令牌与产物路径后结束本次任务（需返工时由总控续派）。'
  );
  out = out.replace(
    /均\*\*常驻待命\*\*（`swarm_wait` 中消耗 0 Token，保留完整已读上下文）/g,
    `均通过 \`aps-runtime-cli.mjs board post\` 留痕并返回最终回复，需要跨组协作或返工时由总控按 \`runtime/${host}.md\` 续派`
  );
  out = out.replace(
    /1\. \*\*Drain-Before-Park\*\*：所有角色（尤其是扇入检查员与分片检查员）每次调用 `swarm_wait` 前，必须先 `read_board\(since: <last_read_seq>\)` 排空新消息，全部处理完后再 `swarm_wait\(since: <actual_max_read_seq>\)`。/g,
    '1. **交卷前排空看板**：所有角色（尤其是扇入检查员与分片检查员）在交付结束前，必须先执行 `node "<plugin-root>/hooks/aps-runtime-cli.mjs" board read --cwd "<project-cwd>" --for <你的名字> --since <last_read_seq>` 排空新消息，全部处理完后再执行 `aps-runtime-cli.mjs board post` 并返回最终回复。'
  );
  out = out.replace(
    /首轮 `PASS` 后不提前 `kill` 专职角色（`swarm_wait` = 0 Token）；/g,
    `首轮 \`PASS\` 后子代理正常交付返回，需要返工或处理工单时由总控按 \`runtime/${host}.md\` 续派；`
  );
  out = out.replace(
    /每次(?:调用)?\s*`?swarm_wait`?\s*(?:休眠)?前[，,]?\s*(?:必须|必)?先(?:按 Drain-Before-Park\s*)?(?:执行|调用)?\s*`?read_board(?:\([^)]*\))?`?\s*排空[^。；\n]*?(?:[，；]\s*[^。；\n]*?再(?:调用)?\s*`?swarm_wait(?:\([^)]*\))?`?[^。；\n]*)?/g,
    '交付结束前必须先执行 `aps-runtime-cli.mjs board read --for <你的名字>` 排空未读消息，再执行 `aps-runtime-cli.mjs board post` 并返回最终回复'
  );
  out = out.replace(
    /每次(?:挂起|休眠)前先(?:按 Drain-Before-Park 调用)?\s*`?read_board(?:\([^)]*\))?`?\s*排空[^，。\n]*[，,]\s*再(?:调用)?\s*`?swarm_wait(?:\([^)]*\))?`?(?:\s*待命)?/g,
    '交付结束前先通过 `aps-runtime-cli.mjs board read --for <你的名字>` 排空消息，再执行 `aps-runtime-cli.mjs board post` 并返回最终回复'
  );
  out = out.replace(
    /按 Drain-Before-Park 先\s*`?read_board(?:\([^)]*\))?`?\s*排空[^，。\n]*[，,]\s*再\s*`?swarm_wait(?:\([^)]*\))?`?(?:\s*待命)?/g,
    '交付前先通过 `aps-runtime-cli.mjs board read --for <你的名字>` 排空消息，再执行 `aps-runtime-cli.mjs board post` 并返回最终回复'
  );
  out = out.replace(
    /交付前先\s*`?read_board`?\s*排空[，,]\s*再\s*`?swarm_wait`?/g,
    '交付前先通过 `aps-runtime-cli.mjs board read --for <你的名字>` 排空消息，再执行 `aps-runtime-cli.mjs board post` 并返回最终回复'
  );
  out = out.replace(
    /同回合(?:调用)?\s*`?swarm_wait`?(?:\s*\*\*0-Token[^。！\n]*|\s*转入常驻待命|\s*热待命[^。！\n]*)?/g,
    '通过 `aps-runtime-cli.mjs board post` 留痕并返回最终回复（由总控按状态令牌推进或续派）'
  );
  out = out.replace(/原地\s*`?swarm_wait`?(?:\s*0-Token)?\s*(?:热)?待命/g, '通过 `aps-runtime-cli.mjs board post` 交付返回（待后续阶段由总控续派）');
  out = out.replace(/进入\s*`?swarm_wait`?(?:\s*0-Token)?\s*待命/g, '通过 `aps-runtime-cli.mjs board post` 交付返回（待总控按需续派）');
  out = out.replace(/(?:并发起|并)\s*`?swarm_wait`?/g, '并通过 `aps-runtime-cli.mjs board post` 交付返回');
  out = out.replace(/后\s*`?swarm_wait`?\s*待命/g, '后通过 `aps-runtime-cli.mjs board post` 交付返回');

  // Fallback sweeps to guarantee zero residual Antigravity primitives
  out = out.replace(/`swarm_wait(?:\([^)]*\))?`/g, '通过 `aps-runtime-cli.mjs board post` 交付返回');
  out = out.replace(/\bswarm_wait(?:\([^)]*\))?/g, '通过 aps-runtime-cli.mjs board post 交付返回');
  out = out.replace(/`read_board(?:\([^)]*\))?`/g, '`aps-runtime-cli.mjs board read`');
  out = out.replace(/\bread_board(?:\([^)]*\))?/g, 'aps-runtime-cli.mjs board read');
  out = out.replace(/`swarm\{\s*action:\s*["']model["'][^}]*\}`/g, '宿主模型切换工具');
  out = out.replace(/\bswarm\{\s*action:\s*["']model["'][^}]*\}/g, '宿主模型切换工具');
  out = out.replace(/`swarm\{[^}]+\}`/g, `按 \`runtime/${host}.md\` 派出子代理`);
  out = out.replace(/\bswarm\{[^}]+\}/g, `按 runtime/${host}.md 派出子代理`);
  out = out.replace(/\.system_generated\/swarm\/plan\.json/g, '宿主计划工具');
  out = out.replace(/(?<![A-Za-z0-9_-])`plan\.json`/g, '宿主计划工具');
  out = out.replace(/\b(?:open_board|swarm_pane|swarm_monitor)\b/g, '');

  // 7. Map Antigravity tool names to target host tools
  out = mapToolNamesForHost(out, host);

  return out;
}

// ---------------------------------------------------------------------------------------------
// Source metadata
// ---------------------------------------------------------------------------------------------

function isSafeGitRemoteUrlForMeta(rawUrl) {
  if (typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048 || trimmed.startsWith('-')) return false;
  if (/[\x00-\x1f\x7f]/.test(trimmed)) return false;
  if (/^[a-z][a-z0-9+.-]*::/i.test(trimmed)) return false;

  if (/^[A-Za-z0-9._-]+@[A-Za-z0-9.-]+:[A-Za-z0-9._/~-]+$/.test(trimmed)) {
    return !/\s/.test(trimmed);
  }
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed)) {
    if (/\s/.test(trimmed)) return false;
    let parsed;
    try {
      parsed = new URL(trimmed);
      const decoded = decodeURIComponent(`${parsed.username}${parsed.password}${parsed.hostname}${parsed.pathname}`);
      if (/[\x00-\x1f\x7f]/.test(decoded)) return false;
    } catch {
      return false;
    }
    if (parsed.protocol === 'https:') {
      if (parsed.username || parsed.password) return false;
      return Boolean(parsed.hostname) && parsed.pathname.length > 1;
    }
    if (parsed.protocol === 'ssh:') {
      if (parsed.password) return false;
      if (parsed.username && !/^[A-Za-z0-9._-]+$/.test(parsed.username)) return false;
      return Boolean(parsed.hostname) && parsed.pathname.length > 1;
    }
    if (parsed.protocol === 'file:') {
      if (parsed.hostname && parsed.hostname.toLowerCase() !== 'localhost') return false;
      try {
        const localPath = fileURLToPath(parsed);
        const st = fs.lstatSync(localPath);
        return !st.isSymbolicLink() && st.isDirectory();
      } catch {
        return false;
      }
    }
    return false;
  }
  if (/^\\\\/.test(trimmed) || /^\/\//.test(trimmed)) return false;
  try {
    const st = fs.lstatSync(path.resolve(trimmed));
    return !st.isSymbolicLink() && st.isDirectory();
  } catch {
    return false;
  }
}

/** Resolves short git commit SHA for `repoRoot`, returning `'unknown'` when unavailable. */
export function resolveRepoGitCommit(repoRoot = REPO_ROOT) {
  try {
    const r = spawnSync('git', ['-C', path.resolve(repoRoot), 'rev-parse', '--short', 'HEAD'], {
      encoding: 'utf8',
      timeout: 3000,
      windowsHide: true,
    });
    const sha = !r.error && r.status === 0 ? String(r.stdout || '').trim() : '';
    return /^[0-9a-f]{4,40}$/i.test(sha) ? sha.toLowerCase() : 'unknown';
  } catch {
    return 'unknown';
  }
}

/** Resolves full 40-char lowercase hex git commit SHA for `repoRoot`, returning `''` when unavailable. */
export function resolveRepoGitCommitSha(repoRoot = REPO_ROOT) {
  try {
    const r = spawnSync('git', ['-C', path.resolve(repoRoot), 'rev-parse', 'HEAD'], {
      encoding: 'utf8',
      timeout: 3000,
      windowsHide: true,
    });
    const sha = !r.error && r.status === 0 ? String(r.stdout || '').trim().toLowerCase() : '';
    return /^[0-9a-f]{40}$/.test(sha) ? sha : '';
  } catch {
    return '';
  }
}

/** Resolves safe `remote.origin.url` for `repoRoot`, falling back to `fallbackUrl` / `package.json` `repository.url`. */
export function resolveRepoRemoteUrl(repoRoot = REPO_ROOT, fallbackUrl = '') {
  let effectiveFallback = typeof fallbackUrl === 'string' ? fallbackUrl.trim() : '';
  if (!effectiveFallback) {
    try {
      const pkg = readJson(path.join(path.resolve(repoRoot), 'package.json'));
      effectiveFallback = typeof pkg?.repository === 'string' ? pkg.repository.trim() : String(pkg?.repository?.url || '').trim();
    } catch {
      effectiveFallback = '';
    }
  }
  try {
    const r = spawnSync('git', ['-C', path.resolve(repoRoot), 'config', '--get', 'remote.origin.url'], {
      encoding: 'utf8',
      timeout: 3000,
      windowsHide: true,
    });
    const candidate = !r.error && r.status === 0 ? String(r.stdout || '').trim() : '';
    if (isSafeGitRemoteUrlForMeta(candidate)) return candidate;
  } catch {
    /* ignore and fall back */
  }
  return isSafeGitRemoteUrlForMeta(effectiveFallback) ? effectiveFallback : '';
}

export function sourceMeta() {
  const pkg = readJson(path.join(REPO_ROOT, 'package.json'));
  const manifest = readJson(path.join(PLUGIN_DIR, 'plugin.json'));
  const pkgRepoUrl = typeof pkg.repository === 'string' ? pkg.repository : pkg.repository?.url || '';
  const manifestRepoUrl = typeof manifest.repository === 'string' ? manifest.repository : manifest.repository?.url || '';
  const gitCommitSha = resolveRepoGitCommitSha(REPO_ROOT);
  const shortCommit = resolveRepoGitCommit(REPO_ROOT);
  const gitCommit = shortCommit !== 'unknown' ? shortCommit : gitCommitSha ? gitCommitSha.slice(0, 7) : 'unknown';
  return {
    slug: manifest.name,
    displayName: manifest.displayName || manifest.name,
    version: pkg.version,
    gitCommit,
    gitCommitSha,
    remoteUrl: resolveRepoRemoteUrl(REPO_ROOT, pkgRepoUrl || manifestRepoUrl),
    sourceRepoDir: REPO_ROOT,
    author: manifest.author || {},
    homepage: manifest.homepage || pkg.homepage || '',
    repository: manifestRepoUrl,
    license: pkg.license || 'MIT',
    keywords: ['academic-writing', 'latex', 'bibtex', 'multi-agent', 'swarm', 'paper-revision'],
    description:
      'Clean-room academic paper swarm: 1 coordinator + 18 specialist subagents and 17 deterministic CLI tools for ' +
      'LaTeX paper writing, PDF-to-Markdown conversion, writing-standard distillation, BibTeX verification and strictly ' +
      'scoped post-review revision with response letters (Modes A-E), under zero-trust file ownership.',
  };
}

// ---------------------------------------------------------------------------------------------
// Common bundle content
// ---------------------------------------------------------------------------------------------

function hostVars(host, meta) {
  return {
    HOST: host,
    HOST_LABEL: HOST_PROFILES[host].label,
    SLUG: meta.slug,
    VERSION: `v${meta.version}`,
  };
}

function skillDescriptionFor(host, skillName, meta) {
  if (skillName === meta.slug) return render(COORDINATOR_DESCRIPTION, hostVars(host, meta));
  const role = skillName.slice(`${meta.slug}-`.length);
  return `Internal accept-paper-swarm ${role} spec (${roleSummary(role)}). Loaded by ${agentNameForRole(role)}; do not invoke directly.`;
}

function rewriteReferencesInDir(dir, ctx) {
  if (!fs.existsSync(dir)) return;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) rewriteReferencesInDir(p, ctx);
    else if (e.isFile() && /\.md$/i.test(e.name)) {
      writeText(p, rewriteSkillForHost(readText(p), { ...ctx, isReference: true }));
    }
  }
}

function buildSkills(host, bundleRoot, meta) {
  const preface = render(readText(path.join(HOSTS_DIR, '_shared', 'skill-preface.md')), hostVars(host, meta)).trim();
  const srcSkills = path.join(PLUGIN_DIR, 'skills');
  const names = fs.readdirSync(srcSkills, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort();
  for (const name of names) {
    const isCoordinator = name === meta.slug;
    const role = isCoordinator ? '' : name.slice(`${meta.slug}-`.length);
    const destDir = path.join(bundleRoot, 'skills', name);
    copyDir(path.join(srcSkills, name), destDir);
    rewriteReferencesInDir(path.join(destDir, 'references'), { host, role, isCoordinator, version: meta.version });
    const parsed = parseSkill(readText(path.join(srcSkills, name, 'SKILL.md')));
    if (parsed.name !== name) throw new Error(`skill ${name}: frontmatter name "${parsed.name}" does not match its folder`);
    const description = skillDescriptionFor(host, name, meta);
    if (description.length > SKILL_DESCRIPTION_MAX) throw new Error(`skill ${name}: ${host} description is ${description.length} chars`);
    const body = rewriteSkillForHost(parsed.body.replace(/^\n+/, ''), { host, role, isCoordinator, isReference: false, version: meta.version });
    const firstHeading = body.search(/^# /m);
    const injected = firstHeading >= 0
      ? `${body.slice(0, body.indexOf('\n', firstHeading) + 1)}\n${preface}\n${body.slice(body.indexOf('\n', firstHeading) + 1)}`
      : `${preface}\n\n${body}`;
    // Claude Code: hide the 18 internal role skills from the "/" slash menu (do NOT add disable-model-invocation: true)
    const extraFm = host === 'claude-code' && !isCoordinator ? '\nuser-invocable: false' : '';
    writeText(path.join(destDir, 'SKILL.md'), `---\nname: ${name}${extraFm}\n${yamlFolded('description', description)}\n---\n\n${injected}`);
  }
  return names;
}

function buildCommon(host, bundleRoot, meta) {
  fs.rmSync(bundleRoot, { recursive: true, force: true });
  fs.mkdirSync(bundleRoot, { recursive: true });
  copyDir(path.join(PLUGIN_DIR, 'hooks'), path.join(bundleRoot, 'hooks'));
  copyDir(path.join(PLUGIN_DIR, 'assets'), path.join(bundleRoot, 'assets'));
  const skills = buildSkills(host, bundleRoot, meta);
  const runtime = `${readText(path.join(HOSTS_DIR, host, 'runtime.md')).trimEnd()}\n\n---\n\n${readText(path.join(HOSTS_DIR, '_shared', 'runtime-common.md')).trim()}`;
  writeText(path.join(bundleRoot, 'runtime', `${host}.md`), render(runtime, hostVars(host, meta)));
  const license = path.join(REPO_ROOT, 'LICENSE');
  if (fs.existsSync(license)) fs.copyFileSync(license, path.join(bundleRoot, 'LICENSE'));
  writeJson(path.join(bundleRoot, 'aps-bundle.json'), {
    slug: meta.slug,
    host,
    version: meta.version,
    gitCommit: meta.gitCommit || 'unknown',
    gitCommitSha: meta.gitCommitSha || '',
    source: 'plugin/ + hosts/' + host + '/ (generated by scripts/build-targets.mjs; do not edit)',
    roles: [...PAPER_SWARM_ROLES],
  });
  return { skills };
}

function claudeDisallowedToolsFor(role) {
  return LIT_ROLES.has(role)
    ? 'Agent, AskUserQuestion, NotebookEdit'
    : 'Agent, AskUserQuestion, NotebookEdit, WebSearch, WebFetch';
}

function geminiToolsYamlFor(role) {
  const list = LIT_ROLES.has(role) ? GEMINI_LIT_TOOLS : GEMINI_BASE_TOOLS;
  return list.map((t) => `  - ${t}`).join('\n');
}

function roleVars(host, meta, role) {
  const limits = roleLimits(role);
  return {
    ...hostVars(host, meta),
    ROLE: role,
    AGENT_NAME: agentNameForRole(role),
    ROLE_SKILL: `${meta.slug}-${role}`,
    ROLE_SUMMARY: roleSummary(role),
    STATUS_HINT: ROLE_CONTRACTS[role].hint.replace(/"/g, '`'),
    AGENT_DESCRIPTION: `accept-paper-swarm ${role} (${roleSummary(role)}). Dispatched by the coordinator with a [swarm:accept-paper-swarm] brief.`,
    DISALLOWED_TOOLS: claudeDisallowedToolsFor(role),
    MAX_TURNS: String(limits.maxTurns),
    TIMEOUT_MINS: String(limits.timeoutMins),
    GEMINI_TOOLS_YAML: geminiToolsYamlFor(role),
  };
}

// ---------------------------------------------------------------------------------------------
// Claude Code
// ---------------------------------------------------------------------------------------------

function claudeHookCommand(event) {
  return {
    type: 'command',
    command: 'node',
    args: ['${CLAUDE_PLUGIN_ROOT}/hooks/hook-entry.mjs', '--host', 'claude-code', '--event', event],
    timeout: 15,
  };
}

function buildClaudeCode(outRoot, meta) {
  const host = 'claude-code';
  const bundleRoot = path.join(outRoot, meta.slug);
  const { skills } = buildCommon(host, bundleRoot, meta);
  writeJson(path.join(bundleRoot, '.claude-plugin', 'plugin.json'), {
    name: meta.slug,
    displayName: meta.displayName,
    version: meta.version,
    description: meta.description,
    author: meta.author,
    homepage: meta.homepage,
    repository: meta.repository,
    license: meta.license,
    keywords: meta.keywords,
    network: { hosts: [...SCHOLARLY_API_HOSTS] },
  });
  const agentTmpl = readText(path.join(HOSTS_DIR, host, 'agent.md.tmpl'));
  for (const role of PAPER_SWARM_ROLES) {
    const vars = roleVars(host, meta, role);
    const rendered = render(agentTmpl, { ...vars, AGENT_DESCRIPTION: JSON.stringify(vars.AGENT_DESCRIPTION) });
    writeText(path.join(bundleRoot, 'agents', `${vars.AGENT_NAME}.md`), rendered);
  }
  writeText(path.join(bundleRoot, 'commands', 'start.md'), render(readText(path.join(HOSTS_DIR, host, 'command-start.md')), hostVars(host, meta)));
  writeJson(path.join(bundleRoot, 'hooks', 'hooks.json'), {
    description:
      'accept-paper-swarm zero-trust guards for Claude Code: file/shell/read ownership locks, shard identity tracking, pre-prompt update checks, and SubagentStop/Stop/Agent Teams delivery gates',
    hooks: {
      PreToolUse: [{ matcher: CLAUDE_PRE_TOOL_MATCHER, hooks: [claudeHookCommand('pre-tool')] }],
      UserPromptSubmit: [
        {
          hooks: [
            {
              type: 'command',
              command: 'node',
              args: ['${CLAUDE_PLUGIN_ROOT}/hooks/pre-prompt-update.mjs', '--host', 'claude-code'],
              timeout: 5,
            },
          ],
        },
      ],
      SubagentStart: [{ hooks: [claudeHookCommand('subagent-start')] }],
      SubagentStop: [{ hooks: [claudeHookCommand('subagent-stop')] }],
      Stop: [{ hooks: [claudeHookCommand('stop')] }],
      TeammateIdle: [{ hooks: [claudeHookCommand('teammate-idle')] }],
      TaskCompleted: [{ hooks: [claudeHookCommand('task-completed')] }],
    },
  });
  writeJson(path.join(outRoot, '.claude-plugin', 'marketplace.json'), {
    name: `${meta.slug}-local`,
    description: meta.description,
    owner: { name: meta.author?.name || meta.slug },
    plugins: [{ name: meta.slug, source: `./${meta.slug}`, description: meta.description, version: meta.version }],
  });
  return { host, bundleRoot, skills: skills.length, agents: PAPER_SWARM_ROLES.length };
}

// ---------------------------------------------------------------------------------------------
// OpenAI Codex CLI
// ---------------------------------------------------------------------------------------------

/**
 * Codex note: Codex CLI does not load hooks bundled inside a plugin installed with `codex plugin add`; the guards are
 * installed per paper workspace instead (`aps-runtime-cli workspace-hooks install`, run by `install.mjs --host codex
 * --workspace <ws>`). The plugin therefore ships skills + role agents only.
 */
function buildCodex(outRoot, meta) {
  const host = 'codex';
  const bundleRoot = path.join(outRoot, meta.slug);
  const { skills } = buildCommon(host, bundleRoot, meta);
  writeJson(path.join(bundleRoot, 'plugin.json'), {
    $schema: 'https://agent-plugins.org/schemas/1.0.0/plugin.schema.json',
    name: meta.slug,
    version: meta.version,
    description: meta.description,
    author: meta.author,
    homepage: meta.homepage,
    repository: meta.repository,
    license: meta.license,
    keywords: meta.keywords,
    extensions: {
      'com.openai': {
        interface: {
          displayName: meta.displayName,
          shortDescription: 'Clean-room academic paper swarm (Modes A-E)',
          longDescription: meta.description,
          developerName: meta.author?.name || meta.slug,
          category: 'Productivity',
          capabilities: ['Read', 'Write'],
          websiteURL: meta.homepage,
          defaultPrompt: [
            'Use accept-paper-swarm Mode D to audit refs/references.bib against paper/main.tex.',
            'Use accept-paper-swarm Mode E to revise inputs/my-paper/ according to inputs/review-comments.md.',
          ],
        },
      },
    },
  });
  // Coordinator skill: expose clean UI metadata & allow implicit invocation; role skills disable implicit invocation
  for (const name of skills) {
    if (name === meta.slug) {
      writeText(
        path.join(bundleRoot, 'skills', name, 'agents', 'openai.yaml'),
        [
          'interface:',
          `  display_name: ${JSON.stringify(meta.displayName)}`,
          '  short_description: "Clean-room academic paper swarm (Modes A-E)"',
          '  default_prompt: "Use accept-paper-swarm Mode A-E to assist with my academic manuscript."',
          'policy:',
          '  allow_implicit_invocation: true',
          '',
        ].join('\n')
      );
      continue;
    }
    writeText(path.join(bundleRoot, 'skills', name, 'agents', 'openai.yaml'), 'policy:\n  allow_implicit_invocation: false\n');
  }
  const agentTmpl = readText(path.join(HOSTS_DIR, host, 'agent.toml.tmpl'));
  for (const role of PAPER_SWARM_ROLES) {
    const vars = roleVars(host, meta, role);
    writeText(
      path.join(bundleRoot, 'codex-agents', `${vars.AGENT_NAME}.toml`),
      render(agentTmpl, { ...vars, AGENT_NAME_TOML: tomlString(vars.AGENT_NAME), AGENT_DESCRIPTION_TOML: tomlString(vars.AGENT_DESCRIPTION) })
    );
  }
  const marketplace = {
    name: `${meta.slug}-local`,
    interface: { displayName: `${meta.displayName} (local)` },
    plugins: [
      {
        name: meta.slug,
        source: { source: 'local', path: `./${meta.slug}` },
        policy: { installation: 'AVAILABLE', authentication: 'ON_INSTALL' },
        category: 'Productivity',
      },
    ],
  };
  writeJson(path.join(outRoot, '.agents', 'plugins', 'marketplace.json'), marketplace);
  return { host, bundleRoot, skills: skills.length, agents: PAPER_SWARM_ROLES.length };
}

// ---------------------------------------------------------------------------------------------
// Gemini CLI
// ---------------------------------------------------------------------------------------------

function geminiHookCommand(event, name) {
  return {
    name,
    type: 'command',
    command: `node "\${extensionPath}\${/}hooks\${/}hook-entry.mjs" --host gemini-cli --event ${event}`,
    timeout: 15000,
  };
}

function buildGeminiCli(outRoot, meta) {
  const host = 'gemini-cli';
  const bundleRoot = path.join(outRoot, meta.slug);
  const { skills } = buildCommon(host, bundleRoot, meta);
  writeJson(path.join(bundleRoot, 'gemini-extension.json'), {
    name: meta.slug,
    version: meta.version,
    description: meta.description,
    contextFileName: 'GEMINI.md',
  });
  writeText(path.join(bundleRoot, 'GEMINI.md'), render(readText(path.join(HOSTS_DIR, host, 'GEMINI.md.tmpl')), hostVars(host, meta)));
  const agentTmpl = readText(path.join(HOSTS_DIR, host, 'agent.md.tmpl'));
  for (const role of PAPER_SWARM_ROLES) {
    const vars = roleVars(host, meta, role);
    writeText(path.join(bundleRoot, 'agents', `${vars.AGENT_NAME}.md`), render(agentTmpl, { ...vars, AGENT_DESCRIPTION: JSON.stringify(vars.AGENT_DESCRIPTION) }));
  }
  writeText(path.join(bundleRoot, 'commands', `${meta.slug}.toml`), render(readText(path.join(HOSTS_DIR, host, 'command-start.toml')), hostVars(host, meta)));
  writeJson(path.join(bundleRoot, 'hooks', 'hooks.json'), {
    hooks: {
      BeforeAgent: [
        {
          hooks: [
            {
              name: 'aps-pre-prompt-update',
              type: 'command',
              command: 'node "${extensionPath}${/}hooks${/}pre-prompt-update.mjs" --host gemini-cli',
              timeout: 5000,
            },
          ],
        },
      ],
      BeforeTool: [{ matcher: GEMINI_BEFORE_TOOL_MATCHER, hooks: [geminiHookCommand('pre-tool', 'aps-ownership-guard')] }],
      AfterAgent: [{ hooks: [geminiHookCommand('stop', 'aps-delivery-gate')] }],
    },
  });
  return { host, bundleRoot, skills: skills.length, agents: PAPER_SWARM_ROLES.length };
}

// ---------------------------------------------------------------------------------------------
// Entry
// ---------------------------------------------------------------------------------------------

const BUILDERS = Object.freeze({ 'claude-code': buildClaudeCode, codex: buildCodex, 'gemini-cli': buildGeminiCli });

export function buildTargets({ hosts = BUILDABLE_HOSTS, out = path.join(REPO_ROOT, 'dist') } = {}) {
  const meta = sourceMeta();
  const results = [];
  for (const h of hosts) {
    const host = normalizeHost(h);
    if (!host || !Object.hasOwn(BUILDERS, host)) throw new Error(`build-targets: unsupported host "${h}" (expected ${BUILDABLE_HOSTS.join(', ')})`);
    const outRoot = path.join(path.resolve(out), host);
    fs.rmSync(outRoot, { recursive: true, force: true });
    results.push(BUILDERS[host](outRoot, meta));
  }
  return results;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename);
if (isMain) {
  const flags = parseSafeFlags(process.argv.slice(2));
  const hostFlag = String(flags.host || 'all');
  const hosts = hostFlag === 'all' ? BUILDABLE_HOSTS : hostFlag.split(',').map((s) => s.trim()).filter(Boolean);
  try {
    const results = buildTargets({ hosts, out: flags.out ? String(flags.out) : undefined });
    for (const r of results) console.log(`built ${r.host}: ${r.bundleRoot} (skills=${r.skills}, agents=${r.agents})`);
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  }
}
