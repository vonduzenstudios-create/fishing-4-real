import * as THREE from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { loadModel } from './assets';
import { LAYER_REFLECT } from './globals';
import { Bar, grasp, Skeleton, type Pose, type Side } from './grip';
import { paintHand, smoother, type HandSkin } from './handSkin';
import { clamp, smoothstep } from '../core/math';
import { surface } from './surface';

export type { Pose };

/** Where a held stick runs, in the plane across the hand. */
export const STICK = new THREE.Vector3(-0.002, -0.02, 0);
/** The painted hand of each side. */
const kits = new Map<Side, { geometry: THREE.BufferGeometry } & HandSkin>();
/** How a hand closes around a rod, worked out once per side. */
const fists = new Map<Side, Pose>();
export const RELAXED: Pose = { fingers: [[0.12, 0.2, 0.15], [0.2, 0.28, 0.2], [0.26, 0.34, 0.24], [0.32, 0.4, 0.28]], thumb: [0, 0.05, 0.1] };

/** Light that goes into skin comes out red a little further on, so the edge of the shadow is warm. */
const SOFT = `{
  float s = dot(normal, (viewMatrix * vec4(uSunDir, 0.0)).xyz);
  outgoingLight += diffuseColor.rgb * uSunColor * vec3(0.03, 0.006, 0.003) * smoothstep(-0.45, 0.05, s) * (1.0 - smoothstep(0.05, 0.6, s));
}`;
/** Lengths of the arm in metres, and how far a wrist bends with ease. */
const FORE = 0.27, UPPER = 0.31, WRIST = 0.95, STRAIGHT = new THREE.Vector3(0, 1, 0), DOWN = new THREE.Vector3(0, -1, 0);
// A plain weave, which fades out before it gets finer than a pixel.
const CLOTH = `{
  float a = atan(vCloth.x, vCloth.z), px = fwidth(vCloth.y) * 1900.0;
  float weave = sin(a * 150.0) * sin(vCloth.y * 5200.0) * (1.0 - smoothstep(0.5, 1.6, px * 2.7));
  float worn = texture2D(uNoise2, vec2(a * 0.32, vCloth.y * 2.3)).r - 0.5, hem = smoothstep(0.0009, 0.0, abs(vCloth.y - 0.017)) + smoothstep(0.0009, 0.0, abs(vCloth.y - 0.0145));
  diffuseColor.rgb *= 0.92 + 0.13 * weave + 0.45 * worn - 0.35 * min(hem, 1.0);
}`;

/** The sleeve of a shirt around y, with a hem at the wrist and folds that gather towards it. */
function sleeveShape() {
  const g = new THREE.LatheGeometry([[0.027, 0.024], [0.0305, 0.026], [0.0318, 0.024], [0.032, 0.014], [0.0312, 0.011], [0.033, 0.0], [0.0345, -0.02], [0.036, -0.045], [0.038, -0.07], [0.0395, -0.1], [0.042, -0.14], [0.045, -0.2], [0.0485, -0.3], [0.0492, -0.42]].map(([r, y]) => new THREE.Vector2(r, y)), 40), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(x, z), k = 1 + 0.05 * Math.sin(y * 210 + 2.2 * Math.sin(a * 2 + 1)) * smoothstep(0.012, -0.02, y) * smoothstep(-0.26, -0.03, y) + 0.018 * Math.sin(a * 5 + y * 60);
    p.setXYZ(i, x * k, y, z * k);
  }
  g.computeVertexNormals();
  return g;
}

