// Remote human players: CT-colored models with hitboxes, position interpolation.
import * as THREE from 'three';
import { clamp, disposeModel } from './utils.js';
import { SoldierModel, allyMarker } from './characters.js';
import { BLOOD } from './effects.js';

const DUCK_SCALE = 0.75; // crouching and sliding players are drawn, and hit, this much lower

class RemotePlayer {
  constructor(id, name, manager) {
    this.id = id;
    this.name = name;
    this.mgr = manager;
    // blue for teammates, red for opponents
    const coop = manager.game.net.mode === 'zombies';
    this.model = new SoldierModel(coop ? 'ct' : 't', id % (coop ? 2 : 3), { remote: this });
    this.group = this.model.group;
    this.parts = this.model.parts;
    this.hitParts = this.model.hitParts;
    this.marker = allyMarker();
    this.group.add(this.marker);
    this.walkCycle = 0;
    this.duck = false;

    this.pos = new THREE.Vector3();
    this.targetPos = new THREE.Vector3();
    this.yaw = 0;
    this.targetYaw = 0;
    this.pitch = 0;
    this.hp = 100;
    this.armor = 100;
    this.alive = true;
    this.down = false;
    this.kills = 0;
    this.deaths = 0;
    this.ping = 0;
    this.weaponId = 'ak';
    this.hitFlash = 0;
    this.deadT = 0;
    this.fallDir = 1;
    this.spottedT = -99;
    this.lastUpdate = 0;
  }

  applySnapshot(data) {
    this.targetPos.set(data.x, data.y, data.z);
    this.targetYaw = data.yaw;
    this.pitch = data.pitch;
    this.hp = data.hp;
    this.armor = data.armor;
    this.kills = data.kills;
    this.deaths = data.deaths;
    this.ping = data.ping;
    this.weaponId = data.weapon || 'ak';
    this.model.setWeapon(this.weaponId);
    this.lastUpdate = performance.now();
    const wasDown = this.down;
    this.down = !!data.down;
    this.duck = !!data.duck;
    if (this.down && !wasDown) this.fallDir = Math.random() < 0.5 ? -1 : 1;

    if (data.alive && !this.alive) {
      this.alive = true;
      this.deadT = 0;
      this.group.visible = true;
      this.group.rotation.z = 0;
      this.pos.copy(this.targetPos);
    } else if (!data.alive && this.alive) {
      this.alive = false;
      this.deadT = 0;
      this.fallDir = Math.random() < 0.5 ? -1 : 1;
    }
    this.alive = data.alive;
  }

  flashHit() {
    this.hitFlash = 0.18;
  }

  update(dt) {
    if (!this.alive) {
      this.deadT += dt;
      const k = Math.min(1, this.deadT / 0.3);
      this.group.rotation.z = this.fallDir * k * Math.PI / 2;
      this.group.position.copy(this.pos);
      if (this.deadT > 2.2 && this.group.visible) {
        this.group.visible = false;
        this.mgr.game.effects.poof(this.pos, BLOOD, 0.7);
      }
      return;
    }

    const t = clamp(dt * 14, 0, 1);
    const fromX = this.pos.x, fromZ = this.pos.z;
    this.pos.lerp(this.targetPos, t);
    const speed = Math.hypot(this.pos.x - fromX, this.pos.z - fromZ) / Math.max(dt, 1e-3);
    this.walkCycle += Math.min(speed, 260) * dt * 0.05;
    this.model.setStride(this.down ? 0 : Math.min(1, speed / 200) * Math.sin(this.walkCycle));
    let dy = ((this.targetYaw - this.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    this.yaw += dy * t;

    this.group.position.copy(this.pos);
    this.group.rotation.y = this.yaw;
    this.group.rotation.z = this.down ? this.fallDir * 1.35 : 0; // lie flat when downed
    this.group.visible = true;
    const low = this.duck && !this.down ? DUCK_SCALE : 1;
    this.group.scale.y += (low - this.group.scale.y) * Math.min(1, dt * 14);
    this.marker.visible = this.mgr.game.matchMode === 'zombies';

    if (this.hitFlash > 0) {
      this.hitFlash -= dt;
      const e = Math.max(0, this.hitFlash) * 6;
      this.model.flash(e * 0.3, e * 0.5, e);
    }

    // spotted on radar when visible
    const game = this.mgr.game;
    if (game.playerAlive) {
      const eye = game.player.eyePos();
      const rEye = new THREE.Vector3(this.pos.x, this.pos.y + 64, this.pos.z);
      const toR = rEye.clone().sub(eye);
      if (game.player.lookDir().dot(toR.normalize()) > 0.4 &&
          game.world.losClear({ x: eye.x, y: eye.y, z: eye.z }, { x: rEye.x, y: rEye.y, z: rEye.z }, 0)) {
        this.spottedT = game.time;
      }
    }
  }
}

export class RemotePlayerManager {
  constructor(game) {
    this.game = game;
    this.remotes = new Map();
  }

  add(id, name, data) {
    let r = this.remotes.get(id);
    if (!r) {
      r = new RemotePlayer(id, name, this);
      this.game.scene.add(r.group);
      this.remotes.set(id, r);
    }
    r.name = name;
    if (data) r.applySnapshot(data);
    return r;
  }

  remove(id) {
    const r = this.remotes.get(id);
    if (!r) return;
    this.game.scene.remove(r.group);
    disposeModel(r.group);
    this.remotes.delete(id);
  }

  get(id) { return this.remotes.get(id); }

  syncAll(list) {
    const seen = new Set();
    for (const data of list) {
      seen.add(data.id);
      this.add(data.id, data.name, data);
    }
    for (const id of [...this.remotes.keys()]) {
      if (!seen.has(id)) this.remove(id);
    }
  }

  update(dt) {
    for (const r of this.remotes.values()) r.update(dt);
  }

  alivePartMeshes() {
    const out = [];
    for (const r of this.remotes.values()) {
      if (!r.alive) continue;
      for (const [mesh] of r.hitParts) out.push(mesh);
    }
    return out;
  }

  applyDamage(remote, dmg, part) {
    if (!remote.alive) return false;
    remote.flashHit();
    return false; // server is authoritative; local prediction only
  }

  clear() {
    for (const id of [...this.remotes.keys()]) this.remove(id);
  }

  topScore() {
    let m = 0;
    for (const r of this.remotes.values()) m = Math.max(m, r.kills);
    return m;
  }
}