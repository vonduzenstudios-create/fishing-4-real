import type { GroundbaitDef, SpeciesDef } from '../content/types';
import { clamp } from '../core/math';

/** Groundbait on the water: where it lies, and how much is left of it. */
export interface Feed { def: GroundbaitDef; x: number; z: number; /** Seconds. */ left: number }

/** Metres around the feed in which fish eat more eagerly, and from how far away they come. */
export const FEED_NEAR = 5, FEED_FAR = 45;
/** Feed that lies in the water at one time. */
export const FEEDS = 3;

/** How much a species goes for a groundbait, 0..1. */
export const feedTaste = (d: GroundbaitDef, s: SpeciesDef) => Math.max(0, ...d.likes.map((k) => s.diet[k] ?? 0));
/** Strength that is left, 1 at first. It fades at the end. */
export const feedLeft = (f: Feed) => clamp((f.left / f.def.seconds) * 2.5);
/** How much more eager a fish is at a place. 1 = no feed near. */
export function eagerness(feeds: readonly Feed[], s: SpeciesDef, x: number, z: number) {
  let more = 0;
  for (const f of feeds) more = Math.max(more, f.def.power * feedTaste(f.def, s) * feedLeft(f) * clamp(1.6 - Math.hypot(f.x - x, f.z - z) / FEED_NEAR));
  return 1 + more;
}
