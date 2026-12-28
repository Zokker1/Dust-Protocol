// "Funfair" — an amusement park gone quiet: the carousel in the middle, the big top in the west,
// the fun house with its two floors in the east, game stalls and bumper cars in the north, and the
// entrance, the food court and the builders' yard in the south. The second layout parks delivery
// containers in the open lanes.
import { MapBuilder } from './builder.js';

const m = new MapBuilder();
m.ground('grass', 'fence');

// ---- the carousel: a round platform one step high ----
for (const [a, b] of [[155, 75], [75, 155], [122, 122]]) m.prop('hidden', 0, 0, a * 2, b * 2, 14);
m.prop('drum', 0, 0, 64, 64, 150, { y: 14 });
for (let i = 0; i < 6; i++) {
  const a = (30 + i * 60) * Math.PI / 180, side = i % 3 !== 1; // at the front and the back they run along x
  m.prop('horse', Math.round(Math.cos(a) * 118), Math.round(Math.sin(a) * 118), side ? 50 : 66, side ? 60 : 26, 62, { y: 14, rot: -a, color: i });
}

// ---- west: the big top ----
{
  const X1 = -1350, X2 = -650, Z1 = -450, Z2 = 450, T = 20, H = 190;
  const w = (x1, z1, x2, z2, y0 = 0) => m.box('canvas', x1, z1, x2, z2, y0, H);
  for (const z of [Z1, Z2 - T]) { w(X1, z, -1080, z + T); w(-920, z, X2, z + T); w(-1080, z, -920, z + T, 134); }
  for (const x of [X1, X2 - T]) { w(x, Z1 + T, x + T, -80); w(x, 80, x + T, Z2 - T); w(x, -80, x + T, 80, 134); }
  for (const s of [-1, 1]) for (const [a, b] of [[-1310, -1110], [-890, -690]]) for (let k = 0; k < 3; k++) { // rows of seats
    const z1 = s * (430 - k * 40), z2 = s * (390 - k * 40);
    m.box('wood', a, Math.min(z1, z2), b, Math.max(z1, z2), 0, 54 - k * 18, { color: [0xff8a5a, 0xffc95a, 0x6fd0c8][k] });
  }
  m.prop('pole', -1000, 0, 24, 24, 440);
  m.prop('podium', -1120, -100, 64, 64, 36);
  m.prop('podium', -880, 110, 64, 64, 36);
  m.prop('cannon', -870, -130, 110, 52, 58);
  m.prop('ball', -1130, 130, 60, 60, 60);
}

// ---- east: the fun house. Two rooms and a mirror hall downstairs, a sun deck upstairs ----
{
  const X1 = 700, X2 = 1300, Z1 = -330, Z2 = 330, T = 24, GW = 184, UP = 200, PT = 20, PTOP = UP + 46;
  const w = (x1, z1, x2, z2, y0 = 0, y1 = GW, mat = 'stripeTeal') => m.box(mat, x1, z1, x2, z2, y0, y1);
  for (const z of [Z1, Z2 - T]) { w(X1, z, 920, z + T); w(1080, z, X2, z + T); w(920, z, 1080, z + T, 140); }
  w(X1, Z1 + T, X1 + T, -75); w(X1, 75, X1 + T, Z2 - T); w(X1, -75, X1 + T, 75, 140);
  w(X2 - T, Z1 + T, X2, 196, 0, PTOP); w(X2 - T, 196, X2, Z2 - T, 140);
  w(840, -230, 856, -112, 0, GW, 'stripeYellow'); w(840, 112, 856, 230, 0, GW, 'stripeYellow'); // one can run round both ends
  w(1092, -150, 1116, 190, 0, GW, 'stripeYellow');           // beside the stairs
  m.prop('mirror', 960, 0, 90, 14, 124);
  m.prop('mirror', 975, 190, 14, 90, 124);
  m.prop('mirror', 975, -190, 14, 90, 124);
  m.box('wood', X1, Z1, 1116, Z2, GW, UP, { color: 0xffe0b0 });
  m.box('wood', 1116, Z1, X2 - T, -150, GW, UP, { color: 0xffe0b0 });
  m.stairs('stone', 1116, 1276, 190, -150, UP, 12);
  // parapet with firing gaps, and the clown's face over the front door
  const p = (x1, z1, x2, z2, y1 = PTOP) => w(x1, z1, x2, z2, UP, y1, 'stripeYellow');
  p(X1, Z1, 890, Z1 + PT); p(990, Z1, X2 - T, Z1 + PT);
  p(X1, Z2 - PT, 890, Z2); p(990, Z2 - PT, 1116, Z2);
  p(X1, Z1 + PT, X1 + PT, -230); p(X1, 230, X1 + PT, Z2 - PT);
  p(1096, -130, 1116, Z2 - PT);
  m.prop('clown', X1 + 10, 0, PT, 280, 230, { y: UP });
  m.crate(900, 60, 52, UP);
  m.crate(860, -180, 48, UP);
}

