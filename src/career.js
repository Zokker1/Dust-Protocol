// What stays between matches: the player's level, three challenges at a time, and the paints for the
// guns that come with them. It is kept in this browser and changes only how things look.
const STORE = 'dustproto_career';

// Experience for what a match of Zombies adds up to (see stats() and equip() in host/zombieGame.js).
const WORTH = { kills: 4, heads: 3, rounds: 40, clean: 60, titans: 120, bosses: 500, revives: 50 };
const toNext = (level) => 300 + 150 * level;

// key: which figure counts towards it. `match`: the best single match counts, not the total.
const CHALLENGES = [
  { id: 'k1', text: 'Knock out 60 zombies', key: 'kills', goal: 60, xp: 250 },
  { id: 'r1', text: 'Reach round 5', key: 'rounds', goal: 5, match: true, xp: 300 },
  { id: 'h1', text: 'Land 25 headshot knockouts', key: 'heads', goal: 25, xp: 250 },
  { id: 'c1', text: 'Finish a round untouched', key: 'clean', goal: 1, xp: 250 },
  { id: 't1', text: 'Beat a Titan', key: 'titans', goal: 1, xp: 400 },
  { id: 's1', text: 'Knock out 40 with a shotgun', key: 'gun:shotgun', goal: 40, xp: 350 },
  { id: 'n1', text: 'Knock out 40 with explosives or fire', key: 'gun:blast', goal: 40, xp: 350 },
  { id: 'r2', text: 'Reach round 10', key: 'rounds', goal: 10, match: true, xp: 600 },
  { id: 'b1', text: 'Beat DJ Rigor', key: 'bosses', goal: 1, xp: 800 },
  { id: 'm1', text: 'Earn $10,000 in one match', key: 'cash', goal: 10000, match: true, xp: 450 },
  { id: 'e1', text: 'Knock out 15 with the knife', key: 'gun:knife', goal: 15, xp: 400 },
  { id: 'z1', text: 'Knock out 60 with the Zapper', key: 'gun:zapper', goal: 60, xp: 500 },
  { id: 'k2', text: 'Knock out 500 zombies', key: 'kills', goal: 500, xp: 700 },
  { id: 'c2', text: 'Finish 10 rounds untouched', key: 'clean', goal: 10, xp: 700 },
  { id: 'r3', text: 'Reach round 15', key: 'rounds', goal: 15, match: true, xp: 1200 },
  { id: 'h2', text: 'Land 300 headshot knockouts', key: 'heads', goal: 300, xp: 900 },
  { id: 'a1', text: 'Knock out 50 with the Bass Cannon', key: 'gun:bass', goal: 50, xp: 900 },
  { id: 'b2', text: 'Beat DJ Rigor 5 times', key: 'bosses', goal: 5, xp: 1600 },
  { id: 'r4', text: 'Reach round 20', key: 'rounds', goal: 20, match: true, xp: 2500 },
];
const GUN_KIND = { nova: 'shotgun', sawed: 'shotgun', frag: 'blast', molotov: 'blast', thumper: 'blast', knife: 'knife', zapper: 'zapper', bass: 'bass' };

// main: the coloured parts of a gun, second: the rest. level or boss: what it takes to get it.
export const PAINTS = [
  { id: 'classic', label: 'Classic', level: 1 },
  { id: 'candy', label: 'Candy', level: 2, main: 0xff7ac0, second: 0xfff0fa },
  { id: 'toxic', label: 'Toxic', level: 4, main: 0xa4f03a, second: 0x35603a },
  { id: 'blueprint', label: 'Blueprint', level: 6, main: 0x3a86ff, second: 0xe6f0ff },
  { id: 'lava', label: 'Lava', level: 9, main: 0xff5a1e, second: 0x5a2030 },
  { id: 'ice', label: 'Ice', level: 12, main: 0x8fe8ff, second: 0x5a7fd0 },
  { id: 'gold', label: 'Gold', level: 16, main: 0xffc53a, second: 0xfff0b4 },
  { id: 'headliner', label: 'Headliner', boss: true, main: 0xff3f9a, second: 0x4a2a9a },
];

