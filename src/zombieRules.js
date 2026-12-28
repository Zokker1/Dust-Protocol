// The numbers behind Zombie Co-op: the infected, how they toughen up round by round, the kinds of
// rounds, and what money buys. Shared by the client and the server. Plain data — no THREE/DOM.

// hp / hpRound: health in round 1, and what every further round adds.
// speed / top:  pace in round 1, and the pace they have worked up to by round FULL_PACE.
// windup:       time between raising the arms and the blow landing. Step away and it misses.
export const ZOMBIES = {
  shambler: { label: 'Shambler', hp: 62, hpRound: 12, speed: 98, top: 188, damage: 16, range: 62, cd: 1.0, windup: 0.4, score: 10 },
  runner: { label: 'Runner', hp: 44, hpRound: 8, speed: 145, top: 226, damage: 10, range: 58, cd: 0.7, windup: 0.28, score: 15 },
  brute: { label: 'Brute', hp: 230, hpRound: 32, speed: 74, top: 136, damage: 32, range: 78, cd: 1.5, windup: 0.55, score: 35 },
  spitter: { label: 'Spitter', hp: 80, hpRound: 12, speed: 90, top: 145, damage: 24, range: 640, cd: 3.0, windup: 0.5, score: 25 },
  stalker: { label: 'Stalker', hp: 44, hpRound: 8, speed: 165, top: 228, damage: 12, range: 56, cd: 0.7, windup: 0.28, score: 20 },
  bomber: { label: 'Bomber', hp: 60, hpRound: 10, speed: 126, top: 196, damage: 60, range: 66, cd: 0.9, windup: 0.45, score: 22 },
  summoner: { label: 'Necromancer', hp: 240, hpRound: 34, speed: 72, top: 112, damage: 20, range: 600, cd: 3.4, windup: 0.6, score: 45 },
  titan: { label: 'Titan', hp: 1900, hpRound: 0, speed: 118, top: 165, damage: 42, range: 150, cd: 2.2, windup: 0.85, score: 250 },
  boss: { label: 'DJ Rigor', hp: 8200, hpRound: 0, speed: 96, top: 128, damage: 30, range: 0, cd: 9, windup: 0.5, score: 600 },
  speaker: { label: 'Speaker', hp: 720, hpRound: 0, speed: 0, top: 0, damage: 0, range: 0, cd: 9, windup: 0, score: 60 },
};
const FULL_PACE = 14;        // round by which they run as fast as they ever will
const HARDENING = 1.08;      // from round 10 on, health grows by this factor per round

export const DIFFICULTIES = {
  easy: { label: 'Easy', blurb: 'Start with the AK. Slower, weaker infected.', hp: 0.8, boss: 0.55, damage: 0.65, speed: 0.9, count: 0.85, cash: 800, armor: 100, guns: ['usp', 'ak'] },
  normal: { label: 'Normal', blurb: 'Start with a pistol and money for the first gun.', hp: 1, damage: 1, speed: 1, count: 1, cash: 1200, armor: 100, guns: ['usp'] },
  hard: { label: 'Hard', blurb: 'More of them, faster and tougher. Bring friends.', hp: 1.2, damage: 1.3, speed: 1.05, count: 1.2, cash: 1000, armor: 50, guns: ['usp'] },
};
export const DEFAULT_DIFFICULTY = 'normal';

export function zombieHealth(type, round, squad = 1) {
  const z = ZOMBIES[type];
  if (type === 'boss' || type === 'speaker') return z.hp * (round / 10) ** 1.35 * (1 + 0.6 * (squad - 1));
  if (type === 'titan') return z.hp * (round / 5) ** 1.3 * (1 + 0.6 * (squad - 1));
  return (z.hp + z.hpRound * (Math.min(round, 10) - 1)) * HARDENING ** Math.max(0, round - 10) * (1 + 0.1 * (squad - 1));
}
export function zombiePace(type, round) {
  const z = ZOMBIES[type];
  return z.speed + (z.top - z.speed) * Math.min(1, (round - 1) / (FULL_PACE - 1));
}
// The first rounds, fought with a pistol, forgive more.
export const zombieDamage = (type, round) => ZOMBIES[type].damage * (round < 5 ? 0.6 + 0.12 * (round - 1) : 1.08 + 0.035 * Math.min(round - 5, 12));

