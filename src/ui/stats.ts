import type { Game } from '../game';
import { species, tackle } from '../content/registry';
import type { SpeciesDef, TackleDef } from '../content/types';
import { hookHold, spoolRoom, worn } from '../sim/rig';
import { clamp } from '../core/math';
import { current, kilo, SLOTS } from './tackleList';

export interface Stat {
  label: string; text: string;
  /** Against everything in the shop, 0..1. */
  part: number;
  /** The same for what is on the rod now. */
  now?: number;
  /** A range on the scale, for the weight of lures. */
  from?: number;
  /** Against what is on the rod: 1 better, -1 worse. */
  trend?: 1 | -1;
}
const g = (kg: number) => `${Math.round(kg * 1000)} g`, cm = (m: number) => `${m < 0.1 ? +(m * 100).toFixed(1) : Math.round(m * 100)} cm`;

/** Where a value stands between the smallest and the largest of its kind. */
const ranges = new Map<string, [number, number]>();
function place<T extends TackleDef['type']>(type: T, name: string, of: (t: Extract<TackleDef, { type: T }>) => number, v: number, log = true) {
  let r = ranges.get(type + name);
  if (!r) { const all = [...tackle.values()].filter((t) => t.type === type).map((t) => of(t as never)).filter((x) => x > 0 || !log); ranges.set(type + name, (r = [Math.min(...all), Math.max(...all)])); }
  const f = (x: number) => (log ? Math.log(Math.max(x, 1e-6)) : x), k = (f(v) - f(r[0])) / Math.max(1e-6, f(r[1]) - f(r[0]));
  return 0.06 + 0.94 * clamp(k);
}

/** The numbers of an item as bars, next to those of the item that is on the rod. */
export function statsOf(game: Game, t: TackleDef): Stat[] {
  const slot = SLOTS.find((s) => s.types.includes(t.type))?.slot, on = slot ? current(game, slot) : null, now = on && on.id !== t.id && on.type === t.type ? on : null;
  /** `good` says which way is better: 1 more, -1 less, 0 neither. */
  const stat = <T extends TackleDef['type']>(type: T, label: string, of: (x: Extract<TackleDef, { type: T }>) => number, text: string, good: 1 | -1 | 0 = 1, log = true): Stat => {
    const v = of(t as never), o = now ? of(now as never) : undefined, d = o === undefined || !good || Math.abs(v - o) < 0.02 * Math.max(Math.abs(v), Math.abs(o)) ? 0 : Math.sign(v - o) * good;
    return { label, text, part: place(type, label, of, v, log), now: o === undefined ? undefined : place(type, label, of, o, log), trend: d ? (d as 1 | -1) : undefined };
  };
  switch (t.type) {
    case 'rod': {
      const cast = stat('rod', 'Lure weight', (r) => r.castWeight[1], `${t.castWeight[0]} to ${t.castWeight[1]} g`, 0);
      return [stat('rod', 'Breaks at', (r) => r.maxLoad, kilo(t.maxLoad)), { ...cast, from: place('rod', 'Lure weight', (r) => r.castWeight[1], t.castWeight[0]) - 0.06, now: undefined }, stat('rod', 'Length', (r) => r.length, `${t.length} m`, 0, false), stat('rod', 'Tip', (r) => r.action, t.action < 2 ? 'soft' : t.action < 3 ? 'medium' : 'fast', 0, false)];
    }
    case 'reel': {
      const line = tackle.get(game.progress.loadout.line), room = (r: typeof t) => (line?.type === 'line' ? spoolRoom(r, line) : r.capacity);
      return [stat('reel', 'Brake', (r) => r.maxDrag, kilo(t.maxDrag)), stat('reel', 'Line per turn', (r) => r.retrieve, `${t.retrieve.toFixed(2)} m`, 0, false), stat('reel', 'Room for your line', room, `${Math.round(room(t))} m`)];
    }
    case 'line': return [stat('line', 'Holds', (l) => l.strength, kilo(t.strength)), stat('line', 'Seen by fish', (l) => l.visibility, t.visibility < 0.13 ? 'hardly' : t.visibility < 0.3 ? 'a little' : t.visibility < 0.55 ? 'yes' : 'easily', -1, false), stat('line', 'Stretch', (l) => l.stretch, t.stretch > 0.2 ? 'a lot' : t.stretch > 0.1 ? 'some' : 'none', 0, false), stat('line', 'Length', (l) => l.metres ?? 200, `${t.metres ?? 200} m`, 0, false)];
    case 'leader': return [stat('leader', 'Holds', (l) => l.strength, kilo(t.strength)), stat('leader', 'Seen by fish', (l) => l.visibility, t.visibility < 0.13 ? 'hardly' : t.visibility < 0.3 ? 'a little' : 'yes', -1, false)];
    case 'lure': return [stat('lure', 'Weight', (l) => l.mass, g(t.mass), 0), stat('lure', 'Length', (l) => l.size, cm(t.size), 0), stat('lure', 'Flash', (l) => l.flash, t.flash > 0.8 ? 'bright' : t.flash > 0.45 ? 'medium' : 'dull', 0, false), t.dive ? { label: 'Dives to', text: `${t.dive} m`, part: clamp(t.dive / 4.2) } : { label: t.sink < 0 ? 'Floats' : 'Sinks', text: t.sink < 0 ? 'on top' : t.sink > 1 ? 'fast' : t.sink > 0.62 ? 'steadily' : 'slowly', part: clamp(Math.max(t.sink, 0.04) / 2.5) }];
    case 'floatRig': return [stat('floatRig', 'Weight', (l) => l.mass, g(t.mass), 0)];
    case 'bait': return [stat('bait', 'Size', (b) => b.size, cm(t.size), 0)];
    case 'net': return [stat('net', 'Holds', (n) => n.capacity, `${t.capacity} kg`), stat('net', 'Largest fish', (n) => n.maxFish, `${t.maxFish} kg`)];
    case 'hook': {
      // The fish that this hook holds well.
      let lo = Infinity, hi = 0; for (let l = 0.12; l < 3.2; l *= 1.05) if (hookHold(t.hook, l) >= 0.8) { lo = Math.min(lo, l); hi = l; }
      return hi ? [{ label: 'For fish of', text: hi > 3 ? `${Math.round(lo * 100)} cm and more` : `${Math.round(lo * 100)} to ${Math.round(hi * 100)} cm`, from: clamp(Math.log(lo / 0.12) / Math.log(26)), part: clamp(Math.log(hi / 0.12) / Math.log(26)) }] : [];
    }
    default: return [];
  }
}

