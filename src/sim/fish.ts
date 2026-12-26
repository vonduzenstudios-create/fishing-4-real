import { Vector3 } from 'three';
import type { BaitKind, SpeciesDef } from '../content/types';
import { clamp, damp, noise2, type Rng } from '../core/math';
import { appeal, comfort, feedingColumn, lengthOf, type Conditions, type Presentation } from './appeal';
import { Fight, tug } from './fight';
import { LureWatch } from './retrieve';
import { BITES, temperOf, type Temper } from './temper';
import type { EndBody, World } from './tether';

/** `peck`: taps the bait without taking it. `mouth`: has it, and is not hooked yet. */
export type FishState = 'hold' | 'follow' | 'peck' | 'strike' | 'mouth' | 'hooked' | 'flee' | 'landed';

/** A fish never strays further than this from the place where it started, metres. */
const RANGE = 12, CRUISE_RANGE = 60;

/** One living fish. */
export class Fish {
  readonly pos = new Vector3();
  readonly vel = new Vector3();
  /** Direction of the nose. */
  readonly dir = new Vector3(1, 0, 0);
  readonly home = new Vector3();
  readonly length: number;
  readonly temper: Temper;
  /** Seconds of full effort in this fish. Big ones last longer, and each one differs a little. */
  endurance: number;
  /** Wariness of this fish. The old and heavy ones got that way by being careful. */
  readonly caution: number;
  state: FishState = 'hold';
  timer = 0;
  interest = 0;
  /** Memory of a lure that was refused or felt: it will not look again for a while. */
  wary = 0;
  stamina = 1;
  /** Tail beat phase and strength, for the model. */
  beat = 0;
  effort = 0.2;
  hookQuality = 0;
  jumping = false;
  /** Newtons of a tap on the bait in this step, else 0. */
  nudge = 0;
  /** How much more eager groundbait makes it. 1 = none near. */
  fed = 1;
  /** A legendary fish takes nothing else than these. Its size makes most lures look small, so it wants them more. */
  only: readonly BaitKind[] | null = null; keen = 1;
  /** Strength in this water temperature, 0..1. */
  vigour = 1;
  private bout: Fight | null = null;
  private watch = new LureWatch();
  /** Kinds of bait that it knows to be trouble, 0..1. */
  private lessons = new Map<BaitKind, number>();
  private taken: BaitKind | null = null;
  private held = 0;
  private taps = 0;
  /** Where it turns to with the bait: back to where it came from. */
  private back = new Vector3();
  private reacted = false;
  private startled = false;
  private origin = new Vector3();
  private course = 0;
  private rhythm: number;
  private light = 0.75;
  private goal = new Vector3();
  private t = new Vector3();
  private flow = new Vector3();
  private rel = new Vector3();

  constructor(readonly species: SpeciesDef, readonly weight: number, private r: Rng) {
    this.length = lengthOf(species, weight);
    this.temper = temperOf(species);
    const heavy = Math.log(weight / species.weight.common);
    this.endurance = species.fight.stamina * Math.exp(clamp(heavy, -1.5, 3) * 0.22) * (0.85 + r() * 0.3);
    this.caution = clamp(species.wariness * (1 + 0.22 * clamp(heavy, -1.5, 3)), 0.02, 0.97);
    this.rhythm = r() * 1000;
    this.course = r() * 6.283;
    this.wary = r() * 4;
  }

  /** How its bites feel at the rod. */
  get feel() { return BITES[this.temper.bite]; }
  /** What it is doing in the fight, or null. */
  get move() { return this.bout?.move ?? null; }
  /** The side that it pulls to as the angler sees it: -1 left, 1 right, near 0 straight away or straight in. */
  get heads() { return this.bout?.heads ?? 0; }
  /** The rod has just made it turn round. */
  get turned() { return this.bout?.turned ?? false; }

