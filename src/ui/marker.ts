import { Vector3 } from 'three';
import type { Game } from '../game';
import { clamp } from '../core/math';
import { el } from './dom';

const NS = 'http://www.w3.org/2000/svg', R = 34, ROUND = 2 * Math.PI * R;
/** Part of the half screen in which the marker stays. Beyond that it waits at the edge and points outwards. */
const EDGE = 0.88;

/**
 * The flat screen's marker over the float, the lure or the hooked fish. It bounces at a nibble. When a fish has the bait, it
 * turns into a ring that runs out with the time that is left to strike. A headset has its own, in the world (`xrPanel.ts`).
 */
export class Marker {
  readonly root = el('div', { class: 'mark', hidden: true });
  private arrow = el('b'); private label = el('span'); private ring: SVGCircleElement;
  private at = new Vector3(); private eye = new Vector3(); private shown = '';
  constructor(private game: Game) {
    const svg = document.createElementNS(NS, 'svg'), back = document.createElementNS(NS, 'circle');
    this.ring = document.createElementNS(NS, 'circle');
    svg.setAttribute('viewBox', '-40 -40 80 80');
    for (const c of [back, this.ring]) { c.setAttribute('r', String(R)); svg.append(c); }
    this.ring.setAttribute('stroke-dasharray', String(ROUND));
    this.root.append(svg, this.arrow, this.label);
  }

  update() {
    const { game } = this, s = game.session, t = s.tether, bite = s.chance, { settings } = game.xr.comfort;
    const out = game.playing && (s.phase === 'fishing' || s.phase === 'fight') && (t.inWater || t.pos.y < 0.3), eye = game.camera.getWorldPosition(this.eye);
    const far = Math.hypot(t.pos.x - eye.x, t.pos.z - eye.z);
    this.root.hidden = !out || (bite === null && (!settings.marker || (far < 3 && s.phase !== 'fight')));
    if (this.root.hidden) return;
    const float = s.terminal.type === 'floatRig' && s.terminal.rig !== 'bottom' && s.phase === 'fishing', k = clamp(eye.distanceTo(t.pos) / 4.5, 1, 7), p = this.at.copy(t.pos);
    p.y = bite !== null ? 0 : Math.max(p.y, 0) + (float ? 0.13 * k : 0.02);
    p.project(game.camera);
    const back = p.z > 1; if (back) { p.x = -p.x; p.y = -p.y; }
    const reach = Math.max(Math.abs(p.x), Math.abs(p.y)), off = back || reach > EDGE;
    if (off) { const f = EDGE / Math.max(reach, 1e-3); p.x *= f; p.y *= f; }
    this.root.style.transform = `translate(${((p.x + 1) / 2) * innerWidth}px, ${((1 - p.y) / 2) * innerHeight}px)`;
    this.arrow.style.rotate = off ? `${Math.atan2(p.x * innerWidth, p.y * innerHeight) + Math.PI}rad` : '';
    const state = bite !== null ? 'bite' : s.phase === 'fight' ? 'fight' : game.gauge.bite > 0.3 ? 'nibble' : 'idle';
    if (state !== this.shown) { this.shown = state; this.root.dataset.state = state; }
    if (bite !== null) this.ring.setAttribute('stroke-dashoffset', String(ROUND * (1 - bite)));
    const text = bite !== null ? 'Strike!' : `${Math.round(far)} m`;
    if (this.label.textContent !== text) this.label.textContent = text;
  }
}
