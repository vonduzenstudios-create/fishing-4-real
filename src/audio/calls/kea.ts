import { normalize, note, seconds, type CallDef } from '../synth';

/** Kea, the mountain parrot: it screams its own name while it flies along the walls. */
const kea: CallDef = {
  id: 'kea', distance: [90, 320], height: [40, 150], gain: 0.9, when: { dawn: 0.9, day: 0.5, dusk: 1, night: 0.08 },
  render(rate, r) {
    const n = 1 + Math.floor(r() * 3), out = seconds(rate, n * 0.95 + 0.3), k = 0.93 + 0.14 * r();
    for (let i = 0; i < n; i++) {
      const at = 0.02 + i * (0.8 + 0.15 * r());
      note(out, rate, { at, length: 0.62, pitch: [1900 * k, 2750 * k, 2850 * k, 2500 * k, 1750 * k, 1450 * k], gain: 0.8 + 0.2 * r(), harmonics: [1, 0.7, 0.4, 0.2], vibrato: [54, 0.035], breath: 0.4, attack: 0.08, release: 0.3 });
      note(out, rate, { at, length: 0.55, pitch: [950 * k, 1375 * k, 1425 * k, 1250 * k, 900 * k], gain: 0.25, harmonics: [1, 0.5], attack: 0.1, release: 0.3 });
    }
    return normalize(out);
  },
};
export default kea;
