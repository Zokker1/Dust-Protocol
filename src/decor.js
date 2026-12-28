// Everything in Dustette that is only there to be looked at: trims, windows, awnings, lamps,
// signs, rubble, and the town beyond the walls. None of it collides or stops bullets, so it is
// kept flat against the walls, small, or well above head height. The tools are shared by all maps.
import * as THREE from 'three';
import { Kit, limb, merge, paint } from './geo.js';
import { mulberry32 } from './utils.js';

export const TILES = { plaster: 256, stone: 256, wood: 64, painted: 128, far: 256 };
const PINE = 0xd9a67c, OAK = 0xfff2dc, DARKWOOD = 0xb0805c, IRON = 0x4a4e6e;
export const SUPPLY = 4, SITE_A = 5, SITE_B = 6;
const POSTER = 7, BRICKS = 8, CRACK = 10, GRAFFITI = 12; // cells of the stencil atlas (0-3 = arrows)

// Local frame on a wall face. dir = the way the face looks: n(-z) s(+z) e(+x) w(-x).
export function onWall(k, dir, plane) {
  const alongX = dir === 'n' || dir === 's', sign = dir === 's' || dir === 'e' ? 1 : -1;
  const at = (u, y, out) => (alongX ? [u, y, plane + sign * out] : [plane + sign * out, y, u]);
  return {
    dir, plane, at, alongX, sign,
    box(mat, color, u, y, [len, h, depth], out = depth / 2, bev = 0) {
      k.box(mat, color, alongX ? [len, h, depth] : [depth, h, len], at(u, y, out), { bev });
    },
    rod(mat, color, u, y, r, len, seg = 8) {
      k.cyl(mat, color, r, len, at(u, y, len / 2), { axis: alongX ? 'z' : 'x', seg });
    },
  };
}

function shutterWindow(w, u, y, paintColor) {
  w.box('glass', 0, u, y, [40, 56, 1]);
  w.box('stone', 0, u, y + 31, [56, 7, 4]);
  w.box('stone', 0, u, y - 31, [60, 6, 7]);
  for (const s of [-1, 1]) {
    w.box('stone', 0, u + s * 23, y, [6, 56, 3.6]);
    w.box('painted', paintColor, u + s * 37, y, [20, 54, 2]);
    for (let i = 0; i < 6; i++) w.box('painted', paintColor, u + s * 37, y - 21 + i * 8.4, [15, 5, 3.2]);
  }
  w.box('wood', DARKWOOD, u, y, [2, 56, 2]);
  w.box('wood', DARKWOOD, u, y + 6, [40, 2, 2]);
}

function plankDoor(w, u, width, height, color) {
  const n = Math.round(width / 11), mat = color === OAK ? 'wood' : 'painted';
  for (let i = 0; i < n; i++) w.box(mat, color, u - width / 2 + (i + 0.5) * width / n, height / 2, [width / n - 0.7, height, 2.4]);
  for (const y of [height * 0.2, height * 0.8]) w.box('plain', IRON, u, y, [width * 0.94, 4, 3.4]);
  for (const s of [-1, 1]) w.box('stone', 0, u + s * (width / 2 + 5), height / 2, [10, height, 5]);
  w.box('stone', 0, u, height + 5, [width + 24, 11, 6]);
  w.box('plain', 0xffd25a, u + width * 0.34, height * 0.46, [3, 8, 5]);
}

export function awning(k, w, u, width, y, colors) {
  const depth = 54, drop = 20, n = Math.round(width / 12);
  for (let i = 0; i < n; i++) {
    const uu = u - width / 2 + (i + 0.5) * width / n, pos = w.at(uu, y - drop / 2, depth / 2), tilt = Math.atan2(drop, depth);
    const size = [width / n, 0.8, Math.hypot(depth, drop)];
    k.box('cloth', colors[i % 2], w.alongX ? size : [size[2], size[1], size[0]], pos, { bev: 0, r: w.alongX ? [w.sign * tilt, 0, 0] : [0, 0, -w.sign * tilt] });
    k.box('cloth', colors[i % 2], w.alongX ? [size[0], 9, 0.8] : [0.8, 9, size[0]], w.at(uu, y - drop - 4, depth), { bev: 0 });
  }
  for (const s of [-1, 1]) k.limb('wood', DARKWOOD, w.at(u + s * width * 0.48, y - 44, 1), w.at(u + s * width * 0.48, y - drop, depth - 2), 1.3, 1.3, 6);
}

