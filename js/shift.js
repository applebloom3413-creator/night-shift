// shift.js — setting up each shift (a fresh facility, the work order, where the
// parts are), the Company's announcements, the classified files, and how a shift ends.
'use strict';

// which parts the elevator needs each shift, and which floors they turn up on
function workOrder(n) {
  if (n === 1) return [['gear', 0], ['gear', 1], ['fuse', 0], ['motor', 2]];
  if (n === 2) return [['gear', 0], ['gear', 1], ['wire', 1], ['wire', 2], ['fuse', 1], ['cell', 2]];
  return [['gear', 0], ['gear', 1], ['gear', 2], ['wire', 1], ['wire', 2], ['fuse', 1], ['fuse', 2], ['motor', 2], ['cell', 1]];
}

function startShift(n) {
  const seed = (Date.now() ^ (n * 7919)) >>> 0;
  FAC = genFacility(seed);
  FAC.floors.forEach(buildFloorCanvas);
  const rng = seeded(seed + 1), ri = (a, b) => a + Math.floor(rng() * (b - a + 1));
  Object.assign(Shift, { n, time: 0, need: {}, done: {}, items: [], fixed: false, said: {} });
  Shift.flags = Object.assign({}, Shift.flags, { clipSeen: Shift.flags.clipSeen && n > 1 });
  Play.carry = []; Play.battery = 100; Play.torch = true; Play.stamina = 100; Play.run = false; Play.intercom = null; Play.clip = false;

  // somewhere to put things: random rooms that aren't the stairwell or the elevator, a different room each time
  const used = new Set();
  const placeOn = (kind, floor, extra = {}) => {
    const f = FAC.floors[floor];
    for (let t = 0; t < 40; t++) {
      const cx = ri(0, GX - 1), cy = ri(0, GY - 1), cell = f.cells[cy][cx];
      if (cell.type === 'stairs' || cell.type === 'elevator') continue;
      if (used.has(floor + ':' + cx + ',' + cy) && t < 30) continue;
      const s = randomSpot(f, cx, cy, ri);
      if (!s) continue;
      used.add(floor + ':' + cx + ',' + cy);
      const c = tileCenter(s[0], s[1]);
      Shift.items.push(Object.assign({ kind, floor, x: c.x, y: c.y }, extra));
      return;
    }
  };
  for (const [k, floor] of workOrder(n)) { Shift.need[k] = (Shift.need[k] || 0) + 1; Shift.done[k] = 0; placeOn(k, floor); }
  // a spare or two, in case something ends up somewhere you can't reach
  placeOn('gear', 1); placeOn(n === 1 ? 'fuse' : 'wire', 2);
  for (let L = 0; L < FLOOR_COUNT; L++) { placeOn('battery', L); placeOn('battery', L); }
  // the classified files you haven't found yet
  const o = cellOrigin(FAC.elevCell[0], FAC.elevCell[1]);
  if (!Shift.files.includes('welcome')) { const c = tileCenter(o.x + 6, o.y + 2); Shift.items.push({ kind: 'file', file: 'welcome', floor: 0, x: c.x, y: c.y }); }
  if (!Shift.files.includes('weeper1')) placeOn('file', 1, { file: 'weeper1' });
  if (!Shift.files.includes('weeper2')) placeOn('file', 2, { file: 'weeper2' });

  const e = elevatorSpot();
  goTo(0, e.x, e.y + 6);
  Play.banner = 0;
  weeperPlace(n === 1 ? 2 : 1, e.x, e.y);
  saveGame({ shift: n, files: Shift.files });
}

// ---------------------------------------------------------------- the Company talks

const ANNOUNCE = [
  [0.4, 'Good evening, employee! Due to recent budget cuts, the elevator is broken. Again. Please collect the parts on your WORK ORDER (press START) and fix it before 6 AM. Have a productive shift!'],
  [60 * 2, 'Reminder: The Company is not responsible for anything that happens below B2.'],
  [60 * 3.5, 'Please keep your flashlight charged. Switch it off to save power! Spare batteries are located... somewhere. Good luck!'],
  [60 * 5, 'Attention: ONE HOUR remains in your shift. Employees still inside at 6 AM will be... let go.'],
  [60 * 5.75, 'Fifteen minutes. The Company believes in you. Mostly.'],
];

