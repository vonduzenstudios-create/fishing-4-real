import * as THREE from 'three';
import type { BuildContext } from '../../types';
import { LAYER_REFLECT, LAYER_REFRACT } from '../../../render/globals';
import { clamp, lerp, smoothstep } from '../../../core/math';
import { Batch, plain, textured } from './kit';

type V3 = [number, number, number];
interface Hull { length: number; beam: number; draught: number; /** Height of the side above the water: stern, middle, bow. */ side: [number, number, number]; /** Planks per side that overlap, 0 = smooth. */ strakes: number; stern: number; colour(t: number, u: number): string }

/** Half a cross-section at u (0 stern .. 1 bow), t from the keel to the rail. */
function section(h: Hull, u: number, t: number): V3 {
  const full = Math.pow(1 - Math.pow(clamp((u - 0.42) / 0.58), 2.3), 0.85) * lerp(h.stern, 1, smoothstep(0, 0.42, u));
  const rail = u < 0.45 ? lerp(h.side[1], h.side[0], (1 - u / 0.45) ** 2) : lerp(h.side[1], h.side[2], ((u - 0.45) / 0.55) ** 2);
  const keel = -h.draught * (1 - 0.55 * smoothstep(0.7, 1, u)) * lerp(0.75, 1, smoothstep(0, 0.3, u));
  const flare = Math.pow(t, lerp(0.5, 1.15, smoothstep(0.35, 1, u)));
  const rake = 0.09 * h.length * smoothstep(0.75, 1, u) * t; // the stem leans forward
  let out = (h.beam / 2) * full * flare;
  if (h.strakes) { const f = (t * h.strakes) % 1; out += 0.014 * (1 - f) * full * (t < 0.999 ? 1 : 0); }
  return [out, lerp(keel, rail, t ** 1.15), -((u - 0.5) * h.length + rake)];
}

function hull(b: Batch, h: Hull, inside: boolean) {
  const NU = 40, ts: number[] = [];
  if (h.strakes) for (let i = 0; i < h.strakes; i++) { ts.push(i / h.strakes + 1e-4, (i + 0.985) / h.strakes); } else for (let i = 0; i < 14; i++) ts.push(i / 14);
  ts.push(1);
  for (const s of [1, -1]) for (let i = 0; i < NU; i++) for (let j = 0; j < ts.length - 1; j++) {
    const q = ([[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]] as const).map(([a, c]) => { const p = section(h, a / NU, ts[c]); return [p[0] * s * (inside ? 0.955 : 1), p[1] + (inside ? 0.02 : 0), p[2]] as V3; });
    const w = q.map((p): [number, number] => [p[1] * 1.3, p[2]]);
    b.tone.set(h.colour(ts[j], i / NU));
    if (inside) b.tone.multiplyScalar(0.8);
    if ((s > 0) !== inside) b.poly(q, w); else b.poly([...q].reverse(), [...w].reverse());
  }
  // Stern board.
  const rim = ts.map((t) => section(h, 0, t)), left = rim.map(([x, y, z]): V3 => [-x, y, z]).reverse();
  b.tone.set(h.colour(0.8, 0)); const all = [...rim, ...left]; b.poly(all, all.map((p) => [p[0], p[1]]));
}

