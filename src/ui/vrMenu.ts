import * as THREE from 'three';
import type { Game } from '../game';
import { boats, boatsAt, species } from '../content/registry';
import type { BoatDef, LocationDef, TackleDef } from '../content/types';
import { bring, notes, review } from '../progression/advice';
import { contestsFor, ruleText, scoreText } from '../progression/contest';
import { GOALS } from '../progression/goals';
import { legendOf } from '../progression/legend';
import { biteForecast } from '../sim/forecast';
import { RIGS, suits } from '../progression/profile';
import { LEVELS } from '../progression/save';
import { terminalOf } from '../sim/rig';
import { allBoats, boatActions, boatFacts, boatState, boatStats } from './boatList';
import { kg } from './format';
import { canvasPic } from './pictures';
import { chain, statsOf, takers, type Stat } from './stats';
import { actionsFor, categories, categoryOf, current, equip, inUse, itemsFor, likedHere, SLOTS, slotUsable, stateOf, takeRig, type Action, itemsOf, type Category, type Slot } from './tackleList';
import { aboutPlace, clampView, drawMap, places, project, route, sheet, type View } from './worldMap';

const W = 1760, H = 1060, WIDTH = 1.62;
const INK = '#f1efe6', DIM = 'rgba(241,239,230,0.72)', FAINT = 'rgba(241,239,230,0.45)', BRASS = '#dcb35c', LEAF = '#8fbf8a', ALARM = '#f08a70', RULE = 'rgba(241,239,230,0.16)', RAISED = 'rgba(241,239,230,0.06)';
/** `hold` is called while the trigger is down and the ray moves, with the way it went. */
interface Spot { x: number; y: number; w: number; h: number; run: () => string | null | void; hold?: (dx: number, dy: number) => void }
type Page = 'contest' | 'map' | 'inventory' | 'shop' | 'today' | 'journal' | 'comfort';
const PAGES: [Page, string][] = [['today', 'Today'], ['map', 'Map'], ['inventory', 'Inventory'], ['shop', 'Shop'], ['contest', 'Contests'], ['journal', 'Journal'], ['comfort', 'Comfort']];
/** The parts of the tackle, as in the inventory on the screen. */
const PARTS: Slot[] = ['rod', 'reel', 'line', 'leader', 'terminal', 'hook', 'bait', 'feed'];
const BOATS: Category = { id: 'boats', name: 'Boats', types: [] };
const TOP = 112, SIDE = 1190;

/** The menu inside the headset: a board that hangs in the air in front of the player, worked by pointing at it. It has the pages of the menu on the screen, drawn on a canvas. */
export class VRMenu {
  readonly group = new THREE.Group();
  isOpen = false;
  private canvas = document.createElement('canvas'); private g: CanvasRenderingContext2D;
  private texture: THREE.CanvasTexture;
  private board: THREE.Mesh;
  private rays: { space: THREE.Group; line: THREE.Mesh; dot: THREE.Mesh; down: boolean; held: { spot: Spot; x: number; y: number } | null }[] = [];
  private spots: Spot[] = [];
  private hover = -1;
  private dirty = true;
  private page: Page = 'today'; private first = 0;
  private slot: Slot = 'terminal'; private item = ''; private category = categories[0]; private mine: 'fits' | 'liked' | 'all' = 'fits';
  private place: LocationDef | null = null; private view: View = { x: 0.3, y: 0.4, k: 1 }; private fish = ''; private everyFish = false;
  private say = '';

  constructor(private game: Game) {
    this.canvas.width = W; this.canvas.height = H; this.g = this.canvas.getContext('2d')!;
    this.texture = new THREE.CanvasTexture(this.canvas); this.texture.colorSpace = THREE.SRGBColorSpace; this.texture.anisotropy = 4;
    const flat = (p: THREE.MeshBasicMaterialParameters) => new THREE.MeshBasicMaterial({ toneMapped: false, transparent: true, depthTest: false, ...p });
    this.board = new THREE.Mesh(new THREE.PlaneGeometry(WIDTH, (WIDTH * H) / W), flat({ map: this.texture })); this.board.renderOrder = 2010;
    this.group.add(this.board); this.group.visible = false;
    for (let i = 0; i < 2; i++) {
      const space = game.renderer.xr.getController(i), beam = new THREE.CylinderGeometry(0.0012, 0.0012, 1, 6).rotateX(Math.PI / 2).translate(0, 0, -0.5);
      const line = new THREE.Mesh(beam, flat({ color: INK, opacity: 0.55 })), dot = new THREE.Mesh(new THREE.CircleGeometry(0.007, 20), flat({ color: BRASS }));
      line.renderOrder = 2011; dot.renderOrder = 2012; line.visible = dot.visible = false;
      space.add(line); this.board.add(dot); game.player.rig.add(space);
      this.rays.push({ space, line, dot, down: true, held: null });
    }
    game.bus.on('progress', () => { this.dirty = true; });
  }

  open(on: boolean) {
    const { game } = this;
    this.isOpen = on; this.group.visible = on; game.playing = !on; this.dirty = true; this.say = '';
    for (const r of this.rays) { r.down = true; r.held = null; r.line.visible = r.dot.visible = false; }
    if (!on) return;
    this.pick(game.location);
    const cam = game.camera, eye = cam.getWorldPosition(new THREE.Vector3()), d = cam.getWorldDirection(new THREE.Vector3()).setY(0).normalize();
    this.group.position.copy(eye).addScaledVector(d, 1.4).add(new THREE.Vector3(0, -0.1, 0));
    this.group.lookAt(eye.x, this.group.position.y + 0.1, eye.z);
    this.group.updateMatrixWorld(true);
  }

