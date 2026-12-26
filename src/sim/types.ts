export interface CatchRecord {
  speciesId: string;
  /** kg */ weight: number;
  /** m */ length: number;
  tier: 'common' | 'trophy' | 'unique';
  locationId: string;
  lureId: string;
  xp: number;
  credits: number;
  /** What was done well, with the experience it added. It is part of `xp`. */
  bonus?: { text: string; xp: number }[];
  /** Name of the legendary fish that this is. */
  legend?: string;
  /** ISO date. */ at: string;
}
/** How hard each part works, 0..1. The rod and the line break at 1. The reel gives line at 1. */
export interface Loads { rod: number; line: number; reel: number }
export interface Loadout {
  rod: string; reel: string; line: string;
  /** A lure, or a float or bottom rig. */
  terminal: string;
  /** Optional parts. Without them the rig has its own bait and hook, and the main line runs to the lure. */
  leader?: string; hook?: string; bait?: string;
  /** Metres from the float to the hook. */
  depth?: number;
  /** 0 new .. 1 worn out. */
  rodWear?: number; reelWear?: number;
  /** Metres of line left on the spool. */
  metres?: number;
}
