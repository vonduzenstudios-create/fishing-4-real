import type { Game } from '../../game';
import type { LocationDef } from '../../content/types';

/** What a page may ask of the menu around it. */
export interface Host {
  readonly game: Game;
  play(vr: boolean): void;
  /** Tell the player something now. Null says nothing. */
  say(text: string | null): void;
  vr(): boolean;
  /** Leave for another place. */
  depart(to: LocationDef): void;
  go(tab: Tab): void;
  /** Open the shop at a department, or at one item. */
  shop(at: { category?: string; item?: string }): void;
  /** A short sound for a purchase or a sale. */
  coin(): void;
}
export type Tab = 'today' | 'map' | 'inventory' | 'shop' | 'contest' | 'journal' | 'options';
export interface Page {
  readonly root: HTMLElement;
  render(): void;
  hide?(): void;
}
export const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en')} ${n === 1 ? one : many}`;
export const number = (n: number) => n.toLocaleString('en');
