#!/usr/bin/env node
/**
 * Turn a scanned tree into a southern beech (lenga, ñire): keep its trunk and branches, and hang sprays of small leaves where
 * the scan has its own leaves. The sprays are nearly white, so that `tint` in a ScatterDef gives the season.
 *
 *   node tools/polyhaven.mjs model lenga-a island_tree_01 --nodes island_tree_01_LOD0 --tris 26000 --prune 0.06
 *   node tools/make_beech.mjs lenga-a [--sprays 1500] [--size 0.42] [--leaf leaves]
 */
import path from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, KHRMaterialsSpecular } from '@gltf-transform/extensions';
import { dequantize, meshopt, prune, unpartition } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';

const [name, ...rest] = process.argv.slice(2), opt = { sprays: 1500, size: 0.42, leaf: 'leaves' };
rest.forEach((a, i) => { if (a.startsWith('--')) opt[a.slice(2)] = rest[i + 1]; });
let seed = 7;
const r = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const between = (a, b) => a + (b - a) * r();

/** One spray, 1024 px: a zigzag twig with side twigs, and small oval leaves with a scalloped edge that lie flat on both sides. */
function spray() {
  const S = 1024, wood = [], leaves = [];
  const leaf = (x, y, a, len) => {
    const w = len * between(0.29, 0.35), n = 12, edge = [];
    for (const side of [-1, 1]) for (let k = 0; k <= n; k++) {
      const t = side < 0 ? k / n : 1 - k / n, bulge = Math.sin(Math.PI * Math.pow(t, 0.85)) * w * (1 + 0.05 * (k % 2 ? 1 : -1));
      edge.push([t * len, side * bulge]);
    }
    // A few leaves are ahead of the others in the season, and a few behind.
    const v = between(0.62, 1), turn = r(), rgb = [v, v * (turn < 0.2 ? 0.72 : turn > 0.85 ? 1.12 : between(0.9, 1.02)), v * between(0.8, 1)].map((c) => Math.round(255 * Math.min(1, c)));
    const veins = [0.25, 0.42, 0.58, 0.74].map((t) => `M${t * len} 0L${(t + 0.13) * len} ${w * 0.72 * Math.sin(Math.PI * t)}M${t * len} 0L${(t + 0.13) * len} ${-w * 0.72 * Math.sin(Math.PI * t)}`).join('');
    leaves.push(`<g transform="translate(${x} ${y}) rotate(${(a * 180) / Math.PI})"><path d="M${edge.map((p) => p.join(' ')).join('L')}Z" fill="rgb(${rgb})"/><path d="M${edge.slice(0, n + 1).map((p) => p.join(' ')).join('L')}Z" fill="#000" opacity="0.1"/><path d="M0 0H${len * 0.94}${veins}" stroke="#3a2a1c" stroke-opacity="0.35" stroke-width="1.6" fill="none"/></g>`);
  };
  const twig = (x, y, a, length, width, depth) => {
    let bend = 0;
    const step = 36, n = Math.floor(length / step);
    for (let i = 0; i < n; i++) {
      const b = a + bend + (i % 2 ? 0.13 : -0.13), nx = x + Math.cos(b) * step, ny = y + Math.sin(b) * step, w = width * (1 - (0.7 * i) / n), side = i % 2 ? 1 : -1;
      wood.push(`<path d="M${x} ${y}L${nx} ${ny}" stroke="#6d5a4c" stroke-width="${w}" stroke-linecap="round"/>`);
      if (depth && i > 1 && i < n - 2 && r() < 0.62) twig(nx, ny, b + side * between(0.6, 0.95), length * between(0.22, 0.6) * (1.15 - (0.75 * i) / n), width * 0.55, depth - 1);
      if ((!depth || i > n * 0.4) && r() < 0.86) leaf(nx, ny, b + side * between(0.6, 1.2), between(46, 70));
      x = nx; y = ny; bend += between(-0.05, 0.05);
    }
    leaf(x, y, a + bend, between(46, 64));
  };
  twig(512, 1010, -Math.PI / 2, 900, 11, 2);
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}">${wood.join('')}${leaves.join('')}</svg>`);
}

await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const file = path.resolve(import.meta.dirname, '../public/assets/models', `${name}.glb`), doc = await io.read(file), root = doc.getRoot();
await doc.transform(dequantize());
const { data, info } = await sharp(spray()).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
// Clear pixels keep the colour of a leaf, or dark rims show at a distance.
for (let i = 0; i < data.length; i += 4) if (data[i + 3] < 8) { data[i] = 200; data[i + 1] = 188; data[i + 2] = 170; }
if (opt.show) await sharp(data, { raw: info }).png().toFile(opt.show);
const image = await sharp(data, { raw: info }).webp({ quality: 84, alphaQuality: 90, exact: true }).toBuffer();
console.log('cover', (data.filter((v, i) => i % 4 === 3 && v > 128).length / (info.width * info.height)).toFixed(2));

