import * as THREE from 'three';
import { lerp, rng } from '../core/math';

interface GrassKind { blades: number; height: number; spread: number; width: number; lean: number; root: string; tip: string; dry: string; dryShare: number; heads: number }

/** Grass is real geometry, not a picture with holes: it stays sharp, casts depth in a headset and costs no alpha test. */
const KINDS: Record<string, GrassKind> = {
  '@meadow': { blades: 34, height: 0.3, spread: 0.2, width: 0.0042, lean: 0.55, root: '#2c3a14', tip: '#7f9442', dry: '#b3a266', dryShare: 0.18, heads: 0 },
  '@sedge': { blades: 46, height: 0.62, spread: 0.15, width: 0.0046, lean: 0.75, root: '#33401a', tip: '#8a9a48', dry: '#c0a969', dryShare: 0.4, heads: 5 },
  // Coirón, the tussock grass of the Patagonian steppe: stiff, straw-coloured and leaning from the wind.
  '@coiron': { blades: 95, height: 0.52, spread: 0.1, width: 0.0034, lean: 0.95, root: '#5a4a26', tip: '#b59a58', dry: '#d8c48c', dryShare: 0.55, heads: 7 },
  '@turtle-grass': { blades: 30, height: 0.24, spread: 0.24, width: 0.0052, lean: 0.95, root: '#3a3d1e', tip: '#6d7b38', dry: '#8d8054', dryShare: 0.25, heads: 0 },
};
export const isGrass = (name: string) => name.split('#')[0] in KINDS;
/** Tufts for near, middle and far: fewer, wider and stiffer blades that cover the same ground. */
const LODS = [{ share: 1, wide: 1, seg: 4 }, { share: 0.5, wide: 1.6, seg: 2 }, { share: 0.24, wide: 2.9, seg: 1 }];
export const GRASS_LOD_RANGE = [0, 9, 20];

/** `name` may end in #1 or #2 for a simpler tuft. */
export function buildGrass(name: string) {
  const lod = LODS[Number(name.split('#')[1] ?? 0)], k = KINDS[name.split('#')[0]], r = rng(name.length * 31), pos: number[] = [], nor: number[] = [], col: number[] = [], idx: number[] = [];
  const root = new THREE.Color(k.root), tip = new THREE.Color(k.tip), dry = new THREE.Color(k.dry), c = new THREE.Color();
  const blade = (h: number, w: number, isDry: boolean, head: boolean) => {
    const a = r() * 6.283, d = Math.sqrt(r()) * k.spread, x = Math.cos(a) * d, z = Math.sin(a) * d;
    const f = a + (r() - 0.5) * 2.2, dx = Math.cos(f), dz = Math.sin(f), lean = k.lean * (0.35 + r() * 0.9) * h, twist = r() * 3.14, sx = Math.cos(twist), sz = Math.sin(twist), tone = 0.75 + r() * 0.5;
    const SEG = lod.seg, first = pos.length / 3;
    for (let i = 0; i <= SEG; i++) {
      const t = i / SEG, y = h * (t - 0.18 * t * t * (lean / h)), off = lean * t * t, ww = head && i >= SEG - 1 ? w * 1.7 : w * (1 - t ** 1.6 * 0.92);
      c.copy(root).lerp(isDry ? dry : tip, Math.min(1, t * 1.25)).multiplyScalar(tone);
      for (const s of [-1, 1]) {
        pos.push(x + dx * off + sx * ww * s, y - 0.02, z + dz * off + sz * ww * s);
        const n = new THREE.Vector3(-dx * 0.25 + sz * s * 0.35, 1, -dz * 0.25 - sx * s * 0.35).normalize();
        nor.push(n.x, n.y, n.z); col.push(c.r, c.g, c.b);
      }
      if (i) { const b = first + i * 2; idx.push(b - 2, b - 1, b, b - 1, b + 1, b); }
    }
  };
  for (let i = 0; i < k.blades * lod.share; i++) blade(k.height * lerp(0.45, 1.1, r()), k.width * lod.wide * lerp(0.7, 1.3, r()), r() < k.dryShare, false);
  for (let i = 0; i < k.heads * lod.share; i++) blade(k.height * lerp(1.05, 1.4, r()), k.width * lod.wide * 0.55, true, true);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  const group = new THREE.Group();
  group.add(new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, side: THREE.DoubleSide })));
  return group;
}