// A slack cable from a to b, hung with bulbs or pennants.
export function cable(k, a, b, sag, hang, rng) {
  const p = (t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t];
  const len = Math.hypot(b[0] - a[0], b[2] - a[2]), n = Math.max(6, Math.round(len / 70));
  for (let i = 0; i < n; i++) k.add('plain', 0x1d1b19, limb(p(i / n), p((i + 1) / n), 0.6, 0.6, 5, false));
  const step = hang === 'flags' ? 26 : 95, tints = [0xff5346, 0xffc22e, 0x25b4c6, 0xfff1d2, 0x76cb4a];
  const nx = (b[0] - a[0]) / len, nz = (b[2] - a[2]) / len;
  for (let d = step; d < len - step * 0.5; d += step) {
    const [x, y, z] = p(d / len);
    if (hang === 'flags') {
      const g = new THREE.BufferGeometry(), tilt = (rng() - 0.5) * 6;
      g.setAttribute('position', new THREE.Float32BufferAttribute([x - nx * 8, y, z - nz * 8, x + nx * 8, y, z + nz * 8, x + nz * tilt, y - 19, z - nx * tilt], 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute([-nz, 0, nx, -nz, 0, nx, -nz, 0, nx], 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1], 2));
      k.add('cloth', tints[(d / step | 0) % tints.length], g);
    } else {
      k.cyl('plain', 0x1d1b19, 1.3, 4, [x, y - 2, z], { axis: 'y', seg: 6 }).add('glow', 0xffffff, new THREE.SphereGeometry(2.4, 8, 6), [x, y - 5.6, z]);
    }
  }
}

