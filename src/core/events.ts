import type { CatchRecord } from '../sim/types';

/** Everything that happens in a session. Audio, UI, haptics and progression only listen here. */
export interface GameEvents {
  cast: { power: number };
  splash: { x: number; z: number; strength: number };
  nibble: { speciesId: string };
  strike: { speciesId: string };
  hooked: { speciesId: string; quality: number };
  lost: { reason: 'line' | 'hook' | 'rod' | 'teeth'; speciesId?: string; /** Metres of line that were out. */ lineOut?: number; weight?: number };
  jump: { x: number; z: number; weight: number };
  landed: CatchRecord;
  released: CatchRecord;
  kept: CatchRecord;
  /** A new hole in the ice. `depth` is the depth of the water below it. */
  drilled: { x: number; z: number; depth: number };
  reelClick: { slip: boolean };
  /** A new level, and how many things it opened in the shop. */
  levelUp: { level: number };
  message: { text: string };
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
