import { describe, expect, it } from 'vitest';
import { aboveRoad, soiName, underName } from './soi.ts';

describe('soiName', () => {
  it('lies half way along the soi, not at the middle point of its list', () => {
    const s = soiName('ซอยเทศบาล 3', [{ x: 0, z: 0 }, { x: 0, z: 30 }, { x: 0, z: 32 }, { x: 0, z: 40 }], 1.6);
    expect([s.x, s.z]).toEqual([0, 20]);
  });
  it('stands a little taller than the soi is wide, and is never longer than the soi', () => {
    const long = soiName('ซอยเทศบาล 3', [{ x: 0, z: 0 }, { x: 0, z: 100 }], 1.6);
    expect(long.height).toBeCloseTo(1.92);
    expect(long.length).toBeLessThan(20);
    const short = soiName('ซอยร้านซ่อมโทรศัพท์', [{ x: 0, z: 0 }, { x: 0, z: 8 }], 1.6);
    expect(short.length).toBeLessThanOrEqual(8);
    expect(short.height).toBeLessThan(1.92);
  });
  it('reads left to right, or from the top of the screen down, however the soi was drawn', () => {
    const along = (dx: number, dz: number) => {
      const { angle } = soiName('ซอย', [{ x: 0, z: 0 }, { x: dx, z: dz }], 1.6);
      return [Math.round(Math.cos(angle)) + 0, Math.round(-Math.sin(angle)) + 0]; // the way the words run, as x, z
    };
    expect(along(10, 0)).toEqual([1, 0]);
    expect(along(-10, 0)).toEqual([1, 0]);
    expect(along(0, 10)).toEqual([0, 1]);
    expect(along(0, -10)).toEqual([0, 1]);
  });
  it('clears the centre line from under the name, with room for the dashes themselves', () => {
    const name = soiName('ซอยเทศบาล 3', [{ x: 5, z: 0 }, { x: 5, z: 100 }], 1.6);
    const at = (x: number, z: number) => underName({ x, z }, name);
    expect(at(5, 50)).toBe(true);
    expect(at(5, 50 + name.length / 2 + 0.5)).toBe(true); // a dash here would reach into the name
    expect(at(5, 50 + name.length / 2 + 1.2)).toBe(false);
    expect(at(9, 50)).toBe(false); // another road beside it
  });
});

describe('aboveRoad', () => {
  const main: [number, number][] = [[0, 600], [2000, 640]];
  it('keeps the part of a soi above the main road, where the paper map writes its name', () => {
    expect(aboveRoad([[1000, 200], [1000, 500], [1000, 1400]], main)).toEqual([[1000, 200], [1000, 500], [1000, 620]]);
  });
  it('leaves a soi that stops short of the main road as it is', () => {
    expect(aboveRoad([[500, 200], [500, 590]], main)).toEqual([[500, 200], [500, 590]]);
  });
});
