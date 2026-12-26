import { Vector3 } from 'three';
import type { FloatRigDef, GroundbaitDef, LegendDef, LocationDef, LureDef, SpeciesDef } from '../content/types';
import { clamp, damp, rng, type Rng } from '../core/math';
import type { EventBus } from '../core/events';
import { activityAt, comfort, lengthOf, rollWeight, tierOf, type Conditions, type Presentation } from './appeal';
import { eagerness, FEED_FAR, FEEDS, feedTaste, type Feed } from './feed';
import { Fish } from './fish';
import type { IceSheet } from './ice';
import { Rest, STANDS } from './rest';
import { biteOff, hookHold, rigOf, safeDrag } from './rig';
import { Technique } from './technique';
import { Tether, castSpeed, type EndBody, type World } from './tether';
import type { CatchRecord, Loadout, Loads } from './types';

export type Phase = 'ready' | 'flying' | 'fishing' | 'fight' | 'landed';

/** What the player does this frame. Desktop, touch and VR controls all fill in the same structure. */
export interface AnglerInput {
  rodBase: Vector3;
  rodAxis: Vector3;
  /** Turns of the reel handle per second. */
  reel: number;
  /** Set for one frame to let the lure go. `speed` null = use the real speed of the rod tip (VR). */
  release: { direction: Vector3; power: number; /** Let go at the top of the swing: a little further, and a softer landing. */ clean?: boolean } | { velocity: Vector3 } | null;
  /** Brake the line with a finger while the lure flies, to drop it short and softly. */
  brake?: boolean;
  /** Ask to land the fish, or to put a landed fish away. */
  action: 'land' | 'keep' | 'release' | null;
  angler: Vector3;
  /** On the ice: let line run out while this is set. */
  pay?: boolean;
  /** On the ice: drill at this spot while it is set. */
  drill?: Vector3 | null;
  /** A boat pulls the line along, at this speed in m/s, while the rod stands in its holder. */
  trolling?: number;
}

/** How readily each kind of lure catches on the bottom. */
const GRIPS: Record<LureDef['look'], number> = { spinner: 1, spoon: 1, crankbait: 0.8, jig: 0.6, soft: 0.25, popper: 0, frog: 0 };
export const LEADER = 0.75;
/** Line below the tip of a short ice rod while it is not in use. */
const ICE_LEADER = 0.4;
/** Metres of ice per second for a power auger. */
const AUGER_SPEED = 0.17;
/** Loose line that a strike takes up, metres: about as far as the tip of the rod moves back. */
export const REACH_BACK = 2;
/** How far the tip of the rod may be from the middle of a hole to drop a line into it. */
export const HOLE_REACH = 0.6;

/** A clean cast flies this much faster. */
export const CLEAN = 1.06;
/** After this many seconds without a bite, fish that like the bait begin to come by, one every few seconds. */
const PATIENCE = 25, VISITS = 12;

/** The rules of fishing. No rendering, no DOM: the whole core loop can run in a test. */
export class Session {
  phase: Phase = 'ready';
  readonly fish: Fish[] = [];
  tether: Tether;
  /** Rods that fish by themselves on the bank. */
  readonly rests: Rest[] = [];
  /** Groundbait in the water. */
  readonly feeds: Feed[] = [];
  /** Where the lure hangs on the bottom, or null. */
  snag: Vector3 | null = null;
  /** How readily this place holds a lure, 1 = gravel and stones. */
  snags = 1;
  /** The legendary fish of the place, while it is here. */
  legend: { def: LegendDef; fish: Fish } | null = null;
  private worry = 0; private strain = 0; private towed = 0;
  /** Seconds until the next fish comes to the groundbait. */
  private lure = 5;
  terminal: LureDef | FloatRigDef;
  loadout: Loadout;
  hooked: Fish | null = null;
  /** The fish that holds the bait but is not hooked yet. */
  biter: Fish | null = null;
  lastCatch: CatchRecord | null = null;
  /** Wear of the line, 0 new .. 1 gone. */
  wear = 0;
  readonly hook = new Vector3();
  /** What the player does with the lure, and how well. */
  readonly technique = new Technique();
  /** Where the mouth of a landed fish is, once someone holds it. The line follows it. */
  held: Vector3 | null = null;
  conditions: Conditions = { hour: 9, waterTemp: 10, pressure: 0, bite: 1, clarity: 0.8, light: 1 };
  private r: Rng;
  private force = new Vector3();
  private strikeTime = 0; private strikeSpan = 1;
  /** The player struck with a slack line. */
  private loose = false;
  /** The last cast was let go at the right moment. */
  private clean = false;
  /** What stood on the dial when the fish took the lure, and how the strike went. */
  private feat = { dots: 0, name: '', strike: 0 };
  private thrash = 0;
  private speed = 0;
  private speedVar = 0;
  private prevAxis = new Vector3(0, 1, 0);
  /** Seconds that the bait has been in the water without a bite. */
  private quiet = 0;
  /** Where the last cast came down. */
  private fell = new Vector3();
  private overload = 0;
  private clicks = 0;
  private nibble = 0;
  /** The hole that is being made: where, and how deep it is so far in metres. */
  boring: { x: number; z: number; depth: number } | null = null;
  private refused = false;
  /** The lure is on its way down and stops at the bed. */
  private sinking = false;
  private rubbed = false;
  private wire = false;

