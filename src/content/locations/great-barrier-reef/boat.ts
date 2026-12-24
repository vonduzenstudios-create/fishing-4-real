import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { clamp, lerp, smoothstep } from '../../../core/math';
import { G, LAYER_REFLECT, LAYER_REFRACT } from '../../../render/globals';
import { mergeStatic } from '../../../render/merge';
import { surface } from '../../../render/surface';
import type { BuildContext } from '../../types';
import { ahead, HEADING, right, toWorld } from './shape';

/**
 * A reef boat of welded aluminium plate, as they are built in Queensland. It lies on a mooring in the lee of the island. In its
 * own axes: a = metres ahead of the angler, who stands on the bow deck at 0, and s = metres to starboard. The water is at height 0.
 */
const STERN = -5.5, BOW = 1.75, BEAM = 1.24, DECK = 0.62, SOLE = 0.3, STEP = -0.75, GUNWALE = 0.98;
const CONSOLE = { a: -2.35, long: 0.62, half: 0.42 }, SEAT = { a: -3.35, long: 0.5, half: 0.46 };
/** Width of the coaming that one can lean on beside the cockpit. */
const RIM = 0.17;

const halfBeam = (a: number) => BEAM * (a < -0.9 ? 1 - 0.04 * smoothstep(-3, STERN, a) : Math.pow(Math.max(0, 1 - ((a + 0.9) / (BOW + 0.9)) ** 2.2), 0.62));
/** The side rises towards the bow. */
const sheer = (a: number) => GUNWALE - 0.06 * smoothstep(-3, STERN, a) - 0.12 * smoothstep(STEP - 0.3, STEP + 0.25, a) + 0.1 * smoothstep(0.2, BOW, a);
const near = (a: number, s: number, o: { a: number; long: number; half: number }, m: number) => Math.abs(a - o.a) < o.long / 2 + m && Math.abs(s) < o.half + m;

/** Height of the boat under a point, or null beside it. */
export function boatFloor(x: number, z: number): number | null {
  const a = ahead(x, z), s = right(x, z);
  if (a > BOW - 0.35 || a < STERN + 0.75 || Math.abs(s) > halfBeam(a) - RIM - 0.08) return null;
  if (near(a, s, CONSOLE, 0.14) || near(a, s, SEAT, 0.12)) return 2.4;
  return a > STEP ? DECK : SOLE;
}

type Row = [s: number, y: number];
/** Half of the hull from the keel to the rail at one place along it. Corners appear twice, so that welded edges stay sharp. */
function ring(a: number): Row[] {
  const t = clamp((a + 1.3) / (BOW + 1.3)), b = halfBeam(a), top = sheer(a), keel = -0.42 + 0.95 * t ** 3.4, chine = 0.02 + 0.5 * t ** 2.2, c = b * lerp(0.9, 0.5, t ** 1.4);
  const mid: Row = [lerp(c, b, 0.72), lerp(chine, top, 0.5)];
  return [[0, keel], [c * 0.5, lerp(keel, chine, 0.5)], [c, chine], [c, chine], [c + 0.05 * (1 - t), chine + 0.015], [c + 0.05 * (1 - t), chine + 0.015], mid, mid, [b, top]];
}

