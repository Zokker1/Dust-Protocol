// Weapon definitions (CS-flavored numbers: damage, RPM, move speed, range falloff,
// deterministic spray patterns), placement of the first-person viewmodels (shapes are in
// gunModels.js), and the Arsenal state machine (draw / fire / reload / zoom / inspect).
import * as THREE from 'three';
import { clamp, lerp, mulberry32 } from './utils.js';
import { spareAmmo } from './zombieRules.js';
import { WEAPON_STATS } from './weaponStats.js';
import { buildViewGun, gunMaterials } from './gunModels.js';

// Deterministic spray pattern: climbs vertically for `climbShots`, then snakes
// left/right — same shape every spray, like CS. Values are radians (cumulative).
function genPattern(seed, shots, climb, sway, climbShots) {
  const rng = mulberry32(seed);
  const pts = [];
  let x = 0, y = 0, dir = rng() < 0.5 ? -1 : 1;
  for (let i = 0; i < shots; i++) {
    if (i < climbShots) {
      const ramp = i < 2 ? 0.35 : Math.min(1, (i - 1) / 4);
      y += (climb / climbShots) * (0.55 + ramp);
      x += (rng() - 0.5) * sway * 0.2;
    } else {
      y += (rng() - 0.45) * climb * 0.02;
      if ((i - climbShots) % 7 === 0) dir *= -1;
      x += dir * (sway / 6) + (rng() - 0.5) * sway * 0.12;
      x = clamp(x, -sway, sway);
    }
    pts.push([x, y]);
  }
  return pts;
}

// vm = first-person view: where the gun is held, its muzzle, and for guns with plain sights
// aim = [height of the sight line, distance] and the zoom when aiming down them.
const AIM_TIME = 0.14;

