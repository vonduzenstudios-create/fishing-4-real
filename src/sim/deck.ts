import type { BoatDef } from '../content/types';
import { hullHalf } from './boat';

/**
 * Where one stands and sits in a boat. In its own axes: x to the right, z towards the stern, and heights above the water line.
 * The models are built to the same measures.
 */
export interface Deck {
  /** Height of the boards under a point, or null where nobody can stand. */
  floor(x: number, z: number): number | null;
  /** The one who drives: where the hips or, standing, the feet are. */
  helm: { x: number; z: number; /** Top of the seat, or null for someone who stands. */ seat: number | null; /** Where the boots rest. */ feet: { y: number; z: number } };
  /** Can one get up and walk about? */
  roomy: boolean;
  /** Where one kneels, facing the bow, with room ahead for a big fish. */
  clear?: { x: number; z: number };
  /** The holder for the rod: where the reel is, and where the rod points. */
  holder: { at: [number, number, number]; axis: [number, number, number] };
  /** Height of the rim. Nothing of the water shows inside it. */
  rim: number;
}

/** From the top of a seat to the eyes. */
export const SITTING = 0.79;
const between = (v: number, a: number, b: number) => v > a && v < b;

const nowhere = () => null;
const DECKS: Record<BoatDef['drive'], (d: BoatDef) => Deck> = {
  paddle: () => ({ floor: nowhere, roomy: false, rim: 0.165, helm: { x: 0, z: 0.28, seat: 0.12, feet: { y: 0.03, z: -0.66 } }, holder: { at: [0.2, 0.42, -0.98], axis: [0.42, 0.85, -0.36] } }),
  pedal: () => ({ floor: nowhere, roomy: false, rim: 0.195, helm: { x: 0, z: 0.3, seat: 0.3, feet: { y: 0.16, z: -0.52 } }, holder: { at: [0.3, 0.46, -0.72], axis: [0.5, 0.82, -0.3] } }),
  tiller: (d) => ({
    roomy: true, clear: { x: 0, z: -0.12 }, rim: 0.5, helm: { x: 0.34, z: 1.52, seat: 0.36, feet: { y: 0.05, z: 1.0 } }, holder: { at: [0.72, 0.72, 0.62], axis: [0.62, 0.75, -0.12] },
    floor(x, z) {
      const half = d.length / 2, side = hullHalf(d, -z / half) - 0.24;
      if (Math.abs(x) > side || z < -half + 0.62 || z > 1.2) return null;
      if (z < -0.92) return 0.31;
      return between(z, -0.02, 0.38) ? 0.33 : 0.05;
    },
  }),
  wheel: (d) => ({
    roomy: true, clear: { x: 0, z: -0.84 }, rim: 0.74, helm: { x: 0, z: 0.42, seat: null, feet: { y: 0.2, z: 0.42 } }, holder: { at: [0.99, 1.02, -0.28], axis: [0.55, 0.8, -0.1] },
    floor(x, z) {
      const half = d.length / 2, side = hullHalf(d, -z / half) - 0.24;
      if (Math.abs(x) > side || z < -half + 1.0 || z > 2.05) return null;
      if (Math.abs(x) < 0.5 && between(z, -0.72, 0.14)) return null; // the console
      if (Math.abs(x) < 0.55 && between(z, 0.72, 1.3)) return null; // the leaning post
      return z < -1.2 ? 0.5 : 0.2;
    },
  }),
};
export const deckOf = (d: BoatDef): Deck => DECKS[d.drive](d);
/** Height of the eyes at the helm, above the water line. */
export const eyesAt = (k: Deck) => (k.helm.seat === null ? k.helm.feet.y + 1.66 : k.helm.seat + SITTING);
