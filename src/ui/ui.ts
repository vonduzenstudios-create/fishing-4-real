import type { Game } from '../game';
import { locations, tackle } from '../content/registry';
import type { LocationDef } from '../content/types';
import { LEVELS } from '../progression/save';
import { terminalOf } from '../sim/rig';
import { CatchCard } from './catchCard';
import { bar, el, percent, swap } from './dom';
import { drawGauge, GAUGE_H, GAUGE_W } from './gauge';
import { drilling, kg, LOST } from './format';
import { FightPanel, GuidePanel } from './guide';
import { CastMeter } from './cast';
import { Loading } from './loading';
import { Marker } from './marker';
import { BoatPanel } from './boatPanel';
import { Menu } from './menu';
import { NewsDesk } from './news';
import { StandsPanel } from './stands';
import { ContestPanel } from './contest';
import type { Tab } from './pages/page';
import { tacklePic } from './pictures';
import { equip, takeRig } from './tackleList';

/** Keys that open a page of the menu, and close it again. */
const PAGES: Record<string, Tab> = { KeyM: 'map', KeyI: 'inventory', KeyP: 'shop', KeyJ: 'journal', KeyH: 'options' };

export class UI {
  readonly load = new Loading(); readonly menu: Menu;
  private hud = el('div', { class: 'hud', hidden: true }); private catch: CatchCard; private news: NewsDesk;
  private f = { place: el('strong'), sky: el('span'), job: el('div', { class: 'job' }), level: el('b'), xp: el('i'), purse: el('span', { class: 'cr' }), net: el('span'), out: el('b'), drag: el('b'), dragBar: el('i'), wear: el('small'), load: el('i'), dragMark: el('u'), speed: el('b'), speedBar: el('i'), lure: el('strong'), left: el('small'), picture: el('span', { class: 'on-line' }), rods: el('div', { class: 'rods' }), hint: el('div', { class: 'hint' }) };
  private cast: CastMeter; private stands: StandsPanel; private boat: BoatPanel; private contest: ContestPanel;
  private gauge = el('canvas', { class: 'gauge', hidden: true, role: 'img', 'aria-label': 'Depth of the bait and the bottom' });
  private marker: Marker; private guide: GuidePanel; private fight: FightPanel;
  vr = false;
  private loaded = false;

  constructor(private root: HTMLElement, private game: Game) {
    const { f } = this, { bus } = game;
    void this.load.show(locations.get(new URLSearchParams(location.search).get('at') ?? game.progress.profile.lastLocation) ?? [...locations.values()][0], 'On the way to');
    this.menu = new Menu(game, { play: (vr) => void this.play(vr), toast: (t) => this.toast(t, true), vr: () => this.vr, depart: (l) => void this.depart(l), shown: () => this.cover() });
    this.news = new NewsDesk(game, (item) => { this.open(true); this.menu.shop({ item }); });
    this.catch = new CatchCard(game); this.marker = new Marker(game); this.cast = new CastMeter(game); this.stands = new StandsPanel(game); this.boat = new BoatPanel(game); this.contest = new ContestPanel(game); this.guide = new GuidePanel(game); this.fight = new FightPanel(game);
    const meter = (label: string, value: HTMLElement, fill: HTMLElement) => el('div', { class: 'dial' }, el('span', {}, label), value, el('div', { class: 'track' }, fill));
    this.hud.append(el('div', { class: 'where' }, f.place, f.sky, f.job), el('div', { class: 'who' }, el('div', { class: 'level' }, f.level, el('div', { class: 'bar' }, f.xp)), f.purse, f.net),
      el('div', { class: 'dot' }), this.marker.root, this.cast.root, this.stands.root, this.boat.root, this.contest.root, f.hint, this.guide.root, this.fight.root,
      el('div', { class: 'tackle' }, this.gauge, el('div', { class: 'gear' }, f.picture, el('div', {}, f.lure, f.left), f.out), el('div', { class: 'meter' }, f.load, f.dragMark), el('div', { class: 'dials' }, meter('Reel', f.speed, f.speedBar), meter('Drag', f.drag, f.dragBar)), f.wear, f.rods));
    root.append(this.hud, this.catch.root, this.menu.root, this.news.cards, this.news.banner, this.news.line, this.load.root);
    // What the fish does cannot wait behind other news.
    bus.on('hooked', ({ quality }) => this.toast(quality > 0.6 ? 'Fish on!' : 'Fish on, but lightly hooked', true));
    bus.on('lost', ({ reason }) => this.toast(LOST[reason], true));
    bus.on('progress', () => { this.showSelf(); if (!this.menu.root.hidden) this.menu.render(); });
    game.desktop.onMenu = () => this.open(true);
    game.onDrawn = () => { if (!this.hud.hidden) this.marker.update(); };
    game.onHelp = () => this.page('options');
    game.renderer.xr.addEventListener('sessionstart', () => { this.root.hidden = true; });
    game.renderer.xr.addEventListener('sessionend', () => { this.root.hidden = false; this.open(true); });
    // In the capture phase, so that the key that opens a page is not also a key of the game.
    addEventListener('keydown', (e) => this.key(e), { capture: true });
    // The place can be heard as soon as the browser allows it.
    root.addEventListener('pointerdown', () => { if (this.loaded) this.sound(); });
    void navigator.xr?.isSessionSupported('immersive-vr').then((ok) => { this.vr = ok; if (ok && this.loaded) game.warmUp(); if (!this.menu.root.hidden) this.menu.render(); }).catch(() => {});
  }

