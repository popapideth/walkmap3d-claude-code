import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import data from '../../public/data/map.json';
import { demoBackend } from '../data/demo.ts';
import { DataError } from '../data/errors.ts';
import type { Backend, Household } from '../data/types.ts';
import type { MapData } from '../map/types.ts';
import { seen, StubNode, stubDocument } from './dom-stub.ts';
import { createHouseWindow } from './house-window.ts';

const map = data as unknown as MapData;
const wait = () => new Promise((done) => setTimeout(done));

beforeEach(() => {
  seen.scrolled.length = seen.focused.length = 0;
  vi.stubGlobal('document', stubDocument);
  vi.stubGlobal('window', { setTimeout: () => 0 });
  vi.stubGlobal('addEventListener', () => {});
});
afterEach(() => vi.unstubAllGlobals());

/** The made-up data, logged in as `name`, with a count of what the page asks the admin functions. */
async function page(name = 'admin', opts: { admin?: boolean } = {}) {
  const kept = new Map<string, string>();
  const source = demoBackend(structuredClone(map), {
    getItem: (k) => kept.get(k) ?? null,
    setItem: (k, v) => void kept.set(k, v),
    removeItem: (k) => void kept.delete(k),
  });
  await source.signIn(name, 'x');
  const calls: string[] = [];
  for (const fn of ['adminHouse', 'restore', 'changeNumber', 'split'] as const) {
    const real = source[fn] as (...a: unknown[]) => Promise<unknown>;
    (source as Record<string, unknown>)[fn] = (...a: unknown[]) => (calls.push(fn), real(...a));
  }
  const root = new StubNode('body');
  const changed: Household[] = [];
  const w = createHouseWindow(root as unknown as HTMLElement, source, map, () => {}, () => {}, (h) => changed.push(h));
  w.setAdmin(opts.admin ?? name === 'admin');
  const open = async (id: string) => {
    w.open(id);
    await wait();
    await wait();
  };
  /** While the question is up, only its two buttons can be pressed, as on the real page. */
  const answer = (text: string) => {
    const box = root.shown().find((n) => n.tag === 'dialog');
    if (!box) return root.press(text);
    const b = box.shown().find((n) => n.tag === 'button' && n.textContent === text);
    if (!b) throw new Error(`no answer ${text}`);
    b.fire('click');
  };
  const press = async (text: string) => {
    answer(text);
    await wait();
    await wait();
  };
  const text = () => root.textContent;
  return { source, root, w, open, press, answer, text, calls, changed };
}

/** h001 with its first person taken out. */
async function takeOut(source: Backend) {
  const h = await source.household('h001');
  const members = h.members.map((m) => ({
    id: m.id, full_name: m.full_name, sex: m.sex ?? ('male' as const), age_changed: false, age: null, birth_year: null,
    chronic_disease: m.chronic_disease, disability: m.disability,
  }));
  await source.save({
    house_id: 'h001', version: h.version, house_type: h.house_type!, members: members.slice(1),
    removed: [{ id: h.members[0].id, reason: 'moved' }], new_no: null, share: null,
  });
  return h.members[0];
}
const person = (name: string) => ({
  id: null, full_name: name, sex: 'male' as const, age_changed: true, age: 20, birth_year: null, chronic_disease: null, disability: null,
});
const add = async (source: Backend, id: string, no: string, share: boolean | null = null, members = [person('สมมติ ง')]) => {
  const h = await source.household(id);
  return source.save({ house_id: id, version: h.version, house_type: h.house_type ?? 'บ้านเดี่ยว', members, removed: [], new_no: no, share });
};

