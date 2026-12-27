/** The admin's "ส่งออก Excel": the file is made in this browser and kept nowhere on the web. */
import type { SheetData } from 'write-excel-file/browser';
import { COLUMNS } from '../data/columns.ts';
import { adminErrorText } from '../data/errors.ts';
import type { Admin, ExportRow } from '../data/types.ts';
import type { createConfirm } from './confirm.ts';
import { el } from './dom.ts';
import { icon } from './icons.ts';
import { createToast } from './toast.ts';

const WARNING = 'ไฟล์นี้มีข้อมูลสุขภาพ ให้เก็บในคอมของ รพ.สต. เท่านั้น ห้ามส่งต่อ';
const SEX = { male: 'ชาย', female: 'หญิง' };

/** A name is always a text cell, so one that starts with "=" is never a formula. */
const text = (value: string | null) => ({ value: value ?? undefined, type: String });
const count = (value: number | null) => ({ value: value ?? undefined, type: Number });

export function exportSheet(rows: ExportRow[]): SheetData {
  return [
    Object.values(COLUMNS).map((name) => text(name)),
    ...rows.map((r) => [
      text(r.house_no),
      text(r.house_type),
      count(r.seq),
      text(r.full_name),
      count(r.age),
      text(r.sex && SEX[r.sex]),
      text(r.chronic_disease),
      text(r.disability),
    ]),
  ];
}

const WIDTHS = [12, 14, 12, 28, 8, 8, 28, 24].map((width) => ({ width }));

/** The library is fetched only when somebody exports. */
async function library() {
  const { default: write } = await import('write-excel-file/browser');
  return (sheet: SheetData, name: string) => write(sheet, { columns: WIDTHS }).toFile(name);
}

export function mountExport(root: HTMLElement, admin: Admin, popup: ReturnType<typeof createConfirm>, load = library) {
  const button = el('button', 'export');
  button.append(icon('excel'), el('span', '', 'ส่งออก Excel'));
  button.type = 'button';
  button.hidden = true;
  root.append(button);
  const toast = createToast(root);
  let busy = false;
  /** Goes up each time the button is taken away: an export on its way is then dropped. */
  let login = 0;

  const run = async () => {
    busy = button.disabled = true;
    const mine = login;
    try {
      const save = await load();
      const rows = await admin.exportRows();
      // nothing is waited for between this and the file being written
      if (mine !== login) return;
      const d = new Date();
      const two = (n: number) => String(n).padStart(2, '0');
      await save(exportSheet(rows), `ข้อมูลครัวเรือน-${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}.xlsx`);
    } catch (e) {
      if (mine === login) toast(adminErrorText(e), 'bad');
    } finally {
      busy = button.disabled = false;
    }
  };
  button.addEventListener('click', () => {
    if (!busy) popup.ask(WARNING, 'ดาวน์โหลด', 'ไม่ส่งออก', () => void run());
  });

  return {
    show(yes: boolean) {
      if (!yes && !button.hidden) {
        login++;
        popup.close();
      }
      button.hidden = !yes;
    },
  };
}
