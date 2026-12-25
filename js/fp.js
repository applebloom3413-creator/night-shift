// fp.js — the first-person test (open the game with ?fp in the address). The same facility
// and the same shift, seen through your own eyes like an old PlayStation horror game:
// chunky polygons with wobbly corners, pixel textures, room lights baked into the walls,
// fog, colour banding, and your flashlight throwing real shadows.
'use strict';

const WALL_H = 1.6, EYE = 1.0;
const FP_SPEED = 0.62, FP_TURN = 0.03, FP_HIT = 3.5;
const PITCH_MIN = -1.1, PITCH_MAX = 0.75;   // how far you can look down and up
const FP_BASE = [[0.12, 0.105, 0.095], [0.09, 0.093, 0.1], [0.07, 0.062, 0.06]];   // how dark each floor is with no lights

const FP = {
  renderer: null, scene: null, camera: null, flash: null, near: null, exitLight: null,
  groups: new Map(),        // floor -> its built world
  shown: null,
  boards: new Map(),        // item or 'weeper' -> its billboard
  look: 0, lookY: 0,        // how far you've dragged to look around since last frame
  lookSpeed: 1,             // from the setup menu (main.js)
};

// ---------------------------------------------------------------- PlayStation-ish materials

// Phong lighting for the flashlight, plus baked room light (the `bake` attribute), plus
// vertices that snap to a coarse grid so everything wobbles a little as you move
function psxMaterial(opts) {
  const m = new THREE.MeshPhongMaterial(Object.assign({ specular: 0x000000, shininess: 0 }, opts));
  m.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 bake;\nvarying vec3 vBake;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vBake = bake;
        gl_Position.xy = floor(gl_Position.xy / gl_Position.w * vec2(160.0, 90.0) + 0.5) / vec2(160.0, 90.0) * gl_Position.w;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vBake;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vBake;')
      // PlayStation colours: 32 shades per channel, with an ordered dither
      .replace('#include <dithering_fragment>', `#include <dithering_fragment>
        vec2 dq = mod(floor(gl_FragCoord.xy), 4.0);
        float dth = (4.0 * mod(2.0 * mod(dq.x, 2.0) + 3.0 * mod(dq.y, 2.0), 4.0) + mod(2.0 * floor(dq.x / 2.0) + 3.0 * floor(dq.y / 2.0), 4.0) + 0.5) / 16.0;
        gl_FragColor.rgb = floor(gl_FragColor.rgb * 31.0 + dth) / 31.0;`);
  };
  return m;
}

function canvasTex(w, h, paint) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  paint(cv.getContext('2d'));
  return pixelTex(cv);
}
function pixelTex(cv) {
  const t = new THREE.CanvasTexture(cv);
  t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.generateMipmaps = false;
  return t;
}

const fpMats = new Map();
function fpMat(key, make) {
  let m = fpMats.get(key);
  if (!m) { m = psxMaterial({ map: make() }); fpMats.set(key, m); }
  return m;
}

// ---------------------------------------------------------------- textures (mostly the top-down art, reused)

// a little pretend map around one tile, so the top-down painters can draw a wall face
function fakeFloor(L, ch, left = '#') {
  return { level: L, theme: THEMES[L], g: [['#', '#', '#'], [left, ch, '#'], ['o', 'o', 'o']] };
}

function wallTex(L, v) {
  return fpMat('wall' + L + ':' + v, () => canvasTex(16, 24, c => {
    const f = { level: L, theme: THEMES[L] };
    drawFace(c, f, 0, 8, 3 + v * 7, 5 + v * 3, () => true);
  }));
}
function specialTex(L, ch, left) {
  return fpMat('sp' + L + ch + left, () => canvasTex(16, 24, c => drawSpecial(c, fakeFloor(L, ch, left), ch, 0, 8, 1, 1)));
}
function floorTex(L, v) {
  return fpMat('floor' + L + ':' + v, () => canvasTex(16, 16, c => drawFloorTile(c, { level: L }, THEMES[L].floor, 0, 0, 2 + v * 3, 7 + v)));
}
function crackTex(L) {
  return fpMat('crack' + L, () => canvasTex(16, 16, c => drawCrack(c, { level: L, theme: THEMES[L] }, 0, 0, 4, 9)));
}
function ceilTex(L, broken) {
  return fpMat('ceil' + L + broken, () => canvasTex(16, 16, c => {
    const col = ['#8a8478', '#a0a29a', '#3e3c3a'][L], line = ['#6a6458', '#808278', '#323030'][L];
    bx(c, col, 0, 0, 16, 16); bx(c, line, 0, 0, 16, 1); bx(c, line, 0, 0, 1, 16);
    if (L === 0) { bx(c, '#7a7262', 5, 6, 6, 4); bx(c, '#7e786a', 7, 5, 3, 1); }   // a water stain
    if (L === 2) { bx(c, '#4a4440', 0, 7, 16, 3); bx(c, '#2a2826', 0, 10, 16, 1); }  // a pipe
    if (broken) { bx(c, '#2a2420', 3, 3, 10, 10); bx(c, '#1a1614', 4, 4, 8, 8); bx(c, '#5a5048', 9, 8, 1, 6); }
  }));
}
function pitTex() {
  return fpMat('pit', () => canvasTex(16, 16, c => { bx(c, '#0c0a0a', 0, 0, 16, 16); bx(c, '#1a1614', 3, 4, 5, 3); bx(c, '#161210', 10, 9, 4, 4); }));
}

