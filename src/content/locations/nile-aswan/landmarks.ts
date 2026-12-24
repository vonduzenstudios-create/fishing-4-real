import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp, lerp, noise2, rng, smoothstep, type Rng } from '../../../core/math';
import { LAYER_REFLECT, LAYER_REFRACT } from '../../../render/globals';
import { surface } from '../../../render/surface';
import type { BuildContext } from '../../types';
import { desert, green, shore, SPAWN } from './shape';

type V3 = [number, number, number];
const linear = (hex: string) => new THREE.Color(hex);

/** Collects coloured pieces that become one mesh. */
class Kit {
  private parts: THREE.BufferGeometry[] = [];
  add(g: THREE.BufferGeometry, color: THREE.Color | string, at?: THREE.Matrix4) {
    const q = g.index ? g.toNonIndexed() : g.clone(), c = typeof color === 'string' ? linear(color) : color, n = q.attributes.position.count, a = new Float32Array(n * 3);
    for (const name of Object.keys(q.attributes)) if (!['position', 'normal'].includes(name)) q.deleteAttribute(name);
    for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
    q.setAttribute('color', new THREE.BufferAttribute(a, 3));
    if (at) q.applyMatrix4(at);
    this.parts.push(q);
    return this;
  }
  box(size: V3, at: V3, color: THREE.Color | string, turn = 0) { return this.add(new THREE.BoxGeometry(...size), color, new THREE.Matrix4().makeRotationY(turn).setPosition(...at)); }
  /** A round bar between two points. */
  bar(a: V3, b: V3, r0: number, r1: number, color: THREE.Color | string, sides = 8) {
    const p = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(p), l = d.length();
    return this.add(new THREE.CylinderGeometry(r1, r0, l, sides, 1), color, new THREE.Matrix4().compose(p.addScaledVector(d, 0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()), new THREE.Vector3(1, 1, 1)));
  }
  build() { return mergeGeometries(this.parts); }
}

/** Plastered or cut stone walls: stains, and courses of blocks where `courses` is above 0 (their height in metres). */
const wall = (courses: number, key: string) => surface(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 }), {
  key: `nile-wall-${key}`,
  fragment: `{
    float stain = texture2D(uNoise2, vec2(vWP.x + vWP.z, vWP.y * 0.6) / 9.0).r, grain = texture2D(uNoise2, vec2(vWP.x - vWP.z, vWP.y) / 1.7).g;
    diffuseColor.rgb *= mix(0.74, 1.16, stain) * mix(0.9, 1.1, grain);
    ${courses ? `float hgt = vWP.y / ${courses.toFixed(3)}, row = floor(hgt);
    vec2 cell = vec2(fract((vWP.x + vWP.z) * 0.72 / ${(courses * 1.9).toFixed(3)} + row * 0.47), fract(hgt));
    vec2 px = max(fwidth(vec2((vWP.x + vWP.z) * 0.72 / ${(courses * 1.9).toFixed(3)}, hgt)), 1e-4);
    float joint = max(1.0 - smoothstep(0.0, 0.03 + px.x, min(cell.x, 1.0 - cell.x)), 1.0 - smoothstep(0.0, 0.05 + px.y, min(cell.y, 1.0 - cell.y)));
    diffuseColor.rgb *= 1.0 - 0.32 * joint * (1.0 - smoothstep(0.3, 1.2, px.y));` : ''}
  }`,
});

function place(ctx: BuildContext, g: THREE.BufferGeometry, m: THREE.Material, wet = false) {
  const mesh = new THREE.Mesh(g, m);
  mesh.castShadow = mesh.receiveShadow = true; mesh.renderOrder = 2;
  mesh.layers.enable(LAYER_REFLECT); if (wet) mesh.layers.enable(LAYER_REFRACT);
  ctx.scene.add(mesh);
  return mesh;
}
/** Lowest ground below a rectangle, so that walls never hang in the air. */
function footing(ctx: BuildContext, x: number, z: number, r: number) { let y = 1e9, t = -1e9; for (const [a, b] of [[0, 0], [-r, -r], [r, -r], [-r, r], [r, r]]) { const h = ctx.ground(x + a, z + b); y = Math.min(y, h); t = Math.max(t, h); } return [y, t]; }

