import { appendFileSync } from 'node:fs';
import { Vector3 } from 'three';
import { expect, it } from 'vitest';
import { locations, species } from '../src/content/registry';
import { EventBus } from '../src/core/events';
import { Session, type AnglerInput } from '../src/sim/session';
import { REEL_DEFAULT, reelTurns } from '../src/input/reel';

/** Someone who has never played: casts out, holds the button, lifts the rod 0.6 s after the word "Strike". */
function novice(seed: number, terminal: string, place = 'bow-river', towards = 338 + 70, minutes = 6) {
  const loc = locations.get(place)!, bus = new EventBus(), n: Record<string, number> = { strike: 0, hooked: 0, lost: 0, landed: 0, cast: 0 };
  let first = 0, clock = 0, struck = -1;
  for (const e of Object.keys(n)) bus.on(e as 'strike', () => { n[e]++; if (e === 'strike') struck = clock; if (e === 'landed' && !first) first = clock; });
  const why: string[] = []; bus.on('lost', (e) => why.push(e.reason));
  const world = { ground: loc.height, flow: (x: number, z: number, o: Vector3) => { const f = loc.flow(x, z); return o.set(f[0], 0, f[1]); } };
  const s = new Session(world, loc, species, bus, { rod: 'rod-creek-210', reel: 'reel-2500', line: 'line-mono-3', terminal }, seed);
  s.conditions = { hour: 9.5, waterTemp: loc.waterTemp, pressure: 0.2, bite: 1, clarity: 0.8, light: 0.85 };
  const { x, z } = loc.spawn, angler = new Vector3(x, (loc.floor?.(x, z) ?? loc.height(x, z)) + 1.6, z), side = new Vector3();
  const input: AnglerInput = { rodBase: angler.clone().add(new Vector3(0.2, -0.36, -0.2)), rodAxis: new Vector3(0, 1, 0), reel: 0, release: null, action: null, angler };
  let pitch = 0.95, wait = 1, k = 0, yaw = 0, since = 0;
  s.tether.base.copy(input.rodBase); s.tether.axis.set(0, 1, 0); s.tether.reset(0.75);
  for (; clock < minutes * 60; clock += 1 / 60) {
    input.release = null; input.action = null; input.reel = 0;
    const lift = (s.biter && clock - struck > 0.6) || (s.phase === 'fight');
    pitch += ((s.phase === 'ready' ? 0.95 : lift ? 1.42 : 0.62) - pitch) * (1 - Math.exp(-11 / 60));
    const h = (towards + Math.sin(k * 1.7) * 45) * Math.PI / 180; if (s.phase === 'ready') yaw = h;
    side.set(Math.sin(yaw), 0, -Math.cos(yaw));
    input.rodAxis.copy(side).multiplyScalar(Math.cos(pitch)).setY(Math.sin(pitch));
    if (s.phase === 'ready' && (wait -= 1 / 60) < 0) { input.release = { direction: side.clone().setY(0.45), power: 0.45 + 0.4 * ((k * 0.37) % 1) }; wait = 2; k++; }
    if (s.phase === 'fishing' && terminal.startsWith('lure')) input.reel = terminal === 'lure-black-ghoul' ? (clock % 1.6 < 0.7 ? 1.3 : 0) : reelTurns(REEL_DEFAULT, false);
    since = s.phase === 'fishing' && !s.biter ? since + 1 / 60 : 0;
    if (s.phase === 'fishing' && terminal.startsWith('float') && (since > 40 || s.tether.onGround)) input.reel = 2; // drifted long enough
    if (s.phase === 'fight') { input.reel = s.tether.slip > 0.1 ? 0 : reelTurns(REEL_DEFAULT, true); input.action = s.canLand(angler) ? 'land' : null; }
    if (s.phase === 'landed') input.action = 'keep';
    s.update(1 / 60, input);
  }
  return { ...n, first: Math.round(first), why: why.join() };
}

it('n', () => { const [t,h,pl='thingvallavatn']=process.env.NV!.split(','); const r=[1,2,3].map((q)=>novice(q,t,pl,+h)); appendFileSync('/tmp/w/nov.txt', [t,h,pl,JSON.stringify(r.map(x=>[x.first,x.landed,x.lost,x.cast,x.why]))].join(' ')+'\n'); }, 100000);
