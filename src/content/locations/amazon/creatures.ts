import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { G } from '../../../render/globals';
import { surface, type SurfaceOptions } from '../../../render/surface';

// Bodies of the animals. They look along +z. Every geometry has the same attributes: position, normal, color and `span`,
// the distance from the shoulder along a wing (negative on the left side, 0 on the body).

type V3 = [number, number, number];
interface Ring { at: V3; rx: number; ry: number; color: string }

function finish(pos: number[], col: number[], span: number[], index: number[]) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('span', new THREE.Float32BufferAttribute(span, 1));
  g.setIndex(index); g.computeVertexNormals();
  return g;
}

/** A smooth body through a row of rings. The path only bends up and down, so the side of every ring is x. */
export function tube(rings: Ring[], around = 12, steps = 4) {
  const path = new THREE.CatmullRomCurve3(rings.map((r) => new THREE.Vector3(...r.at))), n = (rings.length - 1) * steps, pos: number[] = [], col: number[] = [], span: number[] = [], index: number[] = [];
  const up = new THREE.Vector3(), side = new THREE.Vector3(1, 0, 0), c = new THREE.Color(), d = new THREE.Color();
  for (let i = 0; i <= n; i++) {
    const t = i / n, k = Math.min(rings.length - 2, Math.floor(i / steps)), f = i / steps - k, s = f * f * (3 - 2 * f), a = rings[k], b = rings[k + 1];
    const p = path.getPoint(t), dir = path.getTangent(t);
    up.crossVectors(dir, side).normalize();
    const rx = a.rx + (b.rx - a.rx) * s, ry = a.ry + (b.ry - a.ry) * s; c.set(a.color).lerp(d.set(b.color), s);
    for (let j = 0; j <= around; j++) {
      const w = (j / around) * Math.PI * 2, u = Math.cos(w) * rx, v = Math.sin(w) * ry;
      pos.push(p.x + side.x * u + up.x * v, p.y + side.y * u + up.y * v, p.z + side.z * u + up.z * v); col.push(c.r, c.g, c.b); span.push(0);
      if (i < n && j < around) { const q = i * (around + 1) + j, r = q + around + 1; index.push(q, q + 1, r, q + 1, r + 1, r); }
    }
  }
  return finish(pos, col, span, index);
}

/** A thin sheet from cross lines that go from front to back. Used for wings, tails and fins. */
export function sheet(lines: { front: V3; back: V3; span?: number }[], colors: (along: number, back: number) => string, rows = 6) {
  const pos: number[] = [], col: number[] = [], span: number[] = [], index: number[] = [], c = new THREE.Color();
  lines.forEach((l, i) => {
    for (let j = 0; j <= rows; j++) {
      const t = j / rows; c.set(colors(i / (lines.length - 1), t));
      pos.push(...([0, 1, 2] as const).map((k) => l.front[k] + (l.back[k] - l.front[k]) * t)); col.push(c.r, c.g, c.b); span.push(l.span ?? 0);
      if (i < lines.length - 1 && j < rows) { const q = i * (rows + 1) + j, r = q + rows + 1; index.push(q, q + 1, r, q + 1, r + 1, r); }
    }
  });
  return finish(pos, col, span, index);
}

/** Both wings of a bird. `chord` gives the front and back edge in metres at 0..1 of the length of one wing. */
function wings(shoulder: V3, length: number, chord: (t: number) => [number, number], colors: (along: number, back: number) => string) {
  return [1, -1].map((side) => sheet(Array.from({ length: 15 }, (_, i) => {
    const t = i / 14, [f, b] = chord(t), x = side * (shoulder[0] + t * length);
    return { front: [x, shoulder[1] + 0.012 * (1 - t), shoulder[2] + f] as V3, back: [x, shoulder[1], shoulder[2] + b] as V3, span: side * (t * length + 1e-4) };
  }), colors));
}

