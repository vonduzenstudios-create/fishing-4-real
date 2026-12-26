import type { Vector3 } from 'three';
/** A place in the world. */
interface At { x: number; y: number; z: number }
import type { EventBus } from '../core/events';
import type { LocationDef } from '../content/types';
import { clamp, rng, smoothstep } from '../core/math';
import { cicadas, crickets, forestEcho, type CallDef } from './synth';

/** Clicks that follow each other at any speed. */
interface Ratchet { o: OscillatorNode; g: GainNode }

/** Every animal in src/audio/calls is found by itself. A location names the ones that live there in `ambience.calls`. */
const calls = new Map(Object.values(import.meta.glob<CallDef>('./calls/*.ts', { eager: true, import: 'default' })).map((c) => [c.id, c]));
/** Animal voices hold nothing above this, and half the samples render in half the time. */
const RATE = 24000;

/** All sound is synthesised: water, wind, birds, reel and splashes. */
export class GameAudio {
  private ctx: AudioContext | null = null;
  private master!: GainNode; private noise!: AudioBuffer;
  private wind: GainNode | null = null; private rain: GainNode | null = null;
  private birdAt = 3;
  /** Everything that sounds only at the current place. */
  private local!: GainNode;
  /** Sounds from all around. They keep their direction in the world when the head turns, which is what makes a place feel solid. */
  private around: { pan: PannerNode; x: number; z: number; local: boolean }[] = [];
  /** The hand with the reel. */
  private reel: At = { x: 0, y: 0, z: 0 };
  private ambience: LocationDef['ambience'] = { birds: 0, insects: 0, river: 0, wind: 0 };
  volume = Number(localStorage.getItem('f4r.volume') ?? 0.8);
  private r = rng(Date.now() & 0xffff);
  private echo!: ConvolverNode;
  private day: GainNode | null = null; private night: GainNode | null = null;
  private voices = new Map<string, AudioBuffer[]>();
  /** Seconds until the next call of each animal. */
  private due = new Map<string, number>();

  constructor(bus: EventBus) {
    bus.on('cast', ({ power, clean }) => { this.sweep(0.35, 700, clean ? 3400 : 2600, 0.12 + power * 0.18, clean ? 2 : 1.2); });
    bus.on('thrash', ({ x, z, strength }) => this.splash(0.08 + strength * 0.34, 1500 - strength * 700, { x, y: 0, z }));
    bus.on('fed', ({ x, z }) => this.splash(0.3, 800, { x, y: 0, z }));
    bus.on('snag', ({ on }) => (on ? this.thump(0.22) : this.click(1200, 0.12)));
    bus.on('turned', () => this.thump(0.16));
    bus.on('splash', ({ x, z, strength }) => this.splash(0.12 + strength * 0.3, 1500, { x, y: 0, z }));
    bus.on('jump', ({ x, z, weight }) => this.splash(clamp(0.3 + weight * 0.12), 700, { x, y: 0, z }));
    bus.on('reelClick', ({ slip }) => { if (!slip) this.click(2300, 0.03, this.reel); });
    // A bell on the rod, as anglers use them. One light touch for a nibble, and it rings when the fish has the bait.
    bus.on('nibble', () => { if (this.now > this.rung + 0.9) this.bell(2350, 0, 0.018); });
    bus.on('strike', () => { this.rung = this.now; for (const [f, at] of [[2350, 0], [2960, 0.09], [2350, 0.2], [2960, 0.29]]) this.bell(f, at, 0.06); });
    bus.on('hooked', () => { this.splash(0.35, 900); this.thump(); });
    bus.on('lost', ({ reason }) => { if (reason !== 'hook') this.click(900, 0.5); this.tune([330, 262, 220], 0.16, 0.05); });
    bus.on('landed', ({ tier }) => { this.splash(0.3, 1200); this.tune(tier === 'common' ? [392, 494, 587] : tier === 'trophy' ? [392, 494, 587, 784, 988] : [392, 494, 587, 784, 988, 1175, 1568], 0.12, 0.07); });
    bus.on('contest', ({ state }) => (state === 'lead' ? this.tune([659, 988], 0.12, 0.05) : state === 'behind' ? this.tune([587, 440], 0.12, 0.045) : this.horn(state !== 'minute')));
    bus.on('levelUp', () => this.tune([523, 659, 784, 1047], 0.11, 0.06, 0.9));
  }

