import * as THREE from 'three';
import type { BuildContext } from '../../types';
import { LAYER_REFLECT } from '../../../render/globals';
import { surface } from '../../../render/surface';
import { lerp, type Rng } from '../../../core/math';
import { Batch, plain, textured } from './kit';
import { CABINS, DECK, QUAY, WALK, WALK_SOUTH, inCabin, onDeck, type Cabin } from './shore';

/** Piles stand in the tide: black with algae at the bottom, bleached at the top. */
const TIDE_MARK = `{
  float n = texture2D(uNoise2, vec2(vWP.x + vWP.z, vWP.y * 0.4) / 1.3).r - 0.5;
  float weed = 1.0 - smoothstep(0.35, 0.75, vWP.y + n * 0.7), damp = 1.0 - smoothstep(0.7, 1.35, vWP.y + n * 0.6);
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.42, 0.4, 0.36), damp);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.032, 0.034, 0.014) * (0.6 + 1.6 * texture2D(uNoise2, vWP.xy * 1.7 + vWP.z).g), weed * 0.85);
  roughnessFactor = mix(roughnessFactor, 0.45, damp * 0.6);
}`;

const WHITE = new THREE.Color('#e4e2da'), GLASS = new THREE.Color('#0a0e11');
const DECK_STRIP = { width: 0.3, count: 5 };

interface Kit { boards: Batch; trim: Batch; glass: Batch; roof: Batch; timber: Batch; deck: Batch; rope: Batch; buoy: Batch }

/** Frame, bars and pane of a window in the plane of a wall, with +z outside. */
function windowAt(k: Kit, wall: THREE.Matrix4, x: number, y: number, w: number, h: number, bars: [number, number]) {
  for (const b of [k.trim, k.glass]) b.at.copy(wall);
  const t = 0.1;
  k.glass.tone.copy(GLASS);
  k.glass.poly([[x - w / 2, y - h / 2, 0.03], [x + w / 2, y - h / 2, 0.03], [x + w / 2, y + h / 2, 0.03], [x - w / 2, y + h / 2, 0.03]], [[0, 0], [1, 0], [1, 1], [0, 1]]);
  k.trim.tone.copy(WHITE);
  for (const s of [-1, 1]) {
    k.trim.box(x + s * (w / 2 + t / 2), y, 0.035, t, h + t * 2.4, 0.07);
    k.trim.beam([x - w / 2, y + s * (h / 2 + t / 2), 0.035], [x + w / 2, y + s * (h / 2 + t / 2), 0.035], 0.07 + (s < 0 ? 0.05 : 0), t);
  }
  for (let i = 1; i < bars[0]; i++) k.trim.box(x - w / 2 + (w * i) / bars[0], y, 0.045, 0.045, h, 0.035);
  for (let i = 1; i < bars[1]; i++) { const yy = y - h / 2 + (h * i) / bars[1]; k.trim.beam([x - w / 2, yy, 0.042], [x + w / 2, yy, 0.042], 0.03, 0.035); }
}

