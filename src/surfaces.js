// Materials for the map. On top of the tiling textures the shader paints what tiles cannot:
// broad patches of colour, a shaded foot on the walls, contact shadows on the ground, dimmer
// daylight under roofs, pools of lamplight there, and pen strokes in the shadows. All of it in
// flat steps, to go with the rest of the drawing.
import * as THREE from 'three';
import { toonMaterial } from './toon.js';

const X0 = -1632, Z0 = -1232, SPAN_X = 3264, SPAN_Z = 2464; // the ground slab
const AO_TEXEL = 4; // units

const MAX_ROOFS = 4, MAX_LAMPS = 12; // per map; the shader's lists are this long

const uniforms = {
  uNoise: { value: null },
  uGroundShade: { value: null },
  uRoofs: { value: 0 },
  uRoofRect: { value: Array.from({ length: MAX_ROOFS }, () => new THREE.Vector4()) },
  uRoofReach: { value: Array.from({ length: MAX_ROOFS }, () => new THREE.Vector4()) },
  uRoofTop: { value: new Array(MAX_ROOFS).fill(0) },
  uLampCount: { value: 0 },
  uLamps: { value: Array.from({ length: MAX_LAMPS }, () => new THREE.Vector3()) },
  uLampColor: { value: new THREE.Color() },
  uLampPower: { value: 1 },
};
export const setLampPower = (p) => { uniforms.uLampPower.value = p; };

// The roofs and lamps of the map that is on.
export function setRoofs({ roofed, lamps, lampColor }) {
  uniforms.uRoofs.value = roofed.length;
  roofed.forEach((r, i) => {
    uniforms.uRoofRect.value[i].set(...r.rect);
    uniforms.uRoofReach.value[i].set(...r.reach);
    uniforms.uRoofTop.value[i] = r.top;
  });
  uniforms.uLampCount.value = lamps.length;
  lamps.forEach((l, i) => uniforms.uLamps.value[i].set(...l));
  uniforms.uLampColor.value.setRGB(...lampColor);
}

