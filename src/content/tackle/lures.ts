import type { LureDef } from '../types';

type Family = Pick<LureDef, 'kind' | 'look' | 'flash' | 'sink' | 'dive'>;
const FAMILY = {
  spinner: { kind: 'spinner', look: 'spinner', flash: 0.9, sink: 0.55, dive: 0 },
  spoon: { kind: 'spoon', look: 'spoon', flash: 1, sink: 0.75, dive: 0 },
  minnow: { kind: 'crankbait', look: 'crankbait', flash: 0.6, sink: -0.35, dive: 1.6 },
  popper: { kind: 'crankbait', look: 'popper', flash: 0.5, sink: -0.5, dive: 0 },
  jig: { kind: 'jig', look: 'jig', flash: 0.35, sink: 0.95, dive: 0 },
  soft: { kind: 'jig', look: 'soft', flash: 0.3, sink: 0.8, dive: 0 },
} satisfies Record<string, Family>;

function lure(family: keyof typeof FAMILY, id: string, name: string, price: number, unlockLevel: number, grams: number, cm: number, hook: number, color: string, blurb: string, more: Partial<LureDef> = {}): LureDef {
  return { type: 'lure', ...FAMILY[family], id, name, price, unlockLevel, mass: grams / 1000, size: cm / 100, hook, color, blurb, ...more };
}

/** Bright lures show up in dark or cloudy water, and dull ones look natural where it is clear: that is `flash`. */
const lures: LureDef[] = [
  lure('spinner', 'lure-spinner-3', 'Spinner 3 g, silver', 25, 1, 3, 2.8, 10, '#d5d9dc', 'For small streams. Sinks slowly.', { sink: 0.42 }),
  lure('spinner', 'lure-spinner-7', 'Spinner 7 g', 0, 1, 7, 4.5, 6, '#d9b36a', 'Steady retrieve, just fast enough to turn the blade.'),
  lure('spinner', 'lure-spinner-7-black', 'Spinner 7 g, black', 40, 2, 7, 4.5, 6, '#22252a', 'Turns without a flash, for clear water and bright sun.', { flash: 0.4 }),
  lure('spinner', 'lure-spinner-15', 'Spinner 15 g, copper', 65, 4, 15, 6.5, 2, '#b8703a', 'A heavy blade that thumps, for salmon and pike.', { sink: 0.65 }),
  lure('spinner', 'lure-spinner-28', 'Bucktail spinner 28 g', 150, 9, 28, 12, -2, '#c7402c', 'A wide blade and a skirt of hair for big hunters.', { sink: 0.7 }),

  lure('spoon', 'lure-spoon-5', 'Spoon 5 g, gold', 25, 1, 5, 3.4, 8, '#d6a640', 'Flutters slowly past small fish.', { sink: 0.5 }),
  lure('spoon', 'lure-spoon-14', 'Spoon 14 g', 40, 1, 14, 6, 4, '#c9cdd2', 'Casts far. Let it flutter down between pulls.'),
  lure('spoon', 'lure-spoon-14-copper', 'Spoon 14 g, copper', 50, 3, 14, 6, 4, '#a9653a', 'A dull shine for clear water.', { flash: 0.55 }),
  lure('spoon', 'lure-spoon-28', 'Spoon 28 g', 95, 6, 28, 9, -1, '#d2d6da', 'Reaches the middle of a big river.', { sink: 0.95 }),
  lure('spoon', 'lure-spoon-60', 'Giant spoon 60 g', 210, 12, 60, 14, -4, '#e0e3e4', 'As long as a hand, for the largest pike, catfish and jacks.', { sink: 1.1 }),

  lure('minnow', 'lure-minnow-5', 'Diving minnow 5 cm', 60, 2, 4, 5, 10, '#8b7a45', 'Dives to 0.8 m. For streams and shallow runs.', { dive: 0.8 }),
  lure('minnow', 'lure-minnow-9', 'Diving minnow 9 cm', 90, 2, 11, 9, 4, '#6e7f58', 'Floats at rest and dives to 1.6 m when it is pulled.'),
  lure('minnow', 'lure-minnow-9-silver', 'Diving minnow 9 cm, silver', 95, 4, 11, 9, 4, '#c3ccd0', 'The same with bright sides, for cloudy water.', { flash: 0.9 }),
  lure('minnow', 'lure-minnow-11-deep', 'Deep diver 11 cm', 160, 7, 20, 11, 1, '#3f6a72', 'The long lip takes it down to 4 m.', { dive: 4 }),
  lure('minnow', 'lure-minnow-18', 'Trolling plug 18 cm', 380, 14, 60, 18, -5, '#5c7f9a', 'For giants. Dives to 3 m and has wire through the whole body.', { dive: 3, flash: 0.7 }),

  lure('popper', 'lure-popper-6', 'Popper 6 cm', 85, 4, 8, 6, 6, '#d8c25a', 'Stays on top and splashes. Pull, wait, pull.'),
  lure('popper', 'lure-frog-7', 'Hollow frog 7 cm', 120, 6, 15, 7, -2, '#5d7a34', 'Walks over weeds and lily pads.', { look: 'frog', flash: 0.15 }),
  lure('popper', 'lure-popper-12', 'Popper 12 cm', 240, 11, 40, 12, -3, '#d9dee0', 'A loud splash that calls fish from deep water.', { flash: 0.7 }),
  lure('popper', 'lure-popper-20', 'Reef popper 20 cm', 520, 18, 130, 20, -8, '#2f86a6', 'Work it with the whole body. Something large will answer.', { flash: 0.8 }),

  lure('jig', 'lure-jig-3', 'Micro jig 3 g', 25, 2, 3, 3, 10, '#3b3a33', 'Tiny, for deep holes in small streams.', { sink: 0.6 }),
  lure('jig', 'lure-jig-10', 'Bucktail jig 10 g', 55, 2, 10, 7, 2, '#efe9dc', 'Hop it along the bed for bull trout.'),
  lure('jig', 'lure-jig-10-dark', 'Bucktail jig 10 g, black', 55, 3, 10, 7, 2, '#26221f', 'Looks like a leech or a sculpin.', { flash: 0.1 }),
  lure('jig', 'lure-jig-28', 'Bucktail jig 28 g', 110, 7, 28, 10, -2, '#f1ede2', 'Gets down in strong current and on the coast.', { sink: 1.3 }),
  lure('jig', 'lure-jig-60', 'Bucktail jig 60 g', 200, 12, 60, 14, -5, '#e8c74a', 'For deep channels and strong tides.', { sink: 1.7 }),

  lure('soft', 'lure-soft-7', 'Soft minnow 7 cm', 45, 3, 7, 7, 2, '#b9c4b0', 'A soft tail that swims at the slowest speed.', { sink: 0.6 }),
  lure('soft', 'lure-soft-shrimp', 'Soft shrimp 8 cm', 80, 6, 11, 8, 1, '#c98f6b', 'Hop it over sand. Fish of the flats cannot leave it.', { kind: 'crustacean', sink: 0.6, flash: 0.15 }),
  lure('soft', 'lure-soft-12', 'Soft shad 12 cm', 120, 7, 25, 12, -3, '#8fa3a0', 'A slow, natural swimmer for large hunters.', { sink: 0.9 }),
  lure('soft', 'lure-soft-22', 'Soft shad 22 cm', 340, 15, 110, 22, -8, '#6f8a96', 'Heavy rubber for heavy fish.', { sink: 1.4 }),
];
export default lures;