export const WEAPONS = {
  knife: {
    id: 'knife', ...WEAPON_STATS.knife, name: 'Knife', slot: 3,
    speed: 250, price: 0,
    vm: {
      pos: [7.6, -6.8, -13], rot: [0, -0.45, 0.12],
      muzzle: [0, 0.7, -11],
    },
  },
  usp: {
    id: 'usp', ...WEAPON_STATS.usp, name: 'USP-S', slot: 2, mag: 12, reserve: 24,
    reloadT: 2.2, speed: 240, price: 200, kick: 0.013,
    inacc: 0.0026, moveInaccMul: 6, sprayInacc: 0.006, suppressed: true,
    pattern: genPattern(11, 12, 0.05, 0.02, 6),
    vm: {
      pos: [6.6, -6.2, -12], rot: [0, 0, 0],
      muzzle: [0, 1, -11.8], aim: [2.3, -10.5], zoom: 0.84,
    },
  },
  deagle: {
    id: 'deagle', ...WEAPON_STATS.deagle, name: 'Desert Eagle', slot: 2, mag: 7, reserve: 35,
    reloadT: 2.2, speed: 230, price: 700, kick: 0.03,
    inacc: 0.004, moveInaccMul: 9, sprayInacc: 0.022,
    pattern: genPattern(21, 7, 0.07, 0.025, 5),
    vm: {
      pos: [6.6, -6.2, -12], rot: [0, 0, 0],
      muzzle: [0, 1.25, -6.6], aim: [2.9, -11], zoom: 0.82,
    },
  },
  ak: {
    id: 'ak', ...WEAPON_STATS.ak, name: 'AK-47', slot: 1, mag: 30, reserve: 90, auto: true,
    reloadT: 2.43, speed: 215, price: 2700, kick: 0.009,
    inacc: 0.0019, moveInaccMul: 7, sprayInacc: 0.0035,
    pattern: genPattern(47, 30, 0.115, 0.042, 9),
    vm: {
      pos: [7.2, -6.7, -14], rot: [0, 0, 0],
      muzzle: [0, 0.5, -22], aim: [2.62, -10.5], zoom: 0.72,
    },
  },
  m4: {
    id: 'm4', ...WEAPON_STATS.m4, name: 'M4A4', slot: 1, mag: 30, reserve: 90, auto: true,
    reloadT: 3.1, speed: 225, price: 3100, kick: 0.0075,
    inacc: 0.0016, moveInaccMul: 6.5, sprayInacc: 0.003,
    pattern: genPattern(83, 30, 0.095, 0.034, 9),
    vm: {
      pos: [7.2, -6.7, -14], rot: [0, 0, 0],
      muzzle: [0, 0.4, -21.8], aim: [3.1, -9.5], zoom: 0.7,
    },
  },
  nova: {
    id: 'nova', ...WEAPON_STATS.nova, name: 'Nova', slot: 1, pelletSpread: 0.038,
    mag: 8, reserve: 32, reloadT: 3.4, speed: 220, price: 1200,
    kick: 0.048, inacc: 0.009, moveInaccMul: 8, sprayInacc: 0, pumpT: 0.38,
    pattern: genPattern(31, 1, 0, 0, 1),
    vm: {
      pos: [7.4, -6.8, -13], rot: [0, 0, 0],
      muzzle: [0, 0.5, -22.5], aim: [1.72, -10.5], zoom: 0.84,
    },
  },
  awp: {
    id: 'awp', ...WEAPON_STATS.awp, name: 'AWP', slot: 1, mag: 10, reserve: 30,
    reloadT: 3.7, speed: 200, scopedSpeed: 100, price: 4750,
    kick: 0.07, inacc: 0.0006, noscopeInacc: 0.09, moveInaccMul: 30, sprayInacc: 0,
    zoom: true, boltT: 1.2,
    pattern: genPattern(5, 10, 0, 0, 1),
    vm: {
      pos: [7.4, -6.9, -15], rot: [0, 0, 0],
      muzzle: [0, 0.7, -27.8],
    },
  },
  mp9: {
    id: 'mp9', ...WEAPON_STATS.mp9, name: 'MP9', slot: 1, mag: 30, reserve: 120, auto: true,
    reloadT: 2.1, speed: 245, price: 1250, kick: 0.006,
    inacc: 0.0024, moveInaccMul: 4.5, sprayInacc: 0.004,
    pattern: genPattern(61, 30, 0.07, 0.05, 7),
    vm: {
      pos: [6.8, -6.4, -12.5], rot: [0, 0, 0],
      muzzle: [0, 0.6, -10.5], aim: [2.72, -10], zoom: 0.8,
    },
  },
  m249: {
    id: 'm249', ...WEAPON_STATS.m249, name: 'M249', slot: 1, mag: 100, reserve: 200, auto: true,
    reloadT: 5.0, speed: 195, price: 5200, kick: 0.0085,
    inacc: 0.0022, moveInaccMul: 9, sprayInacc: 0.0035,
    pattern: genPattern(97, 45, 0.12, 0.045, 10),
    vm: {
      pos: [7.4, -6.9, -15], rot: [0, 0, 0],
      muzzle: [0, 0.5, -25], aim: [3.25, -11], zoom: 0.74,
    },
  },
  p90: {
    id: 'p90', ...WEAPON_STATS.p90, name: 'P90', slot: 1, mag: 50, reserve: 100, auto: true,
    reloadT: 2.8, speed: 235, price: 2350, kick: 0.0055,
    inacc: 0.0022, moveInaccMul: 4.5, sprayInacc: 0.0035,
    pattern: genPattern(71, 50, 0.075, 0.045, 9),
    vm: {
      pos: [6.9, -6.5, -12.5], rot: [0, 0, 0],
      muzzle: [0, 0.2, -10.2], aim: [3.85, -10], zoom: 0.78,
    },
  },
  sawed: {
    id: 'sawed', ...WEAPON_STATS.sawed, name: 'Sawed-Off', slot: 1, pelletSpread: 0.085,
    mag: 2, reserve: 24, pack: 8, reloadT: 1.9, speed: 240, price: 1050,
    kick: 0.075, inacc: 0.012, moveInaccMul: 4, sprayInacc: 0,
    pattern: genPattern(33, 1, 0, 0, 1),
    vm: {
      pos: [7.2, -6.6, -13], rot: [0, 0, 0],
      muzzle: [0, 0.6, -14.2], aim: [1.9, -10.5], zoom: 0.88,
    },
  },
  // ---- zombies only ----
  thumper: { // lobs shells that go off on whatever they touch
    id: 'thumper', ...WEAPON_STATS.thumper, name: 'Thumper', slot: 1, mag: 6, reserve: 12,
    reloadT: 3.2, speed: 215, kick: 0.045, inacc: 0.004, moveInaccMul: 3, sprayInacc: 0,
    pattern: genPattern(35, 1, 0, 0, 1),
    vm: {
      pos: [7.4, -6.9, -14], rot: [0, 0, 0],
      muzzle: [0, 0.5, -16.2], aim: [3.3, -10.5], zoom: 0.84,
    },
  },
  zapper: { // its lightning jumps from one zombie to the next
    id: 'zapper', ...WEAPON_STATS.zapper, name: 'Zapper', slot: 1, mag: 20, reserve: 40, auto: true, bolt: true, suppressed: true,
    reloadT: 2.6, speed: 230, kick: 0.012, inacc: 0.002, moveInaccMul: 4, sprayInacc: 0.004,
    pattern: genPattern(37, 20, 0.05, 0.03, 8),
    vm: {
      pos: [7, -6.6, -13], rot: [0, 0, 0],
      muzzle: [0, 0.5, -13.6], aim: [3.7, -10.5], zoom: 0.8,
    },
  },
  bass: { // DJ Rigor's own: throws back everything in front of it
    id: 'bass', ...WEAPON_STATS.bass, name: 'Bass Cannon', slot: 4, mag: 4, reserve: 8,
    reloadT: 3, speed: 210, kick: 0.07, inacc: 0, moveInaccMul: 1, sprayInacc: 0, suppressed: true,
    pattern: genPattern(39, 1, 0, 0, 1),
    vm: {
      pos: [7.6, -7.2, -14], rot: [0, 0, 0],
      muzzle: [0, 0.4, -8.8], aim: [3.6, -11], zoom: 0.9,
    },
  },
};

