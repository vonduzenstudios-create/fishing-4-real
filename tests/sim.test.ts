import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { locations, species, tackle, weather } from '../src/content/registry';
import { EventBus } from '../src/core/events';
import { appeal, lengthOf, type Conditions, type Presentation } from '../src/sim/appeal';
import { Session, type AnglerInput } from '../src/sim/session';

const eye = (x: number, z: number, y: number) => new Vector3(x, y + 1.6, z);
function rig(seed = 3, terminal = 'lure-spinner-7') {
  const loc = locations.get('bow-river')!, bus = new EventBus(), log: string[] = [];
  const world = { ground: loc.height, flow: (x: number, z: number, o: Vector3) => { const f = loc.flow(x, z); return o.set(f[0], 0, f[1]); } };
  for (const e of ['cast', 'splash', 'strike', 'hooked', 'lost', 'landed', 'kept', 'released'] as const) bus.on(e, () => log.push(e));
  const s = new Session(world, loc, species, bus, { rod: 'rod-creek-210', reel: 'reel-2500', line: 'line-mono-3', terminal }, seed);
  const angler = eye(loc.spawn.x, loc.spawn.z, loc.height(loc.spawn.x, loc.spawn.z));
  const out = new Vector3(0.76, 0, -0.65);
  const input: AnglerInput = { rodBase: angler.clone().add(new Vector3(0, -0.4, 0)).addScaledVector(out, 0.4), rodAxis: out.clone().setY(0.8).normalize(), reel: 0, release: null, action: null, angler };
  const run = (sec: number, fn?: (t: number) => boolean | void) => { for (let t = 0; t < sec; t += 1 / 60) { s.update(1 / 60, input); input.release = null; if (fn?.(t)) return true; } return false; };
  s.tether.base.copy(input.rodBase); s.tether.axis.copy(input.rodAxis); s.tether.reset(0.75);
  return { s, input, run, out, log, loc, angler };
}

describe('content', () => {
  it('refers only to things that exist', () => {
    for (const l of locations.values()) {
      for (const f of l.fish) expect(species.has(f.species), `${l.id}: ${f.species}`).toBe(true);
      for (const w of Object.keys(l.weather)) expect(weather.has(w), `${l.id}: ${w}`).toBe(true);
      expect(l.ground.layers.length).toBeLessThanOrEqual(5);
      const { x, z } = l.spawn, stand = l.ice ? l.ice.freeboard + l.ice.snow(x, z) : l.floor?.(x, z) ?? l.height(x, z);
      expect(stand, `${l.id}: the start is too deep`).toBeGreaterThan(-0.9);
    }
    expect([...tackle.values()].filter((t) => t.price === 0).map((t) => t.type)).toEqual(expect.arrayContaining(['rod', 'reel', 'line', 'lure']));
  });
  it('gives fish believable sizes', () => {
    for (const s of species.values()) { const l = lengthOf(s, s.weight.common); expect(l).toBeGreaterThan(0.05); expect(l).toBeLessThan(3); }
  });
  it('has a fish for every location that some starter tackle can catch', () => {
    const kinds = new Set([...tackle.values()].flatMap((t) => (t.type === 'lure' || t.type === 'floatRig' ? [t.kind] : [])));
    for (const l of locations.values()) expect(l.fish.some((f) => Object.keys(species.get(f.species)!.diet).some((k) => kinds.has(k as never)))).toBe(true);
  });
});

describe('appeal', () => {
  const s = species.get('rainbow-trout')!;
  const c: Conditions = { hour: 7, waterTemp: 11, pressure: 0, bite: 1, clarity: 0.8, light: 0.8 };
  const p: Presentation = { kind: 'spinner', size: 0.045, flash: 0.9, speed: 0.75, liveliness: 0.3, column: 0.55, isBait: false, lineVisibility: 0.35 };
  it('rewards the right speed, depth and time', () => {
    const good = appeal(s, 0.4, p, c);
    expect(good).toBeGreaterThan(0.5);
    expect(appeal(s, 0.4, { ...p, speed: 2.4 }, c)).toBeLessThan(good * 0.2);
    expect(appeal(s, 0.4, { ...p, column: 0 }, c)).toBeLessThan(good);
    expect(appeal(s, 0.4, p, { ...c, hour: 1 })).toBeLessThan(good);
    expect(appeal(s, 0.4, { ...p, kind: 'dough' }, c)).toBe(0);
  });
});

describe('core loop', () => {
  it('casts a believable distance and comes back', () => {
    const { s, input, run, out, log, angler } = rig();
    s.fish.length = 0;
    run(1);
    expect(s.phase).toBe('ready');
    input.release = { direction: out.clone().setY(0.7), power: 0.7 };
    expect(run(6, () => s.phase === 'fishing')).toBe(true);
    const d = Math.hypot(s.tether.pos.x - angler.x, s.tether.pos.z - angler.z);
    expect(d).toBeGreaterThan(14); expect(d).toBeLessThan(45);
    expect(log).toContain('cast');
    input.reel = 1.6;
    expect(run(90, () => s.phase === 'ready')).toBe(true);
  });

  it('never blows up under a heavy fish and full reeling', () => {
    const { s, input, run, out } = rig();
    input.release = { direction: out.clone().setY(0.7), power: 0.6 }; run(5);
    input.reel = 2.5; s.tether.drag = 1;
    run(20);
    for (const v of [s.tether.pos, s.tether.tip, s.tether.vel]) expect(Number.isFinite(v.x + v.y + v.z)).toBe(true);
    expect(s.tether.tension).toBeLessThan(200);
  });

  it('can catch a fish from cast to keep', () => {
    let landed = 0, strikes = 0, lost = 0;
    for (let seed = 1; seed <= 5; seed++) {
      const { s, input, run, out, log, angler } = rig(seed);
      s.conditions = { hour: 7, waterTemp: 10, pressure: 0, bite: 1.2, clarity: 0.8, light: 0.8 };
      for (let k = 0; k < 14 && !log.includes('landed'); k++) {
        input.action = null; input.reel = 0;
        const a = (k % 5 - 2) * 0.22, dir = out.clone().applyAxisAngle(new Vector3(0, 1, 0), a).setY(0.7);
        if (s.phase === 'ready') input.release = { direction: dir, power: 0.55 };
        run(120, (t) => {
          if (s.phase === 'fishing') {
            input.reel = t < 3 ? 0 : 1.05;
            if (s.biter) { input.rodAxis.applyAxisAngle(new Vector3(0.65, 0, 0.76), 0.05); input.reel = 1.5; } else input.rodAxis.copy(out).setY(0.8).normalize();
          } else if (s.phase === 'fight') {
            input.rodAxis.copy(out).setY(1.1).normalize();
            input.reel = s.tether.tension < 13 ? 1.4 : 0; s.tether.drag = 0.38;
            input.action = s.canLand(angler) ? 'land' : null;
          } else if (s.phase === 'landed') { input.action = 'keep'; }
          return t > 1 && s.phase === 'ready';
        });
      }
      landed += log.filter((e) => e === 'landed').length; strikes += log.filter((e) => e === 'strike').length; lost += log.filter((e) => e === 'lost').length;
    }
    console.log({ landed, strikes, lost });
    expect(landed).toBeGreaterThanOrEqual(3);
  }, 60000);
});
