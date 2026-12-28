// Hand-painted looking surface textures, drawn in code: flat colours, a few brush strokes and
// bold joints. Shading is left to the lights, outlines to the ink pass (see toon.js).
import * as THREE from 'three';
import { mulberry32 } from './utils.js';

const smooth = (t) => t * t * (3 - 2 * t);

// Tileable fractal noise, 0..1, as a size*size array. `cells` = features across the tile.
function noiseField(size, seed, cells, octaves = 4, gain = 0.5) {
  const out = new Float32Array(size * size);
  const rng = mulberry32(seed);
  let amp = 1, total = 0;
  for (let o = 0; o < octaves && cells <= size; o++, cells *= 2, amp *= gain) {
    const grid = new Float32Array(cells * cells).map(() => rng());
    total += amp;
    const step = cells / size;
    for (let y = 0; y < size; y++) {
      const gy = y * step, y0 = gy | 0, fy = smooth(gy - y0), r0 = y0 * cells, r1 = ((y0 + 1) % cells) * cells;
      for (let x = 0; x < size; x++) {
        const gx = x * step, x0 = gx | 0, x1 = (x0 + 1) % cells, fx = smooth(gx - x0);
        const top = grid[r0 + x0] + (grid[r0 + x1] - grid[r0 + x0]) * fx;
        const bot = grid[r1 + x0] + (grid[r1 + x1] - grid[r1 + x0]) * fx;
        out[y * size + x] += (top + (bot - top) * fy) * amp;
      }
    }
  }
  for (let i = 0; i < out.length; i++) out[i] /= total;
  return out;
}

export function canvasTexture(c, { srgb = true, repeat = true } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export function newCanvas(w, h = w) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}

// A wobbly closed shape around the origin, as a list of points.
export function blobPoints(rng, rx, ry = rx, n = 9, wobble = 0.28) {
  const turn = rng() * 6.28;
  return Array.from({ length: n }, (_, i) => {
    const a = turn + i / n * Math.PI * 2, k = 1 - wobble + rng() * wobble * 2;
    return [Math.cos(a) * rx * k, Math.sin(a) * ry * k];
  });
}
export function tracePoints(g, pts) { // smooth curve through the middles of the sides
  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], n = pts.length;
  g.beginPath();
  g.moveTo(...mid(pts[n - 1], pts[0]));
  for (let i = 0; i < n; i++) g.quadraticCurveTo(...pts[i], ...mid(pts[i], pts[(i + 1) % n]));
  g.closePath();
}

// A brush stroke: thick in the middle, thin at the ends.
export function stroke(g, x1, y1, x2, y2, width, bow = 0) {
  const nx = -(y2 - y1), ny = x2 - x1, len = Math.hypot(nx, ny) || 1;
  const at = (k) => [(x1 + x2) / 2 + nx / len * (bow + k), (y1 + y2) / 2 + ny / len * (bow + k)];
  g.beginPath();
  g.moveTo(x1, y1);
  g.quadraticCurveTo(...at(width), x2, y2);
  g.quadraticCurveTo(...at(-width), x1, y1);
  g.fill();
}

// Jagged crack that thins out, with a side branch or two.
function crack(g, rng, x, y, angle, len, width) {
  while (len > 0) {
    const step = 14 + rng() * 26, a = angle + (rng() - 0.5) * 1.3, nx = x + Math.cos(a) * step, ny = y + Math.sin(a) * step;
    g.lineWidth = width;
    g.beginPath(); g.moveTo(x, y); g.lineTo(nx, ny); g.stroke();
    if (rng() < 0.22 && width > 2) crack(g, rng, nx, ny, a + (rng() < 0.5 ? -0.9 : 0.9), len * 0.4, width * 0.6);
    x = nx; y = ny; len -= step; width = Math.max(1, width * 0.88);
  }
}

