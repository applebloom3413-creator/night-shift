// draw.js — paints each floor of the facility once into a big picture:
// carpet, tile and concrete, peeling walls, desks and lab benches, junk,
// cracks in the floor and the holes where it gave way.
'use strict';

// walls are tall: each face is 24 pixels, the bottom 16 in the face row and the top 8
// poking up into the wall above it. Over the top of the walls runs a thick dark frame.
const WALLS = [
  // B1 offices: faded striped wallpaper over a wood wainscot
  { paper: '#7a6e5c', line: '#6e6250', wain: '#4e3e30', wainHi: '#5e4c3a', rail: '#8a7660', base: '#261c16', stain: '#5e5244', frame: ['#2a2019', '#54443a', '#806c5c'] },
  // B2 labs: grubby white tile, green tile lower down
  { paper: '#a2a49c', line: '#8c8e86', wain: '#5e6e68', wainHi: '#6e7e78', rail: '#c0c2ba', base: '#2a3030', stain: '#8a8a78', frame: ['#22252a', '#4a5058', '#76808a'] },
  // B3 containment: bare concrete, hazard stripes
  { paper: '#57554f', line: '#4e4c47', wain: '#3c3a37', wainHi: '#46443f', rail: '#6a6660', base: '#181616', stain: '#46403a', frame: ['#1a1817', '#3a3634', '#5a5450'] },
];
const HOLE_EDGE = ['#3a342e', '#5a5850', '#33312e'];

function bx(c, col, x, y, w, h) { c.fillStyle = col; c.fillRect(x, y, w, h); }

// floors stay quiet and low-contrast so you can see what's on them
function drawFloorTile(c, f, ch, x, y, tx, ty) {
  const r = seeded(tx * 92821 + ty * 6151 + f.level * 7);
  switch (ch) {
    case 'o':   // worn office carpet
      bx(c, '#4e4842', x, y, 16, 16);
      for (let i = 0; i < 4; i++) bx(c, r() < 0.5 ? '#544e47' : '#48423c', x + Math.floor(r() * 15), y + Math.floor(r() * 15), 2, 1);
      break;
    case 't': { // big lab tiles, each a slightly different grubby
      const v = Math.floor(r() * 3);
      bx(c, ['#86847c', '#828078', '#8a887f'][v], x, y, 16, 16);
      bx(c, '#76746c', x, y, 16, 1); bx(c, '#76746c', x, y, 1, 16);
      if (r() < 0.3) bx(c, '#7c7a70', x + 2 + Math.floor(r() * 8), y + 2 + Math.floor(r() * 8), 4, 3);
      break;
    }
    case 'n':   // concrete with seams
      bx(c, '#4a4844', x, y, 16, 16);
      for (let i = 0; i < 5; i++) bx(c, r() < 0.5 ? '#504e49' : '#43413d', x + Math.floor(r() * 16), y + Math.floor(r() * 16), 1, 1);
      if (tx % 3 === 0) bx(c, '#42403c', x, y, 1, 16);
      break;
  }
}

// a soft shadow where the floor meets a wall
function floorShade(c, f, x, y, tx, ty) {
  const wall = (dx, dy) => LIGHT_BLOCK.has(tileOf(f, tx + dx, ty + dy));
  if (wall(0, -1)) { bx(c, 'rgba(10,6,4,0.35)', x, y, 16, 3); bx(c, 'rgba(10,6,4,0.18)', x, y + 3, 16, 2); }
  if (wall(-1, 0)) bx(c, 'rgba(10,6,4,0.25)', x, y, 3, 16);
  if (wall(1, 0)) bx(c, 'rgba(10,6,4,0.15)', x + 14, y, 2, 16);
}

function drawCrack(c, f, x, y, tx, ty) {
  drawFloorTile(c, f, f.theme.floor, x, y, tx, ty);
  const r = seeded(tx * 31 + ty * 17);
  // jagged dark cracks spreading out from the middle
  c.fillStyle = '#121014';
  for (let k = 0; k < 4; k++) {
    let px = 8, py = 8;
    const a = r() * TAU;
    for (let s = 0; s < 7; s++) { px += Math.cos(a) * 1.4 + (r() - 0.5) * 1.5; py += Math.sin(a) * 1.4 + (r() - 0.5) * 1.5; c.fillRect(x + Math.round(px), y + Math.round(py), 1, 1); }
  }
  bx(c, '#121014', x + 6, y + 7, 4, 2);
}

