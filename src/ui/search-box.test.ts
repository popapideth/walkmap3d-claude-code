import { describe, expect, it } from 'vitest';
import data from '../../public/data/map.json';
import { DEFAULTS as P, project } from '../camera/math.ts';
import { arrange } from '../map/arrange.ts';
import type { MapData } from '../map/types.ts';
import { flyTo, houseAnchors } from './anchors.ts';
import { covered, focusFor } from './search-box.ts';

const anchors = houseAnchors(arrange(data as unknown as MapData));

describe('focusFor', () => {
  it('leaves every house flown to clear of the house window', () => {
    const bad: string[] = [];
    for (const [w, h] of [[1440, 900], [1280, 720], [1024, 768], [844, 390], [390, 844]]) {
      for (const a of anchors) {
        const s = flyTo(a, P, w / h, focusFor(w, h), covered(w, h));
        const n = project(s, P, w / h, { x: a.x, y: 1, z: a.z })!;
        const [px, py] = [((n.nx + 1) / 2) * w, ((1 - n.ny) / 2) * h];
        // the window: from 412 px off the right edge on wide screens, the lower 60% on narrow ones
        const hidden = w > 700 ? px > w - 412 : py > h * 0.4;
        if (hidden || px < 0 || py < 0 || px > w || py > h) bad.push(`${w}x${h} ${a.id} ${Math.round(px)},${Math.round(py)}`);
      }
    }
    expect(bad).toEqual([]);
  });
});