// A repeating tile. draw(g, rng, put): put(x, y, reach, fn) draws around (x, y), also across the seams.
export function tile(size, seed, base, draw) {
  const [c, g] = newCanvas(size);
  g.fillStyle = base;
  g.fillRect(0, 0, size, size);
  g.lineCap = g.lineJoin = 'round';
  draw(g, mulberry32(seed), (x, y, reach, fn) => {
    for (const ox of [-size, 0, size]) for (const oy of [-size, 0, size]) {
      if (x + ox + reach < 0 || x + ox - reach > size || y + oy + reach < 0 || y + oy - reach > size) continue;
      g.save(); g.translate(x + ox, y + oy); fn(); g.restore();
    }
  });
  return canvasTexture(c);
}

export function patches(g, rng, put, size, count, colors, min, max, flat = 0.7) {
  for (let i = 0; i < count; i++) {
    const r = min + rng() * (max - min), pts = blobPoints(rng, r, r * flat, 10), color = colors[i % colors.length];
    put(rng() * size, rng() * size, r * 1.4, () => { g.fillStyle = color; tracePoints(g, pts); g.fill(); });
  }
}

export const pick = (list, rng) => list[rng() * list.length | 0];

// Bricks filling the current clip region.
function bricks(g, rng, x1, y1, x2, y2, w, h, colors, joint) {
  g.fillStyle = joint;
  g.fillRect(x1, y1, x2 - x1, y2 - y1);
  for (let y = y1, row = 0; y < y2; y += h, row++) for (let x = x1 - (row % 2) * w / 2; x < x2; x += w) {
    const jx = rng() * 3, jy = rng() * 3;
    g.fillStyle = pick(colors, rng);
    g.beginPath(); g.roundRect(x + 3 + jx, y + 3 + jy, w - 7, h - 7, 6); g.fill();
    g.fillStyle = 'rgba(255,236,190,0.35)';
    g.beginPath(); g.roundRect(x + 7 + jx, y + 5 + jy, w - 22, 4, 2); g.fill();
  }
}

