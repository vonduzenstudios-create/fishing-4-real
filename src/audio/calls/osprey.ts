import { normalize, note, seconds, type CallDef } from '../synth';

/** Osprey: a row of short, clear whistles that rise and then fade. */
const osprey: CallDef = {
  id: 'osprey', distance: [60, 220], height: [12, 40], gain: 0.45, when: { dawn: 0.8, day: 0.8, dusk: 0.6, night: 0 },
  render(rate, r) {
    const n = 6 + Math.floor(r() * 6), out = seconds(rate, n * 0.24 + 0.4), f = 2300 + r() * 300;
    let t = 0.02;
    for (let i = 0; i < n; i++) {
      const x = i / (n - 1), p = f * (0.9 + 0.22 * Math.sin(Math.PI * (0.15 + 0.7 * x)));
      note(out, rate, { at: t, length: 0.13, pitch: [p * 0.86, p * 1.08, p * 0.92], gain: 0.4 + 0.6 * Math.sin(Math.PI * (0.12 + 0.76 * x)), attack: 0.2, release: 0.45, harmonics: [1, 0.22, 0.06], breath: 0.12 });
      t += 0.18 + 0.06 * x + r() * 0.02;
    }
    return normalize(out);
  },
};
export default osprey;