function drawHole(c, f, x, y, tx, ty) {
  bx(c, '#030204', x, y, 16, 16);
  const open = (dx, dy) => tileOf(f, tx + dx, ty + dy) === 'h';
  // broken floor around the edges of the hole
  const edge = HOLE_EDGE[f.level], r = seeded(tx * 7 + ty * 13);
  if (!open(0, -1)) { bx(c, edge, x, y, 16, 3); for (let i = 0; i < 16; i += 3) bx(c, edge, x + i, y + 3, 2, Math.floor(r() * 3)); }
  if (!open(-1, 0)) bx(c, edge, x, y, 2, 16);
  if (!open(1, 0)) bx(c, edge, x + 14, y, 2, 16);
  // you can just make out the floor below
  bx(c, '#0c0a10', x + 4, y + 6, 8, 6);
}

function drawWall(c, f, x, y, tx, ty) {
  const wall = (dx, dy) => LIGHT_BLOCK.has(tileOf(f, tx + dx, ty + dy));
  if (!wall(0, 1)) { drawFace(c, f, x, y, tx, ty, wall); return; }
  // the top of a wall: a thick dark frame, with a bevelled lip wherever it meets a room
  const fr = WALLS[f.level].frame;
  bx(c, fr[0], x, y, 16, 16);
  if (!wall(0, -1)) { bx(c, fr[2], x, y, 16, 1); bx(c, fr[1], x, y + 1, 16, 2); }
  if (!wall(-1, 0)) { bx(c, fr[2], x, y, 1, 16); bx(c, fr[1], x + 1, y, 2, 16); }
  if (!wall(1, 0)) { bx(c, fr[2], x + 15, y, 1, 16); bx(c, fr[1], x + 13, y, 2, 16); }
}

// a wall seen from the room below it: wallpaper, a rail, wainscot, baseboard, and years of neglect
function drawFace(c, f, x, y, tx, ty, wall) {
  const w = WALLS[f.level], r = seeded(tx * 311 + ty * 97 + f.level);
  const top = wall(0, -1) ? y - 8 : y;         // reach up into the wall above when there is one
  const h = y + 16 - top, rows = (a, b) => [top + a, b - a];
  const at = (a, b, col) => { const [yy, hh] = rows(a, b); bx(c, col, x, yy, 16, hh); };
  // the lip of the frame above, then the shadow under it
  at(0, 1, w.frame[2]); at(1, 2, '#140e0a');
  at(2, h - 11, w.paper);
  // wallpaper stripes / wall tile / concrete blotches
  if (f.level === 0) for (let i = 2; i < 16; i += 5) bx(c, w.line, x + i, top + 2, 1, h - 13);
  if (f.level === 1) { for (let i = 0; i < 16; i += 8) bx(c, w.line, x + i, top + 2, 1, h - 13); for (let j = top + 6; j < top + h - 11; j += 6) bx(c, w.line, x, j, 16, 1); }
  if (f.level === 2) for (let i = 0; i < 4; i++) bx(c, w.line, x + Math.floor(r() * 13), top + 3 + Math.floor(r() * (h - 15)), 3, 2);
  // the rail and the lower wall
  at(h - 11, h - 10, w.rail); at(h - 10, h - 9, '#1e1610');
  at(h - 9, h - 2, w.wain);
  if (f.level === 0) for (let i = 3; i < 16; i += 8) { bx(c, w.wainHi, x + i, top + h - 8, 5, 1); bx(c, '#3a2e24', x + i, top + h - 4, 5, 1); }
  if (f.level === 1) for (let i = 0; i < 16; i += 4) bx(c, w.wainHi, x + i, top + h - 9, 1, 7);
  if (f.level === 2) for (let i = 0; i < 16; i += 4) { bx(c, '#b89428', x + i, top + h - 8, 2, 5); bx(c, '#1c1a18', x + i + 2, top + h - 8, 2, 5); }
  at(h - 2, h, w.base);
  // water stains running down, peeling patches, the odd crack
  for (let i = 0; i < 2; i++) if (r() < 0.45) { const sx = x + Math.floor(r() * 13); bx(c, w.stain, sx, top + 2, 2 + Math.floor(r() * 2), 4 + Math.floor(r() * (h - 12))); }
  if (r() < 0.3) bx(c, shade(w.paper, 0.12), x + Math.floor(r() * 11), top + 4 + Math.floor(r() * 4), 4, 3);
  if (r() < 0.25) { const cx = x + 3 + Math.floor(r() * 9); bx(c, '#18120e', cx, top + 4, 1, 4); bx(c, '#18120e', cx + 1, top + 8, 1, 3); }
  // corners: a dark edge where the face meets a doorway or the room's side
  if (!wall(-1, 0)) bx(c, 'rgba(10,6,4,0.5)', x, top + 1, 1, h - 1);
  if (!wall(1, 0)) bx(c, 'rgba(10,6,4,0.5)', x + 15, top + 1, 1, h - 1);
}