  /** Browsers allow sound only after the player has clicked. */
  async start(def: LocationDef, waterAt: Vector3[]) {
    if (!this.ctx) {
      const c = (this.ctx = new AudioContext());
      this.master = c.createGain(); this.master.gain.value = 0;
      const comp = c.createDynamicsCompressor(); this.master.connect(comp).connect(c.destination);
      this.noise = c.createBuffer(2, c.sampleRate * 6, c.sampleRate);
      for (let ch = 0; ch < 2; ch++) { const d = this.noise.getChannelData(ch); let b0 = 0, b1 = 0, b2 = 0; for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; b0 = 0.997 * b0 + w * 0.099; b1 = 0.963 * b1 + w * 0.296; b2 = 0.57 * b2 + w * 1.05; d[i] = (b0 + b1 + b2 + w * 0.18) * 0.16; } }
      this.wind = this.bed(320, 0.4); this.rain = this.shower(5200, 0.3);
      this.echo = c.createConvolver(); this.echo.buffer = this.toBuffer(forestEcho(c.sampleRate, this.r), c.sampleRate); this.echo.connect(this.master);
      this.settle(def, waterAt);
    }
    await this.ctx.resume();
    this.master.gain.linearRampToValueAtTime(this.volume, this.ctx.currentTime + 2);
  }
  /** The sounds of a place: its rivers, insects and animals. Those of the last place fade out. */
  settle(def: LocationDef, waterAt: Vector3[]) {
    const c = this.ctx;
    if (!c) return;
    if (this.local) { const old = this.local; old.gain.setTargetAtTime(0, c.currentTime, 0.2); for (const s of this.sources.splice(0)) s.stop(c.currentTime + 1.2); setTimeout(() => old.disconnect(), 1500); }
    this.local = c.createGain(); this.local.connect(this.master);
    this.day = this.night = null; this.due.clear(); this.around = this.around.filter((a) => !a.local);
    this.ambience = def.ambience;
    for (const p of waterAt) this.addRiver(p);
    void this.prepare(this.ambience);
  }
  private sources: AudioScheduledSourceNode[] = [];
  /** Set the volume, 0..1. It is kept for the next visit. */
  loudness(v: number) { this.volume = v; localStorage.setItem('f4r.volume', String(v)); if (this.ctx) this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05); }
  mute(on: boolean) { if (this.ctx) this.master.gain.linearRampToValueAtTime(on ? 0 : this.volume, this.ctx.currentTime + 0.3); }

  private toBuffer(x: Float32Array, rate = RATE) { const b = this.ctx!.createBuffer(1, x.length, rate); b.getChannelData(0).set(x); return b; }
  /** Render the insects and two versions of every call, one at a time so that no frame is held up for long. */
  private async prepare(ambience: LocationDef['ambience']) {
    const rest = () => new Promise((done) => setTimeout(done, 60)), own = ambience.calls ?? {}, gone = () => this.ambience !== ambience;
    if (this.ambience.insects > 0) {
      this.day = this.chorus(cicadas(RATE, this.r)); await rest(); if (gone()) return;
      this.night = this.chorus(crickets(RATE, this.r)); await rest(); if (gone()) return;
    }
    for (let k = 0; k < 2; k++) for (const [id, perMinute] of Object.entries(own)) {
      if (!k) this.due.set(id, (60 / perMinute) * this.r());
      this.voice(id, k); await rest(); if (gone()) return;
    }
  }
  /** Insects all around: the same recording from two sides at different places in it. */
  private chorus(x: Float32Array) {
    const c = this.ctx!, out = c.createGain(), buffer = this.toBuffer(x); out.gain.value = 0; out.connect(this.local);
    for (const side of [-1, 1]) { const s = c.createBufferSource(); s.buffer = buffer; s.loop = true; s.playbackRate.value = 1 + side * 0.016; s.connect(this.from(side, 0.3, true)).connect(out); this.sources.push(s); s.start(0, side > 0 ? buffer.duration * 0.5 : 0); }
    return out;
  }
  /** A direction in the world, with no distance. */
  private from(x: number, z: number, local = false) {
    const pan = this.ctx!.createPanner(); pan.panningModel = 'HRTF'; pan.rolloffFactor = 0;
    this.around.push({ pan, x: x * 12, z: z * 12, local });
    return pan;
  }
  /** Something at a place, connected to the mix. */
  private spot(at: At, near: number, fall: number) {
    const pan = this.ctx!.createPanner(); pan.panningModel = 'HRTF'; pan.refDistance = near; pan.rolloffFactor = fall;
    pan.positionX.value = at.x; pan.positionY.value = at.y; pan.positionZ.value = at.z; pan.connect(this.master);
    return pan;
  }
  /** Rain falls on every side. */
  private shower(freq: number, q: number) {
    const c = this.ctx!, g = c.createGain(); g.gain.value = 0; g.connect(this.master);
    for (const a of [0.5, 2.6, 4.7]) { const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq * (0.9 + 0.05 * a); f.Q.value = q; this.loop().connect(f).connect(this.from(Math.cos(a), Math.sin(a))).connect(g); }
    return g;
  }
  private voice(id: string, k: number) {
    const def = calls.get(id);
    if (!def) throw new Error(`No animal call "${id}" in src/audio/calls`);
    const have = this.voices.get(id) ?? []; this.voices.set(id, have);
    return (have[Math.min(k, have.length)] ??= this.toBuffer(def.render(RATE, this.r)));
  }
  /** Play an animal call at a place in the world. */
  call(id: string, x: number, y: number, z: number, gain = 1) {
    if (!this.ctx) return;
    const def = calls.get(id), buffer = this.voice(id, Math.floor(this.r() * 2)), c = this.ctx, l = c.listener;
    const d = l.positionX ? Math.hypot(x - l.positionX.value, y - l.positionY.value, z - l.positionZ.value) : 20;
    const s = c.createBufferSource(), air = c.createBiquadFilter(), pan = c.createPanner(), g = c.createGain(), wet = c.createGain();
    s.buffer = buffer; s.playbackRate.value = 0.96 + this.r() * 0.08;
    // Leaves and air take the high notes first.
    air.type = 'lowpass'; air.frequency.value = 900 + 9000 * Math.exp(-d / 160); air.Q.value = 0.3;
    pan.panningModel = 'HRTF'; pan.distanceModel = 'inverse'; pan.refDistance = 10; pan.rolloffFactor = 0.55;
    pan.positionX.value = x; pan.positionY.value = y; pan.positionZ.value = z;
    g.gain.value = gain * def!.gain * 0.6; wet.gain.value = (0.9 * smoothstep(5, 160, d)) / (1 + d / 60);
    s.connect(air).connect(g); g.connect(pan).connect(this.master); g.connect(wet).connect(this.echo);
    s.onended = () => { pan.disconnect(); wet.disconnect(); };
    s.start();
  }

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
      const water = this.loop(); this.sources.push(o, water); water.connect(f).connect(g).connect(pan);
    }
    pan.connect(this.local);
  }

  private env(gain: number, a: number, d: number, out: AudioNode = this.master) { const c = this.ctx!, g = c.createGain(), t = c.currentTime; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(gain, 0.0002), t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); g.connect(out); return g; }
  private sweep(len: number, from: number, to: number, gain: number, q: number, out?: AudioNode) { if (!this.ctx) return; const c = this.ctx, f = c.createBiquadFilter(), s = this.loop(), t = c.currentTime; f.type = 'bandpass'; f.Q.value = q; f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + len); s.connect(f).connect(this.env(gain, 0.05, len, out)); s.stop(t + len + 0.2); }
  /** Water that is hit, at a place, or right in front of the player. */
  splash(gain: number, freq: number, at?: At) {
    if (!this.ctx) return;
    const c = this.ctx, out: AudioNode = at ? this.spot(at, 7, 0.55) : this.master;
    this.sweep(0.5, freq, freq * 0.45, gain * 1.4, 0.6, out);
    for (let i = 0; i < 5; i++) { const t = c.currentTime + 0.03 + Math.random() * 0.35, o = c.createOscillator(), g = c.createGain(), f = 380 + Math.random() * 900; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * 1.9, t + 0.06); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain * 0.16, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.07); o.connect(g).connect(out); o.start(t); o.stop(t + 0.1); }
    if (at) setTimeout(() => out.disconnect(), 1500);
  }
  private rung = -9;
  private get now() { return this.ctx?.currentTime ?? 0; }
  private bell(freq: number, after: number, gain: number) {
    if (!this.ctx) return;
    // The overtones of a small brass bell are not whole multiples, and die first.
    for (const [k, part, len] of [[1, 1, 0.7], [2.41, 0.5, 0.35], [3.9, 0.25, 0.18]]) this.note(freq * k, after, len, gain * part, 'sine', 0.002);
  }
  private note(freq: number, after: number, len: number, gain: number, type: OscillatorType, attack: number) {
    const c = this.ctx!, t = c.currentTime + after, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.value = freq; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + attack + len);
    o.connect(g).connect(this.master); o.start(t); o.stop(t + attack + len + 0.05);
  }
  /** A few plucked notes, for a catch or a loss. */
  private tune(notes: number[], step: number, gain: number, after = 0.15) { if (this.ctx) notes.forEach((f, i) => { this.note(f, after + i * step, 0.9, gain, 'triangle', 0.008); this.note(f * 2, after + i * step, 0.4, gain * 0.3, 'sine', 0.005); }); }
  /** The rod loads up. */
  private thump(gain = 0.4) { if (!this.ctx) return; const c = this.ctx, o = c.createOscillator(), t = c.currentTime; o.frequency.setValueAtTime(130, t); o.frequency.exponentialRampToValueAtTime(48, t + 0.2); o.connect(this.env(gain, 0.004, 0.24)); o.start(t); o.stop(t + 0.3); }
  private hum: { o: OscillatorNode; g: GainNode } | null = null;
  /** A line under a heavy load sings, higher and louder the closer it is to breaking. `load` is 0..1. */
  sing(load: number) {
    const c = this.ctx;
    if (!c || (!this.hum && load < 0.6)) return;
    if (!this.hum) { const o = c.createOscillator(), g = c.createGain(); o.type = 'triangle'; g.gain.value = 0; o.connect(g).connect(this.master); o.start(); this.hum = { o, g }; }
    this.hum.o.frequency.setTargetAtTime(420 + 640 * load, c.currentTime, 0.05); this.hum.g.gain.setTargetAtTime(smoothstep(0.62, 1, load) * 0.05, c.currentTime, 0.06);
  }
  private works: { drag: Ratchet; gear: Ratchet; peel: GainNode; air: BiquadFilterNode } | null = null;
  /**
   * The reel: line that runs off in a cast, the drag that screams under a fish, and the gears. The edge of a saw wave rings a filter,
   * which gives any number of clicks a second with the same voice. `flight` is the speed of the lure, and `slip` of the line, in m/s.
   */
  run(flight: number, slip: number, turns: number) {
    const c = this.ctx;
    if (!c || (!this.works && flight + slip + turns < 0.05)) return;
    if (!this.works) {
      const air = c.createBiquadFilter(), peel = c.createGain(); air.type = 'bandpass'; air.Q.value = 1.4; peel.gain.value = 0; this.loop().connect(air).connect(peel).connect(this.master);
      const ratchet = (tone: number): Ratchet => {
        const o = c.createOscillator(), g = c.createGain(); o.type = 'sawtooth'; g.gain.value = 0;
        for (const [f, q, part] of [[tone, 5, 1], [tone * 1.63, 7, 0.6]]) { const b = c.createBiquadFilter(), p = c.createGain(); b.type = 'bandpass'; b.frequency.value = f; b.Q.value = q; p.gain.value = part; o.connect(b).connect(p).connect(g); }
        g.connect(this.master); o.start();
        return { o, g };
      };
      this.works = { drag: ratchet(2700), gear: ratchet(1500), peel, air };
    }
    const { drag, gear, peel, air } = this.works, t = c.currentTime, set = (p: AudioParam, v: number, k = 0.03) => p.setTargetAtTime(v, t, k);
    set(air.frequency, 1300 + flight * 110, 0.05); set(peel.gain, clamp(flight / 26) ** 1.5 * 0.1, 0.05);
    set(drag.o.frequency, 14 + Math.min(slip, 6) * 34); set(drag.g.gain, slip > 0.04 ? 0.2 + 0.25 * clamp(slip / 2) : 0, 0.02);
    set(gear.o.frequency, 8 + turns * 17); set(gear.g.gain, turns > 0.05 ? 0.05 + 0.02 * turns : 0);
  }
  /** The bite alarm of a rod on its stand, at its place. Each rod has its own note. */
  alarm(at: At, rig: number, gain = 0.12) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime, out = this.spot(at, 5, 0.5), o = c.createOscillator(), g = c.createGain();
    o.type = 'square'; o.frequency.value = [1320, 1568, 1175, 1760][rig % 4]; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + 0.004); g.gain.setValueAtTime(gain, t + 0.06); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.085);
    o.connect(g).connect(out); o.start(t); o.stop(t + 0.1); o.onended = () => out.disconnect();
  }
  /**
   * An outboard, and the water that rushes along the hull. `power` and `speed` are 0..1, and `big` is a large motor. Null stops it.
   * Each stroke of the engine is a little different, so it does not sound like a tone.
   */
  boat(run: { at: At; on: boolean; power: number; speed: number; big: boolean } | null) {
    const c = this.ctx;
    if (!c || (!run && !this.engine)) return;
    const t = c.currentTime;
    if (!run) { const e = this.engine!; this.engine = null; e.out.gain.setTargetAtTime(0, t, 0.12); setTimeout(() => { e.src.stop(); e.wash.stop(); e.pan.disconnect(); }, 900); return; }
    if (!this.engine) {
      const s = c.sampleRate, n = s * 2, buf = c.createBuffer(1, n, s), d = buf.getChannelData(0), fire = 24, gap = Math.floor(n / (fire * 2)), r = rng(5);
      for (let i = 0; i < fire * 2; i++) {
        const k = 0.75 + 0.5 * r(), body = 78 + 14 * r() + (i % 2) * 11; let low = 0;
        for (let j = 0; j < gap * 2.4; j++) { const x = j / s; low += (r() * 2 - 1 - low) * 0.16; d[(i * gap + j) % n] += k * (Math.exp(-x * 46) * Math.sin(6.283 * body * x) + low * 0.7 * Math.exp(-x * 70) + 0.22 * Math.exp(-x * 120) * Math.sin(6.283 * 410 * x)); }
      }
      const pan = this.spot(run.at, 3, 0.35), out = c.createGain(), src = c.createBufferSource(), tone = c.createBiquadFilter(), gain = c.createGain(), wash = this.loop(), wf = c.createBiquadFilter(), wg = c.createGain();
      src.buffer = buf; src.loop = true; tone.type = 'lowpass'; tone.frequency.value = 500; gain.gain.value = 0; wf.type = 'bandpass'; wf.frequency.value = 500; wf.Q.value = 0.5; wg.gain.value = 0;
      src.connect(tone).connect(gain).connect(out); wash.connect(wf).connect(wg).connect(out); out.connect(pan); src.start();
      this.engine = { src, tone, gain, wash, wf, wg, out, pan };
    }
    const e = this.engine, set = (p: AudioParam, v: number, lag = 0.09) => p.setTargetAtTime(v, t, lag), p = Math.abs(run.power);
    e.pan.positionX.value = run.at.x; e.pan.positionY.value = run.at.y; e.pan.positionZ.value = run.at.z;
    set(e.src.playbackRate, (run.big ? 0.8 : 1) * (0.62 + 2.5 * p)); set(e.tone.frequency, 380 + 2300 * p); set(e.gain.gain, run.on ? (0.16 + 0.3 * p) * (run.big ? 1.1 : 0.85) : 0, run.on ? 0.12 : 0.25);
    set(e.wf.frequency, 380 + 900 * run.speed); set(e.wg.gain, 0.22 * run.speed ** 1.2);
  }
  private engine: { src: AudioBufferSourceNode; tone: BiquadFilterNode; gain: GainNode; wash: AudioBufferSourceNode; wf: BiquadFilterNode; wg: GainNode; out: GainNode; pan: PannerNode } | null = null;
  /** A hull against a jetty or a stone. */
  knock(strength: number) { this.thump(0.12 + 0.3 * clamp(strength / 3)); }
  /** The horn of the steward: a contest begins, has a minute to go, or is over. */
  horn(long: boolean) {
    if (!this.ctx) return;
    const c = this.ctx, l = c.listener, t = c.currentTime, len = long ? 1.7 : 0.55, x = l.positionX?.value ?? 0, y = l.positionY?.value ?? 0, z = l.positionZ?.value ?? 0;
    // It stands some way off along the bank.
    const out = this.spot({ x: x + 26, y: y + 1, z: z + 18 }, 20, 0.6), f = c.createBiquadFilter(), g = c.createGain();
    f.type = 'lowpass'; f.frequency.setValueAtTime(500, t); f.frequency.exponentialRampToValueAtTime(1900, t + 0.12); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.2, t + 0.07); g.gain.setValueAtTime(0.2, t + len - 0.2); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    f.connect(g).connect(out);
    for (const [hz, wide] of [[311, 0], [370, 3], [311, -4]]) { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(hz * 0.94, t); o.frequency.linearRampToValueAtTime(hz, t + 0.09); o.detune.value = wide; o.connect(f); o.start(t); o.stop(t + len); if (!wide) o.onended = () => out.disconnect(); }
  }
  /** One click of the knob of the drag. */
  dial() { this.click(1700, 0.05, this.reel); }
  /** Coins on a counter, for a purchase or a sale. */
  coin() { [[3120, 0], [4180, 0.07], [3650, 0.13]].forEach(([f, at]) => this.bell(f, at, 0.022)); }
  /** The button of the headlamp. */
  press() { this.click(2600, 0.05); }
  private click(freq: number, gain: number, at?: At) { if (!this.ctx) return; const c = this.ctx, s = this.loop(), f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq * (0.95 + Math.random() * 0.1); f.Q.value = 5; const out = at ? this.spot(at, 0.6, 1) : undefined; s.connect(f).connect(this.env(gain * 2, 0.001, 0.022, out)); s.stop(c.currentTime + 0.05); if (out) s.onended = () => out.disconnect(); }
  private bird() {
    // Short phrases: a falling thrush whistle or a chickadee call.
    const c = this.ctx!, out = c.createGain(), l = c.listener, a = Math.random() * 6.283, far = 14 + Math.random() * 30, pan = this.spot({ x: (l.positionX?.value ?? 0) + Math.cos(a) * far, y: 3 + Math.random() * 12, z: (l.positionZ?.value ?? 0) + Math.sin(a) * far }, far, 0); out.gain.value = 0.02 + Math.random() * 0.045; out.connect(pan); setTimeout(() => pan.disconnect(), 6000);
    const base = 2300 + Math.random() * 2200, n = 2 + Math.floor(Math.random() * 6), trill = Math.random() < 0.5; let t = c.currentTime;
    for (let i = 0; i < n; i++) { const o = c.createOscillator(), g = c.createGain(), len = trill ? 0.07 : 0.16 + Math.random() * 0.2, f = base * (1 - i * 0.035 + Math.random() * 0.05); o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * (trill ? 1.18 : 0.88), t + len); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(1, t + len * 0.25); g.gain.linearRampToValueAtTime(0.0001, t + len); o.connect(g).connect(out); o.start(t); o.stop(t + len); t += len * (trill ? 1.25 : 1.5); }
  }

  /** `up` is the top of the head, and `reel` the hand that holds it. */
  update(dt: number, pos: Vector3, dir: Vector3, up: Vector3, reel: Vector3, wind: number, rain: number, daylight: number, hour = 12) {
    if (!this.ctx) return;
    const l = this.ctx.listener, t = this.ctx.currentTime;
    if (l.positionX) { l.positionX.value = pos.x; l.positionY.value = pos.y; l.positionZ.value = pos.z; l.forwardX.value = dir.x; l.forwardY.value = dir.y; l.forwardZ.value = dir.z; l.upX.value = up.x; l.upY.value = up.y; l.upZ.value = up.z; }
    for (const { pan, x, z } of this.around) { pan.positionX.value = pos.x + x; pan.positionY.value = pos.y + 2; pan.positionZ.value = pos.z + z; }
    this.reel = reel;
    this.wind!.gain.setTargetAtTime(this.ambience.wind * wind * 0.05 * (1 + 0.5 * Math.sin(t * 0.3) * Math.sin(t * 0.17)), t, 0.8);
    this.rain!.gain.setTargetAtTime(rain * 0.35, t, 1);
    const loud = this.ambience.insects ** 1.3 * (1 - 0.8 * rain);
    this.day?.gain.setTargetAtTime(loud * 0.3 * smoothstep(0.25, 0.8, daylight), t, 3);
    this.night?.gain.setTargetAtTime(loud * 0.34 * (1 - smoothstep(0.1, 0.6, daylight)), t, 3);
    const near = (h: number) => Math.max(0, 1 - Math.abs(hour - h) / 1.6), dawn = near(6.2), dusk = near(18.4);
    for (const [id, left] of this.due) {
      if (left > dt) { this.due.set(id, left - dt); continue; }
      const def = calls.get(id)!, w = def.when, sun = smoothstep(0.1, 0.6, daylight);
      const want = Math.max(w.dawn * dawn, w.dusk * dusk, w.day * sun * (1 - dawn) * (1 - dusk), w.night * (1 - sun) * (1 - dawn) * (1 - dusk)) * (1 - 0.7 * rain);
      this.due.set(id, (-60 / this.ambience.calls![id]) * Math.log(1 - 0.95 * this.r()));
      if (this.r() > want) continue;
      const a = this.r() * 6.283, d = def.distance[0] + (def.distance[1] - def.distance[0]) * this.r();
      this.call(id, pos.x + Math.cos(a) * d, def.height[0] + (def.height[1] - def.height[0]) * this.r(), pos.z + Math.sin(a) * d);
    }
    this.birdAt -= dt;
    if (this.birdAt <= 0) { this.birdAt = (2 + Math.random() * 9) / Math.max(this.ambience.birds, 0.05); if (daylight > 0.2 && rain < 0.2) this.bird(); }
  }
}
