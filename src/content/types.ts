import type * as THREE from 'three';
import type { WaterParams } from '../render/water';
import type { Rng } from '../core/math';
import type { FishLook } from './fishLook';

// ---------------------------------------------------------------------------------------------------------------------
// Contracts between the engine and the content. Content lives in one file (or folder) per item and is found on its own:
// nothing has to be registered, so several people can add content at the same time without touching the same file.
// ---------------------------------------------------------------------------------------------------------------------

/** Names of ground texture sets in public/assets/textures. */
export interface GroundDef {
  /** Up to five texture sets, metres per repeat, and a tint. The first one is the base. */
  layers: { set: string; scale: number; tint?: [number, number, number]; roughness?: number; /** Clear ice with depth: the colour map holds cracks (r), bubbles (g) and frost (b). */ ice?: true }[];
  /** Weights of layers 1..4 at a point. The base takes what is left. */
  weights(x: number, z: number, height: number, slope: number): [number, number, number, number];
}

export interface ScatterDef {
  /** Model file in public/assets/models, without the extension. */
  model: string;
  /** Average metres between two neighbours. */
  spacing: number;
  /** Area to cover, metres from the origin. */
  radius: [min: number, max: number];
  /** 0 = nothing grows here, 1 = full density. */
  density(x: number, z: number, height: number): number;
  scale: [min: number, max: number];
  /** Trees get impostors in the distance. Plants sway. Stones do neither. */
  kind: 'tree' | 'plant' | 'stone';
  /** Push into the ground, metres. */
  sink?: number;
  /** Water plants: they lie on the surface instead of on the bed. */
  floats?: boolean;
  /** Tilt with the slope, 0..1. */
  align?: number;
  /** Drawn no further than this, metres. */
  far?: number;
  castShadow?: boolean;
  /** Draw this plant as a picture beyond the detailed range, up to `radius`. Trees always do. Use it for shrubs that shape the view. */
  impostor?: boolean;
  /** Multiplies the leaf colour (linear). */
  tint?: [number, number, number];
  /** GLSL for `surface()`, run on every part of the model near the player. It may change `diffuseColor` and `roughnessFactor`; `vWP` is the place in the world. */
  fragment?: string;
}

/** A frozen lake. The ice covers all water of the location. Snow and bare ice are layers of the ground like any other. */
export interface IceDef {
  /** Metres. */
  thickness: number;
  /** Height of the top of the ice above the water in a hole. Floating ice stands up by about 8 % of its thickness. */
  freeboard: number;
  /** Depth of the snow on the ice, metres. It shapes the ground that is drawn and walked on. */
  snow(x: number, z: number): number;
  /** Share of the daylight that gets through, 0..1. */
  light: number;
  /** Metres. An auger makes holes of 0.1 to 0.13. */
  holeRadius: number;
  /** Holes that are open when the player arrives. */
  holes: { x: number; z: number }[];
}

export interface LocationDef {
  id: string;
  name: string;
  region: string;
  blurb: string;
  /** Position in the menu. */
  order: number;
  lat: number;
  lon: number;
  /** Metres above sea level of the water. */
  altitude: number;
  dayOfYear: number;
  /** Solar hour when the player arrives. */
  startHour: number;
  /** Days since the new moon when a new player arrives. Default 12: a bright moon in the evening, and stars before dawn. */
  moonAge?: number;
  /** Player level that opens this location. */
  unlockLevel: number;
  spawn: { x: number; z: number; /** Compass heading in degrees, 0 = north. */ heading: number };
  /** Ground height in metres. The water surface is y = 0. +x is east, -z is north. */
  height(x: number, z: number): number;
  /** Height of something to stand on that is not the drawn ground, such as a jetty or a boat. Null = the ground. Fish and water ignore it. */
  floor?(x: number, z: number): number | null;
  /** Distance over which the authored ground turns into real elevation data. Leave out for no backdrop. */
  backdrop?: { blend: [number, number]; minHeight: number; /** How strongly tree crowns show on dark, distant slopes. Default 1. Use less for scrub and heath. */ crowns?: number };
  /** Water velocity in m/s. */
  flow(x: number, z: number): [number, number];
  water: WaterParams;
  /** The water is frozen over: fish through holes. */
  ice?: IceDef;
  /** Snow on trees and stones, 0..1. */
  snow?: number;
  /** Multiplies the exposure. Bright places such as snow need less than 1. */
  exposure?: number;
  /** Celsius, for fish activity. */
  waterTemp: number;
  ground: GroundDef;
  scatter: ScatterDef[];
  fish: { species: string; /** Number of fish present. */ count: number; /** Multiplies the size. */ size?: number }[];
  /** Chance of each weather id. */
  weather: Record<string, number>;
  ambience: {
    birds: number; insects: number; river: number; wind: number;
    /** Animals that are heard but not seen: a name from src/audio/calls, and how often a minute one may call. */
    calls?: Record<string, number>;
  };
  /** Boats for hire. Leave it out where a boat makes no sense, such as on the ice or in a narrow stream. */
  dock?: DockDef;
  /** Anything that the data above cannot say: buildings, ice sheets, animals. */
  build?(ctx: BuildContext): void | Promise<void>;
}