function cabin(k: Kit, c: Cabin, ctx: BuildContext, r: Rng) {
  const a = (c.facing * Math.PI) / 180, L = c.length, W = c.width, H = c.wall, rise = (W / 2) * 0.88, spot = (across: number, along: number) => [c.x + Math.cos(a) * across + Math.sin(a) * along, c.z + Math.sin(a) * across - Math.cos(a) * along] as const;
  let base = c.base;
  if (base === null) { base = 0; for (let i = -1; i <= 1; i += 0.5) for (let j = -1; j <= 1; j += 0.5) base = Math.max(base, ctx.ground(...spot((i * W) / 2, (j * L) / 2)) + 0.3); }
  const m = new THREE.Matrix4().makeTranslation(c.x, base, c.z).multiply(new THREE.Matrix4().makeRotationY(-a));
  // Each wall in its own plane, +z outside: front, back, right, left.
  const walls = ([[0, -L / 2, Math.PI], [0, L / 2, 0], [W / 2, 0, Math.PI / 2], [-W / 2, 0, -Math.PI / 2]] as const).map(([x, z, t]) => m.clone().multiply(new THREE.Matrix4().makeTranslation(x, 0, z)).multiply(new THREE.Matrix4().makeRotationY(t)));
  k.boards.tone.set(c.paint).multiplyScalar(c.paint === '#a8402f' ? 1.5 + r() * 0.5 : 1.9);
  walls.forEach((w, i) => {
    k.boards.at.copy(w);
    const shift: [number, number] = [r() * 5, r() * 5];
    if (i < 2) { const p = [[-W / 2, -0.25], [W / 2, -0.25], [W / 2, H], [0, H + rise], [-W / 2, H]] as [number, number][]; k.boards.poly(p.map(([x, y]) => [x, y, 0]), p, shift); }
    else { const p = [[-L / 2, -0.25], [L / 2, -0.25], [L / 2, H], [-L / 2, H]] as [number, number][]; k.boards.poly(p.map(([x, y]) => [x, y, 0]), p, shift); }
    k.trim.at.copy(w); k.trim.tone.copy(WHITE);
    const half = i < 2 ? W / 2 : L / 2;
    for (const s of [-1, 1]) k.trim.box(s * (half - 0.05), H / 2 - 0.12, 0.012, 0.13, H + 0.25, 0.03);
    if (i < 2) for (const s of [-1, 1]) k.trim.beam([s * (W / 2 + 0.36), H - 0.36 * 0.88 + 0.02, 0.33], [0, H + rise + 0.02, 0.33], 0.035, 0.2); // barge boards
  });
  k.roof.at.copy(m); k.roof.tone.setScalar(0.8 + 0.35 * r());
  for (const s of [-1, 1]) k.roof.beam([s * (W / 2 + 0.38), H - 0.38 * 0.88 + 0.1, 0], [0, H + rise + 0.1, 0], L + 0.66, 0.09);
  k.trim.at.copy(m); k.trim.tone.set('#4a4c4d');
  k.trim.beam([0, H + rise + 0.17, -L / 2 - 0.34], [0, H + rise + 0.17, L / 2 + 0.34], 0.24, 0.05);
  k.trim.tone.set('#8d8a84'); k.trim.box(W * 0.12, H + rise + 0.2, L * 0.16, 0.5, 1.1, 0.5);
  k.trim.tone.set('#3a3b3c'); k.trim.box(W * 0.12, H + rise + 0.78, L * 0.16, 0.62, 0.07, 0.62);

  // Front: a door and a window below, a loft window above. Tall houses have two floors of windows.
  const floors = H > 4 ? 2 : 1, front = walls[0];
  const door = W * 0.2 * (r() < 0.5 ? 1 : -1);
  k.trim.at.copy(front); k.trim.tone.copy(WHITE);
  k.trim.box(door, 1.02, 0.03, 1.12, 2.16, 0.06);
  k.trim.tone.set(r() < 0.5 ? '#27433a' : '#2b3f55'); k.trim.box(door, 1, 0.05, 0.9, 2, 0.06);
  k.trim.tone.multiplyScalar(0.72); for (const y of [0.52, 1.42]) for (const s of [-1, 1]) k.trim.box(door + s * 0.2, y, 0.075, 0.27, 0.62, 0.02);
  k.trim.tone.set('#77797a'); k.trim.box(door + 0.36, 1.02, 0.1, 0.03, 0.13, 0.05);
  windowAt(k, front, -door * 1.15, 1.42, 1.05, 1.05, [2, 2]);
  windowAt(k, front, 0, floors > 1 ? H - 0.75 : H + rise * 0.3, 0.8, 0.95, [2, 2]);
  windowAt(k, walls[1], 0, 1.45, 1, 1.05, [2, 2]);
  for (const w of [walls[2], walls[3]]) for (let f = 0; f < floors; f++) for (let i = 0, n = Math.max(2, Math.round(L / 3.4)); i < n; i++) windowAt(k, w, (i - (n - 1) / 2) * (L / n), 1.42 + f * 2.3, 1, 1.05, [2, 2]);

  // Joists and piles.
  k.timber.at.identity(); k.timber.tone.setScalar(0.95);
  const rows = Math.max(3, Math.round(L / 2.6)), y0 = base - 0.34;
  for (const s of [-1, 0, 1]) {
    const [x0, z0] = spot(s * (W / 2 - 0.2), -L / 2), [x1, z1] = spot(s * (W / 2 - 0.2), L / 2);
    k.timber.beam([x0, y0, z0], [x1, y0, z1], 0.2, 0.22);
    for (let i = 0; i <= rows; i++) {
      const [x, z] = spot(s * (W / 2 - 0.2), lerp(-L / 2 + 0.25, L / 2 - 0.25, i / rows)), g = ctx.ground(x, z);
      if (base - g > 0.4) k.timber.tube([[x + (r() - 0.5) * 0.08, g - 0.35, z + (r() - 0.5) * 0.08], [x, y0 - 0.1, z]], 0.14, 0.12, 9, false);
    }
  }
  // Net floats by the door.
  if (c.base !== null) {
    k.buoy.at.copy(front);
    for (let i = 0, n = 3 + Math.floor(r() * 4); i < n; i++) {
      const x = -Math.sign(door) * (W / 2 - 0.35 - (i % 2) * 0.24), y = 1.9 - i * 0.23, rad = 0.13 + r() * 0.05;
      k.buoy.tone.set(['#e8551f', '#e8551f', '#d9b02c', '#d8d4c6'][Math.floor(r() * 4)]);
      k.buoy.add(new THREE.SphereGeometry(rad, 14, 10).translate(x, y, rad + 0.02));
    }
    k.rope.at.copy(front); k.rope.tone.set('#7f8f7a');
    const rx = -Math.sign(door) * (W / 2 - 0.45); k.rope.tube([[rx, 2.05, 0.05], [rx + 0.05, 1.2, 0.07], [rx - 0.02, 0.6, 0.06]], 0.009, 0.009, 5);
  }
}

