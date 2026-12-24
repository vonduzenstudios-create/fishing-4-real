import * as THREE from 'three';
import { rng, smoothstep } from '../../../core/math';
import { G, LAYER_REFLECT, LAYER_REFRACT } from '../../../render/globals';
import type { BuildContext } from '../../types';
import { dolphin, egret, fireflies, macaw, morphos } from './creatures';
import { DECK, dry, forest, open } from './shape';

/** 0 by day, 1 at night. */
const dark = () => smoothstep(0.02, -0.1, G.uSunDir.value.y);

export function buildWildlife(ctx: BuildContext) {
  macaws(ctx); boto(ctx); fisher(ctx); butterflies(ctx); lights(ctx);
}

/** Macaws live in pairs. Now and then one flies over the lake, high above the trees, and one hears it first. */
function macaws(ctx: BuildContext) {
  const r = rng(31), birds = [macaw(), macaw()];
  for (const b of birds) { b.mesh.layers.enable(LAYER_REFLECT); b.mesh.visible = false; ctx.scene.add(b.mesh); }
  let wait = 14, along = 0, calls = 0, next = 0;
  const from = new THREE.Vector3(), dir = new THREE.Vector3(), LENGTH = 340, SPEED = 13;
  ctx.onUpdate((dt, time) => {
    if (wait > 0) {
      wait -= dt; if (wait > 0) return;
      if (dark() > 0.3) { wait = 40; return; }
      const a = r() * Math.PI * 2, off = (r() - 0.5) * 50; dir.set(Math.sin(a), 0, Math.cos(a));
      from.set(-dir.x * LENGTH / 2 + dir.z * off, 25 + r() * 8, -dir.z * LENGTH / 2 - dir.x * off - 22); along = 0; calls = 0; next = 0.22 + r() * 0.1;
    }
    along += dt * SPEED;
    const done = along > LENGTH; if (done) wait = 50 + r() * 90;
    birds.forEach((b, i) => {
      const m = b.mesh, s = along - i * 2.6; m.visible = !done;
      m.position.copy(from).addScaledVector(dir, s); m.position.x += dir.z * i * 1.5; m.position.z -= dir.x * i * 1.5; m.position.y += Math.sin(time * 0.7 + i * 2) * 0.5 + i * 0.5;
      const beat = time * (17.5 + i * 0.8) + i * 1.7, up = Math.sin(beat); m.position.y -= up * 0.03;
      b.flap.x = 0.12 + 0.62 * up; b.flap.y = -0.12 + 0.42 * Math.sin(beat - 1.1);
      m.rotation.set(0, Math.atan2(dir.x, dir.z) + Math.sin(time * 0.4 + i) * 0.05, Math.sin(time * 0.5 + i * 2) * 0.12);
    });
    if (!done && calls < 3 && along > LENGTH * next) { const p = birds[calls % 2].mesh.position; ctx.sound('macaw', p.x, p.y, p.z, 0.5); calls++; next += 0.13 + r() * 0.12; }
  });
}

/** A pink river dolphin comes up to breathe, two or three times along its way, and is gone again for a minute. */
function boto(ctx: BuildContext) {
  const r = rng(8), bend = { value: 0 }, { mesh } = dolphin(bend), dir = new THREE.Vector3(), at = new THREE.Vector3();
  mesh.layers.enable(LAYER_REFLECT); mesh.layers.enable(LAYER_REFRACT); mesh.visible = false; mesh.rotation.order = 'YXZ'; ctx.scene.add(mesh);
  const ROLL = 2.6; let wait = 22, t = -1, breaths = 0, blown = false;
  const place = () => {
    for (let i = 0; i < 30; i++) {
      const a = r() * 6.283, d = 13 + r() * 20, x = Math.sin(a) * d, z = -5 - Math.cos(a) * d, w = r() * 6.283;
      at.set(x, 0, z); dir.set(Math.sin(w), 0, Math.cos(w));
      if ([-3, 0, 4, 9, 14].every((s) => { const u = x + dir.x * s, v = z + dir.z * s; return open(u, v) > 1.5 && ctx.ground(u, v) < -2 && Math.hypot(u, v + 4) > 9; })) return true;
    }
    return false;
  };
  ctx.onUpdate((dt) => {
    if (t < 0) {
      wait -= dt; if (wait > 0) return;
      if (breaths === 0) { if (!place()) { wait = 5; return; } breaths = 2 + Math.floor(r() * 2); }
      t = 0; blown = false; mesh.visible = true;
    }
    t += dt / ROLL;
    // The head comes up first, then the back rolls over, then the tail follows it down.
    const u = Math.min(t, 1), roll = u * 2 - 1;
    mesh.position.set(at.x + dir.x * u * 2.6, -0.09 - 0.62 * roll * roll, at.z + dir.z * u * 2.6);
    mesh.rotation.set(roll * 0.62, Math.atan2(dir.x, dir.z), 0); bend.value = 0.24 * (1 - roll * roll) + 0.05;
    if (!blown && u > 0.3) { blown = true; ctx.sound('river-dolphin', mesh.position.x, 0.1, mesh.position.z, 0.7); }
    if (t < 1) return;
    t = -1; mesh.visible = false; breaths--; at.addScaledVector(dir, 5.5 + r() * 2); wait = breaths > 0 ? 3.5 + r() * 3 : 45 + r() * 60;
  });
}

