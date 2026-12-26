/** Building blocks for the pictures of the shop. Models here are only photographed, so they may have as many triangles as they like. */
import * as THREE from 'three';
import { clamp, lerp, rng, smoothstep } from '../../src/core/math';

export { clamp, lerp, rng, smoothstep };
export const V = (x: number, y: number, z = 0) => new THREE.Vector3(x, y, z);
export type Pt = [number, number] | [number, number, number];
const at = (p: Pt) => V(p[0], p[1], p[2] ?? 0);

export const mat = (p: THREE.MeshPhysicalMaterialParameters) => new THREE.MeshPhysicalMaterial(p);
export const steel = () => mat({ color: '#d6dade', metalness: 1, roughness: 0.18 });
export const metal = (color: string, roughness = 0.2) => mat({ color, metalness: 1, roughness });
export const paint = (color: string, roughness = 0.3) => mat({ color, roughness, clearcoat: 1, clearcoatRoughness: 0.06 });
export const matt = (color: string, roughness = 0.75) => mat({ color, roughness });

export function mesh(g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; return o; }
export function group(...kids: THREE.Object3D[]) { const g = new THREE.Group(); g.add(...kids); return g; }
export const move = <T extends THREE.Object3D>(o: T, x: number, y: number, z = 0, rx = 0, ry = 0, rz = 0, s = 1) => { o.position.set(x, y, z); o.rotation.set(rx, ry, rz); o.scale.setScalar(s); return o; };
export const ball = (r: number, m: THREE.Material, x = 0, y = 0, z = 0) => mesh(new THREE.SphereGeometry(r, 48, 32), m, x, y, z);
/** A turned shape around the x axis, from pairs of x and radius. */
export function lathe(profile: [x: number, r: number][], m: THREE.Material, smooth = true) {
  const pts = profile.map(([x, r]) => new THREE.Vector2(Math.max(r, 1e-5), x));
  const g = new THREE.LatheGeometry(smooth ? new THREE.SplineCurve(pts).getPoints(profile.length * 8).map((p) => p.setX(Math.max(p.x, 1e-5))) : pts, 64).rotateZ(-Math.PI / 2);
  return mesh(g, m);
}
export const rod = (r: number, from: Pt, to: Pt, m: THREE.Material, r2 = r) => {
  const a = at(from), b = at(to), o = mesh(new THREE.CylinderGeometry(r2, r, a.distanceTo(b), 24), m);
  o.position.lerpVectors(a, b, 0.5); o.quaternion.setFromUnitVectors(V(0, 1), b.clone().sub(a).normalize()); return o;
};
/** A wire along points. `thin` changes its thickness on the way. */
export function wire(points: Pt[], r: number, m: THREE.Material, thin: (t: number) => number = () => 1, closed = false, steps = points.length * 14) {
  const c = new THREE.CatmullRomCurve3(points.map(at), closed, 'catmullrom', 0.5), g = new THREE.TubeGeometry(c, steps, r, 14, closed), p = g.attributes.position;
  for (let i = 0; i <= steps; i++) { const t = i / steps, o = c.getPointAt(t), k = thin(t); for (let j = 0; j <= 14; j++) { const n = i * 15 + j; p.setXYZ(n, lerp(o.x, p.getX(n), k), lerp(o.y, p.getY(n), k), lerp(o.z, p.getZ(n), k)); } }
  g.computeVertexNormals(); return mesh(g, m);
}
export const ringOf = (r: number, thick: number, m: THREE.Material) => mesh(new THREE.TorusGeometry(r, thick, 14, 48), m);

/** A body along x whose cross-section changes: half width, top and bottom at every place. `u` runs along it, `v` around it from the belly over the back. */
export function loft(length: number, section: (t: number) => { top: number; bottom: number; w: number; y?: number; z?: number; round?: number }, m: THREE.Material, n = 90, k = 56) {
  const g = new THREE.BufferGeometry(), pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, s = section(t), e = s.round ?? 1;
    for (let j = 0; j <= k; j++) {
      const a = (j / k) * Math.PI * 2 - Math.PI / 2, c = Math.cos(a), q = Math.sin(a), sg = (x: number) => Math.sign(x) * Math.abs(x) ** e;
      pos.push((0.5 - t) * length, (s.y ?? 0) + sg(q) * (q > 0 ? s.top : s.bottom), (s.z ?? 0) + sg(c) * s.w); uv.push(t, 0.5 + q / 2);
      if (i < n && j < k) { const p = i * (k + 1) + j, r = p + k + 1; idx.push(p, p + 1, r, p + 1, r + 1, r); }
    }
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  return mesh(g, m);
}
/** A flat outline with some thickness. */
export function plate(outline: Pt[], depth: number, m: THREE.Material, bevel = depth * 0.3) {
  const s = new THREE.Shape(new THREE.SplineCurve([...outline, outline[0]].map(([x, y]) => new THREE.Vector2(x, y))).getPoints(outline.length * 10));
  return mesh(new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3, curveSegments: 24 }).translate(0, 0, -depth / 2), m);
}