/** Folds the wings at the shoulder and at the wrist. `uFlap`: angle of the arm, angle of the hand, length of the arm, x of the shoulder. */
const FLAP = {
  vertexPars: 'attribute float span; uniform vec4 uFlap;',
  vertex: `if (abs(span) > 0.0) {
    float s = abs(span), arm = min(s, uFlap.z), hand = max(s - uFlap.z, 0.0), a = uFlap.x, b = uFlap.x + uFlap.y;
    transformed.x = sign(span) * (uFlap.w + cos(a) * arm + cos(b) * hand);
    transformed.y += sin(a) * arm + sin(b) * hand;
  }`,
};

export interface Creature { mesh: THREE.Mesh; flap: THREE.Vector4 }

export function creature(parts: THREE.BufferGeometry[], options: { arm?: number; shoulder?: number; roughness?: number; key: string } & SurfaceOptions): Creature {
  const { arm = 1, shoulder = 0, roughness = 0.7, ...rest } = options, flap = new THREE.Vector4(0, 0, arm, shoulder);
  const material = surface(new THREE.MeshStandardMaterial({ vertexColors: true, roughness, side: THREE.DoubleSide }), {
    ...rest, vertexPars: FLAP.vertexPars + (rest.vertexPars ?? ''), vertex: FLAP.vertex + (rest.vertex ?? ''), uniforms: { uFlap: { value: flap }, ...rest.uniforms },
  });
  const mesh = new THREE.Mesh(mergeGeometries(parts), material); mesh.frustumCulled = false;
  return { mesh, flap };
}

/** Scarlet macaw, 85 cm with its tail. */
export function macaw() {
  const RED = '#a5170f', BLUE = '#1b3f7d', GOLD = '#c08a1c', body = tube([
    { at: [0, 0.005, 0.245], rx: 0.002, ry: 0.002, color: '#17130f' }, { at: [0, 0.012, 0.235], rx: 0.012, ry: 0.018, color: '#d8cfb8' }, { at: [0, 0.022, 0.21], rx: 0.026, ry: 0.033, color: '#e8dccb' },
    { at: [0, 0.028, 0.18], rx: 0.036, ry: 0.041, color: '#d9563f' }, { at: [0, 0.018, 0.12], rx: 0.042, ry: 0.045, color: RED }, { at: [0, 0.002, 0.03], rx: 0.062, ry: 0.06, color: RED }, { at: [0, -0.002, -0.08], rx: 0.052, ry: 0.048, color: RED },
    { at: [0, 0.004, -0.18], rx: 0.026, ry: 0.022, color: '#2f63a8' }, { at: [0, 0.006, -0.24], rx: 0.008, ry: 0.008, color: '#2f63a8' }], 12, 3);
  const tail = sheet([-1, -0.6, -0.25, 0, 0.25, 0.6, 1].map((u) => ({ front: [u * 0.018, 0.006, -0.17], back: [u * 0.032, -0.012, -0.36 - 0.29 * (1 - Math.abs(u))] })), (_, b) => (b < 0.2 ? '#2f63a8' : b < 0.85 ? RED : '#3a3f8c'));
  const wing = wings([0.045, 0.02, 0.07], 0.48, (t) => [0.055 + 0.05 * Math.sin(Math.min(t * 2.2, 1.57)) - 0.13 * t * t, -0.13 - 0.035 * t - 0.03 * Math.sin(t * 9) * t + 0.11 * Math.max(0, t - 0.72) / 0.28],
    (a, b) => (a > 0.62 ? (b < 0.2 ? '#2b4a80' : BLUE) : b < 0.34 ? RED : b < 0.56 ? GOLD : BLUE));
  return creature([body, tail, ...wing], {
    key: 'macaw', arm: 0.2, shoulder: 0.045, shore: false, roughness: 0.8, vertexPars: 'varying vec2 vQuill;', vertex: 'vQuill = vec2(span, position.z);', fragmentPars: 'varying vec2 vQuill;',
    // Quills on the wing, and notches between them along the back edge and at the tip.
    fragment: `if (abs(vQuill.x) > 0.0) {
      float s = abs(vQuill.x), fan = s * 34.0 + vQuill.y * 26.0 * smoothstep(0.12, 0.4, s), quill = abs(fract(fan) - 0.5) * 2.0, back = smoothstep(0.03, -0.1, vQuill.y);
      if (back + 0.55 * smoothstep(0.36, 0.48, s) > 1.45 - 0.5 * (1.0 - quill * quill * quill) + 0.02) discard;
      diffuseColor.rgb *= mix(1.0, 0.55 + 0.6 * (1.0 - quill * quill), back);
    } else diffuseColor.rgb *= 0.7 + 0.6 * texture2D(uNoise2, vec2(vQuill.y * 6.0, vViewPosition.x * 3.0)).r;`,
  });
}

