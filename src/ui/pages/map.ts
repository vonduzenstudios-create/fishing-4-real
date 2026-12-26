import { boatsAt, tackle } from '../../content/registry';
import type { LocationDef } from '../../content/types';
import { clamp } from '../../core/math';
import { bring, review } from '../../progression/advice';
import { legendOf } from '../../progression/legend';
import { el, svg, swap } from '../dom';
import { kg } from '../format';
import { canvasPic, fishPic, placePic } from '../pictures';
import { aboutPlace, clampView, distance, drawMap, places, project, route, sheet, type View } from '../worldMap';
import { number, plural, type Host, type Page } from './page';

/** The world, with a pin at every place. Drag it, zoom it, pick a pin, and travel. */
export class MapPage implements Page {
  readonly root = el('section', { class: 'map', 'aria-label': 'World map' });
  private canvas = el('canvas', { 'aria-hidden': 'true' }); private pins = el('div', { class: 'pins' }); private way = svg('svg', { class: 'way', 'aria-hidden': 'true' });
  private chart = el('div', { class: 'chart' }); private card = el('aside', { class: 'place-card' }); private strip = el('div', { class: 'strip', 'data-scroll': 'strip', role: 'group', 'aria-label': 'All places' });
  private list = places(); private dots = new Map<string, HTMLButtonElement>();
  private at: View = { x: 0.5, y: 0.45, k: 1 }; private to: View = { ...this.at };
  private picked: LocationDef | null = null;
  private frame = 0; private last = 0;
  private fingers = new Map<number, { x: number; y: number }>(); private moved = 0;

  constructor(private host: Host) {
    for (const l of this.list) {
      const pin = el('button', { class: 'pin', 'data-key': `pin-${l.id}`, click: () => { if (this.moved < 6) this.pick(l); } }, placePic(l.id), el('span', {}, l.name));
      this.dots.set(l.id, pin); this.pins.append(pin);
    }
    const zoom = (f: number) => () => this.aim({ ...this.to, k: this.to.k * f });
    this.chart.append(this.canvas, this.way as unknown as Node, this.pins, el('div', { class: 'zoom' }, el('button', { 'aria-label': 'Closer', click: zoom(1.6) }, '+'), el('button', { 'aria-label': 'Further away', click: zoom(1 / 1.6) }, '\u2212')));
    this.root.append(this.chart, this.card, this.strip);
    this.chart.addEventListener('wheel', (e) => { e.preventDefault(); this.zoomAt(e.offsetX, e.offsetY, Math.exp(-clamp(e.deltaY, -120, 120) * 0.0032)); }, { passive: false });
    this.chart.addEventListener('pointerdown', (e) => { if ((e.target as HTMLElement).closest('.zoom')) return; this.fingers.set(e.pointerId, { x: e.clientX, y: e.clientY }); this.moved = 0; });
    addEventListener('pointermove', (e) => this.drag(e));
    for (const end of ['pointerup', 'pointercancel'] as const) addEventListener(end, (e) => this.fingers.delete(e.pointerId));
    new ResizeObserver(() => { if (this.root.isConnected) this.start(); }).observe(this.chart);
  }

  render() {
    const { game } = this.host, first = !this.picked;
    this.picked ??= game.location;
    for (const [id, pin] of this.dots) { pin.classList.toggle('here', id === game.location.id); pin.setAttribute('aria-pressed', String(id === this.picked.id)); }
    this.fillCard(); this.fillStrip();
    if (first) { const [x, y] = project(this.picked.lat, this.picked.lon); this.to = { x, y, k: 1.25 }; this.at = { ...this.to, k: 1 }; }
    this.start();
  }
  hide() { cancelAnimationFrame(this.frame); this.frame = 0; }

  private pick(l: LocationDef) {
    this.picked = l; const [x, y] = project(l.lat, l.lon);
    this.render(); this.aim({ x, y, k: Math.max(this.to.k, 1.7) });
    this.strip.querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
  }

  // --- Moving the map -----------------------------------------------------------------------------------------------

