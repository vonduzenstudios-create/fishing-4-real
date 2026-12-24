import { normalize, note, seconds, type CallDef } from '../synth';

/** Herring gull: a few long notes, then a run of falling "kyow-kyow-kyow", or single mews. */
const gull: CallDef = {
  id: 'herring-gull', distance: [25, 220], height: [5, 40], gain: 0.5, when: { dawn: 1, day: 0.7, dusk: 0.9, night: 0.6 },
  render(rate, r) {
    const size = 0.9 + 0.2 * r(), harmonics = [0.55, 1, 0.75, 0.4, 0.22, 0.1], long = r() < 0.5, n = long ? 5 + Math.floor(r() * 6) : 1 + Math.floor(r() * 3);
    const out = seconds(rate, long ? 1.4 + n * 0.36 : n * 0.95 + 0.2);
    let t = 0.03;
    if (long) for (let i = 0; i < 2; i++) { const l = 0.42 + 0.1 * r(); note(out, rate, { at: t, length: l, pitch: [620 * size, 860 * size, 830 * size, 690 * size], gain: 0.55 + 0.2 * i, harmonics, vibrato: [27, 0.02], breath: 0.25, attack: 0.2, release: 0.3 }); t += l + 0.12; }
    for (let i = 0; i < n; i++) {
      const l = long ? 0.24 : 0.5 + 0.2 * r(), k = size * (long ? 1.12 - 0.02 * i : 1);
      note(out, rate, { at: t, length: l, pitch: [760 * k, 1080 * k, 960 * k, 720 * k, 560 * k], gain: 1 - (long ? 0.05 * i : 0), harmonics, vibrato: [31, 0.018], breath: 0.22, attack: 0.1, release: 0.35 });
      t += long ? l + 0.1 : l + 0.25;
    }
    return normalize(out);
  },
};
export default gull;
