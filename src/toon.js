// The drawn look: light falls in flat bands, shadows have a clean edge, and every outline and
// crease gets an ink line. Bands and shadow edges are done in the materials' shaders; the ink is
// drawn afterwards over the finished picture, from the depth of what is in it.
import * as THREE from 'three';

// Light in four steps instead of a smooth falloff.
THREE.ShaderChunk.gradientmap_pars_fragment = `
vec3 getGradientIrradiance( vec3 normal, vec3 lightDirection ) {
	float d = dot( normal, lightDirection ), w = clamp( fwidth( d ), 0.004, 0.05 );
	return vec3( 0.58 * smoothstep( 0.03 - w, 0.03 + w, d ) + 0.24 * smoothstep( 0.40 - w, 0.40 + w, d ) + 0.18 * smoothstep( 0.655 - w, 0.655 + w, d ) );
}`;
THREE.ShaderChunk.shadowmap_pars_fragment = THREE.ShaderChunk.shadowmap_pars_fragment
  .replace('return mix( 1.0, shadow, shadowIntensity )', 'return mix( 1.0, smoothstep( 0.32, 0.62, shadow ), shadowIntensity )');

// rim: light caught along the outline, so that things stand out from what is behind them.
// spec: hard-edged highlight. fill: extra light in the shade. hook(shader): more changes to the shader; key tells hooks apart.
export function toonMaterial({ rim = 0, spec = 0, gloss = 40, fill = 1, hook = null, key = '', ...opts } = {}) {
  const m = new THREE.MeshToonMaterial(opts);
  m.onBeforeCompile = (shader) => {
    hook?.(shader);
    if (!rim && !spec) return;
    Object.assign(shader.uniforms, { uRim: { value: rim }, uSpec: { value: spec }, uGloss: { value: gloss }, uFill: { value: fill } });
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uRim, uSpec, uGloss, uFill;')
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>
        reflectedLight.indirectDiffuse *= uFill;
        vec3 toEye = normalize(vViewPosition);
        vec3 lightNow = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse;
        float edge = 1.0 - max(dot(normal, toEye), 0.0);
        reflectedLight.directDiffuse += lightNow * uRim * smoothstep(0.62, 0.70, edge) * (0.55 + 0.45 * normal.y);
        #if NUM_DIR_LIGHTS > 0
          float glint = pow(max(dot(normal, normalize(directionalLights[0].direction + toEye)), 0.0), uGloss);
          reflectedLight.directDiffuse += directionalLights[0].color * uSpec * smoothstep(0.45, 0.55, glint);
        #endif`);
  };
  m.customProgramCacheKey = () => `toon${key}${rim || spec ? 'lit' : ''}`;
  return m;
}

const VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

const INK = `
  varying vec2 vUv;
  uniform sampler2D tColor, tDepth;
  uniform vec2 uTexel, uWorld, uHeld, uFog;
  uniform float uWidth, uPixel, uExposure, uSaturation, uInkFar;
  uniform vec3 uInk, uFogColor;

  // 1 / distance. The held weapon has the front tenth of the depth range to itself.
  float inv(vec2 uv) {
    float d = texture2D(tDepth, uv).r;
    return d < 0.1 ? 1.0 / uHeld.x - d * 10.0 * uHeld.y : 1.0 / uWorld.x - d * uWorld.y;
  }

  void main() {
    vec4 px = texture2D(tColor, vUv);
    vec3 c = px.rgb;
    // On a flat surface 1/distance changes evenly across the screen, whatever its angle, so any
    // unevenness means a fold or an outline.
    vec2 o = uTexel * uWidth, p = o * 0.72;
    float m = inv(vUv);
    float h = inv(vUv - vec2(o.x, 0.0)) + inv(vUv + vec2(o.x, 0.0)) - 2.0 * m;
    float v = inv(vUv - vec2(0.0, o.y)) + inv(vUv + vec2(0.0, o.y)) - 2.0 * m;
    float a = inv(vUv - p) + inv(vUv + p) - 2.0 * m;
    float b = inv(vUv + vec2(-p.x, p.y)) + inv(vUv + vec2(p.x, -p.y)) - 2.0 * m;
    float bend = max(max(abs(h), abs(v)), max(abs(a), abs(b))) / m;
    float z = 1.0 / m;
    float fold = smoothstep(0.75, 1.5, bend / (uPixel * uWidth));
    float outline = smoothstep(0.05, 0.12, bend);
    float haze = smoothstep(uFog.x, uFog.y, z);
    float ink = max(fold * mix(0.8, 0.0, smoothstep(500.0, uInkFar, z)), outline * mix(1.0, 0.55, smoothstep(1200.0, 5000.0, z)));
    ink *= 1.0 - 0.8 * haze;
    c *= uExposure;
    c = mix(c, mix(uInk, c * 0.16, 0.5), ink);
    float grey = dot(c, vec3(0.2126, 0.7152, 0.0722));
    c = max(mix(vec3(grey), c, uSaturation), 0.0);
    c = mix(c, 0.78 + 0.22 * (1.0 - exp((0.78 - c) / 0.22)), step(0.78, c)); // soft shoulder
    gl_FragColor = vec4(mix(c * 12.92, 1.055 * pow(max(c, vec3(1e-5)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)), 1.0);
  }`;

