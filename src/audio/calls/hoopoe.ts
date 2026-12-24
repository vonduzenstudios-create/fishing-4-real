import { normalize, note, seconds, type CallDef } from '../synth';

/** Hoopoe: a hollow, low "hoop hoop hoop" that carries far. */
const hoopoe: CallDef = {
  id: 'hoopoe', distance: [40, 180], height: [2, 9], gain: 0.5, when: { dawn: 1, day: 0.45, dusk: 0.5, night: 0 },
  render(rate, r) {
    const n = 3 + Math.floor(r() * 2), out = seconds(rate, n * 0.21 + 0.3), f = 480 + 60 * r();
    for (let i = 0; i < n; i++) note(out, rate, { at: i * 0.21, length: 0.13, pitch: [f * 0.94, f, f * 0.9], gain: 1, harmonics: [1, 0.08, 0.04], attack: 0.2, release: 0.5, breath: 0.1 });
    return normalize(out);
  },
};
export default hoopoe;
