import * as THREE from 'three';
import { clamp, lerp, smoothstep } from '../../../core/math';
import { G, LAYER_REFLECT } from '../../../render/globals';
import { surface } from '../../../render/surface';
import type { BuildContext } from '../../types';

/** Collects strips of white water. `fall` runs across and along in metres, `kind` is the share that stays in dry weather, the distance to the player and a seed. */
class Falls {
  private p: number[] = []; private f: number[] = []; private k: number[] = []; private i: number[] = [];
  strip(path: THREE.Vector3[], width: (t: number) => number, keep: number, seed: number) {
    const n = path.length, first = this.p.length / 3, side = new THREE.Vector3(), dir = new THREE.Vector3(), eye = new THREE.Vector3(); let s = 0;
    path.forEach((c, j) => {
      dir.subVectors(path[Math.min(j + 1, n - 1)], path[Math.max(j - 1, 0)]);
      if (j) s += c.distanceTo(path[j - 1]);
      // Each strip faces the point, where the player stands.
      side.crossVectors(dir, eye.copy(c).negate()).normalize();
      const w = width(j / (n - 1)) / 2, d = c.length();
      for (const u of [-1, 0, 1]) { this.p.push(c.x + side.x * w * u, c.y + side.y * w * u, c.z + side.z * w * u); this.f.push(u, s, w, j / (n - 1)); this.k.push(keep, d, seed); }
      if (j) for (const q of [0, 1]) { const a = first + (j - 1) * 3 + q; this.i.push(a, a + 3, a + 1, a + 1, a + 3, a + 4); }
    });
  }
  mesh() {
    const g = new THREE.BufferGeometry(), up = new Float32Array(this.p.length);
    for (let i = 1; i < up.length; i += 3) up[i] = 1;
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(up, 3));
    g.setAttribute('fall', new THREE.Float32BufferAttribute(this.f, 4)); g.setAttribute('kind', new THREE.Float32BufferAttribute(this.k, 3)); g.setIndex(this.i);
    const m = surface(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, transparent: true, depthWrite: false, side: THREE.DoubleSide }), {
      key: 'fiord-falls', shore: false,
      vertexPars: 'attribute vec4 fall; attribute vec3 kind; varying vec4 vFall; varying vec3 vKind;', vertex: 'vFall = fall; vKind = kind;',
      normal: 'objectNormal = normalize(vec3(-position.x, 0.6 * length(position.xz), -position.z));',
      fragmentPars: 'varying vec4 vFall; varying vec3 vKind;',
      fragment: `{
        float x = vFall.x * vFall.z, far = smoothstep(900.0, 3000.0, vKind.y);
        // Water falls at about 25 m/s once it is off the rock. Far away the eye sees only that it moves, slowly.
        float s = vFall.y - uTime * mix(17.0, 9.0, far);
        float a = texture2D(uNoise2, vec2(x / 21.0 + vKind.z, s / 190.0)).r, b = texture2D(uNoise2, vec2(x / 6.5 + vKind.z * 3.0, s / 64.0)).g, c = texture2D(uNoise2, vec2(x / 40.0, (s + uTime * 6.0) / 75.0)).b;
        float body = a * 0.45 + b * 0.35 + c * 0.2;
        float edge = 1.0 - smoothstep(0.35, 1.0, abs(vFall.x) + (b - 0.5) * 0.9);
        float amount = max(vKind.x, smoothstep(0.12, 0.75, uWetness));
        float alpha = edge * smoothstep(0.6 - 0.5 * amount, 0.86 - 0.42 * amount, body + 0.14) * smoothstep(0.0, 0.03, vFall.w) * (1.0 - smoothstep(0.9, 1.0, vFall.w));
        diffuseColor = vec4(mix(vec3(0.7, 0.76, 0.8), vec3(1.0), smoothstep(0.3, 0.6, body)), alpha * amount * mix(0.95, 0.72, far));
        roughnessFactor = 1.0;
      }`,
    });
    const mesh = new THREE.Mesh(g, m); mesh.renderOrder = 1010; mesh.layers.enable(LAYER_REFLECT); mesh.frustumCulled = false;
    return mesh;
  }
}

