import type { BoatDef, TackleDef } from '../../content/types';
import type { Game } from '../../game';
import { canUseBoat, ownsBoat } from '../../progression/boats';
import { watersFor } from '../../content/registry';
import { el, percent, type Kid } from '../dom';
import { fishPic, shopPic, tacklePic } from '../pictures';
import { statsOf, takers, type Stat } from '../stats';
import { actionsFor, facts, inUse, likedHere, stateOf, type Action } from '../tackleList';
import { number, type Host } from './page';

// How an item looks wherever it is shown: as a card in a grid, and in full beside it. The shop and the inventory share this.

export const statRow = (s: Stat) => {
  const fill = el('i'), track = el('div', { class: 'track' }, fill), from = s.from ?? 0;
  fill.style.left = percent(from); fill.style.width = percent(s.part - from);
  if (s.now !== undefined) { const u = el('u', { title: 'What is on your rod now' }); u.style.left = percent(s.now); track.append(u); }
  return el('div', { class: `stat${s.trend ? (s.trend > 0 ? ' up' : ' down') : ''}` }, el('span', {}, s.label), el('b', {}, s.text), track);
};

/** One item in a grid. */
export function card(game: Game, t: TackleDef, on: boolean, pick: () => void) {
  const p = game.progress, own = p.owns(t.id), locked = !own && p.level < t.unlockLevel, state = stateOf(game, t), used = inUse(game, t);
  return el('button', { class: `ware${locked ? ' locked' : ''}${own ? ' own' : ''}`, 'data-key': `ware-${t.id}`, 'aria-pressed': String(on), click: pick },
    el('span', { class: 'shelf' }, tacklePic(t), likedHere(game, t) && el('em', { class: 'tag' }, 'Liked here'), !own && !locked && p.level > 1 && t.unlockLevel === p.level && el('em', { class: 'tag new' }, 'New')),
    el('strong', {}, t.name), el('small', {}, facts(game, t)[0]?.text ?? ''),
    el('span', { class: 'price' }, used ? 'On your rod' : state || (own ? 'Yours' : locked ? el('span', { class: 'lock' }, `Level ${t.unlockLevel}`) : el('span', { class: `cr${p.profile.credits < t.price ? ' short' : ''}` }, number(t.price)))));
}

/** The buttons below an item. The first one that can be pressed is the main one. */
export function acts(host: Host, list: (Action & { after?: () => void })[], id: string) {
  const main = list.findIndex((a) => a.enabled);
  return el('div', { class: 'acts' }, ...list.flatMap((a, i) => [el('button', { class: i === main ? 'main' : '', 'data-key': `act-${id}-${a.kind}`, disabled: !a.enabled, click: () => { const problem = a.run(); if (!problem && (a.kind === 'buy' || a.kind === 'repair')) host.coin(); host.say(problem); a.after?.(); } }, a.label), !!a.why && el('small', { class: 'why' }, a.why)]));
}

/** An item in full. */
export function detail(host: Host, t: TackleDef, extra: Kid = null): Kid[] {
  const { game } = host, stats = statsOf(game, t), who = takers(game, t), state = stateOf(game, t), rest = facts(game, t).slice(t.type === 'lure' ? 2 : 0).filter((f) => !stats.some((s) => f.text.includes(s.text))).map((f) => f.text);
  return [el('div', { class: 'stage' }, tacklePic(t)),
    el('div', { class: 'words', 'data-scroll': `words-${t.id}` }, el('h2', {}, t.name), state && el('p', { class: 'state' }, state), el('p', {}, t.blurb), rest.length > 0 && el('p', { class: 'more' }, rest.join(', ').replace(/^./, (c) => c.toUpperCase())),
      stats.length > 0 && el('div', { class: 'stats' }, ...stats.map(statRow)),
      (who.known.length > 0 || who.more > 0) && el('div', { class: 'takers' }, el('h3', {}, `Taken at ${game.location.name} by`), el('div', {}, ...who.known.slice(0, 6).map((s) => el('span', { title: s.name }, fishPic(s.id), s.name)), who.more > 0 && el('small', {}, who.known.length ? `and ${who.more} you have not caught yet` : `${who.more} species you have not caught yet`)))),
    extra, acts(host, actionsFor(game, t), t.id)];
}

