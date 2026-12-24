import type { BaitDef, LureDef } from '../types';

/** Tackle for dark water full of wood and weeds: lures that thump, crawl or run on top. */
const swamp: (LureDef | BaitDef)[] = [
  { type: 'lure', kind: 'spinner', look: 'spinner', id: 'lure-spinnerbait-14', name: 'Spinnerbait 14 g, white', price: 75, unlockLevel: 3, mass: 0.014, sink: 0.6, dive: 0, size: 0.085, flash: 0.95, hook: -3, color: '#eceadf', blurb: 'Two blades that bass can feel in black water. The wire guards the hook, so it comes back through branches.' },
  { type: 'lure', kind: 'crankbait', look: 'popper', id: 'lure-buzz-11', name: 'Buzzing frog 11 g', price: 110, unlockLevel: 5, mass: 0.011, sink: -0.3, dive: 0, size: 0.08, flash: 0.3, hook: -3, color: '#2e2b26', blurb: 'Gurgles along the surface as long as you reel. Best before the sun is on the water.' },
  { type: 'lure', kind: 'jig', look: 'soft', id: 'lure-worm-18', name: 'Rubber worm 18 cm', price: 50, unlockLevel: 2, mass: 0.01, sink: 0.55, dive: 0, size: 0.11, flash: 0.1, hook: -2, color: '#4a2a44', blurb: 'Crawl it over the roots and stop often. The bite is a soft tick.' },
  { type: 'lure', kind: 'jig', look: 'jig', id: 'lure-crappie-2', name: 'Crappie tube 2 g', price: 20, unlockLevel: 1, mass: 0.002, sink: 0.35, dive: 0, size: 0.032, flash: 0.35, hook: 8, color: '#d8e36a', blurb: 'Tiny and bright. Let it sink next to a trunk, then lift it slowly.' },
  { type: 'lure', kind: 'crustacean', look: 'soft', id: 'lure-crawfish-9', name: 'Rubber crawfish 9 cm', price: 85, unlockLevel: 4, mass: 0.012, sink: 0.8, dive: 0, size: 0.08, flash: 0.12, hook: -2, color: '#7a2f24', blurb: 'What everything in the bayou eats. Drag it along the bed.' },
  { type: 'bait', kind: 'crustacean', look: 'shrimp', id: 'bait-crawfish', name: 'Live crawfish', price: 65, unlockLevel: 2, size: 0.07, count: 10, color: '#7d2f22', blurb: 'Drum, catfish and bowfin cannot leave it alone.' },
];
export default swamp;