// Every tenth round is the boss's, every other fifth a Titan's, and two rounds before that comes a
// pack of runners.
export const ROUND_KINDS = {
  normal: { title: null },
  rush: { title: 'RUNNER RUSH!', count: 0.9, hp: 0.8, pace: 1.06, spawn: 0.6 },
  titan: { title: 'TITAN!', count: 0.55 },
  boss: { title: 'DJ RIGOR!', count: 0.3, spawn: 2.2 },
};
export const roundKind = (round) => (round % 10 === 0 ? 'boss' : round % 5 === 0 ? 'titan' : round % 5 === 3 ? 'rush' : 'normal');
export const titansIn = (round) => (roundKind(round) === 'titan' ? Math.min(3, Math.ceil(round / 10)) : 0);

// DJ Rigor's numbers, in seconds and units; what he does with them is in host/boss.js.
export const BOSS = {
  BEAT: 0.47,                                      // 128 beats per minute
  RING_SPEED: 430, RING_REACH: 1150, RING_JUMP: 12, // feet higher than this clear a ring
  SPOT_RADIUS: 115, SPOT_TIME: 1.15,
  STUN: 4, STUN_DAMAGE: 1.5,                       // once his speakers are gone
};

// Most rounds come in waves, each bigger than the one before, with a moment to breathe between them.
export const WAVE_REST = 4;
export function wavesOf(round, count) {
  const kind = roundKind(round), n = kind === 'rush' || kind === 'boss' || round < 3 ? 1 : kind === 'titan' || round < 8 ? 2 : 3;
  const share = [1, 1.3, 1.6].slice(0, n), sum = share.reduce((a, b) => a + b, 0), waves = share.map(s => Math.floor(count * s / sum));
  waves[n - 1] += count - waves.reduce((a, b) => a + b, 0);
  return waves;
}

export function roundSize(round, squad = 1) {
  const n = (5 + 2.6 * round + 0.24 * round * round) * (ROUND_KINDS[roundKind(round)].count ?? 1);
  return Math.min(110, n * (1 + 0.4 * (squad - 1)));
}
// Seconds between two arrivals, and how many can be about at once.
export const spawnGap = (round) => Math.max(0.28, 1.25 - 0.09 * round) * (ROUND_KINDS[roundKind(round)].spawn ?? 1);
export const crowdLimit = (round, squad = 1) => Math.min(36, 3 + 2.4 * round + 3 * (squad - 1));

// How often each kind turns up: the round it first appears, its weight then and what every round
// adds to that, up to `most` or down to `least`. `limit(round)`: how many of them there may be at once.
const MIX = {
  shambler: { from: 1, weight: 10, grow: -0.35, least: 4.5 },
  runner: { from: 2, weight: 1.5, grow: 0.4, most: 5 },
  spitter: { from: 4, weight: 1.0, grow: 0.12, most: 2, limit: (r) => 1 + Math.floor(r / 4) },
  stalker: { from: 6, weight: 1.2, grow: 0.1, most: 2 },
  bomber: { from: 6, weight: 1.0, grow: 0.15, most: 2.2 },
  brute: { from: 7, weight: 0.8, grow: 0.15, most: 2.4, limit: (r) => 1 + Math.floor(r / 4) },
  summoner: { from: 9, weight: 0.5, grow: 0.06, most: 1, limit: (r) => (r < 14 ? 1 : 2) },
};
const RUSH = { runner: 8, stalker: (r) => (r < 8 ? 0 : 2) };

// alive(type): how many of that kind there are now.
export function pickZombie(round, alive, rng = Math.random) {
  const rush = roundKind(round) === 'rush', odds = [];
  for (const [type, m] of Object.entries(MIX)) {
    let w = 0;
    if (rush) w = typeof RUSH[type] === 'function' ? RUSH[type](round) : RUSH[type] ?? 0;
    else if (round >= m.from && !(m.limit && alive(type) >= m.limit(round))) {
      const w0 = m.weight + m.grow * (round - m.from);
      w = m.grow < 0 ? Math.max(m.least, w0) : Math.min(m.most, w0);
    }
    odds.push([type, w]);
  }
  let roll = rng() * odds.reduce((n, o) => n + o[1], 0);
  for (const [type, w] of odds) if ((roll -= w) < 0) return type;
  return rush ? 'runner' : 'shambler';
}

// ---------------- money ----------------
export const CASH = { hit: 6, killMul: 2.5, headshot: 1.5, titan: 1000, boss: 2500, repair: 10, repairStep: 20, repairMax: 200 };

