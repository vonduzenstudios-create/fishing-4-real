/** Shared by the scripts that build plants: small vector maths, a triangle collector, blades, bark textures and the glTF writer. */
import { access, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { meshopt, weld } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';

const root = path.resolve(import.meta.dirname, '..');
export function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export const lerp = (a, b, t) => a + (b - a) * t, clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const norm = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); };
export const mix3 = (a, b, t) => a.map((v, i) => lerp(v, b[i], t)), rgb = (c, k = 1) => `rgb(${c.map((v) => Math.round(clamp(v * k, 0, 255)))})`;

/** Collects triangles. */
export class Mesh {
  p = []; n = []; t = []; i = [];
  /** A strip of quads: rows of points that all have the same length. */
  grid(rows, uvs, flip = false) {
    const b = this.p.length / 3, w = rows[0].length, nor = rows.map((r) => r.map(() => [0, 0, 0]));
    const face = (a, c, d) => { const q = (k) => rows[Math.floor(k / w)][k % w]; const m = cross(add(q(c), q(a), -1), add(q(d), q(a), -1)); for (const k of [a, c, d]) { const s = nor[Math.floor(k / w)][k % w]; m.forEach((x, j) => { s[j] += x; }); } this.i.push(b + a, b + c, b + d); };
    for (let r = 0; r + 1 < rows.length; r++) for (let c = 0; c + 1 < w; c++) {
      const a = r * w + c;
      if (flip) { face(a, a + 1, a + w); face(a + 1, a + w + 1, a + w); } else { face(a, a + w, a + 1); face(a + 1, a + w, a + w + 1); }
    }
    rows.forEach((r, j) => r.forEach((q, c) => { this.p.push(...q); this.n.push(...norm(nor[j][c])); this.t.push(...uvs[j][c]); }));
  }
  /** A bent tube through points, with one radius for each. `wrap` metres of bark go around and `tall` metres along one picture. */
  tube(points, radii, sides, tall, wrap = 1) {
    let s = 0; const rows = [], uv = [];
    points.forEach((c, i) => {
      const d = norm(add(points[Math.min(i + 1, points.length - 1)], points[Math.max(i - 1, 0)], -1)), a = norm(cross(d, Math.abs(d[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1])), b = cross(d, a);
      if (i) s += Math.hypot(...add(c, points[i - 1], -1));
      const turns = Math.max(1, Math.round((6.283 * radii[0]) / wrap));
      rows.push(Array.from({ length: sides + 1 }, (_, k) => { const e = (k / sides) * 6.28319, bump = 1 + 0.09 * Math.sin((k % sides) * 2.1 + i * 0.7) * (sides > 6 ? 1 : 0); return add(add(c, a, Math.cos(e) * radii[i] * bump), b, Math.sin(e) * radii[i] * bump); }));
      uv.push(Array.from({ length: sides + 1 }, (_, k) => [(k / sides) * turns, -s / tall]));
    });
    this.grid(rows, uv, true);
  }
  /** A leaf blade that bends down under its weight. Column `col` of `cols` in a ramp picture gives its colour. */
  blade(r, from, dir, len, w, bend, col, cols, seg = 4, fold = 0) {
    const a = Math.atan2(dir[2], dir[0]) + 1.5708 + (r() - 0.5) * 1.2, s = [Math.cos(a), 0, Math.sin(a)], rows = [], uv = []; let c = from, d = norm(dir);
    for (let k = 0; k <= seg; k++) {
      const t = k / seg, ww = w * Math.min(1, 0.55 + t * 2.2) * (1 - Math.pow(t, 2.6) * 0.96), v = 1 - t * 0.98, up = cross(d, s), l = add(add(c, s, -ww), up, ww * fold), q = add(add(c, s, ww), up, ww * fold);
      rows.push(fold ? [l, c, q] : [l, q]); uv.push((fold ? [0.1, 0.5, 0.9] : [0.1, 0.9]).map((x) => [(col + x) / cols, v]));
      c = add(c, d, len / seg); d = norm(add(d, [0, -bend / seg, 0]));
    }
    this.grid(rows, uv);
  }
  get triangles() { return this.i.length / 3; }
}

export async function write(name, parts) {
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
  const bin = await new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder }).writeBinary(doc);
  await writeFile(path.join(root, 'public/assets/models', `${name}.glb`), bin);
  console.log(name, parts.reduce((s, q) => s + q.mesh.triangles, 0), 'triangles', (bin.length / 1e6).toFixed(2), 'MB');
}

/** Turn a drawing into a cut-out picture. The clear part takes the colour of leaves, so that no dark rim shows in the distance. */
export async function cutout(svg, S, behind) {
  const { data } = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}">${svg}</svg>`)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  for (let y = 0, k = 0; y < S; y++) for (let x = 0; x < S; x++, k += 4) if (data[k + 3] < 8) { const c = typeof behind === 'function' ? behind(x / S, y / S) : behind; data[k] = c[0]; data[k + 1] = c[1]; data[k + 2] = c[2]; }
  return sharp(data, { raw: { width: S, height: S, channels: 4 } }).webp({ quality: 88, alphaQuality: 90 }).toBuffer();
}
/** Vertical colour ramps, one column per kind of blade, from the root (bottom) to the tip. */
export async function ramps(columns) {
  const W = 16 * columns.length, H = 128, b = Buffer.alloc(W * H * 4, 255);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const c = columns[Math.floor(x / 16)], t = (1 - y / (H - 1)) * (c.length - 1), i = Math.min(Math.floor(t), c.length - 2), v = mix3(c[i], c[i + 1], t - i), rib = 1 + 0.12 * Math.cos(((x % 16) / 16) * 12.57);
    v.forEach((q, j) => { b[(y * W + x) * 4 + j] = clamp(q * rib, 0, 255); });
  }
  return sharp(b, { raw: { width: W, height: H, channels: 4 } }).webp({ quality: 92 }).toBuffer();
}
/** Colour and normal map of a Poly Haven texture (CC0), small. `tone` multiplies and `lift` adds to the colour. */
export async function bark(id, size, tone = [1, 1, 1], lift = [0, 0, 0]) {
  const dir = path.join(root, '.cache/polyhaven'), out = [];
  await mkdir(dir, { recursive: true });
  const get = async (url, file) => { file = path.join(dir, file); try { await access(file); } catch { const r = await fetch(url, { headers: { 'User-Agent': 'fishing-game-asset-tool' } }); if (!r.ok) throw new Error(`${r.status} ${url}`); await writeFile(file, Buffer.from(await r.arrayBuffer())); } return file; };
  const f = JSON.parse(await readFile(await get(`https://api.polyhaven.com/files/${id}`, `${id}.json`), 'utf8'));
  for (const [map, key] of [['color', 'Diffuse'], ['normal', 'nor_gl']]) {
    const s = sharp(await get(f[key]['1k'].jpg.url, `${id}_${map}_1k.jpg`)).resize(size, size);
    out.push(await (map === 'color' ? s.linear(tone, lift) : s).webp({ quality: 82 }).toBuffer());
  }
  return out;
}
