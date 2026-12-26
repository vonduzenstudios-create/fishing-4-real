import { contestPage } from '../contest';
import { el, swap } from '../dom';
import type { Host, Page } from './page';

/** Today's contests, or the table of the one that runs. */
export class ContestsPage implements Page {
  readonly root = el('section', { class: 'contest-page', 'aria-label': 'Contests', 'data-scroll': 'contests' });
  constructor(private host: Host) {}
  render() { const { game } = this.host; swap(this.root, el('h1', {}, `Contests at ${game.location.name}`), contestPage(game, () => this.host.play(false))); }
}
