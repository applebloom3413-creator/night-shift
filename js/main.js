// main.js — boots the game: title screen, the frame loop, touch controls.
'use strict';

const G = { scene: 'loading', frame: 0, busy: false };

// ---------------------------------------------------------------- big creepy text

const bigCache = new Map();
function drawBig(str, x, y, color, scale, outline = '#000', drips = true) {
  const key = str + color + outline + drips;
  let cv = bigCache.get(key);
  if (!cv) {
    const w = textWidth(str) + 2, h = FONT_H + 6;
    cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    const c = cv.getContext('2d');
    drawText(c, str, 1, 1, outline, null);
    drawText(c, str, 0, 0, color, null);
    if (drips) {
      const img = c.getImageData(0, 0, w, h), d = img.data, r = seeded(str.length * 13);
      for (let x = 0; x < w; x++) {
        let low = -1;
        for (let y = 0; y < 9; y++) if (d[(y * w + x) * 4 + 3] && d[(y * w + x) * 4] > 120) low = y;
        if (low < 6 || r() > 0.3) continue;
        const len = 1 + Math.floor(r() * 4);
        for (let y = low + 1; y <= low + len && y < h; y++) { const i = (y * w + x) * 4; d[i] = 40; d[i + 1] = 30; d[i + 2] = 50; d[i + 3] = 255; }
      }
      c.putImageData(img, 0, 0);
    }
    bigCache.set(key, cv);
  }
  const w = cv.width * scale;
  ctx.drawImage(cv, Math.round(x === 'center' ? (W - w) / 2 : x), y, w, cv.height * scale);
}

// ---------------------------------------------------------------- title

const Title = { menu: null, i: 0, save: null };

function drawTitle() {
  ctx.fillStyle = '#05040a'; ctx.fillRect(0, 0, W, H);
  // the Weeper's face, barely there
  const flick = Math.sin(G.frame / 60) * 0.5 + 0.5, glitch = Math.random() < 0.015;
  ctx.globalAlpha = 0.22 + flick * 0.16 + (glitch ? 0.4 : 0);
  ctx.drawImage(ART.weeperFace, 80 + (glitch ? rand(-3, 3) : 0), 0);
  ctx.globalAlpha = 1;
  Light.lights = [{ x: 160, y: 40, r: 120, i: 0.4 + flick * 0.2, color: [200, 220, 255], flicker: 3 }];
  Light.ambient = 0.6;
  Light.draw(G.frame);
  drawBig('NIGHT SHIFT', 'center', 96, '#d8d4c8', 3, '#1a1420');
  centerText('The Company is hiring.', 134, '#e8c040');
  if (Title.menu) {
    Title.menu.forEach((o, i) => {
      const y = 150 + i * 12;
      centerText(o, y, i === Title.i ? '#f0e4c8' : '#5a5468');
      if (i === Title.i) { ctx.fillStyle = GOLD; const x = Math.round((W - textWidth(o)) / 2) - 10; for (let k = 0; k < 4; k++) ctx.fillRect(x + k, y + 1 + k, 1, 7 - k * 2); }
    });
  } else if (Math.floor(G.frame / 35) % 2 === 0) centerText('PRESS A TO CLOCK IN', 154, '#a89880');
  let best = 0;
  try { best = +(localStorage.getItem('night-shift-best') || 0); } catch (e) {}
  if (best) drawText(ctx, 'SHIFTS SURVIVED: ' + best, 6, 168, '#6a8a5a', '#000');
  Light.post(G.frame);
}

async function titleScreen() {
  G.scene = 'title';
  Title.menu = null;
  Audio.setMood('title', 1);
  await fadeIn(60);
  await waitPress('a', 'start');
  Audio.select();
  const save = loadSave();
  Title.menu = save && save.shift > 1 ? ['CONTINUE (SHIFT ' + save.shift + ')', 'NEW GAME'] : ['NEW GAME'];
  Title.i = 0;
  for (;;) {
    await nextFrame();
    if (Input.pressed.up || Input.pressed.down) { Title.i = (Title.i + 1) % Title.menu.length; Audio.blip(1.3); }
    if (Input.pressed.a || Input.pressed.start) break;
  }
  Audio.select();
  const cont = Title.menu[Title.i].startsWith('CONTINUE');
  await fadeOut(40);
  Shift.files = cont ? (save.files || []) : [];
  Shift.flags = {};
  startShift(cont ? save.shift : 1);
  G.scene = 'card';
  Audio.setMood('silent', 1);
  await fadeIn(30); await wait(130); await fadeOut(30);
  G.scene = 'play';
  Audio.setMood('facility', 3);
  await fadeIn(60);
  if (Shift.n === 1) await runScript(STORY.begin);
}

// ---------------------------------------------------------------- loop