function buildViewmodel(def, tex) {
  const vm = def.vm, m = buildViewGun(def.id, tex);
  m.group.position.fromArray(vm.pos);
  m.group.rotation.fromArray(vm.rot);
  m.muzzle = new THREE.Object3D();
  m.muzzle.position.fromArray(vm.muzzle);
  m.shellPort = new THREE.Object3D();
  m.shellPort.position.set(1.4, 0.6, -1);
  m.group.add(m.muzzle, m.shellPort);
  m.basePos = vm.pos.slice();
  m.baseRot = vm.rot.slice();
  return m;
}

// The viewmodel is drawn in a pass of its own, on top of the world, so that the gun never
// disappears into a wall the player is standing against (see Game.render).
export const VIEW_LAYER = 1;

export class Arsenal {
  constructor(game) {
    this.game = game;
    this.root = new THREE.Group(); // attached to camera
    game.camera.add(this.root);
    this.models = {};
    for (const id in WEAPONS) {
      const m = buildViewmodel(WEAPONS[id], game.world.textures);
      m.group.visible = false;
      m.group.traverse(o => {
        o.frustumCulled = false;
        o.receiveShadow = true;
        o.layers.set(VIEW_LAYER);
      });
      this.root.add(m.group);
      this.models[id] = m;
    }
    this.owned = {};
    this.currentId = null;
    this.lastId = null;
    this.state = 'idle'; // idle | draw | reload | bolt
    this.stateT = 0;
    this.cooldown = 0;
    this.recoilIndex = 0;
    this.sinceShot = 99;
    this.zoom = 0;     // scope step (AWP)
    this.aim = 0;      // 0 = from the hip, 1 = down the sights
    this.lowered = 0;  // 1 = gun out of the way while climbing
    this.kickZ = 0; this.kickV = 0; this.kickRot = 0; this.kickRotV = 0;
    this.swayX = 0; this.swayY = 0;
    this.inspectT = -1;
    this.reloadSounds = [];
    this.giveDefaultLoadout();
  }

