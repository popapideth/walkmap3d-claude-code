/** The admin's functions, against a throwaway Postgres. Every name is made up. */
import { beforeEach, describe, expect, it } from 'vitest';
import { ADMIN, INACTIVE, STAFF, testbed } from './db-testbed.ts';

/** h001 has data, h002/h003 share a map number, h004/h006 have no number. */
const HOUSES = [
  { id: 'h001', house_no: '1' },
  { id: 'h002', house_no: '2' },
  { id: 'h003', house_no: '2' },
  { id: 'h004', house_no: null },
  { id: 'h006', house_no: null },
];
const person = (seq: number, name: string, age: number) => ({
  seq, full_name: name, sex: 'female', age, chronic_disease: null, disability: null,
});
const HOUSEHOLDS = [
  { house_no: '1', house_type: 'บ้านเดี่ยว', house_ids: ['h001'], members: [person(1, 'สมมติ ก', 40), person(2, 'สมมติ ข', 70)] },
  { house_no: '2', house_type: 'ห้องแถว', house_ids: ['h002', 'h003'], members: [person(1, 'สมมติ ค', 30)] },
];

type T = Awaited<ReturnType<typeof testbed>>;
let t: T;

async function start(grants: 'open' | 'closed' = 'closed') {
  t = await testbed(grants);
  await t.as('service_role', null, 'select public.seed_houses($1::jsonb)', [JSON.stringify(HOUSES)]);
  await t.as('service_role', null, 'select public.import_households($1::jsonb, $2::date)', [JSON.stringify(HOUSEHOLDS), '2026-11-18']);
}
beforeEach(() => start());

const call = async <R = any>(sql: string, params: unknown[] = [], user: string | null = ADMIN) =>
  (await t.as<{ r: R }>(user ? 'authenticated' : 'anon', user, `select ${sql} as r`, params))[0].r;
const rows = async (sql: string) => (await t.db.query<any>(sql)).rows;
const open = (id: string) => call('public.open_household($1)', [id], STAFF);
const view = (id: string) => call('public.admin_house($1)', [id]);

const kept = (m: any, over: Record<string, unknown> = {}) => ({
  id: m.id, full_name: m.full_name, sex: m.sex, age_changed: false, age: null, birth_year: null,
  chronic_disease: m.chronic_disease, disability: m.disability, ...over,
});
const added = (name: string) => ({
  id: null, full_name: name, sex: 'male', age_changed: true, age: 20, birth_year: null, chronic_disease: null, disability: null,
});
/** A save by a volunteer, as round one makes them. */
const save = (h: any, o: { members?: unknown[]; removed?: unknown[]; no?: string; share?: boolean; type?: string } = {}) =>
  call(
    'public.save_household($1, $2, $3, $4::jsonb, $5::jsonb, $6, $7)',
    [h.house_id, h.version, o.type ?? h.house_type ?? 'บ้านเดี่ยว', JSON.stringify(o.members ?? h.members.map((m: any) => kept(m))),
      JSON.stringify(o.removed ?? []), o.no ?? null, o.share ?? null],
    STAFF,
  );
const takeOut = (h: any, i: number) =>
  save(h, { members: h.members.filter((_: any, n: number) => n !== i).map((m: any) => kept(m)), removed: [{ id: h.members[i].id, reason: 'moved' }] });

const restore = (h: any, member: string) => call('public.admin_restore($1, $2, $3)', [h.house_id, h.version, member]);
const renumber = (h: any, no: string | null, confirm = false) =>
  call('public.admin_change_number($1, $2, $3, $4)', [h.house_id, h.version, no, confirm]);
const split = (h: any, leaving: string, ids: string[]) =>
  call('public.admin_split($1, $2, $3, $4::jsonb)', [h.house_id, h.version, leaving, JSON.stringify(ids)]);
const names = (h: any) => h.members.map((m: any) => m.full_name);
const logged = async (action: string) => rows(`select * from public.change_log where action = '${action}'`);

/** h004, with no number, is given a number of its own, with one person. */
const numbered = async (no = '50') => save(await open('h004'), { members: [added('สมมติ ง')], no });
/** h004 joined into the household of h001 from the page: h004 comes with no members. */
const joined = async () => save(await open('h004'), { members: [], no: '1', share: true });

/** h006 joined into the household of h002, to have something to split. */
const joined_other = async () => save(await open('h006'), { members: [], no: '2', share: true });

