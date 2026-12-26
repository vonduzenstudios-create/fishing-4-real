import * as THREE from 'three';
import type { BoatDef } from '../../content/types';
import { clamp, lerp, smoothstep } from '../../core/math';
import { hullHalf } from '../../sim/boat';
import { deckOf } from '../../sim/deck';
import { across, around, deckSheet, lid, paint, pod, skin, V, Yard, type Point, type Stock } from './kit';
import type { BoatModel, Motion } from './index';
import { Outboard } from './outboard';
import { Screen } from './screen';

/** A fibreglass boat for open water: a deep hull, a console in the middle, and a big outboard. */
export function buildConsole(def: BoatDef, s: Stock): BoatModel {
  const group = new THREE.Group(), y = new Yard(group, s), half = def.length / 2, deck = deckOf(def), top = deck.rim, T = 0.09, floor = 0.2, bow = 0.5;
  const edge = (k: number) => Math.max(0.006, hullHalf(def, k)), rim = (k: number) => top + 0.24 * Math.max(0, k) ** 2.2, keel = (k: number) => -def.draught + (rim(k) + def.draught - 0.06) * Math.max(0, (k - 0.3) / 0.7) ** 2.6;
  const chine = (k: number) => { const t = Math.max(0, k); return { x: edge(k) * lerp(0.88, 0.1, t ** 1.8), y: keel(k) + (0.27 + 0.12 * t ** 1.5) * (1 - t ** 8) }; };
  const c2 = new THREE.Color(def.colors[1]), blue = `vec3(${c2.r.toFixed(4)}, ${c2.g.toFixed(4)}, ${c2.b.toFixed(4)})`;
  const gel = paint({ color: def.colors[0], rough: 0.24, coat: 0.9, wet: true, both: true, key: 'petrel-hull', pattern: `
    float bowUp = pow(max(0.0, -vL.z / ${half.toFixed(2)}), 2.2) * 0.24, h = vL.y - bowUp;
    float side = smoothstep(-0.003, 0.003, h - 0.2) * (1.0 - smoothstep(-0.002, 0.002, h - ${(top - 0.1).toFixed(3)})), pin = smoothstep(0.0055, 0.0035, abs(h - 0.17));
    diffuseColor.rgb = mix(diffuseColor.rgb, ${blue} * (0.95 + 0.1 * n1), max(side, pin)); diffuseColor.rgb *= 0.95 + 0.06 * n1;
    float weed = smoothstep(0.02, -0.06, vL.y) * smoothstep(0.4, 0.8, n1); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.42, 0.33), weed * 0.25);` });
  const cap = paint({ color: def.colors[0], rough: 0.3, coat: 0.6, key: 'petrel-cap', pattern: 'diffuseColor.rgb *= 0.93 + 0.09 * n1;' });
  const grit = paint({ color: '#d5d6cf', rough: 0.85, key: 'petrel-deck', pattern: 'vec2 q = fract(vL.xz / 0.006) - 0.5; float g = smoothstep(0.4, 0.15, length(q)) * (1.0 - smoothstep(0.0015, 0.004, fwidth(vL.x) + fwidth(vL.z))); diffuseColor.rgb *= (0.88 + 0.14 * n1) * (0.95 + 0.1 * g); float feet = smoothstep(0.55, 0.8, n1); diffuseColor.rgb *= 1.0 - 0.12 * feet;' });
  const teak = paint({ color: '#4a4e52', rough: 0.9, key: 'petrel-eva', pattern: 'float g = smoothstep(0.0022, 0.001, abs(fract(vL.x / 0.055) - 0.5) * 0.055); diffuseColor.rgb = mix(diffuseColor.rgb * (0.85 + 0.3 * n3), vec3(0.78), g * (1.0 - smoothstep(0.003, 0.01, fwidth(vL.x))));' });

  const rib = (k: number): Point[] => {
    const c = chine(k), d = keel(k), b = edge(k), g = rim(k), l1 = 0.36, l2 = 0.68, st = 0.016 * (1 - clamp((k - 0.5) * 2)), on = (t: number) => lerp(d, c.y, t);
    // Two strakes on each side of the keel, a chine with a lip, and flare towards the bow.
    return [[0, d], [c.x * l1, on(l1)], [c.x * l1, on(l1)], [c.x * l1 + 0.024, on(l1) - st + 0.012], [c.x * l1 + 0.024, on(l1) - st + 0.012], [c.x * l2, on(l2)], [c.x * l2, on(l2)], [c.x * l2 + 0.024, on(l2) - st + 0.012], [c.x * l2 + 0.024, on(l2) - st + 0.012], [c.x, c.y], [c.x, c.y], [c.x + 0.03 * (1 - smoothstep(0.6, 1, k)), c.y + 0.012], [c.x + 0.03 * (1 - smoothstep(0.6, 1, k)), c.y + 0.012], [lerp(c.x, b, 0.45 - 0.16 * Math.max(0, k)), lerp(c.y, g, 0.4)], [lerp(c.x, b, 0.8 - 0.14 * Math.max(0, k)), lerp(c.y, g, 0.76)], [b, g]];
  };
  y.put(skin(half, rib, { stern: true, rows: 84 }), gel);
  // The cap: a wide rail to lean on, and the walls inside.
  const lip = (k: number) => Math.max(0.004, edge(k) - T - 0.09), inner = (k: number, h: number) => Math.max(0.002, Math.min(lip(k) + 0.03, across(rib(k), h) - 0.045));
  y.put(skin(half, (k): Point[] => { const b = edge(k), g = rim(k), i = lip(k), f = Math.min(g - 0.08, Math.max(keel(k) + 0.06, k > 1.2 / half ? bow - 0.02 : floor - 0.02)); return [[inner(k, f), f], [inner(k, lerp(f, g, 0.35)), lerp(f, g, 0.35)], [inner(k, lerp(f, g, 0.65)), lerp(f, g, 0.65)], [inner(k, g - 0.07), g - 0.07], [Math.max(0.002, i), g - 0.045], [Math.max(0.002, i), g - 0.012], [i + 0.012, g + 0.004], [b - 0.02, g + 0.004], [b, g - 0.008]]; }, { inside: true, from: -1, to: 0.985 }), cap);
  y.put(deckSheet(half, (k) => inner(k, floor) + 0.006, () => floor, { from: -0.99, to: 1.21 / half, rows: 30, cols: 6 }), grit);
  y.put(deckSheet(half, (k) => inner(k, bow) + 0.006, () => bow, { from: 1.2 / half, to: 0.97, rows: 30, cols: 6 }), grit);
  y.box(inner(1.2 / half, floor) * 2 + 0.01, bow - floor, 0.02, cap, 0, (bow + floor) / 2, -1.195, 0.004);
  // Hatches, with a pad to stand on.
  const hatch = (x: number, h: number, z: number, w: number, l: number) => { y.box(w + 0.02, 0.008, l + 0.02, s.rubber, x, h, z, 0.003); y.box(w, 0.02, l, cap, x, h + 0.002, z, 0.008); y.box(w - 0.08, 0.006, l - 0.08, teak, x, h + 0.0135, z, 0.003); y.turned([[0.022, 0], [0.022, 0.004], [0.016, 0.006], [0.001, 0.004]], s.steel, x, h + 0.013, z + l / 2 - 0.05); };
  hatch(0, bow, -1.62, 0.78, 0.55); hatch(0, floor, 1.74, 0.6, 0.42); y.box(0.42, 0.016, 0.02, s.black, 0, 0.36, -1.182, 0.004); y.box(0.42, 0.2, 0.012, s.black, 0, 0.35, -1.183, 0.012);

  // Rub rail, bow rail, cleats, lights.
  const line = Array.from({ length: 41 }, (_, i) => { const k = Math.min(0.999, -1 + 2 * Math.sin((i / 40) * (Math.PI / 2))); return V(edge(k) + 0.004, rim(k) - 0.02, -k * half); }), all = around(line);
  y.pipe(all, 0.022, s.rubber, 0.5, false, 260, 10); y.pipe(all.map((p) => V(p.x + Math.sign(p.x) * 0.019, p.y, p.z)), 0.007, s.steel, 0.5, false, 260, 8);
  for (const e of [-1, 1]) {
    const on = (k: number, up: number) => V(e * (edge(k) - 0.06), rim(k) + up, -k * half);
    y.pipe([on(0.3, 0), on(0.36, 0.11), on(0.55, 0.15), on(0.74, 0.16), on(0.87, 0.16), on(0.935, 0.12), on(0.945, 0.0)], 0.0125, s.steel, 0.45, false, 70, 10);
    for (const k of [0.52, 0.72, 0.85]) y.rod(on(k, 0), on(k, 0.155), 0.01, s.steel);
    y.cleat(e * (edge(0.62) - 0.06), rim(0.62) + 0.004, -0.62 * half, s.steel, 0, 1.2); y.cleat(e * (edge(-0.92) - 0.07), top + 0.004, 0.92 * half, s.steel, 0, 1.2); y.cleat(e * (edge(0) - 0.06), top + 0.004, 0, s.steel, 0, 1.1);
    for (const z of [0.55, 1.5]) y.holder(e * (edge(-z / half) - 0.09), top + 0.012, z, V(e * 0.3, 0.88, 0.32), s.steel, 0.24);
    // Pads along the inside.
    y.box(0.03, 0.13, 1.9, s.vinyl, e * (lip(-0.1) - 0.005), top - 0.12, 0.5, 0.012, 0, -e * 0.02);
  }
  const lights = paint({ color: '#9c1f1c', rough: 0.2, key: 'light', pattern: 'diffuseColor.rgb = mix(vec3(0.05, 0.35, 0.12), vec3(0.45, 0.02, 0.02), step(vL.x, 0.0));' });
  y.put(pod([{ y: 0, x: 0.035, z: 0.06 }, { y: 0.03, x: 0.032, z: 0.055 }, { y: 0.045, x: 0.002, z: 0.003 }], 24, 3), lights, 0, rim(0.93) + 0.004, -half * 0.93);

  // The console.
  const cz = -0.3, con = y.at(new THREE.Group()); con.group.position.set(0, floor, cz);
  con.put(pod([{ y: 0, x: 0.36, z: 0.34, n: 7 }, { y: 0.03, x: 0.36, z: 0.34, n: 7 }, { y: 0.5, x: 0.355, z: 0.32, at: 0.01, n: 7 }, { y: 0.78, x: 0.35, z: 0.27, at: 0.03, n: 6.5 }, { y: 0.86, x: 0.335, z: 0.2, at: 0.0, n: 6 }, { y: 0.965, x: 0.325, z: 0.135, at: -0.05, n: 5 }, { y: 0.985, x: 0.3, z: 0.1, at: -0.06, n: 4 }, { y: 0.986, x: 0.002, z: 0.002, at: -0.06 }], 60, 5), cap);
  con.box(0.5, 0.36, 0.03, s.vinyl, 0, 0.3, -0.335, 0.02); con.box(0.5, 0.1, 0.34, s.vinyl, 0, 0.44, -0.47, 0.04); con.box(0.46, 0.4, 0.3, cap, 0, 0.2, -0.45, 0.03); // a seat in front of it
  con.box(0.62, 0.012, 0.3, s.black, 0, 0.832, 0.135, 0.006, 0.62);
  for (let i = 0; i < 6; i++) { con.box(0.02, 0.014, 0.012, i ? s.rubber : s.red, -0.255 + i * 0.032, 0.752, 0.246, 0.003, 0.62); }
  for (const x of [0.17, 0.25]) { con.turned([[0.036, 0], [0.038, 0.006], [0.033, 0.01], [0.031, 0.004], [0.001, 0.004]], s.steel, x, 0.88, 0.075, 0.95 + 0.62 - Math.PI / 2 + 0.62); }
  const glass = new THREE.MeshPhysicalMaterial({ color: '#1c262b', roughness: 0.05, transparent: true, opacity: 0.3, side: THREE.DoubleSide, clearcoat: 1 });
  { const N = 14, pos: number[] = [], idx: number[] = []; for (let i = 0; i <= N; i++) for (const h of [0, 1]) { const a = ((i / N) * 2 - 1) * 1.15, r = 0.335 + 0.0 * h; pos.push(Math.sin(a) * r * (1 - 0.07 * h), 0.95 + h * 0.36, -0.04 - Math.cos(a) * 0.17 + h * 0.13); if (i < N && !h) { const p = i * 2; idx.push(p, p + 1, p + 2, p + 1, p + 3, p + 2); } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); const o = new THREE.Mesh(g, surface2(glass)); o.renderOrder = 960; con.group.add(o); o.name = 'glass'; }
  con.pipe([V(-0.36, 0.72, 0.05), V(-0.36, 1.1, 0.02), V(-0.31, 1.34, 0.02), V(0, 1.36, -0.05), V(0.31, 1.34, 0.02), V(0.36, 1.1, 0.02), V(0.36, 0.72, 0.05)], 0.0135, s.steel, 0.25, false, 70, 10);

  // A post to lean on, with a cushion and holders behind it.
  const post = y.at(new THREE.Group()); post.group.position.set(0, floor, 1.0);
  post.put(pod([{ y: 0.72, x: 0.38, z: 0.17, n: 5 }, { y: 0.76, x: 0.4, z: 0.19, n: 5 }, { y: 0.81, x: 0.4, z: 0.19, n: 4.5 }, { y: 0.845, x: 0.34, z: 0.14, n: 4 }, { y: 0.847, x: 0.002, z: 0.002 }], 48, 4), s.vinyl);
  for (const e of [-1, 1]) { post.pipe([V(e * 0.36, 0, -0.14), V(e * 0.36, 0.7, -0.1), V(e * 0.36, 0.72, 0.1), V(e * 0.36, 0, 0.15)], 0.019, s.alu, 0.12, false, 40); post.rod(V(e * 0.36, 0.16, -0.13), V(e * 0.36, 0.16, 0.135), 0.013, s.alu); post.pipe([V(e * 0.36, 0.7, 0.12), V(e * 0.37, 1.1, 0.26)], 0.016, s.alu); }
  post.rod(V(-0.37, 1.1, 0.26), V(0.37, 1.1, 0.26), 0.016, s.alu); post.rod(V(-0.36, 0.16, -0.13), V(0.36, 0.16, -0.13), 0.014, s.alu); post.box(0.74, 0.07, 0.025, s.vinyl, 0, 1.13, 0.245, 0.012);
  for (const x of [-0.27, -0.09, 0.09, 0.27]) post.holder(x, 1.2, 0.33, V(0, 0.97, 0.24), s.alu, 0.26);
  post.box(0.6, 0.3, 0.3, s.white, 0, 0.19, 0.0, 0.035); post.box(0.62, 0.055, 0.32, s.white, 0, 0.36, 0.0, 0.02); for (const e of [-1, 1]) post.box(0.03, 0.05, 0.02, s.black, e * 0.2, 0.33, -0.165, 0.005); // the cool box

  // Transom: a well for the motor, a step on each side.
  y.box(lip(-0.95) * 2 + 0.05, top - floor - 0.02, 0.05, cap, 0, (top + floor) / 2 - 0.01, 2.36, 0.012); y.box(lip(-0.98) * 2 + 0.03, 0.03, 0.5, cap, 0, top - 0.17, 2.6, 0.01);
  for (const e of [-1, 1]) y.box(0.42, 0.05, 0.3, cap, e * 0.72, 0.16, half + 0.13, 0.02);
  const h = deck.holder, axis = V(...h.axis).normalize(), at = V(...h.at).addScaledVector(axis, -0.02); y.holder(at.x, at.y, at.z, axis, s.steel, 0.3); y.turned([[0.04, 0], [0.04, 0.008], [0.026, 0.014]], s.steel, at.x - axis.x * 0.25, top + 0.003, at.z - axis.z * 0.25);

  // What moves: the wheel, the lever and the motor.
  const wheel = new THREE.Group(), tilt = new THREE.Group(); tilt.position.set(-0.1, floor + 0.86, cz + 0.3); tilt.rotation.x = -0.72; group.add(tilt); tilt.add(wheel); const w = new Yard(wheel, s);
  w.put(new THREE.TorusGeometry(0.17, 0.0125, 12, 44), s.rubber); w.turned([[0.045, -0.012], [0.045, 0.008], [0.03, 0.02], [0.001, 0.022]], s.black, 0, 0, 0, Math.PI / 2); for (let i = 0; i < 3; i++) { const a = -Math.PI / 2 + (i * 2 * Math.PI) / 3; w.rod(V(Math.cos(a) * 0.035, Math.sin(a) * 0.035, 0.002), V(Math.cos(a) * 0.165, Math.sin(a) * 0.165, 0), 0.0085, s.steel); } w.turned([[0.012, 0], [0.014, 0.03], [0.012, 0.042], [0.001, 0.046]], s.black, 0.135, 0.09, 0.008, Math.PI / 2); w.done();
  y.rod(V(-0.1, floor + 0.74, cz + 0.16), V(-0.1, floor + 0.85, cz + 0.29), 0.024, s.black);
  const lever = new THREE.Group(); lever.position.set(0.25, floor + 0.76, cz + 0.24); group.add(lever); const l = new Yard(lever, s); l.rod(V(0, 0, 0), V(0, 0.17, 0), 0.008, s.steel); l.rod(V(-0.05, 0.175, 0), V(0.05, 0.175, 0), 0.0165, s.rubber, 0.0165, 16); l.rod(V(-0.028, 0, 0), V(0.028, 0, 0), 0.03, s.black, 0.03, 20); l.done();
  y.box(0.1, 0.07, 0.12, s.black, 0.25, floor + 0.74, cz + 0.22, 0.02, 0.4);
  const screen = new Screen(0.25, s); screen.group.position.set(0.05, floor + 1.075, cz + 0.1); screen.group.rotation.x = -0.35; group.add(screen.group); y.rod(V(0.05, floor + 0.93, cz + 0.02), V(0.05, floor + 1.03, cz + 0.075), 0.014, s.black);
  const motor = new Outboard(s, 1.42, top - 0.1, def.colors[1], false); motor.group.position.set(0, top - 0.1, half + 0.03); group.add(motor.group);
  const pane = con.group.getObjectByName('glass')!; group.attach(pane);
  y.done([tilt, lever, screen.group, motor.group, pane], true);
  group.add(lid(half, (k) => Math.max(0.004, edge(k) - 0.02), (k) => rim(k) - 0.012, -1, 0.97));

  const spots = { left: V(0, 0, 0), right: V(0, 0, 0) }, hold = () => {
    // The left hand stays on the rim at ten o'clock and slides as the wheel turns.
    const a = 2.5 + clamp(wheel.rotation.z, -0.75, 0.75) * 0.6; spots.left.set(Math.cos(a) * 0.17, Math.sin(a) * 0.17, 0).applyEuler(tilt.rotation).add(tilt.position);
    spots.right.set(0, 0.175, 0).applyEuler(lever.rotation).add(lever.position);
  };
  hold();
  return {
    group, paddle: null, screen, spots, pedal: () => null,
    move(m: Motion) { wheel.rotation.z = -m.rudder * 2.6; lever.rotation.x = -0.25 - m.lever * 0.75; motor.move(m.dt, m.rudder, m.power, m.on); hold(); },
  };
}

/** Glass lets the world through, so it needs only the haze. It is thin enough to go without. */
const surface2 = (m: THREE.MeshPhysicalMaterial) => m;
