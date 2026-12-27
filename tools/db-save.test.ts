/** save_household and the other phase 5 functions, against a throwaway Postgres. Every name is made up. */
import { beforeEach, describe, expect, it } from 'vitest';
import { INACTIVE, STAFF, testbed } from './db-testbed.ts';

/** h001 has data, h002/h003 share a number and data, h004/h006 have no number, h005 is empty, h007/h008 share a number and are empty. */
const HOUSES = [
  { id: 'h001', house_no: '1' },
  { id: 'h002', house_no: '2' },
  { id: 'h003', house_no: '2' },
  { id: 'h004', house_no: null },
  { id: 'h005', house_no: '3' },
  { id: 'h006', house_no: null },
  { id: 'h007', house_no: '7' },
  { id: 'h008', house_no: '7' },
];
const person = (seq: number, name: string, age: number | null) => ({
  seq,
  full_name: name,
  sex: 'female',
  age,
  chronic_disease: null,
  disability: null,
});
const HOUSEHOLDS = [
  { house_no: '1', house_type: 'บ้านเดี่ยว', house_ids: ['h001'], members: [person(1, 'สมมติ ก', 40), person(2, 'สมมติ ข', 70)] },
  { house_no: '2', house_type: 'ห้องแถว', house_ids: ['h002', 'h003'], members: [person(1, 'สมมติ ค', 30)] },
];
const AS_OF = '2026-11-18';

type T = Awaited<ReturnType<typeof testbed>>;
let t: T;

beforeEach(async () => {
  t = await testbed('closed');
  await t.as('service_role', null, 'select public.seed_houses($1::jsonb)', [JSON.stringify(HOUSES)]);
  await t.as('service_role', null, 'select public.import_households($1::jsonb, $2::date)', [JSON.stringify(HOUSEHOLDS), AS_OF]);
});

const call = async <R = any>(sql: string, params: unknown[] = [], user: string | null = STAFF) =>
  (await t.as<{ r: R }>(user ? 'authenticated' : 'anon', user, `select ${sql} as r`, params))[0].r;
const open = (id: string) => call('public.open_household($1)', [id]);
const rows = async (sql: string) => (await t.db.query<any>(sql)).rows;
const count = async (table: string) => (await rows(`select count(*)::int as n from public.${table}`))[0].n as number;

/** A member of an opened household sent back untouched. */
const kept = (m: any, over: Record<string, unknown> = {}) => ({
  id: m.id,
  full_name: m.full_name,
  sex: m.sex,
  age_changed: false,
  age: null,
  birth_year: null,
  chronic_disease: m.chronic_disease,
  disability: m.disability,
  ...over,
});
const added = (name: string, over: Record<string, unknown> = {}) => ({
  id: null,
  full_name: name,
  sex: 'male',
  age_changed: true,
  age: 20,
  birth_year: null,
  chronic_disease: null,
  disability: null,
  ...over,
});
type Save = {
  house: string;
  version?: number | null;
  type?: string;
  members?: unknown[];
  removed?: unknown[];
  no?: string | null;
  share?: boolean | null;
};
const save = (s: Save, user: string | null = STAFF) =>
  call(
    'public.save_household($1, $2, $3, $4::jsonb, $5::jsonb, $6, $7)',
    [s.house, s.version ?? null, s.type ?? 'บ้านเดี่ยว', JSON.stringify(s.members ?? []), JSON.stringify(s.removed ?? []), s.no ?? null, s.share ?? null],
    user,
  );
/** Save an opened household again with changes. */
const again = (h: any, over: Partial<Save> = {}) =>
  save({ house: h.house_id, version: h.version, type: h.house_type, members: h.members.map((m: any) => kept(m)), ...over });
const checkNo = (house: string, no: string, has: boolean) => call('public.check_house_no($1, $2, $3)', [house, no, has]);

