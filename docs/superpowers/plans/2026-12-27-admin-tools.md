# ปุ่มผู้ดูแล Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** ให้บัญชี `admin` กู้คน ลบถาวร แก้เลขบ้านที่ใส่เพิ่ม แยกครัวเรือน และส่งออก Excel ได้จากหน้าเว็บ

**Architecture:** ฟังก์ชันฐานข้อมูลใหม่ในไฟล์ `supabase/phase5-admin.sql` ตรวจสิทธิ์ admin เองทุกตัว ชั้นข้อมูล (ของจริงและโหมดทดลอง) เพิ่มชนิด `Admin` และหน้าเว็บวางปุ่มในหน้าต่างบ้านเดิมผ่านโมดูลใหม่ `src/ui/admin-panel.ts`

**Tech Stack:** TypeScript, Vite, Vitest, PGlite (เทสต์ SQL), Supabase, `write-excel-file` (มีอยู่แล้วใน devDependencies ย้ายไป dependencies)

**Spec:** `docs/superpowers/specs/2026-12-27-admin-tools-design.md` (รูปข้อมูลเดิม: `docs/superpowers/specs/2026-12-25-data-contract-design.md`)

## Global Constraints
- ข้อมูลสมมติเท่านั้น ห้ามเปิด `private/`, `.env.local`, Excel จริง
- ห้ามแก้ `schema.sql`, `phase5.sql`, `phase5-cron.sql` (รันกับฐานข้อมูลจริงแล้ว) ผู้ใช้เป็นคนวาง SQL ใหม่เอง
- ข้อความ error และ log ของระบบห้ามมีชื่อหรือโรค
- ชื่อคนและข้อมูลในฟอร์มอยู่ในหน่วยความจำเท่านั้น ปิดหน้าต่างแล้วต้องหายจาก DOM
- หน้าเว็บเรียกฟังก์ชันฐานข้อมูลเท่านั้น ใช้ publishable key เท่านั้น
- ปุ่มผู้ดูแลขึ้นเฉพาะตอนดูข้อมูล ไม่ขึ้นตอนแก้ในฟอร์ม
- คำบนปุ่ม: "กู้คืน", "ลบถาวร", "แก้เลขบ้าน", "แยกครัวเรือน", "ส่งออก Excel"
- หัวคอลัมน์ Excel: บ้านเลขที่, ประเภทบ้าน, สมาชิกคนที่, ชื่อ-นามสกุล, อายุ, เพศ, โรคประจำตัว, สถานะความพิการ
- TDD ทุกงาน คำสั่งเทสต์ทั้งหมด: `npx vitest run --exclude ".claude/**" --exclude "**/node_modules/**" --testTimeout 60000` และ `npx tsc --noEmit`
- ทำบน branch ใหม่ `admin-tools` จาก `phase3-ui` ใน worktree

## Review Focus
1. กดปุ่มผู้ดูแลซ้ำตอนเน็ตช้า → ทำครั้งเดียว (Task 4)
2. เปลี่ยนบ้านหรือปิดหน้าต่างขณะรายชื่อคนที่นำออกยังโหลดไม่เสร็จ → ชื่อของบ้านเก่าไม่โผล่ (Task 4)
3. ออกจากระบบหรือล็อกอินหมดอายุขณะเปิดปุ่มผู้ดูแลหรือกล่องยืนยันอยู่ → ปุ่ม กล่อง และชื่อหายหมด (Task 4)
4. ชื่อหรือโรคที่ขึ้นต้นด้วย `=` `+` `-` `@` → ใน Excel เป็นข้อความ ไม่ใช่สูตร (Task 5)
5. ลบคนที่เคยเปลี่ยนชื่อ → ชื่อเก่าก็ต้องไม่เหลือในประวัติ (Task 2)

---

### Task 1: ฐานข้อมูล — ดูคนที่นำออก กู้คืน แก้เลข แยกครัวเรือน

