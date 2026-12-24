import * as THREE from 'three';
import { FullscreenPass } from './fullscreen';
import { ATMOSPHERE_GLSL, ATMOSPHERE_UNIFORMS, G } from './globals';
import { heavens } from '../core/astro';
import { damp, lerp, smoothstep } from '../core/math';
import { MILKY_WAY_GLSL, MOON_SIZE, NightSky } from './nightSky';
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
/**
 * The real full moon is 400 000 times weaker than the sun. Eyes make up for most of that and a screen cannot, so this one is
 * stronger. The tint is how eyes see moonlight.
 */
const MOON_E = 0.045, MOON_TINT = [0.82, 0.95, 1.12];
/** Light of the upper air and of all the stars, which is left on a night without a moon. */
const AIRGLOW = 'vec3(0.0009, 0.00125, 0.0019)';
/** Sine of the height of the sun at which the moon takes over as the light that casts shadows. */
const HANDOVER = -0.05;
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
uniform vec3 uSunDir, uMoonDir, uMoonE; // both stand for a light above the air
uniform float uKey; // 0 = the sun lights the clouds, 1 = the moon
uniform sampler3D uNoise;
uniform vec4 uCloud; // cover, density, cirrus, haze
uniform vec2 uCloudOffset;
uniform vec3 uGround;
uniform float uCamAlt, uAurora, uCrystals, uNow;
#define STEPS CLOUD_STEPS
const float PI = 3.14159265;
const float RE = 6360e3, RA = 6460e3;
const vec3 BR = vec3(5.802e-6, 13.558e-6, 33.1e-6), BO = vec3(0.65e-6, 1.881e-6, 0.085e-6);
const float BM = 4.2e-6;

// The light that is followed at the moment: first the sun, then the moon.
vec3 LD, LE;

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
  float b = dot(p, LD);
  float disc = b * b - dot(p, p) + RE * RE;
  if (b < 0.0 && disc > 0.0) return vec3(1e9);
  float L = exitDist(p, LD, RA);
  vec3 od = vec3(0.0);
  float prev = 0.0;
  for (int i = 1; i <= 8; i++) {
    float t = float(i) / 8.0; t *= t;
    float c = t * L;
    od += dens(max(length(p + LD * 0.5 * (prev + c)) - RE, 0.0)) * (c - prev);
    prev = c;
  }
  return od;
}
float hg(float m, float g) { float g2 = g * g; return (1.0 - g2) / (4.0 * PI * pow(1.0 + g2 - 2.0 * g * m, 1.5)); }

