import { describe, expect, it } from 'vitest';
import data from '../../public/data/map.json';
import { mockSource } from '../data/mock.ts';
import type { MapData } from '../map/types.ts';
import { phoneQuery, search } from './search.ts';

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
    const hits = await find('355');
    expect(hits.map((h) => h.title)).toEqual(['บ้านเลขที่ 355', 'บ้านเลขที่ 355']);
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

  it('finds the beauty salons, which have no name on the map', async () => {
    const salons = map.houses.filter((h) => h.type === 'salon').map((h) => h.id);
    expect(salons.length).toBe(3);
    for (const q of ['ร้านเสริมสวย', 'เสริมสวย']) expect(await ids(q)).toEqual(salons);
    expect((await find('เสริมสวย'))[0].note).toBe('ร้านเสริมสวย');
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
      const lines = (ids: string[], counts: string[]) => ids.map((id, i) => `${id} ${counts[i]}`).sort();
      expect(lines(hits.map((h) => h.houseId), hits.map((h) => h.note))).toEqual(
        lines(people.map((p) => p.house_id), people.map((p) => `ตรง ${p.matched_names.length} คน`)));
    }
  });

  it('groups them by soi, numbers in order, the houses without a number last', async () => {
    for (const q of ['เบาหวาน', 'หอบหืด', 'ความดันโลหิตสูง', 'สมมติหนึ่ง']) {
      const hits = await find(q);
      expect(hits.length, q).toBeGreaterThan(1);
      const bare = hits.filter((h) => h.title === 'บ้านไม่มีเลขที่');
      expect(hits.slice(hits.length - bare.length), q).toEqual(bare);
      expect(bare.map((h) => h.group), q).toEqual(bare.map(() => 'บ้านไม่มีเลขที่'));
      const numbered = hits.slice(0, hits.length - bare.length);
      expect(numbered.map((h) => h.group), q).toEqual(numbered.map((h) => h.where));
      const groups = numbered.map((h) => h.group!);
      // each soi's houses stand together, the sois in order
      expect(groups, q).toEqual([...groups].sort((a, b) => a.localeCompare(b, 'th', { numeric: true })));
      for (const g of new Set(groups)) {
        const titles = numbered.filter((h) => h.group === g).map((h) => h.title);
        expect(titles, `${q} ${g}`).toEqual([...titles].sort((a, b) => a.localeCompare(b, 'th', { numeric: true })));
      }
    }
  });

  it('gives nothing for one character or none', async () => {
    expect(await find('ส')).toEqual([]);
    expect(await find('   ')).toEqual([]);
  });
});

describe('where a found house is', () => {
  const where = async (q: string) => (await find(q)).map((h) => h.where);

  it('names the soi a house stands on', async () => {
    expect([await where('204/1'), await where('54/1')]).toEqual([['ซอยเทศบาล 4'], ['ซอยเทศบาล 6']]);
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

describe('phoneQuery', () => {
  it('takes the name in the symbol key for the village head too', () => {
    expect(phoneQuery('บ้านผู้ใหญ่บ้าน')).toBe('ผู้ใหญ่บ้าน');
    expect(phoneQuery('บ้านเลขที่ 42')).toBe('บ้านเลขที่ 42');
  });
});
