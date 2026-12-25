import { describe, expect, it } from 'vitest';
import data from '../../public/data/map.json';
import { clampState, DEFAULTS as P, LAND_EDGE_Z, LAND_END_Z, project, screenToGround } from '../camera/math.ts';
import { arrange } from '../map/arrange.ts';
import type { MapData } from '../map/types.ts';
import { houseAnchors, type Anchor } from './anchors.ts';
import { bestView, coveredBy, fitView, groupView, houseView, offScreen } from './fit.ts';
import { listCovers, selectZoom } from './search-box.ts';

const anchors = houseAnchors(arrange(data as unknown as MapData));
const no = (n: string) => anchors.filter((a) => a.no === n);
const byId = (id: string) => anchors.find((a) => a.id === id)!;
/** Two houses a long way apart from left to right, once both numbered 91. */
const apart = [byId('h133'), byId('h236')];
/** Opposite corners of the village: where the two 204/1 stood before one was taken off the map. */
const corners = [{ ...byId('h311'), id: 'corner', x: 101.2, z: -49.4 }, byId('h311')];
const SCREENS = [[1440, 900], [1280, 720], [1024, 768], [844, 390], [390, 750], [360, 740]];
const pixel = (s: Parameters<typeof project>[0], a: Anchor, w: number, h: number) => {
  const n = project(s, P, w / h, { x: a.x, y: 1, z: a.z });
  if (!n) return [NaN, Infinity]; // behind the camera: below the screen
  return [((n.nx + 1) / 2) * w, ((1 - n.ny) / 2) * h];
};

describe('houseView', () => {
  it('never shows the end of the land, wherever the house stands', () => {
    const bad: string[] = [];
    for (const [w, h] of SCREENS) {
      // on a narrow screen the window hides the lower 60%
      const bottom = w > 700 ? -1 : 0.2;
      for (const a of anchors) {
        const s = houseView(a, P, w, h);
        const near = screenToGround(s, P, 0, bottom, w / h)!.z;
        const far = screenToGround(s, P, 0, 1, w / h)?.z ?? -Infinity;
        if (near > LAND_END_Z + 0.01 || far < LAND_EDGE_Z - 0.01) bad.push(`${w}x${h} ${a.no} ${far.toFixed(1)}..${near.toFixed(1)}`);
      }
    }
    expect(bad).toEqual([]);
  });
  it('still shows the whole house, clear of its window, at the chosen zoom', () => {
    const bad: string[] = [];
    for (const [w, h] of SCREENS) {
      for (const a of anchors) {
        const s = houseView(a, P, w, h);
        const [x, y] = pixel(s, a, w, h);
        const ok = w > 700 ? x < w - 412 && y > 60 && y < h - 15 : y > 130 && y < h * 0.4 - 10;
        if (!ok || s.t !== selectZoom(w, h)) bad.push(`${w}x${h} ${a.no} ${x.toFixed()},${y.toFixed()}`);
      }
    }
    expect(bad).toEqual([]);
  });
});

