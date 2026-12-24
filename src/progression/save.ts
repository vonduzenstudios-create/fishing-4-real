import type { CatchRecord, Loadout } from '../sim/types';
import type { EventBus } from '../core/events';
import { tackle } from '../content/registry';

export interface Profile {
  version: 1;
  xp: number;
  credits: number;
  owned: string[];
  loadout: Loadout;
  /** Tackle for fishing through the ice, remembered on its own. */
  iceLoadout?: Loadout;
  /** Best catch per species. */
  records: Record<string, CatchRecord>;
  caught: number;
  lastLocation: string;
}

const KEY = 'f4r.profile';
export const LEVELS = Array.from({ length: 50 }, (_, i) => Math.round(120 * Math.pow(i, 1.65)));
export const levelOf = (xp: number) => { let l = 0; while (l < LEVELS.length && xp >= LEVELS[l]) l++; return l; };

const fresh = (): Profile => ({
  version: 1, xp: 0, credits: 250, caught: 0, records: {}, lastLocation: 'bow-river',
  owned: [...tackle.values()].filter((t) => t.price === 0).map((t) => t.id),
  loadout: { rod: 'rod-creek-210', reel: 'reel-2500', line: 'line-mono-3', terminal: 'lure-spinner-7' },
});

/** Experience, money, tackle and records, kept in the browser. */
export class Progression {
  profile: Profile;
  constructor(private bus: EventBus, private store: Pick<Storage, 'getItem' | 'setItem'> = localStorage) {
    let p: Profile | null = null;
    try { p = JSON.parse(store.getItem(KEY) ?? 'null'); } catch { /* A damaged save starts over. */ }
    this.profile = p?.version === 1 ? { ...fresh(), ...p, owned: [...new Set([...fresh().owned, ...p.owned])].filter((id) => tackle.has(id)) } : fresh();
    for (const id of Object.values(this.profile.loadout)) if (!tackle.has(id)) this.profile.loadout = fresh().loadout;
    bus.on('landed', (r) => {
      const before = this.level, best = this.profile.records[r.speciesId];
      this.profile.xp += r.xp; this.profile.caught++;
      if (!best || r.weight > best.weight) this.profile.records[r.speciesId] = r;
      this.save();
      if (this.level > before) bus.emit('message', { text: `Level ${this.level}. New tackle in the shop.` });
    });
    bus.on('kept', (r) => { this.profile.credits += r.credits; this.save(); });
    bus.on('released', () => { this.profile.xp += 10; this.save(); });
  }
  get level() { return levelOf(this.profile.xp); }
  owns(id: string) { return this.profile.owned.includes(id); }
  buy(id: string): string | null {
    const t = tackle.get(id);
    if (!t || this.owns(id)) return null;
    if (this.level < t.unlockLevel) return `Opens at level ${t.unlockLevel}`;
    if (this.profile.credits < t.price) return 'Not enough credits';
    this.profile.credits -= t.price; this.profile.owned.push(id); this.save();
    return null;
  }
  /** What the player last used at this kind of place. A location with `ice` set has its own tackle. */
  loadoutFor(location: { ice?: unknown }): Loadout {
    if (!location.ice) return this.profile.loadout;
    const l = this.profile.iceLoadout ?? { rod: 'rod-ice-70', reel: 'reel-2500', line: 'line-mono-3', terminal: 'lure-ice-spoon-7' };
    return [l.rod, l.reel, l.line, l.terminal].every((id) => tackle.has(id)) ? l : this.profile.loadout;
  }
  setLoadout(location: { ice?: unknown }, l: Loadout) {
    this.profile[location.ice ? 'iceLoadout' : 'loadout'] = { ...l };
    this.save();
  }
  save() {
    try { this.store.setItem(KEY, JSON.stringify(this.profile)); } catch { /* Private mode: play on without saving. */ }
    this.bus.emit('progress', {});
  }
}
