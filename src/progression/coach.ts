import type { BaitKind } from '../content/types';
import { tackle } from '../content/registry';
import { Vector3 } from 'three';
import { clamp } from '../core/math';
import { activityAt, factors, feedingColumn } from '../sim/appeal';
import type { Fish } from '../sim/fish';
import { LureWatch, type RetrieveMix } from '../sim/retrieve';
import type { Session } from '../sim/session';
import { KIND_NAME } from './jobs';
import { suits } from './profile';

/** How each thing is done, on the desktop or in a headset. */
export interface Ways { wind: string; faster: string; slower: string; deeper: string; shallower: string; tackle: string; strike: string; land: string; loosen: string; lower: string; /** Move the rod to a side. */ lean: string }
export const DESK: Ways = {
  wind: 'hold the left button', faster: 'scroll up', slower: 'scroll down', deeper: 'press ]', shallower: 'press [', tackle: 'press Tab', strike: 'Right button now!', land: 'Press Space to land it',
  loosen: 'press F', lower: 'let go of the right button', lean: 'hold the right button and pull',
};
export const headset = (land: string, less: string): Ways => ({
  wind: 'wind the reel', faster: 'wind faster', slower: 'wind slower', deeper: 'set the float deeper in the menu', shallower: 'set the float shallower in the menu', tackle: 'open the menu', strike: 'Lift the rod now!', land: `Press ${land} to land it`,
  loosen: `press ${less}`, lower: 'lower the rod', lean: 'move the rod',
});

/** How far the nearest fish is with making up its mind. */
export type Stage = 'away' | 'near' | 'look' | 'follow' | 'nibble' | 'bite';
const SAY: Record<Stage, string> = { away: 'No fish close', near: 'Fish close by, not tempted yet', look: 'A fish is looking at it', follow: 'A fish is coming for it', nibble: 'Nibbles! Wait for the pull', bite: 'It has it! Strike!' };

export interface Row { id: 'spot' | 'bait' | 'depth' | 'move' | 'hour' | 'size' | 'line'; label: string; text: string; /** 0 = spoils it, 1 = just right. */ score: number }
export interface FightCall { text: string; tone: 'good' | 'warn' | 'bad' }

/** Fish further from the hook than this do not count as close, metres. */
const CLOSE = 9;
const HOURS = Array.from({ length: 48 }, (_, i) => i / 2);
const partOf = (h: number) => (h >= 4.5 && h < 8.5 ? 'dawn' : h >= 8.5 && h < 17.5 ? 'midday' : h >= 17.5 && h < 21.5 ? 'dusk' : 'night');
const upper = (s: string) => s[0].toUpperCase() + s.slice(1);

/**
 * Tells the player what works and what does not. It asks the same rules as the fish do (`factors()`), so its advice is never
 * out of step with them. It looks at the fish near the hook, or at all fish of the place while none is near.
 */
export class Coach {
  stage: Stage = 'away';
  /** How close it is to a bite, 0..1. */
  heat = 0;
  rows: Row[] = [];
  /** The one thing to change now, or an empty text when nothing is wrong. */
  fix = '';
  private watch = new LureWatch(); private flow = new Vector3(); private tick = 0; private out = 0;
  /** Seconds since the player last wound the reel. */
  private idle = 0;
  /** Seconds that a lure has been lying where it is. */
  private lies = 0;
  get say() { return SAY[this.stage]; }

  /** `ways` words the advice for a flat screen or a headset. */
  update(dt: number, s: Session, ways: Ways) {
    const t = s.tether, wet = s.phase === 'fishing' && (t.inWater || t.pos.y < 0.06) && s.world.ground(t.pos.x, t.pos.z) < -0.1;
    if (!wet) { this.stage = 'away'; this.heat = 0; this.out = this.idle = this.lies = 0; this.rows = []; this.fix = ''; this.tick = 0; this.watch.reset(); return; }
    this.out += dt; this.idle = t.reeling > 0.05 ? 0 : this.idle + dt; this.lies = t.onGround && t.vel.length() < 0.05 ? this.lies + dt : 0;
    this.watch.look(dt, s.hook, s.world.flow(s.hook.x, s.hook.z, this.flow), s.world.ground(s.hook.x, s.hook.z));
    this.follow(dt, s);
    if ((this.tick -= dt) > 0 || s.biter) return; // a fish that pulls says nothing about the bait
    this.tick = 0.4;
    this.judge(s, ways, this.watch.mix());
  }

