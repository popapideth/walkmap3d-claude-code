import { describe, expect, it } from 'vitest';
import map from '../../public/data/map.json';
import type { MapData } from './types.ts';
import { duplicateNumbers, validateMap } from './validate.ts';

const m = map as unknown as MapData;

describe('public/data/map.json', () => {
  it('is valid', () => {
    expect(validateMap(m)).toEqual([]);
  });
  it('shares a number only where the reference map does', () => {
    expect(duplicateNumbers(m.houses)).toEqual(['204/1', '355', '54/1', '77/3', '91']);
  });
  it('has one entry per rowhouse unit', () => {
    for (const no of ['71/3', '71/5', '71/8', '71/9', '71/10', '5', '5/1', '5/2'])
      expect(m.houses.filter((h) => h.no === no && h.type === 'rowhouse'), no).toHaveLength(1);
  });
  it('counts 35/3 once: the label on the temple is not a house', () => {
    expect(m.houses.filter((h) => h.no === '35/3')).toHaveLength(1);
  });
  it('has one village head, at 69/1', () => {
    expect(m.houses.filter((h) => h.marks.includes('village_head')).map((h) => h.no)).toEqual(['69/1']);
  });
});