/** Bowen Falls: a short drop into a basin, which throws the river out from the cliff, then a fall of more than a hundred metres. */
function bowen(ctx: BuildContext, falls: Falls) {
  const lip = new THREE.Vector3(196, 0, -550), out = new THREE.Vector2(-0.97, 0.24), at = (d: number, y: number) => new THREE.Vector3(lip.x + out.x * d, y, lip.z + out.y * d);
  const top = Math.max(ctx.ground(lip.x, lip.z), 118) + 3, path: THREE.Vector3[] = [];
  for (let i = 0; i <= 5; i++) { const t = i / 5; path.push(at(8 * t, top - 19 * t * t)); }
  // The water leaves the basin a little upwards.
  for (let i = 1; i <= 26; i++) { const t = (i / 26) * 5.15, d = 8 + 9.4 * t; path.push(at(d, Math.max(top - 19 + 3.4 * t - 4.6 * t * t, ctx.ground(lip.x + out.x * d, lip.z + out.y * d) + 1.5))); }
  falls.strip(path, (t) => lerp(9, 27, t ** 0.8), 0.9, 0.31);
  return path[path.length - 1];
}

/** After rain every gully carries water. The paths follow the real slopes downhill. */
function threads(ctx: BuildContext, falls: Falls) {
  const { rng: r, ground } = ctx, used: THREE.Vector3[] = []; let made = 0;
  for (let tries = 0; tries < 9000 && made < 90; tries++) {
    const a = r() * 6.283, d = 1020 + 4800 * r() ** 1.6, x0 = Math.cos(a) * d, z0 = Math.sin(a) * d, h0 = ground(x0, z0), e = 14;
    if (h0 < 170 || h0 > 1250) continue;
    const lap = ground(x0 + 30, z0) + ground(x0 - 30, z0) + ground(x0, z0 + 30) + ground(x0, z0 - 30) - 4 * h0;
    if (lap < 1.5 || used.some((u) => Math.hypot(u.x - x0, u.z - z0) < 60 + d * 0.03)) continue;
    const path: THREE.Vector3[] = []; let x = x0, z = z0, vx = 0, vz = 0, gone = false;
    for (let i = 0; i < 70; i++) {
      const h = ground(x, z), gx = (ground(x + e, z) - ground(x - e, z)) / (2 * e), gz = (ground(x, z + e) - ground(x, z - e)) / (2 * e), g = Math.hypot(gx, gz);
      if (h < 1.5 || g < 0.6) break;
      // Falling water keeps most of its direction, so small bends in the data do not make it wriggle.
      if (!i) { vx = gx / g; vz = gz / g; } else { vx = vx * 0.72 + (gx / g) * 0.28; vz = vz * 0.72 + (gz / g) * 0.28; const q = Math.hypot(vx, vz) || 1; vx /= q; vz /= q; }
      // Stand clear of the slope, towards the player, because the drawn land is coarser than the path.
      const l = Math.hypot(x, z), lift = 3 + l * 0.0035;
      path.push(new THREE.Vector3(x - (gx / g) * lift, h + lift * 0.7, z - (gz / g) * lift));
      if (gx * x + gz * z < 0) { gone = true; break; } // it turned away from the player
      const step = clamp(14 / g, 5, 15) + l * 0.0012; x -= vx * step; z -= vz * step;
    }
    if (gone || path.length < 7 || path[0].y - path[path.length - 1].y < 110) continue;
    used.push(new THREE.Vector3(x0, 0, z0));
    const w = 2.2 + d * 0.0021 * (0.7 + 0.8 * r());
    falls.strip(path, (t) => w * (0.6 + 0.9 * t), made % 9 === 0 ? 0.45 : 0, r()); made++;
  }
}

/**
 * Banks of cloud that hang on the walls after rain. Each is a bent sheet that follows the wall a little in front of it. Where the
 * wall ends it floats on in the air, because its distance may only change slowly from one column to the next.
 */
