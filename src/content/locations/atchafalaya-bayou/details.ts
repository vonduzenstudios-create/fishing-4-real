import * as THREE from 'three';
import { clamp, fbm2, lerp, rng, smoothstep } from '../../../core/math';
import { ATMOSPHERE_GLSL, ATMOSPHERE_UNIFORMS, G, LAYER_REFLECT, LAYER_REFRACT } from '../../../render/globals';
import { surface, type SurfaceOptions } from '../../../render/surface';
import type { BuildContext } from '../../types';
import { BASK, CAMP, HERON, shore, SPAWN, weed } from './shape';

interface Part { geometry: THREE.BufferGeometry; material: THREE.MeshStandardMaterial }

/** The meshes of a model file, in metres and ready for the world. Files store whole numbers, which shaders that bend a shape cannot use. */
async function parts(ctx: BuildContext, name: string, options: SurfaceOptions = {}): Promise<Part[]> {
  const out: Part[] = [], model = await ctx.loadModel(name);
  model.updateMatrixWorld(true);
  model.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const geometry = m.geometry.clone(), src = m.material as THREE.MeshStandardMaterial, material = src.clone();
    for (const [key, at] of Object.entries(geometry.attributes)) {
      const f = new Float32Array(at.count * at.itemSize);
      for (let i = 0; i < at.count; i++) for (let c = 0; c < at.itemSize; c++) f[i * at.itemSize + c] = at.getComponent(i, c);
      geometry.setAttribute(key, new THREE.BufferAttribute(f, at.itemSize));
    }
    geometry.applyMatrix4(m.matrixWorld);
    if (src.alphaTest > 0) { material.alphaToCoverage = true; material.side = THREE.DoubleSide; }
    if (material.map) material.map.anisotropy = 8;
    out.push({ geometry, material: surface(material, { key: `bayou-${name}`, ...options }) });
  });
  return out;
}
function show(ctx: BuildContext, list: Part[], wet: boolean) {
  const g = new THREE.Group();
  for (const p of list) {
    const m = new THREE.Mesh(p.geometry, p.material);
    m.castShadow = m.receiveShadow = true; m.renderOrder = 2;
    m.layers.enable(LAYER_REFLECT); if (wet) m.layers.enable(LAYER_REFRACT);
    g.add(m);
  }
  g.rotation.order = 'YXZ';
  ctx.scene.add(g);
  return g;
}
function herd(ctx: BuildContext, list: Part[], at: THREE.Matrix4[], wet: boolean) {
  return list.map((p) => {
    const m = new THREE.InstancedMesh(p.geometry, p.material, at.length);
    at.forEach((q, i) => m.setMatrixAt(i, q));
    m.castShadow = m.receiveShadow = true; m.renderOrder = 2; m.frustumCulled = false;
    m.layers.enable(LAYER_REFLECT); if (wet) m.layers.enable(LAYER_REFRACT);
    ctx.scene.add(m);
    return m;
  });
}
const pose = (x: number, y: number, z: number, turn: number, scale = 1, tip = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, turn, tip, 'YXZ')), new THREE.Vector3(scale, scale, scale));

/** The place nearest to (x, z) that lies `want` metres from the shore, and the direction of the open water there. */
function byShore(x: number, z: number, want: number) {
  let best = { x, z, s: 1e9 };
  for (let i = -24; i <= 24; i++) for (let j = -24; j <= 24; j++) { const a = x + i * 0.5, b = z + j * 0.5, s = Math.abs(shore(a, b) - want) + 0.12 * Math.hypot(a - x, b - z); if (s < best.s) best = { x: a, z: b, s }; }
  const gx = shore(best.x + 1.5, best.z) - shore(best.x - 1.5, best.z), gz = shore(best.x, best.z + 1.5) - shore(best.x, best.z - 1.5);
  return { x: best.x, z: best.z, out: Math.atan2(-gz, gx) };
}

// ---- Duckweed -------------------------------------------------------------------------------------------------------

