/** What is always on screen: the name of the system, the symbol key and the number of roofs. */
import type { MapData } from '../map/types.ts';
import { el } from './dom.ts';
import { icon, type IconName } from './icons.ts';
import { isPhone } from './search-box.ts';

/** Temple, bank and school are landmarks, so every entry in `houses` is a roof to count. */
export const roofCount = (map: MapData) => map.houses.length;

export const LEGEND: [IconName, string][] = [
  ['temple', 'วัด'], ['bank', 'ธนาคาร'], ['volunteer', 'บ้าน อสม.'], ['village_head', 'บ้านผู้ใหญ่บ้าน หมู่ 11'],
  ['shop', 'ร้านค้า'], ['school', 'โรงเรียน'], ['house', 'บ้าน'], ['rowhouse', 'ตึกแถว'], ['clinic', 'คลินิก'],
  ['salon', 'ร้านเสริมสวย'],
];

/** The key starts folded on a phone, where it would cover the school. */
export const legendOpen = (width: number, height: number) => !isPhone(width, height);

export function mountChrome(root: HTMLElement, map: MapData) {
  const head = el('header', 'title');
  head.append(
    el('h1', '', 'แผนที่ข้อมูลสุขภาพชุมชน'),
    el('p', '', 'บ้านท่าชัยใหม่ หมู่ที่ 11'),
    el('p', '', 'โรงพยาบาลส่งเสริมสุขภาพตำบลท่าชัย'),
  );

  const legend = el('details', 'legend');
  legend.open = legendOpen(innerWidth, innerHeight);
  const list = el('ul');
  for (const [name, label] of LEGEND) {
    const item = el('li');
    item.append(icon(name), el('span', '', label));
    list.append(item);
  }
  legend.append(el('summary', '', 'สัญลักษณ์'), list);
  root.append(head, legend);

  const n = roofCount(map);
  const count = el('div', 'roofs');
  count.setAttribute('role', 'note');
  count.setAttribute('aria-label', `จำนวนหลังคาเรือน ${n} หลัง`);
  count.append(icon('house'), el('span', 'wide', 'จำนวนหลังคาเรือน'), el('strong', '', String(n)), el('span', 'wide', 'หลัง'));
  document.body.append(count);
}
