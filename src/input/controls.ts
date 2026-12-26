import * as THREE from 'three';
import type { Session, AnglerInput } from '../sim/session';
import { clamp, damp, lerp, smoothstep } from '../core/math';
import { freesRod, holdKind, type HoldKind } from '../sim/hold';
import { castDirection, castPower, LEAST, SWEET } from './cast';
import { Comfort } from './comfort';
import { IceStance } from './iceStance';
import { MouseLook } from './look';
import { REEL_DEFAULT, reelTurns } from './reel';

const STRIDE = 0.35;
/** How far a head can lean out before the feet follow, metres. */
const LEAN = 0.24;
/** Eyes of someone who stands, and of someone who kneels. */
const STANDING = 1.62, KNEELING = 0.98;
const UP = new THREE.Vector3(0, 1, 0);
/** Field of view on the desktop, degrees from top to bottom. */
export const VIEW = 62;

/** What the boat under the player does to them. */
export interface Ride { fixed: boolean; eye: number; /** How the view leans with the boat, for a flat screen: forward or back, and to the side. */ pitch: number; roll: number }

/** The body of the player. The camera is a child of it, so a headset moves inside it. */
export class Player {
  readonly rig = new THREE.Group();
  /** Where the feet are, in the world. On the desktop that is the rig. In a headset the rig is the room, and the feet go with the head. */
  readonly feet = new THREE.Vector3();
  /** The way the player faces. */
  yaw = 0;
  /** Raises the room for someone in a chair, metres. */
  lift = 0;
  /** Set when the player was put somewhere, instead of walking there. */
  placed = true;
  /** In a boat. `fixed` = at the helm, where the keys drive the boat. `eye` = height of the eyes above the feet there. */
  ride: Ride | null = null;
  private bob = 0;
  constructor(readonly camera: THREE.PerspectiveCamera, private ground: (x: number, z: number) => number) { this.rig.add(camera); }
  place(x: number, z: number, heading: number) { this.placed = true; this.yaw = (-heading * Math.PI) / 180; this.feet.set(x, this.ground(x, z), z); this.rig.position.copy(this.feet); this.rig.rotation.y = this.yaw; }
  /** Judge the climb over a stride, not over one frame: a step onto a jetty is fine, a cliff is not. */
  private open(x: number, z: number) {
    const p = this.feet, d = Math.hypot(x - p.x, z - p.z);
    if (d < 1e-6) return false;
    const k = STRIDE / d, ahead = this.ground(p.x + (x - p.x) * k, p.z + (z - p.z) * k);
    return this.ground(x, z) > -0.85 && ahead - this.ground(p.x, p.z) < STRIDE * 1.3 && (!!this.ride || Math.hypot(x, z) < 90);
  }
  /** Walk on land and wade to the hips. */
  move(dx: number, dz: number, dt: number) {
    if (this.ride?.fixed) { this.rig.position.y = this.feet.y + this.lift; return 0; }
    const p = this.feet, x0 = p.x, z0 = p.z, slow = clamp(1 + this.ground(p.x, p.z) * 0.7, 0.35, 1);
    const nx = p.x + dx * slow * dt, nz = p.z + dz * slow * dt;
    if (this.open(nx, nz)) { p.x = nx; p.z = nz; } else if (this.open(nx, p.z)) p.x = nx; else if (this.open(p.x, nz)) p.z = nz;
    const sp = Math.hypot(dx, dz);
    this.bob += sp * dt * 5.2;
    p.y += (this.ground(p.x, p.z) - p.y) * damp(9, dt);
    this.rig.position.x += p.x - x0; this.rig.position.z += p.z - z0; this.rig.position.y = p.y + this.lift;
    return sp > 0.1 ? Math.sin(this.bob) * 0.014 : 0;
  }
  /** The head has moved by itself, in the room of the player. The feet come along, but not over an edge: there one only leans out. */
  follow(x: number, z: number) {
    if (this.ride?.fixed) return;
    const p = this.feet, d = Math.hypot(x - p.x, z - p.z);
    if (d <= LEAN) return;
    const k = (d - LEAN) / d, nx = p.x + (x - p.x) * k, nz = p.z + (z - p.z) * k;
    if (this.open(nx, nz) && this.ground(nx, nz) > this.ground(p.x, p.z) - STRIDE * 1.3) { p.x = nx; p.z = nz; }
  }
}

