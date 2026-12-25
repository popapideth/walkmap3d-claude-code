/** What the one search box finds. Temple, school and bank are not searched (the user's choice). */
import type { DataSource } from '../data/types.ts';
import type { House, MapData } from '../map/types.ts';
import { normalizeNo } from '../map/validate.ts';

export type Hit = { houseId: string; title: string; note: string };

const hit = (h: { id: string; no: string | null }, note = ''): Hit => ({
  houseId: h.id,
  title: h.no === null ? 'บ้านไม่มีเลขที่' : `บ้านเลขที่ ${h.no}`,
  note,
});

export async function search(query: string, map: MapData, source: DataSource): Promise<Hit[]> {
  const q = query.trim();
  const where = (test: (h: House) => boolean) => map.houses.filter(test).map((h) => hit(h, h.name ?? ''));

  const no = normalizeNo(q.replace(/^บ้านเลขที่/, ''));
  if (typeof no === 'string') return where((h) => h.no === no);
  if (q === 'ผู้ใหญ่บ้าน') return where((h) => h.marks.includes('village_head'));
  if (q === 'อสม' || q === 'อสม.') return where((h) => h.marks.includes('volunteer'));
  if (q === 'ร้านค้า') return where((h) => h.type === 'shop');
  if (q.length < 2) return [];

  const shops = where((h) => !!h.name?.includes(q));
  const [byName, byDisease] = await Promise.all([source.searchPeople(q, 'name'), source.searchPeople(q, 'disease')]);
  // A query is a name or a disease; should it be both, the longer list is the count.
  const people = new Map<string, { id: string; no: string | null; count: number }>();
  for (const p of [...byName, ...byDisease]) {
    const count = Math.max(p.matched_names.length, people.get(p.house_id)?.count ?? 0);
    people.set(p.house_id, { id: p.house_id, no: p.house_no, count });
  }
  const listed = new Set(shops.map((s) => s.houseId));
  return [...shops, ...[...people.values()].filter((p) => !listed.has(p.id)).map((p) => hit(p, `ตรง ${p.count} คน`))];
}
