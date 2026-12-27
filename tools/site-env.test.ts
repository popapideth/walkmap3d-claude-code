import { describe, expect, it } from 'vitest';
import { siteEnvProblem } from './site-env.ts';

const jwt = (role: string) => `eyJhbGciOiJIUzI1NiJ9.${Buffer.from(JSON.stringify({ role })).toString('base64url')}.sig`;
const env = (url?: string, key?: string) => ({ VITE_SUPABASE_URL: url, VITE_SUPABASE_PUBLISHABLE_KEY: key });
const URL_OK = 'https://made-up.supabase.co';

describe('siteEnvProblem: what may go on the web', () => {
  it('lets through a project address with a publishable or an anon key', () => {
    expect(siteEnvProblem(env(URL_OK, 'sb_publishable_madeup'))).toBeNull();
    expect(siteEnvProblem(env(URL_OK, jwt('anon')))).toBeNull();
  });

  it('stops a build that would be the trial mode with made-up data', () => {
    for (const bad of [env(), env('', ''), env(URL_OK), env(undefined, 'sb_publishable_madeup')]) {
      expect(siteEnvProblem(bad)).toContain('.env.local');
    }
  });

  it('stops an address that is not HTTPS', () => {
    expect(siteEnvProblem(env('http://made-up.supabase.co', 'sb_publishable_madeup'))).toContain('https');
  });

  it('stops every key that could open the whole database, and never repeats it', () => {
    for (const key of ['sb_secret_madeup', jwt('service_role'), 'something-else']) {
      const problem = siteEnvProblem(env(URL_OK, key));
      expect(problem).toContain('publishable');
      expect(problem).not.toContain(key);
    }
  });
});
