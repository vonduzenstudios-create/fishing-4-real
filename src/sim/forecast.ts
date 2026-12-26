import type { LocationDef } from '../content/types';
import { species } from '../content/registry';
import { clamp, rng } from '../core/math';
import { activityAt } from './appeal';

const seedOf = (text: string) => { let h = 2166136261; for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619); return h >>> 0; };
/** Hours between two times of the day, the short way round. */
const apart = (a: number, b: number) => { const d = Math.abs(a - b) % 24; return Math.min(d, 24 - d); };

/** Two times a day, different each day, when all fish of a place feed harder. */
export function peaksOf(place: string, day: number) {
  const r = rng(seedOf(`${place}/bite/${day}`)), first = 4.5 + r() * 12;
  return [{ at: first, more: 0.3 + r() * 0.3 }, { at: (first + 6 + r() * 5) % 24, more: 0.2 + r() * 0.25 }];
}
/** What the time of the day adds to the appetite. 1 = nothing. */
export const peakAt = (place: string, day: number, hour: number) => 1 + peaksOf(place, day).reduce((n, p) => n + p.more * Math.exp(-((apart(hour, p.at) / 0.9) ** 2)), 0);

export interface Forecast { /** How well the fish bite in each hour of the day, 0..1. */ hours: number[]; /** The best hour, 0..24. */ best: number }
/** The bite of a day, from the same numbers that the fish use. The weather can still change it. */
export function biteForecast(loc: LocationDef, day: number): Forecast {
  const fish = loc.fish.map((f) => ({ s: species.get(f.species)!, n: f.count })), total = fish.reduce((a, f) => a + f.n, 0) || 1;
  const at = (h: number) => (fish.reduce((a, f) => a + activityAt(f.s, h) * f.n, 0) / total) * peakAt(loc.id, day, h);
  let best = 6;
  for (let h = 0; h < 24; h += 0.25) if (at(h) > at(best)) best = h;
  return { hours: Array.from({ length: 24 }, (_, h) => clamp(at(h + 0.5) / 1.6)), best };
}
