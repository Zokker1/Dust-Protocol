// Gun models, built from primitives and merged per material. The same shapes serve as the
// first-person viewmodel (with arms and moving parts) and as the gun other players hold.
// Coordinates: x right, y up, -z towards the muzzle; the pistol grip sits around z = +3.
import * as THREE from 'three';
import { Kit, merge } from './geo.js';
import { toonMaterial } from './toon.js';

const STEEL = 0xa3aac4, BLUED = 0x6a7296, BLACK = 0x444a68, BRIGHT = 0xe6ebfa;
const POLY = 0x363b58, POLY2 = 0x4e5680, WALNUT = 0xffd9a8, BAKELITE = 0xe0532e, OLIVE = 0x63bd4e;
const TEAL = 0x2cc0b2, GOLD = 0xffc53a, SKY = 0x4aa4ff, PINK = 0xf2558c, ORANGE = 0xff8a2e;
// The player's own arms match the guards' uniform.
const SLEEVE = 0x58b4ff, SLEEVE_DARK = 0x1d2f63, GLOVE = 0xf4f7ff, GLOVE_PAD = 0xcfd8f4, SKIN = 0xf6c49a;

// Picatinny rail: a base strip with teeth.
function rail(k, y, z0, z1, w = 1) {
  const len = Math.abs(z1 - z0), mid = (z0 + z1) / 2;
  k.box('metal', BLACK, [w, 0.3, len], [0, y, mid], { bev: 0 });
  for (let z = Math.min(z0, z1) + 0.4; z < Math.max(z0, z1) - 0.2; z += 0.75) k.box('metal', BLACK, [w + 0.1, 0.28, 0.4], [0, y + 0.27, z], { bev: 0 });
}

function triggerGuard(k, z, y = -1.9, len = 2.6) {
  k.box('metal', BLACK, [0.45, 0.2, len], [0, y - 0.75, z], { bev: 0.05 });
  k.box('metal', BLACK, [0.45, 0.9, 0.2], [0, y - 0.35, z - len / 2], { bev: 0.05 });
  k.box('metal', STEEL, [0.28, 1, 0.3], [0, y - 0.2, z + 0.15], { bev: 0.08, r: [-0.25, 0, 0] });
}

function curvedMag(k, { at, w, d, seg, count, tilt, bend, color, mat = 'metal' }) {
  let [, y, z] = at, a = tilt;
  for (let i = 0; i < count; i++) {
    k.box(mat, color, [w, seg + 0.35, d], [0, y - Math.cos(a) * seg / 2, z - Math.sin(a) * seg / 2], { r: [a, 0, 0], bev: 0.2 });
    k.box(mat, color, [w + 0.22, seg + 0.2, d * 0.28], [0, y - Math.cos(a) * seg / 2, z - Math.sin(a) * seg / 2], { r: [a, 0, 0], bev: 0.1 });
    y -= Math.cos(a) * seg; z -= Math.sin(a) * seg; a += bend;
  }
  k.box(mat, color, [w + 0.35, 0.5, d + 0.3], [0, y, z], { r: [a, 0, 0], bev: 0.12 });
}

