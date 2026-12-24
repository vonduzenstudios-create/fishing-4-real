#!/usr/bin/env node
/**
 * Grow the plants and paint the seabed of the Florida Keys. Poly Haven has no mangroves, coconut palms or seagrass, so they are
 * built here from its photographed leaves and bark (CC0). Run it again only to change them:
 *
 *   NODE_USE_ENV_PROXY=1 node tools/build_keys.mjs [mangrove|palm|seagrass|sand|sponge ...]
 *     -> public/assets/models/{mangrove-a,mangrove-b,mangrove-c,coconut-palm,sponge}.glb and public/assets/textures/{seagrass,flats-sand,coral-sand,caprock}/
 */
import { mkdir, readFile, writeFile, access } from 'node:fs/promises';
import path from 'node:path';
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { meshopt, prune, weld } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';

const root = path.resolve(import.meta.dirname, '..'), cache = path.join(root, '.cache/polyhaven'), out = path.join(root, 'public/assets');
async function get(id, key, res = '1k', type = 'jpg') {
  const file = path.join(cache, `${id}_${key}_${res}.${type}`);
  try { await access(file); } catch {
    const headers = { 'User-Agent': 'fishing-game-asset-tool' }, info = await (await fetch(`https://api.polyhaven.com/files/${id}`, { headers })).json();
    await mkdir(cache, { recursive: true });
    await writeFile(file, Buffer.from(await (await fetch(info[key][res][type].url, { headers })).arrayBuffer()));
  }
  return file;
}
function rng(a) { return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const mix = (a, b, t) => a + (b - a) * t, TAU = Math.PI * 2;
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], sub = (a, b) => add(a, b, -1);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** Collects triangles for one material. */
class Shape {
  pos = []; nor = []; uv = []; idx = [];
  vert(p, n, u, v) { this.pos.push(...p); this.nor.push(...n); this.uv.push(u, v); return this.pos.length / 3 - 1; }
  /** A round limb along points, with one radius for each. `turns` repeats the bark around it. */
  tube(pts, radii, sides, { turns = 1, scale = 1, cap = false } = {}) {
    let side = null, len = 0, last = -1;
    pts.forEach((p, i) => {
      const t = norm(sub(pts[Math.min(i + 1, pts.length - 1)], pts[Math.max(i - 1, 0)]));
      side = norm(side ? sub(side, t.map((c) => c * (side[0] * t[0] + side[1] * t[1] + side[2] * t[2]))) : cross(t, Math.abs(t[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]));
      const up = cross(t, side), first = this.pos.length / 3;
      if (i) len += Math.hypot(...sub(p, pts[i - 1]));
      for (let s = 0; s <= sides; s++) {
        const a = (s / sides) * TAU, n = add(side.map((c) => c * Math.cos(a)), up, Math.sin(a));
        this.vert(add(p, n, radii[i]), n, (s / sides) * turns, len * scale);
      }
      if (i) for (let s = 0; s < sides; s++) this.idx.push(last + s, first + s, last + s + 1, last + s + 1, first + s, first + s + 1);
      last = first;
    });
    if (cap) { const c = this.vert(pts.at(-1), norm(sub(pts.at(-1), pts.at(-2))), 0.5, 0.5); for (let s = 0; s < sides; s++) this.idx.push(last + s, c, last + s + 1); }
  }
  /** A leaf card that stands on `p`, grows along `dir` and faces `face`. `cell` picks one of four pictures. A fold in the middle gives it depth. */
  card(p, dir, face, w, h, cell) {
    const x = norm(cross(dir, face)), n = norm(cross(x, dir)), u0 = (cell % 2) / 2, v0 = Math.floor(cell / 2) / 2, i = this.pos.length / 3;
    for (const [a, b, lift] of [[-0.5, 0, -0.1], [0, 0, 0.08], [0.5, 0, -0.1], [-0.5, 1, -0.16], [0, 1, 0], [0.5, 1, -0.16]]) this.vert(add(add(add(p, x, a * w), dir, b * h), n, lift * w), norm(add(n, x, a)), u0 + (a + 0.5) / 2, v0 + (1 - b) / 2);
    this.idx.push(i, i + 1, i + 3, i + 1, i + 4, i + 3, i + 1, i + 2, i + 4, i + 2, i + 5, i + 4);
  }
}
const curve = (a, b, c, n) => Array.from({ length: n + 1 }, (_, i) => { const t = i / n, s = 1 - t; return a.map((v, k) => v * s * s + 2 * b[k] * s * t + c[k] * t * t); });

async function save(name, parts) {
  await MeshoptEncoder.ready;
  const doc = new Document(), buf = doc.createBuffer(), scene = doc.createScene();
  for (const { name: id, shape, color, normal, mask, rough = 0.9, factor } of parts) {
    const m = doc.createMaterial(id).setRoughnessFactor(rough).setMetallicFactor(0);
    if (factor) m.setBaseColorFactor([...factor, 1]);
    if (color) m.setBaseColorTexture(doc.createTexture(id).setImage(color).setMimeType('image/webp'));
    if (normal) m.setNormalTexture(doc.createTexture(`${id}-n`).setImage(normal).setMimeType('image/webp'));
    if (mask) m.setAlphaMode('MASK').setAlphaCutoff(0.4).setDoubleSided(true);
    const acc = (type, a) => doc.createAccessor().setType(type).setArray(a).setBuffer(buf);
    const prim = doc.createPrimitive().setMaterial(m).setIndices(acc('SCALAR', new Uint32Array(shape.idx))).setAttribute('POSITION', acc('VEC3', new Float32Array(shape.pos)))
      .setAttribute('NORMAL', acc('VEC3', new Float32Array(shape.nor))).setAttribute('TEXCOORD_0', acc('VEC2', new Float32Array(shape.uv)));
    scene.addChild(doc.createNode(id).setMesh(doc.createMesh(id).addPrimitive(prim)));
  }
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
  if (doc.getRoot().listTextures().length) doc.createExtension(ALL_EXTENSIONS.find((e) => e.EXTENSION_NAME === 'EXT_texture_webp')).setRequired(true);
  await doc.transform(weld(), prune(), meshopt({ encoder: MeshoptEncoder, level: 'high' }));
  const file = path.join(out, 'models', `${name}.glb`);
  await io.write(file, doc);
  console.log(name, parts.map((p) => `${p.name} ${p.shape.idx.length / 3}`).join(', '), `${((await readFile(file)).length / 1e6).toFixed(2)} MB`);
}
const webp = (s, quality = 82) => s.webp({ quality, alphaQuality: 90, effort: 5 }).toBuffer();

// ---- Mangrove ---------------------------------------------------------------------------------------------------------

/** Cut the seven broad leaves out of the scan of a coastal shrub. Those of a red mangrove have the same shape. */
async function leaves() {
  const N = 2048, rgb = await sharp(await get('searsia_lucida', 'Diffuse', '2k')).resize(N, N).removeAlpha().raw().toBuffer();
  const a = await sharp(await get('searsia_lucida', 'Alpha', '2k', 'png')).resize(N, N).extractChannel(0).raw().toBuffer(), seen = new Uint8Array(N * N), list = [];
  for (let y = 0; y < N * 0.42; y += 6) for (let x = 0; x < N * 0.62; x += 6) {
    if (a[y * N + x] < 128 || seen[y * N + x]) continue;
    const stack = [y * N + x], px = []; seen[stack[0]] = 1;
    let x0 = N, x1 = 0, y0 = N, y1 = 0;
    while (stack.length) {
      const k = stack.pop(), i = k % N, j = (k / N) | 0; px.push(k);
      x0 = Math.min(x0, i); x1 = Math.max(x1, i); y0 = Math.min(y0, j); y1 = Math.max(y1, j);
      for (const q of [k - 1, k + 1, k - N, k + N]) if (q >= 0 && q < N * N && !seen[q] && a[q] > 60) { seen[q] = 1; stack.push(q); }
    }
    if (px.length < 8000 || px.length > 90000) continue;
    // Turn each leaf upright along its longest axis.
    let mx = 0, my = 0, xx = 0, xy = 0, yy = 0;
    for (const k of px) { mx += k % N; my += (k / N) | 0; }
    mx /= px.length; my /= px.length;
    for (const k of px) { const i = (k % N) - mx, j = ((k / N) | 0) - my; xx += i * i; xy += i * j; yy += j * j; }
    const w = x1 - x0 + 1, h = y1 - y0 + 1, buf = Buffer.alloc(w * h * 4);
    for (const k of px) { const o = (((k / N) | 0) - y0) * w + (k % N) - x0; buf[o * 4] = rgb[k * 3]; buf[o * 4 + 1] = rgb[k * 3 + 1]; buf[o * 4 + 2] = rgb[k * 3 + 2]; buf[o * 4 + 3] = a[k]; }
    const turn = 90 - (Math.atan2(2 * xy, xx - yy) / 2) * (180 / Math.PI);
    list.push(await sharp(await sharp(buf, { raw: { width: w, height: h, channels: 4 } }).rotate(turn, { background: '#0000' }).png().toBuffer()).trim().png().toBuffer());
  }
  console.log('  leaves found:', list.length);
  return list;
}

/** Four sprigs: leaves in rosettes at the ends of short twigs, dark at the back and light in front. */
async function sprigs() {
  const cut = await leaves(), r = rng(5), C = 512, layers = [];
  for (let cell = 0; cell < 4; cell++) {
    const ox = (cell % 2) * C, oy = Math.floor(cell / 2) * C, tips = [[0.5, 0.36, 1], [0.24, 0.52, 0.85], [0.77, 0.5, 0.85], [0.36, 0.74, 0.7], [0.66, 0.76, 0.7]], items = [];
    const twigs = tips.map(([x, y]) => `<path d="M${C / 2} ${C} Q${C * mix(0.5, x, 0.3)} ${C * mix(1, y, 0.6)} ${x * C} ${y * C}" stroke="#4d4030" stroke-width="6" fill="none"/>`).join('');
    items.push({ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${C}" height="${C}">${twigs}</svg>`), left: ox, top: oy });
    for (const back of [1, 0]) for (const [tx, ty, size] of tips) {
      const n = back ? 8 : 6, spin = r() * 360;
      for (let i = 0; i < n; i++) {
        const angle = spin + (i / n) * 360 + (r() - 0.5) * 24, len = Math.round(C * size * (back ? 0.27 : 0.2) * (0.85 + r() * 0.3)), a = (angle * Math.PI) / 180;
        const wide = Math.round(len * (0.4 + 0.12 * r())), old = r() < 0.012, light = (back ? 0.5 : 0.8) * (0.85 + r() * 0.35);
        const leaf = await sharp(cut[Math.floor(r() * cut.length)]).resize(wide, len, { fit: 'fill' }).modulate({ brightness: old ? light * 1.5 : light, saturation: old ? 1.5 : 1.35, hue: old ? -38 : Math.round(r() * 12) }).png().toBuffer();
        const img = await sharp(leaf).rotate(angle, { background: '#0000' }).png().toBuffer({ resolveWithObject: true });
        const cx = tx * C + Math.sin(a) * len * 0.52, cy = ty * C - Math.cos(a) * len * 0.52;
        const left = Math.round(Math.min(Math.max(cx - img.info.width / 2, 2), C - img.info.width - 2)), top = Math.round(Math.min(Math.max(cy - img.info.height / 2, 2), C - img.info.height - 2));
        items.push({ input: img.data, left: ox + left, top: oy + top });
      }
    }
    layers.push(...items);
  }
  const flat = await sharp({ create: { width: C * 2, height: C * 2, channels: 4, background: '#0000' } }).composite(layers).png().toBuffer();
  // Spread the leaf colour under the transparent parts, so that the edges do not turn dark in the distance.
  const blur = await sharp(flat).blur(14).removeAlpha().raw().toBuffer(), alpha = await sharp(flat).blur(14).extractChannel(3).raw().toBuffer(), top = await sharp(flat).raw().toBuffer();
  for (let i = 0; i < alpha.length; i++) {
    const t = top[i * 4 + 3] / 255;
    for (let c = 0; c < 3; c++) top[i * 4 + c] = Math.round(mix(alpha[i] > 20 ? Math.min(255, Math.max(blur[i * 3 + c], [40, 52, 20][c])) : [46, 60, 24][c], top[i * 4 + c], t));
  }
  return webp(sharp(top, { raw: { width: C * 2, height: C * 2, channels: 4 } }), 86);
}

async function bark(id, w, h, change = {}, region = null) {
  const cutout = (s) => (region ? s.extract(region) : s);
  return {
    color: await webp(cutout(sharp(await get(id, 'Diffuse'))).resize(w, h).modulate(change)),
    normal: await webp(cutout(sharp(await get(id, 'nor_gl'))).resize(w, h), 80),
  };
}

/** Red mangrove: arching prop roots that stand in the water, and a dense, lumpy crown cut off flat above the tide. */
function mangrove(seed, { height, spread, roots, cards, drops = 0 }) {
  const r = rng(seed), wood = new Shape(), leaf = new Shape(), base = height * 0.24;
  const trunks = Array.from({ length: 3 }, (_, i) => { const a = (i / 3) * TAU + r(), d = spread * 0.12; return [Math.cos(a) * d, base * (0.8 + r() * 0.5), Math.sin(a) * d]; });
  // Lumps of the crown, on the outside of a flattened dome.
  const lumps = [];
  for (let i = 0; i < 40; i++) {
    const v = (i + 0.5) / 40, a = i * 2.39996 + r() * 0.5, up = v ** 1.1, ring = Math.sqrt(1 - up * up * 0.92), R = spread * (0.68 + 0.26 * r());
    lumps.push({ c: [Math.cos(a) * ring * R, mix(height * 0.27, height * 0.84, up) + (r() - 0.5) * 0.35, Math.sin(a) * ring * R], s: spread * mix(0.3, 0.24, up) * (0.8 + r() * 0.45) });
  }
  for (const [i, l] of lumps.entries()) {
    const t = trunks[i % 3], mid = [t[0] + l.c[0] * 0.3, mix(t[1], l.c[1], 0.6) + 0.2, t[2] + l.c[2] * 0.3], n = 5, w = 0.035 + 0.03 * r();
    wood.tube(curve(t, mid, l.c, n), Array.from({ length: n + 1 }, (_, k) => mix(w * 1.3, 0.011, (k / n) ** 0.8)), 5, { scale: 0.8 });
  }
  for (const t of trunks) wood.tube(curve([t[0] * 0.6, 0.15, t[2] * 0.6], [t[0] * 0.7, base * 0.7, t[2] * 0.7], [t[0], t[1] + height * 0.3, t[2]], 6), [0.05, 0.075, 0.095, 0.09, 0.08, 0.065, 0.045].map((q) => q * (height / 4)), 7, { turns: 1, scale: 0.8 });
  // Prop roots leave the trunk high up, arch outwards and go straight down into the bed. Many fork on the way.
  for (let i = 0; i < roots; i++) {
    const t = trunks[i % 3], a = i * 2.39996 + r() * 0.6, reach = spread * mix(0.18, 0.74, Math.sqrt((i + 0.5) / roots)) * (0.85 + r() * 0.3), y0 = base * (0.35 + r() * 1.1), w = 0.017 + r() * 0.014;
    const start = [t[0] * 0.8, y0, t[2] * 0.8], foot = [t[0] + Math.cos(a) * reach, -0.75, t[2] + Math.sin(a) * reach], arch = [t[0] + Math.cos(a) * reach * 0.93, y0 * 1.12 + 0.12, t[2] + Math.sin(a) * reach * 0.93];
    const pts = curve(start, arch, foot, 9);
    for (const p of pts.slice(1, -1)) { p[0] += (r() - 0.5) * 0.05; p[2] += (r() - 0.5) * 0.05; }
    wood.tube(pts, pts.map((_, k) => w * mix(1.35, 0.85, k / 9)), 5, { scale: 0.9 });
    if (r() < 0.6) {
      const from = pts[4 + Math.floor(r() * 2)], b = a + (r() - 0.5) * 2.2, d = 0.25 + r() * 0.4, end = [from[0] + Math.cos(b) * d, -0.75, from[2] + Math.sin(b) * d];
      wood.tube(curve(from, [end[0], from[1] + 0.05, end[2]], end, 5), [w * 0.95, w * 0.9, w * 0.8, w * 0.75, w * 0.7, w * 0.7], 4, { scale: 0.9 });
    }
  }
  // Roots that hang from the branches and have not reached the bed yet.
  for (let i = 0; i < drops; i++) {
    const l = lumps[Math.floor(r() * 16)], x = l.c[0] * (0.75 + r() * 0.25), z = l.c[2] * (0.75 + r() * 0.25), y = l.c[1], end = r() < 0.5 ? -0.7 : 0.1 + r() * 0.35;
    wood.tube([[x, y, z], [x + 0.03, mix(y, end, 0.5), z + (r() - 0.5) * 0.06], [x + (r() - 0.5) * 0.08, end, z]], [0.009, 0.009, 0.011], 4, { cap: true });
  }
  const floor = height * 0.155;
  for (let i = 0; i < cards; i++) {
    const l = lumps[i % lumps.length], v = 1 - 2 * r(), a = r() * TAU, q = Math.sqrt(1 - v * v), d = [Math.cos(a) * q, v, Math.sin(a) * q], out0 = norm([l.c[0], (l.c[1] - height * 0.3) * 1.2, l.c[2]]);
    if (d[0] * out0[0] + d[1] * out0[1] + d[2] * out0[2] < -0.25) continue; // nobody sees the inside
    const p = add(l.c, [d[0], d[1] * 0.8, d[2]], l.s * (0.72 + 0.34 * r()));
    if (p[1] < floor) p[1] = floor + r() * 0.12;
    const dir = norm(add(add(d, [0, 0.55, 0]), [r() - 0.5, r() - 0.5, r() - 0.5], 0.9)), face = norm(add(add(d, [0, 0.4, 0]), [r() - 0.5, r() - 0.5, r() - 0.5], 0.8)), s = (0.3 + r() * 0.17) * (0.75 + height * 0.075);
    leaf.card(add(p, dir, -s * 0.45), dir, face, s, s, Math.floor(r() * 4));
  }
  return { wood, leaf };
}

// ---- Coconut palm -----------------------------------------------------------------------------------------------------

/** Half a frond with the midrib at the lower edge: green in the lower half of the picture, dry in the upper. */
async function frond() {
  const W = 1024, H = 256, r = rng(8), halves = [];
  for (const dry of [false, true]) {
    let s = '';
    for (let pass = 0; pass < 2; pass++) for (let x = 40 + pass * 6; x < W - 14; x += 13) {
      const t = x / W, len = H * 0.96 * Math.sin(Math.PI * Math.min(1, 0.16 + t * 0.86)) ** 0.55 * (0.76 + r() * 0.24) * (t > 0.93 ? 0.6 : 1), lean = mix(0.12, 1.0, t ** 1.4) + (r() - 0.5) * 0.1, wide = mix(5.6, 4, t) * (pass ? 1 : 0.8) * (dry ? 0.75 : 1);
      if (dry && r() < 0.25) continue;
      const tx = Math.min(W - 3, x + Math.sin(lean) * len), ty = H - Math.cos(lean) * len, bx = x + Math.sin(lean) * len * 0.45, by = H - Math.cos(lean) * len * 0.5, k = pass ? 1 : 0.62, tone = k * (0.8 + r() * 0.4);
      const c = dry ? [150 * tone, 112 * tone, 66 * tone] : [mix(92, 124, t) * tone, mix(122, 142, t) * tone, 44 * tone], css = (q) => `rgb(${c.map((v) => Math.min(255, Math.round(v * q))).join()})`;
      s += `<path d="M${x - wide / 2} ${H} L${bx - wide / 2} ${by} L${tx} ${ty} L${bx} ${by} L${x} ${H}Z" fill="${css(1.12)}"/><path d="M${x + wide / 2} ${H} L${bx + wide / 2} ${by} L${tx} ${ty} L${bx} ${by} L${x} ${H}Z" fill="${css(0.78)}"/>`;
    }
    s += `<path d="M0 ${H} L0 ${H - 13} L${W} ${H - 3} L${W} ${H}Z" fill="${dry ? '#9a7a4c' : '#a3a552'}"/>`;
    halves.push(await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${s}</svg>`)).png().toBuffer());
  }
  const img = await sharp({ create: { width: W, height: H * 2, channels: 4, background: { r: 92, g: 98, b: 42, alpha: 0 } } }).composite([{ input: halves[1], left: 0, top: 0 }, { input: halves[0], left: 0, top: H }]).raw().toBuffer();
  for (let i = 0; i < W * H * 2; i++) if (!img[i * 4 + 3]) { const c = i < W * H ? [120, 90, 54] : [82, 98, 36]; for (let k = 0; k < 3; k++) img[i * 4 + k] = c[k]; }
  return webp(sharp(img, { raw: { width: W, height: H * 2, channels: 4 } }), 88);
}
function palm(seed, { height, lean, fronds }) {
  const r = rng(seed), trunk = new Shape(), leaf = new Shape(), nut = new Shape(), n = 18;
  const pts = curve([0, -0.3, 0], [lean * 0.75, height * 0.42, 0], [lean, height, 0.1], n), top = pts.at(-1);
  trunk.tube(pts, pts.map((_, i) => mix(0.15, 0.095, i / n) + 0.13 * Math.exp(-i * 1.1) + 0.03 * (i === n)), 12, { turns: 1, scale: 0.75, cap: true });
  for (let f = 0; f < fronds + 5; f++) {
    // Young fronds stand up in the middle, old ones hang, and the dry ones lie against the trunk.
    const dry = f >= fronds, age = dry ? 1.12 + r() * 0.1 : f / fronds, a = f * 2.39996 + r() * 0.3, len = (dry ? 2.6 : mix(2.6, 4.3, Math.min(1, age * 2.2))) * (0.9 + r() * 0.2), rise = mix(1.35, -0.5, age ** 0.85) - (dry ? 0.35 : 0), sag = mix(0.6, 1.15, age) * (dry ? 0.5 : 1);
    const S = 11, line = [];
    let p = add(top, [Math.cos(a) * 0.06, 0.06, Math.sin(a) * 0.06]), e = rise;
    for (let i = 0; i <= S; i++) { line.push(p); const step = len / S; p = add(p, [Math.cos(a) * Math.cos(e) * step, Math.sin(e) * step, Math.sin(a) * Math.cos(e) * step]); e = Math.max(-1.52, e - (sag * 1.9 * (i / S + 0.25)) / S); }
    const side0 = [-Math.sin(a), 0, Math.cos(a)], twist = (r() - 0.5) * 0.7;
    for (const s of [-1, 1]) {
      let last = -1;
      for (let i = 0; i <= S; i++) {
        const t = norm(sub(line[Math.min(S, i + 1)], line[Math.max(0, i - 1)])), up = norm(cross(side0, t)).map((c, k, u) => (u[1] < 0 ? -c : c)), hang = mix(0.35, 0.95, age) + 0.25 * (i / S), roll = twist * (i / S) * s;
        const d = norm(add(side0.map((c) => c * s * Math.cos(hang + roll)), add(up.map((c) => -c * 0.45 * Math.sin(hang + roll)), [0, -0.75 * Math.sin(hang + roll), 0]))), nn = norm(cross(t, d)).map((c) => c * s), w = 0.82 * (dry ? 0.7 : 1), u = i / S, first = leaf.pos.length / 3;
        const v1 = dry ? 0.499 : 0.999, v0 = dry ? 0.012 : 0.512;
        leaf.vert(line[i], nn[1] < 0 && !dry ? nn.map((c) => -c) : nn, u, v1);
        const bow = add(add(line[i], d, w * 0.55), up, 0.05); leaf.vert(bow, nn, u, mix(v1, v0, 0.55));
        leaf.vert(add(add(line[i], d, w * 0.93), [0, -0.13, 0]), nn, u, v0);
        if (i) for (const k of [0, 1]) leaf.idx.push(last + k, first + k, last + k + 1, last + k + 1, first + k, first + k + 1);
        last = first;
      }
    }
  }
  for (let i = 0; i < 9; i++) {
    const a = i * 2.39996, c = add(top, [Math.cos(a) * 0.2, -0.16 - r() * 0.22, Math.sin(a) * 0.2]), R = 0.1 + r() * 0.02, first = nut.pos.length / 3;
    for (let j = 0; j <= 6; j++) for (let k = 0; k <= 8; k++) { const v = (j / 6) * Math.PI, u = (k / 8) * TAU, d = [Math.sin(v) * Math.cos(u), Math.cos(v), Math.sin(v) * Math.sin(u)]; nut.vert(add(c, [d[0], d[1] * 1.25, d[2]], R), d, k / 8, j / 6); if (j && k) { const b = first + j * 9 + k; nut.idx.push(b - 10, b - 1, b - 9, b - 9, b - 1, b); } }
  }
  return { trunk, leaf, nut };
}

// ---- Seabed -----------------------------------------------------------------------------------------------------------

/** Turtle grass from above: strap leaves combed by the tide, old ones brown and dusted with lime. */
async function seagrass() {
  const N = 1024, dir = path.join(out, 'textures/seagrass');
  const paint = async (color) => {
    const q = rng(77); let s = `<rect width="${N}" height="${N}" fill="${color ? '#2a2a18' : '#000'}"/>`;
    const total = 5200;
    for (let i = 0; i < total; i++) {
      const x = q() * N, y = q() * N, a = 0.5 + (q() - 0.5) * 1.7 + 0.4 * Math.sin((x / N) * TAU) * Math.cos((y / N) * TAU), len = 60 + q() * 95, w = 4 + q() * 3.2, bend = (q() - 0.5) * 50, kind = q(), k = mix(0.35, 1.1, (i / total) ** 0.8) * (0.8 + q() * 0.4);
      const c = kind < 0.62 ? [92, 106, 46] : kind < 0.86 ? [118, 108, 62] : [150, 144, 112], h = Math.round(255 * mix(0.15, 1, i / total));
      const ex = Math.cos(a) * len, ey = Math.sin(a) * len, mx = ex / 2 - Math.sin(a) * bend, my = ey / 2 + Math.cos(a) * bend, stroke = color ? `rgb(${c.map((v) => Math.min(255, Math.round(v * k))).join()})` : `rgb(${h},${h},${h})`;
      for (const ox of [0, -N, N]) for (const oy of [0, -N, N]) {
        const X = x + ox, Y = y + oy;
        if (X < -170 || X > N + 170 || Y < -170 || Y > N + 170) continue;
        s += `<path d="M${X.toFixed(1)} ${Y.toFixed(1)}q${mx.toFixed(1)} ${my.toFixed(1)} ${ex.toFixed(1)} ${ey.toFixed(1)}" stroke="${stroke}" stroke-width="${w.toFixed(1)}" stroke-linecap="round" fill="none"/>`;
      }
    }
    return sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${N}" height="${N}">${s}</svg>`), { unlimited: true }).removeAlpha();
  };
  await mkdir(dir, { recursive: true });
  await (await paint(true)).webp({ quality: 80, effort: 5 }).toFile(path.join(dir, 'color.webp'));
  const hgt = await (await paint(false)).extractChannel(0).raw().toBuffer(), at = (x, y) => hgt[((y + N) % N) * N + ((x + N) % N)], nrm = Buffer.alloc(N * N * 3), arm = Buffer.alloc(N * N * 3);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const v = norm([(at(x - 1, y) - at(x + 1, y)) / 110, (at(x, y + 1) - at(x, y - 1)) / 110, 1]), k = (y * N + x) * 3;
    for (let c = 0; c < 3; c++) nrm[k + c] = Math.round(v[c] * 127.5 + 127.5);
    arm[k] = 90 + at(x, y) * 0.64; arm[k + 1] = 205; arm[k + 2] = 0;
  }
  const raw = { raw: { width: N, height: N, channels: 3 } };
  await sharp(nrm, raw).webp({ quality: 84, effort: 5 }).toFile(path.join(dir, 'normal.webp'));
  await sharp(arm, raw).webp({ quality: 74, effort: 5 }).toFile(path.join(dir, 'arm.webp'));
  console.log('seagrass painted');
}

/** Scans of sand and coral rock, turned to the pale colour of ground coral and shell. `keep` is how much of the old hue stays. */
async function pale(name, id, to, keep, contrast = 1) {
  const dir = path.join(out, 'textures', name), N = 1024, px = await sharp(await get(id, 'Diffuse')).resize(N, N).removeAlpha().raw().toBuffer(), mean = [0, 0, 0];
  for (let i = 0; i < px.length; i++) mean[i % 3] += px[i] / (N * N);
  const all = (mean[0] + mean[1] + mean[2]) / 3;
  for (let i = 0; i < px.length; i += 3) {
    const l = ((px[i] + px[i + 1] + px[i + 2]) / 3 / all) ** contrast;
    for (let c = 0; c < 3; c++) px[i + c] = Math.min(255, to[c] * mix(l, px[i + c] / mean[c], keep));
  }
  await mkdir(dir, { recursive: true });
  await sharp(px, { raw: { width: N, height: N, channels: 3 } }).webp({ quality: 82, effort: 5 }).toFile(path.join(dir, 'color.webp'));
  for (const [map, key, q] of [['normal', 'nor_gl', 86], ['arm', 'arm', 76]]) await sharp(await get(id, key)).resize(N, N).webp({ quality: q, smartSubsample: true, effort: 5 }).toFile(path.join(dir, `${map}.webp`));
  console.log(name, 'painted');
}

/** Loggerhead sponge: a squat, dark barrel with a sunken top. */
function sponge() {
  const s = new Shape(), A = 28, B = 14, wob = (a, y) => 1 + 0.09 * Math.sin(a * 3 + y * 4) + 0.05 * Math.sin(a * 7 - y * 9 + 1) + 0.03 * Math.sin(a * 13 + y * 17);
  const prof = (t) => (t < 0.62 ? [mix(0.27, 0.36, Math.sin((t / 0.62) * 2)), mix(-0.05, 0.36, t / 0.62)] : t < 0.75 ? [mix(0.345, 0.27, (t - 0.62) / 0.13), 0.36 + 0.04 * Math.sin(((t - 0.62) / 0.13) * Math.PI)] : [mix(0.27, 0, (t - 0.75) / 0.25), mix(0.36, 0.2, Math.sin((((t - 0.75) / 0.25) * Math.PI) / 2))]);
  for (let j = 0; j <= B; j++) for (let i = 0; i <= A; i++) { const a = (i / A) * TAU, [R, y] = prof(j / B), k = wob((i % A) / A * TAU, y); s.vert([Math.cos(a) * R * k, y, Math.sin(a) * R * k], [0, 1, 0], (i / A) * 9, (j / B) * 5); if (i && j) { const b = j * (A + 1) + i; s.idx.push(b - A - 2, b - 1, b - A - 1, b - A - 1, b - 1, b); } }
  const n = new Float32Array(s.pos.length);
  for (let i = 0; i < s.idx.length; i += 3) { const q = s.idx.slice(i, i + 3), P = q.map((v) => s.pos.slice(v * 3, v * 3 + 3)), f = cross(sub(P[1], P[0]), sub(P[2], P[0])); for (const v of q) for (let c = 0; c < 3; c++) n[v * 3 + c] += f[c]; }
  for (let j = 0; j <= B; j++) for (let c = 0; c < 3; c++) { const a = (j * (A + 1)) * 3 + c, b = a + A * 3; n[a] = n[b] = n[a] + n[b]; }
  for (let i = 0; i < n.length; i += 3) { const v = norm([n[i], n[i + 1], n[i + 2]]); s.nor[i] = v[0]; s.nor[i + 1] = v[1]; s.nor[i + 2] = v[2]; }
  return s;
}

const want = process.argv.slice(2), on = (k) => !want.length || want.includes(k);
if (on('mangrove')) {
  const color = await sprigs(), wood = await bark('searsia_lucida', 256, 512, { saturation: 0.55, brightness: 1.05 }, { left: 680, top: 60, width: 330, height: 900 });
  for (const [name, seed, o] of [
    ['mangrove-a', 11, { height: 5, spread: 3.1, roots: 34, cards: 3600, drops: 9 }],
    ['mangrove-b', 23, { height: 3.3, spread: 2.5, roots: 30, cards: 2500, drops: 6 }],
    ['mangrove-c', 37, { height: 1.7, spread: 1.1, roots: 13, cards: 800 }],
  ]) {
    const m = mangrove(seed, o);
    await save(name, [{ name: 'mangrove_bark', shape: m.wood, ...wood, rough: 0.85 }, { name: 'mangrove_leaves', shape: m.leaf, color, mask: true, rough: 0.8 }]);
  }
}
if (on('palm')) {
  const color = await frond(), b = await bark('palm_tree_bark', 512, 512, { saturation: 0.6, brightness: 1.1 });
  for (const [name, seed, o] of [['coconut-palm', 4, { height: 7.6, lean: 1.9, fronds: 24 }]]) {
    const p = palm(seed, o);
    await save(name, [{ name: 'palm_trunk', shape: p.trunk, ...b }, { name: 'palm_leaves', shape: p.leaf, color, mask: true, rough: 0.5 }, { name: 'coconut', shape: p.nut, factor: [0.2, 0.21, 0.05], rough: 0.5 }]);
  }
}
if (on('seagrass')) await seagrass();
if (on('sand')) {
  await pale('flats-sand', 'playground_sand', [206, 199, 180], 0.35, 0.8);
  await pale('coral-sand', 'shell_floor_01', [214, 204, 184], 0.6, 1.15);
  await pale('caprock', 'coral_mud_01', [168, 160, 142], 0.4);
}
if (on('sponge')) await save('sponge', [{ name: 'sponge', shape: sponge(), ...(await bark('rock_pitted_mossy', 512, 512, { saturation: 0.7, brightness: 0.45 })) }]);
