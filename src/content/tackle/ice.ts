import type { TackleDef } from '../types';

/** Short rods and heavy little lures for fishing straight down through a hole. */
const ice: TackleDef[] = [
  { type: 'rod', id: 'rod-ice-70', name: 'Ice rod 70 cm', price: 0, unlockLevel: 1, ice: true, use: 'Through the ice', blurb: 'Short enough to sit right over the hole. The soft tip shows every touch.', length: 0.7, stiffness: 46, maxLoad: 65, castWeight: [2, 14], action: 2.2, color: '#1d2a36' },
  { type: 'rod', id: 'rod-ice-90', name: 'Ice rod 90 cm heavy', price: 480, unlockLevel: 4, ice: true, use: 'Through the ice', blurb: 'Backbone for lake trout and big burbot in deep water.', length: 0.9, stiffness: 78, maxLoad: 140, castWeight: [7, 45], action: 2.6, color: '#3a1614' },
  { type: 'lure', id: 'lure-ice-spoon-7', name: 'Ice spoon 7 g', price: 0, unlockLevel: 1, ice: true, blurb: 'Lift it half a metre and let it flutter back down. Good for everything in the lake.', kind: 'spoon', mass: 0.007, sink: 0.85, dive: 0, size: 0.045, flash: 0.9, hook: 6, look: 'spoon', color: '#e0662a' },
  { type: 'lure', id: 'lure-ice-jig-4', name: 'Tungsten jig 4 g', price: 45, unlockLevel: 1, ice: true, blurb: 'Small and quick to sink. Tiny twitches for grayling and char.', kind: 'jig', mass: 0.004, sink: 0.8, dive: 0, size: 0.028, flash: 0.4, hook: 10, look: 'jig', color: '#d8f06a' },
  { type: 'lure', id: 'lure-ice-spoon-21', name: 'Lake trout spoon 21 g', price: 130, unlockLevel: 3, ice: true, blurb: 'Falls fast and flashes far. Fish it at the edge of the drop-off.', kind: 'spoon', mass: 0.021, sink: 1.3, dive: 0, size: 0.08, flash: 1, hook: 1, look: 'spoon', color: '#c9ced4' },
  { type: 'lure', id: 'lure-ice-herring-28', name: 'Jig with herring 28 g', price: 90, unlockLevel: 2, ice: true, blurb: 'A lead head with a strip of herring. Tap it on the bottom after dark for burbot.', kind: 'cutbait', mass: 0.028, sink: 1.4, dive: 0, size: 0.085, flash: 0.2, hook: -1, look: 'soft', color: '#aeb9c2' },
];
export default ice;
