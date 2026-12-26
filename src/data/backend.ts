/** Supabase when .env.local names a project, the made-up data when it does not. */
import type { MapData } from '../map/types.ts';
import { demoBackend } from './demo.ts';
import { supabaseBackend, type Client } from './supabase.ts';
import type { Backend } from './types.ts';

export async function createBackend(map: MapData): Promise<Backend> {
  const url = import.meta.env.VITE_SUPABASE_URL;
  const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!url && !key) return demoBackend(map, localStorage);
  // Half a setup, or a secret key, must not pass for a working page.
  if (!url || !key || key.startsWith('sb_secret_')) throw new Error('bad Supabase settings');
  const { createClient } = await import('@supabase/supabase-js');
  return supabaseBackend(createClient(url, key) as unknown as Client);
}
