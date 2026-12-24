import type { Vector3 } from 'three';
import type { EventBus } from '../core/events';
import type { LocationDef } from '../content/types';
import { clamp } from '../core/math';

/** All sound is synthesised: water, wind, birds, reel and splashes. */
export class GameAudio {
  private ctx: AudioContext | null = null;
  private master!: GainNode; private noise!: AudioBuffer;
  private wind: GainNode | null = null; private rain: GainNode | null = null;
  private river: PannerNode[] = []; private birdAt = 3;
  private ambience: LocationDef['ambience'] = { birds: 0, insects: 0, river: 0, wind: 0 };
  volume = 0.8;

  constructor(bus: EventBus) {
    bus.on('cast', ({ power }) => { this.sweep(0.35, 700, 2600, 0.12 + power * 0.18, 1.2); });
    bus.on('splash', ({ strength }) => this.splash(0.12 + strength * 0.3, 1500));
    bus.on('jump', ({ weight }) => this.splash(clamp(0.3 + weight * 0.12), 700));
    bus.on('reelClick', ({ slip }) => this.click(slip ? 3400 : 2300, slip ? 0.07 : 0.035));
    bus.on('hooked', () => this.splash(0.35, 900));
    bus.on('lost', ({ reason }) => { if (reason !== 'hook') this.click(900, 0.5); });
    bus.on('landed', () => this.splash(0.3, 1200));
  }

  /** Browsers allow sound only after the player has clicked. */
  async start(def: LocationDef, waterAt: Vector3[]) {
    if (!this.ctx) {
      const c = (this.ctx = new AudioContext());
      this.master = c.createGain(); this.master.gain.value = 0;
      const comp = c.createDynamicsCompressor(); this.master.connect(comp).connect(c.destination);
      this.noise = c.createBuffer(2, c.sampleRate * 6, c.sampleRate);
      for (let ch = 0; ch < 2; ch++) { const d = this.noise.getChannelData(ch); let b0 = 0, b1 = 0, b2 = 0; for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; b0 = 0.997 * b0 + w * 0.099; b1 = 0.963 * b1 + w * 0.296; b2 = 0.57 * b2 + w * 1.05; d[i] = (b0 + b1 + b2 + w * 0.18) * 0.16; } }
      this.wind = this.bed(320, 0.4); this.rain = this.bed(5200, 0.3);
      for (const p of waterAt) this.addRiver(p);
    }
    this.ambience = def.ambience;
    await this.ctx.resume();
    this.master.gain.linearRampToValueAtTime(this.volume, this.ctx.currentTime + 2);
  }
  mute(on: boolean) { if (this.ctx) this.master.gain.linearRampToValueAtTime(on ? 0 : this.volume, this.ctx.currentTime + 0.3); }

  private loop() { const s = this.ctx!.createBufferSource(); s.buffer = this.noise; s.loop = true; s.start(0, Math.random() * 5); return s; }
  private bed(freq: number, q: number) { const c = this.ctx!, f = c.createBiquadFilter(), g = c.createGain(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q; g.gain.value = 0; this.loop().connect(f).connect(g).connect(this.master); return g; }
  private addRiver(p: Vector3) {
    const c = this.ctx!, pan = c.createPanner();
    pan.panningModel = 'HRTF'; pan.refDistance = 6; pan.rolloffFactor = 0.9;
    pan.positionX.value = p.x; pan.positionY.value = 0; pan.positionZ.value = p.z;
    for (const [freq, gain, lfo] of [[420, 0.5, 0.21], [1500, 0.16, 0.37], [3600, 0.045, 0.6]] as const) {
      const f = c.createBiquadFilter(), g = c.createGain(), o = c.createOscillator(), d = c.createGain();
      f.type = 'bandpass'; f.frequency.value = freq * (0.85 + Math.random() * 0.3); f.Q.value = 0.7; g.gain.value = gain;
      o.frequency.value = lfo; d.gain.value = freq * 0.18; o.connect(d).connect(f.frequency); o.start();
      this.loop().connect(f).connect(g).connect(pan);
    }
    pan.connect(this.master); this.river.push(pan);
  }

  private env(gain: number, a: number, d: number) { const c = this.ctx!, g = c.createGain(), t = c.currentTime; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(gain, 0.0002), t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); g.connect(this.master); return g; }
  private sweep(len: number, from: number, to: number, gain: number, q: number) { if (!this.ctx) return; const c = this.ctx, f = c.createBiquadFilter(), s = this.loop(), t = c.currentTime; f.type = 'bandpass'; f.Q.value = q; f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + len); s.connect(f).connect(this.env(gain, 0.05, len)); s.stop(t + len + 0.2); }
  private splash(gain: number, freq: number) {
    if (!this.ctx) return;
    this.sweep(0.5, freq, freq * 0.45, gain * 1.4, 0.6);
    const c = this.ctx;
    for (let i = 0; i < 5; i++) { const t = c.currentTime + 0.03 + Math.random() * 0.35, o = c.createOscillator(), g = c.createGain(), f = 380 + Math.random() * 900; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * 1.9, t + 0.06); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain * 0.16, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.07); o.connect(g).connect(this.master); o.start(t); o.stop(t + 0.1); }
  }
  private click(freq: number, gain: number) { if (!this.ctx) return; const c = this.ctx, s = this.loop(), f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq * (0.95 + Math.random() * 0.1); f.Q.value = 5; s.connect(f).connect(this.env(gain * 2, 0.001, 0.022)); s.stop(c.currentTime + 0.05); }
  private bird() {
    // Short phrases: a falling thrush whistle or a chickadee call.
    const c = this.ctx!, pan = c.createStereoPanner(), out = c.createGain(); pan.pan.value = Math.random() * 1.8 - 0.9; out.gain.value = 0.012 + Math.random() * 0.03; out.connect(pan).connect(this.master);
    const base = 2300 + Math.random() * 2200, n = 2 + Math.floor(Math.random() * 6), trill = Math.random() < 0.5; let t = c.currentTime;
    for (let i = 0; i < n; i++) { const o = c.createOscillator(), g = c.createGain(), len = trill ? 0.07 : 0.16 + Math.random() * 0.2, f = base * (1 - i * 0.035 + Math.random() * 0.05); o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * (trill ? 1.18 : 0.88), t + len); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(1, t + len * 0.25); g.gain.linearRampToValueAtTime(0.0001, t + len); o.connect(g).connect(out); o.start(t); o.stop(t + len); t += len * (trill ? 1.25 : 1.5); }
  }

  update(dt: number, pos: Vector3, dir: Vector3, wind: number, rain: number, daylight: number) {
    if (!this.ctx) return;
    const l = this.ctx.listener, t = this.ctx.currentTime;
    if (l.positionX) { l.positionX.value = pos.x; l.positionY.value = pos.y; l.positionZ.value = pos.z; l.forwardX.value = dir.x; l.forwardY.value = dir.y; l.forwardZ.value = dir.z; }
    this.wind!.gain.setTargetAtTime(this.ambience.wind * wind * 0.05 * (1 + 0.5 * Math.sin(t * 0.3) * Math.sin(t * 0.17)), t, 0.8);
    this.rain!.gain.setTargetAtTime(rain * 0.35, t, 1);
    this.birdAt -= dt;
    if (this.birdAt <= 0) { this.birdAt = (2 + Math.random() * 9) / Math.max(this.ambience.birds, 0.05); if (daylight > 0.2 && rain < 0.2) this.bird(); }
  }
}
