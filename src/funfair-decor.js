// How the Funfair looks: its surfaces, the rides and stalls one can bump into (props), and the
// scenery that is only there to be looked at — canopies, signs, strings of lights, and the Ferris
// wheel and the roller coaster turning outside the fence.
import * as THREE from 'three';
import { FACING, SITE_A, SITE_B, SUPPLY, TILES, awning, cable, onWall, stencilPlane } from './decor.js';
import { Kit, blob, limb, merge, paint } from './geo.js';
import { worldMaterial } from './surfaces.js';
import { blobPoints, canvasTexture, newCanvas, patches, pick, stroke, tile, tracePoints } from './textures.js';
import { mulberry32 } from './utils.js';

Object.assign(TILES, { sand: 512, grass: 512, path: 256, fence: 256, stripeRed: 128, stripeTeal: 128, stripeYellow: 128, canvas: 256, siding: 128, hedge: 160, checker: 128 });

const CREAM = 0xfff1d2, RED = 0xf2453a, TEAL = 0x1fb0b0, YELLOW = 0xffc83a, BLUE = 0x3a8cf0, PINK = 0xff7fb0, GREEN = 0x5dbb46;
const PURPLE = 0x8a5ad0, INK = 0x241a38, IRON = 0x5a5f80, WOOD = 0xb0774a, GOLD = 0xf5b731, WATER = 0x5fd0f0, WHITE = 0xffffff;
const BRIGHT = [RED, BLUE, YELLOW, GREEN, PINK, PURPLE];
const TAU = Math.PI * 2;

// ---------------- surfaces ----------------
const stripes = (color, dark) => tile(512, 9, '#fff3da', (g, rng, put) => {
  for (const x of [0, 256]) {
    g.fillStyle = color; g.fillRect(x, 0, 128, 512);
    g.fillStyle = dark; g.fillRect(x + 120, 0, 8, 512);
    g.fillStyle = '#e8d3b0'; g.fillRect(x + 248, 0, 8, 512);
  }
  for (let i = 0; i < 20; i++) {
    const len = 30 + rng() * 80;
    put(rng() * 512, rng() * 512, 90, () => { g.fillStyle = i % 2 ? 'rgba(255,255,255,0.35)' : 'rgba(70,30,60,0.14)'; stroke(g, 0, -len / 2, (rng() - 0.5) * 6, len / 2, 3); });
  }
});

// Upright boards, `n` to the tile.
const boards = (seed, n, colors, light, dark) => tile(512, seed, dark, (g, rng, put) => {
  const w = 512 / n;
  for (let i = 0; i < n; i++) {
    g.fillStyle = colors[i % colors.length]; g.fillRect(i * w + 2, 0, w - 5, 512);
    g.fillStyle = light; g.fillRect(i * w + 3, 0, 4, 512);
    for (let j = 0; j < 4; j++) {
      const x = (i + 0.25 + rng() * 0.6) * w, len = 60 + rng() * 150, bow = (rng() - 0.5) * 8;
      put(x, rng() * 512, 220, () => { g.fillStyle = 'rgba(60,40,90,0.13)'; stroke(g, 0, -len / 2, 0, len / 2, 2.4, bow); });
    }
  }
});

