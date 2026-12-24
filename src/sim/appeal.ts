import type { BaitKind, SpeciesDef } from '../content/types';
import { clamp, smoothstep } from '../core/math';

export interface Presentation {
  kind: BaitKind;
  /** Lure length in metres. */ size: number;
  flash: number;
  /** Speed through the water, m/s. */ speed: number;
  /** How much the speed varies: 0 steady .. 1 stop and go. */ liveliness: number;
  /** 0 = at the surface, 1 = at the bed. */ column: number;
  /** Bait is judged on its scent, a lure on its movement. */ isBait: boolean;
  lineVisibility: number;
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

/** How much one fish wants what it sees, 0..1. Pure, so that it can be tested and tuned. */
export function appeal(s: SpeciesDef, fishLength: number, p: Presentation, c: Conditions) {
  const taste = s.diet[p.kind] ?? 0;
  if (taste <= 0) return 0;
  const ratio = p.size / Math.max(fishLength, 0.05); // about an eighth of its own length is ideal
  const size = Math.exp(-Math.pow(Math.log(ratio / 0.13) / 0.85, 2));
  const motion = p.isBait
    ? Math.exp(-p.speed * 1.5)
    : Math.exp(-Math.pow((p.speed - s.retrieve.speed) / s.retrieve.tolerance, 2)) * (0.75 + 0.4 * p.liveliness);
  const column = 1 - 0.75 * Math.min(1, Math.abs(p.column - s.depth.column) * 1.2);
  const t = c.waterTemp, comfort = t < s.temp.min ? Math.exp(-(s.temp.min - t) / 4) : t > s.temp.max ? Math.exp(-(t - s.temp.max) / 3) : 1;
  const flash = p.isBait ? 1 : 1 + (p.flash - 0.5) * (c.light < 0.4 ? 0.6 : c.clarity > 0.7 ? -0.3 : 0.3);
  const shy = 1 - s.wariness * p.lineVisibility * c.clarity * 0.7;
  return clamp(taste * size * motion * column * comfort * flash * shy * activityAt(s, c.hour) * c.bite * (1 - 0.25 * c.pressure));
}

/** Weight in kg: most fish are near the common weight, a few are trophies. */
export function rollWeight(s: SpeciesDef, r: () => number, sizeMul = 1) {
  const n = Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(6.2832 * r());
  const sigma = Math.log(s.weight.trophy / s.weight.common) / 1.7;
  return clamp(s.weight.common * Math.exp(n * sigma) * sizeMul, s.weight.common * 0.15, s.weight.record);
}
export const lengthOf = (s: SpeciesDef, weight: number) => s.lengthK * Math.cbrt(weight);
export const tierOf = (s: SpeciesDef, weight: number) => (weight >= s.weight.trophy * 1.6 ? 'unique' : weight >= s.weight.trophy ? 'trophy' : 'common') as 'unique' | 'trophy' | 'common';
