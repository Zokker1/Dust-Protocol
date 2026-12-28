// Dangers in zombie co-op that can be seen coming: acid in the air and on the floor, the markings
// that announce a Titan's slam or charge, and DJ Rigor's rings and spotlights.
import * as THREE from 'three';
import { ACID, BOSS } from './zombieRules.js';

const flat = (color, opacity = 1) => new THREE.MeshBasicMaterial({
  color, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
  ...(opacity < 1 ? { transparent: true, opacity, depthWrite: false } : {}),
});
const GOO_MAT = { acid: flat(0x9cf03a), hex: flat(0xc86bff) };
const WARN = { line: flat(0xff4a2e), fill: flat(0xff4a2e, 0.42), acid: flat(0x9cf03a, 0.35), hex: flat(0xc86bff, 0.35), wave: flat(0xfff4c8), bass: flat(0xff5fd0), bassFill: flat(0xff5fd0, 0.35), spot: flat(0xffe94a), spotFill: flat(0xffe94a, 0.4), beam: flat(0xfff6a8, 0.16) };
WARN.beam.side = THREE.FrontSide; // invisible from inside, where it would only be in the way
export const HAZARD_MATERIALS = [...Object.values(GOO_MAT), ...Object.values(WARN)];

const ball = new THREE.IcosahedronGeometry(1, 3);
const disc = new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2);
const ring = new THREE.RingGeometry(0.94, 1, 56).rotateX(-Math.PI / 2);
const hoop = new THREE.RingGeometry(0.88, 1, 40);
const strip = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0, -0.5); // from the origin along -z
// A puddle: a circle with bulges.
const puddle = (() => {
  const g = new THREE.CircleGeometry(1, 40), p = g.attributes.position;
  for (let i = 1; i < p.count; i++) {
    const a = Math.atan2(p.getY(i), p.getX(i)), k = 0.86 + 0.09 * Math.sin(a * 5 + 1) + 0.06 * Math.sin(a * 9);
    p.setXY(i, p.getX(i) * k, p.getY(i) * k);
  }
  return g.rotateX(-Math.PI / 2);
})();
const wall = new THREE.CylinderGeometry(1, 1, 1, 64, 1, true).translate(0, 0.5, 0);
const beam = new THREE.CylinderGeometry(0.22, 1, 1, 28, 1, true).translate(0, 0.5, 0);
const CHARGE_LEN = 720, CHARGE_WIDTH = 120;

export class Hazards {
  constructor(game) {
    this.game = game;
    this.list = []; // { t, dur, step(k, dt), end, meshes }
  }

  _mesh(geo, mat, pos) {
    const m = new THREE.Mesh(geo, mat);
    if (pos) m.position.copy(pos);
    this.game.scene.add(m);
    return m;
  }

  _run(dur, meshes, step, end = null) {
    const h = { t: 0, dur, meshes, step, end };
    this.list.push(h);
    step(0, 0);
    return h;
  }

  // A glob on its way, and the spot where it will come down.
  acid(from, to, dur, hex) {
    const g = this.game, kind = hex ? 'hex' : 'acid', a = new THREE.Vector3(...from), b = new THREE.Vector3(...to);
    const ground = b.clone().setY(b.y + 1.2), arc = 50 + a.distanceTo(b) * 0.16;
    const blob = this._mesh(ball, GOO_MAT[kind], a), mark = this._mesh(ring, GOO_MAT[kind], ground), fill = this._mesh(disc, WARN[kind], ground);
    mark.scale.setScalar(ACID.radius);
    g.audio.play('acid_spit', a, hex ? 0.75 : 1);
    if (b.distanceTo(g.player.pos) < 260) g.coach.cue('acid');
    let drip = 0;
    this._run(dur, [blob, mark, fill], (k, dt) => {
      blob.position.lerpVectors(a, b, k);
      blob.position.y += arc * 4 * k * (1 - k);
      const s = 8.5 + Math.sin(k * 40) * 0.8;
      blob.scale.set(s, s * 1.15, s);
      fill.scale.setScalar(Math.max(0.01, ACID.radius * k));
      if ((drip -= dt) <= 0) { drip = 0.05; g.effects.drip(blob.position, hex); }
    }, () => {
      g.effects.splash(b, hex);
      g.audio.play('acid_splash', b, hex ? 0.8 : 1);
      const pool = this._mesh(puddle, GOO_MAT[kind], ground);
      pool.rotation.y = Math.random() * 6.28;
      let bubble = 0;
      this._run(ACID.pool, [pool], (k, dt) => {
        pool.scale.setScalar(ACID.radius * Math.min(1, 0.5 + k * 8) * (k > 0.8 ? Math.max(0.01, 1 - (k - 0.8) / 0.2) : 1));
        if ((bubble -= dt) <= 0) {
          bubble = 0.12;
          const r = Math.sqrt(Math.random()) * ACID.radius * 0.7, w = Math.random() * 6.28;
          g.effects.drip(new THREE.Vector3(b.x + Math.cos(w) * r, b.y + 3, b.z + Math.sin(w) * r), hex, 60);
        }
      });
    });
  }