// Paid out when a round is over. `test` gets the player's figures for the round (see stats() in
// host/zombieGame.js); the first one is for everybody who is still on their feet.
export const BONUSES = [
  { label: 'ROUND CLEAR', cash: (r) => 100 + 20 * r.round, test: () => true },
  { label: 'UNTOUCHED', cash: () => 400, test: (r) => r.taken < 1 && r.kills > 0 },
  { label: 'HEADHUNTER', cash: () => 300, test: (r) => r.kills >= 5 && r.heads >= r.kills * 0.4 },
  { label: 'SHARPSHOOTER', cash: () => 200, test: (r) => r.shots >= 15 && r.hits >= r.shots * 0.75 },
  { label: 'QUICK WORK', cash: () => 250, test: (r) => r.time < r.par },
];

// Perks last the whole match; Second Wind is used up when it saves you.
export const PERKS = {
  vigor: { label: 'IRON HEART', text: '+50 max health', maxHp: 150 },
  hands: { label: 'QUICK HANDS', text: 'reload in half the time', reload: 0.55 },
  legs: { label: 'LIGHT FEET', text: 'run 12% faster', speed: 1.12 },
  wind: { label: 'SECOND WIND', text: 'get back up once on your own' },
};
// What the forge does to a gun, level by level.
export const FORGE = [
  { price: 2000, damage: 1.6 },
  { price: 4500, damage: 2.5 },
  { price: 9000, damage: 4 },
];
export const forgeDamage = (level) => (level > 0 ? FORGE[level - 1].damage : 1);

// What the stations sell. Guns also have a `refill` price, for ammo when you already own one.
export const SHOP = {
  deagle: { kind: 'gun', label: 'Desert Eagle', price: 600, refill: 200 },
  nova: { kind: 'gun', label: 'Nova', price: 900, refill: 300 },
  mp9: { kind: 'gun', label: 'MP9', price: 1100, refill: 350 },
  ak: { kind: 'gun', label: 'AK-47', price: 1700, refill: 550 },
  m4: { kind: 'gun', label: 'M4A4', price: 2000, refill: 600 },
  awp: { kind: 'gun', label: 'AWP', price: 3000, refill: 900 },
  m249: { kind: 'gun', label: 'M249', price: 4500, refill: 1400 },
  sawed: { kind: 'gun', label: 'Sawed-Off', price: 1300, refill: 400 },
  p90: { kind: 'gun', label: 'P90', price: 2400, refill: 700 },
  armor: { kind: 'armor', label: 'Kevlar + Helmet', price: 800 },
  box: { kind: 'box', label: 'Mystery Box', price: 1000 },
  forge: { kind: 'forge', label: 'Weapon Forge' },
  vigor: { kind: 'perk', label: 'Iron Heart: +50 health', price: 2500 },
  hands: { kind: 'perk', label: 'Quick Hands: fast reload', price: 2000 },
  legs: { kind: 'perk', label: 'Light Feet: run faster', price: 1500 },
  wind: { kind: 'perk', label: 'Second Wind: get up once', price: 1500 },
};
// The Thumper and the Zapper come out of the box only, the Bass Cannon only from DJ Rigor.
export const BOX_POOL = ['ak', 'm4', 'awp', 'nova', 'deagle', 'mp9', 'm249', 'sawed', 'p90', 'thumper', 'thumper', 'zapper', 'zapper'];
export const TROPHY = 'bass';
export const SHOP_RADIUS = 105;      // how close (x/z) you must stand
export const SHOP_Y_TOLERANCE = 110; // and roughly on the same floor

// Ammo is not free any more: but guns carry more of it, every round brings a magazine,
// and an ammo drop two for the gun in hand.
export const ROUND_MAGS = 1, DROP_MAGS = 2;
export const spareAmmo = (id, usual) => usual * (id === 'usp' ? 4 : 2);

// ---------------- barricades ----------------
export const BARRICADE_HP = 200;
export const BARRICADE_RADIUS = 90;  // how close to repair, and how close zombies tear at it

// ---------------- staying alive ----------------
export const REGEN = { after: 4, rate: 20 };       // health comes back once you have been left alone this long
export const WIND_TIME = 3.2;                      // lying down before Second Wind gets you up
export const ACID = { radius: 74, pool: 2.6, dps: 14 }; // where a glob lands it splashes and leaves a puddle
