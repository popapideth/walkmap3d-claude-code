import { beforeAll, describe, expect, it } from 'vitest';
import { ADMIN, INACTIVE, NO_PROFILE, STAFF, testbed, type Grants } from './db-testbed.ts';

const TABLES = ['households', 'houses', 'members', 'profiles', 'change_log', 'access_log', 'search_log'];

/** Invented data: two map houses sharing a number, one house with no data, one number missing from the map. */
const HOUSES = [
  { id: 'h001', house_no: '1' },
  { id: 'h002', house_no: '2' },
  { id: 'h003', house_no: '2' },
  { id: 'h004', house_no: null },
  { id: 'h005', house_no: '3' },
];
const person = (seq: number, name: string, age: number | null, extra: Record<string, unknown> = {}) => ({
  seq,
  full_name: name,
  sex: 'female',
  age,
  chronic_disease: null,
  disability: null,
  ...extra,
});
const HOUSEHOLDS = [
  { house_no: '1', house_type: 'บ้านเดี่ยว', house_ids: ['h001'], members: [person(2, 'สมมติ ข', 70), person(1, 'สมมติ ก', 0)] },
  {
    house_no: '2',
    house_type: 'บ้านเดี่ยว',
    house_ids: ['h002', 'h003'],
    members: [person(1, 'ทดสอบ 100%', 30, { chronic_disease: 'เบาหวาน' }), person(2, 'ทดสอบ_สอง', null)],
  },
  { house_no: '999', house_type: 'ห้องแถว', house_ids: [], members: [person(1, 'จำลอง นอกแผนที่', 15)] },
];
const AS_OF = '2026-11-18';

async function loaded(grants: Grants) {
  const t = await testbed(grants);
  await t.as('service_role', null, 'select public.seed_houses($1::jsonb)', [JSON.stringify(HOUSES)]);
  await t.as('service_role', null, 'select public.import_households($1::jsonb, $2::date)', [JSON.stringify(HOUSEHOLDS), AS_OF]);
  return t;
}

describe.each(['open', 'closed'] as const)('permissions, %s default grants', (grants) => {
  let t: Awaited<ReturnType<typeof testbed>>;
  beforeAll(async () => {
    t = await loaded(grants);
  });

  const callers = [
    ['anon', null],
    ['authenticated', STAFF],
    ['authenticated', ADMIN],
  ] as const;

  it.each(TABLES)('nobody logged in or out can read or write %s', async (table) => {
    for (const [role, user] of callers) {
      for (const sql of [
        `select * from public.${table}`,
        `insert into public.${table} default values`,
        `delete from public.${table}`,
        `truncate public.${table}`,
      ])
        await expect(t.as(role, user, sql), `${role} ${sql}`).rejects.toMatchObject({ code: '42501' });
      const [{ any }] = await t.as<{ any: boolean }>(
        role,
        user,
        `select has_any_column_privilege('public.${table}', 'select, insert, update, references') as any`,
      );
      expect(any).toBe(false);
    }
  });

  it('every table has row level security and no policy', async () => {
    const { rows } = await t.db.query<{ name: string; rls: boolean }>(
      `select relname as name, relrowsecurity as rls from pg_class
       where relnamespace = 'public'::regnamespace and relkind = 'r' order by 1`,
    );
    expect(rows.map((r) => r.name)).toEqual([...TABLES].sort());
    expect(rows.every((r) => r.rls)).toBe(true);
    expect((await t.db.query(`select * from pg_policies`)).rows).toEqual([]);
  });

  const callable = async (role: 'anon' | 'authenticated') =>
    (
      await t.as<{ name: string }>(
        role,
        null,
        `select p.proname as name from pg_proc p join pg_namespace n on n.oid = p.pronamespace
         where n.nspname in ('public', 'app') and has_schema_privilege(n.oid, 'usage')
           and has_function_privilege(p.oid, 'execute') order by 1`,
      )
    ).map((r) => r.name);

  it('without a login only the summary and the added numbers can be called', async () => {
    expect(await callable('anon')).toEqual(['community_summary', 'house_numbers']);
  });

  it('a login adds only the reading functions, the save, and the admin ones (which check the role themselves)', async () => {
    expect(await callable('authenticated')).toEqual([
      'admin_change_number',
      'admin_export',
      'admin_house',
      'admin_restore',
      'admin_split',
      'check_house_no',
      'community_summary',
      'house_numbers',
      'house_types',
      'my_profile',
      'open_household',
      'save_household',
      'search_people',
    ]);
  });

  it('calling a login function without a login gives 42501', async () => {
    for (const sql of ['select public.my_profile()', `select public.open_household('h001')`, `select public.search_people('สม', 'name')`])
      await expect(t.as('anon', null, sql)).rejects.toMatchObject({ code: '42501' });
  });

  it('a function or table added later is closed until granted', async () => {
    await t.db.exec(`create function public.later() returns int language sql as 'select 1';
                     create table public.later_table (x int);`);
    for (const role of ['anon', 'authenticated'] as const) {
      await expect(t.as(role, STAFF, 'select public.later()')).rejects.toMatchObject({ code: '42501' });
      await expect(t.as(role, STAFF, 'select * from public.later_table')).rejects.toMatchObject({ code: '42501' });
    }
    await t.db.exec('drop function public.later(); drop table public.later_table;');
  });

  it.each([
    ['an inactive account', INACTIVE],
    ['an account without a profile', NO_PROFILE],
  ])('%s gets account_inactive', async (_, user) => {
    for (const sql of ['select public.my_profile()', `select public.open_household('h001')`, `select public.search_people('สม', 'name')`])
      await expect(t.as('authenticated', user, sql)).rejects.toMatchObject({ code: 'P0001', message: 'account_inactive' });
  });

  it('the service role can create a profile (needed by db-create-user)', async () => {
    await t.db.exec(`insert into auth.users (id) values ('00000000-0000-0000-0000-000000000009')`);
    await t.as(
      'service_role',
      null,
      `insert into public.profiles (user_id, display_name, role) values ('00000000-0000-0000-0000-000000000009', 'x', 'staff')`,
    );
  });
});

