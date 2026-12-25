import { describe, expect, it } from 'vitest';
import data from '../../public/data/map.json';
import { DEFAULTS as P, type State } from '../camera/math.ts';
import { arrange } from '../map/arrange.ts';
import type { MapData } from '../map/types.ts';
import { houseAnchors, screenBox, type Anchor } from './anchors.ts';
import { bestView, coveredBy } from './fit.ts';
import { listCovers } from './search-box.ts';

const anchors = houseAnchors(arrange(data as unknown as MapData));

describe('bestView', () => {
  const PHONES = [[390, 822], [390, 750], [375, 812], [360, 640]];
  /** Whether a house with its number is wholly seen, wholly away, or partly behind something. */
  const how = (s: State, a: Anchor, w: number, h: number, covers: ReturnType<typeof coveredBy>) => {
    const b = screenBox(a, s, P, w, h);
    const list = covers[covers.length - 1];
    if (!b || b.right < 0 || b.left > w || b.bottom < 0 || b.top > list.top) return 'away';
    const cut = b.left < 0 || b.right > w || b.top < 0 || b.bottom > h;
    return cut || covers.some((c) => b.right > c.left && b.left < c.right && b.bottom > c.top && b.top < c.bottom) ? 'hidden' : 'seen';
  };
  const lists = {
    volunteers: anchors.filter((a) => a.marks.includes('volunteer')),
    shops: anchors.filter((a) => a.type === 'shop'),
    salons: anchors.filter((a) => a.type === 'salon'),
  };
  it('brings any house an arrow points at wholly into the clear on a phone, list open or folded', () => {
    const bad: string[] = [];
    for (const [w, h] of PHONES) {
      for (const under of [listCovers(h), 64, 70]) {
        const covers = coveredBy(w, h, 130, under);
        for (const a of anchors) {
          const s = bestView([a], P, w, h, covers, a);
          if (how(s, a, w, h, covers) !== 'seen') bad.push(`${w}x${h} ${under} ${a.id} ${a.no}`);
        }
      }
    }
    expect(bad).toEqual([]);
  }, 120_000);
  it('starts with none of the found houses half behind the list, the buttons or the edge', () => {
    const bad: string[] = [];
    for (const [w, h] of PHONES) {
      const covers = coveredBy(w, h, 130, listCovers(h));
      for (const [name, list] of Object.entries(lists)) {
        for (const first of [undefined, ...list]) {
          const s = bestView(list, P, w, h, covers, first);
          const seen = list.map((a) => how(s, a, w, h, covers));
          if ((!first && seen.includes('hidden')) || !seen.includes('seen')) bad.push(`${w}x${h} ${name} ${first?.no}`);
        }
      }
    }
    expect(bad).toEqual([]);
  }, 120_000);
  it('starts with two of the shops, the most that fit', () => {
    const covers = coveredBy(390, 822, 130, listCovers(822));
    const s = bestView(lists.shops, P, 390, 822, covers);
    expect(lists.shops.filter((a) => how(s, a, 390, 822, covers) === 'seen').length).toBeGreaterThanOrEqual(2);
  });
});
