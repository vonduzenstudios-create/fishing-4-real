import * as THREE from 'three';
import { FullscreenPass } from './fullscreen';
import { G } from './globals';
import { gauss, rng } from '../core/math';
import type { Quality } from '../core/quality';

const N = 48;

/**
 * Animated, tileable wave slopes. Each cascade sums 48 waves that obey the deep water dispersion relation, with the
 * energy of a wind-sea spectrum. The mip chain keeps the mean of the squared slope, so distant water turns into
 * roughness instead of noise.
 *
 * Texture layout: height (m), slope x, slope z, squared slope.
 */
const FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform vec4 uWave[${N}]; // integer wave vector, phase, amplitude
uniform float uSize;
void main() {
  float h = 0.0; vec2 s = vec2(0.0);
  for (int i = 0; i < ${N}; i++) {
    vec4 w = uWave[i];
    float ph = 6.2831853 * dot(w.xy, vUv) + w.z;
    float sn = sin(ph), cs = cos(ph);
    h += w.w * cs;
    s -= w.xy * (6.2831853 / uSize) * w.w * sn;
  }
  gl_FragColor = vec4(h, s, dot(s, s));
}
`;

class Cascade {
  readonly target: THREE.WebGLRenderTarget;
  private pass: FullscreenPass;
  private waves: { m: number; n: number; phase: number; omega: number; base: number; amp: number; dir: number }[] = [];
  private uniform: THREE.Vector4[];

  constructor(readonly size: number, minM: number, maxM: number, res: number, seed: number) {
    this.target = new THREE.WebGLRenderTarget(res, res, {
      type: THREE.HalfFloatType, format: THREE.RGBAFormat, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping,
      minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, depthBuffer: false, anisotropy: 8,
    });
    const r = rng(seed), used = new Set<string>();
    while (this.waves.length < N) {
      const k = minM * Math.pow(maxM / minM, r()), a = r() * Math.PI * 2;
      const m = Math.round(k * Math.cos(a)), n = Math.round(k * Math.sin(a));
      const key = `${m},${n}`;
      if ((!m && !n) || used.has(key)) continue;
      used.add(key);
      const kk = (2 * Math.PI * Math.hypot(m, n)) / size;
      // Gravity-capillary dispersion.
      const omega = Math.sqrt(9.81 * kk + 7.3e-5 * kk ** 3);
      this.waves.push({ m, n, phase: r() * 6.283, omega, base: (0.6 + 0.4 * Math.abs(gauss(r))) / kk, amp: 0, dir: Math.atan2(n, m) });
    }
    this.uniform = this.waves.map((w) => new THREE.Vector4(w.m, w.n, 0, 0));
    this.pass = new FullscreenPass(FRAG, { uWave: { value: this.uniform }, uSize: { value: size } });
  }

  /** Scale to a target mean square slope. `spread` 0 = all directions equally, 1 = along the wind. */
  energy(slopeVar: number, windDir: number, spread: number) {
    let sum = 0;
    for (const w of this.waves) {
      const c = Math.cos(w.dir - windDir);
      w.amp = w.base * (1 - spread + spread * (c > 0 ? c * c : 0.04 * c * c) * 2);
      const kk = (2 * Math.PI * Math.hypot(w.m, w.n)) / this.size;
      sum += 0.5 * (w.amp * kk) ** 2;
    }
    const s = Math.sqrt(slopeVar / Math.max(sum, 1e-12));
    for (const w of this.waves) w.amp *= s;
  }

  /** The same sum as the shader, at one point: the height in metres. */
  height(x: number, z: number, t: number) {
    let h = 0; const k = (2 * Math.PI) / this.size;
    for (const w of this.waves) h += w.amp * Math.cos(k * (w.m * x + w.n * z) + w.phase - w.omega * t);
    return h;
  }

  update(renderer: THREE.WebGLRenderer, t: number) {
    this.waves.forEach((w, i) => this.uniform[i].set(w.m, w.n, (w.phase - w.omega * t) % (2 * Math.PI), w.amp));
    this.pass.render(renderer, this.target);
  }
}

export interface WaveParams {
  /** Slope variance that is there without any wind: river turbulence, swell. */
  calmChop: number;
  /** How open the water is to wind, 0 sheltered stream .. 1 open sea. */
  windExposure: number;
}

export class Waves {
  readonly large: Cascade;
  readonly small: Cascade;
  private lastWind = '';
  constructor(private renderer: THREE.WebGLRenderer, q: Quality) {
    this.large = new Cascade(37, 2, 30, q.waveSize, 11);
    this.small = new Cascade(4.3, 3, 44, q.waveSize, 23);
  }
  update(p: WaveParams) {
    const w = G.uWind.value;
    const key = [w.x, w.y, w.z, p.calmChop, p.windExposure].map((v) => v.toFixed(2)).join();
    if (key !== this.lastWind) {
      this.lastWind = key;
      const dir = Math.atan2(w.y, w.x), wind = w.z * p.windExposure;
      const mss = 0.0051 * wind; // Cox and Munk
      const spread = Math.min(0.85, wind / 4);
      this.large.energy(p.calmChop * 0.45 + mss * 0.42, dir, spread);
      this.small.energy(p.calmChop * 0.55 + mss * 0.5 + 0.00004, dir, spread * 0.7);
    }
    this.large.update(this.renderer, G.uTime.value);
    this.small.update(this.renderer, G.uTime.value);
  }
}
