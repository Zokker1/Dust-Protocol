// Zombie Co-op on the server: rounds, the infected and how they fight, going down and getting up,
// money, stations and loot. The numbers are in src/zombieRules.js, the way around in zombie-nav.mjs.
import {
  ACID, BARRICADE_HP, BARRICADE_RADIUS, BOX_POOL, CASH, DEFAULT_DIFFICULTY, DIFFICULTIES, FORGE, PERKS, REGEN, SHOP, SHOP_RADIUS,
  SHOP_Y_TOLERANCE, WIND_TIME, ZOMBIES, crowdLimit, forgeDamage, pickZombie, roundKind, roundSize, ROUND_KINDS, spawnGap,
  titansIn, zombieDamage, zombieHealth, zombiePace,
} from './src/zombieRules.js';
import { DROPS, DROP_CHANCE, pickDrop } from './src/powerups.js';
import { GRENADE_LOADOUT } from './src/weaponStats.js';
import { CLIMB, HIGH_CLIMB } from './zombie-nav.mjs';

const FIRST_BREAK = 6, BREAK = 9;                  // seconds before round 1, and between rounds
const RISE = 0.9;                                  // clawing out of the ground
const BLEEDOUT = 32, REVIVE_TIME = 3.4, REVIVE_RADIUS = 95, REVIVE_HP = 55;
const LOOT_MAX = 14, LOOT_TTL = 25, LOOT_RADIUS = 95;
const BARRICADE_ATTACK = 9, REPAIR_RATE = 55;      // hp per second (and per zombie)
const REACH_UP = 130;                              // how far up or down a blow reaches
const FLINCH = 0.22;                               // seconds a hit slows a zombie down
const FEW = 3, HURRY_AFTER = 5;                    // the last ones left come running
const LOST_AFTER = 7;                              // stuck for this long: dig out somewhere else
const BOMB_RADIUS = 165;
const SLAM_RADIUS = 250, CHARGE_SPEED = 480, CHARGE_TIME = 1.5, CHARGE_WINDUP = 0.8, DAZED = 1.7;
const ACID_SPEED = 620;
const RANGED = new Set(['spitter', 'summoner']);

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

// io: { squad() -> joined players, broadcast(msg, except), send(player, msg), over(reason) }
export class ZombieGame {
  constructor(io) {
    this.io = io;
    this.zombies = new Map();
    this.setDifficulty(DEFAULT_DIFFICULTY);
    this.barricades = [];
    this.reset();
  }

  setDifficulty(id) {
    this.difficulty = Object.hasOwn(DIFFICULTIES, id) ? id : DEFAULT_DIFFICULTY;
    this.level = DIFFICULTIES[this.difficulty];
  }

  setMap(map, nav) {
    this.map = map;
    this.nav = nav;
    this.barricades = map.barricades.map(b => ({ ...b, y0: 0, hp: BARRICADE_HP, repairT: 0 }));
  }

  reset() {
    this.zombies.clear();
    this.acid = [];    // globs in the air: { x, y, z, t, dmg, hex }
    this.pools = [];   // puddles: { x, y, z, ttl, acc, dps }
    this.loot = [];    // { id, kind, x, y, z, ttl }
    this.boosts = { insta: 0, double: 0 }; // for the whole squad: seconds left
    this.nextId = this.nextLoot = 1;
    for (const b of this.barricades) { b.hp = BARRICADE_HP; b.repairT = 0; }
    this.round = 0;
    this.phase = 'idle'; // idle | intermission | spawning | fighting | ended
    this.breakLeft = 0;
    this.toSpawn = this.titans = this.total = 0;
    this.spawnT = 0;
    this.quiet = 0;      // how long only a few have been left
    this.lastSpawn = -1;
  }

  // ---------------- what the players are told ----------------
  state() {
    let alive = 0;
    for (const z of this.zombies.values()) if (z.alive) alive++;
    return {
      round: this.round, phase: this.phase, kind: this.round ? roundKind(this.round) : 'normal', difficulty: this.difficulty,
      remaining: alive + this.toSpawn + this.titans, alive, toSpawn: this.toSpawn, total: this.total, nextRoundIn: Math.max(0, this.breakLeft),
    };
  }
  publicZombie(z) {
    return { id: z.id, type: z.type, name: z.name, x: z.x, y: z.y, z: z.z, yaw: z.yaw, hp: z.hp, maxHp: z.maxHp, alive: z.alive };
  }
  publicZombies() { return [...this.zombies.values()].map(z => this.publicZombie(z)); }
  publicBarricades() { return this.barricades.map(b => ({ id: b.id, hp: Math.round(b.hp), max: BARRICADE_HP })); }
  publicLoot() { return this.loot.map(({ id, kind, x, y, z }) => ({ id, kind, x, y, z })); }

  // ---------------- match and rounds ----------------
  // Gear and money at the start; also for someone who joins later.
  equip(p) {
    p.points = this.level.cash;
    p.owned = new Set(['knife', ...this.level.guns]);
    p.nades = { ...GRENADE_LOADOUT };
    p.perks = new Set();
    p.forged = {};     // weapon -> level
    p.hp = 100;
    p.armor = this.level.armor;
    p.alive = true;
    this.standUp(p);
    p.hurtT = p.repaired = p.safeT = 0;
    p.vx = p.vz = 0;
  }
  standUp(p) { p.down = false; p.downedT = p.windT = 0; p.reviverId = null; p.reviveProg = 0; }
  maxHp(p) { return p.perks?.has('vigor') ? PERKS.vigor.maxHp : 100; }