// furniture: little 16x16 pictures for the fronts, sides and tops of boxes
const FURN_PAINT = {
  wood: c => { bx(c, '#5a4632', 0, 0, 16, 16); for (let i = 2; i < 16; i += 5) bx(c, '#4e3c2a', 0, i, 16, 1); },
  woodTop: c => { bx(c, '#6e5840', 0, 0, 16, 16); bx(c, '#d8d4c8', 9, 3, 5, 4); bx(c, '#e8e4d8', 2, 9, 6, 4); bx(c, '#5a4632', 0, 15, 16, 1); },
  drawers: c => { bx(c, '#5a4632', 0, 0, 16, 16); bx(c, '#3e3022', 0, 0, 16, 1); for (const y of [5, 10]) bx(c, '#3e3022', 0, y, 16, 1); for (const y of [2, 7, 12]) bx(c, '#a89470', 6, y, 4, 1); },
  metal: c => { bx(c, '#5e646e', 0, 0, 16, 16); bx(c, '#6e747e', 0, 0, 16, 1); bx(c, '#4a5058', 0, 15, 16, 1); },
  cabinet: c => { bx(c, '#5e646e', 0, 0, 16, 16); for (const y of [5, 10]) bx(c, '#3a4048', 0, y, 16, 1); for (const y of [2, 7, 12]) bx(c, '#a0a4a8', 6, y, 4, 1); bx(c, '#e8e4d8', 3, 11, 9, 1); },
  vend: c => { bx(c, '#8a2a30', 0, 0, 16, 16); bx(c, '#1a2028', 2, 2, 9, 10); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) bx(c, CANDY[(i + j) % 3], 3 + i * 3, 3 + j * 3, 2, 2); bx(c, '#c8d0d8', 5, 3, 1, 5); bx(c, '#2a2a2e', 3, 13, 7, 2); bx(c, '#c8c040', 12, 4, 2, 3); },
  vendSide: c => { bx(c, '#6a1c22', 0, 0, 16, 16); bx(c, '#7a2228', 0, 0, 2, 16); },
  rack: c => { bx(c, '#16181c', 0, 0, 16, 16); for (let i = 1; i < 16; i += 3) bx(c, '#24282e', 1, i, 14, 2); for (let i = 0; i < 6; i++) bx(c, i % 3 ? '#3aff6a' : '#ffb03a', 2 + (i % 2) * 10, 2 + i * 2.4 | 0, 1, 1); },
  shelf: c => { bx(c, '#3a3e44', 0, 0, 16, 16); for (const y of [0, 5, 10, 15]) bx(c, '#2a2e34', 0, y, 16, 1); const r = seeded(5); for (const y of [1, 6, 11]) for (let i = 0; i < 3; i++) if (r() < 0.7) bx(c, ['#8a6a42', '#a8b0a0', '#6a7a8a', '#9a5a3a'][Math.floor(r() * 4)], 1 + i * 5, y, 4, 4); },
  crate: c => { bx(c, '#7a5e38', 0, 0, 16, 16); for (const y of [0, 5, 10, 15]) bx(c, '#5a4428', 0, y, 16, 1); bx(c, '#5a4428', 0, 0, 1, 16); bx(c, '#5a4428', 15, 0, 1, 16); bx(c, '#6a5030', 1, 1, 14, 1); },
  couch: c => { bx(c, '#3a5a4a', 0, 0, 16, 16); bx(c, '#4a6e5a', 0, 0, 16, 5); bx(c, '#2e4a3c', 0, 14, 16, 2); bx(c, '#c8b890', 10, 7, 3, 3); },
  benchFront: c => { bx(c, '#5a6068', 0, 0, 16, 16); bx(c, '#c8ccd0', 0, 0, 16, 3); bx(c, '#3a4048', 8, 4, 1, 12); bx(c, '#a0a4a8', 6, 8, 1, 2); bx(c, '#a0a4a8', 10, 8, 1, 2); },
  benchTop: c => { bx(c, '#d8dce0', 0, 0, 16, 16); bx(c, '#a8e8c8', 3, 4, 2, 3); bx(c, '#e8a8c8', 9, 6, 3, 3); bx(c, '#3a3e44', 12, 2, 2, 2); },
  tank: c => { bx(c, '#2a2e34', 0, 0, 16, 16); bx(c, '#1e4a3a', 2, 1, 12, 14); bx(c, '#2e6a52', 3, 6, 10, 9); bx(c, '#6ad8a8', 4, 2, 1, 10); bx(c, '#a8e8d0', 10, 4, 2, 2); bx(c, '#a8e8d0', 8, 9, 1, 1); },
  pipe: c => { bx(c, '#6a4a32', 0, 0, 16, 16); bx(c, '#8a6448', 3, 0, 2, 16); bx(c, '#4a3424', 0, 6, 16, 2); },
  rubble: c => { bx(c, '#5a5650', 0, 0, 16, 16); bx(c, '#4a4640', 3, 4, 6, 5); bx(c, '#6a665e', 9, 9, 5, 4); },
  cooler: c => { bx(c, '#d8dcd8', 0, 0, 16, 16); bx(c, '#a8acaa', 0, 12, 16, 4); bx(c, '#3a6aa8', 6, 6, 4, 2); },
  jug: c => { bx(c, '#6aa8d8', 0, 0, 16, 16); bx(c, '#a8d0f0', 3, 2, 3, 10); },
  screen: c => { bx(c, '#2a2c30', 0, 0, 16, 16); bx(c, '#0e1014', 2, 2, 12, 10); bx(c, '#1a2a24', 3, 3, 4, 2); },
};
const furnMat = key => fpMat('f:' + key, () => canvasTex(16, 16, FURN_PAINT[key]));