/** How the landed fish is held, or null. */
const holding = (s: Session): HoldKind | null => (s.phase === 'landed' && s.hooked ? holdKind(s.hooked.species, s.hooked.length, s.hooked.weight) : null);

/** The rod while both hands are busy: under the arm, or on the ground beside someone who kneels. */
class Tuck {
  private weight = 0; private low = 0;
  update(dt: number, kind: HoldKind | null, eye: THREE.Vector3, feet: number, yaw: number, out: AnglerInput, side = 1) {
    this.weight += ((kind && freesRod(kind) ? 1 : 0) - this.weight) * damp(9, dt);
    if (kind) this.low = kind === 'ground' ? 1 : 0;
    const k = smoothstep(0, 1, this.weight); if (k < 0.002) return;
    const at = (x: number, y: number, z: number) => new THREE.Vector3(x * side, y, z).applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    const base = this.low ? at(0.62, 0, -0.05).add(eye).setY(feet + 0.09) : at(0.25, -0.43, 0.02).add(eye);
    out.rodBase.lerp(base, k); out.rodAxis.lerp(this.low ? at(0.45, 0.02, -1).normalize() : at(0.42, 0.2, -1).normalize(), k).normalize();
  }
}

export interface Controls {
  /** Fill in the input for the simulation. */
  update(dt: number, session: Session, out: AnglerInput): void;
  /** Cast power while charging, 0..1, or null. */
  charge: number | null;
}

export class DesktopControls implements Controls {
  charge: number | null = null;
  enabled = false;
  /** Multiplies the mouse speed. */
  mouse = Number(localStorage.getItem('f4r.mouse')) || 1;
  reelSpeed = REEL_DEFAULT;
  private keys = new Set<string>();
  private look = new MouseLook();
  readonly stance = new IceStance();
  private tuck = new Tuck();
  /** Looking closely at the float, 0..1. */
  zoom = 0; private peer = false;
  /** 1 when kneeling beside a big fish. */
  private crouch = 0;
  /** The left button must come up before it does the next thing: drop the lure, then reel. */
  private spent = false;
  private left = false; private right = false;
  private rod = { pitch: 0.75, yaw: -0.12, x: 0 };
  private swing = -1; private power = 0;
  /** Seconds that the cast has been loading. */
  private loading = 0;
  /** While the right button is down the mouse moves the rod: radians to the right, and up. */
  private side = 0; private tilt = 0; private leaning = false;
  /** A jolt of the view, 0..1, for a strike or a line that parts. */
  private jolt = 0; private readonly calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  private lag = new THREE.Vector2();
  private pending: AnglerInput['action'] = null;
  onMenu: () => void = () => {};
  onLamp: () => void = () => {};
  /** The knob of the drag moved by one click. */
  onDrag: () => void = () => {};
  /** Put the rod on its stand or take it, and throw groundbait. */
  onStand: () => void = () => {}; onFeed: () => void = () => {};
  /** Do what is offered (E), the other thing that is offered (Q), and the anchor (G). */
  onDeed: (key: 'E' | 'Q' | 'G') => void = () => {};
  /** What the keys ask of a boat: ahead or astern, and to the side. */
  readonly steer = { throttle: 0, steer: 0 };
  /** What the player stands on has turned. */
  carry(turn: number) { this.look.carry(turn); }

