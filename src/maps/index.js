// The maps of the game, for the client and the server.
import dustette from './dustette.js';
import funfair from './funfair.js';

export const MAPS = { dustette, funfair };
export const MAP_IDS = Object.keys(MAPS);

// The map asked for, or a random one. `variant` picks the second layout, if the map has one.
export function pickMap(wanted) {
  const id = Object.hasOwn(MAPS, wanted) ? wanted : MAP_IDS[Math.floor(Math.random() * MAP_IDS.length)];
  return { id, variant: MAPS[id].extras.length > 0 && Math.random() < 0.5 };
}