  // The ground a slam is about to hit: jump, or get out of the circle.
  slam(pos, radius, dur) {
    const at = pos.clone().setY(pos.y + 1.6), edge = this._mesh(ring, WARN.line, at), fill = this._mesh(disc, WARN.fill, at);
    edge.scale.setScalar(radius);
    this._run(dur, [edge, fill], (k) => fill.scale.setScalar(Math.max(0.01, radius * k)));
  }

  // The line a Titan is about to charge along. It keeps turning towards its victim until it goes.
  charge(zombie, dur) {
    const edge = this._mesh(strip, WARN.fill), fill = this._mesh(strip, WARN.line);
    this._run(dur, [edge, fill], (k) => {
      for (const m of [edge, fill]) { m.position.copy(zombie.pos).setY(zombie.pos.y + 1.6); m.rotation.y = zombie.yaw; }
      edge.scale.set(CHARGE_WIDTH, 1, CHARGE_LEN);
      fill.scale.set(CHARGE_WIDTH * 0.24, 1, Math.max(1, CHARGE_LEN * k));
    });
  }

  // A ring racing outwards over the ground.
  wave(pos, radius, dur = 0.35) {
    const m = this._mesh(ring, WARN.wave, pos.clone().setY(pos.y + 5));
    this._run(dur, [m], (k) => m.scale.setScalar(Math.max(1, radius * (1 - (1 - k) ** 2))));
  }

  // A ring of bass running over the floor: as high as you have to jump.
  bassRing(pos) {
    const at = pos.clone().setY(pos.y + 1.5), w = this._mesh(wall, WARN.bass, at), glow = this._mesh(ring, WARN.wave, at);
    this._run((BOSS.RING_REACH - 40) / BOSS.RING_SPEED, [w, glow], (k) => {
      const r = 40 + (BOSS.RING_REACH - 40) * k;
      w.scale.set(r, 15 * Math.min(1, (1 - k) * 6), r);
      glow.scale.setScalar(r * 0.995);
    });
  }

  // A spotlight that is about to go up.
  spotlight(pos, dur) {
    const g = this.game, at = pos.clone().setY(pos.y + 1.6), edge = this._mesh(ring, WARN.spot, at), fill = this._mesh(disc, WARN.spotFill, at), light = this._mesh(beam, WARN.beam, at);
    edge.scale.setScalar(BOSS.SPOT_RADIUS);
    light.scale.set(BOSS.SPOT_RADIUS, 900, BOSS.SPOT_RADIUS);
    this._run(dur, [edge, fill, light], (k) => fill.scale.setScalar(Math.max(0.01, BOSS.SPOT_RADIUS * k)), () => {
      g.effects.flare(at, BOSS.SPOT_RADIUS, g.player.pos.distanceTo(at) < BOSS.SPOT_RADIUS * 1.6);
      g.audio.play('boss_spot', at);
    });
  }

  // What comes out of the Bass Cannon: hoops of sound, growing as they go.
  blare(from, dir, reach) {
    for (let i = 0; i < 4; i++) {
      const m = this._mesh(hoop, i % 2 ? WARN.wave : WARN.bass, from);
      m.lookAt(from.clone().add(dir));
      this._run(0.34 + i * 0.06, [m], (k) => {
        const far = Math.max(0, k * 1.25 - i * 0.08) * reach;
        m.position.copy(from).addScaledVector(dir, far + 14);
        m.scale.setScalar(5 + far * 0.42);
      });
    }
  }

  update(dt) {
    for (const h of [...this.list]) {
      h.t += dt;
      if (h.t < h.dur) { h.step(h.t / h.dur, dt); continue; }
      this.list.splice(this.list.indexOf(h), 1);
      for (const m of h.meshes) this.game.scene.remove(m);
      h.end?.();
    }
  }

  clear() {
    for (const h of this.list) for (const m of h.meshes) this.game.scene.remove(m);
    this.list = [];
  }
}