function checkIntercom() {
  const mins = Shift.time / MINUTE;
  ANNOUNCE.forEach(([at, text], i) => { if (mins >= at && !Shift.said[i]) { Shift.said[i] = true; intercom(text); } });
}

// ---------------------------------------------------------------- classified files

const FILES = {
  welcome: { title: 'WELCOME, NEW EMPLOYEE!',
    text: "Congratulations on your new job with the Company!\n\nDue to recent budget cuts, you may experience issues with the elevator. Fairly often. Every night, actually.\n\nFind the parts on your WORK ORDER and bring them to the PANEL by the elevator on B1.\n\nPress START to see your work order and a map.\n\nShifts end at 6 AM SHARP. Do not be late." },
  weeper1: { title: 'CLASSIFIED - ANOMALY 07 (page 1)', style: 'paper',
    text: "Nickname: THE WEEPER.\nTall. Thin. Cries all the time. Lives in the dark on the lower floors.\n\nIt HATES LIGHT. Point a flashlight right at it and it runs away screaming.",
    tip: 'TIP: Shine your flashlight at it!' },
  weeper2: { title: 'CLASSIFIED - ANOMALY 07 (page 2)', style: 'paper',
    text: "WARNING: When it is close, flashlights drain FAST. It eats batteries, even switched OFF. (We don't know how.)\n\nIn the dark, its wet eyes shine.\n\nIt cried once, when Dr. Hale turned the lights on. It never stopped.\n\nIf your light goes out near it... [the rest is torn off]",
    tip: 'TIP: Always grab spare batteries!' },
};

// ---------------------------------------------------------------- how shifts end

const STORY = {};

STORY.begin = async () => {
  Audio.ding();
  await wait(40);
  await say('you', '...Okay. First night on the job. How bad can it be?');
  await say('info', 'Walk with the arrows. A picks things up and uses things. Hold B to tiptoe.');
};

STORY.rideUp = async () => {
  Audio.ding();
  await say('info', 'You step into the elevator. The doors close...');
  await fadeOut(40);
  G.scene = 'shiftdone';
  Audio.setMood('title', 2);
  try { localStorage.setItem('night-shift-best', String(Math.max(Shift.n, +(localStorage.getItem('night-shift-best') || 0)))); } catch (e) {}
  saveGame({ shift: Shift.n + 1, files: Shift.files });
  await fadeIn(30);
  await waitPress('a', 'start');
  Audio.select();
  await fadeOut(30);
  G.scene = 'card';
  startShift(Shift.n + 1);
  G.scene = 'card';
  await fadeIn(20); await wait(110); await fadeOut(20);
  G.scene = 'play';
  await fadeIn(30);
};

STORY.timeUp = async () => {
  intercom('It is 6 AM. Your shift is over. The Company thanks you for your service.');
  await wait(140);
  // the lights go out, one floor at a time
  for (const f of FAC.floors) for (const row of f.cells) for (const c of row) c.light = null;
  Play.battery = 0; Audio.sting(); Light.glitch = 20;
  await wait(120);
  Audio.cry(0.08);
  await wait(80);
  await fadeOut(60);
  G.scene = 'shiftfail';
  await fadeIn(30);
  await waitPress('a', 'start');
  Audio.select();
  await fadeOut(30);
  G.scene = 'card';
  startShift(Shift.n);
  await fadeIn(20); await wait(110); await fadeOut(20);
  G.scene = 'play';
  Audio.setMood('facility', 2);
  await fadeIn(30);
};

// caught by the Weeper
const Scare = { t: 0, tip: '' };
const TIPS = [
  'The Weeper HATES light. Point your flashlight right at it!',
  'Your flashlight drains fast when the Weeper is close. Grab batteries!',
  'Hear crying? It\'s close. Keep your light ready.',
  'Light off? Watch for shining eyes, and a battery that goes down on its own.',
  'Read the classified files. They tell you how to survive.',
];

