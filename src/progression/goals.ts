import { species } from '../content/registry';
import type { Profile } from './profile';

/** Long-term goals. `value` reads the progress from the profile, so a new goal also counts what was done before. */
export interface Goal { id: string; name: string; text: string; target: number; credits: number; xp: number; value(p: Profile): number }

const best = (p: Profile) => Math.max(0, ...Object.values(p.records).map((r) => r.weight));
const kinds = (p: Profile) => new Set(Object.values(p.journal).flatMap((j) => Object.keys(j.on))).size;
const deepest = (p: Profile) => Math.max(0, ...Object.values(p.journal).map((j) => j.caught));
const steps = (id: string, name: string, text: (n: number) => string, value: Goal['value'], list: [target: number, credits: number, xp: number][]): Goal[] =>
  list.map(([target, credits, xp], i) => ({ id: `${id}-${target}`, name: list.length > 1 ? `${name} ${['I', 'II', 'III', 'IV', 'V'][i]}` : name, text: text(target), target, credits, xp, value }));

export const GOALS: Goal[] = [
  ...steps('caught', 'Angler', (n) => (n === 1 ? 'Catch your first fish' : `Catch ${n} fish`), (p) => p.caught, [[1, 50, 30], [10, 150, 100], [50, 500, 400], [200, 2000, 1500], [1000, 8000, 6000]]),
  ...steps('species', 'Naturalist', (n) => `Catch ${n} species`, (p) => Object.keys(p.records).filter((id) => species.has(id)).length, [[3, 120, 80], [8, 400, 300], [20, 1500, 1200], [40, 5000, 4000]]),
  ...steps('places', 'Traveller', (n) => `Catch a fish in ${n} locations`, (p) => new Set(Object.values(p.journal).flatMap((j) => j.places)).size, [[2, 150, 100], [5, 700, 500], [9, 2500, 2000], [12, 6000, 5000]]),
  ...steps('trophy', 'Trophy hunter', (n) => (n === 1 ? 'Catch a trophy fish' : `Catch ${n} trophy fish`), (p) => p.stats.trophies + p.stats.uniques, [[1, 200, 150], [10, 1200, 900], [50, 5000, 4000]]),
  ...steps('unique', 'Once in a lifetime', () => 'Catch a unique fish', (p) => p.stats.uniques, [[1, 1000, 800]]),
  ...steps('heavy', 'Heavyweight', (n) => `Catch a fish of ${n} kg`, best, [[5, 200, 150], [15, 700, 500], [40, 2200, 1800], [100, 7000, 6000]]),
  ...steps('release', 'Let it swim', (n) => `Release ${n} fish`, (p) => p.stats.released, [[5, 100, 100], [50, 800, 1000], [250, 3000, 5000]]),
  ...steps('kinds', 'All-rounder', (n) => `Catch fish on ${n} kinds of bait and lure`, kinds, [[3, 120, 100], [7, 700, 600], [12, 3000, 2500]]),
  ...steps('specialist', 'Specialist', (n) => `Catch ${n} fish of one species`, deepest, [[10, 200, 150], [50, 1500, 1200]]),
  ...steps('light', 'Light touch', (n) => (n === 1 ? 'Land a fish that weighs more than your line can hold' : `Land ${n} fish that weigh more than your line can hold`), (p) => p.stats.lightLine, [[1, 250, 250], [10, 1500, 1500]]),
  ...steps('legends', 'Teller of tales', (n) => (n === 1 ? 'Catch a legendary fish' : `Catch ${n} legendary fish`), (p) => Object.keys(p.legends).length, [[1, 1500, 1200], [4, 5000, 4000], [12, 20000, 15000]]),
  ...steps('contests', 'Contender', (n) => (n === 1 ? 'Win a contest' : `Win ${n} contests`), (p) => p.medals[0], [[1, 300, 250], [5, 1500, 1200], [25, 8000, 6000]]),
  ...steps('jobs', 'Dependable', (n) => `Finish ${n} jobs`, (p) => p.stats.jobs, [[3, 150, 100], [20, 1000, 800], [100, 5000, 4000]]),
  ...steps('earned', 'Fishmonger', (n) => `Earn ${n} credits from fish`, (p) => p.stats.earned, [[1000, 200, 200], [20000, 2500, 2500]]),
];
