/** An alert bar at the top right that goes away by itself or at its ✕. It never carries anybody's name. */
import { el } from './dom.ts';
import { icon } from './icons.ts';

export function createToast(root: HTMLElement) {
  const box = el('div', 'toast');
  box.setAttribute('role', 'status'); // read out, without taking the focus
  root.append(box);
  let timer = 0;
  const hide = () => {
    clearTimeout(timer);
    box.className = 'toast';
    box.replaceChildren();
  };
  return (text: string, kind: 'good' | 'bad', ms = 3000) => {
    hide();
    const close = el('button', 'close', '✕');
    close.type = 'button';
    close.setAttribute('aria-label', 'ปิด');
    close.addEventListener('click', hide);
    box.append(icon(kind === 'good' ? 'done' : 'alert'), el('span', '', text), close);
    box.style.setProperty('--life', `${ms}ms`); // the ring round the ✕ runs out with the bar
    box.className = `toast ${kind} shown`;
    timer = window.setTimeout(hide, ms);
  };
}