  place(p) {
    const taken = this.io.squad().filter(o => o !== p && o.alive), spots = this.map.squad;
    const [x, z] = spots.find(([x, z]) => !taken.some(o => Math.hypot(o.x - x, o.z - z) < 40)) ?? spots[0];
    p.x = x; p.y = 1; p.z = z; p.yaw = 0; p.pitch = 0;
  }

  start() {
    this.reset();
    const squad = this.io.squad();
    for (const p of squad) {
      p.kills = p.deaths = 0;
      p.alive = false; // so that place() spreads them out
    }
    for (const p of squad) { this.place(p); this.equip(p); }
    if (squad.length === 1) squad[0].perks.add('wind'); // nobody there to help you up
    this.phase = 'intermission';
    this.breakLeft = FIRST_BREAK;
  }

  startRound() {
    this.round++;
    const squad = this.io.squad();
    this.phase = 'spawning';
    this.zombies.clear();
    this.total = this.toSpawn = Math.round(roundSize(this.round, squad.length) * this.level.count);
    this.titans = titansIn(this.round);
    this.total += this.titans;
    this.titanT = 3.5;
    this.spawnT = 0;
    this.quiet = 0;
    for (const b of this.barricades) b.hp = Math.min(BARRICADE_HP, b.hp + BARRICADE_HP * 0.35);
    for (const p of squad) {
      p.repaired = 0;
      p.nades.frag = Math.min(GRENADE_LOADOUT.frag, p.nades.frag + 1);
      if (this.round % 2) p.nades.molotov = Math.min(GRENADE_LOADOUT.molotov, p.nades.molotov + 1);
      if (p.alive && !p.down) continue;
      // Whoever fell comes back with the next round.
      if (!p.alive) this.place(p);
      this.standUp(p);
      p.alive = true;
      p.hp = 100;
      p.armor = 0;
      p.safeT = 2;
      this.io.send(p, { t: 'respawn', x: p.x, y: p.y, z: p.z, hp: p.hp, armor: p.armor, zombie: true });
      this.io.broadcast({ t: 'player_respawn', id: p.id, x: p.x, y: p.y, z: p.z }, p);
    }
    this.io.broadcast({ t: 'zombie_round_start', zombieState: this.state(), barricades: this.publicBarricades(), title: ROUND_KINDS[roundKind(this.round)].title });
    for (const p of squad) this.sendNades(p);
  }

  sendNades(p) { this.io.send(p, { t: 'nades', nades: p.nades }); }
  sendLoadout(p) {
    this.io.send(p, { t: 'loadout', guns: [...p.owned].filter(id => id !== 'knife'), perks: [...p.perks], forged: p.forged, nades: p.nades, hp: p.hp, armor: p.armor, points: p.points });
  }

  end(reason) {
    if (this.phase === 'ended') return;
    this.phase = 'ended';
    this.io.over(reason);
  }

  // Nobody left who could still fight or get back up.
  get wiped() { return this.io.squad().every(p => !p.alive || (p.down && !(p.windT > 0))); }

  // ---------------- arrivals ----------------
  spawnPoint() {
    const squad = this.io.squad().filter(p => p.alive);
    const list = this.map.zombieSpawns.map(([x, z], i) => ({ x, z, i, d: Math.min(...squad.map(p => Math.hypot(p.x - x, p.z - z)), 9999) }));
    let pool = list.filter(o => o.d > 460 && o.i !== this.lastSpawn);
    if (!pool.length) pool = list.sort((a, b) => b.d - a.d).slice(0, 4);
    // Mostly from close by, so that the wait is short, but from any side.
    let total = 0;
    for (const o of pool) total += o.w = Math.exp(-Math.abs(o.d - 750) / 420) + 0.06;
    let roll = Math.random() * total;
    const pick = pool.find(o => (roll -= o.w) < 0) ?? pool[0];
    this.lastSpawn = pick.i;
    return pick;
  }

  add(type, x, z, y = 0) {
    const def = ZOMBIES[type], kind = ROUND_KINDS[roundKind(this.round)], squad = this.io.squad().length || 1, id = this.nextId++;
    const maxHp = Math.max(1, Math.round(zombieHealth(type, this.round, squad) * this.level.hp * (kind.hp ?? 1)));
    const zom = {
      id, type, name: `${def.label} ${id}`, x, y, z, yaw: Math.random() * Math.PI * 2, hp: maxHp, maxHp, alive: true,
      pace: zombiePace(type, this.round) * this.level.speed * (kind.pace ?? 1) * (type === 'titan' ? 1 : 0.88 + Math.random() * 0.24),
      rise: RISE, cd: 0.4 + Math.random() * 0.5, swing: 0, slow: 0, dazed: 0,
      targetId: null, retargetT: 0,
      // Each one arcs towards its victim from a slightly different angle, so that the horde
      // encircles instead of single-filing into one spot.
      arc: (Math.random() * 2 - 1) * (type === 'brute' || type === 'titan' ? 0.25 : RANGED.has(type) ? 0.4 : 0.9),
      weave: Math.random() * Math.PI * 2, weaveDir: Math.random() < 0.5 ? -1 : 1,
      summonT: 4 + Math.random() * 3,
      act: null, actT: 0, actCd: 3, // titan
      markX: x, markZ: z, markT: 0,
    };
    this.zombies.set(id, zom);
    this.io.broadcast({ t: 'zombie_spawn', zombie: this.publicZombie(zom), rise: RISE, zombieState: this.state() });
    return zom;
  }

