// Low-poly modelling helpers. Models are described as many small shapes, which are painted
// with vertex colours and merged so that a whole gun or character costs only a few draw calls.
import * as THREE from 'three';

const tmpColor = new THREE.Color();

// Give every vertex a colour: a hex number, or fn(x, y, z, out: THREE.Color).
export function paint(geo, color) {
  const pos = geo.attributes.position;
  const out = new Float32Array(pos.count * 3);
  if (typeof color !== 'function') tmpColor.set(color);
  for (let i = 0; i < pos.count; i++) {
    if (typeof color === 'function') color(pos.getX(i), pos.getY(i), pos.getZ(i), tmpColor);
    out[i * 3] = tmpColor.r; out[i * 3 + 1] = tmpColor.g; out[i * 3 + 2] = tmpColor.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(out, 3));
  return geo;
}

// Box with rounded edges.
export function roundBox(w, h, d, r = 0.2, seg = 1) {
  r = Math.min(r, w * 0.49, h * 0.49, d * 0.49);
  const n = seg * 2 + 1;
  const geo = new THREE.BoxGeometry(1, 1, 1, n, n, n);
  const pos = geo.attributes.position, nor = geo.attributes.normal;
  const half = 0.5 / n, inner = [w / 2 - r, h / 2 - r, d / 2 - r];
  const v = [0, 0, 0], s = [0, 0, 0];
  for (let i = 0; i < pos.count; i++) {
    v[0] = pos.getX(i); v[1] = pos.getY(i); v[2] = pos.getZ(i);
    let len = 0;
    for (let k = 0; k < 3; k++) {
      s[k] = Math.sign(v[k]);
      v[k] -= s[k] * half;
      if (Math.abs(v[k]) < 1e-6) v[k] = 0;
      len += v[k] * v[k];
    }
    len = Math.sqrt(len) || 1;
    for (let k = 0; k < 3; k++) v[k] /= len;
    nor.setXYZ(i, v[0], v[1], v[2]);
    pos.setXYZ(i, s[0] * inner[0] + v[0] * r, s[1] * inner[1] + v[1] * r, s[2] * inner[2] + v[2] * r);
  }
  return geo;
}

// Average the normals of vertices that share a position (hides the seams of a deformed box).
export function smoothNormals(geo) {
  geo.computeVertexNormals();
  const pos = geo.attributes.position, nor = geo.attributes.normal;
  const sums = new Map();
  const key = (i) => `${Math.round(pos.getX(i) * 50)},${Math.round(pos.getY(i) * 50)},${Math.round(pos.getZ(i) * 50)}`;
  for (let i = 0; i < pos.count; i++) {
    const k = key(i);
    let v = sums.get(k);
    if (!v) sums.set(k, v = new THREE.Vector3());
    v.x += nor.getX(i); v.y += nor.getY(i); v.z += nor.getZ(i);
  }
  for (const v of sums.values()) v.normalize();
  for (let i = 0; i < pos.count; i++) {
    const v = sums.get(key(i));
    nor.setXYZ(i, v.x, v.y, v.z);
  }
  return geo;
}

// A pillowy, slightly lumpy box for organic shapes. round: 0 = box, 1 = ellipsoid.
export function blob(w, h, d, { round = 0.5, seg = 5, lump = 0, taper = 1, seed = 1 } = {}) {
  const geo = new THREE.BoxGeometry(2, 2, 2, seg, seg, seg);
  const pos = geo.attributes.position;
  const p = new THREE.Vector3(), s = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    s.copy(p).normalize().multiplyScalar(1 + 0.12 * round);
    p.lerp(s, round);
    const k = 1 + (taper - 1) * (0.5 - p.y / 2); // width at the bottom relative to the top
    let x = p.x * w / 2 * k, y = p.y * h / 2, z = p.z * d / 2 * k;
    if (lump) {
      const n = Math.sin(x * 0.9 + seed) * Math.cos(y * 0.7 + seed * 2.3) + Math.sin(z * 0.8 + y * 0.5 + seed * 1.7);
      x += p.x * n * lump; y += p.y * n * lump * 0.6; z += p.z * n * lump;
    }
    pos.setXYZ(i, x, y, z);
  }
  return smoothNormals(geo);
}

// Cylinder between two points, optionally tapered, with rounded ends.
export function limb(a, b, ra, rb = ra, seg = 9, caps = true) {
  const va = new THREE.Vector3(...a), vb = new THREE.Vector3(...b);
  const dir = vb.clone().sub(va), len = dir.length();
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  const list = [new THREE.CylinderGeometry(rb, ra, len, seg, 1, caps)
    .applyQuaternion(q).translate(...va.clone().add(vb).multiplyScalar(0.5).toArray())];
  if (caps) {
    list.push(new THREE.SphereGeometry(ra, seg, 4).translate(...a), new THREE.SphereGeometry(rb, seg, 4).translate(...b));
  }
  return merge(list);
}

