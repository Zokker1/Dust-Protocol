// Things that come and go during a match: barricades, buy stations, supply crates, grenades.
import * as THREE from 'three';
import { Kit, blob, merge, paint } from './geo.js';
import { TILES, crateGeometry } from './decor.js';
import { gunMaterials, heldGunGeometry } from './gunModels.js';
import { vestGeometry } from './characters.js';
import { WEAPONS } from './weapons.js';
import { SHOP } from './zombieRules.js';

// ---------------- barricades ----------------
const BOARDS = 10;
const LOSS_ORDER = [8, 3, 6, 1, 9, 4, 7, 2, 5, 0]; // which board breaks off first

// Posts and braces, then the boards, last to break first: showing fewer indices removes boards.
export function barricadeMesh(w, d, height, mats) {
  const alongX = w > d, len = alongX ? w : d, k = new Kit(TILES);
  const put = (color, u, y, out, [l, h, t], tilt = 0) => k.box('wood', color, alongX ? [l, h, t] : [t, h, l],
    alongX ? [u, y, out] : [out, y, u], { bev: 0, r: tilt ? (alongX ? [0, 0, tilt] : [tilt, 0, 0]) : null });
  for (const u of [-len / 2 + 5, 0, len / 2 - 5]) put(0xa87c5a, u, height / 2, 0, [9, height, 9]);
  const slope = Math.atan2(height - 30, len - 20), brace = Math.hypot(height - 30, len - 20);
  put(0xc49870, 0, height / 2, -6.4, [brace, 8, 2.6], slope);
  const fixed = k.nodes.base.wood.length, step = height / BOARDS;
  for (const i of [...LOSS_ORDER].reverse()) {
    const wobble = Math.sin(i * 12.9) * 0.022;
    put([0xffe6c4, 0xe8c49a, 0xfff4e0][i % 3], Math.sin(i * 5.1) * 3, (i + 0.5) * step, i % 2 ? 6 : 7.4, [len - 4 - (i * 7) % 11, step - 2, 3], wobble);
  }
  const list = k.nodes.base.wood, count = (part) => part.reduce((n, g) => n + (g.index ? g.index.count : g.attributes.position.count), 0);
  const fixedCount = count(list.slice(0, fixed)), perBoard = count(list.slice(fixed)) / BOARDS;
  const mesh = new THREE.Mesh(merge(list), mats.wood);
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.userData.setHealth = (h) => {
    mesh.geometry.setDrawRange(0, fixedCount + perBoard * Math.ceil(h * BOARDS));
    mesh.material = h > 0.45 ? mats.wood : mats.woodBroken;
  };
  return mesh;
}

// ---------------- buy stations ----------------
export const KIND_COLOR = { gun: 0xffc83a, armor: 0x3aa0ff, box: 0xb060ff, forge: 0xff7a2a };
export const PERK_COLOR = { vigor: 0xff4d6a, hands: 0xffb02a, legs: 0x34d8c0, wind: 0x7cc4ff };

// What is drawn on the bottle and on the radar: heart, arrows, bolt or wings. y points up.
export const PERK_SIGN = {
  vigor: [[0, -4], [-4, 0], [-4, 2.4], [-2, 3.6], [0, 2], [2, 3.6], [4, 2.4], [4, 0]],
  hands: [[-4, 0], [0, 4], [0, 1.6], [4, 1.6], [4, -1.6], [0, -1.6], [0, -4]],
  legs: [[1, 4.6], [-3.4, -0.6], [-0.6, -0.6], [-1.6, -4.6], [3.2, 0.8], [0.5, 0.8]],
  wind: [[0, 4.6], [-4, 0.4], [-1.6, 0.4], [-1.6, -4], [1.6, -4], [1.6, 0.4], [4, 0.4]],
};

// A soda bottle with that sign on its label.
function sodaGeometry(perk) {
  const k = new Kit(), c = PERK_COLOR[perk], WHITE = 0xfffaf0;
  const profile = [[0, -15], [7, -15], [7.6, -14], [7.6, 1], [6.4, 5], [3, 9.4], [2.7, 14], [3.2, 14.4], [3.2, 15.6], [0, 15.6]];
  k.add('m', c, new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x, y)), 20));
  k.cyl('m', 0xffd02e, 3.7, 2.4, [0, 16.6, 0], { axis: 'y', seg: 14 }).cyl('m', WHITE, 7.9, 11, [0, -6.5, 0], { axis: 'y', seg: 20 });
  const shape = new THREE.Shape(PERK_SIGN[perk].map(([x, y]) => new THREE.Vector2(x, y)));
  for (const turn of [0, Math.PI]) k.add('m', c, new THREE.ExtrudeGeometry(shape, { depth: 1.2, bevelEnabled: false }).translate(0, -6.5, 7.4).rotateY(turn));
  return k.build().base.m;
}

// An anvil with a hammer on it.
function anvilGeometry() {
  const k = new Kit(), IRON = 0x6a7294, DARK = 0x4a4f70;
  k.box('m', DARK, [20, 5, 13], [0, -9, 0], { bev: 1 }).box('m', IRON, [10, 8, 8], [0, -3, 0], { bev: 0.8 }).box('m', IRON, [24, 7, 12], [0, 4, 0], { bev: 1 });
  k.add('m', IRON, new THREE.ConeGeometry(5, 13, 12).rotateZ(Math.PI / 2), [-17, 4.4, 0]);
  k.limb('m', 0xc98a55, [-2, 9, 1], [16, 17, 1], 1.2, 1.2, 8).box('m', 0xffc83a, [6, 11, 7], [-3, 9.6, 1], { bev: 0.8, r: [0, 0, 0.42] });
  return k.build().base.m;
}

