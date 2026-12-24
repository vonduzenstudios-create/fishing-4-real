import type { BaitDef, FloatRigDef, HookDef, LeaderDef, NetDef, TackleDef } from '../types';

const float = (id: string, name: string, price: number, unlockLevel: number, grams: number, leader: number, color: string, blurb: string): FloatRigDef =>
  ({ type: 'floatRig', rig: 'float', id, name, price, unlockLevel, mass: grams / 1000, leader, color, blurb, kind: 'worm', size: 0.06, hook: 8 });
const sinker = (id: string, name: string, price: number, unlockLevel: number, grams: number, leader: number, sink: number, blurb: string): FloatRigDef =>
  ({ type: 'floatRig', rig: 'bottom', id, name, price, unlockLevel, mass: grams / 1000, leader, sink, color: '#5c6166', blurb, kind: 'worm', size: 0.06, hook: 4 });
const bait = (id: string, name: string, kind: BaitDef['kind'], look: BaitDef['look'], size: number, count: number, price: number, unlockLevel: number, color: string, blurb: string): BaitDef =>
  ({ type: 'bait', id, name, kind, look, size, count, price, unlockLevel, color, blurb });
const hook = (size: number, price: number, unlockLevel: number, blurb: string): HookDef => {
  const label = size < 0 ? `${-size}/0` : String(size);
  return { type: 'hook', id: `hook-${size < 0 ? `${-size}-0` : size}`, name: `Hook size ${label}`, hook: size, count: 10, price, unlockLevel, blurb };
};
const leader = (id: string, name: string, strength: number, visibility: number, wire: boolean, price: number, unlockLevel: number, blurb: string): LeaderDef =>
  ({ type: 'leader', id, name, strength, visibility, wire, count: 5, price, unlockLevel, blurb });
const net = (id: string, name: string, capacity: number, maxFish: number, price: number, unlockLevel: number, blurb: string): NetDef => ({ type: 'net', id, name, capacity, maxFish, price, unlockLevel, blurb });