// Project texture coordinates from the dominant axis of each normal. `along` names the axis
// that the grain should follow (0 = x, 1 = y, 2 = z).
export function projectUVs(geo, unitsPerTile, along = 0, offset = 0) {
  const pos = geo.attributes.position, nor = geo.attributes.normal, uv = geo.attributes.uv;
  const p = [0, 0, 0];
  for (let i = 0; i < pos.count; i++) {
    const nx = Math.abs(nor.getX(i)), ny = Math.abs(nor.getY(i)), nz = Math.abs(nor.getZ(i));
    p[0] = pos.getX(i); p[1] = pos.getY(i); p[2] = pos.getZ(i);
    const axis = nx > ny && nx > nz ? 0 : ny > nz ? 1 : 2;
    let u = axis === 0 ? 2 : 0, v = axis === 1 ? 2 : 1;
    if (v === along) [u, v] = [v, u];
    uv.setXY(i, p[u] / unitsPerTile + offset, p[v] / unitsPerTile + offset * 1.7);
  }
  return geo;
}

// Merge geometries that all have position/normal/uv (and colour, if the first one has it).
export function merge(list) {
  let verts = 0, idx = 0;
  for (const g of list) { verts += g.attributes.position.count; idx += g.index ? g.index.count : g.attributes.position.count; }
  const names = ['position', 'normal', 'uv'].concat(list[0].attributes.color ? ['color'] : []);
  const out = new THREE.BufferGeometry();
  for (const name of names) {
    const size = name === 'uv' ? 2 : 3;
    const arr = new Float32Array(verts * size);
    let o = 0;
    for (const g of list) { arr.set(g.attributes[name].array, o); o += g.attributes[name].array.length; }
    out.setAttribute(name, new THREE.BufferAttribute(arr, size));
  }
  const index = verts > 65535 ? new Uint32Array(idx) : new Uint16Array(idx);
  let o = 0, base = 0;
  for (const g of list) {
    const n = g.attributes.position.count;
    if (g.index) for (let i = 0; i < g.index.count; i++) index[o++] = g.index.getX(i) + base;
    else for (let i = 0; i < n; i++) index[o++] = i + base;
    base += n;
  }
  out.setIndex(new THREE.BufferAttribute(index, 1));
  return out;
}

const matrix = new THREE.Matrix4(), quat = new THREE.Quaternion(), euler = new THREE.Euler();
const ONE = new THREE.Vector3(1, 1, 1);
export function place(geo, pos = [0, 0, 0], rot = null) {
  quat.setFromEuler(rot ? euler.set(rot[0], rot[1], rot[2]) : euler.set(0, 0, 0));
  return geo.applyMatrix4(matrix.compose(new THREE.Vector3(...pos), quat, ONE));
}

// Collects shapes by moving part ("node") and material name; build() merges each pile.
// tiles: units per texture repeat for each material; masonry keeps its courses level, while
// everything else has the grain run along the longest side of each piece.
const MASONRY = new Set(['plaster', 'stone', 'fence', 'siding', 'stripeRed', 'stripeTeal', 'stripeYellow']);
export class Kit {
  constructor(tiles = {}) {
    this.tiles = tiles;
    this.count = 0;
    this.nodes = {};
    this.node('base');
  }

  node(name) {
    this.cur = this.nodes[name] ??= {};
    return this;
  }

  add(mat, color, geo, pos, rot, along = 2) {
    projectUVs(geo, this.tiles[mat] ?? 8, MASONRY.has(mat) ? 0 : along, (this.count++ * 0.375) % 1);
    (this.cur[mat] ??= []).push(paint(place(geo, pos, rot), color));
    return this;
  }

  box(mat, color, [w, h, d], pos, { r = null, bev = 0.18, seg = 1 } = {}) {
    return this.add(mat, color, bev > 0 ? roundBox(w, h, d, bev, seg) : new THREE.BoxGeometry(w, h, d), pos, r, w > h && w > d ? 0 : h > d ? 1 : 2);
  }

  // Cylinder lying along z unless another axis is asked for. r2 is the radius at the far (-z) end.
  cyl(mat, color, radius, len, pos, { r2 = radius, seg = 12, axis = 'z', r = null } = {}) {
    const geo = new THREE.CylinderGeometry(axis === 'z' ? radius : r2, axis === 'z' ? r2 : radius, len, seg);
    if (axis === 'z') geo.rotateX(Math.PI / 2);
    else if (axis === 'x') geo.rotateZ(Math.PI / 2);
    return this.add(mat, color, geo, pos, r, 'xyz'.indexOf(axis));
  }

  limb(mat, color, a, b, ra, rb, seg) {
    return this.add(mat, color, limb(a, b, ra, rb, seg));
  }

  // { node: { material: geometry } }
  build() {
    const out = {};
    for (const [name, mats] of Object.entries(this.nodes)) {
      out[name] = {};
      for (const [mat, list] of Object.entries(mats)) out[name][mat] = merge(list);
    }
    return out;
  }
}
