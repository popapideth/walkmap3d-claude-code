/** Errors of the data side, and the words the page uses for them (the data contract, section 4). */
export class DataError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status = 0,
  ) {
    super(message);
  }
}

/** Not logged in, or the login has run out. */
export const needsLogin = (e: unknown) => e instanceof DataError && (e.code === '42501' || e.status === 401);

const SAVE_WORDS: Record<string, string> = {
  version_conflict: 'มีการบันทึกบ้านนี้ไปแล้ว',
  members_mismatch: 'มีการบันทึกบ้านนี้ไปแล้ว',
  number_locked: 'บ้านหลังนี้มีเลขแล้ว แก้เลขไม่ได้',
  number_taken: 'เลขนี้มีบ้านอื่นใช้แล้ว',
  cannot_share: 'รวมเป็นครัวเรือนเดียวกันไม่ได้ ติดต่อผู้ดูแล',
  nothing_to_save: 'ยังไม่มีอะไรให้บันทึก',
};
const FIELDS: Record<string, string> = {
  name: 'ชื่อ-นามสกุล',
  sex: 'เพศ',
  age: 'อายุ',
  birth_year: 'ปีเกิด',
  disease: 'โรคประจำตัว',
  disability: 'ความพิการ',
  house_type: 'ประเภทบ้าน',
  house_no: 'บ้านเลขที่',
  reason: 'เหตุผล',
  members: 'จำนวนสมาชิก',
};

/** The words for what the database refused in a save, if it is one of those. */
function refusal(message: string) {
  const [, field, n] = /^invalid:([a-z_]+):(\d+)$/.exec(message) ?? [];
  if (field) return `${n === '0' ? '' : `คนที่ ${n}: `}${FIELDS[field] ?? 'ข้อมูล'}ไม่ถูกต้อง`;
  return SAVE_WORDS[message];
}

/** After "บันทึก": anything that is not a clear refusal means it may be tried again. */
export function saveErrorText(e: unknown) {
  const known = e instanceof DataError && (needsLogin(e) || e.message === 'account_inactive' || refusal(e.message));
  return known ? errorText(e) : 'ยังไม่ได้บันทึก ลองใหม่อีกครั้ง';
}

const ADMIN_WORDS: Record<string, string> = {
  not_admin: 'บัญชีนี้ไม่ใช่ผู้ดูแล',
  too_many_members: 'ครัวเรือนนี้มีครบ 30 คนแล้ว กู้คืนไม่ได้',
  number_fixed: 'เลขบ้านนี้แก้จากหน้าเว็บไม่ได้',
  split_first: 'ต้องแยกครัวเรือนก่อน จึงแก้เลขได้',
  nothing_to_save: 'เป็นเลขเดิม ไม่มีอะไรเปลี่ยน',
  not_shared: 'บ้านหลังนี้แยกครัวเรือนไม่ได้',
  house_not_found: 'ไม่พบบ้านหลังนี้',
};

/** After an admin's button: anything that is not a clear refusal means it may be tried again. */
export function adminErrorText(e: unknown) {
  if (e instanceof DataError) {
    const known = ADMIN_WORDS[e.message] ?? refusal(e.message);
    if (known) return known;
    if (needsLogin(e) || e.message === 'account_inactive') return errorText(e);
  }
  return 'ยังไม่ได้ทำ ลองใหม่อีกครั้ง';
}

export function errorText(e: unknown) {
  if (e instanceof DataError) {
    const refused = refusal(e.message);
    if (refused) return refused;
    if (e.code === 'bad_login') return 'username หรือรหัสผ่านไม่ถูกต้อง';
    if (e.code === '42501') return 'กรุณาเข้าสู่ระบบ';
    if (e.status === 401) return 'ล็อกอินหมดอายุ กรุณาล็อกอินใหม่';
    if (e.message === 'account_inactive') return 'บัญชีนี้ใช้งานไม่ได้ ติดต่อผู้ดูแล';
    if (e.message === 'query_too_short') return 'พิมพ์อย่างน้อย 2 ตัวอักษร';
    if (e.message === 'query_too_long') return 'พิมพ์ไม่เกิน 100 ตัวอักษร';
    if (e.code === '22023') return 'ไม่พบบ้านหลังนี้';
  }
  return 'เชื่อมต่อไม่ได้ ลองใหม่อีกครั้ง';
}
