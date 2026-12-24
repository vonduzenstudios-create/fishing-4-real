import * as THREE from 'three';

/** Extra render layers. Layers 1 and 2 belong to WebXR (left and right eye). */
export const LAYER_REFRACT = 3; // seen through the water surface
export const LAYER_REFLECT = 4; // seen mirrored in the water surface

/** Uniforms shared, by reference, by every shader in the game. */
export const G = {
  uTime: { value: 0 },
  /** The light that casts the shadows: the sun by day, the moon at night. To ask how dark it is, use `sun`. */
  uSunDir: { value: new THREE.Vector3(0.4, 0.6, 0.3).normalize() },
  uSunColor: { value: new THREE.Color(1, 1, 1) },
  /** Where the sun itself is, also at night. */
  sun: { value: new THREE.Vector3(0.4, 0.6, 0.3).normalize() },
  uAmbient: { value: new THREE.Color(0.3, 0.4, 0.5) },
  uSkyA: { value: null as THREE.CubeTexture | null },
  uSkyB: { value: null as THREE.CubeTexture | null },
  uSkyMix: { value: 0 },
  /** Aerial extinction per metre at the water level, per channel. */
  uFogBeta: { value: new THREE.Vector3(5e-6, 1.05e-5, 2.3e-5) },
  /** Grey haze per metre, and the height in metres over which it thins out. */
  uHaze: { value: new THREE.Vector2(2e-5, 900) },
  /** xy = direction, z = speed in m/s, w = gustiness. */
  uWind: { value: new THREE.Vector4(1, 0, 3, 0.4) },
  uWaterLevel: { value: 0 },
  uWaterSigma: { value: new THREE.Vector3(0.35, 0.08, 0.07) },
  uCaustics: { value: 1 },
  uWetness: { value: 0 },
  /** Frozen lake: 1 = there is ice on the water. y = share of the daylight that gets below it. */
  uIce: { value: new THREE.Vector2(0, 1) },
  /** One warm light, such as a lantern in a camp: its place, and its light at one metre. Black by day. */
  uLamp: { value: new THREE.Vector3(0, -100, 0) },
  uLampColor: { value: new THREE.Color(0, 0, 0) },
  /** The headlamp of the player: its place, where it points, and its light at one metre. Black when it is off. */
  uHeadPos: { value: new THREE.Vector3() }, uHeadDir: { value: new THREE.Vector3(0, 0, -1) }, uHeadColor: { value: new THREE.Color(0, 0, 0) },
  /** What is being drawn: 0 = the view, 1 = the scene under water, 2 = the mirrored scene. The last two can be simpler. */
  uPass: { value: 0 },
};

export const ATMOSPHERE_GLSL = /* glsl */ `
uniform samplerCube uSkyA, uSkyB;
uniform float uSkyMix;
uniform vec3 uSunDir, uSunColor, uFogBeta;
uniform vec2 uHaze;
uniform vec3 uHeadPos, uHeadDir, uHeadColor;
/** A headlamp has a narrow beam inside a wide, weak one. c is the cosine of the angle to its middle. */
float headBeam(float c) { return 0.84 * exp((c - 1.0) * 60.0) + 0.16 * smoothstep(0.42, 0.88, c); }
/** Light of the headlamp that arrives at p, and the direction it comes from. */
vec3 headLight(vec3 p, out vec3 l) {
  l = uHeadPos - p;
  float d2 = dot(l, l);
  l *= inversesqrt(max(d2, 1e-6));
  // Weaker close by and stronger far off than a real lamp, because eyes adapt to each part of what they see and a screen does not.
  return uHeadColor * headBeam(-dot(l, uHeadDir)) / (pow(d2, 0.65) + 4.0);
}
/** The beam, seen in mist, rain and snow. */
vec3 headHaze(vec3 dir, float d) {
  return uHeadColor * headBeam(dot(dir, uHeadDir)) * min(uHaze.x, 4e-3) * exp(-max(uHeadPos.y, 0.0) / uHaze.y) * 0.14 * atan(d * 0.8);
}
vec4 skyLod(vec3 d, float lod) {
  return mix(textureLod(uSkyA, d, lod), textureLod(uSkyB, d, lod), uSkyMix);
}
vec3 aerial(vec3 col, vec3 wp, vec3 cam) {
  vec3 v = wp - cam;
  float d = length(v);
  vec3 dir = v / max(d, 1e-3);
  float H = uHaze.y;
  float h0 = exp(-max(cam.y, 0.0) / H);
  float k = dir.y * d / H;
  float hazeLen = d * h0 * (abs(k) > 1e-3 ? (1.0 - exp(-k)) / k : 1.0);
  vec3 T = exp(-(uFogBeta * d + uHaze.x * hazeLen));
  vec3 in0 = skyLod(normalize(vec3(dir.x, max(dir.y, 0.0) + 0.06, dir.z)), 4.5).rgb;
  float g = max(dot(dir, uSunDir), 0.0);
  in0 += uSunColor * 0.035 * pow(g, 24.0);
  col = col * T + in0 * (1.0 - T);
  if (uHeadColor.r > 0.0) col += headHaze(dir, d);
  return col;
}
`;

export const ATMOSPHERE_UNIFORMS = {
  uSkyA: G.uSkyA, uSkyB: G.uSkyB, uSkyMix: G.uSkyMix, uSunDir: G.uSunDir, uSunColor: G.uSunColor,
  uFogBeta: G.uFogBeta, uHaze: G.uHaze, uHeadPos: G.uHeadPos, uHeadDir: G.uHeadDir, uHeadColor: G.uHeadColor,
};
