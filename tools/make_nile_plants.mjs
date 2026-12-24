#!/usr/bin/env node
/**
 * Build the plants of the Nile that no free library has: date palms, Nile acacia, common reed and papyrus, and the rounded
 * granite boulders of the First Cataract.
 *   node tools/make_nile_plants.mjs   ->   public/assets/models/{date-palm-a,date-palm-b,date-palm-c,nile-acacia,reed,reed-far,papyrus,granite-round-a,granite-round-b,granite-round-c}.glb
 * Shapes and plant textures are made here, so the files are free to use. The granite uses public/assets/textures/granite.
 */
import path from 'node:path';
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { meshopt, weld } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';

const out = path.resolve(import.meta.dirname, '../public/assets/models');
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const lerp = (a, b, t) => a + (b - a) * t, clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); };
const mix3 = (a, b, t) => a.map((v, i) => lerp(v, b[i], t)), rgb = (c, k = 1) => `rgb(${c.map((v) => Math.round(clamp(v * k, 0, 255)))})`;

/** Collects triangles. */
class Mesh {
  p = []; n = []; t = []; i = [];
  /** A strip of quads: rows of points that all have the same length. */
  grid(rows, uvs, flip = false) {
    const b = this.p.length / 3, w = rows[0].length, nor = rows.map((r) => r.map(() => [0, 0, 0]));
    const face = (a, c, d) => { const q = (k) => rows[Math.floor(k / w)][k % w]; const u = add(q(c), q(a), -1), v = add(q(d), q(a), -1), m = cross(u, v); for (const k of [a, c, d]) { const s = nor[Math.floor(k / w)][k % w]; m.forEach((x, j) => { s[j] += x; }); } this.i.push(b + a, b + c, b + d); };
    for (let r = 0; r + 1 < rows.length; r++) for (let c = 0; c + 1 < w; c++) {
      const a = r * w + c;
      if (flip) { face(a, a + 1, a + w); face(a + 1, a + w + 1, a + w); } else { face(a, a + w, a + 1); face(a + 1, a + w, a + w + 1); }
    }
    rows.forEach((r, j) => r.forEach((q, c) => { this.p.push(...q); this.n.push(...norm(nor[j][c])); this.t.push(...uvs[j][c]); }));
  }
}

