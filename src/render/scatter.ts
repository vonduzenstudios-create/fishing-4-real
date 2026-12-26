import * as THREE from 'three';
import type { ScatterDef } from '../content/types';
import type { Quality } from '../core/quality';
import { rng } from '../core/math';
import { loadModel } from './assets';
import { GRASS_LOD_RANGE, isGrass } from './grass';
import { ATMOSPHERE_GLSL, ATMOSPHERE_UNIFORMS, G, LAYER_REFLECT, LAYER_REFRACT } from './globals';
import { cover, sees, slice, STEP, TURN, type View } from './sight';
import { surface } from './surface';

const VIEWS = 8;


/** The scanned needles are darker than a living tree in the sun. */
const TREE_TINT = new THREE.Color(1.2, 1.28, 1.1);

const tintOf = (d: ScatterDef) => (d.tint ? new THREE.Color(...d.tint) : d.kind === 'tree' ? TREE_TINT : new THREE.Color(1, 1, 1));

interface Part { geometry: THREE.BufferGeometry; material: THREE.MeshStandardMaterial }

const CROWN_NORMAL = 'objectNormal = normalize(vec3(position.x, 0.45 * length(position.xz) + 0.15, position.z) + objectNormal * 0.35);';

/** Snow that lies on whatever looks up. `n.y` is 1 for a level surface. */
const SNOW = 'smoothstep(0.3, 0.6, n.y + (lump - 0.5) * 1.3)';
const snowOn = (amount: number) => (amount > 0 ? `{ vec3 n = inverseTransformDirection(normal, viewMatrix);
  float lump = texture2D(uNoise2, vWP.xz / 1.9 + vWP.y * 0.23).r * 0.6 + texture2D(uNoise2, vWP.zx / 0.47 - vWP.y * 0.61).g * 0.4;
  float s = ${SNOW} * ${amount.toFixed(3)};
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.84, 0.87, 0.9), s); roughnessFactor = mix(roughnessFactor, 0.85, s); }` : '');

function parts(model: THREE.Group, def: ScatterDef, snow: number): Part[] {
  const out: Part[] = [];
  model.updateMatrixWorld(true);
  model.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    // Files are quantised to integers. Transforms need floats.
    const geometry = m.geometry.clone();
    for (const [name, at] of Object.entries(geometry.attributes)) {
      const f = new Float32Array(at.count * at.itemSize);
      for (let i = 0; i < at.count; i++) for (let c = 0; c < at.itemSize; c++) f[i * at.itemSize + c] = at.getComponent(i, c);
      geometry.setAttribute(name, new THREE.BufferAttribute(f, at.itemSize));
    }
    geometry.applyMatrix4(m.matrixWorld);
    const src = m.material as THREE.MeshStandardMaterial;
    const material = src.clone();
    const cut = src.alphaTest > 0 || src.transparent, leafy = cut || src.vertexColors;
    if (cut) {
      material.transparent = false; material.alphaTest = 0.4; material.side = THREE.DoubleSide; material.alphaToCoverage = true;
      material.depthWrite = true;
    }
    material.envMapIntensity = def.kind === 'stone' ? 1 : 0.85;
    if (leafy && !src.vertexColors) material.color.copy(tintOf(def));
    if (material.map) material.map.anisotropy = 4;
    surface(material, {
      wind: def.kind === 'stone' ? undefined : def.kind === 'tree' ? { stiffness: 18, amount: 0.9 } : src.vertexColors ? { stiffness: 0.4, amount: 0.3 } : { stiffness: 1.4, amount: 0.3 },
      translucency: leafy ? 0.6 : 0,
      // Leaves are flat cards. Shading them like one round crown looks like a tree, shading each card does not.
      normal: leafy ? (src.vertexColors ? 'objectNormal = normal;' : def.kind === 'tree' ? CROWN_NORMAL : 'objectNormal = normalize(objectNormal * 0.25 + vec3(0.0, 1.0, 0.0));') : undefined,
      fragment: (def.fragment ?? '') + snowOn(snow),
      key: def.kind + (leafy ? 'L' : '') + (src.vertexColors ? 'G' : '') + (def.fragment ?? '') + snow,
    });
    out.push({ geometry, material });
  });
  return out;
}

