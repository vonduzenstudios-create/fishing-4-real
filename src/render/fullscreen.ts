import * as THREE from 'three';

const geometry = new THREE.BufferGeometry();
geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

export const FULLSCREEN_VERT = /* glsl */ `
varying vec2 vUv;
void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

/** A shader that fills a render target. */
export class FullscreenPass {
  readonly material: THREE.ShaderMaterial;
  private mesh: THREE.Mesh;
  constructor(fragmentShader: string, uniforms: Record<string, THREE.IUniform>, extra: Partial<THREE.ShaderMaterialParameters> = {}) {
    this.material = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false, ...extra,
    });
    this.mesh = new THREE.Mesh(geometry, this.material);
    this.mesh.frustumCulled = false;
  }
  render(renderer: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget | null, face = 0) {
    const old = renderer.getRenderTarget();
    const oldFace = renderer.getActiveCubeFace();
    const xr = renderer.xr.enabled, auto = renderer.autoClear;
    const shadows = renderer.shadowMap.needsUpdate;
    renderer.xr.enabled = false;
    renderer.autoClear = false;
    renderer.shadowMap.needsUpdate = false;
    renderer.setRenderTarget(target, face);
    renderer.render(this.mesh, camera);
    renderer.setRenderTarget(old, oldFace);
    renderer.xr.enabled = xr;
    renderer.autoClear = auto;
    renderer.shadowMap.needsUpdate = shadows;
  }
}
