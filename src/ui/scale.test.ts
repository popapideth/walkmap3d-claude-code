import { describe, expect, it } from 'vitest';
import { uiScale } from './scale.ts';

describe('uiScale', () => {
  it('keeps the boxes at the size the user chose on a large screen', () => {
    for (const [w, h] of [[1914, 915], [1536, 730], [1440, 900], [1366, 720]]) expect(uiScale(w, h), `${w}x${h}`).toBe(1);
  });
  it('makes them smaller with a smaller computer screen, but never too small to read', () => {
    expect(uiScale(1024, 768)).toBeCloseTo(0.75, 2);
    expect(uiScale(1280, 650)).toBeCloseTo(0.903, 2);
    expect(uiScale(720, 600)).toBe(0.72);
  });
});
