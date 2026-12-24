import { tackle, tackleOf } from '../content/registry';
import type { FloatRigDef, LineDef, LureDef, ReelDef, RodDef, SpeciesDef } from '../content/types';
import { clamp } from '../core/math';
import type { Loadout } from './types';

/** Everything on the rod, worked out into the parts that the simulation uses. */
export interface Rig { rod: RodDef; reel: ReelDef; line: LineDef; terminal: LureDef | FloatRigDef; /** The leader is wire. */ wire: boolean }

const find = <K extends 'bait' | 'hook' | 'leader'>(id: string | undefined, type: K) => (id && tackle.get(id)?.type === type ? tackleOf(id, type) : null);

/** Strength that is left in worn tackle. The first third of the wear costs nothing. */
export const worn = (wear = 0) => 1 - 0.4 * clamp((wear - 0.33) / 0.67);
/** Metres of a line that fit on a reel. */
export const spoolRoom = (reel: ReelDef, line: LineDef) => (reel.spoolFor ? reel.capacity * (reel.spoolFor / line.diameter) ** 2 : reel.capacity);

export function rigOf(l: Loadout): Rig {
  const rod = tackleOf(l.rod, 'rod'), reel = tackleOf(l.reel, 'reel'), main = tackleOf(l.line, 'line'), leader = find(l.leader, 'leader');
  // The weakest part gives way first, and the fish sees what is next to the hook.
  const line: LineDef = leader ? { ...main, strength: Math.min(main.strength, leader.strength), visibility: leader.visibility * 0.75 + main.visibility * 0.25 } : main;
  return {
    rod: { ...rod, maxLoad: rod.maxLoad * worn(l.rodWear) },
    reel: { ...reel, maxDrag: reel.maxDrag * worn(l.reelWear), capacity: Math.max(25, Math.min(spoolRoom(reel, main), l.metres ?? Infinity)) },
    line, terminal: terminalOf(l), wire: !!leader?.wire,
  };
}

export function terminalOf(l: Loadout): LureDef | FloatRigDef {
  const t = tackle.get(l.terminal);
  if (t?.type === 'lure') return t;
  if (t?.type !== 'floatRig') throw new Error(`No lure or rig "${l.terminal}"`);
  const bait = find(l.bait, 'bait'), hook = find(l.hook, 'hook');
  const leader = t.rig === 'bottom' ? t.leader : clamp(l.depth ?? t.leader, 0.15, 12);
  return { ...t, leader, ...(bait && { kind: bait.kind, size: bait.size, name: `${t.name}, ${bait.name.toLowerCase()}` }), hook: hook?.hook ?? t.hook };
}

/** Drag setting that stays below the breaking point of the rod and the line, as a fraction of what the reel can do. */
export const safeDrag = (r: Pick<Rig, 'rod' | 'reel' | 'line'>) => clamp((0.6 * Math.min(r.line.strength, r.rod.maxLoad)) / r.reel.maxDrag, 0.03, 1);

/** Gape of a hook in millimetres, from its size number: 10 is small, 1 is medium, -4 is a 4/0. */
export const gape = (hook: number) => 10.5 * Math.exp(-0.115 * (hook - 1));
/**
 * How well a hook holds in a mouth, 0.35 .. 1. A hook that is too small tears out of a big fish. One that is too large
 * does not go into a small mouth.
 */
export function hookHold(hook: number, fishLength: number) {
  const ratio = Math.log(gape(hook) / (fishLength * 14)); // a 45 cm trout suits a size 6
  return clamp(1.12 * Math.exp(-((ratio / (ratio < 0 ? 1.5 : 0.95)) ** 2)), 0.35, 1);
}

/** Chance per second that a fish bites through the leader. */
export const biteOff = (s: SpeciesDef, wire: boolean, line: LineDef) => (wire ? 0 : (s.teeth ?? 0) * 0.055 * clamp(0.9 / Math.max(line.diameter, 0.1), 0.5, 2));
