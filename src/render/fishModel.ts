import * as THREE from 'three';
import type { SpeciesDef } from '../content/types';
import { clamp, lerp, smoothstep } from '../core/math';
import { LAYER_REFLECT, LAYER_REFRACT } from './globals';
import { buildBody, buildEyes, buildFins, resolveShape, type Shape } from './fishShape';
import { FishSkin } from './fishSkin';
import { surface } from './surface';

interface Kit { shape: Shape; body: THREE.BufferGeometry; fins: THREE.BufferGeometry; eyes: THREE.BufferGeometry; skin: FishSkin }
/** Near: a fish out of the water, close to the eyes. Far: one below the surface. */
const DETAIL = { near: { mesh: 1.4, skin: 2048 }, far: { mesh: 0.55, skin: 1024 } };
type Detail = keyof typeof DETAIL;
/** Species with large textures in memory, and when each was last seen, in milliseconds. */
const sharp = new Map<Kit, number>();
const kits = new Map<string, Kit>();

function kit(s: SpeciesDef, detail: Detail): Kit {
  const key = `${s.id}/${detail}`;
  let k = kits.get(key);
  if (!k) {
    const shape = resolveShape(s.look), d = DETAIL[detail], fins = buildFins(shape, d.mesh);
    k = { shape, body: buildBody(shape, d.mesh), fins: fins.geometry, eyes: buildEyes(shape, d.mesh), skin: new FishSkin(shape, fins.parts, [...s.id].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 97, 7), d.skin) };
    kits.set(key, k);
  }
  return k;
}

// A wave runs down the body. A stiff fish moves only its tail, an eel moves all of itself. The jaw turns around the corner of the mouth.
const MOVE_PARS = /* glsl */ `
attribute vec4 tint; attribute vec3 move; varying vec4 vTint; varying vec2 vDisc;
uniform float uBeat, uEffort, uGape; uniform vec2 uSwim; uniform vec4 uHinge; uniform vec2 uPin; uniform vec3 uSag;`;
const MOVE = /* glsl */ `{
  vTint = tint; vDisc = uv;
  vec3 n = normal;
  float ja = uGape * move.x, js = sin(ja), jc = cos(ja); vec2 jd = transformed.xy - uHinge.xy;
  transformed.xy = uHinge.xy + vec2(jc * jd.x + js * jd.y, -js * jd.x + jc * jd.y);
  transformed.z += sign(transformed.z) * move.y * uGape * 0.022;
  float u = 0.5 - position.x, k = uSwim.x * 6.2832, ph = uBeat - u * k - move.z * 0.7;
  float grow = mix(u, u * u * u, uSwim.y), a = (0.010 + 0.088 * grow) * (0.35 + uEffort);
  transformed.z += a * sin(ph) + move.z * 0.006 * sin(uBeat * 0.7 + u * 21.0);
  float slope = a * k * cos(ph) - 0.088 * mix(1.0, 3.0 * u * u, uSwim.y) * (0.35 + uEffort) * sin(ph);
  // In the hand it bends around the places where it is held, and its ends hang down.
  transformed.z -= uPin.x + uPin.y * u; slope += uPin.y;
  transformed.y -= uSag.x * (u - uSag.y) * (u - uSag.z);
  float dip = uSag.x * (2.0 * u - uSag.y - uSag.z);
  n = normalize(vec3(n.x - slope * n.z - dip * n.y, n.y + dip * n.x, n.z + slope * n.x));
  #ifndef FLAT_SHADED
    vNormal = normalize(normalMatrix * n);
    #ifdef FLIP_SIDED
      vNormal = -vNormal;
    #endif
  #endif
}`;
// The film curve of the game adds contrast and colour. Colours picked from photographs already have both.
const NATURAL = `varying vec4 vTint; varying vec2 vDisc;
vec3 natural(vec3 c) { return mix(vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))), c, 0.80) * 0.74; }`;
// The inside of the mouth is dark and gets no light from the sky. This variable takes the place of the uniform.
const FILM = 'float clearcoat = clearcoat * (1.0 - smoothstep(0.02, 0.14, vTint.a) * step(vTint.r, 0.1));';
const SKIN = /* glsl */ `{
  float cover = smoothstep(0.02, 0.14, vTint.a), silver = diffuseColor.a * (1.0 - cover), facing = abs(dot(normal, normalize(vViewPosition)));
  diffuseColor.rgb = mix(diffuseColor.rgb, vTint.rgb, cover);
  diffuseColor.rgb = natural(diffuseColor.rgb);
  // Crystals in the skin mirror the surroundings, with a faint shift of colour as the fish turns.
  vec3 sheen = 1.0 + 0.08 * cos(vec3(0.0, 2.1, 4.2) + facing * 7.0 + 2.0 * sin(vMapUv.y * 12.0));
  diffuseColor.rgb = mix(diffuseColor.rgb, min(diffuseColor.rgb * 1.25 + 0.05, vec3(0.95)) * sheen, silver);
  metalnessFactor = silver * 0.85;
  roughnessFactor = mix(0.46, 0.24, silver);
  if (vTint.r < 0.1) { metalnessFactor = mix(metalnessFactor, 1.0, cover); roughnessFactor = mix(roughnessFactor, 0.6, cover); }
}`;
// Light goes through the web of a fin, so both of its sides are about as bright.
const WEB = 'diffuseColor.rgb = natural(diffuseColor.rgb) * 0.88; normal = normalize(normal + 0.9 * normalize(vViewPosition));';
const EYE = /* glsl */ `{
  vec2 d = vDisc; float r = length(d), a = atan(d.y, d.x);
  float fibre = 0.5 + 0.5 * sin(a * 31.0 + sin(a * 7.0) * 2.0 + r * 9.0) * sin(a * 13.0 + 1.0), smoke = 0.5 + 0.5 * sin(d.x * 5.0 + sin(d.y * 6.0 + 1.0) * 1.6);
  vec3 iris = diffuseColor.rgb * (0.30 + 0.35 * fibre) * (1.0 - 0.6 * smoothstep(0.0, 0.75, d.y)) * (1.0 - 0.45 * smoke * smoothstep(0.55, 0.8, r)) * (1.0 - 0.6 * smoothstep(0.68, 0.95, r));
  // The pupil has a corner towards the snout.
  float edge = length((d - vec2(0.03, 0.0)) * vec2(d.x > 0.0 ? 0.88 : 1.0, 1.0));
  iris = mix(iris, diffuseColor.rgb * 1.1, smoothstep(0.665, 0.61, edge) * 0.55);
  diffuseColor.rgb = mix(vec3(0.004), iris, smoothstep(0.555, 0.60, edge));
  diffuseColor.rgb *= 1.0 - 0.95 * smoothstep(0.82, 0.96, r);
}`;