  arrivals(dt) {
    const limit = crowdLimit(this.round, this.io.squad().length), gap = spawnGap(this.round);
    this.spawnT += dt;
    while (this.toSpawn > 0 && this.spawnT >= gap && this.zombies.size < limit) {
      this.spawnT -= gap;
      this.toSpawn--;
      const { x, z } = this.spawnPoint();
      this.add(pickZombie(this.round, (type) => this.count(type)), x, z, this.nav.floorAt(x, z, 0));
    }
    this.spawnT = Math.min(this.spawnT, gap);
    if (this.titans > 0 && (this.titanT -= dt) <= 0) {
      this.titans--;
      this.titanT = 12;
      const { x, z } = this.spawnPoint();
      this.add('titan', x, z);
    }
    if (this.toSpawn <= 0 && this.titans <= 0) this.phase = 'fighting';
  }
  count(type) { let n = 0; for (const z of this.zombies.values()) if (z.alive && z.type === type) n++; return n; }

  // ---------------- every tick ----------------
  tick(dt) {
    if (this.phase === 'idle' || this.phase === 'ended') return;
    const squad = this.io.squad();
    if (!squad.length) return;
    for (const p of squad) this.track(p, dt);
    for (const k in this.boosts) this.boosts[k] = Math.max(0, this.boosts[k] - dt);
    this.tickDowned(dt);
    this.tickLoot(dt);
    this.tickAcid(dt);
    if (this.phase === 'ended') return;
    if (this.phase === 'intermission') {
      this.tickBarricades(dt);
      this.breakLeft -= dt;
      if (this.breakLeft <= 0) this.startRound();
      return;
    }
    if (this.wiped) { this.end('overrun'); return; }
    this.arrivals(dt);
    const list = [...this.zombies.values()];
    this.quiet = this.phase === 'fighting' && list.length <= FEW ? this.quiet + dt : 0;
    for (const z of list) if (z.alive) this.think(z, list, dt);
    if (this.phase === 'ended') return;
    this.tickBarricades(dt);
    if (this.phase === 'fighting' && this.zombies.size === 0) {
      this.phase = 'intermission';
      this.breakLeft = BREAK;
      this.io.broadcast({ t: 'zombie_round_clear', zombieState: this.state() });
    }
  }

  // Remember how a player moves (the spitters aim ahead), and let wounds close.
  track(p, dt) {
    if (p.px !== undefined) {
      const k = Math.min(1, dt * 6), vx = clamp((p.x - p.px) / dt, -400, 400), vz = clamp((p.z - p.pz) / dt, -400, 400);
      p.vx += (vx - p.vx) * k;
      p.vz += (vz - p.vz) * k;
    }
    p.px = p.x; p.pz = p.z;
    p.safeT = Math.max(0, p.safeT - dt);
    p.hurtT += dt;
    const max = this.maxHp(p);
    if (p.alive && !p.down && p.hurtT > REGEN.after && p.hp < max) p.hp = Math.min(max, p.hp + REGEN.rate * dt);
  }

  // ---------------- one zombie ----------------
  pickTarget(z) {
    const squad = this.io.squad().filter(p => p.alive && !p.down);
    if (squad.length < 2) return squad[0] ?? null;
    // The nearest, but spread out so that not everyone goes for the same player.
    const after = new Map();
    for (const o of this.zombies.values()) if (o.alive && o.targetId != null) after.set(o.targetId, (after.get(o.targetId) || 0) + 1);
    let best = null, bestScore = Infinity;
    for (const p of squad) {
      const score = Math.hypot(p.x - z.x, p.z - z.z) * (1 + 0.12 * (after.get(p.id) || 0)) * (0.85 + Math.random() * 0.3);
      if (score < bestScore) { bestScore = score; best = p; }
    }
    return best;
  }
  target(z, dt) {
    z.retargetT -= dt;
    let t = z.targetId != null ? this.io.squad().find(p => p.id === z.targetId) : null;
    if (!t || !t.alive || t.down || z.retargetT <= 0) {
      t = this.pickTarget(z);
      z.targetId = t ? t.id : null;
      z.retargetT = 0.7 + Math.random() * 0.8;
    }
    return t;
  }

  think(z, list, dt) {
    if (z.rise > 0) { z.rise -= dt; return; }
    if (z.dazed > 0) { z.dazed -= dt; this.settle(z, CLIMB, dt); return; }
    z.slow = Math.max(0, z.slow - dt);
    z.cd -= dt;
    const def = ZOMBIES[z.type], t = this.target(z, dt);
    if (!t) { z.swing = 0; z.act = null; return; }
    if (z.type === 'titan' && this.titan(z, t, dt)) return;
    if (z.type === 'summoner') this.summon(z, dt);

    const dx = t.x - z.x, dz = t.z - z.z, dist = Math.max(1, Math.hypot(dx, dz)), ranged = RANGED.has(z.type);
    const direct = this.nav.clearLine(z, t), goal = direct ? t : this.nav.nextPoint(z, t) ?? t;

    // A blow on its way: it lands on whoever is still there when the arms come down.
    if (z.swing > 0 && (z.swing -= dt) <= 0) {
      z.cd = def.cd;
      if (z.type === 'bomber') { this.kill(z, null); return; }
      if (ranged) this.spit(z, t, def);
      else if (dist < def.range * 1.3 && this.canHit(z, t)) this.hurt(t, zombieDamage(z.type, this.round) * this.level.damage, z, 'claws');
    }
    const near = dist < def.range && this.canHit(z, t);
    if (z.swing <= 0 && z.cd <= 0 && near) {
      z.swing = def.windup;
      this.io.broadcast({ t: 'zombie_attack', id: z.id, targetId: t.id, kind: ranged ? 'acid' : 'claws', windup: def.windup });
    }

    this.walk(z, t, goal, direct, dist, def, ranged, list, dt);
  }

