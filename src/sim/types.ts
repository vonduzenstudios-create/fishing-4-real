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
export interface Loadout { rod: string; reel: string; line: string; terminal: string }
