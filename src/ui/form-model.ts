/** What the form holds, what is wrong with it, and what is sent. No page in here. */
import type { Household, MemberInput, RemoveReason, SaveInput } from '../data/types.ts';
import { normalizeNo } from '../map/validate.ts';

export const COMMON_DISEASES = ['เบาหวาน', 'ความดันโลหิตสูง', 'ไขมันในเลือดสูง', 'โรคหัวใจ', 'โรคไต', 'หอบหืด'];
/** The Buddhist year is this far ahead. */
const BE = 543;

export type DraftMember = {
  id: string | null;
  name: string;
  sex: 'male' | 'female' | null;
  age: string;
  birthYear: string; // พ.ศ.
  diseases: string[];
  otherDisease: string;
  disability: string;
  removed: RemoveReason | null;
};
export type Draft = { houseType: string; newNo: string; members: DraftMember[] };
export type Problem = {
  member: number; // 1-based card, 0 = the house
  field: 'name' | 'sex' | 'age' | 'birth_year' | 'disease' | 'disability' | 'house_type' | 'house_no' | 'members';
  text: string;
};

export function blankMember(): DraftMember {
  return { id: null, name: '', sex: null, age: '', birthYear: '', diseases: [], otherDisease: '', disability: '', removed: null };
}

const split = (text: string) => text.split(',').map((s) => s.trim()).filter(Boolean);
/** Typed text as it is stored: no control or invisible characters, no half emoji (the database cannot read one), no outer spaces. */
const clean = (text: string) =>
  text
    .replace(/[\t\r\n\u00a0]+/g, ' ')
    .replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2060\ufeff]|[\ud800-\udfff]/gu, '')
    .trim();
const digits = (text: string) => text.trim().replace(/[๐-๙]/g, (d) => String('๐๑๒๓๔๕๖๗๘๙'.indexOf(d)));
/** "ไม่มี" means there is none, as the import of the old file read it (PLAN.md 5.5). */
const some = (text: string) => (text === 'ไม่มี' ? '' : text);
const diseaseText = (m: DraftMember) => [...m.diseases, ...split(clean(m.otherDisease)).filter(some)].join(', ');

export function draftFrom(h: Household): Draft {
  return {
    houseType: h.house_type ?? '',
    newNo: '',
    members: h.members.length
      ? h.members.map((m) => ({
          id: m.id,
          name: m.full_name,
          sex: m.sex,
          age: m.birth_year === null && m.age !== null ? String(m.age) : '',
          birthYear: m.birth_year === null ? '' : String(m.birth_year + BE),
          diseases: split(m.chronic_disease ?? '').filter((d) => COMMON_DISEASES.includes(d)),
          otherDisease: split(m.chronic_disease ?? '').filter((d) => !COMMON_DISEASES.includes(d)).join(', '),
          disability: m.disability ?? '',
          removed: null,
        }))
      : [blankMember()],
  };
}

/** A new card nothing was typed in, or one that was taken away again. */
const ignored = (m: DraftMember) =>
  m.id === null && (m.removed !== null || JSON.stringify(m) === JSON.stringify(blankMember()));
/** The cards that count. */
const counted = (d: Draft) => d.members.filter((m) => !ignored(m));

export function isDirty(h: Household, d: Draft) {
  const simple = (x: Draft) => JSON.stringify({ ...x, members: counted(x) });
  return simple(d) !== simple(draftFrom(h));
}

function ageChanged(before: Draft, m: DraftMember) {
  const old = before.members.find((x) => x.id === m.id);
  return m.id === null || !old || m.age !== old.age || m.birthYear !== old.birthYear;
}

export function check(h: Household, d: Draft, thisYearBE: number): Problem[] {
  const before = draftFrom(h);
  const out: Problem[] = [];
  const add = (member: number, field: Problem['field'], text: string) => out.push({ member, field, text });
  d.members.forEach((m, i) => {
    if (ignored(m) || m.removed) return;
    const n = i + 1;
    const name = clean(m.name);
    if (!name) add(n, 'name', 'ใส่ชื่อ-นามสกุล');
    else if (name.length > 100) add(n, 'name', 'ชื่อ-นามสกุลยาวเกิน 100 ตัวอักษร');
    if (!m.sex) add(n, 'sex', 'เลือกเพศ');
    if (ageChanged(before, m)) {
      const year = digits(m.birthYear);
      const age = digits(m.age);
      if (year) {
        if (!/^\d{4}$/.test(year) || +year < thisYearBE - 130 || +year > thisYearBE)
          add(n, 'birth_year', 'ปีเกิดต้องเป็น พ.ศ. 4 หลัก');
      } else if (age && (!/^\d{1,3}$/.test(age) || +age > 130)) add(n, 'age', 'อายุต้องเป็นตัวเลข 0-130');
    }
    if (diseaseText(m).length > 200) add(n, 'disease', 'โรคประจำตัวยาวเกิน 200 ตัวอักษร');
    if (clean(m.disability).length > 100) add(n, 'disability', 'ความพิการยาวเกิน 100 ตัวอักษร');
  });

  const people = counted(d).filter((m) => !m.removed).length;
  if (people > 30) add(0, 'members', 'ใส่สมาชิกได้ไม่เกิน 30 คน');
  const no = h.house_no === null ? normalizeNo(d.newNo) : null;
  if (no === undefined || (no !== null && !/^[1-9]\d{0,3}(\/[1-9]\d{0,3})?$/.test(no))) add(0, 'house_no', 'บ้านเลขที่ไม่ถูกต้อง เช่น 99 หรือ 99/1');
  if (h.household_id === null) {
    if (!people && no === null) add(0, 'members', 'ใส่สมาชิกอย่างน้อย 1 คน หรือใส่บ้านเลขที่');
    else if (!d.houseType.trim()) add(0, 'house_type', 'เลือกประเภทบ้าน');
  }
  return out;
}

/** Only for a draft that check() passed. */
export function toSave(h: Household, d: Draft, share: boolean | null): SaveInput {
  const before = draftFrom(h);
  const members: MemberInput[] = [];
  const removed: SaveInput['removed'] = [];
  for (const m of counted(d)) {
    if (m.removed) {
      removed.push({ id: m.id!, reason: m.removed });
      continue;
    }
    const changed = ageChanged(before, m);
    const year = changed ? digits(m.birthYear) : '';
    const age = changed && !year ? digits(m.age) : '';
    members.push({
      id: m.id,
      full_name: clean(m.name),
      sex: m.sex!,
      age_changed: changed,
      age: age ? Number(age) : null,
      birth_year: year ? Number(year) - BE : null,
      chronic_disease: diseaseText(m) || null,
      disability: some(clean(m.disability)) || null,
    });
  }
  return {
    house_id: h.house_id,
    version: h.version,
    house_type: d.houseType.trim(),
    members,
    removed,
    new_no: h.house_no === null ? normalizeNo(d.newNo) || null : null,
    share,
  };
}
