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
  assert.match(shared.at(-1).title, /第 1 关 · \d+\.\d{2} 秒/);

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