function tick() {
  G.frame++;
  Input.poll();
  Audio.update();
  if (G.scene === 'play' && !G.paused) updatePlay();
  const waiting = frameWaiters;
  frameWaiters = [];
  for (const r of waiting) r();
}

function render() {
  switch (G.scene) {
    case 'title': drawTitle(); break;
    case 'card': drawShiftCard(); break;
    case 'play': drawPlay(); break;
    case 'scare': drawScare(); break;
    case 'caught': drawCaught(); break;
    case 'shiftdone': drawShiftDone(); break;
    case 'shiftfail': drawShiftFail(); break;
    default: ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
  }
  drawUI();
  if (Fade.amount > 0) {
    ctx.globalAlpha = Fade.amount; ctx.fillStyle = Fade.color; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1;
  }
  dctx.imageSmoothingEnabled = false;
  dctx.drawImage(screen, 0, 0, display.width, display.height);
  if (runBtn.classList.contains('lit') !== !!Play.run) runBtn.classList.toggle('lit', !!Play.run);
  if (lightBtn.classList.contains('lit') !== !!Play.torch) lightBtn.classList.toggle('lit', !!Play.torch);
}

let last = 0, acc = 0;
const STEP = 1000 / 60;
function loop(ts) {
  if (!last) last = ts;
  acc += Math.min(100, ts - last);
  last = ts;
  let n = 0;
  while (acc >= STEP - 1 && n < 2) { tick(); acc -= STEP; n++; }
  if (acc < 0) acc = 0;
  render();
  requestAnimationFrame(loop);
}

// ---------------------------------------------------------------- display + controls

const display = document.getElementById('display');
const dctx = display.getContext('2d');

function fitDisplay() {
  const box = document.getElementById('screen-wrap').getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  const fit = Math.min(box.width * dpr / W, box.height * dpr / H);
  const scale = fit >= 3 ? Math.floor(fit) : Math.max(1, fit);
  display.width = Math.round(W * scale); display.height = Math.round(H * scale);
  display.style.width = (display.width / dpr) + 'px';
  display.style.height = (display.height / dpr) + 'px';
}

function bindButton(el, btn) {
  const up = () => { Input.up(btn); el.classList.remove('on'); };
  el.addEventListener('pointerdown', e => {
    e.preventDefault();
    // register the press first; capturing the finger is nice-to-have and can fail on a quick tap
    Input.down(btn); el.classList.add('on');
    try { el.setPointerCapture(e.pointerId); } catch (err) {}
  });
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
  el.addEventListener('lostpointercapture', up);
}

// the d-pad does diagonals too: your thumb's angle from the middle picks one of 8 directions
const DPAD_DIRS = [['right'], ['down', 'right'], ['down'], ['down', 'left'], ['left'], ['up', 'left'], ['up'], ['up', 'right']];
function bindDpad(el) {
  let cur = [];
  const set = dirs => {
    for (const d of cur) if (!dirs.includes(d)) Input.up(d);
    for (const d of dirs) if (!cur.includes(d)) Input.down(d);
    cur = dirs;
    el.dataset.dir = dirs.join(' ');
  };
  const fromEvent = e => {
    const r = el.getBoundingClientRect();
    const x = e.clientX - (r.left + r.width / 2), y = e.clientY - (r.top + r.height / 2);
    if (Math.hypot(x, y) < r.width * 0.1) return cur;
    return DPAD_DIRS[(Math.round(Math.atan2(y, x) / (Math.PI / 4)) + 8) % 8];
  };
  el.addEventListener('pointerdown', e => { e.preventDefault(); set(fromEvent(e)); try { el.setPointerCapture(e.pointerId); } catch (err) {} });
  el.addEventListener('pointermove', e => { if (cur.length) set(fromEvent(e)); });
  const end = () => set([]);
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);
  el.addEventListener('lostpointercapture', end);
}

// a thumbstick: the knob follows your thumb. The WALK stick also works like a d-pad in menus.
function bindStick(el, k) {
  const knob = el.querySelector('.knob');
  let id = null, cur = [];
  const dirs = list => {
    for (const d of cur) if (!list.includes(d)) Input.up(d);
    for (const d of list) if (!cur.includes(d)) Input.down(d);
    cur = list;
  };
  const set = (x, y) => {
    Input.touch[k + 'x'] = x; Input.touch[k + 'y'] = y;
    knob.style.transform = `translate(${x * 46}px, ${y * 46}px)`;
    if (k === 'm') dirs([y < -0.5 && 'up', y > 0.5 && 'down', x < -0.5 && 'left', x > 0.5 && 'right'].filter(Boolean));
  };
  const move = e => {
    const r = el.getBoundingClientRect(), rad = r.width / 2 * 0.62;
    let x = (e.clientX - r.left - r.width / 2) / rad, y = (e.clientY - r.top - r.height / 2) / rad;
    const len = Math.hypot(x, y);
    if (len > 1) { x /= len; y /= len; }
    if (len < 0.12) x = y = 0;
    set(x, y);
  };
  el.addEventListener('pointerdown', e => {
    e.preventDefault();
    if (id !== null) return;
    id = e.pointerId; el.classList.add('on'); Audio.unlock();
    try { el.setPointerCapture(id); } catch (err) {}
    move(e);
  });
  el.addEventListener('pointermove', e => { if (e.pointerId === id) move(e); });
  const end = e => { if (e.pointerId !== id) return; id = null; el.classList.remove('on'); set(0, 0); };
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);
  el.addEventListener('lostpointercapture', end);
}

