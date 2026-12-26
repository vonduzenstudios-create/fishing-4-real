import { legends, species } from '../content/registry';
import type { LegendDef } from '../content/types';
import type { Profile } from './profile';

/** Fish that one has to catch at a place before each clue is told. */
export const CLUES = [1, 5, 12];

export interface LegendState {
  def: LegendDef;
  name: string;
  /** Name of the species. */
  species: string;
  caught: boolean;
  /** Weight of the catch, kg. */
  weight?: number;
  /** What the player has heard so far. */
  clues: string[];
  /** How to hear more, or an empty text. */
  next: string;
}
/** The one fish that everyone at a place talks about, and what the player knows of it. Null where there is none. */
export function legendOf(place: string, p: Profile): LegendState | null {
  const def = legends.get(place);
  if (!def) return null;
  const n = p.here[place] ?? 0, known = CLUES.filter((c) => n >= c).length, mine = p.legends[place], left = (CLUES[known] ?? 0) - n;
  return {
    def, name: def.name, species: species.get(def.species)!.name, caught: !!mine, ...(mine && { weight: mine.weight }), clues: def.clues.slice(0, known),
    next: known < CLUES.length ? `Catch ${left} more fish here to hear ${known ? 'more' : 'about it'}` : '',
  };
}
