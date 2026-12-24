import * as THREE from 'three';
import { FullscreenPass } from './fullscreen';
import { ATMOSPHERE_GLSL, ATMOSPHERE_UNIFORMS, G } from './globals';
import { lerp, smoothstep } from '../core/math';
import type { Quality } from '../core/quality';

/** What the weather system asks the sky for. */
export interface SkyState {
  /** 0 clear .. 1 overcast. */
  cloudCover: number;
  /** 0 wispy .. 1 heavy rain cloud. */
  cloudDensity: number;
  /** High ice cloud, 0..1. */
  cirrus: number;
  /** Grey haze per metre near the ground. */
  haze: number;
}

const SUN_E = 20;
const BR = [5.802e-6, 13.558e-6, 33.1e-6];
const BO = [0.65e-6, 1.881e-6, 0.085e-6];
const BM = 4.2e-6;

const NOISE_FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform float uSlice;
vec3 hash3(vec3 p, float per) {
  p = mod(p, per);
  uvec3 q = uvec3(p) * uvec3(1597334673u, 3812015801u, 2798796415u);
  uint n = q.x ^ q.y ^ q.z;
  uvec3 r = n * uvec3(1597334673u, 3812015801u, 2798796415u);
  r ^= r >> 15u; r *= 2246822519u; r ^= r >> 13u;
  return vec3(r) / 4294967295.0;
}
float worley(vec3 p, float per) {
  p *= per;
  vec3 i = floor(p), f = p - i;
  float d = 1.0;
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) {
    vec3 o = vec3(x, y, z);
    vec3 v = o + hash3(i + o + per, per) - f;
    d = min(d, dot(v, v));
  }
  return 1.0 - sqrt(d);
}
float grad(vec3 i, vec3 f, vec3 o, float per) { return dot(hash3(i + o + per, per) * 2.0 - 1.0, f - o); }
float perlin(vec3 p, float per) {
  p *= per;
  vec3 i = floor(p), f = p - i, u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(mix(grad(i,f,vec3(0,0,0),per), grad(i,f,vec3(1,0,0),per), u.x), mix(grad(i,f,vec3(0,1,0),per), grad(i,f,vec3(1,1,0),per), u.x), u.y),
             mix(mix(grad(i,f,vec3(0,0,1),per), grad(i,f,vec3(1,0,1),per), u.x), mix(grad(i,f,vec3(0,1,1),per), grad(i,f,vec3(1,1,1),per), u.x), u.y), u.z);
}
void main() {
  vec3 p = vec3(vUv, uSlice);
  float pf = 0.0, a = 0.55, per = 4.0;
  for (int i = 0; i < 4; i++) { pf += perlin(p, per) * a; per *= 2.0; a *= 0.5; }
  pf = clamp(pf * 0.9 + 0.5, 0.0, 1.0);
  float w4 = worley(p, 4.0), w8 = worley(p, 8.0), w16 = worley(p, 16.0), w32 = worley(p, 32.0);
  float wf = w4 * 0.625 + w8 * 0.25 + w16 * 0.125;
  float pw = clamp((pf - (wf - 1.0)) / (2.0 - wf), 0.0, 1.0);
  gl_FragColor = vec4(pw, wf, w8 * 0.625 + w16 * 0.25 + w32 * 0.125, pf);
}
`;

const SKY_FRAG = /* glsl */ `
precision highp float;
precision highp sampler3D;
varying vec2 vUv;
uniform int uFace;
uniform vec3 uSunDir;
uniform sampler3D uNoise;
uniform vec4 uCloud; // cover, density, cirrus, haze
uniform vec2 uCloudOffset;
uniform vec3 uGround;
uniform float uCamAlt;
#define STEPS CLOUD_STEPS
const float PI = 3.14159265;
const float RE = 6360e3, RA = 6460e3;
const vec3 BR = vec3(5.802e-6, 13.558e-6, 33.1e-6), BO = vec3(0.65e-6, 1.881e-6, 0.085e-6);
const float BM = 4.2e-6;

