// Power-ups: the ones lying on the map in deathmatch, and the ones zombies drop. Shared by the
// client and the server. Plain data — no THREE/DOM imports.

// Map pick-ups (where they lie is in maps/). `respawn` is how long the spot stays empty, `dur` how long the effect lasts.
export const PICKUPS = {
  health: { label: '+50 HEALTH', respawn: 18, amount: 50 },
  armor: { label: 'FULL ARMOR', respawn: 24 },
  speed: { label: 'SPEED BOOST', respawn: 40, dur: 12 },
  damage: { label: 'DOUBLE DAMAGE', respawn: 55, dur: 10 },
};
export const PICKUP_RADIUS = 46;
export const SPEED_MUL = 1.3, DAMAGE_MUL = 2;

// Zombie drops. `squad`: the effect is for everyone, otherwise for whoever picks it up.
export const DROPS = {
  ammo: { label: '+ AMMO', weight: 15 },
  health: { label: '+50 HEALTH', weight: 4, amount: 50 },
  maxammo: { label: 'MAX AMMO', weight: 0.8, squad: true },
  insta: { label: 'INSTA-KILL', weight: 1.2, squad: true, dur: 18 },
  double: { label: 'DOUBLE POINTS', weight: 1.4, squad: true, dur: 25 },
  nuke: { label: 'KA-BOOM!', weight: 0.8, squad: true, points: 400 },
};
export const DROP_CHANCE = 0.25;

export function pickDrop(rng = Math.random) {
  const kinds = Object.keys(DROPS);
  let r = rng() * kinds.reduce((sum, k) => sum + DROPS[k].weight, 0);
  for (const k of kinds) { r -= DROPS[k].weight; if (r <= 0) return k; }
  return 'ammo';
}
