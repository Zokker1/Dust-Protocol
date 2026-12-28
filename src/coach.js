// Short tips for the first games of Zombie Co-op. Each one comes up when it is needed, one at a time,
// and never again once it has been read or done.
import { clamp } from './utils.js';

const STORE = 'dustproto_tips';
const TRIES = 2;       // a tip that asks for something is shown again this many times, in a later round
const REST = 1.5;      // seconds between two tips

// rank:   a more urgent tip takes the place of a lesser one, which then waits for its turn.
// when:   does it matter right now? `near` is the distance to the closest zombie.
// task:   learned by doing it (see did()), not by reading it.
// shops:  the kinds of shop that blink on the radar meanwhile.
const TIPS = [
  { id: 'mate', rank: 6, time: 8, text: 'A teammate is down! Stand next to them and hold <kbd>E</kbd>.',
    when: (g) => [...g.remotes.remotes.values()].some(r => r.alive && r.down) },
  { id: 'titan', rank: 5, time: 10, text: '<b>A Titan!</b> Jump as its fists come down. When it charges, make it run into a wall.',
    when: (g) => g.zombies.bosses()?.type === 'titan' },
  { id: 'boss', rank: 5, time: 14, text: '<b>DJ Rigor!</b> Jump over the rings and run out of the spotlights. When he hides, shoot his <b>speakers</b>.',
    when: (g) => g.zombies.bosses()?.type === 'boss' },
  { id: 'acid', rank: 4, time: 6, text: 'A ring on the ground shows where <b>acid</b> will land. Get out of it.',
    when: (g, near, cues) => cues.acid > 0 },
  { id: 'dodge', rank: 4, time: 7, text: 'Raised arms mean a blow is coming. <b>Step back</b> and it misses.',
    when: (g, near, cues) => cues.dodge > 0 },
  { id: 'heal', rank: 3, time: 7, text: 'Hurt? Stay out of reach for a few seconds and your <b>health comes back</b>.',
    when: (g) => g.hp < g.maxHp * 0.5 },
  { id: 'repair', rank: 2, time: 12, task: true, text: 'Barricades slow them down. Hold <kbd>E</kbd> at a broken one to repair it. It pays, too.',
    when: (g, near) => near > 330 && [...g.barricades.values()].some(b => b.hp < b.max * 0.75 && Math.hypot(b.cx - g.player.pos.x, b.cz - g.player.pos.z) < 520) },
  { id: 'buy', rank: 1, time: 14, task: true, shops: ['gun'], text: 'You can afford a better gun. Follow a <b>yellow sign</b> on the radar and press <kbd>E</kbd> there.',
    when: (g, near) => near > 420 && g.world.map.shops.some(([id]) => id !== 'deagle' && g.canAfford(id, 'gun')) },
  { id: 'upgrade', rank: 1, time: 14, task: true, shops: ['perk', 'forge'], text: 'Time to spend! <b>Bottles</b> are perks that last all match. The <b>anvil</b> upgrades the gun in your hand.',
    when: (g, near) => near > 420 && g.world.map.shops.some(([id]) => g.canAfford(id, 'perk') || g.canAfford(id, 'forge')) },
];

export class Coach {
  constructor(game) {
    this.game = game;
    this.el = document.getElementById('coach');
    this.cues = {};      // things that just happened -> seconds they still matter
    try { this.shown = JSON.parse(localStorage.getItem(STORE)) || {}; } catch { this.shown = {}; } // id -> times shown
    this.clear();
  }

  // A new match.
  clear() {
    this.tip = null;
    this.left = 0;
    this.rest = REST;
    this.later = {};     // id -> round before which it is not shown again
    this.el.classList.add('hidden');
  }

  // Show every tip again from the start.
  forget() {
    this.shown = {};
    this._save();
    this.clear();
  }

  cue(what, time = 1) { this.cues[what] = time; }

  // The player did what a tip asks for, told or untold.
  did(id) {
    if (this.shown[id] >= TRIES) return;
    this.shown[id] = TRIES;
    this._save();
    if (this.tip?.id !== id) return;
    this.el.classList.add('done');
    this.left = 1.1;
  }

  // Does the tip on screen point at this kind of shop?
  pointsAt(kind) { return !!this.tip?.shops?.includes(kind); }

  update(dt) {
    const g = this.game;
    for (const c in this.cues) this.cues[c] -= dt;
    const able = g.settings.tips && g.state === 'playing' && !g.downed;
    if (!able) { if (this.tip) this._drop(); return; }

    const round = g.zombieState?.round ?? 0, done = this.el.classList.contains('done');
    let near = Infinity;
    for (const z of g.zombies.zombies.values()) if (z.alive && Math.abs(z.pos.y - g.player.pos.y) < 90) near = Math.min(near, z.pos.distanceTo(g.player.pos));
    const next = done ? null : TIPS.find(t => (this.shown[t.id] ?? 0) < TRIES && !(this.later[t.id] > round) && t.rank > (this.tip?.rank ?? 0) && t.when(g, near, this.cues));

    if (this.tip) {
      if (next) this._drop();
      else if ((this.left -= dt) <= 0) {
        if (!done) this._read(this.tip, round);
        this._drop();
        this.rest = REST;
      } else return;
    }
    this.rest -= dt;
    if (next && (this.rest <= 0 || next.rank >= 4)) this._show(next);
  }

  _show(tip) {
    this.tip = tip;
    this.left = tip.time;
    this.el.innerHTML = `<i>TIP</i><span>${tip.text}</span>`;
    this.el.classList.remove('hidden', 'done');
    this.game.audio.play('click');
  }
  _drop() {
    this.tip = null;
    this.el.classList.add('hidden');
    this.el.classList.remove('done');
  }
  _read(tip, round) {
    this.shown[tip.id] = clamp((this.shown[tip.id] ?? 0) + (tip.task ? 1 : TRIES), 0, TRIES);
    this.later[tip.id] = round + 1;
    this._save();
  }
  _save() { try { localStorage.setItem(STORE, JSON.stringify(this.shown)); } catch { /* only this match, then */ } }
}