export function funfairMaterials(mats) {
  if (mats.grass) return;
  const grass = tile(1024, 41, '#8ed257', (g, rng, put) => {
    patches(g, rng, put, 1024, 16, ['#9bdc62', '#82c74d', '#94d75c'], 80, 220, 0.7);
    for (let i = 0; i < 150; i++) {
      const n = 3 + rng() * 3 | 0, color = pick(['#6fb540', '#77bd46', '#b1e876'], rng), at = Array.from({ length: n }, () => [(rng() - 0.5) * 20, 12 + rng() * 16]);
      put(rng() * 1024, rng() * 1024, 40, () => { g.fillStyle = color; at.forEach(([lean, h], j) => stroke(g, j * 6, 0, j * 6 + lean, -h, 3.4)); });
    }
    for (let i = 0; i < 34; i++) {
      const petal = pick(['#ffffff', '#ffe27a', '#ffb3d0'], rng);
      put(rng() * 1024, rng() * 1024, 14, () => {
        g.fillStyle = petal; for (let j = 0; j < 5; j++) { g.beginPath(); g.arc(Math.cos(j * 1.257) * 5, Math.sin(j * 1.257) * 5, 3.6, 0, 7); g.fill(); }
        g.fillStyle = '#f5a623'; g.beginPath(); g.arc(0, 0, 3, 0, 7); g.fill();
      });
    }
  });
  const path = tile(512, 43, '#cfae7e', (g, rng, put) => { // cobbles
    for (let row = 0; row < 8; row++) for (let col = 0; col < 8; col++) {
      const x = col * 64 + (row % 2) * 32, y = row * 64, color = pick(['#f3e0b4', '#ecd6a6', '#f8e8c2', '#e6cc9c'], rng), r = 18 + rng() * 6;
      put(x, y, 70, () => {
        g.fillStyle = color; g.beginPath(); g.roundRect(3, 3, 57, 56, r); g.fill();
        g.fillStyle = 'rgba(255,252,236,0.7)'; stroke(g, 14, 12, 44, 11, 3);
      });
    }
  });
  const hedge = tile(512, 47, '#2f7a3c', (g, rng, put) => {
    patches(g, rng, put, 512, 60, ['#3c9145', '#358640', '#46a04c'], 26, 52, 0.9);
    for (let i = 0; i < 170; i++) {
      const r = 8 + rng() * 9, pts = blobPoints(rng, r, r * 0.7, 6, 0.2), color = pick(['#5cb858', '#4dab50', '#79cf62'], rng);
      put(rng() * 512, rng() * 512, 24, () => { g.fillStyle = '#25653a'; g.save(); g.translate(1.5, 3); tracePoints(g, pts); g.fill(); g.restore(); g.fillStyle = color; tracePoints(g, pts); g.fill(); });
    }
  });
  const checker = tile(256, 49, '#fff3da', (g) => { g.fillStyle = '#b48be8'; g.fillRect(0, 0, 128, 128); g.fillRect(128, 128, 128, 128); });
  const red = stripes('#f0483c', '#c9322f');
  Object.assign(mats, {
    grass: worldMaterial(grass), hedge: worldMaterial(hedge),
    path: worldMaterial(path, { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
    checker: worldMaterial(checker, { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
    fence: worldMaterial(boards(53, 8, ['#3fb9bd', '#48c4c4', '#39adb6'], '#7fe0d8', '#1f6f80')),
    siding: worldMaterial(boards(57, 4, ['#f4f0ee', '#e9e4e6', '#faf7f2'], '#ffffff', '#8c8298'), { vertexColors: true }),
    stripeRed: worldMaterial(red), canvas: worldMaterial(red),
    stripeTeal: worldMaterial(stripes('#27b8b4', '#17908f')), stripeYellow: worldMaterial(stripes('#ffc53a', '#dd9a1e')),
    funSigns: worldMaterial(signAtlas(), { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }),
  });
}

// ---------------- signs ---------------- texts are 4 across (512x128), pictures below them (512x512)
const TEXTS = [
  ['FUNFAIR', '#f0483c'], ['BIG TOP', '#f0483c'], ['FUN HOUSE', '#8a5ad0'], ['GHOST TRAIN', '#3d2a6b'],
  ['BUMPER CARS', '#2f7fe0'], ['HOT DOGS', '#f0483c'], ['ICE CREAM', '#ff7fb0'], ['TICKETS', '#17908f'],
  ['DUCK SHOT', '#f0483c'], ['RING TOSS', '#e09a1c'], ['CAN CRASH', '#17908f'], ['HIGH STRIKER', '#2f7fe0'],
];
const CLOWN = 0, GHOST = 1, TARGET = 2, LION = 3, BALLOONS = 4, STAR = 5;

function signAtlas() {
  const [c, g] = newCanvas(2048), rng = mulberry32(77);
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
  const word = (text, x, y, size, max, fill = '#fff3da') => {
    g.font = `900 ${size}px "Arial Black", Impact, Arial`;
    g.lineWidth = size * 0.26; g.strokeStyle = '#241a38'; g.strokeText(text, x, y, max);
    g.fillStyle = fill; g.fillText(text, x, y, max);
  };
  TEXTS.forEach(([text, color], i) => {
    g.save(); g.translate((i % 4) * 512, (i >> 2) * 128);
    g.fillStyle = '#241a38'; g.beginPath(); g.roundRect(2, 2, 508, 124, 26); g.fill();
    g.fillStyle = '#ffd23a'; g.beginPath(); g.roundRect(8, 8, 496, 112, 22); g.fill();
    g.fillStyle = color; g.beginPath(); g.roundRect(24, 24, 464, 80, 12); g.fill();
    g.fillStyle = '#fffbe8';
    for (let x = 24; x <= 488; x += 29) for (const y of [16, 112]) { g.beginPath(); g.arc(x, y, 5, 0, 7); g.fill(); }
    word(text, 256, 67, 62, 440);
    g.restore();
  });
  const cell = (n, draw) => { g.save(); g.translate((n % 4) * 512 + 256, 1024 + (n >> 2) * 512 + 256); draw(); g.restore(); };
  const disc = (x, y, rx, ry, color) => { g.fillStyle = color; g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, 7); g.fill(); };
  const inked = (x, y, rx, ry, color, w = 9) => { disc(x, y, rx + w, ry + w, '#241a38'); disc(x, y, rx, ry, color); };
  cell(CLOWN, () => {
    for (const s of [-1, 1]) for (const [x, y, r] of [[176, -70, 58], [196, 10, 54], [168, 84, 48]]) disc(s * x, y, r + 9, r + 9, '#241a38');
    for (const s of [-1, 1]) for (const [x, y, r] of [[176, -70, 58], [196, 10, 54], [168, 84, 48]]) disc(s * x, y, r, r, '#ff8a2a');
    inked(0, 10, 172, 196, '#fff3da');
    g.fillStyle = '#241a38'; g.beginPath(); g.moveTo(-74, -168); g.lineTo(0, -254); g.lineTo(74, -168); g.fill();
    g.fillStyle = '#2f9fe8'; g.beginPath(); g.moveTo(-56, -174); g.lineTo(0, -238); g.lineTo(56, -174); g.fill();
    for (const s of [-1, 1]) {
      disc(s * 68, -52, 46, 62, '#5cc4f0'); inked(s * 66, -46, 30, 38, '#ffffff', 6); disc(s * 60, -38, 14, 18, '#241a38'); disc(s * 60 - 5, -46, 5, 6, '#ffffff');
      disc(s * 116, 52, 30, 24, '#ffb0c0');
    }
    g.fillStyle = '#241a38'; g.beginPath(); g.ellipse(0, 86, 118, 92, 0, 0, Math.PI); g.fill(); // the grin
    g.fillStyle = '#d3283a'; g.beginPath(); g.ellipse(0, 92, 104, 74, 0, 0, Math.PI); g.fill();
    g.fillStyle = '#ffffff'; for (let i = -3; i <= 3; i++) { g.beginPath(); g.roundRect(i * 27 - 12, 88, 24, 24 - Math.abs(i) * 2, 5); g.fill(); }
    inked(0, 24, 40, 38, '#f0483c'); disc(-12, 12, 11, 9, '#ffb3a8');
  });
  cell(GHOST, () => {
    for (const [w, color] of [[14, '#241a38'], [0, '#eaf6ff']]) {
      g.fillStyle = color; g.beginPath(); g.moveTo(-150 - w, 200 + w); g.lineTo(-150 - w, -40);
      g.arc(0, -40, 150 + w, Math.PI, 0); g.lineTo(150 + w, 200 + w);
      for (let i = 0; i < 6; i++) g.lineTo(150 + w - (i + 1) * (300 + 2 * w) / 6, (i % 2 ? 200 : 150) + w);
      g.fill();
    }
    for (const s of [-1, 1]) { disc(s * 56, -52, 30, 44, '#241a38'); disc(s * 56 - 8, -68, 9, 12, '#ffffff'); disc(s * 100, 14, 24, 14, '#bcd8f5'); }
    disc(0, 52, 40, 54, '#241a38'); disc(0, 80, 24, 22, '#e8506a');
  });
  cell(TARGET, () => { inked(0, 0, 220, 220, '#fff3da'); for (const [r, color] of [[176, '#f0483c'], [130, '#fff3da'], [84, '#f0483c'], [38, '#ffd23a']]) disc(0, 0, r, r, color); });
  const poster = (bg, title, draw) => {
    g.fillStyle = '#241a38'; g.fillRect(-184, -248, 368, 496); g.fillStyle = '#fff3da'; g.fillRect(-176, -240, 352, 480);
    g.fillStyle = bg; g.fillRect(-160, -224, 320, 360); g.save(); g.beginPath(); g.rect(-160, -224, 320, 360); g.clip(); draw(); g.restore();
    word(title, 0, 190, 60, 320, '#ffd23a');
  };
  cell(LION, () => poster('#ff9f3a', 'ROAR!', () => {
    g.fillStyle = '#ffd06a'; for (let i = 0; i < 12; i++) { g.beginPath(); g.moveTo(0, -30); g.arc(0, -30, 330, i * TAU / 12, (i + 0.5) * TAU / 12); g.fill(); }
    g.fillStyle = '#241a38'; tracePoints(g, blobPoints(rng, 142, 142, 16, 0.12)); g.fill(); g.fillStyle = '#c9562a'; tracePoints(g, blobPoints(rng, 126, 126, 16, 0.12)); g.fill();
    inked(0, 0, 80, 84, '#ffc85a', 6);
    for (const s of [-1, 1]) { disc(s * 32, -20, 13, 17, '#241a38'); disc(s * 32 - 4, -26, 4, 5, '#ffffff'); disc(s * 24, 34, 28, 22, '#fff3da'); }
    disc(0, 14, 17, 12, '#241a38'); disc(0, 58, 24, 16, '#d3283a');
  }));
  cell(BALLOONS, () => poster('#6fc8f0', 'WOW!', () => {
    g.strokeStyle = '#241a38'; g.lineWidth = 4;
    for (const [x, y] of [[-80, -90], [0, -140], [84, -80], [-34, -30], [48, -14]]) { g.beginPath(); g.moveTo(x, y); g.lineTo(0, 140); g.stroke(); }
    [[-80, -90, '#f0483c'], [0, -140, '#ffd23a'], [84, -80, '#5dbb46'], [-34, -30, '#ff7fb0'], [48, -14, '#8a5ad0']].forEach(([x, y, color]) => { inked(x, y, 44, 54, color, 6); disc(x - 15, y - 20, 9, 13, 'rgba(255,255,255,0.8)'); });
  }));
  cell(STAR, () => {
    const star = (r, color) => { g.fillStyle = color; g.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, d = i % 2 ? r * 0.5 : r; g.lineTo(Math.cos(a) * d, Math.sin(a) * d); } g.fill(); };
    star(240, '#241a38'); star(208, '#ffd23a'); star(130, '#fff0a8');
  });
  return canvasTexture(c, { repeat: false });
}

// A flat piece of the atlas. rect in pixels from the top left corner.
function decal([rx, ry, rw, rh], w, h, pos, rot) {
  const g = new THREE.PlaneGeometry(w, h), uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (rx + uv.getX(i) * rw) / 2048, 1 - (ry + (1 - uv.getY(i)) * rh) / 2048);
  return paint(g.rotateX(rot[0]).rotateY(rot[1]).translate(...pos), WHITE);
}
const textCell = (i) => [(i % 4) * 512, (i >> 2) * 128, 512, 128];
const picture = (n) => [(n % 4) * 512, 1024 + (n >> 2) * 512, 512, 512];

// ---------------- things that do collide ----------------
// Every model fits the box of its solid, except for parts above head height.
const around = (n, fn) => { for (let i = 0; i < n; i++) fn(i / n * TAU, i); };
const PROPS = {
  hidden(k, { w, h, d }) { k.box('plain', CREAM, [w, h, d], [0, 0, 0], { bev: 0 }); },
  drum(k, { h }) {
    k.cyl('plain', CREAM, 27, h, [0, 0, 0], { axis: 'y', seg: 12 });
    around(6, (a, i) => k.box('plain', i % 2 ? PINK : WATER, [20, h * 0.6, 2], [Math.sin(a) * 26, 0, Math.cos(a) * 26], { r: [0, a, 0] }));
    for (const y of [-h / 2 + 7, h / 2 - 7]) k.cyl('plain', GOLD, 31, 14, [0, y, 0], { axis: 'y', seg: 12 });
  },
  horse(k, { h, color }) {
    const y0 = -h / 2, coat = [0xfff4e2, 0xf7c98a, 0xd9e8ff][color % 3], trim = BRIGHT[color % 6];
    k.add('plain', GOLD, limb([0, y0, 0], [0, 118, 0], 1.7, 1.7, 8, false));
    k.add('plain', coat, blob(18, 19, 44, { round: 0.8 }), [0, 2, 0]);
    k.limb('plain', coat, [0, 5, 17], [0, 24, 25], 7.5, 5, 9);
    k.add('plain', coat, blob(9, 11, 20, { round: 0.7 }), [0, 25, 30], [0.5, 0, 0]);
    k.limb('plain', trim, [0, 10, 13], [0, 31, 21], 3.2, 2.6, 7);
    for (const s of [-1, 1]) {
      k.limb('plain', coat, [s * 3, 30, 24], [s * 3.6, 35, 23], 1.6, 0.6, 6);
      k.box('plain', INK, [1.5, 3, 3], [s * 4.4, 27, 30]);
      k.limb('plain', coat, [s * 6, -4, 15], [s * 6, -13, 25], 3.6, 2.6, 7).limb('plain', coat, [s * 6, -13, 25], [s * 6, -23, 19], 2.6, 2.4, 7);
      k.limb('plain', coat, [s * 6, -4, -15], [s * 6, -14, -22], 3.8, 2.6, 7).limb('plain', coat, [s * 6, -14, -22], [s * 6, -24, -17], 2.6, 2.4, 7);
      k.box('plain', INK, [5, 4, 6], [s * 6, -24, 19]).box('plain', INK, [5, 4, 6], [s * 6, -25, -17]);
    }
    k.limb('plain', trim, [0, 6, -20], [0, -10, -29], 4, 1.4, 7);
    k.add('plain', trim, blob(20, 7, 20, { round: 0.6 }), [0, 11, -1]).box('plain', GOLD, [20.5, 3, 5], [0, 4, 12]);
  },
  pole(k, { h }) {
    k.add('plain', (x, y, z, out) => out.set(Math.floor((y + Math.atan2(z, x) * 9 + 1000) / 28) % 2 ? RED : CREAM), new THREE.CylinderGeometry(9, 11, h, 14, 40));
    k.cyl('plain', GOLD, 12, 12, [0, -h / 2 + 6, 0], { axis: 'y', seg: 14 });
  },
  podium(k, { w, h }) {
    k.add('plain', (x, y, z, out) => out.set(Math.floor((Math.atan2(z, x) / TAU + 1.001) * 10) % 2 ? BLUE : CREAM), new THREE.CylinderGeometry(w * 0.42, w * 0.48, h, 40));
    for (const [y, r] of [[-h / 2 + 3, 0.5], [h / 2 - 3, 0.46]]) k.cyl('plain', GOLD, w * r, 6, [0, y, 0], { axis: 'y', seg: 24 });
    k.cyl('plain', RED, w * 0.4, 1, [0, h / 2, 0], { axis: 'y', seg: 24 });
  },
  cannon(k, { w, h, d }) {
    const y0 = -h / 2;
    k.limb('plain', RED, [w * 0.3, y0 + 24, 0], [-w * 0.32, y0 + 46, 0], 17, 13, 16).limb('plain', GOLD, [-w * 0.3, y0 + 45.4, 0], [-w * 0.4, y0 + 49, 0], 16, 16, 16);
    k.limb('plain', GOLD, [w * 0.1, y0 + 31, 0], [w * 0.03, y0 + 33.5, 0], 18, 18, 16);
    k.add('plain', INK, new THREE.SphereGeometry(11, 12, 8), [-w * 0.42, y0 + 49.8, 0]).add('plain', YELLOW, new THREE.SphereGeometry(5, 8, 6), [w * 0.46, y0 + 20, 0]);
    k.box('plain', WOOD, [w * 0.72, 9, 22], [w * 0.1, y0 + 14, 0], { r: [0, 0, 0.12] });
    for (const s of [-1, 1]) {
      k.cyl('plain', INK, 21, 6, [0, y0 + 21, s * (d / 2 - 4)]).cyl('plain', YELLOW, 16, 7, [0, y0 + 21, s * (d / 2 - 4)]);
      around(4, (a) => k.box('plain', RED, [32, 3.4, 7.6], [0, y0 + 21, s * (d / 2 - 4)], { r: [0, 0, a / 2] }));
    }
  },
  ball(k, { w }) {
    k.add('plain', (x, y, z, out) => out.set(Math.abs(y) > w * 0.42 ? CREAM : [RED, CREAM, BLUE, YELLOW][Math.floor((Math.atan2(z, x) / TAU + 1.001) * 8) % 4]), new THREE.SphereGeometry(w / 2, 48, 24));
  },
  mirror(k, { w, h, d }) {
    const alongX = w > d, len = Math.max(w, d), t = Math.min(w, d), put = (color, u, y, [a, b, c]) => k.box('plain', color, alongX ? [a, b, c] : [c, b, a], alongX ? [u, y, 0] : [0, y, u], { bev: 1 });
    put(0xb8e6f5, 0, 0, [len - 12, h - 12, t * 0.5]);
    for (const s of [-1, 1]) { put(GOLD, s * (len / 2 - 4), 0, [8, h, t]); put(PURPLE, 0, s * (h / 2 - 4), [len, 8, t]); }
    for (const [u, tilt] of [[-14, 9], [4, 5]]) k.box('plain', WHITE, alongX ? [tilt, h * 0.62, t * 0.56] : [t * 0.56, h * 0.62, tilt], alongX ? [u, 6, 0] : [0, 6, u], { bev: 0, r: alongX ? [0, 0, -0.35] : [0.35, 0, 0] });
  },
  clown(k, { w, h, d }) {
    k.box('plain', PURPLE, [w, h, d], [0, 0, 0], { bev: 2 });
    k.box('plain', YELLOW, [w + 1.6, 8, d], [0, h / 2 - 5, 0]).box('plain', YELLOW, [w + 1.6, 8, d], [0, -h / 2 + 5, 0]);
    for (const s of [-1, 1]) k.box('plain', YELLOW, [w + 1.6, h, 8], [0, 0, s * (d / 2 - 4)]);
  },
  car(k, { h, color }) { // built along x
    const y0 = -h / 2, c = BRIGHT[color % 6];
    k.box('plain', INK, [76, 12, 50], [0, y0 + 9, 0], { bev: 5, seg: 2 });
    k.add('plain', c, blob(66, 22, 42, { round: 0.45 }), [0, y0 + 22, 0]).add('plain', INK, blob(26, 12, 32, { round: 0.3 }), [-6, y0 + 31, 0]);
    k.add('plain', c, blob(12, 24, 34, { round: 0.4 }), [-24, y0 + 30, 0]).box('plain', CREAM, [68, 3, 8], [1, y0 + 25, 0], { bev: 1 });
    k.limb('plain', IRON, [14, y0 + 26, 0], [6, y0 + 38, 0], 1.2, 1.2, 6).add('plain', INK, new THREE.TorusGeometry(6.5, 1.3, 6, 14), [6, y0 + 38, 0], [0, 1.1, 0]);
    for (const s of [-1, 1]) k.add('plain', 0xfff3b0, new THREE.SphereGeometry(4, 10, 6), [33, y0 + 22, s * 13]);
    k.limb('plain', IRON, [-30, y0 + 30, 0], [-32, 168, 0], 1.3, 1.3, 6);
  },
  cart(k, { h }) { // a ghost train car, built along x
    const y0 = -h / 2;
    k.add('plain', 0x3d2a6b, blob(94, 30, 44, { round: 0.3 }), [0, y0 + 21, 0]).box('plain', GOLD, [92, 4, 46], [0, y0 + 32, 0], { bev: 1 });
    for (const x of [-26, 8]) k.box('plain', RED, [8, 26, 34], [x, y0 + 39, 0], { bev: 3 }).box('plain', INK, [22, 6, 34], [x + 13, y0 + 33, 0]);
    for (const x of [-30, 30]) for (const s of [-1, 1]) k.cyl('plain', INK, 8, 5, [x, y0 + 8, s * 20]);
    k.add('plain', 0xf4f0ff, blob(12, 26, 28, { round: 0.8 }), [43, y0 + 28, 0]);
    for (const s of [-1, 1]) k.box('plain', INK, [3, 7, 6], [48.6, y0 + 32, s * 6], { bev: 1 });
  },
  tickets(k, { w, h }) {
    const y0 = -h / 2;
    k.box('stripeRed', 0, [w, 52, w], [0, y0 + 26, 0], { bev: 0 }).box('plain', INK, [w - 16, 84, w - 16], [0, y0 + 90, 0], { bev: 0 });
    for (const x of [-1, 1]) for (const z of [-1, 1]) k.box('plain', YELLOW, [10, h, 10], [x * (w / 2 - 5), 0, z * (w / 2 - 5)]);
    k.box('plain', CREAM, [w + 6, 6, w + 6], [0, y0 + 54, 0]).box('plain', YELLOW, [w + 6, 14, w + 6], [0, y0 + 140, 0]);
    k.add('stripeRed', 0, new THREE.ConeGeometry(w * 0.86, 62, 4).rotateY(Math.PI / 4), [0, h / 2 + 29, 0]).add('plain', GOLD, new THREE.SphereGeometry(7, 12, 8), [0, h / 2 + 62, 0]);
  },
  spout(k, { h }) {
    const y0 = -h / 2;
    k.cyl('plain', 0xf0d8b0, 17, 12, [0, y0 + 6, 0], { axis: 'y', r2: 12 }).cyl('plain', 0xe0c090, 8, h - 10, [0, -4, 0], { axis: 'y' });
    for (const [y, r] of [[y0 + 36, 22], [y0 + 66, 15]]) k.cyl('plain', 0xf0d8b0, r * 0.4, 9, [0, y, 0], { axis: 'y', r2: r, seg: 18 }).cyl('plain', WATER, r - 2, 1, [0, y + 4.6, 0], { axis: 'y', seg: 18 });
    k.add('plain', GOLD, new THREE.SphereGeometry(8, 14, 10), [0, h / 2 - 7, 0]);
    around(7, (a) => { const p = (r, y) => [Math.cos(a) * r, y0 + y, Math.sin(a) * r]; [[4, 82], [22, 92], [40, 78], [54, 44], [62, 0]].forEach(([r, y], i, l) => i && k.add('plain', 0xb4ecff, limb(p(...l[i - 1]), p(r, y), 1.8, 1.8, 6, false))); });
  },
  truck(k, { w, h, d }) { // sells to the north
    const y0 = -h / 2, x = 26;
    k.box('plain', RED, [w - 58, h - 34, d], [x, y0 + 16 + (h - 34) / 2, 0], { bev: 5, seg: 2 }).box('plain', CREAM, [w - 56, 14, d + 1], [x, y0 + 46, 0], { bev: 1 });
    k.box('plain', RED, [60, 64, d - 6], [-w / 2 + 31, y0 + 48, 0], { bev: 7, seg: 2 }).box('plain', 0xa8e0f5, [4, 26, d - 22], [-w / 2 + 2, y0 + 62, 0]);
    k.box('plain', INK, [104, 42, 4], [x + 6, y0 + 82, -d / 2 + 0.6]).box('plain', WOOD, [112, 5, 12], [x + 6, y0 + 58, -d / 2 + 1]);
    k.box('plain', 0xfff3b0, [4, 9, 12], [-w / 2 + 1.6, y0 + 32, d * 0.3]).box('plain', 0xfff3b0, [4, 9, 12], [-w / 2 + 1.6, y0 + 32, -d * 0.3]);
    for (const wx of [-w / 2 + 38, w / 2 - 44]) for (const s of [-1, 1]) k.cyl('plain', INK, 19, 10, [wx, y0 + 19, s * (d / 2 - 5)], { seg: 18 }).cyl('plain', CREAM, 9, 11, [wx, y0 + 19, s * (d / 2 - 5)], { seg: 14 });
    const top = h / 2 + 24; // the biggest hot dog in town
    for (const s of [-1, 1]) k.limb('plain', 0xf0b060, [x - 56, top - 4, s * 13], [x + 56, top - 4, s * 13], 15, 15, 12);
    k.limb('plain', 0xd8502e, [x - 72, top + 6, 0], [x + 72, top + 6, 0], 13, 13, 12);
    for (let i = 0; i < 10; i++) k.limb('plain', YELLOW, [x - 60 + i * 12, top + 19, i % 2 ? 6 : -6], [x - 48 + i * 12, top + 19, i % 2 ? -6 : 6], 2.6, 2.6, 6);
  },
  icecream(k, { w, h }) {
    const y0 = -h / 2;
    k.box('plain', PINK, [w, 50, w], [0, y0 + 25, 0], { bev: 3 }).box('plain', INK, [w - 14, h - 60, w - 14], [0, y0 + 50 + (h - 60) / 2, 0], { bev: 0 });
    for (const x of [-1, 1]) for (const z of [-1, 1]) k.cyl('plain', CREAM, 4, h, [x * (w / 2 - 5), 0, z * (w / 2 - 5)], { axis: 'y' });
    k.box('plain', CREAM, [w + 4, 5, w + 4], [0, y0 + 52, 0]).box('plain', CREAM, [w + 10, 10, w + 10], [0, h / 2 - 4, 0], { bev: 3 });
    k.cyl('plain', 0xe0a050, 15, 74, [0, h / 2 + 36, 0], { axis: 'y', r2: 36, seg: 16 });
    for (const [x, y, z, r, c] of [[-16, 82, 6, 30, PINK], [17, 84, 4, 29, 0xb8f0d0], [0, 112, 0, 27, CREAM]]) k.add('plain', c, new THREE.SphereGeometry(r, 18, 12), [x, h / 2 + y, z]);
    k.add('plain', RED, new THREE.SphereGeometry(8, 12, 8), [0, h / 2 + 143, 0]);
  },
  table(k, { w, h, d, color }) {
    const y0 = -h / 2, c = BRIGHT[color % 6];
    k.box('plain', 0xe0a468, [w, 5, d * 0.52], [0, h / 2 - 2.5, 0], { bev: 1 });
    for (const s of [-1, 1]) {
      k.box('plain', 0xd0905a, [w, 4, d * 0.17], [0, y0 + 19, s * d * 0.4], { bev: 1 });
      for (const x of [-1, 1]) k.limb('plain', 0xb0774a, [x * w * 0.34, h / 2 - 5, s * 5], [x * w * 0.34, y0 + 1, s * d * 0.4], 2.4, 2.4, 6);
    }
    k.limb('plain', CREAM, [0, y0 + 2, 0], [0, y0 + 142, 0], 1.8, 1.8, 8);
    k.add('plain', (x, y, z, out) => out.set(Math.floor((Math.atan2(z, x) / TAU + 1.001) * 8) % 2 ? c : CREAM), new THREE.ConeGeometry(66, 30, 40, 1), [0, y0 + 128, 0]);
    k.cyl('plain', CREAM, 5, 9, [18, h / 2 + 4.5, 5], { axis: 'y', r2: 6 }).cyl('plain', RED, 4, 7, [-22, h / 2 + 3.5, -4], { axis: 'y' });
  },
  generator(k, { w, h, d }) {
    const y0 = -h / 2;
    k.box('plain', YELLOW, [w, h - 14, d], [0, 5, 0], { bev: 3 }).box('plain', INK, [w - 8, 12, d - 10], [0, y0 + 6, 0]);
    for (let i = 0; i < 6; i++) k.box('plain', INK, [38, 3, d + 1], [-30, 24 - i * 7, 0]);
    k.box('plain', IRON, [34, 30, d + 1.4], [32, 10, 0]).add('plain', RED, new THREE.SphereGeometry(4, 10, 6), [22, 17, d / 2 + 1]).add('plain', GREEN, new THREE.SphereGeometry(4, 10, 6), [38, 17, d / 2 + 1]);
    k.limb('plain', IRON, [44, h / 2 - 4, 14], [44, h / 2 + 24, 14], 5, 5, 10);
  },
  striker(k, { w, h }) {
    const y0 = -h / 2, tall = h - 26;
    k.box('plain', RED, [w, 16, w], [0, y0 + 8, 0], { bev: 2 }).cyl('plain', INK, 12, 5, [0, y0 + 18, 10], { axis: 'y' });
    k.box('plain', CREAM, [30, tall, 10], [0, y0 + 16 + tall / 2, -10], { bev: 1 });
    for (let i = 0; i < 9; i++) for (const s of [-1, 1]) k.box('plain', [GREEN, GREEN, GREEN, YELLOW, YELLOW, YELLOW, 0xff8a2a, RED, RED][i], [26, 15, 11], [0, y0 + 34 + i * 21, -10 + s * 0.4]);
    k.box('plain', INK, [5, tall - 6, 12.4], [0, y0 + 16 + tall / 2, -10]);
    k.add('plain', GOLD, new THREE.SphereGeometry(15, 16, 8, 0, TAU, 0, Math.PI / 2), [0, h / 2 - 12, -8]).add('plain', RED, new THREE.SphereGeometry(4, 8, 6), [0, h / 2 + 4, -8]);
    k.limb('plain', WOOD, [w / 2 - 6, y0 + 16, 14], [w / 2 - 10, y0 + 58, 4], 1.8, 1.8, 6);
  },
  stall(k, { h, color }) { // a cart, built along x: 0 balloons, 1 popcorn
    const y0 = -h / 2, w = 84, d = 52, c = color ? RED : BLUE;
    k.box('plain', c, [w - 6, 30, d - 8], [0, y0 + 36, 0], { bev: 2 }).box('plain', CREAM, [w, 5, d], [0, y0 + 53, 0], { bev: 1 }).box('plain', YELLOW, [w - 5, 5, d - 7], [0, y0 + 24, 0]);
    for (const s of [-1, 1]) k.cyl('plain', INK, 17, 4, [-14, y0 + 17, s * (d / 2 - 2)], { seg: 18 }).cyl('plain', YELLOW, 13, 4.6, [-14, y0 + 17, s * (d / 2 - 2)], { seg: 18 }).limb('plain', IRON, [30, y0 + 24, s * 16], [30, y0 + 1, s * 16], 2, 2, 6);
    for (const x of [-1, 1]) for (const z of [-1, 1]) k.limb('plain', GOLD, [x * (w / 2 - 4), y0 + 54, z * (d / 2 - 4)], [x * (w / 2 - 4), y0 + 116, z * (d / 2 - 4)], 1.4, 1.4, 6);
    for (let i = 0; i < 8; i++) k.box('plain', i % 2 ? CREAM : c, [(w + 14) / 8, 3, d + 14], [-(w + 14) / 2 + (i + 0.5) * (w + 14) / 8, y0 + 118, 0]).box('plain', i % 2 ? CREAM : c, [(w + 14) / 8, 10, 1.6], [-(w + 14) / 2 + (i + 0.5) * (w + 14) / 8, y0 + 112, d / 2 + 7]);
    if (color) { k.box('plain', 0xcdeefa, [40, 30, 32], [0, y0 + 70, 0]); for (let i = 0; i < 16; i++) k.add('plain', i % 3 ? 0xfff0c0 : YELLOW, new THREE.IcosahedronGeometry(6, 0), [-15 + (i % 4) * 10, y0 + 86 + (i % 3) * 2, -9 + (i >> 2) * 6], [i, i, 0]); }
    else around(9, (a, i) => { const x = Math.cos(a) * (10 + i % 3 * 11), y = y0 + 158 + (i % 3) * 17, z = Math.sin(a) * 20; k.limb('plain', INK, [0, y0 + 54, 0], [x, y - 14, z], 0.5, 0.5, 4).add('plain', BRIGHT[i % 6], blob(22, 28, 22, { round: 1 }), [x, y, z]); });
  },
  planter(k, { w, h, d }) {
    const y0 = -h / 2, rng = mulberry32(w);
    k.box('plain', 0xf5d9a8, [w, h - 6, d], [0, y0 + (h - 6) / 2, 0], { bev: 3 }).box('plain', 0xffeccb, [w + 3, 6, d + 3], [0, h / 2 - 8, 0], { bev: 2 }).box('plain', 0x3f9a48, [w - 8, 8, d - 8], [0, h / 2 - 5, 0], { bev: 3 });
    for (let i = 0; i < w / 8; i++) {
      const x = -w / 2 + 10 + rng() * (w - 20), z = -d / 2 + 9 + rng() * (d - 18), y = h / 2 + 3 + rng() * 6;
      k.limb('plain', 0x3f9a48, [x, h / 2 - 3, z], [x, y, z], 1, 1, 5).add('plain', BRIGHT[i % 6], blob(9, 7, 9, { round: 1, seg: 3 }), [x, y, z]).add('plain', 0xfff0a0, new THREE.SphereGeometry(2, 6, 5), [x, y + 3.4, z]);
    }
  },
  hay(k, { w, h, d }) {
    const alongX = w > d, len = Math.max(w, d), t = Math.min(w, d);
    const bale = (u, y, l) => {
      k.box('plain', 0xf2c84e, alongX ? [l, h / 2 - 1, t - 2] : [t - 2, h / 2 - 1, l], alongX ? [u, y, 0] : [0, y, u], { bev: 4, seg: 2 });
      for (const s of [-1, 1]) k.box('plain', 0xb8742c, alongX ? [2.4, h / 2, t - 1] : [t - 1, h / 2, 2.4], alongX ? [u + s * l * 0.27, y, 0] : [0, y, u + s * l * 0.27]);
    };
    for (const s of [-1, 1]) bale(s * len / 4, -h / 4, len / 2 - 1);
    bale(4, h / 4, len * 0.86);
  },
};

// Two materials at most: painted things are 'plain', and a few have striped cloth or boards on them.
export function funfairProp(s, w, h, d) {
  const k = new Kit(TILES);
  PROPS[s.kind](k, { w, h, d, color: s.color ?? 0 });
  const base = k.build().base, geo = base.plain;
  if (s.rot) geo.rotateY(s.rot);
  return { geo, mat: 'plain', more: base.stripeRed && { geo: base.stripeRed, mat: 'stripeRed' } };
}

// ---------------- scenery ----------------
// Cloth stretched from a rectangle up to a point, in stripes, with a scalloped edge.
function tentRoof(x1, z1, x2, z2, y, peak, colors, n = 60) {
  const cx = (x1 + x2) / 2, cz = (z1 + z2) / 2, w = x2 - x1, d = z2 - z1, round = 2 * (w + d), pos = [], col = [], c = new THREE.Color();
  const edge = (u) => { u = (u % 1) * round; return u < w ? [x1 + u, z1] : u < w + d ? [x2, z1 + u - w] : u < 2 * w + d ? [x2 - (u - w - d), z2] : [x1, z2 - (u - 2 * w - d)]; };
  const at = (u, t) => { const [x, z] = edge(u); return [x + (cx - x) * t, y + (peak - y) * t ** 1.45, z + (cz - z) * t]; };
  const tri = (...pts) => { for (const p of pts) { pos.push(...p); col.push(c.r, c.g, c.b); } };
  for (let i = 0; i < n; i++) {
    c.set(colors[i % 2]);
    const a = i / n, b = (i + 1) / n;
    for (let j = 0; j < 7; j++) { const s = j / 7, t = (j + 1) / 7; tri(at(a, s), at(a, t), at(b, s)); if (j < 6) tri(at(b, s), at(a, t), at(b, t)); }
    const [p, q] = [at(a, 0), at(b, 0)], low = [(p[0] + q[0]) / 2, y - 26, (p[2] + q[2]) / 2];
    tri(p, q, low);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2));
  g.computeVertexNormals();
  return g;
}

