import { describe, expect, it } from 'vitest';
import data from '../../public/data/map.json';
import type { MapData } from '../map/types.ts';
import { search } from '../ui/search.ts';
import { applyAddedNumbers, demoBackend } from './demo.ts';
import { adminErrorText, DataError, errorText, needsLogin, saveErrorText } from './errors.ts';
import { supabaseBackend, type Client } from './supabase.ts';

const map = data as unknown as MapData;
const memory = () => {
  const kept = new Map<string, string>();
  return {
    getItem: (k: string) => kept.get(k) ?? null,
    setItem: (k: string, v: string) => void kept.set(k, v),
    removeItem: (k: string) => void kept.delete(k),
  };
};

describe('errorText, as the contract words it', () => {
  it.each([
    [new DataError('42501', 'permission denied', 401), 'กรุณาเข้าสู่ระบบ'],
    [new DataError('PGRST301', 'JWT expired', 401), 'ล็อกอินหมดอายุ กรุณาล็อกอินใหม่'],
    [new DataError('P0001', 'account_inactive', 400), 'บัญชีนี้ใช้งานไม่ได้ ติดต่อผู้ดูแล'],
    [new DataError('22023', 'query_too_short', 400), 'พิมพ์อย่างน้อย 2 ตัวอักษร'],
    [new DataError('22023', 'query_too_long', 400), 'พิมพ์ไม่เกิน 100 ตัวอักษร'],
    [new DataError('22023', 'house_not_found', 400), 'ไม่พบบ้านหลังนี้'],
    [new DataError('', 'Failed to fetch', 0), 'เชื่อมต่อไม่ได้ ลองใหม่อีกครั้ง'],
    [new Error('anything'), 'เชื่อมต่อไม่ได้ ลองใหม่อีกครั้ง'],
  ])('%s', (error, text) => expect(errorText(error)).toBe(text));

  it('knows which errors a login cures', () => {
    expect(needsLogin(new DataError('42501', '', 401))).toBe(true);
    expect(needsLogin(new DataError('PGRST301', '', 401))).toBe(true);
    expect(needsLogin(new DataError('P0001', 'account_inactive', 400))).toBe(false);
  });
});

describe('words for a save that failed', () => {
  it.each([
    [new DataError('P0001', 'version_conflict', 400), 'มีการบันทึกบ้านนี้ไปแล้ว'],
    [new DataError('22023', 'invalid:age:2', 400), 'คนที่ 2: อายุไม่ถูกต้อง'],
    [new DataError('22023', 'invalid:house_no:0', 400), 'บ้านเลขที่ไม่ถูกต้อง'],
    [new DataError('22023', 'number_locked', 400), 'บ้านหลังนี้มีเลขแล้ว แก้เลขไม่ได้'],
    [new DataError('P0001', 'number_taken', 400), 'เลขนี้มีบ้านอื่นใช้แล้ว'],
    [new DataError('P0001', 'cannot_share', 400), 'รวมเป็นครัวเรือนเดียวกันไม่ได้ ติดต่อผู้ดูแล'],
    [new DataError('22023', 'nothing_to_save', 400), 'ยังไม่มีอะไรให้บันทึก'],
    [new DataError('P0001', 'account_inactive', 400), 'บัญชีนี้ใช้งานไม่ได้ ติดต่อผู้ดูแล'],
    [new DataError('P0001', 'save_failed', 400), 'ยังไม่ได้บันทึก ลองใหม่อีกครั้ง'],
    [new DataError('', 'Failed to fetch', 0), 'ยังไม่ได้บันทึก ลองใหม่อีกครั้ง'],
    [new Error('anything'), 'ยังไม่ได้บันทึก ลองใหม่อีกครั้ง'],
  ])('%s', (error, text) => expect(saveErrorText(error)).toBe(text));

  it('errorText knows them too', () => {
    expect(errorText(new DataError('P0001', 'version_conflict', 400))).toBe('มีการบันทึกบ้านนี้ไปแล้ว');
    expect(errorText(new DataError('22023', 'invalid:age:2', 400))).toBe('คนที่ 2: อายุไม่ถูกต้อง');
  });
});