/** A spot on the water, and the compass heading of the bow. */
export interface Berth { x: number; z: number; heading: number }
export interface DockDef {
  /** Ids from src/content/boats that suit this water. */
  boats: string[];
  /** A jetty for them: it starts on the shore at x, z and runs `length` metres in the direction of the heading. */
  jetty?: Berth & { length: number };
  /** Where each boat lies, in the order of `boats`. Needed only without a jetty. */
  berths?: Berth[];
  /** The board with the prices. It faces the heading. */
  sign?: Berth;
}

export interface BoatDef {
  id: string;
  name: string;
  kind: 'kayak' | 'motorboat';
  /** paddle: needs both hands. pedal: leaves them free. tiller: steered sitting in the stern. wheel: steered standing at a console. */
  drive: 'paddle' | 'pedal' | 'tiller' | 'wheel';
  /** Credits to own it, and to rent it until the end of the day. */
  price: number; rent: number;
  unlockLevel: number;
  /** The kind of water it is for, in a few words. */
  use: string;
  blurb: string;
  /** Metres. */
  length: number; beam: number; draught: number;
  /** kg, with the angler and the gear. */
  mass: number;
  /** m/s on calm water. */
  topSpeed: number;
  /** Newtons at full power. */
  thrust: number;
  /** Fastest turn, radians per second. */
  turn: number;
  /** Metres of water in which its anchor still holds. */
  anchor: number;
  /** How far fish hear it at full power: 0 = silent, 1 = a big outboard. */
  noise: number;
  /** It has an echo sounder. */
  sonar: boolean;
  seats: number;
  /** Hull, and trim. */
  colors: [string, string];
}

export interface BuildContext {
  scene: THREE.Scene;
  rng: Rng;
  ground(x: number, z: number): number;
  loadModel(name: string): Promise<THREE.Group>;
  /** Called every frame. */
  onUpdate(fn: (dt: number, time: number) => void): void;
  /** Put the one lamp of the place here. It burns when it gets dark. */
  lamp(x: number, y: number, z: number): void;
  /** Play a sound from src/audio/calls at a place in the world. Silent until the player has started the game. */
  sound(id: string, x: number, y: number, z: number, gain?: number): void;
  /** Where the player stands. It keeps up with them, so read it again in `onUpdate`. */
  viewer: THREE.Vector3;
  /** Share of small plants and the like to place, 0..1. Weak hardware gets fewer. */
  density: number;
}

export type { FishLook };

export interface SpeciesDef {
  id: string;
  name: string;
  latin: string;
  /** Typical and record weight in kg. */
  weight: { common: number; trophy: number; record: number };
  /** Length in metres = lengthK * weight^(1/3). */
  lengthK: number;
  /** Body for the procedural model. All are fractions of the length unless noted. */
  look: FishLook;
  /** Preferred depth in metres, and how close to the bed: 0 = surface, 1 = bed. */
  depth: { min: number; max: number; column: number };
  /** Comfortable water temperature, Celsius. */
  temp: { min: number; max: number };
  /** Activity by hour of the day: dawn, day, dusk, night. 0..1. */
  activity: { dawn: number; day: number; dusk: number; night: number };
  /** Liking for each kind of bait or lure, 0..1. Missing means never. */
  diet: Partial<Record<BaitKind, number>>;
  /** Retrieve speed it likes, m/s, and how strictly. */
  retrieve: { speed: number; tolerance: number };
  /** How easily it is scared off, 0..1. */
  wariness: number;
  /** Sharp teeth, 0..1. They cut every leader that is not wire. Leave out for none. */
  teeth?: number;
  fight: { /** Pull in newtons per kg^(2/3). */ power: number; stamina: number; /** m/s */ speed: number; jumps: number; headshake: number };
  /** Price per kg and experience per kg. */
  value: { credits: number; xp: number };
  /** How it bites, moves and fights. What is left out is worked out from the numbers above. */
  behaviour?: FishBehaviour;
}

/** How a lure can be moved. Fish judge what they see, so these are recognised from its path through the water. */
export type RetrieveStyle = 'steady' | 'stopGo' | 'twitch' | 'liftDrop' | 'crawl' | 'still';
/**
 * slam: hits hard and turns. inhale: sucks it in quietly. peck: taps several times first.
 * run: picks the bait up and swims off with it, so give it time. lift: picks it up from the bed, and the float rises.
 */
export type BiteStyle = 'slam' | 'inhale' | 'peck' | 'run' | 'lift';
/** bulldog: heavy thumps near the bed. charge: swims at the angler, so the line goes slack. */
export type FightMove = 'run' | 'dive' | 'bulldog' | 'shake' | 'jump' | 'roll' | 'circle' | 'charge';

