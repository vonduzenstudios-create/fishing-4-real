import type { Game } from '../game';
import { locations, species, tackle } from '../content/registry';
import type { LocationDef, SpeciesDef } from '../content/types';
import { chooseQuality, qualityChoice, type Tier } from '../core/quality';
import { bring, notes, review } from '../progression/advice';
import { GOALS } from '../progression/goals';
import { RIGS } from '../progression/profile';
import { LEVELS } from '../progression/save';
import { terminalOf } from '../sim/rig';
import { bar, el } from './dom';
import { kg } from './format';
import { icon } from './icons';
import { contestPage, forecastStrip, legendCard } from './contest';
import { actionsFor, current, equip, facts, GROUPS, isBaited, itemsFor, likedHere, SLOTS, slotUsable, stateOf, takeRig, type Slot } from './tackleList';

const KEYS: [string, string][] = [
  ['W A S D', 'Walk and wade. Shift goes faster.'], ['Hold left button', 'Load the cast, and let go when the ring lies where you want it. The gold end of the bar is a clean cast. Afterwards: reel in.'], ['Wheel', 'Reel speed'],
  ['Right button', 'Lift the rod. Do it when a fish bites, to set the hook. Keep it down and move the mouse to pull to a side, against the fish. While the lure flies, it brakes it.'], ['R / F', 'More or less drag'], ['Space', 'Land a tired fish'], ['E / Q', 'Keep or release'],
  ['1 to 4', 'Take another of your rods'], ['N', 'Put a rod with a float or bottom rig on its stand and take the next one. Near a stand: take that rod. An alarm calls you when a fish bites.'], ['V', 'Throw groundbait to your bait, or to where you look'], ['[ and ]', 'Set the bait shallower or deeper below the float, also while it is out'], ['Z', 'Hold to look closely at your float, lure or fish. The middle button does the same.'], ['T', 'Fishing guide on or off'], ['B', 'Depth picture on or off'], ['L', 'Headlamp on or off'], ['Tab', 'Menu'],
];
const VR_KEYS: [string, string][] = [
  ['Rod hand trigger', 'Hold, swing the rod, and let go to cast.'], ['Free hand grip', 'Squeeze beside the reel and turn your hand to wind. The trigger winds for you.'],
  ['Lift the rod', 'Sets the hook'], ['A / B', 'Land and keep, or release'], ['X / Y', 'Less or more drag'], ['A / B with no fish on', 'Put the rod on its stand or take it, and throw groundbait'], ['Sticks', 'Walk and turn. Press the left stick for the menu, and the right one for the headlamp.'],
];
const ICE_KEYS: [string, string][] = [
  ['Left button', 'Drop the lure down the hole. Afterwards: reel in.'], ['Right button', 'Tap to jig. Hold it to strike.'], ['X', 'Give line'], ['G, hold', 'Drill a hole'], ['C', 'Kneel and look into the hole'],
  ['Headset', 'The rod hand trigger drops the lure, and gives line while you hold it. Hold B to drill when no line is out.'],
];
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export type Tab = 'places' | 'tackle' | 'journal' | 'goals' | 'help';
export interface MenuHost { play(vr: boolean): void; toast(text: string): void; vr(): boolean }

/** The menu on the flat screen. It is drawn again after every change. */
export class Menu {
  readonly root = el('aside', { class: 'menu', hidden: true });
  tab: Tab = 'places';
  private slot: Slot = 'terminal';
  private group = 0;
  private sold = '';
  constructor(private game: Game, private host: MenuHost) {}

  private act(problem: string | null) { if (problem) this.host.toast(problem); this.render(); }