const GUNS = {
  knife(k) {
    const s = new THREE.Shape();
    s.moveTo(0, -0.75); s.lineTo(7.2, -0.75); s.quadraticCurveTo(9.8, -0.5, 10.6, 0.95);
    s.quadraticCurveTo(8.6, 0.55, 6.8, 0.85); s.lineTo(0, 0.85); s.closePath();
    const blade = new THREE.ExtrudeGeometry(s, { depth: 0.12, bevelEnabled: true, bevelThickness: 0.16, bevelSize: 0.3, bevelSegments: 1, curveSegments: 8 });
    k.add('metal', BRIGHT, blade.translate(0, 0, -0.06), [0, 0.6, -1.9], [0, Math.PI / 2, 0]);
    k.box('metal', BLACK, [0.12, 0.3, 5], [0.2, 0.95, -5], { bev: 0.05 }).box('metal', BLACK, [0.12, 0.3, 5], [-0.2, 0.95, -5], { bev: 0.05 });
    k.box('metal', BLUED, [1.1, 3, 0.6], [0, 0.4, -1.6], { bev: 0.2 });
    k.cyl('poly', 0xe8432f, 0.78, 5, [0, 0.25, 1.1], { r2: 0.7 });
    for (let i = 0; i < 6; i++) k.cyl('poly', 0xffc53a, 0.88, 0.34, [0, 0.25, -0.7 + i * 0.75]);
    k.cyl('metal', BLUED, 0.92, 0.6, [0, 0.25, 3.8]);
  },

  usp(k) {
    k.box('poly', POLY2, [1.7, 1.5, 8], [0, -0.35, -0.3], { bev: 0.3 });
    k.box('poly', POLY, [1.72, 4.2, 2.3], [0, -2.6, 2.9], { r: [0.26, 0, 0], bev: 0.45 });
    for (let i = 0; i < 5; i++) k.box('poly', POLY2, [1.82, 0.22, 1.7], [0, -1.7 - i * 0.55, 2.7 + i * 0.15], { r: [0.26, 0, 0], bev: 0.05 });
    triggerGuard(k, 0.2, -0.75, 2.8);
    k.box('metal', BLACK, [1.1, 0.35, 3], [0, -1.15, -2.8], { bev: 0.05 });
    // suppressor
    k.cyl('metal', BLACK, 0.82, 6.6, [0, 1, -8.4], { seg: 16 });
    for (const z of [-5.4, -7.2, -9, -10.8]) k.cyl('metal', TEAL, 0.9, 0.34, [0, 1, z], { seg: 16 });
    k.cyl('glass', 0x140e1e, 0.42, 0.1, [0, 1, -11.75]);
    k.node('action');
    k.box('metal', TEAL, [1.7, 1.75, 9.2], [0, 1.05, -0.4], { bev: 0.28 });
    for (let i = 0; i < 6; i++) k.box('metal', 0x1f8f8c, [1.78, 1.2, 0.16], [0, 1.05, 2.2 + i * 0.34], { bev: 0 });
    k.box('metal', BLACK, [0.1, 0.75, 1.9], [0.86, 1.4, -0.9], { bev: 0 });
    k.box('metal', BLACK, [0.3, 0.55, 0.5], [0, 2.15, -4.4], { bev: 0.05 });
    k.box('metal', BLACK, [0.35, 0.55, 0.5], [0.42, 2.15, 3.6], { bev: 0.05 }).box('metal', BLACK, [0.35, 0.55, 0.5], [-0.42, 2.15, 3.6], { bev: 0.05 });
    k.box('glow', 0x8dff6a, [0.14, 0.14, 0.1], [0, 2.22, -4.13], { bev: 0 });
    k.box('metal', BLUED, [0.4, 0.9, 0.6], [0, 1.4, 4.4], { r: [-0.4, 0, 0], bev: 0.1 });
    k.node('mag');
    k.box('metal', STEEL, [1.2, 4, 1.7], [0, -2.7, 2.95], { r: [0.26, 0, 0], bev: 0.15 });
    k.box('poly', POLY, [1.75, 0.45, 2.5], [0, -4.75, 3.45], { r: [0.26, 0, 0], bev: 0.15 });
  },

  deagle(k) {
    k.box('metal', STEEL, [1.8, 1.7, 9], [0, -0.35, -0.6], { bev: 0.25 });
    k.box('metal', STEEL, [1.75, 4.2, 2.5], [0, -2.8, 3], { r: [0.24, 0, 0], bev: 0.4 });
    for (const x of [-0.95, 0.95]) k.box('wood', 0xffb877, [0.3, 3.5, 2.1], [x, -2.8, 3.02], { r: [0.24, 0, 0], bev: 0.14 });
    triggerGuard(k, 0.1, -0.95, 3);
    // fixed barrel with a ventilated-looking top rib
    k.box('metal', BRIGHT, [1.5, 2, 5], [0, 1.3, -4], { bev: 0.4 });
    k.box('metal', GOLD, [0.9, 0.35, 5], [0, 2.4, -4], { bev: 0.08 });
    for (let i = 0; i < 6; i++) k.box('metal', BLACK, [0.95, 0.2, 0.32], [0, 2.52, -6 + i * 0.75], { bev: 0 });
    k.cyl('glass', 0x140e1e, 0.5, 0.12, [0, 1.25, -6.5]);
    k.box('metal', BLACK, [0.3, 0.55, 0.6], [0, 2.75, -6], { bev: 0.05 });
    k.node('action');
    k.box('metal', BRIGHT, [2, 2.3, 6.2], [0, 1.25, 1.4], { bev: 0.42 });
    for (let i = 0; i < 6; i++) k.box('metal', GOLD, [2.08, 1.6, 0.18], [0, 1.2, 2.5 + i * 0.32], { bev: 0 });
    k.box('metal', BLACK, [0.35, 0.5, 0.5], [0.5, 2.6, 3.9], { bev: 0.05 }).box('metal', BLACK, [0.35, 0.5, 0.5], [-0.5, 2.6, 3.9], { bev: 0.05 });
    k.box('metal', BLUED, [0.5, 1.1, 0.7], [0, 1.6, 4.7], { r: [-0.5, 0, 0], bev: 0.1 });
    k.node('mag');
    k.box('metal', STEEL, [1.2, 4, 1.8], [0, -3, 3.05], { r: [0.24, 0, 0], bev: 0.15 });
    k.box('metal', GOLD, [1.7, 0.4, 2.6], [0, -5, 3.52], { r: [0.24, 0, 0], bev: 0.12 });
  },

  ak(k) {
    k.box('metal', BLUED, [1.9, 2.3, 12.4], [0, -0.15, 0.4], { bev: 0.16 });
    k.box('metal', BLUED, [1.75, 1.7, 8.8], [0, 1.05, 1.6], { bev: 0.62, seg: 3 });    // dust cover
    for (const z of [-0.8, 1.4, 3.6]) k.box('metal', BLACK, [1.85, 1.8, 0.35], [0, 1.05, z], { bev: 0.65, seg: 3 });
    k.box('metal', BLUED, [1.5, 1.2, 2.4], [0, 1.5, -4.2], { bev: 0.15 });            // rear sight block
    k.box('metal', BLACK, [0.9, 0.25, 2.6], [0, 2.25, -3.9], { r: [0.08, 0, 0], bev: 0.05 });
    k.box('metal', BLACK, [0.3, 0.45, 0.25], [0.36, 2.5, -2.7], { bev: 0 }).box('metal', BLACK, [0.3, 0.45, 0.25], [-0.36, 2.5, -2.7], { bev: 0 });
    k.box('wood', WALNUT, [2.2, 1.9, 6.6], [0, -0.35, -9.2], { bev: 0.6, seg: 2 });
    k.box('wood', WALNUT, [2.35, 0.7, 4.6], [0, -0.7, -9.2], { bev: 0.32, seg: 2 });
    k.cyl('wood', WALNUT, 0.95, 5.4, [0, 1.6, -8.9], { seg: 14 });
    k.box('metal', BLUED, [2.1, 2.2, 0.5], [0, 0, -12.6], { bev: 0.15 });
    k.cyl('metal', STEEL, 0.5, 2.6, [0, 1.6, -12.6]);
    k.cyl('metal', BLUED, 0.46, 9, [0, 0.5, -16.4]);
    k.box('metal', BLUED, [1.05, 2.1, 1.3], [0, 1.05, -14], { bev: 0.2 });            // gas block
    k.box('metal', BLUED, [0.95, 1.5, 0.9], [0, 0.95, -19.2], { bev: 0.18 });         // front sight
    k.cyl('metal', BLACK, 0.1, 1.2, [0, 2.1, -19.2], { axis: 'y' });
    for (const x of [-0.38, 0.38]) k.box('metal', BLUED, [0.16, 1.1, 0.6], [x, 2.05, -19.2], { bev: 0.04 });
    k.cyl('metal', BLACK, 0.6, 1.7, [0, 0.5, -21.2]).cyl('glass', 0x140e1e, 0.3, 0.06, [0, 0.5, -22.05]);
    k.cyl('metal', STEEL, 0.14, 8.4, [0, -0.25, -16.4]);                              // cleaning rod
    k.box('metal', STEEL, [0.14, 0.5, 4.4], [1.02, 0.3, 2.6], { r: [0.1, 0, 0], bev: 0.05 }); // selector
    for (const [z, y] of [[-3.6, -0.6], [4.8, -0.6], [5.6, 0.3]]) k.cyl('metal', BRIGHT, 0.2, 2.02, [0, y, z], { axis: 'x', seg: 8 });
    triggerGuard(k, 1.9, -1.2, 3);
    k.box('poly', BAKELITE, [1.5, 4, 1.9], [0, -3.1, 4.4], { r: [0.36, 0, 0], bev: 0.45, seg: 2 });
    k.box('wood', WALNUT, [1.6, 2.3, 6], [0, -0.75, 9.2], { r: [0.13, 0, 0], bev: 0.6, seg: 2 });
    k.box('wood', WALNUT, [1.6, 3.4, 4], [0, -1.7, 12.4], { r: [0.13, 0, 0], bev: 0.6, seg: 2 });
    k.box('metal', BLUED, [1.5, 3.5, 0.4], [0, -2, 14.5], { r: [0.13, 0, 0], bev: 0.1 });
    k.node('action');
    k.box('metal', BRIGHT, [0.3, 0.6, 3.2], [0.95, 0.75, -0.6], { bev: 0.1 });
    k.cyl('metal', BRIGHT, 0.24, 1.2, [1.6, 0.75, -1.7], { axis: 'x', seg: 8 });
    k.node('mag');
    curvedMag(k, { at: [0, -1.2, -2.2], w: 1.35, d: 2.7, seg: 1.35, count: 5, tilt: 0.12, bend: 0.13, color: BAKELITE });
  },

  m4(k) {
    k.box('metal', BLACK, [1.9, 1.7, 9.6], [0, 0.55, 1.2], { bev: 0.22 });            // upper
    k.box('metal', SKY, [1.7, 1.7, 8.4], [0, -0.85, 1.6], { bev: 0.22 });           // lower
    k.box('metal', BLACK, [1.75, 2.4, 3], [0, -1.4, -1.9], { bev: 0.2 });             // magwell
    k.box('metal', POLY, [0.1, 0.85, 2.4], [0.96, 0.7, -0.1], { bev: 0 });            // ejection port
    k.cyl('metal', BLUED, 0.42, 1.1, [1.05, 0.55, 2.9], { axis: 'x', seg: 10 });      // forward assist
    rail(k, 1.5, -3.6, 6);
    // quad-rail handguard
    k.cyl('poly', SKY, 1.35, 10.4, [0, 0.35, -9], { seg: 8 });
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2, x = Math.cos(a) * 1.3, y = 0.35 + Math.sin(a) * 1.3, wide = i % 2;
      for (let z = -13.6; z < -4.2; z += 0.9) k.box('poly', POLY, wide ? [1, 0.45, 0.5] : [0.45, 1, 0.5], [x, y, z], { bev: 0 });
    }
    k.cyl('metal', BLACK, 1.5, 0.6, [0, 0.35, -3.8], { seg: 16 });
    k.cyl('metal', BLUED, 0.42, 7, [0, 0.4, -17.2]);
    k.box('metal', BLACK, [0.9, 1.5, 1.2], [0, 0.7, -15.4], { bev: 0.15 });
    for (const s of [-1, 1]) k.box('metal', BLACK, [0.2, 1.9, 0.5], [0, 2, -15.4 + s * 0.55], { r: [s * 0.35, 0, 0], bev: 0.05 });
    k.cyl('metal', BLACK, 0.1, 0.8, [0, 2.9, -15.4], { axis: 'y', seg: 6 });
    k.cyl('metal', BLACK, 0.58, 1.9, [0, 0.4, -20.9]);
    for (let i = 0; i < 5; i++) k.box('metal', BLUED, [0.14, 1.24, 1.1], [0, 0.4, -20.9], { r: [0, 0, i * Math.PI / 5], bev: 0 });
    k.cyl('glass', 0x140e1e, 0.28, 0.06, [0, 0.4, -21.85]);
    // rear sight and holographic optic
    k.box('metal', BLACK, [1, 1, 0.7], [0, 2.3, 5], { bev: 0.12 });
    k.box('metal', POLY, [1.5, 0.7, 3], [0, 2.1, 0.6], { bev: 0.15 });
    for (const x of [-0.75, 0.75]) k.box('metal', POLY, [0.16, 1.5, 1.4], [x, 3.1, 0], { bev: 0.05 });
    k.box('metal', POLY, [1.66, 0.18, 1.4], [0, 3.85, 0], { bev: 0.05 });
    k.box('lens', 0x9fd8ff, [1.35, 1.25, 0.08], [0, 3.1, -0.2], { bev: 0 });
    k.box('glow', 0xff3a28, [0.09, 0.09, 0.05], [0, 3.05, -0.12], { bev: 0 });
    triggerGuard(k, 1.9, -1.35, 2.8);
    k.box('poly', POLY, [1.5, 4, 2], [0, -3.4, 4.4], { r: [0.34, 0, 0], bev: 0.45, seg: 2 });
    k.cyl('metal', BLACK, 0.72, 6, [0, 0.35, 8.8], { seg: 14 });
    k.box('poly', SKY, [1.5, 2.6, 4.6], [0, -0.35, 10.4], { bev: 0.4 });
    k.box('poly', POLY, [1.4, 3.8, 1.6], [0, -1, 12.6], { bev: 0.35 });
    k.box('poly', 0x2a2e48, [1.45, 4, 0.5], [0, -1, 13.5], { bev: 0.2 });
    k.node('action');
    k.box('metal', BLUED, [1.9, 0.35, 0.9], [0, 1.35, 6.4], { bev: 0.1 });
    k.node('mag');
    curvedMag(k, { at: [0, -2.2, -1.9], w: 1.25, d: 2.4, seg: 1.5, count: 3, tilt: 0.1, bend: 0.1, color: STEEL });
  },

  nova(k) {
    k.box('metal', ORANGE, [1.9, 2.5, 9], [0, 0.1, 1.6], { bev: 0.4, seg: 2 });
    k.box('metal', BLACK, [0.1, 0.9, 2.8], [0.95, 0.4, 0.4], { bev: 0 });
    k.cyl('metal', BLUED, 0.62, 19.6, [0, 0.8, -12.5], { seg: 16 });
    k.cyl('metal', BLACK, 0.62, 15, [0, -0.6, -10], { seg: 16 });
    k.cyl('metal', BLUED, 0.7, 0.8, [0, -0.6, -17.6], { seg: 16 });
    k.box('metal', BLACK, [0.5, 2.1, 0.8], [0, 0.1, -16.2], { bev: 0.15 });
    k.cyl('glow', 0xffa038, 0.16, 0.5, [0, 1.6, -21.6], { seg: 8 });
    k.cyl('glass', 0x140e1e, 0.46, 0.06, [0, 0.8, -22.35], { seg: 16 });
    k.box('metal', BLACK, [0.7, 0.35, 1.4], [0, 1.5, -1], { bev: 0.08 });
    triggerGuard(k, 2.9, -1.15, 3);
    k.box('poly', POLY, [1.5, 3.4, 2.1], [0, -2.2, 6], { r: [0.75, 0, 0], bev: 0.5, seg: 2 });
    k.box('poly', ORANGE, [1.6, 2.7, 6.2], [0, -1.4, 10], { r: [0.16, 0, 0], bev: 0.5, seg: 2 });
    k.box('poly', 0x2a2e48, [1.6, 3.4, 0.7], [0, -2.1, 13.3], { r: [0.16, 0, 0], bev: 0.2 });
    for (let i = 0; i < 3; i++) k.cyl('shell', 0xf2453a, 0.42, 2, [-1.25, 0.3, 0 + i * 1.1], { axis: 'y', seg: 10 });
    k.node('action'); // pump
    k.box('poly', POLY2, [2.1, 2, 5.6], [0, -0.7, -9], { bev: 0.6, seg: 2 });
    for (let i = 0; i < 8; i++) k.box('poly', POLY, [2.24, 1.5, 0.3], [0, -0.75, -11.4 + i * 0.68], { bev: 0.1 });
  },

  awp(k) {
    k.box('poly', OLIVE, [2.1, 2.5, 15], [0, -0.6, -1.4], { bev: 0.55, seg: 2 });      // chassis
    k.box('poly', OLIVE, [1.8, 1.7, 5.4], [0, -0.55, -10.6], { bev: 0.5, seg: 2 });
    k.cyl('metal', BLUED, 0.85, 8, [0, 0.75, -0.4], { seg: 16 });                       // action
    k.cyl('metal', BLUED, 0.72, 5, [0, 0.75, -6.6], { r2: 0.55, seg: 16 });
    k.cyl('metal', BLUED, 0.52, 17, [0, 0.75, -17], { r2: 0.42, seg: 16 });
    for (let i = 0; i < 6; i++) {
      const a = i * Math.PI / 3;
      k.box('metal', BLACK, [0.16, 0.16, 11], [Math.cos(a) * 0.5, 0.75 + Math.sin(a) * 0.5, -16], { bev: 0 });
    }
    k.box('metal', BLACK, [1.35, 1.1, 2.4], [0, 0.75, -26.4], { bev: 0.2 });            // muzzle brake
    for (const z of [-25.8, -26.6]) k.box('glass', 0x140e1e, [1.4, 0.6, 0.32], [0, 0.75, z], { bev: 0 });
    // thumbhole stock
    k.box('poly', OLIVE, [1.7, 1.6, 8], [0, 0.15, 9.6], { bev: 0.5, seg: 2 });
    k.box('poly', OLIVE, [1.7, 1.2, 7], [0, -3.2, 9.8], { r: [-0.18, 0, 0], bev: 0.45, seg: 2 });
    k.box('poly', OLIVE, [1.7, 4.6, 1.8], [0, -1.5, 12.9], { bev: 0.4 });
    k.box('poly', 0x2a2e48, [1.7, 4.8, 0.8], [0, -1.5, 14], { bev: 0.25 });
    k.box('poly', OLIVE, [1.6, 4.2, 2.1], [0, -2.9, 5.4], { r: [0.32, 0, 0], bev: 0.5, seg: 2 });
    k.box('poly', 0xffc53a, [1.3, 0.9, 4], [0, 1.2, 9.4], { bev: 0.35 });               // cheek rest
    triggerGuard(k, 2.9, -1.4, 3);
    // scope
    rail(k, 1.65, -3.6, 3.6);
    k.cyl('metal', BLACK, 0.7, 7.4, [0, 3.3, -0.6], { seg: 18 });
    k.cyl('metal', BLACK, 1.15, 3, [0, 3.3, -5.4], { seg: 18 }).cyl('metal', BLACK, 0.7, 1.2, [0, 3.3, -3.6], { r2: 1.15, seg: 18 });
    k.cyl('metal', BLACK, 0.98, 2.4, [0, 3.3, 3.8], { seg: 18 });
    k.cyl('metal', BLUED, 0.42, 1.1, [0, 4.2, -0.8], { axis: 'y', seg: 12 }).cyl('metal', BLUED, 0.42, 1.1, [0.9, 3.3, -0.8], { axis: 'x', seg: 12 });
    k.cyl('lens', 0x6f8dff, 1, 0.1, [0, 3.3, -6.92], { seg: 18 }).cyl('lens', 0x7fa8ff, 0.8, 0.1, [0, 3.3, 5.02], { seg: 18 });
    for (const z of [-2.4, 1.6]) k.box('metal', BLUED, [1.3, 1.9, 0.9], [0, 2.7, z], { bev: 0.2 });
    // folded bipod
    for (const x of [-0.75, 0.75]) k.cyl('metal', BLACK, 0.24, 6.4, [x, -1.8, -10.4], { r: [0.04, 0, 0], seg: 8 });
    k.box('metal', BLACK, [2, 0.7, 1], [0, -1.6, -13.3], { bev: 0.15 });
    k.node('action'); // bolt
    k.cyl('metal', BRIGHT, 0.5, 3.4, [0, 0.8, 3.6], { seg: 12 });
    k.limb('metal', BRIGHT, [0.5, 0.8, 3.4], [2, -0.1, 3.9], 0.2, 0.2, 8);
    k.add('metal', BLACK, new THREE.SphereGeometry(0.46, 10, 8), [2.1, -0.2, 3.95]);
    k.node('mag');
    k.box('metal', BLACK, [1.4, 3, 3.6], [0, -2.9, -1.4], { bev: 0.2 });
    k.box('metal', BLACK, [1.6, 0.4, 3.9], [0, -4.4, -1.4], { bev: 0.12 });
  },

  mp9(k) {
    k.box('poly', PINK, [1.8, 2.6, 10], [0, 0.4, -0.6], { bev: 0.4, seg: 2 });
    k.box('metal', BLACK, [0.1, 0.8, 2.2], [0.92, 0.9, -1.4], { bev: 0 });
    rail(k, 1.75, -5, 3.6);
    k.box('poly', POLY, [1.5, 1.4, 3.2], [0, -1.1, -4.2], { bev: 0.35 });
    k.box('poly', POLY, [1.1, 2.6, 1.3], [0, -2.5, -4.6], { r: [-0.12, 0, 0], bev: 0.35 }); // foregrip
    k.cyl('metal', BLACK, 0.72, 1.6, [0, 0.6, -6.1], { seg: 14 });
    k.cyl('metal', BLUED, 0.42, 3.6, [0, 0.6, -8.6]).cyl('glass', 0x140e1e, 0.26, 0.06, [0, 0.6, -10.45]);
    k.box('metal', BLACK, [0.3, 0.8, 0.3], [0, 2.4, -4.6], { bev: 0.05 }).box('metal', BLACK, [0.9, 0.7, 0.4], [0, 2.3, 3.2], { bev: 0.08 });
    triggerGuard(k, 1.4, -0.75, 2.6);
    k.box('poly', POLY, [1.6, 4, 2.3], [0, -2.6, 3.6], { r: [0.2, 0, 0], bev: 0.45, seg: 2 });
    k.box('poly', POLY, [0.4, 0.8, 7], [0.75, 0.9, 7.6], { bev: 0.12 }).box('poly', POLY, [0.4, 0.8, 7], [-0.75, 0.9, 7.6], { bev: 0.12 });
    k.box('poly', PINK, [1.8, 3.4, 0.7], [0, -0.2, 11.2], { bev: 0.25 });
    k.node('action');
    k.box('metal', BLUED, [1.3, 0.5, 0.8], [0, 1.6, 4.6], { bev: 0.1 });
    k.node('mag');
    k.box('poly', 0xffc53a, [1.1, 5.4, 1.7], [0, -3, -0.9], { r: [0.08, 0, 0], bev: 0.2 });
    k.box('poly', POLY, [1.3, 0.5, 2], [0, -5.7, -1.1], { r: [0.08, 0, 0], bev: 0.12 });
  },

  m249(k) {
    k.box('metal', GOLD, [2.4, 2.9, 14], [0, 0, 0.6], { bev: 0.25 });
    k.box('metal', BLUED, [2.5, 0.9, 7.4], [0, 1.8, 1.4], { bev: 0.3 });                // feed cover
    rail(k, 2.4, -1.4, 4.6);
    k.box('poly', GOLD, [2.3, 2, 7], [0, -0.7, -9.4], { bev: 0.45, seg: 2 });
    k.box('metal', BLACK, [2, 0.7, 7], [0, 1.1, -9.4], { bev: 0.2 });
    for (let i = 0; i < 6; i++) k.box('glass', 0x140e1e, [2.1, 0.3, 0.6], [0, 1.15, -12 + i * 1.05], { bev: 0 });
    k.cyl('metal', BLUED, 0.62, 12, [0, 0.6, -17], { seg: 14 });
    for (let z = -20; z < -13; z += 1.2) k.cyl('metal', BLACK, 0.72, 0.4, [0, 0.6, z], { seg: 14 });
    k.cyl('metal', BLACK, 0.74, 2.2, [0, 0.6, -23.9], { seg: 12 }).cyl('glass', 0x140e1e, 0.4, 0.06, [0, 0.6, -25.05]);
    k.cyl('metal', STEEL, 0.4, 7.4, [0, -0.7, -16], { seg: 10 });                        // gas tube
    k.box('metal', BLACK, [0.8, 2.2, 0.7], [0, 1.6, -21.6], { bev: 0.12 }).box('glow', 0xff5040, [0.26, 0.8, 0.3], [0, 3, -21.6], { bev: 0 });
    k.limb('metal', BLACK, [0.8, 1.6, -5.6], [2.5, 2, -7], 0.25, 0.25, 8).limb('poly', POLY, [2.5, 2, -7], [2.5, 2, -10.4], 0.45, 0.45, 10); // carry handle, folded out of the sights
    for (const x of [-0.9, 0.9]) k.limb('metal', BLACK, [x * 0.6, -1.4, -19.5], [x * 1.4, -2.2, -12], 0.24, 0.24, 8);
    triggerGuard(k, 2.4, -1.4, 3);
    k.box('poly', POLY, [1.6, 4, 2.1], [0, -3.4, 4.8], { r: [0.3, 0, 0], bev: 0.45, seg: 2 });
    k.box('poly', POLY, [1.8, 2.4, 6.6], [0, -0.3, 10.4], { bev: 0.4 }).box('poly', POLY, [1.8, 4, 1.4], [0, -0.9, 13], { bev: 0.35 });
    for (let i = 0; i < 7; i++) k.cyl('brass', 0xffd060, 0.2, 2.2, [-1.5 - Math.sin(i * 0.28) * 0.5, 1.2 - i * 0.42, -1.2 + (i % 2) * 0.05], { seg: 8 });
    k.node('action');
    k.box('metal', STEEL, [0.9, 0.5, 1.2], [1.5, 0.6, 2.6], { bev: 0.1 });
    k.node('mag');
    k.box('poly', 0xe8432f, [3.6, 3.8, 5], [-0.7, -3.4, -1.2], { bev: 0.35 });
    k.box('poly', 0x8f2a2a, [3.7, 0.5, 5.1], [-0.7, -2, -1.2], { bev: 0.1 }).box('poly', 0x8f2a2a, [3.7, 0.5, 5.1], [-0.7, -4.8, -1.2], { bev: 0.1 });
  },

  p90(k) {
    k.box('poly', SKY, [2, 3, 13], [0, -0.2, 1], { bev: 0.7, seg: 2 });
    k.box('poly', POLY, [2.1, 1.5, 8], [0, -1.7, 3.8], { bev: 0.5, seg: 2 });
    k.box('poly', POLY, [1.5, 3.4, 1.9], [0, -2.9, 0.9], { r: [0.1, 0, 0], bev: 0.45, seg: 2 });
    k.box('poly', POLY, [1.5, 1.9, 2], [0, -1.9, -3.5], { r: [-0.4, 0, 0], bev: 0.4 }); // for the left hand
    triggerGuard(k, -1.3, -1.4, 2.4);
    k.cyl('metal', BLUED, 0.5, 4.4, [0, 0.2, -7.4]).cyl('metal', BLACK, 0.68, 1.5, [0, 0.2, -9.4], { seg: 14 }).cyl('glass', 0x140e1e, 0.4, 0.06, [0, 0.2, -10.18]);
    k.box('metal', BLACK, [0.9, 0.5, 5.4], [0, 2.7, -1.8], { bev: 0.12 }).cyl('metal', BLACK, 0.75, 3.4, [0, 3.7, -1.8], { seg: 16 });
    k.cyl('lens', 0x7fa8ff, 0.6, 0.08, [0, 3.7, -0.08], { seg: 16 }).box('glow', 0xff5040, [0.16, 0.16, 0.1], [0, 3.7, -3.4], { bev: 0 });
    k.box('poly', 0x2a2e48, [2, 3.4, 0.7], [0, -0.5, 7.7], { bev: 0.2 });
    k.node('action');
    k.box('metal', STEEL, [0.4, 0.5, 1], [1.1, 0.6, -2.6], { bev: 0.1 });
    k.node('mag'); // lies on top, rounds showing
    k.box('poly', GOLD, [1.5, 0.8, 10.4], [0, 1.7, 2.2], { bev: 0.25 });
    for (let i = 0; i < 9; i++) k.cyl('brass', 0xffd060, 0.22, 1.56, [0, 1.86, -2.2 + i * 1.05], { axis: 'x', seg: 8 });
  },

  sawed(k) {
    for (const x of [-0.72, 0.72]) k.cyl('metal', BLUED, 0.7, 11.6, [x, 0.6, -8.3], { seg: 16 }).cyl('glass', 0x140e1e, 0.52, 0.06, [x, 0.6, -14.12], { seg: 16 });
    k.box('metal', BLACK, [0.5, 0.35, 11], [0, 1.25, -8.2], { bev: 0.08 }).cyl('glow', 0xffa038, 0.2, 0.4, [0, 1.6, -13.4], { seg: 8 });
    k.box('metal', STEEL, [2.7, 2.6, 5], [0, 0, -0.4], { bev: 0.4, seg: 2 });
    for (const x of [-1.36, 1.36]) k.box('metal', GOLD, [0.1, 1.3, 3], [x, 0.1, -0.5], { bev: 0 });
    for (const x of [-0.7, 0.7]) k.box('metal', BLACK, [0.5, 1.2, 0.7], [x, 1.5, 1.9], { r: [0.5, 0, 0], bev: 0.12 }); // hammers
    triggerGuard(k, 1.8, -1.1, 3);
    k.box('wood', WALNUT, [1.8, 4.6, 2.5], [0, -2, 4], { r: [0.75, 0, 0], bev: 0.6, seg: 2 });
    k.box('metal', GOLD, [1.9, 0.5, 2.6], [0, -3.6, 5.6], { r: [0.75, 0, 0], bev: 0.15 });
    k.node('action');
    k.box('wood', WALNUT, [2.5, 1.7, 5.4], [0, -0.55, -6.6], { bev: 0.6, seg: 2 });
    k.node('mag');
    for (const x of [-0.72, 0.72]) k.cyl('shell', 0xf2453a, 0.55, 1.5, [x, 0.6, 1.7], { seg: 12 }).cyl('brass', 0xffd060, 0.6, 0.3, [x, 0.6, 2.5], { seg: 12 });
  },

  thumper(k) { // a revolver for grenades
    k.cyl('metal', BLUED, 1.5, 9, [0, 0.5, -11.5], { seg: 18 }).cyl('metal', ORANGE, 1.74, 1.3, [0, 0.5, -15.4], { seg: 18 }).cyl('glass', 0x140e1e, 1.25, 0.06, [0, 0.5, -16.08], { seg: 18 });
    k.box('metal', BLACK, [1.3, 1, 10], [0, 2.7, -1.6], { bev: 0.3 });
    k.box('metal', BLACK, [1.8, 3.8, 1.2], [0, 0.5, 2.4], { bev: 0.3 }).box('metal', BLACK, [1.8, 3.8, 1], [0, 0.5, -6.6], { bev: 0.3 });
    for (const [x, z] of [[-0.45, 2.4], [0.45, 2.4], [0, -6.8]]) k.box('metal', BLACK, [0.3, 0.9, 0.4], [x, 3.4, z], { bev: 0.06 });
    k.box('glow', 0xffa038, [0.2, 0.3, 0.1], [0, 3.7, -6.55], { bev: 0 });
    triggerGuard(k, 2.6, -1.5, 3);
    k.box('poly', POLY, [1.6, 4, 2.2], [0, -3, 5], { r: [0.3, 0, 0], bev: 0.45, seg: 2 });
    k.box('poly', OLIVE, [1.8, 2.6, 7], [0, -0.2, 7.4], { bev: 0.45, seg: 2 }).box('poly', 0x2a2e48, [1.9, 4, 0.8], [0, -0.7, 11], { bev: 0.25 });
    k.box('poly', OLIVE, [2, 1.6, 5], [0, -1.6, -9.8], { bev: 0.5, seg: 2 });
    k.node('action');
    k.box('metal', STEEL, [0.5, 1.2, 0.6], [0, 2.6, 3.2], { r: [0.4, 0, 0], bev: 0.1 });
    k.node('mag');
    k.cyl('metal', OLIVE, 2.7, 6.6, [0, -0.1, -2.1], { seg: 20 });
    for (let i = 0; i < 6; i++) {
      const a = i * Math.PI / 3;
      k.cyl('metal', BLACK, 0.5, 6.7, [Math.cos(a) * 2.6, -0.1 + Math.sin(a) * 2.6, -2.1], { seg: 8 }).cyl('shell', GOLD, 0.72, 0.3, [Math.cos(a + 0.52) * 1.7, -0.1 + Math.sin(a + 0.52) * 1.7, 1.25], { seg: 12 });
    }
  },

  zapper(k) { // straight out of a science-fiction comic
    k.box('metal', TEAL, [2.6, 3, 8.4], [0, 0.4, 0.2], { bev: 1.1, seg: 3 });
    for (let i = 0; i < 4; i++) k.cyl('metal', GOLD, 1.95 - i * 0.3, 0.7, [0, 0.5, -5 - i * 1.9], { seg: 22 });
    k.cyl('glow', 0x8ff0ff, 0.55, 8.8, [0, 0.5, -8], { seg: 12 }).add('glow', 0xd6fbff, new THREE.SphereGeometry(1.05, 14, 10), [0, 0.5, -12.6]);
    k.box('metal', PINK, [0.45, 2.6, 4], [0, 2.4, 1.4], { r: [-0.35, 0, 0], bev: 0.18 });
    for (const x of [-1.4, 1.4]) k.box('metal', PINK, [0.4, 1.4, 4], [x, 0.4, 2.4], { r: [0, x * 0.12, 0], bev: 0.15 }).cyl('glow', 0xfff06a, 0.55, 0.3, [x * 0.95, 0.6, -1.6], { axis: 'x', seg: 14 });
    triggerGuard(k, 0.9, -1.1, 2.8);
    k.box('poly', PINK, [1.7, 4.2, 2.3], [0, -2.8, 3.6], { r: [0.25, 0, 0], bev: 0.5, seg: 2 });
    k.box('poly', POLY, [1.6, 1.5, 4], [0, -1.5, -5.2], { bev: 0.5, seg: 2 });
    k.node('action');
    k.box('metal', STEEL, [0.8, 0.4, 1.4], [0, 2, 3.8], { bev: 0.1 });
    k.node('mag');
    k.cyl('glow', 0x8ff0ff, 0.75, 2.6, [0, -2.3, -1.3], { axis: 'y', seg: 12 }).cyl('metal', BLACK, 1, 0.6, [0, -3.8, -1.3], { axis: 'y', seg: 14 }).cyl('metal', BLACK, 1, 0.5, [0, -1.1, -1.3], { axis: 'y', seg: 14 });
  },

  bass(k) { // half boombox, half cannon
    const VIOLET = 0x6a3ac0, NIGHT = 0x2a1650;
    k.box('poly', VIOLET, [5.4, 4.8, 9], [0, 0.2, -2.4], { bev: 0.8, seg: 3 });
    k.cyl('metal', GOLD, 2.5, 1.4, [0, 0.4, -7.6], { r2: 3.3, seg: 28 }).cyl('poly', NIGHT, 2.7, 0.3, [0, 0.4, -8.35], { seg: 28 }).cyl('metal', GOLD, 1.5, 0.3, [0, 0.4, -8.5], { seg: 22 }).cyl('glow', 0xff5fd0, 1, 0.3, [0, 0.4, -8.66], { seg: 18 });
    k.box('poly', NIGHT, [4.2, 0.5, 5.6], [0, 2.6, -2.2], { bev: 0.15 });
    for (let i = 0; i < 5; i++) k.box('glow', [0x7de8ff, 0x6fd050, 0xffd02e, 0xff8a2e, 0xff5fd0][i], [0.55, 0.25, 1.4 + ((i * 7) % 4) * 0.9], [-1.6 + i * 0.8, 2.92, -0.2 - (1.4 + ((i * 7) % 4) * 0.9) / 2], { bev: 0 });
    for (const x of [-2.4, 2.4]) k.limb('metal', STEEL, [x, 2.4, -5.4], [x, 4, -4.4], 0.28, 0.28, 8).limb('metal', STEEL, [x, 2.4, 1], [x, 4, 0], 0.28, 0.28, 8);
    k.limb('metal', STEEL, [-2.4, 4, -4.4], [2.4, 4, -4.4], 0.3, 0.3, 8);
    triggerGuard(k, 2.4, -1.9, 3);
    k.box('poly', POLY, [1.7, 4.2, 2.3], [0, -3.6, 4.6], { r: [0.25, 0, 0], bev: 0.5, seg: 2 });
    k.box('poly', NIGHT, [2.6, 2.4, 6], [0, -0.2, 5], { bev: 0.6, seg: 2 });
    k.node('action');
    k.cyl('metal', BRIGHT, 0.7, 0.5, [2.9, 1, -1], { axis: 'x', seg: 14 });
    k.node('mag'); // a cassette
    k.box('poly', 0xf4f7ff, [0.7, 2.6, 4], [-2.9, 0.2, -2.4], { bev: 0.2 });
    for (const z of [-3.4, -1.4]) k.cyl('metal', PINK, 0.55, 0.8, [-2.95, 0.2, z], { axis: 'x', seg: 12 });
  },
};

