import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp, damp, smoothstep } from '../core/math';
import { LAYER_REFLECT, LAYER_REFRACT } from './globals';
import { surface } from './surface';

/**
 * The body of the player: a shirt, chest waders and boots, which one sees when looking down, and a head with a cap, which only
 * the shadow and the reflection in the water show. A headset knows where the head is and nothing else. So the back hangs from
 * the head, the knees bend for whatever height is missing, and the feet stay where they are until they have to take a step.
 */

/** Lengths for someone 1.75 m tall: from the hips to the neck, the thigh, the shin, the ankle above the ground, half the hips. */
const SPINE = 0.53, THIGH = 0.44, SHIN = 0.41, ANKLE = 0.075, HIP = 0.093, KNEE_Y = -THIGH, FOOT_Y = -THIGH - SHIN;
/** From the eyes to the point the head turns on. */
const NECK = new THREE.Vector3(0, -0.13, 0.09);
const EYES = SPINE + THIGH + SHIN + ANKLE + 0.13, UP = new THREE.Vector3(0, 1, 0);

type Ring = [y: number, x: number, z: number, atX: number, atZ: number];
/** A tube through ellipses. `weigh` says which bones move a height: the bone, the next one, and how much of the next. */
function tube(rings: Ring[], weigh: (y: number, x: number) => [number, number, number], around = 28, steps = 4) {
  const pos: number[] = [], si: number[] = [], sw: number[] = [], idx: number[] = [], curve = (k: keyof Ring & number, t: number) => {
    const i = Math.min(rings.length - 2, Math.floor(t)), f = t - i, p = (n: number) => rings[clamp(n, 0, rings.length - 1)][k] as number, [a, b, c, d] = [p(i - 1), p(i), p(i + 1), p(i + 2)];
    return b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)));
  }, rows = (rings.length - 1) * steps;
  for (let j = 0; j <= rows; j++) {
    const t = j / steps, y = curve(0, t), rx = curve(1, t), rz = curve(2, t), cx = curve(3, t), cz = curve(4, t);
    for (let i = 0; i <= around; i++) {
      const a = (i / around) * Math.PI * 2, x = cx + Math.sin(a) * rx, z = cz + Math.cos(a) * rz, [b0, b1, w] = weigh(y, x);
      pos.push(x, y, z); si.push(b0, b1, 0, 0); sw.push(1 - w, w, 0, 0);
      if (j < rows && i < around) { const k = j * (around + 1) + i; idx.push(k, k + around + 1, k + 1, k + 1, k + around + 1, k + around + 2); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4)); g.setIndex(idx);
  g.computeVertexNormals();
  // The seam at the back exists twice and must not show.
  const n = g.attributes.normal as THREE.BufferAttribute, v = new THREE.Vector3(), u = new THREE.Vector3();
  for (let j = 0; j <= rows; j++) { const a = j * (around + 1), b = a + around; v.fromBufferAttribute(n, a).add(u.fromBufferAttribute(n, b)).normalize(); n.setXYZ(a, v.x, v.y, v.z); n.setXYZ(b, v.x, v.y, v.z); }
  return g;
}

