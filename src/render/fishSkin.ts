import * as THREE from 'three';
import type { FishMark } from '../content/fishLook';
import { FullscreenPass } from './fullscreen';
import { FIN_CELLS, type FinPart, type Shape } from './fishShape';

// ---------------------------------------------------------------------------------------------------------------------
// The skin and the fins are painted once per species, on the graphics card, into textures. That buys detail down to the
// single scale without any cost per frame. The noise lives in the space of the body, so it has no seams and no stretching.
// ---------------------------------------------------------------------------------------------------------------------

const NOISE = /* glsl */ `
float h11(float p) { p = fract(p * 0.1031); p *= p + 33.33; return fract((p + p) * p); }
float h21(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec2 h22(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
float h31(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float vnoise(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h31(i), h31(i + vec3(1,0,0)), f.x), mix(h31(i + vec3(0,1,0)), h31(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h31(i + vec3(0,0,1)), h31(i + vec3(1,0,1)), f.x), mix(h31(i + vec3(0,1,1)), h31(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float fbm(vec3 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * vnoise(p); p = p * 2.03 + 17.1; a *= 0.5; } return s / 0.9375; }
// Round, slightly uneven spots, at most one per cell. x = the spot, y = its halo.
// where = lowest v, v per unit of q.y, and the odds.
vec2 spots(vec2 q, float cell, float grow, vec3 where, float seed) {
  vec2 g = floor(q / cell), r = vec2(0.0);
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 c = g + vec2(i, j), k = h22(c + seed), at = (c + 0.5 + (k - 0.5) * 0.75) * cell, d = q - at;
    float id = h21(c + seed + 7.7);
    float room = where.z * smoothstep(where.x - 0.05, where.x + 0.22, abs(at.y * where.y)) - id;
    if (room < 0.0) continue;
    float rad = (0.0020 + 0.0036 * h21(c + seed + 3.1)) * grow;
    float a = atan(d.y, d.x), l = length(d * vec2(1.0, 0.86 + 0.3 * k.x));
    rad *= smoothstep(-0.02, 0.10, room) * (1.0 + 0.16 * sin(a * 2.0 + k.x * 6.3) + 0.10 * sin(a * 3.0 + k.y * 6.3));
    r = max(r, vec2(1.0 - smoothstep(rad * 0.72, rad * 1.12, l), 1.0 - smoothstep(rad * 0.95, rad * 1.85, l)) * vec2(0.72 + 0.28 * k.y, 1.0));
  }
  return r;
}`;

const MAX_MARKS = 10, PROFILE = 512;

const SKIN = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D uProfile;
uniform float uSkin, uSection, uGill, uRoot, uRows, uShine, uNormalPass, uFlat, uSeed, uDroop;
uniform float uMouth; // length
uniform vec4 uEye; // u, v, size, height per v
uniform vec3 uBack, uFlank, uBelly, uTail;
uniform vec3 uSpot, uHalo; uniform vec4 uSpots; // cells, growth, halo, lowest v
uniform vec3 uStripe; uniform vec2 uStripeK;
uniform vec3 uRim; uniform vec2 uRimK;
uniform vec4 uMarkA[${MAX_MARKS}], uMarkB[${MAX_MARKS}]; uniform vec3 uMarkC[${MAX_MARKS}], uMarkD[${MAX_MARKS}]; uniform int uMarks;
uniform vec2 uPx;
${NOISE}
vec4 prof(float u) {
  float x = clamp(u, 0.0, 1.0) * ${(PROFILE - 1).toFixed(1)}; int i = int(floor(x));
  return mix(texelFetch(uProfile, ivec2(i, 0), 0), texelFetch(uProfile, ivec2(min(i + 1, ${PROFILE - 1}), 0), 0), fract(x));
}
vec3 body(float u, float v, float side) {
  vec4 p = prof(u); float a = v * 3.14159265, c = cos(a);
  return vec3(u, -c * (c > 0.0 ? p.y : p.x), side * pow(max(sin(a), 0.0), uSection) * p.z);
}
float gillEdge(float v) { return uGill + 0.0022 * sin(v * 23.0) - 0.3 * uGill * pow(abs(v - 0.47) / 0.47, 2.2); }