// ---- north: three game stalls ----
for (const [x, mat] of [[-330, 'stripeRed'], [0, 'stripeYellow'], [330, 'stripeTeal']]) {
  m.box(mat, x - 130, -980, x + 130, -964, 0, 150);
  for (const s of [-1, 1]) m.box(mat, x + s * 122 - 8, -964, x + s * 122 + 8, -836, 0, 150);
  m.box('wood', x - 114, -860, x + 114, -836, 0, 42, { color: 0xffe0b0 });
  m.box('wood', x - 138, -988, x + 138, -826, 150, 160, { color: 0xd98a5a });
}

// ---- north-west: bumper cars under a roof ----
for (const x of [-1308, -1030, -752]) for (const z of [-1028, -652]) m.box('siding', x - 12, z - 12, x + 12, z + 12, 0, 190, { color: 0xffd23a });
m.box('siding', -1340, -1060, -720, -620, 190, 210, { color: 0xff6a4a });
for (const z of [-1028, -652]) for (const [a, b] of [[-1296, -1130], [-930, -764]]) m.box('siding', a, z - 7, b, z + 7, 0, 36, { color: 0x3aa0ff });
for (const x of [-1308, -752]) for (const [a, b] of [[-1016, -910], [-770, -664]]) m.box('siding', x - 7, a, x + 7, b, 0, 36, { color: 0x3aa0ff });
[[-1180, -900, 0], [-1030, -800, 1], [-880, -930, 0], [-860, -740, 1], [-1200, -745, 0]].forEach(([x, z, turn], i) => m.prop('car', x, z, turn ? 50 : 76, turn ? 76 : 50, 42, { rot: turn * Math.PI / 2, color: i }));

// ---- north-east: the ghost train. A tunnel in from the west and out to the south, and a way across ----
{
  const c = { color: 0x7a5ab8 }, H = 160;
  m.box('siding', 640, -904, 860, -880, 0, H, c); m.box('siding', 980, -904, 1400, -880, 0, H, c);
  m.box('siding', 1376, -880, 1400, -560, 0, H, c);
  m.box('siding', 640, -740, 900, -560, 0, H, c); m.box('siding', 1020, -740, 1236, -560, 0, H, c);
  m.box('siding', 640, -904, 1400, -560, H, 200, { color: 0x5a3f96 });
  m.prop('cart', 740, -854, 96, 46, 52);
  m.prop('cart', 1350, -690, 46, 96, 52, { rot: Math.PI / 2 });
}

// ---- south: the entrance, tickets and the fountain ----
for (const s of [-1, 1]) m.box('siding', s * 190 - 30, 1140, s * 190 + 30, 1200, 0, 330, { color: 0xffd23a });
m.prop('tickets', -320, 930, 110, 110, 150);
m.prop('tickets', 320, 930, 110, 110, 150);
for (const [a, b] of [[104, 44], [44, 104], [78, 78]]) m.prop('hidden', 0, 660, a * 2, b * 2, 34);
m.prop('spout', 0, 660, 44, 44, 86, { y: 34 });

