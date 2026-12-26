-- แผนที่เดินดิน3D: ตาราง สิทธิ์ และฟังก์ชัน (เฟส 4)
-- วางทั้งไฟล์ใน Supabase > SQL Editor แล้วกด Run ครั้งเดียว กับโปรเจกต์ใหม่
-- ถ้าผิดพลาดตรงไหน จะไม่มีอะไรถูกสร้างเลย
-- ไฟล์นี้ไม่มีข้อมูลจริงและไม่มีรหัสลับ
begin;

-- ---------------------------------------------------------------- ปิดไว้ก่อน
-- ของที่สร้างใหม่ (ตอนนี้และภายหลัง) ไม่เปิดให้ใครเอง ต้อง grant เอง
alter default privileges revoke execute on functions from public;
alter default privileges in schema public revoke execute on functions from anon, authenticated;
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;

-- ---------------------------------------------------------------- ตาราง
create table public.households (
  id uuid primary key default gen_random_uuid(),
  house_no text check (house_no ~ '^[0-9]{1,4}(/[0-9]{1,4})?$'),
  house_type text,
  version integer not null default 1,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null
);

create table public.houses (
  id text primary key check (id ~ '^h[0-9]{3,}$'), -- id เดียวกับใน map.json
  household_id uuid references public.households (id) on delete set null,
  map_no text, -- เลขจาก map.json
  -- เลขที่ทุกคนเห็น จึงรับแค่รูปเลขบ้าน (ไม่เกิน 4 หลัก กันเลขบัตรประชาชนและเบอร์โทร)
  added_no text check (added_no ~ '^[0-9]{1,4}(/[0-9]{1,4})?$')
);

create table public.members (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  seq integer not null check (seq > 0),
  full_name text not null check (full_name <> ''),
  sex text check (sex in ('male', 'female')),
  birth_year integer check (birth_year between 1850 and 2200), -- ค.ศ.
  age integer check (age between 0 and 130),
  age_as_of date,
  chronic_disease text,
  disability text,
  removed_at timestamptz,
  removed_reason text,
  check (age is null or age_as_of is not null) -- ไม่มีวันบันทึก อายุจะค้างตลอด
);
create index members_household on public.members (household_id);
create index houses_household on public.houses (household_id);

create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null,
  role text not null check (role in ('admin', 'staff')),
  active boolean not null default true
);

-- ตารางบันทึกไม่ผูก foreign key เพื่อให้บันทึกอยู่ต่อแม้บัญชีหรือครัวเรือนถูกลบ
create table public.change_log (
  id bigint generated always as identity primary key,
  user_id uuid,
  household_id uuid,
  action text not null,
  old_data jsonb,
  new_data jsonb,
  at timestamptz not null default now()
);

create table public.access_log (
  id bigint generated always as identity primary key,
  user_id uuid not null,
  household_id uuid,
  house_id text not null, -- บ้านที่เปิด (บ้านที่ยังไม่มีข้อมูลจะไม่มี household_id)
  at timestamptz not null default now()
);

create table public.search_log (
  id bigint generated always as identity primary key,
  user_id uuid not null,
  kind text not null,
  query text not null,
  at timestamptz not null default now()
);

-- RLS เปิดทุกตารางและไม่มี policy = อ่านเขียนตรงๆ ไม่ได้เลย
alter table public.households enable row level security;
alter table public.houses enable row level security;
alter table public.members enable row level security;
alter table public.profiles enable row level security;
alter table public.change_log enable row level security;
alter table public.access_log enable row level security;
alter table public.search_log enable row level security;

revoke all on public.households, public.houses, public.members, public.profiles,
  public.change_log, public.access_log, public.search_log from public, anon, authenticated;
-- secret key (สคริปต์ของผู้ดูแล) เท่านั้น
grant select, insert, update, delete on public.households, public.houses, public.members, public.profiles,
  public.change_log, public.access_log, public.search_log to service_role;

-- ---------------------------------------------------------------- ตัวช่วยภายใน (หน้าเว็บเรียกไม่ได้)
create schema app;

create function app.today() returns date
language sql stable set search_path = '' as
$$ select (now() at time zone 'Asia/Bangkok')::date $$;

-- มีปีเกิดใช้ปีเกิด ไม่มีใช้อายุที่บันทึก บวกจำนวนปีเต็มตั้งแต่วันบันทึก
create function app.current_age(birth_year integer, age integer, age_as_of date) returns integer
language sql stable set search_path = '' as
$$
  select case
    when birth_year is not null then greatest(extract(year from app.today())::integer - birth_year, 0)
    when age is not null then age + greatest(coalesce(extract(year from pg_catalog.age(app.today(), age_as_of))::integer, 0), 0)
  end