// Hand positions: right = grip hand, left = support hand, each [x, y, z] plus where the sleeve goes.
const LONG = { right: [0, -2.9, 4.6], left: [0, -1.5, -9] };
const HANDS = {
  knife: { right: [0, 0.1, 1] },
  usp: { right: [0, -2.4, 3.2], left: [-0.7, -2.9, 2.2], cup: true },
  deagle: { right: [0, -2.6, 3.4], left: [-0.8, -3.1, 2.4], cup: true },
  ak: LONG, m4: { right: [0, -3.2, 4.7], left: [0, -1.3, -9.6] },
  nova: { right: [0, -2.3, 6.2], left: [0, -2, -9], leftOnAction: true },
  awp: { right: [0, -2.8, 5.8], left: [0, -1.8, -9] },
  mp9: { right: [0, -2.4, 3.9], left: [0, -2.4, -4.6] },
  m249: { right: [0, -3.2, 5.1], left: [0, -2.1, -9.4] },
  p90: { right: [0, -3, 1.2], left: [0, -2.4, -3.2] },
  sawed: { right: [0, -2.4, 4.6], left: [0, -1.5, -6.8], leftOnAction: true },
  thumper: { right: [0, -2.9, 5.2], left: [0, -2.5, -9.6] },
  zapper: { right: [0, -2.6, 3.8], left: [0, -2.3, -5] },
  bass: { right: [0, -3.4, 4.8], left: [0, -2.6, -4.6] },
};

