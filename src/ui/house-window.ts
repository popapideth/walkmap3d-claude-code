/** The window for one house (PLAN.md section 6). */
import { adminErrorText, errorText, needsLogin } from '../data/errors.ts';
import type { Backend, Household, Member } from '../data/types.ts';
import type { MapData } from '../map/types.ts';
import { createAdminPanel } from './admin-panel.ts';
import { houseAnchors, type Anchor } from './anchors.ts';
import { LEGEND } from './chrome.ts';
import { createConfirm } from './confirm.ts';
import { windowScale } from './scale.ts';
import { CARD, cardLeft } from './search-box.ts';
import { el, latest } from './dom.ts';
import { createHouseForm } from './house-form.ts';
import { icon, type IconName } from './icons.ts';
import { createToast } from './toast.ts';

const SEX = { male: 'ชาย', female: 'หญิง' };
const ICON: Record<'male' | 'female', IconName> = { male: 'man', female: 'woman' };
/** The small window shows this many members; a button shows the rest. */
const FIRST = 2;

const memberText = (m: Member) => ({
  heading: `คนที่ ${m.seq} : ${m.full_name}`,
  icon: m.sex ? ICON[m.sex] : ('unknown' as IconName),
  lines: [
    `อายุ : ${m.age === null ? 'ไม่ระบุ' : m.age === 0 ? 'ต่ำกว่า 1 ปี' : `${m.age} ปี`}  |  เพศ : ${m.sex ? SEX[m.sex] : 'ไม่ระบุ'}`,
    `โรคประจำตัว : ${m.chronic_disease ?? 'ไม่มี'}`,
    ...(m.disability ? [`ความพิการ : ${m.disability}`] : []),
  ],
});

/** What the place is, as the symbol key names it. An ordinary home is not named, only its marks. */
function kindsOf({ type, marks }: Anchor) {
  const names: IconName[] = type === 'house' ? [...marks] : [...marks, type];
  return names.map((name) => ({ icon: name, label: LEGEND.find(([i]) => i === name)![1] }));
}

/** Everything the window says. `sharedCount`: houses on the map with this number. */
export function windowText(house: Anchor, data: Household, sharedCount: number) {
  return {
    title: house.no === null ? 'บ้านไม่มีเลขที่' : `บ้านเลขที่ ${house.no}`,
    kinds: kindsOf(house),
    notes: sharedCount > 1 ? [`บ้านเลขที่นี้มี ${sharedCount} หลังในแผนที่`] : [],
    count: data.members.length,
    empty: data.household_id === null ? 'ยังไม่มีข้อมูล' : null,
    members: data.members.map(memberText),
    updated:
      data.updated_at && data.updated_by_name
        ? `แก้ล่าสุดโดย ${data.updated_by_name} เมื่อ ${new Date(data.updated_at).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' })}`
        : null,
  };
}

