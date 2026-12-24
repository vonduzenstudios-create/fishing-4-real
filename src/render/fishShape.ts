import * as THREE from 'three';
import type { FishFin, FishForm, FishLook } from '../content/fishLook';
import { clamp, lerp, smoothstep } from '../core/math';

// ---------------------------------------------------------------------------------------------------------------------
// The body of a fish as numbers and triangles. The fish is one metre long, nose at x = +0.5, back at +y.
// `u` runs from the nose (0) to the end of the tail fin (1). `v` runs over one flank from the belly (0) to the back (1).
// ---------------------------------------------------------------------------------------------------------------------

type Curve3 = [at: number, a: number, b: number][];
interface Form {
  outline: Curve3;
  /** Half width as a fraction of `width`. */
  girth: [number, number][];
  /** Shape of the cross section: 1 is an ellipse, more is a lens with a sharp back, less is a box. */
  section: number;
  /** Roundness of the nose, as a fraction of the length. */
  nose: number;
  gill: number; mouth: number; jaw: number; eye: [u: number, up: number, size: number];
  tail: NonNullable<FishLook['tail']>; tailLength: number; span: number;
  dorsal: FishFin[]; anal: FishFin[];
  pectoral: { length: number; up: number }; pelvic: { length: number; at: number };
  scales: number;
  barbels?: FishLook['barbels'];
  /** Waves along the body when it swims, and how much of the body takes part (1 = only the tail .. 0 = all of it). */
  swim: { waves: number; stiff: number };
}

