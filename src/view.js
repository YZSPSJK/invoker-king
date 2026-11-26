const { ELEMENTS, SPELLS, LEVELS, BOARDS, COOLDOWN, guideFor } = require('./rules');

const W = 390;
const INK = '#ede9df';
const MUTED = '#a0a5b3';
const GOLD = '#f9ce8d';
const BORDER = '#404558';

const marks = {
  frost: [[0,-12],[10,-6],[10,6],[0,12],[-10,6],[-10,-6],[0,-12],[0,12]],
  mist: [[-12,-5],[1,-5],[7,-9],[12,-7],null,[-12,1],[10,1],null,[-8,7],[4,7]],
  wall: [[-11,10],[-11,-8],[-5,-4],[0,-12],[5,-4],[11,-8],[11,10],[-11,10]],
  pulse: [[-13,2],[-7,2],[-3,-9],[2,11],[6,-3],[13,-3]],
  storm: [[-12,-5],[-5,-10],[5,-9],[11,-2],[6,5],[-3,6],[-6,1],[-2,-3],[3,-2],null,[-8,11],[1,10],[7,7]],
  charge: [[1,-12],[-9,2],[-1,2],[-4,12],[10,-3],[2,-3],[1,-12]],
  solar: [[0,-13],[4,-4],[13,0],[4,4],[0,13],[-4,4],[-13,0],[-4,-4],[0,-13]],
  ember: [[0,-12],[7,-2],[10,5],[5,11],[-5,11],[-10,5],[-6,-2],[-3,3],[0,-12]],
  meteor: [[-12,8],[-2,-1],[1,-10],[9,-11],[13,-4],[7,4],[-2,5],[-9,12],null,[-12,1],[-6,-5]],
  prism: [[0,-12],[12,8],[-12,8],[0,-12],null,[0,-5],[5,5],[-5,5],[0,-5]]
};

function paint(ctx, game, frame) {
  const { height: H, top, bottom, now } = frame;
  const hits = [];
  const scene = game.scene;
  const base = ctx.createLinearGradient(0, 0, W, H);
  base.addColorStop(0, '#222838');
  base.addColorStop(0.55, '#171c29');
  base.addColorStop(1, '#0f131e');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, W, H);
  for (let y = 0; y < H; y += 28) {
    ctx.strokeStyle = '#222837';
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
    ctx.stroke();
  }
  if (scene === 'loading' || scene === 'menu') home(ctx, game, frame, hits);
  if (scene === 'levels') levels(ctx, game, frame, hits);
  if (scene === 'ranks') ranks(ctx, game, frame, hits);
  if (scene === 'settings') settings(ctx, game, frame, hits);
  if (scene === 'battle') {
    battle(ctx, game, frame, hits);
    if (game.overlay) {
      hits.length = 0;
      modal(ctx, game, frame, hits);
    }
  }
  if (game.notice && now < game.notice.until) {
    box(ctx, 27, H - bottom - 143, 336, 36, 10, '#2a3446', BORDER);
    text(ctx, game.notice.text, W / 2, H - bottom - 125, 13);
  }
  return hits;
}

