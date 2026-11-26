const ELEMENTS = {
  i: { key: 'Q', name: '冰', color: '#83e1ff' },
  t: { key: 'W', name: '雷', color: '#e1b5ff' },
  f: { key: 'E', name: '火', color: '#ffa271' }
};

const SPELLS = {
  frost: { name: '急速冷却', recipe: 'iii', color: '#77d7fb' },
  mist: { name: '幽灵漫步', recipe: 'iit', color: '#b1d3ff' },
  wall: { name: '寒冰之墙', recipe: 'iif', color: '#8ab8ff' },
  pulse: { name: '电磁脉冲', recipe: 'ttt', color: '#d0abfc' },
  storm: { name: '强袭飓风', recipe: 'itt', color: '#9baffb' },
  charge: { name: '灵动迅捷', recipe: 'ttf', color: '#f3c4ff' },
  solar: { name: '阳炎冲击', recipe: 'fff', color: '#ffcb82' },
  ember: { name: '熔炉精灵', recipe: 'iff', color: '#f7a095' },
  meteor: { name: '混沌陨石', recipe: 'tff', color: '#ff906d' },
  prism: { name: '超震声波', recipe: 'itf', color: '#85e7c4' }
};

const LEVELS = [
  { name: '元素初试', spells: ['mist', 'prism', 'frost', 'solar', 'pulse'], perfect: 2300, excellent: 4400 },
  { name: '雷火交锋', spells: ['storm', 'charge', 'meteor', 'wall', 'ember', 'mist', 'prism'], perfect: 1600, excellent: 3100 },
  { name: '三相试炼', spells: ['pulse', 'wall', 'meteor', 'prism', 'charge', 'solar', 'mist', 'ember', 'storm', 'frost'], perfect: 1250, excellent: 2450 }
];

const BOARDS = [
  ...[1, 2, 3, 4, 5].map(minutes => ({ id: `time_${minutes}`, title: `${minutes} 分钟`, unit: '技能数' })),
  ...[50, 100, 150, 200].map(count => ({ id: `count_${count}`, title: `${count} 个技能`, unit: '完成时间' }))
];

const spellForRecipe = Object.fromEntries(Object.entries(SPELLS).map(([id, spell]) => [spell.recipe.split('').sort().join(''), id]));
const COOLDOWN = 1400;

function startRun(levelIndex, now, tutorial) {
  return { levelIndex, orbs: [], orbSerial: 0, orbPulse: [0, 0, 0], invokeAt: 0,
    slots: [null, null], slotBorn: [0, 0], serial: 0, cooldowns: {}, index: 0, errors: 0,
    startedAt: now, targetAt: now, endedAt: null, status: 'playing', feedback: null, tutorial };
}

function addOrb(run, element, now) {
  if (run.status !== 'playing' || !ELEMENTS[element]) return;
  run.orbs = [...run.orbs.slice(-2), element];
  run.orbSerial = (run.orbSerial || 0) + 1;
  if (!Array.isArray(run.orbPulse)) run.orbPulse = [0, 0, 0];
  if (typeof now === 'number') run.orbPulse[(run.orbSerial - 1) % 3] = now;
}

function targetOf(run) {
  return LEVELS[run.levelIndex].spells[run.index];
}

function invoke(run, now) {
  if (run.status !== 'playing') return { kind: 'idle' };
  const spell = spellForRecipe[run.orbs.slice().sort().join('')];
  if (!spell) return { kind: 'need-orbs' };
  if (typeof now === 'number') run.invokeAt = now;
  // Existing skills keep their slot; a new skill joins the queue after older skills.
  if (!run.slots.includes(spell)) {
    const queued = run.slots
      .map((id, index) => ({ id, born: run.slotBorn[index] }))
      .filter(entry => entry.id)
      .sort((left, right) => left.born - right.born);
    if (queued.length === 2) queued.shift();
    run.serial += 1;
    queued.push({ id: spell, born: run.serial });
    run.slots = [queued[0]?.id || null, queued[1]?.id || null];
    run.slotBorn = [queued[0]?.born || 0, queued[1]?.born || 0];
  }
  return { kind: 'invoked', spell };
}

function cast(run, slot, now) {
  const spell = run.slots[slot];
  if (run.status !== 'playing' || !spell) return { kind: 'idle' };
  if (run.cooldowns[spell] > now) return { kind: 'cooldown' };
  run.cooldowns[spell] = now + COOLDOWN;
  const target = targetOf(run);
  if (spell !== target) {
    run.errors += 1;
    run.feedback = { grade: 'ERROR', at: now, index: run.index, spell };
    if (run.errors === 3) finish(run, 'failed', now);
    return { kind: 'error' };
  }

  const level = LEVELS[run.levelIndex];
  const elapsed = now - run.targetAt;
  const grade = elapsed <= level.perfect ? 'PERFECT' : elapsed <= level.excellent ? 'EXCELLENT' : 'GOOD';
  run.feedback = { grade, at: now, index: run.index, spell };
  run.index += 1;
  run.targetAt = now;
  if (run.index === level.spells.length) finish(run, 'cleared', now);
  return { kind: 'success', grade };
}

function finish(run, status, now) {
  run.status = status;
  run.endedAt = now;
}

// Keep the longest suffix that can still be part of the target recipe.
function remainingOrbs(orbs, recipe) {
  for (let keep = orbs.length; keep >= 0; keep -= 1) {
    const missing = recipe.split('');
    const suffix = orbs.slice(orbs.length - keep);
    const fits = suffix.every(orb => {
      const index = missing.indexOf(orb);
      if (index === -1) return false;
      missing.splice(index, 1);
      return true;
    });
    if (fits) return missing;
  }
  return recipe.split('');
}

function guideFor(run) {
  if (!run.tutorial || run.index >= 2) return null;
  const target = targetOf(run);
  const slot = run.slots.indexOf(target);
  if (slot !== -1) return { step: 'cast', slot, message: '点击发光的技能格施放' };
  const needed = remainingOrbs(run.orbs, SPELLS[target].recipe);
  if (!needed.length) return { step: 'invoke', message: '元素已齐，点击「祈唤」生成技能' };
  if (run.orbs.length === 3) {
    return { step: 'orb', element: needed[0], message: `补一颗${ELEMENTS[needed[0]].name}，最早进来的球会被顶掉` };
  }
  return { step: 'orb', element: needed[0], message: `点击${ELEMENTS[needed[0]].name}，把元素放进球槽` };
}

module.exports = { ELEMENTS, SPELLS, LEVELS, BOARDS, COOLDOWN, startRun, addOrb, targetOf, invoke, cast, guideFor, remainingOrbs };
