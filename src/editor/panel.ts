/** The side panel: the form for what is selected, and the checking summary. */
import { HOUSE_TYPES, LANDMARK_TYPES, MARKS, type HouseType, type LandmarkType, type MapData, type Mark } from '../map/types.ts';
import { duplicateNumbers, mapStats, normalizeNo } from '../map/validate.ts';
import type { Selection } from './draw.ts';
import * as ops from './ops.ts';

const HOUSE_NAMES: Record<HouseType, string> = { house: 'บ้าน', shop: 'ร้านค้า', rowhouse: 'ตึกแถว (ห้อง)', clinic: 'คลินิก', salon: 'ร้านเสริมสวย' };
const PLACE_NAMES: Record<LandmarkType, string> = { school: 'โรงเรียน', temple: 'วัด', bank: 'ธนาคาร', bridge: 'สะพาน', banana: 'สวนกล้วย', sugarcane: 'ไร่อ้อย' };
const MARK_NAMES: Record<Mark, string> = { village_head: 'บ้านผู้ใหญ่บ้าน', volunteer: 'บ้าน อสม.' };

type Child = Node | string;
function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, unknown> = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

export type Panel = {
  data(): MapData;
  change(next: MapData): void;
  /** Show a message that stays when the form is rebuilt. */
  warn(message: string): void;
  /** Change the data and drop the selection (after a delete). */
  remove(next: MapData): void;
  newRoad(): [number, number][] | null;
  startRoad(): void;
  finishRoad(): void;
  removePoint(): void;
  placeType: LandmarkType;
};

function choose<T extends string>(names: Record<T, string>, keys: readonly T[], value: T, onPick: (v: T) => void) {
  const select = el('select', {}, ...keys.map((k) => el('option', { value: k }, names[k])));
  select.value = value;
  select.addEventListener('change', () => onPick(select.value as T));
  return select;
}

function text(value: string, onChange: (v: string, input: HTMLInputElement) => void) {
  const input = el('input', { value, autocomplete: 'off' });
  input.addEventListener('change', () => onChange(input.value, input));
  return input;
}

const button = (label: string, onClick: () => void, className = '') => {
  const b = el('button', { type: 'button', className }, label);
  b.addEventListener('click', onClick);
  return b;
};

