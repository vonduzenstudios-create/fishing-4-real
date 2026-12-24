import * as THREE from 'three';
import { clamp, lerp } from '../core/math';
import type { Shape } from './fishShape';

// ---------------------------------------------------------------------------------------------------------------------
// Hands that close around things. Nothing here is posed by hand: the palm is laid on a surface, and each finger bends
// joint by joint until it touches. So the same code holds a rod, a bluegill and the neck of an arapaima.
//
// Hand space is that of a WebXR grip: a held stick runs along z with the thumb at -z, the fingers point to -y, and the palm
// of a right hand faces -x (of a left hand +x).
// ---------------------------------------------------------------------------------------------------------------------

export type Side = 'left' | 'right';
type Bend = [number, number, number];
/** Bend in radians of the three joints of each finger, on top of the pose of the model, which is nearly flat. */
export interface Pose { fingers: Bend | Bend[]; thumb: Bend; /** Turns the thumb out of the plane of the hand, to face the fingers. */ swing?: number }

const FINGERS = ['index', 'middle', 'ring', 'pinky'].map((f) => ['metacarpal', 'phalanx-proximal', 'phalanx-intermediate', 'phalanx-distal', 'tip'].map((j) => `${f}-finger-${j}`));
const THUMB = ['thumb-metacarpal', 'thumb-phalanx-proximal', 'thumb-phalanx-distal', 'thumb-tip'];
const X = new THREE.Vector3(1, 0, 0), ONE = new THREE.Vector3(1, 1, 1);

/** The joints of a hand. In WebXR they are siblings, so they are chained here: a bent knuckle carries the whole finger. */
export class Skeleton {
  private rest = new Map<string, { m: THREE.Matrix4; back: THREE.Matrix4 }>();
  constructor(readonly side: Side, joints: Iterable<[string, { p: THREE.Vector3; q: THREE.Quaternion }]>) {
    for (const [name, { p, q }] of joints) { const m = new THREE.Matrix4().compose(p, q, ONE); this.rest.set(name, { m, back: m.clone().invert() }); }
  }
  /** From hand space to the space of a joint at rest. */
  inverse(name: string) { return this.rest.get(name)!.back; }
  private carry = new THREE.Matrix4(); private turn = new THREE.Matrix4();
  /** Where the joints of one finger are, in hand space. */
  chain(names: string[], bends: number[], out: THREE.Matrix4[], swing = 0) {
    const { carry, turn } = this;
    carry.identity();
    if (swing) {
      const e = this.rest.get(names[0])!.m.elements, a = this.side === 'right' ? -swing : swing;
      carry.makeTranslation(e[12], e[13], e[14]).multiply(turn.makeRotationZ(a)).multiply(turn.makeTranslation(-e[12], -e[13], -e[14]));
    }
    names.forEach((n, i) => {
      const r = this.rest.get(n)!, m = (out[i] ??= new THREE.Matrix4());
      m.multiplyMatrices(carry, r.m).multiply(turn.makeRotationAxis(X, -(bends[i] ?? 0)));
      carry.multiplyMatrices(m, r.back);
    });
    return out;
  }
  /** Every joint of a pose. */
  pose(p: Pose, set: (name: string, m: THREE.Matrix4) => void) {
    const many = Array.isArray(p.fingers[0]) ? (p.fingers as Bend[]) : null;
    FINGERS.forEach((names, i) => this.chain(names, [0, ...(many ? many[i] : (p.fingers as Bend))], []).forEach((m, k) => set(names[k], m)));
    this.chain(THUMB, p.thumb, [], p.swing).forEach((m, k) => set(THUMB[k], m));
  }
}

/** Something to hold. Distances are in metres, below zero inside. */
export interface Solid { distance(p: THREE.Vector3): number }

export function gradient(s: Solid, p: THREE.Vector3, out = new THREE.Vector3()) {
  const e = 0.0015, q = p.clone(), d = (k: 'x' | 'y' | 'z') => { q[k] += e; const a = s.distance(q); q[k] -= 2 * e; const b = s.distance(q); q[k] += e; return a - b; };
  out.set(d('x'), d('y'), d('z'));
  return out.lengthSq() < 1e-12 ? out.set(0, 1, 0) : out.normalize();
}

/** A round bar along z. */
export class Bar implements Solid {
  constructor(private radius: number, private x = 0, private y = 0) {}
  distance(p: THREE.Vector3) { return Math.hypot(p.x - this.x, p.y - this.y) - this.radius; }
}

