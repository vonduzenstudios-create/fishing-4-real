import { Vector3 } from 'three';
import type { SpeciesDef } from '../content/types';
import { clamp, damp, type Rng } from '../core/math';
import { appeal, lengthOf, type Conditions, type Presentation } from './appeal';
import type { EndBody, World } from './tether';

export type FishState = 'hold' | 'follow' | 'strike' | 'mouth' | 'hooked' | 'flee' | 'landed';

/** One living fish. */
export class Fish {
  readonly pos = new Vector3();
  readonly vel = new Vector3();
  /** Direction of the nose. */
  readonly dir = new Vector3(1, 0, 0);
  readonly home = new Vector3();
  readonly length: number;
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
  private slackTime = 0;
  private mode: 'run' | 'sulk' | 'shake' | 'jump' = 'run';
  private modeTime = 0;
  private side = 1;
  private goal = new Vector3();
  private t = new Vector3();

  constructor(readonly species: SpeciesDef, readonly weight: number, private r: Rng) {
    this.length = lengthOf(species, weight);
    this.wary = r() * 4;
  }

  place(world: World, x: number, z: number) {
    this.home.set(x, this.level(world, x, z), z);
    this.pos.copy(this.home);
    this.goal.copy(this.home);
  }
  private level(world: World, x: number, z: number) {
    const g = world.ground(x, z), c = clamp(this.species.depth.column + (this.r() - 0.5) * 0.25);
    return Math.min(-this.length * 0.35, g * c + this.length * 0.22 * c);
  }

  /** Free swimming and hunting. Returns true when the fish takes the lure into its mouth. */
  think(dt: number, world: World, lure: Vector3 | null, p: Presentation | null, c: Conditions, disturbance: Vector3 | null): boolean {
    const s = this.species, flow = world.flow(this.pos.x, this.pos.z, this.t).clone();
    this.wary = Math.max(0, this.wary - dt);
    this.timer -= dt;
    let speed = 0.25, take = false;

    if (disturbance && this.state !== 'flee' && this.pos.distanceTo(disturbance) < 1 + s.wariness * 3) {
      this.state = 'flee'; this.timer = 2.5; this.wary = 14 + this.r() * 20;
      this.goal.copy(this.pos).sub(disturbance).setY(0).setLength(7).add(this.pos);
    }
    if (lure && p && this.wary <= 0 && (this.state === 'hold' || this.state === 'follow')) {
      const d = this.pos.distanceTo(lure), see = (3 + 7 * c.clarity) * (0.6 + 0.4 * c.light);
      if (d < see) {
        const want = appeal(s, this.length, p, c);
        // Interest builds while the lure behaves well, and fades when it does not.
        this.interest += (want * 2.8 - 0.16) * dt * (this.state === 'follow' ? 1.3 : 1);
        this.interest = clamp(this.interest, 0, 1.2);
        if (this.state === 'hold' && this.interest > 0.18) { this.state = 'follow'; this.timer = 5 + this.r() * 5; }
        if (this.state === 'follow' && this.interest > 0.42 + s.wariness * 0.3 && d < 2.4) { this.state = 'strike'; this.timer = 2.2; }
        if (this.state === 'follow' && (this.timer <= 0 || this.interest < 0.05)) { this.state = 'hold'; this.wary = 6 + this.r() * 14; this.interest = 0; }
      } else if (this.state === 'follow') { this.state = 'hold'; this.interest *= 0.5; }
    } else if (!lure && this.state !== 'flee') { this.state = 'hold'; this.interest = 0; }

    if (this.state === 'follow' && lure) {
      this.goal.copy(lure).addScaledVector(this.dir, -this.length * 0.9 - 0.25);
      speed = Math.max(0.8, (p?.speed ?? 0) * 1.5 + 0.3);
    } else if (this.state === 'strike' && lure) {
      this.goal.copy(lure);
      speed = s.fight.speed * 0.9 + (p?.speed ?? 0);
      if (this.nose(this.t).distanceTo(lure) < 0.12 + this.length * 0.2) { take = true; this.state = 'mouth'; }
      else if (this.timer <= 0) { this.state = 'hold'; this.wary = 8; this.interest = 0; }
    } else if (this.state === 'flee') {
      speed = s.fight.speed;
      if (this.timer <= 0) this.state = 'hold';
    } else if (this.timer <= 0) {
      // Drift around the lie, now and then rise for food.
      this.timer = 3 + this.r() * 6;
      const a = this.r() * 6.283, d = 0.4 + this.r() * 1.8, x = this.home.x + Math.cos(a) * d, z = this.home.z + Math.sin(a) * d;
      if (world.ground(x, z) < -0.35) this.goal.set(x, this.level(world, x, z), z);
    }

    const to = this.t.subVectors(this.goal, this.pos), dist = to.length();
    const want = to.multiplyScalar(Math.min(speed, dist * 1.6) / Math.max(dist, 1e-3));
    this.vel.lerp(want, damp(this.state === 'strike' ? 9 : 2.5, dt));
    this.pos.addScaledVector(this.vel, dt);
    const g = world.ground(this.pos.x, this.pos.z);
    this.pos.y = clamp(this.pos.y, g + this.length * 0.14, -this.length * 0.12);
    // Swimming against the current holds it in place, so the nose points along its speed relative to the water.
    const rel = this.vel.clone().sub(flow);
    if (rel.lengthSq() > 0.002) this.turn(rel.normalize(), this.state === 'strike' ? 10 : 3, dt);
    this.swim(dt, rel.length(), clamp(this.vel.clone().sub(flow).length() / s.fight.speed));
    return take;
  }