  constructor(readonly world: World, private location: LocationDef, private species: Map<string, SpeciesDef>, private bus: EventBus, loadout: Loadout, seed = 7) {
    this.r = rng(seed);
    this.loadout = loadout;
    const rig = rigOf(loadout);
    this.terminal = rig.terminal; this.wire = rig.wire;
    this.tether = new Tether(rig.rod, rig.reel, rig.line);
    this.tether.drag = safeDrag(rig);
    this.tether.body = this.lureBody();
    this.populate();
  }

  equip(l: Loadout) {
    if (this.phase !== 'ready') return false;
    if (l.line !== this.loadout.line) this.wear = 0;
    const old = this.loadout, rig = this.take(l);
    Object.assign(this.tether, { rod: rig.rod, reel: rig.reel, line: rig.line });
    if (l.rod !== old.rod || l.reel !== old.reel || l.line !== old.line || l.leader !== old.leader) this.tether.drag = safeDrag(rig);
    this.tether.body = this.lureBody();
    this.tether.reset(this.leader);
    return true;
  }

  private take(l: Loadout) {
    const rig = rigOf(l);
    this.loadout = { ...l }; this.terminal = rig.terminal; this.wire = rig.wire;
    return rig;
  }

  // --- Rods on stands -----------------------------------------------------------------------------------------------

  /** Why the rod in the hand cannot go on a stand, or null. */
  whyNotRest(): string | null {
    if (this.world.ice) return 'One rod is enough on the ice';
    if (this.rests.length >= STANDS) return `You have ${STANDS} stands, and both hold a rod`;
    if (this.terminal.type !== 'floatRig') return 'A lure needs your hand. Only a float or a bottom rig can fish by itself';
    if (this.phase !== 'fishing' || this.world.ground(this.tether.pos.x, this.tether.pos.z) > -0.1) return 'Cast out first. Then the rod can go on its stand';
    return this.biter ? 'A fish has the bait. Strike!' : null;
  }
  /** Put the rod down at a place and take another one. `rig` is the number of the rod that is put down. */
  rest(rig: number, at: Vector3, next: Loadout): Rest | null {
    if (this.whyNotRest() || this.terminal.type !== 'floatRig') return null;
    const down = this.down(rig, at), t = this.tether;
    const r = this.take(next);
    this.tether = new Tether(r.rod, r.reel, r.line);
    this.tether.base.copy(t.base); this.tether.axis.copy(this.prevAxis);
    this.tether.drag = safeDrag(r); this.tether.body = this.lureBody(); this.tether.reset(this.leader);
    this.wear = 0; this.phase = 'ready';
    return down;
  }
  private down(rig: number, at: Vector3) {
    const r = new Rest(rig, this.tether, this.terminal as FloatRigDef, this.loadout, this.wire, this.wear, at.clone(), this.world, this.r, this.bus);
    this.rests.push(r);
    return r;
  }
  /**
   * Take a rod from its stand. A bait that is still out changes places with it: `rig` is the number of the rod in the hand. Returns the rod
   * that went on the stand, if any, or why it does not work.
   */
  pickUp(r: Rest, rig: number): { down: Rest | null } | string {
    const busy = this.phase !== 'ready', swap = this.phase === 'fishing' && this.terminal.type === 'floatRig' && !this.biter;
    if (busy && !swap) return this.phase === 'fight' ? 'Land this fish first' : 'Reel in first';
    this.rests.splice(this.rests.indexOf(r), 1);
    const hand = this.tether, down = swap ? this.down(rig, r.at) : null, t = (this.tether = r.tether);
    // Into the hand with it, before the physics can see how far that was.
    t.base.copy(hand.base); t.axis.copy(this.prevAxis); t.tip.copy(t.base).addScaledVector(t.axis, t.rod.length); t.tipVel.set(0, 0, 0); t.lineOut = Math.max(t.lineOut, t.reach + (r.fish ? 0 : 0.05));
    this.loadout = r.loadout; this.terminal = r.terminal; this.wire = r.wire; this.wear = r.wear;
    this.hook.copy(r.hook); this.hooked = r.hooked; this.biter = r.biter; this.quiet = 0; this.loose = false;
    this.feat = { dots: 0, name: '', strike: r.hooked?.hookQuality ?? 0 };
    if (this.biter) this.strikeTime = this.strikeSpan = Math.max(r.left, 1.8);
    if (this.hooked) t.body.force = this.force.clone();
    this.phase = this.hooked ? 'fight' : 'fishing';
    if (this.hooked) this.bus.emit('hooked', { speciesId: this.hooked.species.id, quality: this.hooked.hookQuality });
    return { down };
  }

  // --- Groundbait ---------------------------------------------------------------------------------------------------