  private follow(dt: number, s: Session) {
    let stage: Stage = 'away', heat = 0;
    const rank = (a: Stage, h: number) => { if (h > heat || stage === 'away') { stage = a; heat = Math.max(heat, h); } };
    for (const f of s.fish) {
      if (f.pos.distanceToSquared(s.hook) > CLOSE * CLOSE || !((f.species.diet[s.terminal.kind] ?? 0) > 0.1)) continue;
      if (f === s.biter) rank('bite', 1);
      else if (f.state === 'peck') rank('nibble', 0.85);
      else if (f.state === 'strike') rank('follow', 0.8);
      else if (f.state === 'follow') rank('follow', 0.35 + 0.4 * clamp(f.interest / (0.42 + f.caution * 0.3)));
      else if (f.state === 'hold' && f.interest > 0.04) rank('look', 0.12 + clamp(f.interest / 0.18) * 0.18);
      else rank('near', 0.08);
    }
    this.stage = stage;
    this.heat += (heat - this.heat) * clamp(dt * (heat > this.heat ? 7 : 2.5));
  }

  private judge(s: Session, ways: Ways, style: RetrieveMix) {
    const c = s.conditions, p = { ...s.presentation(), style }, { terminal } = s, float = terminal.type === 'floatRig', bottom = float && terminal.rig === 'bottom', ice = !!s.ice;
    const near = s.fish.filter((f) => f.pos.distanceTo(s.hook) < CLOSE), eats = (f: Fish) => (f.species.diet[p.kind] ?? 0) > 0.1;
    const group = near.some(eats) ? near : s.fish, takers = group.filter(eats), n = near.filter(eats).length, rows: Row[] = [];
    const mean = (list: Fish[], fn: (f: Fish) => number) => list.reduce((a, f) => a + fn(f), 0) / Math.max(list.length, 1);
    if (!s.fish.length) { this.rows = []; this.fix = ''; return; }

    rows.push({ id: 'spot', label: 'Spot', score: n > 2 ? 1 : n ? 0.7 : 0.15, text: n > 2 ? 'Several fish close by' : n ? 'A fish close by' : ice ? 'Nothing under this hole' : 'No fish here. Cast near rings on the water' });

    const kinds = new Set([...tackle.values()].flatMap((t) => ((t.type === 'lure' || t.type === 'bait') && suits(t, ice) ? [t.kind] : [])));
    const like = (k: BaitKind) => mean(group, (f) => f.species.diet[k] ?? 0);
    const best = [...kinds].reduce((a, b) => (like(b) > like(a) ? b : a)), taste = like(p.kind) / Math.max(like(best), 0.01);
    rows.push({ id: 'bait', label: float ? 'Bait' : 'Lure', score: clamp(taste * 1.2), text: taste > 0.75 ? `They like ${KIND_NAME[p.kind]}` : taste > 0.4 ? `Fine. ${upper(KIND_NAME[best])} work better` : `Wrong food. Try ${KIND_NAME[best]}` });

    if (takers.length) {
      const f = (fn: (x: ReturnType<typeof factors>) => number) => mean(takers, (x) => fn(factors(x.species, x.length, p, c, x.caution)));
      const bed = Math.max(-s.world.ground(s.hook.x, s.hook.z), 0.05), want = mean(takers, (x) => feedingColumn(x.species, c.light)) * bed, now = -s.hook.y, off = want - now, column = f((x) => x.column);
      // A bait can hang only so deep before it drags, and only so high before the float meets it.
      const goal = Math.min(want, bed - 0.1), far = Math.abs(goal - now) > Math.max(0.25, bed * 0.2);
      const depth = bottom || !far ? (column > 0.6 || !far ? 'They feed at this depth' : 'They feed higher up')
        : float ? `They feed ${Math.max(goal, 0.2).toFixed(1)} m down. ${upper(off > 0 ? ways.deeper : ways.shallower)}` : off > 0 ? 'They feed deeper. Let it sink first' : 'They feed higher up. Start winding sooner';
      rows.push({ id: 'depth', label: 'Depth', score: far ? clamp(column, 0, 0.55) : bottom ? clamp(column * 1.1) : 1, text: depth });

      const motion = f((x) => x.motion), pace = mean(takers, (x) => x.species.retrieve.speed), room = mean(takers, (x) => x.species.retrieve.tolerance);
      if (float) rows.push({ id: 'move', label: 'Drift', score: clamp(motion * 1.25), text: motion > 0.6 ? 'It drifts naturally' : 'It is being dragged. Leave it alone' });
      else {
        const slow = p.speed < pace - room * 0.55, fast = p.speed > pace + room * 0.55, hop = style.liftDrop + style.crawl > 0.5, still = this.idle > 1.2 && (!hop || this.lies > 1.5), sinks = still && !s.tether.onGround && s.tether.vel.y < -0.1;
        const good = !still && (motion > 0.5 || (!slow && !fast));
        rows.push({ id: 'move', label: 'Speed', score: good ? 1 : sinks ? 0.6 : still ? 0.2 : clamp(motion * 1.6, 0, 0.6), text: good ? 'Just right. Keep it moving' : sinks ? 'Sinking. Wind when it is deep enough' : fast && !still ? `Too fast. ${upper(ways.slower)}` : still ? (ice ? 'Lift it, and let it flutter down' : `It lies still. ${upper(ways.wind)}`) : `Too slow. ${upper(ways.faster)}` });
      }

      const at = (h: number) => mean(takers, (x) => activityAt(x.species, h)), top = HOURS.reduce((a, b) => (at(b) > at(a) ? b : a)), hour = at(c.hour) / Math.max(at(top), 0.01), when = partOf(top);
      rows.push({ id: 'hour', label: 'Time', score: hour, text: hour > 0.66 ? 'They are feeding now' : `Quiet hour. Better at ${when}` });

      const size = f((x) => x.size);
      if (size < 0.4) rows.push({ id: 'size', label: 'Size', score: size, text: p.size > mean(takers, (x) => x.length) * 0.13 ? 'Too big for most fish here' : 'Too small for most fish here' });
      const shy = f((x) => x.shy);
      if (shy < 0.72) rows.push({ id: 'line', label: 'Line', score: shy * 0.8, text: 'They can see your line. Thinner is better' });
    }
    this.rows = rows;
    this.fix = this.advise(rows, ways);
  }

