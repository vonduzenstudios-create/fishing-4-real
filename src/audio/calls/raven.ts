import { clamp, lerp } from '../../core/math';
import { normalize, Resonator, seconds, swell, type CallDef } from '../synth';

/** Common raven: two to four deep, rolling croaks. The bird that stays all winter. */
const raven: CallDef = {
  id: 'raven', distance: [60, 260], height: [12, 40], gain: 0.6, when: { dawn: 0.8, day: 0.8, dusk: 0.4, night: 0 },
  render(rate, r) {
    const n = 2 + Math.floor(r() * 3), out = seconds(rate, n * 0.48 + 0.4), pitch = 165 + 60 * r();
    const throat = [[760, 160, 1], [1320, 220, 0.9], [2500, 420, 0.35]].map(([f, w, g]) => ({ res: new Resonator(rate, f, w), g }));
    let phase = 0;
    for (let k = 0; k < n; k++) for (let i = 0, l = Math.floor((0.3 + 0.05 * r()) * rate), o = Math.floor((0.03 + k * 0.47) * rate); i < l && o + i < out.length; i++) {
      const x = i / l; phase += (pitch * lerp(1.08, 0.86, x)) / rate;
      const c = phase % 1, roll = 0.55 + 0.45 * Math.sin(6.2832 * 38 * (i / rate)), source = (c < 0.2 ? 1 - c / 0.1 : 0) + (r() * 2 - 1) * 0.35 * clamp(1 - c);
      let s = 0; for (const q of throat) s += q.res.run(source) * q.g;
      out[o + i] += s * roll * swell(x, 0.12, 0.35);
    }
    return normalize(out);
  },
};
export default raven;
