// play.js — your shift: walking around in the dark with a flashlight, carrying
// parts, taking the stairs, falling through rotten floors, fixing the elevator.
'use strict';

const MINUTE = 90;                    // frames per in-game minute: a whole 12-6 AM shift is 9 real minutes
const SHIFT_END = 6 * 60;
const WALK = 1.15, TIPTOE = 0.55, RUN = 1.9, HEAVY_SLOW = 0.7;
const BAG_SIZE = 6;                   // small parts ride in your bag; a heavy one takes both hands
const FPMODE = /[?&]fp\b/.test(location.search);   // the first-person test (fp.js)

let FAC = null;                       // this shift's facility (from genFacility)
const Shift = { n: 1, time: 0, need: {}, done: {}, items: [], files: [], fixed: false, said: {}, flags: {} };
const Play = {
  floor: 0, cam: { x: 0, y: 0 },
  p: { x: 0, y: 0, dir: 'down', fx: 0, fy: 1, ang: Math.PI / 2, pitch: -0.2, moving: false, sneak: false, running: false, anim: 0, stepT: 0 },
  carry: [], battery: 100, drain: 1, eaten: false, torch: true, stamina: 100, run: false,
  target: null, shake: 0, banner: 0, pop: null, intercom: null, clip: false, creakT: 0, ambT: 300,
};

const floorNow = () => FAC.floors[Play.floor];
const heavyHands = () => Play.carry.some(k => PARTS[k].heavy);
const bagCount = () => Play.carry.filter(k => !PARTS[k].heavy).length;

// ---------------------------------------------------------------- places

function elevatorSpot() { const o = cellOrigin(FAC.elevCell[0], FAC.elevCell[1]); return { x: (o.x + 4) * TS, y: (o.y + 1) * TS + 10 }; }
function stairSpot(which) {        // just in front of the stairs going 'U'p or 'D'own
  const o = cellOrigin(FAC.stairCell[0], FAC.stairCell[1]), tx = which === 'U' ? o.x + 1 : o.x + 7;
  return { x: tx * TS + 8, y: (o.y + 1) * TS + 12 };
}

function goTo(floor, x, y) {
  Play.floor = floor;
  Object.assign(Play.p, { x, y, moving: false });
  snapCamera();
  markSeen();
  Audio.setMood(floor === 2 ? 'deep' : 'facility', 2);
  Play.banner = 150;
  if (typeof weeperArrive === 'function') weeperArrive();
}

function markSeen() {
  const p = Play.p, c = cellAt(Math.floor(p.x / TS), Math.floor(p.y / TS));
  floorNow().cells[c.cy][c.cx].seen = true;
}

function snapCamera() {
  const p = Play.p;
  Play.cam.x = clamp(p.x - W / 2, 0, MW * TS - W);
  Play.cam.y = clamp(p.y - 10 - H / 2, 0, MH * TS - H);
}

// floating words over your head ("*creak*")
function pop(text, color = '#e8e4f0') { Play.pop = { text, color, t: 70 }; }

// the Company talks to you over the speakers (doesn't pause the game)
function intercom(text) { Audio.chime(); Play.intercom = { text, shown: 0, t: 0 }; }

// ---------------------------------------------------------------- moving

function boxBlocked(f, x, y) {
  return solidPx(f, x - 4, y - 4) || solidPx(f, x + 4, y - 4) || solidPx(f, x - 4, y) || solidPx(f, x + 4, y);
}

function movePlayer() {
  if (FPMODE) return moveFP();
  const p = Play.p, f = floorNow();
  let dx = (Input.held.right ? 1 : 0) - (Input.held.left ? 1 : 0);
  let dy = (Input.held.down ? 1 : 0) - (Input.held.up ? 1 : 0);
  p.sneak = !!Input.held.b;
  p.moving = !!(dx || dy);
  let sp = runSpeed();
  if (p.moving) {
    const len = Math.hypot(dx, dy); dx /= len; dy /= len;
    p.fx = dx; p.fy = dy;
    if (Math.abs(dx) > Math.abs(dy) + 0.01) p.dir = dx < 0 ? 'left' : 'right';
    else if (dy) p.dir = dy < 0 ? 'up' : 'down';
    const nx = p.x + dx * sp, ny = p.y + dy * sp;
    if (!boxBlocked(f, nx, p.y)) p.x = nx;
    else if (!dy) { for (const s of [1, -1]) if (!boxBlocked(f, nx, p.y + s * 3)) { p.y += s * 0.8; break; } }
    if (!boxBlocked(f, p.x, ny)) p.y = ny;
    else if (!dx) { for (const s of [1, -1]) if (!boxBlocked(f, p.x + s * 3, ny)) { p.x += s * 0.8; break; } }
    p.anim += sp;
    p.stepT -= sp;
    if (p.stepT <= 0) {
      p.stepT = 14;
      Audio.step(p.anim % 28 < 14, stepVolume());
      if (heavyHands() && Math.random() < 0.3) Audio.clank(0.04);
    }
    markSeen();
  }
  const target = Math.atan2(p.fy, p.fx);
  const diff = ((target - p.ang) % TAU + TAU * 1.5) % TAU - Math.PI;
  p.ang += diff * 0.25;
  checkFloorUnderFeet();
}

