/** Supabase has no login by username, so it is sent as an address nobody can own. Same rule as tools/db-lib.ts. */
export function loginEmail(username: string): string | undefined {
  const name = username.trim().toLowerCase();
  return /^[a-z0-9]{3,20}$/.test(name) ? `${name}@walkmap.invalid` : undefined;
}
