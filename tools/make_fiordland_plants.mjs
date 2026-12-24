#!/usr/bin/env node
/**
 * Build the plants of the Fiordland rainforest, which no free library has.
 *   NODE_USE_ENV_PROXY=1 node tools/make_fiordland_plants.mjs [name ...]
 *     -> public/assets/models/{tree-fern-a,tree-fern-b,silver-beech-a,silver-beech-b,silver-beech-canopy,silver-beech-young,southern-rata,rimu,harakeke,toetoe}.glb
 * Shapes and leaves are drawn here. The bark comes from Poly Haven (CC0).
 */
import { Mesh, add, bark, clamp, cross, cutout, lerp, mix3, norm, ramps, rgb, rng, smooth, write } from './plant_kit.mjs';

const only = process.argv.slice(2), want = (n) => !only.length || only.includes(n);

// ---- Tree ferns ------------------------------------------------------------------------------------------------------

/** Three columns: two half fronds, each with leaflets that are divided again, and a dead one. The last column is stalk. */
async function frond() {
  const S = 1024, W = 256, r = rng(3), g = [];
  const half = (x0, a, b, dead) => {
    const N = 34;
    for (let i = 0; i < N; i++) {
      const v = (i + 0.4 * r()) / N, len = W * 0.98 * smooth(-0.12, 0.2, v) * Math.pow(1 - v * 0.985, 0.62) * (0.9 + 0.1 * r()) * (dead ? 0.6 + 0.3 * r() : 1);
      const y0 = S * (1 - v) - 5, rise = len * lerp(0.12, 0.75, v), tone = 0.82 + 0.3 * r(), x1 = x0 + len, y1 = Math.max(y0 - rise, 2), L = Math.hypot(len, rise), ux = len / L, uy = -rise / L;
      g.push(`<path d="M${x0} ${y0}L${x1} ${y1}" stroke="${rgb(mix3(a, [150, 138, 84], dead ? 0.3 : 0.35))}" stroke-width="2.4"/>`);
      const n = Math.max(4, Math.round(L / 8.4)), wide = (S / N) * 0.74 * (dead ? 0.6 : 1);
      for (let k = 0; k < n; k++) for (const s of [1, -1]) {
        const t = (k + 0.5) / n, l = wide * Math.pow(1 - t, 0.55) * (0.88 + 0.24 * r()), px = x0 + ux * L * t, py = y0 + uy * L * t, c = mix3(a, b, clamp(t * 0.6 + 0.5 * r()));
        // Each small lobe leans towards the tip of its leaflet.
        const dx = ux * 0.42 - uy * s * 0.9, dy = uy * 0.42 + ux * s * 0.9, w = 4.1 * lerp(1, 0.6, t);
        g.push(`<path d="M${px - ux * w} ${py - uy * w}Q${px + dx * l * 0.6 - ux * w} ${py + dy * l * 0.6 - uy * w} ${px + dx * l} ${py + dy * l}Q${px + dx * l * 0.5 + ux * w} ${py + dy * l * 0.5 + uy * w} ${px + ux * w} ${py + uy * w}Z" fill="${rgb(c, tone * (s > 0 ? 0.88 : 1.06))}"/>`);
      }
    }
  };
  half(0, [58, 88, 32], [104, 138, 54], false); half(W, [66, 98, 34], [122, 152, 62], false); half(W * 2, [98, 68, 40], [142, 104, 64], true);
  g.push(`<defs><linearGradient id="s" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#33241a"/><stop offset=".3" stop-color="#5c4a28"/><stop offset="1" stop-color="#7d8f45"/></linearGradient></defs><rect x="${W * 3}" y="0" width="${W}" height="${S}" fill="url(#s)"/>`);
  return cutout(g.join(''), S, (x) => (x < 0.5 ? [86, 116, 46] : [118, 86, 52]));
}
function treeFern(seed, { height, fronds, length, dead, trunk }) {
  const r = rng(seed), stem = new Mesh(), leaf = new Mesh(), turn = r() * 6.283, lean = 0.1 * height, SEG = 9;
  const axis = (t) => [Math.cos(turn) * lean * t * t, t * height - 0.3 * (1 - t), Math.sin(turn) * lean * t * t];
  const n = Math.max(5, Math.round(height * 2.6)), rad = (t) => trunk * (1 + 0.75 * Math.exp(-t * height * 1.1) + 0.35 * smooth(0.75, 1, t));
  stem.tube(Array.from({ length: n + 1 }, (_, i) => axis(i / n)), Array.from({ length: n + 1 }, (_, i) => rad(i / n) * (0.94 + 0.12 * r())), 12, 1.1, 0.55);
  const top = axis(1);
  for (let i = 0; i < fronds + dead; i++) {
    const old = i >= fronds, q = old ? 1 : i / fronds, a = i * 2.39996 + r() * 0.35, len = length * (old ? 0.8 : lerp(0.55, 1, smooth(0, 0.25, q))) * (0.88 + 0.24 * r());
    let pitch = old ? -1.05 - 0.35 * r() : lerp(1.25, 0.16, Math.pow(q, 0.7)) + (r() - 0.5) * 0.18;
    const droop = old ? 0.35 : lerp(0.95, 1.2, q) * (0.85 + 0.3 * r()), o = [Math.cos(a), 0, Math.sin(a)], side = [-o[2], 0, o[0]], roll = (r() - 0.5) * 0.4, pts = [], ups = [];
    let c = [top[0] + o[0] * trunk, top[1] - 0.12 * q - (old ? 0.15 + 0.5 * r() : 0), top[2] + o[2] * trunk];
    for (let k = 0; k <= SEG; k++) {
      const f = [o[0] * Math.cos(pitch), Math.sin(pitch), o[2] * Math.cos(pitch)]; let u = cross(side, f); if (u[1] < 0) u = u.map((v) => -v);
      pts.push(c); ups.push(u); c = add(c, f, len / SEG); pitch -= (droop / SEG) * lerp(0.35, 1.7, k / SEG);
    }
    const col = old ? 2 : r() < 0.5 ? 0 : 1, half = length * 0.235 * (old ? 0.75 : 1);
    for (const s of [1, -1]) {
      const rows = pts.map((p, k) => [0, 0.5, 1].map((x) => add(add(p, side, s * half * x * Math.cos(roll)), ups[k], half * (0.1 * x - 0.3 * x * x + s * x * Math.sin(roll)))));
      leaf.grid(rows, pts.map((_, k) => [0, 0.5, 1].map((x) => [(col + 0.004 + x * 0.985) / 4, 1 - (k / SEG) * 0.995])), s > 0);
    }
    leaf.grid(pts.map((p, k) => { const w = lerp(0.022, 0.004, k / SEG); return [add(p, side, -w), add(p, ups[k], -w * 1.4), add(p, side, w)]; }), pts.map((_, k) => [0.8, 0.85, 0.9].map((x) => [x, old ? 0.95 : 1 - k / SEG])));
  }
  return { stem, leaf };
}

