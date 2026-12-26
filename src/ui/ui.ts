import type { Game } from '../game';
import { species } from '../content/registry';
import { terminalOf } from '../sim/rig';
import type { CatchRecord } from '../sim/types';
import { bar, el } from './dom';
import { drawGauge, GAUGE_H, GAUGE_W } from './gauge';
import { catchLines, drilling, kg, LOST, rank } from './format';
import { FightPanel, GuidePanel } from './guide';
import { CastMeter } from './cast';
import { Marker } from './marker';
import { StandsPanel } from './stands';
import { ContestPanel } from './contest';
import { Menu } from './menu';
import { equip, takeRig } from './tackleList';

export class UI {
  private loading = el('div', { class: 'load' }); private bar = el('i'); private part = el('p');
  private menu: Menu; private hud = el('div', { class: 'hud', hidden: true }); private card = el('section', { class: 'catch', hidden: true });
  private toastEl = el('div', { class: 'toast', role: 'status' }); private queue: string[] = []; private toastTimer = 0;
  private f = { where: el('span'), job: el('small'), out: el('span'), drag: el('span'), load: el('i'), dragMark: el('u'), speed: el('span'), lure: el('div'), hint: el('div', { class: 'hint' }) };
  private cast: CastMeter; private stands: StandsPanel; private contest: ContestPanel;
  private gauge = el('canvas', { class: 'gauge', hidden: true, role: 'img', 'aria-label': 'Depth of the bait and the bottom' });
  private marker: Marker; private guide: GuidePanel; private fight: FightPanel;
  /** Heaviest catch of the species on the hook before this one. */
  private before = 0;
  vr = false;
  private loaded = false;

  constructor(private root: HTMLElement, private game: Game) {
    this.loading.append(el('h1', {}, 'Fishing 4 Real'), el('div', { class: 'bar' }, this.bar), this.part);
    const f = this.f;
    this.menu = new Menu(game, { play: (vr) => void this.play(vr), toast: (t) => this.toast(t), vr: () => this.vr });
    this.marker = new Marker(game); this.cast = new CastMeter(game); this.stands = new StandsPanel(game); this.contest = new ContestPanel(game); this.guide = new GuidePanel(game); this.fight = new FightPanel(game);
    this.hud.append(el('div', { class: 'where' }, f.where, f.job), el('div', { class: 'dot' }), this.marker.root, this.cast.root, this.stands.root, this.contest.root, f.hint, this.guide.root, this.fight.root,
      el('div', { class: 'tackle' }, this.gauge, f.lure, el('div', { class: 'line' }, f.out, f.speed), el('div', { class: 'meter' }, f.load, f.dragMark), f.drag));
    root.append(this.hud, this.card, this.menu.root, this.toastEl, this.loading);
    const { bus } = game;
    bus.on('message', ({ text }) => this.toast(text));
    // What the fish does cannot wait behind other news.
    bus.on('hooked', ({ speciesId, quality }) => { this.before = game.progress.profile.records[speciesId]?.weight ?? 0; this.toast(quality > 0.6 ? 'Fish on!' : 'Fish on, but lightly hooked', true); });
    bus.on('lost', ({ reason }) => this.toast(LOST[reason], true));
    bus.on('landed', (r) => this.showCatch(r));
    const done = () => { this.card.hidden = true; };
    bus.on('kept', done); bus.on('released', done);
    bus.on('progress', () => { this.showJob(); if (!this.menu.root.hidden) this.menu.render(); });
    game.desktop.onMenu = () => this.open(this.menu.root.hidden === true);
    game.onDrawn = () => { if (!this.hud.hidden) this.marker.update(); };
    game.onHelp = () => { this.menu.tab = 'help'; this.open(true); };
    game.renderer.xr.addEventListener('sessionstart', () => { this.root.hidden = true; });
    game.renderer.xr.addEventListener('sessionend', () => { this.root.hidden = false; this.open(true); });
    addEventListener('keydown', (e) => this.key(e));
    void navigator.xr?.isSessionSupported('immersive-vr').then((ok) => { this.vr = ok; if (ok && this.loaded) game.warmUp(); if (!this.menu.root.hidden) this.menu.render(); }).catch(() => {});
  }

