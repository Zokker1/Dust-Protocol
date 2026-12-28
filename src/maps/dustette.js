// "Dustette" — a desert town with Dust2 in its bones: plazas in the north and the south, the
// B tunnels in the west, the A courtyard in the east, the double doors of mid in between, and an
// outpost with two floors in the south plaza. The second layout adds shipping containers.
import { MapBuilder } from './builder.js';

const m = new MapBuilder();
m.ground('sand', 'plaster');

// ---- west block: B tunnels ----
m.wall(-1400, -650, -1050, 650);                 // west of the tunnel
m.wall(-800, -650, -450, 220);                   // east of the tunnel, north of the passage
m.wall(-800, 340, -450, 650);                    // south of the passage
m.box('stone', -1080, -650, -770, 650, 128, 176); // tunnel roof
m.box('stone', -800, 220, -450, 340, 128, 176);  // passage roof (tunnel -> mid)
m.crate(-980, 100);

// ---- east block: A courtyard ----
m.wall(450, -650, 700, -618);                    // N wall, west of the gate
m.wall(900, -650, 1400, -618);                   // N wall, east of the gate
m.wall(450, 618, 900, 650);                      // S wall, west of the gate
m.wall(1100, 618, 1400, 650);                    // S wall, east of the gate
m.wall(450, -650, 482, -80);                     // W wall, north of the door
m.wall(450, 80, 482, 650);                       // W wall, south of the door
m.wall(1368, -650, 1400, 650);                   // E wall
m.box('stone', 700, -650, 900, -618, 160, 256);  // gate lintels
m.box('stone', 900, 618, 1100, 650, 160, 256);
m.box('stone', 450, -80, 482, 80, 160, 256);
m.box('stone', 1100, -180, 1368, 180, 0, 64);    // platform (site A) + steps
m.box('stone', 1068, -100, 1100, 100, 0, 48);
m.box('stone', 1036, -100, 1068, 100, 0, 32);
m.box('stone', 1004, -100, 1036, 100, 0, 16);
m.crate(600, -400); m.crate(584, -416, 56, 56);
m.crate(1250, 430, 72);

// ---- mid ----
m.wall(-450, -16, -90, 16);                      // mid doors wall, west segment
m.wall(90, -16, 450, 16);                        // east segment
m.box('stone', -90, -16, 90, 16, 160, 256);      // door lintel
m.box('stone', -220, -348, 220, -316, 0, 48);    // low cover wall
m.crate(380, -560);

// ---- plazas ----
m.crate(-1000, -900); m.crate(-1016, -884, 56, 56);
m.crate(-300, -1050, 80); m.crate(300, -850);
m.crate(1000, -950); m.crate(984, -966, 56, 56);
m.crate(-1000, 900); m.crate(-984, 884, 56, 56);
m.crate(-300, 850);
m.crate(1000, 950); m.crate(1016, 934, 56, 56);
m.barrel(380, -460, 0x3a9be0); m.barrel(-380, 540, 0xf2603c); m.barrel(700, -80, 0x62bb4c);

// ---- the outpost: two rooms downstairs, an open staircase in the SE corner, and an upper floor
// with a balcony and a small room of its own ----
{
  const X1 = -360, X2 = 360, Z1 = 600, Z2 = 1060;
  const WT = 24, GW = 184, UP = 200;             // wall thickness, underside of the upper floor, its top
  const PT = 20, PTOP = UP + 46;                 // parapet
  const w = (x1, z1, x2, z2, y0 = 0, y1 = GW) => m.box('plaster', x1, z1, x2, z2, y0, y1);
  w(X1, Z1, -130, Z1 + WT); w(130, Z1, X2, Z1 + WT);       // N wall and its entrance
  w(X1, Z2 - WT, -130, Z2); w(130, Z2 - WT, X2, Z2);       // S wall and the back door
  w(X1, Z1, X1 + WT, 720); w(X1, 960, X1 + WT, Z2);        // W wall and side door
  w(X2 - WT, Z1, X2, 700); w(X2 - WT, 840, X2, Z2);        // E wall and side door
  w(X1, 818, -110, 842);                                   // between the rooms; open by the stairs
  m.box('stone', X1, Z1, X2, 845, GW, UP);                 // upper floor, north half
  m.box('stone', X1, 845, 140, Z2, GW, UP);                // south-west half
  m.stairs('stone', 160, 320, 1034, 842, UP, 12);
  // parapet around the upper floor, with firing gaps
  w(X1, Z1, -150, Z1 + PT, UP, PTOP); w(-90, Z1, 90, Z1 + PT, UP, PTOP); w(150, Z1, X2, Z1 + PT, UP, PTOP);
  w(X1, Z2 - PT, -150, Z2, UP, PTOP); w(-90, Z2 - PT, 90, Z2, UP, PTOP); w(150, Z2 - PT, X2, Z2, UP, PTOP);
  w(X1, Z1, X1 + PT, 760, UP, PTOP); w(X1, 900, X1 + PT, Z2, UP, PTOP);
  w(X2 - PT, Z1, X2, 690, UP, PTOP); w(X2 - PT, 760, X2, 845, UP, PTOP);
  // the small room in the NW corner
  const rX1 = X1 + PT, rX2 = -70, rZ1 = Z1 + PT, rZ2 = 812, rTop = UP + 168;
  w(rX1, rZ1, rX2, rZ1 + WT, UP, rTop);
  w(rX1, rZ1, rX1 + WT, rZ2, UP, rTop);
  w(rX2 - WT, rZ1, rX2, rZ2, UP, rTop);
  w(rX1, rZ2 - WT, -230, rZ2, UP, rTop); w(-170, rZ2 - WT, rX2, rZ2, UP, rTop);
  m.crate(250, 690, 56);
  m.crate(120, 700, 48, UP);
}

