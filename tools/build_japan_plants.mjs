#!/usr/bin/env node
/**
 * Grow the plants of a Japanese mountain valley in autumn: maples, a golden katsura, bamboo grass, pampas grass and fallen leaves.
 * Everything is made here from numbers, except the bark, which is a CC0 texture from Poly Haven.
 *
 *   node tools/build_japan_plants.mjs [name ...]   -> public/assets/models/<name>.glb
 *
 * Behind a proxy, set NODE_USE_ENV_PROXY=1.
 */
import { access, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { meshopt } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';

const root = path.resolve(import.meta.dirname, '..'), cache = path.join(root, '.cache/polyhaven'), out = path.join(root, 'public/assets/models');
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });

// ---- Numbers and vectors
function rng(a) { return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const mul = (a, k) => a.map((v) => v * k);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); };
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const css = (c) => `rgb(${c.map((v) => Math.round(Math.max(0, Math.min(255, v)))).join()})`;
const linear = (c) => c.map((v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });

// ---- Leaves, drawn as vectors. The base is at 0,0 and the leaf points to -y. The length is about 1.
/** Hand-shaped leaf with narrow, pointed lobes. */
function maple(r) {
  const lobes = [[-128, 0.42], [-84, 0.72], [-41, 0.92], [0, 1], [41, 0.92], [84, 0.72], [128, 0.42]].map(([a, l]) => [((a + (r() - 0.5) * 9) * Math.PI) / 180, l * (0.92 + r() * 0.16)]);
  const at = (a, l) => [Math.sin(a) * l, -Math.cos(a) * l], f = (p) => p.map((v) => v.toFixed(3)).join(' ');
  let d = 'M0 0.04';
  lobes.forEach(([a, l], i) => {
    const before = i ? (a + lobes[i - 1][0]) / 2 : a - 0.42, after = i < 6 ? (a + lobes[i + 1][0]) / 2 : a + 0.42, valley = (i ? Math.min(l, lobes[i - 1][1]) : l) * (i ? 0.36 : 0.2);
    d += `L${f(at(before, valley))}`;
    // A little saw edge on both sides of the lobe.
    for (const k of [0.45, 0.62, 0.78]) { const w = 0.19 * (1 - k) * 1.35 + 0.02; d += `L${f(at(a - w / k * 0.62, l * k))}L${f(at(a - w / k * 0.44, l * k * 0.985))}`; }
    d += `L${f(at(a, l))}`;
    for (const k of [0.78, 0.62, 0.45]) { const w = 0.19 * (1 - k) * 1.35 + 0.02; d += `L${f(at(a + w / k * 0.44, l * k * 0.985))}L${f(at(a + w / k * 0.62, l * k))}`; }
    if (i === 6) d += `L${f(at(after, l * 0.2))}`;
  });
  return { d: `${d}Z`, veins: lobes.map(([a, l]) => `M0 0L${f(at(a, l * 0.9))}`).join('') };
}
/** Round heart-shaped leaf of the katsura. */
function heart(r) {
  const w = 0.44 + r() * 0.06;
  let veins = 'M0 0L0 -0.9';
  for (const s of [-1, 1]) for (const [k, u] of [[0.02, 0.5], [0.2, 0.66], [0.42, 0.8]]) veins += `M0 ${-k}Q${s * w * 0.5} ${-k - 0.12} ${s * w * (0.92 - k * 0.6)} ${-u}`;
  return { d: `M0 0C${-w * 0.5} 0.16 ${-w * 1.15} -0.1 ${-w} -0.42C${-w * 0.86} -0.74 ${-w * 0.3} -0.86 0 -1C${w * 0.3} -0.86 ${w * 0.86} -0.74 ${w} -0.42C${w * 1.15} -0.1 ${w * 0.5} 0.16 0 0Z`, veins };
}
/** Plain oval leaf. */
function oval(r) {
  const w = 0.26 + r() * 0.08;
  let veins = 'M0 0L0 -0.95';
  for (const s of [-1, 1]) for (const k of [0.2, 0.4, 0.6]) veins += `M0 ${-k}L${s * w * 0.8} ${-k - 0.16}`;
  return { d: `M0 0C${-w * 1.4} -0.25 ${-w * 1.1} -0.75 0 -1C${w * 1.1} -0.75 ${w * 1.4} -0.25 0 0Z`, veins };
}
let ids = 0;
function leaf(shape, r, x, y, deg, size, [heartTone, rim], shade) {
  const { d, veins } = shape(r), id = `g${ids++}`, squash = 0.62 + 0.38 * r(); // seen at an angle
  const inner = mul(heartTone, shade), outer = mul(rim, shade * (0.9 + r() * 0.2));
  return `<radialGradient id="${id}" gradientUnits="userSpaceOnUse" cx="${(r() - 0.5) * 0.5}" cy="-0.2" r="0.95"><stop offset="0" stop-color="${css(inner)}"/><stop offset="1" stop-color="${css(outer)}"/></radialGradient>`
    + `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${deg.toFixed(1)}) scale(${(size * squash).toFixed(1)} ${size.toFixed(1)})"><path d="M0 0L0 0.3" stroke="${css(mul(outer, 0.6))}" stroke-width="0.03"/><path d="${d}" fill="url(#${id})"/><path d="${veins}" fill="none" stroke="${css(mix(outer, [255, 235, 190], 0.35))}" stroke-opacity="0.45" stroke-width="0.017"/></g>`;
}
const pick = (tones, r) => { const [a, b] = tones[Math.floor(r() * tones.length)]; return [hex(a), hex(b)]; };

