import type { CatchRecord, Loadout } from '../sim/types';
import type { EventBus } from '../core/events';
import { boats, legends, locations, species, tackle } from '../content/registry';
import type { BaitKind, LocationDef, TackleDef } from '../content/types';
import { clamp } from '../core/math';
import { terminalOf } from '../sim/rig';
import { buyBoat, canUseBoat, ownsBoat, rentBoat } from './boats';
import type { Contest, ContestDef } from './contest';
import { GOALS } from './goals';
import { jobsFor, type Job } from './jobs';
import { CLUES, legendOf } from './legend';
import { ICE_STARTER, STARTER, isDurable, packOf, restore, RIGS, type Profile } from './profile';

const KEY = 'f4r.profile';
export const LEVELS = Array.from({ length: 50 }, (_, i) => Math.round(120 * Math.pow(i, 1.65)));
export const levelOf = (xp: number) => { let l = 0; while (l < LEVELS.length && xp >= LEVELS[l]) l++; return l; };

const hasIce = (location: object) => !!(location as { ice?: unknown }).ice;

/** Experience, money, tackle, jobs and records, kept in the browser. It only listens to what happens on the water. */
export class Progression {
  profile: Profile;
  constructor(private bus: EventBus, private store: Pick<Storage, 'getItem' | 'setItem'> = localStorage) {
    let saved: unknown = null;
    try { saved = JSON.parse(store.getItem(KEY) ?? 'null'); } catch { /* A damaged save starts over. */ }
    this.profile = restore(saved);
    this.tidy();
    bus.on('strike', () => this.useBait());
    bus.on('alarm', ({ rig, state }) => { const l = this.profile.rigs[rig]; if (state === 'bite' && l) this.useBait(l); });
    bus.on('fed', ({ id }) => { this.take(id); this.save(); });
    bus.on('landed', (r) => {
      const p = this.profile, before = this.level, best = p.records[r.speciesId], kind = this.kind();
      const j = (p.journal[r.speciesId] ??= { caught: 0, released: 0, on: {}, places: [] });
      j.caught++; j.on[kind] = (j.on[kind] ?? 0) + 1; if (!j.places.includes(r.locationId)) j.places.push(r.locationId);
      p.caught++;
      const n = (p.here[r.locationId] = (p.here[r.locationId] ?? 0) + 1), told = CLUES.includes(n) && legendOf(r.locationId, p);
      if (told && !told.caught) bus.emit('message', { text: `${n === CLUES[0] ? `They tell a story here about ${told.name}` : `You hear more about ${told.name}`}: ${told.clues.at(-1)}` });
      if (r.legend) this.legendary(r);
      if (r.tier === 'trophy') p.stats.trophies++;
      if (r.tier === 'unique') p.stats.uniques++;
      const line = tackle.get(this.loadout.line);
      if (line?.type === 'line' && r.weight * 9.81 > line.strength) p.stats.lightLine++;
      p.xp += r.xp;
      if (!best) { p.xp += 40; const name = species.get(r.speciesId)?.name ?? ''; bus.emit('message', { text: `New species: ${name}. +40 XP`, news: { kind: 'species', title: name, xp: 40, species: r.speciesId } }); }
      else if (r.weight > best.weight) bus.emit('message', { text: 'Your personal best', news: { kind: 'best', title: species.get(r.speciesId)?.name ?? '', species: r.speciesId } });
      if (!best || r.weight > best.weight) p.records[r.speciesId] = { ...r };
      this.wearDown(r.speciesId, r.weight);
      this.advance('landed', r, kind);
      this.levelUp(before); this.save();
    });
    bus.on('kept', (r) => {
      const before = this.level, why = this.whyNotKeep(r);
      if (why) { bus.emit('message', { text: `${why}. You let it go.` }); this.release(r); }
      else {
        this.profile.catch.push({ speciesId: r.speciesId, weight: r.weight, credits: r.credits }); this.profile.stats.kept++;
        this.advance('kept', r, this.kind());
      }
      this.levelUp(before); this.save();
    });
    bus.on('released', (r) => { const before = this.level; this.release(r); this.levelUp(before); this.save(); });
    bus.on('lost', ({ reason, lineOut, speciesId, weight }) => {
      this.profile.stats.lost++;
      if (speciesId && weight) this.wearDown(speciesId, weight);
      if (reason === 'line' || reason === 'teeth') this.loseRig(reason === 'line' ? lineOut ?? 0 : 0);
      if (reason === 'rod') this.breakRod();
      this.tidy(); this.save();
    });
  }

