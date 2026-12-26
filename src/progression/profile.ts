import type { CatchRecord, Loadout } from '../sim/types';
import { boats, tackle } from '../content/registry';
import type { BaitKind, TackleDef } from '../content/types';

export interface JournalEntry { caught: number; released: number; /** Catches per kind of bait or lure. */ on: Partial<Record<BaitKind, number>>; places: string[] }
export interface NetFish { speciesId: string; weight: number; credits: number }

export interface Profile {
  version: 2;
  xp: number;
  credits: number;
  /** Rods, reels and nets. Everything else is in `stock`. */
  owned: string[];
  /** Pieces of tackle that get used up or lost. For a line: metres left on the spool. */
  stock: Record<string, number>;
  /** 0 new .. 1 worn out, for rods and reels. */
  wear: Record<string, number>;
  /** Rods that snapped and wait for a repair. */
  broken: string[];
  loadout: Loadout;
  /** Tackle for fishing through the ice, remembered on its own. */
  iceLoadout?: Loadout;
  /** Rods that stand ready on the bank. `rig` is the one in the hand. */
  rigs: (Loadout | null)[];
  rig: number;
  net: string;
  /** The groundbait that is thrown. */
  feed?: string;
  /** Fish in the net, not sold yet. */
  catch: NetFish[];
  day: number;
  /** Best catch per species. */
  records: Record<string, CatchRecord>;
  journal: Record<string, JournalEntry>;
  /** Progress of today's jobs. */
  jobs: Record<string, number>;
  goals: string[];
  stats: { released: number; kept: number; trophies: number; uniques: number; lost: number; earned: number; jobs: number; lightLine: number };
  caught: number;
  /** Boats that the player owns, and those rented for a day. */
  boats: { owned: string[]; rented: { id: string; day: number }[] };
  /** Fish landed at each place. */
  here: Record<string, number>;
  /** Legendary fish that were caught, by place: how often, and on which day the last time. */
  legends: Record<string, { weight: number; times: number; day: number }>;
  /** Today's contests: the place that the player took, 0 = did not finish. */
  contests: Record<string, number>;
  /** Contests that ended first, second and third. */
  medals: [number, number, number];
  visited: string[];
  lastLocation: string;
}

export const RIGS = 4;
/** Rods, reels and nets are bought once. Everything else runs out. */
export const isDurable = (t: TackleDef) => t.type === 'rod' || t.type === 'reel' || t.type === 'net';
/** Whether tackle is of use at a place: short rods and small sinking lures on the ice, everything else in open water. */
export const suits = (t: TackleDef, ice: boolean) => (t.type === 'rod' ? !!t.ice === ice : t.type === 'lure' ? (ice ? !!t.ice || (t.sink > 0 && t.mass <= 0.03 && t.look !== 'spinner') : !t.ice) : t.type === 'floatRig' ? !ice || t.mass <= 0.02 : true);
/** What one purchase adds: pieces in a pack, or metres on a spool. */
export const packOf = (t: TackleDef) => (t.type === 'line' ? t.metres ?? 200 : 'count' in t ? t.count : 1);

export const STARTER: Loadout = { rod: 'rod-creek-210', reel: 'reel-2500', line: 'line-mono-3', terminal: 'lure-spinner-7' };

export const ICE_STARTER: Loadout = { rod: 'rod-ice-70', reel: 'reel-2500', line: 'line-mono-3', terminal: 'lure-ice-spoon-7' };

/** A second rod stands ready from the start: a float for who holds a spinner, and the other way round. */
const spare = (rigs: (Loadout | null)[] | null, rig = 0, inHand = STARTER.terminal): (Loadout | null)[] => {
  const out = rigs ?? Array<Loadout | null>(RIGS).fill(null);
  if (out.some((r, i) => r && i !== rig)) return out;
  out[(rig + 1) % RIGS] = { ...STARTER, terminal: tackle.get(inHand)?.type === 'floatRig' ? STARTER.terminal : 'float-worm' };
  return out;
};

/** Everyone gets a pack of groundbait to try. */
const GIFT = { 'feed-crumb': 5 };

export const fresh = (): Profile => ({
  version: 2, xp: 0, credits: 250, owned: [], stock: { ...GIFT }, wear: {}, broken: [], loadout: { ...STARTER }, rigs: spare(null), rig: 0, net: 'net-basket', catch: [], day: 1,
  records: {}, journal: {}, jobs: {}, goals: [], stats: { released: 0, kept: 0, trophies: 0, uniques: 0, lost: 0, earned: 0, jobs: 0, lightLine: 0 }, caught: 0, boats: { owned: [], rented: [] }, here: {}, legends: {}, contests: {}, medals: [0, 0, 0], visited: [], lastLocation: 'bow-river',
});

interface ProfileV1 { version: 1; xp: number; credits: number; owned: string[]; loadout: Loadout; iceLoadout?: Loadout; records: Record<string, CatchRecord>; caught: number; lastLocation: string }

/** Bring any saved game up to date. Things that no longer exist are dropped, and money and records are kept. */
export function restore(saved: unknown): Profile {
  const base = fresh(), s = saved as Profile | ProfileV1 | null;
  if (!s || typeof s !== 'object' || (s.version !== 1 && s.version !== 2)) return base;
  let p: Profile;
  if (s.version === 1) {
    p = { ...base, ...s, version: 2, owned: [], stock: {} };
    for (const id of s.owned ?? []) {
      if (id === 'float-eggs') { p.stock['bait-eggs'] = 20; continue; }
      const t = tackle.get(id);
      if (!t || t.price === 0) continue;
      if (isDurable(t)) p.owned.push(id); else p.stock[id] = t.type === 'line' ? packOf(t) : 3;
    }
    if (p.loadout.terminal === 'float-eggs') p.loadout = { ...p.loadout, terminal: 'float-worm', bait: 'bait-eggs' };
    for (const r of Object.values(p.records)) p.journal[r.speciesId] = { caught: 1, released: 0, on: {}, places: [r.locationId] };
  } else p = { ...base, ...s, stats: { ...base.stats, ...s.stats } };
  // Older games did not count the fish of each place. The journal says roughly how many there were.
  if (!Object.keys(p.here).length) for (const j of Object.values(p.journal)) for (const at of j.places) p.here[at] = (p.here[at] ?? 0) + Math.max(1, Math.round(j.caught / j.places.length));
  if (p.stock['feed-crumb'] === undefined) p.stock = { ...p.stock, ...GIFT };
  p.rigs = spare(p.rigs, p.rig, p.loadout.terminal);
  p.owned = p.owned.filter((id) => tackle.has(id));
  p.boats = { owned: (p.boats?.owned ?? []).filter((id) => boats.has(id)), rented: (p.boats?.rented ?? []).filter((r) => boats.has(r.id) && r.day === p.day) };
  p.broken = p.broken.filter((id) => tackle.has(id));
  if (tackle.get(p.net)?.type !== 'net') p.net = base.net;
  return p;
}
