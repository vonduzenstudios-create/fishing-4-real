/** Shows fish models by themselves, in the light of the game. Used by tools/fish.mjs, or open /tools/fish.html?id=nile-perch */
import * as THREE from 'three';
import type { FishForm, FishLook } from '../src/content/fishLook';
import { species } from '../src/content/registry';
import { G } from '../src/render/globals';
import { bakeNoise2D } from '../src/render/noise';
import { FishModel } from '../src/render/fishModel';
import { Sky } from '../src/render/sky';
import { setSharedNoise } from '../src/render/surface';
import { installToneMapping } from '../src/render/tonemap';
import { pickQuality } from '../src/core/quality';

const EXAMPLES: Partial<Record<FishForm, Partial<FishLook>>> = {
  perch: { depth: 0.3, width: 0.13, adipose: false }, deep: { depth: 0.42, width: 0.13, adipose: false }, cod: { depth: 0.22, width: 0.14, adipose: false, back: '#5c5434', flank: '#a39a6c', finColor: '#6d6440', shine: 0.3, marks: [{ type: 'blotches', color: '#4a3d1f', size: 0.05, density: 0.5, strength: 0.6 }] },
  catfish: { depth: 0.17, width: 0.17, adipose: true, back: '#3b3a33', flank: '#77715f', belly: '#d8d2c0', finColor: '#4a473d', shine: 0.1 }, flatfish: { depth: 0.42, width: 0.075, adipose: false, back: '#3f3a27', flank: '#5f5638', belly: '#ece8dc', finColor: '#5a5136', shine: 0.1, marks: [{ type: 'blotches', color: '#2f2a18', size: 0.05, density: 0.4, strength: 0.6 }] },
  pike: { depth: 0.155, width: 0.1, adipose: false, back: '#3f4a22', flank: '#7a8443', belly: '#e6e2c4', finColor: '#8a6a34', shine: 0.35, spots: { color: '#d9d79a', density: 0.7, size: 0.8, from: 0.25 }, teeth: 0.4 }, eel: { depth: 0.13, width: 0.11, adipose: false, back: '#3f3a22', flank: '#7d7044', belly: '#d8cfae', finColor: '#5e5432', shine: 0.15, marks: [{ type: 'blotches', color: '#2b2615', size: 0.035, density: 0.5, strength: 0.75 }] },
  tuna: { depth: 0.19, width: 0.11, adipose: false, back: '#1d4a52', flank: '#c5ced0', belly: '#f2f3f0', finColor: '#6d7672', shine: 1, marks: [{ type: 'bars', color: '#0c1c22', count: 26, width: 0.42, strength: 0.9, down: 0.62, wave: 1 }] }, tarpon: { depth: 0.24, width: 0.1, adipose: false, back: '#3f5a5a', flank: '#c9ced0', finColor: '#76807c', shine: 1 },
  arapaima: { depth: 0.165, width: 0.125, adipose: false, back: '#3b4238', flank: '#7b7d6c', belly: '#c9b9a2', finColor: '#4b3531', shine: 0.35, scaleEdge: { color: '#a3241c', strength: 0.9, from: 0.45 } },
};
const q = new URLSearchParams(location.search), num = (k: string, d: number) => Number(q.get(k) ?? d);
installToneMapping();
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setSize(innerWidth, innerHeight); renderer.toneMapping = THREE.CustomToneMapping;
document.body.append(renderer.domElement);
setSharedNoise(bakeNoise2D(renderer));
const sky = new Sky(renderer, { ...pickQuality(), skySize: 128, cloudSteps: 16, shadowSize: 1024 }), scene = new THREE.Scene();
sky.setTime(num('lat', 45), 172, num('hour', 15)); sky.bakeNow();
scene.environment = sky.environment.value;
scene.background = new THREE.Color(q.get('bg') ?? '#5b6a6c');
sky.sun.castShadow = false; scene.add(sky.sun, sky.sun.target);
sky.sun.position.copy(G.uSunDir.value).multiplyScalar(50); if (num('front', 1)) sky.sun.position.z = Math.abs(sky.sun.position.z) + 20;

// ?id=a,b,c puts them below each other. ?view=side|other|top|front|three, ?u=0.1&zoom=4 looks at one place, ?beat and ?effort bend the fish.
const ids = (q.get('id') ?? 'all') === 'all' ? [...species.keys()] : q.get('id')!.split(','), cols = num('cols', ids.length > 5 ? 2 : 1), rows = Math.ceil(ids.length / cols);
const cellW = 1.12, cellH = num('cell', 0.5), zoom = num('zoom', 1), w = cols * cellW, h = rows * cellH, aspect = innerWidth / innerHeight;
const half = Math.max(h, w / aspect) / 2 / zoom, camera = new THREE.PerspectiveCamera(12, aspect, 0.05, 100);
camera.position.set(zoom > 1 ? 0.5 - num('u', 0.5) : 0, 2 + (zoom > 1 ? num('y', 0) : 0), half / Math.tan((6 * Math.PI) / 180)); camera.lookAt(camera.position.x, camera.position.y, 0);
const turn: Record<string, [number, number]> = { side: [0, 0], other: [Math.PI, 0], top: [0, Math.PI / 2], below: [0, -Math.PI / 2], front: [-Math.PI / 2 + 0.25, 0.1], face: [-Math.PI / 2, 0], three: [-0.7, 0.2] };
const [yaw, tilt] = turn[q.get('view') ?? 'side'];
const models: FishModel[] = [];
ids.forEach((id, i) => {
  // `form:catfish` shows a plain example of a form that no fish uses yet.
  const base = species.get('mountain-whitefish')!, form = id.startsWith('form:') ? (id.slice(5) as FishForm) : null;
  const s = form ? { ...base, id, look: { ...base.look, ...EXAMPLES[form], form } } : species.get(id); if (!s) throw new Error(`There is no fish called ${id}`);
  const m = new FishModel(s), holder = new THREE.Group();
  m.group.position.set(((i % cols) - (cols - 1) / 2) * cellW, 2 + ((rows - 1) / 2 - Math.floor(i / cols)) * cellH, 0);
  models.push(m);
  for (let k = 0; k < 60; k++) m.pose(num('beat', 1.2), num('effort', 0));
  m.group.rotation.set(tilt, yaw, 0, 'XYZ'); holder.add(m.group); scene.add(holder);
});
sky.update(0, new THREE.Vector3()); sky.sun.target.position.set(0, 2, 0); sky.sun.position.copy(G.uSunDir.value).multiplyScalar(50); if (num('front', 1)) sky.sun.position.z = Math.abs(sky.sun.position.z) + 20;
renderer.toneMappingExposure = sky.exposure * num('exposure', 0.8);
// The close-up textures take three frames. Only the last picture counts.
for (let k = 0; k < 4; k++) { for (const m of models) { m.submerged(!!num('far', 0)); m.paint(renderer); m.group.traverse((o) => o.layers.enable(0)); } renderer.render(scene, camera); }
Object.assign(window, { done: true, info: renderer.info.render });
