// Runs the real game.js + view.js against a mocked wx / canvas and plays through via touches.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { SPELLS, LEVELS } = require('../src/rules');

function fakeContext() {
  const calls = { fillText: [] };
  const gradient = { addColorStop() {} };
  return new Proxy({ calls }, {
    get(target, key) {
      if (key in target) return target[key];
      if (key === 'createLinearGradient' || key === 'createRadialGradient') return () => gradient;
      if (key === 'fillText') return (t) => calls.fillText.push(String(t));
      if (key === 'measureText') return t => ({ width: String(t).length * 8 });
      return () => {};
    },
    set(target, key, value) { target[key] = value; return true; }
  });
}

test('整局冒烟：首页 → 引导通关第一关 → 失败 → 各页面', async () => {
  const storage = {};
  const handlers = {};
  const ctx = fakeContext();
  const shared = [];
  let now = 1_000_000;
  const realNow = Date.now;
  Date.now = () => now;
  global.requestAnimationFrame = () => {};
  global.wx = {
    createCanvas: () => ({ width: 0, height: 0, getContext: () => ctx, createImage: () => {
      const img = {};
      Object.defineProperty(img, 'src', { set() { setTimeout(() => img.onerror && img.onerror(), 0); } });
      return img;
    } }),
    getWindowInfo: () => ({ windowWidth: 375, windowHeight: 812, pixelRatio: 3, screenHeight: 812,
      safeArea: { top: 44, bottom: 778 }, statusBarHeight: 44 }),
    getStorageSync: k => storage[k],
    setStorageSync: (k, v) => { storage[k] = JSON.parse(JSON.stringify(v)); },
    onTouchStart: f => { handlers.touch = f; },
    onHide: f => { handlers.hide = f; },
    onShow: f => { handlers.show = f; },
    onShareAppMessage: f => { handlers.share = f; },
    showShareMenu() {},
    shareAppMessage: o => shared.push(o),
    vibrateShort() {},
    createInnerAudioContext: () => ({ onError() {}, seek() {}, play() {} })
  };

  // Let boot's real timers run with the mocked clock.
  const app = require(path.join(__dirname, '..', 'game.js'));
  await new Promise(r => setTimeout(r, 600));
  assert.equal(app.game.scene, 'menu');
  assert.equal(app.game.cover, null, '封面不可用时使用画布绘制');
  assert.ok(ctx.calls.fillText.includes('三相手速'));
  assert.equal(handlers.share().title, '三相手速 · 来试试你的搓招手速');

  const vp = app.viewport();
  const tap = (action, value) => {
    const area = app.hits().find(a => a.action === action && (value === undefined || a.value === value));
    assert.ok(area, `找不到可点击区域 ${action} ${value ?? ''}`);
    const cx = (area.x + area.w / 2) * vp.scale + vp.offsetX;
    const cy = (area.y + area.h / 2) * vp.scale;
    handlers.touch({ changedTouches: [{ clientX: cx, clientY: cy }] });
  };
  const advance = ms => { now += ms; app.tick(); };

  // 新玩家开始游戏 → 第一关 + 引导
  tap('start');
  assert.equal(app.game.scene, 'battle');
  assert.equal(app.game.run.levelIndex, 0);
  assert.ok(app.game.run.tutorial);

  // 暂停冻结计时
  advance(300);
  tap('pause');
  const frozen = app.game.run.startedAt;
  advance(5000);
  tap('resume');
  advance(100);

  for (const id of LEVELS[0].spells) {
    for (const e of SPELLS[id].recipe) tap('orb', e);
    tap('invoke');
    advance(COOLDOWN_SAFE);
    tap('cast', app.game.run.slots.indexOf(id));
    assert.equal(app.game.spellEffects.at(-1).spell, id, '施法效果与释放的技能一致');
  }
  assert.equal(app.game.run.status, 'cleared');
  assert.equal(app.game.overlay, null, '最后一招短暂停留显示评级');
  advance(700);
  assert.equal(app.game.overlay, 'result');
  const elapsed = app.game.run.endedAt - frozen;
  assert.ok(elapsed < 5000, `暂停时间不计入：${elapsed}`);
  const profile = Object.values(storage)[0];
  assert.equal(profile.guided, true);
  assert.equal(profile.unlocked, 1);
  assert.equal(profile.records[0].stars, 3);

  tap('share');
  assert.match(shared.at(-1).title, /^《三相手速》第 1 关 · \d+\.\d{2} 秒$/);

  // 第二关：三次失误判负
  tap('next');
  assert.equal(app.game.run.levelIndex, 1);
  for (const e of 'fff') tap('orb', e);
  tap('invoke');
  for (let i = 0; i < 3; i += 1) { tap('cast', 0); advance(1500); }
  assert.equal(app.game.run.status, 'failed');
  advance(100);
  assert.equal(app.game.overlay, 'result');
  assert.ok(ctx.calls.fillText.includes('挑战失败'));
  tap('menu');

  // 后台暂停
  tap('start');
  assert.equal(app.game.run.levelIndex, 1, '有存档默认进入最新解锁关卡');
  handlers.hide();
  assert.equal(app.game.overlay, 'pause');
  handlers.show();
  tap('menu');

  for (const page of ['levels', 'ranks', 'settings']) {
    tap(page);
    assert.equal(app.game.scene, page);
    if (page === 'ranks') { tap('rank-tab', 1); tap('board', 8); assert.ok(ctx.calls.fillText.includes('排行榜待开放')); }
    if (page === 'settings') { tap('setting', 'sound'); assert.equal(app.game.profile.settings.sound, false); tap('tutorial'); assert.ok(app.game.run.tutorial); tap('pause'); tap('menu'); continue; }
    tap('menu');
  }
  Date.now = realNow;
});