  render() {
    const { game, host } = this, p = game.progress, inner = this.root.querySelector('.items'), top = this.root.scrollTop, itemsTop = inner?.scrollTop ?? 0, was = this.root.dataset.tab, focus = (document.activeElement as HTMLElement | null)?.dataset.key;
    const tabs: [Tab, string][] = [['places', 'Places'], ['tackle', 'Tackle'], ['journal', 'Journal'], ['goals', 'Contests'], ['help', 'Options']], from = LEVELS[p.level - 1] ?? 0, to = LEVELS[p.level] ?? p.profile.xp;
    const body = { places: () => this.places(), tackle: () => this.tackle(), journal: () => this.journal(), goals: () => this.goals(), help: () => this.help() }[this.tab]();
    this.root.dataset.tab = this.tab;
    this.root.replaceChildren(
      el('h1', {}, 'Fishing 4 Real'),
      el('div', { class: 'purse' }, el('span', {}, 'Level ', el('b', {}, String(p.level))), el('span', { class: 'xp', title: `${p.profile.xp} of ${to} XP` }, bar((p.profile.xp - from) / Math.max(1, to - from)), `${Math.max(0, to - p.profile.xp)} XP to go`), el('span', {}, el('b', {}, p.profile.credits.toLocaleString('en')), ' credits')),
      el('nav', { role: 'tablist' }, ...tabs.map(([id, name]) => el('button', { role: 'tab', 'data-key': `tab-${id}`, 'aria-selected': String(this.tab === id), click: () => { this.tab = id; this.render(); } }, name))),
      body,
      el('div', { class: 'row foot' }, el('button', { class: 'main', click: () => host.play(false) }, 'Go fishing'), ...(host.vr() ? [el('button', { click: () => host.play(true) }, 'Enter VR')] : [])));
    if (was === this.tab) { this.root.scrollTop = top; const n = this.root.querySelector('.items'); if (n) n.scrollTop = itemsTop; }
    if (focus) this.root.querySelector<HTMLElement>(`[data-key="${focus}"]`)?.focus({ preventScroll: true });
  }

  // --- Places -------------------------------------------------------------------------------------------------------

  private places() {
    const { game } = this, p = game.progress, n = p.profile.catch.length, here = game.location;
    const day = el('section', { class: 'day' }, el('h2', {}, `Day ${p.profile.day}`),
      el('p', {}, n ? `Your net holds ${plural(n, 'fish', 'fish')}, ${kg(p.catchWeight)} of ${p.net.capacity} kg, worth ${p.catchValue} credits.` : this.sold || 'Your net is empty. Keep fish to sell them, or release them for more experience.'),
      el('button', { 'data-key': 'day', click: () => this.endDay() }, n ? 'Sell the catch and sleep' : 'Sleep until dawn'),
      ...(here && game.env.dusk !== null ? [el('button', { 'data-key': 'dusk', click: () => { game.env.waitForDark(); this.render(); } }, 'Rest until dark')] : []));
    const legend = here && legendCard(game);
    if (here) day.append(forecastStrip(game, (problem) => this.act(problem)));
    const body = el('div', { class: 'body' }, day, ...(legend ? [legend] : []));
    for (const l of [...locations.values()].sort((a, b) => a.order - b.order)) {
      const on = l.id === here?.id;
      body.append(el('button', { class: 'place', 'data-key': l.id, 'aria-pressed': String(on), click: () => { if (!on) this.travel(l); } },
        el('h3', {}, l.name), el('p', {}, `${l.region}. ${l.blurb}`), el('p', { class: 'bring' }, bring(l)),
        ...(l.unlockLevel > p.level ? [el('p', { class: 'hard' }, `Hard below level ${l.unlockLevel}, but open to you.`)] : [])));
    }
    return body;
  }
  private endDay() {
    const { game } = this, r = game.progress.endDay();
    game.env.wake(game.progress.profile.day);
    this.sold = r.fish ? `You sold ${plural(r.fish, 'fish', 'fish')} for ${r.credits} credits. It is dawn, and there are new jobs.` : 'It is dawn, and there are new jobs.';
    this.render();
  }
  private travel(l: LocationDef) {
    if (this.game.progress.profile.catch.length) this.game.progress.endDay();
    location.search = `?at=${l.id}`;
  }

  // --- Tackle and shop ----------------------------------------------------------------------------------------------