  update() {
    if (!this.isOpen) return;
    const { game } = this, sources = [...(game.renderer.xr.getSession()?.inputSources ?? [])];
    let hover = -1;
    this.rays.forEach((r, i) => {
      const pad = sources[i]?.gamepad, press = (pad?.buttons[0]?.value ?? 0) > 0.5, q = r.space.getWorldQuaternion(new THREE.Quaternion());
      const hit = sources[i] ? this.point(r.space.getWorldPosition(new THREE.Vector3()), new THREE.Vector3(0, 0, -1).applyQuaternion(q)) : null;
      r.line.visible = r.dot.visible = !!hit;
      if (hit) {
        r.line.scale.z = hit.distance; r.dot.position.set((hit.x / W - 0.5) * WIDTH, ((0.5 - hit.y / H) * WIDTH * H) / W, 0.002);
        const at = this.spotAt(hit.x, hit.y);
        if (at >= 0) { hover = at; if (press && !r.down) { r.held = { spot: this.spots[at], x: hit.x, y: hit.y }; this.click(at); } }
        // Drag the map along with the trigger held.
        if (press && r.held?.spot.hold) { const dx = hit.x - r.held.x, dy = hit.y - r.held.y; if (Math.hypot(dx, dy) > 5) { r.held.spot.hold(dx, dy); r.held.x = hit.x; r.held.y = hit.y; this.dirty = true; } }
      }
      if (!press) r.held = null;
      r.down = press;
    });
    if (hover !== this.hover) { this.hover = hover; this.dirty = true; if (hover >= 0 && !this.spots[hover]?.hold) game.xr.pulse(0.15, 10); }
    if (this.dirty) this.draw();
  }
  /** Where a ray meets the board, in pixels of the picture. */
  point(origin: THREE.Vector3, dir: THREE.Vector3) {
    this.group.updateMatrixWorld(true);
    const m = this.board.matrixWorld.clone().invert(), o = origin.clone().applyMatrix4(m), d = dir.clone().transformDirection(m);
    if (o.z <= 0 || d.z >= -1e-3) return null;
    const t = -o.z / d.z, x = ((o.x + d.x * t) / WIDTH + 0.5) * W, y = (0.5 - (o.y + d.y * t) / ((WIDTH * H) / W)) * H;
    return x < 0 || y < 0 || x > W || y > H ? null : { x, y, distance: t };
  }
  /** The last one drawn lies on top. */
  spotAt(x: number, y: number) { return this.spots.findLastIndex((s) => x >= s.x && x <= s.x + s.w && y >= s.y && y <= s.y + s.h); }
  click(i: number) {
    const s = this.spots[i];
    if (!s) return;
    this.say = s.run() || ''; this.dirty = true; if (!s.hold) { this.game.xr.pulse(0.6, 25); this.game.audio.press(); }
  }

  // --- Parts of a picture -------------------------------------------------------------------------------------------