  constructor(private player: Player, private canvas: HTMLCanvasElement, private toggleHelp: () => void) {
    addEventListener('keydown', (e) => {
      if (!this.enabled || e.repeat) return;
      this.keys.add(e.code);
      if (e.code === 'Space') { this.pending = 'land'; e.preventDefault(); }
      if (e.code === 'KeyE') { this.pending = 'keep'; this.onDeed('E'); }
      if (e.code === 'KeyQ') { this.pending = 'release'; this.onDeed('Q'); }
      if (e.code === 'KeyG') this.onDeed('G');
      if (e.code === 'KeyC') this.stance.kneeling = !this.stance.kneeling;
      if (e.code === 'KeyL') this.onLamp();
      if (e.code === 'KeyN') this.onStand();
      if (e.code === 'KeyV') this.onFeed();
      if (e.code === 'KeyH') this.toggleHelp();
      if (e.code === 'Tab') { e.preventDefault(); this.onMenu(); }
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => { this.keys.clear(); this.left = this.right = this.peer = false; });
    canvas.addEventListener('mousedown', (e) => {
      if (!this.enabled) return;
      if (document.pointerLockElement !== canvas) { void this.lock(); }
      if (e.button === 0) this.left = true;
      if (e.button === 2) this.right = true;
      if (e.button === 1 && document.pointerLockElement === canvas) { this.peer = true; e.preventDefault(); }
    });
    addEventListener('mouseup', (e) => { if (e.button === 0) this.left = false; if (e.button === 2) this.right = false; if (e.button === 1) this.peer = false; });
    document.addEventListener('pointerlockchange', () => { if (document.pointerLockElement === canvas) this.look.locked(); });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('mousemove', (e) => {
      if (!this.enabled || (document.pointerLockElement !== canvas && !(e.buttons & 4))) return;
      const k = 0.0021 * this.mouse * (this.player.camera.fov / 65);
      // The rod goes where the hand pulls, and the eyes follow it a little.
      const eyes = this.leaning ? 0.3 : 1;
      if (!this.look.move(e.movementX * eyes, e.movementY * eyes, k)) return;
      if (this.leaning) { this.side = clamp(this.side + e.movementX * k * 1.7, -1.25, 1.25); this.tilt = clamp(this.tilt - e.movementY * k * 1.7, -0.9, 0.2); return; }
      this.lag.x = clamp(this.lag.x + e.movementX * 0.0005, -0.16, 0.16);
      this.lag.y = clamp(this.lag.y + e.movementY * 0.0004, -0.12, 0.12);
    });
    canvas.addEventListener('wheel', (e) => { if (this.enabled) this.reelSpeed = clamp(this.reelSpeed - Math.sign(e.deltaY) * 0.06, 0.1, 1); }, { passive: true });
  }
  async lock() {
    // Raw movement has no pointer acceleration, and none of the jumps that come with it. Not every system offers it.
    try { await this.canvas.requestPointerLock({ unadjustedMovement: true }); }
    catch { try { await this.canvas.requestPointerLock(); } catch { /* The browser may refuse; dragging still works. */ } }
  }
  /** Look straight at something, without easing. */
  setPitch(p: number) { this.look.set(this.player.yaw, p); }
  reset() { this.left = this.right = this.peer = false; this.charge = null; this.swing = -1; this.loading = 0; this.keys.clear(); }
  /** Shake the view, as a jerk on the rod does. */
  kick(strength: number) { if (!this.calm) this.jolt = Math.max(this.jolt, strength); }
  /** Where the cast goes that is being loaded, or null. */
  get aim() { return (this.charge ?? 0) < LEAST ? null : { direction: castDirection(this.look.pitch, this.player.yaw), power: this.charge!, clean: this.charge! >= SWEET }; }

  /** Hold Z to look closely at the float, the lure or the fish. The eyes follow it. */
  private peek(dt: number, s: Session) {
    const { player, look } = this, cam = player.camera, out = s.phase === 'flying' || s.phase === 'fishing' || s.phase === 'fight', on = (this.keys.has('KeyZ') || this.peer) && s.phase !== 'landed';
    this.zoom += ((on ? 1 : 0) - this.zoom) * damp(9, dt);
    if (on && out) {
      const to = s.tether.pos.clone().setY(Math.max(s.tether.pos.y, 0)).sub(cam.getWorldPosition(new THREE.Vector3())), flat = Math.hypot(to.x, to.z);
      if (flat > 1.5) look.aim(Math.atan2(-to.x, -to.z), Math.atan2(to.y, flat), damp(7, dt));
    }
    this.jolt *= Math.exp(-6 * dt); if (this.jolt < 0.004) this.jolt = 0;
    const fov = lerp(VIEW, VIEW * 0.3, smoothstep(0, 1, this.zoom)) - this.jolt * 5;
    if (Math.abs(cam.fov - fov) > 0.01) { cam.fov = fov; cam.updateProjectionMatrix(); }
  }

  update(dt: number, s: Session, out: AnglerInput) {
    const { player, keys, look } = this, cam = player.camera;
    if (player.placed) { player.placed = false; look.set(player.yaw, look.pitch); }
    const hold = holding(s), stay = hold === 'ground' ? 0 : 1;
    // Going down on the knees, one looks at the fish.
    if (!stay && this.crouch < 0.93) look.drift(-0.62, damp(4, dt));
    const yaw0 = player.yaw, from = player.rig.position.clone();
    this.peek(dt, s);
    look.update(dt);
    player.yaw = look.yaw;
    const f = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0), r = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
    const { ride } = player; this.steer.throttle = ride?.fixed ? f : 0; this.steer.steer = ride?.fixed ? r : 0;
    const sp = (stay * (keys.has('ShiftLeft') && !ride ? 3.4 : ride ? 1.4 : 1.7)) / Math.max(1, Math.hypot(f, r)), sn = Math.sin(player.yaw), cs = Math.cos(player.yaw);
    const bob = player.move((-sn * f + cs * r) * sp, (-cs * f - sn * r) * sp, dt);
    const { ice } = s, held = ice ? this.stance.weight : 0;
    if (!ice || Math.abs(f) + Math.abs(r) > 0) this.stance.kneeling = false;
    s.carry(from, player.rig.position, player.yaw - yaw0, 1 - held);
    player.rig.rotation.set(ride?.pitch ?? 0, player.yaw, ride?.roll ?? 0, 'YXZ');
    this.crouch += (1 - stay - this.crouch) * damp(3.5, dt);
    const stand = ice ? this.stance.eye : ride?.fixed ? ride.eye : 1.66;
    cam.position.set(0, lerp(stand, Math.min(stand, 0.98), smoothstep(0, 1, this.crouch)) + bob, 0);
    if (ice) cam.position.add(this.stance.lean);
    cam.rotation.set(look.pitch + this.jolt * 0.035 * Math.cos(this.jolt * 14), 0, this.jolt * 0.02 * Math.sin(this.jolt * 23), 'YXZ');
    const drag = s.tether.drag, dial = (keys.has('KeyR') ? 1 : 0) - (keys.has('KeyF') ? 1 : 0);
    if (dial) { s.tether.drag = clamp(drag + dial * dt * 0.35, 0.03, 1); if (Math.floor(drag * 25) !== Math.floor(s.tether.drag * 25)) this.onDrag(); }
    this.lag.multiplyScalar(1 - damp(5, dt));

    // Where the rod points, as pitch and yaw against the view.
    let pitch = 0.62, yaw = -0.05, rate = 7;
    out.release = null; out.pay = false; out.drill = null; out.brake = this.right && s.phase === 'flying';
    this.leaning = this.right && !ice && (s.phase === 'fishing' || s.phase === 'fight');
    if (!this.leaning) { const k = damp(9, dt); this.side -= this.side * k; this.tilt -= this.tilt * k; }
    if (!this.left) this.spent = false;
    if (ice) {
      if (s.phase === 'ready') {
        pitch = 0.5; yaw = -0.1;
        if (keys.has('KeyG')) out.drill = player.rig.position.clone().add(new THREE.Vector3(-sn, 0, -cs).multiplyScalar(0.8));
        else if (this.left && !this.spent) { this.spent = true; out.release = { direction: new THREE.Vector3(0, -1, 0), power: 0 }; }
      }
      out.pay = keys.has('KeyX');
    } else if (s.phase === 'ready') {
      pitch = 0.95; yaw = -0.2;
      if (this.swing >= 0) {
        this.swing += dt;
        const t = this.swing / 0.2;
        pitch = lerp(2.35, 0.5, Math.min(t, 1)); rate = 40;
        if (t >= 1) {
          out.release = { direction: castDirection(look.pitch, player.yaw), power: this.power, clean: this.power >= SWEET };
          this.swing = -1;
        }
      } else if (this.left) { this.charge = castPower((this.loading += dt)); pitch = 0.95 + 1.35 * this.charge; yaw = -0.12; }
      else if (this.charge !== null) { this.power = this.charge; this.charge = null; this.loading = 0; if (this.power > LEAST) this.swing = 0; }
    } else {
      this.charge = null;
      if (s.phase === 'flying') { pitch = 0.42; yaw = 0; }
      if (s.phase === 'fight') pitch = 0.85;
      if (this.right) { pitch = 1.42 - Math.abs(this.side) * 0.85 + this.tilt; yaw = -this.side; rate = 11; }
      if (s.phase === 'landed') { pitch = 1.1; yaw = -0.55; }
    }
    const k = damp(rate, dt);
    this.rod.pitch += (pitch - this.rod.pitch) * k; this.rod.yaw += (yaw - this.rod.yaw) * k;
    this.rod.x += ((this.swing >= 0 || (this.charge ?? 0) > 0 ? 0.2 : 0.27) - this.rod.x) * damp(8, dt);
    const reeling = this.left && !this.spent && (s.phase === 'fishing' || s.phase === 'fight' || s.phase === 'flying');
    out.reel = reeling ? reelTurns(this.reelSpeed, s.phase === 'fight') : 0;
    const back = Math.max(0, this.rod.pitch - 1.35) * 0.18, view = new THREE.Euler(look.pitch * 0.55, player.yaw, 0, 'YXZ');
    const shake = s.phase === 'fight' ? s.tether.tension * 0.00012 : 0;
    out.rodBase.set(this.rod.x + (Math.random() - 0.5) * shake, -0.36 + back + (Math.random() - 0.5) * shake + (reeling ? Math.sin(performance.now() * 0.02) * 0.0015 : 0), -0.52 + back).applyEuler(view).add(cam.getWorldPosition(new THREE.Vector3()));
    out.rodAxis.set(0, 0, -1).applyEuler(new THREE.Euler(look.pitch * 0.75 + this.rod.pitch - this.lag.y, player.yaw + this.rod.yaw + this.lag.x, 0, 'YXZ')).normalize();
    if (ice) {
      const lift = this.right ? 1.05 : s.phase === 'fight' ? 0.6 : 0.15;
      this.stance.update(dt, ice, player.rig.position, player.yaw, s.tether.rod.length, lift - this.lag.y * 1.5 + (s.phase === 'fight' ? (Math.random() - 0.5) * shake * 4 : 0), out.rodBase, out.rodAxis);
    }
    out.action = this.pending; this.pending = null;
    cam.getWorldPosition(out.angler);
    this.tuck.update(dt, hold, out.angler, player.feet.y, player.yaw, out);
  }
}