const TROUT: Form = {
  outline: [[0, 0.10, 0.10], [0.04, 0.215, 0.215], [0.09, 0.305, 0.315], [0.15, 0.375, 0.395], [0.22, 0.43, 0.455], [0.32, 0.475, 0.51], [0.42, 0.475, 0.525], [0.52, 0.43, 0.49], [0.62, 0.345, 0.4], [0.7, 0.265, 0.29], [0.78, 0.2, 0.205], [0.84, 0.18, 0.18], [0.88, 0.195, 0.195]],
  girth: [[0, 0.24], [0.04, 0.46], [0.09, 0.68], [0.15, 0.84], [0.22, 0.93], [0.34, 1], [0.46, 0.94], [0.58, 0.76], [0.7, 0.48], [0.8, 0.26], [0.88, 0.13]],
  section: 0.94, nose: 0.034, gill: 0.205, mouth: 0.1, jaw: 0, eye: [0.079, 0.34, 0.03],
  tail: 'fork', tailLength: 0.135, span: 0.23,
  dorsal: [{ from: 0.4, to: 0.52, height: 0.105 }], anal: [{ from: 0.665, to: 0.75, height: 0.095 }],
  pectoral: { length: 0.125, up: -0.62 }, pelvic: { length: 0.09, at: 0.485 }, scales: 125, swim: { waves: 0.85, stiff: 0.45 },
};
const PERCH: Form = {
  ...TROUT,
  outline: [[0, 0.06, 0.08], [0.05, 0.19, 0.19], [0.11, 0.33, 0.29], [0.2, 0.47, 0.38], [0.3, 0.56, 0.42], [0.4, 0.575, 0.425], [0.5, 0.53, 0.42], [0.6, 0.42, 0.37], [0.68, 0.31, 0.28], [0.76, 0.21, 0.2], [0.82, 0.17, 0.17], [0.86, 0.175, 0.175]],
  section: 1.02, nose: 0.026, gill: 0.255, mouth: 0.105, jaw: 0.35, eye: [0.098, 0.5, 0.036],
  tail: 'square', tailLength: 0.15, span: 0.2,
  dorsal: [{ from: 0.29, to: 0.5, height: 0.095, shape: 'spiny' }, { from: 0.51, to: 0.69, height: 0.1 }], anal: [{ from: 0.6, to: 0.71, height: 0.095 }],
  pectoral: { length: 0.14, up: -0.22 }, pelvic: { length: 0.12, at: 0.29 }, scales: 60, swim: { waves: 0.8, stiff: 0.55 },
};
const FORMS: Record<FishForm, Form> = {
  trout: TROUT,
  perch: PERCH,
  deep: {
    ...PERCH,
    outline: [[0, 0.05, 0.07], [0.05, 0.16, 0.16], [0.1, 0.28, 0.25], [0.18, 0.42, 0.36], [0.28, 0.51, 0.44], [0.38, 0.53, 0.47], [0.48, 0.5, 0.46], [0.58, 0.41, 0.4], [0.67, 0.28, 0.28], [0.74, 0.17, 0.17], [0.8, 0.135, 0.135], [0.84, 0.14, 0.14]],
    section: 1.15, gill: 0.26, mouth: 0.06, jaw: 0.1, eye: [0.105, 0.42, 0.045], tailLength: 0.17, span: 0.27,
    dorsal: [{ from: 0.29, to: 0.73, height: 0.11, shape: 'spiny' }], anal: [{ from: 0.58, to: 0.735, height: 0.12 }],
    pectoral: { length: 0.2, up: -0.2 }, pelvic: { length: 0.15, at: 0.3 }, scales: 34, swim: { waves: 0.7, stiff: 0.6 },
  },
  cod: {
    ...TROUT,
    outline: [[0, 0.1, 0.1], [0.05, 0.23, 0.2], [0.11, 0.34, 0.31], [0.2, 0.45, 0.45], [0.3, 0.5, 0.5], [0.4, 0.475, 0.5], [0.5, 0.39, 0.42], [0.6, 0.29, 0.31], [0.7, 0.195, 0.205], [0.8, 0.12, 0.12], [0.87, 0.105, 0.105]],
    nose: 0.034, gill: 0.25, mouth: 0.095, jaw: -0.35, eye: [0.105, 0.52, 0.042], tail: 'square', tailLength: 0.115, span: 0.165,
    dorsal: [{ from: 0.285, to: 0.4, height: 0.105 }, { from: 0.43, to: 0.61, height: 0.08 }, { from: 0.645, to: 0.795, height: 0.065 }],
    anal: [{ from: 0.455, to: 0.625, height: 0.07 }, { from: 0.655, to: 0.795, height: 0.06 }],
    pectoral: { length: 0.12, up: -0.02 }, pelvic: { length: 0.075, at: 0.225 }, scales: 160, barbels: [{ at: 'chin', length: 0.035 }], swim: { waves: 0.95, stiff: 0.35 },
  },
  catfish: {
    ...TROUT,
    outline: [[0, 0.1, 0.1], [0.04, 0.22, 0.2], [0.1, 0.35, 0.31], [0.18, 0.46, 0.41], [0.27, 0.54, 0.46], [0.37, 0.51, 0.47], [0.48, 0.44, 0.43], [0.6, 0.36, 0.37], [0.7, 0.29, 0.31], [0.79, 0.215, 0.23], [0.86, 0.195, 0.195]],
    girth: [[0, 0.62], [0.04, 0.82], [0.1, 0.95], [0.18, 1], [0.27, 0.93], [0.38, 0.74], [0.5, 0.58], [0.62, 0.44], [0.74, 0.29], [0.86, 0.12]],
    section: 0.78, nose: 0.034, gill: 0.225, mouth: 0.05, jaw: -0.25, eye: [0.115, 0.62, 0.016], tailLength: 0.14, span: 0.2,
    dorsal: [{ from: 0.29, to: 0.365, height: 0.11 }], anal: [{ from: 0.62, to: 0.77, height: 0.07 }],
    pectoral: { length: 0.12, up: -0.55 }, pelvic: { length: 0.08, at: 0.55 }, scales: 0,
    barbels: [{ at: 'lip', length: 0.26 }, { at: 'chin', length: 0.12 }, { at: 'chin', length: 0.08 }], swim: { waves: 0.95, stiff: 0.35 },
  },
  flatfish: {
    ...TROUT,
    outline: [[0, 0.04, 0.05], [0.04, 0.12, 0.12], [0.1, 0.24, 0.22], [0.18, 0.36, 0.35], [0.3, 0.465, 0.47], [0.42, 0.5, 0.5], [0.54, 0.45, 0.45], [0.66, 0.32, 0.32], [0.76, 0.18, 0.18], [0.83, 0.1, 0.1], [0.87, 0.105, 0.105]],
    girth: [[0, 0.3], [0.05, 0.6], [0.12, 0.85], [0.25, 1], [0.45, 0.9], [0.65, 0.6], [0.8, 0.32], [0.87, 0.15]],
    section: 0.8, nose: 0.026, gill: 0.215, mouth: 0.075, jaw: 0.25, eye: [0.085, 0.1, 0.026], tail: 'square', tailLength: 0.13, span: 0.21,
    dorsal: [{ from: 0.075, to: 0.83, height: 0.075, shape: 'low' }], anal: [{ from: 0.25, to: 0.83, height: 0.075, shape: 'low' }],
    pectoral: { length: 0.09, up: -0.05 }, pelvic: { length: 0.05, at: 0.22 }, scales: 110, swim: { waves: 1.05, stiff: 0.2 },
  },
  pike: {
    ...TROUT,
    outline: [[0, 0.09, 0.12], [0.04, 0.15, 0.2], [0.09, 0.2, 0.28], [0.15, 0.31, 0.37], [0.22, 0.42, 0.43], [0.34, 0.49, 0.49], [0.48, 0.5, 0.5], [0.6, 0.48, 0.48], [0.7, 0.42, 0.42], [0.78, 0.29, 0.29], [0.84, 0.215, 0.215], [0.88, 0.22, 0.22]],
    girth: [[0, 0.42], [0.04, 0.56], [0.09, 0.62], [0.15, 0.78], [0.22, 0.92], [0.36, 1], [0.55, 0.94], [0.7, 0.68], [0.8, 0.36], [0.88, 0.14]],
    section: 0.86, nose: 0.018, gill: 0.255, mouth: 0.125, jaw: 0.5, eye: [0.115, 0.75, 0.026], tailLength: 0.125, span: 0.19,
    dorsal: [{ from: 0.68, to: 0.8, height: 0.085, shape: 'sail' }], anal: [{ from: 0.7, to: 0.8, height: 0.075, shape: 'sail' }],
    pectoral: { length: 0.09, up: -0.72 }, pelvic: { length: 0.08, at: 0.5 }, scales: 120, swim: { waves: 0.9, stiff: 0.4 },
  },
  eel: {
    ...TROUT,
    outline: [[0, 0.1, 0.1], [0.05, 0.25, 0.24], [0.1, 0.35, 0.35], [0.2, 0.47, 0.49], [0.32, 0.5, 0.5], [0.45, 0.44, 0.44], [0.6, 0.34, 0.33], [0.75, 0.23, 0.22], [0.88, 0.13, 0.13], [0.94, 0.08, 0.08]],
    girth: [[0, 0.45], [0.05, 0.75], [0.12, 0.95], [0.22, 1], [0.4, 0.82], [0.6, 0.5], [0.8, 0.26], [0.94, 0.08]],
    section: 0.86, nose: 0.03, gill: 0.19, mouth: 0.075, jaw: -0.2, eye: [0.07, 0.6, 0.02], tail: 'round', tailLength: 0.065, span: 0.07,
    dorsal: [{ from: 0.33, to: 0.42, height: 0.035, shape: 'low' }, { from: 0.44, to: 0.925, height: 0.045, shape: 'low' }], anal: [{ from: 0.5, to: 0.925, height: 0.04, shape: 'low' }],
    pectoral: { length: 0.085, up: -0.05 }, pelvic: { length: 0.07, at: 0.17 }, scales: 190, barbels: [{ at: 'chin', length: 0.04 }], swim: { waves: 1.35, stiff: 0.05 },
  },
  tuna: {
    ...TROUT,
    outline: [[0, 0.04, 0.06], [0.05, 0.19, 0.2], [0.12, 0.35, 0.35], [0.22, 0.47, 0.47], [0.34, 0.51, 0.49], [0.46, 0.47, 0.46], [0.58, 0.35, 0.36], [0.68, 0.21, 0.22], [0.76, 0.1, 0.1], [0.81, 0.055, 0.055], [0.85, 0.06, 0.06]],
    girth: [[0, 0.22], [0.05, 0.5], [0.12, 0.8], [0.24, 1], [0.4, 0.98], [0.55, 0.76], [0.68, 0.44], [0.78, 0.26], [0.85, 0.12]],
    section: 0.96, nose: 0.016, gill: 0.225, mouth: 0.085, jaw: 0.2, eye: [0.085, 0.22, 0.034], tail: 'moon', tailLength: 0.15, span: 0.28,
    dorsal: [{ from: 0.29, to: 0.45, height: 0.085, shape: 'spiny' }, { from: 0.5, to: 0.59, height: 0.095, shape: 'sickle' }], anal: [{ from: 0.54, to: 0.625, height: 0.095, shape: 'sickle' }],
    pectoral: { length: 0.17, up: 0.02 }, pelvic: { length: 0.08, at: 0.29 }, scales: 220, swim: { waves: 0.6, stiff: 0.85 },
  },
  tarpon: {
    ...TROUT,
    outline: [[0, 0.06, 0.08], [0.05, 0.16, 0.21], [0.12, 0.27, 0.36], [0.2, 0.36, 0.48], [0.32, 0.44, 0.56], [0.42, 0.45, 0.55], [0.54, 0.38, 0.47], [0.64, 0.27, 0.34], [0.72, 0.19, 0.22], [0.79, 0.15, 0.16], [0.83, 0.155, 0.155]],
    section: 1.05, nose: 0.022, gill: 0.215, mouth: 0.1, jaw: 0.75, eye: [0.082, 0.3, 0.038], tailLength: 0.17, span: 0.29,
    dorsal: [{ from: 0.44, to: 0.54, height: 0.12, shape: 'sickle' }], anal: [{ from: 0.62, to: 0.75, height: 0.1, shape: 'sickle' }],
    pectoral: { length: 0.13, up: -0.65 }, pelvic: { length: 0.085, at: 0.46 }, scales: 42, swim: { waves: 0.75, stiff: 0.6 },
  },
  arapaima: {
    ...TROUT,
    outline: [[0, 0.1, 0.13], [0.04, 0.18, 0.25], [0.09, 0.26, 0.35], [0.16, 0.37, 0.44], [0.27, 0.46, 0.5], [0.42, 0.5, 0.5], [0.56, 0.475, 0.475], [0.7, 0.39, 0.38], [0.8, 0.29, 0.28], [0.88, 0.19, 0.19], [0.93, 0.15, 0.15]],
    girth: [[0, 0.4], [0.04, 0.6], [0.1, 0.76], [0.2, 0.94], [0.35, 1], [0.52, 0.9], [0.68, 0.58], [0.82, 0.3], [0.93, 0.13]],
    section: 0.88, nose: 0.024, gill: 0.175, mouth: 0.06, jaw: 0.45, eye: [0.055, 0.42, 0.02], tail: 'round', tailLength: 0.075, span: 0.115,
    dorsal: [{ from: 0.67, to: 0.905, height: 0.055, shape: 'low' }], anal: [{ from: 0.7, to: 0.905, height: 0.055, shape: 'low' }],
    pectoral: { length: 0.09, up: -0.75 }, pelvic: { length: 0.055, at: 0.58 }, scales: 28, swim: { waves: 1.05, stiff: 0.25 },
  },
};

