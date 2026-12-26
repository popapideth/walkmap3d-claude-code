/** Made-up households, the same on every load. No real person is in here. */
import type { House, MapData } from '../map/types.ts';
import type { DataSource, Household, Member } from './types.ts';

const FIRST = ['ตัวอย่าง', 'ทดสอบ', 'จำลอง', 'สาธิต', 'ฝึกหัด', 'ลองดู'];
const LAST = ['สมมติหนึ่ง', 'สมมติสอง', 'สมมติสาม', 'สมมติสี่', 'สมมติห้า', 'สมมติหก', 'สมมติเจ็ด', 'สมมติแปด'];
const DISEASES = ['เบาหวาน', 'ความดันโลหิตสูง', 'ไขมันในเลือดสูง', 'หอบหืด', 'โรคหัวใจ', 'เบาหวาน, ความดันโลหิตสูง'];
const DISABILITIES = ['ทางการเคลื่อนไหว', 'ทางการได้ยิน', 'ทางการมองเห็น'];
/** Ages in the fake data are as of this year. */
const THIS_YEAR = 2026;

/** A stream of numbers in [0, 1) that depends only on `key`. */
function random(key: string) {
  let n = [...key].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619), 2166136261) >>> 0;
  return () => {
    n = (n + 0x6d2b79f5) >>> 0;
    let t = Math.imul(n ^ (n >>> 15), 1 | n);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Houses the user took all data off: the two that were numbered 91. */
const NO_DATA = new Set(['h133', 'h236']);

/** Houses that share a number share a household. */
const keyOf = (h: House) => h.no ?? h.id;

function members(key: string): Member[] {
  const next = random(key);
  if (next() < 0.15) return []; // not filled in yet
  const pick = <T>(list: T[]) => list[Math.floor(next() * list.length)];
  return Array.from({ length: 1 + Math.floor(next() * 5) }, (_, i) => {
    const sex = next() < 0.04 ? null : next() < 0.5 ? 'male' : 'female';
    const age = next() < 0.05 ? null : Math.floor(next() * 90);
    const child = age !== null && age < 15;
    const title = sex === null ? '' : sex === 'male' ? (child ? 'เด็กชาย' : 'นาย') : child ? 'เด็กหญิง' : 'นาง';
    return {
      id: `${key}#${i + 1}`,
      seq: i + 1,
      full_name: `${title}${pick(FIRST)} ${pick(LAST)}`,
      sex,
      age,
      birth_year: age === null ? null : THIS_YEAR - age,
      chronic_disease: next() < 0.3 ? pick(DISEASES) : null,
      disability: next() < 0.06 ? pick(DISABILITIES) : null,
    };
  });
}

export function mockSource(map: MapData): DataSource {
  const households = new Map<string, Member[]>();
  for (const h of map.houses) if (!households.has(keyOf(h))) households.set(keyOf(h), NO_DATA.has(h.id) ? [] : members(keyOf(h)));

  const household = (h: House): Household => {
    const list = households.get(keyOf(h))!;
    const filled = list.length > 0;
    return {
      house_id: h.id,
      household_id: filled ? `hh-${keyOf(h)}` : null,
      house_no: h.no,
      house_type: h.type,
      version: filled ? 1 : null,
      updated_at: null,
      updated_by_name: null,
      members: list,
    };
  };

  return {
    fake: true,
    async summary() {
      const s = { total: 0, children: 0, working: 0, elderly: 0, unknown_age: 0 };
      for (const { age } of [...households.values()].flat()) {
        s.total++;
        s[age === null ? 'unknown_age' : age < 15 ? 'children' : age < 60 ? 'working' : 'elderly']++;
      }
      return s;
    },
    async household(houseId) {
      const h = map.houses.find((x) => x.id === houseId);
      if (!h) throw new Error(`no house ${houseId}`);
      return household(h);
    },
    async searchPeople(q, kind) {
      const text = q.trim();
      if (text.length < 2) return [];
      return map.houses.flatMap((h) => {
        const matched_names = households.get(keyOf(h))!
          .filter((m) => (kind === 'name' ? m.full_name : m.chronic_disease)?.includes(text))
          .map((m) => m.full_name);
        return matched_names.length ? [{ house_id: h.id, house_no: h.no, matched_names }] : [];
      });
    },
  };
}
