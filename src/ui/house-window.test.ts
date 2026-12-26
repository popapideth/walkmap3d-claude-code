import { describe, expect, it } from 'vitest';
import type { Household, Member } from '../data/types.ts';
import type { Anchor } from './anchors.ts';
import { latest } from './dom.ts';
import { windowText } from './house-window.ts';

const house = { id: 'h1', no: '12/1', type: 'house', marks: [] as string[] } as Anchor;
const member: Member = {
  id: 'm1', seq: 1, full_name: 'นายตัวอย่าง สมมติหนึ่ง', sex: 'male', age: 40, birth_year: 1986,
  chronic_disease: null, disability: null,
};
const data = (members: Member[]) => ({ household_id: members.length ? 'x' : null, members }) as Household;

describe('latest', () => {
  it('shows only the answer to the newest call', async () => {
    const wait: Record<string, { resolve(v: string): void; reject(e: Error): void }> = {};
    const shown: string[] = [];
    let failures = 0;
    const call = latest(
      (arg: string) => new Promise<string>((resolve, reject) => (wait[arg] = { resolve, reject })),
      (v) => shown.push(v),
      () => failures++,
    );
    call('a');
    call('b');
    wait.b.resolve('B');
    wait.a.resolve('A');
    await new Promise((r) => setTimeout(r));
    call('c');
    call('d');
    wait.c.reject(new Error('old'));
    wait.d.reject(new Error('new'));
    await new Promise((r) => setTimeout(r));
    expect(shown).toEqual(['B']);
    expect(failures).toBe(1);
  });
});

describe('latest, cancelled', () => {
  it('drops the answer to a call that was cancelled', async () => {
    let answer = (_v: string) => {};
    const shown: string[] = [];
    const call = latest(() => new Promise<string>((r) => (answer = r)), (v) => shown.push(v), () => {});
    call(undefined);
    call.cancel();
    answer('late');
    await new Promise((r) => setTimeout(r));
    expect(shown).toEqual([]);
  });
});

describe('windowText', () => {
  it('says what the place is, in the words of the symbol key', () => {
    const kinds = (type: string, marks: string[]) =>
      windowText({ ...house, type, marks } as Anchor, data([]), 1).kinds.map((k) => [k.icon, k.label]);
    expect(kinds('house', [])).toEqual([]); // an ordinary home needs no saying
    expect(kinds('shop', [])).toEqual([['shop', 'ร้านค้า']]);
    expect(kinds('salon', [])).toEqual([['salon', 'ร้านเสริมสวย']]);
    expect(kinds('house', ['volunteer'])).toEqual([['volunteer', 'บ้าน อสม.']]);
    expect(kinds('house', ['village_head'])).toEqual([['village_head', 'บ้านผู้ใหญ่บ้าน หมู่ 11']]);
    expect(kinds('shop', ['volunteer'])).toEqual([['volunteer', 'บ้าน อสม.'], ['shop', 'ร้านค้า']]);
  });
  it('names the house by its number', () => {
    expect(windowText(house, data([member]), 1).title).toBe('บ้านเลขที่ 12/1');
    expect(windowText({ ...house, no: null }, data([]), 0).title).toBe('บ้านไม่มีเลขที่');
  });
  it('says when the number is on two houses', () => {
    expect(windowText(house, data([member]), 2).notes).toEqual(['บ้านเลขที่นี้มี 2 หลังในแผนที่']);
    expect(windowText(house, data([member]), 1).notes).toEqual([]);
  });
  it('writes each member, with no disease as ไม่มี and no disability line', () => {
    const text = windowText(house, data([member]), 1);
    expect(text.count).toBe(1);
    expect(text.members).toEqual([{
      heading: 'คนที่ 1 : นายตัวอย่าง สมมติหนึ่ง', icon: 'man',
      lines: ['อายุ : 40 ปี  |  เพศ : ชาย', 'โรคประจำตัว : ไม่มี'],
    }]);
  });
  it('writes a disability, and unknown age and sex', () => {
    const m = { ...member, sex: null, age: null, chronic_disease: 'หอบหืด', disability: 'ทางการได้ยิน' };
    expect(windowText(house, data([m]), 1).members[0]).toEqual({
      heading: 'คนที่ 1 : นายตัวอย่าง สมมติหนึ่ง', icon: 'unknown',
      lines: ['อายุ : ไม่ระบุ  |  เพศ : ไม่ระบุ', 'โรคประจำตัว : หอบหืด', 'ความพิการ : ทางการได้ยิน'],
    });
  });
  it('writes a baby as under one year, not 0', () => {
    expect(windowText(house, data([{ ...member, age: 0 }]), 1).members[0].lines[0]).toBe('อายุ : ต่ำกว่า 1 ปี  |  เพศ : ชาย');
  });
  it('says an empty household has no data yet', () => {
    const text = windowText(house, data([]), 1);
    expect(text.empty).toBe('ยังไม่มีข้อมูล');
    expect(text.members).toEqual([]);
  });
});