/** Smooth curve through points, without overshoot (monotone cubic). */
function spline(p: [number, number][]) {
  const n = p.length, d: number[] = [], m: number[] = [];
  for (let i = 0; i < n - 1; i++) d.push((p[i + 1][1] - p[i][1]) / (p[i + 1][0] - p[i][0]));
  for (let i = 0; i < n; i++) m.push(i === 0 ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i]));
  return (x: number) => {
    if (x <= p[0][0]) return p[0][1];
    if (x >= p[n - 1][0]) return p[n - 1][1];
    let i = 0; while (x > p[i + 1][0]) i++;
    const h = p[i + 1][0] - p[i][0], t = (x - p[i][0]) / h, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * p[i][1] + (t3 - 2 * t2 + t) * h * m[i] + (3 * t2 - 2 * t3) * p[i + 1][1] + (t3 - t2) * h * m[i + 1];
  };
}

export type Shape = ReturnType<typeof resolveShape>;

/** Fill in everything the look leaves open. */
export function resolveShape(look: FishLook) {
  const form = look.form ?? 'trout', f = FORMS[form];
  const tailLength = look.tailLength ?? f.tailLength, root = 1 - tailLength;
  // Outlines are written for their own tail. Stretch them to end where this tail begins.
  const fit = (last: number) => (at: number) => (at * root) / last;
  const o = look.outline ?? f.outline, fo = fit(o[o.length - 1][0]), fg = fit(f.girth[f.girth.length - 1][0]);
  const above = spline(o.map(([u, a]) => [fo(u), a])), below = spline(o.map(([u, , b]) => [fo(u), b])), girth = spline(f.girth.map(([u, w]) => [fg(u), w]));
  // The nose is round, and `snout` makes the head finer or blunter.
  const nose = f.nose * lerp(1.45, 0.6, look.snout);
  const cap = (u: number) => (u >= nose ? 1 : Math.sqrt(Math.max(0, 1 - (1 - u / nose) ** 2)));
  const head = (u: number) => lerp(lerp(1.16, 0.86, look.snout), 1, smoothstep(0, 0.17, u));
  const end = (u: number) => 1 - smoothstep(root - 0.012, root + 0.028, u);
  const top = (u: number) => above(u) * look.depth * cap(u) * head(u) * lerp(0.75, 1, end(u));
  const bottom = (u: number) => below(u) * look.depth * cap(u) * head(u) * lerp(0.75, 1, end(u));
  const cap2 = (u: number) => (u >= nose * 0.7 ? 1 : Math.sqrt(Math.max(0, 1 - (1 - u / (nose * 0.7)) ** 2)));
  const half = (u: number) => girth(u) * (look.width / 2) * cap2(u) * lerp(0.06, 1, end(u));
  const mouth = look.mouth ?? f.mouth, jaw = look.jaw ?? f.jaw;
  // The mouth line drops from the nose to its corner. An upturned jaw starts higher.
  const mouthY = (u: number) => lerp((jaw * 0.35 - 0.05) * (jaw > 0 ? top(mouth * 0.35) : bottom(mouth * 0.35)), -(0.36 - 0.16 * jaw) * bottom(mouth), clamp(u / mouth) ** 1.3);
  /** The tip of the nose sits on the mouth line, so that both lips run around it. */
  const tip = mouthY(0), axis = (u: number) => tip * (1 - smoothstep(0, nose * 2.5, u));
  /** The mouth line as a `v`. At the tip of the nose it stays between the jaws, however small they get. */
  const mouthV = (at: number) => { const u = clamp(at, 0.0005, mouth), y = mouthY(u) - axis(u), h = y < 0 ? bottom(u) : top(u); return Math.acos(clamp(-y / Math.max(h, 1e-5), -0.42, 0.42)) / Math.PI; };
  const p = f.section, droop = look.droop ?? 0;
  const S = {
    look, form, flat: form === 'flatfish', root, /** The skin texture covers this much of the length. */ skin: root + 0.03, droop, tailLength, top, bottom, half, section: p, nose, gill: f.gill, mouth, jaw, mouthY, mouthV, swim: f.swim,
    eye: { u: f.eye[0], up: f.eye[1], size: look.eye?.size ?? f.eye[2], color: look.eye?.color ?? '#b39a5c' },
    scales: look.scales ?? f.scales,
    tail: look.tail ?? f.tail, span: f.span * Math.sqrt(tailLength / f.tailLength),
    dorsal: look.dorsal ?? f.dorsal, anal: look.anal ?? f.anal,
    pectoral: { ...f.pectoral, length: look.pectoral ?? f.pectoral.length }, pelvic: { ...f.pelvic, length: look.pelvic ?? f.pelvic.length },
    barbels: look.barbels ?? f.barbels ?? [],
    /** A point on the flank. `side` is +1 or -1. */
    point(u: number, v: number, side: number, out = new THREE.Vector3()) {
      const a = v * Math.PI, c = Math.cos(a);
      return out.set(0.5 - u, axis(u) - droop * (1 - smoothstep(0, f.gill * 0.9, u)) - c * (c > 0 ? bottom(u) : top(u)), side * Math.pow(Math.max(Math.sin(a), 0), p) * half(u));
    },
    /** The `v` at a height. */
    vAt(u: number, y: number) { const h = y < 0 ? bottom(u) : top(u); return Math.acos(clamp(-y / Math.max(h, 1e-5), -1, 1)) / Math.PI; },
    /** Where the gill cover ends, at each height. */
    gillEdge: (v: number) => f.gill + 0.0022 * Math.sin(v * 23) - 0.3 * f.gill * Math.pow(Math.abs(v - 0.47) / 0.47, 2.2),
  };
  return S;
}