**Files:**
- Create: `supabase/phase5-admin.sql`, `tools/db-admin.test.ts`
- Modify: `tools/db-testbed.ts` (โหลด `phase5-admin.sql` ต่อจาก `phase5.sql`)

**Interfaces:**
- Produces (SQL, `security definer set search_path = ''`, ให้ `authenticated` เท่านั้น):
  - `app.require_admin() returns uuid` — เรียก `app.require_active()` แล้วถ้า role ไม่ใช่ admin: `raise exception 'not_admin' using errcode = '42501'`
  - `admin_house(p_house_id text) returns jsonb` → `{house_id, version, added_no, removed: [{id, full_name, reason}], split_houses: [{house_id, house_no}]}` โดย `split_houses` = บ้านในครัวเรือนนี้ที่มี `added_no` เฉพาะเมื่อครัวเรือนมีบ้าน 2 หลังขึ้นไป นอกนั้น `[]`
  - `admin_restore(p_house_id text, p_version integer, p_member_id uuid) returns jsonb` (รูปเดียวกับ `app.household_json`)
  - `admin_change_number(p_house_id text, p_version integer, p_new_no text, p_confirm_used boolean) returns jsonb` — `p_new_no` null = ลบเลข
  - `admin_split(p_house_id text, p_version integer, p_leaving_house_id text, p_member_ids jsonb) returns jsonb` — คืนครัวเรือนของ `p_house_id` หลังแยก
  - ข้อความ error: `version_conflict`, `members_mismatch`, `too_many_members`, `number_fixed`, `split_first`, `number_taken`, `nothing_to_save`, `invalid:house_no:0`, `not_shared`, `house_not_found`, `save_failed` (แนบ SQLSTATE แบบ `save_household`)

- [ ] **Step 1: เขียนเทสต์ใน `tools/db-admin.test.ts`** ใช้บ้านสมมติชุดเดียวกับ `db-save.test.ts`
  - `staff, anon and a closed account cannot call any admin function` → `not_admin` / permission denied / `account_inactive` ทั้งสองแบบของ `testbed('open'|'closed')`
  - `admin_house lists who was taken out, with the reason`
  - `restore puts the person back last in the household and raises the version`
  - `restore refuses a 31st member` → `too_many_members`; `an old version conflicts`; `a member of another household` → `members_mismatch`
  - `change_number changes only an added number` → บ้านเลขจากแผนที่ได้ `number_fixed`
  - `change_number on a joined house says split_first`
  - `a used number needs confirmation and stays a separate household` → ครั้งแรก `number_taken`, `p_confirm_used = true` สำเร็จ, `household_id` สองบ้านต่างกัน
  - `removing a number clears it` → `house_numbers()` ไม่มีบ้านนั้น
  - `number 012 is refused` → `invalid:house_no:0`
  - `split moves the ticked members to a new household with the same type` — บ้านที่ออกมี `added_no` เดิม, คนที่ไม่ติ๊กและคนที่นำออกแล้วอยู่ครัวเรือนเดิม, `version` ครัวเรือนเดิมเพิ่ม
  - `split with nobody ticked leaves the house with no data` → `household_id` ของบ้านนั้น null
  - `a house the map numbers cannot be split out` และ `houses that share a map number are not shared from the web` → `not_shared`
  - `each action writes one change_log row` action `restore` / `change_number` / `split`
- [ ] **Step 2: รัน** `npx vitest run tools/db-admin.test.ts --testTimeout 60000` Expected: FAIL (ไม่มีไฟล์ SQL)
- [ ] **Step 3: เขียน `phase5-admin.sql`** โครงเดียวกับ `phase5.sql` (`begin; … commit; notify pgrst`) ล็อกแถว `houses` เรียง id ก่อน `households` แล้วจึงเทียบ version หลังแยก `households.house_no` ของครัวเรือนเดิม = `map_no` ของบ้านที่เหลือ ถ้าไม่มีใช้ `added_no`
- [ ] **Step 4: รันซ้ำ** Expected: PASS
- [ ] **Step 5: Commit** `feat: admin database functions for restore, number and split`

