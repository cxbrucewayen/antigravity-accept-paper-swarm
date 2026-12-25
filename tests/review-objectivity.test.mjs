/**
 * Reviewer objectivity contract: the reviewer prompts must stay neutral, share one judgment guide,
 * allow zero issues, and use one Round-2 artifact name.
 */

import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SKILLS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'plugin', 'skills');
const read = (...segs) => fs.readFileSync(path.join(SKILLS, ...segs), 'utf8').replace(/\r\n/g, '\n');

const critic = read('accept-paper-swarm-sim-critic', 'SKILL.md');
const checker = read('accept-paper-swarm-critic-checker', 'SKILL.md');
const catalog = read('accept-paper-swarm', 'references', 'iclr-review-defect-catalog.md');
const guide = read('accept-paper-swarm', 'references', 'review-judgment-guide.md');
const playbooks = read('accept-paper-swarm', 'references', 'collaboration-playbooks.md');
const coordinator = read('accept-paper-swarm', 'SKILL.md');
const briefs = read('accept-paper-swarm', 'references', 'brief-templates.md');

/** Dispatch briefs of the two reviewer roles only (## 14A .. ## 15E). */
const reviewerBriefs = briefs.slice(briefs.indexOf('## 14A.'), briefs.indexOf('## 16'));

const BIASED_WORDING =
  /苛刻|刻薄|挑刺|死穴|死因|必杀|猎场|揪出|排雷|冤案|冤枉|冷眼|拒稿预演|破绽|靶向|生死线|拷问|苛求|counterfactual rejection|\bharsh\b|\bhostile\b/i;

describe('Reviewer objectivity', () => {
  test('reviewer prompts carry no wording that presumes the paper is flawed', () => {
    assert.ok(reviewerBriefs.length > 1000, 'reviewer briefs must be located');
    const surfaces = { critic, checker, catalog, guide, playbooks, coordinator, reviewerBriefs };
    for (const [name, text] of Object.entries(surfaces)) {
      const hit = BIASED_WORDING.exec(text);
      assert.equal(hit, null, `${name} contains biased wording "${hit?.[0]}"`);
    }
  });

  test('both review roles and every reviewer brief load the shared judgment guide', () => {
    assert.match(critic, /review-judgment-guide\.md/);
    assert.match(checker, /review-judgment-guide\.md/);
    const sections = reviewerBriefs.split(/^## /m).filter((s) => /^1[45]/.test(s));
    assert.equal(sections.length, 6);
    for (const s of sections) assert.match(s, /review-judgment-guide\.md/, s.slice(0, 40));
  });

  test('the guide covers all 20 false-positive boundaries, and zero issues is valid', () => {
    const section = guide.slice(guide.indexOf('## 5.'), guide.indexOf('## 6.'));
    const ids = [
      ...Array.from({ length: 12 }, (_, i) => `CAT-${String(i + 1).padStart(2, '0')}`),
      ...Array.from({ length: 8 }, (_, i) => `WRI-${String(i + 1).padStart(2, '0')}`),
    ];
    for (const id of ids) {
      assert.ok(section.includes(`\`${id}\``), `guide section 5 misses ${id}`);
      assert.ok(catalog.includes(id), `catalog misses ${id}`);
    }
    assert.match(guide, /`issues` 写空数组/);
    assert.match(critic, /`issues` 写空数组/);
  });

  test('the sim-critic example is valid JSON and carries the calibrated fields', () => {
    const block = /```json\n([\s\S]*?)```/.exec(critic.slice(critic.indexOf('### 2.2')));
    const example = JSON.parse(block[1]);
    for (const key of ['claim_assessment', 'strengths', 'issues', 'questions', 'checked_appendix']) assert.ok(key in example, key);
    for (const key of ['severity_raw', 'confidence', 'affected_claim', 'counter_evidence', 'suggested_resolution']) {
      assert.ok(key in example.issues[0], key);
    }
  });

  test('facts stated in the paper become issues instead of being parked in questions', () => {
    assert.match(guide, /`questions` 只放原文无法判断的内容/);
    assert.match(guide, /不能标为 `sufficient`/);
    assert.match(reviewerBriefs, /原文已写明的事实写入 issues/);
  });

  test('cost alone never filters a request that tests a main claim', () => {
    assert.match(guide, /成本高不是驳回理由/);
    assert.match(checker, /成本高不是过滤理由/);
  });

  test('Round-2 review uses a single artifact name', () => {
    for (const text of [critic, checker, coordinator, reviewerBriefs]) {
      assert.match(text, /round2-critic\.json/);
      assert.doesNotMatch(text, /round2-critic-1\.json/);
    }
  });
});