  /** Why groundbait cannot be thrown to a place, or null. */
  whyNotFeed(x: number, z: number) {
    return this.world.ice ? 'Groundbait does not go through the ice' : this.world.ground(x, z) > -0.2 ? 'Throw it where the water is deeper' : this.feeds.length >= FEEDS ? 'Enough for now. Let them eat first' : null;
  }
  feed(def: GroundbaitDef, x: number, z: number) {
    this.feeds.push({ def, x, z, left: def.seconds }); this.lure = Math.min(this.lure, 3);
    this.bus.emit('fed', { x, z, id: def.id });
  }
  /** Fish that like the feed come to it, one after the other. */
  private feast(dt: number) {
    for (let i = this.feeds.length - 1; i >= 0; i--) if ((this.feeds[i].left -= dt) <= 0) this.feeds.splice(i, 1);
    for (const f of this.fish) f.fed = this.feeds.length ? eagerness(this.feeds, f.species, f.pos.x, f.pos.z) : 1;
    if (!this.feeds.length || (this.lure -= dt) > 0) return;
    this.lure = 5 + this.r() * 5;
    const at = this.feeds[Math.floor(this.r() * this.feeds.length)], far = (f: Fish) => Math.hypot(f.pos.x - at.x, f.pos.z - at.z);
    const able = this.fish.filter((f) => f.state === 'hold' && far(f) > 4 && far(f) < FEED_FAR && this.r() < feedTaste(at.def, f.species) * (0.5 + at.def.power)).sort((a, b) => far(a) - far(b)).slice(0, 5);
    if (able.length) this.call(able, at.x, at.z, 0.5, 3);
  }
  private call(able: Fish[], x: number, z: number, near: number, spread: number) {
    for (let k = 0; k < 12; k++) {
      const a = this.r() * 6.283, d = near + this.r() * spread;
      if (able[Math.floor(this.r() * able.length)].visit(this.world, x + Math.cos(a) * d, z + Math.sin(a) * d)) return;
    }
  }

  // --- The bottom ---------------------------------------------------------------------------------------------------

  /** A lure that is dragged over the bed can get stuck. Short pulls free it. Too much force breaks the line. */
  private dredge(dt: number, turn: number) {
    const t = this.tether;
    if (this.snag) {
      if (this.phase !== 'fishing' || this.biter) return this.free();
      t.pos.copy(this.snag); t.vel.set(0, 0, 0);
      this.worry -= dt;
      if ((turn > 1.2 || t.tipVel.length() > 2.6) && this.worry <= 0) { this.worry = 0.35; if (this.r() < 0.4) return this.free(); }
      // A steady pull with a strong line bends the hook open, or rips the weed out.
      const load = t.tension / (t.line.strength * (1 - this.wear * 0.7));
      if (load > 0.45 && this.r() < 0.25 * load * dt) return this.free();
      this.strain = load > 1 ? this.strain + dt * load * load : Math.max(0, this.strain - dt);
      if (this.strain > 0.35) { this.snag = null; this.lose('line'); }
      return;
    }
    if (this.terminal.type !== 'lure' || this.world.ice || this.phase !== 'fishing' || this.biter || !t.inWater) return;
    const pace = Math.hypot(t.vel.x, t.vel.z), low = t.pos.y - this.world.ground(t.pos.x, t.pos.z) < 0.09;
    if (low && pace > 0.2 && t.reeling > 0.05 && this.r() < pace * dt * 0.012 * this.snags * GRIPS[this.terminal.look]) { this.snag = t.pos.clone(); this.worry = 0.3; this.strain = 0; this.bus.emit('snag', { on: true }); }
  }
  private free() { this.snag = null; this.tether.vel.set(0, 0.6, 0); this.bus.emit('snag', { on: false }); }

  private lureBody(): EndBody {
    const t = this.terminal;
    return { mass: t.mass, sink: t.type === 'lure' ? t.sink : t.rig === 'bottom' ? t.sink ?? 1.4 : -0.5, dive: t.type === 'lure' ? t.dive : 0, force: new Vector3(), waterDrag: null };
  }

