// Power-ups on the map (deathmatch, solo and team battle): floating tokens that come back a while
// after being taken. Offline the client hands them out; online the server does.
import * as THREE from 'three';
import { Kit, blob, paint } from './geo.js';
import { toonMaterial } from './toon.js';
import { PICKUPS, PICKUP_RADIUS } from './powerups.js';

const material = toonMaterial({ vertexColors: true, rim: 0.4, spec: 0.35, gloss: 24, fill: 1.35 });
const ringMaterial = new THREE.MeshBasicMaterial({ vertexColors: true });

export const POWER_COLOR = {
  health: 0xff4d5e, armor: 0x3aa4ff, speed: 0x34d8c0, damage: 0xff8a1f,
  insta: 0xf2f0ff, double: 0xffd02e, maxammo: 0x6fd050, nuke: 0xffd02e, ammo: 0x4fb35a,
};

// Flat outline cut out of a thick slab.
function slab(points, depth) {
  const shape = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
  return new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: 1, bevelSize: 0.8, bevelSegments: 1, curveSegments: 10 }).translate(0, 0, -depth / 2);
}
const arc = (cx, cy, r, a0, a1, n = 10) => Array.from({ length: n + 1 }, (_, i) => {
  const a = a0 + (a1 - a0) * i / n;
  return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
});
const star = (n, r1, r2, turn = Math.PI / 2) => Array.from({ length: n * 2 }, (_, i) => {
  const a = turn + i * Math.PI / n, r = i % 2 ? r2 : r1;
  return [Math.cos(a) * r, Math.sin(a) * r];
});
const digit2 = [[-4, 5], [-1.5, 7.5], [2, 7.5], [4.5, 5], [4.5, 2], [-0.5, -4], [4.5, -4], [4.5, -7], [-5, -7], [-5, -4.6], [1.2, 2.4], [1.2, 4], [0.2, 4.6], [-1, 4.2], [-1.4, 3]];

const SHAPES = {
  health(k, c) { // white first-aid box with a red cross
    k.box('m', 0xfafbff, [20, 16, 9], [0, 0, 0], { bev: 1.6 }).box('m', 0xd5dcf2, [8, 3, 3], [0, 9.4, 0], { bev: 0.6 });
    for (const z of [-5, 5]) k.box('m', c, [11, 3.8, 1.2], [0, 0, z], { bev: 0.3 }).box('m', c, [3.8, 11, 1.2], [0, 0, z], { bev: 0.3 });
  },
  armor(k, c) {
    const out = (s) => [[0, -12 * s], [-7 * s, -6.5 * s], [-9.6 * s, 1 * s], [-9.6 * s, 8 * s], [0, 11 * s], [9.6 * s, 8 * s], [9.6 * s, 1 * s], [7 * s, -6.5 * s]];
    k.add('m', 0xf4f8ff, slab(out(1), 4)).add('m', c, slab(out(0.74), 6.4));
    for (const z of [-4.6, 4.6]) k.add('m', 0xffd02e, slab(star(5, 4.4, 1.9), 0.6).translate(0, 0.6, z));
  },
  speed(k, c) {
    k.add('m', c, slab([[3, 13], [-8, -2], [-1, -2], [-4, -13], [8, 2.5], [1.4, 2.5]], 5));
  },
  damage(k, c) {
    k.add('m', c, slab(star(10, 13, 8.6), 4)).add('m', 0xffe45a, slab(star(10, 9.6, 6.6, Math.PI / 2 + 0.3), 6.4));
    for (const s of [1, -1]) k.add('m', 0xc22a1c, slab(digit2.map(([x, y]) => [x * 0.62, y * 0.62]), 0.8).rotateY(s > 0 ? 0 : Math.PI).translate(0, 0, s * 4.8));
  },
  insta(k, c) { // skull
    k.add('m', c, blob(17, 15, 15, { round: 0.85, seg: 7 }).translate(0, 3, 0)).add('m', c, blob(10, 7, 9, { round: 0.4, seg: 4 }).translate(0, -6, 0));
    for (const s of [1, -1]) {
      for (const x of [-3.7, 3.7]) k.add('m', 0x2a1230, new THREE.SphereGeometry(2.7, 12, 8), [x, 2.4, s * 5.8]);
      for (const x of [-2.6, 0, 2.6]) k.box('m', 0x2a1230, [0.7, 4, 0.8], [x, -7.2, s * 4.6], { bev: 0 });
    }
  },
  double(k, c) {
    k.cyl('m', c, 12.5, 4, [0, 0, 0], { seg: 28 }).cyl('m', 0xfff0a0, 10, 5, [0, 0, 0], { seg: 28 });
    for (const s of [1, -1]) k.add('m', 0xc06a10, slab(digit2.map(([x, y]) => [x * 0.95, y * 0.95]), 0.8).rotateY(s > 0 ? 0 : Math.PI).translate(0, 0, s * 3));
  },
  maxammo(k, c) {
    k.box('m', c, [22, 10, 12], [0, -4, 0], { bev: 1 }).box('m', 0x2c3a5a, [23, 2.4, 13], [0, -1, 0], { bev: 0.4 });
    for (const x of [-7, -2.4, 2.4, 7]) k.cyl('m', 0xffc53a, 1.8, 9, [x, 4.6, 0], { axis: 'y', seg: 10 }).add('m', 0xe0532e, new THREE.SphereGeometry(1.8, 10, 6).scale(1, 1.7, 1), [x, 9, 0]);
  },
  nuke(k, c) {
    k.add('m', 0x3a4468, blob(15, 17, 15, { round: 0.95, seg: 7 }).translate(0, 1.6, 0)).cyl('m', c, 7.7, 3, [0, 1.6, 0], { axis: 'y', seg: 20 });
    for (let i = 0; i < 4; i++) k.box('m', 0xf2453a, [1.4, 7, 6], [Math.cos(i * Math.PI / 2) * 5.4, -9, Math.sin(i * Math.PI / 2) * 5.4], { r: [0, -i * Math.PI / 2 + Math.PI / 2, 0], bev: 0.2 });
  },
};