// what each piece of furniture is made of: boxes of [width, depth, height, lift off the floor,
// push toward its back, textures front/side/top]
function furnBoxes(ch, L, r) {
  const T = (front, side = front, top = side) => ({ front, side, top });
  switch (ch) {
    case 'd': return [[0.9, 0.55, 0.48, 0, 0, T('drawers', 'wood', 'woodTop')], [0.34, 0.1, 0.26, 0.48, 0.15, T('screen', 'metal', 'metal')]];
    case 'f': return [[0.55, 0.5, 1.0, 0, 0, T('cabinet', 'metal')]];
    case 'v': return [[0.8, 0.6, 1.35, 0, 0, T('vend', 'vendSide')]];
    case 'w': return [[0.35, 0.35, 0.7, 0, 0, T('cooler')], [0.26, 0.26, 0.3, 0.7, 0, T('jug')]];
    case 'k': return [[0.95, 0.5, 0.45, 0, 0, T('couch')]];
    case 'b': return [[0.95, 0.6, 0.55, 0, 0, T('benchFront', 'metal', 'benchTop')]];
    case 'q': return [[0.8, 0.7, 1.4, 0, 0, T('rack', 'metal')]];
    case 's': return [[0.9, 0.4, 1.3, 0, 0, T('shelf', 'metal')]];
    case 'x': return r() < 0.6 ? [[0.7, 0.7, 0.6, 0, 0, T('crate')], [0.5, 0.5, 0.42, 0.6, 0.05, T('crate')]] : [[0.75, 0.75, 0.6, 0, 0, T('crate')]];
    case 'r': { const out = []; for (let i = 0; i < 5; i++) { const s = 0.15 + r() * 0.25; out.push([s, s, s * 0.8, 0, (r() - 0.5) * 0.5, T('rubble'), (r() - 0.5) * 0.6]); } return out; }
    case 'p': return L === 2 ? [[0.8, 0.8, 1.45, 0, 0, T('tank', 'tank', 'metal')]] : [[0.22, 0.22, WALL_H, 0, 0.1, T('pipe'), -0.22], [0.22, 0.22, WALL_H, 0, 0.1, T('pipe'), 0.22]];
  }
  return [];
}

// ---------------------------------------------------------------- baked light

function floorLights(f) {
  const out = [];
  for (const row of f.cells) for (const cell of row) {
    if (!cell.light) continue;
    const o = cellOrigin(cell.cx, cell.cy);
    out.push({ x: o.x + 4.5, z: o.y + 3, y: WALL_H - 0.1, col: cell.light.color.map(v => v / 255), i: cell.light.i, r: 7 });
  }
  return out;
}

