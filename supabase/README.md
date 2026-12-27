# วิธีตั้งฐานข้อมูล (ทำครั้งเดียว)

ทำตามลำดับ 1 ถึง 6 ถ้าขั้นไหนขึ้นข้อความผิดพลาด ให้หยุดตรงนั้น แล้วส่งข้อความนั้นให้ Claude
(ข้อความของสคริปต์ไม่มีชื่อคน แต่ **ห้ามส่ง secret key หรือรหัสผ่าน**)

## ก่อนเริ่ม
- คำสั่งทั้งหมดพิมพ์ใน PowerShell ที่ **โฟลเดอร์หลักของโปรเจกต์** (โฟลเดอร์ที่มี `package.json` และ `private/`)
  หลังรวมงานส่วนข้อมูลเข้ามาแล้ว
- พิมพ์ `npm install` หนึ่งครั้ง
- ต้องใช้ Node.js รุ่น 22.18 ขึ้นไป (เช็กด้วย `node -v`)

## 1. สร้างโปรเจกต์ Supabase
1. เข้า https://supabase.com สมัครหรือล็อกอิน แล้วกด **New project**
2. ตั้งชื่อ ตั้งรหัสฐานข้อมูล (เก็บไว้ในที่ปลอดภัย) เลือก Region ที่ใกล้ไทย เช่น Singapore
3. แพ็กเกจฟรีอาจหยุดโปรเจกต์ที่ไม่มีคนใช้ 7 วัน เช็กแพ็กเกจและราคาก่อนใช้จริง

## 2. สร้างตารางและสิทธิ์
1. เมนู **SQL Editor** > **New query**
2. เปิดไฟล์ `supabase/schema.sql` เลือกทั้งหมด คัดลอก แล้ววาง
3. กด **Run** ต้องขึ้น Success (ใช้กับโปรเจกต์ใหม่ รันครั้งเดียว)

## 3. ปิดการสมัครเอง
เมนู **Authentication** > **Sign In / Providers** > ปิด **Allow new users to sign up** แล้วกดบันทึก

## 4. ใส่ที่อยู่โปรเจกต์ในเครื่อง
สร้างไฟล์ชื่อ `.env.local` ในโฟลเดอร์หลักของโปรเจกต์ มี 2 บรรทัด:

```
VITE_SUPABASE_URL=https://ชื่อโปรเจกต์ของคุณ.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_xxxxx
```

- ค่าทั้งสองดูได้จากปุ่ม **Connect** หรือเมนู **Project Settings** > **API Keys**
- **ห้ามใส่ secret key (`sb_secret_...`) ในไฟล์นี้** สคริปต์จะถามเองตอนรัน และไม่เก็บไว้

## 5. ใส่บ้าน แล้วสร้างบัญชี
```powershell
npm run db:seed
```
สคริปต์จะถาม secret key (อยู่หน้า API Keys) วางแล้วกด Enter ตัวอักษรจะไม่แสดง

```powershell
npm run db:user
```
ตอบคำถาม: username, ชื่อที่แสดง, สิทธิ์ (`admin` หรือ `staff`), รหัสผ่าน
สร้างบัญชี admin ของคุณก่อน ท้ายสุดต้องขึ้นว่า **ลองล็อกอินแล้วผ่าน**

## 6. นำเข้าข้อมูลจาก Excel
วางไฟล์ไว้ใน `private/` ปิด Excel แล้ว **ตรวจไฟล์ก่อน** (ยังไม่บันทึกอะไร):

```powershell
npm run db:import -- private/ชื่อไฟล์.xlsx --check
```
ถ้าขึ้นเลขแถว ให้แก้ใน Excel แล้วตรวจใหม่ ถ้าผ่านแล้วจึงนำเข้าจริง:

```powershell
npm run db:import -- private/ชื่อไฟล์.xlsx
```
ต้องได้ **188 ครัวเรือน 473 คน** และมีรายการเลขที่ไม่อยู่ในแผนที่ (ถ้ามี)
นำเข้าได้ครั้งเดียว ถ้ามีข้อมูลแล้วสคริปต์จะไม่ทำซ้ำ

## เฟส 5: ให้เพิ่มและแก้ข้อมูลครัวเรือนได้

ทำครั้งเดียว ตามลำดับ กับฐานข้อมูลที่ทำข้อ 1-6 แล้ว **ทำก่อนเปิดหน้าเว็บรุ่นใหม่ให้คนใช้**