/** A dome on a low drum. */
function dome(k: Kit, x: number, y: number, z: number, r: number, color: string) {
  k.add(new THREE.CylinderGeometry(r * 1.04, r * 1.08, r * 0.5, 20), color, new THREE.Matrix4().setPosition(x, y + r * 0.25, z));
  k.add(new THREE.SphereGeometry(r, 24, 14, 0, 6.2832, 0, Math.PI / 2).scale(1, 1.12, 1), color, new THREE.Matrix4().setPosition(x, y + r * 0.5, z));
  k.bar([x, y + r * 1.6, z], [x, y + r * 2.15, z], r * 0.05, r * 0.015, '#8d7442', 6);
}

/** The mausoleum of the Aga Khan: a walled court of pink sandstone with a domed tomb, on the brow of the hill. */
function mausoleum(ctx: BuildContext, x: number, z: number) {
  const k = new Kit(), stone = '#c49f82', pale = '#cfae92', dark = '#4a372b', [low, top] = footing(ctx, x, z, 15), y0 = top + 0.3, H = 9.5, W = 27, D = 33, turn = 0.35;
  k.box([W + 3, y0 - low + 1, D + 3], [0, (y0 + low - 1) / 2, 0], '#b08e74');
  for (const s of [-1, 1]) { k.box([1.4, H, D], [(s * W) / 2, y0 + H / 2, 0], stone); k.box([W, H, 1.4], [0, y0 + H / 2, (s * D) / 2], stone); }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box([4.6, H + 2.2, 4.6], [(sx * (W - 1)) / 2, y0 + H / 2 + 1.1, (sz * (D - 1)) / 2], pale);
  // Tomb chamber with its dome, and a stepped parapet all around.
  k.box([12, H + 4, 11], [0, y0 + H / 2 + 2, -D / 2 + 6], pale); dome(k, 0, y0 + H + 4, -D / 2 + 6, 4.1, '#d2b397');
  const teeth = (x0: number, z0: number, x1: number, z1: number, y: number) => { const n = Math.round(Math.hypot(x1 - x0, z1 - z0) / 1.5); for (let i = 0; i <= n; i++) { const a = lerp(x0, x1, i / n), b = lerp(z0, z1, i / n); k.box([0.85, 0.7, 0.85], [a, y + 0.35, b], pale); k.box([0.4, 0.5, 0.4], [a, y + 0.95, b], pale); } };
  teeth(-W / 2, D / 2, W / 2, D / 2, y0 + H); teeth(-W / 2, -D / 2, -W / 2, D / 2, y0 + H); teeth(W / 2, -D / 2, W / 2, D / 2, y0 + H); teeth(-5.6, -D / 2 + 11.1, 5.6, -D / 2 + 11.1, y0 + H + 4); teeth(5.6, -D / 2 + 0.6, 5.6, -D / 2 + 11, y0 + H + 4);
  // Gate towards the river and tall blind niches.
  k.box([0.3, 5.4, 3.4], [W / 2 + 0.72, y0 + 2.7, 2], dark);
  for (let i = -3; i <= 3; i++) if (i) k.box([0.2, 5.2, 1.5], [W / 2 + 0.68, y0 + 4.6, 2 + i * 4.1], '#a37f66');
  for (let i = -3; i <= 3; i++) k.box([1.5, 5.2, 0.2], [i * 3.7, y0 + 4.6, D / 2 + 0.68], '#a37f66');
  const g = k.build(); g.applyMatrix4(new THREE.Matrix4().makeRotationY(turn).setPosition(x, 0, z));
  place(ctx, g, wall(0.62, 'stone'));
}

