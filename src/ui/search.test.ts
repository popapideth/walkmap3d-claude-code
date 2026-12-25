import { describe, expect, it } from 'vitest';
import data from '../../public/data/map.json';
import { mockSource } from '../data/mock.ts';
import type { MapData } from '../map/types.ts';
import { search } from './search.ts';

const map = data as unknown as MapData;
const source = mockSource(map);
const find = (q: string) => search(q, map, source);
const ids = async (q: string) => (await find(q)).map((h) => h.houseId);
const number = map.houses.find((h) => h.no?.includes('/'))!.no!;
const thai = number.replace(/\d/g, (d) => '๐๑๒๓๔๕๖๗๘๙'[Number(d)]);

describe('search', () => {
  it('reads a number however it is typed', async () => {
    const want = await ids(number);
    expect(want.length).toBeGreaterThan(0);
    for (const q of [thai, ` ${number.replace('/', ' / ')} `, `บ้านเลขที่ ${number}`, `บ้านเลขที่${thai}`]) {
      expect(await ids(q)).toEqual(want);
    }
  });

  it('lists both houses of a shared number', async () => {
    const hits = await find('91');
    expect(hits.map((h) => h.title)).toEqual(['บ้านเลขที่ 91', 'บ้านเลขที่ 91']);
  });

  it('finds every number on the map, with all of its houses', async () => {
    const bad: string[] = [];
    for (const h of map.houses) if (h.no && !(await ids(h.no)).includes(h.id)) bad.push(`${h.id} ${h.no}`);
    expect(bad).toEqual([]);
  });

  it('gives nothing for a number that is not on the map', async () => {
    expect(await find('9999')).toEqual([]);
  });

  it('finds the marks and the shops', async () => {
    expect(await ids('อสม')).toEqual(map.houses.filter((h) => h.marks.includes('volunteer')).map((h) => h.id));
    expect(await ids('อสม.')).toEqual(await ids('อสม'));
    expect(await ids('ผู้ใหญ่บ้าน')).toEqual(map.houses.filter((h) => h.marks.includes('village_head')).map((h) => h.id));
    expect(await ids('ร้านค้า')).toEqual(map.houses.filter((h) => h.type === 'shop').map((h) => h.id));
  });

  it('finds a shop by part of its name', async () => {
    const shop = map.houses.find((h) => h.name === 'ร้านซ่อมรถ')!;
    expect((await find('ซ่อมรถ'))[0]).toMatchObject({ houseId: shop.id, note: 'ร้านซ่อมรถ' });
  });

  it('does not search the temple, the school or the bank', async () => {
    for (const q of ['โรงเรียน', 'วัด', 'ธนาคาร']) expect(await find(q)).toEqual([]);
  });

  it('finds people by name and by disease, one line per house with the count', async () => {
    for (const [q, kind] of [['สมมติหนึ่ง', 'name'], ['หอบหืด', 'disease']] as const) {
      const people = await source.searchPeople(q, kind);
      const hits = await find(q);
      expect(hits.map((h) => h.houseId)).toEqual(people.map((p) => p.house_id));
      expect(hits.map((h) => h.note)).toEqual(people.map((p) => `ตรง ${p.matched_names.length} คน`));
    }
  });

  it('gives nothing for one character or none', async () => {
    expect(await find('ส')).toEqual([]);
    expect(await find('   ')).toEqual([]);
  });
});

describe('where a found house is', () => {
  const where = async (q: string) => (await find(q)).map((h) => h.where);

  it('tells two houses of one number apart by their soi', async () => {
    expect((await where('91')).sort()).toEqual(['ซอยเทศบาล 3', 'ซอยเทศบาล 7']);
  });

  it('goes by the nearest landmark when the road beside it has no name', async () => {
    expect(await where('355')).toEqual(['แถวไร่อ้อย', 'แถวไร่อ้อย']);
  });

  it('says it for every house, whatever it was found by', async () => {
    for (const q of ['อสม', 'ร้านค้า', 'สมมติหนึ่ง']) {
      expect((await where(q)).filter((w) => !w)).toEqual([]);
    }
  });
});
