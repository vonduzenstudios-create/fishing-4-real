import { normalize, Resonator, seconds, swell, type CallDef } from '../synth';

/** A tall waterfall from afar: a deep, uneven roar. Nine seconds that fade in and out, so that a location can overlap them. */
const roar: CallDef = {
  id: 'waterfall-roar', distance: [400, 700], height: [5, 20], gain: 1, when: { dawn: 0, day: 0, dusk: 0, night: 0 },
  render(rate, r) {
    const out = seconds(rate, 9), low = new Resonator(rate, 95, 110), mid = new Resonator(rate, 260, 300), high = new Resonator(rate, 720, 900), a = r() * 6, b = r() * 6;
    for (let i = 0; i < out.length; i++) {
      const t = i / rate, n = r() * 2 - 1;
      const gust = 1 + 0.18 * Math.sin(t * 1.7 + a) + 0.12 * Math.sin(t * 3.9 + b);
      out[i] = (low.run(n) * 1.5 + mid.run(n) * gust + high.run(n) * 0.5 * gust) * Math.sqrt(swell(t / 9, 0.33, 0.33));
    }
    return normalize(out);
  },
};
export default roar;
