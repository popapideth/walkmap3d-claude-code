import { expect, it } from 'vitest';
import { starPoints } from './star.ts';

it('has five points standing upright, one at the top', () => {
  const p = starPoints(1, 0.5);
  expect(p).toHaveLength(10);
  expect(p[0][0]).toBeCloseTo(0);
  expect(p[0][1]).toBeCloseTo(1);
  expect(p.filter(([x, y]) => Math.abs(Math.hypot(x, y) - 1) < 1e-9)).toHaveLength(5);
});
