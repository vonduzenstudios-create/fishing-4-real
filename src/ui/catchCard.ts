import type { Game } from '../game';
import { species } from '../content/registry';
import type { CatchRecord } from '../sim/types';
import { bar, el } from './dom';
import { catchLines, kg, rank } from './format';

/** What the player reads while the fish is in the hands. The fish fills the lower half of the view, so the card keeps to the side. */
export class CatchCard {
  readonly root = el('section', { class: 'catch', hidden: true });
  /** Heaviest catch of this species before this one. */
  private before = 0;
  constructor(private game: Game) {
    const { bus } = game, done = () => { this.root.hidden = true; };
    bus.on('hooked', ({ speciesId }) => { this.before = game.progress.profile.records[speciesId]?.weight ?? 0; });
    bus.on('landed', (r) => this.show(r)); bus.on('kept', done); bus.on('released', done);
  }
  private show(r: CatchRecord) {
    const s = species.get(r.speciesId)!, l = catchLines(r), p = this.game.progress, why = p.whyNotKeep(r), { before } = this;
    const news = !before ? 'New species' : r.weight > before ? `Personal best, ${kg(r.weight - before)} more` : '', scale = el('div', { class: 'scale' }, el('i'), el('u'));
    (scale.firstChild as HTMLElement).style.width = `${rank(s.weight, r.weight) * 100}%`; (scale.lastChild as HTMLElement).style.left = `${rank(s.weight, s.weight.trophy) * 100}%`;
    const base = r.xp - (r.bonus ?? []).reduce((n, b) => n + b.xp, 0);
    this.root.dataset.tier = r.legend ? 'legend' : r.tier;
    this.root.replaceChildren(r.legend || l.tier || news ? el('div', { class: 'tier' }, ...[r.legend ? 'Legend' : l.tier, news].filter(Boolean).map((x) => el('span', {}, x))) : '', el('h2', {}, r.legend ?? s.name), el('p', { class: 'latin' }, r.legend ? s.name : s.latin),
      el('div', { class: 'size' }, el('b', {}, l.weight), el('b', {}, l.length)), scale, el('div', { class: 'ends' }, el('span', {}, before ? `Your best ${kg(before)}` : `Usual ${kg(s.weight.common)}`), el('span', {}, r.weight >= s.weight.trophy ? `Record ${kg(s.weight.record)}` : `Trophy from ${kg(s.weight.trophy)}`)),
      el('dl', { class: 'gains' }, ...[{ text: 'Catch', xp: base }, ...(r.bonus ?? [])].flatMap((b) => [el('dt', {}, b.text), el('dd', {}, `+${b.xp}`)]), el('dt', { class: 'sum' }, 'Experience'), el('dd', { class: 'sum' }, `${r.xp} XP`)),
      el('div', { class: `keep${why ? ' no' : ''}` }, el('kbd', {}, 'E'), el('span', {}, ...(why ? [`${why}.`] : ['Keep it', el('span', { class: 'cr' }, r.credits.toLocaleString('en'))]))),
      ...(why ? [] : [bar((p.catchWeight + r.weight) / p.net.capacity), el('small', {}, `Net ${kg(p.catchWeight)} of ${p.net.capacity} kg`)]),
      el('div', { class: 'keep' }, el('kbd', {}, 'Q'), el('span', {}, 'Release it', el('b', {}, `+${10 + Math.round(r.xp * 0.25)} XP`))));
    this.root.hidden = false;
  }
}