export function makeTextures() {
  // Sun-bleached stucco: broad patches of slightly different washes and a few trowel marks.
  const plaster = tile(1024, 3, '#f2cd94', (g, rng, put) => {
    patches(g, rng, put, 1024, 16, ['#f7d8a4', '#ecc286', '#f5d29b'], 90, 230);
    patches(g, rng, put, 1024, 9, ['#fbe2b6', '#e5b87b'], 30, 80);
    for (let i = 0; i < 46; i++) {
      const len = 18 + rng() * 46, tilt = (rng() - 0.5) * 12, dark = i % 3;
      put(rng() * 1024, rng() * 1024, 80, () => { g.fillStyle = dark ? '#d9a767' : '#fff0cf'; stroke(g, -len / 2, 0, len / 2, tilt, 3.2, 5); });
    }
  });

  // Big dressed blocks: platforms, roofs, steps and trims.
  const stone = tile(1024, 8, '#8a6a66', (g, rng, put) => {
    for (let row = 0; row < 8; row++) for (let col = 0; col < 4; col++) {
      const x = col * 256 + (row % 2) * 128, y = row * 128, base = pick(['#dcbf97', '#d3b48c', '#e3c9a3', '#cfae88'], rng);
      const chips = Array.from({ length: 2 }, () => [20 + rng() * 200, 24 + rng() * 80, blobPoints(rng, 10 + rng() * 14, 7 + rng() * 7, 7)]);
      put(x, y, 270, () => {
        g.fillStyle = '#b08f74'; g.beginPath(); g.roundRect(6, 6, 246, 118, 16); g.fill();
        g.fillStyle = base; g.beginPath(); g.roundRect(6, 6, 241, 111, 15); g.fill();
        g.fillStyle = 'rgba(255,244,214,0.65)'; stroke(g, 22, 15, 190, 14, 5);
        stroke(g, 15, 24, 15, 80, 4);
        for (const [cx, cy, pts] of chips) { g.save(); g.translate(cx, cy); g.fillStyle = 'rgba(150,112,92,0.4)'; tracePoints(g, pts); g.fill(); g.restore(); }
      });
    }
  });

  // Sand: warm patches, wind lines, the odd pebble.
  const sand = tile(1024, 21, '#eebf7b', (g, rng, put) => {
    patches(g, rng, put, 1024, 15, ['#f5cd8c', '#e5b069', '#f1c583'], 80, 240, 0.5);
    for (let i = 0; i < 34; i++) {
      const len = 60 + rng() * 150, bow = 6 + rng() * 14, light = i % 3 === 0;
      put(rng() * 1024, rng() * 1024, 160, () => { g.fillStyle = light ? '#fbdca4' : '#d69c56'; stroke(g, -len / 2, 0, len / 2, 0, 3 + len * 0.012, bow); });
    }
    for (let i = 0; i < 26; i++) {
      const r = 4 + rng() * 9, pts = blobPoints(rng, r, r * 0.72, 7, 0.15), color = pick(['#c99461', '#b98a68', '#d8ab76'], rng);
      put(rng() * 1024, rng() * 1024, 30, () => {
        g.fillStyle = '#9a6a44'; g.save(); g.translate(1.5, 3.5); tracePoints(g, pts); g.fill(); g.restore();
        g.fillStyle = color; tracePoints(g, pts); g.fill();
        g.fillStyle = 'rgba(255,240,205,0.7)'; stroke(g, -r * 0.5, -r * 0.3, r * 0.3, -r * 0.4, 1.4);
      });
    }
  });

  // Eight planks per tile, grain along u.
  const wood = tile(512, 5, '#4c2c20', (g, rng, put) => {
    for (let p = 0; p < 8; p++) {
      const y = p * 64, knot = [rng() * 512, 22 + rng() * 20];
      const lines = Array.from({ length: 9 }, () => [rng() * 512, 9 + rng() * 46, 70 + rng() * 190, (rng() - 0.5) * 6, rng() < 0.3]);
      g.fillStyle = pick(['#c98f55', '#be844c', '#d59b61', '#c48a58'], rng);
      g.fillRect(0, y + 2, 512, 59);
      g.fillStyle = '#e7b57b'; g.fillRect(0, y + 3, 512, 3);
      g.fillStyle = '#935f38'; g.fillRect(0, y + 56, 512, 5);
      for (const [x, ly, len, bow, light] of lines) put(x, y + ly, 270, () => { g.fillStyle = light ? '#e2ad72' : '#9f683d'; stroke(g, -len / 2, 0, len / 2, 0, 2.6, bow); });
      if (p % 2) put(knot[0], y + knot[1], 30, () => {
        for (const [r, color] of [[13, '#9f683d'], [9.5, '#c98f55'], [6, '#7d4b2c']]) { g.fillStyle = color; g.beginPath(); g.ellipse(0, 0, r * 1.5, r, 0, 0, 7); g.fill(); }
      });
    }
  });

  // Painted sheet metal, near white so that vertex colours tint it, with chips down to the rust.
  const paintedMetal = tile(512, 12, '#ececea', (g, rng, put) => {
    patches(g, rng, put, 512, 7, ['#f8f8f6', '#dededc'], 50, 120);
    for (let i = 0; i < 9; i++) {
      const r = 5 + rng() * 15, pts = blobPoints(rng, r, r * 0.8, 8, 0.35);
      put(rng() * 512, rng() * 512, 30, () => {
        g.fillStyle = '#ffffff'; g.save(); g.scale(1.22, 1.25); tracePoints(g, pts); g.fill(); g.restore();
        g.fillStyle = '#a4623c'; tracePoints(g, pts); g.fill();
      });
    }
    g.fillStyle = '#ffffff';
    for (let i = 0; i < 12; i++) { const len = 20 + rng() * 50, dy = (rng() - 0.5) * 20; put(rng() * 512, rng() * 512, 60, () => stroke(g, -len / 2, 0, len / 2, dy, 2)); }
  });

  // Greyscale noise for the shader: r = broad blotches, g = medium, b = fine.
  const N = 256, [mask, mg] = newCanvas(N), img = mg.createImageData(N, N);
  [noiseField(N, 11, 3, 5), noiseField(N, 23, 10, 4), noiseField(N, 37, 64, 2, 0.7)].forEach((f, k) => { for (let i = 0; i < N * N; i++) img.data[i * 4 + k] = f[i] * 255; });
  for (let i = 3; i < img.data.length; i += 4) img.data[i] = 255;
  mg.putImageData(img, 0, 0);
  return { plaster, stone, sand, wood, paintedMetal, noise: canvasTexture(mask, { srgb: false }), stencils: stencilAtlas() };
}

