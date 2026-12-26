/** Shows boats by themselves, in the light of the game. Used by tools/boat.mjs, or open /tools/boat.html?id=kayak-wren */
import * as THREE from 'three';
import { boats } from '../src/content/registry';
import { pickQuality } from '../src/core/quality';
import { buildBoat } from '../src/render/boats/index';
import { G } from '../src/render/globals';
import { bakeNoise2D } from '../src/render/noise';
import { Sky } from '../src/render/sky';
import { setSharedNoise } from '../src/render/surface';
import { installToneMapping } from '../src/render/tonemap';
import { deckOf, eyesAt } from '../src/sim/deck';

const q = new URLSearchParams(location.search), num = (k: string, d: number) => Number(q.get(k) ?? d);
installToneMapping();
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setSize(innerWidth, innerHeight); renderer.toneMapping = THREE.CustomToneMapping;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
document.body.append(renderer.domElement);
setSharedNoise(bakeNoise2D(renderer));
const sky = new Sky(renderer, { ...pickQuality(), skySize: 128, cloudSteps: 16, shadowSize: 2048 }), scene = new THREE.Scene();
sky.setTime(num('lat', 45), 172, num('hour', 15.5)); sky.bakeNow();
scene.environment = sky.environment.value; scene.background = new THREE.Color(q.get('bg') ?? '#6d7b7d'); scene.add(sky.sun, sky.sun.target);

const ids = (q.get('id') ?? 'all') === 'all' ? [...boats.keys()] : q.get('id')!.split(','), view = q.get('view') ?? 'three', LIFT = 3;
let x = 0; const all = new THREE.Box3();
for (const id of ids) {
  const def = boats.get(id); if (!def) throw new Error(`There is no boat called ${id}`);
  const m = buildBoat(def); m.move({ dt: 0.1, power: 0.2, lever: 0.3, rudder: num('rudder', 0), on: true });
  if (m.paddle && def.drive === 'paddle') { const s = deckOf(def).helm; m.paddle.position.set(0, s.seat! + 0.36, s.z - 0.42); m.paddle.rotation.set(0.2, 0.3, 0.35); }
  if (m.screen) { const g = m.screen.canvas.getContext('2d')!; g.fillStyle = '#0b2b4a'; g.fillRect(0, 0, 384, 240); g.fillStyle = '#c98a3a'; g.fillRect(0, 170, 384, 70); m.screen.shown(1); }
  m.group.position.set(x + def.beam / 2, LIFT, 0); x += def.beam + 0.6; scene.add(m.group);
  all.expandByPoint(m.group.position.clone().add(new THREE.Vector3(-def.beam / 2, -def.draught, -def.length / 2))).expandByPoint(m.group.position.clone().add(new THREE.Vector3(def.beam / 2, 1, def.length / 2)));
  if (view === 'helm') { scene.userData.eye = m.group.position.clone().add(new THREE.Vector3(deckOf(def).helm.x, eyesAt(deckOf(def)), deckOf(def).helm.z)); }
}
const mid = all.getCenter(new THREE.Vector3()), size = all.getSize(new THREE.Vector3()).length(), camera = new THREE.PerspectiveCamera(view === 'helm' ? 62 : 24, innerWidth / innerHeight, 0.05, 200), zoom = num('zoom', 1);
const dirs: Record<string, [number, number, number]> = { three: [0.75, 0.42, -1], side: [1, 0.08, 0], front: [0.12, 0.12, -1], rear: [0.6, 0.45, 1], top: [0.001, 1, 0.0], below: [0.7, -0.5, -0.7] };
if (q.has('z')) mid.set(mid.x + num('x', 0), LIFT + num('y', 0.3), num('z', 0));
if (view === 'helm') { camera.position.copy(scene.userData.eye); camera.rotation.set((num('pitch', -22) * Math.PI) / 180, (-num('yaw', 0) * Math.PI) / 180, 0, 'YXZ'); }
else { camera.position.copy(mid).addScaledVector(new THREE.Vector3(...dirs[view]).normalize(), (size * 1.55) / zoom); camera.lookAt(mid); }
sky.update(0, mid); sky.sun.target.position.copy(mid); sky.sun.position.copy(mid).addScaledVector(G.uSunDir.value, 50);
renderer.toneMappingExposure = sky.exposure * num('exposure', 0.9);
scene.traverse((o) => { if (!(o as THREE.Mesh).isMesh) return; });
renderer.render(scene, camera); renderer.render(scene, camera);
Object.assign(window, { done: true, info: renderer.info.render });
