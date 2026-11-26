const { ELEMENTS, SPELLS, LEVELS, BOARDS, COOLDOWN, guideFor } = require('./rules');

const W = 390;
const INK = '#ede9df';
const MUTED = '#a0a5b3';
const GOLD = '#f9ce8d';
const BORDER = '#404558';
let assets = {};
let whiteMaskSource = null;
let whiteMaskCanvas = null;

function setAssets(images) {
  assets = images;
  if (images?.boss !== whiteMaskSource) {
    whiteMaskSource = null;
    whiteMaskCanvas = null;
  }
}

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
  const animated = game.profile?.settings?.effects !== false;
  const combat = scene === 'battle' && game.run && !game.overlay
    ? computeCombatState(activeEffects(game), now, animated)
    : null;
  const shakeX = combat?.shakeX || 0;
  const shakeY = combat?.shakeY || 0;

  ctx.save();
  if (shakeX || shakeY) ctx.translate(shakeX, shakeY);
  const base = ctx.createLinearGradient(0, 0, W, H);
  base.addColorStop(0, '#222838');
  base.addColorStop(0.55, '#171c29');
  base.addColorStop(1, '#0f131e');
  ctx.fillStyle = base;
  ctx.fillRect(-24, -24, W + 48, H + 48);
  for (let y = 0; y < H; y += 28) {
    ctx.strokeStyle = '#222837';
    ctx.beginPath();
    ctx.moveTo(-24, y);
    ctx.lineTo(W + 24, y);
    ctx.stroke();
  }
  if (scene === 'loading' || scene === 'menu') home(ctx, game, frame, hits);
  if (scene === 'levels') levels(ctx, game, frame, hits);
  if (scene === 'ranks') ranks(ctx, game, frame, hits);
  if (scene === 'settings') settings(ctx, game, frame, hits);
  if (scene === 'battle') {
    battle(ctx, game, frame, hits, combat);
    if (game.overlay) {
      hits.length = 0;
      modal(ctx, game, frame, hits);
    }
  }
  if (game.notice && now < game.notice.until) {
    box(ctx, 27, H - bottom - 143, 336, 36, 10, '#2a3446', BORDER);
    text(ctx, game.notice.text, W / 2, H - bottom - 125, 13);
  }
  ctx.restore();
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

