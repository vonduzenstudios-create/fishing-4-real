import type { Game } from '../game';
import { species } from '../content/registry';
import { contestsFor, ruleText, scoreText, type Contest, type ContestDef } from '../progression/contest';
import { legendOf } from '../progression/legend';
import { biteForecast } from '../sim/forecast';
import { el } from './dom';
import { kg } from './format';
import './contest.css';

const nth = (n: number) => `${n}${['th', 'st', 'nd', 'rd'][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] ?? 'th'}`;
const hourText = (h: number) => `${String(Math.floor(h) % 24).padStart(2, '0')}:${String(Math.round((h % 1) * 60)).padStart(2, '0')}`;
/** The leaders, and the player with whoever is just ahead. */
const rows = (c: Contest, top: number) => { const at = c.place - 1; return c.table.map((e, i) => ({ e, i })).filter(({ i }) => i < top || i === at || (i === at - 1 && at > top)); };
const line = (c: Contest, { e, i }: { e: Contest['table'][number]; i: number }) => el('li', e.you ? { 'aria-current': 'true' } : {}, el('b', {}, String(i + 1)), el('span', {}, e.name), el('output', {}, e.fish ? scoreText(c.def, e.score) : '-'));

/** The table of a contest while it runs, and the result for a while after it. */
export class ContestPanel {
  readonly root = el('section', { class: 'contest', hidden: true, 'aria-label': 'Contest' });
  private clock = el('time'); private rule = el('small'); private list = el('ol'); private news = el('p'); private seen = ''; private shown: Contest | null = null; private since = 0;
  constructor(private game: Game) { this.root.append(el('header', {}, this.rule, this.clock), this.list, this.news); }

  update() {
    const { game, root } = this, c = game.contest ?? game.result;
    if (c !== this.shown) { this.shown = c; this.seen = ''; this.since = game.time; }
    const done = !game.contest;
    // The result stays until one has read it.
    if (done && c && game.time - this.since > 14) game.result = null;
    root.hidden = !c;
    if (!c) return;
    const now = `${done}${c.place}${c.table.map((e) => e.fish).join()}`;
    if (now !== this.seen) {
      this.seen = now;
      const { place, credits, xp } = c.prize;
      root.dataset.state = done ? (c.you.fish && place <= 3 ? `place-${place}` : 'over') : 'on';
      this.rule.textContent = done ? c.def.name : ruleText(c.def);
      this.list.replaceChildren(...rows(c, done ? 5 : 3).map((r) => line(c, r)));
      if (done) { this.clock.textContent = c.you.fish ? nth(place) : 'Over'; this.news.textContent = credits || xp ? `${credits ? `+${credits} credits   ` : ''}+${xp} XP` : 'No fish, no prize. Try again tomorrow'; }
    }
    if (done) return;
    const time = c.overtime ? 'Last fish' : c.clock;
    if (this.clock.textContent !== time) this.clock.textContent = time;
    this.clock.classList.toggle('late', c.left < 60);
    if (this.news.textContent !== c.news) this.news.textContent = c.news;
  }
}

