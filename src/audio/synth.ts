import { clamp, lerp, smoothstep, type Rng } from '../core/math';

/** Small tools to build animal voices sample by sample. No Web Audio here, so a voice can be rendered in a test. */

/** An animal that can be heard but not seen. One file per animal in src/audio/calls, found by itself. */
export interface CallDef {
  id: string;
  /** How far away it calls from, metres, and how high above the water. */
  distance: [min: number, max: number];
  height: [min: number, max: number];
  /** Loudness at ten metres, 0..1. */
  gain: number;
  /** How likely it calls in each part of the day, 0..1. */
  when: { dawn: number; day: number; dusk: number; night: number };
  /** One call. Peaks should stay near 1. */
  render(rate: number, r: Rng): Float32Array;
}

export const seconds = (rate: number, s: number) => new Float32Array(Math.ceil(rate * s));
/** Rise and fall of a note, with x from 0 to 1. */
export const swell = (x: number, attack: number, release: number) => smoothstep(0, attack, x) * (1 - smoothstep(1 - release, 1, x));

/** Read a curve given as evenly spaced points, with x from 0 to 1. */
export function curve(points: number[], x: number) {
  const u = clamp(x) * (points.length - 1), i = Math.min(points.length - 2, Math.floor(u));
  return points.length < 2 ? points[0] : lerp(points[i], points[i + 1], smoothstep(0, 1, u - i));
}

/** Add a whistle or a voiced note. `harmonics` are the strengths of the overtones, the first one is the note itself. */
export function note(out: Float32Array, rate: number, o: { at: number; length: number; pitch: number[]; gain: number; attack?: number; release?: number; harmonics?: number[]; vibrato?: [hz: number, depth: number]; breath?: number }) {
  const n = Math.floor(o.length * rate), first = Math.floor(o.at * rate), h = o.harmonics ?? [1];
  let phase = 0, seed = first + 1;
  for (let i = 0; i < n && first + i < out.length; i++) {
    const x = i / n, f = curve(o.pitch, x) * (o.vibrato ? 1 + o.vibrato[1] * Math.sin((6.2832 * o.vibrato[0] * i) / rate) : 1);
    phase += (6.2832 * f) / rate;
    let s = 0;
    for (let k = 0; k < h.length; k++) if (f * (k + 1) < rate * 0.45) s += h[k] * Math.sin(phase * (k + 1));
    if (o.breath) { seed = (Math.imul(seed, 1103515245) + 12345) | 0; s *= 1 - o.breath * ((seed >>> 16) / 65536); }
    out[first + i] += s * o.gain * swell(x, o.attack ?? 0.15, o.release ?? 0.3);
  }
}

/** A resonance: what a throat, a chest or a hollow trunk does to a sound. */
export class Resonator {
  private a = 0; private b1 = 0; private b2 = 0; private y1 = 0; private y2 = 0;
  constructor(private rate: number, freq: number, width: number) { this.tune(freq, width); }
  tune(freq: number, width: number) {
    const r = Math.exp((-Math.PI * width) / this.rate), w = (6.2832 * freq) / this.rate;
    this.b1 = 2 * r * Math.cos(w); this.b2 = -r * r; this.a = (1 - r * r) * Math.sin(w);
  }
  run(x: number) { const y = this.a * x + this.b1 * this.y1 + this.b2 * this.y2; this.y2 = this.y1; this.y1 = y; return y; }
}

export function normalize(out: Float32Array, peak = 0.9) {
  let m = 1e-6;
  for (const v of out) m = Math.max(m, Math.abs(v));
  for (let i = 0; i < out.length; i++) out[i] *= peak / m;
  return out;
}

/** Fold the end of a sound over its start, so that it can repeat without a seam. */
export function loop(x: Float32Array, overlap: number) {
  const n = x.length - overlap, out = x.slice(0, n);
  for (let i = 0; i < overlap; i++) { const k = i / overlap; out[i] = x[i] * Math.sqrt(k) + x[n + i] * Math.sqrt(1 - k); }
  return out;
}

/** The hum of a warm day: many cicadas, each a buzzing band of noise that swells and fades. */
export function cicadas(rate: number, r: Rng, length = 14) {
  const out = seconds(rate, length + 1.5);
  for (let k = 0; k < 9; k++) {
    const f = 3300 + r() * 3600, body = new Resonator(rate, f, 260 + r() * 500), buzz = 90 + r() * 170, slow = 0.05 + r() * 0.13, ph = r() * 6.28, gain = 0.3 + 0.7 * r();
    for (let i = 0; i < out.length; i++) {
      const t = i / rate, pulse = Math.max(0, Math.sin(6.2832 * buzz * t)) ** 3, up = 0.5 + 0.5 * Math.sin(6.2832 * slow * t + ph);
      out[i] += body.run((r() * 2 - 1) * pulse) * gain * (0.12 + 0.88 * up * up);
    }
  }
  return normalize(loop(out, Math.floor(1.5 * rate)), 0.7);
}

/** A warm night: crickets that chirp on their own beat, over a faint carpet of far ones. */
export function crickets(rate: number, r: Rng, length = 14) {
  const out = seconds(rate, length + 1.5);
  for (let k = 0; k < 11; k++) {
    const f = 2700 + r() * 3300, chirps = 0.8 + r() * 2.4, pulses = 3 + Math.floor(r() * 4), pulse = 0.011 + r() * 0.012, gain = 0.15 + 0.85 * r() ** 2, w = (6.2832 * f) / rate;
    for (let t0 = r() / chirps; t0 < length + 1.4; t0 += (0.94 + 0.12 * r()) / chirps) for (let p = 0; p < pulses; p++) {
      const at = Math.floor((t0 + p * pulse * 1.7) * rate), n = Math.floor(pulse * rate);
      for (let i = 0; i < n && at + i < out.length; i++) out[at + i] += Math.sin(w * i) * gain * Math.sin((Math.PI * i) / n) * (0.7 + 0.1 * p);
    }
  }
  const far = new Resonator(rate, 4300, 500);
  for (let i = 0; i < out.length; i++) out[i] += far.run(r() * 2 - 1) * 0.5;
  return normalize(loop(out, Math.floor(1.5 * rate)), 0.7);
}

/** Echo from trunks and leaves: soft, short, and darker as it fades. */
export function forestEcho(rate: number, r: Rng) {
  const out = seconds(rate, 1.6);
  let low = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / rate, k = lerp(0.75, 0.12, clamp(t / 1.1));
    low += ((r() * 2 - 1) * (r() < 0.35 ? 1.6 : 0.5) - low) * k;
    out[i] = low * Math.exp(-t * 4.4) * smoothstep(0.012, 0.05, t);
  }
  return out;
}
