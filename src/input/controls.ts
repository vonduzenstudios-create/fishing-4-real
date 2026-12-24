import * as THREE from 'three';
import type { Session, AnglerInput } from '../sim/session';
import { clamp, damp, lerp, smoothstep } from '../core/math';
import { freesRod, holdKind, type HoldKind } from '../sim/hold';
import { IceStance } from './iceStance';
import { MouseLook } from './look';
import { REEL_DEFAULT, reelTurns } from './reel';

const STRIDE = 0.35;

/** The body of the player. The camera is a child of it, so a headset moves inside it. */
export class Player {
  readonly rig = new THREE.Group();
  yaw = 0;
  /** Set when the player was put somewhere, instead of walking there. */
  placed = true;
  private bob = 0;
  constructor(readonly camera: THREE.PerspectiveCamera, private ground: (x: number, z: number) => number) { this.rig.add(camera); }
  place(x: number, z: number, heading: number) { this.placed = true; this.yaw = (-heading * Math.PI) / 180; this.rig.position.set(x, this.ground(x, z), z); this.rig.rotation.y = this.yaw; }
  /** Walk on land and wade to the hips. */
  move(dx: number, dz: number, dt: number) {
    const p = this.rig.position, h0 = this.ground(p.x, p.z), slow = clamp(1 + h0 * 0.7, 0.35, 1);
    const nx = p.x + dx * slow * dt, nz = p.z + dz * slow * dt;
    // Judge the climb over a stride, not over one frame: a step onto a jetty is fine, a cliff is not.
    const ok = (x: number, z: number) => {
      const d = Math.hypot(x - p.x, z - p.z);
      if (d < 1e-6) return false;
      const k = STRIDE / d, ahead = this.ground(p.x + (x - p.x) * k, p.z + (z - p.z) * k);
      return this.ground(x, z) > -0.85 && ahead - h0 < STRIDE * 1.3 && Math.hypot(x, z) < 90;
    };
    if (ok(nx, nz)) { p.x = nx; p.z = nz; } else if (ok(nx, p.z)) p.x = nx; else if (ok(p.x, nz)) p.z = nz;
    const sp = Math.hypot(dx, dz);
    this.bob += sp * dt * 5.2;
    p.y += (this.ground(p.x, p.z) - p.y) * damp(9, dt);
    return sp > 0.1 ? Math.sin(this.bob) * 0.014 : 0;
  }
}

/** How the landed fish is held, or null. */
const holding = (s: Session): HoldKind | null => (s.phase === 'landed' && s.hooked ? holdKind(s.hooked.species, s.hooked.length, s.hooked.weight) : null);

