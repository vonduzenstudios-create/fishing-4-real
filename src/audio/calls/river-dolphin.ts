import { Resonator, normalize, seconds, type CallDef } from '../synth';

/** The breath of a pink river dolphin: a short wet puff, then air drawn back in. Played by the animal itself. */
const dolphin: CallDef = {
  id: 'river-dolphin', distance: [30, 80], height: [0, 0.2], gain: 0.4, when: { dawn: 1, day: 0.6, dusk: 1, night: 0.4 },
  render(rate, r) {
    const out = seconds(rate, 1.3), a = new Resonator(rate, 900, 1100), b = new Resonator(rate, 2600, 2200);
    for (let i = 0; i < out.length; i++) {
      const t = i / rate, puff = (1 - Math.exp(-t * 90)) * Math.exp(-t * 9), draw = t > 0.42 ? (t - 0.42) * 5 * Math.exp(-(t - 0.42) * 8) * 0.6 : 0, x = r() * 2 - 1;
      out[i] = a.run(x) * (puff + draw * 0.4) + b.run(x) * (puff * 0.5 + draw);
    }
    return normalize(out);
  },
};
export default dolphin;
