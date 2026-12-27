import readExcelFile from 'read-excel-file/node';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import writeExcelFile from 'write-excel-file/node';
import type { Admin, ExportRow } from '../data/types.ts';
import { createConfirm } from './confirm.ts';
import { StubNode, stubDocument } from './dom-stub.ts';
import { exportSheet, mountExport } from './export.ts';

const wait = () => new Promise((done) => setTimeout(done));
const row: ExportRow = {
  house_no: '12/1', house_type: 'บ้านเดี่ยว', seq: 1, full_name: '=1+1', sex: 'female', age: 0,
  chronic_disease: '@หอบหืด', disability: null,
};

describe('the Excel file', () => {
  it('has the columns the import reads, sex in Thai, and nothing where nothing is known', async () => {
    const buffer = await writeExcelFile(exportSheet([row, { ...row, sex: 'male', age: null, house_no: null }])).toBuffer();
    const [{ data }] = (await readExcelFile(buffer)) as unknown as [{ data: unknown[][] }];
    expect(data[0]).toEqual(['บ้านเลขที่', 'ประเภทบ้าน', 'สมาชิกคนที่', 'ชื่อ-นามสกุล', 'อายุ', 'เพศ', 'โรคประจำตัว', 'สถานะความพิการ']);
    expect(data[1]).toEqual(['12/1', 'บ้านเดี่ยว', 1, '=1+1', 0, 'หญิง', '@หอบหืด', null]);
    expect(data[2].slice(0, 6)).toEqual([null, 'บ้านเดี่ยว', 1, '=1+1', null, 'ชาย']);
  });

  it('keeps text that looks like a formula as text', () => {
    const cells = exportSheet([row])[1];
    for (const i of [0, 1, 3, 5, 6, 7]) expect((cells[i] as { type: unknown }).type).toBe(String);
  });
});

describe('the export button', () => {
  beforeEach(() => {
    vi.stubGlobal('document', stubDocument);
    vi.stubGlobal('window', { setTimeout: () => 0 });
  });
  afterEach(() => vi.unstubAllGlobals());

  function mount() {
    const root = new StubNode('body');
    let asked = 0;
    let answer: (rows: ExportRow[]) => void = () => {};
    const admin = { exportRows: () => (asked++, new Promise<ExportRow[]>((done) => (answer = done))) } as unknown as Admin;
    const files: string[] = [];
    const made = mountExport(root as unknown as HTMLElement, admin, createConfirm(root as unknown as HTMLElement), async () => async (_, name) => {
      files.push(name);
    });
    const box = () => root.shown().find((n) => n.tag === 'dialog');
    return { root, made, files, box, asked: () => asked, give: () => answer([row]) };
  }

  it('is there only for an admin', () => {
    const a = mount();
    expect(a.root.button('ส่งออก Excel')).toBeUndefined();
    a.made.show(true);
    expect(a.root.button('ส่งออก Excel')).toBeDefined();
    expect(a.root.button('ส่งออก Excel')!.children[0].getAttribute('class')).toBe('icon'); // the sheet beside the words
    a.made.show(false);
    expect(a.root.button('ส่งออก Excel')).toBeUndefined();
  });

  it('fetches nothing until the warning is accepted, and one file at a time', async () => {
    const a = mount();
    a.made.show(true);
    a.root.press('ส่งออก Excel');
    expect(a.box()!.textContent).toContain('ไฟล์นี้มีข้อมูลสุขภาพ');
    expect(a.asked()).toBe(0);
    a.box()!.press('ดาวน์โหลด');
    a.root.press('ส่งออก Excel');
    expect(a.box()).toBeUndefined();
    await wait(); // the library first, then the rows
    a.give();
    await wait();
    expect(a.asked()).toBe(1);
    expect(a.files).toHaveLength(1);
    expect(a.files[0]).toMatch(/^ข้อมูลครัวเรือน-\d{4}-\d{2}-\d{2}\.xlsx$/);
  });

  it('writes no file when the login ended while the library was being fetched', async () => {
    const root = new StubNode('body');
    const files: string[] = [];
    let loaded = () => {};
    const admin = { exportRows: async () => [row] } as unknown as Admin;
    const made = mountExport(root as unknown as HTMLElement, admin, createConfirm(root as unknown as HTMLElement), () =>
      new Promise((done) => (loaded = () => done(async (_: unknown, name: string) => void files.push(name)))),
    );
    made.show(true);
    root.press('ส่งออก Excel');
    root.shown().find((n) => n.tag === 'dialog')!.press('ดาวน์โหลด');
    await wait();
    made.show(false);
    loaded();
    await wait();
    expect(files).toEqual([]);
  });

  it('writes no file when the login ended on the way, and closes its question', async () => {
    const a = mount();
    a.made.show(true);
    a.root.press('ส่งออก Excel');
    a.box()!.press('ดาวน์โหลด');
    await wait();
    a.made.show(false);
    a.give();
    await wait();
    expect(a.files).toEqual([]);
    a.made.show(true);
    a.root.press('ส่งออก Excel');
    a.made.show(false);
    expect(a.box()).toBeUndefined();
  });
});