  private text(t: string, x: number, y: number, size: number, color = INK, weight = 400, max = W - x - 30, align: 'left' | 'right' | 'center' = 'left') {
    const { g } = this;
    g.font = `${weight} ${size}px ${weight === 600 && size > 25 ? '"Barlow Condensed"' : 'Barlow'}`; g.fillStyle = color; g.textAlign = align;
    while (t.length > 4 && g.measureText(t).width > max) t = `${t.slice(0, -2).trimEnd()}…`;
    g.fillText(t, x, y); const w = g.measureText(t).width; g.textAlign = 'left';
    return w;
  }
  /** Text over several lines. Returns where the next line goes. */
  private words(t: string, x: number, y: number, size: number, color: string, max: number, lines = 3) {
    const { g } = this; g.font = `400 ${size}px Barlow`;
    const out = ['']; for (const word of t.split(' ')) { const next = `${out[out.length - 1]} ${word}`.trim(); if (g.measureText(next).width > max && out.length < lines) out.push(word); else out[out.length - 1] = next; }
    out.forEach((l, i) => this.text(l, x, y + i * size * 1.32, size, color, 400, max));
    return y + out.length * size * 1.32;
  }
  private panel(x: number, y: number, w: number, h: number, fill = RAISED, r = 12) { const { g } = this; g.beginPath(); g.roundRect(x, y, w, h, r); g.fillStyle = fill; g.fill(); }
  /** Something to press. Without `run` it only looks like one. */
  private press(x: number, y: number, w: number, h: number, run: Spot['run'] | null, on = false, main = false, r = 12) {
    const { g } = this, hot = !!run && this.spots.length === this.hover;
    this.panel(x, y, w, h, main && run ? (hot ? '#ecc876' : BRASS) : on ? 'rgba(220,179,92,0.18)' : hot ? 'rgba(241,239,230,0.17)' : RAISED, r);
    if (!main || !run) { g.lineWidth = hot || on ? 2.5 : 1.5; g.strokeStyle = on ? BRASS : hot ? INK : RULE; g.stroke(); }
    if (run) this.spots.push({ x, y, w, h, run });
  }
  private button(label: string, x: number, y: number, w: number, h: number, run: Spot['run'] | null, on = false, main = false, size = 25) {
    this.press(x, y, w, h, run, on, main, 8); this.text(label, x + w / 2, y + h / 2 + size * 0.36, size, main && run ? '#1b1606' : run ? INK : FAINT, main ? 600 : 500, w - 16, 'center');
  }
  private meter(x: number, y: number, w: number, part: number, color = BRASS, from = 0) { this.panel(x, y, w, 7, RULE, 3.5); if (part > from) this.panel(x + w * from, y, w * (Math.min(1, part) - from), 7, color, 3.5); }
  private coin(n: number, x: number, y: number, size: number, color = INK) {
    const { g } = this, r = size * 0.36; g.fillStyle = '#c8963a'; g.beginPath(); g.arc(x + r, y - size * 0.34, r, 0, 7); g.fill(); g.lineWidth = r * 0.22; g.strokeStyle = '#f7dd98'; g.beginPath(); g.arc(x + r, y - size * 0.34, r * 0.45, 0, 7); g.stroke();
    return this.text(n.toLocaleString('en'), x + r * 2 + 9, y, size, color, 600) + r * 2 + 9;
  }
  /** A picture that fits into a box, or fills it. What is not loaded yet comes with the next drawing. */
  private pic(kind: 'shop' | 'fish' | 'places', id: string, x: number, y: number, w: number, h: number, { fill = false, dim = 1, outline = false, round = 0 } = {}) {
    const { g } = this, img = canvasPic(kind, id, () => { this.dirty = true; });
    if (!img) return;
    const k = (fill ? Math.max : Math.min)(w / img.naturalWidth, h / img.naturalHeight), iw = img.naturalWidth * k, ih = img.naturalHeight * k;
    g.save(); g.globalAlpha = dim;
    if (fill) { g.beginPath(); g.roundRect(x, y, w, h, round); g.clip(); }
    if (outline) { g.globalAlpha = 0.34; g.filter = 'brightness(0) invert(0.72)'; }
    g.imageSmoothingQuality = 'high'; g.drawImage(img, x + (w - iw) / 2, y + (h - ih) / 2, iw, ih); g.restore();
  }
  /** Cards in rows, some at a time, with buttons to go on. */
  private shelf<T>(list: T[], x: number, y: number, cols: number, rows: number, w: number, h: number, draw: (item: T, x: number, y: number) => void) {
    const n = cols * rows, gap = 12; this.first = Math.min(this.first, Math.max(0, Math.floor((list.length - 1) / n) * n));
    list.slice(this.first, this.first + n).forEach((t, i) => draw(t, x + (i % cols) * (w + gap), y + Math.floor(i / cols) * (h + gap)));
    if (list.length <= n) return;
    const by = y + rows * (h + gap) + 4, at = this.first / n, pages = Math.ceil(list.length / n);
    this.button('Back', x, by, 130, 54, at > 0 ? () => { this.first -= n; } : null); this.text(`${at + 1} of ${pages}`, x + 200, by + 36, 24, DIM, 400, 130, 'center'); this.button('More', x + 270, by, 130, 54, at < pages - 1 ? () => { this.first += n; } : null);
  }
  private stats(list: Stat[], x: number, y: number, w: number) {
    for (const s of list) {
      this.text(s.label, x, y, 22, DIM, 400, w * 0.6); this.text(`${s.text}${s.trend ? (s.trend > 0 ? ' better' : ' less') : ''}`, x + w, y, 22, s.trend ? (s.trend > 0 ? LEAF : ALARM) : INK, 500, w * 0.6, 'right');
      this.meter(x, y + 11, w, s.part, s.trend === 1 ? LEAF : INK, s.from); if (s.now !== undefined) this.panel(x + w * s.now - 2, y + 7, 4, 15, BRASS, 1); y += 48;
    }
    return y;
  }
  /** The buttons for an item, at the bottom of its panel. */
  private acts(list: Action[], x: number, w: number) {
    let y = H - 52; const main = list.findIndex((a) => a.enabled);
    [...list].reverse().forEach((a, i) => { if (a.why) { this.text(a.why, x + w / 2, y - 4, 21, BRASS, 400, w, 'center'); y -= 34; } y -= 60; this.button(a.label, x, y, w, 60, a.enabled ? () => { const no = a.run(); if (!no && a.kind === 'buy') this.game.audio.coin(); return no; } : null, false, list.length - 1 - i === main); y -= 10; });
    return y;
  }

  // --- The pages ----------------------------------------------------------------------------------------------------

  draw() {
    this.dirty = false; this.spots = [];
    const { g, game } = this, p = game.progress, from = LEVELS[p.level - 1] ?? 0, to = LEVELS[p.level] ?? p.profile.xp;
    g.clearRect(0, 0, W, H); this.panel(0, 0, W, H, 'rgba(15,23,21,0.96)', 28); g.textBaseline = 'alphabetic';
    PAGES.forEach(([id, name], i) => this.button(name, 28 + i * 133, 26, 126, 60, () => { this.page = id; this.first = 0; this.item = ''; }, this.page === id, false, 24));
    this.text(`Level ${p.level}`, 984, 54, 30, INK, 600, 110); this.meter(984, 68, 120, (p.profile.xp - from) / Math.max(1, to - from));
    this.coin(p.profile.credits, 1140, 66, 36);
    this.button('Leave VR', 1348, 26, 146, 60, () => { void game.renderer.xr.getSession()?.end(); }); this.button('Go fishing', 1506, 26, 226, 60, () => { this.open(false); }, false, true);
    ({ map: this.map, inventory: this.inventory, shop: this.shop, today: this.today, contest: this.contests, journal: this.journal, comfort: this.comfort })[this.page].call(this);
    if (this.say) { g.font = '600 27px Barlow'; const w = g.measureText(this.say).width + 64; this.panel(W / 2 - w / 2, H - 92, w, 62, INK, 10); this.text(this.say, W / 2, H - 52, 27, '#17201d', 600, W, 'center'); }
    this.texture.needsUpdate = true;
  }

