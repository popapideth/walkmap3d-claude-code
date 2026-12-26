/** What the one search box finds. Temple, school and bank are not searched (the user's choice). */
import { needsLogin } from '../data/errors.ts';
import type { DataSource, SearchHit } from '../data/types.ts';
import type { House, MapData } from '../map/types.ts';
import { normalizeNo } from '../map/validate.ts';
import { whereAbout } from './where.ts';

/** `group`: the heading it is listed under, when the list is grouped. */
export type Hit = { houseId: string; title: string; note: string; where: string; group?: string };

const NO_NUMBER = 'บ้านไม่มีเลขที่';
const inOrder = (a: string, b: string) => a.localeCompare(b, 'th', { numeric: true });

/** By soi and then by number; the houses without one at the very end (the user's choice). */
const bySoi = (hits: Hit[]): Hit[] => {
  const bare = (h: Hit) => Number(h.title === NO_NUMBER);
  return hits
    .map((h) => ({ ...h, group: bare(h) ? NO_NUMBER : h.where }))
    .sort((a, b) => bare(a) - bare(b) || inOrder(a.group, b.group) || inOrder(a.title, b.title));
};

const hit = (h: { id: string; no: string | null }, note: string, where: string): Hit => ({
  houseId: h.id,
  title: h.no === null ? NO_NUMBER : `บ้านเลขที่ ${h.no}`,
  note,
  where,
});

/** On a phone (the user's choice) the village head is found by the whole name in the symbol key as well. */
export const phoneQuery = (q: string) => (q.trim() === 'บ้านผู้ใหญ่บ้าน' ? 'ผู้ใหญ่บ้าน' : q);

export async function search(query: string, map: MapData, source: DataSource): Promise<Hit[]> {
  const q = query.trim();
  const found = (test: (h: House) => boolean) =>
    map.houses.filter(test).map((h) => hit(h, h.name ?? '', whereAbout(h, map)));
  const byId = new Map(map.houses.map((h) => [h.id, h]));

  const no = normalizeNo(q.replace(/^บ้านเลขที่/, ''));
  if (typeof no === 'string') return found((h) => h.no === no);
  if (q === 'ผู้ใหญ่บ้าน') return found((h) => h.marks.includes('village_head'));
  if (q === 'อสม' || q === 'อสม.') return found((h) => h.marks.includes('volunteer'));
  if (q === 'ร้านค้า') return found((h) => h.type === 'shop');
  if (/^(ร้าน)?เสริมสวย$/.test(q)) return found((h) => h.type === 'salon').map((h) => ({ ...h, note: 'ร้านเสริมสวย' }));
  if (q.length < 2) return [];

  const shops = found((h) => !!h.name?.includes(q));
  let byName: SearchHit[];
  let byDisease: SearchHit[];
  try {
    [byName, byDisease] = await Promise.all([source.searchPeople(q, 'name'), source.searchPeople(q, 'disease')]);
  } catch (e) {
    // a shop's name needs no login
    if (shops.length && needsLogin(e)) return shops;
    throw e;
  }
  // A query is a name or a disease; should it be both, the longer list is the count.
  const people = new Map<string, { id: string; no: string | null; count: number }>();
  for (const p of [...byName, ...byDisease]) {
    const count = Math.max(p.matched_names.length, people.get(p.house_id)?.count ?? 0);
    people.set(p.house_id, { id: p.house_id, no: p.house_no, count });
  }
  const listed = new Set(shops.map((s) => s.houseId));
  return [...shops, ...bySoi([...people.values()].filter((p) => !listed.has(p.id)).map((p) => {
    const house = byId.get(p.id);
    return hit(p, `ตรง ${p.count} คน`, house ? whereAbout(house, map) : '');
  }))];
}
