import * as THREE from 'three';
import { clamp, lerp, smoothstep, type Rng } from '../../../core/math';
import { LAYER_REFLECT } from '../../../render/globals';
import type { BuildContext } from '../../types';
import { Batch, plain } from '../lofoten/kit';

/** A long body of rings along z, nose towards -z: [z, half width, half height, height of the middle, colour of the back, colour of the belly]. */
type Ring = [number, number, number, number, string, string];
function body(b: Batch, rings: Ring[], n = 14) {
  const g = new THREE.BufferGeometry(), pos: number[] = [], col: number[] = [], idx: number[] = [], back = new THREE.Color(), belly = new THREE.Color();
  rings.forEach(([z, w, h, y, up, down], i) => {
    back.set(up); belly.set(down);
    for (let j = 0; j <= n; j++) {
      const a = (j / n) * Math.PI * 2, s = Math.sin(a); pos.push(Math.cos(a) * w, y + s * h, z);
      const c = back.clone().lerp(belly, 1 - smoothstep(-0.35, 0.15, s)); col.push(c.r, c.g, c.b);
      if (i && j < n) { const p = i * (n + 1) + j, q = p - n - 1; idx.push(q, p, q + 1, q + 1, p, p + 1); }
    }
  });
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals();
  b.tone.set('#ffffff'); b.add(g);
}

/** Pink-footed goose in flight: 1.5 m from tip to tip, with a grey forewing and a dark head. */
function goose(r: Rng) {
  const b = new Batch(r), dark = '#3b2c22', brown = '#6f6154', pale = '#a59a8c', white = '#e9e6df';
  body(b, [[-0.42, 0.008, 0.008, 0.02, '#2a1d18', '#2a1d18'], [-0.37, 0.026, 0.028, 0.03, dark, dark], [-0.33, 0.027, 0.03, 0.03, dark, dark], [-0.28, 0.022, 0.024, 0.022, dark, '#5a4a3c'], [-0.2, 0.03, 0.033, 0.01, '#5b4b3e', pale], [-0.1, 0.07, 0.075, 0, brown, pale], [0.03, 0.09, 0.09, -0.005, brown, pale], [0.15, 0.07, 0.07, 0, brown, white], [0.24, 0.036, 0.03, 0.012, white, white], [0.27, 0.02, 0.012, 0.015, '#4a4440', white]], 10);
  b.tone.set('#4d463f'); b.poly([[-0.03, 0.018, 0.24], [0.03, 0.018, 0.24], [0.075, 0.016, 0.36], [-0.075, 0.016, 0.36]], [[0, 0], [1, 0], [1, 1], [0, 1]]);
  const w: [number, number, number, string][] = [[0.05, -0.1, 0.12, '#8f918f'], [0.2, -0.13, 0.11, '#8f918f'], [0.4, -0.11, 0.07, '#7e7e7c'], [0.58, -0.03, 0.08, '#2c2723'], [0.76, 0.1, 0.13, '#231f1c']];
  for (const s of [-1, 1]) for (let i = 0; i < w.length - 1; i++) {
    const [x0, f0, e0] = w[i], [x1, f1, e1, tone] = w[i + 1], y = 0.03, m0 = lerp(f0, e0, 0.45), m1 = lerp(f1, e1, 0.45);
    const quad = (a0: number, a1: number, c0: number, c1: number, t: string) => { b.tone.set(t); const q: [number, number, number][] = [[s * x0, y, c0], [s * x1, y, c1], [s * x1, y, a1], [s * x0, y, a0]]; b.poly(s > 0 ? q : q.reverse(), [[0, 0], [1, 0], [1, 1], [0, 1]]); };
    quad(f0, f1, m0, m1, tone); quad(m0, m1, e0, e1, '#4e453d');
  }
  return b.geometry();
}