  get level() { return levelOf(this.profile.xp); }
  get location(): LocationDef | undefined { return locations.get(this.profile.lastLocation); }
  /** The player has caught something at the current location before. */
  get caughtHere() { return Object.values(this.profile.journal).some((j) => j.places.includes(this.profile.lastLocation)); }
  /** The tackle in the hand at the current location. */
  get loadout() { return this.loadoutFor(this.location ?? {}); }
  /** The current location is fished through the ice. */
  get onIce() { return hasIce(this.location ?? {}); }
  get net() { const t = tackle.get(this.profile.net); if (t?.type !== 'net') throw new Error('No net'); return t; }
  get catchWeight() { return this.profile.catch.reduce((s, f) => s + f.weight, 0); }
  get catchValue() { return this.profile.catch.reduce((s, f) => s + f.credits, 0); }

  // --- What the player has -------------------------------------------------------------------------------------------

  owns(id: string) {
    const t = tackle.get(id);
    return !!t && (t.price === 0 || (isDurable(t) ? this.profile.owned.includes(id) : (this.profile.stock[id] ?? 0) > 0));
  }
  /** Pieces or metres left. Infinity for what never runs out. */
  left(id: string) { const t = tackle.get(id); return !t ? 0 : t.price === 0 ? Infinity : isDurable(t) ? (this.owns(id) ? 1 : 0) : this.profile.stock[id] ?? 0; }
  /** Rods and reels are bought once. A spool of line can be replaced when some is gone. */
  canBuy(t: TackleDef) { return t.price > 0 && !(isDurable(t) && this.owns(t.id)) && !(t.type === 'line' && this.left(t.id) >= packOf(t)); }
  /** Returns why it did not work, or null. */
  buy(id: string): string | null {
    const t = tackle.get(id);
    if (!t || !this.canBuy(t)) return null;
    if (this.level < t.unlockLevel) return `Opens at level ${t.unlockLevel}`;
    if (this.profile.credits < t.price) return 'Not enough credits';
    this.profile.credits -= t.price;
    if (isDurable(t)) this.profile.owned.push(id);
    else this.profile.stock[id] = t.type === 'line' ? packOf(t) : (this.profile.stock[id] ?? 0) + packOf(t);
    this.tidy(); this.save();
    return null;
  }
  repairCost(id: string) {
    const t = tackle.get(id), wear = this.profile.wear[id] ?? 0;
    if (!t || t.price === 0) return 0;
    return Math.ceil(t.price * (this.profile.broken.includes(id) ? 0.4 : 0.3 * wear));
  }
  repair(id: string): string | null {
    const cost = this.repairCost(id);
    if (this.profile.credits < cost) return 'Not enough credits';
    this.profile.credits -= cost; delete this.profile.wear[id]; this.profile.broken = this.profile.broken.filter((x) => x !== id);
    this.tidy(); this.save();
    return null;
  }
  /** The groundbait to throw next: the chosen one, or any that is left. */
  get feed() {
    const all = [...tackle.values()].filter((t) => t.type === 'groundbait' && this.left(t.id) > 0), t = all.find((x) => x.id === this.profile.feed) ?? all.at(-1);
    return t?.type === 'groundbait' ? t : null;
  }
  useFeed(id: string) { if (tackle.get(id)?.type === 'groundbait' && this.owns(id)) { this.profile.feed = id; this.save(); } }
  useNet(id: string) { if (tackle.get(id)?.type === 'net' && this.owns(id)) { this.profile.net = id; this.save(); } }

