import { describe, expect, it } from 'vitest';
import data from '../../public/data/map.json';
import { DEFAULTS as P, project } from '../camera/math.ts';
import { arrange } from '../map/arrange.ts';
import type { MapData } from '../map/types.ts';
import { flyTo, houseAnchors, pickHouse, type Anchor } from './anchors.ts';

const anchors = houseAnchors(arrange(data as unknown as MapData));
const SCREENS = [[1440, 900], [390, 844]];

/** The pixel at which a point is drawn. */
const pixel = (s: Parameters<typeof project>[0], w: number, h: number, at: { x: number; y: number; z: number }) => {
  const n = project(s, P, w / h, at)!;
  return [((n.nx + 1) / 2) * w, ((1 - n.ny) / 2) * h] as const;
};

describe('houseAnchors', () => {
  it('has one per house, with the label above the mark on the roof', () => {
    expect(anchors.map((a) => a.id)).toEqual(data.houses.map((h) => h.id));
    for (const a of anchors) {
      const want = a.marks.includes('village_head') ? 6.8 : a.marks.includes('volunteer') ? 4.8 : 3;
      expect(a.labelY).toBe(want);
    }
  });
});

describe('pickHouse', () => {
  it('finds every house that was flown to, on wide and tall screens', () => {
    const bad: string[] = [];
    for (const [w, h] of SCREENS) {
      for (const a of anchors) {
        const s = flyTo(a, P, w / h, { nx: 0, ny: 0 }, 0.85);
        const [px, py] = pixel(s, w, h, { x: a.x, y: 2, z: a.z });
        const got = pickHouse(anchors, s, P, w, h, px, py);
        if (got !== a.id) bad.push(`${w}x${h} ${a.id}: ${got}`);
      }
    }
    expect(bad).toEqual([]);
  });

  const box = (id: string, z: number): Anchor =>
    ({ id, no: id, type: 'house', marks: [], x: 0, z, halfW: 1.25, halfD: 1.05, height: 3, labelY: 3 });

  it('gives the nearer house where two overlap', () => {
    const list = [box('near', 2.2), box('far', 0)];
    const s = { t: 1, x: 0, z: 0 };
    const [px, py] = pixel(s, 1440, 900, { x: 0, y: 1, z: 1 });
    expect(pickHouse(list, s, P, 1440, 900, px, py)).toBe('near');
    expect(pickHouse([...list].reverse(), s, P, 1440, 900, px, py)).toBe('near');
  });

  it('gives nothing where there is no house', () => {
    // the top of the opening view is beyond the river
    expect(pickHouse(anchors, { t: 0, x: 0, z: 15 }, P, 1440, 900, 720, 3)).toBeNull();
  });
});

describe('flyTo', () => {
  it('puts the house where asked', () => {
    const middle = anchors.reduce((a, b) => (Math.hypot(a.x, a.z) < Math.hypot(b.x, b.z) ? a : b));
    const s = flyTo(middle, P, 1.6, { nx: -0.3, ny: 0 }, 0.85);
    expect(s.t).toBe(0.85);
    const n = project(s, P, 1.6, { x: middle.x, y: 1, z: middle.z })!;
    expect(n.nx).toBeCloseTo(-0.3, 1);
    expect(Math.abs(n.ny)).toBeLessThan(0.02);
  });
});
