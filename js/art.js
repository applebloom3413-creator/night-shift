// art.js — sprites painted with the Pix painter: you, the things you pick up,
// and the test anomaly (the Weeper), plus its jumpscare close-up.
'use strict';

const ART = { you: {}, weeper: {}, items: {} };

// ---------------------------------------------------------------- you: the new hire

const YOU = { skin: '#d8a882', hat: '#e8c030', hatDk: '#b08a18', suit: '#d8682a', suitDk: '#a04818', belt: '#3a3030', boot: '#2a2224', eye: '#201820', lamp: '#fff4c0' };

// 14x22, feet at (7, 21). A hard hat, an orange Company jumpsuit, work boots.
function youPix(dir, f) {
  const p = new Pix(14, 22);
  const side = dir === 'left' || dir === 'right';
  if (side) {
    p.rect(5, 17, 2, f ? 3 : 4, YOU.suitDk); p.rect(7, 17, 2, f ? 4 : 3, YOU.suit);
    p.rect(5, f ? 19 : 20, 3, 2, YOU.boot); p.rect(7, f ? 20 : 19, 3, 2, YOU.boot);
  } else {
    p.rect(4, 17, 2, f ? 3 : 4, YOU.suit); p.rect(8, 17, 2, f ? 4 : 3, YOU.suit);
    p.rect(4, f ? 19 : 20, 2, 2, YOU.boot); p.rect(8, f ? 20 : 19, 2, 2, YOU.boot);
  }
  p.rect(side ? 4 : 3, 10, side ? 6 : 8, 7, YOU.suit);
  p.rect(side ? 4 : 3, 15, side ? 6 : 8, 1, YOU.belt);
  if (side) { p.rect(6, 11, 2, 5, YOU.suitDk); p.set(7, 16, YOU.skin); }
  else { p.rect(2, 11, 1, 5, YOU.suitDk); p.rect(11, 11, 1, 5, YOU.suitDk); p.set(2, 16, YOU.skin); p.set(11, 16, YOU.skin); }
  if (dir === 'down') { p.rect(5, 11, 1, 3, '#e8e8e8'); p.rect(8, 11, 1, 3, '#e8e8e8'); p.set(9, 12, '#3a8ad8'); }   // reflective stripes and a name badge
  if (dir === 'up') p.rect(4, 11, 6, 2, '#e8e8e8');
  // head
  p.ellipse(7, 7, 4.2, 3.8, YOU.skin);
  if (dir === 'down') { p.set(5, 8, YOU.eye); p.set(9, 8, YOU.eye); }
  else if (side) p.set(9, 8, YOU.eye);
  // hard hat with a little lamp
  p.ellipse(7, 4.5, 5, 3, YOU.hat);
  p.rect(1, 5, 12, 1, YOU.hatDk);
  if (dir === 'down') p.rect(6, 3, 2, 2, YOU.lamp);
  if (side) { p.rect(11, 4, 2, 2, YOU.lamp); }
  p.outline();
  return dir === 'left' ? p.flipX() : p;
}

// ---------------------------------------------------------------- the Weeper (a test anomaly: rename me!)
// Hates light. Eats batteries. Cried once. (It's still crying.)

const WP = { skin: '#c8c4cc', skinDk: '#8e8a96', hair: '#14121a', tear: '#0a080e', cloth: '#5a5664' };

