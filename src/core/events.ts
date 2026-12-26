import type { CatchRecord } from '../sim/types';

export interface News { kind: 'job' | 'goal' | 'species' | 'best' | 'level' | 'legend' | 'contest'; title: string; credits?: number; xp?: number; /** The fish on the card. */ species?: string }

/** Everything that happens in a session. Audio, UI, haptics and progression only listen here. */
export interface GameEvents {
  /** `clean` is a cast let go at the very top of the swing. */
  cast: { power: number; clean: boolean };
  splash: { x: number; z: number; strength: number };
  nibble: { speciesId: string };
  strike: { speciesId: string };
  hooked: { speciesId: string; quality: number };
  lost: { reason: 'line' | 'hook' | 'rod' | 'teeth'; speciesId?: string; /** Metres of line that were out. */ lineOut?: number; weight?: number };
  /** A hooked fish falls back into the water. */
  jump: { x: number; z: number; weight: number };
  /** A hooked fish beats the surface. `strength` is 0..1. */
  thrash: { x: number; z: number; strength: number };
  /** Pulling the rod to the side made the fish turn round. */
  turned: Record<string, never>;
  /** A rod on its stand: a touch, a fish that has the bait, one that hooked itself, or one that got away. `rig` counts from 0. */
  alarm: { rig: number; state: 'touch' | 'bite' | 'run' | 'gone' };
  /** Groundbait hit the water. */
  fed: { x: number; z: number; id: string };
  /** The lure hangs on the bottom, or came free. */
  snag: { on: boolean };
  landed: CatchRecord;
  released: CatchRecord;
  kept: CatchRecord;
  /** A new hole in the ice. `depth` is the depth of the water below it. */
  drilled: { x: number; z: number; depth: number };
  reelClick: { slip: boolean };
  /** A contest begins, the lead changes, the last minute runs, or it is over. */
  contest: { state: 'start' | 'lead' | 'behind' | 'minute' | 'over' };
  /** A new level, and what it opened in the shop: ids of tackle and boats. */
  levelUp: { level: number; opens: string[] };
  /** Something to tell the player. With `news`, the flat screen shows it as a card instead of a line of text. */
  message: { text: string; news?: News };
  progress: Record<string, never>;
}

type Handler<T> = (payload: T) => void;

export class EventBus {
  private map = new Map<keyof GameEvents, Set<Handler<never>>>();
  on<K extends keyof GameEvents>(type: K, fn: Handler<GameEvents[K]>) {
    let set = this.map.get(type);
    if (!set) this.map.set(type, (set = new Set()));
    set.add(fn as Handler<never>);
    return () => set.delete(fn as Handler<never>);
  }
  emit<K extends keyof GameEvents>(type: K, payload: GameEvents[K]) {
    this.map.get(type)?.forEach((fn) => (fn as Handler<GameEvents[K]>)(payload));
  }
}
