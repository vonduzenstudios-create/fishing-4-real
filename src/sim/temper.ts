import type { BaitKind, BiteStyle, FightMove, FishBehaviour, RetrieveStyle, SpeciesDef } from '../content/types';
import { clamp, smoothstep } from '../core/math';

/** The character of a species, complete. */
export interface Temper extends Required<Omit<FishBehaviour, 'retrieves' | 'moves'>> {
  retrieves: Record<RetrieveStyle, number>;
  moves: Record<FightMove, number>;
}

/** What a bite feels like at the rod. Times in seconds, pull as a fraction of the strength of the fish. */
export interface BiteFeel {
  /** Taps on a bait before the fish takes it. */ taps: [min: number, max: number];
  /** Time between two taps. */ gap: number;
  /** How long it keeps a bait, and a hard lure. */ bait: number; lure: number;
  /** A strike sooner than this pulls the bait out of its lips. */ early: number;
  pull: number;
  /** How readily it hooks itself on a lure that is being wound in. */ self: number;
}
export const BITES: Record<BiteStyle, BiteFeel> = {
  slam: { taps: [0, 1], gap: 0.4, bait: 2.4, lure: 1.8, early: 0, pull: 0.45, self: 1.4 },
  inhale: { taps: [0, 2], gap: 0.7, bait: 3, lure: 1.7, early: 0.15, pull: 0.25, self: 0.9 },
  peck: { taps: [2, 5], gap: 0.45, bait: 2.4, lure: 1.3, early: 0, pull: 0.18, self: 0.6 },
  run: { taps: [1, 3], gap: 0.9, bait: 5, lure: 1.8, early: 0.5, pull: 0.5, self: 1 },
  lift: { taps: [1, 3], gap: 0.8, bait: 3.2, lure: 1.5, early: 0.3, pull: 0.2, self: 0.6 },
};

const HUNT: BaitKind[] = ['spinner', 'spoon', 'crankbait', 'baitfish'], GRAZE: BaitKind[] = ['worm', 'eggs', 'insect', 'dough', 'crustacean'];
const mean = (s: SpeciesDef, kinds: BaitKind[]) => kinds.reduce((n, k) => n + (s.diet[k] ?? 0), 0) / kinds.length;
const cache = new WeakMap<SpeciesDef, Temper>();

/** Character of a species. Whatever its file leaves out follows from its diet, depth and strength. */
export function temperOf(s: SpeciesDef): Temper {
  const known = cache.get(s);
  if (known) return known;
  const hunt = mean(s, HUNT), graze = mean(s, GRAZE), f = s.fight, b = s.behaviour ?? {};
  const hunter = clamp(hunt / Math.max(hunt + graze, 0.01)), deep = smoothstep(0.6, 1, s.depth.column), quick = smoothstep(1.8, 5, f.speed);
  const bite: BiteStyle = hunter < 0.35 ? (f.power > 19 ? 'run' : 'peck') : hunter > 0.55 && f.headshake >= 0.7 ? 'slam' : 'inhale';
  const t: Temper = {
    bite,
    mouth: clamp(0.25 + 0.5 * hunter + 0.2 * f.headshake),
    schooling: clamp(0.65 - 0.5 * hunter - 0.1 * Math.log(Math.max(s.weight.common, 0.05))),
    curiosity: clamp(hunter * 1.2 - s.wariness * 0.7),
    cruise: 0,
    ...b,
    retrieves: { steady: 1, stopGo: 1 + 0.15 * hunter, twitch: 0.8 + 0.35 * hunter, liftDrop: 0.9 + 0.25 * deep, crawl: 0.75 + 0.45 * deep, still: 1, ...b.retrieves },
    moves: {
      run: 0.35 + 0.45 * quick, dive: 0.15 + 0.25 * deep, bulldog: 0.2 + 0.45 * deep, shake: f.headshake * 0.55, jump: f.jumps * 0.5,
      roll: 0.06, circle: 0.05 + 0.1 * smoothstep(3, 20, s.weight.common), charge: 0.06 * (0.5 + quick), ...b.moves,
    },
  };
  cache.set(s, t);
  return t;
}
