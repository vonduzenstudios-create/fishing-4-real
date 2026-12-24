import * as THREE from 'three';
import type { Skeleton } from './grip';

// Skin of the hands: nails, knuckles, the lines of the palm, veins and pores. It is painted once per side, on the graphics card,
// into the texture space of the hand model. The shader works in the space of the resting hand, where the joints are known.

const SIZE = 1024, CREASES = ['index', 'middle', 'ring', 'pinky'].flatMap((f) => ['proximal', 'intermediate', 'distal'].map((j) => `${f}-finger-phalanx-${j}`)).concat('thumb-phalanx-proximal', 'thumb-phalanx-distal');
const TIPS = ['thumb-tip', 'index-finger-tip', 'middle-finger-tip', 'ring-finger-tip', 'pinky-finger-tip'];

const FRAG = /* glsl */ `
precision highp float;
varying vec3 vP, vN;
uniform mat4 uCrease[${CREASES.length}], uTip[${TIPS.length}]; uniform float uSide, uRelief;
float h31(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
vec3 h33(vec3 p) { return vec3(h31(p), h31(p + 17.3), h31(p + 41.7)); }
float noise(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h31(i), h31(i + vec3(1,0,0)), f.x), mix(h31(i + vec3(0,1,0)), h31(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h31(i + vec3(0,0,1)), h31(i + vec3(1,0,1)), f.x), mix(h31(i + vec3(0,1,1)), h31(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float fbm(vec3 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * noise(p); p = p * 2.03 + 11.7; a *= 0.5; } return s / 0.9375; }
// Fine furrows between small plates of skin: 0 in a furrow, 1 on a plate.
float plates(vec3 p) {
  vec3 g = floor(p), f = p - g; float a = 9.0, b = 9.0;
  for (int k = -1; k <= 1; k++) for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec3 c = vec3(i, j, k), d = c + h33(g + c) * 0.9 - f; float l = dot(d, d); if (l < a) { b = a; a = l; } else b = min(b, l); }
  return smoothstep(0.0, 0.28, sqrt(b) - sqrt(a));
}
float curve(vec2 p, vec2 a, vec2 b, vec2 c) {
  float best = 1.0; vec2 q = a;
  for (int i = 1; i <= 14; i++) { float t = float(i) / 14.0; vec2 r = mix(mix(a, b, t), mix(b, c, t), t), e = r - q, w = p - q; best = min(best, length(w - e * clamp(dot(w, e) / dot(e, e), 0.0, 1.0))); q = r; }
  return best;
}
void main() {
  // The palm of either hand faces -x here.
  vec3 p = vec3(vP.x * uSide, vP.yz), n = normalize(vec3(vN.x * uSide, vN.yz));
  float back = smoothstep(-0.25, 0.45, n.x), palm = 1.0 - back, warp = noise(p * 260.0) - 0.5;
  float height = 0.0, red = 0.0, dark = 0.0, rough = 0.5;
  float grain = plates(p * vec3(900.0, 760.0, 1050.0)), blotch = fbm(p * 90.0) - 0.5, broad = fbm(p * 34.0 + 5.0) - 0.5;
  height += (grain - 1.0) * mix(0.10, 0.16, back) + (fbm(p * 420.0) - 0.5) * 0.14;
  // Joints: a bundle of wrinkles on the back, one or two folds in front.
  for (int i = 0; i < ${CREASES.length}; i++) {
    vec3 q = (uCrease[i] * vec4(vP, 1.0)).xyz;
    if (abs(q.x) > 0.0135 || abs(q.y) > 0.0165 || abs(q.z) > 0.014) continue;
    bool knuckle = i % 3 == 0 && i < 12;
    float z = q.z + warp * 0.0022 + q.x * q.x * 14.0 * (hash_sign(i)), over = exp(-pow(q.z / (knuckle ? 0.0085 : 0.0055), 2.0));
    float up = smoothstep(-0.1, 0.5, back) ;
    float folds = pow(0.5 + 0.5 * sin(z * 3900.0 + warp * 2.0), 3.0) * (0.55 + 0.45 * noise(p * 600.0));
    height -= up * over * folds * (knuckle ? 0.22 : 0.6); dark += up * over * folds * (knuckle ? 0.05 : 0.22); red += up * over * (knuckle ? 0.55 : 0.45);
    if (knuckle) continue;
    float line = exp(-pow(z / 0.0006, 2.0)) + 0.6 * exp(-pow((z - 0.0022) / 0.0005, 2.0));
    height -= palm * line * 0.9; dark += palm * line * 0.32; red += palm * over * 0.12;
  }
  // The lines of the palm.
  vec2 h = p.yz + warp * 0.0016;
  float m = min(curve(h, vec2(-0.017, -0.021), vec2(-0.012, 0.012), vec2(0.046, 0.012)), min(curve(h, vec2(-0.016, -0.02), vec2(-0.006, 0.012), vec2(0.004, 0.044)), curve(h, vec2(-0.034, -0.004), vec2(-0.012, 0.016), vec2(-0.01, 0.052))));
  float inPalm = palm * smoothstep(-0.045, -0.03, p.y), fold = exp(-pow(m / 0.00065, 2.0));
  height -= inPalm * fold; dark += inPalm * fold * 0.32;
  // Veins and tendons on the back of the hand.
  vec2 v = vec2(p.y, p.z + 0.012 * (noise(vec3(p.yz * 38.0, 3.0)) - 0.5));
  float vein = exp(-pow((abs(fract(v.y / 0.021 + 0.18 * sin(v.x * 60.0)) - 0.5) * 0.021) / 0.0014, 2.0)) * back * smoothstep(-0.028, -0.012, p.y) * smoothstep(0.35, 0.65, noise(vec3(p.yz * 55.0, 9.0)));
  height += vein * 0.55;
  // Blood shows at the fingertips and the ball of the thumb.
  float tips = 0.0; for (int i = 0; i < ${TIPS.length}; i++) tips = max(tips, 1.0 - smoothstep(0.004, 0.021, length((uTip[i] * vec4(vP, 1.0)).xyz)));
  red += tips * 0.55 + palm * smoothstep(0.1, -0.2, blotch) * 0.25;
  vec3 c = mix(vec3(0.47, 0.245, 0.155), vec3(0.56, 0.315, 0.225), palm);
  c = mix(c, vec3(0.50, 0.17, 0.115), clamp(red, 0.0, 1.0) * 0.5);
  c *= 1.0 + blotch * 0.34 + broad * 0.22;
  c = mix(c, c * vec3(0.78, 0.92, 1.02), vein * 0.4);
  float freckle = smoothstep(0.82, 0.92, noise(p * 620.0)) * smoothstep(0.45, 0.7, noise(p * 70.0 + 3.0)) * back;
  c *= (1.0 - dark) * (1.0 - 0.16 * freckle) * (0.95 + 0.05 * grain);
  rough = mix(0.46, 0.54, back) + 0.12 * (noise(p * 500.0) - 0.5);
  // Nails.
  for (int i = 0; i < ${TIPS.length}; i++) {
    vec3 q = (uTip[i] * vec4(vP, 1.0)).xyz; if (length(q) > 0.022) continue;
    vec3 k = mat3(uTip[i]) * vN;
    float big = i == 0 ? 1.3 : i == 4 ? 0.8 : 1.0; vec2 e = vec2(q.x, q.z - 0.0022 * big) / big;
    vec2 r = abs(e) - vec2(0.0051, 0.0062) + 0.0034; float d = length(max(r, 0.0)) + min(max(r.x, r.y), 0.0) - 0.0034; // a rounded plate
    float on = step(0.0, k.y) * smoothstep(0.1, 0.35, k.y); if (on <= 0.0) continue;
    float nail = smoothstep(0.0003, -0.0003, d) * on, rim = exp(-pow((d - 0.0002) / 0.0005, 2.0)) * on * smoothstep(-0.0052, -0.002, e.y);
    float moon = smoothstep(0.0012, 0.0004, length(vec2(e.x * 0.8, e.y - 0.0072)) - 0.0026), edge = smoothstep(-0.0046, -0.0054, e.y + e.x * e.x * 60.0);
    vec3 nc = mix(vec3(0.60, 0.33, 0.255), vec3(0.70, 0.52, 0.44), moon * 0.7); nc = mix(nc, vec3(0.72, 0.64, 0.52), edge);
    nc *= 1.0 + 0.05 * sin(e.x * 9000.0) * (0.5 + noise(p * 300.0));
    c = mix(c, nc, nail); c *= 1.0 - 0.38 * rim; height = mix(height, 0.15 + 0.03 * sin(e.x * 9000.0), nail) - rim * 0.9; rough = mix(rough, 0.25, nail);
  }
  c = mix(vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))), c, 0.84); // the film curve adds colour
  gl_FragColor = uRelief > 0.5 ? vec4(clamp(0.6 + height * 0.3, 0.0, 1.0), clamp(rough, 0.0, 1.0), 0.0, 1.0) : vec4(clamp(c, 0.0, 1.0), 1.0);
}`.replace('void main', 'float hash_sign(int i) { return fract(float(i) * 0.618) - 0.5; }\nvoid main');