1. สำรองข้อมูล (ถาม secret key เหมือนเดิม):
   ```powershell
   npm run db:backup
   ```
   ต้องขึ้นว่าสำรองแล้ว พร้อมจำนวนครัวเรือน บ้าน และสมาชิก ไฟล์อยู่ใน `private/` ห้ามส่งให้ใคร
   แล้วเช็กใน SQL Editor ว่าไม่มีข้อมูลเดิมที่ยาวเกินกว่าที่ฟอร์มรับ (ได้แค่ตัวเลข ไม่มีชื่อ) **ทุกช่องต้องเป็น 0** ถ้าไม่เป็น 0 ให้บอก Claude
   ```sql
   select count(*) filter (where char_length(full_name) > 100) as long_name,
          count(*) filter (where char_length(chronic_disease) > 200) as long_disease,
          count(*) filter (where char_length(disability) > 100) as long_disability,
          (select count(*) from (select 1 from public.members where removed_at is null
             group by household_id having count(*) > 30) big) as over_30_members
   from public.members where removed_at is null;
   ```
2. SQL Editor: วางไฟล์ `supabase/phase5.sql` ทั้งไฟล์ แล้วกด **Run** ต้องขึ้น Success
3. SQL Editor: วางไฟล์ `supabase/phase5-cron.sql` แล้วกด **Run**
4. เช็กว่ามีงานตั้งเวลา: รันคำสั่งนี้ ต้องเห็นหนึ่งแถวชื่อ `purge-logs`
   ```sql
   select jobname, schedule, active from cron.job where jobname = 'purge-logs';
   ```
   วันถัดไปดูผลการทำงานได้ด้วย
   ```sql
   select status, start_time from cron.job_run_details
   where jobid = (select jobid from cron.job where jobname = 'purge-logs') order by start_time desc limit 5;
   ```

## เฟส 5: ปุ่มผู้ดูแล

ทำหลังหัวข้อข้างบนแล้ว **ทำก่อนเปิดหน้าเว็บรุ่นที่มีปุ่มผู้ดูแลให้คนใช้**

1. `npm install` แล้วสำรองข้อมูล: `npm run db:backup`
2. SQL Editor: วางไฟล์ `supabase/phase5.sql` ทั้งไฟล์อีกครั้ง แล้วกด **Run** ต้องขึ้น Success
   (แก้หนึ่งบรรทัด ให้บ้านที่แยกออกมายังมีเลขเมื่อเพิ่มข้อมูลภายหลัง รันซ้ำได้ ข้อมูลไม่เปลี่ยน)
3. SQL Editor: วางไฟล์ `supabase/phase5-admin.sql` ทั้งไฟล์ แล้วกด **Run** ต้องขึ้น Success
4. ล็อกอินหน้าเว็บด้วยบัญชีสิทธิ์ `admin` (สร้างด้วย `npm run db:user`) ต้องเห็นปุ่ม **ส่งออก Excel** ที่มุมขวาล่าง
   และหัวข้อ **เฉพาะผู้ดูแล** ในหน้าต่างบ้านที่มีอะไรให้จัดการ

สิ่งที่ผู้ดูแลทำได้: กู้คนที่นำออก, แก้หรือลบเลขบ้านที่ใส่จากหน้าเว็บ, แยกครัวเรือนที่รวมจากหน้าเว็บ, ส่งออก Excel
ลองกับคนหรือบ้านสมมติก่อน ไม่มีปุ่มลบถาวร ถ้าชาวบ้านขอให้ลบข้อมูล ต้องให้ผู้ดูแลโปรแกรมลบในฐานข้อมูล

ไฟล์ Excel ที่ส่งออกมีข้อมูลสุขภาพ ห้ามเก็บในโฟลเดอร์โปรเจกต์ที่อัปขึ้นเว็บหรือ git และห้ามส่งต่อ

---

## งานที่ใช้ภายหลัง
- **ลืมรหัสผ่าน** (กู้ทางอีเมลไม่ได้): `npm run db:user -- --reset`
- **คนออกจากทีม**: SQL Editor แล้วรัน (แก้ `ชื่อuser` ให้ตรง)
  ```sql
  update public.profiles set active = false
  where user_id = (select id from auth.users where email = 'ชื่อuser@walkmap.invalid');
  ```
- **แก้ map.json แล้วมีบ้านเพิ่ม**: `npm run db:seed` อีกครั้ง (ไม่ลบของเดิม)
- **เลขที่ไม่อยู่ในแผนที่**: ข้อมูลครัวเรือนเก็บไว้ครบ แต่ยังเปิดดูหรือค้นหาในเว็บไม่ได้
  จนกว่าจะมีบ้านเลขนั้นใน map.json แล้วรัน `npm run db:seed`
