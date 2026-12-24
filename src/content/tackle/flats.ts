import type { BaitDef, LureDef } from '../types';

/** Tackle for shallow, clear salt water. */
const flats: (LureDef | BaitDef)[] = [
  { type: 'lure', id: 'lure-skimmer-7', name: 'Skimmer jig 7 g', kind: 'crustacean', look: 'jig', mass: 0.007, size: 0.055, sink: 0.45, dive: 0, flash: 0.15, hook: 1, color: '#c79a78', price: 75, unlockLevel: 4, blurb: 'Flat head, so it lands softly and hops like a shrimp. Lead a bonefish by two metres.' },
  { type: 'lure', id: 'lure-tube-25', name: 'Tube lure 25 cm', kind: 'crankbait', look: 'soft', mass: 0.032, size: 0.25, sink: 0.5, dive: 0, flash: 0.6, hook: -2, color: '#9fe04a', price: 140, unlockLevel: 7, blurb: 'Wind it in as fast as you can. A barracuda is faster.' },
  { type: 'bait', id: 'bait-pinfish', name: 'Live pinfish', kind: 'baitfish', look: 'fish', size: 0.12, count: 6, color: '#b9bf8f', price: 120, unlockLevel: 8, blurb: 'What snook and tarpon wait for under the mangroves.' },
];
export default flats;
