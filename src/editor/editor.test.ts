import { describe, expect, it } from 'vitest';
import type { MapData } from '../map/types.ts';
import { History } from './history.ts';
import * as ops from './ops.ts';
import { TapTracker } from './tap.ts';
import { grabReach, hitTest, reach, toImage, toScreen, zoomAbout } from './view.ts';
import { zoneOf } from './zones.ts';

const base = (): MapData => ({
  nextId: 7,
  houses: [
    { id: 'h001', no: '1', u: 100, v: 100, type: 'house', marks: [] },
    { id: 'h002', no: '2', u: 120, v: 100, type: 'shop', marks: [], name: 'ร้าน' },
  ],
  roads: [{ name: 'ซอย', points: [[0, 0], [100, 0], [100, 100]], width: 16 }],
  river: [[0, 50], [2000, 50]],
  landmarks: [{ type: 'bank', name: 'ธนาคาร', u: 5, v: 5 }],
});
const ids = (d: MapData) => d.houses.map((h) => h.id);

describe('house ops', () => {
  it('adds with the next id and leaves the input alone', () => {
    const before = base();
    const { data, id } = ops.addHouse(before, 10.4, 20.6);
    expect(id).toBe('h007');
    expect(data.nextId).toBe(8);
    expect(data.houses.at(-1)).toEqual({ id: 'h007', no: null, u: 10, v: 21, type: 'house', marks: [] });
    expect(before).toEqual(base());
  });
  it('keeps every other id through update, move and remove', () => {
    expect(ids(ops.updateHouse(base(), 'h001', { no: '9', u: 500 }))).toEqual(['h001', 'h002']);
    expect(ids(ops.removeHouse(base(), 'h001'))).toEqual(['h002']);
    expect(ids(ops.addLandmark(base(), 'bank', 1, 1))).toEqual(['h001', 'h002']);
  });
  it('drops an emptied shop name and keeps positions on the map', () => {
    expect(ops.updateHouse(base(), 'h002', { name: '' }).houses[1]).not.toHaveProperty('name');
    expect(ops.updateHouse(base(), 'h001', { u: -5, v: 9999 }).houses[0]).toMatchObject({ u: 0, v: 1414 });
  });
});

describe('landmark ops', () => {
  it('adds, updates and removes; groves get a size', () => {
    const added = ops.addLandmark(base(), 'banana', 300, 300);
    expect(added.landmarks[1]).toMatchObject({ type: 'banana', u: 300, v: 300, w: 200, h: 150 });
    expect(ops.updateLandmark(added, 1, { w: 90 }).landmarks[1].w).toBe(90);
    expect(ops.removeLandmark(added, 0).landmarks.map((l) => l.type)).toEqual(['banana']);
  });
});

describe('road ops', () => {
  it('moves, inserts and removes points', () => {
    expect(ops.movePoint(base(), 0, 1, 7, 8).roads[0].points[1]).toEqual([7, 8]);
    expect(ops.insertPoint(base(), 0, 0, 50, 0).roads[0].points).toHaveLength(4);
    expect(ops.insertPoint(base(), 0, 0, 50, 0).roads[0].points[1]).toEqual([50, 0]);
    expect(ops.removePoint(base(), 0, 0).roads[0].points).toHaveLength(2);
  });
  it('removes a road left with one point', () => {
    expect(ops.removePoint(ops.removePoint(base(), 0, 0), 0, 0).roads).toEqual([]);
  });
  it('edits the river with index -1 and never shrinks it below two points', () => {
    expect(ops.movePoint(base(), -1, 0, 3, 4).river[0]).toEqual([3, 4]);
    expect(ops.insertPoint(base(), -1, 0, 1000, 60).river).toHaveLength(3);
    expect(ops.removePoint(base(), -1, 0).river).toHaveLength(2);
  });
  it('adds, renames and removes a road', () => {
    const added = ops.addRoad(base(), [[1, 1], [2, 2]]);
    expect(added.roads[1]).toEqual({ name: '', points: [[1, 1], [2, 2]], width: 16 });
    expect(ops.addRoad(base(), [[1, 1]]).roads).toHaveLength(1);
    expect(ops.updateRoad(added, 1, { name: 'ก', width: -3 }).roads[1]).toMatchObject({ name: 'ก', width: 16 });
    expect(ops.removeRoad(added, 0).roads).toHaveLength(1);
  });
  it('finds the nearest segment', () => {
    expect(ops.nearestSegment(base().roads[0], 104, 60)).toEqual({ after: 1, distance: 4 });
  });
});

