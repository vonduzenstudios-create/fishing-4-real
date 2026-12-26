import * as THREE from 'three';
import { FullscreenPass } from './fullscreen';

const MAX = 6;
/** Metres of water that remember what went over them. */
export const WAKE_AREA = 84;

const FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D uPrev;
uniform vec2 uShift;
uniform float uTexel, uKeep;
uniform vec4 uFrom[${MAX}]; // start and end of a streak, uv
uniform vec2 uMake[${MAX}]; // radius (uv), strength
void main() {
  vec2 uv = vUv + uShift;
  float c = texture2D(uPrev, uv).r;
  float around = texture2D(uPrev, uv + vec2(uTexel, 0.0)).r + texture2D(uPrev, uv - vec2(uTexel, 0.0)).r + texture2D(uPrev, uv + vec2(0.0, uTexel)).r + texture2D(uPrev, uv - vec2(0.0, uTexel)).r;
  float v = max(mix(c, around * 0.25, 0.09) * uKeep - 0.0009, 0.0);
  for (int i = 0; i < ${MAX}; i++) {
    if (uMake[i].y <= 0.0) continue;
    vec2 a = uFrom[i].xy, ab = uFrom[i].zw - a, p = vUv - a;
    float t = clamp(dot(p, ab) / max(dot(ab, ab), 1e-9), 0.0, 1.0), d = length(p - ab * t) / uMake[i].x;
    v = max(v, uMake[i].y * exp(-d * d * 1.6));
  }
  vec2 e = min(uv, 1.0 - uv);
  gl_FragColor = vec4(v * smoothstep(0.0, 0.03, min(e.x, e.y)), 0.0, 0.0, 1.0);
}
`;

/** The white water that a boat leaves behind. It is a map that lies on the water and moves along with the boat. */
export class Wake {
  readonly center = new THREE.Vector2();
  /** Seconds until there is nothing left to see. */
  life = 0;
  private a: THREE.WebGLRenderTarget; private b: THREE.WebGLRenderTarget; private pass: FullscreenPass; private acc = 0;
  private streaks: { ax: number; az: number; bx: number; bz: number; r: number; s: number }[] = [];

  constructor(private renderer: THREE.WebGLRenderer, private size: number) {
    const make = () => new THREE.WebGLRenderTarget(size, size, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, generateMipmaps: false });
    this.a = make(); this.b = make();
    this.pass = new FullscreenPass(FRAG, { uPrev: { value: null }, uShift: { value: new THREE.Vector2() }, uTexel: { value: 1 / size }, uKeep: { value: 1 }, uFrom: { value: Array.from({ length: MAX }, () => new THREE.Vector4()) }, uMake: { value: Array.from({ length: MAX }, () => new THREE.Vector2()) } });
  }
  get texture() { return this.a.texture; }
  /** White water between two points. */
  add(ax: number, az: number, bx: number, bz: number, radius: number, strength: number) {
    if (strength > 0.02 && this.streaks.length < MAX) { this.streaks.push({ ax, az, bx, bz, r: radius, s: Math.min(strength, 1) }); this.life = 14; }
  }
  clear() { this.life = 0; this.streaks.length = 0; const old = this.renderer.getRenderTarget(); for (const t of [this.a, this.b]) { this.renderer.setRenderTarget(t); this.renderer.setClearColor(0, 0); this.renderer.clear(); } this.renderer.setRenderTarget(old); }

  update(dt: number, x: number, z: number) {
    this.acc += dt;
    if (this.life <= 0 || this.acc < 1 / 45) return;
    const step = Math.min(this.acc, 0.1), texel = WAKE_AREA / this.size, u = this.pass.material.uniforms, nx = Math.round(x / texel) * texel, nz = Math.round(z / texel) * texel;
    this.acc = 0; this.life -= step;
    u.uShift.value.set((nx - this.center.x) / WAKE_AREA, (nz - this.center.y) / WAKE_AREA); this.center.set(nx, nz);
    u.uKeep.value = Math.exp(-step * 0.24);
    const uv = (v: number, c: number) => (v - c) / WAKE_AREA + 0.5;
    for (let i = 0; i < MAX; i++) {
      const k = this.streaks[i];
      if (k) { u.uFrom.value[i].set(uv(k.ax, nx), uv(k.az, nz), uv(k.bx, nx), uv(k.bz, nz)); u.uMake.value[i].set(Math.max(k.r, texel) / WAKE_AREA, k.s); } else u.uMake.value[i].set(1, 0);
    }
    this.streaks.length = 0;
    u.uPrev.value = this.a.texture; this.pass.render(this.renderer, this.b); [this.a, this.b] = [this.b, this.a];
  }
}