/** Vertices with everything the shaders need. `tint` is a colour and how much it covers the skin. `move` is how far a vertex follows the jaw, the gill cover and the free edge of a fin. */
class Builder {
  pos: number[] = []; uv: number[] = []; tint: number[] = []; move: number[] = []; idx: number[] = [];
  add(p: THREE.Vector3, u: number, v: number, tint: readonly number[] = NO_TINT, jaw = 0, gill = 0, edge = 0) {
    this.pos.push(p.x, p.y, p.z); this.uv.push(u, v); this.tint.push(tint[0], tint[1], tint[2], tint[3]); this.move.push(jaw, gill, edge);
    return this.pos.length / 3 - 1;
  }
  /** Rows of `n` vertices each, already added from `start` on. */
  grid(start: number, rows: number, n: number, flip = false) {
    for (let i = 0; i < rows - 1; i++) for (let j = 0; j < n - 1; j++) {
      const a = start + i * n + j, b = a + n;
      if (flip) this.idx.push(a, b, a + 1, a + 1, b, b + 1); else this.idx.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('tint', new THREE.Float32BufferAttribute(this.tint, 4)); g.setAttribute('move', new THREE.Float32BufferAttribute(this.move, 3));
    g.setIndex(this.idx); g.computeVertexNormals();
    return g;
  }
}
const NO_TINT = [0, 0, 0, 0] as const;
const tintOf = (hex: string, k: number) => { const c = new THREE.Color(hex); return [c.r, c.g, c.b, k]; };

/** Skin coordinates: the texture wraps around the whole fish. The right flank fills the lower half and the left flank the upper half. */
const skinV = (v: number, side: number) => (side > 0 ? v * 0.5 : 1 - v * 0.5);

export function buildBody(S: Shape, detail: number) {
  const B = new Builder(), rings: number[] = [];
  const headEnd = S.gill + 0.02, nHead = Math.round(46 * detail), nBody = Math.round(44 * detail), NV = Math.round(30 * detail), end = S.skin;
  for (let i = 0; i <= nHead; i++) rings.push(headEnd * Math.pow(i / nHead, 1.35));
  for (let i = 1; i <= nBody; i++) rings.push(lerp(headEnd, end, i / nBody));
  const jm = Math.round(NV * 0.4), wet = tintOf('#50261f', 1), p = new THREE.Vector3(), q = new THREE.Vector3(), nrm = new THREE.Vector3();
  const vm = (u: number) => lerp(S.mouthV(u), jm / NV, smoothstep(S.mouth, S.mouth + 0.12, u));
  const eyeV = S.vAt(S.eye.u, S.eye.up * S.top(S.eye.u));
  for (const side of [1, -1]) {
    const start = B.pos.length / 3;
    for (const u of rings) {
      const m = vm(u), lip = smoothstep(S.mouth * 1.5, S.mouth * 0.85, u), k = 1 - smoothstep(S.mouth * 0.93, S.mouth * 1.02, u);
      for (let j = 0; j <= NV; j++) {
        let v = j <= jm ? (m * j) / jm : m + ((1 - m) * (j - jm)) / (NV - jm);
        if (j === jm - 1) v = lerp(v, m - 0.01, lip); else if (j === jm + 1) v = lerp(v, m + 0.01, lip);
        S.point(u, v, side, p);
        // Push along the normal of the cross section: gill cover, lips and the socket of the eye.
        const e = 1e-3; S.point(u, Math.min(v + e, 1), side, q).sub(S.point(u, Math.max(v - e, 0), side, nrm));
        nrm.set(0, -q.z * side, q.y * side).normalize(); if (!Number.isFinite(nrm.y)) nrm.set(0, v < 0.5 ? -1 : 1, 0);
        const ge = S.gillEdge(v), cover = smoothstep(ge - 0.09, ge - 0.004, u) * (1 - smoothstep(ge - 0.001, ge + 0.007, u)) * Math.sin(Math.PI * clamp(v * 1.12 - 0.02));
        const lipBulge = Math.exp(-(((v - m) / 0.05) ** 2)) * smoothstep(S.mouth * 1.05, S.mouth * 0.55, u) * 0.0014;
        const de = Math.hypot(u - S.eye.u, (v - eyeV) * Math.PI * 0.5 * (S.top(S.eye.u) + S.half(S.eye.u))) / (S.eye.size * 0.5);
        p.addScaledVector(nrm, cover * 0.0055 * (S.look.width / 0.115) + lipBulge - 0.0025 * Math.exp(-((de / 1.15) ** 4)));
        const lower = j < jm ? 1 : j === jm ? 0.5 : 0;
        // The lower jaw is longer or shorter than the snout.
        p.x += lower * (S.jaw * 0.02 - 0.0025) * (S.mouth / 0.085) * (1 - smoothstep(0, S.mouth, u));
        const inner = j === jm && k > 0.01;
        if (inner) { p.z *= lerp(1, 0.8, k); p.x -= S.mouth * 0.75 * k * (1 - clamp(u / S.mouth)) ** 1.1; }
        B.add(p, u / S.skin, skinV(v, side), inner ? [wet[0], wet[1], wet[2], k] : NO_TINT, lower * smoothstep(S.mouth * 1.5, S.mouth * 0.7, u), cover);
      }
    }
    B.grid(start, rings.length, NV + 1, side < 0);
  }
  // The two flanks meet on the back and the belly. Give both the same normal there.
  const teeth = S.look.teeth ?? 0;
  if (teeth > 0) addTeeth(B, S, teeth);
  for (const b of S.barbels) for (const side of [1, -1]) if (!(b.at === 'chin' && S.barbels.length === 1 && side < 0)) addBarbel(B, S, b, side, detail);
  const g = B.build(), n = g.attributes.normal, N = rings.length * (NV + 1);
  for (let j = 0; j <= NV; j++) if (j !== jm) { n.setXYZ(j, 1, 0, 0); n.setXYZ(j + N, 1, 0, 0); } // the tip of the nose
  for (let i = 1; i < rings.length; i++) for (const j of [0, NV]) {
    const a = i * (NV + 1) + j, b = a + N, y = n.getY(a) + n.getY(b), x = n.getX(a) + n.getX(b), l = Math.hypot(x, y) || 1;
    n.setXYZ(a, x / l, y / l, 0); n.setXYZ(b, x / l, y / l, 0);
  }
  return g;
}

function addBarbel(B: Builder, S: Shape, b: NonNullable<FishLook['barbels']>[number], side: number, detail: number) {
  const nth = S.barbels.filter((x) => x.at === b.at).indexOf(b), single = b.at === 'chin' && S.barbels.length === 1;
  const u = b.at === 'nose' ? S.mouth * 0.35 : b.at === 'lip' ? S.mouth * 0.8 : S.mouth * (0.55 + nth * 0.45), v = b.at === 'nose' ? 0.72 : b.at === 'lip' ? S.mouthV(u) + 0.03 : single ? 0 : 0.14 - nth * 0.05;
  const root = S.point(u, v, side), L = b.length, tint = b.color ? tintOf(b.color, 0.9) : NO_TINT;
  // They trail back beside the body and hang a little.
  const out = side * (b.at === 'chin' ? (single ? 0 : 0.18) : 0.42), curve = new THREE.CubicBezierCurve3(root.clone().add(new THREE.Vector3(-0.002, 0, -side * 0.002)),
    root.clone().add(new THREE.Vector3(L * (b.at === 'lip' ? 0.04 : 0.02), -L * (b.at === 'nose' ? -0.18 : 0.12), out * L * 0.7)),
    root.clone().add(new THREE.Vector3(-L * 0.35, -L * (b.at === 'nose' ? 0 : 0.3), out * L * 1.1)), root.clone().add(new THREE.Vector3(-L * 0.85, -L * (b.at === 'nose' ? 0.05 : 0.34), out * L * 0.9)));
  const n = Math.max(6, Math.round(16 * detail)), m = 6, start = B.pos.length / 3, P = new THREE.Vector3(), T = new THREE.Vector3(), A = new THREE.Vector3(), C = new THREE.Vector3(), r0 = clamp(L * 0.034, 0.0016, 0.0055);
  for (let i = 0; i <= n; i++) {
    const t = i / n; curve.getPoint(t, P); curve.getTangent(t, T); A.set(0, 1, 0).cross(T).normalize(); C.crossVectors(T, A);
    for (let j = 0; j <= m; j++) {
      const a = (j / m) * Math.PI * 2, r = r0 * lerp(1, 0.18, t);
      B.add(P.clone().addScaledVector(A, Math.cos(a) * r).addScaledVector(C, Math.sin(a) * r), (u + 0.01) / S.skin, skinV(clamp(v + 0.05, 0.02, 0.98), side), tint, b.at === 'chin' ? 0.7 : 0, 0, t);
    }
  }
  B.grid(start, n + 1, m + 1);
}

function addTeeth(B: Builder, S: Shape, amount: number) {
  const white = tintOf('#e9e2cd', 1), n = Math.round(9 + 5 * amount), P = new THREE.Vector3();
  for (const side of [1, -1]) for (const up of [1, -1]) for (let i = 0; i < n; i++) {
    const u = S.mouth * lerp(0.04, 0.86, (i + (up > 0 ? 0 : 0.5)) / n), v = S.mouthV(u) + up * 0.012, h = 0.011 * amount * (S.mouth / 0.085) * (0.7 + 0.5 * Math.abs(Math.sin(i * 2.7))), w = h * 0.3;
    S.point(u, v, side, P); P.z *= 0.95; P.x += up < 0 ? S.jaw * 0.02 * (S.mouth / 0.085) * (1 - smoothstep(0, S.mouth, u)) : 0;
    const at = (dx: number, dy: number, dz: number) => B.add(P.clone().add(new THREE.Vector3(dx, dy, dz)), u / S.skin, skinV(v, side), white, up < 0 ? 1 : 0);
    const a = at(w, up * 0.003, 0), b = at(-w, up * 0.003, 0), c = at(0, up * 0.003, side * w), d = at(-w * 0.4, -up * h, side * w * 0.3), e = at(0, up * 0.003, -side * w);
    B.idx.push(a, c, d, c, b, d, b, e, d, e, a, d, a, d, c, c, d, b);
  }
}

/** Cells of the fin texture, four by four. */
export const FIN_CELLS = 4;
export type FinKind = 'tail' | 'dorsal' | 'anal' | 'pectoral' | 'pelvic' | 'adipose';
export interface FinPart { kind: FinKind; shape: NonNullable<FishFin['shape']> | 'tail'; /** Real size: along the root or across, and outward. */ size: [number, number]; rays: number }

/** All fins in one mesh. Each has its own cell in the fin texture: across the rays, and along them from the root. */
export function buildFins(S: Shape, detail: number) {
  const B = new Builder(), parts: FinPart[] = [], V = (x: number, y: number, z = 0) => new THREE.Vector3(x, y, z);
  const sheet = (part: FinPart, ns: number, nt: number, at: (s: number, t: number) => THREE.Vector3, sway = 1, copyOf = -1) => {
    const cell = copyOf >= 0 ? copyOf : parts.push(part) - 1, cx = cell % FIN_CELLS, cy = Math.floor(cell / FIN_CELLS), start = B.pos.length / 3;
    ns = Math.max(4, Math.round(ns * detail)); nt = Math.max(3, Math.round(nt * detail));
    const pad = 0.02;
    for (let i = 0; i <= ns; i++) for (let j = 0; j <= nt; j++) {
      const s = i / ns, t = j / nt;
      B.add(at(s, t), (cx + lerp(pad, 1 - pad, s)) / FIN_CELLS, (cy + lerp(pad, 1 - pad, t)) / FIN_CELLS, NO_TINT, 0, 0, t * t * sway);
    }
    B.grid(start, ns + 1, nt + 1);
    return cell;
  };
  // Tail: rays fan out from the root and bend back into the lobes.
  const L = S.tailLength + 0.012, hr = (S.top(S.root - 0.005) + S.bottom(S.root - 0.005)) * 0.47, fork = S.look.tailFork, x0 = 0.5 - S.root + 0.012, mid = (S.top(S.root) - S.bottom(S.root)) / 2, span = S.span / 2;
  const reach = (s: number) => {
    const a = Math.abs(s);
    switch (S.tail) {
      case 'fork': return lerp(1 - 0.1 * (1 - a), 1 - (0.12 + 0.52 * fork) * (1 - Math.pow(a, 1.25)), clamp(fork * 1.6)) * (1 - 0.1 * smoothstep(0.93, 1, a));
      case 'moon': return 0.2 + 0.8 * Math.pow(a, 1.55);
      case 'round': return 0.62 + 0.38 * Math.sqrt(Math.max(0, 1 - a * a * 0.92));
      case 'point': return 0.35 + 0.65 * (1 - a) ** 0.8;
      default: return 0.94 + 0.06 * a - 0.09 * smoothstep(0.86, 1, a);
    }
  };
  const spread = (s: number) => (S.tail === 'round' ? Math.sin(s * 1.35) / Math.sin(1.35) * 0.92 : S.tail === 'point' ? s * 0.55 : s);
  sheet({ kind: 'tail', shape: 'tail', size: [S.span, S.tailLength], rays: S.tail === 'moon' ? 34 : 24 }, 36, 12, (s01, t) => {
    const s = s01 * 2 - 1, l = L * reach(s), y1 = spread(s) * span, y0 = s * hr, b = y0 + (y1 - y0) * 0.62;
    return V(x0 - l * t, mid + (1 - t) ** 2 * y0 + 2 * t * (1 - t) * b + t * t * y1, 0.0022 * Math.sin(s * 7 + t * 2) * t * t);
  });
  // Fins along the back and behind the vent.
  const height = (shape: NonNullable<FishFin['shape']>, s: number) => {
    const rise = Math.sqrt(clamp(s / 0.12)), fall = Math.sqrt(clamp((1 - s) / 0.05));
    switch (shape) {
      case 'spiny': return clamp(0.5 + 2.4 * s, 0, 1) * (1 - 0.5 * smoothstep(0.3, 1, s)) * (0.75 + 0.25 * rise);
      case 'low': return Math.min(Math.sqrt(clamp(s / 0.14)), 1) * (0.82 + 0.18 * Math.sin(Math.PI * s)) * Math.max(0.35, Math.sqrt(clamp((1 - s) / 0.07)));
      case 'sail': return (0.62 + 0.38 * Math.sin(Math.PI * (0.18 + 0.72 * s))) * (0.45 + 0.55 * rise) * Math.max(0.45, fall);
      case 'sickle': return Math.max(0.24, 1 - 0.8 * Math.pow(clamp((s - 0.05) / 0.5), 0.62)) * (0.86 + 0.14 * rise) + 0.12 * smoothstep(0.88, 1, s);
      default: return (1 - 0.56 * Math.pow(s, 0.85)) * (0.72 + 0.28 * rise) * Math.max(0.6, fall);
    }
  };
  const median = (f: FishFin, up: number, kind: FinKind) => {
    const shape = f.shape ?? 'soft', len = f.to - f.from, long = clamp(len / 0.12, 1, 4);
    const lean0 = shape === 'low' ? 0.55 : shape === 'spiny' ? 0.38 : shape === 'sickle' ? 0.75 : 0.6, lean1 = shape === 'low' ? 0.7 : shape === 'spiny' ? 0.8 : 1.05;
    sheet({ kind, shape, size: [len, f.height], rays: Math.round(shape === 'spiny' ? clamp(len / 0.021, 7, 17) : clamp(len / 0.0075, 10, 90)) }, 14 * long, 8, (s, t) => {
      const u = lerp(f.from, f.to, s), base = (up > 0 ? S.top(u) : S.bottom(u)) - 0.006, l = f.height * height(shape, s) + 0.006, a = lerp(lean0, lean1, s), bend = a + 0.25 * t;
      return V(0.5 - u - Math.sin(bend) * l * t, up * (base + Math.cos(bend) * l * t), 0.0045 * Math.sin(s * 9 * Math.sqrt(long) + t * 1.5) * t * t);
    });
  };
  for (const f of S.dorsal) median(f, 1, 'dorsal');
  for (const f of S.anal) median(f, -1, 'anal');
  if (S.form === 'tuna') for (const up of [1, -1]) {
    // Finlets between the last fin and the tail.
    const from = up > 0 ? Math.max(0, ...S.dorsal.map((d) => d.to)) : Math.max(0, ...S.anal.map((d) => d.to));
    let cell = -1;
    for (let u = from + 0.022; u < S.root - 0.05; u += 0.027) cell = sheet({ kind: up > 0 ? 'dorsal' : 'anal', shape: 'soft', size: [0.012, 0.02], rays: 5 }, 4, 3, (s, t) => { const uu = u + s * 0.012; return V(0.5 - uu - t * 0.017 * (1 - 0.3 * s), up * ((up > 0 ? S.top(uu) : S.bottom(uu)) - 0.003 + t * 0.012 * (1 - s))); }, 0.2, cell);
  }
  if (S.look.adipose) {
    const long = S.form === 'catfish', from = long ? 0.6 : 0.725, len = long ? 0.13 : 0.026, h = long ? 0.032 : 0.05;
    sheet({ kind: 'adipose', shape: 'soft', size: [len, h], rays: 0 }, 12, 6, (s, t) => {
      const u = from + s * len, l = h * (long ? Math.sin(Math.PI * (0.12 + 0.75 * s)) : 1 - 0.25 * s) + 0.005;
      return V(0.5 - u - t * l * (long ? 0.5 : 0.8 + 0.25 * t), S.top(u) - 0.005 + t * l * (long ? 0.9 : 0.72 - 0.22 * t * (1 + s)));
    }, 0.3);
  }
  // Paired fins: a fan of rays from a short root.
  const paired = (kind: 'pectoral' | 'pelvic', at: number, y: number, length: number, dir: THREE.Vector3, spreadDir: THREE.Vector3, rootDir: THREE.Vector3, fan: number, blade: number) => {
    let cell = -1;
    for (const side of [1, -1]) {
      if (S.flat && kind === 'pectoral' && side < 0) length *= 0.7;
      const v = S.vAt(at, y), base = S.point(at, v, side); base.z *= 0.96; base.x -= 0.004;
      const flipZ = (p: THREE.Vector3) => p.clone().setZ(p.z * side), D = flipZ(dir), U = flipZ(spreadDir), R = flipZ(rootDir), N = new THREE.Vector3().crossVectors(D, U).normalize();
      cell = sheet({ kind, shape: 'soft', size: [length * fan, length], rays: kind === 'pectoral' ? 14 : 9 }, 12, 9, (s, t) => {
        const a = (s - 0.35) * fan, l = length * (1 - blade * Math.pow(s, 1.3)) * (0.8 + 0.2 * Math.sqrt(clamp(s / 0.12))) * Math.max(0.75, Math.sqrt(clamp((1 - s) / 0.1)));
        return base.clone().addScaledVector(R, (s - 0.3) * length * 0.2).addScaledVector(D, Math.cos(a) * l * t).addScaledVector(U, Math.sin(a) * l * t).addScaledVector(N, side * 0.05 * length * Math.sin(t * 2.2 + s * 3));
      }, 0.6, cell);
    }
  };
  const flatOut = S.flat ? 0.5 : 1, pu = S.gill + 0.012, py = S.pectoral.up * (S.pectoral.up < 0 ? S.bottom(pu) : S.top(pu)), low = S.pectoral.up < -0.4;
  const n3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).normalize();
  if (S.pectoral.length > 0) paired('pectoral', pu, py, S.pectoral.length, low ? n3(-0.86, -0.22, 0.42) : n3(-0.92, -0.08, 0.3 * flatOut), low ? n3(-0.2, -0.72, 0.1) : n3(-0.1, -1, 0.12), low ? n3(-0.7, -0.5, -0.25) : n3(-0.15, -1, 0), low ? 0.75 : 1.0, S.form === 'tuna' ? 0.75 : 0.5);
  if (S.pelvic.length > 0) paired('pelvic', S.pelvic.at, -0.93 * S.bottom(S.pelvic.at), S.pelvic.length, n3(-0.8, -0.42, 0.3), n3(-0.45, -0.2, -0.75), n3(-1, 0, -0.25), 0.7, 0.45);
  return { geometry: B.build(), parts };
}

