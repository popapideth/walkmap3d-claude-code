/**
 * The one-time import of the village Excel file (PLAN.md 5.5). Run db-seed-houses.ts first.
 *   npm run db:import -- private/ชื่อไฟล์.xlsx --check   (ตรวจไฟล์อย่างเดียว ไม่บันทึก)
 *   npm run db:import -- private/ชื่อไฟล์.xlsx
 * Nothing personal is ever printed: only row numbers, house numbers and counts.
 */
import { parseArgs } from 'node:util';
import readExcelFile from 'read-excel-file/node';
import { normalizeNo } from '../src/map/validate.ts';
import { adminClient, mapHouses, run, UserError } from './db-lib.ts';

export const AGE_AS_OF = '2026-11-15';
const EXPECTED = { households: 188, people: 473 };
const COLUMNS = {
  no: 'บ้านเลขที่',
  type: 'ประเภทบ้าน',
  seq: 'สมาชิกคนที่',
  name: 'ชื่อ-นามสกุล',
  age: 'อายุ',
  sex: 'เพศ',
  disease: 'โรคประจำตัว',
  disability: 'สถานะความพิการ',
} as const;
type Column = keyof typeof COLUMNS;

export type Cell = string | number | boolean | Date | null;
type Member = {
  seq: number;
  full_name: string;
  sex: 'male' | 'female';
  age: number | null;
  chronic_disease: string | null;
  disability: string | null;
};
export type ImportHousehold = { house_no: string; house_type: string; house_ids: string[]; members: Member[] };

export class ImportStop extends UserError {}

const text = (cell: Cell) => (cell === null || cell === undefined ? '' : String(cell).trim());
const arabic = (s: string) => s.replace(/[๐-๙]/g, (d) => String('๐๑๒๓๔๕๖๗๘๙'.indexOf(d)));
const optional = (cell: Cell) => (text(cell) === '' || text(cell) === 'ไม่มี' ? null : text(cell));

/** Whole years. Under one year is 0, blank is null, anything unclear is undefined. */
export function parseAge(cell: Cell): number | null | undefined {
  const years = (n: number) => (Number.isInteger(n) && n >= 0 && n <= 130 ? n : undefined);
  if (typeof cell === 'number') return cell > 0 && cell < 1 ? 0 : years(cell);
  if (cell === null || cell === undefined) return null;
  if (typeof cell !== 'string') return undefined;
  const s = arabic(cell).replace(/\s/g, '');
  if (s === '') return null;
  if (/^(แรกเกิด|<1(ปี)?|(ต่ำกว่า|ไม่ถึง|น้อยกว่า)1(ปี|ขวบ))$/.test(s)) return 0;
  let m = /^(\d+)(ปี|ขวบ)?$/.exec(s);
  if (m) return years(Number(m[1]));
  m = /^(\d+)(?:ปี|ขวบ)\d+(?:เดือน|วัน)$/.exec(s);
  if (m) return years(Number(m[1]));
  m = /^(\d+)เดือน$/.exec(s);
  if (m) return years(Math.floor(Number(m[1]) / 12));
  m = /^(\d+)(วัน|สัปดาห์)$/.exec(s);
  if (m) return Number(m[1]) * (m[2] === 'วัน' ? 1 : 7) < 365 ? 0 : undefined;
  return undefined;
}

const squash = (cell: Cell) => text(cell).replace(/\s/g, '');

/** The row (0-based) holding every column name, searched near the top. */
function headerRow(rows: Cell[][]) {
  return rows.slice(0, 10).findIndex((r) => Object.values(COLUMNS).every((name) => r.some((c) => squash(c) === name)));
}

