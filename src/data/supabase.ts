/** The real data: database functions only, never a table (the data contract, section 4). */
import { DataError } from './errors.ts';
import type { Backend, MyProfile } from './types.ts';
import { loginEmail } from './username.ts';

type Failure = { code?: string; message: string; status?: number };

/** The part of the Supabase client that is used, so the tests can stand in for it. */
export type Client = {
  rpc(name: string, args?: Record<string, unknown>): PromiseLike<{ data: unknown; error: Failure | null; status: number }>;
  auth: {
    getSession(): Promise<{ data: { session: unknown } }>;
    signInWithPassword(c: { email: string; password: string }): Promise<{ error: Failure | null }>;
    signOut(o: { scope: 'local' }): Promise<{ error: Failure | null }>;
    onAuthStateChange(fn: (event: string) => void): unknown;
  };
};

export function supabaseBackend(client: Client): Backend {
  async function call<T>(name: string, args?: Record<string, unknown>): Promise<T> {
    const { data, error, status } = await client.rpc(name, args);
    if (error) throw new DataError(error.code ?? '', error.message, status);
    return data as T;
  }
  const signOut = async () => {
    await client.auth.signOut({ scope: 'local' });
  };
  const closed = (e: unknown) => e instanceof DataError && e.message === 'account_inactive';
  let open = true;
  let accountClosed = false; // why the session ended
  const closeAccount = async () => {
    accountClosed = true;
    await signOut();
  };
  /** A call for household data: a closed account, or a session that has run out, ends the login. */
  async function held<T>(name: string, args?: Record<string, unknown>): Promise<T> {
    try {
      return await call<T>(name, args);
    } catch (e) {
      // 42501 is "not logged in": there is no login to end
      if (closed(e)) await closeAccount();
      else if (e instanceof DataError && e.status === 401 && e.code !== '42501') await signOut();
      throw e;
    }
  }

  return {
    fake: false,
    summary: () => call('community_summary'),
    household: (houseId) => held('open_household', { p_house_id: houseId }),
    searchPeople: (q, kind) => held('search_people', { p_q: q, p_kind: kind }),
    houseNumbers: () => call('house_numbers'),
    save: (input) =>
      held('save_household', {
        p_house_id: input.house_id,
        p_version: input.version,
        p_house_type: input.house_type,
        p_members: input.members,
        p_removed: input.removed,
        p_new_no: input.new_no,
        p_share: input.share,
      }),
    checkHouseNo: (houseId, no, hasMembers) => held('check_house_no', { p_house_id: houseId, p_no: no, p_has_members: hasMembers }),
    houseTypes: () => held('house_types'),
    adminHouse: (houseId) => held('admin_house', { p_house_id: houseId }),
    restore: (houseId, version, memberId) => held('admin_restore', { p_house_id: houseId, p_version: version, p_member_id: memberId }),
    changeNumber: (houseId, version, no, confirmUsed) =>
      held('admin_change_number', { p_house_id: houseId, p_version: version, p_new_no: no, p_confirm_used: confirmUsed }),
    split: (houseId, version, leavingHouseId, memberIds) =>
      held('admin_split', { p_house_id: houseId, p_version: version, p_leaving_house_id: leavingHouseId, p_member_ids: memberIds }),
    exportRows: () => held('admin_export'),
    async profile() {
      const { data } = await client.auth.getSession();
      if (!data.session || !open) return null;
      try {
        return await call<MyProfile>('my_profile');
      } catch (e) {
        if (closed(e) || (e instanceof DataError && e.status === 401)) {
          open = false;
          await (closed(e) ? closeAccount() : signOut());
          return null;
        }
        // the session is kept; the name will come another time
        return { display_name: '', role: 'staff' };
      }
    },
    async signIn(username, password) {
      const email = loginEmail(username);
      if (!email) throw new DataError('bad_login', 'bad_login');
      const { error } = await client.auth.signInWithPassword({ email, password });
      if (error) {
        const wrong = error.code === 'invalid_credentials';
        throw new DataError(wrong ? 'bad_login' : (error.code ?? ''), error.message, wrong ? 400 : error.status);
      }
      try {
        const profile = await call<MyProfile>('my_profile');
        open = true;
        accountClosed = false;
        return profile;
      } catch (e) {
        open = false;
        await (closed(e) ? closeAccount() : signOut());
        throw e;
      }
    },
    signOut,
    onSignedOut(fn) {
      client.auth.onAuthStateChange((event) => {
        if (event === 'SIGNED_OUT') fn(accountClosed);
      });
    },
  };
}
