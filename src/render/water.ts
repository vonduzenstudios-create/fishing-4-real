import * as THREE from 'three';
import { ATMOSPHERE_GLSL, ATMOSPHERE_UNIFORMS, G, LAYER_REFLECT, LAYER_REFRACT } from './globals';
import { Waves, type WaveParams } from './waves';
import { AREA as OPEN, Ripples } from './ripples';
import { MIRROR_GLSL } from './mirror';
import { Wake, WAKE_AREA } from './wake';
import { smoothstep } from '../core/math';
import type { Field } from './field';
import type { Quality } from '../core/quality';

export interface WaterParams extends WaveParams {
  /** Absorption per metre for red, green, blue. Clear mountain water is about [0.35, 0.05, 0.04]. */
  absorption: [number, number, number];
  /** Scattering per metre. This gives water its own colour: glacial flour is blue-green, silt is brown. */
  scattering: [number, number, number];
  /** White water where the flow is fast and shallow, 0..1. */
  foam: number;
}

/** The refraction view is a little wider than the screen, because bent rays reach past its edge. */
const OVERSCAN = 1.22;

const VERT = /* glsl */ `
varying vec3 vP;
attribute vec3 hole;
varying vec3 vHole;
uniform sampler2D uWaveA, uField;
uniform float uFieldSize, uDisplace;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  float d = distance(w.xz, cameraPosition.xz);
  float ground = textureLod(uField, w.xz / uFieldSize + 0.5, 0.0).b;
  float amp = uDisplace * smoothstep(0.1, 1.5, -ground) * (1.0 - smoothstep(60.0, 160.0, d));
  w.y += textureLod(uWaveA, w.xz / 37.0, 0.0).r * amp;
  vP = w.xyz; vHole = hole;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

const FRAG = /* glsl */ `
precision highp float;
${ATMOSPHERE_GLSL}
varying vec3 vP, vHole; // the hole in the ice: x, z, radius
${MIRROR_GLSL}
uniform sampler2D uWaveA, uWaveB, uField, uRipple, uWake, uRefr, uRefrDepth, uNoise2;
uniform vec3 uWakeAt;          // centre, and whether there is any
uniform mat4 uVP, uInvVP;
uniform vec4 uEye;            // this eye's rectangle in the refraction buffer: offset, scale
uniform vec4 uViewportPx;     // this eye's rectangle on screen, pixels
uniform vec2 uRippleCenter;
uniform float uIceBottom, uFieldSize, uTime, uFoam, uRain, uRippleArea, uRefrOn;
uniform vec2 uIce;
uniform vec3 uAbs, uScat, uAmbient;
uniform vec4 uWind;

