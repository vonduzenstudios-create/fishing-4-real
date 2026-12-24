import type { RodDef } from '../types';

const rod = (id: string, name: string, use: string, price: number, unlockLevel: number, length: number, stiffness: number, maxLoad: number, castWeight: [number, number], action: number, color: string, blurb: string): RodDef =>
  ({ type: 'rod', id, name, use, price, unlockLevel, length, stiffness, maxLoad, castWeight, action, color, blurb });

/** From a stream rod for trout of 200 g to boat rods for giants. The limit is the load that breaks the rod, in newtons. */
const rods: RodDef[] = [
  // Light spinning: small lures, small water.
  rod('rod-brook-180', 'Brook 1.8 m ultralight', 'Streams', 260, 2, 1.8, 13, 38, [1, 7], 1.6, '#4a2f1c', 'Throws lures of a few grams between the stones. Even a small trout bends it to the grip.'),
  rod('rod-creek-210', 'Creek 2.1 m light', 'All-round', 0, 1, 2.1, 20, 60, [3, 12], 1.8, '#20262b', 'A soft rod for small lures. Forgives mistakes.'),
  rod('rod-ridge-240', 'Ridge 2.4 m medium', 'All-round', 420, 3, 2.4, 32, 95, [7, 28], 2.4, '#2b1d18', 'Longer casts and a firmer hook set.'),
  rod('rod-canyon-270', 'Canyon 2.7 m heavy', 'Big rivers', 1500, 8, 2.7, 52, 170, [15, 60], 2.8, '#17191d', 'Power for big char and salmon.'),
  // Lure rods with a fast tip.
  rod('rod-heron-215', 'Heron 2.15 m fast', 'Finesse lures', 780, 5, 2.15, 27, 80, [4, 18], 3.6, '#274046', 'Only the tip bends, so you feel every stone. Made for jigs and soft baits.'),
  rod('rod-cypress-210', 'Cypress 2.1 m heavy cover', 'Swamp and weeds', 1250, 7, 2.1, 58, 185, [12, 50], 3.4, '#3b3a24', 'Short and strong, to turn a fish before it reaches the roots.'),
  rod('rod-lagoon-240', 'Lagoon 2.4 m inshore', 'Flats and coast', 1900, 10, 2.4, 46, 160, [10, 45], 2.9, '#5a7f86', 'Long, quiet casts to cruising fish on shallow flats.'),
  // Float rods.
  rod('rod-drift-360', 'Drift 3.6 m float', 'Floats', 340, 2, 3.6, 13, 50, [4, 16], 1.5, '#394b2c', 'The length lifts the line off the current, so the float drifts freely. Protects thin leaders.'),
  rod('rod-longdrift-420', 'Long Drift 4.2 m float', 'Floats', 1350, 9, 4.2, 18, 85, [6, 30], 1.6, '#283d49', 'Controls a float far out, and tires strong fish on light line.'),
  // Bottom rods.
  rod('rod-bank-330', 'Bank 3.3 m bottom', 'Bottom rigs', 520, 4, 3.3, 34, 120, [30, 100], 2, '#463024', 'Puts a sinker and a bait far out and holds it in the current.'),
  rod('rod-delta-300', 'Delta 3 m catfish', 'Heavy bottom rigs', 2200, 12, 3, 72, 270, [60, 220], 2.1, '#1e2522', 'Bends slowly under a fish that weighs more than a dog.'),
  rod('rod-surf-420', 'Surf 4.2 m', 'Beaches and rocks', 2600, 13, 4.2, 48, 210, [60, 180], 2.2, '#7a828a', 'The longest casts in the shop, over the first waves.'),
  // Sea and giants.
  rod('rod-skerry-255', 'Skerry 2.55 m sea', 'Rocks and boats', 1700, 9, 2.55, 66, 230, [40, 150], 2.5, '#1d3550', 'For heavy metal lures in deep water.'),
  rod('rod-reef-240', 'Reef 2.4 m popping', 'Reefs', 4200, 18, 2.4, 95, 360, [50, 180], 2.6, '#0f4c5c', 'Throws big poppers all day and stops fish that head for the coral.'),
  rod('rod-jungle-200', 'Jungle 2 m extra heavy', 'Flooded forest', 3600, 16, 2, 110, 400, [40, 160], 3, '#3a1f16', 'For places where a fish gets no metre of line.'),
  rod('rod-leviathan-210', 'Leviathan 2.1 m', 'Giants', 9500, 26, 2.1, 150, 620, [80, 400], 2.3, '#101317', 'The strongest rod there is. Your back gives in first.'),
];
export default rods;