$$;

-- คืน id ผู้ใช้ ถ้าล็อกอินและบัญชียังใช้งานได้
create function app.require_active() returns uuid
language plpgsql stable set search_path = '' as
$$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'not_logged_in' using errcode = '42501';
  end if;
  if not exists (select 1 from public.profiles p where p.user_id = uid and p.active) then
    raise exception 'account_inactive';
  end if;
  return uid;
end
$$;

-- ---------------------------------------------------------------- ฟังก์ชันที่หน้าเว็บเรียก
create function public.community_summary() returns jsonb
language sql stable security definer set search_path = '' as
$$
  select jsonb_build_object(
    'total', count(*),
    'children', count(*) filter (where a <= 14),
    'working', count(*) filter (where a between 15 and 59),
    'elderly', count(*) filter (where a >= 60),
    'unknown_age', count(*) filter (where a is null))
  from (
    select app.current_age(m.birth_year, m.age, m.age_as_of) as a
    from public.members m
    where m.removed_at is null
  ) people
$$;

create function public.house_numbers() returns table (house_id text, house_no text)
language sql stable security definer set search_path = '' as
$$ select h.id, h.added_no from public.houses h where h.added_no is not null order by h.id $$;

create function public.my_profile() returns jsonb
language plpgsql stable security definer set search_path = '' as
$$
declare
  uid uuid := app.require_active();
begin
  return (select jsonb_build_object('display_name', p.display_name, 'role', p.role)
          from public.profiles p where p.user_id = uid);
end
$$;

create function public.open_household(p_house_id text) returns jsonb
language plpgsql security definer set search_path = '' as
$$
declare
  uid uuid := app.require_active();
  house public.houses;
  home public.households;
begin
  select * into house from public.houses h where h.id = p_house_id;
  if not found then
    raise exception 'house_not_found' using errcode = '22023';
  end if;
  select * into home from public.households h where h.id = house.household_id;

  insert into public.access_log (user_id, household_id, house_id) values (uid, home.id, house.id);

  return jsonb_build_object(
    'house_id', house.id,
    'household_id', home.id,
    'house_no', coalesce(home.house_no, house.added_no),
    'house_type', home.house_type,
    'version', home.version,
    'updated_at', home.updated_at,
    'updated_by_name', (select p.display_name from public.profiles p where p.user_id = home.updated_by),
    'members', coalesce((
      select jsonb_agg(jsonb_build_object(
          'id', m.id,
          'seq', m.seq,
          'full_name', m.full_name,
          'sex', m.sex,
          'age', app.current_age(m.birth_year, m.age, m.age_as_of),
          'birth_year', m.birth_year,
          'chronic_disease', m.chronic_disease,
          'disability', m.disability)
        order by m.seq, m.id)
      from public.members m
      where m.household_id = home.id and m.removed_at is null), '[]'::jsonb));
end
$$;

create function public.search_people(p_q text, p_kind text) returns jsonb
language plpgsql security definer set search_path = '' as
$$
declare
  uid uuid := app.require_active();
  q text := btrim(coalesce(p_q, ''), E' \t\r\n');
  pattern text;
