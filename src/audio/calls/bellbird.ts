import { normalize, note, seconds, type CallDef } from '../synth';

/** New Zealand bellbird (korimako): a few pure notes like small bells, each phrase in its own order. */
const bellbird: CallDef = {
  id: 'bellbird', distance: [18, 90], height: [6, 18], gain: 0.42, when: { dawn: 1, day: 0.5, dusk: 0.8, night: 0 },
  render(rate, r) {
    const n = 4 + Math.floor(r() * 4), out = seconds(rate, n * 0.24 + 0.9), scale = [2090, 2350, 2640, 3140, 3520], k = 0.96 + 0.08 * r(); let last = -1;
    for (let i = 0; i < n; i++) {
      let p = Math.floor(r() * scale.length); if (p === last) p = (p + 2) % scale.length; last = p;
      const f = scale[p] * k;
      note(out, rate, { at: 0.02 + i * 0.24, length: 0.2 + 0.24 * r(), pitch: [f * 1.015, f, f * 0.997], gain: 0.7 + 0.3 * r(), harmonics: [1, 0.1, 0.05], attack: 0.05, release: 0.8 });
    }
    return normalize(out);
  },
};
export default bellbird;
