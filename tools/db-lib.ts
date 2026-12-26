/** Shared by the db-*.ts scripts, which run on the administrator's own computer. */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';
import type { MapData } from '../src/map/types.ts';

const root = fileURLToPath(new URL('..', import.meta.url));

/** An expected problem: the message is for the user and holds no personal data. */
export class UserError extends Error {}

export function loginEmail(username: string): string | undefined {
  const name = username.trim().toLowerCase();
  return /^[a-z0-9]{3,20}$/.test(name) ? `${name}@walkmap.invalid` : undefined;
}

export const seedList = (houses: { id: string; no: string | null }[]) => houses.map((h) => ({ id: h.id, house_no: h.no }));

export const mapHouses = () => (JSON.parse(readFileSync(resolve(root, 'public/data/map.json'), 'utf8')) as MapData).houses;

function isSecretKey(value: string) {
  if (value.startsWith('sb_secret_')) return true;
  try {
    return JSON.parse(Buffer.from(value.split('.')[1], 'base64url').toString()).role === 'service_role';
  } catch {
    return false;
  }
}

export function supabaseSettings(env: Record<string, string | undefined>) {
  for (const [name, value] of Object.entries(env))
    if (name.startsWith('VITE_') && isSecretKey(value ?? ''))
      throw new UserError(`${name} ใน .env.local เป็น secret key ซึ่งจะหลุดไปกับหน้าเว็บ ลบออก แล้วสร้าง secret key ใหม่ใน Supabase`);
  const url = env.VITE_SUPABASE_URL;
  const publishableKey = env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !publishableKey)
    throw new UserError('ยังไม่มี VITE_SUPABASE_URL หรือ VITE_SUPABASE_PUBLISHABLE_KEY ในไฟล์ .env.local (ดู supabase/README.md)');
  return { url, publishableKey };
}

function loadSettings() {
  const file = resolve(root, '.env.local');
  if (existsSync(file)) process.loadEnvFile(file);
  return supabaseSettings(process.env);
}

const options = { auth: { persistSession: false, autoRefreshToken: false } };

/** As the website sees the database. */
export function publicClient() {
  const { url, publishableKey } = loadSettings();
  return createClient(url, publishableKey, options);
}

/** Full access. The secret key is typed in each time and never saved. */
export async function adminClient() {
  const { url } = loadSettings();
  const key = (process.env.SUPABASE_SECRET_KEY ?? (await ask('วาง secret key (พิมพ์แล้วไม่แสดงบนจอ) แล้วกด Enter: ', true))).trim();
  if (!isSecretKey(key)) throw new UserError('ค่านี้ไม่ใช่ secret key (ต้องขึ้นต้นด้วย sb_secret_)');
  return createClient(url, key, options);
}

export async function ask(question: string, hidden = false): Promise<string> {
  let silent = false;
  const output = new Writable({
    write(chunk, _encoding, done) {
      if (!silent) process.stdout.write(chunk);
      done();
    },
  });
  const rl = createInterface({ input: process.stdin, output, terminal: true });
  const answer = rl.question(question);
  silent = hidden;
  try {
    return await answer;
  } finally {
    rl.close();
    if (hidden) process.stdout.write('\n');
  }
}

/** Run `main` when the file is started with node. Only messages we wrote ourselves are printed in full. */
export function run(moduleUrl: string, main: () => Promise<void>) {
  if (!process.argv[1] || resolve(process.argv[1]) !== fileURLToPath(moduleUrl)) return;
  main().catch((error: unknown) => {
    const e = error as { name?: string; code?: string; message?: string };
    console.error(error instanceof UserError ? e.message : `ผิดพลาด: ${e.name ?? 'Error'} ${e.code ?? ''}`.trim());
    process.exitCode = 1;
  });
}
