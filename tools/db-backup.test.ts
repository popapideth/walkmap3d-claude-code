import { describe, expect, it } from 'vitest';
import { backupName, readAll } from './db-backup.ts';

describe('db-backup', () => {
  it('reads every row, a page at a time', async () => {
    const rows = Array.from({ length: 2500 }, (_, i) => ({ id: i }));
    const asked: [string, number, number][] = [];
    const client = {
      from: (table: string) => ({
        select: () => ({
          order: () => ({
            range: async (from: number, to: number) => {
              asked.push([table, from, to]);
              return { data: rows.slice(from, to + 1), error: null };
            },
          }),
        }),
      }),
    };
    expect(await readAll(client, 'members')).toEqual(rows);
    expect(asked).toEqual([
      ['members', 0, 999],
      ['members', 1000, 1999],
      ['members', 2000, 2999],
    ]);
  });

  it('stops with a message that holds no data when a table cannot be read', async () => {
    const client = {
      from: () => ({ select: () => ({ order: () => ({ range: async () => ({ data: null, error: { code: '42501' } }) }) }) }),
    };
    await expect(readAll(client, 'members')).rejects.toThrow('อ่านตาราง members ไม่ได้ (รหัส 42501)');
  });

  it('never takes the name of an earlier backup', () => {
    const now = new Date('2026-12-27T07:08:09Z');
    expect(backupName(now, () => false)).toBe('backup-2026-12-27.json');
    expect(backupName(now, (name) => name === 'backup-2026-12-27.json')).toBe('backup-2026-12-27-070809.json');
  });
});
