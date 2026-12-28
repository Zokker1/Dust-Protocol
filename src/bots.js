// Bots: raiders ('t'), and in team battle guards ('ct') on the player's side. Waypoint patrol
// (A* over the world nav graph), and combat AI with reaction time, burst fire,
// strafing, and target memory. Bots use the same AABB collide-and-slide as the player.
// Foes are other bots or game.me, which offers the same few fields for the player.
import * as THREE from 'three';
import { clamp, gaussian, disposeModel } from './utils.js';
import { WEAPONS } from './weapons.js';
import { PLAYER_PART_MULT } from './weaponStats.js';
import { SoldierModel, allyMarker } from './characters.js';
import { BLOOD } from './effects.js';

const HW = 16, H = 72, STEP = 18, EPS = 0.03, GRAVITY = 800, JUMP_VEL = 302;
const NODE_RADIUS = 14;               // how close counts as having reached a path node
const STUCK_TIME = 0.6, STUCK_DIST = 25; // less progress than this while walking = stuck
const DETOUR_TIME = 0.5;
const SIGHT = 3200, FADE_AT = 2.2;    // how far bots see; when a body disappears

export const BOT_NAMES = [
  'Rush_B_Boris', 'OneTapOleg', 'DustDevil', 'FlickWizard', 'SilentEco',
  'CrouchPeek', 'SmokeMid', 'NadeLord', 'EcoFrog', 'PeekABoo',
  'SlideKing', 'PixelPekka', 'BunnyHopper', 'LagLasse',
];

const DIFFICULTY = {
  easy: { err: 2.3, reaction: 0.7, burstMax: 4 },
  normal: { err: 1.35, reaction: 0.45, burstMax: 6 },
  hard: { err: 0.8, reaction: 0.3, burstMax: 8 },
};

class Bot {
  constructor(name, weaponId, manager, team = 't') {
    this.name = name;
    this.team = team;
    this.weaponId = weaponId;
    this.mgr = manager;
    this.world = manager.game.world;
    this.model = new SoldierModel(team, manager.bots.filter(b => b.team === team).length % (team === 't' ? 3 : 2), { bot: this });
    if (team === 'ct') this.model.group.add(allyMarker());
    this.model.setWeapon(weaponId);
    this.group = this.model.group;
    this.parts = this.model.parts;
    this.hitParts = this.model.hitParts;
    for (const [mesh, part] of this.hitParts) mesh.userData.mult = PLAYER_PART_MULT[part];

    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.yaw = 0;
    this.targetYaw = 0;
    this.onGround = false;
    this.hp = 100;
    this.alive = true;
    this.kills = 0;
    this.deaths = 0;
    this.ping = 8 + Math.floor(Math.random() * 55);

    this.state = 'patrol';
    this.path = null;
    this.pathIdx = 0;
    this.repathT = 0;
    this.stuckT = 0;
    this.stuckPos = new THREE.Vector3();
    this.detourT = 0;
    this.detourYaw = 0;
    this.lastSeenPos = new THREE.Vector3();
    this.lastSeenT = -99;
    this.reactionT = 0;
    this.burstLeft = 0;
    this.burstCd = 0;
    this.shotCd = 0;
    this.strafeDir = 1;
    this.strafeT = 0;
    this.walkCycle = 0;
    this.deadT = 0;
    this.respawnT = 0;
    this.hitFlash = 0;
    this.spottedT = -99;
    this.pingT = -99;
    this.percT = Math.random() * 0.12;
    this.target = null;   // foe in view
    this.lastFoe = null;  // the one being fought or hunted
  }

  get speed() { return Math.hypot(this.vel.x, this.vel.z); }
  get height() { return H; }
  get def() { return WEAPONS[this.weaponId]; }
  eyePos() { return new THREE.Vector3(this.pos.x, this.pos.y + 64, this.pos.z); }

  _overlap() {
    const p = this.pos;
    for (const b of this.world.colliders) {
      if (p.x - HW < b.maxX && p.x + HW > b.minX &&
          p.y < b.maxY && p.y + H > b.minY &&
          p.z - HW < b.maxZ && p.z + HW > b.minZ) return b;
    }
    return null;
  }

