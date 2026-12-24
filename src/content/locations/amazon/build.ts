import type { BuildContext } from '../../types';
import { buildDeepwood } from './deepwood';
import { buildLanding } from './landing';
import { buildLilies } from './lilies';
import { FLOODED } from './look';
import { prop } from './props';
import { buildWildlife } from './wildlife';

/** Kapoks stand above everything else. A few landmarks are enough: [x, z, turn, size]. */
const KAPOKS = [[-31, -62, 0.4, 0.95], [44, -96, 2.1, 1.05], [-49, 4, 4, 0.8], [27, 58, 1.2, 0.9]] as const;

export async function build(ctx: BuildContext) {
  buildDeepwood(ctx);
  buildLilies(ctx);
  buildWildlife(ctx);
  await Promise.all([
    buildLanding(ctx),
    ...KAPOKS.map(async ([x, z, turn, size]) => {
      const tree = await prop(ctx, 'kapok', [x, ctx.ground(x, z) - 0.2, z], turn, size, true, { fragment: FLOODED, key: 'kapok', wind: { stiffness: 40, amount: 0.8 } });
      if (Math.hypot(x, z) > 60) tree.traverse((o) => { o.castShadow = false; }); // too far away for its shadow to be seen
    }),
  ]);
}