vec3 atmosphere(vec3 dir, float maxD, out vec3 T) {
  vec3 o = vec3(0.0, RE + uCamAlt, 0.0);
  float L = min(exitDist(o, dir, RA), maxD);
  float mu = dot(dir, LD);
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
    float up = smoothstep(-0.12, 0.35, LD.y);
    vec3 ms = (Ts * 0.05 + vec3(0.012, 0.016, 0.022) * up);
    sum += Tv * (Ts * (sR * pr + sM * pm) + (sR + sM) * ms) * ds;
    od += d * ds;
    prev = c;
  }
  T = trans(od);
  return sum * LE;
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
  float mu = dot(dir, LD);
  float T = 1.0; vec3 L = vec3(0.0);
  float t = t0 + jitter * ds;
  for (int i = 0; i < STEPS; i++) {
    vec3 p = dir * t + vec3(0.0, uCamAlt, 0.0);
    float d = cloudD(p, true);
    if (d > 1e-5) {
      float od = 0.0, st = 90.0; vec3 q = p;
      for (int j = 0; j < 6; j++) { q += LD * st; od += cloudD(q, j < 2) * st; st *= 1.75; }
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
/** Curtains of light between 95 and 260 km, green below and red on top. */
vec3 aurora(vec3 dir) {
  if (dir.y < 0.03) return vec3(0.0);
  vec3 sum = vec3(0.0);
  for (int i = 0; i < 26; i++) {
    float h = 95.0 + 165.0 * pow(float(i) / 25.0, 1.5), t = h / (dir.y + 0.06);
    vec2 p = dir.xz * t / 900.0;
    // Bands lie east to west and fold as they drift.
    vec2 q = vec2(p.x + 0.004 * uNow, p.y + 0.16 * sin(p.x * 3.1 + uNow * 0.021) + 0.05 * sin(p.x * 9.0 - uNow * 0.05));
    float fold = texture(uNoise, vec3(q.x * 0.35, q.y * 0.9, 0.31 + uNow * 0.0006)).w;
    float band = pow(clamp(1.0 - abs(fold - 0.5) * 11.0, 0.0, 1.0), 2.0);
    float rays = 0.3 + 1.2 * texture(uNoise, vec3(q.x * 3.1, 0.2, 0.7 + uNow * 0.002)).w * texture(uNoise, vec3(q.x * 0.6, q.y * 0.3, 0.5)).w * 1.8;
    vec3 c = mix(vec3(0.24, 1.0, 0.5), vec3(0.75, 0.16, 0.5), smoothstep(125.0, 230.0, h)) * exp(-max(h - 108.0, 0.0) / 48.0);
    sum += c * band * rays * smoothstep(93.0, 104.0, h);
  }
  return sum / 26.0 * smoothstep(0.03, 0.2, dir.y) * (0.35 + 0.65 * smoothstep(0.5, -0.7, dir.z));
}
void main() {
  vec3 dir = faceDir(uFace, vUv);
  vec3 up = vec3(0.0, RE + uCamAlt, 0.0);
  vec3 look = dir.y < 0.0 ? normalize(vec3(dir.x, 0.0, dir.z)) : dir;
  vec3 sky = vec3(0.0), amb = vec3(0.0), T;
  for (int i = 0; i < 2; i++) {
    if (i == 0 ? uSunDir.y < -0.34 : uMoonE.g <= 0.0) continue;
    LD = i == 0 ? uSunDir : uMoonDir; LE = i == 0 ? vec3(${SUN_E.toFixed(1)}) : uMoonE;
    sky += atmosphere(look, 1e9, T);
    if (dir.y > 0.0) amb += (atmosphere(vec3(0.0, 1.0, 0.0), 1e9, T) + atmosphere(normalize(vec3(-LD.x, 0.35, -LD.z) + vec3(1e-3)), 1e9, T)) * 0.42;
  }
  // The glowing layer lies high up, so one looks through more of it near the horizon.
  sky += ${AIRGLOW} * (0.6 + 0.7 * pow(1.0 - look.y, 4.0));
  amb += ${AIRGLOW} * 2.4;
  float a = 1.0;
  if (dir.y > 0.0) {
    LD = uKey > 0.5 ? uMoonDir : uSunDir; LE = uKey > 0.5 ? uMoonE : vec3(${SUN_E.toFixed(1)});
    vec3 sunTop = trans(sunOD(up + vec3(0.0, 3000.0, 0.0))) * LE;
    amb += sunTop * 0.012;
    // Cirrus: a thin sheet, stretched by the wind.
    float tc = exitDist(up, dir, RE + 9000.0);
    vec2 cp = (dir.xz * tc + uCloudOffset * 0.6) / 26000.0;
    float ci = texture(uNoise, vec3(cp.x * 0.35, cp.y * 1.2, 0.2)).w * 0.6 + texture(uNoise, vec3(cp.x * 1.3, cp.y * 5.0, 0.6)).w * 0.4;
    float veil = ci;
    ci = remap(ci, 0.78 - uCloud.z * 0.5, 1.15) * uCloud.z * smoothstep(0.02, 0.2, dir.y);
    float m = dot(dir, LD);
    vec3 ciL = sunTop * (hg(m, 0.72) * 0.6 + 0.05) + amb * 0.5;
    sky = mix(sky, ciL, ci * 0.75);
    if (uCrystals > 0.0 && LD.y > 0.0) {
      // Ice crystals bend sunlight by 22 degrees or more: a ring with a sharp red inner edge, and a mock sun on each side.
      float ang = degrees(acos(clamp(m, -1.0, 1.0)));
      vec3 e = ang - vec3(21.6, 22.0, 22.5), ring = smoothstep(-0.35, 0.35, e) * exp(-max(e, 0.0) * 0.42);
      float lift = degrees(asin(dir.y)) - degrees(asin(LD.y)), side = degrees(acos(clamp(dot(normalize(dir.xz), normalize(LD.xz)), -1.0, 1.0))) * sqrt(1.0 - LD.y * LD.y);
      vec3 s = side - vec3(21.7, 22.2, 22.8), dog = smoothstep(-0.4, 0.4, s) * exp(-max(s, 0.0) * 0.38) * exp(-lift * lift * 0.55) * step(side, 60.0);
      float ice = uCrystals * (0.25 + 0.75 * uCloud.z) * (0.5 + veil) * (1.0 - smoothstep(0.5, 0.9, uCloud.x));
      sky += sunTop * (ring * 0.012 + dog * 0.075 * smoothstep(0.75, 0.3, LD.y)) * ice;
    }
    a *= 1.0 - ci * 0.6;
    if (uAurora > 0.0) sky += aurora(dir) * uAurora * a;
    vec4 c = clouds(dir, bayer(gl_FragCoord.xy), sunTop, amb);
    // Haze below a closed cover of cloud gets no sunlight, so it is grey.
    sky = mix(sky, vec3(0.96, 1.0, 1.05) * (dot(amb, vec3(0.3, 0.4, 0.3)) * 0.6 + sunTop.g * max(LD.y, 0.0) * 0.07), smoothstep(0.6, 0.95, uCloud.x) * 0.92);
    float far = exp(-exitDist(up, dir, RE + CB) * (1.6e-5 + uCloud.w * 0.4));
    c = mix(vec4(sky * (1.0 - c.a), c.a), c, far);
    sky = sky * c.a + c.rgb;
    a *= c.a;
  } else {
    sky = mix(sky, uGround, smoothstep(0.0, 0.12, -dir.y));
  }
  gl_FragColor = vec4(max(sky, 0.0), a);
}
`;

/** The light that a flat, white ground gets from the whole sky, without the sun. */
const MEASURE_FRAG = /* glsl */ `
precision highp float;
uniform samplerCube uSky;
void main() {
  vec3 sum = vec3(0.0);
  for (int i = 0; i < 128; i++) {
    float r = sqrt((float(i) + 0.5) / 128.0), a = float(i) * 2.3999632;
    sum += min(textureLod(uSky, vec3(r * cos(a), sqrt(1.0 - r * r), r * sin(a)), 3.0).rgb, vec3(20.0));
  }
  gl_FragColor = vec4(sum / 128.0, 1.0);
}
`;

const DOME_FRAG = /* glsl */ `
${ATMOSPHERE_GLSL}
varying vec3 vDir;
uniform float uTexel, uDark, uSoft;
uniform vec3 uSun, uSunDisc, uMoonDir, uMoonUp, uMoonLight;
uniform sampler2D uMoonMap;
${MILKY_WAY_GLSL}
void main() {
  vec3 d = normalize(vDir);
  vec3 side = normalize(cross(d, abs(d.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0))) * uTexel, rise = normalize(cross(side, d)) * uTexel;
  // The clouds are drawn with a pattern of 4 x 4 texels. A small sky shows it as dots on their edges, so blur it a little more.
  vec4 s = 0.25 * (skyLod(d + side + rise, uSoft) + skyLod(d + side - rise, uSoft) + skyLod(d - side + rise, uSoft) + skyLod(d - side - rise, uSoft));
  vec3 col = s.rgb;
  float m = dot(d, uSun);
  float ang = acos(clamp(m, -1.0, 1.0));
  float disc = smoothstep(0.0050, 0.0044, ang);
  float limb = sqrt(max(1.0 - pow(ang / 0.0050, 2.0), 0.0));
  col += uSunDisc * disc * (0.4 + 0.6 * limb) * 180.0 * pow(s.a, 3.0) * step(0.0, d.y);
  if (uDark > 0.0 && d.y > 0.0) col += milkyWay(d) * uDark * s.a;
  if (dot(d, uMoonDir) > 0.99995 && d.y > -0.01) {
    // The moon is a ball in the light of the sun, so its phase comes out by itself.
    vec2 q = vec2(dot(d, cross(uMoonDir, uMoonUp)), dot(d, uMoonUp)) / ${MOON_SIZE.toFixed(5)};
    float r = length(q), px = fwidth(r);
    float z = sqrt(max(1.0 - r * r, 0.0));
    vec3 n = cross(uMoonDir, uMoonUp) * q.x + uMoonUp * q.y - uMoonDir * z;
    float lit = max(dot(n, uSun), 0.0);
    float ground = textureLod(uMoonMap, vec2(atan(q.x, max(z, 1e-3)) / 6.2831853 + 0.5, asin(clamp(q.y, -1.0, 1.0)) / 3.14159 + 0.5), log2(max(px * 80.0, 1.0))).r;
    col += uMoonLight * (1.0 - smoothstep(1.0 - px, 1.0 + px * 0.5, r)) * smoothstep(0.2, 0.62, ground) * (2.0 * lit / (lit + z + 0.05) + 0.006) * s.a * s.a;
  }
  if (uHeadColor.r > 0.0) col += headHaze(d, 1e4);
  gl_FragColor = vec4(col, 0.0); // the mirror needs to know where the sky is
  #ifdef TONE_MAPPING
    gl_FragColor.a = 1.0; // straight to a headset, which may treat alpha 0 as see-through
  #endif
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #ifdef TONE_MAPPING
    // A dark sky has few steps of brightness. Noise hides their edges. (On the desktop the last pass does this.)
    gl_FragColor.rgb += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 160.0;
  #endif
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
  /** How strong the northern lights can get, and how much ice floats in the air, 0..1. */
  aurora = 0; crystals = 0;
  /** Average ground colour, for light bounced up from below the horizon. */
  readonly groundAlbedo = new THREE.Color();
  /** What the ground throws back at the sky. */
  ground(snow: number | undefined) { if (snow) this.groundAlbedo.setRGB(0.62, 0.66, 0.7); else this.groundAlbedo.setRGB(0.1, 0.11, 0.07); }
  private targets: THREE.WebGLCubeRenderTarget[];
  private pass: FullscreenPass;
  private noise: THREE.WebGL3DRenderTarget;
  private front = 0;
  private step = -1;
  private mixing = 1;
  private pmrem: THREE.PMREMGenerator;
  private env: THREE.WebGLRenderTarget | null = null;
  private cloudOffset = new THREE.Vector2(3000, 8000);
  /** The stars and the Milky Way. */
  readonly night: NightSky;
  /** Light that reaches the eyes from lamps, in units of the sky: they close a little for it. */
  glare = 0;
  private moon = { dir: { value: new THREE.Vector3(0, -1, 0) }, up: { value: new THREE.Vector3(0, 1, 0) }, light: { value: new THREE.Color() }, sunDisc: { value: new THREE.Color() } };
  /** Light of the moon above the air. */
  private moonE = new THREE.Vector3();
  /** Skylight, measured in the last sky that was baked. */
  private skylight = new THREE.Color(0.55, 0.85, 1.35);
  private meter = new FullscreenPass(MEASURE_FRAG, { uSky: { value: null } });
  private reading = new THREE.WebGLRenderTarget(1, 1, { type: THREE.FloatType, format: THREE.RGBAFormat, depthBuffer: false });
  private primed = false;
  private holdFor = 0;

  constructor(private renderer: THREE.WebGLRenderer, private q: Quality) {
    this.noise = this.bakeNoise();
    this.night = new NightSky(renderer, this.noise.texture);
    this.targets = [0, 1].map(() => new THREE.WebGLCubeRenderTarget(q.skySize, {
      type: THREE.HalfFloatType, format: THREE.RGBAFormat, generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false,
    }));
    this.pass = new FullscreenPass(SKY_FRAG, {
      uFace: { value: 0 }, uSunDir: { value: new THREE.Vector3() }, uMoonDir: { value: new THREE.Vector3() }, uMoonE: { value: new THREE.Vector3() }, uKey: { value: 0 }, uNoise: { value: this.noise.texture },
      uCloud: { value: new THREE.Vector4() }, uCloudOffset: { value: new THREE.Vector2() },
      uGround: { value: new THREE.Color() }, uCamAlt: { value: 0 }, uAurora: { value: 0 }, uCrystals: { value: 0 }, uNow: { value: 0 },
    }, { defines: { CLOUD_STEPS: q.cloudSteps } });
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.dome = new THREE.Mesh(
      new THREE.SphereGeometry(1, 32, 16),
      new THREE.ShaderMaterial({
        uniforms: {
          ...ATMOSPHERE_UNIFORMS, ...this.night.uniforms, uTexel: { value: 2 / q.skySize }, uSoft: { value: q.skySize < 700 ? 1 : 0 }, uSun: G.sun, uSunDisc: this.moon.sunDisc,
          uMoonDir: this.moon.dir, uMoonUp: this.moon.up, uMoonLight: this.moon.light,
        },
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

  /** Turn the sky to a place, a day of the year and a local solar hour. `moonAge` is in days since the new moon. */
  setTime(latDeg: number, day: number, hour: number, moonAge = 12) {
    const h = heavens(latDeg, day, hour, moonAge), { dir, up } = this.moon;
    G.sun.value.set(...h.sun).normalize(); dir.value.set(...h.moon).normalize();
    this.night.turn(h.stars);
    // The north of the moon points to the pole of the sky.
    up.value.set(h.stars[0][2], h.stars[1][2], h.stars[2][2]).addScaledVector(dir.value, -dir.value.dot(up.value.set(h.stars[0][2], h.stars[1][2], h.stars[2][2]))).normalize();
    G.uSunDir.value.copy(this.moonlit ? dir.value : G.sun.value);
    // A half moon gives far less than half the light of a full one.
    this.moonE.fromArray(MOON_TINT).multiplyScalar(MOON_E * h.lit ** 1.6 * smoothstep(HANDOVER, HANDOVER - 0.05, h.sun[1]) * smoothstep(-0.3, -0.05, h.moon[1]));
  }
  /** The sun is far enough down for the moon to be the main light. */
  private get moonlit() { return G.sun.value.y < HANDOVER; }

  private begin() {
    const u = this.pass.material.uniforms, s = this.state;
    u.uSunDir.value.copy(G.sun.value); u.uMoonDir.value.copy(this.moon.dir.value); u.uMoonE.value.copy(this.moonE); u.uKey.value = this.moonlit ? 1 : 0;
    u.uCloud.value.set(s.cloudCover, s.cloudDensity, s.cirrus, s.haze);
    u.uCloudOffset.value.copy(this.cloudOffset);
    u.uCamAlt.value = this.altitude;
    u.uAurora.value = this.aurora * 0.055 * smoothstep(-0.1, -0.24, G.sun.value.y); u.uCrystals.value = this.crystals; u.uNow.value = G.uTime.value;
    const e = G.uSunColor.value, k = Math.max(G.uSunDir.value.y, 0) / Math.PI;
    u.uGround.value.setRGB(
      this.groundAlbedo.r * (e.r * k + G.uAmbient.value.r), this.groundAlbedo.g * (e.g * k + G.uAmbient.value.g),
      this.groundAlbedo.b * (e.b * k + G.uAmbient.value.b));
    this.step = 0;
  }

  private tile(now = false) {
    const back = this.targets[1 - this.front], size = this.q.skySize, t = size / TILES;
    const face = Math.floor(this.step / (TILES * TILES)), i = this.step % (TILES * TILES);
    this.pass.material.uniforms.uFace.value = face;
    back.scissorTest = true;
    back.scissor.set((i % TILES) * t, Math.floor(i / TILES) * t, t, t);
    this.step++;
    const last = this.step === 6 * TILES * TILES;
    back.texture.generateMipmaps = last;
    this.pass.render(this.renderer, back, face);
    if (last) this.finish(now);
  }

  private finish(now: boolean) {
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
    this.measure(now);
  }

  /** Plants in the distance, water and snowflakes take their light from this number, so it must agree with the sky that lights the rest. */
  private measure(now: boolean) {
    const r = this.renderer, out = new Float32Array(4), use = () => { this.skylight.setRGB(out[0], out[1], out[2]); if (now) G.uAmbient.value.copy(this.skylight); };
    this.meter.material.uniforms.uSky.value = this.targets[this.front].texture;
    this.meter.render(r, this.reading);
    // Waiting for the graphics card would show as a stutter.
    if (now) { r.readRenderTargetPixels(this.reading, 0, 0, 1, 1, out); use(); } else void r.readRenderTargetPixelsAsync(this.reading, 0, 0, 1, 1, out).then(use);
  }

  /** Bake a whole sky at once: on load, or after a jump in time. */
  bakeNow() {
    // The old measurement says nothing after a jump, and light from the ground needs a value before the sky is there.
    const day = smoothstep(-0.2, 0.4, G.sun.value.y) ** 2, dim = lerp(0.6, 0.3, this.state.cloudCover);
    G.uAmbient.value.setRGB(0.0009, 0.0013, 0.002).lerp(new THREE.Color(0.7, 0.9, 1.2).multiplyScalar(dim), day);
    this.updateLight();
    this.begin();
    while (this.step >= 0) this.tile(true);
    this.mixing = 1;
    G.uSkyMix.value = 1;
    this.updateLight();
  }

  private updateLight() {
    const s = this.state, y = G.uSunDir.value.y, sunY = G.sun.value.y, moonY = this.moon.dir.value.y, { moonE, moonlit } = this;
    const t = sunTransmittance(y, this.altitude, s.haze), e = moonlit ? moonE.toArray() : [SUN_E, SUN_E, SUN_E];
    const veil = lerp(1, 0.04, smoothstep(0.55, 0.95, s.cloudCover)) * lerp(1, 0.8, s.cirrus);
    G.uSunColor.value.setRGB(t[0] * e[0] * veil, t[1] * e[1] * veil, t[2] * e[2] * veil);
    const lum = (G.uSunColor.value.g * Math.max(y, 0)) / Math.PI + G.uAmbient.value.g;
    // Eyes and cameras leave the night dark, and hold back when a low sun shines into them.
    this.exposure = (1.6 / Math.pow(lum + 0.014 + this.glare, 0.82)) * lerp(1, 0.68, smoothstep(-0.02, 0.06, sunY) * (1 - smoothstep(0.12, 0.5, sunY)));
    this.sun.color.copy(G.uSunColor.value);
    this.sun.intensity = 1;
    const m = sunTransmittance(moonY, this.altitude, s.haze), { light, sunDisc } = this.moon;
    sunDisc.value.copy(G.uSunColor.value).multiplyScalar(moonlit ? 0 : 1);
    // Bright enough to glow, but not so bright that its dark seas drown.
    light.value.setRGB(m[0], m[1] * 0.98, m[2] * 0.93).multiplyScalar(Math.min(0.3, 2.2 / this.exposure));
    this.night.show(smoothstep(-0.1, -0.24, sunY), this.moon.dir.value);
  }
  /** Is there a light that casts shadows? The light itself stays in the scene, because taking it out would compile every shader anew. */
  get shadows() { return G.uSunColor.value.g > 1e-4; }

  update(dt: number, focus: THREE.Vector3) {
    G.uAmbient.value.lerp(this.skylight, damp(0.3, dt));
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