export function buildFunfair({ group, mats, crates, def }) {
  const k = new Kit(TILES), rng = mulberry32(505), signs = [], stencils = [];
  const addMesh = (geo, mat, parent = group, shadow = true) => {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = shadow; m.receiveShadow = true;
    parent.add(m);
    return m;
  };
  const addKit = (kit, parent = group) => { for (const [name, geo] of Object.entries(kit.build().base)) addMesh(geo, mats[name], parent, name !== 'glow' && name !== 'far'); };
  const face = (dir, plane) => onWall(k, dir, plane);
  const bulb = (x, y, z, r = 3) => k.add('glow', WHITE, new THREE.SphereGeometry(r, 8, 6), [x, y, z]);

  // ---- floors ---- all at one height; where two of a kind overlap they look the same
  const floor = (mat, color, x1, z1, x2, z2, y = 0.5) => k.add(mat, color, new THREE.PlaneGeometry(x2 - x1, z2 - z1).rotateX(-Math.PI / 2), [(x1 + x2) / 2, y, (z1 + z2) / 2], null, 0);
  const round = (mat, color, x, z, r, y = 0.5) => k.add(mat, color, new THREE.CircleGeometry(r, 44).rotateX(-Math.PI / 2), [x, y, z], null, 0);
  round('path', 0, 0, 0, 330); round('path', 0, 0, 660, 250);
  for (const r of [[-110, -760, 110, 1200], [-650, -90, 700, 90], [-660, -826, 640, -640], [-650, -826, -570, 1120], [560, -640, 650, 1120], [-1330, 640, -570, 1080], [560, 700, 760, 860], [920, 330, 1080, 560], [560, 440, 1180, 560], [-1100, -640, -900, -430], [-1090, 430, -910, 660]]) floor('path', 0, ...r);
  floor('sand', 0, -1330, -430, -670, 430, 0.9); floor('sand', 0, 760, 580, 1420, 1090, 0.9);
  floor('checker', 0, 724, -306, 1276, 306, 0.9);
  floor('siding', 0x59648c, -1300, -1020, -760, -660, 0.9);
  floor('siding', 0x51447c, 640, -880, 1376, -560, 0.9);

  // ---- the fence round the park ----
  const N = face('s', -1200), S = face('n', 1200), W = face('e', -1600), E = face('w', 1600);
  for (const [w, half] of [[N, 1600], [S, 1600], [W, 1200], [E, 1200]]) {
    w.box('plain', CREAM, 0, 246, [half * 2, 34, 4]); w.box('plain', YELLOW, 0, 318, [half * 2, 14, 10], 0); w.box('plain', 0x1f7f90, 0, 12, [half * 2, 24, 5]);
    for (let u = -half + 50; u < half; u += 100) { const [x, y, z] = w.at(u, 246, 5.5); bulb(x, y, z, 5); w.box('plain', [RED, BLUE, PINK][Math.abs(Math.round(u / 100)) % 3], u + 50, 246, [22, 22, 5.4]); }
  }
  const sign = (cell, dir, plane, u, y, w, out = 1.2, h = w / 4) => { const f = face(dir, plane); signs.push(decal(cell, w, h, f.at(u, y, out), [0, FACING[dir]])); return f; };
  const board = (i, dir, plane, u, y, w) => sign(textCell(i), dir, plane, u, y, w, 7.4).box('plain', INK, u, y, [w * 0.97, w * 0.235, 7]);
  let n = 0;
  for (const [dir, plane, list] of [['s', -1200, [-1250, -760, 640, 1180]], ['n', 1200, [-1320, -480, 520, 1040]], ['e', -1600, [-900, -460, 460, 960]], ['w', 1600, [-860, -400, 420, 840]]]) for (const u of list) sign(picture(n++ % 2 ? BALLOONS : LION), dir, plane, u, 126, 118, 1, 118);

  // ---- the carousel ----
  k.cyl('plain', PINK, 174, 13.6, [0, 6.9, 0], { axis: 'y', seg: 48 }).cyl('plain', 0xffe2a8, 170, 1, [0, 13.9, 0], { axis: 'y', seg: 48 });
  k.add('plain', GOLD, new THREE.TorusGeometry(174, 2.2, 6, 48).rotateX(Math.PI / 2), [0, 13, 0]);
  const canopy = new THREE.Group(), ck = new Kit(TILES), wedge = (a, b) => (x, y, z, out) => out.set(Math.floor((Math.atan2(z, x) / TAU + 1.0001) * 24) % 2 ? a : b);
  ck.add('cloth', wedge(RED, CREAM), new THREE.ConeGeometry(204, 84, 96, 1, true), [0, 236, 0]);
  ck.add('cloth', wedge(YELLOW, BLUE), new THREE.CylinderGeometry(204, 204, 24, 96, 1, true), [0, 184, 0]);
  ck.cyl('plain', 0xffe2a8, 202, 3, [0, 182, 0], { axis: 'y', seg: 48 });
  around(24, (a) => ck.add('glow', WHITE, new THREE.SphereGeometry(4, 8, 6), [Math.cos(a) * 206, 173, Math.sin(a) * 206]));
  around(12, (a) => ck.add('glow', WHITE, new THREE.SphereGeometry(3, 8, 6), [Math.cos(a) * 120, 178, Math.sin(a) * 120]));
  ck.cyl('plain', GOLD, 9, 40, [0, 292, 0], { axis: 'y', r2: 3 }).add('plain', RED, new THREE.SphereGeometry(9, 12, 8), [0, 316, 0]);
  addKit(ck, canopy);
  group.add(canopy);

  // ---- the big top ----
  addMesh(tentRoof(-1384, -484, -616, 484, 196, 442, [RED, CREAM]), mats.cloth);
  k.limb('plain', GOLD, [-1000, 430, 0], [-1000, 520, 0], 3, 2, 8).add('cloth', YELLOW, new THREE.BufferGeometry().setFromPoints([[0, 0, 0], [0, -34, 0], [62, -17, 0]].map(p => new THREE.Vector3(...p))).setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 0, 1, 1, 0], 2)).setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1], 3)), [-1000, 518, 0]);
  around(40, (a, i) => k.add('plain', i % 2 ? RED : CREAM, new THREE.TorusGeometry(196, 7, 6, 3, TAU / 40).rotateX(-Math.PI / 2).rotateY(-a), [-1000, 4, 0]));
  for (const s of [-1, 1]) cable(k, [-1000, 330, 0], [-1000, 196, s * 430], 20, 'flags', rng), cable(k, [-1000, 330, 0], [-1000 + s * 330, 196, 0], 20, 'flags', rng);
  board(1, 'e', -612, 0, 228, 250); board(1, 's', 488, -1000, 228, 230); board(1, 'n', -488, -1000, 228, 230);
  for (const [dir, plane, us] of [['e', -650, [-250, 250]], ['w', -1350, [-240, 240]]]) for (const u of us) sign(picture(STAR), dir, plane, u, 100, 92, 1, 92);

  // ---- the fun house ----
  sign(picture(CLOWN), 'w', 700, 0, 316, 216, 1.6, 216);
  sign(picture(STAR), 'e', 720, 0, 316, 190, 1.6, 190);
  board(2, 'w', 700, 0, 164, 190); board(2, 's', 330, 1190, 164, 150); board(2, 'n', -330, 810, 164, 150);
  for (const [dir, plane, us] of [['w', 700, [-205, 205]], ['n', -330, [1190]], ['s', 330, [810]], ['e', 1300, [-240, -60, 110]]]) for (const u of us) { // portholes
    const f = face(dir, plane);
    f.rod('plain', YELLOW, u, 104, 34, 6, 24); f.rod('plain', PURPLE, u, 104, 27, 8, 24); f.rod('glass', 0, u, 104, 22, 9, 24);
    for (const s of [-1, 1]) f.box('plain', YELLOW, u, 104, s > 0 ? [46, 3, 10] : [3, 46, 10]);
  }
  for (const [dir, plane, u, half] of [['w', 700, 0, 75], ['n', -330, 1000, 80], ['s', 330, 1000, 80], ['e', 1300, 251, 55]]) { // lights round the doors
    const f = face(dir, plane);
    for (const s of [-1, 1]) { f.box('plain', PURPLE, u + s * (half + 6), 70, [12, 140, 5]); for (let y = 20; y < 140; y += 24) bulb(...f.at(u + s * (half + 6), y, 6)); }
    f.box('plain', PURPLE, u, 146, [half * 2 + 24, 13, 5.4]);
  }
  for (const [x, z] of [[1286, -318], [710, 318], [710, -318]]) k.limb('plain', CREAM, [x, 240, z], [x, 350, z], 2.4, 2.4, 8).add('plain', RED, new THREE.SphereGeometry(6, 10, 8), [x, 352, z]);
  cable(k, [710, 346, -318], [710, 420, -140], 14, 'bulbs', rng); cable(k, [710, 346, 318], [710, 420, 140], 14, 'bulbs', rng);

  // ---- the game stalls ----
  [[-330, 8, [RED, CREAM]], [0, 9, [YELLOW, CREAM]], [330, 10, [TEAL, CREAM]]].forEach(([x, text, colors], i) => {
    awning(k, face('s', -826), x, 270, 160, colors);
    board(text, 's', -834, x, 188, 210);
    const back = face('s', -964);
    for (const y of [66, 106]) back.box('plain', WOOD, x, y, [200, 5, 16]);
    for (let j = 0; j < 8; j++) {
      const u = x - 86 + j * 24.5, [bx, , bz] = back.at(u, 0, 9), y = j % 2 ? 69 : 109, c = [0xc98a55, PINK, WATER, 0xfff0d8][(j + i) % 4];
      k.add('plain', c, blob(13, 15, 11, { round: 0.9, seg: 3 }), [bx, y + 8, bz]).add('plain', c, new THREE.SphereGeometry(6.4, 10, 8), [bx, y + 20, bz]);
      for (const s of [-1, 1]) k.add('plain', c, new THREE.SphereGeometry(2.6, 6, 5), [bx + s * 5, y + 25, bz]).add('plain', INK, new THREE.SphereGeometry(1, 5, 4), [bx + s * 2.4, y + 21, bz + 5.8]);
    }
    for (const s of [-1, 1]) sign(picture(TARGET), 's', -964, x + s * 88, 36, 44, 1, 44);
    for (let u = -130; u <= 130; u += 26) bulb(x + u, 155, -822);
  });

  // ---- bumper cars ----
  board(4, 's', -620, -1030, 236, 300); board(4, 'e', -720, -840, 236, 260);
  for (const [dir, plane, a, b] of [['s', -620, -1330, -730], ['n', -1060, -1330, -730], ['e', -720, -1050, -630], ['w', -1340, -1050, -630]]) for (let u = a; u <= b; u += 50) bulb(...face(dir, plane).at(u, 200, 3), 4);
  for (let x = -1300; x < -740; x += 80) k.box('plain', IRON, [3, 3, 400], [x, 187, -840], { bev: 0 });

  // ---- the ghost train ----
  board(3, 'w', 640, -810, 236, 230); board(3, 's', -560, 1130, 236, 280);
  for (const [dir, plane, u] of [['w', 640, -650], ['s', -560, 780]]) sign(picture(GHOST), dir, plane, u, 88, 120, 1, 120);
  for (const [dir, plane, u, y] of [['s', -880, 1180, 84], ['w', 1376, -760, 84], ['n', -740, 760, 84], ['w', 1020, -650, 84]]) sign(picture(GHOST), dir, plane, u, y, 92, 1, 92);
  for (const [dir, plane, a, b] of [['w', 640, -896, -568], ['s', -560, 648, 1392], ['n', -904, 648, 1392]]) for (let u = a; u <= b; u += 41) { // jagged teeth along the roof
    const [x, , z] = face(dir, plane).at(u, 0, 2);
    k.add('plain', 0xe8dcff, new THREE.ConeGeometry(12, 30, 4), [x, 146, z], [Math.PI, 0, 0]);
  }
  const rail = (a, b) => { for (const s of [-1, 1]) { const o = a[0] === b[0] ? [s * 15, 0] : [0, s * 15]; k.limb('plain', IRON, [a[0] + o[0], 2.4, a[1] + o[1]], [b[0] + o[0], 2.4, b[1] + o[1]], 1.6, 1.6, 6); } };
  rail([600, -854], [1350, -854]); rail([1350, -854], [1350, -520]);
  for (let x = 610; x < 1340; x += 34) k.box('plain', WOOD, [9, 2, 46], [x, 1.6, -854], { bev: 0 });
  for (let z = -830; z < -520; z += 34) k.box('plain', WOOD, [46, 2, 9], [1350, 1.6, z], { bev: 0 });

  // ---- the entrance ----
  k.box('plain', RED, [330, 60, 34], [0, 300, 1172], { bev: 6, seg: 2 });
  for (const [dir, plane] of [['n', 1155], ['s', 1189]]) sign(textCell(0), dir, plane, 0, 300, 300, 1);
  for (const s of [-1, 1]) k.add('stripeRed', 0, new THREE.ConeGeometry(54, 90, 12), [s * 190, 374, 1170]).add('plain', GOLD, new THREE.SphereGeometry(9, 12, 8), [s * 190, 422, 1170]);
  for (let i = 0; i < 12; i++) S.box('plain', i % 2 ? PURPLE : 0x9a6ae0, -148 + i * 27, 110, [25, 220, 5]);
  for (const s of [-1, 1]) for (const [dir, plane] of [['n', 875], ['s', 985]]) board(7, dir, plane, s * 320, 142, 104);
  k.cyl('plain', 0xf5d9a8, 118, 33, [0, 16.5, 660], { axis: 'y', seg: 36 }).cyl('plain', 0xffeccb, 121, 6, [0, 31, 660], { axis: 'y', seg: 36 }).cyl('plain', WATER, 106, 1, [0, 34, 660], { axis: 'y', seg: 36 });

  // ---- food, and what is left standing about ----
  board(5, 'n', 952, -1150, 124, 116); board(6, 'n', 948, -740, 114, 100);
  board(11, 's', -203, -430, 266, 116); board(11, 'n', -197, -430, 266, 116);

  // ---- lamp posts, standing in hedges and flower beds ----
  for (const [x, z] of [[-430, -562], [385, -562], [-430, 398], [430, 398], [470, -330], [0, 330], [0, -420]]) {
    k.limb('plain', 0x2f3d6a, [x, 20, z], [x, 206, z], 3.4, 2.4, 8).box('plain', 0x2f3d6a, [54, 4, 4], [x, 196, z]).add('plain', GOLD, new THREE.SphereGeometry(5, 10, 8), [x, 208, z]);
    for (const s of [-1, 1]) k.add('glow', WHITE, new THREE.SphereGeometry(9, 14, 10), [x + s * 27, 184, z]);
  }
  for (const s of def.solids) if (s.mat === 'hedge') { // leafy lumps along the top edges
    for (let x = s.x1 + 10; x < s.x2; x += 22) for (const z of [s.z1 + 7, s.z2 - 7]) k.add('hedge', 0, blob(26, 14, 18, { round: 1, seg: 3 }), [x + rng() * 6, 93, z]);
  }

  // ---- lamps under the roofs ----
  for (const [x, y, z] of def.lamps) {
    k.cyl('plain', INK, 9, 5, [x, y + 9, z], { axis: 'y', r2: 3, seg: 12 }).cyl('plain', INK, 0.7, 12, [x, y + 14, z], { axis: 'y', seg: 5 });
    k.add('glow', WHITE, new THREE.SphereGeometry(5, 12, 8), [x, y + 4, z]);
  }

  // ---- overhead ----
  for (const [a, b, sag, hang] of [
    [[-616, 196, -60], [-196, 196, -40], 26, 'flags'], [[196, 196, -40], [700, 420, -60], 40, 'flags'], [[-616, 196, 120], [-430, 206, 398], 20, 'bulbs'],
    [[-430, 206, 398], [0, 206, 330], 34, 'bulbs'], [[0, 206, 330], [430, 206, 398], 34, 'bulbs'], [[430, 206, 398], [710, 350, 318], 20, 'bulbs'],
    [[-430, 206, -562], [0, 206, -420], 34, 'bulbs'], [[0, 206, -420], [385, 206, -562], 34, 'bulbs'], [[-430, 206, -562], [-720, 206, -640], 20, 'flags'], [[385, 206, -562], [640, 206, -600], 16, 'flags'],
    [[-190, 330, 1160], [-320, 212, 930], 20, 'flags'], [[190, 330, 1160], [320, 212, 930], 20, 'flags'], [[-320, 212, 930], [-740, 260, 1000], 30, 'bulbs'], [[320, 212, 930], [800, 300, 1190], 40, 'bulbs'],
  ]) cable(k, a, b, sag, hang, rng);

  // ---- tufts and flowers at the foot of things ----
  const feet = def.solids.filter(s => s.y0 === 0 && s.y1 > 30 && s.mat !== 'grass' && s.kind !== 'hidden');
  for (let i = 0; i < 420; i++) {
    const s = feet[rng() * feet.length | 0], side = rng() * 4 | 0, off = 4 + rng() ** 2 * 26;
    const x = side === 0 ? s.x1 - off : side === 1 ? s.x2 + off : s.x1 + rng() * (s.x2 - s.x1), z = side === 2 ? s.z1 - off : side === 3 ? s.z2 + off : s.z1 + rng() * (s.z2 - s.z1);
    if (Math.abs(x) > 1594 || Math.abs(z) > 1194 || def.solids.some(o => o.y0 === 0 && x > o.x1 && x < o.x2 && z > o.z1 && z < o.z2) || def.roofed.some(({ rect: r }) => x > r[0] && x < r[2] && z > r[1] && z < r[3])) continue;
    if (i % 5 === 0) {
      const y = 7 + rng() * 7;
      k.limb('plain', 0x4f9e3c, [x, 0, z], [x, y, z], 0.6, 0.6, 4).add('plain', BRIGHT[i / 5 % 6], blob(6, 5, 6, { round: 1, seg: 2 }), [x, y, z]);
    } else for (let b = 0; b < 6; b++) {
      const a = rng() * TAU, h = 8 + rng() * 9, lean = 3 + rng() * 5, c = Math.cos(a), sn = Math.sin(a), g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute([x - sn, 0, z + c, x + sn, 0, z - c, x + c * lean, h, z + sn * lean], 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1], 2));
      k.add('cloth', b % 2 ? 0x8ed04e : 0x5fa83a, g);
    }
  }
  addKit(k);

  for (const { x, y, z, s } of crates) for (const a of Object.values(FACING)) stencils.push(stencilPlane(SUPPLY, s * 0.62, [x + Math.sin(a) * (s / 2 - 1.1), y + s / 2, z + Math.cos(a) * (s / 2 - 1.1)], [0, a]));
  stencils.push(stencilPlane(SITE_A, 150, [600, 1.2, 0], [-Math.PI / 2, 0]), stencilPlane(SITE_B, 150, [-590, 1.2, 0], [-Math.PI / 2, 0]));
  addMesh(merge(stencils), mats.stencil, group, false);
  addMesh(merge(signs), mats.funSigns, group, false);

  // ---- beyond the fence ----
  const animateRides = outside(group, mats, rng);
  let t = 0;
  return (dt) => {
    t += dt;
    canopy.rotation.y = t * 0.16;
    animateRides(t);
  };
}

