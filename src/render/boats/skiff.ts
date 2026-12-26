import * as THREE from 'three';
import type { BoatDef } from '../../content/types';
import { lerp } from '../../core/math';
import { hullHalf } from '../../sim/boat';
import { deckOf } from '../../sim/deck';
import { across, around, deckSheet, lid, paint, pod, skin, V, Yard, type Point, type Stock } from './kit';
import type { BoatModel, Motion } from './index';
import { Outboard } from './outboard';

/** An open aluminium boat with ribs, benches and a small outboard with a tiller. */
export function buildSkiff(def: BoatDef, s: Stock): BoatModel {
  const group = new THREE.Group(), y = new Yard(group, s), half = def.length / 2, deck = deckOf(def), top = deck.rim, T = 0.02;
  const edge = (k: number) => Math.max(0.006, hullHalf(def, k)), rim = (k: number) => top + 0.2 * Math.max(0, k) ** 2.6, keel = (k: number) => -def.draught + (rim(k) + def.draught - 0.05) * Math.max(0, (k - 0.35) / 0.65) ** 2.8;
  const chine = (k: number) => { const t = Math.max(0, k); return { x: edge(k) * lerp(0.86, 0.14, t ** 1.7), y: keel(k) + (0.12 + 0.16 * t ** 1.6) * (1 - t ** 9) }; };
  const paintwork = new THREE.Color(def.colors[0]);
  const rivet = (axis: string, every: number) => `{ vec2 q = vec2((fract(${axis} / ${every.toFixed(3)}) - 0.5) * ${every.toFixed(3)}, 0.0); }`;
  // Painted above, bare below, with the rows of rivets that hold the ribs.
  const outside = paint({ color: '#a9adaf', rough: 0.4, metal: 0.9, wet: true, key: 'skiff-hull', pattern: `
    float h = vL.y - ${(top * 0.2).toFixed(3)} - 0.09 * smoothstep(0.2, 1.0, -vL.z / ${half.toFixed(2)}), up = smoothstep(-0.002, 0.002, h) * (1.0 - smoothstep(-0.0015, 0.0015, vL.y - ${(top - 0.06).toFixed(3)} - 0.2 * pow(max(0.0, -vL.z / ${half.toFixed(2)}), 2.6)));
    float scrape = smoothstep(0.62, 0.75, texture2D(uNoise2, vec2(vL.z * 0.8, vL.y * 9.0 + vL.x)).r) * smoothstep(0.12, 0.0, h) * 0.85; float dull = 0.72 + 0.35 * n1;
    vec3 metal = diffuseColor.rgb * dull, col = vec3(${paintwork.r.toFixed(4)}, ${paintwork.g.toFixed(4)}, ${paintwork.b.toFixed(4)}) * (0.88 + 0.22 * n1);
    float pt = up * (1.0 - scrape);
    diffuseColor.rgb = mix(metal, col, pt); metalnessFactor = mix(0.9, 0.0, pt); roughnessFactor = mix(0.3 + 0.35 * n1, 0.45, pt);
    vec2 r = vec2((fract(vL.z / 0.42) - 0.5) * 0.42, (fract(vL.y / 0.045) - 0.5) * 0.045); float dot1 = smoothstep(0.0062, 0.0045, length(r)); diffuseColor.rgb *= 1.0 - 0.25 * dot1 + 0.4 * smoothstep(0.0045, 0.0, length(r - vec2(0.001, 0.0015))) * dot1;` });
  const inside = paint({ color: '#8f9491', rough: 0.55, metal: 0.35, key: 'skiff-in', pattern: `float dirt = smoothstep(0.35, 0.75, n1) * smoothstep(0.3, 0.0, vL.y); diffuseColor.rgb *= (0.86 + 0.2 * n2) * (1.0 - 0.3 * dirt); roughnessFactor += 0.2 * dirt; ${rivet('vL.z', 0.42)}` });
  // Diamond plate underfoot.
  const plate = paint({ color: '#7d8384', rough: 0.5, metal: 0.6, key: 'skiff-floor', pattern: `
    vec2 p = vL.xz / 0.034; vec2 c = floor(p), f = fract(p) - 0.5; float turn = mod(c.x + c.y, 2.0) * 2.0 - 1.0; vec2 q = vec2(f.x + turn * f.y, f.y - turn * f.x) * 0.7071;
    float fine = 1.0 - smoothstep(0.006, 0.016, fwidth(vL.x) + fwidth(vL.z)), d = smoothstep(0.1, 0.06, length(q * vec2(0.55, 2.2)) - 0.14) * fine;
    float mud = smoothstep(0.45, 0.75, n1 + 0.2 * n2 - 0.1); diffuseColor.rgb *= (0.78 + 0.35 * d + 0.15 * n2) * (1.0 - 0.35 * mud); roughnessFactor = mix(0.42, 0.85, max(mud, 1.0 - d) * 0.7); metalnessFactor *= 1.0 - 0.6 * mud;` });
  const carpet = paint({ color: '#4b5153', rough: 1, key: 'skiff-carpet', pattern: 'diffuseColor.rgb *= 0.7 + 0.45 * n3 + 0.2 * n1;' });

  const rib = (k: number): Point[] => { const c = chine(k), d = keel(k), b = edge(k), g = rim(k); return [[0, d], [c.x * 0.5, lerp(d, c.y, 0.52)], [c.x, c.y], [c.x, c.y], [lerp(c.x, b, 0.45), lerp(c.y, g, 0.32)], [lerp(c.x, b, 0.8), lerp(c.y, g, 0.68)], [b, g]]; };
  y.put(skin(half, rib, { stern: true }), outside);
  y.put(skin(half, (k): Point[] => { const c = chine(k), b = edge(k), g = rim(k), d = Math.max(keel(k) + 0.05, 0.0); return [[0, d], [Math.max(0, c.x - T), Math.max(c.y + T, d)], [Math.max(0, lerp(c.x, b, 0.45) - T), lerp(c.y, g, 0.34)], [Math.max(0, lerp(c.x, b, 0.8) - T), lerp(c.y, g, 0.68)], [Math.max(0, b - T), g]]; }, { inside: true, stern: true, from: -1 + 0.03 }), inside);
  // The transom from inside, with a plank along its top.
  const end = rib(-1), sheet = new THREE.Shape([...end, ...end.slice().reverse().map(([x, h]): Point => [-x, h])].map(([x, h]) => new THREE.Vector2(x, h)));
  y.put(new THREE.ShapeGeometry(sheet), inside, 0, 0, half - 0.03, 0, Math.PI); y.box(edge(-1) * 2, 0.035, 0.06, s.alu, 0, rim(-1), half - 0.02, 0.012);
  // Ribs, and the rail around the top.
  const wall = (k: number, t: number) => { const c = chine(k), b = edge(k), g = rim(k); return V(Math.max(0, lerp(c.x, b, t < 0.4 ? t * 1.15 : 0.46 + (t - 0.4) * 0.9) - T - 0.006), lerp(Math.max(c.y, 0.03), g, t), -k * half); };
  for (let i = 0; i < 8; i++) { const k = -0.88 + i * 0.205; for (const e of [-1, 1]) y.pipe([0.05, 0.4, 0.75, 0.97].map((t) => { const p = wall(k, t); p.x *= e; return p; }), 0.013, inside, 0.4, false, 10, 6); }
  const line = Array.from({ length: 37 }, (_, i) => { const k = -1 + 2 * Math.sin((i / 36) * (Math.PI / 2)); return V(edge(Math.min(k, 0.999)), rim(k) + 0.004, -Math.min(k, 0.999) * half); });
  const all = around(line); y.pipe(all, 0.019, s.alu, 0.5, false, 240, 10);
  y.pipe(all.map((p) => V(p.x + Math.sign(p.x) * 0.014, p.y - 0.02, p.z)), 0.013, s.rubber, 0.5, false, 240, 8);

  // Floors: the flat one, the deck at the bow, and the benches.
  const inner = (k: number, h: number) => Math.max(0.002, across(rib(k), h) - T * 0.7), stem = (h: number) => { let k = 0.35; while (k < 0.995 && keel(k) < h) k += 0.005; return k; };
  y.put(deckSheet(half, (k) => inner(k, 0.05), () => 0.05, { from: -0.97, to: 0.44, rows: 30, cols: 4 }), plate);
  y.put(deckSheet(half, (k) => inner(k, 0.31), () => 0.31, { from: 0.92 / half, to: 0.93, rows: 30, cols: 4 }), carpet);
  const face = (z: number, h: number, m: THREE.Material, aft: number) => y.box(inner(-z / half, 0.06) * 2 + 0.01, h - 0.05, 0.012, m, 0, 0.05 + (h - 0.05) / 2, z + aft * 0.006, 0.003);
  y.rod(V(-inner(0.8, 0.45), 0.44, -0.8 * half), V(inner(0.8, 0.45), 0.44, -0.8 * half), 0.011, s.alu); face(-0.92, 0.31, inside, 0); y.box(0.36, 0.17, 0.01, s.black, 0.28, 0.17, -0.908, 0.012); y.box(0.36, 0.17, 0.01, s.black, -0.28, 0.17, -0.908, 0.012);
  const bench = (z0: number, z1: number, h: number, pads: [number, number][]) => {
    const k = -(z0 + z1) / 2 / half, w = inner(k, h) * 2 + 0.01; y.box(w, 0.03, z1 - z0, inside, 0, h - 0.015, (z0 + z1) / 2, 0.01); face(z0 + 0.03, h, inside, 0); face(z1 - 0.03, h, inside, 0);
    for (const [x, wide] of pads) y.put(pod([{ y: 0, x: wide / 2, z: (z1 - z0) / 2 - 0.02, n: 6 }, { y: 0.03, x: wide / 2 + 0.004, z: (z1 - z0) / 2 - 0.012, n: 6 }, { y: 0.052, x: wide / 2 - 0.02, z: (z1 - z0) / 2 - 0.035, n: 5 }, { y: 0.054, x: 0.002, z: 0.002 }], 40, 3), s.cloth, x, h, (z0 + z1) / 2);
  };
  bench(-0.02, 0.38, 0.33, []); bench(1.3, 1.78, 0.33, [[0.36, 0.44], [-0.4, 0.36]]);

  // What lies about: fuel, an anchor with its rope, a net, a box.
  const tank = y.at(new THREE.Group()); tank.group.position.set(-0.38, 0.05, 1.08);
  tank.put(pod([{ y: 0, x: 0.19, z: 0.13, n: 5 }, { y: 0.03, x: 0.2, z: 0.14, n: 5 }, { y: 0.17, x: 0.2, z: 0.14, n: 5 }, { y: 0.22, x: 0.17, z: 0.11, n: 4 }, { y: 0.225, x: 0.002, z: 0.002 }], 40, 4), s.red); tank.turned([[0.03, 0], [0.03, 0.03], [0.001, 0.032]], s.black, 0.09, 0.22, 0); tank.pipe([V(-0.12, 0.215, 0), V(-0.1, 0.27, 0), V(0.0, 0.27, 0), V(0.03, 0.215, 0)], 0.012, s.red);
  y.pipe([V(-0.3, 0.29, 1.08), V(-0.2, 0.2, 1.4), V(-0.05, 0.12, 1.75), V(-0.04, 0.45, 2.05), V(0, 0.6, half + 0.1)], 0.008, s.black);
  const an = y.at(new THREE.Group()); an.group.position.set(0.02, 0.325, -1.42); an.rod(V(0, 0.02, -0.2), V(0, 0.03, 0.2), 0.012, s.alu); for (const e of [-1, 1]) { an.rod(V(0, 0.02, -0.18), V(e * 0.15, 0.02, 0.04), 0.011, s.alu, 0.006); an.box(0.05, 0.006, 0.12, s.alu, e * 0.115, 0.022, 0.0, 0.002, 0, -e * 0.55); }
  y.pipe(Array.from({ length: 84 }, (_, i) => V(-0.27 + Math.cos(i * 0.52) * (0.12 + 0.012 * Math.sin(i * 1.7)), 0.325 + i * 0.0006, -1.25 + Math.sin(i * 0.52) * (0.1 + 0.012 * Math.cos(i * 2.3)))), 0.0055, s.rope, 0.5, false, 420, 6);
  y.box(0.38, 0.2, 0.24, s.black, -0.36, 0.15, 0.62, 0.025); y.box(0.39, 0.035, 0.25, s.red, -0.36, 0.262, 0.62, 0.012); y.pipe([V(-0.44, 0.28, 0.62), V(-0.42, 0.315, 0.62), V(-0.3, 0.315, 0.62), V(-0.28, 0.28, 0.62)], 0.008, s.black);
  for (const e of [-1, 1]) { y.cleat(e * (edge(0.72) - 0.02), rim(0.72) + 0.018, -0.72 * half, s.alu, 0); y.cleat(e * (edge(-0.93) - 0.03), top + 0.018, 0.93 * half, s.alu, 0); }
  y.turned([[0.022, 0], [0.022, 0.012], [0.017, 0.045], [0.001, 0.047]], s.white, 0, rim(0.95) + 0.012, -half * 0.93); y.put(new THREE.TorusGeometry(0.022, 0.006, 8, 18), s.steel, 0, 0.28, -half * stem(0.28) - 0.018, 0, Math.PI / 2);
  y.box(0.56, 0.05, 0.06, s.alu, 0, top - 0.02, half - 0.02, 0.01); // the pad for the motor

  const h = deck.holder, axis = V(...h.axis).normalize(), at = V(...h.at).addScaledVector(axis, -0.02), clampAt = V(edge(-at.z / half) - 0.01, rim(-at.z / half), at.z);
  y.holder(at.x, at.y, at.z, axis, s.black, 0.26); y.rod(clampAt, at.clone().addScaledVector(axis, -0.2), 0.012, s.steel); y.box(0.05, 0.07, 0.06, s.black, clampAt.x, clampAt.y - 0.005, clampAt.z, 0.01);

  const motor = new Outboard(s, 0.88, top, '#b7562b', true); motor.group.position.set(0, top, half + 0.02); group.add(motor.group);
  y.done([motor.group], true);
  group.add(lid(half, (k) => Math.max(0.004, edge(k) - 0.004), (k) => rim(k) - 0.004, -1, 0.98));
  // The motor hangs behind the lid, and moves its grip with it.
  const spots = { left: V(0, 0, 0) }, grip = () => { const g = motor.grip.clone().applyEuler(motor.swivel.rotation); spots.left.set(g.x, g.y + top, g.z + half + 0.02); };
  grip();
  return { group, paddle: null, screen: null, spots, move(m: Motion) { motor.move(m.dt, m.rudder, m.power, m.on); grip(); }, pedal: () => null };
}
