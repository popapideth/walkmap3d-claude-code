/** The form that adds or edits one household, inside the house window. What is typed stays in memory only. */
import { DataError, saveErrorText } from '../data/errors.ts';
import type { Backend, Household, RemoveReason } from '../data/types.ts';
import type { Anchor } from './anchors.ts';
import { el } from './dom.ts';
import { blankMember, check, COMMON_DISEASES, draftFrom, isDirty, toSave, type DraftMember, type Problem } from './form-model.ts';

const REASONS: Record<RemoveReason, string> = { moved: 'ย้ายออก', died: 'เสียชีวิต', mistake: 'กรอกผิด' };

export function createHouseForm(
  house: Anchor,
  data: Household,
  source: Backend,
  on: { saved(h: Household): void; cancel(): void },
): { element: HTMLElement; dirty(): boolean } {
  let opened = data;
  let draft = draftFrom(opened);
  let busy = false;
  let problems: Problem[] = [];
  let types: string[] = [];
  /** The card that is being asked why it leaves. */
  let leaving: DraftMember | null = null;
  /** The fields of the last drawing, by "card:field", to go back to the wrong one. */
  const controls = new Map<string, HTMLElement>();
  /** The first thing wrong in the last drawing, top to bottom. */
  let wrong: HTMLElement | null = null;
  /** The card just added. */
  let added: HTMLElement | null = null;
  /** Set while the user is choosing what to do about a number that is already used. */
  let share = false;

  const element = el('div', 'house-form');
  /** Everything that can be typed in or pressed, but the two buttons at the foot: locked while a save runs. */
  const body = el('fieldset', 'body-fields');

  const button = (className: string, text: string, run: () => void) => {
    const b = el('button', className, text);
    b.type = 'button';
    b.addEventListener('click', run);
    return b;
  };
  const input = (name: string, value: string, changed: (value: string) => void) => {
    const node = el('input');
    node.name = name;
    node.value = value;
    node.autocomplete = 'off';
    node.addEventListener('input', () => {
      changed(node.value);
      forgetChoice();
    });
    return node;
  };
  const field = (label: string, control: HTMLElement, mark?: HTMLElement) => {
    const node = el('label', 'field', label);
    node.append(...(mark ? [mark] : []), control);
    return node;
  };
  /** The red star on what must be filled in; it goes once it is. */
  const need = (filled: boolean) => {
    const mark = el('span', 'need', ' *');
    mark.setAttribute('aria-hidden', 'true');
    mark.hidden = filled;
    return mark;
  };
  const problem = (member: number, ...fields: Problem['field'][]) =>
    problems
      .filter((p) => p.member === member && fields.includes(p.field))
      .map((p) => {
        const node = el('p', 'problem', p.text);
        wrong ??= node;
        return node;
      });

  // ---- parts that stay through every redraw
  const say = el('p', 'say');
  say.setAttribute('role', 'alert');
  const choice = el('div', 'used-number');
  choice.hidden = true;
  const save = button('save', 'บันทึก', () => void send(false));
  const foot = el('div', 'foot');
  foot.append(button('cancel', 'ยกเลิก', () => on.cancel()), save);
  let confirmChoice: HTMLButtonElement | null = null;
  /** Under the type box: that its choices could not be loaded, and a way to try again. */
  const typeNote = el('div');

  /** A change makes an answer about the number out of date. */
  function forgetChoice() {
    choice.hidden = true;
    choice.replaceChildren();
    confirmChoice = null;
  }

  /** The choices, filled again when the list arrives: the rest of the form is left alone. */
  function fillTypes(select: HTMLSelectElement) {
    const values = [...new Set([...types, ...(draft.houseType ? [draft.houseType] : [])])];
    select.replaceChildren(
      ...['', ...values].map((value) => {
        const option = el('option', '', value || 'เลือกประเภทบ้าน');
        option.value = value;
        option.disabled = !value; // words that ask, not a choice
        return option;
      }),
    );
    select.value = draft.houseType;
  }

  let typeBox: HTMLSelectElement | null = null;
  function typeSelect(mark?: HTMLElement) {
    const select = el('select');
    select.name = 'houseType';
    typeBox = select;
    fillTypes(select);
    select.addEventListener('change', () => {
      draft.houseType = select.value;
      if (mark) mark.hidden = !!draft.houseType;
      forgetChoice();
    });
    return select;
  }

  function card(m: DraftMember, i: number) {
    const n = i + 1;
    const node = el('fieldset', m.removed ? 'card gone' : 'card');
    const head = el('div', 'card-head');
    head.append(el('strong', '', `คนที่ ${n}`));
    node.append(head);
    const at = <T extends HTMLElement>(name: string, control: T) => {
      control.setAttribute('aria-required', String(name === 'name' || name === 'sex'));
      controls.set(`${n}:${name}`, control);
      return control;
    };

    if (m.removed) {
      node.append(
        el('p', 'leaves', `${m.name} · นำออก: ${REASONS[m.removed]}`),
        button('undo', 'เอากลับ', () => {
          m.removed = null;
          forgetChoice();
          draw();
        }),
      );
      return node;
    }
    head.append(
      // the same button takes the question back
      leaving === m
        ? button('keep', 'ยกเลิก', () => {
            leaving = null;
            draw();
          })
        : button('take-out', 'นำออก', () => {
            // a card that was never saved just goes
            if (m.id === null) draft.members.splice(i, 1);
            else leaving = m;
            problems = [];
            forgetChoice();
            draw();
          }),
    );
    if (leaving === m) {
      const ask = el('div', 'why');
      ask.append(el('span', '', 'นำออกเพราะอะไร'));
      for (const [reason, words] of Object.entries(REASONS) as [RemoveReason, string][])
        ask.append(
          button('reason', words, () => {
            m.removed = reason;
            leaving = null;
            draw();
          }),
        );
      node.append(ask);
    }

    const sex = el('div', 'sex');
    const sexMark = need(m.sex !== null);
    const sexLabel = el('span', '', 'เพศ');
    sexLabel.append(sexMark);
    sex.append(sexLabel);
    for (const [value, words] of [['male', 'ชาย'], ['female', 'หญิง']] as const) {
      const radio = el('input');
      radio.type = 'radio';
      radio.name = `sex-${n}`;
      radio.checked = m.sex === value;
      if (value === 'male') at('sex', radio);
      radio.addEventListener('change', () => {
        m.sex = value;
        sexMark.hidden = true;
        forgetChoice();
      });
      const label = el('label', 'pick');
      label.append(radio, words);
      sex.append(label);
    }

    // one of the two: typing in one empties the other, and emptying it brings the other back
    const before = draftFrom(opened).members.find((x) => x.id === m.id);
    const age = input('age', m.age, (value) => {
      m.age = value;
      m.birthYear = year.value = value ? '' : (before?.birthYear ?? '');
    });
    const year = input('birthYear', m.birthYear, (value) => {
      m.birthYear = value;
      m.age = age.value = value ? '' : (before?.age ?? '');
    });
    age.inputMode = year.inputMode = 'numeric';
    const ages = el('div', 'ages');
    ages.append(field('อายุ', at('age', age)), el('span', 'or', 'หรือ'), field('ปีเกิด พ.ศ.', at('birth_year', year)));

    const diseases = el('div', 'diseases');
    diseases.append(el('span', '', 'โรคประจำตัว'));
    const chips = new Map<string, HTMLElement>();
    /** "ไม่มี" is pressed whenever nothing else is. */
    const press = () => {
      none.setAttribute('aria-pressed', String(!m.diseases.length && !m.otherDisease.trim()));
      for (const [disease, chip] of chips) chip.setAttribute('aria-pressed', String(m.diseases.includes(disease)));
    };
    const none = button('chip', 'ไม่มี', () => {
      m.diseases = [];
      m.otherDisease = other.value = '';
      press();
      forgetChoice();
    });
    diseases.append(none);
    for (const disease of COMMON_DISEASES) {
      const chip = button('chip', disease, () => {
        const on = !m.diseases.includes(disease);
        m.diseases = on ? [...m.diseases, disease] : m.diseases.filter((d) => d !== disease);
        press();
        forgetChoice();
      });
      chips.set(disease, chip);
      diseases.append(chip);
    }
    const other = input('otherDisease', m.otherDisease, (value) => {
      m.otherDisease = value;
      press();
    });
    press();
    other.placeholder = 'โรคอื่น พิมพ์เอง';
    other.setAttribute('aria-label', 'โรคประจำตัวอื่น');
    diseases.append(other);

    const nameMark = need(m.name.trim() !== '');
    const name = input('name', m.name, (value) => {
      m.name = value;
      nameMark.hidden = value.trim() !== '';
    });
    const disability = input('disability', m.disability, (value) => (m.disability = value));
    disability.placeholder = 'ไม่มี';

    node.append(
      field('ชื่อ-นามสกุล', at('name', name), nameMark),
      ...problem(n, 'name'),
      sex,
      ...problem(n, 'sex'),
      ages,
      ...problem(n, 'age', 'birth_year'),
      diseases,
      ...problem(n, 'disease'),
      field('ความพิการ', disability),
      ...problem(n, 'disability'),
    );
    return node;
  }

  function draw() {
    // a redraw must not throw the user back to the top
    const scroller = element.parentElement;
    const top = scroller?.scrollTop ?? 0;
    controls.clear();
    wrong = null;
    const parts: HTMLElement[] = [];
    if (opened.shared_house_ids.length > 1) parts.push(el('p', 'note', 'บ้านที่ใช้ข้อมูลเดียวกันจะเปลี่ยนตาม'));
    if (source.fake) parts.push(el('p', 'badge', 'ข้อมูลสมมติ'));
    if (opened.house_no === null) {
      const no = input('newNo', draft.newNo, (value) => (draft.newNo = value));
      no.placeholder = 'เว้นว่างได้ เช่น 99/1';
      controls.set('0:house_no', no);
      parts.push(field('บ้านเลขที่', no), ...problem(0, 'house_no'));
    }
    const typeMark = opened.household_id === null ? need(!!draft.houseType) : undefined;
    const type = typeSelect(typeMark);
    controls.set('0:house_type', type);
    parts.push(field('ประเภทบ้าน', type, typeMark), typeNote, ...problem(0, 'house_type'));
    const cards = draft.members.map(card);
    parts.push(...cards);
    parts.push(
      button('add', '＋ เพิ่มสมาชิก', () => {
        draft.members.push(blankMember());
        forgetChoice();
        draw();
        added?.scrollIntoView({ block: 'nearest' });
      }),
      ...problem(0, 'members'),
    );
    added = cards.at(-1) ?? null;
    body.replaceChildren(...parts, say, choice);
    element.replaceChildren(body, foot);
    if (scroller) scroller.scrollTop = top;
  }

  function waiting(yes: boolean) {
    busy = yes;
    body.disabled = yes;
    save.disabled = yes;
    save.textContent = yes ? 'กำลังบันทึก...' : 'บันทึก';
    if (confirmChoice) confirmChoice.disabled = yes;
  }

  function showChoice(canShare: boolean) {
    share = false;
    const pick = (value: boolean, words: string, allowed: boolean) => {
      const radio = el('input');
      radio.type = 'radio';
      radio.name = 'share';
      radio.checked = value === share;
      radio.disabled = !allowed;
      radio.addEventListener('change', () => (share = value));
      const label = el('label', 'pick');
      label.append(radio, words);
      return label;
    };
    confirmChoice = button('confirm', 'ยืนยันและบันทึก', () => void send(true));
    choice.replaceChildren(
      el('p', '', 'เลขนี้มีบ้านอื่นใช้แล้ว'),
      pick(false, 'คนละครัวเรือน', true),
      pick(true, 'ครัวเรือนเดียวกัน', canShare),
      ...(canShare ? [] : [el('p', 'note', 'รวมเป็นครัวเรือนเดียวกันไม่ได้ เพราะมีข้อมูลอยู่แล้ว ติดต่อผู้ดูแล')]),
      confirmChoice,
    );
    choice.hidden = false;
    choice.scrollIntoView({ block: 'center' });
  }

  /** `chosen`: the user has said what to do about a used number. */
  async function send(chosen: boolean) {
    if (busy) return;
    waiting(true);
    say.textContent = '';
    if (!types.length) loadTypes();
    problems = check(opened, draft, new Date().getFullYear() + 543);
    leaving = null;
    draw();
    if (problems.length) {
      say.textContent = 'ยังกรอกไม่ครบหรือไม่ถูกต้อง ดูข้อความสีแดง';
      waiting(false); // a locked field cannot take the cursor
      const [first] = problems;
      controls.get(`${first.member}:${first.field}`)?.focus({ preventScroll: true });
      wrong?.scrollIntoView({ block: 'center' });
      return;
    }
    const input = toSave(opened, draft, chosen ? share : null);
    const askAboutNumber = async () => {
      const members = input.members.length > 0;
      const use = await source.checkHouseNo(input.house_id, input.new_no!, members);
      if (use.used) showChoice(use.can_share);
      return use.used;
    };
    try {
      if (input.new_no !== null && !chosen) {
        forgetChoice();
        if (await askAboutNumber()) return waiting(false);
      }
      const saved = await source.save(input);
      forgetChoice();
      opened = saved;
      draft = draftFrom(saved);
      waiting(false);
      on.saved(saved);
    } catch (error) {
      forgetChoice();
      say.textContent = saveErrorText(error);
      const code = error instanceof DataError ? error.message : '';
      try {
        if (code === 'version_conflict' || code === 'members_mismatch') {
          // somebody else saved first: theirs is shown, nothing of theirs is written over
          opened = await source.household(house.id);
          draft = draftFrom(opened);
          say.textContent = `${saveErrorText(error)} ด้านบนคือข้อมูลล่าสุด กรุณากรอกส่วนที่แก้อีกครั้ง`;
          draw();
        } else if (code === 'number_taken' || code === 'cannot_share') await askAboutNumber();
      } catch (again) {
        say.textContent = saveErrorText(again);
      }
      waiting(false);
      // why it was not saved, where it can be seen
      if (choice.hidden) say.scrollIntoView({ block: 'center' });
    }
  }

  function loadTypes() {
    source.houseTypes().then(
      (list) => {
        types = list;
        typeNote.replaceChildren();
        if (typeBox) fillTypes(typeBox);
      },
      // said in place: nothing typed is redrawn or lost
      () => typeNote.replaceChildren(el('p', 'problem', 'โหลดประเภทบ้านไม่ได้'), button('retry', 'ลองใหม่', loadTypes)),
    );
  }

  draw();
  loadTypes();
  return { element, dirty: () => isDirty(opened, draft) };
}