  private populate() {
    for (const f of this.location.fish) for (let i = 0; i < f.count; i++) this.spawn(f.species, f.size ?? 1);
  }
  private spawn(id: string, size: number, farFrom?: Vector3) {
    const s = this.species.get(id);
    if (!s) throw new Error(`Location ${this.location.id} asks for an unknown species: ${id}`);
    this.arrive(new Fish(s, rollWeight(s, this.r, size), this.r), farFrom);
  }
  /** A fish comes to the water around the angler. */
  private arrive(fish: Fish, farFrom?: Vector3) {
    const { x, z } = this.home ?? this.location.spawn, found = this.settle(fish, x, z, 5, 70, farFrom);
    if (found) this.fish.push(fish);
    return found;
  }
  /** Find it a place in water of the right depth, in a ring around a point. */
  private settle(fish: Fish, cx: number, cz: number, r0: number, r1: number, farFrom?: Vector3) {
    const s = fish.species;
    for (let k = 0; k < 400; k++) {
      const a = this.r() * 6.283, d = r0 + this.r() * (r1 - r0), x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
      const depth = -this.world.ground(x, z);
      if (depth < Math.max(s.depth.min, fish.length * 0.7) || depth > s.depth.max) continue;
      if (farFrom && Math.hypot(farFrom.x - x, farFrom.z - z) < 20) continue;
      fish.place(this.world, x, z);
      return true;
    }
    return false;
  }
  /** Where an angler in a boat is. New fish turn up around there. Null on the shore. */
  private home: Vector3 | null = null;
  /**
   * There are fish all over the water, but only those near the angler need to exist. One that was left far behind gives way to
   * another of its kind near the boat. Call this a few times a second. `size` is above 1 where the fish are bigger.
   */
  roam(at: Vector3, size: number, aboard: boolean) {
    this.home = aboard ? (this.home ?? new Vector3()).copy(at) : null;
    const left = this.fish.filter((f) => f.state === 'hold' && f !== this.biter && f !== this.legend?.fish && Math.hypot(f.pos.x - at.x, f.pos.z - at.z) > 88);
    if (!left.length) return;
    const old = left[Math.floor(this.r() * left.length)], own = this.location.fish.find((x) => x.species === old.species.id), next = new Fish(old.species, rollWeight(old.species, this.r, (own?.size ?? 1) * size), this.r);
    if (this.settle(next, at.x, at.z, 20, 78)) this.fish[this.fish.indexOf(old)] = next;
  }

  /** The legendary fish comes in. Returns false where there is no water for it. */
  callLegend(def: LegendDef) {
    if (this.legend) return false;
    const fish = new Fish(this.species.get(def.species)!, def.weight, this.r);
    fish.only = def.baits; fish.keen = 1.6; fish.endurance *= 0.75;
    if (!this.arrive(fish)) return false;
    this.legend = { def, fish };
    return true;
  }
  /** It leaves, unless someone has it on the line. */
  dropLegend() {
    const f = this.legend?.fish;
    if (!f || f === this.hooked || f === this.biter || this.rests.some((r) => r.fish === f)) return false;
    this.fish.splice(this.fish.indexOf(f), 1); this.legend = null;
    return true;
  }

  presentation(): Presentation {
    const t = this.terminal, g = Math.min(this.world.ground(this.hook.x, this.hook.z), -0.05);
    return {
      kind: t.kind, size: t.size, flash: t.type === 'lure' ? t.flash : 0.3, speed: this.speed,
      liveliness: clamp(Math.sqrt(this.speedVar) * 2.5), column: clamp(this.hook.y / g), isBait: t.type === 'floatRig',
      lineVisibility: this.tether.line.visibility,
    };
  }

  /**
   * The player walked and turned. The rod goes along as a whole, so that looking around does not whip its tip.
   * A lure that hangs from the rod goes along too. One that is out in the water stays there.
   * `share` is below 1 when the hand holds the rod in place while the body moves.
   */
  carry(from: Vector3, to: Vector3, turn: number, share = 1) {
    const t = this.tether, up = new Vector3(0, 1, 0);
    turn *= share;
    const step = to.clone().sub(from).multiplyScalar(share), go = (p: Vector3) => p.sub(from).applyAxisAngle(up, turn).add(from).add(step);
    go(t.tip); t.tipVel.applyAxisAngle(up, turn); this.prevAxis.applyAxisAngle(up, turn);
    if (this.phase === 'ready') { go(t.pos); t.vel.applyAxisAngle(up, turn); }
  }

