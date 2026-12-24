import type { Game } from '../game';
import { locations, species, tackle } from '../content/registry';
import type { TackleDef } from '../content/types';
import { LEVELS } from '../progression/save';
import type { Loadout } from '../sim/types';
import { chooseQuality, qualityChoice, type Tier } from '../core/quality';
import { catchLines, kg } from './format';

type Attrs = Record<string, string | boolean | ((e: Event) => void)>;
/** Build an element. Text goes in as text, never as markup. */
function el<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs = {}, ...kids: (Node | string)[]) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (typeof v === 'function') e.addEventListener(k, v);
    else if (typeof v === 'boolean') e.toggleAttribute(k, v);
    else e.setAttribute(k, v);
  }
  e.append(...kids);
  return e;
}

const KEYS: [string, string][] = [
  ['W A S D', 'Walk and wade. Shift goes faster.'], ['Hold left button', 'Load the cast, let go to throw. Afterwards: reel in.'], ['Wheel', 'Reel speed'],
  ['Right button', 'Lift the rod. Do it when a fish bites, to set the hook.'], ['R / F', 'More or less drag'], ['Space', 'Land a tired fish'], ['E / Q', 'Keep or release'], ['Tab', 'Menu'],
];
const VR_KEYS: [string, string][] = [
  ['Rod hand trigger', 'Hold, swing the rod, and let go to cast.'], ['Free hand grip', 'Squeeze beside the reel and turn your hand to wind. The trigger winds for you.'],
  ['Lift the rod', 'Sets the hook'], ['A / B', 'Land and keep, or release'], ['X / Y', 'Less or more drag'], ['Sticks', 'Walk and turn. Press the left stick to leave.'],
];
const SLOTS: { slot: keyof Loadout; title: string; types: TackleDef['type'][] }[] = [
  { slot: 'terminal', title: 'Lures and floats', types: ['lure', 'floatRig'] }, { slot: 'rod', title: 'Rods', types: ['rod'] }, { slot: 'reel', title: 'Reels', types: ['reel'] }, { slot: 'line', title: 'Lines', types: ['line'] },
];

export class UI {
  private loading = el('div', { class: 'load' }); private bar = el('i'); private part = el('p');
  private menu = el('aside', { class: 'menu', hidden: true }); private hud = el('div', { class: 'hud', hidden: true }); private card = el('section', { class: 'catch', hidden: true });
  private tab: 'places' | 'tackle' | 'records' | 'help' = 'places';
  private toastEl = el('div', { class: 'toast', role: 'status' }); private toastTimer = 0;
  private f = { where: el('div', { class: 'where' }), out: el('span'), drag: el('span'), load: el('i'), dragMark: el('u'), speed: el('span'), lure: el('div'), hint: el('div', { class: 'hint' }), power: el('div', { class: 'power', hidden: true }), charge: el('i') };
  private vr = false;

  constructor(private root: HTMLElement, private game: Game) {
    this.loading.append(el('h1', {}, 'Fishing 4 Real'), el('div', { class: 'bar' }, this.bar), this.part);
    const f = this.f;
    f.power.append(el('div', { class: 'meter' }, f.charge));
    this.hud.append(f.where, el('div', { class: 'dot' }), f.power, f.hint, this.toastEl,
      el('div', { class: 'tackle' }, f.lure, el('div', { class: 'line' }, f.out, f.speed), el('div', { class: 'meter' }, f.load, f.dragMark), f.drag));
    root.append(this.hud, this.card, this.menu, this.loading);
    const { bus } = game;
    bus.on('message', ({ text }) => this.toast(text));
    bus.on('strike', () => this.toast(game.session.terminal.type === 'floatRig' ? 'It has the bait!' : 'A fish has it!'));
    bus.on('hooked', ({ quality }) => this.toast(quality > 0.6 ? 'Fish on' : 'Fish on, but lightly hooked'));
    bus.on('lost', ({ reason }) => this.toast(reason === 'line' ? 'The line broke. Loosen the drag.' : reason === 'rod' ? 'The rod broke' : reason === 'teeth' ? 'It bit through the line' : 'It threw the hook. Keep the line tight.'));
    bus.on('landed', (r) => this.showCatch(r));
    const done = () => { this.card.hidden = true; };
    bus.on('kept', done); bus.on('released', done);
    bus.on('progress', () => { if (!this.menu.hidden) this.render(); });
    game.desktop.onMenu = () => this.open(this.menu.hidden === true);
    game.xr.onMenu = () => void game.renderer.xr.getSession()?.end();
    game.onHelp = () => { this.tab = 'help'; this.open(true); };
    game.renderer.xr.addEventListener('sessionstart', () => { this.root.hidden = true; });
    game.renderer.xr.addEventListener('sessionend', () => { this.root.hidden = false; this.open(true); });
    void navigator.xr?.isSessionSupported('immersive-vr').then((ok) => { this.vr = ok; this.render(); }).catch(() => {});
  }