for (const node of root.listNodes()) for (const p of node.getMesh()?.listPrimitives() ?? []) {
  const mat = p.getMaterial();
  if (!new RegExp(opt.leaf).test(mat.getName())) continue;
  const P = p.getAttribute('POSITION'), idx = p.getIndices().getArray(), n = P.getCount(), parent = new Uint32Array(n).map((_, i) => i);
  const find = (a) => { while (parent[a] !== a) a = parent[a] = parent[parent[a]]; return a; };
  for (let i = 0; i < idx.length; i += 3) { parent[find(idx[i + 1])] = find(idx[i]); parent[find(idx[i + 2])] = find(idx[i]); }
  const sums = new Map(), v = [0, 0, 0], m = node.getWorldMatrix(), k = Math.hypot(m[0], m[1], m[2]);
  for (let i = 0; i < n; i++) { const s = sums.get(find(i)) ?? [0, 0, 0, 0]; P.getElement(i, v); for (let c = 0; c < 3; c++) s[c] += v[c]; s[3]++; sums.set(find(i), s); }
  const spots = [...sums.values()].map((s) => [s[0] / s[3], s[1] / s[3], s[2] / s[3]]), step = spots.length / Math.min(spots.length, +opt.sprays);
  const pos = [], nor = [], uv = [], out = [];
  let cx = 0, cz = 0; for (const s of spots) { cx += s[0] / spots.length; cz += s[2] / spots.length; }
  for (let f = 0; f < spots.length; f += step) {
    const [x, y, z] = spots[Math.floor(f)], size = (between(0.7, 1.25) * +opt.size) / k, a = Math.atan2(z - cz, x - cx) + between(-1.1, 1.1), droop = between(-0.55, 0.45), roll = between(-0.95, 0.95);
    // `d` runs along the twig, outwards. `s` is its width. Sprays of a beech lie in flat layers.
    const d = [Math.cos(a) * Math.cos(droop), Math.sin(droop), Math.sin(a) * Math.cos(droop)], q = [-Math.sin(a), 0, Math.cos(a)];
    const u = [q[1] * d[2] - q[2] * d[1], q[2] * d[0] - q[0] * d[2], q[0] * d[1] - q[1] * d[0]], c = Math.cos(roll), t = Math.sin(roll), s = q.map((e, i) => e * c + u[i] * t), up = u.map((e, i) => e * c - q[i] * t), sign = up[1] < 0 ? -1 : 1;
    const base = pos.length / 3;
    // Folded a little along the twig, so that no spray vanishes when it is seen edge on.
    for (const [e, g] of [[0, 0], [0, 1], [1, 0], [1, 1], [-1, 0], [-1, 1]]) {
      const lift = Math.abs(e) * 0.16 * size * sign;
      for (let i = 0; i < 3; i++) pos.push([x, y, z][i] + d[i] * (g - 0.45) * size + s[i] * e * 0.5 * size + up[i] * lift);
      nor.push(...up.map((w) => w * sign)); uv.push(0.5 + e * 0.5, 1 - g);
    }
    out.push(base, base + 1, base + 2, base + 1, base + 3, base + 2, base, base + 4, base + 1, base + 1, base + 4, base + 5);
  }
  const acc = (type, arr) => doc.createAccessor().setType(type).setArray(arr).setBuffer(root.listBuffers()[0]);
  for (const s of p.listSemantics()) p.setAttribute(s, null);
  p.setAttribute('POSITION', acc('VEC3', new Float32Array(pos))).setAttribute('NORMAL', acc('VEC3', new Float32Array(nor))).setAttribute('TEXCOORD_0', acc('VEC2', new Float32Array(uv)));
  p.setIndices(acc('SCALAR', new Uint32Array(out)));
  mat.setBaseColorTexture(doc.createTexture('spray').setImage(image).setMimeType('image/webp')).setNormalTexture(null).setMetallicRoughnessTexture(null).setOcclusionTexture(null)
    .setRoughnessFactor(1).setMetallicFactor(0).setAlphaMode('MASK').setAlphaCutoff(0.4).setDoubleSided(true)
    // Leaves are shaded like one round crown, so a gloss would turn a whole crown white against the sun.
    .setExtension('KHR_materials_specular', doc.createExtension(KHRMaterialsSpecular).createSpecular().setSpecularFactor(0.12));
  console.log(name, spots.length, 'leaves ->', pos.length / 18, 'sprays');
}
await doc.transform(prune(), unpartition(), meshopt({ encoder: MeshoptEncoder, level: 'high' }));
await io.write(file, doc);
