import { normalize, note, Resonator, seconds, type CallDef } from '../synth';

/** Barred owl, the voice of every southern swamp: "who cooks for you, who cooks for you all". */
const owl: CallDef = {
  id: 'barred-owl', distance: [40, 160], height: [6, 14], gain: 0.5, when: { dawn: 0.8, day: 0.12, dusk: 1, night: 0.9 },
  render(rate, r) {
    const f = 330 + 40 * r(), beats: [at: number, length: number, pitch: number[], gain: number][] = [[0, 0.17, [1, 1.05], 0.6], [0.29, 0.17, [1.02, 1.08], 0.7], [0.62, 0.13, [1.05, 1.1], 0.7], [0.8, 0.34, [1.12, 1.16, 0.86], 1]];
    const again = 1.62, out = seconds(rate, 3.7), chest = new Resonator(rate, f * 1.1, 260);
    for (const [o, last] of [[0, false], [again, true]] as const) for (const [i, [at, length, pitch, gain]] of beats.entries()) {
      const drawl = last && i === 3;
      note(out, rate, { at: o + at, length: drawl ? 0.95 : length, pitch: (drawl ? [1.12, 1.2, 1.02, 0.78, 0.66] : pitch).map((p) => p * f), gain, harmonics: [1, 0.35, 0.16, 0.06], attack: drawl ? 0.08 : 0.2, release: 0.4, breath: 0.12, vibrato: drawl ? [17, 0.035] : undefined });
    }
    for (let i = 0; i < out.length; i++) out[i] = 0.45 * out[i] + 0.55 * chest.run(out[i]);
    return normalize(out);
  },
};
export default owl;