  // --- Boats --------------------------------------------------------------------------------------------------------

  ownsBoat(id: string) { return ownsBoat(this.profile, id); }
  /** Owned, or rented for today. */
  canUseBoat(id: string) { return canUseBoat(this.profile, id); }
  /** Rent a boat until the end of the day. Returns why it did not work, or null. */
  rentBoat(id: string) { return this.settle(rentBoat(this.profile, id, this.level)); }
  /** Returns why it did not work, or null. */
  buyBoat(id: string) { return this.settle(buyBoat(this.profile, id, this.level)); }
  private settle(problem: string | null) { if (!problem) this.save(); return problem; }

  // --- Tackle in the hand -------------------------------------------------------------------------------------------

  /** What the player last used at this kind of place. A location with `ice` set has its own tackle. */
  loadoutFor(location: object): Loadout {
    if (!hasIce(location)) return this.profile.loadout;
    const l = this.profile.iceLoadout ?? ICE_STARTER;
    return [l.rod, l.reel, l.line, l.terminal].every((id) => tackle.has(id)) ? l : this.profile.loadout;
  }
  setLoadout(location: object, l: Loadout) {
    this.profile[hasIce(location) ? 'iceLoadout' : 'loadout'] = this.fit(l, hasIce(location));
    this.save();
  }
  /** The loadout with one part changed. Give it to `Game.equip`. */
  with(change: Partial<Loadout>): Loadout { return this.fit({ ...this.loadout, ...change }, this.onIce); }
  /** Take another of the rods that stand ready. The one in the hand is put back as it is. */
  pickRig(n: number): Loadout {
    const p = this.profile;
    p.rigs[p.rig] = { ...p.loadout };
    p.rig = clamp(n, 0, RIGS - 1);
    return this.fit(p.rigs[p.rig] ?? p.loadout, false);
  }

  /** Replace what is broken or used up with what everyone has, and note the wear and the line that is left. */
  private fit(l: Loadout, ice: boolean): Loadout {
    const p = this.profile, start: Loadout = ice ? ICE_STARTER : STARTER, has = (id: string | undefined, ...types: TackleDef['type'][]) => !!id && types.includes(tackle.get(id)?.type as never) && this.owns(id) && !p.broken.includes(id);
    const out: Loadout = {
      rod: has(l.rod, 'rod') ? l.rod : start.rod, reel: has(l.reel, 'reel') ? l.reel : start.reel, line: has(l.line, 'line') ? l.line : start.line,
      terminal: has(l.terminal, 'lure', 'floatRig') ? l.terminal : tackle.get(l.terminal)?.type === 'floatRig' && !ice ? 'float-worm' : start.terminal,
    };
    if (has(l.leader, 'leader')) out.leader = l.leader;
    if (has(l.hook, 'hook')) out.hook = l.hook;
    // Floats and sinkers come with a worm, unless their own bait is something else.
    const own = tackle.get(out.terminal);
    if (l.bait || (own?.type === 'floatRig' && own.kind === 'worm')) out.bait = has(l.bait, 'bait') ? l.bait : 'bait-worm';
    if (l.depth) out.depth = l.depth;
    const { wear } = p, metres = this.left(out.line);
    if (wear[out.rod]) out.rodWear = wear[out.rod];
    if (wear[out.reel]) out.reelWear = wear[out.reel];
    if (Number.isFinite(metres)) out.metres = Math.round(metres);
    return out;
  }
  private tidy() {
    const p = this.profile, l = this.loadout, now = this.onIce ? 'iceLoadout' : 'loadout';
    p.loadout = this.fit(p.loadout, false);
    if (p.iceLoadout && tackle.has('rod-ice-70')) p.iceLoadout = this.fit(p.iceLoadout, true);
    const after = p[now] ?? l;
    if (after.terminal !== l.terminal || after.bait !== l.bait) this.bus.emit('message', { text: `That was your last one. Now on the line: ${terminalOf(after).name.toLowerCase()}` });
  }

