import { describe, expect, it } from 'vitest';
import { soiName } from './soi.ts';

describe('soiName', () => {
  it('lies half way along the soi, not at the middle point of its list', () => {
    const s = soiName('ซอยเทศบาล 3', [{ x: 0, z: 0 }, { x: 0, z: 30 }, { x: 0, z: 32 }, { x: 0, z: 40 }], 1.6);
    expect([s.x, s.z]).toEqual([0, 20]);
  });
  it('is as tall as the soi is wide, and never longer than the soi', () => {
    const long = soiName('ซอยเทศบาล 3', [{ x: 0, z: 0 }, { x: 0, z: 100 }], 1.6);
    expect(long.height).toBeCloseTo(1.6);
    expect(long.length).toBeLessThan(20);
    const short = soiName('ซอยร้านซ่อมโทรศัพท์', [{ x: 0, z: 0 }, { x: 0, z: 8 }], 1.6);
    expect(short.length).toBeLessThanOrEqual(8);
    expect(short.height).toBeLessThan(1.6);
  });
  it('reads left to right, or from the bottom of the screen up, however the soi was drawn', () => {
    const along = (dx: number, dz: number) => {
      const { angle } = soiName('ซอย', [{ x: 0, z: 0 }, { x: dx, z: dz }], 1.6);
      return [Math.round(Math.cos(angle)) + 0, Math.round(-Math.sin(angle)) + 0]; // the way the words run, as x, z
    };
    expect(along(10, 0)).toEqual([1, 0]);
    expect(along(-10, 0)).toEqual([1, 0]);
    expect(along(0, 10)).toEqual([0, -1]);
    expect(along(0, -10)).toEqual([0, -1]);
  });
});
