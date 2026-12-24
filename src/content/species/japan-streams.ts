import type { SpeciesDef } from '../types';

/** Fish of cold streams in the mountains of Honshu. */
const japanStreams: SpeciesDef[] = [
  {
    // The masu salmon that never goes to sea. It keeps the parr marks of a young salmon all its life.
    id: 'yamame', name: 'Yamame', latin: 'Oncorhynchus masou',
    weight: { common: 0.16, trophy: 0.5, record: 1.6 }, lengthK: 0.44,
    look: {
      depth: 0.235, width: 0.11, snout: 0.5, tailFork: 0.45, back: '#59603f', flank: '#cfc6a6', belly: '#f1ece0', finColor: '#b39a63', shine: 0.72, adipose: true,
      spots: { color: '#1d1f18', density: 0.55, size: 0.42, from: 0.62 }, stripe: { color: '#d08a72', width: 0.14, strength: 0.4 },
      marks: [{ type: 'bars', color: '#4c5f6c', count: 9, width: 0.5, strength: 0.72, from: 0.24, to: 0.86, down: 0.34 }],
    },
    depth: { min: 0.35, max: 2.6, column: 0.5 }, temp: { min: 6, max: 17 },
    activity: { dawn: 1, day: 0.7, dusk: 1, night: 0.1 },
    diet: { spinner: 0.74, spoon: 0.72, crankbait: 0.7, jig: 0.45, fly: 1, insect: 1, eggs: 1, worm: 0.95 },
    retrieve: { speed: 0.8, tolerance: 0.45 }, wariness: 0.6,
    fight: { power: 15, stamina: 16, speed: 3.4, jumps: 0.45, headshake: 0.7 }, value: { credits: 130, xp: 190 },
    // It takes and lets go in a blink, and it rolls on the line to get free.
    behaviour: { bite: 'inhale', mouth: 0.35, schooling: 0.35, retrieves: { twitch: 1.4, stopGo: 1.15, crawl: 0.7 }, moves: { roll: 0.7, shake: 0.5, run: 0.5, jump: 0.25 } },
  },
  {
    // White-spotted char. The highest fish in the river, always beside a stone.
    id: 'iwana', name: 'Iwana', latin: 'Salvelinus leucomaenis',
    weight: { common: 0.24, trophy: 0.9, record: 2.8 }, lengthK: 0.44,
    look: {
      depth: 0.205, width: 0.125, snout: 0.45, tailFork: 0.15, back: '#4a4a37', flank: '#8d8464', belly: '#e2b777', finColor: '#a87a45', leadingEdge: '#f2ece0', shine: 0.35, adipose: true, mouth: 0.1,
      spots: { color: '#e4dcc0', density: 0.75, size: 0.62, from: 0.3 },
      marks: [{ type: 'blotches', color: '#36382a', size: 0.05, density: 0.35, strength: 0.35, down: 0.6 }],
    },
    depth: { min: 0.4, max: 3, column: 0.9 }, temp: { min: 4, max: 15 },
    activity: { dawn: 1, day: 0.55, dusk: 1, night: 0.6 },
    diet: { spinner: 0.64, spoon: 0.68, crankbait: 0.8, jig: 0.75, fly: 0.85, insect: 0.95, worm: 1, eggs: 0.75, baitfish: 0.9 },
    retrieve: { speed: 0.55, tolerance: 0.45 }, wariness: 0.4,
    fight: { power: 15, stamina: 24, speed: 2.7, jumps: 0.05, headshake: 0.8 }, value: { credits: 120, xp: 180 },
    // It wants to be back under its stone.
    behaviour: { bite: 'slam', mouth: 0.6, schooling: 0.05, curiosity: 0.55, retrieves: { crawl: 1.3, liftDrop: 1.2, twitch: 1.1 }, moves: { bulldog: 0.85, dive: 0.6, shake: 0.5, jump: 0.03 } },
  },
  {
    id: 'ugui', name: 'Ugui (Japanese dace)', latin: 'Pseudaspius hakonensis',
    weight: { common: 0.18, trophy: 0.6, record: 1.7 }, lengthK: 0.45,
    look: {
      depth: 0.215, width: 0.115, snout: 0.6, tailFork: 0.6, back: '#5c6048', flank: '#c9c8b8', belly: '#f0eee4', finColor: '#a99a72', shine: 0.85, adipose: false, scales: 75,
      dorsal: [{ from: 0.47, to: 0.57, height: 0.115 }], anal: [{ from: 0.67, to: 0.76, height: 0.09 }], mouth: 0.05, stripe: { color: '#6f6a55', width: 0.1, strength: 0.35 },
    },
    depth: { min: 0.5, max: 4, column: 0.75 }, temp: { min: 7, max: 24 },
    activity: { dawn: 0.8, day: 0.9, dusk: 0.8, night: 0.2 },
    diet: { worm: 1, dough: 0.9, insect: 0.95, eggs: 0.8, fly: 0.6, spinner: 0.35, jig: 0.3 },
    retrieve: { speed: 0.35, tolerance: 0.3 }, wariness: 0.3,
    fight: { power: 11, stamina: 14, speed: 2.4, jumps: 0, headshake: 0.35 }, value: { credits: 40, xp: 60 },
    behaviour: { bite: 'peck', schooling: 0.9 },
  },
  {
    // A sculpin that sits on the stones. Fishing guides call it the sign of clean water.
    id: 'kajika', name: 'Kajika (Japanese sculpin)', latin: 'Cottus pollux',
    weight: { common: 0.018, trophy: 0.035, record: 0.06 }, lengthK: 0.42,
    look: {
      form: 'eel', depth: 0.2, width: 0.21, snout: 0.25, tailFork: 0, tail: 'round', tailLength: 0.16, back: '#4d4632', flank: '#85795a', belly: '#d6ccb0', finColor: '#8c7d58', shine: 0.1, adipose: false, scales: 0, mouth: 0.12, pectoral: 0.24, pelvic: 0.12,
      outline: [[0, 0.1, 0.08], [0.06, 0.34, 0.26], [0.18, 0.55, 0.4], [0.3, 0.52, 0.4], [0.5, 0.36, 0.28], [0.7, 0.24, 0.19], [0.86, 0.15, 0.13]],
      dorsal: [{ from: 0.3, to: 0.46, height: 0.07, shape: 'spiny' }, { from: 0.48, to: 0.8, height: 0.095, shape: 'low' }], anal: [{ from: 0.52, to: 0.8, height: 0.075, shape: 'low' }], eye: { size: 0.055, color: '#b08a4a' },
      marks: [{ type: 'bars', color: '#2c281c', count: 4, width: 0.6, strength: 0.7, from: 0.32, to: 0.9, down: 0.2, wave: 0.4 }, { type: 'blotches', color: '#2f2a1e', size: 0.04, density: 0.5, strength: 0.5, down: 0.2 }],
    },
    depth: { min: 0.25, max: 2, column: 1 }, temp: { min: 4, max: 18 },
    activity: { dawn: 0.8, day: 0.35, dusk: 1, night: 1 },
    diet: { worm: 1, insect: 0.9, eggs: 0.8, jig: 0.3 },
    retrieve: { speed: 0.1, tolerance: 0.2 }, wariness: 0.15,
    fight: { power: 9, stamina: 4, speed: 1, jumps: 0, headshake: 0.3 }, value: { credits: 0, xp: 600 },
    behaviour: { bite: 'inhale', mouth: 0.6, schooling: 0, retrieves: { still: 1.4, crawl: 1.2, twitch: 0.4 }, moves: { run: 0.1, dive: 0.6, bulldog: 0.3 } },
  },
];
export default japanStreams;