function palm(k, x, z, h, rng) {
  const lean = (rng() - 0.5) * 90, lean2 = (rng() - 0.5) * 90, pts = [];
  for (let i = 0; i <= 5; i++) pts.push([x + lean * (i / 5) ** 2, h * i / 5, z + lean2 * (i / 5) ** 2]);
  for (let i = 0; i < 5; i++) k.add('far', i % 2 ? 0xc08a5a : 0xa87048, limb(pts[i], pts[i + 1], 13 - i * 1.2, 11.6 - i * 1.2, 7, false));
  const top = pts[5];
  for (let f = 0; f < 13; f++) {
    const a = f / 13 * Math.PI * 2 + rng() * 0.3, len = 105 + rng() * 45, rise = 0.25 + rng() * 0.75;
    const pos = [], nor = [], uv = [], idx = [], SEG = 6;
    for (let i = 0; i <= SEG; i++) {
      const t = i / SEG, r = len * t, y = top[1] + len * (rise * t - 1.05 * t * t), wide = 15 * Math.sin(Math.PI * Math.min(1, t * 0.9 + 0.12));
      const cx = top[0] + Math.cos(a) * r, cz = top[2] + Math.sin(a) * r, sx = -Math.sin(a) * wide, sz = Math.cos(a) * wide;
      pos.push(cx + sx, y - wide * 0.5, cz + sz, cx, y, cz, cx - sx, y - wide * 0.5, cz - sz);
      for (let j = 0; j < 3; j++) { nor.push(0, 1, 0); uv.push(t, j / 2); }
      if (i) { const o = i * 3; idx.push(o - 3, o, o - 2, o, o + 1, o - 2, o - 2, o + 1, o - 1, o + 1, o + 2, o - 1); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    k.add('far', f % 3 ? 0x4fae3e : 0x86d052, g);
  }
}

function town(k, rng) {
  const tints = [0xffe8c4, 0xffd0a4, 0xfff4e0, 0xf6bfa0, 0xffdcb0];
  const house = (x, z, w, d, h) => {
    const c = tints[rng() * tints.length | 0];
    k.box('far', c, [w, h, d], [x, h / 2, z], { bev: 0 });
    k.box('far', 0xe8b98a, [w + 14, 14, d + 14], [x, h - 6, z], { bev: 0 });
    // Windows on the sides that face the map.
    const facesX = Math.abs(x) > 1640;
    const span = facesX ? d : w;
    for (let y = 340; y < h - 50; y += 95) for (let u = -span / 2 + 50; u < span / 2 - 30; u += 85) {
      if (rng() < 0.25) continue;
      const out = (facesX ? w : d) / 2 + 1;
      k.box('far', 0x5a4a78, facesX ? [4, 46, 28] : [28, 46, 4], facesX ? [x - Math.sign(x) * out, y, z + u] : [x + u, y, z - Math.sign(z) * out], { bev: 0 });
    }
    const roof = rng();
    if (roof < 0.22) {
      const r = Math.min(w, d) * 0.36;
      k.cyl('far', c, r * 1.05, 34, [x, h + 17, z], { axis: 'y', seg: 18 });
      k.add('far', 0x2bb7ae, new THREE.SphereGeometry(r, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), [x, h + 34, z]);
      k.cyl('far', 0xffcf4a, 2, 40, [x, h + 34 + r + 16, z], { axis: 'y', seg: 6 });
    } else if (roof < 0.6) k.box('far', c, [w * 0.45, 90, d * 0.45], [x + (rng() - 0.5) * w * 0.4, h + 40, z + (rng() - 0.5) * d * 0.4], { bev: 0 });
  };
  for (const s of [-1, 1]) {
    for (let x = -2300; x < 2300;) { const w = 220 + rng() * 260; house(x + w / 2, s * (1480 + rng() * 420), w, 260, 400 + rng() * 330); x += w + rng() * 120; }
    for (let z = -1500; z < 1500;) { const w = 220 + rng() * 260; house(s * (1880 + rng() * 420), z + w / 2, 260, w, 400 + rng() * 330); z += w + rng() * 120; }
  }
  for (const [x, z, h] of [[-1950, -1700, 1150], [2150, 1500, 1000]]) { // minarets
    k.cyl('far', 0xf0dcb8, 62, h, [x, h / 2, z], { axis: 'y', r2: 48, seg: 14 });
    for (const y of [0.62, 0.9]) k.cyl('far', 0xe8b98a, 84, 22, [x, h * y, z], { axis: 'y', seg: 14 });
    k.cyl('far', 0xf0dcb8, 38, 110, [x, h + 50, z], { axis: 'y', seg: 12 });
    k.add('far', 0x2bb7ae, new THREE.ConeGeometry(50, 110, 14), [x, h + 160, z]);
  }
  for (const [x, z, h] of [[-1720, -900, 520], [-1700, 520, 470], [1730, -420, 540], [1710, 860, 480], [-820, -1310, 500], [420, -1320, 540], [900, 1310, 500], [-520, 1320, 530], [1250, -1330, 460]]) palm(k, x, z, h, rng);
}

function rubble(k, walls, rng) {
  for (let i = 0; i < 260; i++) {
    const w = walls[rng() * walls.length | 0], side = rng() * 4 | 0, off = 5 + rng() ** 2 * 34;
    const x = side === 0 ? w.x1 - off : side === 1 ? w.x2 + off : w.x1 + rng() * (w.x2 - w.x1);
    const z = side === 2 ? w.z1 - off : side === 3 ? w.z2 + off : w.z1 + rng() * (w.z2 - w.z1);
    if (Math.abs(x) > 1595 || Math.abs(z) > 1195) continue;
    if (walls.some(o => x > o.x1 && x < o.x2 && z > o.z1 && z < o.z2)) continue;
    if (i % 3) {
      const r = 1.2 + rng() ** 2 * 4, g = new THREE.IcosahedronGeometry(r, 0);
      g.scale(1, 0.6, 0.8 + rng() * 0.5);
      k.add('plain', [0xd9ab78, 0xb98a68, 0xefc992][i % 3], g, [x, r * 0.2, z], [rng(), rng() * 6, rng()]);
    } else {
      for (let b = 0; b < 7; b++) {
        const a = rng() * 6.28, h = 7 + rng() * 9, lean = 3 + rng() * 5, c = Math.cos(a), s = Math.sin(a), g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute([x - s * 0.7, 0, z + c * 0.7, x + s * 0.7, 0, z - c * 0.7, x + c * lean, h, z + s * lean], 3));
        g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1], 2));
        k.add('cloth', b % 2 ? 0x9ccc4a : 0x6fae3c, g);
      }
    }
  }
}