  private kind(): BaitKind { return terminalOf(this.loadout).kind; }
  private take(id: string | undefined) { if (id && tackle.get(id)?.price) this.profile.stock[id] = Math.max(0, (this.profile.stock[id] ?? 0) - 1); }
  /** A bait is gone after every bite, whether the fish is hooked or not. */
  private useBait(l = this.loadout) {
    if (tackle.get(l.terminal)?.type !== 'floatRig' || !l.bait) return;
    this.take(l.bait); this.tidy(); this.save();
  }
  private loseRig(lineOut: number) {
    const l = this.loadout, t = tackle.get(l.terminal), line = tackle.get(l.line), leader = l.leader ? tackle.get(l.leader) : null;
    this.take(l.terminal); this.take(l.leader);
    if (t?.type === 'floatRig') this.take(l.hook);
    // A leader that is weaker than the line breaks first, and saves it.
    if (line?.type === 'line' && line.price && !(leader?.type === 'leader' && leader.strength < line.strength)) this.profile.stock[l.line] = Math.max(0, (this.profile.stock[l.line] ?? 0) - lineOut * 0.6);
    if ((this.profile.stock[l.line] ?? Infinity) < 40 && line?.price) { this.profile.stock[l.line] = 0; this.bus.emit('message', { text: 'Too little line left on the spool. You change to the basic one.' }); }
  }
  private breakRod() {
    const { rod } = this.loadout;
    this.take(this.loadout.terminal);
    if (tackle.get(rod)?.price) this.profile.broken.push(rod);
  }
  /** Rods and reels suffer from strong fish, and hardly from small ones. The basic ones last forever. */
  private wearDown(speciesId: string, weight: number) {
    const s = species.get(speciesId), { rod, reel } = this.loadout, r = tackle.get(rod), e = tackle.get(reel);
    if (!s) return;
    const pull = s.fight.power * Math.pow(weight, 2 / 3), add = (id: string, limit: number) => { this.profile.wear[id] = clamp((this.profile.wear[id] ?? 0) + 0.003 + 0.03 * clamp(pull / limit) ** 2); };
    if (r?.type === 'rod' && r.price) add(rod, r.maxLoad);
    if (e?.type === 'reel' && e.price) add(reel, e.maxDrag);
    this.tidy();
  }

  /** Why a fish cannot go into the net, or an empty text. */
  whyNotKeep(r: { credits: number; weight: number; legend?: string }) {
    const { net } = this;
    return r.legend ? 'A legend goes back into the water' : !r.credits ? 'This species is protected' : r.weight > net.maxFish ? `Your net takes fish up to ${net.maxFish} kg` : this.catchWeight + r.weight > net.capacity ? 'Your net is full. End the day to sell the catch' : '';
  }

  // --- Contests and legendary fish ----------------------------------------------------------------------------------

  /** Why the player cannot enter a contest, or null. */
  whyNotEnter(c: ContestDef): string | null {
    const p = this.profile;
    return c.id in p.contests ? 'You were in it today' : this.level < c.level ? `Opens at level ${c.level}` : p.credits < c.fee ? 'Not enough credits' : null;
  }
  enter(c: ContestDef): string | null {
    const why = this.whyNotEnter(c);
    if (why) return why;
    // Someone who leaves early has had the chance for today.
    this.profile.credits -= c.fee; this.profile.contests[c.id] = 0; this.save();
    return null;
  }
  /** The contest is over: a prize and a medal. */
  award(c: Contest) {
    const { place, credits, xp } = c.prize, p = this.profile, before = this.level;
    p.contests[c.def.id] = place; p.credits += credits; p.xp += xp;
    if (c.you.fish && place <= 3) p.medals[place - 1]++;
    this.checkGoals(); this.levelUp(before); this.save();
  }
  private legendary(r: CatchRecord) {
    const p = this.profile, def = legends.get(r.locationId), had = p.legends[r.locationId];
    if (!def) return;
    p.legends[r.locationId] = { weight: r.weight, times: (had?.times ?? 0) + 1, day: p.day };
    const credits = had ? Math.round(def.credits * 0.15) : def.credits;
    p.credits += credits;
    this.bus.emit('message', { text: had ? `${def.name} again! +${credits} credits` : `You caught ${def.name}! They will talk about you here. +${credits} credits`, news: { kind: 'legend', title: def.name, credits, species: r.speciesId } });
  }

