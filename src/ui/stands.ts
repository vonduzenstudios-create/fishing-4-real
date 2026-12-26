import { Vector3 } from 'three';
import type { Game } from '../game';
import type { Rest } from '../sim/rest';
import { el } from './dom';
import './stands.css';

/** The rods on their stands: what each one does, and an arrow to one that has a fish. */
export class StandsPanel {
  readonly root = el('div', { class: 'stands' });
  private list = el('ul', { 'aria-label': 'Rods on stands' }); private arrow = el('div', { class: 'stand-call', hidden: true }); private at = new Vector3(); private seen = '';
  constructor(private game: Game) { this.root.append(this.list, this.arrow); }

  private say(r: Rest) {
    const d = Math.round(Math.hypot(r.tether.pos.x - r.at.x, r.tether.pos.z - r.at.z));
    return r.hooked ? 'Fish on' : r.biter ? 'Bite' : r.offer ? `${d} m out` : 'Washed ashore';
  }
  update() {
    const { game } = this, { rests } = game.session, near = game.within, call = rests.find((r) => r.fish);
    const now = rests.map((r) => `${r.rig}${this.say(r)}${near === r}${game.session.phase === 'ready'}`).join('|');
    if (now !== this.seen) {
      this.seen = now;
      this.list.replaceChildren(...rests.map((r) => el('li', { 'data-state': r.fish ? 'fish' : r.offer ? 'out' : 'dry' }, el('b', {}, `Rod ${r.rig + 1}`), el('span', {}, this.say(r)), ...(near === r && (r.fish || game.session.phase === 'ready') ? [el('kbd', {}, 'N')] : []))));
    }
    this.arrow.hidden = !call;
    if (!call) return;
    const p = this.at.copy(call.tether.base).setY(call.tether.base.y + 0.6), d = Math.round(p.distanceTo(game.input.angler));
    p.project(game.camera);
    const back = p.z > 1; if (back) { p.x = -p.x; p.y = -1; }
    const k = Math.max(Math.abs(p.x) / 0.86, Math.abs(p.y) / 0.6, 1); p.x /= k; p.y = Math.max(p.y / k, -0.3); // above the hints
    this.arrow.style.transform = `translate(${((p.x + 1) / 2) * innerWidth}px, ${((1 - p.y) / 2) * innerHeight}px)`;
    const text = near === call ? `Press N to take rod ${call.rig + 1}` : `Rod ${call.rig + 1}, ${d} m`; if (this.arrow.textContent !== text) this.arrow.textContent = text;
  }
}