  place(world: World, x: number, z: number) {
    this.home.set(x, this.level(world, x, z), z);
    this.origin.copy(this.home);
    this.pos.copy(this.home);
    this.goal.copy(this.home);
  }
  /** Moves to another lie, such as one near a bait. Returns false when the water there does not suit it. */
  visit(world: World, x: number, z: number) {
    if (this.state !== 'hold' || !this.suits(world, x, z)) return false;
    this.home.set(x, this.level(world, x, z), z); this.origin.copy(this.home); this.goal.copy(this.home);
    this.travels = true; this.timer = this.pos.distanceTo(this.home);
    return true;
  }
  private travels = false;
  private level(world: World, x: number, z: number) {
    const top = world.roof ?? 0, g = world.ground(x, z) - top, c = clamp(feedingColumn(this.species, this.light) + (this.r() - 0.5) * 0.25);
    return top + Math.min(-this.length * 0.35, g * c + this.length * 0.22 * c);
  }
  private suits(world: World, x: number, z: number) {
    const depth = -world.ground(x, z), d = this.species.depth;
    return depth > Math.max(0.35, d.min * 0.8, this.length * 0.7 - (world.roof ?? 0)) && depth < d.max * 1.2;
  }

  /**
   * Free swimming and hunting. Returns true when the fish takes the lure into its mouth. `others` are the fish around it:
   * they feed, flee and compete together.
   */
  think(dt: number, world: World, lure: Vector3 | null, p: Presentation | null, c: Conditions, disturbance: Vector3 | null, others: readonly Fish[] = []): boolean {
    const s = this.species, flow = world.flow(this.pos.x, this.pos.z, this.flow);
    this.nudge = 0;
    this.light = c.light;
    this.vigour = 0.65 + 0.35 * comfort(s, c.waterTemp);
    // It thinks again after it had the hook, so it got away.
    if (this.taken) { this.learn(this.taken, this.bout ? 1 : 0.45); this.taken = null; this.bout = null; this.jumping = false; }
    for (const [kind, v] of this.lessons) this.lessons.set(kind, v * Math.exp(-dt / 260));
    this.wary = Math.max(0, this.wary - dt);
    this.timer -= dt;
    if (disturbance && this.state !== 'flee') this.hear(disturbance, others);
    let speed = 0.25 + this.temper.cruise, take = false;

    if (lure && p && (!this.only || this.only.includes(p.kind)) && this.wary <= 0 && (this.state === 'hold' || this.state === 'follow')) {
      const d = this.pos.distanceTo(lure), see = (3 + 7 * c.clarity) * (0.6 + 0.4 * c.light);
      if (d < see) this.judge(dt, world, lure, p, c, d, others);
      else { this.watch.reset(); if (this.state === 'follow') { this.state = 'hold'; this.interest *= 0.5; } }
    } else if (lure && (this.state === 'peck' || this.state === 'strike')) this.watch.look(dt, lure, world.flow(lure.x, lure.z, this.rel), world.ground(lure.x, lure.z));
    else if (!lure && this.state !== 'flee') { this.state = 'hold'; this.interest = 0; this.watch.reset(); }

    if (this.state === 'follow' && lure) {
      this.goal.copy(lure).addScaledVector(this.dir, -this.length * 0.9 - 0.25);
      speed = Math.max(0.8, (p?.speed ?? 0) * 1.5 + 0.3);
    } else if (this.state === 'peck' && lure) {
      this.goal.copy(lure).addScaledVector(this.dir, -this.length * 0.5).addScaledVector(this.watch.drift, 1 / 1.6); // drifts along with it
      speed = 0.9 + this.watch.drift.length();
      take = this.tap(lure);
    } else if (this.state === 'strike' && lure) {
      this.goal.copy(lure).addScaledVector(this.watch.drift, 1 / 1.6); // meets it where it is going
      speed = s.fight.speed * 0.9 + (p?.speed ?? 0);
      if (this.nose(this.t).distanceTo(lure) < 0.12 + this.length * 0.2) take = this.reach(!!p?.isBait, others);
      else if (this.timer <= 0) this.refuse(8);
    } else if (this.state === 'flee') {
      speed = s.fight.speed;
      if (this.timer <= 0) this.state = 'hold';
    } else {
      if (this.travels && (this.timer <= 0 || this.pos.distanceToSquared(this.home) < 1)) this.travels = false;
      if (this.travels) speed = 1.1;
      this.idle(dt, world, others);
    }
    if (take) { this.state = 'mouth'; this.held = 0; this.back.copy(this.watch.drift).setY(0).multiplyScalar(-1); this.taken = p?.kind ?? null; }

    const to = this.t.subVectors(this.goal, this.pos), dist = to.length();
    const want = to.multiplyScalar(Math.min(speed, dist * 1.6) / Math.max(dist, 1e-3));
    this.vel.lerp(want, damp(this.state === 'strike' ? 9 : 2.5, dt));
    this.pos.addScaledVector(this.vel, dt);
    const g = world.ground(this.pos.x, this.pos.z);
    this.pos.y = clamp(this.pos.y, g + this.length * 0.14, (world.roof ?? 0) - this.length * 0.12);
    // Swimming against the current holds it in place, so the nose points along its speed relative to the water.
    const rel = this.rel.subVectors(this.vel, world.flow(this.pos.x, this.pos.z, flow)), through = rel.length();
    if (through > 0.045) this.turn(rel.multiplyScalar(1 / through), this.state === 'strike' ? 10 : 3, dt);
    this.swim(dt, through, clamp(through / s.fight.speed));
    return take;
  }