  /** The part of the chart that the card does not cover. */
  private get size() { const w = this.chart.clientWidth, over = this.card.offsetWidth && getComputedStyle(this.card).position === 'absolute' ? this.card.offsetWidth + 24 : 0; return { w: Math.max(240, w - over), h: this.chart.clientHeight, full: w }; }
  private aim(v: View) { const { w, h } = this.size; this.to = clampView(v, w, h); this.start(); }
  private zoomAt(px: number, py: number, f: number) {
    const { w, h } = this.size, k = clamp(this.to.k * f, 1, 5), a = sheet(w, h, this.to.k), b = sheet(w, h, k), dx = px - w / 2, dy = py - h / 2;
    this.aim({ k, x: this.to.x + dx / a.width - dx / b.width, y: this.to.y + dy / a.height - dy / b.height });
  }
  private drag(e: PointerEvent) {
    const f = this.fingers.get(e.pointerId);
    if (!f) return;
    const dx = e.clientX - f.x, dy = e.clientY - f.y, { w, h } = this.size, s = sheet(w, h, this.to.k), other = [...this.fingers].find(([id]) => id !== e.pointerId)?.[1];
    this.moved += Math.abs(dx) + Math.abs(dy);
    if (other) { const box = this.chart.getBoundingClientRect(), was = Math.hypot(f.x - other.x, f.y - other.y), now = Math.hypot(e.clientX - other.x, e.clientY - other.y); if (was > 10) this.zoomAt((e.clientX + other.x) / 2 - box.left, (e.clientY + other.y) / 2 - box.top, now / was); }
    f.x = e.clientX; f.y = e.clientY;
    const part = other ? 0.5 : 1; this.to = clampView({ ...this.to, x: this.to.x - (dx * part) / s.width, y: this.to.y - (dy * part) / s.height }, w, h);
    if (!other) this.at = { ...this.to };
    this.start();
  }
  private start() { if (!this.frame) { this.last = performance.now(); this.frame = requestAnimationFrame((t) => this.step(t)); } }
  private step(now: number) {
    this.frame = 0;
    const { w, h, full } = this.size;
    if (!h || !this.root.isConnected) return;
    this.to = clampView(this.to, w, h);
    const { at, to } = this, f = matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : 1 - Math.exp(-Math.min(0.05, (now - this.last) / 1000 + 0.004) * 6.5); this.last = now;
    for (const k of ['x', 'y', 'k'] as const) at[k] += (to[k] - at[k]) * f;
    const still = Math.abs(at.x - to.x) < 2e-5 && Math.abs(at.y - to.y) < 2e-5 && Math.abs(at.k - to.k) < 4e-4; if (still) Object.assign(at, to);
    const img = canvasPic('world', '', () => this.start()), d = Math.min(devicePixelRatio, 2), c = this.canvas, v = clampView(at, w, h);
    if (c.width !== Math.round(full * d) || c.height !== Math.round(h * d)) { c.width = Math.round(full * d); c.height = Math.round(h * d); }
    if (img) { const g = c.getContext('2d')!; g.setTransform(d, 0, 0, d, 0, 0); drawMap(g, img, v, w, h, full); c.classList.add('on'); }
    this.placePins(v, w, h, full);
    if (!still) this.start();
  }
  private placePins(v: View, w: number, h: number, full: number) {
    const s = sheet(w, h, v.k), px = ([x, y]: [number, number]): [number, number] => [w / 2 + (x - v.x) * s.width, h / 2 + (y - v.y) * s.height], spots = this.list.map((l) => ({ l, p: px(project(l.lat, l.lon)) }));
    for (const { l, p } of spots) {
      const pin = this.dots.get(l.id)!, near = (side: number) => spots.some((o) => o.l !== l && Math.abs(o.p[1] - p[1]) < 30 && (o.p[0] - p[0]) * side > 0 && (o.p[0] - p[0]) * side < 150) || (side > 0 ? p[0] > w - 130 : p[0] < 130);
      pin.style.transform = `translate(${p[0].toFixed(1)}px, ${p[1].toFixed(1)}px)`; pin.classList.toggle('left', near(1) && !near(-1));
      pin.classList.toggle('out', p[0] < -20 || p[0] > full + 20 || p[1] < -20 || p[1] > h + 20);
    }
    const { location } = this.host.game, go = this.picked && this.picked !== location ? route(location, this.picked) : [];
    this.way.setAttribute('viewBox', `0 0 ${full} ${h}`);
    const d = go.map((part) => part.map((q, i) => { const [x, y] = px(q); return `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`; }).join('')).join('');
    if (!this.way.firstChild) this.way.append(svg('path', { class: 'shade' }), svg('path', { class: 'line' }));
    for (const p of this.way.children) p.setAttribute('d', d);
  }