  _slideAxis(key, delta) {
    if (Math.abs(delta) < 1e-7) return false;
    this.pos[key] += delta;
    let hit = false;
    for (let i = 0; i < 4; i++) {
      const b = this._overlap();
      if (!b) break;
      hit = true;
      if (key === 'x') this.pos.x = delta > 0 ? b.minX - HW - EPS : b.maxX + HW + EPS;
      else this.pos.z = delta > 0 ? b.minZ - HW - EPS : b.maxZ + HW + EPS;
    }
    return hit;
  }

  _moveY(delta) {
    this.pos.y += delta;
    let hit = false;
    for (let i = 0; i < 4; i++) {
      const b = this._overlap();
      if (!b) break;
      hit = true;
      if (delta <= 0) this.pos.y = b.maxY + EPS;
      else this.pos.y = b.minY - H - EPS;
    }
    return hit;
  }

  _moveHoriz(key, delta) {
    const sx = this.pos.x, sy = this.pos.y, sz = this.pos.z;
    if (!this._slideAxis(key, delta) || !this.onGround) return;
    const slidX = this.pos.x, slidZ = this.pos.z;
    this.pos.set(sx, sy + STEP, sz);
    if (this._overlap()) { this.pos.set(slidX, sy, slidZ); return; }
    this._slideAxis(key, delta);
    if (!this._moveY(-STEP - 1)) this.pos.set(slidX, sy, slidZ);
  }

  physics(dt) {
    this.vel.y -= GRAVITY * dt;
    const wasGround = this.onGround;
    this._moveHoriz('x', this.vel.x * dt);
    this._moveHoriz('z', this.vel.z * dt);
    if (this._moveY(this.vel.y * dt)) {
      if (this.vel.y <= 0) this.onGround = true;
      this.vel.y = 0;
    } else if (wasGround && this.vel.y <= 0 && this._moveY(-STEP - 2)) {
      this.onGround = true;
      this.vel.y = 0;
    } else {
      this.onGround = false;
    }
  }

  // The nearest foe in view, preferring the one already being fought.
  _look(eye) {
    const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
    let best = null, bestD = SIGHT;
    for (const foe of this.mgr.game.foesOf(this.team)) {
      if (!foe.alive) continue;
      const at = foe.eyePos(), dx = at.x - eye.x, dz = at.z - eye.z;
      const dist = Math.hypot(dx, at.y - eye.y, dz), rank = foe === this.lastFoe ? dist * 0.7 : dist;
      if (dist >= SIGHT || rank >= bestD) continue;
      if (dist >= 280 && (dx * fx + dz * fz) / (Math.hypot(dx, dz) || 1) <= 0.25) continue; // behind
      if (this.world.losClear(eye, at, 0)) { best = foe; bestD = rank; }
    }
    return best;
  }