/** Planks one by one: from this close, a flat texture would show. */
function planks(k: Kit, r: Rng, rect: readonly number[], along: 'x' | 'z') {
  k.deck.at.identity();
  const [x0, z0, x1, z1] = rect, w = 0.215, n = Math.floor((along === 'x' ? z1 - z0 : x1 - x0) / w);
  for (let i = 0; i < n; i++) {
    const p = (along === 'x' ? z0 : x0) + (i + 0.5) * w, lift = DECK - 0.03 + (r() - 0.5) * 0.007, e0 = (r() - 0.5) * 0.05, e1 = (r() - 0.5) * 0.05;
    k.deck.tone.setScalar(1.5 + 0.7 * r());
    if (along === 'x') k.deck.beam([x0 + e0, lift, p], [x1 + e1, lift, p], w - 0.012, 0.055, [0, 1, 0], DECK_STRIP); else k.deck.beam([p, lift, z0 + e0], [p, lift, z1 + e1], w - 0.012, 0.055, [0, 1, 0], DECK_STRIP);
  }
}

function deck(k: Kit, ctx: BuildContext, r: Rng, rect: readonly number[], along: 'x' | 'z', step: number) {
  planks(k, r, rect, along);
  const [x0, z0, x1, z1] = rect, t = k.timber; t.at.identity(); t.tone.setScalar(0.95);
  const nx = Math.max(1, Math.round((x1 - x0 - 0.4) / step)), nz = Math.max(1, Math.round((z1 - z0 - 0.4) / step)), ox = x0 + 0.2, oz = z0 + 0.2, dx = (x1 - x0 - 0.4) / nx, dz = (z1 - z0 - 0.4) / nz;
  for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) {
    const x = ox + i * dx, z = oz + j * dz, g = ctx.ground(x, z);
    if (DECK - g < 0.5) continue;
    t.tube([[x + (r() - 0.5) * 0.14, g - 0.5, z + (r() - 0.5) * 0.14], [x, DECK - 0.3, z]], 0.16, 0.13, 10, false);
    // Braces against the swell, on the outer rows.
    if (g < -0.6 && i < nx && (j === 0 || j === nz)) t.beam([x, Math.max(g, -1.2), z + (j ? 0.14 : -0.14)], [x + dx, DECK - 0.5, z + (j ? 0.14 : -0.14)], 0.06, 0.15);
  }
  // Beams run across the planks, at every row of piles.
  if (along === 'z') for (let j = 0; j <= nz; j++) t.beam([x0 - 0.05, DECK - 0.18, oz + j * dz], [x1 + 0.05, DECK - 0.18, oz + j * dz], 0.2, 0.24);
  else for (let i = 0; i <= nx; i++) t.beam([ox + i * dx, DECK - 0.18, z0 - 0.05], [ox + i * dx, DECK - 0.18, z1 + 0.05], 0.2, 0.24);
}

