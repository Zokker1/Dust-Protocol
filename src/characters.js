// Character models: soldiers (bots and online players) and the zombie types, drawn as cartoon
// figures: big heads, hands and boots, flat colours and eyes you can read from across the map.
// What gets shot is a set of plain boxes, the same for everyone and never drawn; the detailed
// model hangs on those boxes, so the looks can change without touching how the game plays.
import * as THREE from 'three';
import { blob, limb, merge, paint, place, roundBox } from './geo.js';
import { WEAPONS } from './weapons.js';
import { gunMaterials, heldGunGeometry } from './gunModels.js';
import { toonMaterial } from './toon.js';

const HIT_MAT = new THREE.MeshBasicMaterial({ visible: false });
HIT_MAT.userData.shared = true;

// Each character has a material of its own, because it flashes when hit. Ghosts get no ink
// outline (that is drawn from the depth buffer), only a faint shape.
function bodyMaterial(ghost = false) {
  return toonMaterial({ vertexColors: true, rim: 0.55, fill: 1.4, transparent: ghost, opacity: ghost ? 0.34 : 1, depthWrite: !ghost });
}

const cache = new Map();
function cached(key, build) {
  if (!cache.has(key)) {
    const geo = build();
    geo.userData.shared = true;
    cache.set(key, geo);
  }
  return cache.get(key);
}

// Shape list that is painted and merged into one geometry.
class Sculpt {
  constructor() { this.list = []; }
  add(color, geo, pos, rot) { this.list.push(paint(place(geo, pos, rot), color)); return this; }
  box(color, [w, h, d], pos, rot, bev = 0.6) { return this.add(color, roundBox(w, h, d, bev, 1), pos, rot); }
  blob(color, [w, h, d], pos, opts, rot) { return this.add(color, blob(w, h, d, opts), pos, rot); }
  limb(color, a, b, ra, rb, seg = 9) { return this.add(color, limb(a, b, ra, rb, seg)); }
  ball(color, r, pos, seg = 10) { return this.add(color, new THREE.SphereGeometry(r, seg, Math.max(4, seg - 4)), pos); }
  done() { return merge(this.list); }
}

function hitBox(w, h, d, pos, shift = [0, 0, 0]) {
  const geo = cached(`hit${w},${h},${d},${shift}`, () => new THREE.BoxGeometry(w, h, d).translate(...shift));
  const m = new THREE.Mesh(geo, HIT_MAT);
  m.position.set(...pos);
  return m;
}

