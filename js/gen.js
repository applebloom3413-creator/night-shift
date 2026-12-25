// gen.js — builds the facility fresh for every shift: three floors going down,
// each a grid of rooms with doorways, furniture, junk, broken lights and weak floors.
// Every floor uses the same grid, so falling through a hole lands you in the same
// spot one floor down.
'use strict';

const TS = 16;
const CW = 10, CH = 8;                 // one room cell, walls included (9x7 tiles inside)
const GX = 4, GY = 3;                  // rooms per floor
const MW = GX * CW + 1, MH = GY * CH + 1;
const FLOOR_COUNT = 3;

// tiles: '#' wall | floors: 'o' office carpet, 't' lab tile, 'n' concrete
// 'U'/'D' stairs up/down, 'V' elevator doors, 'P' elevator panel (both in the wall)
// 'c' cracked floor, 'h' hole
// furniture: d desk, f filing cabinet, v vending machine, w water cooler, k couch,
//   b lab bench, q server rack, s shelf, x crates, r rubble, p tank
const SOLID = new Set([...'#VPUDdfvwkbqsxrp']);
const LIGHT_BLOCK = new Set([...'#VPUD']);           // walls stop light and eyes; furniture doesn't

const THEMES = [
  { name: 'OFFICES',     floor: 'o', rooms: ['office', 'office', 'breakroom', 'storage', 'office'] },
  { name: 'LABS',        floor: 't', rooms: ['lab', 'lab', 'storage', 'server', 'lab'] },
  { name: 'CONTAINMENT', floor: 'n', rooms: ['cell', 'cell', 'storage', 'pipes', 'cell'] },
];

// what goes in each kind of room: [tile, how many, 'wall' (against a wall) | 'mid' | 'any']
const FURNISH = {
  office:    [['d', 3, 'mid'], ['f', 2, 'wall'], ['x', 1, 'wall']],
  breakroom: [['v', 1, 'wall'], ['w', 1, 'wall'], ['k', 1, 'wall'], ['d', 1, 'mid']],
  storage:   [['s', 3, 'wall'], ['x', 3, 'any']],
  lab:       [['b', 3, 'wall'], ['b', 1, 'mid'], ['s', 1, 'wall']],
  server:    [['q', 4, 'wall'], ['q', 1, 'mid']],
  cell:      [['p', 1, 'mid'], ['x', 2, 'wall'], ['s', 1, 'wall']],
  pipes:     [['p', 2, 'wall'], ['x', 2, 'any']],
  stairs: [], elevator: [],
};

const cellOrigin = (cx, cy) => ({ x: cx * CW + 1, y: cy * CH + 1 });
const cellAt = (tx, ty) => ({ cx: Math.min(GX - 1, Math.floor((tx - 1) / CW)), cy: Math.min(GY - 1, Math.floor((ty - 1) / CH)) });

function genFacility(seed) {
  const rng = seeded(seed);
  const ri = (a, b) => a + Math.floor(rng() * (b - a + 1));
  const elevCell = [ri(1, 2), 0];
  let stairCell;
  do { stairCell = [ri(0, GX - 1), ri(0, GY - 1)]; } while (Math.abs(stairCell[0] - elevCell[0]) + Math.abs(stairCell[1] - elevCell[1]) < 2);
  const floors = [];
  for (let L = 0; L < FLOOR_COUNT; L++) floors.push(genFloor(L, rng, ri, elevCell, stairCell));
  placeCracks(floors, rng, ri, elevCell, stairCell);
  return { floors, elevCell, stairCell };
}

