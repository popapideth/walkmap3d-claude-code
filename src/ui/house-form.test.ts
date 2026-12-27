import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import data from '../../public/data/map.json';
import { DataError } from '../data/errors.ts';
import type { Backend, Household, SaveInput } from '../data/types.ts';
import type { MapData } from '../map/types.ts';
import { houseAnchors } from './anchors.ts';
import { seen, StubNode, stubDocument } from './dom-stub.ts';
import { createHouseForm } from './house-form.ts';
import { createHouseWindow } from './house-window.ts';

const map = data as unknown as MapData;
const numbered = houseAnchors(map).find((a) => a.id === 'h001')!;
const bare = houseAnchors(map).find((a) => a.no === null)!;

const home = (over: Partial<Household> = {}): Household => ({
  house_id: 'h001',
  household_id: 'hh1',
  house_no: numbered.no,
  house_type: 'บ้านเดี่ยว',
  version: 1,
  updated_at: null,
  updated_by_name: null,
  shared_house_ids: ['h001'],
  members: [
    {
      id: 'm1',
      seq: 1,
      full_name: 'สมมติ หนึ่ง',
      sex: 'female',
      age: 45,
      birth_year: 1981,
      chronic_disease: null,
      disability: null,
    },
  ],
  ...over,
});
const empty = () =>
  home({ house_id: bare.id, household_id: null, house_no: null, house_type: null, version: null, shared_house_ids: [], members: [] });

const wait = () => new Promise((done) => setTimeout(done));

function backend(over: Partial<Backend> = {}) {
  const sent: SaveInput[] = [];
  const source = {
    fake: true,
    household: async () => home(),
    houseTypes: async () => ['บ้านเดี่ยว', 'ห้องแถว'],
    checkHouseNo: async () => ({ used: false, can_share: false }),
    save: async (input: SaveInput) => {
      sent.push(input);
      return home({ version: 2 });
    },
    ...over,
  } as unknown as Backend;
  return { source, sent };
}

beforeEach(() => {
  seen.scrolled.length = 0;
  seen.focused.length = 0;
  vi.stubGlobal('document', stubDocument);
  vi.stubGlobal('window', { setTimeout: () => 0 });
  vi.stubGlobal('addEventListener', () => {});
});
afterEach(() => vi.unstubAllGlobals());

async function form(source: Backend, house = numbered, opened = home()) {
  const events = { saved: [] as Household[], cancelled: 0 };
  const made = createHouseForm(house, opened, source, {
    saved: (h) => events.saved.push(h),
    cancel: () => events.cancelled++,
  });
  await wait(); // the house types
  return { page: made.element as unknown as StubNode, made, events };
}

