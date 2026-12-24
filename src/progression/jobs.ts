import { species, tackle } from '../content/registry';
import type { BaitKind, LocationDef, SpeciesDef } from '../content/types';
import { rng } from '../core/math';
import type { CatchRecord } from '../sim/types';
import { suits } from './profile';

export const KIND_NAME: Record<BaitKind, string> = {
  spinner: 'spinners', spoon: 'spoons', crankbait: 'plugs and poppers', jig: 'jigs and soft baits', fly: 'flies', worm: 'worms', eggs: 'fish eggs', insect: 'insects',
  baitfish: 'small fish', dough: 'dough', cutbait: 'cut fish', crustacean: 'shrimps and crabs',
};

/** One of today's jobs at a location. */
export interface Job {
  id: string;
  text: string;
  target: number;
  credits: number;
  xp: number;
  /** What an event adds to the progress. */
  count(event: 'landed' | 'kept' | 'released', r: CatchRecord, kind: BaitKind): number;
}

const nice = (x: number) => (x < 100 ? Math.ceil(x / 5) * 5 : x < 1000 ? Math.round(x / 10) * 10 : Math.round(x / 50) * 50);
const niceKg = (w: number) => (w < 1 ? Math.round(w * 20) / 20 : w < 10 ? Math.round(w * 2) / 2 : Math.round(w));
const kgText = (w: number) => (w < 1 ? `${Math.round(w * 1000)} g` : `${w} kg`);
const seedOf = (text: string) => { let h = 2166136261; for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619); return h >>> 0; };

/** Three jobs a day for every location, made from its own list of fish. The same day always has the same jobs. */
export function jobsFor(loc: LocationDef, day: number, level: number): Job[] {
  const r = rng(seedOf(`${loc.id}/${day}`)), total = loc.fish.reduce((s, f) => s + f.count, 0);
  if (!total) return [];
  const pick = (): { s: SpeciesDef; size: number } => {
    let k = r() * total;
    for (const f of loc.fish) if ((k -= f.count) <= 0) return { s: species.get(f.species)!, size: f.size ?? 1 };
    const f = loc.fish[0]; return { s: species.get(f.species)!, size: f.size ?? 1 };
  };
  const inShop = new Set([...tackle.values()].flatMap((t) => ((t.type === 'lure' || t.type === 'floatRig' || t.type === 'bait') && t.unlockLevel <= level && suits(t, !!loc.ice) ? [t.kind] : [])));
  const worth = (s: SpeciesDef, kg: number) => kg * (s.value.credits || s.value.xp * 0.7);
  const makers: (() => Job)[] = [
    () => {
      const { s, size } = pick(), n = 2 + Math.floor(r() * 2), kg = s.weight.common * size;
      return { id: 'some', text: `${s.name}: catch ${n}`, target: n, credits: nice(30 + worth(s, kg * n) * 0.8), xp: nice(30 + kg * n * s.value.xp * 0.4), count: (e, c) => (e === 'landed' && c.speciesId === s.id ? 1 : 0) };
    },
    () => {
      const { s, size } = pick(), kg = niceKg(s.weight.common * size * (1.25 + r() * 0.6));
      return { id: 'big', text: `${s.name}: catch one of ${kgText(kg)} or more`, target: 1, credits: nice(60 + worth(s, kg) * 1.6), xp: nice(40 + kg * s.value.xp * 0.8), count: (e, c) => (e === 'landed' && c.speciesId === s.id && c.weight >= kg ? 1 : 0) };
    },
    () => {
      const { s, size } = pick(), kinds = (Object.keys(s.diet) as BaitKind[]).filter((k) => s.diet[k]! >= 0.6 && inShop.has(k)), kind = kinds[Math.floor(r() * kinds.length)] ?? 'worm', kg = s.weight.common * size;
      return { id: 'method', text: `Catch 2 fish on ${KIND_NAME[kind]}`, target: 2, credits: nice(50 + worth(s, kg) * 1.4), xp: nice(40 + kg * s.value.xp * 0.8), count: (e, _c, k) => (e === 'landed' && k === kind ? 1 : 0) };
    },
    () => {
      const { s, size } = pick(), n = 3, kg = s.weight.common * size;
      return { id: 'release', text: `Release ${n} fish`, target: n, credits: nice(40 + worth(s, kg * n) * 0.8), xp: nice(40 + kg * n * s.value.xp * 0.4), count: (e) => (e === 'released' ? 1 : 0) };
    },
    () => {
      const mean = loc.fish.reduce((a, f) => { const s = species.get(f.species)!; return a + (s.weight.common * (f.size ?? 1) * f.count) / total; }, 0), kg = niceKg(mean * 4), { s } = pick();
      return { id: 'weight', text: `Catch ${kgText(kg)} of fish in total`, target: kg, credits: nice(40 + worth(s, kg) * 0.7), xp: nice(30 + kg * s.value.xp * 0.3), count: (e, c) => (e === 'landed' ? c.weight : 0) };
    },
  ];
  const out: Job[] = [];
  while (out.length < 3) out.push(...makers.splice(Math.floor(r() * makers.length), 1).map((m) => { const j = m(); return { ...j, id: `${loc.id}/${j.id}` }; }));
  return out;
}