/**
 * Split every triangle of a skinned mesh in four, and push the new points out to the curve that the normals describe.
 * The hand of WebXR was made for the end of an arm. Here it is looked at from close by.
 */
export function smoother(g: THREE.BufferGeometry) {
  const get = (n: string) => { const a = g.attributes[n], k = a.itemSize, out: number[][] = []; for (let i = 0; i < a.count; i++) out.push(Array.from({ length: k }, (_, c) => a.getComponent(i, c))); return out; };
  const pos = get('position'), nor = get('normal'), uv = get('uv'), bone = get('skinIndex'), weight = get('skinWeight'), index = Array.from(g.index!.array), idx: number[] = [], made = new Map<string, number>();
  const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const mid = (a: number, b: number) => {
    const key = a < b ? `${a}/${b}` : `${b}/${a}`, old = made.get(key); if (old !== undefined) return old;
    const m = pos[a].map((v, i) => (v + pos[b][i]) / 2), onto = (i: number) => { const d = dot(m.map((v, k) => v - pos[i][k]), nor[i]); return m.map((v, k) => v - d * nor[i][k]); }, pa = onto(a), pb = onto(b);
    const n = nor[a].map((v, i) => v + nor[b][i]), l = Math.hypot(...n) || 1, sum = new Map<number, number>();
    for (const i of [a, b]) bone[i].forEach((j, k) => sum.set(j, (sum.get(j) ?? 0) + weight[i][k] / 2));
    const best = [...sum].sort((x, y) => y[1] - x[1]).slice(0, 4), total = best.reduce((x, y) => x + y[1], 0); while (best.length < 4) best.push([0, 0]);
    pos.push(m.map((v, i) => v * 0.3 + (pa[i] + pb[i]) * 0.35)); nor.push(n.map((v) => v / l)); uv.push(uv[a].map((v, i) => (v + uv[b][i]) / 2));
    bone.push(best.map((x) => x[0])); weight.push(best.map((x) => x[1] / total));
    made.set(key, pos.length - 1); return pos.length - 1;
  };
  for (let i = 0; i < index.length; i += 3) { const [a, b, c] = [index[i], index[i + 1], index[i + 2]], ab = mid(a, b), bc = mid(b, c), ca = mid(c, a); idx.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca); }
  const out = new THREE.BufferGeometry();
  for (const [n, v] of [['position', pos], ['normal', nor], ['uv', uv], ['skinWeight', weight]] as [string, number[][]][]) out.setAttribute(n, new THREE.Float32BufferAttribute(v.flat(), v[0].length));
  out.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(bone.flat(), 4)); out.setIndex(idx);
  return out;
}

