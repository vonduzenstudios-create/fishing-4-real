import type { TackleDef } from '../content/types';
import { assetUrl } from '../render/assets';
import { el, svg } from './dom';
import { icon } from './icons';

// Every picture is found by its name: public/assets/shop/<id>.webp, fish/<id>.webp and places/<id>.webp. tools/shop.mjs and
// tools/places.mjs take them. What has none yet shows its icon, or nothing, so that new content never breaks the menu.

const urls = { shop: (id: string) => assetUrl(`shop/${id}.webp`), fish: (id: string) => assetUrl(`fish/${id}.webp`), places: (id: string) => assetUrl(`places/${id}.webp`) };
export const WORLD = assetUrl('ui/world.webp');
export const placeUrl = urls.places;

function image(src: string, cls: string, alt: string, other: () => Node | null) {
  const i = el('img', { class: cls, src, alt, draggable: 'false' });
  i.addEventListener('error', () => { const o = other(); if (o) i.replaceWith(o); else i.style.visibility = 'hidden'; }, { once: true });
  return i;
}
export const tacklePic = (t: TackleDef, cls = 'pic') => image(urls.shop(t.id), cls, '', () => icon(t));
/** A picture from the shop for something that is no tackle, such as a boat. */
export const shopPic = (id: string, cls = 'pic') => image(urls.shop(id), cls, '', () => { const i = svg('svg', { viewBox: '0 0 64 36', class: 'icon', fill: 'none' }); i.append(svg('path', { d: 'M4 17h56c-4 9-10 12-18 12H18C11 29 6 25 4 17zM10 17l4-4h34l6 4' })); return i; });
/** A fish that has not been caught is only an outline. */
export const fishPic = (id: string, caught = true, cls = 'pic') => image(urls.fish(id), caught ? cls : `${cls} unknown`, '', () => null);
export const placePic = (id: string, cls = 'photo') => image(urls.places(id), cls, '', () => null);

const loaded = new Map<string, HTMLImageElement | null>();
/** The same pictures for drawing on a canvas. Returns null until it is there, and then calls `ready`. */
export function canvasPic(kind: keyof typeof urls | 'world', id: string, ready: () => void): HTMLImageElement | null {
  const src = kind === 'world' ? WORLD : urls[kind](id), have = loaded.get(src);
  if (have !== undefined) return have;
  loaded.set(src, null);
  const i = new Image(); i.onload = () => { loaded.set(src, i); ready(); }; i.src = src;
  return null;
}
