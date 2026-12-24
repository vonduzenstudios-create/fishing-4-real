import * as THREE from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { loadModel } from './assets';
import { surface } from './surface';

/** Finger bend in radians for the three joints of each finger. */
export interface Pose { fingers: [number, number, number]; thumb: [number, number, number]; spread?: number }
// The model at rest already holds a thick stick, so these are small corrections.
export const FIST: Pose = { fingers: [0.12, 0.25, 0.2], thumb: [0, 0.15, 0.2] };
export const RELAXED: Pose = { fingers: [-0.1, -0.15, -0.1], thumb: [0, 0, 0] };

const FINGERS = ['index', 'middle', 'ring', 'pinky'];

/** A hand with a sleeve. Uses the WebXR generic hand (MIT), whose joints have -z towards the fingertip and +y out of the back. */
export class Hand {
  readonly group = new THREE.Group();
  private rest = new Map<string, { p: THREE.Vector3; q: THREE.Quaternion }>();
  private bones = new Map<string, THREE.Object3D>();
  private sleeve: THREE.Mesh; private cuff: THREE.Mesh;
  static async load(side: 'left' | 'right') {
    return new Hand(clone(await loadModel(`hand-${side}`)) as THREE.Group);
  }
  private constructor(model: THREE.Group) {
    const skin = surface(new THREE.MeshPhysicalMaterial({ color: '#b77f62', roughness: 0.52, sheen: 0.4, sheenColor: new THREE.Color('#e0957a'), sheenRoughness: 0.5 }), { shore: false, key: 'skin' });
    model.traverse((o) => {
      const m = o as THREE.SkinnedMesh;
      if (m.isMesh) { m.material = skin; m.frustumCulled = false; m.castShadow = m.receiveShadow = true; }
      this.bones.set(o.name, o); this.rest.set(o.name, { p: o.position.clone(), q: o.quaternion.clone() });
    });
    this.group.add(model);
    const sleeve = new THREE.Mesh(
      new THREE.LatheGeometry([[0.030, 0.035], [0.034, 0.03], [0.035, 0.0], [0.034, -0.012], [0.037, -0.02], [0.043, -0.09], [0.047, -0.2], [0.052, -0.42]].map(([r, y]) => new THREE.Vector2(r, y)), 28),
      surface(new THREE.MeshStandardMaterial({ color: '#39443a', roughness: 0.92, side: THREE.DoubleSide }), {
        shore: false, key: 'sleeve',
        fragment: 'float wv = sin(vWP.x * 2600.0) * sin(vWP.y * 2600.0 + vWP.z * 2600.0); diffuseColor.rgb *= 0.9 + 0.1 * wv + 0.25 * (texture2D(uNoise2, vWP.xz * 3.0 + vWP.y).r - 0.5);',
      }));
    sleeve.scale.set(0.88, 1, 0.76);
    this.sleeve = sleeve;
    sleeve.castShadow = sleeve.receiveShadow = true;
    // Closes the gap where the hand bends against the arm.
    this.cuff = new THREE.Mesh(new THREE.SphereGeometry(0.034, 18, 12), sleeve.material); this.cuff.castShadow = true;
    this.group.add(sleeve, this.cuff);
  }
  /** Point the forearm at an elbow, given in world space. */
  aim(elbow: THREE.Vector3) {
    const wrist = this.bones.get('wrist');
    if (!wrist) return;
    const back = this.group.worldToLocal(elbow.clone()).sub(wrist.position).normalize();
    this.sleeve.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), back);
    this.cuff.position.copy(wrist.position).addScaledVector(back, 0.012);
    // The arm reaches back to the elbow, wherever that is.
    this.sleeve.scale.y = Math.max(1, this.group.worldToLocal(elbow.clone()).distanceTo(wrist.position) / 0.38);
    this.sleeve.position.copy(wrist.position).addScaledVector(back, 0.022);
  }
  pose(p: Pose) {
    // The joints of the generic hand are siblings, as WebXR reports them. Chain them here, so that a bent knuckle carries the whole finger.
    const X = new THREE.Vector3(1, 0, 0), one = new THREE.Vector3(1, 1, 1);
    const chain = (names: string[], bends: number[]) => {
      const carry = new THREE.Matrix4();
      names.forEach((n, i) => {
        const b = this.bones.get(n), r = this.rest.get(n);
        if (!b || !r) return;
        const m = carry.clone().multiply(new THREE.Matrix4().compose(r.p, r.q, one)).multiply(new THREE.Matrix4().makeRotationAxis(X, -(bends[i] ?? 0)));
        m.decompose(b.position, b.quaternion, new THREE.Vector3());
        carry.copy(m).multiply(new THREE.Matrix4().compose(r.p, r.q, one).invert());
      });
    };
    for (const f of FINGERS) chain(['metacarpal', 'phalanx-proximal', 'phalanx-intermediate', 'phalanx-distal', 'tip'].map((j) => `${f}-finger-${j}`), [0, ...p.fingers]);
    chain(['thumb-metacarpal', 'thumb-phalanx-proximal', 'thumb-phalanx-distal', 'thumb-tip'], p.thumb);
  }
}
