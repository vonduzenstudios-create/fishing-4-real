import type { GroundbaitDef } from '../types';

const feed = (id: string, name: string, price: number, unlockLevel: number, count: number, likes: GroundbaitDef['likes'], power: number, seconds: number, color: string, blurb: string): GroundbaitDef =>
  ({ type: 'groundbait', id, name, price, unlockLevel, count, likes, power, seconds, color, blurb });

const groundbait: GroundbaitDef[] = [
  feed('feed-crumb', 'Bread crumb', 25, 1, 5, ['dough', 'worm', 'insect'], 0.35, 150, '#d9bf8c', 'Damp crumb, squeezed into balls. Small fish come first, and larger ones follow.'),
  feed('feed-river', 'River mix with grubs', 70, 4, 5, ['worm', 'insect', 'eggs', 'fly'], 0.5, 200, '#8a6a42', 'Heavy enough to reach the bed before the current takes it away.'),
  feed('feed-pellets', 'Fishmeal pellets', 130, 7, 6, ['dough', 'crustacean', 'cutbait', 'eggs'], 0.6, 240, '#5f3b2a', 'The scent stays on the bed for a long time.'),
  feed('feed-shrimp', 'Crushed shrimp', 180, 10, 5, ['crustacean', 'cutbait', 'baitfish'], 0.65, 220, '#c98468', 'Wakes up everything that lives over sand and stones.'),
  feed('feed-chum', 'Bucket of chum', 320, 13, 4, ['baitfish', 'cutbait', 'crankbait', 'spoon'], 0.8, 240, '#7d2f28', 'Minced fish and oil. Hunters follow the trail from far away.'),
];
export default groundbait;