/** A great egret stands in the shallows of the islet and waits. It walks a step or turns its head once in a while. */
function fisher(ctx: BuildContext) {
  const { mesh } = egret(); let best = new THREE.Vector3(), score = 1e9;
  // Knee-deep water, off to the side of the landing.
  for (let a = 0; a < 6.28; a += 0.05) for (let d = 7; d < 15; d += 0.2) {
    const x = Math.sin(a) * d - 1, z = 19 - Math.cos(a) * d * 1.3, h = ctx.ground(x, z), s = Math.abs(h + 0.13) * 20 + Math.abs(Math.hypot(x, z - 8) - 9) + (x > -4.5 ? 20 : 0);
    if (s < score) { score = s; best = new THREE.Vector3(x, h, z); }
  }
  mesh.position.copy(best); mesh.castShadow = mesh.receiveShadow = true; mesh.layers.enable(LAYER_REFLECT); mesh.layers.enable(LAYER_REFRACT); ctx.scene.add(mesh);
  const r = rng(5); let turn = Math.PI + 0.6, aim = turn, wait = 6;
  ctx.onUpdate((dt) => {
    wait -= dt; if (wait < 0) { wait = 7 + r() * 16; aim = Math.PI + 0.3 + (r() - 0.5) * 1.9; }
    turn += (aim - turn) * Math.min(1, dt * 1.4); mesh.rotation.y = turn; mesh.visible = dark() < 0.6;
  });
}

/** Blue morphos: slow, uneven wing beats along the shore, with short glides that show the blue. */
function butterflies(ctx: BuildContext) {
  const COUNT = 6, r = rng(77), { mesh, phase } = morphos(COUNT), q = new THREE.Object3D(); ctx.scene.add(mesh); q.rotation.order = 'YXZ';
  const all = Array.from({ length: COUNT }, (_, i) => ({ home: new THREE.Vector3(i < 3 ? -4 + r() * 8 : -12 + r() * 24, 0, i < 3 ? 1 + r() * 8 : 4 + r() * 24), seed: r() * 100, beat: r() * 6, x: 0, z: 0, yaw: 0 }));
  ctx.onUpdate((dt, time) => {
    mesh.visible = dark() < 0.2; if (!mesh.visible) return;
    all.forEach((b, i) => {
      const t = time * 0.23 + b.seed, x = b.home.x + 4.2 * Math.sin(t) + 1.7 * Math.sin(t * 2.7 + 1) + 0.25 * Math.sin(t * 13), z = b.home.z + 3.6 * Math.cos(t * 0.8) + 1.5 * Math.sin(t * 2.1) + 0.25 * Math.cos(t * 11);
      const glide = smoothstep(0.55, 0.8, Math.sin(time * 0.9 + b.seed)); b.beat += dt * 13 * (1 - 0.85 * glide);
      const flap = Math.sin(b.beat), base = Math.max(ctx.ground(x, z), Math.abs(x) < DECK.x1 + 0.6 && z < DECK.z1 ? DECK.y : 0);
      const yaw = Math.atan2(x - b.x, z - b.z); if (dt > 0) b.yaw += Math.atan2(Math.sin(yaw - b.yaw), Math.cos(yaw - b.yaw)) * Math.min(1, dt * 6); b.x = x; b.z = z;
      phase.setX(i, 0.35 + 0.95 * flap * (1 - 0.7 * glide));
      q.position.set(x, base + 1.35 + 0.55 * Math.sin(t * 1.9) + 0.25 * Math.sin(t * 4.3 + 2) - 0.05 * flap, z); q.rotation.set(-0.15, b.yaw, 0.25 * Math.sin(t * 5)); q.updateMatrix(); mesh.setMatrixAt(i, q.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true; phase.needsUpdate = true;
  });
}

/** Fireflies along the edge of the forest and over the islet. */
function lights(ctx: BuildContext) {
  const r = rng(13), places: [number, number, number][] = [];
  for (let i = 0; i < 6000 && places.length < 420; i++) {
    const a = r() * 6.283, d = 5 + 60 * r(), x = Math.sin(a) * d, z = Math.cos(a) * d, o = open(x, z);
    const near = Math.max(forest(x, z) * smoothstep(-16, -5, o), dry(x, z) * 0.7); if (r() > near) continue;
    places.push([x, Math.max(ctx.ground(x, z), 0) + 0.5 + 3.2 * r() * r(), z]);
  }
  const { mesh, dark: glow } = fireflies(places); mesh.layers.enable(LAYER_REFLECT); ctx.scene.add(mesh);
  ctx.onUpdate(() => { glow.value = dark(); mesh.visible = glow.value > 0.01; });
}
