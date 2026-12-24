import * as THREE from 'three';
import type { Quality } from '../core/quality';
import { ATMOSPHERE_GLSL, ATMOSPHERE_UNIFORMS, G } from './globals';

/** A block of air around the head that is filled with flakes or drops. They are fixed in the world, so each eye sees them at their real distance. */
const BOX = { snow: new THREE.Vector3(14, 8, 14), rain: new THREE.Vector3(14, 9, 14) };

const VERT = /* glsl */ `
attribute vec4 seed;
uniform vec3 uBox, uDrift, uFall;
uniform float uTime, uRainy, uPixel;
varying vec2 vQ; varying float vA; varying vec3 vW;
void main() {
  float own = 0.75 + 0.5 * seed.w;
  vec3 p = seed.xyz * uBox + uDrift * own;
  if (uRainy < 0.5) p += 0.16 * vec3(sin(uTime * (0.7 + seed.w) + seed.x * 40.0), 0.3 * sin(uTime * 1.1 + seed.y * 50.0), cos(uTime * (0.6 + seed.w) + seed.z * 40.0));
  p = mod(p - cameraPosition, uBox) - 0.5 * uBox;
  float d = length(p);
  vec3 v = p / max(d, 1e-3), up = uRainy > 0.5 ? normalize(uFall) : vec3(0.0, 1.0, 0.0);
  vec3 s = normalize(cross(up, v) + vec3(1e-5)), t = uRainy > 0.5 ? up : cross(v, s);
  float r = uRainy > 0.5 ? 0.0008 : mix(0.003, 0.0078, seed.w * seed.w), least = d * uPixel * 0.85, w = max(r, least);
  float shrink = r / w;
  vA = (uRainy > 0.5 ? 0.35 * shrink : shrink * mix(shrink, 1.0, 0.35)) * smoothstep(0.35, 1.0, d) * (1.0 - smoothstep(0.36, 0.5, max(max(abs(p.x) / uBox.x, abs(p.z) / uBox.z), abs(p.y) / uBox.y)));
  vQ = position.xy * 2.0;
  vW = cameraPosition + p + s * position.x * 2.0 * w + t * position.y * 2.0 * (uRainy > 0.5 ? length(uFall) * 0.011 : w);
  gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0);
}`;
const FRAG = /* glsl */ `
${ATMOSPHERE_GLSL}
uniform vec3 uAmbient, uLampColor; uniform vec3 uLamp; uniform float uRainy;
varying vec2 vQ; varying float vA; varying vec3 vW;
void main() {
  float r = uRainy > 0.5 ? abs(vQ.x) : length(vQ), a = vA * (1.0 - smoothstep(0.45, 1.0, r));
  if (a < 0.004) discard;
  vec3 v = normalize(vW - cameraPosition); float m = max(dot(v, uSunDir), 0.0);
  // Light goes through a flake, so it is brightest against the sun.
  vec3 sun = uSunColor * max(sign(uSunDir.y), 0.0) * (0.09 + 0.35 * pow(m, 10.0)), l = uLamp - vW;
  vec3 col = uRainy > 0.5 ? skyLod(vec3(v.x, abs(v.y) + 0.35, v.z), 3.0).rgb * 0.9 + sun * 0.5 : uAmbient * 0.85 + sun + uLampColor * 0.25 / (dot(l, l) + 0.05);
  if (uHeadColor.r > 0.0) { vec3 hl; col += headLight(vW, hl) * (uRainy > 0.5 ? 0.22 : 0.2); }
  gl_FragColor = vec4(col, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** Falling snow and rain. One draw call each, and none in dry weather. */
export class Precipitation {
  readonly group = new THREE.Group();
  private most: number;
  private kinds: { mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>; rainy: boolean; drift: THREE.Vector3 }[];
  constructor(q: Quality) {
    this.most = q.name === 'low' ? 3000 : q.name === 'medium' ? 9000 : 14000;
    this.kinds = [false, true].map((rainy) => {
      const g = new THREE.InstancedBufferGeometry(), plane = new THREE.PlaneGeometry(1, 1), seed = new Float32Array(this.most * 4).map(() => Math.random());
      g.setAttribute('position', plane.attributes.position); g.setIndex(plane.index); g.setAttribute('seed', new THREE.InstancedBufferAttribute(seed, 4));
      const drift = new THREE.Vector3(), mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
        uniforms: { ...ATMOSPHERE_UNIFORMS, uTime: G.uTime, uAmbient: G.uAmbient, uLamp: G.uLamp, uLampColor: G.uLampColor, uBox: { value: rainy ? BOX.rain : BOX.snow }, uDrift: { value: drift }, uFall: { value: new THREE.Vector3() }, uRainy: { value: rainy ? 1 : 0 }, uPixel: { value: 0.001 } },
        vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      }));
      mesh.frustumCulled = false; mesh.renderOrder = 1100; mesh.visible = false; // after the sky
      this.group.add(mesh);
      return { mesh, rainy, drift };
    });
  }
  /** `pixel` is the size of a pixel at one metre. */
  update(dt: number, snow: number, rain: number, pixel: number) {
    const w = G.uWind.value;
    for (const { mesh, rainy, drift } of this.kinds) {
      const amount = rainy ? rain : snow, fall = mesh.material.uniforms.uFall.value as THREE.Vector3;
      mesh.visible = amount > 0.01;
      if (!mesh.visible) continue;
      const blow = w.z * (rainy ? 0.5 : 0.75) * (1 + w.w * 0.5 * Math.sin(G.uTime.value * 0.6));
      fall.set(w.x * blow, rainy ? -7.5 : -0.95, w.y * blow);
      drift.addScaledVector(fall, dt);
      mesh.geometry.instanceCount = Math.round(this.most * Math.min(1, amount));
      mesh.material.uniforms.uPixel.value = pixel;
    }
  }
}
