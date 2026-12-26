import * as THREE from 'three';
import type { BoatDef } from '../../content/types';
import { hullHalf } from '../../sim/boat';
import { deckOf } from '../../sim/deck';
import { around, deckSheet, lid, paint, pod, skin, V, well, Yard, type Point, type Stock } from './kit';
import type { BoatModel, Motion } from './index';
import { Screen } from './screen';

/** The paddle that the hands hold: its middle is at the origin, and the blades lie along x. */
export function buildPaddle(s: Stock, color: string) {
  const g = new THREE.Group(), y = new Yard(g, s), long = 2.24, blade = 0.44;
  y.rod(V(-long / 2 + blade * 0.8, 0, 0), V(long / 2 - blade * 0.8, 0, 0), 0.0145, s.alu, 0.0145, 18);
  for (const x of [-0.36, 0.36]) y.rod(V(x - 0.075, 0, 0), V(x + 0.075, 0, 0), 0.0165, s.rubber, 0.0165, 18);
  for (const x of [-0.72, 0.72]) y.put(new THREE.TorusGeometry(0.019, 0.006, 8, 18), s.rubber, x, 0, 0, 0, Math.PI / 2);
  const face = paint({ color, rough: 0.38, both: true, key: 'blade', pattern: 'diffuseColor.rgb *= 0.88 + 0.2 * n1;' });
  for (const side of [-1, 1]) {
    // A spoon: wider below the shaft, hollow, with a rib down its back.
    const N = 22, M = 10, pos: number[] = [], idx: number[] = [];
    for (let i = 0; i <= N; i++) for (let j = 0; j <= M; j++) {
      const t = i / N, v = (j / M) * 2 - 1, w = 0.092 * Math.pow(Math.sin(Math.PI * Math.min(0.97, 0.1 + t * 0.87)), 0.42) * (0.42 + 0.58 * Math.min(1, t * 2.4)), yy = v * w - 0.012 * t;
      pos.push(side * (long / 2 - blade + t * blade), yy, -0.03 * (1 - (v * 0.9) ** 2) * Math.sin(Math.PI * t) + 0.012 * Math.exp(-((v * 9) ** 2)) * (1 - t) - 0.018 * t * t);
      if (i < N && j < M) { const p = i * (M + 1) + j, q = p + M + 1; idx.push(p, q, p + 1, p + 1, q, q + 1); }
    }
    const b = new THREE.BufferGeometry(); b.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); b.setIndex(idx); b.computeVertexNormals(); y.put(b, face);
  }
  y.done();
  return g;
}

