import { normalize, note, seconds, type CallDef } from '../synth';

/** Black-faced ibis, the bandurria: a run of short metallic honks from a pair that flies up the valley. */
const ibis: CallDef = {
  id: 'black-faced-ibis', distance: [50, 160], height: [15, 45], gain: 0.5, when: { dawn: 1, day: 0.6, dusk: 0.9, night: 0 },
  render(rate, r) {
    const n = 4 + Math.floor(r() * 5), gap = 0.19 + r() * 0.05, out = seconds(rate, n * gap + 0.6), k = 0.92 + 0.16 * r();
    let at = 0.02;
    for (let i = 0; i < n; i++) {
      // Two birds, a little apart in pitch and never quite together.
      const f = (i % 2 ? 640 : 700) * k * (0.97 + 0.06 * r());
      note(out, rate, { at, length: 0.13, pitch: [f * 0.92, f * 1.08, f * 0.9], gain: 0.6 + 0.4 * r(), harmonics: [0.55, 1, 0.85, 0.5, 0.45, 0.2, 0.15], attack: 0.08, release: 0.45, breath: 0.12 });
      at += gap * (0.85 + 0.4 * r());
    }
    return normalize(out);
  },
};
export default ibis;