// A gloved fist and forearm. side: 1 = right hand, -1 = left.
function hand(k, [x, y, z], side, under) {
  if (under) { // palm up, supporting the gun from below
    k.box('cloth', GLOVE, [3, 1.2, 3.4], [x - 0.2, y - 0.5, z], { bev: 0.5, seg: 2 });
    for (let i = 0; i < 4; i++) {
      const fz = z - 1.3 + i * 0.86;
      k.limb('cloth', GLOVE, [x + 1.2, y - 0.3, fz], [x + 1.75, y + 1.1, fz], 0.46, 0.42, 8);
      k.limb('cloth', GLOVE_PAD, [x + 1.75, y + 1.1, fz], [x + 1.25, y + 2, fz], 0.42, 0.36, 8);
    }
    k.limb('cloth', GLOVE, [x - 1.5, y - 0.2, z + 1], [x - 1.6, y + 1.5, z - 0.4], 0.55, 0.45, 8);
    k.limb('cloth', GLOVE, [x - 0.4, y - 0.7, z + 1], [x - 2.2, y - 2.2, z + 4], 1.25, 1.2, 10);
    sleeve(k, [x - 2.2, y - 2.2, z + 4], [x - 9.4, y - 9.2, z + 17]);
    return;
  }
  k.box('cloth', GLOVE, [1.1, 3.1, 2.9], [x + side * 1.15, y, z + 0.4], { bev: 0.45, seg: 2, r: [0.3, 0, 0] });
  for (let i = 0; i < 4; i++) { // fingers wrap round the front of the grip
    const fy = y + 1 - i * 0.78, fz = z - 0.9 + i * 0.24;
    k.limb('cloth', GLOVE, [x + side * 1.3, fy, fz], [x + side * 0.7, fy - 0.05, fz - 0.95], 0.45, 0.42, 8);
    k.limb('cloth', GLOVE_PAD, [x + side * 0.7, fy - 0.05, fz - 0.95], [x - side * 1, fy - 0.1, fz - 0.6], 0.42, 0.36, 8);
  }
  k.limb('cloth', GLOVE, [x + side * 0.9, y + 1.4, z + 1.2], [x - side * 1, y + 1.5, z - 0.4], 0.52, 0.42, 8);
  k.limb('cloth', GLOVE, [x + side * 1.1, y - 0.6, z + 1.4], [x + side * 1.8, y - 2, z + 4.2], 1.2, 1.2, 10);
  sleeve(k, [x + side * 1.8, y - 2, z + 4.2], side > 0 ? [x + 4.4, y - 8, z + 17] : [x - 9, y - 9, z + 15]);
}

