/** The one search box, and the list under it when several houses match. */
import type { Ndc } from '../camera/math.ts';
import { errorText, needsLogin } from '../data/errors.ts';
import { el, latest } from './dom.ts';
import { windowScale } from './scale.ts';
import { icon } from './icons.ts';
import type { Hit } from './search.ts';

/** Narrow screen: the house window comes from the bottom instead of the side. */
export const NARROW = 700;
/** Width taken by the column on the left, and by the house window with the buttons right of it. */
const LEFT = 312;
const WINDOW = 412;
/** Height of the name and search box on a narrow screen, and the share the window leaves free. */
const TOP = 150;
export const ABOVE_SHEET = 0.4;
/** On a computer the window opens beside the chosen house: its width, and the space between them. */
export const CARD = 320;
const GAP = 24;
/** The nearest to the left edge that a chosen house is put: clear of the symbol key. */
const HOUSE_MIN = 270;

/** The middle of the part of the screen the house window leaves free: where to fly a house to. */
export function focusFor(width: number, height: number): Ndc {
  if (width <= NARROW) return { nx: 0, ny: 1 - (TOP + ABOVE_SHEET * height) / height };
  // A phone on its side keeps the window docked on the right.
  if (height < 500) return { nx: (LEFT + width - WINDOW) / width - 1, ny: 0 };
  // A computer: the house and the window beside it, together in the middle.
  const x = Math.max(HOUSE_MIN, width / 2 - (CARD * windowScale(width, height) + GAP) / 2);
  return { nx: (2 * x) / width - 1, ny: 0 };
}

/** Where the window starts, next to a house whose right side is at `houseRight`, without leaving the screen. */
export const cardLeft = (houseRight: number, width: number, card = CARD) => Math.min(houseRight + GAP, width - card - 8);

/** A phone, upright or on its side. */
export const isPhone = (width: number, height: number) => width <= NARROW || height < 500;

/** How close a chosen house is shown: the user's choice, a step further out on a phone. */
export const selectZoom = (width: number, height: number) => (isPhone(width, height) ? 0.8 : 1);

/** The closest that several found houses are shown together. */
export const groupZoom = (width: number, height: number) => (isPhone(width, height) ? 0.65 : 0.7);

/**
 * What to do with what was found. A single match is only gone to when asked for with Enter: "1" is
 * on the way to "12/1", and opening a house is a look at someone's health data.
 */
export function nextStep(q: string, hits: Hit[], entered: boolean) {
  if (!hits.length) {
    // One letter is too short for a name; a number of one digit was looked for and is not there.
    const short = q.length < 2 && !/[0-9๐-๙]/.test(q);
    return { kind: 'message', text: short ? 'พิมพ์อย่างน้อย 2 ตัวอักษร' : 'ไม่พบ' } as const;
  }
  if (hits.length === 1 && entered) return { kind: 'choose', id: hits[0].houseId } as const;
  return { kind: 'list' } as const;
}

/** Opening a house the search did not find means the user has moved on: its lights go out. */
export const dropsSearch = (found: string[], chosen: string) => found.length > 0 && !found.includes(chosen);

/** Height a phone's list of several houses takes at the bottom of the screen; ui.css draws it this tall. */
export const listCovers = (height: number) => Math.round(height * 0.42);

/** How much of the page's bottom the on-screen keyboard hides; `shown` and `top` are the visual viewport's. */
export const keyboardHeight = (page: number, shown: number, top: number) => Math.max(0, Math.round(page - shown - top));

/**
 * Keeps --keys and --seen-top to the part of the page that can be seen: the keyboard covers its bottom,
 * and the browser may slide it up or down. A field of the form that the keyboard came up over is brought back.
 */
export function followKeyboard(
  view: Pick<VisualViewport, 'height' | 'offsetTop'> & { addEventListener(type: 'resize' | 'scroll', fn: () => void): void },
  style: Pick<CSSStyleDeclaration, 'setProperty'>,
  page: () => number,
  typing: () => Pick<Element, 'closest' | 'scrollIntoView'> | null,
) {
  const measure = () => {
    style.setProperty('--keys', `${keyboardHeight(page(), view.height, view.offsetTop)}px`);
    style.setProperty('--seen-top', `${Math.round(view.offsetTop)}px`);
  };
  view.addEventListener('scroll', measure);
  view.addEventListener('resize', () => {
    measure();
    const field = typing();
    if (field?.closest('.house-form')) field.scrollIntoView({ block: 'center' });
  });
}

type Handlers = {
  /** The search button of a phone was pressed. */
  opened(): void;
  /** The list was folded down to its count, or opened again. */
  folded(): void;
  /** A new search is showing its results: the house window belongs to an older one. */
  dismiss(): void;
  /** Houses to light up. */
  found(ids: string[]): void;
  /** Several houses are listed, down to this height on screen: show where they all are. */
  several(ids: string[], listBottom: number): void;
  /** Fly to this house and open its window. */
  choose(id: string): void;
  clear(): void;
  /** A search for people needs a login. */
  login(): void;
  /** Counts of people in the results come from made-up households. */
  fake: boolean;
};

