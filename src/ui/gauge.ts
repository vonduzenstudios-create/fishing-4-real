import { tackle } from '../content/registry';
import { clamp } from '../core/math';
import { EVERY, SPAN, type DepthGauge } from '../sim/gauge';
import type { Session } from '../sim/session';
import { shapeOf } from './icons';

/** Size of the picture in its own units. Whoever draws it scales the canvas. */
export const GAUGE_W = 220, GAUGE_H = 200;
const INK = '#f1efe6', DIM = 'rgba(241,239,230,0.78)', BRASS = '#dcb35c';
/** The column of water: its lower edge, and where the lure stands in it. */
const FLOOR = 146, X = 138, EDGE = 186;

const paths = new Map<string, Path2D>();
const path = (d: string) => { let p = paths.get(d); if (!p) paths.set(d, (p = new Path2D(d))); return p; };
/** An icon of the shop with its nose to the right, the way the line pulls. */
function thing(g: CanvasRenderingContext2D, s: ReturnType<typeof shapeOf>, x: number, y: number, size: number) {
  g.save(); g.translate(x, y); g.scale(-size, size); g.translate(-32, -18);
  g.lineCap = g.lineJoin = 'round'; g.strokeStyle = '#dfe3e2'; g.lineWidth = 1.2 / size;
  if (s.fill) { g.fillStyle = s.color; g.fill(path(s.fill)); g.stroke(path(s.fill)); }
  if (s.line) g.stroke(path(s.line));
  g.restore();
}
const nice = (range: number) => [0.2, 0.5, 1, 2, 5, 10, 20, 50].find((s) => range / s <= 5) ?? 100;

