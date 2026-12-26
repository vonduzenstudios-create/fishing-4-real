import * as THREE from 'three';
import { clamp, damp, lerp, smoothstep } from '../core/math';
import type { Fish } from '../sim/fish';
import { freesRod, holdKind, type HoldKind } from '../sim/hold';
import type { FishModel } from './fishModel';
import { FishBody, grasp, palmPoint, settle, type Pose, type Side, type Skeleton } from './grip';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0), ONE = V(1, 1, 1);
/** The head of the fish is on the left of the angler. */
const LEFT = new THREE.Quaternion().setFromAxisAngle(UP, Math.PI);

/** A bigger step than this is the edge of a boat or a jetty. The end of a fish sticks out over it. */
const EDGE = 0.32;

/** The angler, as far as holding a fish goes. All in world space. */
export interface Angler {
  eye: THREE.Vector3; yaw: number; pitch: number;
  /** What carries the player around: things in the hands move with it. */
  rig: THREE.Object3D;
  /** The tracked hands in a headset: the free hand, then the rod hand. Null on the desktop. */
  real: [THREE.Object3D | null, THREE.Object3D | null] | null;
  /** The ground, the deck or the ice, also below the water. */
  stand(x: number, z: number): number;
  bed(x: number, z: number): number;
  hole: { x: number; z: number; y: number } | null;
}
export interface HoldEvents { drip(p: THREE.Vector3, spray: number): void; struggle(strength: number): void; splash(x: number, z: number, strength: number): void; touch(hand: 0 | 1): void }

interface Grip {
  side: Side; bones: Skeleton;
  on: boolean; weight: number; off: number;
  /** Place along the fish, and how the hand is turned, in the space of the fish. */
  u: number; turn: THREE.Quaternion;
  /** The hand in the space of the fish, in metres. */
  local: THREE.Matrix4; pose: Pose; solved: number;
  last: THREE.Quaternion;
}

/** A landed fish in the hands, from the water until it is let go or put away. */
export class Hold {
  readonly kind: HoldKind;
  readonly body: FishBody;
  /** The corner of the mouth, where the hook is. */
  readonly mouth = V();
  readonly pos = V(); readonly quat = new THREE.Quaternion();
  stage: 'fetch' | 'raise' | 'hold' | 'leave' = 'fetch';
  done = false;
  /** Seconds that the fish has been held down in the water. In a headset that lets it go. */
  dipped = 0;
  private lifted = false;
  private t = 0; private age = 0;
  private from = V(); private fromQ = new THREE.Quaternion();
  private low = V();
  private grips: [Grip, Grip];
  private roll = 0;
  private slack = { pos: V(), quat: new THREE.Quaternion(), set: false };
  private burst = 0; private next = 1.2; private wet = 1; private shed = 0;
  private bed: { at: THREE.Vector3; yaw: number; roll: number } | null = null;
  private exit: { how: 'keep' | 'release'; to: THREE.Vector3; time: number; dir: THREE.Vector3; swim: number } | null = null;
  private lastYaw: number | null = null; private lag = 0;