export function renderSelection(box: HTMLElement, selection: Selection, mode: string, panel: Panel) {
  box.replaceChildren();
  const data = panel.data();
  if (selection?.kind === 'house') {
    const house = data.houses.find((h) => h.id === selection.id);
    if (!house) return;
    const id = house.id;
    const current = () => panel.data().houses.find((h) => h.id === id)!;
    const error = el('p', { className: 'error' });
    const number = text(house.no ?? '', (value, input) => {
      const no = normalizeNo(value);
      error.textContent = no === undefined ? 'เลขบ้านไม่ถูกต้อง ใช้แบบ 12 หรือ 12/1 (ยังไม่ได้เปลี่ยน)' : '';
      if (no === undefined) return panel.warn(`บ้าน ${id}: เลข "${value}" ไม่ถูกต้อง ยังเป็นเลขเดิม (${current().no ?? 'ไม่มีเลข'})`);
      input.value = no ?? '';
      panel.change(ops.updateHouse(panel.data(), id, { no }));
    });
    box.append(
      el('h2', {}, `บ้าน ${id}`),
      el('label', {}, 'เลขที่ (ว่าง = ไม่มีเลข)', number),
      error,
      el('label', {}, 'ชนิด', choose(HOUSE_NAMES, HOUSE_TYPES, house.type, (type) => panel.change(ops.updateHouse(panel.data(), id, { type })))),
      ...MARKS.map((mark) => {
        const box = el('input', { type: 'checkbox', checked: house.marks.includes(mark) });
        box.addEventListener('change', () => {
          const marks = MARKS.filter((m) => (m === mark ? box.checked : current().marks.includes(m)));
          panel.change(ops.updateHouse(panel.data(), id, { marks }));
        });
        return el('label', {}, box, ` ${MARK_NAMES[mark]}`);
      }),
      el('label', {}, 'ชื่อร้าน (ถ้ามี)', text(house.name ?? '', (name) => panel.change(ops.updateHouse(panel.data(), id, { name: name.trim() })))),
      button('ลบบ้านนี้', () => panel.remove(ops.removeHouse(panel.data(), id)), 'danger'),
    );
    return;
  }
  if (mode === 'place') {
    box.append(el('label', {}, 'แตะที่ว่างเพื่อเพิ่ม', choose(PLACE_NAMES, LANDMARK_TYPES, panel.placeType, (t) => (panel.placeType = t))));
    if (selection?.kind !== 'place') return;
    const i = selection.index;
    const place = data.landmarks[i];
    if (!place) return;
    const patch = (p: Partial<typeof place>) => panel.change(ops.updateLandmark(panel.data(), i, p));
    box.append(
      el('h2', {}, 'สถานที่ที่เลือก'),
      el('label', {}, 'ชื่อ', text(place.name, (name) => patch({ name: name.trim() }))),
      el('label', {}, 'ชนิด', choose(PLACE_NAMES, LANDMARK_TYPES, place.type, (type) => patch({ type }))),
    );
    if (place.w && place.h) {
      const size = (label: string, key: 'w' | 'h') =>
        el('label', {}, label, text(String(place[key]), (value) => {
          if (Number(value) > 0) patch({ [key]: Math.round(Number(value)) });
        }));
      box.append(size('กว้าง', 'w'), size('ลึก', 'h'));
    }
    box.append(button('ลบสถานที่นี้', () => panel.remove(ops.removeLandmark(panel.data(), i)), 'danger'));
    return;
  }
  if (mode === 'road') {
    if (panel.newRoad()) {
      box.append(el('p', {}, 'แตะทีละจุดตามแนวถนน แล้วกดเสร็จ'), button('เสร็จ', panel.finishRoad));
      return;
    }
    box.append(button('เพิ่มเส้นใหม่', panel.startRoad));
    if (selection?.kind !== 'road') {
      box.append(el('p', {}, 'แตะเส้นถนนหรือแม่น้ำเพื่อเลือก'));
      return;
    }
    const i = selection.index;
    const road = data.roads[i];
    box.append(el('h2', {}, i === ops.RIVER ? 'ริมแม่น้ำ' : `ถนนเส้นที่ ${i + 1}`));
    if (road) {
      box.append(
        el('label', {}, 'ชื่อ', text(road.name, (name) => panel.change(ops.updateRoad(panel.data(), i, { name: name.trim() })))),
        el('label', {}, 'ความกว้าง', text(String(road.width), (w) => panel.change(ops.updateRoad(panel.data(), i, { width: Number(w) })))),
      );
    }
    box.append(el('p', {}, 'แตะบนเส้นเพื่อเพิ่มจุด เลือกจุดก่อนแล้วค่อยลากหรือลบ'));
    if (selection.point !== null) box.append(button('ลบจุด', panel.removePoint, 'danger'));
    if (road) box.append(button('ลบเส้น', () => panel.remove(ops.removeRoad(panel.data(), i)), 'danger'));
    return;
  }
  box.append(el('p', {}, 'แตะจุดเพื่อแก้ แตะที่ว่างเพื่อเพิ่มบ้าน จุดที่เลือกอยู่จึงลากย้ายได้'));
}

export function renderStats(box: HTMLElement, data: MapData, passed: string[], goTo: (no: string | null) => void) {
  const stats = mapStats(data);
  const noNumber = data.houses.filter((h) => h.no === null).length;
  box.replaceChildren(
    el('p', {}, `ตรวจแล้ว ${passed.length}/12 โซน`),
    el('p', {}, `หลังคาเรือน ${stats.roofs} · เลขไม่ซ้ำ ${stats.uniqueNumbers} · อสม. ${stats.volunteers}`),
    el('p', {}, 'เลขซ้ำ: ', ...duplicateNumbers(data.houses).map((no) => button(no, () => goTo(no)))),
    el('p', {}, button(`บ้านไม่มีเลข ${noNumber} หลัง (ดูทีละหลัง)`, () => goTo(null))),
  );
}
