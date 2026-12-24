import { normalize, note, seconds, type CallDef } from '../synth';

/** Oropendola: a gurgle that tumbles down like water poured from a bottle, ending in a hollow whoop. */
const oropendola: CallDef = {
  id: 'oropendola', distance: [25, 90], height: [12, 22], gain: 0.5, when: { dawn: 1, day: 0.6, dusk: 0.6, night: 0 },
  render(rate, r) {
    const out = seconds(rate, 1.9), n = 9 + Math.floor(r() * 5), k = 0.9 + 0.2 * r();
    for (let i = 0; i < n; i++) {
      const x = i / n, f = (2900 - 1900 * x) * k;
      note(out, rate, { at: x * 0.85, length: 0.085, pitch: [f * 1.35, f * 0.8, f * 1.1], gain: 0.3 + 0.35 * x, harmonics: [1, 0.35, 0.12], attack: 0.1, release: 0.4 });
    }
    note(out, rate, { at: 0.86, length: 0.6, pitch: [520 * k, 1150 * k, 900 * k, 480 * k], gain: 0.9, harmonics: [1, 0.4, 0.18, 0.06], attack: 0.15, release: 0.45, vibrato: [23, 0.03] });
    return normalize(out);
  },
};
export default oropendola;
