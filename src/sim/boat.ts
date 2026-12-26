import type { BoatDef } from '../content/types';
import { clamp, damp, smoothstep } from '../core/math';

/** What a boat floats in. */
export interface Waters {
  /** Height of the bed, the shore, or anything else that a hull runs into. Water is where this is below zero. */
  ground(x: number, z: number): number;
  flow(x: number, z: number): { x: number; z: number };
  /** Height of the surface. */
  wave(x: number, z: number): number;
  /** Metres per second. */
  wind(): { x: number; z: number };
}

/** What the player does with the boat. */
export interface Helm {
  /** Power, -1 .. 1. For a paddle or pedals this is effort. */
  throttle: number;
  /** -1 = left, 1 = right. */
  steer: number;
}

/** What went on in the last step, for sound and spray. */
export interface BoatEvents {
  /** The hull ran into something at this speed, m/s. */
  bump: number;
  /** A blade went into the water, on this side: -1 left, 1 right. */
  stroke: -1 | 0 | 1;
}

const G = 9.81;
/** Where the hull is felt for the bed: share of the half length, share of the half beam. */
const HULL: [number, number][] = [[0.96, 0], [0.7, 0.62], [0.7, -0.62], [0, 0.95], [0, -0.95], [-0.7, 0.9], [-0.7, -0.9], [-0.96, 0]];
/** No one gets lost: from here on the current sets back towards the place. Metres from the middle. */
export const RANGE = 215;
/** Strokes per second of someone who is not in a hurry. */
const CADENCE = 0.72;

/**
 * A boat as a rigid body on the water. Forwards it slides, sideways it does not, and it turns with its rudder, its motor or
 * its paddle. Up and down it follows the waves on soft springs. No rendering here.
 *
 * `yaw` turns the same way as that of the player: forward is (-sin, -cos).
 */
export class Boat {
  x = 0; z = 0; yaw = 0;
  /** Speed over the ground, m/s. */
  vx = 0; vz = 0; spin = 0;
  /** Height of the water line of the hull, and how it leans: bow up, and right side down, in radians. */
  y = 0; pitch = 0; roll = 0;
  private vy = 0; private vp = 0; private vr = 0;
  /** How far the lever is, which a motor keeps. Paddles follow the hands. */
  lever = 0;
  /** What the motor gives, 0..1. It takes a moment to follow the lever. */
  power = 0;
  /** Where the rudder, the motor or the wheel stands, -1..1. */
  rudder = 0;
  /** Where the paddle is in its stroke: 0 to 0.5 pulls on the right, 0.5 to 1 on the left. */
  stroke = 0;
  /** Where the anchor lies, or null when it is up. `length` is the rope that is out. */
  anchor: { x: number; z: number; length: number } | null = null;
  /** Tied to its berth: it goes up and down, and nowhere else. */
  moored = false;
  /** Where the weight of the angler is, against the middle of the boat: metres to the right, and to the front. */
  readonly load = { x: 0, z: 0 };
  readonly events: BoatEvents = { bump: 0, stroke: 0 };
  private px = 0; private pz = 0; private torque = 0;

  constructor(readonly def: BoatDef, readonly water: Waters) {}

  get fx() { return -Math.sin(this.yaw); }
  get fz() { return -Math.cos(this.yaw); }
  /** Speed ahead over the ground. */
  get speed() { return this.vx * this.fx + this.vz * this.fz; }
  /** Speed ahead through the water. This is what the hull feels. */
  get way() { const f = this.water.flow(this.x, this.z); return (this.vx - f.x) * this.fx + (this.vz - f.z) * this.fz; }
  get motor() { return this.def.drive === 'tiller' || this.def.drive === 'wheel'; }
  /** 0 = pushes through the water, 1 = rides on top of it. */
  get plane() { return this.motor ? smoothstep(0.32, 0.62, Math.abs(this.way) / this.def.topSpeed) : 0; }
  get depth() { return Math.max(0, -this.water.ground(this.x, this.z)); }

  /** From the boat to the world. In the boat +x is right and -z is ahead. */
  toWorld(x: number, z: number) { const c = Math.cos(this.yaw), s = Math.sin(this.yaw); return { x: this.x + x * c + z * s, z: this.z - x * s + z * c }; }
  toLocal(x: number, z: number) { const c = Math.cos(this.yaw), s = Math.sin(this.yaw), dx = x - this.x, dz = z - this.z; return { x: dx * c - dz * s, z: dx * s + dz * c }; }