function quayFittings(k: Kit, ctx: BuildContext, r: Rng) {
  const [x0, z0, x1, z1] = QUAY, t = k.timber;
  t.at.identity(); t.tone.setScalar(1.15);
  // Kerb on blocks along the water.
  const kerb = (a: [number, number], b: [number, number]) => {
    t.beam([a[0], DECK + 0.17, a[1]], [b[0], DECK + 0.17, b[1]], 0.17, 0.15);
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.round(l / 1.6);
    for (let i = 0; i <= n; i++) t.box(lerp(a[0], b[0], i / n), DECK + 0.045, lerp(a[1], b[1], i / n), 0.16, 0.1, 0.16);
  };
  kerb([x0 + 0.12, z0 + 0.12], [x0 + 0.12, z1 - 0.12]); kerb([x0 + 0.3, z0 + 0.12], [WALK[0] - 0.1, z0 + 0.12]); kerb([x0 + 0.3, z1 - 0.12], [WALK_SOUTH[0] - 0.1, z1 - 0.12]);
  // Mooring posts.
  for (const [x, z] of [[-8.3, -3.6], [-3.2, -3.7], [-8.3, 3.8], [-2.6, 3.9]]) { t.tube([[x, DECK - 0.3, z], [x, DECK + 0.62, z]], 0.13, 0.12, 12); k.trim.at.identity(); k.trim.tone.set('#6d6f70'); k.trim.beam([x - 0.24, DECK + 0.42, z], [x + 0.24, DECK + 0.42, z], 0.045, 0.045); }
  // Ladder down to the water.
  const lx = x0 - 0.12; for (const z of [1.3, 1.75]) t.beam([lx, -1.1, z], [lx, DECK + 0.45, z], 0.09, 0.06); for (let y = -0.9; y < DECK + 0.2; y += 0.3) t.beam([lx, y, 1.3], [lx, y, 1.75], 0.045, 0.06);
  // Old tyres as fenders.
  k.rope.at.identity(); k.rope.tone.set('#17181a');
  for (const x of [-6.6, -1.2]) k.rope.add(new THREE.TorusGeometry(0.29, 0.1, 10, 22).translate(x, 0.95, z0 - 0.16));
  k.rope.tone.set('#6f7b86'); for (const x of [-6.6, -1.2]) k.rope.tube([[x, 1.22, z0 - 0.18], [x + 0.02, DECK + 0.1, z0 - 0.06], [x, DECK + 0.27, z0 + 0.12]], 0.013, 0.013, 6);
  // Coils of rope.
  for (const [cx, cz, tone] of [[-7.4, 3.1, '#4f8a86'], [1.4, -3.3, '#b9a67c'], [6.2, 3.4, '#c7682f']] as const) {
    k.rope.tone.set(tone); const p: [number, number, number][] = [];
    for (let a = 0; a < 6.283 * 6; a += 0.34) { const q = a / (6.283 * 6); p.push([cx + Math.cos(a) * (0.3 - 0.02 * Math.sin(a * 3.1)), DECK + 0.02 + q * 0.13 + 0.008 * Math.sin(a * 5), cz + Math.sin(a) * (0.27 + 0.02 * Math.sin(a * 2.3))]); }
    p.push([cx + 0.5, DECK + 0.02, cz + 0.12], [cx + 0.95, DECK + 0.015, cz - 0.1]);
    k.rope.tube(p, 0.014, 0.014, 6);
  }
  // Lamp posts along the boardwalk.
  k.trim.at.identity();
  for (const [x, z] of [[2.55, -4.7], [2.5, -27], [2.5, -48.5], [16.4, 3.9]]) {
    k.trim.tone.set('#3c4245'); k.trim.tube([[x, DECK - 0.1, z], [x, DECK + 3.1, z], [x + 0.12, DECK + 3.35, z], [x + 0.5, DECK + 3.42, z]], 0.045, 0.03, 8);
    k.trim.add(new THREE.ConeGeometry(0.2, 0.18, 16, 1, true).translate(x + 0.52, DECK + 3.36, z)); k.trim.tone.set('#efe9d8'); k.trim.add(new THREE.SphereGeometry(0.07, 10, 8).translate(x + 0.52, DECK + 3.29, z));
  }
  void ctx; void r; void x1;
}