/** Pictures of a tree from eight sides (colour and normal), for drawing it at a distance. */
class Impostor {
  readonly color: THREE.WebGLRenderTarget;
  readonly normal: THREE.WebGLRenderTarget;
  readonly width: number;
  readonly height: number;
  constructor(renderer: THREE.WebGLRenderer, model: THREE.Group, leafTint: THREE.Color, CELL: number, snow: number) {
    const box = new THREE.Box3().setFromObject(model);
    this.height = box.max.y;
    this.width = 2 * Math.max(-box.min.x, box.max.x, -box.min.z, box.max.z);
    const opts = { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, anisotropy: 4 } as const;
    this.color = new THREE.WebGLRenderTarget(CELL * VIEWS, CELL * 2, opts);
    this.normal = new THREE.WebGLRenderTarget(CELL * VIEWS, CELL * 2, opts);
    const scene = new THREE.Scene(), copy = model.clone(true);
    scene.add(copy);
    const cam = new THREE.OrthographicCamera(-this.width / 2, this.width / 2, this.height, 0, 0.1, this.width * 4);
    const swap = (frag: string) => copy.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const src = (m.userData.src ??= m.material) as THREE.MeshStandardMaterial;
      m.material = new THREE.ShaderMaterial({
        uniforms: { map: { value: src.map }, tint: { value: src.alphaTest > 0 || src.transparent ? leafTint : src.color }, useMap: { value: src.map ? 1 : 0 }, leaf: { value: src.alphaTest > 0 || src.transparent ? 1 : 0 }, cut: { value: src.alphaTest > 0 || src.transparent ? 0.35 : 0 } },
        vertexShader: 'uniform float leaf; varying vec2 vUv; varying vec3 vN, vP; void main() { vUv = uv; vP = position; vec3 p = (modelMatrix * vec4(position, 1.0)).xyz; vN = normalize(mat3(modelMatrix) * normal); if (leaf > 0.5) vN = normalize(vec3(p.x, 0.45 * length(p.xz) + 0.15, p.z) + vN * 0.35); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `uniform sampler2D map; uniform vec3 tint; uniform float useMap, cut; varying vec2 vUv; varying vec3 vN, vP;
          void main() { vec4 c = mix(vec4(1.0), texture2D(map, vUv), useMap); if (c.a < cut) discard; vec3 col = c.rgb * tint; ${frag} }`,
        side: THREE.DoubleSide, toneMapped: false,
      });
    });
    // On the way to another place a headset is on, and would put its own eyes in place of this camera.
    const xr = renderer.xr.enabled; renderer.xr.enabled = false;
    const old = renderer.getRenderTarget(), oldC = renderer.getClearColor(new THREE.Color()), oldA = renderer.getClearAlpha(), auto = renderer.autoClear;
    const shoot = (rt: THREE.WebGLRenderTarget) => {
      renderer.setRenderTarget(rt); renderer.clear(); renderer.autoClear = false;
      rt.scissorTest = true;
      for (let i = 0; i < VIEWS; i++) {
        const a = (i / VIEWS) * Math.PI * 2;
        cam.position.set(Math.sin(a) * this.width * 2, 0, Math.cos(a) * this.width * 2);
        cam.lookAt(0, 0, 0);
        rt.viewport.set(i * CELL, 0, CELL, CELL * 2); rt.scissor.set(i * CELL, 0, CELL, CELL * 2);
        renderer.setRenderTarget(rt);
        renderer.render(scene, cam);
      }
      rt.scissorTest = false;
    };
    // Empty texels hold nothing at all. The mip chain then holds colour times cover, and the shader divides by the cover, so
    // that nothing bleeds into the edges.
    renderer.setClearColor(new THREE.Color(0, 0, 0), 0);
    swap(`${snow > 0 ? `vec3 n = normalize(vN); float lump = 0.5 + 0.25 * (sin(vP.x * 9.1 + vP.y * 5.3) + sin(vP.z * 8.3 - vP.y * 7.1)); col = mix(col, vec3(0.84, 0.87, 0.9), ${SNOW} * ${snow.toFixed(3)});` : ''} gl_FragColor = vec4(sqrt(col), 1.0);`); shoot(this.color);
    renderer.autoClear = auto;
    swap('vec3 n = normalize(vN); if (n.y < -0.2) n = -n; gl_FragColor = vec4(n * 0.5 + 0.5, 1.0);'); shoot(this.normal);
    renderer.autoClear = auto; renderer.setRenderTarget(old); renderer.setClearColor(oldC, oldA); renderer.xr.enabled = xr;
  }

  mesh(items: THREE.Matrix4[], fadeStart: { value: number }) {
    const plane = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
    const material = new THREE.ShaderMaterial({
      uniforms: { ...ATMOSPHERE_UNIFORMS, uC: { value: this.color.texture }, uN: { value: this.normal.texture }, uSize: { value: new THREE.Vector2(this.width, this.height) }, uFrom: fadeStart, uAmbient: G.uAmbient, uPass: G.uPass, uFocus: { value: viewer } },
      vertexShader: /* glsl */ `
        uniform vec2 uSize; uniform float uFrom; uniform vec3 uFocus;
        varying vec2 vUv; varying vec3 vWP; varying float vA, vBlend, vTone; varying vec2 vCell;
        void main() {
          vec3 base = instanceMatrix[3].xyz;
          float s = length(instanceMatrix[1].xyz);
          vec3 to = cameraPosition - base; to.y = 0.0;
          float dist = length(uFocus.xz - base.xz);
          vec3 f = normalize(to), r = vec3(f.z, 0.0, -f.x);
          float spin = atan(instanceMatrix[0].z, instanceMatrix[0].x);
          float a = (atan(f.x, f.z) + spin) / 6.2831853 * ${VIEWS.toFixed(1)};
          vA = spin; vBlend = fract(a);
          vCell = mod(vec2(floor(a), floor(a) + 1.0), ${VIEWS.toFixed(1)});
          vUv = uv;
          vTone = 0.82 + 0.36 * fract(sin(dot(base.xz, vec2(12.9, 78.2))) * 4375.5);
          vWP = base + (r * position.x * uSize.x + vec3(0.0, position.y * uSize.y, 0.0)) * s;
          gl_Position = projectionMatrix * viewMatrix * vec4(vWP, 1.0);
          if (dist < uFrom) gl_Position = vec4(2.0, 2.0, 2.0, 0.0);
        }`,
      fragmentShader: /* glsl */ `
        ${ATMOSPHERE_GLSL}
        uniform sampler2D uC, uN; uniform vec3 uAmbient; uniform float uPass;
        varying vec2 vUv; varying vec3 vWP; varying float vA, vBlend, vTone; varying vec2 vCell;
        void main() {
          vec2 st = vec2(clamp(vUv.x, 0.004, 0.996), vUv.y);
          vec2 u0 = vec2((st.x + vCell.x) / ${VIEWS.toFixed(1)}, st.y), u1 = vec2((st.x + vCell.y) / ${VIEWS.toFixed(1)}, st.y);
          float b = smoothstep(0.35, 0.65, vBlend);
          vec4 c = mix(texture2D(uC, u0), texture2D(uC, u1), b);
          float cut = clamp((c.a - 0.38) / max(fwidth(c.a), 1e-3) + 0.5, 0.0, 1.0);
          // Soft edges need multisampling, which the mirrored picture does not have. They would be holes there, so cut them hard.
          if (uPass > 0.5) cut = step(0.5, cut);
          if (cut < 0.02) discard;
          c.rgb /= max(c.a, 0.01); // on a hard edge the cut can pass where there is no cover at all, and 0/0 is a black blot in the water
          vec4 nm = mix(texture2D(uN, u0), texture2D(uN, u1), b);
          vec3 n = nm.xyz / max(nm.a, 0.01) * 2.0 - 1.0;
          float ca = cos(vA), sa = sin(vA);
          n = normalize(vec3(ca * n.x - sa * n.z, n.y, sa * n.x + ca * n.z));
          vec3 albedo = c.rgb * c.rgb * vTone;
          // Needles shade each other, and more so deep in the crown. Snow on them does not.
          albedo *= mix(mix(0.36, 0.66, smoothstep(0.1, 0.95, vUv.y)), 1.0, smoothstep(0.3, 0.6, albedo.b));
          float nl = clamp(dot(n, uSunDir) * 0.62 + 0.38, 0.0, 1.0);
          float low = smoothstep(0.0, 0.75, vUv.y);
          vec3 view = normalize(vWP - cameraPosition);
          float back = pow(max(dot(view, uSunDir), 0.0), 4.0) * 0.35;
          vec3 col = albedo * (uSunColor * (nl * nl * mix(0.5, 0.95, low) + back * low) / 3.14159 + uAmbient * mix(0.6, 1.0, low) * (0.65 + 0.35 * n.y));
          if (uHeadColor.r > 0.0) { vec3 hl, he = headLight(vWP, hl); col += albedo * he * (0.3 + 0.7 * max(dot(n, hl), 0.0)) / 3.14159; }
          col = aerial(col, vWP, cameraPosition);
          gl_FragColor = vec4(col, cut);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      alphaToCoverage: true, side: THREE.DoubleSide,
    });
    // Woods stand all around. In slices, those behind the back cost nothing.
    const slices = new Map<number, THREE.Matrix4[]>(), n = items.length > 900 ? 6 : 1;
    for (const m of items) { const k = slice(m.elements[12], m.elements[14], n), l = slices.get(k); if (l) l.push(m); else slices.set(k, [m]); }
    return [...slices.values()].map((list) => {
      const mesh = new THREE.InstancedMesh(plane, material, list.length);
      let tall = 0;
      list.forEach((m, i) => { mesh.setMatrixAt(i, m); tall = Math.max(tall, Math.hypot(m.elements[4], m.elements[5], m.elements[6]) * Math.hypot(this.width, this.height)); });
      mesh.frustumCulled = false; mesh.userData.filled = true;
      if (n > 1) mesh.userData.cover = cover(list.length, (i, out) => out.setFromMatrixPosition(list[i]), tall);
      mesh.renderOrder = 6.5; // before the distant mountains
      mesh.layers.enable(LAYER_REFLECT);
      return mesh;
    });
  }
}

const cell = (x: number, z: number) => Math.floor(x / 4) * 4096 + Math.floor(z / 4);

/** Where the player stands. Levels of detail must agree between the eyes, the mirror and the shadow pass. */
const viewer = new THREE.Vector3();

interface Group { items: THREE.Matrix4[]; pos: Float32Array; meshes: THREE.InstancedMesh[]; from: number; range: number; /** The items in range, by number. */ near: number[]; /** It casts no shadow. */ plain: boolean; mirrored: boolean; size: number }

export class Scatter {
  readonly group = new THREE.Group();
  private groups: Group[] = [];
  private cards = new Map<string, Impostor>();
  private last = new THREE.Vector3(1e9, 0, 0);
  /** Trunks and big stones that stand in the water, in cells of four metres. A hull runs into them. */
  private posts = new Map<number, { x: number; z: number; r: number }[]>();