  private tackle() {
    const { game } = this, p = game.progress, l = p.loadout, busy = game.session.phase !== 'ready';
    if (!slotUsable(game, this.slot)) this.slot = 'terminal';
    const left = el('div', { class: 'setup' });
    if (!p.onIce) left.append(el('div', { class: 'rigs', role: 'group', 'aria-label': 'Your rods' }, ...Array.from({ length: RIGS }, (_, i) => {
      const r = i === p.profile.rig ? l : p.profile.rigs[i], t = r ? tackle.get(r.terminal) : null;
      return el('button', { 'data-key': `rig-${i}`, 'aria-pressed': String(i === p.profile.rig), title: t ? terminalOf(r!).name : 'Empty. Take it to set it up.', click: () => { if (i !== p.profile.rig) this.act(takeRig(game, i)); } }, el('span', {}, `Rod ${i + 1}`), t ? icon(t) : el('small', {}, 'empty'));
    })));
    left.append(el('div', { class: 'slots' }, ...SLOTS.map(({ slot, title }) => {
      const t = current(game, slot), ok = slotUsable(game, slot), state = t ? stateOf(game, t) : '';
      return el('button', { class: 'slot', 'data-key': `slot-${slot}`, 'aria-pressed': String(this.slot === slot), disabled: !ok, click: () => { this.slot = slot; this.group = 0; this.render(); if (innerWidth <= 860) this.root.querySelector('.items')?.scrollIntoView({ block: 'start' }); } },
        el('span', {}, title), el('strong', {}, t?.name ?? (!ok ? 'Not needed for a lure' : slot === 'hook' ? 'Comes with the rig' : 'None')), el('small', {}, state));
    })));
    const term = terminalOf(l);
    if (term.type === 'floatRig' && term.rig !== 'bottom') {
      const out = el('output', {}, `${term.leader.toFixed(1)} m`);
      left.append(el('label', { class: 'depth' }, el('span', {}, 'Bait below the float'), out, el('input', {
        type: 'range', min: '0.2', max: '8', step: '0.1', value: String(term.leader), 'data-key': 'depth', disabled: busy,
        input: (e) => { out.textContent = `${Number((e.target as HTMLInputElement).value).toFixed(1)} m`; }, change: (e) => this.act(equip(game, { depth: Number((e.target as HTMLInputElement).value) })),
      })));
    }
    left.append(el('ul', { class: 'remarks', 'aria-label': 'How it fits this place' }, ...review(l, game.location).map((r) => el('li', { class: r.good ? 'good' : 'bad' }, r.text))));

    const right = el('div', { class: 'items', tabindex: '-1' });
    if (busy) right.append(el('p', { class: 'note' }, 'Reel in to change your tackle. You can still buy.'));
    if (this.slot === 'terminal') right.append(el('div', { class: 'groups', role: 'group', 'aria-label': 'Kind' }, ...GROUPS.flatMap(([name], i) => !itemsFor(game, 'terminal', i).length ? [] : el('button', { class: 'pick', 'data-key': `group-${i}`, 'aria-pressed': String(this.group === i), click: () => { this.group = i; this.render(); } }, name))));
    for (const t of itemsFor(game, this.slot, this.group)) {
      const locked = !p.owns(t.id) && p.level < t.unlockLevel, state = stateOf(game, t);
      right.append(el('article', { class: `item${locked ? ' locked' : ''}` }, icon(t),
        el('div', {}, el('strong', {}, t.name), ...(likedHere(game, t) ? [el('span', { class: 'liked' }, 'Liked here')] : []), ...(state ? [el('span', { class: 'state' }, state)] : []),
          el('p', { class: 'facts' }, ...facts(game, t).map((f) => el('span', f.trend ? { class: f.trend > 0 ? 'up' : 'down' } : {}, f.text))), el('p', {}, t.blurb)),
        el('div', { class: 'acts' }, ...actionsFor(game, t).map((a, i) => el('button', { 'data-key': `${t.id}-${i}`, disabled: !a.enabled, click: () => this.act(a.run()) }, a.label)))));
    }
    if (isBaited(game) && this.slot === 'bait') right.append(el('p', { class: 'note' }, 'Every bite costs one bait.'));
    return el('div', { class: 'body tackle-tab' }, left, right);
  }

  // --- Journal ------------------------------------------------------------------------------------------------------

  private journal() {
    const { game } = this, p = game.progress.profile, local = new Set(game.location.fish.map((f) => f.species)), body = el('div', { class: 'body' });
    const page = (s: SpeciesDef) => {
      const j = p.journal[s.id], r = p.records[s.id];
      return el('article', { class: 'species' }, el('h3', {}, s.name), el('em', {}, s.latin),
        el('p', { class: 'best' }, r ? `Best ${kg(r.weight)}, ${Math.round(r.length * 100)} cm. Caught ${j?.caught ?? 1}, released ${j?.released ?? 0}.` : 'Not caught yet.'),
        el('dl', {}, ...notes(s, j).flatMap((n) => [el('dt', {}, n.label), el('dd', {}, n.text)])));
    };
    const known = [...local].map((id) => species.get(id)!).filter(Boolean), caught = known.filter((s) => p.records[s.id]).length;
    body.append(el('h2', { class: 'group' }, `${game.location.name}: ${caught} of ${known.length} species caught`), el('p', { class: 'note' }, 'You learn more about a fish each time you catch one.'), ...known.map(page));
    const others = Object.keys(p.records).filter((id) => !local.has(id) && species.has(id)).map((id) => species.get(id)!);
    if (others.length) body.append(el('h2', { class: 'group' }, 'From other places'), ...others.map(page));
    return body;
  }