/** Headset play: cast with a real swing, wind the reel by turning the other hand, or hold the left trigger. */
export class XRControls implements Controls {
  charge: number | null = null;
  readonly grips: THREE.Group[];
  /** Index of the controller that holds the rod. */
  get rodHand() { return this.comfort.settings.rodHand; }
  get freeHand() { return this.rodHand === 'right' ? 'left' as const : 'right' as const; }
  readonly comfort = new Comfort();
  /** How fast the stick carries the player, 0..1. Real steps do not count. */
  gliding = 0;
  /** How hard a boat swings or shoves the player about, 0..1. */
  swept = 0;
  /** The angle of the hand on the handle of the reel, in turns, or null when it is not there. */
  handle: number | null = null;
  /** Put the head over the feet in the next frame. */
  private fresh = true;
  private tuck = new Tuck();
  private sources: (XRInputSource | null)[] = [null, null];
  private held = false; private snapReady = true;
  private crank: number | null = null; private spin = 0;
  private buttons = new Map<string, boolean>();
  /** What the stick of the free hand asks of a boat. */
  readonly steer = { throttle: 0, steer: 0 };
  /** The stick of the rod hand was pulled back. */
  onAnchor: () => void = () => {};
  /** Which hands are closed: the free one and the one with the rod. */
  squeeze: [boolean, boolean] = [false, false];
  onMenu: () => void = () => {};
  onLamp: () => void = () => {};

