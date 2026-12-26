import { Vector3 } from 'three';
import type { FightMove } from '../content/types';
import { clamp, damp, type Rng } from '../core/math';
import type { Fish } from './fish';
import type { World } from './tether';

const UP = new Vector3(0, 1, 0);

/** What the fish feels in one step of a fight. */
export interface Pressure {
  angler: Vector3;
  /** Tip of the rod, if known. A rod held low to one side turns the fish, a high one lifts it. */
  tip: Vector3 | null;
  /** Newtons on the line, and metres of loose line. */
  tension: number; slack: number;
}

/**
 * One fight, from the hook-up to the net. The fish has two stores of energy: `stamina` for the whole fight, and `burst`
 * for a sprint. A sprint empties the burst in seconds. It fills again when the angler lets the fish rest.
 */
export class Fight {
  move: FightMove = 'run';
  burst = 1;
  /** Size of the hole that the hook has worn, 0 .. 1. */
  hole = 0;
  /** The way it pulls as the angler sees it, -1 left .. 1 right. */
  heads = 0;
  /** Set for one step when side pressure made it turn round. */
  turned = false;
  private leaning = 0;
  /** Heading of the last push. */
  readonly dir = new Vector3(1, 0, 0);
  push = 0;
  private left = 0;
  private side = 1;
  private slackTime = 0;
  private surges = 0;
  private leaps = 0;
  private aired = 0;
  private first = true;
  private away = new Vector3(1, 0, 0);
  private flow = new Vector3();
  private want = new Vector3();
  private pull = new Vector3();

  constructor(private fish: Fish, private r: Rng) { this.side = r() < 0.5 ? -1 : 1; }

