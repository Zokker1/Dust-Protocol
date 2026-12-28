// DJ Rigor, the boss of every tenth round. He fights to the beat, and everything he does can be seen
// coming: rings of bass to jump over, spotlights to run out of, and a crowd to thin out. At two
// thirds and one third of his health he hides behind his speakers until they have been smashed.
import { BOSS, crowdLimit, zombieDamage } from '../zombieRules.js';
import { CLIMB } from './zombieNav.js';

const { BEAT, RING_SPEED, RING_REACH, RING_JUMP, SPOT_RADIUS, SPOT_TIME } = BOSS;
const STAGES = [0.66, 0.33];

export class Boss {
  constructor(game, z) {
    this.game = game;
    this.z = z;
    this.stage = 0;       // how many times the speakers have come out
    this.act = null;      // drop | lights | shield
    this.t = 0;           // time to the next beat of that
    this.left = 0;        // beats left in it
    this.rest = 2.5;
    this.last = null;
    this.rings = [];      // { x, y, z, r, struck }
    this.spots = [];      // { x, y, z, t }
  }

  tell(act, more = {}) { this.game.io.broadcast({ t: 'boss', id: this.z.id, act, ...more }); }
  get power() { return zombieDamage('boss', this.game.round) * this.game.level.damage; }
  get beat() { return BEAT * (this.stage === 2 ? 0.85 : 1); }

  // Returns true while he is too busy to walk.
  think(t, dt) {
    const { z } = this;
    this.move(dt);
    if (z.shield) {
      if (!this.speakers().length) this.open();
      else if ((this.t -= dt) <= 0) { this.t = this.beat * 4; this.spot(); }
      return true;
    }
    if (!this.act) {
      this.rest -= dt;
      const dist = Math.hypot(t.x - z.x, t.z - z.z);
      if (this.rest > 0) return dist < 210; // he likes some room around him
      // Not the same thing twice in a row, unless somebody stands right in front of him.
      const near = dist < 260 && Math.abs(t.y - z.y) < 70, menu = ['drop', 'lights', 'crowd'].filter(a => a !== this.last && (a !== 'crowd' || this.game.zombies.size < 6 + this.stage * 2));
      const act = near && this.last !== 'drop' ? 'drop' : menu[Math.floor(Math.random() * menu.length)] ?? 'lights';
      this.last = act;
      if (act === 'crowd') { this.crowd(4 + this.stage * 2 + this.game.io.squad().length); this.done(1.6); return true; }
      this.act = act;
      this.left = act === 'drop' ? 2 + this.stage : 4 + this.stage * 2;
      this.t = act === 'drop' ? this.beat * 2 : this.beat;
      this.tell(act, { dur: this.t });
    }
    this.t -= dt;
    if (this.t > 0) return this.act === 'drop';
    if (this.act === 'drop') { this.ring(t); this.t += this.beat * 2; }
    else { this.spot(); this.t += this.beat; }
    if (--this.left <= 0) this.done(this.act === 'drop' ? 2.4 : 2.2);
    return this.act === 'drop';
  }
  done(rest) { this.act = null; this.rest = rest * (1 - 0.18 * this.stage) * (0.85 + Math.random() * 0.4); }

