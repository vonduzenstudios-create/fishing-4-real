import * as THREE from 'three';
import type { Rng } from '../../../core/math';
import { surface } from '../../../render/surface';

export interface MistOptions { count: number; /** Metres. */ size: number; rise: number; /** Seconds. */ life: number; opacity: number; /** Only in misty weather. */ river?: boolean; at(r: Rng, i: number): THREE.Vector3 }

/** Soft clouds that rise and drift: steam over hot water, spray below a fall. The graphics card moves them. */
export function mist(r: Rng, o: MistOptions) {
  const material = surface(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1, transparent: true, depthWrite: false, envMapIntensity: 1.3 }), {
    shore: false, key: `mist${o.size}/${o.rise}/${o.life}/${o.opacity}/${!!o.river}`,
    vertexPars: 'varying vec3 vPuff; varying float vAge;',
    vertex: `{
      float seed = fract(sin(dot(anchor.xz, vec2(12.9898, 78.233))) * 43758.5453);
      vAge = fract(uTime / ${(o.life).toFixed(2)} * (0.8 + 0.4 * seed) + seed * 7.0);
      vec3 to = cameraPosition - anchor; to.y *= 0.3;
      vec3 f = normalize(to), right = normalize(vec3(f.z, 0.0, -f.x)), up = cross(f, right);
      float grow = ${o.size.toFixed(2)} * (0.45 + 0.9 * vAge) * (0.8 + 0.4 * seed);
      transformed = (right * position.x + up * position.y) * grow
        + vec3(uWind.x, 0.0, uWind.y) * uWind.z * 0.16 * vAge * vAge * ${o.life.toFixed(2)}
        + vec3(sin(seed * 40.0 + uTime * 0.4), 0.0, cos(seed * 57.0 + uTime * 0.3)) * 0.25 * vAge
        + vec3(0.0, ${o.rise.toFixed(2)} * vAge, 0.0);
      vPuff = vec3(position.xy, seed);
    }`,
    normal: 'objectNormal = vec3(0.0, 1.0, 0.0);',
    fragmentPars: 'varying vec3 vPuff; varying float vAge;',
    fragment: `{
      vec2 q = vPuff.xy;
      float a = texture2D(uNoise2, q * 0.23 + vPuff.z * 9.0 + vec2(0.0, -uTime * 0.018)).r, b = texture2D(uNoise2, q * 0.61 + vPuff.z * 5.0 + vec2(uTime * 0.012, -uTime * 0.03)).g;
      float puff = smoothstep(1.0, 0.1, length(q) * (0.75 + 0.9 * a)) * smoothstep(0.22, 0.75, a * 0.6 + b * 0.55);
      float near = smoothstep(0.25, 1.3, distance(vWP, cameraPosition));
      diffuseColor.a = puff * smoothstep(0.0, 0.22, vAge) * smoothstep(1.0, 0.45, vAge) * near * ${o.opacity.toFixed(3)}${o.river ? ' * smoothstep(1.2e-4, 4e-4, uHaze.x) * smoothstep(0.0, 1.1, vWP.y) * smoothstep(1.5, 6.0, distance(vWP, cameraPosition))' : ''};
      if (diffuseColor.a < 0.004) discard;
    }`,
  });
  const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2), material, o.count);
  for (let i = 0; i < o.count; i++) mesh.setMatrixAt(i, new THREE.Matrix4().setPosition(o.at(r, i)));
  mesh.frustumCulled = false; mesh.renderOrder = 20;
  return mesh;
}