// spot: [item, x, y, z] from the map.
export function buyStation([id, x, y, z], mats) {
  const { kind } = SHOP[id], g = new THREE.Group(), color = PERK_COLOR[id] ?? KIND_COLOR[kind];
  const glow = new THREE.MeshBasicMaterial({ color });
  const add = (geo, mat, parent = g) => { const m = new THREE.Mesh(geo, mat); parent.add(m); return m; };
  const big = kind === 'box' || kind === 'forge', s = big ? 30 : 20;
  const base = add(crateGeometry(s), mats.wood);
  base.position.y = s / 2;
  base.castShadow = base.receiveShadow = true;
  add(new THREE.RingGeometry(s * 0.8, s * 0.8 + 2, 40).rotateX(-Math.PI / 2).translate(0, 0.7, 0), glow);
  const edge = s / 2 - 0.4, strips = [];
  for (const a of [-1, 1]) for (const b of [-1, 1]) strips.push(new THREE.BoxGeometry(1.4, s, 1.4).translate(a * edge, s / 2, b * edge));
  add(merge(strips), glow);

  const item = g.userData.item = new THREE.Group();
  item.position.y = s + (kind === 'perk' ? 20 : 17);
  g.add(item);
  if (kind === 'box') {
    const mark = new Kit(); // a question mark
    mark.add('glow', 0xffffff, new THREE.TorusGeometry(5, 1.5, 8, 20, Math.PI * 1.35).rotateZ(-Math.PI * 0.42), [0, 5, 0]);
    mark.cyl('glow', 0xffffff, 1.5, 5, [0.2, -2.4, 0], { axis: 'y', seg: 8 });
    mark.add('glow', 0xffffff, new THREE.SphereGeometry(1.9, 10, 8), [0.2, -8, 0]);
    add(mark.build().base.glow, glow, item);
  } else if (kind === 'armor') {
    add(vestGeometry(), gunMaterials().cloth, item).castShadow = true;
  } else if (kind === 'perk' || kind === 'forge') {
    add(kind === 'perk' ? sodaGeometry(id) : anvilGeometry(), gunMaterials().held, item).castShadow = true;
  } else {
    const gun = add(heldGunGeometry(id, WEAPONS[id].vm.muzzle), gunMaterials().held, item);
    gun.geometry.computeBoundingBox();
    gun.geometry.boundingBox.getCenter(gun.position).negate();
    gun.castShadow = true;
  }
  g.position.set(x, y, z);
  return g;
}

// ---------------- pick-ups and grenades ----------------
export function supplyCrate() {
  const k = new Kit(), OLIVE = 0x4fb35a;
  k.box('body', OLIVE, [18, 11, 12], [0, -1, 0], { bev: 0.7 }).box('body', 0x6fd070, [19, 2.6, 13], [0, 5, 0], { bev: 0.6 });
  for (const x of [-5.5, 5.5]) k.box('body', 0x2c3a5a, [2, 11.6, 12.8], [x, -0.8, 0], { bev: 0.2 });
  k.limb('body', 0x2c3a5a, [-4, 7.6, 0], [4, 7.6, 0], 0.7, 0.7, 7);
  k.box('glow', 0xffffff, [19.2, 1, 13.2], [0, 3.1, 0], { bev: 0 });
  for (const z of [-6.3, 6.3]) for (const x of [-2.4, 0, 2.4]) k.box('glow', 0xffffff, [1.2, 4.6, 0.6], [x, -1.6, z], { bev: 0 });
  const { body, glow } = k.build().base;
  return { body, glow, glowMaterial: new THREE.MeshBasicMaterial({ color: 0xffc040 }) };
}

export function grenadeGeometries() {
  const frag = new Kit(), bottle = new Kit();
  frag.add('m', (x, y, z, out) => out.setHex(Math.abs(y % 1.9) < 0.35 ? 0x2f6b34 : 0x5cc04c), blob(6, 7, 6, { round: 0.8, seg: 7 }));
  frag.cyl('m', 0xd8dcea, 1.1, 2, [0, 4.2, 0], { axis: 'y', seg: 10 }).box('m', 0xd8dcea, [1.1, 5, 0.5], [2, 2.6, 0], { r: [0, 0, 0.35], bev: 0.1 });
  frag.add('m', 0xffc83a, new THREE.TorusGeometry(1.1, 0.2, 6, 14), [-1.8, 4.6, 0]);
  bottle.cyl('m', 0x58c46a, 2.4, 6.4, [0, -1.4, 0], { axis: 'y', seg: 14 }).cyl('m', 0x58c46a, 2.4, 2, [0, 2.8, 0], { axis: 'y', r2: 0.9, seg: 14 });
  bottle.cyl('m', 0x58c46a, 0.9, 2.6, [0, 5, 0], { axis: 'y', seg: 12 }).cyl('m', 0xff8a2a, 2.45, 2.6, [0, -2.2, 0], { axis: 'y', seg: 14 });
  bottle.limb('m', 0xfff1d2, [0, 6, 0], [1.6, 7.6, 0.4], 0.9, 0.6, 7);
  const flame = paint(blob(3, 5, 3, { round: 0.9, seg: 5, lump: 0.5 }).translate(1.8, 9.6, 0.4), 0xffa030);
  return { frag: frag.build().base.m, molotov: bottle.build().base.m, flame };
}
