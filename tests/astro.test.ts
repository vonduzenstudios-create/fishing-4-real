import { describe, expect, it } from 'vitest';
import { heavens, nightfall, type Vec } from '../src/core/astro';

const deg = (v: number) => (v * 180) / Math.PI;
const height = (v: Vec) => deg(Math.asin(v[1]));
const angle = (a: Vec, b: Vec) => deg(Math.acos(Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])));
const star = (h: ReturnType<typeof heavens>, raHours: number, dec: number): Vec => {
  const a = (raHours * Math.PI) / 12, d = (dec * Math.PI) / 180, s = [Math.cos(d) * Math.cos(a), Math.cos(d) * Math.sin(a), Math.sin(d)];
  return h.stars.map((r) => r[0] * s[0] + r[1] * s[1] + r[2] * s[2]) as Vec;
};

describe('the sky', () => {
  it('puts the sun where it belongs', () => {
    expect(height(heavens(51, 172, 12, 0).sun)).toBeCloseTo(62.4, 0);
    expect(heavens(51, 172, 9, 0).sun[0]).toBeGreaterThan(0.3); // east in the morning
    expect(heavens(51, 80, 12, 0).sun[2]).toBeGreaterThan(0); // south at noon
    expect(heavens(-45, 80, 12, 0).sun[2]).toBeLessThan(0);
  });
  it('lets a full moon stand opposite the sun and a new moon beside it', () => {
    const full = heavens(30, 100, 22, 14.765), young = heavens(30, 100, 22, 0);
    expect(full.lit).toBeCloseTo(1, 3); expect(angle(full.sun, full.moon)).toBeGreaterThan(178);
    expect(young.lit).toBeCloseTo(0, 3); expect(angle(young.sun, young.moon)).toBeLessThan(1);
  });
  it('turns the stars around the pole', () => {
    for (const hour of [0, 7, 19]) expect(height(star(heavens(62, 60, hour, 0), 2.53, 89.26))).toBeGreaterThan(60.5); // Polaris in Alaska
    // Orion stands in the south on a January evening, and the Southern Cross is high over Patagonia in autumn.
    const orion = star(heavens(40, 15, 22, 0), 5.6, -1.2);
    expect(height(orion)).toBeGreaterThan(45); expect(orion[2]).toBeGreaterThan(0.5); expect(Math.abs(orion[0])).toBeLessThan(0.2);
    expect(height(star(heavens(-49, 130, 22, 0), 12.45, -63.1))).toBeGreaterThan(70);
  });
  it('knows when it gets dark, and where it does not', () => {
    const h = nightfall(24, 80)!;
    expect(h).toBeGreaterThan(18.3); expect(h).toBeLessThan(19.2);
    expect(height(heavens(24, 80, h, 0).sun)).toBeCloseTo(-10, 0);
    expect(nightfall(68, 172)).toBeNull();
  });
});
