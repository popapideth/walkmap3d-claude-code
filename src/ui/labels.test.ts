import { describe, expect, it } from 'vitest';
import data from '../../public/data/map.json';
import { DEFAULTS as P, homeState } from '../camera/math.ts';
import { arrange } from '../map/arrange.ts';
import type { MapData } from '../map/types.ts';
import { flyTo, houseAnchors } from './anchors.ts';
import { fitLabels, labelItems } from './labels.ts';

const anchors = houseAnchors(arrange(data as unknown as MapData));
const numbered = anchors.filter((a) => a.no !== null);
const item = (id: string, x: number, rank: number) => ({ id, x, y: 0, w: 30, h: 20, rank });

describe('fitLabels', () => {
  it('keeps the lower rank of two that overlap', () => {
    expect(fitLabels([item('a', 0, 3), item('b', 10, 1)])).toEqual(new Set(['b']));
  });
  it('keeps both when they do not touch', () => {
    expect(fitLabels([item('a', 0, 3), item('b', 40, 3)])).toEqual(new Set(['a', 'b']));
  });
  it('moves a label to a free spot it offers rather than hide it', () => {
    const b = { ...item('b', 10, 3), spare: [[10, 20]] as [number, number][] };
    expect(fitLabels([item('a', 0, 3), b])).toEqual(new Set(['a', 'b']));
    expect([b.x, b.y]).toEqual([10, 20]);
  });
  it('keeps the first of two equals', () => {
    expect(fitLabels([item('a', 0, 3), item('b', 10, 3)])).toEqual(new Set(['a']));
  });
});

describe('labels on the real map', () => {
  const shown = (s: ReturnType<typeof homeState>, w: number, h: number) =>
    fitLabels(labelItems(anchors, s, P, w, h, null, []));

  it('have no label for a house without a number', () => {
    const ids = labelItems(anchors, homeState(1.6), P, 1440, 900, null, []).map((i) => i.id);
    for (const a of anchors.filter((a) => a.no === null)) expect(ids).not.toContain(a.id);
  });

  it('show only part of the village in the opening view', () => {
    const set = shown(homeState(1.6), 1440, 900);
    expect(set.size).toBeGreaterThan(0);
    expect(set.size).toBeLessThan(numbered.length);
  });

  it('show the number of any house flown to, on wide and tall screens', () => {
    const bad: string[] = [];
    for (const [w, h] of [[1440, 900], [390, 844]]) {
      for (const a of numbered) {
        if (!shown(flyTo(a, P, w / h, { nx: 0, ny: 0 }, 0.85), w, h).has(a.id)) bad.push(`${w}x${h} ${a.id}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('show every number on screen at the closest zoom', () => {
    const bad = new Set<string>();
    for (const [w, h] of [[1440, 900], [390, 844]]) {
      for (const a of numbered) {
        const s = { ...flyTo(a, P, w / h, { nx: 0, ny: 0 }, 0.85), t: 1 };
        const items = labelItems(anchors, s, P, w, h, null, []);
        const set = fitLabels(items);
        for (const i of items) if (!set.has(i.id)) bad.add(`${w}x${h} ${i.id}`);
      }
    }
    expect([...bad]).toEqual([]);
  });

  it('put a selected or found house first', () => {
    const [a, b] = [numbered[0], numbered[1]];
    const items = labelItems(anchors, flyTo(a, P, 1.6, { nx: 0, ny: 0 }, 0.85), P, 1440, 900, a.id, [b.id]);
    expect(items.find((i) => i.id === a.id)!.rank).toBe(0);
  });
});
