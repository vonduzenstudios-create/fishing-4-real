import { normalize, Resonator, seconds, type CallDef } from '../synth';
import { smoothstep } from '../../core/math';

/** No animal: water that falls between boulders into a deep pool. Pieces of 4.6 s fade into each other when one starts every 3.1 s. */
const mountainCascade: CallDef = {
  id: 'mountain-cascade', distance: [5, 40], height: [0, 2], gain: 0.62, when: { dawn: 1, day: 1, dusk: 1, night: 1 },
  render(rate, r) {
    const out = seconds(rate, 4.6), body = [[95, 90, 1.5], [260, 260, 1.1], [620, 600, 0.75], [1500, 1500, 0.42], [3600, 3200, 0.2]].map(([f, w, g]) => ({ v: new Resonator(rate, f, w), g, p: r() * 6.28 }));
    for (let i = 0; i < out.length; i++) {
      const t = i / rate, n = r() * 2 - 1;
      for (const b of body) out[i] += b.v.run(n) * b.g * (1 + 0.22 * Math.sin(t * 2.7 + b.p) * Math.sin(t * 7.1 + b.p * 2));
    }
    // Bubbles that ring as they close.
    for (let k = 0; k < 130; k++) {
      const at = Math.floor(r() * (out.length - rate * 0.1)), f = 280 + r() * r() * 1900, len = Math.floor(rate * (0.02 + r() * 0.05)), g = 0.2 * r();
      for (let i = 0; i < len; i++) out[at + i] += g * Math.sin((6.2832 * f * (1 + (0.35 * i) / len) * i) / rate) * Math.exp((-4 * i) / len) * smoothstep(0, 0.1, i / len);
    }
    for (let i = 0; i < out.length; i++) { const t = i / rate; out[i] *= Math.sqrt(smoothstep(0, 1.5, t) * (1 - smoothstep(3.1, 4.6, t))); }
    return normalize(out);
  },
};
export default mountainCascade;
