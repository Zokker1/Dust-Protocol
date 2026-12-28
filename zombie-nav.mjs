// Zombie pathfinding for the server. The arena is a 20u grid with two layers: the ground,
// and the outpost's staircase + upper floor. Each target gets a distance field that every
// zombie chasing it can follow, so the horde walks around walls, through doorways and up
// the stairs instead of piling up against whatever is between it and the player.
const CELL = 20, X0 = -1600, Z0 = -1200, W = 160, H = 120, N = W * H;
const BODY = 20;             // zombie radius, as used when pushing them out of walls
const SIGHT_PAD = 15;        // slightly less, so someone hugging a wall can still be reached
const LIMIT_X = 1540, LIMIT_Z = 1140;
const LINK_MIN_Z = 980;      // the staircase is entered from the side at its lowest steps
const REFRESH_MS = 200;
const LOOKAHEAD = 14;        // cells to look down the path when cutting corners

const inside = (x, z, r, pad = 0) => x > r.x1 - pad && x < r.x2 + pad && z > r.z1 - pad && z < r.z2 + pad;
const cellX = (i) => X0 + (i % W + 0.5) * CELL;
const cellZ = (i) => Z0 + (((i % N) / W | 0) + 0.5) * CELL;

// Does the segment a→b cross rect r grown by pad?
function crosses(a, b, r, pad) {
  let t0 = 0, t1 = 1;
  for (const [o, d, lo, hi] of [[a.x, b.x - a.x, r.x1 - pad, r.x2 + pad], [a.z, b.z - a.z, r.z1 - pad, r.z2 + pad]]) {
    if (Math.abs(d) < 1e-9) { if (o <= lo || o >= hi) return false; continue; }
    const u = (lo - o) / d, v = (hi - o) / d;
    t0 = Math.max(t0, Math.min(u, v));
    t1 = Math.min(t1, Math.max(u, v));
    if (t0 >= t1) return false;
  }
  return true;
}