function cloud(ctx: BuildContext) {
  const { rng: r } = ctx, A = 540, R = 110, near = 480, far = 11000, COLS = 26, ROWS = 8, step = 6.28319 / A;
  const dist = (j: number) => near * Math.pow(far / near, j / R), land = new Float32Array(A * (R + 1));
  for (let i = 0; i < A; i++) for (let j = 0; j <= R; j++) land[i * (R + 1) + j] = ctx.ground(Math.sin(i * step) * dist(j), -Math.cos(i * step) * dist(j));
  /** Distance to the wall in one direction, at one height. */
  const wall = (i: number, h: number) => { const row = (((i % A) + A) % A) * (R + 1); for (let j = 0; j <= R; j++) if (land[row + j] > h) return dist(j); return 1e6; };
  const pos: number[] = [], bank: number[] = [], kind: number[] = [], idx: number[] = []; let made = 0;
  for (let tries = 0; tries < 900 && made < 58; tries++) {
    const mid = Math.floor(r() * A), level = 130 + 640 * r() ** 1.5, d0 = wall(mid, level);
    if (d0 > 8500 || d0 < 700) continue;
    const wide = Math.max(2, Math.round((lerp(0.28, 0.75, r()) * Math.min(1, 2600 / d0 + 0.35)) / step / COLS)), tall = lerp(45, 120, r()) * (0.8 + d0 / 9000), seed = r();
    const d: number[][] = [];
    for (let v = 0; v <= ROWS; v++) d.push(Array.from({ length: COLS + 1 }, (_, u) => Math.min(wall(mid + (u - COLS / 2) * wide, level + (v / ROWS * 2 - 1) * tall), wall(mid + (u - COLS / 2 + 0.5) * wide, level + (v / ROWS * 2 - 1) * tall))));
    const side = 0.55 * wide * step * d0, rise = (tall * 2 / ROWS) * 1.1;
    for (let pass = 0; pass < 2; pass++) {
      for (let v = 0; v <= ROWS; v++) { for (let u = 1; u <= COLS; u++) d[v][u] = Math.min(d[v][u], d[v][u - 1] + side); for (let u = COLS - 1; u >= 0; u--) d[v][u] = Math.min(d[v][u], d[v][u + 1] + side); }
      for (let u = 0; u <= COLS; u++) { for (let v = 1; v <= ROWS; v++) d[v][u] = Math.min(d[v][u], d[v - 1][u] + rise); for (let v = ROWS - 1; v >= 0; v--) d[v][u] = Math.min(d[v][u], d[v + 1][u] + rise * 0.4); }
    }
    const first = pos.length / 3;
    for (let v = 0; v <= ROWS; v++) for (let u = 0; u <= COLS; u++) {
      const a = (mid + (u - COLS / 2) * wide) * step, l = d[v][u] * 0.955 - 12, y = level + ((v / ROWS) * 2 - 1) * tall;
      pos.push(Math.sin(a) * l, y, -Math.cos(a) * l); bank.push((u / COLS) * 2 - 1, (v / ROWS) * 2 - 1, (u - COLS / 2) * wide * step * d0, y); kind.push(made / 58, seed, d0);
      if (u < COLS && v < ROWS) { const q = first + v * (COLS + 1) + u; idx.push(q, q + 1, q + COLS + 1, q + 1, q + COLS + 2, q + COLS + 1); }
    }
    made++;
  }
  const g = new THREE.BufferGeometry(), up = new Float32Array(pos.length); for (let i = 1; i < up.length; i += 3) up[i] = 1;
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(up, 3));
  g.setAttribute('bank', new THREE.Float32BufferAttribute(bank, 4)); g.setAttribute('kind', new THREE.Float32BufferAttribute(kind, 3)); g.setIndex(idx);
  const amount = { value: 0 };
  const m = surface(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, transparent: true, depthWrite: false, side: THREE.DoubleSide }), {
    key: 'fiord-cloud', shore: false, uniforms: { uCling: amount },
    vertexPars: 'attribute vec4 bank; attribute vec3 kind; varying vec4 vBank; varying vec3 vKind;', vertex: 'vBank = bank; vKind = kind;',
    normal: 'objectNormal = normalize(vec3(-position.x, 1.4 * length(position.xz), -position.z));',
    fragmentPars: 'varying vec4 vBank; varying vec3 vKind; uniform float uCling;',
    fragment: `{
      float size = 0.55 + vKind.z / 3200.0;
      vec2 q = vec2(vBank.z, vBank.w * 1.9) / size + vec2(vKind.y * 9000.0 - uTime * 0.7, vKind.y * 5000.0);
      float n0 = texture2D(uNoise2, q / 1500.0).r, n1 = texture2D(uNoise2, q / 470.0 + 0.3).g, n2 = texture2D(uNoise2, q / 150.0 - vec2(uTime * 0.0006, 0.0)).r, n3 = texture2D(uNoise2, q / 52.0).g;
      float n = n0 * 0.34 + n1 * 0.32 + n2 * 0.22 + n3 * 0.12;
      // Flat below, torn above.
      float y = vBank.y < 0.0 ? vBank.y * 1.25 : vBank.y, r2 = vBank.x * vBank.x + y * y;
      float a = smoothstep(0.34, 0.74, n + 0.22 - 0.62 * r2) * smoothstep(1.0, 0.7, max(abs(vBank.x), abs(vBank.y)));
      float here = smoothstep(vKind.x - 0.12, vKind.x + 0.12, uCling);
      diffuseColor = vec4(vec3(0.58, 0.6, 0.62) * (0.72 + 0.4 * n + 0.14 * vBank.y), a * here * 0.86);
    }`,
  });
  const mesh = new THREE.Mesh(g, m); mesh.renderOrder = 1012; mesh.frustumCulled = false; mesh.layers.enable(LAYER_REFLECT);
  ctx.scene.add(mesh);
  ctx.onUpdate(() => { amount.value = clamp(smoothstep(1.1e-5, 3.2e-5, G.uHaze.value.x) * 0.75 + G.uWetness.value * 0.4) * 1.12 - 0.12; mesh.visible = amount.value > -0.1; });
}