function skinMesh(geo, mat, parent, castShadow = true) {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = castShadow;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

// Patchy colouring: picks between colours with a cheap lumpy noise.
function patches(colors, scale = 0.5, seed = 0) {
  const cs = colors.map(c => new THREE.Color(c));
  return (x, y, z, out) => {
    const n = Math.sin(x * scale + seed) + Math.sin(y * scale * 1.3 + seed * 2 + z * 0.3) + Math.sin(z * scale * 1.1 - x * 0.4 + seed);
    out.copy(cs[Math.min(cs.length - 1, Math.max(0, Math.floor((n + 1.8) / 3.6 * cs.length)))]);
  };
}

// ---------------- soldiers ----------------
const TEAMS = {
  t: { // raiders
    shirt: 0xf7e3b8, sleeve: 0xf7e3b8, pants: 0x6b4a8c, vest: 0xe8432f, trim: 0xffb52a, strap: 0x7c3a2c,
    boot: 0x5a3426, sole: 0x33202a, glove: 0xffb52a, skin: 0xf0b07c, pack: 0xb5703a,
  },
  ct: { // guards
    shirt: 0x58b4ff, sleeve: 0x58b4ff, pants: 0x35508f, vest: 0x2465d8, trim: 0xffffff, strap: 0x1d2f63,
    boot: 0x27305a, sole: 0x161b36, glove: 0xf4f7ff, skin: 0xf6c49a, pack: 0x1f4aa0,
  },
};
const WHITE = 0xffffff, PUPIL = 0x1c1426, HAIR = 0x4a2a22;

function soldierTorso(team, pose) {
  const c = TEAMS[team], s = new Sculpt();
  s.blob(c.pants, [20.5, 11, 14], [0, 32.5, 0], { round: 0.5, seg: 4 });
  s.box(c.strap, [21, 3.6, 14.6], [0, 37, 0], null, 1.2).box(c.trim, [5, 4.4, 1.6], [0, 37, -7.2], null, 0.6);
  s.blob(c.shirt, [23, 22, 14.5], [0, 47, 0], { round: 0.5, seg: 6, taper: 0.82 });
  s.limb(c.shirt, [-8.5, 54, 0], [8.5, 54, 0], 5, 5);
  s.limb(c.skin, [0, 56, 0], [0, 61, -0.4], 3.6, 3.4);
  // vest: one bold shape with a stripe, two pockets and shoulder straps
  s.blob(c.vest, [20.5, 16.5, 17.5], [0, 47, 0], { round: 0.3, seg: 5, taper: 0.9 });
  for (const x of [-6.4, 6.4]) s.box(c.vest, [4.8, 6, 15.6], [x, 54.6, 0], null, 1.6);
  s.box(c.trim, [21.2, 2.2, 17.9], [0, 50.4, 0], null, 0.8);
  for (const x of [-5, 5]) s.box(c.strap, [7, 6.6, 3.4], [x, 43.2, -8.8], null, 1.4).box(c.trim, [2, 1.6, 1], [x, 44.6, -10.6], null, 0.4);
  s.blob(c.pack, [15, 15, 7], [0, 47.5, 9.6], { round: 0.45, seg: 4 }).box(c.strap, [15.6, 2.4, 7.6], [0, 47.5, 9.8], null, 0.8);
  if (team === 't') s.limb(0xe8d3a0, [-9, 56.5, 8.4], [9, 56.5, 8.4], 3, 3); // bedroll
  else s.limb(PUPIL, [-6.4, 54, 9], [-8.4, 68, 10.4], 0.6, 0.45, 6).ball(0xff5346, 1.2, [-8.4, 68, 10.4], 8); // antenna
  // arms, holding a long gun or a pistol
  const arms = pose === 'long'
    ? [[[10.6, 53.4, 1], [13.6, 45, 0.5], [5.6, 46, -7]], [[-10.6, 53.4, -0.5], [-9, 45.6, -9.5], [1.6, 46.2, -18]]]
    : [[[10.6, 53.4, 0], [11.8, 47, -8.6], [5, 46.6, -16.6]], [[-10.6, 53.4, 0], [-8, 46.4, -8.6], [1.8, 46, -16]]];
  for (const [sh, el, wr] of arms) {
    const side = Math.sign(sh[0]);
    s.limb(c.sleeve, sh, el, 5, 4.2, 10).limb(c.sleeve, el, wr, 4.2, 3.4, 10);
    s.ball(c.vest, 5.7, [sh[0] + side * 0.6, sh[1] + 0.6, sh[2]], 12); // shoulder cap
    const cuff = wr.map((v, k) => v + (el[k] - v) * 0.22);
    s.limb(c.strap, cuff, wr.map((v, k) => v + (el[k] - v) * 0.1), 4.2, 4.2, 10);
    s.blob(c.glove, [7, 6.6, 7], [wr[0] - side * 0.4, wr[1] + 0.2, wr[2] - 0.8], { round: 0.75, seg: 5 });
  }
  return s.done();
}

// The vest alone, as shown at the armour station; centred on the origin.
export function vestGeometry() {
  const c = TEAMS.ct, s = new Sculpt();
  s.blob(c.vest, [20, 17, 12], [0, -2, 0], { round: 0.3, seg: 5, taper: 0.9 });
  for (const x of [-6, 6]) s.box(c.vest, [4.6, 7, 10], [x, 7.6, 0], null, 1.6);
  s.box(c.trim, [20.6, 2.4, 12.4], [0, 1.6, 0], null, 0.8);
  for (const x of [-4.8, 4.8]) s.box(c.strap, [7, 6.6, 3.2], [x, -5.6, -6], null, 1.2);
  return s.done();
}

// Big white eyes with dark pupils and angry brows. y = height, w = how wide open.
function eyes(s, y, z, brow, { r = 2.5, apart = 3.1, look = 0, tilt = 0.32 } = {}) {
  for (const x of [-1, 1]) {
    s.blob(WHITE, [r * 1.7, r * 2, 1.8], [x * apart, y, z], { round: 0.9, seg: 5 });
    s.blob(PUPIL, [r * 0.8, r * 1.05, 1], [x * (apart - 0.4) + look, y - 0.2, z - 0.8], { round: 0.9, seg: 4 });
    if (brow != null) s.box(brow, [r * 2.2, 1.5, 1.8], [x * apart, y + r * 1.05, z - 0.4], [0, 0, x * tilt], 0.6);
  }
}

function soldierHead(team, look) { // origin = centre of the 15u head box
  const c = TEAMS[team], s = new Sculpt();
  s.blob(c.skin, [14, 14.4, 13], [0, 0, 0], { round: 0.72, seg: 8, taper: 0.92 });
  for (const x of [-1, 1]) s.ball(c.skin, 2.3, [x * 7, -0.6, 0.6], 8);
  s.blob(c.skin, [3.2, 3.2, 3], [0, -1.6, -7], { round: 0.8, seg: 4 });
  if (team === 'ct') {
    eyes(s, 0.8, -6.4, look % 2 ? 0x2b2140 : HAIR);
    s.add(c.vest, new THREE.SphereGeometry(8.9, 22, 10, 0, Math.PI * 2, 0, Math.PI * 0.52).scale(1, 0.98, 1.02), [0, 1.9, 0.5]);
    s.add(c.strap, new THREE.TorusGeometry(8.8, 0.95, 7, 26).rotateX(Math.PI / 2).scale(1, 1, 1.02), [0, 2, 0.5]);
    s.box(c.trim, [3, 9, 17.6], [0, 6.6, 0.5], null, 1.4); // stripe over the crown
    s.box(c.strap, [11.6, 4, 2.4], [0, 6.6, -8.2], [-0.35, 0, 0], 1.2).box(0x7de8ff, [9.8, 2.6, 1], [0, 6.8, -9.6], [-0.35, 0, 0], 0.7); // goggles
    for (const x of [-1, 1]) s.box(c.strap, [2.4, 5.4, 5], [x * 7.8, -0.4, 0.8], null, 1).box(c.trim, [1, 2.6, 2.6], [x * 9, -0.4, 0.8], null, 0.5);
    if (look % 2) s.blob(c.strap, [14.6, 6.6, 13.8], [0, -4.6, -0.2], { round: 0.65, seg: 6 }).box(c.trim, [5, 1.4, 1], [0, -4.4, -7.2], null, 0.4); // face mask
    else s.box(0x8a3a3a, [4.6, 1.5, 1], [0.8, -4.7, -5.9], [0.2, 0, 0.12], 0.6).limb(c.strap, [-7.2, -2.6, -1], [-3, -6.8, -3.4], 0.7, 0.7, 6).limb(c.strap, [7.2, -2.6, -1], [3, -6.8, -3.4], 0.7, 0.7, 6);
  } else if (look === 0) { // bandit: spiky hair and a scarf over the mouth
    eyes(s, 1.2, -6.4, HAIR, { tilt: 0.42 });
    s.blob(HAIR, [14.6, 7.4, 13.8], [0, 4.6, 0.8], { round: 0.75, seg: 6 });
    for (let i = 0; i < 7; i++) { const a = -0.9 + i * 0.3; s.limb(HAIR, [Math.sin(a) * 5.4, 6.4, -1 + (i % 2) * 3], [Math.sin(a) * 9.4, 11.6 + (i % 2) * 1.6, 1.4 + (i % 2) * 3], 2.4, 0.2, 6); }
    s.blob(c.vest, [15, 7, 14.2], [0, -4.4, -0.2], { round: 0.6, seg: 6 }).add(c.vest, new THREE.ConeGeometry(5, 6, 3).rotateX(Math.PI).scale(1, 1, 0.4), [0, -8.6, -6.4]);
    for (const x of [-4, 0, 4]) s.ball(c.trim, 0.9, [x, -4, -7.1], 6);
    s.limb(c.vest, [2, -3.6, 7], [6, -7.4, 9.6], 1.6, 0.8, 7).limb(c.vest, [-1, -3.6, 7], [-3, -8.4, 9.6], 1.6, 0.8, 7);
  } else if (look === 1) { // turban and a grand moustache
    eyes(s, 0.6, -6.4, HAIR);
    s.blob(0xfff1d2, [17, 9, 16.4], [0, 5.8, 0.4], { round: 0.75, seg: 7 });
    for (const [y, tilt] of [[4, 0.16], [6.6, -0.18], [8.6, 0.12]]) s.add(c.vest, new THREE.TorusGeometry(8.3 - (y - 4) * 0.42, 0.9, 6, 22).rotateX(Math.PI / 2 + tilt), [0, y, 0.4]);
    s.ball(0x25c4b4, 1.9, [0, 5.4, -8.2], 9);
    for (const x of [-1, 1]) s.limb(HAIR, [x * 0.6, -3.6, -6.8], [x * 5, -4, -6.2], 1.5, 1.3, 8).limb(HAIR, [x * 5, -4, -6.2], [x * 7.6, -2, -5.2], 1.3, 0.2, 7);
  } else { // cap, shades and a beard
    s.blob(c.trim, [15, 7.4, 14.6], [0, 4.8, 0.6], { round: 0.7, seg: 6 }).box(c.vest, [11, 1.5, 7], [0, 3, -9], [0.14, 0, 0], 0.7).ball(c.vest, 1.3, [0, 8.8, 0.6], 8);
    for (const x of [-1, 1]) s.box(PUPIL, [5.8, 4, 1.6], [x * 3.3, 0.6, -6.7], [0, 0, x * -0.08], 0.9).box(0x8f7bff, [1.6, 0.7, 0.4], [x * 3.3 - 1, 1.5, -7.6], [0, 0, 0.5], 0.2);
    s.box(PUPIL, [14.6, 1.2, 8], [0, 1.4, -3], null, 0.4);
    s.blob(0x8a4a28, [13.6, 8, 11.4], [0, -5.2, -1], { round: 0.65, seg: 7, lump: 0.12 }).box(0x5a2a30, [4.4, 1.6, 1], [0, -3.8, -6.6], null, 0.6);
  }
  return s.done();
}

function soldierLeg(team, lower) {
  const c = TEAMS[team], s = new Sculpt();
  if (!lower) s.limb(c.pants, [0, -1, 0], [0, -14.5, -0.3], 5.6, 4.9, 11);
  else { // origin at the knee
    s.limb(c.pants, [0, 0, 0], [0, -7.5, 0.5], 4.9, 4.6, 11);
    s.blob(c.vest, [7, 6, 3.6], [0, -0.4, -4], { round: 0.6, seg: 4 });
    s.limb(c.boot, [0, -7.4, 0.6], [0, -11.6, 0.4], 5.2, 4.9, 11).add(c.trim, new THREE.CylinderGeometry(5.6, 5.6, 2.4, 12), [0, -7.6, 0.6]);
    s.blob(c.boot, [8.6, 6, 13], [0, -12.3, -1.8], { round: 0.55, seg: 5 }).box(c.sole, [8.8, 2, 13.4], [0, -14.6, -1.8], null, 0.8);
  }
  return s.done();
}

export class SoldierModel {
  constructor(team, look, owner) {
    this.team = team;
    const g = this.group = new THREE.Group();
    this.material = bodyMaterial();
    const p = this.parts = {
      legL: hitBox(10, 30, 10, [-6.5, 30, 0], [0, -15, 0]), legR: hitBox(10, 30, 10, [6.5, 30, 0], [0, -15, 0]),
      torso: hitBox(26, 28, 15, [0, 44, 0]), vest: hitBox(27, 17, 16, [0, 46, 0]),
      head: hitBox(15, 15, 14, [0, 65.5, 0]),
      armL: hitBox(6, 6, 22, [-9, 52, 0], [0, 0, -9]), armR: hitBox(6, 6, 22, [9, 52, 0], [0, 0, -9]),
    };
    p.armL.rotation.set(-0.12, -0.18, 0);
    p.armR.rotation.set(-0.12, 0.18, 0);
    g.add(...Object.values(p));
    this.shins = [p.legL, p.legR].map((leg) => {
      skinMesh(cached(team + 'thigh', () => soldierLeg(team, false)), this.material, leg);
      const shin = skinMesh(cached(team + 'shin', () => soldierLeg(team, true)), this.material, leg);
      shin.position.y = -14.5;
      return shin;
    });
    skinMesh(cached(`${team}head${look}`, () => soldierHead(team, look)), this.material, p.head);
    this.torsoMesh = skinMesh(cached(team + 'torsolong', () => soldierTorso(team, 'long')), this.material, g);
    p.gun = new THREE.Object3D();
    p.gun.position.set(2.5, 50, -4);
    p.muzzleRef = new THREE.Object3D();
    p.muzzleRef.position.set(0, 0, -26);
    p.gun.add(p.muzzleRef);
    this.weaponId = 'ak';
    this.gunMesh = skinMesh(heldGunGeometry('ak', WEAPONS.ak.vm.muzzle), gunMaterials().held, p.gun);
    this.gunMesh.position.x = 1.5;
    g.add(p.gun);
    this.hitParts = [
      [p.head, 'head'], [p.torso, 'torso'], [p.vest, 'torso'],
      [p.armL, 'arm'], [p.armR, 'arm'], [p.legL, 'leg'], [p.legR, 'leg'],
    ];
    for (const [mesh, part] of this.hitParts) mesh.userData = { ...owner, part };
  }

  setWeapon(id) {
    if (id === this.weaponId || !WEAPONS[id]) return;
    this.weaponId = id;
    const slot = WEAPONS[id].slot, pose = slot === 1 && id !== 'mp9' ? 'long' : 'short';
    this.gunMesh.geometry = heldGunGeometry(id, WEAPONS[id].vm.muzzle);
    this.torsoMesh.geometry = cached(`${this.team}torso${pose}`, () => soldierTorso(this.team, pose));
  }

  // swing: -1..1, how far the stride is; the knee folds on the leg that trails.
  setStride(swing) {
    this.parts.legL.rotation.x = swing * 0.75;
    this.parts.legR.rotation.x = -swing * 0.75;
    this.shins[0].rotation.x = -Math.max(0, -swing) * 0.5;
    this.shins[1].rotation.x = -Math.max(0, swing) * 0.5;
  }

  flash(r, g, b) { this.material.emissive.setRGB(r, g, b); }
}

// ---------------- zombies ----------------
export const ZOMBIE_STYLE = {
  shambler: { label: 'Shambler', skin: 0x8fd45a, cloth: 0x5d7fd0, pants: 0x5b4a78, scale: 1.0, eye: 0xffe94a },
  runner: { label: 'Runner', skin: 0xc7e06a, cloth: 0xf04a3a, pants: 0x3f4a86, scale: 0.86, eye: 0xff5a3a },
  brute: { label: 'Brute', skin: 0x5fae6a, cloth: 0x8a5a3a, pants: 0x4a3a56, scale: 1.34, eye: 0xffa82a },
  spitter: { label: 'Spitter', skin: 0x62d08a, cloth: 0xf0a53a, pants: 0x4c5a4a, scale: 1.05, eye: 0x9cff3a },
  stalker: { label: 'Stalker', skin: 0xbfe6ff, cloth: 0x6fa0c8, pants: 0x4f6f96, scale: 0.9, eye: 0x6ff2ff },
  bomber: { label: 'Bomber', skin: 0xf2a25a, cloth: 0xb8432a, pants: 0x5a3a3a, scale: 1.12, eye: 0xfff06a },
  summoner: { label: 'Necromancer', skin: 0xb79cf0, cloth: 0x5a2f9a, pants: 0x35205e, scale: 1.24, eye: 0xff6af0 },
  titan: { label: 'Titan', skin: 0xe8607e, cloth: 0x3a4a86, pants: 0x35265a, scale: 1.9, eye: 0xfff06a },
  boss: { label: 'DJ Rigor', skin: 0x6fe0c0, cloth: 0xff3f9a, pants: 0x3a2080, scale: 1.75, eye: 0x7de8ff },
  speaker: { label: 'Speaker', skin: 0x3a2470, cloth: 0xffc83a, pants: 0x2a1650, scale: 1, eye: 0xff5fd0 },
};
const BIG = new Set(['brute', 'titan', 'boss']);
const BONE = 0xfff2cf, GORE = 0xd8344a, DARK = 0x2a1230;
const shade = (hex, k) => new THREE.Color(hex).multiplyScalar(k).getHex();

function zombieTorso(type) { // origin = centre of the 25x31x15 torso box
  const c = ZOMBIE_STYLE[type], s = new Sculpt(), big = BIG.has(type), robe = type === 'summoner';
  s.blob(c.cloth, [big ? 28 : 23.5, 20, 15.5], [0, 5, 0], { round: 0.55, seg: 7, taper: 0.8 });
  s.blob(c.skin, [16, 13, 12], [0, -8, 0.4], { round: 0.6, seg: 5 });
  s.blob(c.pants, [19.5, 9, 13], [0, -14, 0], { round: 0.5, seg: 5 });
  s.limb(c.skin, [0, 12, -1], [0, 18, -3], 4, 3.6);
  s.limb(c.cloth, [-9, 10.6, -0.5], [9, 10.6, -0.5], big ? 7 : 5.2, big ? 7 : 5.2);
  // ragged hem
  for (let i = 0; i < 7; i++) { const a = -1.35 + i * 0.45; s.add(c.cloth, new THREE.ConeGeometry(2.6, 6.5, 4).rotateX(Math.PI), [Math.sin(a) * 9.6, -7 + (i % 2) * 1.6, -Math.cos(a) * 6.4]); }
  if (!robe && type !== 'bomber') { // a bite out of the side, ribs showing
    s.blob(GORE, [10, 11, 5], [-5, 2, -6.6], { round: 0.8, seg: 5 });
    for (let i = 0; i < 3; i++) s.limb(BONE, [-9.6, 5.2 - i * 3.4, -5.8], [-1.2, 4.6 - i * 3.2, -9], 1.05, 0.9, 7);
  }
  if (big) {
    for (const x of [-12.5, 12.5]) s.blob(c.skin, [13, 12, 13], [x, 10, 0], { round: 0.8, seg: 6 });
    for (const [x, y] of [[-14, 15], [13.4, 15.6], [-9.4, 16.6], [9, 16]]) s.limb(BONE, [x, y, 0], [x * 1.16, y + 6, 1], 1.8, 0.2, 7);
    s.box(shade(c.cloth, 0.6), [31, 3.4, 16.4], [0, 2, 0], [0, 0, 0.5], 1);
  }
  if (type === 'boss') { // a gold chain with a record on it, and a studded belt
    for (let i = 0; i < 9; i++) { const a = -1.1 + i * 0.275; s.ball(0xffc83a, 1.5, [Math.sin(a) * 9.6, 11.5 - Math.cos(a) * 9.5, -8.4], 8); }
    s.add(0x241436, new THREE.CylinderGeometry(6, 6, 1.4, 26).rotateX(Math.PI / 2), [0, -0.5, -9.2]).add(0xffc83a, new THREE.CylinderGeometry(2.2, 2.2, 1.7, 18).rotateX(Math.PI / 2), [0, -0.5, -9.3]);
    s.box(0xffc83a, [20.6, 3.4, 14], [0, -11, 0], null, 1).box(0x241436, [6.6, 4.6, 1.6], [0, -11, -7.3], null, 0.6);
    for (const x of [-1, 1]) s.box(c.cloth, [6, 5, 3], [x * 5.4, 13, -6], [0.2, 0, x * 0.5], 1.2); // collar
  }
  if (type === 'runner') s.box(BONE, [6, 6, 1], [4.6, 6, -8], [0, 0, 0.1], 0.5).box(c.cloth, [3, 3.4, 1], [4.6, 6, -8.5], [0, 0, 0.1], 0.3);
  if (type === 'spitter') for (const [x, y, z, r] of [[8, 4, -5.5, 2.6], [-8, 9, 5.5, 3], [4, 1, 6.6, 3.2]]) s.ball(0xb4f04a, r, [x, y, z], 10);
  if (type === 'bomber') {
    for (const x of [-8.5, 8.5]) s.limb(0xe8432f, [x, -6, 7.5], [x, 7, 7.5], 3.4, 3.4, 12).limb(BONE, [x, -1, 7.5], [x, 1, 7.5], 3.7, 3.7, 12);
    for (const r of [0.35, -0.35]) s.box(0x4a2a3a, [22, 2.8, 16.6], [0, 9, 0], [0, 0, r], 0.8);
  }
  if (robe) {
    s.add(c.cloth, new THREE.CylinderGeometry(9.6, 16.5, 27, 18, 3, true), [0, -26, 0]); // skirt
    s.add(0xffc83a, new THREE.TorusGeometry(9.8, 1.5, 7, 20).rotateX(Math.PI / 2), [0, -12.5, 0]);
    for (const x of [-11, 11]) s.blob(0xffc83a, [9, 5, 11], [x, 12.6, 0], { round: 0.7, seg: 4 }).limb(BONE, [x, 13, 0], [x * 1.6, 21, 2], 2.4, 0.2, 8);
  }
  return s.done();
}

function zombieHead(type) { // origin = centre of the 16u head box
  const c = ZOMBIE_STYLE[type], s = new Sculpt(), dark = shade(c.skin, 0.62);
  s.blob(c.skin, [15.4, 14, 14.4], [0, 1.6, 0.4], { round: 0.75, seg: 8 });
  s.blob(DARK, [9.6, 6, 6], [0.4, -4.6, -4.4], { round: 0.6, seg: 5 }); // open mouth
  s.blob(c.skin, [11.6, 4, 11], [0.6, -7.2, -1.6], { round: 0.5, seg: 5 }, [0.16, 0, 0.08]); // hanging jaw
  for (const [x, y, w, h] of [[-3, -2.8, 2.2, 2.6], [0, -2.7, 1.9, 2], [3, -2.8, 2.2, 3], [-1.7, -6, 1.9, 2.4], [2.2, -5.9, 2.1, 2]]) s.box(BONE, [w, h, 1.6], [x, y, -7.1], null, 0.5);
  for (const x of [-1, 1]) {
    s.blob(dark, [6.6, 6.6, 3], [x * 3.6, 2.2, -5.9], { round: 0.9, seg: 5 }); // sunken sockets
    s.ball(c.skin, 2.2, [x * 7.6, 0, 0.8], 8);
  }
  s.blob(dark, [2.4, 2.6, 2], [0, -0.9, -7], { round: 0.7, seg: 3 });
  if (type === 'summoner') {
    s.add(c.cloth, new THREE.SphereGeometry(10, 18, 12, 0.75, Math.PI * 2 - 1.5).rotateY(Math.PI / 2 + Math.PI), [0, 1.4, 1]);
    for (const x of [-1, 1]) s.limb(BONE, [x * 6, 7, 0], [x * 11.4, 12.6, 1.6], 2, 1.4, 8).limb(BONE, [x * 11.4, 12.6, 1.6], [x * 9.8, 19, -1], 1.4, 0.15, 8);
    s.ball(0xffc83a, 1.8, [0, 8.6, -7.4], 9);
  } else if (type === 'runner') {
    s.blob(c.cloth, [16.6, 12.4, 14], [0, 3.4, 2.8], { round: 0.7, seg: 6 }).box(shade(c.cloth, 0.7), [13.4, 2.2, 3], [0, 6.4, -5.8], [0.2, 0, 0], 0.9); // hood
  } else if (type === 'titan') {
    s.box(0x59607e, [16.8, 4.6, 15.8], [0, 6.2, 0.6], [0, 0, 0], 1.6).ball(0xffc83a, 1.7, [0, 6.2, -7.4], 9);
    for (const x of [-1, 1]) s.limb(BONE, [x * 7, 6.4, 0], [x * 14, 9, -2], 2.8, 2.2, 9).limb(BONE, [x * 14, 9, -2], [x * 16.4, 17, -6], 2.2, 0.2, 9); // horns
  } else if (type === 'boss') { // mohawk and headphones
    for (let i = 0; i < 6; i++) s.limb([0xff3f9a, 0xffd02e][i % 2], [0, 6.4 - Math.abs(i - 2) * 0.5, -5 + i * 2.4], [0, 16.5 - Math.abs(i - 2) * 1.5, -6.4 + i * 3.4], 2.3, 0.4, 7);
    s.add(0xf4f7ff, new THREE.TorusGeometry(10, 1.3, 8, 26, Math.PI), [0, 1.4, 1]);
    for (const x of [-1, 1]) s.blob(0xffc83a, [5, 11, 10], [x * 9.8, 1, 1], { round: 0.7, seg: 6 }).add(0x241436, new THREE.CylinderGeometry(3, 3, 1, 18).rotateZ(Math.PI / 2), [x * 12.4, 1, 1]);
    s.box(0x241436, [15.6, 5.4, 3], [0, 2.4, -6.6], null, 1.4); // shades, see zombieGlow
  } else if (type === 'brute') {
    s.box(0x6a7088, [16.4, 5, 15.4], [0, 6.4, 0.6], [0, 0, 0.05], 1.8); // iron plate, bolted on
    for (const x of [-6, 6]) s.ball(BONE, 1.3, [x, 6.4, -7.2], 7);
  } else if (type !== 'stalker') {
    s.blob(0xff8fa8, [9, 5, 8.4], [2.6, 7.4, 0.8], { round: 0.8, seg: 6, lump: 0.45 }); // brains
    for (let i = 0; i < 6; i++) { const a = 2.2 + i * 0.5; s.limb(DARK, [Math.sin(a) * 5 - 2, 7.2, Math.cos(a) * 4], [Math.sin(a) * 9 - 2.6, 10.4 + (i % 2) * 2, Math.cos(a) * 6.4], 1.2, 0.15, 5); }
  }
  return s.done();
}

function zombieArm(type) { // origin at the shoulder, reaching along -z
  const c = ZOMBIE_STYLE[type], s = new Sculpt(), k = BIG.has(type) ? 1.35 : type === 'runner' ? 0.85 : 1;
  s.limb(c.skin, [0, 0, 0.5], [0, -0.7, -11], 3.4 * k, 2.9 * k).limb(c.skin, [0, -0.7, -11], [0, 0.3, -19], 2.9 * k, 2.5 * k);
  s.limb(c.cloth, [0, 0.1, 1], [0, -0.4, -7], 4.5 * k, 4.4 * k, 10);
  if (type === 'summoner') s.limb(c.cloth, [0, -0.4, -7], [0, -1.6, -16], 4.4, 5.8, 11);
  s.limb(GORE, [0.6 * k, 0.6, -12], [0.6 * k, 0.8, -14.4], 2.7 * k, 2.7 * k, 8).limb(BONE, [0, 1, -12.4], [0, 1.2, -14], 1.9 * k, 1.9 * k, 7);
  s.blob(c.skin, [6.4 * k, 4.6, 6], [0, 0.2, -21], { round: 0.7, seg: 4 });
  for (let i = 0; i < 3; i++) {
    const x = (-2.1 + i * 2.1) * k;
    s.limb(c.skin, [x, 0.4, -23], [x * 1.25, 0, -25.6], 1.15, 0.95, 7).limb(BONE, [x * 1.25, 0, -25.6], [x * 1.3, -1.6, -27.6], 0.8, 0.1, 6);
  }
  return s.done();
}

function zombieLeg(type, lower) {
  const c = ZOMBIE_STYLE[type], s = new Sculpt(), k = BIG.has(type) ? 1.2 : 1;
  if (!lower) s.limb(c.pants, [0, -1, 0], [0, -13.5, -0.5], 5.2 * k, 4.4 * k, 10);
  else {
    s.limb(c.pants, [0, 0, 0], [0, -5, 0.5], 4.4 * k, 4.3 * k, 10).limb(c.skin, [0, -5, 0.5], [0, -11.4, 0.6], 3 * k, 2.8 * k, 9);
    for (let i = 0; i < 5; i++) s.add(c.pants, new THREE.ConeGeometry(1.7 * k, 4, 4).rotateX(Math.PI), [Math.sin(i * 1.257) * 3 * k, -6.8, Math.cos(i * 1.257) * 3 * k + 0.5]);
    s.blob(type === 'runner' ? 0xfff2cf : c.skin, [7.2 * k, 4.6, 11.4], [0, -12.3, -2], { round: 0.6, seg: 5 });
    if (type === 'runner') s.box(c.cloth, [7.4, 1.4, 11.6], [0, -13.8, -2], null, 0.6);
  }
  return s.done();
}

function zombieGlow(type, where) {
  const s = new Sculpt(), eye = ZOMBIE_STYLE[type].eye;
  if (type === 'boss') { // an equalizer runs over his shades and his chest
    const bars = where === 'head' ? [[-6, 1.8], [-4, 3], [-2, 1.4], [2, 2.6], [4, 3.4], [6, 1.6]] : [];
    for (const [x, h] of bars) s.box(x < 0 ? eye : 0xff5fd0, [1.4, h, 0.6], [x, 2.4, -8.2], null, 0.2);
    if (where === 'torso') s.add(eye, new THREE.CylinderGeometry(1, 1, 0.6, 14).rotateX(Math.PI / 2), [0, -0.5, -10.2]);
  } else if (where === 'head') { // one eye bulges more than the other
    for (const [x, r] of [[-3.6, 2.7], [3.6, 2]]) s.ball(eye, r, [x, 2.2, -6.8], 12).ball(DARK, r * 0.4, [x * 0.92, 2.1, -6.8 - r * 0.78], 7);
  } else if (type === 'spitter') {
    s.blob(0x7dff3a, [10, 10, 8], [0, 9, -7.4], { round: 0.9, seg: 8 }).ball(0xc8ff6a, 2.6, [5.6, 3, -7.4], 10).ball(0xc8ff6a, 2, [-3, 15.4, -6], 10);
  } else if (type === 'bomber') {
    s.blob(patches([0xff4a1e, 0xff7a1e, 0xffa82a, 0xffd23a], 0.7, 1), [18, 18, 15], [0, -2, -3.8], { round: 0.9, seg: 12 });
    for (const x of [-8.5, 8.5]) s.ball(0xfff06a, 1.8, [x, 11.4, 7.5], 8);
  } else if (type === 'titan') { // cracks with fire inside
    for (const [x, y, len, r] of [[-5, 9, 8, 0.7], [1, 6, 9, -0.5], [6, 10, 7, 0.4], [3, 0, 6, 1.1], [-7, 1, 5, -0.8]]) s.box(0xffb02a, [1.7, len, 1.6], [x, y, -8], [0, 0, r], 0.4);
  } else if (type === 'summoner') {
    for (let i = 0; i < 5; i++) s.box(0xff7af2, [1.5, 4, 0.8], [-6 + i * 3, -2 + (i % 2) * 3, -8.4], [0, 0, i * 0.7], 0.3);
    s.ball(0xffa6f8, 2.8, [0, 8.6, -8], 12);
  } else return null;
  return s.done();
}

const glowMat = new THREE.MeshBasicMaterial({ vertexColors: true });
glowMat.userData.shared = true;

export class ZombieModel {
  constructor(type, owner) {
    if (!ZOMBIE_STYLE[type]) type = 'shambler';
    const g = this.group = new THREE.Group(), ghost = type === 'stalker';
    g.scale.setScalar(ZOMBIE_STYLE[type].scale);
    this.material = bodyMaterial(ghost);
    const p = this.parts = {
      legL: hitBox(9, 28, 9, [-6, 28, 0], [0, -14, 0]), legR: hitBox(9, 28, 9, [6, 28, 0], [0, -14, 0]),
      torso: hitBox(25, 31, 15, [0, 45, 0]), head: hitBox(16, 15, 15, [0, 67, -2]),
      armL: hitBox(6, 7, 27, [-11, 53, -2], [0, 0, -11]), armR: hitBox(6, 7, 27, [11, 53, -2], [0, 0, -11]),
    };
    p.torso.rotation.x = 0.08;
    p.armL.rotation.set(-0.85, -0.18, 0.05);
    p.armR.rotation.set(-0.85, 0.18, -0.05);
    if (type === 'bomber') p.torso.scale.set(1.25, 1.1, 1.25);
    g.add(...Object.values(p));
    const skin = (name, build, parent) => skinMesh(cached(type + name, build), this.material, parent, !ghost);
    skin('torso', () => zombieTorso(type), p.torso);
    skin('head', () => zombieHead(type), p.head);
    skin('arm', () => zombieArm(type), p.armL);
    skin('arm', () => zombieArm(type), p.armR);
    this.shins = [p.legL, p.legR].map((leg) => {
      skin('thigh', () => zombieLeg(type, false), leg);
      const shin = skin('shin', () => zombieLeg(type, true), leg);
      shin.position.y = -13.5;
      return shin;
    });
    for (const [where, parent] of [['head', p.head], ['torso', p.torso]]) {
      if (where === 'torso' && !['spitter', 'bomber', 'summoner', 'titan', 'boss'].includes(type)) continue;
      parent.add(new THREE.Mesh(cached(`${type}glow${where}`, () => zombieGlow(type, where)), glowMat));
    }
    this.hitParts = [
      [p.head, 'head'], [p.torso, 'torso'], [p.armL, 'arm'], [p.armR, 'arm'], [p.legL, 'leg'], [p.legR, 'leg'],
    ];
    for (const [mesh, part] of this.hitParts) mesh.userData = { ...owner, part };
  }

  // reach: 0 = arms out in front, 1 = raised to strike, below 0 = brought down.
  setStride(sway, reach = 0) {
    const p = this.parts, calm = 1 - Math.min(1, Math.abs(reach)), arms = -0.85 + (reach > 0 ? 2.1 : 0.5) * reach;
    p.legL.rotation.x = sway;
    p.legR.rotation.x = -sway;
    p.armL.rotation.x = arms - sway * 0.55 * calm;
    p.armR.rotation.x = arms + sway * 0.55 * calm;
    p.torso.rotation.x = 0.08 - reach * 0.16;
    this.shins[0].rotation.x = -Math.max(0, -sway) * 1.1;
    this.shins[1].rotation.x = -Math.max(0, sway) * 1.1;
  }

  flash(r, g, b) { this.material.emissive.setRGB(r, g, b); }
}

// One of DJ Rigor's speakers. The cones are the weak spot, and they move with the beat.
export class SpeakerModel {
  constructor(owner) {
    const g = this.group = new THREE.Group(), c = ZOMBIE_STYLE.speaker;
    this.material = bodyMaterial();
    const p = this.parts = { torso: hitBox(66, 108, 48, [0, 54, 0]), head: hitBox(48, 48, 14, [0, 37, -25]), arm: hitBox(28, 28, 12, [0, 84, -24]) };
    g.add(...Object.values(p));
    skinMesh(cached('speakerbox', () => {
      const s = new Sculpt();
      s.box(c.skin, [66, 104, 48], [0, 0, 0], null, 4).box(c.pants, [57, 95, 3], [0, 0, -23.6], null, 1.4);
      for (const x of [-1, 1]) for (const y of [-1, 1]) s.box(c.cloth, [11, 11, 50], [x * 29, y * 48, 0], null, 3);
      for (const x of [-1, 1]) s.limb(0xf4f7ff, [x * 14, 50, 2], [x * 14, 59, 2], 2, 2, 8);
      return s.limb(0xf4f7ff, [-14, 59, 2], [14, 59, 2], 2.4, 2.4, 9).done();
    }), this.material, p.torso);
    const cone = (r) => cached('speakercone' + r, () => {
      const s = new Sculpt();
      s.add(c.cloth, new THREE.TorusGeometry(r, r * 0.11, 8, 30), [0, 0, -1]).add(0x241436, new THREE.CylinderGeometry(r, r * 0.45, r * 0.3, 28, 1, true).rotateX(-Math.PI / 2), [0, 0, 0]);
      return s.add(0x4a3490, new THREE.CylinderGeometry(r * 0.96, r * 0.96, 1, 28).rotateX(Math.PI / 2), [0, 0, 1.5]).ball(0x241436, r * 0.36, [0, 0, 0], 14).done();
    });
    const lit = (r) => cached('speakerglow' + r, () => new Sculpt().add(c.eye, new THREE.TorusGeometry(r * 0.66, r * 0.07, 6, 28), [0, 0, -1.6]).ball(c.eye, r * 0.2, [0, 0, -r * 0.24], 12).done());
    this.cones = [[p.head, 22, 0], [p.arm, 12, -0.5]].map(([parent, r]) => { const m = skinMesh(cone(r), this.material, parent); m.add(new THREE.Mesh(lit(r), glowMat)); return m; });
    this.t = Math.random();
    this.hitParts = [[p.head, 'head'], [p.arm, 'head'], [p.torso, 'torso']];
    for (const [mesh, part] of this.hitParts) mesh.userData = { ...owner, part };
  }
  setStride() {
    const k = 1 - (performance.now() / 470 + this.t) % 1;
    this.cones[0].scale.setScalar(1 + 0.13 * k * k);
    this.cones[1].scale.setScalar(1 + 0.1 * (1 - k) ** 2);
  }
  flash(r, g, b) { this.material.emissive.setRGB(r, g, b); }
}

// Arrow floating over the head of someone on the player's side.
const markerGeo = new THREE.ConeGeometry(5, 8, 4).rotateX(Math.PI);
const markerMat = new THREE.MeshBasicMaterial({ color: 0x3aa4ff });
markerGeo.userData.shared = markerMat.userData.shared = true;
export function allyMarker() {
  const m = new THREE.Mesh(markerGeo, markerMat);
  m.position.y = 92;
  return m;
}

// One of each kind of material used above, for compiling their shaders ahead of time.
export const WARMUP_MATERIALS = [
  glowMat,
  markerMat,
  bodyMaterial(),
  bodyMaterial(true),
];
