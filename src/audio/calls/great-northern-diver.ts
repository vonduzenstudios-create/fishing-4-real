import { normalize, note, seconds, type CallDef } from '../synth';

/** Great northern diver, or common loon: the long wail over a still lake, and at times the laughing tremolo. */
const greatNorthernDiver: CallDef = {
  id: 'great-northern-diver', distance: [90, 500], height: [0.2, 0.4], gain: 0.55, when: { dawn: 1, day: 0.35, dusk: 1, night: 0.9 },
  render(rate, r) {
    const f = 640 + r() * 70, soft = [1, 0.13, 0.05];
    if (r() < 0.4) {
      const out = seconds(rate, 2.2);
      for (let i = 0; i < 2; i++) note(out, rate, { at: 0.05 + i * 0.95, length: 0.85, pitch: [f * 1.35, f * 1.75, f * 1.7, f * 1.4], gain: 1 - 0.15 * i, attack: 0.1, release: 0.35, harmonics: soft, vibrato: [8.5, 0.09] });
      return normalize(out);
    }
    const out = seconds(rate, 3.6);
    // Three notes that slide into each other, the middle one a fourth higher.
    note(out, rate, { at: 0.05, length: 3.1, pitch: [f * 0.97, f, f * 1.01, f * 1.48, f * 1.5, f * 1.5, f * 1.49, f * 1.12, f * 1.1], gain: 1, attack: 0.14, release: 0.3, harmonics: soft, vibrato: [4.6, 0.004] });
    return normalize(out);
  },
};
export default greatNorthernDiver;
