import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { locations, species } from '../src/content/registry';
import { EventBus } from '../src/core/events';
import { IceSheet } from '../src/sim/ice';
import { IceStance } from '../src/input/iceStance';
import { reelTurns, REEL_DEFAULT } from '../src/input/reel';
import { HOLE_REACH, Session, type AnglerInput } from '../src/sim/session';

const loc = locations.get('chelatna-ice')!;
/** An angler beside a hole, with the tip of the rod over it. `lift` raises the tip in metres. */
function camp(seed = 1, terminal = 'lure-ice-spoon-7', at = loc.ice!.holes[0]) {
  const bus = new EventBus(), log: string[] = [], n: Record<string, number> = {};
  for (const e of ['splash', 'strike', 'hooked', 'lost', 'landed', 'kept', 'drilled', 'message'] as const) bus.on(e, (p) => { n[e] = (n[e] ?? 0) + 1; log.push(e + (e === 'message' ? `: ${(p as { text: string }).text}` : '')); });
  const ice = new IceSheet(loc.ice!, loc.height);
  const world = { ground: loc.height, flow: (_x: number, _z: number, o: Vector3) => o.set(0, 0, 0), ice, roof: ice.bottom };
  const s = new Session(world, loc, species, bus, { rod: 'rod-ice-70', reel: 'reel-2500', line: 'line-mono-3', terminal }, seed);
  const angler = new Vector3(at.x, ice.top + 1.6, at.z + 1);
  const input: AnglerInput = { rodBase: new Vector3(), rodAxis: new Vector3(), reel: 0, release: null, action: null, angler };
  let pitch = 0.2;
  const aim = (to: number) => { pitch += (to - pitch) * (1 - Math.exp(-11 / 60)); input.rodAxis.set(0, Math.sin(pitch), -Math.cos(pitch)); input.rodBase.set(at.x, ice.top + 0.75, at.z + 0.7 * Math.cos(pitch)); };
  aim(0.2);
  s.tether.base.copy(input.rodBase); s.tether.axis.copy(input.rodAxis); s.tether.reset(0.4);
  const step = (lift = 0.2) => { aim(lift); s.update(1 / 60, input); input.release = null; input.action = null; };
  const drop = () => { input.release = { velocity: new Vector3() }; };
  return { s, ice, bus, log, n, input, step, drop, angler, at };
}

describe('ice', () => {
  it('lets the lure fall to the bed through the hole, and brings it back up', () => {
    const { s, input, step, drop, at, log } = camp();
    s.fish.length = 0;
    for (let i = 0; i < 30; i++) step();
    drop();
    let t = 0;
    for (; t < 40 && !s.tether.onGround; t += 1 / 60) step();
    const depth = -loc.height(at.x, at.z);
    expect(depth).toBeGreaterThan(5);
    expect(s.phase).toBe('fishing');
    expect(t).toBeGreaterThan(depth / 1.2); expect(t).toBeLessThan(depth / 0.5);
    for (let i = 0; i < 60; i++) step();
    expect(Math.hypot(s.tether.pos.x - at.x, s.tether.pos.z - at.z)).toBeLessThan(0.4);
    expect(log.some((l) => l.includes('On the bottom'))).toBe(true);
    input.reel = 1.4;
    for (t = 0; t < 40 && s.phase !== 'ready'; t += 1 / 60) step();
    expect(s.phase).toBe('ready');
    for (let i = 0; i < 120; i++) step();
    expect(s.tether.pos.y).toBeGreaterThan(0.1);
  });

  it('gets the lure into the hole when the rod is held high and aslant, as in a headset', () => {
    const { s, input, at, ice } = camp();
    s.fish.length = 0;
    const update = () => { input.rodBase.set(at.x + 0.1, ice.top + 1.1, at.z + 0.55); input.rodAxis.set(0.2, 0.9, -0.3).normalize(); s.update(1 / 60, input); input.release = null; };
    for (let i = 0; i < 60; i++) update();
    input.release = { velocity: new Vector3() };
    for (let i = 0; i < 240; i++) update();
    expect(s.tether.pos.y).toBeLessThan(ice.bottom);
  });

  it('keeps a lure on top of solid ice, and a fish below it', () => {
    const { ice } = camp();
    const p = new Vector3(20, 0.05, 20), v = new Vector3(0, -3, 0);
    expect(ice.collide(p, v, 0.4, 0.02)).toBe(true);
    expect(p.y).toBeGreaterThanOrEqual(ice.top);
    p.set(20, -0.7, 20); v.set(0, 3, 0);
    ice.collide(p, v, -1, 0.05);
    expect(p.y).toBeLessThan(ice.bottom); expect(v.y).toBeLessThanOrEqual(0);
  });

  it('drills a hole in a few seconds, but not at the shore or next to another one', () => {
    const { s, ice, input, step, n } = camp(), before = ice.holes.length;
    input.drill = new Vector3(6, 0, 2);
    let t = 0;
    for (; t < 20 && ice.holes.length === before; t += 1 / 60) step();
    expect(t).toBeGreaterThan(3); expect(t).toBeLessThan(9);
    expect(n.drilled).toBe(1);
    expect(ice.refuse(6.2, 2)).toBeTruthy();
    expect(ice.refuse(-58, 0)).toBeTruthy();
    expect(s.boring).toBeNull();
  });
});

