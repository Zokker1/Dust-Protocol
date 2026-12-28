// Server-driven co-op zombie enemies with local interpolation and hitboxes.
import * as THREE from 'three';
import { clamp, disposeModel } from './utils.js';
import { ZOMBIE_STYLE, ZombieModel } from './characters.js';

class Zombie {
  constructor(data, manager) {
    this.mgr = manager;
    this.id = data.id;
    this.type = data.type || 'shambler';
    this.name = data.name || ZOMBIE_STYLE[this.type]?.label || 'Zombie';
    this.model = new ZombieModel(this.type, { zombie: this });
    this.group = this.model.group;
    this.parts = this.model.parts;
    this.hitParts = this.model.hitParts;
    this.pos = new THREE.Vector3();
    this.targetPos = new THREE.Vector3();
    this.yaw = 0;
    this.targetYaw = 0;
    this.hp = 1;
    this.maxHp = 1;
    this.alive = true;
    this.hitFlash = 0;
    this.walkCycle = Math.random() * 10;
    this.applySnapshot(data, true);
  }

  applySnapshot(data, instant = false) {
    this.name = data.name || this.name;
    this.type = data.type || this.type;
    this.targetPos.set(data.x, data.y, data.z);
    this.targetYaw = data.yaw ?? this.targetYaw;
    this.hp = data.hp ?? this.hp;
    this.maxHp = data.maxHp ?? this.maxHp;
    this.alive = data.alive !== false;
    if (instant) {
      this.pos.copy(this.targetPos);
      this.yaw = this.targetYaw;
      this.group.position.copy(this.pos);
      this.group.rotation.y = this.yaw;
    }
  }

  flashHit() {
    this.hitFlash = 0.16;
  }

  update(dt) {
    const t = clamp(dt * 10, 0, 1);
    this.pos.lerp(this.targetPos, t);
    const dy = ((this.targetYaw - this.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    this.yaw += dy * t;
    this.walkCycle += dt * (this.type === 'runner' ? 12 : 7);
    this.group.position.copy(this.pos);
    this.group.rotation.y = this.yaw;
    const sway = Math.sin(this.walkCycle) * (this.type === 'brute' ? 0.22 : 0.36);
    this.model.setStride(sway);
    this.group.visible = this.alive;

    if (this.hitFlash > 0) {
      this.hitFlash -= dt;
      const e = Math.max(0, this.hitFlash) * 7;
      this.model.flash(e, e * 0.15, e * 0.1);
    }
  }
}

// How deep each kind sounds (1 = as recorded).
const VOICE = { runner: 1.25, stalker: 1.12, bomber: 0.92, summoner: 0.82, brute: 0.7 };
const HEARD = 1500; // farther groans would be too faint to notice

export class ZombieManager {
  constructor(game) {
    this.game = game;
    this.zombies = new Map();
    this.groanT = 1;
  }

  add(data) {
    let z = this.zombies.get(data.id);
    if (!z) {
      z = new Zombie(data, this);
      this.game.scene.add(z.group);
      this.zombies.set(z.id, z);
    } else {
      z.applySnapshot(data);
    }
    return z;
  }

  get(id) { return this.zombies.get(id); }

  remove(id) {
    const z = this.zombies.get(id);
    if (!z) return;
    this.game.scene.remove(z.group);
    disposeModel(z.group);
    this.zombies.delete(id);
  }

  syncAll(list) {
    const seen = new Set();
    for (const data of list || []) {
      seen.add(data.id);
      this.add(data);
    }
    for (const id of [...this.zombies.keys()]) {
      if (!seen.has(id)) this.remove(id);
    }
  }

  update(dt) {
    for (const z of this.zombies.values()) z.update(dt);
    this.groanT -= dt;
    if (this.groanT <= 0) this.groan();
  }

  // One of the zombies nearby groans, so you hear where they come from. A crowd groans more often.
  groan() {
    const near = [...this.zombies.values()].filter(z => z.alive && z.pos.distanceTo(this.game.player.pos) < HEARD);
    if (near.length) this.voice(near[Math.floor(Math.random() * near.length)].id, 'zombie_groan');
    this.groanT = (0.8 + Math.random() * 1.6) * (near.length > 8 ? 0.8 : 1.5);
  }

  voice(id, name) {
    const z = this.zombies.get(id);
    if (z) this.game.audio.play(name, z.pos, VOICE[z.type] ?? 1);
  }

  alivePartMeshes() {
    const out = [];
    for (const z of this.zombies.values()) {
      if (!z.alive) continue;
      for (const [mesh] of z.hitParts) out.push(mesh);
    }
    return out;
  }

  flash(id, hp = null) {
    const z = this.zombies.get(id);
    if (!z) return;
    if (hp != null) z.hp = hp;
    z.flashHit();
  }

  clear() {
    for (const id of [...this.zombies.keys()]) this.remove(id);
  }
}
