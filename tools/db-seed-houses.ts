/**
 * Puts the house ids of public/data/map.json into the database. Safe to run again.
 *   npm run db:seed
 */
import { adminClient, mapHouses, run, seedList, UserError } from './db-lib.ts';

run(import.meta.url, async () => {
  const houses = mapHouses();
  const supabase = await adminClient();
  const { data, error } = await supabase.rpc('seed_houses', { p_houses: seedList(houses) });
  if (error) throw new UserError(`ใส่บ้านไม่สำเร็จ (รหัส ${error.code || 'ต่อไม่ได้'}) เช็กว่าวาง schema.sql แล้ว และ secret key ถูกต้อง`);
  console.log(`บ้านในแผนที่ ${houses.length} หลัง เพิ่มใหม่ ${data.added} หลัง ผูกกับครัวเรือนเพิ่ม ${data.linked} หลัง`);
});
