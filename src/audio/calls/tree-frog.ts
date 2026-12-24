import { normalize, note, seconds, type CallDef } from '../synth';

/** Tree frogs in the flooded branches: bright double knocks, a few in a row. */
const treeFrog: CallDef = {
  id: 'tree-frog', distance: [5, 45], height: [0.3, 3], gain: 0.22, when: { dawn: 0.4, day: 0.03, dusk: 0.8, night: 1 },
  render(rate, r) {
    const n = 4 + Math.floor(r() * 7), beat = 0.3 + r() * 0.25, out = seconds(rate, n * beat + 0.3), f = 1500 + r() * 1700;
    for (let i = 0; i < n; i++) for (let k = 0; k < 2; k++) note(out, rate, { at: i * beat + k * 0.085, length: 0.055, pitch: [f * 0.92, f * (1.06 + k * 0.06), f], gain: 0.8 + 0.2 * k, harmonics: [1, 0.3, 0.2], attack: 0.08, release: 0.75 });
    return normalize(out);
  },
};
export default treeFrog;