// Signs and wall damage, 4 cells across and 4 down (cell numbers are listed in decor.js).
function stencilAtlas() {
  const C = 256, [c, g] = newCanvas(C * 4);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  const cell = (n, draw) => { g.save(); g.translate((n % 4) * C + C / 2, (n >> 2) * C + C / 2); draw(); g.restore(); };
  const arrow = (dir) => {
    g.beginPath();
    for (const [x, y] of [[-70, -13], [18, -13], [18, -38], [74, 0], [18, 38], [18, 13], [-70, 13]]) g.lineTo(x * dir, y + 68);
    g.fill();
  };
  const site = (n, letter, dir, color) => cell(n, () => {
    g.fillStyle = color;
    g.font = 'bold 170px Arial'; g.fillText(letter, 0, -34);
    arrow(dir);
  });
  site(0, 'A', 1, 'rgba(150,40,26,0.85)'); site(1, 'A', -1, 'rgba(150,40,26,0.85)');
  site(2, 'B', 1, 'rgba(30,60,104,0.85)'); site(3, 'B', -1, 'rgba(30,60,104,0.85)');
  cell(4, () => {
    g.fillStyle = 'rgba(38,24,10,0.8)';
    g.font = 'bold 44px Arial'; g.fillText('SUPPLY CO.', 0, -22);
    g.font = 'bold 26px Arial'; g.fillText('HANDLE WITH CARE', 0, 22);
    g.fillRect(-112, 46, 224, 5); g.fillRect(-112, -58, 224, 5);
  });
  cell(5, () => {
    g.strokeStyle = 'rgba(214,176,80,0.95)'; g.fillStyle = 'rgba(214,176,80,0.95)'; g.lineWidth = 10;
    g.strokeRect(-110, -110, 220, 220); g.font = 'bold 170px Arial'; g.fillText('A', 0, 12);
  });
  cell(6, () => {
    g.strokeStyle = 'rgba(214,176,80,0.95)'; g.fillStyle = 'rgba(214,176,80,0.95)'; g.lineWidth = 10;
    g.strokeRect(-110, -110, 220, 220); g.font = 'bold 170px Arial'; g.fillText('B', 0, 12);
  });
  cell(7, () => { // poster
    g.fillStyle = 'rgba(222,208,172,0.95)'; g.fillRect(-84, -116, 168, 232);
    g.fillStyle = 'rgba(166,58,34,0.95)'; g.beginPath(); g.arc(0, -34, 52, 0, 7); g.fill();
    g.fillStyle = 'rgba(60,40,26,0.95)'; g.fillRect(-84, 14, 168, 12);
    g.beginPath(); g.moveTo(-60, 14); g.lineTo(-18, -52); g.lineTo(14, 14); g.lineTo(34, -18); g.lineTo(62, 14); g.fill();
    g.font = 'bold 34px Arial'; g.fillText('DUSTETTE', 0, 58); g.font = '20px Arial'; g.fillText('GRAND BAZAAR', 0, 90);
  });
  // Wear the paint: knock specks and scratches out of it.
  const rng = mulberry32(8);
  g.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 240; i++) {
    const x = rng() * C * 4, y = rng() * C * 2, r = 2 + rng() * 5;
    g.save(); g.translate(x, y); tracePoints(g, blobPoints(rng, r, r * 0.7, 6)); g.fill(); g.restore();
  }
  g.globalCompositeOperation = 'source-over';

  // Plaster broken away to the bricks, and cracks.
  for (const n of [8, 9]) cell(n, () => {
    const pts = blobPoints(rng, 104, n === 8 ? 78 : 96, 12, 0.2);
    g.save(); g.scale(1.07, 1.09); g.fillStyle = '#fff0cc'; tracePoints(g, pts); g.fill(); g.restore();
    g.save(); tracePoints(g, pts); g.clip();
    bricks(g, rng, -128, -128, 128, 128, 58, 29, ['#d9764c', '#c8623f', '#e58a5c', '#b9583e'], '#7d4238');
    g.restore();
    g.strokeStyle = '#3a1f24'; g.lineWidth = 5; tracePoints(g, pts); g.stroke();
  });
  for (const n of [10, 11]) cell(n, () => {
    g.strokeStyle = '#8c5a3c'; g.lineCap = g.lineJoin = 'round';
    crack(g, rng, (rng() - 0.5) * 60, -118, Math.PI / 2, 210, 7);
    if (n === 11) crack(g, rng, -20, -30, 0.5, 90, 5);
  });
  // Graffiti.
  const outlined = (text, size, fill, tilt) => {
    g.rotate(tilt); g.lineJoin = 'round';
    g.font = `italic 900 ${size}px "Arial Black", Impact, Arial`;
    g.lineWidth = size * 0.3; g.strokeStyle = '#231528'; g.strokeText(text, 0, 0);
    g.lineWidth = size * 0.1; g.strokeStyle = '#fff6e0'; g.strokeText(text, 0, 0);
    g.fillStyle = fill; g.fillText(text, 0, 0);
  };
  cell(12, () => outlined('DUST', 78, '#ff5a4d', -0.14));
  cell(13, () => { // a grinning skull
    g.fillStyle = '#231528'; g.beginPath(); g.ellipse(0, -14, 92, 84, 0, 0, 7); g.roundRect(-58, 34, 116, 68, 20); g.fill();
    g.fillStyle = '#5fd0c4'; g.beginPath(); g.ellipse(0, -14, 80, 72, 0, 0, 7); g.roundRect(-46, 30, 92, 60, 14); g.fill();
    g.fillStyle = '#231528';
    for (const s of [-1, 1]) { g.beginPath(); g.ellipse(s * 34, -10, 24, 27, s * 0.2, 0, 7); g.fill(); }
    g.beginPath(); g.moveTo(0, 16); g.lineTo(-10, 36); g.lineTo(10, 36); g.fill();
    for (let i = -1; i < 2; i++) g.fillRect(i * 24 - 3, 54, 6, 36);
    g.fillStyle = '#fff6e0'; for (const s of [-1, 1]) { g.beginPath(); g.arc(s * 34 + 6, -18, 7, 0, 7); g.fill(); }
  });
  cell(14, () => outlined('POW!', 74, '#ffd23f', 0.1));
  cell(15, () => { // splashes of paint
    for (const [x, y, r, color] of [[-34, -20, 58, '#ff7a59'], [40, 26, 46, '#4fc3c9'], [-10, 64, 26, '#ffd23f']]) {
      g.save(); g.translate(x, y); g.fillStyle = color;
      tracePoints(g, blobPoints(rng, r, r, 13, 0.35)); g.fill();
      for (let i = 0; i < 6; i++) { const a = rng() * 6.28, d = r * (1.2 + rng() * 0.4); g.beginPath(); g.arc(Math.cos(a) * d, Math.sin(a) * d, 2 + rng() * 6, 0, 7); g.fill(); }
      g.restore();
    }
  });
  return canvasTexture(c, { repeat: false });
}

