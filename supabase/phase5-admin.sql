-- แผนที่เดินดิน3D: ปุ่มผู้ดูแล (กู้คืน แก้เลขบ้าน แยกครัวเรือน ส่งออก)
-- วางทั้งไฟล์ใน Supabase > SQL Editor แล้วกด Run กับโปรเจกต์ที่รัน schema.sql และ phase5.sql แล้ว
-- สำรองข้อมูลก่อน (npm run db:backup) ถ้าผิดพลาดตรงไหน จะไม่มีอะไรเปลี่ยนเลย
-- ไฟล์นี้ไม่มีข้อมูลจริงและไม่มีรหัสลับ และการ Run ยังไม่แก้หรือลบข้อมูลใด
begin;

-- ---------------------------------------------------------------- ตัวช่วยภายใน (หน้าเว็บเรียกไม่ได้)
-- คืน id ผู้ใช้ ถ้าเป็นผู้ดูแลที่บัญชียังใช้งานได้
create or replace function app.require_admin() returns uuid
language plpgsql stable set search_path = '' as
$$
declare
  uid uuid := app.require_active();
begin
  if not exists (select 1 from public.profiles p where p.user_id = uid and p.role = 'admin') then
    raise exception 'not_admin' using errcode = '42501';
  end if;
  return uid;
end
$$;

-- ล็อกบ้านหลังนี้ บ้านที่เกี่ยวข้อง และครัวเรือน (ลำดับเดียวกับ save_household) แล้วเทียบเลขรุ่น
create or replace function app.lock_home(p_house_id text, p_version integer, p_no text) returns public.households
language plpgsql set search_path = '' as
$$
declare
  house public.houses;
  home public.households;
begin
  select * into house from public.houses h where h.id = p_house_id;
  if not found then
    raise exception 'house_not_found' using errcode = '22023';
  end if;
  perform 1 from public.houses h
  where h.id = house.id or h.map_no = house.map_no or h.household_id = house.household_id
     or h.map_no = p_no or h.added_no = p_no
  order by h.id for update;
  select * into house from public.houses h where h.id = p_house_id;
  select * into home from public.households h where h.id = house.household_id for update;
  if p_version is distinct from home.version then
    raise exception 'version_conflict';
  end if;
  return home;
end
$$;

create or replace function app.touch(p_household uuid, p_user uuid) returns void
language sql set search_path = '' as
$$
  update public.households hh set version = hh.version + 1, updated_at = now(), updated_by = p_user
  where hh.id = p_household
$$;

-- เรียง "คนที่" ใหม่เป็น 1, 2, 3 ตามคนที่ยังอยู่
create or replace function app.renumber(p_household uuid) returns void
language sql set search_path = '' as
$$
  update public.members m set seq = x.n
  from (select y.id, row_number() over (order by y.seq, y.id) as n
        from public.members y where y.household_id = p_household and y.removed_at is null) x
  where m.id = x.id
$$;

-- ---------------------------------------------------------------- ฟังก์ชันที่หน้าเว็บเรียก (ผู้ดูแลเท่านั้น)
-- สิ่งที่ปุ่มผู้ดูแลต้องรู้เกี่ยวกับบ้านหนึ่งหลัง
create or replace function public.admin_house(p_house_id text) returns jsonb
language plpgsql security definer set search_path = '' as
$$
declare
  uid uuid := app.require_admin();
  house public.houses;
  home public.households;
begin
  select * into house from public.houses h where h.id = p_house_id;
  if not found then
    raise exception 'house_not_found' using errcode = '22023';
  end if;
  select * into home from public.households h where h.id = house.household_id;
  -- มีชื่อคนที่ถูกนำออกส่งกลับไป จึงจดว่าใครเปิดดู (ไม่มีชื่อให้ดูก็ไม่จดซ้ำกับ open_household)
  if exists (select 1 from public.members m where m.household_id = home.id and m.removed_at is not null) then
    insert into public.access_log (user_id, household_id, house_id) values (uid, home.id, house.id);
  end if;
  return jsonb_build_object(
    'house_id', house.id,
    'version', home.version,
    -- แผนที่มีเลขแล้ว เลขที่เคยใส่ไว้แก้จากเว็บไม่ได้
    'added_no', case when house.map_no is null then house.added_no end,
    'removed', coalesce((
      select jsonb_agg(jsonb_build_object('id', m.id, 'full_name', m.full_name, 'reason', m.removed_reason)
                       order by m.removed_at, m.id)
      from public.members m where m.household_id = home.id and m.removed_at is not null), '[]'::jsonb),
    -- บ้านที่แยกออกได้: บ้านที่ใส่เลขเพิ่ม ในครัวเรือนที่มีมากกว่าหนึ่งหลัง
    'split_houses', case when (select count(*) from public.houses x where x.household_id = home.id) < 2 then '[]'::jsonb
      else coalesce((
        select jsonb_agg(jsonb_build_object('house_id', x.id, 'house_no', x.added_no) order by x.id)
        from public.houses x where x.household_id = home.id and x.added_no is not null), '[]'::jsonb) end);
