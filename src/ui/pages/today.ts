import { tackle } from '../../content/registry';
import { LEVELS } from '../../progression/save';
import { terminalOf } from '../../sim/rig';
import { forecastStrip, legendCard } from '../contest';
import { bar, el, swap } from '../dom';
import { kg } from '../format';
import { tacklePic } from '../pictures';
import { number, plural, type Host, type Page } from './page';

/** The first page: where you are, what there is to do today, and the way to the water. The place itself shows beside it. */
export class TodayPage implements Page {
  readonly root = el('section', { class: 'today', 'aria-label': 'Today' });
  private news = '';
  constructor(private host: Host) {}

  render() {
    const { host } = this, { game } = host, p = game.progress, { env, location: here } = game, n = p.profile.catch.length, term = terminalOf(p.loadout), t = tackle.get(p.loadout.terminal)!, rod = tackle.get(p.loadout.rod)!;
    const jobs = p.jobs();
    swap(this.root, el('div', { class: 'column', 'data-scroll': 'today' },
      el('header', {}, el('p', { class: 'over' }, `Day ${p.profile.day}, ${env.clock()}, ${env.current.name.toLowerCase()}`), el('h1', {}, here.name), el('p', {}, here.region)),
      el('div', { class: 'row' }, el('button', { class: 'main big', 'data-key': 'go', click: () => host.play(false) }, 'Go fishing'), host.vr() && el('button', { class: 'big', click: () => host.play(true) }, 'Enter VR'), el('button', { class: 'big', 'data-key': 'map', click: () => host.go('map') }, 'Travel')),
      el('section', {}, el('h2', {}, 'Jobs for today'), ...jobs.map((j) => el('article', { class: `job${j.done >= j.target ? ' done' : ''}` }, el('strong', {}, j.text), el('span', { class: 'reward' }, j.done >= j.target ? 'Done' : el('span', { class: 'cr' }, number(j.credits)), j.done < j.target && ` and ${j.xp} XP`), bar(j.done / j.target), el('small', {}, `${+j.done.toFixed(1)} of ${j.target}`)))),
      forecastStrip(game, (problem) => { host.say(problem); this.render(); }), legendCard(game),
      el('button', { class: 'ready', 'data-key': 'gear', click: () => host.go('inventory') }, tacklePic(t), el('span', {}, el('small', {}, `On your line, rod ${p.onIce ? 'for the ice' : p.profile.rig + 1}`), el('strong', {}, term.name), el('small', {}, rod.name))),
      el('section', { class: 'net' }, el('h2', {}, 'Your net'),
        n ? el('p', {}, `${plural(n, 'fish', 'fish')}, ${kg(p.catchWeight)} of ${p.net.capacity} kg, worth `, el('span', { class: 'cr' }, number(p.catchValue))) : el('p', {}, this.news || 'Empty. Keep fish to sell them at the end of the day, or release them for more experience.'),
        bar(p.catchWeight / p.net.capacity),
        el('div', { class: 'row' }, el('button', { 'data-key': 'day', click: () => this.sleep() }, n ? 'Sell the catch and sleep' : 'Sleep until dawn'), env.dusk !== null && el('button', { 'data-key': 'dusk', click: () => { env.waitForDark(); this.render(); } }, 'Rest until dark'))),
      this.next()));
  }

  /** What the next level opens in the shop. */
  private next() {
    const { host } = this, p = host.game.progress, more = LEVELS[p.level], opens = [...tackle.values()].filter((t) => t.price && t.unlockLevel === p.level + 1);
    if (more === undefined || !opens.length) return null;
    return el('section', { class: 'next' }, el('h2', {}, `Level ${p.level + 1} opens`), el('p', {}, `${number(more - p.profile.xp)} XP to go`),
      el('div', { class: 'thumbs' }, ...opens.slice(0, 5).map((t) => el('button', { title: t.name, 'aria-label': t.name, click: () => host.shop({ item: t.id }) }, tacklePic(t))), opens.length > 5 && el('span', {}, `and ${opens.length - 5} more`)));
  }
  private sleep() {
    const { game } = this.host, r = game.progress.endDay();
    game.env.wake(game.progress.profile.day);
    this.news = r.fish ? `You sold ${plural(r.fish, 'fish', 'fish')} for ${number(r.credits)} credits. There are new jobs.` : '';
    if (r.credits) this.host.coin();
    this.host.say(r.fish ? `Sold for ${number(r.credits)} credits. Good morning!` : 'Good morning! There are new jobs.');
    this.render();
  }
}
