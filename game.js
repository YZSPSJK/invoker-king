const { LEVELS, startRun, addOrb, invoke, cast } = require('./src/rules');
const { W, paint, setAssets } = require('./src/view');
const { SPELLS } = require('./src/rules');

const STORAGE_KEY = 'invoker-king:profile:1';
const SOUNDS = { tap: 'assets/tap.wav', success: 'assets/success.wav', error: 'assets/error.wav' };
const COVER = 'assets/cover.png';
const shareUrl = { imageUrl: COVER };
const canvas = wx.createCanvas();
const context = canvas.getContext('2d');
const sounds = {};
const profile = loadProfile();
const game = {
  scene: 'loading', progress: 0, cover: null, profile, rankTab: 0, board: 0,
  overlay: null, run: null, notice: null, newRecord: false, resultAt: null, spellEffects: []
};
let viewport;
let hitAreas = [];
let pausedAt = null;
let pauseTotal = 0;
let hidden = false;
let lastFrame = 0;

function loadProfile() {
  let saved;
  try {
    saved = wx.getStorageSync(STORAGE_KEY);
  } catch (_) {
    saved = null;
  }
  const unlocked = Number.isInteger(saved?.unlocked) ? Math.max(0, Math.min(saved.unlocked, LEVELS.length - 1)) : 0;
  return {
    unlocked,
    guided: saved?.guided === true,
    records: saved?.records || {},
    settings: { sound: true, vibration: true, effects: true, ...saved?.settings }
  };
}

function saveProfile() {
  try {
    wx.setStorageSync(STORAGE_KEY, profile);
  } catch (_) {
    notify('本次记录暂时无法写入');
  }
}

function clock() {
  return game.scene === 'battle' ? (pausedAt ?? Date.now()) - pauseTotal : Date.now();
}

function resize(size) {
  const metrics = typeof wx.getWindowInfo === 'function' ? wx.getWindowInfo() : wx.getSystemInfoSync();
  const actualW = size?.windowWidth || metrics.windowWidth;
  const actualH = size?.windowHeight || metrics.windowHeight;
  const scale = Math.min(actualW / W, actualH / 590);
  const height = actualH / scale;
  const offsetX = (actualW - W * scale) / 2;
  const density = Math.min(3, metrics.pixelRatio || 1);
  const statusTop = metrics.safeArea?.top || metrics.statusBarHeight || 0;
  const safeBottom = metrics.safeArea ? Math.max(0, (metrics.screenHeight || actualH) - metrics.safeArea.bottom) : 0;
  viewport = {
    height, scale, density, offsetX, top: Math.max(18, Math.min(86, (statusTop + 6) / scale)),
    bottom: Math.min(42, safeBottom / scale)
  };
  canvas.width = Math.round(actualW * density);
  canvas.height = Math.round(actualH * density);
}

function draw() {
  const { scale, density, offsetX } = viewport;
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.fillStyle = '#0f131e';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.setTransform(scale * density, 0, 0, scale * density, offsetX * density, 0);
  hitAreas = paint(context, game, { ...viewport, now: clock() });
}

function scene(name) {
  game.scene = name;
  game.overlay = null;
  game.notice = null;
  draw();
}

function notify(text) {
  game.notice = { text, until: clock() + 1650 };
  draw();
}

function begin(level, forceTutorial = false) {
  pausedAt = null;
  pauseTotal = 0;
  game.run = startRun(level, Date.now(), level === 0 && (forceTutorial || !profile.guided));
  game.spellEffects = [];
  game.resultAt = null;
  game.newRecord = false;
  scene('battle');
}

function playSound(name) {
  if (!profile.settings.sound || !sounds[name]) return;
  try {
    const sound = sounds[name];
    sound.seek(0);
    sound.play();
  } catch (_) {
    // Gameplay and timing continue on devices without audio playback.
  }
}

function vibration() {
  if (profile.settings.vibration && typeof wx.vibrateShort === 'function') {
    wx.vibrateShort({ type: 'light', fail() {} });
  }
}

function useSkill(slot) {
  const run = game.run;
  const result = cast(run, slot, clock());
  if (result.kind === 'cooldown') {
    notify('技能冷却中');
    return;
  }
  if (result.kind !== 'error' && result.kind !== 'success') return;
  const castAt = clock();
  game.spellEffects = game.spellEffects.filter(effect => castAt - effect.at < 950);
  game.spellEffects.push({ spell: run.feedback.spell, grade: run.feedback.grade, at: castAt });
  playSound(result.kind);
  if (result.kind === 'error') vibration();
  if (run.tutorial && run.index === 2 && !profile.guided) {
    profile.guided = true;
    saveProfile();
  }
  if (run.status === 'playing') return;

  game.resultAt = run.endedAt + 620;
  if (run.status === 'failed') return;
  const elapsed = run.endedAt - run.startedAt;
  const previous = profile.records[run.levelIndex];
  game.newRecord = !previous || elapsed < previous.bestTime;
  profile.records[run.levelIndex] = {
    stars: Math.max(3 - run.errors, previous?.stars || 0),
    bestTime: Math.min(elapsed, previous?.bestTime ?? Infinity)
  };
  profile.unlocked = Math.max(profile.unlocked, Math.min(run.levelIndex + 1, LEVELS.length - 1));
  saveProfile();
}

function getShare() {
  if (game.scene === 'battle' && game.run.status === 'cleared') {
    const seconds = ((game.run.endedAt - game.run.startedAt) / 1000).toFixed(2);
    return { ...shareUrl, title: `《我是卡尔王》第 ${game.run.levelIndex + 1} 关 · ${seconds} 秒` };
  }
  return { ...shareUrl, title: '我是卡尔王 · 来试试你的搓招手速' };
}