  progress = (part: string, done: number) => { this.part.textContent = part; this.bar.style.width = `${done * 100}%`; };
  ready() { this.loading.classList.add('gone'); this.open(true); }
  fail(message: string) { this.part.textContent = message; }

  open(on: boolean) {
    this.menu.hidden = !on; this.hud.hidden = on;
    this.game.playing = !on; this.game.desktop.enabled = !on; this.game.desktop.reset();
    if (on) { document.exitPointerLock(); this.render(); }
  }
  private async play(vr: boolean) {
    const { game } = this, sp = game.location.spawn;
    void game.audio.start(game.location, game.riverPoints(sp.x, sp.z));
    if (vr) { try { await game.enterVR(); return; } catch { this.toast('The headset did not start'); return; } }
    this.open(false); void game.desktop.lock();
  }
  private toast(text: string) { this.toastEl.textContent = text; this.toastEl.classList.add('on'); clearTimeout(this.toastTimer); this.toastTimer = window.setTimeout(() => this.toastEl.classList.remove('on'), 2600); }

  private showCatch(r: Parameters<typeof catchLines>[0]) {
    const s = species.get(r.speciesId)!, l = catchLines(r);
    this.card.replaceChildren(el('h2', {}, s.name), el('em', {}, s.latin), ...(l.tier ? [el('div', { class: 'tier' }, l.tier)] : []),
      el('div', { class: 'size' }, el('span', {}, l.weight), el('span', {}, l.length)), el('p', {}, l.reward), el('div', {}, 'E  keep it      Q  release it'));
    this.card.hidden = false;
  }

  private render() {
    const { game } = this, p = game.progress, tabs: [typeof this.tab, string][] = [['places', 'Places'], ['tackle', 'Tackle'], ['records', 'Records'], ['help', 'Options']];
    const body = el('div', { class: 'body' });
    if (this.tab === 'places') for (const l of [...locations.values()].sort((a, b) => a.order - b.order)) {
      const locked = p.level < l.unlockLevel, here = l.id === game.location?.id;
      body.append(el('button', { class: 'place', 'aria-pressed': String(here), disabled: locked, click: () => { if (!here) { location.search = `?at=${l.id}`; } } },
        el('h3', {}, l.name), el('p', {}, locked ? `${l.region}. Opens at level ${l.unlockLevel}.` : `${l.region}. ${l.blurb}`)));
    }
    if (this.tab === 'tackle') for (const g of SLOTS) {
      body.append(el('h2', { class: 'group' }, g.title));
      for (const t of [...tackle.values()].filter((x) => g.types.includes(x.type)).sort((a, b) => a.price - b.price)) {
        const own = p.owns(t.id), on = p.profile.loadout[g.slot] === t.id, locked = p.level < t.unlockLevel;
        body.append(el('div', { class: 'item' }, el('strong', {}, t.name), el('button', {
          disabled: on || (!own && (locked || p.profile.credits < t.price)),
          click: () => { if (!own) { const e = p.buy(t.id); if (e) return this.toast(e); } if (!game.equip({ ...p.profile.loadout, [g.slot]: t.id })) this.toast('Reel in first'); this.render(); },
        }, on ? 'In use' : own ? 'Use' : locked ? `Level ${t.unlockLevel}` : `${t.price} cr`), el('p', {}, t.blurb)));
      }
    }
    if (this.tab === 'records') {
      const rec = Object.values(p.profile.records);
      if (!rec.length) body.append(el('p', {}, 'No fish yet. Your best catch of every species will be listed here.'));
      for (const r of rec) body.append(el('div', { class: 'item' }, el('strong', {}, species.get(r.speciesId)?.name ?? r.speciesId), el('span', {}, kg(r.weight)), el('p', {}, `${Math.round(r.length * 100)} cm, ${locations.get(r.locationId)?.name ?? ''}`)));
    }
    if (this.tab === 'help') body.append(el('h2', { class: 'group' }, 'Picture'), el('div', { class: 'row', role: 'group', 'aria-label': 'Picture quality' }, ...(['auto', 'low', 'medium', 'high'] as (Tier | 'auto')[]).map((c) =>
      el('button', { class: 'pick', 'aria-pressed': String(qualityChoice() === c), click: () => { chooseQuality(c); location.reload(); } }, c === 'auto' ? `Auto (${game.q.name})` : c[0].toUpperCase() + c.slice(1)))));
    if (this.tab === 'help') body.append(el('h2', { class: 'group' }, 'Mouse speed'), el('input', { type: 'range', min: '0.3', max: '2.5', step: '0.1', value: String(game.desktop.mouse), 'aria-label': 'Mouse speed',
      input: (e) => { game.desktop.mouse = Number((e.target as HTMLInputElement).value); localStorage.setItem('f4r.mouse', String(game.desktop.mouse)); } }));
    if (this.tab === 'help') for (const [t, k] of [['Mouse and keyboard', KEYS], ['Headset', VR_KEYS]] as const) body.append(el('h2', { class: 'group' }, t), el('dl', { class: 'keys' }, ...k.flatMap(([a, b]) => [el('dt', {}, a), el('dd', {}, b)])));
    this.menu.replaceChildren(
      el('h1', {}, 'Fishing 4 Real'),
      el('div', { class: 'purse' }, el('span', {}, 'Level ', el('b', {}, String(p.level))), el('span', {}, el('b', {}, `${p.profile.xp}`), ` / ${LEVELS[p.level] ?? '-'} XP`), el('span', {}, el('b', {}, String(p.profile.credits)), ' credits')),
      el('nav', { role: 'tablist' }, ...tabs.map(([id, name]) => el('button', { role: 'tab', 'aria-selected': String(this.tab === id), click: () => { this.tab = id; this.render(); } }, name))),
      body,
      el('div', { class: 'row' }, el('button', { class: 'main', click: () => void this.play(false) }, 'Go fishing'), ...(this.vr ? [el('button', { click: () => void this.play(true) }, 'Enter VR')] : [])),
      el('p', { class: 'credit' }, 'Contains modified Copernicus Sentinel data. Elevation: Tilezen terrain tiles.'));
  }

