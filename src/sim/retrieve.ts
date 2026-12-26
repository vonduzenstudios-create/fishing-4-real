import { Vector3 } from 'three';
import type { BaitKind, RetrieveStyle } from '../content/types';
import { clamp, damp, smoothstep } from '../core/math';

/** Shares of each style in the recent movement. They add up to 1. */
export type RetrieveMix = Record<RetrieveStyle, number>;
export const STYLES: RetrieveStyle[] = ['steady', 'stopGo', 'twitch', 'liftDrop', 'crawl', 'still'];

type Action = Record<RetrieveStyle, number>;
const SPINNER: Action = { steady: 1, stopGo: 0.95, twitch: 0.6, liftDrop: 0.7, crawl: 0.3, still: 0.04 };
const NATURAL: Action = { steady: 0.6, stopGo: 0.8, twitch: 0.65, liftDrop: 1, crawl: 0.9, still: 0.7 };
/** How alive each kind of lure looks in each style. A spinner needs speed to turn, a jig wants to hop. */
const ACTION: Partial<Record<BaitKind, Action>> = {
  spinner: SPINNER,
  spoon: { steady: 0.85, stopGo: 1.1, twitch: 0.7, liftDrop: 1.1, crawl: 0.35, still: 0.04 },
  crankbait: { steady: 0.9, stopGo: 1.1, twitch: 1.1, liftDrop: 0.6, crawl: 0.4, still: 0.12 },
  jig: { steady: 0.78, stopGo: 0.9, twitch: 0.85, liftDrop: 1.2, crawl: 0.9, still: 0.15 },
  fly: { steady: 0.55, stopGo: 0.9, twitch: 1, liftDrop: 0.6, crawl: 0.5, still: 0.7 },
};

export const actionOf = (kind: BaitKind) => ACTION[kind] ?? NATURAL;

export function styleFit(kind: BaitKind, mix: RetrieveMix, liking: Record<RetrieveStyle, number>) {
  const a = actionOf(kind);
  return STYLES.reduce((n, k) => n + mix[k] * a[k] * liking[k], 0);
}
/** How much a lure that is slower than the fish likes counts against it: fully when steady, little when it hops or crawls. */
export const urgeToMove = (m: RetrieveMix) => 1 - 0.75 * (m.liftDrop + m.crawl) - 0.45 * (m.stopGo + m.twitch) - 0.9 * m.still;

const v = new Vector3();

/** What one fish has seen of a lure. It remembers about three seconds, and knows nothing about the rod or the reel. */
export class LureWatch {
  /** 0..1 right after the lure stops, starts or darts. That is when a fish that follows makes up its mind. */
  change = 0;
  /** Water speed of the lure, m/s. */
  speed = 0;
  /** Velocity over the ground, for a fish that keeps up with it. */
  readonly drift = new Vector3();
  private prev = new Vector3();
  private seen = 0;
  private moving = false;
  private fast = false;
  private dirY = 0;
  private mean = 0; private meanY = 0;
  private paused = 0; private stops = 0; private darts = 0; private turns = 0; private low = 0;

  reset() {
    this.change = this.speed = this.seen = this.dirY = this.mean = this.meanY = this.paused = this.stops = this.darts = this.turns = this.low = 0;
    this.moving = this.fast = false;
    this.drift.set(0, 0, 0);
  }

  /** `flow` is the current at the lure, `bed` the height of the ground below it. */
  look(dt: number, lure: Vector3, flow: Vector3, bed: number) {
    if (dt <= 0) return;
    if (this.seen === 0) { this.prev.copy(lure); this.seen = 1e-3; return; }
    v.subVectors(lure, this.prev).multiplyScalar(1 / dt);
    this.prev.copy(lure);
    this.drift.lerp(v, damp(5, dt));
    v.sub(flow);
    this.seen += dt;
    const fast = damp(9, dt), k = damp(Math.max(0.35, 1 / this.seen), dt), decay = Math.exp(-0.35 * dt);
    const across = Math.hypot(v.x, v.z);
    this.speed += (across - this.speed) * fast;
    this.mean += (this.speed - this.mean) * k;
    this.meanY += (Math.abs(v.y) - this.meanY) * k;
    this.low += ((lure.y - bed < 0.25 ? 1 : 0) - this.low) * k;
    this.change *= Math.exp(-1.6 * dt);
    this.stops *= decay; this.darts *= decay; this.turns *= decay;
    // A lure that is let go keeps sinking, so only its way across tells whether it is being pulled.
    if (this.moving ? this.speed < 0.14 : this.speed > 0.28) {
      this.moving = !this.moving;
      if (this.moving) this.stops++;
      if (this.seen > 1) this.change = 1;
    }
    this.paused += ((this.moving ? 0 : 1) - this.paused) * k;
    if (this.fast ? this.speed < this.mean * 1.15 : this.speed > this.mean * 1.5 + 0.2) {
      this.fast = !this.fast;
      if (this.fast) { this.darts++; if (this.seen > 1) this.change = Math.max(this.change, 0.7); }
    }
    const y = v.y > 0.12 ? 1 : v.y < -0.12 ? -1 : 0;
    if (y && y !== this.dirY) { if (this.dirY) { this.turns++; this.change = Math.max(this.change, 0.6); } this.dirY = y; }
  }

  mix(): RetrieveMix {
    const total = this.mean + this.meanY, hop = smoothstep(0.35, 0.75, this.meanY / Math.max(total, 0.05)) * smoothstep(0.4, 1.2, this.turns);
    const m: RetrieveMix = {
      still: 1 - smoothstep(0.03, 0.16, total),
      liftDrop: hop,
      crawl: this.low * smoothstep(0.03, 0.1, total) * (1 - smoothstep(0.25, 0.5, this.mean)) * (1 - hop),
      stopGo: smoothstep(0.08, 0.25, this.paused) * smoothstep(0.3, 1, this.stops) * (1 - hop),
      twitch: smoothstep(0.8, 2, this.darts) * (1 - hop) * (1 - 0.6 * smoothstep(0.1, 0.4, this.paused)),
      steady: 0,
    };
    let sum = m.still + m.liftDrop + m.crawl + m.stopGo + m.twitch;
    m.steady = clamp(1 - sum) * (this.moving || this.paused < 0.6 ? 1 : 0.3) + 0.02;
    sum += m.steady;
    for (const s of STYLES) m[s] /= sum;
    return m;
  }
}