/** The depth picture: the water from the side, with the bait in it, the bed below, and the way of the last seconds. */
export function drawGauge(g: CanvasRenderingContext2D, k: DepthGauge, s: Session) {
  const float = k.kind === 'float', top = float ? 40 : 26, y = (d: number) => top + k.at(d) * (FLOOR - top), { terminal } = s;
  g.save();
  g.beginPath(); g.roundRect(0, 0, GAUGE_W, GAUGE_H, 8); g.fillStyle = 'rgba(17,25,23,0.7)'; g.fill(); g.clip();

  g.save(); g.beginPath(); g.rect(0, 0, GAUGE_W, FLOOR); g.clip();
  const pulled = clamp(k.dip / 0.1) * 34, by = float ? Math.max(y(k.depth), top + pulled + 21) : y(k.depth), rest = (size: number) => Math.min(by, y(k.bed) - size);
  g.strokeStyle = 'rgba(241,239,230,0.75)'; g.lineWidth = 1.1; g.beginPath();
  if (float) { g.moveTo(X, by); g.lineTo(X, top + pulled); g.moveTo(X, top + pulled - 14); g.quadraticCurveTo(X + 36, top - 8, GAUGE_W, 4); }
  else { g.moveTo(X + 4, by); g.lineTo(s.tether.hole ? X + 4 : GAUGE_W, 0); }
  g.stroke();
  if (float) bobber(g, X, top + pulled, terminal.color);

  // The water lies over the float, so that whatever is under the surface looks wet.
  const water = g.createLinearGradient(0, top, 0, FLOOR);
  water.addColorStop(0, 'rgba(96,160,158,0.42)'); water.addColorStop(1, 'rgba(14,44,54,0.78)');
  g.fillStyle = water; g.fillRect(0, top, GAUGE_W, FLOOR - top);
  if (s.ice) { g.fillStyle = 'rgba(226,238,242,0.85)'; g.fillRect(0, top - 9, X - 9, 11); g.fillRect(X + 17, top - 9, GAUGE_W, 11); }
  else { g.fillStyle = 'rgba(214,236,232,0.85)'; g.fillRect(0, top - 0.6, GAUGE_W, 1.2); }

  const n = k.trail.length, px = (X - 4) / SPAN, tx = (i: number) => X - ((n - 1 - i) * EVERY + k.since) * px;
  // The bed under the lure. Where nothing is known yet, it is drawn level.
  g.beginPath(); g.moveTo(0, FLOOR + 2); g.lineTo(0, y(k.trail[0]?.bed ?? k.bed));
  k.trail.forEach((m, i) => g.lineTo(tx(i), y(m.bed)));
  g.lineTo(X, y(k.bed)); g.lineTo(GAUGE_W, y(k.bed)); g.lineTo(GAUGE_W, FLOOR + 2); g.closePath();
  g.fillStyle = '#5d503d'; g.fill(); g.strokeStyle = '#a8946f'; g.lineWidth = 1.6; g.stroke();
  if (n) {
    const way = g.createLinearGradient(0, 0, X, 0);
    way.addColorStop(0, 'rgba(220,179,92,0)'); way.addColorStop(1, 'rgba(220,179,92,0.95)');
    g.strokeStyle = way; g.lineWidth = 1.8; g.lineJoin = 'round'; g.beginPath();
    k.trail.forEach((m, i) => g[i ? 'lineTo' : 'moveTo'](tx(i), float ? Math.max(y(m.depth), top + 21) : y(m.depth)));
    g.lineTo(X, by); g.stroke();
  }

  g.font = '500 12px Barlow, sans-serif'; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillStyle = DIM;
  const step = nice(k.range);
  for (let d = step; y(d) < FLOOR - 5; d += step) { g.fillRect(EDGE, y(d) - 0.5, 6, 1); g.fillText(step < 1 ? d.toFixed(1) : String(Math.round(d)), EDGE + 10, y(d) + 0.5); }

  if (k.kind === 'fish') thing(g, { fill: shapeOf(undefined, 'fish').fill, color: '#9fb0aa' }, X - 16, by, 0.85);
  else if (float) thing(g, shapeOf(tackle.get(s.loadout.bait ?? ''), 'worm'), X, rest(4), 0.46);
  else thing(g, shapeOf(terminal), X - 10, rest(k.kind === 'bottom' ? 4 : 6), 0.72);
  g.restore();

  g.textBaseline = 'alphabetic'; g.fillStyle = INK; g.font = '600 27px "Barlow Condensed", sans-serif';
  g.fillText(`${Math.max(k.depth, 0).toFixed(1)} m`, 12, 172);
  g.textAlign = 'right'; g.font = '500 14px Barlow, sans-serif'; g.fillStyle = DIM; g.fillText(`Bottom ${k.bed.toFixed(1)} m`, GAUGE_W - 12, 171);
  g.textAlign = 'left'; g.font = '500 14px Barlow, sans-serif'; g.fillStyle = k.bite > 0.3 ? BRASS : INK; g.fillText(k.text, 12, 191);
  // How well the lure is worked: up to three dots, gold when it could not be better.
  if (k.dots !== null) for (let i = 0; i < 3; i++) { g.beginPath(); g.arc(GAUGE_W - 46 + i * 16, 186, 5, 0, 7); g.fillStyle = i < k.dots ? (k.dots > 2 ? BRASS : INK) : 'rgba(241,239,230,0.2)'; g.fill(); }
  if (k.bite > 0.05) { g.globalAlpha = k.bite; g.strokeStyle = BRASS; g.lineWidth = 5; g.beginPath(); g.roundRect(0, 0, GAUGE_W, GAUGE_H, 8); g.stroke(); }
  g.restore();
}

/** The float from close by, standing in the surface at `y`. */
function bobber(g: CanvasRenderingContext2D, x: number, y: number, color: string) {
  g.strokeStyle = color; g.lineWidth = 3; g.lineCap = 'round'; g.beginPath(); g.moveTo(x, y - 8); g.lineTo(x, y - 25); g.stroke();
  g.fillStyle = '#f2efe6'; g.beginPath(); g.arc(x, y, 11, 0, Math.PI); g.fill();
  g.fillStyle = color; g.beginPath(); g.arc(x, y, 11, Math.PI, 0); g.fill();
  g.fillStyle = 'rgba(255,255,255,0.45)'; g.beginPath(); g.ellipse(x - 4, y - 5, 2.4, 3.4, 0.5, 0, 7); g.fill();
}
