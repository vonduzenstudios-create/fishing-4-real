import { normalize, note, Resonator, seconds, type CallDef } from '../synth';

/** Magellanic woodpecker: the loud double knock on a hollow beech that carries through a whole valley, sometimes with its nasal "pitioo". */
const woodpecker: CallDef = {
  id: 'magellanic-woodpecker', distance: [45, 130], height: [8, 25], gain: 0.7, when: { dawn: 0.8, day: 1, dusk: 0.5, night: 0 },
  render(rate, r) {
    const out = seconds(rate, 1.5), pitch = 420 + r() * 180, knock = (at: number, gain: number) => {
      const hollow = new Resonator(rate, pitch, 95), wood = new Resonator(rate, pitch * 2.63, 240), first = Math.floor(at * rate);
      for (let i = 0; i < rate * 0.16 && first + i < out.length; i++) {
        const hit = i < rate * 0.0022 ? (r() * 2 - 1) * (1 - i / (rate * 0.0022)) : 0;
        out[first + i] += (hollow.run(hit) + 0.6 * wood.run(hit) + hit * 0.2) * gain;
      }
    };
    knock(0.02, 1); knock(0.02 + 0.085 + r() * 0.02, 0.8);
    normalize(out);
    if (r() < 0.35) note(out, rate, { at: 0.75, length: 0.38, pitch: [900, 1500, 1350, 820], gain: 0.35, harmonics: [0.5, 1, 0.7, 0.4, 0.25], attack: 0.1, release: 0.4 });
    return normalize(out);
  },
};
export default woodpecker;