  progress = (part: string, done: number) => { this.part.textContent = part; this.bar.style.width = `${done * 100}%`; };
  ready() { this.loaded = true; if (this.vr) this.game.warmUp(); this.loading.classList.add('gone'); this.open(true); }
  fail(message: string) { this.part.textContent = message; }

  open(on: boolean) {
    this.menu.root.hidden = !on; this.hud.hidden = on;
    this.game.playing = !on; this.game.desktop.enabled = !on; this.game.desktop.reset();
    if (on) { document.exitPointerLock(); this.menu.render(); }
  }
  private async play(vr: boolean) {
    const { game } = this, sp = game.location.spawn;
    void game.audio.start(game.location, game.riverPoints(sp.x, sp.z));
    if (vr) { try { await game.enterVR(); return; } catch { this.toast('The headset did not start'); return; } }
    this.showJob(); this.open(false); void game.desktop.lock();
  }
  /** Change rods and the depth of the float without opening the menu. */
  private key(e: KeyboardEvent) {
    const { game } = this, digit = /^Digit([1-4])$/.exec(e.code);
    if (!game.desktop.enabled || e.ctrlKey || e.metaKey || e.altKey) return;
    if (digit && !e.repeat) { const n = Number(digit[1]) - 1; if (n !== game.progress.profile.rig || game.progress.onIce) this.toast(takeRig(game, n) ?? `Rod ${n + 1}: ${game.session.terminal.name}`, true); }
    if (e.code === 'KeyB' && !e.repeat) { const { comfort } = game.xr, on = !comfort.settings.gauge; comfort.set({ gauge: on }); this.toast(on ? 'Depth picture on' : 'Depth picture off', true); }
    if (e.code === 'KeyT' && !e.repeat) { const { comfort } = game.xr, on = !comfort.settings.guide; comfort.set({ guide: on }); this.toast(on ? 'Fishing guide on' : 'Fishing guide off', true); }
    if (e.code !== 'BracketLeft' && e.code !== 'BracketRight') return;
    const t = terminalOf(game.progress.loadout);
    if (t.type !== 'floatRig' || t.rig === 'bottom') return this.toast('Only a float has a depth to set', true);
    const step = t.leader < 2 ? 0.1 : 0.25, depth = Math.round(Math.min(8, Math.max(0.2, t.leader + (e.code === 'BracketRight' ? step : -step))) * 100) / 100;
    this.toast(equip(game, { depth }) ?? `Bait ${depth.toFixed(1)} m below the float`, true);
  }

  /** News waits in a line, so that several at once can all be read. */
  private toast(text: string, now = false) {
    if (now) { clearTimeout(this.toastTimer); this.toastTimer = 0; this.queue.unshift(text); } else if (this.queue.length < 5) this.queue.push(text);
    if (!this.toastTimer) this.nextToast();
  }
  private nextToast() {
    const text = this.queue.shift();
    this.toastEl.classList.toggle('on', text !== undefined);
    if (text === undefined) { this.toastTimer = 0; return; }
    this.toastEl.textContent = text;
    this.toastTimer = window.setTimeout(() => this.nextToast(), this.queue.length ? 1900 : 2600);
  }

