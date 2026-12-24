#!/usr/bin/env node
/**
 * Grow the trees of the flooded forest. Trunk, branches and lianas are built here. Bark and leaves are photographs from
 * Poly Haven (CC0), and the leaves are first arranged into sprays, so that few triangles carry many leaves.
 *
 *   NODE_USE_ENV_PROXY=1 node tools/build_rainforest.mjs [name ...]
 *     -> public/assets/models/<name>.glb, root at y = 0, one metre per unit
 */
import { access, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { meshopt, weld } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';

const root = path.resolve(import.meta.dirname, '..'), cache = path.join(root, '.cache/polyhaven'), out = path.join(root, 'public/assets/models');
const rng = (a) => () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const lerp = (a, b, t) => a + (b - a) * t, clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const V = { add: (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s], sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], len: (a) => Math.hypot(...a), unit: (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, mix: (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)] };

// ---- Photographs ---------------------------------------------------------------------------------------------------
async function get(url, file) {
  file = path.join(cache, file);
  try { await access(file); } catch {
    const r = await fetch(url, { headers: { 'User-Agent': 'fishing-game-asset-tool' } });
    if (!r.ok) throw new Error(`${r.status} ${url}`);
    await mkdir(path.dirname(file), { recursive: true }); await writeFile(file, Buffer.from(await r.arrayBuffer()));
  }
  return file;
}
const info = async (id) => JSON.parse(await readFile(await get(`https://api.polyhaven.com/files/${id}`, `${id}.json`), 'utf8'));
const photo = async (id, map, ext = 'jpg', res = '1k') => { const f = await info(id); return get(f[map][res][ext].url, `${id}_${map}_${res}.${ext}`); };

/** Cut every loose leaf out of a scanned sheet. Returns pictures with transparent surroundings, the largest first. */
async function cutouts(id, map, alpha, turn = () => 0) {
  const S = 1024, rgb = await sharp(await photo(id, map)).resize(S, S).removeAlpha().raw().toBuffer(), a = await sharp(await photo(id, alpha, 'png')).resize(S, S).extractChannel(0).toColourspace('b-w').raw().toBuffer();
  const seen = new Uint8Array(S * S), found = [];
  for (let s = 0; s < S * S; s++) {
    if (seen[s] || a[s] < 128) continue;
    const stack = [s], own = []; seen[s] = 1;
    let x0 = S, x1 = 0, y0 = S, y1 = 0;
    while (stack.length) {
      const p = stack.pop(), x = p % S, y = (p / S) | 0; own.push(p);
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [2, 0], [0, 2], [-2, 0], [0, -2]]) { const u = x + dx, v = y + dy, q = v * S + u; if (u >= 0 && v >= 0 && u < S && v < S && !seen[q] && a[q] >= 128) { seen[q] = 1; stack.push(q); } }
    }
    if (own.length < 2500) continue;
    const w = x1 - x0 + 1, h = y1 - y0 + 1, px = Buffer.alloc(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const p = (y + y0) * S + x + x0, k = (y * w + x) * 4; px[k] = rgb[p * 3]; px[k + 1] = rgb[p * 3 + 1]; px[k + 2] = rgb[p * 3 + 2]; px[k + 3] = a[p]; }
    found.push({ size: own.length, x: x0, y: y0, w, h, px });
  }
  found.sort((p, q) => q.size - p.size);
  return Promise.all(found.map(async (f, i) => ({ ...f, png: await sharp(f.px, { raw: { width: f.w, height: f.h, channels: 4 } }).rotate(turn(f, i), { background: '#0000' }).png().toBuffer() })));
}

