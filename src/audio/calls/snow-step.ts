import { clamp } from '../../core/math';
import { normalize, Resonator, seconds, type CallDef } from '../synth';

/** A boot in cold snow: grains that break and squeak under the sole. The game plays it while the player walks on ice. */
const step: CallDef = {
  id: 'snow-step', distance: [1, 1], height: [0, 0], gain: 0.16, when: { dawn: 1, day: 1, dusk: 1, night: 1 },
  render(rate, r) {
    const out = seconds(rate, 0.42), body = new Resonator(rate, 420 + 120 * r(), 500), squeak = new Resonator(rate, 1500 + 500 * r(), 380), air = new Resonator(rate, 5200, 3500);
    for (let i = 0; i < out.length; i++) {
      const x = i / out.length;
      // Heel, then the ball of the foot.
      const press = Math.exp(-(((x - 0.2) / 0.11) ** 2)) + 0.75 * Math.exp(-(((x - 0.58) / 0.15) ** 2));
      const grain = r() < 0.02 + 0.16 * clamp(press) ? (r() * 2 - 1) * press : 0;
      out[i] = body.run(grain * 2) + 0.8 * squeak.run(grain * 1.6) + 0.4 * air.run(grain);
    }
    return normalize(out);
  },
};
export default step;