// how much light reaches a point (x, y, z) facing (nx, ny, nz); (sx, sz) is where to check walls from
function bakeAt(f, lights, x, y, z, nx, ny, nz, sx, sz) {
  const b = FP_BASE[f.level], out = [b[0], b[1], b[2]];
  for (const L of lights) {
    const dx = L.x - x, dy = L.y - y, dz = L.z - z, d = Math.hypot(dx, dy, dz);
    if (d >= L.r) continue;
    if (!los(f, L.x * TS, L.z * TS, sx * TS, sz * TS)) continue;
    const lam = Math.max(0, (dx * nx + dy * ny + dz * nz) / (d || 1));
    const k = (1 - d / L.r) ** 2 * L.i * (0.35 + 0.65 * lam) * 1.3;
    out[0] += L.col[0] * k; out[1] += L.col[1] * k; out[2] += L.col[2] * k;
  }
  return out;
}

// ---------------------------------------------------------------- building a floor

function newBatch() { return { pos: [], uv: [], nrm: [], bake: [], idx: [] }; }

// a quad from four corners (counterclockwise, seen from the front)
function pushQuad(B, f, lights, pts, n) {
  const base = B.pos.length / 3;
  const cx = (pts[0][0] + pts[2][0]) / 2, cz = (pts[0][2] + pts[2][2]) / 2;
  const uvs = [[0, 0], [1, 0], [1, 1], [0, 1]];
  pts.forEach((p, i) => {
    B.pos.push(p[0], p[1], p[2]); B.nrm.push(n[0], n[1], n[2]); B.uv.push(uvs[i][0], uvs[i][1]);
    const sx = p[0] + n[0] * 0.08 + (cx - p[0]) * 0.1, sz = p[2] + n[2] * 0.08 + (cz - p[2]) * 0.1;
    B.bake.push(...bakeAt(f, lights, p[0], p[1], p[2], n[0], n[1], n[2], sx, sz));
  });
  B.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
}

// an upright face: centre (cx, cz), facing n = [nx, nz], `e` out from the centre, `hw` half as wide
function pushFace(B, f, lights, cx, cz, n, e, hw, y0, y1) {
  const lx = -n[1], lz = n[0];                       // "left", as seen from in front
  const fx = cx + n[0] * e, fz = cz + n[1] * e;
  const L = [fx + lx * hw, fz + lz * hw], R = [fx - lx * hw, fz - lz * hw];
  pushQuad(B, f, lights, [[L[0], y0, L[1]], [R[0], y0, R[1]], [R[0], y1, R[1]], [L[0], y1, L[1]]], [n[0], 0, n[1]]);
}
function pushFlat(B, f, lights, x0, z0, x1, z1, y, up) {
  if (up) pushQuad(B, f, lights, [[x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0]], [0, 1, 0]);
  else pushQuad(B, f, lights, [[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]], [0, -1, 0]);
}

const DIRS4 = [[0, 1], [0, -1], [1, 0], [-1, 0]];