export function canvas(w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void, color = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')!, w, h);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (color) t.colorSpace = THREE.SRGBColorSpace; return t;
}
export const mix = (a: string, b: string, t: number) => `#${new THREE.Color(a).lerp(new THREE.Color(b), t).getHexString()}`;
export const light = (c: string) => { const o = { h: 0, s: 0, l: 0 }; new THREE.Color(c).getHSL(o); return o.l; };

/** Hammered metal. */
export const dents = canvas(512, 512, (g, w, h) => {
  const r = rng(5); g.fillStyle = '#808080'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 420; i++) { const x = r() * w, y = r() * h, s = 14 + r() * 18; for (const [ox, oy] of [[0, 0], [w, 0], [-w, 0], [0, h], [0, -h]]) { const q = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, s); q.addColorStop(0, 'rgba(40,40,40,0.55)'); q.addColorStop(1, 'rgba(128,128,128,0)'); g.fillStyle = q; g.fillRect(x + ox - s, y + oy - s, s * 2, s * 2); } }
}, false);

/** The painted side of a lure or a bait fish: dark back, bright flank, pale belly, scales, and bars or dots. */
export function fishPaint(back: string, flank: string, belly: string, o: { bars?: number; dots?: number; scales?: number; line?: string; throat?: string; seed?: number; gills?: false } = {}) {
  return canvas(1024, 512, (g, w, h) => {
    const r = rng(o.seed ?? 3), q = g.createLinearGradient(0, 0, 0, h);
    q.addColorStop(0, back); q.addColorStop(0.24, back); q.addColorStop(0.42, flank); q.addColorStop(0.66, flank); q.addColorStop(0.82, belly); q.addColorStop(1, belly); g.fillStyle = q; g.fillRect(0, 0, w, h);
    if (o.line) { const l = g.createLinearGradient(0, h * 0.4, 0, h * 0.6); l.addColorStop(0, 'rgba(0,0,0,0)'); l.addColorStop(0.5, o.line); l.addColorStop(1, 'rgba(0,0,0,0)'); g.globalAlpha = 0.8; g.fillStyle = l; g.fillRect(0, h * 0.4, w, h * 0.2); g.globalAlpha = 1; }
    if (o.scales !== 0) { const s = 1024 / 58; for (let y = h * 0.2, row = 0; y < h * 0.8; y += s * 0.5, row++) for (let x = w * 0.2; x < w; x += s) { g.strokeStyle = `rgba(20,25,25,${0.32 * (o.scales ?? 1)})`; g.lineWidth = 1.6; g.beginPath(); g.arc(x + (row % 2) * s * 0.5, y, s * 0.52, -1.3, 1.3); g.stroke(); g.strokeStyle = `rgba(255,255,255,${0.2 * (o.scales ?? 1)})`; g.beginPath(); g.arc(x + (row % 2) * s * 0.5 - 2.5, y, s * 0.5, -1, 1); g.stroke(); } }
    for (let i = 0; i < (o.bars ?? 0); i++) { const x = w * (0.26 + (0.66 * i) / (o.bars! - 0.99)), l = h * (0.5 + 0.14 * r()); const b = g.createLinearGradient(0, 0, 0, l); b.addColorStop(0, back); b.addColorStop(0.75, back); b.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = b; g.globalAlpha = 0.75; g.beginPath(); g.moveTo(x - 17, 0); g.quadraticCurveTo(x + 6, l * 0.5, x - 4, l); g.lineTo(x + 6, l); g.quadraticCurveTo(x + 24, l * 0.5, x + 19, 0); g.fill(); g.globalAlpha = 1; }
    for (let i = 0; i < (o.dots ?? 0); i++) { g.fillStyle = 'rgba(15,15,12,0.75)'; g.beginPath(); g.arc(w * (0.2 + 0.78 * r()), h * (0.08 + 0.45 * r()), 4 + 5 * r(), 0, 7); g.fill(); }
    if (o.throat) { const t = g.createRadialGradient(w * 0.17, h, 0, w * 0.17, h, h * 0.55); t.addColorStop(0, o.throat); t.addColorStop(0.5, o.throat); t.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = t; g.fillRect(0, 0, w * 0.5, h); }
    // The cover of the gills.
    if (o.gills === false) return;
    g.strokeStyle = 'rgba(10,14,14,0.45)'; g.lineWidth = 5; g.beginPath(); g.arc(w * 0.1, h * 0.5, w * 0.105, -0.95, 1.05); g.stroke();
  });
}
/** An eye with a shining ring, on both sides. */
export function eyes(x: number, y: number, z: number, r: number, iris = '#e7c65a') {
  const g = new THREE.Group();
  for (const s of [1, -1]) { const e = group(ball(r, mat({ color: iris, metalness: 0.8, roughness: 0.25, clearcoat: 1 })), ball(r * 0.62, mat({ color: '#050606', roughness: 0.05, clearcoat: 1 }), 0, 0, r * 0.52)); e.scale.z = 0.55; e.position.set(x, y, z * s); if (s < 0) e.rotation.y = Math.PI; g.add(e); }
  return g;
}

