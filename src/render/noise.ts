import * as THREE from 'three';
import { FullscreenPass } from './fullscreen';

const FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;
vec2 h2(vec2 p, float per) { p = mod(p, per); uvec2 q = uvec2(p) * uvec2(1597334673u, 3812015801u); uint n = (q.x ^ q.y) * 1597334673u; n ^= n >> 15u; n *= 2246822519u; n ^= n >> 13u; return vec2(n & 65535u, n >> 16u) / 65535.0; }
float vn(vec2 p, float per) { p *= per; vec2 i = floor(p), f = p - i, u = f*f*f*(f*(f*6.0-15.0)+10.0);
  return mix(mix(h2(i,per).x, h2(i+vec2(1,0),per).x, u.x), mix(h2(i+vec2(0,1),per).x, h2(i+vec2(1,1),per).x, u.x), u.y); }
float fbm(vec2 p, float per, int o) { float s = 0.0, a = 0.5, n = 0.0; for (int i = 0; i < o; i++) { s += a * vn(p + float(i) * 0.137, per); n += a; a *= 0.5; per *= 2.0; } return s / n; }
float cell(vec2 p, float per) { p *= per; vec2 i = floor(p), f = p - i; float d = 1.0, d2 = 1.0;
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) { vec2 o = vec2(x,y); vec2 v = o + h2(i + o + per, per) - f; float k = length(v); if (k < d) { d2 = d; d = k; } else d2 = min(d2, k); }
  return d2 - d; }
void main() {
  float w = fbm(vUv, 5.0, 3);
  vec2 q = vUv + (vec2(w, fbm(vUv + 0.5, 5.0, 3)) - 0.5) * 0.08;
  float web = 1.0 - smoothstep(0.0, 0.32, cell(q, 9.0));
  float web2 = 1.0 - smoothstep(0.0, 0.4, cell(q + 0.31, 21.0));
  gl_FragColor = vec4(fbm(vUv, 4.0, 6), fbm(vUv + 0.43, 6.0, 5), clamp(web * 0.6 + web2 * 0.5 * fbm(vUv, 8.0, 3) + 0.15, 0.0, 1.0), clamp(web2 * 0.7 + 0.5 * fbm(vUv, 32.0, 3), 0.0, 1.0));
}
`;

/** Tileable noise shared by water, terrain and foliage. r and g: soft fractal. b and a: webbed, for foam. */
export function bakeNoise2D(renderer: THREE.WebGLRenderer) {
  const rt = new THREE.WebGLRenderTarget(512, 512, {
    wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter,
    magFilter: THREE.LinearFilter, depthBuffer: false, anisotropy: 4,
  });
  new FullscreenPass(FRAG, {}).render(renderer, rt);
  return rt.texture;
}