function genFloor(L, rng, ri, elevCell, stairCell) {
  const th = THEMES[L];
  const g = Array.from({ length: MH }, () => Array(MW).fill('#'));
  const cells = [];
  for (let cy = 0; cy < GY; cy++) {
    cells.push([]);
    for (let cx = 0; cx < GX; cx++) {
      let type = th.rooms[ri(0, th.rooms.length - 1)];
      if (cx === stairCell[0] && cy === stairCell[1]) type = 'stairs';
      if (L === 0 && cx === elevCell[0] && cy === elevCell[1]) type = 'elevator';
      cells[cy].push({ cx, cy, type, seen: false, light: null });
      const o = cellOrigin(cx, cy);
      for (let y = o.y; y < o.y + CH - 1; y++) for (let x = o.x; x < o.x + CW - 1; x++) g[y][x] = th.floor;
    }
  }
  // connect every room (a random maze of doorways), then add a few extra loops so you can run in circles
  const key = (x, y) => x + ',' + y;
  const seen = new Set([key(0, 0)]), stack = [[0, 0]], edges = [];
  while (stack.length) {
    const [x, y] = stack[stack.length - 1];
    const nb = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => [x + dx, y + dy])
      .filter(([a, b]) => a >= 0 && b >= 0 && a < GX && b < GY && !seen.has(key(a, b)));
    if (!nb.length) { stack.pop(); continue; }
    const n = nb[Math.floor(rng() * nb.length)];
    seen.add(key(n[0], n[1])); edges.push([x, y, n[0], n[1]]); stack.push(n);
  }
  for (let i = 0; i < 3; i++) {
    const x = ri(0, GX - 1), y = ri(0, GY - 1);
    if (rng() < 0.5 && x < GX - 1) edges.push([x, y, x + 1, y]);
    else if (y < GY - 1) edges.push([x, y, x, y + 1]);
  }
  for (const [ax, ay, bx, by] of edges) carveDoor(g, ax, ay, bx, by, ri, th.floor, rng() < 0.12);
  // tall walls: the top row of each room, under a wall, is that wall's face (bottom-up so it doesn't spread)
  for (let y = MH - 1; y > 0; y--) for (let x = 0; x < MW; x++)
    if (g[y][x] === th.floor && g[y - 1][x] === '#' && !isDoorTile(g, x, y)) g[y][x] = '#';

  // the stairwell and the elevator, set into the wall faces
  const so = cellOrigin(stairCell[0], stairCell[1]);
  if (L > 0) g[so.y][so.x + 1] = 'U';
  if (L < FLOOR_COUNT - 1) g[so.y][so.x + 7] = 'D';
  if (L === 0) {
    const eo = cellOrigin(elevCell[0], elevCell[1]);
    g[eo.y][eo.x + 3] = 'V'; g[eo.y][eo.x + 4] = 'V'; g[eo.y][eo.x + 6] = 'P';
  }

  // furniture and junk, never blocking the way
  for (const row of cells) for (const cell of row) {
    const spec = FURNISH[cell.type].slice();
    if (cell.type !== 'stairs' && cell.type !== 'elevator' && rng() < 0.45) spec.push(['r', ri(1, 2), 'any']);   // collapsed ceiling
    for (const [ch, n, where] of spec) for (let i = 0; i < n; i++) placeOne(g, cell, ch, where, ri, th.floor);
  }

  // junk on the floor (just pictures, you can walk over them)
  const decals = [];
  const DECALS = [['paper', 'stain', 'paper', 'chair', 'puddle'], ['glass', 'puddle', 'paper', 'stain', 'glass'], ['goo', 'puddle', 'rust', 'goo', 'grate']][L];
  for (let i = 0; i < 70; i++) {
    const x = ri(1, MW - 2), y = ri(1, MH - 2);
    if (g[y][x] === th.floor) decals.push({ x: x * TS + ri(0, 12), y: y * TS + ri(0, 12), kind: DECALS[ri(0, DECALS.length - 1)], r: ri(0, 99) });
  }

  // ceiling lights: most are broken. Deeper floors only have red emergency lights left.
  for (const row of cells) for (const cell of row) {
    const roll = rng();
    if (cell.type === 'elevator') cell.light = { color: [255, 70, 60], i: 0.55, flicker: 2 };
    else if (cell.type === 'stairs') cell.light = { color: [90, 255, 140], i: 0.4, flicker: 0 };
    else if (L === 0) cell.light = roll < 0.2 ? { color: [235, 240, 210], i: 0.5 } : roll < 0.6 ? { color: [235, 240, 210], i: 0.5, flicker: 8 } : null;
    else if (L === 1) cell.light = roll < 0.4 ? { color: [200, 230, 255], i: 0.45, flicker: 10 } : null;
    else cell.light = roll < 0.3 ? { color: [255, 60, 50], i: 0.4, flicker: 4 } : null;
  }
  return { level: L, g, cells, decals, theme: th, stress: new Map(), canvas: null };
}

function carveDoor(g, ax, ay, bx, by, ri, fl, open) {
  if (ay === by) {                          // side by side: a gap in the wall between them
    const x = Math.max(ax, bx) * CW, y0 = ay * CH + 1;
    if (open) for (let y = y0 + 1; y < y0 + CH - 2; y++) g[y][x] = fl;
    else { const y = y0 + ri(1, CH - 4); g[y][x] = fl; g[y + 1][x] = fl; }
  } else {                                  // one above the other
    const y = Math.max(ay, by) * CH, x0 = ax * CW + 1;
    if (open) for (let x = x0 + 2; x < x0 + CW - 3; x++) g[y][x] = fl;
    else { const x = x0 + ri(2, CW - 5); g[y][x] = fl; g[y][x + 1] = fl; }
  }
}

// a doorway is floor sitting on a wall line
const isDoorTile = (g, x, y) => (x % CW === 0 || y % CH === 0) && g[y][x] !== '#' && !SOLID.has(g[y][x]);

function nearDoorOrSpecial(g, x, y) {
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    const t = g[y + dy] && g[y + dy][x + dx];
    if (t === undefined) continue;
    if (isDoorTile(g, x + dx, y + dy) || 'UDVP'.includes(t)) return true;
  }
  return false;
}

