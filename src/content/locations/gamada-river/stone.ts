import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { G } from '../../../render/globals';
import { surface } from '../../../render/surface';

/** Weathered stone and wood without pictures: the grain comes from noise in the world, and moss grows on what faces up. */
export const MOSSY = /* glsl */ `{
  vec3 q = vWP * 3.0;
  float a = texture2D(uNoise2, q.xy * 0.37 + q.z * 0.21).r, b = texture2D(uNoise2, q.zy * 1.9 + q.x * 0.6).g, c = texture2D(uNoise2, q.xz * 5.0 + q.y).a;
  diffuseColor.rgb *= 0.55 + 0.5 * a + 0.35 * b * c;
  vec3 up = inverseTransformDirection(normal, viewMatrix);
  float moss = smoothstep(0.35, 0.75, up.y * 0.7 + a * 0.55) * smoothstep(0.3, 0.6, b + 0.2);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.075, 0.095, 0.022) * (0.6 + c), moss * MOSS);
  roughnessFactor = mix(roughnessFactor, 1.0, moss);
}`;
export function weathered(color: string, moss: number, roughness = 0.9) {
  const text = MOSSY.replace('MOSS)', `${moss.toFixed(3)})`);
  return surface(new THREE.MeshStandardMaterial({ color, roughness }), { fragment: text, key: `weathered${moss}` });
}

/** One mesh from many simple shapes, which costs one draw call. */
export class Build {
  private parts = new Map<THREE.Material, THREE.BufferGeometry[]>();
  readonly at = new THREE.Object3D();
  add(material: THREE.Material, geometry: THREE.BufferGeometry, x: number, y: number, z: number, turn: [x: number, y: number, z: number] = [0, 0, 0]) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(...turn)), new THREE.Vector3(1, 1, 1)));
    this.parts.set(material, [...(this.parts.get(material) ?? []), g]);
    return this;
  }
  /** A round or square bar between two points. */
  bar(material: THREE.Material, a: THREE.Vector3Like, b: THREE.Vector3Like, radius: number, sides = 8, end = radius) {
    const p = new THREE.Vector3().copy(a), d = new THREE.Vector3().copy(b).sub(p), l = d.length(), g = new THREE.CylinderGeometry(end, radius, l, sides).toNonIndexed();
    if (sides <= 6) g.computeVertexNormals();
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())).translate(p.x + d.x * l / 2, p.y + d.y * l / 2, p.z + d.z * l / 2);
    this.parts.set(material, [...(this.parts.get(material) ?? []), g]);
    return this;
  }
  finish(shadow = true) {
    const group = new THREE.Group();
    for (const [m, list] of this.parts) {
      const mesh = new THREE.Mesh(mergeGeometries(list), m);
      mesh.castShadow = shadow; mesh.receiveShadow = true;
      mesh.layers.enable(4); // seen in the mirror of the water
      group.add(mesh);
    }
    return group;
  }
}

/** Paper in front of a flame. It lights up when the sun goes down. */
export const lampPaper = () => surface(new THREE.MeshStandardMaterial({ color: '#a8977a', emissive: '#ff9238', emissiveIntensity: 1.4, roughness: 0.9 }), {
  shore: false, key: 'lamp', uniforms: { uSun: G.sun }, fragmentPars: 'uniform vec3 uSun;', fragment: 'totalEmissiveRadiance *= smoothstep(0.1, -0.1, uSun.y) * (0.92 + 0.08 * sin(uTime * 9.0 + vWP.x) * sin(uTime * 5.3));',
});
