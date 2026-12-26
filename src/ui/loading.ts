import type { LocationDef } from '../content/types';
import { el, percent } from './dom';
import { placeUrl } from './pictures';

/** The way to a place: its photo fills the screen, and a line shows how much has been built. */
export class Loading {
  private fill = el('i'); private part = el('p', { role: 'status' }); private photo = el('div', { class: 'photo' });
  private over = el('p', { class: 'over' }); private name = el('h1'); private region = el('p', { class: 'region' });
  readonly root = el('div', { class: 'load' }, this.photo, el('strong', { class: 'brand' }, 'Fishing 4 Real'), el('div', { class: 'sign' }, this.over, this.name, this.region, el('div', { class: 'bar' }, this.fill), this.part));

  show(l: LocationDef, over: string) {
    this.over.textContent = over; this.name.textContent = l.name; this.region.textContent = l.region; this.part.textContent = '';
    this.fill.style.width = '0'; this.root.classList.remove('gone');
    // The photo comes up when it is there. Until then the page is dark, and never a broken picture. After a journey, index.html already shows it.
    const i = new Image(), src = placeUrl(l.id), boot = document.querySelector('#boot'); this.photo.classList.remove('on'); this.photo.classList.toggle('now', !!boot);
    return new Promise<void>((done) => { i.onload = () => { this.photo.style.backgroundImage = `url("${src}")`; this.photo.classList.add('on'); requestAnimationFrame(() => boot?.remove()); done(); }; i.onerror = () => { boot?.remove(); done(); }; i.src = src; });
  }
  report(part: string, done: number) { this.part.textContent = part; this.fill.style.width = percent(done); }
  hide() { this.root.classList.add('gone'); }
}
