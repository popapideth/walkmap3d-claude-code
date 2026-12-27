import { describe, expect, it } from 'vitest';
import data from '../../public/data/map.json';
import { arrange, fromSegment, roadRoom } from './arrange.ts';
import { displayPoint, ROAD_V } from './layout.ts';
import type { MapData } from './types.ts';

const out = arrange(data as unknown as MapData);

describe('arrange', () => {
  it('keeps every house of the marked area off the roads', () => {
    const bad: string[] = [];
    for (const h of out.houses.filter((h) => h.u > 720 && h.v < ROAD_V)) {
      for (const r of out.roads) {
        const points = r.points.map(displayPoint);
        for (let i = 1; i < points.length; i++) {
          const { d, nx, ny } = fromSegment(displayPoint([h.u, h.v]), points[i - 1], points[i]);
          if (d < roadRoom(h, r.width, nx, ny) - 3) bad.push(`${h.id} ${r.name} ${Math.round(roadRoom(h, r.width, nx, ny) - d)}`);
        }
      }
    }
    expect(bad).toEqual([]);
  });

  it('joins soi 4/2 to the main road and keeps every id', () => {
    expect(out.roads.find((r) => r.name === 'ซอยเทศบาล 4/2')!.points.at(-1)![1]).toBeGreaterThan(ROAD_V);
    expect(out.houses.map((h) => h.id)).toEqual(data.houses.map((h) => h.id));
  });
});

describe('the top of the block between soi 7 and soi 8', () => {
  it('is closed by the river-side road', () => {
    const soi8 = out.roads.find((r) => r.name === 'ซอยเทศบาล 8')!;
    // the river-side road is the unnamed one that reaches from the bridge corner to the top of soi 8
    const road = out.roads.find((r) => r.name === '' && r.points.at(-1)![0] === soi8.points[0][0])!;
    expect(road.points.at(-1)).toEqual(soi8.points[0]);
    expect(Math.min(...road.points.map(([u]) => u))).toBeLessThan(200);
  });
});

describe('arranging the same map again', () => {
  // the page and the 3D scene both ask for it: a phone must not work it out twice
  it('hands back what was worked out before', () => {
    expect(arrange(data as unknown as MapData)).toBe(out);
  });

  it('works out another map object afresh', () => {
    const copy = structuredClone(data) as unknown as MapData;
    const again = arrange(copy);
    expect(again).not.toBe(out);
    expect(again).toEqual(out);
  });
});