// Smooths the stair-steps of the ink lines (a compact FXAA).
const SMOOTH = `
  varying vec2 vUv;
  uniform sampler2D tColor;
  uniform vec2 uTexel;
  float luma(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
  void main() {
    vec3 mid = texture2D(tColor, vUv).rgb;
    float nw = luma(texture2D(tColor, vUv + vec2(-0.5, -0.5) * uTexel).rgb), ne = luma(texture2D(tColor, vUv + vec2(0.5, -0.5) * uTexel).rgb);
    float sw = luma(texture2D(tColor, vUv + vec2(-0.5, 0.5) * uTexel).rgb), se = luma(texture2D(tColor, vUv + vec2(0.5, 0.5) * uTexel).rgb);
    float m = luma(mid), lo = min(m, min(min(nw, ne), min(sw, se))), hi = max(m, max(max(nw, ne), max(sw, se)));
    if (hi - lo < max(0.04, hi * 0.1)) { gl_FragColor = vec4(mid, 1.0); return; }
    vec2 dir = vec2(-((nw + ne) - (sw + se)), (nw + sw) - (ne + se));
    dir = clamp(dir / (min(abs(dir.x), abs(dir.y)) + max((nw + ne + sw + se) * 0.03125, 0.0078)), -8.0, 8.0) * uTexel;
    vec3 a = 0.5 * (texture2D(tColor, vUv - dir / 6.0).rgb + texture2D(tColor, vUv + dir / 6.0).rgb);
    vec3 b = a * 0.5 + 0.25 * (texture2D(tColor, vUv - dir * 0.5).rgb + texture2D(tColor, vUv + dir * 0.5).rgb);
    float lb = luma(b);
    gl_FragColor = vec4(lb < lo || lb > hi ? a : b, 1.0);
  }`;

const HELD_NEAR = 1, HELD_FAR = 300;

export class InkRenderer {
  constructor(renderer) {
    this.renderer = renderer;
    this.target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
    this.target.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);
    this.inked = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false });
    this.heldCam = new THREE.PerspectiveCamera(75, 1, HELD_NEAR, HELD_FAR);
    this.heldCam.matrixAutoUpdate = this.heldCam.matrixWorldAutoUpdate = false;
    const u = this.uniforms = {
      tColor: { value: this.target.texture }, tDepth: { value: this.target.depthTexture }, uTexel: { value: new THREE.Vector2() },
      uWorld: { value: new THREE.Vector2() }, uHeld: { value: new THREE.Vector2(HELD_NEAR, 1 / HELD_NEAR - 1 / HELD_FAR) },
      uFog: { value: new THREE.Vector2() }, uFogColor: { value: new THREE.Color() }, uInk: { value: new THREE.Color(0x1a1022) },
      uWidth: { value: 1 }, uPixel: { value: 0.001 }, uExposure: { value: 1.1 }, uSaturation: { value: 1.04 }, uInkFar: { value: 2600 },
    };
    const pass = (fragmentShader, uniforms) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false });
    this.inkPass = pass(INK, u);
    this.smoothPass = pass(SMOOTH, { tColor: { value: this.inked.texture }, uTexel: u.uTexel });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.inkPass);
    this.quad.frustumCulled = false;
    this.flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.resize();
  }

  resize() {
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    this.target.setSize(size.x, size.y);
    this.inked.setSize(size.x, size.y);
    this.uniforms.uTexel.value.set(1 / size.x, 1 / size.y);
    this.uniforms.uWidth.value = Math.max(1, size.y / 820);
    this.height = size.y;
  }

  // The world, then (unless heldLayer is null) what the player holds, on top of it.
  render(scene, cam, heldLayer, heldFov) {
    const r = this.renderer, gl = r.getContext(), u = this.uniforms;
    r.setRenderTarget(this.target);
    r.render(scene, cam);
    if (heldLayer !== null) {
      const h = this.heldCam;
      if (h.fov !== heldFov || h.aspect !== cam.aspect) { h.fov = heldFov; h.aspect = cam.aspect; h.updateProjectionMatrix(); }
      h.matrixWorld.copy(cam.matrixWorld);
      h.matrixWorldInverse.copy(cam.matrixWorldInverse);
      h.layers.set(heldLayer);
      r.autoClear = false;
      r.shadowMap.autoUpdate = false; // reuse the shadows of the first pass
      gl.depthRange(0, 0.1);
      r.render(scene, h);
      gl.depthRange(0, 1);
      r.shadowMap.autoUpdate = true;
      r.autoClear = true;
    }
    u.uWorld.value.set(cam.near, 1 / cam.near - 1 / cam.far);
    u.uPixel.value = 2 * Math.tan(cam.fov * Math.PI / 360) / this.height;
    if (scene.fog) { u.uFog.value.set(scene.fog.near, scene.fog.far); u.uFogColor.value.copy(scene.fog.color); }
    this.quad.material = this.inkPass;
    r.setRenderTarget(this.inked);
    r.render(this.quad, this.flat);
    this.quad.material = this.smoothPass;
    r.setRenderTarget(null);
    r.render(this.quad, this.flat);
  }
}
