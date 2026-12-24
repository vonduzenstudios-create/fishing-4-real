import * as THREE from 'three';
import { FullscreenPass } from './fullscreen';
import { TONEMAP_GLSL } from './tonemap';
import type { Quality } from '../core/quality';

const DOWN = /* glsl */ `
varying vec2 vUv; uniform sampler2D tSrc; uniform vec2 uPx; uniform float uFirst;
vec3 s(vec2 o) { vec3 c = texture2D(tSrc, vUv + o * uPx).rgb; return uFirst > 0.5 ? c / (1.0 + max(c.r, max(c.g, c.b)) * 0.06) : c; }
void main() {
  vec3 c = s(vec2(0.0)) * 0.125 + (s(vec2(-1,-1)) + s(vec2(1,-1)) + s(vec2(-1,1)) + s(vec2(1,1))) * 0.125
    + (s(vec2(-2,0)) + s(vec2(2,0)) + s(vec2(0,-2)) + s(vec2(0,2))) * 0.0625 + (s(vec2(-2,-2)) + s(vec2(2,-2)) + s(vec2(-2,2)) + s(vec2(2,2))) * 0.03125;
  gl_FragColor = vec4(min(c, vec3(400.0)), 1.0);
}`;
const UP = /* glsl */ `
varying vec2 vUv; uniform sampler2D tSrc; uniform vec2 uPx;
void main() {
  vec3 c = texture2D(tSrc, vUv).rgb * 4.0;
  c += (texture2D(tSrc, vUv + vec2(-1,0)*uPx).rgb + texture2D(tSrc, vUv + vec2(1,0)*uPx).rgb + texture2D(tSrc, vUv + vec2(0,-1)*uPx).rgb + texture2D(tSrc, vUv + vec2(0,1)*uPx).rgb) * 2.0;
  c += texture2D(tSrc, vUv + vec2(-1,-1)*uPx).rgb + texture2D(tSrc, vUv + vec2(1,-1)*uPx).rgb + texture2D(tSrc, vUv + vec2(-1,1)*uPx).rgb + texture2D(tSrc, vUv + vec2(1,1)*uPx).rgb;
  gl_FragColor = vec4(c / 16.0, 0.72);
}`;
const FINAL = /* glsl */ `
varying vec2 vUv; uniform sampler2D tScene, tBloom; uniform float uExposure, uTime; uniform vec2 uPx;
${TONEMAP_GLSL}
void main() {
  vec3 c = texture2D(tScene, vUv).rgb;
  // Restore the edge contrast that the multisample resolve and the texture filter soften.
  vec3 n = texture2D(tScene, vUv + vec2(0, uPx.y)).rgb, s = texture2D(tScene, vUv - vec2(0, uPx.y)).rgb;
  vec3 e = texture2D(tScene, vUv + vec2(uPx.x, 0)).rgb, w = texture2D(tScene, vUv - vec2(uPx.x, 0)).rgb;
  vec3 lo = min(c, min(min(n, s), min(e, w))), hi = max(c, max(max(n, s), max(e, w)));
  c = clamp(c + (c * 4.0 - n - s - e - w) * 0.11, lo, hi);
  c = mix(c, texture2D(tBloom, vUv).rgb, 0.035);
  vec2 q = vUv - 0.5;
  c *= 1.0 - dot(q, q) * 0.38;
  c = filmCurve(c * uExposure);
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
  float g = fract(sin(dot(gl_FragCoord.xy + fract(uTime) * 61.0, vec2(12.9898, 78.233))) * 43758.5453);
  gl_FragColor.rgb += (g - 0.5) * 0.011;
}`;

/** HDR frame, bloom and film curve for the desktop. A headset skips all of this. */
export class Post {
  readonly target: THREE.WebGLRenderTarget;
  private chain: THREE.WebGLRenderTarget[] = [];
  private down = new FullscreenPass(DOWN, { tSrc: { value: null }, uPx: { value: new THREE.Vector2() }, uFirst: { value: 0 } });
  private up = new FullscreenPass(UP, { tSrc: { value: null }, uPx: { value: new THREE.Vector2() } }, { transparent: true, blending: THREE.NormalBlending });
  private final = new FullscreenPass(FINAL, { tScene: { value: null }, tBloom: { value: null }, uExposure: { value: 1 }, uTime: { value: 0 }, uPx: { value: new THREE.Vector2() } });

  constructor(private renderer: THREE.WebGLRenderer, q: Quality) {
    this.target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: q.msaa });
    for (let i = 0; i < 6; i++) this.chain.push(new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false }));
  }
  /** Size in pixels. It may be smaller than the screen: the last pass scales up and sharpens. */
  resize(w: number, h: number) {
    this.target.setSize(w, h);
    this.chain.forEach((t, i) => t.setSize(Math.max(2, w >> (i + 1)), Math.max(2, h >> (i + 1))));
  }
  render(exposure: number, time: number) {
    let src = this.target;
    const d = this.down.material.uniforms, u = this.up.material.uniforms, f = this.final.material.uniforms;
    this.chain.forEach((t, i) => {
      d.tSrc.value = src.texture; d.uPx.value.set(1 / src.width, 1 / src.height); d.uFirst.value = i ? 0 : 1;
      this.down.render(this.renderer, t); src = t;
    });
    for (let i = this.chain.length - 1; i > 0; i--) {
      const s = this.chain[i];
      u.tSrc.value = s.texture; u.uPx.value.set(1 / s.width, 1 / s.height);
      this.up.render(this.renderer, this.chain[i - 1]);
    }
    f.tScene.value = this.target.texture; f.tBloom.value = this.chain[0].texture; f.uExposure.value = exposure; f.uTime.value = time;
    f.uPx.value.set(1 / this.target.width, 1 / this.target.height);
    this.final.render(this.renderer, null);
  }
}