/** The places along the body where hands hold a fish, and how far its ends hang down. */
export interface Held { at: [number, number]; sag: number }

/** One metre long, nose towards +x. Scale it to the length of the fish. */
export class FishModel {
  readonly group = new THREE.Group();
  private body = new THREE.Group();
  private uniforms: Record<string, THREE.IUniform>;
  private sets: Partial<Record<Detail, THREE.Mesh[]>> = {};
  private under = false;
  private waiting: Kit | null = null;
  private lie = 1;
  /** Set while the fish is out of the water in someone's hands. */
  held: Held | null = null;
  get shape() { return kit(this.species, 'far').shape; }
  constructor(private species: SpeciesDef) {
    const S = kit(species, 'far').shape;
    this.uniforms = { uBeat: { value: 0 }, uEffort: { value: 0.3 }, uGape: { value: 0.05 }, uSwim: { value: new THREE.Vector2(S.swim.waves, S.swim.stiff) }, uHinge: { value: new THREE.Vector4(0.5 - S.mouth * 1.12, S.mouthY(S.mouth) - S.droop * 0.5, 0, 0) }, uPin: { value: new THREE.Vector2() }, uSag: { value: new THREE.Vector3() } };
    this.group.add(this.body);
    this.show('far');
  }
  private make(detail: Detail) {
    const k = kit(this.species, detail), near = detail === 'near', move = { uniforms: this.uniforms, vertexPars: MOVE_PARS, vertex: MOVE, fragmentPars: NATURAL };
    const paint = { map: k.skin.color.texture, normalMap: k.skin.normal.texture };
    // Out of the water a film of water covers the scales. Below the surface nobody sees it.
    const skin = surface(near ? new THREE.MeshPhysicalMaterial({ ...paint, clearcoat: 0.85, clearcoatRoughness: 0.12 }) : new THREE.MeshStandardMaterial(paint), { ...move, fragment: near ? FILM + SKIN : SKIN, key: 'fish-skin' });
    const web = surface(new THREE.MeshStandardMaterial({ map: k.skin.fins.texture, roughness: 0.5, side: THREE.DoubleSide, transparent: true, alphaTest: 0.03, forceSinglePass: true }), { ...move, fragment: WEB, translucency: 0.35, key: 'fish-fin' });
    const eye = surface(new THREE.MeshStandardMaterial({ color: k.shape.eye.color, roughness: 0.04, metalness: 0.1 }), { ...move, fragment: EYE, key: 'fish-eye' });
    const meshes = [new THREE.Mesh(k.body, skin), new THREE.Mesh(k.fins, web), new THREE.Mesh(k.eyes, eye)];
    meshes[0].castShadow = meshes[1].castShadow = true;
    for (const m of meshes) { m.receiveShadow = true; this.body.add(m); }
    return meshes;
  }
  private show(detail: Detail) {
    this.sets[detail] ??= this.make(detail);
    for (const [d, meshes] of Object.entries(this.sets)) for (const m of meshes) {
      m.visible = d === detail;
      if (this.under) m.layers.set(LAYER_REFRACT); else { m.layers.enable(0); m.layers.enable(LAYER_REFLECT); m.layers.enable(LAYER_REFRACT); }
    }
  }
  /**
   * Paint the skins that are missing. Call it before a frame is drawn, never while one is: in a headset, another picture in the
   * middle of a frame puts everything after it in the wrong place for one of the eyes.
   */
  paint(r: THREE.WebGLRenderer) {
    for (const d of Object.keys(this.sets) as Detail[]) if (this.sets[d]![0].visible) kit(this.species, d).skin.bake(r);
    if (this.waiting) { this.waiting.skin.step(r); this.waiting = null; }
  }
  /** A fish under water is only ever seen through the water surface, so the main view can skip it. */
  submerged(on: boolean) {
    this.under = on;
    const y = this.held ? 1 : this.group.position.y;
    if (on || y < -0.12) { this.show('far'); return; }
    // The close-up version is painted one texture per frame while the fish comes up, so that nothing stutters.
    const near = kit(this.species, 'near');
    const now = performance.now();
    if (!sharp.has(near) && sharp.size >= 3) for (const [k, seen] of sharp) if (now - seen > 5000) { k.skin.release(); sharp.delete(k); }
    sharp.set(near, now);
    this.waiting = near.skin.ready ? null : near;
    this.show(near.skin.ready ? 'near' : 'far');
  }
  /** The sideways bend of the body at `u`, as in the shader. */
  private wave(u: number) {
    const { waves, stiff } = this.shape.swim, { uBeat, uEffort } = this.uniforms;
    return (0.01 + 0.088 * lerp(u, u * u * u, stiff)) * (0.35 + uEffort.value) * Math.sin(uBeat.value - u * waves * 6.2832);
  }
  pose(beat: number, effort: number) {
    const u = this.uniforms, air = this.held ? 1 : smoothstep(0, 0.25, this.group.position.y);
    u.uBeat.value = beat; u.uEffort.value = clamp(effort);
    // It breathes in the water and gulps in the air.
    u.uGape.value = 0.025 + 0.025 * Math.sin(beat * 0.45) + air * 0.32 * Math.max(0, Math.sin(beat * 0.31)) ** 3;
    if (this.held) {
      const [a, b] = this.held.at, slope = b - a > 0.05 ? (this.wave(b) - this.wave(a)) / (b - a) : (this.wave(a + 0.01) - this.wave(a - 0.01)) / 0.02;
      u.uPin.value.set(this.wave(a) - slope * a, slope); u.uSag.value.set(this.held.sag, a, b);
    } else { u.uPin.value.set(0, 0); u.uSag.value.set(0, 0, 0); }
    // A flatfish swims on its side, and shows its marbled flank when it is held up.
    if (this.shape.flat) { this.lie += ((air > 0.3 ? 0 : 1) - this.lie) * 0.12; this.body.rotation.x = -this.lie * Math.PI * 0.5; }
  }
}
