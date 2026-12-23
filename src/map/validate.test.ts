import { describe, expect, it } from 'vitest';
import type { MapData } from './types.ts';
import { duplicateNumbers, mapStats, normalizeNo, validateMap } from './validate.ts';

const valid = (): MapData => ({
  nextId: 3,
  houses: [
    { id: 'h001', no: '69/1', u: 100, v: 100, type: 'house', marks: ['village_head', 'volunteer'] },
    { id: 'h002', no: null, u: 200, v: 100, type: 'shop', marks: [], name: 'ร้านตัวอย่าง' },
  ],
  roads: [{ name: 'ซอยตัวอย่าง', points: [[0, 0], [10, 10]], width: 16 }],
  river: [[0, 0], [2000, 0]],
  landmarks: [{ type: 'banana', name: 'สวนกล้วย', u: 500, v: 500, w: 100, h: 80 }],
});

describe('normalizeNo', () => {
  it('trims spaces and converts Thai digits', () => {
    expect(normalizeNo(' 69 / 1 ')).toBe('69/1');
    expect(normalizeNo('๖๙/๑')).toBe('69/1');
  });
  it('treats blank as no number', () => {
    expect(normalizeNo('  ')).toBeNull();
  });
  it('rejects anything else', () => {
    for (const bad of ['69-1', 'ก12', '69/', '/1']) expect(normalizeNo(bad)).toBeUndefined();
  });
});

describe('validateMap', () => {
  it('accepts a valid map', () => {
    expect(validateMap(valid())).toEqual([]);
  });
  const broken: [string, (m: any) => void][] = [
    ['duplicate id', (m) => (m.houses[1].id = 'h001')],
    ['bad id', (m) => (m.houses[1].id = 'x2')],
    ['id not below nextId', (m) => (m.houses[1].id = 'h003')],
    ['bad number', (m) => (m.houses[0].no = '69-1')],
    ['u outside', (m) => (m.houses[0].u = 2001)],
    ['v outside', (m) => (m.houses[0].v = -1)],
    ['unknown house type', (m) => (m.houses[0].type = 'castle')],
    ['unknown mark', (m) => (m.houses[0].marks = ['king'])],
    ['one-point road', (m) => (m.roads[0].points = [[0, 0]])],
    ['zero-width road', (m) => (m.roads[0].width = 0)],
    ['unknown landmark', (m) => (m.landmarks[0].type = 'zoo')],
    ['landmark outside', (m) => (m.landmarks[0].u = 9999)],
  ];
  it.each(broken)('reports %s', (_name, breakIt) => {
    const m = valid();
    breakIt(m);
    expect(validateMap(m).length).toBeGreaterThan(0);
  });
  it('reports a non-object without throwing', () => {
    for (const bad of [null, 5, 'x', {}, { houses: 1 }, { ...valid(), houses: [null] }])
      expect(validateMap(bad).length).toBeGreaterThan(0);
  });
});

describe('counting', () => {
  const m = valid();
  m.houses.push({ id: 'h003', no: '69/1', u: 1, v: 1, type: 'house', marks: ['volunteer'] });
  m.houses.push({ id: 'h004', no: null, u: 1, v: 1, type: 'house', marks: [] });
  it('lists numbers used by more than one house, ignoring houses without one', () => {
    expect(duplicateNumbers(m.houses)).toEqual(['69/1']);
  });
  it('counts roofs, unique numbers, volunteers and duplicates', () => {
    expect(mapStats(m)).toEqual({ roofs: 4, uniqueNumbers: 1, volunteers: 2, duplicates: ['69/1'] });
  });
});