/** Everything below the neck, standing, with the middle of the hips at the origin and the front at -z. Rings run downwards. */
function figure() {
  const parts = [tube([[SPINE + 0.021, 0.002, 0.002, 0, 0], [SPINE + 0.02, 0.058, 0.06, 0, -0.005], [SPINE - 0.02, 0.07, 0.068, 0, 0], [SPINE - 0.055, 0.125, 0.085, 0, 0.004], [SPINE - 0.1, 0.178, 0.102, 0, 0.004], [0.36, 0.188, 0.118, 0, -0.004], [0.26, 0.176, 0.126, 0, -0.01], [0.14, 0.166, 0.126, 0, -0.012], [0.04, 0.172, 0.126, 0, -0.004], [-0.05, 0.178, 0.124, 0, 0.004], [-0.11, 0.15, 0.1, 0, 0.004], [-0.14, 0.03, 0.04, 0, 0.004]],
    (y, x) => [0, x < 0 ? 1 : 4, smoothstep(0.02, -0.1, y) * 0.5 * smoothstep(0, 0.06, Math.abs(x))], 48)];
  for (const [side, bone] of [[-1, 1], [1, 4]]) {
    const x = side * HIP;
    parts.push(tube([[0.05, 0.05, 0.06, x, 0], [-0.02, 0.09, 0.108, x, 0], [-0.12, 0.096, 0.108, x, 0], [-0.28, 0.084, 0.092, x, -0.002], [KNEE_Y, 0.071, 0.076, x, -0.006], [KNEE_Y - 0.14, 0.07, 0.077, x, 0.006], [KNEE_Y - 0.28, 0.062, 0.066, x, 0.006], [FOOT_Y + 0.05, 0.062, 0.068, x, 0.002], [FOOT_Y + 0.005, 0.058, 0.066, x, 0]],
      (y) => y > KNEE_Y + 0.13 ? [0, bone, smoothstep(0.06, -0.1, y)] : [bone, bone + 1, smoothstep(KNEE_Y + 0.09, KNEE_Y - 0.09, y)]));
    // The boot is a tube along the foot, laid down.
    const slab = (y: number, wide: number, top: number): Ring => { const low = ANKLE * 1.12, r = (top + low) / 2; return [y, wide, r, 0, low - r]; }; // the sole is cut flat below
    const boot = tube([[0, 0.002, 0.002, 0, 0.03], slab(0.004, 0.028, 0.02), slab(0.03, 0.042, 0.045), slab(0.09, 0.047, 0.06), slab(0.15, 0.05, 0.022), slab(0.215, 0.053, 0), slab(0.265, 0.047, -0.016), slab(0.297, 0.028, -0.032), [0.305, 0.002, 0.002, 0, 0.055]], () => [bone + 2, 0, 0], 24);
    boot.rotateX(-Math.PI / 2); // up along the tube becomes forward, and its front becomes up
    const p = boot.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) + x, Math.max(p.getY(i), -ANKLE) + FOOT_Y, p.getZ(i) + 0.1);
    boot.computeVertexNormals(); parts.push(boot);
  }
  return mergeGeometries(parts);
}

// Which cloth it is depends on the place on the standing body: boots, waders with a belt and straps, and the shirt on top.
const CLOTHES = `{
  float a = atan(vBody.x, vBody.z), px = length(fwidth(vBody)), fine = 1.0 - smoothstep(0.0006, 0.002, px);
  float worn = texture2D(uNoise2, vBody.xy * 1.7 + vBody.z * 0.9).r - 0.5, fold = texture2D(uNoise2, vec2(vBody.x * 2.0 + vBody.z * 1.3, vBody.y * 0.9)).g - 0.5;
  float top = 0.315 + 0.03 * smoothstep(0.03, -0.1, vBody.z), wader = 1.0 - smoothstep(top - 0.0015, top + 0.0015, vBody.y), boot = 1.0 - smoothstep(${(FOOT_Y + 0.048).toFixed(3)}, ${(FOOT_Y + 0.052).toFixed(3)}, vBody.y);
  float strap = smoothstep(0.0195, 0.018, abs(abs(vBody.x) - 0.088)) * (1.0 - wader) * step(vBody.y, 0.5), belt = smoothstep(0.0205, 0.019, abs(vBody.y - 0.075));
  float hem = smoothstep(0.0016, 0.0, abs(vBody.y - top + 0.022)) + smoothstep(0.0016, 0.0, abs(abs(vBody.x) - ${HIP.toFixed(3)}) - 0.0006) * step(vBody.y, -0.12) * step(vBody.z, 0.0) * 0.5;
  vec3 shirt = diffuse * (0.92 + 0.45 * worn), cloth = vec3(0.150, 0.137, 0.098) * (0.95 + 0.5 * worn + 0.1 * sin(vBody.y * 2600.0) * sin(a * 170.0) * fine);
  vec3 web = vec3(0.022, 0.024, 0.023), leather = vec3(0.052, 0.044, 0.035) * (0.9 + 0.9 * worn);
  leather = mix(leather, vec3(0.012), 1.0 - smoothstep(${(FOOT_Y - ANKLE + 0.022).toFixed(4)}, ${(FOOT_Y - ANKLE + 0.025).toFixed(4)}, vBody.y));
  vec3 c = mix(shirt, cloth * (1.0 - 0.45 * min(hem, 1.0)), wader);
  c = mix(c, web, max(strap, belt * wader)); c = mix(c, leather, boot);
  diffuseColor.rgb = c * (1.0 + 0.35 * fold);
}`;
const CREASE = `{
  // Loose cloth hangs in soft folds that gather at the knees and the hips.
  float a = atan(normal.x, normal.z), k = exp(-pow((position.y + ${THIGH.toFixed(2)}) * 7.0, 2.0)) + exp(-pow((position.y + 0.1) * 6.0, 2.0)) + 0.6 * exp(-pow((position.y - 0.16) * 6.0, 2.0)) + 0.35;
  float up = step(${(FOOT_Y + 0.05).toFixed(3)}, position.y) * step(position.y, 0.4);
  transformed += normal * up * k * 0.0045 * sin(position.y * 74.0 + 2.4 * sin(a * 2.0 + position.x * 9.0));
  vBody = position;
}`;