export function buildImport(rows: Cell[][], mapList: { id: string; no: string | null }[], expected = EXPECTED) {
  const top = headerRow(rows);
  if (top < 0) throw new ImportStop(`ไม่พบหัวคอลัมน์ให้ครบ ต้องมี: ${Object.values(COLUMNS).join(', ')}`);
  const at = Object.fromEntries(
    Object.entries(COLUMNS).map(([key, name]) => [key, rows[top].findIndex((c) => squash(c) === name)]),
  ) as Record<Column, number>;

  const households = new Map<string, ImportHousehold>();
  let people = 0;
  rows.forEach((cells, i) => {
    if (i <= top || cells.every((c) => text(c) === '')) return;
    const row = i + 1; // as Excel numbers them
    const stop = (why: string) => {
      throw new ImportStop(`แถว ${row}: ${why}`);
    };
    const get = (key: Column): Cell => cells[at[key]] ?? null;

    const rawNo = get('no');
    if (rawNo instanceof Date) stop('บ้านเลขที่ถูก Excel อ่านเป็นวันที่ ให้ตั้งช่องเป็น "ข้อความ" แล้วพิมพ์ใหม่');
    const no = normalizeNo(text(rawNo));
    if (no === null) stop('บ้านเลขที่ว่าง');
    if (no === undefined || !/^[0-9]{1,4}(\/[0-9]{1,4})?$/.test(no!)) stop('บ้านเลขที่ผิดรูปแบบ');
    if (no === '91/1') stop('เจอบ้านเลขที่ 91/1 ซึ่งต้องแก้เป็น 31/1 ในไฟล์ก่อน');

    const type = text(get('type'));
    if (!type) stop('ประเภทบ้านว่าง');
    const seqText = arabic(text(get('seq')));
    const seq = Number(seqText);
    if (!/^\d{1,3}$/.test(seqText) || seq < 1) stop('ช่อง "สมาชิกคนที่" ต้องเป็นตัวเลขตั้งแต่ 1');
    const name = text(get('name'));
    if (!name) stop('ชื่อว่าง');
    const sex = ({ ชาย: 'male', หญิง: 'female' } as const)[text(get('sex')) as 'ชาย' | 'หญิง'];
    if (!sex) stop('ช่องเพศต้องเป็น "ชาย" หรือ "หญิง"');
    const age = parseAge(get('age'));
    if (age === undefined) stop('อ่านอายุไม่ออก');

    const house = households.get(no!) ?? {
      house_no: no!,
      house_type: type,
      house_ids: mapList.filter((h) => h.no === no).map((h) => h.id),
      members: [],
    };
    households.set(no!, house);
    if (house.house_type !== type) stop(`ประเภทบ้านของเลขที่ ${no} ไม่ตรงกับแถวก่อนหน้า`);
    if (house.members.some((m) => m.seq === seq)) stop(`ลำดับคนซ้ำในบ้านเลขที่ ${no}`);
    house.members.push({
      seq,
      full_name: name,
      sex,
      age: age!,
      chronic_disease: optional(get('disease')),
      disability: optional(get('disability')),
    });
    people++;
  });

  const list = [...households.values()];
  if (list.length !== expected.households || people !== expected.people)
    throw new ImportStop(
      `ยอดไม่ตรง: ในไฟล์มี ${list.length} ครัวเรือน ${people} คน แต่ต้องได้ ${expected.households} ครัวเรือน ${expected.people} คน`,
    );
  return { households: list, people, notOnMap: list.filter((h) => !h.house_ids.length).map((h) => h.house_no) };
}

/** The rows of the one sheet that has the column names. */
export async function readRows(file: string): Promise<Cell[][]> {
  const sheets = (await readExcelFile(file)).map((s) => s.data as Cell[][]);
  const found = sheets.filter((rows) => headerRow(rows) >= 0);
  if (found.length > 1) throw new ImportStop('มีหลายแผ่นงาน (sheet) ที่มีหัวคอลัมน์ครบ ให้เหลือแผ่นเดียว');
  return found[0] ?? sheets[0] ?? [];
}

run(import.meta.url, async () => {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { check: { type: 'boolean' }, households: { type: 'string' }, people: { type: 'string' } },
  });
  const file = positionals[0];
  if (!file) throw new UserError('ใส่ชื่อไฟล์ด้วย เช่น  npm run db:import -- private/ชื่อไฟล์.xlsx');
  const rows = await readRows(file).catch((e) => {
    throw e instanceof UserError ? e : new UserError('เปิดไฟล์ไม่ได้ เช็กว่าชื่อไฟล์ถูก เป็น .xlsx และปิด Excel แล้ว');
  });
  const { households, people, notOnMap } = buildImport(rows, mapHouses(), {
    households: Number(values.households ?? EXPECTED.households),
    people: Number(values.people ?? EXPECTED.people),
  });
  const summary = () => {
    console.log(`ครัวเรือน ${households.length} ครัวเรือน คน ${people} คน`);
    console.log(`เลขที่ไม่อยู่ในแผนที่ (${notOnMap.length}): ${notOnMap.join(', ') || 'ไม่มี'}`);
  };

  if (values.check) {
    summary();
    console.log('ตรวจไฟล์ผ่าน ยังไม่ได้บันทึกอะไร');
    return;
  }
  const supabase = await adminClient();
  const { error } = await supabase.rpc('import_households', { p_households: households, p_age_as_of: AGE_AS_OF });
  if (error) {
    // The database's own text can quote a whole row, so only known messages are explained.
    const why: Record<string, string> = {
      households_not_empty: 'ฐานข้อมูลมีครัวเรือนอยู่แล้ว ไม่นำเข้าซ้ำ',
      houses_not_seeded: 'ยังไม่ได้ใส่บ้านในฐานข้อมูล ให้รัน npm run db:seed ก่อน',
    };
    throw new UserError(why[error.message] ?? `นำเข้าไม่สำเร็จ ไม่มีอะไรถูกบันทึก (รหัส ${error.code || 'ต่อไม่ได้'})`);
  }
  console.log('นำเข้าสำเร็จ');
  summary();
});