  update(dt: number, input: AnglerInput) {
    const t = this.tether;
    t.base.copy(input.rodBase); t.axis.copy(input.rodAxis);
    const turn = t.axis.angleTo(this.prevAxis) / Math.max(dt, 1e-3);
    this.prevAxis.copy(t.axis);
    t.reeling = this.phase === 'landed' ? 0 : input.reel; this.towed = input.trolling ?? 0;

    const { ice } = this.world;
    if (ice) this.iceWork(dt, input, ice);
    if (input.release && this.phase === 'ready' && !ice) {
      const v = 'velocity' in input.release
        ? input.release.velocity.clone()
        : input.release.direction.clone().normalize().multiplyScalar(castSpeed(input.release.power, t.rod, this.terminal.mass) * (input.release.clean ? CLEAN : 1));
      t.launch(v);
      this.phase = 'flying'; this.clean = 'direction' in input.release && !!input.release.clean; this.technique.reset();
      this.bus.emit('cast', { power: v.length() / 28, clean: this.clean });
    }
    if (input.brake && this.phase === 'flying' && !ice) t.vel.multiplyScalar(Math.exp(-2.4 * dt));
    if (input.reel > 0.05 && t.bail) { t.bail = false; this.sinking = false; }

    if (this.hooked && this.phase === 'fight') {
      const lost = this.hooked.fight(dt, this.world, input.angler, t.tension, t.slack, this.force, t.tip);
      t.body.force.copy(this.force);
      if (this.hooked.turned) this.bus.emit('turned', {});
      if (lost) this.lose('hook');
      else this.churn(dt, this.hooked);
    }
    const wasWet = t.inWater;
    if (ice && this.phase === 'flying' && t.hole) {
      // One lets the lure down into the hole by hand, so it does not swing off to the side when the rod is held high or aslant.
      const k = damp(20, dt);
      t.pos.x += (t.hole.x - t.pos.x) * k; t.pos.z += (t.hole.z - t.pos.z) * k; t.vel.set(0, Math.max(t.vel.y, -2.5), 0);
    }
    const held = this.phase === 'landed' ? this.held : null;
    if (held) t.lineOut = t.tip.distanceTo(held) + 0.3;
    // While a float drifts back, the angler takes in the loose line without being told. Otherwise a strike would only move the loops.
    if (this.phase === 'fishing' && !t.bail && !ice && this.terminal.type === 'floatRig' && t.slack > 0.5) t.lineOut -= Math.min(t.slack - 0.5, 1.2 * dt);
    t.update(dt, this.world);
    this.dredge(dt, turn);
    for (const r of this.rests) r.update(dt);
    this.feast(dt);
    if (held) { t.pos.copy(held); t.vel.set(0, 0, 0); t.tension = 0; t.impact = 0; }
    if (t.impact > 0.5 && !wasWet) this.bus.emit(this.hooked ? 'jump' : 'splash', this.hooked ? { x: t.pos.x, z: t.pos.z, weight: this.hooked.weight } : { x: t.pos.x, z: t.pos.z, strength: clamp(t.impact / 18) } as never);
    if (this.phase === 'flying' && (t.inWater || t.onGround)) {
      this.phase = 'fishing'; this.fell.copy(t.pos);
      this.sinking = !!ice && !(this.terminal.type === 'floatRig' && this.terminal.rig !== 'bottom');
      if (!this.sinking) { t.bail = false; t.lineOut = t.reach * 1.01 + 0.1; }
    }
    if (ice && this.phase === 'fishing' && t.bail) {
      const free = this.sinking || input.pay;
      if (!free || t.onGround) { t.bail = false; t.lineOut = t.reach + 0.01; }
      if (t.onGround && this.sinking) this.bus.emit('message', { text: `On the bottom, ${(-t.pos.y).toFixed(1)} m down` });
      if (!t.bail) this.sinking = false;
    }

    // Point where the hook is: on the lure, or below the float.
    this.hook.copy(t.pos);
    if (this.terminal.type === 'floatRig') {
      const g = this.world.ground(t.pos.x, t.pos.z);
      this.hook.y = t.inWater || t.pos.y < 0.1 ? Math.max(t.pos.y - this.terminal.leader, g + 0.03) : t.pos.y - 0.25;
    }

    if (this.hooked) this.followHooked();
    this.track(dt);
    this.think(dt, t.impact > 4 && !this.clean ? t.pos : null, turn);
    this.checkBreak(dt);
    this.reelSound(dt, input.reel);

    if (this.phase === 'fishing' && input.reel > 0 && (ice ? t.pos.y > ice.top + 0.02 : t.lineOut <= LEADER + 0.35)) { this.phase = 'ready'; t.hole = null; t.lineOut = ice ? Math.min(t.lineOut, LEADER + 0.35) : LEADER; }
    if (this.phase === 'ready') t.lineOut += (this.leader - t.lineOut) * damp(6, dt);
    if (this.phase === 'fight' && input.action === 'land' && this.canLand(input.angler)) this.land();
    if (this.phase === 'landed' && (input.action === 'keep' || input.action === 'release')) this.finish(input.action);
  }

  /** How much is left of the moment to set the hook, 1 .. 0, or null when nothing has the bait. */
  get chance() { return this.biter ? clamp(this.strikeTime / this.strikeSpan) : null; }
  /** Slide the float up or down the line. This works while it is out, too. */
  setDepth(l: Loadout) {
    const { terminal: t } = this;
    if (t.type !== 'floatRig' || t.rig === 'bottom' || (this.phase !== 'ready' && this.phase !== 'fishing') || this.biter) return false;
    this.loadout = { ...l }; this.terminal = rigOf(l).terminal;
    return true;
  }
  get ice() { return this.world.ice ?? null; }
  private get leader() { return this.world.ice ? ICE_LEADER : LEADER; }

