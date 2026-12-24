import * as THREE from 'three';
import { clamp, damp } from '../core/math';
import type { Hole } from '../sim/ice';
import type { Session } from '../sim/session';
import { LAYER_REFLECT } from './globals';
import { mergeStatic } from './merge';
import { surface } from './surface';

const SIZE = 256;
/** Half angle of the sound cone. */
const CONE = Math.tan((13 * Math.PI) / 180);

/**
 * A flasher: the round sonar that people use on the ice. Up on the dial is the surface, clockwise is deeper. It shows the bed,
 * the lure and every fish in the cone below the hole. A strong echo is red, a weak one green.
 */
export class Flasher {
  readonly group = new THREE.Group();
  private canvas = document.createElement('canvas');
  private map: THREE.CanvasTexture;
  private screen: THREE.MeshStandardMaterial;
  private hole: Hole | null = null;
  private wait = 0;
  private echoes = new Map<object, number>();

  constructor(private bed: (x: number, z: number) => number, private surfaceAt: (x: number, z: number) => number) {
    this.canvas.width = this.canvas.height = SIZE;
    this.map = new THREE.CanvasTexture(this.canvas); this.map.colorSpace = THREE.SRGBColorSpace;
    const mat = (color: string, roughness: number, metalness = 0) => surface(new THREE.MeshStandardMaterial({ color, roughness, metalness }), { shore: false });
    const shell = mat('#1d3f63', 0.45), black = mat('#121416', 0.55), rubber = mat('#1a1c1e', 0.8);
    this.screen = surface(new THREE.MeshStandardMaterial({ color: '#0b0d0e', roughness: 0.12, emissive: '#ffffff', emissiveMap: this.map }), { shore: false, key: 'screen' });
    const box = (w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material, tilt = 0) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.rotation.x = tilt; this.group.add(o); return o; };
    // A soft case with the battery, and the round head on a bracket, tilted up at the angler.
    box(0.25, 0.13, 0.17, 0, 0.065, 0, shell); box(0.252, 0.02, 0.172, 0, 0.128, 0, black);
    for (const s of [1, -1]) box(0.012, 0.13, 0.03, s * 0.108, 0.18, 0, black);
    const head = new THREE.Group(); head.position.set(0, 0.235, 0.005); head.rotation.x = -0.72; this.group.add(head);
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.088, 0.085, 40), black); drum.rotation.x = Math.PI / 2; head.add(drum);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.0925, 0.0075, 10, 44), rubber); rim.position.z = 0.044; head.add(rim);
    const face = new THREE.Mesh(new THREE.CircleGeometry(0.087, 48), this.screen); face.position.z = 0.0435; head.add(face);
    // Cable to the sounder in the hole.
    const cable = new THREE.CatmullRomCurve3([[0.1, 0.08, 0.05], [0.2, 0.02, 0.1], [0.3, 0.06, 0.04], [0.4, 0.05, -0.02], [0.44, -0.12, -0.03]].map(([x, y, z]) => new THREE.Vector3(x, y, z)));
    this.group.add(new THREE.Mesh(new THREE.TubeGeometry(cable, 26, 0.0035, 6), rubber));
    this.group.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = m.receiveShadow = true; m.layers.enable(LAYER_REFLECT); } });
    mergeStatic(this.group);
    this.group.visible = false;
  }

  /** Stands to the left of the hole that is fished, turned to the angler. */
  private place(h: Hole, eye: THREE.Vector3) {
    this.hole = h;
    const d = new THREE.Vector3(h.x - eye.x, 0, h.z - eye.z).normalize(), x = h.x + d.z * 0.5 + d.x * 0.06, z = h.z - d.x * 0.5 + d.z * 0.06;
    this.group.position.set(x, this.surfaceAt(x, z), z);
    this.group.rotation.y = Math.atan2(-d.x, -d.z);
    this.group.visible = true;
  }

  update(dt: number, s: Session, eye: THREE.Vector3, exposure: number) {
    const ice = s.ice, near = ice?.nearest(eye.x, eye.z, 1.9);
    if (near && near !== this.hole && s.phase === 'ready') this.place(near, eye);
    this.screen.emissiveIntensity = 0.85 / exposure;
    if (!this.hole || (this.wait -= dt) > 0 || eye.distanceTo(this.group.position) > 5) return;
    this.wait = 0.08;
    this.draw(s, this.hole);
  }

  private draw(s: Session, h: Hole) {
    const g = this.canvas.getContext('2d')!, c = SIZE / 2, depth = -this.bed(h.x, h.z), range = [6, 10, 20, 30, 40, 60].find((r) => r > depth * 1.08) ?? 80, R = 97;
    const angle = (y: number) => -Math.PI / 2 + clamp(y / range) * Math.PI * 1.9;
    g.fillStyle = '#050607'; g.fillRect(0, 0, SIZE, SIZE);
    const mark = (y: number, thick: number, color: string, alpha = 1) => {
      g.globalAlpha = alpha; g.strokeStyle = color; g.lineWidth = 30; g.beginPath(); g.arc(c, c, R - 6, angle(y - thick / 2), angle(y + thick / 2)); g.stroke(); g.globalAlpha = 1;
    };
    const grain = () => 0.72 + 0.28 * Math.random();
    // Noise under the ice, then the bed with its second echo.
    mark(0.25, range * 0.035, '#e23b22', grain()); mark(range * 0.05, range * 0.03, '#36c24a', 0.5 * grain());
    mark(depth + range * 0.022, range * 0.045, '#ff3a1e', grain()); mark(depth + range * 0.062, range * 0.035, '#ffa21e', 0.8 * grain()); mark(depth + range * 0.095, range * 0.03, '#37b848', 0.5 * grain());
    const echo = (key: object, x: number, y: number, z: number, size: number) => {
      const off = Math.hypot(x - h.x, z - h.z) / Math.max(0.12, -y * CONE), want = y < -0.9 && off < 1 ? (1 - off * off) * size : 0, old = this.echoes.get(key) ?? 0, now = old + (want - old) * damp(9, 0.08);
      this.echoes.set(key, now);
      if (now > 0.04) mark(-y, range * (0.012 + 0.014 * Math.min(now, 1.4)), now > 0.75 ? '#ff3a1e' : now > 0.35 ? '#ffa21e' : '#46d25a', clamp(0.35 + now) * grain());
    };
    for (const f of s.fish) if (Math.abs(f.pos.x - h.x) < 5 && Math.abs(f.pos.z - h.z) < 5) echo(f, f.pos.x, f.pos.y, f.pos.z, 0.5 + f.length * 1.1);
    if (s.phase !== 'ready' && s.tether.hole === h) echo(this, s.hook.x, s.hook.y, s.hook.z, 0.45);
    g.strokeStyle = '#c9d2d6'; g.fillStyle = '#dfe6e8'; g.lineWidth = 2; g.font = '600 15px Barlow, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (let i = 0; i <= 10; i++) {
      const a = angle((range * i) / 10), co = Math.cos(a), si = Math.sin(a);
      g.beginPath(); g.moveTo(c + co * 108, c + si * 108); g.lineTo(c + co * 116, c + si * 116); g.stroke();
      if (i % 2 === 0) g.fillText(String((range * i) / 10), c + co * 64, c + si * 64);
    }
    g.font = '600 34px Barlow, sans-serif'; g.fillText(depth.toFixed(1), c, c - 4); g.font = '500 13px Barlow, sans-serif'; g.fillText('metres', c, c + 21);
    this.map.needsUpdate = true;
  }
}
