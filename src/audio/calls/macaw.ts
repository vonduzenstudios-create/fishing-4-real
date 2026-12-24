import { normalize, Resonator, seconds, swell, type CallDef } from '../synth';

/** A pair of macaws in flight: harsh, loud "raaak", answered at once. */
const macaw: CallDef = {
  id: 'macaw', distance: [40, 180], height: [25, 45], gain: 0.6, when: { dawn: 0.9, day: 0.5, dusk: 1, night: 0 },
  render(rate, r) {
    const calls = 3 + Math.floor(r() * 4), out = seconds(rate, calls * 0.75 + 0.8);
    let t = 0.02;
    for (let c = 0; c < calls; c++) {
      const other = c % 2 ? 1.12 : 1, l = 0.34 + r() * 0.26, n = Math.floor(l * rate), o = Math.floor(t * rate), f0 = (430 + r() * 60) * other;
      const throat = [[1250, 260, 1], [2350, 420, 0.9], [3700, 700, 0.45]].map(([f, w, g]) => ({ res: new Resonator(rate, f * other, w), g }));
      let phase = 0;
      for (let i = 0; i < n && o + i < out.length; i++) {
        const x = i / n; phase += (f0 * (1.12 - 0.25 * x) * (1 + 0.05 * Math.sin((6.2832 * 74 * i) / rate))) / rate;
        const src = (phase % 1) * 2 - 1 + (r() - 0.5) * 0.9; let s = 0;
        for (const q of throat) s += q.res.run(src) * q.g;
        out[o + i] += s * swell(x, 0.08, 0.35) * (0.75 + 0.25 * Math.sin((6.2832 * 74 * i) / rate));
      }
      t += l * (0.75 + r() * 0.8);
    }
    return normalize(out);
  },
};
export default macaw;
