import { normalize, Resonator, seconds, type CallDef } from '../synth';

/** Southern leopard frog, which calls in the cool months: a rubbery chuckle, like a thumb on a wet balloon. */
const frog: CallDef = {
  id: 'leopard-frog', distance: [6, 50], height: [0, 0.3], gain: 0.2, when: { dawn: 0.6, day: 0.1, dusk: 0.8, night: 1 },
  render(rate, r) {
    const pulses = 9 + Math.floor(r() * 10), gap = 0.055 + 0.02 * r(), out = seconds(rate, pulses * gap + 0.3), f = 900 + 350 * r(), sac = new Resonator(rate, f, 130), low = new Resonator(rate, f * 0.45, 110);
    for (let i = 0; i < pulses; i++) {
      const first = Math.floor((0.01 + i * gap * (1 + 0.12 * Math.sin(i * 1.3))) * rate), hit = 0.4 + 0.6 * Math.sin(Math.PI * Math.min((i + 1) / pulses + 0.1, 1));
      for (let k = 0; k < rate * 0.006 && first + k < out.length; k++) out[first + k] += Math.sin((k / rate) * 6.2832 * f * (1 + (0.3 * k) / rate)) * hit * (1 - k / (rate * 0.006));
    }
    for (let i = 0; i < out.length; i++) { const s = out[i]; out[i] = sac.run(s) + 0.7 * low.run(s); }
    return normalize(out);
  },
};
export default frog;
