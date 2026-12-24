import type { CatchRecord } from '../sim/types';
export const kg = (w: number) => (w < 1 ? `${Math.round(w * 1000)} g` : `${w.toFixed(2)} kg`);
export const catchLines = (r: CatchRecord) => ({ weight: kg(r.weight), length: `${Math.round(r.length * 100)} cm`, reward: `+${r.xp} XP${r.credits ? `    ${r.credits} credits if kept` : ''}`, tier: r.tier === 'common' ? '' : r.tier === 'trophy' ? 'Trophy' : 'Unique' });
