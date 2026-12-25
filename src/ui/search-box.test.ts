import { describe, expect, it } from 'vitest';
import data from '../../public/data/map.json';
import { DEFAULTS as P, project } from '../camera/math.ts';
import { arrange } from '../map/arrange.ts';
import type { MapData } from '../map/types.ts';
import { flyTo, houseAnchors } from './anchors.ts';
import { focusFor, nextStep, selectZoom } from './search-box.ts';

const anchors = houseAnchors(arrange(data as unknown as MapData));

describe('a chosen house', () => {
  it('is shown at 0.65 on a phone and 0.7 on a computer', () => {
    expect(selectZoom(390, 844)).toBe(0.65);
    expect(selectZoom(844, 390)).toBe(0.65); // a phone held sideways
    expect(selectZoom(1280, 720)).toBe(0.7);
    expect(selectZoom(1440, 900)).toBe(0.7);
  });

  it('is put in the middle of the free part of the screen, wherever it stands', () => {
    const bad: string[] = [];
    for (const [w, h] of [[1440, 900], [1280, 720], [1024, 768], [844, 390], [390, 844]]) {
      const focus = focusFor(w, h);
      for (const a of anchors) {
        const s = flyTo(a, P, w / h, focus, selectZoom(w, h));
        const n = project(s, P, w / h, { x: a.x, y: 1, z: a.z })!;
        if (s.t !== selectZoom(w, h) || Math.hypot(n.nx - focus.nx, n.ny - focus.ny) > 1e-6) bad.push(`${w}x${h} ${a.id}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('has that middle clear of the house window', () => {
    for (const [w, h] of [[1440, 900], [1280, 720], [1024, 768], [844, 390], [390, 844]]) {
      const { nx, ny } = focusFor(w, h);
      const [px, py] = [((nx + 1) / 2) * w, ((1 - ny) / 2) * h];
      // the window: from 412 px off the right edge on wide screens, the lower 60% on narrow ones
      expect(w > 700 ? px < w - 412 : py < h * 0.4).toBe(true);
    }
  });
});

describe('nextStep', () => {
  const hit = (houseId: string) => ({ houseId, title: houseId, note: '', where: '' });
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
  it('says a number was not found even when it is one digit', () => {
    for (const q of ['3', '๓']) expect(nextStep(q, [], false)).toEqual({ kind: 'message', text: 'ไม่พบ' });
  });
});