  // Colours of the player's own guns. Anything with a colour gets the main one, the greys the other,
  // each as light or dark as it was. (Glowing parts, hands and glass stay as they are.)
  paint({ main, second }) {
    const { metal, poly, wood } = gunMaterials(), c = new THREE.Color(), to = new THREE.Color(), was = {}, now = {};
    for (const m of Object.values(this.models)) m.group.traverse(o => {
      if (!o.isMesh || ![metal, poly, wood].includes(o.material)) return;
      const attr = o.geometry.attributes.color, plain = o.geometry.userData.plain ??= attr.array.slice();
      attr.array.set(plain);
      if (main) for (let i = 0; i < attr.count; i++) {
        c.setRGB(attr.getX(i), attr.getY(i), attr.getZ(i)).getHSL(was);
        to.setHex(was.s > 0.34 ? main : second).getHSL(now);
        c.setHSL(now.h, now.s, clamp(now.l * (was.s > 0.34 ? 0.55 + was.l * 0.9 : 0.35 + was.l * 1.5), 0.02, 0.97));
        attr.setXYZ(i, c.r, c.g, c.b);
      }
      attr.needsUpdate = true;
    });
  }

  giveDefaultLoadout() {
    this.owned = {};
    this.give('knife', true);
    this.give('usp', true);
    this.equip('usp', true);
  }

  // Most spare ammo a gun can have with it: more in zombie co-op, where it is not free.
  spare(id) { return this.game.matchMode === 'zombies' ? spareAmmo(id, WEAPONS[id].reserve) : WEAPONS[id].reserve; }

  give(id, silent = false) {
    const def = WEAPONS[id];
    this.owned[id] = def.melee ? {} : { mag: def.mag, reserve: this.spare(id) };
    // bought weapon replaces same-slot weapon
    for (const oid in this.owned) {
      if (oid !== id && WEAPONS[oid].slot === def.slot) delete this.owned[oid];
    }
    if (!silent) this.equip(id);
  }

  refillAll() {
    for (const id in this.owned) {
      const def = WEAPONS[id];
      if (!def.melee) { this.owned[id].mag = def.mag; this.owned[id].reserve = this.spare(id); }
    }
  }

  // n magazines of spare ammo for one gun, or for all of them.
  addMags(n, only = null) {
    for (const id in this.owned) {
      if (WEAPONS[id].melee || (only && id !== only)) continue;
      this.owned[id].reserve = Math.min(this.spare(id), this.owned[id].reserve + (WEAPONS[id].pack ?? WEAPONS[id].mag) * n);
    }
  }

  refillWeapon(id) {
    const def = WEAPONS[id], a = this.owned[id];
    if (!def || def.melee || !a) return false;
    a.reserve = this.spare(id);
    a.mag = def.mag;
    return true;
  }

  get def() { return WEAPONS[this.currentId]; }
  get ammo() { return this.owned[this.currentId]; }
  get model() { return this.models[this.currentId]; }

  slotWeapon(slot) {
    for (const id in this.owned) if (WEAPONS[id].slot === slot) return id;
    return null;
  }

  equip(id, instant = false) {
    if (!this.owned[id] || id === this.currentId) return;
    if (this.currentId) {
      this.lastId = this.currentId;
      this.models[this.currentId].group.visible = false;
    }
    this.currentId = id;
    this.aim = 0;
    this.setZoom(0);
    this.model.group.visible = true;
    this.state = instant ? 'idle' : 'draw';
    this.stateT = 0;
    this.cooldown = 0;
    this.recoilIndex = 0;
    this.inspectT = -1;
    if (!instant) this.game.audio.play('draw');
    this.game.hud.refreshAmmo();
  }

  switchSlot(slot) {
    const id = this.slotWeapon(slot);
    if (id) this.equip(id);
  }

  quickSwitch() {
    if (this.lastId && this.owned[this.lastId]) this.equip(this.lastId);
  }

  cycle(dir) {
    const cur = this.def.slot;
    for (let i = 1; i <= 4; i++) {
      const slot = (cur - 1 + dir * i + 16) % 4 + 1;
      const id = this.slotWeapon(slot);
      if (id) { this.equip(id); return; }
    }
  }

  setZoom(z) {
    this.zoom = z;
    const def = this.def;
    const scale = z === 1 ? 0.45 : z === 2 ? 0.14 : 1;
    this.game.setZoom(scale, z > 0 && def?.zoom);
    if (this.model) this.model.group.visible = !(z > 0 && def?.zoom);
  }

  altFire() {
    const def = this.def;
    if (def.zoom) {
      if (this.state === 'reload' || this.state === 'draw') return;
      this.setZoom((this.zoom + 1) % 3);
      this.game.audio.play('click');
    } else if (def.melee) {
      this.tryMelee(true);
    }
  }