/** The white domed shrine on Qubbet el-Hawa, and the row of rock tombs below it with their causeways. */
function windDome(ctx: BuildContext) {
  let x = 900, z = -1840, best = -1e9;
  for (let i = -14; i <= 14; i++) for (let j = -14; j <= 14; j++) { const h = ctx.ground(900 + i * 25, -1840 + j * 25); if (h > best) { best = h; x = 900 + i * 25; z = -1840 + j * 25; } }
  const k = new Kit(), y = ctx.ground(x, z);
  k.box([11, 9, 11], [x, y + 3, z], '#cdb79a'); dome(k, x, y + 7.5, z, 4.8, '#dccbb2');
  // Doors on the side that faces the river, found by walking downhill.
  let dx = ctx.ground(x - 40, z) - ctx.ground(x + 40, z), dz = ctx.ground(x, z - 40) - ctx.ground(x, z + 40);
  const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l; const r = rng(5), turn = Math.atan2(dx, dz);
  for (let i = -9; i <= 9; i++) { const a = x + dx * 120 - dz * i * 17, b = z + dz * 120 + dx * i * 17, h = ctx.ground(a, b); k.box([12, 7, 5], [a, h + 1.5, b], '#b1885c', turn); k.box([2.2 + r(), 4, 0.6], [a + dx * 2.6, h + 2.4, b + dz * 2.6], '#1d1510', turn); }
  place(ctx, k.build(), wall(0, 'shrine')).castShadow = false;
}

/** Nubian houses on Elephantine and the town on the east bank. */
function houses(ctx: BuildContext) {
  const k = new Kit(), r = rng(41);
  const paint = ['#6f97a8', '#c98a3f', '#d9c39a', '#b9835a', '#e4dac6', '#94afb2', '#c7a176', '#a9764f', '#d8b48c'];
  const house = (x: number, z: number, w: number, d: number, floors: number, c: string, turn: number) => {
    const [low, top] = footing(ctx, x, z, Math.max(w, d) * 0.4), H = floors * 3.1, m = new THREE.Matrix4().makeRotationY(turn).setPosition(x, 0, z), box = (s: V3, p: V3, q: string) => k.add(new THREE.BoxGeometry(...s), q, m.clone().multiply(new THREE.Matrix4().setPosition(...p)));
    box([w, top - low + H + 0.6, d], [0, (top + low + H - 0.6) / 2, 0], c);
    box([w + 0.12, 0.45, d + 0.12], [0, top + H + 0.05, 0], r() < 0.5 ? '#e6dfd0' : c);
    if (r() < 0.35) box([w * 0.35, 2.4, d * 0.4], [w * 0.2, top + H + 1.2, 0], c);
    // Doors and windows are flat pictures just in front of the wall, two triangles each.
    const hole = (u: number, y: number, h: number, turned: boolean, s: number) => k.add(new THREE.PlaneGeometry(0.95, h), '#241d18', m.clone().multiply(new THREE.Matrix4().makeRotationY((turned ? Math.PI / 2 : 0) + (s < 0 ? Math.PI : 0)).setPosition(turned ? s * (w / 2 + 0.06) : u, y, turned ? u : s * (d / 2 + 0.06))));
    for (let f = 0; f < floors; f++) for (const s of [-1, 1]) {
      const n = Math.max(1, Math.floor(w / 3.2));
      for (let i = 0; i < n; i++) { const u = ((i + 0.5) / n - 0.5) * w; hole(u, top + f * 3.1 + (f || i ? 1.75 : 1.05), f || i ? 1.3 : 2.1, false, s); }
      const e = Math.max(1, Math.floor(d / 3.6)); for (let i = 0; i < e; i++) hole(((i + 0.5) / e - 0.5) * d, top + f * 3.1 + 1.75, 1.3, true, s);
    }
  };
  for (let i = 0, n = 0; i < 900 && n < 95; i++) {
    const x = 330 + r() * 260, z = -330 + r() * 460, d = shore(x, z);
    if (d > -9 || green(x, z) > 0.3 || noise2(x / 45, z / 45) < 0.35) continue;
    house(x, z, 7 + r() * 6, 6 + r() * 5, 1 + Math.floor(r() * 2.2), paint[Math.floor(r() * paint.length)], 0.3 + Math.round(r() * 2) * 0.12); n++;
  }
  for (let i = 0, n = 0; i < 900 && n < 170; i++) {
    const z = -1700 + r() * 2300, x = (z > 0 ? 850 - 0.55 * z : 850 - 0.44 * z) + Math.pow(r(), 1.6) * 620;
    if (ctx.ground(x, z) < 3 || ctx.ground(x - 25, z) < 1) continue;
    house(x, z, 12 + r() * 14, 11 + r() * 9, 2 + Math.floor(r() * 4), ['#c4ad8f', '#b69a7c', '#d3c3aa', '#a58a70', '#c9b7a3'][Math.floor(r() * 5)], 0.4); n++;
  }
  place(ctx, k.build(), wall(0, 'plaster')).castShadow = false;
}