begin
  if p_kind is null or p_kind not in ('name', 'disease') then
    raise exception 'bad_kind' using errcode = '22023';
  end if;
  if char_length(q) < 2 then
    raise exception 'query_too_short' using errcode = '22023';
  end if;
  if char_length(q) > 100 then
    raise exception 'query_too_long' using errcode = '22023';
  end if;
  -- % _ และ \ เป็นตัวอักษรธรรมดา
  pattern := '%' || replace(replace(replace(q, '\', '\\'), '%', '\%'), '_', '\_') || '%';

  insert into public.search_log (user_id, kind, query) values (uid, p_kind, q);

  return coalesce((
    select jsonb_agg(jsonb_build_object('house_id', hit.house_id, 'house_no', hit.house_no, 'matched_names', hit.names)
                     order by hit.house_id)
    from (
      select h.id as house_id, coalesce(hh.house_no, h.added_no) as house_no,
             jsonb_agg(m.full_name order by m.seq, m.id) as names
      from public.members m
      join public.households hh on hh.id = m.household_id
      join public.houses h on h.household_id = hh.id
      where m.removed_at is null
        and (case p_kind when 'name' then m.full_name else m.chronic_disease end) ilike pattern
      group by h.id, hh.house_no
    ) hit), '[]'::jsonb);
end
$$;

-- ---------------------------------------------------------------- ฟังก์ชันของสคริปต์ผู้ดูแล (secret key เท่านั้น)
-- p_houses: [{"id": "h001", "house_no": "1" หรือ null}]  รันซ้ำได้ ไม่ลบของเดิม ไม่ย้ายบ้านที่ผูกแล้ว
create function public.seed_houses(p_houses jsonb) returns jsonb
language plpgsql security definer set search_path = '' as
$$
declare
  added integer;
  linked integer;
begin
  insert into public.houses (id)
  select x.id from jsonb_to_recordset(p_houses) as x(id text, house_no text)
  on conflict (id) do nothing;
  get diagnostics added = row_count;

  update public.houses h
  set map_no = x.house_no
  from jsonb_to_recordset(p_houses) as x(id text, house_no text)
  where h.id = x.id;

  update public.houses h
  set household_id = match.household_id
  from jsonb_to_recordset(p_houses) as x(id text, house_no text)
  join (
    -- เลขที่มีครัวเรือนเดียวเท่านั้น ถ้ามีสองครัวเรือนเลขซ้ำกัน ไม่เดา
    select hh.house_no, (array_agg(hh.id))[1] as household_id
    from public.households hh
    where hh.house_no is not null
    group by hh.house_no
    having count(*) = 1
  ) match on match.house_no = x.house_no
  where h.id = x.id and h.household_id is null
    -- ครัวเรือนที่อยู่กับบ้านเลขอื่นในแผนที่แล้ว (เช่น บ้านไม่มีเลขที่ อสม. ใส่เลขให้) ไม่ผูกเพิ่ม
    and not exists (
      select 1 from public.houses other
      where other.household_id = match.household_id
        and other.map_no is distinct from h.map_no
    );
  get diagnostics linked = row_count;

  return jsonb_build_object('added', added, 'linked', linked);
end
$$;

-- p_households: [{"house_no", "house_type", "house_ids": [...], "members": [{seq, full_name, sex, age,
--   chronic_disease, disability}]}]  ทั้งหมดอยู่ใน transaction เดียว ผิดตรงไหนยกเลิกทั้งหมด
create function public.import_households(p_households jsonb, p_age_as_of date) returns jsonb
language plpgsql security definer set search_path = '' as
$$
declare
  item jsonb;
  home_id uuid;
  wanted integer;
  linked integer;
  n integer;
  households_added integer := 0;
  members_added integer := 0;
begin
  lock table public.households in exclusive mode; -- กันนำเข้าสองรอบพร้อมกัน
  if exists (select 1 from public.households) then
    raise exception 'households_not_empty';
  end if;

  for item in select value from jsonb_array_elements(p_households) loop
    insert into public.households (house_no, house_type)
    values (item ->> 'house_no', item ->> 'house_type')
    returning id into home_id;
    households_added := households_added + 1;

    wanted := jsonb_array_length(item -> 'house_ids');
    update public.houses set household_id = home_id
    where id in (select jsonb_array_elements_text(item -> 'house_ids')) and household_id is null;
    get diagnostics linked = row_count;
    if linked is distinct from wanted then
      raise exception 'houses_not_seeded';
    end if;

    insert into public.members (household_id, seq, full_name, sex, age, age_as_of, chronic_disease, disability)
    select home_id, x.seq, x.full_name, x.sex, x.age, p_age_as_of, x.chronic_disease, x.disability
    from jsonb_to_recordset(item -> 'members')
      as x(seq integer, full_name text, sex text, age integer, chronic_disease text, disability text);
    get diagnostics n = row_count;
    members_added := members_added + n;
  end loop;

  return jsonb_build_object('households', households_added, 'members', members_added);
end
$$;

-- ---------------------------------------------------------------- ใครเรียกอะไรได้
revoke execute on function
  public.community_summary(), public.house_numbers(), public.my_profile(), public.open_household(text),
  public.search_people(text, text), public.seed_houses(jsonb), public.import_households(jsonb, date)
  from public, anon, authenticated;
revoke all on schema app from public;

grant execute on function public.community_summary(), public.house_numbers() to anon, authenticated;
grant execute on function public.my_profile(), public.open_household(text), public.search_people(text, text) to authenticated;
grant execute on function public.seed_houses(jsonb), public.import_households(jsonb, date) to service_role;

commit;

-- ให้ Data API รู้จักฟังก์ชันใหม่ทันที
notify pgrst, 'reload schema';