  private pick(l: LocationDef) { this.place = l; const [x, y] = project(l.lat, l.lon); this.view = { x, y, k: Math.max(1.2, this.view.k) }; }
  private map() {
    const { g, game } = this, p = game.progress, x = 28, y = TOP, w = SIDE - 52, h = 690, list = places(), l = this.place ?? game.location, img = canvasPic('world', '', () => { this.dirty = true; });
    this.view = clampView(this.view, w, h);
    const s = sheet(w, h, this.view.k), at = ([u, v]: [number, number]): [number, number] => [w / 2 + (u - this.view.x) * s.width, h / 2 + (v - this.view.y) * s.height];
    this.spots.push({ x, y, w, h, run: () => {}, hold: (dx, dy) => { this.view.x -= dx / s.width; this.view.y -= dy / s.height; } });
    g.save(); g.beginPath(); g.roundRect(x, y, w, h, 14); g.clip(); g.translate(x, y);
    if (img) drawMap(g, img, this.view, w, h); else { g.fillStyle = '#10313a'; g.fillRect(0, 0, w, h); }
    if (l !== game.location) { g.setLineDash([2, 12]); g.lineCap = 'round'; g.lineWidth = 5; g.strokeStyle = BRASS; for (const part of route(game.location, l)) { g.beginPath(); part.forEach((q, i) => { const [a, b] = at(q); if (i) g.lineTo(a, b); else g.moveTo(a, b); }); g.stroke(); } g.setLineDash([]); }
    g.restore();
    for (const o of [...list.filter((q) => q !== l), l]) {
      const [a, b] = at(project(o.lat, o.lon)), r = o === l ? 40 : 28, cx = x + a, cy = y + b;
      if (a < r || b < r || a > w - r || b > h - r) continue;
      const hot = this.spots.length === this.hover;
      this.pic('places', o.id, cx - r, cy - r, r * 2, r * 2, { fill: true, round: r }); g.lineWidth = 5; g.strokeStyle = o === l ? BRASS : o === game.location ? LEAF : hot ? BRASS : INK; g.beginPath(); g.arc(cx, cy, r, 0, 7); g.stroke();
      const left = a > w - 200; g.save(); g.shadowColor = '#06100f'; g.shadowBlur = 7; this.text(o.name, cx + (left ? -r - 9 : r + 9), cy + 9, o === l ? 31 : 26, '#fff', 600, 260, left ? 'right' : 'left'); g.restore();
      this.spots.push({ x: cx - r, y: cy - r, w: r * 2, h: r * 2, run: () => { this.pick(o); } });
    }
    this.button('+', x + 16, y + h - 144, 60, 60, () => { this.view.k *= 1.5; }, false, false, 34); this.button('−', x + 16, y + h - 76, 60, 60, () => { this.view.k /= 1.5; }, false, false, 34);
    const tw = (w - 5 * 10) / 6;
    list.slice(0, 12).forEach((o, i) => { const tx = x + (i % 6) * (tw + 10), ty = y + h + 12 + Math.floor(i / 6) * 112; this.press(tx, ty, tw, 102, () => { this.pick(o); }, o === l); this.pic('places', o.id, tx + 3, ty + 3, tw - 6, 96, { fill: true, round: 9, dim: 0.75 }); g.save(); g.shadowColor = '#000'; g.shadowBlur = 8; this.text(o.name, tx + 12, ty + 88, 24, INK, 600, tw - 22); g.restore(); });

    const a = aboutPlace(game, l), px = SIDE, pw = W - SIDE - 28, here = l === game.location, small = pw - 48;
    this.panel(px, TOP, pw, H - TOP - 28); this.pic('places', l.id, px, TOP, pw, 250, { fill: true, round: 14 });
    const fade = g.createLinearGradient(0, TOP + 110, 0, TOP + 250); fade.addColorStop(0, 'rgba(12,18,17,0)'); fade.addColorStop(1, 'rgba(12,18,17,0.92)'); g.fillStyle = fade; g.fillRect(px, TOP + 110, pw, 140);
    this.text(l.name, px + 24, TOP + 206, 50, INK, 600, small); this.text(l.region, px + 24, TOP + 238, 24, DIM, 400, small);
    let ty = this.words(l.blurb, px + 24, TOP + 290, 23, INK, small, 3) + 8;
    if (a.hard) { this.text(`Hard below level ${l.unlockLevel}, but open to you.`, px + 24, ty, 22, BRASS, 400, small); ty += 32; }
    this.text(`${a.month}, water ${Math.round(l.waterTemp)} °C, often ${a.weather.map((q) => q.name.toLowerCase()).join(' or ')}`, px + 24, ty, 22, DIM, 400, small);
    this.text(`Fish, ${a.caught} of ${a.fish.length} caught`, px + 24, ty + 44, 28, INK, 600, small); ty += 58;
    a.fish.slice(0, 8).forEach((f, i) => { const fx = px + 24 + (i % 4) * (small / 4), fy = ty + Math.floor(i / 4) * 84, got = !!p.profile.records[f.id]; this.pic('fish', f.id, fx, fy, small / 4 - 10, 52, { outline: !got }); this.text(f.name, fx + small / 8 - 5, fy + 70, 17, DIM, 400, small / 4 - 8, 'center'); });
    ty += Math.ceil(Math.min(8, a.fish.length) / 4) * 84 + 28;
    ty = this.words(`Bring ${bring(l).replace(/^./, (c) => c.toLowerCase())}`, px + 24, ty, 21, DIM, small, 2);
    if (boatsAt(l).length && ty < H - 150) this.text(`Boats: ${boatsAt(l).map((b) => b.name).join(', ')}`, px + 24, ty + 6, 21, DIM, 400, small);
    this.button(here ? 'You are here' : `Travel to ${l.name}`, px + 24, H - 114, small, 64, here ? null : () => { if (p.profile.catch.length) p.endDay(); this.open(false); void game.travel(l.id); }, false, !here);
  }