  reload() {
    const def = this.def, ammo = this.ammo;
    if (def.melee || this.state !== 'idle' && this.state !== 'bolt') return;
    if (ammo.mag >= def.mag || ammo.reserve <= 0) return;
    this.setZoom(0);
    this.state = 'reload';
    this.stateT = 0;
    this.game.audio.play('magout');
    this.reloadSounds = [[def.reloadT * 0.45, 'magin'], [def.reloadT * 0.78, 'bolt']];
  }

  inaccuracy(player) {
    const def = this.def;
    if (def.melee) return 0;
    let ina = def.inacc;
    if (def.zoom && this.zoom === 0) ina = def.noscopeInacc;
    if (!player.onGround) ina = ina * 5 + 0.02;
    else if (player.sliding) ina *= 2.5;
    else {
      const sr = player.speedXZ / def.speed;
      if (sr > 0.34) ina *= 1 + (sr - 0.34) * def.moveInaccMul;
      if (player.ducked) ina *= 0.8;
    }
    ina += Math.floor(this.recoilIndex) * (def.sprayInacc ?? 0) * 0.12;
    return ina * (1 - 0.45 * this.aim);
  }

  tryMelee(heavy) {
    if (this.cooldown > 0 || this.state !== 'idle' || this.game.player.mantle) return;
    const def = this.def;
    this.cooldown = heavy ? 1.0 : 60 / def.rpm * 1.6;
    this.game.audio.play('knife_swing');
    this.kickV -= 26; this.kickRotV += heavy ? 9 : 5;
    this.game.meleeAttack(heavy);
  }

  tryFire() {
    const def = this.def, player = this.game.player;
    if (player.mantle) return; // hands full
    if (this.state === 'draw' && this.stateT > def.drawT * 0.7) this.state = 'idle';
    if (def.melee) { this.tryMelee(false); return; }
    if (this.cooldown > 0 || this.state === 'reload' || this.state === 'draw' || this.state === 'bolt') return;
    const ammo = this.ammo;
    if (ammo.mag <= 0) {
      if (ammo.reserve > 0) this.reload();
      else if (this.sinceShot > 0.3) { this.game.audio.play('click'); this.sinceShot = 0; }
      return;
    }

    ammo.mag--;
    this.cooldown = 60 / def.rpm;
    this.sinceShot = 0;
    this.inspectT = -1;

    // bullet direction: camera aim (without punch) + spray pattern + random spread
    const idx = Math.min(Math.floor(this.recoilIndex), def.pattern.length - 1);
    const [px, py] = def.pattern[idx];
    const prev = idx > 0 ? def.pattern[idx - 1] : [0, 0];
    const ina = this.inaccuracy(player);
    const yaw = player.yaw - px + (Math.random() * 2 - 1) * ina;
    const pitch = clamp(player.pitch + py + (Math.random() * 2 - 1) * ina, -1.55, 1.55);
    const cp = Math.cos(pitch);
    const dir = new THREE.Vector3(-Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp);

    const muzzlePos = new THREE.Vector3();
    this.model.muzzle.getWorldPosition(muzzlePos);
    const origin = player.eyePos();
    // Up against a wall the barrel sticks into it: keep the flash and tracer on this side.
    const reach = muzzlePos.clone().sub(origin), len = reach.length();
    reach.divideScalar(len);
    const wall = this.game.world.raycast(origin.x, origin.y, origin.z, reach.x, reach.y, reach.z, len + 2);
    if (wall) muzzlePos.copy(origin).addScaledVector(reach, Math.max(1, wall.t - 2));
    if (this.game.online) this.game.net.sendFire(def, origin, dir, muzzlePos);

    const pellets = def.blast || def.cone ? 0 : def.pellets || 1; // those two do not shoot bullets
    if (def.blast) this.game.grenades.launch(muzzlePos, dir);
    if (def.cone) this.game.hazards.blare(muzzlePos, dir, def.cone.reach);
    const spread = def.pelletSpread ?? 0;
    for (let i = 0; i < pellets; i++) {
      const pelletDir = dir.clone();
      if (spread > 0) {
        pelletDir.x += (Math.random() * 2 - 1) * spread;
        pelletDir.y += (Math.random() * 2 - 1) * spread;
        pelletDir.z += (Math.random() * 2 - 1) * spread;
        pelletDir.normalize();
      }
      this.game.fireBullet(def, origin, pelletDir, muzzlePos, i === 0);
    }

    // recoil
    this.recoilIndex = Math.min(this.recoilIndex + 1, def.pattern.length - 1);
    const steady = 1 - 0.3 * this.aim;
    player.addPunch((def.kick + (py - prev[1]) * 0.45) * steady, -(px - prev[0]) * 0.45 * steady);
    this.kickV -= def.zoom ? 60 : 34;
    this.kickRotV += def.zoom ? 14 : 7;
    if (!def.suppressed) this.game.effects.muzzleFlash(muzzlePos, def.zoom ? 1.5 : def.pellets ? 1.35 : 1, VIEW_LAYER);
    const sp = new THREE.Vector3();
    this.model.shellPort.getWorldPosition(sp);
    if (!def.zombies && def.id !== 'sawed') this.game.effects.shell(sp, player.rightDir());
    this.game.audio.play('shot_' + def.id);
    this.game.hud.refreshAmmo();

    if (def.zoom) { // bolt cycle, drop scope
      const wasZoom = this.zoom;
      this.setZoom(0);
      this.state = 'bolt';
      this.stateT = 0;
      this.rezoom = wasZoom > 0 ? 1 : 0;
      this.game.audio.play('bolt');
    } else if (def.pumpT) {
      this.state = 'bolt';
      this.stateT = 0;
      this.rezoom = 0;
      this.game.audio.play('pump');
    }
    if (ammo.mag === 0 && ammo.reserve > 0 && !def.zoom) {
      setTimeout(() => { if (this.ammo === ammo && ammo.mag === 0) this.reload(); }, 250);
    }
  }