  /** Text on the screen while fishing. */
  update() {
    if (this.hud.hidden) return;
    const { game, f } = this, s = game.session, t = s.tether, load = Math.min(t.tension / (t.line.strength * (1 - s.wear * 0.7)), 1);
    f.where.textContent = `${game.location.name}   ${game.env.clock()}   ${game.env.current.name}`;
    f.lure.textContent = s.terminal.name;
    f.out.textContent = s.phase === 'ready' ? '' : `${t.lineOut.toFixed(1)} m out`;
    f.speed.textContent = `reel ${Math.round(game.desktop.reelSpeed * 100)}%`;
    f.drag.textContent = `Drag ${(t.dragForce / 9.81).toFixed(1)} kg${s.wear > 0.05 ? `   line wear ${Math.round(s.wear * 100)}%` : ''}`;
    f.load.style.width = `${load * 100}%`; f.load.style.background = load > 0.8 ? 'var(--alarm)' : load > 0.5 ? 'var(--brass)' : 'var(--leaf)';
    f.dragMark.style.left = `${Math.min(100, (t.dragForce / t.line.strength) * 100)}%`;
    const c = game.desktop.charge; f.power.hidden = c === null; f.charge.style.width = `${(c ?? 0) * 100}%`;
f.hint.textContent = this.hint(c);
  }

  /** What to do next. The basics stop after a few fish, the calls that matter stay. */
  private hint(charge: number | null) {
    const { game } = this, s = game.session, t = s.tether, novice = game.progress.profile.caught < 3, float = s.terminal.type === 'floatRig';
    if (s.biter) return 'Hold the right button now to set the hook!';
    if (s.phase === 'fight') {
      if (s.canLand(game.camera.getWorldPosition(t.base.clone()))) return 'Press Space to land it';
      if (t.tension > t.line.strength * 0.8) return 'Too much pull. Let go of the left button, or press F to loosen the drag';
      return novice ? (t.slip > 0.1 ? 'It is running. Let it take line' : 'Hold the left button to reel it in, and keep the right button down to hold the rod up') : '';
    }
    if (!novice) return '';
    if (s.phase === 'ready') return charge === null ? 'Look at the water, hold the left button to load a cast, then let go' : 'Let go to cast';
    if (s.phase === 'fishing' && !t.inWater) return 'That landed on the bank. Hold the left button to reel in, and try again';
    if (s.phase === 'fishing') return float ? 'Wait, and watch the float' : 'Hold the left button to reel in slowly. Fish follow a moving lure';
    return '';
  }
}
