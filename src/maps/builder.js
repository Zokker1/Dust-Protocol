// Lists everything solid on a map. The client builds the scene from the list, and the server uses
// the same list to walk zombies around, so the two can never disagree. Plain data — no THREE/DOM.
//
// World units are Source units: the player is 72u tall and walks up steps of 18u. North = -z.
// Every map fits the same ground: x -1600..1600, z -1200..1200.
export const BOUNDS = { x1: -1600, z1: -1200, x2: 1600, z2: 1200 };
export const WALL_T = 32, WALL_H = 256, PERIM_H = 320;

export class MapBuilder {
  constructor() {
    this.solids = []; // { shape, mat, color, x1, z1, x2, z2, y0, y1 }
    this.extras = []; // only there in the map's second layout
  }

  box(mat, x1, z1, x2, z2, y0, y1, more) {
    this.solids.push({ shape: 'box', mat, x1, z1, x2, z2, y0, y1, ...more });
  }
  wall(x1, z1, x2, z2, h = WALL_H, mat = 'plaster') { this.box(mat, x1, z1, x2, z2, 0, h); }

  // The ground and the wall around the whole map.
  ground(mat, wallMat, h = PERIM_H) {
    const { x1, z1, x2, z2 } = BOUNDS, t = WALL_T;
    this.box(mat, x1 - t, z1 - t, x2 + t, z2 + t, -t, 0);
    this.wall(x1 - t, z1 - t, x2 + t, z1, h, wallMat); // N
    this.wall(x1 - t, z2, x2 + t, z2 + t, h, wallMat); // S
    this.wall(x1 - t, z1 - t, x1, z2 + t, h, wallMat); // W
    this.wall(x2, z1 - t, x2 + t, z2 + t, h, wallMat); // E
  }

  _centred(shape, x, z, sx, sz, y, h, more) {
    this.solids.push({ shape, x1: x - sx / 2, z1: z - sz / 2, x2: x + sx / 2, z2: z + sz / 2, y0: y, y1: y + h, ...more });
  }
  crate(x, z, s = 56, y = 0) { this._centred('crate', x, z, s, s, y, s); }
  barrel(x, z, color, r = 22, h = 48) { this._centred('barrel', x, z, r * 2, r * 2, 0, h, { color }); }
  // Something with a look of its own, `sx` by `sz` across. What it looks like is up to the map's decor.
  prop(kind, x, z, sx, sz, h, more) { this._centred('prop', x, z, sx, sz, more?.y ?? 0, h, { kind, ...more }); }

  // A straight staircase of solid steps. `from`/`to` are the z (or, with axis 'x', the x) of its foot and its head.
  stairs(mat, a1, a2, from, to, top, steps, axis = 'z') {
    const run = (to - from) / steps, rise = top / steps;
    for (let k = 0; k < steps; k++) {
      const p = from + k * run, q = p + run, lo = Math.min(p, q), hi = Math.max(p, q);
      if (axis === 'z') this.box(mat, a1, lo, a2, hi, 0, (k + 1) * rise);
      else this.box(mat, lo, a1, hi, a2, 0, (k + 1) * rise);
    }
  }

  container(x1, z1, x2, z2, color, h = 112, list = this.extras) {
    list.push({ shape: 'container', color, x1, z1, x2, z2, y0: 0, y1: h });
  }
}
