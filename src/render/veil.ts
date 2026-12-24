import * as THREE from 'three';

/**
 * A dark layer over the whole view of a headset: the edge that closes in while the player glides, and the fade to black
 * between places. It is drawn by direction, infinitely far away, so both eyes see it as one.
 */
export class Veil {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  /** 0 = open, 1 = black. */
  black = 0;
  /** 0 = open, 1 = only the middle of the view is left. */
  edge = 0;
  constructor() {
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), new THREE.ShaderMaterial({
      uniforms: { uBlack: { value: 0 }, uEdge: { value: 0 } },
      vertexShader: `varying vec3 vDir; void main() { vDir = position; vec4 p = projectionMatrix * vec4(position, 1.0); gl_Position = vec4(p.xy, 0.0, p.w); }`,
      fragmentShader: `uniform float uBlack, uEdge; varying vec3 vDir;
        void main() { float a = max(uBlack, uEdge * 0.92 * smoothstep(0.58, 0.92, acos(clamp(-normalize(vDir).z, -1.0, 1.0)))); if (a < 0.003) discard; gl_FragColor = vec4(0.0, 0.0, 0.0, a); }`,
      transparent: true, depthTest: false, depthWrite: false, side: THREE.BackSide,
    }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 1900; this.mesh.visible = false; // over the world, under the menu
  }
  update() {
    const u = this.mesh.material.uniforms;
    u.uBlack.value = this.black; u.uEdge.value = this.edge;
    this.mesh.visible = this.black > 0.003 || this.edge > 0.003;
  }
}