  /** A splash scares most fish. Bold hunters further off come to see what fell in. */
  private hear(bang: Vector3, others: readonly Fish[]) {
    const d = this.pos.distanceTo(bang), scare = 1 + this.caution * 3;
    if (d < scare) {
      this.flee(bang, 14 + this.r() * 20);
      // The rest of the school goes with it.
      if (this.temper.schooling > 0.3) for (const f of others) if (f !== this && f.species === this.species && f.free && f.pos.distanceTo(this.pos) < 2.5 * this.temper.schooling) f.flee(bang, 8 + this.r() * 12);
    } else if (d < 8 && this.state === 'hold' && this.wary < 3 && this.r() < this.temper.curiosity) {
      this.wary = 0; this.interest = Math.max(this.interest, 0.14); this.startled = false;
      this.goal.copy(bang).lerp(this.pos, 0.35).setY(this.pos.y); this.timer = 3;
    }
  }
  private flee(from: Vector3, wary: number) {
    this.state = 'flee'; this.timer = 2.5; this.wary = Math.max(this.wary, wary); this.interest = 0;
    this.goal.copy(this.pos).sub(from).setY(0);
    if (this.goal.lengthSq() < 1e-4) this.goal.copy(this.dir).setY(0);
    this.goal.setLength(7).add(this.pos);
  }
  /** Not on a hook and not busy fleeing. */
  private get free() { return this.state === 'hold' || this.state === 'follow' || this.state === 'peck'; }
  private get hunting() { return this.state === 'follow' || this.state === 'peck' || this.state === 'strike'; }

  private learn(kind: BaitKind, much: number) { this.lessons.set(kind, clamp((this.lessons.get(kind) ?? 0) + much)); }
  private refuse(wary: number, kind?: BaitKind) {
    this.state = 'hold'; this.wary = wary; this.interest = 0; this.timer = 0; this.startled = false; this.watch.reset();
    if (kind) this.learn(kind, 0.15 + 0.3 * this.caution);
  }