  update(dt, input) {
    const def = this.def, player = this.game.player;
    if (!def) return;
    this.cooldown -= dt;
    this.sinceShot += dt;
    this.stateT += this.state === 'reload' ? dt / this.game.reloadMul : dt;

    // recoil index recovery
    if (this.sinceShot > (def.auto ? 0.13 : 0.2)) {
      this.recoilIndex = Math.max(0, this.recoilIndex - dt * 16);
    }

    if (this.state === 'draw' && this.stateT >= def.drawT) this.state = 'idle';
    if (this.state === 'bolt') {
      const boltDur = def.boltT ?? def.pumpT ?? 0.5;
      if (this.stateT >= boltDur) {
        this.state = 'idle';
        if (this.rezoom) this.setZoom(1);
      }
    }
    if (this.state === 'reload') {
      while (this.reloadSounds.length && this.stateT >= this.reloadSounds[0][0]) {
        this.game.audio.play(this.reloadSounds.shift()[1]);
      }
      if (this.stateT >= def.reloadT) {
        const a = this.ammo;
        const need = def.mag - a.mag;
        const take = Math.min(need, a.reserve);
        a.mag += take; a.reserve -= take;
        this.state = 'idle';
        this.game.hud.refreshAmmo();
      }
    }

    // firing input
    if (input.fireHeld && (def.auto || input.fireClicked) || (!def.auto && input.fireClicked)) {
      this.tryFire();
      input.fireClicked = false;
    }
    if (input.altClicked) { this.altFire(); input.altClicked = false; }

    // aiming down the sights
    const want = def.vm.aim && input.altHeld && this.state !== 'reload' && this.state !== 'draw' && !player.mantle && !this.game.downed;
    const before = this.aim;
    this.aim = clamp(this.aim + (want ? dt : -dt) / AIM_TIME, 0, 1);
    if (def.vm.aim && this.aim !== before) this.game.setZoom(lerp(1, def.vm.zoom, this.aim), false);

    this.animate(dt, input);
  }