// RUN switches running on (tap it again, stand still, or tiptoe to stop). Running wears you out,
// it's loud, and rotten floors really don't like it.
function runSpeed() {
  const p = Play.p;
  if (Input.pressed.run) {
    if (heavyHands()) { Audio.buzz(); pop("Too heavy to run!", '#d8c8a0'); }
    else { Play.run = !Play.run; Play.stillT = 0; Audio.blip(Play.run ? 1.4 : 1.0); }
  }
  if (p.sneak || heavyHands()) Play.run = false;
  if (!p.moving) { if ((Play.stillT = (Play.stillT || 0) + 1) > 60) Play.run = false; } else Play.stillT = 0;
  p.running = Play.run && p.moving && Play.stamina > 0;
  if (p.running) { Play.stamina = Math.max(0, Play.stamina - 0.22); if (!Play.stamina) { Play.run = false; pop('*huff* *puff*', '#d8c8a0'); } }
  else Play.stamina = Math.min(100, Play.stamina + (p.moving ? 0.12 : 0.25));
  const sp = p.sneak ? TIPTOE : p.running ? RUN : WALK;
  return heavyHands() ? sp * HEAVY_SLOW : sp;
}
const stepVolume = () => Play.p.sneak ? 0.012 : Play.p.running ? 0.11 : heavyHands() ? 0.1 : 0.06;

// rotten floors: walking on them normally (or carrying anything heavy) makes them give way
function checkFloorUnderFeet() {
  const p = Play.p, f = floorNow();
  const tx = Math.floor(p.x / TS), ty = Math.floor((p.y - 2) / TS), t = tileOf(f, tx, ty);
  if (t === 'h') { runScript(fallDown); return; }
  if (t !== 'c') return;
  const k = tx + ',' + ty;
  const add = heavyHands() ? 3 : (p.sneak || !p.moving) ? 0 : p.running ? 2 : 1;
  const s = (f.stress.get(k) || 0) + add;
  f.stress.set(k, s);
  if (add && --Play.creakT <= 0) { Audio.creakFloor(); pop('*creak*', '#d8c8a0'); Play.creakT = 30; }
  if (s > 40) { breakFloor(f, tx, ty); runScript(fallDown); }
}

// the whole cracked patch collapses
function breakFloor(f, tx, ty) {
  const q = [[tx, ty]];
  f.g[ty][tx] = 'h';
  while (q.length) {
    const [x, y] = q.pop();
    repaintTile(f, x, y);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (tileOf(f, x + dx, y + dy) === 'c') { f.g[y + dy][x + dx] = 'h'; q.push([x + dx, y + dy]); }
  }
  // the items on that patch go down too
  for (const it of Shift.items) if (it.floor === f.level && tileOf(f, Math.floor(it.x / TS), Math.floor(it.y / TS)) === 'h') it.floor++;
}

async function fallDown() {
  const p = Play.p;
  Audio.crash(); Play.shake = 20;
  await fadeOut(14);
  // land on the floor below, on open ground
  const below = FAC.floors[Play.floor + 1];
  let x = p.x, y = p.y;
  if (boxBlocked(below, x, y)) {
    const t = tileCenter(Math.floor(x / TS), Math.floor(y / TS));
    x = t.x; y = t.y;
  }
  goTo(Play.floor + 1, x, y);
  await fadeIn(14);
  Audio.thud(); Play.shake = 14;
  if (!Shift.flags.fell) {
    Shift.flags.fell = true;
    await say('you', 'OW! I fell right through the floor!');
    await say('info', 'Cracked floors break if you walk on them, or carry something HEAVY. Hold B to tiptoe across.');
    await say('info', 'Holes can be shortcuts, too. You can even drop things down them on purpose!');
  }
}

// ---------------------------------------------------------------- things to use