  /** One item on a shelf. */
  private ware(id: string, name: string, x: number, y: number, w: number, h: number, on: boolean, state: string, price: number | null, level: number, run: () => void, tag = '') {
    const p = this.game.progress, locked = price !== null && p.level < level;
    this.press(x, y, w, h, run, on); this.pic('shop', id, x + 14, y + 10, w - 28, h - 88, { dim: locked ? 0.45 : 1 });
    if (tag) { this.panel(x + 8, y + 8, 100, 28, BRASS, 5); this.text(tag, x + 58, y + 28, 18, '#1b1606', 600, 96, 'center'); }
    this.text(name, x + 14, y + h - 44, 26, locked ? DIM : INK, 600, w - 28);
    if (price === null) this.text(state, x + 14, y + h - 15, 20, LEAF, 500, w - 28); else if (locked) this.text(`Level ${level}`, x + 14, y + h - 15, 20, DIM, 500); else this.coin(price, x + 14, y + h - 14, 22, p.profile.credits < price ? DIM : INK);
  }
  private about(t: TackleDef, top: number) {
    const { game } = this, x = SIDE + 24, w = W - SIDE - 76, state = stateOf(game, t), who = takers(game, t);
    this.pic('shop', t.id, x + 30, top, w - 60, 190); let y = top + 240; this.text(t.name, x, y, 42, INK, 600, w); y += 36;
    if (state) { this.text(state, x, y, 22, LEAF, 500, w); y += 32; }
    y = this.words(t.blurb, x, y, 22, DIM, w, 3) + 16; y = this.stats(statsOf(game, t), x, y, w);
    const end = this.acts(actionsFor(game, t), x, w);
    if ((who.known.length || who.more) && y + 110 < end) {
      this.text(`Taken here by${who.known.length ? '' : ` ${who.more} species you have not caught yet`}`, x, y + 14, 22, INK, 500, w);
      who.known.slice(0, 4).forEach((s, i) => { this.pic('fish', s.id, x + i * (w / 4), y + 26, w / 4 - 10, 48); this.text(s.name, x + i * (w / 4) + w / 8 - 5, y + 92, 17, DIM, 400, w / 4 - 8, 'center'); });
    }
  }
  private boat(b: BoatDef) {
    const x = SIDE + 24, w = W - SIDE - 76, state = boatState(this.game, b); this.pic('shop', b.id, x, TOP + 14, w, 220); let y = TOP + 284; this.text(b.name, x, y, 42, INK, 600, w); y += 36;
    if (state) { this.text(state, x, y, 22, LEAF, 500, w); y += 32; }
    y = this.words(b.blurb, x, y, 22, DIM, w, 5); y = this.words(boatFacts(b), x, y + 6, 22, DIM, w, 2) + 14; this.stats(boatStats(b), x, y, w); this.acts(boatActions(this.game, b), x, w);
  }
  private shop() {
    const { game } = this, p = game.progress, all = boats.size ? [...categories, BOATS] : categories, c = this.category, step = Math.min(78, (H - TOP - 28) / all.length);
    all.forEach((o, i) => { const y = TOP + i * step; this.press(28, y, 236, step - 8, () => { this.category = o; this.first = 0; this.item = ''; }, o === c); const kind = itemsOf(o), id = o === BOATS ? allBoats()[0].id : kind[Math.floor(kind.length * 0.55)]?.id; if (id) this.pic('shop', id, 36, y + 5, 66, step - 18); this.text(o.name, 108, y + step / 2 + 4, 21, INK, 500, 152); });
    this.panel(SIDE, TOP, W - SIDE - 28, H - TOP - 28);
    if (c === BOATS) {
      const list = allBoats(), on = list.find((b) => b.id === this.item) ?? list[0];
      this.shelf(list, 288, TOP, 3, 2, 288, 250, (b, x, y) => { const state = boatState(game, b); this.ware(b.id, b.name, x, y, 288, 250, b === on, state, state ? null : b.price, b.unlockLevel, () => { this.item = b.id; }); });
      return this.boat(on);
    }
    const bait = c.id === 'lures' || c.id === 'bait'; if (!bait && this.mine === 'liked') this.mine = 'fits';
    ([['fits', p.onIce ? 'For the ice' : 'For open water'], ...(bait ? [['liked', 'Liked here']] : []), ['all', 'Everything']] as ['fits' | 'liked' | 'all', string][]).forEach(([id, name], i) => this.button(name, 288 + i * 212, TOP, 202, 54, () => { this.mine = id; this.first = 0; }, this.mine === id, false, 23));
    const list = itemsOf(c).filter((t) => this.mine === 'all' || (suits(t, p.onIce) && (this.mine === 'fits' || likedHere(game, t)))), on = list.find((t) => t.id === this.item) ?? list[0];
    this.shelf(list, 288, TOP + 68, 4, 3, 213, 232, (t, x, y) => { const own = p.owns(t.id); this.ware(t.id, t.name, x, y, 213, 232, t === on, inUse(game, t) ? 'On your rod' : stateOf(game, t) || 'Yours', own ? null : t.price, t.unlockLevel, () => { this.item = t.id; }, likedHere(game, t) ? 'Liked here' : ''); });
    if (on) this.about(on, TOP + 14); else this.text('Nothing here fits that choice.', 288, TOP + 130, 25, DIM);
  }

