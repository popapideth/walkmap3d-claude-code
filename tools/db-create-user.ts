/**
 * Makes an account with its profile, or sets a new password.
 *   npm run db:user
 *   npm run db:user -- --reset
 * The password is typed hidden and never printed or saved.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { adminClient, ask, loginEmail, publicClient, run, UserError } from './db-lib.ts';

async function askPassword() {
  const password = await ask('รหัสผ่าน (อย่างน้อย 8 ตัว): ', true);
  if (password.length < 8) throw new UserError('รหัสผ่านสั้นเกินไป');
  if ((await ask('พิมพ์รหัสผ่านอีกครั้ง: ', true)) !== password) throw new UserError('รหัสผ่านสองครั้งไม่ตรงกัน');
  return password;
}

async function findUser(supabase: SupabaseClient, email: string) {
  for (let page = 1; ; page++) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw new UserError(`อ่านรายชื่อบัญชีไม่ได้ (${error.code ?? error.status})`);
    const user = data.users.find((u) => u.email === email);
    if (user || data.users.length < 1000) return user;
  }
}

/** Log in the way the website will, to show the account really works. */
async function tryLogin(email: string, password: string) {
  const supabase = publicClient();
  const login = await supabase.auth.signInWithPassword({ email, password });
  if (login.error) throw new UserError(`บัญชีสร้างแล้ว แต่ลองล็อกอินไม่ผ่าน (${login.error.code ?? login.error.status})`);
  const profile = await supabase.rpc('my_profile');
  await supabase.auth.signOut({ scope: 'local' });
  if (profile.error) throw new UserError(`ล็อกอินได้ แต่เรียกข้อมูลบัญชีไม่ได้ (${profile.error.code})`);
  console.log(`ลองล็อกอินแล้วผ่าน: ${profile.data.display_name} (${profile.data.role})`);
}

run(import.meta.url, async () => {
  const reset = process.argv.includes('--reset');
  const supabase = await adminClient();
  const email = loginEmail(await ask('username (a-z กับ 0-9 ยาว 3-20 ตัว): '));
  if (!email) throw new UserError('username ใช้ได้แค่ a-z กับ 0-9 ยาว 3-20 ตัว');

  if (reset) {
    const user = await findUser(supabase, email);
    if (!user) throw new UserError('ไม่พบ username นี้');
    const password = await askPassword();
    const { error } = await supabase.auth.admin.updateUserById(user.id, { password });
    if (error) throw new UserError(`ตั้งรหัสใหม่ไม่สำเร็จ (${error.code ?? error.status})`);
    console.log('ตั้งรหัสผ่านใหม่แล้ว');
    return tryLogin(email, password);
  }

  const display_name = (await ask('ชื่อที่แสดงในเว็บ: ')).trim();
  if (!display_name) throw new UserError('ต้องใส่ชื่อ');
  const role = (await ask('สิทธิ์ พิมพ์ staff (อสม./รพ.สต.) หรือ admin: ')).trim().toLowerCase();
  if (role !== 'staff' && role !== 'admin') throw new UserError('สิทธิ์ต้องเป็น staff หรือ admin');
  const password = await askPassword();

  const created = await supabase.auth.admin.createUser({ email, password, email_confirm: true });
  if (created.error) throw new UserError(`สร้างบัญชีไม่สำเร็จ (${created.error.code ?? created.error.status}) username อาจมีแล้ว`);
  const { error } = await supabase.from('profiles').insert({ user_id: created.data.user.id, display_name, role });
  if (error) {
    await supabase.auth.admin.deleteUser(created.data.user.id);
    throw new UserError(`ตั้งสิทธิ์ไม่สำเร็จ (${error.code}) จึงยกเลิกบัญชีนี้แล้ว`);
  }
  console.log('สร้างบัญชีแล้ว');
  await tryLogin(email, password);
});
