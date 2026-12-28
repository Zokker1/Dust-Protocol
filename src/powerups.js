// Power-ups: the ones lying on the map in deathmatch, and the ones zombies drop. Shared by the
// client and the server. Plain data — no THREE/DOM imports.

// Map pick-ups. `respawn` is how long the spot stays empty, `dur` how long the effect lasts.
export const PICKUPS = {
  health: { label: '+50 HEALTH', respawn: 18, amount: 50 },
  armor: { label: 'FULL ARMOR', respawn: 24 },
  speed: { label: 'SPEED BOOST', respawn: 40, dur: 12 },
  damage: { label: 'DOUBLE DAMAGE', respawn: 55, dur: 10 },
};
export const PICKUP_RADIUS = 46;
export const SPEED_MUL = 1.3, DAMAGE_MUL = 2;

// Clear of walls, crates and containers in both layouts.
export const PICKUP_SPOTS = [
  { id: 1, kind: 'damage', x: 0, y: 0, z: 0 },          // mid doors
  { id: 2, kind: 'damage', x: 36, y: 200, z: 720 },     // outpost balcony
  { id: 3, kind: 'speed', x: -925, y: 0, z: -420 },     // B tunnel
  { id: 4, kind: 'speed', x: 1300, y: 64, z: 110 },     // A platform
  { id: 5, kind: 'health', x: 0, y: 0, z: -720 },
  { id: 6, kind: 'health', x: 700, y: 0, z: 380 },
  { id: 7, kind: 'health', x: -1500, y: 0, z: 200 },
  { id: 8, kind: 'health', x: -620, y: 0, z: 280 },     // passage from the tunnel to mid
  { id: 9, kind: 'armor', x: -700, y: 0, z: 1000 },
  { id: 10, kind: 'armor', x: 720, y: 0, z: -820 },
  { id: 11, kind: 'armor', x: 1500, y: 0, z: -200 },
];

// Zombie drops. `squad`: the effect is for everyone, otherwise for whoever picks it up.
export const DROPS = {
  ammo: { label: '+ AMMO', weight: 22 },
  health: { label: '+50 HEALTH', weight: 5, amount: 50 },
  maxammo: { label: 'MAX AMMO', weight: 1.2, squad: true },
  insta: { label: 'INSTA-KILL', weight: 1.2, squad: true, dur: 18 },
  double: { label: 'DOUBLE POINTS', weight: 1.4, squad: true, dur: 25 },
  nuke: { label: 'KA-BOOM!', weight: 0.8, squad: true, points: 400 },
};
export const DROP_CHANCE = 0.31;

export function pickDrop(rng = Math.random) {
  const kinds = Object.keys(DROPS);
  let r = rng() * kinds.reduce((sum, k) => sum + DROPS[k].weight, 0);
  for (const k of kinds) { r -= DROPS[k].weight; if (r <= 0) return k; }
  return 'ammo';
}