  animate(dt, input) {
    const player = this.game.player;
    const m = this.model;
    if (!m) return;

    // kick springs
    this.kickV += (-this.kickZ * 320 - this.kickV * 16) * dt;
    this.kickZ = Math.max(-4, this.kickZ + this.kickV * dt);
    this.kickRotV += (-this.kickRot * 320 - this.kickRotV * 16) * dt;
    this.kickRot += this.kickRotV * dt;

    // mouse sway (lag)
    this.swayX = lerp(this.swayX, clamp(-input.lookDX * 0.012, -1, 1), Math.min(1, dt * 12));
    this.swayY = lerp(this.swayY, clamp(input.lookDY * 0.012, -1, 1), Math.min(1, dt * 12));

    // movement bob
    const a = this.aim * this.aim * (3 - 2 * this.aim), hip = 1 - a;
    this.lowered = lerp(this.lowered, player.mantle ? 1 : 0, Math.min(1, dt * 14));
    const slide = player.sliding ? Math.min(1, (0.8 - player.slideT) * 8, player.slideT * 6) * hip : 0;
    const bobAmp = Math.min(1, player.speedXZ / 220) * (player.onGround && !player.sliding ? 1 : 0.15) * (1 - 0.85 * a);
    const c = player.bobCycle;
    const bobX = Math.sin(c) * 0.5 * bobAmp;
    const bobY = -Math.abs(Math.cos(c)) * 0.55 * bobAmp;

    const g = m.group;
    const [sight, near] = this.def.vm.aim ?? [0, 0];
    g.position.set(
      m.basePos[0] * hip + bobX + this.swayX * (1 - 0.8 * a) - slide * 1.6,
      lerp(m.basePos[1], -sight, a) + bobY + this.swayY * (1 - 0.8 * a) - ((player.ducked ? 0.4 : 0) + player.landKick * 2.2) * hip - this.lowered * 8 - slide * 0.8,
      lerp(m.basePos[2], near, a) - this.kickZ * (1 - 0.45 * a)
    );
    g.rotation.set(m.baseRot[0] - this.kickRot * 0.012 * (1 - 0.7 * a) - this.lowered * 0.9, m.baseRot[1], m.baseRot[2] + slide * 0.5);

    const def = this.def;
    let drop = 0;                                    // magazine out, 0..1
    let pull = Math.max(0, 1 - this.sinceShot / 0.07); // slide or bolt back, 0..1
    if (def.boltT || def.pumpT) pull = 0;            // worked by hand
    if (this.state === 'draw') {
      const k = 1 - Math.min(1, this.stateT / def.drawT);
      g.position.y -= k * 7;
      g.rotation.x -= k * 1.1;
    } else if (this.state === 'reload') {
      const k = Math.sin(Math.PI * Math.min(1, this.stateT / def.reloadT));
      g.rotation.x -= k * 0.55;
      g.rotation.z += k * 0.35;
      const ph = this.stateT / def.reloadT;
      drop = ph < 0.45 ? Math.min(1, ph / 0.18) : Math.max(0, 1 - (ph - 0.45) / 0.18);
      if (ph > 0.74) pull = Math.sin(Math.PI * Math.min(1, (ph - 0.74) / 0.16)); // rack it
    } else if (this.state === 'bolt') {
      const boltDur = def.boltT ?? def.pumpT ?? 0.5;
      const k = Math.sin(Math.PI * Math.min(1, this.stateT / boltDur));
      g.rotation.x -= k * 0.25;
      g.position.y -= k * 1.5;
      pull = k;
    } else if (this.inspectT >= 0) {
      this.inspectT += dt;
      const k = Math.min(1, this.inspectT / 1.4);
      g.rotation.y += Math.sin(k * Math.PI) * 1.4;
      g.rotation.z += Math.sin(k * Math.PI * 2) * 0.18;
      if (k >= 1) this.inspectT = -1;
    }

    m.action.position.z = pull * (def.pumpT ? 4 : def.boltT ? 3.4 : 1.8);
    m.mag.position.set(0, -drop * 7, drop * 1.2);
    // The support hand works the pump, or fetches the magazine.
    m.left.position.set(0, -drop * 6, m.leftOnAction ? m.action.position.z : drop * 6);
  }

  inspect() {
    if (this.state === 'idle' && this.inspectT < 0) this.inspectT = 0;
  }

  moveSpeed() {
    const def = this.def;
    if (!def) return 250;
    if (def.zoom && this.zoom > 0) return def.scopedSpeed;
    return def.speed * (1 - 0.35 * this.aim);
  }
}
