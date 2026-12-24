import { normalize, note, seconds, type CallDef } from '../synth';

/** Common potoo on a moonlit night: sad, slow whistles that step down and fade. */
const potoo: CallDef = {
  id: 'potoo', distance: [40, 140], height: [8, 18], gain: 0.4, when: { dawn: 0.15, day: 0, dusk: 0.4, night: 1 },
  render(rate, r) {
    const out = seconds(rate, 4.6), k = 0.95 + 0.1 * r(), steps = [1240, 1010, 850, 730, 640];
    let t = 0;
    steps.slice(0, 4 + Math.floor(r() * 2)).forEach((f, i) => { const l = 0.72 - i * 0.07; note(out, rate, { at: t, length: l, pitch: [f * k * 0.97, f * k * 1.03, f * k * 0.9], gain: 0.9 - i * 0.14, harmonics: [1, 0.08], attack: 0.2, release: 0.5, breath: 0.12 }); t += l + 0.17; });
    return normalize(out);
  },
};
export default potoo;
