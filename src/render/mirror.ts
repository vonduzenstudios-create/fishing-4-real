/**
 * Reads the mirrored scene that `Water` draws once per frame. The point that a ray hits is found from the depth of that
 * picture, so both eyes see a reflection at the right distance. Needs the uniforms of `Water.mirror`.
 */
export const MIRROR_GLSL = /* glsl */ `
uniform sampler2D uPlanar, uPlanarDepth;
uniform mat4 uPlanarVP, uPlanarInv;
/** Light and coverage (0 = sky) along R from p. */
vec4 mirrorAt(vec3 p, vec3 R, float lod) {
  float reach = 60.0;
  vec4 pc = uPlanarVP * vec4(p + R * reach, 1.0);
  vec2 puv = pc.xy / pc.w * 0.5 + 0.5;
  float pd = textureLod(uPlanarDepth, clamp(puv, 0.001, 0.999), 0.0).r;
  if (pd < 0.99999) {
    vec4 q = uPlanarInv * vec4(vec3(puv, pd) * 2.0 - 1.0, 1.0);
    reach = clamp(length(q.xyz / q.w - p), 1.0, 9000.0);
    pc = uPlanarVP * vec4(p + R * reach, 1.0);
    puv = pc.xy / pc.w * 0.5 + 0.5;
  } else {
    // Sky at that distance. Something nearer may still be in the way, such as a tree that leans over the water.
    for (int i = 0; i < 2; i++) {
      vec4 nc = uPlanarVP * vec4(p + R * (i == 0 ? 14.0 : 4.0), 1.0);
      vec2 nuv = nc.xy / nc.w * 0.5 + 0.5;
      float nd = textureLod(uPlanarDepth, clamp(nuv, 0.001, 0.999), 0.0).r;
      if (nd < 0.99999) {
        vec4 q = uPlanarInv * vec4(vec3(nuv, nd) * 2.0 - 1.0, 1.0);
        pc = uPlanarVP * vec4(p + R * clamp(length(q.xyz / q.w - p), 1.0, 60.0), 1.0);
        puv = pc.xy / pc.w * 0.5 + 0.5;
        break;
      }
    }
  }
  vec2 pe = smoothstep(vec2(0.0), vec2(0.04), puv) * smoothstep(vec2(0.0), vec2(0.04), 1.0 - puv);
  vec4 c = textureLod(uPlanar, puv, lod) * step(0.0, pc.w);
  return vec4(c.rgb, clamp(c.a, 0.0, 1.0)) * pe.x * pe.y;
}
`;
