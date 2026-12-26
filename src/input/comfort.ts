/** How a player likes to play, mostly in a headset. Kept in the browser, because it belongs to the person and not to the saved game. */
export interface ComfortSettings {
  /** The hand that holds the rod. */
  rodHand: 'left' | 'right';
  /** Turn in steps of 30 degrees, which few people get sick from, or smoothly. */
  smoothTurn: boolean;
  /** Darken the corner of the eye while the stick moves or turns the player. */
  vignette: boolean;
  /** Raise the view to standing height for someone in a chair. */
  seated: boolean;
  /** Show the depth of the bait, on the flat screen too. */
  gauge: boolean;
  /** Show the fishing guide: what the fish think of the bait, and what to do in a fight. */
  guide: boolean;
  /** Show a marker over the float or the lure. */
  marker: boolean;
}

const KEY = 'f4r.comfort';
const DEFAULTS: ComfortSettings = { rodHand: 'right', smoothTurn: false, vignette: true, seated: false, gauge: true, guide: true, marker: true };

/** What was stored, with anything missing or broken replaced by the default. */
export function readComfort(text: string | null): ComfortSettings {
  const out = { ...DEFAULTS };
  let raw: unknown = null;
  try { raw = JSON.parse(text ?? 'null'); } catch { /* A broken entry counts as none. */ }
  if (!raw || typeof raw !== 'object') return out;
  const r = raw as Partial<Record<keyof ComfortSettings, unknown>>;
  if (r.rodHand === 'left' || r.rodHand === 'right') out.rodHand = r.rodHand;
  for (const k of ['smoothTurn', 'vignette', 'seated', 'gauge', 'guide', 'marker'] as const) if (typeof r[k] === 'boolean') out[k] = r[k] as boolean;
  return out;
}

export class Comfort {
  settings: ComfortSettings;
  constructor() { this.settings = readComfort(typeof localStorage === 'undefined' ? null : localStorage.getItem(KEY)); }
  set(change: Partial<ComfortSettings>) {
    Object.assign(this.settings, change);
    try { localStorage.setItem(KEY, JSON.stringify(this.settings)); } catch { /* Private windows may refuse. It holds until the page closes. */ }
  }
}
