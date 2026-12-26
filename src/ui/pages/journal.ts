import { locations, species } from '../../content/registry';
import type { SpeciesDef } from '../../content/types';
import { notes } from '../../progression/advice';
import { GOALS } from '../../progression/goals';
import { bar, choice, el, swap, type Kid } from '../dom';
import { kg, rank } from '../format';
import { fishPic } from '../pictures';
import { number, type Host, type Page } from './page';

type View = 'here' | 'caught' | 'all' | 'goals';

/** Every fish in the game, what you know about it, and your goals. */
export class JournalPage implements Page {
  readonly root = el('section', { class: 'journal', 'aria-label': 'Journal' });
  private view: View = 'here'; private picked: string | null = null;
  constructor(private host: Host) {}

  render() {
    const { game } = this.host, p = game.progress, all = [...species.values()], got = all.filter((s) => p.profile.records[s.id]), local = game.location.fish.map((f) => species.get(f.species)!).filter(Boolean);
    const list = this.view === 'here' ? local : this.view === 'caught' ? got : all, on = list.find((s) => s.id === this.picked) ?? list.find((s) => p.profile.records[s.id]) ?? list[0];
    const head = el('header', {}, choice<View>('Journal', [['here', game.location.name], ['caught', `Caught, ${got.length}`], ['all', `All fish, ${all.length}`], ['goals', `Goals, ${p.profile.goals.length} of ${GOALS.length}`]], this.view, (v) => { this.view = v; this.render(); }));
    if (this.view === 'goals') { swap(this.root, head, this.goals()); return; }
    swap(this.root, head, el('div', { class: 'album', 'data-scroll': `album-${this.view}` }, ...(list.length ? list.map((s) => {
      const r = p.profile.records[s.id];
      return el('button', { class: `fish${r ? '' : ' unseen'}`, 'data-key': `fish-${s.id}`, 'aria-pressed': String(s === on), click: () => { this.picked = s.id; this.render(); } }, fishPic(s.id, !!r), el('strong', {}, s.name), el('small', {}, r ? `Best ${kg(r.weight)}` : 'Not caught yet'), r && r.tier !== 'common' && el('em', { class: 'tag' }, r.tier === 'trophy' ? 'Trophy' : 'Unique'));
    }) : [el('p', { class: 'empty' }, 'Your first fish will be written down here.')])), on ? this.page(on) : null);
  }

  private page(s: SpeciesDef): Kid {
    const p = this.host.game.progress.profile, r = p.records[s.id], j = p.journal[s.id], homes = [...locations.values()].filter((l) => l.fish.some((f) => f.species === s.id));
    const scale = el('div', { class: 'scale' }, el('i'), el('u', { title: `Trophy from ${kg(s.weight.trophy)}` }));
    (scale.firstChild as HTMLElement).style.width = `${r ? rank(s.weight, r.weight) * 100 : 0}%`; (scale.lastChild as HTMLElement).style.left = `${rank(s.weight, s.weight.trophy) * 100}%`;
    return el('aside', { class: 'counter' }, el('div', { class: 'stage' }, fishPic(s.id, !!r)), el('div', { class: 'words', 'data-scroll': `fish-${s.id}` }, el('h2', {}, s.name), el('p', { class: 'latin' }, s.latin),
      r ? el('p', { class: 'best' }, el('b', {}, kg(r.weight)), el('b', {}, `${Math.round(r.length * 100)} cm`)) : el('p', {}, 'Not caught yet. You learn more about a fish each time you catch one.'),
      scale, el('div', { class: 'ends' }, el('span', {}, `Usual ${kg(s.weight.common)}`), el('span', {}, `Trophy ${kg(s.weight.trophy)}`), el('span', {}, `Record ${kg(s.weight.record)}`)),
      j && el('p', {}, `Caught ${number(j.caught)}, released ${number(j.released)}.`),
      el('dl', { class: 'notes' }, ...notes(s, j).flatMap((n) => [el('dt', {}, n.label), el('dd', { class: n.text.startsWith('?') ? 'unknown' : '' }, n.text.startsWith('?') ? `Catch ${n.need - (j?.caught ?? 0)} more to find out` : n.text)]), el('dt', {}, 'Found at'), el('dd', {}, homes.map((l) => l.name).join(', ')))));
  }

  private goals() {
    const { game } = this.host, p = game.progress.profile, seen = new Set<string>(), rows: Kid[] = [];
    // Of every series, show only the next step.
    for (const g of GOALS) {
      const series = g.id.replace(/-\d+$/, ''), steps = GOALS.filter((x) => x.id.replace(/-\d+$/, '') === series), done = steps.filter((x) => p.goals.includes(x.id)).length;
      if (seen.has(series) || (p.goals.includes(g.id) && done < steps.length)) continue;
      seen.add(series);
      const all = done === steps.length, v = Math.min(g.value(p), g.target);
      rows.push(el('article', { class: `goal${all ? ' done' : ''}` }, el('div', { class: 'medals', 'aria-label': `${done} of ${steps.length} steps` }, ...steps.map((x) => el('i', { class: p.goals.includes(x.id) ? 'won' : '' }))), el('strong', {}, (all ? steps[steps.length - 1] : g).name), el('p', {}, all ? 'Complete' : g.text), ...(all ? [] : [bar(v / g.target), el('small', {}, `${number(+v.toFixed(1))} of ${number(g.target)}`), el('span', { class: 'reward' }, el('span', { class: 'cr' }, number(g.credits)), ` and ${number(g.xp)} XP`)])));
    }
    return el('div', { class: 'goals', 'data-scroll': 'goals' }, ...rows);
  }
}
