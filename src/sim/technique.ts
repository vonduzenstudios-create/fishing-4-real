import type { Vector3 } from 'three';
import type { BaitKind, RetrieveStyle } from '../content/types';
import { clamp, damp, smoothstep } from '../core/math';
import { actionOf, LureWatch, STYLES } from './retrieve';

export const TECHNIQUES: Record<RetrieveStyle, string> = { steady: 'Steady', stopGo: 'Stop and go', twitch: 'Twitching', liftDrop: 'Lift and drop', crawl: 'Slow crawl', still: 'Still' };

/**
 * Names what the player does with a lure, and says how well: from no dot to three. It sees only the path of the lure, as the fish do.
 * The dots grow while the movement stays the same and suits the lure, and fall when it breaks off.
 */
export class Technique {
  style: RetrieveStyle = 'still';
  /** 0..1, how clean and how steady it has been. */
  clean = 0;
  private watch = new LureWatch(); private rival = 0;

  get name() { return TECHNIQUES[this.style]; }
  get dots() { return this.style === 'still' ? 0 : this.clean > 0.8 ? 3 : this.clean > 0.5 ? 2 : this.clean > 0.2 ? 1 : 0; }

  reset() { this.style = 'still'; this.clean = this.rival = 0; this.watch.reset(); }

  update(dt: number, kind: BaitKind, lure: Vector3, flow: Vector3, bed: number) {
    this.watch.look(dt, lure, flow, bed);
    const mix = this.watch.mix(), best = STYLES.reduce((a, b) => (mix[b] > mix[a] ? b : a));
    // A new movement gets its name once it has been the clearest one for a moment.
    this.rival = best === this.style ? 0 : this.rival + dt;
    if (this.rival > 0.7) { this.style = best; this.rival = 0; this.clean *= 0.4; }
    const pure = smoothstep(0.3, 0.75, mix[this.style]), fits = clamp(actionOf(kind)[this.style] / 0.85), want = this.style === 'still' ? 0 : pure * fits;
    this.clean += (want - this.clean) * damp(want > this.clean ? 0.42 : 0.7, dt);
  }
}
