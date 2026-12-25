/** The one search box, and the list under it when several houses match. */
import { project, type Ndc, type Params, type State } from '../camera/math.ts';
import { flyTo, type Anchor } from './anchors.ts';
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

/** Whether the house window lies over a house drawn here. */
export const underWindow = (width: number, height: number, { nx, ny }: Ndc) =>
  width > NARROW ? ((nx + 1) / 2) * width > width - WINDOW : ((1 - ny) / 2) * height > height * ABOVE_SHEET;

/** Where to slide the map so the window does not hide this house, at the same zoom. null = it is not hidden. */
export function reveal(a: Anchor, s: State, p: Params, width: number, height: number): State | null {
  const at = project(s, p, width / height, { x: a.x, y: 1, z: a.z });
  if (!at || !underWindow(width, height, at)) return null;
  return flyTo(a, p, width / height, focusFor(width, height), covered(width, height), s.t);
}

/**
 * What to do with what was found. A single match is only gone to when asked for with Enter: "1" is
 * on the way to "12/1", and opening a house is a look at someone's health data.
 */
export function nextStep(q: string, hits: Hit[], entered: boolean) {
  if (!hits.length) return { kind: 'message', text: q.length < 2 ? 'พิมพ์อย่างน้อย 2 ตัวอักษร' : 'ไม่พบ' } as const;
  if (hits.length === 1 && entered) return { kind: 'choose', id: hits[0].houseId } as const;
  return { kind: 'list' } as const;
}

type Handlers = {
  /** A new search is showing its results: the house window belongs to an older one. */
  dismiss(): void;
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

  type Asked = { q: string; entered: boolean };
  const show = ({ q, entered, hits }: Asked & { hits: Hit[] }) => {
    if (q !== input.value.trim()) return; // typed on since
    const step = nextStep(q, hits, entered);
    if (step.kind !== 'choose') on.dismiss();
    if (step.kind === 'message') return message(step.text);
    on.found(hits.map((h) => h.houseId));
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
    // chosen at once, but the list is filled so that coming back to the box shows this search
    if (step.kind === 'choose') choose(step.id);
  };

  const look = latest(async (asked: Asked) => ({ ...asked, hits: await run(asked.q) }), show, () => {
    on.dismiss();
    message('ค้นไม่ได้ ลองอีกครั้ง');
  });

  /** Drop a search that is waiting or on its way. */
  const cancel = () => {
    clearTimeout(timer);
    look.cancel();
  };

  const clear = () => {
    cancel();
    input.value = '';
    results.hidden = true;
    on.clear();
  };

  input.addEventListener('input', () => {
    clearTimeout(timer);
    const q = input.value.trim();
    if (!q) return clear();
    timer = window.setTimeout(() => look({ q, entered: false }), 300);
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
    if (q) look({ q, entered: true });
  });

  /** Puts the list away, keeping what was typed and the lights on the map. */
  const hide = () => {
    results.hidden = true;
  };

  return { clear, hide, cancel };
}
