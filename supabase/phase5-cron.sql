-- แผนที่เดินดิน3D: ลบประวัติที่เก่ากว่า 3 เดือน วันละครั้ง (เฟส 5)
-- วางทั้งไฟล์ใน Supabase > SQL Editor แล้วกด Run หลังจากรัน phase5.sql แล้ว  รันซ้ำได้
-- วิธีตามเอกสาร Supabase Cron: https://supabase.com/docs/guides/cron
create extension if not exists pg_cron with schema pg_catalog;
grant usage on schema cron to postgres;
grant all privileges on all tables in schema cron to postgres;

-- เวลาเป็น UTC: 20:00 = ตีสามเวลาไทย
select cron.schedule('purge-logs', '0 20 * * *', 'select app.purge_logs()');
