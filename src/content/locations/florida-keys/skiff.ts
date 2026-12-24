import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { clamp, lerp, smoothstep } from '../../../core/math';
import { LAYER_REFLECT, LAYER_REFRACT } from '../../../render/globals';
import { mergeStatic } from '../../../render/merge';
import { surface } from '../../../render/surface';
import { ahead, HEADING, right } from './shape';

/**
 * A flats skiff, held in place by its push pole. In its own axes: a = metres ahead of the angler, who stands on the bow deck
 * at 0, and s = metres to starboard. The water is at height 0.
 */
const STERN = -3.55, BOW = 1.75, DECK = 0.5, SOLE = 0.14, BEAM = 0.94;
const COCKPIT = { from: -2.35, to: -0.5, half: 0.7 };
/** Two steps in the starboard corner of the stern, to climb back in from the water. */
const STEPS = { near: 0.34, far: 0.8, low: -0.08, mid: 0.26, start: STERN - 0.5, turn: STERN - 0.08, end: STERN + 0.4 };
const CONSOLE = { a: -1.42, long: 0.42, wide: 0.6 };

const halfBeam = (a: number) => BEAM * (a < -0.2 ? 1 - 0.05 * smoothstep(-2, STERN, a) : Math.sqrt(Math.max(0, 1 - ((a + 0.2) / (BOW + 0.2)) ** 2.5)));
const inBox = (v: number, a: number, b: number) => v >= a && v <= b;

/** Height of the boat under a point, or null beside it. */
export function skiffFloor(x: number, z: number): number | null {
  const a = ahead(x, z), s = right(x, z);
  if (a > BOW || a < STEPS.start || Math.abs(s) > BEAM) return null;
  if (inBox(s, STEPS.near, STEPS.far) && a < STEPS.end) return a < STEPS.turn ? STEPS.low : STEPS.mid;
  if (a < STERN || Math.abs(s) > halfBeam(a) - 0.04) return null;
  if (Math.abs(a - CONSOLE.a) < CONSOLE.long / 2 + 0.12 && Math.abs(s) < CONSOLE.wide / 2 + 0.1) return 1.05;
  if (a < -2.72 && s < 0.32 && s > -0.62) return 1.35; // below the poling platform
  return inBox(a, COCKPIT.from, COCKPIT.to) && Math.abs(s) < COCKPIT.half ? SOLE : DECK;
}

/** Hull skin: a sharp bow that flattens towards the stern, with a chine. */
function hull() {
  const N = 44, pos: number[] = [], idx: number[] = [];
  // Rows from the keel to the gunwale. The chine is there twice, so that its edge stays sharp.
  const ring = (a: number) => {
    const t = clamp((a + 0.4) / (BOW + 0.4)), b = halfBeam(a), keel = -0.17 + 0.52 * t ** 3.2, chine = -0.03 + 0.4 * t ** 2.4, c = b * lerp(0.9, 0.42, t ** 1.3);
    return [[0, keel], [c * 0.5, lerp(keel, chine, 0.46)], [c, chine], [c, chine], [c + 0.025 * (1 - t), chine + 0.012], [lerp(c, b, 0.42), lerp(chine, DECK, 0.36)], [lerp(c, b, 0.76), lerp(chine, DECK, 0.68)], [b, DECK]];
  };
  const M = 8;
  for (const side of [1, -1]) {
    const first = pos.length / 3;
    for (let i = 0; i <= N; i++) { const a = STERN + (BOW - STERN) * (1 - (1 - i / N) ** 1.35); for (const [s, y] of ring(Math.min(a, BOW - 0.001))) pos.push(a, y, s * side); }
    for (let i = 0; i < N; i++) for (let j = 0; j < M - 1; j++) {
      if (j === 2) continue;
      const p = first + i * M + j, q = p + M;
      if (side > 0) idx.push(p, q, p + 1, p + 1, q, q + 1); else idx.push(p, p + 1, q, p + 1, q + 1, q);
    }
  }
  // Transom.
  const at = pos.length / 3, end = ring(STERN).filter((_, j) => j !== 3);
  pos.push(STERN, 0.2, 0);
  for (const [s, y] of [...end, ...end.slice(1).reverse().map(([s, y]) => [-s, y])]) pos.push(STERN, y, s);
  const count = end.length * 2 - 1;
  for (let i = 0; i < count; i++) idx.push(at, at + 1 + i, at + 1 + ((i + 1) % count));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

const outline = (inset: number, from = STERN, to = BOW) => {
  const pts: THREE.Vector2[] = [], N = 40;
  for (let i = 0; i <= N; i++) { const a = lerp(from, to - 0.002, 1 - (1 - i / N) ** 1.5); pts.push(new THREE.Vector2(a, Math.max(0.01, halfBeam(a) - inset))); }
  return [...pts, ...pts.slice().reverse().map((p) => new THREE.Vector2(p.x, -p.y))];
};
/** Rounded rectangle in the deck plane. */
function rounded(a0: number, a1: number, s0: number, s1: number, r: number) {
  const p = new THREE.Shape();
  p.moveTo(a0 + r, s0); p.lineTo(a1 - r, s0); p.absarc(a1 - r, s0 + r, r, -Math.PI / 2, 0); p.lineTo(a1, s1 - r); p.absarc(a1 - r, s1 - r, r, 0, Math.PI / 2);
  p.lineTo(a0 + r, s1); p.absarc(a0 + r, s1 - r, r, Math.PI / 2, Math.PI); p.lineTo(a0, s0 + r); p.absarc(a0 + r, s0 + r, r, Math.PI, 1.5 * Math.PI);
  return p;
}
/** Lay a shape flat at a height. Its front faces up, and its y axis points to port. */
const flat = (g: THREE.BufferGeometry, y: number) => g.applyMatrix4(new THREE.Matrix4().makeBasis(new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, -1), new THREE.Vector3(0, 1, 0)).setPosition(0, y, 0));