  constructor(readonly fish: Fish, readonly model: FishModel, bones: [Skeleton, Skeleton], a: Angler, private events: HoldEvents) {
    this.kind = holdKind(fish.species, fish.length, fish.weight);
    this.body = new FishBody(model.shape, fish.length);
    this.pos.copy(model.group.position); this.quat.copy(model.group.quaternion);
    this.from.copy(this.pos); this.fromQ.copy(this.quat);
    const grip = (i: 0 | 1): Grip => ({ side: bones[i].side, bones: bones[i], on: false, weight: 0, off: 1, u: 0.4, turn: new THREE.Quaternion(), local: new THREE.Matrix4(), pose: { fingers: [0, 0, 0], thumb: [0, 0, 0] }, solved: -1, last: new THREE.Quaternion() });
    this.grips = [grip(0), grip(1)];
    const f = this.forward(a);
    if (a.hole) this.low.set(a.hole.x, a.hole.y + 0.1, a.hole.z);
    else this.low.copy(a.eye).addScaledVector(f, 0.62).setY(Math.max(a.stand(a.eye.x + f.x * 0.62, a.eye.z + f.z * 0.62), 0) + 0.12);
    if (this.kind === 'ground') this.layDown(a, f);
    const S = this.body.shape, tail = S.root - 0.05;
    if (this.kind === 'palm') this.desk(0, 0.4, 90);
    else if (this.kind === 'one') this.desk(0, 0.47, -18);
    else if (this.kind === 'two') { this.desk(0, 0.35, -14); this.desk(1, tail, 20); }
    else {
      // Kneeling: one hand below the head, the other over the back or round the tail, as far as the arms reach.
      const flat = S.flat, uf = Math.max(0.36 - 0.24 / fish.length, S.gill * 0.75);
      this.desk(0, uf, flat ? 128 : 34, flat); this.desk(1, Math.min(0.36 + 0.3 / fish.length, tail), flat ? 128 : 138, true);
    }
  }
  /** The boat under the angler moved, and the fish with it. */
  carry(go: (p: THREE.Vector3) => void, turn: number) {
    if (this.stage === 'leave') return;
    const q = new THREE.Quaternion().setFromAxisAngle(UP, turn);
    go(this.pos); go(this.low); this.quat.premultiply(q); if (this.stage !== 'fetch') { go(this.from); this.fromQ.premultiply(q); }
    if (this.bed) { go(this.bed.at); this.bed.yaw += turn; }
    if (this.lastYaw !== null) this.lastYaw += turn;
  }
  /** The rod is out of the hand for now. */
  get twoHands() { return freesRod(this.kind); }
  private forward(a: Angler) { return V(-Math.sin(a.yaw), 0, -Math.cos(a.yaw)); }

  // --- Grips --------------------------------------------------------------------------------------------------------