describe('History', () => {
  it('never hands out an id again after undo', () => {
    const history = new History(base());
    const first = ops.addHouse(history.data, 1, 1);
    history.push(first.data);
    expect(history.undo()).toBe(true);
    expect(history.data.houses).toHaveLength(2);
    expect(ops.addHouse(history.data, 1, 1).id).not.toBe(first.id);
  });
  it('knows whether there is something to save', () => {
    const history = new History(base());
    expect(history.dirty).toBe(false);
    expect(history.undo()).toBe(false);
    history.push(ops.removeHouse(history.data, 'h001'));
    expect(history.dirty).toBe(true);
    const sent = history.data;
    history.markSaved(sent);
    expect(history.dirty).toBe(false);
    history.push(ops.removeHouse(history.data, 'h002'));
    history.markSaved(sent); // edited again while the save was on its way
    expect(history.dirty).toBe(true);
  });
});

describe('TapTracker', () => {
  const run = (path: [number, number][]) => {
    const tap = new TapTracker();
    tap.down(1, 0, 0);
    for (const [x, y] of path) tap.move(1, x, y);
    return tap.up(1);
  };
  it('allows 6 px of jitter', () => {
    expect(run([])).toBe(true);
    expect(run([[6, 0]])).toBe(true);
    expect(run([[7, 0]])).toBe(false);
  });
  it('is not a tap when the finger went away and came back', () => {
    expect(run([[20, 0], [0, 0]])).toBe(false);
  });
  it('is not a tap after two fingers, whichever lifts first', () => {
    for (const order of [[1, 2], [2, 1]]) {
      const tap = new TapTracker();
      tap.down(1, 0, 0);
      tap.down(2, 50, 0);
      expect(order.map((id) => tap.up(id))).toEqual([false, false]);
      tap.down(3, 0, 0);
      expect(tap.up(3)).toBe(true);
    }
  });
});

describe('view', () => {
  const view = { scale: 0.5, x: 10, y: 20 };
  it('converts both ways', () => {
    expect(toScreen(view, 100, 100)).toEqual({ x: 60, y: 70 });
    expect(toImage(view, 60, 70)).toEqual({ u: 100, v: 100 });
  });
  it('zooms about a screen point', () => {
    const before = toImage(view, 300, 200);
    const next = zoomAbout(view, 2, 300, 200);
    expect(next.scale).toBe(1);
    expect(toImage(next, 300, 200).u).toBeCloseTo(before.u);
    expect(toImage(next, 300, 200).v).toBeCloseTo(before.v);
    expect(zoomAbout(view, 1000, 0, 0).scale).toBe(8);
  });
  it('picks the nearest house within reach', () => {
    expect(hitTest(base().houses, 112, 100, 15)).toBe('h002');
    expect(hitTest(base().houses, 400, 400, 15)).toBeNull();
  });
});

describe('zoneOf', () => {
  it('names a 4 by 3 grid, edges included', () => {
    expect(zoneOf(0, 0)).toBe('A1');
    expect(zoneOf(500, 0)).toBe('B1');
    expect(zoneOf(2000, 1414)).toBe('D3');
    expect(zoneOf(-10, -10)).toBe('A1');
  });
});

describe('reach of a finger and of a drag', () => {
  it('is wider for touch than for a mouse, in picture units', () => {
    expect(reach('mouse', 2)).toBe(6);
    expect(reach('touch', 2)).toBe(12);
  });
  it('does not let a drag grab a wide area when zoomed far out', () => {
    expect(grabReach('touch', 0.2)).toBe(20);
    expect(grabReach('touch', 2)).toBe(12);
  });
});
