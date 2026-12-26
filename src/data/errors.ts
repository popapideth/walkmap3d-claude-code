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

export function errorText(e: unknown) {
  if (e instanceof DataError) {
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
