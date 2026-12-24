import type { ReelDef } from '../types';

const reel = (id: string, name: string, price: number, unlockLevel: number, size: number, retrieve: number, maxDrag: number, capacity: number, spoolFor: number, blurb: string): ReelDef =>
  ({ type: 'reel', id, name, price, unlockLevel, size, retrieve, maxDrag, capacity, spoolFor, blurb });

const reels: ReelDef[] = [
  reel('reel-1000', 'Drift 1000', 220, 2, 0.84, 0.62, 28, 140, 0.18, 'Tiny and light. The drag starts without a jerk, for lines that break easily.'),
  reel('reel-2500', 'Drift 2500', 0, 1, 1, 0.72, 45, 185, 0.2, 'Smooth and light.'),
  reel('reel-4000', 'Drift 4000', 650, 4, 1.12, 0.88, 90, 240, 0.26, 'More drag, more line, faster.'),
  reel('reel-4000-slow', 'Drift 4000 Power', 820, 6, 1.12, 0.66, 115, 240, 0.26, 'A low gear. Slow for lures, strong against a fish.'),
  reel('reel-4000-fast', 'Drift 4000 Express', 980, 8, 1.12, 1.05, 85, 240, 0.26, 'A high gear, to keep up with fish that run at you.'),
  reel('reel-6000', 'Tide 6000', 1700, 9, 1.26, 0.98, 155, 330, 0.33, 'Sealed against salt water. Holds the line for deep water and long runs.'),
  reel('reel-10000', 'Tide 10000', 3400, 15, 1.44, 1.1, 230, 420, 0.4, 'Stops strong fish from the shore and the boat.'),
  reel('reel-14000', 'Tide 14000', 6400, 21, 1.6, 1.22, 310, 480, 0.48, 'Fast and powerful, for the fish of the reef.'),
  reel('reel-20000', 'Titan 20000', 11500, 27, 1.76, 1.2, 440, 520, 0.6, 'Enough brake to slow down a fish as heavy as you.'),
];
export default reels;