// first person walks with one stick and looks with the other; top-down keeps its d-pad
for (const sel of FPMODE ? ['#dpad'] : ['#stick-move', '#stick-look']) document.querySelector(sel).remove();
document.querySelectorAll('[data-btn]').forEach(el => bindButton(el, el.dataset.btn));
if (FPMODE) { bindStick(document.getElementById('stick-move'), 'm'); bindStick(document.getElementById('stick-look'), 'l'); }
else bindDpad(document.getElementById('dpad'));
const runBtn = document.getElementById('btn-run'), lightBtn = document.getElementById('btn-light');
// tapping the game picture itself counts as pressing A (first person: fp.js also lets you drag it to look)
if (!FPMODE) bindButton(document.getElementById('screen-wrap'), 'a');
// silence when the game is hidden, so nothing follows you out of the app
document.addEventListener('visibilitychange', () => { if (document.hidden) Audio.pause(); else Audio.resume(); });
addEventListener('pagehide', () => Audio.pause());
document.addEventListener('gesturestart', e => e.preventDefault());
document.addEventListener('dblclick', e => e.preventDefault());

// ---------------------------------------------------------------- tablet layout + SETUP

// on a touch screen, the picture and every button are placed by hand (and you can move them).
// Positions are fractions of the screen, kept separately for sideways and standing up.
const TOUCH = matchMedia('(pointer: coarse)').matches || /[?&]touch\b/.test(location.search);
const SETUP_KEY = 'night-shift-setup-' + (FPMODE ? 'fp' : 'td');
const LOOK_SPEEDS = [0.5, 0.7, 1, 1.35, 1.8];
const SETUP_DEFAULT = { screen: FPMODE ? 1 : 0.6, size: 1, fade: FPMODE ? 0.3 : 0, look: 3, pos: { land: {}, port: {} } };
const HOME = FPMODE ? {
  land: { move: [0.12, 0.72], look: [0.88, 0.72], a: [0.91, 0.38], b: [0.79, 0.46], run: [0.12, 0.42], light: [0.8, 0.24], start: [0.42, 0.05], setup: [0.58, 0.05] },
  port: { move: [0.22, 0.78], look: [0.78, 0.78], a: [0.85, 0.56], b: [0.68, 0.6], run: [0.22, 0.58], light: [0.72, 0.46], start: [0.4, 0.95], setup: [0.6, 0.95] },
} : {
  land: { move: [0.1, 0.6], a: [0.92, 0.48], b: [0.84, 0.6], run: [0.91, 0.76], light: [0.82, 0.36], start: [0.42, 0.05], setup: [0.58, 0.05] },
  port: { move: [0.24, 0.72], a: [0.84, 0.64], b: [0.68, 0.74], run: [0.82, 0.86], light: [0.66, 0.6], start: [0.4, 0.94], setup: [0.6, 0.94] },
};
let SET = loadSetup();

function loadSetup() {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(SETUP_KEY)); } catch (e) {}
  const out = JSON.parse(JSON.stringify(SETUP_DEFAULT));
  if (saved) { Object.assign(out, saved); out.pos = Object.assign({ land: {}, port: {} }, saved.pos); }
  return out;
}
function saveSetup() { try { localStorage.setItem(SETUP_KEY, JSON.stringify(SET)); } catch (e) {} }

const orient = () => innerWidth > innerHeight ? 'land' : 'port';
const ctlPos = id => SET.pos[orient()][id] || HOME[orient()][id];

function layout() {
  if (FPMODE) FP.lookSpeed = LOOK_SPEEDS[SET.look - 1];
  if (!TOUCH) return fitDisplay();
  const vw = innerWidth, vh = innerHeight, land = orient() === 'land';
  // the picture: centred when sideways, at the top when standing up
  const w = Math.round((land ? Math.min(vw, vh * 16 / 9) : vw) * SET.screen), h = Math.round(w * 9 / 16);
  const wrap = document.getElementById('screen-wrap');
  Object.assign(wrap.style, { width: w + 'px', height: h + 'px', left: Math.round((vw - w) / 2) + 'px', top: (land ? Math.round((vh - h) / 2) : 22) + 'px' });
  fitDisplay();
  // the buttons: bigger on bigger screens, then however big you like them
  const s = clamp(Math.min(vw, vh) / 600, 0.75, 1.35) * SET.size;
  document.querySelectorAll('#controls > .ctl').forEach(el => {
    const [fx, fy] = ctlPos(el.dataset.id);
    el.style.left = Math.round(fx * vw) + 'px'; el.style.top = Math.round(fy * vh) + 'px';
    el.style.setProperty('--s', s.toFixed(3));
    el.style.setProperty('--op', String(1 - SET.fade));
  });
}

