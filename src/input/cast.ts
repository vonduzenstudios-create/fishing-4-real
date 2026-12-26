import { Euler, Vector3 } from 'three';
import type { RodDef } from '../content/types';
import { clamp } from '../core/math';
import { CLEAN } from '../sim/session';
import { BAIL_PULL, castSpeed } from '../sim/tether';

/** Seconds from the first move of the rod to the top of the swing. */
const SWING = 1.35;
/** From here to the top the cast is clean. */
export const SWEET = 0.94;
/** Below this a cast is taken back. */
export const LEAST = 0.08;

/**
 * Power of a cast after `t` seconds of holding: it rises to the top, slows down there, and sinks and rises again for who waits.
 * The slow top is what makes a clean cast possible.
 */
export function castPower(t: number) {
  const wave = 0.5 - 0.5 * Math.cos((Math.PI * t) / SWING);
  return t < SWING ? wave : 0.45 + 0.55 * wave;
}

/** The way a cast goes for eyes that look along `pitch` and `yaw`. */
export const castDirection = (pitch: number, yaw: number) => new Vector3(0, 0, -1).applyEuler(new Euler(clamp(pitch, -0.4, 0.5) + 0.42, yaw, 0, 'YXZ'));

/** Where a cast comes down. The same flight as in `Tether`, in coarser steps. */
export function landing(from: Vector3, direction: Vector3, power: number, rod: RodDef, mass: number, ground: (x: number, z: number) => number, out: Vector3) {
  const h = 1 / 60, drag = 1.3e-4 / Math.min(mass, 0.05), v = direction.clone().setLength(castSpeed(power, rod, mass) * (power >= SWEET ? CLEAN : 1));
  const back = new Vector3();
  out.copy(from);
  for (let i = 0; i < 600; i++) {
    // The line that runs off the spool pulls back a little, which counts for a light lure.
    v.y -= 9.81 * h; v.addScaledVector(back.subVectors(from, out).normalize(), (BAIL_PULL / mass) * h); v.multiplyScalar(1 / (1 + drag * v.length() * h)); out.addScaledVector(v, h);
    const floor = Math.max(0, ground(out.x, out.z));
    if (out.y <= floor) { out.y = floor; break; }
  }
  return out;
}
