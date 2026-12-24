import * as THREE from 'three';

/** Ground height and water flow near the player, as one texture for shaders and as fast lookups for the simulation. */
export class Field {
  readonly texture: THREE.DataTexture;
  readonly n = 512;
  private data: Float32Array;
  constructor(readonly extent: number, height: (x: number, z: number) => number, flow: (x: number, z: number) => [number, number]) {
    const n = this.n;
    this.data = new Float32Array(n * n * 4);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const x = ((i + 0.5) / n - 0.5) * extent, z = ((j + 0.5) / n - 0.5) * extent, k = (j * n + i) * 4;
      const f = flow(x, z);
      this.data[k] = f[0]; this.data[k + 1] = f[1]; this.data[k + 2] = height(x, z); this.data[k + 3] = 1;
    }
    const half = new Uint16Array(this.data.length);
    for (let i = 0; i < half.length; i++) half[i] = THREE.DataUtils.toHalfFloat(Math.max(-200, Math.min(2000, this.data[i])));
    this.texture = new THREE.DataTexture(half, n, n, THREE.RGBAFormat, THREE.HalfFloatType);
    this.texture.minFilter = this.texture.magFilter = THREE.LinearFilter;
    this.texture.needsUpdate = true;
  }
  private sample(x: number, z: number, c: number) {
    const n = this.n;
    const u = Math.min(n - 1.001, Math.max(0, (x / this.extent + 0.5) * n - 0.5)), v = Math.min(n - 1.001, Math.max(0, (z / this.extent + 0.5) * n - 0.5));
    const i = Math.floor(u), j = Math.floor(v), fx = u - i, fy = v - j, d = this.data, k = (j * n + i) * 4 + c;
    return (d[k] * (1 - fx) + d[k + 4] * fx) * (1 - fy) + (d[k + n * 4] * (1 - fx) + d[k + n * 4 + 4] * fx) * fy;
  }
  ground(x: number, z: number) { return this.sample(x, z, 2); }
  flow(x: number, z: number, out: THREE.Vector3) { return out.set(this.sample(x, z, 0), 0, this.sample(x, z, 1)); }
}