describe('the admin buttons', () => {
  it('are not there for staff, and nothing is asked of the admin functions', async () => {
    const p = await page('tester');
    await takeOut(p.source);
    await p.open('h001');
    expect(p.text()).not.toContain('เฉพาะผู้ดูแล');
    expect(p.calls).toEqual([]);
  });

  it('list who was taken out and put them back once confirmed', async () => {
    const p = await page();
    const gone = await takeOut(p.source);
    await p.open('h001');
    expect(p.text()).toContain(`${gone.full_name} · นำออกแล้ว (ย้ายออก)`);
    await p.press('กู้คืน');
    expect(p.calls).not.toContain('restore');
    await p.press('กู้คืน'); // the box's own button
    expect(p.calls).toContain('restore');
    expect(p.text()).not.toContain('นำออกแล้ว');
    expect(p.changed.at(-1)!.members.map((m) => m.full_name)).toContain(gone.full_name);
  });

  it('change only a number that was added, and ask before using a taken one', async () => {
    const p = await page();
    await p.open('h001');
    expect(p.text()).not.toContain('แก้เลขบ้าน');
    await add(p.source, 'h133', '9999');
    await p.open('h133');
    await p.press('แก้เลขบ้าน');
    const taken = (await p.source.household('h001')).house_no!;
    p.root.enter('new_no', taken);
    await p.press('บันทึกเลข');
    expect(p.text()).toContain('เลขนี้มีบ้านอื่นใช้แล้ว ใช้เลขนี้ต่อไหม');
    expect(p.changed).toEqual([]);
    await p.press('ใช้เลขนี้');
    expect(p.changed.at(-1)!.house_no).toBe(taken);
  });

  it('say what is wrong with a number and keep it in the box', async () => {
    const p = await page();
    await add(p.source, 'h133', '9999');
    await p.open('h133');
    await p.press('แก้เลขบ้าน');
    p.root.enter('new_no', '012');
    await p.press('บันทึกเลข');
    expect(p.text()).toContain('บ้านเลขที่ไม่ถูกต้อง');
    expect(p.root.fields('new_no')[0].value).toBe('012');
  });

  it('do not take a number away for an empty box, and take Thai digits', async () => {
    const p = await page();
    await add(p.source, 'h133', '9999');
    await p.open('h133');
    await p.press('แก้เลขบ้าน');
    p.root.enter('new_no', '  ');
    await p.press('บันทึกเลข');
    expect(p.calls).not.toContain('changeNumber');
    expect(p.text()).toContain('ใส่เลขใหม่ก่อน');
    p.root.enter('new_no', '๙๙๙๘ /๑');
    await p.press('บันทึกเลข');
    expect(p.changed.at(-1)!.house_no).toBe('9998/1');
  });

  it('show nothing when an action is answered after the login ended', async () => {
    const p = await page();
    const gone = await takeOut(p.source);
    await p.open('h001');
    const real = p.source.restore;
    let answer = () => {};
    p.source.restore = async (...a) => {
      await new Promise<void>((done) => (answer = done));
      return real(...a);
    };
    await p.press('กู้คืน');
    await p.press('กู้คืน');
    p.w.setAdmin(false);
    p.w.close();
    p.source.household = async () => {
      throw new DataError('42501', 'not_logged_in', 401);
    };
    await p.open('h001');
    answer();
    await wait();
    await wait();
    expect(p.text()).toContain('กรุณาเข้าสู่ระบบ');
    expect(p.text()).not.toContain(gone.full_name);
    expect(p.changed).toHaveLength(1); // the map still follows what was saved
  });

  it('take a number away once confirmed', async () => {
    const p = await page();
    await add(p.source, 'h133', '9999');
    await p.open('h133');
    await p.press('แก้เลขบ้าน');
    await p.press('ลบเลขนี้');
    expect(p.changed).toEqual([]);
    await p.press('ลบเลข');
    expect(p.changed.at(-1)!.house_no).toBeNull();
  });

  it('split only households joined from the page, sending who was ticked', async () => {
    const p = await page();
    await p.open('h001');
    expect(p.text()).not.toContain('แยกครัวเรือน');
    const home = await p.source.household('h001');
    await add(p.source, 'h133', home.house_no!, true, []);
    await p.open('h001');
    await p.press('แยกครัวเรือน');
    const boxes = p.root.fields('moving');
    expect(boxes).toHaveLength(home.members.length);
    boxes[0].checked = true;
    await p.press('แยกบ้าน');
    await p.press('แยกเลย');
    expect((await p.source.household('h133')).members.map((m) => m.full_name)).toEqual([home.members[0].full_name]);
    expect(p.text()).not.toContain('แยกครัวเรือน');
  });

  it('are not there while the form is open', async () => {
    const p = await page();
    await takeOut(p.source);
    await p.open('h001');
    await p.press('แก้ไขข้อมูล');
    expect(p.text()).not.toContain('เฉพาะผู้ดูแล');
  });

  it('do nothing on a second press while the first is on its way', async () => {
    const p = await page();
    await takeOut(p.source);
    await p.open('h001');
    p.root.press('กู้คืน');
    p.answer('กู้คืน');
    p.root.press('กู้คืน'); // the row's button again, before the answer
    await wait();
    expect(p.calls.filter((c) => c === 'restore')).toHaveLength(1);
    expect(p.root.shown().filter((n) => n.tag === 'dialog')).toEqual([]);
  });

  it('show nothing when the answer is late for another house or a closed window', async () => {
    const p = await page();
    await takeOut(p.source);
    p.w.open('h001');
    p.w.open('h002');
    await wait();
    await wait();
    expect(p.text()).not.toContain('นำออกแล้ว');
    p.w.open('h001');
    p.w.close();
    await wait();
    await wait();
    expect(p.text()).toBe('');
  });

  it('go with the login, with the question and the names', async () => {
    const p = await page();
    const gone = await takeOut(p.source);
    await p.open('h001');
    await p.press('กู้คืน');
    p.w.setAdmin(false);
    expect(p.text()).not.toContain(gone.full_name);
    expect(p.root.shown().filter((n) => n.tag === 'dialog')).toEqual([]);
  });

  it('say so and load again when somebody else saved first', async () => {
    const p = await page();
    await takeOut(p.source);
    await p.open('h001');
    p.source.restore = async () => {
      p.calls.push('restore');
      throw new DataError('P0001', 'version_conflict', 400);
    };
    const before = p.calls.filter((c) => c === 'adminHouse').length;
    await p.press('กู้คืน');
    await p.press('กู้คืน');
    expect(p.text()).toContain('มีการบันทึกบ้านนี้ไปแล้ว');
    expect(p.calls.filter((c) => c === 'adminHouse').length).toBe(before + 1);
    expect(p.changed).toEqual([]);
  });
});