export interface HandSkin { map: THREE.Texture; relief: THREE.Texture }

export function paintHand(renderer: THREE.WebGLRenderer, geometry: THREE.BufferGeometry, bones: Skeleton): HandSkin {
  const right = bones.side === 'right', out = (srgb: boolean) => {
    const t = new THREE.WebGLRenderTarget(SIZE, SIZE, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 4 });
    // The card turns linear colours into sRGB when it writes them.
    if (srgb) t.texture.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  const uShift = { value: new THREE.Vector2() }, uRelief = { value: 0 };
  const material = new THREE.ShaderMaterial({
    uniforms: { uShift, uRelief, uSide: { value: right ? 1 : -1 }, uCrease: { value: CREASES.map((n) => bones.inverse(n)) }, uTip: { value: TIPS.map((n) => bones.inverse(n)) } },
    vertexShader: 'uniform vec2 uShift; varying vec3 vP, vN; void main() { vP = position; vN = normal; gl_Position = vec4(uv * 2.0 - 1.0 + uShift, 0.0, 1.0); }',
    fragmentShader: FRAG, side: THREE.DoubleSide, depthTest: false, depthWrite: false, toneMapped: false,
  });
  const mesh = new THREE.Mesh(geometry, material), camera = new THREE.Camera(); mesh.frustumCulled = false;
  const old = renderer.getRenderTarget(), auto = renderer.autoClear, xr = renderer.xr.enabled, shadows = renderer.shadowMap.needsUpdate;
  renderer.autoClear = false; renderer.xr.enabled = false; renderer.shadowMap.needsUpdate = false;
  const [map, relief] = [0, 1].map((k) => {
    const target = out(k === 0); uRelief.value = k;
    renderer.setRenderTarget(target); renderer.clear();
    // First around the edges, so that no seam shows, and then the picture itself.
    for (const px of [3, 1.5]) for (let a = 0; a < 8; a++) { uShift.value.set(Math.cos(a * 0.785), Math.sin(a * 0.785)).multiplyScalar((px * 2) / SIZE); renderer.render(mesh, camera); }
    uShift.value.set(0, 0); renderer.render(mesh, camera);
    return target.texture;
  });
  renderer.setRenderTarget(old); renderer.autoClear = auto; renderer.xr.enabled = xr; renderer.shadowMap.needsUpdate = shadows;
  material.dispose();
  return { map, relief };
}