// ---- Broadleaf trees and rimu ----------------------------------------------------------------------------------------

/** Four pictures in one, each with its own tone, so that no two neighbours in a crown look the same. */
async function four(draw, behind) {
  const S = 1024, cells = [0, 1, 2, 3].map((k) => `<svg x="${(k & 1) * S / 2}" y="${(k >> 1) * S / 2}" width="${S / 2}" height="${S / 2}" viewBox="0 0 ${S} ${S}">${draw(k, [0.72, 1, 1.22, 0.88][k])}</svg>`);
  return cutout(cells.join(''), S, behind);
}
/** A flat spray of twigs with many small leaves, dark near the limb. `flower` adds the red brushes of the rata at the tips. */
const spray = ({ seed, leaf, long, tones, flower = 0, wood = [70, 56, 44] }) => four((cell, light) => {
  const S = 1024, r = rng(seed + cell * 7), g = [], tops = [];
  const twig = (x, y, a, len, depth) => {
    const bend = (r() - 0.5) * 0.6, x1 = x + Math.cos(a + bend) * len, y1 = y + Math.sin(a + bend) * len, mx = x + Math.cos(a) * len * 0.5, my = y + Math.sin(a) * len * 0.5, at = (t) => [lerp(lerp(x, mx, t), lerp(mx, x1, t), t), lerp(lerp(y, my, t), lerp(my, y1, t), t)];
    g.push(`<path d="M${x} ${y}Q${mx} ${my} ${x1} ${y1}" stroke="${rgb(wood)}" stroke-width="${[10, 6, 4][depth]}" fill="none"/>`);
    if (depth < 2) { const n = [7, 5][depth]; for (let i = 1; i <= n; i++) { const t = (i - 0.4 * r()) / n, p = at(t); twig(p[0], p[1], a + (i % 2 ? 1 : -1) * (1.02 - 0.4 * t) + (r() - 0.5) * 0.4, len * [0.6, 0.44][depth] * (1 - 0.5 * t) * (0.65 + 0.6 * r()), depth + 1); } }
    if (depth > 0) {
      const n = Math.ceil(len / (leaf * 1.05));
      for (let i = 0; i <= n; i++) { const p = at(i / n), s = i % 2 ? 1 : -1, b = a + s * (0.95 + 0.4 * (r() - 0.5)), l = leaf * (0.75 + 0.5 * r()), cx = p[0] + Math.cos(b) * l * 0.8, cy = p[1] + Math.sin(b) * l * 0.8, deep = light * lerp(0.5, 1.2, clamp(Math.hypot(cx - S / 2, cy - S) / (S * 0.85))); tops.push(`<ellipse cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" rx="${(l * long).toFixed(1)}" ry="${(l * 0.66).toFixed(1)}" transform="rotate(${((b * 180) / Math.PI).toFixed(0)} ${cx.toFixed(1)} ${cy.toFixed(1)})" fill="${rgb(mix3(tones[0], tones[1], r() ** 1.4), deep * (0.75 + 0.5 * r()))}"/>`); }
      if (r() < flower) for (let k = 0; k < 60; k++) { const b = r() * 6.283, l = 16 + 34 * r(); tops.push(`<path d="M${x1} ${y1}l${Math.cos(b) * l} ${Math.sin(b) * l}" stroke="${rgb(mix3([138, 4, 16], [214, 20, 30], r()), light)}" stroke-width="6"/>`); }
    }
  };
  twig(S / 2, S - 6, -1.5708, S * 0.7, 0);
  return g.join('') + tops.join('');
}, mix3(tones[0], tones[1], 0.3));
/** Cords of rimu leaves that hang like wet hair from the end of a twig. */
const weep = () => four((cell, light) => {
  const S = 1024, r = rng(17 + cell), g = [];
  for (let i = 0; i < 54; i++) {
    const e = (r() + r() - 1) * 1, x = S / 2 + e * 210, l = S * (0.96 - 0.45 * Math.abs(e)) * (0.4 + 0.6 * r()), out = e * 250 + (r() - 0.5) * 60, w = 15 + 12 * r(), c = mix3([50, 68, 30], [122, 130, 56], r() ** 1.3), k = light * lerp(0.6, 1.15, l / S), y = 8 + 90 * Math.abs(e);
    g.push(`<path d="M${x} ${y}q${out * 0.8} ${l * 0.35} ${out} ${l - y}" stroke="${rgb(c, 0.6 * k)}" stroke-width="${w}" fill="none" stroke-linecap="round"/><path d="M${x} ${y}q${out * 0.8} ${l * 0.35} ${out} ${l - y}" stroke="${rgb(c, 1.15 * k)}" stroke-width="${w * 0.8}" stroke-dasharray="7 8" fill="none"/>`);
  }
  return g.join('');
}, [84, 96, 42]);
/**
 * `tiers` flattens the crown into the layers of a beech, 0..1. `bare` is the share of the trunk without limbs, `reach` the
 * length of the longest limb and `shape` how the limbs shorten with height.
 */