describe('the form', () => {
  it('saves what was typed and reports it', async () => {
    const b = backend();
    const f = await form(b.source);
    f.page.enter('name', 'สมมติ สอง');
    f.page.press('บันทึก');
    await wait();
    expect(b.sent[0].members[0]).toMatchObject({ id: 'm1', full_name: 'สมมติ สอง', age_changed: false });
    expect(f.events.saved).toHaveLength(1);
  });

  it('two presses of save make one request', async () => {
    let calls = 0;
    const f = await form(backend({ save: () => (calls++, new Promise<Household>(() => {})) }).source);
    f.page.press('บันทึก');
    f.page.press('บันทึก');
    expect(f.page.button('กำลังบันทึก')!.disabled).toBe(true);
    expect(calls).toBe(1);
  });

  it('a failed save keeps what was typed', async () => {
    const f = await form(backend({ save: async () => Promise.reject(new DataError('', 'Failed to fetch', 0)) }).source);
    f.page.enter('name', 'สมมติ สอง');
    f.page.press('บันทึก');
    await wait();
    expect(f.page.fields('name')[0].value).toBe('สมมติ สอง');
    expect(f.page.textContent).toContain('ยังไม่ได้บันทึก ลองใหม่อีกครั้ง');
    expect(f.made.dirty()).toBe(true);
    expect(f.page.button('บันทึก')!.disabled).toBe(false);
  });

  it('locks the fields while a save is on its way, and opens them again if it fails', async () => {
    let fail = (_e: Error) => {};
    const f = await form(backend({ save: () => new Promise<Household>((_, reject) => (fail = reject)) }).source);
    const locked = () => {
      for (let node = f.page.fields('name')[0].parent; node; node = node.parent) if (node.disabled) return true;
      return false;
    };
    expect(locked()).toBe(false);
    f.page.press('บันทึก');
    expect(locked()).toBe(true);
    fail(new Error('lost'));
    await wait();
    expect(locked()).toBe(false);
  });

  it('can load the house types again without losing what was typed', async () => {
    let tries = 0;
    const source = backend({
      houseTypes: async () => (tries++ ? ['บ้านเดี่ยว'] : Promise.reject(new Error('offline'))),
    }).source;
    const f = await form(source, bare, empty());
    f.page.enter('name', 'สมมติ สอง');
    expect(f.page.textContent).toContain('โหลดประเภทบ้านไม่ได้');
    f.page.press('ลองใหม่');
    await wait();
    expect(f.page.textContent).not.toContain('โหลดประเภทบ้านไม่ได้');
    expect(f.page.fields('houseType')[0].textContent).toContain('บ้านเดี่ยว');
    expect(f.page.fields('name')[0].value).toBe('สมมติ สอง');
  });

  it('pressing save asks for the house types again if they never came', async () => {
    let tries = 0;
    const f = await form(backend({ houseTypes: async () => (tries++, Promise.reject(new Error('offline'))) }).source, bare, empty());
    f.page.press('บันทึก');
    await wait();
    expect(tries).toBe(2);
  });

  it('shows what is missing and sends nothing', async () => {
    const b = backend();
    const f = await form(b.source);
    f.page.enter('name', ' ');
    f.page.press('บันทึก');
    await wait();
    expect(f.page.textContent).toContain('ใส่ชื่อ-นามสกุล');
    expect(b.sent).toEqual([]);
  });

  it('typing an age empties the birth year box, and emptying it brings the year back', async () => {
    const f = await form(backend().source);
    expect(f.page.fields('birthYear')[0].value).toBe('2524');
    f.page.enter('age', '50');
    expect(f.page.fields('birthYear')[0].value).toBe('');
    f.page.enter('age', '');
    expect(f.page.fields('birthYear')[0].value).toBe('2524');
    expect(f.made.dirty()).toBe(false);
  });

  it('asks why a member leaves, and can bring them back', async () => {
    const b = backend();
    const f = await form(b.source);
    f.page.press('นำออก');
    f.page.press('เสียชีวิต');
    expect(f.page.fields('name')).toEqual([]);
    f.page.press('เอากลับ');
    expect(f.page.fields('name')).toHaveLength(1);
    f.page.press('นำออก');
    f.page.press('ย้ายออก');
    f.page.press('บันทึก');
    await wait();
    expect(b.sent[0]).toMatchObject({ members: [], removed: [{ id: 'm1', reason: 'moved' }] });
  });

  it('takes a member out from the same button that asked, without a choice among the reasons', async () => {
    const f = await form(backend().source);
    f.page.press('นำออก');
    expect(f.page.textContent).not.toContain('ไม่นำออก');
    f.page.press('ยกเลิก');
    expect(f.page.textContent).not.toContain('นำออกเพราะอะไร');
    expect(f.events.cancelled).toBe(0);
  });

  it('says ไม่มี for disease until one is chosen, and can clear them all', async () => {
    const f = await form(backend().source);
    const pressed = (text: string) => f.page.button(text)!.getAttribute('aria-pressed');
    expect(pressed('ไม่มี')).toBe('true');
    f.page.press('เบาหวาน');
    f.page.enter('otherDisease', 'โรคสมมติ');
    expect(pressed('ไม่มี')).toBe('false');
    f.page.press('ไม่มี');
    expect([pressed('ไม่มี'), pressed('เบาหวาน'), f.page.fields('otherDisease')[0].value]).toEqual(['true', 'false', '']);
    expect(f.made.dirty()).toBe(false);
    expect(f.page.fields('disability')[0].placeholder).toBe('ไม่มี');
  });

  it('marks what must be filled in, until it is', async () => {
    const f = await form(backend().source, bare, empty());
    const marks = () => f.page.shown().filter((n) => n.className === 'need').length;
    expect(marks()).toBe(3); // the type of house, the name, the sex
    f.page.enter('name', 'สมมติ');
    expect(marks()).toBe(2);
    f.page.shown().find((n) => n.textContent === 'ชาย')!.children[0].fire('change');
    const type = f.page.fields('houseType')[0];
    type.value = 'บ้านเดี่ยว';
    type.fire('change');
    expect(marks()).toBe(0);
  });

  it('goes to the first field that is wrong', async () => {
    const f = await form(backend().source);
    f.page.press('เพิ่มสมาชิก');
    f.page.enter('age', '5', 1);
    f.page.press('บันทึก');
    await wait();
    expect(seen.focused.at(-1)).toBe(f.page.fields('name')[1]);
    expect(seen.scrolled.at(-1)!.textContent).toBe('ใส่ชื่อ-นามสกุล');
  });

  it('brings a new card, and the question about a used number, into view', async () => {
    const b = backend({ checkHouseNo: async () => ({ used: true, can_share: false }) });
    const f = await form(b.source, bare, empty());
    f.page.press('เพิ่มสมาชิก');
    expect(seen.scrolled.at(-1)!.textContent).toContain('คนที่ 2');
    f.page.enter('newNo', '5');
    const type = f.page.fields('houseType')[0];
    type.value = 'บ้านเดี่ยว';
    type.fire('change');
    f.page.press('บันทึก');
    await wait();
    expect(seen.scrolled.at(-1)!.textContent).toContain('เลขนี้มีบ้านอื่นใช้แล้ว');
  });

  it('shows the words that ask for a type of house, but they cannot be picked', async () => {
    const f = await form(backend().source);
    const first = f.page.fields('houseType')[0].children[0];
    expect([first.textContent, first.disabled]).toEqual(['เลือกประเภทบ้าน', true]);
  });

  it('adds a member with diseases', async () => {
    const b = backend();
    const f = await form(b.source);
    f.page.press('เพิ่มสมาชิก');
    f.page.enter('name', 'สมมติ ใหม่', 1);
    f.page.shown().filter((n) => n.textContent === 'ชาย')[1].children[0].fire('change');
    f.page.shown().filter((n) => n.tag === 'button' && n.textContent === 'เบาหวาน')[1].fire('click');
    f.page.enter('otherDisease', 'โรคสมมติ', 1);
    f.page.press('บันทึก');
    await wait();
    expect(b.sent[0].members[1]).toMatchObject({ id: null, sex: 'male', chronic_disease: 'เบาหวาน, โรคสมมติ' });
  });

  it('asks before using a number another house has', async () => {
    const b = backend({ checkHouseNo: async () => ({ used: true, can_share: false }) });
    const f = await form(b.source, bare, empty());
    f.page.enter('newNo', '5');
    const type = f.page.fields('houseType')[0];
    type.value = 'บ้านเดี่ยว';
    type.fire('change');
    f.page.press('บันทึก');
    await wait();
    expect(b.sent).toEqual([]);
    expect(f.page.textContent).toContain('เลขนี้มีบ้านอื่นใช้แล้ว');
    expect(f.page.fields('share').map((r) => [r.checked, r.disabled])).toEqual([[true, false], [false, true]]);
    f.page.press('ยืนยันและบันทึก');
    await wait();
    expect(b.sent[0]).toMatchObject({ new_no: '5', share: false });
  });

  it('shows the newer data when somebody saved first', async () => {
    const newer = home({ version: 9 });
    newer.members[0].full_name = 'สมมติ คนอื่นแก้';
    const b = backend({
      save: async () => Promise.reject(new DataError('P0001', 'version_conflict', 400)),
      household: async () => newer,
    });
    const f = await form(b.source);
    f.page.enter('name', 'สมมติ สอง');
    f.page.press('บันทึก');
    await wait();
    expect(f.page.textContent).toContain('มีการบันทึกบ้านนี้ไปแล้ว');
    expect(f.page.fields('name')[0].value).toBe('สมมติ คนอื่นแก้');
    expect(f.made.dirty()).toBe(false);
  });
});

