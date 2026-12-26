import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import { Object3D, Quaternion, Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { species } from '../src/content/registry';
import type { SpeciesDef } from '../src/content/types';
import { rng } from '../src/core/math';
import { FishModel } from '../src/render/fishModel';
import { PALM, Skeleton, touching, type Side } from '../src/render/grip';
import { Hold, type Angler } from '../src/render/hold';
import { Fish } from '../src/sim/fish';
import { freesRod, holdKind } from '../src/sim/hold';

const bones = {} as Record<Side, Skeleton>;
beforeAll(async () => {
  await MeshoptDecoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  for (const side of ['left', 'right'] as const) {
    const doc = await io.read(`public/assets/models/hand-${side}.glb`);
    bones[side] = new Skeleton(side, doc.getRoot().listNodes().map((n): [string, { p: Vector3; q: Quaternion }] => [n.getName(), { p: new Vector3(...n.getTranslation()), q: new Quaternion(...n.getRotation()) }]));
  }
});
const angler = (o: Partial<Angler> = {}): Angler => ({ eye: new Vector3(0, 1.7, 0), yaw: 0, pitch: -0.15, rig: new Object3D(), real: null, stand: () => 0.05, bed: () => 0.05, hole: null, ...o });
function land(s: SpeciesDef, weight: number, a: Angler) {
  const fish = new Fish(s, weight, rng(5)), model = new FishModel(s), n = { drip: 0, struggle: 0, splash: 0, touch: 0 };
  model.group.position.set(0, -0.05, -2.4);
  const count = (k: keyof typeof n) => () => { n[k]++; };
  const hold = new Hold(fish, model, [bones.left, bones.right], a, { drip: count('drip'), struggle: count('struggle'), splash: count('splash'), touch: count('touch') });
  const run = (time: number, each?: (k: number) => void) => { for (let k = 0, N = Math.round(time * 60); k < N; k++) { each?.((k + 1) / N); hold.update(1 / 60, a); } };
  return { hold, fish, model, run, n };
}
const nose = (h: Hold) => new Vector3(1, 0, 0).applyQuaternion(h.quat), back = (h: Hold) => new Vector3(0, 1, 0).applyQuaternion(h.quat);
/** A tracked hand with the palm up and the fingers forward, or as one holds a controller. */
function tracked(x: number, y: number, z: number, side: Side, how: 'up' | 'in' = 'up') {
  const o = new Object3D(), k = side === 'right' ? 1 : -1;
  o.position.set(x, y, z); o.quaternion.setFromAxisAngle(new Vector3(1, 0, 0), Math.PI / 2);
  if (how === 'up') o.quaternion.premultiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), -k * Math.PI / 2));
  o.updateMatrixWorld(true);
  return o;
}

