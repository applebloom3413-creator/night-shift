// talk.js — words on screen: the text box at the bottom, notes you pick up
// and read, and the number lock on the prize cage.
'use strict';

const SPEAKERS = {
  you:    { name: 'YOU', color: '#9fc0f0', pitch: 1.1 },
  info:   { name: '',    color: '#c8c0d8', pitch: 0.9 },
  nobody: { name: '...', color: '#6a6478', pitch: 0.8 },
};

const UI = { box: null, note: null, keypad: null };

async function runScript(fn) {
  if (G.busy) return;
  G.busy = true;
  try { await fn(); } finally { G.busy = false; }
}

// say(who, text): types it out, waits for A
async function say(who, text) {
  const sp = SPEAKERS[who];
  const lines = wrapText(text, 290);
  const box = { who, lines: [], arrow: false };
  UI.box = box;
  for (let page = 0; page < lines.length; page += 3) {
    const pl = lines.slice(page, page + 3);
    box.lines = pl.map(() => '');
    box.arrow = false;
    let skip = false;
    for (let li = 0; li < pl.length; li++) {
      for (let ci = 0; ci < pl[li].length; ci++) {
        box.lines[li] = pl[li].slice(0, ci + 1);
        const ch = pl[li][ci];
        if (!skip) {
          if (ci % 2 === 0 && ch !== ' ') Audio.blip(sp.pitch);
          await nextFrame();
          if ('.?!'.includes(ch) && pl[li][ci + 1] !== '.' && !skip) await wait(ch === '.' && pl[li][ci - 1] === '.' ? 8 : 4);
          if (Input.pressed.a || Input.pressed.b) skip = true;
        }
      }
      box.lines[li] = pl[li];
    }
    box.arrow = true;
    await waitPress('a', 'b');
    Audio.blip(1.4);
  }
  UI.box = null;
}

// show a note until A is pressed. style: 'paper', 'crayon' or 'screen' (the arcade's high scores)
async function readNote(note) {
  Audio.creak();
  UI.note = Object.assign({ style: 'paper' }, note, { lines: wrapText(note.text, note.style === 'screen' ? 200 : 214) });
  await wait(10);
  await waitPress('a', 'b');
  Audio.blip(1.4);
  UI.note = null;
}

// the number lock: up/down changes a number, left/right picks which one, A tries it.
// Returns true if the right code went in.
async function keypad(code) {
  const k = { d: [0, 0, 0], i: 0, msg: '', good: false };
  UI.keypad = k;
  await wait(6);
  for (;;) {
    await nextFrame();
    const p = Input.pressed;
    if (k.msg) continue;
    if (p.up) { k.d[k.i] = (k.d[k.i] + 1) % 10; Audio.beep(1 + k.d[k.i] * 0.05); }
    if (p.down) { k.d[k.i] = (k.d[k.i] + 9) % 10; Audio.beep(1 + k.d[k.i] * 0.05); }
    if (p.left) { k.i = (k.i + 2) % 3; Audio.blip(1.3); }
    if (p.right) { k.i = (k.i + 1) % 3; Audio.blip(1.3); }
    if (p.b) { UI.keypad = null; return false; }
    if (p.a) {
      if (k.d.join('') === code) {
        k.msg = 'OPEN!'; k.good = true; Audio.select();
        await wait(50);
        UI.keypad = null;
        return true;
      }
      k.msg = 'WRONG CODE'; Audio.buzz();
      await wait(45);
      k.msg = '';
    }
  }
}

// ---------------------------------------------------------------- drawing

const GOLD = '#c8a050', GOLD_DK = '#6a5228', GOLD_LT = '#f0d898';

function drawGoldLine(y) {
  ctx.fillStyle = GOLD_DK; ctx.fillRect(10, y + 1, W - 20, 1);
  ctx.fillStyle = GOLD; ctx.fillRect(10, y, W - 20, 1);
  for (const x of [8, W - 9]) { ctx.fillStyle = GOLD; ctx.fillRect(x, y - 1, 1, 3); ctx.fillRect(x - 1, y, 3, 1); }
}

function centerText(str, y, color, shadow = '#000') { drawText(ctx, str, Math.round((W - textWidth(str)) / 2), y, color, shadow); }