/** Skeins of geese gather in September and cross the lake on their way to Britain. */
function geese(ctx: BuildContext) {
  const { scene, rng: r } = ctx, N = 27;
  const flap = `{
    float id = float(gl_InstanceID), x = abs(position.x), ph = uTime * (17.0 + sin(id * 3.7)) + id * 1.9;
    float a = (0.1 + sin(ph) * 0.62) * smoothstep(0.03, 0.2, x), tip = sin(ph - 0.9) * 0.4 * smoothstep(0.36, 0.6, x);
    transformed.y += sin(a) * x + sin(tip) * max(x - 0.38, 0.0); transformed.x = position.x * cos(a);
  }`;
  const m = new THREE.InstancedMesh(goose(r), plain(0.7, { key: 'goose', vertex: flap, shore: false, translucency: 0.2 }, { side: THREE.DoubleSide }), N);
  m.frustumCulled = false; m.castShadow = false; m.layers.enable(LAYER_REFLECT); m.visible = false; scene.add(m);
  // Places in the V: behind and beside the bird in front, never quite even.
  const place = Array.from({ length: N }, (_, i) => { const side = i % 2 ? 1 : -1, k = Math.ceil(i / 2) * (side > 0 ? 1 : 0.8); return { x: side * k * 1.5 + (r() - 0.5) * 0.7, z: k * 1.9 + (r() - 0.5) * 0.9, y: (r() - 0.5) * 0.8, ph: r() * 6.28 }; });
  const o = new THREE.Object3D(), from = new THREE.Vector3(), dir = new THREE.Vector3(); let t = 1, wait = 14, cry = 0;
  const SPEED = 17, LENGTH = 1150;
  ctx.onUpdate((dt, time) => {
    if (t >= 1) {
      if (m.visible) m.visible = false;
      if ((wait -= dt) > 0) return;
      // The next flock comes from the highlands in the north-east.
      const a = lerp(0.35, 1.1, r()), pass = lerp(-70, 190, r());
      dir.set(-Math.sin(a), 0, Math.cos(a)); from.set(-dir.z * pass, lerp(38, 85, r()), dir.x * pass).addScaledVector(dir, -LENGTH * 0.55);
      t = 0; wait = 80 + r() * 160; m.visible = true;
    }
    t += (dt * SPEED) / LENGTH;
    const yaw = Math.atan2(-dir.x, -dir.z), size = 0.95, c = Math.cos(yaw), s = Math.sin(yaw), k = t * LENGTH;
    place.forEach((p, i) => {
      const wob = 0.35 * Math.sin(time * 0.6 + p.ph), px = p.x + wob, pz = p.z + 0.4 * Math.sin(time * 0.43 + p.ph * 2);
      o.position.set(from.x + dir.x * k + c * px + s * pz, from.y + p.y + 0.3 * Math.sin(time * 0.8 + p.ph), from.z + dir.z * k - s * px + c * pz);
      o.rotation.set(0, yaw, 0.05 * Math.sin(time * 0.7 + p.ph)); o.scale.setScalar(size); o.updateMatrix(); m.setMatrixAt(i, o.matrix);
    });
    m.instanceMatrix.needsUpdate = true;
    if ((cry -= dt) < 0) { cry = 1.1 + r() * 2.2; const x = from.x + dir.x * k, z = from.z + dir.z * k; if (Math.hypot(x - ctx.viewer.x, z - ctx.viewer.z) < 420) ctx.sound('pink-footed-goose', x + (r() - 0.5) * 20, from.y, z + (r() - 0.5) * 20); }
  });
}