describe('demoBackend (made-up data, no database)', () => {
  it('gives the summary to anyone, and households only after a login', async () => {
    const b = demoBackend(map, memory());
    expect((await b.summary()).total).toBeGreaterThan(0);
    await expect(b.household('h001')).rejects.toMatchObject({ code: '42501' });
    await expect(b.searchPeople('สมมติ', 'name')).rejects.toMatchObject({ code: '42501' });
    await b.signIn('tester', 'x');
    expect((await b.household('h001')).house_id).toBe('h001');
  });

  it('remembers the login until sign out', async () => {
    const storage = memory();
    await demoBackend(map, storage).signIn(' Tester ', 'x');
    const again = demoBackend(map, storage);
    expect(await again.profile()).toEqual({ display_name: 'tester', role: 'staff' });
    await again.signOut();
    expect(await again.profile()).toBeNull();
    await expect(again.household('h001')).rejects.toMatchObject({ code: '42501' });
  });

  it('refuses a bad username or an empty password', async () => {
    const b = demoBackend(map, memory());
    await expect(b.signIn('ab', 'x')).rejects.toMatchObject({ code: 'bad_login' });
    await expect(b.signIn('tester', '')).rejects.toMatchObject({ code: 'bad_login' });
  });
});

describe('supabaseBackend', () => {
  type Reply = { data?: unknown; error?: { code: string; message: string } | null; status?: number };
  function fake(replies: Record<string, Reply>, session = true) {
    const calls: unknown[][] = [];
    let listener = (_event: string) => {};
    const client: Client = {
      rpc: async (name, args) => {
        calls.push([name, args]);
        return { data: null, error: null, status: 200, ...replies[name] };
      },
      auth: {
        getSession: async () => ({ data: { session: session ? {} : null } }),
        signInWithPassword: async (cred) => {
          calls.push(['signIn', cred]);
          return { error: replies.signIn?.error ? { ...replies.signIn.error, status: replies.signIn.status } : null };
        },
        signOut: async (options) => {
          calls.push(['signOut', options]);
          return { error: null };
        },
        onAuthStateChange: (fn) => {
          listener = fn;
        },
      },
    };
    return { calls, backend: supabaseBackend(client), emit: (e: string) => listener(e) };
  }

  it('calls the database functions with the names of the contract', async () => {
    const f = fake({ search_people: { data: [] } });
    await f.backend.household('h001');
    await f.backend.searchPeople('สม', 'disease');
    await f.backend.summary();
    expect(f.calls).toEqual([
      ['open_household', { p_house_id: 'h001' }],
      ['search_people', { p_q: 'สม', p_kind: 'disease' }],
      ['community_summary', undefined],
    ]);
  });

  const input = {
    house_id: 'h001',
    version: 2,
    house_type: 'บ้านเดี่ยว',
    members: [],
    removed: [],
    new_no: null,
    share: null,
  };

  it('save calls save_household with p_ names', async () => {
    const f = fake({});
    await f.backend.save(input);
    await f.backend.checkHouseNo('h004', '9', true);
    await f.backend.houseTypes();
    expect(f.calls).toEqual([
      [
        'save_household',
        { p_house_id: 'h001', p_version: 2, p_house_type: 'บ้านเดี่ยว', p_members: [], p_removed: [], p_new_no: null, p_share: null },
      ],
      ['check_house_no', { p_house_id: 'h004', p_no: '9', p_has_members: true }],
      ['house_types', undefined],
    ]);
  });

  it('each admin call goes to its function with the p_ names', async () => {
    const f = fake({});
    await f.backend.adminHouse('h001');
    await f.backend.restore('h001', 2, 'm1');
    await f.backend.changeNumber('h004', 3, null, true);
    await f.backend.split('h001', 4, 'h004', ['m1']);
    await f.backend.exportRows();
    expect(f.calls).toEqual([
      ['admin_house', { p_house_id: 'h001' }],
      ['admin_restore', { p_house_id: 'h001', p_version: 2, p_member_id: 'm1' }],
      ['admin_change_number', { p_house_id: 'h004', p_version: 3, p_new_no: null, p_confirm_used: true }],
      ['admin_split', { p_house_id: 'h001', p_version: 4, p_leaving_house_id: 'h004', p_member_ids: ['m1'] }],
      ['admin_export', undefined],
    ]);
  });

  it('not_admin does not end the login', async () => {
    const f = fake({ admin_house: { error: { code: '42501', message: 'not_admin' }, status: 403 } });
    await expect(f.backend.adminHouse('h001')).rejects.toMatchObject({ message: 'not_admin' });
    expect(f.calls.map((c) => c[0])).toEqual(['admin_house']);
  });

  it('save on a closed account signs out and reports accountClosed true', async () => {
    const f = fake({ save_household: { error: { code: 'P0001', message: 'account_inactive' }, status: 400 } });
    const ended: boolean[] = [];
    f.backend.onSignedOut((closed) => ended.push(closed));
    await expect(f.backend.save(input)).rejects.toMatchObject({ message: 'account_inactive' });
    f.emit('SIGNED_OUT');
    expect(f.calls.at(-1)).toEqual(['signOut', { scope: 'local' }]);
    expect(ended).toEqual([true]);
    // the next login starts clean
    await f.backend.signIn('staff01', 'pw');
    f.emit('SIGNED_OUT');
    expect(ended).toEqual([true, false]);
  });

  it('turns a database error into a DataError with its code and status', async () => {
    const f = fake({ open_household: { error: { code: '42501', message: 'denied' }, status: 401 } });
    await expect(f.backend.household('h001')).rejects.toMatchObject({ code: '42501', status: 401 });
  });

  it('logs in with the username as an address nobody can own', async () => {
    const f = fake({ my_profile: { data: { display_name: 'ก', role: 'admin' } } });
    expect(await f.backend.signIn(' Staff01 ', 'pw')).toEqual({ display_name: 'ก', role: 'admin' });
    expect(f.calls[0]).toEqual(['signIn', { email: 'staff01@walkmap.invalid', password: 'pw' }]);
  });

  it('says the same for a wrong username or password', async () => {
    const f = fake({ signIn: { error: { code: 'invalid_credentials', message: 'x' }, status: 400 } });
    await expect(f.backend.signIn('staff01', 'no')).rejects.toMatchObject({ code: 'bad_login' });
  });

  it('does not keep the session of a closed account', async () => {
    const f = fake({ my_profile: { error: { code: 'P0001', message: 'account_inactive' }, status: 400 } });
    await expect(f.backend.signIn('staff01', 'pw')).rejects.toMatchObject({ message: 'account_inactive' });
    expect(f.calls.at(-1)).toEqual(['signOut', { scope: 'local' }]);
    expect(await f.backend.profile()).toBeNull();
  });

  it('has no profile without a session, and keeps a session through a network fault', async () => {
    expect(await fake({}, false).backend.profile()).toBeNull();
    const f = fake({ my_profile: { error: { code: '', message: 'Failed to fetch' }, status: 0 } });
    expect(await f.backend.profile()).toEqual({ display_name: '', role: 'staff' });
  });

  it('ends the login when the account is closed or the session has run out', async () => {
    for (const reply of [
      { error: { code: 'P0001', message: 'account_inactive' }, status: 400 },
      { error: { code: 'PGRST301', message: 'JWT expired' }, status: 401 },
    ]) {
      const f = fake({ open_household: reply, search_people: reply });
      await expect(f.backend.household('h001')).rejects.toMatchObject({ message: reply.error.message });
      expect(f.calls.at(-1)).toEqual(['signOut', { scope: 'local' }]);
      await expect(f.backend.searchPeople('สม', 'name')).rejects.toMatchObject({ message: reply.error.message });
      expect(f.calls.at(-1)).toEqual(['signOut', { scope: 'local' }]);
    }
  });

  it('keeps the login through other faults', async () => {
    for (const reply of [
      { error: { code: '42501', message: 'not_logged_in' }, status: 401 },
      { error: { code: '', message: 'Failed to fetch' }, status: 0 },
    ]) {
      const f = fake({ open_household: reply });
      await expect(f.backend.household('h001')).rejects.toThrow();
      expect(f.calls.map(([name]) => name)).not.toContain('signOut');
    }
  });

  it('tells the page when the session ends', () => {
    const f = fake({});
    let ended = 0;
    f.backend.onSignedOut(() => ended++);
    f.emit('TOKEN_REFRESHED');
    f.emit('SIGNED_OUT');
    expect(ended).toBe(1);
  });
});

