// weeper.js — Anomaly 07, "the Weeper" (a test anomaly; rename it, redesign it, replace it!)
// Its rules: it HATES LIGHT (shine your flashlight on it and it runs away screaming),
// and it EATS BATTERIES (your flashlight drains fast when it's near). It cried once.
// It never stopped. You'll hear it before you see it.
'use strict';

const WEEPER_SPEED = { wander: 0.38, stalk: 0.62, flee: 1.3 };
// top-down, heads and hands are drawn a little above where you stand; in first person they aren't
const UP = FPMODE ? 0 : 1;

const Weeper = {
  floor: 2, x: 0, y: 0, dir: 'down', state: 'wander', goal: null, path: [], pathFor: '', repath: 0,
  wait: 0, flee: 0, anim: 0, cryT: 60, grace: 0, seenOnce: false, sniffT: 0, blinkT: 120,
};

// start it somewhere on its floor, as far from (x, y) as possible
function weeperPlace(floor, x, y) {
  const f = FAC.floors[floor];
  let best = null, bd = -1;
  for (const row of f.cells) for (const cell of row) {
    if (cell.type === 'stairs') continue;
    const o = cellOrigin(cell.cx, cell.cy), c = { x: (o.x + 4) * TS + 8, y: (o.y + 3) * TS + 12 };
    const d = Math.hypot(c.x - x, c.y - y);
    if (d > bd && !solidPx(f, c.x, c.y) && tileOf(f, Math.floor(c.x / TS), Math.floor(c.y / TS)) !== 'h') { bd = d; best = c; }
  }
  Object.assign(Weeper, { floor, x: best.x, y: best.y, state: 'wander', goal: null, path: [], wait: 60, flee: 0 });
}

// when you come down to its floor, give you a moment before it notices
function weeperArrive() {
  if (Weeper.floor === Play.floor) Weeper.grace = 150;
}

function weeperWalk(goal, speed) {
  const Wp = Weeper, f = FAC.floors[Wp.floor];
  const gtx = Math.floor(goal.x / TS), gty = Math.floor(goal.y / TS), key = gtx + ',' + gty;
  if (Wp.repath-- <= 0 || Wp.pathFor !== key) {
    Wp.path = findPath(f, Math.floor(Wp.x / TS), Math.floor(Wp.y / TS), gtx, gty);
    Wp.pathFor = key; Wp.repath = 30;
  }
  let tx = goal.x, ty = goal.y;
  if (Wp.path.length) { const n = tileCenter(Wp.path[0][0], Wp.path[0][1]); tx = n.x; ty = n.y; }
  const dx = tx - Wp.x, dy = ty - Wp.y, d = Math.hypot(dx, dy);
  if (d <= speed + 0.3) {
    Wp.x = tx; Wp.y = ty;
    if (Wp.path.length) Wp.path.shift(); else return true;
  } else {
    Wp.x += dx / d * speed; Wp.y += dy / d * speed;
    weeperFace(dx, dy);
  }
  Wp.anim += speed;
  return false;
}

function weeperFace(dx, dy) {
  if (Math.abs(dx) > Math.abs(dy)) Weeper.dir = dx < 0 ? 'left' : 'right';
  else Weeper.dir = dy < 0 ? 'up' : 'down';
}

// is your flashlight beam on it?
function inBeam(x, y) {
  const p = Play.p, f = floorNow();
  if (!Play.lightOn) return false;
  if (FPMODE && p.pitch < -0.8) return false;    // you're shining it at your shoes
  const dx = x - p.x, dy = (y - 14 * UP) - (p.y - 9 * UP), d = Math.hypot(dx, dy);
  if (d > 130) return false;
  let off = Math.abs(Math.atan2(dy, dx) - p.ang) % TAU;
  if (off > Math.PI) off = TAU - off;
  return off < 0.6 && los(f, p.x, p.y - 9 * UP, x, y - 14 * UP);
}

// which ear you hear it in: top-down by where it is on the screen, first person by where it is
// compared to the way you're facing
function weeperPan() {
  const p = Play.p, dx = Weeper.x - p.x, dy = Weeper.y - p.y, d = Math.max(1, Math.hypot(dx, dy));
  if (!FPMODE) return clamp(dx / 160, -0.8, 0.8);
  return clamp((dx * -Math.sin(p.ang) + dy * Math.cos(p.ang)) / d, -1, 1) * 0.85;
}

