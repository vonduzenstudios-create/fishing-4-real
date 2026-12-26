import { species } from '../content/registry';
import type { LocationDef, SpeciesDef } from '../content/types';
import { clamp, rng, type Rng } from '../core/math';
import { rollWeight } from '../sim/appeal';
import type { CatchRecord } from '../sim/types';

export type Rule = 'total' | 'biggest' | 'count';
export interface ContestDef {
  id: string; name: string; rule: Rule;
  /** Only this species counts, or null for all fish. */
  species: string | null;
  /** Minutes on the player's own clock. */
  minutes: number;
  level: number; fee: number;
  /** Credits for the first three places, and experience for the winner. */
  prizes: [number, number, number]; xp: number;
  rivals: number;
  /** Fish a minute that an average rival catches. */
  pace: number;
}

const NAMES = ['Noor', 'Ilse', 'Tomasz', 'Amara', 'Henrik', 'Lucia', 'Kofi', 'Mei', 'Sigrid', 'Rafael', 'Anouk', 'Dmitri', 'Priya', 'Callum', 'Yara', 'Bjarne', 'Naomi', 'Teodor', 'Hana', 'Otis', 'Marit', 'Emeka', 'Solveig', 'Joaquin', 'Wren', 'Idris'];
const seedOf = (text: string) => { let h = 2166136261; for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619); return h >>> 0; };
const TIERS = [
  { id: 'open', name: 'Open', level: 1, fee: 0, minutes: 5, prizes: [160, 90, 45], xp: 120, rivals: 5, pace: 0.34 },
  { id: 'cup', name: 'Cup', level: 6, fee: 80, minutes: 8, prizes: [620, 300, 140], xp: 420, rivals: 7, pace: 0.75 },
  { id: 'masters', name: 'Masters', level: 14, fee: 300, minutes: 10, prizes: [2400, 1100, 500], xp: 1500, rivals: 9, pace: 1.15 },
] as const;

/** Three contests a day at every place, from one that anybody can win to one for experts. */
export function contestsFor(loc: LocationDef, day: number): ContestDef[] {
  const r = rng(seedOf(`${loc.id}/contest/${day}`)), rules: Rule[] = ['total', 'biggest', 'count'], shift = Math.floor(r() * 3), total = loc.fish.reduce((a, f) => a + f.count, 0);
  // A contest for one species needs one that is common here, and is nothing for beginners.
  const common = loc.fish.filter((f) => f.count > total * 0.14), own = 1 + Math.floor(r() * 2);
  return TIERS.map((t, i) => {
    const rule = rules[(i + shift) % 3], only = i === own && common.length ? common[Math.floor(r() * common.length)].species : null;
    return { ...t, prizes: [...t.prizes], id: `${loc.id}/${t.id}`, name: `${loc.name} ${t.name}`, rule, species: only };
  });
}
export const ruleText = (c: ContestDef) => {
  const what = c.species ? species.get(c.species)!.name : '';
  return c.rule === 'total' ? `The heaviest catch ${what ? `of ${what} ` : ''}in total wins` : c.rule === 'biggest' ? `The biggest single ${what || 'fish'} wins` : `The most ${what || 'fish'}, by number, wins`;
};
export const scoreText = (c: ContestDef, score: number) => (c.rule === 'count' ? `${score} fish` : score < 1 ? `${Math.round(score * 1000)} g` : `${score.toFixed(2)} kg`);

export interface Entry { name: string; you: boolean; score: number; fish: number }
interface Bite { at: number; who: Entry; weight: number; species: SpeciesDef }

/**
 * A contest that is running. The rivals fish by themselves: what they will catch is drawn at the start from the fish of the place, so nothing
 * that the player does makes them better or worse.
 */
export class Contest {
  /** Best first. */
  readonly table: Entry[];
  readonly you: Entry = { name: 'You', you: true, score: 0, fish: 0 };
  /** Seconds left. */
  left: number;
  /** What happened last, for a few seconds. */
  news = '';
  private newsTime = 0; private late = 0; private bites: Bite[] = [];

