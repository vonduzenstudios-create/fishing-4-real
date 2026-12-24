import { normalize, note, seconds, type CallDef } from '../synth';

/** Morepork (ruru), the small owl of the New Zealand bush: two soft hoots that say its name. */
const morepork: CallDef = {
  id: 'morepork', distance: [30, 160], height: [5, 14], gain: 0.5, when: { dawn: 0.25, day: 0, dusk: 0.5, night: 1 },
  render(rate, r) {
    const n = 1 + Math.floor(r() * 3), out = seconds(rate, n * 1.5 + 0.2), f = 880 * (0.95 + 0.1 * r());
    for (let i = 0; i < n; i++) {
      note(out, rate, { at: 0.03 + i * 1.5, length: 0.26, pitch: [f * 0.97, f * 1.03, f], gain: 0.8, harmonics: [1, 0.07, 0.03], attack: 0.25, release: 0.4 });
      note(out, rate, { at: 0.42 + i * 1.5, length: 0.34, pitch: [f * 0.93, f * 0.97, f * 0.86], gain: 1, harmonics: [1, 0.09, 0.03], attack: 0.2, release: 0.5 });
    }
    return normalize(out);
  },
};
export default morepork;