function drawNote(n) {
  const screenStyle = n.style === 'screen';
  const h = Math.min(170, 30 + n.lines.length * 11 + (n.tip ? 22 : 0));
  const w = screenStyle ? 220 : 236, x = (W - w) / 2, y = Math.round((H - h) / 2);
  ctx.fillStyle = 'rgba(4,2,8,0.6)'; ctx.fillRect(0, 0, W, H);
  if (screenStyle) {
    // the arcade screen: black glass with a glowing green border
    ctx.fillStyle = '#1a1a20'; ctx.fillRect(x - 6, y - 6, w + 12, h + 12);
    ctx.fillStyle = '#04080a'; ctx.fillRect(x, y, w, h);
    ctx.fillStyle = '#2ad070'; ctx.fillRect(x, y, w, 1); ctx.fillRect(x, y + h - 1, w, 1); ctx.fillRect(x, y, 1, h); ctx.fillRect(x + w - 1, y, 1, h);
    if (n.title) centerText(n.title, y + 8, '#f0d040', '#3a2a00');
    n.lines.forEach((l, i) => drawText(ctx, l, x + 10, y + 24 + i * 11, i === 0 && n.glow ? '#ff6050' : '#5aff8a', '#0a3a1a'));
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    for (let yy = y; yy < y + h; yy += 2) ctx.fillRect(x, yy, w, 1);
  } else {
    const crayon = n.style === 'crayon';
    ctx.fillStyle = '#00000088'; ctx.fillRect(x + 3, y + 3, w, h);
    ctx.fillStyle = crayon ? '#f4f2ec' : '#e8e0c8'; ctx.fillRect(x, y, w, h);
    ctx.fillStyle = crayon ? '#dcdad4' : '#cfc6aa';
    ctx.fillRect(x, y + h - 2, w, 2); ctx.fillRect(x + w - 2, y, 2, h);
    if (!crayon) { ctx.fillStyle = '#b8b0a0'; for (let yy = y + 22; yy < y + h - 4; yy += 11) ctx.fillRect(x + 8, yy + 9, w - 16, 1); }
    if (n.title) centerText(n.title, y + 7, crayon ? '#2a50c8' : '#8a2a2a', null);
    n.lines.forEach((l, i) => {
      const jx = crayon ? Math.round(Math.sin(i * 2.3) * 2) : 0;
      drawText(ctx, l, x + 11 + jx, y + 22 + i * 11, crayon ? '#c83030' : '#3a3030', null);
    });
    if (n.tip) {
      ctx.fillStyle = '#2a4a8a'; ctx.fillRect(x + 6, y + h - 20, w - 12, 15);
      centerText(n.tip, y + h - 17, '#f0f0ff', '#101830');
    }
  }
  if (Math.floor(G.frame / 18) % 2 === 0) { ctx.fillStyle = GOLD_LT; for (let i = 0; i < 4; i++) ctx.fillRect(x + w - 12 + i, y + h - 8 + i, 7 - i * 2, 1); }
}

function drawKeypad(k) {
  const w = 196, h = 104, x = (W - w) / 2, y = 30;
  ctx.fillStyle = 'rgba(4,2,8,0.6)'; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#2a2a30'; ctx.fillRect(x, y, w, h);
  ctx.fillStyle = '#5a5c64'; ctx.fillRect(x + 2, y + 2, w - 4, h - 4);
  ctx.fillStyle = '#3a3c44'; ctx.fillRect(x + 2, y + h - 4, w - 4, 2);
  centerText('PRIZE CAGE LOCK', y + 8, '#f0e8c8', '#1a1a20');
  for (let i = 0; i < 3; i++) {
    const dx = x + 56 + i * 32, dy = y + 32;
    ctx.fillStyle = '#101014'; ctx.fillRect(dx, dy, 22, 26);
    ctx.fillStyle = k.good ? '#2a8a3a' : '#e8e4d8'; ctx.fillRect(dx + 2, dy + 2, 18, 22);
    drawBig(String(k.d[i]), dx + 6, dy + 3, '#1a1a20', 2, '#8a8a90', false);
    if (i === k.i && !k.msg) {
      ctx.fillStyle = '#f0d040';
      for (let j = 0; j < 4; j++) { ctx.fillRect(dx + 11 - j, dy - 7 + j, 1 + j * 2, 1); ctx.fillRect(dx + 11 - j, dy + 33 - j, 1 + j * 2, 1); }
    }
  }
  if (k.msg) centerText(k.msg, y + 70, k.good ? '#7aff8a' : '#ff6a6a', '#1a0a0a');
  else centerText('UP / DOWN: change the numbers', y + 70, '#e8e4d8', '#1a1a20');
  centerText('A: open      B: walk away', y + 84, '#b8b4c0', '#1a1a20');
}

function drawUI() {
  if (UI.keypad) drawKeypad(UI.keypad);
  if (UI.note) drawNote(UI.note);
  const box = UI.box;
  if (!box) return;
  ctx.fillStyle = 'rgba(6,4,12,0.85)';
  ctx.fillRect(0, 124, W, 56);
  ctx.fillStyle = 'rgba(6,4,12,0.45)';
  ctx.fillRect(0, 120, W, 4);
  drawGoldLine(130);
  const sp = SPEAKERS[box.who];
  if (sp.name) drawText(ctx, sp.name, 14, 118, sp.color, '#000');
  box.lines.forEach((l, i) => drawText(ctx, l, 14, 138 + i * 13, box.who === 'you' ? '#c4d4f0' : '#ece6f4', '#000'));
  if (box.arrow && Math.floor(G.frame / 18) % 2 === 0) {
    ctx.fillStyle = GOLD_LT;
    for (let i = 0; i < 4; i++) ctx.fillRect(W - 20 + i, 170 + i, 7 - i * 2, 1);
  }
}
