import type { SpeciesDef } from '../types';

/** Trout and their cousins: cold, clear, moving water. */
const salmonids: SpeciesDef[] = [
  {
    id: 'rainbow-trout', name: 'Rainbow trout', latin: 'Oncorhynchus mykiss',
    weight: { common: 0.7, trophy: 2.6, record: 9 }, lengthK: 0.435,
    look: { depth: 0.235, width: 0.115, snout: 0.45, tailFork: 0.35, back: '#4d5a35', flank: '#b9b8a4', belly: '#e9e4d6', spots: { color: '#17180f', density: 1, size: 0.55 }, stripe: { color: '#c0525a', width: 0.2, strength: 0.75 }, finColor: '#8a8562', shine: 0.75, adipose: true },
    depth: { min: 0.5, max: 4, column: 0.55 }, temp: { min: 7, max: 17 },
    activity: { dawn: 1, day: 0.65, dusk: 1, night: 0.3 },
    diet: { spinner: 1, spoon: 0.8, crankbait: 0.6, jig: 0.55, fly: 1, worm: 0.85, eggs: 0.95, insect: 1 },
    retrieve: { speed: 0.75, tolerance: 0.45 }, wariness: 0.45,
    fight: { power: 15, stamina: 34, speed: 3.6, jumps: 0.9, headshake: 0.6 }, value: { credits: 60, xp: 70 },
  },
  {
    id: 'brown-trout', name: 'Brown trout', latin: 'Salmo trutta',
    weight: { common: 0.9, trophy: 3.4, record: 11 }, lengthK: 0.44,
    look: { depth: 0.24, width: 0.12, snout: 0.5, tailFork: 0.1, back: '#4a3b1f', flank: '#a5853f', belly: '#e6cf92', spots: { color: '#23170c', density: 0.55, size: 1, halo: '#d9c48c' }, marks: [{ type: 'dots', color: '#a8321c', density: 0.22, size: 0.7, strength: 0.9, halo: '#e6d3a0', between: [0.38, 0.62] }], finColor: '#8b6a33', shine: 0.45, adipose: true },
    depth: { min: 0.7, max: 5, column: 0.85 }, temp: { min: 6, max: 18 },
    activity: { dawn: 0.95, day: 0.4, dusk: 1, night: 0.85 },
    diet: { spinner: 0.75, spoon: 0.75, crankbait: 1, jig: 0.75, fly: 0.7, worm: 0.95, insect: 0.7, baitfish: 1 },
    retrieve: { speed: 0.6, tolerance: 0.35 }, wariness: 0.75,
    fight: { power: 16, stamina: 38, speed: 3.2, jumps: 0.35, headshake: 0.85 }, value: { credits: 75, xp: 90 },
  },
  {
    id: 'bull-trout', name: 'Bull trout', latin: 'Salvelinus confluentus',
    weight: { common: 1.9, trophy: 5.5, record: 14.5 }, lengthK: 0.445,
    look: { depth: 0.215, width: 0.12, snout: 0.55, tailFork: 0.25, back: '#444b3a', flank: '#8c8c72', belly: '#e3dccb', spots: { color: '#d9b27a', density: 0.4, size: 0.9 }, finColor: '#8a6f52', leadingEdge: '#f3efe6', shine: 0.45, adipose: true },
    depth: { min: 1.1, max: 8, column: 0.95 }, temp: { min: 4, max: 13 },
    activity: { dawn: 1, day: 0.6, dusk: 0.95, night: 0.6 },
    diet: { spoon: 1, crankbait: 0.95, jig: 0.95, spinner: 0.45, baitfish: 1, cutbait: 0.9 },
    retrieve: { speed: 0.7, tolerance: 0.4 }, wariness: 0.35,
    fight: { power: 17, stamina: 52, speed: 3.1, jumps: 0.05, headshake: 0.9 }, value: { credits: 0, xp: 110 },
  },
  {
    id: 'cutthroat-trout', name: 'Westslope cutthroat', latin: 'Oncorhynchus lewisi',
    weight: { common: 0.45, trophy: 1.5, record: 4.2 }, lengthK: 0.435,
    look: { depth: 0.23, width: 0.115, snout: 0.45, tailFork: 0.3, back: '#5b5a2e', flank: '#c9a657', belly: '#e9b06a', spots: { color: '#1b170d', density: 0.6, size: 0.55 }, stripe: { color: '#cf6a48', width: 0.24, strength: 0.4 }, marks: [{ type: 'patch', at: [0.13, 0.1], size: [0.05, 0.07], color: '#c9341c', strength: 0.95 }], finColor: '#a8763f', shine: 0.55, adipose: true },
    depth: { min: 0.4, max: 3, column: 0.45 }, temp: { min: 6, max: 16 },
    activity: { dawn: 0.9, day: 0.85, dusk: 1, night: 0.2 },
    diet: { spinner: 0.95, spoon: 0.6, fly: 1, insect: 1, worm: 0.8, eggs: 0.8, jig: 0.4 },
    retrieve: { speed: 0.6, tolerance: 0.45 }, wariness: 0.25,
    fight: { power: 13, stamina: 24, speed: 3, jumps: 0.4, headshake: 0.5 }, value: { credits: 0, xp: 95 },
  },
  {
    id: 'mountain-whitefish', name: 'Mountain whitefish', latin: 'Prosopium williamsoni',
    weight: { common: 0.5, trophy: 1.3, record: 2.9 }, lengthK: 0.44,
    look: { depth: 0.215, width: 0.12, snout: 0.8, tailFork: 0.75, back: '#6f6b52', flank: '#c9c8ba', belly: '#f0eee6', finColor: '#a39c80', shine: 0.95, adipose: true },
    depth: { min: 0.6, max: 5, column: 0.95 }, temp: { min: 4, max: 15 },
    activity: { dawn: 0.7, day: 1, dusk: 0.7, night: 0.15 },
    diet: { eggs: 1, worm: 0.9, insect: 1, fly: 0.7, jig: 0.35 },
    retrieve: { speed: 0.3, tolerance: 0.3 }, wariness: 0.3,
    fight: { power: 12, stamina: 24, speed: 2.8, jumps: 0.1, headshake: 0.5 }, value: { credits: 45, xp: 45 },
  },
];
export default salmonids;