  constructor(private renderer: THREE.WebGLRenderer, private q: Quality, private ground: (x: number, z: number) => number, private snow = 0) {}

  async add(def: ScatterDef, seed: number) {
    const lods = isGrass(def.model) ? GRASS_LOD_RANGE.map((from, i) => ({ from, name: `${def.model}#${i}` })) : [{ from: 0, name: def.model }];
    const model = await loadModel(lods[0].name), r = rng(seed), items: THREE.Matrix4[] = [];
    // Trees shape the view, so weak hardware loses few of them. Small plants thin out first.
    const spacing = def.spacing / Math.sqrt(def.kind === 'tree' ? Math.max(this.q.density, 0.6) : this.q.density);
    const [r0, r1] = def.radius, n = Math.ceil(r1 / spacing);
    const up = new THREE.Vector3(0, 1, 0), nrm = new THREE.Vector3(), qa = new THREE.Quaternion(), qb = new THREE.Quaternion();
    for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) {
      const x = (i + r() * 0.95) * spacing, z = (j + r() * 0.95) * spacing, pick = r(), spin = r() * 6.283, size = r();
      const d = Math.hypot(x, z);
      if (d < r0 || d > r1) continue;
      const h = this.ground(x, z);
      if (pick >= def.density(x, z, h)) continue;
      const afloat = def.floats && h < 0;
      if (afloat) nrm.copy(up);
      else nrm.set(this.ground(x - 0.4, z) - this.ground(x + 0.4, z), 0.8, this.ground(x, z - 0.4) - this.ground(x, z + 0.4)).normalize();
      qa.setFromUnitVectors(up, nrm.lerp(up, 1 - (def.align ?? 0)).normalize());
      qb.setFromAxisAngle(up, spin);
      const s = def.scale[0] + (def.scale[1] - def.scale[0]) * size * size;
      items.push(new THREE.Matrix4().compose(new THREE.Vector3(x, (afloat ? 0 : h) - (def.sink ?? 0) * s, z), qa.multiply(qb), new THREE.Vector3(s, s, s)));
    }
    if (!items.length) return;
    if (def.kind !== 'plant') this.stake(items, def, model);
    const pictured = def.kind === 'tree' || def.impostor;
    const range = def.kind === 'tree' ? this.q.treeMeshDistance : def.impostor ? this.q.treeMeshDistance * 0.7 : (def.far ?? 60) * (this.q.name === 'low' ? 0.6 : 1);
    if (pictured) {
      const key = def.model + (def.tint ?? '');
      let card = this.cards.get(key);
      if (!card) this.cards.set(key, (card = new Impostor(this.renderer, model, tintOf(def), this.q.name === 'low' ? 256 : 384, this.snow)));
      this.group.add(...card.mesh(items, { value: range }));
    }
    const pos = new Float32Array(items.length * 3);
    items.forEach((m, i) => { pos[i * 3] = m.elements[12]; pos[i * 3 + 1] = m.elements[13]; pos[i * 3 + 2] = m.elements[14]; });
    let wet = 0;
    for (let i = 0; i < items.length; i++) if (pos[i * 3 + 1] < 0.05) wet++;
    const submerged = wet > items.length * 0.02;
    for (const [i, lod] of lods.entries()) {
      const to = Math.min(range, lods[i + 1]?.from ?? range);
      if (to <= lod.from) continue;
      let most = 0;
      for (let a = 0; a < items.length && a < 900; a += 7) {
        let c = 0;
        for (let k = 0; k < items.length; k++) { const d = Math.hypot(pos[k * 3] - pos[a * 3], pos[k * 3 + 2] - pos[a * 3 + 2]); if (d < to && d >= lod.from) c++; }
        most = Math.max(most, c);
      }
      const cap = Math.min(items.length, Math.ceil(most * 1.5) + 40);
      const meshes = parts(i ? await loadModel(lod.name) : model, def, this.snow).map((p) => {
        const mesh = new THREE.InstancedMesh(p.geometry, p.material, cap);
        mesh.count = 0; mesh.userData.filled = true;
        mesh.frustumCulled = false;
        mesh.castShadow = def.castShadow ?? def.kind !== 'plant';
        mesh.receiveShadow = true;
        mesh.renderOrder = 1 + i;
        if (submerged) mesh.layers.enable(LAYER_REFRACT);
        if (def.kind !== 'plant') mesh.layers.enable(LAYER_REFLECT);
        this.group.add(mesh);
        return mesh;
      });
      const size = Math.max(...meshes.map((m) => { m.geometry.computeBoundingSphere(); const b = m.geometry.boundingSphere!; return b.center.length() + b.radius; })) * def.scale[1];
      this.groups.push({ items, pos, meshes, from: lod.from, range: to, near: [], plain: meshes.every((m) => !m.castShadow), mirrored: meshes.some((m) => m.layers.isEnabled(LAYER_REFLECT)), size });
    }
    this.last.x = 1e9;
  }

