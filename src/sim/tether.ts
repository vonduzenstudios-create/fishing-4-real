import { Vector3 } from 'three';
import type { LineDef, ReelDef, RodDef } from '../content/types';
import { clamp } from '../core/math';
import type { Hole, IceSheet } from './ice';

const STEP = 1 / 240;
const TIP_MASS = 0.035;
const G = 9.81;
/** How much of its drag the lip of a diving lure turns downwards. */
const LIP = 0.65;
/** Pull of a line that runs freely off the spool, newtons. */
export const BAIL_PULL = 0.02;

/** The body at the end of the line: a lure, a float, or a lure with a fish on it. */
export interface EndBody {
  mass: number;
  /** Terminal sink rate in m/s. Negative floats. */
  sink: number;
  /** Depth that it swims down to under pull. */
  dive: number;
  /** Own force in newtons, used by a hooked fish. */
  force: Vector3;
  /** Quadratic water drag in N/(m/s)^2. Null = worked out from the sink rate. */
  waterDrag: number | null;
}

export interface World {
  ground(x: number, z: number): number;
  flow(x: number, z: number, out: Vector3): Vector3;
  /** Ice on top of the water. */
  ice?: IceSheet;
  /** Height of the underside of the ice, where there is any. Fish stay below it. */
  roof?: number;
}

/**
 * Rod, line and lure as one mechanical system. The rod tip is a damped spring, the line is a one-sided spring whose
 * tension is limited by the drag of the reel. Casting, retrieving and fighting a fish all come out of the same forces.
 */
export class Tether {
  readonly base = new Vector3();
  readonly axis = new Vector3(0, 1, 0);
  readonly tip = new Vector3();
  readonly tipVel = new Vector3();
  readonly pos = new Vector3();
  readonly vel = new Vector3();
  body: EndBody = { mass: 0.01, sink: 0.6, dive: 0, force: new Vector3(), waterDrag: null };
  lineOut = 1;
  /** Open bail: line runs off freely. */
  bail = false;
  /** Drag setting as a fraction of the reel's maximum. */
  drag = 0.4;
  /** Handle speed, turns per second. */
  reeling = 0;
  tension = 0;
  /** Line pulled off against the drag in the last update, m/s. */
  slip = 0;
  inWater = false;
  onGround = false;
  /** Speed at which the lure hit the water in the last update, else 0. */
  impact = 0;
  /** The hole in the ice through which the line runs. */
  hole: Hole | null = null;
  private acc = 0;
  private eye = new Vector3();
  private a = new Vector3(); private b = new Vector3(); private c = new Vector3(); private d = new Vector3(); private f = new Vector3();

  constructor(public rod: RodDef, public reel: ReelDef, public line: LineDef) {}

  get dragForce() { return Math.max(0.5, this.drag * this.reel.maxDrag); }
  /** Metres from the rod tip to the lure along the line. */
  get reach() { return this.through() ? this.pos.distanceTo(this.eye) + this.eye.distanceTo(this.tip) : this.pos.distanceTo(this.tip); }
  get slack() { return this.lineOut - this.reach; }
  /** Under the ice the line bends at the hole. `eye` is that point. */
  private through() {
    if (!this.hole || this.pos.y >= this.rim) return false;
    this.eye.set(this.hole.x, this.rim, this.hole.z);
    return true;
  }
  private rim = 0;
  /** The point where the line goes over the edge of the ice, or null when it runs straight. */
  get bend(): Vector3 | null { return this.through() ? this.eye : null; }

  reset(lineOut: number) {
    this.tip.copy(this.base).addScaledVector(this.axis, this.rod.length);
    this.tipVel.set(0, 0, 0);
    this.pos.copy(this.tip); this.pos.y -= lineOut;
    this.vel.set(0, 0, 0);
    this.lineOut = lineOut;
    this.bail = false; this.tension = 0; this.reeling = 0;
  }

  update(dt: number, world: World) {
    this.acc = Math.min(this.acc + dt, 0.08);
    let slip = 0, n = 0, peak = 0;
    this.impact = 0;
    while (this.acc >= STEP) {
      this.acc -= STEP; n++;
      slip += this.step(STEP, world);
      peak += this.tension;
    }
    if (n) { this.slip = slip / (n * STEP); this.tension = peak / n; }
  }