/** A green skin of tiny floating leaves over the quiet water, with fallen needles in it. */
function duckweed(ctx: BuildContext) {
  const pos: number[] = [], cover: number[] = [], idx: number[] = [];
  const field = (cell: number, from: number, to: number) => {
    const n = Math.ceil(to / cell), s = 2 * n + 1, id = new Int32Array(s * s).fill(-1), w = new Float32Array(s * s);
    for (let j = 0; j < s; j++) for (let i = 0; i < s; i++) { const x = (i - n) * cell, z = (j - n) * cell; w[j * s + i] = Math.max(Math.abs(x), Math.abs(z)) > to || ctx.ground(x, z) > 0.1 ? 0 : weed(x, z); }
    const point = (k: number) => { if (id[k] < 0) { id[k] = pos.length / 3; pos.push(((k % s) - n) * cell, 0.007, (Math.floor(k / s) - n) * cell); cover.push(w[k]); } return id[k]; };
    for (let j = 0; j < s - 1; j++) for (let i = 0; i < s - 1; i++) {
      const a = j * s + i, x = (i + 0.5 - n) * cell, z = (j + 0.5 - n) * cell;
      if (Math.max(Math.abs(x), Math.abs(z)) < from || Math.max(w[a], w[a + 1], w[a + s], w[a + s + 1]) < 0.05) continue;
      idx.push(point(a), point(a + s), point(a + 1), point(a + 1), point(a + s), point(a + s + 1));
    }
  };
  field(1, 0, 48); field(3, 48, 192);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('cover', new THREE.Float32BufferAttribute(cover, 1));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); g.setIndex(idx);
  const m = new THREE.Mesh(g, surface(new THREE.MeshStandardMaterial({ roughness: 0.6, alphaToCoverage: true }), {
    key: 'duckweed', shore: false,
    vertexPars: 'attribute float cover; varying float vCover;', vertex: 'vCover = cover;',
    fragmentPars: `varying float vCover;
      float dwHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }`,
    fragment: `{
      vec2 p = vWP.xz; float px = length(fwidth(p));
      float clumps = texture2D(uNoise2, p / 2.9).r * 0.45 + texture2D(uNoise2, p / 0.83).g * 0.35 + texture2D(uNoise2, p / 0.21).r * 0.2;
      float edge = clumps - mix(0.82, 0.24, vCover);
      float a = clamp(edge / max(fwidth(edge), 1e-3) + 0.5, 0.0, 1.0);
      // Close up, every leaf shows. They are 4 mm wide.
      float near = 1.0 - smoothstep(0.0012, 0.005, px);
      vec2 g = p / 0.0062, c = floor(g); float leaf = 1.0, tone = 0.5;
      if (near > 0.0) {
        float best = 9.0; vec2 who = c;
        for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 o = c + vec2(x, y); float d = length(g - o - 0.5 - 0.42 * (vec2(dwHash(o), dwHash(o + 7.7)) - 0.5) * 2.0); if (d < best) { best = d; who = o; } }
        leaf = mix(1.0, smoothstep(0.66, 0.5, best), near); tone = mix(0.5, dwHash(who + 3.3), near);
        if (edge < 0.05) a *= mix(1.0, step(0.45, dwHash(who + 1.9)), near);
      }
      if (a < 0.03) discard;
      float patchy = texture2D(uNoise2, p / 7.1).g * 0.6 + texture2D(uNoise2, p / 1.3).r * 0.4;
      vec3 green = mix(vec3(0.06, 0.105, 0.016), vec3(0.18, 0.225, 0.045), clamp((patchy - 0.25) * 1.5 + (tone - 0.5) * 0.6, 0.0, 1.0));
      // Needles that fell from the cypress: short strokes, each in its own cell and turned its own way.
      vec2 q = p / 0.07, w = floor(q); float h = dwHash(w), t = dwHash(w + 5.1) * 6.283; vec2 f = q - w - 0.5; f = vec2(cos(t) * f.x + sin(t) * f.y, cos(t) * f.y - sin(t) * f.x);
      float many = smoothstep(0.35, 0.7, texture2D(uNoise2, p / 5.3).a) * 0.6, fine = 1.0 - smoothstep(0.012, 0.05, px);
      float needle = mix(many * 0.14, step(h, many) * smoothstep(0.075, 0.045, abs(f.y)) * smoothstep(0.36, 0.3, abs(f.x)), fine);
      diffuseColor = vec4(mix(green * mix(0.25, 1.0, leaf), vec3(0.17, 0.075, 0.032), needle * 0.85), a);
    }`,
  }));
  m.receiveShadow = true; m.renderOrder = 1.5;
  ctx.scene.add(m);
}