  // Bass Drop: a ring that runs over the floor. Jump as it comes, or have a wall in between.
  // t: whom he is after. Up on something, he sends it over the floor they stand on.
  ring(t) {
    const { z } = this, y = Math.abs(t.y - z.y) > 36 ? this.game.nav.floorAt(t.x, t.z, t.y + 10, 0) : z.y;
    this.rings.push({ x: z.x, y, z: z.z, eye: Math.max(y, z.y) + 40, r: 40, struck: new Set() });
    this.tell('ring', { pos: [z.x, y, z.z] });
  }
  // Light Show: a spotlight on everybody's heels. What it shines on goes up a moment later.
  spot() {
    for (const p of this.game.io.squad()) {
      if (!p.alive || p.down) continue;
      const lead = Math.random() * 0.8, a = Math.random() * 6.283, off = Math.random() * 70;
      const x = p.x + p.vx * lead + Math.cos(a) * off, z = p.z + p.vz * lead + Math.sin(a) * off, y = this.game.nav.floorAt(x, z, p.y + 10, 0);
      this.spots.push({ x, y, z, t: SPOT_TIME });
      this.tell('spot', { pos: [x, y, z], dur: SPOT_TIME });
    }
  }
  move(dt) {
    const { game, z } = this, squad = game.io.squad();
    for (const o of this.rings) {
      const from = o.r;
      o.r += RING_SPEED * dt;
      for (const p of squad) {
        const d = Math.hypot(p.x - o.x, p.z - o.z);
        if (d < from - 26 || d > o.r || o.struck.has(p.id)) continue;
        const up = p.y - o.y;
        if (up > RING_JUMP) { if (d < o.r - 20) o.struck.add(p.id); continue; } // over it
        o.struck.add(p.id);
        if (up < -40 || !game.nav.seen(o.x, o.eye, o.z, p.x, p.y + 30, p.z)) continue;
        game.hurt(p, this.power * 0.75, { x: o.x, y: o.y, z: o.z, name: z.name }, 'bass', 330);
      }
    }
    this.rings = this.rings.filter(o => o.r < RING_REACH);
    for (const s of this.spots) {
      if ((s.t -= dt) > 0) continue;
      for (const p of squad) {
        const d = Math.hypot(p.x - s.x, p.z - s.z);
        if (d < SPOT_RADIUS && Math.abs(p.y - s.y) < 90) game.hurt(p, this.power * (0.85 - 0.4 * d / SPOT_RADIUS), { x: s.x, y: s.y, z: s.z, name: z.name }, 'light');
      }
    }
    this.spots = this.spots.filter(s => s.t > 0);
  }

  // His fans.
  crowd(n) {
    const { game, z } = this, limit = crowdLimit(game.round, game.io.squad().length) + 4;
    this.tell('crowd');
    for (let i = 0; i < n && game.zombies.size < limit; i++) {
      const a = i / n * 6.283 + Math.random() * 0.5, s = { x: z.x + Math.cos(a) * 130, y: z.y, z: z.z + Math.sin(a) * 130 };
      game.nav.pushOut(s, CLIMB);
      game.add(i % 3 ? 'shambler' : 'runner', s.x, s.z, game.nav.floorAt(s.x, s.z, z.y));
    }
  }

  speakers() { return [...this.game.zombies.values()].filter(s => s.type === 'speaker' && s.alive); }

  // He was hit: never past the next stage in one go.
  wounded() {
    const { z } = this, floor = STAGES[this.stage];
    if (floor === undefined || z.hp > z.maxHp * floor) return;
    z.hp = Math.ceil(z.maxHp * floor);
    this.stage++;
    z.shield = true;
    this.act = null;
    this.t = this.beat * 4;
    // As far from each other as the places where zombies come up allow.
    const spots = this.game.map.zombieSpawns.map(([x, y]) => ({ x, z: y })).filter(s => Math.hypot(s.x - z.x, s.z - z.z) > 260), picked = [];
    while (picked.length < 3 && spots.length) {
      const rate = (s) => Math.min(700, ...picked.map(o => Math.hypot(o.x - s.x, o.z - s.z))) - 0.35 * Math.hypot(s.x - z.x, s.z - z.z) + Math.random() * 160;
      picked.push(spots.splice(spots.indexOf(spots.reduce((a, b) => (rate(b) > rate(a) ? b : a))), 1)[0]);
    }
    for (const s of picked) this.game.add('speaker', s.x, s.z, this.game.nav.floorAt(s.x, s.z, 0));
    this.game.blowDoors();
    this.tell('shield', { stage: this.stage });
    this.crowd(3 + this.stage * 2);
  }
  // Nothing left to hide behind: a moment to give him everything.
  open() {
    this.z.shield = false;
    this.z.dazed = BOSS.STUN;
    this.done(1.2);
    this.tell('open', { dur: BOSS.STUN });
  }
}

// The ones too big to be killed by a power-up or thrown about.
export const isBoss = (z) => z.type === 'boss' || z.type === 'titan';
