/** A question in the middle of the screen, in the page's own box. Saying no is the easy way out. */
import { el } from './dom.ts';

export function createConfirm(root: HTMLElement) {
  let box: HTMLDialogElement | null = null;
  const close = () => {
    const open = box;
    box = null;
    open?.close();
    open?.remove();
  };
  const ask = (question: string, yes: string, no: string, then: () => void) => {
    close();
    const dialog = el('dialog', 'confirm-box');
    const button = (className: string, text: string, run: () => void) => {
      const b = el('button', className, text);
      b.type = 'button';
      b.addEventListener('click', () => {
        close();
        run();
      });
      return b;
    };
    const stay = button('stay', no, () => {});
    dialog.append(el('p', '', question), stay, button('go', yes, then));
    // Escape answers no, and does not reach the window behind
    dialog.addEventListener('keydown', (e) => e.stopPropagation());
    dialog.addEventListener('cancel', (e) => {
      e.preventDefault();
      close();
    });
    root.append(dialog);
    box = dialog;
    dialog.showModal();
    stay.focus();
  };
  return { ask, close };
}
