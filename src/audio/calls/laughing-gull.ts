import { normalize, note, seconds, type CallDef } from '../synth';

/** Laughing gull: a run of nasal "ha-ha-ha", first quick, then slow and falling. */
const laughingGull: CallDef = {
  id: 'laughing-gull', distance: [35, 160], height: [4, 25], gain: 0.4, when: { dawn: 1, day: 0.7, dusk: 0.8, night: 0 },
  render(rate, r) {
    const quick = 4 + Math.floor(r() * 4), slow = 2 + Math.floor(r() * 3), out = seconds(rate, quick * 0.17 + slow * 0.5 + 0.5), f = 900 + r() * 140;
    let t = 0.02;
    for (let i = 0; i < quick + slow; i++) {
      const long = i >= quick, l = long ? 0.34 + 0.05 * r() : 0.11, p = f * (long ? 1.06 - 0.03 * (i - quick) : 0.95 + 0.02 * i);
      note(out, rate, { at: t, length: l, pitch: [p * 0.8, p * 1.12, p * 1.05, p * 0.78], gain: long ? 1 : 0.65, attack: 0.12, release: 0.35, harmonics: [0.55, 1, 0.8, 0.5, 0.25, 0.12], vibrato: [31, 0.025], breath: 0.22 });
      t += long ? l + 0.12 : 0.165;
    }
    return normalize(out);
  },
};
export default laughingGull;