  progress = (part: string, done: number) => this.load.report(part, done);
  ready() { this.loaded = true; if (this.vr) this.game.warmUp(); this.load.hide(); this.open(true); }
  fail(message: string) { this.load.report(message, 0); }

  open(on: boolean) {
    this.menu.root.hidden = !on; this.hud.hidden = on; this.root.classList.toggle('in-menu', on);
    this.game.playing = !on; this.game.desktop.enabled = !on; this.game.desktop.reset();
    if (on) { document.exitPointerLock(); this.menu.render(); } else this.menu.close();
    this.cover(); this.showSelf();
  }
  /** While a page hides the view, the game rests. */
  private cover() { this.game.covered = this.loaded && this.menu.covers; }
  /** A key for a page opens it, and closes it when it is open. */
  private page(tab: Tab) {
    if (!this.menu.root.hidden && this.menu.tab === tab) return void this.play(false);
    if (this.menu.root.hidden) { this.menu.tab = tab; this.open(true); } else this.menu.go(tab);
  }
  private sound() { const { game } = this, sp = game.location.spawn; void game.audio.start(game.location, game.riverPoints(sp.x, sp.z)); }
  private async play(vr: boolean) {
    this.sound();
    if (vr) { try { await this.game.enterVR(); return; } catch { this.toast('The headset did not start', true); return; } }
    this.open(false); void this.game.desktop.lock();
  }
  /** Another place is a new page of the browser. The photo of the place covers the change. */
  private async depart(to: LocationDef) {
    if (this.game.progress.profile.catch.length) this.game.progress.endDay();
    this.game.audio.mute(true);
    await Promise.race([Promise.all([this.load.show(to, 'On the way to'), new Promise((done) => setTimeout(done, 450))]), new Promise((done) => setTimeout(done, 2500))]);
    location.search = `?at=${to.id}`;
  }