// can you see its eyes shining? Close enough, in sight, facing you-ish, and not mid-blink.
function weeperEyesShow() {
  const Wp = Weeper, p = Play.p;
  if (Wp.floor !== Play.floor || Wp.state === 'gone' || Wp.blinkT <= 0) return false;
  if (Math.hypot(p.x - Wp.x, p.y - Wp.y) > 170) return false;
  return FPMODE || (Wp.dir !== 'up' && los(floorNow(), p.x, p.y - 9, Wp.x, Wp.y - 20));
}

function updateWeeper() {
  const Wp = Weeper, p = Play.p;
  if (Wp.floor !== Play.floor || Wp.state === 'gone' || G.busy) return;
  const f = floorNow();
  const dist = Math.hypot(p.x - Wp.x, p.y - Wp.y);
  if (Wp.grace > 0) Wp.grace--;

  // you can hear it crying from a long way off, from the left or the right. When it's coming
  // for you it cries more, and louder.
  if (--Wp.cryT <= 0) {
    const stalking = Wp.state === 'stalk';
    Wp.cryT = stalking ? rand(45, 100) : rand(90, 200);
    const vol = Math.max(0, 1 - dist / 300) * (stalking ? 0.08 : 0.06);
    if (vol > 0.004) Audio.panned(weeperPan(), () => Audio.cry(vol));
  }
  if (Wp.sniffT > 0) Wp.sniffT--;
  // its eyes blink now and then (so a pair of shining dots in the dark doesn't look like a lamp)
  if (--Wp.blinkT <= -8) Wp.blinkT = rand(90, 240);
  // it eats batteries
  if (dist < 100) Play.drain = 5;

  // the light hurts it
  if (inBeam(Wp.x, Wp.y)) {
    if (Wp.state !== 'flee') { Audio.shriek(); Play.shake = 6; Light.glitch = 4; }
    Wp.state = 'flee'; Wp.flee = 80;
    if (!Wp.seenOnce) { Wp.seenOnce = true; runScript(async () => { await say('you', 'What IS that?! ...It ran from my flashlight!'); }); }
  }

  if (Wp.state === 'flee') {
    // scramble away from you
    const dx = Wp.x - p.x, dy = Wp.y - p.y, d = Math.max(1, Math.hypot(dx, dy)), sp = WEEPER_SPEED.flee;
    const nx = Wp.x + dx / d * sp, ny = Wp.y + dy / d * sp;
    if (!solidPx(f, nx, Wp.y) && tileOf(f, Math.floor(nx / TS), Math.floor(Wp.y / TS)) !== 'h') Wp.x = nx;
    if (!solidPx(f, Wp.x, ny) && tileOf(f, Math.floor(Wp.x / TS), Math.floor(ny / TS)) !== 'h') Wp.y = ny;
    weeperFace(dx, dy); Wp.anim += sp;
    if (--Wp.flee <= 0) { Wp.state = 'wander'; Wp.goal = null; Wp.wait = 90; }
    return;
  }

  // it creeps toward you in the dark
  const sees = Wp.grace <= 0 && dist < 150 && los(f, Wp.x, Wp.y - 20 * UP, p.x, p.y - 8 * UP);
  if (sees) {
    // the moment it spots you: a sharp wet sniff
    if (Wp.state !== 'stalk' && Wp.sniffT <= 0) { Wp.sniffT = 400; Audio.panned(weeperPan(), () => Audio.sniffle(0.03 + Math.max(0, 1 - dist / 150) * 0.04)); }
    Wp.state = 'stalk'; weeperWalk({ x: p.x, y: p.y }, WEEPER_SPEED.stalk);
  }
  else {
    if (Wp.state === 'stalk') { Wp.state = 'wander'; Wp.goal = null; }
    if (Wp.wait > 0) Wp.wait--;
    else if (!Wp.goal) {
      const cell = f.cells[rand(0, GY - 1)][rand(0, GX - 1)], spot = randomSpot(f, cell.cx, cell.cy, rand);
      if (spot) Wp.goal = tileCenter(spot[0], spot[1]);
    } else if (weeperWalk(Wp.goal, WEEPER_SPEED.wander)) { Wp.goal = null; Wp.wait = rand(60, 180); }
  }

  if (dist < 10 && Wp.grace <= 0) runScript(STORY.caught);
}