/** The rod while both hands are busy: under the arm, or on the ground beside someone who kneels. */
class Tuck {
  private weight = 0; private low = 0;
  update(dt: number, kind: HoldKind | null, eye: THREE.Vector3, feet: number, yaw: number, out: AnglerInput) {
    this.weight += ((kind && freesRod(kind) ? 1 : 0) - this.weight) * damp(9, dt);
    if (kind) this.low = kind === 'ground' ? 1 : 0;
    const k = smoothstep(0, 1, this.weight); if (k < 0.002) return;
    const at = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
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
  /** 1 when kneeling beside a big fish. */
  private crouch = 0;
  /** The left button must come up before it does the next thing: drop the lure, then reel. */
  private spent = false;
  private left = false; private right = false;
  private rod = { pitch: 0.75, yaw: -0.12, x: 0 };
  private swing = -1; private power = 0;
  private lag = new THREE.Vector2();
  private pending: AnglerInput['action'] = null;
  onMenu: () => void = () => {};
  onLamp: () => void = () => {};

  constructor(private player: Player, private canvas: HTMLCanvasElement, private toggleHelp: () => void) {
    addEventListener('keydown', (e) => {
      if (!this.enabled || e.repeat) return;
      this.keys.add(e.code);
      if (e.code === 'Space') { this.pending = 'land'; e.preventDefault(); }
      if (e.code === 'KeyE') this.pending = 'keep';
      if (e.code === 'KeyQ') this.pending = 'release';
      if (e.code === 'KeyC') this.stance.kneeling = !this.stance.kneeling;
      if (e.code === 'KeyL') this.onLamp();
      if (e.code === 'KeyH') this.toggleHelp();
      if (e.code === 'Tab' || e.code === 'KeyM') { e.preventDefault(); this.onMenu(); }
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => { this.keys.clear(); this.left = this.right = false; });
    canvas.addEventListener('mousedown', (e) => {
      if (!this.enabled) return;
      if (document.pointerLockElement !== canvas) { void this.lock(); }
      if (e.button === 0) this.left = true;
      if (e.button === 2) this.right = true;
    });
    addEventListener('mouseup', (e) => { if (e.button === 0) this.left = false; if (e.button === 2) this.right = false; });
    document.addEventListener('pointerlockchange', () => { if (document.pointerLockElement === canvas) this.look.locked(); });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('mousemove', (e) => {
      if (!this.enabled || (document.pointerLockElement !== canvas && !(e.buttons & 4))) return;
      const k = 0.0021 * this.mouse * (this.player.camera.fov / 65);
      if (!this.look.move(e.movementX, e.movementY, k)) return;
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
  reset() { this.left = this.right = false; this.charge = null; this.swing = -1; this.keys.clear(); }

  update(dt: number, s: Session, out: AnglerInput) {
    const { player, keys, look } = this, cam = player.camera;
    if (player.placed) { player.placed = false; look.set(player.yaw, look.pitch); }
    const hold = holding(s), stay = hold === 'ground' ? 0 : 1;
    // Going down on the knees, one looks at the fish.
    if (!stay && this.crouch < 0.93) look.drift(-0.62, damp(4, dt));
    const yaw0 = player.yaw, from = player.rig.position.clone();
    look.update(dt);
    player.yaw = look.yaw;
    const f = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0), r = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
    const sp = (stay * (keys.has('ShiftLeft') ? 3.4 : 1.7)) / Math.max(1, Math.hypot(f, r)), sn = Math.sin(player.yaw), cs = Math.cos(player.yaw);
    const bob = player.move((-sn * f + cs * r) * sp, (-cs * f - sn * r) * sp, dt);
    const { ice } = s, held = ice ? this.stance.weight : 0;
    if (!ice || Math.abs(f) + Math.abs(r) > 0) this.stance.kneeling = false;
    s.carry(from, player.rig.position, player.yaw - yaw0, 1 - held);
    player.rig.rotation.y = player.yaw;
    this.crouch += (1 - stay - this.crouch) * damp(3.5, dt);
    const stand = ice ? this.stance.eye : 1.66;
    cam.position.set(0, lerp(stand, Math.min(stand, 0.98), smoothstep(0, 1, this.crouch)) + bob, 0);
    if (ice) cam.position.add(this.stance.lean);
    cam.rotation.set(look.pitch, 0, 0, 'YXZ');
    if (keys.has('KeyR')) s.tether.drag = clamp(s.tether.drag + dt * 0.35, 0.03, 1);
    if (keys.has('KeyF')) s.tether.drag = clamp(s.tether.drag - dt * 0.35, 0.03, 1);
    this.lag.multiplyScalar(1 - damp(5, dt));

    // Where the rod points, as pitch and yaw against the view.
    let pitch = 0.62, yaw = -0.05, rate = 7;
    out.release = null; out.pay = false; out.drill = null;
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
          const dir = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(clamp(look.pitch, -0.4, 0.5) + 0.42, player.yaw, 0, 'YXZ'));
          out.release = { direction: dir, power: this.power };
          this.swing = -1;
        }
      } else if (this.left) { this.charge = Math.min(1, (this.charge ?? 0) + dt / 1.25); pitch = 0.95 + 1.35 * this.charge; yaw = -0.12; }
      else if (this.charge !== null) { this.power = this.charge; this.charge = null; if (this.power > 0.08) this.swing = 0; }
    } else {
      this.charge = null;
      if (s.phase === 'flying') { pitch = 0.42; yaw = 0; }
      if (s.phase === 'fight') pitch = 0.85;
      if (this.right) { pitch = 1.42; rate = 11; }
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
    this.tuck.update(dt, hold, out.angler, player.rig.position.y, player.yaw, out);
  }
}

/** Headset play: cast with a real swing, wind the reel by turning the other hand, or hold the left trigger. */
export class XRControls implements Controls {
  charge: number | null = null;
  readonly grips: THREE.Group[];
  /** Index of the controller that holds the rod. */
  rodHand: 'left' | 'right' = 'right';
  private tuck = new Tuck();
  private sources: (XRInputSource | null)[] = [null, null];
  private held = false; private snapReady = true;
  private crank: number | null = null; private spin = 0;
  private buttons = new Map<string, boolean>();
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
  private find(hand: 'left' | 'right') { const i = this.sources.findIndex((s) => s?.handedness === hand); return i < 0 ? null : { grip: this.grips[i], pad: this.sources[i]!.gamepad ?? null }; }
  grip(hand: 'left' | 'right') { return this.find(hand)?.grip ?? null; }
  private pressed(key: string, now: boolean) { const old = this.buttons.get(key) ?? false; this.buttons.set(key, now); return now && !old; }