  /** The most useful change: what the player can fix without winding in comes first. */
  private advise(rows: Row[], ways: Ways) {
    const row = (id: Row['id']) => rows.find((r) => r.id === id), bad = (id: Row['id'], below: number) => (row(id)?.score ?? 1) < below;
    if (this.stage === 'bite' || this.stage === 'nibble' || this.stage === 'follow') return '';
    if (bad('bait', 0.4)) return `${row('bait')!.text}: ${ways.tackle}`;
    if (this.out < 2.5) return '';
    if (bad('move', 0.5)) return row('move')!.text;
    if (bad('depth', 0.6)) return row('depth')!.text;
    if (this.out > 12 && bad('spot', 0.5)) return row('spot')!.text;
    return '';
  }
}

/** What to do right now with a fish on. */
export function fightCall(s: Session, ways: Ways, angler: Vector3): FightCall {
  const t = s.tether, f = s.hooked, load = loadOf(s);
  if (!f) return { text: '', tone: 'good' };
  if (s.canLand(angler)) return { text: ways.land, tone: 'good' };
  if (load > 0.85) return { text: `Too much pull! Stop winding, or ${ways.loosen}`, tone: 'bad' };
  if (f.jumping) return { text: `It jumps! ${upper(ways.lower)}`, tone: 'warn' };
  if (t.slack > 0.35) return { text: `Loose line! ${upper(ways.wind)}`, tone: 'bad' };
  // Side pressure turns a fish that pulls across. Under the ice there is no side to pull to.
  const side = f.heads > 0.45 ? 'right' : f.heads < -0.45 ? 'left' : '', other = side === 'right' ? 'left' : 'right', turn = side && !s.ice && f.stamina > 0.3 && load > 0.12;
  if (t.slip > 0.1) return { text: turn ? `It runs to the ${side}. ${upper(ways.lean)} to the ${other}` : 'It runs. Let it take line', tone: 'warn' };
  if (turn) return { text: `It pulls to the ${side}. ${upper(ways.lean)} to the ${other} to turn it`, tone: 'good' };
  if (f.stamina < 0.35) return { text: `It is tired. ${upper(ways.wind)} and bring it in`, tone: 'good' };
  return { text: `${upper(ways.wind)}. Keep the line tight`, tone: 'good' };
}
/** Pull on the weakest part, 0 .. 1. At 1 it breaks. */
export const loadOf = (s: Session) => clamp(Math.max(s.tether.tension / (s.tether.line.strength * (1 - s.wear * 0.7)), s.tether.tension / s.tether.rod.maxLoad));