export interface FishBehaviour {
  bite?: BiteStyle;
  /** Liking for each retrieve. 1 = neutral, 1.4 = favourite, 0.3 = ignores it. */
  retrieves?: Partial<Record<RetrieveStyle, number>>;
  /** How often it uses each move in a fight. 0 = never, 1 = its main weapon. */
  moves?: Partial<Record<FightMove, number>>;
  /** 0 = soft, the hook tears out under hard pressure. 1 = bony, a weak strike does not go in. */
  mouth?: number;
  /** 0 = loner, 1 = tight schools that feed and flee together. */
  schooling?: number;
  /** Comes to look at a splash instead of fleeing, 0..1. */
  curiosity?: number;
  /** Speed at which it patrols instead of holding one place, m/s. For lakes and the sea. */
  cruise?: number;
}

export type BaitKind = 'spinner' | 'spoon' | 'crankbait' | 'jig' | 'fly' | 'worm' | 'eggs' | 'insect' | 'baitfish' | 'dough' | 'cutbait' | 'crustacean';

export type TackleDef = RodDef | ReelDef | LineDef | LureDef | FloatRigDef | BaitDef | HookDef | LeaderDef | NetDef | GroundbaitDef;
/** `price` 0 means that every player has it from the start and that it never runs out. */
interface TackleBase { id: string; name: string; price: number; unlockLevel: number; blurb: string }
export interface RodDef extends TackleBase { type: 'rod'; /** For the shop. */ use?: string; /** For fishing through a hole in the ice. */ ice?: true; length: number; /** Newtons per metre at the tip. */ stiffness: number; /** Newtons before it breaks. */ maxLoad: number; castWeight: [number, number]; /** 1 = bends all along, 4 = only at the tip. */ action: number; color: string }
export interface ReelDef extends TackleBase { type: 'reel'; /** Metres of line per turn of the handle. */ retrieve: number; /** Maximum drag in newtons. */ maxDrag: number; /** Metres of line of `spoolFor` mm. Thicker line takes more room. */ capacity: number; /** Line diameter in mm that `capacity` is given for. Leave out if every line fits. */ spoolFor?: number; /** Size of the model, 1 = a 2500. */ size?: number }
export interface LineDef extends TackleBase { type: 'line'; /** Breaking load in newtons. */ strength: number; /** Millimetres. */ diameter: number; stretch: number; visibility: number; color: string; /** Metres on a new spool. */ metres?: number; material?: 'mono' | 'fluoro' | 'braid' }
export interface LureDef extends TackleBase { type: 'lure'; kind: BaitKind; /** kg */ mass: number; /** Sink rate in m/s, negative floats. */ sink: number; /** Depth it dives to when pulled, metres. */ dive: number; size: number; flash: number; /** Hook size: 10 is small, 1 is medium, -4 stands for 4/0. */ hook: number; look: 'spinner' | 'spoon' | 'crankbait' | 'jig' | 'soft' | 'popper' | 'frog'; ice?: true; color: string }
/** Carries bait: below a float, or on the bed behind a sinker. A bait and a hook from the loadout replace its own. */
export interface FloatRigDef extends TackleBase { type: 'floatRig'; kind: BaitKind; mass: number; /** Metres between the float or sinker and the hook. */ leader: number; size: number; hook: number; color: string; rig?: 'float' | 'bottom'; /** Sink rate in m/s of a bottom rig. */ sink?: number }
/** Bait comes in packs. `count` is the number in one. */
export interface BaitDef extends TackleBase { type: 'bait'; kind: BaitKind; size: number; count: number; look: 'worm' | 'eggs' | 'insect' | 'fly' | 'fish' | 'chunk' | 'dough' | 'shrimp'; color: string }
/** Thrown into the water to draw fish. `count` is the number of balls in a pack. */
export interface GroundbaitDef extends TackleBase { type: 'groundbait'; /** Fish that eat one of these come to it. */ likes: BaitKind[]; /** How much more eagerly they feed there: 0.5 = half as much again. */ power: number; /** How long it lasts. */ seconds: number; count: number; color: string }
export interface HookDef extends TackleBase { type: 'hook'; hook: number; count: number }
export interface LeaderDef extends TackleBase { type: 'leader'; strength: number; visibility: number; /** Stands up to teeth. */ wire: boolean; count: number }
export interface NetDef extends TackleBase { type: 'net'; /** Total kg. */ capacity: number; /** Heaviest single fish in kg. */ maxFish: number }

/** The one fish that everybody at a place talks about. The file is named after the location. */
export interface LegendDef {
  /** Id of the location. */ id: string;
  name: string;
  species: string;
  /** kg */ weight: number;
  /** It looks at nothing else. */ baits: BaitKind[];
  /** Hours of the day when it is there, from and to. */ hours: [number, number];
  /** For the first catch. */ credits: number;
  /** Stories, from the vaguest to the most useful. The player hears them one after the other. */ clues: [string, string, string];
}

export interface WeatherDef {
  id: string;
  name: string;
  cloudCover: number; cloudDensity: number; cirrus: number; haze: number;
  /** m/s */ wind: number; gust: number;
  /** 0..1 */ rain: number;
  /** Falling snow, 0..1. */ snow?: number;
  /** Air pressure trend, -1 falling .. 1 rising. Fish feed before a front. */ pressure: number;
  /** Multiplies the appetite of all fish. */ bite: number;
}
