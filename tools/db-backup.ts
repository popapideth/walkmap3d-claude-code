/**
 * Keeps one copy of the household data on this computer, before the web starts changing it.
 *   npm run db:backup
 * The file goes to private/ (never into git). Only counts are printed.
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { adminClient, run, UserError } from './db-lib.ts';

const TABLES = ['households', 'houses', 'members'] as const;
const PAGE = 1000; // Supabase gives at most this many rows at once

type Reader = {
  from(table: string): {
    select(columns: string): {
      order(column: string): {
        range(from: number, to: number): PromiseLike<{ data: unknown[] | null; error: { code?: string } | null }>;
      };
    };
  };
};

export async function readAll(client: Reader, table: string) {
  const rows: unknown[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await client.from(table).select('*').order('id').range(from, from + PAGE - 1);
    if (error || !data) throw new UserError(`อ่านตาราง ${table} ไม่ได้ (รหัส ${error?.code || 'ต่อไม่ได้'})`);
    rows.push(...data);
    if (data.length < PAGE) return rows;
  }
}

export function backupName(now: Date, taken: (name: string) => boolean) {
  const [day, time] = now.toISOString().split('T');
  const name = `backup-${day}.json`;
  return taken(name) ? `backup-${day}-${time.slice(0, 8).replaceAll(':', '')}.json` : name;
}

run(import.meta.url, async () => {
  const client = (await adminClient()) as unknown as Reader;
  const copy: Record<string, unknown[]> = {};
  for (const table of TABLES) copy[table] = await readAll(client, table);
  const folder = fileURLToPath(new URL('../private', import.meta.url));
  mkdirSync(folder, { recursive: true });
  const name = backupName(new Date(), (n) => existsSync(resolve(folder, n)));
  writeFileSync(resolve(folder, name), JSON.stringify(copy), { flag: 'wx' });
  console.log(`สำรองแล้วที่ private/${name}`);
  console.log(TABLES.map((t) => `${t} ${copy[t].length}`).join(', '));
});
