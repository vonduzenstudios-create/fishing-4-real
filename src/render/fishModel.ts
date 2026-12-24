import * as THREE from 'three';
import type { FishLook, SpeciesDef } from '../content/types';
import { clamp, lerp, rng, smoothstep } from '../core/math';
import { LAYER_REFLECT, LAYER_REFRACT } from './globals';
import { joinGeometries } from './merge';
import { surface } from './surface';

const W = 1024, H = 512;

/** Skin: u runs from nose to tail, v from the belly (0) over the flank to the back (1). Both sides share it. */
function paint(look: FishLook, seed: number) {
  const mk = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c; };
  const color = mk(), bump = mk(), g = color.getContext('2d')!, b = bump.getContext('2d')!;
  const r = rng(seed), y = (v: number) => (1 - v) * H;
  const grad = g.createLinearGradient(0, H, 0, 0);
  grad.addColorStop(0, look.belly); grad.addColorStop(0.24, look.belly); grad.addColorStop(0.46, look.flank);
  grad.addColorStop(0.68, look.flank); grad.addColorStop(0.86, look.back); grad.addColorStop(1, look.back);
  g.fillStyle = grad; g.fillRect(0, 0, W, H);
  // Mottling.
  for (let i = 0; i < 900; i++) {
    const v = r(), x = r() * W, s = 8 + r() * 40;
    const m = g.createRadialGradient(x, y(v), 0, x, y(v), s), k = 0.05 * r();
    m.addColorStop(0, r() < 0.5 ? `rgba(20,20,10,${k})` : `rgba(255,250,225,${k})`); m.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = m; g.fillRect(x - s, y(v) - s, s * 2, s * 2);
  }
  if (look.stripe) {
    const st = look.stripe, h = st.width * H, m = g.createLinearGradient(0, y(0.52) - h, 0, y(0.52) + h);
    const c = new THREE.Color(st.color), rgb = `${(c.getHex() >> 16) & 255},${(c.getHex() >> 8) & 255},${c.getHex() & 255}`;
    m.addColorStop(0, `rgba(${rgb},0)`); m.addColorStop(0.5, `rgba(${rgb},${st.strength})`); m.addColorStop(1, `rgba(${rgb},0)`);
    g.fillStyle = m; g.fillRect(W * 0.06, y(0.52) - h, W * 0.9, h * 2);
  }
  // Scales: overlapping arcs. The highlight on each one is what makes a wet flank sparkle.
  b.fillStyle = '#808080'; b.fillRect(0, 0, W, H);
  const sw = 9, sh = 7;
  for (let j = 0; j * sh < H; j++) for (let i = Math.ceil((W * 0.2) / sw); i * sw < W; i++) {
    const x = i * sw + (j % 2) * sw * 0.5, yy = j * sh;
    g.strokeStyle = `rgba(15,15,8,${0.10 + 0.06 * r()})`; g.lineWidth = 1; g.beginPath(); g.arc(x, yy, sw * 0.55, -1.2, 1.2); g.stroke();
    if (r() < 0.6) { g.fillStyle = `rgba(255,255,245,${0.10 * r() * look.shine})`; g.beginPath(); g.arc(x, yy, sw * 0.4, 0, 7); g.fill(); }
    b.strokeStyle = 'rgba(30,30,30,0.7)'; b.beginPath(); b.arc(x, yy, sw * 0.55, -1.2, 1.2); b.stroke();
    b.fillStyle = 'rgba(210,210,210,0.3)'; b.beginPath(); b.arc(x - 1, yy, sw * 0.35, 0, 7); b.fill();
  }
  if (look.spots) {
    const s = look.spots, n = Math.round(620 * s.density);
    for (let i = 0; i < n; i++) {
      const u = 0.1 + r() * 0.9, v = lerp(0.46, 1, Math.pow(r(), 0.7)), rad = (2.2 + r() * 3.6) * (1 + s.size) * 0.75, x = u * W;
      if (s.halo) { g.fillStyle = s.halo; g.globalAlpha = 0.5; g.beginPath(); g.ellipse(x, y(v), rad * 1.7, rad * 1.5, 0, 0, 7); g.fill(); }
      g.globalAlpha = 0.6 + r() * 0.35; g.fillStyle = s.color; g.beginPath(); g.ellipse(x, y(v), rad, rad * (0.75 + r() * 0.4), r() * 3, 0, 7); g.fill();
      g.globalAlpha = 1;
    }
  }
  // Lateral line, gill cover, mouth.
  g.strokeStyle = 'rgba(30,28,18,0.35)'; g.lineWidth = 2; g.beginPath(); g.moveTo(W * 0.2, y(0.57)); g.bezierCurveTo(W * 0.4, y(0.53), W * 0.6, y(0.52), W * 0.98, y(0.52)); g.stroke();
  for (const [c, w, ctx] of [['rgba(25,20,12,0.55)', 5, g], ['rgba(0,0,0,0.9)', 7, b]] as const) {
    ctx.strokeStyle = c; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(W * 0.175, y(0.82)); ctx.bezierCurveTo(W * 0.222, y(0.66), W * 0.218, y(0.4), W * 0.165, y(0.2)); ctx.stroke();
    ctx.lineWidth = w * 0.6; ctx.beginPath(); ctx.moveTo(0, y(0.44)); ctx.bezierCurveTo(W * 0.03, y(0.42), W * 0.06, y(0.38), W * 0.085, y(0.32)); ctx.stroke();
  }
  const map = new THREE.CanvasTexture(color); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  const bumpMap = new THREE.CanvasTexture(bump);
  return { map, bumpMap };
}

