import type { SpeciesDef } from '../types';

/** Fish of the Egyptian Nile. Warm, slow to quick water between granite. */
const nile: SpeciesDef[] = [
  {
    id: 'nile-perch', name: 'Nile perch', latin: 'Lates niloticus',
    weight: { common: 5.5, trophy: 32, record: 200 }, lengthK: 0.415,
    look: {
      form: 'perch', depth: 0.285, width: 0.14, snout: 0.7, tailFork: 0, tail: 'round', back: '#5f6a66', flank: '#aeb3a8', belly: '#e9e7dc', finColor: '#6b6e66', shine: 0.85, adipose: false,
      scales: 70, jaw: 0.6, mouth: 0.13, eye: { size: 0.034, color: '#e0a93a' }, marks: [{ type: 'patch', at: [0.12, 0.8], size: [0.16, 0.2], color: '#4e5750', strength: 0.45 }],
    },
    depth: { min: 1.6, max: 14, column: 0.75 }, temp: { min: 19, max: 31 },
    activity: { dawn: 1, day: 0.6, dusk: 1, night: 0.8 },
    diet: { crankbait: 1, spoon: 0.9, jig: 0.85, spinner: 0.5, baitfish: 1, cutbait: 0.45 },
    retrieve: { speed: 0.85, tolerance: 0.5 }, wariness: 0.4,
    fight: { power: 17, stamina: 60, speed: 3.6, jumps: 0.45, headshake: 0.9 }, value: { credits: 35, xp: 45 },
  },
  {
    id: 'nile-tilapia', name: 'Nile tilapia', latin: 'Oreochromis niloticus',
    weight: { common: 0.6, trophy: 2, record: 4.3 }, lengthK: 0.366,
    look: {
      form: 'deep', depth: 0.4, width: 0.15, snout: 0.45, tailFork: 0, tail: 'square', back: '#5d5f4a', flank: '#a09e82', belly: '#ddd3bd', finColor: '#7d6a60', shine: 0.5, adipose: false,
      scales: 32, finColors: { tail: '#8c6e66' }, marks: [{ type: 'bars', color: '#4a4a3a', count: 9, width: 0.4, strength: 0.4, from: 0.24, to: 0.86 }],
    },
    depth: { min: 0.6, max: 5, column: 0.6 }, temp: { min: 20, max: 33 },
    activity: { dawn: 0.9, day: 1, dusk: 0.8, night: 0.15 },
    diet: { worm: 1, dough: 1, insect: 0.75, spinner: 0.45, fly: 0.4, jig: 0.25 },
    retrieve: { speed: 0.5, tolerance: 0.4 }, wariness: 0.4,
    fight: { power: 14, stamina: 28, speed: 2.4, jumps: 0.05, headshake: 0.4 }, value: { credits: 55, xp: 60 },
  },
  {
    id: 'nile-tigerfish', name: 'Nile tigerfish', latin: 'Hydrocynus forskahlii',
    weight: { common: 0.9, trophy: 4, record: 15.5 }, lengthK: 0.466, teeth: 0.8,
    look: {
      form: 'tarpon', depth: 0.225, width: 0.1, snout: 0.75, tailFork: 0.95, tail: 'fork', back: '#5b6a6c', flank: '#d3d6d2', belly: '#f1f0ea', finColor: '#a8998a', shine: 1, adipose: true,
      scales: 46, teeth: 1, mouth: 0.1, finColors: { tail: '#b57860', anal: '#b89078' }, marks: [{ type: 'lines', color: '#3f4a4a', count: 8, strength: 0.4, between: [0.45, 0.9] }],
    },
    depth: { min: 0.6, max: 7, column: 0.25 }, temp: { min: 20, max: 32 },
    activity: { dawn: 1, day: 0.9, dusk: 1, night: 0.1 },
    diet: { spinner: 1, spoon: 1, crankbait: 0.9, baitfish: 1, fly: 0.6, cutbait: 0.4, jig: 0.5 },
    retrieve: { speed: 1, tolerance: 0.6 }, wariness: 0.3,
    fight: { power: 20, stamina: 26, speed: 4.8, jumps: 0.95, headshake: 0.95 }, value: { credits: 45, xp: 95 },
  },
  {
    id: 'bayad', name: 'Bayad', latin: 'Bagrus bajad',
    weight: { common: 1.3, trophy: 5, record: 12.5 }, lengthK: 0.484,
    look: {
      form: 'catfish', depth: 0.17, width: 0.14, snout: 0.45, tailFork: 0.9, tail: 'fork', back: '#4a5048', flank: '#8f9186', belly: '#e6e3d8', finColor: '#6f6457', shine: 0.4, adipose: true,
      scales: 0, barbels: [{ at: 'lip', length: 0.42 }, { at: 'nose', length: 0.08 }, { at: 'chin', length: 0.14 }],
    },
    depth: { min: 1.4, max: 12, column: 0.98 }, temp: { min: 18, max: 31 },
    activity: { dawn: 0.9, day: 0.35, dusk: 1, night: 1 },
    diet: { cutbait: 1, baitfish: 1, worm: 0.85, jig: 0.65, crustacean: 0.9, spoon: 0.35 },
    retrieve: { speed: 0.5, tolerance: 0.35 }, wariness: 0.25,
    fight: { power: 16, stamina: 40, speed: 2.8, jumps: 0, headshake: 0.7 }, value: { credits: 60, xp: 65 },
  },
  {
    id: 'sharptooth-catfish', name: 'African sharptooth catfish', latin: 'Clarias gariepinus',
    weight: { common: 3, trophy: 14, record: 60 }, lengthK: 0.516,
    look: {
      form: 'catfish', depth: 0.145, width: 0.145, snout: 0.1, tailFork: 0, tail: 'round', back: '#3a3c33', flank: '#66644f', belly: '#d8d1bc', finColor: '#4e4a3a', shine: 0.3, adipose: false,
      scales: 0, dorsal: [{ from: 0.33, to: 0.86, height: 0.055, shape: 'low' }], anal: [{ from: 0.52, to: 0.86, height: 0.045, shape: 'low' }],
      barbels: [{ at: 'lip', length: 0.2 }, { at: 'nose', length: 0.11 }, { at: 'chin', length: 0.14 }, { at: 'chin', length: 0.1 }], marks: [{ type: 'blotches', color: '#2b2c25', size: 0.05, density: 0.5, strength: 0.4 }],
    },
    depth: { min: 0.8, max: 9, column: 1 }, temp: { min: 18, max: 33 },
    activity: { dawn: 0.8, day: 0.4, dusk: 1, night: 1 },
    diet: { cutbait: 1, worm: 0.95, baitfish: 0.9, dough: 0.6, crustacean: 0.8, jig: 0.3 },
    retrieve: { speed: 0.35, tolerance: 0.3 }, wariness: 0.1,
    fight: { power: 17, stamina: 65, speed: 2.5, jumps: 0.05, headshake: 0.85 }, value: { credits: 30, xp: 45 },
  },
  {
    id: 'vundu', name: 'Vundu', latin: 'Heterobranchus longifilis',
    weight: { common: 9, trophy: 28, record: 55 }, lengthK: 0.464,
    look: {
      form: 'catfish', depth: 0.165, width: 0.165, snout: 0.1, tailFork: 0, tail: 'round', back: '#554f3e', flank: '#8a7f66', belly: '#e0d8c4', finColor: '#6c5f48', shine: 0.3, adipose: true,
      scales: 0, dorsal: [{ from: 0.36, to: 0.58, height: 0.055, shape: 'low' }], anal: [{ from: 0.56, to: 0.84, height: 0.045, shape: 'low' }], finColors: { tail: '#705846' },
      barbels: [{ at: 'lip', length: 0.3 }, { at: 'nose', length: 0.15 }, { at: 'chin', length: 0.18 }, { at: 'chin', length: 0.12 }],
    },
    depth: { min: 2.2, max: 14, column: 1 }, temp: { min: 20, max: 32 },
    activity: { dawn: 0.7, day: 0.25, dusk: 1, night: 1 },
    diet: { cutbait: 1, baitfish: 1, worm: 0.6, dough: 0.3 },
    retrieve: { speed: 0.35, tolerance: 0.3 }, wariness: 0.2,
    fight: { power: 19, stamina: 90, speed: 2.8, jumps: 0, headshake: 0.7 }, value: { credits: 28, xp: 50 },
  },
  {
    id: 'nile-carp', name: 'Nile carp', latin: 'Labeo niloticus',
    weight: { common: 1.2, trophy: 4, record: 9 }, lengthK: 0.436,
    look: {
      form: 'trout', depth: 0.25, width: 0.13, snout: 0.45, tailFork: 0.9, tail: 'fork', back: '#4f5a4a', flank: '#9aa08a', belly: '#e2ddca', finColor: '#767a68', shine: 0.7, adipose: false,
      scales: 38, jaw: -0.6, mouth: 0.05, dorsal: [{ from: 0.35, to: 0.54, height: 0.15, shape: 'sickle' }],
    },
    depth: { min: 1, max: 8, column: 0.95 }, temp: { min: 18, max: 31 },
    activity: { dawn: 1, day: 0.8, dusk: 0.8, night: 0.3 },
    diet: { dough: 1, worm: 0.75, insect: 0.4 },
    retrieve: { speed: 0.3, tolerance: 0.3 }, wariness: 0.6,
    fight: { power: 17, stamina: 46, speed: 3.2, jumps: 0.05, headshake: 0.35 }, value: { credits: 40, xp: 60 },
  },
  {
    id: 'elephantfish', name: 'Elephant-snout fish', latin: 'Mormyrus kannume',
    weight: { common: 0.7, trophy: 2.6, record: 6.5 }, lengthK: 0.495,
    look: {
      form: 'trout', depth: 0.21, width: 0.1, snout: 1, tailFork: 0.9, tail: 'fork', tailLength: 0.11, back: '#5a4f45', flank: '#8d8171', belly: '#c9bba4', finColor: '#6a5a4c', shine: 0.45, adipose: false,
      scales: 90, droop: 0.06, mouth: 0.02, eye: { size: 0.014, color: '#6b5a40' }, dorsal: [{ from: 0.34, to: 0.8, height: 0.05, shape: 'low' }], anal: [{ from: 0.64, to: 0.8, height: 0.05, shape: 'low' }],
      outline: [[0, 0.07, 0.07], [0.07, 0.1, 0.1], [0.13, 0.17, 0.16], [0.2, 0.34, 0.3], [0.3, 0.47, 0.45], [0.42, 0.52, 0.5], [0.58, 0.46, 0.46], [0.72, 0.3, 0.3], [0.8, 0.14, 0.14], [0.87, 0.09, 0.09]],
    },
    depth: { min: 1, max: 9, column: 1 }, temp: { min: 18, max: 30 },
    activity: { dawn: 0.6, day: 0.3, dusk: 0.9, night: 1 },
    diet: { worm: 1, insect: 0.9, crustacean: 0.6 },
    retrieve: { speed: 0.3, tolerance: 0.3 }, wariness: 0.5,
    fight: { power: 13, stamina: 26, speed: 2.4, jumps: 0, headshake: 0.5 }, value: { credits: 70, xp: 110 },
  },
];
export default nile;