/** Sit-on-top kayaks: one closed shell of plastic with wells pressed into the deck. */
export function buildKayak(def: BoatDef, s: Stock): BoatModel {
  const group = new THREE.Group(), y = new Yard(group, s), half = def.length / 2, deck = deckOf(def), pedal = def.drive === 'pedal', { seat, feet } = deck.helm, top = pedal ? 0.2 : 0.17, sz = deck.helm.z;
  const edge = (k: number) => Math.max(0.004, hullHalf(def, k)), rim = (k: number) => top + (k > 0 ? 0.11 : 0.05) * Math.abs(k) ** 3, keel = (k: number) => -def.draught * (1 - 0.35 * Math.abs(k) ** 3) + (rim(k) + def.draught * 0.65) * Math.max(0, (Math.abs(k) - 0.86) / 0.14) ** 2.2;
  // Sun-bleached, rotomoulded plastic: one colour runs into the other from bow to stern.
  const two = new THREE.Color(def.colors[1]), blend = `float t = smoothstep(-0.55, 0.75, vL.z / ${half.toFixed(2)} + (n1 - 0.5) * 0.9 + 0.12 * sin(vL.x * 9.0)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(${two.r.toFixed(4)}, ${two.g.toFixed(4)}, ${two.b.toFixed(4)}), t);`;
  const shell = paint({ color: def.colors[0], rough: 0.46, wet: true, key: `hull${def.id}`, pattern: `${blend} float worn = smoothstep(0.62, 0.8, n2) * smoothstep(0.02, -0.12, vL.y); diffuseColor.rgb = mix(diffuseColor.rgb * (0.9 + 0.16 * n1), vec3(0.42), worn * 0.35); roughnessFactor = mix(0.36, 0.62, n3 * 0.6 + worn);` });
  const plate = paint({ color: def.colors[0], rough: 0.5, key: `deck${def.id}`, pattern: `${blend} diffuseColor.rgb *= 0.88 + 0.16 * n1; float grit = n3; roughnessFactor = mix(0.42, 0.72, grit); diffuseColor.rgb *= 0.95 + 0.08 * grit;` });

  y.put(skin(half, (k): Point[] => {
    const b = edge(k), d = keel(k), g = rim(k), out: Point[] = [];
    for (let i = 0; i <= 11; i++) { const a = (i / 11) * (Math.PI / 2); out.push([b * Math.sin(a) ** 0.72, g - (g - d) * Math.cos(a) ** 0.8 + 0.014 * Math.exp(-(((a - 0.32) * 9) ** 2)) * (1 - k * k)]); }
    return out;
  }), shell);
  // Wells: the seat, two troughs for the legs, and a tray for the crate.
  const legs = pedal ? 0.05 : -0.005, bed = pedal ? 0.07 : 0.055, tray = sz + 0.62, wide = def.beam * 0.5 - 0.15;
  const height = (x: number, z: number, k: number) => {
    const b = edge(k), g = rim(k); let h = g + 0.028 * (1 - (x / Math.max(b, 0.01)) ** 2);
    const cut = (to: number, m: number) => { h += (Math.min(to, h) - h) * m; }, ax = Math.abs(x);
    cut(bed, well(z, sz - 0.24, sz + 0.27) * well(ax, -1, wide));
    if (pedal) cut(legs, well(z, -1.0, sz - 0.2) * well(ax, -1, wide));
    else cut(legs, well(z, -1.02, sz - 0.2) * well(ax, 0.055 + 0.02 * well(z, -1, -0.5, 0.2), wide - 0.05 * well(z, -1.05, -0.5, 0.3), 0.03));
    cut(g - 0.075, well(z, tray, Math.min(tray + 0.62, half * 0.82), 0.03) * well(ax, -1, Math.max(0.05, edge(-tray / half - 0.25) - 0.07), 0.03));
    return h;
  };
  y.put(deckSheet(half, edge, height), plate);
  // A soft edge runs all around.
  const line: THREE.Vector3[] = []; for (let i = 0; i <= 40; i++) { const k = Math.sin(((i / 40) * 2 - 1) * (Math.PI / 2)) * 0.995; line.push(V(edge(k) + 0.002, rim(k) + 0.003, -k * half)); }
  y.pipe(around(line), 0.011, plate, 0.5, true, 220, 8);

  // Bow hatch, handles and deck lines.
  y.put(pod([{ y: 0, x: 0.155, z: 0.22, n: 2.6 }, { y: 0.02, x: 0.155, z: 0.22, n: 2.6 }, { y: 0.034, x: 0.145, z: 0.208, n: 2.6 }, { y: 0.04, x: 0.1, z: 0.18, n: 2.4 }, { y: 0.041, x: 0.002, z: 0.002 }], 44, 4), s.black, 0, rim(0.66) + 0.02, -half * 0.66, 0.075);
  for (const x of [-0.1, 0.1]) y.pipe([V(x, rim(0.5) + 0.03, -half * 0.66 + 0.25), V(x, rim(0.66) + 0.064, -half * 0.66), V(x * 0.9, rim(0.8) + 0.03, -half * 0.66 - 0.25)], 0.004, s.cord);
  for (const e of [-1, 1]) { const z = e * half * 0.93, h = rim(-e * 0.93); y.pipe([V(-0.05, h + 0.02, z), V(-0.055, h + 0.06, z), V(0.055, h + 0.06, z), V(0.05, h + 0.02, z)], 0.0055, s.cord); y.rod(V(-0.048, h + 0.062, z), V(0.048, h + 0.062, z), 0.011, s.rubber); }
  for (const e of [-1, 1]) {
    const side = (z: number) => edge(-z / half) - 0.055, h = (z: number) => rim(-z / half) + 0.024;
    y.box(0.03, 0.012, 0.62, s.alu, e * side(-0.62), h(-0.62), -0.62, 0.004, 0, e * 0.06); // a rail for gear
    y.holder(e * (side(sz + 0.5) - 0.02), h(sz + 0.5) + 0.012, sz + 0.5, V(e * 0.32, 0.86, 0.42), s.black, 0.2);
    y.pipe([V(e * side(0.0), h(0) + 0.002, 0.1), V(e * side(0.1), h(0) + 0.042, 0.02), V(e * side(-0.1), h(0) + 0.042, -0.12), V(e * side(-0.2), h(0) + 0.002, -0.2)], 0.009, s.rubber); // carry handle
    for (const z of [-0.78, -0.12]) y.turned([[0.017, 0.0005], [0.014, 0.0005], [0.013, -0.02]], s.black, e * 0.14, height(e * 0.14, z, -z / half) + 0.001, z); // scupper holes
    const net = tray + 0.02, w = Math.max(0.12, edge(-net / half - 0.2) - 0.08);
    y.pipe([V(e * w, h(net), net), V(-e * w * 0.9, h(net + 0.26) + 0.01, net + 0.28), V(e * w * 0.8, h(net + 0.5), net + 0.56)], 0.0042, s.cord, 0.1);
  }
  // The holder that takes the rod while the hands are busy.
  const h = deck.holder, axis = V(...h.axis).normalize(), at = V(...h.at), foot = V(at.x, height(at.x, at.z, -at.z / half), at.z);
  y.holder(at.x - axis.x * 0.02, at.y - axis.y * 0.02, at.z - axis.z * 0.02, axis, s.black, 0.23); y.rod(foot, at.clone().addScaledVector(axis, -0.22), 0.013, s.black); y.turned([[0.03, 0], [0.03, 0.01], [0.014, 0.016]], s.black, foot.x, foot.y, foot.z);

  // The seat. The simple one has pads on the hull, the other hangs in a frame.
  const lift = seat! - 0.03;
  y.put(pod([{ y: -0.03, x: 0.2, z: 0.2, n: 3.4 }, { y: 0.004, x: 0.212, z: 0.212, n: 3.4 }, { y: 0.03, x: 0.2, z: 0.2, n: 3.2 }, { y: 0.026, x: 0.14, z: 0.14, n: 2.6 }, { y: 0.022, x: 0.001, z: 0.001 }], 40, 4), s.foam, 0, lift, sz);
  const back = y.at(new THREE.Group()); back.group.position.set(0, lift + 0.05, sz + 0.2); back.group.rotation.x = 0.2;
  const tall = pedal ? 0.46 : 0.36, rows = 12, cols = 16, p: number[] = [], idx: number[] = [];
  for (const [f, off] of [[1, 0], [-1, 0.03]]) { const first = p.length / 3; for (let i = 0; i <= rows; i++) for (let j = 0; j <= cols; j++) { const v = i / rows, u = (j / cols) * 2 - 1, w = 0.205 - 0.03 * v * v; p.push(u * w * Math.sqrt(1 - 0.06 * v), v * tall - 0.03 * u * u * v, off - 0.075 * u * u - 0.018 * Math.sin(v * Math.PI) * (1 - u * u) + (f < 0 ? -0.012 * (u ** 6 + (v * 2 - 1) ** 6) : 0)); if (i < rows && j < cols) { const a = first + i * (cols + 1) + j, b = a + cols + 1; if (f < 0) idx.push(a, a + 1, b, a + 1, b + 1, b); else idx.push(a, b, a + 1, a + 1, b, b + 1); } } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(idx); g.computeVertexNormals();
  back.put(g, s.cloth);
  for (const e of [-1, 1]) {
    y.pipe([V(e * 0.2, lift + 0.05 + tall * 0.6, sz + 0.2), V(e * 0.24, lift + 0.2, sz + 0.02), V(e * (wide + 0.02), top + 0.03, sz - 0.34)], 0.006, s.cord, 0.1);
    if (!pedal) continue;
    y.pipe([V(e * 0.215, bed + 0.01, sz - 0.2), V(e * 0.215, lift, sz - 0.2), V(e * 0.215, lift, sz + 0.2), V(e * 0.21, lift + 0.05 + tall, sz + 0.13)], 0.0125, s.alu, 0.12, false, 36); y.rod(V(e * 0.215, bed + 0.01, sz + 0.2), V(e * 0.215, lift, sz + 0.2), 0.0125, s.alu);
  }
  if (!pedal) for (const e of [-1, 1]) for (let i = 0; i < 5; i++) y.box(0.1, 0.012, 0.018, s.black, e * 0.16, legs + 0.012, feet.z - 0.02 + i * 0.05, 0.004);
  if (!pedal) for (const e of [-1, 1]) y.box(0.1, 0.085, 0.025, s.black, e * 0.16, legs + 0.055, feet.z - 0.21, 0.01, 0.3); // foot braces

  // A crate for the tackle, behind the seat.
  const crate = y.at(new THREE.Group()), cz = tray + 0.29, cy = top - 0.045; crate.group.position.set(0, cy, cz);
  for (const e of [-1, 1]) for (let i = 0; i < 4; i++) { const yy = 0.02 + i * 0.066; crate.box(0.32, 0.034, 0.012, s.black, 0, yy, e * 0.16, 0.004); crate.box(0.012, 0.034, 0.32, s.black, e * 0.16, yy, 0, 0.004); }
  for (const a of [-1, 1]) for (const b of [-1, 0, 1]) { crate.box(0.022, 0.25, 0.02, s.black, b * 0.15, 0.118, a * 0.16, 0.005); crate.box(0.02, 0.25, 0.022, s.black, a * 0.16, 0.118, b * 0.15, 0.005); }
  crate.box(0.31, 0.01, 0.31, s.black, 0, 0.006, 0, 0.003); crate.box(0.13, 0.1, 0.23, s.red, -0.065, 0.065, 0.0, 0.02); crate.box(0.1, 0.07, 0.22, s.vinyl, 0.075, 0.05, 0.02, 0.012);
  const buoy = y.pipe(Array.from({ length: 60 }, (_, i) => V(Math.cos(i * 0.62) * 0.05 + 0.08, 0.1 + (i % 7) * 0.004, Math.sin(i * 0.62) * 0.05)), 0.0032, s.rope, 0.4); buoy.position.set(0, cy, cz);

  const keep: THREE.Object3D[] = [];
  let cranks: THREE.Group | null = null, prop: THREE.Group | null = null, rudder: THREE.Group | null = null, screen: Screen | null = null;
  if (pedal) {
    // The drive: a mast through the hull, with cranks above and a small propeller below.
    const px = 0, pz = feet.z - 0.02, py = 0.27;
    y.put(pod([{ y: -0.3, x: 0.02, z: 0.06 }, { y: 0.02, x: 0.03, z: 0.07 }, { y: 0.1, x: 0.052, z: 0.085, n: 3 }, { y: 0.24, x: 0.05, z: 0.08, n: 3 }, { y: 0.335, x: 0.042, z: 0.062, n: 2.5 }, { y: 0.352, x: 0.004, z: 0.006 }], 28, 4), s.black, px, 0, pz);
    y.box(0.09, 0.012, 0.18, s.alu, 0, legs + 0.02, pz, 0.004);
    cranks = new THREE.Group(); cranks.position.set(px, py, pz); group.add(cranks); keep.push(cranks); const c = new Yard(cranks, s);
    c.rod(V(-0.075, 0, 0), V(0.075, 0, 0), 0.011, s.steel);
    for (const e of [-1, 1]) { c.rod(V(e * 0.075, 0, 0), V(e * 0.085, e * 0.125, 0), 0.011, s.alu, 0.009); c.rod(V(e * 0.085, e * 0.125, 0), V(e * 0.2, e * 0.125, 0), 0.006, s.steel); }
    c.done();
    for (const e of [-1, 1]) { const o = new THREE.Group(); o.name = `pedal${e}`; cranks.add(o); o.position.set(e * 0.145, e * 0.125, 0); const f = new Yard(o, s); f.box(0.1, 0.022, 0.1, s.black, 0, 0, 0, 0.006); f.box(0.1, 0.03, 0.012, s.red, 0, 0, -0.05, 0.004); f.done(); }
    prop = new THREE.Group(); prop.position.set(0, -0.3, pz + 0.09); group.add(prop); keep.push(prop); const pr = new Yard(prop, s);
    pr.turned([[0.001, 0.06], [0.016, 0.03], [0.02, 0], [0.012, -0.03], [0.001, -0.035]], s.black, 0, 0, 0, Math.PI / 2);
    for (let i = 0; i < 2; i++) { const o = pr.box(0.032, 0.15, 0.004, s.black, 0, 0, 0, 0.0019, 0, 0.5); o.rotation.set(0, 0.55, i * Math.PI, 'ZYX'); o.position.set(-Math.sin(i * Math.PI) * 0.085, Math.cos(i * Math.PI) * 0.085, 0); }
    pr.done();
    // The rudder and the knob that turns it.
    rudder = new THREE.Group(); rudder.position.set(0, 0, half * 0.985); group.add(rudder); keep.push(rudder); const ru = new Yard(rudder, s);
    ru.put(pod([{ y: -0.34, x: 0.004, z: 0.04, at: 0.09 }, { y: -0.3, x: 0.008, z: 0.065, at: 0.08 }, { y: -0.05, x: 0.01, z: 0.075, at: 0.05 }, { y: 0.12, x: 0.014, z: 0.05, at: 0.02 }, { y: 0.24, x: 0.018, z: 0.03 }], 20, 4), s.black); ru.done();
    y.rod(V(-wide - 0.03, top + 0.02, sz - 0.3), V(-wide - 0.03, top + 0.07, sz - 0.3), 0.011, s.black); y.rod(V(-wide - 0.03, top + 0.075, sz - 0.33), V(-wide - 0.03, top + 0.075, sz - 0.2), 0.012, s.rubber);
    screen = new Screen(0.19, s); const o = screen.group; o.position.set(-0.27, top + 0.235, -0.62); o.rotation.set(-0.28, 0.42, 0, 'YXZ'); group.add(o); keep.push(o);
    y.rod(V(-0.29, top + 0.02, -0.64), V(-0.275, top + 0.15, -0.63), 0.011, s.black); y.turned([[0.026, 0], [0.026, 0.012], [0.012, 0.02]], s.black, -0.29, top + 0.02, -0.64);
  }
  const paddle = buildPaddle(s, def.colors[1]); group.add(paddle); keep.push(paddle);
  // Nobody holds it: it lies across the seat, or in its clips along the side.
  if (pedal) { paddle.position.set(wide + 0.035, top + 0.045, 0.35); paddle.rotation.set(Math.PI / 2, Math.PI / 2, 0, 'YXZ'); } else { paddle.position.set(0, top + 0.03, sz - 0.4); paddle.rotation.set(0.5, 0.12, 0); }
  y.done(keep, true);
  group.add(lid(half, (k) => edge(k) * 0.97, (k) => rim(k) - 0.004, -0.93, 0.93));

  let turned = 0;
  return {
    group, paddle, screen, spots: { left: V(-wide - 0.03, top + 0.075, sz - 0.26) },
    move(m: Motion) {
      if (!cranks) return;
      turned += m.power * m.dt * 6.6; cranks.rotation.x = -turned; prop!.rotation.z = turned * 6;
      for (const e of [-1, 1]) cranks.getObjectByName(`pedal${e}`)!.rotation.x = turned - 0.5;
      rudder!.rotation.y = -m.rudder * 0.7;
    },
    pedal(side) { return cranks ? cranks.getObjectByName(`pedal${side}`)!.getWorldPosition(new THREE.Vector3()) : null; },
  };
}
