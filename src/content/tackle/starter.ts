import type { TackleDef } from '../types';

const starter: TackleDef[] = [
  { type: 'rod', id: 'rod-creek-210', name: 'Creek 2.1 m light', price: 0, unlockLevel: 1, blurb: 'A soft rod for small lures. Forgives mistakes.', length: 2.1, stiffness: 20, maxLoad: 60, castWeight: [3, 12], action: 1.8, color: '#20262b' },
  { type: 'rod', id: 'rod-ridge-240', name: 'Ridge 2.4 m medium', price: 420, unlockLevel: 3, blurb: 'Longer casts and a firmer hook set.', length: 2.4, stiffness: 32, maxLoad: 95, castWeight: [7, 28], action: 2.4, color: '#2b1d18' },
  { type: 'rod', id: 'rod-canyon-270', name: 'Canyon 2.7 m heavy', price: 1500, unlockLevel: 8, blurb: 'Power for big char and salmon.', length: 2.7, stiffness: 52, maxLoad: 170, castWeight: [15, 60], action: 2.8, color: '#17191d' },
  { type: 'reel', id: 'reel-2500', name: 'Drift 2500', price: 0, unlockLevel: 1, blurb: 'Smooth and light.', retrieve: 0.72, maxDrag: 45, capacity: 150 },
  { type: 'reel', id: 'reel-4000', name: 'Drift 4000', price: 650, unlockLevel: 4, blurb: 'More drag, more line, faster.', retrieve: 0.88, maxDrag: 90, capacity: 220 },
  { type: 'line', id: 'line-mono-3', name: 'Mono 0.20 mm', price: 0, unlockLevel: 1, blurb: 'Stretches, which protects a light hook hold.', strength: 29, diameter: 0.2, stretch: 0.22, visibility: 0.35, color: '#dfe8ea' },
  { type: 'line', id: 'line-fluoro-5', name: 'Fluorocarbon 0.26 mm', price: 160, unlockLevel: 3, blurb: 'Nearly invisible in clear water.', strength: 49, diameter: 0.26, stretch: 0.16, visibility: 0.12, color: '#e6eef0' },
  { type: 'line', id: 'line-braid-9', name: 'Braid 0.16 mm', price: 380, unlockLevel: 5, blurb: 'Very strong and direct. Fish can see it.', strength: 90, diameter: 0.16, stretch: 0.04, visibility: 0.85, color: '#7fa05a' },
  { type: 'lure', id: 'lure-spinner-7', name: 'Spinner 7 g', price: 0, unlockLevel: 1, blurb: 'Steady retrieve, just fast enough to turn the blade.', kind: 'spinner', mass: 0.007, sink: 0.55, dive: 0, size: 0.045, flash: 0.9, hook: 6, look: 'spinner', color: '#d9b36a' },
  { type: 'lure', id: 'lure-spoon-14', name: 'Spoon 14 g', price: 40, unlockLevel: 1, blurb: 'Casts far. Let it flutter down between pulls.', kind: 'spoon', mass: 0.014, sink: 0.75, dive: 0, size: 0.06, flash: 1, hook: 4, look: 'spoon', color: '#c9cdd2' },
  { type: 'lure', id: 'lure-minnow-9', name: 'Diving minnow 9 cm', price: 90, unlockLevel: 2, blurb: 'Floats at rest and dives to 1.6 m when it is pulled.', kind: 'crankbait', mass: 0.011, sink: -0.35, dive: 1.6, size: 0.09, flash: 0.6, hook: 4, look: 'crankbait', color: '#6e7f58' },
  { type: 'lure', id: 'lure-jig-10', name: 'Bucktail jig 10 g', price: 55, unlockLevel: 2, blurb: 'Hop it along the bed for bull trout.', kind: 'jig', mass: 0.01, sink: 0.95, dive: 0, size: 0.07, flash: 0.35, hook: 2, look: 'jig', color: '#efe9dc' },
  { type: 'floatRig', id: 'float-worm', name: 'Float and worm', price: 0, unlockLevel: 1, blurb: 'Let it drift with the current. Strike when the float goes under.', kind: 'worm', mass: 0.009, leader: 1.0, size: 0.06, hook: 8, color: '#e2552d' },
  { type: 'floatRig', id: 'float-eggs', name: 'Float and salmon eggs', price: 60, unlockLevel: 2, blurb: 'The favourite of whitefish and rainbows.', kind: 'eggs', mass: 0.009, leader: 1.3, size: 0.03, hook: 10, color: '#e8842a' },
];
export default starter;
