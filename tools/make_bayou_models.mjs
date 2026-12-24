#!/usr/bin/env node
/**
 * Build the trees, water plants, animals and the fishing camp of a Louisiana cypress swamp in November.
 *   NODE_USE_ENV_PROXY=1 node tools/make_bayou_models.mjs [name ...]   ->   public/assets/models/<name>.glb
 * Bald cypress in autumn red with Spanish moss, water tupelo, water oak, cypress knees, dwarf palmetto, water hyacinth, lily pads and dry lotus.
 * Shapes, leaves and skins are made here. The bark is metasequoia_bark, from the closest relative of the cypress. The camp uses
 * wood_planks_grey, weathered_brown_planks and rusty_corrugated_iron. All four are CC0, from https://polyhaven.com
 */
import { access, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { meshopt, weld } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';

const root = path.resolve(import.meta.dirname, '..'), out = path.join(root, 'public/assets/models'), cache = path.join(root, '.cache/polyhaven');
const TAU = Math.PI * 2, GOLDEN = 2.39996;
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const lerp = (a, b, t) => a + (b - a) * t, clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); };
const mix3 = (a, b, t) => a.map((v, i) => lerp(v, b[i], t)), rgb = (c, k = 1) => `rgb(${c.map((v) => Math.round(clamp(v * k, 0, 255)))})`;
/** A direction across `d`, as level as possible. */
const across = (d) => norm(cross(d, Math.abs(d[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0]));

/** Collects triangles. */
class Mesh {
  p = []; n = []; t = []; i = [];
  /** A strip of quads: rows of points that all have the same length. */
  grid(rows, uvs) {
    const b = this.p.length / 3, w = rows[0].length, nor = rows.map((r) => r.map(() => [0, 0, 0]));
    const at = (k) => [Math.floor(k / w), k % w];
    const face = (a, c, d) => {
      const [A, C, D] = [a, c, d].map((k) => rows[at(k)[0]][at(k)[1]]), m = cross(add(C, A, -1), add(D, A, -1));
      for (const k of [a, c, d]) { const s = nor[at(k)[0]][at(k)[1]]; m.forEach((x, j) => { s[j] += x; }); }
      this.i.push(b + a, b + c, b + d);
    };
    for (let r = 0; r + 1 < rows.length; r++) for (let c = 0; c + 1 < w; c++) { const a = r * w + c; face(a, a + w, a + 1); face(a + 1, a + w, a + w + 1); }
    rows.forEach((r, j) => r.forEach((q, c) => { this.p.push(...q); this.n.push(...norm(nor[j][c])); this.t.push(...uvs[j][c]); }));
  }
  /** A round limb through `pts` with the radii `rad`. The bark repeats every `tile` metres. */
  tube(pts, rad, sides, tile = 1, shape = () => 1, wrap = Math.max(1, Math.round((TAU * rad[0]) / tile)), s = 0) {
    const rows = [], uvs = [];
    let a = across(norm(add(pts[1], pts[0], -1)));
    pts.forEach((c, k) => {
      const d = norm(add(pts[Math.min(k + 1, pts.length - 1)], pts[Math.max(k - 1, 0)], -1)), b = norm(cross(d, a)); a = norm(cross(b, d));
      if (k) s += Math.hypot(...add(c, pts[k - 1], -1));
      // Counter-clockwise seen from outside, so that the bark faces out.
      rows.push(Array.from({ length: sides + 1 }, (_, i) => { const e = -((i % sides) / sides) * TAU, r = rad[k] * shape(e, k); return add(add(c, a, Math.cos(e) * r), b, Math.sin(e) * r); }));
      uvs.push(Array.from({ length: sides + 1 }, (_, i) => [(i / sides) * wrap, -s / tile]));
    });
    this.grid(rows, uvs);
    const seam = this.p.length / 3 - rows.length * (sides + 1); // both ends of a ring share a normal
    for (let k = 0; k < rows.length; k++) { const i = (seam + k * (sides + 1)) * 3, j = i + sides * 3, m = norm([0, 1, 2].map((c) => this.n[i + c] + this.n[j + c])); m.forEach((v, c) => { this.n[i + c] = this.n[j + c] = v; }); }
    return s;
  }
  /** A flat picture from `c` along `d`. `cell` is its place in the atlas: u0, v0 (root), u1, v1 (tip). `bend` curls the tip down. */
  card(c, d, side, length, width, cell, bend = 0, seg = 2) {
    const n = cross(side, d), rows = [], uvs = [];
    for (let k = 0; k <= seg; k++) { const t = k / seg, m = add(add(c, d, length * t), n, -bend * length * t * t); rows.push([add(m, side, -width / 2), add(m, side, width / 2)]); uvs.push([[cell[0], lerp(cell[1], cell[3], t)], [cell[2], lerp(cell[1], cell[3], t)]]); }
    this.grid(rows, uvs);
  }
}

async function write(name, parts) {
  await MeshoptEncoder.ready;
  const doc = new Document(), buf = doc.createBuffer(), mesh = doc.createMesh(name);
  for (const { mesh: m, material, color, normal, cut, rough } of parts) {
    if (!m.i.length) continue;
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
  const bin = await new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder }).writeBinary(doc);
  await writeFile(path.join(out, `${name}.glb`), bin);
  console.log(name, parts.reduce((s, q) => s + q.mesh.i.length / 3, 0), 'triangles', (bin.length / 1e6).toFixed(2), 'MB');
}

// ---- Pictures -------------------------------------------------------------------------------------------------------

