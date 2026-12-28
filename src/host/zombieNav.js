// How zombies get around, worked out from the solids of a map (see maps). The map becomes a
// 20u grid with a node on every surface a zombie can stand on, so stairs, upper floors, crates and
// containers need no special care. Each target gets a distance field that every zombie chasing it
// can follow: the horde walks around walls, through doorways and up the stairs instead of piling
// up against whatever is between it and the player.
import { BOUNDS } from '../maps/builder.js';

const CELL = 20, X0 = BOUNDS.x1, Z0 = BOUNDS.z1, W = (BOUNDS.x2 - X0) / CELL, H = (BOUNDS.z2 - Z0) / CELL;
const BODY = 20;             // radius kept clear of walls
const TALL = 60;             // headroom a zombie needs
const SIGHT_PAD = 15;        // slightly less than BODY, so someone hugging a wall can still be reached
const EDGE = 60;             // distance kept from the wall around the map
const STEP = 20;             // walked up without noticing
export const CLIMB = 80;     // pulls itself up onto this in one go
export const HIGH_CLIMB = 130; // and onto this when the way leads there (containers)
const REFRESH_MS = 220;
const LOOKAHEAD = 14;        // nodes to look down the path when cutting corners

const inside = (x, z, r, pad = 0) => x > r.x1 - pad && x < r.x2 + pad && z > r.z1 - pad && z < r.z2 + pad;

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

