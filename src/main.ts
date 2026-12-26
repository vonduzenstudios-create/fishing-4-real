import '@fontsource/barlow/400.css';
import '@fontsource/barlow/500.css';
import '@fontsource/barlow/600.css';
import '@fontsource/barlow/400-italic.css';
import '@fontsource/barlow-condensed/600.css';
import './ui/theme.css';
import './ui/menu.css';
import './ui/hud.css';
import { locations } from './content/registry';
import { pickQuality } from './core/quality';
import { Game } from './game';
import { UI } from './ui/ui';

const params = new URLSearchParams(location.search);
const game = new Game(document.querySelector<HTMLCanvasElement>('#view')!, pickQuality());
const ui = new UI(document.querySelector<HTMLElement>('#ui')!, game);
// For tests and for tuning from the console.
Object.assign(window, { game, ui, places: [...locations.keys()] });

game.load(params.get('at') ?? game.progress.profile.lastLocation, ui.progress).then(() => {
  ui.ready();
  if (params.has('still')) return; // tools/shot.mjs steps the frames by itself
  game.start();
  setInterval(() => ui.update(), 100);
  setInterval(() => ui.drawDepth(), 40);
}).catch((e: unknown) => {
  console.error(e);
  ui.fail('This place could not be loaded. Reload the page to try again.');
});