  nose(out: Vector3) { return out.copy(this.pos).addScaledVector(this.dir, this.length * 0.48); }
  private turn(to: Vector3, rate: number, dt: number) {
    if (to.lengthSq() < 1e-6) return;
    this.dir.lerp(to, damp(rate, dt)).normalize();
  }
  private swim(dt: number, speed: number, effort: number) {
    this.effort += (clamp(0.18 + effort) - this.effort) * damp(5, dt);
    this.beat += dt * (3.5 + (speed / Math.max(this.length, 0.1)) * 4.5 + this.effort * 9);
  }

  /** Mass and drag of the tether while this fish is on the hook. */
  body(force: Vector3): EndBody {
    const top = this.species.fight.speed;
    return { mass: Math.max(this.weight * 1.4, 0.15), sink: 0.5, dive: 0, force, waterDrag: this.maxPull / (top * top) };
  }
  get maxPull() { return this.species.fight.power * Math.pow(this.weight, 2 / 3); }

  /** Fight for a time step. Writes the pull into `force`. Returns true if the hook comes out. */
  fight(dt: number, world: World, angler: Vector3, tension: number, slack: number, force: Vector3): boolean {
    const f = this.species.fight, tired = 1 - this.stamina;
    this.modeTime -= dt;
    this.jumping = this.pos.y > 0;
    if (this.modeTime <= 0) {
      const x = this.r();
      this.side = this.r() < 0.5 ? -1 : 1;
      if (x < 0.42 * this.stamina + 0.1) { this.mode = 'run'; this.modeTime = 1.2 + this.r() * 3.2 * this.stamina; }
      else if (x < 0.42 * this.stamina + 0.1 + f.headshake * 0.25) { this.mode = 'shake'; this.modeTime = 0.6 + this.r() * 0.9; }
      else if (this.r() < f.jumps * this.stamina * 0.6) { this.mode = 'jump'; this.modeTime = 0.7; }
      else { this.mode = 'sulk'; this.modeTime = 0.8 + this.r() * 2.2; }
    }
    const away = this.t.subVectors(this.pos, angler).setY(0).normalize();
    const across = new Vector3(-away.z, 0, away.x).multiplyScalar(this.side);
    const dir = new Vector3();
    let push = 0;
    const depth = -world.ground(this.pos.x, this.pos.z);
    if (this.mode === 'run') { dir.copy(away).addScaledVector(across, 0.7); dir.y = -0.25; push = 1; }
    else if (this.mode === 'sulk') { dir.copy(away).addScaledVector(across, 1.2); dir.y = -0.8; push = 0.42; }
    else if (this.mode === 'shake') { dir.copy(away).addScaledVector(across, Math.sin(this.beat * 1.7) * 2.5); push = 0.6; }
    else { dir.copy(away).multiplyScalar(0.6); dir.y = 1.6; push = 1.5; }
    // Fish turn away from water that is too thin to swim in.
    if (depth < this.length * 0.9 + 0.15) { dir.addScaledVector(away, 1.5); }
    dir.normalize();
    push *= 0.16 + 0.84 * Math.pow(this.stamina, 0.7);
    force.copy(dir).multiplyScalar(this.maxPull * push);
    if (this.jumping) force.set(0, 0, 0);
    this.stamina = clamp(this.stamina - (dt / f.stamina) * (0.25 * push + 0.95 * clamp(tension / this.maxPull, 0, 1.6)) + dt * 0.006 * (tension < 1 ? 2 : 0));

    this.turn(tired > 0.8 && tension > 1 ? away.clone().multiplyScalar(-1) : dir, 5, dt);
    this.swim(dt, f.speed * push, push);
    // A slack line lets the fish throw the hook, above all in a jump or a head shake.
    this.slackTime = slack > 0.35 ? this.slackTime + dt : Math.max(0, this.slackTime - dt * 2);
    const shaking = this.mode === 'shake' || this.jumping;
    const risk = (this.slackTime > 0.5 ? 0.55 : 0) * (shaking ? 2.2 : 0.7) * (1.15 - this.hookQuality);
    return this.r() < risk * dt;
  }
}
