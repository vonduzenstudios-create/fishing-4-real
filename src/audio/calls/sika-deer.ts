import { normalize, note, seconds, type CallDef } from '../synth';

/** Sika stag in the rut: a long whistle that climbs, breaks and sinks into a moan. Poets have used it as the sound of autumn for a thousand years. */
const sikaDeer: CallDef = {
  id: 'sika-deer', distance: [120, 320], height: [15, 60], gain: 0.75, when: { dawn: 1, day: 0.15, dusk: 1, night: 0.7 },
  render(rate, r) {
    const n = 1 + Math.floor(r() * 3), out = seconds(rate, n * 3.6 + 0.3), k = 0.93 + 0.14 * r();
    for (let i = 0; i < n; i++) {
      const at = i * 3.5, top = (1650 + 500 * r()) * k;
      note(out, rate, { at, length: 1.7, pitch: [560 * k, 900 * k, top * 0.9, top, top * 0.96], gain: 1, harmonics: [1, 0.42, 0.2, 0.08], attack: 0.18, release: 0.06, vibrato: [6.5, 0.012], breath: 0.2 });
      // The voice breaks and falls.
      note(out, rate, { at: at + 1.66, length: 1.25, pitch: [top * 0.62, top * 0.5, 480 * k, 330 * k], gain: 0.75, harmonics: [1, 0.7, 0.45, 0.25, 0.1], attack: 0.04, release: 0.55, vibrato: [11, 0.02], breath: 0.35 });
    }
    return normalize(out);
  },
};
export default sikaDeer;
