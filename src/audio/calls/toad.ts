import { normalize, note, seconds, type CallDef } from '../synth';

/** A big toad at the waterline: a low purring trill that goes on for seconds. */
const toad: CallDef = {
  id: 'toad', distance: [15, 70], height: [0, 0.5], gain: 0.3, when: { dawn: 0.2, day: 0, dusk: 0.7, night: 1 },
  render(rate, r) {
    const length = 4 + r() * 5, out = seconds(rate, length), f = 560 + r() * 90, pulses = 14 + r() * 2;
    for (let i = 0; i < length * pulses - 1; i++) note(out, rate, { at: i / pulses, length: 0.058, pitch: [f * 0.97, f * 1.02, f], gain: Math.min(1, 0.3 + i * 0.08), harmonics: [1, 0.18, 0.05], attack: 0.3, release: 0.6 });
    return normalize(out);
  },
};
export default toad;
