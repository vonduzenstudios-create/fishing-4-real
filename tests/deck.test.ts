import { describe, expect, it } from 'vitest';
import { boats } from '../src/content/registry';
import { hullHalf } from '../src/sim/boat';
import { deckOf, eyesAt } from '../src/sim/deck';
import type { Fish } from '../src/sim/fish';
import { Sounder, PINGS } from '../src/sim/sounder';

describe('decks', () => {
  it.each([...boats.values()].map((d) => [d.id, d] as const))('%s: has its floor and its helm inside the hull', (_id, d) => {
    const deck = deckOf(d), half = d.length / 2; let steps = 0;
    for (let z = -half - 0.5; z < half + 0.5; z += 0.1) for (let x = -1.5; x < 1.5; x += 0.1) {
      const y = deck.floor(x, z); if (y === null) continue;
      steps++; expect(Math.abs(z)).toBeLessThan(half); expect(Math.abs(x)).toBeLessThan(hullHalf(d, -z / half)); expect(y).toBeLessThan(deck.rim);
    }
    expect(steps > 50).toBe(deck.roomy);
    expect(Math.abs(deck.helm.x)).toBeLessThan(hullHalf(d, -deck.helm.z / half)); expect(eyesAt(deck)).toBeGreaterThan(0.8);
    if (deck.clear) expect(deck.floor(deck.clear.x, deck.clear.z)).not.toBeNull();
  });
  it('lets one walk from the wheel to the bow and to the stern', () => {
    for (const id of ['boat-petrel', 'boat-mallard']) {
      const d = boats.get(id)!, { floor, helm } = deckOf(d), seen = new Set<string>(), key = (i: number, k: number) => `${i},${k}`;
      let front = Infinity, back = -Infinity; const todo: [number, number][] = [];
      for (let i = -8; i <= 8; i++) for (let k = -8; k <= 8; k++) if (!todo.length && floor(helm.x + i / 10, helm.z + k / 10) !== null) todo.push([Math.round(helm.x * 10) + i, Math.round(helm.z * 10) + k]);
      while (todo.length) {
        const [i, k] = todo.pop()!, y = floor(i / 10, k / 10); if (y === null || seen.has(key(i, k))) continue;
        seen.add(key(i, k)); front = Math.min(front, k / 10); back = Math.max(back, k / 10);
        for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const to = floor((i + a) / 10, (k + b) / 10); if (to !== null && Math.abs(to - y) < 0.45) todo.push([i + a, k + b]); }
      }
      expect(front, id).toBeLessThan(-d.length / 2 + 1.3); expect(back, id).toBeGreaterThan(1);
    }
  });
});

describe('echo sounder', () => {
  const fish = (x: number, y: number) => ({ pos: { x, y, z: 0 }, length: 0.6 }) as unknown as Fish;
  it('hears the bottom, and only the fish below the boat', () => {
    const s = new Sounder(() => -9); s.update(1, 0, 0, [fish(0.5, -5), fish(20, -5)]);
    expect(s.depth).toBe(9); expect(s.range).toBe(12); expect(s.pings[0].fish).toHaveLength(1); expect(s.pings[0].fish[0].y).toBeCloseTo(5, 1);
  });
  it('forgets what is off the picture', () => {
    const s = new Sounder((x) => -x); for (let i = 0; i < 400; i++) s.update(0.2, i < 100 ? 80 : 4, 0, []);
    expect(s.pings).toHaveLength(PINGS); expect(s.range).toBe(5); expect(s.count).toBe(400);
  });
});
