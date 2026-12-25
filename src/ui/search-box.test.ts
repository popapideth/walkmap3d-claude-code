import { describe, expect, it } from 'vitest';
import data from '../../public/data/map.json';
import { DEFAULTS as P, project } from '../camera/math.ts';
import { arrange } from '../map/arrange.ts';
import type { MapData } from '../map/types.ts';
import { flyTo, houseAnchors } from './anchors.ts';
import { covered, focusFor, nextStep, reveal, underWindow } from './search-box.ts';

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

describe('nextStep', () => {
  const hit = (houseId: string) => ({ houseId, title: houseId, note: '' });
  it('only lists a single match while the number is still being typed', () => {
    expect(nextStep('1', [hit('a')], false)).toEqual({ kind: 'list' });
  });
  it('goes to a single match once it is asked for with Enter', () => {
    expect(nextStep('12/1', [hit('a')], true)).toEqual({ kind: 'choose', id: 'a' });
  });
  it('lists several matches, however they were asked for', () => {
    expect(nextStep('91', [hit('a'), hit('b')], true)).toEqual({ kind: 'list' });
  });
  it('says when nothing matches', () => {
    expect(nextStep('9999', [], true)).toEqual({ kind: 'message', text: 'ไม่พบ' });
    expect(nextStep('ส', [], false)).toEqual({ kind: 'message', text: 'พิมพ์อย่างน้อย 2 ตัวอักษร' });
  });
});

describe('reveal', () => {
  const SCREENS = [[1440, 900], [844, 390], [390, 844]];
  const at = (s: Parameters<typeof project>[0], w: number, h: number, a: { x: number; z: number }) =>
    project(s, P, w / h, { x: a.x, y: 1, z: a.z })!;

  it('slides a tapped house out from under its window, at the same zoom', () => {
    const bad: string[] = [];
    for (const [w, h] of SCREENS) {
      for (const a of anchors) {
        // the house is tapped where the window is about to open
        const spot = w > 700 ? { nx: 0.8, ny: 0 } : { nx: 0, ny: -0.5 };
        const before = flyTo(a, P, w / h, spot, () => true);
        if (!underWindow(w, h, at(before, w, h, a))) continue;
        const after = reveal(a, before, P, w, h);
        if (!after || after.t !== before.t || underWindow(w, h, at(after, w, h, a))) bad.push(`${w}x${h} ${a.id}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('leaves the map alone when the house can already be seen', () => {
    const s = flyTo(anchors[0], P, 1.6, focusFor(1440, 900), covered(1440, 900));
    expect(reveal(anchors[0], s, P, 1440, 900)).toBeNull();
  });
});
