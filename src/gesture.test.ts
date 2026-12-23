import { describe, expect, it } from 'vitest';
import { Gesture } from './gesture.ts';

describe('Gesture', () => {
  it('one finger pans by its movement', () => {
    const g = new Gesture();
    g.down(1, 10, 10);
    expect(g.move(1, 15, 12)).toEqual({ pan: { from: { x: 10, y: 10 }, to: { x: 15, y: 12 } } });
  });
  it('two fingers zoom about their midpoint', () => {
    const g = new Gesture();
    g.down(1, 0, 0);
    g.down(2, 100, 0);
    const out = g.move(2, 200, 0);
    expect(out.zoom).toEqual({ factor: 2, x: 100, y: 0 });
    expect(out.pan).toEqual({ from: { x: 50, y: 0 }, to: { x: 100, y: 0 } });
  });
  it('does not jump after lifting one finger of a pinch', () => {
    const g = new Gesture();
    g.down(1, 0, 0);
    g.down(2, 100, 0);
    g.up(1);
    expect(g.move(2, 101, 0)).toEqual({ pan: { from: { x: 100, y: 0 }, to: { x: 101, y: 0 } } });
  });
  it('ignores a pointer that was never pressed', () => {
    expect(new Gesture().move(9, 1, 1)).toEqual({});
  });
});