/** Smooth paint has no normals of its own in `poly`, so weld what lies together. */
function soften(g: THREE.BufferGeometry, limit = 0.8) {
  const p = g.attributes.position, n = g.attributes.normal, map = new Map<string, number[]>();
  for (let i = 0; i < p.count; i++) { const k = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`; (map.get(k) ?? map.set(k, []).get(k)!).push(i); }
  const src = (n.array as Float32Array).slice(), a = new THREE.Vector3(), c = new THREE.Vector3(), sum = new THREE.Vector3();
  for (const list of map.values()) for (const i of list) {
    a.fromArray(src, i * 3); sum.set(0, 0, 0);
    for (const j of list) if (c.fromArray(src, j * 3).dot(a) > limit) sum.add(c);
    sum.normalize().toArray(n.array, i * 3);
  }
  return g;
}

/** A sjark, the small fishing boat of every harbour in the north: high bow, wheelhouse, mast and line hauler. */
function sjark(b: Batch, glass: Batch, stripe: string) {
  const h: Hull = { length: 9.6, beam: 3.1, draught: 0.95, side: [0.95, 0.85, 1.75], strakes: 0, stern: 0.82, colour: (t, u) => (section(h, u, t)[1] < 0.06 ? '#5e2118' : t > 0.9 ? stripe : '#dcdad2') };
  hull(b, h, false);
  // Deck, below the rail and above the water.
  const y = (u: number) => lerp(0.5, 0.95, smoothstep(0.62, 0.85, u)), N = 26;
  b.tone.set('#7d8a86');
  for (let i = 0; i < N; i++) { const u0 = i / N, u1 = (i + 1) / N, e = (u: number) => section(h, u, 0.93)[0] * 0.97, z = (u: number) => section(h, u, 0.93)[2]; b.poly([[-e(u0), y(u0), z(u0)], [e(u0), y(u0), z(u0)], [e(u1), y(u1), z(u1)], [-e(u1), y(u1), z(u1)]], [[0, 0], [1, 0], [1, 1], [0, 1]]); }
  // Inside of the bulwark and the rail.
  for (const s of [-1, 1]) for (let i = 0; i < 40; i++) {
    const a = section(h, i / 40, 1), c = section(h, (i + 1) / 40, 1), k = 0.94; b.tone.set('#cfcdc4');
    const q: V3[] = [[a[0] * s * k, a[1], a[2]], [c[0] * s * k, c[1], c[2]], [c[0] * s * k, y((i + 1) / 40) - 0.05, c[2]], [a[0] * s * k, y(i / 40) - 0.05, a[2]]];
    b.poly(s > 0 ? q : [...q].reverse(), [[0, 0], [0, 1], [1, 1], [1, 0]]);
    b.tone.set('#6b4a2c'); b.beam([a[0] * s * 0.97, a[1] + 0.02, a[2]], [c[0] * s * 0.97, c[1] + 0.02, c[2]], 0.13, 0.05);
  }
  // Wheelhouse, forward of the middle.
  const wz = -0.9, wy = 0.6, H = 2.05, white = '#e6e4dc';
  b.tone.set(white); b.box(0, wy + H / 2, wz, 1.75, H, 2.2);
  b.tone.set('#dedbd1'); b.beam([0, wy + H + 0.05, wz - 1.45], [0, wy + H + 0.05, wz + 1.3], 2.05, 0.09);
  b.tone.set(stripe); b.beam([0, wy + H - 0.03, wz - 1.4], [0, wy + H - 0.03, wz + 1.25], 1.98, 0.06);
  glass.tone.set('#0a0e11');
  for (const x of [-0.56, 0, 0.56]) glass.box(x, wy + 1.5, wz - 1.105, 0.46, 0.55, 0.02);
  for (const s of [-1, 1]) for (const z of [-0.62, 0.12]) glass.box(s * 0.88, wy + 1.5, wz + z, 0.02, 0.55, 0.62);
  b.tone.set('#5b6d74'); b.box(0.35, wy + 1, wz + 1.11, 0.68, 1.85, 0.03); glass.box(0.35, wy + 1.5, wz + 1.13, 0.4, 0.45, 0.02);
  // Low cabin before it, mast, stays, rails, hauler, hatch.
  b.tone.set(white); b.box(0, 1.22, wz - 1.85, 1.35, 0.55, 1.5);
  b.tone.set('#c9c5b8');
  b.tube([[0, wy + H, wz - 0.2], [0, 5.6, wz - 0.1]], 0.055, 0.035, 10); b.tube([[-0.7, 4.5, wz - 0.15], [0.7, 4.5, wz - 0.15]], 0.022, 0.022, 6);
  b.box(0, 5.15, wz - 0.2, 0.42, 0.13, 0.13); b.tube([[0.25, 4.5, wz - 0.15], [0.25, 6.9, wz - 0.15]], 0.01, 0.005, 5); b.tube([[-0.4, 4.5, wz - 0.15], [-0.4, 6.2, wz - 0.15]], 0.01, 0.005, 5);
  b.tube([[0, 0.5, 2.9], [0, 3.3, 2.9]], 0.05, 0.035, 8); b.tube([[0, 1.5, 2.9], [0, 2.9, 1.2]], 0.035, 0.03, 8);
  b.tone.set('#3d4144'); const bow = section(h, 1, 1);
  b.tube([[0, 5.45, wz - 0.1], [0, 3, wz - 2.6], [0, bow[1], bow[2] + 0.1]], 0.007, 0.007, 4); b.tube([[0, 5.45, wz - 0.1], [0, 3.3, 2.9], [0, 1.1, 4.6]], 0.007, 0.007, 4);
  b.tone.set('#b7bcbd'); for (const s of [-1, 1]) { const rail: V3[] = []; for (let i = 0; i <= 8; i++) { const p = section(h, lerp(0.66, 0.985, i / 8), 1); rail.push([p[0] * s * 0.95, p[1] + 0.55, p[2]]); if (i % 2 === 0) b.tube([[p[0] * s * 0.95, p[1], p[2]], [p[0] * s * 0.95, p[1] + 0.55, p[2]]], 0.014, 0.014, 6); } b.tube(rail, 0.016, 0.016, 6); }
  b.tone.set('#54707c'); b.box(1.05, 1.05, 1.1, 0.35, 0.85, 0.4); b.tone.set('#9aa0a0'); b.add(new THREE.CylinderGeometry(0.2, 0.2, 0.12, 18).rotateZ(Math.PI / 2).translate(1.3, 1.45, 1.1));
  b.tone.set('#8a9296'); b.box(-0.15, 0.66, 2.1, 1.1, 0.3, 1);
  b.tone.set('#e8551f'); for (const [x, z] of [[-0.9, 3.4], [-0.55, 3.75], [-1, 3.95]]) b.add(new THREE.SphereGeometry(0.2, 14, 10).translate(x, 0.72, z));
  b.tone.set('#17181a'); for (const z of [-1.4, 1.2]) { const p = section(h, 0.5 - z / h.length, 1); b.add(new THREE.TorusGeometry(0.2, 0.08, 8, 16).rotateY(Math.PI / 2).translate(p[0] + 0.06, 0.42, z)); b.add(new THREE.TorusGeometry(0.2, 0.08, 8, 16).rotateY(Math.PI / 2).translate(-p[0] - 0.06, 0.42, z)); }
}

/** A faering: four oars, overlapping planks, both ends raised. The shape has hardly changed since the Vikings. */
export function faering(b: Batch) {
  const wood = ['#8a5a2f', '#7c4f29', '#935f33', '#80522b'], h: Hull = { length: 5, beam: 1.45, draught: 0.22, side: [0.55, 0.4, 0.8], strakes: 4, stern: 0.3, colour: (t, u) => wood[(Math.floor(t * 4) + Math.floor(u * 2)) % 4] };
  hull(b, h, false); hull(b, h, true);
  b.vary = 0.12; b.tone.set('#6a4425');
  for (const s of [-1, 1]) { const p: V3[] = []; for (let i = 0; i <= 20; i++) { const q = section(h, i / 20, 1); p.push([q[0] * s * 0.98, q[1] + 0.01, q[2]]); } for (let i = 0; i < 20; i++) b.beam(p[i], p[i + 1], 0.055, 0.045); }
  b.beam([0, -0.2, h.length * 0.5], [0, 0.72, h.length * 0.5 + 0.12], 0.06, 0.12); const st = section(h, 1, 1); b.beam([0, -0.12, st[2] + 0.42], [0, st[1] + 0.12, st[2] - 0.04], 0.06, 0.12);
  b.tone.set('#a77a48');
  for (const z of [-1.35, -0.1, 1.2]) { const w = section(h, 0.5 - z / h.length, 0.72); b.beam([-w[0], 0.27, z], [w[0], 0.27, z], 0.24, 0.035); }
  for (let i = -3; i <= 3; i++) b.beam([i * 0.12, 0.1, -1.6], [i * 0.12, 0.1, 1.7], 0.11, 0.025); // floor boards, just above the water outside
  b.tone.set('#b98d58'); for (const s of [-1, 1]) { b.tube([[s * 0.3, 0.33, 1.9], [s * 0.36, 0.33, -1]], 0.02, 0.022, 7); b.beam([s * 0.36, 0.33, -1], [s * 0.38, 0.33, -1.7], 0.085, 0.02); }
}

/** Paint that has seen some winters: uneven, with runs of rust and a green line where the water stands. */
const WORN = `{
  float a = texture2D(uNoise2, vWP.xz * 0.9 + vWP.y * 0.7).r, run = texture2D(uNoise2, vec2((vWP.x + vWP.z) * 1.9, vWP.y * 0.16)).g;
  diffuseColor.rgb *= 0.8 + 0.3 * a;
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.2, 0.09, 0.035), smoothstep(0.66, 0.86, run) * smoothstep(0.35, 0.75, a) * 0.55 * (1.0 - abs(vNormal.y) * 0.5));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.06, 0.075, 0.03), (1.0 - smoothstep(0.05, 0.22, vWP.y + 0.12 * a)) * 0.7);
  roughnessFactor = clamp(roughnessFactor + 0.3 * (a - 0.4), 0.15, 1.0);
}`;

export async function buildBoats(ctx: BuildContext) {
  const { scene, rng: r } = ctx, paint = plain(0.35, { key: 'hull', fragment: WORN }), glass = plain(0.04, { key: 'glass' }, { envMapIntensity: 1.6 }), wood = await textured('rough-timber', { key: 'boat-wood', roughness: 0.75 }), rope = plain(0.85);
  const boats: { g: THREE.Group; phase: number; size: number }[] = [];
  const float = (x: number, z: number, heading: number, size: number, ...m: THREE.Mesh[]) => {
    const g = new THREE.Group(); g.add(...m); g.position.set(x, 0, z); g.rotation.order = 'YXZ'; g.rotation.y = (-heading * Math.PI) / 180;
    scene.add(g); boats.push({ g, phase: r() * 6.28, size });
  };
  const make = (stripe: string) => {
    const b = new Batch(r), gl = new Batch(r); sjark(b, gl, stripe);
    const m = new THREE.Mesh(soften(b.geometry()), paint); m.castShadow = m.receiveShadow = true; m.layers.enable(LAYER_REFLECT); m.layers.enable(LAYER_REFRACT);
    return [m, gl.mesh(glass, { shadow: false })];
  };
  float(-0.6, -33, 356, 1, ...make('#1f5a7d'));
  float(-1.5, -58, 8, 1, ...make('#2f6b45'));
  float(24, -126, 60, 1, ...make('#a5321f'));
  const f = new Batch(r, 0.9); faering(f); f.tone.set('#fff');
  const small = f.mesh(wood, { wet: true }); (wood as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
  float(-4.6, 6.1, 96, 0.35, small);

  // Mooring lines, slack enough for the swell.
  const lines = new Batch(r); lines.tone.set('#9fa79c');
  const line = (a: V3, c: V3, sag: number, tone = '#a39d86') => { lines.tone.set(tone); const p: V3[] = []; for (let i = 0; i <= 14; i++) { const t = i / 14; p.push([lerp(a[0], c[0], t), lerp(a[1], c[1], t) - sag * 4 * t * (1 - t), lerp(a[2], c[2], t)]); } lines.tube(p, 0.014, 0.014, 6, false); };
  line([-3.2, 2.3, -3.7], [-0.4, 1.75, -28.2], 0.9, '#5a86a0'); line([-0.2, 1.75, -28.2], [2.4, 2, -26.4], 0.25); line([0.6, 0.95, -37.6], [2.4, 2, -38.5], 0.2); line([-0.4, 0.95, -62.7], [2.5, 1.9, -58.6], 0.25); line([-0.4, 1.75, -53.2], [2.4, 2, -51], 0.2);
  line([-8.3, 2.3, 3.8], [-7.05, 0.68, 6], 0.18); line([-2.6, 2.3, 3.9], [-2.1, 0.5, 6.2], 0.2);
  scene.add(lines.mesh(rope));

  ctx.onUpdate((_dt, t) => {
    for (const { g, phase, size } of boats) {
      const k = 0.35 + 0.65 * size;
      g.position.y = 0.035 * k * Math.sin(t * 0.9 + phase) + 0.015 * Math.sin(t * 1.7 + phase * 2);
      g.rotation.z = (0.018 * Math.sin(t * 1.15 + phase) + 0.01 * Math.sin(t * 0.63)) / Math.sqrt(k);
      g.rotation.x = 0.008 * Math.sin(t * 0.8 + phase * 1.7) / Math.sqrt(k);
    }
  });
}
