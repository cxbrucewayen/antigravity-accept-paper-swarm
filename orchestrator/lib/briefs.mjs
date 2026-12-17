/**
 * aps-swarm brief builder: extracts the coordinator's dispatch templates and `## 【通用纪律】` from the plugin's
 * `references/brief-templates.md` at runtime (single source of truth) and fills them for headless workers.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';

export function briefTemplatesPath(pluginRoot) {
  return path.join(pluginRoot, 'skills', 'accept-paper-swarm', 'references', 'brief-templates.md');
}

/** Extracts the `## 【通用纪律】` ```text block from `references/brief-templates.md`. */
export function extractCommonDiscipline(pluginRoot) {
  const md = fs.readFileSync(briefTemplatesPath(pluginRoot), 'utf8').replace(/\r\n/g, '\n');
  const m = /^##\s+【通用纪律】/m.exec(md);
  if (!m) return '';
  const rest = md.slice(m.index);
  const block = /```text\n([\s\S]*?)\n```/.exec(rest);
  return block ? block[1] : '';
}

/**
 * Returns the ```text fenced block following the `## <id>.` heading (e.g. "7B", "8B").
 * Pass `{ includeCommon: true }` to append `## 【通用纪律】` automatically.
 */
export function extractBriefTemplate(pluginRoot, id, { includeCommon = false } = {}) {
  const md = fs.readFileSync(briefTemplatesPath(pluginRoot), 'utf8').replace(/\r\n/g, '\n');
  const heading = new RegExp(`^##\\s+${id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\.\\s`, 'm');
  const m = heading.exec(md);
  if (!m) throw new Error(`brief template ${id} not found in ${briefTemplatesPath(pluginRoot)}`);
  const rest = md.slice(m.index);
  const block = /```text\n([\s\S]*?)\n```/.exec(rest);
  if (!block) throw new Error(`brief template ${id} has no \`\`\`text block`);
  if (!includeCommon) return block[1];
  const common = extractCommonDiscipline(pluginRoot);
  return common ? `${block[1]}\n\n${common}` : block[1];
}

/** Replaces the generic placeholders; leaves unknown `<...>` tokens untouched. */
export function fillBrief(template, vars) {
  let out = template;
  for (const [key, value] of Object.entries(vars)) {
    out = out.split(`<${key}>`).join(String(value));
  }
  return out;
}

/** Aligns `--upgrade-preprints <auto|suggest>` inside a brief (e.g. #7B) with the orchestrator's mode. */
export function alignUpgradePreprints(text, mode = 'auto') {
  const normalized = mode === 'suggest' ? 'suggest' : 'auto';
  return String(text || '').replace(/(--upgrade-preprints\s+)(?:auto|suggest)\b/gi, `$1${normalized}`);
}

export function headlessProtocol({ name, pluginRoot, cwd, hostLabel }) {
  const runtime = path.join(pluginRoot, 'hooks', 'aps-runtime-cli.mjs');
  return [
    `【无头 worker 规程】你由 aps-swarm 编排器在 ${hostLabel} 中以无头方式运行，只扮演 \`@${name}\` 这一个角色：你不是总控（coordinator），不要派出子代理或调用其他代理，也不要等待他人回复。`,
    `- SKILL.md 里的 Antigravity 原语在这里不可用：\`swarm_wait\` / \`read_board\` 待命 → 交付后直接结束；\`ask_question\` → 不提问，需要作者决策的事项写入 assumption-ledger 并按 SKILL.md 用受控橙色 \`\\authorcheck{TBD: ...}\` 兜底，或采用推荐项；\`<appData>/brain/.../scratch\` → \`work/.scratch/${name}/\`。`,
    `- 看板：需要留言时运行 \`node "${runtime}" board post --cwd "${cwd}" --from ${name} --text "<消息>"\`；编排器会把你的最终回复转给下一位角色。`,
    '- 只写你的独占输出。编排器在你结束后会做快照越权审计：越权写入会被回滚并记录。',
    `- 交付：最终回复必须包含状态令牌行（见 SKILL.md）、产物路径、下一位 \`@角色\`。交卷前可自检：\`node "${runtime}" role-gate --cwd "${cwd}" --role ${name} --text "<你的最终回复>"\`。`,
  ].join('\n');
}

export function reworkPrompt({ reason, reportPath }) {
  const parts = ['【返工】编排器核验你上一轮的交付未通过，请在原有上下文中修正后重新交付（最终回复仍须含状态令牌行）。'];
  if (reason) parts.push(`未通过原因：\n${reason}`);
  if (reportPath) parts.push(`请先阅读审核报告：${reportPath}`);
  return parts.join('\n\n');
}