/** Racks of round poles where cod dries in the wind from February to June. */
function racks(k: Kit, ctx: BuildContext, r: Rng, scene: THREE.Scene) {
  const t = k.timber, fish: THREE.Matrix4[] = []; t.at.identity(); t.tone.setScalar(1.35);
  const q = new THREE.Quaternion(), e = new THREE.Euler();
  for (const [cx, cz, turn, frames] of [[25, 3.5, 1.35, 6], [30.5, -8.5, 1.5, 6], [29, 17, 1.2, 5], [34, -26, 1.45, 6], [40, -44, 1.3, 5]] as const) {
    const dx = Math.cos(turn), dz = Math.sin(turn), gap = 2.6, half = ((frames - 1) * gap) / 2;
    const at = (u: number, v: number): [number, number] => [cx + dx * u - dz * v, cz + dz * u + dx * v];
    const tops: number[] = [];
    let top = 0; for (let i = 0; i < frames; i++) top = Math.max(top, ctx.ground(...at(i * gap - half, 0)) + 3.5);
    for (let i = 0; i < frames; i++) {
      const u = i * gap - half; tops.push(top);
      for (const s of [-1, 1]) { const [x, z] = at(u, s * 1.65), [x1, z1] = at(u, -s * 0.22); t.tube([[x, ctx.ground(x, z) - 0.2, z], [x1, top + 0.45, z1]], 0.065, 0.045, 7); }
    }
    for (const [v, y] of [[0, 0.12], [-0.72, -1.25], [0.72, -1.25], [0, -1.3]] as const) {
      const [x0, z0] = at(-half - 0.5, v), [x1, z1] = at(half + 0.5, v);
      t.tube([[x0, top + y, z0], [(x0 + x1) / 2, top + y - 0.05, (z0 + z1) / 2], [x1, top + y, z1]], 0.045, 0.04, 6);
      for (let u = -half - 0.3; u < half + 0.3; u += (0.12 + r() * 0.06) / Math.max(0.42, Math.min(1, ctx.density * 1.4))) {
        if (r() < 0.12) { u += 0.25; continue; }
        const [x, z] = at(u, v), s = 0.8 + 0.5 * r();
        for (const side of [-1, 1]) fish.push(new THREE.Matrix4().compose(new THREE.Vector3(x - dz * side * 0.05, top + y + 0.02, z + dx * side * 0.05), q.setFromEuler(e.set(side * 0.06 * Math.cos(turn), -turn + (side > 0 ? 0 : Math.PI) + (r() - 0.5) * 1.5, (r() - 0.5) * 0.12)), new THREE.Vector3(s * (0.75 + 0.5 * r()), s, s)));
      }
    }
  }
  // One dried cod without its head, hung by the tail: a stiff fan of a tail, thin at the root, and an open, shrunken belly.
  const NU = 4, NV = 7, pos: number[] = [], col: number[] = [], idx: number[] = [], skin = new THREE.Color('#7d5c33'), flesh = new THREE.Color('#c39a5c'), c = new THREE.Color();
  for (let j = 0; j <= NV; j++) for (let i = 0; i <= NU; i++) {
    const v = j / NV, a = (i / NU) * 2 - 1, tail = Math.max(0, 1 - v / 0.2);
    const w = tail > 0 ? 0.016 + 0.05 * tail ** 1.4 : 0.016 + 0.075 * Math.sin(Math.min(1, (v - 0.2) / 0.62) * 1.7) ** 1.3, curl = tail > 0 ? 0.15 : 1.9 - 0.7 * v;
    const ragged = v > 0.9 ? 0.05 * Math.sin(i * 2.1) + 0.03 * Math.abs(a) : 0;
    // The body is a sheet that curls around the missing guts, open to one side.
    pos.push(Math.sin(a * curl) * w / Math.max(0.6, curl * 0.55), 0.12 - v * 0.66 + ragged + tail * 0.03 * Math.abs(a), (Math.cos(a * curl) - 0.6) * w * 0.8 + 0.03 * Math.sin(v * 5));
    c.copy(skin).lerp(flesh, Math.abs(a) ** 2 * 0.7 * (tail > 0 ? 0.3 : 1)).multiplyScalar(0.72 + 0.4 * Math.sin(v * 31 + a * 4) ** 2 - 0.25 * tail); col.push(c.r, c.g, c.b);
    if (i && j) { const n = j * (NU + 1) + i; idx.push(n - NU - 2, n - 1, n - NU - 1, n - NU - 1, n - 1, n); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals();
  const mesh = new THREE.InstancedMesh(g, plain(0.75, {}, { side: THREE.DoubleSide }), fish.length);
  fish.forEach((f, i) => { mesh.setMatrixAt(i, f); mesh.setColorAt(i, c.setScalar(0.65 + 0.6 * r())); });
  mesh.castShadow = ctx.density > 0.5; mesh.receiveShadow = true; mesh.computeBoundingSphere(); scene.add(mesh);
}

/** Villages across the water, and the bridge. Seen from 200 m to 3 km, so shapes and colours are enough. */
function distant(ctx: BuildContext, r: Rng) {
  const b = new Batch(r), group: THREE.Object3D[] = [];
  const colours = ['#8f2e20', '#8f2e20', '#8f2e20', '#a63a28', '#d9d6cb', '#d9d6cb', '#c08a35', '#3d4e57'];
  const house = (x: number, z: number, turn: number, big: number) => {
    const g = ctx.ground(x, z), L = (8 + r() * 5) * big, W = (6 + r() * 2) * big, H = (2.7 + (r() < 0.4 ? 2.2 : 0)) * big, top = H + W * 0.42;
    b.at.makeTranslation(x, g, z).multiply(new THREE.Matrix4().makeRotationY(turn));
    b.tone.set(colours[Math.floor(r() * colours.length)]);
    b.poly([[-W / 2, -2, L / 2], [W / 2, -2, L / 2], [W / 2, H, L / 2], [0, top, L / 2], [-W / 2, H, L / 2]], [[0, 0], [0, 0], [0, 0], [0, 0], [0, 0]]);
    b.poly([[W / 2, -2, -L / 2], [-W / 2, -2, -L / 2], [-W / 2, H, -L / 2], [0, top, -L / 2], [W / 2, H, -L / 2]], [[0, 0], [0, 0], [0, 0], [0, 0], [0, 0]]);
    for (const s of [-1, 1]) { const q: [number, number, number][] = [[s * W / 2, -2, s * L / 2], [s * W / 2, -2, -s * L / 2], [s * W / 2, H, -s * L / 2], [s * W / 2, H, s * L / 2]]; b.poly(q, [[0, 0], [0, 0], [0, 0], [0, 0]]); }
    b.tone.set('#1a1f22'); for (const s of [-1, 1]) for (let i = -1; i <= 1; i++) b.box(s * W / 2, H - 1.2 * big, (i * L) / 3.4, 0.1, 1.1 * big, 1.1 * big);
    b.tone.set(r() < 0.6 ? '#3f4346' : '#5a3a30');
    for (const s of [-1, 1]) b.beam([s * (W / 2 + 0.4), H - 0.3, 0], [0, top + 0.05, 0], L + 0.8, 0.18);
  };
  // Areas in metres from the player: Reine, its north shore, the island before it, Sakrisøy, and the rest of Hamnøy.
  for (const [x0, z0, x1, z1, n, size] of [[-1849, 1240, -1449, 2120, 46, 1.25], [-2369, 760, -1609, 1000, 22, 1.25], [-1569, 400, -1069, 560, 12, 1.2], [-889, 540, -369, 700, 16, 1.15], [112, -70, 330, 230, 20, 1], [-300, 260, -120, 420, 2, 1]]) {
    for (let i = 0, k = 0; i < n && k < n * 40; k++) {
      const x = lerp(x0, x1, r()), z = lerp(z0, z1, r()), h = ctx.ground(x, z), steep = Math.hypot(ctx.ground(x + 6, z) - h, ctx.ground(x, z + 6) - h);
      if (h < 1.2 || h > 22 || steep > 2) continue;
      house(x, z, Math.floor(r() * 2) * 1.57 + 0.3 * (r() - 0.5) + 0.5, size); i++;
    }
  }
  // The road bridge from Hamnøy to the next island.
  b.at.identity(); b.tone.set('#a9a69c');
  const bx0 = -112, bx1 = 142, bz = 205, N = 14, deckY = (u: number) => 6.2 + 4.2 * Math.sin(Math.PI * u);
  for (let i = 0; i < N; i++) {
    const u0 = i / N, u1 = (i + 1) / N, xa = lerp(bx0, bx1, u0), xb = lerp(bx0, bx1, u1);
    b.beam([xa, deckY(u0), bz], [xb + 0.1, deckY(u1), bz], 5.4, 0.9);
    for (const s of [-1, 1]) b.beam([xa, deckY(u0) + 1.35, bz + s * 2.6], [xb, deckY(u1) + 1.35, bz + s * 2.6], 0.08, 0.1);
    for (const s of [-1, 1]) for (let j = 0; j < 7; j++) { const u = lerp(u0, u1, j / 7), x = lerp(bx0, bx1, u); b.box(x, deckY(u) + 0.9, bz + s * 2.6, 0.07, 0.95, 0.07); }
    if (i % 2 === 1) { const y = deckY(u0) - 0.4; b.box(xa, (y - 9) / 2, bz, 1.1, y + 9, 3.4); }
  }
  group.push(b.mesh(plain(0.85, { key: 'far-house' }), { shadow: false }));
  return group;
}

/** Models from Poly Haven that stand around on the quay. */
async function props(ctx: BuildContext, r: Rng) {
  const put = async (name: string, spots: [number, number, number, number, number?][]) => {
    const model = await ctx.loadModel(name), box = new THREE.Box3().setFromObject(model), h = box.max.y - box.min.y;
    model.updateMatrixWorld(true);
    model.traverse((o) => {
      const src = o as THREE.Mesh; if (!src.isMesh) return;
      const material = (src.material as THREE.MeshStandardMaterial).clone(); material.transparent = false; material.depthWrite = true; if (material.map) material.map.anisotropy = 8;
      const mesh = new THREE.InstancedMesh(src.geometry, surface(material, { key: 'prop' }), spots.length), c = new THREE.Color();
      spots.forEach(([x, z, level, turn, tone], i) => {
        const y = (onDeck(x, z) ? DECK : ctx.ground(x, z)) + level * h * 0.93;
        mesh.setMatrixAt(i, new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, turn, 0)), new THREE.Vector3(1, 1, 1)).multiply(src.matrixWorld));
        mesh.setColorAt(i, tone === undefined ? c.setScalar(1) : c.setHSL(tone, 0.55, 0.55));
      });
      mesh.castShadow = mesh.receiveShadow = true; mesh.layers.enable(LAYER_REFLECT); mesh.computeBoundingSphere();
      ctx.scene.add(mesh);
    });
  };
  const j = () => (r() - 0.5) * 0.12;
  await Promise.all([
    put('fish-crate', [[0.2, 3.5, 0, j()], [0.2, 3.5, 1, j()], [0.2, 3.5, 2, j()], [0.8, 3.55, 0, j(), 0.58], [0.8, 3.55, 1, j(), 0.58], [-5.4, 3.5, 0, 0.5], [8.2, -3.5, 0, j()], [8.2, -3.5, 1, j(), 0.58], [8.8, -3.45, 0, j()], [8.8, -3.45, 1, j()], [8.8, -3.45, 2, j()], [8.8, -3.45, 3, j(), 0.58]]),
    put('wooden-crate', [[2.1, 3.4, 0, 1.4], [9.9, -3.3, 0, 0.1], [9.9, -3.3, 1, 0.24], [5.4, -13.4, 0, 1.57]]),
    put('wooden-bucket', [[-4.5, 3.4, 0, 0.6], [5.2, -8, 0, 2]]),
  ]);
}

