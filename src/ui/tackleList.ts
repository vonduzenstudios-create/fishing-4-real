import type { Game } from '../game';
import { tackle } from '../content/registry';
import type { TackleDef } from '../content/types';
import { adviceFor } from '../progression/advice';
import { packOf } from '../progression/profile';
import { spoolRoom, terminalOf } from '../sim/rig';
import type { Loadout } from '../sim/types';

// What the menu on the screen and the menu in the headset have in common: which tackle there is, and what can be done with it.

export type Slot = 'rod' | 'reel' | 'line' | 'terminal' | 'bait' | 'hook' | 'leader' | 'net';
export const SLOTS: { slot: Slot; title: string; types: TackleDef['type'][] }[] = [
  { slot: 'terminal', title: 'Lure or rig', types: ['lure', 'floatRig'] }, { slot: 'bait', title: 'Bait', types: ['bait'] }, { slot: 'hook', title: 'Hook', types: ['hook'] }, { slot: 'leader', title: 'Leader', types: ['leader'] },
  { slot: 'line', title: 'Line', types: ['line'] }, { slot: 'reel', title: 'Reel', types: ['reel'] }, { slot: 'rod', title: 'Rod', types: ['rod'] }, { slot: 'net', title: 'Net', types: ['net'] },
];
export const GROUPS: [name: string, test: (t: TackleDef) => boolean][] = [
  ['All', () => true], ['Spinners', (t) => t.type === 'lure' && t.look === 'spinner'], ['Spoons', (t) => t.type === 'lure' && t.look === 'spoon'], ['Divers', (t) => t.type === 'lure' && t.look === 'crankbait'],
  ['Topwater', (t) => t.type === 'lure' && (t.look === 'popper' || t.look === 'frog')], ['Jigs', (t) => t.type === 'lure' && t.look === 'jig'], ['Soft', (t) => t.type === 'lure' && t.look === 'soft'],
  ['Floats', (t) => t.type === 'floatRig' && t.rig !== 'bottom'], ['Bottom', (t) => t.type === 'floatRig' && t.rig === 'bottom'],
];

export const kilo = (newton: number) => { const k = newton / 9.81; return `${k < 10 ? k.toFixed(1) : Math.round(k)} kg`; };
const hookName = (h: number) => (h < 0 ? `${-h}/0` : String(h));
const grams = (kg: number) => `${Math.round(kg * 1000)} g`;
const seen = (v: number) => (v < 0.13 ? 'nearly invisible' : v < 0.3 ? 'hard to see' : v < 0.55 ? 'visible' : 'easy to see');

/** How each lure wants to be moved. It follows the table in sim/retrieve.ts. */
const RETRIEVE = { spinner: 'pull steadily', spoon: 'pull, then let it fall', crankbait: 'stop and go', popper: 'short jerks, then wait', frog: 'short jerks, then wait', jig: 'lift and drop', soft: 'lift and drop' } as const;

export const isBaited = (game: Game) => terminalOf(game.progress.loadout).type === 'floatRig';
export const current = (game: Game, slot: Slot) => { const id = slot === 'net' ? game.progress.profile.net : game.progress.loadout[slot]; return id ? tackle.get(id) ?? null : null; };
export const slotUsable = (game: Game, slot: Slot) => (slot !== 'bait' && slot !== 'hook') || isBaited(game);

export function itemsFor(game: Game, slot: Slot, group = 0) {
  const types = SLOTS.find((s) => s.slot === slot)!.types, p = game.progress, ice = p.onIce && [...tackle.values()].some((t) => t.type === 'rod' && t.ice);
  const fits = (t: TackleDef) => (t.type === 'rod' ? !!t.ice === ice : t.type === 'lure' ? (ice ? !!t.ice || (t.sink > 0 && t.mass <= 0.03 && t.look !== 'spinner') : !t.ice) : t.type === 'floatRig' ? !ice || t.mass <= 0.02 : true);
  return [...tackle.values()].filter((t) => types.includes(t.type) && fits(t) && (slot !== 'terminal' || GROUPS[group][1](t)))
    .sort((a, b) => Number(p.owns(b.id)) - Number(p.owns(a.id)) || a.unlockLevel - b.unlockLevel || a.price - b.price);
}

