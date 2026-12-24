import { normalize, note, seconds, type CallDef } from '../synth';

/** Brown dipper: a hard "bzeet, bzeet" as it flies low over the stream, pitched above the noise of the water. */
const brownDipper: CallDef = {
  id: 'brown-dipper', distance: [8, 40], height: [0.4, 1.5], gain: 0.3, when: { dawn: 1, day: 0.8, dusk: 0.6, night: 0 },
  render(rate, r) {
    const n = 2 + Math.floor(r() * 4), out = seconds(rate, n * 0.34 + 0.3);
    let at = 0;
    for (let i = 0; i < n; i++) {
      const f = 5200 + r() * 500;
      note(out, rate, { at, length: 0.11, pitch: [f * 0.94, f * 1.05, f * 0.97], gain: 0.8 + 0.2 * r(), harmonics: [1, 0.3], attack: 0.08, release: 0.4, vibrato: [95, 0.05], breath: 0.25 });
      at += 0.2 + r() * 0.14;
    }
    return normalize(out);
  },
};
export default brownDipper;
