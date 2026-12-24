/** GLSL for `surface()`: what September does to plants and stones. */

/** Grass that has gone the colour of straw, with some green left near the ground. */
export const STRAW = `{
  float k = texture2D(uNoise2, vWP.xz / 5.3).r, l = dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1));
  diffuseColor.rgb = mix(diffuseColor.rgb, l * mix(vec3(2.1, 1.5, 0.62), vec3(2.3, 1.25, 0.42), k), 0.82);
}`;

/** Leaves of blueberry, bearberry and dwarf birch, each patch in its own colour. */
export const AUTUMN = `{
  float k = texture2D(uNoise2, vWP.xz / 3.1).r * 0.7 + texture2D(uNoise2, vWP.zx / 0.7).g * 0.3, l = dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1));
  vec3 leaf = mix(vec3(1.55, 0.22, 0.14), vec3(2.1, 0.85, 0.2), smoothstep(0.45, 0.68, k));
  leaf = mix(leaf, vec3(0.7, 0.75, 0.3), smoothstep(0.4, 0.28, k));
  diffuseColor.rgb = l * leaf * 0.85;
}`;

/** Lava: nearly black, pale with lichen where it is dry, under a cushion of grey moss on top. */
export const MOSSY = `{
  vec3 n = inverseTransformDirection(normal, viewMatrix);
  float a = texture2D(uNoise2, vWP.xz / 1.3 + vWP.y * 0.31).r, b = texture2D(uNoise2, vWP.zx / 0.27 + vWP.y * 0.9).g, l = dot(diffuseColor.rgb, vec3(0.333));
  diffuseColor.rgb = mix(vec3(0.052, 0.05, 0.049), vec3(0.085, 0.066, 0.052), a) * (0.3 + 1.5 * l / (l + 0.15));
  float dry = smoothstep(0.35, 1.1, vWP.y + 0.6 * a);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.17, 0.175, 0.145), dry * smoothstep(0.62, 0.76, b) * 0.6);
  float moss = dry * smoothstep(0.42, 0.72, n.y + (a - 0.5) * 0.9 + (b - 0.5) * 0.35) * smoothstep(0.6, 1.8, vWP.y + 1.2 * (a - 0.5));
  diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.105, 0.115, 0.05), vec3(0.2, 0.205, 0.135), smoothstep(0.35, 0.65, b)) * (0.75 + 0.5 * b), moss);
  roughnessFactor = mix(0.82, 0.96, moss);
}`;
