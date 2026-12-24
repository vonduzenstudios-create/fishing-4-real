import * as THREE from 'three';

/**
 * One film curve for every output. Desktop applies it in the final pass, a headset applies it in each
 * material, because a post pass costs too much there. Both call the same function.
 */
export const TONEMAP_GLSL = /* glsl */ `
vec3 filmCurve(vec3 c) {
  // AgX (Troy Sobotka), polynomial fit by Benjamin Wrensch, with a mild contrast and saturation look.
  const mat3 inM = mat3(0.842479062253094, 0.0423282422610123, 0.0423756549057051,
                        0.0784335999999992, 0.878468636469772, 0.0784336,
                        0.0792237451477643, 0.0791661274605434, 0.879142973793104);
  const mat3 outM = mat3(1.19687900512017, -0.0528968517574562, -0.0529716355144438,
                         -0.0980208811401368, 1.15190312990417, -0.0980434501171241,
                         -0.0990297440797205, -0.0989611768448433, 1.15107367264116);
  c = inM * max(c, 0.0);
  c = clamp((log2(max(c, 1e-10)) + 12.47393) / 16.5, 0.0, 1.0);
  vec3 x2 = c * c, x4 = x2 * x2;
  c = 15.5 * x4 * x2 - 40.14 * x4 * c + 31.96 * x4 - 6.868 * x2 * c + 0.4298 * x2 + 0.1191 * c - 0.00232;
  c = pow(max(c, 0.0), vec3(1.22));
  c = max(mix(vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))), c, 1.28), 0.0);
  c = outM * c;
  return pow(clamp(c, 0.0, 1.0), vec3(2.2));
}
/**
 * Light to screen. At night the exposure is high, and what stays dim even so is seen without colour and a little blue, as real
 * eyes do. What a lamp lights keeps its colours.
 */
vec3 develop(vec3 c, float exposure) {
  c *= exposure;
  float night = smoothstep(4.0, 24.0, exposure);
  if (night > 0.0) {
    float rods = dot(c, vec3(0.12, 0.5, 0.38));
    c = mix(c, rods * vec3(0.8, 0.98, 1.24), night * 0.82 * (1.0 - smoothstep(0.04, 0.3, rods)));
  }
  return filmCurve(c);
}
`;

export function installToneMapping() {
  const chunk = THREE.ShaderChunk as Record<string, string>;
  chunk.tonemapping_pars_fragment = chunk.tonemapping_pars_fragment.replace(
    'vec3 CustomToneMapping( vec3 color ) { return color; }',
    TONEMAP_GLSL + '\nvec3 CustomToneMapping( vec3 color ) { return develop( color, toneMappingExposure ); }',
  );
}