struct Scale { float height; float rim; float id; float on; };
/** Overlapping plates in staggered rows. The free edge of each one points to the tail and covers the next. */
Scale scales(float u, float v) {
  Scale o; o.height = 0.0; o.rim = 0.0; o.id = 0.5; o.on = 0.0;
  if (uRows < 1.0) return o;
  float ge = gillEdge(v);
  o.on = smoothstep(ge + 0.002, ge + 0.016, u) * (1.0 - smoothstep(uRoot + 0.008, uRoot + 0.024, u));
  // The scales on the nape reach further forward.
  vec2 q = vec2(prof(u).w, v * uRows), g = floor(q);
  float best = 1e9;
  for (int i = -2; i <= 1; i++) for (int j = -1; j <= 1; j++) {
    vec2 c = g + vec2(i, j); float odd = mod(c.y, 2.0);
    vec2 at = vec2(c.x + 0.5 * odd, c.y + 0.5), jit = h22(c + 0.5) - 0.5; at += jit * 0.12;
    vec2 d = (q - at) / vec2(1.12, 0.84);
    float l = length(d);
    if (l < 1.0 && at.x < best) {
      best = at.x; float k = h21(c + 11.0);
      // It rises towards the free edge, bulges a little, and each one leans its own way.
      o.height = 0.62 * d.x + 0.35 * (1.0 - l * l) + dot(jit, d) * 0.55;
      o.rim = smoothstep(0.62, 0.97, l) * smoothstep(-0.1, 0.5, d.x); o.id = k;
    }
  }
  return o;
}
float mouthLine(float u) {
  float x = clamp(u, 0.0, 1.0) * ${(PROFILE - 1).toFixed(1)}; int i = int(floor(x));
  return mix(texelFetch(uProfile, ivec2(i, 1), 0).x, texelFetch(uProfile, ivec2(min(i + 1, ${PROFILE - 1}), 1), 0).x, fract(x));
}
float line(float d, float w) { return exp(-(d * d) / (w * w)); }

/** Fine relief in units of the body length. The large forms are in the mesh. */
float relief(float u, float v, float side) {
  vec4 pr = prof(u); float gh = (pr.x + pr.y) * 0.5 + pr.z; // about half the girth
  vec3 p = body(u, v, side);
  Scale s = scales(u, v);
  float pitch = gh * 1.25 / max(uRows, 1.0), row = length(body(u, min(v + 0.01, 1.0), side) - body(u, max(v - 0.01, 0.0), side)) / 0.02 / max(uRows, 1.0);
  float h = s.height * s.on * min(pitch, row) * 0.15;
  h += (vnoise(p * 900.0) - 0.5) * 0.00005 + (fbm(p * 160.0) - 0.5) * 0.00045 * (uRows < 1.0 ? 1.6 : 0.6);
  float head = 1.0 - smoothstep(gillEdge(v) - 0.01, gillEdge(v), u);
  // Bones of the gill cover, the cheek and the upper jaw, and the folds of skin below the throat.
  float pre = uGill * 0.74 - 0.16 * uGill * pow(abs(v - 0.42) / 0.45, 2.0);
  h -= head * 0.0011 * line(u - pre, 0.0035) * smoothstep(0.1, 0.25, v) * (1.0 - smoothstep(0.62, 0.74, v));
  h -= head * 0.0008 * line((v - 0.30 - (uGill - u) * 0.9) * gh, 0.003) * smoothstep(pre, pre + 0.01, u);
  float m = mouthLine(u), jawTop = m + 0.085 * smoothstep(-0.02, uMouth * 0.7, u) * (1.0 - 0.5 * smoothstep(uMouth, uMouth * 1.15, u));
  h -= 0.0010 * line((v - jawTop) * gh, 0.0022) * (1.0 - smoothstep(uMouth * 1.02, uMouth * 1.1, u)) * smoothstep(0.004, 0.02, u);
  h -= head * 0.0007 * smoothstep(0.24, 0.12, v) * smoothstep(uGill * 0.35, uGill * 0.6, u) * (0.5 + 0.5 * sin((u + v * 0.12) * 520.0));
  // Pores of the lateral line.
  float ll = 0.53 + 0.10 * (1.0 - smoothstep(uGill, uGill + 0.3, u));
  h -= 0.0004 * line((v - ll) * gh, 0.0016) * smoothstep(uGill, uGill + 0.01, u);
  // Nostrils.
  vec2 nq = vec2(u - uEye.x * 0.52, (v - uEye.y - 0.06) * uEye.w);
  h -= 0.0016 * (line(length(nq), 0.0022) + 0.8 * line(length(nq - vec2(0.0065, 0.0015)), 0.0018));
  return h;
}

