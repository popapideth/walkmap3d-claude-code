import { HOUSE_TYPES, LANDMARK_TYPES, MAP_H, MAP_W, MARKS, type House, type MapData } from './types.ts';

const THAI_DIGITS = '๐๑๒๓๔๕๖๗๘๙';
const NUMBER = /^\d+(\/\d+)?$/;

/** null = no number, undefined = not a house number. */
export function normalizeNo(input: string): string | null | undefined {
  const s = input.replace(/\s/g, '').replace(/[๐-๙]/g, (d) => String(THAI_DIGITS.indexOf(d)));
  if (!s) return null;
  return NUMBER.test(s) ? s : undefined;
}

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const inside = (u: unknown, v: unknown) =>
  typeof u === 'number' && typeof v === 'number' && u >= 0 && u <= MAP_W && v >= 0 && v <= MAP_H;
/** Roads and the river may run off the picture, so only the shape is checked. */
const isLine = (p: unknown) =>
  Array.isArray(p) && p.length >= 2 && p.every((q) => Array.isArray(q) && q.length === 2 && q.every((n) => Number.isFinite(n)));
const oneOf = (list: readonly string[], x: unknown) => typeof x === 'string' && list.includes(x);

/** Problems in Thai, for the editor to show. Empty = valid. */
export function validateMap(data: unknown): string[] {
  if (!isObj(data)) return ['ไฟล์แผนที่ไม่ใช่ข้อมูลที่ถูกต้อง'];
  const { nextId, houses, roads, river, landmarks } = data;
  if (!Number.isInteger(nextId) || !Array.isArray(houses) || !Array.isArray(roads) || !Array.isArray(landmarks))
    return ['ไฟล์แผนที่ขาดรายการ nextId, houses, roads หรือ landmarks'];
  const problems: string[] = [];
  const seen = new Set<string>();
  for (const h of houses as unknown[]) {
    if (!isObj(h)) {
      problems.push('มีรายการบ้านที่ไม่ใช่ข้อมูล');
      continue;
    }
    const id = String(h.id);
    const bad = (why: string) => problems.push(`บ้าน ${id}: ${why}`);
    if (!/^h\d{3,}$/.test(id)) bad('รหัสไม่ถูกต้อง');
    else if (Number(id.slice(1)) >= (nextId as number)) bad('รหัสเกินค่า nextId');
    if (seen.has(id)) bad('รหัสซ้ำ');
    seen.add(id);
    if (h.no !== null && !(typeof h.no === 'string' && NUMBER.test(h.no))) bad('เลขบ้านไม่ถูกต้อง');
    if (!inside(h.u, h.v)) bad('ตำแหน่งอยู่นอกแผนที่');
    if (!oneOf(HOUSE_TYPES, h.type)) bad('ชนิดไม่ถูกต้อง');
    if (!Array.isArray(h.marks) || !h.marks.every((m) => oneOf(MARKS, m))) bad('เครื่องหมายไม่ถูกต้อง');
  }
  (roads as unknown[]).forEach((r, i) => {
    if (!isObj(r) || !isLine(r.points) || !((r.width as number) > 0)) problems.push(`ถนนเส้นที่ ${i + 1} ไม่ถูกต้อง`);
  });
  if (!isLine(river)) problems.push('แนวริมแม่น้ำไม่ถูกต้อง');
  (landmarks as unknown[]).forEach((l, i) => {
    if (!isObj(l) || !oneOf(LANDMARK_TYPES, l.type) || !inside(l.u, l.v)) problems.push(`สถานที่ที่ ${i + 1} ไม่ถูกต้อง`);
  });
  return problems;
}

export function duplicateNumbers(houses: House[]): string[] {
  const count = new Map<string, number>();
  for (const h of houses) if (h.no !== null) count.set(h.no, (count.get(h.no) ?? 0) + 1);
  return [...count].filter(([, n]) => n > 1).map(([no]) => no).sort();
}

export function mapStats(d: MapData) {
  return {
    roofs: d.houses.length,
    uniqueNumbers: new Set(d.houses.flatMap((h) => (h.no === null ? [] : [h.no]))).size,
    volunteers: d.houses.filter((h) => h.marks.includes('volunteer')).length,
    duplicates: duplicateNumbers(d.houses),
  };
}
