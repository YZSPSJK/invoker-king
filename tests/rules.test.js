const test = require('node:test');
const assert = require('node:assert/strict');
const { SPELLS, LEVELS, BOARDS, COOLDOWN, startRun, addOrb, invoke, cast, guideFor } = require('../src/rules');

const orbs = (run, list) => [...list].forEach(e => addOrb(run, e));
const permutations = s => (s.length <= 1 ? [s] : [...s].flatMap((c, i) => permutations(s.slice(0, i) + s.slice(i + 1)).map(p => c + p)));

test('十种配方覆盖全部组合，输入顺序无关', () => {
  assert.equal(Object.keys(SPELLS).length, 10);
  for (const [id, spell] of Object.entries(SPELLS)) {
    for (const order of permutations(spell.recipe)) {
      const run = startRun(2, 0, false);
      orbs(run, order);
      assert.equal(invoke(run).spell, id, `${order} -> ${id}`);
      assert.deepEqual(run.orbs, [...order], '祈唤保留球槽');
    }
  }
});

test('球槽先入先出，最多三颗，且物理环绕槽位原地替换不跳位', () => {
  const run = startRun(0, 0, false);
  const slotOf = index => ((run.orbSerial - run.orbs.length + index) % 3 + 3) % 3;
  addOrb(run, 'i', 100);
  addOrb(run, 't', 200);
  addOrb(run, 'f', 300);
  assert.deepEqual(run.orbs, ['i', 't', 'f']);
  assert.deepEqual([slotOf(0), slotOf(1), slotOf(2)], [0, 1, 2]);
  // 第四颗球顶掉最早的槽位 0，原有雷(槽位 1)、火(槽位 2) 保持原地不动
  addOrb(run, 'i', 400);
  assert.deepEqual(run.orbs, ['t', 'f', 'i']);
  assert.deepEqual([slotOf(0), slotOf(1), slotOf(2)], [1, 2, 0]);
  assert.deepEqual(run.orbPulse, [400, 200, 300]);
  invoke(run, 500);
  assert.equal(run.invokeAt, 500);
});

test('球数不足不能祈唤，也不扣星', () => {
  const run = startRun(0, 0, false);
  orbs(run, 'ii');
  assert.equal(invoke(run).kind, 'need-orbs');
  assert.equal(run.errors, 0);
});

test('技能格：新技能按先进先出排列，已有技能保持原位', () => {
  const run = startRun(2, 0, false);
  orbs(run, 'iii'); invoke(run);           // frost -> 0
  orbs(run, 'ttt'); invoke(run);           // pulse -> 1
  assert.deepEqual(run.slots, ['frost', 'pulse']);
  orbs(run, 'iii'); invoke(run);           // 已存在，不变
  assert.deepEqual(run.slots, ['frost', 'pulse']);
  orbs(run, 'fff'); invoke(run);           // 替换最早的 frost
  assert.deepEqual(run.slots, ['pulse', 'solar']);
  orbs(run, 'itf'); invoke(run);           // 替换最早的 pulse
  assert.deepEqual(run.slots, ['solar', 'prism']);
});

test('技能格兼容旧对局中位置与生成顺序不一致的状态', () => {
  const run = startRun(2, 0, false);
  run.slots = ['solar', 'pulse'];
  run.slotBorn = [3, 2];
  run.serial = 3;
  orbs(run, 'iii');
  invoke(run);
  assert.deepEqual(run.slots, ['solar', 'frost']);
  assert.deepEqual(run.slotBorn, [3, 4]);
});

test('施放：空格、冷却不扣星；错误扣星且目标不前进；冷却不因换出刷新', () => {
  const run = startRun(0, 0, false); // 目标：mist, prism, frost, solar, pulse
  assert.equal(cast(run, 0, 10).kind, 'idle');
  orbs(run, 'iii'); invoke(run);
  assert.equal(cast(run, 0, 100).kind, 'error');
  assert.equal(run.errors, 1);
  assert.equal(run.index, 0);
  assert.equal(run.feedback.grade, 'ERROR');
  assert.equal(cast(run, 0, 200).kind, 'cooldown');
  assert.equal(run.errors, 1);
  // 换出后再祈唤，冷却仍然保持
  orbs(run, 'ttt'); invoke(run); orbs(run, 'fff'); invoke(run); orbs(run, 'iii'); invoke(run);
  const slot = run.slots.indexOf('frost');
  assert.equal(cast(run, slot, 100 + COOLDOWN - 1).kind, 'cooldown');
  assert.equal(cast(run, slot, 100 + COOLDOWN).kind, 'error');
  assert.equal(run.errors, 2);
});

test('第三次错误立即判负', () => {
  const run = startRun(0, 0, false);
  orbs(run, 'iii'); invoke(run);
  cast(run, 0, 0); cast(run, 0, COOLDOWN); cast(run, 0, COOLDOWN * 2);
  assert.equal(run.status, 'failed');
  assert.equal(run.endedAt, COOLDOWN * 2);
});

test('评级按目标开始到正确施放计算，并可通关', () => {
  const level = LEVELS[0];
  const run = startRun(0, 0, false);
  let now = 0;
  const grades = [];
  const gaps = [level.perfect, level.excellent, level.excellent + 1, 500, 500];
  level.spells.forEach((id, i) => {
    orbs(run, SPELLS[id].recipe); invoke(run);
    now += gaps[i];
    grades.push(cast(run, run.slots.indexOf(id), now).grade);
  });
  assert.deepEqual(grades, ['PERFECT', 'EXCELLENT', 'GOOD', 'PERFECT', 'PERFECT']);
  assert.equal(run.status, 'cleared');
});

test('关卡与榜单配置符合 PRD', () => {
  assert.deepEqual(LEVELS.map(l => l.spells.length), [5, 7, 10]);
  assert.deepEqual(LEVELS.map(l => [l.perfect, l.excellent]), [[2300, 4400], [1600, 3100], [1250, 2450]]);
  assert.equal(BOARDS.length, 9);
  LEVELS.forEach(l => l.spells.forEach(s => assert.ok(SPELLS[s])));
  assert.deepEqual(LEVELS[0].spells.slice(0, 2), ['mist', 'prism']);
});

test('首关引导：第一招雾隐，第二招按实况推算最少补球', () => {
  const run = startRun(0, 0, true);
  assert.deepEqual(guideFor(run), { step: 'orb', element: 'i', message: '点击冰，把元素放进球槽' });
  orbs(run, 'tii'); // 其他顺序凑齐雾隐
  assert.equal(guideFor(run).step, 'invoke');
  invoke(run);
  assert.equal(guideFor(run).step, 'cast');
  cast(run, guideFor(run).slot, 1000);
  assert.equal(run.index, 1);
  // 球槽 雷、冰、冰：需要补雷再补火
  let g = guideFor(run);
  assert.equal(g.element, 't');
  addOrb(run, 't');
  g = guideFor(run);
  assert.equal(g.element, 'f');
  addOrb(run, 'f');
  assert.equal(guideFor(run).step, 'invoke');

  // 球槽 冰、冰、雷：只需补火
  const other = startRun(0, 0, true);
  orbs(other, 'iit'); invoke(other); cast(other, 0, 500);
  assert.equal(guideFor(other).element, 'f');
  addOrb(other, 'f');
  assert.equal(guideFor(other).step, 'invoke');
  invoke(other); cast(other, other.slots.indexOf('prism'), 3000);
  assert.equal(guideFor(other), null, '前两招后移除引导');
});
