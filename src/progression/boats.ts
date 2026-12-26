import { boats } from '../content/registry';
import type { Profile } from './profile';

/** Owning and renting boats. An owned boat waits at every dock that suits it. A rented one goes back when the day ends. */

export const ownsBoat = (p: Profile, id: string) => p.boats.owned.includes(id);
export const canUseBoat = (p: Profile, id: string) => ownsBoat(p, id) || p.boats.rented.some((r) => r.id === id && r.day === p.day);

/** Returns why it did not work, or null. */
function pay(p: Profile, id: string, level: number, of: 'price' | 'rent'): string | null {
  const b = boats.get(id);
  if (!b) return 'There is no such boat';
  if (level < b.unlockLevel) return `Opens at level ${b.unlockLevel}`;
  if (p.credits < b[of]) return 'Not enough credits';
  p.credits -= b[of];
  return null;
}
export function rentBoat(p: Profile, id: string, level: number): string | null {
  if (canUseBoat(p, id)) return null;
  const no = pay(p, id, level, 'rent');
  if (!no) p.boats.rented.push({ id, day: p.day });
  return no;
}
export function buyBoat(p: Profile, id: string, level: number): string | null {
  if (ownsBoat(p, id)) return null;
  const no = pay(p, id, level, 'price');
  if (!no) { p.boats.owned.push(id); p.boats.rented = p.boats.rented.filter((r) => r.id !== id); }
  return no;
}
