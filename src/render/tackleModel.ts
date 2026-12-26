import * as THREE from 'three';
import { tackle } from '../content/registry';
import type { BaitDef, BaitKind, FloatRigDef, LureDef, ReelDef, RodDef } from '../content/types';
import type { Tether } from '../sim/tether';
import { baitModel, frogLure, popperLure, sinkerModel, softLure } from './baitModel';
import { ATMOSPHERE_GLSL, ATMOSPHERE_UNIFORMS, G as LIGHT, LAYER_REFLECT, LAYER_REFRACT } from './globals';
import { mergeStatic } from './merge';
import { surface } from './surface';
import { gape } from '../sim/rig';
import { clamp, lerp } from '../core/math';

const std = (p: THREE.MeshPhysicalMaterialParameters) => surface(new THREE.MeshPhysicalMaterial(p), { shore: true });
const SEG = 40, SIDES = 10;

/** Rod blank that bends with the real position of the tip, with guides, cork grip and a spinning reel. */
export class RodModel {
  readonly group = new THREE.Group();
  /** Frame at the reel seat: +y along the rod, +z down to the reel. */
  readonly seat = new THREE.Group();
  readonly guides: THREE.Vector3[] = [];
  readonly handle = new THREE.Group();
  readonly rotor = new THREE.Group();
  readonly spool = new THREE.Vector3();
  private blank: THREE.Mesh<THREE.BufferGeometry>;
  private rings: THREE.Group[] = [];
  private pos: Float32Array; private nor: Float32Array;
  private guideT: number[] = [];
  /** Thickness of the blank, 1 = a light rod. */
  private thick = 1;
  /** Size of the reel, 1 = a 2500. */
  private reach = 1;
  /** The side of the handle: 1 = left of the angler, for a rod in the right hand. */
  set handSide(side: 1 | -1) { this.handle.position.x = 0.018 * side; this.handle.scale.x = -side; }
  /** The knob of the handle, in the world. */
  knob(out: THREE.Vector3) { this.seat.updateWorldMatrix(true, true); return this.handle.localToWorld(out.set(-0.036, 0.052, 0)); }

