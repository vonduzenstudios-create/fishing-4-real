import { normalize, Resonator, seconds, type CallDef } from '../synth';

/** Pileated woodpecker: a deep roll on a hollow cypress that speeds up and dies away. */
const woodpecker: CallDef = {
  id: 'pileated-woodpecker', distance: [40, 150], height: [6, 16], gain: 0.4, when: { dawn: 0.9, day: 0.7, dusk: 0.3, night: 0 },
  render(rate, r) {
    const out = seconds(rate, 2.4), trunk = [new Resonator(rate, 210 + 60 * r(), 38), new Resonator(rate, 560 + 120 * r(), 90), new Resonator(rate, 1350, 380)];
    const knocks = 24 + Math.floor(r() * 6); let t = 0.02;
    for (let i = 0; i < knocks; i++) {
      const x = i / knocks, first = Math.floor(t * rate), hit = (0.5 + 0.5 * Math.sin(Math.PI * Math.min(x * 1.6 + 0.2, 1))) * (0.85 + 0.3 * r());
      for (let k = 0; k < rate * 0.004 && first + k < out.length; k++) out[first + k] += (r() * 2 - 1) * hit * (1 - k / (rate * 0.004));
      t += 0.082 - 0.03 * x;
    }
    for (let i = 0; i < out.length; i++) { const s = out[i]; out[i] = trunk[0].run(s) * 1.2 + trunk[1].run(s) + trunk[2].run(s) * 0.5; }
    return normalize(out);
  },
};
export default woodpecker;