describe('fitView', () => {
  it('shows two houses at opposite corners on a wide screen, far apart as they are', () => {
    for (const [w, h] of [[1914, 915], [1920, 950]]) {
      const view = groupView(corners, P, w, h, coveredBy(w, h, 218));
      for (const a of corners) {
        const [x, y] = pixel(view, a, w, h);
        expect(x > 0 && x < w && y > 0 && y < h, `${w} ${x.toFixed()},${y.toFixed()}`).toBe(true);
      }
    }
  });
  it('leaves neither corner house hidden under a panel on a smaller computer: seen, or off screen with its arrow', () => {
    for (const [w, h] of [[1440, 900], [1280, 720], [1024, 768]]) {
      const covers = coveredBy(w, h, 218);
      const view = groupView(corners, P, w, h, covers);
      const seen = corners.map((a) => {
        const [x, y] = pixel(view, a, w, h);
        if (!(x >= 0 && x <= w && y >= 0 && y <= h)) return 'arrow';
        return covers.some((c) => x > c.left && x < c.right && y > c.top && y < c.bottom) ? 'hidden' : 'seen';
      });
      expect(seen, `${w}`).toContain('seen');
      expect(seen, `${w}`).not.toContain('hidden');
    }
  });
  it('never goes further to a side than the map can be dragged, on a computer', () => {
    const shared = [...new Set(anchors.map((a) => a.no))].filter((n) => n && no(n!).length > 1) as string[];
    for (const [w, h] of [[1914, 915], [1280, 720]]) {
      for (const n of shared) {
        const s = groupView(no(n), P, w, h, coveredBy(w, h, 218));
        expect(clampState(s, P, w / h).x, `${w} ${n}`).toBeCloseTo(s.x);
      }
    }
  });
  it('shows both houses of a shared number on a computer, unless they are too far apart', () => {
    for (const [w, h, far] of [[1920, 950, true], [1440, 900, false], [1280, 720, false]] as const) {
      for (const [n, pair] of [['355', no('355')], ...(far ? [['apart', apart] as const] : [])] as const) {
        const covers = coveredBy(w, h, 200);
        const s = fitView(pair, P, w, h, covers)!;
        expect(s, `${w} ${n}`).not.toBeNull();
        for (const a of pair) {
          const [x, y] = pixel(s, a, w, h);
          const under = covers.some((c) => x > c.left && x < c.right && y > c.top && y < c.bottom);
          expect(!under && x > 0 && x < w && y > 0 && y < h, `${w} ${n} ${x},${y}`).toBe(true);
        }
      }
    }
  });
  it('goes no closer than 0.7 on a computer', () => {
    expect(fitView(no('355'), P, 1440, 900, coveredBy(1440, 900, 200))!.t).toBeLessThanOrEqual(0.7);
  });
  it('says so when they are too far apart for the screen', () => {
    expect(fitView(apart, P, 390, 750, coveredBy(390, 750, 270))).toBeNull();
  });
});

describe('groupView', () => {
  it('has a found house in the clear, the first one on a phone held sideways, when they cannot all be shown', () => {
    const bad: string[] = [];
    for (const [w, h] of SCREENS) {
      const covers = w > 700 ? coveredBy(w, h, 200) : coveredBy(w, h, 130, listCovers(h));
      const clear = (s: Parameters<typeof project>[0], a: Anchor) => {
        const [x, y] = pixel(s, a, w, h);
        return x >= 0 && x <= w && y >= 0 && y <= h && !covers.some((c) => x > c.left && x < c.right && y > c.top && y < c.bottom);
      };
      for (const a of anchors) {
        const far = anchors.reduce((m, b) => (Math.hypot(b.x - a.x, b.z - a.z) > Math.hypot(m.x - a.x, m.z - a.z) ? b : m));
        const s = groupView([a, far], P, w, h, covers);
        const phone = h < 500;
        if (!(clear(s, a) || (!phone && clear(s, far)))) bad.push(`${w}x${h} ${a.no}`);
      }
    }
    expect(bad).toEqual([]);
  }, 60_000); // tries every house on every screen
});

describe('offScreen', () => {
  it('counts a house that is on the screen but behind the list or the buttons', () => {
    const [w, h] = [390, 822];
    const covers = coveredBy(w, h, 130, listCovers(h));
    const a = byId('h133');
    const s = bestView([a], P, w, h, covers, a);
    expect(offScreen([a], s, P, w, h, covers)).toEqual([]);
    const behind = { ...s, z: s.z - 25 }; // slid down under the list
    expect(offScreen([a], behind, P, w, h)).toEqual([]);
    expect(offScreen([a], behind, P, w, h, covers).map((o) => o.side)).toEqual(['down']);
  });
  it('groups the houses outside the screen by side, the nearest first', () => {
    const s = houseView(apart[0], P, 390, 750); // the southern one; the other is far to the right
    const out = offScreen(apart, s, P, 390, 750);
    expect(out.map((o) => [o.side, o.houses.map((a) => a.id)])).toEqual([['right', [apart[1].id]]]);
  });
  it('is empty when all are on screen', () => {
    const s = fitView(no('355'), P, 1440, 900, coveredBy(1440, 900, 200))!;
    expect(offScreen(no('355'), s, P, 1440, 900)).toEqual([]);
  });
});
