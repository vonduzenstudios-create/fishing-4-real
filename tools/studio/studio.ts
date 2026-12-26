/** The photo studio of the shop and the journal. tools/shop.mjs asks for one picture after the other with `window.shoot(id)`. */
import '@fontsource/barlow/500.css';
import '@fontsource/barlow-condensed/600.css';
import * as THREE from 'three';
import { boats, species, tackle } from '../../src/content/registry';
import type { BoatDef } from '../../src/content/types';
import { pickQuality } from '../../src/core/quality';
import { buildBoat } from '../../src/render/boats/index';
import { FishModel } from '../../src/render/fishModel';
import { G } from '../../src/render/globals';
import { bakeNoise2D } from '../../src/render/noise';
import { Sky } from '../../src/render/sky';
import { setSharedNoise } from '../../src/render/surface';
import { installToneMapping } from '../../src/render/tonemap';
import { deckOf } from '../../src/sim/deck';
import { shotOf, type Shot } from './models';

/** Twice the size of the picture that is kept. */
const W = 1280, H = 800;
await Promise.all(['600 40px "Barlow Condensed"', '500 40px Barlow'].map((f) => document.fonts.load(f)));
installToneMapping();
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setSize(W, H); renderer.setClearColor(0, 0); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
document.body.append(renderer.domElement);
setSharedNoise(bakeNoise2D(renderer));
// The materials of the fish read the light of the world, so there has to be some.
const sky = new Sky(renderer, { ...pickQuality(), skySize: 128, cloudSteps: 8, shadowSize: 512 });
sky.setTime(45, 172, 15); sky.bakeNow(); sky.update(0, new THREE.Vector3());

/** A dark room with a large soft light above, one on each side, and a floor that is a little warm. */
function room() {
  const s = new THREE.Scene(), box = (w: number, h: number, d: number, x: number, y: number, z: number, c: string, k: number) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide })); m.position.set(x, y, z); s.add(m); return m; };
  box(20, 20, 20, 0, 0, 0, '#5a666a', 0.75); box(9, 0.1, 6, 0, 9, 1.5, '#ffffff', 7); box(0.1, 9, 4.5, -9, 2, 3.5, '#e4f1ff', 4.2); box(0.1, 8, 3, 9, 2, 1, '#ffe6c4', 3.4); box(5, 1.2, 0.1, 1.5, 5, 9.4, '#ffffff', 5); box(20, 0.1, 20, 0, -9.8, 0, '#8a7a66', 0.55); box(1.2, 7, 0.1, -5, 1, -9, '#ffffff', 3); box(7, 3.4, 0.1, -2.5, -0.5, 9.6, '#f4f8ff', 2.6);
  return new THREE.PMREMGenerator(renderer).fromScene(s, 0.02).texture;
}
const env = room(), scene = new THREE.Scene(); scene.environment = env;
const key = new THREE.DirectionalLight('#fff4e2', 2.1), rim = new THREE.DirectionalLight('#cfe6ff', 1.3); key.position.set(-1.6, 5.4, 3.2); rim.position.set(3, 3, -3); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0004; key.shadow.normalBias = 0.01;
Object.assign(key.shadow.camera, { left: -1.4, right: 1.4, top: 1.4, bottom: -1.4, near: 0.5, far: 14 });
scene.add(key, key.target, rim, rim.target);
const camera = new THREE.PerspectiveCamera(14, W / H, 0.1, 50);

/** A boat from the front and a little above, as large as the tackle, because the lamps and their shadows are set for that. */
function boatShot(def: BoatDef): Shot {
  const m = buildBoat(def), helm = deckOf(def).helm; m.move({ dt: 0.1, power: 0, lever: 0, rudder: 0, on: false });
  if (m.paddle && def.drive === 'paddle') { m.paddle.position.set(0, helm.seat! + 0.3, helm.z - 0.42); m.paddle.rotation.set(0.1, 0.35, 0.12); }
  m.group.scale.setScalar(2 / def.length);
  return { object: m.group, turn: [0.3, 0.98, 0], fill: 0.9 };
}

function shoot(id: string, look: { turn?: [number, number, number]; fill?: number } = {}) {
  const t = tackle.get(id), s = species.get(id), b = boats.get(id);
  if (!t && !s && !b) throw new Error(`There is nothing called ${id}`);
  let shot: Shot;
  if (s) {
    const m = new FishModel(s); for (let k = 0; k < 60; k++) m.pose(1.15, 0.12);
    // The game holds a flatfish by its edge. Here its marbled side faces the camera.
    shot = { object: m.group, turn: [m.shape.flat ? Math.PI / 2 - 0.12 : 0.04, m.shape.flat ? 0 : -0.2, 0], fill: 0.98, paint: (r) => { m.submerged(false); m.paint(r); m.group.traverse((o) => o.layers.enable(0)); } };
    m.group.position.y = 2;
  } else shot = b ? boatShot(b) : shotOf(t!);
  const turned = new THREE.Group(), [rx, ry, rz] = look.turn ?? shot.turn ?? [0.1, -0.3, 0];
  // First its lean in the picture, then the turn away from the camera.
  shot.object.position.y = 0; turned.add(shot.object); turned.rotation.set(rx, ry, 0, 'XYZ'); const lean = new THREE.Group(); lean.add(turned); lean.rotation.z = rz; lean.position.y = 2; scene.add(lean); lean.updateMatrixWorld(true);
  renderer.toneMapping = s || b || (t?.type === 'bait' && t.look === 'fish') ? THREE.CustomToneMapping : THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = s ? 1.35 : b ? 1.1 : 0.86;
  // Fit it into the picture by its corners.
  const p = new THREE.Vector3(), corners: THREE.Vector3[] = [], fill = look.fill ?? shot.fill ?? 0.92, tan = Math.tan((camera.fov * Math.PI) / 360);
  lean.traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh || !m.visible) return; const a = m.geometry.attributes.position, step = Math.max(1, Math.floor(a.count / 1500)); for (let i = 0; i < a.count; i += step) corners.push(p.fromBufferAttribute(a as THREE.BufferAttribute, i).applyMatrix4(m.matrixWorld).clone()); });
  // What is near looks larger, so a long boat needs a few rounds until the camera stands right.
  camera.position.set(0, 2, 1e4);
  for (let k = 0; k < (b ? 6 : 1); k++) {
    const c = camera.position, min = new THREE.Vector2(1e9, 1e9), max = new THREE.Vector2(-1e9, -1e9);
    for (const q of corners) { const near = c.z / (c.z - q.z), x = (q.x - c.x) * near, y = (q.y - c.y) * near; min.set(Math.min(min.x, x), Math.min(min.y, y)); max.set(Math.max(max.x, x), Math.max(max.y, y)); }
    c.set(c.x + (min.x + max.x) / 2, c.y + (min.y + max.y) / 2, Math.max((max.x - min.x) / (W / H), max.y - min.y) / fill / 2 / tan);
  }
  camera.lookAt(camera.position.x, camera.position.y, 0);
  key.target.position.set(0, 2, 0); key.position.set(-1.6, 7.4, 3.2); rim.target.position.set(0, 2, 0); rim.position.set(3, 5, -3);
  G.uCaustics.value = 0;
  for (let k = 0; k < (shot.paint ? 5 : 1); k++) { shot.paint?.(renderer); scene.environment = env; renderer.render(scene, camera); }
  scene.remove(lean); lean.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) m.geometry.dispose(); });
  return renderer.domElement.toDataURL('image/png');
}
Object.assign(window, { shoot, tackleIds: [...tackle.keys()], boatIds: [...boats.keys()], fishIds: [...species.keys()], done: true });