// 18x32, feet at (9, 31): tall, thin, hunched, long arms, hair hanging over its face
function weeperPix(dir, f) {
  const p = new Pix(18, 32);
  const side = dir === 'left' || dir === 'right';
  // legs, too thin
  p.rect(6, 23, 2, f ? 7 : 8, WP.skinDk); p.rect(10, 23, 2, f ? 8 : 7, WP.skinDk);
  // a ragged hospital gown
  p.poly([4, 12, 14, 12, 15, 25, 3, 25], WP.cloth);
  for (let x = 3; x < 15; x += 3) p.set(x, 25, null);
  // long arms that hang down past its knees
  if (side) { p.rect(8, 13, 2, 15, WP.skin); p.rect(8, 27, 3, 2, WP.skinDk); }
  else { p.rect(1, 13, 2, 15, WP.skin); p.rect(15, 13, 2, 15, WP.skin); p.rect(0, 27, 3, 2, WP.skinDk); p.rect(15, 27, 3, 2, WP.skinDk); }
  // head, hanging forward
  p.ellipse(side ? 10 : 9, 7, 4.5, 5, WP.skin);
  if (dir === 'up') p.ellipse(9, 7, 5, 5.5, WP.hair);
  else if (side) { p.rect(5, 1, 7, 4, WP.hair, true); p.rect(5, 1, 3, 12, WP.hair); p.set(12, 7, WP.tear); p.rect(12, 8, 1, 4, WP.tear, true); }
  else {
    p.rect(4, 1, 11, 3, WP.hair, true);
    p.rect(4, 2, 2, 12, WP.hair); p.rect(13, 2, 2, 12, WP.hair);
    p.rect(6, 6, 2, 2, WP.tear); p.rect(10, 6, 2, 2, WP.tear);      // empty eyes
    p.rect(6, 8, 1, 4, WP.tear, true); p.rect(11, 8, 1, 5, WP.tear, true);   // black tears
    p.rect(8, 10, 2, 1, '#3a2a30');
  }
  p.outline();
  return dir === 'left' ? p.flipX() : p;
}

// its face, right up against yours. 160x90, drawn big.
function weeperFacePix() {
  const p = new Pix(160, 90);
  p.ellipse(80, 54, 44, 50, WP.skin);
  // shading down the sides of the face
  p.ellipse(80, 54, 44, 50, WP.skinDk, WP.skin);
  p.ellipse(84, 52, 36, 46, WP.skin, WP.skinDk);
  // hair hanging down on both sides
  // hair: a dark curtain parted in the middle, hanging down both sides
  p.ellipse(80, 22, 46, 20, WP.hair);
  p.poly([34, 14, 62, 10, 50, 34, 44, 90, 26, 90, 32, 40], WP.hair);
  p.poly([98, 10, 126, 14, 128, 40, 134, 90, 116, 90, 110, 34], WP.hair);
  p.poly([62, 10, 98, 10, 92, 22, 80, 18, 68, 22], WP.hair);
  // huge hollow eyes
  p.ellipse(62, 40, 11, 13, '#0a080e'); p.ellipse(100, 40, 11, 13, '#0a080e');
  p.ellipse(62, 41, 4, 5, '#2a1018'); p.ellipse(100, 41, 4, 5, '#2a1018');
  p.set(64, 37, '#f0e8f0'); p.set(102, 37, '#f0e8f0');
  // black tears running all the way down
  for (const [x, len] of [[56, 40], [60, 46], [68, 30], [96, 44], [104, 38], [107, 26]]) p.rect(x, 50, 2, len, '#0a080e', [WP.skin, WP.skinDk]);
  // the mouth, open in a wail
  p.ellipse(81, 74, 12, 14, '#14080c');
  p.ellipse(81, 78, 7, 8, '#060204');
  for (let x = 72; x < 92; x += 4) p.rect(x, 61, 2, 3, '#d8d0c0', '#14080c');
  p.outline();
  return p;
}

// ---------------------------------------------------------------- things to pick up

