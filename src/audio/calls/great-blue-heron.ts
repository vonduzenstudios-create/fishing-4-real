import { normalize, note, Resonator, seconds, type CallDef } from '../synth';

/** Great blue heron: a harsh, broken croak when something comes too close. */
const heron: CallDef = {
  id: 'great-blue-heron', distance: [25, 110], height: [1, 8], gain: 0.42, when: { dawn: 0.8, day: 0.5, dusk: 1, night: 0.4 },
  render(rate, r) {
    const n = 1 + Math.floor(r() * 3), out = seconds(rate, n * 0.62 + 0.35), throat = new Resonator(rate, 760 + 160 * r(), 500), f = 95 + 25 * r();
    for (let i = 0; i < n; i++) note(out, rate, { at: i * 0.62, length: 0.42 - 0.07 * i, pitch: [f * 0.9, f * 1.25, f, f * 0.75], gain: 1 - 0.2 * i, harmonics: [0.4, 0.6, 0.9, 1, 1, 0.9, 0.9, 0.7, 0.7, 0.6, 0.5, 0.4], attack: 0.06, release: 0.4, vibrato: [41, 0.16], breath: 0.7 });
    for (let i = 0; i < out.length; i++) out[i] = throat.run(out[i]) + 0.12 * out[i];
    return normalize(out);
  },
};
export default heron;
