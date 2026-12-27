/** The log in / log out button and the login form (PLAN.md section 6). */
import { errorText } from '../data/errors.ts';
import type { Backend, MyProfile } from '../data/types.ts';
import { el } from './dom.ts';
import { icon } from './icons.ts';
import { createToast } from './toast.ts';

/** A form is kept over a login that ran out: only the same account may take it up again. */
export const afterLogin = (before: string, now: string): 'keep' | 'discard' => (before && before === now ? 'keep' : 'discard');

export type LoggedOut = { forced: boolean; accountClosed: boolean };

export function mountAccount(
  root: HTMLElement,
  source: Backend,
  on: {
    loggedIn(name: string): void;
    /** True: something is being kept for this user, so ask them to log in again. */
    loggedOut(how: LoggedOut, name: string): boolean | void;
    /** Calls `go` unless the user would rather stay. */
    mayLogOut(go: () => void): void;
    /** Whose buttons to show; null with no login. */
    role?(role: MyProfile['role'] | null): void;
  },
) {
  const button = el('button', 'account', 'เข้าสู่ระบบ');
  button.type = 'button';

  const dialog = el('dialog', 'login');
  const form = el('form');
  const field = (label: string, type: string, complete: AutoFill) => {
    const input = el('input');
    input.type = type;
    input.autocomplete = complete;
    input.required = true;
    input.autocapitalize = 'none';
    input.spellcheck = false;
    const wrap = el('label', '', label);
    wrap.append(input);
    return { wrap, input };
  };
  const name = field('ชื่อผู้ใช้', 'text', 'username');
  const password = field('รหัสผ่าน', 'password', 'current-password');
  // phones have no eye of their own for a password, so the page draws one for every screen
  const eye = el('button', 'eye');
  eye.type = 'button';
  const reveal = (yes: boolean) => {
    password.input.type = yes ? 'text' : 'password';
    eye.replaceChildren(icon(yes ? 'eye_off' : 'eye'));
    eye.setAttribute('aria-label', yes ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน');
  };
  reveal(false);
  // the keyboard of a phone stays up while the eye is pressed
  eye.addEventListener('pointerdown', (e) => e.preventDefault());
  eye.addEventListener('click', () => reveal(password.input.type === 'password'));
  password.input.setAttribute('aria-label', 'รหัสผ่าน');
  const secret = el('span', 'secret');
  secret.append(password.input, eye);
  password.wrap.append(secret);

  const say = el('p', 'say');
  say.setAttribute('role', 'alert');
  const send = el('button', 'send', 'เข้าสู่ระบบ');
  const cancel = el('button', 'cancel', 'ยกเลิก');
  cancel.type = 'button';
  form.append(
    el('h2', '', 'เข้าสู่ระบบ'),
    el('p', 'who', 'สำหรับ อสม. และเจ้าหน้าที่ รพ.สต.'),
    ...(source.fake ? [el('p', 'badge', 'โหมดทดลอง ข้อมูลสมมติ พิมพ์อะไรก็เข้าได้')] : []),
    name.wrap, password.wrap, say, send, cancel,
  );
  dialog.append(form);
  root.append(button, dialog);
  const toast = createToast(root);

  // where the summary or its button ends, for the screens that stand this button under it (ui.css)
  const summary = [...root.querySelectorAll('.summary, .summary-button')];
  const place = () => {
    const end = Math.max(0, ...summary.map((box) => box.getBoundingClientRect().bottom)); // a hidden one says 0
    if (end) document.documentElement.style.setProperty('--below', `${Math.round(end) + 8}px`);
  };
  const watch = new ResizeObserver(place);
  summary.forEach((box) => watch.observe(box));
  addEventListener('resize', () => requestAnimationFrame(place));

  let profile: MyProfile | null = null;
  const draw = () => {
    button.textContent = profile ? 'ออกจากระบบ' : 'เข้าสู่ระบบ';
    button.title = profile?.display_name ?? '';
    button.classList.toggle('in', profile !== null); // ui.css places the two differently on a phone
    on.role?.(profile?.role ?? null);
  };
  /** What to do if the login that was asked for is given up. */
  let givenUp: (() => void) | null = null;
  const ask = (onCancel?: () => void) => {
    if (onCancel) givenUp = onCancel;
    say.textContent = '';
    password.input.value = '';
    reveal(false);
    if (!dialog.open) dialog.showModal();
  };
  /** The button was pressed: the end of the login is the user's own doing. */
  let leaving = false;
  const signedOut = (accountClosed = false) => {
    if (!profile) return;
    const { display_name } = profile;
    profile = null;
    draw();
    const kept = on.loggedOut({ forced: !leaving, accountClosed }, display_name);
    if (leaving) toast('ออกจากระบบแล้ว', 'good');
    else if (kept) toast('ล็อกอินหมดอายุ กรุณาล็อกอินใหม่', 'bad', 7000);
    else toast('ระบบออกให้แล้ว กรุณาเข้าสู่ระบบใหม่', 'bad', 7000);
  };
  const waiting = (yes: boolean) => {
    send.disabled = yes;
    send.textContent = yes ? 'กำลังเข้าสู่ระบบ...' : 'เข้าสู่ระบบ';
  };

  cancel.addEventListener('click', () => dialog.close());
  // Escape closes the form only, not the house window behind it
  dialog.addEventListener('keydown', (e) => e.stopPropagation());
  dialog.addEventListener('close', () => {
    password.input.value = '';
    reveal(false);
    const then = givenUp;
    givenUp = null;
    then?.();
  });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    waiting(true);
    say.textContent = '';
    reveal(false); // not left readable while waiting, and the browser still knows it is a password
    source.signIn(name.input.value, password.input.value).then(
      (p) => {
        waiting(false);
        profile = p;
        draw();
        givenUp = null;
        dialog.close();
        on.loggedIn(p.display_name);
        toast('เข้าสู่ระบบแล้ว', 'good');
      },
      (error) => {
        waiting(false);
        say.textContent = errorText(error);
      },
    );
  });
  button.addEventListener('click', () => {
    if (!profile) return ask();
    on.mayLogOut(() => {
      leaving = true;
      const done = () => {
        signedOut();
        leaving = false;
      };
      source.signOut().then(done, done);
    });
  });
  source.onSignedOut(signedOut);
  source.profile().then((p) => {
    profile = p;
    draw();
  }, () => {});

  return { ask };
}