STORY.caught = async () => {
  Scare.t = 0;
  G.scene = 'scare';
  Audio.scream(); Audio.shriek();
  Audio.setMood('silent', 0.05);
  for (let i = 0; i < 72; i++) { Scare.t = i; await nextFrame(); }
  G.scene = 'caught';
  Scare.tip = TIPS[rand(0, TIPS.length - 1)];
  await wait(40);
  await waitPress('a', 'start');
  Audio.select();
  await fadeOut(20);
  // whatever you were carrying stays where you dropped it; the Company docks you 30 minutes
  const p = Play.p;
  for (const k of Play.carry) Shift.items.push({ kind: k, floor: Play.floor, x: p.x + rand(-6, 6), y: p.y + rand(-4, 4) });
  Play.carry = [];
  Play.battery = Math.max(Play.battery, 60);
  Shift.time = Math.min(Shift.time + 30 * MINUTE, SHIFT_END * MINUTE - 10 * MINUTE);
  const e = elevatorSpot();
  goTo(0, e.x, e.y + 6);
  weeperPlace(Weeper.floor, Weeper.x, Weeper.y);
  G.scene = 'play';
  await fadeIn(30);
  intercom('Employee recovered. 30 minutes have been deducted from your shift. Please be more careful with Company property (you).');
};

function drawScare() {
  const t = Scare.t;
  ctx.fillStyle = t < 2 ? '#ffffff' : '#000'; ctx.fillRect(0, 0, W, H);
  if (t >= 2 && t < 64) {
    const k = Math.min(1, (t - 2) / 6);
    const s = 1.3 + k * 0.7 + Math.sin(t * 1.9) * 0.05;
    const w = 160 * s, h = 90 * s;
    const x = (W - w) / 2 + rand(-6, 6), y = (H - h) / 2 + rand(-5, 5);
    ctx.drawImage(ART.weeperFace, Math.round(x), Math.round(y), Math.round(w), Math.round(h));
    if (t % 5 < 2) { ctx.globalAlpha = 0.25; ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1; }
    Light.glitch = 2;
  }
  Light.post(G.frame);
}

function drawCaught() {
  ctx.fillStyle = '#05040a'; ctx.fillRect(0, 0, W, H);
  drawBig('CAUGHT!', 'center', 34, '#e8e4f0', 4, '#2a0a2a');
  wrapText(Scare.tip, 260).forEach((l, i) => centerText(l, 104 + i * 12, '#c8c0d8'));
  if (Math.floor(G.frame / 35) % 2 === 0) centerText('PRESS A TO GO BACK TO WORK', 150, '#a89880');
  Light.post(G.frame);
}

function drawShiftCard() {
  ctx.fillStyle = '#05040a'; ctx.fillRect(0, 0, W, H);
  drawBig('SHIFT ' + Shift.n, 'center', 50, '#c8c0b0', 3, '#2a0808');
  centerText('12:00 AM', 92, '#e8c040');
  centerText(Object.keys(Shift.need).map(k => Shift.need[k] + ' ' + PARTS[k].name).join(',  '), 114, '#8a8298');
  Light.post(G.frame);
}

function drawShiftDone() {
  ctx.fillStyle = '#05040a'; ctx.fillRect(0, 0, W, H);
  drawBig('SHIFT ' + Shift.n + ' COMPLETE', 'center', 36, '#7ae88a', 2, '#0a2a10');
  centerText('Clocked out at ' + clockText(), 80, '#c8c0d8');
  centerText('The Company is pleased with your work.', 98, '#a89cb8');
  centerText('Next shift: more parts, deeper floors.', 116, '#8a6a5a');
  if (Math.floor(G.frame / 35) % 2 === 0) centerText('PRESS A FOR YOUR NEXT SHIFT', 156, '#a89880');
  Light.post(G.frame);
}

function drawShiftFail() {
  ctx.fillStyle = '#05040a'; ctx.fillRect(0, 0, W, H);
  drawBig('SHIFT FAILED', 'center', 36, '#e83a3a', 3, '#2a0808');
  centerText('It\'s 6 AM, and you never made it out.', 86, '#c8c0d8');
  centerText('The Company thanks you for your service.', 104, '#a89cb8');
  if (Math.floor(G.frame / 35) % 2 === 0) centerText('PRESS A TO TRY AGAIN', 156, '#a89880');
  Light.post(G.frame);
}