float h12(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec3 worldAt(vec2 uv, float depth) { vec4 p = uInvVP * vec4(vec3(uv, depth) * 2.0 - 1.0, 1.0); return p.xyz / p.w; }
vec2 eyeUv(vec2 uv) { return uEye.xy + clamp(uv, 0.002, 0.998) * uEye.zw; }
vec3 sceneAt(vec2 uv) { return worldAt(uv, textureLod(uRefrDepth, eyeUv(uv), 0.0).r); }

vec2 churnDrift(float t) { return vec2(0.013, -0.009) * t; }
vec4 waves(vec2 p, vec2 flow, float ga, float gb, vec2 off) {
  vec4 a = texture2D(uWaveA, (p - flow) / 37.0 + off), b = texture2D(uWaveB, (p - flow * 1.0) / 4.3 + off * 3.7);
  // A second, rotated copy at another scale hides the repetition of the tile.
  vec2 q = mat2(0.8, 0.6, -0.6, 0.8) * (p - flow);
  vec4 a2 = texture2D(uWaveA, q / 83.0 + 0.31 + off);
  vec2 sa2 = vec2(0.8 * a2.y + 0.6 * a2.z, -0.6 * a2.y + 0.8 * a2.z);
  vec2 s = (a.yz * 0.75 + sa2 * 0.65) * ga + b.yz * gb;
  float v = max(a.w - dot(a.yz, a.yz), 0.0) * 0.56 * ga * ga + max(a2.w - dot(a2.yz, a2.yz), 0.0) * 0.42 * ga * ga
          + max(b.w - dot(b.yz, b.yz), 0.0) * gb * gb;
  return vec4(s, v, a.x * ga);
}
vec2 rain(vec2 p) {
  vec2 s = vec2(0.0);
  for (int k = 0; k < 3; k++) {
    vec2 g = p * 5.0 + float(k) * 7.31, c = floor(g);
    float r = h12(c + float(k) * 19.0), t = fract(uTime * 1.3 + r * 13.0);
    vec2 o = g - c - 0.25 - 0.5 * vec2(h12(c + 3.7 + floor(uTime * 1.3 + r * 13.0)), h12(c + 9.1));
    float d = length(o), w = sin((d - t * 0.45) * 60.0) * exp(-abs(d - t * 0.45) * 26.0) * (1.0 - t);
    s += o / max(d, 1e-3) * w * step(r, uRain) * 0.5;
  }
  return s;
}

void main() {
  vec3 V = cameraPosition - vP;
  float dist = length(V);
  V /= dist;
  vec4 f = textureLod(uField, vP.xz / uFieldSize + 0.5, 0.0);
  float inField = step(max(abs(vP.x), abs(vP.z)), uFieldSize * 0.5);
  float depth = mix(3.0, max(vP.y - f.b, 0.0), inField);
  vec2 flow = f.rg * inField;
  float speed = length(flow);
  float froude = speed / sqrt(9.81 * max(depth, 0.06));
  float riffle = smoothstep(0.18, 0.75, froude);

  // Waves ride on the current. Two phases are blended, so that the pattern never stretches.
  float ga = smoothstep(0.02, 0.9, depth) * (1.0 + riffle * 1.6 + speed * 0.5);
  float gb = smoothstep(0.0, 0.25, depth) * (1.0 + riffle * 1.5 + speed * 0.3);
  // Slicks and wind lanes: patches of calmer and rougher water.
  float lanes = texture2D(uNoise2, (vP.xz - flow * uTime * 0.6) / 61.0).r * 0.6 + texture2D(uNoise2, (vP.xz - flow * uTime * 0.8) / 17.0).g * 0.4;
  float calm = mix(0.35, 1.35, smoothstep(0.3, 0.7, lanes));
  ga *= calm; gb *= calm;
  const float TT = 6.0;
  float p0 = fract(uTime / TT), p1 = fract(uTime / TT + 0.5);
  vec4 w0 = waves(vP.xz, flow * (p0 - 0.5) * TT, ga, gb, vec2(0.0));
  vec4 w1 = waves(vP.xz, flow * (p1 - 0.5) * TT, ga, gb, vec2(0.37, 0.71));
  float mixw = abs(p0 * 2.0 - 1.0);
  float norm = 1.0 / sqrt(mixw * mixw + (1.0 - mixw) * (1.0 - mixw));
  vec2 slope = mix(w0.xy, w1.xy, mixw) * mix(1.0, norm, step(0.02, speed));
  float var = mix(w0.z, w1.z, mixw);

  vec2 ruv = (vP.xz - uRippleCenter) / uRippleArea + 0.5;
  if (all(greaterThan(ruv, vec2(0.0))) && all(lessThan(ruv, vec2(1.0)))) {
    float tx = uRippleArea / float(textureSize(uRipple, 0).x);
    slope += clamp(textureLod(uRipple, ruv, 0.0).zw / (2.0 * tx), -0.9, 0.9);
  }
  // Behind a boat the water is torn up. It stays rough for a while after the white has gone.
  float wake = 0.0;
  if (uWakeAt.z > 0.0) {
    vec2 kuv = (vP.xz - uWakeAt.xy) / ${WAKE_AREA.toFixed(1)} + 0.5;
    if (all(greaterThan(kuv, vec2(0.0))) && all(lessThan(kuv, vec2(1.0)))) wake = textureLod(uWake, kuv, 0.0).r;
    if (wake > 0.004) {
      vec2 churn = texture2D(uNoise2, vP.xz / 1.9 + uTime * 0.05).rg + texture2D(uNoise2, vP.zx / 0.83 - uTime * 0.07).ba - 1.0;
      slope += churn * wake * 0.42; var += wake * 0.02;
    }
  }
  if (uRain > 0.0) { slope += rain(vP.xz) * (1.0 - smoothstep(10.0, 30.0, dist)); var += uRain * 0.004; }

  // Meniscus where the surface climbs the shore.
  vec3 N = normalize(vec3(-slope.x, 1.0, -slope.y));
  float nv = dot(N, V);
  if (nv < 0.03) { N = normalize(N + V * (0.03 - nv) * 1.02); nv = 0.03; }
  float sig = sqrt(max(var, 1e-6));
  float F = 0.02 + 0.98 * pow(1.0 - nv, 5.0 * exp(-2.69 * sig)) / (1.0 + 22.7 * pow(sig, 1.5));

  // ---- Reflection. The mirrored scene is re-projected with its own depth, so both eyes see it at the right distance.
  vec3 R = reflect(-V, N);
  R.y = abs(R.y) + 0.002; R = normalize(R);
  float lod = clamp(log2(1.0 + sig * 90.0), 0.0, 5.0);
  vec3 sky = skyLod(normalize(R + vec3(0.0, sig * 0.6, 0.0)), clamp(log2(1.0 + sig * 60.0), 0.0, 6.0)).rgb;
  vec4 planar = mirrorAt(vP, R, lod);
  vec3 refl = sky * (1.0 - planar.a) + planar.rgb;
  if (uIce.x > 0.5) {
    // Looking straight down a hole, one sees the dark shape of one's own hood in place of the sky. That is what lets one see in.
    float c = length(cross(cameraPosition - vec3(0.0, 0.08, 0.0) - vP, R));
    refl *= mix(0.05, 1.0, smoothstep(0.1, 0.42, c));
  }

  // Sun glitter, hidden where the mirrored view shows trees in front of the sun.
  vec3 H = normalize(uSunDir + V);
  float a2 = max(2.0 * var, 0.00012) , nh = max(dot(N, H), 1e-3);
  float c2 = nh * nh, D = exp(-(1.0 - c2) / (c2 * a2)) / (3.14159 * a2 * c2 * c2);
  float vh = max(dot(V, H), 0.0);
  vec4 sp = uPlanarVP * vec4(vP + uSunDir * 200.0, 1.0);
  vec2 su = sp.xy / sp.w * 0.5 + 0.5;
  float sunCov = (sp.w > 0.0 && all(greaterThan(su, vec2(0.0))) && all(lessThan(su, vec2(1.0)))) ? textureLod(uPlanar, su, 2.0).a : 0.0;
  float sunVis = 1.0 - clamp(sunCov, 0.0, 1.0);
  float spec = D * (0.02 + 0.98 * pow(1.0 - vh, 5.0)) / (4.0 * max(nv, 0.12));
  refl += uSunColor * min(spec, 900.0) * sunVis * step(0.0, uSunDir.y) / max(F, 0.02);

  vec3 hl = vec3(0.0, 1.0, 0.0), he = vec3(0.0);
  if (uHeadColor.r > 0.0) {
    // The headlamp glints on the few wave faces that look back at it.
    he = headLight(vP, hl);
    float hh = max(dot(N, normalize(hl + V)), 1e-3), h2 = hh * hh, ha = max(2.0 * var, 0.0006);
    refl += he * min(exp(-(1.0 - h2) / (h2 * ha)) / (3.14159 * ha * h2 * h2) * 0.02 / (4.0 * max(nv, 0.12)), 40.0) / max(F, 0.02);
  }

  // ---- Refraction: follow the bent ray to the bed, then find that point on screen.
  vec3 T = refract(-V, N, 0.7502);
  // Under the surface, and not in front of it: the hull of a boat hangs between the eye and the water behind the boat.
  #define seenBelow(s) ((s).y < vP.y + 0.03 && dot((s) - vP, V) < 0.25 + dist * 0.02)
  vec2 suv = ((gl_FragCoord.xy - uViewportPx.xy) / uViewportPx.zw - 0.5) / ${OVERSCAN.toFixed(3)} + 0.5;
  float down = max(-T.y, 0.05);
  float d = depth;
  vec2 uvR = suv; vec3 S = vP;
  bool ok = false;
  if (uIce.x > 0.5) {
    // The wall of the hole is a cylinder, so the place where the ray meets it is known.
    vec2 o = vP.xz - vHole.xy; float a = max(dot(T.xz, T.xz), 1e-7), b = dot(o, T.xz);
    float t = (sqrt(max(b * b - a * (dot(o, o) - vHole.z * vHole.z), 0.0)) - b) / a;
    S = vP + T * t;
    if (S.y > uIceBottom) { vec4 q = uVP * vec4(S, 1.0); uvR = q.xy / q.w * 0.5 + 0.5; ok = true; }
  }
  float known = 0.0;
  if (!ok) {
    // The height of the bed is known near the player, and looking there always converges. The picture does not: on a bed that
    // slopes away, the straight line to a point just above it passes far over the next one.
    for (int i = 0; i < 4; i++) {
      vec2 b = vP.xz + T.xz * (d / down);
      if (max(abs(b.x), abs(b.y)) > uFieldSize * 0.5) { known = 0.0; break; }
      d = max(vP.y - textureLod(uField, b / uFieldSize + 0.5, 0.0).b, 0.0); known = inField;
    }
    float bedAt = d / down;
    for (int i = 0; i < 3; i++) {
      vec4 q = uVP * vec4(vP + T * (d / down), 1.0);
      vec2 u = q.xy / q.w * 0.5 + 0.5;
      vec3 s = sceneAt(u);
      if (seenBelow(s)) { uvR = u; S = s; ok = true; if (known < 0.5) d = clamp(vP.y - s.y, 0.0, 60.0); }
      if (known > 0.5) break;
    }
    if (!ok) {
      // A boat or a jetty hides that point. Go back towards the straight line of sight, and look just past the edge of it.
      vec4 q = uVP * vec4(vP + T * (d / down), 1.0);
      vec2 near = q.xy / q.w * 0.5 + 0.5, a = near, b = suv;
      for (int i = 1; i <= 6; i++) { b = mix(near, suv, float(i) / 6.0); if (seenBelow(sceneAt(b))) { ok = true; break; } a = b; }
      if (ok) for (int i = 0; i < 4; i++) { vec2 m = (a + b) * 0.5; if (seenBelow(sceneAt(m))) b = m; else a = m; }
      // A little further on, so that none of its color comes along.
      if (ok) { vec2 past = suv - near; b += past / max(length(past * vec2(textureSize(uRefr, 0))), 1.0) * 2.5; uvR = b; }
      S = sceneAt(ok ? b : suv);
    }
    known *= bedAt;
  }
  float path = ok ? max(length(S - vP), 0.0) : min(length(S - vP), depth * 1.5 + 0.3);
  // A stone or a fish may be nearer than the bed, but nothing is farther.
  if (known > 0.0) path = ok ? min(path, known) : known;
  vec3 bed = textureLod(uRefr, eyeUv(uvR), 0.0).rgb * uRefrOn;

  vec3 sT = uAbs + uScat;
  vec3 tr = exp(-sT * path);
  float muS = max(sqrt(1.0 - (1.0 - uSunDir.y * uSunDir.y) * 0.5625), 0.3);
  vec3 E = uSunColor * max(uSunDir.y, 0.0) * 0.95 * mix(1.0, sunVis, 0.35) + uAmbient * 3.0;
  vec3 inS = uScat / max(sT + sT / muS * down, vec3(1e-4)) * (1.0 - exp(-(sT + sT * down / muS) * path)) * E * 0.085;
  inS *= uIce.y;
  // Light that has scattered more than once, which gives milky water its glow.
  inS *= 1.0 + 1.6 * uScat / max(sT, vec3(1e-4));
  // The beam of the headlamp shows in cloudy water.
  inS += uScat / max(2.0 * sT, vec3(1e-4)) * (1.0 - exp(-2.0 * sT * path)) * he * smoothstep(0.0, 0.35, hl.y) * 0.06;
  vec3 body = bed * tr + inS;

  // ---- Foam: streaks drawn out along the current.
  float foam = 0.0;
  if (uFoam > 0.0 && dist < 260.0) {
    vec2 q0 = (vP.xz - flow * (p0 - 0.5) * TT), q1 = (vP.xz - flow * (p1 - 0.5) * TT);
    float n0 = texture2D(uNoise2, q0 / 2.3).b, n1 = texture2D(uNoise2, q1 / 2.3 + 0.4).b;
    float m0 = texture2D(uNoise2, q0 / 0.61).a, m1 = texture2D(uNoise2, q1 / 0.61 + 0.7).a;
    float n = mix(n0 * 0.6 + m0 * 0.4, n1 * 0.6 + m1 * 0.4, mixw);
    float want = uFoam * smoothstep(0.35, 1.1, froude) * smoothstep(0.0, 0.05, depth);
    want += uFoam * 0.18 * smoothstep(0.35, 0.8, lanes) * smoothstep(0.15, 0.5, speed);
    foam = smoothstep(1.0 - want * 0.62, 1.12 - want * 0.35, n);
  }

  if (wake > 0.004) {
    // Fresh foam covers the water. As it gets older it breaks up into strings and patches.
    float n = texture2D(uNoise2, vP.xz / 1.7 + churnDrift(uTime)).b * 0.55 + texture2D(uNoise2, vP.zx / 0.47).a * 0.45;
    foam = max(foam, smoothstep(0.98 - wake * 0.95, 1.12 - wake * 0.6, n) * smoothstep(0.0, 0.12, wake));
    // Air under the surface makes it pale.
    body = mix(body, E * vec3(0.045, 0.06, 0.062), min(wake * 0.55, 0.45));
  }

  float edge = smoothstep(0.0, 0.025, depth);
  vec3 col = mix(body, refl, F * edge);
  vec3 foamCol = (uSunColor * max(uSunDir.y, 0.0) + uAmbient * 3.14 + he) * 0.24;
  col = mix(col, foamCol, foam * 0.85);
  col = aerial(col, vP, cameraPosition);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/** One rendered eye, or the desktop view. */
interface View { camera: THREE.PerspectiveCamera; rect: THREE.Vector4 }

function frozenCamera() {
  const c = new THREE.PerspectiveCamera();
  c.matrixAutoUpdate = false;
  c.matrixWorldAutoUpdate = false;
  return c;
}

/** Height above the water up to which the refraction view draws, metres. */
const CLIP = 0.35;

/** Put the near plane of a camera on a plane in the world (Lengyel's oblique frustum). The camera must be behind it. */
function clipAt(c: THREE.PerspectiveCamera, plane: THREE.Plane) {
  plane.applyMatrix4(c.matrixWorldInverse);
  const cp = new THREE.Vector4(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant), e = c.projectionMatrix.elements;
  const q = new THREE.Vector4((Math.sign(cp.x) + e[8]) / e[0], (Math.sign(cp.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]);
  cp.multiplyScalar(2 / cp.dot(q));
  e[2] = cp.x; e[6] = cp.y; e[10] = cp.z + 1; e[14] = cp.w;
}

export class Water {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  readonly waves: Waves;
  readonly ripples: Ripples;
  readonly wake: Wake;
  rain = 0;
  /** The mirrored scene, for other flat surfaces that reflect: clear ice. See mirror.ts. */
  readonly mirror = { uPlanar: { value: null as THREE.Texture | null }, uPlanarDepth: { value: null as THREE.Texture | null }, uPlanarVP: { value: new THREE.Matrix4() }, uPlanarInv: { value: new THREE.Matrix4() } };
  /** Height of the mirror plane. */
  private level = 0;
  /** Holes in the ice, when the water shows only there. */
  private holes: { x: number; z: number; r: number }[] | null = null;
  private refr: THREE.WebGLRenderTarget;
  private planar: THREE.WebGLRenderTarget;
  private planarCam = frozenCamera();
  private views: View[] = [0, 1].map(() => ({ camera: frozenCamera(), rect: new THREE.Vector4(0, 0, 1, 1) }));
  private size = new THREE.Vector2();
  private frame = 0;

  constructor(private renderer: THREE.WebGLRenderer, private q: Quality, noise: THREE.Texture) {
    this.waves = new Waves(renderer, q);
    this.ripples = new Ripples(renderer, q.rippleSize);
    this.wake = new Wake(renderer, q.name === 'low' ? 384 : 768);
    const opts = { type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: true } as const;
    this.refr = new THREE.WebGLRenderTarget(16, 16, { ...opts, depthTexture: new THREE.DepthTexture(16, 16, THREE.UnsignedIntType) });
    this.planar = new THREE.WebGLRenderTarget(16, 16, {
      ...opts, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, depthTexture: new THREE.DepthTexture(16, 16, THREE.UnsignedIntType),
    });
    this.mirror.uPlanar.value = this.planar.texture; this.mirror.uPlanarDepth.value = this.planar.depthTexture;
    const material = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG,
      uniforms: {
        ...ATMOSPHERE_UNIFORMS, ...this.mirror, uIce: G.uIce, uRippleArea: { value: OPEN }, uRefrOn: { value: 1 }, uIceBottom: { value: -1 }, uTime: G.uTime, uAmbient: G.uAmbient, uWind: G.uWind,
        uWaveA: { value: this.waves.large.target.texture }, uWaveB: { value: this.waves.small.target.texture },
        uField: { value: null }, uFieldSize: { value: 1 }, uNoise2: { value: noise },
        uRipple: { value: null }, uRippleCenter: { value: this.ripples.center }, uWake: { value: null }, uWakeAt: { value: new THREE.Vector3() },
        uRefr: { value: this.refr.texture }, uRefrDepth: { value: this.refr.depthTexture },
        uVP: { value: new THREE.Matrix4() }, uInvVP: { value: new THREE.Matrix4() },
        uEye: { value: new THREE.Vector4(0, 0, 1, 1) }, uViewportPx: { value: new THREE.Vector4() },
        uAbs: { value: new THREE.Vector3() }, uScat: { value: new THREE.Vector3() }, uFoam: { value: 0 }, uRain: { value: 0 },
        uDisplace: { value: 1 },
      },
    });
    this.mesh = new THREE.Mesh(sheet(q), material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -20; // first: it is opaque, so nothing under it is drawn twice
    this.mesh.onBeforeRender = (_r, _s, camera) => this.bind(camera as THREE.PerspectiveCamera);
  }

  private params!: WaterParams;
  configure(p: WaterParams, field: Field) {
    this.params = p;
    const u = this.mesh.material.uniforms;
    u.uAbs.value.fromArray(p.absorption); u.uScat.value.fromArray(p.scattering); u.uFoam.value = p.foam;
    u.uField.value = field.texture; u.uFieldSize.value = field.extent;
    G.uWaterSigma.value.fromArray(p.absorption).add(new THREE.Vector3().fromArray(p.scattering));
  }

  /** Show water only in these holes. `level` is the top of the ice, which takes over as the mirror. `bottom` is its lower side. Call again after drilling. */
  freeze(holes: { x: number; z: number; r: number }[], level: number, bottom: number) {
    this.holes = holes; this.level = level;
    const pos: number[] = [], own: number[] = [], idx: number[] = [], n = 40;
    for (const h of holes) {
      const o = pos.length / 3;
      pos.push(h.x, 0, h.z);
      for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2, r = h.r + 0.012; pos.push(h.x + Math.cos(a) * r, 0, h.z + Math.sin(a) * r); idx.push(o, o + 1 + ((i + 1) % n), o + 1 + i); }
      for (let i = 0; i <= n; i++) own.push(h.x, h.z, h.r);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('hole', new THREE.Float32BufferAttribute(own, 3)); g.setIndex(idx);
    this.mesh.geometry.dispose(); this.mesh.geometry = g; this.mesh.position.set(0, 0, 0);
    this.ripples.area = 1.6;
    const u = this.mesh.material.uniforms;
    u.uRippleArea.value = this.ripples.area; u.uDisplace.value = 0; u.uIceBottom.value = bottom;
  }

  /** Open water again, everywhere. */
  thaw() {
    if (!this.holes) return;
    this.holes = null; this.level = 0;
    this.mesh.geometry.dispose(); this.mesh.geometry = sheet(this.q);
    this.ripples.area = OPEN;
    const u = this.mesh.material.uniforms;
    u.uRippleArea.value = OPEN; u.uDisplace.value = 1; u.uIceBottom.value = -1; u.uRefrOn.value = 1;
  }

  /** Height of the surface at a point, as the shader draws it near the player. `depth` is that of the water. */
  height(x: number, z: number, depth: number) { return this.waves.large.height(x, z, G.uTime.value) * smoothstep(0.1, 1.5, depth); }

  /** `boat` is where white water is being made, or was. */
  update(dt: number, focus: { x: number; z: number }, viewer: THREE.Vector3, boat: { x: number; z: number } = viewer) {
    this.waves.update(this.params);
    this.ripples.update(dt, focus.x, focus.z);
    const u = this.mesh.material.uniforms;
    u.uRipple.value = this.ripples.texture;
    this.wake.update(dt, boat.x, boat.z); u.uWake.value = this.wake.texture; u.uWakeAt.value.set(this.wake.center.x, this.wake.center.y, this.wake.life > 0 ? 1 : 0);
    u.uRain.value = this.rain;
    if (!this.holes) this.mesh.position.set(viewer.x, 0, viewer.z);
  }

  /** The buffers that the surface needs. Call this once per frame, before the main render. */
  prepare(scene: THREE.Scene, camera: THREE.PerspectiveCamera, width: number, height: number) {
    const r = this.renderer, xr = r.xr.isPresenting;
    const full = this.size.set(width, height);
    let eyes: THREE.PerspectiveCamera[] = [camera];
    if (xr) {
      r.xr.updateCamera(camera);
      eyes = r.xr.getCamera().cameras as unknown as THREE.PerspectiveCamera[];
      let w = 1, h = 1;
      for (const e of eyes) { const v = (e as unknown as { viewport: THREE.Vector4 }).viewport; w = Math.max(w, v.x + v.z); h = Math.max(h, v.y + v.w); }
      full.set(w, h);
    }
    const oldTarget = r.getRenderTarget(), oldXr = r.xr.enabled, oldShadow = r.shadowMap.needsUpdate;
    const oldTone = r.toneMapping;
    G.uPass.value = 1;
    r.xr.enabled = false; r.shadowMap.needsUpdate = false; r.toneMapping = THREE.NoToneMapping;
    this.mesh.visible = false;

    const rw = Math.max(16, Math.round(full.x * this.q.refractionScale)), rh = Math.max(16, Math.round(full.y * this.q.refractionScale));
    if (this.refr.width !== rw || this.refr.height !== rh) this.refr.setSize(rw, rh);
    r.setRenderTarget(this.refr);
    this.refr.viewport.set(0, 0, rw, rh); this.refr.scissorTest = false;
    r.setRenderTarget(this.refr);
    const oldAuto = r.autoClear, oldColor = r.getClearColor(new THREE.Color()), oldAlpha = r.getClearAlpha();
    r.setClearColor(0, 0); r.clear(); r.autoClear = false;
    // From a distance a hole shows only its mirror image.
    const open = !this.holes || this.near(camera);
    this.mesh.material.uniforms.uRefrOn.value = open ? 1 : 0;
    eyes.forEach((eye, i) => {
      const v = this.views[i];
      const vp = (eye as unknown as { viewport?: THREE.Vector4 }).viewport;
      if (xr && vp) v.rect.set(vp.x / full.x, vp.y / full.y, vp.z / full.x, vp.w / full.y); else v.rect.set(0, 0, 1, 1);
      this.follow(v.camera, eye);
      v.camera.projectionMatrix.premultiply(new THREE.Matrix4().makeScale(1 / OVERSCAN, 1 / OVERSCAN, 1));
      // Leave out everything well above the water. The near plane does this at no cost.
      if (v.camera.matrixWorld.elements[13] > CLIP + 0.1) clipAt(v.camera, new THREE.Plane(new THREE.Vector3(0, -1, 0), CLIP));
      v.camera.projectionMatrixInverse.copy(v.camera.projectionMatrix).invert();
      v.camera.layers.set(LAYER_REFRACT);
      if (!open) return;
      this.refr.viewport.set(v.rect.x * rw, v.rect.y * rh, v.rect.z * rw, v.rect.w * rh);
      r.setRenderTarget(this.refr);
      r.render(scene, v.camera);
    });

    if (this.frame++ % this.q.reflectEvery === 0) { G.uPass.value = 2; this.renderPlanar(scene, camera, eyes, xr); }
    G.uPass.value = 0;
    r.autoClear = oldAuto; r.setClearColor(oldColor, oldAlpha);
    this.mesh.visible = true;
    r.setRenderTarget(oldTarget); r.xr.enabled = oldXr; r.shadowMap.needsUpdate = oldShadow; r.toneMapping = oldTone;
  }

  private near(camera: THREE.PerspectiveCamera) {
    const eye = camera.getWorldPosition(new THREE.Vector3()), dir = camera.getWorldDirection(new THREE.Vector3()), to = new THREE.Vector3();
    return this.holes!.some((h) => { const d = to.set(h.x, 0, h.z).sub(eye).length(); return d < 9 && (d < 1 || to.dot(dir) / d > 0.4); });
  }

  private follow(c: THREE.PerspectiveCamera, eye: THREE.PerspectiveCamera) {
    c.matrixWorld.copy(eye.matrixWorld);
    c.matrixWorldInverse.copy(eye.matrixWorldInverse);
    c.projectionMatrix.copy(eye.projectionMatrix);
    c.projectionMatrixInverse.copy(eye.projectionMatrixInverse);
  }

  private renderPlanar(scene: THREE.Scene, camera: THREE.PerspectiveCamera, eyes: THREE.PerspectiveCamera[], xr: boolean) {
    const r = this.renderer, c = this.planarCam;
    // Head position and direction, with a field of view that covers both eyes plus some room for waves.
    const pos = new THREE.Vector3(), tmp = new THREE.Vector3();
    eyes.forEach((e) => pos.add(tmp.setFromMatrixPosition(e.matrixWorld)));
    pos.multiplyScalar(1 / eyes.length);
    const quat = camera.getWorldQuaternion(new THREE.Quaternion());
    // Waves throw the reflection aside by the same angle in a narrow view, so that one needs more room around it.
    const half = Math.tan((camera.fov * Math.PI) / 360), flat = Math.max(half * 1.12, half + 0.2 * (1 - half / 0.6));
    let up = flat, down = flat, left = flat * camera.aspect, right = left;
    if (xr) {
      // Both eyes together see no more than this. Nothing is drawn, or loses sharpness, for what neither of them sees.
      up = down = left = right = 0;
      for (const { projectionMatrix: { elements: e } } of eyes) { up = Math.max(up, (1 + e[9]) / e[5]); down = Math.max(down, (1 - e[9]) / e[5]); right = Math.max(right, (1 + e[8]) / e[0]); left = Math.max(left, (1 - e[8]) / e[0]); }
      up *= 1.08; down *= 1.08; left *= 1.08; right *= 1.08;
    }
    const tall = up + down, h = Math.round(Math.min(this.mirrorHeight(xr), 1500) * this.q.reflectionScale), w = Math.round((h * (left + right)) / tall);
    if (this.planar.width !== w || this.planar.height !== h) this.planar.setSize(w, h);
    const world = new THREE.Matrix4().compose(pos, quat, new THREE.Vector3(1, 1, 1));
    // Mirror in the water plane, and flip x again to keep triangles facing the right way.
    const mirror = new THREE.Matrix4().makeScale(1, -1, 1).setPosition(0, 2 * this.level, 0), flip = new THREE.Matrix4().makeScale(1, -1, 1);
    c.matrixWorld.copy(mirror).multiply(world).multiply(flip);
    c.matrixWorldInverse.copy(c.matrixWorld).invert();
    const near = 0.2, far = 20000;
    // The flip above turns the picture upside down, so what the eyes see below them is at the top.
    c.projectionMatrix.makePerspective(-near * left, near * right, near * down, -near * up, near, far);
    // Nothing under water is mirrored.
    clipAt(c, new THREE.Plane(new THREE.Vector3(0, 1, 0), 0.02 - this.level));
    c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
    c.layers.set(LAYER_REFLECT);
    const m = this.mirror;
    m.uPlanarVP.value.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse);
    m.uPlanarInv.value.copy(m.uPlanarVP.value).invert();
    // Nothing may read the picture while it is being drawn.
    m.uPlanar.value = m.uPlanarDepth.value = null;
    r.setRenderTarget(this.planar);
    r.clear();
    r.render(scene, c);
    m.uPlanar.value = this.planar.texture; m.uPlanarDepth.value = this.planar.depthTexture;
  }

  /** The mirror keeps its size while the pace of a headset changes the size of the view. Making it anew costs a frame. */
  private mirrorHeight(xr: boolean) { return xr ? (this.tallest = Math.max(this.tallest, this.size.y)) : this.size.y; }
  private tallest = 0;

  private bind(camera: THREE.PerspectiveCamera) {
    const u = this.mesh.material.uniforms, r = this.renderer;
    const vp = (camera as unknown as { viewport?: THREE.Vector4 }).viewport;
    const right = r.xr.isPresenting && !!vp && vp.x > 0;
    const view = this.views[right ? 1 : 0];
    u.uEye.value.copy(view.rect);
    if (r.xr.isPresenting && vp) u.uViewportPx.value.copy(vp);
    else {
      const t = r.getRenderTarget();
      if (t) u.uViewportPx.value.set(0, 0, t.width, t.height);
      else { r.getDrawingBufferSize(this.size); u.uViewportPx.value.set(0, 0, this.size.x, this.size.y); }
    }
    u.uVP.value.multiplyMatrices(view.camera.projectionMatrix, view.camera.matrixWorldInverse);
    u.uInvVP.value.copy(u.uVP.value).invert();
    this.mesh.material.uniformsNeedUpdate = true;
  }
}

const sheet = (q: Quality) => (q.name === 'low' ? polarGrid(96, 70, 9000) : polarGrid(200, 150, 9000));

/** Disc of rings whose spacing grows with distance, so near waves are detailed and the horizon is cheap. */
function polarGrid(sectors: number, rings: number, radius: number) {
  const pos: number[] = [0, 0, 0], idx: number[] = [];
  for (let i = 1; i <= rings; i++) {
    const t = i / rings, r = 14 * t + (radius - 14) * Math.pow(t, 6);
    for (let s = 0; s < sectors; s++) {
      const a = ((s + (i % 2) * 0.5) / sectors) * Math.PI * 2;
      pos.push(Math.cos(a) * r, 0, Math.sin(a) * r);
    }
  }
  const id = (i: number, s: number) => (i === 0 ? 0 : 1 + (i - 1) * sectors + (s % sectors));
  for (let s = 0; s < sectors; s++) idx.push(0, id(1, s + 1), id(1, s));
  for (let i = 1; i < rings; i++) for (let s = 0; s < sectors; s++) {
    const a = id(i, s), b = id(i, s + 1), c = id(i + 1, s), d = id(i + 1, s + 1);
    if (i % 2) idx.push(a, d, c, a, b, d); else idx.push(a, b, c, b, d, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
}