export interface Fact { text: string; /** Against what is in use: 1 better, -1 worse. */ trend?: 1 | -1 }
/** What to know about an item, compared with what is in use. */
export function facts(game: Game, t: TackleDef): Fact[] {
  const l = game.progress.loadout, slot = SLOTS.find((s) => s.types.includes(t.type))!.slot, now = current(game, slot);
  const than = (a: number, b: number | undefined): Fact['trend'] => (b === undefined || now?.id === t.id || Math.abs(a - b) < 0.02 * Math.max(a, b) ? undefined : a > b ? 1 : -1);
  const f = (text: string, trend?: Fact['trend']): Fact => ({ text, trend });
  switch (t.type) {
    case 'rod': { const o = now?.type === 'rod' ? now : undefined; return [f(`breaks at ${kilo(t.maxLoad)}`, than(t.maxLoad, o?.maxLoad)), f(`casts ${t.castWeight[0]} to ${t.castWeight[1]} g`), f(t.action < 2 ? 'bends to the grip' : t.action < 3 ? 'bends halfway' : 'bends at the tip'), ...(t.use ? [f(t.use)] : [])]; }
    case 'reel': { const o = now?.type === 'reel' ? now : undefined, line = tackle.get(l.line); return [f(`brakes ${kilo(t.maxDrag)}`, than(t.maxDrag, o?.maxDrag)), f(`${t.retrieve.toFixed(2)} m per turn`, than(t.retrieve, o?.retrieve)), ...(line?.type === 'line' ? [f(`${Math.round(spoolRoom(t, line))} m of your line`, than(spoolRoom(t, line), o && spoolRoom(o, line)))] : [])]; }
    case 'line': { const o = now?.type === 'line' ? now : undefined; return [f(`holds ${kilo(t.strength)}`, than(t.strength, o?.strength)), f(seen(t.visibility)), f(t.stretch > 0.2 ? 'stretches' : t.stretch > 0.1 ? 'stretches a little' : 'no stretch'), ...(t.metres ? [f(`${t.metres} m`)] : [])]; }
    case 'leader': return [f(`holds ${kilo(t.strength)}`), f(seen(t.visibility)), ...(t.wire ? [f('stops teeth')] : [])];
    case 'lure': return [f(`${grams(t.mass)}, ${Math.round(t.size * 100)} cm`), f(t.sink < 0 && !t.dive ? 'stays on top' : t.dive ? `dives to ${t.dive} m` : t.sink > 1 ? 'sinks fast' : t.sink > 0.62 ? 'sinks' : 'sinks slowly'), f(`hook ${hookName(t.hook)}`), f(RETRIEVE[t.look])];
    case 'floatRig': return [f(grams(t.mass)), f(t.rig === 'bottom' ? `bait ${t.leader} m behind the sinker` : 'depth can be set')];
    case 'bait': return [f(`${t.size < 0.1 ? (t.size * 100).toFixed(1).replace('.0', '') : Math.round(t.size * 100)} cm`)];
    case 'hook': return [];
    case 'net': { const o = now?.type === 'net' ? now : undefined; return [f(`holds ${t.capacity} kg`, than(t.capacity, o?.capacity)), f(`fish up to ${t.maxFish} kg`, than(t.maxFish, o?.maxFish))]; }
  }
}

/** A lure or bait that many fish at this place like. */
export function likedHere(game: Game, t: TackleDef) {
  if (t.type !== 'lure' && t.type !== 'bait') return false;
  const a = adviceFor(game.location);
  return (a.liking.get(t.kind) ?? 0) >= 0.7 * (a.kinds[0]?.[1] ?? 1);
}

/** Change a part of the tackle. Returns what to tell the player if it is not possible. */
export function equip(game: Game, change: Partial<Loadout>): string | null {
  return game.equip(game.progress.with(change)) ? null : 'Reel in first';
}
export function takeRig(game: Game, n: number): string | null {
  if (game.progress.onIce) return 'One rod is enough on the ice';
  if (game.session.phase !== 'ready') return 'Reel in first';
  return game.equip(game.progress.pickRig(n)) ? null : 'Reel in first';
}

export interface Action { label: string; enabled: boolean; main?: boolean; /** Returns a problem, or null. */ run(): string | null }
export function actionsFor(game: Game, t: TackleDef): Action[] {
  const p = game.progress, own = p.owns(t.id), slot = SLOTS.find((s) => s.types.includes(t.type))!.slot, on = current(game, slot)?.id === t.id, out: Action[] = [];
  const locked = p.level < t.unlockLevel, use = (): string | null => {
    if (slot === 'net') { p.useNet(t.id); return null; }
    return equip(game, { [slot]: t.id });
  };
  const broken = p.profile.broken.includes(t.id), cost = p.repairCost(t.id), optional = slot === 'leader' || slot === 'hook';
  if (own && !broken) out.push(on && optional ? { label: 'Take off', enabled: true, run: () => equip(game, { [slot]: undefined }) } : { label: on ? 'In use' : 'Use', enabled: !on && slotUsable(game, slot), main: true, run: use });
  if (own && cost > 0 && (broken || (p.profile.wear[t.id] ?? 0) > 0.05)) out.push({ label: `Repair ${cost} cr`, enabled: p.profile.credits >= cost, run: () => p.repair(t.id) });
  if (p.canBuy(t)) {
    const pack = t.type === 'line' ? '' : packOf(t) > 1 ? ` for ${packOf(t)}` : '';
    out.push({
      label: locked ? `Level ${t.unlockLevel}` : own ? (t.type === 'line' ? `Refill ${t.price} cr` : `${packOf(t)} more, ${t.price} cr`) : `${t.price} cr${pack}`, enabled: !locked && p.profile.credits >= t.price, main: !own,
      // New tackle goes straight onto the rod if nothing is in the water.
      run: () => { const e = p.buy(t.id); if (e) return e; if (!own && slotUsable(game, slot) && (slot === 'net' || game.session.phase === 'ready')) use(); return null; },
    });
  }
  return out;
}
/** How much is left, and in what state. */
export function stateOf(game: Game, t: TackleDef) {
  const p = game.progress, n = p.left(t.id), wear = p.profile.wear[t.id] ?? 0;
  if (p.profile.broken.includes(t.id)) return 'Broken';
  if (!p.owns(t.id)) return '';
  if (t.type === 'rod' || t.type === 'reel') return wear > 0.05 ? `${Math.round((1 - wear) * 100)}% condition` : '';
  if (t.type === 'net') return '';
  return n === Infinity ? (t.type === 'bait' ? 'Never runs out' : '') : t.type === 'line' ? `${Math.round(n)} m left` : `${n} left`;
}