function findTarget() {
  const p = Play.p, f = floorNow();
  const lift = FPMODE ? 0 : 5;           // top-down, your hands are a little above your feet
  const reach = FPMODE ? 20 : 10;        // in first person you reach for things you can see, a step ahead
  const rx = p.x + p.fx * reach, ry = p.y - lift + p.fy * reach;
  let best = null, bd = FPMODE ? 16 : 14;
  for (const it of Shift.items) {
    if (it.floor !== Play.floor) continue;
    const d = Math.hypot(it.x - rx, it.y - ry);
    if (d < bd) { bd = d; best = { kind: 'item', item: it, label: 'Pick up ' + PARTS[it.kind].name }; }
  }
  if (best) return best;
  for (const [ax, ay] of [[rx, ry], [p.x + p.fx * 15, p.y - lift - 1 + p.fy * 15]]) {
    const tx = Math.floor(ax / TS), ty = Math.floor(ay / TS), t = tileOf(f, tx, ty);
    if (t === 'D') return { kind: 'down', label: 'Go downstairs' };
    if (t === 'U') return { kind: 'up', label: 'Go upstairs' };
    if (t === 'P') return { kind: 'panel', label: 'Elevator panel' };
    if (t === 'V') return { kind: 'elevator', label: Shift.fixed ? 'Ride the elevator up' : 'Elevator' };
  }
  const heavy = Play.carry.find(k => PARTS[k].heavy);
  if (heavy) return { kind: 'drop', label: 'Drop ' + PARTS[heavy].name, quiet: true };
  return null;
}

async function pressA() {
  const t = Play.target;
  if (!t) return;
  switch (t.kind) {
    case 'item': await pickUp(t.item); break;
    case 'drop': dropItem(); break;
    case 'down': await useStairs(1); break;
    case 'up': await useStairs(-1); break;
    case 'panel': await usePanel(); break;
    case 'elevator':
      if (Shift.fixed) await STORY.rideUp();
      else { Audio.clank(0.06); await say('info', "The elevator doors won't open. It's dead. Use the PANEL next to it to fix it."); }
      break;
  }
}

async function pickUp(it) {
  if (it.kind === 'battery') {
    Shift.items.splice(Shift.items.indexOf(it), 1);
    Play.battery = Math.min(100, Play.battery + 50);
    Audio.pickup(); pop('+BATTERY', '#7aff8a');
    return;
  }
  if (it.kind === 'file') {
    Shift.items.splice(Shift.items.indexOf(it), 1);
    Audio.pickup();
    if (!Shift.files.includes(it.file)) Shift.files.push(it.file);
    await readNote(FILES[it.file]);
    return;
  }
  const heavy = PARTS[it.kind].heavy;
  if (heavy && heavyHands()) { Audio.buzz(); await say('you', "My hands are full with this heavy thing. I'd better drop it first."); return; }
  if (!heavy && bagCount() >= BAG_SIZE) { Audio.buzz(); await say('you', "My bag's full! Time to take this stuff to the elevator."); return; }
  Shift.items.splice(Shift.items.indexOf(it), 1);
  Play.carry.push(it.kind);
  Audio.pickup(); pop('+' + PARTS[it.kind].name, '#f0e4c8');
  if (!heavy && !Shift.flags.bagTip) {
    Shift.flags.bagTip = true;
    await say('info', `Small parts go in your BAG (it holds ${BAG_SIZE}). Heavy ones take both hands, but your bag comes too.`);
  }
  if (heavy && !Shift.flags.heavyTip) {
    Shift.flags.heavyTip = true;
    await say('info', "It's HEAVY! You'll walk slower, and cracked floors will break under you, even if you tiptoe.");
  }
}

function dropItem() {
  const i = Play.carry.findIndex(k => PARTS[k].heavy);
  if (i < 0) return;
  const p = Play.p, f = floorNow(), kind = Play.carry.splice(i, 1)[0];
  let x = p.x + p.fx * 12, y = p.y + p.fy * 12;
  if (solidPx(f, x, y)) { x = p.x; y = p.y; }
  const it = { kind, floor: Play.floor, x, y };
  Shift.items.push(it);
  Audio.thud();
  if (tileOf(f, Math.floor(x / TS), Math.floor(y / TS)) === 'h' && Play.floor < FLOOR_COUNT - 1) {
    it.floor++;
    pop('It fell down the hole!', '#d8c8a0');
  }
}

async function useStairs(dir) {
  Audio.step(0); await fadeOut(16);
  const s = stairSpot(dir > 0 ? 'U' : 'D');
  goTo(Play.floor + dir, s.x, s.y);
  Audio.step(1);
  await fadeIn(16);
}