/** Great northern diver, low in the water. Thingvallavatn is one of the few lakes in Europe where it breeds. */
function diver(r: Rng, young: boolean) {
  const b = new Batch(r), head = young ? '#4c4d4c' : '#0d1413', back = young ? '#5a5a57' : '#1a1d1f', white = '#e6e6e2';
  body(b, [[-0.36, 0.012, 0.02, 0.05, back, white], [-0.3, 0.075, 0.075, 0.03, back, white], [-0.18, 0.13, 0.11, 0.02, back, white], [0, 0.155, 0.12, 0.02, back, white], [0.18, 0.13, 0.1, 0.02, back, white], [0.32, 0.07, 0.055, 0.025, back, white], [0.41, 0.02, 0.015, 0.03, back, white]], 18);
  // The neck rises in front and carries the head level.
  const neck: [number, number, number, number, string][] = [[0.05, -0.28, 0.062, 0.075, white], [0.13, -0.325, 0.05, 0.058, young ? '#a9a8a2' : '#d6d6d0'], [0.2, -0.335, 0.046, 0.05, head], [0.25, -0.345, 0.046, 0.056, head], [0.29, -0.355, 0.05, 0.068, head], [0.325, -0.36, 0.044, 0.06, head], [0.35, -0.355, 0.018, 0.028, head]];
  for (let i = 0; i < neck.length - 1; i++) {
    const [y0, z0, w0, l0, c0] = neck[i], [y1, z1, w1, l1] = neck[i + 1]; b.tone.set(c0);
    const g = new THREE.CylinderGeometry(1, 1, 1, 14, 1, true), p = g.attributes.position;
    for (let k = 0; k < p.count; k++) { const top = p.getY(k) > 0; p.setXYZ(k, p.getX(k) * (top ? w1 : w0), top ? y1 : y0, (top ? z1 : z0) + p.getZ(k) * (top ? l1 : l0)); }
    g.computeVertexNormals(); b.add(g);
  }
  b.tone.set(young ? '#8f938f' : '#15181a'); b.add(new THREE.ConeGeometry(0.017, 0.1, 8).rotateX(-Math.PI / 2).translate(0, 0.297, -0.465));
  b.tone.set('#5e120d'); for (const s of [-1, 1]) b.add(new THREE.SphereGeometry(0.0085, 8, 6).translate(s * 0.043, 0.312, -0.385));
  return b.geometry();
}
/** The white chequers on the back and the necklace of the summer dress. */
const DRESS = `if (vWP.y > 0.055) {
  vec2 q = vLocal.xz / vec2(0.026, 0.03); q.x += 0.5 * mod(floor(q.y), 2.0);
  vec2 f = abs(fract(q) - 0.5);
  float back = step(vLocal.y, 0.16) * step(-0.24, vLocal.z) * step(vLocal.z, 0.27) * smoothstep(0.02, 0.05, vLocal.y);
  float px = clamp(1.0 - length(fwidth(q)) * 0.9, 0.0, 1.0);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.75), back * mix(0.22, step(max(f.x, f.y), 0.26), px));
  float ring = step(abs(vLocal.y - 0.212), 0.012) * step(vLocal.z, -0.25);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.7), ring * mix(0.4, step(0.5, fract(atan(vLocal.x, vLocal.z + 0.335) * 6.0)), px));
}`;
function divers(ctx: BuildContext) {
  const { scene, rng: r } = ctx;
  const birds = [false, false, true].map((young, i) => {
    const m = new THREE.Mesh(diver(r, young), plain(0.45, { key: young ? 'diver-young' : 'diver', vertexPars: 'varying vec3 vLocal;', vertex: 'vLocal = position;', fragmentPars: 'varying vec3 vLocal;', fragment: young ? '' : DRESS, shore: false }));
    m.castShadow = false; m.layers.enable(LAYER_REFLECT); scene.add(m); m.scale.setScalar(young ? 0.92 : 1);
    return { m, lag: i * 2.6, off: i * 1.7, down: 0, next: 12 + r() * 40 };
  });
  // A slow round over the deep water in front of the beach.
  const path = (t: number, o: THREE.Vector3) => { const a = t * 0.012; return o.set(8 + 46 * Math.cos(a) + 9 * Math.sin(a * 2.7), 0, -62 + 26 * Math.sin(a) + 6 * Math.cos(a * 3.1)); };
  const p = new THREE.Vector3(), q = new THREE.Vector3(); let call = 20;
  ctx.onUpdate((dt, time) => {
    for (const b of birds) {
      const t = time + 40 - b.lag; path(t, p); path(t + 0.5, q);
      const yaw = Math.atan2(-(q.x - p.x), -(q.z - p.z));
      p.x += Math.cos(yaw) * (b.off - 1.7) * 1.4; p.z -= Math.sin(yaw) * (b.off - 1.7) * 1.4;
      // They dive for charr, and stay down for half a minute.
      if ((b.next -= dt) < 0) { b.next = b.down ? 25 + r() * 60 : 18 + r() * 16; b.down = b.down ? 0 : 1; }
      const sink = b.m.userData.sink = clamp((b.m.userData.sink ?? 0) + (b.down ? dt : -dt) * 1.1);
      b.m.position.set(p.x, -0.015 + 0.012 * Math.sin(time * 1.3 + b.off) - 0.75 * sink * sink, p.z);
      b.m.rotation.set(-1.0 * Math.sin(sink * Math.PI * 0.5) * (b.down ? 1 : -0.3), yaw + 0.12 * Math.sin(time * 0.3 + b.off), 0.025 * Math.sin(time * 1.1 + b.off), 'YXZ');
      b.m.visible = sink < 0.98;
    }
    if ((call -= dt) < 0) { call = 45 + r() * 90; const b = birds[Math.floor(r() * 2)].m; ctx.sound('great-northern-diver', b.position.x, 0.3, b.position.z); }
  });
}

export function buildLife(ctx: BuildContext) { geese(ctx); divers(ctx); }