function tree(seed, o) {
  const r = rng(seed), wood = new Mesh(), green = new Mesh(), bloom = new Mesh(), H = o.height, turn = r() * 6.283;
  const sway = 0.035 * H, axis = (t) => [Math.cos(turn) * o.lean * H * t * t + sway * Math.sin(t * 6 + seed) * t, H * t - 0.4 * (1 - t), Math.sin(turn) * o.lean * H * t * t + sway * Math.cos(t * 5.2 + seed) * t];
  const girth = (t) => o.trunk * (Math.pow(1 - t, 0.8) * 0.92 + 0.08) * (1 + 0.9 * Math.exp(-t * H * 1.1)), N = 11;
  wood.tube(Array.from({ length: N + 1 }, (_, i) => axis(i / N)), Array.from({ length: N + 1 }, (_, i) => girth(i / N)), 11, 1.9, 1);
  const card = (c, d, size) => {
    const cell = Math.floor(r() * 4), at = (x, y) => [((cell & 1) + 0.01 + 0.98 * x) / 2, ((cell >> 1) + 0.01 + 0.98 * y) / 2];
    // The rata flowers in patches, where the crown meets the light.
    const leaf = o.bloom && Math.sin(c[0] * 1.3 + seed) + Math.sin(c[2] * 1.5) + Math.sin(c[1] * 1.1) + 1.6 * r() > lerp(2.1, -0.2, clamp(c[1] / H * 0.6 + Math.hypot(c[0], c[2]) / o.reach * 0.6)) ? bloom : green;
    // Sprays lie nearly flat and overlap like roof tiles. Rimu cords hang.
    let s = norm(cross(d, [0, 1, 0])), u = norm(cross(s, d)); if (u[1] < 0) u = u.map((v) => -v);
    const roll = (r() - 0.5) * (o.hang ? 3 : lerp(2.6, 2.1, o.tiers)), w = size * 0.5; s = norm(add(s.map((v) => v * Math.cos(roll)), u, Math.sin(roll))); const n = norm(cross(s, d));
    if (o.hang) { const top = c; leaf.grid([0, 0.5, 1].map((t) => [-1, 0, 1].map((k) => add(add(top, s, k * w * (1 - 0.15 * t)), [d[0] * 0.24, -1, d[2] * 0.24], size * 1.25 * t))), [0, 0.5, 1].map((t) => [0, 0.5, 1].map((x) => at(x, t)))); return; }
    const sag = n[1] > 0 ? -1 : 1;
    leaf.grid([0, 0.5, 1].map((t) => [-1, 0, 1].map((k) => add(add(add(c, d, size * (t - 0.08)), s, k * w), n, sag * (Math.abs(k) * 0.09 + t * t * 0.16) * size))), [0, 0.5, 1].map((t) => [0, 0.5, 1].map((x) => at(x, 1 - t))));
  };
  for (let i = 0; i < o.limbs; i++) {
    const f = (i + 0.5) / o.limbs, t = lerp(o.bare, 0.985, Math.pow(f, 0.9)), a = i * 2.39996 + r() * 0.5, len = o.reach * o.shape(f) * lerp(0.5, 1.28, r()), from = axis(t);
    let d = norm([Math.cos(a), (lerp(0.32, 1.1, f * f) * lerp(1.3, 0.75, o.tiers) + (o.hang ? 0 : 0.5 * r())), Math.sin(a)]), c = from; const SEG = 5, pts = [c], R = girth(t) * 0.42;
    for (let k = 1; k <= SEG; k++) { c = add(c, d, len / SEG); pts.push(c); d = norm(add(d, [(r() - 0.5) * 0.45, (o.hang ? -0.2 : -0.12) * lerp(0.4, 1, o.tiers) + (r() - 0.5) * 0.12, (r() - 0.5) * 0.45])); }
    wood.tube(pts, pts.map((_, k) => Math.max(R * (1 - 0.82 * (k / SEG)), 0.012)), 5, 1.3, 0.8);
    const subs = Math.max(3, Math.round(len * o.dense));
    for (let k = 0; k < subs; k++) {
      const u = lerp(0.26, 1, (k + r() * 0.6) / subs), j = Math.min(SEG - 1, Math.floor(u * SEG)), p = pts[j].map((v, q) => lerp(v, pts[j + 1][q], u * SEG - j)), along = norm(add(pts[j + 1], pts[j], -1)), s = k % 2 ? 1 : -1, side = norm(cross(along, [0, 1, 0]));
      const out = norm(add(add(along, side, s * lerp(1.3, 0.3, u)), [0, (r() - 0.3) * lerp(1.1, 0.6, o.tiers), 0])), l = lerp(0.5, 0.24, u) * len * (0.6 + 0.5 * r()), end = add(p, out, l);
      wood.tube([p, end], [Math.max(R * 0.3 * (1 - u * 0.5), 0.012), 0.008], 3, 1.3, 0.8);
      const m = Math.max(3, Math.round(l / (o.card * 0.27)));
      for (let e = 0; e < m; e++) { const v = (e + 0.5 + 0.4 * r()) / m, b = norm(add(add(out, cross(out, [0, 1, 0]), (e % 2 ? 1 : -1) * (1 - v) * 1.1), [0, (r() - 0.4) * lerp(1.2, 0.55, o.tiers), 0])); card(add(p, out, l * v * 0.9), b, o.card * (0.75 + 0.45 * r())); }
    }
    card(pts[SEG - 1], d, o.card * 1.1);
  }
  card(axis(0.97), [0.15, 1, 0.1], o.card);
  return { wood, green, bloom };
}

