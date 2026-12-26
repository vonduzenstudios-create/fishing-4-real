/** What every piece of tackle looks like in the shop. A new item gets its picture from its type and look, and needs nothing here. */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { species } from '../../src/content/registry';
import type { BaitDef, FloatRigDef, HookDef, LeaderDef, LineDef, LureDef, NetDef, ReelDef, RodDef, TackleDef } from '../../src/content/types';
import { FishModel } from '../../src/render/fishModel';
import { V, ball, canvas, clamp, dents, eyes, fishPaint, group, hook, lathe, lerp, light, loft, mat, matt, mesh, metal, mix, move, paint, plate, ringOf, rng, rod, smoothstep, splitRing, steel, swivel, treble, tuft, wire, type Pt } from './kit';

/** `turn` is how the camera sees it, `fill` the part of the picture it covers. */
export interface Shot { object: THREE.Object3D; turn?: [number, number, number]; fill?: number; aspect?: number; paint?(r: THREE.WebGLRenderer): void }
const { PI } = Math, seedOf = (id: string) => [...id].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 9973, 7);

// --- Lures ----------------------------------------------------------------------------------------------------------

const shine = (color: string, flash: number, bump = 0.5) => (flash > 0.5 ? mat({ color, metalness: 1, roughness: lerp(0.38, 0.14, flash), bumpMap: dents, bumpScale: bump, clearcoat: 0.5 }) : mat({ color, metalness: 0.35, roughness: 0.35, bumpMap: dents, bumpScale: bump * 0.6, clearcoat: 1 }));
/** A blade like the bowl of a spoon, hanging down from the origin. */
function blade(l: number, w: number, m: THREE.Material, point = 1) {
  const o = loft(l, (t) => { const r = Math.pow(Math.sin(PI * clamp(t * 0.985 + 0.008) ** (0.8 * point)), 0.62); return { top: r * w * 0.5, bottom: r * w * 0.5, w: 0.006 * l, z: -0.12 * l * Math.sin(PI * t) }; }, m, 60, 40);
  // The bowl: its middle lies deeper than its edge.
  const p = o.geometry.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) + 0.55 * (p.getY(i) ** 2 / w)); o.geometry.computeVertexNormals();
  return move(o, 0, 0);
}
function spinner(t: LureDef) {
  const m = steel(), g = new THREE.Group(), big = t.mass > 0.02, brass = metal(light(t.color) < 0.2 ? '#3a3d40' : '#c08a3c', 0.22), red = paint('#c5281c');
  if (t.id.includes('spinnerbait')) {
    g.add(wire([[-0.52, 0.0], [-0.05, 0.02], [0.3, 0.06], [0.37, 0.1], [0.3, 0.16], [0, 0.36], [-0.25, 0.52]], 0.007, m), move(ringOf(0.022, 0.006, m), 0.385, 0.1));
    g.add(move(blade(0.36, 0.17, shine('#e0b04a', 1)), -0.42, 0.44, 0, -0.1, 0.1, 0.12), move(blade(0.24, 0.15, shine('#dfe3e6', 1)), -0.02, 0.29, 0.03, -0.14, 0.1, 0.35), ball(0.016, metal('#b9a06a'), -0.17, 0.46), ball(0.016, metal('#b9a06a'), -0.23, 0.505));
    g.add(move(loft(0.2, (u) => { const r = Math.sin(PI * u ** 0.75) ** 0.7; return { top: 0.055 * r, bottom: 0.06 * r, w: 0.05 * r }; }, paint(t.color)), -0.06, 0), move(eyes(0, 0, 0.042, 0.016), -0.02, 0.015), move(tuft(170, 0.55, 0.16, [t.color, t.color, '#cfd6d2', '#9db24a'], 4, 0.006), -0.13, 0), move(hook(0.5), -0.1, 0.0, 0, 0, 0, -PI / 2));
    return g;
  }
  g.add(rod(0.0075, [-0.4, 0], [0.5, 0], m), move(ringOf(0.035, 0.0075, m), 0.535, 0));
  g.add(lathe([[-0.3, 0.012], [-0.27, 0.036], [-0.14, 0.05], [0.0, 0.036], [0.06, 0.02]], brass), ball(0.027, red, 0.09, 0), ball(0.02, brass, 0.13, 0));
  g.add(move(blade(big ? 0.5 : 0.42, big ? 0.3 : 0.21, shine(t.color, t.flash), 1.1), 0.0, 0.17, 0.05, -0.12, 0.15, 0.42), move(ringOf(0.024, 0.006, m), 0.19, 0.02, 0, 0, PI / 2, 0));
  if (big || t.size > 0.06) g.add(move(tuft(big ? 260 : 150, big ? 0.7 : 0.42, big ? 0.13 : 0.08, big ? [t.color, t.color, '#f0ebe0', '#2a2622'] : ['#c9472e', '#e8e2d2'], 6, 0.0035), -0.4, 0));
  g.add(move(treble(big ? 0.4 : 0.32), -0.42, 0, 0, 0.3, 0, -PI / 2), move(splitRing(0.028), -0.41, 0));
  return g;
}
function spoon(t: LureDef) {
  const slim = t.id.includes('coast') || t.id.includes('pilk') || t.look === 'jig', w = slim ? 0.2 : 0.34, m = shine(t.color, t.flash, slim ? 0.25 : 0.7), s = seedOf(t.id);
  if (!slim && s % 3 === 0) m.map = canvas(512, 256, (g, a, h) => { g.fillStyle = '#ffffff'; g.fillRect(0, 0, a, h); g.fillStyle = 'rgba(190,30,20,0.9)'; g.beginPath(); g.moveTo(a * 0.15, 0); g.quadraticCurveTo(a * 0.5, h * 0.36, a * 0.9, 0); g.fill(); });
  const o = blade(0.92, w, m, slim ? 0.92 : 1.25), g = group(o, move(splitRing(0.036), 0.5, 0), move(splitRing(0.036), -0.49, 0), move(treble(slim ? 0.26 : 0.3), -0.53, 0, 0, 0.2, 0, -PI / 2));
  if (t.ice || s % 4 === 1) g.add(move(eyes(0, 0, 0.0, 0.03), 0.33, 0.0, 0.045));
  return g;
}
function plug(t: LureDef) {
  const deep = t.dive > 3, big = t.size > 0.15, H = big ? 0.1 : deep ? 0.115 : 0.095, back = mix(t.color, '#0e1512', 0.45), silver = t.flash > 0.8, s = seedOf(t.id);
  const skin = fishPaint(back, silver ? '#dfe5e8' : mix(t.color, '#d8d6c2', 0.45), '#f1ede0', { bars: silver ? 0 : 5 + (s % 4), line: silver ? 'rgba(70,110,140,0.7)' : undefined, throat: 'rgba(214,78,30,0.95)', seed: s });
  const body = loft(1, (u) => { const r = Math.pow(Math.sin(PI * Math.pow(clamp(u * 0.99 + 0.006), 0.66)), 0.7); return { top: H * r * 0.95, bottom: H * r * 1.08, w: H * r * 0.72 }; }, mat({ map: skin, roughness: 0.22, metalness: silver ? 0.55 : 0.2, clearcoat: 1, clearcoatRoughness: 0.03 }));
  const lip = plate(deep ? [[0, 0.05], [0.34, 0.075], [0.4, 0], [0.34, -0.075], [0, -0.05]] : [[0, 0.045], [0.15, 0.062], [0.2, 0], [0.15, -0.062], [0, -0.045]], 0.008, mat({ color: '#e8f4f8', roughness: 0.03, transparent: true, opacity: 0.42, clearcoat: 1 }));
  return group(body, move(eyes(0, 0, 0, 0.027), 0.385, 0.018, H * 0.5), move(group(move(lip, 0, 0, 0, PI / 2, 0, 0)), 0.42, -0.04, 0, 0, 0, deep ? -0.35 : -0.75), move(ringOf(0.018, 0.006, steel()), 0.51, -0.002, 0, PI / 2),
    move(splitRing(0.024), 0.12, -H * 1.2), move(treble(0.24), 0.12, -H * 1.25 - 0.02), move(splitRing(0.024), -0.515, 0), move(treble(0.24), -0.54, 0, 0, 0.3, 0, -PI / 2 + 0.25));
}
function popper(t: LureDef) {
  const back = mix(t.color, '#10181c', 0.35), skin = fishPaint(back, t.color, '#f3efe2', { bars: t.size > 0.1 ? 6 : 0, dots: t.size > 0.1 ? 0 : 26, scales: 0.7, seed: seedOf(t.id) }), H = 0.125;
  const body = loft(0.92, (u) => { const r = u < 0.06 ? lerp(0.86, 1, u / 0.06) : Math.pow(1 - ((u - 0.06) / 0.94) ** 1.7, 0.62); return { top: H * r, bottom: H * r, w: H * r * 0.92 }; }, mat({ map: skin, roughness: 0.22, metalness: 0.15, clearcoat: 1, clearcoatRoughness: 0.03 }));
  const mouth = move(mesh(new THREE.SphereGeometry(H * 0.86, 40, 20, 0, 6.3, 0, PI / 2), mat({ color: '#b5281e', roughness: 0.35, side: THREE.DoubleSide, clearcoat: 1 })), 0.462, 0, 0, 0, 0, PI / 2); mouth.scale.y = 0.5;
  const g = group(body, mouth, move(ringOf(0.02, 0.006, steel()), 0.47, 0, 0, PI / 2), move(eyes(0, 0, 0, 0.034), 0.32, 0.035, H * 0.8), move(splitRing(0.024), 0.06, -H * 1.05), move(treble(0.27), 0.06, -H * 1.1 - 0.02), move(treble(0.27), -0.49, 0, 0, 0.3, 0, -PI / 2 + 0.2), move(tuft(110, 0.3, 0.06, ['#f3efe2', t.color], 5, 0.005), -0.52, 0.0));
  if (t.id.includes('buzz')) g.add(move(group(plate([[-0.09, 0], [-0.03, 0.12], [0.06, 0.13], [0.03, 0], [0.09, -0.12], [0, -0.13]], 0.008, metal('#dfe3e6'))), 0.6, 0.12, 0, 0.5, 0.6, 0), wire([[0.46, 0], [0.7, 0.02], [0.72, 0.12], [0.5, 0.12]], 0.007, steel()));
  return g;
}
function frog(t: LureDef) {
  const skin = canvas(1024, 512, (g, w, h) => { const r = rng(4), q = g.createLinearGradient(0, 0, 0, h); q.addColorStop(0, t.color); q.addColorStop(0.55, mix(t.color, '#d7c98a', 0.35)); q.addColorStop(0.75, '#eee6c4'); g.fillStyle = q; g.fillRect(0, 0, w, h); for (let i = 0; i < 46; i++) { const x = r() * w, y = r() * h * 0.5, s = 10 + r() * 26; g.fillStyle = mix(t.color, '#0d1408', 0.7); g.beginPath(); g.ellipse(x, y, s, s * 0.7, r() * 3, 0, 7); g.fill(); g.strokeStyle = mix(t.color, '#e8e29a', 0.5); g.lineWidth = 3; g.stroke(); } });
  const m = mat({ map: skin, roughness: 0.4, clearcoat: 0.8, clearcoatRoughness: 0.2 }), body = loft(0.62, (u) => { const r = Math.pow(Math.sin(PI * clamp(u * 0.97 + 0.015) ** 0.8), 0.62); return { top: 0.115 * r, bottom: 0.085 * r, w: 0.155 * r }; }, m);
  const g = group(body); for (const s of [1, -1]) { g.add(ball(0.036, m, 0.19, 0.09, 0.075 * s), ball(0.03, mat({ color: '#e8c03a', roughness: 0.1, clearcoat: 1 }), 0.2, 0.1, 0.087 * s), ball(0.017, mat({ color: '#050505', roughness: 0.05 }), 0.207, 0.108, 0.11 * s), move(tuft(46, 0.62, 0.07, [t.color, '#e4d98a', mix(t.color, '#0d1408', 0.6)], 7 + s, 0.0075, 0.1), -0.24, -0.02, 0.09 * s, 0, 0.32 * s)); }
  for (const s of [1, -1]) g.add(move(hook(0.36), -0.05, -0.02, 0.03 * s, PI + 0.35 * s, 0, PI / 2 + 0.25));
  return g.add(move(ringOf(0.02, 0.006, steel()), 0.33, 0, 0, PI / 2));
}
function jig(t: LureDef) {
  if (t.id.includes('pilk')) return spoon({ ...t, look: 'jig' } as LureDef);
  const tube = t.id.includes('crappie') || t.id.includes('tube'), fly = t.kind === 'fly', herring = t.kind === 'cutbait', dark = light(t.color) < 0.12, head = paint(dark ? '#17181a' : tube ? t.color : t.id.includes('ice-jig') ? '#d99a2c' : t.kind === 'crustacean' ? '#a8754c' : '#c93a24'), g = new THREE.Group(), R = fly ? 0.06 : 0.098;
  g.add(ball(R, head, 0.3, 0), move(eyes(0, 0, 0, R * 0.34), 0.325, 0.02, R * 0.82), move(ringOf(0.026, 0.009, steel()), 0.31, R + 0.02, 0, 0, PI / 4), move(lathe([[-0.12, 0.03], [-0.02, 0.05], [0.06, 0.055]], head), 0.2, 0));
  const J = hook(0.74, steel(), 0.018); g.add(move(J, 0.28, 0, 0, PI, 0, -PI / 2)); // the point looks up
  if (herring) { const s = species.get('atlantic-herring') ?? null; void s; g.add(loft(0.62, (u) => { const r = Math.sin(PI * clamp(u * 0.9 + 0.08)) ** 0.6; return { top: 0.09 * r, bottom: 0.1 * r, w: 0.035 * r, y: Math.sin(u * 5) * 0.03, z: Math.sin(u * 7) * 0.02 }; }, mat({ map: fishPaint('#28454f', '#cfd8dc', '#f0efe8', { seed: 2 }), metalness: 0.6, roughness: 0.25, clearcoat: 1 }))); }
  else if (tube) { const m = mat({ color: t.color, roughness: 0.25, clearcoat: 1, transparent: true, opacity: 0.93 }); g.add(move(lathe([[-0.28, 0.066], [0, 0.074], [0.24, 0.07], [0.3, 0.05]], m), -0.02, 0), move(tuft(26, 0.42, 0.13, [t.color], 3, 0.02, 0.1), -0.27, 0)); }
  else g.add(move(tuft(fly ? 200 : 330, fly ? 0.8 : 0.72, fly ? 0.09 : 0.12, dark ? ['#17171a', '#26262c', '#3a2f55'] : [t.color, t.color, mix(t.color, '#8b7a58', 0.4), '#fbf7ec'], 9, 0.0032, 0.06), 0.16, 0), move(ringOf(0.034, 0.016, paint('#b5281e')), 0.17, 0, 0, 0, PI / 2));
  if (fly) g.add(move(tuft(10, 0.8, 0.04, ['#e9d27a'], 5, 0.003), 0.18, 0.02));
  return g;
}
function soft(t: LureDef) {
  const rubber = (c: string, map?: THREE.Texture) => mat({ color: map ? '#ffffff' : c, map: map ?? null, roughness: 0.32, clearcoat: 0.7, clearcoatRoughness: 0.25, sheen: 0.5, sheenColor: new THREE.Color(mix(c, '#ffffff', 0.4)) }), m = rubber(t.color), g = new THREE.Group();
  if (t.id.includes('worm')) {
    const pts: Pt[] = [[0.52, 0.16], [0.3, 0.05], [0.08, 0.13], [-0.14, 0.02], [-0.32, -0.1], [-0.45, -0.04], [-0.5, 0.1], [-0.4, 0.17], [-0.31, 0.09]], o = wire(pts, 0.042, mat({ color: t.color, roughness: 0.25, clearcoat: 1 }), (u) => (u < 0.62 ? 0.78 + 0.22 * Math.sin(u * 190) ** 2 * (u > 0.05 ? 1 : 0) : lerp(0.85, 0.28, (u - 0.62) / 0.38)) * smoothstep(0, 0.03, u + 0.012), false, 420);
    return g.add(o, move(hook(0.42), 0.34, 0.07, 0, 0, 0, -0.9));
  }
  if (t.id.includes('craw')) return crustacean(t.color, 'craw').add(move(hook(0.5), 0.28, 0.03, 0, PI, 0, -PI / 2));
  if (t.id.includes('shrimp')) return crustacean(t.color, 'shrimp').add(move(hook(0.42), 0.18, -0.02, 0, 0, 0, -0.6));
  if (t.id.includes('tube')) return g.add(wire([[0.5, 0.02], [0.2, 0.06], [-0.15, 0], [-0.5, 0.05]], 0.026, mat({ color: t.color, roughness: 0.2, clearcoat: 1, emissive: t.color, emissiveIntensity: 0.12 })), move(treble(0.17), -0.5, 0.05, 0, 0, 0, -PI / 2), move(treble(0.17), 0.02, 0.0), move(swivel(0.07), 0.56, 0.02));
  const map = fishPaint(mix(t.color, '#13201f', 0.55), t.color, '#ece9de', { scales: 0.5, seed: seedOf(t.id), line: 'rgba(230,240,240,0.55)' }), head = mat({ map: fishPaint(mix(t.color, '#13201f', 0.55), t.color, '#ece9de', { scales: 0 }), roughness: 0.2, clearcoat: 1 });
  g.add(loft(0.86, (u) => { const r = u < 0.5 ? Math.sin(PI * (0.1 + 0.8 * u)) ** 0.6 : lerp(0.97, 0.16, ((u - 0.5) / 0.5) ** 0.8); return { top: 0.1 * r, bottom: 0.12 * r, w: 0.066 * r * (1 + 0.05 * Math.sin(u * 160) * (u > 0.45 ? 1 : 0)) }; }, rubber(t.color, map)));
  g.add(move(plate([[0.05, 0.03], [-0.03, 0.13], [-0.13, 0.12], [-0.12, -0.02], [-0.16, -0.17], [-0.04, -0.15], [0.05, -0.03]], 0.03, m, 0.012), -0.44, 0, 0, 0, 0.75, 0));
  if (t.size > 0.1) g.add(move(loft(0.24, (u) => { const r = Math.sin(PI * (0.04 + u * 0.56)) ** 0.62; return { top: 0.108 * r, bottom: 0.13 * r, w: 0.078 * r }; }, head), 0.35, 0));
  g.add(move(eyes(0, 0, 0, 0.027), 0.36, 0.022, t.size > 0.1 ? 0.066 : 0.05), move(hook(0.48), 0.3, 0.05, 0, PI, 0, -PI / 2), move(ringOf(0.024, 0.008, steel()), 0.36, 0.125, 0, 0, 0.4)); return g;
}
/** Shrimp, crawfish and crab, as bait and in rubber. */
function crustacean(color: string, kind: 'shrimp' | 'craw' | 'crab') {
  const g = new THREE.Group(), r = rng(3), shell = canvas(512, 512, (c, w, h) => { c.fillStyle = color; c.fillRect(0, 0, w, h); for (let i = 0; i < 1400; i++) { c.fillStyle = r() < 0.5 ? mix(color, '#ffffff', 0.35) : mix(color, '#1a0f0a', 0.45); c.globalAlpha = 0.35; c.beginPath(); c.arc(r() * w, r() * h, 1 + r() * 3, 0, 7); c.fill(); } });
  const m = mat({ map: shell, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.15 }), thin = mat({ color: mix(color, '#f0d8c0', 0.2), roughness: 0.4, clearcoat: 0.6 }), eye = mat({ color: '#070707', roughness: 0.05, clearcoat: 1 });
  if (kind === 'crab') {
    g.add(loft(0.42, (u) => { const k = Math.sin(PI * clamp(0.03 + u * 0.94)) ** 0.5; return { top: 0.075 * k, bottom: 0.05 * k, w: 0.31 * k }; }, m));
    for (const s of [1, -1]) {
      for (let i = 0; i < 4; i++) { const x = 0.08 - i * 0.09; g.add(wire([[x, 0, 0.2 * s], [x * 1.3 - 0.01, 0.1, 0.38 * s], [x * 1.7 - 0.04, 0.02, 0.5 * s], [x * 1.9 - 0.07, -0.1, 0.58 * s]], 0.022, thin, (t) => 1 - 0.75 * t)); }
      g.add(wire([[0.13, 0, 0.2 * s], [0.24, 0.05, 0.34 * s], [0.34, 0.04, 0.3 * s]], 0.034, m), move(loft(0.2, (u) => { const k = Math.sin(PI * (0.08 + u * 0.8)) ** 0.7; return { top: 0.05 * k, bottom: 0.05 * k, w: 0.036 * k }; }, m), 0.41, 0.04, 0.22 * s, 0, 0.7 * s, 0), move(loft(0.12, (u) => ({ top: 0.02 * u, bottom: 0.02 * u, w: 0.02 * u }), m), 0.47, 0.04, 0.14 * s, 0, 1 * s, 0), ball(0.02, eye, 0.215, 0.05, 0.07 * s));
    }
    return g;
  }
  const craw = kind === 'craw', bend = (u: number) => (craw ? -0.02 - 0.05 * u * u : 0.12 - 0.42 * (u - 0.32) ** 2 * 2);
  g.add(loft(0.36, (u) => { const k = lerp(0.35, 1, Math.sin(PI * 0.5 * clamp(u * 1.6))); return { top: 0.078 * k, bottom: 0.075 * k, w: 0.066 * k, y: bend(u * 0.42) }; }, m)); g.children[0].position.x = 0.18;
  for (let i = 0; i < 6; i++) { const u = 0.42 + i * 0.092, k = 1 - i * 0.105, o = loft(0.105, (q) => { const e = 0.88 + 0.12 * Math.sin(PI * q); return { top: 0.078 * k * e, bottom: 0.066 * k * e, w: 0.064 * k * e, y: 0 }; }, m); g.add(move(o, 0.36 - u, bend(u), 0, 0, 0, craw ? 0.05 + i * 0.03 : -0.12 + i * 0.165)); if (!craw) for (const s of [1, -1]) g.add(wire([[0.36 - u, bend(u) - 0.05, 0.03 * s], [0.33 - u, bend(u) - 0.13, 0.045 * s]], 0.012, thin, (t) => 1 - t * 0.6)); }
  const tx = 0.36 - 0.97, ty = bend(0.97); for (let i = -2; i <= 2; i++) g.add(move(loft(0.17, (u) => { const k = Math.sin(PI * (0.1 + u * 0.72)); return { top: 0.012, bottom: 0.012, w: 0.036 * k }; }, m), tx - 0.05, ty - (craw ? 0 : 0.03), i * 0.032, 0, i * 0.3, craw ? 0.05 : 0.75));
  for (const s of [1, -1]) {
    g.add(ball(0.018, eye, 0.35, bend(0) + 0.045, 0.045 * s), wire([[0.36, bend(0), 0.02 * s], [0.52, bend(0) + 0.14, 0.06 * s], [0.42, bend(0) + 0.3, 0.12 * s], [0.12, bend(0) + 0.36, 0.17 * s]], 0.0055, thin, (t) => 1 - t * 0.7));
    for (let i = 0; i < 4; i++) { const x = 0.24 - i * 0.06; const y0 = bend(0.36 - x); g.add(wire([[x, y0 - 0.05, 0.03 * s], [x + 0.03, y0 - 0.13, 0.1 * s], [x - 0.01, y0 - 0.21, 0.12 * s]], 0.009, thin, (t) => 1 - t * 0.6)); }
    if (craw) g.add(wire([[0.28, -0.02, 0.05 * s], [0.42, 0.0, 0.15 * s], [0.5, 0, 0.12 * s]], 0.024, m), move(loft(0.24, (u) => { const k = Math.sin(PI * (0.08 + u * 0.84)) ** 0.7; return { top: 0.03 * k, bottom: 0.03 * k, w: 0.055 * k }; }, m), 0.61, 0, 0.1 * s, 0, 0.15 * s, 0), move(loft(0.15, (u) => ({ top: 0.016 * u ** 0.5, bottom: 0.016 * u ** 0.5, w: 0.018 * u ** 0.5 }), m), 0.67, 0, 0.035 * s, 0, -0.1 * s, 0));
  }
  return g;
}