  canHit(z, t) {
    return Math.abs(t.y - z.y) < REACH_UP && this.nav.seen(z.x, z.y + 45, z.z, t.x, t.y + 40, t.z);
  }

  walk(z, t, goal, direct, dist, def, ranged, list, dt) {
    const gx = goal.x - z.x, gz = goal.z - z.z, gd = Math.max(1, Math.hypot(gx, gz)), nx = gx / gd, nz = gz / gd;
    // Fan out on the way in; the curve straightens as it closes.
    const a = direct ? z.arc * Math.min(1, gd / 700) : 0, cs = Math.cos(a), sn = Math.sin(a);
    let mx = nx * cs - nz * sn, mz = nx * sn + nz * cs;
    if (z.type === 'runner' && direct) { // weaves from side to side
      z.weave += dt * 3.6;
      const s = Math.sin(z.weave) * 0.5 * z.weaveDir, x = mx - mz * s, y = mz + mx * s, l = Math.hypot(x, y) || 1;
      mx = x / l; mz = y / l;
    }
    // Keep clear of the others, so that the pack surrounds instead of stacking up.
    let sx = 0, sz = 0;
    for (const o of list) {
      if (o === z || !o.alive) continue;
      const ox = z.x - o.x, oz = z.z - o.z, d2 = ox * ox + oz * oz, room = z.type === 'titan' || o.type === 'titan' ? 110 : 74;
      if (d2 > 0.01 && d2 < room * room) { const d = Math.sqrt(d2), f = (room - d) / room / d; sx += ox * f; sz += oz * f; }
    }
    const w = z.type === 'brute' || z.type === 'titan' ? 0.3 : ranged ? 1 : 0.75;
    mx += sx * w; mz += sz * w;
    const ml = Math.hypot(mx, mz) || 1;
    mx /= ml; mz /= ml;

    // Walkers go for the victim; spitters keep their distance once they can see it.
    let go = 1;
    if (ranged && direct) go = dist > def.range * 0.85 ? 1 : dist < def.range * 0.5 ? -0.8 : 0;
    else if (direct && dist < def.range * 0.7) go = 0;
    let pace = z.pace;
    if (this.quiet > HURRY_AFTER && z.type !== 'titan') pace = Math.max(pace, Math.min(205, pace * 1.7));
    if (z.slow > 0) pace *= z.type === 'brute' || z.type === 'titan' ? 0.92 : 0.5;
    if (z.swing > 0) pace *= ranged ? 0.2 : 0.75;
    const climb = !direct && goal.y - z.y > CLIMB - 2 ? HIGH_CLIMB : CLIMB;
    const rising = this.nav.floorAt(z.x, z.z, z.y, climb) - z.y > 25; // pulling itself up
    if (rising) pace *= 0.3;
    if (go) { z.x += mx * pace * go * dt; z.z += mz * pace * go * dt; }
    else { z.x += sx * 30 * dt; z.z += sz * 30 * dt; }
    this.settle(z, climb, dt);
    // Face the way it walks while finding a way there, else face the victim.
    z.yaw = direct ? Math.atan2(z.x - t.x, z.z - t.z) : Math.atan2(-mx, -mz);

    // Wedged somewhere? Dig out at another spot rather than leave the round hanging.
    z.markT += dt;
    if (Math.hypot(z.x - z.markX, z.z - z.markZ) > 30 || dist < def.range * 1.4 || (ranged && direct) || this.atBarricade(z)) { z.markX = z.x; z.markZ = z.z; z.markT = 0; }
    else if (z.markT > LOST_AFTER) this.relocate(z);
  }

  // Out of the walls, inside the map, feet on the floor.
  settle(z, climb, dt) {
    z.x = clamp(z.x, -1540, 1540);
    z.z = clamp(z.z, -1140, 1140);
    this.nav.pushOut(z, climb);
    if (z.y < 150) for (const b of this.barricades) if (b.hp > 0) this.nav.pushFrom(z, b);
    z.y += clamp(this.nav.floorAt(z.x, z.z, z.y, climb) - z.y, -640 * dt, 210 * dt);
  }

  relocate(z) {
    const s = this.spawnPoint();
    z.x = z.markX = s.x; z.z = z.markZ = s.z; z.y = this.nav.floorAt(s.x, s.z, 0);
    z.markT = 0;
    z.rise = RISE;
    this.io.broadcast({ t: 'zombie_spawn', zombie: this.publicZombie(z), rise: RISE, zombieState: this.state() });
  }