  constructor(private rod: RodDef, reelDef: ReelDef) {
    const size = reelDef.size ?? 1, short = clamp((rod.length - 0.5) / 1.2, 0.35, 1);
    this.thick = 0.8 * Math.pow(rod.maxLoad / 60, 0.18) + 0.2; this.reach = size;
    const g = new THREE.BufferGeometry(), idx: number[] = [], n = (SEG + 1) * (SIDES + 1);
    this.pos = new Float32Array(n * 3); this.nor = new Float32Array(n * 3);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(this.nor, 3));
    for (let i = 0; i < SEG; i++) for (let j = 0; j < SIDES; j++) { const a = i * (SIDES + 1) + j, b = a + SIDES + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
    g.setIndex(idx);
    this.blank = new THREE.Mesh(g, std({ color: rod.color, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.08, metalness: 0.2 }));
    this.blank.frustumCulled = false; this.blank.castShadow = true;
    this.group.add(this.blank, this.seat);
    const metal = std({ color: '#c8ccd0', metalness: 1, roughness: 0.22 });
    const thread = std({ color: '#7d1f1b', roughness: 0.4, clearcoat: 1 });
    // Short ice rods have few and small guides.
    const last = Math.round(clamp(rod.length * 3.4, 3, 9));
    for (let i = 0; i <= last; i++) {
      const t = 1 - (1 - i / last) * (rod.length < 1.2 ? 0.55 : 0.72), r = lerp(0.0125 * (rod.length < 1.2 ? 0.55 : 0.6 + 0.4 * size), 0.0028, Math.pow(i / last, 0.6));
      this.guideT.push(t); this.guides.push(new THREE.Vector3());
      const ring = new THREE.Group(), loop = new THREE.Mesh(new THREE.TorusGeometry(r, 0.0007 + r * 0.06, 8, 20), metal); loop.castShadow = true; ring.add(loop);
      const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.0005, 0.0007, r * 1.4, 6), metal);
      foot.position.y = r * 1.55; ring.add(foot);
      const wrap = new THREE.Mesh(new THREE.CylinderGeometry((0.0022 + (1 - t) * 0.0045) * this.thick, (0.0022 + (1 - t) * 0.0045) * this.thick, 0.016, 10), thread);
      wrap.rotation.x = Math.PI / 2; wrap.position.y = r * 2.2; ring.add(wrap);
      mergeStatic(ring);
      ring.userData.r = r;
      this.rings.push(ring); this.group.add(ring);
    }
    // Grip.
    const cork = corkMaterial(), black = std({ color: '#101214', roughness: 0.45 }), dark = std({ color: '#2a2e33', metalness: 0.8, roughness: 0.35, clearcoat: 0.6 });
    const lathe = (pts: [number, number][], m: THREE.Material) => { const o = new THREE.Mesh(new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), 28), m); o.castShadow = o.receiveShadow = true; this.seat.add(o); return o; };
    const butt = 0.07 + 0.23 * short * (rod.length > 3 ? 1.25 : 1);
    lathe([[0, -butt], [0.012, -butt], [0.0145, -butt + 0.01], [0.0145, -butt + 0.03], [0.0125, -butt + 0.04], [0.0118, -lerp(0.07, butt, 0.4)], [0.0125, -0.07]], cork);
    lathe([[0.0125, -0.07], [0.0128, -0.068], [0.0128, 0.055], [0.0115, 0.06]], black);
    lathe([[0.0115, 0.06], [0.0138, 0.066], [0.0135, 0.09], [0.0115, 0.09 + 0.06 * short], [0.0075, 0.09 + 0.075 * short], [0.005, 0.091 + 0.075 * short]], cork);
    lathe([[0.0131, -0.07], [0.0146, -0.066], [0.0146, -0.052], [0.0131, -0.048]], metal);
    // Reel, below the rod.
    const reel = new THREE.Group(); reel.scale.setScalar(size); reel.position.z = 0.0145 * (1 - size); this.seat.add(reel);
    const box = (w: number, h: number, d: number, m: THREE.Material, r = 0.4) => new THREE.Mesh(roundBox(w, h, d, r), m);
    const foot = box(0.011, 0.062, 0.005, dark); foot.position.z = 0.0145; reel.add(foot);
    const stem = box(0.009, 0.014, 0.05, dark); stem.position.set(0, -0.004, 0.038); stem.rotation.x = 0.22; reel.add(stem);
    const housing = new THREE.Mesh(new THREE.SphereGeometry(0.024, 24, 18), dark); housing.scale.set(0.72, 1.15, 1); housing.position.set(0, -0.014, 0.075); reel.add(housing);
    this.rotor.position.set(0, 0.022, 0.072); reel.add(this.rotor);
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.0225, 0.02, 0.02, 28), dark); this.rotor.add(cup);
    for (const s of [1, -1]) { const arm = box(0.012, 0.045, 0.005, dark); arm.position.set(0, 0.022, s * 0.0245); this.rotor.add(arm); }
    const bail = new THREE.Mesh(new THREE.TorusGeometry(0.0255, 0.0009, 8, 30, Math.PI), metal); bail.position.y = 0.04; bail.rotation.set(-0.5, Math.PI / 2, 0); this.rotor.add(bail);
    const spool = new THREE.Mesh(new THREE.LatheGeometry([[0, -0.012], [0.02, -0.012], [0.02, -0.009], [0.0155, -0.008], [0.0165, 0.012], [0.021, 0.014], [0.021, 0.0165], [0.013, 0.02], [0, 0.02]].map(([a, b]) => new THREE.Vector2(a, b)), 32), std({ color: '#b08a4a', metalness: 1, roughness: 0.28 }));
    spool.position.set(0, 0.052, 0.072); reel.add(spool);
    const line = new THREE.Mesh(new THREE.CylinderGeometry(0.0185, 0.0178, 0.02, 28), std({ color: '#dfe6e2', roughness: 0.35, transmission: 0 })); line.position.copy(spool.position).y += 0.002; reel.add(line);
    this.handle.position.set(-0.018, -0.014, 0.075); reel.add(this.handle);
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.004, 0.02, 10), metal); shaft.rotation.z = Math.PI / 2; shaft.position.x = -0.008; this.handle.add(shaft);
    const crank = box(0.004, 0.056, 0.009, dark); crank.position.set(-0.018, 0.026, 0); this.handle.add(crank);
    const knob = new THREE.Mesh(new THREE.CapsuleGeometry(0.0085, 0.013, 6, 16), black); knob.rotation.z = Math.PI / 2; knob.position.set(-0.034, 0.052, 0); this.handle.add(knob);
    reel.traverse((o) => { (o as THREE.Mesh).castShadow = true; (o as THREE.Mesh).receiveShadow = true; });
    mergeStatic(this.rotor); mergeStatic(this.handle); mergeStatic(this.seat, [this.rotor, this.handle]);
    this.handSide = 1;
  }

  private a = new THREE.Vector3(); private d = new THREE.Vector3(); private side = new THREE.Vector3(); private up = new THREE.Vector3(); private tan = new THREE.Vector3();
  private at(t: Tether, u: number, out: THREE.Vector3) {
    const p = 1.6 + this.rod.action * 0.35;
    return out.copy(t.base).addScaledVector(t.axis, this.rod.length * u).addScaledVector(this.d, Math.pow(u, p));
  }

  /** `down` is the side of the rod on which the reel hangs. */
  update(t: Tether, down: THREE.Vector3, turns: number) {
    this.d.copy(t.tip).sub(t.base).addScaledVector(t.axis, -this.rod.length);
    const c = this.a, next = new THREE.Vector3(), rel = t.base;
    // The mesh stays relative to the grip, to keep precision far from the origin.
    this.blank.position.copy(rel);
    for (let i = 0; i <= SEG; i++) {
      const u = Math.pow(i / SEG, 0.9) * 0.95 + 0.05;
      this.at(t, u, c); this.at(t, u + 0.01, next); this.tan.subVectors(next, c).normalize();
      this.side.crossVectors(this.tan, down).normalize(); this.up.crossVectors(this.side, this.tan);
      const r = lerp(0.0052, 0.0009, Math.pow(u, 0.85)) * this.thick;
      for (let j = 0; j <= SIDES; j++) {
        const a = (j / SIDES) * Math.PI * 2, x = Math.cos(a), y = Math.sin(a), k = (i * (SIDES + 1) + j) * 3;
        const nx = this.side.x * x + this.up.x * y, ny = this.side.y * x + this.up.y * y, nz = this.side.z * x + this.up.z * y;
        this.nor[k] = nx; this.nor[k + 1] = ny; this.nor[k + 2] = nz;
        this.pos[k] = c.x - rel.x + nx * r; this.pos[k + 1] = c.y - rel.y + ny * r; this.pos[k + 2] = c.z - rel.z + nz * r;
      }
    }
    this.blank.geometry.attributes.position.needsUpdate = true; this.blank.geometry.attributes.normal.needsUpdate = true;
    const m = new THREE.Matrix4();
    this.rings.forEach((ring, i) => {
      const u = this.guideT[i];
      this.at(t, u, c); this.at(t, Math.min(u + 0.01, 1.01), next); this.tan.subVectors(next, c).normalize();
      this.side.crossVectors(this.tan, down).normalize(); this.up.crossVectors(this.side, this.tan).normalize();
      const drop = down.dot(this.up) > 0 ? 1 : -1;
      const off = ring.userData.r * 2.2;
      this.guides[i].copy(c).addScaledVector(this.up, drop * off);
      const upv = this.up.clone().multiplyScalar(-drop);
      m.makeBasis(new THREE.Vector3().crossVectors(upv, this.tan), upv, this.tan);
      ring.quaternion.setFromRotationMatrix(m); ring.position.copy(this.guides[i]);
    });
    this.seat.position.copy(t.base);
    const z = down.clone().addScaledVector(t.axis, -down.dot(t.axis)).normalize();
    m.makeBasis(new THREE.Vector3().crossVectors(t.axis, z), t.axis, z);
    this.seat.quaternion.setFromRotationMatrix(m);
    this.handle.rotation.x = turns * Math.PI * 2;
    this.rotor.rotation.y = turns * Math.PI * 2 * 5.2;
    this.spool.set(0, 0.06 * this.reach, 0.0145 + 0.0405 * this.reach).applyQuaternion(this.seat.quaternion).add(this.seat.position);
  }
}