// ---- Feluccas -------------------------------------------------------------------------------------------------------

const LENGTH = 9.4, BEAM = 1.42;
const half = (t: number) => BEAM * Math.pow(Math.sin(Math.PI * clamp(0.09 + t * 0.91)), 0.62); // t = 0 at the stern
const sheer = (t: number) => 0.62 + 0.2 * (1 - smoothstep(0, 0.4, t)) + 0.62 * Math.pow(smoothstep(0.35, 1, t), 1.6);
const keel = (t: number) => -0.42 + 0.34 * smoothstep(0.72, 1, t) + 0.16 * (1 - smoothstep(0, 0.2, t));

/** A grid of points as a surface with its own colours. */
function sheet(nu: number, nv: number, point: (u: number, v: number) => V3, color: (u: number, v: number) => THREE.Color, flip = false) {
  const p: number[] = [], c: number[] = [], idx: number[] = [];
  for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) { p.push(...point(i / nu, j / nv)); const q = color(i / nu, j / nv); c.push(q.r, q.g, q.b); }
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = i * (nv + 1) + j, b = a + nv + 1; if (flip) idx.push(a, a + 1, b, a + 1, b + 1, b); else idx.push(a, b, a + 1, a + 1, b, b + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.setIndex(idx); g.computeVertexNormals();
  return g.toNonIndexed();
}

