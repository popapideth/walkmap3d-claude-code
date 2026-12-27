import { describe, expect, it } from 'vitest';
import data from '../../public/data/map.json';
import type { MapData } from '../map/types.ts';
import { demoBackend } from './demo.ts';
import { mockSource } from './mock.ts';
import type { Household, SaveInput } from './types.ts';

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

describe('saving in the made-up data', () => {
  const bare = () => map.houses.filter((h) => h.no === null);
  const added = (name: string) => ({
    id: null,
    full_name: name,
    sex: 'male' as const,
    age_changed: true,
    age: 20,
    birth_year: null,
    chronic_disease: null,
    disability: null,
  });
  /** An opened household sent back untouched, with changes. */
  const input = (h: Household, over: Partial<SaveInput> = {}): SaveInput => ({
    house_id: h.house_id,
    version: h.version,
    house_type: h.house_type ?? 'บ้านเดี่ยว',
    members: h.members.map((m) => ({
      id: m.id,
      full_name: m.full_name,
      sex: m.sex ?? 'male',
      age_changed: false,
      age: null,
      birth_year: null,
      chronic_disease: m.chronic_disease,
      disability: m.disability,
    })),
    removed: [],
    new_no: null,
    share: null,
    ...over,
  });
  const filled = async (s: ReturnType<typeof mockSource>) => {
    for (const h of map.houses) {
      const home = await s.household(h.id);
      if (home.members.length && home.house_no) return home;
    }
    throw new Error('no filled house');
  };

  it('a saved member is returned, counted in the summary and found by search', async () => {
    const s = mockSource(map);
    const before = await s.summary();
    const home = await filled(s);
    const sent = input(home);
    sent.members.push(added('สมมติ คนใหม่'));
    const out = await s.save(sent);
    expect(out.members.map((m) => [m.seq, m.full_name]).at(-1)).toEqual([home.members.length + 1, 'สมมติ คนใหม่']);
    expect(out.version).toBe(2);
    expect(out.updated_by_name).not.toBeNull();
    expect((await s.summary()).total).toBe(before.total + 1);
    expect((await s.searchPeople('คนใหม่', 'name')).map((h) => h.house_id)).toEqual(out.shared_house_ids);
  });

  it('keeps the age until it is changed, and hides a removed member', async () => {
    const s = mockSource(map);
    const home = await filled(s);
    const sent = input(home);
    const gone = sent.members.pop()!;
    sent.removed.push({ id: gone.id!, reason: 'moved' });
    const out = await s.save(sent);
    expect(out.members).toHaveLength(home.members.length - 1);
    expect(out.members.map((m) => m.age)).toEqual(home.members.slice(0, -1).map((m) => m.age));
  });

  it('takes ไม่มี as nothing', async () => {
    const s = mockSource(map);
    const sent = input(await filled(s));
    sent.members[0].chronic_disease = 'ไม่มี';
    sent.members[0].disability = ' ไม่มี ';
    const [first] = (await s.save(sent)).members;
    expect([first.chronic_disease, first.disability]).toEqual([null, null]);
  });

  it('an old version conflicts', async () => {
    const s = mockSource(map);
    const home = await filled(s);
    await s.save(input(home));
    await expect(s.save(input(home))).rejects.toMatchObject({ message: 'version_conflict' });
  });

  it('a number given to a numberless house is listed by houseNumbers', async () => {
    const s = mockSource(map);
    const home = await s.household(bare()[0].id);
    const out = await s.save(input(home, { new_no: '999/1' }));
    expect(out.house_no).toBe('999/1');
    expect(await s.houseNumbers()).toEqual([{ house_id: home.house_id, house_no: '999/1' }]);
    await expect(s.save(input(out, { new_no: '999/2' }))).rejects.toMatchObject({ message: 'number_locked' });
  });

  it('asks before using a number twice, and refuses to merge two households with people', async () => {
    const s = mockSource(map);
    const taken = (await filled(s)).house_no!;
    const house = bare()[0].id;
    const home = await s.household(house);
    const sent = input(home, { new_no: taken, members: [added('สมมติ แยก')] });
    sent.removed = home.members.map((m) => ({ id: m.id, reason: 'mistake' as const }));
    expect(await s.checkHouseNo(house, taken, true)).toEqual({ used: true, can_share: false });
    await expect(s.save(sent)).rejects.toMatchObject({ message: 'number_taken' });
    await expect(s.save({ ...sent, share: true })).rejects.toMatchObject({ message: 'cannot_share' });
    const apart = await s.save({ ...sent, share: false });
    expect(apart.shared_house_ids).toEqual([house]);
  });

  it('sharing shows the same members on both houses', async () => {
    const s = mockSource(map);
    const other = await filled(s);
    const target = bare()[0].id;
    const home = await s.household(target);
    const sent = input(home, { new_no: other.house_no, share: true, members: [] });
    sent.removed = home.members.map((m) => ({ id: m.id, reason: 'mistake' as const }));
    const out = await s.save(sent);
    expect(out.members).toEqual(other.members);
    expect(out.shared_house_ids).toContain(target);
    expect((await s.household(other.house_id)).members).toEqual(out.members);
  });

  it('a house with no data needs a member or a number', async () => {
    const s = mockSource(map);
    await expect(s.save(input(await s.household('h133')))).rejects.toMatchObject({ message: 'nothing_to_save' });
  });

  it('save needs a login', async () => {
    const kept = new Map<string, string>();
    const b = demoBackend(map, {
      getItem: (k) => kept.get(k) ?? null,
      setItem: (k, v) => void kept.set(k, v),
      removeItem: (k) => void kept.delete(k),
    });
    const house = bare()[0].id;
    const nothing: SaveInput = { house_id: house, version: null, house_type: '', members: [], removed: [], new_no: '999', share: null };
    await expect(b.save(nothing)).rejects.toMatchObject({ code: '42501' });
    await expect(b.checkHouseNo(house, '1', false)).rejects.toMatchObject({ code: '42501' });
    await expect(b.houseTypes()).rejects.toMatchObject({ code: '42501' });
    await b.signIn('tester', 'x');
    expect(await b.houseTypes()).toEqual(['บ้านเดี่ยว', 'ห้องแถว']);
  });
});