describe('who may call', () => {
  const calls = [
    `public.admin_house('h001')`,
    `public.admin_restore('h001', 1, gen_random_uuid())`,
    `public.admin_change_number('h004', null, '9', false)`,
    `public.admin_split('h001', 1, 'h004', '[]')`,
    `public.admin_export()`,
  ];

  it.each(['open', 'closed'] as const)('only an active admin (%s grants)', async (grants) => {
    await start(grants);
    for (const sql of calls) {
      await expect(call(sql, [], null)).rejects.toMatchObject({ code: '42501' });
      await expect(call(sql, [], STAFF)).rejects.toMatchObject({ message: 'not_admin', code: '42501' });
      await expect(call(sql, [], INACTIVE)).rejects.toMatchObject({ message: 'account_inactive' });
    }
  });
});

describe('restore', () => {
  it('lists who was taken out, with the reason, and puts them back last', async () => {
    const h = await takeOut(await open('h001'), 0);
    expect((await view('h001')).removed).toMatchObject([{ full_name: 'สมมติ ก', reason: 'moved' }]);
    const out = await restore(h, (await view('h001')).removed[0].id);
    expect(names(out)).toEqual(['สมมติ ข', 'สมมติ ก']);
    expect(out.members.map((m: any) => m.seq)).toEqual([1, 2]);
    expect(out.version).toBe(h.version + 1);
    expect((await view('h001')).removed).toEqual([]);
    expect(await logged('restore')).toHaveLength(1);
  });

  it('refuses an old version, a stranger, and a 31st member', async () => {
    const first = await open('h001');
    const h = await takeOut(first, 0);
    const id = (await view('h001')).removed[0].id;
    await expect(restore(first, id)).rejects.toMatchObject({ message: 'version_conflict' });
    await expect(restore(h, (await open('h002')).members[0].id)).rejects.toMatchObject({ message: 'members_mismatch' });
    const full = await save(h, { members: [...h.members.map((m: any) => kept(m)), ...Array.from({ length: 29 }, (_, i) => added(`สมมติ ${i}`))] });
    await expect(restore(full, id)).rejects.toMatchObject({ message: 'too_many_members' });
  });
});

describe('reading the taken out', () => {
  it('is logged when names are shown, and only then', async () => {
    const log = () => rows(`select user_id, house_id from public.access_log where user_id = '${ADMIN}'`);
    await view('h001');
    expect(await log()).toEqual([]);
    await takeOut(await open('h001'), 0);
    await view('h001');
    expect(await log()).toEqual([{ user_id: ADMIN, house_id: 'h001' }]);
  });
});

describe('unexpected errors', () => {
  it('reach the page as save_failed with the kind only', async () => {
    const h = await takeOut(await open('h001'), 0);
    const id = (await view('h001')).removed[0].id;
    const own = await numbered();
    await t.db.exec(`alter table public.change_log add constraint no_more check (false) not valid`);
    const failed = { message: 'save_failed', detail: '23514' };
    await expect(restore(h, id)).rejects.toMatchObject(failed);
    await expect(renumber(own, '51')).rejects.toMatchObject(failed);
    await t.db.exec(`alter table public.change_log drop constraint no_more`);
    const o = await joined_other();
    await t.db.exec(`alter table public.change_log add constraint no_more check (false) not valid`);
    await expect(split(o, 'h006', [])).rejects.toMatchObject(failed);
  });
});

describe('change a number', () => {
  it('changes only a number that was added', async () => {
    const h = await numbered();
    expect((await view('h004')).added_no).toBe('50');
    const out = await renumber(h, '51');
    expect(out.house_no).toBe('51');
    expect(await rows(`select added_no from public.houses where id = 'h004'`)).toEqual([{ added_no: '51' }]);
    expect(await logged('change_number')).toHaveLength(1);
    await expect(renumber(await open('h001'), '9')).rejects.toMatchObject({ message: 'number_fixed' });
  });

  it('asks before taking a used number, and keeps the households apart', async () => {
    const h = await numbered();
    await expect(renumber(h, '1')).rejects.toMatchObject({ message: 'number_taken' });
    const out = await renumber(h, '1', true);
    expect(out.house_no).toBe('1');
    expect(out.household_id).not.toBe((await open('h001')).household_id);
  });

  it('removes a number, and refuses a bad or unchanged one', async () => {
    const h = await numbered();
    await expect(renumber(h, '012')).rejects.toMatchObject({ message: 'invalid:house_no:0' });
    await expect(renumber(h, '50')).rejects.toMatchObject({ message: 'nothing_to_save' });
    expect((await renumber(h, null)).house_no).toBeNull();
    expect(await rows('select * from public.house_numbers()')).toEqual([]);
  });

  it('leaves a number alone once the map has one for the house', async () => {
    const h = await numbered();
    await t.as('service_role', null, 'select public.seed_houses($1::jsonb)', [JSON.stringify([{ id: 'h004', house_no: '77' }])]);
    expect((await view('h004')).added_no).toBeNull(); // the page shows no button
    for (const no of ['60', null]) await expect(renumber(h, no)).rejects.toMatchObject({ message: 'number_fixed' });
    expect(await rows(`select added_no from public.houses where id = 'h004'`)).toEqual([{ added_no: '50' }]);
  });

  it('says to split a joined house first', async () => {
    await joined();
    await expect(renumber(await open('h004'), '60')).rejects.toMatchObject({ message: 'split_first' });
  });
});

