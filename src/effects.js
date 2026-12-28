// Visual effects, drawn like the rest of the comic: solid puffs that shrink away instead of
// fading, spiky flashes, and words in the air. They write depth, so they get ink outlines too.
import * as THREE from 'three';
import { paint } from './geo.js';
import { toonMaterial } from './toon.js';

export const BLOOD = 0xf0364a, GOO = 0x8ae04a;
const DUST = 0xffe2b0, SMOKE = 0x6a5f80, SMOKE_PALE = 0xa79cb8;
const FIRE = [0xfff6c0, 0xffd23a, 0xff8a1f, 0xe8402a];

const rand = (a, b) => a + Math.random() * (b - a);
const pick = (list) => list[Math.floor(Math.random() * list.length)];

function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  g.translate(w / 2, h / 2);
  draw(g);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Uneven star: every other point sticks out.
function spikes(g, n, rx, ry, dip, seed, color) {
  g.fillStyle = color;
  g.beginPath();
  for (let i = 0; i < n * 2; i++) {
    const a = i * Math.PI / n, k = i % 2 ? dip : 0.8 + 0.2 * Math.sin(i * 7.3 + seed);
    g.lineTo(Math.cos(a) * rx * k, Math.sin(a) * ry * k);
  }
  g.fill();
}

const flashTexture = (seed) => canvasTexture(256, 256, (g) => {
  spikes(g, 9, 126, 126, 0.46, seed, '#ff8a1f');
  spikes(g, 9, 98, 98, 0.44, seed, '#ffd23a');
  spikes(g, 9, 60, 60, 0.5, seed, '#fffbe0');
});

const wordTexture = (text, color) => canvasTexture(512, 288, (g) => {
  spikes(g, 15, 252, 140, 0.76, text.length, '#2a1230');
  spikes(g, 15, 238, 130, 0.76, text.length, '#fffdf2');
  g.rotate(-0.09);
  g.transform(1, 0, -0.18, 1, 0, 0);
  g.font = '900 118px "Segoe UI Black", "Arial Black", Impact, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
  const fit = Math.min(1, 370 / g.measureText(text).width);
  g.scale(fit, fit);
  g.lineWidth = 30; g.strokeStyle = '#2a1230'; g.strokeText(text, 0, 6);
  g.fillStyle = color; g.fillText(text, 0, 0);
});

const holeTexture = () => canvasTexture(64, 64, (g) => {
  spikes(g, 7, 30, 30, 0.5, 2, 'rgba(255,240,208,0.95)');
  spikes(g, 7, 24, 24, 0.52, 2, '#3a2436');
  spikes(g, 6, 12, 12, 0.7, 5, '#140a18');
});

// Balls drawn in one call. Each grows out quickly, drifts, and shrinks to nothing.
class Puffs {
  constructor(scene, material, max) {
    this.max = max;
    this.list = [];
    this.mesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 5), material, max);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
    scene.add(this.mesh);
  }

  // colors: one, or several to go through during the puff's life
  add(pos, vel, size, life, colors, { grow = 1, grav = 0, drag = 0 } = {}) {
    if (this.list.length >= this.max) this.list.shift();
    this.list.push({
      x: pos.x, y: pos.y, z: pos.z, vx: vel.x, vy: vel.y, vz: vel.z, t: 0,
      size, life, grow, grav, drag, ahead: Math.random() * 0.4, colors: [].concat(colors).map(c => new THREE.Color(c)),
    });
  }

  // near: how large a puff may look from the eye, so that one close by does not fill the view
  update(dt, eye, near) {
    const m = this.mesh.instanceMatrix.array, c = this.mesh.instanceColor.array;
    let n = 0;
    this.list = this.list.filter((p) => {
      p.t += dt;
      if (p.t >= p.life) return false;
      const slow = Math.exp(-p.drag * dt), k = p.t / p.life;
      p.vx *= slow; p.vz *= slow; p.vy = p.vy * slow + p.grav * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      const full = p.size * (1 + (p.grow - 1) * k) * Math.min(1, 0.35 + k * 6) * (k < 0.45 ? 1 : 1 - ((k - 0.45) / 0.55) ** 2);
      const s = Math.min(full, near * Math.hypot(p.x - eye.x, p.y - eye.y, p.z - eye.z));
      const o = n * 16;
      m.fill(0, o, o + 16);
      m[o] = m[o + 5] = m[o + 10] = Math.max(s, 0.01);
      m[o + 12] = p.x; m[o + 13] = p.y; m[o + 14] = p.z; m[o + 15] = 1;
      p.colors[Math.min(p.colors.length - 1, Math.floor((k + p.ahead) * p.colors.length))].toArray(c, n * 3);
      n++;
      return true;
    });
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = this.mesh.instanceColor.needsUpdate = true;
  }
}