function pause() {
  if (game.scene !== 'battle' || game.run.status !== 'playing' || game.overlay) return;
  pausedAt = Date.now();
  game.overlay = 'pause';
  game.notice = null;
  draw();
}

function handle({ action, value }) {
  if (game.scene === 'battle' && game.run.status !== 'playing' && !game.overlay) return;
  if (action === 'start') begin(profile.unlocked);
  else if (action === 'tutorial') begin(0, true);
  else if (action === 'level') begin(value);
  else if (action === 'next') begin(game.run.levelIndex + 1);
  else if (action === 'retry') begin(game.run.levelIndex, game.run.tutorial && game.run.index < 2);
  else if (action === 'pause') pause();
  else if (action === 'resume') {
    pauseTotal += Date.now() - pausedAt;
    pausedAt = null;
    game.overlay = null;
  } else if (action === 'menu' || action === 'levels' || action === 'settings' || action === 'ranks') {
    scene(action);
  } else if (action === 'rank-tab') game.rankTab = value;
  else if (action === 'board') game.board = value;
  else if (action === 'setting') {
    profile.settings[value] = !profile.settings[value];
    saveProfile();
  } else if (action === 'share') {
    if (typeof wx.shareAppMessage === 'function') wx.shareAppMessage(getShare());
    else notify('请使用微信右上角菜单分享');
  } else if (action === 'orb') {
    addOrb(game.run, value, clock());
    playSound('tap');
  } else if (action === 'invoke') {
    const result = invoke(game.run, clock());
    if (result.kind === 'need-orbs') notify('先召唤三颗元素');
    if (result.kind === 'invoked') playSound('tap');
  } else if (action === 'cast') useSkill(value);
  draw();
}

function touch(event) {
  if (hidden) return;
  const point = event.changedTouches?.[0] || event.touches?.[0];
  if (!point) return;
  const x = ((point.clientX ?? point.x ?? point.pageX) - viewport.offsetX) / viewport.scale;
  const y = (point.clientY ?? point.y ?? point.pageY) / viewport.scale;
  for (let index = hitAreas.length - 1; index >= 0; index -= 1) {
    const area = hitAreas[index];
    if (x >= area.x && x < area.x + area.w && y >= area.y && y < area.y + area.h) {
      handle(area);
      break;
    }
  }
}

function loadImage(path) {
  return new Promise(resolve => {
    const image = canvas.createImage ? canvas.createImage() : wx.createImage();
    let timer;
    const finish = image => {
      clearTimeout(timer);
      resolve(image);
    };
    image.onload = () => finish(image);
    image.onerror = () => finish(null);
    timer = setTimeout(() => finish(null), 3000);
    image.src = path;
  });
}

function prepareSounds() {
  if (typeof wx.createInnerAudioContext !== 'function') return;
  for (const [name, path] of Object.entries(SOUNDS)) {
    try {
      const sound = wx.createInnerAudioContext();
      sound.onError(() => { delete sounds[name]; });
      sound.src = path;
      sounds[name] = sound;
    } catch (_) {
      // The settings and all gameplay remain usable without sound.
    }
  }
}

async function boot() {
  const started = Date.now();
  resize();
  draw();
  wx.onTouchStart(touch);
  if (typeof wx.onWindowResize === 'function') wx.onWindowResize(size => { resize(size); draw(); });
  if (typeof wx.onHide === 'function') wx.onHide(() => { hidden = true; pause(); });
  if (typeof wx.onShow === 'function') wx.onShow(() => { hidden = false; draw(); });
  if (typeof wx.onShareAppMessage === 'function') wx.onShareAppMessage(getShare);
  if (typeof wx.onShareTimeline === 'function') wx.onShareTimeline(getShare);
  if (typeof wx.showShareMenu === 'function') {
    wx.showShareMenu({ menus: ['shareAppMessage', 'shareTimeline'] });
  }

  prepareSounds();
  game.progress = 0.4;
  draw();
  game.cover = await loadImage(COVER);
  const paths = {
    invoker: 'assets/sprites/invoker.png', boss: 'assets/sprites/demon-boss.png',
    i: 'assets/elements/i.png', t: 'assets/elements/t.png',
    f: 'assets/elements/f.png', invoke: 'assets/elements/invoke.png'
  };
  for (const id of Object.keys(SPELLS)) {
    paths[id] = `assets/skills/${id}.png`;
    paths[`effect_${id}`] = `assets/spell-animation/${id}.png`;
  }
  const loaded = await Promise.all(Object.entries(paths).map(async ([id, path]) => [id, await loadImage(path)]));
  setAssets(Object.fromEntries(loaded));
  game.progress = 1;
  draw();
  await new Promise(resolve => setTimeout(resolve, Math.max(90, 420 - (Date.now() - started))));
  scene('menu');
  tick();
}

function tick() {
  const now = Date.now();
  if (!hidden && now - lastFrame >= 16) {
    lastFrame = now;
    const showResult = game.scene === 'battle' && game.resultAt !== null && !game.overlay && clock() >= game.resultAt;
    if (showResult) game.overlay = 'result';
    const active = (game.scene === 'battle' && (game.overlay !== 'result' || clock() - game.resultAt <= 1900))
      || (game.scene === 'menu' && profile.settings.effects);
    if (game.notice && clock() >= game.notice.until) {
      game.notice = null;
      draw();
    } else if (showResult || (active && game.overlay !== 'pause')) draw();
  }
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(tick);
  else setTimeout(tick, 16);
}

boot();

// Test hook for the Node smoke test; harmless inside WeChat.
if (typeof module !== 'undefined') module.exports = { game, handle, touch, tick, hits: () => hitAreas, viewport: () => viewport };
