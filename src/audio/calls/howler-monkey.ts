import { clamp, lerp } from '../../core/math';
import { normalize, Resonator, seconds, swell, type CallDef } from '../synth';

/** Red howler monkeys. Grunts that run together into a long roar, like wind through a tunnel, heard over kilometres. */
const howler: CallDef = {
  id: 'howler-monkey', distance: [140, 420], height: [15, 25], gain: 1, when: { dawn: 1, day: 0.12, dusk: 0.45, night: 0.05 },
  render(rate, r) {
    const length = 15 + r() * 6, out = seconds(rate, length + 0.5);
    for (let m = 0; m < 3; m++) {
      const size = 0.88 + 0.24 * r(), start = m * (0.8 + r() * 1.5);
      const throat = [[330, 90, 1], [620, 150, 0.8], [1050, 260, 0.45], [1900, 500, 0.12]].map(([f, w, g]) => ({ res: new Resonator(rate, f * size, w), g }));
      const pieces: [at: number, length: number, gain: number][] = [];
      for (let t = start, gap = 0.62; t < length - 1; ) {
        const roar = gap < 0.2, l = roar ? 2.2 + r() * 2.4 : 0.22 + r() * 0.12;
        pieces.push([t, Math.min(l, length - t), roar ? 1 : 0.55]);
        t += l + (roar ? 0.25 + r() * 0.5 : gap); gap *= 0.82;
      }
      let phase = 0, wander = 0;
      for (const [at, l, gain] of pieces) for (let i = 0, n = Math.floor(l * rate), o = Math.floor(at * rate); i < n && o + i < out.length; i++) {
        const x = i / n;
        wander += (r() - 0.5) * 0.02 - wander * 0.0006;
        phase += (lerp(72, 96, swell(x, 0.4, 0.5)) * size * (1 + wander)) / rate;
        // Rough voice: a sharp pulse per cycle and much breath.
        const cycle = phase % 1, source = (cycle < 0.16 ? 1 - cycle / 0.08 : 0) * 0.9 + (r() * 2 - 1) * lerp(0.3, 0.75, clamp(cycle * 1.4));
        let s = 0;
        for (const q of throat) s += q.res.run(source) * q.g;
        out[o + i] += s * gain * swell(x, 0.18, 0.4);
      }
    }
    return normalize(out);
  },
};
export default howler;