function headShape() {
  const at = () => [0, 0, 0] as [number, number, number], paint = (g: THREE.BufferGeometry, c: string) => { const k = new THREE.Color(c), n = g.attributes.position.count; g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => [k.r, k.g, k.b]).flat(), 3)); g.deleteAttribute('skinIndex'); g.deleteAttribute('skinWeight'); g.deleteAttribute('uv'); return g; };
  const skull = paint(tube([[0.1, 0.002, 0.002, 0, 0.08], [0.095, 0.045, 0.05, 0, 0.08], [0.06, 0.072, 0.09, 0, 0.08], [0.0, 0.077, 0.097, 0, 0.077], [-0.05, 0.068, 0.088, 0, 0.066], [-0.09, 0.054, 0.07, 0, 0.055], [-0.115, 0.048, 0.055, 0, 0.075], [-0.17, 0.056, 0.058, 0, 0.09]], at, 24), '#b07a5c');
  const cap = paint(tube([[0.128, 0.002, 0.002, 0, 0.08], [0.122, 0.05, 0.055, 0, 0.08], [0.085, 0.08, 0.098, 0, 0.08], [0.035, 0.084, 0.104, 0, 0.078], [0.032, 0.08, 0.1, 0, 0.078]], at, 24), '#4a5038');
  const brim = paint(tube([[0.041, 0.002, 0.002, 0, -0.03], [0.041, 0.074, 0.07, 0, -0.035], [0.035, 0.074, 0.07, 0, -0.035], [0.035, 0.002, 0.002, 0, -0.03]], at, 24), '#3c422e');
  return mergeGeometries([skull, cap, brim]);
}

/** Where someone sits: the hips, both boots, the way ahead, and how far the toes point up. */
export interface Seat { hips: THREE.Vector3; boots: [THREE.Vector3, THREE.Vector3]; yaw: number; tip: number }

export class Body {
  readonly group = new THREE.Group();
  /** The way the chest faces, and where the head turns on it. */
  yaw = 0; readonly neck = new THREE.Vector3();
  private bones = Array.from({ length: 7 }, () => new THREE.Bone());
  private rest: THREE.Matrix4[]; private heads: THREE.Mesh[]; private skin: THREE.SkinnedMesh;
  private feet = [0, 1].map(() => ({ at: new THREE.Vector3(), from: new THREE.Vector3(), to: new THREE.Vector3(), yaw: 0, yaw0: 0, yaw1: 0, t: 1 }));
  /** How tall the player is, next to someone of 1.75 m. */
  private size = 1; private fresh = true;