vec3 paint(float u, float v, float side, out float silver) {
  vec4 pr = prof(u); float gh = (pr.x + pr.y) * 0.5 + pr.z;
  vec3 p = body(u, v, side), ps = p + vec3(0.0, 0.0, uSeed);
  float n1 = fbm(ps * 11.0), n2 = fbm(ps * 42.0 + 5.0), n3 = fbm(ps * 150.0 + 9.0);
  float vv = v + (n1 - 0.5) * 0.12 + (n2 - 0.5) * 0.09 + (n3 - 0.5) * 0.05;
  float blind = uFlat * step(side, 0.0);
  float ge = gillEdge(v), head = 1.0 - smoothstep(ge - 0.012, ge, u);
  float dark = uFlat > 0.5 ? smoothstep(0.36, 0.5, abs(vv - 0.5)) : smoothstep(0.50, 0.80, vv);
  vec3 col = uFlat > 0.5 ? uFlank : mix(uBelly, uFlank, smoothstep(0.16, 0.42, vv));
  col = mix(col, uBack * mix(1.0, 0.72, smoothstep(0.75, 1.0, vv)), dark);
  // The top of the head and the snout are dark, and the cheek is a plate of silver.
  col = mix(col, uBack * 0.82, head * (1.0 - uFlat) * smoothstep(0.60, 0.74, vv + 0.10 * smoothstep(0.08, 0.0, u)));
  silver = uShine * (uFlat > 0.5 ? 0.25 : smoothstep(0.02, 0.24, vv) * (1.0 - 0.8 * smoothstep(0.55, 0.84, vv)));
  silver = mix(silver, min(silver * 1.25, 1.0), head * smoothstep(uGill * 0.4, uGill * 0.6, u));
  col *= 0.86 + 0.28 * n2; col *= 0.93 + 0.14 * n3;
  col = mix(col, col * vec3(1.06, 1.0, 0.86), (n1 - 0.4) * 1.2);

  Scale s = scales(u, v);
  float on = s.on;
  // Pigment sits on the rim of the scales, more of it on the back.
  col *= 1.0 - on * s.rim * mix(0.16, 0.5, dark);
  col *= 1.0 + on * (s.id - 0.5) * mix(0.16, 0.26, silver);
  silver *= 1.0 - on * s.rim * 0.45; silver *= 1.0 + on * (s.id - 0.5) * 0.5;
  if (uRimK.x > 0.0) { float k = on * smoothstep(0.1, 0.75, s.rim) * uRimK.x * smoothstep(uRimK.y - 0.12, uRimK.y + 0.15, u + (n1 - 0.5) * 0.25); col = mix(col, uRim, k); silver *= 1.0 - k * 0.7; }

  if (uStripeK.y > 0.0) {
    float w = uStripeK.x, k = exp(-pow(abs(v + (n1 - 0.5) * 0.05 - 0.53) / (w * 0.62), 2.0)) * uStripeK.y;
    k *= smoothstep(0.05, 0.16, u) * (0.72 + 0.5 * n2) * (1.0 - 0.25 * on * s.rim);
    col = mix(col, uStripe * (0.8 + 0.45 * n3), clamp(k, 0.0, 0.95)); silver *= 1.0 - 0.45 * k;
  }
  for (int i = 0; i < ${MAX_MARKS}; i++) {
    if (i >= uMarks) break;
    vec4 A = uMarkA[i], B = uMarkB[i]; int type = int(A.x + 0.5); float k = 0.0; vec3 c = uMarkC[i];
    if (type == 1) { // bars: count, width, strength | from, to, down, wave
      float w = u + B.w * (0.014 * sin(v * 17.0 + n1 * 5.0) + 0.012 * (n2 - 0.5)) + (n1 - 0.5) * 0.02, x = (w - B.x) / (B.y - B.x) * A.y;
      float f = abs(fract(x) - 0.5) * 2.0, wd = A.z * (0.75 + 0.5 * h11(floor(x) + uSeed));
      k = (1.0 - smoothstep(wd * 0.75, wd * 1.25, f + (n2 - 0.5) * 0.35)) * step(0.0, x) * step(x, A.y);
      k *= smoothstep(B.z - 0.06, B.z + 0.10, v + (n1 - 0.5) * 0.12 - 0.08 * h11(floor(x) + 3.0));
    } else if (type == 2) { // lines: count, -, strength | low, high
      float x = (v + (n1 - 0.5) * 0.012 - B.x) / (B.y - B.x) * A.y, f = abs(fract(x) - 0.5) * 2.0;
      k = (1.0 - smoothstep(0.30, 0.55, f + (n2 - 0.5) * 0.3)) * step(0.0, x) * step(x, A.y) * smoothstep(ge - 0.02, ge + 0.02, u);
    } else if (type == 3) { // blotches: size, density, strength | down
      vec3 q = ps / A.y; float f = fbm(q * 0.8 + (n2 - 0.5) * 0.6 + float(i) * 9.0);
      float t = mix(0.74, 0.36, A.z); k = smoothstep(t - 0.035, t + 0.05, f) * smoothstep(B.x - 0.08, B.x + 0.12, uFlat > 0.5 ? 1.0 : v);
    } else if (type == 4) { // eye spot: u, v, size | pale ring
      float d = length(vec2(u - A.y, (v - A.z) * gh)) / A.w + (n2 - 0.5) * 0.18;
      col = mix(col, uMarkD[i], (1.0 - smoothstep(0.62, 0.74, d)) * 0.95); k = (1.0 - smoothstep(0.38, 0.46, d)) / 0.97; silver *= smoothstep(0.55, 0.8, d); A.w = 0.97;
    } else if (type == 6) { // dots: cell, growth, strength | low, high, halo
      float wide = max(gh, 0.03) * 1.5; vec2 r = spots(vec2(u + side * 5.1, v * wide), A.y, A.z, vec3(B.x, 1.0 / wide, 0.8), uSeed + float(i) * 5.0 + 20.0) * smoothstep(uGill, uGill + 0.03, u) * (1.0 - smoothstep(B.y - 0.02, B.y + 0.06, v));
      col = mix(col, uMarkD[i], r.y * B.z * 0.5); k = r.x;
    } else { // patch: u, v, strength | along, up
      vec2 d = (vec2(u - A.y, v - A.z) + (vec2(n1, n2) - 0.5) * 0.05) / B.xy; k = 1.0 - smoothstep(0.55, 1.1, length(d));
    }
    k *= A.w * (1.0 - blind) * (0.86 + 0.24 * n3);
    col = mix(col, c * (0.85 + 0.3 * n3), clamp(k, 0.0, 1.0)); silver *= 1.0 - 0.7 * k;
  }
  if (uSpots.x > 0.0) {
    float wide = max(gh, 0.03) * 1.5;
    vec2 r = spots(vec2(u + side * 3.7, v * wide), uSpots.x, uSpots.y * mix(1.0, 0.7, head), vec3(uFlat > 0.5 ? -1.0 : uSpots.w, 1.0 / wide, 0.8), uSeed) * smoothstep(0.01, 0.05, u);
    r *= 1.0 - blind;
    col = mix(col, uHalo, r.y * uSpots.z * 0.32); col = mix(col, uSpot, r.x * 0.93); silver *= 1.0 - 0.8 * r.x;
  }
  // Depth: the gap behind the gill cover, the mouth, the eye socket and the nostrils.
  float gapK = smoothstep(0.03, 0.16, v) * (1.0 - smoothstep(0.80, 0.94, v));
  col *= 1.0 - (0.45 + 0.5 * n1) * gapK * line(u - ge - 0.0035, 0.0032 + 0.003 * n2); col *= 1.0 - 0.16 * gapK * smoothstep(0.03, 0.0, u - ge) * step(ge, u);
  float m = mouthLine(u), inMouth = 1.0 - smoothstep(uMouth * 0.98, uMouth * 1.06, u);
  col *= 1.0 - 0.6 * inMouth * line((v - m) * gh, 0.0030);
  float jawTop = m + 0.085 * smoothstep(-0.02, uMouth * 0.7, u);
  col *= 1.0 - 0.30 * inMouth * line((v - jawTop) * gh, 0.0020) * smoothstep(0.004, 0.02, u);
  float pre = uGill * 0.74 - 0.16 * uGill * pow(abs(v - 0.42) / 0.45, 2.0);
  col *= 1.0 - 0.22 * line(u - pre, 0.004) * smoothstep(0.1, 0.25, v) * (1.0 - smoothstep(0.62, 0.74, v));
  if (uFlat < 0.5) {
    float d = length(vec2(u - uEye.x, (v - uEye.y) * uEye.w)) / (uEye.z * 0.5);
    col *= 1.0 - 0.55 * smoothstep(1.35, 0.98, d);
    vec2 nq = vec2(u - uEye.x * 0.52, (v - uEye.y - 0.06) * uEye.w);
    col *= 1.0 - 0.75 * max(line(length(nq), 0.0021), line(length(nq - vec2(0.0065, 0.0015)), 0.0017));
  }
  float ll = 0.53 + 0.10 * (1.0 - smoothstep(uGill, uGill + 0.3, u));
  col *= 1.0 - 0.26 * line((v - ll) * gh, 0.0015) * smoothstep(uGill, uGill + 0.01, u) * (1.0 - blind) * (0.6 + 0.4 * sin(prof(u).w * 6.283));
  // The skin runs out over the rays of the tail in a ragged edge.
  float rays = abs(fract(v * 12.0) - 0.5) * 2.0, toTail = smoothstep(uRoot - 0.022, uRoot + 0.020, u + (n2 - 0.5) * 0.035 + (rays - 0.5) * 0.008);
  col = mix(col, uTail * mix(0.98, 0.58, smoothstep(0.55, 0.95, rays)), toTail); silver *= 1.0 - toTail;
  if (blind > 0.5) { col = uBelly * (0.93 + 0.12 * n2); silver = 0.1; }
  silver = clamp(silver, 0.0, 1.0);
  return max(col, 0.0);
}
void split(vec2 uv, out float u, out float v, out float side) { float t = fract(uv.y); side = t < 0.5 ? 1.0 : -1.0; v = t < 0.5 ? t * 2.0 : (1.0 - t) * 2.0; u = uv.x * uSkin; }
void main() {
  float u, v, side; split(vUv, u, v, side);
  if (uNormalPass > 0.5) {
    float u1, v1, s1, u2, v2, s2; split(vUv + vec2(uPx.x, 0.0), u1, v1, s1); split(vUv + vec2(0.0, uPx.y), u2, v2, s2);
    float h = relief(u, v, side);
    float du = uPx.x * uSkin, dv = max(length(body(u, min(v + 0.01, 1.0), side) - body(u, max(v - 0.01, 0.0), side)) / 0.02 * uPx.y * 2.0, 0.00012);
    vec2 g = vec2(relief(u1, v1, s1) - h, relief(u2, v2, s2) - h) / vec2(du, dv);
    g *= min(1.0, 0.42 / max(length(g), 1e-4)); // the step at a free edge is no cliff
    Scale own = scales(u, v); g += own.on * (vec2(own.id, h11(own.id * 91.7)) - 0.5) * 0.17; // no two scales catch the light alike
    vec3 n = normalize(vec3(-g * smoothstep(0.0, 0.02, u), 1.0));
    gl_FragColor = vec4(n * 0.5 + 0.5, scales(u, v).id);
  } else {
    float silver; vec3 c = paint(u, v, side, silver);
    gl_FragColor = vec4(c, silver);
  }
}`;

const CELLS = FIN_CELLS * FIN_CELLS;
const FIN = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform vec4 uCell[${CELLS}]; // width, height, rays, kind + 10 * shape
uniform vec3 uColor[${CELLS}]; uniform int uCells;
uniform vec3 uSpot, uEdge, uBack; uniform vec4 uSpots; uniform float uHasEdge, uSeed;
${NOISE}
void main() {
  vec2 g = vUv * ${FIN_CELLS.toFixed(1)}, id = floor(g), st = (fract(g) - 0.02) / 0.96;
  int k = int(id.x + id.y * ${FIN_CELLS.toFixed(1)} + 0.5);
  if (k >= uCells) { gl_FragColor = vec4(0.0); return; }
  vec4 C = uCell[k]; float s = clamp(st.x, 0.0, 1.0), t = clamp(st.y, 0.0, 1.0), kind = mod(C.w, 10.0), shape = floor(C.w / 10.0 + 0.01), seed = uSeed + float(k) * 3.1;
  vec2 q = vec2(s * C.x, t * C.y); vec3 base = uColor[k], p = vec3(q, seed);
  float n1 = fbm(p * vec3(30.0, 30.0, 1.0)), n2 = fbm(p * vec3(160.0, 160.0, 1.0));
  float spiny = shape == 1.0 ? 1.0 : 0.0, r = s * C.z, limit = 1.0, ray = 0.0, f = fract(r), wob = 0.06 * sin(t * 5.0 + floor(r) * 1.7);
  if (C.z > 0.5) {
    if (spiny > 0.5) {
      float d = min(f, 1.0 - f) * C.x / C.z, near = floor(r + 0.5), w = mix(0.0024, 0.0006, t); // single spines, with the web hanging between them
      ray = 1.0 - smoothstep(w * 0.6, w, d);
      float sag = sin(3.14159 * f); limit = mix(0.98 - 0.26 * pow(sag, 0.7) * (0.7 + 0.5 * h11(floor(r) + seed)), 1.0, step(0.5, ray));
      limit = max(limit, 0.98 - d * 90.0);
    } else {
      // Soft rays split in two, and again near the edge.
      float a = smoothstep(0.30, 0.62, t) * 0.25, b = smoothstep(0.66, 0.92, t) * 0.125, x = f - 0.5 + wob * 0.4;
      x = abs(x) - a; x = abs(x) - b; float w = mix(0.17, 0.055, t);
      ray = 1.0 - smoothstep(w * 0.45, w, abs(x));
      float tear = h11(floor(r * 2.0) + seed);
      limit = 0.985 - 0.035 * abs(sin(3.14159 * r)) - 0.05 * pow(tear, 5.0) - 0.02 * n2;
    }
  }
  vec3 col = base * (0.85 + 0.45 * n1);
  vec3 rayCol = mix(base * 0.50, base * 1.25 + 0.03, spiny * 0.6);
  col *= 1.12; rayCol *= 0.88 + 0.24 * smoothstep(0.2, 0.5, abs(fract(t * C.y / 0.0042 + floor(r) * 0.37) - 0.5) * 2.0); // joints of the rays
  col = mix(col, rayCol, ray * 0.85);
  float alpha = mix(mix(0.92, 0.70, t), 0.98, ray);
  if (kind == 0.0) { alpha = max(alpha, 0.93 - 0.08 * t); col *= mix(1.0, 0.72, smoothstep(0.80, 1.0, t)); }
  if (C.z < 0.5) { alpha = 0.97; limit = 0.45 + 0.54 * sqrt(max(0.0, 1.0 - pow(2.0 * s - 1.0, 2.0))); col *= 0.85 + 0.3 * n2; col *= mix(1.0, 0.75, smoothstep(0.75, 1.0, t)); }
  if (uSpots.x > 0.0 && (kind == 0.0 || kind == 1.0 || kind == 5.0)) {
    float r1 = spots(vec2(q.x, q.y) + float(k) * 0.37, uSpots.x * 0.95, uSpots.y * 0.85, vec3(-1.0, 0.0, 0.75), seed).x;
    col = mix(col, uSpot, r1 * 0.85); alpha = max(alpha, r1 * 0.95);
  }
  if (uHasEdge > 0.5 && kind >= 2.0 && kind <= 4.0) {
    float e = 1.0 - smoothstep(0.075, 0.095, s), d = smoothstep(0.075, 0.095, s) * (1.0 - smoothstep(0.13, 0.20, s));
    col = mix(col, uEdge * (0.9 + 0.15 * n1), e); col *= 1.0 - 0.7 * d; alpha = max(alpha, e);
  }
  // The root is thick and still has the colour of the body.
  float root = 1.0 - smoothstep(0.02, 0.17, t + (n1 - 0.5) * 0.08);
  alpha = max(alpha, root); col = mix(col, mix(col, uBack, kind == 1.0 || kind == 5.0 ? 0.7 : 0.15), root);
  if (kind == 0.0) alpha = max(alpha, 1.0 - smoothstep(0.35, 0.8, t));
  alpha *= 1.0 - smoothstep(limit - 0.012, limit + 0.004, t);
  if (st.x < -0.004 || st.x > 1.004 || st.y > 1.0) alpha = 0.0;
  gl_FragColor = vec4(max(col, 0.0), alpha);
}`;

