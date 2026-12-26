import type { Game } from '../game';
import { SWEET } from '../input/cast';
import { el } from './dom';
import './cast.css';

/** The power of the cast that is being loaded, with the gold part at the top, and how far it will go. */
export class CastMeter {
  readonly root = el('div', { class: 'power', hidden: true, role: 'img', 'aria-label': 'Power of the cast' });
  private charge = el('i'); private reach = el('strong'); private word = el('span'); private shown = '';
  constructor(private game: Game) {
    const sweet = el('u'); sweet.style.width = `${(1 - SWEET) * 100}%`;
    this.root.append(el('div', { class: 'say' }, this.reach, this.word), el('div', { class: 'meter' }, sweet, this.charge));
  }
  update() {
    const { aim, charge } = this.game.desktop;
    this.root.hidden = charge === null;
    if (this.root.hidden) return;
    this.charge.style.width = `${(charge ?? 0) * 100}%`;
    this.root.classList.toggle('clean', !!aim?.clean);
    const text = aim ? `${Math.round(this.game.reach)} m` : '';
    if (text !== this.shown) { this.shown = text; this.reach.textContent = text; }
    const word = aim?.clean ? 'Let go now' : ''; if (this.word.textContent !== word) this.word.textContent = word;
  }
}