  private inventory() {
    const { game } = this, p = game.progress, x = 28, w = SIDE - 52, busy = game.session.phase !== 'ready';
    if (!slotUsable(game, this.slot)) this.slot = 'terminal';
    let y = TOP;
    if (!p.onIce) {
      const rw = (w - 36) / 4;
      for (let i = 0; i < RIGS; i++) { const hand = i === p.profile.rig, r = hand ? p.loadout : p.profile.rigs[i], rx = x + i * (rw + 12); this.press(rx, y, rw, 92, hand ? () => {} : () => takeRig(game, i), hand); this.text(String(i + 1), rx + 16, y + 56, 34, hand ? BRASS : FAINT, 600, 30); if (r) this.pic('shop', r.terminal, rx + 42, y + 10, 80, 72); this.text(r ? terminalOf(r).name : 'Empty', rx + (r ? 132 : 48), y + 44, 24, INK, 600, rw - (r ? 142 : 60)); this.text(hand ? 'In your hand' : game.session.rests.some((q) => q.rig === i) ? 'On its stand' : r ? 'Ready' : 'Set it up', rx + (r ? 132 : 48), y + 72, 19, DIM, 400, rw - (r ? 142 : 60)); }
      y += 106;
    }
    const pw = (w - 36) / 4, ph = 212;
    PARTS.forEach((s, i) => {
      const t = current(game, s), ok = slotUsable(game, s), px = x + (i % 4) * (pw + 12), py = y + Math.floor(i / 4) * (ph + 12), state = t ? stateOf(game, t) : '';
      this.press(px, py, pw, ph, ok ? () => { this.slot = s; this.item = ''; this.first = 0; } : null, s === this.slot); this.text(SLOTS.find((q) => q.slot === s)!.title, px + 16, py + 32, 20, DIM, 400);
      if (t) this.pic('shop', t.id, px + 20, py + 40, pw - 40, 104); this.text(t?.name ?? (!ok ? 'Not for a lure' : s === 'hook' ? 'Comes with the rig' : 'None'), px + 16, py + 172, 25, t ? INK : FAINT, 600, pw - 28); if (state) this.text(state, px + 16, py + 198, 19, state === 'Broken' ? ALARM : LEAF, 500, pw - 28);
    });
    y += ph * 2 + 24;
    const term = terminalOf(p.loadout);
    if (term.type === 'floatRig' && term.rig !== 'bottom') {
      const step = (d: number) => () => equip(game, { depth: Math.min(8, Math.max(0.2, term.leader + d)) });
      this.text(`Bait ${term.leader.toFixed(1)} m below the float`, x, y + 40, 26, INK, 500, 340); this.button('−', x + 360, y, 74, 58, step(-0.2)); this.button('+', x + 446, y, 74, 58, step(0.2)); y += 74;
    }
    const top = y; this.text(`At ${game.location.name}`, x, y + 34, 30, INK, 600); y += 68;
    for (const r of review(p.loadout, game.location).slice(0, 4)) { if (y > H - 40) break; this.panel(x, y - 14, 11, 11, r.good ? LEAF : BRASS, r.good ? 6 : 0); y = this.words(r.text, x + 24, y, 22, INK, w / 2 - 50, 2) + 4; }
    let cy = top + 34; const cx = x + w / 2 + 20, cw = w / 2 - 20; this.text('What gives way first', cx, cy, 30, INK, 600, cw); cy += 40;
    for (const l of chain(game)) { this.text(l.name, cx, cy, 21, l.weakest ? BRASS : DIM, 400, 170); this.meter(cx + 180, cy - 10, cw - 280, l.part, l.weakest ? BRASS : l.brake ? INK : LEAF); this.text(l.text, x + w, cy, 21, l.weakest ? BRASS : INK, 500, 90, 'right'); cy += 36; }

    // What one owns for this place on the rod.
    const mine = itemsFor(game, this.slot).filter((t) => p.owns(t.id)), on = mine.find((t) => t.id === this.item) ?? current(game, this.slot) ?? mine[0], cat = on ? categoryOf(on) : categories.find((c) => c.types.some((t) => (SLOTS.find((s) => s.slot === this.slot)!.types as string[]).includes(t)))!, n = 9, bw = (W - SIDE - 76 - 4 * 8) / 5;
    this.panel(SIDE, TOP, W - SIDE - 28, H - TOP - 28);
    this.first = Math.min(this.first, Math.max(0, Math.floor((mine.length - 1) / n) * n));
    const shown = mine.slice(this.first, this.first + n);
    shown.forEach((t, i) => { const bx = SIDE + 24 + (i % 5) * (bw + 8), by = TOP + 18 + Math.floor(i / 5) * 86; this.press(bx, by, bw, 78, () => { this.item = t.id; }, t === on); this.pic('shop', t.id, bx + 8, by + 6, bw - 16, 66); if (inUse(game, t)) this.panel(bx + 7, by + 7, 10, 10, LEAF, 5); });
    const i = shown.length, bx = SIDE + 24 + (i % 5) * (bw + 8), by = TOP + 18 + Math.floor(i / 5) * 86;
    if (mine.length > n) this.button(`${this.first / n + 1} of ${Math.ceil(mine.length / n)}`, bx, by, bw, 78, () => { this.first = this.first + n < mine.length ? this.first + n : 0; }, false, false, 21); else this.button('Shop', bx, by, bw, 78, () => { this.page = 'shop'; this.category = cat; this.item = ''; this.first = 0; }, false, false, 21);
    const low = by + 92; if (busy) this.text('Reel in to change your tackle.', SIDE + 24, low + 20, 22, BRASS);
    if (on) this.about(on, low + (busy ? 24 : 0));
  }