  /** Looks at the lure and makes up its mind. Interest builds while the lure behaves well, and fades when it does not. */
  private judge(dt: number, world: World, lure: Vector3, p: Presentation, c: Conditions, d: number, others: readonly Fish[]) {
    const { species: s, watch } = this, bed = world.ground(lure.x, lure.z);
    watch.look(dt, lure, world.flow(lure.x, lure.z, this.rel), bed);
    // Each fish has its own hours of hunger, and remembers what fooled it.
    const hunger = 0.65 + 0.75 * noise2(this.rhythm, c.hour * 1.3), lesson = 1 - 0.65 * (this.lessons.get(p.kind) ?? 0);
    const want = clamp(appeal(s, this.length, { ...p, style: watch.mix() }, c, this.caution) * hunger * lesson * this.fed * this.keen);
    let rivals = 0;
    if (this.state === 'follow') for (const f of others) {
      if (f === this || !f.hunting || f.pos.distanceToSquared(lure) > 9) continue;
      if (f.weight > this.weight * 4) return this.refuse(5 + this.r() * 5); // too big to argue with
      rivals++;
    }
    const greed = 1 + 0.3 * Math.min(rivals, 3);
    this.interest += ((want * 0.5 + want * want * 1.9) * greed * (p.isBait ? 0.75 : 1) - 0.12) * dt * (this.state === 'follow' ? 1.3 : 1);
    // A lure that stops, starts or darts looks like prey that is hurt or getting away.
    if (this.state === 'follow' && !p.isBait) {
      if (watch.change > 0.55 && !this.reacted) { this.reacted = true; this.interest += want * (0.15 + 0.35 * this.r()); }
      else if (watch.change < 0.3) this.reacted = false;
    }
    if (-bed < this.length * 0.5) this.interest -= 0.9 * dt; // it does not follow onto the bank
    this.interest = clamp(this.interest, 0, 1.2);

    if (this.state === 'hold' && this.interest > 0.18) { this.state = 'follow'; this.timer = 5 + this.r() * 5; }
    if (this.state !== 'follow') return;
    if (this.interest > (0.42 + this.caution * 0.3) / Math.sqrt(greed) && d < 2.4) { this.state = 'strike'; this.timer = 2.2; }
    else if (this.timer <= 0 || this.interest < 0.05) this.refuse(6 + this.r() * 14, p.kind);
  }

  /** It got to the lure. Returns true if it takes it now. */
  private reach(isBait: boolean, others: readonly Fish[]) {
    if (isBait) {
      const [lo, hi] = this.feel.taps, hurry = others.some((f) => f !== this && f.hunting && f.pos.distanceToSquared(this.pos) < 4) ? 0.4 : 1;
      this.taps = Math.round((lo + this.r() * (hi - lo)) * hurry);
      if (this.taps < 1) return true;
      this.state = 'peck'; this.timer = 0.1;
      return false;
    }
    // A careful fish sometimes only bumps a lure. It may come again, so keep reeling.
    if (!this.startled && this.r() < 0.06 + 0.22 * this.caution) {
      this.startled = true; this.nudge = this.maxPull * 0.12;
      this.state = 'follow'; this.timer = 3 + this.r() * 3; this.interest = 0.3;
      return false;
    }
    this.startled = false;
    return true;
  }

  /** Taps a bait. Returns true when it takes it for good. */
  private tap(lure: Vector3) {
    if (this.watch.speed > 1.1) { this.refuse(8 + this.r() * 12); return false; } // struck too soon
    const d = this.nose(this.t).distanceTo(lure);
    if (d > 1.5) { this.state = 'follow'; this.timer = 3; return false; }
    if (this.timer > 0 || d > 0.2 + this.length * 0.4) return false;
    if (this.taps-- <= 0) return true;
    this.nudge = this.maxPull * this.feel.pull * (0.25 + 0.4 * this.r());
    this.timer = this.feel.gap * (0.6 + 0.8 * this.r());
    return false;
  }

