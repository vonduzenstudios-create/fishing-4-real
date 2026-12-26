import { boats, species, tackle } from '../../content/registry';
import { review } from '../../progression/advice';
import { RIGS } from '../../progression/profile';
import { terminalOf } from '../../sim/rig';
import { choice, bar, el, percent, swap, type Kid } from '../dom';
import { kg } from '../format';
import { fishPic, tacklePic } from '../pictures';
import { chain } from '../stats';
import { categories, current, equip, inUse, itemsFor, SLOTS, slotUsable, stateOf, takeRig, use, type Slot } from '../tackleList';
import { number, plural, type Host, type Page } from './page';
import { boatCard, boatDetail, detail } from './wares';

type Shelf = 'rods' | 'net' | 'boats';
/** From the hand to the hook, the way the line runs. */
const ORDER: Slot[] = ['rod', 'reel', 'line', 'leader', 'terminal', 'hook', 'bait', 'feed'];
const TITLE = Object.fromEntries(SLOTS.map((s) => [s.slot, s.title])) as Record<Slot, string>;

/** Your things: the rods that stand ready with everything on them, the net with the catch, and your boats. */
export class InventoryPage implements Page {
  readonly root = el('section', { class: 'inventory', 'aria-label': 'Inventory' });
  private shelf: Shelf = 'rods'; private slot: Slot = 'terminal'; private item: string | null = null; private boat: string | null = null;
  constructor(private host: Host) {}

  render() {
    const { game } = this.host, p = game.progress, n = p.profile.catch.length, mine = [...boats.values()].filter((b) => p.ownsBoat(b.id) || p.canUseBoat(b.id));
    const tabs: [Shelf, string][] = [['rods', p.onIce ? 'Ice rod' : 'Rods'], ['net', n ? `Net, ${plural(n, 'fish', 'fish')}` : 'Net'], ...(boats.size ? [['boats', mine.length ? `Boats, ${mine.length}` : 'Boats'] as [Shelf, string]] : [])];
    const body = { rods: () => this.rods(), net: () => this.net(), boats: () => this.boats(mine) }[this.shelf]();
    this.root.dataset.shelf = this.shelf;
    swap(this.root, choice('Your things', tabs, this.shelf, (v) => { this.shelf = v; this.render(); }, 'choice shelves-of'), ...body);
  }

  // --- Rods ---------------------------------------------------------------------------------------------------------

  private act(problem: string | null) { this.host.say(problem); this.render(); }
  private rods(): Kid[] {
    const { host } = this, { game } = host, p = game.progress, busy = game.session.phase !== 'ready';
    if (!slotUsable(game, this.slot)) this.slot = 'terminal';
    const slot = this.slot, mine = itemsFor(game, slot).filter((t) => p.owns(t.id)), on = current(game, slot), shown = mine.find((t) => t.id === this.item) ?? on ?? mine[0] ?? null;
    const wall = p.onIce ? null : el('div', { class: 'rigs', role: 'group', 'aria-label': 'Your rods' }, ...Array.from({ length: RIGS }, (_, i) => {
      const hand = i === p.profile.rig, r = hand ? p.loadout : p.profile.rigs[i], t = r && tackle.get(r.terminal), rod = r && tackle.get(r.rod);
      return el('button', { 'data-key': `rig-${i}`, 'aria-pressed': String(hand), title: `Key ${i + 1}`, click: () => { if (!hand) { this.item = null; this.act(takeRig(game, i)); } } }, el('b', {}, String(i + 1)), t ? tacklePic(t) : el('span', { class: 'pic none' }), el('span', {}, el('strong', {}, r && t ? terminalOf(r).name : 'Empty stand'), el('small', {}, hand ? 'In your hand' : game.session.rests.some((x) => x.rig === i) ? 'On its stand, line in the water' : rod ? rod.name : 'Take it to set it up')));
    }));
    const tile = (s: Slot) => {
      const t = current(game, s), ok = slotUsable(game, s), state = t ? stateOf(game, t) : '';
      const e = el('button', { class: `part ${s}${t ? '' : ' bare'}`, 'data-key': `slot-${s}`, 'aria-pressed': String(slot === s), disabled: !ok, click: () => { this.slot = s; this.item = null; this.render(); } },
        el('small', {}, TITLE[s]), t ? tacklePic(t) : el('span', { class: 'pic none' }, ok ? '+' : ''), el('strong', {}, t?.name ?? (!ok ? 'Not for a lure' : s === 'hook' ? 'Comes with the rig' : 'None')), !!state && el('em', { class: state === 'Broken' ? 'bad' : '' }, state));
      // Tackle can be dropped on its place.
      e.addEventListener('dragover', (d) => { if (ok && d.dataTransfer?.types.includes(`f4r/${s}`)) d.preventDefault(); });
      e.addEventListener('drop', (d) => { const id = d.dataTransfer?.getData(`f4r/${s}`); if (id) { d.preventDefault(); this.act(use(game, s, id)); } });
      return e;
    };
    const term = terminalOf(p.loadout), float = term.type === 'floatRig' && term.rig !== 'bottom', out = el('output', {}, `${term.type === 'floatRig' ? term.leader.toFixed(1) : ''} m`);
    const bench = el('div', { class: 'bench', 'data-scroll': 'bench' }, wall,
      el('div', { class: 'assembly' }, ...ORDER.map(tile)),
      float && el('label', { class: 'depth' }, el('span', {}, 'Bait below the float'), el('input', { type: 'range', min: '0.2', max: '8', step: '0.1', value: String(term.leader), 'data-key': 'depth', disabled: busy, input: (e) => { out.textContent = `${Number((e.target as HTMLInputElement).value).toFixed(1)} m`; }, change: (e) => this.act(equip(game, { depth: Number((e.target as HTMLInputElement).value) })) }), out),
      el('div', { class: 'verdict' },
        el('section', { class: 'chain' }, el('h3', {}, 'What gives way first'), ...chain(game).map((c) => { const i = el('i'); i.style.width = percent(c.part); return el('div', { class: `link${c.weakest ? ' weakest' : ''}${c.brake ? ' brake' : ''}` }, el('span', {}, c.name), el('div', { class: 'track' }, i), el('b', {}, c.text)); })),
        el('section', {}, el('h3', {}, `At ${game.location.name}`), el('ul', { class: 'remarks' }, ...review(p.loadout, game.location).map((r) => el('li', { class: r.good ? 'good' : 'bad' }, r.text))))));
    const cat = categories.find((c) => SLOTS.find((s) => s.slot === slot)!.types.some((x) => c.types.includes(x)))!, bag = el('div', { class: 'bag', 'data-scroll': `bag-${slot}`, role: 'group', 'aria-label': `Your ${cat.name.toLowerCase()}` }, ...mine.map((t) => {
      const e = el('button', { 'data-key': `bag-${t.id}`, class: inUse(game, t) ? 'used' : '', draggable: 'true', title: t.name, 'aria-label': t.name, 'aria-pressed': String(t === shown), click: () => { this.item = t.id; this.render(); }, dblclick: () => { if (!inUse(game, t)) this.act(use(game, slot, t.id)); } }, tacklePic(t), Number.isFinite(p.left(t.id)) && t.type !== 'line' && p.left(t.id) > 1 && el('small', {}, String(p.left(t.id))));
      e.addEventListener('dragstart', (d) => { d.dataTransfer?.setData(`f4r/${slot}`, t.id); });
      return e;
    }), el('button', { class: 'more', 'data-key': 'to-shop', title: 'More in the shop', 'aria-label': 'More in the shop', click: () => host.shop({ category: cat.id }) }, '+'));
    return [bench, el('aside', { class: 'counter' }, el('h3', { class: 'bag-title' }, `Your ${slot === 'terminal' ? 'lures and rigs' : cat.name.toLowerCase()}`), bag, busy && el('p', { class: 'note' }, 'Reel in to change your tackle.'), ...(shown ? detail(host, shown) : [el('p', { class: 'empty' }, `You have no ${cat.name.toLowerCase()} yet.`)]))];
  }

