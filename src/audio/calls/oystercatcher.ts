import { normalize, note, seconds, type CallDef } from '../synth';

/** Oystercatcher: sharp "kleep" whistles along the shore, sometimes run together into a trill. */
const oystercatcher: CallDef = {
  id: 'oystercatcher', distance: [30, 160], height: [0.5, 6], gain: 0.35, when: { dawn: 1, day: 0.8, dusk: 1, night: 0.7 },
  render(rate, r) {
    const n = 4 + Math.floor(r() * 9), out = seconds(rate, n * 0.3 + 0.4);
    let t = 0.02, gap = 0.27;
    for (let i = 0; i < n; i++) {
      const l = 0.085 + 0.03 * r(), k = 0.97 + 0.06 * r();
      note(out, rate, { at: t, length: l, pitch: [2300 * k, 3050 * k, 2850 * k], gain: 0.7 + 0.3 * r(), harmonics: [1, 0.22, 0.06], attack: 0.18, release: 0.4 });
      t += l + gap * (0.5 + 0.2 * r()); gap = Math.max(0.1, gap * 0.93);
    }
    return normalize(out);
  },
};
export default oystercatcher;
