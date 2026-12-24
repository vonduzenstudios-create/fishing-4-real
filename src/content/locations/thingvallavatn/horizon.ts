import * as THREE from 'three';
import { assetUrl } from '../../../render/assets';
import { LAYER_REFLECT } from '../../../render/globals';
import { surface } from '../../../render/surface';
import type { BuildContext } from '../../types';

/** Degrees that tools/build_thingvellir.py looked along, and how far. */
const AZ0 = -45, AZ1 = 135, REACH = 62000, INNER = 11700;
/** The far mountains stand closer than they are, at the same size in the eye, so that they fit in front of the sky. */
const SQUEEZE = 0.12;
const EARTH = 6371000 / 0.87; // light bends a little around the earth

/**
 * The land beyond the backdrop: Botnssulur, the shield volcano Skjaldbreidur and the ice cap of Langjokull, 60 km away. The
 * haze is worked out for the real distance.
 */
export async function buildHorizon({ scene, density }: BuildContext) {
  const buf = await fetch(assetUrl('locations/thingvallavatn/horizon.bin')).then((r) => r.arrayBuffer());
  const [na, nr] = new Uint16Array(buf, 0, 2), count = na * nr, skip = density < 0.5 ? 3 : 1; // of its 1200 slices
  const high = new Uint16Array(buf, 4, count), slope = new Int8Array(buf, 4 + count * 2, count * 2), paint = new Uint8Array(buf, 4 + count * 4, count * 3);
  const pos = new Float32Array(count * 3), nor = new Float32Array(count * 3), col = new Float32Array(count * 3), more = new Float32Array(count), idx: number[] = [], n = new THREE.Vector3();
  for (let i = 0; i < na; i++) {
    const a = ((AZ0 + ((AZ1 - AZ0) * i) / (na - 1)) * Math.PI) / 180, sx = Math.sin(a), sz = -Math.cos(a), start = INNER / Math.max(Math.abs(sx), Math.abs(sz));
    for (let j = 0; j < nr; j++) {
      const k = i * nr + j, real = start + (REACH - start) * (j / (nr - 1)) ** 1.35, near = start + (real - start) * SQUEEZE;
      // The first row goes down behind the edge of the backdrop.
      const y = ((high[k] - 100 - (real * real) / (2 * EARTH)) * near) / real - (j ? 0 : 60);
      pos.set([sx * near, y, sz * near], k * 3); more[k] = real - near;
      n.set(slope[k * 2] / 80, 1, slope[k * 2 + 1] / -80); n.x *= 1.3; n.z *= 1.3; n.normalize().toArray(nor, k * 3);
      // The picture holds reflectance, up to 0.355. What is brighter than that is ice and snow.
      const white = Math.min(paint[k * 3], paint[k * 3 + 1], paint[k * 3 + 2]) > 235 ? 2.1 : 1;
      for (let c = 0; c < 3; c++) col[k * 3 + c] = (paint[k * 3 + c] / 255) * 0.36 * white;
      if (i % skip === 0 && i < na - 1 && j < nr - 1) idx.push(k, k + nr * skip, k + 1, k + 1, k + nr * skip, k + nr * skip + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  for (const [name, data, size] of [['position', pos, 3], ['normal', nor, 3], ['color', col, 3], ['more', more, 1]] as const) g.setAttribute(name, new THREE.BufferAttribute(data, size));
  g.setIndex(idx);
  const m = new THREE.Mesh(g, surface(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide }), {
    key: 'horizon', shore: false, vertexPars: 'attribute float more; varying float vMore;', vertex: 'vMore = more;', fragmentPars: 'varying float vMore;',
    final: 'outgoingLight = aerial(outgoingLight, cameraPosition + normalize(vWP - cameraPosition) * vMore, cameraPosition);',
  }));
  m.layers.enable(LAYER_REFLECT); m.renderOrder = 9; m.frustumCulled = false;
  scene.add(m);
}
