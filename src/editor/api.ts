import type { MapData } from '../map/types.ts';

export type EditorData = { map: MapData; check: { passed: string[] }; version: string };
export type SaveResult = { ok: true; version: string } | { ok: false; message: string };

export async function loadData(): Promise<EditorData> {
  const res = await fetch('/__editor/data');
  if (!res.ok) throw new Error(String(res.status));
  return res.json();
}

export async function saveData(body: EditorData): Promise<SaveResult> {
  try {
    const res = await fetch('/__editor/save', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (res.ok) return { ok: true, version: (await res.json()).version };
    if (res.status === 409) return { ok: false, message: 'มีการบันทึกจากอีกเครื่องแล้ว งานของคุณยังเก็บไว้ในเครื่องนี้ โหลดหน้านี้ใหม่แล้วเลือกว่าจะใช้งานนั้นหรือไม่' };
    if (res.status === 400) return { ok: false, message: `ยังไม่ได้บันทึก: ${(await res.json()).problems.join(', ')}` };
    return { ok: false, message: 'ยังไม่ได้บันทึก คอมตอบกลับผิดพลาด ลองอีกครั้ง' };
  } catch {
    return { ok: false, message: 'ยังไม่ได้บันทึก ต่อคอมไม่ได้ ลองกดบันทึกอีกครั้ง' };
  }
}
