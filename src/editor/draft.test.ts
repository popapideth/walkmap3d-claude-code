import { describe, expect, it } from 'vitest';
import type { MapData } from '../map/types.ts';
import { clearDraft, loadDraft, saveDraft } from './draft.ts';

const map: MapData = {
  nextId: 2,
  houses: [{ id: 'h001', no: '1', u: 10, v: 10, type: 'house', marks: [] }],
  roads: [{ name: '', points: [[0, 0], [1, 1]], width: 16 }],
  river: [[0, 0], [10, 0]],
  landmarks: [],
};
const memory = () => {
  const items = new Map<string, string>();
  return {
    getItem: (k: string) => items.get(k) ?? null,
    setItem: (k: string, v: string) => void items.set(k, v),
    removeItem: (k: string) => void items.delete(k),
  };
};

describe('unsaved work kept on the device', () => {
  const draft = { map, check: { passed: ['A1'] }, version: 'v1' };

  it('comes back after the page is reloaded', () => {
    const store = memory();
    expect(saveDraft(store, draft)).toBe(true);
    expect(loadDraft(store)).toEqual(draft);
    clearDraft(store);
    expect(loadDraft(store)).toBeNull();
  });
  it('ignores a damaged or invalid draft', () => {
    const store = memory();
    saveDraft(store, { ...draft, map: { ...map, houses: [{ ...map.houses[0], no: 'x' }] } });
    expect(loadDraft(store)).toBeNull();
    store.setItem('map-editor-draft', '{');
    expect(loadDraft(store)).toBeNull();
  });
  it('reports a full or blocked store instead of crashing', () => {
    const blocked = () => {
      throw new Error('blocked');
    };
    const store = { getItem: blocked, setItem: blocked, removeItem: blocked };
    expect(saveDraft(store, draft)).toBe(false);
    expect(loadDraft(store)).toBeNull();
    expect(() => clearDraft(store)).not.toThrow();
  });
});