const RINGS = 260, STEPS = 22;
/** The body of a fish of a certain length, without its fins. Nose towards +x and back towards +y, as in fishShape.ts. */
export class FishBody implements Solid {
  private cuts = new Map<number, Float32Array>();
  private t = new THREE.Vector3();
  constructor(readonly shape: Shape, readonly length: number) {}
  /** One flank of a cross section from the belly to the back: y, |z|, y, |z| ... */
  private cut(u: number) {
    const key = Math.round(clamp(u, 0.012, this.shape.root) * RINGS);
    let c = this.cuts.get(key);
    if (!c) {
      c = new Float32Array((STEPS + 1) * 2);
      for (let i = 0; i <= STEPS; i++) { this.shape.point(key / RINGS, i / STEPS, 1, this.t); c[i * 2] = this.t.y * this.length; c[i * 2 + 1] = this.t.z * this.length; }
      this.cuts.set(key, c);
    }
    return c;
  }
  distance(p: THREE.Vector3) {
    const u = 0.5 - p.x / this.length, c = this.cut(u), y = p.y, z = Math.abs(p.z);
    let best = Infinity, inside = false;
    for (let i = 0; i < STEPS; i++) {
      const ay = c[i * 2], az = c[i * 2 + 1], by = c[i * 2 + 2], bz = c[i * 2 + 3], dy = by - ay, dz = bz - az;
      const t = clamp(((y - ay) * dy + (z - az) * dz) / Math.max(dy * dy + dz * dz, 1e-12)), ey = y - ay - dy * t, ez = z - az - dz * t;
      best = Math.min(best, ey * ey + ez * ez);
      if (y >= ay && y < by) inside = z < az + (dz * (y - ay)) / Math.max(dy, 1e-9);
    }
    const flat = Math.sqrt(best), over = Math.max(0.012 - u, u - this.shape.root, 0) * this.length;
    return over > 0 ? Math.hypot(inside ? 0 : flat, over) : inside ? -flat : flat;
  }
  /** Half height below and above the axis, and half width, in metres. */
  extent(u: number): [below: number, above: number, half: number] { const c = this.cut(u); let w = 0; for (let i = 1; i < c.length; i += 2) w = Math.max(w, c[i]); return [-c[0], c[STEPS * 2], w]; }
}

/** The palm as balls, for a right hand: x, y, z, radius. */
export const PALM = [[0.0318, -0.0328, -0.012, 0.0165], [0.0345, -0.03, 0.008, 0.018], [0.0315, -0.026, 0.026, 0.0165], [0.0265, -0.016, 0.042, 0.0145], [0.03, 0.0, 0.012, 0.0185], [0.029, 0.035, 0.03, 0.018], [0.03, 0.04, 0.005, 0.016]];
/** The point of the palm that is laid on a surface: at the roots of the fingers, so that a fish rests in their crook. */
const TOUCH = new THREE.Vector3(0.013, -0.04, 0.012);
export const palmPoint = (side: Side, out = new THREE.Vector3()) => { out.copy(TOUCH); if (side === 'left') out.x = -out.x; return out; };
/** Skin gives way a little. */
const PRESS = 0.0015;

/** Lay a hand flat on a surface, with the least turn from where it is. `hand` is in the space of the solid, and is changed. */
export function settle(solid: Solid, side: Side, hand: THREE.Matrix4) {
  const out = side === 'right' ? 1 : -1, p = palmPoint(side).applyMatrix4(hand), n = gradient(solid, p), at = p.clone().addScaledVector(n, -solid.distance(p));
  const q = new THREE.Quaternion().setFromRotationMatrix(hand), back = new THREE.Vector3(out, 0, 0).applyQuaternion(q);
  q.premultiply(new THREE.Quaternion().setFromUnitVectors(back, n));
  hand.compose(new THREE.Vector3(), q, ONE);
  hand.setPosition(at.sub(palmPoint(side).applyMatrix4(hand)));
  let gap = Infinity;
  for (const [x, y, z, r] of PALM) gap = Math.min(gap, solid.distance(p.set(x * out, y, z).applyMatrix4(hand)) - r);
  const e = hand.elements, move = -gap - PRESS;
  e[12] += n.x * move; e[13] += n.y * move; e[14] += n.z * move;
  return hand;
}

const THICK = [0.0098, 0.0085, 0.0072, 0.0058], THUMB_THICK = [0.0105, 0.0088, 0.0062];
/** How far each joint can bend, from open to closed. */
const OPEN: Bend = [-0.42, -0.12, -0.1], SHUT: Bend = [1.35, 1.8, 1.15];

/**
 * Close the fingers around a solid. `hand` is the matrix of the hand in the space of the solid.
 * `firm` limits how far they close where there is nothing to touch: 0 stays open, 1 makes a fist.
 */
