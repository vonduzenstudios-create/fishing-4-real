import type { LineDef } from '../types';

// Breaking load follows the cross-section: about 850 N/mm2 for mono, 890 for fluorocarbon, and 3500 for braid at its rated size.
const STRESS = { mono: 850, fluoro: 890, braid: 3500 }, STRETCH = { mono: 0.22, fluoro: 0.16, braid: 0.04 };
const NAME = { mono: 'Mono', fluoro: 'Fluorocarbon', braid: 'Braid' }, COLOR = { mono: '#dfe8ea', fluoro: '#e6eef0', braid: '#7fa05a' };
const BLURB = {
  mono: 'Stretches, which protects a light hook hold.', fluoro: 'Nearly invisible in clear water. Stiffer than mono, and better against stones.',
  braid: 'Very strong and direct. Fish can see it, so tie on a leader in clear water.',
};
function line(material: keyof typeof STRESS, diameter: number, metres: number, price: number, unlockLevel: number, id?: string): LineDef {
  const strength = Math.round((Math.PI / 4) * diameter * diameter * STRESS[material] * (material === 'braid' ? 1.28 : 1.09));
  const seen = material === 'mono' ? 0.18 + diameter * 0.85 : material === 'fluoro' ? 0.04 + diameter * 0.31 : 0.7 + diameter;
  return {
    type: 'line', id: id ?? `line-${material}-${Math.round(diameter * 100)}`, name: `${NAME[material]} ${diameter.toFixed(2)} mm`, blurb: BLURB[material],
    price, unlockLevel, strength, diameter, stretch: STRETCH[material], visibility: Math.min(0.95, seen), color: COLOR[material], metres, material,
  };
}

const lines: LineDef[] = [
  line('mono', 0.14, 200, 30, 2),
  { ...line('mono', 0.2, 200, 0, 1, 'line-mono-3'), strength: 29 },
  line('mono', 0.25, 250, 55, 2),
  line('mono', 0.3, 300, 90, 4),
  line('mono', 0.4, 350, 170, 7),
  line('mono', 0.55, 400, 340, 12),
  line('mono', 0.8, 450, 780, 20),
  line('fluoro', 0.16, 150, 90, 3),
  line('fluoro', 0.26, 200, 160, 3, 'line-fluoro-5'),
  line('fluoro', 0.35, 250, 320, 8),
  line('braid', 0.1, 200, 210, 4),
  line('braid', 0.16, 250, 380, 5, 'line-braid-9'),
  line('braid', 0.22, 300, 620, 9),
  line('braid', 0.28, 350, 980, 13),
  line('braid', 0.36, 400, 1600, 18),
  line('braid', 0.46, 450, 2700, 25),
];
export default lines;
