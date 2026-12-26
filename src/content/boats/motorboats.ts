import type { BoatDef } from '../types';

/** Fast, and steady enough to stand and walk about in. Fish near by hear the engine, so stop it before the spot. */
const motorboats: BoatDef[] = [
  {
    id: 'boat-mallard', name: 'Mallard 14', kind: 'motorboat', drive: 'tiller', price: 6500, rent: 150, unlockLevel: 4,
    use: 'Rivers, swamps and sheltered lakes', blurb: 'A welded aluminium skiff with a 20 hp outboard that you steer by its tiller. Flat floor, casting deck in the bow, and shallow enough for the flats.',
    length: 4.4, beam: 1.72, draught: 0.24, mass: 380, topSpeed: 8.5, thrust: 1150, turn: 0.95, anchor: 40, noise: 0.7, sonar: false, seats: 2,
    colors: ['#5e6b52', '#2f3a30'],
  },
  {
    id: 'boat-petrel', name: 'Petrel 19', kind: 'motorboat', drive: 'wheel', price: 24000, rent: 380, unlockLevel: 10,
    use: 'Big rivers, fjords and the sea', blurb: 'A centre console with 115 hp behind it. It crosses the bay in half a minute, rides over the chop, and shows the bottom and the fish on a large echo sounder.',
    length: 5.7, beam: 2.2, draught: 0.36, mass: 1050, topSpeed: 15.5, thrust: 4300, turn: 0.75, anchor: 60, noise: 1, sonar: true, seats: 4,
    colors: ['#e9ebe8', '#1d4e6b'],
  },
];
export default motorboats;