/** Great egret, standing in the shallows. Its feet are at y = 0. */
export function egret() {
  const W = '#f2f1ec', body = tube([
    { at: [0, 0.96, 0.31], rx: 0.001, ry: 0.001, color: '#d98e14' }, { at: [0, 0.965, 0.25], rx: 0.007, ry: 0.008, color: '#e8a51c' }, { at: [0, 0.972, 0.195], rx: 0.012, ry: 0.014, color: '#e0a92c' }, { at: [0, 0.975, 0.16], rx: 0.02, ry: 0.022, color: W }, { at: [0, 0.965, 0.115], rx: 0.02, ry: 0.021, color: W },
    { at: [0, 0.91, 0.085], rx: 0.014, ry: 0.015, color: W }, { at: [0, 0.82, 0.12], rx: 0.014, ry: 0.016, color: W }, { at: [0, 0.73, 0.165], rx: 0.017, ry: 0.02, color: W }, { at: [0, 0.65, 0.14], rx: 0.026, ry: 0.032, color: W }, { at: [0, 0.6, 0.06], rx: 0.062, ry: 0.07, color: W },
    { at: [0, 0.57, -0.06], rx: 0.082, ry: 0.085, color: W }, { at: [0, 0.53, -0.2], rx: 0.055, ry: 0.052, color: W }, { at: [0, 0.48, -0.33], rx: 0.018, ry: 0.012, color: W }, { at: [0, 0.46, -0.38], rx: 0.002, ry: 0.002, color: W }], 12, 4);
  const leg = (x: number, z: number) => tube([{ at: [x, 0.53, -0.05], rx: 0.016, ry: 0.016, color: '#d8d5cc' }, { at: [x, 0.42, -0.045], rx: 0.0075, ry: 0.0075, color: '#1b1a18' }, { at: [x, 0.27, -0.07 + z * 0.4], rx: 0.009, ry: 0.009, color: '#1b1a18' }, { at: [x, 0.02, -0.03 + z], rx: 0.0055, ry: 0.0055, color: '#1b1a18' }], 7, 2);
  const eye = (s: number) => new THREE.SphereGeometry(0.005, 6, 5).translate(s * 0.0185, 0.98, 0.165);
  const eyes = [eye(1), eye(-1)].map((g) => { const n = g.attributes.position.count; g.deleteAttribute('uv'); g.setAttribute('color', new THREE.Float32BufferAttribute(new Array(n * 3).fill(0.01), 3)); g.setAttribute('span', new THREE.Float32BufferAttribute(new Array(n).fill(0), 1)); return g; });
  return creature([body, leg(0.035, 0), leg(-0.035, 0.05), ...eyes], { key: 'egret', roughness: 0.85 });
}

