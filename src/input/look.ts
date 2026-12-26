import { clamp, damp } from '../core/math';

/**
 * Mouse look. Browsers sometimes report one huge movement while the pointer is locked, most of all on Windows, and the first
 * reports after locking can hold the way to the middle of the screen. Those are dropped. What is left is eased over a few
 * hundredths of a second, so that uneven frames do not show as jerks.
 */
export class MouseLook {
  yaw = 0; pitch = -0.05;
  private toYaw = 0; private toPitch = -0.05;
  private recent = 0; private ignore = 0;

  set(yaw: number, pitch: number) { this.yaw = this.toYaw = yaw; this.pitch = this.toPitch = pitch; }
  /** What one stands on turns, and the eyes go along. */
  carry(turn: number) { this.yaw += turn; this.toYaw += turn; }
  /** Call when the pointer gets locked. */
  locked() { this.ignore = 2; this.recent = 0; }
  /** Pixels moved. Returns false when the report was thrown away. */
  move(dx: number, dy: number, sensitivity: number) {
    if (this.ignore > 0) { this.ignore--; return false; }
    const size = Math.hypot(dx, dy);
    // A hand speeds up over several reports. A glitch comes from nothing.
    const odd = size > 90 && size > 6 * this.recent + 60;
    this.recent += (Math.min(size, 400) - this.recent) * (odd ? 0.25 : 0.5);
    if (odd) return false;
    this.toYaw -= dx * sensitivity;
    this.toPitch = clamp(this.toPitch - dy * sensitivity, -1.45, 1.35);
    return true;
  }
  /** Turn the eyes to something by itself. The mouse still works. */
  drift(pitch: number, k: number) { this.toPitch += (pitch - this.toPitch) * k; }
  /** Turn the eyes to a yaw and a pitch, the short way round. */
  aim(yaw: number, pitch: number, k: number) {
    const d = yaw - this.toYaw;
    this.toYaw += Math.atan2(Math.sin(d), Math.cos(d)) * k; this.toPitch += (clamp(pitch, -1.45, 1.35) - this.toPitch) * k;
  }
  update(dt: number) {
    const k = damp(38, dt);
    this.yaw += (this.toYaw - this.yaw) * k;
    this.pitch += (this.toPitch - this.pitch) * k;
  }
}