// ---- Bushes ----------------------------------------------------------------------------------------------------------

/** Harakeke: fans of stiff sword leaves, and tall dark stalks with rows of pods. */
function flax(seed) {
  const r = rng(seed), m = new Mesh();
  for (let f = 0; f < 13; f++) {
    const a = r() * 6.283, d = Math.sqrt(r()) * 0.42, c = [Math.cos(a) * d, -0.06, Math.sin(a) * d], plane = r() * 6.283, px = Math.cos(plane), pz = Math.sin(plane), out = [Math.cos(a) * d * 0.75, 0, Math.sin(a) * d * 0.75];
    for (let k = 0; k < 9; k++) { const u = (k / 8) * 2 - 1, L = (1.95 - 0.55 * u * u) * (0.8 + 0.4 * r()); m.blade(r, add(c, [px * u * 0.05, 0, pz * u * 0.05]), [px * u * 0.62 + out[0], 1, pz * u * 0.62 + out[2]], L, 0.04, 0.35 + 0.95 * Math.abs(u) * r() + (r() < 0.25 ? 0.9 : 0), r() < 0.12 ? 1 : r() < 0.3 ? 3 : 0, 5, 6, 0.55); }
  }
  for (let i = 0; i < 4; i++) {
    const a = r() * 6.283, H = 2.5 + 0.9 * r(), b = [Math.cos(a) * 0.2, 0, Math.sin(a) * 0.2], n = norm([Math.cos(a) * 0.14, 1, Math.sin(a) * 0.14]);
    m.grid([0, 0.5, 1].map((t) => [0, 1, 2, 3].map((k) => add(add(b, n, H * t), [Math.cos(k * 2.0944) * lerp(0.016, 0.006, t), 0, Math.sin(k * 2.0944) * lerp(0.016, 0.006, t)]))), [0, 0.5, 1].map(() => [0, 1, 2, 3].map((k) => [(2.2 + k * 0.2) / 5, 0.6])));
    for (let k = 0; k < 9; k++) { const e = k * 2.6, p = add(b, n, H * (0.6 + 0.045 * k)), dir = [Math.cos(e), 0.75, Math.sin(e)]; m.blade(r, p, dir, 0.17, 0.004, 0, 2, 5, 1); for (let j = 0; j < 4; j++) m.blade(r, add(p, norm(dir), 0.09 + j * 0.027), [Math.cos(e + j) * 0.5, 1, Math.sin(e + j) * 0.5], 0.075, 0.011, 0, r() < 0.5 ? 4 : 2, 5, 2); }
  }
  return m;
}
/** Toetoe: a fountain of thin leaves under creamy plumes that all hang to one side. */
function toetoe(seed) {
  const r = rng(seed), m = new Mesh();
  for (let i = 0; i < 130; i++) { const a = r() * 6.283, d = Math.sqrt(r()) * 0.24, o = 0.25 + 0.75 * r(); m.blade(r, [Math.cos(a) * d, -0.05, Math.sin(a) * d], [Math.cos(a) * o, 1, Math.sin(a) * o], 1.1 + 0.8 * r(), 0.0075, 1.1 + 1.3 * r(), r() < 0.25 ? 1 : 0, 3, 5); }
  for (let i = 0; i < 9; i++) {
    const a = r() * 6.283, H = 2 + 0.8 * r(), b = [Math.cos(a) * 0.14, 0, Math.sin(a) * 0.14], n = norm([Math.cos(a) * 0.2 + 0.12, 1, Math.sin(a) * 0.2]); m.blade(r, b, n, H, 0.007, 0.1, 1, 3, 3);
    for (let k = 0; k < 70; k++) { const t = k / 70, p = add(b, n, H * (0.74 + 0.25 * t)), e = r() * 6.283, l = 0.3 * Math.sin(Math.PI * (0.12 + 0.8 * t)) + 0.08; m.blade(r, p, [Math.cos(e) * 0.45 + 0.4, 0.85, Math.sin(e) * 0.45], l * 1.15, 0.014, 1.9, 2, 3, 2); }
  }
  return m;
}

