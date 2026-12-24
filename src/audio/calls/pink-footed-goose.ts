import { normalize, note, seconds, type CallDef } from '../synth';

/** Pink-footed goose: a flock in flight that talks all the time, high "wink-wink" among nasal cackles. */
const pinkFootedGoose: CallDef = {
  id: 'pink-footed-goose', distance: [80, 400], height: [40, 90], gain: 0.5, when: { dawn: 1, day: 0.6, dusk: 1, night: 0.2 },
  render(rate, r) {
    const out = seconds(rate, 3.1);
    for (let bird = 0; bird < 6; bird++) {
      const f = 480 + r() * 260, high = r() < 0.4; let t = r() * 1.6;
      for (let i = 0, n = 2 + Math.floor(r() * 2); i < n && t < 2.5; i++) {
        const l = high ? 0.12 : 0.17, p = f * (high ? 1.7 : 1) * (0.97 + 0.06 * r());
        note(out, rate, { at: t, length: l, pitch: [p * 0.78, p * 1.12, p * 1.04, p * 0.85], gain: 0.35 + 0.5 * r(), attack: 0.12, release: 0.4, harmonics: high ? [1, 0.55, 0.25, 0.1] : [0.6, 1, 0.75, 0.6, 0.35, 0.2], breath: 0.2 });
        t += l + 0.05 + 0.08 * r();
      }
    }
    return normalize(out);
  },
};
export default pinkFootedGoose;