export async function buildVillage(ctx: BuildContext) {
  const { scene, rng: r } = ctx;
  const [boards, slate, timber, planking] = await Promise.all([
    textured('painted-boards', { key: 'boards', bump: 1.3 }), textured('slate-shingles', { key: 'slate', bump: 1.4 }),
    textured('rough-timber', { key: 'pile', fragment: TIDE_MARK }), textured('deck-planks', { key: 'deck', bump: 1.2 }),
  ]);
  const k: Kit = { boards: new Batch(r, 1.6), trim: new Batch(r), glass: new Batch(r), roof: new Batch(r, 5), timber: new Batch(r, 0.9), deck: new Batch(r, 1.5), rope: new Batch(r), buoy: new Batch(r) };
  k.timber.vary = 0.22; k.trim.vary = 0.04;
  for (const c of CABINS) cabin(k, c, ctx, r);
  deck(k, ctx, r, QUAY, 'z', 2.9); deck(k, ctx, r, WALK, 'x', 2.4); deck(k, ctx, r, WALK_SOUTH, 'x', 2.4);
  quayFittings(k, ctx, r);
  racks(k, ctx, r, scene);
  scene.add(
    k.boards.mesh(boards), k.roof.mesh(slate), k.trim.mesh(plain(0.55)), k.timber.mesh(timber, { wet: true }), k.deck.mesh(planking),
    k.glass.mesh(plain(0.04, { key: 'glass' }, { envMapIntensity: 1.6 }), { shadow: false }), k.rope.mesh(plain(0.8)), k.buoy.mesh(plain(0.32)),
    ...distant(ctx, r),
  );
  await props(ctx, r);
}

/** Nothing grows under a roof or through a deck. */
export const covered = (x: number, z: number) => onDeck(x, z, 0.1) || inCabin(x, z, 0.1);
