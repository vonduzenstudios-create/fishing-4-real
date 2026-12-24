import * as THREE from 'three';
import { fbm2, lerp, smoothstep } from '../../../core/math';
import { surface } from '../../../render/surface';
import type { BuildContext } from '../../types';
import { mist } from './mist';
import { CHUTES, FALL, UPPER_FALL, across, centre, halfWidth, level, place } from './valley';

/** A grid of points. `at` gives the position for u across and v along the current, both 0..1. */
function sheet(nu: number, nv: number, at: (u: number, v: number) => [number, number, number]) {
  const g = new THREE.PlaneGeometry(1, 1, nu, nv), p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) { const u = uv.getX(i), v = 1 - uv.getY(i); p.setXYZ(i, ...at(u, v)); uv.setXY(i, u, v); }
  g.computeVertexNormals();
  return g;
}
function merge(list: THREE.BufferGeometry[], tags: number[]) {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], tag: number[] = [], idx: number[] = [];
  list.forEach((g, k) => {
    const first = pos.length / 3;
    pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array); uv.push(...g.attributes.uv.array);
    for (let i = 0; i < g.attributes.position.count; i++) tag.push(tags[k]);
    for (const i of g.index!.array) idx.push(first + i);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('wide', new THREE.Float32BufferAttribute(tag, 1)); g.setIndex(idx);
  return g;
}

