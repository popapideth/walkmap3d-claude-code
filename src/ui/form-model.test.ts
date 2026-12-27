import { describe, expect, it } from 'vitest';
import type { Household, Member } from '../data/types.ts';
import { blankMember, check, draftFrom, isDirty, toSave } from './form-model.ts';

const member = (over: Partial<Member> = {}): Member => ({
  id: 'm1',
  seq: 1,
  full_name: 'สมมติ หนึ่ง',
  sex: 'female',
  age: 40,
  birth_year: null,
  chronic_disease: null,
  disability: null,
  ...over,
});
const home = (over: Partial<Household> = {}): Household => ({
  house_id: 'h001',
  household_id: 'hh1',
  house_no: '1',
  house_type: 'บ้านเดี่ยว',
  version: 3,
  updated_at: null,
  updated_by_name: null,
  shared_house_ids: ['h001'],
  members: [member()],
  ...over,
});
const empty = home({ household_id: null, house_no: null, house_type: null, version: null, shared_house_ids: [], members: [] });
const BE = 2569;

describe('draftFrom and toSave', () => {
  it('an untouched draft is not dirty and saves age_changed false', () => {
    const h = home({ members: [member({ birth_year: 1981, age: 45 }), member({ id: 'm2' })] });
    const d = draftFrom(h);
    expect([d.members[0].birthYear, d.members[0].age]).toEqual(['2524', '']);
    expect([d.members[1].birthYear, d.members[1].age]).toEqual(['', '40']);
    expect(isDirty(h, d)).toBe(false);
    expect(toSave(h, d, null)).toMatchObject({ house_id: 'h001', version: 3, house_type: 'บ้านเดี่ยว', removed: [], new_no: null, share: null });
    expect(toSave(h, d, null).members.map((m) => [m.id, m.age_changed, m.age, m.birth_year])).toEqual([
      ['m1', false, null, null],
      ['m2', false, null, null],
    ]);
  });

  it('a changed age or birth year is sent, and the birth year wins', () => {
    const h = home();
    const d = draftFrom(h);
    d.members[0].age = '41';
    expect(toSave(h, d, null).members[0]).toMatchObject({ age_changed: true, age: 41, birth_year: null });
    d.members[0].birthYear = '2524';
    expect(toSave(h, d, null).members[0]).toMatchObject({ age_changed: true, age: null, birth_year: 1981 });
    d.members[0].age = '';
    d.members[0].birthYear = '';
    expect(toSave(h, d, null).members[0]).toMatchObject({ age_changed: true, age: null, birth_year: null });
  });

  it('an unknown disease survives a round trip', () => {
    const h = home({ members: [member({ chronic_disease: 'เบาหวาน,โรคสมมติ' })] });
    const d = draftFrom(h);
    expect(d.members[0]).toMatchObject({ diseases: ['เบาหวาน'], otherDisease: 'โรคสมมติ' });
    expect(toSave(h, d, null).members[0].chronic_disease).toBe('เบาหวาน, โรคสมมติ');
  });

  it('Thai digits become Arabic', () => {
    const d = draftFrom(empty);
    d.houseType = 'บ้านเดี่ยว';
    d.newNo = ' ๙๙/๑ ';
    d.members = [
      { ...blankMember(), name: 'สมมติ ก', sex: 'male', age: '๔๕' },
      { ...blankMember(), name: 'สมมติ ข', sex: 'male', birthYear: '๒๕๒๔' },
    ];
    expect(check(empty, d, BE)).toEqual([]);
    const sent = toSave(empty, d, false);
    expect(sent.new_no).toBe('99/1');
    expect(sent.members.map((m) => [m.age, m.birth_year])).toEqual([[45, null], [null, 1981]]);
    expect(sent.share).toBe(false);
  });

  it('takes ไม่มี as nothing, as the import did', () => {
    const d = draftFrom(home());
    d.members[0].otherDisease = ' ไม่มี ';
    d.members[0].disability = 'ไม่มี';
    expect(toSave(home(), d, null).members[0]).toMatchObject({ chronic_disease: null, disability: null });
  });

  it('sends no control characters to the database', () => {
    const h = home();
    const d = draftFrom(h);
    d.members[0].name = 'สมมติ\u0000 สอง\t';
    expect(toSave(h, d, null).members[0].full_name).toBe('สมมติ สอง');
  });

  it('sends no invisible characters and no half emoji', () => {
    const h = home();
    const d = draftFrom(h);
    d.members[0].name = '\u200bสมมติ\u00a0สอง\ufeff \ud83d';
    d.members[0].otherDisease = '\u200b';
    d.members[0].disability = 'ก😀';
    expect(toSave(h, d, null).members[0]).toMatchObject({ full_name: 'สมมติ สอง', chronic_disease: null, disability: 'ก😀' });
    d.members[0].name = '\u200b';
    expect(check(h, d, BE).map((p) => p.field)).toEqual(['name']);
  });

  it('removing an existing member puts them in removed, not members', () => {
    const h = home({ members: [member(), member({ id: 'm2' })] });
    const d = draftFrom(h);
    d.members[0].removed = 'died';
    d.members.push({ ...blankMember(), name: 'สมมติ ใหม่', removed: 'mistake' });
    expect(isDirty(h, d)).toBe(true);
    const sent = toSave(h, d, null);
    expect(sent.removed).toEqual([{ id: 'm1', reason: 'died' }]);
    expect(sent.members.map((m) => m.id)).toEqual(['m2']);
  });

  it('a house with no data starts with one blank member, which counts for nothing', () => {
    const d = draftFrom(empty);
    expect(d.members).toEqual([blankMember()]);
    d.members.push(blankMember());
    expect(isDirty(empty, d)).toBe(false);
    d.newNo = '5';
    d.houseType = 'บ้านเดี่ยว';
    expect(toSave(empty, d, null).members).toEqual([]);
    expect(isDirty(empty, d)).toBe(true);
  });
});

