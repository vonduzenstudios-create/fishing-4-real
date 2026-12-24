import { normalize, note, seconds, type CallDef } from '../synth';

/** White-throated toucan: yelps in a steady row, the first one long, "keeow, kyow, kyow". */
const toucan: CallDef = {
  id: 'toucan', distance: [50, 200], height: [18, 28], gain: 0.55, when: { dawn: 0.9, day: 0.5, dusk: 1, night: 0 },
  render(rate, r) {
    const n = 4 + Math.floor(r() * 5), out = seconds(rate, n * 0.52 + 0.5), k = 0.94 + 0.12 * r();
    for (let i = 0; i < n; i++) note(out, rate, { at: i * 0.5 + (i ? 0.12 : 0), length: i ? 0.27 : 0.44, pitch: [1050 * k, 1750 * k, 1500 * k, 1000 * k], gain: 0.8 + 0.2 * r(), harmonics: [1, 0.55, 0.2, 0.08], attack: 0.12, release: 0.45, breath: 0.15 });
    return normalize(out);
  },
};
export default toucan;