  /** Moves on by `dt` and writes the pull of the fish into `force`. Returns true if the hook comes out. */
  step(dt: number, world: World, on: Pressure, force: Vector3): boolean {
    const { fish } = this, s = fish.species, { pos } = fish, T = on.tension / fish.maxPull;
    const depth = -world.ground(pos.x, pos.z), top = world.roof ?? 0, dx = pos.x - on.angler.x, dz = pos.z - on.angler.z, dist = Math.hypot(dx, dz);
    // Straight below the angler every way is away, so it keeps its heading.
    if (dist > 0.8) this.away.set(dx / dist, 0, dz / dist);
    else { this.want.copy(fish.dir).setY(0); if (this.want.lengthSq() > 0.01) this.away.copy(this.want).normalize(); }

    // How the line pulls: `across` turns the head of the fish, `lift` raises it.
    this.pull.subVectors(on.tip ?? on.angler, pos).normalize();
    const lift = clamp(this.pull.y), across = on.tip ? 1 - Math.abs(this.pull.dot(this.dir)) : 0.4;

    // A rod held low to the other side pulls its head round. That tires it, and after a moment it gives in and turns.
    const right = this.dir.z * -this.away.x + this.dir.x * this.away.z;
    this.heads += (clamp(-right * 1.3, -1, 1) - this.heads) * damp(5, dt);
    const reach = on.tip ? ((on.tip.x - on.angler.x) * -this.away.z + (on.tip.z - on.angler.z) * this.away.x) / 1.1 : 0;
    const counter = clamp(-reach * this.heads) * clamp(T * 2) * (fish.jumping ? 0 : 1);
    this.leaning = counter > 0.35 ? this.leaning + dt * counter : Math.max(0, this.leaning - dt * 2);
    this.turned = this.leaning > 1.1;
    if (this.turned) { this.leaning = 0; this.side = -this.side; this.burst *= 0.6; if (this.move === 'run' || this.move === 'dive') this.start('bulldog', 0.8 + this.r()); }

    this.left -= dt * (1 + 1.5 * across * clamp(T - 0.4) + 0.8 * counter);
    if (this.left <= 0) this.choose(depth, dist, lift, top < 0, T);
    // The sight of the angler or the net gives it one more sprint, a strong fish two.
    if (dist < 4.5 + fish.length && this.surges < (fish.weight > s.weight.trophy ? 2 : 1) && fish.stamina > 0.12 && fish.stamina < 0.55 && this.move !== 'jump') {
      this.surges++; this.burst = Math.max(this.burst, 0.8); this.start('run', 0.9 + this.r() * 1.2);
    }

    const { dir } = this, d = this.want, side = this.side, side3 = this.pull.set(-this.away.z * side, 0, this.away.x * side);
    let push = 0;
    d.copy(this.away);
    switch (this.move) {
      case 'run': d.addScaledVector(side3, 0.7).addScaledVector(world.flow(pos.x, pos.z, this.flow).clampLength(0, 1), 0.8); d.y = -0.2; push = 1; break;
      case 'dive': d.multiplyScalar(0.5).addScaledVector(side3, 0.4); d.y = -1.4; push = 0.85; break;
      case 'bulldog': d.addScaledVector(side3, 1.1); d.y = -0.9; push = 0.42 + 0.3 * Math.max(0, Math.sin(fish.beat * 0.9)); break; // heavy, slow thumps
      case 'shake': d.addScaledVector(side3, Math.sin(fish.beat * 1.7) * 2.5); d.y = 0.1; push = 0.6; break;
      case 'jump': d.multiplyScalar(0.6); d.y = 1.7; push = 1.5; break;
      case 'roll': d.multiplyScalar(0.2).addScaledVector(side3, Math.sin(fish.beat * 0.6)); push = 0.35; break;
      case 'circle': d.multiplyScalar(0.1).addScaledVector(side3, 1); d.y = -0.45; push = 0.55; break;
      case 'charge': d.multiplyScalar(-0.8).addScaledVector(side3, 0.5); d.y = -0.1; push = 0.5; break;
    }
    if (depth < fish.length * 0.9 + 0.15) d.addScaledVector(this.away, 1.5); // out of water that is too thin to swim in
    if (top < 0 && pos.y > top - 0.4) d.y = Math.min(d.y, -0.3); // under the ice
    dir.copy(d).normalize();

    // Weak in water of the wrong temperature, and when it is out of breath.
    const legs = 0.16 + 0.84 * Math.pow(fish.stamina, 0.7), breath = 0.5 + 0.5 * Math.min(1, this.burst * 2.5);
    this.push = push *= legs * (push > 0.7 ? breath : 1) * fish.vigour * (this.surges && this.move === 'run' && fish.stamina < 0.5 ? 1.35 : 1);
    if (fish.jumping) force.set(0, 0, 0); else force.copy(dir).multiplyScalar(fish.maxPull * push);

    this.burst = clamp(this.burst + dt * (push > 0.6 ? -0.28 * push : T < 0.25 ? 0.22 : 0.09));
    const cost = 0.25 * push + 0.95 * clamp(T, 0, 1.6) * (0.85 + 0.45 * across + 0.5 * counter);
    fish.stamina = clamp(fish.stamina - (dt / fish.endurance) * cost + dt * 0.006 * (on.tension < 1 ? 2.5 : 0));
    // A small fish that is lifted out, and hangs on the line, is beaten within seconds. A jump is shorter than that.
    this.aired = fish.jumping ? this.aired + dt : 0;
    if (this.aired > 0.9 && on.tension > 1) fish.stamina = Math.max(0, fish.stamina - dt * 0.3);
    return this.holds(dt, on, T);
  }

  private start(move: FightMove, time: number) { this.move = move; this.left = time; }