describe('check', () => {
  const fields = (h: Household, d: ReturnType<typeof draftFrom>) => check(h, d, BE).map((p) => [p.member, p.field]);

  it('name and sex are required, age is not', () => {
    const d = draftFrom(home());
    d.members.push({ ...blankMember(), age: '5' });
    expect(fields(home(), d)).toEqual([[2, 'name'], [2, 'sex']]);
    d.members[1] = { ...blankMember(), name: 'สมมติ', sex: 'male' };
    expect(fields(home(), d)).toEqual([]);
  });

  it('asks a person from the old file for their sex', () => {
    const h = home({ members: [member({ sex: null })] });
    expect(fields(h, draftFrom(h))).toEqual([[1, 'sex']]);
  });

  it.each([
    ['age', '131'],
    ['age', 'สิบ'],
    ['birthYear', '1981'],
    ['birthYear', '2570'],
    ['birthYear', '24'],
  ] as const)('refuses %s %s', (key, value) => {
    const d = draftFrom(home());
    d.members[0][key] = value;
    expect(fields(home(), d)).toEqual([[1, key === 'age' ? 'age' : 'birth_year']]);
  });

  it('leaves a stored age alone', () => {
    const h = home({ members: [member({ age: 140 })] });
    expect(fields(h, draftFrom(h))).toEqual([]);
  });

  it('a house with no data needs a member or a number', () => {
    const d = draftFrom(empty);
    d.houseType = 'บ้านเดี่ยว';
    expect(fields(empty, d)).toEqual([[0, 'members']]);
    d.newNo = 'ก';
    expect(fields(empty, d)).toEqual([[0, 'house_no']]);
    for (const no of ['012', '๐', '12/01']) {
      d.newNo = no;
      expect(fields(empty, d), no).toEqual([[0, 'house_no']]);
    }
    d.newNo = '5';
    expect(fields(empty, d)).toEqual([]);
    d.houseType = '';
    expect(fields(empty, d)).toEqual([[0, 'house_type']]);
  });

  it('allows at most 30 members', () => {
    const d = draftFrom(home());
    for (let i = 0; i < 30; i++) d.members.push({ ...blankMember(), name: 'สมมติ', sex: 'male' });
    expect(fields(home(), d)).toEqual([[0, 'members']]);
  });
});
