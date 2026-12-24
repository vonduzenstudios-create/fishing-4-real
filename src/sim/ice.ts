import type { Vector3 } from 'three';
import type { IceDef } from '../content/types';

export interface Hole { x: number; z: number; r: number }

/** Room that a hole must keep from its neighbours, metres between the centres. */
const SPACING = 0.7;
const MOST = 8;

/** The ice on a lake: a plate with holes in it. The water stands at y = 0 in the holes, and the plate floats a little higher. */
export class IceSheet {
  readonly holes: Hole[] = [];
  readonly top: number;
  readonly bottom: number;
  constructor(readonly def: IceDef, private bed: (x: number, z: number) => number) {
    this.top = def.freeboard; this.bottom = def.freeboard - def.thickness;
    for (const h of def.holes) this.holes.push({ ...h, r: def.holeRadius });
  }
  /** What one stands on: snow on the ice. */
  surface(x: number, z: number) { return this.top + this.def.snow(x, z); }
  nearest(x: number, z: number, reach = Infinity): Hole | null {
    let best: Hole | null = null, d = reach;
    for (const h of this.holes) { const k = Math.hypot(h.x - x, h.z - z); if (k < d) { d = k; best = h; } }
    return best;
  }
  at(x: number, z: number) { return this.nearest(x, z, this.def.holeRadius); }
  /** Why no hole can be made here, or null when it can. */
  refuse(x: number, z: number): string | null {
    if (this.bed(x, z) > this.bottom - 0.4) return 'Too shallow here. Drill further from the shore';
    if (this.nearest(x, z, SPACING)) return 'Too close to another hole';
    return null;
  }
  /** Make a hole. The oldest one freezes over when there are too many. */
  drill(x: number, z: number): Hole | null {
    if (this.refuse(x, z)) return null;
    const h = { x, z, r: this.def.holeRadius };
    this.holes.push(h);
    if (this.holes.length > MOST) this.holes.shift();
    return h;
  }

  /**
   * Keep a body out of the solid ice. `oldY` is where it was before this step. Returns true when it lies on top.
   */
  collide(pos: Vector3, vel: Vector3, oldY: number, size: number): boolean {
    if (pos.y <= this.bottom - size) return false;
    const hole = this.at(pos.x, pos.z) ?? (oldY < this.top && oldY > this.bottom ? this.nearest(pos.x, pos.z, 0.6) : null);
    if (hole) {
      if (pos.y > this.top) return false;
      // The wall of the hole.
      const dx = pos.x - hole.x, dz = pos.z - hole.z, d = Math.hypot(dx, dz), room = Math.max(hole.r - size, 0.01);
      if (d > room) {
        pos.x = hole.x + (dx / d) * room; pos.z = hole.z + (dz / d) * room;
        const out = (vel.x * dx + vel.z * dz) / d;
        if (out > 0) { vel.x -= (out * dx) / d; vel.z -= (out * dz) / d; }
      }
      return false;
    }
    if (oldY <= this.bottom) { // from below
      pos.y = this.bottom - size;
      if (vel.y > 0) vel.y = 0;
      return false;
    }
    const top = this.surface(pos.x, pos.z) + 0.012;
    if (pos.y > top) return false;
    pos.y = top;
    if (vel.y < 0) vel.y *= -0.1;
    return true;
  }
}
