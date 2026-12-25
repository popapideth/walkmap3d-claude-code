import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import writeXlsxFile from 'write-excel-file/node';
import { AGE_AS_OF, buildImport, ImportStop, parseAge, readRows, type Cell } from './db-import.ts';
import { seedList } from './db-lib.ts';
import { STAFF, testbed } from './db-testbed.ts';

const HEADER = ['บ้านเลขที่', 'ประเภทบ้าน', 'สมาชิกคนที่', 'ชื่อ-นามสกุล', 'อายุ', 'เพศ', 'โรคประจำตัว', 'สถานะความพิการ'];
const MAP = [
  { id: 'h001', no: '1' },
  { id: 'h002', no: '2/1' },
  { id: 'h003', no: '2/1' },
  { id: 'h004', no: null },
];
/** Invented people only. */
const row = (no: Cell, seq: Cell, name: Cell, over: Partial<Record<'type' | 'age' | 'sex' | 'disease' | 'disability', Cell>> = {}): Cell[] => [
  no,
  'type' in over ? over.type! : 'บ้านเดี่ยว',
  seq,
  name,
  'age' in over ? over.age! : 30,
  'sex' in over ? over.sex! : 'ชาย',
  'disease' in over ? over.disease! : 'ไม่มี',
  'disability' in over ? over.disability! : null,
];
const GOOD = [HEADER, row('1', 1, 'สมมติ ก'), row('2/1', 1, 'สมมติ ข', { sex: 'หญิง' }), row('2/1', 2, 'สมมติ ค'), row('99', 1, 'สมมติ ง')];
const expected = { households: 3, people: 4 };
const stop = (rows: Cell[][], want = expected) => {
  try {
    buildImport(rows, MAP, want);
  } catch (e) {
    expect(e).toBeInstanceOf(ImportStop);
    return (e as Error).message;
  }
  throw new Error('did not stop');
};

describe('buildImport', () => {
  it('groups rows by house number and finds every house with that number', () => {
    const got = buildImport(GOOD, MAP, expected);
    expect(got.households.map((h) => [h.house_no, h.house_ids, h.members.length])).toEqual([
      ['1', ['h001'], 1],
      ['2/1', ['h002', 'h003'], 2],
      ['99', [], 1],
    ]);
    expect(got.notOnMap).toEqual(['99']);
    expect(got.people).toBe(4);
    expect(got.households[1].members[0]).toEqual({
      seq: 1,
      full_name: 'สมมติ ข',
      sex: 'female',
      age: 30,
      chronic_disease: null,
      disability: null,
    });
  });

  it('reads Thai digits, number cells and spaces', () => {
    const got = buildImport([HEADER, row(' ๒ / ๑ ', '๑', ' สมมติ ก '), row(1, 1, 'สมมติ ข')], MAP, { households: 2, people: 2 });
    expect(got.households.map((h) => h.house_no)).toEqual(['2/1', '1']);
    expect(got.households[0].members[0]).toMatchObject({ seq: 1, full_name: 'สมมติ ก' });
  });

  it('keeps any disease or disability text except "ไม่มี" and blanks', () => {
    const got = buildImport(
      [HEADER, row('1', 1, 'สมมติ ก', { disease: ' เบาหวาน ', disability: 'ไม่มี' }), row('1', 2, 'สมมติ ข', { disease: '  ' })],
      MAP,
      { households: 1, people: 2 },
    );
    expect(got.households[0].members.map((m) => [m.chronic_disease, m.disability])).toEqual([
      ['เบาหวาน', null],
      [null, null],
    ]);
  });

  it('finds the header below a title, ignores column order and blank rows, and counts rows as Excel does', () => {
    const swapped = (r: Cell[]) => [...r].reverse();
    const rows = [['รายชื่อสมมติ'], swapped(HEADER), swapped(row('1', 1, 'สมมติ ก')), [], swapped(row('1', 2, 'สมมติ ข', { sex: 'x' }))];
    expect(stop(rows)).toContain('แถว 5');
  });

  it.each<[string, Cell[][]]>([
    ['a missing column', [HEADER.slice(0, 7), row('1', 1, 'สมมติ ก').slice(0, 7)]],
    ['a blank house number', [HEADER, row(null, 1, 'สมมติ ก')]],
    ['a house number that is not one', [HEADER, row('สมมติ ก', 1, '1')]],
    ['a house number read as a date', [HEADER, row(new Date('2026-01-31'), 1, 'สมมติ ก')]],
    ['91/1', [HEADER, row('91/1', 1, 'สมมติ ก')]],
    ['a blank house type', [HEADER, row('1', 1, 'สมมติ ก', { type: null })]],
    ['two house types in one house', [HEADER, row('1', 1, 'สมมติ ก'), row('1', 2, 'สมมติ ข', { type: 'ห้องแถว' })]],
    ['a repeated member number', [HEADER, row('1', 1, 'สมมติ ก'), row('1', 1, 'สมมติ ข')]],
    ['a member number that is not one', [HEADER, row('1', 0, 'สมมติ ก')]],
    ['a blank name', [HEADER, row('1', 1, ' ')]],
    ['an unknown sex', [HEADER, row('1', 1, 'สมมติ ก', { sex: 'ช' })]],
    ['a blank sex', [HEADER, row('1', 1, 'สมมติ ก', { sex: null })]],
    ['an unreadable age', [HEADER, row('1', 1, 'สมมติ ก', { age: 'สามสิบ' })]],
  ])('stops on %s without printing a name', (_, rows) => {
    const message = stop(rows);
    expect(message).not.toContain('สมมติ ก');
    expect(message).not.toContain('สมมติ ข');
  });

  it('stops when the totals differ, saying only the counts', () => {
    expect(stop(GOOD, { households: 188, people: 473 })).toMatch(/3 ครัวเรือน.*4 คน/);
  });

  it('stores the date the ages were collected', () => {
    expect(AGE_AS_OF).toBe('2026-11-15');
  });
});

