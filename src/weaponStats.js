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
};

// Damage multipliers per hitbox.
export const PLAYER_PART_MULT = { head: 4, torso: 1, arm: 1, leg: 0.75 };
export const ZOMBIE_PART_MULT = { head: 1.65, torso: 1, arm: 0.8, leg: 0.72 };
export const MELEE_HEAD_MULT = { player: 1.5, zombie: 1.65 };

export const GRENADE_LOADOUT = { frag: 2, molotov: 1 };

export function bulletDamage(stats, partMult, dist) {
  return stats.dmg * partMult * Math.pow(stats.rangeMod, dist / 500);
}