/** Amazon river dolphin, 2.2 m, pink where the skin is worn. `uBend` curves the back while it rolls over the surface. */
export function dolphin(bend: { value: number }) {
  const P = '#bd817d', D = '#96797a', body = tube([
    { at: [0, -0.02, 1.13], rx: 0.012, ry: 0.012, color: P }, { at: [0, -0.02, 0.98], rx: 0.026, ry: 0.028, color: P }, { at: [0, -0.005, 0.84], rx: 0.045, ry: 0.048, color: P }, { at: [0, 0.035, 0.76], rx: 0.105, ry: 0.115, color: D }, { at: [0, 0.04, 0.64], rx: 0.14, ry: 0.15, color: D },
    { at: [0, 0.01, 0.46], rx: 0.165, ry: 0.165, color: P }, { at: [0, 0, 0.15], rx: 0.2, ry: 0.205, color: D }, { at: [0, 0, -0.2], rx: 0.18, ry: 0.19, color: P }, { at: [0, 0.01, -0.55], rx: 0.1, ry: 0.125, color: P }, { at: [0, 0.01, -0.85], rx: 0.035, ry: 0.06, color: D }, { at: [0, 0.01, -1.0], rx: 0.02, ry: 0.02, color: D }], 18, 5);
  // A long low ridge instead of a fin.
  const ridge = sheet([0.05, -0.08, -0.2, -0.32, -0.45, -0.6].map((z, i) => ({ front: [0, 0.225 + [-0.05, -0.02, 0.01, -0.005, -0.045, -0.1][i], z], back: [0, 0.08, z] })), (_, b) => (b < 0.15 ? '#9a7b7b' : '#b08483'), 3);
  const flipper = (s: number) => sheet([0, 0.35, 0.7, 1].map((t) => ({ front: [s * (0.12 + 0.3 * t), -0.09 - 0.12 * t, 0.42 - 0.12 * t], back: [s * (0.12 + 0.27 * t), -0.1 - 0.12 * t, 0.42 - 0.12 * t - 0.2 * Math.sqrt(1.02 - t * t)] })), () => P, 3);
  const fluke = sheet([-1, -0.6, -0.2, 0, 0.2, 0.6, 1].map((u) => ({ front: [u * 0.29, 0.01, -0.94 - 0.13 * Math.abs(u)], back: [u * 0.29, 0.01, -1.05 - 0.09 * Math.sin(Math.abs(u) * 3) - 0.08 * Math.abs(u)] })), () => D, 3);
  return creature([body, ridge, flipper(1), flipper(-1), fluke], {
    key: 'boto', roughness: 0.26, uniforms: { uBend: bend }, vertexPars: 'uniform float uBend;', vertex: 'transformed.y -= uBend * transformed.z * transformed.z;',
    fragment: 'diffuseColor.rgb *= 0.78 + 0.5 * texture2D(uNoise2, vec2(vColor.r * 3.0 + vViewPosition.x * 0.7, vViewPosition.y * 0.7)).r * 0.6;',
  });
}