function buildFloorWorld(f) {
  const L = f.level, lights = floorLights(f), batches = new Map();
  const batch = mat => { let b = batches.get(mat); if (!b) { b = newBatch(); batches.set(mat, b); } return b; };
  const wallAt = (x, y) => LIGHT_BLOCK.has(tileOf(f, x, y));
  const hash = (x, y) => ((x * 73856093) ^ (y * 19349663)) >>> 0;
  const group = new THREE.Group();

  for (let ty = 0; ty < MH; ty++) for (let tx = 0; tx < MW; tx++) {
    const ch = f.g[ty][tx], h = hash(tx, ty);
    if (wallAt(tx, ty)) {
      // a face on every side that looks into an open tile
      for (const [dx, dz] of DIRS4) {
        if (wallAt(tx + dx, ty + dz)) continue;
        let mat = wallTex(L, h % 6);
        if ('UDP'.includes(ch)) mat = specialTex(L, ch, '#');
        if (ch === 'V') mat = specialTex(L, 'V', tileOf(f, tx - 1, ty) === 'V' ? 'V' : '#');
        pushFace(batch(mat), f, lights, tx + 0.5, ty + 0.5, [dx, dz], 0.5, 0.5, 0, WALL_H);
      }
      continue;
    }
    // ceiling everywhere you can stand; a broken tile now and then
    pushFlat(batch(ceilTex(L, h % 23 === 0)), f, lights, tx, ty, tx + 1, ty + 1, WALL_H, false);
    if (ch === 'h') {
      // a hole: a pit going down into the dark
      pushFlat(batch(pitTex()), f, lights, tx, ty, tx + 1, ty + 1, -1.4, true);
      for (const [dx, dz] of DIRS4) if (tileOf(f, tx + dx, ty + dz) !== 'h') pushFace(batch(pitTex()), f, lights, tx + 0.5, ty + 0.5, [-dx, -dz], -0.5, 0.5, -1.4, 0);
      continue;
    }
    pushFlat(batch(ch === 'c' ? crackTex(L) : floorTex(L, h % 4)), f, lights, tx, ty, tx + 1, ty + 1, 0, true);
    if (SOLID.has(ch)) addFurniture(batch, f, lights, ch, tx, ty, wallAt);
  }

  for (const [mat, B] of batches) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(B.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(B.nrm, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(B.uv, 2));
    g.setAttribute('bake', new THREE.Float32BufferAttribute(B.bake, 3));
    g.setIndex(B.idx);
    const mesh = new THREE.Mesh(g, mat);
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
  }

  // ceiling lights: little glowing panels (they flicker in fpUpdate)
  group.userData.fixtures = [];
  for (const row of f.cells) for (const cell of row) {
    const o = cellOrigin(cell.cx, cell.cy);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.45, 0.18), new THREE.MeshBasicMaterial({ color: 0x2a2624, fog: true }));
    m.rotation.x = Math.PI / 2; m.position.set(o.x + 4.5, WALL_H - 0.02, o.y + 3);
    group.add(m);
    group.userData.fixtures.push({ mesh: m, light: cell.light });
  }
  // the elevator: a light on the panel and one over the doors (red until it's fixed)
  if (L === 0) {
    const o = cellOrigin(FAC.elevCell[0], FAC.elevCell[1]);
    const led = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.1), new THREE.MeshBasicMaterial({ color: 0xff3a2a }));
    led.position.set(o.x + 6.5, 1.0, o.y + 1.01);
    const bar = new THREE.Mesh(new THREE.PlaneGeometry(0.75, 0.08), new THREE.MeshBasicMaterial({ color: 0xc84030 }));
    bar.position.set(o.x + 4, 1.42, o.y + 1.01);
    group.add(led, bar);
    group.userData.led = led; group.userData.bar = bar;
  }
  return group;
}

function addFurniture(batch, f, lights, ch, tx, ty, wallAt) {
  // its back goes against a wall, if there is one
  let front = [0, 1], against = false;
  if (wallAt(tx, ty - 1)) { front = [0, 1]; against = true; }
  else if (wallAt(tx, ty + 1)) { front = [0, -1]; against = true; }
  else if (wallAt(tx - 1, ty)) { front = [1, 0]; against = true; }
  else if (wallAt(tx + 1, ty)) { front = [-1, 0]; against = true; }
  const left = [-front[1], front[0]], r = seeded(tx * 1297 + ty * 31 + f.level);
  for (const [w, d, h, lift, push, tex, side = 0] of furnBoxes(ch, f.level, r)) {
    const back = (against ? 0.5 - d / 2 - 0.03 : 0) + push;
    const cx = tx + 0.5 - front[0] * back + left[0] * side, cz = ty + 0.5 - front[1] * back + left[1] * side;
    const y0 = lift, y1 = lift + h;
    pushFace(batch(furnMat(tex.front)), f, lights, cx, cz, front, d / 2, w / 2, y0, y1);
    pushFace(batch(furnMat(tex.side)), f, lights, cx, cz, [-front[0], -front[1]], d / 2, w / 2, y0, y1);
    pushFace(batch(furnMat(tex.side)), f, lights, cx, cz, left, w / 2, d / 2, y0, y1);
    pushFace(batch(furnMat(tex.side)), f, lights, cx, cz, [-left[0], -left[1]], w / 2, d / 2, y0, y1);
    const hx = Math.abs(front[0]) * d / 2 + Math.abs(left[0]) * w / 2, hz = Math.abs(front[1]) * d / 2 + Math.abs(left[1]) * w / 2;
    pushFlat(batch(furnMat(tex.top)), f, lights, cx - hx, cz - hz, cx + hx, cz + hz, y1, true);
  }
}

// ---------------------------------------------------------------- billboards (things and the Weeper)

