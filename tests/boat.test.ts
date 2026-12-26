import { describe, expect, it } from 'vitest';
import { boats } from '../src/content/registry';
import { Boat, RANGE, type Waters } from '../src/sim/boat';

const lake = (o: Partial<Waters> = {}): Waters => ({ ground: () => -6, flow: () => ({ x: 0, z: 0 }), wave: () => 0, wind: () => ({ x: 0, z: 0 }), ...o });
const boat = (id: string, w = lake()) => { const b = new Boat(boats.get(id)!, w); b.place(0, 0, 0); return b; };
const run = (b: Boat, seconds: number, throttle: number, steer = 0, dt = 1 / 60) => { for (let t = 0; t < seconds; t += dt) b.update(dt, { throttle, steer }); return b; };

describe('boats on the water', () => {
  it.each([...boats.values()].map((d) => [d.id, d] as const))('%s: reaches its top speed, and no more', (id, d) => {
    const b = boat(id); let sum = 0;
    run(b, 14, 1); for (let i = 0; i < 180; i++) { run(b, 1 / 61, 1); sum += b.speed; }
    expect(sum / 180).toBeGreaterThan(d.topSpeed * 0.85); expect(sum / 180).toBeLessThan(d.topSpeed * 1.05);
    expect(Math.abs(b.x)).toBeLessThan(1);
  });
  it.each([...boats.keys()])('%s: turns to the side one steers to, and goes round in one piece', (id) => {
    const b = run(boat(id), 6, 0.7); const yaw = b.yaw; run(b, 3, 0.7, 1);
    expect(b.yaw).toBeLessThan(yaw - 0.5); expect(b.x).toBeGreaterThan(0.5);
    run(b, 45, 0, 0); expect(Math.hypot(b.vx, b.vz)).toBeLessThan(0.6); expect(Math.abs(b.spin)).toBeLessThan(0.05);
  });
  it('turns a kayak on the spot with the paddle, but not a boat with its motor off', () => {
    expect(Math.abs(run(boat('kayak-wren'), 5, 0, 1).yaw)).toBeGreaterThan(1);
    expect(Math.abs(run(boat('boat-petrel'), 5, 0, 1).yaw)).toBeLessThan(0.05);
  });
  it('drifts with the current, and lies still at anchor with its bow into it', () => {
    const w = lake({ flow: () => ({ x: 0.6, z: 0 }) }), a = run(boat('boat-mallard', w), 30, 0);
    expect(a.x).toBeGreaterThan(12);
    const b = boat('boat-mallard', w); expect(b.dropAnchor()).toBeNull(); run(b, 90, 0);
    expect(Math.hypot(b.vx, b.vz)).toBeLessThan(0.12); expect(b.x).toBeLessThan(18); expect(b.fx).toBeLessThan(-0.85);
    expect(boat('kayak-wren', lake({ ground: () => -60 })).dropAnchor()).toMatch(/Too deep/);
  });
  it('stops at the shore instead of driving up on it, and gets off again', () => {
    for (const id of boats.keys()) {
      const b = boat(id, lake({ ground: (_x, z) => -3 - (z + 0) * 0.1 })); // the bed rises towards -z
      let bump = 0; for (let i = 0; i < 60 * 40; i++) { b.update(1 / 60, { throttle: 0.8, steer: 0 }); bump = Math.max(bump, b.events.bump); }
      expect(b.z - b.def.length / 2, id).toBeGreaterThan(-31); expect(bump).toBeGreaterThan(0.2); expect(Number.isFinite(b.y + b.roll + b.pitch)).toBe(true);
      const z = b.z; run(b, 12, -1); expect(b.z, id).toBeGreaterThan(z + 1.5);
    }
  });
  it('does not pass through a jetty at full speed', () => {
    const b = boat('boat-petrel', lake({ ground: (_x, z) => (z < -60 && z > -61.6 ? 0.4 : -4) }));
    run(b, 20, 1, 0, 1 / 20); expect(b.z).toBeGreaterThan(-61);
  });
  it('is pulled round and along by a fish', () => {
    const b = boat('kayak-wren'); for (let i = 0; i < 60 * 12; i++) { b.push(40, 0, b.x + b.fx * 0.8, b.z + b.fz * 0.8); b.update(1 / 60, { throttle: 0, steer: 0 }); }
    expect(b.x).toBeGreaterThan(4); expect(b.fx).toBeGreaterThan(0.4);
  });
  it('comes back from the edge of the world, and leans into its turns', () => {
    const b = run(boat('boat-petrel'), 40, 1); expect(Math.hypot(b.x, b.z)).toBeLessThan(RANGE + 14);
    const c = run(run(boat('boat-petrel'), 7, 1), 1.5, 1, 1); expect(c.roll).toBeGreaterThan(0.05); expect(c.roll).toBeLessThan(0.4);
  });
  it('follows the waves without shaking itself apart, also at ten frames a second', () => {
    for (const dt of [1 / 90, 1 / 10]) for (const id of boats.keys()) {
      let t = 0; const b = boat(id, lake({ wave: (x, z) => 0.18 * Math.sin(x * 0.9 + z * 0.7 + t * 2.5) }));
      let most = 0; for (; t < 20; t += dt) { b.update(dt, { throttle: 0.5, steer: 0.3 }); most = Math.max(most, Math.abs(b.y), Math.abs(b.pitch), Math.abs(b.roll)); }
      expect(most, id).toBeLessThan(0.55);
    }
  });
});
