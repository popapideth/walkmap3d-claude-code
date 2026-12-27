-- แผนที่เดินดิน3D: เพิ่มและแก้ข้อมูลครัวเรือน (เฟส 5)
-- วางทั้งไฟล์ใน Supabase > SQL Editor แล้วกด Run กับโปรเจกต์ที่รัน schema.sql แล้ว
-- สำรองข้อมูลก่อน (npm run db:backup) ถ้าผิดพลาดตรงไหน จะไม่มีอะไรเปลี่ยนเลย
-- ไฟล์นี้ไม่มีข้อมูลจริงและไม่มีรหัสลับ
begin;

-- ---------------------------------------------------------------- ตัวช่วยภายใน (หน้าเว็บเรียกไม่ได้)
-- ข้อมูลครัวเรือนของบ้านหลังหนึ่ง รูปเดียวกันทั้งตอนเปิดและหลังบันทึก
create or replace function app.household_json(p_house_id text) returns jsonb
language sql stable set search_path = '' as
$$
  select jsonb_build_object(
    'house_id', h.id,
    'household_id', home.id,
    'house_no', coalesce(home.house_no, h.added_no),
    'house_type', home.house_type,
    'version', home.version,
    'updated_at', home.updated_at,
    'updated_by_name', (select p.display_name from public.profiles p where p.user_id = home.updated_by),
    'shared_house_ids', coalesce((
      select jsonb_agg(x.id order by x.id) from public.houses x where x.household_id = home.id), '[]'::jsonb),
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
      where m.household_id = home.id and m.removed_at is null), '[]'::jsonb))
  from public.houses h
  left join public.households home on home.id = h.household_id
  where h.id = p_house_id
$$;

-- สำเนาของครัวเรือนสำหรับประวัติ รวมคนที่ถูกนำออกแล้ว
create or replace function app.household_snapshot(p_id uuid) returns jsonb
language sql stable set search_path = '' as
$$
  select jsonb_build_object(
    'household', (select to_jsonb(hh) from public.households hh where hh.id = p_id),
    'members', coalesce((select jsonb_agg(to_jsonb(m) order by m.seq, m.id) from public.members m where m.household_id = p_id), '[]'::jsonb),
    'house_ids', coalesce((select jsonb_agg(h.id order by h.id) from public.houses h where h.household_id = p_id), '[]'::jsonb))
$$;

-- ครัวเรือนอื่นที่ใช้เลขนี้อยู่
create or replace function app.other_households(p_house_id text, p_own uuid, p_no text) returns uuid[]
language sql stable set search_path = '' as
$$
  select coalesce(array_agg(x.id), '{}') from (
    select h.household_id as id from public.houses h
    where h.id <> p_house_id and (h.map_no = p_no or h.added_no = p_no) and h.household_id is not null
    union
    select hh.id from public.households hh where hh.house_no = p_no
  ) x
  where p_own is null or x.id <> p_own
$$;

-- เลขนี้มีคนใช้ไหม และรวมเป็นครัวเรือนเดียวได้ไหม (ได้เมื่อฝั่งใดฝั่งหนึ่งไม่มีสมาชิก)
create or replace function app.number_use(p_house_id text, p_own uuid, p_no text, p_has_members boolean) returns jsonb
language plpgsql stable set search_path = '' as
$$
declare
  others uuid[] := app.other_households(p_house_id, p_own, p_no);
  used boolean;
begin
  used := cardinality(others) > 0 or exists (
    select 1 from public.houses h
    where h.id <> p_house_id and (h.map_no = p_no or h.added_no = p_no)
      and (p_own is null or h.household_id is distinct from p_own));
  return jsonb_build_object(
    'used', used,
    'can_share', used and cardinality(others) <= 1 and (
      not coalesce(p_has_members, true)
      or not exists (select 1 from public.members m where m.household_id = any(others) and m.removed_at is null)));
end
$$;

create or replace function app.purge_logs() returns void
language sql security definer set search_path = '' as
$$
  delete from public.change_log where at < now() - interval '3 months';
  delete from public.access_log where at < now() - interval '3 months';
  delete from public.search_log where at < now() - interval '3 months';