function hull(stripe: string, trim: string) {
  const k = new Kit(), white = linear('#e4ded0'), band = linear(stripe), wood = linear('#7c5836'), red = linear('#7a2f22'), dark = linear('#5b4029');
  const parts: THREE.BufferGeometry[] = [];
  const X = (t: number) => (t - 0.5) * LENGTH;
  for (const s of [1, -1]) {
    parts.push(sheet(40, 12, (t, v) => { const y = lerp(keel(t), sheer(t), v); return [X(t), y, s * half(t) * Math.pow(Math.sin((v * 0.86 + 0.14 * v * v) * Math.PI * 0.5), 0.72)]; },
      (t, v) => { const y = lerp(keel(t), sheer(t), v), rail = sheer(t) - y; return y < 0.06 ? red : rail < 0.09 ? wood : rail < 0.25 ? band : white; }, s > 0));
    parts.push(sheet(30, 3, (t, v) => { const q = t * 0.95; return [X(q), lerp(0.14, sheer(q), v), s * half(q) * lerp(0.86, 0.94, v)]; }, (_, v) => (v > 0.5 ? white : dark), s < 0));
    // The rail closes the gap between the planks outside and inside.
    parts.push(sheet(40, 1, (t, v) => [X(t), sheer(t) + 0.015, s * half(t) * lerp(0.9, 1.02, v)], () => wood, s < 0));
    // Benches along both sides with cushions.
    k.box([4.4, 0.08, 0.5], [-0.9, 0.52, s * 0.98], '#8a6440'); k.box([4.3, 0.1, 0.46], [-0.9, 0.61, s * 0.98], trim);
  }
  parts.push(sheet(24, 4, (t, v) => { const q = 0.02 + t * 0.9; return [X(q), 0.15, (v * 2 - 1) * half(q) * 0.87]; }, () => wood, true));
  parts.push(sheet(8, 4, (t, v) => { const q = 0.76 + t * 0.235; return [X(q), sheer(q) - 0.06, (v * 2 - 1) * half(q) * 0.95]; }, () => wood, true)); // foredeck
  parts.push(sheet(1, 8, (t, v) => [X(0), lerp(keel(0), sheer(0), t), (v * 2 - 1) * half(0) * Math.pow(Math.sin(Math.max(t, 0.15) * Math.PI * 0.5), 0.72)], (t) => (t > 0.5 ? band : white), true)); // transom
  k.box([0.06, 1.15, 0.5], [X(0) - 0.12, 0.05, 0], '#6d4c30'); k.bar([X(0) - 0.1, 0.72, 0], [X(0) + 1.1, 0.95, 0.12], 0.035, 0.025, '#7c5836');
  k.box([0.9, 0.42, 0.7], [0.5, 0.36, 0], '#94703f');
  k.bar([1.35, 0.1, 0], [1.35, 5.2, 0], 0.085, 0.06, '#8a6238', 10);
  return mergeGeometries([k.build(), ...parts.map((g) => { const q = g; return q; })]);
}

// The long yard leans forward and carries the lateen sail.
const TACK: V3 = [3.55, 1.75, 0.12], PEAK: V3 = [-1.75, 11.6, 0.12], CLEW: V3 = [-3.6, 1.35, 1.05];
function sail(r: Rng) {
  const tone = 0.92 + 0.08 * r(), cloth = linear('#e9e2d2').multiplyScalar(tone), seam = cloth.clone().multiplyScalar(0.8), a = new THREE.Vector3(...TACK), b = new THREE.Vector3(...PEAK), c = new THREE.Vector3(...CLEW), n = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
  if (n.z < 0) n.negate();
  const patch = r();
  return sheet(26, 22, (u, v) => {
    const top = a.clone().lerp(b, 0.03 + u * 0.95), foot = a.clone().lerp(c, 0.02 + u * 0.98), p = top.lerp(foot, v);
    // Between yard (v = 0) and foot (v = 1). The belly is deepest in the middle.
    return p.addScaledVector(n, 1.25 * Math.sin(Math.PI * clamp(v * 0.92 + 0.04)) * Math.pow(u, 0.8) * (1 - 0.35 * u) + 0.03 * Math.sin(u * 40) * v).toArray() as V3;
  }, (u, v) => (Math.abs((u * 9) % 1) < 0.12 ? seam : patch > 0.6 && u > 0.42 && u < 0.55 && v > 0.3 && v < 0.6 ? seam : cloth));
}
function rigging(furled: boolean) {
  const k = new Kit(), rope = '#8f8367';
  k.bar(TACK, PEAK, 0.075, 0.035, '#8a6238', 8);
  k.bar([1.35, 5.1, 0], [-3.9, 0.85, 1.1], 0.012, 0.012, rope, 4); k.bar([1.35, 5.1, 0], [-3.9, 0.85, -1.1], 0.012, 0.012, rope, 4); k.bar([1.35, 5.15, 0], [4.55, 1.3, 0], 0.012, 0.012, rope, 4);
  if (!furled) k.bar(CLEW, [-3.9, 0.75, 0.5], 0.012, 0.012, rope, 4);
  else for (let i = 0; i < 15; i++) { const at = (t: number): V3 => [lerp(TACK[0], PEAK[0], t), lerp(TACK[1], PEAK[1], t) - 0.13, 0.12], t = 0.08 + i * 0.057; k.bar(at(t), at(t + 0.057), i % 2 ? 0.1 : 0.17 - i * 0.004, i % 2 ? 0.17 - i * 0.004 : 0.1, '#ddd5c4', 8); }
  return k.build();
}