async function polyhaven(id, map) {
  const file = path.join(cache, `${id}_${map}_1k.jpg`);
  try { await access(file); } catch {
    const headers = { 'User-Agent': 'fishing-game-asset-tool' }, info = await (await fetch(`https://api.polyhaven.com/files/${id}`, { headers })).json();
    const r = await fetch(info[map]['1k'].jpg.url, { headers });
    if (!r.ok) throw new Error(`${r.status} ${id}`);
    await mkdir(cache, { recursive: true }); await writeFile(file, Buffer.from(await r.arrayBuffer()));
  }
  return file;
}
/** Old cypress bark weathers to grey, with the red of the fresh bark in the furrows. */
const bark = async (sat, light) => [
  await sharp(await polyhaven('metasequoia_bark', 'Diffuse')).resize(512, 512).modulate({ saturation: sat, brightness: light }).webp({ quality: 80 }).toBuffer(),
  await sharp(await polyhaven('metasequoia_bark', 'nor_gl')).resize(512, 512).webp({ quality: 84 }).toBuffer(),
];
/** Draw an SVG with holes. `fill(x, y)` is the colour of the empty part, so that no dark rim shows in the distance. */
async function leaves(w, h, shapes, fill, quality = 84) {
  const { data } = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${shapes.join('')}</svg>`)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const k = (y * w + x) * 4; if (data[k + 3] < 8) { const c = fill(x, y); data[k] = c[0]; data[k + 1] = c[1]; data[k + 2] = c[2]; } }
  return sharp(data, { raw: { width: w, height: h, channels: 4 } }).webp({ quality, alphaQuality: 90 }).toBuffer();
}

/** One flat spray: a few long twigs with gaps between them, each with a row of fine needles on both sides, like a feather. */
function spray(g, r, x0, y0, size, tones, density) {
  const wood = [], feather = (x, y, a, len) => {
    const n = Math.round(len / 4.4), bend = (r() - 0.5) * 0.8, tone = mix3(tones[0], tones[1], r()), light = 0.78 + 0.4 * r();
    let px = x, py = y, b = a, d = `M${x} ${y}`;
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      b += bend / n; px += (Math.cos(b) * len) / n; py += (Math.sin(b) * len) / n; d += `L${px} ${py}`;
      if (r() > density) continue;
      const l = (9 + 8 * Math.sin(Math.PI * Math.min(t * 0.88 + 0.12, 1))) * (0.8 + 0.4 * r()), c = mix3(tone, r() < 0.12 ? tones[2] : tones[0], 0.4 * r());
      for (const s of [1, -1]) { const e = b + s * (1.15 - 0.4 * t) + (r() - 0.5) * 0.2; g.push(`<path d="M${px} ${py}l${Math.cos(e) * l} ${Math.sin(e) * l}" stroke="${rgb(c, light * (0.9 + 0.2 * r()))}" stroke-width="2.7" stroke-linecap="round"/>`); }
    }
    wood.push(`<path d="${d}" stroke="${rgb([112, 80, 54])}" stroke-width="2" fill="none"/>`);
  };
  const branch = (x, y, a, len, n, order) => {
    let px = x, py = y, b = a, d = `M${x} ${y}`; const bend = (r() - 0.5) * 0.7;
    for (let i = 1; i <= n; i++) {
      const t = i / n, s = i % 2 ? 1 : -1;
      b += bend / n; px += (Math.cos(b) * len) / n; py += (Math.sin(b) * len) / n; d += `L${px} ${py}`;
      if (order && i > 1) branch(px, py, b + s * (0.8 - 0.25 * t) + (r() - 0.5) * 0.3, len * lerp(0.62, 0.3, t) * (0.75 + 0.4 * r()), 5, 0);
      else feather(px, py, b + s * (0.95 - 0.4 * t) + (r() - 0.5) * 0.4, len * (order ? 0.24 : lerp(0.5, 0.3, t)) * (0.7 + 0.6 * r()));
    }
    feather(px, py, b, len * 0.26);
    wood.push(`<path d="${d}" stroke="${rgb([100, 74, 54])}" stroke-width="${order ? 5 : 2.6}" fill="none"/>`);
  };
  branch(x0 + size / 2, y0 + size - 3, -Math.PI / 2, size * 0.68, 8, 1);
  g.unshift(...wood);
}
/** A curtain of Spanish moss: tufts of thin curling strands that hang from the top edge and end at different heights. */
function moss(g, r, x0, y0, w, h) {
  for (let q = 0; q < 13; q++) {
    const mid = q ? r() : 0.5, cx = w * lerp(0.16, 0.84, mid), reach = h * (q ? 0.3 + 0.62 * Math.pow(1 - Math.abs(mid - 0.5) * 1.7, 0.7) * r() : 0.95), wide = w * (0.05 + 0.07 * r()), sway = (r() - 0.5) * w * 0.1;
    for (let i = 0; i < 17; i++) {
      const o = (r() + r() - 1) * wide, len = reach * (0.45 + 0.55 * r()), tone = mix3([118, 116, 90], [188, 182, 152], r()), n = Math.ceil(len / 13), at = (t) => clamp(cx + o * (1 + 0.5 * Math.sin(t * 5 + i)) * (1 - 0.72 * t) + sway * t, 6, w - 6) + x0;
      let d = `M${at(0)} ${y0}`;
      for (let k = 1; k <= n; k++) { const t = k / n; d += `Q${at(t) + (r() - 0.5) * 17} ${y0 + len * (t - 0.5 / n)} ${at(t) + (r() - 0.5) * 5} ${y0 + len * t}`; }
      g.push(`<path d="${d}" stroke="${rgb(tone)}" stroke-width="${1.5 + r() * 1.3}" fill="none" stroke-linecap="round"/>`);
      for (let k = 0; k < 7; k++) { const t = r(), s = r() < 0.5 ? 1 : -1, l = 7 + r() * 10; g.push(`<path d="M${at(t)} ${y0 + len * t}q${s * l} ${l * 0.2} ${s * l * 0.7} ${l}" stroke="${rgb(tone, 1.05)}" stroke-width="1.5" fill="none"/>`); }
    }
  }
}
/** Oval leaves on a twig: what is left on a tupelo in November, yellow, red and green. */
function broadleaf(g, r, x0, y0, w, h, n, tones) {
  const twigs = [[w / 2, h - 3, -1.57, h * 0.8]];
  for (let i = 1; i < 6; i++) { const t = 0.2 + i * 0.12, s = i % 2 ? 1 : -1; twigs.push([w / 2, h - 3 - h * 0.8 * t, -1.57 + s * 0.85, w * 0.42 * (1.1 - t * 0.5)]); }
  for (const [x, y, a, l] of twigs) g.push(`<path d="M${x0 + x} ${y0 + y}l${Math.cos(a) * l} ${Math.sin(a) * l}" stroke="${rgb([92, 82, 68])}" stroke-width="3.5"/>`);
  for (let i = 0; i < n; i++) {
    const [x, y, a, l] = twigs[Math.floor(r() * twigs.length)], t = 0.15 + 0.85 * r(), b = a + (r() < 0.5 ? 1 : -1) * (0.4 + r() * 0.8), L = w * (0.13 + 0.07 * r()), W = L * 0.42, c = mix3(tones[Math.floor(r() * tones.length)], tones[0], r() * 0.4);
    const px = x0 + clamp(x + Math.cos(a) * l * t + Math.cos(b) * L * 0.6, L, w - L), py = y0 + clamp(y + Math.sin(a) * l * t + Math.sin(b) * L * 0.6, L, h - L), deg = (b * 180) / Math.PI;
    g.push(`<g transform="translate(${px} ${py}) rotate(${deg})"><path d="M${-L / 2} 0Q0 ${-W} ${L / 2} 0Q0 ${W} ${-L / 2} 0Z" fill="${rgb(c, 0.8 + 0.4 * r())}"/><path d="M${-L / 2} 0H${L / 2}" stroke="${rgb(c, 1.3)}" stroke-width="1.6"/></g>`);
  }
}
const A = 1024, H2 = A / 2;
/** Two sprays above; below, two curtains of moss and a twig of broad leaves. */
const CELL = { spray: [[0.004, 0.496, 0.496, 0.004], [0.504, 0.496, 0.996, 0.004]], moss: [[0.004, 0.504, 0.246, 0.996], [0.254, 0.504, 0.496, 0.996]], leaf: [[0.504, 0.996, 0.996, 0.504]] };
async function atlas(leaf) {
  const g1 = [], g2 = [], g3 = [], r = rng(11), RUST = [[112, 66, 42], [168, 108, 66], [142, 124, 66]];
  spray(g1, r, 0, 0, H2, RUST, 0.97); spray(g2, r, H2, 0, H2, [[126, 78, 48], [178, 126, 80], [114, 108, 60]], 0.8);
  moss(g3, r, 0, H2, H2 / 2, H2); moss(g3, r, H2 / 2, H2, H2 / 2, H2);
  broadleaf(g3, r, H2, H2, H2, H2, 62, leaf);
  return leaves(A, A, [...g1, ...g2, ...g3], (x, y) => (y < H2 ? [138, 86, 54] : x < H2 ? [153, 149, 121] : leaf[0]));
}

// ---- Trees ----------------------------------------------------------------------------------------------------------

/**
 * `reach(t)` is the length of a limb that starts at height t of the crown (0..1), `rise(t)` its angle above the horizon.
 * The foot of the trunk swells in deep folds, as it does wherever these trees stand in water.
 */
function tree(seed, o) {
  const r = rng(seed), wood = new Mesh(), leaf = new Mesh(), { height: H, girth: R, swell = 1.5, folds = 0.24, from, limbs, reach, rise, sprays = 0, broad = 0, hang = 0, size = 1.5 } = o;
  const turn = r() * TAU, lean = (o.lean ?? 0.03) * H, wob = [r() * TAU, r() * TAU], top = o.broken ? H * 0.97 : H;
  const axis = (h) => { const t = h / H; return [Math.cos(turn) * lean * t * t + Math.sin(h * 0.42 + wob[0]) * 0.012 * h, h, Math.sin(turn) * lean * t * t + Math.sin(h * 0.36 + wob[1]) * 0.012 * h]; };
  const girth = (h) => R * (1 - 0.9 * Math.pow(clamp(h / H), 1.25) * (o.broken ? 0.55 : 1)) * (1 + swell * Math.exp(-Math.max(h, 0) / (o.spread ?? 1.05)) + 0.28 * Math.exp(-h / 3.2));
  const lobes = Array.from({ length: 2 }, (_, i) => [5 + i * 3 + Math.floor(r() * 2), r() * TAU, [0.65, 0.4][i]]);
  const fluted = (e, h) => 1 + folds * Math.exp(-Math.max(h, 0) / 1.7) * lobes.reduce((s, [n, ph, a]) => s + a * Math.sin(e * n + ph + h * 0.12), 0);
  const low = [-0.9, -0.3, 0, 0.35, 0.75, 1.2, 1.8, 2.6, 3.8, 3.95], high = Array.from({ length: Math.round(H / 1.9) }, (_, i, a = Math.round(H / 1.9)) => lerp(3.8, top, i / (a - 1)));
  const wrap = Math.max(1, Math.round((TAU * girth(1.6)) / 1.1)), up = wood.tube(low.map(axis), low.map(girth), o.sides ?? 30, 1.1, (e, k) => fluted(e, low[k]) * (low[k] > 3.9 ? 0.9 : 1), wrap);
  wood.tube(high.map(axis), high.map(girth), 11, 1.1, (e, k) => (k ? 1 : fluted(e, 3.8)), wrap, up - 0.15);
  if (o.broken) for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU, w = girth(top) * 0.85, c = add(axis(top), [Math.cos(a) * w * 0.7, -0.3, Math.sin(a) * w * 0.7]); wood.tube([c, add(c, [Math.cos(a) * 0.05, 0.7 + r() * 0.9, Math.sin(a) * 0.05])], [w * 0.5, 0.01], 4, 1.1); }

  const foliage = (c, d, k = 1) => {
    const roll = (r() - 0.5) * (r() < 0.45 ? 2.8 : 1.1), s0 = across(d), u = cross(s0, d), side = add(s0.map((v) => v * Math.cos(roll)), u, Math.sin(roll)), L = size * k * (0.75 + 0.5 * r());
    if (sprays) leaf.card(c, d, side, L, L * 0.95, CELL.spray[r() < 0.55 ? 0 : 1], 0.16 + 0.2 * r(), r() < 0.35 ? 2 : 1);
    if (broad && r() < broad) leaf.card(c, d, side, L * 0.8, L * 0.8, CELL.leaf[0], 0.2, 1);
  };
  const curtain = (c, k) => { const a = r() * TAU, L = (0.7 + 2.3 * r() * r()) * k; leaf.card(c, [0, -1, 0], [Math.cos(a), 0, Math.sin(a)], L, Math.min(0.9, 0.3 + L * 0.3), CELL.moss[r() < 0.5 ? 0 : 1], 0, 1); if (L > 0.9) leaf.card(c, [0, -1, 0], [-Math.sin(a), 0, Math.cos(a)], L * 0.8, 0.42, CELL.moss[0], 0, 1); };
  for (let i = 0; i < limbs; i++) {
    const t = (i + r() * 0.6) / limbs, h = lerp(from, top * 0.985, Math.pow(t, o.crowd ?? 0.85)), len = reach(t) * (0.75 + 0.5 * r());
    if (len < 0.3) continue;
    const a = i * GOLDEN + r() * 0.7, SEG = len > 2 ? 5 : 3, pts = [axis(h)], rad = [Math.min(girth(h) * 0.62, 0.035 + len * 0.028)];
    let d = norm([Math.cos(a), Math.tan(rise(t)), Math.sin(a)]);
    for (let k = 1; k <= SEG; k++) { d = norm(add(add(d, [(r() - 0.5) * 0.55, (r() - 0.45) * 0.3, (r() - 0.5) * 0.55]), [0, (o.lift ?? 0.05), 0])); pts.push(add(pts[k - 1], d, len / SEG)); rad.push(rad[0] * (1 - 0.86 * (k / SEG))); }
    wood.tube(pts, rad, 5, 0.7);
    const along = (u) => { const x = clamp(u) * SEG, k = Math.min(Math.floor(x), SEG - 1); return [add(pts[k].map((v) => v * (1 - x + k)), pts[k + 1], x - k), norm(add(pts[k + 1], pts[k], -1))]; };
    // Side twigs in alternation, longest in the middle of the limb.
    const twigs = o.dead ? 2 : Math.max(2, Math.round(len * (o.twigs ?? 2.1)));
    for (let k = 0; k < twigs; k++) {
      const u = 0.24 + 0.76 * ((k + r() * 0.7) / twigs), [c, f] = along(u), s = across(f), sg = k % 2 ? 1 : -1, l = (0.35 + 0.28 * len * Math.sin(Math.PI * clamp(u * 0.9))) * (0.7 + 0.6 * r());
      const e = norm(add(add(f, s, sg * (0.9 + 0.4 * r())), [0, 0.12 + 0.35 * (r() - 0.35), 0])), m = add(c, e, l * 0.55), tip = add(m, norm(add(e, [0, -0.08, 0])), l * 0.45);
      wood.tube([c, m, tip], [0.018 + 0.006 * len, 0.013, 0.005], 3, 0.5);
      if (!o.dead) { foliage(m, norm(add(e, s, sg * 0.4))); foliage(add(m, e, l * 0.2), e, 0.9); foliage(m, norm(add(e, f, 0.9)), 0.85); foliage(tip, norm(add(e, f, 0.3)), 0.8); foliage(add(c, e, l * 0.2), norm(add(f, s, -sg * 0.8)), 0.8); if (r() < 0.5) foliage(c, norm(add(d, [0, 0.9, 0])), 0.7); }
      if (r() < hang * 0.55) curtain(m, 0.8);
    }
    if (!o.dead) foliage(add(pts[SEG], d, -0.2), d);
    for (let k = 0; k < Math.ceil(len * 2.2); k++) if (r() < hang) curtain(along(0.12 + 0.88 * r())[0], 1);
  }
  if (sprays && !o.dead && !o.flat) for (let i = 0; i < 6; i++) foliage(axis(top - 0.2 - i * 0.12), norm([Math.cos(i * GOLDEN) * 0.6, 1, Math.sin(i * GOLDEN) * 0.6]), 0.7);
  return { wood, leaf };
}

/** Cypress knees: smooth wooden cones that rise from the roots, in groups of all sizes. */
function knees(seed) {
  const r = rng(seed), m = new Mesh();
  for (let i = 0; i < 9; i++) {
    const a = i * GOLDEN + r(), d = 0.12 + 0.95 * Math.sqrt(r()), h = lerp(0.95, 0.22, Math.pow(r(), 0.8)), w = 0.07 + h * 0.11, c = [Math.cos(a) * d, 0, Math.sin(a) * d], tilt = [(r() - 0.5) * 0.45, 1, (r() - 0.5) * 0.45], ph = r() * TAU;
    const T = [-0.35, 0, 0.3, 0.6, 0.84, 0.96, 1.0];
    m.tube(T.map((t) => add(c, tilt, h * t)), T.map((t) => w * (t < 0 ? 2.1 : t > 0.99 ? 0.14 : lerp(1.6, 0.62, Math.pow(t, 0.55)) * (t > 0.9 ? 0.78 : 1))), 9, 0.9, (e, k) => 1 + 0.17 * Math.sin(e * 3 + ph) * (1 - k / 8) + 0.07 * Math.sin(e * 7 + ph * 2) + 0.06 * Math.sin(k * 2.3 + ph * 3 + e));
  }
  return m;
}

// ---- Small plants ---------------------------------------------------------------------------------------------------

/** Vertical colour ramps, one column per kind of part. */
async function ramps(columns) {
  const W = 16 * columns.length, H = 128, b = Buffer.alloc(W * H * 4, 255);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const c = columns[Math.floor(x / 16)], t = (1 - y / (H - 1)) * (c.length - 1), i = Math.min(Math.floor(t), c.length - 2), v = mix3(c[i], c[i + 1], t - i), k = (y * W + x) * 4, rib = 1 + 0.12 * Math.cos(((x % 16) / 16) * 12.57);
    v.forEach((q, j) => { b[k + j] = clamp(q * rib, 0, 255); });
  }
  return sharp(b, { raw: { width: W, height: H, channels: 4 } }).webp({ quality: 92 }).toBuffer();
}

/** Dwarf palmetto: folded fans on long stems, straight from the ground. */
async function palmetto() {
  const S = 512, r = rng(3), g = [], N = 34;
  for (let pass = 0; pass < 2; pass++) for (let i = 0; i < N; i++) {
    const a = -Math.PI / 2 + ((i + 0.5) / N - 0.5) * 4.1, L = S * 0.49 * (0.8 + 0.2 * Math.cos((i / N - 0.5) * 2.4)) * (0.92 + 0.12 * r()), w = 11, cx = S / 2, cy = S * 0.56, nx = -Math.sin(a) * w, ny = Math.cos(a) * w, m = 0.58, c = mix3([62, 84, 40], [104, 122, 58], r());
    const p = (t, k) => `${cx + Math.cos(a) * L * t + nx * k} ${cy + Math.sin(a) * L * t + ny * k}`;
    if (!pass) g.push(`<path d="M${p(0, 0)}L${p(m, 1.5)}L${p(m, -1.5)}Z" fill="${rgb(c, 0.75)}"/>`);
    else { g.push(`<path d="M${p(0, 0)}L${p(m, 1)}L${p(1, 0)}L${p(m, -1)}Z" fill="${rgb(c)}"/><path d="M${p(0, 0)}L${p(0.97, 0)}" stroke="${rgb(c, 1.35)}" stroke-width="1.6"/>`); if (r() < 0.3) g.push(`<path d="M${p(0.82, 0.3)}L${p(1, 0)}L${p(0.82, -0.3)}Z" fill="rgb(168,140,86)"/>`); }
  }
  g.push(`<rect x="0" y="${S - 12}" width="12" height="12" fill="rgb(98,112,58)"/>`);
  const m = new Mesh();
  for (let i = 0; i < 11; i++) {
    const a = i * GOLDEN + r() * 0.5, up = lerp(1.3, 0.55, i / 11), l = 0.45 + 0.4 * r(), d = [Math.cos(a) * Math.cos(up), Math.sin(up), Math.sin(a) * Math.cos(up)], s = across(d), n = cross(s, d), c = [Math.cos(a) * 0.05, -0.05, Math.sin(a) * 0.05], e = add(c, d, l), R = 0.36 + 0.16 * r(), f = norm(add(d, n, 0.45 * (r() - 0.7)));
    const nn = cross(s, f), P = (u, v) => add(add(add(e, s, u * R), f, (v + 0.12) * R), nn, -0.32 * Math.abs(u) * R - 0.14 * v * v * R);
    m.grid([[add(c, s, -0.008), add(c, s, 0.008)], [add(e, s, -0.006), add(e, s, 0.006)]], [[[0.005, 0.99], [0.018, 0.99]], [[0.005, 0.985], [0.018, 0.985]]]);
    m.grid([-0.88, 0, 1].map((v) => [-1, -0.5, 0, 0.5, 1].map((u) => P(u, v))), [-0.88, 0, 1].map((v) => [-1, -0.5, 0, 0.5, 1].map((u) => [0.5 + u * 0.495, 0.56 - v * 0.495])));
  }
  return write('palmetto', [{ mesh: m, material: 'fans', color: await leaves(S, S, g, () => [84, 104, 50]), cut: true, rough: 0.5 }]);
}

/** Water hyacinth: a raft of glossy round leaves on swollen stems, frost-burnt at some edges, with a last few flowers. */
/** `far` is for the mats in the distance: fewer, larger leaves without stems. */
async function hyacinth(name, seed, leavesN, R, far = false) {
  const r = rng(seed), m = new Mesh(), C = 4;
  for (let i = 0; i < leavesN; i++) {
    const a = i * GOLDEN, d = Math.sqrt((i + 0.5) / leavesN) * R * (0.9 + 0.2 * r()), edge = d / R, out = a + (r() - 0.5) * 2.6, tilt = 0.25 + 0.7 * edge * r() + 0.15, l = lerp(0.2, 0.09, edge) * (0.7 + 0.7 * r()), col = r() < 0.16 ? 1 : 0;
    const dir = norm([Math.cos(out) * Math.sin(tilt), Math.cos(tilt), Math.sin(out) * Math.sin(tilt)]), s = across(dir), b = [Math.cos(a) * d, -0.02, Math.sin(a) * d], t = add(b, dir, l), w = (0.045 + 0.03 * r()) * (far ? 1.35 : 1), f = norm(add(dir, [Math.cos(out), 0, Math.sin(out)], 0.7)), n = cross(s, f);
    if (!far) m.grid([[add(b, s, -0.011), add(b, s, 0.011)], [add(t, s, -0.005), add(t, s, 0.005)]], [0.02, 0.35].map((v) => [[(col + 0.1) / C, 1 - v], [(col + 0.9) / C, 1 - v]]));
    const rows = far ? [[0, 0.55], [0.8, 1.04], [1.65, 0.45]] : [[0, 0.3], [0.45, 0.95], [1.1, 1], [1.72, 0.3]], cols = far ? [-1, 1] : [-1, 0, 1];
    m.grid(rows.map(([v, u]) => cols.map((k) => add(add(add(t, f, v * w), s, k * u * w), n, (Math.abs(k) * 0.28 * u + 0.05 * v * v) * w))), rows.map(([v]) => cols.map((k) => [(col + 0.5 + 0.4 * k) / C, 1 - (0.4 + 0.59 * (v / 1.75))])));
  }
  for (let i = 0; i < Math.round(leavesN / 45); i++) {
    const a = r() * TAU, d = r() * R * 0.7, b = [Math.cos(a) * d, 0, Math.sin(a) * d], h = 0.24 + 0.08 * r();
    m.grid([[add(b, [-0.005, 0, 0]), add(b, [0.005, 0, 0])], [add(b, [-0.004, h, 0]), add(b, [0.004, h, 0])]], [[[0.02, 0.9], [0.2, 0.9]], [[0.02, 0.6], [0.2, 0.6]]]);
    for (let k = 0; k < 11; k += far ? 3 : 1) { const e = k * GOLDEN, c = add(b, [0, h - 0.09 + k * 0.009, 0]), f = norm([Math.cos(e), 0.35, Math.sin(e)]), s = across(f); m.grid([[add(c, s, -0.004), add(c, s, 0.004)], [add(add(c, f, 0.028), s, -0.022), add(add(c, f, 0.028), s, 0.022)], [add(add(c, f, 0.046), s, -0.007), add(add(c, f, 0.046), s, 0.007)]], [0.1, 0.6, 0.95].map((v) => [[2.1 / C, 1 - v], [2.9 / C, 1 - v]])); }
  }
  return write(name, [{ mesh: m, material: 'hyacinth', cut: true, rough: 0.75, color: await ramps([[[96, 112, 58], [104, 128, 56], [70, 108, 38], [92, 132, 48], [116, 146, 58]], [[108, 112, 60], [112, 120, 54], [98, 112, 42], [150, 128, 60], [122, 84, 46]], [[120, 96, 160], [168, 148, 206], [190, 176, 222]], [[90, 80, 60], [120, 110, 80]]]) }]);
}

/** Leaves of the fragrant water lily, some of them yellow and torn at the end of the season. */
async function lilies() {
  const S = 512, C = S / 2, r = rng(9), g = [], tones = [[[74, 96, 44], [96, 116, 56]], [[104, 112, 48], [142, 128, 58]], [[120, 84, 50], [150, 108, 62]], [[66, 84, 46], [88, 100, 56]]];
  tones.forEach(([a, b], q) => {
    const cx = (q % 2) * C + C / 2, cy = Math.floor(q / 2) * C + C / 2, R = C * 0.47, N = 40, notch = 0.16;
    const pts = Array.from({ length: N + 1 }, (_, i) => { const e = notch + (i / N) * (TAU - 2 * notch), k = R * (0.96 + 0.04 * Math.sin(e * 5 + q) - (q === 2 && r() < 0.2 ? 0.16 * r() : 0)); return [cx + Math.cos(e) * k, cy + Math.sin(e) * k]; });
    g.push(`<path d="M${cx} ${cy}${pts.map((p) => `L${p[0]} ${p[1]}`).join('')}Z" fill="${rgb(a)}"/>`);
    for (let i = 0; i < 60; i++) { const e = notch + r() * (TAU - 2 * notch), k = R * Math.sqrt(r()) * 0.86; g.push(`<circle cx="${cx + Math.cos(e) * k}" cy="${cy + Math.sin(e) * k}" r="${4 + r() * 13}" fill="${rgb(mix3(a, b, r()))}" opacity=".35"/>`); }
    for (let i = 0; i < 15; i++) { const e = notch + ((i + 0.5) / 15) * (TAU - 2 * notch); g.push(`<path d="M${cx} ${cy}L${cx + Math.cos(e) * R * 0.88} ${cy + Math.sin(e) * R * 0.88}" stroke="${rgb(b, 1.12)}" stroke-width="2" opacity=".6"/>`); }
  });
  const m = new Mesh(), placed = [];
  for (let i = 0; i < 150 && placed.length < 22; i++) {
    const a = r() * TAU, d = Math.sqrt(r()) * 0.95, R = 0.09 + 0.085 * r(), x = Math.cos(a) * d, z = Math.sin(a) * d;
    if (placed.some((p) => Math.hypot(p[0] - x, p[1] - z) < (p[2] + R) * 0.86)) continue;
    placed.push([x, z, R]);
    const q = [0, 0, 3, 3, 1, 0, 2][Math.floor(r() * 7)], u = (q % 2) * 0.5 + 0.25, v = Math.floor(q / 2) * 0.5 + 0.25, e = r() * TAU, y = 0.006 + 0.003 * (i % 3), curl = r() < 0.3 ? 0.035 * r() : 0.004;
    const at = (k, l) => [x + (Math.cos(e) * k - Math.sin(e) * l) * R, y + curl * Math.max(0, k) ** 2, z + (Math.sin(e) * k + Math.cos(e) * l) * R];
    m.grid([-1, 0, 1].map((l) => [-1, 0, 1].map((k) => at(k, l))), [-1, 0, 1].map((l) => [-1, 0, 1].map((k) => [u + k * 0.245, v + l * 0.245])));
  }
  return write('lily-pads', [{ mesh: m, material: 'pads', cut: true, rough: 0.55, color: await leaves(S, S, g, () => [92, 104, 50]) }]);
}

/** Maidencane that has turned gold: a tuft of thin stems with long arching blades. */
async function marshgrass() {
  const r = rng(19), m = new Mesh(), C = 3;
  const blade = (from, dir, len, w, bend, col, seg) => {
    const s = norm([-dir[2] + (r() - 0.5) * 0.8, 0, dir[0] + (r() - 0.5) * 0.8]), rows = [], uv = []; let c = from, d = norm(dir);
    for (let k = 0; k <= seg; k++) { const t = k / seg, ww = w * Math.min(1, 0.6 + t * 2) * (1 - 0.95 * t ** 2.4); rows.push([add(c, s, -ww), add(c, s, ww)]); uv.push([[(col + 0.12) / C, 1 - t * 0.98], [(col + 0.88) / C, 1 - t * 0.98]]); c = add(c, d, len / seg); d = norm(add(d, [0, -bend / seg, 0])); }
    m.grid(rows, uv);
  };
  for (let i = 0; i < 18; i++) {
    const a = r() * TAU, d = Math.sqrt(r()) * 0.36, h = 0.7 + 0.75 * r(), b = [Math.cos(a) * d, -0.45, Math.sin(a) * d], lean = [Math.cos(a) * d * 0.5 + (r() - 0.5) * 0.25, 1, Math.sin(a) * d * 0.5 + (r() - 0.5) * 0.25];
    blade(b, lean, h + 0.45, 0.004, 0.1, 2, 3);
    for (let k = 0; k < 5; k++) { const t = 0.2 + 0.75 * ((k + r() * 0.6) / 5), e = i * 1.3 + k * 2.6 + r(); blade(add(b, lean, 0.45 + h * t), [Math.cos(e) * 0.55, 1, Math.sin(e) * 0.55], 0.32 + 0.34 * r(), 0.0065 + 0.003 * r(), 1.5 + 0.9 * r(), r() < 0.3 ? 1 : 0, 4); }
  }
  return write('marsh-grass', [{ mesh: m, material: 'grass', cut: true, rough: 0.85, color: await ramps([[[122, 104, 58], [166, 140, 82], [186, 162, 108]], [[84, 92, 44], [122, 118, 58], [160, 140, 82]], [[96, 86, 48], [140, 120, 70], [172, 148, 96]]]) }]);
}

/** American lotus after the summer: bent dry stalks with seed pods and withered leaves, standing in the water. */
async function lotus() {
  const r = rng(14), m = new Mesh(), C = 3, uv = (c, v) => [[(c + 0.15) / C, 1 - v], [(c + 0.85) / C, 1 - v]];
  for (let i = 0; i < 13; i++) {
    const a = r() * TAU, d = Math.sqrt(r()) * 0.8, h = 0.45 + 0.6 * r(), e = r() * TAU, bent = r() < 0.55, b = [Math.cos(a) * d, -0.9, Math.sin(a) * d], lean = [Math.cos(e) * 0.12, 1, Math.sin(e) * 0.12];
    const k = add(b, lean, 0.9 + h), pts = [b, add(b, lean, 0.9), k];
    if (bent) pts.push(add(k, [Math.cos(e) * 0.08, 0.02, Math.sin(e) * 0.08]), add(k, [Math.cos(e) * 0.16, -0.12 - 0.14 * r(), Math.sin(e) * 0.16]));
    const end = pts.at(-1), dir = norm(add(end, pts.at(-2), -1)), s = across(dir), n = cross(s, dir);
    m.tube(pts, pts.map(() => 0.0055), 4, 1);
    for (let q = m.t.length - pts.length * 10; q < m.t.length; q += 2) { m.t[q] = 0.12; m.t[q + 1] = 0.5; }
    if (r() < 0.6) { // a pod like the rose of a watering can
      const ring = (l, w) => Array.from({ length: 9 }, (_, q) => { const f = -(q / 8) * TAU; return add(add(add(end, dir, l), s, Math.cos(f) * w), n, Math.sin(f) * w); });
      m.grid([ring(0, 0.006), ring(0.03, 0.026), ring(0.058, 0.042), ring(0.062, 0.036), ring(0.06, 0.001)], [0.1, 0.4, 0.6, 0.8, 0.95].map((v) => Array.from({ length: 9 }, (_, q) => [(1.1 + 0.8 * (q / 8)) / C, 1 - v])));
    } else for (let q = 0; q < 7; q++) { const f = (q / 7) * TAU, o = [Math.cos(f), 0, Math.sin(f)], w = [-o[2], 0, o[0]], L = 0.13 + 0.09 * r(); m.grid([0, 0.4, 1].map((t) => { const c = add(add(end, o, 0.1 * Math.sin(t * 2.2)), [0, -L * t, 0]), ww = 0.05 * Math.sin(0.4 + t * 2.2); return [add(c, w, -ww), add(c, w, ww)]; }), [0.1, 0.5, 0.95].map((v) => uv(2, v))); }
  }
  return write('lotus-dry', [{ mesh: m, material: 'lotus', cut: true, rough: 0.8, color: await ramps([[[70, 56, 42], [112, 92, 66], [128, 108, 78]], [[96, 74, 52], [70, 52, 38], [48, 36, 28]], [[126, 98, 62], [150, 118, 78], [104, 78, 52]]]) }]);
}

// ---- The camp -------------------------------------------------------------------------------------------------------
// These models are built in the coordinates of the location, so that the dock fits the shore: see floor() in shape.ts.

/** A box. `uv(face, a, b, w, h)` places the picture: a and b run from 0 to 1 across the face, w and h are its size in metres. */
function box(m, size, at, uv, turn = 0, tip = 0) {
  const [X, Y, Z] = size.map((v) => v / 2), c = Math.cos(turn), s = Math.sin(turn), ct = Math.cos(tip), st = Math.sin(tip);
  const put = ([x, y, z]) => { const px = x * ct - y * st, py = x * st + y * ct; return [at[0] + px * c + z * s, at[1] + py, at[2] - px * s + z * c]; };
  const faces = [[[X, -Y, Z], [0, 0, -2 * Z], [0, 2 * Y, 0]], [[-X, -Y, -Z], [0, 0, 2 * Z], [0, 2 * Y, 0]], [[-X, Y, Z], [2 * X, 0, 0], [0, 0, -2 * Z]], [[-X, -Y, -Z], [2 * X, 0, 0], [0, 0, 2 * Z]], [[-X, -Y, Z], [2 * X, 0, 0], [0, 2 * Y, 0]], [[X, -Y, -Z], [-2 * X, 0, 0], [0, 2 * Y, 0]]];
  faces.forEach(([o, a, b], f) => { const w = Math.hypot(...a), h = Math.hypot(...b), q = (i, j) => put(add(add(o, a, i), b, j)); m.grid([[q(0, 1), q(1, 1)], [q(0, 0), q(1, 0)]], [[uv(f, 0, 1, w, h), uv(f, 1, 1, w, h)], [uv(f, 0, 0, w, h), uv(f, 1, 0, w, h)]]); });
}
/** One board from a picture of five boards that stand side by side. The grain follows the longer side of each face. */
const board = (r) => { const k = Math.floor(r() * 5), o = r(); return (_, a, b, w, h) => (w > h ? [(k + 0.06 + 0.88 * b) / 5, o + a * w * 0.6] : [(k + 0.06 + 0.88 * a) / 5, o + b * h * 0.6]); };
const SWATCH = { olive: [78, 84, 58], metal: [118, 121, 118], black: [30, 31, 32], red: [150, 42, 32], white: [212, 208, 196], rope: [158, 138, 102], glass: [26, 32, 34], trim: [156, 152, 136], blue: [58, 86, 104], rust: [86, 70, 54] }, NAMES = Object.keys(SWATCH);
const paint = (name) => () => [(NAMES.indexOf(name) + 0.5) / NAMES.length, 0.5];
const plain = (m, from, name) => { for (let i = from; i < m.t.length; i += 2) [m.t[i], m.t[i + 1]] = paint(name)(); };
async function swatches() { const b = Buffer.alloc(NAMES.length * 8 * 8 * 3); for (let y = 0; y < 8; y++) for (let x = 0; x < NAMES.length * 8; x++) SWATCH[NAMES[x >> 3]].forEach((v, k) => { b[(y * NAMES.length * 8 + x) * 3 + k] = v; }); return sharp(b, { raw: { width: NAMES.length * 8, height: 8, channels: 3 } }).webp({ quality: 95 }).toBuffer(); }
/** Woven wire for crab traps. */
const wire = () => leaves(128, 128, Array.from({ length: 5 }, (_, i) => `<path d="M${i * 32} 0V128M0 ${i * 32}H128" stroke="rgb(96,98,92)" stroke-width="7"/>`), () => [96, 98, 92]);
const planks = async (id, sat, light, size = 1024) => [await sharp(await polyhaven(id, 'Diffuse')).resize(size, size).modulate({ saturation: sat, brightness: light }).webp({ quality: 80 }).toBuffer(), await sharp(await polyhaven(id, 'nor_gl')).resize(size / 2, size / 2).webp({ quality: 84 }).toBuffer()];

const DECK = 0.55;
async function dock(poles) {
  const r = rng(6), wood = new Mesh(), pole = new Mesh(), small = new Mesh(), net = new Mesh();
  const deck = (x0, x1, z0, z1, lengthwise) => {
    const [a0, a1, b0, b1] = lengthwise ? [z0, z1, x0, x1] : [x0, x1, z0, z1];
    for (let a = a0; a < a1 - 0.05; a += 0.152) {
      const w = Math.min(0.14, a1 - a), L = b1 - b0 + 0.05 * (r() - 0.3), mid = (b0 + b1) / 2 + 0.03 * (r() - 0.5), y = DECK - 0.019 + 0.006 * (r() - 0.5), turn = 0.012 * (r() - 0.5);
      box(wood, lengthwise ? [L, 0.038, w] : [w, 0.038, L], lengthwise ? [mid, y, a + w / 2] : [a + w / 2, y, mid], board(r), turn);
    }
  };
  deck(8.4, 23.2, -0.5, 0.9, false); deck(4.9, 8.39, -2, 2.4, true);
  for (const z of [-0.35, 0.75]) box(wood, [15, 0.14, 0.05], [15.8, DECK - 0.11, z], board(r));
  for (const x of [5.1, 6.65, 8.2]) box(wood, [0.05, 0.14, 4.3], [x, DECK - 0.11, 0.2], board(r));
  const post = (x, z, top, w = 0.085) => { const lean = [(r() - 0.5) * 0.05, 1, (r() - 0.5) * 0.05], at = (y) => add([x, 0, z], lean, y); pole.tube([at(-3.2), at(0), at(top - 0.015), at(top), at(top)], [w * 1.1, w, w * 0.94, w * 0.85, 0.001], 10, 0.5); };
  for (let x = 10.6; x < 22; x += 2.55) for (const z of [-0.62, 1.02]) post(x, z, DECK + (r() < 0.35 ? 0.35 : 0.04) + 0.05 * r());
  for (const [x, z, t] of [[4.8, -2.1, 1.05], [4.8, 2.5, 0.72], [8.5, -2.1, 0.62], [8.5, 2.5, 1.12], [4.78, 0.2, 0.6]]) post(x, z, t, 0.1);
  // A rope around the corner post, down to the boat.
  const rope = (pts) => { const from = small.t.length; small.tube(pts, pts.map(() => 0.009), 5, 1); plain(small, from, 'rope'); };
  for (let k = 0; k < 3; k++) rope(Array.from({ length: 13 }, (_, i) => { const a = (i / 12) * TAU; return [8.5 + Math.cos(a) * 0.106, 0.86 + k * 0.02 + 0.01 * (i / 12), 2.5 + Math.sin(a) * 0.106]; }));
  rope(Array.from({ length: 9 }, (_, i) => { const t = i / 8; return [lerp(8.6, 9.35, t), 0.87 - 0.55 * t - 0.28 * Math.sin(Math.PI * t), lerp(2.52, 2.35, t)]; }));
  for (let k = 0; k < 4; k++) rope(Array.from({ length: 17 }, (_, i) => { const a = (i / 16) * TAU, w = 0.15 - 0.012 * k; return [8.02 + Math.cos(a) * w, DECK + 0.012 + 0.016 * k, 1.95 + Math.sin(a) * w]; }));
  // Two crab traps, an ice chest and a bucket.
  const trap = (x, y, z, turn) => { box(net, [0.6, 0.34, 0.6], [x, y + 0.17, z], (_, a, b, w, h) => [(a * w) / 0.16, (b * h) / 0.16], turn); const from = small.t.length; for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) small.tube([0, 0.34].map((h) => [x + (Math.cos(turn) * sx + Math.sin(turn) * sz) * 0.3, y + h, z + (-Math.sin(turn) * sx + Math.cos(turn) * sz) * 0.3]), [0.006, 0.006], 4); plain(small, from, 'metal'); };
  trap(7.95, DECK, -1.5, 0.2); trap(7.92, DECK + 0.345, -1.52, 0.5);
  box(small, [0.62, 0.32, 0.36], [5.45, DECK + 0.17, 1.98], paint('blue'), 0.12); box(small, [0.66, 0.07, 0.4], [5.45, DECK + 0.365, 1.98], paint('white'), 0.12);
  const from = small.t.length, ring = (y, w) => Array.from({ length: 19 }, (_, i) => { const a = -(i / 18) * TAU; return [6.15 + Math.cos(a) * w, DECK + y, 2.08 + Math.sin(a) * w]; }), rows = [ring(0, 0.001), ring(0, 0.12), ring(0.33, 0.145), ring(0.34, 0.152), ring(0.34, 0.138), ring(0.05, 0.12), ring(0.05, 0.001)];
  small.grid(rows, rows.map((q) => q.map(() => [0, 0]))); plain(small, from, 'white');
  const [c, n] = await planks('wood_planks_grey', 0.55, 1.25);
  return write('bayou-dock', [{ mesh: wood, material: 'boards', color: c, normal: n, rough: 0.9 }, { mesh: pole, material: 'poles', color: poles[0], normal: poles[1], rough: 0.95 }, { mesh: small, material: 'things', color: await swatches(), rough: 0.7 }, { mesh: net, material: 'wire', color: await wire(), cut: true, rough: 0.6 }]);
}

/** A cabin on stilts with a porch towards the bayou, the way people have built here since the floods of 1927. The origin is its middle. */
async function camp(poles) {
  const r = rng(12), wall = new Mesh(), wood = new Mesh(), pole = new Mesh(), tin = new Mesh(), small = new Mesh();
  const F = 1.35, W = 5, D = 6.4, H = 2.45, X0 = -W / 2, tile = (_, a, b, w, h) => [(a * w) / 1.7, (b * h) / 1.7];
  // Walls in panels around door and windows. `u` runs along the wall.
  const side = (at, turn, L, holes) => {
    const c = Math.cos(turn), s = Math.sin(turn), P = (u, y, out = 0) => [at[0] + c * u + s * out, F + y, at[1] - s * u + c * out];
    const xs = [-L / 2, ...holes.flatMap(([u, w]) => [u - w / 2, u + w / 2]), L / 2];
    const panel = (u0, u1, y0, y1) => wall.grid([[P(u0, y1), P(u1, y1)], [P(u0, y0), P(u1, y0)]], [[[u0 / 1.7, y1 / 1.7], [u1 / 1.7, y1 / 1.7]], [[u0 / 1.7, y0 / 1.7], [u1 / 1.7, y0 / 1.7]]]);
    for (let i = 0; i + 1 < xs.length; i += 2) panel(xs[i], xs[i + 1], 0, H);
    for (const [u, w, y0, y1] of holes) {
      if (y0 > 0.1) panel(u - w / 2, u + w / 2, 0, y0);
      panel(u - w / 2, u + w / 2, y1, H);
      const q = P(u, (y0 + y1) / 2, -0.05); box(small, [w, y1 - y0, 0.02], [q[0], q[1], q[2]], paint(y0 > 0.1 ? 'glass' : 'rust'), turn);
      const bar = (du, dy, bw, bh) => { const p = P(u + du, (y0 + y1) / 2 + dy, 0.015); box(small, [bw, bh, 0.05], p, paint('trim'), turn); };
      bar(-w / 2, 0, 0.09, y1 - y0 + 0.09); bar(w / 2, 0, 0.09, y1 - y0 + 0.09); bar(0, (y1 - y0) / 2, w + 0.09, 0.09); bar(0, -(y1 - y0) / 2, w + 0.16, 0.09); bar(0, 0, w, 0.035); if (y0 > 0.1) bar(0, 0, 0.035, y1 - y0);
    }
  };
  side([X0, 0], -Math.PI / 2, D, [[-1.9, 1, 0.85, 1.95], [0.2, 0.86, 0.02, 2.02], [2.1, 1, 0.85, 1.95]]);
  side([W / 2, 0], Math.PI / 2, D, [[0.8, 0.9, 0.95, 1.9]]);
  side([0, D / 2], 0, W, [[0, 1, 0.85, 1.95]]); side([0, -D / 2], Math.PI, W, [[-0.6, 0.8, 0.95, 1.9]]);
  for (const x of [X0, W / 2]) for (const z of [-D / 2, D / 2]) box(small, [0.12, H, 0.12], [x, F + H / 2, z], paint('trim'));
  // Floor, porch, stairs. The stairs lead down towards the dock.
  box(wood, [W, 0.2, D], [0, F - 0.1, 0], tile);
  const PX = X0 - 2.2; for (let x = PX; x < X0 - 0.02; x += 0.152) box(wood, [0.14, 0.038, D], [x + 0.07, F - 0.019, 0], board(r));
  for (const z of [-D / 2 + 0.03, D / 2 - 0.03]) box(wood, [2.2, 0.16, 0.05], [(PX + X0) / 2, F - 0.12, z], board(r));
  box(wood, [0.05, 0.16, D], [PX + 0.03, F - 0.12, 0], board(r));
  for (let i = 0; i < 6; i++) box(wood, [0.3, 0.04, 1.1], [PX - 0.16 - i * 0.29, F - 0.2 - i * 0.2, -1.6], board(r));
  for (const z of [-2.17, -1.03]) box(wood, [2.15, 0.2, 0.05], [PX - 0.92, F - 0.78, z], board(r), 0, 0.605);
  for (const x of [PX + 0.1, X0 + 0.1, 0, W / 2 - 0.1]) for (const z of [-D / 2 + 0.12, -D / 6, D / 6, D / 2 - 0.12]) pole.tube([[x, -1.6, z], [x, F - 0.2, z]], [0.13, 0.115], 10, 0.6);
  const posts = [-D / 2 + 0.1, -2.25, -0.95, 1.1, D / 2 - 0.1]; for (const z of posts) box(wood, [0.1, 2.15, 0.1], [PX + 0.08, F + 1.075, z], board(r));
  const rail = (a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz), t = -Math.atan2(dz, dx); for (const y of [0.42, 0.88]) box(wood, [L, 0.09, 0.035], [(a[0] + b[0]) / 2, F + y, (a[1] + b[1]) / 2], board(r), t); };
  rail([PX + 0.08, -D / 2 + 0.1], [PX + 0.08, -2.25]); rail([PX + 0.08, -0.95], [PX + 0.08, D / 2 - 0.1]); for (const z of [-D / 2 + 0.05, D / 2 - 0.05]) rail([PX + 0.1, z], [X0, z]);
  // Tin roof: a steep gable over the house and a flatter pitch over the porch.
  const R = F + H, ridge = R + 1.35, eave = 0.4, sheet = (a, b, c, d) => { const w = Math.hypot(...add(b, a, -1)), h = Math.hypot(...add(d, a, -1)), t = [[[0, h / 1.8], [w / 1.8, h / 1.8]], [[0, 0], [w / 1.8, 0]]]; tin.grid([[d, c], [a, b]], t); const down = (p) => add(p, [0, -0.03, 0]); tin.grid([[down(a), down(b)], [down(d), down(c)]], [t[1], t[0]]); };
  const z0 = -D / 2 - eave, z1 = D / 2 + eave;
  sheet([X0 - 0.1, R - 0.02, z0], [X0 - 0.1, R - 0.02, z1], [0, ridge, z1], [0, ridge, z0]); sheet([W / 2 + eave, R - 0.2, z1], [W / 2 + eave, R - 0.2, z0], [0, ridge, z0], [0, ridge, z1]); sheet([PX - 0.35, F + 2.1, z0], [PX - 0.35, F + 2.1, z1], [X0 - 0.05, R + 0.02, z1], [X0 - 0.05, R + 0.02, z0]);
  box(small, [0.2, 0.05, D + 2 * eave], [0, ridge + 0.02, 0], paint('metal'));
  for (const [z, s] of [[-D / 2, -1], [D / 2, 1]]) { const tri = [[X0, R, z], [W / 2, R, z], [0, ridge, z]]; if (s < 0) tri.reverse(); const u = (p) => [p[0] / 1.7, p[1] / 1.7]; wall.grid([[tri[2], tri[2]], [tri[0], tri[1]]], [[u(tri[2]), u(tri[2])], [u(tri[0]), u(tri[1])]]); }
  { const from = small.t.length; small.tube([[1.1, R + 0.4, 1.4], [1.1, ridge + 0.7, 1.4]], [0.09, 0.09], 10); small.tube([[1.1, ridge + 0.72, 1.4], [1.1, ridge + 0.86, 1.4]], [0.16, 0.02], 10); plain(small, from, 'metal'); }
  // A bench, a wash tub on the wall and a paddle.
  box(wood, [0.4, 0.045, 1.5], [X0 - 0.35, F + 0.45, 2.1], board(r)); for (const z of [1.5, 2.7]) box(wood, [0.34, 0.43, 0.05], [X0 - 0.35, F + 0.215, z], board(r));
  { const from = small.t.length, ring = (o, w) => Array.from({ length: 21 }, (_, i) => { const a = (i / 20) * TAU; return [X0 - o, F + 1.5 + Math.sin(a) * w, -0.75 + Math.cos(a) * w]; }), rows = [ring(0.05, 0.001), ring(0.05, 0.24), ring(0.17, 0.26), ring(0.18, 0.28), ring(0.02, 0.26)]; small.grid(rows, rows.map((q) => q.map(() => [0, 0]))); plain(small, from, 'metal'); }
  const [c, n] = await planks('weathered_brown_planks', 0.6, 1.08), [g, gn] = await planks('wood_planks_grey', 0.5, 1.2, 512), [t, tn] = await planks('rusty_corrugated_iron', 0.26, 1.7);
  return write('bayou-camp', [{ mesh: wall, material: 'siding', color: c, normal: n, rough: 0.92 }, { mesh: wood, material: 'boards', color: g, normal: gn, rough: 0.9 }, { mesh: pole, material: 'poles', color: poles[0], normal: poles[1], rough: 0.95 }, { mesh: tin, material: 'tin', color: t, normal: tn, rough: 0.6 }, { mesh: small, material: 'things', color: await swatches(), rough: 0.55 }]);
}

/** A flat-bottomed aluminium boat with a small outboard. It lies along x with the bow at +x and floats at y = 0. */
async function jonboat() {
  const m = new Mesh(), wood = new Mesh(), r = rng(2), L = 4.3, half = (t) => 0.7 * (1 - 0.3 * smooth(0.62, 1, t)), keel = (t) => -0.13 + 0.36 * Math.pow(smooth(0.6, 1, t), 1.3), top = (t) => 0.36 + 0.1 * smooth(0.5, 1, t), X = (t) => (t - 0.5) * L;
  const skin = (inside) => {
    const k = inside ? 0.985 : 1, y0 = inside ? 0.025 : 0, rows = Array.from({ length: 19 }, (_, i) => { const t = i / 18, w = half(t) * k, b = keel(t) + y0, h = top(t), q = [[-w, h], [-w * 0.93, lerp(b, h, 0.5)], [-w * 0.84, b + 0.02], [-w * 0.5, b], [0, b], [w * 0.5, b], [w * 0.84, b + 0.02], [w * 0.93, lerp(b, h, 0.5)], [w, h]]; if (inside) q.reverse(); return q.map(([z, y]) => [X(t) + (inside ? (t < 0.5 ? 0.02 : -0.02) : 0), y, z]); });
    const from = m.t.length; m.grid(rows, rows.map((q) => q.map(() => [0, 0]))); plain(m, from, inside ? 'metal' : 'olive');
  };
  skin(false); skin(true);
  for (const t of [0, 1]) for (const s of [1, -1]) { const w = half(t), b = keel(t), h = top(t), x = X(t) + (s > 0 ? 0 : t ? -0.02 : 0.02), q = [[[x, h, -w], [x, h, w]], [[x, b, -w * 0.84], [x, b, w * 0.84]]]; if ((t ? 1 : -1) * s < 0) q.forEach((e) => e.reverse()); const from = m.t.length; m.grid(q, q.map((e) => e.map(() => [0, 0]))); plain(m, from, s > 0 ? 'olive' : 'metal'); }
  for (const s of [1, -1]) { const pts = Array.from({ length: 13 }, (_, i) => [X(i / 12), top(i / 12), s * half(i / 12)]), from = m.t.length; m.tube(pts, pts.map(() => 0.022), 6); plain(m, from, 'metal'); }
  for (const t of [0.1, 0.42, 0.72]) box(m, [0.34, 0.035, half(t) * 1.86], [X(t), 0.21, 0], paint('metal')); for (const t of [0.1, 0.42, 0.72]) box(m, [0.3, 0.2, half(t) * 1.74], [X(t), 0.1, 0], paint('olive'));
  box(m, [0.55, 0.03, half(0.94) * 1.9], [X(0.93), 0.4, 0], paint('metal'));
  // Outboard, fuel can, paddle.
  const x = X(0) - 0.12; box(m, [0.09, 0.75, 0.1], [x, 0, 0], paint('black')); box(m, [0.38, 0.3, 0.24], [x - 0.05, 0.62, 0], paint('black')); box(m, [0.34, 0.08, 0.2], [x - 0.05, 0.8, 0], paint('black')); box(m, [0.385, 0.05, 0.245], [x - 0.05, 0.6, 0], paint('white')); box(m, [0.2, 0.2, 0.1], [x + 0.03, 0.38, 0], paint('metal')); box(m, [0.55, 0.035, 0.035], [x + 0.42, 0.58, 0.04], paint('black'), 0.08, 0.06);
  box(m, [0.3, 0.24, 0.2], [X(0.24), 0.16, 0.3], paint('red'), 0.3); box(m, [0.06, 0.05, 0.06], [X(0.24), 0.3, 0.3], paint('black'));
  box(wood, [1.15, 0.03, 0.032], [0.15, 0.255, -0.32], board(r), 0.1); box(wood, [0.5, 0.018, 0.15], [0.95, 0.25, -0.4], board(r), 0.1);
  const [g, gn] = await planks('wood_planks_grey', 0.7, 1.5, 512);
  return write('jon-boat', [{ mesh: m, material: 'paint', color: await swatches(), rough: 0.5 }, { mesh: wood, material: 'boards', color: g, normal: gn, rough: 0.8 }]);
}

// ---- Animals --------------------------------------------------------------------------------------------------------

/** Read a table of [position, ...values] smoothly. */
const table = (rows, x) => { let i = 0; while (i < rows.length - 2 && rows[i + 1][0] < x) i++; const [a, b] = [rows[i], rows[i + 1]], t = smooth(a[0], b[0], x); return a.slice(1).map((v, k) => lerp(v, b[k + 1], t)); };

/** American alligator, 2.6 m long, head at +x, belly at y = 0. The skin has rows of bony plates on the back. */
async function alligator() {
  const m = new Mesh(), L = 2.6, N = 74, S = 26, r = rng(4);
  // Along the body from the tail: half width, top, bottom, and how flat the cross section is.
  const T = [[0, 0.004, 0.035, 0.02, 1], [0.12, 0.018, 0.085, 0.01, 1], [0.3, 0.05, 0.145, 0, 1], [0.44, 0.105, 0.2, 0, 0.9], [0.52, 0.165, 0.245, 0, 0.8], [0.62, 0.225, 0.275, 0, 0.75], [0.71, 0.205, 0.265, 0, 0.75], [0.775, 0.14, 0.23, 0.03, 0.8], [0.82, 0.16, 0.235, 0.045, 0.7], [0.855, 0.155, 0.225, 0.05, 0.6], [0.885, 0.132, 0.18, 0.055, 0.55], [0.93, 0.112, 0.145, 0.06, 0.5], [0.975, 0.105, 0.132, 0.062, 0.5], [0.992, 0.07, 0.125, 0.07, 0.6], [1, 0.004, 0.1, 0.09, 1]];
  const rows = [], uvs = [];
  for (let i = 0; i <= N; i++) {
    const s = i / N, [w, top, bot, pw] = table(T, s), mid = lerp(bot, top, 0.42);
    rows.push(Array.from({ length: S + 1 }, (_, k) => {
      const a = -(k % S) / S * TAU - Math.PI / 2, c = Math.cos(a), q = Math.sin(a), z = Math.sign(c) * Math.pow(Math.abs(c), pw) * w; let y = q > 0 ? mid + (top - mid) * Math.pow(q, pw) : mid + (mid - bot) * -Math.pow(-q, pw);
      // Plates: rows of keels that run along the back and end in a comb on the tail.
      if (q > 0.35 && s < 0.77) y += 0.016 * Math.max(0, Math.cos(z / Math.max(w, 0.03) * 13)) * (0.6 + 0.4 * Math.sin(s * L * 48)) * smooth(0.35, 0.6, q);
      return [(s - 0.5) * L, y, z];
    }));
    uvs.push(Array.from({ length: S + 1 }, (_, k) => [k / S, 1 - s]));
  }
  m.grid(rows, uvs);
  const spot = (u, v, from) => { for (let i = from; i < m.t.length; i += 2) { m.t[i] = u; m.t[i + 1] = v; } };
  for (let i = 0; i < 34; i++) { const s = 0.02 + i * 0.0145, [w, top] = table(T, s), h = 0.05 * smooth(0, 0.08, s) * (1 - 0.6 * smooth(0.3, 0.5, s)), x = (s - 0.5) * L; for (const z of s < 0.24 ? [0] : [-w * 0.42, w * 0.42]) for (const o of [1, -1]) { const q = [[[x - 0.03, top + h, z * 1.15], [x - 0.03, top + h, z * 1.15]], [[x - 0.028, top - 0.02, z], [x + 0.03, top - 0.02, z]]]; if (o < 0) q.forEach((e) => e.reverse()); const from = m.t.length; m.grid(q, q.map((e) => e.map(() => [0, 0]))); spot(0.5, 0.75, from); } }
  const ball = (c, R, u, v) => { const from = m.t.length, g = [0, 1, 2, 3, 4, 5].map((j) => { const f = (j / 5) * Math.PI; return Array.from({ length: 11 }, (_, k) => { const a = -(k / 10) * TAU; return [c[0] + Math.sin(f) * Math.cos(a) * R[0], c[1] + Math.cos(f) * R[1], c[2] + Math.sin(f) * Math.sin(a) * R[2]]; }); }); m.grid(g, g.map((e) => e.map(() => [0, 0]))); spot(u, v, from); };
  const E = (0.862 - 0.5) * L; for (const s of [1, -1]) { ball([E, 0.232, s * 0.062], [0.045, 0.026, 0.026], 0.5, 0.75); ball([E + 0.01, 0.236, s * 0.08], [0.014, 0.011, 0.009], 0.02, 0.01); ball([(0.978 - 0.5) * L, 0.138, s * 0.022], [0.026, 0.016, 0.02], 0.5, 0.75); }
  for (const [s, len, a] of [[0.715, 0.2, 0.5], [0.545, 0.25, -0.55]]) for (const z of [1, -1]) {
    const x = (s - 0.5) * L, w = table(T, s)[0], P = [[x, 0.13, z * w * 0.75], [x - 0.02, 0.12, z * (w + len * 0.45)], [x + a * 0.16, 0.05, z * (w + len * 0.85)], [x + a * 0.16 + 0.09, 0.015, z * (w + len)]], from = m.t.length;
    m.tube(P, [0.062, 0.05, 0.034, 0.03], 8); for (let k = -2; k <= 2; k++) m.tube([P[3], add(P[3], [0.085 * Math.cos(k * 0.38), -0.008, 0.085 * Math.sin(k * 0.38)])], [0.016, 0.004], 5);
    for (let i = from; i < m.t.length; i += 2) { m.t[i] = 0.32; m.t[i + 1] = 0.35 + 0.1 * r(); }
  }
  const W = 512, H = 1024, h = new Float32Array(W * H), tone = new Float32Array(W * H), hash = (x, y) => { const q = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return q - Math.floor(q); };
  const noise = (x, y) => { const i = Math.floor(x), j = Math.floor(y), u = smooth(0, 1, x - i), v = smooth(0, 1, y - j); return lerp(lerp(hash(i, j), hash(i + 1, j), u), lerp(hash(i, j + 1), hash(i + 1, j + 1), u), v); };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const s = y / H, u = x / W, back = 1 - Math.abs(u - 0.5) * 4, head = smooth(0.79, 0.82, s), nx = back > -0.1 && !head ? 22 : 40, ny = head ? 74 : 62;
    const row = Math.floor(s * ny), gx = u * nx + (row % 2) * 0.5, fx = gx - Math.floor(gx) - 0.5, fy = s * ny - row - 0.5, plate = clamp(1.15 - Math.pow(Math.abs(fx * 2), 3) - Math.pow(Math.abs(fy * 2), 3)), n = noise(u * 40, s * 90) * 0.5 + noise(u * 9, s * 20) * 0.5;
    h[y * W + x] = plate * (0.6 + 0.4 * hash(Math.floor(gx), row)) + 0.25 * noise(u * 160, s * 320);
    tone[y * W + x] = clamp(plate * 0.5 + n * 0.7);
  }
  const col = Buffer.alloc(W * H * 3), nor = Buffer.alloc(W * H * 3);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const k = y * W + x, u = x / W, s = y / H, side = Math.abs(u - 0.5) * 2, band = smooth(0.52, 0.7, noise(s * 24, 3)) * smooth(0.25, 0.5, side), back = mix3([34, 32, 26], [70, 66, 52], tone[k]);
    let c = mix3(mix3(back, [112, 102, 70], band * 0.55), [186, 174, 136], smooth(0.8, 0.93, side)); if (s > 0.83 && Math.abs(side - 0.6 - 0.025 * Math.sin(s * 160)) < 0.012) c = [18, 16, 14]; if (y < 24 && x < 24) c = [168, 140, 60];
    c.forEach((v, i) => { col[k * 3 + i] = v; });
    const at = (a, b) => h[clamp(b, 0, H - 1) * W + ((a + W) % W)]; norm([(at(x - 1, y) - at(x + 1, y)) * 2.2, (at(x, y - 1) - at(x, y + 1)) * -2.2, 1]).forEach((v, i) => { nor[k * 3 + i] = Math.round(v * 127.5 + 127.5); });
  }
  // The picture has v = 0 at the tail, and image rows run down from v = 0 in glTF, so the texture is flipped here.
  const img = (b, q) => sharp(b, { raw: { width: W, height: H, channels: 3 } }).flip().webp({ quality: q }).toBuffer();
  return write('alligator', [{ mesh: m, material: 'hide', color: await img(col, 84), normal: await img(nor, 86), rough: 0.55 }]);
}

/** A tall wader. Colours: body, neck, crown, bill, legs. It looks along +x. */
async function wader(name, colors, k) {
  const m = new Mesh(), C = colors.length, own = (i, fn) => { const from = m.t.length; fn(); for (let q = from; q < m.t.length; q += 2) { m.t[q] = (i + 0.5) / C; m.t[q + 1] = 0.5; } }, sz = (p) => p.map((v) => v * k);
  own(0, () => { m.tube([[-0.36, 0.6, 0], [-0.26, 0.655, 0], [-0.1, 0.735, 0], [0.04, 0.795, 0], [0.13, 0.83, 0], [0.18, 0.86, 0]].map(sz), [0.02, 0.06, 0.1, 0.098, 0.062, 0.03].map((v) => v * k), 14, 1, (e) => (Math.abs(Math.cos(e)) * 0.25 + 0.85)); m.tube([[-0.2, 0.67, 0], [-0.38, 0.575, 0], [-0.47, 0.53, 0]].map(sz), [0.06, 0.04, 0.008].map((v) => v * k), 8, 1); });
  own(1, () => m.tube([[0.13, 0.83, 0], [0.235, 0.9, 0], [0.265, 0.99, 0], [0.21, 1.07, 0], [0.17, 1.15, 0], [0.19, 1.225, 0], [0.235, 1.26, 0]].map(sz), [0.055, 0.04, 0.031, 0.027, 0.024, 0.026, 0.028].map((v) => v * k), 9, 1));
  own(1, () => m.tube([[0.19, 1.255, 0], [0.225, 1.272, 0], [0.27, 1.272, 0], [0.315, 1.26, 0]].map(sz), [0.012, 0.034, 0.033, 0.014].map((v) => v * k), 9, 1));
  own(2, () => m.tube([[0.31, 1.283, 0], [0.24, 1.302, 0], [0.16, 1.287, 0], [0.07, 1.24, 0]].map(sz), [0.008, 0.017, 0.014, 0.003].map((v) => v * k), 6, 1));
  own(3, () => m.tube([[0.3, 1.263, 0], [0.38, 1.255, 0], [0.475, 1.238, 0]].map(sz), [0.016, 0.011, 0.002].map((v) => v * k), 6, 1));
  own(4, () => { for (const s of [1, -1]) m.tube([[-0.05, 0.68, s * 0.04], [-0.015, 0.36, s * 0.045], [-0.04, -0.35, s * 0.05]].map(sz), [0.022, 0.009, 0.008].map((v) => v * k), 6, 1); });
  const b = Buffer.alloc(C * 8 * 8 * 3); for (let y = 0; y < 8; y++) for (let x = 0; x < C * 8; x++) colors[x >> 3].forEach((v, i) => { b[(y * C * 8 + x) * 3 + i] = v; });
  return write(name, [{ mesh: m, material: 'feathers', rough: 0.8, color: await sharp(b, { raw: { width: C * 8, height: 8, channels: 3 } }).webp({ quality: 95 }).toBuffer() }]);
}

/** Red-eared slider that suns itself with its neck stretched out, 26 cm long. */
async function turtle() {
  const m = new Mesh(), W = 256, g = [], r = rng(3), ring = (f, k) => Array.from({ length: 17 }, (_, i) => { const a = -(i / 16) * TAU; return [Math.cos(a) * 0.13 * Math.sin(f) * k, 0.035 + 0.075 * Math.cos(f), Math.sin(a) * 0.1 * Math.sin(f) * k]; });
  const top = [0.001, 0.4, 0.8, 1.15, 1.45].map((f) => ring(f, 1)), rim = [ring(1.57, 1.06), ring(1.9, 0.9), ring(3.0, 1)];
  m.grid(top, top.map((q, j) => q.map(([x, , z]) => [0.25 + (x / 0.14) * 0.24, 0.5 + (z / 0.11) * 0.45])));
  m.grid([top.at(-1), ...rim], [0, 1, 2, 3].map((j) => rim[0].map(() => [0.62, 0.1 + j * 0.05])));
  const limb = (p, w) => { const from = m.t.length; m.tube(p, w, 7, 1); for (let i = from; i < m.t.length; i += 2) { m.t[i] = 0.75 + 0.24 * (((i - from) / 2) % 8) / 7; m.t[i + 1] = 0.6; } };
  limb([[0.09, 0.045, 0], [0.14, 0.075, 0], [0.175, 0.105, 0], [0.205, 0.11, 0], [0.225, 0.103, 0]], [0.02, 0.018, 0.02, 0.019, 0.006]);
  for (const s of [1, -1]) { limb([[0.07, 0.03, s * 0.07], [0.1, 0.012, s * 0.12], [0.12, 0.004, s * 0.14]], [0.019, 0.015, 0.006]); limb([[-0.08, 0.03, s * 0.065], [-0.13, 0.016, s * 0.1], [-0.17, 0.012, s * 0.11]], [0.021, 0.017, 0.005]); }
  g.push(`<rect width="${W}" height="${W}" fill="rgb(52,52,36)"/>`); for (let i = 0; i < 60; i++) g.push(`<path d="M${r() * W / 2} ${r() * W}l${(r() - 0.5) * 30} ${(r() - 0.5) * 60}" stroke="rgb(${r() < 0.5 ? '96,92,52' : '34,34,26'})" stroke-width="${2 + r() * 3}"/>`);
  g.push(`<rect x="${W * 0.55}" width="${W * 0.15}" height="${W}" fill="rgb(120,108,58)"/>`); for (let i = 0; i < 7; i++) g.push(`<path d="M${W * (0.76 + i * 0.035)} 0V${W}" stroke="${i === 2 || i === 5 ? 'rgb(150,52,34)' : 'rgb(170,164,84)'}" stroke-width="2.5"/>`);
  return write('slider-turtle', [{ mesh: m, material: 'shell', rough: 0.45, color: await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${W}">${g.join('')}</svg>`)).removeAlpha().webp({ quality: 88 }).toBuffer() }]);
}