  // A glob lobbed at where the victim is heading. It takes its time, so it can be dodged.
  spit(z, t, def) {
    const dist = Math.hypot(t.x - z.x, t.z - z.z), air = 0.35 + dist / ACID_SPEED, lead = 0.35 + Math.random() * 0.5;
    const n = z.type === 'summoner' ? 2 : 1;
    for (let i = 0; i < n; i++) {
      const x = clamp(t.x + t.vx * air * lead + (i ? (Math.random() - 0.5) * 260 : 0), -1590, 1590), zz = clamp(t.z + t.vz * air * lead + (i ? (Math.random() - 0.5) * 260 : 0), -1190, 1190);
      const y = this.nav.floorAt(x, zz, t.y + 10, 0);
      this.acid.push({ x, y, z: zz, t: air, dmg: zombieDamage(z.type, this.round) * this.level.damage, by: z });
      this.io.broadcast({ t: 'acid', from: [z.x, z.y + 62, z.z], to: [x, y, zz], dur: air, hex: z.type === 'summoner' });
    }
  }

  tickAcid(dt) {
    for (let i = this.acid.length - 1; i >= 0; i--) {
      const g = this.acid[i];
      if ((g.t -= dt) > 0) continue;
      this.acid.splice(i, 1);
      this.pools.push({ x: g.x, y: g.y, z: g.z, ttl: ACID.pool, acc: 0 });
      for (const p of this.io.squad()) {
        const d = Math.hypot(p.x - g.x, p.z - g.z);
        if (d < ACID.radius && Math.abs(p.y - g.y) < 80) this.hurt(p, g.dmg * (1 - 0.4 * d / ACID.radius), g.by, 'acid');
      }
    }
    for (let i = this.pools.length - 1; i >= 0; i--) {
      const f = this.pools[i];
      f.ttl -= dt;
      f.acc += dt;
      if (f.acc >= 0.4) {
        f.acc -= 0.4;
        for (const p of this.io.squad()) if (!p.down && Math.hypot(p.x - f.x, p.z - f.z) < ACID.radius && Math.abs(p.y - f.y) < 40) this.hurt(p, ACID.dps * 0.4, null, 'acid');
      }
      if (f.ttl <= 0) this.pools.splice(i, 1);
    }
  }

  summon(z, dt) {
    z.summonT -= dt;
    const limit = crowdLimit(this.round, this.io.squad().length);
    if (z.summonT > 0 || this.zombies.size >= limit) return;
    z.summonT = 7 + Math.random() * 3;
    for (let n = 1 + (Math.random() < 0.5 ? 1 : 0); n > 0 && this.zombies.size < limit; n--) {
      const a = Math.random() * Math.PI * 2, s = { x: z.x + Math.cos(a) * 55, y: z.y, z: z.z + Math.sin(a) * 55 };
      this.nav.pushOut(s);
      this.add('shambler', s.x, s.z, this.nav.floorAt(s.x, s.z, z.y));
    }
  }

  // The Titan: charges down a straight line, or slams the ground around it. Both are announced.
  // Returns true while it is busy with that. Charged into a wall it is dazed for a moment.
  titan(z, t, dt) {
    const dx = t.x - z.x, dz = t.z - z.z, dist = Math.hypot(dx, dz) || 1, blow = zombieDamage('titan', this.round) * this.level.damage;
    z.actCd -= dt;
    if (!z.act) {
      if (z.actCd > 0 || Math.abs(t.y - z.y) > 70) return false;
      if (dist < 175) this.titanAct(z, 'slam', ZOMBIES.titan.windup);
      else if (dist > 320 && dist < 1200 && this.nav.clearLine(z, t)) this.titanAct(z, 'aim', CHARGE_WINDUP);
      else return false;
    }
    z.actT -= dt;
    if (z.act === 'slam') {
      if (z.actT > 0) return true;
      for (const p of this.io.squad()) {
        const d = Math.hypot(p.x - z.x, p.z - z.z), up = p.y - this.nav.floorAt(p.x, p.z, p.y, 0);
        if (d < SLAM_RADIUS && Math.abs(p.y - z.y) < 70 && up < 22) this.hurt(p, blow * (1.15 - 0.6 * d / SLAM_RADIUS), z, 'slam', 420); // jump over it
      }
      this.io.broadcast({ t: 'titan', id: z.id, act: 'boom', pos: [z.x, z.y, z.z], radius: SLAM_RADIUS });
      this.titanRest(z, 2.6);
    } else if (z.act === 'aim') {
      z.yaw = Math.atan2(-dx, -dz);
      if (z.actT > 0) return true;
      z.dirX = dx / dist; z.dirZ = dz / dist;
      z.act = 'charge';
      z.actT = CHARGE_TIME;
      z.struck = new Set();
    } else if (z.act === 'charge') {
      const wantX = z.x + z.dirX * CHARGE_SPEED * dt, wantZ = z.z + z.dirZ * CHARGE_SPEED * dt;
      z.x = wantX; z.z = wantZ;
      this.settle(z, CLIMB, dt);
      for (const p of this.io.squad()) {
        if (z.struck.has(p.id) || Math.hypot(p.x - z.x, p.z - z.z) > 74 || Math.abs(p.y - z.y) > 80) continue;
        z.struck.add(p.id);
        this.hurt(p, blow * 0.9, z, 'charge', 520);
      }
      const wall = Math.hypot(z.x - wantX, z.z - wantZ) > CHARGE_SPEED * dt * 0.5;
      if (wall) {
        z.dazed = DAZED;
        this.io.broadcast({ t: 'titan', id: z.id, act: 'crash', pos: [z.x, z.y, z.z], dur: DAZED });
      }
      if (wall || z.actT <= 0) this.titanRest(z, 4);
    }
    return true;
  }
  titanAct(z, act, time) {
    z.act = act;
    z.actT = time;
    this.io.broadcast({ t: 'titan', id: z.id, act, dur: time, radius: SLAM_RADIUS });
  }
  titanRest(z, time) { z.act = null; z.actCd = time * (0.8 + Math.random() * 0.5); z.cd = 0.6; }

