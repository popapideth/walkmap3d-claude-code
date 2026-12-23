import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import type { MapData } from '../src/map/types.ts';
import { loadEditorData, saveEditorData } from './editor-server.ts';

const map: MapData = {
  nextId: 2,
  houses: [{ id: 'h001', no: '1', u: 10, v: 10, type: 'house', marks: [] }],
  roads: [{ name: '', points: [[0, 0], [1, 1]], width: 16 }],
  river: [[0, 0], [10, 0]],
  landmarks: [],
};
let root: string;
const file = () => readFileSync(join(root, 'public/data/map.json'), 'utf8');

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'editor-'));
  mkdirSync(join(root, 'public/data'), { recursive: true });
  mkdirSync(join(root, 'docs'));
  writeFileSync(join(root, 'public/data/map.json'), JSON.stringify(map));
});

describe('editor data', () => {
  const edited = { ...map, houses: [{ ...map.houses[0], no: '2' }] };
  const check = { passed: ['A1'] };

  it('loads with no zones passed when there is no check file', () => {
    expect(loadEditorData(root)).toMatchObject({ map, check: { passed: [] } });
  });
  it('saves the map and the check, and returns the new version', () => {
    const { version } = loadEditorData(root);
    const result = saveEditorData(root, { map: edited, check, version });
    expect(result.status).toBe(200);
    expect(JSON.parse(file())).toEqual(edited);
    expect(loadEditorData(root)).toMatchObject({ check, version: (result as { version: string }).version });
  });
  it('refuses a save made from an older copy', () => {
    const { version } = loadEditorData(root);
    saveEditorData(root, { map: edited, check, version });
    const before = file();
    expect(saveEditorData(root, { map, check, version }).status).toBe(409);
    expect(file()).toBe(before);
  });
  it('accepts a repeat of a save whose reply was lost', () => {
    const { version } = loadEditorData(root);
    const first = saveEditorData(root, { map: edited, check, version });
    expect(saveEditorData(root, { map: edited, check, version })).toEqual(first);
  });
  it('refuses an invalid map or check and writes nothing', () => {
    const { version } = loadEditorData(root);
    const before = file();
    const bad = { ...map, houses: [{ ...map.houses[0], no: 'x' }] };
    expect(saveEditorData(root, { map: bad, check, version }).status).toBe(400);
    expect(saveEditorData(root, { map, check: { passed: 'A1' }, version }).status).toBe(400);
    expect(saveEditorData(root, null).status).toBe(400);
    expect(file()).toBe(before);
  });
});