function placeOne(g, cell, ch, where, ri, fl) {
  const o = cellOrigin(cell.cx, cell.cy);
  for (let tries = 0; tries < 14; tries++) {
    const x = o.x + ri(0, CW - 2), y = o.y + ri(0, CH - 2);
    if (g[y][x] !== fl) continue;
    const nearWall = g[y - 1][x] === '#' || g[y + 1][x] === '#' || g[y][x - 1] === '#' || g[y][x + 1] === '#';
    if (where === 'wall' && !nearWall) continue;
    if (where === 'mid' && nearWall) continue;
    if (nearDoorOrSpecial(g, x, y)) continue;
    g[y][x] = ch;
    if (!allConnected(g)) { g[y][x] = fl; continue; }
    return;
  }
}

// can you still walk from any open tile to every other open tile?
function allConnected(g) {
  let start = null, total = 0;
  for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) if (!SOLID.has(g[y][x]) && g[y][x] !== 'h') { total++; if (!start) start = [x, y]; }
  const seen = new Uint8Array(MW * MH), q = [start];
  seen[start[1] * MW + start[0]] = 1;
  let n = 0;
  for (let i = 0; i < q.length; i++) {
    const [x, y] = q[i]; n++;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= MW || ny >= MH || seen[ny * MW + nx]) continue;
      const t = g[ny][nx];
      if (SOLID.has(t) || t === 'h') continue;
      seen[ny * MW + nx] = 1; q.push([nx, ny]);
    }
  }
  return n === total;
}

// weak spots in the floor. Whatever is underneath gets cleared, so you always land on open floor.
function placeCracks(floors, rng, ri, elevCell, stairCell) {
  for (let L = 0; L < FLOOR_COUNT - 1; L++) {
    const f = floors[L], below = floors[L + 1];
    let patches = 0;
    for (let tries = 0; tries < 60 && patches < 3; tries++) {
      const cx = ri(0, GX - 1), cy = ri(0, GY - 1);
      if ((cx === elevCell[0] && cy === elevCell[1]) || (cx === stairCell[0] && cy === stairCell[1])) continue;
      const o = cellOrigin(cx, cy), w = ri(2, 3), h = 2;
      const x0 = o.x + ri(1, CW - 2 - w), y0 = o.y + ri(1, CH - 2 - h);
      let ok = true;
      for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) if (f.g[y][x] !== f.theme.floor || nearDoorOrSpecial(f.g, x, y)) ok = false;
      if (!ok) continue;
      for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) {
        f.g[y][x] = 'c';
        if (SOLID.has(below.g[y][x])) below.g[y][x] = below.theme.floor;
      }
      patches++;
    }
  }
}

// ---------------------------------------------------------------- asking about the map

const tileOf = (f, tx, ty) => (tx < 0 || ty < 0 || tx >= MW || ty >= MH) ? '#' : f.g[ty][tx];
const solidPx = (f, x, y) => SOLID.has(tileOf(f, Math.floor(x / TS), Math.floor(y / TS)));
const blocksLight = (f, x, y) => LIGHT_BLOCK.has(tileOf(f, Math.floor(x / TS), Math.floor(y / TS)));
const tileCenter = (tx, ty) => ({ x: tx * TS + 8, y: ty * TS + 12 });

function los(f, x0, y0, x1, y1) {
  const d = Math.hypot(x1 - x0, y1 - y0), n = Math.ceil(d / 4);
  for (let i = 1; i < n; i++) if (blocksLight(f, x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n)) return false;
  return true;
}

// how far light reaches in each direction from (x, y); going up it lights the face of the wall
function castRays(f, x, y, r, n = 200) {
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = i / n * TAU, dx = Math.cos(a), dy = Math.sin(a);
    let d = 0;
    while (d < r) { d += 2; if (blocksLight(f, x + dx * d, y + dy * d)) break; }
    out[i] = Math.min(r, d + (dy < -0.2 ? 22 : 3));
  }
  return out;
}

// shortest walk between two tiles, avoiding holes
function findPath(f, sx, sy, gx, gy) {
  const open = (x, y) => { const t = tileOf(f, x, y); return !SOLID.has(t) && t !== 'h'; };
  if (!open(gx, gy)) return [];
  const prev = new Int32Array(MW * MH).fill(-1), start = sy * MW + sx, goal = gy * MW + gx;
  prev[start] = start;
  const q = [start];
  for (let qi = 0; qi < q.length; qi++) {
    const c = q[qi];
    if (c === goal) break;
    const cx = c % MW, cy = (c / MW) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cx + dx, ny = cy + dy, ni = ny * MW + nx;
      if (nx < 0 || ny < 0 || nx >= MW || ny >= MH || prev[ni] !== -1 || !open(nx, ny)) continue;
      prev[ni] = c; q.push(ni);
    }
  }
  if (prev[goal] === -1) return [];
  const path = [];
  for (let c = goal; c !== start; c = prev[c]) path.push([c % MW, (c / MW) | 0]);
  return path.reverse();
}

// a random open floor tile in a room, for putting things
function randomSpot(f, cx, cy, ri) {
  const o = cellOrigin(cx, cy);
  for (let t = 0; t < 40; t++) {
    const x = o.x + ri(0, CW - 2), y = o.y + ri(0, CH - 2);
    if (f.g[y][x] === f.theme.floor && !nearDoorOrSpecial(f.g, x, y)) return [x, y];
  }
  return null;
}