  constructor(private ground: (x: number, z: number) => number) {
    const at = (y: number, x = 0) => new THREE.Matrix4().makeTranslation(x, y, 0);
    this.rest = [at(0), at(0, -HIP), at(KNEE_Y, -HIP), at(FOOT_Y, -HIP), at(0, HIP), at(KNEE_Y, HIP), at(FOOT_Y, HIP)];
    const cloth = surface(new THREE.MeshStandardMaterial({ color: '#39443a', roughness: 0.9 }), { shore: false, key: 'body', vertexPars: 'varying vec3 vBody;', vertex: CREASE, fragmentPars: 'varying vec3 vBody;', fragment: CLOTHES });
    const mesh = (this.skin = new THREE.SkinnedMesh(figure(), cloth));
    mesh.bindMode = THREE.DetachedBindMode; mesh.bind(new THREE.Skeleton(this.bones, this.rest.map((m) => m.clone().invert())), new THREE.Matrix4());
    for (const l of [LAYER_REFLECT, LAYER_REFRACT]) mesh.layers.enable(l);
    const shape = headShape(), mirrored = new THREE.Mesh(shape, surface(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }), { shore: false, key: 'head' }));
    mirrored.layers.set(LAYER_REFLECT);
    // Three.js casts shadows only for what the camera would draw. So this one is drawn, and leaves no trace.
    const shade = new THREE.Mesh(shape, new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false })); shade.castShadow = true;
    this.heads = [mirrored, shade];
    mesh.castShadow = mesh.receiveShadow = true;
    for (const m of [mesh, ...this.heads]) { m.frustumCulled = false; m.matrixAutoUpdate = false; this.group.add(m); }
  }

  /** The player was put somewhere. */
  reset() { this.fresh = true; }
  /** The boat under the player moved, and the boots with it. */
  carry(go: (p: THREE.Vector3) => void, turn: number) { this.yaw += turn; for (const f of this.feet) { go(f.at); go(f.from); f.yaw += turn; f.yaw0 += turn; } }
  /** Where the arm of a side begins: -1 is left. */
  shoulder(side: number, out: THREE.Vector3) { return out.set(side * 0.19, -0.12, -0.04).multiplyScalar(this.size).applyAxisAngle(UP, this.yaw).add(this.neck); }

  /** `head` is the world matrix of the point between the eyes, `feet` where the player stands, and `yaw` the way they face. */
  update(dt: number, head: THREE.Matrix4, feet: THREE.Vector3, yaw: number, tall: number, seat: Seat | null = null) {
    const turn = (a: number, b: number) => THREE.MathUtils.euclideanModulo(b - a + Math.PI, 2 * Math.PI) - Math.PI;
    if (this.fresh) { this.yaw = yaw; this.size = clamp(tall / EYES, 0.75, 1.2); }
    this.size += (clamp(tall / EYES, 0.75, 1.2) - this.size) * damp(2, dt);
    // The head turns a good way before the chest follows.
    // On a seat the hips face ahead, and only the back twists.
    if (seat) yaw = seat.yaw + clamp(turn(seat.yaw, yaw), -0.6, 0.6);
    const off = turn(this.yaw, yaw), free = 0.45;
    if (Math.abs(off) > free) this.yaw += (off - Math.sign(off) * free) * damp(10, dt);
    this.yaw += off * damp(0.8, dt);
    const k = this.size, { neck } = this, fwd = new THREE.Vector3(0, 0, -1).applyAxisAngle(UP, this.yaw), right = new THREE.Vector3(1, 0, 0).applyAxisAngle(UP, this.yaw);
    neck.copy(NECK).multiplyScalar(k).applyMatrix4(head);
    for (const m of this.heads) { m.matrix.copy(head).scale(new THREE.Vector3(k, k, k)); m.matrixWorldNeedsUpdate = true; }

    // The hips stay over the feet as far as the back reaches, and sit back when the knees bend.
    const hips = new THREE.Vector3(neck.x + (feet.x - neck.x) * 0.6, 0, neck.z + (feet.z - neck.z) * 0.6), missing = clamp((feet.y + EYES * k - 0.13 * k - neck.y) / k, 0, 0.9);
    hips.addScaledVector(fwd, -0.02 * k - missing * 0.22 * k);
    let dx = Math.hypot(hips.x - neck.x, hips.z - neck.z);
    const most = SPINE * k * 0.85; if (dx > most) { hips.x = neck.x + ((hips.x - neck.x) * most) / dx; hips.z = neck.z + ((hips.z - neck.z) * most) / dx; dx = most; }
    hips.y = Math.max(neck.y - Math.sqrt((SPINE * k) ** 2 - dx * dx), feet.y + 0.16 * k);
    if (seat) hips.copy(seat.hips);
    const put = (bone: number, at: THREE.Vector3, down: THREE.Vector3, front: THREE.Vector3, long = 1) => {
      const y = down.clone().negate().normalize(), x = new THREE.Vector3().crossVectors(front, y).normalize(), z = new THREE.Vector3().crossVectors(x, y);
      this.bones[bone].matrixWorld.makeBasis(x.multiplyScalar(k), y.multiplyScalar(k * long), z.multiplyScalar(k)).setPosition(at);
    };
    const spine = hips.clone().sub(neck);
    put(0, hips, spine, fwd, spine.length() / (SPINE * k));

    // The feet stand still, and one after the other takes a step when it is left behind.
    const [a, b] = this.feet;
    for (const [i, f] of this.feet.entries()) {
      const side = i ? 1 : -1, want = new THREE.Vector3().copy(feet).lerp(hips, 0.35).addScaledVector(right, side * (HIP + 0.035) * k).addScaledVector(fwd, (i ? 0.05 : -0.03) * k), aim = this.yaw - side * 0.16;
      want.y = feet.y + clamp(this.ground(want.x, want.z) - this.ground(feet.x, feet.z), -0.18, 0.18);
      const behind = Math.hypot(want.x - f.at.x, want.z - f.at.z);
      if (seat) { f.at.copy(seat.boots[i]); f.yaw = seat.yaw - side * 0.1; f.t = 1; }
      else if (this.fresh || behind > 0.9) { f.at.copy(want); f.yaw = aim; f.t = 1; }
      else if (f.t >= 1 && (i ? a : b).t >= 0.75 && (behind > 0.17 * k || Math.abs(turn(f.yaw, aim)) > 0.5)) { f.from.copy(f.at); f.yaw0 = f.yaw; f.t = 0; }
      if (f.t < 1) {
        f.t = Math.min(1, f.t + dt / 0.3);
        const s = smoothstep(0, 1, f.t);
        f.to.copy(want); f.at.lerpVectors(f.from, f.to, s); f.at.y += Math.sin(Math.PI * f.t) * 0.07 * k; f.yaw = f.yaw0 + turn(f.yaw0, aim) * s;
      } else if (!seat) f.at.y += (want.y - f.at.y) * damp(12, dt);
      const hip = hips.clone().addScaledVector(right, side * HIP * k), ankle = f.at.clone(), toe = new THREE.Vector3(0, 0, -1).applyAxisAngle(UP, f.yaw);
      ankle.y += ANKLE * k;
      const leg = ankle.clone().sub(hip), far = leg.length(), long = Math.max(1, far / ((THIGH + SHIN) * k * 0.999)), T = THIGH * k * long, S = SHIN * k * long;
      leg.multiplyScalar(1 / far);
      const along = clamp((far * far + T * T - S * S) / (2 * far), -T, T), out = toe.clone().multiplyScalar(0.8).add(fwd); if (seat) out.y += 1.2; out.addScaledVector(leg, -out.dot(leg)).normalize();
      const knee = hip.clone().addScaledVector(leg, along).addScaledVector(out, Math.sqrt(Math.max(0, T * T - along * along)));
      put(1 + i * 3, hip, knee.clone().sub(hip), out, long); put(2 + i * 3, knee, ankle.clone().sub(knee), out, long);
      put(3 + i * 3, ankle, seat ? new THREE.Vector3(0, -1, 0).addScaledVector(toe, -seat.tip) : new THREE.Vector3(0, -1, 0), toe);
    }
    this.fresh = false; this.skin.skeleton.update();
  }
}