function sleeve(k, from, to) {
  const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to);
  const at = (t) => a.clone().lerp(b, t).toArray();
  k.limb('cloth', SKIN, at(-0.03), at(0.12), 1.1, 1.15, 10);
  k.limb('cloth', SLEEVE, at(0.12), at(1), 1.7, 2.5, 14);
  for (const [t, r] of [[0.13, 2.05], [0.32, 2.2], [0.5, 2.4]]) k.limb('cloth', t === 0.13 ? SLEEVE_DARK : SLEEVE, at(t), at(t + 0.04), r, r, 14);
}

let materials = null;
export function gunMaterials(tex) {
  const toon = (o) => toonMaterial({ vertexColors: true, rim: 0.5, ...o });
  return materials ??= {
    metal: toon({ spec: 0.55, gloss: 26 }),
    poly: toon({ spec: 0.18, gloss: 14 }),
    wood: toon({ map: tex?.wood }),
    cloth: toon({}),
    glass: toon({ spec: 0.8 }),
    lens: toon({ spec: 1, gloss: 20, transparent: true, opacity: 0.45, depthWrite: false }),
    shell: toon({ spec: 0.4 }),
    brass: toon({ spec: 0.8, gloss: 20 }),
    glow: new THREE.MeshBasicMaterial({ vertexColors: true }),
    held: toon({ spec: 0.35, gloss: 20 }), // the whole gun in one, as carried by others
  };
}

