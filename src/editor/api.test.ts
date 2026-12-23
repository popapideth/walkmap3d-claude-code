import { afterEach, describe, expect, it, vi } from 'vitest';
import { saveData, type EditorData } from './api.ts';

const body = { map: {}, check: { passed: [] }, version: 'v1' } as unknown as EditorData;
const reply = (status: number, data: unknown) =>
  vi.stubGlobal('fetch', async () => new Response(JSON.stringify(data), { status }));

afterEach(() => vi.unstubAllGlobals());

describe('saveData', () => {
  it('returns the new version', async () => {
    reply(200, { status: 200, version: 'v2' });
    expect(await saveData(body)).toEqual({ ok: true, version: 'v2' });
  });
  it('says nothing was saved when the computer cannot be reached', async () => {
    vi.stubGlobal('fetch', async () => {
      throw new TypeError('network');
    });
    expect(await saveData(body)).toEqual({ ok: false, message: 'ยังไม่ได้บันทึก ต่อคอมไม่ได้ ลองกดบันทึกอีกครั้ง' });
  });
  it('explains a save from another device', async () => {
    reply(409, { status: 409 });
    expect(await saveData(body)).toEqual({ ok: false, message: 'มีการบันทึกจากอีกเครื่องแล้ว งานของคุณยังเก็บไว้ในเครื่องนี้ โหลดหน้านี้ใหม่แล้วเลือกว่าจะใช้งานนั้นหรือไม่' });
  });
  it('lists the problems of an invalid map', async () => {
    reply(400, { status: 400, problems: ['บ้าน h001: เลขบ้านไม่ถูกต้อง'] });
    const result = await saveData(body);
    expect(result).toMatchObject({ ok: false });
    expect((result as { message: string }).message).toContain('บ้าน h001');
  });
});
