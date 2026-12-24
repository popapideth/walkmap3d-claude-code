import { describe, expect, it } from 'vitest';
import { roundCorners } from './smooth.ts';

type XY = [number, number];
const sharpest = (p: XY[]) => Math.max(...p.slice(2).map((c, i) => {
  const [a, b] = [p[i], p[i + 1]];
  const turn = Math.atan2(c[1] - b[1], c[0] - b[0]) - Math.atan2(b[1] - a[1], b[0] - a[0]);
  return Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn)));
}));

describe('roundCorners', () => {
  const corner: XY[] = [[0, 0], [100, 0], [100, 100]];

  it('keeps both ends and leaves no sharp bend', () => {
    const out = roundCorners(corner, 90);
    expect(out[0]).toEqual([0, 0]);
    expect(out.at(-1)).toEqual([100, 100]);
    expect(sharpest(out)).toBeLessThan(0.2);
  });

  it('barely moves a corner where something joins', () => {
    const out = roundCorners(corner, 90, [[100, 0]], 4);
    const nearest = Math.min(...out.map(([x, y]) => Math.hypot(x - 100, y)));
    expect(nearest).toBeLessThanOrEqual(4.1);
  });
});