const tokens = new Map();
export function powerToken(kind) {
  if (!tokens.has(kind)) {
    const k = new Kit();
    SHAPES[kind](k, POWER_COLOR[kind]);
    const geo = k.build().base.m;
    geo.userData.shared = true;
    tokens.set(kind, geo);
  }
  const mesh = new THREE.Mesh(tokens.get(kind), material);
  mesh.castShadow = true;
  return mesh;
}
export const POWER_MATERIALS = [material, ringMaterial];

export class PickupManager {
  constructor(game) {
    this.game = game;
    this.t = 0;
    this.on = false;
    this.items = [];
    this.setMap(game.world.map);
  }

  setMap(map) {
    const { game } = this;
    for (const it of this.items) game.scene.remove(it.group);
    this.items = map.pickups.map((spot) => {
      const group = new THREE.Group(), token = powerToken(spot.kind);
      token.position.y = 30;
      const color = new THREE.Color(POWER_COLOR[spot.kind]);
      const ring = new THREE.Mesh(paint(new THREE.RingGeometry(17, 21, 32).rotateX(-Math.PI / 2).translate(0, 0.8, 0), color), ringMaterial);
      group.add(token, ring);
      group.position.set(spot.x, spot.y, spot.z);
      group.visible = this.on;
      game.scene.add(group);
      return { spot, group, token, ready: true, backIn: 0, asked: 0 };
    });
  }

  // Show or hide the whole set; every spot starts out filled.
  setActive(on) {
    this.on = on;
    for (const it of this.items) { it.ready = true; it.backIn = it.asked = 0; it.group.visible = on; }
  }

  setReady(id, ready) {
    const it = this.items.find(i => i.spot.id === id);
    if (!it) return;
    if (ready && !it.ready && this.on) this.game.effects.pop(it.group.position, POWER_COLOR[it.spot.kind]);
    it.ready = ready;
    it.group.visible = this.on && ready;
  }

  syncTaken(ids) {
    for (const it of this.items) this.setReady(it.spot.id, !ids.includes(it.spot.id));
  }

  // No point in using up a health kit at full health.
  _useful(kind) {
    const g = this.game;
    return kind === 'health' ? g.hp < 100 : kind === 'armor' ? g.armor < 100 : true;
  }

  update(dt) {
    if (!this.on) return;
    this.t += dt;
    const g = this.game, p = g.player.pos;
    for (const it of this.items) {
      if (!it.ready) {
        if (!g.online && (it.backIn -= dt) <= 0) this.setReady(it.spot.id, true);
        continue;
      }
      it.token.rotation.y += dt * 1.9;
      it.token.position.y = 30 + Math.sin(this.t * 2.6 + it.spot.id) * 3;
      it.asked -= dt;
      const { x, y, z, kind, id } = it.spot;
      if (!g.playerAlive || it.asked > 0 || Math.hypot(p.x - x, p.z - z) > PICKUP_RADIUS || Math.abs(p.y - y) > 60 || !this._useful(kind)) continue;
      if (g.online) { it.asked = 0.5; g.net.send({ t: 'pickup_get', id }); continue; }
      it.backIn = PICKUPS[kind].respawn;
      this.setReady(id, false);
      g.takePower(kind);
    }
  }
}