/** Someone new to it: drops the spoon, lifts it off the bottom, jigs, and lifts the rod when told to. */
function novice(seed: number, minutes = 6) {
  const { s, input, step, drop, angler, n, log } = camp(seed);
  s.conditions = { hour: 10, waterTemp: 3, pressure: 0.3, bite: 0.9, clarity: 0.85, light: 0.85 };
  let first = 0, struck = -1, wait = 1, up = 0;
  for (let t = 0; t < minutes * 60; t += 1 / 60) {
    input.reel = 0;
    let lift = 0.2;
    if (s.biter && struck < 0) struck = t; if (!s.biter) struck = -1;
    if (s.phase === 'ready' && (wait -= 1 / 60) < 0) { drop(); wait = 2; up = 0; }
    if (s.phase === 'fishing' && !s.tether.bail) { if ((up += 1 / 60) < 1) input.reel = 0.8; else if (t % 4 < 0.5) lift = 0.9; }
    if ((s.biter && t - struck > 0.6) || s.phase === 'fight') lift = 0.95;
    if (s.phase === 'fight') { input.reel = s.tether.slip > 0.1 ? 0 : reelTurns(REEL_DEFAULT, true); input.action = s.canLand(angler) ? 'land' : null; }
    if (s.phase === 'landed') { input.action = 'keep'; first ||= t; }
    const act = input.action; step(lift); void act;
  }
  return { first: Math.round(first), ...n, log: log.filter((l) => l.startsWith('message')).slice(0, 6) };
}
it('a beginner catches something through the ice', () => {
  const runs = [1, 2, 3, 4, 5].map((seed) => novice(seed));
  console.log(runs);
  const firsts = runs.map((r) => r.first || 9999).sort((a, b) => a - b);
  expect(firsts[2]).toBeLessThan(240);
}, 60000);

describe('holding the rod over a hole', () => {
  it('keeps the tip over the hole while the player looks around', () => {
    const { ice } = camp(), feet = new Vector3(0, ice.top, 0), stance = new IceStance(), h = ice.nearest(0, 0)!;
    const base = new Vector3(), axis = new Vector3();
    const hold = (yaw: number) => { for (let i = 0; i < 90; i++) { base.set(0.27, 1.3, -0.5); axis.set(0, 0.5, -0.8).normalize(); stance.update(1 / 60, ice, feet, yaw, 0.7, 0.15, base, axis); } return base.clone().addScaledVector(axis, 0.7); };
    const straight = hold(0), aside = hold(0.9);
    expect(Math.hypot(straight.x - h.x, straight.z - h.z)).toBeLessThan(HOLE_REACH);
    expect(straight.distanceTo(aside)).toBeLessThan(0.02);
    hold(Math.PI);
    expect(stance.weight).toBeLessThan(0.05);
  });
});