  private step(h: number, world: World) {
    const { rod, line, body } = this;
    // Line.
    if (world.ice) this.rim = world.ice.top;
    const bent = this.through();
    const toTip = this.a.subVectors(bent ? this.eye : this.tip, this.pos), first = Math.max(toTip.length(), 1e-4);
    toTip.multiplyScalar(1 / first);
    /** Direction of the line at the rod tip, seen from the lure's end. */
    const atTip = bent ? this.d.subVectors(this.tip, this.eye) : toTip, second = bent ? Math.max(atTip.length(), 1e-4) : 0;
    if (bent) atTip.multiplyScalar(1 / second);
    const dist = first + second;
    let T = 0, slip = 0;
    if (this.bail) {
      this.lineOut = Math.min(this.reel.capacity, Math.max(this.lineOut, dist * 1.015));
      if (dist > this.reel.capacity) T = 20;
      else T = BAIL_PULL;
    } else {
      this.lineOut = Math.max(0.6, this.lineOut - this.reeling * this.reel.retrieve * h);
      const ext = dist - this.lineOut;
      if (ext > 0) {
        const real = line.strength / (line.stretch * Math.max(this.lineOut, 1) + 0.02);
        const k = Math.min(real, (0.16 * body.mass) / (h * h), 900);
        const rate = bent ? this.tipVel.dot(atTip) - this.vel.dot(toTip) : this.b.subVectors(this.tipVel, this.vel).dot(toTip);
        T = Math.max(0, k * ext + rate * 0.35 * Math.sqrt(k * body.mass));
        const limit = this.dragForce;
        if (T > limit) {
          slip = Math.min((T - limit) / k, 0.06);
          this.lineOut = Math.min(this.reel.capacity, this.lineOut + slip);
          if (this.lineOut < this.reel.capacity) T = limit;
        }
      }
    }
    this.tension = T;

    // Rod tip. It gets stiffer as the bend moves down into the butt.
    const bend = this.b.copy(this.base).addScaledVector(this.axis, rod.length).sub(this.tip);
    const x = bend.length() / rod.length;
    const k = rod.stiffness * (1 + Math.pow(x * 1.9, 4));
    this.tipVel.addScaledVector(bend, (k / TIP_MASS) * h);
    this.tipVel.addScaledVector(atTip, (-T / TIP_MASS) * h);
    this.tipVel.multiplyScalar(1 / (1 + 14 * h));
    this.tip.addScaledVector(this.tipVel, h);
    // The rod does not stretch.
    const r = this.b.subVectors(this.tip, this.base), len = r.length(), max = rod.length;
    if (len > max) {
      r.multiplyScalar(1 / len);
      this.tip.copy(this.base).addScaledVector(r, max);
      const out = this.tipVel.dot(r);
      if (out > 0) this.tipVel.addScaledVector(r, -out);
    }

    // Lure or fish.
    const f = this.f.copy(toTip).multiplyScalar(T), m = body.mass;
    const wet = this.pos.y < 0;
    if (wet) {
      if (!this.inWater) this.impact = Math.max(this.impact, this.vel.length());
      const flow = world.flow(this.pos.x, this.pos.z, this.c);
      f.add(body.force);
      const net = m * G * 0.6, sink = Math.abs(body.sink);
      if (body.waterDrag === null) {
        const rel = this.b.subVectors(this.vel, flow), sp = rel.length();
        if (body.sink > 0) f.y -= net;
        else f.y += Math.min(net, net * (-this.pos.y / 0.04)); // floats at the surface
        const cd = net / Math.max(sink * sink, 0.01);
        // The lip turns part of the drag downwards, so that a lure on a long line dives until it is as deep as it can go.
        if (body.dive > 0) f.y -= clamp((this.pos.y + body.dive) * 2) * LIP * cd * (rel.x * rel.x + rel.z * rel.z);
        this.vel.addScaledVector(f, h / m);
        rel.subVectors(this.vel, flow).multiplyScalar(1 / (1 + (cd * sp * h) / m));
        this.vel.addVectors(rel, flow);
      } else {
        this.vel.addScaledVector(f, h / m);
        const rel = this.b.subVectors(this.vel, flow);
        rel.multiplyScalar(1 / (1 + (body.waterDrag * rel.length() * h) / m));
        this.vel.addVectors(rel, flow);
      }
    } else {
      f.y -= m * G;
      this.vel.addScaledVector(f, h / m);
      this.vel.multiplyScalar(1 / (1 + ((1.3e-4 * this.vel.length()) / Math.min(m, 0.05)) * h));
      if (dist < 2.5 && !this.bail) this.vel.multiplyScalar(1 - 1.2 * h); // a hanging lure settles
    }
    this.inWater = wet;
    const oldY = this.pos.y;
    this.pos.addScaledVector(this.vel, h);
    const g = world.ground(this.pos.x, this.pos.z) + 0.015;
    this.onGround = this.pos.y <= g;
    const onIce = !!world.ice?.collide(this.pos, this.vel, oldY, Math.min(0.02 + body.mass * 0.03, 0.09));
    if (this.onGround) {
      this.pos.y = g;
      if (this.vel.y < 0) this.vel.y *= -0.15;
    }
    if (onIce) this.onGround = true;
    if (this.onGround) {
      const fr = 1 / (1 + 7 * h);
      this.vel.x *= fr; this.vel.z *= fr;
    }
    return slip;
  }

  /** Release the line at the end of a cast swing. */
  launch(velocity: Vector3) {
    this.vel.copy(velocity);
    this.lineOut = Math.max(this.lineOut, this.reach);
    this.bail = true;
  }
}

/** Launch speed for a cast. Lures outside the rod's casting range lose distance. */
export function castSpeed(power: number, rod: RodDef, mass: number) {
  const g = mass * 1000, [lo, hi] = rod.castWeight;
  const fit = g < lo ? clamp(0.55 + 0.45 * (g / lo)) : g > hi ? clamp(1 - (g - hi) / hi, 0.4, 1) : 1;
  return (6 + 22 * clamp(power)) * fit * (0.85 + rod.length / 16);
}