  /** Drilling, dropping the lure down a hole, and what the edge of the ice does to the line. */
  private iceWork(dt: number, input: AnglerInput, ice: IceSheet) {
    const t = this.tether;
    if (input.drill && this.phase === 'ready') {
      const { x, z } = input.drill, b = this.boring;
      if (!b || Math.hypot(b.x - x, b.z - z) > 0.25) {
        const no = ice.refuse(x, z);
        if (no) { if (!this.refused) this.bus.emit('message', { text: no }); this.refused = true; this.boring = null; }
        else this.boring = { x, z, depth: 0 };
      }
      if (this.boring && (this.boring.depth += AUGER_SPEED * dt) >= ice.def.thickness) {
        const h = ice.drill(this.boring.x, this.boring.z)!;
        this.boring = null; this.refused = true; // let go before the next one
        // The noise drives off what is right below. It comes back.
        for (const f of this.fish) if (f !== this.hooked && Math.hypot(f.pos.x - h.x, f.pos.z - h.z) < 6) f.wary = Math.max(f.wary, 10 + this.r() * 15);
        this.bus.emit('drilled', { x: h.x, z: h.z, depth: -this.world.ground(h.x, h.z) });
      }
    } else this.refused = false;

    if (input.release && this.phase === 'ready') {
      const h = ice.nearest(t.tip.x, t.tip.z, HOLE_REACH);
      if (!h) return this.bus.emit('message', { text: 'Stand close to a hole, so that the rod is over it' });
      t.hole = h;
      t.pos.set(h.x, Math.max(t.pos.y, ice.surface(h.x, h.z) + 0.03), h.z);
      t.launch(new Vector3(0, -0.3, 0));
      this.phase = 'flying';
    }
    if (input.pay && this.phase === 'fishing' && !t.onGround) t.bail = true;

    if (this.hooked && this.phase === 'fight') {
      // A fish that is not landed yet stays in the water.
      if (t.pos.y > -0.12) { t.pos.y = -0.12; t.vel.y = Math.min(t.vel.y, 0); t.reeling = 0; }
      // A fish that runs far to the side saws the line on the edge of the hole.
      const h = t.hole, side = h ? Math.hypot(t.pos.x - h.x, t.pos.z - h.z) / Math.max(ice.bottom - t.pos.y, 0.3) : 0;
      if (side > 1.2 && t.tension > 3) {
        this.wear = clamp(this.wear + (0.012 * Math.min(side - 1.2, 2) * t.tension * dt) / t.line.strength * 4);
        if (!this.rubbed) { this.rubbed = true; this.bus.emit('message', { text: 'The line rubs on the ice. Give line, or let the fish tire below the hole' }); }
      }
    } else this.rubbed = false;
  }

  private followHooked() {
    const f = this.hooked!, t = this.tether;
    const h = t.hole;
    if (h && f.stamina < 0.5) {
      // A tired fish comes up to the hole head first.
      const k = clamp(1.4 - Math.hypot(t.pos.x - h.x, t.pos.y - (this.world.ice?.bottom ?? 0), t.pos.z - h.z) / 1.5);
      f.dir.lerp(new Vector3(0, 1, 0), k * 0.2).normalize();
    }
    f.pos.copy(t.pos).addScaledVector(f.dir, -f.length * 0.48);
    f.vel.copy(t.vel);
  }

  private track(dt: number) {
    const flow = this.world.flow(this.hook.x, this.hook.z, new Vector3());
    // Bait behind a sinker should lie still on the bed. Everything else is judged by its speed through the water.
    const still = this.terminal.type === 'floatRig' && this.terminal.rig === 'bottom' && this.tether.onGround;
    if (this.terminal.type === 'lure' && this.phase === 'fishing' && !this.biter) this.technique.update(dt, this.terminal.kind, this.hook, flow, this.world.ground(this.hook.x, this.hook.z));
    const v = this.tether.vel.clone().sub(this.tether.inWater && !still ? flow : new Vector3()).length();
    const k = damp(1.4, dt);
    this.speedVar += ((v - this.speed) ** 2 - this.speedVar) * k;
    this.speed += (v - this.speed) * k;
  }

  private think(dt: number, bang: Vector3 | null, turn: number) {
    const t = this.tether, wet = t.inWater || (t.pos.y < 0.06 && this.world.ground(t.pos.x, t.pos.z) < -0.1); // a float bobs out of the water
    const active = this.phase === 'fishing' && wet && !this.biter;
    const p = active ? this.presentation() : null;
    if (active && (this.quiet += dt) > PATIENCE) { this.quiet -= VISITS; this.invite(); }
    for (const f of this.fish) {
      if (f === this.hooked || f === this.biter || f.state === 'landed' || f.state === 'hooked') continue;
      const near = this.phase === 'fishing' && f.pos.distanceToSquared(this.hook) < 121;
      if (this.rests.length && this.nose(dt, f, near && active ? f.pos.distanceToSquared(this.hook) : Infinity, bang)) continue;
      if (f.think(dt, this.world, near && active && !this.snag ? this.hook : null, p, this.conditions, bang, this.fish) && !this.biter) {
        this.biter = f; this.quiet = 0;
        this.strikeTime = this.strikeSpan = f.keepTime(this.terminal.type === 'floatRig');
        this.nibble = 0; this.loose = false;
        this.feat = { dots: this.terminal.type === 'lure' ? this.technique.dots : 0, name: this.technique.name, strike: 0 };
        this.bus.emit('strike', { speciesId: f.species.id });
      }
      if (f.nudge > 0) {
        t.vel.y -= Math.min(0.7, (f.nudge * 0.05) / t.body.mass);
        this.bus.emit('nibble', { speciesId: f.species.id });
      }
    }
    const b = this.biter;
    if (!b) return;
    // The fish has it: it tugs, and the player has a moment to set the hook.
    this.strikeTime -= dt; this.nibble -= dt;
    t.body.force.copy(b.tug(dt, this.force));
    b.pos.copy(this.hook).addScaledVector(b.dir, -b.length * 0.46);
    if (this.nibble <= 0) { this.nibble = 0.35; this.bus.emit('nibble', { speciesId: b.species.id }); }
    const jerk = turn > 1.3 || t.tipVel.length() > 3.2;
    const tight = t.slack < REACH_BACK;
    if (jerk && !tight) this.loose = true;
    if (jerk && tight) return this.setHook(b, clamp(0.55 + turn * 0.12 + (t.line.stretch < 0.1 ? 0.12 : 0) - Math.max(0, t.slack - 0.5) * 0.12));
    // A lure that is being wound in can hook the fish by itself, but only lightly.
    if (this.terminal.type === 'lure' && (t.reeling > 0.4 || this.towed > 0.4) && t.slack < 0.6 && this.r() < 0.9 * b.feel.self * dt) return this.setHook(b, 0.35);
    if (this.strikeTime <= 0) this.letGo(b, this.loose ? 'Your line was slack, so the strike did not reach it. Wind in the loose line first.' : 'It let go. Strike sooner next time.');
  }