  private choose(depth: number, dist: number, lift: number, ice: boolean, T: number) {
    const { fish, r, burst } = this, m = fish.temper.moves, e = fish.stamina, near = clamp(1 - dist / 9);
    if (this.first) {
      // The first reaction decides the start: a sprint, or a moment of angry head shaking.
      this.first = false;
      return m.shake > 0.45 && r() < 0.35 ? this.start('shake', 0.8 + r() * 0.8) : this.start(depth > 6 && m.dive > m.run ? 'dive' : 'run', (1.6 + 2.4 * r()) * (0.6 + 0.6 * m.run));
    }
    if (this.leaps > 0 && !ice) { this.leaps--; return this.start('jump', 0.7); }
    const w: Record<FightMove, number> = {
      run: m.run * e * (0.25 + burst) + 0.04, dive: m.dive * (0.3 + e) * clamp(depth - 1, 0, 2) * (0.5 + lift),
      bulldog: m.bulldog * (1.4 - 0.5 * burst), shake: m.shake * (0.35 + 0.65 * e) * (T > 0.3 ? 1.2 : 0.8),
      // Fish jump from shallow water when a high rod lifts them. Keep the rod low to stop it.
      jump: ice || depth < fish.length || fish.pos.y < -3.5 ? 0 : m.jump * e * burst * (0.6 + 1.5 * lift),
      roll: m.roll * (1.3 - e), circle: m.circle * (1 + 5 * near), charge: dist > 6 ? m.charge * e : 0,
    };
    let k = r() * Object.values(w).reduce((a, b) => a + b, 0), move: FightMove = 'bulldog';
    for (const [id, p] of Object.entries(w)) if ((k -= p) <= 0) { move = id as FightMove; break; }
    if (r() < 0.45) this.side = -this.side;
    const x = r();
    switch (move) {
      case 'run': return this.start(move, 1 + x * 3.2 * e * (0.4 + burst));
      case 'jump': this.leaps = r() < m.jump * 0.7 ? 1 + Math.floor(r() * 2) : 0; return this.start(move, 0.7);
      case 'shake': return this.start(move, 0.6 + x * 0.9);
      case 'charge': return this.start(move, 0.6 + x * 0.8);
      case 'circle': return this.start(move, 2 + x * 3);
      default: return this.start(move, 0.9 + x * 2);
    }
  }

  /** Does the hook come out? Hard pressure wears a hole, above all in a soft mouth. A slack line lets it fall out. */
  private holds(dt: number, on: Pressure, T: number) {
    const { fish } = this, shaking = this.move === 'shake' || this.move === 'roll' || fish.jumping, { mouth } = fish.temper;
    const strain = on.tension / (4 + fish.maxPull * (1.2 + 2.2 * mouth));
    this.hole = clamp(this.hole + dt * (Math.max(0, strain - 0.75) * 0.22 * (1.4 - mouth) + (shaking && T > 0.4 ? 0.012 : 0)));
    this.slackTime = on.slack > 0.35 ? this.slackTime + dt : Math.max(0, this.slackTime - dt * 2);
    const loose = clamp(1.15 - fish.hookQuality + this.hole, 0, 1.6);
    const risk = (this.slackTime > 0.7 ? 0.5 * (shaking ? 2.2 : 0.6) : 0) * loose
      + Math.max(0, this.hole - 0.6 * fish.hookQuality) * clamp(strain) * 0.5
      + (shaking && fish.hookQuality < 0.4 ? (0.4 - fish.hookQuality) * 0.12 : 0); // barely hooked
    return this.r() < risk * dt;
  }

  /** Where the nose points: along the push, or to the angler once it is beaten. */
  heading(out: Vector3, tension: number) {
    return this.fish.stamina < 0.2 && tension > 1 && this.push < 0.5 ? out.copy(this.away).multiplyScalar(-1) : out.copy(this.dir);
  }
}

/** A steady pull with thumps in it, for a fish that has the bait in its mouth. */
export function tug(fish: Fish, held: number, out: Vector3) {
  const { bite } = fish.temper, pull = fish.maxPull * fish.feel.pull;
  out.copy(fish.dir).setY(0);
  if (bite === 'run') out.multiplyScalar(damp(2, held)).setY(-0.35); // starts slowly, then swims off
  else if (bite === 'lift') out.multiplyScalar(0.25).addScaledVector(UP, 0.8);
  else if (bite === 'peck') out.multiplyScalar(0.6).setY(-0.7).multiplyScalar(0.55 + 0.45 * Math.sin(held * 19));
  else out.setY(-0.6).multiplyScalar(bite === 'slam' ? 1 + 0.6 * Math.exp(-held * 5) : 1);
  return out.multiplyScalar(pull).clampLength(0, bite === 'run' || bite === 'slam' ? 1.8 : 1.2);
}