/** Today's contests, or the table of the one that runs. `go` closes the menu and starts the clock. */
export function contestPage(game: Game, go: () => void = () => {}) {
  const page = el('div', { class: 'contests' }), p = game.progress;
  const draw = (note = '') => {
    const c = game.contest, today = p.profile.contests, [gold, silver, bronze] = p.profile.medals;
    page.replaceChildren(
      el('p', { class: 'medals' }, ...([[gold, 'gold'], [silver, 'silver'], [bronze, 'bronze']] as const).map(([n, name]) => el('span', { 'data-medal': name, title: `${n} ${name}` }, String(n))), 'Everyone fishes at the same time. The clock stops while the menu is open.'),
      ...(note ? [el('p', { class: 'no', role: 'alert' }, note)] : []),
      ...(c ? [el('article', { class: 'contest-card' }, el('h3', {}, c.def.name), el('strong', {}, c.overtime ? 'Last fish' : `${c.clock} left`), el('p', {}, ruleText(c.def)), el('ol', {}, ...rows(c, 20).map((r) => line(c, r))),
        el('div', { class: 'enter' }, el('button', { class: 'main', click: go }, 'Back to the water'), el('button', { click: () => { game.quitContest(); draw(); } }, 'Give up')))] : contestsFor(game.location, p.profile.day).map((d) => card(d, today[d.id]))));
  };
  const card = (d: ContestDef, place: number | undefined) => {
    const why = p.whyNotEnter(d), button = el('button', { class: 'main', disabled: !!why, click: () => { const no = game.enterContest(d); if (no) draw(no); else { draw(); go(); } } }, d.fee ? `Enter for ${d.fee} credits` : 'Enter, no fee');
    return el('article', { class: 'contest-card' }, el('h3', {}, d.name), el('strong', {}, `${d.minutes} min`), el('p', {}, `${ruleText(d)}. You meet ${d.rivals} others${d.pace > 0.6 ? ', and they are very good' : d.pace > 0.4 ? ' who know the water' : ''}.`),
      el('ul', { class: 'prizes', 'aria-label': 'Prizes in credits' }, ...d.prizes.map((n, i) => el('li', { 'data-medal': ['gold', 'silver', 'bronze'][i] }, n.toLocaleString('en')))),
      el('div', { class: 'enter' }, place === undefined ? button : el('b', {}, place ? `You came ${nth(place)} today` : 'You did not finish today'), ...(place === undefined && why ? [el('small', {}, why)] : [])));
  };
  draw();
  return page;
}

/** How well the fish bite in the next 24 hours. Pressing a bar rests on the bank until then. */
export function forecastStrip(game: Game, after: (problem: string | null) => void = () => {}) {
  const { env, location: place } = game, today = biteForecast(place, env.today), next = biteForecast(place, env.today + 1), now = Math.floor(env.hour), why = game.whyNotWait;
  // The bars show the hours against each other. The best one is full.
  const ahead = today.hours.map((v, h) => (h >= now ? v : next.hours[h])), most = Math.max(...ahead);
  const best = today.best > env.hour + 0.2 ? today.best : next.best;
  return el('div', { class: 'forecast' }, el('p', {}, el('b', {}, 'When they bite'), ` Best around ${hourText(best)}${best === today.best ? '' : ' tomorrow'}. ${why ? `${why} to rest until later.` : 'Press an hour to rest until then.'}`),
    el('div', { class: 'hours' }, ...ahead.map((part, h) => {
      const good = part / most, b = el('button', { disabled: !!why || h === now, title: `${hourText(h)}${h < now ? ' tomorrow' : ''}`, 'aria-label': `Rest until ${hourText(h)}${h < now ? ' tomorrow' : ''}, bite ${Math.round(good * 100)} percent`, 'data-key': `hour-${h}`, ...(h === now ? { 'aria-current': 'time' } : {}), click: () => after(game.waitUntil(h)) }, el('i'), ...(h % 6 ? [] : [el('small', {}, String(h))]));
      (b.firstChild as HTMLElement).style.height = `${Math.round(6 + good ** 1.6 * 94)}%`; if (good > 0.88) b.dataset.good = '';
      return b;
    })));
}

/** What people tell about the biggest fish of the place, or null where there is none. */
export function legendCard(game: Game) {
  const l = legendOf(game.location.id, game.progress.profile);
  if (!l) return null;
  const known = l.clues.length > 0, s = species.get(l.def.species)!;
  return el('article', { class: 'legend', 'data-caught': l.caught }, el('small', {}, l.caught ? 'Legend, caught' : 'The legend of this place'), el('h3', {}, known || l.caught ? l.name : 'They say there is one big fish here'),
    ...(known || l.caught ? [el('p', { class: 'what' }, l.caught ? `${s.name}, ${kg(l.weight!)}` : `${s.name}, far beyond the ${kg(s.weight.trophy)} of a trophy. ${l.def.credits.toLocaleString('en')} credits for whoever lands it.`)] : []),
    ...(l.clues.length ? [el('ul', {}, ...l.clues.map((c) => el('li', {}, c)))] : []), ...(l.next && !l.caught ? [el('p', { class: 'next' }, `${l.next}.`)] : []));
}