/** Water that falls over the rock steps, the stream above them, and the white water where it lands. */
export function addCascade({ scene, rng, onUpdate, sound }: BuildContext) {
  const falls: THREE.BufferGeometry[] = [], widths: number[] = [], landings: [s: number, n: number, half: number, y: number][] = [];
  for (const [step, low] of [[FALL, 0], [UPPER_FALL, level(UPPER_FALL + 0.5)]] as const) {
    const high = level(step - 1.7), drop = high - low;
    for (const [c, half] of CHUTES) {
      const w = halfWidth(step - 1.5), mid = centre(step - 1.5) + c * w;
      // It slides over the lip, then falls free and spreads.
      falls.push(sheet(16, 26, (u, v) => {
        const x = (u - 0.5) * 2, run = v * 3.9, lip = 1.55, air = Math.max(0, run - lip), fan = half * (1.12 + 0.4 * smoothstep(0.35, 1, v));
        const y = high - 0.05 - 0.05 * run - drop * 1.07 * Math.min(1, (air / 1.85) ** 1.75) + 0.07 * (1 - x * x);
        const [px, pz] = place(step - 2.55 + run + 0.22 * fbm2(x * 1.7 + c * 9, step, 2), mid + x * fan + 0.2 * v * Math.sin(v * 5 + c * 9));
        return [px, y, pz];
      }));
      widths.push(half * 2.4);
      landings.push([step + 1.15, mid, half, low]);
    }
  }
  const white = surface(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.35, transparent: true, side: THREE.DoubleSide, depthWrite: false }), {
    shore: false, key: 'fall', vertexPars: 'attribute float wide; varying vec3 vFall;',
    vertex: `vFall = vec3(uv, wide);
      { float k = smoothstep(0.35, 1.0, uv.y);
        transformed += normal * k * 0.07 * (sin(uv.x * wide * 9.0 + uv.y * 7.0 - uTime * 9.0) + sin(uv.x * wide * 17.0 - uv.y * 13.0 + uTime * 13.0) * 0.6); }`,
    fragmentPars: 'varying vec3 vFall;',
    fragment: `{
      // Threads of water. They stretch and speed up as they fall.
      float v = pow(vFall.y, 0.72), x = vFall.x * vFall.z;
      float bend = (texture2D(uNoise2, vec2(x * 0.3, v * 0.5 - uTime * 0.5)).r - 0.5) * 0.16;
      float a = texture2D(uNoise2, vec2(x * 1.05 + bend, v * 0.55 - uTime * 0.72)).r;
      float b = texture2D(uNoise2, vec2(x * 2.6 + bend * 2.0, v * 0.9 - uTime * 1.15 + 0.3)).b;
      float c = texture2D(uNoise2, vec2(x * 5.5, v * 1.7 - uTime * 1.9)).a;
      float air = smoothstep(0.3, 0.62, vFall.y);
      float foam = smoothstep(mix(0.62, 0.34, air), mix(0.86, 0.68, air), a * 0.5 + b * 0.35 + c * 0.25);
      float side = smoothstep(0.0, 0.16, vFall.x + (a - 0.5) * 0.14) * smoothstep(1.0, 0.84, vFall.x + (b - 0.5) * 0.14);
      float ends = smoothstep(0.0, 0.16, vFall.y) * smoothstep(1.0, 0.93, vFall.y);
      diffuseColor.rgb = mix(vec3(0.05, 0.11, 0.105), vec3(0.8, 0.86, 0.88) * (0.72 + 0.4 * c), foam);
      diffuseColor.a = side * ends * mix(0.5, 0.96, foam);
      roughnessFactor = mix(0.08, 0.7, foam);
      normal = normalize(normal + (viewMatrix * vec4(a - 0.5, b - 0.5, c - 0.5, 0.0)).xyz * 0.7);
    }`,
  });
  const fall = new THREE.Mesh(merge(falls, widths), white);
  fall.renderOrder = 12; fall.receiveShadow = true; fall.frustumCulled = false; fall.layers.enable(4);
  scene.add(fall);

  // The stream above. It is too shallow and too far to look into, so a dark, moving surface is enough.
  const stream = sheet(10, 190, (u, v) => { const s = lerp(FALL - 1.7, -235, v), [x, z] = place(s, centre(s) + (u - 0.5) * 2 * (halfWidth(s) + 0.7)); return [x, level(s) + 0.02, z]; });
  const upper = new THREE.Mesh(stream, surface(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.1, envMapIntensity: 0.6 }), {
    shore: false, key: 'upper-stream', vertexPars: 'varying vec2 vRun;', vertex: 'vRun = vec2(uv.x * 14.0, uv.y * 200.0);', fragmentPars: 'varying vec2 vRun;',
    fragment: `{
      vec2 q = vec2(vRun.x, vRun.y + uTime * 1.5);
      float a = texture2D(uNoise2, q * vec2(0.17, 0.07)).r, b = texture2D(uNoise2, q * vec2(0.5, 0.23) + vec2(0.0, uTime * 0.05)).b, c = texture2D(uNoise2, q * vec2(1.3, 0.8)).a;
      float foam = smoothstep(0.5, 0.78, a * 0.45 + b * 0.4 + c * 0.2 + 0.1 * texture2D(uNoise2, vRun * 0.05).g);
      diffuseColor.rgb = mix(vec3(0.028, 0.05, 0.044), vec3(0.72, 0.78, 0.8), foam);
      roughnessFactor = mix(0.09, 0.8, foam);
      vec2 g = vec2(b - 0.5, c - 0.5) * 0.5 + (a - 0.5) * 0.4;
      normal = normalize(normal + (viewMatrix * vec4(g.x, 0.0, g.y, 0.0)).xyz);
    }`,
  }));
  upper.renderOrder = 4; upper.receiveShadow = true; upper.layers.enable(4);
  scene.add(upper);

  // White water that boils up and drifts out into the pool.
  const boil = merge(landings.map(([s, n, half, y]) => sheet(8, 12, (u, v) => { const [x, z] = place(s - 1 + v * (y ? 3.4 : 6.2), n + (0.5 - u) * 2 * (half + 0.7) * (1 + 0.55 * v)); return [x, y + 0.06, z]; })), landings.map(([, , half]) => half));
  const foam = new THREE.Mesh(boil, surface(new THREE.MeshStandardMaterial({ color: '#dfe8ea', roughness: 0.75, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -40 }), {
    shore: false, key: 'boil', vertexPars: 'varying vec2 vBoil;', normal: 'objectNormal = vec3(0.0, 1.0, 0.0);',
    vertex: 'vBoil = uv; transformed.y += 0.035 * (1.0 - uv.y) * (sin(uTime * 5.0 + position.x * 5.0) + sin(uTime * 7.0 + position.z * 6.0));',
    fragmentPars: 'varying vec2 vBoil;',
    fragment: `{
      vec2 q = vWP.xz - vec2(${(-0.695).toFixed(3)}, 0.719) * uTime * 0.55;
      float a = texture2D(uNoise2, q * 0.33).b, b = texture2D(uNoise2, q * 0.95 + a * 0.2).a, c = texture2D(uNoise2, vWP.xz * 0.6 + uTime * 0.09).r;
      float edge = smoothstep(0.0, 0.3, vBoil.x) * smoothstep(1.0, 0.7, vBoil.x) * smoothstep(0.0, 0.08, vBoil.y);
      float want = edge * (1.0 - vBoil.y) * 1.35;
      diffuseColor.a = smoothstep(1.0 - want, 1.25 - want * 0.9, a * 0.5 + b * 0.35 + c * 0.35) * 0.95;
    }`,
  }));
  foam.renderOrder = 11; foam.frustumCulled = false; foam.receiveShadow = true;
  scene.add(foam);

  scene.add(mist(rng, { count: 24, size: 1.05, rise: 1.0, life: 2.8, opacity: 0.11, at: (r, i) => { const [s, n, half, y] = landings[i % (landings.length / 2)], [x, z] = place(s + r() * 0.9, n + (r() - 0.5) * 2 * half); return new THREE.Vector3(x, y + 0.1, z); } }));

  // The roar of the fall, in pieces that overlap.
  const [x, z] = place(FALL + 1, across(...place(FALL, centre(FALL))));
  let wait = 0;
  onUpdate((dt) => { if ((wait -= dt) < 0) { wait = 3.1; sound('mountain-cascade', x, 0.6, z); } });
}
