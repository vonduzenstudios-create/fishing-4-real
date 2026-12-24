import { describe, expect, it } from 'vitest';
import { species } from '../src/content/registry';
import type { FishForm } from '../src/content/fishLook';
import { buildBody, buildEyes, buildFins, FIN_CELLS, resolveShape } from '../src/render/fishShape';

const forms: FishForm[] = ['trout', 'perch', 'deep', 'cod', 'catfish', 'flatfish', 'pike', 'eel', 'tuna', 'tarpon', 'arapaima'];
const plain = species.get('rainbow-trout')!.look;
const looks = [...[...species.values()].map((s) => [s.id, s.look] as const), ...forms.map((form) => [`form ${form}`, { ...plain, form, teeth: 0.5 }] as const)];

describe('fish models', () => {
  it.each(looks)('%s has a sound shape', (_, look) => {
    const S = resolveShape(look), fins = buildFins(S, 0.55);
    for (const g of [buildBody(S, 0.55), fins.geometry, buildEyes(S, 0.55)]) {
      for (const name of ['position', 'normal', 'uv', 'tint', 'move']) expect(Array.from(g.attributes[name].array).every(Number.isFinite), name).toBe(true);
      g.computeBoundingBox();
      const { min, max } = g.boundingBox!;
      // One metre long, give or take a jaw or a whisker, and in proportion.
      expect(max.x).toBeLessThan(0.6); expect(min.x).toBeGreaterThan(-0.56); expect(max.y - min.y).toBeLessThan(look.depth + 0.75);
    }
    expect(fins.parts.length, 'different fins').toBeLessThanOrEqual(FIN_CELLS ** 2);
    expect(S.gill).toBeLessThan(S.root); expect(S.mouth).toBeLessThan(S.gill);
  });
});