function meshes(parent, piles, mats) {
  for (const [name, geo] of Object.entries(piles || {})) parent.add(new THREE.Mesh(geo, mats[name]));
  return parent;
}

// First-person model: { group, mag, action, left }, the last three being movable sub-groups.
export function buildViewGun(id, tex) {
  const mats = gunMaterials(tex), k = new Kit(), h = HANDS[id];
  GUNS[id](k);
  k.node('arm');
  hand(k, h.right, 1, false);
  k.node('left');
  if (h.left) hand(k, h.left, -1, !h.cup);
  const piles = k.build();
  const group = meshes(new THREE.Group(), piles.base, mats);
  meshes(group, piles.arm, mats);
  const part = (name) => { const g = meshes(new THREE.Group(), piles[name], mats); group.add(g); return g; };
  return { group, mag: part('mag'), action: part('action'), left: part('left'), leftOnAction: !!h.leftOnAction };
}

// Gun held by a character: one merged geometry, shared by everyone, muzzle at z = -26. Scaled
// [across, along] so that the grip ends up where the character's right hand is.
const HELD_SCALE = { ak: [0.85, 0.81], m4: [0.85, 0.81], nova: [0.85, 0.75], awp: [0.85, 0.64], m249: [0.85, 0.72] };
const heldCache = new Map();
export function heldGunGeometry(id, muzzle) {
  if (!GUNS[id]) id = 'ak';
  if (!heldCache.has(id)) {
    const k = new Kit();
    GUNS[id](k);
    const list = Object.values(k.nodes).flatMap(mats => Object.values(mats).flat());
    const [across, along] = HELD_SCALE[id] ?? [0.9, 0.9];
    const geo = merge(list).translate(-muzzle[0], -muzzle[1], -muzzle[2]).scale(across, across, along).translate(0, 0, -26);
    geo.userData.shared = true;
    heldCache.set(id, geo);
  }
  return heldCache.get(id);
}
