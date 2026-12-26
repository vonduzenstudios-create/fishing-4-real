import type { Fish } from './fish';

/** One ping of an echo sounder. */
export interface Ping { depth: number; /** Echoes of fish: how deep, how strong 0..1, and how far off the middle of the beam 0..1. */ fish: { y: number; size: number; off: number }[] }

/** How wide the beam is: metres to the side for each metre down. */
const BEAM = 0.42;
export const PINGS = 160;

/** An echo sounder in the hull. It keeps what it heard, so that a passing fish draws an arch. */
export class Sounder {
  readonly pings: Ping[] = [];
  /** Metres from the top to the bottom of the picture. */
  range = 5;
  /** Counts up with every ping. */
  count = 0;
  private wait = 0;
  constructor(private ground: (x: number, z: number) => number) {}
  update(dt: number, x: number, z: number, fish: Fish[]) {
    if ((this.wait -= dt) > 0) return;
    this.wait = 0.12;
    const depth = Math.max(0, -this.ground(x, z)), seen: Ping['fish'] = [];
    for (const f of fish) {
      const y = -f.pos.y, off = Math.hypot(f.pos.x - x, f.pos.z - z), wide = 0.7 + y * BEAM;
      if (y > 0.15 && y < depth + 0.3 && off < wide) seen.push({ y: Math.hypot(y, off * 0.55), size: Math.min(1, 0.25 + f.length * 0.8), off: off / wide });
    }
    this.pings.push({ depth, fish: seen }); this.count++;
    if (this.pings.length > PINGS) this.pings.shift();
    const deep = Math.max(...this.pings.map((p) => p.depth)) * 1.18;
    this.range = [3, 5, 8, 12, 20, 30, 45, 60, 90, 130, 200, 320].find((r) => r >= deep) ?? 500;
  }
  get depth() { return this.pings[this.pings.length - 1]?.depth ?? 0; }
}