### Task 2: ฐานข้อมูล — ลบถาวรและส่งออก

**Files:** Modify `supabase/phase5-admin.sql`, `tools/db-admin.test.ts`

**Interfaces:**
- Produces:
  - `admin_delete_person(p_house_id text, p_version integer, p_member_id uuid) returns jsonb` (รูป `household_json`)
  - `admin_export() returns jsonb` → แถว `{house_no, house_type, seq, full_name, sex, age, chronic_disease, disability}` เฉพาะคนที่ยังอยู่ อายุจาก `app.current_age` เรียงตาม house_no, household id, seq

- [ ] **Step 1: เทสต์**
  - `delete removes a current person and a removed person for good`
  - `no name of theirs is left in any table, old names included` — เปลี่ยนชื่อผ่าน `save_household` สองครั้ง ค้นด้วยชื่อ (ให้มีแถวใน `search_log`) ลบ แล้วแปลงทุกแถวของ `members`, `change_log`, `search_log`, `access_log` เป็นข้อความ ต้องไม่มีทั้งชื่อเก่าและใหม่
  - `other people in the same history rows are kept`
  - `a person who was moved along by joining households is scrubbed too` (อยู่ใน `old_data.others`)
  - `the household stays when the last person is deleted` (เลขบ้านและประเภทบ้านยังอยู่)
  - `the log says who deleted and where, not whom` → action `delete_person`, `old_data = {"house_id": …}`, `new_data` null
  - `export gives active people with today's age` และ `export writes a log row` (action `export`)
  - staff เรียกทั้งสองฟังก์ชันไม่ได้
- [ ] **Step 2: รัน** Expected: FAIL ("function does not exist")
- [ ] **Step 3: เขียนฟังก์ชัน** ลำดับ: เก็บชื่อทุกแบบของ id นั้นจาก `members` และ `change_log` → ลบแถว `search_log` ที่ `kind = 'name'` และชื่อใดชื่อหนึ่งมีคำค้นอยู่ข้างใน → ตัดสมาชิก id นั้นออกจาก `old_data.members`, `new_data.members`, `old_data.others[*].members` → ลบแถว `members` → จดประวัติ
- [ ] **Step 4: รัน** Expected: PASS แล้วรันทั้งชุด
- [ ] **Step 5: Commit** `feat: delete a person for good and export the data`

### Task 3: ชั้นข้อมูลและโหมดทดลอง

**Files:**
- Modify: `src/data/types.ts`, `supabase.ts`, `mock.ts`, `demo.ts`, `errors.ts`
- Test: `src/data/backend.test.ts`, `mock.test.ts`

**Interfaces:**
- Consumes: ฟังก์ชัน SQL ของ Task 1-2
- Produces ใน `types.ts`:
```ts
export type RemovedMember = { id: string; full_name: string; reason: RemoveReason };
export type AdminHouse = {
  house_id: string; version: number | null; added_no: string | null;
  removed: RemovedMember[]; split_houses: { house_id: string; house_no: string }[];
};
export type ExportRow = {
  house_no: string | null; house_type: string | null; seq: number; full_name: string;
  sex: 'male' | 'female' | null; age: number | null; chronic_disease: string | null; disability: string | null;
};
export type Admin = {
  adminHouse(houseId: string): Promise<AdminHouse>;
  restore(houseId: string, version: number | null, memberId: string): Promise<Household>;
  deletePerson(houseId: string, version: number | null, memberId: string): Promise<Household>;
  changeNumber(houseId: string, version: number | null, no: string | null, confirmUsed: boolean): Promise<Household>;
  split(houseId: string, version: number | null, leavingHouseId: string, memberIds: string[]): Promise<Household>;
  exportRows(): Promise<ExportRow[]>;
};
```
  `Backend = DataSource & Editing & Admin & {…เดิม}`
