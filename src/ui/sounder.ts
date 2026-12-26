import type { Sounder } from '../sim/sounder';
import { PINGS } from '../sim/sounder';

export const SOUNDER_W = 384, SOUNDER_H = 240;
const HARD = ['#ffe06a', '#ff9c34', '#e0522a', '#8a2430'];

/** The picture of an echo sounder: now is on the right, and the past moves off to the left. */
export function drawSounder(g: CanvasRenderingContext2D, s: Sounder, knots: string, temp: number) {
  const W = SOUNDER_W, H = SOUNDER_H, top = 30, k = (H - top) / s.range, step = (W - 34) / PINGS, x0 = W - 34 - s.pings.length * step;
  const sea = g.createLinearGradient(0, top, 0, H); sea.addColorStop(0, '#0d3f78'); sea.addColorStop(1, '#061c3f'); g.fillStyle = sea; g.fillRect(0, 0, W, H);
  s.pings.forEach((p, i) => {
    const x = x0 + i * step, y = top + p.depth * k, thick = Math.max(5, H * 0.045), r = (n: number) => { const v = Math.sin((s.count - s.pings.length + i) * 12.9898 + n * 78.233) * 43758.5; return v - Math.floor(v); };
    // Noise near the surface, and then the bed: a hard line with softer echoes below it.
    g.fillStyle = 'rgba(120,190,255,0.35)'; g.fillRect(x, top, step + 0.6, 2 + r(1) * 5);
    let at = y - r(2) * 1.6; HARD.forEach((c, n) => { g.fillStyle = c; const h = n === 3 ? H - at : thick * (0.35 + 0.35 * n + 0.3 * r(3 + n)); g.fillRect(x, at, step + 0.6, h); at += h; });
  });
  s.pings.forEach((p, i) => { for (const f of p.fish) { const x = x0 + i * step, y = top + f.y * k, a = (1 - f.off) ** 0.7, h = 2 + 5 * f.size * a; g.globalAlpha = 0.35 + 0.65 * a; g.fillStyle = a > 0.62 ? '#ffd24a' : a > 0.3 ? '#ff8a3a' : '#5fc0ff'; g.fillRect(x, y - h / 2, step + 0.8, h); } });
  g.globalAlpha = 1;
  g.fillStyle = 'rgba(3,12,26,0.82)'; g.fillRect(0, 0, W, top); g.fillRect(W - 34, top, 34, H - top);
  g.fillStyle = '#ffffff'; g.font = '600 23px "Barlow Condensed", sans-serif'; g.textBaseline = 'middle'; g.textAlign = 'left'; g.fillText(`${s.depth.toFixed(1)} m`, 10, 16); g.textAlign = 'center'; g.fillText(knots, W / 2, 16); g.textAlign = 'right'; g.fillText(`${temp.toFixed(1)} °C`, W - 10, 16);
  g.font = '500 15px Barlow, sans-serif'; g.fillStyle = '#b9d6f5'; for (let i = 1; i <= 4; i++) { const d = (s.range * i) / 4, y = top + d * k - (i === 4 ? 10 : 0); g.fillText(String(Math.round(d * 10) / 10), W - 5, y); g.fillRect(W - 34, top + d * k - 1, 5, 1.5); }
}