// the menu
const setupEl = document.getElementById('setup'), editBar = document.getElementById('edit-bar');
const STEPS = {
  screen: [0.5, 1, 0.05, v => Math.round(v * 100) + '%'],
  size: [0.6, 1.6, 0.1, v => Math.round(v * 100) + '%'],
  fade: [0, 0.75, 0.15, v => Math.round(v * 100) + '%'],
  look: [1, 5, 1, v => String(v)],
};
function showSetupValues() {
  for (const k in STEPS) document.getElementById('v-' + k).textContent = STEPS[k][3](SET[k]);
}
function releaseAll() {
  for (const b of BUTTONS) Input.up(b);
  for (const k in Input.touch) Input.touch[k] = 0;
  document.querySelectorAll('.on').forEach(el => el.classList.remove('on'));
}
function openSetup() {
  releaseAll();
  G.paused = true;
  showSetupValues();
  setupEl.hidden = false;
}
function closeSetup() { setupEl.hidden = true; G.paused = false; saveSetup(); }

setupEl.querySelectorAll('[data-set]').forEach(btn => btn.addEventListener('click', () => {
  const k = btn.dataset.set, [lo, hi, step] = STEPS[k];
  SET[k] = Math.round(clamp(SET[k] + step * +btn.dataset.d, lo, hi) * 100) / 100;
  showSetupValues(); layout(); Audio.blip(1.1);
}));
document.getElementById('row-look').hidden = !FPMODE;
document.getElementById('s-done').addEventListener('click', closeSetup);
document.getElementById('s-swap').addEventListener('click', () => {
  // mirror every button left-to-right (for lefties, or just because)
  const o = orient();
  for (const id in HOME[o]) { const [x, y] = ctlPos(id); SET.pos[o][id] = [1 - x, y]; }
  layout(); Audio.blip(1.1);
});
document.getElementById('s-reset').addEventListener('click', () => {
  SET = JSON.parse(JSON.stringify(SETUP_DEFAULT));
  showSetupValues(); layout(); Audio.blip(0.9);
});
document.getElementById('s-move').addEventListener('click', () => {
  setupEl.hidden = true; editBar.hidden = false; document.body.classList.add('editing');
});
document.getElementById('e-done').addEventListener('click', () => {
  editBar.hidden = true; document.body.classList.remove('editing'); closeSetup();
});
document.getElementById('btn-setup').addEventListener('pointerup', () => { if (!document.body.classList.contains('editing')) openSetup(); });

// dragging buttons around: while editing, a touch on a button moves it instead of pressing it
(() => {
  const controls = document.getElementById('controls');
  let drag = null;
  controls.addEventListener('pointerdown', e => {
    if (!document.body.classList.contains('editing')) return;
    const el = e.target.closest('.ctl');
    if (!el) return;
    e.stopPropagation(); e.preventDefault();
    drag = { el, id: e.pointerId, dx: parseFloat(el.style.left) - e.clientX, dy: parseFloat(el.style.top) - e.clientY };
    el.classList.add('dragging');
    try { el.setPointerCapture(e.pointerId); } catch (err) {}
  }, true);
  addEventListener('pointermove', e => {
    if (!drag || e.pointerId !== drag.id) return;
    const x = clamp(e.clientX + drag.dx, 20, innerWidth - 20), y = clamp(e.clientY + drag.dy, 20, innerHeight - 20);
    drag.el.style.left = x + 'px'; drag.el.style.top = y + 'px';
  });
  const drop = e => {
    if (!drag || e.pointerId !== drag.id) return;
    SET.pos[orient()][drag.el.dataset.id] = [parseFloat(drag.el.style.left) / innerWidth, parseFloat(drag.el.style.top) / innerHeight];
    drag.el.classList.remove('dragging');
    drag = null;
  };
  addEventListener('pointerup', drop, true);
  addEventListener('pointercancel', drop, true);
})();

if (TOUCH) document.body.classList.add('touch');
addEventListener('resize', layout);
addEventListener('orientationchange', () => setTimeout(layout, 250));

// ---------------------------------------------------------------- go!

(() => {
  Light.init();
  layout();
  Fade.amount = 1;
  buildArt();
  requestAnimationFrame(loop);
  titleScreen();
})();