// ---- second layout: shipping containers in the plazas, mid and the courtyard ----
[
  [380, -1030, 520, -770, 0xf25240], [-520, -830, -380, -570, 0x2d9fd6],
  [620, -460, 900, -340, 0x5fbf4c], [-900, -360, -620, -240, 0xffb330],
  [130, 290, 410, 410, 0xe85f9a], [-410, 240, -130, 360, 0x4a7fe0],
].forEach((c) => m.container(...c));

export default {
  id: 'dustette',
  name: 'Dustette',
  blurb: 'Sunny desert town',
  solids: m.solids,
  extras: m.extras,

  spawns: [
    [-1300, 0, -1000], [0, 0, -1080], [1300, 0, -1000], [-600, 0, -820], [600, 0, -820],
    [-1300, 0, 1000], [0, 0, 1150], [1300, 0, 1000], [-600, 0, 820], [600, 0, 820],
    [-925, 0, 0], [925, 0, 60], [1234, 64, 0], [0, 0, -500],
  ],
  // Graph for the bots; nodes that can be walked between get linked when the map is built.
  waypoints: [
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
  ],
  pickups: [ // clear of everything in both layouts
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
  ],

  // ---- zombie co-op ----
  squad: [[0, 900], [-70, 960], [70, 960], [0, 1010], [-160, 940], [-60, 720], [60, 720], [0, 780]],
  zombieSpawns: [ // every edge, so that the horde closes in from all sides
    [-1450, -1100], [-870, -1110], [-300, -1120], [300, -1120], [870, -1110], [1450, -1100],
    [-1450, 1100], [-870, 1110], [-300, 1120], [300, 1120], [870, 1110], [1450, 1100],
    [-1500, -640], [-1500, 0], [-1500, 640],
    [1500, -640], [1500, 0], [1500, 640],
  ],
  shops: [ // [item, x, y, z]; prices are in zombieRules.js
    ['m4', 240, 0, 648], ['mp9', -300, 0, 770], ['armor', -300, 0, 648], ['nova', -300, 0, 1000],
    ['deagle', 122, 0, 870], ['awp', -250, 200, 662], ['m249', -150, 200, 700], ['box', 0, 0, 985],
    ['ak', 540, 0, -585], ['forge', 1300, 64, -120], ['sawed', -600, 0, 700], ['p90', 740, 0, 700],
    ['vigor', -925, 0, 560], ['hands', 1300, 0, 540], ['legs', -200, 0, -500], ['wind', 420, 0, 840],
  ],
  barricades: [ // each fills a doorway of the outpost until it is torn down
    { id: 1, x1: -130, z1: 600, x2: 130, z2: 624 },
    { id: 2, x1: -130, z1: 1036, x2: 130, z2: 1060 },
    { id: 3, x1: -360, z1: 720, x2: -336, z2: 960 },
    { id: 4, x1: 336, z1: 700, x2: 360, z2: 840 },
  ],

  // ---- looks ----
  sites: [['A', 925, -200], ['B', -925, -300]],
  radar: { ground: '#f2d7a0', wall: '#c98f5c' },
  // Roofed areas: how far daylight reaches in from the x1, z1, x2, z2 side, and the height of the roof.
  roofed: [
    { rect: [-1050, -650, -800, 650], reach: [0, 260, 0, 260], top: 128 },
    { rect: [-800, 220, -450, 340], reach: [0, 0, 260, 0], top: 128 },
    { rect: [-336, 624, 336, 1036], reach: [60, 60, 60, 60], top: 184 },
  ],
  lamps: [
    [-925, 114, -430], [-925, 114, 20], [-925, 114, 470], [-625, 114, 280],
    [-190, 172, 715], [-190, 172, 940], [215, 172, 715],
  ],
  lampColor: [1, 0.62, 0.28],
  // Red emergency lights, lit in zombie co-op: position, and the way the wall behind them faces.
  beacons: [
    [1368, 196, -120, -1, 0], [-1600, 196, -300, 1, 0], [450, 196, 60, -1, 0], [-1250, 196, 650, 0, 1],
    [1000, 196, -650, 0, -1], [0, 204, 1030, 0, 0], [-336, 150, 690, 1, 0], [336, 150, 900, -1, 0],
  ],
  sky: {
    day: {
      bands: ['#1f86d6', '#3aa5e6', '#63c3ee', '#9adcf0'], horizon: '#fdeec6', ground: '#e8bd82',
      cloud: ['#fffaf0', '#c3cdec', '#ffffff'], hills: ['#d8b3c4', '#e0a98f', '#d9955f'],
    },
    night: { // dusk, not black
      bands: ['#1b1b4b', '#2f2a6b', '#573a86', '#8f4f8f'], horizon: '#e08a7c', ground: '#4a3a5c', stars: 420, seed: 5,
      cloud: ['#7d62a8', '#40336f', '#b984b4'], hills: ['#6a4687', '#4d3673', '#37295c'],
    },
  },
};