export function grasp(bones: Skeleton, solid: Solid, hand: THREE.Matrix4, firm = 0.6): Pose {
  const m: THREE.Matrix4[] = [], a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  /** Room between the solid and the links from joint `from` on. */
  const room = (names: string[], bends: number[], from: number, thick: number[], size: number, swing = 0) => {
    bones.chain(names, bends, m, swing);
    let gap = Infinity;
    for (let i = from; i < names.length - 1; i++) {
      a.setFromMatrixPosition(m[i]).applyMatrix4(hand); b.setFromMatrixPosition(m[i + 1]).applyMatrix4(hand);
      for (const t of i === from ? [0.35, 0.7, 1] : [0.5, 1]) gap = Math.min(gap, solid.distance(c.lerpVectors(a, b, t)) - lerp(thick[i - 1], thick[i], t) * size);
    }
    return gap + PRESS;
  };
  /** The largest value in [lo, hi] that is reached without touching. */
  const until = (lo: number, hi: number, free: (x: number) => boolean) => {
    const N = 14; let last = lo;
    for (let i = 1; i <= N; i++) {
      const x = lerp(lo, hi, i / N);
      if (!free(x)) { let l = last, h = x; for (let k = 0; k < 4; k++) { const mid = (l + h) / 2; if (free(mid)) l = mid; else h = mid; } return l; }
      last = x;
    }
    return hi;
  };
  const fingers = FINGERS.map((names, f): Bend => {
    const size = f === 3 ? 0.86 : 1, bend: Bend = [...OPEN], loose = firm * (1 - 0.05 * (3 - f));
    // The whole finger closes a little at each joint while it comes in, as real ones do.
    for (let j = 0; j < 3; j++) {
      const hi = lerp(OPEN[j], SHUT[j], loose);
      const with_ = (x: number) => { const t: Bend = [...bend]; t[j] = x; return t; };
      bend[j] = until(OPEN[j], hi, (x) => room(names, [0, ...with_(x)], j + 1, THICK, size) > 0);
    }
    return bend;
  });
  const flex = (bend: Bend, swing: number, tight: number) => {
    for (const j of [1, 2]) { const t: Bend = [...bend]; bend[j] = until(bend[j], tight, (x) => { t[j] = x; return room(THUMB, t, j, THUMB_THICK, 1, swing) > 0; }); }
    return bend;
  };
  // The thumb faces the fingers where it can get around, and lies beside them where it cannot.
  const start: Bend = [0, -0.3, -0.2], open = 1.15, flat = -1;
  if (room(THUMB, start, 1, THUMB_THICK, 1, open) > 0) {
    const swing = -until(-open, -0.1, (x) => room(THUMB, start, 1, THUMB_THICK, 1, -x) > 0);
    return { fingers, swing, thumb: flex([...start], swing, lerp(0.1, 0.9, firm)) };
  }
  const swing = until(flat, 0.4, (x) => room(THUMB, start, 1, THUMB_THICK, 1, x) > 0);
  return { fingers, swing, thumb: flex([...start], swing, 0.2) };
}

/** How far each finger is from a solid, in metres: thumb, index, middle, ring, little finger. */
export function touching(bones: Skeleton, solid: Solid, hand: THREE.Matrix4, pose: Pose) {
  const at = new Map<string, THREE.Vector3>(), p = new THREE.Vector3();
  bones.pose(pose, (name, m) => { at.set(name, new THREE.Vector3().setFromMatrixPosition(m).applyMatrix4(hand)); });
  return [THUMB, ...FINGERS].map((names, f) => {
    const thick = f ? THICK : THUMB_THICK; let gap = Infinity;
    for (let i = 1; i < names.length - 1; i++) for (const t of i === 1 ? [0.35, 0.7, 1] : [0.5, 1]) gap = Math.min(gap, solid.distance(p.lerpVectors(at.get(names[i])!, at.get(names[i + 1])!, t)) - lerp(thick[i - 1], thick[i], t) * (f === 4 ? 0.86 : 1));
    return gap;
  });
}

/** Halfway between two poses. */
export function mixPose(a: Pose, b: Pose, t: number): Pose {
  const all = (p: Pose) => (Array.isArray(p.fingers[0]) ? (p.fingers as Bend[]) : [0, 1, 2, 3].map(() => p.fingers as Bend)), fa = all(a), fb = all(b), mix = (x: Bend, y: Bend) => x.map((v, i) => lerp(v, y[i], t)) as Bend;
  return { fingers: fa.map((f, i) => mix(f, fb[i])), thumb: mix(a.thumb, b.thumb), swing: lerp(a.swing ?? 0, b.swing ?? 0, t) };
}