  place(x: number, z: number, yaw: number) {
    Object.assign(this, { x, z, yaw, vx: 0, vz: 0, spin: 0, vy: 0, vp: 0, vr: 0, pitch: 0, roll: 0, lever: 0, power: 0, rudder: 0, anchor: null });
    this.y = this.water.wave(x, z);
  }

  /** A force on the boat in newtons, at a point in the world: a fish on the line, or a blade in the water. Lasts for one step. */
  push(fx: number, fz: number, atX: number, atZ: number) {
    this.px += fx; this.pz += fz;
    // Turning left is positive, with x to the right and z towards the viewer.
    this.torque += fx * (atZ - this.z) - fz * (atX - this.x);
  }

  /** Half the width of the hull at a share of the way from the stern (-1) to the bow (1). */
  width(k: number) { return hullHalf(this.def, k); }
  /** Is this point over the hull, or within `margin` of it? */
  covers(x: number, z: number, margin = 0) {
    const p = this.toLocal(x, z), half = this.def.length / 2;
    return Math.abs(p.z) < half + margin && Math.abs(p.x) < this.width(clamp(-p.z / half, -1, 1)) + margin;
  }

  /** Does the hull touch something here? */
  private aground(x: number, z: number) { return this.water.ground(x, z) > -this.def.draught * (1 - 0.35 * this.plane); }
  /** Would the whole boat float at this place? */
  floats(x = this.x, z = this.z, yaw = this.yaw) {
    const c = Math.cos(yaw), s = Math.sin(yaw), { length, beam } = this.def;
    return HULL.every(([a, b]) => { const lx = (b * beam) / 2, lz = (-a * length) / 2; return this.water.ground(x + lx * c + lz * s, z - lx * s + lz * c) < -this.def.draught - 0.04; });
  }
  /** The nearest place where the whole boat floats, or null. */
  afloat(far = 14) {
    if (this.floats()) return { x: this.x, z: this.z };
    for (let r = 0.4; r <= far; r += 0.4) for (let i = 0; i < 24; i++) {
      const a = this.yaw + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * (Math.PI / 12), x = this.x - Math.sin(a) * r, z = this.z - Math.cos(a) * r;
      if (this.floats(x, z)) return { x, z };
    }
    return null;
  }

  /** Returns why the anchor does not hold, or null. */
  dropAnchor(): string | null {
    const d = this.depth;
    if (d > this.def.anchor) return `Too deep to anchor: ${d.toFixed(0)} m, and the rope is ${this.def.anchor} m`;
    this.anchor = { x: this.x + this.fx * this.def.length * 0.45, z: this.z + this.fz * this.def.length * 0.45, length: Math.min(d * 1.6 + 2.5, this.def.anchor + 2) };
    this.lever = 0;
    return null;
  }

  update(dt: number, helm: Helm) {
    const { events } = this;
    events.bump = 0; events.stroke = 0;
    if (this.moored) { this.vx = this.vz = this.spin = this.power = 0; this.px = this.pz = this.torque = 0; this.bob(dt); return; }
    // Small steps keep the springs calm when frames are slow.
    for (let left = Math.min(dt, 0.1); left > 1e-6; left -= 1 / 60) this.step(Math.min(left, 1 / 60), helm);
    this.px = this.pz = this.torque = 0;
    this.bob(dt);
  }

