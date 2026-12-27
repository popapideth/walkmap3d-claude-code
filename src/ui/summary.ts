/** The village's numbers under the compass. Folded into a button when the map needs the room. */
import type { CommunitySummary, DataSource } from '../data/types.ts';
import { el } from './dom.ts';
import { icon } from './icons.ts';
import { NARROW } from './search-box.ts';

export function summaryRows(s: CommunitySummary) {
  const rows = [
    { label: 'วัยเด็ก (0-14 ปี)', count: s.children, colour: '#38bdf8' },
    { label: 'วัยทำงาน (15-59 ปี)', count: s.working, colour: '#22a55a' },
    { label: 'ผู้สูงอายุ (60 ปีขึ้นไป)', count: s.elderly, colour: '#f28c28' },
  ];
  if (s.unknown_age > 0) rows.push({ label: 'ไม่ระบุอายุ', count: s.unknown_age, colour: '#9aa5b1' });
  return rows;
}

export const summaryCollapsed = (width: number, t: number, windowOpen: boolean, height = Infinity) =>
  width <= NARROW || height < 500 || t > 0.4 || windowOpen;

/** Open or folded: what the screen calls for, unless the user asked for something else. */
export class PanelState {
  private folds = false;
  private asked: boolean | null = null;

  /** What the screen calls for now. A change drops what was asked before. */
  auto(folds: boolean) {
    if (folds !== this.folds) this.asked = null;
    this.folds = folds;
  }
  ask(open: boolean) {
    this.asked = open;
  }
  /** Something else was opened: take back a panel that was asked for over a folding screen. */
  fold() {
    if (this.folds) this.asked = null;
  }
  get open() {
    return this.asked ?? !this.folds;
  }
}

/** `onOpen`: the panel was asked for, so anything in its place has to go; false = it may not. */
export function mountSummary(root: HTMLElement, source: DataSource, onOpen: () => boolean | void) {
  const button = el('button', 'summary-button', 'สรุปข้อมูล');
  button.type = 'button';
  const panel = el('section', 'summary');
  const close = el('button', 'close', '✕');
  close.type = 'button';
  close.setAttribute('aria-label', 'ย่อแผงสรุป');
  const body = el('div');
  panel.append(close, el('h2', '', 'สรุปข้อมูลชุมชน'), body);
  root.append(button, panel);

  const count = () => source.summary().then((s) => {
    const rows = summaryRows(s);
    const total = el('div', 'total');
    total.append(icon('person'), el('span', '', 'จำนวนประชากรทั้งหมด'), el('strong', '', String(s.total)), el('span', '', 'คน'));
    let from = 0;
    const stops = rows.map((r) => {
      const to = from + (r.count / Math.max(1, s.total)) * 360;
      const stop = `${r.colour} ${from}deg ${to}deg`;
      from = to;
      return stop;
    });
    const pie = el('div', 'pie');
    pie.style.background = `conic-gradient(${stops.join(', ')})`;
    const list = el('ul');
    for (const r of rows) {
      const item = el('li');
      const dot = el('i');
      dot.style.background = r.colour;
      item.append(dot, el('span', '', r.label), el('strong', '', `${r.count} คน`));
      list.append(item);
    }
    const ages = el('div', 'ages');
    ages.append(pie, list);
    body.replaceChildren(total, el('h3', '', 'กลุ่มอายุ'), ages, ...(source.fake ? [el('p', 'badge', 'ข้อมูลสมมติ')] : []));
  }, () => body.replaceChildren(el('p', '', 'โหลดข้อมูลสรุปไม่ได้')));
  count();

  const state = new PanelState();
  const draw = () => {
    panel.hidden = !state.open;
    button.hidden = state.open;
  };
  draw();
  button.addEventListener('click', () => {
    if (onOpen() === false) return;
    state.ask(true);
    draw();
  });
  close.addEventListener('click', () => {
    state.ask(false);
    draw();
  });

  return {
    /** Open it, once what was in its place has gone. */
    show() {
      state.ask(true);
      draw();
    },
    /** The data changed. */
    refresh() {
      count();
    },
    update(width: number, height: number, t: number, windowOpen: boolean) {
      state.auto(summaryCollapsed(width, t, windowOpen, height));
      draw();
    },
    fold() {
      state.fold();
      draw();
    },
  };
}
