import type { SpeciesDef } from '../content/types';

/**
 * How a landed fish is held.
 * `palm`: a tiny one lies in the open hand. `one`: a hand around its belly, while the other keeps the rod.
 * `two`: one hand below the belly and one round the root of the tail, with the rod tucked under the arm.
 * `ground`: too heavy or too long to lift. It lies in the shallows or on the ground, and the angler kneels beside it.
 */
export type HoldKind = 'palm' | 'one' | 'two' | 'ground';

export function holdKind(s: SpeciesDef, length: number, weight: number): HoldKind {
  if (length < 0.17 || length * s.look.depth < 0.034) return 'palm';
  if (weight > 18 || length > 1.32) return 'ground';
  // A hand reaches around about 1.4 kg. Longer than half a metre, one hand is not enough either.
  return weight < 1.4 && length < 0.52 ? 'one' : 'two';
}
/** The rod hand is needed too, so the rod goes under the arm. */
export const freesRod = (k: HoldKind) => k === 'two' || k === 'ground';