function feluccas(ctx: BuildContext) {
  const r = rng(17), paint = surface(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 }), { key: 'felucca' });
  const cloth = surface(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }), { key: 'sail', shore: false, translucency: 0.9 });
  const boat = (stripe: string, trim: string, furled: boolean) => {
    const g = new THREE.Group(), body = new THREE.Mesh(mergeGeometries([hull(stripe, trim), rigging(furled)]), paint);
    g.add(body);
    if (!furled) g.add(new THREE.Mesh(sail(r), cloth));
    for (const m of g.children) { m.castShadow = m.receiveShadow = true; m.renderOrder = 2; m.layers.enable(LAYER_REFLECT); m.layers.enable(LAYER_REFRACT); }
    ctx.scene.add(g);
    return g;
  };
  // One is tied up at the island, close enough to look into.
  let best = { x: 0, z: 0, s: 1e9 };
  for (let x = -26; x < 6; x += 0.5) for (let z = -40; z < -14; z += 0.5) { const s = Math.abs(shore(x, z) - 3.4) + Math.abs(Math.hypot(x - SPAWN.x, z - SPAWN.z) - 25) * 0.5; if (s < best.s) best = { x, z, s }; }
  const moored = boat('#2f6f9e', '#a8432f', true), gx = shore(best.x + 1, best.z) - shore(best.x - 1, best.z), gz = shore(best.x, best.z + 1) - shore(best.x, best.z - 1), along = Math.atan2(-gx, -gz); // parallel to the shore
  moored.position.set(best.x, 0, best.z); moored.rotation.y = along + Math.PI;
  const more = [boat('#2d7a57', '#c08a2e', true), boat('#8f3a2c', '#2f6f9e', true)];
  [[52, -300, 0.4], [-2, -262, 1.2]].forEach(([x, z, a], i) => { let px = x; while (shore(px, z) > 4 && px > x - 160) px -= 1; while (shore(px, z) < 5 && px < x + 80) px += 1; more[i].position.set(px, 0, z); more[i].rotation.y = a; });
  // The others sail up and down the channel. Tracks keep to deep water.
  const tracks = [
    { path: [[-46, 26], [-52, -40], [-40, -108], [-8, -190], [42, -290], [96, -400], [120, -480], [70, -430], [10, -320], [-26, -200], [-62, -110], [-78, -40], [-88, 30], [-72, 60]], colors: ['#2f6f9e', '#c08a2e'], at: 0.13, speed: 1.5 },
    { path: [[90, -350], [150, -430], [230, -520], [270, -560], [220, -470], [150, -370], [110, -330]], colors: ['#35607d', '#9d3f2f'], at: 0.3, speed: 1.3 },
    { path: [[140, -520], [180, -580], [120, -570], [70, -500], [60, -420], [100, -440]], colors: ['#5a7d3c', '#2f6f9e'], at: 0.7, speed: 1.2 },
    { path: [[-100, 70], [-140, 120], [-200, 200], [-280, 320], [-290, 300], [-215, 180], [-150, 95], [-110, 55]], colors: ['#a8432f', '#d0a045'], at: 0.35, speed: 1.4 },
  ].map((t) => { const c = new THREE.CatmullRomCurve3(t.path.map(([x, z]) => new THREE.Vector3(x, 0, z)), true, 'centripetal'); return { ...t, curve: c, length: c.getLength(), boat: boat(t.colors[0], t.colors[1], false), side: 1 }; });
  const p = new THREE.Vector3(), d = new THREE.Vector3();
  const rock = (g: THREE.Object3D, time: number, k: number, heel: number) => { g.position.y = 0.02 * Math.sin(time * 1.1 + k) - 0.03; g.rotation.x = heel + 0.022 * Math.sin(time * 0.9 + k * 2); g.rotation.z = 0.012 * Math.sin(time * 1.25 + k * 3); };
  const all = [moored, ...more, ...tracks.map((t) => t.boat)];
  for (const g of all) g.rotation.order = 'YXZ';
  ctx.onUpdate((dt, time) => {
    [moored, ...more].forEach((g, i) => rock(g, time, i * 1.7, 0));
    for (const [i, t] of tracks.entries()) {
      t.at = (t.at + (dt * t.speed) / t.length) % 1;
      t.curve.getPointAt(t.at, p); t.curve.getTangentAt(t.at, d);
      t.boat.position.x = p.x; t.boat.position.z = p.z; t.boat.rotation.y = Math.atan2(-d.z, d.x);
      // The wind comes from the north-west, so the sail changes sides when the boat turns.
      const want = d.x * 0.8 - d.z * -0.6 > 0 ? 1 : -1; t.side += (want - t.side) * Math.min(1, dt * 0.7);
      t.boat.children[1].scale.z = Math.abs(t.side) < 0.08 ? 0.08 : t.side;
      rock(t.boat, time, i * 2.3 + 1, 0.075 * t.side);
    }
  });
}

