export const REEL_DEFAULT = 0.45;
/**
 * Turns of the handle per second for a wheel setting of 0..1. The default moves a lure at the speed most fish like.
 * With a fish on, the same setting winds faster.
 */
export const reelTurns = (speed: number, fighting: boolean) => (0.3 + speed * 1.7) * (fighting ? 1.7 : 1);