end
$$;

create or replace function public.admin_restore(p_house_id text, p_version integer, p_member_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as
$$
declare
  uid uuid := app.require_admin();
  home public.households;
  old_data jsonb;
begin
  home := app.lock_home(p_house_id, p_version, null);
  if not exists (select 1 from public.members m
                 where m.id = p_member_id and m.household_id = home.id and m.removed_at is not null) then
    raise exception 'members_mismatch';
  end if;
  if (select count(*) from public.members m where m.household_id = home.id and m.removed_at is null) >= 30 then
    raise exception 'too_many_members';
  end if;
  old_data := app.household_snapshot(home.id) || jsonb_build_object('house_id', p_house_id);
  update public.members m set
    removed_at = null,
    removed_reason = null,
    seq = 1 + coalesce((select max(x.seq) from public.members x where x.household_id = home.id and x.removed_at is null), 0)
  where m.id = p_member_id;
  perform app.renumber(home.id);
  perform app.touch(home.id, uid);
  insert into public.change_log (user_id, household_id, action, old_data, new_data)
  values (uid, home.id, 'restore', old_data, app.household_snapshot(home.id) || jsonb_build_object('house_id', p_house_id));
  return app.household_json(p_house_id);
exception when others then
  -- ข้อความของฐานข้อมูลเองอาจมีข้อมูลคน จึงปล่อยออกไปเฉพาะข้อความที่เราเขียน นอกนั้นบอกแค่รหัสชนิด
  if sqlerrm ~ '^(house_not_found|version_conflict|members_mismatch|too_many_members)$' then
    raise;
  end if;
  raise exception 'save_failed' using detail = sqlstate;
end
$$;

-- p_new_no เป็น null = ลบเลขที่ใส่ไว้
create or replace function public.admin_change_number(p_house_id text, p_version integer, p_new_no text, p_confirm_used boolean)
returns jsonb
language plpgsql security definer set search_path = '' as
$$
declare
  uid uuid := app.require_admin();
  blank constant text := E' \t\r\n\u00a0\u200b\u200c\u200d\u200e\u200f\u2060\ufeff';
  v_no text := nullif(btrim(coalesce(p_new_no, ''), blank), '');
  house public.houses;
  home public.households;
  old_data jsonb;
begin
  if v_no !~ '^[1-9][0-9]{0,3}(/[1-9][0-9]{0,3})?$' then
    raise exception 'invalid:house_no:0' using errcode = '22023';
  end if;
  home := app.lock_home(p_house_id, p_version, v_no);
  select * into house from public.houses h where h.id = p_house_id;
  -- แก้ได้เฉพาะเลขที่ใส่จากเว็บ ถ้าแผนที่มีเลขแล้วต้องแก้ที่แผนที่
  if house.added_no is null or house.map_no is not null then
    raise exception 'number_fixed' using errcode = '22023';
  end if;
  if v_no is not distinct from house.added_no then
    raise exception 'nothing_to_save' using errcode = '22023';
  end if;
  if exists (select 1 from public.houses h where h.household_id = home.id and h.id <> house.id) then
    raise exception 'split_first';
  end if;
  if v_no is not null then
    perform pg_advisory_xact_lock(hashtext('walkmap.house_no:' || v_no));
    if (app.number_use(house.id, home.id, v_no, false) ->> 'used')::boolean and not coalesce(p_confirm_used, false) then
      raise exception 'number_taken';
    end if;
  end if;

  old_data := app.household_snapshot(home.id) || jsonb_build_object('house_id', house.id, 'added_no', house.added_no);
  update public.houses h set added_no = v_no where h.id = house.id;
  update public.households hh set house_no = v_no where hh.id = home.id;
  perform app.touch(home.id, uid);
  insert into public.change_log (user_id, household_id, action, old_data, new_data)
  values (uid, home.id, 'change_number', old_data,
          app.household_snapshot(home.id) || jsonb_build_object('house_id', house.id, 'added_no', v_no));
  return app.household_json(house.id);
exception when others then
  -- ข้อความของฐานข้อมูลเองอาจมีข้อมูลคน จึงปล่อยออกไปเฉพาะข้อความที่เราเขียน นอกนั้นบอกแค่รหัสชนิด
  if sqlerrm ~ '^(house_not_found|version_conflict|invalid:house_no:0|number_fixed|nothing_to_save|split_first|number_taken)$' then
    raise;
  end if;
  raise exception 'save_failed' using detail = sqlstate;
end
$$;

-- แยกบ้านที่ใส่เลขเพิ่มออกจากครัวเรือนที่รวมไว้ คนที่เลือกย้ายตามไป
create or replace function public.admin_split(p_house_id text, p_version integer, p_leaving_house_id text, p_member_ids jsonb)
returns jsonb
language plpgsql security definer set search_path = '' as
$$
declare
  uid uuid := app.require_admin();
  home public.households;
  leaving public.houses;
  made uuid;
  ids text[];
  moving integer;
  old_data jsonb;
begin
  if jsonb_typeof(p_member_ids) is distinct from 'array' then
    raise exception 'members_mismatch';
  end if;
  home := app.lock_home(p_house_id, p_version, null);
  select * into leaving from public.houses h where h.id = p_leaving_house_id and h.household_id = home.id;
  if not found or leaving.added_no is null
     or (select count(*) from public.houses h where h.household_id = home.id) < 2 then
    raise exception 'not_shared' using errcode = '22023';
  end if;
  select coalesce(array_agg(distinct x), '{}') into ids from jsonb_array_elements_text(p_member_ids) x;
  select count(*) into moving from public.members m
  where m.household_id = home.id and m.removed_at is null and m.id::text = any(ids);
  if moving <> cardinality(ids) then
    raise exception 'members_mismatch';
  end if;

  old_data := app.household_snapshot(home.id) || jsonb_build_object('house_id', p_house_id, 'leaving', leaving.id);
  if moving > 0 then
    -- เลขรุ่นต่อจากครัวเรือนเดิม หน้าจอที่เปิดค้างไว้ก่อนแยกจะบันทึกทับไม่ได้
    insert into public.households (house_no, house_type, version, updated_at, updated_by)
    values (leaving.added_no, home.house_type, home.version + 1, now(), uid) returning id into made;
    update public.members m set household_id = made where m.household_id = home.id and m.id::text = any(ids);
    perform app.renumber(made);
    perform app.renumber(home.id);
  end if;
  update public.houses h set household_id = made where h.id = leaving.id; -- null = บ้านนั้นยังไม่มีข้อมูล

  -- ถ้าเลขของครัวเรือนเดิมเป็นของบ้านที่แยกออกไปเท่านั้น ใช้เลขของบ้านที่เหลือ
  if not exists (select 1 from public.houses h
                 where h.household_id = home.id and (h.map_no = home.house_no or h.added_no = home.house_no)) then
    update public.households hh set house_no = (
      select coalesce(min(h.map_no), min(h.added_no)) from public.houses h where h.household_id = home.id)
    where hh.id = home.id;
  end if;
  perform app.touch(home.id, uid);

  insert into public.change_log (user_id, household_id, action, old_data, new_data)
  values (uid, home.id, 'split', old_data,
          app.household_snapshot(home.id) || jsonb_build_object('house_id', p_house_id)
          || case when made is null then '{}'::jsonb
             else jsonb_build_object('others', jsonb_build_array(app.household_snapshot(made))) end);
  return app.household_json(p_house_id);
exception when others then
  -- ข้อความของฐานข้อมูลเองอาจมีข้อมูลคน จึงปล่อยออกไปเฉพาะข้อความที่เราเขียน นอกนั้นบอกแค่รหัสชนิด
  if sqlerrm ~ '^(house_not_found|version_conflict|members_mismatch|not_shared)$' then
    raise;
  end if;
  raise exception 'save_failed' using detail = sqlstate;
end
$$;

-- ข้อมูลทั้งหมดของคนที่ยังอยู่ สำหรับทำไฟล์ Excel
create or replace function public.admin_export() returns jsonb
language plpgsql security definer set search_path = '' as
$$
declare
  uid uuid := app.require_admin();
begin
  insert into public.change_log (user_id, action) values (uid, 'export');
  return coalesce((
    select jsonb_agg(jsonb_build_object(
        'house_no', coalesce(hh.house_no, (select coalesce(min(h.map_no), min(h.added_no)) from public.houses h where h.household_id = hh.id)),
        'house_type', hh.house_type,
        'seq', m.seq,
        'full_name', m.full_name,
        'sex', m.sex,
        'age', app.current_age(m.birth_year, m.age, m.age_as_of),
        'chronic_disease', m.chronic_disease,
        'disability', m.disability)
      order by coalesce(hh.house_no, (select coalesce(min(h.map_no), min(h.added_no)) from public.houses h where h.household_id = hh.id)), hh.id, m.seq, m.id)
    from public.members m
    join public.households hh on hh.id = m.household_id
    where m.removed_at is null), '[]'::jsonb);
end
$$;

-- ---------------------------------------------------------------- ใครเรียกอะไรได้
revoke execute on function
  app.require_admin(), app.lock_home(text, integer, text), app.touch(uuid, uuid), app.renumber(uuid)
  from public, anon, authenticated;
revoke execute on function
  public.admin_house(text), public.admin_restore(text, integer, uuid),
  public.admin_change_number(text, integer, text, boolean), public.admin_split(text, integer, text, jsonb),
  public.admin_export()
  from public, anon;
grant execute on function
  public.admin_house(text), public.admin_restore(text, integer, uuid),
  public.admin_change_number(text, integer, text, boolean), public.admin_split(text, integer, text, jsonb),
  public.admin_export()
  to authenticated;

commit;

-- ให้ Data API รู้จักฟังก์ชันใหม่ทันที
notify pgrst, 'reload schema';