const boardMats = new Map();
function boardMat(cv) {
  let m = boardMats.get(cv);
  if (!m) { m = psxMaterial({ map: pixelTex(cv), alphaTest: 0.5, side: THREE.DoubleSide }); boardMats.set(cv, m); }
  return m;
}
// the Weeper's eyes shine through the dark and the fog
const eyeMats = new Map();
function eyesMat(cv) {
  let m = eyeMats.get(cv);
  if (!m) { m = psxMaterial({ map: pixelTex(cv), alphaTest: 0.5, side: THREE.DoubleSide, fog: false }); eyeMats.set(cv, m); }
  return m;
}
function makeBoard(w, h) {
  const g = new THREE.PlaneGeometry(w, h);
  g.translate(0, h / 2, 0);
  g.setAttribute('bake', new THREE.Float32BufferAttribute(new Float32Array(12), 3));
  const m = new THREE.Mesh(g, boardMat(ART.items.gear));
  FP.scene.add(m);
  return m;
}
function placeBoard(m, cv, x, z, scale, glow = 0, mat = boardMat(cv)) {
  if (m.material !== mat) m.material = mat;
  m.scale.set(cv.width * scale / m.geometry.parameters.width, cv.height * scale / m.geometry.parameters.height, 1);
  m.position.set(x, m.position.y, z);
  m.rotation.y = Math.atan2(FP.camera.position.x - x, FP.camera.position.z - z);
  const f = floorNow(), b = bakeAt(f, FP.shown.userData.lights, x, 0.6, z, 0, 1, 0, x, z), a = m.geometry.attributes.bake;
  for (let i = 0; i < 4; i++) a.setXYZ(i, b[0] + glow, b[1] + glow, b[2] + glow * 0.8);
  a.needsUpdate = true;
  m.visible = true;
}

function syncBoards() {
  const seen = new Set(), t = G.frame;
  for (const it of Shift.items) {
    if (it.floor !== Play.floor) continue;
    let m = FP.boards.get(it);
    if (!m) { m = makeBoard(1, 1); FP.boards.set(it, m); }
    // things you can pick up glint every so often, so you can spot them in the dark
    const glint = (t + Shift.items.indexOf(it) * 37) % 70 < 8 ? 0.6 : 0.12;
    m.position.y = 0.02 + Math.sin(t / 20 + it.x) * 0.02;
    placeBoard(m, ART.items[it.kind], it.x / TS, (it.y - 4) / TS, 1 / 20, glint);
    seen.add(it);
  }
  const Wp = Weeper;
  if (Wp.floor === Play.floor && Wp.state !== 'gone') {
    let m = FP.boards.get('weeper');
    if (!m) { m = makeBoard(1, 1); m.castShadow = true; FP.boards.set('weeper', m); }
    // pick which way it seems to face, from where you're standing
    const wa = { down: Math.PI / 2, up: -Math.PI / 2, left: Math.PI, right: 0 }[Wp.dir];
    const toYou = Math.atan2(Play.p.y - Wp.y, Play.p.x - Wp.x);
    const rel = ((wa - toYou) % TAU + TAU * 1.5) % TAU - Math.PI;
    const look = Math.abs(rel) < Math.PI / 4 ? 'down' : Math.abs(rel) > Math.PI * 3 / 4 ? 'up' : rel > 0 ? 'left' : 'right';
    m.position.y = 0;
    placeBoard(m, ART.weeper[look][Math.floor(Wp.anim / 10) % 2], Wp.x / TS, (Wp.y - 4) / TS, 1 / 20);
    seen.add('weeper');
    if (weeperEyesShow() && look !== 'up') {
      let e = FP.boards.get('eyes');
      if (!e) { e = makeBoard(1, 1); FP.boards.set('eyes', e); }
      // just in front of its face, so it doesn't flicker against the picture
      const cx = FP.camera.position.x - Wp.x / TS, cz = FP.camera.position.z - (Wp.y - 4) / TS, cd = Math.max(0.01, Math.hypot(cx, cz));
      e.position.y = 0;
      placeBoard(e, ART.weeperEyes[look], Wp.x / TS + cx / cd * 0.03, (Wp.y - 4) / TS + cz / cd * 0.03, 1 / 20, 1.6, eyesMat(ART.weeperEyes[look]));
      seen.add('eyes');
    }
  }
  for (const [k, m] of FP.boards) {
    if (seen.has(k)) continue;
    if (k !== 'weeper' && k !== 'eyes' && !Shift.items.includes(k)) { FP.scene.remove(m); m.geometry.dispose(); FP.boards.delete(k); }
    else m.visible = false;
  }
}

// ---------------------------------------------------------------- each frame

