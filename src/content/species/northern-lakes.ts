import type { SpeciesDef } from '../types';

/** Fish of deep, cold lakes in the north, active under the ice. */
const northern: SpeciesDef[] = [
  {
    id: 'lake-trout', name: 'Lake trout', latin: 'Salvelinus namaycush',
    weight: { common: 2.4, trophy: 9, record: 21.3 }, lengthK: 0.455,
    look: { form: 'trout', depth: 0.225, width: 0.125, snout: 0.5, tailFork: 0.8, back: '#3f463c', flank: '#767a69', belly: '#e2ddcd', spots: { color: '#cfccb4', density: 1, size: 0.75, from: 0.2 }, marks: [{ type: 'blotches', color: '#c8c6ae', size: 0.03, density: 0.8, strength: 0.4, down: 0.5 }], finColor: '#a08468', leadingEdge: '#f3efe6', shine: 0.35, adipose: true, mouth: 0.11, scales: 190 },
    depth: { min: 6, max: 45, column: 0.82 }, temp: { min: 1, max: 12 },
    activity: { dawn: 1, day: 0.6, dusk: 0.95, night: 0.25 },
    diet: { spoon: 1, jig: 0.8, crankbait: 0.8, baitfish: 1, cutbait: 0.8, spinner: 0.4 },
    retrieve: { speed: 0.4, tolerance: 0.4 }, wariness: 0.35,
    fight: { power: 15, stamina: 55, speed: 2.4, jumps: 0, headshake: 0.95 }, value: { credits: 42, xp: 60 },
    behaviour: { bite: 'slam', retrieves: { liftDrop: 1.4, still: 0.6 }, moves: { bulldog: 1, dive: 0.8, shake: 0.6, jump: 0 }, mouth: 0.6, curiosity: 0.5, cruise: 0.28 },
  },
  {
    id: 'burbot', name: 'Burbot', latin: 'Lota lota',
    weight: { common: 1.3, trophy: 3.6, record: 11.2 }, lengthK: 0.52,
    look: { form: 'eel', depth: 0.15, width: 0.14, snout: 0.15, tailFork: 0, tail: 'round', back: '#4a4126', flank: '#8a7a48', belly: '#e4d9b4', marks: [{ type: 'blotches', color: '#2b2414', size: 0.045, density: 0.8, strength: 0.85, down: 0.2 }], dorsal: [{ from: 0.36, to: 0.44, height: 0.04, shape: 'soft' }, { from: 0.45, to: 0.86, height: 0.045, shape: 'low' }], anal: [{ from: 0.5, to: 0.86, height: 0.04, shape: 'low' }], barbels: [{ at: 'chin', length: 0.05 }], finColor: '#6d5f36', shine: 0.15, scales: 0, adipose: false },
    depth: { min: 4, max: 45, column: 1 }, temp: { min: 0, max: 11 },
    activity: { dawn: 0.6, day: 0.25, dusk: 0.9, night: 1 },
    diet: { cutbait: 1, baitfish: 1, worm: 0.7, jig: 0.5, spoon: 0.4, eggs: 0.4 },
    retrieve: { speed: 0.12, tolerance: 0.35 }, wariness: 0.1,
    fight: { power: 11, stamina: 26, speed: 1.6, jumps: 0, headshake: 0.5 }, value: { credits: 55, xp: 65 },
    behaviour: { bite: 'inhale', retrieves: { still: 1.3, crawl: 1.1, liftDrop: 1 }, moves: { roll: 0.8, dive: 0.5, jump: 0 }, mouth: 0.4, curiosity: 0.6, cruise: 0.12 },
  },
  {
    id: 'arctic-grayling', name: 'Arctic grayling', latin: 'Thymallus arcticus',
    weight: { common: 0.5, trophy: 1.35, record: 2.35 }, lengthK: 0.465,
    look: { form: 'trout', depth: 0.22, width: 0.11, snout: 0.35, tailFork: 0.75, back: '#4b5266', flank: '#9b9aa8', belly: '#dcd8d2', spots: { color: '#1c1d26', density: 0.3, size: 0.5, from: 0.5 }, dorsal: [{ from: 0.3, to: 0.52, height: 0.16, shape: 'sail' }], finColors: { dorsal: '#5b4a70', pelvic: '#9a7a6a' }, finColor: '#786f7e', shine: 0.8, scales: 90, mouth: 0.05, adipose: true },
    depth: { min: 2, max: 10, column: 0.55 }, temp: { min: 1, max: 15 },
    activity: { dawn: 0.8, day: 1, dusk: 0.8, night: 0.1 },
    diet: { jig: 1, insect: 1, fly: 1, eggs: 0.8, spinner: 0.8, spoon: 0.55, worm: 0.7 },
    retrieve: { speed: 0.25, tolerance: 0.35 }, wariness: 0.25,
    fight: { power: 12, stamina: 22, speed: 2.6, jumps: 0, headshake: 0.5 }, value: { credits: 55, xp: 75 },
    behaviour: { bite: 'peck', retrieves: { twitch: 1.4, liftDrop: 1.2 }, moves: { circle: 0.8, shake: 0.6, jump: 0 }, mouth: 0.25, schooling: 0.8, cruise: 0.25 },
  },
  {
    id: 'dolly-varden', name: 'Dolly Varden', latin: 'Salvelinus malma',
    weight: { common: 0.8, trophy: 2.6, record: 12.4 }, lengthK: 0.45,
    look: { form: 'trout', depth: 0.215, width: 0.12, snout: 0.5, tailFork: 0.4, back: '#3d5049', flank: '#92a09a', belly: '#e9ddc8', marks: [{ type: 'dots', color: '#e8a08c', density: 0.6, size: 0.9, strength: 0.9, between: [0.3, 0.8] }], finColors: { tail: '#6f7468', dorsal: '#66705f' }, finColor: '#a8674c', leadingEdge: '#f6f1e8', shine: 0.6, scales: 200, adipose: true },
    depth: { min: 3, max: 22, column: 0.72 }, temp: { min: 1, max: 13 },
    activity: { dawn: 1, day: 0.75, dusk: 1, night: 0.2 },
    diet: { spoon: 1, jig: 0.85, eggs: 1, spinner: 0.8, cutbait: 0.6, baitfish: 0.6, worm: 0.7 },
    retrieve: { speed: 0.35, tolerance: 0.4 }, wariness: 0.3,
    fight: { power: 15, stamina: 34, speed: 2.8, jumps: 0, headshake: 0.7 }, value: { credits: 60, xp: 80 },
    behaviour: { bite: 'slam', retrieves: { liftDrop: 1.4, twitch: 1.2 }, moves: { run: 0.9, shake: 0.7, jump: 0 }, mouth: 0.5, schooling: 0.5, curiosity: 0.4, cruise: 0.26 },
  },
];
export default northern;