  private stake(items: THREE.Matrix4[], def: ScatterDef, model: THREE.Object3D) {
    const box = new THREE.Box3().setFromObject(model), wide = def.kind === 'tree' ? 0 : Math.min(box.max.x - box.min.x, box.max.z - box.min.z) * 0.4;
    for (const m of items) {
      const e = m.elements, s = Math.hypot(e[4], e[5], e[6]), y = e[13];
      if (y > 0.3 || y + box.max.y * s < -0.12) continue;
      const key = cell(e[12], e[14]), list = this.posts.get(key), post = { x: e[12], z: e[14], r: def.kind === 'tree' ? Math.min(0.5, 0.05 + 0.022 * box.max.y * s) : wide * s };
      if (list) list.push(post); else this.posts.set(key, [post]);
    }
  }
  /** Does a trunk or a stone stand in the water here? */
  blocked(x: number, z: number) {
    for (const dx of [-2, 2]) for (const dz of [-2, 2]) for (const p of this.posts.get(cell(x + dx, z + dz)) ?? []) if ((p.x - x) ** 2 + (p.z - z) ** 2 < p.r * p.r) return true;
    return false;
  }

  /** Free the pictures of trees. The meshes go with the group. */
  dispose() { for (const c of this.cards.values()) { c.color.dispose(); c.normal.dispose(); } this.cards.clear(); }