describe('split', () => {
  it('moves the ticked members to a household of the same type', async () => {
    await joined();
    const h = await takeOut(await open('h001'), 0);
    expect((await view('h001')).split_houses).toEqual([{ house_id: 'h004', house_no: '1' }]);
    const stay = await split(h, 'h004', [h.members[0].id]);
    expect(names(stay)).toEqual([]);
    const gone = await open('h004');
    expect(names(gone)).toEqual(['สมมติ ข']);
    expect([gone.house_no, gone.house_type, gone.version]).toEqual(['1', 'บ้านเดี่ยว', h.version + 1]);
    expect(gone.household_id).not.toBe(stay.household_id);
    expect(stay.version).toBe(h.version + 1);
    expect(stay.shared_house_ids).toEqual(['h001']);
    expect((await view('h001')).removed).toHaveLength(1); // stays where they were
    expect(await logged('split')).toHaveLength(1);
  });

  it('a screen left open before the split cannot save over the new household', async () => {
    await joined();
    const stale = await open('h004');
    await split(stale, 'h004', stale.members.map((m: any) => m.id));
    const first = await open('h004');
    await save(first, { members: first.members.map((m: any, i: number) => kept(m, i ? {} : { full_name: 'สมมติ แก้แล้ว' })) });
    await expect(save(stale)).rejects.toMatchObject({ message: 'version_conflict' });
    expect(names(await open('h004'))).toContain('สมมติ แก้แล้ว');
  });

  it('a house split out empty keeps its number when data is added later', async () => {
    await joined();
    await split(await open('h001'), 'h004', []);
    await save(await open('h004'), { members: [added('สมมติ ใหม่')] });
    expect(await rows(`select hh.house_no from public.houses h join public.households hh on hh.id = h.household_id where h.id = 'h004'`))
      .toEqual([{ house_no: '1' }]);
  });

  it('with nobody ticked the house is left with no data', async () => {
    await joined();
    await split(await open('h001'), 'h004', []);
    const gone = await open('h004');
    expect([gone.household_id, gone.house_no]).toEqual([null, '1']);
  });

  it('refuses a house the map numbers, houses that share a map number, and strangers', async () => {
    await joined();
    const h = await open('h001');
    await expect(split(h, 'h001', [])).rejects.toMatchObject({ message: 'not_shared' });
    await expect(split(h, 'h006', [])).rejects.toMatchObject({ message: 'not_shared' });
    await expect(split(await open('h002'), 'h003', [])).rejects.toMatchObject({ message: 'not_shared' });
    expect((await view('h002')).split_houses).toEqual([]);
    await expect(split(h, 'h004', [(await open('h002')).members[0].id])).rejects.toMatchObject({ message: 'members_mismatch' });
  });
});

describe('export', () => {
  it('takes the number from the house when the household has none', async () => {
    await t.db.exec(`update public.households set house_no = null where house_no = '2'`);
    const out = await call<any[]>('public.admin_export()');
    expect(out.map((r) => r.house_no)).toEqual(['1', '1', '2']);
  });

  it('gives the people who are still there, with their age today, and logs it', async () => {
    await takeOut(await open('h001'), 0);
    const out = await call<any[]>('public.admin_export()');
    expect(out.map((r) => [r.house_no, r.house_type, r.seq, r.full_name])).toEqual([
      ['1', 'บ้านเดี่ยว', 1, 'สมมติ ข'],
      ['2', 'ห้องแถว', 1, 'สมมติ ค'],
    ]);
    expect(out[0]).toMatchObject({ sex: 'female', age: (await open('h001')).members[0].age, chronic_disease: null, disability: null });
    expect(await logged('export')).toHaveLength(1);
  });
});

describe('change a number of a house with no data', () => {
  it('works after it was split out empty', async () => {
    await joined();
    await split(await open('h001'), 'h004', []);
    const out = await renumber(await open('h004'), '60');
    expect([out.household_id, out.house_no]).toEqual([null, '60']);
  });
});