  /** Keys that work while fishing, and those of the menu. */
  private key(e: KeyboardEvent) {
    const { game } = this, digit = /^Digit([1-4])$/.exec(e.code), open = !this.menu.root.hidden, typing = e.target instanceof HTMLInputElement && e.target.type !== 'range';
    if (!this.loaded || e.ctrlKey || e.metaKey || e.altKey || typing || this.root.hidden) return;
    if (PAGES[e.code] && !e.repeat && (open || game.desktop.enabled)) { e.stopPropagation(); return this.page(PAGES[e.code]); }
    if (open) {
      // Tab moves between the buttons of the menu, as everywhere else. Escape goes back to the water.
      if (e.code === 'Escape' && !e.repeat) void this.play(false);
      return;
    }
    if (!game.desktop.enabled) return;
    if (digit && !e.repeat) { const n = Number(digit[1]) - 1; if (n !== game.progress.profile.rig || game.progress.onIce) this.toast(takeRig(game, n) ?? `Rod ${n + 1}: ${game.session.terminal.name}`, true); this.showSelf(); }
    if (e.code === 'KeyB' && !e.repeat) { const { comfort } = game.xr, on = !comfort.settings.gauge; comfort.set({ gauge: on }); this.toast(on ? 'Depth picture on' : 'Depth picture off', true); }
    if (e.code === 'KeyT' && !e.repeat) { const { comfort } = game.xr, on = !comfort.settings.guide; comfort.set({ guide: on }); this.toast(on ? 'Fishing guide on' : 'Fishing guide off', true); }
    if (e.code !== 'BracketLeft' && e.code !== 'BracketRight') return;
    const t = terminalOf(game.progress.loadout);
    if (t.type !== 'floatRig' || t.rig === 'bottom') return this.toast('Only a float has a depth to set', true);
    const step = t.leader < 2 ? 0.1 : 0.25, depth = Math.round(Math.min(8, Math.max(0.2, t.leader + (e.code === 'BracketRight' ? step : -step))) * 100) / 100;
    this.toast(equip(game, { depth }) ?? `Bait ${depth.toFixed(1)} m below the float`, true);
  }
  private toast(text: string, now = false) { this.news.say(text, now); }

  /** What changes only now and then: the level, the money, the net, the next job, and the rods. */
  private showSelf() {
    const { game, f } = this, p = game.progress;
    if (!game.location || !game.session) return;
    const from = LEVELS[p.level - 1] ?? 0, to = LEVELS[p.level] ?? p.profile.xp, j = p.jobs().find((x) => x.done < x.target), n = p.profile.catch.length, amount = (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(1));
    f.level.textContent = `Level ${p.level}`; f.xp.style.width = percent((p.profile.xp - from) / Math.max(1, to - from)); f.purse.textContent = p.profile.credits.toLocaleString('en');
    f.net.textContent = n ? `Net ${kg(p.catchWeight)} of ${p.net.capacity} kg` : '';
    swap(f.job, ...(j ? [el('span', {}, j.text), bar(j.done / j.target), el('small', {}, `${amount(j.done)} of ${j.target}`)] : [])); f.job.hidden = !j;
    const term = tackle.get(p.loadout.terminal); f.picture.replaceChildren(...(term ? [tacklePic(term)] : []));
    f.rods.hidden = p.onIce;
    if (!p.onIce) f.rods.replaceChildren(...p.profile.rigs.map((r, i) => { const l = i === p.profile.rig ? p.loadout : r, t = l && tackle.get(l.terminal); return el('div', { class: i === p.profile.rig ? 'on' : '' }, el('kbd', {}, String(i + 1)), t ? tacklePic(t) : ''); }));
  }

