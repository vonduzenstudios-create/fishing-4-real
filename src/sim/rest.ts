import { Vector3 } from 'three';
import type { FloatRigDef } from '../content/types';
import type { EventBus } from '../core/events';
import { clamp, type Rng } from '../core/math';
import type { Presentation } from './appeal';
import type { Fish } from './fish';
import { biteOff } from './rig';
import type { Tether, World } from './tether';
import type { Loadout } from './types';

/** Rods that can stand on the bank while another one is in the hand. */
export const STANDS = 2;
/** The butt of a rod on its stand, metres above the ground, and how steeply it points up. */
export const BUTT = 0.42, SLOPE = 0.42;

/** What a float or bottom rig looks like to a fish. Bait is judged on its scent, so its speed only spoils it. */
export function baitOffer(t: FloatRigDef, speed: number, hook: Vector3, ground: number, lineVisibility: number): Presentation {
  return { kind: t.kind, size: t.size, flash: 0.3, speed, liveliness: 0, column: clamp(hook.y / Math.min(ground, -0.05)), isBait: true, lineVisibility };
}

/**
 * A rod on a stand, with its line in the water. It has physics of its own, so the tip nods at a nibble, and a fish that hooks itself pulls
 * line off the reel until someone takes the rod.
 */
export class Rest {
  readonly hook = new Vector3();
  /** Has the bait and is not hooked. */
  biter: Fish | null = null;
  hooked: Fish | null = null;
  /** Seconds left before a fish that holds the bait lets go, or hooks itself. */
  left = 0;
  private speed = 0; private flow = new Vector3(); private last = new Vector3(); private force = new Vector3();

  constructor(readonly rig: number, readonly tether: Tether, readonly terminal: FloatRigDef, readonly loadout: Loadout, readonly wire: boolean, public wear: number, readonly at: Vector3, private world: World, private r: Rng, private bus: EventBus) {
    this.place(at);
    this.point();
    this.last.copy(this.hook);
  }
  get fish() { return this.hooked ?? this.biter; }
  /** Stand it at a place, pointing at where the line goes. */
  private place(at: Vector3) {
    const t = this.tether, to = new Vector3().subVectors(t.pos, at).setY(0).normalize();
    t.base.set(at.x, at.y + BUTT, at.z); t.axis.copy(to).multiplyScalar(Math.cos(SLOPE)).setY(Math.sin(SLOPE)).normalize();
    t.tip.copy(t.base).addScaledVector(t.axis, t.rod.length); t.tipVel.set(0, 0, 0);
    t.reeling = 0; t.bail = false; t.lineOut = t.reach + 0.05;
  }
  private point() {
    const { pos } = this.tether;
    this.hook.copy(pos);
    if (!this.hooked) this.hook.y = Math.max(pos.y - this.terminal.leader, this.world.ground(pos.x, pos.z) + 0.03);
  }

  /** What the fish see of it, or null when the bait lies on land or is taken. */
  get offer(): Presentation | null {
    const g = this.world.ground(this.hook.x, this.hook.z);
    return this.fish || g > -0.1 ? null : baitOffer(this.terminal, this.speed, this.hook, g, this.tether.line.visibility);
  }
  /** A fish has taken the bait. */
  bite(f: Fish) { this.biter = f; this.left = f.keepTime(true) * 1.3; this.bus.emit('alarm', { rig: this.rig, state: 'bite' }); }

  update(dt: number) {
    const t = this.tether, { world } = this;
    if (this.hooked) {
      const f = this.hooked, off = f.fight(dt, world, this.at, t.tension, t.slack, this.force, t.tip);
      t.body.force.copy(this.force);
      // The drag gives line, so nothing breaks. An empty spool or teeth end it.
      if (off || t.tension > t.line.strength || (f.species.teeth && this.r() < biteOff(f.species, this.wire, t.line) * dt)) return this.lose('It got off the hook');
    } else if (this.biter) t.body.force.copy(this.biter.tug(dt, this.force));
    t.update(dt, world);
    if (this.hooked) { this.hooked.pos.copy(t.pos).addScaledVector(this.hooked.dir, -this.hooked.length * 0.48); this.hooked.vel.copy(t.vel); }
    this.point();
    const still = this.terminal.rig === 'bottom' && t.onGround ? this.flow.set(0, 0, 0) : world.flow(this.hook.x, this.hook.z, this.flow);
    this.speed += (this.last.distanceTo(this.hook) / Math.max(dt, 1e-3) - (this.terminal.rig === 'bottom' ? 0 : still.length()) - this.speed) * clamp(dt * 1.4);
    this.speed = Math.max(0, this.speed); this.last.copy(this.hook);
    const b = this.biter;
    if (!b) return;
    b.pos.copy(this.hook).addScaledVector(b.dir, -b.length * 0.46);
    if ((this.left -= dt) > 0) return;
    // Nobody came. The weight of the sinker hooks most fish by itself, a float only some.
    if (this.r() < (this.terminal.rig === 'bottom' ? 0.75 : 0.45)) this.set(b, 0.4 + 0.25 * this.r());
    else this.lose('It let go of the bait');
  }
  /** The fish is on. */
  set(f: Fish, quality: number) {
    const t = this.tether;
    this.biter = null; this.hooked = f; f.state = 'hooked'; f.hookQuality = quality;
    t.pos.copy(this.hook); t.lineOut = Math.min(t.lineOut + 0.2, t.reach + 0.1); t.body = f.body(new Vector3());
    this.bus.emit('alarm', { rig: this.rig, state: 'run' });
  }
  private lose(text: string) {
    const f = this.fish!, t = this.tether;
    f.state = 'flee'; f.timer = 3; f.wary = 40; f.pos.y = Math.min(f.pos.y, -0.2);
    this.biter = this.hooked = null;
    t.body = this.bare();
    this.bus.emit('alarm', { rig: this.rig, state: 'gone' });
    this.bus.emit('message', { text: `Rod ${this.rig + 1}: ${text.toLowerCase()}` });
  }
  private bare() { const m = this.terminal; return { mass: m.mass, sink: m.rig === 'bottom' ? m.sink ?? 1.4 : -0.5, dive: 0, force: new Vector3(), waterDrag: null }; }
}