export function buildSkiff() {
  const boat = new THREE.Group();
  const mat = (color: string, roughness: number, metalness = 0, fragment = '') => surface(new THREE.MeshPhysicalMaterial({ color, roughness, metalness }), { fragment, key: 'skiff' + fragment.length });
  const gel = new THREE.MeshPhysicalMaterial({ color: '#a9cfc9', roughness: 0.28, clearcoat: 0.8, clearcoatRoughness: 0.08, side: THREE.DoubleSide });
  const skin = surface(gel, { key: 'gelcoat', fragment: 'diffuseColor.rgb *= mix(1.0, 0.82, smoothstep(0.55, 0.75, texture2D(uNoise2, vec2(vWP.x + vWP.z, vWP.y * 6.0) / 3.1).r) * (1.0 - smoothstep(0.05, 0.3, vWP.y)));' });
  // Fine grit, so that wet feet do not slip. It also breaks up the shine.
  const deck = mat('#dcdcd2', 0.78, 0, `{ float grit = texture2D(uNoise2, vWP.xz * 23.0).a, dirt = texture2D(uNoise2, vWP.xz / 1.7).r;
    diffuseColor.rgb *= mix(0.86, 1.06, grit) * mix(0.9, 1.03, dirt); roughnessFactor = mix(0.6, 0.95, grit); }`);
  const white = mat('#e9e9e4', 0.3), alu = mat('#c9ccce', 0.32, 0.95), black = mat('#141618', 0.38), rubber = mat('#1d1f20', 0.8), seal = mat('#7d817d', 0.8), vinyl = mat('#d8d3c4', 0.55), glass = mat('#37464a', 0.08), pole = mat('#24282a', 0.35), rope = mat('#d9d2bd', 0.95);
  const put = (g: THREE.BufferGeometry, m: THREE.Material, a = 0, y = 0, s = 0, ry = 0, rz = 0, rx = 0) => { const o = new THREE.Mesh(g, m); o.position.set(a, y, s); o.rotation.set(rx, ry, rz, 'YZX'); o.castShadow = o.receiveShadow = true; o.layers.enable(LAYER_REFLECT); o.layers.enable(LAYER_REFRACT); boat.add(o); return o; };
  const box = (l: number, h: number, w: number, r: number, m: THREE.Material, a: number, y: number, s: number, ry = 0, rz = 0) => put(new RoundedBoxGeometry(l, h, w, 3, r), m, a, y, s, ry, rz);
  const V = (a: number, y: number, s: number) => new THREE.Vector3(a, y, s);
  const pipe = (pts: THREE.Vector3[], r: number, m: THREE.Material, closed = false, n = pts.length * 6) => put(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, closed, 'catmullrom', 0.2), n, r, 10, closed), m);

  put(hull(), skin);
  const top = new THREE.Shape(outline(0.012));
  top.holes.push(rounded(COCKPIT.from, COCKPIT.to, -COCKPIT.half, COCKPIT.half, 0.12) as unknown as THREE.Path);
  top.holes.push(rounded(STERN + 0.02, STEPS.end, -STEPS.far, -STEPS.near, 0.03) as unknown as THREE.Path);
  put(flat(new THREE.ShapeGeometry(top, 6), DECK), deck);
  // Cockpit and step wells: walls and floors.
  const well = (shape: THREE.Shape, y: number, m: THREE.Material) => {
    const p = shape.getPoints(6), pos: number[] = [], idx: number[] = [];
    for (let i = 0; i <= p.length; i++) { const q = p[i % p.length]; pos.push(q.x, DECK, -q.y, q.x, y, -q.y); if (i) { const b = i * 2; idx.push(b - 2, b, b - 1, b - 1, b, b + 1); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    put(g, m); put(flat(new THREE.ShapeGeometry(shape, 6), y), deck);
  };
  const lining = mat('#e4e4dd', 0.4); lining.side = THREE.DoubleSide;
  well(rounded(COCKPIT.from, COCKPIT.to, -COCKPIT.half, COCKPIT.half, 0.12), SOLE, lining);
  well(rounded(STERN + 0.02, STEPS.end, -STEPS.far, -STEPS.near, 0.03), STEPS.mid, lining);
  box(0.42, 0.03, STEPS.far - STEPS.near, 0.012, white, STEPS.turn - 0.21, STEPS.low - 0.015, (STEPS.near + STEPS.far) / 2);
  for (const s of [STEPS.near + 0.07, STEPS.far - 0.07]) pipe([V(STERN + 0.02, 0.1, s), V(STERN - 0.2, -0.02, s), V(STEPS.start + 0.05, STEPS.low - 0.03, s)], 0.014, alu);

  // Rub rail and toe rail follow the edge of the deck.
  const edge = outline(-0.004).map((p) => V(p.x, DECK - 0.03, p.y)), lip = outline(0.035).map((p) => V(p.x, DECK + 0.004, p.y));
  put(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(edge, true, 'catmullrom', 0), 200, 0.021, 8, true), rubber);
  put(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(lip, true, 'catmullrom', 0), 200, 0.014, 6, true), white);

  // Hatches: a dark seal around a lid that stands a little proud, with a flush latch.
  const hatch = (a0: number, a1: number, s0: number, s1: number) => {
    put(flat(new THREE.ShapeGeometry(rounded(a0 - 0.012, a1 + 0.012, s0 - 0.012, s1 + 0.012, 0.05), 6), DECK + 0.0015), seal);
    const g = new THREE.ExtrudeGeometry(rounded(a0, a1, s0, s1, 0.04), { depth: 0.004, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.004, bevelSegments: 2, curveSegments: 6 });
    put(flat(g, DECK + 0.002), deck);
    put(new THREE.CylinderGeometry(0.026, 0.026, 0.006, 20), alu, a0 + 0.07, DECK + 0.013, -(s0 + s1) / 2);
  };
  hatch(0.28, 0.95, -0.3, 0.3); hatch(-0.34, 0.1, 0.12, 0.66); hatch(-0.34, 0.1, -0.66, -0.12); hatch(-2.66, -2.42, -0.6, 0.6);
  const cleat = (a: number, s: number) => { put(new THREE.CapsuleGeometry(0.009, 0.12, 4, 8), alu, a, DECK + 0.04, s, 0, Math.PI / 2); for (const d of [-0.03, 0.03]) put(new THREE.CylinderGeometry(0.008, 0.011, 0.04, 8), alu, a + d, DECK + 0.02, s); };
  cleat(1.42, 0); cleat(-2.55, 0.8); cleat(-2.55, -0.8);
  put(new THREE.CylinderGeometry(0.02, 0.026, 0.05, 12), black, 1.6, DECK + 0.03, 0);

  // Console with wheel, throttle, gauges and a low screen. A cushion on a cooler is the seat.
  box(CONSOLE.long, 0.7, CONSOLE.wide, 0.05, white, CONSOLE.a, SOLE + 0.35, 0);
  box(0.3, 0.025, CONSOLE.wide - 0.08, 0.01, black, CONSOLE.a - 0.045, SOLE + 0.715, 0, 0, 0.12);
  const wheel = put(new THREE.TorusGeometry(0.17, 0.014, 10, 40), black, CONSOLE.a - 0.3, SOLE + 0.62, -0.06, Math.PI / 2 + 0.0001, 0, -0.45);
  for (let i = 0; i < 3; i++) { const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.165, 8).translate(0, 0.083, 0), alu); spoke.rotation.z = (i * Math.PI * 2) / 3; wheel.add(spoke); }
  pipe([V(CONSOLE.a - 0.18, SOLE + 0.56, -0.06), V(CONSOLE.a - 0.3, SOLE + 0.62, -0.06)], 0.02, black);
  box(0.09, 0.05, 0.06, 0.015, black, CONSOLE.a - 0.2, SOLE + 0.6, 0.2); pipe([V(CONSOLE.a - 0.2, SOLE + 0.6, 0.23), V(CONSOLE.a - 0.23, SOLE + 0.72, 0.23)], 0.011, alu); put(new THREE.SphereGeometry(0.022, 12, 8), black, CONSOLE.a - 0.232, SOLE + 0.735, 0.23);
  box(0.02, 0.14, 0.2, 0.008, glass, CONSOLE.a - 0.05, SOLE + 0.8, 0.12, 0, 0.3); box(0.03, 0.16, 0.22, 0.01, black, CONSOLE.a - 0.035, SOLE + 0.8, 0.12, 0, 0.3);
  box(0.42, 0.36, 0.66, 0.04, white, -2.08, SOLE + 0.18, 0); box(0.44, 0.035, 0.68, 0.015, white, -2.08, SOLE + 0.375, 0); box(0.4, 0.05, 0.62, 0.022, vinyl, -2.08, SOLE + 0.415, 0);
  for (const s of [-0.34, 0.34]) box(0.06, 0.05, 0.014, 0.005, rubber, -1.86, SOLE + 0.33, s);

  // Poling platform above the engine.
  const P = { a: -3.1, y: 1.42 };
  put(flat(new THREE.ExtrudeGeometry(rounded(P.a - 0.26, P.a + 0.26, -0.24, 0.54, 0.07), { depth: 0.03, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: 2, curveSegments: 6 }), P.y - 0.03), white);
  put(flat(new THREE.ShapeGeometry(rounded(P.a - 0.24, P.a + 0.24, -0.22, 0.52, 0.06), 6), P.y + 0.0095), deck);
  for (const [a, s, da, ds] of [[0.2, 0.18, 0.28, 0.1], [0.2, -0.48, 0.28, -0.08], [-0.2, 0.18, -0.16, 0.1], [-0.2, -0.48, -0.16, -0.08]]) {
    pipe([V(P.a + a, P.y - 0.04, s), V(P.a + a + da * 0.5, 0.95, s + ds * 0.5), V(P.a + a + da, DECK, s + ds)], 0.019, alu);
    put(new THREE.CylinderGeometry(0.045, 0.045, 0.008, 16), alu, P.a + a + da, DECK + 0.004, s + ds);
  }
  for (const s of [0.225, -0.515]) pipe([V(P.a + 0.33, 0.98, s), V(P.a - 0.27, 0.98, s)], 0.014, alu);

  // Outboard engine.
  const E = STERN - 0.24;
  const cowl = new THREE.SphereGeometry(1, 28, 20), cp = cowl.attributes.position;
  for (let i = 0; i < cp.count; i++) { const v = V(cp.getX(i), cp.getY(i), cp.getZ(i)), k = (Math.abs(v.x) ** 3.4 + Math.abs(v.y) ** 3 + Math.abs(v.z) ** 3) ** (-1 / 3.1); v.multiplyScalar(k); cp.setXYZ(i, v.x * (0.27 - 0.035 * v.y), v.y * 0.22, v.z * (0.165 - 0.02 * v.y)); }
  cowl.computeVertexNormals();
  put(cowl, black, E - 0.06, 0.84, -0.1); box(0.5, 0.02, 0.325, 0.008, alu, E - 0.06, 0.69, -0.1); box(0.3, 0.05, 0.002, 0.001, white, E - 0.06, 0.88, 0.0665);
  box(0.24, 0.62, 0.13, 0.045, black, E - 0.02, 0.36, -0.1); box(0.42, 0.025, 0.2, 0.01, black, E - 0.08, -0.02, -0.1); box(0.17, 0.34, 0.06, 0.028, black, E - 0.02, -0.16, -0.1);
  put(new THREE.CapsuleGeometry(0.045, 0.2, 6, 14), black, E - 0.02, -0.3, -0.1, 0, Math.PI / 2); box(0.2, 0.36, 0.26, 0.03, black, E + 0.18, 0.34, -0.1);

  // The push pole stands in the sand off the port quarter and holds the boat by a short rope.
  const foot = V(-2.95, -0.75, -1.2), tip = V(-3.75, 4.6, -1.75);
  pipe([foot, tip], 0.0165, pole, false, 2);
  const grip = foot.clone().lerp(tip, 0.235);
  pipe([V(-2.55, DECK + 0.045, -0.8), V(-2.75, DECK - 0.03, -1.05), grip], 0.006, rope);
  put(new THREE.TorusGeometry(0.024, 0.006, 6, 16), rope, grip.x, grip.y, grip.z, 0, 0, Math.PI / 2); put(new THREE.TorusGeometry(0.024, 0.006, 6, 16), rope, grip.x, grip.y + 0.012, grip.z, 0, 0, Math.PI / 2);
  // A coil of rope and a towel make it a boat that somebody uses.
  for (let i = 0; i < 4; i++) put(new THREE.TorusGeometry(0.105 - i * 0.012, 0.0075, 6, 28), rope, 1.2, DECK + 0.009 + i * 0.013, 0.12 + 0.006 * i, 0, 0, Math.PI / 2);

  boat.rotation.y = Math.PI / 2 - (HEADING * Math.PI) / 180;
  mergeStatic(boat);
  boat.updateMatrixWorld(true);
  return boat;
}