  private step(h: number, helm: Helm) {
    const { def, events } = this, { drive } = def, mass = def.mass, paddle = drive === 'paddle';
    if (this.motor) this.lever = clamp(helm.throttle, -1, 1);
    else this.lever += (clamp(helm.throttle, -1, 1) - this.lever) * damp(5, h);
    this.power += (this.lever - this.power) * damp(this.motor ? 1.7 : 6, h);
    this.rudder += (clamp(helm.steer, -1, 1) - this.rudder) * damp(paddle ? 7 : 4.5, h);

    const f = this.water.flow(this.x, this.z), w = this.water.wind(), sail = 0.022;
    // The wind pushes a boat along, slowly. What the hull feels is the water that slides by.
    const cx = f.x + w.x * sail, cz = f.z + w.z * sail, { fx, fz } = this, rx = -fz, rz = fx;
    const ux = this.vx - cx, uz = this.vz - cz;
    let ahead = ux * fx + uz * fz, side = ux * rx + uz * rz;

    // Drive.
    const effort = Math.max(Math.abs(this.power), paddle ? Math.abs(this.rudder) * 0.75 : 0);
    let pull = 1;
    if (paddle && effort > 0.08) {
      const was = this.stroke; this.stroke = (this.stroke + CADENCE * (0.55 + 0.45 * effort) * h) % 1;
      if (was < 0.06 && this.stroke >= 0.06) events.stroke = 1; else if (was < 0.56 && this.stroke >= 0.56) events.stroke = -1;
      const k = (this.stroke * 2) % 1;
      // The blade pulls for a good half of each stroke. The mean is 1.
      pull = Math.max(0, Math.sin(((k - 0.08) / 0.62) * Math.PI)) * (k > 0.08 && k < 0.7 ? 1 : 0) * 2.53;
    }
    const back = this.motor ? 0.3 : 0.75, thrust = def.thrust * (this.power < 0 ? this.power * back : this.power * Math.abs(this.power) ** (this.motor ? 0.6 : 0)) * pull;
    // Drag that lets it reach its top speed and no more. Half way there a motorboat has to climb its own bow wave.
    const share = Math.abs(ahead) / def.topSpeed, hump = this.motor ? 1 + 1.1 * Math.exp(-(((share - 0.36) / 0.13) ** 2)) : 1;
    const drag = (def.thrust / def.topSpeed ** 2) * hump * Math.abs(ahead) + (def.thrust / def.topSpeed) * (this.motor ? 0.12 : 0.045);
    ahead += (thrust / mass) * h; ahead /= 1 + (drag / mass) * h;
    // The keel, the fins and the sides of the hull hold it against sliding.
    side *= Math.exp(-(1.1 + 0.5 * Math.min(Math.abs(ahead), 3)) * h);

    // Steering. A paddle turns on the spot, a rudder needs way, and a motor needs its own thrust or way.
    const grip = paddle ? 1 - 0.35 * clamp(share) : drive === 'pedal' ? clamp(ahead / 0.9, -1, 1) : clamp(Math.abs(this.power) * 0.55 * Math.sign(this.power || 1) + ahead / 4, -1, 1);
    let turn = -this.rudder * def.turn * grip * (paddle ? 0.35 + 0.65 * pull * 0.7 : 1);
    // At speed the water can hold only so much of a turn.
    const most = 5.2 / Math.max(Math.abs(ahead), 1); turn = clamp(turn, -most, most);
    this.spin += (turn - this.spin) * damp(paddle ? 2.4 : 2.1, h);
    const inertia = (mass * def.length ** 2) / 11;
    this.spin += (this.torque / inertia) * h;

    this.vx = cx + ahead * fx + side * rx + (this.px / mass) * h; this.vz = cz + ahead * fz + side * rz + (this.pz / mass) * h;
    if (this.anchor) this.hold(h, fx, fz, inertia);
    this.x += this.vx * h; this.z += this.vz * h; this.yaw += this.spin * h;

    // The edge of the world: a hand that turns one back, not a wall.
    const far = Math.hypot(this.x, this.z), over = far - RANGE;
    if (over > 0) { const out = (this.vx * this.x + this.vz * this.z) / far, k = clamp(over / 12); this.vx -= (this.x / far) * (Math.max(out, 0) * k + over * 0.2 * h); this.vz -= (this.z / far) * (Math.max(out, 0) * k + over * 0.2 * h); if (over > 12) { this.x *= (RANGE + 12) / far; this.z *= (RANGE + 12) / far; } }
    this.collide();
  }

  /** The rope of the anchor, at the bow. */
  private hold(h: number, fx: number, fz: number, inertia: number) {
    const a = this.anchor!, arm = this.def.length * 0.45, bx = this.x + fx * arm, bz = this.z + fz * arm, dx = a.x - bx, dz = a.z - bz, d = Math.hypot(dx, dz), over = d - a.length * 0.8;
    if (over <= 0 || d < 1e-4) return;
    const nx = dx / d, nz = dz / d, m = this.def.mass, k = m * 0.7;
    const out = this.vx * nx + this.vz * nz, force = clamp(k * over - out * m * 1.1, 0, m * 6);
    this.vx += ((nx * force) / m) * h; this.vz += ((nz * force) / m) * h;
    this.spin += ((nx * force * (bz - this.z) - nz * force * (bx - this.x)) / inertia) * h; this.spin *= 1 - 0.8 * h;
    this.vx *= 1 - 0.5 * h; this.vz *= 1 - 0.5 * h;
  }