  // ---------------- hurting zombies ----------------
  // A bullet, a blade or a blast. Money for hitting, more for finishing it off with a headshot.
  damage(z, dmg, by, weapon, head = false, cash = true) {
    if (!z.alive) return;
    if (this.boosts.insta > 0) dmg = z.type === 'titan' ? dmg * 3 : z.hp;
    z.hp -= Math.max(1, dmg);
    z.slow = FLINCH;
    if (by && cash) this.pay(by, CASH.hit);
    if (z.hp <= 0) this.kill(z, by, weapon, head);
    else this.io.broadcast({ t: 'zombie_hit', id: z.id, hp: z.hp });
  }
  pay(p, amount) { p.points = (p.points || 0) + Math.round(amount) * (this.boosts.double > 0 ? 2 : 1); }

  // A nuked zombie just goes: no blast, no loot.
  kill(z, by, weapon = by?.lastWeapon, head = false) {
    if (!z.alive) return;
    z.alive = false;
    z.hp = 0;
    this.zombies.delete(z.id);
    const def = ZOMBIES[z.type];
    if (by) {
      by.kills += def.score;
      this.pay(by, def.score * CASH.killMul * (head ? CASH.headshot : 1));
    }
    this.io.broadcast({
      t: 'zombie_kill', id: z.id, killerId: by?.id ?? null, killerName: by?.name ?? 'World', type: z.type, name: z.name,
      weapon: weapon ?? 'fall', hs: head, kills: by?.kills ?? 0, points: by?.points ?? 0, zombieState: this.state(),
    });
    if (weapon === 'nuke') return;
    if (z.type === 'bomber') this.blowUp(z);
    if (z.type === 'titan') for (const p of this.io.squad()) this.pay(p, CASH.titan);
    // The last one of a special round always leaves ammo behind.
    const last = this.phase === 'fighting' && this.zombies.size === 0 && roundKind(this.round) === 'rush';
    if (z.type === 'titan' || last) this.dropLoot(z, 'maxammo');
    else if (Math.random() < DROP_CHANCE) this.dropLoot(z, pickDrop());
  }

  blowUp(z) {
    this.io.broadcast({ t: 'fx_explode', kind: 'frag', pos: [z.x, z.y + 22, z.z] });
    for (const p of this.io.squad()) {
      const d = Math.hypot(p.x - z.x, p.y + 32 - (z.y + 22), p.z - z.z);
      if (d < BOMB_RADIUS) this.hurt(p, zombieDamage('bomber', this.round) * this.level.damage * (1 - d / BOMB_RADIUS), z, 'blast');
    }
    for (const o of [...this.zombies.values()]) { // and it does not care about its friends
      const d = Math.hypot(o.x - z.x, o.z - z.z);
      if (d < BOMB_RADIUS && Math.abs(o.y - z.y) < 100) this.damage(o, 140 * (1 - d / BOMB_RADIUS), null, 'frag');
    }
  }

  // Grenades and fire: fn(distance) gives the damage.
  blast(pos, radius, fn, by, weapon, flat = false) {
    const tough = 1 + 0.12 * Math.max(0, this.round - 1); // keeps grenades worth throwing later on
    for (const z of [...this.zombies.values()]) {
      const d = flat ? Math.hypot(z.x - pos.x, z.z - pos.z) : Math.hypot(z.x - pos.x, z.y + 38 - pos.y, z.z - pos.z);
      if (d < radius && Math.abs(z.y - pos.y) < 260) this.damage(z, fn(d) * tough, by, weapon, false, false);
    }
  }

  // The zombie a reported hit is about, and its distance.
  aimedAt(p, id, reach) {
    const z = p.alive ? this.zombies.get(id) : null;
    if (!z?.alive) return null;
    const dist = Math.hypot(z.x - p.x, z.y + 38 - (p.y + 64), z.z - p.z);
    return dist > reach ? null : { z, dist };
  }
  forged(p, weapon) { return forgeDamage(p.forged[weapon] ?? 0); }

  // ---------------- hurting players ----------------
  // push: how hard it throws the player back.
  hurt(p, dmg, by, kind = 'claws', push = 0) {
    if (!p.alive || p.safeT > 0) return;
    if (p.down) { if (!(p.windT > 0)) p.downedT -= 2.5; return; } // hits hasten the bleeding
    let taken = dmg;
    if (p.armor > 0) {
      taken = dmg * 0.6;
      const worn = (dmg - taken) * 0.8;
      if (worn > p.armor) { taken += worn - p.armor; p.armor = 0; } else p.armor -= worn;
    }
    p.hp -= taken;
    p.hurtT = 0;
    this.io.send(p, {
      t: 'damage', dmg: taken, armor: p.armor, hp: p.hp, kind, push, fromId: null,
      ...(by && by.x !== undefined ? { fromPos: [by.x, by.y, by.z] } : {}),
    });
    this.io.broadcast({ t: 'player_hit', id: p.id, hp: p.hp, armor: p.armor }, p);
    if (p.hp <= 0) this.fall(p, by?.name ?? 'the infected', kind);
  }

