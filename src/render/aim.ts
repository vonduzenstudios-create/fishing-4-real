import * as THREE from 'three';

/** A ring on the water, or on the ground, where the cast will come down. It lies in the world, and turns gold for a clean cast. */
export class AimRing {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private shown = 0;
  constructor() {
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uShow: { value: 0 }, uClean: { value: 0 }, uLight: { value: 1 } }, transparent: true, depthWrite: false, depthTest: false,
      vertexShader: 'varying vec2 vP; void main() { vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec2 vP; uniform float uTime, uShow, uClean, uLight;
        float ring(float r, float at, float w) { float f = fwidth(r); return 1.0 - smoothstep(w, w + f * 1.5, abs(r - at)); }
        void main() { float r = length(vP), run = fract(uTime * 0.9);
          float a = ring(r, 0.86, 0.035) + ring(r, 0.86 * run, 0.015) * (1.0 - run) * 0.7 + (1.0 - smoothstep(0.04, 0.09, r)) * 0.9;
          gl_FragColor = vec4(mix(vec3(1.0), vec3(1.0, 0.72, 0.2), uClean) * uLight, clamp(a, 0.0, 1.0) * uShow * 0.85);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    this.mesh.renderOrder = 960; this.mesh.visible = false; this.mesh.frustumCulled = false;
  }
  /** `at` is null when nobody is casting. */
  update(dt: number, at: THREE.Vector3 | null, eye: THREE.Vector3, clean: boolean, exposure: number, time: number) {
    this.shown = THREE.MathUtils.clamp(this.shown + (at ? dt * 6 : -dt * 4), 0, 1);
    this.mesh.visible = this.shown > 0.01;
    if (!this.mesh.visible) return;
    const u = this.mesh.material.uniforms;
    u.uTime.value = time; u.uShow.value = this.shown; u.uLight.value = 0.9 / Math.max(exposure, 1e-3);
    if (!at) return;
    u.uClean.value = clean ? 1 : 0;
    // Seen flat over the water a ring closes to a line, so far ones are larger.
    this.mesh.position.copy(at).setY(at.y + 0.03); this.mesh.scale.setScalar(Math.max(0.55, at.distanceTo(eye) * 0.055));
  }
}