// --- Floats, sinkers, bait ------------------------------------------------------------------------------------------

function float(t: FloatRigDef) {
  const g = new THREE.Group(), top = paint(t.color, 0.25), white = paint('#f3f0e6', 0.25), black = paint('#17191b', 0.3), tip = mat({ color: '#ff4a1c', roughness: 0.35, emissive: '#ff3d14', emissiveIntensity: 0.25, clearcoat: 1 }), line = mat({ color: '#e9f0f0', roughness: 0.3 });
  const stick = (from: number, to: number, r: number, m: THREE.Material) => g.add(rod(r, [from, 0], [to, 0], m));
  const half = (r: number, m: THREE.Material, dir: 1 | -1, long = 1) => { const o = mesh(new THREE.SphereGeometry(r, 64, 32, 0, 6.3, 0, PI / 2).rotateZ(-PI / 2 * dir), m); o.scale.x = long; g.add(o); };
  if (t.id.includes('slim')) { g.add(lathe([[-0.3, 0.008], [-0.2, 0.03], [0, 0.056], [0.14, 0.05], [0.27, 0.014]], top), lathe([[-0.31, 0.009], [-0.22, 0.0275], [-0.12, 0.0452], [-0.119, 0.0]], black, false)); stick(-0.52, -0.28, 0.006, black); stick(0.26, 0.42, 0.009, white); stick(0.42, 0.56, 0.0105, tip); }
  else if (t.id.includes('river')) { g.add(lathe([[-0.2, 0.012], [-0.14, 0.05], [0, 0.092], [0.16, 0.128], [0.24, 0.1], [0.27, 0.016]], top), ...[0.02, 0.07].map((x) => move(ringOf(0.1 + (x - 0.02) * 0.24, 0.008, white), x, 0, 0, 0, PI / 2))); stick(-0.55, -0.18, 0.009, steel()); stick(0.26, 0.4, 0.014, white); stick(0.4, 0.52, 0.016, tip); }
  else if (t.id.includes('bubble')) { g.add(ball(0.26, mat({ color: '#dff0f4', roughness: 0.02, transparent: true, opacity: 0.26, clearcoat: 1, side: THREE.DoubleSide })), move(ringOf(0.262, 0.006, mat({ color: '#eaf6f8', roughness: 0.1, transparent: true, opacity: 0.8 })), 0, 0, 0, 0, PI / 2)); const w = mat({ color: '#a9d2dc', roughness: 0.02, transparent: true, opacity: 0.5, clearcoat: 1 }); const o = mesh(new THREE.SphereGeometry(0.247, 48, 32, 0, 6.3, PI * 0.56, PI * 0.44), w); o.rotation.z = -0.5; g.add(o); stick(-0.36, 0.36, 0.022, mat({ color: '#e2573a', roughness: 0.3, transparent: true, opacity: 0.85, clearcoat: 1 })); }
  else if (t.id.includes('popping')) { const cork = corkOf(); g.add(lathe([[-0.24, 0.045], [-0.2, 0.075], [0.05, 0.15], [0.2, 0.17], [0.235, 0.15], [0.2, 0.03]], cork), lathe([[0.1, 0.1575], [0.14, 0.167], [0.2, 0.172], [0.237, 0.15], [0.2, 0.02]], top)); stick(-0.52, 0.5, 0.008, steel()); g.add(ball(0.035, paint('#e8c33a'), 0.31, 0), ball(0.028, metal('#c08a3c'), 0.37, 0), ball(0.03, paint('#c5281c'), -0.32, 0), move(ringOf(0.024, 0.008, steel()), 0.52, 0), move(ringOf(0.024, 0.008, steel()), -0.54, 0)); }
  else if (t.id.includes('giant')) { g.add(lathe([[-0.34, 0.012], [-0.3, 0.035], [-0.2, 0.13], [0, 0.245], [0.2, 0.25], [0.33, 0.15], [0.375, 0.0]], mat({ color: t.color, roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.02, sheen: 1, sheenColor: new THREE.Color('#ff9a80') })), move(ringOf(0.03, 0.014, paint(t.color)), -0.35, 0, 0, 0, PI / 2), lathe([[-0.44, 0.045], [-0.4, 0.03], [-0.36, 0.012]], paint(t.color)), wire([[-0.36, 0], [-0.46, 0.04], [-0.6, 0.0], [-0.72, 0.05]], 0.005, line)); }
  else { half(0.2, top, 1); half(0.2, white, -1); g.add(move(ringOf(0.2, 0.009, black), 0, 0, 0, 0, PI / 2)); stick(0.19, 0.42, 0.022, white); stick(0.42, 0.46, 0.0235, black); stick(0.46, 0.62, 0.0225, tip); stick(-0.36, -0.19, 0.015, black); g.add(move(ringOf(0.025, 0.008, steel()), -0.38, 0)); }
  return g;
}
function sinker(t: FloatRigDef) {
  const lead = mat({ color: '#8b9096', metalness: 0.9, roughness: 0.48, bumpMap: dents, bumpScale: 0.25 }), s = 0.75 + 0.25 * Math.cbrt(t.mass / 0.2), g = new THREE.Group(), line = mat({ color: '#eef4f4', roughness: 0.2 });
  const body = t.mass > 0.15 ? group(lathe([[-0.24, 0.1], [-0.2, 0.15], [0, 0.145], [0.18, 0.08], [0.25, 0.03]], lead), ...[0, 1, 2, 3].map((i) => { const a = i * PI / 2 + PI / 4; return wire([[0.2, 0, 0], [0.33, Math.cos(a) * 0.05, Math.sin(a) * 0.05], [0.3, Math.cos(a) * 0.2, Math.sin(a) * 0.2], [0.18, Math.cos(a) * 0.27, Math.sin(a) * 0.27]], 0.009, steel()); })) : lathe([[-0.26, 0.02], [-0.24, 0.085], [-0.14, 0.13], [0.02, 0.108], [0.18, 0.045], [0.25, 0.024]], lead);
  g.add(move(body, -0.32, -0.18, 0, 0, 0, 1.1, s), move(ringOf(0.03, 0.009, steel()), -0.2, 0.09), move(swivel(0.1), -0.13, 0.13, 0, 0, 0, 0.3), wire([[-0.07, 0.15], [0.08, 0.2], [0.24, 0.1], [0.2, -0.05], [0.08, 0], [0.16, 0.14], [0.34, 0.2]], 0.0045, line), move(hook(0.36), 0.36, 0.2, 0, 0, 0.4, 0.1)); return g;
}
let corkTex: THREE.MeshPhysicalMaterial | null = null;
function corkOf() {
  return (corkTex ??= (() => { const r = rng(8), map = canvas(512, 512, (g, w, h) => { g.fillStyle = '#cda275'; g.fillRect(0, 0, w, h); for (let i = 0; i < 1500; i++) { const l = r(); g.fillStyle = l < 0.4 ? `rgba(80,45,22,${0.15 + r() * 0.55})` : `rgba(236,204,158,${r() * 0.35})`; g.beginPath(); g.ellipse(r() * w, r() * h, 1 + r() * 7, 0.8 + r() * 3, r() * 3, 0, 7); g.fill(); } }); return mat({ map, bumpMap: map, bumpScale: 1.2, roughness: 0.85 }); })());
}
/** A little fish with the skin of the big ones. */
function baitFish(t: BaitDef): Shot {
  const pin = t.id.includes('pin'), mullet = t.id.includes('mullet'), base = species.get('mountain-whitefish')!;
  const look = pin ? { depth: 0.4, width: 0.12, back: '#5e6a4a', flank: '#cfd3b8', belly: '#eceadd', finColor: '#c9b25a', shine: 0.9, adipose: false, form: 'deep' as const, tailFork: 0.4, marks: [{ type: 'bars' as const, color: '#4a4a36', count: 6, width: 0.25, strength: 0.4 }] }
    : { depth: mullet ? 0.21 : 0.19, width: mullet ? 0.14 : 0.1, back: mullet ? '#3f5058' : '#5b6a46', flank: mullet ? '#c7cfd2' : '#ccd2c4', belly: '#f1f0ea', finColor: mullet ? '#7b8588' : '#b9a878', shine: 1, adipose: false, tailFork: 0.45, stripe: mullet ? undefined : { color: '#3d4a44', width: 0.1, strength: 0.6 } };
  const m = new FishModel({ ...base, id: `shop-${t.id}`, look: { ...base.look, spots: undefined, ...look } });
  m.group.position.y = 2; m.pose(1.6, 0.35);
  return { object: m.group, turn: [0.05, -0.28, 0.06], paint: (r) => { m.submerged(false); m.paint(r); m.group.traverse((o) => o.layers.enable(0)); } };
}
function bait(t: BaitDef): Shot {
  const g = new THREE.Group(), r = rng(seedOf(t.id)), wet = (c: string, map?: THREE.Texture) => mat({ color: map ? '#fff' : c, map: map ?? null, roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.15 });
  if (t.look === 'fish') return baitFish(t);
  if (t.look === 'shrimp') return { object: crustacean(t.color, t.id.includes('crab') ? 'crab' : t.id.includes('craw') ? 'craw' : 'shrimp'), turn: t.id.includes('crab') ? [0.85, -0.6, 0] : t.id.includes('craw') ? [0.75, -0.35, 0] : [0.15, -0.35, 0] };
  if (t.look === 'worm') {
    const many = t.size > 0.09, rings = canvas(1024, 64, (c, w, h) => { c.fillStyle = t.color; c.fillRect(0, 0, w, h); for (let x = 0; x < w; x += 9) { c.fillStyle = `rgba(40,10,10,${0.25 + r() * 0.2})`; c.fillRect(x, 0, 3, h); } c.fillStyle = 'rgba(224,150,120,0.7)'; c.fillRect(w * 0.24, 0, w * 0.09, h); });
    for (let k = 0; k < (many ? 5 : 2); k++) { const pts: Pt[] = [], a0 = k * 2.1; for (let i = 0; i < 9; i++) { const q = i / 8 - 0.5; pts.push(many ? [Math.cos(a0 + i * 1.15) * (0.18 + 0.2 * r()), Math.sin(a0 + i * 1.15) * (0.16 + 0.14 * r()), (r() - 0.5) * 0.34] : [q * 1.05, Math.sin(i * 1.55 + k * 2.6) * 0.1 + (k - 0.5) * 0.2, Math.cos(i * 1.2 + k) * 0.06]); } g.add(wire(pts, many ? 0.034 : 0.03, wet(t.color, rings), (u) => (0.92 + 0.08 * Math.sin(u * 330)) * Math.min(1, Math.sin(PI * clamp(0.02 + u * 0.96)) * 5 + 0.12) * (u > 0.24 && u < 0.33 ? 1.16 : 1), false, 460)); }
  } else if (t.look === 'eggs') { const m = mat({ color: t.color, roughness: 0.08, clearcoat: 1, transparent: true, opacity: 0.9, sheen: 1, sheenColor: new THREE.Color('#ffd0a0') }), yolk = mat({ color: mix(t.color, '#a01c08', 0.6), roughness: 0.4 }); for (let i = 0; i < 38; i++) { const a = i * 2.4, k = Math.sqrt(i / 38) * 0.36, y = 0.17 * (1 - (k / 0.36) ** 2) * (0.6 + r() * 0.6); g.add(ball(0.078, m, Math.cos(a) * k, y, Math.sin(a) * k), ball(0.024, yolk, Math.cos(a) * k + 0.02, y + 0.02, Math.sin(a) * k + 0.025)); } return { object: g, turn: [0.6, 0, 0], fill: 0.8 }; }
  else if (t.look === 'dough') { const map = canvas(512, 512, (c, w, h) => { c.fillStyle = t.color; c.fillRect(0, 0, w, h); for (let i = 0; i < 900; i++) { c.fillStyle = r() < 0.5 ? 'rgba(150,110,60,0.25)' : 'rgba(255,250,230,0.3)'; c.beginPath(); c.arc(r() * w, r() * h, 1 + r() * 7, 0, 7); c.fill(); } }), m = mat({ map, bumpMap: map, bumpScale: 2.5, roughness: 0.85, sheen: 0.5 }); for (const [x, y, z, s] of [[0, 0, 0, 0.2], [0.3, -0.06, 0.05, 0.14], [-0.29, -0.05, 0.08, 0.15], [0.1, -0.08, 0.27, 0.12], [-0.13, -0.09, 0.25, 0.1], [0.42, -0.1, 0.2, 0.09]]) { const o = ball(s, m, x, y, z), p = o.geometry.attributes.position; for (let i = 0; i < p.count; i++) { const v = V(p.getX(i), p.getY(i), p.getZ(i)), n = 1 + 0.09 * Math.sin(v.x * 31 + s * 90) * Math.sin(v.y * 27) + 0.05 * Math.sin(v.z * 60 + v.x * 40); p.setXYZ(i, v.x * n, v.y * n * 0.88, v.z * n); } o.geometry.computeVertexNormals(); g.add(o); } return { object: g, turn: [0.45, 0, 0] }; }
  else if (t.look === 'chunk') return chunk(t);
  else if (t.look === 'insect' && t.id.includes('hopper')) {
    const m = mat({ map: canvas(256, 256, (c, w, h) => { const q = c.createLinearGradient(0, 0, 0, h); q.addColorStop(0, mix(t.color, '#3d3416', 0.45)); q.addColorStop(0.5, t.color); q.addColorStop(1, '#d6cf8c'); c.fillStyle = q; c.fillRect(0, 0, w, h); for (let x = 90; x < w; x += 18) { c.fillStyle = 'rgba(40,40,10,0.3)'; c.fillRect(x, 0, 4, h); } }), roughness: 0.4, clearcoat: 0.7 }), leg = mat({ color: mix(t.color, '#5a3f1a', 0.35), roughness: 0.45, clearcoat: 0.6 });
    g.add(loft(0.8, (u) => { const k = u < 0.16 ? 0.75 + u : u < 0.34 ? 1.05 : lerp(1, 0.25, (u - 0.34) / 0.66); return { top: 0.095 * k, bottom: 0.1 * k, w: 0.07 * k * Math.min(1, u * 14 + 0.5) }; }, m), move(eyes(0, 0, 0, 0.03, '#6a4a22'), 0.34, 0.035, 0.05));
    for (const s of [1, -1]) { g.add(move(plate([[0.24, 0.03], [0, 0.055], [-0.42, 0.02], [-0.44, -0.03], [0, -0.04], [0.22, -0.03]], 0.008, mat({ color: mix(t.color, '#8a7440', 0.55), roughness: 0.5, clearcoat: 0.4 })), 0.02, 0.055, 0.062 * s, 0.35 * s), wire([[0.02, -0.03, 0.07 * s], [-0.2, 0.13, 0.14 * s], [-0.33, 0.2, 0.16 * s]], 0.034, leg, (u) => 1 - 0.65 * u), wire([[-0.33, 0.2, 0.16 * s], [-0.4, 0, 0.17 * s], [-0.47, -0.17, 0.18 * s], [-0.56, -0.18, 0.18 * s]], 0.011, leg)); for (const x of [0.24, 0.12]) g.add(wire([[x, -0.05, 0.05 * s], [x + 0.05, -0.09, 0.15 * s], [x + 0.04, -0.19, 0.18 * s]], 0.011, leg)); g.add(wire([[0.39, 0.03, 0.02 * s], [0.5, 0.14, 0.06 * s], [0.58, 0.18, 0.1 * s]], 0.005, leg)); }
  } else if (t.look === 'insect') { const m = mat({ color: t.color, roughness: 0.3, clearcoat: 0.9, sheen: 0.6 }); for (const [x, y, z, a, c] of [[-0.2, 0.08, 0, 0.5, 0.2], [0.2, 0.05, 0.1, -0.4, -0.2], [0, -0.14, 0.22, 0.1, 0.25], [-0.33, -0.16, 0.12, -0.7, 0.2]]) { const o = loft(0.42, (u) => { const k = Math.sin(PI * clamp(0.05 + 0.9 * u)) ** 0.45 * (0.93 + 0.07 * Math.sin(u * 70)); return { top: 0.066 * k, bottom: 0.066 * k, w: 0.066 * k, y: c * (u - 0.5) ** 2 * 2 }; }, m); g.add(move(group(o, ball(0.034, mat({ color: '#5a3216', roughness: 0.25, clearcoat: 1 }), 0.205, c * 0.5)), x, y, z, 0, 0.3, a)); } }
  else { // Flies
    const dry = t.id.includes('dry'), streamer = t.id.includes('streamer'), body = matt(t.color, 0.6), feather = [t.color, mix(t.color, '#e8dcc0', 0.45), mix(t.color, '#20160c', 0.4)];
    g.add(move(hook(1, metal('#6d5a3a', 0.3), 0.012), 0.45, 0, 0, 0, 0, -PI / 2)); g.add(lathe(Array.from({ length: 26 }, (_, i) => [-0.12 + i * 0.02, (0.03 + 0.035 * Math.sin(PI * Math.min(1, 0.25 + i / 32))) * (i % 2 ? 1 : 0.86)] as [number, number]), body), move(tuft(streamer ? 260 : dry ? 12 : 9, streamer ? 0.85 : 0.34, streamer ? 0.1 : 0.05, feather, 3, streamer ? 0.003 : 0.008), streamer ? 0.3 : -0.1, streamer ? 0.05 : 0.01), ball(streamer ? 0.055 : 0.036, streamer ? paint('#17191b') : dry ? matt('#3a2a18') : metal('#d9a440'), 0.4, 0.005));
    if (dry) { const hs = new THREE.Group(), q = rng(6), hm = [matt('#8a5a2c'), matt('#c98f4e')]; for (let i = 0; i < 90; i++) { const a = q() * 6.283, l = 0.17 + q() * 0.06; hs.add(wire([[0, 0], [(q() - 0.5) * 0.03, Math.cos(a) * l * 0.5, Math.sin(a) * l * 0.5], [(q() - 0.5) * 0.1, Math.cos(a) * l, Math.sin(a) * l]], 0.0028, hm[i % 2], (u) => 1 - u * 0.7, false, 6)); } g.add(move(hs, 0.33, 0.01)); for (const s of [1, -1]) g.add(move(plate([[0, 0], [0.05, 0.13], [0.02, 0.27], [-0.05, 0.15]], 0.004, mat({ color: '#d8d2c2', roughness: 0.5, transparent: true, opacity: 0.8 })), 0.27, 0.03, 0.03 * s, 0.5 * s)); }
    else if (streamer) g.add(move(eyes(0, 0, 0, 0.022), 0.41, 0.01, 0.04), move(tuft(70, 0.3, 0.12, ['#b5281e'], 5, 0.006), 0.32, -0.03));
    else g.add(move(tuft(26, 0.16, 0.13, feather, 8, 0.014, 0.4), 0.26, -0.02), move(plate([[0.12, 0.02], [0, 0.05], [-0.1, 0.02], [0, 0]], 0.02, matt('#2c2116')), 0.22, 0.055));
  }
  return { object: g, turn: t.look === 'insect' && !t.id.includes('hopper') ? [0.5, 0, 0] : [0.18, -0.35, 0] };
}
function chunk(t: BaitDef): Shot {
  const big = t.size > 0.1, skin = mat({ map: fishPaint('#4a5a60', '#bcc6c8', '#e9e6dc', { seed: 5, gills: false }), metalness: 0.5, roughness: 0.28, clearcoat: 1 }), g = new THREE.Group();
  const flesh = mat({ map: canvas(512, 512, (c, w, h) => { c.fillStyle = t.color; c.fillRect(0, 0, w, h); for (let i = 1; i < 11; i++) { c.strokeStyle = `rgba(255,232,222,${0.35 + 0.02 * i})`; c.lineWidth = 7; c.beginPath(); c.ellipse(w * 0.5, h * 0.42, i * 25, i * 24, 0, -2.6, 2.6 - PI * 0.7); c.stroke(); c.beginPath(); c.ellipse(w * 0.5, h * 0.42, i * 25, i * 24, 0, PI * 0.35, PI * 0.95); c.stroke(); } c.fillStyle = '#f4e9da'; c.beginPath(); c.arc(w * 0.5, h * 0.42, 26, 0, 7); c.fill(); c.fillStyle = '#7a2a24'; c.beginPath(); c.arc(w * 0.5, h * 0.42, 10, 0, 7); c.fill(); c.fillStyle = 'rgba(120,45,40,0.85)'; c.beginPath(); c.ellipse(w * 0.5, h * 0.76, 60, 74, 0, 0, 7); c.fill(); }), roughness: 0.32, clearcoat: 1 });
  const piece = (len: number, a: number, b: number) => { const sec = (u: number) => { const k = lerp(a, b, u); return { top: 0.2 * k, bottom: 0.24 * k, w: 0.13 * k }; }, o = group(loft(len, sec, skin)); for (const [u, dir] of [[0, 1], [1, -1]] as const) { const s = sec(u), f = mesh(new THREE.CircleGeometry(1, 64), flesh); f.scale.set(s.w, (s.top + s.bottom) / 2, 1); f.position.set((0.5 - u) * len, (s.top - s.bottom) / 2, 0); f.rotation.y = dir * PI / 2; o.add(f); } return o; };
  if (big) g.add(piece(0.62, 1.05, 0.55), move(plate([[0.06, 0.05], [-0.04, 0.1], [-0.26, 0.26], [-0.18, 0], [-0.26, -0.26], [-0.04, -0.1], [0.06, -0.05]], 0.012, mat({ color: '#77807e', roughness: 0.4, clearcoat: 0.8 })), -0.37, -0.01), move(loft(0.12, (u) => ({ top: 0.11 * (1 - 0.45 * u), bottom: 0.132 * (1 - 0.45 * u), w: 0.07 * (1 - 0.6 * u) }), skin), -0.36, 0));
  else g.add(move(piece(0.2, 1, 0.95), 0.13, 0.05, 0, 0.1, 0.3, 0.05), move(piece(0.2, 0.85, 0.8), -0.2, 0, 0.05, 0, -0.35, -0.12), move(piece(0.17, 0.7, 0.62), 0.05, -0.12, 0.3, 0.2, 0.9, 0));
  return { object: g, turn: [0.25, big ? -0.75 : -0.95, 0] };
}