// Sky panorama (equirectangular): flat bands of colour, puffy clouds in two tones and
// table mountains along the horizon.
export function makeSky({ bands, horizon, ground, cloud, hills, stars = 0, seed = 17 }) {
  const W = 2048, H = 1024, mid = H / 2, [c, g] = newCanvas(W, H), rng = mulberry32(seed);
  const sky = g.createLinearGradient(0, 0, 0, mid);
  bands.forEach((color, i) => sky.addColorStop(i / bands.length, color));
  sky.addColorStop(1, horizon);
  g.fillStyle = sky; g.fillRect(0, 0, W, mid + 1);
  g.fillStyle = ground; g.fillRect(0, mid, W, mid);
  const wrap = (x, reach, fn) => { for (const o of [-W, 0, W]) if (x + o + reach > 0 && x + o - reach < W) { g.save(); g.translate(x + o, 0); fn(); g.restore(); } };

  for (let i = 0; i < stars; i++) {
    const x = rng() * W, y = 60 + rng() * (mid - 160), r = 1 + rng() ** 3 * 5;
    g.fillStyle = rng() < 0.3 ? '#ffe9b0' : '#dfe9ff';
    wrap(x, 8, () => { g.beginPath(); for (let k = 0; k < 8; k++) g.lineTo(Math.cos(k * Math.PI / 4) * r * (k % 2 ? 0.35 : 1), y + Math.sin(k * Math.PI / 4) * r * (k % 2 ? 0.35 : 1)); g.fill(); });
  }

  // A cloud is a row of overlapping puffs with a flat underside: shade first, then the lit part.
  const puffs = (x, y, len, tall) => {
    const list = [];
    for (let u = -len / 2; u < len / 2;) { const t = 1 - (2 * u / len) ** 2, r = tall * (0.34 + t * 0.4 + rng() * 0.26); list.push([u, r]); u += r * (0.7 + rng() * 0.35); }
    const wide = 1 / Math.sin(y / H * Math.PI); // the panorama is stretched towards the top
    wrap(x, len * wide, () => {
      g.save();
      g.scale(wide, 1);
      g.beginPath(); g.rect(-len, y - tall * 3, len * 2, tall * 3 + tall * 0.1); g.clip();
      for (const [color, dx, dy, k] of [[cloud[1], 0, 0, 1], [cloud[0], -tall * 0.05, -tall * 0.16, 0.93], [cloud[2], -tall * 0.12, -tall * 0.34, 0.62]]) {
        g.fillStyle = color;
        for (const [u, r] of list) { g.beginPath(); g.arc(u + dx, y - r * 0.45 + dy, r * k, 0, 7); g.fill(); }
      }
      g.fillStyle = cloud[1];
      stroke(g, -len * 0.62, y - 1, len * 0.62, y - 1, tall * 0.16);
      g.restore();
    });
  };
  for (let i = 0; i < 11; i++) puffs((i + rng() * 0.7) * W / 11, mid - 60 - rng() * 60, 120 + rng() * 170, 22 + rng() * 20);
  for (let i = 0; i < 7; i++) puffs((i + rng() * 0.8) * W / 7, mid - 130 - rng() * 60, 170 + rng() * 170, 30 + rng() * 26);
  g.fillStyle = cloud[0];
  for (let i = 0; i < 16; i++) { const x = rng() * W, y = 130 + rng() * 170, len = 90 + rng() * 190; wrap(x, len, () => { g.globalAlpha = 0.5; stroke(g, -len / 2, y, len / 2, y + (rng() - 0.5) * 8, 4, -8); }); }

  hills.forEach((color, layer) => {
    const base = 46 - layer * 13;
    g.fillStyle = color;
    g.beginPath(); g.moveTo(0, mid + 2);
    let x = 0, h = base * 0.4;
    const first = h;
    while (x < W - 120) {
      const flat = 30 + rng() * 90, next = rng() < 0.5 ? base * (0.75 + rng() * 0.5) : base * (0.25 + rng() * 0.3), slope = 8 + rng() * 14;
      g.lineTo(x, mid - h); x += flat; g.lineTo(x, mid - h - (rng() - 0.5) * 3); x += slope; h = next;
    }
    g.lineTo(W - 60, mid - h); g.lineTo(W, mid - first); g.lineTo(W, mid + 2); g.fill();
  });
  const t = canvasTexture(c, { repeat: false });
  t.wrapS = THREE.RepeatWrapping;
  return t;
}