/** Place one picture: `at` is where its stem goes (bottom centre of the picture), `angle` in degrees from upright. */
async function place(png, at, angle, height, tone, flip) {
  const m = await sharp(png).metadata(), h = Math.max(8, Math.round(height)), w = Math.max(6, Math.round((m.width / m.height) * h));
  let s = sharp(png).resize(w, h, { fit: 'fill' });
  if (flip) s = s.flop();
  const b = await s.modulate({ brightness: tone[0], saturation: tone[1], hue: Math.round(tone[2] ?? 0) }).png().toBuffer();
  const { data, info: r } = await sharp(b).rotate(angle, { background: '#0000' }).png().toBuffer({ resolveWithObject: true });
  const a = (angle * Math.PI) / 180, cx = at[0] + Math.sin(a) * h * 0.5, cy = at[1] - Math.cos(a) * h * 0.5;
  return { input: data, left: Math.round(cx - r.width / 2), top: Math.round(cy - r.height / 2), w: r.width, h: r.height };
}
const CELL = 512;
async function sheet(list, twigs = '', size = [CELL, CELL]) {
  // sharp refuses pictures that hang over the edge, so draw on a larger sheet and cut it.
  const P = 300, W = size[0] + 2 * P, H = size[1] + 2 * P;
  const parts = list.filter((l) => l.left > -P && l.top > -P && l.left + l.w < size[0] + P && l.top + l.h < size[1] + P).map((l) => ({ input: l.input, left: l.left + P, top: l.top + P }));
  const base = sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><g transform="translate(${P} ${P})">${twigs}</g></svg>`)).png();
  const full = await sharp(await base.toBuffer()).composite(parts).png().toBuffer();
  return sharp(full).extract({ left: P, top: P, width: size[0], height: size[1] }).png().toBuffer();
}
/** A spray: several twigs that fan out from the bottom of the picture, with leaves on both sides. */
async function spray(leaves, r, o) {
  const items = [], lines = [];
  for (let t = 0; t < o.twigs; t++) {
    const f = o.twigs > 1 ? t / (o.twigs - 1) - 0.5 : 0, order = o.twigs - t, a0 = f * o.fan * (r() * 0.3 + 0.85), len = CELL * lerp(0.95, 0.68, Math.abs(f) * 2) * (0.88 + 0.12 * r()), bend = (r() - 0.5) * 30 + f * 34;
    let p = [CELL / 2 + f * 20, CELL - 4]; const pts = [p], n = o.along;
    const depth = (order * 7) % o.twigs / o.twigs;
    for (let i = 1; i <= n; i++) {
      const k = i / n, a = ((a0 + bend * k) * Math.PI) / 180; p = [p[0] + (Math.sin(a) * len) / n, p[1] - (Math.cos(a) * len) / n]; pts.push(p);
      if (k < 0.16) continue;
      for (const side of i === n ? [0] : o.pair ? [-1, 1] : [i % 2 ? 1 : -1]) {
        const tone = [lerp(0.62, 1.12, depth) * lerp(0.85, 1.12, r()) * o.light, o.sat * lerp(0.85, 1.1, r()), (r() - 0.5) * 14 + (o.hue ?? 0)];
        items.push({ z: depth + r() * 0.35, make: () => place(leaves[Math.floor(r() * leaves.length)].png, p2, ang, h, tone, r() < 0.5) });
        const p2 = p, ang = a0 + bend * k + side * lerp(68, 34, k) + (r() - 0.5) * 26, h = o.leaf * lerp(1.05, 0.72, k) * lerp(0.82, 1.15, r());
      }
    }
    lines.push(`<polyline points="${pts.map((q) => q.map((v) => v.toFixed(1)).join(',')).join(' ')}" fill="none" stroke="#4a3f2a" stroke-width="${o.stem ?? 4}" stroke-linecap="round"/>`);
  }
  items.sort((a, b) => a.z - b.z);
  const placed = []; for (const i of items) placed.push(await i.make());
  return sheet(placed, lines.join(''));
}

// ---- Leaves that no scan offers, drawn ------------------------------------------------------------------------------
/** Half a palm frond seen flat: the rib runs along the bottom edge, leaflets hang off it. Repeats from side to side. */
const palmStrip = (r, w = 1024, h = 512) => {
  let s = '<defs>', g = '';
  for (let i = -1; i < 25; i++) {
    const x = (i / 24) * w, l = h * (0.86 + 0.12 * ((i + 24) % 24 % 2)), lean = w * 0.1, wd = 15 + 3 * ((i + 24) % 3), k = 0.8 + 0.4 * (((i + 24) % 24 * 0.618) % 1), c = (a) => `rgb(${a.map((v) => Math.round(v * k)).join()})`;
    s += `<linearGradient id="p${i + 1}" x1="0" y1="1" x2="0.25" y2="0"><stop offset="0" stop-color="${c([44, 66, 20])}"/><stop offset=".7" stop-color="${c([66, 92, 30])}"/><stop offset="1" stop-color="${c([112, 108, 44])}"/></linearGradient>`;
    g += `<path d="M${x - wd * 0.3} ${h} C${x + lean * 0.2 - wd} ${h * 0.66} ${x + lean * 0.6 - wd * 0.8} ${h * 0.3} ${x + lean} ${h - l} C${x + lean * 0.7 + wd * 0.9} ${h * 0.36} ${x + lean * 0.3 + wd} ${h * 0.7} ${x + wd * 0.4} ${h} Z" fill="url(#p${i + 1})"/><path d="M${x} ${h} Q${x + lean * 0.42} ${h * 0.55} ${x + lean * 0.98} ${h - l + 6}" stroke="${c([112, 126, 58])}" stroke-width="2" fill="none" opacity=".7"/>`;
  }
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${s}</defs>${g}<rect x="0" y="${h - 9}" width="${w}" height="9" fill="#5d6a34"/></svg>`);
};
/** An air plant from the side: a fountain of stiff, arching straps. */
const bromeliad = (r, w = 512, h = 256) => {
  let g = '';
  for (let i = 0; i < 34; i++) {
    const f = ((i * 0.618) % 1) * 2 - 1, back = i < 17, l = (0.72 + 0.26 * r()) * (back ? 1 : 0.8), tx = w / 2 + f * w * 0.47 * l, ty = h - h * 0.95 * l * (1 - 0.62 * f * f), cx = w / 2 + f * w * 0.18, cy = ty - h * 0.18 * Math.abs(f) - 6, d = 7 + 4 * r(), k = back ? 0.62 : 0.8 + 0.4 * r(), red = r() < 0.25;
    const c = red ? [128, 66, 44] : [82, 110, 52];
    g += `<path d="M${w / 2 - d} ${h} Q${cx - d} ${cy + 10} ${tx} ${ty} Q${cx + d} ${cy + 22} ${w / 2 + d} ${h} Z" fill="rgb(${c.map((v) => Math.round(v * k)).join()})"/><path d="M${w / 2} ${h} Q${cx} ${cy + 15} ${tx} ${ty}" stroke="rgb(${c.map((v) => Math.min(255, Math.round(v * k * 1.45))).join()})" stroke-width="1.6" fill="none" opacity=".6"/>`;
  }
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${g}</svg>`);
};

/** Colour bleeds outwards into the empty part, so that the smaller copies of the picture get no dark rim. */
async function bleed(png) {
  const { data, info: m } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let sum = [0, 0, 0, 0]; for (let i = 0; i < data.length; i += 4) if (data[i + 3] > 200) { for (let c = 0; c < 3; c++) sum[c] += data[i + c]; sum[3]++; }
  const mean = sum.slice(0, 3).map((v) => (v / sum[3]) * 0.8);
  const soft = await sharp(png).blur(6).raw().toBuffer();
  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3]; if (a > 250) continue;
    const s = soft[i + 3] / 255, k = a / 255;
    for (let c = 0; c < 3; c++) { const near = s > 0.02 ? soft[i + c] : mean[c]; data[i + c] = Math.round(lerp(lerp(mean[c], near, Math.min(1, s * 4)), data[i + c], k)); }
  }
  return sharp(data, { raw: { width: m.width, height: m.height, channels: 4 } }).webp({ quality: 84, alphaQuality: 90, exact: true, effort: 5 }).toBuffer();
}
/** 1024 x 1280: two sprays in full light, the same two in shade, and an air plant below. */
async function atlas(sprays, r) {
  const shade = (p) => sharp(p).modulate({ brightness: 0.5, saturation: 0.9 }).png().toBuffer();
  const parts = [[sprays[0], 0, 0], [sprays[1], 512, 0], [await shade(sprays[0]), 0, 512], [await shade(sprays[1]), 512, 512], [await sharp(bromeliad(r)).png().toBuffer(), 0, 1024], [await sharp(palmStrip(r)).resize(512, 256).png().toBuffer(), 512, 1024]];
  return bleed(await sharp({ create: { width: 1024, height: 1280, channels: 4, background: '#0000' } }).composite(parts.map(([input, left, top]) => ({ input, left, top }))).png().toBuffer());
}
const cellUv = (i, shade) => [(i % 2) * 0.5 + 0.004, (shade ? 0.4 : 0) + 0.004, 0.492, 0.392]; // u0, v0 (top), width, height

// ---- Shape --------------------------------------------------------------------------------------------------------------
class Mesh {
  pos = []; nor = []; uv = []; idx = [];
  get n() { return this.pos.length / 3; }
  vert(p, n, u, v) { this.pos.push(...p); this.nor.push(...n); this.uv.push(u, v); return this.n - 1; }
  tri(a, b, c) { this.idx.push(a, b, c); }
  get tris() { return this.idx.length / 3; }
}
/** A tube along points. `radius(k, angle, y)` may change with the angle, which makes buttresses. */
function tube(m, pts, radius, sides, scale, start = 0) {
  let side = Math.abs(V.unit(V.sub(pts[1], pts[0]))[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], along = start; const rows = [];
  for (let i = 0; i < pts.length; i++) {
    const d = V.unit(V.sub(pts[Math.min(i + 1, pts.length - 1)], pts[Math.max(i - 1, 0)]));
    side = V.unit(V.add(side, d, -V.dot(side, d))); const up = V.cross(d, side), k = i / (pts.length - 1), row = [];
    if (i) along += V.len(V.sub(pts[i], pts[i - 1]));
    const girth = Math.max(1, Math.round((6.283 * radius(k, 1.1, pts[i][1])) / scale)); // whole repeats, so that there is no seam
    for (let j = 0; j <= sides; j++) {
      const a = ((j % sides) / sides) * 6.28318, R = radius(k, a, pts[i][1]), e = 0.12, dr = (radius(k, a + e, pts[i][1]) - radius(k, a - e, pts[i][1])) / (2 * e);
      const o = V.add([side[0] * Math.cos(a), side[1] * Math.cos(a), side[2] * Math.cos(a)], up, Math.sin(a)), t = V.add([-side[0] * Math.sin(a), -side[1] * Math.sin(a), -side[2] * Math.sin(a)], up, Math.cos(a));
      row.push(m.vert(V.add(pts[i], o, R), V.unit(V.add([o[0] * R, o[1] * R, o[2] * R], t, -dr)), (j / sides) * (rows.length ? rows.girth : (rows.girth = girth)), along / scale));
    }
    rows.push(row);
  }
  for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < sides; j++) { const [a, b, c, d] = [rows[i][j], rows[i][j + 1], rows[i + 1][j], rows[i + 1][j + 1]]; m.tri(a, b, c); m.tri(b, d, c); }
}
/** A leaf spray: a card that starts at `p`, runs along `dir` and droops. */
function card(m, p, dir, up, w, l, cell, droop, flip) {
  const d = V.unit(dir), s = V.unit(V.cross(d, up)), n = V.unit(V.cross(s, d)), [u0, v0, du, dv] = cell, rows = [];
  for (let i = 0; i <= 2; i++) {
    const k = i / 2, q = V.add(V.add(p, d, l * k), [0, -1, 0], droop * l * k * k), nn = V.unit(V.add(n, d, droop * k)), row = [];
    for (const x of [0, 1]) row.push(m.vert(V.add(q, s, (x - 0.5) * w), nn, u0 + du * (flip ? 1 - x : x), v0 + dv * (1 - k)));
    rows.push(row);
  }
  for (let i = 0; i < 2; i++) { m.tri(rows[i][0], rows[i][1], rows[i + 1][0]); m.tri(rows[i][1], rows[i + 1][1], rows[i + 1][0]); }
}

function grow(o) {
  const r = rng(o.seed), wood = new Mesh(), leaf = new Mesh(), ends = [], H = o.height;
  const wander = (p, dir, len, n, bendy, pull) => { const pts = [p]; let d = V.unit(dir); for (let i = 0; i < n; i++) { d = V.unit([d[0] + (r() - 0.5) * bendy, d[1] + (r() - 0.5) * bendy * 0.7 + pull, d[2] + (r() - 0.5) * bendy]); p = V.add(p, d, len / n); pts.push(p); } return pts; };
  // Trunk. Rings are close together at the foot, where the roots flare.
  const lean = [(r() - 0.5) * o.lean, 1, (r() - 0.5) * o.lean], axis = wander([0, 0, 0], lean, H, 14, o.crook ?? 0.1, 0.03), at = (y) => { const u = clamp(y / axis.at(-1)[1]) * (axis.length - 1), i = Math.min(axis.length - 2, Math.floor(u)); return V.mix(axis[i], axis[i + 1], u - i); };
  const B = o.buttress, ribs = Array.from({ length: B.n }, (_, i) => ({ a: ((i + (r() - 0.5) * 0.5) / B.n) * 6.283, out: B.out * (0.65 + 0.6 * r()), high: B.high * (0.6 + 0.7 * r()) }));
  const foot = (a, y) => { let e = 0; for (const b of ribs) { const c = Math.max(0, Math.cos(a - b.a)), k = clamp(1 - y / b.high); e += b.out * k ** B.curve * c ** B.sharp; } return e; };
  const thick = (y) => o.radius * lerp(1, 0.42, clamp(y / H) ** 0.9) * (1 + 0.25 * Math.exp(-y / 0.8));
  const ys = [-0.6, 0]; for (let y = 0; y < B.high * 1.3; ) ys.push((y += B.high * 1.3 / (B.rings ?? 5))); for (let y = ys.at(-1), n = o.rings ?? 9, i = 1; i <= n; i++) ys.push(lerp(y, H * 0.97, i / n));
  tube(wood, ys.map((y) => (y < 0 ? [0, y, 0] : at(y))), (_k, a, y) => thick(Math.max(y, 0)) * (1 + 0.05 * Math.sin(a * 3 + y)) + foot(a, Math.max(y, 0)), o.sides, o.bark.scale);
  if (o.stilts) for (let i = 0; i < o.stilts; i++) { const a = (i / o.stilts) * 6.283 + r() * 0.6, y = 0.9 + r() * 2.2, d = 0.9 + r() * 1.3, p = at(y), q = [Math.cos(a) * d, -0.5, Math.sin(a) * d], mid = V.add(V.mix(p, q, 0.55), [Math.cos(a) * 0.35, 0.35, Math.sin(a) * 0.35]); tube(wood, [p, V.mix(p, mid, 0.55), mid, V.mix(mid, q, 0.5), q], (k) => o.radius * lerp(0.3, 0.2, k), 6, o.bark.scale); }

  // Boughs, then twigs. The crown is an umbrella: low boughs reach out, high ones reach up.
  const C = o.crown, crownMid = at(lerp(C.from, 1, 0.45) * H);
  for (let i = 0; i < C.boughs; i++) {
    const k = i / Math.max(1, C.boughs - 1), y = H * lerp(C.from, 0.97, k ** 0.85), a = i * 2.39996 + r() * 0.7, rise = lerp(C.rise[0], C.rise[1], k) + (r() - 0.5) * 0.25, L = C.reach * lerp(1, C.top ?? 0.55, k) * (0.75 + 0.45 * r());
    const pts = wander(at(y), [Math.cos(a), rise, Math.sin(a)], L, 6, 0.34, C.pull ?? 0.03), R = thick(y) * lerp(0.5, 0.75, k);
    tube(wood, pts, (t) => R * lerp(1, 0.28, t) + 0.008, o.boughSides ?? 6, o.bark.scale);
    for (let j = 0; j < C.twigs; j++) {
      const t = lerp(0.32, 1, (j + r() * 0.6) / C.twigs), u = Math.min(5, Math.floor(t * 6)), p = V.mix(pts[u], pts[u + 1], t * 6 - u), dir = V.unit(V.sub(pts[u + 1], pts[u])), aa = (j % 2 ? 1 : -1) * (0.5 + r() * 0.8), cs = Math.cos(aa), sn = Math.sin(aa);
      const td = [dir[0] * cs - dir[2] * sn, dir[1] * 0.6 + (r() - 0.35) * 0.7, dir[0] * sn + dir[2] * cs], l = L * lerp(0.5, 0.28, t) * (0.7 + 0.6 * r()), tw = wander(p, td, l, 3, 0.4, C.twigPull ?? 0.05);
      if (l > 0.5) tube(wood, tw, (q) => R * 0.24 * lerp(1, 0.3, q) + 0.004, 3, o.bark.scale);
      ends.push(...[0.45, 0.75, 1].slice(-(C.tufts ?? 3)).map((q) => { const s = Math.min(2, Math.floor(q * 3)); return { p: V.mix(tw[s], tw[s + 1], q * 3 - s), d: V.unit(V.sub(tw[3], tw[1])) }; }));
    }
    ends.push({ p: pts[6], d: V.unit(V.sub(pts[6], pts[4])) });
  }
  const far = Math.max(...ends.map((e) => V.len(V.sub(e.p, crownMid))));
  const L = o.leaves;
  const tuft = (p, d, size, n, lit) => { for (let c = 0; c < n; c++) {
    const a = r() * 6.283, flat = [Math.cos(a), (r() - 0.45) * L.lift, Math.sin(a)], dir = V.unit(V.add(flat, d, 0.9)), up = V.unit([(r() - 0.5) * 0.9, 1, (r() - 0.5) * 0.9]), l = size * lerp(0.75, 1.25, r());
    card(leaf, V.add(p, dir, -0.1 * l), dir, up, l * (L.wide ?? 0.95), l, cellUv(r() < 0.5 ? 0 : 1, r() > lit), L.droop * (0.6 + 0.8 * r()), r() < 0.5);
  } };
  // Inside and below the crown there is shade.
  for (const e of ends) { const q = V.sub(e.p, crownMid), out = V.len(q) / far, lit = clamp(0.12 + 0.75 * smooth(0.25, 0.95, out) + 0.5 * (q[1] / far)); tuft(e.p, e.d, L.size, L.cards, lit); }
  // Lianas: from bough to bough and down to the water, some with leaves.
  for (let i = 0; i < (o.lianas ?? 0); i++) {
    const a = ends[Math.floor(r() * ends.length)].p, down = r() < 0.6, b = down ? V.add([a[0] * 0.75, 0, a[2] * 0.75], [(r() - 0.5) * 2, r() * H * 0.22, (r() - 0.5) * 2]) : ends[Math.floor(r() * ends.length)].p, sag = down ? 0.6 * r() : V.len(V.sub(a, b)) * 0.35, pts = [], n = 9, R = 0.012 + r() * 0.022;
    for (let k = 0; k <= n; k++) { const t = k / n; pts.push(V.add(V.mix(a, b, t), [(r() - 0.5) * 0.25, -sag * 4 * t * (1 - t), (r() - 0.5) * 0.25])); }
    tube(wood, pts, () => R, 3, o.bark.scale);
    if (r() < 0.6) for (let k = 1; k < n; k++) if (r() < 0.7) tuft(pts[k], [0, -0.6, 0], L.size * 0.5, 2, 0.4);
  }
  // Climbers that clothe the trunk, and air plants in the forks.
  for (let i = 0; i < (o.climbers ?? 0); i++) { const y = lerp(o.climb?.[0] ?? 0.2, o.climb?.[1] ?? 0.6, r()) * H, a = r() * 6.283 * 0.55 + o.seed, p = V.add(at(y), [Math.cos(a), 0, Math.sin(a)], thick(y)); tuft(p, [Math.cos(a) * 1.4, -0.9, Math.sin(a) * 1.4], L.size * 0.62, 2, 0.45); }
  for (let i = 0; i < (o.air ?? 0); i++) { const e = r() < 0.5 ? at(H * lerp(0.35, C.from + 0.12, r())) : ends[Math.floor(r() * ends.length)].p, s = 0.5 + r() * 0.5, a = r() * 3.14; for (const da of [0, 1.05, 2.1]) card(leaf, V.add(e, [0, -0.12, 0]), [0, 1, 0], [Math.cos(a + da), 0.01, Math.sin(a + da)], s * 1.7, s * 0.85, [0.004, 0.804, 0.492, 0.192], 0, false); }
  return { wood, leaf };
}

/** A clump of palms with feathered crowns. */
function palms(o) {
  const r = rng(o.seed), wood = new Mesh(), leaf = new Mesh();
  for (const s of o.stems) {
    const a = r() * 6.283, n = 9, tip = [s.x + Math.cos(a) * s.h * s.lean, s.h, s.z + Math.sin(a) * s.h * s.lean], pts = [[s.x, -0.6, s.z]];
    for (let i = 0; i <= n; i++) { const k = i / n; pts.push([lerp(s.x, tip[0], k ** 1.6), s.h * k, lerp(s.z, tip[2], k ** 1.6)]); }
    tube(wood, pts, (k, _a, y) => o.radius * lerp(1.05, 0.8, k) * (1 + 0.5 * Math.exp(-Math.max(y, 0) / 0.35)), 9, o.bark.scale);
    tube(wood, [tip, V.add(tip, [0, 0.5, 0]), V.add(tip, [0, 1, 0])], (k) => o.radius * lerp(1.25, 0.5, k), 7, o.bark.scale);
    const F = o.fronds, top = V.add(tip, [0, 0.85, 0]);
    for (let i = 0; i < F; i++) {
      const age = i / F, az = i * 2.39996 + r() * 0.3, rise = lerp(1.9, -0.35, age ** 0.8), L = o.length * lerp(0.8, 1.05, r()), seg = 8, rib = [top];
      let d = V.unit([Math.cos(az), rise, Math.sin(az)]), p = top;
      for (let k = 0; k < seg; k++) { d = V.unit(V.add(d, [0, -1, 0], lerp(0.1, 0.24, k / seg) * lerp(0.8, 1.15, age))); p = V.add(p, d, L / seg); rib.push(p); }
      tube(wood, rib, (k) => 0.026 * (1 - k * 0.85), 3, o.bark.scale);
      for (const sd of [-1, 1]) {
        const rows = [];
        for (let k = 0; k <= seg; k++) {
          const t = k / seg, dir = V.unit(V.sub(rib[Math.min(k + 1, seg)], rib[Math.max(k - 1, 0)])), side = V.unit(V.cross(dir, [0, 1, 0])), up = V.cross(side, dir), w = o.width * Math.sin(Math.PI * lerp(0.17, 0.93, t)) ** 0.7, row = [];
          for (const [x, y] of [[0, 0], [0.55, 0.14], [1, -0.2]]) { const q = V.add(V.add(rib[k], side, sd * w * x), up, w * y); row.push(leaf.vert(q, V.unit(V.add(up, side, sd * (0.15 + x * 0.4))), 0.504 + 0.492 * t, 0.996 - 0.19 * x)); }
          rows.push(row);
        }
        for (let k = 0; k < seg; k++) for (let j = 0; j < 2; j++) { const [q, b, c, e] = [rows[k][j], rows[k][j + 1], rows[k + 1][j], rows[k + 1][j + 1]]; if (sd > 0) { leaf.tri(q, c, b); leaf.tri(b, c, e); } else { leaf.tri(q, b, c); leaf.tri(b, e, c); } }
      }
    }
  }
  return { wood, leaf };
}

// ---- Trees ---------------------------------------------------------------------------------------------------------------
const BARK = {
  pale: { id: 'japanese_sycamore', scale: 1.3, tone: { brightness: 0.78, saturation: 0.75 } },
  grey: { id: 'bark_willow_02', scale: 2, tone: { brightness: 0.8, saturation: 0.7 } },
  kapok: { id: 'tree_bark_03', scale: 2.2, tone: { brightness: 0.82, saturation: 0.55 } },
  palm: { id: 'palm_tree_bark', scale: 0.9, tone: { brightness: 0.8, saturation: 0.8 } },
};
const LEAF = {
  laurel: async (r) => { const l = (await cutouts('island_tree_01', 'leaves_diff', 'leaves_alpha')).filter((f) => f.h > f.w * 1.3); return [await spray(l, r, { twigs: 11, fan: 120, along: 15, leaf: 66, light: 0.95, sat: 0.92, hue: 6, stem: 3 }), await spray(l, r, { twigs: 9, fan: 100, along: 17, leaf: 60, light: 0.88, sat: 0.95, hue: 12, stem: 3 })]; },
  feather: async (r) => { const l = await cutouts('jacaranda_tree', 'leaves_diff', 'leaves_alpha', (f) => (f.x + f.w > 1000 ? 90 : -90)); return [await spray(l, r, { twigs: 6, fan: 105, along: 7, leaf: 150, light: 0.82, sat: 1, stem: 3 }), await spray(l, r, { twigs: 7, fan: 120, along: 6, leaf: 160, light: 0.78, sat: 1, stem: 3 })]; },
  hand: async (r) => { const l = await cutouts('pachira_aquatica_01', 'leaves_diff', 'leaves_alpha', (f, i) => [180, 180, 180, 180][i % 4]); return [await spray(l, r, { twigs: 9, fan: 120, along: 9, leaf: 92, light: 1.1, sat: 0.88, stem: 3 }), await spray(l, r, { twigs: 8, fan: 105, along: 9, leaf: 88, light: 1.15, sat: 0.88, stem: 3 })]; },
};
const SOURCE = { laurel: 'island_tree_01', feather: 'jacaranda_tree', hand: 'pachira_aquatica_01' };
const TREES = {
  'igapo-a': { bark: BARK.pale, leaf: 'laurel', make: grow, seed: 11, height: 16, radius: 0.24, lean: 0.12, sides: 14, buttress: { n: 5, out: 0.5, high: 1.9, sharp: 5, curve: 2 }, crown: { from: 0.45, boughs: 14, rise: [0.3, 1.5], reach: 4.9, twigs: 7, top: 0.7 }, leaves: { size: 1.45, cards: 3, lift: 0.5, droop: 0.35 }, lianas: 7, climbers: 16, air: 4 },
  'igapo-b': { bark: BARK.grey, leaf: 'feather', make: grow, seed: 23, height: 12.5, radius: 0.27, lean: 0.35, crook: 0.2, sides: 14, buttress: { n: 6, out: 0.65, high: 2.3, sharp: 7, curve: 2 }, crown: { from: 0.38, boughs: 13, rise: [0.35, 1.0], reach: 5.8, twigs: 7, top: 0.75, pull: 0.0 }, leaves: { size: 1.55, cards: 3, lift: 0.3, droop: 0.25 }, lianas: 5, air: 6 },
  'igapo-c': { bark: BARK.pale, leaf: 'laurel', make: grow, seed: 37, height: 24, radius: 0.33, lean: 0.06, sides: 16, buttress: { n: 4, out: 1, high: 3.2, sharp: 12, curve: 1.7, rings: 7 }, crown: { from: 0.6, boughs: 15, rise: [0.35, 1.5], reach: 6.2, twigs: 7, top: 0.7 }, leaves: { size: 1.5, cards: 3, lift: 0.5, droop: 0.3 }, lianas: 10, climbers: 34, climb: [0.12, 0.62], air: 5 },
  'igapo-bush': { bark: BARK.grey, leaf: 'laurel', make: grow, seed: 51, height: 6, radius: 0.09, lean: 0.4, crook: 0.3, sides: 7, rings: 5, boughSides: 4, buttress: { n: 3, out: 0.06, high: 0.5, sharp: 2, curve: 1.5, rings: 2 }, crown: { from: 0.2, boughs: 13, rise: [0.1, 1.3], reach: 2.9, twigs: 6, pull: -0.04, twigPull: -0.05 }, leaves: { size: 0.86, cards: 3, lift: 0.7, droop: 0.4 }, lianas: 2 },
  kapok: { bark: BARK.kapok, leaf: 'hand', make: grow, seed: 71, height: 38, radius: 1.05, lean: 0.05, crook: 0.05, sides: 64, rings: 10, boughSides: 8, buttress: { n: 7, out: 3.1, high: 6.5, sharp: 46, curve: 1.9, rings: 12 }, crown: { from: 0.66, boughs: 16, rise: [0.3, 1.2], reach: 12.5, twigs: 9, top: 0.75, pull: 0.02 }, leaves: { size: 2.5, cards: 4, lift: 0.4, droop: 0.2 }, lianas: 16, climbers: 26, climb: [0.1, 0.5], air: 26 },
  jauari: { bark: BARK.palm, leaf: 'feather', make: palms, seed: 5, radius: 0.1, fronds: 15, length: 3.3, width: 0.75, stems: [{ x: 0, z: 0, h: 9.5, lean: 0.05 }, { x: 0.8, z: 0.5, h: 7.2, lean: 0.1 }, { x: -0.6, z: 0.8, h: 5, lean: 0.14 }] },
};

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
async function build(name) {
  const o = TREES[name], r = rng(o.seed * 7 + 1), { wood, leaf } = o.make(o), doc = new Document(), buf = doc.createBuffer(), mesh = doc.createMesh(name);
  const tex = (n, data) => doc.createTexture(n).setImage(data).setMimeType('image/webp');
  const bark = doc.createMaterial('bark').setRoughnessFactor(0.88).setMetallicFactor(0)
    .setBaseColorTexture(tex('bark', await sharp(await photo(o.bark.id, 'Diffuse')).resize(1024, 1024).modulate(o.bark.tone).webp({ quality: 80 }).toBuffer()))
    .setNormalTexture(tex('bark-normal', await sharp(await photo(o.bark.id, 'nor_gl')).resize(512, 512).webp({ quality: 84 }).toBuffer()));
  const leaves = doc.createMaterial('leaves').setRoughnessFactor(0.8).setMetallicFactor(0).setAlphaMode('MASK').setAlphaCutoff(0.4).setDoubleSided(true).setBaseColorTexture(tex('leaves', await atlas(await LEAF[o.leaf](r), r)));
  for (const [m, material] of [[wood, bark], [leaf, leaves]]) mesh.addPrimitive(doc.createPrimitive().setMaterial(material)
    .setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(new Float32Array(m.pos)).setBuffer(buf)).setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(new Float32Array(m.nor)).setBuffer(buf))
    .setAttribute('TEXCOORD_0', doc.createAccessor().setType('VEC2').setArray(new Float32Array(m.uv)).setBuffer(buf)).setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(m.idx)).setBuffer(buf)));
  doc.createScene().addChild(doc.createNode(name).setMesh(mesh));
  await MeshoptEncoder.ready; await doc.transform(weld(), meshopt({ encoder: MeshoptEncoder, level: 'high' }));
  const file = path.join(out, `${name}.glb`); await io.write(file, doc);
  let t = await readFile(path.join(root, 'CREDITS.md'), 'utf8');
  for (const id of [o.bark.id, SOURCE[o.leaf]]) { const line = `- \`models/${name}.glb\`: https://polyhaven.com/a/${id}\n`; if (!t.includes(line)) t = t.replace('\n\n## Other', `\n${line}\n## Other`); }
  await writeFile(path.join(root, 'CREDITS.md'), t);
  console.log(name, `${wood.tris} wood + ${leaf.tris} leaf triangles, ${((await readFile(file)).length / 1e6).toFixed(2)} MB`);
}
const want = process.argv.slice(2);
for (const name of want.length ? want : Object.keys(TREES)) await build(name);
