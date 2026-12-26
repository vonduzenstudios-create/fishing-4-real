import { chooseQuality, qualityChoice, type Tier } from '../../core/quality';
import { choice, el, swap } from '../dom';
import type { Host, Page } from './page';

const KEYS: [string, string][] = [
  ['W A S D', 'Walk and wade. Shift goes faster.'], ['Left button', 'Hold to load the cast, let go to throw. Afterwards: reel in.'], ['Wheel', 'Reel speed'],
  ['Right button', 'Lift the rod. Do it when a fish bites, to set the hook.'], ['R  F', 'More or less drag'], ['Space', 'Land a tired fish'], ['E  Q', 'Keep or release'],
  ['1 to 4', 'Take another of your rods'], ['N', 'Put a rod with a float or bottom rig on its stand and take the next one. Near a stand: take that rod. An alarm calls you when a fish bites.'], ['V', 'Throw groundbait to your bait, or to where you look'], ['[  ]', 'Set the bait shallower or deeper below the float, also while it is out'], ['Z', 'Hold to look closely at your float, lure or fish. The middle button does the same.'], ['T', 'Fishing guide on or off'], ['B', 'Depth picture on or off'], ['L', 'Headlamp on or off'],
];
const MENU: [string, string][] = [['Tab', 'Open the menu'], ['Esc', 'Back to the water'], ['M', 'World map'], ['I', 'Inventory'], ['P', 'Shop'], ['J', 'Journal'], ['H', 'This page']];
const VR_KEYS: [string, string][] = [
  ['Rod hand trigger', 'Hold, swing the rod, and let go to cast.'], ['Free hand grip', 'Squeeze beside the reel and turn your hand to wind. The trigger winds for you.'],
  ['Lift the rod', 'Sets the hook'], ['A  B', 'Land and keep, or release'], ['X  Y', 'Less or more drag'], ['A  B', 'With no fish on: put the rod on its stand or take it, and throw groundbait'], ['Sticks', 'Walk and turn. Press the left stick for the menu, and the right one for the headlamp.'],
];
const ICE_KEYS: [string, string][] = [
  ['Left button', 'Drop the lure down the hole. Afterwards: reel in.'], ['Right button', 'Tap to jig. Hold it to strike.'], ['X', 'Give line'], ['G', 'Hold to drill a hole'], ['C', 'Kneel and look into the hole'],
  ['Headset', 'The rod hand trigger drops the lure, and gives line while you hold it. Hold B to drill when no line is out.'],
];

export class OptionsPage implements Page {
  readonly root = el('section', { class: 'options', 'aria-label': 'Options' });
  constructor(private host: Host) {}
  render() {
    const { game } = this.host, { comfort } = game.xr, range = (label: string, value: number, min: number, max: number, set: (v: number) => void) => el('label', { class: 'range' }, el('span', {}, label), el('input', { type: 'range', min: String(min), max: String(max), step: '0.05', value: String(value), 'data-key': label, input: (e) => set(Number((e.target as HTMLInputElement).value)) }));
    const list = (title: string, keys: [string, string][]) => el('section', {}, el('h2', {}, title), el('dl', { class: 'keys' }, ...keys.flatMap(([a, b]) => [el('dt', {}, ...a.split('  ').map((k) => el('kbd', {}, k))), el('dd', {}, b)])));
    const lists: [string, [string, string][]][] = [['Mouse and keyboard', KEYS], ['In the menu', MENU], ['On the ice', ICE_KEYS], ['In a headset', VR_KEYS]];
    if (game.session.ice) lists.unshift(...lists.splice(2, 1));
    swap(this.root, el('div', { class: 'settings', 'data-scroll': 'settings' },
      el('section', {}, el('h2', {}, 'Picture'), choice<Tier | 'auto'>('Picture quality', (['auto', 'low', 'medium', 'high'] as const).map((c) => [c, c === 'auto' ? `Auto (${game.q.name})` : c.replace(/^./, (x) => x.toUpperCase())]), qualityChoice(), (c) => { chooseQuality(c); location.reload(); }), el('p', { class: 'note' }, 'Choose a lower one if the game does not run smoothly. The page loads again.')),
      el('section', {}, el('h2', {}, 'Help on the water'), el('div', { class: 'switches' }, ...([['guide', 'Fishing guide'], ['marker', 'Marker over the float'], ['gauge', 'Depth picture']] as const).map(([k, name]) => el('button', { role: 'switch', 'data-key': `help-${k}`, 'aria-checked': String(comfort.settings[k]), click: () => { comfort.set({ [k]: !comfort.settings[k] }); this.render(); } }, name)))),
      el('section', {}, el('h2', {}, 'Mouse and sound'), range('Mouse speed', game.desktop.mouse, 0.3, 2.5, (v) => { game.desktop.mouse = v; localStorage.setItem('f4r.mouse', String(v)); }), range('Volume', game.audio.volume, 0, 1, (v) => game.audio.loudness(v))),
      el('p', { class: 'credit' }, 'Contains modified Copernicus Sentinel data. Elevation: Tilezen terrain tiles. World map: NASA Blue Marble and Natural Earth.')),
    el('div', { class: 'manual', 'data-scroll': 'manual' }, ...lists.map(([t, k]) => list(t, k))));
  }
}
