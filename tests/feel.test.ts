import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { locations, species, tackleOf } from '../src/content/registry';
import { EventBus } from '../src/core/events';
import { rng } from '../src/core/math';
import { castDirection, castPower, landing, SWEET } from '../src/input/cast';
import { Fish } from '../src/sim/fish';
import { Session, type AnglerInput } from '../src/sim/session';
import { Technique } from '../src/sim/technique';
import { Tether, type World } from '../src/sim/tether';

const DT = 1 / 60, still = new Vector3();
const lake: World = { ground: (x) => (x < 2 ? 0.3 : -5), flow: (_x, _z, o) => o.set(0, 0, 0) };

function session() {
  const loc = { ...locations.get('bow-river')!, fish: [] }, bus = new EventBus(), angler = new Vector3(0, 1.96, 0);
  const s = new Session(lake, loc, species, bus, { rod: 'rod-creek-210', reel: 'reel-2500', line: 'line-mono-3', terminal: 'lure-spinner-7' }, 3);
  const input: AnglerInput = { rodBase: new Vector3(0.4, 1.6, 0), rodAxis: new Vector3(0.88, 0.48, 0), reel: 0, release: null, action: null, angler };
  s.tether.base.copy(input.rodBase); s.tether.axis.copy(input.rodAxis); s.tether.reset(0.75);
  const run = (sec: number, until = () => false) => { for (let t = 0; t < sec && !until(); t += DT) { s.update(DT, input); input.release = null; } };
  return { s, input, run, bus };
}

describe('casting', () => {
  it('is slow at the top, so that a clean cast can be hit', () => {
    let time = 0; for (let t = 0; t < 2.7; t += 0.001) if (castPower(t) >= SWEET) time += 0.001;
    expect(time).toBeGreaterThan(0.35); expect(time).toBeLessThan(0.9);
    expect(castPower(1.35)).toBeCloseTo(1); expect(castPower(2.7)).toBeLessThan(0.5);
  });
  it.each([0.3, 0.6, 0.97])('comes down where the ring lies, at power %s', (power) => {
    const { s, input, run } = session(), direction = castDirection(0, -Math.PI / 2);
    run(1);
    const from = s.tether.base.clone().addScaledVector(direction, s.tether.rod.length * 0.85).setY(s.tether.base.y + s.tether.rod.length * 0.8), mark = landing(from, direction, power, s.tether.rod, s.terminal.mass, lake.ground, new Vector3());
    input.release = { direction, power, clean: power >= SWEET };
    run(8, () => s.phase === 'fishing');
    expect(Math.hypot(s.tether.pos.x - mark.x, s.tether.pos.z - mark.z)).toBeLessThan(2 + mark.x * 0.06);
  });
  it('can be braked in the air', () => {
    const far = (brake: boolean) => { const { s, input, run } = session(); run(1); input.release = { direction: castDirection(0, -Math.PI / 2), power: 0.8 }; run(0.5); input.brake = brake; run(6, () => s.phase === 'fishing'); return s.tether.pos.x; };
    expect(far(true)).toBeLessThan(far(false) * 0.75);
  });
});

describe('technique', () => {
  const show = (kind: 'spinner' | 'jig', move: (t: number, p: Vector3) => void, seconds = 9) => { const q = new Technique(), p = new Vector3(0, -2, 0); for (let t = 0; t < seconds; t += DT) { move(t, p); q.update(DT, kind, p, still, -5); } return q; };
  const steady = (_t: number, p: Vector3) => { p.x += 0.75 * DT; }, hop = (t: number, p: Vector3) => { p.y += (t % 2 < 0.7 ? 1.3 : -0.7) * DT; }, twitch = (t: number, p: Vector3) => { p.x += (t % 0.7 < 0.15 ? 2 : 0.35) * DT; }, stop = (t: number, p: Vector3) => { if (t % 2.6 < 1.4) p.x += 0.8 * DT; else p.y -= 0.08 * DT; };
  it('names what the player does and rewards it with dots', () => {
    expect([show('spinner', steady).name, show('spinner', steady).dots]).toEqual(['Steady', 3]);
    expect([show('jig', hop).name, show('jig', hop).dots]).toEqual(['Lift and drop', 3]);
    expect(show('spinner', twitch).name).toBe('Twitching'); expect(show('spinner', twitch).dots).toBeGreaterThan(0);
    expect(show('spinner', stop).name).toBe('Stop and go'); expect(show('spinner', stop).dots).toBeGreaterThan(1);
  });
  it('takes a while, and does not pay a lure that lies still', () => {
    expect(show('spinner', steady, 1.5).dots).toBeLessThan(3);
    expect(show('spinner', () => {}).dots).toBe(0);
  });
});

