/**
 * What the river does to the trees. Below last year's high-water line the bark is stained dark, above it is pale with lichen.
 * And it is dim under the leaves: light fades towards the water.
 */
export const FLOODED = /* glsl */ `{
  float rag = texture2D(uNoise2, vec2(atan(vWP.x, vWP.z) * 9.0 + vWP.x + vWP.z, vWP.y * 0.4) * 0.35).g;
  float under = 1.0 - smoothstep(0.92, 1.22, vWP.y + (rag - 0.5) * 0.3);
  #ifdef USE_ALPHATEST
    roughnessFactor = 0.9;
  #else
    diffuseColor.rgb *= mix(vec3(1.12, 1.12, 1.08), vec3(0.4, 0.33, 0.26), under);
  #endif
  diffuseColor.rgb *= mix(0.62, 1.0, smoothstep(0.0, 9.0, vWP.y));
}`;