async function usePanel() {
  Audio.click();
  if (Shift.fixed) { await say('info', 'The panel glows green. The elevator is ready to go!'); return; }
  // put in everything you're carrying that the elevator still needs
  let put = 0;
  for (let i = Play.carry.length - 1; i >= 0; i--) {
    const k = Play.carry[i];
    if ((Shift.need[k] || 0) > (Shift.done[k] || 0)) { Shift.done[k] = (Shift.done[k] || 0) + 1; Play.carry.splice(i, 1); put++; Audio.install(); await wait(20); }
  }
  if (put) await say('info', `You install ${put === 1 ? 'the part' : put + ' parts'}.`);
  const left = Object.keys(Shift.need).filter(k => Shift.done[k] < Shift.need[k]);
  if (!left.length) {
    Shift.fixed = true;
    Audio.powerUp(); await wait(60); Audio.ding(); Play.shake = 8;
    await say('info', 'The elevator rumbles to life. The doors slide open. IT WORKS!');
    await say('you', "Let's get out of here!");
    return;
  }
  await say('info', 'ELEVATOR STILL NEEDS: ' + left.map(k => `${Shift.need[k] - Shift.done[k]} ${PARTS[k].name}`).join(', ') + '.');
  if (!put && !Play.carry.length) await say('info', 'Press START to see your work order and a map.');
}

// ---------------------------------------------------------------- each frame

function clockText(t = Shift.time) {
  const mins = Math.floor(t / MINUTE), h = Math.floor(mins / 60), m = mins % 60;
  return `${h === 0 ? 12 : h}:${String(m).padStart(2, '0')} AM`;
}

function updatePlay() {
  if (Play.clip) { updateClipboard(); return; }
  if (!G.busy) {
    movePlayer();
    Play.target = findTarget();
    if (Input.pressed.a) runScript(pressA);
    if (Input.pressed.start) { Play.clip = true; Play.clipFile = 0; Audio.blip(1.2); }
    if (Input.pressed.light) toggleTorch();
    // the clock only runs while you can move
    Shift.time++;
    checkIntercom();
    if (Shift.time >= SHIFT_END * MINUTE) runScript(STORY.timeUp);
  } else Play.target = null;
  updateWeeper();
  // the flashlight eats battery, faster with the Weeper near. It eats it even with the light off
  // (nobody knows how), so a battery going down in the dark means it's close.
  Play.eaten = Play.drain > 1;
  if (Play.torch) Play.battery = Math.max(0, Play.battery - 0.0062 * Play.drain);
  else if (Play.eaten) Play.battery = Math.max(0, Play.battery - 0.0062 * Play.drain * 0.6);
  Play.drain = 1;
  if (Play.shake > 0) Play.shake--;
  if (Play.banner > 0) Play.banner--;
  if (Play.pop && --Play.pop.t <= 0) Play.pop = null;
  if (Play.intercom) { const ic = Play.intercom; ic.t++; if (ic.shown < ic.text.length && ic.t % 2 === 0) ic.shown++; if (ic.t > ic.text.length * 2 + 300) Play.intercom = null; }
  const p = Play.p, cam = Play.cam;
  cam.x = lerp(cam.x, clamp(p.x - W / 2, 0, MW * TS - W), 0.15);
  cam.y = lerp(cam.y, clamp(p.y - 10 - H / 2, 0, MH * TS - H), 0.15);
  // drips, clanks, distant groans
  if (--Play.ambT <= 0) {
    Play.ambT = rand(120, 500);
    const r = Math.random();
    if (r < 0.5) Audio.drip(0.02 + Math.random() * 0.03);
    else if (r < 0.75) Audio.clank(0.02 + Math.random() * 0.04);
    else Audio.creak();
  }
}

// ---------------------------------------------------------------- drawing

function drawSprite(img, x, y, ox, oy) { ctx.drawImage(img, Math.round(x - ox), Math.round(y - oy)); }

// Y (or F) switches the flashlight off to save battery, and back on again
function toggleTorch() {
  Play.torch = !Play.torch;
  Audio.click(); Audio.tone(Play.torch ? 520 : 300, 0.05, 'square', 0.02);
  if (Play.torch && Play.battery <= 0) pop('*click click* ...dead.', '#d8c8a0');
  if (!Play.torch && !Shift.flags.torchTip) {
    Shift.flags.torchTip = true;
    runScript(async () => { await say('info', "Light off! Your battery lasts longer... but now things can sneak up on you. Listen for crying, and watch your battery."); });
  }
}