function roundPath(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function orb(ctx, id, x, y, radius) {
  const element = ELEMENTS[id];
  const color = element?.color;
  if (assets[id]) {
    ctx.save();
    if (color && radius >= 7) {
      const glow = ctx.createRadialGradient(x, y, radius * 0.2, x, y, radius * 1.18);
      glow.addColorStop(0, `${color}3a`);
      glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(x, y, radius * 1.18, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(assets[id], x - radius, y - radius, radius * 2, radius * 2);
    ctx.restore();
    return;
  }
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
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
  const r = Math.max(5, Math.min(9, size * 0.17));

  ctx.save();
  // Dark recessed gradient backdrop + optional active outer glow
  if (highlight) {
    ctx.shadowColor = GOLD;
    ctx.shadowBlur = Math.max(7, size * 0.24);
  }
  const bg = ctx.createLinearGradient(x, y, x, y + size);
  bg.addColorStop(0, spell ? '#222a3e' : '#181e2c');
  bg.addColorStop(1, spell ? '#0d111b' : '#10141f');
  roundPath(ctx, x, y, size, size, r);
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.shadowBlur = 0;

  // Inner elemental radial glow behind the icon
  if (color) {
    ctx.save();
    roundPath(ctx, x + 1, y + 1, size - 2, size - 2, Math.max(3, r - 1));
    ctx.clip();
    const glow = ctx.createRadialGradient(
      x + size * 0.5, y + size * 0.48, size * 0.06,
      x + size * 0.5, y + size * 0.5, size * 0.65
    );
    glow.addColorStop(0, `${color}48`);
    glow.addColorStop(0.65, `${color}16`);
    glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(x, y, size, size);
    ctx.restore();
  }

  // Crisp pixel-art skill icon clipped to inner rounded frame
  const inset = size >= 44 ? 2.5 : 1.5;
  const inner = size - inset * 2;
  const innerR = Math.max(3, r - inset);
  if (spell && assets[id]) {
    ctx.save();
    roundPath(ctx, x + inset, y + inset, inner, inner, innerR);
    ctx.clip();
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(assets[id], x + inset, y + inset, inner, inner);

    // Subtle inner rim vignette + top bevel sheen for depth
    const bevel = ctx.createLinearGradient(x, y + inset, x, y + inset + inner * 0.34);
    bevel.addColorStop(0, 'rgba(255, 255, 255, 0.2)');
    bevel.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = bevel;
    ctx.fillRect(x + inset, y + inset, inner, inner * 0.34);
    ctx.restore();
  } else if (spell) {
    mark(ctx, id, x + size / 2, y + size / 2, size * 0.68, color);
  } else {
    text(ctx, '·', x + size / 2, y + size / 2, 23, MUTED);
  }

  // Subtle inner glow rim
  if (spell) {
    roundPath(ctx, x + 1.5, y + 1.5, size - 3, size - 3, Math.max(3, r - 1.5));
    ctx.strokeStyle = highlight ? 'rgba(255, 238, 178, 0.65)' : `${color}55`;
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  // Crisp outer frame border
  roundPath(ctx, x + 0.5, y + 0.5, size - 1, size - 1, r);
  ctx.strokeStyle = highlight ? GOLD : color ? `${color}a8` : BORDER;
  ctx.lineWidth = highlight ? 1.8 : 1.1;
  ctx.stroke();
  ctx.restore();
}

function header(ctx, hits, top, title, action = 'menu', label = '返回') {
  button(ctx, hits, { x: 18, y: top, w: 48, h: 34, label, action });
  text(ctx, title, 80, top + 17, 19, INK, 'left', 700);
}

const ORB_STYLES = {
  i: {
    core: '#f0fdff',
    inner: '#74e6ff',
    mid: '#1f9bff',
    deep: '#0c439e',
    glow: 'rgba(56, 198, 255, 0.52)',
    glowMid: 'rgba(26, 128, 255, 0.2)',
    trailHead: 'rgba(130, 234, 255, 0.72)',
    trailOuter: 'rgba(38, 152, 255, 0.36)',
    accent: '#c8f6ff',
    ambient: 'rgba(48, 180, 255, 0.16)'
  },
  t: {
    core: '#fff2ff',
    inner: '#f292ff',
    mid: '#b03dff',
    deep: '#56139c',
    glow: 'rgba(218, 96, 255, 0.54)',
    glowMid: 'rgba(148, 46, 255, 0.22)',
    trailHead: 'rgba(242, 148, 255, 0.74)',
    trailOuter: 'rgba(162, 54, 255, 0.36)',
    accent: '#f9d6ff',
    ambient: 'rgba(196, 84, 255, 0.16)'
  },
  f: {
    core: '#fffbe0',
    inner: '#ffd54f',
    mid: '#ff6f0f',
    deep: '#a62000',
    glow: 'rgba(255, 134, 34, 0.56)',
    glowMid: 'rgba(255, 72, 16, 0.22)',
    trailHead: 'rgba(255, 204, 88, 0.76)',
    trailOuter: 'rgba(255, 88, 22, 0.38)',
    accent: '#ffe8a3',
    ambient: 'rgba(255, 118, 32, 0.17)'
  }
};

const IMPACT_PROFILES = {
  frost:  { hitsBoss: true,  delay: 85,  hitstop: 68, shake: 6.5, knockback: 18, lift: 4,  tilt: 0.08, particles: 20, color: '#83e1ff', accent: '#eefcff', slam: 0.45 },
  wall:   { hitsBoss: true,  delay: 110, hitstop: 72, shake: 7.5, knockback: 16, lift: 10, tilt: 0.07, particles: 22, color: '#8ab8ff', accent: '#edf4ff', slam: 0.85 },
  pulse:  { hitsBoss: true,  delay: 130, hitstop: 78, shake: 8.5, knockback: 22, lift: 5,  tilt: 0.10, particles: 24, color: '#d0abfc', accent: '#faf0ff', slam: 0.55 },
  storm:  { hitsBoss: true,  delay: 190, hitstop: 72, shake: 7.5, knockback: 22, lift: 16, tilt: 0.13, particles: 22, color: '#9baffb', accent: '#f0f5ff', slam: 0.75 },
  solar:  { hitsBoss: true,  delay: 105, hitstop: 90, shake: 10,  knockback: 24, lift: 6,  tilt: 0.11, particles: 28, color: '#ffcb82', accent: '#fffbe0', slam: 1.0 },
  ember:  { hitsBoss: true,  delay: 145, hitstop: 62, shake: 5.8, knockback: 15, lift: 4,  tilt: 0.07, particles: 18, color: '#ff9566', accent: '#fff1cf', slam: 0.45 },
  meteor: { hitsBoss: true,  delay: 195, hitstop: 92, shake: 10.5,knockback: 28, lift: 8,  tilt: 0.14, particles: 30, color: '#ff7d54', accent: '#fff4d6', slam: 1.0 },
  prism:  { hitsBoss: true,  delay: 175, hitstop: 86, shake: 9.5, knockback: 32, lift: 7,  tilt: 0.15, particles: 28, color: '#85e7c4', accent: '#effff8', slam: 0.5 },
  mist:   { hitsBoss: false, delay: 55,  hitstop: 48, shake: 3.5, knockback: 0,  lift: 0,  tilt: 0,    particles: 14, color: '#b1d3ff', accent: '#f0f7ff', slam: 0.35 },
  charge: { hitsBoss: false, delay: 55,  hitstop: 48, shake: 3.8, knockback: 0,  lift: 0,  tilt: 0,    particles: 16, color: '#f3c4ff', accent: '#fff2ff', slam: 0.35 }
};

const GRADE_POWER = { PERFECT: 1.22, EXCELLENT: 1.06, GOOD: 1.0, ERROR: 0.72 };

function hash01(seed) {
  const s = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function activeEffects(game) {
  if (!game?.run) return [];
  if (Array.isArray(game.spellEffects) && game.spellEffects.length) return game.spellEffects;
  return game.run.feedback ? [game.run.feedback] : [];
}

function effectTiming(effect) {
  const profile = IMPACT_PROFILES[effect.spell] || IMPACT_PROFILES.frost;
  const power = GRADE_POWER[effect.grade] || 1.0;
  const stopMs = Math.round(profile.hitstop * Math.min(1.16, 0.92 + (power - 1) * 0.6));
  return { profile, power, stopMs, impactAt: effect.at + profile.delay };
}

function effectPlayAge(effect, now) {
  const age = now - effect.at;
  if (age < 0) return age;
  const { profile, stopMs } = effectTiming(effect);
  if (age <= profile.delay) return age;
  if (age < profile.delay + stopMs) return profile.delay;
  return age - stopMs;
}

function computeCombatState(effects, now, animated) {
  const state = {
    inHitstop: false,
    visualNow: now,
    shakeX: 0,
    shakeY: 0,
    bossKbX: 0,
    bossLiftY: 0,
    bossTilt: 0,
    bossScaleX: 1,
    bossScaleY: 1,
    bossWhite: 0,
    bossTremorX: 0,
    bossTremorY: 0,
    bossHitColor: null
  };
  if (!animated || !effects || !effects.length) return state;

  let latestStopImpact = -1;
  for (const effect of effects) {
    const { profile, power, stopMs, impactAt } = effectTiming(effect);
    const t = now - impactAt;
    if (t < 0) continue;

    // 1. Hitstop (卡肉 / 停帧): freeze visual clock during impact frames
    if (t < stopMs && impactAt >= latestStopImpact) {
      latestStopImpact = impactAt;
      state.inHitstop = true;
      state.visualNow = impactAt;
    }

    // 2. Screen shake (屏幕抖动): sharp directional punch + damped multi-frequency decay
    const shakeDur = 260 + Math.round(profile.shake * 10);
    if (t < shakeDur) {
      const amp = profile.shake * power;
      const p = t / shakeDur;
      const decay = (1 - p) * (1 - p);
      const phase = t * 0.095 + (effect.at % 97);
      if (t < stopMs) {
        const snap = (Math.floor(t / 16) % 2 === 0 ? 1 : -1);
        state.shakeX += (profile.hitsBoss ? amp * 0.62 : 0) + snap * amp * 0.55;
        state.shakeY += Math.cos(phase * 1.4) * amp * (0.45 + profile.slam * 0.45);
      } else {
        state.shakeX += Math.sin(phase) * amp * decay + (profile.hitsBoss ? amp * 0.25 * decay : 0);
        state.shakeY += Math.cos(phase * 1.37) * amp * decay * (0.55 + profile.slam * 0.45);
      }
    }

    if (!profile.hitsBoss) continue;

    // 3. White hit-flash silhouette (白化怪物形象)
    const flashFade = 155;
    if (t < stopMs + flashFade) {
      let white = 0;
      if (t <= stopMs) {
        white = 0.96;
      } else {
        const fp = (t - stopMs) / flashFade;
        white = 0.96 * Math.pow(1 - fp, 1.55);
      }
      if (white > state.bossWhite) {
        state.bossWhite = white;
        state.bossHitColor = profile.color;
      }
    }

    // 4. Monster knockback + impact crunch + elastic recovery (怪物击退)
    const post = t - stopMs;
    const kbMax = profile.knockback * power;
    const liftMax = profile.lift * power;
    const tiltMax = profile.tilt * power;
    if (t < stopMs) {
      // Hitstop vibration (卡肉震颤) & impact squash before launch
      const buzz = Math.floor(t / 14) % 2 === 0 ? 1 : -1;
      state.bossTremorX += buzz * (2.4 + power * 0.8);
      state.bossTremorY += ((Math.floor(t / 19) % 2 === 0) ? 1 : -1) * 1.4;
      state.bossKbX = Math.max(state.bossKbX, kbMax * 0.22);
      state.bossTilt = Math.max(state.bossTilt, tiltMax * 0.35);
      state.bossScaleX = Math.min(state.bossScaleX, 0.91);
      state.bossScaleY = Math.max(state.bossScaleY, 1.09);
    } else if (post < 420) {
      let kb = 0;
      let lift = 0;
      let tilt = 0;
      let sx = 1;
      let sy = 1;
      if (post < 85) {
        // Explosive knockback launch out of hitstop
        const u = post / 85;
        const ease = 1 - Math.pow(1 - u, 3);
        kb = kbMax * (0.22 + 0.78 * ease);
        lift = liftMax * Math.sin(u * Math.PI * 0.5);
        tilt = tiltMax * (0.35 + 0.65 * ease);
        sx = 0.91 + 0.14 * ease;
        sy = 1.09 - 0.13 * ease;
      } else {
        // Weighty spring recovery back to battle stance
        const u = (post - 85) / 335;
        const settle = Math.pow(1 - u, 2.2) * Math.cos(u * Math.PI * 0.68);
        kb = kbMax * settle;
        lift = liftMax * Math.max(0, 1 - u * 1.45) * Math.pow(1 - u, 1.4);
        tilt = tiltMax * Math.pow(1 - u, 2.1);
        sx = 1 + 0.05 * Math.pow(1 - u, 2);
        sy = 1 - 0.04 * Math.pow(1 - u, 2);
      }
      if (Math.abs(kb) > Math.abs(state.bossKbX)) state.bossKbX = kb;
      state.bossLiftY = Math.max(state.bossLiftY, lift);
      state.bossTilt = Math.max(state.bossTilt, tilt);
      if (sx !== 1) state.bossScaleX = sx;
      if (sy !== 1) state.bossScaleY = sy;
    }
  }

  state.shakeX = Math.max(-14, Math.min(14, state.shakeX));
  state.shakeY = Math.max(-14, Math.min(14, state.shakeY));
  return state;
}

function getWhiteMask(image, mainCtx) {
  if (!image) return null;
  if (whiteMaskSource === image && whiteMaskCanvas) return whiteMaskCanvas;
  const width = image.naturalWidth || image.width;
  const height = image.naturalHeight || image.height;
  if (!width || !height) return null;

  let off = null;
  if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
    off = document.createElement('canvas');
  } else if (typeof wx !== 'undefined' && typeof wx.createCanvas === 'function') {
    const candidate = wx.createCanvas();
    if (candidate && candidate !== mainCtx?.canvas) off = candidate;
  }
  if (!off || typeof off.getContext !== 'function') return null;

  off.width = width;
  off.height = height;
  const octx = off.getContext('2d');
  if (!octx) return null;
  octx.clearRect(0, 0, width, height);
  octx.imageSmoothingEnabled = false;
  octx.drawImage(image, 0, 0, width, height);
  octx.globalCompositeOperation = 'source-in';
  octx.fillStyle = '#ffffff';
  octx.fillRect(0, 0, width, height);
  octx.globalCompositeOperation = 'source-over';
  whiteMaskSource = image;
  whiteMaskCanvas = off;
  return off;
}

function bossSprite(ctx, frame, x, y, width, height, whiteAlpha = 0, hitColor = null) {
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(assets.boss, frame * 160, 0, 160, 144, x, y, width, height);
  if (whiteAlpha > 0.01) {
    const mask = getWhiteMask(assets.boss, ctx);
    if (mask) {
      if (hitColor && whiteAlpha > 0.35) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = whiteAlpha * 0.45;
        ctx.shadowColor = hitColor;
        ctx.shadowBlur = 14;
        ctx.drawImage(mask, frame * 160, 0, 160, 144, x, y, width, height);
        ctx.restore();
      }
      ctx.globalAlpha = Math.min(1, whiteAlpha);
      ctx.drawImage(mask, frame * 160, 0, 160, 144, x, y, width, height);
    } else {
      // Fallback for mocked/headless canvas without offscreen support
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = Math.min(1, whiteAlpha);
      ctx.drawImage(assets.boss, frame * 160, 0, 160, 144, x, y, width, height);
    }
  }
  ctx.restore();
}

function drawBossAmbientParticles(ctx, cx, cy, bossW, bossH, now, pass, hitColor, whiteAlpha) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const count = 12;
  const colors = ['#59ecff', '#ff6452', '#a875ff'];
  for (let i = 0; i < count; i += 1) {
    const isFront = i % 2 === 1;
    if ((pass === 'front') !== isFront) continue;
    const cycle = 2200 + (i % 4) * 520;
    const phase = ((now + i * 373) % cycle) / cycle;
    const angle = (i / count) * Math.PI * 2 + now * 0.0007 * (isFront ? 1 : -1);
    const rx = bossW * (0.34 + (i % 3) * 0.08);
    const px = cx + Math.cos(angle) * rx + Math.sin(phase * Math.PI * 2 + i) * 5;
    const py = cy + bossH * 0.36 - phase * bossH * 0.88;
    const fade = Math.sin(phase * Math.PI);
    const size = (i % 3 === 0 ? 3 : 2) + (whiteAlpha > 0.2 ? 1 : 0);
    ctx.globalAlpha = fade * (whiteAlpha > 0.2 ? 0.85 : 0.48);
    ctx.fillStyle = whiteAlpha > 0.25 && hitColor ? hitColor : colors[i % colors.length];
    ctx.fillRect(Math.round(px - size / 2), Math.round(py - size / 2), size, size);
  }
  ctx.restore();
}

function drawImpactParticles(ctx, effects, now, arenaY, arenaH, bossCx, bossCy) {
  const heroCy = arenaY + Math.min(82, arenaH / 2);
  ctx.save();
  ctx.beginPath();
  ctx.rect(18, arenaY + 1, 354, arenaH - 2);
  ctx.clip();

  for (const effect of effects) {
    const { profile, power, stopMs, impactAt } = effectTiming(effect);
    const t = now - impactAt;
    if (t < 0 || t > stopMs + 520) continue;

    const originX = profile.hitsBoss ? bossCx - 12 : 114;
    const originY = profile.hitsBoss ? bossCy - 4 : heroCy;
    const post = Math.max(0, t - stopMs);
    const seedBase = (effect.at % 10000) * 0.13 + profile.delay;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    // Impact star-flash & shockwave ring right around hit point
    if (t <= stopMs + 220) {
      const rp = t <= stopMs ? 0.08 : (t - stopMs) / 220;
      const ringAlpha = (1 - rp) * (1 - rp) * 0.92;
      const r = (10 + rp * (48 + profile.shake * 2.5)) * (0.85 + power * 0.15);
      ctx.globalAlpha = ringAlpha;
      ctx.strokeStyle = rp < 0.3 ? '#ffffff' : profile.color;
      ctx.lineWidth = Math.max(1, (1 - rp) * 3.8);
      ctx.beginPath();
      ctx.ellipse(originX, originY, r, r * 0.72, -0.18, 0, Math.PI * 2);
      ctx.stroke();

      if (t <= stopMs + 75) {
        const sp = t <= stopMs ? 1 : 1 - (t - stopMs) / 75;
        const arm = (16 + profile.shake * 2.2) * sp;
        ctx.globalAlpha = sp * 0.95;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = Math.max(1.2, 3.2 * sp);
        ctx.beginPath();
        ctx.moveTo(originX - arm, originY - arm * 0.35);
        ctx.lineTo(originX + arm, originY + arm * 0.35);
        ctx.moveTo(originX - arm * 0.35, originY + arm);
        ctx.lineTo(originX + arm * 0.35, originY - arm);
        ctx.stroke();
      }
    }

    // Burst sparks & pixel shards flying around the boss
    const count = Math.round(profile.particles * Math.min(1.2, power));
    const sec = (t <= stopMs ? 0.016 : 0.016 + post / 1000);
    for (let i = 0; i < count; i += 1) {
      const h1 = hash01(seedBase + i * 1.73);
      const h2 = hash01(seedBase + i * 3.19 + 17);
      const h3 = hash01(seedBase + i * 5.41 + 43);
      const life = 0.24 + h3 * 0.26;
      if (sec > life) continue;

      const u = sec / life;
      // Bias half the sparks backward along knockback (+X), half radial around the boss body
      const angle = profile.hitsBoss && i % 2 === 0
        ? (h1 - 0.5) * 1.65
        : h1 * Math.PI * 2;
      const speed = (68 + h2 * 165) * (0.85 + power * 0.2);
      const drag = 1 - u * 0.42;
      const spreadX = (h3 - 0.5) * 28;
      const spreadY = (h2 - 0.5) * 34;
      const px = originX + spreadX + Math.cos(angle) * speed * sec * drag;
      const py = originY + spreadY + Math.sin(angle) * speed * sec * drag + 140 * sec * sec;
      const alpha = Math.pow(1 - u, 1.35);

      if (i % 3 === 0) {
        // Fast directional spark streak
        const tailLen = (6 + h2 * 11) * (1 - u * 0.65);
        const vx = Math.cos(angle);
        const vy = Math.sin(angle);
        ctx.globalAlpha = alpha * 0.95;
        ctx.strokeStyle = u < 0.25 ? '#ffffff' : profile.color;
        ctx.lineWidth = Math.max(1, 2.2 * (1 - u * 0.5));
        ctx.beginPath();
        ctx.moveTo(px - vx * tailLen, py - vy * tailLen);
        ctx.lineTo(px, py);
        ctx.stroke();
      } else {
        // Crisp pixel-art spark / shard block
        const size = Math.max(1.5, Math.round((2.4 + h3 * 2.8) * (1 - u * 0.45)));
        ctx.globalAlpha = alpha * 0.95;
        ctx.fillStyle = u < 0.2 ? '#ffffff' : i % 2 === 0 ? profile.color : profile.accent;
        ctx.fillRect(Math.round(px - size / 2), Math.round(py - size / 2), size, size);
      }
    }
    ctx.restore();
  }
  ctx.restore();
}

function heroSprite(ctx, row, frame, x, y, width, height) {
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(assets.invoker, frame * 96, row * 128, 96, 128, x, y, width, height);
  ctx.restore();
}

function orbitPoint(angle, cx, cy, rx, ry, tilt, bobY) {
  const cosA = Math.cos(angle);
  const sinA = Math.sin(angle);
  const cosT = Math.cos(tilt);
  const sinT = Math.sin(tilt);
  const ex = cosA * rx;
  const ey = sinA * ry;
  const z = sinA;
  const depth = (z + 1) * 0.5;
  return {
    x: cx + ex * cosT - ey * sinT,
    y: cy + ex * sinT + ey * cosT + bobY,
    z,
    scale: 0.78 + depth * 0.34,
    alpha: 0.74 + depth * 0.26
  };
}

function drawOrbitTrail(ctx, style, angle, cx, cy, rx, ry, tilt, slot, now, baseRadius, pass, lengthFactor) {
  if (lengthFactor <= 0.04) return;
  const segments = 11;
  const arcSpan = 1.05 * lengthFactor;
  const step = arcSpan / segments;
  const points = [];
  for (let i = 0; i <= segments; i += 1) {
    const a = angle + i * step;
    const bob = Math.sin(now * 0.0028 - i * step * (0.0028 / 0.0022) + slot * 2.094) * (baseRadius * 0.32);
    points.push(orbitPoint(a, cx, cy, rx, ry, tilt, bob));
  }
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round';
  for (let i = 0; i < segments; i += 1) {
    const p0 = points[i];
    const p1 = points[i + 1];
    const midZ = (p0.z + p1.z) * 0.5;
    if ((pass === 'back' && midZ >= 0) || (pass === 'front' && midZ < 0)) continue;
    const t = i / segments;
    const fade = (1 - t) * (1 - t) * lengthFactor * p0.alpha;
    const width = baseRadius * p0.scale * (1 - t * 0.82);

    ctx.globalAlpha = fade * 0.65;
    ctx.strokeStyle = style.trailOuter;
    ctx.lineWidth = Math.max(1.2, width * 1.15);
    ctx.beginPath();
    ctx.moveTo(p0.x, p0.y);
    ctx.lineTo(p1.x, p1.y);
    ctx.stroke();

    ctx.globalAlpha = fade * 0.85;
    ctx.strokeStyle = style.trailHead;
    ctx.lineWidth = Math.max(0.7, width * 0.45);
    ctx.beginPath();
    ctx.moveTo(p0.x, p0.y);
    ctx.lineTo(p1.x, p1.y);
    ctx.stroke();

    // Subtle trailing elemental motes along the ribbon
    if (i > 0 && i % 3 === 0) {
      const motePhase = (now * 0.005 + slot * 3.1 + i * 1.7);
      const jitterX = Math.cos(motePhase) * (baseRadius * 0.45 * t);
      const jitterY = Math.sin(motePhase * 1.3) * (baseRadius * 0.45 * t);
      ctx.globalAlpha = fade * 0.8;
      ctx.fillStyle = style.accent;
      ctx.beginPath();
      ctx.arc(p1.x + jitterX, p1.y + jitterY, Math.max(0.8, baseRadius * 0.14 * (1 - t * 0.5)), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

function drawElementalOrb(ctx, id, x, y, radius, alpha, now, slot, pulseAge, invokeAge, animated, highlight) {
  const style = ORB_STYLES[id];
  if (!style) return;

  let popScale = 1;
  let flash = 0;
  if (animated && pulseAge >= 0 && pulseAge < 280) {
    const p = pulseAge / 280;
    popScale = p < 0.35 ? 0.55 + (p / 0.35) * 0.72 : 1.27 - ((p - 0.35) / 0.65) * 0.27;
    flash = Math.max(0, 1 - pulseAge / 190);
  }
  let invokeFlare = 0;
  if (animated && invokeAge >= 0 && invokeAge < 320) {
    invokeFlare = Math.sin((invokeAge / 320) * Math.PI);
  }

  const r = radius * popScale;
  const breath = animated ? 1 + Math.sin(now * 0.0055 + slot * 2.1) * 0.05 : 1;

  ctx.save();
  ctx.translate(x, y);

  // 1. Additive outer glow halo
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = alpha * (0.9 + invokeFlare * 0.35);
  const glowR = r * (2.35 + invokeFlare * 0.55) * breath;
  const bloom = ctx.createRadialGradient(0, 0, r * 0.18, 0, 0, glowR);
  bloom.addColorStop(0, style.glow);
  bloom.addColorStop(0.45, style.glowMid);
  bloom.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = bloom;
  ctx.beginPath();
  ctx.arc(0, 0, glowR, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // 2. Luminous 3D energy sphere body
  ctx.globalAlpha = alpha;
  const body = ctx.createRadialGradient(-r * 0.24, -r * 0.26, r * 0.08, 0, 0, r);
  body.addColorStop(0, style.core);
  body.addColorStop(0.38, style.inner);
  body.addColorStop(0.76, style.mid);
  body.addColorStop(1, style.deep);
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();

  // 3. Element-specific Dota 2 signature particle details
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = alpha * 0.9;
  const spin = animated ? now * 0.0035 + slot * 2.1 : slot * 1.4;
  if (id === 'i') {
    // Quas: swirling frost arcs + crisp ice crystal glints
    ctx.strokeStyle = style.accent;
    ctx.lineWidth = Math.max(1, r * 0.14);
    for (let k = 0; k < 2; k += 1) {
      const a0 = spin * (k === 0 ? 1 : -0.8) + k * Math.PI;
      ctx.beginPath();
      ctx.arc(0, 0, r * (1.28 + k * 0.14), a0, a0 + 1.05);
      ctx.stroke();
    }
    ctx.fillStyle = '#ffffff';
    for (let k = 0; k < 2; k += 1) {
      const ga = spin * 1.3 + k * 3.14;
      const gx = Math.cos(ga) * r * 1.25;
      const gy = Math.sin(ga) * r * 1.25;
      const gs = Math.max(1.6, r * 0.26);
      ctx.beginPath();
      ctx.moveTo(gx, gy - gs);
      ctx.lineTo(gx + gs * 0.55, gy);
      ctx.lineTo(gx, gy + gs);
      ctx.lineTo(gx - gs * 0.55, gy);
      ctx.closePath();
      ctx.fill();
    }
  } else if (id === 't') {
    // Wex: crackling electric micro-arcs snapping around the orb
    const tick = animated ? Math.floor(now / 65) + slot * 7 : slot * 5;
    ctx.strokeStyle = style.accent;
    ctx.lineWidth = Math.max(1, r * 0.14);
    ctx.lineJoin = 'round';
    for (let k = 0; k < 2; k += 1) {
      const seed = tick * 1.73 + k * 2.91;
      const a0 = (seed * 2.3) % (Math.PI * 2);
      ctx.beginPath();
      for (let s = 0; s <= 4; s += 1) {
        const a = a0 + s * 0.42;
        const jitter = ((Math.sin(seed * 7.1 + s * 4.3) + 1) * 0.5);
        const rr = r * (0.95 + jitter * 0.62);
        const px = Math.cos(a) * rr;
        const py = Math.sin(a) * rr;
        if (s === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
  } else if (id === 'f') {
    // Exort: flickering solar flares + rising ember sparks
    ctx.fillStyle = style.inner;
    for (let k = 0; k < 3; k += 1) {
      const phase = ((animated ? now * 0.0026 : 0.35) + k * 0.33 + slot * 0.21) % 1;
      const angle = -Math.PI * 0.5 + Math.sin(k * 2.4 + (animated ? now * 0.004 : 0)) * 0.75;
      const dist = r * (0.75 + phase * 1.15);
      const ex = Math.cos(angle) * dist * 0.65;
      const ey = Math.sin(angle) * dist - phase * r * 0.5;
      const er = Math.max(0.9, r * 0.22 * (1 - phase * 0.75));
      ctx.globalAlpha = alpha * (1 - phase) * 0.9;
      ctx.beginPath();
      ctx.arc(ex, ey, er, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = alpha * 0.75;
    ctx.strokeStyle = style.accent;
    ctx.lineWidth = Math.max(1, r * 0.14);
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.18, spin, spin + 1.35);
    ctx.stroke();
  }

  // Hot luminous core & invoke/summon flash
  const coreR = r * (0.48 + flash * 0.35 + invokeFlare * 0.2);
  ctx.globalAlpha = alpha * Math.min(1, 0.82 + flash * 0.4 + invokeFlare * 0.25);
  ctx.fillStyle = style.core;
  ctx.beginPath();
  ctx.arc(-r * 0.14, -r * 0.14, coreR, 0, Math.PI * 2);
  ctx.fill();

  // Summon shockwave ring
  if (animated && pulseAge >= 0 && pulseAge < 260) {
    const p = pulseAge / 260;
    ctx.globalAlpha = alpha * (1 - p) * 0.9;
    ctx.strokeStyle = style.core;
    ctx.lineWidth = Math.max(1, 2.2 * (1 - p));
    ctx.beginPath();
    ctx.arc(0, 0, r * (1.05 + p * 1.45), 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();

  // Tutorial highlight ring on oldest orb when queue is full
  if (highlight) {
    const pulse = animated ? 0.65 + 0.35 * Math.sin(now * 0.01) : 1;
    ctx.save();
    ctx.globalAlpha = pulse;
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(0, 0, r + 4.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  ctx.restore();
}

function drawInvokerWithOrbs(ctx, {
  orbs, orbSerial, orbPulse, invokeAt, heroX, heroY, heroWidth, heroHeight,
  row, frame, now, animated, highlightOldest
}) {
  const cx = heroX + heroWidth / 2;
  const cy = heroY + heroHeight * 0.44;
  const invokeAge = animated && invokeAt ? now - invokeAt : -1;
  const invokeSurge = invokeAge >= 0 && invokeAge < 320 ? Math.sin((invokeAge / 320) * Math.PI) : 0;
  const rx = heroWidth * 0.56 * (1 - invokeSurge * 0.11);
  const ry = heroHeight * 0.135 * (1 - invokeSurge * 0.11);
  const tilt = -0.13;
  const baseRadius = heroHeight * 0.064;
  const baseAngle = animated ? -now * 0.0022 : 0.42;

  const serial = orbSerial ?? orbs.length;
  const items = orbs.map((id, index) => {
    const slot = ((serial - orbs.length + index) % 3 + 3) % 3;
    const angle = baseAngle + slot * (Math.PI * 2 / 3);
    const bob = animated ? Math.sin(now * 0.0028 + slot * 2.094) * (baseRadius * 0.32) : 0;
    const pos = orbitPoint(angle, cx, cy, rx, ry, tilt, bob);
    const pulseAt = orbPulse?.[slot] || 0;
    const pulseAge = animated && pulseAt ? now - pulseAt : -1;
    const trailFactor = !animated ? 0 : (pulseAge >= 0 && pulseAge < 240 ? pulseAge / 240 : 1);
    return {
      id, index, slot, angle, pos, pulseAge, trailFactor,
      highlight: highlightOldest && index === 0
    };
  });

  // Subtle ambient elemental aura beneath Invoker's feet
  if (items.length > 0) {
    const dominant = ORB_STYLES[items[items.length - 1].id];
    if (dominant) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const footY = heroY + heroHeight * 0.88;
      const auraR = heroWidth * 0.48;
      ctx.translate(cx, footY);
      ctx.scale(1, 0.24);
      const aura = ctx.createRadialGradient(0, 0, 2, 0, 0, auraR);
      aura.addColorStop(0, dominant.ambient);
      aura.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(0, 0, auraR, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  // Pass 1: Back-half trails & back-half orbs (behind Invoker)
  if (animated) {
    for (const item of items) {
      drawOrbitTrail(ctx, ORB_STYLES[item.id], item.angle, cx, cy, rx, ry, tilt,
        item.slot, now, baseRadius, 'back', item.trailFactor);
    }
  }
  const backOrbs = items.filter(item => item.pos.z < 0).sort((a, b) => a.pos.z - b.pos.z);
  for (const item of backOrbs) {
    drawElementalOrb(ctx, item.id, item.pos.x, item.pos.y, baseRadius * item.pos.scale,
      item.pos.alpha, now, item.slot, item.pulseAge, invokeAge, animated, item.highlight);
  }

  // Pass 2: Invoker sprite
  if (assets.invoker) {
    heroSprite(ctx, row, frame, heroX, heroY, heroWidth, heroHeight);
  }

  // Pass 3: Front-half trails & front-half orbs (in front of Invoker)
  if (animated) {
    for (const item of items) {
      drawOrbitTrail(ctx, ORB_STYLES[item.id], item.angle, cx, cy, rx, ry, tilt,
        item.slot, now, baseRadius, 'front', item.trailFactor);
    }
  }
  const frontOrbs = items.filter(item => item.pos.z >= 0).sort((a, b) => a.pos.z - b.pos.z);
  for (const item of frontOrbs) {
    drawElementalOrb(ctx, item.id, item.pos.x, item.pos.y, baseRadius * item.pos.scale,
      item.pos.alpha, now, item.slot, item.pulseAge, invokeAge, animated, item.highlight);
  }
}

function home(ctx, game, { top, height, bottom, now }, hits) {
  const artY = Math.round(height * 0.34);
  if (game.cover && !assets.invoker) {
    ctx.save();
    ctx.globalAlpha = 0.74;
    ctx.drawImage(game.cover, 25, artY - 135, 340, 215);
    ctx.restore();
  }
  if (assets.invoker) {
    const animated = game.profile.settings.effects;
    const frame = animated ? Math.floor(now / 180) % 6 : 0;
    drawInvokerWithOrbs(ctx, {
      orbs: ['i', 't', 'f'], orbSerial: 3, orbPulse: null, invokeAt: 0,
      heroX: 120, heroY: artY - 100, heroWidth: 150, heroHeight: 200,
      row: 0, frame, now, animated, highlightOldest: false
    });
  }
  else mark(ctx, 'prism', 195, artY, 42, GOLD);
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

function spellEffect(ctx, feedback, now, arenaY, arenaH) {
  const age = effectPlayAge(feedback, now);
  if (age < 0 || age >= 600) return;
  const progress = age / 600;
  const spell = feedback.spell;
  const color = SPELLS[spell].color;
  const x = 274;
  const y = arenaY + Math.min(80, arenaH / 2);
  const fade = Math.min(1, (600 - age) / 120);

  ctx.save();
  ctx.beginPath();
  ctx.rect(18, arenaY + 1, 354, arenaH - 2);
  ctx.clip();
  ctx.globalAlpha = fade;
  const effect = assets[`effect_${spell}`];
  if (effect) {
    const selfTargeted = spell === 'mist' || spell === 'charge';
    const summoned = spell === 'ember';
    let centerX = selfTargeted ? 114 : summoned ? 185 : x;
    let centerY = y;
    if (spell === 'storm' || spell === 'prism') centerX = 145 + Math.min(progress / 0.65, 1) * 140;
    if (spell === 'meteor') {
      const travel = Math.min(progress / 0.6, 1);
      centerX = x + 55 * (1 - travel);
      centerY = y - 65 * (1 - travel);
    }
    const size = spell === 'wall' || spell === 'solar' ? 175 : 155;
    const frame = Math.min(7, Math.floor(progress * 8));
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(effect, (frame % 4) * 96, Math.floor(frame / 4) * 96, 96, 96,
      centerX - size / 2, centerY - size / 2, size, size);
    ctx.restore();
    return;
  }
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 3;
  ctx.lineCap = 'square';
  const ring = (cx, cy, rx, ry) => {
    ctx.beginPath();
    ctx.ellipse(cx, cy, Math.max(1, rx), Math.max(1, ry), 0, 0, Math.PI * 2);
    ctx.stroke();
  };
  const line = (...points) => {
    ctx.beginPath();
    ctx.moveTo(points[0], points[1]);
    for (let i = 2; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1]);
    ctx.stroke();
  };

  if (spell === 'frost') {
    for (let i = 0; i < 6; i += 1) {
      const angle = i * Math.PI / 3;
      const radius = 12 + 25 * progress;
      line(x, y, x + Math.cos(angle) * radius, y + Math.sin(angle) * radius);
    }
    ring(x, y, 10 + progress * 25, 10 + progress * 25);
  } else if (spell === 'mist') {
    for (let i = 0; i < 4; i += 1) {
      const shift = (progress * 55 + i * 17) % 65;
      line(x - 45 + shift, y - 25 + i * 15, x - 15 + shift, y - 25 + i * 15);
    }
    ring(x - 12 + progress * 25, y, 18 + progress * 10, 28);
  } else if (spell === 'wall') {
    for (let i = 0; i < 5; i += 1) {
      const height = Math.min(42, progress * 130) * (0.65 + (i % 2) * 0.35);
      ctx.fillRect(x - 48 + i * 20, y + 25 - height, 12, height);
    }
  } else if (spell === 'pulse') {
    ring(x, y, 8 + progress * 45, 8 + progress * 45);
    ring(x, y, 4 + progress * 28, 4 + progress * 28);
    for (let i = 0; i < 6; i += 1) {
      const angle = i * Math.PI / 3 + progress;
      line(x + Math.cos(angle) * 14, y + Math.sin(angle) * 14,
        x + Math.cos(angle + 0.35) * 28, y + Math.sin(angle + 0.35) * 28);
    }
  } else if (spell === 'storm') {
    for (let i = 0; i < 4; i += 1) {
      const width = 9 + i * 8;
      ring(x - 30 + progress * 55, y + 27 - i * 13, width, 4);
    }
  } else if (spell === 'charge') {
    const shift = progress * 35;
    line(x - 42 + shift, y + 30, x - 20 + shift, y + 1,
      x - 11 + shift, y + 13, x + 17 + shift, y - 25);
    line(x - 50 + shift, y + 12, x - 29 + shift, y - 8);
  } else if (spell === 'solar') {
    const width = 4 + Math.sin(progress * Math.PI) * 18;
    ctx.fillRect(x - width / 2, y - 65, width, 85);
    ring(x, y + 20, 10 + progress * 32, 5 + progress * 9);
  } else if (spell === 'ember') {
    for (let i = 0; i < 7; i += 1) {
      const angle = i * Math.PI * 2 / 7;
      const radius = 8 + progress * 35;
      ctx.fillRect(x + Math.cos(angle) * radius - 3, y + Math.sin(angle) * radius - 3, 6, 6);
    }
    ctx.fillRect(x - 12, y - 15, 24, 30);
    ctx.fillStyle = '#fff2ba';
    ctx.fillRect(x - 7, y - 8, 4, 4);
    ctx.fillRect(x + 3, y - 8, 4, 4);
  } else if (spell === 'meteor') {
    const travel = Math.min(progress * 1.5, 1);
    const mx = x + 45 * (1 - travel);
    const my = y - 55 * (1 - travel);
    line(mx + 35, my - 35, mx, my);
    ring(mx, my, 14, 14);
    ctx.fillRect(mx - 7, my - 7, 14, 14);
    if (travel === 1) ring(x, y + 10, (progress - 0.65) * 85, 8);
  } else if (spell === 'prism') {
    for (let i = 0; i < 3; i += 1) {
      const sx = 150 + progress * 120 - i * 23;
      line(sx, y - 28, sx + 16, y, sx, y + 28);
    }
  }
  ctx.restore();
}

function battle(ctx, game, { height, top, bottom, now }, hits, combat) {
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
  const animated = game.profile.settings.effects;
  const effects = activeEffects(game);
  const state = combat || computeCombatState(effects, now, animated);
  const visualNow = state.visualNow;
  const castAge = run.feedback ? effectPlayAge(run.feedback, now) : -1;
  const casting = animated && castAge >= 0 && castAge < 600;
  const frame = casting ? Math.min(4, Math.floor(castAge / 120))
    : animated ? Math.floor(visualNow / 180) % 6 : 0;
  const heroHeight = Math.min(147, arenaH - 28);
  const heroWidth = heroHeight * 0.75;
  drawInvokerWithOrbs(ctx, {
    orbs: run.orbs, orbSerial: run.orbSerial, orbPulse: run.orbPulse, invokeAt: run.invokeAt,
    heroX: 114 - heroWidth / 2, heroY: arenaY + 20, heroWidth, heroHeight,
    row: casting ? 1 : 0, frame, now: visualNow, animated,
    highlightOldest: guide?.step === 'orb' && run.orbs.length === 3
  });
  const bossHeight = Math.min(132, arenaH - 32);
  const bossWidth = bossHeight * (160 / 144);
  const bossBaseX = 274;
  const bossBaseY = arenaY + 28;
  const bossDrawCx = bossBaseX + state.bossKbX + state.bossTremorX;
  const bossDrawCy = bossBaseY + bossHeight * 0.5 - state.bossLiftY + state.bossTremorY;
  if (assets.boss) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(18, arenaY + 1, 354, arenaH - 2);
    ctx.clip();

    if (animated) {
      drawBossAmbientParticles(ctx, bossDrawCx, bossDrawCy, bossWidth, bossHeight, visualNow, 'back', state.bossHitColor, state.bossWhite);
    }

    // Ground shadow tracks boss knockback and shrinks slightly when knocked airborne
    const shadowScale = Math.max(0.65, 1 - state.bossLiftY / 55);
    ctx.save();
    ctx.fillStyle = 'rgba(7, 10, 19, 0.42)';
    ctx.beginPath();
    ctx.ellipse(bossDrawCx, bossBaseY + bossHeight * 0.91, bossWidth * 0.28 * shadowScale, 7 * shadowScale, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    const bossFrame = animated ? Math.floor(visualNow / 150) % 6 : 0;
    const pivotX = bossDrawCx;
    const pivotY = bossBaseY + bossHeight * 0.86 - state.bossLiftY + state.bossTremorY;
    ctx.save();
    ctx.translate(pivotX, pivotY);
    if (state.bossTilt) ctx.rotate(state.bossTilt);
    if (state.bossScaleX !== 1 || state.bossScaleY !== 1) ctx.scale(state.bossScaleX, state.bossScaleY);
    bossSprite(ctx, bossFrame, -bossWidth / 2, -bossHeight * 0.86, bossWidth, bossHeight, state.bossWhite, state.bossHitColor);
    ctx.restore();

    if (animated) {
      drawBossAmbientParticles(ctx, bossDrawCx, bossDrawCy, bossWidth, bossHeight, visualNow, 'front', state.bossHitColor, state.bossWhite);
    }
    ctx.restore();
  }
  if (animated) {
    for (const effect of effects) spellEffect(ctx, effect, now, arenaY, arenaH);
    if (effects.length) drawImpactParticles(ctx, effects, now, arenaY, arenaH, bossDrawCx, bossDrawCy);
  }
  text(ctx, '当前元素', 38, arenaY + 21, 12, MUTED, 'left', 650);
  for (let index = 0; index < 3; index += 1) {
    const sx = 104 + index * 22;
    const sy = arenaY + 21;
    const id = run.orbs[index];
    if (id) {
      orb(ctx, id, sx, sy, 8);
      if (index === 0 && guide?.step === 'orb' && run.orbs.length === 3) {
        ctx.save();
        ctx.strokeStyle = GOLD;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(sx, sy, 10.5, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    } else {
      ctx.save();
      ctx.fillStyle = '#171c29';
      ctx.strokeStyle = BORDER;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(sx, sy, 7.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }
  text(ctx, '技能（左旧右新）', 226, arenaY + 21, 12, MUTED, 'left', 650);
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
    ctx.save();
    if (highlight) {
      ctx.shadowColor = GOLD;
      ctx.shadowBlur = 10;
    }
    const btnBg = ctx.createLinearGradient(x, controlY, x, controlY + 72);
    btnBg.addColorStop(0, '#232b3e');
    btnBg.addColorStop(1, '#131825');
    roundPath(ctx, x, controlY, 79, 72, 11);
    ctx.fillStyle = btnBg;
    ctx.fill();
    ctx.shadowBlur = 0;

    ctx.save();
    roundPath(ctx, x + 1, controlY + 1, 77, 70, 10);
    ctx.clip();
    const btnGlow = ctx.createRadialGradient(x + 39.5, controlY + 24, 3, x + 39.5, controlY + 28, 44);
    btnGlow.addColorStop(0, `${element.color}38`);
    btnGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = btnGlow;
    ctx.fillRect(x, controlY, 79, 72);
    ctx.restore();

    roundPath(ctx, x + 0.5, controlY + 0.5, 78, 71, 11);
    ctx.strokeStyle = highlight ? GOLD : `${element.color}9e`;
    ctx.lineWidth = highlight ? 1.8 : 1.1;
    ctx.stroke();
    ctx.restore();

    orb(ctx, id, x + 39.5, controlY + 23, 15);
    text(ctx, `${element.name}  ${element.key}`, x + 39.5, controlY + 54, 14, element.color, 'center', 700);
    hits.push({ x, y: controlY, w: 79, h: 72, action: 'orb', value: id });
  });
  button(ctx, hits, { x: 284, y: controlY, w: 89, h: 72, label: assets.invoke ? '' : '祈唤', action: 'invoke',
    style: guide?.step === 'invoke' || run.orbs.length === 3 ? 'primary' : 'plain' });
  if (assets.invoke) {
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(assets.invoke, 313.5, controlY + 8, 30, 30);
    ctx.restore();
    text(ctx, '祈唤  R', 328.5, controlY + 54, 14,
      guide?.step === 'invoke' || run.orbs.length === 3 ? '#201a19' : INK, 'center', 700);
  }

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
  } else if (assets.invoker) {
    const frame = game.profile.settings.effects ? Math.min(3, Math.max(0, Math.floor((now - game.resultAt) / 180))) : 3;
    heroSprite(ctx, 2, frame, 162, y - 9, 66, 88);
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

module.exports = { W, paint, setAssets, computeCombatState };