function drawFurniture(c, f, ch, x, y, tx, ty) {
  const r = seeded(tx * 1297 + ty * 31 + f.level);
  switch (ch) {
    case 'd':   // office desk with a dead computer and scattered paper
      bx(c, 'rgba(0,0,0,0.35)', x + 1, y + 13, 15, 3);
      bx(c, '#5a4632', x, y + 2, 16, 11); bx(c, '#6e5840', x, y + 2, 16, 2); bx(c, '#3e3022', x + 1, y + 13, 2, 2); bx(c, '#3e3022', x + 13, y + 13, 2, 2);
      bx(c, '#2a2c30', x + 3, y - 3, 8, 6); bx(c, '#0e1014', x + 4, y - 2, 6, 4);
      bx(c, '#d8d4c8', x + 11, y + 5, 4, 3); bx(c, '#e8e4d8', x + 2, y + 8, 5, 3);
      break;
    case 'f':   // filing cabinet, one drawer hanging open
      bx(c, '#4a5058', x + 2, y - 6, 12, 22); bx(c, '#5e646e', x + 3, y - 6, 10, 22);
      for (let i = 0; i < 3; i++) { bx(c, '#3a4048', x + 3, y - 1 + i * 6, 10, 1); bx(c, '#a0a4a8', x + 7, y - 4 + i * 6, 2, 1); }
      bx(c, '#6e747e', x + 3, y + 10, 10, 4); bx(c, '#e8e4d8', x + 4, y + 9, 8, 2);
      break;
    case 'v':   // dead vending machine, glass cracked
      bx(c, '#6a1c22', x + 1, y - 10, 14, 26); bx(c, '#8a2a30', x + 2, y - 10, 12, 26);
      bx(c, '#1a2028', x + 3, y - 7, 8, 14); for (let i = 0; i < 3; i++) bx(c, CANDY[i], x + 4 + i * 2, y - 5 + i * 4, 2, 2);
      bx(c, '#c8d0d8', x + 5, y - 6, 1, 6); bx(c, '#c8d0d8', x + 6, y - 2, 1, 4);
      bx(c, '#2a2a2e', x + 3, y + 10, 8, 3);
      break;
    case 'w':   // water cooler, tipped jug
      bx(c, '#d8dcd8', x + 4, y, 8, 14); bx(c, '#a8acaa', x + 4, y + 12, 8, 2);
      bx(c, '#6aa8d8', x + 5, y - 6, 6, 7); bx(c, '#a8d0f0', x + 6, y - 5, 2, 4);
      break;
    case 'k':   // a sad couch
      bx(c, '#3a5a4a', x, y + 1, 16, 13); bx(c, '#4a6e5a', x, y + 1, 16, 4); bx(c, '#2e4a3c', x, y + 12, 16, 2);
      bx(c, '#c8b890', x + 9, y + 6, 3, 3);
      break;
    case 'b':   // lab bench with glassware
      bx(c, '#c8ccd0', x, y + 1, 16, 5); bx(c, '#e8ecf0', x, y + 1, 16, 1); bx(c, '#5a6068', x, y + 6, 16, 10);
      bx(c, '#a8e8c8', x + 3, y - 2, 2, 4); bx(c, '#e8a8c8', x + 8, y - 1, 3, 3); bx(c, '#3a3e44', x + 12, y - 3, 3, 5);
      break;
    case 'q': { // server rack with a few blinking lights (they're painted on, the blinking is in play.js)
      bx(c, '#16181c', x + 1, y - 10, 14, 26); bx(c, '#24282e', x + 2, y - 10, 12, 26);
      for (let i = 0; i < 6; i++) bx(c, '#101214', x + 3, y - 8 + i * 4, 10, 1);
      break;
    }
    case 's': { // metal shelves with boxes and jars
      bx(c, '#3a3e44', x, y - 8, 16, 24); bx(c, '#4e535a', x + 1, y - 8, 14, 24);
      for (const sy of [-3, 4, 11]) {
        bx(c, '#2a2e34', x + 1, y + sy, 14, 1);
        for (let i = 0; i < 3; i++) if (r() < 0.7) bx(c, ['#8a6a42', '#a8b0a0', '#6a7a8a', '#9a5a3a'][Math.floor(r() * 4)], x + 2 + i * 5, y + sy - 4, 4, 4);
      }
      break;
    }
    case 'x':   // stacked crates
      bx(c, '#5a4428', x + 1, y + 3, 14, 12); bx(c, '#7a5e38', x + 1, y + 3, 14, 3); bx(c, '#4a3820', x + 7, y + 3, 2, 12);
      if (r() < 0.6) { bx(c, '#6a5030', x + 4, y - 3, 9, 7); bx(c, '#8a6c44', x + 4, y - 3, 9, 2); }
      break;
    case 'r': { // a pile of fallen ceiling: chunks of concrete, a bent pipe, a dangling wire
      const col = f.level === 0 ? '#6a665a' : f.level === 1 ? '#8a9090' : '#4a4e54';
      bx(c, 'rgba(0,0,0,0.4)', x, y + 11, 16, 5);
      for (let i = 0; i < 7; i++) { const px = Math.floor(r() * 12), py = Math.floor(r() * 10) + 2, s = 2 + Math.floor(r() * 4); bx(c, shade(col, -0.25), x + px, y + py + 1, s, s); bx(c, col, x + px, y + py, s, s - 1); }
      bx(c, '#7a6a5a', x + 2, y + 4, 12, 1);
      break;
    }
    case 'p': { // a big tank: a containment pod with cloudy green liquid, or rusty pipes
      if (f.level === 2) {
        bx(c, '#2a2e34', x + 1, y - 12, 14, 28); bx(c, '#1e4a3a', x + 3, y - 10, 10, 20);
        bx(c, '#2e6a52', x + 4, y - 4, 8, 13); bx(c, '#6ad8a8', x + 5, y - 9, 1, 8);
        if (r() < 0.5) { bx(c, '#a8e8d0', x + 9, y - 6, 2, 2); bx(c, '#a8e8d0', x + 7, y - 1, 1, 1); }
        bx(c, '#4a4e54', x + 1, y + 10, 14, 6);
      } else {
        bx(c, '#6a4a32', x + 2, y - 8, 5, 24); bx(c, '#6a4a32', x + 9, y - 8, 5, 24); bx(c, '#8a6448', x + 3, y - 8, 1, 24); bx(c, '#8a6448', x + 10, y - 8, 1, 24);
        bx(c, '#4a3424', x, y + 2, 16, 3);
      }
      break;
    }
  }
}
const CANDY = ['#e8c040', '#40a8e8', '#e85a7a'];