- `errors.ts`: `adminErrorText(e: unknown): string` ข้อความไทยของทุกรหัสใน Task 1 (รหัสที่ไม่รู้จักและเน็ตหลุดใช้คำว่า "ยังไม่ได้ทำ ลองใหม่")

- [ ] **Step 1: เทสต์**
  - `backend.test.ts`: `each admin call goes to its function with the p_ names`; `not_admin does not end the login`
  - `mock.test.ts`: เทสต์ชื่อเดียวกับ Task 1-2 สำหรับ restore, delete, change number, split, export และ `a number removed leaves houseNumbers`
  - `demo`: `the user admin is an admin, others are staff`; `staff get not_admin`
  - `errors`: แต่ละรหัสมีข้อความไทยของตัวเอง
- [ ] **Step 2: รัน** `npx vitest run src/data` Expected: FAIL
- [ ] **Step 3: เขียน** โหมดทดลองต้องเก็บคนที่นำออกไว้ใน `Home.removed` (ตอนนี้ทิ้ง) และย้ายตามตอนรวมครัวเรือน
- [ ] **Step 4: รัน** `npx vitest run src/data && npx tsc --noEmit` Expected: PASS
- [ ] **Step 5: Commit** `feat: admin calls and the made-up admin`

### Task 4: ปุ่มผู้ดูแลในหน้าต่างบ้าน

**Files:**
- Create: `src/ui/admin-panel.ts`, `src/ui/admin-panel.test.ts`
- Modify: `src/ui/confirm.ts`, `house-window.ts`, `account.ts`, `ui.css`, `dom-stub.ts` (เท่าที่เทสต์ต้องใช้), `src/main.ts`

**Interfaces:**
- Consumes: `Admin`, `AdminHouse`, `adminErrorText`
- Produces:
  - `createConfirm(root).ask(question, yes, no, then, opts?: { note?: string; mustTick?: string })` — มี `mustTick` ปุ่ม yes กดไม่ได้จนกว่าจะติ๊ก
  - `account.ts` handler ใหม่ `role(role: 'admin' | 'staff' | null): void` เรียกทุกครั้งที่ล็อกอิน ออก หรืออ่านโปรไฟล์ตอนเปิดหน้า
  - `createAdminPanel(data: Household, info: AdminHouse, admin: Admin & Editing, popup, on: { changed(h: Household): void; failed(text: string): void }): HTMLElement`
  - `createHouseWindow(...)` คืนเพิ่ม `setAdmin(yes: boolean): void`
  - `onSaved` ใน `main.ts` รองรับ `house_no === null` ของบ้านที่เคยมีเลขเพิ่ม (ป้ายหาย ค้นไม่เจอ) รวมถึงบ้านที่ถูกแยกออก

ข้อความกล่องลบถาวร: คำถาม `ลบ "<ชื่อ>" ถาวรใช่ไหม`, note `ไฟล์สำรองและไฟล์ Excel ที่ส่งออกไปแล้วจะยังมีข้อมูลคนนี้อยู่`, mustTick `เข้าใจว่าเอาคืนไม่ได้`, ปุ่ม `ลบถาวร` / `ไม่ลบ`

- [ ] **Step 1: เทสต์**
  - `staff see no admin buttons and nothing is asked of the admin functions`
  - `the admin sees who was taken out, with restore and delete`; `every member card has delete`
  - `nothing is deleted until the box is ticked and the button pressed`
  - `change number is offered only for an added number`; `a used number asks before it is saved`
  - `split is offered only for households joined from the page; ticked members are sent`
  - `no admin buttons while the form is open`
  - `a second press while the first is on its way does nothing`
  - `a late answer for another house or after closing shows nothing`
  - `logging out removes the panel, the question and the names`
  - `after an action the window, the label and the summary follow`; `a conflict says so and loads again`
