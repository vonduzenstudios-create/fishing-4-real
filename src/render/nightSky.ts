import * as THREE from 'three';
import { assetUrl } from './assets';
import { FullscreenPass } from './fullscreen';
import { ATMOSPHERE_GLSL, ATMOSPHERE_UNIFORMS, G, LAYER_REFLECT } from './globals';
import type { Vec } from '../core/astro';

/** Radius of the moon in radians. The real one is 0.0045, but on a screen that looks smaller than it does outside. */
export const MOON_SIZE = 0.0062;

const BAND = 50; // degrees of galactic latitude on each side that the picture of the Milky Way covers
/** The Milky Way, painted once into a picture: longitude across, with the centre of the galaxy in the middle. */
const PAINT = /* glsl */ `
precision highp float;
precision highp sampler3D;
varying vec2 vUv;
uniform sampler3D uNoise;
float n(vec3 p) { return texture(uNoise, p).w; }
float fbm(vec3 p) { return n(p) * 0.5 + n(p * 2.03 + 0.21) * 0.27 + n(p * 4.1 + 0.57) * 0.15 + n(p * 8.3 + 0.13) * 0.08; }
float spot(vec2 p, vec2 at, vec2 size) { vec2 q = (p - at) / size; return exp(-dot(q, q)); }
void main() {
  float l = (vUv.x - 0.5) * 360.0, b = (vUv.y - 0.5) * ${(BAND * 2).toFixed(1)};
  vec3 d = vec3(cos(radians(b)) * cos(radians(l)), sin(radians(b)), cos(radians(b)) * sin(radians(l)));
  float big = fbm(d * 0.42 + 0.3), fine = fbm(d * 1.9 + 0.7), grain = fbm(d * 6.1);
  vec2 p = vec2(l, b + (big - 0.5) * 9.0);
  // The disc, brighter towards the centre, and the bulge around it.
  float along = 0.3 + 0.55 * exp(-pow(l / 62.0, 2.0)) + 0.22 * spot(p, vec2(78.0, 1.0), vec2(16.0, 9.0)) + 0.25 * spot(p, vec2(-72.0, -1.0), vec2(20.0, 9.0));
  float disc = along * (0.62 * exp(-pow(p.y / 6.5, 2.0)) + 0.38 * exp(-abs(p.y) / 13.0));
  float bulge = 0.75 * spot(p, vec2(1.0, -3.0), vec2(17.0, 9.5));
  float light = (disc + bulge) * mix(0.55, 1.5, smoothstep(0.3, 0.7, fine)) * mix(0.75, 1.25, grain);
  // Dust in front of it. The Great Rift splits the band from the Swan to the centre.
  float rift = exp(-pow((b - 1.5 - 3.0 * sin(radians(l * 1.6)) - (big - 0.5) * 16.0) / (2.3 + 2.2 * fine), 2.0)) * smoothstep(-55.0, -10.0, l) * (1.0 - smoothstep(70.0, 100.0, l));
  float lanes = smoothstep(0.52, 0.72, fbm(d * vec3(1.3, 2.6, 1.3) + 0.11)) * exp(-pow(b / 9.0, 2.0));
  float sack = spot(vec2(l, b), vec2(-58.0, -0.8), vec2(3.2, 2.2)); // the Coalsack, beside the Southern Cross
  float dust = clamp(rift * 1.25 * smoothstep(0.25, 0.6, fine + 0.2) + lanes * 0.75 + sack, 0.0, 1.0);
  vec3 c = mix(vec3(0.86, 0.94, 1.1), vec3(1.12, 0.97, 0.8), clamp(bulge * 1.4 + 0.25, 0.0, 1.0)) * light * (1.0 - 0.86 * dust);
  c = mix(c, c * vec3(1.12, 0.93, 0.82), dust);
  // The two Clouds of Magellan.
  float lmc = spot(vec2(l, b), vec2(-79.5, -32.9), vec2(3.6, 2.5)), smc = spot(vec2(l, b), vec2(-57.2, -44.3), vec2(1.9, 1.5));
  c += vec3(0.95, 0.98, 1.05) * (lmc * 0.55 + smc * 0.4) * mix(0.5, 1.4, grain);
  c *= smoothstep(${BAND.toFixed(1)}, ${(BAND - 8).toFixed(1)}, abs(b));
  gl_FragColor = vec4(sqrt(clamp(c * 0.6, 0.0, 1.0)), 1.0);
}
`;