function skin(rows: (a: number) => Row[], from: number, to: number, skip: number[], flip = false) {
  const N = 46, pos: number[] = [], idx: number[] = [], M = rows(from).length;
  for (const side of [1, -1]) {
    const first = pos.length / 3;
    for (let i = 0; i <= N; i++) { const a = from + (to - from) * (1 - (1 - i / N) ** 1.4); for (const [s, y] of rows(Math.min(a, BOW - 0.002))) pos.push(a, y, s * side); }
    for (let i = 0; i < N; i++) for (let j = 0; j < M - 1; j++) {
      if (skip.includes(j)) continue;
      const p = first + i * M + j, q = p + M;
      if (side > 0 !== flip) idx.push(p, q, p + 1, p + 1, q, q + 1); else idx.push(p, p + 1, q, p + 1, q + 1, q);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}

/** Lay a shape flat at a height. Its front faces up, and its y axis points to port. */
const flat = (g: THREE.BufferGeometry, y: number) => g.applyMatrix4(new THREE.Matrix4().makeBasis(new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, -1), new THREE.Vector3(0, 1, 0)).setPosition(0, y, 0));
function outline(inset: number, from: number, to: number) {
  const pts: THREE.Vector2[] = [], N = 40;
  for (let i = 0; i <= N; i++) { const a = lerp(from, to - 0.002, 1 - (1 - i / N) ** 1.5); pts.push(new THREE.Vector2(a, Math.max(0.004, halfBeam(a) - inset))); }
  return new THREE.Shape([...pts, ...pts.slice().reverse().map((p) => new THREE.Vector2(p.x, -p.y))]);
}

export function buildBoat() {
  const boat = new THREE.Group();
  const V = (a: number, y: number, s: number) => new THREE.Vector3(a, y, s);
  const mat = (color: string, roughness: number, metalness = 0, fragment = '', extra: THREE.MeshPhysicalMaterialParameters = {}) => surface(new THREE.MeshPhysicalMaterial({ color, roughness, metalness, ...extra }), { fragment, key: 'reef-boat' + fragment.length });
  // Position in the axes of the boat, for patterns that follow it.
  const axes = `vec2 bp = vec2(vWP.x * ${Math.sin((HEADING * Math.PI) / 180).toFixed(4)} - vWP.z * ${Math.cos((HEADING * Math.PI) / 180).toFixed(4)}, vWP.x * ${Math.cos((HEADING * Math.PI) / 180).toFixed(4)} + vWP.z * ${Math.sin((HEADING * Math.PI) / 180).toFixed(4)});`;
  // Paint above, bare metal below, and a line of growth where the water stands.
  const side = mat('#e6e8e6', 0.24, 0, `{ float d = texture2D(uNoise2, vec2(vWP.x + vWP.z, vWP.y * 5.0) / 2.3).r; ${axes}
    float stripe = smoothstep(0.008, 0.0, abs(vWP.y - 0.6 - 0.04 * bp.x) - 0.075), low = 1.0 - smoothstep(0.14, 0.155, vWP.y - 0.02 * max(bp.x, 0.0));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.012, 0.14, 0.2), stripe * step(vWP.y, 0.97));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.03, 0.05, 0.075), low);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.06, 0.075, 0.03), (1.0 - smoothstep(0.0, 0.07, vWP.y + 0.05 * d)) * 0.6);
    diffuseColor.rgb *= 0.9 + 0.14 * d; roughnessFactor += 0.12 * d; }`, { clearcoat: 0.7, clearcoatRoughness: 0.1, side: THREE.DoubleSide });
  // Foam decking with routed lines, faded by the sun.
  const deck = mat('#7f8788', 0.88, 0, `{ ${axes} float g = abs(fract(bp.y / 0.062) - 0.5) * 0.062, w = fwidth(bp.y) + 0.0006;
    float groove = 1.0 - smoothstep(0.0024 - w, 0.0024 + w, g); groove *= 1.0 - smoothstep(0.004, 0.02, w);
    float dirt = texture2D(uNoise2, vWP.xz / 1.3).r, grit = texture2D(uNoise2, vWP.xz * 17.0).a;
    diffuseColor.rgb *= mix(0.9, 1.05, grit) * mix(0.86, 1.06, dirt); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.035), groove * 0.85); }`);
  // Brushed plate that has gone dull in salt air.
  const DULL = '{ float b = texture2D(uNoise2, vec2(vWP.x + vWP.z, vWP.y) * vec2(3.0, 0.8)).r, f = texture2D(uNoise2, (vWP.xz + vWP.y) * 31.0).a; diffuseColor.rgb *= 0.82 + 0.25 * b; roughnessFactor = clamp(roughnessFactor + 0.22 * (b - 0.5) + 0.12 * (f - 0.5), 0.15, 1.0); }';
  const plate = mat('#b9bdbe', 0.5, 0.85, DULL, { side: THREE.DoubleSide }), tube = mat('#c6cacc', 0.3, 0.95), white = mat('#e9e9e4', 0.32), black = mat('#121416', 0.38), rubber = mat('#1b1d1e', 0.8), vinyl = mat('#cfd2cf', 0.5), glass = mat('#1f2a2e', 0.05), rope = mat('#d6d2c2', 0.95), blue = mat('#1f6f96', 0.4), orange = mat('#d9551f', 0.55), lid = mat('#dfe3e4', 0.4);
  const put = (g: THREE.BufferGeometry, m: THREE.Material, a = 0, y = 0, s = 0, ry = 0, rz = 0, rx = 0) => { const o = new THREE.Mesh(g, m); o.position.set(a, y, s); o.rotation.set(rx, ry, rz, 'YZX'); o.castShadow = o.receiveShadow = true; o.layers.enable(LAYER_REFLECT); o.layers.enable(LAYER_REFRACT); boat.add(o); return o; };
  const box = (l: number, h: number, w: number, r: number, m: THREE.Material, a: number, y: number, s: number, ry = 0, rz = 0) => put(new RoundedBoxGeometry(l, h, w, 2, r), m, a, y, s, ry, rz);
  const pipe = (pts: THREE.Vector3[], r: number, m: THREE.Material, n = pts.length * 6, tension = 0.2) => put(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, false, 'catmullrom', tension), n, r, 9), m);

  put(skin(ring, STERN, BOW, [2, 4, 6]), side);
  { // Transom.
    const r = ring(STERN).filter((_, j) => ![3, 5, 7].includes(j)), pts = [...r, ...r.slice(1).reverse().map(([s, y]): Row => [-s, y])], pos = [STERN, 0.3, 0], idx: number[] = [];
    for (const [s, y] of pts) pos.push(STERN, y, s);
    for (let i = 0; i < pts.length; i++) idx.push(0, 1 + i, 1 + ((i + 1) % pts.length));
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); put(g, side);
  }
  // Inside of the hull, and the coaming on top. Both have hard edges.
  const back = STERN + 0.62;
  put(skin((a) => [[halfBeam(a) - RIM, sheer(a)], [halfBeam(a) - RIM, a > STEP ? DECK : SOLE]].map(([s, y]): Row => [Math.max(0.003, s), y]), back, BOW - 0.004, []), plate);
  put(skin((a) => [[halfBeam(a), sheer(a)], [Math.max(0.003, halfBeam(a) - RIM), sheer(a) + 0.004]], STERN, BOW, []), plate);
  put(flat(new THREE.ShapeGeometry(outline(RIM, STEP, BOW)), DECK), deck);
  put(flat(new THREE.ShapeGeometry(outline(RIM, back, STEP)), SOLE), deck);
  const inner = halfBeam(STEP) - RIM;
  put(new THREE.PlaneGeometry(inner * 2, DECK - SOLE).rotateY(-Math.PI / 2), plate, STEP, (DECK + SOLE) / 2, 0);
  put(new THREE.PlaneGeometry(1.9, sheer(STERN) - SOLE).rotateY(Math.PI / 2), plate, back, (sheer(STERN) + SOLE) / 2, 0);
  box(0.62, 0.02, 2.34, 0.008, plate, STERN + 0.32, sheer(STERN) - 0.006, 0);
  // Ribs under the coaming.
  for (const s of [-1, 1]) for (let a = back + 0.4; a < STEP; a += 0.62) box(0.05, 0.6, 0.05, 0.006, plate, a, SOLE + 0.32, s * (halfBeam(a) - RIM - 0.012));
  // The stem: one bar that closes the plates at the bow.
  box(0.05, sheer(BOW) - DECK + 0.1, 0.07, 0.01, plate, BOW - 0.045, (sheer(BOW) + DECK - 0.1) / 2, 0);
  // Rub rail.
  for (const s of [-1, 1]) { const p: THREE.Vector3[] = []; for (let i = 0; i <= 26; i++) { const a = lerp(STERN, BOW - 0.004, 1 - (1 - i / 26) ** 1.5); p.push(V(a, sheer(a) - 0.05, s * (halfBeam(a) + 0.008))); } pipe(p, 0.024, rubber, 70); }

  // Hatches in the bow deck.
  for (const [a, l, w] of [[0.42, 0.62, 0.86], [-0.42, 0.44, 1.2]]) {
    box(l + 0.03, 0.006, w + 0.03, 0.002, rubber, a, DECK + 0.002, 0); box(l, 0.016, w, 0.006, deck, a, DECK + 0.004, 0);
    put(new THREE.CylinderGeometry(0.032, 0.032, 0.006, 20), tube, a + l / 2 - 0.08, DECK + 0.014, 0);
  }
  // Low bow rail, bollard, and the roller for the anchor.
  for (const s of [-1, 1]) {
    const y = (a: number) => sheer(a) + 0.24, e = (a: number) => s * Math.max(0.05, halfBeam(a) - 0.07);
    pipe([V(STEP + 0.1, sheer(STEP) + 0.02, e(STEP)), V(STEP + 0.28, y(STEP) - 0.02, e(STEP + 0.28)), V(-0.05, y(0), e(0)), V(0.6, y(0.6), e(0.6)), V(1.1, y(1.1), e(1.1)), V(1.42, y(1.42), e(1.42)), V(1.55, sheer(1.55) + 0.01, e(1.55))], 0.016, tube, 50);
    for (const a of [0.1, 0.85]) pipe([V(a, sheer(a), e(a)), V(a, y(a), e(a))], 0.013, tube, 2);
  }
  put(new THREE.CylinderGeometry(0.028, 0.034, 0.16, 16), tube, 1.18, DECK + 0.08, 0); pipe([V(1.18, DECK + 0.11, -0.1), V(1.18, DECK + 0.11, 0.1)], 0.013, tube, 2);
  box(0.42, 0.03, 0.14, 0.008, plate, BOW - 0.02, sheer(BOW) + 0.02, 0); put(new THREE.CylinderGeometry(0.035, 0.035, 0.1, 16).rotateX(Math.PI / 2), black, BOW + 0.15, sheer(BOW) + 0.045, 0);

  // Centre console: wheel, throttle, screens and a wrap of dark perspex.
  const C = CONSOLE.a;
  box(CONSOLE.long, 0.98, CONSOLE.half * 2, 0.03, white, C, SOLE + 0.49, 0); box(0.05, 0.62, 0.52, 0.02, vinyl, C + CONSOLE.long / 2 + 0.01, SOLE + 0.4, 0);
  box(0.42, 0.028, CONSOLE.half * 2 - 0.06, 0.01, black, C - 0.06, SOLE + 1.02, 0, 0, 0.28);
  for (const s of [-0.19, 0.19]) { box(0.05, 0.22, 0.33, 0.012, black, C + 0.03, SOLE + 1.17, s, 0, 0.3); box(0.01, 0.185, 0.29, 0.003, glass, C - 0.001, SOLE + 1.178, s, 0, 0.3); }
  const screen = new THREE.CylinderGeometry(0.5, 0.56, 0.42, 24, 1, true, -0.95, 1.9); put(screen, mat('#2a3a40', 0.04, 0, '', { transparent: true, opacity: 0.55, side: THREE.DoubleSide }), C - 0.18, SOLE + 1.2, 0, Math.PI / 2);
  const wheel = put(new THREE.TorusGeometry(0.19, 0.014, 10, 40), tube, C - 0.44, SOLE + 0.86, -0.1, Math.PI / 2 + 0.0001, 0, -0.4);
  for (let i = 0; i < 3; i++) { const k = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.185, 8).translate(0, 0.093, 0), tube); k.rotation.z = (i * Math.PI * 2) / 3; wheel.add(k); }
  pipe([V(C - 0.28, SOLE + 0.8, -0.1), V(C - 0.44, SOLE + 0.86, -0.1)], 0.024, black);
  box(0.12, 0.07, 0.16, 0.02, black, C - 0.2, SOLE + 1.04, 0.27); for (const s of [0.24, 0.3]) { pipe([V(C - 0.2, SOLE + 1.05, s), V(C - 0.17, SOLE + 1.2, s)], 0.01, tube, 2); put(new THREE.SphereGeometry(0.024, 12, 8), black, C - 0.17, SOLE + 1.21, s); }
  // Seat box with a cushion and a rail to lean on.
  box(SEAT.long, 0.62, SEAT.half * 2, 0.03, white, SEAT.a, SOLE + 0.31, 0); box(SEAT.long + 0.02, 0.09, SEAT.half * 2 + 0.02, 0.035, vinyl, SEAT.a, SOLE + 0.66, 0); box(0.09, 0.3, SEAT.half * 2, 0.035, vinyl, SEAT.a - 0.24, SOLE + 0.92, 0, 0, -0.12);

  // Hard top on four legs, with rods in the rack behind it, lights and aerials.
  const T = { from: -3.95, to: -1.65, half: 0.98, y: SOLE + 2.12 }, legs: [number, number, number][] = [[C + 0.36, 0.44, -1.85], [SEAT.a - 0.3, 0.5, -3.75]];
  const roof = new THREE.Shape(); { const r = 0.16, { from: x0, to: x1, half: h } = T; roof.moveTo(x0 + r, -h); roof.lineTo(x1 - r, -h); roof.absarc(x1 - r, -h + r, r, -Math.PI / 2, 0); roof.absarc(x1 - r, h - r, r, 0, Math.PI / 2); roof.lineTo(x0 + r, h); roof.absarc(x0 + r, h - r, r, Math.PI / 2, Math.PI); roof.absarc(x0 + r, -h + r, r, Math.PI, 1.5 * Math.PI); }
  put(flat(new THREE.ExtrudeGeometry(roof, { depth: 0.035, bevelEnabled: true, bevelSize: 0.014, bevelThickness: 0.012, bevelSegments: 2, curveSegments: 6 }), T.y), white);
  for (const [a, s, top] of legs) for (const k of [-1, 1]) pipe([V(a, SOLE, s * k), V(a, SOLE + 1.1, s * k), V(top, T.y, 0.84 * k)], 0.021, tube, 24, 0.35);
  for (const k of [-1, 1]) { pipe([V(-1.75, T.y - 0.03, 0.85 * k), V(-3.85, T.y - 0.03, 0.85 * k)], 0.019, tube, 4); pipe([V(C + 0.36, SOLE + 1.3, 0.5 * k), V(SEAT.a - 0.3, SOLE + 1.3, 0.55 * k)], 0.013, tube, 4); }
  for (const a of [-1.75, -2.8, -3.85]) pipe([V(a, T.y - 0.03, -0.85), V(a, T.y - 0.03, 0.85)], 0.017, tube, 4);
  for (let i = 0; i < 6; i++) {
    const s = -0.7 + i * 0.28; put(new THREE.CylinderGeometry(0.024, 0.024, 0.28, 12, 1, true), plate, T.from - 0.03, T.y + 0.08, s, 0, 0.3);
    if (i === 1 || i === 4) continue;
    const p = V(T.from - 0.0, T.y - 0.02, s), d = V(-0.296, 0.955, 0), at = (l: number) => p.clone().addScaledVector(d, l);
    pipe([at(0), at(0.5)], 0.013, black, 2); put(new THREE.CylinderGeometry(0.0022, 0.0075, 1.75, 6).translate(0, 0.875, 0), i % 2 ? blue : black, at(0.5).x, at(0.5).y, s, 0, 0.3);
    put(new THREE.CylinderGeometry(0.036, 0.036, 0.055, 18).rotateX(Math.PI / 2), i % 2 ? tube : orange, at(0.42).x + 0.055, at(0.42).y, s);
    for (const l of [0.72, 1.05, 1.4, 1.75]) put(new THREE.TorusGeometry(0.013 - l * 0.004, 0.0016, 5, 12), tube, at(l).x + 0.013, at(l).y, s, Math.PI / 2);
  }
  box(0.05, 0.05, 0.95, 0.015, black, T.to + 0.03, T.y + 0.075, 0); box(0.012, 0.03, 0.9, 0.004, lid, T.to + 0.056, T.y + 0.075, 0);
  put(new THREE.CylinderGeometry(0.075, 0.085, 0.05, 20), white, -2.5, T.y + 0.075, 0.45); pipe([V(-3.4, T.y + 0.04, 0.72), V(-3.62, T.y + 1.9, 0.74)], 0.006, white, 2); pipe([V(-3.4, T.y + 0.04, -0.72), V(-3.55, T.y + 1.35, -0.74)], 0.005, black, 2);

  // Two outboards on the transom.
  for (const s of [-0.36, 0.36]) {
    const E = STERN - 0.26, cowl = new THREE.SphereGeometry(1, 26, 18), cp = cowl.attributes.position;
    for (let i = 0; i < cp.count; i++) { const v = V(cp.getX(i), cp.getY(i), cp.getZ(i)), k = (Math.abs(v.x) ** 3.4 + Math.abs(v.y) ** 3 + Math.abs(v.z) ** 3) ** (-1 / 3.1); v.multiplyScalar(k); cp.setXYZ(i, v.x * (0.33 - 0.05 * v.y), v.y * 0.29, v.z * (0.2 - 0.025 * v.y)); }
    cowl.computeVertexNormals(); put(cowl, white, E - 0.06, 1.2, s, 0, 0.05); box(0.6, 0.03, 0.39, 0.012, black, E - 0.06, 0.97, s); box(0.34, 0.06, 0.404, 0.01, blue, E - 0.05, 1.22, s, 0, 0.05);
    box(0.28, 0.85, 0.16, 0.05, white, E - 0.02, 0.55, s); box(0.5, 0.03, 0.24, 0.01, white, E - 0.1, 0.0, s); box(0.2, 0.4, 0.075, 0.03, white, E - 0.02, -0.2, s); put(new THREE.CapsuleGeometry(0.055, 0.26, 6, 14), white, E - 0.02, -0.38, s, 0, Math.PI / 2);
    box(0.24, 0.4, 0.3, 0.03, black, E + 0.2, 0.6, s); pipe([V(E + 0.15, 0.95, s), V(E + 0.38, 1.08, s * 0.8), V(STERN + 0.32, 0.93, s * 0.5)], 0.022, black, 14);
  }

  // Things that belong to a day out: an ice box, a bucket of water, a coiled rope, a gaff, a towel over the rail.
  box(0.78, 0.4, 0.44, 0.035, lid, -4.32, SOLE + 0.2, -0.62); box(0.8, 0.07, 0.46, 0.025, blue, -4.32, SOLE + 0.43, -0.62); for (const s of [-0.13, 0.13]) box(0.05, 0.09, 0.02, 0.006, black, -4.32 + s * 1.7, SOLE + 0.4, -0.385);
  put(new THREE.CylinderGeometry(0.15, 0.12, 0.3, 24, 1, true), mat('#d9b21f', 0.5, 0, '', { side: THREE.DoubleSide }), -1.15, SOLE + 0.15, 0.72); put(new THREE.CircleGeometry(0.14, 24).rotateX(-Math.PI / 2), glass, -1.15, SOLE + 0.22, 0.72);
  for (let i = 0; i < 5; i++) put(new THREE.TorusGeometry(0.15 - i * 0.012, 0.009, 6, 30), rope, 1.02, DECK + 0.01 + i * 0.015, 0.22 + 0.006 * i, 0, 0, Math.PI / 2);
  pipe([V(-1.0, sheer(-1) + 0.03, -1.12), V(-2.6, sheer(-2.6) + 0.03, -1.13)], 0.014, blue, 2); pipe([V(-2.6, sheer(-2.6) + 0.03, -1.13), V(-2.72, sheer(-2.6) + 0.03, -1.13), V(-2.74, sheer(-2.6) + 0.03, -1.07), V(-2.67, sheer(-2.6) + 0.03, -1.05)], 0.004, tube, 14);

  boat.rotation.y = Math.PI / 2 - (HEADING * Math.PI) / 180;
  mergeStatic(boat);
  boat.updateMatrixWorld(true);
  return boat;
}
/** Where the mooring rope leaves the bow. */
export const BOW_ROLLER = { a: BOW + 0.17, y: sheer(BOW) + 0.07 };

/** A lantern on the bow deck, for the night. */
export async function buildLantern(ctx: BuildContext) {
  const lantern = (await ctx.loadModel('lantern')).clone(true), [x, z] = toWorld(0.72, -0.58);
  lantern.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const k = (m.material as THREE.MeshStandardMaterial).clone();
    if (k.transparent) { k.opacity = 0.25; k.roughness = 0.05; k.depthWrite = false; }
    m.material = surface(k, { shore: false, key: 'lantern' }); m.castShadow = !k.transparent; m.layers.enable(LAYER_REFLECT);
  });
  lantern.position.set(x, DECK, z); lantern.rotation.y = 0.7;
  const flame = new THREE.Mesh(new THREE.SphereGeometry(0.014, 10, 10).scale(0.8, 1.7, 0.8), new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 4.2, 1.1) }));
  flame.position.set(x, DECK + 0.115, z);
  ctx.lamp(x, DECK + 0.13, z);
  ctx.onUpdate(() => { flame.visible = G.uLampColor.value.r > 0; });
  ctx.scene.add(lantern, flame);
}