// Woods, tents, balloons, the wheel and the coaster. Returns what moves them: fn(seconds).
function outside(group, mats, rng) {
  const k = new Kit(TILES);
  const tree = (x, z, h) => {
    const c = [0x4fa84a, 0x63bb52, 0x3f9650, 0x86c85a][rng() * 4 | 0], r = h * 0.3;
    k.limb('far', 0x8a5a3c, [x, 0, z], [x, h * 0.6, z], h * 0.05, h * 0.035, 7);
    for (const [dx, dy, dz, s] of [[0, 0.78, 0, 1], [0.7, 0.6, 0.2, 0.75], [-0.7, 0.62, -0.1, 0.7], [0.1, 0.58, -0.7, 0.7], [0, 0.6, 0.7, 0.72]]) k.add('far', c, blob(r * 2 * s, r * 1.7 * s, r * 2 * s, { round: 1, seg: 4, lump: 0.05, seed: x }), [x + dx * r, h * dy, z + dz * r]);
  };
  for (const s of [-1, 1]) {
    for (let x = -2700; x < 2700; x += 120 + rng() * 170) tree(x, s * (1420 + rng() * 520), 420 + rng() * 260);
    for (let z = -1500; z < 1500; z += 120 + rng() * 170) tree(s * (1820 + rng() * 420), z, 420 + rng() * 260);
  }
  for (const [x, z, r, a, b] of [[1000, -1700, 210, YELLOW, CREAM], [-1500, 1750, 240, TEAL, CREAM], [900, 1700, 190, PINK, CREAM], [-2100, -500, 220, BLUE, CREAM]]) {
    k.add('far', (px, y, pz, out) => out.set(Math.floor((Math.atan2(pz - z, px - x) / TAU + 1.0001) * 20) % 2 ? a : b), new THREE.ConeGeometry(r * 1.1, 230, 80, 1), [x, 500, z]);
    k.add('far', (px, y, pz, out) => out.set(Math.floor((Math.atan2(pz - z, px - x) / TAU + 1.0001) * 20) % 2 ? a : b), new THREE.CylinderGeometry(r, r, 390, 80, 1), [x, 195, z]);
    k.limb('far', GOLD, [x, 610, z], [x, 680, z], 4, 3, 6);
  }

  // the coaster: a closed loop of track on trestles, east and north-east of the park
  const track = new THREE.CatmullRomCurve3([[1950, 340, 1500], [2000, 860, 900], [2050, 420, 350], [2000, 980, -250], [2080, 380, -800], [1950, 760, -1350], [1500, 420, -1750], [1900, 540, -2050], [2500, 760, -1500], [2650, 380, -500], [2600, 640, 500], [2450, 380, 1350]].map(p => new THREE.Vector3(...p)), true);
  const STEPS = 220, side = new THREE.Vector3(), p = new THREE.Vector3(), q = new THREE.Vector3(), dir = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < STEPS; i++) {
    track.getPointAt(i / STEPS, p); track.getPointAt((i + 1) % STEPS / STEPS, q);
    side.copy(q).sub(p).cross(up).normalize().multiplyScalar(17);
    for (const s of [-1, 1]) k.add('far', RED, limb([p.x + side.x * s, p.y, p.z + side.z * s], [q.x + side.x * s, q.y, q.z + side.z * s], 5, 5, 6, false));
    k.add('far', CREAM, limb([p.x - side.x, p.y - 3, p.z - side.z], [p.x + side.x, p.y - 3, p.z + side.z], 3.4, 3.4, 5, false));
    if (i % 5 === 0) {
      for (const s of [-1, 1]) k.add('far', CREAM, limb([p.x + side.x * s * 2.6, 0, p.z + side.z * s * 2.6], [p.x + side.x * s, p.y - 4, p.z + side.z * s], 6, 5, 6, false));
      for (let y = 200; y < p.y - 60; y += 170) k.add('far', CREAM, limb([p.x - side.x * 2.2, y, p.z - side.z * 2.2], [p.x + side.x * 1.8, y + 130, p.z + side.z * 1.8], 3.6, 3.6, 5, false));
    }
  }

  // the wheel's stand
  const HUB = [-620, 800, -2150], R = 640, CARS = 14;
  for (const s of [-1, 1]) for (const x of [-1, 1]) k.limb('far', BLUE, [HUB[0] + x * 330, 0, HUB[2] + s * 110], [HUB[0], HUB[1], HUB[2] + s * 64], 22, 15, 8);
  group.add(new THREE.Mesh(k.build().base.far, mats.far));

  const wk = new Kit(TILES);
  for (const s of [-1, 1]) {
    for (const [r, t, c] of [[R, 11, PINK], [R * 0.8, 6, CREAM], [R * 0.3, 7, YELLOW]]) wk.add('far', c, new THREE.TorusGeometry(r, t, 6, 64), [0, 0, s * 46]);
    around(CARS, (a) => { wk.limb('far', CREAM, [0, 0, s * 46], [Math.cos(a) * R, Math.sin(a) * R, s * 46], 6, 5, 6); wk.add('glow', WHITE, new THREE.SphereGeometry(13, 8, 6), [Math.cos(a + 0.22) * R, Math.sin(a + 0.22) * R, s * 60]); });
  }
  wk.cyl('far', GOLD, 46, 130, [0, 0, 0], { seg: 18 });
  around(CARS, (a) => wk.limb('far', IRON, [Math.cos(a) * R, Math.sin(a) * R, -50], [Math.cos(a) * R, Math.sin(a) * R, 50], 6, 6, 6));
  const wheel = new THREE.Group();
  for (const [name, geo] of Object.entries(wk.build().base)) wheel.add(new THREE.Mesh(geo, mats[name]));
  wheel.position.set(...HUB);
  group.add(wheel);
  const shell = (color) => { const g = new Kit(TILES); g.add('far', color, blob(92, 60, 84, { round: 0.6 }), [0, -86, 0]).add('far', CREAM, new THREE.ConeGeometry(66, 38, 12), [0, -18, 0]); for (const x of [-1, 1]) g.limb('far', IRON, [x * 36, -64, 0], [x * 30, -26, 0], 3, 3, 5); return g.build().base.far; };
  const shells = BRIGHT.slice(0, 4).map(shell);
  const cars = Array.from({ length: CARS }, (_, i) => { const m = new THREE.Mesh(shells[i % 4], mats.far); group.add(m); return m; });

  const ck = new Kit(TILES);
  ck.add('far', BLUE, blob(50, 34, 76, { round: 0.4 }), [0, 22, 0]).box('far', YELLOW, [52, 7, 78], [0, 24, 0], { bev: 2 }).box('far', INK, [38, 20, 40], [0, 38, -4], { bev: 2 });
  const carGeo = ck.build().base.far, train = Array.from({ length: 4 }, () => { const m = new THREE.Mesh(carGeo, mats.far); group.add(m); return m; });

  const balloons = [[-1700, 1250, 1500, RED], [2300, 1500, 700, YELLOW], [500, 1600, -3000, PURPLE]].map(([x, y, z, color], i) => {
    const b = new Kit(TILES), g = new THREE.Group();
    b.add('far', (px, py, pz, out) => out.set(Math.floor((Math.atan2(pz, px) / TAU + 1.0001) * 12) % 2 ? color : CREAM), new THREE.SphereGeometry(190, 48, 20), [0, 0, 0]);
    b.cyl('far', color, 30, 110, [0, -205, 0], { axis: 'y', r2: 104, seg: 24 }).box('far', WOOD, [70, 46, 70], [0, -330, 0], { bev: 6 });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.limb('far', INK, [sx * 30, -310, sz * 30], [sx * 26, -250, sz * 26], 2, 2, 4);
    g.add(new THREE.Mesh(b.build().base.far, mats.far));
    g.position.set(x, y, z);
    group.add(g);
    return { g, x, y, i };
  });

  let along = 0, last = 0;
  return (t) => {
    wheel.rotation.z = t * 0.09;
    cars.forEach((m, i) => { const a = wheel.rotation.z + i / CARS * TAU; m.position.set(HUB[0] + Math.cos(a) * R, HUB[1] + Math.sin(a) * R, HUB[2]); m.rotation.z = Math.sin(t * 0.9 + i) * 0.06; });
    track.getPointAt(along, p);
    along = (along + (t - last) * (0.016 + Math.max(0, 1000 - p.y) * 0.00007)) % 1; // faster in the dips
    last = t;
    train.forEach((m, i) => { const u = (along - i * 0.0088 + 1) % 1; track.getPointAt(u, m.position); track.getTangentAt(u, dir); m.lookAt(q.copy(m.position).add(dir)); });
    for (const { g, x, y, i } of balloons) { g.position.x = x + Math.sin(t * 0.05 + i * 2) * 90; g.position.y = y + Math.sin(t * 0.22 + i) * 26; }
  };
}
