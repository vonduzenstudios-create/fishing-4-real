import * as THREE from 'three';
import type { BuildContext } from '../../types';
import { Build, weathered } from './stone';
import { BRIDGE, centre, place } from './valley';

/** A swaying footbridge on wire ropes, as they hang over many mountain rivers in Japan. */
export function addBridge({ scene, ground }: BuildContext) {
  const { s, deck } = BRIDGE, c = centre(s), a = c + BRIDGE.from - 4, b = c + BRIDGE.to - 24, n = 40;
  const plank = weathered('#6b5a49', 0.25), rope = weathered('#4a4a48', 0, 0.6), pile = weathered('#8b8a84', 0.5), w = new Build();
  const at = (n: number, y: number, side: number) => { const [x, z] = place(s + side, n); return new THREE.Vector3(x, y, z); };
  const sag = (t: number) => deck - 0.75 * 4 * t * (1 - t), cable = (t: number) => deck + 3.1 - 2.35 * 4 * t * (1 - t);
  for (let i = 0; i < n; i++) {
    const t0 = i / n, t1 = (i + 1) / n, n0 = a + (b - a) * t0, n1 = a + (b - a) * t1;
    for (const side of [-0.62, 0.62]) {
      w.bar(rope, at(n0, cable(t0), side), at(n1, cable(t1), side), 0.035, 5);
      w.bar(rope, at(n0, sag(t0) + 0.95, side), at(n1, sag(t1) + 0.95, side), 0.015, 4);
      w.bar(rope, at(n0, sag(t0) - 0.06, side), at(n1, sag(t1) - 0.06, side), 0.025, 4);
      w.bar(rope, at(n0, sag(t0) - 0.06, side), at(n0, cable(t0), side), 0.012, 4);
    }
    const [x, z] = place(s, (n0 + n1) / 2), turn = Math.atan2(0.695, 0.719);
    w.add(plank, new THREE.BoxGeometry(1.35, 0.05, (b - a) / n * 0.9), x, sag((t0 + t1) / 2), z, [0, turn, 0]);
  }
  for (const [end, out] of [[a, -1], [b, 1]] as const) {
    for (const side of [-0.72, 0.72]) {
      const foot = at(end, 0, side); foot.y = ground(foot.x, foot.z) - 0.5;
      w.bar(plank, foot, at(end, deck + 3.3, side), 0.15, 10, 0.12);
      const hold = at(end + out * 6, 0, side * 1.5); hold.y = ground(hold.x, hold.z) - 0.1;
      w.bar(rope, at(end, deck + 3.1, side), hold, 0.035, 5);
    }
    w.bar(plank, at(end, deck + 2.95, -0.95), at(end, deck + 2.95, 0.95), 0.1, 8);
    const [x, z] = place(s, end + out * 0.9), y = ground(x, z);
    w.add(pile, new THREE.BoxGeometry(2.2, Math.max(0.6, deck - y + 1), 1.8), x, (deck + y) / 2 - 0.52, z, [0, Math.atan2(0.695, 0.719), 0]);
  }
  scene.add(w.finish());
}