/** White ibis in flight: neck out, red curved bill, black wing tips. The wings lie along z and are bent by the shader. */
async function ibis() {
  const m = new Mesh(), own = (u, fn) => { const from = m.t.length; fn(); for (let q = from; q < m.t.length; q += 2) { m.t[q] = u; m.t[q + 1] = 0.5; } };
  own(0.17, () => { m.tube([[-0.3, 0, 0], [-0.2, 0.005, 0], [-0.05, 0, 0], [0.1, 0.005, 0], [0.2, 0.015, 0], [0.32, 0.02, 0]], [0.012, 0.045, 0.075, 0.06, 0.03, 0.02], 9, 1); m.tube([[0.31, 0.02, 0], [0.345, 0.024, 0], [0.38, 0.018, 0]], [0.018, 0.028, 0.012], 7, 1); });
  own(0.83, () => { m.tube([[0.37, 0.018, 0], [0.44, 0.012, 0], [0.505, -0.02, 0]], [0.01, 0.008, 0.002], 5, 1); for (const s of [1, -1]) m.tube([[-0.18, -0.02, s * 0.02], [-0.4, -0.03, s * 0.02]], [0.008, 0.006], 4, 1); });
  for (const s of [1, -1]) { const rows = Array.from({ length: 8 }, (_, i) => { const u = i / 7, c = 0.19 * (1 - 0.6 * u ** 3); return [0, 0.5, 1].map((v) => [0.09 + 0.05 * Math.sin(u * 3) - c * v - 0.08 * u * u, 0.03 + 0.015 * Math.sin(v * 3.1), s * (0.04 + u * 0.46)]); }); m.grid(rows, rows.map((q, i) => q.map(() => [i > 6 ? 0.5 : 0.17, 0.5]))); }
  const b = Buffer.alloc(24 * 8 * 3); for (let y = 0; y < 8; y++) for (let x = 0; x < 24; x++) [[232, 230, 222], [28, 28, 28], [176, 74, 56]][x >> 3].forEach((v, i) => { b[(y * 24 + x) * 3 + i] = v; });
  return write('ibis-flying', [{ mesh: m, material: 'feathers', rough: 0.8, color: await sharp(b, { raw: { width: 24, height: 8, channels: 3 } }).webp({ quality: 95 }).toBuffer() }]);
}

