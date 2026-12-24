import type { CatchRecord } from '../sim/types';
export const kg = (w: number) => (w < 1 ? `${Math.round(w * 1000)} g` : `${w.toFixed(2)} kg`);
export const catchLines = (r: CatchRecord) => ({ weight: kg(r.weight), length: `${Math.round(r.length * 100)} cm`, reward: `+${r.xp} XP${r.credits ? `    ${r.credits} credits if kept` : ''}`, tier: r.tier === 'common' ? '' : r.tier === 'trophy' ? 'Trophy' : 'Unique' });
/** How far the drill is through the ice. */
export const drilling = (depth: number, thickness: number) => `Drilling, ${Math.round(depth * 100)} cm of ${Math.round(thickness * 100)} cm`;
/** What went wrong, for each way to lose a fish. */
export const LOST = { line: 'The line broke. Loosen the drag.', rod: 'The rod broke. You can repair it in the menu.', teeth: 'It bit through the line. A wire leader stops that.', hook: 'It threw the hook. Keep the line tight.' };