function roundBox(w: number, h: number, d: number, r: number) {
  const s = new THREE.Shape(), k = Math.min(w, h) * r;
  s.moveTo(-w / 2 + k, -h / 2); s.lineTo(w / 2 - k, -h / 2); s.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + k); s.lineTo(w / 2, h / 2 - k);
  s.quadraticCurveTo(w / 2, h / 2, w / 2 - k, h / 2); s.lineTo(-w / 2 + k, h / 2); s.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - k); s.lineTo(-w / 2, -h / 2 + k);
  s.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + k, -h / 2);
  const b = Math.min(w, h, d) * 0.15;
  return new THREE.ExtrudeGeometry(s, { depth: d - b * 2, bevelSize: b, bevelThickness: b, bevelSegments: 2, curveSegments: 5 }).translate(0, 0, -d / 2 + b);
}

let cork: THREE.MeshPhysicalMaterial | null = null;
function corkMaterial() {
  if (cork) return cork;
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d')!; g.fillStyle = '#c39a6b'; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 700; i++) {
    const l = Math.random(); g.fillStyle = l < 0.35 ? `rgba(70,40,20,${0.15 + Math.random() * 0.5})` : `rgba(225,190,140,${Math.random() * 0.3})`;
    g.beginPath(); g.ellipse(Math.random() * 256, Math.random() * 256, 1 + Math.random() * 5, 0.6 + Math.random() * 2, Math.random() * 3, 0, 7); g.fill();
  }
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.wrapS = map.wrapT = THREE.RepeatWrapping; map.repeat.set(1, 2);
  return (cork = std({ map, bumpMap: map, bumpScale: 0.6, roughness: 0.85 }));
}