$$;

-- ---------------------------------------------------------------- ฟังก์ชันที่หน้าเว็บเรียก
create or replace function public.open_household(p_house_id text) returns jsonb
language plpgsql security definer set search_path = '' as
$$
declare
  uid uuid := app.require_active();
  house public.houses;
begin
  select * into house from public.houses h where h.id = p_house_id;
  if not found then
    raise exception 'house_not_found' using errcode = '22023';
  end if;
  insert into public.access_log (user_id, household_id, house_id) values (uid, house.household_id, house.id);
  return app.household_json(house.id);
end
$$;

create or replace function public.house_types() returns jsonb
language plpgsql stable security definer set search_path = '' as
$$
declare
  uid uuid := app.require_active();
begin
  return coalesce((
    select jsonb_agg(t.house_type order by t.house_type)
    from (select distinct hh.house_type from public.households hh where hh.house_type is not null) t), '[]'::jsonb);
end
$$;

create or replace function public.check_house_no(p_house_id text, p_no text, p_has_members boolean) returns jsonb
language plpgsql stable security definer set search_path = '' as
$$
declare
  uid uuid := app.require_active();
  house public.houses;
  no text := btrim(coalesce(p_no, ''), E' \t\r\n\u00a0\u200b\u200c\u200d\u200e\u200f\u2060\ufeff');
begin
  select * into house from public.houses h where h.id = p_house_id;
  if not found then
    raise exception 'house_not_found' using errcode = '22023';
  end if;
  if no !~ '^[1-9][0-9]{0,3}(/[1-9][0-9]{0,3})?$' then
    raise exception 'invalid:house_no:0' using errcode = '22023';
  end if;
  return app.number_use(house.id, house.household_id, no, p_has_members);
end
$$;

-- บันทึกทั้งครัวเรือนในครั้งเดียว ข้อความผิดพลาดบอกแค่รหัสช่องและลำดับคน ห้ามมีค่าที่กรอก
create or replace function public.save_household(
  p_house_id text, p_version integer, p_house_type text, p_members jsonb, p_removed jsonb, p_new_no text, p_share boolean
) returns jsonb
language plpgsql security definer set search_path = '' as
$$
declare
  uid uuid := app.require_active();
  blank constant text := E' \t\r\n\u00a0\u200b\u200c\u200d\u200e\u200f\u2060\ufeff'; -- รวมช่องว่างที่มองไม่เห็น
  uuid_form constant text := '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$';
  this_year integer := extract(year from app.today())::integer;
  house public.houses;
  home public.households;
  target public.households;
  item jsonb;
  n integer := 0;
  v_map text;
  v_type text := btrim(coalesce(p_house_type, ''), E' \t\r\n'); -- ต้องตรงกับค่าที่เก็บไว้ จึงไม่ตัดมากกว่านี้
  v_no text := nullif(btrim(coalesce(p_new_no, ''), blank), '');
  v_name text;
  v_disease text;
  v_disability text;
  v_age integer;
  v_birth integer;
  v_changed boolean;
  v_id uuid;
  wanted uuid[];
  active_ids uuid[];
  others uuid[] := '{}';
  usage jsonb;
  share boolean := false;
  join_other boolean := false;
  created boolean := false;
  old_data jsonb;
  extra jsonb;
  highest integer;