  // Down if someone, or a Second Wind, can get the player up again; otherwise out of the round.
  fall(p, byName, kind) {
    const wind = p.perks.delete('wind'), help = this.io.squad().some(o => o !== p && o.alive && !o.down);
    if (!wind && !help) { this.out(p, byName, kind); return; }
    p.down = true;
    p.hp = 1;
    p.downedT = BLEEDOUT;
    p.windT = wind ? WIND_TIME : 0;
    p.reviverId = null;
    p.reviveProg = 0;
    this.io.broadcast({ t: 'player_down', id: p.id, name: p.name });
    this.io.send(p, { t: 'you_downed', bleedout: wind ? WIND_TIME : BLEEDOUT, wind, by: byName });
  }

  out(p, byName, kind = 'claws') {
    if (!p.alive) return;
    p.alive = false;
    this.standUp(p);
    p.deaths++;
    this.io.broadcast({ t: 'kill', killerId: null, killerName: byName, victimId: p.id, victimName: p.name, weapon: kind === 'acid' ? 'fall' : 'knife', hs: false, kills: 0 });
    this.io.send(p, { t: 'you_died', killerId: null, killerName: byName, weapon: null });
    if (this.wiped) this.end('overrun');
  }

  getUp(p, hp) {
    this.standUp(p);
    p.hp = hp;
    p.safeT = 1.5;
    p.hurtT = 0;
    this.io.broadcast({ t: 'player_revived', id: p.id, hp: p.hp });
  }

  // Revives under way, Second Wind, and bleeding out.
  tickDowned(dt) {
    const now = Date.now(), squad = this.io.squad();
    for (const p of squad) {
      if (!p.alive || !p.down) continue;
      if (p.windT > 0) {
        if ((p.windT -= dt) > 0) continue;
        this.getUp(p, 100);
        this.shockwave(p);
        continue;
      }
      const helper = p.reviverId != null ? squad.find(o => o.id === p.reviverId) : null;
      const active = helper && helper.alive && !helper.down && now - (p.reviveMsgT || 0) < 450 &&
        Math.hypot(helper.x - p.x, helper.z - p.z) < REVIVE_RADIUS + 30 && Math.abs(helper.y - p.y) < 150;
      if (active) { // the bleeding stops while being helped
        p.reviveProg += dt;
        if (p.reviveProg >= REVIVE_TIME) this.getUp(p, REVIVE_HP);
        else this.io.broadcast({ t: 'revive_progress', id: p.id, prog: p.reviveProg / REVIVE_TIME });
      } else {
        p.reviverId = null;
        if (p.reviveProg > 0) { p.reviveProg = Math.max(0, p.reviveProg - dt * 2); this.io.broadcast({ t: 'revive_progress', id: p.id, prog: p.reviveProg / REVIVE_TIME }); }
        p.downedT -= dt;
        if (p.downedT <= 0) this.out(p, 'Bleeding out');
      }
    }
  }

  // Getting up throws everything nearby back.
  shockwave(p) {
    this.io.broadcast({ t: 'shockwave', pos: [p.x, p.y, p.z], radius: 330 });
    for (const z of this.zombies.values()) {
      const dx = z.x - p.x, dz = z.z - p.z, d = Math.hypot(dx, dz) || 1;
      if (d > 330 || Math.abs(z.y - p.y) > 120) continue;
      z.swing = 0;
      z.dazed = z.type === 'titan' ? 0.8 : 1.8;
      if (z.type === 'titan') continue;
      for (let left = 330 - d; left > 0; left -= 20) { // in small steps, so that walls stop them
        z.x += dx / d * 20; z.z += dz / d * 20;
        this.settle(z, CLIMB, 0.03);
      }
    }
  }

  revive(p, id) {
    if (!p.alive || p.down) return;
    const o = this.io.squad().find(x => x.id === id);
    if (!o || !o.down || !o.alive || Math.hypot(p.x - o.x, p.z - o.z) > REVIVE_RADIUS + 25 || Math.abs(p.y - o.y) > 140) return;
    o.reviverId = p.id;
    o.reviveMsgT = Date.now();
  }

  // ---------------- barricades ----------------
  atBarricade(z) {
    return this.barricades.some(b => b.hp > 0 && z.y < 150 && this.nextTo(z, b, 14));
  }
  nextTo(e, b, more = 0) {
    const dx = Math.max(b.x1 - e.x, 0, e.x - b.x2), dz = Math.max(b.z1 - e.z, 0, e.z - b.z2);
    return Math.hypot(dx, dz) < 26 + more;
  }