/** The fish of this place that take a lure or a bait, best first. Those the player has not caught yet are only counted. */
export function takers(game: Game, t: TackleDef): { known: SpeciesDef[]; more: number } {
  const kind = t.type === 'lure' || t.type === 'bait' ? t.kind : null;
  if (!kind) return { known: [], more: 0 };
  const all = game.location.fish.map((f) => species.get(f.species)!).filter((s) => (s?.diet[kind] ?? 0) >= 0.55).sort((a, b) => b.diet[kind]! - a.diet[kind]!), known = all.filter((s) => game.progress.profile.records[s.id]);
  return { known, more: all.length - known.length };
}

/** How strong each part of the tackle is, so that one can see which gives way first. */
export function chain(game: Game) {
  const l = game.progress.loadout, rod = tackle.get(l.rod), reel = tackle.get(l.reel), line = tackle.get(l.line), leader = l.leader ? tackle.get(l.leader) : null, out: { name: string; load: number; brake?: true }[] = [];
  if (reel?.type === 'reel') out.push({ name: 'Brake of the reel', load: reel.maxDrag * worn(l.reelWear), brake: true });
  if (rod?.type === 'rod') out.push({ name: 'Rod', load: rod.maxLoad * worn(l.rodWear) });
  if (line?.type === 'line') out.push({ name: 'Line', load: line.strength });
  if (leader?.type === 'leader') out.push({ name: 'Leader', load: leader.strength });
  const weakest = Math.min(...out.filter((x) => !x.brake).map((x) => x.load)), most = Math.max(...out.map((x) => x.load));
  return out.map((x) => ({ ...x, text: kilo(x.load), part: x.load / most, weakest: !x.brake && x.load === weakest }));
}