// ---- south-west: the food court ----
m.prop('truck', -1180, 1000, 230, 96, 130);
m.prop('icecream', -740, 1000, 104, 104, 124);
[[-1240, 720], [-1030, 790], [-820, 700], [-960, 960]].forEach(([x, z], i) => m.prop('table', x, z, 96, 60, 34, { color: i }));

// ---- south-east: the yard ----
m.container(800, 620, 1080, 740, 0x2d9fd6, 112, m.solids);
m.container(1230, 560, 1350, 830, 0xff8a3a, 112, m.solids);
m.container(880, 930, 1150, 1050, 0x5fbf4c, 112, m.solids);
m.crate(700, 900); m.crate(716, 884, 56, 56); m.crate(1060, 780, 48);
m.prop('generator', 1430, 960, 120, 70, 76);
m.barrel(1205, 800, 0xf2603c); m.barrel(1200, 980, 0x3a9be0); m.barrel(1232, 992, 0xffc22e);

// ---- the lanes in between: hedges, carts, straw ----
const hedge = (x1, z1, x2, z2) => m.box('hedge', x1, z1, x2, z2, 0, 96);
hedge(-560, -580, -300, -544); hedge(270, -580, 500, -544);
hedge(-560, 380, -300, 416); hedge(300, 380, 560, 416);
m.prop('striker', -430, -190, 48, 48, 250);
m.prop('stall', 440, 190, 84, 52, 60, { color: 0 });
m.prop('stall', -420, 170, 52, 84, 60, { rot: Math.PI / 2, color: 1 });
m.prop('planter', 470, -330, 150, 44, 34); m.prop('planter', 0, 330, 180, 44, 34); m.prop('planter', 0, -420, 180, 44, 34);
m.prop('hay', -1560, 330, 60, 124, 54); m.prop('hay', -1560, -330, 60, 124, 54); m.prop('hay', -1200, 560, 124, 60, 54);
m.prop('hay', 1560, 240, 60, 124, 54); m.prop('hay', 560, 640, 60, 124, 54);
m.crate(1450, -280, 60); m.crate(1466, -264, 48, 60);
m.crate(-560, -900); m.crate(560, -1000); m.crate(-560, 1060); m.crate(560, 1100);
m.barrel(-600, -520, 0xffc22e); m.barrel(590, -430, 0x62bb4c); m.barrel(-1480, 880, 0xe85f9a);

// ---- second layout ----
[
  [-600, 560, -340, 680, 0xe85f9a], [250, -330, 370, -90, 0xffb330], [1480, -120, 1590, 140, 0xf25240],
  [-560, -400, -300, -280, 0x4a7fe0], [-1590, -160, -1480, 100, 0x5fbf4c], [300, 560, 420, 820, 0x2d9fd6],
].forEach((c) => m.container(...c));