  /** Drifts around its lie, patrols, and keeps with its school. */
  private idle(dt: number, world: World, others: readonly Fish[]) {
    const { cruise, schooling } = this.temper, { home, goal, r } = this;
    if (cruise > 0) {
      const dx = Math.cos(this.course) * cruise * dt, dz = Math.sin(this.course) * cruise * dt;
      home.x += dx; home.z += dz; goal.x += dx; goal.z += dz;
    }
    if (this.timer > 0) return;
    this.timer = (3 + r() * 6) * (cruise > 0 ? 0.4 : 1);
    if (cruise > 0) this.steer(world);
    if (schooling > 0.3) {
      let mate: Fish | null = null, best = 144;
      for (const f of others) { const d = f !== this && f.species === this.species && f.free ? f.home.distanceToSquared(home) : 1e9; if (d < best) { best = d; mate = f; } }
      const gap = 0.8 + this.length * 2;
      if (mate && best > gap * gap) this.move2(world, home.x + (mate.home.x - home.x) * 0.25 * schooling, home.z + (mate.home.z - home.z) * 0.25 * schooling);
      if (mate && cruise > 0) this.course = mate.course + (r() - 0.5) * 0.5;
    }
    const a = r() * 6.283, d = 0.4 + r() * 1.8, x = home.x + Math.cos(a) * d, z = home.z + Math.sin(a) * d;
    if (this.suits(world, x, z)) goal.set(x, this.level(world, x, z), z);
  }
  private move2(world: World, x: number, z: number) {
    if (Math.hypot(x - this.origin.x, z - this.origin.z) < (this.temper.cruise > 0 ? CRUISE_RANGE : RANGE) && this.suits(world, x, z)) { this.home.x = x; this.home.z = z; }
  }
  /** Keeps a patrol in water that suits it, and near where it began. */
  private steer(world: World) {
    const { home, origin, r } = this, ahead = 3 + this.temper.cruise * 8;
    this.course += (r() - 0.5) * 0.9;
    if (Math.hypot(home.x - origin.x, home.z - origin.z) > CRUISE_RANGE) this.course = Math.atan2(origin.z - home.z, origin.x - home.x) + (r() - 0.5);
    for (let k = 0; k < 8 && !this.suits(world, home.x + Math.cos(this.course) * ahead, home.z + Math.sin(this.course) * ahead); k++) this.course += (k % 2 ? -1 : 1) * (k + 1) * 0.7;
  }

  nose(out: Vector3) { return out.copy(this.pos).addScaledVector(this.dir, this.length * 0.48); }
  private turn(to: Vector3, rate: number, dt: number) {
    if (to.lengthSq() < 1e-6) return;
    if (this.dir.dot(to) < -0.95) { this.dir.x += to.z * 0.35; this.dir.z -= to.x * 0.35; } // turns round through its side, not through itself
    this.dir.lerp(to, damp(rate, dt)).normalize();
  }
  private swim(dt: number, speed: number, effort: number) {
    this.effort += (clamp(0.18 + effort) - this.effort) * damp(5, dt);
    this.beat += dt * (3.5 + (speed / Math.max(this.length, 0.1)) * 4.5 + this.effort * 9);
  }

  /** Seconds that it keeps the bait before it spits it out. */
  keepTime(isBait: boolean) { return (isBait ? this.feel.bait : this.feel.lure) * (0.85 + 0.3 * this.r()) * (1.1 - 0.2 * this.caution); }
  /** The bait is in its mouth and it is not hooked. Writes its pull, in newtons, into `out`. */
  tug(dt: number, out: Vector3) {
    this.held += dt;
    if (this.back.lengthSq() > 0.02) this.turn(this.t.copy(this.back).normalize(), 5, dt);
    return tug(this, this.held, out);
  }
  /** The angler strikes. `base` says how well. Returns how well the hook holds, or 0 if the bait came out of its mouth. */
  hookUp(base: number, isBait: boolean) {
    const early = isBait ? this.feel.early : 0;
    if (this.held < early * 0.6 && this.r() < 0.45) return 0;
    return clamp(base * (this.held < early ? 0.75 : 1) * (1.12 - 0.25 * this.temper.mouth), 0.05, 1);
  }

  /** Mass and drag of the tether while this fish is on the hook. */
  body(force: Vector3): EndBody {
    const top = this.species.fight.speed;
    return { mass: Math.max(this.weight * 1.4, 0.15), sink: 0.5, dive: 0, force, waterDrag: this.maxPull / (top * top) };
  }
  get maxPull() { return this.species.fight.power * Math.pow(this.weight, 2 / 3); }

  /** Fight for a time step. Writes the pull into `force`. Returns true if the hook comes out. `tip` is the tip of the rod. */
  fight(dt: number, world: World, angler: Vector3, tension: number, slack: number, force: Vector3, tip: Vector3 | null = null): boolean {
    const b = (this.bout ??= new Fight(this, this.r));
    this.jumping = this.pos.y > 0;
    const out = b.step(dt, world, { angler, tip, tension, slack }, force);
    this.turn(b.heading(this.t, tension), 5, dt);
    this.swim(dt, this.species.fight.speed * b.push, b.push);
    return out;
  }
}
