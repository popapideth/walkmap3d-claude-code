import { describe, expect, it } from 'vitest';
import { loginEmail, seedList, supabaseSettings } from './db-lib.ts';

describe('loginEmail', () => {
  it('trims and lowercases the username', () => {
    expect(loginEmail('  Staff01 ')).toBe('staff01@walkmap.invalid');
  });
  it.each(['ab', 'a'.repeat(21), 'มานี', 'a b', 'a@b', 'a.b', ''])('refuses %j', (name) => {
    expect(loginEmail(name)).toBeUndefined();
  });
});

describe('seedList', () => {
  it('gives the id and number of every house', () => {
    expect(seedList([{ id: 'h001', no: '1' }, { id: 'h002', no: null }])).toEqual([
      { id: 'h001', house_no: '1' },
      { id: 'h002', house_no: null },
    ]);
  });
});

describe('supabaseSettings', () => {
  const env = { VITE_SUPABASE_URL: 'https://x.supabase.co', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_x' };
  it('reads the address and publishable key', () => {
    expect(supabaseSettings(env)).toEqual({ url: env.VITE_SUPABASE_URL, publishableKey: env.VITE_SUPABASE_PUBLISHABLE_KEY });
  });
  it('says what is missing', () => {
    expect(() => supabaseSettings({})).toThrow('.env.local');
  });
  it('refuses a secret key in any VITE_ value, which the website would publish', () => {
    expect(() => supabaseSettings({ ...env, VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_secret_abc' })).toThrow(/secret/);
  });
});
