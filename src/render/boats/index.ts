import type * as THREE from 'three';
import type { BoatDef } from '../../content/types';
import { buildConsole } from './console';
import { buildKayak } from './kayaks';
import { beforeLids, stock, type Stock } from './kit';
import type { Screen } from './screen';
import { buildSkiff } from './skiff';

/** What moves on a boat this frame. */
export interface Motion { dt: number; /** What the drive gives, -1..1. */ power: number; /** Where the lever is, -1..1. */ lever: number; /** -1 = left. */ rudder: number; /** The motor runs. */ on: boolean }

/** A boat to look at, in its own axes: x to the right, -z to the bow, and the water line at 0. */
export interface BoatModel {
  group: THREE.Group;
  /** Only kayaks have one. Whoever holds it puts it where it belongs. */
  paddle: THREE.Group | null;
  screen: Screen | null;
  /** What the hands hold at the helm, in the axes of the boat. */
  spots: { left?: THREE.Vector3; right?: THREE.Vector3 };
  move(m: Motion): void;
  /** Where a pedal is in the world: -1 is the left one. */
  pedal(side: number): THREE.Vector3 | null;
}

let shared: Stock | null = null;
/** Build a boat from its description alone. It needs no location, so a shop can show it too. */
export function buildBoat(def: BoatDef): BoatModel {
  const s = (shared ??= stock());
  const m = def.kind === 'kayak' ? buildKayak(def, s) : def.drive === 'tiller' ? buildSkiff(def, s) : buildConsole(def, s);
  beforeLids(m.group);
  return m;
}
