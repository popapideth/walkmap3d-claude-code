/** The admin's buttons under a house: put a person back, change a number, split a household. */
import { adminErrorText, DataError } from '../data/errors.ts';
import type { Admin, AdminHouse, Household, RemoveReason } from '../data/types.ts';
import { normalizeNo } from '../map/validate.ts';
import type { createConfirm } from './confirm.ts';
import { el } from './dom.ts';

const REASON: Record<RemoveReason, string> = { moved: 'ย้ายออก', died: 'เสียชีวิต', mistake: 'กรอกผิด' };
/** After these, what is on screen is out of date. */
const STALE = new Set(['version_conflict', 'members_mismatch', 'not_shared', 'number_fixed', 'split_first']);

export function createAdminPanel(
  data: Household,
  info: AdminHouse,
  admin: Admin,
  popup: ReturnType<typeof createConfirm>,
  on: {
    changed(h: Household): void;
    failed(text: string, stale: boolean): void;
    /** False once this panel has left the screen: a late answer asks nothing. */
    live(): boolean;
  },
): HTMLElement {
  const panel = el('section', 'admin');
  const say = el('p', 'say');
  say.setAttribute('role', 'alert');
  let busy = false;

  const button = (className: string, text: string, run: () => void) => {
    const b = el('button', className, text);
    b.type = 'button';
    b.addEventListener('click', () => {
      if (!busy) run();
    });
    return b;
  };
  /** One action at a time. `again` answers a refusal that only needs a yes. */
  const send = (action: () => Promise<Household>, again?: (code: string) => boolean) => {
    if (busy) return;
    busy = true;
    say.textContent = '';
    action().then(
      (h) => on.changed(h), // stays busy: this panel is replaced by the new one
      (e) => {
        busy = false;
        if (!on.live()) return;
        const code = e instanceof DataError ? e.message : '';
        if (again?.(code)) return;
        say.textContent = adminErrorText(e);
        on.failed(adminErrorText(e), STALE.has(code));
      },
    );
  };

  const removed = info.removed.map((r) => {
    const row = el('div', 'removed');
    row.append(
      el('span', '', `${r.full_name} · นำออกแล้ว (${REASON[r.reason]})`),
      button('admin-button', 'กู้คืน', () =>
        popup.ask(`กู้คืน "${r.full_name}" ใช่ไหม`, 'กู้คืน', 'ไม่กู้คืน', () =>
          send(() => admin.restore(info.house_id, info.version, r.id)),
        ),
      ),
    );
    return row;
  });

  /** A button that opens its few fields under itself. */
  const fold = (text: string, fill: (box: HTMLElement, shut: () => void) => void) => {
    const wrap = el('div', 'fold');
    const open = button('admin-button', text, () => {
      const box = el('div', 'admin-box');
      const shut = () => {
        box.remove();
        say.textContent = '';
        open.hidden = false;
      };
      fill(box, shut);
      open.hidden = true;
      wrap.append(box);
    });
    wrap.append(open);
    return wrap;
  };

  const number =
    info.added_no === null
      ? []
      : [
          fold('แก้เลขบ้าน', (box, shut) => {
            const input = el('input');
            input.name = 'new_no';
            input.value = info.added_no!;
            input.autocomplete = 'off';
            const label = el('label', '', 'บ้านเลขที่ใหม่');
            label.append(input);
            const change = (no: string | null, used = false) =>
              send(
                () => admin.changeNumber(info.house_id, info.version, no, used),
                (code) => {
                  if (code !== 'number_taken' || used) return false;
                  popup.ask('เลขนี้มีบ้านอื่นใช้แล้ว ใช้เลขนี้ต่อไหม (จะเป็นคนละครัวเรือน)', 'ใช้เลขนี้', 'ไม่ใช้', () => change(no, true));
                  return true;
                },
              );
            box.append(
              label,
              button('admin-button main', 'บันทึกเลข', () => {
                // Thai digits and spaces are read as the volunteers' form reads them
                const no = normalizeNo(input.value);
                // an empty box is not "take it away": that has its own button, which asks
                if (no === null) return void (say.textContent = 'ใส่เลขใหม่ก่อน ถ้าจะลบเลขให้กดปุ่ม "ลบเลขนี้"');
                if (no === undefined) return void (say.textContent = adminErrorText(new DataError('22023', 'invalid:house_no:0')));
                change(no);
              }),
              button('admin-button', 'ลบเลขนี้', () =>
                popup.ask(`ลบบ้านเลขที่ ${info.added_no} ออกจากบ้านหลังนี้ใช่ไหม`, 'ลบเลข', 'ไม่ลบ', () => change(null)),
              ),
              button('admin-button', 'ยกเลิก', shut),
            );
          }),
        ];

  const split =
    info.split_houses.length === 0
      ? []
      : [
          fold('แยกครัวเรือน', (box, shut) => {
            const pick = (type: string, name: string, words: string) => {
              const input = el('input');
              input.type = type;
              input.name = name;
              const label = el('label', 'pick');
              label.append(input, words);
              return { input, label };
            };
            const houses = info.split_houses.map((h) => {
              const here = h.house_id === info.house_id ? ' (หลังที่เปิดอยู่)' : '';
              return { id: h.house_id, words: `บ้านเลขที่ ${h.house_no}${here}`, ...pick('radio', 'leaving', `บ้านเลขที่ ${h.house_no}${here}`) };
            });
            if (houses.length === 1) houses[0].input.checked = true;
            const people = data.members.map((m) => ({ id: m.id, ...pick('checkbox', 'moving', m.full_name) }));
            box.append(
              el('p', '', houses.length === 1 ? `แยก${houses[0].words}ออกจากครัวเรือนนี้` : 'จะแยกบ้านหลังไหนออก'),
              ...(houses.length === 1 ? [] : houses.map((h) => h.label)),
              ...(people.length ? [el('p', '', 'ติ๊กคนที่ย้ายไปบ้านที่แยกออก'), ...people.map((m) => m.label)] : []),
              button('admin-button main', 'แยกบ้าน', () => {
                const house = houses.find((h) => h.input.checked);
                if (!house) return void (say.textContent = 'เลือกบ้านที่จะแยกก่อน');
                const ids = people.filter((m) => m.input.checked).map((m) => m.id);
                popup.ask(`แยกบ้านออก โดยย้ายไป ${ids.length} คน ใช่ไหม`, 'แยกเลย', 'ไม่แยก', () =>
                  send(() => admin.split(info.house_id, info.version, house.id, ids)),
                );
              }),
              button('admin-button', 'ยกเลิก', shut),
            );
          }),
        ];

  if (removed.length || number.length || split.length) {
    panel.append(el('h3', '', 'เฉพาะผู้ดูแล'), ...removed, ...number, ...split, say);
  }
  return panel;
}
