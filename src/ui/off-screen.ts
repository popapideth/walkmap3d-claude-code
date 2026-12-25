/** The bar that says where found houses are when they do not fit on the screen. */
import type { Anchor } from './anchors.ts';
import { el } from './dom.ts';
import type { offScreen, Side } from './fit.ts';

const ARROWS: Record<Side, [string, string]> = {
  left: ['◀', 'ทางซ้าย'], up: ['▲', 'ด้านบน'], down: ['▼', 'ด้านล่าง'], right: ['▶', 'ทางขวา'],
};

/** `go`: slide the map to this house. It does not open the house. */
export function createOffScreen(root: HTMLElement, go: (a: Anchor) => void) {
  const bar = el('div', 'off-screen');
  bar.hidden = true;
  root.append(bar);
  let shown = '';
  return (groups: ReturnType<typeof offScreen>) => {
    // Redrawn only when it changes: this runs on every frame of a moving map, also mid-tap.
    const key = groups.map((g) => g.side + g.houses.map((a) => a.id).join()).join('|');
    if (key === shown) return;
    shown = key;
    bar.hidden = !groups.length;
    bar.replaceChildren(el('span', '', 'อยู่นอกจอ'), ...groups.map(({ side, houses }) => {
      const [arrow, where] = ARROWS[side];
      const name = houses.length === 1 && houses[0].no !== null ? houses[0].no : `${houses.length} หลัง`;
      const b = el('button', '', `${arrow} ${name}`);
      b.type = 'button';
      b.setAttribute('aria-label', `เลื่อนไปดูบ้านที่ค้นเจอ${where} ${name}`);
      b.addEventListener('click', () => go(houses[0]));
      return b;
    }));
  };
}