// --- Boats ----------------------------------------------------------------------------------------------------------

const knots = (ms: number) => `${Math.round(ms * 3.6)} km/h`;
export function boatCard(game: Game, b: BoatDef, on: boolean, pick: () => void) {
  const p = game.progress, own = ownsBoat(p.profile, b.id), locked = !own && p.level < b.unlockLevel;
  return el('button', { class: `ware wide${locked ? ' locked' : ''}${own ? ' own' : ''}`, 'data-key': `ware-${b.id}`, 'aria-pressed': String(on), click: pick }, el('span', { class: 'shelf' }, shopPic(b.id)), el('strong', {}, b.name), el('small', {}, b.use),
    el('span', { class: 'price' }, own ? 'Yours' : canUseBoat(p.profile, b.id) ? 'Rented today' : locked ? el('span', { class: 'lock' }, `Level ${b.unlockLevel}`) : el('span', { class: `cr${p.profile.credits < b.price ? ' short' : ''}` }, number(b.price))));
}
const DRIVE = { paddle: 'Paddle, needs both hands', pedal: 'Pedals, leave your hands free', tiller: 'Outboard with a tiller', wheel: 'Wheel at a console' };
export function boatDetail(host: Host, b: BoatDef, all: BoatDef[]): Kid[] {
  const { game } = host, p = game.progress, { credits } = p.profile, own = ownsBoat(p.profile, b.id), most = (f: (x: BoatDef) => number) => Math.max(...all.map(f)), waters = watersFor(b.id), here = waters.includes(game.location);
  const short = (n: number) => (p.level < b.unlockLevel ? `Opens at level ${b.unlockLevel}` : credits < n ? `You need ${number(n - credits)} more credits` : undefined), list: Action[] = [];
  if (!own) list.push({ kind: 'buy', label: `Buy for ${number(b.price)}`, enabled: !short(b.price), why: short(b.price), run: () => p.buyBoat(b.id) });
  if (!own && here) list.push(canUseBoat(p.profile, b.id) ? { kind: 'use', label: 'Rented until the end of the day', enabled: false, run: () => null } : { kind: 'buy', label: `Rent today for ${number(b.rent)}`, enabled: !short(b.rent), why: short(b.rent) === short(b.price) ? undefined : short(b.rent), run: () => p.rentBoat(b.id) });
  return [el('div', { class: 'stage' }, shopPic(b.id)),
    el('div', { class: 'words', 'data-scroll': `words-${b.id}` }, el('h2', {}, b.name), own && el('p', { class: 'state' }, 'Yours. It waits at every dock that suits it.'), el('p', {}, b.blurb), el('p', { class: 'more' }, `${DRIVE[b.drive]}.${b.sonar ? ' Has an echo sounder.' : ''}`),
      el('div', { class: 'stats' }, statRow({ label: 'Speed', text: knots(b.topSpeed), part: b.topSpeed / most((x) => x.topSpeed) }), statRow({ label: 'Length', text: `${b.length} m`, part: b.length / most((x) => x.length) }), statRow({ label: 'Anchor holds to', text: `${b.anchor} m`, part: b.anchor / most((x) => x.anchor) }), statRow({ label: 'Heard by fish', text: b.noise < 0.15 ? 'hardly' : b.noise < 0.5 ? 'a little' : 'from afar', part: Math.max(0.05, b.noise) })),
      el('div', { class: 'takers' }, el('h3', {}, 'Waits for you at'), el('p', {}, waters.map((l) => l.name).join(', ') || 'No place yet'))),
    acts(host, list, b.id)];
}
