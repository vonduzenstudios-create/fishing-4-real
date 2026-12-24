#!/usr/bin/env node
/**
 * Import CC0 assets from Poly Haven and make them small enough for the web.
 *
 *   node tools/polyhaven.mjs texture <name> <assetId> [size=1024]
 *     -> public/assets/textures/<name>/{color,normal,arm}.webp
 *   node tools/polyhaven.mjs list <assetId>
 *     -> the nodes of a model, with triangles and size
 *   node tools/polyhaven.mjs model <name> <assetId> --nodes a,b --tris 20000 [--res 1k] [--tex 1024] [--prune 0.2] [--center]
 *     -> public/assets/models/<name>.glb, standing on y = 0
 *
 * --clump makes one dense plant out of this many copies, turned and tilted around the root.
 * --sat and --light change the colour map, 1 = as it is.
 * --prune keeps this share of the loose leaves, chosen evenly, and enlarges them to keep the volume.
 */
import { mkdir, readFile, writeFile, access } from 'node:fs/promises';
import path from 'node:path';
import { NodeIO, getBounds } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, flatten, join, meshopt, prune, simplify, textureCompress, weld } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';

const root = path.resolve(import.meta.dirname, '..'), cache = path.join(root, '.cache/polyhaven'), out = path.join(root, 'public/assets');
const headers = { 'User-Agent': 'fishing-game-asset-tool' };
const [cmd, ...rest] = process.argv.slice(2);
const pos = rest.filter((a, i) => !a.startsWith('--') && !(rest[i - 1] ?? '').startsWith('--')), opt = {};
rest.forEach((a, i) => { if (a.startsWith('--')) opt[a.slice(2)] = (rest[i + 1] ?? '').startsWith('--') || rest[i + 1] === undefined ? true : rest[i + 1]; });

async function get(url, file) {
  file = path.join(cache, file);
  try { await access(file); } catch {
    const r = await fetch(url, { headers });
    if (!r.ok) throw new Error(`${r.status} ${url}`);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, Buffer.from(await r.arrayBuffer()));
  }
  return file;
}
const info = async (id) => JSON.parse(await readFile(await get(`https://api.polyhaven.com/files/${id}`, `${id}.json`), 'utf8'));

async function credit(name, id) {
  const file = path.join(root, 'CREDITS.md');
  let t = await readFile(file, 'utf8').catch(() => '# Credits\n\n## Poly Haven (CC0)\n\n');
  const line = `- \`${name}\`: https://polyhaven.com/a/${id}\n`;
  if (!t.includes(line)) { t += line; await writeFile(file, t); }
}

async function texture(name, id, size = 1024) {
  const f = await info(id), res = size > 1024 ? '2k' : '1k', dir = path.join(out, 'textures', name);
  await mkdir(dir, { recursive: true });
  for (const [map, key, q] of [['color', 'Diffuse', 80], ['normal', 'nor_gl', 86], ['arm', 'arm', 76]]) {
    const src = await get(f[key][res].jpg.url, `${id}_${map}_${res}.jpg`);
    await sharp(src).resize(+size, +size).webp({ quality: q, smartSubsample: map !== 'color', effort: 5 }).toFile(path.join(dir, `${map}.webp`));
  }
  await credit(`textures/${name}`, id);
}

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
async function open(id, res = '1k') {
  const f = (await info(id)).gltf[res].gltf;
  for (const [p, v] of Object.entries(f.include)) await get(v.url, `${id}-${res}/${p}`);
  return io.read(await get(f.url, `${id}-${res}/${id}.gltf`));
}
/** The glTF files leave the leaf mask out. It is a separate download, so put it into the alpha of the colour map. */
async function masks(doc, id, res = '1k') {
  const f = await info(id);
  for (const m of doc.getRoot().listMaterials()) {
    if (m.getAlphaMode() === 'OPAQUE' && !opt.mask) continue;
    const t = m.getBaseColorTexture(), part = t.getURI().split('/').pop().replace(`${id}_`, '').replace(/_?diff.*/, '');
    const key = part ? `${part}_alpha` : 'Alpha', src = f[key]?.[res];
    if (!src) { console.log('  no mask for', m.getName()); continue; }
    const file = await get(src.png.url, `${id}_${key}_${res}.png`), meta = await sharp(Buffer.from(t.getImage())).metadata();
    const alpha = await sharp(file).resize(meta.width, meta.height).extractChannel(0).toColourspace('b-w').raw().toBuffer();
    const rgb = await sharp(Buffer.from(t.getImage())).removeAlpha().raw().toBuffer();
    const rgba = Buffer.alloc(alpha.length * 4);
    for (let i = 0; i < alpha.length; i++) { rgba[i * 4] = rgb[i * 3]; rgba[i * 4 + 1] = rgb[i * 3 + 1]; rgba[i * 4 + 2] = rgb[i * 3 + 2]; rgba[i * 4 + 3] = alpha[i]; }
    t.setImage(await sharp(rgba, { raw: { width: meta.width, height: meta.height, channels: 4 } }).png().toBuffer()).setMimeType('image/png').setURI('');
    m.setAlphaMode('MASK').setAlphaCutoff(0.4);
  }
}
const tris = (n) => { let t = 0; n.traverse((c) => c.getMesh()?.listPrimitives().forEach((p) => { t += (p.getIndices()?.getCount() ?? p.getAttribute('POSITION').getCount()) / 3; })); return Math.round(t); };