  private today() {
    const { game } = this, p = game.progress, x = 40, w = 1060, n = p.profile.catch.length;
    this.pic('places', game.location.id, 28, TOP, SIDE - 52, 260, { fill: true, round: 14, dim: 0.85 }); const { g } = this; g.save(); g.shadowColor = '#000'; g.shadowBlur = 14; this.text(game.location.name, 56, TOP + 196, 68, INK, 600, 900); this.text(`Day ${p.profile.day}, ${game.env.clock()}, ${game.env.current.name.toLowerCase()}`, 56, TOP + 234, 25, INK); g.restore();
    let y = TOP + 318;
    this.text('Jobs for today', x, y, 34, INK, 600); y += 46;
    for (const j of p.jobs()) y = this.task(j.text, j.credits, j.xp, j.done / j.target, x, y, w);
    // When the fish bite: pressing an hour rests until then.
    const now = Math.floor(game.env.hour), a = biteForecast(game.location, game.env.today), b = biteForecast(game.location, game.env.today + 1), ahead = a.hours.map((v, h) => (h >= now ? v : b.hours[h])), most = Math.max(...ahead), no = game.whyNotWait, bw = w / 24;
    y += 12; this.text('When they bite', x, y, 34, INK, 600); this.text(no ? `${no} to rest until later.` : 'Press an hour to rest until then.', x + w, y, 23, DIM, 400, 600, 'right'); y += 20;
    ahead.forEach((v, h) => { const part = v / most, hot = !no && this.spots.length === this.hover, bh = 8 + part ** 1.6 * 112, bx = x + h * bw; if (hot) this.panel(bx, y, bw - 4, 122, RULE, 4); this.panel(bx, y + 122 - bh, bw - 4, bh, part > 0.88 ? BRASS : 'rgba(143,191,138,0.6)', 4); if (h === now) this.panel(bx, y + 126, bw - 4, 5, INK, 2); if (h % 3 === 0) this.text(`${h}:00`, bx, y + 158, 19, DIM); if (!no && h !== now) this.spots.push({ x: bx, y, w: bw - 4, h: 130, run: () => game.waitUntil(h) }); });
    y += 210;
    const l = legendOf(game.location.id, p.profile);
    if (l && (l.caught || l.clues.length)) { this.text(l.caught ? `You caught ${l.name}, ${kg(l.weight!)}` : l.name, x, y, 32, BRASS, 600, w); y = this.words([l.caught ? '' : `${l.species}. ${l.clues.join(' ')}`, l.next && !l.caught ? `${l.next}.` : ''].join(' ').trim(), x, y + 34, 23, DIM, w, 4); }
    const nx = SIDE + 24, nw = W - SIDE - 76; this.panel(SIDE, TOP, W - SIDE - 28, H - TOP - 28);
    this.text('Your net', nx, TOP + 54, 38, INK, 600); this.text(`${kg(p.catchWeight)} of ${p.net.capacity} kg`, nx + nw, TOP + 52, 24, DIM, 400, 260, 'right'); this.meter(nx, TOP + 72, nw, p.catchWeight / p.net.capacity);
    if (n) p.profile.catch.slice(-8).forEach((f, i) => { const fy = TOP + 100 + i * 62; this.pic('fish', f.speciesId, nx, fy, 100, 52); this.text(species.get(f.speciesId)?.name ?? '', nx + 116, fy + 34, 24, INK, 500, 180); this.text(kg(f.weight), nx + 390, fy + 34, 22, DIM, 400, 100, 'right'); this.coin(f.credits, nx + nw - 84, fy + 34, 22); });
    else this.words('Empty. Keep fish to sell them at the end of the day, or release them for more experience.', nx, TOP + 130, 23, DIM, nw, 4);
    if (n) { this.text('Worth', nx, H - 218, 26, DIM); this.coin(p.catchValue, nx + 84, H - 217, 34); }
    this.button(n ? 'Sell the catch and sleep' : 'Sleep until dawn', nx, H - 188, nw, 62, () => { const r = p.endDay(); game.env.wake(p.profile.day); if (r.credits) game.audio.coin(); return r.fish ? `Sold for ${r.credits.toLocaleString('en')} credits. It is dawn.` : 'It is dawn.'; }, false, n > 0);
    this.button('Rest until dark', nx, H - 116, nw, 62, game.env.dusk !== null ? () => { game.env.waitForDark(); return `Press the ${game.xr.rodHand} stick for your headlamp.`; } : null);
  }

  /** Something to do, how far it is, and what one gets for it. Returns where the next one goes. */
  private task(name: string, credits: number, xp: number, part: number, x: number, y: number, w: number) {
    if (w < 700) {
      this.text(name, x, y, 23, INK, 500, w); this.meter(x, y + 14, w, part); const s = this.coin(credits, x, y + 48, 21, BRASS); this.text(`and ${xp.toLocaleString('en')} XP`, x + s + 8, y + 48, 21, BRASS);
      return y + 94;
    }
    this.text(name, x, y, 26, part >= 1 ? DIM : INK, 500, w - 300);
    if (part >= 1) this.text('Done', x + w, y, 24, LEAF, 500, 200, 'right');
    else { const s = this.text(`and ${xp.toLocaleString('en')} XP`, x + w, y, 24, BRASS, 400, 200, 'right'); this.g.font = '600 24px Barlow'; this.coin(credits, x + w - s - 36 - this.g.measureText(credits.toLocaleString('en')).width, y, 24, BRASS); }
    this.meter(x, y + 15, w, part, part >= 1 ? LEAF : BRASS);
    return y + 62;
  }

  private contests() {
    const { game } = this, p = game.progress, c = game.contest, x = 28, w = SIDE - 52, nth = ['', '1st', '2nd', '3rd'];
    if (c) {
      this.panel(x, TOP, w, H - TOP - 28); this.text(c.def.name, x + 32, TOP + 66, 46, INK, 600, 700); this.text(c.overtime ? 'Last fish' : `${c.clock} left`, x + w - 32, TOP + 64, 40, BRASS, 600, 300, 'right'); this.text(ruleText(c.def), x + 32, TOP + 108, 25, DIM, 400, w - 64);
      c.table.slice(0, 10).forEach((e, i) => { const y = TOP + 142 + i * 58; if (e.you) this.panel(x + 24, y, w - 48, 52, 'rgba(220,179,92,0.22)', 8); this.text(String(i + 1), x + 44, y + 36, 27, DIM); this.text(e.name, x + 100, y + 36, 27, INK, e.you ? 600 : 400, 500); this.text(e.fish ? scoreText(c.def, e.score) : '-', x + w - 44, y + 36, 27, INK, 500, 240, 'right'); });
      this.button('Give up', x + 32, H - 108, 220, 56, () => { game.quitContest(); });
    } else contestsFor(game.location, p.profile.day).forEach((d, i) => {
      const h = 284, y = TOP + i * (h + 14), why = p.whyNotEnter(d), place = p.profile.contests[d.id];
      this.panel(x, y, w, h); this.text(d.name, x + 32, y + 60, 44, INK, 600, 760); this.text(`${d.minutes} min`, x + w - 32, y + 58, 28, INK, 600, 200, 'right');
      this.words(`${ruleText(d)}. You meet ${d.rivals} others${d.pace > 1 ? ', and they are very good' : d.pace > 0.5 ? ' who know the water' : ''}.`, x + 32, y + 102, 25, DIM, w - 64, 2);
      d.prizes.forEach((n, k) => { this.text(nth[k + 1], x + 32 + k * 200, y + 174, 22, DIM); this.coin(n, x + 82 + k * 200, y + 175, 28); });
      if (place !== undefined) this.text(place ? `You came in at place ${place} today` : 'You did not finish today', x + 32, y + 244, 26, LEAF, 600);
      else { this.button(d.fee ? `Enter for ${d.fee} credits` : 'Enter, no fee', x + 32, y + 206, 340, 58, why ? null : () => { const no = game.enterContest(d); if (!no) this.open(false); return no; }, false, true); if (why) this.text(why, x + 396, y + 243, 24, BRASS); }
    });
    const nx = SIDE + 24, nw = W - SIDE - 76; this.panel(SIDE, TOP, W - SIDE - 28, H - TOP - 28);
    this.text('Your medals', nx, TOP + 54, 34, INK, 600); (['#ffd36b', '#c3ccd0', '#c07f4c']).forEach((color, i) => { this.panel(nx + i * 120, TOP + 80, 34, 34, color, 17); this.text(String(p.profile.medals[i]), nx + 46 + i * 120, TOP + 107, 30, INK, 600, 60); });
    let y = TOP + 184; this.text(`Goals, ${p.profile.goals.length} of ${GOALS.length}`, nx, y, 34, INK, 600); y += 48;
    const seen = new Set<string>();
    for (const q of GOALS) { const s = q.id.replace(/-\d+$/, ''); if (p.profile.goals.includes(q.id) || seen.has(s) || y > H - 60) continue; seen.add(s); y = this.task(q.text, q.credits, q.xp, q.value(p.profile) / q.target, nx, y, nw); }
  }