  private showCatch(r: CatchRecord) {
    const s = species.get(r.speciesId)!, l = catchLines(r), p = this.game.progress, why = p.whyNotKeep(r);
    const news = !this.before ? 'New species' : r.weight > this.before ? `Personal best, ${kg(r.weight - this.before)} more` : '', at = rank(s.weight, r.weight), trophy = rank(s.weight, s.weight.trophy), scale = el('div', { class: 'scale' }, el('i'), el('u'));
    (scale.firstChild as HTMLElement).style.width = `${at * 100}%`; (scale.lastChild as HTMLElement).style.left = `${trophy * 100}%`;
    this.card.replaceChildren(el('h2', {}, r.legend ?? s.name), el('em', {}, r.legend ? s.name : s.latin), el('div', { class: 'tier' }, ...[r.legend ? 'Legend' : l.tier, news].filter(Boolean).map((x) => el('span', {}, x))),
      el('div', { class: 'size' }, el('span', {}, l.weight), el('span', {}, l.length)), scale, el('small', { class: 'to-trophy' }, r.weight >= s.weight.trophy ? `Record ${kg(s.weight.record)}` : `Trophy from ${kg(s.weight.trophy)}`), el('p', {}, `+${r.xp} XP`),
      el('dl', { class: 'keys' }, el('dt', {}, 'E'), el('dd', {}, why ? `${why}.` : `Keep it. ${r.credits} credits when you sell it.`), el('dt', {}, 'Q'), el('dd', {}, `Release it. +${10 + Math.round(r.xp * 0.25)} XP.`)),
      ...(why ? [] : [bar((p.catchWeight + r.weight) / p.net.capacity), el('small', {}, `Net ${kg(p.catchWeight)} of ${p.net.capacity} kg`)]));
    this.card.hidden = false;
  }

  /** The next of today's jobs, so that there is always something to fish for. */
  private showJob() {
    const p = this.game.progress, j = this.game.location && p.jobs().find((x) => x.done < x.target);
    this.f.job.textContent = j ? `Job: ${j.text}${j.target > 1 ? ` (${Number.isInteger(j.done) ? j.done : j.done.toFixed(1)} of ${j.target})` : ''}, ${j.credits} credits` : '';
  }

  /** The depth picture. A float moves quickly, so this runs more often than the text. */
  drawDepth() {
    if (!this.hud.hidden) { this.fight.update(); this.cast.update(); this.stands.update(); this.contest.update(); }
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
    const { game, f } = this, s = game.session, t = s.tether, load = Math.min(t.tension / (t.line.strength * (1 - s.wear * 0.7)), 1), l = game.progress.loadout, bait = s.terminal.type === 'floatRig' && l.bait ? game.progress.left(l.bait) : Infinity;
    this.hud.classList.toggle('landed', s.phase === 'landed');
    f.where.textContent = `${game.location.name}   ${game.env.clock()}   ${game.env.current.name}`;
    f.lure.textContent = `${s.terminal.name}${Number.isFinite(bait) ? `, ${bait} left` : ''}`;
    f.out.textContent = s.phase === 'ready' ? (s.terminal.type === 'floatRig' && s.terminal.rig !== 'bottom' ? `${s.terminal.leader.toFixed(1)} m deep` : '') : `${t.lineOut.toFixed(1)} m ${t.hole ? 'down' : 'out'}`;
    f.speed.textContent = `reel ${Math.round(game.desktop.reelSpeed * 100)}%`;
    f.drag.textContent = `Drag ${(t.dragForce / 9.81).toFixed(1)} kg${s.wear > 0.05 ? `   line wear ${Math.round(s.wear * 100)}%` : ''}`;
    f.load.style.width = `${load * 100}%`; f.load.style.background = load > 0.8 ? 'var(--alarm)' : load > 0.5 ? 'var(--brass)' : 'var(--leaf)';
    f.dragMark.style.left = `${Math.min(100, (t.dragForce / t.line.strength) * 100)}%`;
    this.guide.update();
    f.hint.textContent = this.hint(game.desktop.charge);
    f.hint.classList.toggle('low', !!s.ice); // On the ice, the hole is in the middle of the view.
  }

  /** What to do next. The basics stop after a few fish, the advice of the guide stays. In a fight the panel speaks. */
  private hint(charge: number | null) {
    const { game } = this, s = game.session, t = s.tether, { coach } = game, novice = game.progress.profile.caught < 5, float = s.terminal.type === 'floatRig', fix = game.xr.comfort.settings.guide ? coach.fix : '';
    if (s.ice && s.boring) return drilling(s.boring.depth, s.ice.def.thickness);
    if (s.snag) return 'Stuck on the bottom. Tap the right button to jerk it free';
    if (s.biter) return 'Press the right button now to set the hook!';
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
