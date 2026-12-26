import * as THREE from 'three';
import { clamp, damp, lerp, smoothstep } from './core/math';
import type { Game } from './game';
import { Boat, type Helm } from './sim/boat';
import { deckOf, eyesAt, type Deck } from './sim/deck';
import { berthsOf, jettyFloor } from './sim/dock';
import { freesRod, holdKind } from './sim/hold';
import type { AnglerInput } from './sim/session';
import { Sounder } from './sim/sounder';
import type { Berth, BoatDef } from './content/types';
import type { Seat } from './render/body';
import { G } from './render/globals';
import { buildBoat, type BoatModel } from './render/boats';
import { buildDock } from './render/boats/jetty';
import { drawSounder } from './ui/sounder';

/** From this near one can do something with a boat, metres from its hull. */
const REACH = 1.9;
/** From this near a boat that comes back is tied up in its berth again. */
const HOME = 4;
/** With a line out, a motor goes no faster than this, m/s. */
const TROLL = 2.4;
/** Height of the eyes of someone who stands, metres. */
const STAND = 1.66;
const UP = new THREE.Vector3(0, 1, 0);
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

export interface Craft { def: BoatDef; berth: Berth; sim: Boat; model: BoatModel; deck: Deck; sounder: Sounder | null; drawn: number; /** Where the stern was, for the wake. */ tail: THREE.Vector3 }
/** Something that the player can do now. `no` says why it does not work yet. */
export interface Deed { key: 'E' | 'Q' | 'G'; text: string; no?: string; go(): string | null }
/** A place for a hand: where it closes, and how it is turned. */
export interface Grasp { at: THREE.Vector3; turn: THREE.Quaternion }

/** Turned so that the thumb points along `thumb` and the wrist lies towards `wrist`. */
function grasp(thumb: THREE.Vector3, wrist: THREE.Vector3) {
  const z = thumb.clone().negate().normalize(), x = new THREE.Vector3().crossVectors(wrist, z).normalize(), y = new THREE.Vector3().crossVectors(z, x);
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
}

/** The dock with its boats, and the boat that the player is in. The rules of the water are in sim/boat.ts, the prices in progression/. */
export class Harbour {
  readonly crafts: Craft[] = [];
  /** The boat that the player is in. */
  craft: Craft | null = null;
  /** At the helm, or on a seat from which the boat is driven. */
  atHelm = false;
  /** How far the rod is in its holder while the hands are busy, 0..1. */
  stowed = 0;
  /** Is the motor running? */
  running = false;
  /** Where the feet are in the boat. */
  private spot = V(0, 0, 0);
  /** On the way to a place in the boat: seconds left, and where it began. */
  private glide: { t: number; long: number; from: THREE.Vector3; boat: THREE.Vector3; to: { x: number; z: number } | null; /** How high the feet go on the way. */ hop: number; /** Height of the eyes above the feet, before and after. */ eyes: [number, number]; /** Turn to the bow. */ face: boolean } | null = null;
  /** On the way to a place ashore. */
  private step: { t: number; from: THREE.Vector3; to: THREE.Vector3 } | null = null;
  private busy = 0; private coast = 0; private blink = 0; private detent = false; private fear = 0; private near = 0;
  private sure = { id: '', until: 0 };
  private readonly helm: Helm = { throttle: 0, steer: 0 };
  /** The paddle in the hands of someone in a headset: where the blades were. */
  private blades: [THREE.Vector3, THREE.Vector3] | null = null; private wet = [false, false];
  private rests = new Map<Craft, { at: THREE.Vector3; turn: THREE.Quaternion }>();
  private readonly flow = new THREE.Vector3();

  constructor(private game: Game) {}

  async load() {
    const { game } = this, l = game.location, berths = berthsOf(l);
    this.leave();
    if (!berths.length) return;
    game.scene.add(await buildDock(l, game.ground, berths));
    for (const { boat: def, berth } of berths) {
      const craft = {} as Craft;
      const sim = new Boat(def, {
        ground: (x, z) => this.bottom(x, z, craft),
        flow: (x, z) => game.field.flow(x, z, this.flow),
        wave: (x, z) => game.water.height(x, z, Math.max(0, -game.bed(x, z))),
        wind: () => ({ x: G.uWind.value.x, z: G.uWind.value.y }),
      });
      const model = buildBoat(def);
      Object.assign(craft, { def, berth, sim, model, deck: deckOf(def), sounder: def.sonar ? new Sounder(game.bed) : null, drawn: -1, tail: V(0, 0, 0) });
      if (model.paddle) this.rests.set(craft, { at: model.paddle.position.clone(), turn: model.paddle.quaternion.clone() });
      this.crafts.push(craft); this.tie(craft);
      game.scene.add(model.group);
    }
  }
  /** Forget everything. The models hang in the scene, which the game clears. */
  leave() {
    this.crafts.length = 0; this.rests.clear(); this.craft = null; this.atHelm = this.running = false; this.stowed = this.busy = this.blink = 0; this.glide = this.step = null; this.game.player.ride = null; this.blades = null; this.game.audio.boat(null);
  }
  /** Back in its berth. */
  private tie(c: Craft) { const { x, z, heading } = c.berth; c.sim.place(x, z, (-heading * Math.PI) / 180); c.sim.moored = true; const s = c.sim.toWorld(0, c.def.length / 2); c.tail.set(s.x, 0, s.z); }

  // --- What one stands on, and what a hull runs into ----------------------------------------------------------------