  // --- Net ----------------------------------------------------------------------------------------------------------

  private net(): Kid[] {
    const { host } = this, { game } = host, p = game.progress, fish = p.profile.catch.map((f, i) => ({ ...f, i })).sort((a, b) => b.credits - a.credits), nets = [...tackle.values()].filter((t) => t.type === 'net' && p.owns(t.id));
    const main = el('div', { class: 'bench', 'data-scroll': 'net' }, el('div', { class: 'load-line' }, el('strong', {}, `${kg(p.catchWeight)} of ${p.net.capacity} kg`), bar(p.catchWeight / p.net.capacity), el('span', { class: 'cr' }, number(p.catchValue))),
      fish.length ? el('div', { class: 'catches' }, ...fish.map((f) => el('article', {}, fishPic(f.speciesId), el('strong', {}, species.get(f.speciesId)?.name ?? ''), el('small', {}, kg(f.weight)), el('span', { class: 'cr' }, number(f.credits))))) : el('p', { class: 'empty' }, 'Your net is empty. Keep a fish with E when you have landed it, and it is sold at the end of the day.'));
    const t = nets.find((x) => x.id === this.item) ?? p.net;
    return [main, el('aside', { class: 'counter' }, el('h3', { class: 'bag-title' }, 'Your nets'), el('div', { class: 'bag' }, ...nets.map((x) => el('button', { 'data-key': `bag-${x.id}`, class: inUse(game, x) ? 'used' : '', 'aria-label': x.name, 'aria-pressed': String(x === t), click: () => { this.item = x.id; this.render(); } }, tacklePic(x))), el('button', { class: 'more', 'aria-label': 'More in the shop', click: () => host.shop({ category: 'nets' }) }, '+')), ...detail(host, t))];
  }

  private boats(mine: ReturnType<typeof boats.get>[]): Kid[] {
    const { host } = this, all = [...boats.values()].sort((a, b) => a.price - b.price), list = all.filter((b) => mine.includes(b)), on = list.find((b) => b.id === this.boat) ?? list[0];
    if (!on) return [el('div', { class: 'bench' }, el('p', { class: 'empty' }, 'You have no boat yet. Rent one at a dock for the day, or buy one in the shop.'), el('button', { class: 'main', click: () => host.shop({ category: 'boats' }) }, 'See the boats'))];
    return [el('div', { class: 'bench', 'data-scroll': 'boats' }, el('div', { class: 'shelves' }, ...list.map((b) => boatCard(host.game, b, b === on, () => { this.boat = b.id; this.render(); })))), el('aside', { class: 'counter' }, ...boatDetail(host, on, all))];
  }
}