function flashlightOn() { return Play.torch && Play.battery > 0 && !(Play.battery < 15 && Math.random() < 0.15) && !(Play.drain > 1 && Math.random() < 0.1); }

function drawPlay() {
  if (FPMODE) return drawPlayFP();
  const p = Play.p, f = floorNow();
  let ox = Math.round(Play.cam.x), oy = Math.round(Play.cam.y);
  const sx = Play.shake ? rand(-2, 2) : 0, sy = Play.shake ? rand(-2, 2) : 0;
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
  ctx.drawImage(f.canvas, ox - sx, oy - sy, W, H, 0, 0, W, H);
  ox -= sx; oy -= sy;

  // things lying on the floor
  for (const it of Shift.items) if (it.floor === Play.floor) { const img = ART.items[it.kind]; drawSprite(img, it.x - img.width / 2, it.y - img.height, ox, oy); }
  // you, and whatever's down here with you, back to front
  const actors = [{ x: p.x, y: p.y, draw: () => {
    drawSprite(ART.you[p.dir][p.moving && Math.floor(p.anim / 7) % 2 ? 1 : 0], p.x - 7, p.y - 21, ox, oy);
    const heavy = Play.carry.find(k => PARTS[k].heavy);
    if (heavy) { const img = ART.items[heavy]; drawSprite(img, p.x - img.width / 2, p.y - 21 - img.height + 4, ox, oy); }
  } }];
  if (Weeper.floor === Play.floor && Weeper.state !== 'gone') actors.push({ x: Weeper.x, y: Weeper.y, draw: () => drawSprite(ART.weeper[Weeper.dir][Math.floor(Weeper.anim / 10) % 2], Weeper.x - 9, Weeper.y - 31, ox, oy) });
  actors.sort((a, b) => a.y - b.y).forEach(a => {
    a.draw();
    // furniture standing in front of them covers them up again
    const ax = Math.floor(a.x / TS), ay = Math.floor(a.y / TS);
    for (let ty = ay + 1; ty <= ay + 2; ty++) for (let tx = ax - 1; tx <= ax + 1; tx++) {
      const t = tileOf(f, tx, ty);
      if (SOLID.has(t) && !'#UDVP'.includes(t)) ctx.drawImage(f.furn, tx * TS, ty * TS - 14, TS, 30, tx * TS - ox, ty * TS - 14 - oy, TS, 30);
    }
  });

  // ---- light
  const lights = [], ly = p.y - 9;
  const rays = castRays(f, p.x, ly, 140);
  Play.lightOn = flashlightOn();
  if (Play.lightOn) lights.push({ x: p.x - ox, y: ly - oy, r: 140, i: 0.85, soft: true, ang: p.ang, cone: 0.55, rays, color: [255, 240, 200] });
  lights.push({ x: p.x - ox, y: ly - oy, r: 40, i: 0.45, rays, color: [190, 180, 220] });
  for (const row of f.cells) for (const cell of row) {
    if (!cell.light) continue;
    const o = cellOrigin(cell.cx, cell.cy), L = cell.light;
    const cx = (o.x + 4.5) * TS - ox, cy = (o.y + 3) * TS - oy;
    if (cx < -120 || cx > W + 120 || cy < -120 || cy > H + 120) continue;
    lights.push({ x: cx, y: cy, r: 110, i: L.i, color: L.color, flicker: L.flicker,
      clip: [o.x * TS - ox, (o.y - 1) * TS - oy, (o.x + CW - 1) * TS - 1 - ox, (o.y + CH - 1) * TS - 1 - oy] });
  }
  if (Play.floor === 0 && Shift.fixed) { const e = elevatorSpot(); lights.push({ x: e.x - ox, y: e.y - 10 - oy, r: 70, i: 0.8, color: [120, 255, 140] }); }
  Light.lights = lights;
  Light.ambient = [0.5, 0.58, 0.67][Play.floor];
  Light.draw(G.frame);

  // ---- glowing bits, drawn over the dark
  // the Weeper's wet eyes catch what little light there is
  if (weeperEyesShow()) drawSprite(ART.weeperEyes[Weeper.dir], Weeper.x - 9, Weeper.y - 31, ox, oy);
  // the elevator panel light: red until it's fixed
  if (Play.floor === 0) {
    const o = cellOrigin(FAC.elevCell[0], FAC.elevCell[1]), x = (o.x + 6) * TS - ox, y = o.y * TS - oy;
    ctx.fillStyle = Shift.fixed ? '#5aff7a' : (G.frame % 60 < 30 ? '#ff3a2a' : '#5a1010'); ctx.fillRect(x + 7, y + 1, 2, 2);
    ctx.fillStyle = Shift.fixed ? '#5aff7a' : '#c84030'; ctx.fillRect((o.x + 3) * TS - ox + 10, y - 5, 12, 2);
  }
  // little blinking lights on the server racks
  for (let ty = 0; ty < MH; ty++) for (let tx = 0; tx < MW; tx++) if (f.g[ty][tx] === 'q') {
    const x = tx * TS - ox, y = ty * TS - oy;
    if (x < -16 || x > W || y < -16 || y > H + 10) continue;
    for (let i = 0; i < 6; i++) if ((G.frame >> 4) + tx * 3 + i * 7 & 4) { ctx.fillStyle = i % 3 ? '#3aff6a' : '#ffb03a'; ctx.fillRect(x + 4 + (i % 2) * 7, y - 9 + i * 4, 1, 1); }
  }
  // sparkles on things you can pick up
  Shift.items.forEach((it, i) => {
    if (it.floor !== Play.floor) return;
    const t = (G.frame + i * 37) % 70;
    if (t > 8) return;
    const s = t < 4 ? 1 : 2, gx = Math.round(it.x - ox), gy = Math.round(it.y - 6 - oy);
    ctx.fillStyle = it.kind === 'battery' ? '#9affb0' : '#fffbe0';
    ctx.fillRect(gx, gy - s, 1, s * 2 + 1); ctx.fillRect(gx - s, gy, s * 2 + 1, 1);
  });
  if (Play.pop) {
    const w = textWidth(Play.pop.text);
    drawText(ctx, Play.pop.text, Math.round(p.x - ox - w / 2), Math.round(p.y - oy - 34 - (70 - Play.pop.t) / 6), Play.pop.color, '#000');
  }
  Light.post(G.frame);
  drawHUD();
}