async function write(name, parts) {
  await MeshoptEncoder.ready;
  const doc = new Document(), buf = doc.createBuffer(), mesh = doc.createMesh(name);
  for (const { mesh: m, material, color, normal, cut, rough } of parts) {
    const mat = doc.createMaterial(material).setRoughnessFactor(rough ?? 0.8).setMetallicFactor(0).setDoubleSided(!!cut);
    mat.setBaseColorTexture(doc.createTexture(material).setImage(color).setMimeType('image/webp'));
    if (normal) mat.setNormalTexture(doc.createTexture(`${material}-normal`).setImage(normal).setMimeType('image/webp'));
    if (cut) mat.setAlphaMode('MASK').setAlphaCutoff(0.4);
    const acc = (type, a) => doc.createAccessor().setType(type).setArray(a).setBuffer(buf);
    mesh.addPrimitive(doc.createPrimitive().setMaterial(mat).setAttribute('POSITION', acc('VEC3', new Float32Array(m.p))).setAttribute('NORMAL', acc('VEC3', new Float32Array(m.n)))
      .setAttribute('TEXCOORD_0', acc('VEC2', new Float32Array(m.t))).setIndices(acc('SCALAR', new Uint32Array(m.i))));
  }
  doc.createScene().addChild(doc.createNode(name).setMesh(mesh));
  await doc.transform(weld(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
  const bin = await io.writeBinary(doc);
  await (await import('node:fs/promises')).writeFile(path.join(out, `${name}.glb`), bin);
  console.log(name, parts.reduce((s, q) => s + q.mesh.i.length / 3, 0), 'triangles', (bin.length / 1e6).toFixed(2), 'MB');
}

/** Four columns: two green half fronds, a dead one, and a plain strip for ribs (green to straw) with a date cluster below. */
async function frondAtlas() {
  const S = 1024, W = 256, r = rng(5), g = [];
  const half = (x0, tones, dead) => {
    const N = 52;
    for (let pass = 0; pass < 2; pass++) for (let i = 0; i < N; i++) {
      const v = (i + r() * 0.5) / N; // 0 = base, 1 = tip
      const len = W * 0.97 * Math.min(smooth(-0.05, 0.22, v) * 0.75 + 0.25 * smooth(0.1, 0.4, v), 1) * lerp(1, 0.45, smooth(0.55, 1, v)) * (0.86 + 0.14 * r()) * (dead ? 0.55 + 0.45 * r() : 1);
      const y0 = S * (1 - v * 0.965) - 4, rise = len * lerp(0.62, 1.5, v * v) * (0.85 + 0.3 * r()), sag = (r() - 0.4) * 14 * (dead ? 2.4 : 1);
      const x1 = x0 + len, y1 = Math.max(y0 - rise, 3), w = lerp(4.9, 3.3, v) * (dead ? 0.7 : 1) * (0.85 + 0.3 * r());
      const mx = x0 + len * 0.45, my = lerp(y0, y1, 0.45) + sag;
      const a = Math.atan2(y1 - y0, x1 - x0), nx = -Math.sin(a) * w, ny = Math.cos(a) * w;
      const c = mix3(tones[0], tones[1], r()), k = pass ? 1 : 0.7;
      if (!pass && i % 3) continue;
      g.push(`<path d="M${x0} ${y0 + 2}Q${mx + nx} ${my + ny} ${x1} ${y1}Q${mx - nx} ${my - ny} ${x0} ${y0 - 2}Z" fill="${rgb(c, k)}"/>`);
      if (pass) g.push(`<path d="M${x0} ${y0}Q${mx} ${my} ${x1} ${y1}" stroke="${rgb(c, 1.28)}" stroke-width="1.1" fill="none" opacity=".6"/>`);
    }
  };
  half(0, [[98, 116, 70], [128, 141, 92]], false);
  half(W, [[88, 108, 66], [140, 148, 98]], false);
  half(W * 2, [[139, 113, 76], [178, 150, 107]], true);
  g.push(`<defs><linearGradient id="rib" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#a08a55"/><stop offset=".25" stop-color="#98994f"/><stop offset="1" stop-color="#87965a"/></linearGradient></defs>`);
  g.push(`<rect x="${W * 3}" y="0" width="${W}" height="${S / 2}" fill="url(#rib)"/><rect x="${W * 3}" y="${S / 2}" width="${W / 2}" height="${S / 2}" fill="#a37f4c"/>`);
  for (let i = 0; i < 150; i++) { const x = W * 3.5 + 22 + r() * (W / 2 - 40), y = S / 2 + 14 + r() * (S / 2 - 30), c = mix3([150, 78, 22], [196, 124, 38], r()); g.push(`<path d="M${W * 3.75} ${S / 2}L${x} ${y}" stroke="#b9892f" stroke-width="2" opacity=".6"/><ellipse cx="${x}" cy="${y}" rx="8" ry="13" fill="${rgb(c)}"/><ellipse cx="${x - 2}" cy="${y - 4}" rx="2.5" ry="5" fill="${rgb(c, 1.35)}"/>`); }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}">${g.join('')}</svg>`;
  // Give the transparent part the colour of leaves, so that no dark rim shows in the distance.
  const { data } = await sharp(Buffer.from(svg)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const k = (y * S + x) * 4; if (data[k + 3] < 8) { const c = x < W * 2 ? [100, 116, 72] : [150, 124, 84]; data[k] = c[0]; data[k + 1] = c[1]; data[k + 2] = c[2]; } }
  return sharp(data, { raw: { width: S, height: S, channels: 4 } }).webp({ quality: 88, alphaQuality: 90 }).toBuffer();
}

/** Bark of a date palm: the cut stumps of old leaves in a spiral, with fibre between them. Tiles both ways. */
async function barkMaps() {
  const W = 512, H = 512, NX = 6, NY = 8, r = rng(9), h = new Float32Array(W * H), tone = new Float32Array(W * H);
  const lat = Array.from({ length: 4096 }, () => r()), noise = (x, y, px, py) => { const xi = Math.floor(x), yi = Math.floor(y), u = x - xi, v = y - yi, q = (a, b) => lat[((((b % py) + py) % py) * 67 + (((a % px) + px) % px)) % 4096], s = (t) => t * t * (3 - 2 * t); return lerp(lerp(q(xi, yi), q(xi + 1, yi), s(u)), lerp(q(xi, yi + 1), q(xi + 1, yi + 1), s(u)), s(v)); };
  const seed = Array.from({ length: NX * NY }, () => [r(), r(), r()]);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let best = 0, t = 0.25;
    const fibre = noise((x / W) * 64, (y / H) * 12, 64, 12) * 0.6 + noise((x / W) * 32, (y / H) * 32, 32, 32) * 0.4;
    const gy = (1 - y / H) * NY;
    for (let j = Math.floor(gy) - 1; j <= Math.floor(gy) + 1; j++) for (let o = -1; o <= 1; o++) {
      const row = ((j % NY) + NY) % NY, gx = (x / W) * NX - (row % 2) * 0.5, i = Math.floor(gx) + o, s = seed[row * NX + (((i % NX) + NX) % NX)];
      const dx = (gx - i - 0.5) / (0.6 + 0.06 * s[0]), dy = gy - j; // 0 at the foot of the stump, about 1 at its cut
      if (dy < -0.1 || dy > 1.25) continue;
      const wide = 1 - 0.42 * dy, edge = 1 - Math.abs(dx) * 2 / wide, topEdge = (1.02 + 0.12 * (s[1] - 0.5) - dy) * 7;
      const k = clamp(edge * 2.6) * clamp(topEdge) * clamp((dy + 0.1) * 5) * (0.35 + 0.65 * clamp(dy)) * (0.85 + 0.3 * s[2]);
      if (k > best) { best = k; t = 0.42 + 0.42 * clamp(dy) * (0.7 + 0.5 * s[2]) + (topEdge < 1.6 ? 0.15 : 0); }
    }
    h[y * W + x] = best * 0.85 + fibre * 0.16; tone[y * W + x] = lerp(0.2, t, clamp(best * 2)) * (0.72 + 0.56 * fibre);
  }
  const col = Buffer.alloc(W * H * 3), nor = Buffer.alloc(W * H * 3);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const k = y * W + x, at = (a, b) => h[((b + H) % H) * W + ((a + W) % W)], c = mix3([34, 25, 18], [178, 156, 128], clamp(tone[k]));
    c.forEach((v, i) => { col[k * 3 + i] = clamp(v, 0, 255); });
    const n = norm([(at(x - 1, y) - at(x + 1, y)) * 5, (at(x, y + 1) - at(x, y - 1)) * 5, 1]);
    n.forEach((v, i) => { nor[k * 3 + i] = Math.round(v * 127.5 + 127.5); });
  }
  const img = (b, q) => sharp(b, { raw: { width: W, height: H, channels: 3 } }).webp({ quality: q }).toBuffer();
  return [await img(col, 84), await img(nor, 88)];
}