const lin = (hex: string) => { const c = new THREE.Color(hex); return new THREE.Vector3(c.r, c.g, c.b); };
const KINDS = ['tail', 'dorsal', 'anal', 'pectoral', 'pelvic', 'adipose'], SHAPES = ['soft', 'spiny', 'low', 'sail', 'sickle', 'tail'];
const v4 = (n: number) => Array.from({ length: n }, () => new THREE.Vector4()), v3 = (n: number) => Array.from({ length: n }, () => new THREE.Vector3());

let skinPass: FullscreenPass | null = null, finPass: FullscreenPass | null = null;

/** Body measures along the length for the painter: heights, half width, and a running count of the scales. */
function profile(S: Shape) {
  const d = new Float32Array(PROFILE * 8), { lengthAt } = scaleGrid(S);
  let phase = 0;
  for (let i = 0; i < PROFILE; i++) {
    const u = i / (PROFILE - 1);
    phase += 1 / (PROFILE - 1) / Math.max(lengthAt(u), 0.0012);
    d.set([S.top(u), S.bottom(u), S.half(u), phase], i * 4);
    d[(PROFILE + i) * 4] = S.mouthV(u);
  }
  const t = new THREE.DataTexture(d, PROFILE, 2, THREE.RGBAFormat, THREE.FloatType);
  t.needsUpdate = true;
  return t;
}
/** Scales along the side and rows from belly to back. They shrink towards the tail, but less than the body does. */
function scaleGrid(S: Shape) {
  const girth = (u: number) => (S.top(u) + S.bottom(u)) / 2 + S.half(u), size = (u: number) => Math.sqrt(Math.max(girth(u), 0.01)), n = 60;
  let sum = 0, widest = 0;
  for (let i = 0; i < n; i++) { const u = S.gill + ((S.root - S.gill) * (i + 0.5)) / n; sum += (S.root - S.gill) / n / size(u); if (girth(u) > girth(widest)) widest = u; }
  const k = S.scales ? sum / S.scales : 1;
  return { rows: S.scales ? Math.max(5, Math.round((girth(widest) * 1.55) / (k * size(widest) * 1.15))) : 0, lengthAt: (u: number) => k * size(u) };
}

