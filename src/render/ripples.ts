import * as THREE from 'three';
import { FullscreenPass } from './fullscreen';

const MAX = 8;
/** Metres covered by the simulation on open water. */
export const AREA = 28;

const FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D uPrev;
uniform vec2 uShift;   // window movement since the last step, in uv
uniform float uTexel;
uniform float uC2;
uniform vec4 uDrop[${MAX}]; // uv, radius (uv), strength
void main() {
  vec2 uv = vUv + uShift;
  vec2 c = texture2D(uPrev, uv).xy;
  float l = texture2D(uPrev, uv - vec2(uTexel, 0.0)).x, r = texture2D(uPrev, uv + vec2(uTexel, 0.0)).x;
  float d = texture2D(uPrev, uv - vec2(0.0, uTexel)).x, u = texture2D(uPrev, uv + vec2(0.0, uTexel)).x;
  float next = 2.0 * c.x - c.y + uC2 * (l + r + d + u - 4.0 * c.x);
  next *= 0.9925;
  for (int i = 0; i < ${MAX}; i++) {
    vec2 q = (vUv - uDrop[i].xy) / max(uDrop[i].z, 1e-5);
    float g = dot(q, q);
    next += uDrop[i].w * (1.0 - g) * exp(-g);
  }
  vec2 e = min(uv, 1.0 - uv);
  next *= smoothstep(0.0, 0.05, min(e.x, e.y));
  gl_FragColor = vec4(next, c.x * 0.9925, (r - l), (u - d));
}
`;

/** Interactive rings: a wave equation on a window that follows the lure. */
export class Ripples {
  readonly center = new THREE.Vector2();
  /** Metres covered by the simulation. Set before use. A smaller window has finer rings. */
  area = AREA;
  private a: THREE.WebGLRenderTarget;
  private b: THREE.WebGLRenderTarget;
  private pass: FullscreenPass;
  private drops: { x: number; z: number; r: number; s: number }[] = [];
  private acc = 0;
  private get texel() { return this.area / this.size; }

  constructor(private renderer: THREE.WebGLRenderer, private size: number) {
    const make = () => new THREE.WebGLRenderTarget(size, size, {
      type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
      depthBuffer: false, generateMipmaps: false,
    });
    this.a = make(); this.b = make();
    this.pass = new FullscreenPass(FRAG, {
      uPrev: { value: null }, uShift: { value: new THREE.Vector2() }, uTexel: { value: 1 / size }, uC2: { value: 0.24 },
      uDrop: { value: Array.from({ length: MAX }, () => new THREE.Vector4(0, 0, 1, 0)) },
    });
  }
  get texture() { return this.a.texture; }

  /** Disturb the surface. Strength is in metres of displacement. */
  add(x: number, z: number, radius: number, strength: number) {
    if (this.drops.length < MAX * 3) this.drops.push({ x, z, r: radius, s: strength });
  }

  update(dt: number, focusX: number, focusZ: number) {
    this.acc = Math.min(this.acc + dt, 0.05);
    const step = 1 / 60;
    while (this.acc >= step) {
      this.acc -= step;
      const u = this.pass.material.uniforms;
      const nx = Math.round(focusX / this.texel) * this.texel, nz = Math.round(focusZ / this.texel) * this.texel;
      u.uShift.value.set((nx - this.center.x) / this.area, (nz - this.center.y) / this.area);
      this.center.set(nx, nz);
      const batch = this.drops.splice(0, MAX);
      for (let i = 0; i < MAX; i++) {
        const d = batch[i], v = u.uDrop.value[i] as THREE.Vector4;
        if (d) v.set((d.x - nx) / this.area + 0.5, (d.z - nz) / this.area + 0.5, Math.max(d.r, this.texel * 1.5) / this.area, d.s);
        else v.set(0, 0, 1, 0);
      }
      u.uPrev.value = this.a.texture;
      this.pass.render(this.renderer, this.b);
      [this.a, this.b] = [this.b, this.a];
    }
  }
}