export class Career {
  constructor(game) {
    this.game = game;
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(STORE)); } catch { /* start afresh */ }
    this.data = { xp: 0, level: 1, bosses: 0, count: {}, done: [], paint: 'classic', ...saved };
    this.begin();
  }
  save() { localStorage.setItem(STORE, JSON.stringify(this.data)); }

  // A new match: its figures start from nothing again.
  begin() {
    this.seen = {};
    this.gained = { xp: 0, levels: 0, done: [] };
  }

  // The match so far, as the host counts it. What was not there last time is new.
  progress(sum) {
    if (!sum) return;
    let xp = 0;
    const fresh = {};
    for (const [key, now] of Object.entries(sum)) {
      if (typeof now !== 'number') continue;
      fresh[key] = Math.max(0, now - (this.seen[key] ?? 0));
      xp += fresh[key] * (WORTH[key] ?? 0);
      this.seen[key] = now;
    }
    this.data.bosses += fresh.bosses || 0;
    for (const c of this.active()) this.count(c, c.match ? sum[c.key] ?? 0 : fresh[c.key] ?? 0);
    this.earn(xp);
    this.finish();
  }
  // Which gun it was only shows here.
  knockout(weapon) {
    const kind = GUN_KIND[weapon];
    if (kind) for (const c of this.active()) if (c.key === `gun:${kind}`) this.count(c, 1);
  }

  count(c, n) {
    const had = this.data.count[c.id] ?? 0;
    this.data.count[c.id] = Math.min(c.goal, c.match ? Math.max(had, n) : had + n);
  }
  finish() {
    for (const c of this.active()) {
      if ((this.data.count[c.id] ?? 0) < c.goal) continue;
      this.data.done.push(c.id);
      this.gained.done.push(c);
      this.game.hud.toast('CHALLENGE DONE', `${c.text}  +${c.xp} XP`);
      this.earn(c.xp);
    }
    this.save();
  }
  earn(xp) {
    const { data } = this;
    data.xp += Math.round(xp);
    this.gained.xp += Math.round(xp);
    while (data.xp >= toNext(data.level)) {
      data.xp -= toNext(data.level);
      data.level++;
      this.gained.levels++;
      const paint = PAINTS.find(p => p.level === data.level);
      this.game.hud.toast(`LEVEL ${data.level}!`, paint ? `New gun paint: ${paint.label}` : 'Keep it up');
    }
  }

  // The first three still open, but never two about the same thing.
  active() {
    const list = [];
    for (const c of CHALLENGES) if (list.length < 3 && !this.data.done.includes(c.id) && !list.some(o => o.key === c.key)) list.push(c);
    return list;
  }
  has(paint) { return paint.boss ? this.data.bosses > 0 : this.data.level >= paint.level; }
  get paint() { return PAINTS.find(p => p.id === this.data.paint && this.has(p)) ?? PAINTS[0]; }
  choose(id) {
    const paint = PAINTS.find(p => p.id === id);
    if (!paint || !this.has(paint)) return;
    this.data.paint = id;
    this.save();
    this.game.arsenal.paint(paint);
  }

  // ---------------- how it is shown ----------------
  bar() {
    const { level, xp } = this.data;
    return `<div class="level"><b>LEVEL ${level}</b><div class="bar"><i style="transform: scaleX(${(xp / toNext(level)).toFixed(3)})"></i></div><span>${xp} / ${toNext(level)}</span></div>`;
  }
  challenges() {
    return this.active().map(c => {
      const n = this.data.count[c.id] ?? 0;
      return `<div class="challenge"><span>${c.text}</span><b>${n >= 1000 ? Math.floor(n / 1000) + 'k' : Math.floor(n)} / ${c.goal >= 1000 ? c.goal / 1000 + 'k' : c.goal}</b><div class="bar"><i style="transform: scaleX(${(n / c.goal).toFixed(3)})"></i></div></div>`;
    }).join('') || '<p>You have done them all. Respect!</p>';
  }
  paints() {
    const css = (hex) => '#' + hex.toString(16).padStart(6, '0');
    return PAINTS.map(p => {
      const open = this.has(p), look = p.main ? `linear-gradient(135deg, ${css(p.main)} 50%, ${css(p.second)} 50%)` : 'linear-gradient(135deg, #ff8a2e 33%, #4aa4ff 33% 66%, #ffd02e 66%)';
      return `<button type="button" data-paint="${p.id}" ${open ? '' : 'disabled'} aria-pressed="${this.paint === p}"><i style="background: ${look}"></i>${p.label}<small>${open ? '&nbsp;' : p.boss ? 'Beat DJ Rigor' : `Level ${p.level}`}</small></button>`;
    }).join('');
  }
  // For the end of a match.
  summary() {
    const { xp, levels, done } = this.gained;
    return `<p><b>+${xp} XP</b>${levels ? ` &middot; ${levels > 1 ? `${levels} levels up` : 'Level up'}!` : ''}${done.map(c => ` &middot; ${c.text} &#10003;`).join('')}</p>${this.bar()}`;
  }
}