// --- Rods, reels, line ----------------------------------------------------------------------------------------------

/** Both halves of the rod next to each other, as in a catalogue: the grip below, the tip above. */
function rodShot(t: RodDef): Shot {
  const g = new THREE.Group(), heavy = clamp(Math.log(t.maxLoad / 35) / Math.log(620 / 35)), R = lerp(0.0095, 0.021, heavy), L = 1.5, blankM = mat({ color: t.color, roughness: 0.26, metalness: 0.35, clearcoat: 1, clearcoatRoughness: 0.04 }), eva = matt('#141618', 0.7), cork = corkOf(), gold = metal(heavy > 0.55 ? '#c9a14e' : '#cfd4d8', 0.18), accent = paint(['#b5281e', '#c98a2c', '#2f7f86', '#3f6fa8', '#7a8a3a'][seedOf(t.id) % 5]), foam = heavy > 0.5;
  const section = (y: number, r0: number, r1: number, from: number, to: number) => g.add(rod(r0, [from, y], [to, y], blankM, r1)), band = (x: number, y: number, w: number, r: number, m: THREE.Material) => g.add(rod(r, [x - w / 2, y], [x + w / 2, y], m));
  const eye = (x: number, y: number, r: number, b: number) => { const o = group(move(ringOf(r, r * 0.11, gold), 0, -r * 1.75, 0, 0, PI / 2), move(ringOf(r * 0.87, r * 0.1, mat({ color: '#2b2f33', roughness: 0.15, clearcoat: 1 })), 0, -r * 1.75, 0, 0, PI / 2), wire([[-r * 1.7, -b], [-r * 0.6, -b - r * 0.4], [0, -r * 1.0, r * 0.5]], r * 0.075, gold), wire([[-r * 1.7, -b], [-r * 0.6, -b - r * 0.4], [0, -r * 1.0, -r * 0.5]], r * 0.075, gold), wire([[r * 1.5, -b], [r * 0.5, -b - r * 0.25], [0, -r * 0.8]], r * 0.075, gold)); g.add(move(o, x, y)); band(x - r * 1.5, y, r * 1.6, b * 1.28, accent); band(x + r * 1.3, y, r * 1.3, b * 1.25, accent); band(x - r * 1.5, y, r * 0.3, b * 1.34, gold); };
  // The lower half. Short ice rods have a short grip.
  const back = t.length < 1.2 ? 0.2 : t.length > 3 ? 0.46 : 0.33, x0 = -L / 2, seat = x0 + back + 0.05, grip = foam ? eva : cork;
  section(0, R, R * 0.72, x0 + 0.1, L / 2);
  g.add(lathe([[x0 - 0.012, R * 1.5], [x0, R * 2.05], [x0 + 0.05, R * 2.05], [x0 + 0.06, R * 1.8]], eva), lathe([[x0 + 0.05, R * 1.95], [x0 + 0.12, R * 1.9], [x0 + back * 0.55, R * 1.62], [x0 + back, R * 1.95]], grip), lathe([[seat - 0.052, R * 2.0], [seat - 0.03, R * 1.85], [seat + 0.1, R * 1.8], [seat + 0.13, R * 1.95]], eva), lathe([[seat + 0.13, R * 2.1], [seat + 0.17, R * 2.1]], gold, false), lathe([[seat + 0.17, R * 1.95], [seat + 0.22, R * 1.9], [seat + 0.3, R * 1.1]], grip));
  band(x0 + back + 0.0, 0, 0.012, R * 2.12, gold); band(seat + 0.315, 0, 0.02, R * 1.25, gold); band(seat + 0.35, 0, 0.012, R * 1.18, accent);
  const label = canvas(1024, 128, (c, w, h) => { c.clearRect(0, 0, w, h); c.fillStyle = '#efe6cc'; c.font = '600 78px "Barlow Condensed"'; c.textAlign = 'center'; c.fillText(t.name.split(' ')[0].toUpperCase(), w * 0.32, 90); c.font = '500 44px Barlow'; c.fillText(`${t.length} m   ${t.castWeight[0]}-${t.castWeight[1]} g`, w * 0.72, 80); });
  g.add(move(mesh(new THREE.PlaneGeometry(0.3, 0.0375), mat({ map: label, transparent: true, roughness: 0.4, clearcoat: 1 })), seat + 0.53, 0.001, R * 1.05));
  eye(L / 2 - 0.12, 0, lerp(0.02, 0.034, heavy), R * 0.8);
  // The upper half, with its eyes getting smaller towards the tip.
  const y = 0.135 + R * 3; section(y, R * 0.72, R * 0.2, -L / 2, L / 2); band(-L / 2 + 0.03, y, 0.06, R * 0.86, gold);
  const n = t.length < 1.2 ? 4 : 6; for (let i = 0; i < n; i++) { const u = 0.16 + (0.8 * i) / (n - 1), b = R * lerp(0.72, 0.2, u); eye(-L / 2 + u * L, y, lerp(0.018, 0.0075, u) * lerp(1, 1.4, heavy), b); }
  return { object: g, turn: [0.12, -0.12, 0.42], fill: 0.98 };
}
/** A spinning reel. Each family has its own colours. */
function reelShot(t: ReelDef): Shot {
  const tide = t.name.startsWith('Tide'), titan = t.name.startsWith('Titan'), kind = t.name.includes('Power') ? 1 : t.name.includes('Express') ? 2 : 0, body = mat({ color: titan ? '#15171a' : tide ? '#1f3a4d' : ['#2b3036', '#3a2320', '#20352c'][kind], metalness: 0.75, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.08 }), trim = metal(titan ? '#d0a043' : tide ? '#c9d3d8' : ['#c9ced2', '#d06a34', '#8fc06a'][kind], 0.18), spoolM = metal(titan ? '#c99a3c' : tide ? '#aab8c0' : '#b98a48', 0.22), black = matt('#121416', 0.55), line = mat({ map: canvas(64, 512, (c, w, h) => { c.fillStyle = '#e4ece8'; c.fillRect(0, 0, w, h); for (let y = 0; y < h; y += 7) { c.fillStyle = 'rgba(90,110,110,0.4)'; c.fillRect(0, y, w, 2); } }), roughness: 0.35, clearcoat: 0.6 });
  const g = new THREE.Group(), k = 1 + 0.12 * ((t.size ?? 1) - 1), X = (pr: [number, number][], m: THREE.Material, s = true) => lathe(pr, m, s);
  // Rotor and spool turn around the x axis. The front is +x.
  g.add(X([[0.0, 0.03], [0.02, 0.2], [0.05, 0.236], [0.17, 0.245], [0.19, 0.225], [0.18, 0.05]], body), X([[0.17, 0.247], [0.185, 0.25], [0.2, 0.232]], trim), X([[0.16, 0.1], [0.175, 0.215], [0.2, 0.222], [0.235, 0.2]], spoolM), X([[0.215, 0.182 * k], [0.4, 0.178 * k]], line, false), X([[0.4, 0.15], [0.405, 0.212], [0.43, 0.222], [0.455, 0.216], [0.475, 0.16], [0.47, 0.02]], spoolM));
  for (let i = 0; i < 10; i++) { const a = (i / 10) * PI * 2; g.add(move(mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.03, 20).rotateZ(PI / 2), black), 0.468, Math.cos(a) * 0.135, Math.sin(a) * 0.135)); }
  g.add(X([[0.46, 0.0], [0.462, 0.1], [0.5, 0.1], [0.515, 0.08], [0.516, 0]], trim), X([[0.5, 0.05], [0.535, 0.045], [0.54, 0]], black));
  // The two arms, and the bail between them.
  for (const s of [1, -1]) g.add(move(loft(0.36, (u) => { const w = lerp(0.045, 0.075, u); return { top: 0.026 + 0.012 * u, bottom: 0.018, w, round: 0.6 }; }, body), 0.26, s * 0.262, 0, s < 0 ? PI : 0), move(rod(0.036, [0, -0.02], [0, 0.03], trim), 0.4, s * 0.285));
  g.add(wire([[0.42, 0.3], [0.5, 0.26, 0.1], [0.56, 0.14, 0.24], [0.58, 0, 0.29], [0.56, -0.14, 0.24], [0.5, -0.26, 0.1], [0.42, -0.3]], 0.0115, trim), move(lathe([[-0.04, 0.02], [0, 0.034], [0.04, 0.02]], trim), 0.45, 0.29, 0.05, 0, 0.9, 0));
  // Gear box, stem and foot.
  g.add(move(loft(0.46, (u) => { const q = Math.sin(PI * clamp(0.12 + u * 0.8)) ** 0.5; return { top: 0.17 * q, bottom: 0.2 * q, w: 0.105 * q, y: -0.02 }; }, body), -0.16, 0), move(group(mesh(new THREE.CylinderGeometry(0.115, 0.125, 0.05, 48).rotateX(PI / 2), body), move(mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.02, 48).rotateX(PI / 2), trim), 0, 0, 0.026), move(mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.022, 48).rotateX(PI / 2), body), 0, 0, 0.032)), -0.15, -0.03, 0.1));
  g.add(wire([[-0.12, 0.12], [-0.15, 0.3], [-0.12, 0.44], [-0.06, 0.5]], 0.04, body, (u) => 1.1 - 0.35 * Math.sin(PI * u)), move(loft(0.62, (u) => { const q = Math.sin(PI * clamp(0.03 + 0.94 * u)) ** 0.4; return { top: 0.022 * q, bottom: 0.024 * q, w: 0.05 * q, round: 0.7 }; }, body), -0.03, 0.525));
  g.add(X([[-0.41, 0.05], [-0.4, 0.09], [-0.36, 0.11], [-0.33, 0.1]], trim));
  // Handle on the near side.
  g.add(rod(0.026, [-0.15, -0.03, 0.12], [-0.15, -0.03, 0.27], trim), move(loft(0.47, (u) => { const w = lerp(0.028, 0.046, u); return { top: w, bottom: w, w: 0.013, round: 0.6 }; }, trim), -0.2375, -0.215, 0.275, 0, 0, Math.atan2(-0.37, -0.175)));
  const kx = -0.325, ky = -0.4; g.add(rod(0.014, [kx, ky, 0.27], [kx, ky, 0.36], trim), titan || (t.size ?? 1) > 1.3 ? ball(0.085, black, kx, ky, 0.42) : move(mesh(new THREE.CapsuleGeometry(0.05, 0.09, 12, 32), black), kx, ky, 0.4, 0, 0, 0.6), ball(0.02, trim, kx, ky, (t.size ?? 1) > 1.3 || titan ? 0.5 : 0.452));
  return { object: g, turn: [0.22, -0.62, 0], fill: 0.74 + 0.24 * clamp(((t.size ?? 1) - 0.84) / 0.92) };
}
function spool(t: LineDef): Shot {
  const kind = t.material ?? 'mono', cap = paint({ mono: '#235a6b', fluoro: '#7a2f3c', braid: '#33472a' }[kind]), wound = mat({ map: canvas(512, 512, (c, w, h) => { c.fillStyle = kind === 'braid' ? t.color : mix(t.color, '#a9c3c6', 0.35); c.fillRect(0, 0, w, h); const s = Math.max(6, t.diameter * 26); for (let y = 0; y < h; y += s) { c.fillStyle = 'rgba(20,35,35,0.42)'; c.fillRect(0, y, w, s * 0.22); c.fillStyle = 'rgba(255,255,255,0.4)'; c.fillRect(0, y + s * 0.45, w, s * 0.18); } }), roughness: kind === 'braid' ? 0.6 : 0.18, clearcoat: kind === 'braid' ? 0.1 : 1 });
  // The threads run around the drum.
  wound.map!.rotation = PI / 2; const label = canvas(1024, 1024, (c, w) => {
    const m = w / 2; c.fillStyle = '#f1ecdd'; c.beginPath(); c.arc(m, m, m, 0, 7); c.fill(); c.fillStyle = `#${(cap.color as THREE.Color).getHexString()}`; c.fillRect(0, w * 0.6, w, w * 0.17); c.lineWidth = 26; c.strokeStyle = c.fillStyle; c.beginPath(); c.arc(m, m, m - 30, 0, 7); c.stroke();
    c.textAlign = 'center'; c.fillStyle = '#1c2422'; c.font = '600 74px "Barlow Condensed"'; c.fillText({ mono: 'MONO', fluoro: 'FLUOROCARBON', braid: 'BRAID' }[kind], m, w * 0.19); c.font = '600 176px "Barlow Condensed"'; c.fillText(t.diameter.toFixed(2), m, w * 0.375); c.fillStyle = '#f7f3e6'; c.font = '600 104px "Barlow Condensed"'; c.fillText(`${(t.strength / 9.81).toFixed(t.strength < 98 ? 1 : 0)} kg   ${t.metres ?? 200} m`, m, w * 0.725);
    c.fillStyle = '#121615'; c.beginPath(); c.arc(m, w * 0.47, 62, 0, 7); c.fill();
  });
  const g = new THREE.Group(), w = 0.2 + 0.1 * clamp(t.diameter / 0.8), drum = lathe([[-w, 0.33], [w, 0.33]], wound, false);
  g.add(drum, lathe([[-w - 0.035, 0.05], [-w - 0.035, 0.4], [-w - 0.02, 0.415], [-w, 0.405], [-w, 0.05]], cap, false), lathe([[w, 0.05], [w, 0.405], [w + 0.02, 0.415], [w + 0.035, 0.4], [w + 0.035, 0.05]], cap, false), move(mesh(new THREE.CircleGeometry(0.375, 96), mat({ map: label, roughness: 0.45, clearcoat: 0.6 })), w + 0.037, 0, 0, 0, PI / 2), wire([[0.05, 0.33], [0.1, 0.36, 0.1], [0.02, 0.3, 0.34], [-0.1, 0.05, 0.46], [-0.14, -0.16, 0.5]], Math.max(0.004, t.diameter * 0.011), mat({ color: kind === 'braid' ? t.color : '#eaf2f2', roughness: 0.25, clearcoat: 1 })));
  return { object: g, turn: [0.24, -0.92, 0], fill: 0.86 };
}
function hookShot(t: HookDef): Shot {
  const heavy = t.hook < 0, m = heavy ? metal('#8d949b', 0.2) : metal(t.hook > 8 ? '#b08a4a' : '#98a0a7', 0.2), s = 0.62 + 0.36 * clamp((14 - t.hook) / 23), g = new THREE.Group();
  g.add(move(hook(s, m, heavy ? 0.034 : 0.025), -0.02, s * 0.5, 0, 0, 0.35, 0.12), move(hook(s * 0.96, m, heavy ? 0.034 : 0.025), 0.36, s * 0.42, -0.25, 0, -0.5, -0.35), move(hook(s * 0.96, m, heavy ? 0.034 : 0.025), -0.36, s * 0.36, -0.2, 0, 0.9, 0.62));
  return { object: g, turn: [0.1, -0.1, 0], fill: 0.86 };
}
function leaderShot(t: LeaderDef): Shot {
  const thick = 0.005 + 0.0085 * clamp(t.strength / 420), m = t.wire ? mat({ color: '#a7adb2', metalness: 1, roughness: 0.3, bumpMap: canvas(256, 32, (c, w, h) => { for (let x = 0; x < w; x += 16) { c.fillStyle = '#000'; c.fillRect(x, 0, 6, h); c.fillStyle = '#fff'; c.fillRect(x + 6, 0, 10, h); } }, false), bumpScale: 3 }) : mat({ color: '#e8f2f2', roughness: 0.08, clearcoat: 1, transparent: true, opacity: 0.85 }), pts: Pt[] = [], r = rng(4), g = new THREE.Group();
  if (t.wire) (m.bumpMap as THREE.Texture).repeat.set(40, 1);
  for (let i = 0; i <= 70; i++) { const a = (i / 70) * PI * 2 * 4.6 + 0.6, k = 0.31 + 0.02 * Math.sin(i * 1.3) + 0.012 * r(); pts.push([Math.cos(a) * k * 1.12, Math.sin(a) * k, (i / 70 - 0.5) * 0.08 + 0.01 * r()]); }
  const a = pts[0], b = pts[pts.length - 1]; pts.unshift([a[0] + 0.18, a[1] + 0.28, 0.06]); pts.push([b[0] - 0.02, b[1] - 0.3, 0.07]);
  g.add(wire(pts, thick, m, () => 1, false, 900));
  const p = pts[0], q = pts[pts.length - 1], sz = 0.09 + 4 * thick; g.add(move(swivel(sz), p[0] + sz * 0.28, p[1] + sz * 0.42, 0.06, 0, 0, 1), rod(thick * 2.1, [p[0] - 0.035, p[1] - 0.055, 0.06], [p[0] + 0.008, p[1] + 0.012, 0.06], metal('#b9a06a')), move(swivel(sz), q[0], q[1] - sz * 0.45, 0.07, 0, 0, -PI / 2), wire([[q[0], q[1] - sz], [q[0] - sz * 0.45, q[1] - sz * 1.5], [q[0] - sz * 0.3, q[1] - sz * 2.4], [q[0] + sz * 0.3, q[1] - sz * 2.4], [q[0] + sz * 0.42, q[1] - sz * 1.5], [q[0] + 0.004, q[1] - sz * 1.02]], sz * 0.06, steel()));
  return { object: g, turn: [0.1, -0.25, 0], fill: 0.88 };
}
function netShot(t: NetDef): Shot {
  const g = new THREE.Group(), r = rng(3);
  if (t.id.includes('basket')) {
    const cane = [matt('#a8743c', 0.55), matt('#b98850', 0.55), matt('#8f5f2e', 0.55)], R = (y: number) => [0.42 + 0.06 * y, 0.27 + 0.05 * y];
    for (let k = 0; k < 17; k++) { const y = k / 16, [a, b] = R(y), pts: Pt[] = []; for (let i = 0; i < 72; i++) { const q = (i / 72) * PI * 2, s = 1 + 0.018 * (((i >> 1) + k) % 2 ? 1 : -1); pts.push([Math.cos(q) * a * s, -0.26 + y * 0.44, Math.sin(q) * b * s]); } g.add(wire(pts, 0.0155, cane[k % 3], () => 1, true, 360)); }
    const [a, b] = R(1), lid = new THREE.Group(); for (let k = 0; k < 15; k++) { const s = 1 - k / 15, pts: Pt[] = []; for (let i = 0; i < 48; i++) { const q = (i / 48) * PI * 2; pts.push([Math.cos(q) * a * 1.05 * s, 0.045 * (1 - s) + 0.008 * (((i >> 1) + k) % 2 ? 1 : -1), Math.sin(q) * b * 1.05 * s]); } lid.add(wire(pts, 0.015, cane[(k + 1) % 3], () => 1, true, 220)); } g.add(move(lid, 0, 0.215));
    const leather = mat({ color: '#5a3216', roughness: 0.55, clearcoat: 0.3 }); for (const x of [-0.2, 0.2]) g.add(wire([[x, 0.24, -0.2], [x, 0.26, 0.1], [x, 0.24, 0.32], [x, 0.1, 0.345], [x, 0.0, 0.33]], 0.02, leather), move(ringOf(0.035, 0.009, metal('#c9a14e')), x, 0.07, 0.365)); g.add(wire([[-0.46, 0.14], [-0.5, 0.42, -0.05], [-0.2, 0.62, -0.1], [0.2, 0.62, -0.1], [0.5, 0.42, -0.05], [0.46, 0.14]], 0.022, leather));
    return { object: g, turn: [0.42, -0.5, 0], fill: 0.88 };
  }
  if (t.id.includes('keepnet') || t.id.includes('stringer')) {
    const long = t.id.includes('stringer'), L = long ? 1.25 : 0.9, H = long ? 6 : 4, a = long ? 0.2 : 0.23, hoop = metal('#c4cace', 0.25), cord = matt(long ? '#22372f' : '#1f2d38', 0.8), sag = (u: number) => -0.1 * Math.sin(PI * u), at = (u: number, q: number): Pt => { const f = 1 - 0.07 * Math.abs(Math.sin(PI * u * H)); return [(u - 0.5) * L, sag(u) + Math.sin(q) * a * f, Math.cos(q) * a * f]; };
    for (let i = 0; i <= H; i++) { const u = i / H; g.add(move(ringOf(a, 0.011, hoop), (u - 0.5) * L, sag(u), 0, 0, PI / 2)); }
    const n = 30, m = Math.round(L * 40); for (const s of [1, -1]) for (let i = 0; i < n; i++) { const pts: Pt[] = []; for (let k = 0; k <= m; k++) { const u = k / m; pts.push(at(u, (i / n) * PI * 2 + s * u * L * 5)); } g.add(wire(pts, 0.0028, cord, () => 1, false, m * 2)); }
    g.add(rod(0.016, [-L / 2, a], [-L / 2 - 0.2, a + 0.2], hoop), rod(0.026, [-L / 2 - 0.17, a + 0.17], [-L / 2 - 0.26, a + 0.26], matt('#141618')));
    return { object: g, turn: [0.3, 0.62, 0], fill: 0.95 };
  }
  // A crate or a box, full of ice.
  const cold = t.id.includes('hold'), wall = cold ? mat({ color: '#cfd5d8', metalness: 0.85, roughness: 0.36 }) : paint('#2f6f8f', 0.45), W = 0.9, D = 0.52, H = cold ? 0.5 : 0.32, th = 0.04, box = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number) => { const o = mesh(new RoundedBoxGeometry(w, h, d, 5, Math.min(w, h, d) * 0.3), m); o.position.set(x, y, z); g.add(o); return o; };
  box(W, H, th, wall, 0, H / 2, D / 2); box(W, H, th, wall, 0, H / 2, -D / 2); box(th, H, D, wall, W / 2, H / 2, 0); box(th, H, D, wall, -W / 2, H / 2, 0); box(W, th, D, wall, 0, th / 2, 0);
  const ice = [mat({ color: '#eaf6fb', roughness: 0.08, clearcoat: 1, transparent: true, opacity: 0.72 }), mat({ color: '#d5ebf4', roughness: 0.15, clearcoat: 1 })], top = H * 0.9; for (let i = 0; i < 260; i++) { const s = 0.035 + 0.04 * r(), o = mesh(new THREE.IcosahedronGeometry(s, 0), ice[i % 2], (r() - 0.5) * (W - 0.12), top - 0.06 + r() * 0.07, (r() - 0.5) * (D - 0.12)); o.rotation.set(r() * 6, r() * 6, r() * 6); g.add(o); }
  const base = species.get('atlantic-salmon') ?? species.get('rainbow-trout')!, fish = [0, 1, 2].map((i) => { const f = new FishModel(base); f.pose(1 + i, 0.1); f.group.position.set(-0.02 + i * 0.05, top + 0.055 + (i === 1 ? 0.03 : 0), (i - 1) * 0.125); f.group.rotation.set(PI / 2 + 0.25, 0.06 * (i - 1), (i % 2) * PI + 0.05); f.group.scale.setScalar(0.74); g.add(f.group); return f; });
  if (cold) { for (const x of [-0.25, 0.25]) { g.add(wire([[x - 0.09, 0.3, D / 2 + 0.02], [x - 0.08, 0.3, D / 2 + 0.07], [x + 0.08, 0.3, D / 2 + 0.07], [x + 0.09, 0.3, D / 2 + 0.02]], 0.014, steel())); } const lid = box(W * 1.03, 0.05, D * 1.03, wall, 0, H + 0.24, -D * 0.74); lid.rotation.x = -1.15; box(0.22, 0.1, 0.012, matt('#15282f'), 0, 0.15, D / 2 + 0.022); box(0.05, 0.02, 0.008, mat({ color: '#6fe08a', emissive: '#48d06c', emissiveIntensity: 1.5 }), 0.05, 0.15, D / 2 + 0.032); }
  else for (const x of [1, -1]) box(0.012, 0.06, 0.18, matt('#12303f'), x * (W / 2 + 0.022), H * 0.68, 0);
  return { object: g, turn: [cold ? 0.42 : 0.55, -0.55, 0], fill: 0.92, paint: (rr) => { for (const f of fish) { f.submerged(false); f.paint(rr); f.group.traverse((o) => o.layers.enable(0)); } } };
}