describe('side pressure', () => {
  /** Fights a trout with the rod held to a side: against the way it pulls, or with it. Seconds until it is tired. */
  function fight(seed: number, hold: 1 | -1 | 0) {
    const f = new Fish(species.get('rainbow-trout')!, 1.5, rng(seed)), angler = new Vector3(0, 1.6, 0), force = new Vector3(), tip = new Vector3();
    f.pos.set(14, -2, 0); f.home.copy(f.pos);
    let turned = 0;
    for (let t = 0; t < 200; t += DT) {
      tip.set(1.2, 2.4, -hold * f.heads * 1.5);
      f.fight(DT, { ...lake, ground: () => -5 }, angler, 11, 0, force, tip);
      if (f.turned) turned++;
      f.hookQuality = 5;
      if (f.stamina < 0.3) return { t, turned };
    }
    return { t: 200, turned };
  }
  it('against the pull tires a fish sooner, and turns it', () => {
    const sum = (h: 1 | -1 | 0) => [1, 2, 3, 4, 5, 6].reduce((a, s) => { const r = fight(s, h); return { t: a.t + r.t, turned: a.turned + r.turned }; }, { t: 0, turned: 0 });
    const against = sum(1), none = sum(0), along = sum(-1);
    console.log({ against, none, along });
    expect(against.t).toBeLessThan(none.t * 0.93); expect(against.turned).toBeGreaterThan(3); expect(along.turned).toBe(0);
  });
});

describe('diving lures', () => {
  /** Deepest point on the way in from 25 m. */
  const depth = (id: string, speed: number, pitch: number) => {
    const l = tackleOf(id, 'lure'), t = new Tether(tackleOf('rod-creek-210', 'rod'), tackleOf('reel-2500', 'reel'), tackleOf('line-mono-3', 'line')), sea: World = { ground: () => -12, flow: (_x, _z, o) => o.set(0, 0, 0) };
    t.body = { mass: l.mass, sink: l.sink, dive: l.dive, force: new Vector3(), waterDrag: null }; t.base.set(0, 1.3, 0); t.axis.set(Math.cos(pitch), Math.sin(pitch), 0); t.reset(0.75);
    t.pos.set(25, -0.01, 0); t.lineOut = 25; t.bail = false; t.reeling = speed / t.reel.retrieve;
    let low = 0; for (let k = 0; k < 60 * 16; k++) { t.update(DT, sea); low = Math.max(low, -t.pos.y); }
    return low;
  };
  it('go down to about the depth on the box, and deeper with the rod held low', () => {
    for (const [id, dive] of [['lure-minnow-5', 0.8], ['lure-minnow-9', 1.6], ['lure-minnow-11-deep', 4]] as const) { expect(depth(id, 1.2, 0.3)).toBeGreaterThan(dive * 0.7); expect(depth(id, 1.2, 0.3)).toBeLessThan(dive * 1.1); }
    expect(depth('lure-minnow-11-deep', 1, 0)).toBeGreaterThan(depth('lure-minnow-11-deep', 1, 1));
    expect(depth('lure-popper-6', 1.2, 0.3)).toBeLessThan(0.3);
  });
});
