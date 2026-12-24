import { normalize, note, seconds, type CallDef } from '../synth';

/** Laughing dove: a soft, bubbling "coo coo croo-doo coo", the sound of every Egyptian garden. */
const dove: CallDef = {
  id: 'laughing-dove', distance: [15, 90], height: [3, 11], gain: 0.4, when: { dawn: 1, day: 0.7, dusk: 0.8, night: 0 },
  render(rate, r) {
    const out = seconds(rate, 2.1), k = 0.95 + 0.1 * r(), beats: [number, number, number][] = [[0, 0.15, 540], [0.24, 0.17, 570], [0.5, 0.2, 660], [0.74, 0.17, 640], [0.98, 0.3, 560]];
    for (const [at, length, f] of beats) note(out, rate, { at: at * (0.96 + 0.08 * r()), length, pitch: [f * 0.93 * k, f * k, f * 0.96 * k], gain: 0.75 + 0.25 * r(), harmonics: [1, 0.16, 0.05], attack: 0.25, release: 0.45, vibrato: [24, 0.02], breath: 0.12 });
    return normalize(out);
  },
};
export default dove;