const FLASH_LIGHTS = 4, MAX_DECALS = 64;

export class Effects {
  constructor(scene) {
    this.scene = scene;
    // Adding or removing a light makes three.js recompile every lit material, which froze the
    // game on the first shot. These lights stay in the scene and are only turned up and down.
    this.flashLights = Array.from({ length: FLASH_LIGHTS }, () => {
      const light = new THREE.PointLight(0xffffff, 0, 320, 1.6);
      scene.add(light);
      return { light, t: 0, life: 0, decay: 0.55 };
    });
    this.puffs = new Puffs(scene, toonMaterial({ rim: 0.35, fill: 1.3 }), 260);
    this.glows = new Puffs(scene, new THREE.MeshBasicMaterial(), 220);

    // Sprites that stay in the scene: stars for muzzles and blasts, and words.
    const sprites = (n, opts) => Array.from({ length: n }, () => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ alphaTest: 0.5, fog: false, ...opts }));
      s.visible = false;
      scene.add(s);
      return { sprite: s, t: 1, life: 0, size: 1 };
    });
    this.flashTex = [1, 2, 3].map(flashTexture);
    this.flashes = sprites(8, { map: this.flashTex[0] });
    this.wordTex = new Map();
    this.words = sprites(6, { map: this._word('POW!', '#ffd23a') });

    this.tracers = [];
    this.bolts = [];
    this.shells = [];
    this.decals = [];
    this.decalGeo = new THREE.PlaneGeometry(9, 9);
    this.decalMat = new THREE.MeshBasicMaterial({ map: holeTexture(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    this.tracerMat = new THREE.MeshBasicMaterial({ color: 0xfff0a0, transparent: true, opacity: 0.95, depthWrite: false, fog: false });
    this.tracerGeo = new THREE.BoxGeometry(1.7, 1.7, 1);
    this.shellGeo = new THREE.CylinderGeometry(0.3, 0.36, 1.7, 8).rotateX(Math.PI / 2);
    this.shellMat = toonMaterial({ color: 0xffc23c, spec: 0.8, gloss: 20 });
  }

  _flashLight(pos, color, intensity, distance, life, decay) {
    const f = this.flashLights.reduce((a, b) => (b.life - b.t < a.life - a.t ? b : a)); // most spent one
    f.light.color.setHex(color);
    f.light.intensity = intensity;
    f.light.distance = distance;
    f.light.position.copy(pos);
    f.t = 0; f.life = life; f.decay = decay;
  }

  // Draw something with every material once, so that all shaders are compiled before the match
  // rather than in the middle of the first firefight. Needed again whenever the lights change.
  // `extra` lists the materials of things that are not in the scene yet.
  warmup(render, camera, extra) {
    const at = camera.getWorldDirection(new THREE.Vector3()).multiplyScalar(60).add(camera.getWorldPosition(new THREE.Vector3()));
    const geo = paint(new THREE.PlaneGeometry(1, 1), 0xffffff);
    const mats = new Set([...extra, this.tracerMat, this.shellMat, this.decalMat, new THREE.MeshBasicMaterial()]);
    this.scene.traverse(o => { if (o.isMesh && !o.isInstancedMesh && o.material.visible) mats.add(o.material); });
    const temp = [...mats].map(m => new THREE.Mesh(geo, m));
    temp.push(new THREE.Sprite(this.flashes[0].sprite.material));
    for (const tex of [...this.flashTex, ...this.wordTex.values()]) temp.push(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tex })));
    for (const o of temp) { o.position.copy(at); o.frustumCulled = false; this.scene.add(o); }
    render();
    for (const o of temp) this.scene.remove(o);
    geo.dispose(); // but not the materials: that would drop the compiled programs again
  }

  // `count` puffs flying out of a point, leaning towards `lean` (a vector) if given.
  _burst(set, pos, count, { speed, size, life, colors, up = 0.4, lean = null, ...opts }) {
    const v = new THREE.Vector3();
    for (let i = 0; i < count; i++) {
      v.set(rand(-1, 1), rand(up - 0.8, up + 0.6), rand(-1, 1)).normalize().multiplyScalar(speed * rand(0.4, 1.3));
      if (lean) v.addScaledVector(lean, speed * 0.8);
      set.add(pos, v, size * rand(0.65, 1.3), life * rand(0.75, 1.2), colors, opts);
    }
  }

  // The sprite that has been showing the longest, switched on again.
  _show(list, pos, map, size, life, layer = 0) {
    const e = list.reduce((a, b) => (b.t - b.life > a.t - a.life ? b : a)), s = e.sprite;
    s.material.map = map;
    s.position.copy(pos);
    s.layers.set(layer);
    s.visible = true;
    e.t = 0; e.life = life; e.size = size;
    s.scale.set(size, size, 1);
    return e;
  }

  _word(text, color) {
    const key = text + color;
    if (!this.wordTex.has(key)) this.wordTex.set(key, wordTexture(text, color));
    return this.wordTex.get(key);
  }

  // A word in the air: "BOOM!". Each combination of text and colour keeps its texture.
  word(text, pos, color = '#ffd23a', size = 46) {
    this._show(this.words, pos, this._word(text, color), size, 0.75).sprite.material.rotation = rand(-0.22, 0.22);
  }

  tracer(from, to) {
    const dir = to.clone().sub(from);
    const len = dir.length();
    if (len < 30) return;
    const m = new THREE.Mesh(this.tracerGeo, this.tracerMat);
    const segLen = Math.min(150, len * 0.4);
    m.scale.z = segLen;
    m.position.copy(from);
    m.lookAt(to);
    this.scene.add(m);
    this.tracers.push({ mesh: m, from: from.clone(), dir: dir.normalize(), t: 0, len, speed: 9000, segLen });
  }

  // Lightning from one point to the next, for a moment. fromGun: it starts right before the player's eyes, so thinly.
  bolt(points, fromGun = false, color = 0x8ff0ff) {
    this.boltMats ??= new Map();
    if (!this.boltMats.has(color)) this.boltMats.set(color, new THREE.MeshBasicMaterial({ color, fog: false }));
    const group = new THREE.Group(), at = points[0].clone(), to = new THREE.Vector3();
    for (let i = 1; i < points.length; i++) {
      const start = points[i - 1], n = Math.max(2, Math.min(12, Math.round(start.distanceTo(points[i]) / 38)));
      for (let k = 1; k <= n; k++) {
        to.lerpVectors(start, points[i], k / n);
        if (k < n) to.add(new THREE.Vector3(rand(-9, 9), rand(-9, 9), rand(-9, 9)));
        const m = new THREE.Mesh(this.tracerGeo, this.boltMats.get(color));
        m.position.lerpVectors(at, to, 0.5);
        const w = !fromGun ? 1.5 : Math.min(1.5, 0.12 + m.position.distanceTo(points[0]) * 0.006);
        m.scale.set(w, w, at.distanceTo(to) + 1);
        m.lookAt(to);
        group.add(m);
        at.copy(to);
      }
      this._burst(this.glows, points[i], 5, { speed: 110, size: 4, life: 0.3, colors: [0xffffff, color], drag: 3 });
    }
    this.scene.add(group);
    this.bolts.push({ group, t: 0.09 });
    this._flashLight(points[0], color, 700, 420, 0.08, 0.6);
  }

  muzzleFlash(pos, scale = 1, layer = 0) {
    this._show(this.flashes, pos, pick(this.flashTex), rand(9, 13) * scale, 0.055, layer).sprite.material.rotation = rand(0, 6.28);
    this._flashLight(pos, 0xffc66e, 900 * scale, 320, 0.05, 0.55);
  }

  // Grenade / bomber explosion: a star, a fireball, smoke and flying bits.
  explosion(pos, scale = 1) {
    const up = pos.clone().setY(pos.y + 14 * scale);
    this._show(this.flashes, up, this.flashTex[0], 190 * scale, 0.13).sprite.material.rotation = rand(0, 6.28);
    this._burst(this.glows, up, 20, { speed: 190 * scale, size: 25 * scale, life: 0.5, colors: FIRE, grow: 1.5, grav: 60, drag: 2.5 });
    this._burst(this.puffs, up, 14, { speed: 120 * scale, size: 27 * scale, life: 1.15, colors: [SMOKE, SMOKE, SMOKE_PALE], grow: 1.5, grav: 45, drag: 1.8, up: 0.8 });
    this._burst(this.puffs, up, 10, { speed: 330 * scale, size: 3.4 * scale, life: 0.8, colors: 0x5a4632, grav: -700, up: 0.9 });
    this.word('BOOM!', up.setY(pos.y + 100 * scale), '#ff5a36', 120 * scale);
    this._flashLight(pos, 0xff8a3a, 2600 * scale, 950 * scale, 0.34, 0.82);
  }

  // One lick of flame — molotov fire zones call this repeatedly while burning.
  flame(pos, scale = 1) {
    this._burst(this.glows, pos, 1, { speed: 22 * scale, size: 13 * scale, life: 0.65, colors: FIRE.slice(1), grav: 130, up: 1 });
  }

  impact(point, normal) {
    const n = new THREE.Vector3(normal.x, normal.y, normal.z);
    const at = point.clone().addScaledVector(n, 3);
    this._burst(this.puffs, at, 3, { speed: 52, size: 5, life: 0.42, colors: DUST, grow: 1.6, grav: -30, drag: 3, lean: n });
    this._burst(this.puffs, at, 2, { speed: 130, size: 1.3, life: 0.45, colors: 0xa8795a, grav: -600, lean: n });
    const d = this.decals.length >= MAX_DECALS ? this.decals.shift() : new THREE.Mesh(this.decalGeo, this.decalMat);
    d.position.copy(point).addScaledVector(n, 0.5);
    d.lookAt(point.clone().add(n));
    d.rotateZ(Math.random() * 6.28);
    this.scene.add(d);
    this.decals.push(d);
  }

  blood(point, dirN, color = BLOOD) {
    const back = dirN ? dirN.clone().multiplyScalar(-0.5) : null;
    this._burst(this.puffs, point, 5, { speed: 95, size: 2.7, life: 0.45, colors: color, grav: -420, lean: back });
  }

  // Acid: what falls off a glob in flight, bubbles in a puddle, and the splash when it lands.
  drip(pos, hex, rise = 0) {
    this._burst(this.glows, pos, 1, { speed: 14, size: 3.2, life: 0.4, colors: hex ? [0xe0a0ff, 0xc86bff] : [0xd8ff7a, 0x9cf03a], grav: rise ? rise : -180, up: 0.5 });
  }
  splash(pos, hex) {
    const at = pos.clone().setY(pos.y + 8);
    this._burst(this.glows, at, 14, { speed: 190, size: 5, life: 0.5, colors: hex ? [0xe0a0ff, 0xc86bff] : [0xd8ff7a, 0x9cf03a], grav: -520, up: 0.9 });
  }

  // Dust kicked up from the ground: hard landings and slides.
  dust(pos, count = 6) {
    const at = pos.clone().setY(pos.y + 3);
    this._burst(this.puffs, at, count, { speed: 75, size: 7, life: 0.5, colors: DUST, grow: 1.4, drag: 3.5, up: 0.7 });
  }

  // Someone leaves the stage in a cloud of smoke.
  poof(pos, color, scale = 1) {
    const at = pos.clone().setY(pos.y + 34 * scale);
    this._burst(this.puffs, at, 9, { speed: 95 * scale, size: 15 * scale, life: 0.6, colors: 0xfffaf0, grow: 1.25, grav: 40, drag: 3.2 });
    this._burst(this.puffs, at, 8, { speed: 170 * scale, size: 3.6 * scale, life: 0.6, colors: color, grav: -520, up: 0.8 });
  }

  // Sparkle in a power-up's colour.
  // A spotlight going up. inside: the player stands in it, so there is nothing big in front of the eyes.
  flare(pos, radius, inside) {
    const at = pos.clone().setY(pos.y + 12);
    if (!inside) this._show(this.flashes, at.clone().setY(at.y + 20), this.flashTex[1], radius * 1.7, 0.1).sprite.material.rotation = rand(0, 6.28);
    this._burst(this.glows, at, 16, { speed: 170, size: 13, life: 0.4, colors: [0xffffff, 0xffe94a, 0xff5fd0], grow: 1.2, grav: 130, drag: 2.4, up: 0.9 });
    this._flashLight(at, 0xffe94a, 1500, 520, 0.2, 0.8);
  }

  pop(pos, color) {
    const at = pos.clone().setY(pos.y + 30);
    this._burst(this.glows, at, 12, { speed: 130, size: 3.4, life: 0.5, colors: [0xffffff, color, color], drag: 3 });
  }

  shell(pos, rightDir) {
    const m = new THREE.Mesh(this.shellGeo, this.shellMat);
    m.position.copy(pos);
    this.scene.add(m);
    this.shells.push({
      mesh: m, t: 0,
      vel: rightDir.clone().multiplyScalar(60 + Math.random() * 40).add(new THREE.Vector3(0, 90 + Math.random() * 40, 0)),
      rot: new THREE.Vector3(Math.random() * 12, Math.random() * 12, Math.random() * 12),
    });
  }

  update(dt, eye) {
    this.puffs.update(dt, eye, 0.13);
    this.glows.update(dt, eye, 0.35);
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const t = this.tracers[i];
      t.t += dt * t.speed;
      if (t.t >= t.len) {
        this.scene.remove(t.mesh);
        this.tracers.splice(i, 1);
        continue;
      }
      t.mesh.position.copy(t.from).addScaledVector(t.dir, Math.min(t.t + t.segLen / 2, t.len - t.segLen / 2));
    }
    for (const b of this.bolts) if ((b.t -= dt) <= 0) this.scene.remove(b.group);
    this.bolts = this.bolts.filter(b => b.t > 0);
    for (let i = this.shells.length - 1; i >= 0; i--) {
      const s = this.shells[i];
      s.t += dt;
      if (s.t > 0.9) {
        this.scene.remove(s.mesh);
        this.shells.splice(i, 1);
        continue;
      }
      s.vel.y -= 800 * dt;
      s.mesh.position.addScaledVector(s.vel, dt);
      s.mesh.rotation.x += s.rot.x * dt;
      s.mesh.rotation.y += s.rot.y * dt;
      s.mesh.rotation.z += s.rot.z * dt;
    }
    for (const f of this.flashes) {
      f.t += dt;
      if (f.t > f.life) f.sprite.visible = false;
    }
    for (const w of this.words) {
      w.t += dt;
      if (w.t > w.life) { w.sprite.visible = false; continue; }
      const k = w.t / w.life, s = w.size * Math.min(1.18, k * 9) * (k < 0.2 ? 1 : k < 0.75 ? 1 - Math.min(0.15, (k - 0.2)) : 0.85 * (1 - (k - 0.75) / 0.25));
      w.sprite.scale.set(Math.max(s, 0.01), Math.max(s, 0.01) * 0.5625, 1);
      w.sprite.position.y += dt * 16;
    }
    for (const f of this.flashLights) {
      f.t += dt;
      f.light.intensity = f.t > f.life ? 0 : f.light.intensity * f.decay;
    }
  }
}
