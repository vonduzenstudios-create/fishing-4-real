import { normalize, note, seconds, type CallDef } from '../synth';

/** Carolina wren: a loud, rolling "teakettle teakettle teakettle" from a bird of twenty grams. */
const wren: CallDef = {
  id: 'carolina-wren', distance: [10, 60], height: [0.5, 5], gain: 0.3, when: { dawn: 1, day: 0.6, dusk: 0.4, night: 0 },
  render(rate, r) {
    const n = 3 + Math.floor(r() * 3), beat = 0.36 + 0.08 * r(), f = 2500 + 700 * r(), out = seconds(rate, n * beat + 0.25);
    const up = 1.25 + 0.25 * r();
    for (let i = 0; i < n; i++) {
      note(out, rate, { at: i * beat, length: beat * 0.3, pitch: [f * up, f * 1.05], gain: 0.8, harmonics: [1, 0.12], attack: 0.12, release: 0.3 });
      note(out, rate, { at: (i + 0.33) * beat, length: beat * 0.24, pitch: [f * 0.85, f * up * 1.1], gain: 1, harmonics: [1, 0.12], attack: 0.12, release: 0.3 });
      note(out, rate, { at: (i + 0.6) * beat, length: beat * 0.3, pitch: [f * 1.1, f * 0.78], gain: 0.9, harmonics: [1, 0.12], attack: 0.1, release: 0.45 });
    }
    return normalize(out);
  },
};
export default wren;
