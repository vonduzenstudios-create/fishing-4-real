import type { SpeciesDef } from '../types';

/**
 * Fish of Thingvallavatn. When the glacier left, trout and charr were shut in. The trout grew huge, and one kind of charr
 * became four, each with its own food and depth. This is found in no other lake.
 */
const thingvallavatn: SpeciesDef[] = [
  {
    id: 'thingvalla-trout', name: 'Thingvellir brown trout', latin: 'Salmo trutta',
    weight: { common: 2.6, trophy: 8, record: 17.5 }, lengthK: 0.435,
    look: { form: 'trout', depth: 0.25, width: 0.125, snout: 0.5, tailFork: 0.08, back: '#3c4038', flank: '#b9b7a6', belly: '#ebe7da', spots: { color: '#16160f', density: 0.75, size: 0.85, from: 0.36 }, finColor: '#6f6c58', shine: 0.8, scales: 125, adipose: true, mouth: 0.105, marks: [{ type: 'patch', at: [0.16, 0.5], size: [0.05, 0.14], color: '#a59a6a', strength: 0.35 }] },
    depth: { min: 0.8, max: 14, column: 0.55 }, temp: { min: 3, max: 15 },
    activity: { dawn: 1, day: 0.45, dusk: 1, night: 0.85 },
    diet: { spoon: 0.95, crankbait: 1, fly: 1, spinner: 0.6, baitfish: 1, jig: 0.7, worm: 0.6 },
    retrieve: { speed: 0.7, tolerance: 0.4 }, wariness: 0.6,
    fight: { power: 19, stamina: 75, speed: 4, jumps: 0.45, headshake: 0.8 }, value: { credits: 0, xp: 110 },
    behaviour: { bite: 'slam', retrieves: { steady: 1.2, stopGo: 1.4 }, moves: { run: 1, bulldog: 0.7, shake: 0.6, jump: 0.45, charge: 0.4 }, mouth: 0.65, curiosity: 0.3, cruise: 0.4 },
  },
  {
    id: 'charr-murta', name: 'Murta charr', latin: 'Salvelinus alpinus',
    weight: { common: 0.11, trophy: 0.24, record: 0.42 }, lengthK: 0.455,
    look: { form: 'trout', depth: 0.19, width: 0.1, snout: 0.7, tailFork: 0.65, back: '#3f5a66', flank: '#c9d3d4', belly: '#f1f1ec', marks: [{ type: 'dots', color: '#e4dcd2', density: 0.4, size: 0.5, strength: 0.6, between: [0.35, 0.75] }], finColor: '#8f9490', leadingEdge: '#eceae4', shine: 1, scales: 200, adipose: true, eye: { size: 0.06 }, mouth: 0.07 },
    depth: { min: 1.5, max: 16, column: 0.3 }, temp: { min: 3, max: 14 },
    activity: { dawn: 1, day: 0.75, dusk: 1, night: 0.4 },
    diet: { fly: 1, insect: 0.95, spinner: 0.75, spoon: 0.6, jig: 0.6, worm: 0.7, eggs: 0.6 },
    retrieve: { speed: 0.55, tolerance: 0.45 }, wariness: 0.15,
    fight: { power: 10, stamina: 9, speed: 2.6, jumps: 0.1, headshake: 0.7 }, value: { credits: 85, xp: 160 },
    behaviour: { bite: 'peck', retrieves: { twitch: 1.3, steady: 1.1 }, moves: { circle: 0.8, shake: 0.7 }, mouth: 0.2, schooling: 1, curiosity: 0.3, cruise: 0.3 },
  },
  {
    id: 'charr-snail', name: 'Snail charr', latin: 'Salvelinus alpinus',
    weight: { common: 0.75, trophy: 1.8, record: 3.4 }, lengthK: 0.425,
    look: { form: 'trout', depth: 0.265, width: 0.135, snout: 0.15, tailFork: 0.25, back: '#2f3a2c', flank: '#7e7f5a', belly: '#d8793a', marks: [{ type: 'dots', color: '#e9c9a0', density: 0.55, size: 0.8, strength: 0.85, between: [0.3, 0.85] }], finColor: '#b3522f', finColors: { dorsal: '#4c5040', tail: '#5a5645' }, leadingEdge: '#f6f2ea', shine: 0.3, scales: 200, adipose: true, jaw: -0.7, mouth: 0.065 },
    depth: { min: 0.7, max: 10, column: 0.95 }, temp: { min: 3, max: 13 },
    activity: { dawn: 0.9, day: 1, dusk: 0.9, night: 0.4 },
    diet: { worm: 1, fly: 1, insect: 0.9, eggs: 0.8, jig: 0.75, crustacean: 0.9, spinner: 0.45, spoon: 0.35 },
    retrieve: { speed: 0.3, tolerance: 0.32 }, wariness: 0.35,
    fight: { power: 14, stamina: 34, speed: 2.6, jumps: 0, headshake: 0.6 }, value: { credits: 70, xp: 85 },
    behaviour: { bite: 'inhale', retrieves: { crawl: 1.4, still: 1.2, liftDrop: 1.1 }, moves: { bulldog: 0.8, roll: 0.6, dive: 0.5, jump: 0 }, mouth: 0.35, schooling: 0.35, cruise: 0.12 },
  },
  {
    id: 'charr-hunter', name: 'Fish-eating charr', latin: 'Salvelinus alpinus',
    weight: { common: 1.1, trophy: 3.2, record: 6.5 }, lengthK: 0.47,
    look: { form: 'trout', depth: 0.195, width: 0.11, snout: 0.75, tailFork: 0.4, back: '#38423f', flank: '#99a19a', belly: '#e5ddca', marks: [{ type: 'dots', color: '#dfc7b0', density: 0.35, size: 0.7, strength: 0.7, between: [0.3, 0.8] }], finColor: '#94705a', finColors: { dorsal: '#535a52', tail: '#535a52' }, leadingEdge: '#f3efe6', shine: 0.6, scales: 200, adipose: true, mouth: 0.12, jaw: 0.1 },
    depth: { min: 3, max: 24, column: 0.7 }, temp: { min: 2, max: 12 },
    activity: { dawn: 1, day: 0.6, dusk: 1, night: 0.55 },
    diet: { spoon: 1, jig: 0.9, crankbait: 0.85, baitfish: 1, spinner: 0.75, fly: 0.7, cutbait: 0.7 },
    retrieve: { speed: 0.6, tolerance: 0.42 }, wariness: 0.3,
    fight: { power: 16, stamina: 46, speed: 3.2, jumps: 0.05, headshake: 0.8 }, value: { credits: 75, xp: 100 },
    behaviour: { bite: 'slam', retrieves: { liftDrop: 1.3, stopGo: 1.3 }, moves: { run: 0.9, dive: 0.7, shake: 0.6, jump: 0 }, mouth: 0.5, schooling: 0.3, curiosity: 0.4, cruise: 0.3 },
  },
  {
    id: 'charr-dwarf', name: 'Dwarf charr', latin: 'Salvelinus alpinus',
    weight: { common: 0.035, trophy: 0.09, record: 0.19 }, lengthK: 0.42,
    look: { form: 'trout', depth: 0.255, width: 0.14, snout: 0.05, tailFork: 0.15, back: '#2b2a1c', flank: '#6f6238', belly: '#c9a45c', marks: [{ type: 'bars', color: '#2a2415', count: 9, width: 0.45, strength: 0.6, from: 0.2, to: 0.84 }, { type: 'dots', color: '#d9b878', density: 0.4, size: 0.9, strength: 0.7, between: [0.4, 0.85] }], finColor: '#7d5f33', leadingEdge: '#e9e0c9', shine: 0.15, scales: 180, adipose: true, jaw: -0.6, eye: { size: 0.07 }, mouth: 0.07 },
    depth: { min: 0.4, max: 6, column: 1 }, temp: { min: 3, max: 14 },
    activity: { dawn: 0.7, day: 0.8, dusk: 0.9, night: 0.9 },
    diet: { worm: 0.9, insect: 1, fly: 0.8, eggs: 0.6 },
    retrieve: { speed: 0.12, tolerance: 0.2 }, wariness: 0.4,
    fight: { power: 8, stamina: 4, speed: 1.6, jumps: 0, headshake: 0.6 }, value: { credits: 0, xp: 700 },
    behaviour: { bite: 'peck', retrieves: { still: 1.4, crawl: 1 }, mouth: 0.2, cruise: 0.05 },
  },
];
export default thingvallavatn;