/** Keep every n-th connected piece (leaf, twig card) of a foliage mesh. */
function thin(doc, prim, keep) {
  const idx = prim.getIndices().getArray(), P = prim.getAttribute('POSITION'), n = P.getCount(), parent = new Uint32Array(n).map((_, i) => i);
  const find = (a) => { while (parent[a] !== a) { parent[a] = parent[parent[a]]; a = parent[a]; } return a; };
  for (let i = 0; i < idx.length; i += 3) { const a = find(idx[i]); parent[find(idx[i + 1])] = a; parent[find(idx[i + 2])] = a; }
  const order = new Map(), sums = [];
  for (let i = 0; i < n; i++) { const r = find(i); let k = order.get(r); if (k === undefined) { order.set(r, (k = sums.length)); sums.push([0, 0, 0, 0]); } }
  const pa = P.getArray(), used = new Uint8Array(sums.length), grow = Math.min(1 / Math.sqrt(keep), 2.6);
  for (let k = 0; k < used.length; k++) used[k] = ((k * 0.6180339887) % 1) < keep ? 1 : 0;
  for (let i = 0; i < n; i++) { const s = sums[order.get(find(i))]; s[0] += pa[i * 3]; s[1] += pa[i * 3 + 1]; s[2] += pa[i * 3 + 2]; s[3]++; }
  const moved = new Float32Array(pa.length);
  for (let i = 0; i < n; i++) { const s = sums[order.get(find(i))]; for (let c = 0; c < 3; c++) { const m = s[c] / s[3]; moved[i * 3 + c] = m + (pa[i * 3 + c] - m) * grow; } }
  const kept = []; for (let i = 0; i < idx.length; i += 3) if (used[order.get(find(idx[i]))]) kept.push(idx[i], idx[i + 1], idx[i + 2]);
  prim.setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(moved).setBuffer(P.getBuffer()));
  prim.setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(kept)).setBuffer(P.getBuffer()));
  console.log(`  thinned ${sums.length} pieces to ${used.reduce((a, b) => a + b, 0)}`);
}

async function model(name, id) {
  await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready]);
  const doc = await open(id, opt.res), scene = doc.getRoot().listScenes()[0];
  if (opt.nodes) { const want = String(opt.nodes).split(','); for (const n of scene.listChildren()) if (!want.includes(n.getName())) n.dispose(); }
  await masks(doc, id, opt.res);
  if (opt.sat || opt.light) for (const m of doc.getRoot().listMaterials()) {
    const t = m.getBaseColorTexture();
    t.setImage(await sharp(Buffer.from(t.getImage())).modulate({ saturation: +(opt.sat ?? 1), brightness: +(opt.light ?? 1) }).png().toBuffer()).setMimeType('image/png');
  }
  await doc.transform(prune(), flatten(), dedup());
  const b = getBounds(scene), cx = (b.min[0] + b.max[0]) / 2, cz = (b.min[2] + b.max[2]) / 2;
  const move = opt.center ? [-cx, -b.min[1], -cz] : null;
  for (const n of scene.listChildren()) {
    const t = n.getTranslation();
    // Assets stand side by side in the source. Trees keep their own root, stones are centred.
    n.setTranslation(move ? [t[0] + move[0], t[1] + move[1], t[2] + move[2]] : [0, t[1], 0]);
  }
  if (opt.clump) {
    const src = scene.listChildren();
    for (let i = src.length; i < +opt.clump; i++) {
      const a = i * 2.39996, s = 0.75 + 0.35 * ((i * 0.618) % 1), tilt = 0.18, d = 0.07 * Math.sqrt(i);
      const qy = [0, Math.sin(a / 2), 0, Math.cos(a / 2)], qx = [Math.sin(tilt / 2), 0, 0, Math.cos(tilt / 2)];
      const q = [qy[3] * qx[0], qy[1] * qx[3], -qy[1] * qx[0], qy[3] * qx[3]];
      const n = src[i % src.length];
      scene.addChild(doc.createNode(`copy${i}`).setMesh(n.getMesh()).setTranslation([Math.sin(a) * d, 0, Math.cos(a) * d]).setRotation(q).setScale([s, s, s]));
    }
  }
  if (opt.prune) for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) if (new RegExp(opt.leaf ?? 'twig|leaf|leaves|needle|foliage', 'i').test(p.getMaterial()?.getName() ?? '')) thin(doc, p, +opt.prune);
  await doc.transform(prune());
  const have = scene.listChildren().reduce((s, n) => s + tris(n), 0), want = +(opt.tris ?? 20000);
  for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) console.log('  ', p.getMaterial().getName(), p.getIndices().getCount() / 3);
  await doc.transform(weld(), ...(want < have ? [simplify({ simplifier: MeshoptSimplifier, ratio: want / have, error: +(opt.error ?? 0.02) })] : []), join(), prune(),
    textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [+(opt.tex ?? 1024), +(opt.tex ?? 1024)], quality: 82 }), meshopt({ encoder: MeshoptEncoder, level: 'high' }));
  const file = path.join(out, 'models', `${name}.glb`);
  await io.write(file, doc);
  await credit(`models/${name}.glb`, id);
  console.log(name, `${have} -> ${scene.listChildren().reduce((s, n) => s + tris(n), 0)} triangles, ${((await readFile(file)).length / 1e6).toFixed(2)} MB`);
}

if (cmd === 'texture') await texture(...pos);
else if (cmd === 'model') await model(...pos);
else if (cmd === 'list') {
  const doc = await open(pos[0], opt.res);
  for (const n of doc.getRoot().listScenes()[0].listChildren()) {
    const b = getBounds(n), m = new Set(); n.traverse((c) => c.getMesh()?.listPrimitives().forEach((p) => m.add(`${p.getMaterial()?.getName()}:${p.getMaterial()?.getAlphaMode()}`)));
    console.log(n.getName().padEnd(40), String(tris(n)).padStart(9), b.max.map((v, i) => (v - b.min[i]).toFixed(2)).join(' x '), [...m].join(' '));
  }
} else console.log('Use: texture | model | list');
