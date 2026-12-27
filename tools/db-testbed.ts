/**
 * A throwaway Postgres (PGlite) that looks enough like Supabase to run supabase/schema.sql , phase5.sql and phase5-admin.sql.
 * Used by the tests only.
 */
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

/** 'open' = older projects that grant everything to the API roles, 'closed' = newer ones that grant nothing. */
export type Grants = 'open' | 'closed';

const SUPABASE_STUB = `
  create role anon;
  create role authenticated;
  create role service_role bypassrls;
  create schema auth;
  create table auth.users (id uuid primary key);
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth, public to anon, authenticated, service_role;
  grant execute on function auth.uid() to public;
`;

const OPEN_DEFAULTS = `
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
`;

export const STAFF = '00000000-0000-0000-0000-000000000001';
export const ADMIN = '00000000-0000-0000-0000-000000000002';
export const INACTIVE = '00000000-0000-0000-0000-000000000003';
export const NO_PROFILE = '00000000-0000-0000-0000-000000000004';

export async function testbed(grants: Grants = 'open') {
  const db = new PGlite();
  await db.exec(SUPABASE_STUB);
  if (grants === 'open') await db.exec(OPEN_DEFAULTS);
  for (const file of ['schema.sql', 'phase5.sql', 'phase5-admin.sql'])
    await db.exec(readFileSync(new URL(`../supabase/${file}`, import.meta.url), 'utf8'));
  await db.exec(`
    insert into auth.users (id) values ('${STAFF}'), ('${ADMIN}'), ('${INACTIVE}'), ('${NO_PROFILE}');
    insert into public.profiles (user_id, display_name, role, active) values
      ('${STAFF}', 'อสม. ทดสอบ', 'staff', true),
      ('${ADMIN}', 'ผู้ดูแล ทดสอบ', 'admin', true),
      ('${INACTIVE}', 'คนออกแล้ว ทดสอบ', 'staff', false);
  `);

  /** Run one statement as the API would: with a database role, and a user id when logged in. */
  async function as<T = Record<string, unknown>>(
    role: 'anon' | 'authenticated' | 'service_role',
    user: string | null,
    sql: string,
    params: unknown[] = [],
  ): Promise<T[]> {
    await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [user ?? '']);
    await db.exec(`set role ${role}`);
    try {
      return (await db.query<T>(sql, params)).rows;
    } finally {
      await db.exec('reset role');
    }
  }

  return { db, as };
}
