// Builds the maps (see maps/) into the scene: meshes, collision boxes, the bots' waypoint graph,
// sky and light. One map is there at a time; each is built the first time it is needed.
import * as THREE from 'three';
import { rayAABB } from './utils.js';
import { merge, paint, projectUVs } from './geo.js';
import { makeTextures, makeSky } from './textures.js';
import { makeWorldMaterials, bakeGroundShade, setLampPower, setRoofs } from './surfaces.js';
import { TILES, barrelGeometry, buildDecor, containerGeometry, crateGeometry } from './decor.js';
import { buildFunfair, funfairMaterials, funfairProp } from './funfair-decor.js';
import { MAPS, MAP_IDS } from './maps/index.js';
import { BOUNDS } from './maps/builder.js';

// What only one map has. build(kit) adds the scenery and may return a function to run every frame;
// materials(mats) adds surfaces of its own, and prop(solid) makes its own kinds of solids.
const LOOKS = {
  dustette: { build: buildDecor },
  funfair: { build: buildFunfair, materials: funfairMaterials, prop: funfairProp },
};
const BEACONS = 8;

export function buildWorld(scene) {
  const tex = makeTextures();
  const mats = makeWorldMaterials(tex);
  const world = { textures: tex, materials: mats, bounds: BOUNDS, map: null, variant: false };
  let colliders = [], wp = [];

  function meshFor(s, look) {
    const cx = (s.x1 + s.x2) / 2, cy = (s.y0 + s.y1) / 2, cz = (s.z1 + s.z2) / 2;
    const w = s.x2 - s.x1, h = s.y1 - s.y0, d = s.z2 - s.z1;
    let geo, mat, more;
    if (s.shape === 'crate') [geo, mat] = [crateGeometry(w), mats.wood];
    else if (s.shape === 'barrel') [geo, mat] = [barrelGeometry(w / 2, h, s.color), mats.painted];
    else if (s.shape === 'container') [geo, mat] = [containerGeometry(w, h, d, s.color), mats.painted];
    else if (s.shape === 'prop') { const p = look.prop(s, w, h, d); [geo, mat, more] = [p.geo, mats[p.mat], p.more]; }
    else { // Textures follow world coordinates, so they run on seamlessly from box to box.
      geo = projectUVs(new THREE.BoxGeometry(w, h, d).translate(cx, cy, cz), TILES[s.mat] ?? 256).translate(-cx, -cy, -cz);
      mat = mats[s.mat];
      if (mat.vertexColors) paint(geo, s.color ?? 0xffffff);
    }
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(cx, cy, cz);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.userData.static = true;
    if (more) mesh.add(Object.assign(new THREE.Mesh(more.geo, mats[more.mat]), { castShadow: true, receiveShadow: true })); // a second surface on the same thing
    return mesh;
  }

  // One layer of solids: its meshes, collision boxes and what the radar shows of it.
  function buildLayer(solids, look, group) {
    const layer = { group, colliders: [], shootables: [], radarRects: [] };
    for (const s of solids) {
      const mesh = meshFor(s, look);
      group.add(mesh);
      layer.shootables.push(mesh);
      layer.colliders.push({ minX: s.x1, minY: s.y0, minZ: s.z1, maxX: s.x2, maxY: s.y1, maxZ: s.z2 });
      if (s.y0 < 70 && s.y1 > 40) layer.radarRects.push({ x1: s.x1, z1: s.z1, x2: s.x2, z2: s.z2 });
    }
    return layer;
  }

  const beaconMat = new THREE.MeshBasicMaterial({ color: 0x4a1510 });
  function buildMap(def) {
    const look = LOOKS[def.id], group = new THREE.Group();
    look.materials?.(mats);
    const b = { def, group, base: buildLayer(def.solids, look, group), extra: buildLayer(def.extras, look, new THREE.Group()) };
    group.add(b.extra.group);
    group.add(new THREE.Mesh(merge(def.beacons.map(([x, y, z, nx, nz]) => new THREE.SphereGeometry(5, 14, 8).translate(x + nx * 4, y, z + nz * 4))), beaconMat));
    const ground = def.solids.filter(s => s.shape === 'box' && s.y0 === 0 && s.mat === 'plaster').map(({ x1, z1, x2, z2, y1 }) => ({ x1, z1, x2, z2, h: y1 }));
    const crates = def.solids.filter(s => s.shape === 'crate').map(s => ({ x: (s.x1 + s.x2) / 2, y: s.y0, z: (s.z1 + s.z2) / 2, s: s.x2 - s.x1 }));
    b.animate = look.build({ group, mats, walls: ground, crates, def }) ?? null;
    b.sky = { day: makeSky(def.sky.day), night: makeSky(def.sky.night) };
    b.spawns = def.spawns.map(([x, y, z]) => new THREE.Vector3(x, y + 1, z));
    b.waypoints = def.waypoints.map(p => ({ pos: new THREE.Vector3(...p), edges: [] }));
    group.visible = false;
    scene.add(group);
    return b;
  }

  const built = new Map();
  let active = null;
  function setMap(id, variant = false) {
    const def = MAPS[id] ?? MAPS[MAP_IDS[0]];
    variant = !!variant && def.extras.length > 0;
    if (active?.def === def && world.variant === variant) return;
    if (!built.has(def.id)) built.set(def.id, buildMap(def));
    if (active) active.group.visible = false;
    active = built.get(def.id);
    active.group.visible = true;
    active.extra.group.visible = variant;
    const both = (key) => (variant ? active.base[key].concat(active.extra[key]) : active.base[key].slice());
    colliders = both('colliders');
    wp = active.waypoints;
    Object.assign(world, { map: def, variant, colliders, shootables: both('shootables'), radarRects: both('radarRects'), spawns: active.spawns, waypoints: wp });
    linkWaypoints();
    bakeGroundShade(colliders);
    setRoofs(def);
    fxLights.forEach((f, i) => {
      const at = def.beacons[i];
      f.on = !!at;
      if (at) f.light.position.set(at[0] + at[3] * 14, at[1] - 4, at[2] + at[4] * 14);
    });
    setMood(mood);
    world.onMapChange?.(); // the game's own things that belong to a map: radar, buy stations...
  }

  // ---- sky, sun, moon, lights, fog (daylight + zombie moods) ----
  const sunDir = new THREE.Vector3(1700, 1950, 1050);
  const moonDir = new THREE.Vector3(-2600, 1500, -4200);
  const skyMat = new THREE.MeshBasicMaterial({ map: tex.noise, side: THREE.BackSide, fog: false });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(14000, 48, 32), skyMat);
  scene.add(sky);

  function skySprite(scale, draw) {
    const cv = document.createElement('canvas');
    cv.width = cv.height = 512;
    const g = cv.getContext('2d');
    g.translate(256, 256);
    draw(g, (x, y, r, color) => { g.fillStyle = color; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); });
    const map = new THREE.CanvasTexture(cv);
    map.colorSpace = THREE.SRGBColorSpace;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, fog: false, depthWrite: false }));
    sp.scale.set(scale, scale, 1);
    return sp;
  }

  const sun = skySprite(3400, (g, disc) => {
    g.fillStyle = 'rgba(255,241,176,0.85)';
    for (let i = 0; i < 14; i++) { // rays, long and short by turns
      const a = i / 14 * Math.PI * 2, far = i % 2 ? 176 : 228;
      g.beginPath(); g.moveTo(Math.cos(a - 0.1) * 134, Math.sin(a - 0.1) * 134); g.lineTo(Math.cos(a) * far, Math.sin(a) * far); g.lineTo(Math.cos(a + 0.1) * 134, Math.sin(a + 0.1) * 134); g.fill();
    }
    disc(0, 0, 118, '#ffe27a'); disc(0, 0, 100, '#fff3b8'); disc(-14, -16, 74, '#fffbe4');
  });
  sun.position.copy(sunDir).normalize().multiplyScalar(12500);
  scene.add(sun);
  const moon = skySprite(3000, (g, disc) => {
    disc(0, 0, 210, 'rgba(255,226,190,0.10)'); disc(0, 0, 168, 'rgba(255,226,190,0.14)');
    disc(0, 0, 128, '#ffe9c4'); disc(12, 12, 114, '#f3cfa6'); disc(-8, -8, 108, '#fff2d4');
    for (const [x, y, r] of [[-44, -30, 24], [34, 18, 32], [-22, 50, 17], [46, -46, 13], [-70, 22, 11]]) { disc(x, y, r, '#e0b893'); disc(x + 3, y + 3, r * 0.8, '#eccaa4'); }
  });
  moon.position.copy(moonDir).normalize().multiplyScalar(12500);
  moon.visible = false;
  scene.add(moon);

  const hemi = new THREE.HemisphereLight(0xcfe2f3, 0x9a7f54, 0.85);
  scene.add(hemi);
  const dl = new THREE.DirectionalLight(0xffeccb, 2.1);
  dl.position.copy(sunDir);
  dl.castShadow = true;
  dl.shadow.mapSize.set(2048, 2048);
  dl.shadow.camera.left = -2400; dl.shadow.camera.right = 2400;
  dl.shadow.camera.top = 2000; dl.shadow.camera.bottom = -2000;
  dl.shadow.camera.near = 100; dl.shadow.camera.far = 7000;
  dl.shadow.bias = -0.0004;
  dl.shadow.normalBias = 6;
  dl.shadow.camera.updateProjectionMatrix();
  scene.add(dl);
  scene.add(dl.target);
  scene.fog = new THREE.Fog(0xd8cba6, 3200, 13000);

  // Red emergency lights on the walls — off by day, flickering only in zombie mood.
  const fxLights = Array.from({ length: BEACONS }, () => {
    const light = new THREE.PointLight(0xff2a14, 0, 1300, 1.7);
    light.visible = false;
    scene.add(light);
    return { light, base: 2200 + Math.random() * 900, phase: Math.random() * 6.28, speed: 2.2 + Math.random() * 1.6, on: false };
  });

  const MOODS = {
    day: { // warm sun, cool violet shadows
      hemiSky: 0xbcb8f0, hemiGround: 0xe0a898, hemiInt: 1.95,
      dlColor: 0xffedc2, dlInt: 2.35, dlPos: sunDir,
      fog: 0xf6dcb4, near: 1500, far: 9500, lamps: 1.1,
    },
    zombie: { // teal moonlight under a purple dusk
      hemiSky: 0x8f90e6, hemiGround: 0x8a68a0, hemiInt: 2.4,
      dlColor: 0x9fd8e8, dlInt: 1.5, dlPos: moonDir,
      fog: 0x6a4a80, near: 900, far: 6500, lamps: 1.7,
    },
  };
  let mood = 'day';
  let moodT = 0;
  function setMood(m) {
    mood = MOODS[m] ? m : 'day';
    const c = { ...MOODS[mood], ...active.def.mood?.[mood] };
    hemi.color.setHex(c.hemiSky);
    hemi.groundColor.setHex(c.hemiGround);
    hemi.intensity = c.hemiInt;
    dl.color.setHex(c.dlColor);
    dl.intensity = c.dlInt;
    dl.position.copy(c.dlPos);
    scene.fog.color.setHex(c.fog);
    scene.fog.near = c.near;
    scene.fog.far = c.far;
    setLampPower(c.lamps);
    skyMat.map = mood === 'zombie' ? active.sky.night : active.sky.day;
    skyMat.needsUpdate = true;
    sun.visible = mood !== 'zombie';
    moon.visible = mood === 'zombie';
    for (const f of fxLights) { f.light.visible = mood === 'zombie'; if (mood !== 'zombie') f.light.intensity = 0; }
    beaconMat.color.setHex(mood === 'zombie' ? 0xff4a30 : 0x4a1510);
  }
  function update(dt) {
    active.animate?.(dt);
    if (mood !== 'zombie') return;
    moodT += dt;
    for (const f of fxLights) {
      if (!f.on) { f.light.intensity = 0; continue; }
      const flick = 0.55 + 0.45 * Math.sin(moodT * f.speed + f.phase);
      f.light.intensity = f.base * Math.max(0.1, flick);
    }
  }

  function raycast(ox, oy, oz, dx, dy, dz, maxT) {
    let best = null;
    for (const b of colliders) {
      const h = rayAABB(ox, oy, oz, dx, dy, dz, b, best ? best.t : maxT);
      if (h) best = h;
    }
    return best;
  }

  function losClear(a, b, lift = 34) {
    const ax = a.x, ay = a.y + lift, az = a.z;
    const dx = b.x - ax, dy = b.y + lift - ay, dz = b.z - az;
    const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (len < 1) return true;
    return !raycast(ax, ay, az, dx / len, dy / len, dz / len, len - 1);
  }

  // Can a body (not just a sight line) walk straight from a to b? Sweeps the 32u-wide
  // hull along the segment, climbing steps of up to 18u like the movement code does.
  const NAV_HW = 18, NAV_H = 72, NAV_STEP = 18, NAV_STRIDE = 8;
  function hullBlocked(x, y, z) {
    for (const b of colliders) {
      if (x - NAV_HW < b.maxX && x + NAV_HW > b.minX && y < b.maxY && y + NAV_H > b.minY &&
          z - NAV_HW < b.maxZ && z + NAV_HW > b.minZ) return b;
    }
    return null;
  }
  function walkClear(a, b) {
    const dx = b.x - a.x, dz = b.z - a.z;
    const n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / NAV_STRIDE));
    let y = a.y + 0.1;
    for (let i = 0; i <= n; i++) {
      const x = a.x + dx * i / n, z = a.z + dz * i / n;
      const hit = hullBlocked(x, y, z);
      if (hit) {
        if (hit.maxY - y > NAV_STEP) return false;
        y = hit.maxY + 0.1;
        if (hullBlocked(x, y, z)) return false;
      } else {
        while (y > 0.1 && !hullBlocked(x, Math.max(0.1, y - NAV_STEP), z)) y = Math.max(0.1, y - NAV_STEP);
      }
    }
    return Math.abs(y - b.y) < NAV_STEP + 6;
  }

  // Rebuilt whenever the layout changes: containers cut some routes and open none.
  function linkWaypoints() {
    for (const w of wp) w.edges.length = 0;
    for (let i = 0; i < wp.length; i++) {
      for (let j = i + 1; j < wp.length; j++) {
        if (wp[i].pos.distanceTo(wp[j].pos) > 1000) continue;
        if (walkClear(wp[i].pos, wp[j].pos) && walkClear(wp[j].pos, wp[i].pos)) {
          wp[i].edges.push(j);
          wp[j].edges.push(i);
        }
      }
    }
  }

  // Closest linked waypoint that can actually be walked to from `pos` (or, failing that, seen).
  function nearestWp(pos) {
    const byDist = wp.map((w, i) => ({ i, d: w.pos.distanceTo(pos) }))
      .filter(o => wp[o.i].edges.length)
      .sort((a, b) => a.d - b.d);
    const near = byDist.slice(0, 12);
    const pick = near.find(o => walkClear(pos, wp[o.i].pos)) ?? near.find(o => losClear(pos, wp[o.i].pos)) ?? byDist[0];
    return pick ? pick.i : -1;
  }

  function navPath(fromPos, toPos) {
    const a = nearestWp(fromPos), b = nearestWp(toPos);
    if (a < 0 || b < 0) return [toPos.clone()];
    // A*
    const open = [a];
    const came = new Map(), g = new Map([[a, 0]]), f = new Map([[a, wp[a].pos.distanceTo(wp[b].pos)]]);
    const closed = new Set();
    while (open.length) {
      let bi = 0;
      for (let i = 1; i < open.length; i++) if ((f.get(open[i]) ?? 1e9) < (f.get(open[bi]) ?? 1e9)) bi = i;
      const cur = open.splice(bi, 1)[0];
      if (cur === b) {
        const path = [wp[cur].pos.clone()];
        let c = cur;
        while (came.has(c)) { c = came.get(c); path.unshift(wp[c].pos.clone()); }
        path.push(toPos.clone());
        return path;
      }
      closed.add(cur);
      for (const nb of wp[cur].edges) {
        if (closed.has(nb)) continue;
        const ng = g.get(cur) + wp[cur].pos.distanceTo(wp[nb].pos);
        if (ng < (g.get(nb) ?? 1e9)) {
          came.set(nb, cur);
          g.set(nb, ng);
          f.set(nb, ng + wp[nb].pos.distanceTo(wp[b].pos));
          if (!open.includes(nb)) open.push(nb);
        }
      }
    }
    return [toPos.clone()];
  }

  Object.assign(world, { raycast, losClear, walkClear, navPath, setMap, setMood, update });
  setMap(MAP_IDS[0]);
  return world;
}