  pulse(strength: number, ms: number, hand = this.rodHand) {
    const a = (this.find(hand)?.pad as unknown as { hapticActuators?: { pulse(v: number, d: number): void }[] })?.hapticActuators?.[0];
    a?.pulse(clamp(strength), ms);
  }

  update(dt: number, s: Session, out: AnglerInput) {
    const off = this.rodHand === 'right' ? 'left' : 'right', rod = this.find(this.rodHand), other = this.find(off);
    const cam = this.player.camera, rig = this.player.rig;
    out.release = null; out.action = null; out.reel = 0;
    const axes = (p: Gamepad | null | undefined) => (p ? [p.axes[2] ?? 0, p.axes[3] ?? 0] : [0, 0]);
    const dead = (v: number) => (Math.abs(v) < 0.15 ? 0 : v);
    const btn = (p: Gamepad | null | undefined, i: number) => p?.buttons[i]?.value ?? 0;
    // Walk in the direction of the head. Turn in steps, which is the comfortable default.
    const dir = cam.getWorldDirection(new THREE.Vector3()).setY(0).normalize(), [mx, my] = axes(other?.pad);
    this.player.move((dir.x * -dead(my) - dir.z * dead(mx)) * 1.6, (dir.z * -dead(my) + dir.x * dead(mx)) * 1.6, dt);
    const [tx] = axes(rod?.pad);
    if (Math.abs(tx) > 0.7 && this.snapReady) {
      this.snapReady = false;
      const head = cam.getWorldPosition(new THREE.Vector3()), a = -Math.sign(tx) * (Math.PI / 6);
      rig.position.sub(head).applyAxisAngle(new THREE.Vector3(0, 1, 0), a).add(head);
      rig.rotation.y += a; this.player.yaw = rig.rotation.y;
    }
    if (Math.abs(tx) < 0.3) this.snapReady = true;
    rig.updateMatrixWorld(true);
    cam.getWorldPosition(out.angler);
    if (!rod) return;
    const q = rod.grip.getWorldQuaternion(new THREE.Quaternion());
    rod.grip.getWorldPosition(out.rodBase);
    // A rod is held at an angle to the fist.
    out.rodAxis.set(0, 0, -1).applyAxisAngle(new THREE.Vector3(1, 0, 0), 0.35).applyQuaternion(q).normalize();

    this.tuck.update(dt, holding(s), out.angler, rig.position.y, Math.atan2(-dir.x, -dir.z), out);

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
    let turn = 0;
    if (other) {
      const hand = other.grip.getWorldPosition(new THREE.Vector3()), axle = new THREE.Vector3(1, 0, 0).applyQuaternion(q), hub = out.rodBase.clone().addScaledVector(new THREE.Vector3(0, -1, 0).applyQuaternion(q), 0.09);
      const rel = hand.sub(hub), near = rel.length() < 0.4;
      if (near && btn(other.pad, 1) > 0.4) {
        rel.addScaledVector(axle, -rel.dot(axle));
        const up = out.rodAxis, fwd = new THREE.Vector3().crossVectors(axle, up), a = Math.atan2(rel.dot(fwd), rel.dot(up));
        if (this.crank !== null) { let d = a - this.crank; if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; turn = Math.abs(d) / (2 * Math.PI) / dt; }
        this.crank = a;
      } else this.crank = null;
      turn = Math.max(turn, btn(other.pad, 0) * 2.6);
      if (this.pressed('x', btn(other.pad, 4) > 0.5)) s.tether.drag = clamp(s.tether.drag - 0.08, 0.03, 1);
      if (this.pressed('y', btn(other.pad, 5) > 0.5)) s.tether.drag = clamp(s.tether.drag + 0.08, 0.03, 1);
      if (this.pressed('stick', btn(other.pad, 3) > 0.5)) this.onMenu();
    }
    this.spin += (turn - this.spin) * damp(14, dt);
    out.reel = this.spin > 0.05 ? Math.min(this.spin, 4) : 0;
    if (this.pressed('lamp', btn(rod.pad, 3) > 0.5)) this.onLamp();
    if (this.pressed('a', btn(rod.pad, 4) > 0.5)) out.action = s.phase === 'landed' ? 'keep' : 'land';
    if (this.pressed('b', btn(rod.pad, 5) > 0.5)) out.action = 'release';
    if (s.phase === 'fight') this.pulse(clamp(s.tether.tension / s.tether.line.strength) * 0.55, 20);
  }
}
