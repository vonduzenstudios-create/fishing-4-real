import { normalize, note, seconds, type CallDef } from '../synth';

/** Greater crested tern: a harsh, rasping "kirrik", once or in a short row. */
const crestedTern: CallDef = {
  id: 'crested-tern', distance: [20, 140], height: [4, 22], gain: 0.34, when: { dawn: 1, day: 0.8, dusk: 0.8, night: 0 },
  render(rate, r) {
    const n = 1 + Math.floor(r() * 4), out = seconds(rate, n * 0.42 + 0.4), f = 1950 + r() * 250;
    let t = 0.02;
    for (let i = 0; i < n; i++) {
      const k = 0.96 + 0.08 * r();
      note(out, rate, { at: t, length: 0.075, pitch: [f * k * 0.86, f * k * 1.05], gain: 0.7, attack: 0.15, release: 0.3, harmonics: [0.6, 1, 0.7, 0.4, 0.2], vibrato: [95, 0.05], breath: 0.3 });
      note(out, rate, { at: t + 0.09, length: 0.19, pitch: [f * k * 1.12, f * k * 1.18, f * k * 0.92], gain: 1, attack: 0.08, release: 0.5, harmonics: [0.6, 1, 0.75, 0.45, 0.25], vibrato: [88, 0.06], breath: 0.34 });
      t += 0.36 + r() * 0.12;
    }
    return normalize(out);
  },
};
export default crestedTern;