  /** The shore, a jetty, or what a location brings. */
  shore(x: number, z: number) {
    const { location: l } = this.game, base = l.floor?.(x, z) ?? this.game.ground(x, z);
    return jettyFloor(l, x, z) ?? base;
  }
  private bottom(x: number, z: number, own: Craft) {
    const { game } = this, bed = game.bed(x, z), floor = Math.max(game.location.floor?.(x, z) ?? bed, jettyFloor(game.location, x, z) ?? bed);
    if (floor > bed + 0.05 || game.scatter?.blocked(x, z) || this.crafts.some((c) => c !== own && c.sim.covers(x, z))) return Math.max(floor, 0.5);
    return bed;
  }
  /** Height of a point of a boat in the world, with its lean. */
  private lift(c: Craft, x: number, y: number, z: number) { return c.sim.y + y - z * c.sim.pitch - x * c.sim.roll; }
  world({ sim }: Craft, x: number, y: number, z: number) { return V(x, y, z).applyEuler(this.lean.set(sim.pitch, sim.yaw, -sim.roll)).add(V(sim.x, sim.y, sim.z)); }
  private readonly lean = new THREE.Euler(0, 0, 0, 'YXZ');
  /** For the feet: aboard only the deck, and ashore no way through a boat. */
  walk(x: number, z: number) {
    const c = this.craft;
    if (c && !this.step) { const p = c.sim.toLocal(x, z), y = c.deck.floor(p.x, p.z); return y === null ? -99 : this.lift(c, p.x, y, p.z); }
    return !this.step && this.crafts.some((k) => k.sim.covers(x, z, 0.1)) ? 9 : this.shore(x, z);
  }
  /** For things that lie or stand somewhere: the deck, the rim of a boat, or the shore. */
  footing(x: number, z: number) {
    const c = this.craft;
    if (!c || !c.sim.covers(x, z)) return this.shore(x, z);
    const p = c.sim.toLocal(x, z); return this.lift(c, p.x, c.deck.floor(p.x, p.z) ?? c.deck.rim, p.z);
  }

  // --- What the player can do ---------------------------------------------------------------------------------------

  /** What is offered now, in the order in which it is shown. */
  deeds(): Deed[] {
    const { game } = this, s = game.session;
    this.offered = null;
    if (!game.playing || s.phase === 'landed' || this.glide || this.step) return [];
    return this.craft ? this.aboard(this.craft) : this.ashore();
  }
  /** The boat that the deeds are about, for someone who stands beside it. */
  offered: Craft | null = null;
  private ashore(): Deed[] {
    const { game } = this, { progress: p, player } = game, feet = player.feet, look = this.look();
    const free = game.session.phase === 'ready' ? undefined : 'Reel in first';
    let best: Craft | null = null, close = REACH;
    for (const c of this.crafts) {
      const at = c.sim.toLocal(feet.x, feet.z), half = c.def.length / 2, along = clamp(at.z, -half, half), side = c.sim.width(-along / half), hull = c.sim.toWorld(clamp(at.x, -side, side), along);
      const d = Math.hypot(at.x - clamp(at.x, -side, side), at.z - along), dx = hull.x - feet.x, dz = hull.z - feet.z, mid = Math.hypot(c.sim.x - feet.x, c.sim.z - feet.z);
      // Look at it, or at its middle.
      const facing = Math.max((dx * look.x + dz * look.z) / (Math.hypot(dx, dz) || 1), ((c.sim.x - feet.x) * look.x + (c.sim.z - feet.z) * look.z) / (mid || 1));
      if (facing < 0.35) continue;
      if (d + (1 - facing) < close) { close = d + (1 - facing); best = c; }
    }
    this.offered = best;
    if (best) {
      const c = best, { def } = c, out: Deed[] = [], owned = p.ownsBoat(def.id), locked = p.level < def.unlockLevel ? `Opens at level ${def.unlockLevel}` : undefined;
      if (p.canUseBoat(def.id)) out.push({ key: 'E', text: `Board the ${def.name}`, no: free, go: () => this.board(c) });
      else out.push({ key: 'E', text: `Rent it until tonight for ${def.rent} credits`, no: locked ?? (p.profile.credits < def.rent ? `You have ${p.profile.credits} credits` : undefined), go: () => p.rentBoat(def.id) ?? (this.game.bus.emit('message', { text: `The ${def.name} is yours until the end of the day` }), free ? null : this.board(c)) });
      if (!owned) out.push({ key: 'Q', text: this.sure.id === def.id && this.sure.until > game.time ? `Press again to buy it for ${def.price.toLocaleString('en')} credits` : `Buy it for ${def.price.toLocaleString('en')} credits`, no: locked ?? (p.profile.credits < def.price ? `You have ${p.profile.credits.toLocaleString('en')} credits` : undefined), go: () => this.buy(c) });
      return out;
    }
    // Its berth is empty, because the boat was left somewhere else.
    const lost = this.crafts.find((c) => !this.tied(c) && Math.hypot(c.berth.x - feet.x, c.berth.z - feet.z) < c.def.beam / 2 + 2.4 && Math.hypot(c.sim.x - feet.x, c.sim.z - feet.z) > 9);
    return lost ? [{ key: 'E', text: `Have the ${lost.def.name} brought back here`, go: () => { this.tie(lost); return null; } }] : [];
  }
  private tied(c: Craft) { return Math.hypot(c.sim.x - c.berth.x, c.sim.z - c.berth.z) < 1; }
  private buy({ def }: Craft) {
    const { game } = this;
    if (this.sure.id !== def.id || this.sure.until < game.time) { this.sure = { id: def.id, until: game.time + 5 }; return null; }
    this.sure.until = 0;
    const why = game.progress.buyBoat(def.id);
    if (!why) game.bus.emit('message', { text: `The ${def.name} is yours. It waits for you at every dock that suits it` });
    return why;
  }
  private aboard(c: Craft): Deed[] {
    const { game } = this, out: Deed[] = [], { phase } = game.session, to = this.landing(c), { helm, roomy } = c.deck;
    if (to) out.push({ key: 'E', text: to.y > 0.02 ? 'Step ashore' : 'Step out into the shallows', no: phase === 'ready' ? undefined : 'Reel in first', go: () => this.disembark(to) });
    if (roomy) {
      if (this.atHelm) out.push({ key: 'Q', text: helm.seat === null ? 'Leave the wheel' : 'Stand up', go: () => { this.toHelm(false); return null; } });
      else if (Math.hypot(this.spot.x - helm.x, this.spot.z - helm.z) < 1.25) out.push({ key: 'Q', text: helm.seat === null ? 'Take the wheel' : 'Sit down at the motor', go: () => { this.toHelm(true); return null; } });
    }
    if (!c.sim.moored) out.push({ key: 'G', text: c.sim.anchor ? 'Raise the anchor' : 'Drop the anchor', go: () => this.anchor() });
    return out;
  }
  /** Do what a key offers. True if it offered something. */
  press(key: Deed['key']) {
    const deed = this.deeds().find((d) => d.key === key);
    if (!deed) return false;
    const why = deed.no ?? deed.go();
    if (why) this.game.bus.emit('message', { text: why }); else { this.game.audio.press(); this.game.xr.pulse(0.3, 20); }
    return true;
  }
  /** Up or down with it. */
  anchor(): string | null {
    const c = this.craft, { game } = this;
    if (!c || c.sim.moored) return null;
    if (c.sim.anchor) { c.sim.anchor = null; game.audio.splash(0.12, 1400, { x: c.sim.x, y: 0, z: c.sim.z }); return null; }
    if (Math.abs(c.sim.speed) > 3) return 'Slow down first';
    const why = c.sim.dropAnchor();
    if (!why) { const a = c.sim.anchor!; this.lever = 0; game.water.ripples.add(a.x, a.z, 0.25, -0.08); game.drops.burst(a.x, a.z, 0.35); game.audio.splash(0.35, 800, { x: a.x, y: 0, z: a.z }); }
    return why;
  }