function text(ctx, value, x, y, size = 14, color = INK, align = 'center', weight = 500) {
  ctx.font = `${weight} ${size}px sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(value, x, y);
}

function box(ctx, x, y, w, h, r, fill, outline) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (outline) {
    ctx.strokeStyle = outline;
    ctx.lineWidth = 1;
    ctx.stroke();
  }
}

function button(ctx, hits, { x, y, w, h = 46, label, action, value, style = 'plain' }) {
  const primary = style === 'primary';
  const disabled = style === 'disabled';
  const selected = style === 'selected';
  box(ctx, x, y, w, h, 10, primary ? GOLD : disabled ? '#1b2030' : '#272e3e', selected ? GOLD : primary ? '#ffe3ad' : BORDER);
  text(ctx, label, x + w / 2, y + h / 2, 15, primary ? '#201a19' : disabled ? MUTED : INK, 'center', 650);
  if (!disabled) hits.push({ x, y, w, h, action, value });
}

function mark(ctx, id, x, y, size, color) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 28, size / 28);
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = color;
  ctx.beginPath();
  let first = true;
  for (const point of marks[id]) {
    if (!point) {
      first = true;
    } else if (first) {
      ctx.moveTo(point[0], point[1]);
      first = false;
    } else {
      ctx.lineTo(point[0], point[1]);
    }
  }
  ctx.stroke();
  ctx.restore();
}

function orb(ctx, id, x, y, radius) {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  const element = ELEMENTS[id];
  const color = element?.color;
  ctx.fillStyle = color ? `${color}24` : '#181d29';
  ctx.fill();
  ctx.lineWidth = 1.1;
  ctx.strokeStyle = color || '#51586d';
  ctx.stroke();
  if (element) mark(ctx, { i: 'frost', t: 'charge', f: 'ember' }[id], x, y, radius * 1.23, color);
}

function icon(ctx, id, x, y, size, highlight = false) {
  const spell = SPELLS[id];
  const color = spell?.color;
  box(ctx, x, y, size, size, 9, color ? `${color}24` : '#1b202c', highlight ? GOLD : color ? `${color}8a` : BORDER);
  if (spell) mark(ctx, id, x + size / 2, y + size / 2, size * 0.68, color);
  else text(ctx, '·', x + size / 2, y + size / 2, 23, MUTED);
}

function header(ctx, hits, top, title, action = 'menu', label = '返回') {
  button(ctx, hits, { x: 18, y: top, w: 48, h: 34, label, action });
  text(ctx, title, 80, top + 17, 19, INK, 'left', 700);
}

function home(ctx, game, { top, height, bottom, now }, hits) {
  const artY = Math.round(height * 0.34);
  if (game.cover) {
    ctx.save();
    ctx.globalAlpha = 0.74;
    ctx.drawImage(game.cover, 25, artY - 135, 340, 215);
    ctx.restore();
  }
  for (let ring = 0; ring < 3; ring += 1) {
    ctx.strokeStyle = ['#343c54', '#424d66', '#6a6073'][ring];
    ctx.beginPath();
    ctx.arc(195, artY, 38 + 25 * ring, 0, Math.PI * 2);
    ctx.stroke();
  }
  Object.keys(ELEMENTS).forEach((element, index) => {
    const phase = (index * Math.PI * 2) / 3 - Math.PI / 2;
    orb(ctx, element, 195 + 68 * Math.cos(phase), artY + 68 * Math.sin(phase), 20);
  });
  mark(ctx, 'prism', 195, artY, 42, GOLD);
  text(ctx, '我是卡尔王', 195, artY + 118, 44, INK, 'center', 850);
  text(ctx, '搓球 · 祈唤 · 施放', 195, artY + 161, 15, GOLD);
  if (game.scene === 'loading') {
    const y = height - bottom - 90;
    text(ctx, `正在加载  ${Math.round(game.progress * 100)}%`, 195, y, 14, MUTED);
    box(ctx, 65, y + 25, 260, 6, 3, '#303748');
    const width = Math.max(6, 260 * game.progress);
    box(ctx, 65, y + 25, width, 6, 3, GOLD);
    return;
  }
  const y = Math.max(artY + 194, height - bottom - 170);
  button(ctx, hits, { x: 35, y, w: 320, h: 54, label: '开始游戏', action: 'start', style: 'primary' });
  button(ctx, hits, { x: 35, y: y + 67, w: 104, label: '关卡', action: 'levels' });
  button(ctx, hits, { x: 143, y: y + 67, w: 104, label: '排行榜', action: 'ranks' });
  button(ctx, hits, { x: 251, y: y + 67, w: 104, label: '设置', action: 'settings' });
  button(ctx, hits, { x: 18, y: top, w: 74, h: 34, label: '分享', action: 'share' });
}

function levels(ctx, game, { top }, hits) {
  header(ctx, hits, top, '关卡');
  LEVELS.forEach((level, index) => {
    const y = top + 63 + index * 74;
    button(ctx, hits, { x: 20, y, w: 350, h: 54, label: `第 ${index + 1} 关 · ${level.name}`,
      action: 'level', value: index, style: index > game.profile.unlocked ? 'disabled' : 'plain' });
    const record = game.profile.records[index];
    text(ctx, record ? stars(record.stars) : index > game.profile.unlocked ? '待解锁' : '', 353, y + 27, 12, record ? GOLD : MUTED, 'right');
  });
}

function ranks(ctx, game, { top, height, bottom }, hits) {
  header(ctx, hits, top, '排行榜');
  for (const [index, label] of ['全服排名', '好友排名'].entries()) {
    button(ctx, hits, { x: 20 + index * 178, y: top + 57, w: 172, h: 40, label,
      action: 'rank-tab', value: index, style: game.rankTab === index ? 'selected' : 'plain' });
  }
  text(ctx, '限时挑战', 21, top + 119, 14, MUTED, 'left');
  text(ctx, '技能竞速', 21, top + 234, 14, MUTED, 'left');
  BOARDS.forEach((board, index) => {
    const timed = index < 5;
    const offset = timed ? index : index - 5;
    button(ctx, hits, { x: 20 + (offset % 3) * 118, y: top + (timed ? 138 : 252) + Math.floor(offset / 3) * 39,
      w: 114, h: 34, label: board.title, action: 'board', value: index, style: game.board === index ? 'selected' : 'plain' });
  });
  box(ctx, 20, top + 343, 350, Math.min(height - bottom - top - 359, 146), 12, '#202635', BORDER);
  text(ctx, BOARDS[game.board].unit, 38, top + 367, 15, INK, 'left', 700);
  text(ctx, '排行榜待开放', 195, top + 412, 15, MUTED);
}

function settings(ctx, game, { top }, hits) {
  header(ctx, hits, top, '设置');
  for (const [index, [key, label]] of [['sound', '游戏声音'], ['vibration', '按键震动'], ['effects', '动态特效']].entries()) {
    button(ctx, hits, { x: 20, y: top + 64 + index * 61, w: 350,
      label: `${label} · ${game.profile.settings[key] ? '开' : '关'}`, action: 'setting', value: key });
  }
  button(ctx, hits, { x: 20, y: top + 258, w: 350, label: '重玩新手引导', action: 'tutorial' });
}

function stars(count) {
  return '★'.repeat(count) + '☆'.repeat(3 - count);
}

function timeLabel(ms) {
  return `${(Math.max(0, ms) / 1000).toFixed(2)} 秒`;
}

function battle(ctx, game, { height, top, bottom, now }, hits) {
  const run = game.run;
  const level = LEVELS[run.levelIndex];
  const elapsed = (run.endedAt ?? now) - run.startedAt;
  const guide = guideFor(run);
  const railY = top + 65;
  const controlY = height - bottom - 88;
  const arenaY = railY + 154;
  const arenaH = controlY - arenaY - 27;

  header(ctx, hits, top, `第 ${run.levelIndex + 1} 关 · ${level.name}`, 'pause', '暂停');
  text(ctx, stars(3 - run.errors), 230, top + 49, 15, GOLD, 'right');
  text(ctx, timeLabel(elapsed), 251, top + 49, 14, INK, 'left');
  text(ctx, `${run.index} / ${level.spells.length}`, 370, top + 49, 13, MUTED, 'right');
  rail(ctx, run, level.spells, railY, now);

  box(ctx, 17, railY + 109, 356, 32, 8, '#252b3a', BORDER);
  text(ctx, guide?.message || (run.index < level.spells.length ? '祈唤生成技能 · 点击技能格施放' : '目标已全部完成'),
    195, railY + 125, 13, guide ? GOLD : MUTED);

  box(ctx, 17, arenaY, 356, arenaH, 15, '#1e2533', BORDER);
  const midY = arenaY + arenaH / 2;
  text(ctx, '当前元素', 38, arenaY + 21, 12, MUTED, 'left', 650);
  const positions = [59, 114, 169];
  for (let index = 0; index < positions.length; index += 1) {
    orb(ctx, run.orbs[index], positions[index], midY + 1, 20);
    if (index === 0 && guide?.step === 'orb' && run.orbs.length === 3) {
      ctx.strokeStyle = GOLD;
      ctx.beginPath();
      ctx.arc(positions[index], midY + 1, 24, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  text(ctx, '最早进入', 59, midY + 37, 10, MUTED);
  text(ctx, '最新进入', 169, midY + 37, 10, MUTED);

  text(ctx, '已祈唤', 231, arenaY + 21, 12, MUTED, 'left', 650);
  for (let index = 0; index < 2; index += 1) {
    const id = run.slots[index];
    const x = 226 + index * 69;
    const y = midY - 26;
    icon(ctx, id, x, y, 55, guide?.step === 'cast' && guide.slot === index);
    const remaining = id ? (run.cooldowns[id] || 0) - now : 0;
    if (remaining > 0) {
      box(ctx, x + 1, y + 1, 53, 53, 8, '#121827c9');
      text(ctx, (remaining / 1000).toFixed(1), x + 27.5, y + 27, 16);
      ctx.fillStyle = GOLD;
      ctx.fillRect(x + 4, y + 46, 47 * remaining / COOLDOWN, 3);
    }
    if (id && run.feedback?.grade === 'ERROR' && run.feedback.spell === id && now - run.feedback.at < 820) {
      errorBadge(ctx, x + 46, y + 9);
    }
    if (id) {
      text(ctx, SPELLS[id].name, x + 27.5, y + 67, 11, INK);
      hits.push({ x: x - 4, y: y - 4, w: 63, h: 78, action: 'cast', value: index });
    }
  }

  Object.entries(ELEMENTS).forEach(([id, element], index) => {
    const x = 17 + index * 89;
    const highlight = guide?.step === 'orb' && guide.element === id;
    box(ctx, x, controlY, 79, 72, 11, `${element.color}1d`, highlight ? GOLD : `${element.color}90`);
    orb(ctx, id, x + 39.5, controlY + 25, 13);
    text(ctx, `${element.name}  ${element.key}`, x + 39.5, controlY + 54, 14, element.color, 'center', 700);
    hits.push({ x, y: controlY, w: 79, h: 72, action: 'orb', value: id });
  });
  button(ctx, hits, { x: 284, y: controlY, w: 89, h: 72, label: '祈唤', action: 'invoke',
    style: guide?.step === 'invoke' || run.orbs.length === 3 ? 'primary' : 'plain' });

  if (run.feedback) {
    const age = now - run.feedback.at;
    if (age < 820) {
      const grade = run.feedback.grade;
      const color = { PERFECT: GOLD, EXCELLENT: '#8decce', GOOD: '#a6d6ff', ERROR: '#ffa29c' }[grade];
      ctx.save();
      const moving = game.profile.settings.effects;
      ctx.globalAlpha = Math.min(1, (820 - age) / 190);
      ctx.shadowColor = color;
      ctx.shadowBlur = moving ? 15 : 0;
      text(ctx, grade, 195, arenaY + 48 - (moving ? Math.min(age / 43, 13) : 0), 26, color, 'center', 900);
      ctx.restore();
    }
  }
}

function rail(ctx, run, list, y, now) {
  box(ctx, 16, y, 358, 101, 13, '#1c2331', BORDER);
  const layout = [
    [37, 31, 0.33], [80, 38, 0.56], [142, 57, 1],
    [214, 45, 0.78], [263, 38, 0.62], [310, 33, 0.48], [354, 29, 0.33]
  ];
  layout.forEach(([center, size, opacity], position) => {
    const index = run.index + position - 2;
    const id = list[index];
    if (!id) return;
    const spell = SPELLS[id];
    const active = position === 2;
    const markedError = run.feedback?.grade === 'ERROR' && run.feedback.index === index && now - run.feedback.at < 820;
    ctx.save();
    ctx.globalAlpha = opacity;
    if (!active && typeof ctx.filter === 'string') ctx.filter = `blur(${(1 - opacity) * 1.12}px)`;
    text(ctx, spell.name, center, y + 13, active ? 14 : 10, active ? GOLD : INK, 'center', 700);
    icon(ctx, id, center - size / 2, y + 54 - size / 2, size, active);
    [...spell.recipe].forEach((element, i) => orb(ctx, element, center + (i - 1) * (active ? 15 : 10), y + 90, active ? 6 : 4));
    ctx.restore();
    if (markedError) errorBadge(ctx, center + 17, y + 37);
  });
}

function errorBadge(ctx, x, y) {
  box(ctx, x - 9, y - 9, 18, 18, 5, '#773339', '#ffa29c');
  text(ctx, '×', x, y, 19, '#fff0ec', 'center', 850);
}

function modal(ctx, game, { height, now }, hits) {
  const run = game.run;
  const pause = game.overlay === 'pause';
  const success = run.status === 'cleared';
  const y = (height - (pause ? 223 : 323)) / 2;
  ctx.fillStyle = '#070a13ba';
  ctx.fillRect(0, 0, W, height);
  box(ctx, 24, y, 342, pause ? 223 : 323, 17, '#252c3b', success ? GOLD : BORDER);

  if (pause) {
    text(ctx, '游戏已暂停', 195, y + 43, 26, INK, 'center', 850);
    button(ctx, hits, { x: 46, y: y + 82, w: 298, label: '继续游戏', action: 'resume', style: 'primary' });
    button(ctx, hits, { x: 46, y: y + 138, w: 298, label: '返回主菜单', action: 'menu' });
    return;
  }

  if (success) {
    mark(ctx, 'solar', 195, y + 49, 48, GOLD);
  } else {
    sadMage(ctx, 195, y + 46);
  }
  text(ctx, success ? '挑战完成' : '挑战失败', 195, y + 93, 27, INK, 'center', 850);
  text(ctx, stars(3 - run.errors), 195, y + 124, 25, GOLD);
  text(ctx, `${success ? '完成用时' : '本局用时'}  ${timeLabel(run.endedAt - run.startedAt)}`, 195, y + 157, 16);
  const summary = success ? (game.newRecord ? '个人最快纪录' : `个人最佳  ${timeLabel(game.profile.records[run.levelIndex].bestTime)}`) : '已用完三次失误机会';
  text(ctx, summary, 195, y + 186, 13, MUTED);
  const last = run.levelIndex === LEVELS.length - 1;
  button(ctx, hits, { x: 44, y: y + 217, w: 302, label: success && !last ? '下一关' : '重试一次',
    action: success && !last ? 'next' : 'retry', style: 'primary' });
  button(ctx, hits, { x: 44, y: y + 270, w: success ? 147 : 302, h: 36, label: '返回主菜单', action: 'menu' });
  if (success) {
    button(ctx, hits, { x: 199, y: y + 270, w: 147, h: 36, label: '分享成绩', action: 'share' });
    if (game.profile.settings.effects) confetti(ctx, y, now - game.resultAt);
  }
}

function sadMage(ctx, x, y) {
  ctx.save();
  ctx.translate(x, y);
  box(ctx, -20, -6, 40, 31, 13, '#f5cdb8', '#fbe0cf');
  ctx.fillStyle = '#586395';
  ctx.beginPath();
  ctx.moveTo(-28, -1);
  ctx.lineTo(6, -28);
  ctx.lineTo(23, 0);
  ctx.closePath();
  ctx.fill();
  box(ctx, -28, -4, 56, 7, 3, '#8290c5');
  text(ctx, '⌢', 0, 16, 13, '#784658');
  text(ctx, '•   •', 0, 7, 11, '#352c45', 'center', 800);
  orb(ctx, 'i', -13, 18, 3);
  orb(ctx, 'i', 13, 19, 3);
  ctx.restore();
}

function confetti(ctx, y, time) {
  if (time > 1850) return;
  ctx.save();
  ctx.globalAlpha = Math.min(1, (1850 - time) / 420);
  for (let index = 0; index < 36; index += 1) {
    const step = time / 1000;
    const origin = index % 2 === 0 ? 84 : 306;
    const velocity = (index % 2 === 0 ? 1 : -1) * (44 + (index * 23) % 174);
    ctx.save();
    ctx.translate(origin + velocity * step, y + 101 - ((index * 47) % 260 + 45) * step + 155 * step * step);
    ctx.rotate(index + step * 7);
    ctx.fillStyle = [GOLD, '#9be6ce', '#d5b6ff', '#ff9e87'][index % 4];
    ctx.fillRect(-2, -4, 4, 8);
    ctx.restore();
  }
  ctx.restore();
}

module.exports = { W, paint };