vec3 faceDir(int f, vec2 st) {
  vec2 p = st * 2.0 - 1.0;
  if (f == 0) return normalize(vec3(1.0, -p.y, -p.x));
  if (f == 1) return normalize(vec3(-1.0, -p.y, p.x));
  if (f == 2) return normalize(vec3(p.x, 1.0, p.y));
  if (f == 3) return normalize(vec3(p.x, -1.0, -p.y));
  if (f == 4) return normalize(vec3(p.x, -p.y, 1.0));
  return normalize(vec3(-p.x, -p.y, -1.0));
}
float exitDist(vec3 o, vec3 d, float r) { float b = dot(o, d); float c = dot(o, o) - r * r; return -b + sqrt(max(b * b - c, 0.0)); }
vec3 dens(float h) { return vec3(exp(-h / 8000.0), exp(-h / 1200.0), max(0.0, 1.0 - abs(h - 25000.0) / 15000.0)); }
vec3 trans(vec3 od) { return exp(-(BR * od.x + vec3(BM * 1.1) * od.y * (1.0 + uCloud.w * 6e4) + BO * od.z)); }
vec3 sunOD(vec3 p) {
  float b = dot(p, uSunDir);
  float disc = b * b - dot(p, p) + RE * RE;
  if (b < 0.0 && disc > 0.0) return vec3(1e9);
  float L = exitDist(p, uSunDir, RA);
  vec3 od = vec3(0.0);
  float prev = 0.0;
  for (int i = 1; i <= 8; i++) {
    float t = float(i) / 8.0; t *= t;
    float c = t * L;
    od += dens(max(length(p + uSunDir * 0.5 * (prev + c)) - RE, 0.0)) * (c - prev);
    prev = c;
  }
  return od;
}
float hg(float m, float g) { float g2 = g * g; return (1.0 - g2) / (4.0 * PI * pow(1.0 + g2 - 2.0 * g * m, 1.5)); }

vec3 atmosphere(vec3 dir, float maxD, out vec3 T) {
  vec3 o = vec3(0.0, RE + uCamAlt, 0.0);
  float L = min(exitDist(o, dir, RA), maxD);
  float mu = dot(dir, uSunDir);
  float pr = 3.0 / (16.0 * PI) * (1.0 + mu * mu);
  float pm = hg(mu, 0.76) * 0.85 + hg(mu, 0.2) * 0.15;
  vec3 od = vec3(0.0), sum = vec3(0.0);
  float prev = 0.0;
  for (int i = 1; i <= 20; i++) {
    float t = float(i) / 20.0; t *= t;
    float c = t * L, ds = c - prev;
    vec3 p = o + dir * (prev + 0.5 * ds);
    vec3 d = dens(max(length(p) - RE, 0.0));
    vec3 Tv = trans(od + d * ds * 0.5);
    vec3 Ts = trans(sunOD(p));
    vec3 sR = BR * d.x; float sM = BM * d.y * (1.0 + uCloud.w * 6e4);
    // Multiple scattering, folded into an isotropic term.
    float up = smoothstep(-0.12, 0.35, uSunDir.y);
    vec3 ms = (Ts * 0.05 + vec3(0.012, 0.016, 0.022) * up);
    sum += Tv * (Ts * (sR * pr + sM * pm) + (sR + sM) * ms) * ds;
    od += d * ds;
    prev = c;
  }
  T = trans(od);
  return sum * ${SUN_E.toFixed(1)};
}