/** Fishing line: a ribbon that is never thinner than a pixel, faded instead. */
export class LineModel {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private n = 72;
  private pos: Float32Array; private nxt: Float32Array;
  constructor(color: string) {
    const v = this.n * 2, g = new THREE.BufferGeometry(), side = new Float32Array(v), idx: number[] = [];
    this.pos = new Float32Array(v * 3); this.nxt = new Float32Array(v * 3);
    for (let i = 0; i < this.n; i++) { side[i * 2] = 1; side[i * 2 + 1] = -1; if (i) { const a = (i - 1) * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } }
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); g.setAttribute('next', new THREE.BufferAttribute(this.nxt, 3)); g.setAttribute('side', new THREE.BufferAttribute(side, 1)); g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color(color) }, uWidth: { value: 0.0005 }, uLight: { value: new THREE.Color(1, 1, 1) }, ...ATMOSPHERE_UNIFORMS },
      vertexShader: `attribute vec3 next; attribute float side; uniform float uWidth; varying float vA; varying vec3 vT, vW;
        void main() { vec3 t = normalize(next - position + vec3(1e-6)), v = position - cameraPosition; float d = length(v); vec3 s = normalize(cross(t, v));
          float px = d * 0.00085; float w = max(uWidth, px); vA = clamp(uWidth / w, 0.28, 1.0); vT = t; vW = position;
          gl_Position = projectionMatrix * viewMatrix * vec4(position + s * side * w * 0.5, 1.0); }`,
      fragmentShader: `${ATMOSPHERE_GLSL} uniform vec3 uColor, uLight; varying float vA; varying vec3 vT, vW;
        void main() { vec3 v = normalize(cameraPosition - vW); float s = sqrt(max(1.0 - pow(dot(normalize(vT), v), 2.0), 0.0));
          vec3 hl, light = uLight; if (uHeadColor.r > 0.0) light += headLight(vW, hl) * 0.3;
          gl_FragColor = vec4(uColor * light * (0.35 + 0.65 * s), vA);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
    }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 950;
  }
  private p = new THREE.Vector3(); private i = 0;
  private push(v: THREE.Vector3) {
    if (this.i >= this.n) return;
    const k = this.i * 6;
    for (const o of [0, 3]) { this.pos[k + o] = v.x; this.pos[k + o + 1] = v.y; this.pos[k + o + 2] = v.z; }
    if (this.i) for (const o of [0, 3]) { this.nxt[k - 6 + o] = v.x; this.nxt[k - 6 + o + 1] = v.y; this.nxt[k - 6 + o + 2] = v.z; }
    this.i++;
  }
  update(rod: RodModel, tip: THREE.Vector3, end: THREE.Vector3, slack: number, hook: THREE.Vector3 | null, ground: (x: number, z: number) => number, light: THREE.Color, bend: THREE.Vector3 | null = null) {
    this.i = 0;
    this.mesh.material.uniforms.uLight.value.copy(light);
    this.push(rod.spool);
    for (const g of rod.guides) this.push(g);
    this.push(tip);
    if (bend) {
      // Down a hole in the ice, and seen through the water in it.
      this.mesh.layers.enable(LAYER_REFRACT);
      const top = tip.distanceTo(bend), sag = Math.min(Math.sqrt(Math.max(slack, 0) * top * 0.3), 0.25);
      for (let k = 1; k <= 14; k++) { const t = k / 14; this.p.lerpVectors(tip, bend, t); this.p.x += sag * t * (1 - t) * 2; this.push(this.p); }
      const m = this.n - this.i - (hook ? 1 : 0);
      for (let k = 1; k <= m; k++) this.push(this.p.lerpVectors(bend, end, Math.pow(k / m, 1.7)));
      return this.finish(hook);
    }
    const d = tip.distanceTo(end), m = this.n - this.i - (hook ? 1 : 0), sag = Math.min(Math.sqrt(Math.max(slack, 0) * d * 0.375) + d * d * 0.00045, d * 0.4 + 0.05);
    for (let k = 1; k <= m; k++) {
      const t = k / m; this.p.lerpVectors(tip, end, t); this.p.y -= sag * 4 * t * (1 - t);
      // Slack line floats, and lies on the ground.
      if (t < 1) { const floor = Math.max(ground(this.p.x, this.p.z) + 0.01, end.y < 0 ? Math.min(0.003, lerp(0.003, end.y, Math.max(0, t * 6 - 5))) : 0.003); if (this.p.y < floor && tip.y > 0) this.p.y = floor; }
      this.push(this.p);
    }
    this.finish(hook);
  }
  private finish(hook: THREE.Vector3 | null) {
    if (hook) this.push(hook);
    const last = (this.i - 1) * 6;
    for (let o = 0; o < 6; o++) this.nxt[last + o] = this.pos[last + o] * 2 - this.pos[last - 6 + o];
    this.mesh.geometry.setDrawRange(0, (this.i - 1) * 6);
    this.mesh.geometry.attributes.position.needsUpdate = true; this.mesh.geometry.attributes.next.needsUpdate = true;
  }
}

const LOOKS: Partial<Record<BaitKind, BaitDef['look']>> = { worm: 'worm', eggs: 'eggs', insect: 'insect', fly: 'fly', baitfish: 'fish', cutbait: 'chunk', dough: 'dough', crustacean: 'shrimp' };

/** Up to this distance a float has its real size, metres. */
const FLOAT_NEAR = 4.5;

/** Lures at real size. Nose towards +y, which is where the line is tied. */
export class LureModel {
  readonly group = new THREE.Group();
  /** Part that hangs from a float. */
  readonly bait = new THREE.Group();
  private spin: THREE.Object3D | null = null;
  /** Paint of a float that shines in daylight, and the part of it that glows by itself at night. */
  private neon: THREE.MeshPhysicalMaterial[] = []; private tip: THREE.MeshPhysicalMaterial | null = null;
  /** Scale of a float. 0 = a lure, which has its real size. */
  private size = 0;
  private lead = false;
  constructor(def: LureDef | FloatRigDef) {
    const metal = std({ color: '#d4d7da', metalness: 1, roughness: 0.2 }), paintM = std({ color: def.color, roughness: 0.3, clearcoat: 1, metalness: def.type === 'lure' && def.flash > 0.8 ? 0.9 : 0 });
    this.lead = def.type === 'floatRig' && def.rig === 'bottom';
    const g = this.group, L = def.size;
    // Hooks as large as their size number says, compared with the model they were drawn for.
    const G = gape(def.hook) / 2000;
    const hook = (s: number, y: number, to: THREE.Group, n = 3) => { s = G * (n === 1 ? 1.15 : 0.85) + s * 0.1; for (let i = 0; i < n; i++) { const c = new THREE.Mesh(new THREE.TorusGeometry(s, 0.00045, 6, 16, Math.PI * 1.15), metal); c.position.y = y; const p = new THREE.Group(); p.rotation.y = (i / n) * 6.283; c.position.x = s; c.rotation.z = Math.PI * 0.95; p.add(c); to.add(p); } };
    if (def.type === 'floatRig') {
      if (def.rig === 'bottom') g.add(sinkerModel(def.mass, std));
      else {
        // Fluorescent paint, as on real floats: it turns the blue of the sky into red, so it looks brighter than its surroundings.
        const glow = (color: string) => { const m = std({ color, roughness: 0.4, emissive: color }); this.neon.push(m); return m; }, body = glow(def.color), tip = glow('#ff3d14'), band = std({ color: '#14181a', roughness: 0.4 }), white = std({ color: '#f2efe6', roughness: 0.3, clearcoat: 1 });
        const top = new THREE.Mesh(new THREE.SphereGeometry(0.0125, 20, 14, 0, 6.3, 0, 1.6), body), low = new THREE.Mesh(new THREE.SphereGeometry(0.0125, 20, 14, 0, 6.3, 1.5, 1.7), white);
        const stick = (r: number, from: number, to: number, m: THREE.Material) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(r, r, to - from, 10), m); o.position.y = (from + to) / 2; g.add(o); };
        stick(0.0021, 0.011, 0.034, white); stick(0.0022, 0.034, 0.042, band); stick(0.0025, 0.042, 0.072, tip); stick(0.0013, -0.024, -0.011, band);
        g.add(top, low); this.size = 1.7 * Math.cbrt(def.mass / 0.009); this.tip = tip;
      }
      const b = [...tackle.values()].find((t): t is BaitDef => t.type === 'bait' && t.kind === def.kind && t.size === def.size);
      this.bait.add(baitModel(b?.look ?? LOOKS[def.kind] ?? 'worm', def.size, b?.color ?? '#8d4a3f', std));
      hook(0.004, -0.006, this.bait, 1);
    } else if (def.look === 'spinner') {
      const wire = new THREE.Mesh(new THREE.CylinderGeometry(0.0005, 0.0005, L, 6), metal); g.add(wire);
      const bodyM = new THREE.Mesh(new THREE.LatheGeometry([[0, 0.011], [0.0025, 0.009], [0.0032, 0], [0.0026, -0.009], [0, -0.011]].map(([a, b]) => new THREE.Vector2(a, b)), 16), std({ color: '#8c5a2c', metalness: 0.9, roughness: 0.3 })); bodyM.position.y = -L * 0.1; g.add(bodyM);
      const blade = new THREE.Mesh(new THREE.SphereGeometry(0.0085, 16, 10), paintM); blade.scale.set(0.62, 1.15, 0.12); blade.position.set(0, 0, 0.0085); blade.rotation.x = 0.45;
      this.spin = new THREE.Group(); this.spin.position.y = L * 0.2; this.spin.add(blade); g.add(this.spin); hook(0.0045, -L * 0.62, g);
    } else if (def.look === 'spoon') {
      const s = new THREE.Mesh(new THREE.SphereGeometry(L / 2, 24, 16), paintM); s.scale.set(0.34, 1, 0.055); g.add(s); hook(0.0055, -L * 0.62, g);
    } else if (def.look === 'crankbait') {
      const s = new THREE.Mesh(new THREE.LatheGeometry(Array.from({ length: 15 }, (_, i) => { const t = i / 14; return new THREE.Vector2(L * 0.095 * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.72)), 0.75) + 1e-4, (0.5 - t) * L); }), 20), paintM); s.scale.z = 1.35; g.add(s);
      const lip = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.001, 20), std({ color: '#eef4f6', transparent: true, opacity: 0.45, roughness: 0.05 })); lip.position.set(0, L * 0.47, -0.008); lip.rotation.x = 0.9; g.add(lip);
      const h1 = new THREE.Group(); h1.position.set(0, 0, -L * 0.13); hook(0.0045, 0, h1); g.add(h1); hook(0.0045, -L * 0.56, g);
    } else if (def.look === 'popper') {
      g.add(popperLure(L, paintM, std)); const h1 = new THREE.Group(); h1.position.set(0, 0, -L * 0.1); hook(0.0045, 0, h1); g.add(h1); hook(0.0045, -L * 0.56, g);
    } else if (def.look === 'frog') {
      g.add(frogLure(L, def.color, std)); const h1 = new THREE.Group(); h1.position.set(0, -L * 0.12, L * 0.1); hook(0.006, 0, h1, 2); g.add(h1);
    } else if (def.look === 'soft') {
      g.add(softLure(L, def.color, std)); const h1 = new THREE.Group(); h1.position.set(0, L * 0.1, -L * 0.06); hook(0.006, 0, h1, 1); g.add(h1);
    } else {
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.0055 * Math.cbrt(def.mass / 0.01), 18, 12), std({ color: '#c23b2e', roughness: 0.25, clearcoat: 1 })); head.position.y = L * 0.3; g.add(head);
      const hair = std({ color: def.color, roughness: 0.8, side: THREE.DoubleSide });
      for (let i = 0; i < 46; i++) { const h = new THREE.Mesh(new THREE.ConeGeometry(0.0006, L * (0.6 + Math.random() * 0.35), 4), hair); const a = i * 2.4, r = 0.0035 * Math.random(); h.position.set(Math.cos(a) * r, -L * 0.1, Math.sin(a) * r); h.rotation.set(Math.PI + Math.sin(a) * 0.1, 0, Math.cos(a) * 0.1); g.add(h); }
      hook(0.007, -L * 0.3, g, 1);
    }
    for (const o of [g, this.bait]) o.traverse((m) => { if ((m as THREE.Mesh).isMesh) { m.castShadow = true; m.layers.enable(LAYER_REFRACT); m.layers.enable(LAYER_REFLECT); } });
    mergeStatic(this.group, this.spin ? [this.spin] : []); mergeStatic(this.bait);
  }
  private q = new THREE.Quaternion(); private y = new THREE.Vector3(0, 1, 0);
  /**
   * Nobody could see a real float at 20 m on a screen, where it covers less than two pixels. So it grows with the distance from
   * the eye. It grows in the world, not on the screen, so both eyes agree on where it is.
   */
  private grow(pos: THREE.Vector3, eye: THREE.Vector3, exposure: number) {
    const k = clamp(pos.distanceTo(eye) / FLOAT_NEAR, 1, 7);
    this.group.scale.setScalar(this.size * k);
    if (pos.y < 0) this.group.position.y = pos.y * k; // a bite pulls all of it under
    const dark = LIGHT.sun.value.y < -0.05, day = LIGHT.uAmbient.value.g * 0.9;
    for (const m of this.neon) m.emissiveIntensity = day;
    // After dark, a light stick on its tip.
    if (dark && this.tip) { this.tip.emissive.set('#8dff4a'); this.tip.emissiveIntensity = 2.6 / exposure; } else this.tip?.emissive.copy(this.tip.color);
  }
  update(pos: THREE.Vector3, hook: THREE.Vector3, toTip: THREE.Vector3, speed: number, inWater: boolean, dt: number, time: number, eye: THREE.Vector3, exposure: number) {
    this.group.position.copy(pos);
    if (this.size) this.grow(pos, eye, exposure);
    const floating = this.bait.children.length > 0;
    const dir = floating && inWater && !this.lead ? this.y.clone().addScaledVector(toTip.clone().setY(0), 0.25).normalize() : toTip.clone().addScaledVector(this.y, 0.15).normalize();
    this.q.setFromUnitVectors(this.y, dir);
    this.group.quaternion.slerp(this.q, Math.min(1, dt * 9));
    if (!floating) this.group.rotateZ(Math.sin(time * 26) * Math.min(speed, 1.2) * 0.12);
    if (this.spin) this.spin.rotation.y += dt * speed * 55;
    this.bait.position.copy(hook);
    this.bait.visible = floating;
  }
}