  private journal() {
    const { game } = this, p = game.progress.profile, local = game.location.fish.map((f) => species.get(f.species)!).filter(Boolean), list = this.everyFish ? [...species.values()].sort((a, b) => Number(!!p.records[b.id]) - Number(!!p.records[a.id])) : local, s = list.find((f) => f.id === this.fish) ?? list.find((f) => p.records[f.id]) ?? list[0];
    this.button(game.location.name, 28, TOP, 300, 54, () => { this.everyFish = false; this.first = 0; }, !this.everyFish, false, 23); this.button(`All fish, ${Object.keys(p.records).length} of ${species.size}`, 340, TOP, 300, 54, () => { this.everyFish = true; this.first = 0; }, this.everyFish, false, 23);
    this.shelf(list, 28, TOP + 68, 5, 4, 218, 176, (f, x, y) => { const r = p.records[f.id]; this.press(x, y, 218, 176, () => { this.fish = f.id; }, f === s); this.pic('fish', f.id, x + 16, y + 10, 186, 92, { outline: !r }); this.text(f.name, x + 14, y + 132, 22, r ? INK : DIM, 600, 196); this.text(r ? `Best ${kg(r.weight)}` : 'Not caught yet', x + 14, y + 160, 19, DIM, 400, 192); });
    const x = SIDE + 24, w = W - SIDE - 76, r = p.records[s.id], j = p.journal[s.id]; this.panel(SIDE, TOP, W - SIDE - 28, H - TOP - 28);
    this.pic('fish', s.id, x, TOP + 16, w, 230, { outline: !r }); let y = TOP + 296; this.text(s.name, x, y, 44, INK, 600, w); this.text(s.latin, x, y + 34, 23, DIM, 400, w); y += 86;
    if (r) { this.text(kg(r.weight), x, y, 42, INK, 600); this.text(`${Math.round(r.length * 100)} cm`, x + 190, y, 42, INK, 600); y += 38; }
    this.text(`Trophy ${kg(s.weight.trophy)}, record ${kg(s.weight.record)}`, x, y, 23, DIM, 400, w); y += 44;
    for (const q of notes(s, j)) { const known = !q.text.startsWith('?'); this.text(q.label, x, y, 22, DIM, 400, 100); y = this.words(known ? q.text : `Catch ${q.need - (j?.caught ?? 0)} more to find out`, x + 112, y, 22, known ? INK : FAINT, w - 112, 2) + 8; }
  }

  private comfort() {
    const { game } = this, { comfort } = game.xr, c = comfort.settings;
    const row = (i: number, title: string, note: string, choices: [string, boolean, Partial<typeof c>][]) => {
      const y = TOP + 12 + i * 112;
      this.text(title, 48, y + 40, 34, INK, 600, 800); this.text(note, 48, y + 76, 24, DIM, 400, 900);
      choices.forEach(([label, on, change], k) => this.button(label, 1100 + k * 312, y + 10, 300, 72, () => { comfort.set(change); if ('seated' in change) game.xr.arrive(); }, on));
    };
    row(0, 'Hold the rod in', 'The other hand winds the reel.', [['Left hand', c.rodHand === 'left', { rodHand: 'left' }], ['Right hand', c.rodHand === 'right', { rodHand: 'right' }]]);
    row(1, 'Turn', 'Steps are easier on the stomach.', [['In steps', !c.smoothTurn, { smoothTurn: false }], ['Smoothly', c.smoothTurn, { smoothTurn: true }]]);
    row(2, 'While the stick moves you', 'A darker edge helps against feeling sick.', [['Dark edge', c.vignette, { vignette: true }], ['Full view', !c.vignette, { vignette: false }]]);
    row(3, 'You are', 'Seated raises you to standing height.', [['Standing', !c.seated, { seated: false }], ['Seated', c.seated, { seated: true }]]);
    row(4, 'Depth picture', 'Shows your bait and the bottom, above the rod.', [['On the rod', c.gauge, { gauge: true }], ['Hidden', !c.gauge, { gauge: false }]]);
    row(5, 'Fishing guide', 'What the fish think, and a marker over the float.', [['On', c.guide, { guide: true, marker: true }], ['Off', !c.guide, { guide: false, marker: false }]]);
    this.button('Put me back in the middle', 48, 830, 460, 72, () => { game.xr.arrive(); return 'You are back at your place.'; });
    this.text(`${Math.round(game.fps)} frames a second. ${game.pacing}`, 48, 960, 25, DIM);
  }
}