describe('functions', () => {
  let t: Awaited<ReturnType<typeof testbed>>;
  beforeAll(async () => {
    t = await loaded('closed');
    // Removed people stay in the table but must not be seen or counted.
    await t.db.exec(`
      insert into public.members (household_id, seq, full_name, sex, age, age_as_of, removed_at)
      select id, 3, 'สมมติ ถูกนำออก', 'male', 40, '${AS_OF}', now() from public.households where house_no = '1';
    `);
  });

  const call = async <T>(sql: string, params: unknown[] = [], user: string | null = STAFF) =>
    (await t.as<{ r: T }>(user ? 'authenticated' : 'anon', user, `select ${sql} as r`, params))[0].r;
  const open = (id: string) => call<Record<string, any>>('public.open_household($1)', [id]);
  const search = (q: string, kind = 'name') => call<Record<string, any>[]>('public.search_people($1, $2)', [q, kind]);
  const count = async (table: string) => (await t.db.query<{ n: number }>(`select count(*)::int as n from public.${table}`)).rows[0].n;

  it('community_summary counts people in three age groups and unknown', async () => {
    expect(await call('public.community_summary()', [], null)).toEqual({
      total: 5,
      children: 1,
      working: 2,
      elderly: 1,
      unknown_age: 1,
    });
  });

  it('house_numbers gives only the id and the number a volunteer added', async () => {
    expect(await t.as('anon', null, 'select * from public.house_numbers()')).toEqual([]);
    await t.db.exec(`update public.houses set added_no = '99/1' where id = 'h004'`);
    expect(await t.as('anon', null, 'select * from public.house_numbers()')).toEqual([{ house_id: 'h004', house_no: '99/1' }]);
    await t.db.exec(`update public.houses set added_no = null where id = 'h004'`);
  });

  it.each(['สมมติ ชื่อคน', 'บ้าน', '99/', '/1', '99/1/2', ' 99', '๙๙', '', '1100700123456', '0812345678'])(
    'added_no refuses %j',
    async (value) => {
      await expect(t.db.query(`update public.houses set added_no = $1 where id = 'h004'`, [value])).rejects.toMatchObject({
        code: '23514',
      });
    },
  );

  it('my_profile gives own name and role', async () => {
    expect(await call('public.my_profile()', [], ADMIN)).toEqual({ display_name: 'ผู้ดูแล ทดสอบ', role: 'admin' });
  });

  it('open_household gives the contract shape, members by seq, without removed people', async () => {
    const h = await open('h001');
    expect(h).toEqual({
      house_id: 'h001',
      household_id: expect.any(String),
      house_no: '1',
      house_type: 'บ้านเดี่ยว',
      version: 1,
      updated_at: expect.any(String),
      updated_by_name: null,
      shared_house_ids: ['h001'],
      members: [
        {
          id: expect.any(String),
          seq: 1,
          full_name: 'สมมติ ก',
          sex: 'female',
          age: expect.any(Number),
          birth_year: null,
          chronic_disease: null,
          disability: null,
        },
        expect.objectContaining({ seq: 2, full_name: 'สมมติ ข' }),
      ],
    });
  });

  it('age is the birth year when known, otherwise the recorded age plus full years since', async () => {
    await t.db.exec(`
      update public.members set age_as_of = (current_date - interval '3 years 1 day')::date where full_name = 'สมมติ ข';
      update public.members set birth_year = extract(year from current_date)::int - 8 where full_name = 'สมมติ ก';
    `);
    expect((await open('h001')).members.map((m: any) => m.age)).toEqual([8, 73]);
  });

  it('two houses with the same number open the same household', async () => {
    const [a, b] = [await open('h002'), await open('h003')];
    expect(b).toEqual({ ...a, house_id: 'h003' });
    expect(a.shared_house_ids).toEqual(['h002', 'h003']);
  });

  it('a house with no data is empty, not an error', async () => {
    expect(await open('h005')).toEqual({
      house_id: 'h005',
      household_id: null,
      house_no: null,
      house_type: null,
      version: null,
      updated_at: null,
      updated_by_name: null,
      shared_house_ids: [],
      members: [],
    });
  });

  it('an unknown house id gives 22023', async () => {
    await expect(open('h999')).rejects.toMatchObject({ code: '22023' });
  });

  it('open_household writes who opened which house', async () => {
    const before = await count('access_log');
    await open('h001');
    await open('h005');
    expect(await count('access_log')).toBe(before + 2);
    const { rows } = await t.db.query(`select user_id, house_id, household_id is null as empty from public.access_log order by id desc limit 1`);
    expect(rows[0]).toEqual({ user_id: STAFF, house_id: 'h005', empty: true });
  });

  it('search_people finds part of a name in every house of that household', async () => {
    expect(await search('  ทดสอบ ')).toEqual([
      { house_id: 'h002', house_no: '2', matched_names: ['ทดสอบ 100%', 'ทดสอบ_สอง'] },
      { house_id: 'h003', house_no: '2', matched_names: ['ทดสอบ 100%', 'ทดสอบ_สอง'] },
    ]);
  });

  it('search_people finds by disease', async () => {
    expect((await search('หวาน', 'disease')).map((h) => h.house_id)).toEqual(['h002', 'h003']);
  });

  it('search_people treats % _ and backslash as ordinary characters', async () => {
    expect((await search('0%'))[0].matched_names).toEqual(['ทดสอบ 100%']);
    expect((await search('บ_ส'))[0].matched_names).toEqual(['ทดสอบ_สอง']);
    expect(await search('%%')).toEqual([]);
    expect(await search('__')).toEqual([]);
    expect(await search('\\\\')).toEqual([]);
  });

  it('search_people skips removed people and gives an empty list when nothing matches', async () => {
    expect(await search('ถูกนำออก')).toEqual([]);
    expect(await search('ไม่มีคนนี้')).toEqual([]);
  });

  it.each(['', 'ก', ' ก '])('search_people refuses %j as too short', async (q) => {
    await expect(search(q)).rejects.toMatchObject({ code: '22023', message: 'query_too_short' });
  });

  it('search_people accepts 100 characters and refuses 101 without logging it', async () => {
    expect(await search('ก'.repeat(100))).toEqual([]);
    const before = await count('search_log');
    await expect(search('ก'.repeat(101))).rejects.toMatchObject({ code: '22023', message: 'query_too_long' });
    expect(await count('search_log')).toBe(before);
  });

  it('an age cannot be stored without the date it was recorded', async () => {
    await expect(
      t.db.query(`insert into public.members (household_id, seq, full_name, age)
                  select id, 9, 'สมมติ ไม่มีวันที่', 59 from public.households limit 1`),
    ).rejects.toMatchObject({ code: '23514' });
  });

  it('search_people refuses an unknown kind', async () => {
    await expect(search('สมมติ', 'phone')).rejects.toMatchObject({ code: '22023' });
  });

  it('search_people writes the search to the log, also when nothing is found', async () => {
    const before = await count('search_log');
    await search(' ไม่มีคนนี้ ');
    expect(await count('search_log')).toBe(before + 1);
    const { rows } = await t.db.query(`select user_id, kind, query from public.search_log order by id desc limit 1`);
    expect(rows[0]).toEqual({ user_id: STAFF, kind: 'name', query: 'ไม่มีคนนี้' });
  });
});