  /**
   * Refill the detailed instances when the player has moved. Plants that cast no shadow are filled in only
   * where the player looks, so a turn of the head refills those.
   */
  update(p: THREE.Vector3, v: View) {
    const { eye, look } = v;
    const moved = p.distanceTo(this.last) >= 2, turned = moved || look.angleTo(this.facing) > TURN || eye.distanceTo(this.from) > STEP;
    if (!turned) return;
    if (moved) { this.last.copy(p); viewer.copy(p); }
    this.facing.copy(look); this.from.copy(eye);
    for (const g of this.groups) {
      if (moved) {
        const cap = g.meshes[0].instanceMatrix.count, near: number[] = (g.near = []);
        for (let i = 0; i < g.items.length && near.length < cap; i++) {
          const dx = g.pos[i * 3] - p.x, dz = g.pos[i * 3 + 2] - p.z, d2 = dx * dx + dz * dz;
          if (d2 < g.range * g.range && d2 >= g.from * g.from) near.push(i);
        }
      } else if (!g.plain) continue;
      let n = 0;
      for (const i of g.near) {
        if (g.plain && !sees(v, g.pos[i * 3], g.pos[i * 3 + 1], g.pos[i * 3 + 2], g.size, g.mirrored)) continue;
        for (const m of g.meshes) m.setMatrixAt(n, g.items[i]);
        n++;
      }
      for (const m of g.meshes) { m.count = n; m.instanceMatrix.needsUpdate = true; }
    }
  }
  private facing = new THREE.Vector3(0, 1, 0); private from = new THREE.Vector3(1e9, 0, 0);
}