/** Spray that drifts from the foot of the big fall, on a few upright cards that turn to the player. */
function spray(ctx: BuildContext, foot: THREE.Vector3) {
  const g = new THREE.PlaneGeometry(1, 1);
  const m = surface(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, transparent: true, depthWrite: false }), {
    key: 'fiord-spray', shore: false, vertexPars: 'varying vec2 vCard; varying float vSeed;', vertex: 'vCard = uv * 2.0 - 1.0; vSeed = instanceMatrix[3].x * 0.37;', normal: 'objectNormal = vec3(0.0, 0.6, 0.8);',
    fragmentPars: 'varying vec2 vCard; varying float vSeed;',
    fragment: `{ vec2 q = vCard * 0.16 + vec2(vSeed - uTime * 0.012, vSeed * 1.7 - uTime * 0.02); float n = texture2D(uNoise2, q).r * 0.6 + texture2D(uNoise2, q * 3.1).g * 0.4;
      diffuseColor = vec4(vec3(0.95), smoothstep(1.0, 0.1, length(vCard) + (0.5 - n) * 0.9) * 0.4 * (0.75 + 0.6 * uWetness)); }`,
  });
  const mesh = new THREE.InstancedMesh(g, m, 6), turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(-foot.x, -foot.z)), r = ctx.rng;
  for (let i = 0; i < 6; i++) { const w = 34 + 34 * r(); mesh.setMatrixAt(i, new THREE.Matrix4().compose(new THREE.Vector3(foot.x + (r() - 0.6) * 34, foot.y + 9 + r() * 22, foot.z + 8 + r() * 26), turn, new THREE.Vector3(w, w * 0.8, 1))); }
  mesh.renderOrder = 1011; mesh.frustumCulled = false; mesh.layers.enable(LAYER_REFLECT);
  ctx.scene.add(mesh);
}

export function build(ctx: BuildContext) {
  const falls = new Falls();
  const foot = bowen(ctx, falls); spray(ctx, foot); threads(ctx, falls);
  ctx.scene.add(falls.mesh());
  cloud(ctx);
  // Each piece of the roar fades in while the last one fades out.
  let left = 0.5;
  ctx.onUpdate((dt) => { if ((left -= dt) < 0) { left = 6; ctx.sound('waterfall-roar', foot.x, foot.y + 12, foot.z, 2.2 + 2.2 * G.uWetness.value); } });
}
