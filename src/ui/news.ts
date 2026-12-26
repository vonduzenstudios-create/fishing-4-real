import type { Game } from '../game';
import type { News } from '../core/events';
import { boats, tackle } from '../content/registry';
import { el } from './dom';
import { fishPic, shopPic, tacklePic } from './pictures';

const KINDS: Record<News['kind'], string> = { job: 'Job done', goal: 'Goal reached', species: 'New species', best: 'Your personal best', level: 'New level', legend: 'You caught a legend', contest: 'Competition' };

/**
 * What the player hears about while fishing. Three places, so that nothing gets in the way of the rest: a line of text for
 * what counts right now, small cards for what was achieved, and a banner for a new level.
 */
export class NewsDesk {
  readonly line = el('div', { class: 'toast', role: 'status' }); readonly cards = el('div', { class: 'news', role: 'log' }); readonly banner = el('section', { class: 'banner', hidden: true, role: 'status' });
  private queue: string[] = []; private timer = 0; private waiting: News[] = []; private bannerTimer = 0;

  constructor(game: Game, private open: (item: string) => void) {
    game.bus.on('message', ({ text, news }) => { if (!news) this.say(text); else if (news.kind !== 'level') this.tell(news); });
    game.bus.on('levelUp', ({ level, opens }) => this.level(level, opens));
  }

  /** Lines wait for each other, so that several at once can all be read. What the fish does cannot wait. */
  say(text: string, now = false) {
    if (now) { clearTimeout(this.timer); this.timer = 0; this.queue.unshift(text); } else if (this.queue.length < 5) this.queue.push(text);
    if (!this.timer) this.next();
  }
  private next() {
    const text = this.queue.shift();
    this.line.classList.toggle('on', text !== undefined);
    if (text === undefined) { this.timer = 0; return; }
    this.line.textContent = text;
    this.timer = window.setTimeout(() => this.next(), this.queue.length ? 1900 : 2600);
  }

  private tell(n: News) { this.waiting.push(n); this.deal(); }
  /** At most three cards at a time. */
  private deal() {
    while (this.waiting.length && this.cards.childElementCount < 3) {
      const n = this.waiting.shift()!, card = el('article', { 'data-kind': n.kind }, n.species ? fishPic(n.species) : el('i', { class: 'seal' }), el('div', {}, el('small', {}, KINDS[n.kind]), el('strong', {}, n.title),
        (n.credits || n.xp) ? el('span', { class: 'reward' }, !!n.credits && el('span', { class: 'cr' }, n.credits.toLocaleString('en')), !!n.xp && el('span', {}, `${n.xp} XP`)) : null));
      this.cards.append(card);
      setTimeout(() => { card.classList.add('leaving'); setTimeout(() => { card.remove(); this.deal(); }, 320); }, 5200);
    }
  }

  private level(level: number, opens: string[]) {
    const items = opens.map((id) => { const t = tackle.get(id), b = boats.get(id); return t ? { id, name: t.name, pic: tacklePic(t) } : b ? { id, name: b.name, pic: shopPic(id) } : null; }).filter((x) => !!x);
    clearTimeout(this.bannerTimer);
    this.banner.replaceChildren(el('small', {}, 'You reached'), el('strong', {}, `Level ${level}`));
    if (items.length) this.banner.append(el('p', {}, items.length === 1 ? 'New in the shop' : `${items.length} new things in the shop`), el('div', {}, ...items.slice(0, 5).map((i) => el('button', { title: i.name, 'aria-label': i.name, click: () => this.open(i.id) }, i.pic))));
    this.banner.hidden = false; this.banner.classList.remove('enter'); void this.banner.offsetWidth; this.banner.classList.add('enter');
    this.bannerTimer = window.setTimeout(() => { this.banner.hidden = true; }, 7000);
  }
}