const COOLDOWN_SAFE = 400;

test('元素环绕按 3D 纵深分层绘制：背面球在卡尔身后，正面球在卡尔身前', () => {
  const { startRun, addOrb, invoke } = require('../src/rules');
  const { paint, setAssets } = require('../src/view');
  const order = [];
  const fakeInvoker = { tag: 'invoker' };
  const fakeBoss = { tag: 'boss' };
  const gradient = { addColorStop() {} };
  const ctx = new Proxy({}, {
    get(target, key) {
      if (key === 'createLinearGradient' || key === 'createRadialGradient') return () => gradient;
      if (key === 'drawImage') return img => {
        if (img === fakeInvoker) order.push('hero');
        if (img === fakeBoss) order.push('boss');
      };
      if (key === 'translate') return (x, y) => { if (x > 40 && x < 200 && y > 260 && y < 440) order.push(`orb:${Math.round(x)},${Math.round(y)}`); };
      return () => {};
    },
    set(target, key, value) { target[key] = value; return true; }
  });

  setAssets({ invoker: fakeInvoker, boss: fakeBoss });
  const run = startRun(0, 1000, true);
  addOrb(run, 'i', 1050);
  addOrb(run, 't', 1100);
  addOrb(run, 'f', 1150);
  invoke(run, 1200);
  const game = {
    scene: 'battle', overlay: null, notice: null, spellEffects: [],
    profile: { settings: { effects: true } }, run
  };
  paint(ctx, game, { height: 844, top: 52, bottom: 35, now: 1260 });
  const heroIdx = order.indexOf('hero');
  const bossIdx = order.indexOf('boss');
  assert.ok(heroIdx > 0, '背面元素球应先于卡尔绘制');
  assert.ok(heroIdx < bossIdx - 1, '正面元素球应在卡尔之后绘制');
  assert.ok(bossIdx > heroIdx, '右侧怪物应正常绘制');

  // 首页与关闭动态特效模式均可正常绘制
  order.length = 0;
  game.scene = 'menu';
  paint(ctx, game, { height: 844, top: 52, bottom: 35, now: 1260 });
  assert.ok(order.includes('hero'));
  game.scene = 'battle';
  game.profile.settings.effects = false;
  paint(ctx, game, { height: 844, top: 52, bottom: 35, now: 1260 });
  setAssets({});
});