export function stencilPlane(cell, size, pos, rot) {
  const g = new THREE.PlaneGeometry(size, size), uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (cell % 4 + uv.getX(i)) / 4, 1 - ((cell >> 2) + 1 - uv.getY(i)) / 4);
  g.rotateX(rot[0]).rotateY(rot[1]).translate(...pos);
  return paint(g, 0xffffff);
}
export const FACING = { s: 0, e: Math.PI / 2, n: Math.PI, w: -Math.PI / 2 };

// walls: [{ x1, z1, x2, z2, h }] standing on the ground. crates: [{ x, y, z, s }]. def: the map.
export function buildDecor({ group, mats, walls, crates, def }) {
  const k = new Kit(TILES), rng = mulberry32(2024), signs = [], taken = [];
  const face = (dir, plane) => onWall(k, dir, plane);
  const take = (dir, plane, u, half) => taken.push({ dir, plane, u, half });
  const free = (dir, plane, u, half) => !taken.some(t => t.dir === dir && Math.abs(t.plane - plane) < 6 && Math.abs(t.u - u) < t.half + half);

  // ---- trims ---- (heights differ by a hair so that overlapping corners do not flicker)
  walls.forEach((w, i) => {
    const e = i * 0.05, cx = (w.x1 + w.x2) / 2, cz = (w.z1 + w.z2) / 2, lx = w.x2 - w.x1, lz = w.z2 - w.z1;
    k.box('stone', 0, [lx + 5, 20 + e, lz + 5], [cx, 10 + e / 2, cz], { bev: 0 });
    if (w.h < 200) return;
    k.box('stone', 0, [lx + 9, 13, lz + 9], [cx, w.h - 6 + e, cz], { bev: 0 });
    k.box('stone', 0, [lx + 5, 4, lz + 5], [cx, w.h - 26 + e, cz], { bev: 0 });
  });

  // ---- wall furniture ----
  const CREAM = 0xfff1d2;
  const TEAL = 0x27b3a6, BLUE = 0x3b86e6, GREEN = 0x74bf45, RUST = 0xf4643c;
  const north = face('s', -1200), south = face('n', 1200), west = face('e', -1600), east = face('w', 1600);
  for (const [w, list, c] of [
    [north, [-1350, -880, -260, 240, 860, 1300], TEAL], [south, [-1300, -820, 820, 1300], BLUE],
    [west, [-820, -420, 380, 860], GREEN], [east, [-860, -380, 420, 820], RUST],
    [face('n', -650), [-1230, -600, 1230], BLUE], [face('s', 650), [-1230, -600, 1240], TEAL],
    [face('w', -1400), [-300, 250], TEAL], [face('e', 1400), [-420, 120, 470], BLUE],
    [face('e', -450), [-520, -200, 100], RUST], [face('w', 450), [-480, -240, 330, 540], GREEN],
    [face('e', 482), [-360, 420], TEAL], [face('w', 1368), [-430, 330, 540], RUST],
  ]) for (const u of list) { shutterWindow(w, u, 176, c); take(w.dir, w.plane, u, 48); }
  for (const [w, u] of [[north, -600], [north, 600], [south, -1080], [south, 560], [west, 0], [east, 40]]) take(w.dir, w.plane, u, 78);
  plankDoor(north, -600, 78, 122, OAK); plankDoor(north, 600, 78, 122, TEAL);
  plankDoor(south, -1080, 78, 122, BLUE); plankDoor(south, 560, 78, 122, OAK);
  plankDoor(west, 0, 78, 122, OAK); plankDoor(east, 40, 78, 122, GREEN);
  awning(k, north, -600, 150, 162, [0xf2453a, CREAM]); awning(k, north, 600, 150, 162, [0x1fa9b8, CREAM]);
  awning(k, south, -1080, 144, 162, [0xffb02a, CREAM]); awning(k, east, 40, 150, 162, [0x5dbb46, CREAM]);
  // the big double doors of mid, folded back against the wall
  for (const w of [face('n', -16), face('s', 16)]) for (const s of [-1, 1]) {
    take(w.dir, w.plane, s * 136, 46);
    for (let i = 0; i < 8; i++) w.box('painted', i % 2 ? 0x2aa79c : 0x34bdb0, s * (97 + i * 11), 78, [10.4, 150, 2.6], 4);
    for (const y of [24, 80, 134]) w.box('plain', IRON, s * 136, y, [84, 5, 3], 6);
  }
  // roof beams poking out below the coping
  for (const [w, a, b] of [[face('n', -650), -1380, -1060], [face('n', -650), -790, -460], [face('s', 650), -1380, -1060], [face('s', 650), -790, -460],
    [face('w', -1400), -620, 620], [face('e', -450), -620, 200], [face('e', 1400), -620, 620], [face('w', 450), -620, -90], [face('w', 450), 100, 630]]) {
    for (let u = a + 20; u < b; u += 58) w.rod('wood', DARKWOOD, u, 214, 4.2, 15, 7);
  }
  // air conditioners, pipes and junction boxes
  for (const [w, u, y] of [[north, -1100, 150], [south, 1080, 156], [face('e', -450), -360, 150], [face('w', 450), 440, 150], [west, 620, 152], [face('w', 1368), -260, 150]]) {
    w.box('painted', 0xffffff, u, y, [42, 28, 18], 9, 1.4);
    w.rod('plain', 0x2a2c2e, u - 7, y, 9.5, 18.6, 14);
    for (let i = 0; i < 5; i++) w.box('plain', 0x8f8c84, u - 7, y - 7 + i * 3.5, [19, 0.7, 1], 18.8);
    w.box('plain', IRON, u, y - 16, [36, 3, 20]);
    k.limb('plain', 0x3c3a36, w.at(u + 16, y - 12, 3), w.at(u + 16, 236, 3), 1.3, 1.3, 6);
  }
  for (const [w, u] of [[north, -420], [north, 1120], [south, 980], [west, -620], [east, 640], [face('w', 450), 220], [face('e', -450), -90]]) {
    k.limb('painted', 0xe08a4a, w.at(u, 2, 3.4), w.at(u, 246, 3.4), 2.6, 2.6, 8);
    for (const y of [40, 120, 200]) w.box('plain', IRON, u, y, [8, 3, 6.4]);
    w.box('painted', 0x6fc0c8, u + 20, 74, [18, 26, 6], 3, 0.8);
  }

  // ---- tunnel timbers and lamps ----
  for (let z = -560; z <= 560; z += 224) {
    if (z > 180 && z < 380) continue; // side passage
    for (const w of [face('e', -1050), face('w', -800)]) w.box('wood', OAK, z, 60, [12, 120, 7]);
    k.box('wood', OAK, [250, 7, 13], [-925, 124.4, z], { bev: 0 });
  }
  for (const [x, y, z] of def.lamps) {
    k.cyl('plain', IRON, 5, 3, [x, y + 9, z], { axis: 'y', r2: 2, seg: 10 }).cyl('plain', 0x1d1b19, 0.6, 12, [x, y + 12, z], { axis: 'y', seg: 5 });
    k.add('glow', 0xffffff, new THREE.SphereGeometry(4, 12, 8), [x, y + 5, z]);
  }

  // ---- overhead ----
  cable(k, [-450, 246, -520], [450, 246, -470], 34, 'flags', rng);
  cable(k, [-450, 246, 470], [450, 246, 520], 36, 'flags', rng);
  cable(k, [-450, 246, -140], [450, 246, -180], 30, 'bulbs', rng);
  cable(k, [482, 248, -480], [1368, 248, -420], 36, 'bulbs', rng);
  cable(k, [482, 248, 300], [1368, 248, 380], 40, 'flags', rng);
  cable(k, [-1600, 290, -760], [-1400, 250, -500], 14, 'flags', rng);
  cable(k, [1400, 250, 380], [1600, 290, 560], 14, 'flags', rng);
  for (const [x, z] of [[-1100, 1], [1100, 1]]) cable(k, [x, 300, -1200], [x * 1.06, 250, -650], 34, x < 0 ? 'bulbs' : 'flags', rng);

  rubble(k, walls, rng);
  for (const [name, geo] of Object.entries(k.build().base)) {
    const m = new THREE.Mesh(geo, mats[name]);
    m.castShadow = name !== 'glow';
    m.receiveShadow = true;
    group.add(m);
  }

  // ---- the town outside ----
  const t = new Kit(TILES);
  town(t, rng);
  group.add(new THREE.Mesh(t.build().base.far, mats.far));

  // ---- painted signs ----
  const sign = (dir, plane, u, y, cell, size) => {
    const w = face(dir, plane);
    take(dir, plane, u, size / 2);
    signs.push(stencilPlane(cell, size, w.at(u, y, 0.4), [0, FACING[dir]]));
  };
  sign('n', -650, 575, 104, 1, 90); sign('n', -650, -710, 104, 2, 90);   // seen from the T side
  sign('s', 650, 800, 104, 0, 90); sign('s', 650, -710, 104, 3, 90);     // seen from the CT side
  sign('n', -16, 300, 100, 1, 84); sign('s', 16, -300, 100, 3, 84);
  for (const [dir, plane, u] of [['s', -1200, -480], ['s', -1200, 420], ['n', 1200, 700], ['e', -1600, 200], ['w', 1600, -120], ['w', 450, -160], ['e', -450, 180], ['e', 482, 260]]) sign(dir, plane, u, 84, POSTER, 62);
  // ---- worn plaster and graffiti, wherever a wall has room for it ----
  walls.forEach((w, i) => {
    if (w.h < 200) return;
    for (const [dir, plane, a, b] of [['n', w.z1, w.x1, w.x2], ['s', w.z2, w.x1, w.x2], ['w', w.x1, w.z1, w.z2], ['e', w.x2, w.z1, w.z2]]) {
      const n = Math.round((b - a) / 300);
      for (let j = 0; j < n; j++) {
        const u = a + (j + 0.25 + rng() * 0.5) * (b - a) / n, kind = rng(), size = 74 + rng() * 54;
        const [x, , z] = face(dir, plane).at(u, 0, 8), room = size / 2 + 6;
        if (u - room < a || u + room > b || !free(dir, plane, u, size / 2) || Math.abs(x) > 1602 || Math.abs(z) > 1202) continue;
        if (walls.some(o => o !== w && x > o.x1 - room && x < o.x2 + room && z > o.z1 - room && z < o.z2 + room)) continue;
        if (kind < 0.5) sign(dir, plane, u, 60 + rng() * 150, BRICKS + (rng() * 2 | 0), size);
        else if (kind < 0.8) sign(dir, plane, u, 150 + rng() * 40, CRACK + (rng() * 2 | 0), size);
        else sign(dir, plane, u, 74 + rng() * 24, GRAFFITI + (i + j) % 4, 92);
      }
    }
  });
  signs.push(stencilPlane(SITE_A, 160, [925, 0.8, -200], [-Math.PI / 2, 0]), stencilPlane(SITE_B, 160, [-925, 0.8, -300], [-Math.PI / 2, 0]));
  for (const { x, y, z, s } of crates) for (const a of Object.values(FACING)) {
    const out = s / 2 - 1.1;
    signs.push(stencilPlane(SUPPLY, s * 0.62, [x + Math.sin(a) * out, y + s / 2, z + Math.cos(a) * out], [0, a]));
  }
  const signMesh = new THREE.Mesh(merge(signs), mats.stencil);
  signMesh.receiveShadow = true;
  group.add(signMesh);
}