const float CB = 1500.0, CT = 4200.0;
float remap(float v, float a, float b) { return clamp((v - a) / (b - a), 0.0, 1.0); }
float cloudD(vec3 p, bool detail) {
  float h = (length(p + vec3(0.0, RE, 0.0)) - RE - CB) / (CT - CB);
  if (h < 0.0 || h > 1.0) return 0.0;
  vec3 q = vec3(p.x + uCloudOffset.x, p.y, p.z + uCloudOffset.y);
  float region = texture(uNoise, vec3(q.xz / 42000.0, 0.37)).w;
  float cover = clamp(uCloud.x + (region - 0.5) * 0.9 * (1.0 - abs(uCloud.x * 2.0 - 1.0) * 0.7), 0.0, 1.0);
  float type = mix(0.35, 1.0, texture(uNoise, vec3(q.zx / 60000.0, 0.71)).w);
  float prof = remap(h, 0.0, 0.08) * (1.0 - remap(h, type * 0.55, type));
  vec4 n = texture(uNoise, q / vec3(9000.0, 7000.0, 9000.0));
  float d = remap(n.x * prof, 1.0 - cover * 0.86, 1.0) ;
  if (d <= 0.0) return 0.0;
  if (detail) {
    vec4 e = texture(uNoise, q / 2600.0);
    float er = e.z;
    d = remap(d, (1.0 - er) * 0.42 * (1.0 - d), 1.0);
  }
  return d * mix(0.018, 0.05, uCloud.y);
}
vec4 clouds(vec3 dir, float jitter, vec3 sunTop, vec3 amb) {
  if (dir.y < 0.012 || uCloud.x <= 0.01) return vec4(0.0, 0.0, 0.0, 1.0);
  vec3 o = vec3(0.0, RE + uCamAlt, 0.0);
  float t0 = exitDist(o, dir, RE + CB), t1 = min(exitDist(o, dir, RE + CT), t0 + 14000.0);
  float ds = (t1 - t0) / float(STEPS);
  float mu = dot(dir, uSunDir);
  float T = 1.0; vec3 L = vec3(0.0);
  float t = t0 + jitter * ds;
  for (int i = 0; i < STEPS; i++) {
    vec3 p = dir * t + vec3(0.0, uCamAlt, 0.0);
    float d = cloudD(p, true);
    if (d > 1e-5) {
      float od = 0.0, st = 90.0; vec3 q = p;
      for (int j = 0; j < 6; j++) { q += uSunDir * st; od += cloudD(q, j < 2) * st; st *= 1.75; }
      float sc = 0.0, a = 1.0, b = 1.0, c = 1.0;
      for (int k = 0; k < 4; k++) {
        sc += b * exp(-od * a) * mix(hg(mu, -0.18 * c), hg(mu, 0.82 * c), 0.62);
        a *= 0.32; b *= 0.55; c *= 0.5;
      }
      float h = clamp((p.y - CB) / (CT - CB), 0.0, 1.0);
      float powder = mix(1.0, 1.0 - exp(-d * 260.0), 0.45);
      vec3 S = sunTop * sc * powder * 1.35 + amb * mix(0.45, 1.1, h) * exp(-uCloud.y * uCloud.x * 1.2 * (1.0 - h));
      float dT = exp(-d * ds);
      L += T * S * (1.0 - dT);
      T *= dT;
      if (T < 0.01) { T = 0.0; break; }
    }
    t += ds;
  }
  return vec4(L, T);
}
// Every 4 x 4 block holds 16 evenly spaced start points. The dome averages such a block, which removes the pattern.
float bayer(vec2 p) {
  ivec2 i = ivec2(p) & 3;
  int m[16] = int[16](0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5);
  return (float(m[i.x + i.y * 4]) + 0.5) / 16.0;
}
void main() {
  vec3 dir = faceDir(uFace, vUv);
  vec3 up = vec3(0.0, RE + uCamAlt, 0.0);
  vec3 T;
  vec3 look = dir.y < 0.0 ? normalize(vec3(dir.x, 0.0, dir.z)) : dir;
  vec3 sky = atmosphere(look, 1e9, T);
  float a = 1.0;
  if (dir.y > 0.0) {
    vec3 sunTop = trans(sunOD(up + vec3(0.0, 3000.0, 0.0))) * ${SUN_E.toFixed(1)};
    vec3 T2; vec3 zen = atmosphere(vec3(0.0, 1.0, 0.0), 1e9, T2);
    vec3 hor = atmosphere(normalize(vec3(-uSunDir.x, 0.35, -uSunDir.z) + vec3(1e-3)), 1e9, T2);
    vec3 amb = (zen + hor) * 0.42 + sunTop * 0.012;
    // Cirrus: a thin sheet, stretched by the wind.
    float tc = exitDist(up, dir, RE + 9000.0);
    vec2 cp = (dir.xz * tc + uCloudOffset * 0.6) / 26000.0;
    float ci = texture(uNoise, vec3(cp.x * 0.35, cp.y * 1.2, 0.2)).w * 0.6 + texture(uNoise, vec3(cp.x * 1.3, cp.y * 5.0, 0.6)).w * 0.4;
    ci = remap(ci, 0.78 - uCloud.z * 0.5, 1.15) * uCloud.z * smoothstep(0.02, 0.2, dir.y);
    float m = dot(dir, uSunDir);
    vec3 ciL = sunTop * (hg(m, 0.72) * 0.6 + 0.05) + amb * 0.5;
    sky = mix(sky, ciL, ci * 0.75);
    a *= 1.0 - ci * 0.6;
    vec4 c = clouds(dir, bayer(gl_FragCoord.xy), sunTop, amb);
    float far = exp(-exitDist(up, dir, RE + CB) * (1.6e-5 + uCloud.w * 0.4));
    c = mix(vec4(sky * (1.0 - c.a), c.a), c, far);
    sky = sky * c.a + c.rgb;
    a *= c.a;
    // Moonless night glow, so that darkness is never a flat black.
    sky += vec3(0.0009, 0.0013, 0.0023) * a;
  } else {
    sky = mix(sky, uGround, smoothstep(0.0, 0.12, -dir.y));
  }
  gl_FragColor = vec4(max(sky, 0.0), a);
}
`;

const DOME_FRAG = /* glsl */ `
${ATMOSPHERE_GLSL}
varying vec3 vDir;
uniform float uTime, uStars, uTexel;
float h31(vec3 p) { p = fract(p * vec3(443.897, 441.423, 437.195)); p += dot(p, p.yzx + 19.19); return fract((p.x + p.y) * p.z); }
void main() {
  vec3 d = normalize(vDir);
  vec3 side = normalize(cross(d, abs(d.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0))) * uTexel, rise = normalize(cross(side, d)) * uTexel;
  vec4 s = 0.25 * (skyLod(d + side + rise, 0.0) + skyLod(d + side - rise, 0.0) + skyLod(d - side + rise, 0.0) + skyLod(d - side - rise, 0.0));
  vec3 col = s.rgb;
  float m = dot(d, uSunDir);
  float ang = acos(clamp(m, -1.0, 1.0));
  float disc = smoothstep(0.0050, 0.0044, ang);
  float limb = sqrt(max(1.0 - pow(ang / 0.0050, 2.0), 0.0));
  col += uSunColor * disc * (0.4 + 0.6 * limb) * 180.0 * pow(s.a, 3.0) * step(0.0, d.y);
  if (uStars > 0.0 && d.y > 0.0) {
    vec3 q = d * 190.0; vec3 c = floor(q);
    float r = h31(c);
    if (r > 0.986) {
      vec3 o = c + 0.3 + 0.4 * vec3(h31(c + 3.1), h31(c + 7.7), h31(c + 11.3));
      float b = smoothstep(0.32, 0.0, length(q - o)) * pow(h31(c + 1.7), 5.0);
      b *= 0.75 + 0.25 * sin(uTime * 7.0 + r * 900.0);
      col += b * uStars * s.a * mix(vec3(1.0, 0.8, 0.6), vec3(0.7, 0.85, 1.0), h31(c + 5.0)) * 0.6 * smoothstep(0.0, 0.25, d.y);
    }
  }
  gl_FragColor = vec4(col, 0.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/** Sunlight left after the air mass towards the sun. Same constants as the shader. */
export function sunTransmittance(sunY: number, altitude: number, haze: number): [number, number, number] {
  const mu = Math.max(sunY, -0.05);
  const deg = (Math.asin(Math.max(mu, -0.05)) * 180) / Math.PI;
  const mass = 1 / (Math.max(mu, 0) + 0.50572 * Math.pow(Math.max(deg + 6.07995, 0.3), -1.6364));
  const r = 8000 * Math.exp(-altitude / 8000) * mass;
  const m = 1200 * Math.exp(-altitude / 1200) * mass * (1 + haze * 6e4);
  const o = 15000 * Math.min(mass, 12);
  const set = smoothstep(-0.018, 0.012, sunY);
  return [0, 1, 2].map((i) => Math.exp(-(BR[i] * r + BM * 1.1 * m + BO[i] * o)) * set) as [number, number, number];
}

const TILES = 4;

/**
 * Physically based sky with volumetric clouds. It is ray marched into a cube map a few tiles per frame, and two
 * cube maps are cross-faded, so the per-frame cost is small and it looks the same in both eyes.
 */
export class Sky {
  readonly dome: THREE.Mesh;
  readonly sun = new THREE.DirectionalLight(0xffffff, 1);
  readonly environment = { value: null as THREE.Texture | null };
  state: SkyState = { cloudCover: 0.35, cloudDensity: 0.3, cirrus: 0.4, haze: 1e-5 };
  altitude = 0;
  /** Linear exposure that a camera would choose for this light. */
  exposure = 0.5;
  /** Average ground colour, for light bounced up from below the horizon. */
  readonly groundAlbedo = new THREE.Color(0.1, 0.11, 0.07);
  private targets: THREE.WebGLCubeRenderTarget[];
  private pass: FullscreenPass;
  private noise: THREE.WebGL3DRenderTarget;
  private front = 0;
  private step = -1;
  private mixing = 1;
  private pmrem: THREE.PMREMGenerator;
  private env: THREE.WebGLRenderTarget | null = null;
  private bakedSun = new THREE.Vector3();
  private cloudOffset = new THREE.Vector2(3000, 8000);
  private stars = { value: 0 };
  private primed = false;
  private holdFor = 0;

  constructor(private renderer: THREE.WebGLRenderer, private q: Quality) {
    this.noise = this.bakeNoise();
    this.targets = [0, 1].map(() => new THREE.WebGLCubeRenderTarget(q.skySize, {
      type: THREE.HalfFloatType, format: THREE.RGBAFormat, generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false,
    }));
    this.pass = new FullscreenPass(SKY_FRAG, {
      uFace: { value: 0 }, uSunDir: { value: new THREE.Vector3() }, uNoise: { value: this.noise.texture },
      uCloud: { value: new THREE.Vector4() }, uCloudOffset: { value: new THREE.Vector2() },
      uGround: { value: new THREE.Color() }, uCamAlt: { value: 0 },
    }, { defines: { CLOUD_STEPS: q.cloudSteps } });
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.dome = new THREE.Mesh(
      new THREE.SphereGeometry(1, 32, 16),
      new THREE.ShaderMaterial({
        uniforms: { ...ATMOSPHERE_UNIFORMS, uTime: G.uTime, uStars: this.stars, uTexel: { value: 2 / q.skySize } },
        vertexShader: /* glsl */ `varying vec3 vDir;
          void main() { vDir = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0); gl_Position = p.xyww; }`,
        fragmentShader: DOME_FRAG, side: THREE.BackSide, depthWrite: false, depthFunc: THREE.LessEqualDepth,
      }),
    );
    this.dome.frustumCulled = false;
    this.dome.renderOrder = 1000; // after opaque objects, so hidden sky costs nothing
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(q.shadowSize, q.shadowSize);
    const s = this.sun.shadow.camera;
    s.left = s.bottom = -55; s.right = s.top = 55; s.near = 1; s.far = 400;
    s.layers.enableAll();
    this.sun.shadow.bias = -0.00025;
    this.sun.shadow.normalBias = 0.05;
    this.sun.shadow.radius = 2;
    this.sun.layers.enableAll();
  }

  private bakeNoise() {
    const n = 96;
    const rt = new THREE.WebGL3DRenderTarget(n, n, n, { format: THREE.RGBAFormat, type: THREE.UnsignedByteType, depthBuffer: false });
    const t = rt.texture;
    t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping;
    t.minFilter = t.magFilter = THREE.LinearFilter;
    const pass = new FullscreenPass(NOISE_FRAG, { uSlice: { value: 0 } });
    for (let i = 0; i < n; i++) {
      pass.material.uniforms.uSlice.value = (i + 0.5) / n;
      pass.render(this.renderer, rt as unknown as THREE.WebGLRenderTarget, i);
    }
    pass.material.dispose();
    return rt;
  }

  /** Sun direction for a place, a day and a local solar hour. +x is east, -z is north. */
  setSun(latDeg: number, dayOfYear: number, hour: number) {
    const lat = (latDeg * Math.PI) / 180;
    const dec = -0.4091 * Math.cos((2 * Math.PI * (dayOfYear + 10)) / 365);
    const ha = ((hour - 12) * Math.PI) / 12;
    const y = Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(ha);
    const x = -Math.cos(dec) * Math.sin(ha);
    const n = Math.cos(lat) * Math.sin(dec) - Math.sin(lat) * Math.cos(dec) * Math.cos(ha);
    G.uSunDir.value.set(x, y, -n).normalize();
  }

  private begin() {
    const u = this.pass.material.uniforms, s = this.state;
    u.uSunDir.value.copy(G.uSunDir.value);
    this.bakedSun.copy(G.uSunDir.value);
    u.uCloud.value.set(s.cloudCover, s.cloudDensity, s.cirrus, s.haze);
    u.uCloudOffset.value.copy(this.cloudOffset);
    u.uCamAlt.value = this.altitude;
    const e = G.uSunColor.value, k = Math.max(G.uSunDir.value.y, 0) / Math.PI;
    u.uGround.value.setRGB(
      this.groundAlbedo.r * (e.r * k + G.uAmbient.value.r), this.groundAlbedo.g * (e.g * k + G.uAmbient.value.g),
      this.groundAlbedo.b * (e.b * k + G.uAmbient.value.b));
    this.step = 0;
  }

  private tile() {
    const back = this.targets[1 - this.front], size = this.q.skySize, t = size / TILES;
    const face = Math.floor(this.step / (TILES * TILES)), i = this.step % (TILES * TILES);
    this.pass.material.uniforms.uFace.value = face;
    back.scissorTest = true;
    back.scissor.set((i % TILES) * t, Math.floor(i / TILES) * t, t, t);
    this.step++;
    const last = this.step === 6 * TILES * TILES;
    back.texture.generateMipmaps = last;
    this.pass.render(this.renderer, back, face);
    if (last) this.finish();
  }

  private finish() {
    this.front = 1 - this.front;
    this.step = -1;
    G.uSkyA.value = this.targets[1 - this.front].texture;
    G.uSkyB.value = this.targets[this.front].texture;
    this.mixing = this.primed ? 0 : 1;
    this.primed = true;
    const old = this.env;
    this.env = this.pmrem.fromCubemap(this.targets[this.front].texture, (old ?? undefined) as never);
    this.environment.value = this.env.texture;
    this.holdFor = 6;
  }

  /** Bake a whole sky at once: on load, or after a jump in time. */
  bakeNow() {
    this.updateLight();
    this.begin();
    while (this.step >= 0) this.tile();
    this.mixing = 1;
    G.uSkyMix.value = 1;
  }

  private updateLight() {
    const y = G.uSunDir.value.y, s = this.state;
    const t = sunTransmittance(y, this.altitude, s.haze);
    const veil = lerp(1, 0.04, smoothstep(0.55, 0.95, s.cloudCover)) * lerp(1, 0.8, s.cirrus);
    G.uSunColor.value.setRGB(t[0] * SUN_E * veil, t[1] * SUN_E * veil, t[2] * SUN_E * veil);
    const day = smoothstep(-0.14, 0.4, y), grey = smoothstep(0.4, 1, s.cloudCover);
    G.uAmbient.value.setRGB(
      lerp(0.011, lerp(0.55, 1.0, grey), day), lerp(0.016, lerp(0.85, 1.1, grey), day), lerp(0.027, lerp(1.35, 1.25, grey), day));
    const lum = (G.uSunColor.value.g * Math.max(y, 0)) / Math.PI + G.uAmbient.value.g;
    // Eyes and cameras leave the night dark, and hold back when a low sun shines into them.
    this.exposure = (1.6 / Math.pow(Math.max(lum, 0.018), 0.82)) * lerp(1, 0.68, smoothstep(-0.02, 0.06, y) * (1 - smoothstep(0.12, 0.5, y)));
    this.stars.value = smoothstep(-0.05, -0.2, y);
    this.sun.color.copy(G.uSunColor.value);
    this.sun.intensity = 1;
    this.sun.visible = lum > 0.02;
  }

  update(dt: number, focus: THREE.Vector3) {
    this.updateLight();
    const w = G.uWind.value;
    this.cloudOffset.x -= w.x * (w.z * 2 + 4) * dt;
    this.cloudOffset.y -= w.y * (w.z * 2 + 4) * dt;
    if (this.step >= 0) {
      this.tile();
    } else {
      this.mixing = Math.min(1, this.mixing + dt / 5);
      this.holdFor -= dt;
      if (this.holdFor <= 0) this.begin();
    }
    G.uSkyMix.value = this.mixing;
    // Snap the shadow map to whole texels, so that shadows do not crawl as the player walks.
    const texel = 110 / this.q.shadowSize * 8;
    const c = new THREE.Vector3(Math.round(focus.x / texel) * texel, 0, Math.round(focus.z / texel) * texel);
    this.sun.target.position.copy(c);
    this.sun.position.copy(c).addScaledVector(G.uSunDir.value, 200);
    this.sun.target.updateMatrixWorld();
    this.sun.updateMatrixWorld();
  }
}
