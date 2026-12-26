import type { Game } from '../game';
import type { Deed } from '../harbour';
import { el } from './dom';
import { SOUNDER_H, SOUNDER_W } from './sounder';
import './boat.css';

/** What one can do with a boat now, and the dashboard of the boat that the player is in. */
export class BoatPanel {
  readonly root = el('div', { class: 'boating' });
  private offers = el('ul', { class: 'boat-offers', 'aria-live': 'polite' }); private dash = el('section', { class: 'boat-dash', 'aria-label': 'Boat', hidden: true });
  private name = el('b'); private state = el('small'); private speed = el('strong'); private unit = el('span', {}, 'km/h');
  private lever = el('i'); private gear = el('span'); private gauge = el('div', { class: 'lever', hidden: true }, el('span', {}, 'F'), el('div', {}, this.lever), el('span', {}, 'R'));
  private sonar = el('canvas', { width: String(SOUNDER_W), height: String(SOUNDER_H), hidden: true, role: 'img', 'aria-label': 'Echo sounder' }); private hint = el('p');
  private seen = ''; private drawn = -1; private tips = 0; private last = 0;
  constructor(private game: Game) {
    this.dash.append(el('header', {}, this.name, this.state), el('div', { class: 'speedo' }, el('div', {}, this.speed, this.unit, this.gear), this.gauge), this.sonar, this.hint);
    this.root.append(this.dash, this.offers);
  }

  private row(d: Deed) { return el('li', { 'data-no': !!d.no }, el('kbd', {}, d.key), el('span', {}, d.text), ...(d.no ? [el('em', {}, d.no)] : [])); }
  update() {
    const { game } = this, { harbour } = game, deeds = harbour.deeds(), craft = harbour.craft, now = JSON.stringify(deeds.map((d) => [d.key, d.text, d.no]));
    if (now !== this.seen) {
      this.seen = now;
      const { def } = harbour.offered ?? {};
      this.offers.classList.toggle('aboard', !!craft);
      this.offers.replaceChildren(...(def && !craft ? [el('li', { class: 'what' }, el('b', {}, def.name), el('span', {}, `${def.kind === 'kayak' ? 'Kayak' : 'Motorboat'}, ${def.length.toFixed(1)} m, ${Math.round(def.topSpeed * 3.6)} km/h${def.sonar ? ', echo sounder' : ''}`), el('p', {}, def.blurb))] : []), ...deeds.map((d) => this.row(d)));
    }
    this.dash.hidden = !craft;
    if (!craft) { this.tips = 0; this.last = 0; return; }
    const { def, sim } = craft, s = game.session, t = performance.now(), dt = this.last ? Math.min((t - this.last) / 1000, 0.2) : 0; this.last = t;
    this.name.textContent = def.name;
    this.state.textContent = sim.moored ? 'Tied up' : sim.anchor ? 'At anchor' : harbour.governed && sim.motor ? 'Trolling, held slow by the line' : harbour.governed ? 'Trolling' : Math.abs(harbour.lever) < 0.05 && Math.abs(sim.speed) > 0.25 ? 'Drifting' : '';
    this.speed.textContent = (Math.abs(sim.speed) * 3.6).toFixed(sim.speed < 5 ? 1 : 0);
    this.gauge.hidden = !sim.motor;
    if (sim.motor) { const l = harbour.lever; this.gear.textContent = !harbour.running ? 'Motor off' : l > 0 ? 'Ahead' : l < 0 ? 'Astern' : 'Neutral'; this.lever.style.height = `${Math.abs(l) * (l > 0 ? 66 : 34)}%`; this.lever.style.bottom = l > 0 ? '34%' : `${34 - Math.abs(l) * 34}%`; }
    else this.gear.textContent = '';
    const { sounder } = craft, screen = craft.model.screen; this.sonar.hidden = !sounder;
    if (sounder && screen && this.drawn !== sounder.count) { this.drawn = sounder.count; this.sonar.getContext('2d')!.drawImage(screen.canvas, 0, 0); }
    // How it is driven, until the player has done it for a while.
    if (Math.abs(sim.speed) > 0.6 && harbour.atHelm) this.tips += dt;
    const how = s.phase === 'landed' ? '' : !harbour.atHelm ? 'Walk about the deck and cast to any side' : def.drive === 'paddle' ? 'W and S paddle, A and D turn. Hold the left button to cast' : def.drive === 'pedal' ? 'W and S pedal, A and D turn. You can fish while you pedal' : 'W and S move the lever, which stays where you leave it. A and D steer';
    const text = harbour.atHelm && this.tips > 12 ? '' : how; if (this.hint.textContent !== text) this.hint.textContent = text; this.hint.hidden = !text;
  }
}