/** Furrowed grey-brown bark. */
async function furrows() {
  const S = 256, r = rng(77), b = Buffer.alloc(S * S * 3), w = Array.from({ length: 14 }, () => [Math.ceil(r() * 26) + 4, Math.round((r() - 0.5) * 6), r() * 6.283, 0.4 + r()]);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    let v = 0, m = 0; for (const [i, j, ph, a] of w) { v += a * Math.sin(((x * i + y * j) / S) * 6.28319 + ph + 0.8 * Math.sin((y / S) * 12.566 + i)); m += a; }
    const c = mix3([44, 36, 29], [142, 124, 104], clamp(0.5 + (v / m) * 1.3)); c.forEach((q, k) => { b[(y * S + x) * 3 + k] = q * (0.92 + 0.16 * r()); });
  }
  return sharp(b, { raw: { width: S, height: S, channels: 3 } }).webp({ quality: 84 }).toBuffer();
}

function palm(seed, { height, lean, fronds, length, dead, dates, trunk = 0.2, stems = 1 }) {
  const r = rng(seed), bark = new Mesh(), leaf = new Mesh();
  for (let s = 0; s < stems; s++) {
    const H = height * (s ? 0.45 + 0.35 * r() : 1), turn = r() * 6.283, L = lean * H * (s ? 1.6 : 1), root = s ? [Math.cos(turn) * 0.45, 0, Math.sin(turn) * 0.45] : [0, 0, 0];
    const axis = (t) => [root[0] + Math.cos(turn) * L * t * t, t * H, root[2] + Math.sin(turn) * L * t * t];
    const SIDES = 14, RINGS = Math.max(6, Math.round(H * 2.2)), rows = [], uvs = [];
    for (let i = 0; i <= RINGS; i++) {
      const t = i / RINGS, c = axis(t), swell = 1 + 0.35 * Math.exp(-t * H * 1.6) + 0.22 * smooth(H - 1.6, H - 0.3, t * H), rad = trunk * swell * (0.97 + 0.06 * r());
      rows.push(Array.from({ length: SIDES + 1 }, (_, k) => { const a = (k / SIDES) * 6.28319, bump = 1 + 0.045 * Math.sin((k % SIDES) * 2.7 + i * 1.9); return [c[0] + Math.cos(a) * rad * bump, c[1] - (i ? 0 : 0.4), c[2] + Math.sin(a) * rad * bump]; }));
      uvs.push(Array.from({ length: SIDES + 1 }, (_, k) => [(k / SIDES) * 2, -t * H / 1.05]));
    }
    bark.grid(rows, uvs, false);
    // Stumps of cut leaves stand out below the crown.
    for (let i = 0; i < 46; i++) {
      const y = H - 0.1 - i * 0.034, a = i * 2.39996 + turn, c = axis(y / H), o = [Math.cos(a), 0, Math.sin(a)], w = [-o[2], 0, o[0]], rad = trunk * 1.12, up = 0.2 + r() * 0.1, reach = 0.09 + 0.07 * r();
      const p = (k, h, d) => [c[0] + o[0] * (rad + d) + w[0] * k, y + h, c[2] + o[2] * (rad + d) + w[2] * k], u = r();
      bark.grid([[p(-0.075, 0, -0.04), p(0, 0, 0.03), p(0.075, 0, -0.04)], [p(-0.045, up, reach - 0.03), p(0, up + 0.02, reach + 0.02), p(0.045, up, reach - 0.03)], [p(-0.03, up, reach - 0.08), p(0, up, reach - 0.07), p(0.03, up, reach - 0.08)]],
        [0, 0.09, 0.13].map((v) => [0, 0.08, 0.16].map((x) => [u + x, -v])), true);
    }
    const top = axis(1), F = s ? Math.round(fronds * 0.7) : fronds, D = s ? 4 : dead;
    for (let i = 0; i < F + D; i++) {
      const isDead = i >= F, q = isDead ? 1 : i / F; // 0 = young and upright, 1 = old and hanging
      const a = i * 2.39996 + r() * 0.3, len = length * (isDead ? 0.75 : lerp(0.72, 1, smooth(0, 0.3, q))) * (0.88 + 0.24 * r()) * (s ? 0.8 : 1);
      let pitch = isDead ? -0.75 - r() * 0.55 : lerp(1.45, -0.12, Math.pow(q, 0.85)) + (r() - 0.5) * 0.16;
      const droop = (isDead ? 0.5 : lerp(0.75, 1.25, q)) * (0.85 + 0.3 * r()), SEG = 8, o = [Math.cos(a), 0, Math.sin(a)], side = [-o[2], 0, o[0]], twist = (r() - 0.5) * 0.9;
      let c = [top[0] + o[0] * 0.13, top[1] - 0.05 - 0.45 * q, top[2] + o[2] * 0.13];
      const pts = [], ups = [], sides = [];
      for (let k = 0; k <= SEG; k++) {
        const f = [o[0] * Math.cos(pitch), Math.sin(pitch), o[2] * Math.cos(pitch)], u0 = cross(side, f), tw = twist * (k / SEG), sd = norm(add(side.map((v) => v * Math.cos(tw)), u0, Math.sin(tw)));
        let u = cross(sd, f); if (u[1] < 0 && !isDead && pitch < 1.2) u = u.map((v) => -v);
        pts.push(c); ups.push(u); sides.push(sd);
        c = add(c, f, len / SEG); pitch -= (droop / SEG) * lerp(0.5, 1.5, k / SEG);
      }
      const col = isDead ? 2 : r() < 0.5 ? 0 : 1, half = length * 0.125 * (isDead ? 0.8 : 1);
      // Leaflets of a date palm stand in several planes, so each side gets two strips.
      for (const sgn of [1, -1]) for (const [tilt, wide] of isDead ? [[-0.35, 1]] : [[0.72, 0.92], [0.12, 1]]) {
        const rows = pts.map((p, k) => [p, add(add(p, sides[k], sgn * half * wide * Math.cos(tilt)), ups[k], half * wide * Math.sin(tilt))]);
        leaf.grid(rows, pts.map((_, k) => [[(col + 0.004) / 4, 1 - k / SEG], [(col + 0.985) / 4, 1 - k / SEG]]), sgn > 0);
      }
      const rows = pts.map((p, k) => { const w = lerp(0.035, 0.006, k / SEG) * (k ? 1 : 1.9); return [add(p, sides[k], -w), add(p, ups[k], -w * 1.1), add(p, sides[k], w)]; });
      leaf.grid(rows, pts.map((_, k) => [0.8, 0.85, 0.9].map((x) => [x, isDead ? 0.75 : 0.48 * (1 - k / SEG) + 0.01])));
    }
    for (let i = 0; i < (s ? 0 : dates); i++) {
      const a = i * 1.7 + r(), o = [Math.cos(a), 0, Math.sin(a)], b = [top[0] + o[0] * 0.55, top[1] - 0.5 - r() * 0.3, top[2] + o[2] * 0.55];
      for (let k = 0; k < 3; k++) { const e = a + (k * Math.PI) / 3, w = [Math.cos(e) * 0.24, 0, Math.sin(e) * 0.24]; leaf.grid([[add(b, w, -1), add(b, w)], [add(add(b, w, -1), [0, -0.85, 0]), add(add(b, w), [0, -0.85, 0])]], [[[0.885, 0.505], [0.99, 0.505]], [[0.885, 0.99], [0.99, 0.99]]]); }
      leaf.grid([[add(top, [0, -0.25, 0]), add(top, [0, -0.29, 0])], [add(b, [0, 0.12, 0]), add(b, [0, 0.08, 0])], [b, add(b, [0.03, 0, 0.03])]], [0, 0.5, 1].map(() => [[0.78, 0.7], [0.8, 0.7]]));
    }
  }
  return { bark, leaf };
}

