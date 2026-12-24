import { species, tackle } from '../content/registry';
import type { BaitKind, LocationDef, SpeciesDef } from '../content/types';
import { lengthOf } from '../sim/appeal';
import { hookHold, rigOf } from '../sim/rig';
import type { Loadout } from '../sim/types';
import { KIND_NAME } from './jobs';
import { suits, type JournalEntry } from './profile';

const kilo = (newton: number) => { const k = newton / 9.81; return k < 10 ? k.toFixed(1) : String(Math.round(k)); };
const pull = (s: SpeciesDef, weight: number) => s.fight.power * Math.pow(weight, 2 / 3);
const list = (x: string[]) => (x.length < 2 ? x.join('') : `${x.slice(0, -1).join(', ')} and ${x[x.length - 1]}`);

/** What to bring to a place, worked out from the fish that live there. */
export function adviceFor(loc: LocationDef) {
  const fish = loc.fish.map((f) => ({ s: species.get(f.species)!, n: f.count, size: f.size ?? 1 })), total = fish.reduce((a, f) => a + f.n, 0) || 1;
  const liking = new Map<BaitKind, number>(), usable = new Set([...tackle.values()].flatMap((t) => ((t.type === 'lure' || t.type === 'bait') && suits(t, !!loc.ice) ? [t.kind] : [])));
  for (const f of fish) for (const [k, v] of Object.entries(f.s.diet) as [BaitKind, number][]) if (usable.has(k)) liking.set(k, (liking.get(k) ?? 0) + (v * f.n) / total);
  const kinds = [...liking].sort((a, b) => b[1] - a[1]);
  // Line that holds the usual fish, and line that holds nine in ten trophies.
  const usual = fish.map((f) => ({ v: pull(f.s, f.s.weight.common * f.size), n: f.n })).sort((a, b) => a.v - b.v);
  let k = 0; const middle = usual.find((u) => (k += u.n) >= total / 2)?.v ?? 20;
  const top = Math.max(20, ...fish.map((f) => pull(f.s, f.s.weight.trophy * f.size)));
  const teeth = fish.reduce((a, f) => a + ((f.s.teeth ?? 0) > 0.3 ? f.n : 0), 0) / total;
  return { kinds, liking, low: Math.max(15, middle * 1.1), high: Math.max(25, top * 1.1), teeth, fish };
}
export function bring(loc: LocationDef) {
  const a = adviceFor(loc);
  return `Line of ${kilo(a.low)} to ${kilo(a.high)} kg. Fish here like ${list(a.kinds.slice(0, 3).map(([k]) => KIND_NAME[k]))}.${a.teeth > 0.12 ? ' Some have teeth: bring a wire leader.' : ''}`;
}

export interface Remark { good: boolean; text: string }
/** An honest look at the tackle in hand: what is the weakest part, and what does not fit. */
export function review(l: Loadout, loc: LocationDef): Remark[] {
  const { rod, reel, line, terminal, wire } = rigOf(l), a = adviceFor(loc), out: Remark[] = [], g = terminal.mass * 1000;
  out.push(rod.maxLoad < line.strength
    ? { good: false, text: `The rod is the weakest part. It breaks at ${kilo(rod.maxLoad)} kg, before the line does.` }
    : { good: line.strength >= a.low, text: `The line holds ${kilo(line.strength)} kg.${line.strength < a.low ? ` The usual fish here asks for ${kilo(a.low)} kg.` : line.strength < a.high * 0.3 ? ' The largest fish here are far too strong for it.' : line.strength < a.high ? ' A trophy will need patience.' : ''}` });
  if (loc.ice && g > rod.castWeight[1] * 1.15) out.push({ good: false, text: `${Math.round(g)} g is too heavy for this rod. It hides the bites.` });
  if (!loc.ice && g < rod.castWeight[0] * 0.8) out.push({ good: false, text: `${Math.round(g)} g is too light for this rod, so casts fall short.` });
  if (!loc.ice && g > rod.castWeight[1] * 1.15) out.push({ good: false, text: `${Math.round(g)} g is too heavy for this rod, so casts fall short.` });
  if (reel.maxDrag < Math.min(line.strength, rod.maxLoad) * 0.3) out.push({ good: false, text: `The brake of the reel ends at ${kilo(reel.maxDrag)} kg, far below what the line can take.` });
  if (reel.capacity < 90) out.push({ good: false, text: `Only ${Math.round(reel.capacity)} m of line on the reel. A strong fish takes that in one run.` });
  const taste = a.liking.get(terminal.kind) ?? 0, most = a.kinds[0]?.[1] ?? 1;
  out.push(taste > most * 0.55 ? { good: true, text: `Many fish here take ${KIND_NAME[terminal.kind]}.` } : taste > 0 ? { good: false, text: `Few fish here take ${KIND_NAME[terminal.kind]}.` } : { good: false, text: `No fish here takes ${KIND_NAME[terminal.kind]}.` });
  const takers = a.fish.filter((f) => f.s.diet[terminal.kind]), n = takers.reduce((s, f) => s + f.n, 0);
  if (n) {
    const hold = takers.reduce((s, f) => s + (hookHold(terminal.hook, lengthOf(f.s, f.s.weight.common * f.size)) * f.n) / n, 0), long = takers.reduce((s, f) => s + (lengthOf(f.s, f.s.weight.common * f.size) * f.n) / n, 0);
    if (hold < 0.7) out.push({ good: false, text: hookHold(terminal.hook + 2, long) > hookHold(terminal.hook - 2, long) ? 'The hook is too large for most mouths here.' : 'The hook is too small for the fish here, and tears out.' });
  }
  if (a.teeth > 0.12 && !wire) out.push({ good: false, text: `Fish with teeth live here, and they can bite through your ${l.leader ? 'leader' : 'line'}.` });
  return out;
}


export interface Note { label: string; text: string; /** Catches needed before the angler knows this. */ need: number }
/** What the angler learns about a species, a bit more with every catch. */
export function notes(s: SpeciesDef, entry: JournalEntry | undefined): Note[] {
  const n = entry?.caught ?? 0, diet = (Object.entries(s.diet) as [BaitKind, number][]).sort((a, b) => b[1] - a[1]).filter(([, v]) => v > 0.5).slice(0, 4).map(([k]) => KIND_NAME[k]);
  const times = (Object.entries(s.activity) as [string, number][]).filter(([, v]) => v >= 0.8 * Math.max(...Object.values(s.activity))).map(([k]) => ({ dawn: 'at dawn', day: 'by day', dusk: 'at dusk', night: 'at night' })[k]!);
  const where = s.depth.column > 0.75 ? 'close to the bed' : s.depth.column < 0.3 ? 'near the surface' : 'in mid-water';
  const speed = s.retrieve.speed < 0.45 ? 'slow' : s.retrieve.speed < 0.85 ? 'steady' : 'fast';
  return ([['Takes', list(diet), 1], ['Feeds', list(times), 2], ['Lives', `${s.depth.min} to ${s.depth.max} m deep, ${where}`, 4], ['Follows', `a ${speed} lure, about ${s.retrieve.speed.toFixed(1)} m/s`, 6], ['Trophy', `from ${s.weight.trophy} kg`, 8]] as [string, string, number][])
    .map(([label, text, need]) => ({ label, need, text: n >= need ? text : `? (${need - n} more)` }));
}