function markUniforms(marks: FishMark[]) {
  const A = v4(MAX_MARKS), B = v4(MAX_MARKS), C = v3(MAX_MARKS), D = v3(MAX_MARKS);
  marks.slice(0, MAX_MARKS).forEach((m, i) => {
    C[i].copy(lin(m.color));
    if (m.type === 'bars') { A[i].set(1, m.count, m.width, m.strength); B[i].set(m.from ?? 0.24, m.to ?? 0.88, m.down ?? 0.25, m.wave ?? 0); }
    else if (m.type === 'lines') { A[i].set(2, m.count, 0, m.strength); B[i].set(m.between?.[0] ?? 0.3, m.between?.[1] ?? 0.85, 0, 0); }
    else if (m.type === 'blotches') { A[i].set(3, m.size, m.density, m.strength); B[i].set(m.down ?? 0.35, 0, 0, 0); }
    else if (m.type === 'dots') { A[i].set(6, 0.0185 / Math.sqrt(Math.max(m.density, 0.05)), (1 + m.size) * 0.8, m.strength); B[i].set(m.between?.[0] ?? 0.4, m.between?.[1] ?? 0.8, m.halo ? 1 : 0, 0); D[i].copy(lin(m.halo ?? '#000000')); }
    else if (m.type === 'eyespot') { A[i].set(4, m.at[0], m.at[1], m.size); D[i].copy(lin(m.ring)); }
    else { A[i].set(5, m.at[0], m.at[1], m.strength); B[i].set(m.size[0], m.size[1], 0, 0); }
  });
  return { A, B, C, D };
}

