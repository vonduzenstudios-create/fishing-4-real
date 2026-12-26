import { boats, tackle } from '../../content/registry';
import type { TackleDef } from '../../content/types';
import { suits } from '../../progression/profile';
import { choice, el, swap, type Kid } from '../dom';
import { fishPic, shopPic, tacklePic } from '../pictures';
import { categories, categoryOf, likedHere, LURE_KINDS, slotOf, slotUsable, type Category } from '../tackleList';
import { number, type Host, type Page } from './page';
import { boatCard, boatDetail, card, detail } from './wares';

type Filter = 'here' | 'liked' | 'afford' | 'all';
const BOATS: Category = { id: 'boats', name: 'Boats', types: [] };

/** The tackle shop: departments on the left, the shelves in the middle, and the chosen item on the right. */
export class ShopPage implements Page {
  readonly root = el('section', { class: 'shop', 'aria-label': 'Shop' });
  private category: Category = categories[0]; private filter: Filter = 'here'; private kind = 0;
  /** The item last looked at in each department. */
  private chosen = new Map<string, string>();
  constructor(private host: Host) { void fishPic; }

  open(at: { category?: string; item?: string }) {
    const t = at.item ? tackle.get(at.item) : null, boat = at.item ? boats.get(at.item) : null;
    if (t) { this.category = categoryOf(t); this.chosen.set(this.category.id, t.id); this.filter = suits(t, this.host.game.progress.onIce) ? 'here' : 'all'; this.kind = 0; }
    else if (boat) { this.category = BOATS; this.chosen.set('boats', boat.id); }
    else this.category = [...categories, BOATS].find((c) => c.id === at.category) ?? this.category;
  }
  private get departments() { return boats.size ? [...categories, BOATS] : categories; }
  private inCategory(c: Category) { return [...tackle.values()].filter((t) => c.types.includes(t.type)); }

  private items(): TackleDef[] {
    const { game } = this.host, p = game.progress, lures = this.category.id === 'lures', test = LURE_KINDS[this.kind]?.[1] ?? (() => true);
    return this.inCategory(this.category).filter((t) => (!lures || test(t)) && (this.filter === 'all' || (suits(t, p.onIce) && (this.filter === 'here' || (this.filter === 'liked' ? likedHere(game, t) : p.level >= t.unlockLevel && p.profile.credits >= t.price)))))
      .sort((a, b) => a.unlockLevel - b.unlockLevel || a.price - b.price);
  }

  render() {
    const { host, category } = this, { game } = host, isBoats = category === BOATS, bait = category.id === 'lures' || category.id === 'bait';
    if (this.filter === 'liked' && !bait) this.filter = 'here';
    const pick = (id: string) => () => { this.chosen.set(category.id, id); this.render(); this.root.querySelector('.counter')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); };
    let shelf: Kid[], counter: Kid[], filters: Kid = null;
    if (isBoats) {
      const all = [...boats.values()].sort((a, b) => a.price - b.price), on = all.find((b) => b.id === this.chosen.get('boats')) ?? all[0];
      shelf = all.map((b) => boatCard(game, b, b === on, pick(b.id))); counter = boatDetail(host, on, all);
    } else {
      const list = this.items(), on = list.find((t) => t.id === this.chosen.get(category.id)) ?? list[0], slot = on && slotOf(on);
      shelf = list.length ? list.map((t) => card(game, t, t === on, pick(t.id))) : [el('p', { class: 'empty' }, 'Nothing here fits that choice.')];
      counter = on ? detail(host, on, slot && !slotUsable(game, slot) ? el('p', { class: 'note' }, 'For a rod with a float or a bottom rig.') : null) : [];
      filters = el('div', { class: 'filters' },
        choice<Filter>('Show', [['here', game.progress.onIce ? 'For the ice' : 'For open water'], ...(bait ? [['liked', `Liked at ${game.location.name}`] as [Filter, string]] : []), ['afford', 'I can buy now'], ['all', 'Everything']], this.filter, (v) => { this.filter = v; this.render(); }),
        category.id === 'lures' && choice('Kind of lure', LURE_KINDS.map(([name], i) => [String(i), name] as [string, string]), String(this.kind), (v) => { this.kind = Number(v); this.render(); }, 'choice small'));
    }
    swap(this.root,
      el('nav', { class: 'departments', 'data-scroll': 'departments', 'aria-label': 'Departments' }, ...this.departments.map((c) => { const first = c === BOATS ? shopPic([...boats.values()][0].id) : tacklePic(this.sample(c)); return el('button', { 'data-key': `cat-${c.id}`, 'aria-pressed': String(c === category), click: () => { this.category = c; this.kind = 0; this.render(); } }, first, el('span', {}, c.name), el('small', {}, number(c === BOATS ? boats.size : this.inCategory(c).length))); })),
      el('div', { class: 'floor' }, filters, el('div', { class: 'shelves', 'data-scroll': `shelf-${category.id}-${this.kind}-${this.filter}` }, ...shelf)),
      el('aside', { class: 'counter' }, ...counter));
  }
  /** The item whose picture stands for a department: one from the middle of its shelf. */
  private sample(c: Category) { const all = this.inCategory(c).sort((a, b) => a.price - b.price); return all[Math.floor(all.length * 0.55)]; }
}
