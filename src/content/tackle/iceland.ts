import type { LureDef } from '../types';

/** Lures for cold, very clear lakes, where the trout eat charr and see the angler first. */
const iceland: LureDef[] = [
  { type: 'lure', kind: 'spoon', look: 'spoon', id: 'lure-copper-12', name: 'Copper spoon 12 g', price: 60, unlockLevel: 2, mass: 0.012, sink: 0.7, dive: 0, size: 0.06, flash: 0.75, hook: 2, color: '#b8693a', blurb: 'Glows like a charr in autumn dress. Let it flutter down over the drop, then bring it home slowly.' },
  { type: 'lure', kind: 'fly', look: 'jig', id: 'lure-black-ghoul', name: 'Black streamer 6 g', price: 45, unlockLevel: 3, mass: 0.006, sink: 0.35, dive: 0, size: 0.055, flash: 0.2, hook: 4, color: '#16161a', blurb: 'A soft black tail that breathes in the water. Short, slow pulls at first light.' },
  { type: 'lure', kind: 'crankbait', look: 'crankbait', id: 'lure-charr-13', name: 'Charr minnow 13 cm', price: 140, unlockLevel: 5, mass: 0.024, sink: -0.1, dive: 2.2, size: 0.13, flash: 0.6, hook: -1, color: '#53636b', blurb: 'As big as a small charr, and meant for the one fish that eats them. It floats when you stop. Many casts, few bites.' },
];
export default iceland;