export class FishSkin {
  readonly color: THREE.WebGLRenderTarget; readonly normal: THREE.WebGLRenderTarget; readonly fins: THREE.WebGLRenderTarget;
  /** How many of the three textures are painted. */
  private done = 0;
  constructor(private S: Shape, private parts: FinPart[], private seed: number, size: number) {
    const mk = (w: number, h: number, srgb: boolean) => {
      const t = new THREE.WebGLRenderTarget(w, h, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 8, colorSpace: srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace });
      t.texture.wrapT = THREE.RepeatWrapping;
      return t;
    };
    this.color = mk(size, size / 2, true); this.normal = mk(size, size / 2, false); this.fins = mk(size / 2, size / 2, true);
  }
  get ready() { return this.done === 3; }
  /** Paint everything that is still missing. */
  bake(renderer: THREE.WebGLRenderer) { while (!this.ready) this.step(renderer); }
  /** Give the memory back. The next `bake` paints again. */
  release() { this.done = 0; for (const t of [this.color, this.normal, this.fins]) t.dispose(); }
  /** Paint one texture, so that the work can be spread over frames. */
  step(renderer: THREE.WebGLRenderer) {
    if (this.ready) return;
    const stage = this.done++;
    const { S, seed } = this, L = S.look, eyeV = S.vAt(S.eye.u, S.eye.up * S.top(S.eye.u)), girth = (S.top(S.eye.u) + S.bottom(S.eye.u)) / 2 + S.half(S.eye.u);
    const sp = L.spots;
    const spots = sp ? new THREE.Vector4(0.0185 / Math.sqrt(Math.max(sp.density, 0.05)), (1 + sp.size) * 0.8, sp.halo ? 1 : 0, sp.from ?? 0.46) : new THREE.Vector4();
    if (stage === 2) { this.paintFins(renderer, spots); return; }
    const marks = markUniforms(L.marks ?? []), prof = profile(S);
    const values: Record<string, unknown> = {
      uProfile: prof, uSkin: S.skin, uSection: S.section, uGill: S.gill, uRoot: S.root, uRows: scaleGrid(S).rows, uShine: L.shine, uNormalPass: stage, uFlat: S.flat ? 1 : 0, uSeed: seed, uDroop: S.droop,
      uMouth: S.mouth, uEye: new THREE.Vector4(S.eye.u, eyeV, S.eye.size, girth * 1.5),
      uBack: lin(L.back), uFlank: lin(L.flank), uBelly: lin(L.belly), uTail: lin(L.finColors?.tail ?? L.finColor), uSpot: lin(sp?.color ?? '#000000'), uHalo: lin(sp?.halo ?? '#000000'), uSpots: spots,
      uStripe: lin(L.stripe?.color ?? '#000000'), uStripeK: new THREE.Vector2(L.stripe?.width ?? 1, L.stripe?.strength ?? 0),
      uRim: lin(L.scaleEdge?.color ?? '#000000'), uRimK: new THREE.Vector2(L.scaleEdge?.strength ?? 0, L.scaleEdge?.from ?? 0.3),
      uMarkA: marks.A, uMarkB: marks.B, uMarkC: marks.C, uMarkD: marks.D, uMarks: Math.min(L.marks?.length ?? 0, MAX_MARKS), uPx: new THREE.Vector2(1 / this.normal.width, 1 / this.normal.height),
    };
    skinPass ??= new FullscreenPass(SKIN, Object.fromEntries(Object.keys(values).map((k) => [k, { value: null }])), { blending: THREE.NoBlending });
    const u = skinPass.material.uniforms;
    for (const [k, value] of Object.entries(values)) u[k].value = value;
    skinPass.render(renderer, stage ? this.normal : this.color);
    prof.dispose();
  }

  private paintFins(renderer: THREE.WebGLRenderer, spots: THREE.Vector4) {
    const { S, seed } = this, L = S.look, sp = L.spots;
    const cells = v4(CELLS), colors = v3(CELLS), fc = L.finColors ?? {};
    this.parts.slice(0, CELLS).forEach((p, i) => {
      cells[i].set(p.size[0], p.size[1], p.rays, KINDS.indexOf(p.kind) + 10 * SHAPES.indexOf(p.shape));
      colors[i].copy(lin(p.kind === 'adipose' ? L.back : fc[p.kind] ?? L.finColor));
    });
    const fin: Record<string, unknown> = { uCell: cells, uColor: colors, uCells: this.parts.length, uSpot: lin(sp?.color ?? '#000000'), uEdge: lin(L.leadingEdge ?? '#ffffff'), uBack: lin(L.back), uSpots: spots, uHasEdge: L.leadingEdge ? 1 : 0, uSeed: seed };
    finPass ??= new FullscreenPass(FIN, Object.fromEntries(Object.keys(fin).map((k) => [k, { value: null }])), { blending: THREE.NoBlending });
    for (const [k, value] of Object.entries(fin)) finPass.material.uniforms[k].value = value;
    finPass.render(renderer, this.fins);
  }
}
