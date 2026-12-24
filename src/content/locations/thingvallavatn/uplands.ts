import * as THREE from 'three';
import { fbm2, lerp, smoothstep } from '../../../core/math';
import { loadBitmap } from '../../../render/assets';
import { LAYER_REFLECT } from '../../../render/globals';
import { surface } from '../../../render/surface';
import type { BuildContext, GroundDef } from '../../types';
import { clump, hill, shore } from './shape';

/** Mean colour (linear) of each ground layer, so that the ground does not change where this mesh takes over from it. */
const TONES = [[0.05, 0.048, 0.043], [0.17, 0.176, 0.115], [0.035, 0.033, 0.03], [0.1, 0.045, 0.024], [0.15, 0.12, 0.035]];
const TUFF = [0.135, 0.092, 0.056];
const INNER = 128, OUTER = 1000;

/**
 * Hills and lava from 130 m to 1 km. The satellite has one colour for every ten metres, which looks like bare dunes from here.
 * This ring of finer ground adds what a walker would see: gullies, ribs of tuff, hummocks and the patches of heath.
 */
export async function buildUplands(ctx: BuildContext, ground: GroundDef) {
  const { ground: at } = ctx, fine = ctx.density, sectors = Math.round(lerp(360, 1080, fine)), step = (2 * Math.PI) / sectors, radii = [INNER];
  while (radii[radii.length - 1] < OUTER) radii.push(radii[radii.length - 1] * (1 + step * 1.9));
  const img = await loadBitmap('locations/thingvallavatn/satellite.webp'), S = 256, EXTENT = 24000, crop = (S * EXTENT) / img.width;
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = S;
  const g2 = canvas.getContext('2d', { willReadFrequently: true })!; g2.drawImage(img, (img.width - S) / 2, (img.height - S) / 2, S, S, 0, 0, S, S);
  const sat = g2.getImageData(0, 0, S, S).data;
  const satellite = (x: number, z: number, c: number) => {
    const u = Math.min(S - 1.01, Math.max(0, (x / crop + 0.5) * S - 0.5)), v = Math.min(S - 1.01, Math.max(0, (z / crop + 0.5) * S - 0.5)), i = Math.floor(u), j = Math.floor(v), p = (a: number, b: number) => sat[(b * S + a) * 4 + c];
    return (lerp(lerp(p(i, j), p(i + 1, j), u - i), lerp(p(i, j + 1), p(i + 1, j + 1), u - i), v - j) / 255) * 0.36;
  };

  const high = (x: number, z: number, r: number) => {
    const h = at(x, z), e = -shore(x, z);
    if (h < 0.05) return h - 1;
    const up = hill(h, x, z), inland = smoothstep(0, 14, e), slope = Math.hypot(at(x + 6, z) - at(x - 6, z), at(x, z + 6) - at(x, z - 6)) / 12;
    // Rain cuts gullies into the soft tuff, and the harder ribs stay.
    const ridge = 1 - 2 * Math.abs(fbm2(x / 38 + 3, z / 38, 4)) * 2.2, rib = Math.max(0, fbm2(x / 13, z / 13 + 5, 4) + 0.05);
    const hills = up * ((3.6 * ridge - 1) * smoothstep(0.08, 0.4, slope) + 9 * rib * smoothstep(0.1, 0.4, slope) + 3.5 * smoothstep(1, 7, e) * smoothstep(40, 12, e));
    const flat = (1 - up) * (1.1 + 3.4 * fbm2(x / 12, z / 12, 4) + 1.6 * Math.abs(fbm2(x / 5, z / 5, 2)));
    const rim = smoothstep(INNER, INNER + 24, r) * smoothstep(OUTER, OUTER - 160, r);
    return h + lerp(-1.2, 0.35 + Math.max(-0.2, (hills + flat) * inland), rim);
  };
  const n = radii.length, count = n * sectors, pos = new Float32Array(count * 3), col = new Float32Array(count * 3), rock = new Float32Array(count), idx: number[] = [];
  for (let i = 0; i < n; i++) for (let s = 0; s < sectors; s++) {
    const a = (s + (i % 2) * 0.5) * step, r = radii[i], x = Math.cos(a) * r, z = Math.sin(a) * r;
    pos.set([x, high(x, z, r), z], (i * sectors + s) * 3);
  }
  const wet = (k: number) => pos[k * 3 + 1] < -0.4;
  for (let i = 0; i < n - 1; i++) for (let s = 0; s < sectors; s++) {
    const t = (s + 1) % sectors, a = i * sectors + s, b = i * sectors + t, c = a + sectors, d = b + sectors;
    for (const q of i % 2 ? [[a, b, d], [a, d, c]] : [[a, b, c], [b, d, c]]) if (!q.every(wet)) idx.push(...q);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  const nor = g.attributes.normal;
  for (let k = 0; k < count; k++) {
    const x = pos[k * 3], z = pos[k * 3 + 2], h = pos[k * 3 + 1], r = Math.hypot(x, z);
    if (h < -0.4) continue;
    const slope = Math.sqrt(1 - nor.getY(k) ** 2) / Math.max(nor.getY(k), 0.05), w = ground.weights(x, z, h, slope * 0.8), up = hill(h, x, z), base = Math.max(0, 1 - w[0] - w[1] - w[2] - w[3]);
    rock[k] = up * smoothstep(0.42, 0.75, slope + 0.5 * (clump(x, z, 9, 4) - 0.5));
    const far = 0.25 + 0.75 * smoothstep(620, 950, r);
    for (let c = 0; c < 3; c++) {
      const own = base * TONES[0][c] + w[0] * TONES[1][c] + w[1] * TONES[2][c] + w[2] * TONES[3][c] + w[3] * TONES[4][c];
      col[k * 3 + c] = lerp(lerp(own, TUFF[c], rock[k]), satellite(x, z, c), far);
    }
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('rock', new THREE.BufferAttribute(rock, 1));
  const m = new THREE.Mesh(g, surface(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }), {
    key: 'uplands', shore: false, vertexPars: 'attribute float rock; varying float vRock;', vertex: 'vRock = rock;', fragmentPars: `varying float vRock;
      float bumps(vec2 q) { vec2 t = mat2(0.8, 0.6, -0.6, 0.8) * q; return texture2D(uNoise2, q / 83.0).r * 1.1 + texture2D(uNoise2, t / 27.0).g * 0.65 + texture2D(uNoise2, q / 9.7).r * 0.4; }
      float strata(vec3 p) { return texture2D(uNoise2, vec2(dot(p.xz, vec2(0.6, 0.5)) / 95.0, p.y / 17.0)).g; }`,
    fragment: `{
      float d = distance(vWP, cameraPosition), b = bumps(vWP.xz), s = strata(vWP);
      vec3 wn = inverseTransformDirection(normal, viewMatrix);
      vec2 e = vec2(max(1.0, d * 0.0025), 0.0);
      vec2 gr = vec2(bumps(vWP.xz + e.xy) - b, bumps(vWP.xz + e.yx) - b) / e.x * mix(5.0, 2.5, vRock);
      float ds = (strata(vWP + vec3(0.0, e.x, 0.0)) - s) / e.x;
      wn = normalize(wn - vec3(gr.x, 0.0, gr.y) + vec3(wn.x, -1.0, wn.z) * ds * vRock * 5.0);
      // Bushes stand dark against the straw between them.
      float patches = texture2D(uNoise2, vWP.xz / 143.0).r, bush = smoothstep(0.55, 0.66, texture2D(uNoise2, vWP.zx / 23.0).r * 0.6 + texture2D(uNoise2, vWP.xz / 7.3).g * 0.4);
      diffuseColor.rgb *= mix(mix(0.62, 1.35, smoothstep(0.36, 0.64, b / 2.15)), mix(0.55, 1.5, s), vRock);
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.35, 1.25, 0.95), (1.0 - vRock) * smoothstep(0.5, 0.7, patches) * 0.7);
      diffuseColor.rgb *= mix(1.0, 0.5, bush * (1.0 - vRock));
      normal = normalize((viewMatrix * vec4(wn, 0.0)).xyz);
    }`,
  }));
  m.layers.enable(LAYER_REFLECT); m.receiveShadow = false; m.renderOrder = 7;
  ctx.scene.add(m);
}
