/** Shows how fish of any size are held, seen by the angler, without a location. Used by tools/hold.mjs. ?id=rainbow-trout:1.1,arapaima:90 */
import * as THREE from 'three';
import { species } from '../src/content/registry';
import { pickQuality } from '../src/core/quality';
import { rng } from '../src/core/math';
import { Fish } from '../src/sim/fish';
import { FishModel } from '../src/render/fishModel';
import { G } from '../src/render/globals';
import { Hand } from '../src/render/hands';
import { Hold, type Angler } from '../src/render/hold';
import { bakeNoise2D } from '../src/render/noise';
import { Sky } from '../src/render/sky';
import { setSharedNoise } from '../src/render/surface';
import { installToneMapping } from '../src/render/tonemap';

const q = new URLSearchParams(location.search), num = (k: string, d: number) => Number(q.get(k) ?? d);
installToneMapping();
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setSize(innerWidth, innerHeight); renderer.toneMapping = THREE.CustomToneMapping; renderer.autoClear = false;
document.body.append(renderer.domElement);
setSharedNoise(bakeNoise2D(renderer));
const sky = new Sky(renderer, { ...pickQuality(), skySize: 128, cloudSteps: 16, shadowSize: 1024 });
sky.setTime(45, 172, num('hour', 15)); sky.bakeNow(); sky.update(0, new THREE.Vector3());
const views = (q.get('view') ?? 'eye').split(','), list = q.get('id')!.split(',').flatMap((x) => views.map((v) => `${x}@${v}`)), cols = num('cols', Math.ceil(Math.sqrt(list.length))), rows = Math.ceil(list.length / cols), w = innerWidth / cols, h = innerHeight / rows;
/** The view `eye` is what the angler sees. The others look at the hands from outside. Several views stand side by side. */
const zoom = num('zoom', 1);
for (const [i, item] of list.entries()) {
  const [what, view] = item.split('@'), [id, kg] = what.split(':'), s = species.get(id); if (!s) throw new Error(`There is no fish called ${id}`);
  const scene = new THREE.Scene(), fish = new Fish(s, Number(kg ?? s.weight.common), rng(3)), model = new FishModel(s), hands = await Promise.all([Hand.load('left', renderer), Hand.load('right', renderer)]);
  scene.environment = sky.environment.value; scene.background = new THREE.Color('#5b6a6c');
  const sun = new THREE.DirectionalLight(G.uSunColor.value, 1); sun.position.set(-2, 6, 4); scene.add(sun);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(6, 6).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#6b675c', roughness: 0.9 })); floor.position.y = 0.05; scene.add(floor);
  scene.add(model.group, ...hands.map((x) => x.group));
  model.group.position.set(0, 0, -2);
  const none = () => {}, rig = new THREE.Object3D(), a: Angler = { eye: new THREE.Vector3(0, 1.71, 0), yaw: 0, pitch: (num('pitch', -12) * Math.PI) / 180, rig, real: null, stand: () => 0.05, bed: () => 0.05, hole: null };
  const hold = new Hold(fish, model, [hands[0].bones, hands[1].bones], a, { drip: none, struggle: none, splash: none, touch: none });
  if (hold.kind === 'ground') a.eye.y = 1.02;
  const t0 = performance.now();
  for (let t = 0; t < num('t', 3); t += 1 / 60) hold.update(1 / 60, a);
  (window as never as { ms: number }).ms = performance.now() - t0;
  hands.forEach((x, k) => {
    const g = hold.hand(k as 0 | 1); x.group.visible = g.weight > 0; g.matrix.decompose(x.group.position, x.group.quaternion, new THREE.Vector3()); x.pose(g.pose); x.group.updateMatrixWorld(true);
    x.arm(new THREE.Vector3(k ? 0.19 : -0.19, a.eye.y - 0.25, 0.05), new THREE.Vector3(k ? 0.55 : -0.55, -1, 0));
  });
  const cam = new THREE.PerspectiveCamera(62, w / h, 0.02, 50), at = hold.pos.clone(), hand = hands[num('hand', 0)].group.position;
  if (view === 'eye') { cam.position.copy(a.eye); cam.rotation.set(a.pitch, 0, 0); if (zoom > 1) { cam.fov = 62 / zoom; cam.lookAt(q.has('hand') ? hand : at); cam.updateProjectionMatrix(); } }
  else {
    const from: Record<string, [number, number, number]> = { front: [0, 0.1, -1], below: [0, -1, 0.25], left: [-1, 0.1, 0.1], right: [1, 0.1, 0.1], top: [0, 1, 0.1], near: [0.15, 0.25, 1] }, d = new THREE.Vector3(...from[view]).normalize();
    const focus = q.has('hand') ? hand : at; cam.fov = 30; cam.updateProjectionMatrix(); cam.position.copy(focus).addScaledVector(d, (q.has('hand') ? 0.5 : Math.max(0.5, fish.length * 2.2)) / zoom); cam.lookAt(focus);
  }
  renderer.toneMappingExposure = sky.exposure * 0.8;
  const x = (i % cols) * w, y = innerHeight - (Math.floor(i / cols) + 1) * h;
  for (let k = 0; k < 4; k++) { model.submerged(false); model.paint(renderer); model.group.traverse((o) => o.layers.enable(0)); renderer.setViewport(x, y, w, h); renderer.setScissor(x, y, w, h); renderer.setScissorTest(true); renderer.clear(); renderer.render(scene, cam); }
  if (q.has('log')) console.log(id, hold.kind, fish.length.toFixed(2), JSON.stringify([hold.hand(0).pose, hold.hand(1).pose], (_k, v) => (typeof v === 'number' ? +v.toFixed(2) : v)));
}
Object.assign(window, { done: true, info: { ms: (window as never as { ms: number }).ms } });
