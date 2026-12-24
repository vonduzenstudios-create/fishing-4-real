import { normalize, note, seconds, type CallDef } from '../synth';

/** The voice of the Amazon: a plain grey bird with a whip-crack whistle, "wee-wee-OOH". */
const piha: CallDef = {
  id: 'screaming-piha', distance: [35, 130], height: [6, 14], gain: 0.75, when: { dawn: 0.8, day: 1, dusk: 0.5, night: 0 },
  render(rate, r) {
    const out = seconds(rate, 2.3), k = 0.95 + 0.1 * r();
    const soft = 1 + Math.floor(r() * 2);
    for (let i = 0; i < soft; i++) note(out, rate, { at: i * 0.32, length: 0.2, pitch: [900 * k, 1250 * k, 980 * k], gain: 0.12, harmonics: [1, 0.3] });
    const at = soft * 0.32 + 0.12;
    note(out, rate, { at, length: 0.24, pitch: [1700 * k, 2300 * k, 4100 * k, 4500 * k], gain: 0.7, harmonics: [1, 0.12, 0.04], attack: 0.3, release: 0.12 });
    note(out, rate, { at: at + 0.3, length: 0.62, pitch: [2000 * k, 4700 * k, 4900 * k, 3300 * k, 2100 * k, 1700 * k], gain: 1, harmonics: [1, 0.14, 0.05], attack: 0.08, release: 0.35 });
    return normalize(out);
  },
};
export default piha;