function fpInit() {
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  FP.renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: false });
  FP.renderer.setPixelRatio(1); FP.renderer.setSize(W, H, false);
  FP.renderer.shadowMap.enabled = true;
  FP.renderer.shadowMap.type = THREE.BasicShadowMap;
  FP.scene = new THREE.Scene();
  FP.scene.background = new THREE.Color(0x0c0808);
  FP.scene.fog = new THREE.Fog(0x0c0808, 2.5, 13);
  FP.camera = new THREE.PerspectiveCamera(68, W / H, 0.05, 30);
  // the flashlight, and a little light from you so it's never totally black right in front of you
  FP.flash = new THREE.SpotLight(0xfff0d0, 2.2, 15, 0.46, 0.5, 1);
  FP.flash.castShadow = true;
  FP.flash.shadow.mapSize.set(512, 512); FP.flash.shadow.camera.near = 0.1; FP.flash.shadow.camera.far = 12; FP.flash.shadow.bias = -0.002;
  FP.scene.add(FP.flash, FP.flash.target);
  FP.near = new THREE.PointLight(0xb8b0d8, 0.35, 2.6, 1);
  FP.exitLight = new THREE.PointLight(0x78ff8c, 0, 6, 1);
  FP.scene.add(FP.near, FP.exitLight);
}

function fpShow(f) {
  // a new shift means a whole new facility: throw the old one away
  for (const [fl, g] of FP.groups) if (!FAC.floors.includes(fl)) { FP.scene.remove(g); g.traverse(o => o.geometry && o.geometry.dispose()); FP.groups.delete(fl); }
  let g = FP.groups.get(f);
  if (g && f.fpDirty) { FP.scene.remove(g); g.traverse(o => o.geometry && o.geometry.dispose()); g = null; }
  if (!g) { g = buildFloorWorld(f); g.userData.lights = floorLights(f); f.fpDirty = false; FP.groups.set(f, g); FP.scene.add(g); }
  for (const [, other] of FP.groups) other.visible = other === g;
  FP.shown = g;
}

// a stick pushed a little turns you a little; pushed all the way, it turns you fast
const curve = v => Math.sign(v) * v * v;

function moveFP() {
  const p = Play.p, f = floorNow(), ax = Input.axes;
  // the left stick walks (and steps sideways); without one, Up/Down walk and Left/Right turn
  let fwd = -ax.my, side = ax.mx, turn = 0;
  if (!fwd && !side) {
    fwd = (Input.held.up ? 1 : 0) - (Input.held.down ? 1 : 0);
    turn = (Input.held.right ? 1 : 0) - (Input.held.left ? 1 : 0);
  }
  // the right stick (or dragging the screen) looks around, up and down too
  const ls = FP.lookSpeed;
  p.ang += turn * FP_TURN * ls + curve(ax.lx) * 0.042 * ls + FP.look;
  p.pitch = clamp(p.pitch - curve(ax.ly) * 0.03 * ls - FP.lookY, PITCH_MIN, PITCH_MAX);
  FP.look = FP.lookY = 0;
  p.fx = Math.cos(p.ang); p.fy = Math.sin(p.ang);
  p.sneak = !!Input.held.b;
  const len = Math.hypot(fwd, side);
  if (len > 1) { fwd /= len; side /= len; }
  p.moving = len > 0.05;
  const sp = runSpeed() * FP_SPEED;
  if (p.moving) {
    const dx = (p.fx * fwd - p.fy * side) * sp, dy = (p.fy * fwd + p.fx * side) * sp;
    if (!fpBlocked(f, p.x + dx, p.y)) p.x += dx;
    if (!fpBlocked(f, p.x, p.y + dy)) p.y += dy;
    p.anim += sp;
    p.stepT -= sp;
    if (p.stepT <= 0) {
      p.stepT = 10;
      Audio.step(p.anim % 20 < 10, stepVolume());
      if (heavyHands() && Math.random() < 0.3) Audio.clank(0.04);
    }
    markSeen();
  }
  checkFloorUnderFeet();
}
const fpBlocked = (f, x, y) => solidPx(f, x - FP_HIT, y - FP_HIT) || solidPx(f, x + FP_HIT, y - FP_HIT) || solidPx(f, x - FP_HIT, y + FP_HIT) || solidPx(f, x + FP_HIT, y + FP_HIT);