export default {
  id: 'funfair',
  name: 'Funfair',
  blurb: 'Big top, fun house, ghost train',
  solids: m.solids,
  extras: m.extras,

  spawns: [
    [-1480, 0, -1100], [0, 0, -1100], [1480, 0, -1100], [-600, 0, -760], [560, 0, -740],
    [-1480, 0, 1100], [0, 0, 1080], [1480, 0, 1100], [-560, 0, 840], [560, 0, 860],
    [-1000, 0, 250], [1000, 0, 440], [800, 200, -260], [1300, 0, -810], [0, 0, 500], [-1000, 0, -545],
  ],
  waypoints: [
    [0, 0, -1080], [-640, 0, -1100], [640, 0, -1090], [-1450, 0, -1100], [1480, 0, -1080],     // 0-4 behind the stalls
    [0, 0, -760], [-440, 0, -740], [440, 0, -740], [-640, 0, -840], [580, 0, -810],            // 5-9 in front of them
    [-1480, 0, -560], [-1030, 0, -545], [-620, 0, -620], [-1085, 0, -880], [-1085, 0, -650], [-975, 0, -650], [-1085, 0, -1090], [-1380, 0, -840], [-690, 0, -840], // 10-18 bumper cars
    [790, 0, -790], [940, 0, -800], [940, 0, -960], [960, 0, -650], [960, 0, -480], [1306, 0, -810], [1280, 0, -640], [1300, 0, -470], // 19-26 ghost train
    [1490, 0, -640], [1400, 0, -120], [1380, 0, 0], [1380, 0, 420], [1490, 0, 480],            // 27-31 E lane
    [600, 0, -480], [600, 0, 0], [600, 0, 480], [380, 0, 0], [220, 0, -230], [220, 0, 230],    // 32-37 between carousel and fun house
    [-220, 0, -230], [-220, 0, 230], [-300, 0, 0], [-590, 0, 0], [-590, 0, -460], [-590, 0, 460], // 38-43 between carousel and big top
    [0, 0, -330], [0, 0, 220], [0, 0, 490], [-220, 0, 490], [220, 0, 490], [0, 0, 860], [0, 0, 1080], // 44-50 middle and entrance
    [-760, 0, 0], [-1000, 0, -200], [-1000, 0, 220], [-1230, 0, 0], [-1420, 0, 0], [-1000, 0, 540], // 51-56 big top
    [-1440, 0, 560], [-1400, 0, 860], [-1480, 0, 1100], [-1100, 0, 880], [-640, 0, 860], [-640, 0, 1120], [-900, 0, 1120], [-1000, 0, 660], // 57-64 food court
    [240, 0, 1060], [640, 0, 760], [640, 0, 1100], [1000, 0, 450], [1150, 0, 700], [1150, 0, 880], [1000, 0, 850], [1230, 0, 1110], [1480, 0, 1100], [1480, 0, 780], // 65-74 yard
    [780, 0, 0], [900, 0, -80], [900, 0, 80], [1000, 0, -260], [1000, 0, 260], [1050, 0, 0],   // 75-80 fun house
    [1190, 0, 250], [1190, 200, -240], [1000, 200, -240], [790, 200, 0], [1030, 200, 120], [960, 200, 265], // 81-86 stairs and deck
    [-240, 0, 860], [500, 0, 480], [-240, 0, 1080],                                            // 87-89
    [-1060, 0, 0], [-940, 0, 0], [1290, 0, 900], [790, 200, 230], [1030, 200, -60], [115, 14, 0], [-115, 14, 0], // 90-96
  ],
  pickups: [
    { id: 1, kind: 'damage', x: 112, y: 14, z: 0 },       // on the carousel
    { id: 2, kind: 'damage', x: 800, y: 200, z: 270 },    // deck of the fun house
    { id: 3, kind: 'speed', x: -1000, y: 0, z: -200 },    // the ring
    { id: 4, kind: 'speed', x: 1300, y: 0, z: -640 },     // ghost train
    { id: 5, kind: 'health', x: -160, y: 0, z: -900 },    // between the stalls
    { id: 6, kind: 'health', x: 1150, y: 0, z: 800 },     // yard
    { id: 7, kind: 'health', x: -1420, y: 0, z: 60 },
    { id: 8, kind: 'health', x: 600, y: 0, z: -200 },
    { id: 9, kind: 'armor', x: -900, y: 0, z: 830 },      // food court
    { id: 10, kind: 'armor', x: -1030, y: 0, z: -960 },   // bumper cars
    { id: 11, kind: 'armor', x: 1490, y: 0, z: -400 },
  ],

  // ---- zombie co-op ----
  squad: [[780, 0], [780, -60], [780, 60], [900, -60], [900, 60], [1040, -60], [900, 120], [900, -120]],
  zombieSpawns: [
    [-1450, -1130], [-870, -1130], [-300, -1130], [300, -1130], [870, -1100], [1450, -1100],
    [-1450, 1130], [-870, 1130], [-90, 1130], [90, 1130], [800, 1130], [1450, 1130],
    [-1530, -640], [-1530, 180], [-1530, 640],
    [1530, -640], [1530, -190], [1530, 640],
  ],
  shops: [
    ['m4', 765, 0, -265], ['mp9', 765, 0, 265], ['armor', 895, 0, -265], ['nova', 895, 0, 265],
    ['deagle', 1055, 0, -120], ['awp', 765, 200, -265], ['m249', 765, 200, 190], ['box', 1050, 0, 90],
    ['ak', 165, 0, -900], ['forge', -1000, 0, 120], ['sawed', 460, 0, 120], ['p90', 200, 0, -280],
    ['vigor', 1330, 0, -840], ['hands', -860, 0, 1040], ['legs', -590, 0, 260], ['wind', 1190, 0, 390],
  ],
  barricades: [ // the doors of the fun house
    { id: 1, x1: 700, z1: -75, x2: 724, z2: 75 },
    { id: 2, x1: 920, z1: -330, x2: 1080, z2: -306 },
    { id: 3, x1: 920, z1: 306, x2: 1080, z2: 330 },
    { id: 4, x1: 1276, z1: 196, x2: 1300, z2: 306 },
  ],

  // ---- looks ----
  sites: [['A', 1000, 0], ['B', -1000, 0]],
  radar: {
    ground: '#a9d86e', wall: '#7a86d8',
    areas: [['#f5e3b8', -640, -760, 640, -480], ['#f5e3b8', -640, 430, 640, 560], ['#f5e3b8', -640, -760, -560, 1120], ['#f5e3b8', 560, -760, 640, 1120], ['#f5e3b8', -120, 560, 120, 1200], ['#ffd9c8', -1350, -450, -650, 450], ['#cdeef0', 700, -330, 1300, 330]],
  },
  roofed: [
    { rect: [-1330, -430, -670, 430], reach: [150, 150, 150, 150], top: 130 },
    { rect: [724, -306, 1092, 306], reach: [90, 90, 0, 90], top: 184 },
    { rect: [640, -880, 1376, -560], reach: [200, 90, 0, 120], top: 160 },
    { rect: [-1340, -1060, -720, -620], reach: [170, 170, 170, 170], top: 190 },
  ],
  lamps: [
    [780, 168, 0], [1000, 168, -110], [1000, 168, 110], [900, 168, -230], [900, 168, 230],
    [800, 146, -810], [1060, 146, -810], [1306, 146, -760],
    [-1030, 176, -840], [-1180, 176, -840], [-880, 176, -840], [-1000, 176, 0],
  ],
  lampColor: [1, 0.66, 0.34],
  beacons: [
    [700, 160, -200, -1, 0], [1300, 170, 100, 1, 0], [-650, 164, -260, 1, 0], [-1600, 220, 300, 1, 0],
    [0, 140, -980, 0, -1], [1020, 140, -560, 0, 1], [640, 172, 200, 0, 0], [160, 260, 1170, -1, 0],
  ],
  mood: {
    day: { hemiSky: 0xbfcbff, hemiGround: 0xb8d890, fog: 0xcdeeF0 },
    zombie: { hemiSky: 0x7f9ae8, hemiGround: 0x5f7a86, dlColor: 0xa8f0d8, fog: 0x3f5686 },
  },
  sky: {
    day: {
      bands: ['#2f7be6', '#4aa4f2', '#7cc8f6', '#b4e4f4'], horizon: '#fff0dc', ground: '#9ed06a',
      cloud: ['#ffffff', '#c6d4f4', '#fff8ea'], hills: ['#a8c8e0', '#8cc8a0', '#74b85e'], seed: 29,
    },
    night: {
      bands: ['#101a44', '#1c3464', '#2d5a80', '#5a8a92'], horizon: '#f0a878', ground: '#2c4a52', stars: 520, seed: 31,
      cloud: ['#51719c', '#2b3f6e', '#8fb0b8'], hills: ['#3f6480', '#31506c', '#263d58'],
    },
  },
};