// ---------------- things that do collide: same outer size as their boxes ----------------
export function crateGeometry(s) {
  const k = new Kit(TILES), b = s * 0.15, t = 1.6, half = s / 2;
  k.box('wood', PINE, [s - 2 * t, s - 2 * t, s - 2 * t], [0, 0, 0], { bev: 0 });
  for (const side of [-1, 1]) for (const alongX of [true, false]) {
    const put = (u, y, len, h, r = 0) => k.box('wood', OAK, alongX ? [len, h, t] : [t, h, len], alongX ? [u, y, side * (half - t / 2)] : [side * (half - t / 2), y, u],
      { bev: 0, r: r ? (alongX ? [0, 0, r] : [r, 0, 0]) : null });
    const wide = alongX ? s : s - 2 * t;
    put(0, half - b / 2, wide, b); put(0, -half + b / 2, wide, b);
    put(-(wide - b) / 2, 0, b, s - 2 * b); put((wide - b) / 2, 0, b, s - 2 * b);
    for (const u of [-1, 1]) for (const y of [-1, 1]) k.box('wood', 0x4a4e6e, alongX ? [2, 2, 0.5] : [0.5, 2, 2],
      alongX ? [u * (half - b / 2), y * (half - b / 2), side * (half - 0.21)] : [side * (half - 0.21), y * (half - b / 2), u * (half - t - b / 2)], { bev: 0 });
  }
  for (const z of [-1, 0, 1]) k.box('wood', OAK, [s - 2 * t, t, b], [0, half - t / 2, z * (half - t - b / 2)], { bev: 0 });
  return k.build().base.wood;
}