/** Blue morpho wings: metallic blue above with a black edge, brown with eye spots below. Instances flap by themselves. */
export function morphos(count: number) {
  const half = (s: number) => {
    const outline = [[0, 0.004], [0.022, 0.03], [0.05, 0.044], [0.071, 0.046], [0.066, 0.026], [0.058, 0.008], [0.055, -0.012], [0.05, -0.034], [0.034, -0.047], [0.016, -0.04], [0.005, -0.02]];
    const pos: number[] = [0, 0, 0], col: number[] = [0.45, 0, 0], span: number[] = [s * 1e-4], index: number[] = [];
    // Color holds the place on the wing: r = 0 in the middle .. 1 at the edge.
    for (const t of [0.72, 1]) for (const [x, z] of outline) { pos.push(s * x * t, 0, z * t); col.push(t === 1 ? 1 : 0, 0, 0); span.push(s * (x * t + 1e-4)); }
    const n = outline.length; for (let i = 0; i < n - 1; i++) { index.push(0, 1 + i, 2 + i, 1 + i, 1 + n + i, 2 + i, 2 + i, 1 + n + i, 2 + n + i); }
    return finish(pos, col, span, index);
  };
  const g = mergeGeometries([half(1), half(-1)]);
  const phase = new THREE.InstancedBufferAttribute(new Float32Array(count), 1); g.setAttribute('beat', phase);
  const m = surface(new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.35 }), {
    key: 'morpho', shore: false,
    vertexPars: 'attribute float span, beat; attribute vec3 color; varying float vEdge; varying vec2 vWing;',
    vertex: 'vEdge = color.r; vWing = position.xz; { float s = abs(span); transformed.x = sign(span) * cos(beat) * s; transformed.y += sin(beat) * s; }',
    fragmentPars: 'varying float vEdge; varying vec2 vWing;',
    fragment: `{
      float edge = smoothstep(0.35, 0.8, vEdge + 0.25 * step(0.055, abs(vWing.x))), body = 1.0 - smoothstep(0.0015, 0.003, abs(vWing.x));
      if (faceDirection > 0.0) { diffuseColor.rgb = mix(vec3(0.012, 0.17, 0.72), vec3(0.008, 0.007, 0.008), edge); metalnessFactor = 0.75 * (1.0 - edge); roughnessFactor = 0.32; }
      else { float spot = smoothstep(0.007, 0.004, abs(length(vec2(abs(vWing.x) - 0.036, abs(vWing.y + 0.006) - 0.017)) - 0.002)); diffuseColor.rgb = mix(vec3(0.09, 0.055, 0.032), vec3(0.3, 0.22, 0.1), spot); roughnessFactor = 0.8; }
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.012, 0.01, 0.008), body);
    }`,
  });
  const mesh = new THREE.InstancedMesh(g, m, count); mesh.frustumCulled = false; mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); phase.setUsage(THREE.DynamicDrawUsage);
  return { mesh, phase };
}

/** Fireflies: every one wanders around its place and blinks in its own rhythm. All of it happens on the graphics card. */
export function fireflies(places: V3[]) {
  const g = new THREE.InstancedBufferGeometry(), plane = new THREE.PlaneGeometry(1, 1); g.index = plane.index; g.setAttribute('position', plane.attributes.position);
  g.setAttribute('place', new THREE.InstancedBufferAttribute(new Float32Array(places.flat()), 3)); g.instanceCount = places.length;
  const dark = { value: 0 }, m = new THREE.ShaderMaterial({
    uniforms: { uTime: G.uTime, uDark: dark }, transparent: true, depthWrite: false,
    // Adds light and leaves the cover alone, which the mirrored picture needs.
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    vertexShader: /* glsl */ `
      attribute vec3 place; uniform float uTime, uDark; varying vec2 vP; varying float vGlow;
      void main() {
        float seed = fract(sin(dot(place.xz, vec2(12.9898, 78.233))) * 43758.5453), t = uTime * (0.16 + 0.1 * seed) + seed * 60.0;
        vec3 p = place + vec3(sin(t * 1.3) + 0.4 * sin(t * 3.1), 0.35 * sin(t * 1.9 + seed * 9.0), cos(t * 1.1 + seed * 4.0)) * vec3(0.9, 1.0, 0.9);
        float beat = fract(uTime / (2.2 + 2.6 * seed) + seed * 7.0);
        vGlow = uDark * smoothstep(0.0, 0.05, beat) * smoothstep(0.5, 0.12, beat);
        vec4 v = viewMatrix * vec4(p, 1.0); float d = -v.z;
        // The glow has a least size on screen, and is dimmer in return, so that a distant one does not flicker.
        float size = max(0.16, d * 0.014); vGlow *= 0.16 / size;
        v.xy += position.xy * size; vP = position.xy * 2.0;
        gl_Position = vGlow > 0.001 ? projectionMatrix * v : vec4(2.0, 2.0, 2.0, 0.0);
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 vP; varying float vGlow;
      void main() {
        float r = dot(vP, vP); if (r > 1.0) discard;
        gl_FragColor = vec4(vec3(0.62, 1.0, 0.16) * vGlow * (exp(-r * 90.0) * 0.35 + exp(-r * 9.0) * 0.012 * (1.0 - r)), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 20;
  return { mesh, dark };
}