  /** A grip for the desktop: `angle` goes from straight below (0) up the side of the angler (90) to the back (180). `over` lets the fingers point away over the back. */
  private desk(i: 0 | 1, u: number, angle: number, over = false) {
    const g = this.grips[i], p = (angle * Math.PI) / 180, k = g.side === 'right' ? 1 : -1, s = over ? -1 : 1;
    const x = V(0, -Math.cos(p), -Math.sin(p)).multiplyScalar(k), y = V(0, Math.sin(p) * s, -Math.cos(p) * s), z = x.clone().cross(y);
    g.turn.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
    if (this.bed) g.turn.premultiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), -this.bed.roll));
    g.u = u; this.seat(g);
  }
  /** Lay the hand on the fish at `u`, on the side where its palm points, and close the fingers. */
  private seat(g: Grip) {
    const palm = palmPoint(g.side), d = V(g.side === 'right' ? 1 : -1, 0, 0).applyQuaternion(g.turn).setX(0);
    if (d.lengthSq() < 0.05) d.set(0, -1, 0); d.normalize();
    // From just outside, so that the taper of the body does not carry the hand along it.
    const at = d.multiplyScalar(Math.max(...this.body.extent(g.u)) + 0.03).setX((0.5 - g.u) * this.fish.length);
    g.local.compose(at.clone().sub(palm.applyQuaternion(g.turn)), g.turn, ONE);
    settle(this.body, g.side, g.local);
    this.close(g);
  }
  private close(g: Grip) { g.pose = grasp(g.bones, this.body, g.local, this.kind === 'palm' ? 0.34 : 0.9); g.solved = g.u; }
  /** The palm on the fish, in the space of the fish. */
  private contact(g: Grip) { return palmPoint(g.side).applyMatrix4(g.local); }

  /** Where a hand should be drawn, and how much it belongs to the fish, 0..1. */
  hand(i: 0 | 1) {
    const g = this.grips[i];
    return { matrix: new THREE.Matrix4().compose(this.pos, this.quat, ONE).multiply(g.local), pose: g.pose, weight: smoothstep(0, 1, g.weight) };
  }

  // --- On the ground ------------------------------------------------------------------------------------------------

  /** Half of the space that the fish needs above the ground when it lies at an angle. */
  private rest(u: number, roll: number) { const [below, above, half] = this.body.extent(u), c = Math.cos(roll), h = c > 0 ? below : above; return Math.hypot(h * c, half * Math.sin(roll)); }
  private layDown(a: Angler, f: THREE.Vector3) {
    const flat = this.body.shape.flat, L = this.fish.length, roll = flat ? -Math.PI / 2 : 0, wide = flat ? this.body.extent(0.4)[0] : this.body.extent(0.4)[2];
    // The angler sits at the front half of the fish.
    const right = V(-f.z, 0, f.x), at = a.eye.clone().setY(0).addScaledVector(f, 0.56 + wide * (flat ? 0.75 : 1)).addScaledVector(right, 0.14 * L);
    if (a.hole) { const d = V(at.x - a.hole.x, 0, at.z - a.hole.z), l = d.length(); if (l < 0.45) at.addScaledVector(l > 0.01 ? d.multiplyScalar(1 / l) : f, 0.45 - l); }
    // On a boat or a jetty it lies along the boards, if across there is no room for it.
    const deck = a.stand(at.x, at.z), room = (turn: number) => { const e = right.clone().applyAxisAngle(UP, turn); let n = 0; for (let k = -4; k <= 4; k++) if (Math.abs(a.stand(at.x + e.x * k * L * 0.12, at.z + e.z * k * L * 0.12) - deck) < EDGE) n++; return n - Math.abs(turn) * 0.8; };
    const turn = [0, 0.35, -0.35, 0.7, -0.7].reduce((x, y) => (room(y) > room(x) ? y : x));
    this.bed = { at, yaw: a.yaw + turn, roll };
  }
  /** Lie on what is below, or float where that is under water. `lift` raises the places at u = 0.2 and 0.8. */
  private lie(a: Angler, lift: [number, number], pos: THREE.Vector3, quat: THREE.Quaternion, roll: number) {
    const b = this.bed!, L = this.fish.length, axis = V(-1, 0, 0).applyAxisAngle(UP, b.yaw), deck = a.stand(b.at.x, b.at.z); // to the head
    const need = (u: number) => { const x = b.at.x + axis.x * (0.5 - u) * L, z = b.at.z + axis.z * (0.5 - u) * L, there = a.stand(x, z), g = Math.abs(there - deck) < EDGE ? there : deck, y = g + this.rest(u, roll); return g >= 0 ? y : Math.max(y, -0.35 * this.rest(u, roll)); };
    const h = [need(0.2), need(0.5), need(0.8)], slope = clamp((h[0] - h[2]) / (0.6 * L), -0.3, 0.3);
    // A straight line that does not cut into anything.
    const base = Math.max(h[0] - slope * 0.3 * L, h[1], h[2] + slope * 0.3 * L);
    const y0 = base + slope * 0.3 * L + lift[0], y1 = base - slope * 0.3 * L + lift[1];
    pos.set(b.at.x, (y0 + y1) / 2, b.at.z);
    quat.setFromAxisAngle(UP, b.yaw).multiply(LEFT).multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), Math.atan2(y0 - y1, 0.6 * L))).multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), roll));
  }

  // --- In the hands -------------------------------------------------------------------------------------------------

  /** In front of the chest, broadside, a little below the eyes. */
  private present(a: Angler, pos: THREE.Vector3, quat: THREE.Quaternion) {
    const L = this.fish.length, time = this.age, look = new THREE.Euler(a.pitch * 0.5, a.yaw, 0, 'YXZ');
    const breath = Math.sin(time * 1.5) * 0.004;
    if (this.kind === 'ground') { this.lie(a, this.heft(), pos, quat, this.bed!.roll); return; }
    if (this.kind === 'palm') {
      pos.set(-0.075, -0.17 + breath, -0.36).applyEuler(look).add(a.eye);
      // On its side in the hand, back towards the angler, tipped up to be seen.
      const m = new THREE.Matrix4().makeBasis(V(-1, 0, 0), V(0, 0, 1), V(0, 1, 0));
      quat.setFromEuler(look).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0.62, 0.12, 0.1))).multiply(new THREE.Quaternion().setFromRotationMatrix(m));
      return;
    }
    const k = clamp((L - 0.2) / 0.9), two = this.kind === 'two';
    pos.set(two ? lerp(-0.06, 0.0, k) : -0.08, lerp(-0.125, -0.19, k) + breath, -lerp(0.4, 0.6, k)).applyEuler(look).add(a.eye);
    quat.setFromEuler(look).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0.16 + 0.02 * Math.sin(time * 1.1), 0.1 + this.lag, -0.09 + 0.012 * Math.sin(time * 0.8)))).multiply(LEFT);
  }
  /** How far a kneeling angler lifts the ends of a giant. */
  private heft(): [number, number] { const k = smoothstep(0, 1, this.stage === 'hold' ? this.t / 1.2 : 0), up = clamp(0.3 - this.fish.weight * 0.0017, 0.03, 0.26) * k * (1 + 0.05 * Math.sin(this.age * 1.5)); return this.body.shape.flat ? [0, 0] : [up, up * 0.25]; }

  /** Fish between tracked hands. Returns false when no hand holds it. */
  private follow(a: Angler, dt: number, pos: THREE.Vector3, quat: THREE.Quaternion) {
    const on = this.grips.map((g, i) => ({ g, o: a.real![i] })).filter((x) => x.g.on && x.o).sort((p, q) => p.g.u - q.g.u) as { g: Grip; o: THREE.Object3D }[];
    if (!on.length) return false;
    const palm = ({ g, o }: { g: Grip; o: THREE.Object3D }) => palmPoint(g.side).applyMatrix4(o.matrixWorld), L = this.fish.length;
    if (on.length === 1) {
      const { g, o } = on[0], inv = g.local.clone().invert(), m = o.matrixWorld.clone().multiply(inv), s = V();
      m.decompose(pos, quat, s);
      // A heavy fish that is not held in its middle swings down.
      const hold = palm(on[0]), mid = V((0.5 - 0.42) * L, 0, 0).applyMatrix4(m).sub(hold), torque = this.fish.weight * 9.8 * Math.hypot(mid.x, mid.z), k = smoothstep(1.2, 5, torque);
      if (k > 0) { const q = new THREE.Quaternion().slerp(new THREE.Quaternion().setFromUnitVectors(mid.normalize(), V(0, -1, 0)), k); quat.premultiply(q); pos.sub(hold).applyQuaternion(q).add(hold); }
      g.last.setFromRotationMatrix(o.matrixWorld);
      return true;
    }
    const [f, r] = on, pf = palm(f), pr = palm(r), axis = pf.clone().sub(pr), gap = axis.length();
    // Hands that are almost together do not say much about the direction.
    axis.addScaledVector(V(-1, 0, 0).applyQuaternion(a.rig.getWorldQuaternion(new THREE.Quaternion())), 0.12 * smoothstep(0.2, 0.05, gap)).normalize();
    // The front hand slides along the belly.
    const u = clamp(r.g.u - gap / L, this.body.shape.gill * 0.8, r.g.u - 0.14);
    f.g.u += (u - f.g.u) * damp(14, dt);
    if (Math.abs(f.g.u - f.g.solved) * L > 0.006) this.seat(f.g);
    // Both hands turn it over.
    for (const x of on) { const q = new THREE.Quaternion().setFromRotationMatrix(x.o.matrixWorld), d = q.clone().multiply(x.g.last.clone().invert()); if (d.w < 0) d.set(-d.x, -d.y, -d.z, -d.w); this.roll += V(d.x, d.y, d.z).dot(axis); x.g.last.copy(q); }
    this.roll = clamp(this.roll, -1.5, 1.5);
    const up = UP.clone().addScaledVector(axis, -axis.y); if (up.lengthSq() < 0.02) up.copy(a.eye).sub(pr).addScaledVector(axis, -a.eye.clone().sub(pr).dot(axis));
    up.normalize().applyAxisAngle(axis, this.roll);
    quat.setFromRotationMatrix(new THREE.Matrix4().makeBasis(axis, up, axis.clone().cross(up)));
    const cf = this.contact(f.g), cr = this.contact(r.g), line = cf.clone().sub(cr).applyQuaternion(quat).normalize(), want = pf.clone().sub(pr);
    if (gap > 0.08) quat.premultiply(new THREE.Quaternion().setFromUnitVectors(line, want.normalize()));
    pos.copy(pf).add(pr).multiplyScalar(0.5).sub(cf.add(cr).multiplyScalar(0.5).applyQuaternion(quat));
    return true;
  }

  /** In a headset hands take hold where they touch the fish, and let go when they are pulled away. */
  private reach(a: Angler, dt: number) {
    const F = new THREE.Matrix4().compose(this.pos, this.quat, ONE), inv = F.clone().invert(), others = this.grips.filter((g) => g.on).length;
    this.grips.forEach((g, i) => {
      const o = a.real![i];
      if (i === 1 && !this.twoHands) return;
      if (!o) { g.on = false; return; }
      const palm = palmPoint(g.side).applyMatrix4(o.matrixWorld);
      g.off += dt;
      if (g.on) {
        const away = palm.distanceTo(this.contact(g).applyMatrix4(F));
        if (away > (this.kind === 'ground' ? 0.16 : 0.2) && (this.kind === 'ground' || others > 1)) { g.on = false; g.off = 0; }
      } else if (g.off > 0.35) {
        const p = palm.applyMatrix4(inv), u = 0.5 - p.x / this.fish.length;
        if (this.body.distance(p) < (this.kind === 'ground' ? 0.06 : 0.045) && u > 0.05 && u < this.body.shape.root + 0.01 && !this.grips.some((h) => h !== g && h.on && Math.abs(h.u - u) * this.fish.length < 0.09)) {
          g.on = true; g.u = u; g.local.multiplyMatrices(inv, o.matrixWorld);
          settle(this.body, g.side, g.local); g.turn.setFromRotationMatrix(g.local); this.close(g);
          g.last.setFromRotationMatrix(o.matrixWorld); this.events.touch(i as 0 | 1);
        }
      }
    });
  }
  /** What tracked hands do to a fish that lies on the ground: they can lift it a bit, less the heavier it is. */
  private heave(a: Angler): [number, number] {
    const F = new THREE.Matrix4(), p = V(), q = new THREE.Quaternion(), most = clamp(1.15 - this.fish.weight / 75, 0.08, 1);
    this.lie(a, [0, 0], p, q, this.bed!.roll); F.compose(p, q, ONE);
    const pulls = this.grips.flatMap((g, i) => {
      const o = a.real![i]; if (!g.on || !o) return [];
      // Only a hand that is below can lift.
      const out = V(g.side === 'right' ? 1 : -1, 0, 0).applyMatrix4(new THREE.Matrix4().extractRotation(F.clone().multiply(g.local)));
      return [{ u: g.u, y: clamp(palmPoint(g.side).applyMatrix4(o.matrixWorld).y - this.contact(g).applyMatrix4(F).y, 0, most) * smoothstep(0.5, 0.1, out.y) }];
    }).sort((x, y) => x.u - y.u);
    if (!pulls.length) return [0, 0];
    let at: (u: number) => number;
    if (pulls.length === 1) { const { u, y } = pulls[0], end = u < 0.5 ? 0.9 : 0.1; at = (x) => (y * (x - end)) / (u - end); }
    else { const [f, r] = pulls, k = (r.y - f.y) / Math.max(r.u - f.u, 0.1); at = (x) => f.y + (x - f.u) * k; }
    return [Math.max(0, at(0.2)), Math.max(0, at(0.8))];
  }

  // --- Every frame --------------------------------------------------------------------------------------------------

  update(dt: number, a: Angler) {
    this.t += dt; this.age += dt;
    const vr = !!a.real, { pos, quat } = this;
    if (this.lastYaw !== null) this.lag += (clamp((a.yaw - this.lastYaw) / dt, -4, 4) * -0.045 * clamp(0.4 + this.fish.weight / 6) - this.lag) * damp(7, dt);
    this.lastYaw = a.yaw;
    this.live(dt);
    if (this.stage === 'leave') { this.depart(dt, a); return this.show(); }

    if (this.stage === 'fetch') {
      // Along the water to the feet, or up through the hole.
      const time = clamp(this.from.distanceTo(this.low) * 0.2, 0.25, 0.6), k = smoothstep(0, 1, this.t / time);
      pos.lerpVectors(this.from, this.low, k);
      if (a.hole) pos.y = lerp(this.from.y, this.low.y, Math.min(1, this.t / time)); else if (this.kind !== 'ground') pos.y -= 0.1 * k;
      const q = new THREE.Quaternion().setFromAxisAngle(UP, a.yaw).multiply(LEFT);
      if (!a.hole) quat.slerpQuaternions(this.fromQ, q, k);
      if (this.t >= time) { this.stage = 'raise'; this.t = 0; this.from.copy(pos); this.fromQ.copy(quat); if (vr) this.grab(a); this.events.drip(pos, 1); }
      return this.show();
    }
    const goal = V(), turn = new THREE.Quaternion();
    if (!vr) this.present(a, goal, turn);
    else if (this.kind === 'ground') {
      if (this.stage === 'hold') this.reach(a, dt);
      // Hands on its back roll it upright. Nobody there: it falls onto its side, back towards the angler.
      const b = this.bed!, held = this.grips.map((g, i) => ({ g, o: a.real![i] })).filter((x) => x.g.on && x.o);
      if (!this.body.shape.flat) {
        if (!held.length) b.roll += (-1.15 - b.roll) * damp(3, dt);
        else {
          const inv = quat.clone().invert(); let off = 0;
          for (const { g, o } of held) { const c = this.contact(g), p = palmPoint(g.side).applyMatrix4(o!.matrixWorld).sub(pos).applyQuaternion(inv); off += Math.atan2(c.y * p.z - c.z * p.y, c.y * p.y + c.z * p.z) / held.length; }
          b.roll = clamp(b.roll + clamp(off, -0.6, 0.6) * damp(9, dt), -1.4, 0.25);
        }
      }
      this.lie(a, this.heave(a), goal, turn, b.roll);
    } else {
      if (this.stage === 'hold') this.reach(a, dt);
      if (!this.follow(a, dt, goal, turn)) { goal.copy(pos); turn.copy(quat); }
    }
    if (this.stage === 'raise') {
      const time = this.kind === 'ground' ? 0.7 : 0.55, k = smoothstep(0, 1, this.t / time);
      pos.lerpVectors(this.from, goal, k); pos.y += Math.sin(Math.PI * k) * (this.kind === 'ground' ? 0.12 : 0);
      quat.slerpQuaternions(this.fromQ, turn, smoothstep(0, 1, this.t / (time * 0.9)));
      // On the desktop the hands come up with the fish. In a headset the fish comes to the hands.
      this.grips.forEach((g, i) => { if (!vr && (i === 0 || this.twoHands)) g.on = true; });
      if (this.t >= time) { this.stage = 'hold'; this.t = 0; this.slack.set = false; }
    } else this.weigh(dt, a, goal, turn);
    const fast = vr ? 16 : this.kind === 'ground' ? 5 : 9;
    for (const g of this.grips) g.weight = clamp(g.weight + (g.on && (this.stage === 'hold' || !vr || this.t > 0.3) ? 1 : -1) * dt * fast * 0.6);
    if (pos.y > 0.35) this.lifted = true;
    this.dipped = vr && this.lifted && this.kind !== 'ground' && pos.y < -0.04 ? this.dipped + dt : 0;
    this.show();
  }
  /** At the start in a headset: both hands take their places, turned the way they are. */
  private grab(a: Angler) {
    if (this.kind === 'ground') { this.bed!.roll = this.body.shape.flat ? -Math.PI / 2 : -1.15; return; }
    const [off, rod] = this.grips, L = this.fish.length, tail = this.body.shape.root - 0.05, two = this.twoHands && !!a.real![1] && !!a.real![0];
    if (!a.real![0]) return;
    if (!two) {
      // It lies along the fist, head at the thumb, belly in the palm.
      this.desk(0, this.kind === 'palm' ? 0.4 : 0.47, this.kind === 'palm' ? 90 : 25); off.on = true; off.last.setFromRotationMatrix(a.real![0]!.matrixWorld);
      return;
    }
    const pf = palmPoint(off.side).applyMatrix4(a.real![0]!.matrixWorld), pr = palmPoint(rod.side).applyMatrix4(a.real![1]!.matrixWorld), x = pf.clone().sub(pr);
    if (x.length() < 0.1) x.set(-1, 0, 0).applyAxisAngle(UP, a.yaw); x.normalize();
    const up = UP.clone().addScaledVector(x, -x.y).normalize(), q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, up, x.clone().cross(up))).invert();
    [off, rod].forEach((g, i) => {
      g.last.setFromRotationMatrix(a.real![i]!.matrixWorld); g.turn.copy(q).multiply(g.last);
      g.u = i ? tail : clamp(tail - pf.distanceTo(pr) / L, this.body.shape.gill * 0.8, tail - 0.14); g.on = true; this.seat(g);
    });
  }
  /** Heavy things follow the hands late. The lag is kept in the space of the rig, so that walking and turning do not smear it. */
  private weigh(dt: number, a: Angler, goal: THREE.Vector3, turn: THREE.Quaternion) {
    const s = this.slack, still = this.kind === 'ground', m = still ? new THREE.Matrix4() : a.rig.matrixWorld, inv = m.clone().invert(), rq = new THREE.Quaternion().setFromRotationMatrix(m), back = rq.clone().invert();
    const p = goal.clone().applyMatrix4(inv), q = back.clone().multiply(turn);
    if (!s.set) { s.pos.copy(this.pos).applyMatrix4(inv); s.quat.copy(back).multiply(this.quat); s.set = true; }
    const k = damp(a.real ? lerp(30, 11, clamp(this.fish.weight / 18)) * (still ? 0.5 : 1) : 12, dt);
    s.pos.lerp(p, k); s.quat.slerp(q, k);
    this.pos.copy(s.pos).applyMatrix4(m); this.quat.copy(rq).multiply(s.quat);
    const b = this.burst;
    if (b > 0.01) { const w = this.fish.beat; this.pos.y += Math.sin(w * 0.9) * 0.006 * b; this.quat.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.sin(w * 0.7) * 0.07 * b, Math.sin(w) * 0.045 * b, 0))); }
  }
  /** It still has some fight in it, and it drips. */
  private live(dt: number) {
    const f = this.fish, calm = this.stage === 'hold';
    if ((this.next -= dt) < 0 && calm) {
      const s = (0.45 + Math.random() * 0.55) * lerp(1, 0.45, clamp(this.age / 25));
      this.burst = s; this.next = 1.8 + Math.random() * 5 + this.age * 0.12; this.events.struggle(s); this.wet = Math.min(1, this.wet + 0.1);
      this.events.drip(this.pos, s * this.wet);
    }
    this.burst *= 1 - damp(this.burst > 0.25 ? 1.3 : 4, dt);
    f.beat += dt * (3.2 + 17 * this.burst); f.effort = 0.06 + 0.75 * this.burst;
    if (this.stage === 'leave') return;
    this.wet *= 1 - 0.09 * dt;
    if (calm && (this.shed -= dt) < 0) {
      this.shed = 0.05 / Math.max(this.wet, 0.05) ** 1.5;
      const u = 0.15 + Math.random() * 0.8; if (this.pos.y > 0.1) this.events.drip(V(0.5 - u, 0, 0).multiplyScalar(f.length).setY(-this.body.extent(u)[0]).applyQuaternion(this.quat).add(this.pos), 0);
    }
  }
  private show() {
    const { group } = this.model, S = this.body.shape, L = this.fish.length, on = this.grips.filter((g) => g.on || g.weight > 0.3).map((g) => clamp(g.u, 0, 1)).sort();
    group.position.copy(this.pos); group.quaternion.copy(this.quat); group.scale.setScalar(L);
    if (this.stage !== 'leave' || !this.exit!.swim) this.model.held = { at: [on[0] ?? 0.42, on[1] ?? on[0] ?? 0.42], sag: this.kind === 'ground' ? 0 : lerp(0.36, 0.05, S.swim.stiff) * smoothstep(0.15, 0.9, L) };
    this.model.pose(this.fish.beat, this.fish.effort);
    const u = S.mouth * 0.92;
    S.point(u, S.mouthV(u), -1, this.mouth).multiplyScalar(L).applyQuaternion(this.quat).add(this.pos);
  }

  // --- The end ------------------------------------------------------------------------------------------------------

  /** Put it in the net, or give it back to the water. */
  leave(how: 'keep' | 'release', a: Angler) {
    const f = this.forward(a), to = V(), dir = f.clone();
    if (how === 'keep') to.copy(a.eye).addScaledVector(V(f.z, 0, -f.x), 0.3).addScaledVector(f, this.kind === 'ground' ? -0.9 : -0.1).add(V(0, -1.15 - this.fish.length * 0.3, 0));
    else if (a.hole) to.set(a.hole.x, -0.3, a.hole.z);
    else {
      // The nearest water that is deep enough, best straight ahead.
      let best = Infinity;
      to.copy(a.eye).addScaledVector(f, 1.6).setY(-0.1);
      for (let d = 0.5; d < 14; d += d < 5 ? 0.35 : 0.9) for (let k = -4; k <= 4; k++) {
        const e = f.clone().applyAxisAngle(UP, k * 0.38), x = a.eye.x + e.x * d, z = a.eye.z + e.z * d, cost = d + Math.abs(k) * 0.3;
        if (cost < best && a.stand(x, z) < -0.18 - this.body.extent(0.4)[0]) { best = cost; to.set(x, -0.06, z); }
      }
      // Off to where it is deepest.
      let deep = Infinity;
      for (let k = 0; k < 12; k++) { const e = f.clone().applyAxisAngle(UP, k * 0.5236), y = Math.max(a.bed(to.x + e.x * 2.5, to.z + e.z * 2.5), -3) - e.dot(f) * 0.5; if (y < deep) { deep = y; dir.copy(e); } }
    }
    this.exit = { how, to, time: how === 'keep' ? 0.5 : clamp(0.35 + this.pos.distanceTo(to) * 0.25, 0.4, 2), dir, swim: 0 };
    this.stage = 'leave'; this.t = 0; this.from.copy(this.pos); this.fromQ.copy(this.quat);
  }
  private depart(dt: number, a: Angler) {
    const x = this.exit!, { pos, quat } = this;
    for (const g of this.grips) { if (this.t > x.time * (g === this.grips[0] ? 0.55 : 0) || pos.distanceTo(this.from) > 0.3) g.on = false; g.weight = clamp(g.weight - (g.on ? 0 : dt * 5)); }
    if (!x.swim) {
      const k = clamp(this.t / x.time), s = k * k * (1.6 - 0.6 * k);
      pos.lerpVectors(this.from, x.to, s); if (x.how === 'release' && !a.hole) {
        // A giant slides down the bank on its belly. Smaller fish are let down, but never through the bank.
        const bank = a.stand(pos.x, pos.z) + this.body.extent(0.4)[0] * 0.85, down = lerp(this.from.y, x.to.y, s * s);
        pos.y = this.kind === 'ground' ? lerp(this.from.y, Math.max(bank, x.to.y), smoothstep(0, 0.3, k)) : Math.max(down, bank);
      }
      const down = new THREE.Quaternion().setFromAxisAngle(UP, Math.atan2(-x.dir.z, x.dir.x)).multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), a.hole ? -1.35 : -0.25));
      if (x.how === 'release') quat.slerpQuaternions(this.fromQ, down, smoothstep(0.1, 1, k));
      if (k < 1) return;
      if (x.how === 'keep') { this.done = true; return; }
      this.events.splash(pos.x, pos.z, clamp(0.12 + this.fish.weight * 0.02, 0.12, 0.6));
      x.swim = 1e-3; this.t = 0; this.model.held = null; this.burst = 0.9;
      return;
    }
    // A kick of the tail, and it is gone.
    x.swim += dt;
    const L = this.fish.length, v = (0.35 + 1.5 * smoothstep(0.1, 0.7, x.swim)) * Math.sqrt(0.4 + L), low = Math.max(a.bed(pos.x, pos.z) + this.body.extent(0.4)[0] + 0.03, -2.5);
    this.burst = Math.max(this.burst, 0.55);
    pos.addScaledVector(x.dir, (a.hole ? 0.15 : 1) * v * dt);
    pos.y += (Math.max(low, a.hole ? -2.5 : -0.25 - x.swim * 0.4) - pos.y) * damp(a.hole ? 1.6 : 2.2, dt);
    quat.slerp(new THREE.Quaternion().setFromAxisAngle(UP, Math.atan2(-x.dir.z, x.dir.x)), damp(a.hole ? 0.3 : 3, dt));
    if (x.swim > 3.5) this.done = true;
  }
}