/** A hand with a sleeve. Uses the WebXR generic hand (MIT), whose joints have -z towards the fingertip and +y out of the back. */
export class Hand {
  readonly group = new THREE.Group();
  readonly bones: Skeleton;
  private joints = new Map<string, THREE.Object3D>();
  private sleeve: THREE.Mesh; private cuff: THREE.Mesh; private elbow: THREE.Mesh; private upper: THREE.Mesh;
  static async load(side: Side, renderer: THREE.WebGLRenderer) {
    return new Hand(clone(await loadModel(`hand-${side}`)) as THREE.Group, side, renderer);
  }
  private constructor(model: THREE.Group, readonly side: Side, renderer: THREE.WebGLRenderer) {
    const rest = new Map<string, { p: THREE.Vector3; q: THREE.Quaternion }>();
    let mesh: THREE.SkinnedMesh | null = null;
    model.traverse((o) => {
      const m = o as THREE.SkinnedMesh;
      if (m.isMesh) { mesh = m; m.frustumCulled = false; m.castShadow = m.receiveShadow = true; }
      this.joints.set(o.name, o); rest.set(o.name, { p: o.position.clone(), q: o.quaternion.clone() });
    });
    this.bones = new Skeleton(side, rest);
    let k = kits.get(side);
    if (!k) { const geometry = smoother(mesh!.geometry); kits.set(side, (k = { geometry, ...paintHand(renderer, geometry, this.bones) })); }
    const { map, relief } = k;
    mesh!.geometry = k.geometry;
    mesh!.material = surface(new THREE.MeshPhysicalMaterial({ map, bumpMap: relief, bumpScale: 1.6, roughnessMap: relief, roughness: 1, sheen: 0.25, sheenColor: new THREE.Color('#d98a6e'), sheenRoughness: 0.5, specularIntensity: 0.75 }), { shore: false, key: 'skin', final: SOFT });
    this.group.add(model);
    const cloth = surface(new THREE.MeshStandardMaterial({ color: '#39443a', roughness: 0.92, side: THREE.DoubleSide }), {
      shore: false, key: 'sleeve', vertexPars: 'varying vec3 vCloth;', vertex: 'vCloth = position;', fragmentPars: 'varying vec3 vCloth;', fragment: CLOTH,
    });
    const sleeve = new THREE.Mesh(sleeveShape(), cloth);
    this.sleeve = sleeve;
    sleeve.castShadow = sleeve.receiveShadow = true;
    // Closes the gap where the hand bends against the arm.
    this.cuff = new THREE.Mesh(new THREE.SphereGeometry(0.0305, 24, 16), cloth); this.cuff.castShadow = true;
    // The elbow and the upper arm go on where the sleeve ends, so that the cloth runs through.
    this.elbow = new THREE.Mesh(new THREE.SphereGeometry(0.0496, 32, 20).translate(0, -0.42, 0), cloth);
    this.upper = new THREE.Mesh(new THREE.CylinderGeometry(0.0494, 0.058, UPPER, 28, 6).translate(0, -0.42 - UPPER / 2, 0), cloth);
    for (const m of [this.elbow, this.upper]) m.castShadow = m.receiveShadow = true;
    this.group.add(sleeve, this.cuff, this.elbow, this.upper);
    this.group.traverse((o) => o.layers.enable(LAYER_REFLECT));
  }
  /** Run the arm from the shoulder to the hand, both in world space. `out` is where the elbow wants to go: down and outwards. */
  arm(shoulder: THREE.Vector3, out: THREE.Vector3) {
    const wrist = this.joints.get('wrist')!, s = this.group.worldToLocal(shoulder.clone()), w = wrist.position.clone(), line = s.clone().sub(w), far = line.length();
    // Someone who reaches further than their arm is long leans forward, so the arm may stretch.
    const k = Math.max(1, far / ((FORE + UPPER) * 0.985)), fore = FORE * k, upper = UPPER * k;
    line.multiplyScalar(1 / far);
    const along = clamp((far * far + fore * fore - upper * upper) / (2 * far), -fore, fore), off = Math.sqrt(Math.max(0, fore * fore - along * along));
    const hint = out.clone().transformDirection(this.group.matrixWorld.clone().invert()); hint.addScaledVector(line, -hint.dot(line)).normalize();
    // The elbow swings around the line from the shoulder to the hand, to where the wrist is bent least.
    let best = Infinity; const elbow = new THREE.Vector3(), e = new THREE.Vector3();
    for (let i = -6; i <= 6; i++) {
      const a = i * 0.2; e.copy(hint).applyAxisAngle(line, a).multiplyScalar(off).addScaledVector(line, along);
      const bent = Math.max(0, e.angleTo(STRAIGHT) - WRIST), cost = a * a * 0.12 + bent * bent * 4;
      if (cost < best) { best = cost; elbow.copy(e); }
    }
    const bend = elbow.angleTo(STRAIGHT), back = elbow.clone().normalize();
    // Past its limit the wrist gives in, and the forearm lets go of its elbow a little.
    if (bend > WRIST + 0.25) back.copy(STRAIGHT).applyAxisAngle(e.crossVectors(STRAIGHT, elbow).normalize(), WRIST + 0.25);
    elbow.copy(back).multiplyScalar(fore).add(w);
    this.sleeve.quaternion.setFromUnitVectors(DOWN, back);
    this.sleeve.position.copy(w).addScaledVector(back, 0.022); this.sleeve.scale.y = (fore - 0.022) / 0.42;
    this.cuff.position.copy(w).addScaledVector(back, 0.012);
    this.elbow.position.copy(elbow).addScaledVector(back, -0.42); this.elbow.quaternion.copy(this.sleeve.quaternion);
    e.copy(s).sub(elbow); const long = e.length() / UPPER;
    this.upper.quaternion.setFromUnitVectors(DOWN, e.normalize()); this.upper.scale.y = long;
    this.upper.position.copy(elbow).addScaledVector(e, -0.42 * long);
  }
  private unit = new THREE.Vector3();
  pose(p: Pose) { this.bones.pose(p, (name, m) => { const o = this.joints.get(name); if (o) m.decompose(o.position, o.quaternion, this.unit); }); }
  /** Fingers around a rod or a handle, which runs along z at `STICK`. */
  fist() { this.pose(this.closed); }
  get closed(): Pose {
    let p = fists.get(this.side);
    if (!p) fists.set(this.side, (p = grasp(this.bones, new Bar(0.0135, STICK.x, STICK.y), new THREE.Matrix4(), 0.95)));
    return p;
  }
}