export function createZombieNav({ walls, containers, slabs, stair }) {
  const ramp = { x1: stair.x1, x2: stair.x2, z1: stair.zTop, z2: stair.zBot };
  const outpost = {
    x1: Math.min(...slabs.map(s => s.x1)), x2: Math.max(...slabs.map(s => s.x2)),
    z1: Math.min(...slabs.map(s => s.z1)), z2: Math.max(...slabs.map(s => s.z2)),
  };
  const lower = walls.filter(w => w.yMin < 60);
  const upper = walls.filter(w => w.yMin >= 60);
  // The hole in the upper floor around the staircase.
  const hole = [
    { x1: 140, z1: 845, x2: ramp.x1, z2: outpost.z2 },
    { x1: ramp.x2, z1: 845, x2: outpost.x2, z2: outpost.z2 },
    { x1: ramp.x1, z1: ramp.z2, x2: ramp.x2, z2: outpost.z2 },
  ];

  // 1 = on the outpost stairs or upper floor, 0 = anywhere else.
  function layerOf(e) {
    if (inside(e.x, e.z, ramp)) return 1;
    return e.y >= 150 && inside(e.x, e.z, outpost, BODY) ? 1 : 0;
  }

  function buildOpen(withContainers) {
    const open = new Uint8Array(N * 2);
    for (let i = 0; i < N; i++) {
      const x = cellX(i), z = cellZ(i);
      if (Math.abs(x) > LIMIT_X || Math.abs(z) > LIMIT_Z) continue;
      open[i] = !inside(x, z, ramp) && !lower.some(w => inside(x, z, w, BODY)) &&
        !(withContainers && containers.some(c => inside(x, z, c, BODY)));
      open[i + N] = inside(x, z, ramp)
        ? !lower.some(w => inside(x, z, w, BODY))
        : slabs.some(s => inside(x, z, s)) && !upper.some(w => inside(x, z, w, BODY));
    }
    return open;
  }
  const grids = [buildOpen(false), buildOpen(true)];

  function forNeighbours(open, i, fn) {
    const layer = i >= N ? N : 0, c = i - layer, cx = c % W, cz = c / W | 0;
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dz) continue;
        const nx = cx + dx, nz = cz + dz;
        if (nx < 0 || nz < 0 || nx >= W || nz >= H) continue;
        const n = nz * W + nx + layer;
        if (open[n]) {
          if (!dx || !dz) fn(n, 10);
          else if (open[cz * W + nx + layer] && open[nz * W + cx + layer]) fn(n, 14);
        }
        // Step between the ground and the foot of the stairs.
        if (!dz && cellZ(i) > LINK_MIN_Z) {
          const other = nz * W + nx + (layer ? 0 : N);
          const rampCell = layer ? c : other - N;
          if (open[other] && inside(cellX(rampCell), cellZ(rampCell), ramp)) fn(other, 10);
        }
      }
    }
  }

  // Nearest walkable cell to an entity (players stand closer to walls than zombies can).
  function cellOf(open, e) {
    const layer = layerOf(e) ? N : 0;
    const cx = Math.floor((e.x - X0) / CELL), cz = Math.floor((e.z - Z0) / CELL);
    let best = -1, bestD = Infinity;
    for (let r = 0; r <= 8 && best < 0; r++) {
      for (let z = Math.max(0, cz - r); z <= Math.min(H - 1, cz + r); z++) {
        for (let x = Math.max(0, cx - r); x <= Math.min(W - 1, cx + r); x++) {
          const i = z * W + x + layer;
          if (!open[i]) continue;
          const d = Math.hypot(cellX(i) - e.x, cellZ(i) - e.z);
          if (d < bestD) { bestD = d; best = i; }
        }
      }
    }
    return best;
  }

  function distanceField(open, seed) {
    const dist = new Int32Array(N * 2).fill(-1);
    const buckets = Array.from({ length: 15 }, () => []); // Dial's algorithm: costs are 10 and 14
    const done = new Uint8Array(N * 2);
    dist[seed] = 0;
    buckets[0].push(seed);
    for (let d = 0, idle = 0; idle < 15; d++) {
      const b = buckets[d % 15];
      if (!b.length) { idle++; continue; }
      idle = 0;
      for (const i of b) {
        if (done[i] || dist[i] !== d) continue;
        done[i] = 1;
        forNeighbours(open, i, (n, cost) => {
          if (done[n] || (dist[n] >= 0 && dist[n] <= d + cost)) return;
          dist[n] = d + cost;
          buckets[(d + cost) % 15].push(n);
        });
      }
      b.length = 0;
    }
    return dist;
  }

  const fields = new WeakMap(); // target -> { seed, open, dist, at }
  function fieldFor(target, open) {
    const now = Date.now();
    let f = fields.get(target);
    if (f && f.open === open && now - f.at < REFRESH_MS) return f.dist;
    const seed = cellOf(open, target);
    if (!f || f.open !== open || f.seed !== seed) f = { seed, open, dist: seed < 0 ? null : distanceField(open, seed) };
    f.at = now;
    fields.set(target, f);
    return f.dist;
  }

  // Is the straight line between two entities free of walls (and of gaps, upstairs)?
  function clearLine(a, b, avoidContainers) {
    const layer = layerOf(a);
    if (layer !== layerOf(b)) return false;
    if (layer) return !upper.some(w => crosses(a, b, w, SIGHT_PAD)) && !hole.some(h => crosses(a, b, h, 0));
    return !lower.some(w => crosses(a, b, w, SIGHT_PAD)) && !crosses(a, b, ramp, 0) &&
      !(avoidContainers && containers.some(c => crosses(a, b, c, SIGHT_PAD)));
  }

  // Next point to walk to on the way to the target, or null if there is no route.
  function nextPoint(z, target, avoidContainers) {
    const open = grids[avoidContainers ? 1 : 0];
    const dist = fieldFor(target, open);
    let i = dist ? cellOf(open, z) : -1;
    if (i < 0 || dist[i] < 0) return null;
    const layer = i >= N;
    let point = { x: cellX(i), z: cellZ(i) };
    for (let step = 0; step < LOOKAHEAD && dist[i] > 0; step++) {
      let next = i;
      forNeighbours(open, i, (n) => { if (dist[n] >= 0 && dist[n] < dist[next]) next = n; });
      if (next === i) break;
      i = next;
      const p = { x: cellX(i), z: cellZ(i), y: layer ? 200 : 0 };
      if ((i >= N) !== layer) return step === 0 ? p : point; // walk right up to the stairs first
      if (step > 0 && !clearLine(z, p, avoidContainers)) break;
      point = p;
    }
    return point;
  }

  return { layerOf, clearLine, nextPoint };
}