  constructor(renderer: THREE.WebGLRenderer, private player: Player) {
    this.grips = [0, 1].map((i) => {
      const g = renderer.xr.getControllerGrip(i);
      g.addEventListener('connected', (e) => { this.sources[i] = (e as unknown as { data: XRInputSource }).data; });
      g.addEventListener('disconnected', () => { this.sources[i] = null; });
      player.rig.add(g);
      return g;
    });
  }
  /** Whoever puts on a headset stands anywhere in the room and looks anywhere. Start them at their place, facing the water. */
  arrive() { this.fresh = true; }
  private centre(s: Session) {
    const { player } = this, { camera: cam, rig, feet } = player, d = cam.getWorldDirection(new THREE.Vector3());
    if (Math.hypot(d.x, d.z) > 0.2) rig.rotation.y += player.yaw - Math.atan2(-d.x, -d.z);
    this.chair = this.comfort.settings.seated ? clamp(STANDING - cam.position.y, 0, 1) : 0;
    this.tall = clamp(cam.position.y + this.chair, 1.2, 2.1);
    this.sat = cam.position.y;
    player.lift = this.lift(s);
    rig.updateMatrixWorld(true);
    const head = cam.getWorldPosition(new THREE.Vector3());
    rig.position.x += feet.x - head.x; rig.position.z += feet.z - head.z; rig.position.y = feet.y + player.lift;
  }
  /** What a chair takes away from the height of the player, measured when they arrive. */
  private chair = 0;
  /** The height of the eyes of the player when they stand up straight. */
  tall = STANDING;
  /** Height of the head in the room when the player arrived. */
  private sat = STANDING;
  /** Beside a big fish one kneels, which a chair does not allow. */
  private lift(s: Session) { const { ride } = this.player; if (ride?.fixed && ride.eye < 1.4) return ride.eye - this.sat; return this.chair - (this.comfort.settings.seated && holding(s) === 'ground' ? STANDING - KNEELING : 0); }
  private find(hand: 'left' | 'right') { const i = this.sources.findIndex((s) => s?.handedness === hand); return i < 0 ? null : { grip: this.grips[i], pad: this.sources[i]!.gamepad ?? null }; }
  grip(hand: 'left' | 'right') { return this.find(hand)?.grip ?? null; }
  private pressed(key: string, now: boolean) { const old = this.buttons.get(key) ?? false; this.buttons.set(key, now); return now && !old; }

