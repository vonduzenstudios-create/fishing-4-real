/**
 * Keeps a headset at its own frame rate, which matters more there than any detail: late frames make people sick. A headset
 * waits for its screen, so a frame never takes less than one period, and nobody can tell how much time is left over. So the
 * level goes down at once when frames are late, and up again only as a try, less often each time that a try fails.
 */
export class Pace {
  /** 0 = everything, and each step up leaves more out. */
  level = 0;
  private mean = 0; private time = 0; private patience = 20; private tried = Infinity;
  constructor(readonly most: number) {}
  /** `dt` is the time since the last frame, and `hz` the frame rate of the headset. Returns true when the level changed. */
  update(dt: number, hz: number) {
    if (dt <= 0 || dt > 0.4) { this.time = 0; return false; } // the headset was off, or something loaded
    const period = dt * hz;
    this.mean = this.time === 0 ? period : this.mean + (period - this.mean) * Math.min(1, dt / 0.7);
    this.time += dt; this.tried += dt;
    if (this.time > 1.5 && this.mean > 1.15 && this.level < this.most) {
      if (this.tried < 8) this.patience = Math.min(this.patience * 3, 600);
      this.level++; this.time = 0; this.tried = Infinity;
      return true;
    }
    if (this.time > this.patience && this.mean < 1.04 && this.level > 0) { this.level--; this.time = 0; this.tried = 0; return true; }
    return false;
  }
}

/** What each level leaves out. `view` is the share of the picture's width that is drawn, and the others are factors. */
export const STEPS = [
  { view: 1, fovea: 0, mirror: 1, under: 1 },
  { view: 1, fovea: 1, mirror: 2, under: 1 },
  { view: 0.85, fovea: 1, mirror: 2, under: 0.85 },
  { view: 0.72, fovea: 1, mirror: 3, under: 0.75 },
  { view: 0.6, fovea: 1, mirror: 4, under: 0.7 },
] as const;