/** A J hook that hangs down from its eye, `s` tall. */
export function hook(s: number, m: THREE.Material = steel(), thick = 0.028) {
  const r = s * 0.2, pts: Pt[] = [[0, 0], [0, -s * 0.3], [0, -s * 0.62]];
  for (let i = 0; i <= 8; i++) { const a = Math.PI + (i / 8) * Math.PI * 1.02; pts.push([r + Math.cos(a) * r, -s * 0.72 + Math.sin(a) * r * 1.25]); }
  pts.push([r * 2.02, -s * 0.6], [r * 1.86, -s * 0.44]);
  const barb = move(mesh(new THREE.ConeGeometry(s * thick * 0.75, s * 0.09, 12), m), r * 1.84, -s * 0.56, 0, 0, 0, 0.75);
  return group(wire(pts, s * thick, m, (t) => 1 - smoothstep(0.86, 1, t) * 0.97), move(ringOf(s * 0.042, s * thick * 0.7, m), 0, s * 0.045, 0, 0, Math.PI / 2, 0), barb);
}
/** Three hooks on one shank. */
export function treble(s: number, m: THREE.Material = steel(), turn = 0.4) {
  const g = new THREE.Group();
  for (let i = 0; i < 3; i++) { const h = hook(s, m, 0.026); h.rotation.y = turn + (i / 3) * Math.PI * 2; g.add(h); }
  return g;
}
export const splitRing = (r: number) => { const m = steel(); return group(move(ringOf(r, r * 0.16, m), 0, 0, r * 0.13), move(ringOf(r, r * 0.16, m), 0, 0, -r * 0.13)); };
/** Hair or feathers that fan out from the origin along -x. */
export function tuft(n: number, length: number, spread: number, colors: string[], seed = 1, thick = 0.0035, droop = 0.05) {
  const r = rng(seed), g = new THREE.Group(), mats = colors.map((c) => mat({ color: c, roughness: 0.55, sheen: 0.6, sheenRoughness: 0.4, sheenColor: new THREE.Color(c) }));
  for (let i = 0; i < n; i++) {
    const a = r() * 6.283, k = Math.sqrt(r()) * spread, l = length * (0.72 + 0.28 * r()), y = Math.cos(a) * k, z = Math.sin(a) * k, b = 0.03 * length;
    g.add(wire([[0, y * 0.25 * 0.4, z * 0.25 * 0.4], [-l * 0.35, y * 0.75 + (r() - 0.5) * b, z * 0.75], [-l * 0.7, y + (r() - 0.5) * b - droop * length * 0.4, z], [-l, y * 0.92 - droop * length + (r() - 0.5) * b, z * 0.92]], thick * length, mats[i % mats.length], (t) => 1 - t * 0.75, false, 10));
  }
  return g;
}
export const swivel = (s: number) => { const m = metal('#b9a06a', 0.28); return group(lathe([[-s * 0.35, s * 0.1], [-s * 0.2, s * 0.17], [0, s * 0.18], [s * 0.2, s * 0.17], [s * 0.35, s * 0.1]], m), move(ringOf(s * 0.15, s * 0.045, m), s * 0.52, 0), move(ringOf(s * 0.15, s * 0.045, m), -s * 0.52, 0, 0, Math.PI / 2, 0, 0)); };
