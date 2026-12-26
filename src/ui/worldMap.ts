import type { LocationDef } from '../content/types';
import { locations, species, weather } from '../content/registry';
import type { Game } from '../game';
import { clamp } from '../core/math';

// The world map: where a place is on it, how it is drawn, and what there is to say about a place. The menu on the screen and the
// one in the headset both use this.

/** Edges of public/assets/ui/world.webp, as in tools/build_world_map.py. */
const WEST = -168, NORTH = 79, SOUTH = -57;
const miller = (lat: number) => 1.25 * Math.log(Math.tan(Math.PI / 4 + (0.4 * lat * Math.PI) / 180)), TOP = miller(NORTH), BOTTOM = miller(SOUTH);
/** Width over height of the map. */
export const ASPECT = (2 * Math.PI) / (TOP - BOTTOM);
/** Place on the map, 0..1 from the left and from the top. */
export const project = (lat: number, lon: number): [number, number] => [(((lon - WEST) % 360) + 360) % 360 / 360, (TOP - miller(lat)) / (TOP - BOTTOM)];

/** The middle of the view, 0..1 of the map, and how far it is zoomed in. At 1 the map just covers the view. */
export interface View { x: number; y: number; k: number }
/** The size of the whole map in pixels for a view of w x h. */
export const sheet = (w: number, h: number, k: number) => { const width = Math.max(w, h * ASPECT) * k; return { width, height: width / ASPECT }; };
export function clampView(v: View, w: number, h: number): View {
  const k = clamp(v.k, 1, 5), s = sheet(w, h, k), mx = Math.min(0.5, w / 2 / s.width), my = Math.min(0.5, h / 2 / s.height);
  return { k, x: clamp(v.x, mx, 1 - mx), y: clamp(v.y, my, 1 - my) };
}
/** Draw the map so that `v` is in the middle of the first `w` pixels. The canvas may go on to the right, up to `full`, and there the world begins again. */
export function drawMap(g: CanvasRenderingContext2D, img: HTMLImageElement, v: View, w: number, h: number, full = w) {
  const s = sheet(w, h, v.k), left = w / 2 - v.x * s.width, top = h / 2 - v.y * s.height;
  g.fillStyle = '#10313a'; g.fillRect(0, 0, full, h);
  g.imageSmoothingQuality = 'high';
  const sy = Math.max(0, -top), sh = Math.min(s.height - sy, h), q = img.naturalWidth / s.width;
  for (const from of [left, left + s.width]) {
    const sx = Math.max(0, -from), at = Math.max(0, from), sw = Math.min(s.width - sx, full - at);
    if (sw > 0 && sh > 0) g.drawImage(img, sx * q, sy * q, sw * q, sh * q, at, Math.max(0, top), sw, sh);
  }
  g.lineWidth = 1; g.strokeStyle = 'rgba(214,232,226,0.07)'; g.beginPath();
  for (let lon = -150; lon <= 180; lon += 30) { const x = Math.round(left + project(0, lon)[0] * s.width) + 0.5; g.moveTo(x, 0); g.lineTo(x, h); }
  for (let lat = -30; lat <= 60; lat += 30) { const y = Math.round(top + project(lat, 0)[1] * s.height) + 0.5; g.moveTo(0, y); g.lineTo(full, y); }
  g.stroke();
}
/** The shortest way over the globe, as pieces of points 0..1. It falls apart where it leaves the map on one side. */
export function route(a: LocationDef, b: LocationDef): [number, number][][] {
  const rad = Math.PI / 180, vec = (l: LocationDef) => [Math.cos(l.lat * rad) * Math.cos(l.lon * rad), Math.cos(l.lat * rad) * Math.sin(l.lon * rad), Math.sin(l.lat * rad)], p = vec(a), q = vec(b);
  const w = Math.acos(clamp(p[0] * q[0] + p[1] * q[1] + p[2] * q[2], -1, 1)), out: [number, number][][] = [[]];
  if (w < 1e-4) return [];
  for (let i = 0, last = 0; i <= 72; i++) {
    const t = i / 72, m = Math.sin((1 - t) * w) / Math.sin(w), n = Math.sin(t * w) / Math.sin(w), v = p.map((c, k) => c * m + q[k] * n);
    const at = project(Math.min(78.5, Math.atan2(v[2], Math.hypot(v[0], v[1])) / rad), Math.atan2(v[1], v[0]) / rad);
    if (i && Math.abs(at[0] - last) > 0.5) out.push([]);
    out[out.length - 1].push(at); last = at[0];
  }
  return out;
}
/** Kilometres from place to place. */
export const distance = (a: LocationDef, b: LocationDef) => { const r = Math.PI / 180, s = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lon - a.lon) * r) / 2) ** 2; return 12742 * Math.asin(Math.sqrt(s)); };

export const places = () => [...locations.values()].sort((a, b) => a.order - b.order);
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export function aboutPlace(game: Game, l: LocationDef) {
  const p = game.progress, fish = l.fish.map((f) => species.get(f.species)!).filter(Boolean), total = Object.values(l.weather).reduce((a, b) => a + b, 0);
  return {
    fish, caught: fish.filter((s) => p.profile.records[s.id]).length,
    month: MONTHS[new Date(Date.UTC(2025, 0, l.dayOfYear)).getUTCMonth()],
    weather: Object.entries(l.weather).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([id, n]) => ({ name: weather.get(id)?.name ?? id, share: n / total })),
    hard: l.unlockLevel > p.level, been: p.profile.visited.includes(l.id) || l.id === game.location?.id,
  };
}