describe('seeding and importing', () => {
  type T = Awaited<ReturnType<typeof testbed>>;
  const seed = async (t: T, list: unknown) =>
    (await t.as<{ r: unknown }>('service_role', null, 'select public.seed_houses($1::jsonb) as r', [JSON.stringify(list)]))[0].r;
  const load = async (t: T, list: unknown) =>
    (
      await t.as<{ r: unknown }>('service_role', null, 'select public.import_households($1::jsonb, $2::date) as r', [
        JSON.stringify(list),
        AS_OF,
      ])
    )[0].r;
  const links = async (t: T) =>
    (
      await t.db.query(
        `select s.id, h.house_no from public.houses s left join public.households h on h.id = s.household_id order by s.id`,
      )
    ).rows;

  it('import links every house with the number and reports the counts', async () => {
    const t = await testbed();
    await seed(t, HOUSES);
    expect(await load(t, HOUSEHOLDS)).toEqual({ households: 3, members: 5 });
    expect(await links(t)).toEqual([
      { id: 'h001', house_no: '1' },
      { id: 'h002', house_no: '2' },
      { id: 'h003', house_no: '2' },
      { id: 'h004', house_no: null },
      { id: 'h005', house_no: null },
    ]);
  });

  it('import stops when there are households already', async () => {
    const t = await testbed();
    await seed(t, HOUSES);
    await load(t, HOUSEHOLDS);
    await expect(load(t, HOUSEHOLDS)).rejects.toMatchObject({ message: 'households_not_empty' });
  });

  it('import leaves nothing behind when any part fails', async () => {
    const t = await testbed();
    await seed(t, HOUSES);
    const broken = [HOUSEHOLDS[0], { ...HOUSEHOLDS[1], members: [person(1, 'สมมติ', 999)] }];
    await expect(load(t, broken)).rejects.toThrow();
    expect((await t.db.query('select * from public.households')).rows).toEqual([]);
    expect((await t.db.query('select * from public.members')).rows).toEqual([]);
  });

  it('import stops when the houses were not seeded', async () => {
    const t = await testbed();
    await expect(load(t, HOUSEHOLDS)).rejects.toMatchObject({ message: 'houses_not_seeded' });
  });

  it('seeding again adds new houses, links unlinked ones, and never moves a linked one', async () => {
    const t = await testbed();
    await seed(t, HOUSES);
    await load(t, HOUSEHOLDS);
    const renumbered = [{ id: 'h001', house_no: '2' }, ...HOUSES.slice(1), { id: 'h006', house_no: '2' }];
    expect(await seed(t, renumbered)).toEqual({ added: 1, linked: 1 });
    const after = await links(t);
    expect(after[0]).toEqual({ id: 'h001', house_no: '1' });
    expect(after[5]).toEqual({ id: 'h006', house_no: '2' });
    expect(await seed(t, renumbered)).toEqual({ added: 0, linked: 0 });
  });

  it('import stops when a household comes without its list of houses', async () => {
    const t = await testbed();
    await seed(t, HOUSES);
    const { house_ids: _, ...noList } = HOUSEHOLDS[0];
    await expect(load(t, [noList])).rejects.toMatchObject({ message: 'houses_not_seeded' });
  });

  const mapNumbers = async (t: T) => (await t.db.query('select id, map_no from public.houses order by id')).rows;

  it('seeding records the number printed on the map, and follows a corrected map', async () => {
    const t = await testbed();
    await seed(t, HOUSES);
    expect(await mapNumbers(t)).toEqual(HOUSES.map((h) => ({ id: h.id, map_no: h.house_no })));
    await seed(t, [{ id: 'h001', house_no: '8' }]);
    expect((await mapNumbers(t))[0]).toEqual({ id: 'h001', map_no: '8' });
  });

  it('seeding does not link a map house to a household living in a house with another map number', async () => {
    const t = await testbed();
    const list = [
      { id: 'h001', house_no: '99' },
      { id: 'h002', house_no: null },
    ];
    await seed(t, list);
    // As phase 5 will: the numberless house gets a household, and the volunteer types 99.
    await t.db.exec(`
      with home as (insert into public.households (house_no) values ('99') returning id)
      update public.houses set household_id = (select id from home), added_no = '99' where id = 'h002'`);
    expect(await seed(t, list)).toEqual({ added: 0, linked: 0 });
    expect((await links(t))[0]).toEqual({ id: 'h001', house_no: null });
  });

  it('seeding does not choose between two households with the same number', async () => {
    const t = await testbed();
    await t.db.exec(`insert into public.households (house_no) values ('7'), ('7')`);
    expect(await seed(t, [{ id: 'h001', house_no: '7' }])).toEqual({ added: 1, linked: 0 });
  });
});