begin
  -- ตรวจทุกค่าก่อนแปลงชนิด
  if char_length(v_type) > 50 then
    raise exception 'invalid:house_type:0' using errcode = '22023';
  end if;
  if v_no !~ '^[1-9][0-9]{0,3}(/[1-9][0-9]{0,3})?$' then
    raise exception 'invalid:house_no:0' using errcode = '22023';
  end if;
  if jsonb_typeof(p_members) is distinct from 'array' or jsonb_typeof(p_removed) is distinct from 'array' then
    raise exception 'invalid:members:0' using errcode = '22023';
  end if;
  if jsonb_array_length(p_members) > 30 then
    raise exception 'invalid:members:0' using errcode = '22023';
  end if;
  for item in select value from jsonb_array_elements(p_members) loop
    n := n + 1;
    if jsonb_typeof(item) is distinct from 'object'
       or coalesce(jsonb_typeof(item -> 'id'), 'null') not in ('null', 'string')
       or (item ->> 'id') !~ uuid_form then
      raise exception 'invalid:members:%', n using errcode = '22023';
    end if;
    if jsonb_typeof(item -> 'full_name') is distinct from 'string'
       or char_length(btrim(item ->> 'full_name', blank)) not between 1 and 100 then
      raise exception 'invalid:name:%', n using errcode = '22023';
    end if;
    if coalesce(item ->> 'sex', '') not in ('male', 'female') then
      raise exception 'invalid:sex:%', n using errcode = '22023';
    end if;
    if jsonb_typeof(item -> 'age_changed') is distinct from 'boolean' then
      raise exception 'invalid:age:%', n using errcode = '22023';
    end if;
    if (item ->> 'age_changed')::boolean or item ->> 'id' is null then
      if coalesce(jsonb_typeof(item -> 'birth_year'), 'null') <> 'null' then
        if jsonb_typeof(item -> 'birth_year') <> 'number' or (item ->> 'birth_year') !~ '^[0-9]{4}$' then
          raise exception 'invalid:birth_year:%', n using errcode = '22023';
        end if;
        if (item ->> 'birth_year')::integer not between this_year - 130 and this_year then
          raise exception 'invalid:birth_year:%', n using errcode = '22023';
        end if;
      elsif coalesce(jsonb_typeof(item -> 'age'), 'null') <> 'null' then
        if jsonb_typeof(item -> 'age') <> 'number' or (item ->> 'age') !~ '^[0-9]{1,3}$' then
          raise exception 'invalid:age:%', n using errcode = '22023';
        end if;
        if (item ->> 'age')::integer > 130 then
          raise exception 'invalid:age:%', n using errcode = '22023';
        end if;
      end if;
    end if;
    if coalesce(jsonb_typeof(item -> 'chronic_disease'), 'null') not in ('null', 'string')
       or char_length(btrim(coalesce(item ->> 'chronic_disease', ''), blank)) > 200 then
      raise exception 'invalid:disease:%', n using errcode = '22023';
    end if;
    if coalesce(jsonb_typeof(item -> 'disability'), 'null') not in ('null', 'string')
       or char_length(btrim(coalesce(item ->> 'disability', ''), blank)) > 100 then
      raise exception 'invalid:disability:%', n using errcode = '22023';
    end if;
  end loop;
  n := 0;
  for item in select value from jsonb_array_elements(p_removed) loop
    n := n + 1;
    if jsonb_typeof(item) is distinct from 'object' or coalesce(item ->> 'id', '') !~ uuid_form then
      raise exception 'invalid:members:%', n using errcode = '22023';
    end if;
    if coalesce(item ->> 'reason', '') not in ('moved', 'died', 'mistake') then
      raise exception 'invalid:reason:%', n using errcode = '22023';
    end if;
  end loop;

  -- ล็อกบ้านหลังนี้ หลังที่เลขเดียวกันในแผนที่ และหลังที่ใช้เลขที่กำลังใส่ เรียงตาม id แล้วจึงล็อกครัวเรือน
  select h.map_no into v_map from public.houses h where h.id = p_house_id;
  if not found then
    raise exception 'house_not_found' using errcode = '22023';
  end if;
  perform 1 from public.houses h
  where h.id = p_house_id or h.map_no = v_map or h.map_no = v_no or h.added_no = v_no
  order by h.id for update;
  select * into house from public.houses h where h.id = p_house_id;
  select * into home from public.households h where h.id = house.household_id for update;
  if p_version is distinct from home.version then
    raise exception 'version_conflict';
  end if;

  -- คนเดิมทุกคนต้องอยู่ในรายการใดรายการหนึ่ง ครั้งเดียว
  select coalesce(array_agg(x.id order by x.id), '{}') into wanted from (
    select (value ->> 'id')::uuid as id from jsonb_array_elements(p_members) where value ->> 'id' is not null
    union all
    select (value ->> 'id')::uuid from jsonb_array_elements(p_removed)
  ) x;
  select coalesce(array_agg(m.id order by m.id), '{}') into active_ids
  from public.members m where m.household_id = home.id and m.removed_at is null;
  if wanted is distinct from active_ids then
    raise exception 'members_mismatch';
  end if;

  if home.id is null and jsonb_array_length(p_members) = 0 and v_no is null then
    raise exception 'nothing_to_save' using errcode = '22023';
  end if;

  -- รับแค่ประเภทที่มีในข้อมูลแล้ว (รายการเดียวกับ house_types)
  if v_type <> '' and v_type is distinct from home.house_type
     and not exists (select 1 from public.households hh where hh.house_type = v_type) then
    raise exception 'invalid:house_type:0' using errcode = '22023';
  end if;

  if v_no is not null then
    if house.map_no is not null or house.added_no is not null then
      raise exception 'number_locked' using errcode = '22023';
    end if;
    perform pg_advisory_xact_lock(hashtext('walkmap.house_no:' || v_no));
    usage := app.number_use(house.id, home.id, v_no, jsonb_array_length(p_members) > 0);
    if (usage ->> 'used')::boolean and p_share is null then
      raise exception 'number_taken';
    end if;
    if p_share and not (usage ->> 'can_share')::boolean then
      raise exception 'cannot_share';
    end if;
    share := coalesce(p_share, false);
    if share then
      others := app.other_households(house.id, home.id, v_no);
      perform 1 from public.households hh where hh.id = any(others) order by hh.id for update;
      join_other := exists (select 1 from public.members m where m.household_id = any(others) and m.removed_at is null);
      -- เช็กอีกครั้งหลังล็อก: อีกฝั่งอาจเพิ่งมีสมาชิก สมาชิกของฝั่งนี้จะได้ไม่ค้างอยู่กับครัวเรือนที่ไม่มีบ้าน
      if join_other and jsonb_array_length(p_members) > 0 then
        raise exception 'cannot_share';
      end if;
    end if;
  end if;

  old_data := app.household_snapshot(home.id) || jsonb_build_object('house_id', house.id);
  if share then
    -- เก็บของอีกฝั่งไว้ด้วย ผู้ดูแลใช้แยกกลับได้ถ้าเลือกผิด
    select jsonb_build_object('others', coalesce(jsonb_agg(app.household_snapshot(x)), '[]'::jsonb)) into extra
    from unnest(others) as x;
    old_data := old_data || extra;
  end if;

  if home.id is null and not join_other then
    if v_type = '' then
      raise exception 'invalid:house_type:0' using errcode = '22023';
    end if;
    insert into public.households (house_no, house_type, updated_by) values (coalesce(house.map_no, house.added_no), v_type, uid) returning * into home;
    created := true;
    update public.houses h set household_id = home.id
    where h.id = house.id or (h.map_no = house.map_no and h.household_id is null);
  elsif home.id is not null and v_type <> '' then
    update public.households hh set house_type = v_type where hh.id = home.id;
  end if;

  update public.members m set removed_at = now(), removed_reason = r.reason
  from (select (value ->> 'id')::uuid as id, value ->> 'reason' as reason from jsonb_array_elements(p_removed)) r
  where m.id = r.id and m.household_id = home.id;

  -- home ว่างได้เฉพาะตอนย้ายบ้านเข้าครัวเรือนอื่น ซึ่งฝั่งนี้ไม่มีสมาชิก
  n := 0;
  for item in select value from jsonb_array_elements(p_members) loop
    n := n + 1;
    v_id := (item ->> 'id')::uuid;
    v_name := btrim(item ->> 'full_name', blank);
    -- "ไม่มี" คือไม่มี เหมือนตอนนำเข้าจาก Excel
    v_disease := nullif(nullif(btrim(coalesce(item ->> 'chronic_disease', ''), blank), ''), 'ไม่มี');
    v_disability := nullif(nullif(btrim(coalesce(item ->> 'disability', ''), blank), ''), 'ไม่มี');
    v_changed := (item ->> 'age_changed')::boolean or v_id is null; -- คนใหม่ไม่มีอายุเดิมให้เก็บ
    v_birth := case when v_changed then (item ->> 'birth_year')::integer end;
    v_age := case when v_changed and v_birth is null then (item ->> 'age')::integer end;
    if v_id is null then
      insert into public.members (household_id, seq, full_name, sex, birth_year, age, age_as_of, chronic_disease, disability)
      values (home.id, n, v_name, item ->> 'sex', v_birth, v_age,
              case when v_age is not null then app.today() end, v_disease, v_disability);
    else
      update public.members m set
        seq = n,
        full_name = v_name,
        sex = item ->> 'sex',
        birth_year = case when v_changed then v_birth else m.birth_year end,
        age = case when v_changed then v_age else m.age end,
        age_as_of = case when not v_changed then m.age_as_of when v_age is not null then app.today() end,
        chronic_disease = v_disease,
        disability = v_disability
      where m.id = v_id and m.household_id = home.id;
    end if;
  end loop;

  highest := home.version;
  if join_other then
    select * into target from public.households hh where hh.id = others[1];
    highest := greatest(coalesce(highest, 0), target.version);
    update public.houses h set household_id = target.id where h.id = house.id;
    update public.households hh set house_no = null where hh.id = home.id;
    -- คนที่ถูกนำออกแล้วตามบ้านไปด้วย จะได้ไม่ค้างอยู่กับครัวเรือนที่ไม่มีบ้าน
    update public.members m set household_id = target.id where m.household_id = home.id;
  else
    target := home;
    if share then
      -- ย้ายบ้านของอีกฝั่ง (ไม่มีสมาชิก) มาอยู่ครัวเรือนนี้
      update public.houses h set household_id = home.id
      where h.id <> house.id
        and (h.household_id = any(others) or (h.household_id is null and (h.map_no = v_no or h.added_no = v_no)));
      update public.households hh set house_no = null where hh.id = any(others);
      update public.members m set household_id = home.id where m.household_id = any(others); -- เหลือแต่คนที่ถูกนำออกแล้ว
      select greatest(coalesce(max(hh.version), 0), highest) into highest
      from public.households hh where hh.id = any(others);
      if cardinality(others) > 0 then
        created := false;
      end if;
    end if;
  end if;

  if v_no is not null then
    update public.houses h set added_no = v_no where h.id = house.id;
    update public.households hh set house_no = v_no where hh.id = target.id and (not join_other or hh.house_no is null);
  end if;

  update public.households hh set
    version = case when created then 1 else highest + 1 end,
    updated_at = now(),
    updated_by = uid
  where hh.id = target.id;

  insert into public.change_log (user_id, household_id, action, old_data, new_data)
  values (uid, target.id, 'save', old_data, app.household_snapshot(target.id) || jsonb_build_object('house_id', house.id));

  return app.household_json(house.id);