/** Needs the uniforms of `NightSky`. */
export const MILKY_WAY_GLSL = /* glsl */ `
uniform sampler2D uMilky;
uniform mat3 uGalaxy;
vec3 milkyWay(vec3 d) {
  vec3 g = uGalaxy * d;
  float b = asin(clamp(g.z, -1.0, 1.0)) * ${(180 / Math.PI / (BAND * 2)).toFixed(5)} + 0.5;
  if (b <= 0.0 || b >= 1.0) return vec3(0.0);
  vec2 uv = vec2(atan(g.y, g.x) / 6.2831853 + 0.5, b);
  vec3 c = textureLod(uMilky, uv, 0.0).rgb;
  return c * c * 0.0085 * smoothstep(0.0, 0.3, d.y);
}
`;

const STAR_VERT = /* glsl */ `
${ATMOSPHERE_GLSL}
attribute vec4 star; // direction on the sky, magnitude
attribute float heat;
uniform mat3 uSphere;
uniform vec3 uMoonDir;
uniform float uTime, uDark, uPixels;
varying vec3 vC;
void main() {
  vec3 d = uSphere * star.xyz;
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vC = vec3(0.0); gl_PointSize = 1.0;
  if (d.y < 0.01 || dot(d, uMoonDir) > 0.99997) return;
  float air = 1.0 / (d.y + 0.15 * pow(3.885 + degrees(asin(d.y)), -1.253));
  // Eyes see faint stars better than their light says, so the range is narrower than the real one.
  float light = 0.5 * pow(10.0, -0.3 * star.w) * exp(-0.13 * (air - 1.0)) * pow(textureLod(uSkyB, d, 0.0).a, 1.5) * uDark;
  float id = star.x * 917.0 + star.y * 631.0;
  light *= 1.0 + min(0.09 * air, 0.45) * sin(uTime * (7.0 + 5.0 * fract(id)) + id) * sin(uTime * (3.1 + 2.0 * fract(id * 1.7)) + id * 2.0);
  // From orange through white to blue.
  vec3 c = mix(vec3(1.0, 0.72, 0.45), vec3(1.0, 0.96, 0.9), smoothstep(3000.0, 6000.0, heat));
  c = mix(c, vec3(0.7, 0.83, 1.0), smoothstep(6500.0, 12500.0, heat));
  // Low in the sky the air takes the blue.
  c *= exp(-vec3(0.0, 0.035, 0.09) * (air - 1.0));
  float size = uPixels * (1.0 + 0.32 * max(2.0 - star.w, 0.0)), px = max(size, 1.6);
  vC = c * light * size / px;
  gl_PointSize = px * 2.0;
  vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * d, 1.0);
  gl_Position = p.xyww;
}
`;
const STAR_FRAG = /* glsl */ `
varying vec3 vC;
void main() {
  vec2 q = gl_PointCoord * 2.0 - 1.0;
  gl_FragColor = vec4(vC * max(exp(-dot(q, q) * 4.5) - 0.011, 0.0), 1.0);
  #ifdef TONE_MAPPING
    gl_FragColor.rgb *= 0.5; // here stars are added to a finished picture, where the same light looks brighter
  #endif
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor.a = 0.0; // it adds light, and the mirror must still know that this is the sky
}
`;

/**
 * The real stars, down to those that a good eye sees far from any town, and the Milky Way. Both turn with the hour and stand right
 * for the latitude. The dome draws the Milky Way. The mirror gets its own copy, as it does not draw the dome.
 */
export class NightSky {
  readonly group = new THREE.Group();
  readonly uniforms: Record<string, THREE.IUniform>;
  private sphere = new THREE.Matrix3(); private galaxy = new THREE.Matrix3();
  private dark = { value: 0 }; private moon = { value: new THREE.Vector3() };