function weather(shader) {
  Object.assign(shader.uniforms, uniforms);
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;\nvarying vec3 vWNor;')
    .replace('#include <begin_vertex>', `#include <begin_vertex>
      vWPos = (modelMatrix * vec4(position, 1.0)).xyz;
      vWNor = mat3(modelMatrix) * normal;`);
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>
      varying vec3 vWPos;
      varying vec3 vWNor;
      uniform sampler2D uNoise, uGroundShade;
      uniform int uRoofs, uLampCount;
      uniform vec4 uRoofRect[${MAX_ROOFS}], uRoofReach[${MAX_ROOFS}];
      uniform float uRoofTop[${MAX_ROOFS}];
      uniform vec3 uLamps[${MAX_LAMPS}], uLampColor;
      uniform float uLampPower;`)
    .replace('#include <map_fragment>', `#include <map_fragment>
      vec3 wn = normalize(vWNor);
      bool level = abs(wn.y) > 0.6;
      vec2 wuv = level ? vWPos.xz : vec2(vWPos.x + vWPos.z, vWPos.y);
      float blotch = texture2D(uNoise, wuv / 1300.0).r, dapple = texture2D(uNoise, wuv / 420.0).g;
      diffuseColor.rgb *= mix(vec3(0.90, 0.87, 0.90), vec3(1.0), smoothstep(0.47, 0.485, blotch));
      diffuseColor.rgb *= mix(vec3(1.0), vec3(1.05, 1.03, 0.97), smoothstep(0.55, 0.56, dapple));
      float groundShade = 1.0;
      if (level) {
        if (vWPos.y < 1.0) {
          float near = texture2D(uGroundShade, (vWPos.xz - vec2(${X0}.0, ${Z0}.0)) / vec2(${SPAN_X}.0, ${SPAN_Z}.0)).r + (dapple - 0.5) * 0.12;
          groundShade = 1.0 - 0.16 * smoothstep(0.80, 0.78, near) - 0.16 * smoothstep(0.58, 0.56, near);
        }
      } else {
        float foot = vWPos.y - 34.0 * dapple;
        groundShade = 1.0 - 0.14 * smoothstep(9.0, 8.0, foot) - 0.14 * smoothstep(-5.0, -6.0, foot);
      }
      diffuseColor.rgb *= mix(vec3(0.62, 0.42, 0.52), vec3(1.0), groundShade);`)
    .replace('#include <aomap_fragment>', `#include <aomap_fragment>
      float roofed = 0.0;
      for (int i = 0; i < ${MAX_ROOFS}; i++) {
        if (i >= uRoofs) break;
        if (vWPos.y > uRoofTop[i] + 0.5) continue;
        vec4 inside = vec4(vWPos.xz - uRoofRect[i].xy, uRoofRect[i].zw - vWPos.xz) + 3.0;
        vec4 d = clamp(inside / max(uRoofReach[i], vec4(0.1)), 0.0, 1.0);
        roofed = max(roofed, d.x * d.y * d.z * d.w);
      }
      float sunny = dot(reflectedLight.directDiffuse, vec3(1.0)) / max(dot(diffuseColor.rgb, vec3(1.0)), 0.01);
      float pen = sin((wuv.x * 0.7 + wuv.y) * 0.5 + texture2D(uNoise, wuv / 300.0).g * 9.0);
      float hatch = smoothstep(0.62, 0.80, pen) * smoothstep(0.40, 0.46, texture2D(uNoise, wuv / 90.0).g);
      hatch *= level ? 0.0 : smoothstep(0.10, 0.04, sunny) * (1.0 - smoothstep(420.0, 1000.0, vViewPosition.z));
      reflectedLight.indirectDiffuse *= (1.0 - 0.6 * roofed) * (1.0 - 0.17 * hatch);
      if (roofed > 0.0) {
        float lamp = 0.0;
        for (int i = 0; i < ${MAX_LAMPS}; i++) {
          if (i >= uLampCount) break;
          vec3 toLamp = uLamps[i] - vWPos;
          float d2 = dot(toLamp, toLamp);
          lamp += (0.35 + 0.65 * max(dot(wn, toLamp / sqrt(d2)), 0.0)) * 5200.0 / (d2 + 1800.0);
        }
        float step3 = lamp * 5.0, soft = clamp(fwidth(step3), 0.02, 0.5); // rings of light
        lamp = (floor(step3) + smoothstep(1.0 - soft, 1.0, fract(step3))) / 5.0;
        reflectedLight.indirectDiffuse += uLampColor * uLampPower * diffuseColor.rgb * lamp * roofed;
      }`);
}

// A material for something that belongs to the map.
export const worldMaterial = (map, opts = {}) => toonMaterial({ map, hook: weather, key: 'world', ...opts });

export function makeWorldMaterials(tex) {
  uniforms.uNoise.value = tex.noise;
  const make = worldMaterial;
  return {
    plaster: make(tex.plaster),
    stone: make(tex.stone),
    sand: make(tex.sand),
    wood: make(tex.wood, { vertexColors: true }),
    woodBroken: make(tex.wood, { vertexColors: true, color: 0xff8f70 }),
    painted: make(tex.paintedMetal, { vertexColors: true }),
    cloth: make(null, { vertexColors: true, side: THREE.DoubleSide }),
    plain: make(null, { vertexColors: true }),
    far: toonMaterial({ map: tex.plaster, vertexColors: true, side: THREE.DoubleSide }),
    glass: toonMaterial({ color: 0x24506a, spec: 0.8, gloss: 30 }),
    glow: new THREE.MeshBasicMaterial({ color: 0xffd98a }),
    stencil: toonMaterial({ map: tex.stencils, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }),
  };
}

// Soft shade on the ground around everything that stands on it, painted into one texture.
export function bakeGroundShade(boxes) {
  const w = SPAN_X / AO_TEXEL, h = SPAN_Z / AO_TEXEL;
  let a = new Float32Array(w * h), b = new Float32Array(w * h);
  for (const c of boxes) {
    if (c.minY > 8 || c.maxY < 8) continue;
    const x1 = Math.max(0, Math.round((c.minX - X0) / AO_TEXEL)), x2 = Math.min(w, Math.round((c.maxX - X0) / AO_TEXEL));
    const z1 = Math.max(0, Math.round((c.minZ - Z0) / AO_TEXEL)), z2 = Math.min(h, Math.round((c.maxZ - Z0) / AO_TEXEL));
    const solid = Math.min(1, c.maxY / 60);
    for (let z = z1; z < z2; z++) for (let x = x1; x < x2; x++) a[z * w + x] = Math.max(a[z * w + x], solid);
  }
  const R = 6;
  const blur = (src, dst, n, m, stepN, stepM) => { // running sum along n
    for (let j = 0; j < m; j++) {
      let sum = 0;
      for (let i = -R; i <= R; i++) sum += src[Math.min(n - 1, Math.max(0, i)) * stepN + j * stepM];
      for (let i = 0; i < n; i++) {
        dst[i * stepN + j * stepM] = sum / (2 * R + 1);
        sum += src[Math.min(n - 1, i + R + 1) * stepN + j * stepM] - src[Math.max(0, i - R) * stepN + j * stepM];
      }
    }
  };
  for (let pass = 0; pass < 2; pass++) { blur(a, b, w, h, 1, w); blur(b, a, h, w, w, 1); }
  const data = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = 255 * (1 - 0.8 * a[i]);
    data[i * 4 + 3] = 255;
  }
  const old = uniforms.uGroundShade.value;
  const t = new THREE.DataTexture(data, w, h);
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  uniforms.uGroundShade.value = t;
  old?.dispose();
}