- [ ] **Step 2: รัน** `npx vitest run src/ui` Expected: FAIL
- [ ] **Step 3: เขียน** หัวข้อส่วนคือ "เฉพาะผู้ดูแล"; ถ้ามีบ้านให้แยกมากกว่าหนึ่งหลัง ให้เลือกด้วยป้าย "บ้านเลขที่ X" และต่อท้าย "(หลังที่เปิดอยู่)"; ปุ่มสูงอย่างน้อย 46px
- [ ] **Step 4: รัน** `npx vitest run src/ui && npx tsc --noEmit` Expected: PASS
- [ ] **Step 5: Commit** `feat: admin buttons in the house window`

### Task 5: ส่งออก Excel

**Files:**
- Create: `src/data/columns.ts`, `src/ui/export.ts`, `src/ui/export.test.ts`
- Modify: `tools/db-import.ts` (ใช้ `COLUMNS` จาก `src/data/columns.ts`), `src/main.ts`, `src/ui/ui.css`, `package.json`

**Interfaces:**
- Consumes: `Admin.exportRows()`, `createConfirm`
- Produces:
  - `exportSheet(rows: ExportRow[]): { value: string | number | null; type: StringConstructor | NumberConstructor }[][]` แถวแรกเป็นหัวคอลัมน์ เพศเขียน "ชาย"/"หญิง" ข้อความทุกช่องเป็นชนิด String เสมอ
  - `mountExport(root, admin: Admin, popup): { show(yes: boolean): void }` ชื่อไฟล์ `ข้อมูลครัวเรือน-YYYY-MM-DD.xlsx`

คำเตือน: `ไฟล์นี้มีข้อมูลสุขภาพ ให้เก็บในคอมของ รพ.สต. เท่านั้น ห้ามส่งต่อ` ปุ่ม `ดาวน์โหลด` / `ไม่ส่งออก`

- [ ] **Step 1: เทสต์** `the headers are the ones the import reads`; `a name starting with = stays text`; `sex is written in Thai, empty stays empty`; `nothing is fetched until the warning is accepted`; `the button is there only for an admin`; `db-import.test.ts` เดิมยังผ่าน
- [ ] **Step 2: รัน** Expected: FAIL
- [ ] **Step 3:** อ่านเอกสารเวอร์ชันที่ติดตั้งของ `write-excel-file` (ทางเข้าสำหรับเบราว์เซอร์ใน `node_modules/write-excel-file/README.md`) ย้ายไป `dependencies` แล้วเขียน โหลดไลบรารีแบบ dynamic `import()` ตอนกดเท่านั้น
- [ ] **Step 4: รันทั้งชุดและ tsc** แล้ว `npm run build` โดยตั้ง `VITE_SUPABASE_*` ว่าง Expected: สำเร็จ และไลบรารี Excel อยู่คนละไฟล์กับโค้ดหลัก
- [ ] **Step 5: Commit** `feat: export the households to Excel`

### Task 6: เอกสารและลองจริงในเบราว์เซอร์

**Files:** Modify `supabase/README.md`, `docs/superpowers/specs/2026-12-25-data-contract-design.md`

- [ ] **Step 1:** README หัวข้อ "เฟส 5 ผู้ดูแล": `npm run db:backup` → วาง `supabase/phase5-admin.sql` กด Run → สร้างบัญชี admin ด้วย `npm run db:user` → ลองด้วยคนสมมติ
- [ ] **Step 2:** data contract: เพิ่มฟังก์ชันผู้ดูแล รูปข้อมูล และรหัส error
- [ ] **Step 3:** ลองในโหมดทดลองที่พอร์ต 5180 (env ว่าง) ล็อกอิน `admin` และ `tester`: ครบทุกปุ่ม จอคอมและมือถือ เปิดไฟล์ Excel ที่ได้ (ข้อมูลสมมติ) ดูหัวคอลัมน์ Expected: ไม่มี error ใน console
- [ ] **Step 4:** รันทั้งชุดและ tsc แล้ว Commit `docs: admin buttons handover`