  constructor(renderer: THREE.WebGLRenderer, noise: THREE.Texture) {
    const picture = new THREE.WebGLRenderTarget(2048, 640, { depthBuffer: false });
    picture.texture.wrapS = THREE.RepeatWrapping;
    const paint = new FullscreenPass(PAINT, { uNoise: { value: noise } });
    paint.render(renderer, picture); paint.material.dispose();
    const map = new THREE.Texture();
    this.uniforms = { uMilky: { value: picture.texture }, uGalaxy: { value: this.galaxy }, uMoonMap: { value: map }, uDark: this.dark };

    const add = { transparent: true, depthWrite: false, depthFunc: THREE.LessEqualDepth, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor } as const;
    const band = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 12), new THREE.ShaderMaterial({
      uniforms: { ...ATMOSPHERE_UNIFORMS, ...this.uniforms }, side: THREE.BackSide, ...add,
      vertexShader: 'varying vec3 vD; void main() { vD = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0); gl_Position = p.xyww; }',
      fragmentShader: `${ATMOSPHERE_GLSL}${MILKY_WAY_GLSL} varying vec3 vD; uniform float uDark; void main() { vec3 d = normalize(vD); gl_FragColor = vec4(d.y > 0.0 ? milkyWay(d) * uDark * skyLod(d, 0.0).a : vec3(0.0), 0.0); }`,
    }));
    band.frustumCulled = false; band.renderOrder = 1001; band.layers.set(LAYER_REFLECT);
    this.group.add(band);
    this.group.visible = false;
    void this.load(map, add).catch((e: unknown) => console.warn('No stars tonight', e));
  }

  private async load(map: THREE.Texture, add: THREE.ShaderMaterialParameters) {
    void new THREE.ImageLoader().loadAsync(assetUrl('sky/moon.webp')).then((img) => { map.image = img; map.generateMipmaps = true; map.minFilter = THREE.LinearMipmapLinearFilter; map.needsUpdate = true; });
    const raw = new DataView(await (await fetch(assetUrl('sky/stars.bin'))).arrayBuffer()), n = raw.byteLength / 8, star = new Float32Array(n * 4), heat = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      for (let c = 0; c < 3; c++) star[i * 4 + c] = raw.getInt16(i * 8 + c * 2, true) / 32767;
      star[i * 4 + 3] = raw.getUint8(i * 8 + 6) / 28 - 2; heat[i] = raw.getUint8(i * 8 + 7) * 80 + 2000;
    }
    const g = new THREE.BufferGeometry(), pixels = { value: 1.5 };
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); // three counts the points with it
    g.setAttribute('star', new THREE.BufferAttribute(star, 4)); g.setAttribute('heat', new THREE.BufferAttribute(heat, 1));
    const points = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: { ...ATMOSPHERE_UNIFORMS, uSphere: { value: this.sphere }, uMoonDir: this.moon, uTime: G.uTime, uDark: this.dark, uPixels: pixels },
      vertexShader: STAR_VERT, fragmentShader: STAR_FRAG, ...add,
    }));
    points.frustumCulled = false; points.renderOrder = 1002; points.layers.enable(LAYER_REFLECT);
    const size = new THREE.Vector2();
    points.onBeforeRender = (r, _s, camera) => {
      // A star is as wide as a sharp eye blurs it, whatever the picture holds.
      const t = r.getRenderTarget(), vp = (camera as unknown as { viewport?: THREE.Vector4 }).viewport, h = vp?.w || t?.height || r.getDrawingBufferSize(size).y;
      pixels.value = Math.max(0.0016 * 0.5 * h * camera.projectionMatrix.elements[5], 0.4);
      (points.material as THREE.ShaderMaterial).uniformsNeedUpdate = true;
    };
    this.group.add(points);
  }

  turn(m: [Vec, Vec, Vec]) {
    this.sphere.set(...m[0], ...m[1], ...m[2]);
    // Rows: the axes of the galaxy on the sky. The first points to its centre, the last to its pole.
    this.galaxy.set(-0.0548756, -0.8734371, -0.4838350, 0.4941094, -0.4448296, 0.7469822, -0.8676661, -0.1980764, 0.4559838).multiply(this.sphere.clone().transpose());
  }
  show(dark: number, moon: THREE.Vector3) { this.dark.value = dark; this.moon.value.copy(moon); this.group.visible = dark > 0; }
}
