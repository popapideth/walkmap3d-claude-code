/** Made-up households, the same on every load. No real person is in here. */
import type { House, MapData } from '../map/types.ts';
import { DataError } from './errors.ts';
import type { DataSource, Editing, Household, HouseNumber, Member, SaveInput } from './types.ts';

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

type Home = {
  no: string | null;
  type: string;
  version: number;
  updated_at: string | null;
  updated_by_name: string | null;
  members: Member[];
};

const HOUSE_TYPES = ['บ้านเดี่ยว', 'ห้องแถว'];
const refuse = (message: string) => new DataError('P0001', message, 400);
/** Empty and "ไม่มี" are both nothing. */
const some = (text: string | null) => {
  const t = text?.trim() ?? '';
  return t === '' || t === 'ไม่มี' ? null : t;
};

/**
 * The made-up data, kept in memory: what is saved is gone on reload.
 * It answers as save_household does (supabase/phase5.sql). `who` is the name put on a save.
 */
export function mockSource(map: MapData, who: () => string = () => 'ผู้ใช้ทดลอง'): DataSource & Editing & { houseNumbers(): Promise<HouseNumber[]> } {
  const homes = new Map<string, Home>();
  const homeOf = new Map<string, string>(); // house id -> household id
  const added = new Map<string, string>(); // house id -> the number given in this page
  let made = 0;
  for (const h of map.houses) {
    const list = NO_DATA.has(h.id) ? [] : members(keyOf(h));
    if (!list.length) continue;
    const id = `hh-${keyOf(h)}`;
    if (!homes.has(id)) homes.set(id, { no: h.no, type: HOUSE_TYPES[0], version: 1, updated_at: null, updated_by_name: null, members: list });
    homeOf.set(h.id, id);
  }

  const houseOf = (id: string) => {
    const h = map.houses.find((x) => x.id === id);
    if (!h) throw new Error(`no house ${id}`);
    return h;
  };
  const numberOf = (h: House) => added.get(h.id) ?? h.no;
  const housesOf = (homeId: string) => map.houses.filter((h) => homeOf.get(h.id) === homeId).map((h) => h.id).sort();

  const household = (h: House): Household => {
    const id = homeOf.get(h.id) ?? null;
    const home = id ? homes.get(id)! : null;
    return {
      house_id: h.id,
      household_id: id,
      house_no: numberOf(h),
      house_type: home?.type ?? null,
      version: home?.version ?? null,
      updated_at: home?.updated_at ?? null,
      updated_by_name: home?.updated_by_name ?? null,
      shared_house_ids: id ? housesOf(id) : [],
      members: (home?.members ?? []).map((m) => ({ ...m })),
    };
  };

  /** Who else has the number, and whether the two may become one household. */
  function numberUse(h: House, no: string, hasMembers: boolean) {
    const own = homeOf.get(h.id);
    const others = new Set<string>();
    const loose: House[] = []; // houses with the number and no data
    for (const x of map.houses) {
      if (x.id === h.id || numberOf(x) !== no) continue;
      const id = homeOf.get(x.id);
      if (!id) loose.push(x);
      else if (id !== own) others.add(id);
    }
    for (const [id, home] of homes) if (home.no === no && id !== own) others.add(id);
    const used = others.size > 0 || loose.length > 0;
    const theyHave = [...others].some((id) => homes.get(id)!.members.length > 0);
    return { used, can_share: used && others.size <= 1 && (!hasMembers || !theyHave), others: [...others], loose };
  }

  function save(input: SaveInput): Household {
    const house = houseOf(input.house_id);
    const ownId = homeOf.get(house.id) ?? null;
    const own = ownId ? homes.get(ownId)! : null;
    if (input.version !== (own?.version ?? null)) throw refuse('version_conflict');

    const active = own?.members ?? [];
    const sent = [...input.members.flatMap((m) => (m.id === null ? [] : [m.id])), ...input.removed.map((r) => r.id)].sort();
    if (sent.join('\n') !== active.map((m) => m.id).sort().join('\n')) throw refuse('members_mismatch');
    if (!own && !input.members.length && input.new_no === null) throw refuse('nothing_to_save');

    const no = input.new_no;
    let share = false;
    let use: ReturnType<typeof numberUse> | null = null;
    if (no !== null) {
      if (numberOf(house) !== null) throw refuse('number_locked');
      use = numberUse(house, no, input.members.length > 0);
      if (use.used && input.share === null) throw refuse('number_taken');
      if (input.share && !use.can_share) throw refuse('cannot_share');
      share = input.share ?? false;
    }
    const join = share ? use!.others.find((id) => homes.get(id)!.members.length > 0) : undefined;
    const type = input.house_type.trim();
    if (type ? !HOUSE_TYPES.includes(type) : !own && !join) throw refuse('invalid:house_type:0');

    // Nothing is refused from here on.
    const thisYear = new Date().getFullYear();
    const list = input.members.map((m, i): Member => {
      const before = active.find((x) => x.id === m.id);
      const birth_year = m.age_changed ? m.birth_year : (before?.birth_year ?? null);
      return {
        id: before?.id ?? `new#${++made}`,
        seq: i + 1,
        full_name: m.full_name.trim(),
        sex: m.sex,
        birth_year,
        age: !m.age_changed ? (before?.age ?? null) : birth_year !== null ? thisYear - birth_year : m.age,
        chronic_disease: some(m.chronic_disease),
        disability: some(m.disability),
      };
    });

    let id = ownId;
    let home = own;
    let version = own?.version ?? 0;
    let created = false;
    if (!home && !join) {
      id = `hh-new-${++made}`;
      home = { no: numberOf(house), type, version: 1, updated_at: null, updated_by_name: null, members: [] };
      homes.set(id, home);
      for (const x of map.houses) if (x.id === house.id || (house.no !== null && x.no === house.no)) homeOf.set(x.id, id);
      created = true;
    } else if (home && type) home.type = type;
    if (home) home.members = list;

    let target: Home;
    if (join) {
      target = homes.get(join)!;
      version = Math.max(version, target.version);
      homeOf.set(house.id, join);
      if (home) home.no = null;
      target.no ??= no;
    } else {
      target = home!;
      if (share) {
        for (const other of use!.others) {
          for (const x of housesOf(other)) homeOf.set(x, id!);
          version = Math.max(version, homes.get(other)!.version);
          homes.get(other)!.no = null;
          created = false;
        }
        for (const x of use!.loose) homeOf.set(x.id, id!);
      }
      if (no !== null) target.no = no;
    }
    if (no !== null) added.set(house.id, no);
    target.version = created ? 1 : version + 1;
    target.updated_at = new Date().toISOString();
    target.updated_by_name = who();
    return household(house);
  }

  return {
    fake: true,
    async summary() {
      const s = { total: 0, children: 0, working: 0, elderly: 0, unknown_age: 0 };
      for (const { age } of [...homes.values()].flatMap((h) => h.members)) {
        s.total++;
        s[age === null ? 'unknown_age' : age < 15 ? 'children' : age < 60 ? 'working' : 'elderly']++;
      }
      return s;
    },
    async household(houseId) {
      return household(houseOf(houseId));
    },
    async searchPeople(q, kind) {
      const text = q.trim();
      if (text.length < 2) return [];
      return map.houses.flatMap((h) => {
        const matched_names = household(h)
          .members.filter((m) => (kind === 'name' ? m.full_name : m.chronic_disease)?.includes(text))
          .map((m) => m.full_name);
        return matched_names.length ? [{ house_id: h.id, house_no: numberOf(h), matched_names }] : [];
      });
    },
    async save(input) {
      return save(input);
    },
    async checkHouseNo(houseId, no, hasMembers) {
      const { used, can_share } = numberUse(houseOf(houseId), no, hasMembers);
      return { used, can_share };
    },
    async houseTypes() {
      return [...HOUSE_TYPES];
    },
    async houseNumbers() {
      return [...added].map(([house_id, house_no]) => ({ house_id, house_no })).sort((a, b) => a.house_id.localeCompare(b.house_id));
    },
  };
}