  /** The depth picture. A float moves quickly, so this runs more often than the text. */
  drawDepth() {
    if (!this.hud.hidden) { this.fight.update(); this.cast.update(); this.stands.update(); this.boat.update(); this.contest.update(); }
    const { game, gauge: c } = this, on = !this.hud.hidden && !this.root.hidden && game.gauge.shown && game.xr.comfort.settings.gauge;
    c.hidden = !on;
    if (!on) return;
    const k = Math.min(devicePixelRatio, 2) * (c.clientWidth / GAUGE_W), w = Math.round(GAUGE_W * k), h = Math.round(GAUGE_H * k), g = c.getContext('2d')!;
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, GAUGE_W, GAUGE_H);
    drawGauge(g, game.gauge, game.session);
  }

  /** Text on the screen while fishing. */
  update() {
    if (this.hud.hidden) return;
    const { game, f } = this, s = game.session, t = s.tether, load = Math.min(t.tension / (t.line.strength * (1 - s.wear * 0.7)), 1), l = game.progress.loadout, bait = s.terminal.type === 'floatRig' && l.bait ? game.progress.left(l.bait) : Infinity, drag = t.dragForce / t.line.strength;
    const set = (e: HTMLElement, text: string) => { if (e.textContent !== text) e.textContent = text; };
    this.hud.classList.toggle('landed', s.phase === 'landed');
    set(f.place, game.location.name); set(f.sky, `${game.env.clock()}, ${game.env.current.name.toLowerCase()}`);
    set(f.lure, s.terminal.name); set(f.left, Number.isFinite(bait) ? `${bait} baits left` : '');
    set(f.out, s.phase === 'ready' ? (s.terminal.type === 'floatRig' && s.terminal.rig !== 'bottom' ? `${s.terminal.leader.toFixed(1)} m deep` : '') : `${t.lineOut.toFixed(1)} m${t.hole ? ' down' : ''}`);
    set(f.speed, `${Math.round(game.desktop.reelSpeed * 100)}%`); f.speedBar.style.width = percent(game.desktop.reelSpeed);
    set(f.drag, `${(t.dragForce / 9.81).toFixed(1)} kg`); f.dragBar.style.width = percent(t.dragForce / t.reel.maxDrag);
    set(f.wear, s.wear > 0.05 ? `Line worn ${Math.round(s.wear * 100)}%` : '');
    f.load.style.width = percent(load); f.load.style.background = load > 0.8 ? 'var(--alarm)' : load > 0.5 ? 'var(--brass)' : 'var(--leaf)';
    f.dragMark.style.left = percent(drag);
    this.guide.update();
    set(f.hint, this.hint(game.desktop.charge));
    f.hint.classList.toggle('low', !!s.ice); // On the ice, the hole is in the middle of the view.
  }

  /** What to do next. The basics stop after a few fish, the advice of the guide stays. In a fight the panel speaks. */
  private hint(charge: number | null) {
    const { game } = this, s = game.session, t = s.tether, { coach } = game, novice = game.progress.profile.caught < 5, float = s.terminal.type === 'floatRig', fix = game.xr.comfort.settings.guide ? coach.fix : '';
    if (s.ice && s.boring) return drilling(s.boring.depth, s.ice.def.thickness);
    if (s.biter) return 'Press the right button now to set the hook!';
    if (s.snag) return 'Stuck on the bottom. Tap the right button to jerk it free';
    if (s.phase === 'fight' || s.rests.some((r) => r.fish)) return '';
    if (s.phase === 'fishing' && coach.stage === 'nibble') return 'Nibbles. Get ready, and strike when it pulls';
    if (s.phase === 'fishing' && coach.stage === 'follow') return float ? 'A fish is coming for it. Leave it still' : 'A fish is following. Keep it moving the same way';
    if (s.ice) {
      if (game.progress.caughtHere) return fix;
      if (s.phase === 'ready') return game.desktop.stance.weight > 0.6 ? 'Click to drop the lure down the hole' : 'Walk up to a hole, or hold G to drill one';
      if (s.phase === 'fishing') return t.bail ? 'Let it sink to the bottom' : fix ? fix : float ? 'Wait, and watch the float' : 'Tap the right button to jig: lift, then let it flutter down';
      return '';
    }
    if (fix) return fix;
    if (!novice) return '';
    if (s.phase === 'ready') return charge === null ? 'Rings on the water are feeding fish. Aim at them, hold the left button, and let go to cast' : 'Let go when the ring lies where you want it. The gold end of the bar is a clean cast';
    if (s.phase === 'flying') return 'Hold the right button to brake it, and drop it short';
    if (s.phase === 'fishing' && !t.inWater) return 'That landed on the bank. Hold the left button to reel in, and try again';
    if (s.phase === 'fishing') return float ? (s.terminal.type === 'floatRig' && s.terminal.rig === 'bottom' ? 'Let it lie still. Press N to put the rod on its stand, and fish with another one' : game.desktop.zoom > 0.5 ? 'Strike when the float goes under' : 'Watch the float. Hold Z to look closer') : 'Hold the left button to reel in slowly. Fish follow a moving lure';
    return '';
  }
}