// stairs and the elevator are part of the walls, but get their own pictures
function drawSpecial(c, f, ch, x, y, tx, ty) {
  drawWall(c, f, x, y, tx, ty);           // they all sit in a wall face
  if (ch === 'U' || ch === 'D') {
    // a doorway into the stairwell, with steps going up into the light or down into the dark
    bx(c, '#0e0c12', x + 1, y - 5, 14, 21);
    for (let i = 0; i < 6; i++) {
      const yy = ch === 'D' ? y - 3 + i * 3 : y + 13 - i * 3;
      const k = ch === 'D' ? 1 - i * 0.16 : 0.3 + i * 0.13;
      bx(c, shade('#7a7a84', -1 + k), x + 2, yy, 12, 2);
    }
    bx(c, '#c8a020', x + 1, y - 5, 1, 21); bx(c, '#c8a020', x + 14, y - 5, 1, 21);
  } else if (ch === 'V') {
    // steel elevator doors (two tiles wide), with a little floor indicator above (lit in play.js)
    const left = tileOf(f, tx - 1, ty) !== 'V';
    bx(c, '#3a3e44', x, y - 6, 16, 22);
    bx(c, '#7a8088', left ? x + 2 : x, y - 3, left ? 14 : 14, 19);
    bx(c, '#9aa0a8', left ? x + 3 : x, y - 3, 12, 19);
    bx(c, '#4a5058', left ? x + 15 : x, y - 3, 1, 19);
  } else if (ch === 'P') {
    bx(c, '#2a2c30', x + 3, y - 3, 10, 12); bx(c, '#4a4e54', x + 4, y - 2, 8, 10);
    bx(c, '#2a2c30', x + 5, y + 4, 6, 1);
  }
}