// ---- Egrets ---------------------------------------------------------------------------------------------------------

function egret(flying: boolean) {
  const k = new Kit(), white = '#efeee8', neck = (pts: V3[], r0: number, r1: number) => { for (let i = 0; i + 1 < pts.length; i++) k.bar(pts[i], pts[i + 1], lerp(r0, r1, i / (pts.length - 1)), lerp(r0, r1, (i + 1) / (pts.length - 1)), white, 7); };
  k.add(new THREE.SphereGeometry(1, 14, 10).scale(0.21, 0.085, 0.08), white, new THREE.Matrix4().makeRotationZ(flying ? 0 : 0.42).setPosition(0, flying ? 0 : 0.42, 0));
  if (flying) {
    neck([[0.17, 0.01, 0], [0.24, 0.0, 0], [0.27, 0.05, 0]], 0.045, 0.028);
    k.add(new THREE.SphereGeometry(0.036, 10, 8), white, new THREE.Matrix4().setPosition(0.28, 0.06, 0)); k.bar([0.3, 0.06, 0], [0.4, 0.05, 0], 0.013, 0.003, '#d9a032', 6);
    k.bar([-0.17, 0, 0.02], [-0.42, -0.02, 0.02], 0.009, 0.007, '#2b2a26', 5); k.bar([-0.17, 0, -0.02], [-0.42, -0.02, -0.02], 0.009, 0.007, '#2b2a26', 5);
    const w = linear(white), parts = [k.build()];
    for (const s of [1, -1]) parts.push(sheet(8, 4, (u, v) => { const c = 0.2 * (1 - 0.5 * u ** 2.5); return [0.09 + 0.06 * Math.sin(u * 3) - c * v - 0.05 * u * u, 0.03 + 0.012 * Math.sin(v * 3.1), s * (0.04 + u * 0.46)]; }, () => w));
    return mergeGeometries(parts);
  }
  neck([[0.13, 0.5, 0], [0.19, 0.58, 0], [0.15, 0.66, 0], [0.13, 0.74, 0], [0.17, 0.8, 0]], 0.04, 0.022);
  k.add(new THREE.SphereGeometry(0.036, 10, 8).scale(1.25, 0.9, 0.85), white, new THREE.Matrix4().setPosition(0.19, 0.81, 0)); k.bar([0.21, 0.81, 0], [0.32, 0.785, 0], 0.012, 0.003, '#d9a032', 6);
  for (const s of [1, -1]) k.bar([-0.01, 0.38, s * 0.03], [0.01, -0.05, s * 0.035], 0.008, 0.007, '#2b2a26', 5);
  k.add(new THREE.ConeGeometry(0.05, 0.16, 7).scale(1, 1, 0.5), white, new THREE.Matrix4().makeRotationZ(1.95).setPosition(-0.22, 0.33, 0));
  return k.build();
}