exception when others then
  -- ข้อความของฐานข้อมูลเองอาจมีค่าที่กรอก จึงปล่อยออกไปเฉพาะข้อความที่เราเขียน
  -- นอกนั้นบอกแค่รหัสชนิดของข้อผิดพลาด ซึ่งไม่มีข้อมูลคน
  if sqlerrm ~ '^(version_conflict|members_mismatch|invalid:[a-z_]+:[0-9]+|number_locked|number_taken|cannot_share|nothing_to_save|house_not_found)$' then
    raise;
  end if;
  raise exception 'save_failed' using detail = sqlstate;
end
$$;

-- ---------------------------------------------------------------- ใครเรียกอะไรได้
revoke execute on function
  app.household_json(text), app.household_snapshot(uuid), app.other_households(text, uuid, text),
  app.number_use(text, uuid, text, boolean), app.purge_logs()
  from public, anon, authenticated;
revoke execute on function
  public.open_household(text), public.house_types(), public.check_house_no(text, text, boolean),
  public.save_household(text, integer, text, jsonb, jsonb, text, boolean)
  from public, anon;
grant execute on function
  public.open_household(text), public.house_types(), public.check_house_no(text, text, boolean),
  public.save_household(text, integer, text, jsonb, jsonb, text, boolean)
  to authenticated;

commit;

-- ให้ Data API รู้จักฟังก์ชันใหม่ทันที
notify pgrst, 'reload schema';