function drawPanel(x, y, w, h, a = 0.72) { ctx.fillStyle = `rgba(6,4,12,${a})`; ctx.fillRect(x, y, w, h); }

function drawHUD() {
  const p = Play.p;
  if (UI.note || Play.clip) { if (Play.clip) drawClipboard(); return; }
  // clock and floor
  const late = Shift.time > 5 * 60 * MINUTE;
  const left = clockText() + '   ' + ['B1', 'B2', 'B3'][Play.floor];
  drawPanel(3, 3, textWidth(left) + 10, 13);
  drawText(ctx, left, 8, 5, late && G.frame % 40 < 20 ? '#ff6a5a' : '#e8e4f0', '#000');
  // flashlight battery
  const bw = 30, bxp = W - bw - 8;
  drawPanel(bxp - 4, 3, bw + 9, 13);
  ctx.fillStyle = '#5a5664'; ctx.fillRect(bxp, 6, bw, 7); ctx.fillRect(bxp + bw, 8, 2, 3);
  ctx.fillStyle = '#100c14'; ctx.fillRect(bxp + 1, 7, bw - 2, 5);
  const blink = Play.eaten && G.frame % 16 < 8;
  ctx.fillStyle = blink ? '#ff4a3a' : !Play.torch ? '#5a6a60' : Play.battery < 20 ? '#ff4a3a' : Play.battery < 50 ? '#e8c040' : '#5ae87a';
  ctx.fillRect(bxp + 1, 7, Math.round((bw - 2) * Play.battery / 100), 5);
  if (blink) { ctx.fillStyle = '#ff4a3a'; ctx.fillRect(bxp - 1, 5, bw + 4, 1); ctx.fillRect(bxp - 1, 13, bw + 4, 1); }
  if (!Play.torch) drawText(ctx, 'OFF', bxp + Math.round((bw - textWidth('OFF')) / 2), 5, '#f0e8d0', '#000');
  // how much running you've got left (only while it isn't full)
  if (Play.stamina < 100) {
    const sy = 17;
    drawPanel(bxp - 4, sy, bw + 9, 7);
    ctx.fillStyle = '#100c14'; ctx.fillRect(bxp, sy + 2, bw, 3);
    ctx.fillStyle = Play.stamina < 25 ? '#e86a4a' : '#e8d8a0'; ctx.fillRect(bxp, sy + 2, Math.round(bw * Play.stamina / 100), 3);
  }
  // what you're carrying: the heavy thing in your hands, then your bag
  const heavy = Play.carry.find(k => PARTS[k].heavy), bag = Play.carry.filter(k => !PARTS[k].heavy);
  let x = bxp - 6;
  const icon = img => { x -= img.width + 2; ctx.drawImage(img, x, 4 + Math.max(0, 11 - img.height)); };
  if (bag.length) {
    const w = bag.reduce((s, k) => s + ART.items[k].width + 2, 0) + ART.bag.width + 6;
    drawPanel(x - w, 3, w + 2, 13);
    for (let i = bag.length - 1; i >= 0; i--) icon(ART.items[bag[i]]);
    x -= 2; icon(ART.bag);
    x -= 4;
  }
  if (heavy) { const img = ART.items[heavy]; drawPanel(x - img.width - 4, 3, img.width + 6, 13); icon(img); }
  // the floor's name, when you arrive
  if (Play.banner > 0) {
    ctx.globalAlpha = Math.min(1, Play.banner / 30);
    drawBig(['B1', 'B2', 'B3'][Play.floor] + '  ' + floorNow().theme.name, 'center', 30, '#d8d0e8', 2, '#1a0a20', false);
    ctx.globalAlpha = 1;
  }
  // the intercom
  if (Play.intercom) {
    const ic = Play.intercom, lines = wrapText(ic.text.slice(0, ic.shown), 250);
    const h = 14 + lines.length * 11;
    // up top (below the floor's name, if that's showing). Top-down, when you're up there and nobody's
    // talking at the bottom, it moves down out of your way.
    const low = !FPMODE && !UI.box && p.y - Play.cam.y < 100;
    const top = low ? H - h - 22 : Play.banner > 0 ? 62 : 22;
    drawPanel(30, top, 260, h, 0.85);
    ctx.fillStyle = '#c8a050'; ctx.fillRect(30, top, 260, 1);
    drawText(ctx, 'COMPANY INTERCOM', 36, top + 2, '#c8a050', '#000');
    lines.forEach((l, i) => drawText(ctx, l, 36, top + 13 + i * 11, '#f0e8d0', '#000'));
  }
  if (G.busy) return;
  // what A would do
  if (Play.target) {
    const hint = 'A: ' + Play.target.label, w = textWidth(hint) + 12;
    drawPanel((W - w) / 2, 160, w, 14);
    centerText(hint, 162, Play.target.quiet ? '#a8a0b8' : '#f0e4c8');
  }
  if (p.sneak && p.moving) { drawPanel(4, 160, 46, 14); drawText(ctx, 'TIPTOE', 9, 162, '#9fc0f0', '#000'); }
  else if (Play.run) { drawPanel(4, 160, 32, 14); drawText(ctx, 'RUN', 9, 162, '#f0c070', '#000'); }
  else if (!Shift.flags.clipSeen && Shift.time < 60 * MINUTE) { drawPanel(4, 160, 82, 14); drawText(ctx, 'START: work order', 8, 162, '#a8a0b8', '#000'); }
}

