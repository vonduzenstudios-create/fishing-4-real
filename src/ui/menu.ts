import type { Game } from '../game';
import type { LocationDef } from '../content/types';
import { LEVELS } from '../progression/save';
import { el, percent } from './dom';
import { placeUrl } from './pictures';
import { ContestsPage } from './pages/contests';
import { InventoryPage } from './pages/inventory';
import { JournalPage } from './pages/journal';
import { MapPage } from './pages/map';
import { OptionsPage } from './pages/options';
import { number, type Host, type Page, type Tab } from './pages/page';
import { ShopPage } from './pages/shop';
import { TodayPage } from './pages/today';

export interface MenuHost { play(vr: boolean): void; toast(text: string): void; vr(): boolean; depart(to: LocationDef): void; /** Another page is in front. */ shown(): void }

/** The menu on the flat screen: a bar with the pages, the level and the money, and one page below it. */
export class Menu implements Host {
  readonly root = el('aside', { class: 'menu', hidden: true });
  tab: Tab = 'today';
  private pages: Partial<Record<Tab, Page>>; private stall: ShopPage;
  private tabs = new Map<Tab, HTMLButtonElement>(); private body = el('main');
  private level = el('b'); private xp = el('i'); private xpBox = el('div', { class: 'level' }); private purse = el('span', { class: 'cr' });
  private shown: Tab | null = null; private money: number; private counting = 0;

  constructor(readonly game: Game, private host: MenuHost) {
    this.stall = new ShopPage(this);
    this.pages = { today: new TodayPage(this), map: new MapPage(this), inventory: new InventoryPage(this), shop: this.stall, contest: new ContestsPage(this), journal: new JournalPage(this), options: new OptionsPage(this) };
    const names: Record<Tab, string> = { today: 'Today', map: 'Map', inventory: 'Inventory', shop: 'Shop', contest: 'Contests', journal: 'Journal', options: 'Options' };
    const nav = el('nav', { role: 'tablist' });
    for (const id of Object.keys(names) as Tab[]) { const b = el('button', { role: 'tab', 'data-key': `tab-${id}`, hidden: !this.pages[id], click: () => this.go(id) }, names[id]); this.tabs.set(id, b); nav.append(b); }
    nav.addEventListener('keydown', (e) => { const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0, all = [...this.tabs].filter(([, b]) => !b.hidden); if (!step) return; const [id, b] = all[(all.findIndex(([x]) => x === this.tab) + step + all.length) % all.length]; this.go(id); b.focus(); });
    this.xpBox.append(this.level, el('div', { class: 'bar' }, this.xp));
    this.money = game.progress.profile.credits;
    this.root.append(el('header', { class: 'top' }, el('strong', { class: 'brand' }, 'Fishing 4 Real'), nav, this.xpBox, this.purse, el('button', { class: 'main', 'data-key': 'play', click: () => this.play(false) }, 'Go fishing')), this.body);
  }
  /** Add a page that belongs to another part of the game. */
  add(id: Tab, page: Page) { this.pages[id] = page; this.tabs.get(id)!.hidden = false; }

  // --- What the pages ask for ---------------------------------------------------------------------------------------

  play(vr: boolean) { this.host.play(vr); }
  say(text: string | null) { if (text) this.host.toast(text); }
  vr() { return this.host.vr(); }
  depart(to: LocationDef) { this.host.depart(to); }
  go(tab: Tab) { if (tab === this.tab && !this.root.hidden) return; this.game.audio.press(); this.tab = tab; this.render(); }
  shop(at: { category?: string; item?: string }) { this.stall.open(at); this.tab = 'shop'; this.render(); }
  coin() { this.game.audio.coin(); }

  /** The page covers the whole view, so that the world behind it need not be drawn. */
  get covers() { return !this.root.hidden && this.tab !== 'today'; }

  render() {
    const { game } = this, p = game.progress, from = LEVELS[p.level - 1] ?? 0, to = LEVELS[p.level] ?? p.profile.xp, page = this.pages[this.tab]!;
    this.root.dataset.tab = this.tab;
    for (const [id, b] of this.tabs) b.setAttribute('aria-selected', String(id === this.tab));
    this.level.textContent = `Level ${p.level}`; this.xp.style.width = percent((p.profile.xp - from) / Math.max(1, to - from)); this.xpBox.title = `${number(p.profile.xp)} of ${number(to)} XP`;
    this.count(p.profile.credits);
    // The style sheet uses this, and an address in a variable counts from the sheet's own folder. So give the whole address.
    this.root.style.setProperty('--place', `url("${new URL(placeUrl(game.location.id), document.baseURI).href}")`);
    if (this.shown !== this.tab) {
      if (this.shown) this.pages[this.shown]?.hide?.();
      this.shown = this.tab; this.body.replaceChildren(page.root); this.host.shown(); page.root.classList.remove('enter'); void page.root.offsetWidth; page.root.classList.add('enter');
    }
    page.render();
  }
  close() { if (this.shown) this.pages[this.shown]?.hide?.(); }

  /** The money runs up or down to its new amount. */
  private count(to: number) {
    cancelAnimationFrame(this.counting);
    const from = this.money, t0 = performance.now(), show = (n: number) => { this.money = n; this.purse.textContent = number(n); };
    if (from === to || this.root.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches) return show(to);
    this.purse.dataset.trend = to > from ? 'up' : 'down';
    const step = (now: number) => { const k = Math.min(1, (now - t0) / 550); show(Math.round(from + (to - from) * (1 - (1 - k) ** 3))); if (k < 1) this.counting = requestAnimationFrame(step); else delete this.purse.dataset.trend; };
    this.counting = requestAnimationFrame(step);
  }
}