describe('parseAge', () => {
  it.each<[Cell, number | null]>([
    [30, 30],
    [0, 0],
    [0.5, 0],
    ['๔๕', 45],
    ['45 ปี', 45],
    ['2 ปี 6 เดือน', 2],
    ['6 เดือน', 0],
    ['18 เดือน', 1],
    ['3 สัปดาห์', 0],
    ['10 วัน', 0],
    ['ต่ำกว่า 1 ปี', 0],
    ['ไม่ถึง 1 ปี', 0],
    ['<1', 0],
    ['แรกเกิด', 0],
    [null, null],
    ['  ', null],
  ])('%j is %j', (cell, age) => {
    expect(parseAge(cell)).toBe(age);
  });

  it.each<Cell>([-1, 131, 1.5, '-', 'สามสิบ', '30-35', '2530', true])('%j cannot be read', (cell) => {
    expect(parseAge(cell)).toBeUndefined();
  });
});

describe('readRows', () => {
  it('reads an Excel file, keeping blank rows so row numbers stay right', async () => {
    const file = join(mkdtempSync(join(tmpdir(), 'walkmap-')), 'fake.xlsx');
    const cell = (value: Cell) => (value === null || value === '' ? null : { value: value as string | number });
    const sheet = [HEADER, row('1', 1, 'สมมติ ก'), [], row('2/1', 1, 'สมมติ ข')].map((r) => r.map(cell));
    await writeXlsxFile(sheet).toFile(file);
    const rows = await readRows(file);
    expect(rows).toHaveLength(4);
    const got = buildImport(rows, MAP, { households: 2, people: 2 });
    expect(got.households.map((h) => h.house_no)).toEqual(['1', '2/1']);
  });
});

describe('import into the database', () => {
  it('what buildImport makes is what the database function takes', async () => {
    const t = await testbed('closed');
    await t.as('service_role', null, 'select public.seed_houses($1::jsonb)', [JSON.stringify(seedList(MAP))]);
    const { households } = buildImport(GOOD, MAP, expected);
    const [{ r }] = await t.as('service_role', null, 'select public.import_households($1::jsonb, $2::date) as r', [
      JSON.stringify(households),
      AGE_AS_OF,
    ]);
    expect(r).toEqual({ households: 3, members: 4 });
    const [{ h }] = await t.as<{ h: { house_no: string; members: { full_name: string }[] } }>(
      'authenticated',
      STAFF,
      `select public.open_household('h003') as h`,
    );
    expect([h.house_no, h.members.map((m) => m.full_name)]).toEqual(['2/1', ['สมมติ ข', 'สมมติ ค']]);
  });
});
