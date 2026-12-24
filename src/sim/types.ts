export interface CatchRecord {
  speciesId: string;
  /** kg */ weight: number;
  /** m */ length: number;
  tier: 'common' | 'trophy' | 'unique';
  locationId: string;
  lureId: string;
  xp: number;
  credits: number;
  /** ISO date. */ at: string;
}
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