/** Vertical colour ramps, one column per kind of blade. Blades are real geometry. */
async function rampTexture(columns) {
  const W = 16 * columns.length, H = 128, b = Buffer.alloc(W * H * 4, 255);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const c = columns[Math.floor(x / 16)], t = (1 - y / (H - 1)) * (c.length - 1), i = Math.min(Math.floor(t), c.length - 2), v = mix3(c[i], c[i + 1], t - i), k = (y * W + x) * 4, rib = 1 + 0.12 * Math.cos(((x % 16) / 16) * 12.57);
    v.forEach((q, j) => { b[k + j] = clamp(q * rib, 0, 255); });
  }
  return sharp(b, { raw: { width: W, height: H, channels: 4 } }).webp({ quality: 92 }).toBuffer();
}
function blade(m, r, from, dir, len, w, bend, col, cols, seg = 4, v0 = 0) {
  const a = Math.atan2(dir[2], dir[0]) + 1.5708 + (r() - 0.5) * 1.2, s = [Math.cos(a), 0, Math.sin(a)], rows = [], uv = [];
  let c = from, d = norm(dir);
  for (let k = 0; k <= seg; k++) { const t = k / seg, ww = w * Math.min(1, 0.55 + t * 2.2) * (1 - Math.pow(t, 2.2) * 0.96); rows.push([add(c, s, -ww), add(c, s, ww)]); uv.push([[(col + 0.1) / cols, 1 - lerp(v0, 1, t) * 0.98], [(col + 0.9) / cols, 1 - lerp(v0, 1, t) * 0.98]]); c = add(c, d, len / seg); d = norm(add(d, [0, -bend / seg, 0])); }
  m.grid(rows, uv);
}
function reed(seed) {
  const r = rng(seed), m = new Mesh();
  for (let i = 0; i < 22; i++) {
    const a = r() * 6.283, d = Math.sqrt(r()) * 0.42, H = 1.5 + r() * 1.35, dry = r() < 0.22, base = [Math.cos(a) * d, -0.05, Math.sin(a) * d], tilt = [(r() - 0.5) * 0.22 + Math.cos(a) * d * 0.25, 1, (r() - 0.5) * 0.22 + Math.sin(a) * d * 0.25];
    blade(m, r, base, tilt, H, 0.007, 0.05, 2, 4, 3);
    for (let k = 0; k < 8; k++) { const t = 0.16 + 0.8 * ((k + r() * 0.6) / 8), b = i * 1.3 + k * 2.6 + r(); blade(m, r, add(base, tilt, H * t * 0.98), [Math.cos(b) * 0.75, 1, Math.sin(b) * 0.75], 0.38 + 0.36 * r(), 0.013 + 0.007 * r(), 1.3 + r(), dry ? 1 : 0, 4, 3); }
    if (r() < 0.5) for (let k = 0; k < 7; k++) { const b = r() * 6.283; blade(m, r, add(base, tilt, H * (0.96 + 0.02 * k * 0.3)), [Math.cos(b) * 0.22 + 0.25, 1, Math.sin(b) * 0.22], 0.2 + 0.1 * r(), 0.02, 1.3, 3, 4, 2); }
  }
  return m;
}
/** For the distance: few wide blades, because thin ones vanish in a small picture. */
function reedFar(seed) {
  const r = rng(seed), m = new Mesh();
  for (let i = 0; i < 70; i++) { const a = r() * 6.283, d = Math.sqrt(r()) * 0.9; blade(m, r, [Math.cos(a) * d, -0.05, Math.sin(a) * d], [(r() - 0.5) * 0.35, 1, (r() - 0.5) * 0.35], 1.3 + r() * 1.3, 0.045, 0.5 + 0.5 * r(), r() < 0.25 ? 1 : 0, 4, 3); }
  return m;
}
/** A joint block of granite that weather has rounded, with a few shallow cracks. The texture is laid on from six sides. */
function boulder(seed, size, power) {
  const r = rng(seed), m = new Mesh(), N = 13, lat = new Map(), h = (x, y, z) => { const k = `${x},${y},${z}`; let v = lat.get(k); if (v === undefined) { const q = Math.sin(x * 127.1 + y * 311.7 + z * 74.7 + seed * 13.7) * 43758.5453; lat.set(k, (v = q - Math.floor(q))); } return v; };
  const noise = (p) => { const i = p.map(Math.floor), f = p.map((v, k) => { const t = v - i[k]; return t * t * (3 - 2 * t); }); let s = 0; for (let c = 0; c < 8; c++) { const b = [c & 1, (c >> 1) & 1, c >> 2]; s += h(i[0] + b[0], i[1] + b[1], i[2] + b[2]) * b.reduce((w, on, k) => w * (on ? f[k] : 1 - f[k]), 1); } return s - 0.5; };
  const cuts = Array.from({ length: 5 }, () => { const n = norm([r() - 0.5, (r() - 0.35) * 0.8, r() - 0.5]); return [n, 0.72 + 0.2 * r()]; }), crack = [norm([1, 0.25, 0.35]), (r() - 0.5) * 0.5];
  const at = (d) => {
    const q = 1 / Math.pow(d.reduce((s, v) => s + Math.abs(v) ** power, 0), 1 / power); let k = q;
    for (const [n, l] of cuts) { const c = n[0] * d[0] + n[1] * d[1] + n[2] * d[2]; if (c > 0.05) { const e = l / c; k = -Math.log(Math.exp(-k * 9) + Math.exp(-e * 9)) / 9; } }
    k *= 1 + 0.2 * noise(d.map((v) => v * 1.7 + 5)) + 0.08 * noise(d.map((v) => v * 4.5)) + 0.03 * noise(d.map((v) => v * 13));
    const c = Math.abs(d[0] * k * crack[0][0] + d[1] * k * crack[0][1] + d[2] * k * crack[0][2] - crack[1] + 0.06 * noise(d.map((v) => v * 5 + 2))); k *= 1 - 0.07 * Math.exp(-((c / 0.035) ** 2));
    return d.map((v, i) => v * k * size[i]);
  };
  for (let f = 0; f < 6; f++) {
    const ax = f >> 1, s = f & 1 ? 1 : -1, u = (ax + 1) % 3, v = (ax + 2) % 3, rows = [], uv = [], shift = r();
    for (let i = 0; i <= N; i++) { const row = [], t = []; for (let j = 0; j <= N; j++) { const d = [0, 0, 0]; d[ax] = s; d[u] = Math.tan(((i / N) * 2 - 1) * 0.7854); d[v] = Math.tan(((j / N) * 2 - 1) * 0.7854); const q = at(norm(d)); row.push(q); t.push([((i / N) * 1.75 * size[u]) / 1.9 + shift, ((j / N) * 1.75 * size[v]) / 1.9 + shift * 3]); } rows.push(row); uv.push(t); }
    const first = m.p.length / 3; m.grid(rows, uv, s < 0);
    // Normals from the shape itself, so that no seam shows between the six sides.
    for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) {
      const d = [0, 0, 0]; d[ax] = s; d[u] = Math.tan(((i / N) * 2 - 1) * 0.7854); d[v] = Math.tan(((j / N) * 2 - 1) * 0.7854);
      const n = norm(d), a = norm(cross(n, Math.abs(n[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), b = cross(n, a), e = 0.03, q = norm(cross(add(at(norm(add(n, a, e))), at(norm(add(n, a, -e))), -1), add(at(norm(add(n, b, e))), at(norm(add(n, b, -e))), -1)));
      q[1] = Math.max(q[1], -0.15); // distant pictures turn normals that point down, which would leave a black rim
      const k = (first + i * (N + 1) + j) * 3; norm(q).forEach((w, c) => { m.n[k + c] = w; });
    }
  }
  const low = m.p.reduce((a, v, i) => (i % 3 === 1 ? Math.min(a, v) : a), 1e9); for (let i = 1; i < m.p.length; i += 3) m.p[i] -= low;
  return m;
}
function papyrus(seed) {
  const r = rng(seed), m = new Mesh();
  for (let i = 0; i < 13; i++) {
    const a = r() * 6.283, d = Math.sqrt(r()) * 0.38, H = 1.3 + r() * 1.25, base = [Math.cos(a) * d, -0.05, Math.sin(a) * d], tilt = [(r() - 0.5) * 0.12 + Math.cos(a) * d * 0.5, 1, (r() - 0.5) * 0.12 + Math.sin(a) * d * 0.5];
    const n = norm(tilt), top = add(base, n, H);
    const rows = [0, 0.5, 1].map((t) => [0, 1, 2, 3].map((k) => { const e = k * 2.0944, w = lerp(0.014, 0.007, t); return add(add(base, n, H * t), [Math.cos(e) * w, 0, Math.sin(e) * w]); }));
    m.grid(rows, [0, 0.5, 1].map((t) => [0, 1, 2, 3].map((k) => [(2.1 + k * 0.25) / 4, 1 - t])));
    const R = 0.2 + 0.1 * r(), RAYS = 58;
    for (let k = 0; k < RAYS; k++) { const y = 1 - 1.25 * ((k + 0.5) / RAYS), q = Math.sqrt(Math.max(1 - y * y, 0)), b = k * 2.39996; blade(m, r, top, [Math.cos(b) * q, y + 0.25, Math.sin(b) * q], R * (0.85 + 0.3 * r()), 0.0032, 0.85, r() < 0.12 ? 1 : 0, 4, 2); }
  }
  return m;
}

/** Feathery twigs of an acacia: many tiny leaflets in pairs, some yellow flower balls. */
async function twigTexture() {
  const S = 512, r = rng(31), g = [];
  const twig = (x, y, a, len, depth) => {
    const x1 = x + Math.cos(a) * len, y1 = y + Math.sin(a) * len;
    g.push(`<path d="M${x} ${y}L${x1} ${y1}" stroke="rgb(98,84,58)" stroke-width="${depth ? 5 - depth : 1.5}"/>`);
    if (depth < 2) { const n = depth ? 4 : 7; for (let i = 1; i <= n; i++) { const t = i / n, s = i % 2 ? 1 : -1; twig(x + Math.cos(a) * len * t, y + Math.sin(a) * len * t, a + s * (0.95 - 0.4 * t) + (r() - 0.5) * 0.4, len * (0.52 - 0.18 * t) * (0.8 + 0.4 * r()), depth + 1); } }
    else for (let i = 0; i < 8; i++) for (const s of [1, -1]) {
      const t = (i + 0.6) / 8, px = x + Math.cos(a) * len * t, py = y + Math.sin(a) * len * t, b = a + s * 1.1, l = 11 + 5 * r(), c = mix3([72, 78, 52], [122, 124, 88], r());
      g.push(`<ellipse cx="${px + Math.cos(b) * l * 0.6}" cy="${py + Math.sin(b) * l * 0.6}" rx="${l * 0.7}" ry="4.2" transform="rotate(${(b * 180) / Math.PI} ${px + Math.cos(b) * l * 0.6} ${py + Math.sin(b) * l * 0.6})" fill="${rgb(c)}"/>`);
    }
    if (depth === 1 && r() < 0.35) g.push(`<circle cx="${x1}" cy="${y1}" r="7" fill="rgb(214,176,58)"/>`);
  };
  twig(S / 2, S - 4, -1.5708, S * 0.62, 0);
  const { data } = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}">${g.join('')}</svg>`)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  for (let k = 0; k < data.length; k += 4) if (data[k + 3] < 8) { data[k] = 88; data[k + 1] = 104; data[k + 2] = 54; }
  return sharp(data, { raw: { width: S, height: S, channels: 4 } }).webp({ quality: 86, alphaQuality: 90 }).toBuffer();
}
function acacia(seed) {
  const r = rng(seed), wood = new Mesh(), leaf = new Mesh();
  const card = (c, d, size) => {
    const roll = r() * 6.283, s0 = norm(cross(d, Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), u0 = cross(s0, d), s = add(s0.map((v) => v * Math.cos(roll)), u0, Math.sin(roll)), n = cross(s, d), w = size * 0.5;
    leaf.grid([0, 0.5, 1].map((t) => [-1, 0, 1].map((k) => add(add(add(c, d, size * t), s, k * w), n, (Math.abs(k) + t * t) * -0.13 * size))), [0, 0.5, 1].map((t) => [0, 0.5, 1].map((u) => [u, 1 - t])));
  };
  const limb = (from, dir, len, rad, depth) => {
    const SEG = depth > 2 ? 2 : 4, N = depth > 1 ? 4 : 8, rows = [], uv = []; let c = from, d = dir;
    for (let i = 0; i <= SEG; i++) {
      const t = i / SEG, rr = rad * lerp(1, 0.6, t) * (depth ? 1 : 1 + 0.5 * Math.exp(-t * 5)), a = norm(cross(d, Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), b = cross(d, a);
      rows.push(Array.from({ length: N + 1 }, (_, k) => { const e = (k / N) * 6.28319; return add(add(c, a, Math.cos(e) * rr), b, Math.sin(e) * rr); }));
      uv.push(Array.from({ length: N + 1 }, (_, k) => [(k / N) * Math.max(1, Math.round(rad * 8)), (t * len) / 0.9]));
      if (i < SEG) { c = add(c, d, len / SEG); d = norm(add(add(d, [r() - 0.5, r() - 0.5, r() - 0.5], 0.5), [0, depth ? 0.02 : 0.25, 0])); }
      if (depth > 1 && i) for (let k = 0; k < 4; k++) card(c, norm(add(add(d, [r() - 0.5, r() - 0.2, r() - 0.5], 2), [0, 0.1, 0])), 0.7 + 0.5 * r());
    }
    wood.grid(rows, uv, true);
    if (depth < 3) { const n = depth ? 3 : 6, spin = r() * 6.283; for (let i = 0; i < n; i++) { const e = spin + (i / n) * 6.283 + (r() - 0.5) * 0.6, open = depth ? 0.85 : 1.05; limb(c, norm(add(d, [Math.cos(e) * open, 0.25 * (r() - 0.2), Math.sin(e) * open])), len * (0.62 + 0.25 * r()), rad * 0.56, depth + 1); } }
    else card(c, d, 1.2);
  };
  limb([0, -0.2, 0], norm([0.12, 1, 0.05]), 2.3, 0.21, 0);
  return { wood, leaf };
}

const atlas = await frondAtlas(), [bark, barkN] = await barkMaps();
const tree = (name, seed, o) => { const { bark: b, leaf } = palm(seed, o); return write(name, [{ mesh: b, material: 'bark', color: bark, normal: barkN, rough: 0.95 }, { mesh: leaf, material: 'fronds', color: atlas, cut: true, rough: 0.55 }]); };
await tree('date-palm-a', 3, { height: 10.5, lean: 0.07, fronds: 46, length: 3.7, dead: 9, dates: 6 });
await tree('date-palm-b', 8, { height: 6.8, lean: 0.16, fronds: 42, length: 3.6, dead: 14, dates: 4 });
await tree('date-palm-c', 21, { height: 3.4, lean: 0.1, fronds: 34, length: 3.1, dead: 10, dates: 0, trunk: 0.23, stems: 3 });
{ const { wood, leaf } = acacia(12); await write('nile-acacia', [{ mesh: wood, material: 'bark', color: await furrows(), rough: 0.95 }, { mesh: leaf, material: 'leaves', color: await twigTexture(), cut: true, rough: 0.6 }]); }
const granite = await sharp(path.resolve(out, '../textures/granite/color.webp')).modulate({ saturation: 0.8 }).linear([0.86, 0.79, 0.77], [-36, -36, -35]).webp({ quality: 82 }).toBuffer(), graniteN = await sharp(path.resolve(out, '../textures/granite/normal.webp')).toBuffer();
for (const [name, seed, size, power] of [['a', 3, [1.25, 0.95, 1], 3.2], ['b', 11, [1, 1.15, 0.9], 2.5], ['c', 27, [1.6, 0.7, 1.05], 3.6]]) await write(`granite-round-${name}`, [{ mesh: boulder(seed, size, power), material: 'granite', color: granite, normal: graniteN, rough: 0.8 }]);
const green = [[74, 84, 40], [96, 116, 52], [134, 150, 78]], straw = [[120, 100, 62], [176, 152, 98], [196, 174, 122]];
await write('reed', [{ mesh: reed(4), material: 'reed', color: await rampTexture([green, straw, [[150, 132, 78], [128, 138, 68], [118, 134, 64]], [[122, 92, 74], [158, 130, 108], [186, 164, 140]]]), cut: true, rough: 0.6 }]);
await write('reed-far', [{ mesh: reedFar(9), material: 'reed', color: await rampTexture([[[74, 78, 48], [98, 106, 64], [136, 142, 92]], straw, straw, straw]), cut: true, rough: 0.6 }]);
await write('papyrus', [{ mesh: papyrus(6), material: 'papyrus', color: await rampTexture([[[88, 118, 42], [106, 136, 54], [150, 160, 84]], [[140, 120, 60], [172, 148, 84], [186, 160, 100]], [[70, 88, 36], [78, 106, 42], [92, 124, 48]], green]), cut: true, rough: 0.55 }]);