/** Four flat sprays of twigs with leaves in one picture. Each grows from the middle of the lower edge of its quarter. */
async function sprayAtlas(k, seed) {
  const N = 1024, C = 512, r = rng(seed);
  let body = '';
  for (let q = 0; q < 4; q++) {
    const twigs = [], leaves = [];
    const grow = (x, y, a, len, depth) => {
      const n = Math.max(3, Math.round(len / 34));
      let px = x, py = y;
      for (let i = 1; i <= n; i++) {
        a += (r() - 0.5) * 14;
        const nx = px + Math.sin((a * Math.PI) / 180) * (len / n), ny = py - Math.cos((a * Math.PI) / 180) * (len / n);
        twigs.push(`<path d="M${px.toFixed(1)} ${py.toFixed(1)}L${nx.toFixed(1)} ${ny.toFixed(1)}" stroke="${k.twig}" stroke-width="${((3.4 - depth) * (1 - (i / n) * 0.5)).toFixed(2)}" stroke-linecap="round"/>`);
        px = nx; py = ny;
        if (depth < 2 && i < n) for (const s of [-1, 1]) if (r() < 0.86) grow(px, py, a + s * (38 + r() * 20), len * (0.56 - 0.2 * (i / n)) * (0.8 + r() * 0.4), depth + 1);
        if (depth > 0 || i > 1) for (const s of i === n ? [-1, 0, 1] : [-1, 1]) if (r() < k.leafy) leaves.push([px, py, a + s * (55 + r() * 35) + (r() - 0.5) * 30, k.leaf * (0.72 + r() * 0.5)]);
      }
    };
    grow(C / 2, C - 6, 0, C * 0.74, 0);
    leaves.sort(() => r() - 0.5);
    const inside = [];
    for (const l of leaves) if (l[0] > 44 && l[0] < C - 44 && l[1] > 48 && l[1] < C - 14 && !inside.some((o) => Math.hypot(o[0] - l[0], o[1] - l[1]) < k.leaf * 0.42)) inside.push(l);
    body += `<svg x="${(q % 2) * C}" y="${(q >> 1) * C}" width="${C}" height="${C}" viewBox="0 0 ${C} ${C}">${twigs.join('')}${inside.map(([x, y, a, s], i) => leaf(k.shape, r, x, y, a, s, pick(k.tones, r), 0.55 + 0.55 * (i / inside.length))).join('')}</svg>`;
  }
  return picture(`<svg xmlns="http://www.w3.org/2000/svg" width="${N}" height="${N}">${body}</svg>`, N, k.twig);
}
/** Draw it, and fill the clear parts with leaf colour so that no dark rims appear in the distance. */
async function picture(svg, N, fallback) {
  const { data } = await sharp(Buffer.from(svg)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let s = [0, 0, 0], n = 0;
  for (let i = 0; i < data.length; i += 4) if (data[i + 3] > 200) { s[0] += data[i]; s[1] += data[i + 1]; s[2] += data[i + 2]; n++; }
  const mean = n ? s.map((v) => v / n) : hex(fallback);
  for (let i = 0; i < data.length; i += 4) { const a = data[i + 3] / 255; for (let c = 0; c < 3; c++) data[i + c] = Math.round(data[i + c] * a + mean[c] * (1 - a)); }
  return sharp(data, { raw: { width: N, height: N, channels: 4 } }).webp({ quality: 82, alphaQuality: 90, effort: 5 }).toBuffer();
}

// ---- Geometry
class Mesh {
  p = []; n = []; uv = []; c = []; i = [];
  vert(p, n, uv, c) { this.p.push(...p); this.n.push(...n); if (uv) this.uv.push(...uv); if (c) this.c.push(...c); return this.p.length / 3 - 1; }
  quad(a, b, c, d) { this.i.push(a, b, c, b, d, c); }
}
/** Round branch along a list of [point, radius]. */
function tube(m, line, sides, tile) {
  let ref = [0.3, 0.1, 1], v = 0, last = null;
  line.forEach(([p, rad], k) => {
    const t = unit(add(line[Math.min(k + 1, line.length - 1)][0], line[Math.max(k - 1, 0)][0], -1)), s = unit(cross(t, ref)), u = cross(s, t);
    ref = unit(cross(s, t).map((x) => x)); ref = u;
    if (k) v += Math.hypot(...add(p, line[k - 1][0], -1));
    const ring = [], around = Math.max(1, Math.round((6.28 * line[0][1]) / tile));
    for (let j = 0; j <= sides; j++) { const a = (j / sides) * 6.28319, n = add(mul(s, Math.cos(a)), u, Math.sin(a)); ring.push(m.vert(add(p, n, rad), n, [(j / sides) * around, v / tile])); }
    if (last) for (let j = 0; j < sides; j++) m.i.push(last[j], last[j + 1], ring[j], last[j + 1], ring[j + 1], ring[j]);
    last = ring;
  });
}
/** A spray of leaves: a card that hangs a little. */
function spray(m, p, dir, size, droop, r) {
  const q = Math.floor(r() * 4), u0 = (q % 2) * 0.5, v0 = (q >> 1) * 0.5;
  let side = unit(cross(dir, [0, 1, 0]));
  const roll = (r() - 0.5) * 1.5, upish = cross(side, dir);
  side = unit(add(mul(side, Math.cos(roll)), upish, Math.sin(roll)));
  let at = p, d = dir, row = null;
  const flip = r() < 0.5;
  for (let k = 0; k <= 2; k++) {
    const n = unit(cross(side, d)), v = v0 + 0.5 * (1 - k / 2);
    const a = m.vert(add(at, side, -size / 2), n, [u0 + (flip ? 0.5 : 0), v]), b = m.vert(add(at, side, size / 2), n, [u0 + (flip ? 0 : 0.5), v]);
    if (row) m.quad(row[0], row[1], a, b);
    row = [a, b];
    at = add(at, d, size / 2); d = unit(add(d, [0, -droop, 0]));
  }
}

function tree(k, seed) {
  const r = rng(seed), wood = new Mesh(), leaves = new Mesh();
  const branch = (p, dir, len, rad, level) => {
    const L = k.levels[level], line = [[p, rad]], n = L.segments;
    const kids = [];
    let d = dir, at = p;
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      d = unit([d[0] + (r() - 0.5) * L.bend, d[1] + (r() - 0.5) * L.bend * 0.6 + L.rise, d[2] + (r() - 0.5) * L.bend]);
      at = add(at, d, len / n);
      const rr = Math.max(rad * (1 - t * L.taper), 0.004);
      line.push([at, rr]);
      if (t >= L.from - 1e-6) kids.push([at, d, rr, t]);
    }
    if (level === 0) { // roots flare into the ground
      line[0][1] = rad * 1.55; line.splice(1, 0, [add(p, dir, Math.min(0.35, len / n / 2)), rad * 1.05]); line.unshift([add(p, dir, -0.5), rad * 1.9]);
    }
    // Thin branches need few rings.
    if (level < 3) tube(wood, level < 2 ? line : line.filter((_, i) => i % 3 === 0 || i === line.length - 1), L.sides, k.barkTile);
    const next = k.levels[level + 1];
    if (next) {
      let a = r() * 6.283;
      for (let c = 0; c < L.children; c++) {
        const [q, dd, rr, t] = kids[Math.min(kids.length - 1, Math.floor(((c + r() * 0.8) / L.children) * kids.length))];
        a += 2.39996 + (r() - 0.5) * 0.7;
        const s = unit(cross(dd, Math.abs(dd[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), u = cross(s, dd), open = next.angle * (0.8 + r() * 0.4);
        let o = add(mul(s, Math.cos(a)), u, Math.sin(a));
        if (level > 0) o = unit([o[0], o[1] * next.flat, o[2]]); // branches spread in layers
        branch(q, unit(add(mul(dd, Math.cos(open)), o, Math.sin(open))), len * next.length * (1 - k.cone * t) * (0.75 + r() * 0.5), Math.min(rr * 0.8, rad * next.thick), level + 1);
      }
    }
    if (level >= 2) for (const [q, dd, , t] of kids) if (r() < k.cover) {
      const a = r() * 6.283, out = unit([dd[0] + Math.cos(a) * 0.8, dd[1] * 0.5 + (r() - 0.35) * 0.5, dd[2] + Math.sin(a) * 0.8]);
      spray(leaves, add(q, out, -k.spray * 0.08), out, k.spray * (0.75 + r() * 0.5) * (1 - 0.15 * t), 0.35 + r() * 0.35, r);
    }
  };
  const stems = k.stems ?? 1;
  for (let i = 0; i < stems; i++) { const a = (i / stems) * 6.283 + r(), tilt = stems > 1 ? 0.28 + r() * 0.2 : 0.05; branch([Math.cos(a) * (stems > 1 ? 0.12 : 0), 0, Math.sin(a) * (stems > 1 ? 0.12 : 0)], unit([Math.cos(a) * tilt, 1, Math.sin(a) * tilt]), k.trunk * (0.85 + r() * 0.3), k.girth * (1 - 0.18 * i), 0); }
  return { wood, leaves };
}

const MAPLE = {
  shape: maple, twig: '#4a3428', leaf: 56, leafy: 0.42, spray: 0.56, cover: 1, barkTile: 0.7, bark: 'trident_maple_bark', cone: 0.35,
  trunk: 3.7, girth: 0.13, stems: 3,
  levels: [
    { segments: 7, bend: 0.3, rise: 0.03, taper: 0.88, sides: 8, from: 0.38, children: 6 },
    { segments: 6, bend: 0.36, rise: 0.05, taper: 0.7, sides: 5, from: 0.25, children: 7, angle: 0.85, flat: 0.6, length: 0.8, thick: 0.55 },
    { segments: 5, bend: 0.4, rise: 0.0, taper: 0.8, sides: 3, from: 0.2, children: 4, angle: 0.8, flat: 0.45, length: 0.55, thick: 0.5 },
    { segments: 3, bend: 0.4, rise: -0.02, taper: 0.8, sides: 3, from: 0.3, children: 0, angle: 0.8, flat: 0.35, length: 0.6, thick: 0.5 },
  ],
};
const KATSURA = {
  shape: heart, twig: '#4f4030', leaf: 46, leafy: 0.4, spray: 0.78, cover: 0.8, barkTile: 1.1, bark: 'trident_maple_bark', cone: 0.55,
  trunk: 12.5, girth: 0.24,
  levels: [
    { segments: 10, bend: 0.13, rise: 0.06, taper: 0.9, sides: 9, from: 0.2, children: 26 },
    { segments: 6, bend: 0.22, rise: 0.09, taper: 0.8, sides: 4, from: 0.2, children: 8, angle: 0.8, flat: 1, length: 0.42, thick: 0.45 },
    { segments: 4, bend: 0.35, rise: 0.02, taper: 0.8, sides: 3, from: 0.25, children: 3, angle: 0.8, flat: 0.6, length: 0.5, thick: 0.5 },
    { segments: 2, bend: 0.4, rise: 0, taper: 0.8, sides: 3, from: 0.4, children: 0, angle: 0.8, flat: 0.5, length: 0.6, thick: 0.5 },
  ],
};
/** Wild azalea and lacquer bushes along the bank. */
const BUSH = {
  shape: oval, twig: '#4a372c', leaf: 40, leafy: 0.5, spray: 0.42, cover: 1, barkTile: 0.5, bark: 'trident_maple_bark', cone: 0.2,
  trunk: 0.75, girth: 0.02, stems: 6,
  levels: [
    { segments: 3, bend: 0.4, rise: 0.02, taper: 0.7, sides: 4, from: 0.3, children: 4 },
    { segments: 3, bend: 0.4, rise: 0.05, taper: 0.8, sides: 3, from: 0.3, children: 2, angle: 0.75, flat: 0.8, length: 0.6, thick: 0.6 },
    { segments: 3, bend: 0.4, rise: 0.03, taper: 0.8, sides: 3, from: 0.3, children: 0, angle: 0.7, flat: 0.7, length: 0.7, thick: 0.6 },
  ],
};
const TREES = {
  'autumn-bush': [{ ...BUSH, tones: [['#8a3a1e', '#5e1f14'], ['#a0602a', '#7a3a1c'], ['#6f7034', '#565020'], ['#7a2a1c', '#4a1612'], ['#a8843a', '#8a5a26']] }, 3],
  'momiji-red': [{ ...MAPLE, tones: [['#a8301c', '#741614'], ['#b23c1e', '#861a14'], ['#8f2219', '#5e1012'], ['#bb5a2c', '#93281a'], ['#7d2018', '#4a1010'], ['#a8762e', '#96361c']] }, 11],
  'momiji-orange': [{ ...MAPLE, trunk: 4.4, stems: 2, girth: 0.16, tones: [['#b8742c', '#9a441e'], ['#c08a38', '#ab5a24'], ['#a85e26', '#86341a'], ['#92883a', '#a8622a'], ['#7a7c34', '#94702c'], ['#8c4a24', '#66301c']] }, 23],
  'katsura-gold': [{ ...KATSURA, tones: [['#b89a42', '#9a7429'], ['#ab8c38', '#8a6426'], ['#8f8c42', '#76702e'], ['#b98d36', '#935f22'], ['#6f7636', '#5c5a28'], ['#93652c', '#6f4620']] }, 5],
};

// ---- Small plants. Their colours sit on the vertices, so they need no picture.
/** Long leaf that bends down. `edge` colours the rim. */
function blade(m, p, dir, len, width, droop, segs, colour, side = null) {
  let d = unit(dir), at = p, row = null;
  const s = side ?? unit(cross(d, [0, 1, 0]));
  for (let i = 0; i <= segs; i++) {
    const t = i / segs, w = width * Math.sin(Math.PI * Math.min(0.985, 0.12 + 0.88 * t) ** 0.8), n = unit(add(cross(s, d), [0, 0.6, 0])), nn = n[1] < 0 ? mul(n, -1) : n;
    const c = colour(t), l = m.vert(add(at, s, -w / 2), nn, null, c.rim), mid = m.vert(add(at, nn, -w * 0.12), nn, null, c.rib), q = m.vert(add(at, s, w / 2), nn, null, c.rim);
    if (row) { m.quad(row[0], row[1], l, mid); m.quad(row[1], row[2], mid, q); }
    row = [l, mid, q];
    at = add(at, d, len / segs); d = unit(add(d, [0, -droop, 0]));
  }
}
/** Bamboo grass covers the floor of these woods. Its leaves turn pale at the rim in autumn. */
function sasa() {
  const m = new Mesh(), r = rng(4), pale = linear(hex('#a89c68'));
  for (let k = 0; k < 11; k++) {
    const a = r() * 6.283, d = Math.sqrt(r()) * 0.34, h = 0.32 + r() * 0.42, foot = [Math.cos(a) * d, -0.02, Math.sin(a) * d], lean = unit([Math.cos(a) * 0.35 + (r() - 0.5) * 0.3, 1, Math.sin(a) * 0.35 + (r() - 0.5) * 0.3]);
    const top = add(foot, lean, h), stem = linear(hex('#6d7440'));
    blade(m, foot, lean, h, 0.007, 0, 1, () => ({ rim: stem, rib: stem }), [1, 0, 0]);
    const n = 5 + Math.floor(r() * 3), turn = r() * 6.283;
    for (let i = 0; i < n; i++) {
      const b = turn + i * 2.2 + r() * 0.5, green = linear(mix(hex('#26381a'), hex('#435426'), r())), rim = mix(green, pale, 0.12 + 0.42 * r());
      blade(m, add(top, lean, -0.05 * i), unit([Math.cos(b), 0.55 + r() * 0.35, Math.sin(b)]), 0.2 + r() * 0.1, 0.052 + r() * 0.018, 0.5, 2, (t) => ({ rib: mul(green, 0.65 + 0.35 * t), rim: mul(rim, 0.75 + 0.25 * t) }));
    }
  }
  return m;
}
/** Pampas grass on the gravel, with silver plumes. */
function susuki() {
  const m = new Mesh(), r = rng(9), root = linear(hex('#4d5324')), dry = linear(hex('#b79a55')), green = linear(hex('#8a8f45')), silk = linear(hex('#c9b79e')), base = linear(hex('#947260'));
  for (let k = 0; k < 34; k++) {
    const a = r() * 6.283, d = Math.sqrt(r()) * 0.16, tip = mix(green, dry, r()), len = 0.75 + r() * 0.75;
    blade(m, [Math.cos(a) * d, -0.03, Math.sin(a) * d], unit([Math.cos(a) * 0.34 + (r() - 0.5) * 0.3, 1, Math.sin(a) * 0.34 + (r() - 0.5) * 0.3]), len, 0.012, 0.19 + r() * 0.24, 4, (t) => { const c = mix(root, tip, Math.min(1, t * 1.5)); return { rib: mul(c, 1.15), rim: c }; });
  }
  for (let k = 0; k < 7; k++) {
    const a = r() * 6.283, d = r() * 0.1, dir = unit([Math.cos(a) * 0.24, 1, Math.sin(a) * 0.24]), foot = [Math.cos(a) * d, 0, Math.sin(a) * d], h = 1.25 + r() * 0.5, top = add(foot, dir, h);
    blade(m, foot, dir, h, 0.007, 0, 1, (t) => { const c = mix(root, dry, t); return { rib: c, rim: c }; }, [0, 0, 1]);
    const wind = 0.5 + r() * 0.6; // all plumes hang to one side
    for (let i = 0; i < 11; i++) { const b = wind + (r() - 0.5) * 1.1; blade(m, add(top, dir, -0.014 * i), unit([Math.cos(b) * 0.24, 1, Math.sin(b) * 0.24]), 0.2 + r() * 0.13, 0.014, 0.26 + r() * 0.2, 3, (t) => ({ rib: mix(base, silk, t), rim: mix(base, silk, 0.3 + 0.7 * t) })); }
  }
  return m;
}
/** Sixteen single leaves in one picture: 4 x 4, reds and golds. */
async function leafAtlas() {
  const N = 512, C = 128, r = rng(77), tones = [...TREES['momiji-red'][0].tones, ...TREES['momiji-orange'][0].tones, ['#d9b040', '#b98426'], ['#8a5a32', '#5e3a22']];
  let body = '';
  for (let q = 0; q < 16; q++) body += `<svg x="${(q % 4) * C}" y="${(q >> 2) * C}" width="${C}" height="${C}" viewBox="0 0 ${C} ${C}">${leaf(q % 5 === 4 ? heart : maple, () => 0.55 + 0.45 * r(), C / 2, C * 0.7, 0, C * 0.56, pick([tones[(q * 7) % tones.length]], r), 1)}</svg>`;
  return picture(`<svg xmlns="http://www.w3.org/2000/svg" width="${N}" height="${N}">${body}</svg>`, N, '#a04020');
}
/** A scatter of fallen leaves about two metres wide. */
function litter() {
  const m = new Mesh(), r = rng(31);
  for (let k = 0; k < 44; k++) {
    const a = r() * 6.283, d = Math.sqrt(r()) * 1.05, s = 0.045 + r() * 0.03, y = 0.006 + r() * 0.012, spin = r() * 6.283, q = Math.floor(r() * 16), u = (q % 4) / 4, v = (q >> 2) / 4;
    const x = [Math.cos(spin), (r() - 0.5) * 0.5, Math.sin(spin)], z = [-Math.sin(spin), (r() - 0.5) * 0.5, Math.cos(spin)], c = [Math.cos(a) * d, y + s * 0.2, Math.sin(a) * d], id = [];
    for (const [i, j] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) id.push(m.vert(add(add(c, x, i * s), z, j * s), [0, 1, 0], [u + (i + 1) / 8, v + (j + 1) / 8]));
    m.quad(...id);
  }
  return m;
}

// ---- Files
async function bark(id, map) {
  const file = path.join(cache, `${id}_${map}_1k.jpg`);
  try { await access(file); } catch {
    const f = await (await fetch(`https://api.polyhaven.com/files/${id}`, { headers: { 'User-Agent': 'fishing-game-asset-tool' } })).json();
    const r = await fetch(f[map === 'color' ? 'Diffuse' : 'nor_gl']['1k'].jpg.url, { headers: { 'User-Agent': 'fishing-game-asset-tool' } });
    if (!r.ok) throw new Error(`${r.status} ${id}`);
    await mkdir(cache, { recursive: true }); await writeFile(file, Buffer.from(await r.arrayBuffer()));
  }
  return sharp(file).resize(512, 512).webp({ quality: 78 }).toBuffer();
}
async function save(name, parts) {
  await MeshoptEncoder.ready;
  const doc = new Document(), buffer = doc.createBuffer(), mesh = doc.createMesh(name);
  for (const { mesh: m, colour, normal, mask, roughness } of parts) {
    const mat = doc.createMaterial(mask ? 'leaves' : colour ? 'bark' : 'plant').setRoughnessFactor(roughness ?? 0.7).setMetallicFactor(0).setDoubleSided(!!mask || !colour);
    if (colour) mat.setBaseColorTexture(doc.createTexture('colour').setImage(colour).setMimeType('image/webp'));
    if (normal) mat.setNormalTexture(doc.createTexture('normal').setImage(normal).setMimeType('image/webp'));
    if (mask) mat.setAlphaMode('MASK').setAlphaCutoff(0.4);
    const acc = (type, a) => doc.createAccessor().setType(type).setArray(new Float32Array(a)).setBuffer(buffer);
    const prim = doc.createPrimitive().setMaterial(mat).setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(m.i)).setBuffer(buffer)).setAttribute('POSITION', acc('VEC3', m.p)).setAttribute('NORMAL', acc('VEC3', m.n));
    if (m.uv.length) prim.setAttribute('TEXCOORD_0', acc('VEC2', m.uv));
    if (m.c.length) prim.setAttribute('COLOR_0', acc('VEC3', m.c));
    mesh.addPrimitive(prim);
  }
  doc.createScene().addChild(doc.createNode(name).setMesh(mesh));
  if (parts.some((p) => p.colour)) doc.createExtension(ALL_EXTENSIONS.find((e) => e.EXTENSION_NAME === 'EXT_texture_webp')).setRequired(true);
  await doc.transform(meshopt({ encoder: MeshoptEncoder, level: 'high' }));
  const file = path.join(out, `${name}.glb`);
  await io.write(file, doc);
  console.log(name, parts.map((p) => p.mesh.i.length / 3).join(' + '), 'triangles,', ((await readFile(file)).length / 1e6).toFixed(2), 'MB');
}

const want = process.argv.slice(2), wants = (n) => !want.length || want.includes(n);
for (const [name, [kind, seed]] of Object.entries(TREES)) if (wants(name)) {
  const { wood, leaves } = tree(kind, seed);
  await save(name, [{ mesh: wood, colour: await bark(kind.bark, 'color'), normal: await bark(kind.bark, 'normal'), roughness: 0.9 }, { mesh: leaves, colour: await sprayAtlas(kind, seed), mask: true, roughness: 0.6 }]);
}
if (wants('sasa')) await save('sasa', [{ mesh: sasa(), roughness: 0.9 }]);
if (wants('susuki')) await save('susuki', [{ mesh: susuki(), roughness: 0.7 }]);
if (wants('leaf-litter')) await save('leaf-litter', [{ mesh: litter(), colour: await leafAtlas(), mask: true, roughness: 0.65 }]);