function drawPlayFP() {
  if (!FP.renderer) fpInit();
  const p = Play.p, f = floorNow();
  fpShow(f);
  // your eyes, bobbing a little as you walk
  const bob = p.moving ? Math.sin(p.anim * 0.35) * 0.03 : 0;
  const sh = Play.shake ? 0.04 : 0;
  const cam = FP.camera, x = p.x / TS, z = p.y / TS;
  cam.position.set(x + rand(-1, 1) * sh, EYE + bob + rand(-1, 1) * sh, z + rand(-1, 1) * sh);
  const cp = Math.cos(p.pitch), dx = Math.cos(p.ang) * cp, dy = Math.sin(p.pitch), dz = Math.sin(p.ang) * cp;
  cam.lookAt(cam.position.x + dx, cam.position.y + dy - bob * 0.5, cam.position.z + dz);
  // the flashlight, held a bit low and to the right
  Play.lightOn = flashlightOn();
  FP.flash.visible = Play.lightOn;
  // with the light off you can barely see past your nose
  const fog = FP.scene.fog;
  fog.far += ((Play.lightOn ? 14 : 6) - fog.far) * 0.15;
  fog.near += ((Play.lightOn ? 2.5 : 1) - fog.near) * 0.15;
  FP.near.intensity = Play.lightOn ? 0.35 : 0.1;
  const rx = -Math.sin(p.ang), rz = Math.cos(p.ang);
  FP.flash.position.set(x + rx * 0.12, EYE - 0.2, z + rz * 0.12);
  FP.flash.target.position.set(x + dx * 5, EYE - 0.35 + dy * 5, z + dz * 5);
  FP.near.position.set(x, EYE, z);
  // ceiling lights flicker; the elevator lights change when it's fixed
  const t = G.frame;
  for (const fx of FP.shown.userData.fixtures) {
    const L = fx.light;
    if (!L) { fx.mesh.material.color.setRGB(0.14, 0.13, 0.12); continue; }
    let k = 1;
    if (L.flicker) k = 0.85 + 0.15 * Math.sin(t * 0.7 + fx.mesh.position.x) * Math.sin(t * 0.13 + fx.mesh.position.z) + (Math.random() < 0.02 * L.flicker ? -0.6 : 0);
    k *= 0.75;
    fx.mesh.material.color.setRGB(L.color[0] / 255 * k, L.color[1] / 255 * k, L.color[2] / 255 * k);
  }
  if (FP.shown.userData.led) {
    FP.shown.userData.led.material.color.set(Shift.fixed ? 0x5aff7a : t % 60 < 30 ? 0xff3a2a : 0x5a1010);
    FP.shown.userData.bar.material.color.set(Shift.fixed ? 0x5aff7a : 0xc84030);
  }
  const e = elevatorSpot();
  FP.exitLight.intensity = Play.floor === 0 && Shift.fixed ? 1.4 : 0;
  FP.exitLight.position.set(e.x / TS, 1.2, e.y / TS - 0.2);
  syncBoards();

  FP.renderer.render(FP.scene, cam);
  ctx.drawImage(FP.renderer.domElement, 0, 0);
  // what you're carrying, held in front of you
  const heavy = Play.carry.find(k => PARTS[k].heavy);
  if (heavy) { const img = ART.items[heavy]; ctx.drawImage(img, W / 2 - img.width * 2, H - img.height * 3 + 6 + Math.round(bob * 60), img.width * 4, img.height * 4); }
  if (Play.pop) drawText(ctx, Play.pop.text, Math.round(W / 2 - textWidth(Play.pop.text) / 2), 120 - Math.round((70 - Play.pop.t) / 6), Play.pop.color, '#000');
  Light.post(G.frame);
  drawHUD();
}

// the top-down floor picture gets repainted when the floor breaks; the 3D one has to be rebuilt
const repaintTile2D = repaintTile;
repaintTile = (f, tx, ty) => { repaintTile2D(f, tx, ty); f.fpDirty = true; };

// drag across the game picture to look around; a quick tap still counts as A
(() => {
  const el = document.getElementById('screen-wrap');
  let id = null, lx = 0, ly = 0, moved = 0;
  el.addEventListener('pointerdown', e => { e.preventDefault(); id = e.pointerId; lx = e.clientX; ly = e.clientY; moved = 0; Audio.unlock(); try { el.setPointerCapture(id); } catch (err) {} });
  el.addEventListener('pointermove', e => {
    if (e.pointerId !== id) return;
    const dx = e.clientX - lx, dy = e.clientY - ly; lx = e.clientX; ly = e.clientY;
    moved += Math.abs(dx) + Math.abs(dy);
    FP.look += dx * 0.006 * FP.lookSpeed; FP.lookY += dy * 0.006 * FP.lookSpeed;
  });
  el.addEventListener('pointerup', e => { if (e.pointerId !== id) return; id = null; if (moved < 10) { Input.down('a'); Input.up('a'); } });
  el.addEventListener('pointercancel', () => { id = null; });
  const keys = document.getElementById('keys');
  if (keys) keys.innerHTML = '<b>Up/Down</b> walk &nbsp;&middot;&nbsp; <b>Left/Right</b> turn (drag the screen to look around) &nbsp;&middot;&nbsp; <b>R</b> run &nbsp;&middot;&nbsp; <b>F</b> flashlight on/off &nbsp;&middot;&nbsp; <b>A</b> or click to pick up and use things &nbsp;&middot;&nbsp; hold <b>B</b> to tiptoe &nbsp;&middot;&nbsp; <b>Enter</b> for your work order';
})();