  // --- Jobs and goals -----------------------------------------------------------------------------------------------

  private goals() {
    const { game } = this, p = game.progress, body = el('div', { class: 'body' }, el('h2', { class: 'group' }, 'Contests today'), contestPage(game, () => this.host.play(false)));
    const row = (title: string, text: string, done: number, target: number, reward: string) => el('article', { class: `goal${done >= target ? ' done' : ''}` }, el('strong', {}, title), el('span', {}, done >= target ? 'Done' : reward), ...(text ? [el('p', {}, text)] : []), bar(done / target),
      el('small', {}, `${Number.isInteger(target) && Number.isInteger(done) ? done : done.toFixed(1)} / ${target}`));
    body.append(el('h2', { class: 'group' }, `Today at ${game.location.name}`), ...p.jobs().map((j) => row(j.text, '', j.done, j.target, `${j.credits} cr, ${j.xp} XP`)));
    body.append(el('h2', { class: 'group' }, `Goals: ${p.profile.goals.length} of ${GOALS.length}`));
    // Of every series, show only the next step.
    const seen = new Set<string>();
    for (const g of GOALS) {
      const series = g.id.replace(/-\d+$/, '');
      if (p.profile.goals.includes(g.id) || seen.has(series)) continue;
      seen.add(series); body.append(row(g.name, g.text, Math.min(g.value(p.profile), g.target), g.target, `${g.credits} cr, ${g.xp} XP`));
    }
    return body;
  }

  private help() {
    const { game } = this;
    return el('div', { class: 'body' }, el('h2', { class: 'group' }, 'Picture'), el('div', { class: 'row', role: 'group', 'aria-label': 'Picture quality' }, ...(['auto', 'low', 'medium', 'high'] as (Tier | 'auto')[]).map((c) =>
      el('button', { class: 'pick', 'aria-pressed': String(qualityChoice() === c), click: () => { chooseQuality(c); location.reload(); } }, c === 'auto' ? `Auto (${game.q.name})` : c[0].toUpperCase() + c.slice(1)))),
    el('h2', { class: 'group' }, 'Mouse speed'), el('input', { type: 'range', min: '0.3', max: '2.5', step: '0.1', value: String(game.desktop.mouse), 'aria-label': 'Mouse speed',
      input: (e) => { game.desktop.mouse = Number((e.target as HTMLInputElement).value); localStorage.setItem('f4r.mouse', String(game.desktop.mouse)); } }),
    el('h2', { class: 'group' }, 'Help on the water'), el('div', { class: 'row', role: 'group', 'aria-label': 'Help on the water' }, ...([['guide', 'Fishing guide'], ['marker', 'Marker over the float'], ['gauge', 'Depth picture']] as const).map(([k, name]) =>
      el('button', { class: 'pick', 'data-key': `help-${k}`, 'aria-pressed': String(game.xr.comfort.settings[k]), click: () => { game.xr.comfort.set({ [k]: !game.xr.comfort.settings[k] }); this.render(); } }, name))),
    ...((game.session.ice ? [['On the ice', ICE_KEYS], ['Mouse and keyboard', KEYS], ['Headset', VR_KEYS]] : [['Mouse and keyboard', KEYS], ['Headset', VR_KEYS], ['On the ice', ICE_KEYS]]) as [string, [string, string][]][]).flatMap(([t, k]) => [el('h2', { class: 'group' }, t), el('dl', { class: 'keys' }, ...k.flatMap(([a, b]) => [el('dt', {}, a), el('dd', {}, b)]))]),
    el('p', { class: 'credit' }, 'Contains modified Copernicus Sentinel data. Elevation: Tilezen terrain tiles.'));
  }
}
