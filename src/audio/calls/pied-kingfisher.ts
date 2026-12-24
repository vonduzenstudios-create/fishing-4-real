import { normalize, note, seconds, type CallDef } from '../synth';

/** Pied kingfisher: sharp, quick chirps while it hovers over the water. */
const kingfisher: CallDef = {
  id: 'pied-kingfisher', distance: [15, 80], height: [2, 7], gain: 0.4, when: { dawn: 0.8, day: 0.8, dusk: 0.6, night: 0 },
  render(rate, r) {
    const n = 5 + Math.floor(r() * 7), out = seconds(rate, n * 0.14 + 0.4), k = 0.95 + 0.1 * r();
    let at = 0;
    for (let i = 0; i < n; i++) { note(out, rate, { at, length: 0.07, pitch: [3300 * k, 4300 * k, 3500 * k], gain: 0.6 + 0.4 * r(), harmonics: [1, 0.25, 0.08], attack: 0.15, release: 0.5, breath: 0.1 }); at += 0.1 + 0.05 * r(); }
    return normalize(out);
  },
};
export default kingfisher;
