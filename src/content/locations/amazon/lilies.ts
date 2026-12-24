import * as THREE from 'three';
import { rng, smoothstep } from '../../../core/math';
import { LAYER_REFLECT } from '../../../render/globals';
import { joinGeometries } from '../../../render/merge';
import { surface } from '../../../render/surface';
import type { BuildContext } from '../../types';
import { BAY, open } from './shape';

/** A leaf of the giant water lily, one metre across: a flat pan with an upturned red rim and a notch on two sides. */
function pad() {
  const NA = 40, rows = [0, 0.5, 0.86, 0.96, 1, 1.004], up = [0, 0.003, 0.002, 0.009, 0.05, 0.06], pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (const [k, q] of rows.entries()) for (let j = 0; j <= NA; j++) {
    const a = (j / NA) * 6.28318, notch = Math.exp(-((Math.sin(a) / 0.07) ** 2)), r = 0.5 * q * (1 - 0.06 * notch * smoothstep(0.8, 1, q)) * (1 + 0.012 * Math.sin(a * 5 + 1));
    pos.push(Math.cos(a) * r, up[k] * (1 - 0.75 * notch) * (1 + 0.16 * Math.sin(a * 7)) + 0.006 * q * Math.sin(a * 3 + 2), Math.sin(a) * r);
    // The rim uses a band of its own near the edge of the picture.
    const t = k < 3 ? q * 0.93 : 0.95 + 0.05 * ((k - 3) / 2); uv.push(0.5 + Math.cos(a) * t * 0.5, 0.5 + Math.sin(a) * t * 0.5);
  }
  for (let k = 0; k < rows.length - 1; k++) for (let j = 0; j < NA; j++) { const p = k * (NA + 1) + j, q = p + NA + 1; if (k) idx.push(p, p + 1, q); idx.push(p + 1, q + 1, q); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}

/** Ribs that fork on their way out, with a net of small veins between them. Colour, and the height for the bumps. */
function paint() {
  const S = 1024, mk = () => { const c = document.createElement('canvas'); c.width = c.height = S; return c; }, color = mk(), bump = mk(), g = color.getContext('2d')!, b = bump.getContext('2d')!, r = rng(8), C = S / 2;
  g.fillStyle = '#4c6a26'; g.fillRect(0, 0, S, S); b.fillStyle = '#909090'; b.fillRect(0, 0, S, S);
  for (let i = 0; i < 2600; i++) {
    const a = r() * 6.283, d = Math.sqrt(r()) * C, s = 6 + r() * 34, x = C + Math.cos(a) * d, y = C + Math.sin(a) * d, m = g.createRadialGradient(x, y, 0, x, y, s), k = r();
    m.addColorStop(0, k < 0.45 ? 'rgba(112,140,52,0.16)' : k < 0.92 ? 'rgba(38,60,18,0.17)' : 'rgba(150,120,50,0.2)'); m.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = m; g.fillRect(x - s, y - s, s * 2, s * 2);
  }
  // Quilted cells between the veins.
  for (let i = 0; i < 5200; i++) { const a = r() * 6.283, d = Math.sqrt(0.01 + 0.99 * r()) * C * 0.94, x = C + Math.cos(a) * d, y = C + Math.sin(a) * d, s = 5 + r() * 8; const m = b.createRadialGradient(x, y, 0, x, y, s); m.addColorStop(0, 'rgba(235,235,235,0.4)'); m.addColorStop(1, 'rgba(235,235,235,0)'); b.fillStyle = m; b.fillRect(x - s, y - s, s * 2, s * 2); }
  const vein = (a: number, d0: number, w: number, level: number) => {
    let d = d0, x = C + Math.cos(a) * d, y = C + Math.sin(a) * d;
    while (d < C * 0.94) {
      const step = C * (0.1 + r() * 0.05); d += step; a += (r() - 0.5) * 0.06; const nx = C + Math.cos(a) * d, ny = C + Math.sin(a) * d;
      for (const [ctx, c, ww] of [[g, `rgba(136,150,78,${0.55 - level * 0.12})`, w], [b, `rgba(40,40,40,${0.8 - level * 0.2})`, w * 1.5]] as const) { ctx.strokeStyle = c; ctx.lineWidth = ww; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(nx, ny); ctx.stroke(); }
      if (level < 3 && r() < 0.62) vein(a + (r() < 0.5 ? -1 : 1) * (0.2 / (1 + level * 0.7)), d, w * 0.62, level + 1);
      x = nx; y = ny; w *= 0.9;
    }
  };
  for (let i = 0; i < 16; i++) vein((i / 16) * 6.283 + r() * 0.12, 4, 6, 0);
  const rim = g.createRadialGradient(C, C, C * 0.9, C, C, C); rim.addColorStop(0, 'rgba(96,84,44,0)'); rim.addColorStop(0.35, 'rgba(94,78,44,0.7)'); rim.addColorStop(1, 'rgba(92,50,42,1)'); g.fillStyle = rim; g.fillRect(0, 0, S, S);
  const map = new THREE.CanvasTexture(color), bumpMap = new THREE.CanvasTexture(bump); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = bumpMap.anisotropy = 8;
  return { map, bumpMap };
}

/** The flower opens white and turns pink on its second night. */
function flower() {
  const petals: { geometry: THREE.BufferGeometry; matrix: THREE.Matrix4 }[] = [];
  for (let ring = 0; ring < 4; ring++) for (let i = 0, n = 13 - ring * 2; i < n; i++) {
    const g = new THREE.PlaneGeometry(0.05, 0.15 - ring * 0.018, 2, 4).translate(0, 0.075 - ring * 0.009, 0), p = g.attributes.position;
    for (let k = 0; k < p.count; k++) { const y = p.getY(k) / 0.15, x = p.getX(k); p.setX(k, x * Math.sin(Math.PI * Math.min(1, 0.15 + y * 0.85)) * 1.15); p.setZ(k, 0.03 * y * y * 2 + x * x * 12); }
    g.computeVertexNormals();
    petals.push({ geometry: g, matrix: new THREE.Matrix4().makeRotationY((i / n) * 6.283 + ring * 0.4).multiply(new THREE.Matrix4().makeTranslation(0, 0.03, 0.022)).multiply(new THREE.Matrix4().makeRotationX(1.25 - ring * 0.33)) });
  }
  return joinGeometries(petals);
}

export function buildLilies(ctx: BuildContext) {
  const r = rng(17), pads: { x: number; z: number; d: number }[] = [];
  const free = (x: number, z: number, d: number) => pads.every((p) => Math.hypot(p.x - x, p.z - z) > (p.d + d) * 0.5 + 0.03);
  // Most grow in the quiet bay, and a few have drifted along the edges of the lake.
  for (let i = 0; i < 2600 && pads.length < 78; i++) {
    const near = i % 9 === 0, a = r() * 6.283, s = Math.sqrt(r()), x = near ? Math.cos(a) * 34 * s : BAY.x + Math.cos(a) * BAY.r * s, z = near ? 14 + Math.sin(a) * 34 * s : BAY.z + Math.sin(a) * BAY.r * s, d = 0.45 + 1.55 * Math.sqrt(r()), o = open(x, z);
    if (o < 0.8 || o > (near ? 5 : 12) || ctx.ground(x, z) > -0.9 || Math.hypot(x, z + 4) < 9 || !free(x, z, d)) continue;
    pads.push({ x, z, d });
  }
  const bob = { vertex: 'transformed.y += (0.006 * sin(uTime * 0.8 + anchor.x * 1.7) + position.x * 0.010 * sin(uTime * 0.6 + anchor.z)) / max(length(instanceMatrix[1].xyz), 0.1);', shore: false };
  const add = (g: THREE.BufferGeometry, m: THREE.MeshStandardMaterial, places: THREE.Matrix4[], key: string, translucency = 0) => {
    const mesh = new THREE.InstancedMesh(g, surface(m, { ...bob, key, translucency }), places.length); places.forEach((p, i) => mesh.setMatrixAt(i, p));
    // They lie flat on the water: there is nothing to cast a shadow on, and only the flowers stand up enough to be mirrored.
    mesh.receiveShadow = true; mesh.frustumCulled = false; if (key === 'bloom') mesh.layers.enable(LAYER_REFLECT); ctx.scene.add(mesh); return mesh;
  };
  const M = (x: number, y: number, z: number, s: number) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), r() * 6.283), new THREE.Vector3(s, s, s));
  const leaves = add(pad(), new THREE.MeshStandardMaterial({ ...paint(), bumpScale: 2.2, roughness: 0.42, side: THREE.DoubleSide }), pads.map((p) => M(p.x, 0.012, p.z, p.d)), 'lily');
  const tone = new THREE.Color(); pads.forEach((_, i) => leaves.setColorAt(i, tone.setHSL(0.2 + 0.05 * r(), 0.12, 0.72 + 0.2 * r())));
  const blooms = Array.from({ length: 60 }, () => pads[Math.floor(r() * pads.length)]).map((p) => ({ x: p.x + (p.d * 0.5 + 0.14) * Math.cos(r() * 6.28), z: p.z + (p.d * 0.5 + 0.14) * Math.sin(r() * 6.28) })).filter((p) => free(p.x, p.z, 0.16)).slice(0, 12);
  const petals = add(flower(), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.6, side: THREE.DoubleSide }), blooms.map((p) => M(p.x, 0.02, p.z, 1.15)), 'bloom', 0.5);
  blooms.forEach((_, i) => petals.setColorAt(i, tone.set(i % 3 ? '#efe6dc' : '#d58fa6')));
}