  /** A fish that is nearer to the bait of a rod on a stand looks at that one. Returns false when it is not. */
  private nose(dt: number, f: Fish, mine: number, bang: Vector3 | null) {
    let best: Rest | null = null, d = Math.min(mine, 121);
    for (const r of this.rests) { if (f === r.biter) return true; const k = f.pos.distanceToSquared(r.hook); if (k < d && !r.fish) { d = k; best = r; } }
    const p = best?.offer;
    if (!best || !p) return false;
    if (f.think(dt, this.world, best.hook, p, this.conditions, bang, this.fish)) best.bite(f);
    if (f.nudge > 0) { best.tether.vel.y -= Math.min(0.7, (f.nudge * 0.05) / best.tether.body.mass); this.bus.emit('alarm', { rig: best.rig, state: 'touch' }); }
    return true;
  }

  /** Fish move about, so no spot stays empty for good. One that likes the bait, from further off, comes to live near it. */
  private invite() {
    const { hook, terminal } = this, near = (f: Fish) => Math.hypot(f.pos.x - hook.x, f.pos.z - hook.z);
    // The hungry ones come from further off than those that hardly care for it.
    const keen = (f: Fish) => (f.species.diet[terminal.kind] ?? 0) * activityAt(f.species, this.conditions.hour) * comfort(f.species, this.conditions.waterTemp), rank = (f: Fish) => near(f) / (0.05 + keen(f) ** 2);
    const able = this.fish.filter((f) => f.state === 'hold' && f.wary < 8 && (f.species.diet[terminal.kind] ?? 0) > 0.3 && near(f) > 7 && near(f) < 60).sort((a, b) => rank(a) - rank(b)).slice(0, 6);
    // A lure does not stay where it is, so they come to somewhere along the way that it takes.
    const at = terminal.type === 'lure' && !this.world.ice ? hook.clone().lerp(this.fell, this.r()) : hook;
    // The big one takes its time, but it does come to the right bait.
    const big = this.legend?.fish;
    if (big && big.state === 'hold' && big.wary < 8 && big.only!.includes(terminal.kind) && near(big) > 7 && this.r() < 0.4) return this.call([big], at.x, at.z, 2, 5);
    if (able.length) this.call(able, at.x, at.z, 1, 3);
  }

  private letGo(b: Fish, text: string) {
    this.biter = null; b.state = 'flee'; b.timer = 2; b.wary = 25; this.tether.body.force.set(0, 0, 0);
    this.bus.emit('message', { text });
  }

  private setHook(f: Fish, quality: number) {
    const t = this.tether;
    quality = f.hookUp(quality * hookHold(this.terminal.hook, f.length), this.terminal.type === 'floatRig');
    if (quality <= 0) return this.letGo(f, 'You pulled it out of its mouth. Give this one a moment longer.');
    this.biter = null; this.hooked = f; f.state = 'hooked'; f.hookQuality = quality; this.feat.strike = quality;
    t.pos.copy(this.hook); t.lineOut = Math.min(t.lineOut + 0.2 + (this.terminal.type === 'floatRig' && t.hole ? this.terminal.leader : 0), t.reach + 0.1);
    t.body = f.body(this.force.clone());
    this.phase = 'fight';
    this.bus.emit('hooked', { speciesId: f.species.id, quality });
  }