describe('who may call', () => {
  const calls = [
    `public.save_household('h001', 1, 'บ้านเดี่ยว', '[]', '[]', null, null)`,
    `public.check_house_no('h004', '9', false)`,
    `public.house_types()`,
  ];

  it('gives anon 42501 and an inactive account account_inactive', async () => {
    for (const sql of calls) {
      await expect(call(sql, [], null)).rejects.toMatchObject({ code: '42501' });
      await expect(call(sql, [], INACTIVE)).rejects.toMatchObject({ message: 'account_inactive' });
    }
  });

  it('house_types lists each type once', async () => {
    expect(await call('public.house_types()')).toEqual(['บ้านเดี่ยว', 'ห้องแถว']);
  });

  it('open_household names every house of the household', async () => {
    expect((await open('h002')).shared_house_ids).toEqual(['h002', 'h003']);
    expect((await open('h005')).shared_house_ids).toEqual([]);
  });
});

describe('save_household', () => {
  const stored = () =>
    rows(`select full_name, seq, age, birth_year, age_as_of::text, removed_reason from public.members order by full_name`);

  it('saves edits, keeps age and age_as_of when age_changed is false', async () => {
    const h = await open('h001');
    const out = await again(h, {
      members: [kept(h.members[0], { full_name: ' สมมติ ก แก้ ', chronic_disease: '  ', disability: 'ทางการได้ยิน' }), kept(h.members[1])],
    });
    expect(out.version).toBe(2);
    expect(out.updated_by_name).toBe('อสม. ทดสอบ');
    expect(out.members[0]).toMatchObject({ full_name: 'สมมติ ก แก้', chronic_disease: null, disability: 'ทางการได้ยิน' });
    expect((await stored()).find((m) => m.full_name === 'สมมติ ก แก้')).toMatchObject({ age: 40, age_as_of: AS_OF });
  });

  it('a new age is stored as of today; a birth year clears age', async () => {
    const h = await open('h001');
    await again(h, {
      members: [kept(h.members[0], { age_changed: true, age: 41 }), kept(h.members[1], { age_changed: true, birth_year: 1950, age: 5 })],
    });
    const [a, b] = await stored();
    const [{ today }] = await rows(`select app.today()::text as today`);
    expect(a).toMatchObject({ age: 41, birth_year: null, age_as_of: today });
    expect(b).toMatchObject({ age: null, birth_year: 1950, age_as_of: null });
  });

  it('a removed member is hidden, keeps a reason, and the rest are numbered 1..n', async () => {
    const h = await open('h001');
    const out = await again(h, {
      members: [kept(h.members[1]), added('สมมติ ใหม่')],
      removed: [{ id: h.members[0].id, reason: 'moved' }],
    });
    expect(out.members.map((m: any) => [m.seq, m.full_name])).toEqual([
      [1, 'สมมติ ข'],
      [2, 'สมมติ ใหม่'],
    ]);
    expect((await stored()).find((m) => m.full_name === 'สมมติ ก')!.removed_reason).toBe('moved');
  });

  it('a second save with the old version gives version_conflict and adds nobody', async () => {
    const first: Save = { house: 'h005', members: [added('สมมติ หนึ่ง')] };
    await save(first);
    const before = await count('members');
    await expect(save(first)).rejects.toMatchObject({ message: 'version_conflict' });
    expect(await count('members')).toBe(before);
  });

  it('leaving an active member out gives members_mismatch', async () => {
    const h = await open('h001');
    await expect(again(h, { members: [kept(h.members[0])] })).rejects.toMatchObject({ message: 'members_mismatch' });
    await expect(again(h, { members: [...h.members.map((m: any) => kept(m)), kept(h.members[0])] })).rejects.toMatchObject({
      message: 'members_mismatch',
    });
    const other = await open('h002');
    await expect(again(h, { members: [...h.members, ...other.members].map((m: any) => kept(m)) })).rejects.toMatchObject({
      message: 'members_mismatch',
    });
  });

  it('no error message contains the typed value', async () => {
    const h = await open('h001');
    const bad: [Record<string, unknown>, string][] = [
      [{ full_name: 'ก'.repeat(101) }, 'invalid:name:1'],
      [{ full_name: '  ' }, 'invalid:name:1'],
      [{ sex: 'สมมติ' }, 'invalid:sex:1'],
      [{ age_changed: true, age: 'abc' }, 'invalid:age:1'],
      [{ age_changed: true, age: 131 }, 'invalid:age:1'],
      [{ age_changed: true, age: 1.5 }, 'invalid:age:1'],
      [{ age_changed: true, birth_year: 1800 }, 'invalid:birth_year:1'],
      [{ age_changed: true, birth_year: 3000 }, 'invalid:birth_year:1'],
      [{ chronic_disease: 'x'.repeat(201) }, 'invalid:disease:1'],
      [{ disability: 'x'.repeat(101) }, 'invalid:disability:1'],
      [{ id: 'x' }, 'invalid:members:1'],
      [{ age_changed: 'yes' }, 'invalid:age:1'],
    ];
    for (const [over, message] of bad)
      await expect(again(h, { members: [kept(h.members[0], over), kept(h.members[1])] }), message).rejects.toMatchObject({ message });
    await expect(again(h, { type: 'x'.repeat(51) })).rejects.toMatchObject({ message: 'invalid:house_type:0' });
    await expect(again(h, { removed: [{ id: h.members[0].id, reason: 'สมมติ' }] })).rejects.toMatchObject({ message: 'invalid:reason:1' });
    await expect(save({ house: 'h004', no: 'สมมติ' })).rejects.toMatchObject({ message: 'invalid:house_no:0' });
    await expect(save({ house: 'h005', members: Array.from({ length: 31 }, () => added('สมมติ')) })).rejects.toMatchObject({
      message: 'invalid:members:0',
    });
    expect(await count('change_log')).toBe(0);
  });

  it('turns an unexpected database error into save_failed', async () => {
    await t.db.exec(`alter table public.members add constraint no_one check (full_name <> 'สมมติ ลับ')`);
    await expect(save({ house: 'h005', members: [added('สมมติ ลับ')] })).rejects.toMatchObject({
      message: 'save_failed',
      detail: '23514', // the kind of error only
    });
    expect(await count('households')).toBe(2);
  });

  it('a new household on a number with two map houses links both', async () => {
    const out = await save({ house: 'h007', members: [added('สมมติ ร่วม')] });
    expect(out).toMatchObject({ house_no: '7', version: 1, shared_house_ids: ['h007', 'h008'] });
    expect((await open('h008')).members).toHaveLength(1);
  });

  it('a new household needs a type, and someone or a number', async () => {
    await expect(save({ house: 'h005', type: ' ', members: [added('สมมติ')] })).rejects.toMatchObject({
      message: 'invalid:house_type:0',
    });
    await expect(save({ house: 'h005' })).rejects.toMatchObject({ message: 'nothing_to_save' });
  });

  it('staff cannot change a number that exists', async () => {
    const h = await open('h001');
    await expect(again(h, { no: '50' })).rejects.toMatchObject({ message: 'number_locked' });
    await save({ house: 'h004', no: '50' });
    await expect(again(await open('h004'), { no: '51' })).rejects.toMatchObject({ message: 'number_locked' });
  });

  it('a free number goes on the house and everyone can see it', async () => {
    const out = await save({ house: 'h004', no: ' 99/1 ' });
    expect(out).toMatchObject({ house_no: '99/1', version: 1, members: [] });
    expect(await t.as('anon', null, 'select * from public.house_numbers()')).toEqual([{ house_id: 'h004', house_no: '99/1' }]);
  });

  it('a used number without a choice gives number_taken', async () => {
    expect(await checkNo('h004', '1', true)).toEqual({ used: true, can_share: false });
    expect(await checkNo('h004', '3', true)).toEqual({ used: true, can_share: true });
    expect(await checkNo('h004', '88', true)).toEqual({ used: false, can_share: false });
    await expect(save({ house: 'h004', no: '1', members: [added('สมมติ')] })).rejects.toMatchObject({ message: 'number_taken' });
    await expect(save({ house: 'h004', no: '88', share: true })).rejects.toMatchObject({ message: 'cannot_share' });
  });

  it('separate households keep their own members', async () => {
    const out = await save({ house: 'h004', no: '1', share: false, members: [added('สมมติ แยก')] });
    expect(out).toMatchObject({ house_no: '1', shared_house_ids: ['h004'] });
    expect(out.members).toHaveLength(1);
    expect((await open('h001')).members).toHaveLength(2);
  });

  it('sharing from an empty house opens the other household', async () => {
    const out = await save({ house: 'h004', no: '1', share: true, type: '' });
    expect(out).toMatchObject({ house_no: '1', house_type: 'บ้านเดี่ยว', version: 2, shared_house_ids: ['h001', 'h004'] });
    expect(out.members).toHaveLength(2);
  });

  it('sharing with a number nobody has data for moves those houses here', async () => {
    const out = await save({ house: 'h004', no: '7', share: true, members: [added('สมมติ รวม')] });
    expect(out.shared_house_ids).toEqual(['h004', 'h007', 'h008']);
    expect((await open('h008')).members).toHaveLength(1);
  });

  it('sharing moves a household that has a number but no members into this one', async () => {
    await save({ house: 'h004', no: '50' });
    const out = await save({ house: 'h006', no: '50', share: true, members: [added('สมมติ รวม')] });
    expect(out).toMatchObject({ version: 2, shared_house_ids: ['h004', 'h006'] });
    expect(await rows(`select 1 from public.households where house_no = '50'`)).toHaveLength(1);
  });

  it('sharing is refused when both sides have members', async () => {
    await expect(save({ house: 'h004', no: '1', share: true, members: [added('สมมติ')] })).rejects.toMatchObject({
      message: 'cannot_share',
    });
  });

  it('takes ไม่มี as nothing', async () => {
    const h = await open('h001');
    const out = await again(h, {
      members: [kept(h.members[0], { chronic_disease: ' ไม่มี ', disability: 'ไม่มี' }), kept(h.members[1])],
    });
    expect(out.members[0]).toMatchObject({ chronic_disease: null, disability: null });
  });

  it('does not move a house into a household that got members after the check', async () => {
    // as if the other household's first member was saved between the check and its lock
    await t.db.exec(`create or replace function app.number_use(p_house_id text, p_own uuid, p_no text, p_has_members boolean)
      returns jsonb language sql stable set search_path = '' as $$ select '{"used": true, "can_share": true}'::jsonb $$`);
    await expect(save({ house: 'h004', no: '1', share: true, members: [added('สมมติ')] })).rejects.toMatchObject({
      message: 'cannot_share',
    });
    expect(await count('members')).toBe(3);
  });

  it('locks the houses that already use the number', async () => {
    // a row lock leaves the locking transaction in xmax
    const locked = async () => (await rows(`select id from public.houses where xmax <> '0' order by id`)).map((r) => r.id);
    expect(await locked()).toEqual([]);
    await save({ house: 'h004', no: '2', share: false, members: [added('สมมติ')] });
    expect(await locked()).toEqual(expect.arrayContaining(['h002', 'h003']));
  });

  it('people taken out earlier follow when their house joins another household', async () => {
    const lost = () =>
      rows(`select 1 from public.members m where not exists (select 1 from public.houses h where h.household_id = m.household_id)`);
    // the number's household is emptied, then moves into this one
    const one = await open('h001');
    await again(one, { members: [], removed: one.members.map((m: any) => ({ id: m.id, reason: 'moved' })) });
    const joined = await save({ house: 'h004', no: '1', share: true, members: [added('สมมติ ใหม่')] });
    expect(joined.members.map((m: any) => m.full_name)).toEqual(['สมมติ ใหม่']);
    expect(await lost()).toEqual([]);
    // this house's own household is emptied by the save that joins the other
    const own = await save({ house: 'h006', members: [added('สมมติ ย้าย')] });
    const out = await again(own, { members: [], removed: [{ id: own.members[0].id, reason: 'moved' }], no: '2', share: true });
    expect(out.members.map((m: any) => m.full_name)).toEqual(['สมมติ ค']);
    expect(await lost()).toEqual([]);
  });

  it('keeps and checks the age of a new member whatever age_changed says', async () => {
    const out = await save({ house: 'h005', members: [added('สมมติ', { age_changed: false, age: 45 })] });
    expect(out.members[0].age).toBe(45);
    await expect(save({ house: 'h004', members: [added('สมมติ', { age_changed: false, age: 'abc' })] })).rejects.toMatchObject({
      message: 'invalid:age:1',
    });
  });

  it('refuses a number with a leading zero', async () => {
    for (const no of ['012', '0', '0/0', '12/01']) {
      await expect(save({ house: 'h004', no }), no).rejects.toMatchObject({ message: 'invalid:house_no:0' });
      await expect(checkNo('h004', no, false), no).rejects.toMatchObject({ message: 'invalid:house_no:0' });
    }
    expect((await save({ house: 'h004', no: '100/10' })).house_no).toBe('100/10');
  });

  it('a name of characters nobody can see is no name', async () => {
    for (const full_name of ['\u00a0', '\u200b', ' \u200d\ufeff '])
      await expect(save({ house: 'h005', members: [added(full_name)] })).rejects.toMatchObject({ message: 'invalid:name:1' });
    const out = await save({ house: 'h005', members: [added('\u200bสมมติ ก\u00a0')] });
    expect(out.members[0].full_name).toBe('สมมติ ก');
  });

  it('takes only a house type that is already in the data', async () => {
    await expect(save({ house: 'h005', type: 'สมมติ', members: [added('สมมติ')] })).rejects.toMatchObject({ message: 'invalid:house_type:0' });
    await expect(again(await open('h001'), { type: 'สมมติ' })).rejects.toMatchObject({ message: 'invalid:house_type:0' });
    expect((await again(await open('h001'), { type: 'ห้องแถว' })).house_type).toBe('ห้องแถว');
  });

  it('writes one change_log row with the old and new data', async () => {
    const h = await open('h001');
    await again(h, { members: [kept(h.members[1])], removed: [{ id: h.members[0].id, reason: 'died' }] });
    const [log, more] = await rows(`select * from public.change_log`);
    expect(more).toBeUndefined();
    expect(log).toMatchObject({ user_id: STAFF, household_id: h.household_id, action: 'save' });
    expect(log.old_data.members.map((m: any) => m.full_name)).toEqual(['สมมติ ก', 'สมมติ ข']);
    expect(log.new_data.members).toHaveLength(2);
    expect(log.new_data.house_ids).toEqual(['h001']);
  });
});

describe('purge_logs', () => {
  it('deletes rows older than 3 months and keeps newer ones', async () => {
    await t.db.exec(`
      insert into public.change_log (action, at) values ('save', now() - interval '4 months'), ('save', now() - interval '2 months');
      insert into public.access_log (user_id, house_id, at) values ('${STAFF}', 'h001', now() - interval '4 months'), ('${STAFF}', 'h001', now());
      insert into public.search_log (user_id, kind, query, at) values ('${STAFF}', 'name', 'x', now() - interval '4 months'), ('${STAFF}', 'name', 'x', now());
    `);
    await t.db.exec('select app.purge_logs()');
    for (const table of ['change_log', 'access_log', 'search_log']) expect(await count(table), table).toBe(1);
  });

  it('cannot be called from the web', async () => {
    await expect(call('app.purge_logs()')).rejects.toMatchObject({ code: '42501' });
  });
});