  pulse(strength: number, ms: number, hand = this.rodHand) {
    const a = (this.find(hand)?.pad as unknown as { hapticActuators?: { pulse(v: number, d: number): void }[] })?.hapticActuators?.[0];
    a?.pulse(clamp(strength), ms);
  }

  update(dt: number, s: Session, out: AnglerInput) {
    const rod = this.find(this.rodHand), other = this.find(this.freeHand);
    const { player } = this, { camera: cam, rig } = player, { smoothTurn } = this.comfort.settings;
    out.release = null; out.action = null; out.reel = 0; this.handle = null;
    const from = rig.position.clone(), yaw0 = rig.rotation.y, first = this.fresh;
    if (this.fresh) { this.fresh = false; this.centre(s); }
    else player.lift += (this.lift(s) - player.lift) * damp(1.5, dt);
    rig.updateMatrixWorld(true);
    const head = cam.getWorldPosition(new THREE.Vector3());
    player.follow(head.x, head.z);
    const axes = (p: Gamepad | null | undefined) => (p ? [p.axes[2] ?? 0, p.axes[3] ?? 0] : [0, 0]);
    const dead = (v: number) => (Math.abs(v) < 0.15 ? 0 : v);
    const btn = (p: Gamepad | null | undefined, i: number) => p?.buttons[i]?.value ?? 0;
    // Walk in the direction of the head.
    const dir = cam.getWorldDirection(new THREE.Vector3()).setY(0).normalize(), [mx, my] = axes(other?.pad).map(dead);
    player.move((dir.x * -my - dir.z * mx) * 1.6, (dir.z * -my + dir.x * mx) * 1.6, dt);
    const [tx, ty] = axes(rod?.pad);
    this.steer.throttle = player.ride?.fixed ? -my : 0; this.steer.steer = player.ride?.fixed ? mx : 0;
    if (this.pressed('back', ty > 0.8 && Math.abs(tx) < 0.5)) this.onAnchor();
    this.squeeze = [btn(other?.pad, 1) > 0.5, btn(rod?.pad, 1) > 0.5];
    let turn = 0;
    if (smoothTurn) turn = -dead(tx) * 1.7 * dt;
    else if (Math.abs(tx) > 0.7 && this.snapReady) { this.snapReady = false; turn = -Math.sign(tx) * (Math.PI / 6); }
    if (Math.abs(tx) < 0.3) this.snapReady = true;
    if (turn) { rig.updateMatrixWorld(true); cam.getWorldPosition(head); rig.position.sub(head).applyAxisAngle(UP, turn).add(head); rig.rotation.y += turn; dir.applyAxisAngle(UP, turn); }
    const glide = Math.max(player.ride?.fixed ? this.swept : Math.hypot(mx, my), smoothTurn ? Math.abs(dead(tx)) : 0);
    this.gliding += (Math.min(1, glide) - this.gliding) * damp(glide > this.gliding ? 8 : 4, dt);
    rig.updateMatrixWorld(true);
    player.yaw = Math.atan2(-dir.x, -dir.z);
    // The rod and what hangs from it go along. Otherwise a turn whips the tip, which counts as a strike and can break the line.
    s.carry(from, rig.position, rig.rotation.y - yaw0);
    cam.getWorldPosition(out.angler);
    if (!rod) {
      // The controller sleeps, or lies out of sight. The rod waits at the hip.
      out.rodBase.set(this.rodHand === 'right' ? 0.24 : -0.24, -0.55, -0.3).applyAxisAngle(UP, player.yaw).add(out.angler);
      out.rodAxis.set(0, 0.75, -0.66).applyAxisAngle(UP, player.yaw).normalize();
      this.held = false; this.crank = null;
      return;
    }
    const q = rod.grip.getWorldQuaternion(new THREE.Quaternion());
    rod.grip.getWorldPosition(out.rodBase);
    // A rod is held at an angle to the fist.
    out.rodAxis.set(0, 0, -1).applyAxisAngle(new THREE.Vector3(1, 0, 0), 0.35).applyQuaternion(q).normalize();

    if (first && s.phase === 'ready') { s.tether.base.copy(out.rodBase); s.tether.axis.copy(out.rodAxis); s.tether.reset(s.tether.lineOut); }
    this.tuck.update(dt, holding(s), out.angler, player.feet.y, player.yaw, out, this.rodHand === 'right' ? 1 : -1);

    // Hold the trigger to pinch the line, swing, and let go.
    const pinch = btn(rod.pad, 0) > 0.5;
    out.pay = false; out.drill = null;
    if (s.ice) {
      // On the ice the trigger opens the reel: once to drop the lure, and held to give more line.
      if (s.phase === 'ready' && pinch && !this.held) out.release = { velocity: new THREE.Vector3() };
      out.pay = pinch && s.phase === 'fishing' && !this.held;
      this.held = pinch && (this.held || s.phase === 'ready');
      if (s.phase === 'ready' && btn(rod.pad, 5) > 0.5) out.drill = out.angler.clone().addScaledVector(dir, 0.6);
    } else if (s.phase === 'ready') {
      if (this.held && !pinch) {
        const v = s.tether.tipVel.clone().multiplyScalar(1.3);
        if (v.length() > 3.5) { v.y = Math.max(v.y, 0) + v.length() * 0.22; out.release = { velocity: v.clampLength(0, 34) }; this.pulse(0.7, 60); }
      }
      this.held = pinch;
    } else this.held = false;

    // Wind: the free hand goes round the axle of the reel while it squeezes.
    let wind = 0;
    if (other) {
      const hand = other.grip.getWorldPosition(new THREE.Vector3()), axle = new THREE.Vector3(1, 0, 0).applyQuaternion(q), hub = out.rodBase.clone().addScaledVector(new THREE.Vector3(0, -1, 0).applyQuaternion(q), 0.09);
      const rel = hand.sub(hub), near = rel.length() < (this.crank === null ? 0.3 : 0.45);
      if (near && btn(other.pad, 1) > 0.4 && !(s.phase === 'landed')) {
        rel.addScaledVector(axle, -rel.dot(axle));
        const up = out.rodAxis, fwd = new THREE.Vector3().crossVectors(axle, up), a = Math.atan2(rel.dot(fwd), rel.dot(up));
        if (this.crank !== null) { let d = a - this.crank; if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; wind = Math.abs(d) / (2 * Math.PI) / dt; }
        this.crank = a; this.handle = -a / (2 * Math.PI);
      } else this.crank = null;
      wind = Math.max(wind, btn(other.pad, 0) * 2.6);
      if (this.pressed('x', btn(other.pad, 4) > 0.5)) s.tether.drag = clamp(s.tether.drag - 0.08, 0.03, 1);
      if (this.pressed('y', btn(other.pad, 5) > 0.5)) s.tether.drag = clamp(s.tether.drag + 0.08, 0.03, 1);
      if (this.pressed('stick', btn(other.pad, 3) > 0.5)) this.onMenu();
    }
    this.spin += (wind - this.spin) * damp(14, dt);
    out.reel = this.spin > 0.05 ? Math.min(this.spin, 4) : 0;
    if (this.pressed('lamp', btn(rod.pad, 3) > 0.5)) this.onLamp();
    if (this.pressed('a', btn(rod.pad, 4) > 0.5)) out.action = s.phase === 'landed' ? 'keep' : 'land';
    if (this.pressed('b', btn(rod.pad, 5) > 0.5)) out.action = 'release';
    if (s.phase === 'fight') this.pulse(clamp(s.tether.tension / s.tether.line.strength) * 0.55, 20);
  }
}
