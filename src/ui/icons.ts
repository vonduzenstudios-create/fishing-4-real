import type { TackleDef } from '../content/types';

const HOOK = 'M52 24v6a4 4 0 0 1-8 0v-2';
/** Outlines on a 64 x 36 field: the first is filled with the colour of the item, the others are drawn in metal. */
const SHAPE: Record<string, { fill?: string; line?: string }> = {
  spinner: { fill: 'M20 9c8-5 16-1 18 6-6 5-15 3-18-6z', line: 'M6 20h44M30 17h10v6H30zM50 20v5a4 4 0 0 0 8 0' },
  spoon: { fill: 'M10 18c6-9 24-10 36 0-12 10-30 9-36 0z', line: 'M4 18h6M46 18h4v5a4 4 0 0 0 8 0' },
  crankbait: { fill: 'M8 17c8-9 26-9 42 0-16 9-34 9-42 0z', line: 'M10 19l-5 6M26 24v4a3 3 0 0 0 6 0M50 17v6a4 4 0 0 0 8 0M17 15h.5' },
  popper: { fill: 'M10 11c12-3 30 1 40 7-10 6-28 10-40 7 3-4 3-10 0-14z', line: 'M4 18h7M28 25v4a3 3 0 0 0 6 0M50 18v5a4 4 0 0 0 8 0M18 15h.5' },
  frog: { fill: 'M12 18c4-10 22-12 28-2l10-8 6 4-10 6 10 6-6 4-10-6c-6 8-24 6-28-4z', line: 'M4 18h8M18 11h.5M20 26v4a4 4 0 0 0 8 0' },
  jig: { fill: 'M20 13c14-6 24-4 38-8-6 8-6 14 0 22-14-3-26-2-38-8z', line: 'M8 16a6 6 0 1 0 12 0 6 6 0 1 0-12 0M20 16h26v-7a4 4 0 0 0-8 0' },
  soft: { fill: 'M8 18c8-8 24-7 38-2l12-7c-3 6-3 12 0 18l-12-7c-14 5-30 6-38-2z', line: 'M4 18h5M36 15V8a4 4 0 0 0-8 0M16 16h.5' },
  float: { fill: 'M22 18a10 10 0 0 1 20 0z', line: 'M22 18a10 10 0 0 0 20 0zM32 8V2M32 28v6' },
  bottom: { fill: 'M12 24c0-8 4-14 7-14s7 6 7 14z', line: `M19 10V4h33v12${HOOK.slice(6)}M52 16v8` },
  worm: { fill: 'M8 22c6-12 12 8 20-2s12 6 26-6c2 4-10 16-20 8-8 8-16-2-26 0z' }, eggs: { fill: 'M16 18a6 6 0 1 1 12 0 6 6 0 1 1-12 0M27 13a6 6 0 1 1 12 0 6 6 0 1 1-12 0M28 25a6 6 0 1 1 12 0 6 6 0 1 1-12 0M39 19a6 6 0 1 1 12 0 6 6 0 1 1-12 0' },
  insect: { fill: 'M14 20c6-8 24-10 34-2-8 8-26 10-34 2z', line: 'M24 14l-6-8M32 13l2-8M26 25l-5 7M36 24l5 7M48 17l8-5' }, fly: { fill: 'M16 18c4-10 14-14 22-12-2 6-4 9-8 12zM18 20h26l-4 5H20z', line: 'M8 21h40v5a4 4 0 0 0 8 0' },
  fish: { fill: 'M8 18c8-9 26-9 38-1l10-7v16l-10-7c-12 8-30 8-38-1z', line: 'M16 16h.5' }, chunk: { fill: 'M14 10l30-2 6 14-10 8H18L10 20z', line: 'M20 14l22-1M18 20l26 0' },
  dough: { fill: 'M20 18a12 10 0 1 1 24 0 12 10 0 1 1-24 0' }, shrimp: { fill: 'M12 12c16-8 36 0 38 16l-8 2c-4-10-14-14-28-12z', line: 'M12 13L4 6M14 13L4 12M24 20l-3 8M31 22l-2 8' },
  hook: { line: 'M18 6h24v14a9 9 0 0 1-18 0v-3l5 4' }, leader: { line: 'M8 26c8-24 18 14 26-6s14-8 22 4' }, wire: { line: 'M6 18h52M6 15l4 6M14 15l4 6M22 15l4 6M30 15l4 6M38 15l4 6M46 15l4 6' },
  rod: { fill: 'M4 30l16-9 2 3-15 9z', line: 'M20 22L60 4M32 17v4M44 11v4M54 7v3' }, reel: { fill: 'M24 14h18v14H24z', line: 'M32 14V6M22 4h20M42 21h8v-8M20 12h4v18h-4M50 10h4' },
  line: { fill: 'M20 10h24v16H20z', line: 'M16 7h32M16 29h32M20 14h24M20 18h24M20 22h24M44 26c8 0 6 6 14 6' }, net: { line: 'M14 8h36M16 8l4 22h24l4-22M20 14h26M21 20h23M22 26h20M26 8l2 22M38 8l-2 22' },
};
const nameOf = (t: TackleDef) => (t.type === 'lure' || t.type === 'bait' ? t.look : t.type === 'floatRig' ? t.rig ?? 'float' : t.type === 'leader' && t.wire ? 'wire' : t.type);

/** The outlines of a piece of tackle, for drawing it on a canvas. `other` is the shape to use when there is none. */
export function shapeOf(t: TackleDef | undefined, other = 'worm') { return { ...(SHAPE[t ? nameOf(t) : other] ?? SHAPE[other]), color: t && 'color' in t ? t.color : '#8d4a3f' }; }

export function icon(t: TackleDef) {
  const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg'), s = SHAPE[nameOf(t)] ?? {};
  svg.setAttribute('viewBox', '0 0 64 36'); svg.setAttribute('aria-hidden', 'true'); svg.classList.add('icon');
  const path = (d: string, fill: string) => { const p = document.createElementNS(NS, 'path'); p.setAttribute('d', d); p.setAttribute('fill', fill); svg.append(p); };
  if (s.fill) path(s.fill, 'color' in t ? t.color : '#5a6468');
  if (s.line) path(s.line, 'none');
  return svg;
}