describe('the window while editing', () => {
  async function editing() {
    const root = new StubNode('body');
    const b = backend();
    const shown: Household[] = [];
    const w = createHouseWindow(root as unknown as HTMLElement, b.source, map, () => {}, () => {}, (h) => shown.push(h));
    w.open('h001');
    await wait();
    root.press('แก้ไขข้อมูล');
    await wait();
    return { root, w, b, shown };
  }

  it('says which house is being edited', async () => {
    const { root, w } = await editing();
    expect(root.textContent).toContain(`กำลังแก้: บ้านเลขที่ ${numbered.no}`);
    expect(w.editing()).toBe(true);
  });

  it('open of the same house while editing keeps the form', async () => {
    const { root, w } = await editing();
    root.enter('name', 'สมมติ สอง');
    w.open('h001');
    w.reload();
    await wait();
    expect(root.fields('name')[0].value).toBe('สมมติ สอง');
  });

  it('leaves at once when nothing was typed', async () => {
    const { root, w } = await editing();
    let went = 0;
    w.leave(() => went++);
    expect(went).toBe(1);
    expect(root.button('ทิ้ง')).toBeUndefined();
  });

  it('asks in a box of its own before dropping what was typed', async () => {
    const { root, w } = await editing();
    root.enter('name', 'สมมติ สอง');
    let went = 0;
    w.leave(() => went++);
    expect(root.textContent).toContain('ยังไม่ได้บันทึก ทิ้งสิ่งที่กรอกไหม');
    root.press('กรอกต่อ');
    expect([went, w.editing(), root.button('กรอกต่อ')]).toEqual([0, true, undefined]);
    expect(root.fields('name')[0].value).toBe('สมมติ สอง');
    w.leave(() => went++);
    root.press('ทิ้ง');
    expect([went, w.editing()]).toEqual([1, false]);
  });

  it('asks the same way from the cancel button', async () => {
    const { root, w } = await editing();
    root.enter('name', 'สมมติ สอง');
    root.press('ยกเลิก');
    expect(w.editing()).toBe(true);
    root.press('ทิ้ง');
    expect(w.editing()).toBe(false);
  });

  it('goes back to the view after a save', async () => {
    const { root, w, shown } = await editing();
    root.press('บันทึก');
    await wait();
    expect(w.editing()).toBe(false);
    expect(shown).toHaveLength(1);
    expect(root.textContent).toContain('บันทึกแล้ว');
  });
});
