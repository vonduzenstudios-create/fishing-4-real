import type { SpeciesDef } from '../types';

/** Cold rivers and lakes of southern Patagonia: one native perch, and the salmonids that people and the sea brought. */
const patagonia: SpeciesDef[] = [
  {
    // Came round from the Pacific, up the Río Santa Cruz and through two lakes. By autumn it is dark and hook-jawed.
    id: 'chinook-salmon', name: 'Chinook salmon', latin: 'Oncorhynchus tshawytscha',
    weight: { common: 9, trophy: 19, record: 40 }, lengthK: 0.437,
    look: { depth: 0.235, width: 0.125, snout: 0.6, tailFork: 0.25, back: '#3a3226', flank: '#7d5a44', belly: '#a58a72', spots: { color: '#15110c', density: 0.7, size: 0.6, from: 0.58 }, marks: [{ type: 'blotches', color: '#7a2f22', density: 0.5, size: 0.12, strength: 0.4 }], finColor: '#5a4a3a', shine: 0.35, adipose: true, mouth: 0.11, jaw: 0.35, teeth: 0.35 },
    depth: { min: 1.4, max: 9, column: 0.85 }, temp: { min: 5, max: 15 },
    activity: { dawn: 1, day: 0.45, dusk: 0.95, night: 0.4 },
    diet: { spoon: 1, spinner: 0.85, crankbait: 0.95, jig: 0.6, eggs: 0.9, baitfish: 0.6, cutbait: 0.4 },
    retrieve: { speed: 0.6, tolerance: 0.4 }, wariness: 0.4,
    fight: { power: 21, stamina: 85, speed: 4, jumps: 0.3, headshake: 0.8 }, value: { credits: 40, xp: 60 },
    // It no longer feeds. It hits what swims through its lie.
    behaviour: { bite: 'slam', moves: { run: 1, dive: 0.6, bulldog: 0.8, shake: 0.6, jump: 0.3, roll: 0.4 }, mouth: 0.75, schooling: 0.35 },
  },
  {
    id: 'brook-trout', name: 'Brook trout', latin: 'Salvelinus fontinalis',
    weight: { common: 0.45, trophy: 1.8, record: 6.5 }, lengthK: 0.43,
    look: { depth: 0.245, width: 0.12, snout: 0.45, tailFork: 0.08, back: '#3d4526', flank: '#7c7a4c', belly: '#d9713a', spots: { color: '#c9bb6c', density: 0.75, size: 0.8 }, marks: [{ type: 'dots', color: '#c2331f', density: 0.2, size: 0.55, strength: 0.95, halo: '#6f8fc0', between: [0.36, 0.62] }], finColor: '#c9582f', finColors: { tail: '#8a6a40', dorsal: '#6e6a3c' }, leadingEdge: '#f6f2ea', shine: 0.35, adipose: true },
    depth: { min: 0.4, max: 3.5, column: 0.7 }, temp: { min: 4, max: 15 },
    activity: { dawn: 1, day: 0.75, dusk: 1, night: 0.35 },
    diet: { spinner: 1, spoon: 0.8, fly: 0.95, insect: 0.95, worm: 1, eggs: 0.85, jig: 0.65, crankbait: 0.5 },
    retrieve: { speed: 0.55, tolerance: 0.45 }, wariness: 0.3,
    fight: { power: 14, stamina: 28, speed: 2.8, jumps: 0.1, headshake: 0.8 }, value: { credits: 70, xp: 85 },
    behaviour: { retrieves: { stopGo: 1.25, twitch: 1.15 }, curiosity: 0.4 },
  },
  {
    // The only native game fish here. It must go back.
    id: 'creole-perch', name: 'Creole perch', latin: 'Percichthys trucha',
    weight: { common: 0.4, trophy: 0.9, record: 1.5 }, lengthK: 0.43,
    look: { form: 'perch', depth: 0.27, width: 0.14, snout: 0.55, tailFork: 0.12, back: '#51492c', flank: '#a18a4c', belly: '#dccf9c', spots: { color: '#2f2915', density: 0.7, size: 0.6, from: 0.4 }, scales: 60, finColor: '#8c7a48', shine: 0.4, adipose: false },
    depth: { min: 0.8, max: 7, column: 0.95 }, temp: { min: 6, max: 19 },
    activity: { dawn: 0.8, day: 0.5, dusk: 1, night: 0.9 },
    diet: { worm: 1, jig: 0.95, crustacean: 1, insect: 0.7, baitfish: 0.75, spinner: 0.55, crankbait: 0.4, cutbait: 0.6 },
    retrieve: { speed: 0.35, tolerance: 0.35 }, wariness: 0.25,
    fight: { power: 12, stamina: 18, speed: 2.2, jumps: 0, headshake: 0.5 }, value: { credits: 0, xp: 110 },
    behaviour: { bite: 'inhale', retrieves: { crawl: 1.4, liftDrop: 1.2, steady: 0.7 }, schooling: 0.45 },
  },
];
export default patagonia;