const [mossy, mossyN] = await bark('moss_wood', 512, [0.62, 0.5, 0.5], [14, 14, 12]), [fibre, fibreN] = await bark('palm_tree_bark', 512, [0.42, 0.34, 0.28]), [dark, darkN] = await bark('bark_brown_02', 512, [0.62, 0.6, 0.56]);
if (want('tree-fern-a') || want('tree-fern-b')) {
  const f = await frond();
  for (const [name, seed, o] of [['tree-fern-a', 4, { height: 4.7, fronds: 32, length: 3, dead: 7, trunk: 0.105 }], ['tree-fern-b', 9, { height: 1.9, fronds: 26, length: 2.5, dead: 9, trunk: 0.12 }]]) { const { stem, leaf } = treeFern(seed, o); await write(name, [{ mesh: stem, material: 'trunk', color: fibre, normal: fibreN, rough: 0.95 }, { mesh: leaf, material: 'fronds', color: f, cut: true, rough: 0.5 }]); }
}
const beechLeaf = () => spray({ seed: 5, leaf: 21, long: 0.8, tones: [[38, 50, 27], [92, 108, 58]] }), rataLeaf = (flower = 0) => spray({ seed: 8, leaf: 23, long: 1.05, tones: [[42, 62, 32], [96, 118, 62]], flower }), dome = (f) => Math.pow(Math.sin(Math.PI * (0.22 + 0.63 * f)), 0.8);
const TREES = {
  'silver-beech-a': [12, { height: 17, lean: 0.05, trunk: 0.42, bare: 0.24, limbs: 50, reach: 5.2, shape: dome, tiers: 0.6, dense: 2.4, card: 1.1 }, beechLeaf, mossy, mossyN],
  'silver-beech-b': [31, { height: 12.5, lean: 0.12, trunk: 0.34, bare: 0.18, limbs: 44, reach: 5, shape: dome, tiers: 0.5, dense: 2.4, card: 1.08 }, beechLeaf, mossy, mossyN],
  // Seen only from afar, where the crowns close up into one lumpy roof.
  'silver-beech-canopy': [19, { height: 13, lean: 0.04, trunk: 0.4, bare: 0.3, limbs: 74, reach: 6.6, shape: (f) => Math.pow(Math.sin(Math.PI * (0.3 + 0.62 * f)), 0.6), tiers: 0.1, dense: 1.9, card: 1.5 }, beechLeaf, mossy, mossyN],
  'silver-beech-young': [7, { height: 5.2, lean: 0.06, trunk: 0.09, bare: 0.08, limbs: 26, reach: 1.7, shape: (f) => 1.05 - 0.8 * f, tiers: 0.6, dense: 2.4, card: 0.74 }, beechLeaf, mossy, mossyN],
  'southern-rata': [44, { height: 11.5, lean: 0.1, trunk: 0.46, bare: 0.2, limbs: 34, reach: 4.6, shape: dome, tiers: 0.35, dense: 2, card: 1, bloom: true }, rataLeaf, mossy, mossyN],
  rimu: [23, { height: 24, lean: 0.03, trunk: 0.5, bare: 0.38, limbs: 34, reach: 4.4, shape: (f) => 0.75 + 0.35 * Math.sin(Math.PI * f) - 0.45 * f * f, tiers: 0.4, dense: 1.7, card: 1.3, hang: true }, weep, dark, darkN],
};
for (const [name, [seed, o, leaves, color, normal]] of Object.entries(TREES)) if (want(name)) { const { wood, green, bloom } = tree(seed, o); await write(name, [{ mesh: wood, material: 'bark', color, normal, rough: 0.95 }, { mesh: green, material: 'leaves', color: await leaves(), cut: true, rough: 0.92 }, ...(o.bloom ? [{ mesh: bloom, material: 'flowers', color: await leaves(0.95), cut: true, rough: 0.92 }] : [])]); }
if (want('harakeke')) await write('harakeke', [{ mesh: flax(6), material: 'harakeke', color: await ramps([[[96, 104, 58], [78, 98, 48], [102, 122, 62]], [[132, 104, 62], [158, 130, 84], [140, 104, 66]], [[58, 34, 28], [74, 40, 32]], [[92, 100, 56], [104, 120, 60], [142, 146, 82]], [[120, 40, 26], [150, 58, 30]]]), cut: true, rough: 0.42 }]);
if (want('toetoe')) await write('toetoe', [{ mesh: toetoe(3), material: 'toetoe', color: await ramps([[[84, 92, 46], [112, 124, 62], [150, 150, 88]], [[150, 128, 82], [178, 156, 106]], [[176, 158, 118], [214, 200, 164], [226, 216, 186]]]), cut: true, rough: 0.6 }]);
