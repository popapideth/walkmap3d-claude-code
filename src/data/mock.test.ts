import { describe, expect, it } from 'vitest';
import data from '../../public/data/map.json';
import type { MapData } from '../map/types.ts';
import { mockSource } from './mock.ts';

const map = data as unknown as MapData;
const source = mockSource(map);
const all = () => Promise.all(map.houses.map((h) => source.household(h.id)));

describe('mockSource', () => {
  it('has no data for the two houses whose number 91 was taken off', async () => {
    for (const id of ['h133', 'h236']) {
      const h = await source.household(id);
      expect([h.household_id, h.members]).toEqual([null, []]);
    }
  });

  it('gives the same data every time', async () => {
    expect(await mockSource(map).household('h001')).toEqual(await source.household('h001'));
  });

  it('gives two houses with one number the same household', async () => {
    const [a, b] = map.houses.filter((h) => h.no === '355');
    const [x, y] = [await source.household(a.id), await source.household(b.id)];
    expect(x.household_id).toBe(y.household_id);
    expect(x.members).toEqual(y.members);
    expect(x.house_id).toBe(a.id);
    expect(y.house_id).toBe(b.id);
  });

  it('covers every case the window has to show', async () => {
    const list = await all();
    const members = list.flatMap((h) => h.members);
    const empty = list.filter((h) => h.household_id === null);
    expect(empty.length).toBeGreaterThan(0);
    for (const h of empty) expect(h.members).toEqual([]);
    expect(list.some((h) => h.members.length > 2)).toBe(true);
    expect(members.some((m) => m.age === null)).toBe(true);
    expect(members.some((m) => m.sex === null)).toBe(true);
    expect(members.some((m) => m.chronic_disease === null)).toBe(true);
    expect(members.some((m) => m.disability !== null)).toBe(true);
    expect(members.some((m) => m.disability === null)).toBe(true);
    for (const h of list) expect(h.members.map((m) => m.seq)).toEqual(h.members.map((_, i) => i + 1));
  });

  it('uses names that are plainly made up', async () => {
    for (const m of (await all()).flatMap((h) => h.members)) expect(m.full_name).toContain('สมมติ');
  });

  it('counts each household once in the summary', async () => {
    const households = new Map((await all()).map((h) => [h.household_id, h.members]));
    households.delete(null);
    const s = await source.summary();
    expect(s.total).toBe([...households.values()].reduce((n, m) => n + m.length, 0));
    expect(s.children + s.working + s.elderly + s.unknown_age).toBe(s.total);
    expect(s.unknown_age).toBeGreaterThan(0);
  });

  it('needs two characters to search', async () => {
    expect(await source.searchPeople('ส', 'name')).toEqual([]);
    expect(await source.searchPeople('  ', 'name')).toEqual([]);
  });

  it('finds part of a name or a disease', async () => {
    const byName = await source.searchPeople('มมติ', 'name');
    expect(byName.length).toBeGreaterThan(0);
    for (const hit of byName) for (const n of hit.matched_names) expect(n).toContain('มมติ');
    const byDisease = await source.searchPeople('เบาหวาน', 'disease');
    expect(byDisease.length).toBeGreaterThan(0);
    const home = await source.household(byDisease[0].house_id);
    expect(home.members.filter((m) => m.chronic_disease?.includes('เบาหวาน')).map((m) => m.full_name))
      .toEqual(byDisease[0].matched_names);
  });

  it('returns both houses of a shared number', async () => {
    const [a, b] = map.houses.filter((h) => h.no === '355');
    const name = (await source.household(a.id)).members[0].full_name;
    const ids = (await source.searchPeople(name, 'name')).map((h) => h.house_id);
    expect(ids).toContain(a.id);
    expect(ids).toContain(b.id);
  });

  it('treats % and _ as ordinary characters', async () => {
    expect(await source.searchPeople('%%', 'name')).toEqual([]);
    expect(await source.searchPeople('__', 'name')).toEqual([]);
  });

  it('rejects an id that is not on the map', async () => {
    await expect(source.household('nope')).rejects.toThrow();
  });
});