  constructor(readonly def: ContestDef, loc: LocationDef, seed: number) {
    this.left = def.minutes * 60;
    const r = rng(seed), names = [...NAMES], able = loc.fish.filter((f) => !def.species || f.species === def.species), total = able.reduce((a, f) => a + f.count, 0);
    this.table = Array.from({ length: def.rivals }, () => ({ name: `${names.splice(Math.floor(r() * names.length), 1)[0]} ${String.fromCharCode(65 + Math.floor(r() * 25))}.`, you: false, score: 0, fish: 0 }));
    for (const who of this.table) {
      // Skill spreads from beginners to one or two who are hard to beat.
      const pace = def.pace * (0.45 + 1.1 * r() ** 1.3) * (def.species ? 0.7 : 1);
      for (let at = 20 + this.wait(r, pace); at < this.left; at += 14 + this.wait(r, pace)) {
        let k = r() * total; const f = able.find((x) => (k -= x.count) <= 0) ?? able[0], s = species.get(f.species)!;
        this.bites.push({ at, who, species: s, weight: rollWeight(s, r, f.size ?? 1) });
      }
    }
    this.bites.sort((a, b) => a.at - b.at);
    this.table.push(this.you);
  }
  private wait(r: Rng, pace: number) { return (-Math.log(1 - r() * 0.98) * 60) / pace; }

  /** The time is up, and nobody is still fighting a fish. */
  over = false;
  /** The time is up, but the fish that is on the line still counts. */
  get overtime() { return this.left <= 0 && !this.over; }
  /** 1 = first. Whoever got there first stays ahead when two are level. Nobody wins without a fish. */
  get place() { return this.table.indexOf(this.you) + 1; }
  get clock() { const s = Math.max(0, Math.ceil(this.left)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }

  /** `fighting`: the player has a fish on. It may be landed after the end. */
  update(dt: number, fighting = false) {
    if (this.over) return;
    this.left -= dt; this.newsTime -= dt;
    if (this.newsTime <= 0) this.news = '';
    const now = this.def.minutes * 60 - this.left;
    while (this.bites.length && this.bites[0].at <= now) { const b = this.bites.shift()!; this.score(b.who, b.weight, b.species); }
    if (this.left <= 0 && (!fighting || (this.late += dt) > 150)) this.over = true;
  }
  /** The player landed a fish. Returns whether it counts. */
  add(c: Pick<CatchRecord, 'speciesId' | 'weight'>) {
    if (this.over || (this.def.species && c.speciesId !== this.def.species)) return false;
    this.score(this.you, c.weight, species.get(c.speciesId)!);
    return true;
  }
  private score(who: Entry, weight: number, s: SpeciesDef) {
    const lead = this.table[0], had = this.place;
    who.fish++;
    who.score = this.def.rule === 'count' ? who.fish : this.def.rule === 'biggest' ? Math.max(who.score, weight) : who.score + weight;
    this.table.sort((a, b) => b.score - a.score);
    if (who === this.table[0] && lead !== who) this.tell(`${who.you ? 'You take' : `${who.name} takes`} the lead`);
    else if (who.you ? this.place < had : this.place > had) this.tell(who.you ? `You are up to place ${this.place}` : `${who.name} passes you`);
    else if (!who.you && weight > s.weight.trophy) this.tell(`${who.name}: ${s.name}, ${weight.toFixed(1)} kg`);
  }
  private tell(text: string) { this.news = text; this.newsTime = 4; }
  /** What the player has won, once it is over. */
  get prize() {
    const { place, def } = this, fair = this.you.fish > 0;
    return { place, credits: fair ? def.prizes[place - 1] ?? 0 : 0, xp: fair ? Math.round(def.xp * clamp(1.15 - 0.15 * place, 0.1, 1)) : 0 };
  }
}
