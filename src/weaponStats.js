// Combat numbers shared by the client (weapons.js, bots) and the server, which uses them to
// work out damage itself instead of trusting the client. Plain data — no THREE/DOM imports.
export const WEAPON_STATS = {
  knife:  { melee: true, dmg: 40, heavyDmg: 65, rpm: 150, drawT: 0.3 },
  usp:    { dmg: 35,  rpm: 352, rangeMod: 0.82, armorPen: 0.5,   drawT: 0.4 },
  deagle: { dmg: 53,  rpm: 267, rangeMod: 0.86, armorPen: 0.93,  drawT: 0.4 },
  ak:     { dmg: 36,  rpm: 600, rangeMod: 0.98, armorPen: 0.775, drawT: 0.45 },
  m4:     { dmg: 33,  rpm: 666, rangeMod: 0.97, armorPen: 0.7,   drawT: 0.45 },
  nova:   { dmg: 22,  rpm: 68,  rangeMod: 0.52, armorPen: 0.5,   drawT: 0.5, pellets: 9 },
  awp:    { dmg: 115, rpm: 41,  rangeMod: 0.99, armorPen: 0.975, drawT: 1.0 },
  mp9:    { dmg: 26,  rpm: 857, rangeMod: 0.74, armorPen: 0.6,   drawT: 0.4 },
  m249:   { dmg: 32,  rpm: 750, rangeMod: 0.97, armorPen: 0.8,   drawT: 0.65 },
  p90:    { dmg: 25,  rpm: 857, rangeMod: 0.84, armorPen: 0.65,  drawT: 0.45 },
  sawed:  { dmg: 27,  rpm: 170, rangeMod: 0.4,  armorPen: 0.5,   drawT: 0.4, pellets: 14 },
  // Only against zombies. blast: what the shell it fires blows up; chain: how many more the bolt
  // jumps to, how far and how weakened; cone: everything in front, how far and how wide (cosine).
  thumper: { dmg: 170, rpm: 100, rangeMod: 1, armorPen: 0.5, drawT: 0.6, zombies: true, blast: 210 },
  zapper:  { dmg: 74, rpm: 220, rangeMod: 0.97, armorPen: 0.6, drawT: 0.5, zombies: true, chain: { jumps: 3, reach: 270, keep: 0.7 } },
  bass:    { dmg: 190, rpm: 66, rangeMod: 1, armorPen: 0.5, drawT: 0.6, zombies: true, cone: { reach: 640, cos: 0.86 } },
};

// Damage multipliers per hitbox.
export const PLAYER_PART_MULT = { head: 4, torso: 1, arm: 1, leg: 0.75 };
export const ZOMBIE_PART_MULT = { head: 2, torso: 1, arm: 0.8, leg: 0.72 };
export const MELEE_HEAD_MULT = { player: 1.5, zombie: 1.65 };

export const GRENADE_LOADOUT = { frag: 2, molotov: 1 };

export function bulletDamage(stats, partMult, dist) {
  return stats.dmg * partMult * Math.pow(stats.rangeMod, dist / 500);
}