  // --- Rewards ------------------------------------------------------------------------------------------------------

  private release(r: Parameters<Progression['advance']>[1]) {
    const p = this.profile, j = p.journal[r.speciesId];
    p.xp += 10 + Math.round(r.xp * 0.25); p.stats.released++; if (j) j.released++;
    this.advance('released', r, this.kind());
  }
  /** Today's jobs at the current location, with how far they are. */
  jobs(): (Job & { done: number })[] {
    const loc = this.location;
    return loc ? jobsFor(loc, this.profile.day, this.jobLevel).map((j) => ({ ...j, done: Math.min(this.profile.jobs[j.id] ?? 0, j.target) })) : [];
  }
  /** Jobs keep the level that they were made for, so that they do not change under way. */
  private get jobLevel() { return (this.profile.jobs['level'] ??= this.level); }
  private advance(event: 'landed' | 'kept' | 'released', r: Parameters<Job['count']>[1], kind: BaitKind) {
    const p = this.profile;
    for (const j of this.jobs()) {
      const n = j.count(event, r, kind);
      if (!n || j.done >= j.target) continue;
      p.jobs[j.id] = j.done + n;
      if (p.jobs[j.id] < j.target - 1e-6) continue;
      p.jobs[j.id] = j.target; p.credits += j.credits; p.xp += j.xp; p.stats.jobs++;
      this.bus.emit('message', { text: `Job done. +${j.credits} credits, +${j.xp} XP`, news: { kind: 'job', title: j.text, credits: j.credits, xp: j.xp } });
    }
    this.checkGoals();
  }
  private checkGoals() {
    const p = this.profile;
    for (const g of GOALS) if (!p.goals.includes(g.id) && g.value(p) >= g.target) {
      p.goals.push(g.id); p.credits += g.credits; p.xp += g.xp;
      this.bus.emit('message', { text: `Goal reached: ${g.name}. +${g.credits} credits`, news: { kind: 'goal', title: g.name, credits: g.credits, xp: g.xp } });
    }
  }
  private levelUp(before: number) {
    const now = this.level;
    if (now <= before) return;
    const opens = [...boats.values(), ...tackle.values()].filter((t) => t.price && t.unlockLevel > before && t.unlockLevel <= now), found = opens.map((t) => t.name);
    this.bus.emit('levelUp', { level: now, opens: opens.map((t) => t.id) });
    this.bus.emit('message', { news: { kind: 'level', title: `Level ${now}` }, text: `Level ${now}.${found.length ? ` New in the shop: ${found.slice(0, 2).join(', ')}${found.length > 2 ? ' and more' : ''}` : ''}` });
  }
  /** Sell the catch and start a new day with new jobs. */
  endDay() {
    const p = this.profile, before = this.level, fish = p.catch.length, credits = this.catchValue;
    p.credits += credits; p.stats.earned += credits; p.catch = []; p.day++; p.jobs = {}; p.contests = {}; p.boats.rented = [];
    this.checkGoals(); this.levelUp(before); this.save();
    return { fish, credits };
  }

  save() {
    try { this.store.setItem(KEY, JSON.stringify(this.profile)); } catch { /* Private mode: play on without saving. */ }
    this.bus.emit('progress', {});
  }
}
