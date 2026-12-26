import type { BoatDef } from '../types';

/** Quiet, and light enough for any water. A strong fish pulls a kayak along behind it. */
const kayaks: BoatDef[] = [
  {
    id: 'kayak-wren', name: 'Wren 12', kind: 'kayak', drive: 'paddle', price: 900, rent: 40, unlockLevel: 1,
    use: 'Rivers, bays and flooded forest', blurb: 'A wide sit-on-top kayak with a double paddle. Nothing hears it coming. While you paddle, the rod stands in its holder and trails the lure behind you.',
    length: 3.66, beam: 0.86, draught: 0.13, mass: 125, topSpeed: 1.9, thrust: 62, turn: 0.75, anchor: 25, noise: 0, sonar: false, seats: 1,
    colors: ['#c9601f', '#e0a12d'],
  },
  {
    id: 'kayak-kingfisher', name: 'Kingfisher Pedal 13', kind: 'kayak', drive: 'pedal', price: 2800, rent: 90, unlockLevel: 5,
    use: 'Lakes, fjords and slow rivers', blurb: 'You drive it with your feet, so both hands stay on the rod. With a rudder, an echo sounder and a seat that you can sit in all day.',
    length: 3.96, beam: 0.92, draught: 0.2, mass: 150, topSpeed: 2.5, thrust: 90, turn: 0.6, anchor: 40, noise: 0, sonar: true, seats: 1,
    colors: ['#1f7a86', '#0f2f3a'],
  },
];
export default kayaks;