describe('applyAddedNumbers', () => {
  it('numbers only the houses the map has no number for', () => {
    const bare = map.houses.find((h) => h.no === null)!;
    const numbered = map.houses.find((h) => h.no !== null)!;
    const out = applyAddedNumbers(map, [
      { house_id: bare.id, house_no: '999/1' },
      { house_id: numbered.id, house_no: '999/2' },
    ]);
    expect(out.houses.find((h) => h.id === bare.id)!.no).toBe('999/1');
    expect(out.houses.find((h) => h.id === numbered.id)!.no).toBe(numbered.no);
  });
});

describe('search without a login', () => {
  it('still finds numbers and shops by name, and asks for a login for people', async () => {
    const b = demoBackend(map, memory());
    const shop = map.houses.find((h) => h.name && h.name.length > 2)!;
    expect((await search(shop.name!, map, b)).map((h) => h.houseId)).toContain(shop.id);
    expect((await search('355', map, b)).length).toBe(2);
    await expect(search('สมมติ', map, b)).rejects.toMatchObject({ code: '42501' });
  });
});

describe('words for an admin action that failed', () => {
  it.each([
    ['42501', 'not_admin', 403, 'บัญชีนี้ไม่ใช่ผู้ดูแล'],
    ['P0001', 'version_conflict', 400, 'มีการบันทึกบ้านนี้ไปแล้ว'],
    ['P0001', 'members_mismatch', 400, 'มีการบันทึกบ้านนี้ไปแล้ว'],
    ['P0001', 'too_many_members', 400, 'ครัวเรือนนี้มีครบ 30 คนแล้ว กู้คืนไม่ได้'],
    ['22023', 'number_fixed', 400, 'เลขบ้านนี้แก้จากหน้าเว็บไม่ได้'],
    ['P0001', 'split_first', 400, 'ต้องแยกครัวเรือนก่อน จึงแก้เลขได้'],
    ['P0001', 'number_taken', 400, 'เลขนี้มีบ้านอื่นใช้แล้ว'],
    ['22023', 'nothing_to_save', 400, 'เป็นเลขเดิม ไม่มีอะไรเปลี่ยน'],
    ['22023', 'invalid:house_no:0', 400, 'บ้านเลขที่ไม่ถูกต้อง'],
    ['22023', 'not_shared', 400, 'บ้านหลังนี้แยกครัวเรือนไม่ได้'],
    ['22023', 'house_not_found', 400, 'ไม่พบบ้านหลังนี้'],
    ['P0001', 'account_inactive', 400, 'บัญชีนี้ใช้งานไม่ได้ ติดต่อผู้ดูแล'],
    ['PGRST301', 'JWT expired', 401, 'ล็อกอินหมดอายุ กรุณาล็อกอินใหม่'],
    ['P0001', 'save_failed', 400, 'ยังไม่ได้ทำ ลองใหม่อีกครั้ง'],
    ['', 'Failed to fetch', 0, 'ยังไม่ได้ทำ ลองใหม่อีกครั้ง'],
  ])('%s %s', (code, message, status, text) => expect(adminErrorText(new DataError(code, message, status))).toBe(text));
});

describe('the made-up admin', () => {
  it('is the user named admin, and nobody else', async () => {
    const b = demoBackend(map, memory());
    expect((await b.signIn('tester', 'x')).role).toBe('staff');
    await expect(b.adminHouse('h001')).rejects.toMatchObject({ message: 'not_admin' });
    await expect(b.exportRows()).rejects.toMatchObject({ message: 'not_admin' });
    expect((await b.signIn('admin', 'x')).role).toBe('admin');
    expect((await b.adminHouse('h001')).house_id).toBe('h001');
    await b.signOut();
    await expect(b.adminHouse('h001')).rejects.toMatchObject({ code: '42501' });
  });
});
