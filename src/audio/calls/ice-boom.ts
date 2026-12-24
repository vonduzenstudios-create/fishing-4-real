import { lerp } from '../../core/math';
import { normalize, seconds, type CallDef } from '../synth';

/**
 * Lake ice that cracks as it grows and warms. High notes travel faster through a thin plate than low ones, so a crack far away
 * arrives as a falling whistle, followed by a deep boom.
 */
const boom: CallDef = {
  id: 'ice-boom', distance: [60, 420], height: [0, 0.2], gain: 0.75, when: { dawn: 1, day: 0.55, dusk: 1, night: 0.9 },
  render(rate, r) {
    const out = seconds(rate, 4.5), cracks = 1 + Math.floor(r() * 3);
    for (let k = 0; k < cracks; k++) {
      const at = k ? 0.15 + r() * 1.4 : 0.02, far = lerp(0.05, 0.22, r()), gain = k ? 0.3 + 0.4 * r() : 1;
      let phase = 0;
      // f(t) = (far / t)^2, from the group speed of a bending plate.
      for (let i = 1, n = Math.floor(rate * 1.6); i < n; i++) {
        const t = i / rate, f = Math.min(7000, 90 + 900 * Math.pow(far / (t + far * 0.33), 2)), o = Math.floor(at * rate) + i;
        phase += (6.2832 * f) / rate;
        if (o < out.length) out[o] += gain * (Math.sin(phase) + 0.35 * Math.sin(phase * 1.51 + 1)) * Math.min(1, t * 60) * Math.exp(-t * lerp(2.6, 4.5, f / 7000)) * 0.6;
      }
      const low = 38 + r() * 26; let p2 = 0;
      for (let i = 0, n = Math.floor(rate * 2.6); i < n; i++) {
        const t = i / rate, o = Math.floor((at + far * 0.6) * rate) + i;
        p2 += (6.2832 * low * (1 + 0.5 * Math.exp(-t * 9))) / rate;
        if (o < out.length) out[o] += gain * Math.sin(p2 + 0.6 * Math.sin(p2 * 0.5)) * Math.min(1, t * 25) * Math.exp(-t * 1.9) * 0.9;
      }
    }
    return normalize(out);
  },
};
export default boom;
