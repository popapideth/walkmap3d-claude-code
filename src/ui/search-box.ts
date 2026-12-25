/** The one search box, and the list under it when several houses match. */
import type { Ndc } from '../camera/math.ts';
import { el, latest } from './dom.ts';
import type { Hit } from './search.ts';

/** Narrow screen: the house window comes from the bottom instead of the side. */
export const NARROW = 700;
/** Width taken by the column on the left, and by the house window with the buttons right of it. */
const LEFT = 312;
const WINDOW = 412;
/** Height of the name and search box on a narrow screen, and the share the window leaves free. */
const TOP = 150;
const ABOVE_SHEET = 0.4;

/** The middle of the part of the screen the house window leaves free: where to fly a house to. */
export function focusFor(width: number, height: number): Ndc {
  if (width <= NARROW) return { nx: 0, ny: 1 - (TOP + ABOVE_SHEET * height) / height };
  return { nx: (LEFT + width - WINDOW) / width - 1, ny: 0 };
}

/** Whether a house drawn here would be off the screen or under the house window. */
export const covered = (width: number, height: number) => ({ nx, ny }: Ndc) => {
  if (Math.abs(nx) > 0.95 || Math.abs(ny) > 0.95) return true;
  const [px, py] = [((nx + 1) / 2) * width, ((1 - ny) / 2) * height];
  return width > NARROW ? px > width - WINDOW : py > height * ABOVE_SHEET || py < TOP - 20;
};

type Handlers = {
  /** Houses to light up. */
  found(ids: string[]): void;
  /** Fly to this house and open its window. */
  choose(id: string): void;
  clear(): void;
};

export function createSearchBox(root: HTMLElement, run: (q: string) => Promise<Hit[]>, on: Handlers) {
  const form = el('form', 'search');
  const input = el('input');
  input.type = 'search';
  input.placeholder = 'ค้นบ้านเลขที่ ชื่อ โรค';
  input.setAttribute('aria-label', input.placeholder);
  input.enterKeyHint = 'search';
  input.autocomplete = 'off';
  const results = el('div', 'results');
  results.hidden = true;
  results.setAttribute('aria-live', 'polite');
  form.append(input, results);
  root.append(form);

  let timer = 0;

  const message = (text: string) => {
    results.replaceChildren(el('p', '', text));
    results.hidden = false;
    on.found([]);
  };

  const choose = (id: string) => {
    results.hidden = true;
    input.blur();
    on.choose(id);
  };

  const show = ({ q, hits }: { q: string; hits: Hit[] }) => {
    if (q !== input.value.trim()) return; // typed on since
    if (!hits.length) return message(q.length < 2 ? 'พิมพ์อย่างน้อย 2 ตัวอักษร' : 'ไม่พบ');
    on.found(hits.map((h) => h.houseId));
    if (hits.length === 1) {
      results.hidden = true;
      return on.choose(hits[0].houseId);
    }
    const list = el('ul');
    list.append(...hits.map((h) => {
      const b = el('button', '', h.title);
      b.type = 'button';
      if (h.note) b.append(el('span', '', h.note));
      b.addEventListener('click', () => choose(h.houseId));
      const li = el('li');
      li.append(b);
      return li;
    }));
    const head = el('p', '', `พบ ${hits.length} หลัง`);
    // counts of matching people come from the made-up households
    if (hits.some((h) => h.note.startsWith('ตรง '))) head.append(el('span', 'badge', 'ข้อมูลสมมติ'));
    results.replaceChildren(head, list);
    results.hidden = false;
  };

  const look = latest(async (q: string) => ({ q, hits: await run(q) }), show, () => message('ค้นไม่ได้ ลองอีกครั้ง'));

  const clear = () => {
    clearTimeout(timer);
    input.value = '';
    results.hidden = true;
    on.clear();
  };

  input.addEventListener('input', () => {
    clearTimeout(timer);
    const q = input.value.trim();
    if (!q) return clear();
    timer = window.setTimeout(() => look(q), 300);
  });
  input.addEventListener('focus', () => {
    if (input.value.trim() && results.childElementCount) results.hidden = false;
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      clear();
    }
  });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    clearTimeout(timer);
    const q = input.value.trim();
    input.blur();
    if (q) look(q);
  });

  /** Puts the list away, keeping what was typed and the lights on the map. */
  const hide = () => {
    results.hidden = true;
  };

  return { clear, hide };
}