  // --- What there is to know ----------------------------------------------------------------------------------------

  private fillStrip() {
    const { game } = this.host;
    swap(this.strip, ...this.list.map((l) => { const a = aboutPlace(game, l); return el('button', { class: `tile${l === game.location ? ' here' : ''}`, 'data-key': `tile-${l.id}`, 'aria-pressed': String(l === this.picked), click: () => this.pick(l) }, placePic(l.id), el('span', {}, el('strong', {}, l.name), el('small', {}, `${a.caught} of ${a.fish.length} species`))); }));
  }
  private fillCard() {
    const { host } = this, { game } = host, l = this.picked!, a = aboutPlace(game, l), p = game.progress, here = l === game.location, boats = boatsAt(l), ice = !!l.ice, sale = p.profile.catch.length;
    const legend = legendOf(l.id, p.profile), fits = ice === p.onIce ? review(p.loadout, l).find((r) => !r.good) : null, kit = tackle.get(p.loadoutFor(l).terminal);
    const fact = (name: string, value: string) => el('div', {}, el('dt', {}, name), el('dd', {}, value));
    swap(this.card,
      el('div', { class: 'hero' }, placePic(l.id), el('div', {}, el('h2', {}, l.name), el('p', {}, l.region))),
      el('div', { class: 'about', 'data-scroll': `about-${l.id}` },
        el('p', { class: 'blurb' }, l.blurb),
        a.hard && el('p', { class: 'hard' }, `Hard below level ${l.unlockLevel}, but open to you.`),
        el('dl', { class: 'facts' }, fact('Season', a.month), fact('Water', `${Math.round(l.waterTemp)} °C`), fact('Often', a.weather.map((w) => w.name.toLowerCase()).join(', ')), !here && fact('Distance', `${number(Math.round(distance(game.location, l) / 10) * 10)} km`)),
        el('h3', {}, `Fish, ${a.caught} of ${a.fish.length} caught`),
        el('ul', { class: 'shoal' }, ...a.fish.map((s) => { const got = !!p.profile.records[s.id]; return el('li', { title: got ? s.name : `${s.name}, not caught yet` }, fishPic(s.id, got), el('span', {}, s.name)); })),
        legend && (legend.caught || legend.clues.length > 0) ? el('p', { class: 'note tale' }, legend.caught ? `You caught ${legend.name}, ${kg(legend.weight!)}.` : `They tell of ${legend.name}, a huge ${legend.species.toLowerCase()}.`) : null,
        el('h3', {}, 'What to bring'), el('p', {}, bring(l)),
        ice ? el('p', { class: 'note' }, `Fished through the ice, with tackle of its own${kit ? `: ${kit.name.toLowerCase()}` : ''}.`) : fits && el('p', { class: 'note warn' }, `With the rod in your hand: ${fits.text.charAt(0).toLowerCase()}${fits.text.slice(1)}`),
        boats.length > 0 && el('p', { class: 'note' }, `Boats for hire: ${boats.map((b) => b.name).join(', ')}.`)),
      el('footer', {}, here ? el('button', { class: 'main', 'data-key': 'travel', click: () => host.play(false) }, 'You are here. Go fishing') : el('button', { class: 'main', 'data-key': 'travel', click: () => host.depart(l) }, `Travel to ${l.name}`),
        !here && sale > 0 && el('small', {}, `${plural(sale, 'fish', 'fish')} in your net will be sold first, for ${number(p.catchValue)} credits.`)));
  }
}