  update(dt) {
    const game = this.mgr.game;
    if (!this.alive) {
      if (this.deadT < FADE_AT && this.deadT + dt >= FADE_AT) game.effects.poof(this.pos, BLOOD, 0.7);
      this.deadT += dt;
      const k = Math.min(1, this.deadT / 0.3);
      this.group.rotation.z = this.fallDir * k * Math.PI / 2;
      this.group.position.y = this.pos.y + 2 - k * 0;
      if (this.deadT > FADE_AT) this.group.visible = false;
      this.respawnT -= dt;
      if (this.respawnT <= 0) this.mgr.respawn(this);
      return;
    }

    const player = game.player, eye = this.eyePos();
    const dist = player.eyePos().distanceTo(eye); // to the listener, for footsteps

    // perception (staggered ~10Hz)
    this.percT -= dt;
    if (this.percT <= 0) {
      this.percT = 0.1;
      this.target = this._look(eye);
      // Foes seen by the player or a teammate show on the radar.
      if (this.team === 'ct') { if (this.target) this.target.spottedT = game.time; }
      else if (game.playerAlive) {
        const pEye = player.eyePos();
        if (player.lookDir().dot(eye.clone().sub(pEye).normalize()) > 0.45 && this.world.losClear(pEye, eye, 0)) this.spottedT = game.time;
      }
    }
    if (this.target && !this.target.alive) this.target = null;
    const foe = this.target;

    if (foe) {
      if (this.state !== 'combat' || this.lastFoe !== foe) {
        this.state = 'combat';
        this.reactionT = this.mgr.diff.reaction * (0.8 + Math.random() * 0.6);
        this.burstLeft = 0;
        this.burstCd = 0.1;
      }
      this.lastFoe = foe;
      this.lastSeenPos.copy(foe.pos);
      this.lastSeenT = game.time;
    } else if (this.state === 'combat' && game.time - this.lastSeenT > 3.5) {
      this.state = 'hunt';
      this.path = null;
    }
    if (this.state !== 'patrol' && this.lastFoe && !this.lastFoe.alive) { this.state = 'patrol'; this.path = null; this.lastFoe = null; }

    const speed = this.def.speed * 0.92;

    if (foe && this.state === 'combat') {
      const foeEye = foe.eyePos(), foeDist = foeEye.distanceTo(eye);
      this.targetYaw = Math.atan2(eye.x - foeEye.x, eye.z - foeEye.z);
      // strafe / spacing
      this.strafeT -= dt;
      if (this.strafeT <= 0) {
        this.strafeT = 0.45 + Math.random() * 0.8;
        this.strafeDir = Math.random() < 0.5 ? -1 : 1;
      }
      const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
      const fwd = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
      let mx = right.x * this.strafeDir, mz = right.z * this.strafeDir;
      if (this.weaponId === 'awp') { mx = 0; mz = 0; }
      else if (this.weaponId === 'nova') {
        if (foeDist > 420) { mx += fwd.x; mz += fwd.z; }
        else if (foeDist < 180) { mx -= fwd.x * 0.5; mz -= fwd.z * 0.5; }
      }
      else if (foeDist > 950) { mx += fwd.x; mz += fwd.z; }
      else if (foeDist < 220) { mx -= fwd.x * 0.8; mz -= fwd.z * 0.8; }
      const ml = Math.hypot(mx, mz);
      const cs = (this.weaponId === 'awp' || this.weaponId === 'nova') ? 0 : 0.55;
      this.vel.x = ml > 0 ? mx / ml * speed * cs : 0;
      this.vel.z = ml > 0 ? mz / ml * speed * cs : 0;

      // shooting
      this.reactionT -= dt;
      this.shotCd -= dt;
      this.burstCd -= dt;
      const aimErr = Math.abs(((this.targetYaw - this.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
      if (this.reactionT <= 0 && aimErr < 0.25) {
        if (this.burstLeft <= 0 && this.burstCd <= 0) {
          const bm = this.mgr.diff.burstMax;
          this.burstLeft = this.def.id === 'awp' ? 1 : this.def.id === 'deagle' ? 2 : this.def.id === 'nova' ? 1 : 3 + Math.floor(Math.random() * (bm - 2));
          this.burstCd = this.def.id === 'awp' ? 1.6 : this.def.id === 'nova' ? 0.85 + Math.random() * 0.35 : 0.4 + Math.random() * 0.5;
        }
        if (this.burstLeft > 0 && this.shotCd <= 0) {
          this.shoot(foe, foeEye);
          this.burstLeft--;
          this.shotCd = this.def.id === 'nova' ? 0.95 : (60 / this.def.rpm) * 1.12;
          if (this.burstLeft === 0) this.burstCd = 0.45 + Math.random() * 0.55;
        }
      }
    } else if (this.state === 'combat' || this.state === 'hunt') {
      // move to last known position
      this.followPath(this.lastSeenPos, speed, dt);
      if (this.pos.distanceTo(this.lastSeenPos) < 90 || (this.state === 'hunt' && game.time - this.lastSeenT > 8)) {
        this.state = 'patrol';
        this.path = null;
      }
    } else {
      // patrol to random waypoints
      if (!this.path || this.pathIdx >= this.path.length) {
        const wps = this.world.waypoints.filter(w => w.edges.length); // skip any inside a container
        let target = wps[Math.floor(Math.random() * wps.length)].pos;
        if (game.teams && Math.random() < 0.65) { // team battle: go where the fight is
          const foes = game.foesOf(this.team).filter(f => f.alive);
          if (foes.length) target = foes[Math.floor(Math.random() * foes.length)].pos;
        }
        this.path = this.world.navPath(this.pos, target);
        this.pathIdx = 0;
      }
      this.followPath(null, speed, dt);
    }

    // separation from other bots
    for (const o of this.mgr.bots) {
      if (o === this || !o.alive) continue;
      const dx = this.pos.x - o.pos.x, dz = this.pos.z - o.pos.z;
      const d = Math.hypot(dx, dz);
      if (d < 38 && d > 0.01) {
        this.vel.x += dx / d * 90;
        this.vel.z += dz / d * 90;
      }
    }

    // turn toward target yaw
    let dy = ((this.targetYaw - this.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    this.yaw += clamp(dy, -7 * dt, 7 * dt);

    this.physics(dt);

    // animate
    const spd = Math.hypot(this.vel.x, this.vel.z);
    if (this.onGround && spd > 20) {
      this.walkCycle += spd * dt * 0.05;
      // footsteps audible to player
      this.stepAcc = (this.stepAcc || 0) + spd * dt;
      if (this.stepAcc > 100 && dist < 950) {
        this.stepAcc = 0;
        game.audio.play('step', this.pos);
      }
    }
    const sw = Math.min(1, spd / 200) * Math.sin(this.walkCycle);
    this.model.setStride(sw);
    this.group.position.copy(this.pos);
    this.group.rotation.y = this.yaw;
    this.group.rotation.z = 0;

    if (this.hitFlash > 0) {
      this.hitFlash -= dt;
      const e = Math.max(0, this.hitFlash) * 6;
      this.model.flash(e, 0, 0);
    }
  }

  followPath(target, speed, dt) {
    if (target && (!this.path || this.repathT <= 0)) {
      this.path = this.world.navPath(this.pos, target);
      this.pathIdx = 0;
      this.repathT = 1.5;
    }
    this.repathT -= dt;
    if (!this.path || this.pathIdx >= this.path.length) { this.vel.x = this.vel.z = 0; this.stuckT = 0; return; }

    // Stuck (corner, another bot, a doorway jam)? Hop off in a random direction, then replan.
    if (this.detourT > 0) {
      this.detourT -= dt;
      this.vel.x = -Math.sin(this.detourYaw) * speed;
      this.vel.z = -Math.cos(this.detourYaw) * speed;
      if (this.detourT <= 0) { this.path = null; this.repathT = 0; this.stuckT = 0; }
      return;
    }
    if (this.stuckT === 0) this.stuckPos.copy(this.pos);
    this.stuckT += dt;
    if (this.stuckT >= STUCK_TIME) {
      const stuck = Math.hypot(this.pos.x - this.stuckPos.x, this.pos.z - this.stuckPos.z) < STUCK_DIST;
      this.stuckT = 0;
      if (stuck) {
        this.detourT = DETOUR_TIME;
        this.detourYaw = Math.random() * Math.PI * 2;
        if (this.onGround) { this.vel.y = JUMP_VEL; this.onGround = false; }
        return;
      }
    }

    const node = this.path[this.pathIdx];
    const dx = node.x - this.pos.x, dz = node.z - this.pos.z;
    const d = Math.hypot(dx, dz);
    if (d < NODE_RADIUS) { this.pathIdx++; return; }
    this.vel.x = dx / d * speed;
    this.vel.z = dz / d * speed;
    this.targetYaw = Math.atan2(-dx, -dz);
  }

  shoot(foe, foeEye) {
    const game = this.mgr.game;
    const muzzle = new THREE.Vector3();
    this.parts.muzzleRef.getWorldPosition(muzzle);
    // aim eye-ish with gaussian error
    const target = foeEye.clone();
    target.y -= 6 + Math.random() * 18; // aim center mass
    const dir = target.sub(muzzle);
    const d = dir.length();
    dir.normalize();
    const err = 0.012 * this.mgr.diff.err * (1 + d / 1500) *
      (foe.speed > 140 ? 1.35 : 1) *
      (this.speed > 50 ? 1.3 : 1);
    dir.x += gaussian() * err;
    dir.y += gaussian() * err * 0.7;
    dir.z += gaussian() * err;
    dir.normalize();
    game.botShoot(this, muzzle, dir);
    this.pingT = game.time;
  }
}

export class BotManager {
  constructor(game) {
    this.game = game;
    this.bots = [];
    this.diff = DIFFICULTY.normal;
  }

  // `allies` of the bots fight on the player's side (team battle).
  spawnAll(count, difficulty, allies = 0) {
    this.diff = DIFFICULTY[difficulty] || DIFFICULTY.normal;
    for (const b of this.bots) { this.game.scene.remove(b.group); disposeModel(b.group); }
    this.bots = [];
    const loadouts = ['ak', 'm4', 'ak', 'awp', 'deagle', 'nova', 'ak', 'm4', 'nova', 'ak'];
    const names = [...BOT_NAMES].sort(() => Math.random() - 0.5);
    for (let i = 0; i < count; i++) {
      const ally = i < allies;
      const bot = new Bot(names[i % names.length], loadouts[(ally ? i : i - allies) % loadouts.length], this, ally ? 'ct' : 't');
      this.game.scene.add(bot.group);
      this.respawn(bot, true, allies > 0);
      this.bots.push(bot);
    }
  }

  // At the start of a team battle each side lines up at its own end of the map; otherwise a bot
  // comes back far from its foes and out of their sight.
  respawn(bot, initial = false, lineUp = false) {
    const game = this.game, foes = game.foesOf(bot.team).filter(f => f.alive || f.isMe);
    const others = this.bots.filter(o => o !== bot && o.alive).concat(game.me);
    const free = (s) => !others.some(o => o.pos.distanceTo(s) < 80);
    const gap = (s) => Math.min(...foes.map(f => f.pos.distanceTo(s)));
    const side = (s) => (bot.team === 'ct' ? -s.z : s.z) - Math.abs(s.x) * 0.1;
    const spawns = [...game.world.spawns].sort(lineUp ? (a, b) => side(b) - side(a) : (a, b) => gap(b) - gap(a));
    const pick = spawns.slice(0, 8).find(s => free(s) && (lineUp || !foes.some(f => game.world.losClear(s, f.pos, 60)))) ?? spawns.find(free) ?? spawns[0];
    bot.pos.copy(pick);
    bot.vel.set(0, 0, 0);
    bot.hp = 100;
    bot.alive = true;
    bot.state = 'patrol';
    bot.path = null;
    bot.target = bot.lastFoe = null;
    bot.stuckT = bot.detourT = 0;
    bot.deadT = 0;
    bot.yaw = bot.targetYaw = Math.random() * Math.PI * 2;
    bot.group.visible = true;
    bot.group.rotation.set(0, bot.yaw, 0);
    bot.group.position.copy(bot.pos);
    if (!initial) bot.hitFlash = 0;
    bot.model.flash(0, 0, 0);
  }

  update(dt) {
    for (const b of this.bots) b.update(dt);
  }

  // What the player can shoot; teammates only when asked for.
  alivePartMeshes(allies = false) {
    const out = [];
    for (const b of this.bots) {
      if (!b.alive || (b.team === 'ct' && !allies)) continue;
      for (const [mesh] of b.hitParts) out.push(mesh);
    }
    return out;
  }

  // Returns true if it killed the bot.
  applyDamage(bot, dmg, attacker = this.game.me) {
    if (!bot.alive) return false;
    bot.hp -= dmg;
    bot.hitFlash = 0.18;
    // getting shot reveals the shooter
    bot.lastSeenPos.copy(attacker.pos);
    bot.lastSeenT = this.game.time;
    if (bot.state === 'patrol') { bot.state = 'hunt'; bot.path = null; bot.lastFoe = attacker; }
    if (bot.hp <= 0) {
      bot.alive = false;
      bot.deaths++;
      bot.deadT = 0;
      bot.respawnT = 3.5;
      bot.fallDir = Math.random() < 0.5 ? -1 : 1;
      this.game.audio.play('death', bot.pos);
      return true;
    }
    return false;
  }
}