export function createHouseWindow(
  root: HTMLElement,
  source: Backend,
  map: MapData,
  onClose: () => void,
  onLogin: () => void,
  onSaved: (h: Household) => void,
) {
  const anchors = new Map(houseAnchors(map).map((a) => [a.id, a]));
  const panel = el('section', 'house-window');
  panel.hidden = true;
  panel.setAttribute('aria-live', 'polite');
  root.append(panel);
  let current: Anchor | null = null;
  /** The form that is open in place of the view. */
  let form: ReturnType<typeof createHouseForm> | null = null;
  const toast = createToast(root);
  const popup = createConfirm(root);

  const button = (className: string, text: string, run: () => void) => {
    const b = el('button', className, text);
    b.type = 'button';
    b.addEventListener('click', run);
    return b;
  };
  const row = (className: string, name: IconName, text: string) => {
    const node = el('div', className);
    node.append(icon(name), el('span', '', text));
    return node;
  };

  /** The account is the admin's. The database checks that itself; this only shows the buttons. */
  let isAdmin = false;
  /** Where the admin's buttons stand under the view that is showing. */
  let slot: HTMLElement | null = null;
  const dropAdmin = () => {
    slot?.remove();
    slot = null;
    loadAdmin.cancel();
  };

  const close = () => {
    popup.close(); // the question is out of date
    dropAdmin();
    current = null;
    form = null;
    panel.classList.remove('editing');
    panel.hidden = true;
    panel.replaceChildren(); // names do not stay behind in the page
  };
  const dismiss = () => {
    close();
    onClose();
  };

  /** Runs `go` at once when nothing typed would be lost, otherwise only if the user says it may be. */
  const leaveThen = (go: () => void) => {
    if (!form?.dirty()) return go();
    popup.ask('ยังไม่ได้บันทึก ทิ้งสิ่งที่กรอกไหม', 'ทิ้ง', 'กรอกต่อ', () => {
      form = null;
      panel.classList.remove('editing');
      go();
    });
  };
  const leave = () => leaveThen(dismiss);

  const head = (house: Anchor, title: string) => {
    const x = button('close', '✕', leave);
    x.setAttribute('aria-label', 'ปิด');
    const node = el('div', 'head');
    node.append(row('name', house.type, title), x);
    return node;
  };

  const edit = (house: Anchor, data: Household) => {
    load.cancel();
    dropAdmin();
    const made = createHouseForm(house, data, source, {
      saved(h) {
        // the map and the summary follow even if the form has been left meanwhile
        onSaved(h);
        toast('บันทึกแล้ว', 'good');
        if (form !== made) return;
        form = null;
        panel.classList.remove('editing');
        show(h);
        panel.scrollTop = 0;
      },
      cancel() {
        leaveThen(() => {
          form = null;
          panel.classList.remove('editing');
          show(data);
          load(house.id); // somebody may have saved meanwhile
        });
      },
    });
    form = made;
    const number = data.house_no ?? house.no;
    const title = `กำลัง${data.household_id === null ? 'เพิ่ม' : 'แก้'}: ${number === null ? 'บ้านไม่มีเลขที่' : `บ้านเลขที่ ${number}`}`;
    panel.classList.add('editing');
    panel.replaceChildren(head(house, title), made.element);
    panel.scrollTop = 0;
  };

  const show = (data: Household) => {
    const house = current;
    if (!house || house.id !== data.house_id || form) return;
    const shared = house.no === null ? 0 : [...anchors.values()].filter((a) => a.no === house.no).length;
    const text = windowText(house, data, shared);
    const body = el('div', 'body');
    const kinds = el('div', 'kinds');
    kinds.append(...text.kinds.map((k) => row('kind', k.icon, k.label)));
    body.append(...(text.kinds.length ? [kinds] : []), ...text.notes.map((n) => el('p', 'note', n)), ...(source.fake ? [el('p', 'badge', 'ข้อมูลสมมติ')] : []));

    if (text.empty) {
      body.append(el('p', 'empty', text.empty), button('action', '＋ เพิ่มข้อมูล', () => edit(house, data)));
    } else {
      body.append(row('count', 'people', 'จำนวนสมาชิกในครัวเรือน'), el('p', 'total', `${text.count} คน`), row('members', 'people', 'สมาชิกในครัวเรือน'));
      const cards = text.members.map((m) => {
        const card = el('article', 'member');
        const words = el('div', 'words');
        words.append(el('div', 'who', m.heading), ...m.lines.map((line) => el('div', 'line', line)));
        card.append(icon(m.icon), words);
        return card;
      });
      body.append(...cards);
      cards.slice(FIRST).forEach((card) => (card.hidden = true));
      if (cards.length > FIRST) {
        const more = button('action more', '', () => {
          cards.forEach((card) => (card.hidden = false));
          more.remove();
        });
        more.append(icon('chart'), el('span', '', 'ดูข้อมูลเพิ่มเติม'), el('span', '', '›'));
        body.append(more);
      }
      body.append(...(text.updated ? [el('p', 'updated', text.updated)] : []), button('edit', '✎ แก้ไขข้อมูล', () => edit(house, data)));
    }
    panel.replaceChildren(head(house, text.title), body);
    dropAdmin();
    if (isAdmin) {
      slot = el('div', 'admin-slot');
      body.append(slot);
      loadAdmin(data);
    }
  };

  const loadAdmin = latest(
    (data: Household) => source.adminHouse(data.house_id).then((info) => ({ data, info })),
    ({ data, info }) => {
      const mine = slot;
      if (!mine || current?.id !== info.house_id) return;
      if (info.version !== data.version) return load(info.house_id); // somebody saved in between
      mine.replaceChildren(
        createAdminPanel(data, info, source, popup, {
          changed(h) {
            onSaved(h); // the map follows what was saved, even if the panel is gone
            toast('บันทึกแล้ว', 'good');
            // but no names are drawn for a view that has been left, or a login that has ended
            if (slot === mine) show(h);
          },
          failed(words, stale) {
            toast(words, 'bad');
            if (stale) load(info.house_id);
          },
          live: () => slot === mine,
        }),
      );
    },
    (e) => slot?.replaceChildren(el('p', 'say', adminErrorText(e))),
  );

  const titleOf = (house: Anchor) => windowText(house, { members: [] } as unknown as Household, 0).title;

  const load = latest((id: string) => source.household(id), show, (e) => {
    if (!current || form) return;
    const id = current.id;
    const body = el('div', 'body');
    if (needsLogin(e)) {
      // what the map says of the place is for everyone; the household is not
      const kinds = el('div', 'kinds');
      kinds.append(...windowText(current, { members: [] } as unknown as Household, 0).kinds.map((k) => row('kind', k.icon, k.label)));
      body.append(kinds, el('p', 'empty', `${errorText(e)}เพื่อดูข้อมูลครัวเรือน`), button('action login-here', 'เข้าสู่ระบบ', onLogin));
    } else {
      body.append(el('p', 'empty', errorText(e)), button('action', 'ลองใหม่', () => load(id)));
    }
    panel.replaceChildren(head(current, titleOf(current)), body);
  });
  const wait = (house: Anchor) => panel.replaceChildren(head(house, titleOf(house)), el('p', 'body', 'กำลังโหลด...'));

  addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !current) return;
    e.preventDefault(); // or the same press would close the question it opens
    leave();
  });

  return {
    open(id: string) {
      const house = anchors.get(id);
      // what is being typed stays; whoever opens another house asks through leave() first
      if (!house || (form && current?.id === id)) return;
      form = null;
      panel.classList.remove('editing');
      dropAdmin();
      current = house;
      wait(house);
      panel.scrollTop = 0;
      panel.hidden = false;
      load(id);
    },
    close,
    editing: () => form !== null,
    dirty: () => form?.dirty() ?? false,
    leave: leaveThen,
    /** The login is an admin's, or no longer one. */
    setAdmin(yes: boolean) {
      if (yes === isAdmin) return;
      isAdmin = yes;
      if (!yes) {
        if (!slot) return;
        popup.close();
        dropAdmin();
      } else if (current && !form) {
        wait(current);
        load(current.id);
      }
    },
    /** A number was given, changed or taken away: the house is named by it from now on. */
    setNumber(id: string, no: string | null) {
      const house = anchors.get(id);
      if (house) house.no = no;
    },
    /** The login changed: ask for the open house again. */
    reload() {
      if (!current || form) return;
      wait(current);
      load(current.id);
    },
    /** On a computer: stand next to the house, whose right side will be at `houseRight`. */
    beside(houseRight: number) {
      panel.style.setProperty('--beside', `${cardLeft(houseRight, innerWidth, CARD * windowScale(innerWidth, innerHeight))}px`);
    },
  };
}
