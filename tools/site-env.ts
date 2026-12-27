/** What the web build may be made with. The answers never repeat a value. */
export function siteEnvProblem(env: Record<string, string | undefined>): string | null {
  const url = env.VITE_SUPABASE_URL;
  const key = env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return 'ยังไม่ได้ตั้งค่าฐานข้อมูลใน .env.local ถ้าสร้างตอนนี้จะได้เว็บโหมดทดลอง (ข้อมูลสมมติ)';
  if (!url.startsWith('https://')) return 'ที่อยู่ฐานข้อมูลใน .env.local ต้องขึ้นต้นด้วย https://';
  if (!key.startsWith('sb_publishable_') && roleOf(key) !== 'anon') {
    return 'กุญแจใน .env.local ไม่ใช่ publishable key ห้ามนำขึ้นเว็บ';
  }
  return null;
}

/** The role written inside an old style key; null when it is not one. */
function roleOf(key: string): unknown {
  try {
    return JSON.parse(Buffer.from(key.split('.')[1], 'base64url').toString()).role;
  } catch {
    return null;
  }
}