const only = process.argv.slice(2), want = (n) => !only.length || only.includes(n);
const pictures = await atlas([[112, 118, 52], [170, 140, 54], [154, 72, 40]]), green = await atlas([[70, 86, 40], [96, 106, 48], [128, 116, 50]]), [red, normal] = await bark(0.42, 1.12), [grey] = await bark(0.16, 1.2);
const plant = (name, seed, o, color = red, leaves = pictures) => { if (!want(name)) return; const { wood, leaf } = tree(seed, o); return write(name, [{ mesh: wood, material: 'bark', color, normal, rough: 0.95 }, { mesh: leaf, material: 'leaves', color: leaves, cut: true, rough: 0.95 }]); };
const deg = Math.PI / 180;
// Old trees end in a flat, open crown of heavy level limbs. Young ones are cones.
await plant('cypress-old', 5, { height: 19, girth: 0.46, swell: 1.7, from: 7.2, limbs: 27, flat: true, crowd: 0.7, reach: (t) => lerp(2.4, 4.9, smooth(0, 0.75, t)) * (1 - 0.3 * smooth(0.85, 1, t)), rise: (t) => lerp(4, 24, t) * deg, sprays: 1, hang: 0.85, size: 1.45, twigs: 2.3 });
await plant('cypress-tall', 17, { height: 21, girth: 0.38, swell: 1.35, from: 8, limbs: 34, crowd: 0.9, reach: (t) => lerp(3.3, 1.1, smooth(0.25, 1, t)), rise: (t) => lerp(-4, 32, t) * deg, sprays: 1, hang: 0.55, size: 1.3, twigs: 2.3 });
await plant('cypress-young', 29, { height: 11, girth: 0.17, swell: 1.2, spread: 0.7, folds: 0.16, sides: 16, from: 2.2, limbs: 34, crowd: 0.95, reach: (t) => lerp(2.1, 0.35, t), rise: (t) => lerp(2, 42, t) * deg, sprays: 1, hang: 0.1, size: 0.95, twigs: 2.6 });
await plant('cypress-snag', 41, { height: 12, girth: 0.42, swell: 1.7, from: 5, limbs: 9, broken: true, dead: true, reach: (t) => lerp(2.4, 1, t), rise: () => 14 * deg, hang: 0.75, lean: 0.06 }, grey);
await plant('tupelo', 53, { height: 16, girth: 0.26, swell: 2.5, spread: 0.85, folds: 0.13, from: 7, limbs: 24, reach: (t) => lerp(2.6, 1.3, t), rise: (t) => lerp(18, 48, t) * deg, broad: 0.62, hang: 0.16, size: 1.5, lift: 0.1 }, grey);
await plant('water-oak', 67, { height: 15, girth: 0.34, swell: 0.7, folds: 0.08, sides: 18, from: 3.6, limbs: 26, reach: (t) => lerp(4.6, 2, smooth(0.3, 1, t)), rise: (t) => lerp(12, 55, t) * deg, broad: 0.95, hang: 0.3, size: 1.7, twigs: 1.7, lift: 0.08 }, grey, green);
if (want('cypress-knees')) await write('cypress-knees', [{ mesh: knees(7), material: 'bark', color: await sharp(red).modulate({ brightness: 0.95 }).webp({ quality: 80 }).toBuffer(), normal, rough: 0.85 }]);
if (want('palmetto')) await palmetto();
if (want('water-hyacinth')) await hyacinth('water-hyacinth', 21, 105, 0.5);
if (want('water-hyacinth-far')) await hyacinth('water-hyacinth-far', 22, 56, 0.5, true);
if (want('lily-pads')) await lilies();
if (want('lotus-dry')) await lotus();
if (want('marsh-grass')) await marshgrass();
const poles = [grey, normal];
if (want('bayou-dock')) await dock(poles);
if (want('bayou-camp')) await camp(poles);
if (want('jon-boat')) await jonboat();
if (want('alligator')) await alligator();
if (want('great-blue-heron')) await wader('great-blue-heron', [[104, 116, 128], [168, 164, 160], [36, 40, 48], [196, 158, 70], [82, 78, 62]], 0.95);
if (want('great-egret')) await wader('great-egret', [[236, 234, 226], [238, 236, 230], [238, 236, 230], [218, 166, 48], [34, 33, 30]], 0.82);
if (want('slider-turtle')) await turtle();
if (want('ibis-flying')) await ibis();