/** Anything without a model of its own yet, such as groundbait: a printed bag. */
function bag(t: { id: string; name: string; color?: string }): Shot {
  const c0 = t.color ?? '#7a6a3a', map = canvas(768, 1024, (c, w, h) => {
    c.fillStyle = c0; c.fillRect(0, 0, w, h); c.fillStyle = 'rgba(0,0,0,0.18)'; c.fillRect(0, h * 0.62, w, h * 0.38); c.fillStyle = '#f3ecd8'; c.fillRect(0, h * 0.2, w, h * 0.27); c.fillStyle = '#1d2321'; c.textAlign = 'center'; let s = 120; const words = t.name.split(' '), a = words.slice(0, Math.ceil(words.length / 2)).join(' '), b = words.slice(Math.ceil(words.length / 2)).join(' '); c.font = `600 ${s}px "Barlow Condensed"`; while (Math.max(c.measureText(a).width, c.measureText(b).width) > w * 0.86) c.font = `600 ${--s}px "Barlow Condensed"`; c.fillText(a, w / 2, h * (b ? 0.32 : 0.36)); c.fillText(b, w / 2, h * 0.43);
    c.fillStyle = 'rgba(243,236,216,0.9)'; const p = new Path2D('M8 18c8-9 26-9 38-1l10-7v16l-10-7c-12 8-30 8-38-1z'); c.save(); c.translate(w * 0.2, h * 0.66); c.scale(7.4, 7.4); c.fill(p); c.restore();
  });
  const o = mesh(new THREE.PlaneGeometry(0.72, 0.96, 80, 80), mat({ map, roughness: 0.4, clearcoat: 0.5, clearcoatRoughness: 0.35, side: THREE.DoubleSide })), p = o.geometry.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i) / 0.36, y = p.getY(i) / 0.48, k = Math.max(0, 1 - x * x) ** 0.5 * Math.max(0, 1 - Math.abs(y) ** 5); p.setZ(i, 0.17 * k + 0.012 * Math.sin(x * 9 + y * 5) * k + (Math.abs(y) > 0.9 ? 0.006 * Math.sin(x * 60) : 0)); p.setX(i, p.getX(i) * (1 - 0.06 * k)); }
  o.geometry.computeVertexNormals(); const back = o.clone(); back.scale.z = -1;
  return { object: group(o, back), turn: [0.08, -0.38, 0.03], fill: 0.9 };
}

export function shotOf(t: TackleDef): Shot {
  switch (t.type) {
    case 'rod': return rodShot(t);
    case 'reel': return reelShot(t);
    case 'line': return spool(t);
    case 'hook': return hookShot(t);
    case 'leader': return leaderShot(t);
    case 'net': return netShot(t);
    case 'bait': return bait(t);
    case 'floatRig': return t.rig === 'bottom' ? { object: sinker(t), turn: [0.05, -0.15, 0], fill: 0.86 } : { object: float(t), turn: [0.05, 0.1, 1.02], fill: 0.9 };
    case 'lure': return { object: { spinner, spoon, crankbait: plug, popper, frog, jig, soft }[t.look](t), turn: t.look === 'frog' ? [0.55, -0.55, 0] : t.id.includes('craw') ? [0.8, -0.3, 0.1] : t.look === 'spoon' ? [0.1, -0.2, 0.3] : [0.16, -0.32, 0.14], fill: 0.92 };
    default: return bag(t as { id: string; name: string; color?: string });
  }
}