  private look() { const { yaw } = this.game.player; return { x: -Math.sin(yaw), z: -Math.cos(yaw) }; }
  /** Somewhere to step out: near, not too high, and rather where the player looks. */
  private landing(c: Craft): THREE.Vector3 | null {
    const { sim } = c, look = this.look(), here = this.spot;
    if (Math.hypot(sim.vx, sim.vz) > 1.2) return null;
    let best: THREE.Vector3 | null = null, cost = Infinity;
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * 2 * Math.PI, dx = Math.sin(a), dz = -Math.cos(a);
      for (let r = 0.5; r <= 3.6; r += 0.25) {
        const p = sim.toWorld(here.x + dx * r, here.z + dz * r);
        if (this.crafts.some((k) => k.sim.covers(p.x, p.z, 0.22))) continue;
        const y = this.shore(p.x, p.z), hull = this.gap(c, here.x + dx * r, here.z + dz * r);
        if (hull > 1.3) break;
        if (y < -0.45 || y > sim.y + 1.3 || Math.abs(this.shore(p.x + 0.2, p.z) - y) > 0.3 || Math.abs(this.shore(p.x, p.z + 0.2) - y) > 0.3) continue;
        const w = this.world(c, here.x, 0, here.z), k = r - ((p.x - w.x) * look.x + (p.z - w.z) * look.z) / r + (y < 0 ? 0.8 : 0);
        if (k < cost) { cost = k; best = V(p.x, y, p.z); }
        break;
      }
    }
    return best;
  }
  /** Metres from the hull to a point beside it. */
  private gap(c: Craft, x: number, z: number) { const half = c.def.length / 2, along = clamp(z, -half, half), side = c.sim.width(-along / half); return Math.hypot(Math.max(0, Math.abs(x) - side), z - along); }

  private board(c: Craft): string | null {
    const { game } = this, { player } = game, at = c.sim.toLocal(player.feet.x, player.feet.z), long = this.inside ? 0 : 0.85;
    this.craft = c; this.atHelm = true; this.running = false; this.lever = this.helm.throttle = this.helm.steer = 0; this.busy = 0;
    // One that lies on the shore slides into the water while its owner gets in.
    const to = c.sim.floats() ? null : c.sim.afloat();
    this.glide = { t: 0, long: to ? Math.max(long, 1.1) : long, from: V(at.x, player.feet.y - c.sim.y, at.z), boat: V(c.sim.x, 0, c.sim.z), to, hop: 0.22, eyes: [STAND, this.high(c)], face: true };
    this.spot.set(at.x, 0, at.z);
    c.sim.rock(-0.1, at.x > 0 ? 0.35 : -0.35, -0.12);
    game.audio.knock(0.5);
    if (this.inside) { this.blink = 1; if (to) { c.sim.x = to.x; c.sim.z = to.z; } this.glide = null; this.sit(c); this.settle(c); }
    return null;
  }
  private get inside() { return this.game.renderer.xr.isPresenting; }
  /** In a headset nothing glides by itself: one is there. */
  private settle(c: Craft) {
    const { player } = this.game;
    this.ride(c); if (this.atHelm) player.yaw = c.sim.yaw;
    player.feet.copy(this.world(c, this.spot.x, this.spot.y, this.spot.z)); player.rig.position.copy(player.feet); this.game.xr.arrive();
  }
  private sit(c: Craft) { const { helm } = c.deck; this.spot.set(helm.x, helm.feet.y, helm.z); }
  private toHelm(on: boolean) {
    const c = this.craft!, { helm, floor } = c.deck, from = this.spot.clone();
    this.atHelm = on; this.busy = 0;
    if (on) this.sit(c);
    else {
      let best = Infinity;
      for (let x = -0.8; x <= 0.8; x += 0.1) for (let z = -2.4; z <= 2.4; z += 0.1) { const y = floor(x, z), d = Math.hypot(x - helm.x, z - helm.z); if (y !== null && d < best) { best = d; this.spot.set(x, y, z); } }
    }
    if (this.inside) { this.blink = 1; this.settle(c); return; }
    this.glide = { t: 0, long: 0.45, from, boat: V(0, 0, 0), to: null, hop: 0.05, eyes: on ? [STAND, this.high(c)] : [this.high(c), STAND], face: on };
  }
  private disembark(to: THREE.Vector3): string | null {
    const c = this.craft!, { player } = this.game, { sim, berth } = c;
    this.halt();
    // Near its berth it is tied up there. Anywhere else its owner pulls it up a little, so that it stays.
    if (Math.hypot(sim.x - berth.x, sim.z - berth.z) < HOME) this.homing = c;
    sim.moored = true; sim.anchor = null; sim.lever = 0; this.running = false;
    sim.rock(0.08, sim.toLocal(to.x, to.z).x > 0 ? -0.3 : 0.3, 0.1);
    player.ride = null; this.glide = null;
    if (this.inside) { this.blink = 1; this.craft = null; player.feet.copy(to); player.rig.position.copy(to); this.game.xr.arrive(); }
    else this.step = { t: 0, from: player.feet.clone(), to };
    return null;
  }
  /** Slides into its berth by itself. */
  private homing: Craft | null = null;
  private halt() { this.lever = this.helm.throttle = this.helm.steer = 0; this.busy = this.stowed = 0; this.atHelm = false; this.blades = null; }

  // --- Every frame --------------------------------------------------------------------------------------------------

  /** Before the player moves: move the boats, and the player with the one they are in. */
  update(dt: number) {
    const { game } = this, c = this.craft, { player } = game;
    if (!this.crafts.length) return;
    // A rented boat goes back at the end of the day.
    for (const k of this.crafts) if (!this.tied(k) && !game.progress.canUseBoat(k.def.id)) this.fetch(k);
    if (this.homing) {
      const { sim, berth } = this.homing, k = damp(2.2, dt), turn = THREE.MathUtils.euclideanModulo((-berth.heading * Math.PI) / 180 - sim.yaw + Math.PI, 2 * Math.PI) - Math.PI;
      sim.x += (berth.x - sim.x) * k; sim.z += (berth.z - sim.z) * k; sim.yaw += turn * k;
      if (Math.hypot(berth.x - sim.x, berth.z - sim.z) < 0.01 && Math.abs(turn) < 0.01) this.homing = null;
    }
    if (this.step) {
      const s = this.step, k = smoothstep(0, 1, (s.t += dt / 0.6)), was = player.rig.position.clone();
      player.feet.lerpVectors(s.from, s.to, k); player.feet.y += Math.sin(Math.PI * k) * 0.12; player.rig.position.copy(player.feet); game.session.carry(was, player.rig.position, 0);
      if (s.t >= 1) { this.step = null; this.craft = null; player.feet.copy(s.to); }
    }
    for (const k of this.crafts) {
      const mine = k === c && !this.step, was = { x: k.sim.x, z: k.sim.z, yaw: k.sim.yaw };
      if (mine) this.drive(dt, k);
      k.sim.update(dt, mine ? this.helm : { throttle: 0, steer: 0 });
      if (mine) this.bring(dt, k, was);
      this.trail(k, mine);
    }
    if (this.craft && !this.step) {
      const { sim, def } = this.craft;
      if (sim.events.bump > 0.35) { game.audio.knock(sim.events.bump); game.desktop.kick(clamp(sim.events.bump / 4)); game.xr.pulse(clamp(sim.events.bump / 3), 90); }
      // Fish hear a motor from far away, and a paddle not at all.
      if ((this.fear -= dt) < 0) { this.fear = 0.3; const far = def.noise && this.running ? 5 + def.noise * Math.abs(sim.power) * 28 : 0; if (far) for (const f of game.session.fish) if (f.state === 'hold' && Math.hypot(f.pos.x - sim.x, f.pos.z - sim.z) < far) f.wary = Math.max(f.wary, 5); }
    }
    if ((this.near -= dt) < 0) { this.near = 0.4; const sp = game.location.spawn, f = player.feet; if (!game.ice) game.session.roam(f, 1 + 0.35 * smoothstep(60, 180, Math.hypot(f.x - sp.x, f.z - sp.z)), !!this.craft); }
    this.craft?.sounder?.update(dt, this.craft.sim.x, this.craft.sim.z, game.session.fish);
  }
  private fetch(k: Craft) {
    const { game } = this;
    if (this.craft === k) {
      const { spawn } = game.location;
      this.halt(); this.craft = null; this.glide = this.step = null; this.running = false; game.player.ride = null; game.player.place(spawn.x, spawn.z, spawn.heading); game.body.reset(); if (this.inside) game.xr.arrive();
    }
    game.bus.emit('message', { text: `The ${k.def.name} went back to the dock` });
    this.tie(k);
  }

  /** Untie the boat. Where something lies ahead of it, it is pushed off to the side first. */
  private castOff(c: Craft) {
    const { sim, deck: { helm } } = c, { fx, fz } = sim, free = (x: number, z: number) => [0, 1.5, 3, 4.5, 6].every((k) => sim.floats(x + fx * k, z + fz * k));
    sim.moored = false; this.homing = null; this.helm.throttle = this.helm.steer = 0; this.game.audio.knock(0.2);
    if (free(sim.x, sim.z)) return;
    for (let d = 0.6; d <= 4; d += 0.2) for (const e of [-1, 1]) {
      const x = sim.x - fz * e * d, z = sim.z + fx * e * d;
      if (!free(x, z) || !sim.floats(sim.x - fz * e * d * 0.5, sim.z + fx * e * d * 0.5)) continue;
      const eyes = this.high(c); this.glide = { t: 0, long: 1.1 + d * 0.35, from: V(helm.x, helm.feet.y, helm.z), boat: V(sim.x, 0, sim.z), to: { x, z }, hop: 0, eyes: [eyes, eyes], face: false };
      return;
    }
  }

  /** What the keys, the sticks and the feet ask of the boat. */
  private drive(dt: number, c: Craft) {
    const { game, helm } = this, { sim, def } = c, s = game.session, ask = this.inside ? game.xr.steer : game.desktop.steer, paddle = def.drive === 'paddle';
    // Hands that work the rod cannot paddle.
    const rod = game.desktop.charge !== null || s.phase === 'fight' || s.phase === 'landed' || s.phase === 'flying' || (s.phase === 'fishing' && game.input.reel > 0.05 && !this.stowed);
    const live = this.atHelm && !this.glide, hands = !(paddle && rod);
    let ahead = live && hands ? ask.throttle : 0; const side = live && hands ? ask.steer : 0;
    if (!ahead) this.told = false;
    if (Math.abs(ahead) + Math.abs(side) > 0.05) {
      if (sim.moored) return this.castOff(c);
      if (sim.anchor && ahead) {
        if (!this.told) game.bus.emit('message', { text: this.inside ? 'The anchor is down. Pull the stick of the rod hand back to raise it' : 'The anchor is down. Press G to raise it' });
        this.told = true; ahead = 0;
      }
      // Pedals leave the hands free, and a tiller needs only one.
      if (def.drive === 'paddle' || def.drive === 'wheel') this.busy = 0.7;
    }
    this.busy -= dt; this.held += (Number(Math.abs(ahead) + Math.abs(side) > 0.05) - this.held) * damp(6, dt);
    if (sim.motor) {
      // The lever stays where it is. In the middle it catches, so that one can stop with one key.
      const old = this.lever;
      if (!ahead) this.detent = false;
      if (!this.detent) { this.lever = clamp(old + ahead * dt * (old * ahead < 0 ? 1.8 : 0.75), -1, 1); if (old * this.lever < 0) { this.lever = 0; this.detent = true; } }
      if (sim.anchor || !this.atHelm) this.lever = 0;
      if (this.lever) this.running = true;
      this.coast = this.lever ? 0 : this.coast + dt; if (this.coast > 7) this.running = false;
    } else this.lever = s.phase === 'landed' ? 0 : ahead;
    // With a line in the water the boat trolls. Faster, the lure would only skip.
    this.governed = s.phase !== 'ready' && s.phase !== 'landed' && Math.abs(this.lever) > 0.05;
    const most = !this.governed ? 1 : sim.motor ? clamp((TROLL - Math.abs(sim.way)) / 0.8, 0, 0.45) : 0.85;
    helm.throttle = clamp(this.lever, -most, most); helm.steer = side;
    // A strong fish tows the boat.
    if (s.phase === 'fight' && s.hooked) { const t = s.tether, d = V(t.pos.x - t.tip.x, 0, t.pos.z - t.tip.z).normalize().multiplyScalar(Math.min(t.tension, 400)); sim.push(d.x, d.z, sim.x + sim.fx * def.length * 0.2, sim.z + sim.fz * def.length * 0.2); }
    sim.load.x = this.spot.x; sim.load.z = -this.spot.z;
    if (paddle && this.inside && live && hands) this.pull(dt, c); else this.blades = null;
  }
  /** Where the lever is, also while the line holds the speed down. */
  lever = 0; private told = false;
  /** The line in the water limits the speed. */
  governed = false;
  /** How much the hands are on the helm, 0 to 1. */
  private held = 0; private spread = 0.36;

  /** Someone in a headset closes both hands around the paddle and pulls it through the water. */
  private pull(dt: number, c: Craft) {
    const { game } = this, [a, b] = [game.xr.grip('left'), game.xr.grip('right')], { sim } = c;
    if (!a || !b || !game.xr.squeeze.every(Boolean) || game.session.phase === 'fight') { this.blades = null; return; }
    const l = a.getWorldPosition(V(0, 0, 0)), r = b.getWorldPosition(V(0, 0, 0)), axis = r.clone().sub(l), wide = axis.length();
    if (wide < 0.3 || wide > 1.35) { this.blades = null; return; }
    axis.divideScalar(wide); const mid = l.add(r).multiplyScalar(0.5), tips: [THREE.Vector3, THREE.Vector3] = [mid.clone().addScaledVector(axis, -0.9), mid.clone().addScaledVector(axis, 0.9)], old = this.blades;
    this.blades = tips; this.busy = 0.7; this.spread = wide / 2;
    if (!old || dt <= 0) return;
    const flow = game.field.flow(sim.x, sim.z, this.flow), fx = flow.x, fz = flow.z;
    tips.forEach((p, i) => {
      const deep = smoothstep(0.02, -0.28, p.y - sim.y), v = p.clone().sub(old[i]).divideScalar(dt).setY(0); v.x -= fx; v.z -= fz;
      const speed = v.length(), force = Math.min(70 * speed, 220) * deep;
      if (deep > 0.05 && speed > 0.05) { sim.push((-v.x / speed) * force, (-v.z / speed) * force, p.x, p.z); if (sim.moored) sim.moored = false; }
      const wet = deep > 0.15; if (wet && !this.wet[i]) this.dip(p.x, p.z, clamp(speed / 2.5)); this.wet[i] = wet;
      if (wet) game.xr.pulse(clamp(force / 220), 20, i ? 'right' : 'left');
    });
  }
  private dip(x: number, z: number, strength: number) { const { game } = this; game.water.ripples.add(x, z, 0.12, -0.03 - 0.03 * strength); game.drops.burst(x, z, 0.08 + 0.14 * strength); game.audio.splash(0.05 + 0.1 * strength, 950, { x, y: 0, z }); }

  /** The boat moved, so the player did too. */
  private bring(dt: number, c: Craft, was: { x: number; z: number; yaw: number }) {
    const { game, spot } = this, { player } = game, { sim, deck } = c, rig0 = player.rig.position.clone();
    const g = this.glide;
    if (g?.to) { const k = smoothstep(0, 1, g.t / g.long); sim.x = lerp(g.boat.x, g.to.x, k); sim.z = lerp(g.boat.z, g.to.z, k); }
    const turn = sim.yaw - was.yaw;
    if (g) {
      g.t += dt; const k = smoothstep(0, 1, g.t / g.long);
      const to = this.atHelm ? V(deck.helm.x, deck.helm.feet.y, deck.helm.z) : spot.clone(), at = g.from.clone().lerp(to, k); at.y += Math.sin(Math.PI * k) * g.hop;
      player.feet.copy(this.world(c, at.x, at.y, at.z));
      // Turn to the bow on the way.
      if (g.face) { const off = THREE.MathUtils.euclideanModulo(sim.yaw - player.yaw + Math.PI, 2 * Math.PI) - Math.PI; game.desktop.carry(off * damp(5, dt)); }
      if (g.t >= g.long) { this.glide = null; if (this.atHelm) this.sit(c); }
    } else {
      if (!this.atHelm) { const s = Math.sin(was.yaw), k = Math.cos(was.yaw), dx = player.feet.x - this.stood.x, dz = player.feet.z - this.stood.z; spot.x += dx * k - dz * s; spot.z += dx * s + dz * k; spot.y = deck.floor(spot.x, spot.z) ?? spot.y; }
      player.feet.copy(this.world(c, spot.x, spot.y, spot.z));
    }
    this.stood.copy(player.feet);
    if (this.inside) {
      // The whole room turns with the boat.
      const rel = rig0.clone().sub(V(was.x, 0, was.z)).applyAxisAngle(UP, turn);
      player.rig.position.set(sim.x + rel.x, player.feet.y + player.lift, sim.z + rel.z); player.rig.rotation.y += turn; player.yaw += turn;
      game.xr.swept = clamp(Math.abs(sim.spin) * 0.7 + Math.abs(sim.speed) * 0.05);
    } else { player.rig.position.copy(player.feet); player.yaw += turn; game.desktop.carry(turn); }
    player.rig.updateMatrixWorld(true);
    game.session.carry(rig0, player.rig.position, turn);
    const go = (p: THREE.Vector3) => { const y = p.y; p.sub(V(was.x, 0, was.z)).applyAxisAngle(UP, turn).add(V(sim.x, 0, sim.z)); p.y = y; };
    game.body.carry(go, turn); game.hold?.carry(go, turn);
    this.ride(c);
  }
  /** Height of the eyes above the feet at the helm. */
  private high(c: Craft) { return eyesAt(c.deck) - c.deck.helm.feet.y; }
  /** Go where a big fish can lie on the deck. Returns where the eyes will be, and which way they look, or null if one stays where one is. */
  makeRoom(): { eye: THREE.Vector3; yaw: number } | null {
    const c = this.craft, to = c?.deck.clear;
    if (!c || !to) return null;
    const from = this.spot.clone(), low = this.atHelm ? this.high(c) : STAND;
    this.halt(); c.sim.lever = 0; this.spot.set(to.x, c.deck.floor(to.x, to.z) ?? 0, to.z);
    if (this.inside) { this.blink = 1; this.settle(c); this.game.player.yaw = c.sim.yaw; } else this.glide = { t: 0, long: 0.6, from, boat: V(0, 0, 0), to: null, hop: 0.05, eyes: [low, STAND], face: true };
    return { eye: this.world(c, this.spot.x, this.spot.y + 0.98, this.spot.z), yaw: c.sim.yaw };
  }
  /** Where the boat last put the feet. Whatever is different now, the player has walked. */
  private readonly stood = new THREE.Vector3();
  /** What the controls need to know about the boat. */
  private ride(c: Craft) {
    const { player } = this.game, { sim } = c, a = player.yaw - sim.yaw, calm = 0.6, g = this.glide, high = g ? lerp(...g.eyes, smoothstep(0, 1, g.t / g.long)) : this.atHelm ? this.high(c) : STAND;
    player.ride = { fixed: this.atHelm || !!g, eye: high, pitch: this.inside ? 0 : (sim.pitch * Math.cos(a) + sim.roll * Math.sin(a)) * calm, roll: this.inside ? 0 : -(sim.roll * Math.cos(a) - sim.pitch * Math.sin(a)) * calm };
  }

  /** White water behind a boat, rings around it and spray at the bow. */
  private trail(c: Craft, mine: boolean) {
    const { game } = this, { sim, def, tail } = c, half = def.length / 2, way = Math.abs(sim.way), stern = sim.toWorld(0, half + 0.1), step = Math.hypot(stern.x - tail.x, stern.z - tail.z);
    if (step > 6) { tail.set(stern.x, 0, stern.z); return; }
    if (sim.events.stroke && mine && !this.blades) { const p = sim.toWorld(sim.events.stroke * 0.62, c.deck.helm.z - 0.75); this.dip(p.x, p.z, 0.6); game.audio.splash(0.13, 700, { x: p.x, y: 0, z: p.z }); }
    if (step < 0.18) return;
    const fast = sim.motor ? clamp(way / 6) : 0, { wake, ripples } = game.water;
    if (sim.motor) {
      wake.add(tail.x, tail.z, stern.x, stern.z, 0.3 + def.beam * 0.36 * fast, clamp(0.12 + 0.5 * Math.abs(sim.power) + 0.5 * fast));
      // The bow throws the water to both sides.
      if (way > 1.6) for (const e of [-1, 1]) { const back = lerp(-0.55, 0.45, sim.plane) * half, p = sim.toWorld(e * (sim.width(-back / half) + 0.12), back), q = sim.toWorld(e * (sim.width(-back / half) + 0.2 + 0.25 * fast), back + step); wake.add(p.x, p.z, q.x, q.z, 0.16 + 0.16 * fast, 0.2 + 0.6 * fast); if (Math.random() < fast * 0.5 * step) game.drops.burst(p.x, p.z, 0.16 + 0.3 * fast); }
    } else if (way > 0.9) wake.add(tail.x, tail.z, stern.x, stern.z, 0.12, 0.05 * way);
    const bow = sim.toWorld(0, -half * 0.86), push = clamp(way / 4); ripples.add(bow.x, bow.z, 0.22 + def.beam * 0.14, 0.012 + 0.05 * push); ripples.add(stern.x, stern.z, 0.2 + def.beam * 0.1, -0.012 - 0.045 * push);
    tail.set(stern.x, 0, stern.z);
  }

  /** After the player moved: the rod goes into its holder while the hands are busy. */
  hold(dt: number, input: AnglerInput) {
    const c = this.craft, s = this.game.session; input.trolling = 0;
    if (!c || this.step) { this.stowed = 0; return; }
    const { sim, deck } = c, fish = s.phase === 'landed' && s.hooked ? freesRod(holdKind(s.hooked.species, s.hooked.length, s.hooked.weight)) : false;
    // In a kayak there is no room to lay it down, and whoever lifts a fish needs both hands too.
    const want = s.phase === 'fight' || s.phase === 'flying' || this.game.desktop.charge !== null ? 0 : this.busy > 0 || fish ? 1 : 0;
    this.stowed += (want - this.stowed) * damp(want ? 7 : 9, dt); if (this.stowed < 0.004) this.stowed = 0;
    const k = smoothstep(0, 1, this.stowed);
    if (Math.abs(sim.way) > 0.3 && s.phase === 'fishing' && k > 0.5) input.trolling = Math.abs(sim.way);
    if (!k) return;
    const [x, y, z] = deck.holder.at, at = this.world(c, x, y, z), axis = V(...deck.holder.axis).normalize().applyEuler(this.lean);
    input.rodBase.lerp(at, k); input.rodAxis.lerp(axis, k).normalize();
    if (k > 0.5) { input.reel = 0; input.release = null; }
  }

  /** Put the models where the boats are. */
  show(dt: number) {
    const { game } = this, light = clamp(game.env.daylight), c = this.craft;
    for (const k of this.crafts) {
      const { sim, model } = k, g = model.group, mine = k === c, power = mine ? sim.power : 0;
      g.position.set(sim.x, sim.y, sim.z); g.rotation.copy(this.lean.set(sim.pitch, sim.yaw, -sim.roll));
      model.move({ dt, power: sim.motor || mine ? power : 0, lever: mine ? this.lever : 0, rudder: sim.rudder, on: mine && this.running });
      if (model.screen && k.sounder && (mine || k.drawn < 0)) {
        if (!k.sounder.pings.length) k.sounder.update(1, sim.x, sim.z, []);
        if (k.drawn !== k.sounder.count) { k.drawn = k.sounder.count; const p = model.screen.canvas.getContext('2d')!; if (mine) drawSounder(p, k.sounder, `${(Math.abs(sim.speed) * 3.6).toFixed(1)} km/h`, game.location.waterTemp); else { p.fillStyle = '#05070a'; p.fillRect(0, 0, 384, 240); } model.screen.shown(light); }
      }
      if (model.paddle) this.lay(dt, k, model.paddle, mine);
      g.updateMatrixWorld(true);
    }
    const loud = c && !this.step ? c : null;
    game.audio.boat(loud ? { at: this.world(loud, 0, 0.4, loud.sim.motor ? loud.def.length / 2 : 0), on: this.running, power: loud.sim.power, speed: clamp(Math.abs(loud.sim.way) / (loud.sim.motor ? 9 : 5)), big: loud.def.drive === 'wheel' } : null);
    if (this.blink > 0) { this.blink = Math.max(0, this.blink - dt / 0.35); game.veil.black = this.blink; }
  }
  /** The paddle: in the hands, across the lap, or where it is kept. */
  private lay(dt: number, c: Craft, paddle: THREE.Group, mine: boolean) {
    const rest = this.rests.get(c)!, { helm } = c.deck, seat = helm.seat!;
    const at = rest.at.clone(), turn = rest.turn.clone();
    if (mine && c.def.drive === 'paddle') {
      if (this.blades) {
        // It lies in the real hands.
        const inv = c.model.group.quaternion.clone().invert(), [l, r] = this.blades, x = r.clone().sub(l).normalize().applyQuaternion(inv), mid = l.clone().add(r).multiplyScalar(0.5).sub(c.model.group.position).applyQuaternion(inv);
        paddle.position.copy(mid); paddle.quaternion.setFromUnitVectors(V(1, 0, 0), x); return;
      }
      const { session: s } = this.game, big = s.phase === 'landed' && s.hooked && holdKind(s.hooked.species, s.hooked.length, s.hooked.weight) === 'ground';
      // Across the lap, or out of the way of a big fish.
      if (big) { at.set(-0.4, 0.24, -0.1); turn.setFromEuler(new THREE.Euler(Math.PI / 2, Math.PI / 2, 0, 'YXZ')); } else { at.set(0, seat + 0.235, helm.z - 0.42); turn.setFromEuler(new THREE.Euler(0, 0.05, 0)); }
      const k = smoothstep(0, 1, this.stowed) * Number(this.busy > -0.4 && !big), th = c.sim.stroke * 2 * Math.PI, go = Math.min(1, Math.max(Math.abs(c.sim.power), Math.abs(c.sim.rudder)) * 1.6), dir = c.sim.power < -0.1 ? -1 : 1;
      at.lerp(V(0, seat + 0.36, helm.z - 0.44), k); turn.slerp(new THREE.Quaternion().setFromEuler(new THREE.Euler(0.25, dir * 0.7 * Math.cos(th) * go, -0.62 * Math.sin(th) * go, 'YXZ')), k);
    }
    const s = damp(16, dt); paddle.position.lerp(at, s); paddle.quaternion.slerp(turn, s);
  }

  /** How the player sits, or null when they stand. */
  get seat(): Seat | null {
    const c = this.craft, h = c?.deck.helm;
    if (!c || !h || h.seat === null || !this.atHelm || this.step || (this.glide && this.glide.t < this.glide.long * 0.5)) return null;
    const boot = (e: number) => { const p = c.model.pedal(e); return p ? p.add(V(0, 0.07, 0)) : this.world(c, h.x + e * 0.15, h.feet.y + 0.07, h.feet.z); };
    return { hips: this.world(c, h.x, h.seat + 0.11, h.z), boots: [boot(-1), boot(1)], yaw: c.sim.yaw, tip: c.def.kind === 'kayak' ? 0.9 : 0.1 };
  }
  /** What a hand holds instead of hanging down or holding the rod: -1 is the left one. */
  grip(side: -1 | 1): (Grasp & { weight: number }) | null {
    const c = this.craft;
    if (!c || !this.atHelm || this.step || this.glide) return null;
    const q = c.model.group.quaternion, make = (at: THREE.Vector3, thumb: THREE.Vector3, wrist: THREE.Vector3, weight: number) => ({ at, turn: q.clone().multiply(grasp(thumb, wrist)), weight }), k = smoothstep(0, 1, this.stowed) * Number(this.game.session.phase !== 'landed');
    // In a headset the free hand is the player's own. It takes hold only while the stick steers.
    const steady = this.inside && side === (this.game.xr.freeHand === 'right' ? 1 : -1) ? this.held : 1;
    if (c.def.drive === 'paddle') {
      const p = c.model.paddle!, g = make(p.localToWorld(V(side * (this.blades ? this.spread : 0.36), 0, 0)), V(-side, 0, 0).applyQuaternion(p.quaternion), V(0, 0.35, 1), k); return k > 0 ? g : null;
    }
    const spot = side < 0 ? c.model.spots.left : c.model.spots.right; if (!spot) return null;
    const at = c.model.group.localToWorld(spot.clone());
    if (c.def.drive === 'wheel') return side < 0 ? make(at, V(0.55, 0.8, 0.2), V(-0.2, -0.1, 1), steady) : k > 0 ? make(at, V(-1, 0.1, 0), V(0, 0.4, 1), k) : null;
    return c.def.drive === 'tiller' ? make(at, V(0, 0, -1), V(1, 0.3, 0), steady) : make(at, V(0.1, 1, -0.25), V(-0.2, 0.2, 1), steady);
  }
}
