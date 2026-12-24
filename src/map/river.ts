/** The river's drawn shape, in world units: the near bank is the map's line, the far bank runs beside it. */
import { mapToWorld } from '../camera/math.ts';
import { displayPoint } from './layout.ts';
import { roundCorners } from './smooth.ts';

type XY = [number, number];

/** 40% of the first drawing, the user's choice. */
export const RIVER_WIDTH = 21.6;
/** Land left behind the far bank, for one line of trees. */
export const TREE_STRIP = 6;

export const nearBank = (river: XY[]) => roundCorners(river.map((p) => {
  const { x, z } = mapToWorld(...displayPoint(p));
  return [x, z] as XY;
}), 12).map(([x, z]) => ({ x, z }));

/** z of the near bank at x. Past the last points the bank carries on level. */
export function bankZ(bank: { x: number; z: number }[], x: number) {
  const i = bank.findIndex((p) => p.x >= x);
  if (i === -1) return bank[bank.length - 1].z;
  if (i === 0) return bank[0].z;
  const [a, b] = [bank[i - 1], bank[i]];
  return a.z + ((b.z - a.z) * (x - a.x)) / (b.x - a.x);
}
