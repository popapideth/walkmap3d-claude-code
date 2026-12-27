import { describe, expect, it } from 'vitest';
import data from '../../public/data/map.json';
import { DEFAULTS as P, project } from '../camera/math.ts';
import { arrange } from '../map/arrange.ts';
import type { MapData } from '../map/types.ts';
import { houseView } from './fit.ts';
import { flyTo, houseAnchors, screenBox } from './anchors.ts';
import { windowScale } from './scale.ts';
import { CARD, cardLeft, dropsSearch, focusFor, followKeyboard, listCovers, keyboardHeight, nextStep, selectZoom } from './search-box.ts';

const anchors = houseAnchors(arrange(data as unknown as MapData));

describe('a chosen house', () => {
  it('is shown at 1.0 on a computer and 0.8 on a phone', () => {
    expect(selectZoom(390, 844)).toBe(0.8);
    expect(selectZoom(844, 390)).toBe(0.8); // a phone held sideways
    expect(selectZoom(1280, 720)).toBe(1);
    expect(selectZoom(1440, 900)).toBe(1);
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

  it('has that middle clear of the window on a phone', () => {
    // held sideways: the window is docked on the right; upright: it takes the lower 60%
    expect(((focusFor(844, 390).nx + 1) / 2) * 844).toBeLessThan(844 - 412);
    expect(((1 - focusFor(390, 844).ny) / 2) * 844).toBeLessThan(844 * 0.4);
  });

  it('opens the window right beside the house on a computer, the two of them in the middle', () => {
    for (const [w, h] of [[1914, 915], [1440, 900], [1280, 720], [1024, 768], [720, 600]]) {
      const card = CARD * windowScale(w, h);
      const bad: string[] = [];
      for (const a of anchors) {
        const s = houseView(a, P, w, h);
        const box = screenBox(a, s, P, w, h)!;
        const left = cardLeft(box.right, w, card);
        const gap = left - box.right;
        if (!(box.left > 0 && gap >= 8 && gap <= 40 && left + card <= w - 8)) bad.push(`${a.id} ${box.left.toFixed()} ${gap.toFixed()}`);
        // house and window together are centred, where the screen is wide enough for that
        if (w >= 1280 && Math.abs((box.left + left + card) / 2 - w / 2) > 40) bad.push(`${a.id} off centre`);
      }
      expect(bad.slice(0, 5), `${w}x${h}`).toEqual([]);
    }
  });
});

describe('a chosen house where the window is larger', () => {
  it('has the window beside it without covering it, on an upright tablet and a large screen', () => {
    for (const [w, h] of [[744, 1133], [820, 1180], [1024, 1366], [1920, 1080], [1914, 915]]) {
      const card = CARD * windowScale(w, h);
      const bad: string[] = [];
      for (const a of anchors) {
        const box = screenBox(a, houseView(a, P, w, h), P, w, h)!;
        const left = cardLeft(box.right, w, card);
        if (!(box.left > 0 && left - box.right >= 8 && left + card <= w - 8)) bad.push(`${a.id} ${box.left.toFixed()} ${(left - box.right).toFixed()}`);
      }
      expect(bad.slice(0, 5), `${w}x${h}`).toEqual([]);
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

describe('dropsSearch', () => {
  it('puts the last search away when a house it did not find is chosen', () => {
    expect(dropsSearch(['a'], 'b')).toBe(true);
  });
  it('keeps it for one of the found houses, so its namesake stays lit', () => {
    expect(dropsSearch(['a', 'b'], 'b')).toBe(false);
    expect(dropsSearch([], 'b')).toBe(false);
  });
});

describe('the list of several houses on a phone', () => {
  it('covers the bottom of the screen, 42% of it as in ui.css', () => {
    expect(listCovers(812)).toBe(341);
  });
  it('stands above the on-screen keyboard, which covers the page without resizing it', () => {
    expect(keyboardHeight(812, 500, 0)).toBe(312);
    expect(keyboardHeight(812, 812, 0)).toBe(0);
    expect(keyboardHeight(812, 500, 320)).toBe(0); // the page scrolled up past the keyboard
  });
});

describe('following the on-screen keyboard', () => {
  const setup = (inForm: boolean) => {
    const on: Record<string, () => void> = {};
    const view = { height: 800, offsetTop: 0, addEventListener: (type: string, fn: () => void) => (on[type] = fn) };
    const vars: Record<string, string> = {};
    let brought = 0;
    const field = { closest: () => (inForm ? {} : null), scrollIntoView: () => brought++ };
    followKeyboard(view, { setProperty: (name, value) => (vars[name] = value ?? '') }, () => 800, () => field);
    const change = (type: 'resize' | 'scroll', height: number, offsetTop: number) => {
      Object.assign(view, { height, offsetTop });
      on[type]();
    };
    return { vars, change, brought: () => brought };
  };

  it('knows the part of the page that can be seen, also when the browser slides it', () => {
    const k = setup(true);
    k.change('resize', 500, 0);
    expect(k.vars).toEqual({ '--keys': '300px', '--seen-top': '0px' });
    k.change('scroll', 500, 120);
    expect(k.vars).toEqual({ '--keys': '180px', '--seen-top': '120px' });
  });

  it('brings the field being typed in back into view when the keyboard comes up', () => {
    const k = setup(true);
    k.change('resize', 500, 0);
    expect(k.brought()).toBe(1);
    k.change('scroll', 500, 40); // the user's own sliding is left alone
    expect(k.brought()).toBe(1);
  });

  it('leaves what is outside the form where it is', () => {
    const k = setup(false);
    k.change('resize', 500, 0);
    expect(k.brought()).toBe(0);
  });
});