  /** Feel along the hull for the bed, a trunk or a jetty, and get off it. */
  private collide() {
    const { length, beam } = this.def;
    for (const [a, b] of HULL) {
      const p = this.toWorld((b * beam) / 2, (-a * length) / 2);
      if (!this.aground(p.x, p.z)) continue;
      // Which way is out? The nearest free point says so.
      let nx = this.x - p.x, nz = this.z - p.z, deep = 0.3;
      search: for (const r of [0.12, 0.3, 0.6, 1, 1.6]) {
        let sx = 0, sz = 0, n = 0;
        for (let i = 0; i < 12; i++) { const q = (i * Math.PI) / 6, x = Math.cos(q), z = Math.sin(q); if (!this.aground(p.x + x * r, p.z + z * r)) { sx += x; sz += z; n++; } }
        if (n && Math.hypot(sx, sz) > 0.05) { nx = sx; nz = sz; deep = r; break search; }
      }
      const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l;
      const move = Math.min(deep, 0.12), into = -(this.vx * nx + this.vz * nz);
      this.x += nx * move; this.z += nz * move;
      if (into > 0) {
        this.events.bump = Math.max(this.events.bump, into);
        this.vx += nx * into * 1.15; this.vz += nz * into * 1.15; this.vx *= 0.9; this.vz *= 0.9;
        // A knock on the bow throws the bow aside.
        const t = this.toLocal(this.x + nx, this.z + nz); this.spin += clamp(-t.x * a * into * 0.35, -0.5, 0.5);
      }
    }
  }

  /** Up and down, and the lean. */
  private bob(dt: number) {
    const { length, beam, mass } = this.def, half = length / 2, w = (x: number, z: number) => { const p = this.toWorld(x, z); return this.water.wave(p.x, p.z); };
    const bow = w(0, -half * 0.8), stern = w(0, half * 0.8), left = w(-beam * 0.45, 0), right = w(beam * 0.45, 0);
    const way = this.way, share = clamp(way / this.def.topSpeed, -1, 1), lift = this.plane;
    // Before it planes, a motorboat sits on its stern. Then it comes up and flattens.
    const squat = this.motor ? 0.085 * Math.exp(-(((share - 0.36) / 0.17) ** 2)) + 0.03 * lift : 0;
    const lean = this.motor ? clamp(this.spin * way * 0.045, -0.3, 0.3) : -this.spin * 0.05;
    const wantY = (bow + stern + left + right) / 4 + lift * this.def.draught * 0.45, wantP = Math.atan2(bow - stern, length * 0.8) + squat - clamp((this.load.z * 85) / (mass * length) * 0.3, -0.08, 0.08);
    // Leaning left is negative, so a turn to the left, which is positive, leans into it.
    const wantR = Math.atan2(left - right, beam * 0.9) * 0.75 - lean + clamp((this.load.x * 85 * G) / (mass * G * beam) * 0.34, -0.12, 0.12);
    const stiff = clamp(7.5 - mass / 420, 4.2, 7.5), h = Math.min(dt, 0.05);
    const spring = (x: number, v: number, to: number, k: number, d: number) => { const a = (to - x) * k * k - 2 * d * k * v; return v + a * h; };
    this.vy = spring(this.y, this.vy, wantY, stiff, 0.55); this.y += this.vy * h;
    this.vp = spring(this.pitch, this.vp, wantP, stiff * 0.7, 0.5); this.pitch += this.vp * h;
    this.vr = spring(this.roll, this.vr, wantR, stiff * 0.75, 0.32); this.roll += this.vr * h;
  }
  /** Set the hull rocking: someone steps aboard, or a wave slaps it. */
  rock(pitch: number, roll: number, heave = 0) { this.vp += pitch; this.vr += roll; this.vy += heave; }
}

/** The outline of a hull, seen from above. The model and the hole in the water are cut to the same line. */
export function hullHalf(d: Pick<BoatDef, 'kind' | 'beam'>, k: number) {
  const b = d.beam / 2;
  // A kayak is pointed at both ends. A motorboat has a flat stern.
  if (d.kind === 'kayak') return b * Math.pow(Math.max(0, 1 - Math.abs(k) ** 2.3), 0.72);
  return k < 0 ? b * (1 - 0.09 * k * k) : b * Math.pow(Math.max(0, 1 - k ** 2.7), 0.62);
}
