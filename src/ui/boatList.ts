import type { Game } from '../game';
import { boats, watersFor } from '../content/registry';
import type { BoatDef } from '../content/types';
import type { Stat } from './stats';
import type { Action } from './tackleList';

// The same for boats as tackleList.ts does for tackle.

export const allBoats = () => [...boats.values()].sort((a, b) => a.price - b.price);
const DRIVE = { paddle: 'Paddle, needs both hands', pedal: 'Pedals, leave your hands free', tiller: 'Outboard with a tiller', wheel: 'Wheel at a console' };
export const boatFacts = (b: BoatDef) => `${DRIVE[b.drive]}.${b.sonar ? ' Has an echo sounder.' : ''}`;
export function boatState(game: Game, b: BoatDef) { const p = game.progress; return p.ownsBoat(b.id) ? 'Yours' : p.canUseBoat(b.id) ? 'Rented today' : ''; }
export function boatStats(b: BoatDef): Stat[] {
  const all = allBoats(), most = (f: (x: BoatDef) => number) => f(b) / Math.max(...all.map(f));
  return [{ label: 'Speed', text: `${Math.round(b.topSpeed * 3.6)} km/h`, part: most((x) => x.topSpeed) }, { label: 'Length', text: `${b.length} m`, part: most((x) => x.length) }, { label: 'Anchor holds to', text: `${b.anchor} m`, part: most((x) => x.anchor) },
    { label: 'Heard by fish', text: b.noise < 0.15 ? 'hardly' : b.noise < 0.5 ? 'a little' : 'from afar', part: Math.max(0.05, b.noise) }];
}
export function boatActions(game: Game, b: BoatDef): Action[] {
  const p = game.progress, { credits } = p.profile, list: Action[] = [];
  const short = (n: number) => (p.level < b.unlockLevel ? `Opens at level ${b.unlockLevel}` : credits < n ? `You need ${(n - credits).toLocaleString('en')} more credits` : undefined);
  if (p.ownsBoat(b.id)) return list;
  list.push({ kind: 'buy', label: `Buy for ${b.price.toLocaleString('en')}`, enabled: !short(b.price), why: short(b.price), run: () => p.buyBoat(b.id) });
  if (p.canUseBoat(b.id)) list.push({ kind: 'use', label: 'Rented until the end of the day', enabled: false, run: () => null });
  else if (watersFor(b.id).includes(game.location)) list.push({ kind: 'buy', label: `Rent today for ${b.rent}`, enabled: !short(b.rent), why: short(b.rent) === short(b.price) ? undefined : short(b.rent), run: () => p.rentBoat(b.id) });
  return list;
}