export function barrelGeometry(r, h, color) {
  const k = new Kit(TILES), y = h / 2;
  const profile = [[0, -y], [r - 1.4, -y], [r - 0.2, -y + 0.8], [r - 1.6, -y + 3], [r - 1.6, -7.5], [r, -6.5], [r - 1.6, -5.5], [r - 1.6, 7.5], [r, 8.5], [r - 1.6, 9.5], [r - 1.6, y - 3], [r - 0.2, y - 0.8], [r - 1.4, y], [r - 2.4, y - 0.4], [r - 2.8, y - 2], [0, y - 2]];
  k.add('painted', color, new THREE.LatheGeometry(profile.map(([a, b]) => new THREE.Vector2(a, b)), 26));
  k.cyl('painted', 0x55534e, 2.6, 1.4, [r * 0.5, y - 1.6, 0], { axis: 'y', seg: 10 });
  return k.build().base.painted;
}

export function containerGeometry(w, h, d, color) {
  const k = new Kit(TILES), rail = 6, deep = 3.2;
  const dark = new THREE.Color(color).multiplyScalar(0.72).getHex();
  // Corrugated side walls: a zigzag outline pulled up to full height.
  const pts = [], hw = w / 2 - 1, hd = d / 2 - 1;
  const edge = (x0, z0, x1, z1, nx, nz) => {
    const len = Math.hypot(x1 - x0, z1 - z0), n = Math.round(len / 11);
    for (let i = 0; i < n; i++) for (const [f, o] of [[0.05, 0], [0.4, 0], [0.55, 1], [0.9, 1]]) {
      const t = (i + f) / n;
      pts.push(new THREE.Vector2(x0 + (x1 - x0) * t - nx * o * deep, z0 + (z1 - z0) * t - nz * o * deep));
    }
  };
  edge(-hw, -hd, hw, -hd, 0, -1); edge(hw, -hd, hw, hd, 1, 0); edge(hw, hd, -hw, hd, 0, 1); edge(-hw, hd, -hw, -hd, -1, 0);
  k.add('painted', color, new THREE.ExtrudeGeometry(new THREE.Shape(pts), { depth: h - 5, bevelEnabled: false }).rotateX(Math.PI / 2), [0, h / 2 - 1.5, 0]);
  for (const x of [-1, 1]) for (const z of [-1, 1]) {
    k.box('painted', dark, [rail, h, rail], [x * (w - rail) / 2, 0, z * (d - rail) / 2], { bev: 0 });
    for (const y of [-1, 1]) k.box('painted', 0x6c6a66, [rail + 1, rail, rail + 1], [x * (w - rail) / 2, y * (h - rail) / 2, z * (d - rail) / 2], { bev: 0 });
  }
  for (const y of [-1, 1]) {
    for (const z of [-1, 1]) k.box('painted', dark, [w - rail, rail, rail * 0.8], [0, y * (h - rail) / 2, z * (d - rail * 0.8) / 2], { bev: 0 });
    for (const x of [-1, 1]) k.box('painted', dark, [rail * 0.8, rail, d - rail], [x * (w - rail * 0.8) / 2, y * (h - rail) / 2, 0], { bev: 0 });
  }
  // Doors with locking bars on one short end.
  const alongX = w < d, short = Math.min(w, d), at = (u, y, out) => (alongX ? [u, y, d / 2 - out] : [w / 2 - out, y, u]);
  for (const s of [-1, 1]) {
    k.box('painted', color, alongX ? [short / 2 - rail - 1, h - 13, 2] : [2, h - 13, short / 2 - rail - 1], at(s * (short / 4 - rail / 2 + 1), 0, 1.4), { bev: 0 });
    for (const u of [0.14, 0.36]) k.cyl('painted', 0xb9b6ae, 1.1, h - 14, at(s * short * u, 0, 0.4), { axis: 'y', seg: 6 });
    k.box('painted', 0xb9b6ae, alongX ? [12, 2.4, 1.6] : [1.6, 2.4, 12], at(s * short * 0.22, -8, 0.2), { bev: 0 });
  }
  return k.build().base.painted;
}