test('打击感系统：停帧卡肉、屏幕抖动、怪物白化、击退与周身粒子均按节奏生效', () => {
  const { startRun } = require('../src/rules');
  const { paint, setAssets, computeCombatState } = require('../src/view');
  const castAt = 2000;
  const effects = [{ spell: 'solar', grade: 'PERFECT', at: castAt }];

  // 1. 命中前：尚未触发停帧与受击
  const pre = computeCombatState(effects, castAt + 40, true);
  assert.equal(pre.inHitstop, false);
  assert.equal(pre.bossWhite, 0);
  assert.equal(pre.bossKbX, 0);

  // 2. 命中卡肉期（solar delay=105ms）：停帧冻结视觉时钟 + 屏幕抖动 + 怪物白化 + 卡肉微振
  const duringStop = computeCombatState(effects, castAt + 135, true);
  assert.equal(duringStop.inHitstop, true, '命中瞬间应进入停帧卡肉');
  assert.equal(duringStop.visualNow, castAt + 105, '停帧期间视觉时钟应冻结在命中时刻');
  assert.ok(Math.abs(duringStop.shakeX) > 1 || Math.abs(duringStop.shakeY) > 1, '命中应产生屏幕抖动');
  assert.ok(duringStop.bossWhite > 0.9, '卡肉期间怪物应强烈白化');
  assert.ok(duringStop.bossKbX > 0, '命中瞬间应开始积蓄击退');

  // 3. 停帧结束瞬间：怪物被大幅击退且伴随回弹，白化开始消退
  const launch = computeCombatState(effects, castAt + 275, true);
  assert.equal(launch.inHitstop, false, '停帧窗口结束后应恢复动画');
  assert.ok(launch.bossKbX > duringStop.bossKbX, '脱帧后怪物应爆发式向后击退');
  assert.ok(launch.bossWhite < duringStop.bossWhite, '白化效果应平滑消退');

  // 4. 恢复期后全部归零
  const settled = computeCombatState(effects, castAt + 900, true);
  assert.equal(settled.shakeX, 0);
  assert.equal(settled.shakeY, 0);
  assert.equal(settled.bossWhite, 0);
  assert.equal(settled.bossKbX, 0);

  // 5. 关闭动态特效时全部关闭
  const disabled = computeCombatState(effects, castAt + 135, false);
  assert.equal(disabled.inHitstop, false);
  assert.equal(disabled.shakeX, 0);
  assert.equal(disabled.bossWhite, 0);
  assert.equal(disabled.bossKbX, 0);

  // 6. 端到端渲染检查：画布产生屏幕位移、怪物白化叠加绘制与周身粒子绘制
  const translates = [];
  const bossDraws = [];
  let particleRects = 0;
  const fakeBoss = { tag: 'boss' };
  const gradient = { addColorStop() {} };
  const ctx = new Proxy({}, {
    get(target, key) {
      if (key === 'createLinearGradient' || key === 'createRadialGradient') return () => gradient;
      if (key === 'translate') return (x, y) => translates.push([x, y]);
      if (key === 'drawImage') return img => { if (img === fakeBoss) bossDraws.push(1); };
      if (key === 'fillRect') return (x, y, w, h) => { if (x > 180 && x < 370 && w <= 8 && h <= 8) particleRects += 1; };
      return () => {};
    },
    set(target, key, value) { target[key] = value; return true; }
  });

  setAssets({ boss: fakeBoss });
  const run = startRun(0, 1000, false);
  run.feedback = { grade: 'PERFECT', at: castAt, index: 0, spell: 'solar' };
  const game = {
    scene: 'battle', overlay: null, notice: null, spellEffects: effects,
    profile: { settings: { effects: true } }, run
  };
  paint(ctx, game, { height: 844, top: 52, bottom: 35, now: castAt + 135 });
  assert.ok(translates.some(([x, y]) => Math.abs(x) <= 14 && Math.abs(y) <= 14 && (x !== 0 || y !== 0)),
    '屏幕抖动应通过画布平移生效');
  assert.ok(bossDraws.length >= 2, '白化闪光应在本体之上叠加绘制');
  assert.ok(particleRects >= 10, `怪物周身应渲染常驻与受击粒子，实际=${particleRects}`);
  setAssets({});
});
