// Floor loot — what zombies drop: ammo crates, first aid, and power-ups for the whole squad.
// The server owns them (spawn/expire/grant); the client renders + auto-grabs on touch.
import * as THREE from 'three';
import { gunMaterials } from './gunModels.js';
import { supplyCrate } from './props.js';
import { powerToken } from './pickups.js';
import { DROPS } from './powerups.js';

const PICKUP_RADIUS = 72;

export class LootManager {
  constructor(game) {
    this.game = game;
    this.items = new Map(); // id -> { mesh, x, y, z, requested }
    this.crate = supplyCrate();
    this.t = 0;
  }

  add(d) {
    if (!d || this.items.has(d.id)) return;
    let mesh;
    if (d.kind in DROPS && d.kind !== 'ammo') {
      mesh = powerToken(d.kind);
    } else {
      mesh = new THREE.Mesh(this.crate.body, gunMaterials().held);
      mesh.castShadow = true;
      mesh.add(new THREE.Mesh(this.crate.glow, this.crate.glowMaterial));
    }
    const lift = d.kind in DROPS && d.kind !== 'ammo' ? 26 : 13;
    mesh.position.set(d.x, d.y + lift, d.z);
    this.game.scene.add(mesh);
    this.items.set(d.id, { mesh, lift, kind: d.kind, x: d.x, y: d.y, z: d.z, asked: 0 });
  }

  remove(id) {
    const it = this.items.get(id);
    if (!it) return;
    this.game.scene.remove(it.mesh);
    this.items.delete(id);
  }

  clear() {
    for (const id of [...this.items.keys()]) this.remove(id);
  }

  syncAll(list) {
    this.clear();
    for (const d of list || []) this.add(d);
  }

  update(dt) {
    this.t += dt;
    const g = this.game;
    const p = g.player.pos;
    const canGrab = g.online && g.matchMode === 'zombies' && g.state === 'playing';
    for (const [id, it] of this.items) {
      it.mesh.rotation.y += dt * 2.2;
      it.mesh.position.y = it.y + it.lift + Math.sin(this.t * 3 + id) * 2.5;
      it.asked -= dt;
      if (canGrab && it.asked <= 0 && !(it.kind === 'health' && g.hp >= g.maxHp) &&
          Math.hypot(p.x - it.x, p.z - it.z) < PICKUP_RADIUS && Math.abs(p.y - it.y) < 100) {
        it.asked = 0.5; // the server removes it and broadcasts loot_taken
        g.net.send({ t: 'loot_get', id });
      }
    }
  }
}