function gearPix() {
  const p = new Pix(11, 11);
  p.ellipse(5.5, 5.5, 4, 4, '#9aa0a8');
  for (const [x, y] of [[4, 0], [4, 9], [0, 4], [9, 4], [1, 1], [8, 1], [1, 8], [8, 8]]) p.rect(x, y, 2, 2, '#9aa0a8');
  p.ellipse(5.5, 5.5, 1.6, 1.6, '#3a3e44');
  p.set(3, 3, '#d8dce0');
  p.outline();
  return p;
}
function fusePix() {
  const p = new Pix(11, 6);
  p.rect(2, 1, 7, 4, '#a8d0e8'); p.rect(3, 2, 5, 1, '#e8f4ff');
  p.rect(0, 1, 2, 4, '#c0c4cc'); p.rect(9, 1, 2, 4, '#c0c4cc');
  p.rect(4, 3, 3, 1, '#e08a3a');
  p.outline();
  return p;
}
function wirePix() {
  const p = new Pix(10, 10);
  p.ellipse(5, 5, 4.5, 4.5, '#c87838'); p.ellipse(5, 5, 2, 2, '#5a3018');
  for (let i = 0; i < 3; i++) p.set(2 + i * 2, 2 + (i % 2), '#e8a868');
  p.line(8, 6, 10, 9, '#c87838');
  p.outline();
  return p;
}
function motorPix() {           // heavy
  const p = new Pix(16, 12);
  p.rect(1, 2, 12, 9, '#5a6068'); p.rect(1, 2, 12, 2, '#7a8088');
  for (let x = 3; x < 12; x += 2) p.rect(x, 5, 1, 5, '#c87838');
  p.rect(13, 5, 3, 3, '#a0a4a8');
  p.rect(2, 11, 3, 1, '#2a2c30'); p.rect(9, 11, 3, 1, '#2a2c30');
  p.outline();
  return p;
}
function cellPix() {            // heavy: a big power cell
  const p = new Pix(12, 15);
  p.rect(1, 2, 10, 12, '#2a2c30');
  for (let y = 4; y < 13; y += 4) { p.rect(1, y, 10, 2, '#e8c030'); }
  p.rect(4, 0, 4, 2, '#a0a4a8');
  p.rect(5, 6, 2, 3, '#7aff8a');
  p.outline();
  return p;
}
function batteryPix() {         // for your flashlight
  const p = new Pix(6, 10);
  p.rect(0, 1, 6, 9, '#3aa860'); p.rect(0, 1, 6, 2, '#2a2c30'); p.rect(2, 0, 2, 1, '#c0c4cc');
  p.rect(2, 5, 2, 1, '#e8ffe8');
  p.outline();
  return p;
}
function bagPix() {             // your work bag, for small parts
  const p = new Pix(10, 10);
  p.rect(3, 0, 4, 1, '#5a3a1e'); p.rect(2, 1, 1, 2, '#5a3a1e'); p.rect(7, 1, 1, 2, '#5a3a1e');   // the strap
  p.rect(0, 3, 10, 7, '#8a5a2e'); p.rect(0, 3, 10, 3, '#a8703a');                               // the bag and its flap
  p.rect(4, 5, 2, 2, '#e8c040');                                                                  // the buckle
  p.outline();
  return p;
}
// the Weeper's eyes, catching the light: just the shine, same size as its picture so it lines up
function weeperEyesPix(dir) {
  const p = new Pix(18, 32), side = dir === 'left' || dir === 'right';
  if (dir === 'up') return p;
  if (side) { p.set(12, 7, '#e8f0ff'); p.set(12, 9, '#7a8aa8'); p.set(12, 11, '#5a6a88'); }
  else {
    p.set(6, 6, '#e8f0ff'); p.set(11, 6, '#e8f0ff'); p.set(7, 7, '#9aa8c8'); p.set(10, 7, '#9aa8c8');
    p.set(6, 9, '#7a8aa8'); p.set(11, 10, '#7a8aa8'); p.set(6, 11, '#4a5a78'); p.set(11, 12, '#4a5a78');   // wet tear trails
  }
  return dir === 'left' ? p.flipX() : p;
}

function filePix() {            // a classified file
  const p = new Pix(10, 8);
  p.rect(0, 1, 10, 7, '#c8a868'); p.rect(0, 0, 4, 1, '#c8a868');
  p.rect(2, 3, 6, 2, '#a82828');
  p.outline();
  return p;
}

// what each part is called, and whether it's heavy
const PARTS = {
  gear:    { name: 'GEAR',       heavy: false },
  fuse:    { name: 'FUSE',       heavy: false },
  wire:    { name: 'WIRE SPOOL', heavy: false },
  motor:   { name: 'MOTOR',      heavy: true },
  cell:    { name: 'POWER CELL', heavy: true },
  battery: { name: 'BATTERY',    heavy: false },
  file:    { name: 'FILE',       heavy: false },
};

function buildArt() {
  for (const d of ['down', 'up', 'left', 'right']) {
    ART.you[d] = [youPix(d, 0).canvas(), youPix(d, 1).canvas()];
    ART.weeper[d] = [weeperPix(d, 0).canvas(), weeperPix(d, 1).canvas()];
    ART.weeperEyes = ART.weeperEyes || {};
    ART.weeperEyes[d] = weeperEyesPix(d).canvas();
  }
  ART.items = { gear: gearPix().canvas(), fuse: fusePix().canvas(), wire: wirePix().canvas(), motor: motorPix().canvas(), cell: cellPix().canvas(), battery: batteryPix().canvas(), file: filePix().canvas() };
  ART.weeperFace = weeperFacePix().canvas();
  ART.bag = bagPix().canvas();
}
