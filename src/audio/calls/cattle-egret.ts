import { normalize, note, Resonator, seconds, type CallDef } from '../synth';

/** Cattle egret: a dry, throaty "rick rack" on the way to the roost. */
const egret: CallDef = {
  id: 'cattle-egret', distance: [15, 90], height: [2, 12], gain: 0.35, when: { dawn: 0.9, day: 0.3, dusk: 1, night: 0.05 },
  render(rate, r) {
    const n = 2 + Math.floor(r() * 2), out = seconds(rate, n * 0.3 + 0.3), throat = new Resonator(rate, 950 + 250 * r(), 420), f = 150 + 40 * r();
    for (let i = 0; i < n; i++) note(out, rate, { at: i * 0.29, length: 0.19, pitch: [f, f * 1.15, f * 0.85], gain: 1, harmonics: [0.6, 0.8, 1, 0.9, 0.8, 0.7, 0.6, 0.5, 0.4], attack: 0.12, release: 0.4, vibrato: [58, 0.1], breath: 0.5 });
    for (let i = 0; i < out.length; i++) out[i] = throat.run(out[i]);
    return normalize(out);
  },
};
export default egret;