describe('holding a fish', () => {
  it('fits the size of the fish', () => {
    const kind = (id: string, kg: number) => { const s = species.get(id)!; return holdKind(s, s.lengthK * Math.cbrt(kg), kg); };
    expect(kind('kajika', 0.02)).toBe('palm'); expect(kind('cutthroat-trout', 0.45)).toBe('one'); expect(kind('bull-trout', 5)).toBe('two'); expect(kind('nile-perch', 90)).toBe('ground');
    expect(freesRod('one')).toBe(false); expect(freesRod('two')).toBe(true);
  });

  it('puts the hands on every fish without a finger inside it', () => {
    const bad: string[] = [];
    for (const s of species.values()) for (const kg of [s.weight.common, s.weight.record]) {
      const { hold, run, fish, model } = land(s, kg, angler());
      run(3);
      expect(hold.stage).toBe('hold'); expect(model.group.position.toArray().every(Number.isFinite)).toBe(true);
      for (const i of [0, 1] as const) {
        const h = hold.hand(i); if (i === 1 && !hold.twoHands) { expect(h.weight).toBe(0); continue; }
        expect(h.weight).toBe(1);
        const local = hold.model.group.matrix.compose(hold.pos, hold.quat, new Vector3(1, 1, 1)).clone().invert().multiply(h.matrix), k = i ? 1 : -1;
        const palm = Math.min(...PALM.map(([x, y, z, r]) => hold.body.distance(new Vector3(x * k, y, z).applyMatrix4(local)) - r)), fingers = touching(i ? bones.right : bones.left, hold.body, local, h.pose);
        const name = `${s.id} ${kg} kg, ${hold.kind}, hand ${i}`, mm = (v: number) => (v * 1000).toFixed(1);
        if (Math.abs(palm) > 0.004) bad.push(`${name}: palm ${mm(palm)} mm away`);
        if (Math.min(...fingers) < -0.005) bad.push(`${name}: fingers ${fingers.map(mm)}`);
        if (hold.kind !== 'palm' && fingers.filter((v) => v < 0.004).length < 2) bad.push(`${name}: only touches with ${fingers.map(mm)}`);
        const reach = new Vector3().setFromMatrixPosition(h.matrix).distanceTo(new Vector3(i ? 0.18 : -0.18, hold.kind === 'ground' ? 0.8 : 1.45, 0));
        if (reach > 0.9) bad.push(`${name}: ${reach.toFixed(2)} m from the shoulder`);
      }
      expect(fish.length).toBeGreaterThan(0);
    }
    expect(bad).toEqual([]);
  });

  it('follows two tracked hands, and hangs from one', () => {
    const l = tracked(-0.2, 1.3, -0.45, 'left'), r = tracked(0.2, 1.3, -0.45, 'right'), a = angler({ real: [l, r] }), { hold, run } = land(species.get('bull-trout')!, 4, a);
    run(2.5);
    expect(nose(hold).x).toBeLessThan(-0.95); expect(back(hold).y).toBeGreaterThan(0.9);
    // Raise the head.
    run(0.6, () => { l.position.y += 0.2 / 36; l.updateMatrixWorld(true); }); run(0.6);
    expect(nose(hold).y).toBeGreaterThan(0.3);
    // The tail hand lets go.
    r.position.set(0.6, 0.9, -0.2); r.updateMatrixWorld(true); run(1.5);
    expect(hold.hand(1).weight).toBe(0); expect(nose(hold).y).toBeGreaterThan(0.85);
    expect(hold.mouth.distanceTo(l.position)).toBeLessThan(0.45);
  });

  it('turns with the hand that holds a small one', () => {
    const l = tracked(-0.1, 1.3, -0.4, 'left'), a = angler({ real: [l, tracked(0.3, 1.1, -0.3, 'right')] }), { hold, run } = land(species.get('cutthroat-trout')!, 0.45, a);
    run(2); expect(nose(hold).x).toBeLessThan(-0.9);
    l.quaternion.premultiply(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), -Math.PI / 2)); l.updateMatrixWorld(true); run(1);
    expect(nose(hold).z).toBeLessThan(-0.9);
  });

  it('is let go by lowering it into the water', () => {
    const l = tracked(-0.1, 1.2, -0.5, 'left'), a = angler({ real: [l, null], stand: () => -0.4, bed: () => -0.4 }), { hold, run, n } = land(species.get('cutthroat-trout')!, 0.45, a);
    run(2); expect(hold.dipped).toBe(0);
    run(1, () => { l.position.y -= 1.35 / 60; l.updateMatrixWorld(true); }); run(0.5);
    expect(hold.dipped).toBeGreaterThan(0.45);
    hold.leave('release', a); run(6);
    expect(hold.done).toBe(true); expect(n.splash).toBe(1); expect(hold.pos.y).toBeLessThan(0);
  });

  it('is too heavy to lift when it is a giant, but the head comes up', () => {
    const l = tracked(-0.4, 1, -0.4, 'left', 'in'), r = tracked(0.3, 1, -0.4, 'right', 'in'), a = angler({ real: [l, r] }), { hold, run, n } = land(species.get('nile-perch')!, 90, a);
    run(2); const low = hold.pos.y;
    expect(back(hold).y).toBeLessThan(0.7); // nobody holds it, so it lies on its side
    expect(low).toBeLessThan(0.5); expect(low).toBeGreaterThan(0.05);
    const F = hold.model.group; F.updateMatrixWorld(true);
    // Take hold behind the head, and lift.
    // It must lie still for this: when it happens to struggle now, it slips out of the hand, as it should.
    (hold as unknown as { next: number }).next = 60;
    l.position.copy(new Vector3(0.2, 0, 0).applyMatrix4(F.matrixWorld)).add(new Vector3(0, 0, 0.17)); l.updateMatrixWorld(true); run(1);
    if (n.touch === 0) throw new Error(`did not take hold: ${hold.body.distance(l.position.clone().applyMatrix4(F.matrixWorld.clone().invert()).multiplyScalar(hold.fish.length))}`);
    const before = hold.mouth.y; run(1.5, () => { l.position.y += 0.1 / 90; l.updateMatrixWorld(true); });
    expect(hold.mouth.y).toBeGreaterThan(before + 0.03);
  });

  it('comes up through the hole in the ice and goes back down it', () => {
    const a = angler({ stand: () => 0.1, bed: () => -8, hole: { x: 0.1, z: -0.9, y: 0.1 } }), { hold, run } = land(species.get('lake-trout')!, 6, a);
    run(3); expect(hold.pos.y).toBeGreaterThan(1);
    hold.leave('release', a); run(1.6);
    expect(Math.hypot(hold.pos.x - 0.1, hold.pos.z + 0.9)).toBeLessThan(0.5); expect(hold.pos.y).toBeLessThan(0);
  });
});
