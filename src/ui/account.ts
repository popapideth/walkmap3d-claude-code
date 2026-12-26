/** The log in / log out button and the login form (PLAN.md section 6). */
import { errorText } from '../data/errors.ts';
import type { Backend, MyProfile } from '../data/types.ts';
import { el } from './dom.ts';

export function mountAccount(root: HTMLElement, source: Backend, on: { loggedIn(): void; loggedOut(): void }) {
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
  };
  const ask = () => {
    say.textContent = '';
    password.input.value = '';
    if (!dialog.open) dialog.showModal();
  };
  const signedOut = () => {
    if (!profile) return;
    profile = null;
    draw();
    on.loggedOut();
  };

  cancel.addEventListener('click', () => dialog.close());
  // Escape closes the form only, not the house window behind it
  dialog.addEventListener('keydown', (e) => e.stopPropagation());
  dialog.addEventListener('close', () => (password.input.value = ''));
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    send.disabled = true;
    say.textContent = '';
    source.signIn(name.input.value, password.input.value).then(
      (p) => {
        send.disabled = false;
        profile = p;
        draw();
        dialog.close();
        on.loggedIn();
      },
      (error) => {
        send.disabled = false;
        say.textContent = errorText(error);
      },
    );
  });
  button.addEventListener('click', () => {
    if (!profile) return ask();
    source.signOut().then(signedOut, signedOut);
  });
  source.onSignedOut(signedOut);
  source.profile().then((p) => {
    profile = p;
    draw();
  }, () => {});

  return { ask };
}