function egrets(ctx: BuildContext) {
  const r = rng(8), feathers = (key: string, more = {}) => surface(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, side: THREE.DoubleSide }), { key, ...more });
  const spots: [number, number][] = [];
  for (let i = 0; i < 4000 && spots.length < 9; i++) {
    const x = -60 + r() * 130, z = -95 + r() * 150, d = shore(x, z), away = Math.hypot(x - SPAWN.x, z - SPAWN.z), h = ctx.ground(x, z);
    if (away > 13 && away < 85 && desert(x, z) < 0.5 && d > -3 && d < 1.5 && h > -0.2 && h < 0.9 && spots.every(([a, b]) => Math.hypot(a - x, b - z) > 2)) spots.push([x, z]);
  }
  const still = new THREE.InstancedMesh(egret(false), feathers('egret'), Math.max(spots.length, 1)), m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3();
  spots.forEach(([x, z], i) => still.setMatrixAt(i, m.compose(p.set(x, ctx.ground(x, z), z), q.setFromAxisAngle(up, r() * 6.28), one)));
  const N = 11, flock = new THREE.InstancedMesh(egret(true), feathers('egret-air', { shore: false, vertex: 'float wing = max(abs(position.z) - 0.04, 0.0); float beat = sin(uTime * 8.5 + float(gl_InstanceID) * 1.9) * 0.8 + 0.18; transformed.y += wing * beat - wing * wing * beat * 0.9; transformed.z *= 1.0 - 0.22 * abs(beat);' }), N);
  const off = Array.from({ length: N }, (_, i) => new THREE.Vector3(-Math.abs(i - 5) * 1.5 + r() - 0.5, (r() - 0.5) * 1.4, (i - 5) * 1.7 + r() - 0.5));
  // A long round over the river, low along the water and back over the palms.
  const curve = new THREE.CatmullRomCurve3([[-60, 9, 130], [-45, 6, 30], [-38, 5, -60], [-5, 7, -170], [60, 12, -330], [160, 22, -480], [250, 30, -430], [240, 28, -250], [190, 24, -60], [140, 24, 120], [40, 20, 210]].map(([x, y, z]) => new THREE.Vector3(x, y, z)), true, 'centripetal');
  const length = curve.getLength(), d = new THREE.Vector3(), side = new THREE.Vector3(), basis = new THREE.Matrix4(), e = new THREE.Vector3(), slow = { at: 0.09 };
  flock.frustumCulled = still.frustumCulled = false;
  for (const f of [still, flock]) { f.castShadow = true; f.layers.enable(LAYER_REFLECT); f.renderOrder = 2; ctx.scene.add(f); }
  ctx.onUpdate((dt, time) => {
    slow.at = (slow.at + (dt * 9.5) / length) % 1;
    for (let i = 0; i < N; i++) {
      const t = (slow.at + off[i].x / length + 1) % 1; curve.getPointAt(t, p); curve.getTangentAt(t, d);
      side.set(-d.z, 0, d.x).normalize(); e.crossVectors(side, d).normalize(); if (e.y < 0) e.negate();
      p.addScaledVector(side, off[i].z + 0.4 * Math.sin(time * 0.5 + i)); p.y += off[i].y + 0.25 * Math.sin(time * 0.8 + i * 2);
      flock.setMatrixAt(i, basis.makeBasis(d, e, side).setPosition(p));
    }
    flock.instanceMatrix.needsUpdate = true;
  });
}

/** Everything that people and birds bring to the place. */
export function build(ctx: BuildContext) {
  mausoleum(ctx, -145, -310);
  windDome(ctx);
  houses(ctx);
  feluccas(ctx);
  egrets(ctx);
}