// ---------------------------------------------------------------- the clipboard (START)

// a little pixel arrow at (cx, cy) pointing the nearest of 8 ways to angle a: dark outline, orange inside
const ARROW_CELLS = (() => {
  const straight = [], diag = [];
  for (let x = 0; x <= 4; x++) for (let y = x - 4; y <= 4 - x; y++) straight.push([x - 2, y]);   // pointing right
  for (let u = -3; u <= 2; u++) for (let v = -3; v <= 2; v++) if (u + v >= -1) diag.push([u, v]);   // pointing down-right
  const out = [];
  for (let k = 0; k < 8; k++) {
    let cells = k % 2 ? diag : straight;
    for (let r = 0; r < k >> 1; r++) cells = cells.map(([u, v]) => [-v, u]);   // turn 90 degrees
    out.push(cells);
  }
  return out;
})();
function drawPointer(cx, cy, a) {
  const k = ((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8, cells = ARROW_CELLS[k];
  const x0 = Math.round(cx), y0 = Math.round(cy), fill = new Set(cells.map(([u, v]) => u + ',' + v));
  ctx.fillStyle = '#2a1a14';
  for (const [u, v] of cells) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++)
    if (!fill.has((u + dx) + ',' + (v + dy))) ctx.fillRect(x0 + u + dx, y0 + v + dy, 1, 1);
  ctx.fillStyle = G.frame % 40 < 28 ? '#ff7a2a' : '#d0581e';
  for (const [u, v] of cells) ctx.fillRect(x0 + u, y0 + v, 1, 1);
}

function updateClipboard() {
  const pr = Input.pressed;
  Shift.flags.clipSeen = true;
  if (pr.start || pr.b) { Play.clip = false; Audio.blip(1.0); return; }
  if (pr.a && Shift.files.length) { const id = Shift.files[Play.clipFile % Shift.files.length]; Play.clipFile++; Play.clip = false; runScript(async () => { await readNote(FILES[id]); Play.clip = true; }); }
}

function drawClipboard() {
  ctx.fillStyle = 'rgba(4,2,8,0.7)'; ctx.fillRect(0, 0, W, H);
  // the board and its paper
  ctx.fillStyle = '#6a4a2a'; ctx.fillRect(14, 6, 292, 170);
  ctx.fillStyle = '#e8e2cc'; ctx.fillRect(20, 16, 280, 154);
  ctx.fillStyle = '#9a9aa4'; ctx.fillRect(140, 2, 40, 12); ctx.fillStyle = '#c8c8d0'; ctx.fillRect(144, 4, 32, 4);
  drawText(ctx, 'WORK ORDER  -  SHIFT ' + Shift.n, 28, 20, '#8a2a2a', null);
  drawText(ctx, 'Fix the elevator by 6 AM', 28, 32, '#4a4444', null);
  let y = 48;
  for (const k of Object.keys(Shift.need)) {
    const n = Shift.need[k], d = Shift.done[k] || 0, img = ART.items[k];
    ctx.drawImage(img, 30 + Math.round((16 - img.width) / 2), y + Math.round((12 - img.height) / 2));
    const label = `${PARTS[k].name}  ${d}/${n}`, have = Play.carry.filter(c => c === k).length;
    drawText(ctx, label, 50, y + 1, d >= n ? '#2a7a3a' : '#3a3030', null);
    if (d >= n) { ctx.fillStyle = '#2a7a3a'; ctx.fillRect(48, y + 5, textWidth(PARTS[k].name) + 4, 1); }
    if (have && d < n) drawText(ctx, '+' + have, 56 + textWidth(label), y + 1, '#b0581e', null);
    y += 15;
  }
  if (Play.carry.length) drawText(ctx, '+ = with you', 28, 116, '#b0581e', null);
  drawText(ctx, 'NOW: ' + clockText(), 28, 128, '#3a3030', null);
  drawText(ctx, 'LIGHT: ' + Math.round(Play.battery) + '%', 28, 140, Play.battery < 20 ? '#a82828' : '#3a3030', null);
  drawText(ctx, Shift.files.length ? `FILES: ${Shift.files.length}  (A: read)` : 'FILES: none yet', 28, 152, '#3a3030', null);
  // a map of this floor: only the rooms you've been in
  const f = floorNow(), mx = 182, my = 44, cw = 26, chh = 22;
  drawText(ctx, 'MAP OF ' + ['B1', 'B2', 'B3'][Play.floor], mx, 30, '#8a2a2a', null);
  const here = cellAt(Math.floor(Play.p.x / TS), Math.floor(Play.p.y / TS));
  for (const row of f.cells) for (const cell of row) {
    const x = mx + cell.cx * (cw + 3), y2 = my + cell.cy * (chh + 3);
    ctx.fillStyle = cell.seen ? '#c8c0a8' : '#d8d2bc'; ctx.fillRect(x, y2, cw, chh);
    if (!cell.seen) { ctx.fillStyle = '#c4bea8'; for (let i = 0; i < cw; i += 3) ctx.fillRect(x + i, y2, 1, chh); continue; }
    ctx.fillStyle = '#5a5050'; ctx.fillRect(x, y2, cw, 1); ctx.fillRect(x, y2 + chh - 1, cw, 1); ctx.fillRect(x, y2, 1, chh); ctx.fillRect(x + cw - 1, y2, 1, chh);
    if (cell.type === 'stairs') drawText(ctx, 'S', x + 10, y2 + 6, '#2a6a3a', null);
    if (cell.type === 'elevator') drawText(ctx, 'E', x + 10, y2 + 6, '#a82828', null);
  }
  // you are here: an arrow where you're standing in the room, pointing the way you face
  const ux = (Play.p.x / TS - here.cx * CW) / CW, uy = (Play.p.y / TS - here.cy * CH) / CH;
  drawPointer(mx + here.cx * (cw + 3) + clamp(ux, 0.2, 0.8) * cw, my + here.cy * (chh + 3) + clamp(uy, 0.2, 0.8) * chh, Play.p.ang);
  drawText(ctx, 'S stairs   E elevator', mx, my + 3 * (chh + 3) + 2, '#6a6060', null);
  drawText(ctx, 'START: close', 236, 158, '#6a6060', null);
}