  // Torn down by the zombies at it, rebuilt by whoever holds E.
  tickBarricades(dt) {
    const now = Date.now();
    for (const b of this.barricades) {
      const before = b.hp;
      if (b.hp > 0) {
        let n = 0;
        for (const z of this.zombies.values()) if (z.alive && z.rise <= 0 && z.y < 150 && this.nextTo(z, b, 14)) n += z.type === 'titan' ? 12 : z.type === 'brute' ? 3 : 1;
        if (n) b.hp = Math.max(0, b.hp - Math.min(n, 14) * BARRICADE_ATTACK * dt);
        if (b.hp <= 0) this.io.broadcast({ t: 'barricade_down', id: b.id });
      }
      if (now - b.repairT < 400 && b.hp < BARRICADE_HP) {
        const down = b.hp <= 0, was = b.hp;
        b.hp = Math.min(BARRICADE_HP, b.hp + REPAIR_RATE * dt);
        if (down) this.io.broadcast({ t: 'barricade_up', id: b.id });
        const p = b.by;
        if (p && Math.floor(b.hp / CASH.repairStep) > Math.floor(was / CASH.repairStep) && p.repaired < CASH.repairMax) { p.repaired += CASH.repair; this.pay(p, CASH.repair); }
      }
      if (Math.abs(b.hp - before) > 0.5) this.io.broadcast({ t: 'barricade_hp', id: b.id, hp: Math.round(b.hp) });
    }
  }
  repair(p, id) {
    if (!p.alive || p.down) return;
    const b = this.barricades.find(x => x.id === id);
    if (!b || b.hp >= BARRICADE_HP || p.y > 150) return;
    if (Math.hypot(p.x - (b.x1 + b.x2) / 2, p.z - (b.z1 + b.z2) / 2) > Math.max(b.x2 - b.x1, b.z2 - b.z1) / 2 + BARRICADE_RADIUS) return;
    b.repairT = Date.now();
    b.by = p;
  }

  // ---------------- stations ----------------
  buy(p, item, ammo) {
    if (!p.alive || p.down) return;
    const spot = this.map.shops.find(s => s[0] === item), ware = Object.hasOwn(SHOP, item) ? SHOP[item] : null;
    if (!spot || !ware) return;
    if (Math.hypot(p.x - spot[1], p.z - spot[3]) > SHOP_RADIUS + 35 || Math.abs(p.y - spot[2]) > SHOP_Y_TOLERANCE + 35) return;
    let price = ware.price, got = item;
    const refill = ware.kind === 'gun' && ammo && p.owned.has(item);
    if (refill) price = ware.refill;
    if (ware.kind === 'perk' && p.perks.has(item)) return;
    if (ware.kind === 'forge') {
      got = p.weapon;
      if (got === 'knife' || !p.owned.has(got)) return;
      price = FORGE[p.forged[got] ?? 0]?.price;
      if (!price) return; // as good as it gets
    }
    if ((p.points || 0) < price) { this.io.send(p, { t: 'buy_fail', points: p.points || 0 }); return; }
    if (ware.kind === 'armor' && p.armor >= 100) return;
    p.points -= price;
    if (ware.kind === 'box') {
      const pool = BOX_POOL.filter(w => w !== p.weapon);
      got = pool[Math.floor(Math.random() * pool.length)];
    }
    if (ware.kind === 'armor') p.armor = 100;
    else if (ware.kind === 'perk') { p.perks.add(item); if (item === 'vigor') p.hp = Math.min(this.maxHp(p), p.hp + 50); }
    else if (ware.kind === 'forge') p.forged[got] = (p.forged[got] ?? 0) + 1;
    else p.owned.add(got);
    this.io.send(p, { t: 'buy_ok', kind: ware.kind, item: got, points: p.points, refill, level: p.forged[got] ?? 0, hp: p.hp, armor: p.armor });
  }

  // ---------------- loot ----------------
  dropLoot(at, kind) {
    if (this.loot.length >= LOOT_MAX && kind !== 'maxammo') return;
    const l = { id: this.nextLoot++, kind, x: at.x, y: at.y, z: at.z, ttl: LOOT_TTL };
    this.loot.push(l);
    this.io.broadcast({ t: 'loot_spawn', loot: { id: l.id, kind, x: l.x, y: l.y, z: l.z } });
  }
  tickLoot(dt) {
    for (let i = this.loot.length - 1; i >= 0; i--) {
      const l = this.loot[i];
      if (this.phase !== 'intermission') l.ttl -= dt; // no hurry between rounds
      if (l.ttl <= 0) { this.loot.splice(i, 1); this.io.broadcast({ t: 'loot_taken', id: l.id }); }
    }
  }
  takeLoot(p, id) {
    if (!p.alive || p.down) return;
    const i = this.loot.findIndex(l => l.id === id), l = this.loot[i];
    if (!l || Math.hypot(p.x - l.x, p.z - l.z) > LOOT_RADIUS + 30 || Math.abs(p.y - l.y) > 140) return;
    if (l.kind === 'health' && p.hp >= this.maxHp(p)) return;
    this.loot.splice(i, 1);
    this.io.broadcast({ t: 'loot_taken', id });
    const drop = DROPS[l.kind];
    if (!drop.squad) {
      if (l.kind === 'health') p.hp = Math.min(this.maxHp(p), p.hp + drop.amount);
      this.io.send(p, { t: 'power', kind: l.kind, hp: p.hp });
      return;
    }
    if (l.kind in this.boosts) this.boosts[l.kind] = drop.dur;
    if (l.kind === 'maxammo') for (const o of this.io.squad()) o.nades = { ...GRENADE_LOADOUT };
    if (l.kind === 'nuke') {
      for (const z of [...this.zombies.values()]) if (z.type === 'titan') this.damage(z, z.maxHp * 0.25, null, 'nuke'); else this.kill(z, null, 'nuke');
      for (const o of this.io.squad()) this.pay(o, drop.points);
    }
    this.io.broadcast({ t: 'power', kind: l.kind, dur: drop.dur });
  }
}
