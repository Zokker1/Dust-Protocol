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
    this.scale = this.group.scale.x;
    this.speed = 0;
    this.rise = this.riseT = 0;   // coming up out of the ground
    this.windup = 0;              // arms going up for a blow, then coming down
    this.blowT = 0;
    this.dazeT = 0;
    this.applySnapshot(data, true);
  }

  climbOut(time) {
    this.rise = this.riseT = time;
    this.pos.copy(this.targetPos);
    this.yaw = this.targetYaw;
  }
  strike(windup) {
    this.windup = windup;
    this.blowT = 0;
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
    const t = clamp(dt * 10, 0, 1), step = this.pos.distanceTo(this.targetPos) * t / Math.max(dt, 0.001);
    this.speed += (step - this.speed) * Math.min(1, dt * 8);
    this.pos.lerp(this.targetPos, t);
    const dy = ((this.targetYaw - this.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    this.yaw += dy * t;
    this.walkCycle += dt * (1.5 + this.speed * 0.068 / this.scale);
    this.group.position.copy(this.pos);
    this.group.rotation.y = this.yaw;
    const sway = Math.sin(this.walkCycle) * (this.scale > 1.3 ? 0.24 : 0.38) * Math.min(1, 0.15 + this.speed / 90);
    let reach = 0;
    if (this.windup > 0) {
      this.blowT += dt;
      const down = (this.blowT - this.windup) / 0.22;
      reach = down < 0 ? Math.min(1, this.blowT / this.windup * 1.25) : 1 - 2 * Math.min(1, down * 1.6);
      if (down >= 1) this.windup = 0;
    }
    if (this.riseT > 0) {
      this.riseT -= dt;
      const k = Math.max(0, this.riseT / this.rise);
      this.group.position.y -= 74 * this.scale * k ** 1.4;
      reach = Math.max(reach, Math.min(1, k * 2));
      if (Math.random() < dt * 16) this.mgr.game.effects.dust(this.pos, 2);
    }
    this.dazeT = Math.max(0, this.dazeT - dt);
    this.group.rotation.z = this.dazeT > 0 ? Math.sin(this.dazeT * 9) * 0.14 : 0;
    this.model.setStride(sway, reach);
    this.group.visible = this.alive;

    if (this.hitFlash > 0) {
      this.hitFlash -= dt;
      const e = Math.max(0, this.hitFlash) * 7;
      this.model.flash(e, e * 0.15, e * 0.1);
    }
  }
}

// How deep each kind sounds (1 = as recorded).
const VOICE = { runner: 1.25, stalker: 1.12, bomber: 0.92, summoner: 0.82, brute: 0.7, titan: 0.52 };
const HEARD = 1500; // farther groans would be too faint to notice

export class ZombieManager {
  constructor(game) {
    this.game = game;
    this.zombies = new Map();
    this.groanT = 1;
  }

  // rise: seconds it takes to climb out of the ground, for one that has just arrived
  add(data, rise = 0) {
    let z = this.zombies.get(data.id);
    if (!z) {
      z = new Zombie(data, this);
      this.game.scene.add(z.group);
      this.zombies.set(z.id, z);
    } else {
      z.applySnapshot(data);
    }
    if (rise) z.climbOut(rise);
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
    if (z) this.game.audio.play(name, z.pos, name.startsWith('titan_') ? 1 : VOICE[z.type] ?? 1);
  }

  // The Titans of this round: their names and how much health they have left together.
  bosses() {
    const list = [...this.zombies.values()].filter(z => z.type === 'titan' && z.alive);
    if (!list.length) return null;
    return { name: list.length > 1 ? `TITANS x${list.length}` : 'TITAN', left: list.reduce((n, z) => n + z.hp, 0) / list.reduce((n, z) => n + z.maxHp, 0) };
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