  private checkBreak(dt: number) {
    const t = this.tether, strength = t.line.strength * (1 - this.wear * 0.7);
    if (this.phase !== 'fight') { this.overload = 0; return; }
    const load = t.tension / strength;
    if (load > 0.7) this.wear = clamp(this.wear + (load - 0.7) * 0.05 * dt);
    this.overload = load > 1 ? this.overload + dt * (load * load) : Math.max(0, this.overload - dt);
    if (this.overload > 0.35) return this.lose('line');
    if (t.tension > t.rod.maxLoad) return this.lose('rod');
    if (this.hooked?.species.teeth && t.tension > 1 && this.r() < biteOff(this.hooked.species, this.wire, t.line) * dt) this.lose('teeth');
  }

  private lose(reason: 'line' | 'hook' | 'rod' | 'teeth') {
    const f = this.hooked;
    this.hooked = null;
    if (f) { f.state = 'flee'; f.timer = 4; f.wary = 90; f.pos.y = Math.min(f.pos.y, -0.2); }
    this.bus.emit('lost', { reason, speciesId: f?.species.id, lineOut: this.tether.lineOut, weight: f?.weight });
    const t = this.tether;
    t.body = this.lureBody();
    if (reason === 'hook') this.phase = 'fishing';
    else { this.phase = 'ready'; this.wear = 0; t.hole = null; t.reset(this.leader); }
  }

  /** A hooked fish near the surface beats it to foam. */
  private churn(dt: number, f: Fish) {
    if ((this.thrash -= dt) > 0 || this.world.ice) return;
    const { pos } = this.tether, wild = f.effort * (f.move === 'shake' || f.move === 'roll' ? 1.5 : 1);
    this.thrash = 0.12 + this.r() * 0.3;
    if (pos.y < -0.12 - f.length * 0.45 || pos.y > 0 || wild < 0.35) return;
    this.bus.emit('thrash', { x: pos.x, z: pos.z, strength: clamp(wild * (0.12 + 0.25 * Math.cbrt(f.weight))) });
  }

  /** How hard the rod, the line and the reel work. */
  get loads(): Loads {
    const { tension: T, line, rod, dragForce } = this.tether;
    return { rod: clamp(T / rod.maxLoad), line: clamp(T / (line.strength * (1 - this.wear * 0.7))), reel: clamp(T / dragForce) };
  }

  canLand(angler: Vector3) {
    const f = this.hooked, h = this.tether.hole, ice = this.world.ice;
    if (f && h && ice) return f.stamina < 0.35 && this.tether.pos.y > ice.bottom - 0.35 && Math.hypot(h.x - angler.x, h.z - angler.z) < 2.2;
    return !!f && f.stamina < 0.35 && Math.hypot(f.pos.x - angler.x, f.pos.z - angler.z) < 3.6 + f.length;
  }

  private land() {
    const f = this.hooked!, s = f.species, big = this.legend?.fish === f ? this.legend.def : null, tier = tierOf(s, f.weight), mul = big ? 2 : tier === 'unique' ? 4 : tier === 'trophy' ? 2 : 1;
    f.state = 'landed';
    this.phase = 'landed';
    const base = Math.round(20 + f.weight * s.value.xp * mul), bonus = this.praise(f, base);
    this.lastCatch = {
      speciesId: s.id, weight: f.weight, length: lengthOf(s, f.weight), tier, locationId: this.location.id, lureId: this.terminal.id,
      xp: bonus.reduce((n, b) => n + b.xp, base), ...(bonus.length && { bonus }), credits: big ? 0 : Math.round(f.weight * s.value.credits * mul), ...(big && { legend: big.name }), at: new Date().toISOString(),
    };
    this.bus.emit('landed', this.lastCatch);
  }

  /** Skill is worth something: a lure worked cleanly, a firm strike, and a line that is lighter than the fish. */
  private praise(f: Fish, xp: number) {
    const { feat } = this, out: { text: string; xp: number }[] = [], add = (text: string, share: number) => out.push({ text, xp: Math.max(1, Math.round(xp * share)) });
    if (feat.dots >= 2) add(feat.dots > 2 ? `${feat.name}, perfectly done` : `${feat.name}, well done`, feat.dots > 2 ? 0.25 : 0.12);
    if (feat.strike > 0.8) add('Firm strike', 0.1);
    if (f.weight * 9.81 > this.tether.line.strength) add('Heavier than the line can hold', 0.3);
    return out;
  }

  private finish(how: 'keep' | 'release') {
    const f = this.hooked!, rec = this.lastCatch!;
    this.fish.splice(this.fish.indexOf(f), 1);
    this.hooked = null; this.held = null;
    const own = this.location.fish.find((x) => x.species === f.species.id);
    if (this.legend?.fish === f) this.legend = null;
    else this.spawn(f.species.id, own?.size ?? 1, this.tether.base);
    this.bus.emit(how === 'keep' ? 'kept' : 'released', rec);
    this.tether.body = this.lureBody();
    this.tether.hole = null;
    this.tether.reset(this.leader);
    this.phase = 'ready';
  }

  private reelSound(dt: number, reel: number) {
    const slip = this.tether.slip;
    this.clicks += dt * (reel * 9 + slip * 26);
    if (this.clicks >= 1) { this.clicks %= 1; this.bus.emit('reelClick', { slip: slip > 0.05 }); }
  }
}
