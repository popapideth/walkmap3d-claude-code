import { expect, it } from 'vitest';
import { CROWN_POINTS, CROWN_SCALE, CROWN_TIPS } from './crown.ts';
import { starPoints } from './star.ts';

it('is drawn about as wide as the volunteers\' star', () => {
  const xs = starPoints(0.95, 0.43).map(([x]) => x);
  const ball = 0.24;
  const wide = 2 * (CROWN_TIPS[2][0] + ball) * CROWN_SCALE;
  expect(Math.abs(wide - (Math.max(...xs) - Math.min(...xs)))).toBeLessThan(0.15);
});

it('has three peaks with balls on them, the middle one tallest, and a flat foot', () => {
  expect(CROWN_TIPS).toHaveLength(3);
  const [left, middle, right] = CROWN_TIPS;
  expect(left[0]).toBeCloseTo(-right[0]);
  expect(left[1]).toBeCloseTo(right[1]);
  expect(middle[0]).toBe(0);
  expect(middle[1]).toBeGreaterThan(left[1]);
  for (const tip of CROWN_TIPS) expect(CROWN_POINTS).toContainEqual(tip);
  // two valleys between the peaks, lower than every peak
  const valleys = CROWN_POINTS.filter(([x, y]) => y > 0 && Math.abs(x) < right[0] && x !== 0);
  expect(valleys).toHaveLength(2);
  for (const [, y] of valleys) expect(y).toBeLessThan(left[1]);
  expect(CROWN_POINTS.filter(([, y]) => y === 0)).toHaveLength(2);
});
