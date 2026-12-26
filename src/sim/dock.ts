import { boatsAt } from '../content/registry';
import type { Berth, BoatDef, LocationDef } from '../content/types';
import { clamp, lerp, smoothstep } from '../core/math';

/** Half the width of a jetty, and the height of its boards above the water, metres. */
export const JETTY = { half: 0.8, top: 0.42, /** The shortest gangway from the shore. */ ramp: 3.2 };

export const bearing = (heading: number) => { const a = (heading * Math.PI) / 180; return { x: Math.sin(a), z: -Math.cos(a) }; };

/** Where the boats of a place lie. Along a jetty the biggest go to its end, where the water is deepest. */
export function berthsOf(l: LocationDef): { boat: BoatDef; berth: Berth }[] {
  const d = l.dock, list = boatsAt(l);
  if (!d) return [];
  if (!d.jetty) return list.flatMap((boat) => { const berth = d.berths?.[d.boats.indexOf(boat.id)]; return berth ? [{ boat, berth }] : []; });
  const { x, z, heading, length } = d.jetty, f = bearing(heading), used = [0.2, 0.2];
  return [...list].reverse().map((boat, i) => {
    const side = i % 2, out = length - used[side] - boat.length / 2, off = (side ? -1 : 1) * (JETTY.half + boat.beam / 2 + 0.14);
    used[side] += boat.length + 0.7;
    return { boat, berth: { x: x + f.x * out - f.z * off, z: z + f.z * out + f.x * off, heading } };
  });
}

/** Where the gangway of a jetty begins, and how long it is: a high quay needs a longer one. */
export function gangway(l: LocationDef) {
  const { x, z } = l.dock!.jetty!, top = Math.max(l.floor?.(x, z) ?? l.height(x, z), 0.1) + 0.04;
  return { top, long: clamp((top - JETTY.top) * 2.6, JETTY.ramp, 8) };
}

/** Height of the boards of the jetty under a point, or null beside them. */
export function jettyFloor(l: LocationDef, x: number, z: number): number | null {
  const j = l.dock?.jetty;
  if (!j) return null;
  const f = bearing(j.heading), dx = x - j.x, dz = z - j.z, out = dx * f.x + dz * f.z, off = Math.abs(dz * f.x - dx * f.z);
  if (out < -0.5 || out > j.length || off > JETTY.half) return null;
  const g = gangway(l);
  return lerp(g.top, JETTY.top, smoothstep(0, 1, clamp(out / g.long)));
}
