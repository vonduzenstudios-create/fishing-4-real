import { Vector3 } from 'three';
import type { EventBus } from '../core/events';
import { clamp, damp } from '../core/math';
import { LureWatch, STYLES } from './retrieve';
import type { RetrieveStyle } from '../content/types';
import type { Session } from './session';

/** Seconds of the past that the picture shows, and seconds between two marks. */
export const SPAN = 12, EVERY = 0.1;
const NAMES: Record<RetrieveStyle, string> = { steady: 'Steady', stopGo: 'Stop and go', twitch: 'Twitching', liftDrop: 'Lift and drop', crawl: 'Slow crawl', still: 'Still' };

/**
 * What the depth picture shows: how deep the bait, the lure or the hooked fish is, where the bed lies below it, and the way it
 * came. It knows only what is on the line. Fish that are not hooked are left out, because nobody could see them.
 */
export class DepthGauge {
  shown = false;
  kind: 'float' | 'bottom' | 'lure' | 'fish' = 'lure';
  /** Metres below the surface: the bait or lure, and the bed. */
  depth = 0; bed = 0;
  /** How far the float is pulled under, metres. */
  dip = 0;
  /** Metres from the top to the bottom of the picture. */
  range = 3;
  /** 1 right after a nibble, fading. Stays 1 while a fish has the bait. */
  bite = 0;
  taken = false;
  text = '';
  /** Marks of the past, oldest first. */
  readonly trail: { depth: number; bed: number }[] = [];
  /** Time since the last mark, seconds. */
  since = 0;
  private watch = new LureWatch(); private flow = new Vector3();
  private style: RetrieveStyle = 'steady'; private rival = 0;
  /** How long the lure has been falling, and lying on the bed, seconds. In a hop both are short. */
  private falling = 0; private lying = 0;

  constructor(bus: EventBus) { bus.on('nibble', () => { this.bite = 1; }); }

  update(dt: number, s: Session) {
    const t = s.tether, { terminal, world } = s, fight = s.phase === 'fight';
    const ground = world.ground(t.pos.x, t.pos.z), wet = t.inWater || t.pos.y < 0.06; // a float bobs out of the water
    const on = fight || (s.phase === 'fishing' && wet && ground < -0.1);
    const kind = fight ? 'fish' : terminal.type === 'lure' ? 'lure' : terminal.rig === 'bottom' ? 'bottom' : 'float';
    if (!on) { this.shown = false; this.bite = 0; this.taken = false; return; }
    const fresh = !this.shown;
    if (fresh) { this.trail.length = 0; this.since = 0; this.style = 'steady'; this.rival = this.falling = 0; this.lying = 0; this.watch.reset(); }
    this.shown = true; this.kind = kind;
    this.bed = Math.max(-ground, 0);
    this.depth = -(kind === 'float' ? s.hook.y : t.pos.y);
    this.dip = kind === 'float' ? Math.max(-t.pos.y, 0) : 0;
    this.taken = !!s.biter;
    this.bite = this.taken ? 1 : this.bite * Math.exp(-2.2 * dt);

    // Shallow water is shown down to the bed. Where it is much deeper than the bait, only the upper part is.
    const want = Math.max(0.6, Math.min(this.bed * 1.18, Math.max(4, this.depth * 2.5)));
    this.range = fresh ? want : this.range + (want - this.range) * damp(2.5, dt);

    this.since += dt;
    while (this.since >= EVERY) { this.since -= EVERY; this.trail.push({ depth: this.depth, bed: this.bed }); }
    if (this.trail.length > SPAN / EVERY) this.trail.splice(0, this.trail.length - SPAN / EVERY);

    this.falling = !t.onGround && t.vel.y < -0.1 && t.reeling < 0.05 ? this.falling + dt : 0;
    this.lying = t.onGround ? this.lying + dt : 0;
    if (kind === 'lure') this.judge(dt, t.pos, world.flow(t.pos.x, t.pos.z, this.flow), ground);
    this.text = this.say(s);
  }

  /** Name the retrieve, but only once it has been the clearest one for a moment. */
  private judge(dt: number, pos: Vector3, flow: Vector3, ground: number) {
    this.watch.look(dt, pos, flow, ground);
    const mix = this.watch.mix(), best = STYLES.reduce((a, b) => (mix[b] > mix[a] ? b : a));
    this.rival = best === this.style ? 0 : this.rival + dt;
    if (this.rival > 0.7) { this.style = best; this.rival = 0; }
  }

  private say(s: Session) {
    const t = s.tether;
    if (this.kind === 'fish') return t.slip > 0.1 ? 'Taking line' : 'Fish on';
    if (this.taken) return 'Bite!';
    if (this.bite > 0.3) return 'Nibble';
    if (this.kind === 'float') { const free = this.bed - this.depth; return free < 0.08 ? 'Bait on the bottom' : `${free.toFixed(1)} m off the bottom`; }
    if (this.lying > (this.kind === 'lure' ? 1 : 0)) return 'On the bottom';
    if (this.falling > (this.trail.length < 10 ? 0 : 1)) return 'Sinking';
    if (this.kind === 'bottom') return 'Off the bottom';
    return NAMES[this.style];
  }

  /** Where a depth stands in the picture, 0 at the surface and 1 at the lower edge. */
  at(depth: number) { return clamp(depth / this.range, -0.15, 1.2); }
}