export function createZombieNav(solids) {
  const boxes = solids.filter(s => s.y1 > 0); // everything but the ground
  // Boxes by 200u tile, so that a question about one spot only has to look at what is near it.
  const TILE = 200, TW = Math.ceil((BOUNDS.x2 - X0) / TILE) + 2, near = [];
  const tileOf = (x, z) => (Math.floor((z - Z0) / TILE) + 1) * TW + Math.floor((x - X0) / TILE) + 1;
  for (let j = -1; j <= (BOUNDS.z2 - Z0) / TILE; j++) for (let i = -1; i < TW - 1; i++) {
    const t = { x1: X0 + i * TILE, z1: Z0 + j * TILE, x2: X0 + (i + 1) * TILE, z2: Z0 + (j + 1) * TILE };
    near[(j + 1) * TW + i + 1] = boxes.filter(b => b.x1 < t.x2 + 60 && b.x2 > t.x1 - 60 && b.z1 < t.z2 + 60 && b.z2 > t.z1 - 60);
  }
  const boxesNear = (x, z) => near[tileOf(x, z)] ?? boxes;

  // The highest surface under (x, z) that something at height y can stand on.
  function floorAt(x, z, y, climb = CLIMB) {
    let best = 0;
    for (const b of boxesNear(x, z)) if (b.y1 > best && b.y1 <= y + climb && inside(x, z, b, 0.01)) best = b.y1;
    return best;
  }

  // Slide an entity out of the walls at its height. Whatever it can climb is no wall.
  function pushOut(e, climb = CLIMB, r = BODY) {
    for (const b of boxesNear(e.x, e.z)) if (b.y0 < e.y + TALL && b.y1 > e.y + climb) pushFrom(e, b, r);
  }
  function pushFrom(e, b, r = BODY) {
    if (!inside(e.x, e.z, b, r)) return;
    const w = e.x - (b.x1 - r), ea = b.x2 + r - e.x, n = e.z - (b.z1 - r), s = b.z2 + r - e.z, m = Math.min(w, ea, n, s);
    if (m === w) e.x = b.x1 - r; else if (m === ea) e.x = b.x2 + r; else if (m === n) e.z = b.z1 - r; else e.z = b.z2 + r;
  }

  // ---- nodes ----
  const nx = [], nz = [], ny = [], first = new Int32Array(W * H + 1);
  for (let c = 0; c < W * H; c++) {
    first[c] = nx.length;
    const x = X0 + (c % W + 0.5) * CELL, z = Z0 + ((c / W | 0) + 0.5) * CELL;
    if (x < X0 + EDGE || x > BOUNDS.x2 - EDGE || z < Z0 + EDGE || z > BOUNDS.z2 - EDGE) continue;
    const here = boxesNear(x, z).filter(b => inside(x, z, b, BODY));
    const tops = [0, ...here.filter(b => inside(x, z, b, 0.01)).map(b => b.y1)].sort((a, b) => a - b);
    let last = -1;
    for (const y of tops) {
      if (y - last < 1) continue;
      if (here.some(b => b.y0 < y + TALL && (b.y1 > y + CLIMB || (b.y1 > y + 1 && inside(x, z, b))))) continue;
      nx.push(x); nz.push(z); ny.push(y);
      last = y;
    }
  }
  const N = first[W * H] = nx.length;

  // ---- links: 8 ways, where `to` can be reached from `from` by walking, climbing or dropping ----
  const links = []; // [from, to, cost]
  const nodesAt = (cx, cz) => (cx < 0 || cz < 0 || cx >= W || cz >= H ? [0, 0] : [first[cz * W + cx], first[cz * W + cx + 1]]);
  const flat = (cx, cz, y) => { const [a, b] = nodesAt(cx, cz); for (let i = a; i < b; i++) if (Math.abs(ny[i] - y) <= STEP) return true; return false; };
  for (let cz = 0; cz < H; cz++) for (let cx = 0; cx < W; cx++) {
    const [a, b] = nodesAt(cx, cz);
    for (let i = a; i < b; i++) for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dz) continue;
      const [c, d] = nodesAt(cx + dx, cz + dz);
      for (let j = c; j < d; j++) {
        const up = ny[j] - ny[i];
        if (up > HIGH_CLIMB) continue;
        if (dx && dz && (Math.abs(up) > STEP || !flat(cx + dx, cz, ny[i]) || !flat(cx, cz + dz, ny[i]))) continue; // no cutting corners
        // Room to get over the edge? (not through a floor above)
        if (up < -STEP && boxesNear(nx[j], nz[j]).some(o => o.y1 > ny[j] + 1 && o.y0 < ny[i] + TALL && inside(nx[j], nz[j], o))) continue;
        if (up > STEP && boxesNear(nx[i], nz[i]).some(o => o.y1 > ny[i] + 1 && o.y0 < ny[j] + TALL && inside(nx[i], nz[i], o))) continue;
        links.push([i, j, (dx && dz ? 14 : 10) + (up > CLIMB ? 130 : up > STEP ? 15 : up < -STEP ? 6 : 0)]);
      }
    }
  }
  // Links out of and into each node, packed into flat arrays.
  function pack(key) {
    const start = new Int32Array(N + 1), other = new Int32Array(links.length), cost = new Uint8Array(links.length);
    for (const l of links) start[l[key] + 1]++;
    for (let i = 0; i < N; i++) start[i + 1] += start[i];
    const at = start.slice();
    for (const l of links) { const k = at[l[key]]++; other[k] = l[1 - key]; cost[k] = l[2]; }
    return { start, other, cost };
  }
  const out = pack(0), into = pack(1);

  // The node an entity is standing on, or the closest one it could step to (players stand closer
  // to walls than zombies can, and spend time in the air).
  function nodeOf(e) {
    const cx = Math.floor((e.x - X0) / CELL), cz = Math.floor((e.z - Z0) / CELL);
    let best = -1, bestD = Infinity;
    for (let r = 0; r <= 8; r++) {
      if (best >= 0 && bestD < (r - 1) * CELL) break;
      for (let z = cz - r; z <= cz + r; z++) for (let x = cx - r; x <= cx + r; x++) {
        if (Math.max(Math.abs(x - cx), Math.abs(z - cz)) !== r) continue;
        const [a, b] = nodesAt(x, z);
        for (let i = a; i < b; i++) {
          const dy = ny[i] - e.y, d = Math.hypot(nx[i] - e.x, nz[i] - e.z) + (dy > 25 ? 60 + dy * 3 : dy < -5 ? -dy * 0.8 : 0);
          if (d < bestD) { bestD = d; best = i; }
        }
      }
    }
    return best;
  }

  const SPAN = 256; // costs are below this, so that many buckets are enough (Dial's algorithm)
  function distanceField(seed) {
    const dist = new Int32Array(N).fill(-1), done = new Uint8Array(N);
    const buckets = Array.from({ length: SPAN }, () => []);
    dist[seed] = 0;
    buckets[0].push(seed);
    for (let d = 0, idle = 0; idle < SPAN; d++) {
      const b = buckets[d % SPAN];
      if (!b.length) { idle++; continue; }
      idle = 0;
      for (let k = 0; k < b.length; k++) {
        const i = b[k];
        if (done[i] || dist[i] !== d) continue;
        done[i] = 1;
        for (let l = into.start[i]; l < into.start[i + 1]; l++) {
          const n = into.other[l], v = d + into.cost[l];
          if (done[n] || (dist[n] >= 0 && dist[n] <= v)) continue;
          dist[n] = v;
          buckets[v % SPAN].push(n);
        }
      }
      b.length = 0;
    }
    return dist;
  }

  const fields = new WeakMap(); // target -> { seed, dist, at }
  function fieldFor(target) {
    const now = Date.now(), f = fields.get(target);
    if (f && now - f.at < REFRESH_MS) return f.dist;
    const seed = nodeOf(target);
    const next = f?.seed === seed ? f : { seed, dist: seed < 0 ? null : distanceField(seed) };
    next.at = now;
    fields.set(target, next);
    return next.dist;
  }

  // Can a zombie walk straight from a to b? Not through walls, nor over a gap in an upper floor.
  function clearLine(a, b) {
    if (Math.abs(a.y - b.y) > CLIMB) return false;
    const lo = Math.min(a.y, b.y), hi = Math.max(a.y, b.y);
    for (const o of boxes) if (o.y0 < hi + TALL && o.y1 > lo + CLIMB && crosses(a, b, o, SIGHT_PAD)) return false; // the same boxes that pushOut stops at
    const len = Math.hypot(b.x - a.x, b.z - a.z), n = Math.ceil(len / 24);
    if (hi > STEP * 2) {
      let y = a.y;
      for (let i = 1; i < n; i++) {
        const f = floorAt(a.x + (b.x - a.x) * i / n, a.z + (b.z - a.z) * i / n, y);
        if (y - f > CLIMB) return false;
        y = f;
      }
      if (Math.abs(b.y - y) > CLIMB) return false;
    }
    return true;
  }

  // Is there nothing solid between two points?
  function seen(ax, ay, az, bx, by, bz) {
    const dx = bx - ax, dy = by - ay, dz = bz - az;
    for (const o of boxes) {
      let t0 = 0, t1 = 1;
      const cut = (p, d, lo, hi) => {
        if (Math.abs(d) < 1e-9) return p > lo && p < hi;
        const u = (lo - p) / d, v = (hi - p) / d;
        t0 = Math.max(t0, Math.min(u, v)); t1 = Math.min(t1, Math.max(u, v));
        return t0 < t1;
      };
      if (cut(ax, dx, o.x1, o.x2) && cut(ay, dy, o.y0, o.y1) && cut(az, dz, o.z1, o.z2)) return false;
    }
    return true;
  }

  // Next point { x, y, z } to walk to on the way to the target, or null if there is no route.
  function nextPoint(z, target) {
    const dist = fieldFor(target);
    let i = dist ? nodeOf(z) : -1;
    if (i < 0 || dist[i] < 0) return null;
    let point = { x: nx[i], y: ny[i], z: nz[i] };
    for (let step = 0; step < LOOKAHEAD && dist[i] > 0; step++) {
      let next = -1, best = dist[i];
      for (let l = out.start[i]; l < out.start[i + 1]; l++) {
        const n = out.other[l], v = dist[n] < 0 ? Infinity : dist[n] + out.cost[l] * 0.001;
        if (v < best) { best = v; next = n; }
      }
      if (next < 0) break;
      const p = { x: nx[next], y: ny[next], z: nz[next] };
      if (Math.abs(p.y - ny[i]) > STEP) return step === 0 ? p : point; // go right up to a ledge first
      if (step > 0 && !clearLine(z, p)) break;
      point = p;
      i = next;
    }
    return point;
  }

  // Length of the way from an entity to the target, in units (Infinity if there is none).
  function travel(e, target) {
    const dist = fieldFor(target), i = dist ? nodeOf(e) : -1;
    return i < 0 || dist[i] < 0 ? Infinity : dist[i] * CELL / 10;
  }

  return { nodes: N, floorAt, pushOut, pushFrom, clearLine, seen, nextPoint, travel };
}
