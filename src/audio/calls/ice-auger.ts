import { normalize, Resonator, seconds, swell, type CallDef } from '../synth';

/** Half a second of a power auger that bites into ice. Pieces overlap while the player drills. No location calls it by itself. */
const auger: CallDef = {
  id: 'ice-auger', distance: [1, 1], height: [1, 1], gain: 0.55, when: { dawn: 1, day: 1, dusk: 1, night: 1 },
  render(rate, r) {
    const out = seconds(rate, 0.62), pipe = new Resonator(rate, 310, 160), shell = new Resonator(rate, 1250, 700), chips = new Resonator(rate, 4200, 2600);
    let phase = 0;
    for (let i = 0; i < out.length; i++) {
      const t = i / rate, x = i / out.length;
      // A small two-stroke at 5400 turns a minute: one pulse per turn, never twice the same.
      const before = Math.floor(phase); phase += (90 * (1 + 0.02 * Math.sin(t * 31))) / rate;
      const pulse = Math.floor(phase) > before ? 0.8 + 0.4 * r() : 0, hiss = r() * 2 - 1, bite = 0.6 + 0.4 * Math.sin(6.2832 * 8 * t);
      out[i] = (pipe.run(pulse * 14 + hiss * 0.1) + 0.5 * shell.run(pulse * 9 + hiss * 0.25) + 0.22 * bite * chips.run(hiss)) * swell(x, 0.16, 0.2);
    }
    return normalize(out);
  },
};
export default auger;
