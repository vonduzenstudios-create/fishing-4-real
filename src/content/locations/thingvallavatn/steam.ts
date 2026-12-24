import * as THREE from 'three';
import { clamp, fbm2, rng, smoothstep } from '../../../core/math';
import { ATMOSPHERE_GLSL, ATMOSPHERE_UNIFORMS, G, LAYER_REFLECT } from '../../../render/globals';
import type { BuildContext } from '../../types';
import { RIFT, riftPoint } from './shape';

const VERT = /* glsl */ `
attribute vec4 puff; // place in the cycle, seconds per cycle, size, height that it climbs
attribute vec3 from;
uniform float uTime, uGrow, uDrift; uniform vec4 uWind;
varying vec2 vUv; varying vec3 vWP; varying float vAge, vSeed, vBase;
void main() {
  float age = fract(uTime / puff.y + puff.x);
  float t = age * puff.y;
  vec3 p = from;
  // The wind takes hold of it as it climbs.
  p.xz += uWind.xy * uWind.z * uDrift * t * age * 0.6;
  p.y += puff.w * pow(age, 0.8) / (1.0 + uWind.z * 0.12);
  p.x += sin(uTime * 0.5 + puff.x * 40.0) * 0.12 * puff.z * age;
  float size = puff.z * (0.35 + uGrow * age);
  vec3 to = normalize(cameraPosition - p), r = normalize(vec3(to.z, 0.0, -to.x)), u = cross(to, r);
  float a = puff.x * 50.0 + (puff.x - 0.5) * t * 0.25, c = cos(a), s = sin(a);
  vec2 q = position.xy; vUv = q * 0.5 + 0.5; q = vec2(c * q.x - s * q.y, s * q.x + c * q.y);
  vWP = p + (r * q.x + u * q.y) * size;
  vAge = age; vSeed = puff.x; vBase = from.y;
  gl_Position = projectionMatrix * viewMatrix * vec4(vWP, 1.0);
}`;
const FRAG = /* glsl */ `
${ATMOSPHERE_GLSL}
uniform sampler2D uNoise2; uniform float uTime, uThick, uSoft; uniform vec3 uAmbient;
varying vec2 vUv; varying vec3 vWP; varying float vAge, vSeed, vBase;
void main() {
  vec2 q = vUv - 0.5; float r = length(q) * 2.0;
  float n = texture2D(uNoise2, q * 0.42 + vSeed * 7.3 + uTime * 0.006).r * 0.65 + texture2D(uNoise2, q * 1.1 - vSeed * 3.1 - uTime * 0.011).g * 0.35;
  float a = smoothstep(1.0, 0.15, r + (0.5 - n) * 1.1) * smoothstep(0.3, 0.75, n + 0.25 * (1.0 - r));
  a *= uThick * smoothstep(0.0, 0.12, vAge) * pow(1.0 - vAge, 1.3);
  // It thins out towards the ground and in front of the eyes, so that no edge shows.
  a *= smoothstep(0.0, uSoft, vWP.y - vBase + uSoft * 0.25) * smoothstep(uSoft * 0.8, uSoft * 5.0, distance(vWP, cameraPosition));
  if (a < 0.003) discard;
  vec3 view = normalize(vWP - cameraPosition);
  float mu = dot(view, uSunDir), glow = 0.5 + 2.6 * pow(max(mu, 0.0), 6.0);
  vec3 col = uSunColor * smoothstep(-0.02, 0.1, uSunDir.y) * 0.16 * glow + uAmbient * 2.6;
  gl_FragColor = vec4(aerial(col, vWP, cameraPosition), a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** Soft noise in two channels. It is mirrored at its edges, so it repeats without a seam. */
function billows() {
  const n = 96, d = new Uint8Array(n * n * 4);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const k = (j * n + i) * 4; d[k] = 255 * clamp(0.5 + 1.1 * fbm2(i / 17, j / 17, 5)); d[k + 1] = 255 * clamp(0.5 + 1.1 * fbm2(i / 13 + 50, j / 13, 5)); d[k + 3] = 255; }
  const t = new THREE.DataTexture(d, n, n); t.wrapS = t.wrapT = THREE.MirroredRepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}

interface Source { from: [number, number, number]; size: number; climb: number; seconds: number }

function cloud(ctx: BuildContext, noise: THREE.Texture, list: Source[], o: { grow: number; drift: number; soft: number }) {
  const r = rng(list.length * 7), g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  g.setAttribute('from', new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap((s) => s.from)), 3));
  g.setAttribute('puff', new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap((s) => [r(), s.seconds * (0.8 + 0.4 * r()), s.size * (0.7 + 0.6 * r()), s.climb * (0.6 + 0.8 * r())])), 4));
  g.instanceCount = list.length;
  const uThick = { value: 0 };
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false,
    uniforms: { ...ATMOSPHERE_UNIFORMS, uTime: G.uTime, uWind: G.uWind, uAmbient: G.uAmbient, uNoise2: { value: noise }, uThick, uGrow: { value: o.grow }, uDrift: { value: o.drift }, uSoft: { value: o.soft } },
  }));
  m.frustumCulled = false; m.renderOrder = 20; m.layers.enable(LAYER_REFLECT);
  ctx.scene.add(m);
  return uThick;
}

/** Steam over the spring, thick when the air is cold and still, and the plume of the Nesjavellir geothermal field behind the hills. */
export function buildSteam(ctx: BuildContext) {
  const noise = billows(), r = rng(21), near: Source[] = [], n = Math.round(80 * (0.4 + 0.6 * ctx.density));
  for (let i = 0; i < n; i++) {
    const s = -RIFT.inland + 3 + (r() ** 1.4) * 46, [x, z] = riftPoint(s), side = (r() - 0.5) * (s < 2 ? 2.2 : 4);
    near.push({ from: [x + side, Math.max(0, Math.min(0.1, ctx.ground(x + side, z))), z + (r() - 0.5) * 2], size: 1 + r() * 1.3, climb: s < 0 ? 2.6 : 1.5, seconds: 9 });
  }
  const spring = cloud(ctx, noise, near, { grow: 1.5, drift: 0.32, soft: 0.45 });
  const far: Source[] = [];
  for (const [x, z, k] of [[-2640, 4640, 1], [-2420, 4760, 0.7], [-2900, 4480, 0.5]]) for (let i = 0; i < 16; i++) far.push({ from: [x, 70, z], size: 95 * k, climb: 420 * k, seconds: 110 });
  const plume = cloud(ctx, noise, far, { grow: 1.7, drift: 0.9, soft: 40 });
  ctx.onUpdate(() => {
    const cold = 1 - 0.55 * smoothstep(0.05, 0.4, G.uSunDir.value.y), still = clamp(1.25 - G.uWind.value.z * 0.11, 0.35, 1);
    spring.value = 0.34 * cold * still; plume.value = 0.55;
  });
}
