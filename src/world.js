// Map "de_dustette" — a Dust2-flavored deathmatch arena built from AABBs.
// World units are Source units: player 72u tall, map ~3200x2400u.
// North = -Z. Layout: T plaza (north) / CT plaza (south), connected by:
//   - B tunnels (west block, roofed corridor) + side passage into mid
//   - Mid (double doors wall with central gap, low wall cover)
//   - A courtyard (east, walled yard with platform + steps)
//   - Two outer alleys along the west/east perimeter.
import * as THREE from 'three';
import { rayAABB } from './utils.js';
import { merge, projectUVs } from './geo.js';
import { makeTextures, makeSky } from './textures.js';
import { makeWorldMaterials, bakeGroundShade, setLampPower } from './surfaces.js';
import { TILES, barrelGeometry, buildDecor, containerGeometry, crateGeometry } from './decor.js';

const T = 32;          // wall thickness
const WALL_H = 256;
const PERIM_H = 320;

export function buildWorld(scene) {
  const tex = makeTextures();
  const mats = makeWorldMaterials(tex);

  const colliders = [];
  const shootables = [];
  const radarRects = [];
  const walls = [], crates = []; // for the decorations
  const group = new THREE.Group();
  scene.add(group);

  function addSolid(geo, mat, x1, z1, x2, z2, y0, y1) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set((x1 + x2) / 2, (y0 + y1) / 2, (z1 + z2) / 2);
    m.castShadow = true;
    m.receiveShadow = true;
    m.userData.static = true;
    group.add(m);
    shootables.push(m);
    colliders.push({ minX: x1, minY: y0, minZ: z1, maxX: x2, maxY: y1, maxZ: z2 });
    if (y0 < 70 && y1 > 40) radarRects.push({ x1, z1, x2, z2 });
    return m;
  }
  function addBox(matName, x1, z1, x2, z2, y0, y1) {
    const cx = (x1 + x2) / 2, cy = (y0 + y1) / 2, cz = (z1 + z2) / 2;
    // Textures follow world coordinates, so they run on seamlessly from box to box.
    const geo = projectUVs(new THREE.BoxGeometry(x2 - x1, y1 - y0, z2 - z1).translate(cx, cy, cz), TILES[matName] ?? 256).translate(-cx, -cy, -cz);
    if (matName === 'plaster' && y0 === 0) walls.push({ x1, z1, x2, z2, h: y1 });
    return addSolid(geo, mats[matName], x1, z1, x2, z2, y0, y1);
  }
  const wall = (x1, z1, x2, z2, h = WALL_H, mat = 'plaster') => addBox(mat, x1, z1, x2, z2, 0, h);
  const crate = (x, z, s = 56, y = 0) => {
    crates.push({ x, y, z, s });
    return addSolid(crateGeometry(s), mats.wood, x - s / 2, z - s / 2, x + s / 2, z + s / 2, y, y + s);
  };

  // ---- floor ----
  addBox('sand', -1632, -1232, 1632, 1232, -32, 0);

  // ---- perimeter ----
  wall(-1632, -1232, 1632, -1200, PERIM_H); // N
  wall(-1632, 1200, 1632, 1232, PERIM_H);   // S
  wall(-1632, -1232, -1600, 1232, PERIM_H); // W
  wall(1600, -1232, 1632, 1232, PERIM_H);   // E

  // ---- west block: B tunnels ----
  wall(-1400, -650, -1050, 650);                       // W1 (west of tunnel)
  wall(-800, -650, -450, 220);                         // W2a (east of tunnel, north of passage)
  wall(-800, 340, -450, 650);                          // W2b (south of passage)
  addBox('stone', -1080, -650, -770, 650, 128, 176); // tunnel roof
  addBox('stone', -800, 220, -450, 340, 128, 176);   // passage roof (tunnel -> mid)
  crate(-980, 100);

  // ---- east block: A courtyard ----
  wall(450, -650, 700, -618);   // N wall, west of gate
  wall(900, -650, 1400, -618);  // N wall, east of gate
  wall(450, 618, 900, 650);     // S wall, west of gate
  wall(1100, 618, 1400, 650);   // S wall, east of gate
  wall(450, -650, 482, -80);    // W wall, north of door
  wall(450, 80, 482, 650);      // W wall, south of door
  wall(1368, -650, 1400, 650);  // E wall
  // gate lintels
  addBox('stone', 700, -650, 900, -618, 160, WALL_H);
  addBox('stone', 900, 618, 1100, 650, 160, WALL_H);
  addBox('stone', 450, -80, 482, 80, 160, WALL_H);
  // platform + steps (site A heaven)
  addBox('stone', 1100, -180, 1368, 180, 0, 64);
  addBox('stone', 1068, -100, 1100, 100, 0, 48);
  addBox('stone', 1036, -100, 1068, 100, 0, 32);
  addBox('stone', 1004, -100, 1036, 100, 0, 16);
  crate(600, -400); crate(584, -416, 56, 56);
  crate(1250, 430, 72);

  // ---- mid ----
  wall(-450, -16, -90, 16);  // mid doors wall, west segment
  wall(90, -16, 450, 16);    // east segment
  addBox('stone', -90, -16, 90, 16, 160, WALL_H); // door lintel
  addBox('stone', -220, -348, 220, -316, 0, 48);  // low cover wall
  crate(380, -560);

  // ---- plazas ----
  crate(-1000, -900); crate(-1016, -884, 56, 56);
  crate(-300, -1050, 80); crate(300, -850);
  crate(1000, -950); crate(984, -966, 56, 56);
  crate(-1000, 900); crate(-984, 884, 56, 56);
  crate(-300, 850);
  crate(1000, 950); crate(1016, 934, 56, 56);

  // ---- barrels ----
  for (const [bx, bz, color] of [[380, -460, 0x3a9be0], [-380, 540, 0xf2603c], [700, -80, 0x62bb4c]]) {
    addSolid(barrelGeometry(22, 48, color), mats.painted, bx - 22, bz - 22, bx + 22, bz + 22, 0, 48);
  }

  // ===== Expansion: two-storey "outpost" in the south plaza =====
  // Ground floor = two rooms joined by a doorway; an open staircase in the SE
  // corner climbs to an upper floor (walkable slab) with a balcony parapet and a
  // small upper room. Heights are tuned so the player's 18u step-climb walks the
  // stairs and stands on the slab; the server mirrors the walls/floors so zombies
  // can navigate and climb too.
  {
    const BX1 = -360, BX2 = 360, BZ1 = 600, BZ2 = 1060;
    const WT = 24, GW = 184, UP = 200;        // wall thickness, slab underside, walk height
    const slab0 = GW, slab1 = UP;             // 16u slab
    const PT = 20, PTOP = UP + 46;            // parapet thickness / top

    // ---- ground perimeter (up to the slab) — a wide doorway on every side ----
    addBox('plaster', BX1, BZ1, -130, BZ1 + WT, 0, GW);  // N wall, left of entrance
    addBox('plaster', 130, BZ1, BX2, BZ1 + WT, 0, GW);   // N wall, right of entrance
    addBox('plaster', BX1, BZ2 - WT, -130, BZ2, 0, GW);  // S wall, left of back door
    addBox('plaster', 130, BZ2 - WT, BX2, BZ2, 0, GW);   // S wall, right of back door
    addBox('plaster', BX1, BZ1, BX1 + WT, 720, 0, GW);   // W wall, north of side door
    addBox('plaster', BX1, 960, BX1 + WT, BZ2, 0, GW);   // W wall, south of side door
    addBox('plaster', BX2 - WT, BZ1, BX2, 700, 0, GW);   // E wall, north of side door
    addBox('plaster', BX2 - WT, 840, BX2, BZ2, 0, GW);   // E wall, south of side door
    addBox('plaster', BX1, 818, -110, 842, 0, GW);       // interior divider, west of door
    // (east of the door is left open — that's where the staircase reaches the slab)

    // ---- upper floor slab (open stair well in the SE corner) ----
    addBox('stone', BX1, BZ1, BX2, 845, slab0, slab1);   // north half (full width)
    addBox('stone', BX1, 845, 140, BZ2, slab0, slab1);   // south-west half

    // ---- staircase: climbs from the south (low) up to the north (slab) ----
    const STEPS = 12, sx1 = 160, sx2 = 320, zBot = 1034, run = 192, rise = UP / STEPS;
    for (let k = 0; k < STEPS; k++) {
      const zf = zBot - k * (run / STEPS);
      addBox('stone', sx1, zf - run / STEPS, sx2, zf, 0, (k + 1) * rise);
    }

    // ---- balcony parapet around the slab edge, with firing gaps ----
    addBox('plaster', BX1, BZ1, -150, BZ1 + PT, UP, PTOP);   // N, gap -90..90
    addBox('plaster', -90, BZ1, 90, BZ1 + PT, UP, PTOP);
    addBox('plaster', 150, BZ1, BX2, BZ1 + PT, UP, PTOP);
    addBox('plaster', BX1, BZ2 - PT, -150, BZ2, UP, PTOP);   // S, gap -90..90
    addBox('plaster', -90, BZ2 - PT, 90, BZ2, UP, PTOP);
    addBox('plaster', 150, BZ2 - PT, BX2, BZ2, UP, PTOP);
    addBox('plaster', BX1, BZ1, BX1 + PT, 760, UP, PTOP);    // W, gap 760..900
    addBox('plaster', BX1, 900, BX1 + PT, BZ2, UP, PTOP);
    addBox('plaster', BX2 - PT, BZ1, BX2, 690, UP, PTOP);    // E, gap 690..760, open over stair well
    addBox('plaster', BX2 - PT, 760, BX2, 845, UP, PTOP);

    // ---- small upper room in the NW corner (doorway on its south side) ----
    const rX1 = BX1 + PT, rX2 = -70, rZ1 = BZ1 + PT, rZ2 = 812, rTop = UP + 168;
    addBox('plaster', rX1, rZ1, rX2, rZ1 + WT, UP, rTop);    // room N
    addBox('plaster', rX1, rZ1, rX1 + WT, rZ2, UP, rTop);    // room W
    addBox('plaster', rX2 - WT, rZ1, rX2, rZ2, UP, rTop);    // room E
    addBox('plaster', rX1, rZ2 - WT, -230, rZ2, UP, rTop);   // room S, west of door
    addBox('plaster', -170, rZ2 - WT, rX2, rZ2, UP, rTop);   // room S, east of door

    // ---- cover crates ----
    crate(250, 690, 56);           // north ground room
    crate(120, 700, 48, UP);       // on the balcony
  }

  // ===== Second layout: a shipping-container maze, toggled by the server per match =====
  // Built into its own hidden group; its colliders/shootables only join the live arrays
  // when the variant is switched on, so the default map A is untouched when it's off.
  const variantColliders = [];
  const variantShootables = [];
  const variantGroup = new THREE.Group();
  group.add(variantGroup);
  variantGroup.visible = false;
  // Container cluster in the open plazas / mid (mirrors server.mjs VARIANT_BLOCKERS).
  const CONTAINERS = [
    [380, -1030, 520, -770], [-520, -830, -380, -570],
    [620, -460, 900, -340], [-900, -360, -620, -240],
    [130, 290, 410, 410], [-410, 240, -130, 360],
  ];
  const CONTAINER_H = 112, PAINTS = [0xf25240, 0x2d9fd6, 0x5fbf4c, 0xffb330, 0xe85f9a, 0x4a7fe0];
  CONTAINERS.forEach(([x1, z1, x2, z2], i) => {
    const m = new THREE.Mesh(containerGeometry(x2 - x1, CONTAINER_H, z2 - z1, PAINTS[i]), mats.painted);
    m.position.set((x1 + x2) / 2, CONTAINER_H / 2, (z1 + z2) / 2);
    m.castShadow = m.receiveShadow = true;
    m.userData.static = true;
    variantGroup.add(m);
    variantShootables.push(m);
    variantColliders.push({ minX: x1, minY: 0, minZ: z1, maxX: x2, maxY: CONTAINER_H, maxZ: z2 });
  });
  const variantRadarRects = CONTAINERS.map(([x1, z1, x2, z2]) => ({ x1, z1, x2, z2 }));
  let variantOn = false;
  let onLayoutChange = null; // set by the HUD so the radar follows the layout
  function setMapVariant(on) {
    on = !!on;
    if (on === variantOn) return;
    variantOn = on;
    variantGroup.visible = on;
    if (on) {
      for (const c of variantColliders) colliders.push(c);
      for (const s of variantShootables) shootables.push(s);
      for (const r of variantRadarRects) radarRects.push(r);
    } else {
      for (const c of variantColliders) { const i = colliders.indexOf(c); if (i >= 0) colliders.splice(i, 1); }
      for (const s of variantShootables) { const i = shootables.indexOf(s); if (i >= 0) shootables.splice(i, 1); }
      for (const r of variantRadarRects) { const i = radarRects.indexOf(r); if (i >= 0) radarRects.splice(i, 1); }
    }
    linkWaypoints();
    bakeGroundShade(colliders);
    onLayoutChange?.();
  }

  // ---- sky, sun, moon, lights, fog (daylight + zombie moods) ----
  const sunDir = new THREE.Vector3(1700, 1950, 1050);
  const moonDir = new THREE.Vector3(-2600, 1500, -4200);
  const dayTex = makeSky({
    bands: ['#1f86d6', '#3aa5e6', '#63c3ee', '#9adcf0'], horizon: '#fdeec6', ground: '#e8bd82',
    cloud: ['#fffaf0', '#c3cdec', '#ffffff'], hills: ['#d8b3c4', '#e0a98f', '#d9955f'],
  });
  const nightTex = makeSky({ // dusk, not black
    bands: ['#1b1b4b', '#2f2a6b', '#573a86', '#8f4f8f'], horizon: '#e08a7c', ground: '#4a3a5c', stars: 420, seed: 5,
    cloud: ['#7d62a8', '#40336f', '#b984b4'], hills: ['#6a4687', '#4d3673', '#37295c'],
  });
  const skyMat = new THREE.MeshBasicMaterial({ map: dayTex, side: THREE.BackSide, fog: false });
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
  const fxLights = [];
  const beaconMat = new THREE.MeshBasicMaterial({ color: 0x4a1510 });
  const beacons = [];
  for (const [x, y, z, nx, nz] of [ // position, and the way the wall faces
    [1368, 196, -120, -1, 0], [-1600, 196, -300, 1, 0], [450, 196, 60, -1, 0], [-1250, 196, 650, 0, 1],
    [1000, 196, -650, 0, -1], [0, 204, 1030, 0, 0], [-336, 150, 690, 1, 0], [336, 150, 900, -1, 0],
  ]) {
    beacons.push(new THREE.SphereGeometry(5, 14, 8).translate(x + nx * 4, y, z + nz * 4));
    const pl = new THREE.PointLight(0xff2a14, 0, 1300, 1.7);
    pl.position.set(x + nx * 14, y - 4, z + nz * 14);
    pl.visible = false;
    scene.add(pl);
    fxLights.push({ light: pl, base: 2200 + Math.random() * 900, phase: Math.random() * 6.28, speed: 2.2 + Math.random() * 1.6 });
  }
  group.add(new THREE.Mesh(merge(beacons), beaconMat));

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
    const c = MOODS[m] || MOODS.day;
    mood = MOODS[m] ? m : 'day';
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
    skyMat.map = mood === 'zombie' ? nightTex : dayTex;
    skyMat.needsUpdate = true;
    sun.visible = mood !== 'zombie';
    moon.visible = mood === 'zombie';
    for (const f of fxLights) { f.light.visible = mood === 'zombie'; if (mood !== 'zombie') f.light.intensity = 0; }
    beaconMat.color.setHex(mood === 'zombie' ? 0xff4a30 : 0x4a1510);
  }
  function updateMood(dt) {
    if (mood !== 'zombie') return;
    moodT += dt;
    for (const f of fxLights) {
      const flick = 0.55 + 0.45 * Math.sin(moodT * f.speed + f.phase);
      f.light.intensity = f.base * Math.max(0.1, flick);
    }
  }

  buildDecor(group, mats, walls, crates);
  bakeGroundShade(colliders);
  setMood('day');

  // ---- spawns (feet positions) ----
  const spawns = [
    [-1300, 0, -1000], [0, 0, -1080], [1300, 0, -1000], [-600, 0, -820], [600, 0, -820],
    [-1300, 0, 1000], [0, 0, 1150], [1300, 0, 1000], [-600, 0, 820], [600, 0, 820],
    [-925, 0, 0], [925, 0, 60], [1234, 64, 0], [0, 0, -500],
  ].map(p => new THREE.Vector3(p[0], p[1] + 1, p[2]));

  // ---- waypoint graph for bot navigation ----
  const wp = [
    [0, 0, -950], [-1000, 0, -780], [1000, 0, -780],          // 0-2 T plaza
    [0, 0, 950], [-1000, 0, 780], [1000, 0, 780],             // 3-5 CT plaza
    [0, 0, -470], [0, 0, -160], [0, 0, 80], [0, 0, 460],      // 6-9 mid spine
    [-925, 0, -720], [-925, 0, 0], [-925, 0, 720],            // 10-12 tunnels
    [-625, 0, 280], [-360, 0, 280],                           // 13-14 passage
    [800, 0, -720], [800, 0, -450], [925, 0, 60],             // 15-17 courtyard N
    [1000, 0, 720], [1000, 0, 430], [560, 0, 0], [360, 0, 120], // 18-21 courtyard S/door
    [-1500, 0, -700], [-1500, 0, 0], [-1500, 0, 700],         // 22-24 W alley
    [1500, 0, -700], [1500, 0, 0], [1500, 0, 700],            // 25-27 E alley
    [1234, 64, 0],                                            // 28 platform
    [330, 0, -330], [-330, 0, -330],                          // 29-30 around mid low wall
    [-860, 0, 280],                                           // 31 tunnel-side passage mouth
    [500, 0, 48], [415, 0, 52], [500, 0, -48], [415, 0, -52], // 32-35 courtyard W door, both sides of the mid wall
    [980, 0, 0],                                              // 36 foot of the platform steps
    [-430, 0, 280], [-430, 0, 190], [-430, 0, 400],           // 37-39 passage mouth, around the container
    [360, 0, -250], [360, 0, 230], [560, 0, 380], [560, 0, -250], // 40-43 mid / courtyard corners
    [800, 0, -540], [580, 0, -540], [925, 0, -250],           // 44-46 courtyard N gate, around the container
    [0, 0, 220], [560, 0, 200],                               // 47-48
  ].map(p => ({ pos: new THREE.Vector3(p[0], p[1], p[2]), edges: [] }));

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
  linkWaypoints();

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

  return {
    colliders, shootables, radarRects, spawns, waypoints: wp, textures: tex, materials: mats,
    raycast, losClear, walkClear, navPath, setMood, updateMood, setMapVariant,
    set onLayoutChange(fn) { onLayoutChange = fn; },
    bounds: { x1: -1600, z1: -1200, x2: 1600, z2: 1200 },
  };
}
