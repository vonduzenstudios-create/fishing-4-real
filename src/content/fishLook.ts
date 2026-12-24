/**
 * What a fish looks like. The model and its skin are built from this alone, in render/fishShape.ts and render/fishSkin.ts.
 *
 * Start with `form`, the colours and the proportions, and look at the result:
 *   node tools/fish.mjs shots/fish.jpg nile-perch
 * Add the optional fields only where the fish differs from its form.
 *
 * Positions run along the fish: 0 is the nose and 1 is the end of the tail fin, so the tail root is near 0.87.
 * Heights on the flank (`v`) run from 0 at the belly to 1 on the back. Colours are what a photograph shows, as '#rrggbb'.
 */
export interface FishLook {
  /** The build, which sets the outline, the fins, the head and the scales. Default 'trout'. */
  form?: FishForm;
  /** Height and width of the body at its thickest, as fractions of the length. For a flatfish, depth is across the disc and width is its thickness. */
  depth: number;
  width: number;
  snout: number; // 0 blunt .. 1 pointed
  tailFork: number; // 0 square .. 1 deep fork
  back: string; flank: string; belly: string; // for a flatfish: the edge, the eyed side and the blind side
  spots?: { color: string; density: number; size: number; halo?: string; /** Lowest place on the flank. Default 0.46. */ from?: number };
  /** One soft band along the middle of the flank. */
  stripe?: { color: string; width: number; strength: number };
  finColor: string;
  leadingEdge?: string; // white leading edge of a char's fins
  shine: number; // 0 dull skin .. 1 silver
  adipose: boolean;

  /** Bars, blotches, eye spots and patches of colour, painted in this order. */
  marks?: FishMark[];
  /** Scales from the gills to the tail root. A trout has about 130, a perch 60, an arapaima 28. 0 is bare skin. */
  scales?: number;
  /** Colour on the rim of each scale, from this place along the body to the tail: the red of an arapaima. */
  scaleEdge?: { color: string; strength: number; from?: number };
  /** Half heights above and below the axis as fractions of `depth`, from nose to tail root: [position, above, below]. Replaces the outline of the form. */
  outline?: [at: number, above: number, below: number][];
  tail?: 'fork' | 'square' | 'round' | 'moon' | 'point';
  /** Length of the tail fin as a fraction of the fish. */
  tailLength?: number;
  /** Fins on the back and behind the vent, from front to rear. An empty list means none. */
  dorsal?: FishFin[];
  anal?: FishFin[];
  /** Length of the paired fins as fractions of the fish. 0 leaves them out. */
  pectoral?: number;
  pelvic?: number;
  /** Whiskers. `at` is where they grow, `length` is a fraction of the fish. */
  barbels?: { at: 'lip' | 'nose' | 'chin'; length: number; color?: string }[];
  /** Length of the mouth as a fraction of the fish. A trout has 0.085. */
  mouth?: number;
  /** -1 the mouth opens below the snout .. 0 even jaws .. 1 the lower jaw juts out. */
  jaw?: number;
  /** Bends the snout down, as a fraction of the length: 0.05 for an elephantfish. Narrow the front with `outline` too. */
  droop?: number;
  /** Teeth that show, 0..1. */
  teeth?: number;
  /** `size` is the diameter as a fraction of the fish. */
  eye?: { size?: number; color?: string };
  /** Colour of single fins, when they differ from `finColor`. */
  finColors?: { tail?: string; dorsal?: string; anal?: string; pectoral?: string; pelvic?: string };
}

export type FishForm =
  | 'trout' // trout, char, salmon, grayling, whitefish
  | 'perch' // perch, bass, Nile perch, snapper, grouper, redfish: a spiny fin, then a soft one
  | 'deep' // tilapia, piranha, tambaqui, bream: a high, narrow body
  | 'cod' // cod, haddock, saithe: three fins on the back and two below
  | 'catfish' // a flat, wide head with whiskers, and bare skin
  | 'flatfish' // halibut, plaice, flounder: lies on its side with both eyes up
  | 'pike' // pike, barracuda, gar: long, with the fins far back
  | 'eel' // burbot, ling, wolffish, eel: long, with one low fin along the back
  | 'tuna' // tuna, mackerel, jack: a thin tail root and a moon-shaped tail
  | 'tarpon' // tarpon, tigerfish, bonefish, shad: large bright scales and a deep fork
  | 'arapaima'; // arapaima, arowana: huge scales, with the fins at the rear

export interface FishFin {
  /** Where its root begins and ends. */
  from: number; to: number;
  /** Height as a fraction of the length of the fish. */
  height: number;
  /** 'soft' leans back, 'spiny' has points, 'low' keeps one height, 'sail' is high and round, 'sickle' has a long front tip. Default 'soft'. */
  shape?: 'soft' | 'spiny' | 'low' | 'sail' | 'sickle';
}

export type FishMark =
  /** Upright bars between two places along the body. `to` and `down` say how far they reach. */
  | { type: 'bars'; color: string; count: number; width: number; strength: number; from?: number; to?: number; /** Lowest v. Default 0.25. */ down?: number; /** 0 straight .. 1 wavy, as on a mackerel. */ wave?: number }
  /** Thin lines along the body, one per row. */
  | { type: 'lines'; color: string; count: number; strength: number; /** Range of v. */ between?: [number, number] }
  /** More round spots, in another colour than `spots`: the red ones of a brown trout, the pink ones of a char. `between` is the range of v. */
  | { type: 'dots'; color: string; density: number; size: number; strength: number; halo?: string; between?: [number, number] }
  /** Uneven clouds and marbling. `size` is a fraction of the length. */
  | { type: 'blotches'; color: string; size: number; density: number; strength: number; /** Lowest v. Default 0.35. */ down?: number }
  /** A dark spot with a pale ring, such as on the tail of a peacock bass. */
  | { type: 'eyespot'; at: [number, number]; size: number; color: string; ring: string }
  /** A soft area of one colour: a red belly, a dark cheek, a spot at the shoulder. `size` is [along, up], as at. */
  | { type: 'patch'; at: [number, number]; size: [number, number]; color: string; strength: number };