/** Eyeballs. `uv` is the position on the disc of the eye, from -1 to 1, so that the shader can draw iris and pupil. */
export function buildEyes(S: Shape, detail: number) {
  const B = new Builder(), r = S.eye.size / 2, n = Math.max(6, Math.round(12 * detail)), m = Math.max(10, Math.round(26 * detail));
  const spots: [u: number, y: number, side: number][] = S.flat
    ? [[S.eye.u, S.eye.up * S.top(S.eye.u) - S.eye.size * 0.55, 1], [S.eye.u + 0.018, S.eye.up * S.top(S.eye.u) + S.eye.size * 0.85, 1]]
    : [[S.eye.u, S.eye.up * S.top(S.eye.u), 1], [S.eye.u, S.eye.up * S.top(S.eye.u), -1]];
  for (const [u, y, side] of spots) {
    const v = S.vAt(u, y), c = S.point(u, v, side), e = 0.004, a = S.point(u + e, v, side).sub(S.point(u - e, v, side)), b = S.point(u, v + 0.02, side).sub(S.point(u, v - 0.02, side));
    // Look mostly to the side, and a little along the skin.
    const N = new THREE.Vector3().crossVectors(b, a).multiplyScalar(side).normalize(); if (N.z * side < 0) N.negate();
    N.lerp(new THREE.Vector3(0, 0, side), 0.45).normalize();
    const X = new THREE.Vector3(1, 0, 0).addScaledVector(N, -N.x).normalize(), Y = new THREE.Vector3().crossVectors(N, X).multiplyScalar(side), start = B.pos.length / 3;
    c.addScaledVector(N, -r * 0.5);
    for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) {
      const t = (i / n) * Math.PI * 0.5, p = (j / m) * Math.PI * 2, s = Math.sin(t), dx = s * Math.cos(p), dy = s * Math.sin(p);
      B.add(c.clone().addScaledVector(X, dx * r).addScaledVector(Y, dy * r).addScaledVector(N, Math.cos(t) * r * 0.72), dx, dy);
    }
    B.grid(start, n + 1, m + 1, side > 0);
  }
  return B.build();
}
