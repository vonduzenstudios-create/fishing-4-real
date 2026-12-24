import type { TackleDef } from '../types';

/** Heavy metal and rubber for deep, moving salt water. */
const northSea: TackleDef[] = [
  { type: 'lure', id: 'lure-coast-spoon-28', name: 'Coast spoon 28 g', price: 70, unlockLevel: 3, blurb: 'Flies far into the wind. Saithe, mackerel and sea trout chase it.', kind: 'spoon', mass: 0.028, sink: 0.95, dive: 0, size: 0.085, flash: 1, hook: 2, look: 'spoon', color: '#9fc0d6' },
  { type: 'lure', id: 'lure-pilk-100', name: 'Pilk 100 g', price: 130, unlockLevel: 5, blurb: 'Let it drop to the bed, then lift and lower the rod. The classic for cod. Needs a stiff rod.', kind: 'jig', mass: 0.1, sink: 2.1, dive: 0, size: 0.13, flash: 0.9, hook: -1, look: 'spoon', color: '#d4d8da' },
  { type: 'lure', id: 'lure-sea-shad-60', name: 'Sea shad 60 g', price: 110, unlockLevel: 5, blurb: 'A soft fish on a heavy head. Slow along the bed for cod, wolffish and halibut.', kind: 'jig', mass: 0.06, sink: 1.6, dive: 0, size: 0.17, flash: 0.35, hook: -4, look: 'soft', color: '#e07a3a' },
];
export default northSea;
