/** The made-up households behind a pretend login, for when no database is set up. */
import type { MapData } from '../map/types.ts';
import { DataError } from './errors.ts';
import { mockSource } from './mock.ts';
import type { Backend, HouseNumber, MyProfile } from './types.ts';
import { loginEmail } from './username.ts';

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
const KEY = 'walkmap-demo-user';

/** Numbers added by volunteers go on the houses the map has none for. */
export function applyAddedNumbers(map: MapData, added: HouseNumber[]): MapData {
  const numbers = new Map(added.map((n) => [n.house_id, n.house_no]));
  return { ...map, houses: map.houses.map((h) => (h.no === null && numbers.has(h.id) ? { ...h, no: numbers.get(h.id)! } : h)) };
}

/** Any well formed username and any password get in: there is nothing real behind it. */
export function demoBackend(map: MapData, storage: Store): Backend {
  const source = mockSource(map, () => storage.getItem(KEY) ?? '');
  const profile = (): MyProfile | null => {
    const name = storage.getItem(KEY);
    return name ? { display_name: name, role: name === 'admin' ? 'admin' : 'staff' } : null;
  };
  const loggedIn = () => {
    if (!profile()) throw new DataError('42501', 'not_logged_in', 401);
  };
  const asAdmin = () => {
    loggedIn();
    if (profile()!.role !== 'admin') throw new DataError('42501', 'not_admin', 403);
  };
  return {
    fake: true,
    summary: () => source.summary(),
    async household(houseId) {
      loggedIn();
      return source.household(houseId);
    },
    async searchPeople(q, kind) {
      loggedIn();
      return source.searchPeople(q, kind);
    },
    async houseNumbers() {
      return source.houseNumbers();
    },
    async save(input) {
      loggedIn();
      return source.save(input);
    },
    async checkHouseNo(houseId, no, hasMembers) {
      loggedIn();
      return source.checkHouseNo(houseId, no, hasMembers);
    },
    async houseTypes() {
      loggedIn();
      return source.houseTypes();
    },
    async adminHouse(houseId) {
      asAdmin();
      return source.adminHouse(houseId);
    },
    async restore(houseId, version, memberId) {
      asAdmin();
      return source.restore(houseId, version, memberId);
    },
    async changeNumber(houseId, version, no, confirmUsed) {
      asAdmin();
      return source.changeNumber(houseId, version, no, confirmUsed);
    },
    async split(houseId, version, leavingHouseId, memberIds) {
      asAdmin();
      return source.split(houseId, version, leavingHouseId, memberIds);
    },
    async exportRows() {
      asAdmin();
      return source.exportRows();
    },
    async profile() {
      return profile();
    },
    async signIn(username, password) {
      if (!loginEmail(username) || !password) throw new DataError('bad_login', 'bad_login');
      storage.setItem(KEY, username.trim().toLowerCase());
      return profile()!;
    },
    async signOut() {
      storage.removeItem(KEY);
    },
    onSignedOut() {},
  };
}