function drawDecal(c, d) {
  const x = d.x, y = d.y, r = seeded(d.r + 1);
  switch (d.kind) {
    case 'paper': bx(c, '#d8d4c8', x, y, 5, 4); bx(c, '#a8a49a', x + 1, y + 1, 3, 1); if (d.r % 2) { bx(c, '#e8e4d8', x + 3, y + 2, 4, 3); } break;
    case 'stain': c.fillStyle = 'rgba(30,20,10,0.35)'; c.fillRect(x, y + 1, 7, 3); c.fillRect(x + 1, y, 5, 5); break;
    case 'chair': bx(c, '#2a2c34', x, y, 6, 5); bx(c, '#3a3e48', x, y, 6, 2); bx(c, '#1a1a20', x + 2, y + 5, 2, 2); break;
    case 'puddle': c.fillStyle = 'rgba(80,110,140,0.35)'; c.fillRect(x - 2, y + 1, 11, 3); c.fillRect(x, y, 7, 5); c.fillStyle = 'rgba(200,220,240,0.35)'; c.fillRect(x + 1, y + 1, 2, 1); break;
    case 'glass': for (let i = 0; i < 5; i++) bx(c, '#c8e0f0', x + Math.floor(r() * 8), y + Math.floor(r() * 6), 1, 1); break;
    case 'goo': c.fillStyle = 'rgba(60,20,70,0.6)'; c.fillRect(x - 1, y + 1, 10, 4); c.fillRect(x + 1, y, 6, 6); c.fillStyle = 'rgba(160,80,180,0.5)'; c.fillRect(x + 2, y + 1, 1, 1); break;
    case 'rust': c.fillStyle = 'rgba(80,28,18,0.45)'; c.fillRect(x, y + 1, 8, 3); c.fillRect(x + 2, y, 4, 5); c.fillRect(x + 7, y + 3, 3, 1); break;
    case 'grate': bx(c, '#26282c', x, y, 10, 8); for (let i = 1; i < 10; i += 2) bx(c, '#121316', x + i, y + 1, 1, 6); break;
  }
}

function buildFloorCanvas(f) {
  const cv = document.createElement('canvas'); cv.width = MW * TS; cv.height = MH * TS;
  const c = cv.getContext('2d');
  for (let ty = 0; ty < MH; ty++) for (let tx = 0; tx < MW; tx++) {
    const ch = f.g[ty][tx], x = tx * TS, y = ty * TS;
    if (ch === '#') drawWall(c, f, x, y, tx, ty);
    else if ('UDVP'.includes(ch)) drawSpecial(c, f, ch, x, y, tx, ty);
    else if (ch === 'c') drawCrack(c, f, x, y, tx, ty);
    else if (ch === 'h') drawHole(c, f, x, y, tx, ty);
    else drawFloorTile(c, f, f.theme.floor, x, y, tx, ty);
    if (!LIGHT_BLOCK.has(ch) && ch !== 'h') floorShade(c, f, x, y, tx, ty);
  }
  for (const d of f.decals) if (f.g[Math.floor(d.y / TS)][Math.floor(d.x / TS)] === f.theme.floor) drawDecal(c, d);
  // furniture goes on the floor picture, and again on its own layer so it can be redrawn
  // over anyone standing behind it
  const fv = document.createElement('canvas'); fv.width = cv.width; fv.height = cv.height;
  const fc = fv.getContext('2d');
  for (let ty = 0; ty < MH; ty++) for (let tx = 0; tx < MW; tx++) {
    const ch = f.g[ty][tx];
    if (SOLID.has(ch) && !'#UDVP'.includes(ch)) { drawFurniture(c, f, ch, tx * TS, ty * TS, tx, ty); drawFurniture(fc, f, ch, tx * TS, ty * TS, tx, ty); }
  }
  f.canvas = cv; f.furn = fv;
}

// the floor gave way here: repaint just that bit
function repaintTile(f, tx, ty) {
  const c = f.canvas.getContext('2d');
  for (const [dx, dy] of [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1]]) {
    const x = tx + dx, y = ty + dy, ch = tileOf(f, x, y);
    if (ch === 'h') drawHole(c, f, x * TS, y * TS, x, y);
    else if (ch === 'c') { drawCrack(c, f, x * TS, y * TS, x, y); floorShade(c, f, x * TS, y * TS, x, y); }
  }
}