// ---- Mist -----------------------------------------------------------------------------------------------------------

/** Steam that rises from the warm water on a cold morning, in slow banks. It is gone when the sun stands high or the wind blows. */
function mist(ctx: BuildContext) {
  const N = 128, d = new Uint8Array(N * N), wrap = (x: number, y: number) => { const u = x / N, v = y / N, f = (a: number, b: number) => fbm2(a * 6 + 11, b * 6 + 5, 5) + 0.5; return lerp(lerp(f(u, v), f(u - 1, v), u), lerp(f(u, v - 1), f(u - 1, v - 1), u), v); };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) d[y * N + x] = clamp(wrap(x, y)) * 255;
  const noise = new THREE.DataTexture(d, N, N, THREE.RedFormat);
  noise.wrapS = noise.wrapT = THREE.RepeatWrapping; noise.magFilter = THREE.LinearFilter; noise.minFilter = THREE.LinearMipmapLinearFilter; noise.generateMipmaps = true; noise.needsUpdate = true;
  const r = rng(31), at: THREE.Matrix4[] = [];
  for (let i = 0; i < 4000 && at.length < 54; i++) {
    const a = r() * 6.283, q = 16 + 230 * r() ** 1.5, x = SPAWN.x + Math.cos(a) * q, z = SPAWN.z + Math.sin(a) * q;
    if (shore(x, z) > 3) at.push(new THREE.Matrix4().makeScale(13 + q * 0.12 + 12 * r(), 1.3 + q * 0.012 + 1.6 * r(), 1).setPosition(x, 0.01, z));
  }
  const amount = { value: 0 };
  const m = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0), new THREE.ShaderMaterial({
    uniforms: { ...ATMOSPHERE_UNIFORMS, uAmbient: G.uAmbient, uTime: G.uTime, uNoise: { value: noise }, uAmount: amount },
    vertexShader: /* glsl */ `
      varying vec2 vUv, vAt; varying vec3 vWP; varying float vFade;
      uniform float uTime;
      void main() {
        vec3 base = instanceMatrix[3].xyz;
        float size = instanceMatrix[0].x, high = instanceMatrix[1].y;
        base.xz += vec2(sin(uTime * 0.021 + base.z), cos(uTime * 0.017 + base.x)) * 5.0;
        vec3 to = cameraPosition - base; to.y = 0.0; float dist = length(to); to /= max(dist, 0.01);
        vWP = base + vec3(to.z, 0.0, -to.x) * position.x * size + vec3(0.0, position.y * high, 0.0);
        vUv = uv; vAt = vec2(position.x * size, position.y * high) + base.xz; vFade = smoothstep(7.0, 20.0, dist);
        gl_Position = projectionMatrix * viewMatrix * vec4(vWP, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      ${ATMOSPHERE_GLSL}
      uniform sampler2D uNoise; uniform vec3 uAmbient; uniform float uTime, uAmount;
      varying vec2 vUv, vAt; varying vec3 vWP; varying float vFade;
      void main() {
        float n = texture2D(uNoise, vec2(vAt.x / 19.0 + uTime * 0.004, vAt.y / 6.0 - uTime * 0.011)).r * 0.62 + texture2D(uNoise, vec2(vAt.x / 6.1 - uTime * 0.007, vAt.y / 2.1 - uTime * 0.03)).r * 0.38;
        float side = smoothstep(0.0, 0.3, vUv.x) * smoothstep(1.0, 0.7, vUv.x), up = smoothstep(0.0, 0.08, vUv.y) * pow(1.0 - vUv.y, 1.6);
        float a = smoothstep(0.36, 0.78, n) * side * up * uAmount * vFade;
        if (a < 0.004) discard;
        float g = max(dot(normalize(vWP - cameraPosition), uSunDir), 0.0);
        vec3 col = uSunColor * (0.075 + 0.3 * pow(g, 8.0)) + uAmbient * 0.9;
        gl_FragColor = vec4(aerial(col, vWP, cameraPosition), a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
  }), at.length);
  at.forEach((q, i) => m.setMatrixAt(i, q));
  m.frustumCulled = false; m.renderOrder = 1001; // after the sky
  ctx.scene.add(m);
  ctx.onUpdate(() => {
    const sun = G.uSunDir.value.y, calm = 1 - smoothstep(0.8, 2.6, G.uWind.value.z);
    amount.value = 0.62 * calm * smoothstep(-0.12, 0.02, sun) * (1 - smoothstep(0.16, 0.42, sun)) * (0.45 + 0.55 * smoothstep(5e-5, 3e-4, G.uHaze.value.x));
    m.visible = amount.value > 0.01;
  });
}

// ---- People and animals ---------------------------------------------------------------------------------------------

async function camp(ctx: BuildContext) {
  const [dock, cabin, boat] = await Promise.all(['bayou-dock', 'bayou-camp', 'jon-boat'].map((n) => parts(ctx, n)));
  show(ctx, dock, true);
  show(ctx, cabin, false).position.set(CAMP.x, 0, CAMP.z);
  const b = show(ctx, boat, true);
  ctx.onUpdate((_, t) => { b.position.set(11.6 + 0.02 * Math.sin(t * 0.4), 0.012 * Math.sin(t * 0.9), 2.35 + 0.04 * Math.sin(t * 0.31)); b.rotation.set(0.012 * Math.sin(t * 0.8), Math.PI + 0.02 * Math.sin(t * 0.27), 0.007 * Math.sin(t * 1.1)); });
}

/** A lantern on the corner post of the dock. It burns from dusk to dawn. */
async function lantern(ctx: BuildContext) {
  const list = await parts(ctx, 'lantern', { shore: false }), x = 4.8, y = 1.045, z = -2.1;
  for (const { material: m } of list) if (m.transparent) { const glass = m as THREE.MeshStandardMaterial; glass.opacity = 0.25; glass.roughness = 0.05; glass.depthWrite = false; }
  const g = show(ctx, list, false); g.position.set(x, y, z); g.rotation.y = 0.7;
  for (const m of g.children) if (((m as THREE.Mesh).material as THREE.Material).transparent) m.castShadow = false;
  const flame = new THREE.Mesh(new THREE.SphereGeometry(0.014, 10, 10).scale(0.8, 1.7, 0.8), new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 4.2, 1.1) }));
  flame.position.set(x, y + 0.115, z); flame.layers.enable(LAYER_REFLECT);
  ctx.scene.add(flame); ctx.lamp(x, y + 0.13, z);
  ctx.onUpdate(() => { flame.visible = G.uLampColor.value.r > 0; });
}

async function alligators(ctx: BuildContext) {
  // One lies on the bank with its tail in the water. One patrols, and shows no more than its eyes and its back.
  const curl = await parts(ctx, 'alligator', { key: 'gator-rest', vertex: 'transformed.z += 0.42 * pow(smoothstep(0.1, -1.4, position.x), 2.0); transformed.z += 0.1 * smoothstep(0.55, 1.3, position.x);' });
  const still = show(ctx, curl, true);
  still.position.set(BASK.x, Math.max(ctx.ground(BASK.x, BASK.z) - 0.01, 0), BASK.z); still.rotation.y = -0.8;
  const swim = await parts(ctx, 'alligator', { key: 'gator-swim', vertex: 'transformed.z += 0.13 * sin(position.x * 2.6 + uTime * 2.1) * smoothstep(0.5, -1.3, position.x);' });
  const g = show(ctx, swim, true); g.scale.setScalar(1.12);
  const path = new THREE.CatmullRomCurve3([[-34, -26], [-28, -58], [-44, -92], [-66, -84], [-60, -40], [-52, 6], [-36, 14]].map(([x, z]) => new THREE.Vector3(x, 0, z)), true, 'centripetal'), length = path.getLength(), p = new THREE.Vector3(), d = new THREE.Vector3();
  let at = 0.02;
  ctx.onUpdate((dt, t) => { at = (at + (dt * 0.34) / length) % 1; path.getPointAt(at, p); path.getTangentAt(at, d); g.position.set(p.x, -0.2 + 0.008 * Math.sin(t * 0.7), p.z); g.rotation.y = Math.atan2(-d.z, d.x); });
}

async function birds(ctx: BuildContext) {
  const heron = byShore(HERON.x, HERON.z, 2), r = rng(12);
  const wade = (x: number, z: number, turn: number, s = 1) => pose(x, Math.max(ctx.ground(x, z), -0.32), z, turn, s);
  herd(ctx, await parts(ctx, 'great-blue-heron'), [wade(heron.x, heron.z, heron.out + 0.7)], true);
  const egrets = [[-62, -52], [-58, 30], [-4, -84], [4, 46], [-72, -14]].map(([x, z]) => { const q = byShore(x, z, 1.4); return wade(q.x, q.z, q.out + (r() - 0.5) * 2, 0.92 + 0.12 * r()); });
  herd(ctx, await parts(ctx, 'great-egret'), egrets, true);

  // White ibis on their way between the roost and the feeding grounds.
  const N = 13, fly = await parts(ctx, 'ibis-flying', { key: 'ibis', shore: false, vertex: 'float wing = max(abs(position.z) - 0.04, 0.0); float glide = smoothstep(-0.2, 0.5, sin(uTime * 0.5 + float(gl_InstanceID) * 0.35)); float beat = sin(uTime * 14.0 + float(gl_InstanceID) * 1.7) * 0.62 * glide + 0.12; transformed.y += wing * beat - wing * wing * beat * 0.7; transformed.z *= 1.0 - 0.2 * abs(beat);' });
  for (const q of fly) q.material.side = THREE.DoubleSide;
  const flock = herd(ctx, fly, Array.from({ length: N }, () => new THREE.Matrix4()), false);
  const off = Array.from({ length: N }, (_, i) => new THREE.Vector3(-Math.abs(i - 6) * 1.25 + 0.5 * r(), (r() - 0.5) * 0.9, (i - 6) * 1.35 + 0.5 * r()));
  const path = new THREE.CatmullRomCurve3([[30, 34, 420], [-40, 30, 190], [-52, 26, 0], [-34, 27, -170], [-90, 32, -420], [-420, 60, -620], [-760, 80, -100], [-480, 60, 480]].map(([x, y, z]) => new THREE.Vector3(x, y, z)), true, 'centripetal'), length = path.getLength();
  const p = new THREE.Vector3(), d = new THREE.Vector3(), side = new THREE.Vector3(), up = new THREE.Vector3(), m = new THREE.Matrix4();
  let at = 0.12;
  ctx.onUpdate((dt, t) => {
    at = (at + (dt * 12) / length) % 1;
    for (let i = 0; i < N; i++) {
      const u = (at + off[i].x / length + 1) % 1; path.getPointAt(u, p); path.getTangentAt(u, d);
      side.set(-d.z, 0, d.x).normalize(); up.crossVectors(side, d).normalize();
      p.addScaledVector(side, off[i].z + 0.3 * Math.sin(t * 0.5 + i)); p.y += off[i].y + 0.2 * Math.sin(t * 0.8 + i * 2);
      m.makeBasis(d, up, side).setPosition(p); for (const f of flock) f.setMatrixAt(i, m);
    }
    for (const f of flock) f.instanceMatrix.needsUpdate = true;
  });
}

/** Sliders in a row on a log that leans out of the water. */
async function turtles(ctx: BuildContext) {
  const log = await parts(ctx, 'sunken-log'), box = new THREE.Box3().setFromBufferAttribute(log[0].geometry.attributes.position as THREE.BufferAttribute), long = box.max.x - box.min.x > box.max.z - box.min.z ? 0 : Math.PI / 2, high = box.max.y;
  const spots = [byShore(7, -11, 4.5), byShore(-5, 24, 5), byShore(9, 14, 5)], shells: THREE.Matrix4[] = [], r = rng(8);
  const at = spots.map(({ x, z, out }, k) => {
    const s = 1.25 + 0.2 * k, turn = out + 0.6 - k * 0.9, m = pose(x, 0.02, z, turn, s, 0.13);
    for (let i = 0; i < 4 - k; i++) shells.push(m.clone().multiply(pose(-0.1 + i * 0.36 + 0.06 * r(), high * 0.93, 0.01, r() < 0.7 ? 0.3 * (r() - 0.5) : Math.PI, (0.95 + 0.35 * r()) / s)));
    return m.multiply(new THREE.Matrix4().makeRotationY(long)).multiply(new THREE.Matrix4().makeTranslation(0, 0, 0));
  });
  herd(ctx, log, at, true);
  herd(ctx, await parts(ctx, 'slider-turtle'), shells, false);
}

export async function build(ctx: BuildContext) {
  duckweed(ctx);
  mist(ctx);
  await Promise.all([camp(ctx), lantern(ctx), alligators(ctx), birds(ctx), turtles(ctx)]);
}