export function createSearchBox(root: HTMLElement, run: (q: string) => Promise<Hit[]>, on: Handlers) {
  const form = el('form', 'search');
  const input = el('input');
  input.type = 'search';
  input.placeholder = 'ค้นบ้านเลขที่ ชื่อ โรค';
  input.setAttribute('aria-label', input.placeholder);
  input.enterKeyHint = 'search';
  input.autocomplete = 'off';
  input.maxLength = 100;
  const results = el('div', 'results');
  results.hidden = true;
  results.setAttribute('aria-live', 'polite');
  form.append(input, results);
  // On a narrow screen the box waits behind this button.
  const opener = el('button', 'search-open');
  opener.type = 'button';
  opener.append(icon('search'), el('span', '', 'ค้นหา'));
  root.append(opener, form);

  const unfold = (open: boolean) => {
    form.classList.toggle('open', open);
    opener.hidden = open;
  };
  opener.addEventListener('click', () => {
    unfold(true);
    input.focus();
    on.opened();
  });
  /** Puts the list away (and on a phone the box), keeping what was typed and the lights. */
  const collapse = () => {
    results.hidden = true;
    unfold(false);
    input.blur();
  };

  let timer = 0;
  /** Puts a phone's list of several houses back as it first came up; null when there is none. */
  let again: { q: string; show(): void } | null = null;

  const message = (text: string) => {
    again = null;
    results.className = 'results';
    results.replaceChildren(el('p', '', text));
    results.hidden = false;
    on.found([]);
  };

  const choose = (id: string) => {
    results.hidden = true;
    collapse();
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
    let heading = '';
    list.append(...hits.flatMap((h) => {
      const b = el('button');
      b.type = 'button';
      // the soi under the number: two houses of one number are told apart by it
      const name = el('span', 'name', h.title);
      // said by the heading above, when there is one
      if (h.where !== h.group) name.append(el('small', '', h.where));
      b.append(name);
      if (h.note) b.append(el('span', '', h.note));
      b.addEventListener('click', () => choose(h.houseId));
      const li = el('li');
      li.append(b);
      if (!h.group || h.group === heading) return [li];
      heading = h.group;
      return [el('li', 'group', heading), li];
    }));
    const head = el('p', '', `พบ ${hits.length} หลัง`);
    // counts of matching people come from the made-up households
    if (on.fake && hits.some((h) => h.note.startsWith('ตรง '))) head.append(el('span', 'badge', 'ข้อมูลสมมติ'));
    const many = hits.length > 1;
    results.className = many ? 'results many' : 'results';
    again = null;
    // on a phone the list stands at the bottom, and can be folded down to its count
    const low = many && innerWidth <= NARROW;
    if (low) {
      const fold = el('button', 'fold', `พบ ${hits.length} หลัง`);
      fold.type = 'button';
      fold.setAttribute('aria-expanded', 'true');
      fold.addEventListener('click', () => {
        const folded = results.classList.toggle('folded');
        fold.setAttribute('aria-expanded', String(!folded));
        on.folded();
      });
      head.firstChild!.replaceWith(fold);
      again = {
        q,
        show() {
          results.classList.remove('folded');
          fold.setAttribute('aria-expanded', 'true');
          results.scrollTop = 0;
          unfold(true);
          results.hidden = false;
          on.several(hits.map((h) => h.houseId), input.getBoundingClientRect().bottom);
        },
      };
    }
    results.replaceChildren(head, list);
    results.hidden = false;
    // a list at the bottom leaves only the box itself over the top of the map
    if (many) on.several(hits.map((h) => h.houseId), (low ? input : results).getBoundingClientRect().bottom);
    // chosen at once, but the list is filled so that coming back to the box shows this search
    if (step.kind === 'choose') choose(step.id);
  };

  const look = latest(async (asked: Asked) => ({ ...asked, hits: await run(asked.q) }), show, (e) => {
    on.dismiss();
    if (!needsLogin(e)) return message(errorText(e));
    message(`${errorText(e)}เพื่อค้นชื่อหรือโรค`);
    const b = el('button', 'login-here', 'เข้าสู่ระบบ');
    b.type = 'button';
    b.addEventListener('click', () => on.login());
    results.append(b);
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
    results.replaceChildren();
    again = null;
    on.clear();
  };

  // pressing in the list leaves the keyboard up, or the list would move from under the finger
  results.addEventListener('mousedown', (e) => e.preventDefault());
  // a list at the bottom rides on top of the keyboard while one is up
  if (window.visualViewport) {
    followKeyboard(window.visualViewport, document.documentElement.style, () => innerHeight, () => document.activeElement);
  }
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
      collapse();
    }
  });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    clearTimeout(timer);
    const q = input.value.trim();
    input.blur();
    if (q) look({ q, entered: true });
  });

  /** The house window was closed: back to the list it was chosen from, if that search still stands. */
  const restore = () => {
    if (again && again.q === input.value.trim()) again.show();
  };

  /** On a phone: how far down the top of the map is covered, and how much of its bottom, in px. */
  const covers = () => {
    const low = !results.hidden && results.classList.contains('many');
    const top = !form.classList.contains('open') ? 80 : (results.hidden || low ? input : results).getBoundingClientRect().bottom;
    return { top, under: !low ? 70 : results.classList.contains('folded') ? 64 : listCovers(innerHeight) };
  };

  /** Ask again for what is typed, after a login. */
  const rerun = () => {
    const q = input.value.trim();
    if (q) look({ q, entered: false });
  };

  /** Logged in from somewhere else: a list still asking for the login is out of date. */
  const forgetLogin = () => {
    if (results.querySelector('.login-here')) results.replaceChildren();
  };

  return { clear, cancel, collapse, restore, covers, rerun, forgetLogin };
}