const terminal: TackleDef[] = [
  float('float-worm', 'Round float 9 g', 0, 1, 9, 1, '#e2552d', 'Let it drift with the current. Strike when the float goes under.'),
  float('float-slim', 'Slim float 4 g', 45, 2, 4, 0.8, '#f0c23a', 'Goes under at the lightest touch. For calm water and short casts.'),
  float('float-river', 'River float 16 g', 70, 4, 16, 1.4, '#e06a1f', 'Rides steadily in fast water and flies further.'),
  float('float-bubble', 'Clear bubble 14 g', 80, 3, 14, 1.5, '#cfe3e8', 'Water-clear, so it carries a fly or an insect to shy fish.'),
  float('float-popping', 'Cork float 30 g', 160, 8, 30, 1.8, '#d9482b', 'Big enough to hold up a live shrimp or a small fish.'),
  float('float-giant', 'Balloon float 60 g', 320, 15, 60, 3, '#d8372f', 'Holds up a whole fish for the largest hunters.'),
  sinker('sinker-20', 'Bottom rig 20 g', 40, 2, 20, 0.5, 1.2, 'Lays the bait on the bed. Leave it still, and watch the tip of the rod.'),
  sinker('sinker-50', 'Bottom rig 50 g', 75, 4, 50, 0.6, 1.6, 'Holds in a steady current.'),
  sinker('sinker-100', 'Bottom rig 100 g', 130, 9, 100, 0.8, 2, 'For strong current and heavy rods.'),
  sinker('sinker-200', 'Bottom rig 200 g', 220, 13, 200, 1, 2.5, 'Anchors half a fish in a deep hole.'),

  bait('bait-worm', 'Worm', 'worm', 'worm', 0.06, 1, 0, 1, '#8d4a3f', 'You dig these up yourself, so they never run out. Almost every fish takes one.'),
  bait('bait-dough', 'Bread dough', 'dough', 'dough', 0.018, 30, 15, 1, '#e8d7ae', 'Cheap, and good for fish that graze. Fish that hunt ignore it.'),
  bait('bait-grub', 'Grubs', 'insect', 'insect', 0.02, 30, 25, 1, '#efe2bd', 'Small and lively, for small mouths.'),
  bait('bait-eggs', 'Salmon eggs', 'eggs', 'eggs', 0.03, 20, 40, 2, '#ee6a24', 'The favourite of whitefish and rainbows.'),
  bait('bait-hopper', 'Grasshoppers', 'insect', 'insect', 0.035, 15, 45, 2, '#8a9a45', 'Fish it shallow. Trout look up for these in summer.'),
  bait('bait-fly-nymph', 'Nymph', 'fly', 'fly', 0.022, 10, 60, 3, '#5a4630', 'A sunken fly. Drift it close to the bed below a clear bubble.'),
  bait('bait-fly-dry', 'Dry fly', 'fly', 'fly', 0.026, 10, 70, 3, '#b8925a', 'A floating fly. Set it shallow.'),
  bait('bait-fly-streamer', 'Streamer', 'fly', 'fly', 0.06, 8, 95, 6, '#2f3b2a', 'A large fly that looks like a small fish.'),
  bait('bait-nightcrawler', 'Bunch of nightcrawlers', 'worm', 'worm', 0.12, 12, 50, 4, '#7a3f3a', 'A mouthful, which small fish leave alone.'),
  bait('bait-shrimp', 'Shrimp', 'crustacean', 'shrimp', 0.06, 12, 60, 4, '#d9a58c', 'Works on every warm coast.'),
  bait('bait-crab', 'Small crab', 'crustacean', 'shrimp', 0.05, 8, 110, 9, '#6f7a4a', 'For fish of the flats that crush shells.'),
  bait('bait-minnow', 'Minnow', 'baitfish', 'fish', 0.07, 10, 70, 3, '#9aa7a0', 'A small fish for hunters.'),
  bait('bait-mullet', 'Whole mullet', 'baitfish', 'fish', 0.2, 6, 190, 11, '#8f9a9c', 'Only a big fish can swallow it.'),
  bait('bait-cut-small', 'Cut fish', 'cutbait', 'chunk', 0.05, 12, 45, 3, '#c98e86', 'The scent draws catfish and cod from far away.'),
  bait('bait-cut-large', 'Half a fish', 'cutbait', 'chunk', 0.18, 6, 160, 10, '#b9766e', 'For the giants on the river bed.'),

  hook(14, 15, 1, 'For dough, grubs and small flies.'),
  hook(10, 15, 1, 'For eggs and small fish.'),
  hook(6, 20, 1, 'For trout-sized mouths.'),
  hook(2, 30, 3, 'For fish of 50 to 100 cm.'),
  hook(-2, 50, 6, 'Strong wire for fish of about a metre.'),
  hook(-5, 90, 10, 'For heavy fish with a hard mouth.'),
  hook(-9, 170, 16, 'As wide as your palm.'),

  leader('leader-fine', 'Fine leader', 17, 0.05, false, 35, 2, 'Fluorocarbon that shy fish do not notice. It breaks before anything else does.'),
  leader('leader-medium', 'Clear leader', 48, 0.1, false, 60, 4, 'Hides a braided line from the fish.'),
  leader('leader-strong', 'Shock leader', 135, 0.2, false, 130, 8, 'Thick fluorocarbon against stones and rough mouths.'),
  leader('leader-giant', 'Heavy mono leader', 420, 0.4, false, 280, 16, 'For fish that pull harder than you can.'),
  leader('leader-wire', 'Wire leader', 110, 0.5, true, 95, 5, 'Teeth cannot cut it. Shy fish see it.'),
  leader('leader-wire-heavy', 'Heavy wire leader', 400, 0.7, true, 300, 14, 'Steel cable for large fish with large teeth.'),

  net('net-basket', 'Wicker basket', 9, 4, 0, 1, 'Room for a morning of trout.'),
  net('net-keepnet', 'Keepnet', 20, 8, 380, 4, 'Hangs in the water and keeps the catch fresh.'),
  net('net-stringer', 'Long keepnet', 70, 25, 1400, 10, 'For salmon, pike and a good day at sea.'),
  net('net-crate', 'Fish crate on ice', 220, 90, 4200, 17, 'Takes fish that you cannot lift alone.'),
  net('net-hold', 'Cold store', 700, 400, 11000, 26, 'Nothing is too large.'),
];
export default terminal;
