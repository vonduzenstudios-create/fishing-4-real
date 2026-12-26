import type { BaitKind, SpeciesDef } from '../content/types';
import { clamp, smoothstep } from '../core/math';
import { styleFit, urgeToMove, type RetrieveMix } from './retrieve';
import { temperOf } from './temper';

export interface Presentation {
  kind: BaitKind;
  /** Lure length in metres. */ size: number;
  flash: number;
  /** Speed through the water, m/s. */ speed: number;
  /** How much the speed varies: 0 steady .. 1 stop and go. */ liveliness: number;
  /** 0 = at the surface, 1 = at the bed. */ column: number;
  /** Bait is judged on its scent, a lure on its movement. */ isBait: boolean;
  lineVisibility: number;
  /** How the lure has been moving, as the fish saw it. */
  style?: RetrieveMix;
}
export interface Conditions { hour: number; waterTemp: number; pressure: number; bite: number; clarity: number; light: number }

export function activityAt(s: SpeciesDef, hour: number) {
  const a = s.activity;
  const dawn = Math.max(0, 1 - Math.abs(hour - 6.5) / 2.2), dusk = Math.max(0, 1 - Math.abs(hour - 19.5) / 2.2);
  const day = smoothstep(6, 9, hour) * (1 - smoothstep(17, 20, hour));
  const night = 1 - smoothstep(4, 7, hour) * (1 - smoothstep(19, 22, hour));
  const w = dawn + dusk + day + night;
  return (a.dawn * dawn + a.dusk * dusk + a.day * day + a.night * night) / Math.max(w, 1e-3);
}

/** Part of the depth where the fish feeds now: lower in bright light, higher in the dark. 0 = surface, 1 = bed. */
export const feedingColumn = (s: SpeciesDef, light: number) => clamp(s.depth.column + (light - 0.75) * 0.3, 0.05, 1);

/** 1 in comfortable water. Falls in cold water, and faster in warm water, which holds little oxygen. */
export function comfort(s: SpeciesDef, t: number) {
  return t < s.temp.min ? Math.exp(-(s.temp.min - t) / 4) : t > s.temp.max ? Math.exp(-(t - s.temp.max) / 3) : 1;
}

/** Everything that decides how much a fish wants what it sees. Each is about 1 when it is right, and 0 when it spoils the rest. */
export interface Factors { taste: number; size: number; motion: number; column: number; warmth: number; flash: number; shy: number; hour: number }
export function factors(s: SpeciesDef, fishLength: number, p: Presentation, c: Conditions, wariness = s.wariness): Factors {
  const taste = s.diet[p.kind] ?? 0;
  const ratio = p.size / Math.max(fishLength, 0.05); // about an eighth of its own length is ideal
  const size = Math.exp(-Math.pow(Math.log(ratio / 0.13) / 0.85, 2));
  // Cold fish are slow, and want a slow lure.
  const warmth = comfort(s, c.waterTemp), pace = s.retrieve.speed * (0.6 + 0.4 * warmth);
  let motion: number;
  if (p.isBait) motion = Math.exp(-p.speed * 1.5);
  else if (p.style) {
    // Speed matters most for a steady retrieve. A jig that hops in place has none to speak of.
    const off = Math.abs(p.speed - pace) * (p.speed < pace ? urgeToMove(p.style) : 1);
    motion = Math.exp(-Math.pow(off / s.retrieve.tolerance, 2)) * 0.85 * styleFit(p.kind, p.style, temperOf(s).retrieves);
  } else motion = Math.exp(-Math.pow((p.speed - pace) / s.retrieve.tolerance, 2)) * (0.75 + 0.4 * p.liveliness);
  const column = 1 - 0.75 * Math.min(1, Math.abs(p.column - feedingColumn(s, c.light)) * 1.2);
  const flash = p.isBait ? 1 : 1 + (p.flash - 0.5) * (c.light < 0.4 ? 0.6 : c.clarity > 0.7 ? -0.3 : 0.3);
  const shy = 1 - wariness * p.lineVisibility * c.clarity * 0.7;
  return { taste, size, motion, column, warmth, flash, shy, hour: activityAt(s, c.hour) };
}
/** How much one fish wants what it sees, 0..1. Pure, so that it can be tested and tuned. */
export function appeal(s: SpeciesDef, fishLength: number, p: Presentation, c: Conditions, wariness = s.wariness) {
  if (!((s.diet[p.kind] ?? 0) > 0)) return 0;
  const f = factors(s, fishLength, p, c, wariness);
  return clamp(f.taste * f.size * f.motion * f.column * f.warmth * f.flash * f.shy * f.hour * c.bite * (1 - 0.25 * c.pressure));
}

/** Weight in kg: most fish are near the common weight, a few are trophies. */
export function rollWeight(s: SpeciesDef, r: () => number, sizeMul = 1) {
  const n = Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(6.2832 * r());
  const sigma = Math.log(s.weight.trophy / s.weight.common) / 1.7;
  return clamp(s.weight.common * Math.exp(n * sigma) * sizeMul, s.weight.common * 0.15, s.weight.record);
}
export const lengthOf = (s: SpeciesDef, weight: number) => s.lengthK * Math.cbrt(weight);
export const tierOf = (s: SpeciesDef, weight: number) => (weight >= s.weight.trophy * 1.6 ? 'unique' : weight >= s.weight.trophy ? 'trophy' : 'common') as 'unique' | 'trophy' | 'common';