const body = (u: number, look: FishLook) => {
  // Half height of the body along its length: nose, shoulder, narrow tail root.
  const nose = Math.pow(smoothstep(-0.02, 0.36, u), lerp(0.42, 0.78, look.snout));
  const tail = lerp(1, 0.27, smoothstep(0.4, 0.93, u));
  return nose * tail;
};

function buildBody(look: FishLook) {
  const NU = 56, NV = 28, pos: number[] = [], uv: number[] = [], idx: number[] = [];
  const END = 0.9;
  for (let i = 0; i <= NU; i++) {
    const u = i / NU, k = body(u, look), h = (look.depth / 2) * k, w = (look.width / 2) * Math.pow(k, 0.85) * lerp(1, 0.35, smoothstep(0.55, 1, u));
    const lift = look.depth * 0.04 * (1 - smoothstep(0, 0.25, u)) * -1;
    for (let j = 0; j <= NV; j++) {
      const a = (j / NV) * Math.PI * 2, s = Math.sin(a), c = Math.cos(a);
      // Superellipse: flat flanks and a narrow back.
      const yy = -c * h * (c > 0 ? 1.04 : 0.96) + lift, zz = Math.sign(s) * Math.pow(Math.abs(s), 0.88) * w;
      pos.push(0.5 - u * END, yy, zz);
      uv.push(u, (1 - c) / 2);
    }
  }
  for (let i = 0; i < NU; i++) for (let j = 0; j < NV; j++) {
    const a = i * (NV + 1) + j, d = a + NV + 1;
    idx.push(a, a + 1, d, a + 1, d + 1, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

/** A fin as a fan of rays from a root line to an outer edge. */
function fin(root: [THREE.Vector3, THREE.Vector3], edge: THREE.Vector3[]) {
  const n = 14, m = 5, curve = new THREE.CatmullRomCurve3(edge), pos: number[] = [], uv: number[] = [], idx: number[] = [];
  const a = new THREE.Vector3(), b = new THREE.Vector3();
  for (let i = 0; i <= n; i++) {
    a.lerpVectors(root[0], root[1], i / n); curve.getPoint(i / n, b);
    for (let j = 0; j <= m; j++) { const t = j / m; pos.push(lerp(a.x, b.x, t), lerp(a.y, b.y, t), lerp(a.z, b.z, t)); uv.push(i / n, t); }
  }
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const k = i * (m + 1) + j; idx.push(k, k + 1, k + m + 1, k + 1, k + m + 2, k + m + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

function finTexture(look: FishLook) {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d')!, col = new THREE.Color(look.finColor);
  const rgb = [col.getHex() >> 16 & 255, col.getHex() >> 8 & 255, col.getHex() & 255];
  const grad = g.createLinearGradient(0, 256, 0, 0);
  grad.addColorStop(0, `rgba(${rgb},1)`); grad.addColorStop(1, `rgba(${rgb},0.62)`);
  g.fillStyle = grad; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 22; i++) { g.strokeStyle = 'rgba(25,20,10,0.45)'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(i * 12, 256); g.lineTo(i * 12 + 2, 0); g.stroke(); }
  if (look.leadingEdge) { g.fillStyle = look.leadingEdge; g.fillRect(0, 0, 16, 256); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

interface Kit { body: THREE.BufferGeometry; fins: THREE.BufferGeometry; eyes: THREE.BufferGeometry; pupils: THREE.BufferGeometry; tex: ReturnType<typeof paint>; fin: THREE.Texture }
const kits = new Map<string, Kit>();

function kit(s: SpeciesDef): Kit {
  let k = kits.get(s.id);
  if (k) return k;
  const L = s.look, V = (x: number, y: number, z = 0) => new THREE.Vector3(x, y, z);
  const top = (u: number) => (L.depth / 2) * body(u / 0.9, L) * 0.93, X = (u: number) => 0.5 - u, D = L.depth, f = L.tailFork;
  const tr = top(0.88);
  const fins = [
    fin([V(X(0.875), tr), V(X(0.875), -tr)], [V(X(0.99), D * 0.5), V(X(0.985), D * 0.26), V(X(0.985 - f * 0.055), 0), V(X(0.985), -D * 0.26), V(X(0.99), -D * 0.5)]),
    fin([V(X(0.4), top(0.4) * 0.95), V(X(0.53), top(0.53) * 0.95)], [V(X(0.425), top(0.4) + D * 0.42), V(X(0.5), top(0.5) + D * 0.34), V(X(0.565), top(0.53) + D * 0.12)]),
    fin([V(X(0.67), -top(0.67) * 0.95), V(X(0.76), -top(0.76) * 0.95)], [V(X(0.7), -top(0.67) - D * 0.36), V(X(0.75), -top(0.7) - D * 0.24), V(X(0.785), -top(0.76) - D * 0.06)]),
  ];
  if (L.adipose) fins.push(fin([V(X(0.725), top(0.725) * 0.95), V(X(0.745), top(0.745) * 0.95)], [V(X(0.75), top(0.73) + D * 0.12), V(X(0.77), top(0.74) + D * 0.13), V(X(0.775), top(0.75) + D * 0.05)]));
  for (const z of [1, -1]) {
    const w = (u: number) => (L.width / 2) * Math.pow(body(u / 0.9, L), 0.85) * z;
    fins.push(fin([V(X(0.205), -D * 0.27, w(0.2) * 0.7), V(X(0.225), -D * 0.33, w(0.22) * 0.55)], [V(X(0.32), -D * 0.36, w(0.3) + z * 0.055), V(X(0.33), -D * 0.44, w(0.3) + z * 0.045), V(X(0.29), -D * 0.5, w(0.3) * 0.6 + z * 0.02)]));
    fins.push(fin([V(X(0.47), -top(0.47) * 0.97, w(0.47) * 0.25), V(X(0.5), -top(0.5) * 0.97, w(0.5) * 0.2)], [V(X(0.53), -top(0.5) - D * 0.16, w(0.5) * 0.45), V(X(0.56), -top(0.52) - D * 0.18, w(0.5) * 0.4), V(X(0.56), -top(0.54) - D * 0.05, w(0.5) * 0.2)]));
  }
  const eyeZ = (L.width / 2) * Math.pow(body(0.085 / 0.9, L), 0.85) * 0.86;
  const both = (r: number, x: number, out: number, flat: number) => joinGeometries([1, -1].map((z) => ({ geometry: new THREE.SphereGeometry(r, 16, 12).scale(1, 1, flat).translate(x, D * 0.09, z * (eyeZ + out)) })));
  k = { body: buildBody(L), fins: joinGeometries(fins.map((geometry) => ({ geometry }))), eyes: both(0.0155, 0.415, 0, 0.55), pupils: both(0.0095, 0.416, 0.0055, 0.5), tex: paint(L, s.id.length * 77 + s.id.charCodeAt(0)), fin: finTexture(L) };
  kits.set(s.id, k);
  return k;
}

const SWIM_PARS = 'uniform float uBeat, uEffort;';
const SWIM = `{
  float u = 0.5 - position.x;
  float a = (0.012 + 0.075 * u * u * 1.4) * (0.35 + uEffort);
  float ph = uBeat - u * 5.2;
  transformed.z += a * sin(ph);
  float slope = a * 5.2 * cos(ph);
  objectNormal = normalize(vec3(objectNormal.x - slope * objectNormal.z, objectNormal.y, objectNormal.z + slope * objectNormal.x));
}`;

/** One metre long, nose towards +x. Scale it to the length of the fish. */
export class FishModel {
  readonly group = new THREE.Group();
  private uniforms = { uBeat: { value: 0 }, uEffort: { value: 0.3 } };
  constructor(s: SpeciesDef) {
    const k = kit(s), opts = { uniforms: this.uniforms, vertexPars: SWIM_PARS, vertex: SWIM.replace(/objectNormal = [^\n]*\n/, ''), key: 'fish' };
    const skin = surface(new THREE.MeshPhysicalMaterial({
      map: k.tex.map, bumpMap: k.tex.bumpMap, bumpScale: 0.8, roughness: lerp(0.5, 0.3, s.look.shine), metalness: 0.25 * s.look.shine,
      clearcoat: 0.8, clearcoatRoughness: 0.18, iridescence: 0.35 * s.look.shine, iridescenceIOR: 1.35, iridescenceThicknessMaximum: 420, iridescenceThicknessMinimum: 150,
    }), opts);
    const web = surface(new THREE.MeshStandardMaterial({ map: k.fin, roughness: 0.45, side: THREE.DoubleSide, transparent: true }), { ...opts, translucency: 0.5, key: 'fin' });
    const glossy = (color: string, metalness: number) => surface(new THREE.MeshStandardMaterial({ color, roughness: 0.08, metalness }), { key: 'eye' });
    const meshes = [new THREE.Mesh(k.body, skin), new THREE.Mesh(k.fins, web), new THREE.Mesh(k.eyes, glossy('#b98f3d', 0.4)), new THREE.Mesh(k.pupils, glossy('#050505', 0))];
    meshes[0].castShadow = true;
    for (const m of meshes) { m.receiveShadow = true; m.layers.enable(LAYER_REFRACT); m.layers.enable(LAYER_REFLECT); this.group.add(m); }
  }
  /** A fish under water is only ever seen through the water surface, so the main view can skip it. */
  submerged(on: boolean) { for (const m of this.group.children) if (on) m.layers.set(LAYER_REFRACT); else { m.layers.enable(0); m.layers.enable(LAYER_REFLECT); } }
  pose(beat: number, effort: number) { this.uniforms.uBeat.value = beat; this.uniforms.uEffort.value = clamp(effort); }
}
