import type { Game } from '../game';
import { clamp } from '../core/math';
import { fightCall, loadOf } from '../progression/coach';
import { el } from './dom';
import './fight.css';

const tone = (score: number) => (score > 0.66 ? 'good' : score > 0.4 ? 'warn' : 'bad');

/** What the fish think of the bait, one line for each thing that counts. */
export class GuidePanel {
  readonly root = el('section', { class: 'guide', hidden: true, 'aria-label': 'Fishing guide' });
  private say = el('strong'); private heat = el('i'); private list = el('ul'); private seen = '';
  constructor(private game: Game) { this.root.append(this.say, el('div', { class: 'heat' }, this.heat), this.list); }
  update() {
    const { coach, session: s, xr } = this.game;
    this.root.hidden = !xr.comfort.settings.guide || s.phase !== 'fishing' || !coach.rows.length;
    if (this.root.hidden) return;
    if (this.say.textContent !== coach.say) this.say.textContent = coach.say;
    this.root.dataset.stage = coach.stage; this.heat.style.width = `${Math.round(coach.heat * 100)}%`;
    const now = coach.rows.map((r) => r.id + tone(r.score) + r.text).join('|');
    if (now === this.seen) return;
    this.seen = now;
    this.list.replaceChildren(...coach.rows.map((r) => el('li', { class: tone(r.score) }, el('b', {}, r.label), el('span', {}, r.text))));
  }
}

/** The fight: the pull on the line between too loose and too much, how much strength the fish has left, and what to do. */
export class FightPanel {
  readonly root = el('section', { class: 'fight', hidden: true, 'aria-label': 'Fight' });
  private call = el('strong'); private needle = el('u'); private drag = el('i', { class: 'drag', title: 'Drag' }); private power = el('i');
  private loads = (['rod', 'line', 'reel'] as const).map((part) => { const fill = el('i'), root = el('div', {}, el('span', {}, { rod: 'Rod', line: 'Line', reel: 'Reel' }[part]), el('b', {}, fill)); return { part, fill, root }; });
  private load = 0; private said = ''; private since = 0;
  constructor(private game: Game) {
    this.root.append(this.call, el('div', { class: 'pull' }, this.drag, this.needle), el('div', { class: 'ends' }, el('span', {}, 'Loose'), el('span', {}, 'Line tension'), el('span', {}, 'Breaks')),
      el('div', { class: 'left' }, el('span', {}, 'Strength of the fish'), el('div', { class: 'power-left' }, this.power)), el('div', { class: 'loads' }, ...this.loads.map((l) => l.root)));
  }
  update() {
    const { game } = this, s = game.session, f = s.hooked;
    this.root.hidden = s.phase !== 'fight' || !f;
    if (this.root.hidden || !f) { this.load = 0; this.said = ''; return; }
    const t = s.tether, call = fightCall(s, game.ways, game.camera.getWorldPosition(t.base.clone()));
    this.load += (loadOf(s) - this.load) * 0.5;
    // What to do stays long enough to be read. Only a warning may cut in.
    const now = game.xr.comfort.settings.guide || call.tone === 'bad' || f.stamina < 0.35 ? call.text : '';
    if (now !== this.said && (call.tone === 'bad' || !this.said || game.time - this.since > 0.9)) { this.said = now; this.since = game.time; this.call.textContent = now; this.root.dataset.tone = call.tone; }
    this.needle.style.left = `${this.load * 100}%`;
    this.drag.style.left = `${clamp(t.dragForce / Math.min(t.line.strength * (1 - s.wear * 0.7), t.rod.maxLoad)) * 100}%`;
    const loads = s.loads;
    for (const { part, fill, root } of this.loads) {
      const v = loads[part], tone = part === 'reel' ? (v > 0.97 ? 'warn' : 'good') : v > 0.8 ? 'bad' : v > 0.6 ? 'warn' : 'good';
      fill.style.width = `${Math.round(v * 100)}%`; if (root.dataset.tone !== tone) root.dataset.tone = tone;
    }
    this.power.style.width = `${Math.round(f.stamina * 100)}%`;
  }
}
