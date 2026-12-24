import { normalize, note, Resonator, seconds, type CallDef } from '../synth';

/** Tūī: two liquid notes, then clicks, a wheeze and a chuckle, because it has two voice boxes and uses both. */
const tui: CallDef = {
  id: 'tui', distance: [14, 70], height: [5, 16], gain: 0.45, when: { dawn: 1, day: 0.7, dusk: 0.9, night: 0.03 },
  render(rate, r) {
    const out = seconds(rate, 3), k = 0.94 + 0.12 * r(); let t = 0.02;
    for (let i = 0; i < 2 + Math.floor(r() * 2); i++) { const f = [1180, 1570, 1320, 1760][Math.floor(r() * 4)] * k; note(out, rate, { at: t, length: 0.3, pitch: [f * 0.96, f, f], gain: 0.9, harmonics: [1, 0.22, 0.1], attack: 0.08, release: 0.6 }); t += 0.34; }
    const throat = new Resonator(rate, 3300 * k, 260);
    for (let i = 0; i < 3 + Math.floor(r() * 3); i++) {
      const first = Math.floor(t * rate);
      for (let j = 0; j < rate * 0.03; j++) out[first + j] += throat.run(j < 12 ? (r() * 2 - 1) * 5 : 0) * Math.exp(-j / (rate * 0.006));
      t += 0.075 + 0.03 * r();
    }
    note(out, rate, { at: t + 0.05, length: 0.42, pitch: [2500 * k, 3100 * k, 2700 * k], gain: 0.3, harmonics: [1, 0.5, 0.4], vibrato: [68, 0.09], breath: 0.7, attack: 0.3, release: 0.4 });
    for (let i = 0; i < 4; i++) note(out, rate, { at: t + 0.55 + i * 0.1, length: 0.085, pitch: [900 * k, 620 * k], gain: 0.55, harmonics: [1, 0.5, 0.25, 0.1], attack: 0.1, release: 0.5 });
    return normalize(out);
  },
};
export default tui;
