# Phase 5 Round 1 (Add and Edit Households) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A logged-in volunteer can add and edit a household from the house window, and history logs older than 3 months are deleted.

**Architecture:** One database function `save_household` writes a whole household in one transaction with a version check; a new SQL file adds it to the existing project. On the page, a pure form model (draft, checks, payload) sits under a form view inside the house window; the made-up backend saves in memory in the same shapes.

**Tech Stack:** Vite, TypeScript, Vitest, PGlite (database tests), Supabase (Postgres, pg_cron).

**Spec:** `docs/superpowers/specs/2026-12-27-phase5-editing-design.md`

## Global Constraints

- Made-up data only. Never open `private/`, `.env.local` or the real Excel file.
- No error message, log or thrown string may contain a typed value (name, disease, disability, number).
- Form contents live in memory only, never in `localStorage`/`sessionStorage`.
- The page calls database functions only, never tables. New functions: revoke from `public, anon`; grant to `authenticated`; `security definer set search_path = ''`; first line `app.require_active()`.
- Do not edit `supabase/schema.sql`. The user pastes the new SQL files into Supabase themself.
- UI text is Thai, copied from this plan and the spec.
- Test command: `npx vitest run --exclude ".claude/**" --exclude "**/node_modules/**" --testTimeout 60000`, plus `npx tsc --noEmit`.
- Commit steps run only after the user has said commits are OK. Never commit data files.

## Review Focus

- Phone keyboard, rotation or window resize while the form is open: typed text stays (Task 5).
- "บันทึก" pressed twice quickly: one request only (Task 5).
- Save reached the database but the reply was lost, then pressed again: no duplicate people (Task 1).
- A different account logs in over a kept form: the form is thrown away (Task 6).
- Thai digits in age, birth year or house number: accepted as Arabic digits (Task 4).

## One difference from the spec

The spec asks `search_people` to say which household each hit is. The list on the page already has one row per house (`src/ui/search.ts`), so two households with one number are already listed apart. No change to search.

---

### Task 1: Database functions

**Files:**
- Create: `supabase/phase5.sql`, `supabase/phase5-cron.sql`, `tools/db-save.test.ts`, `tools/db-backup.ts`
- Modify: `tools/db-testbed.ts` (run `phase5.sql` after `schema.sql`), `tools/db-schema.test.ts` (expected list of callable functions), `package.json` (`"db:backup": "node tools/db-backup.ts"`), `supabase/README.md`

**Interfaces (Produces):**
- `save_household(p_house_id text, p_version integer, p_house_type text, p_members jsonb, p_removed jsonb, p_new_no text, p_share boolean) returns jsonb`: same shape as `open_household`.
  - `p_members`: `[{"id": uuid|null, "full_name", "sex", "age_changed": bool, "age": int|null, "birth_year": int|null, "chronic_disease": text|null, "disability": text|null}]`, in display order.
  - `p_removed`: `[{"id": uuid, "reason": "moved"|"died"|"mistake"}]`.
  - `p_version` is null for a house with no household. `p_new_no` is null unless a number is being given. `p_share` is null until the number is known to be used.
- `check_house_no(p_house_id text, p_no text, p_has_members boolean) returns jsonb`: `{"used": bool, "can_share": bool}`.
- `house_types() returns jsonb`: sorted distinct non-null `households.house_type`.
- `open_household` additionally returns `"shared_house_ids": text[]` (every house of this household, sorted; `[]` when none).
- `app.purge_logs() returns void`.
- Errors (message / errcode): `version_conflict`/P0001, `members_mismatch`/P0001, `invalid:<field>:<n>`/22023 (`field` in `name, sex, age, birth_year, disease, disability, house_type, house_no, reason, members`; `n` = 1-based member position, 0 for the house), `number_locked`/22023, `number_taken`/P0001, `cannot_share`/P0001, `nothing_to_save`/22023, `save_failed`/P0001, plus the existing `not_logged_in`, `account_inactive`, `house_not_found`.

**Rules the body must hold:**
- Lock the house row, and every row with the same non-null `map_no` (order by id), `for update`; then the household row. A `p_version` that differs from the household's version (including null against an existing household) is `version_conflict`.
- Every active member of the household appears exactly once in `p_members` or `p_removed`, and no other id appears; else `members_mismatch`.
- Check every value with `jsonb_typeof` / regex before any cast. Trim strings; empty disease or disability becomes null. Limits: name 1-100, disease 200, disability 100, house type 1-50, at most 30 members, age 0-130, birth year (CE) within the last 130 years and not in the future. `sex` is `male` or `female`.
- `age_changed` false keeps `birth_year`, `age`, `age_as_of`. True: `birth_year` given means `age` and `age_as_of` null; else `age` with `age_as_of = app.today()`, or all null.
- Active members get `seq` 1..n in `p_members` order. Removed ones get `removed_at`, `removed_reason`.
- A new household links all houses with the same `map_no`. Refused as `nothing_to_save` when there are no members and no new number.
- Number: allowed only when the house has no `map_no` and no `added_no`; else `number_locked`. Format as the `added_no` check. "Used" = another house (not of this household) has it as `map_no` or `added_no`, or another household has it as `house_no`.
- Used and `p_share` null is `number_taken`. `can_share` = used, at most one other household has the number, and (that household has no active members, or this side has none). This side has members = `p_has_members`, or in the save, `p_members` not empty. `p_share` true while not `can_share` is `cannot_share`.
- Share: if the other household has members, move this house to it (set the emptied own household's `house_no` to null). Otherwise move the other houses to this household (create it if needed) and set the emptied one's `house_no` to null. In both cases this house gets `added_no`.
- Not shared: this house gets `added_no`, its household gets `house_no`.
- Bump `version`, set `updated_at`, `updated_by`. Write one `change_log` row (`action 'save'`, `old_data` and `new_data` = household, members including removed, house ids).
- An `exception` block re-raises the errors above and turns everything else into `save_failed`.

- [ ] **Step 1: Write the failing tests** in `tools/db-save.test.ts`, loading data as `db-schema.test.ts` does. Each is one `it`:
  - anon gets 42501 on all three new functions; the inactive account gets `account_inactive`
  - `saves edits, keeps age and age_as_of when age_changed is false`
  - `a new age is stored as of today; a birth year clears age`
  - `a removed member is hidden, keeps a reason, and the rest are numbered 1..n`
  - `a second save with the old version gives version_conflict and adds nobody` (call the same new-house save twice: member count unchanged)
  - `leaving an active member out gives members_mismatch`
  - `no error message contains the typed value`: for `full_name` of 101 chars, `age: "abc"`, `id: "x"`, assert the message matches `/^(invalid:[a-z_]+:\d+|members_mismatch|save_failed)$/`
  - `a new household on a number with two map houses links both`
  - `staff cannot change a number that exists` → `number_locked`
  - `a used number without a choice gives number_taken`
  - `separate households keep their own members`; `sharing from an empty house opens the other household`; `sharing is refused when both sides have members` (also `check_house_no` gives `can_share: false`)
  - `purge_logs deletes rows older than 3 months and keeps newer ones` for all three log tables
- [ ] **Step 2: Run them; expect failure** (`phase5.sql` missing).
- [ ] **Step 3: Write `supabase/phase5.sql`** (one `begin … commit`, ends with `notify pgrst, 'reload schema';`).
- [ ] **Step 4: Run the whole test command; expect all pass.**
- [ ] **Step 5: Write `supabase/phase5-cron.sql`** (pg_cron extension, job `purge-logs` once a day running `select app.purge_logs()`). Read the current Supabase pg_cron documentation first. PGlite cannot run it, so the user's own Run is its test; add to the README a query on `cron.job` showing the job exists.
- [ ] **Step 6: Write `tools/db-backup.ts`**: asks for the secret key the way the other `db-*` tools do, writes `households`, `houses`, `members` to `private/backup-<date>.json`, prints only the three counts.
- [ ] **Step 7: README** section "เฟส 5": back up, run `phase5.sql`, run `phase5-cron.sql`, check the job.
- [ ] **Step 8: Commit** `feat: database functions for adding and editing households`

### Task 2: Data layer types and Supabase calls

**Files:** Modify `src/data/types.ts`, `src/data/errors.ts`, `src/data/supabase.ts`, `src/data/backend.test.ts`

**Interfaces (Produces):**
```ts
export type RemoveReason = 'moved' | 'died' | 'mistake';
export type MemberInput = { id: string | null; full_name: string; sex: 'male' | 'female'; age_changed: boolean;
  age: number | null; birth_year: number | null; chronic_disease: string | null; disability: string | null };
export type SaveInput = { house_id: string; version: number | null; house_type: string; members: MemberInput[];
  removed: { id: string; reason: RemoveReason }[]; new_no: string | null; share: boolean | null };
// Household gains: shared_house_ids: string[]
// Backend gains:
save(input: SaveInput): Promise<Household>;
checkHouseNo(houseId: string, no: string, hasMembers: boolean): Promise<{ used: boolean; can_share: boolean }>;
houseTypes(): Promise<string[]>;
onSignedOut(fn: (accountClosed: boolean) => void): void;
```

- [ ] **Step 1: Failing tests:** `save calls save_household with p_ names`; `save on a closed account signs out and reports accountClosed true`; `errorText('version_conflict')` is `มีการบันทึกบ้านนี้ไปแล้ว`; `errorText` of `invalid:age:2` is `คนที่ 2: อายุไม่ถูกต้อง`; a non-`DataError` from save gives `ยังไม่ได้บันทึก ลองใหม่อีกครั้ง` (export `saveErrorText(e: unknown): string`).
- [ ] **Step 2: Run; expect failure.**
- [ ] **Step 3: Implement.** `save` uses `held()`. Field words: ชื่อ-นามสกุล, เพศ, อายุ, ปีเกิด, โรคประจำตัว, ความพิการ, ประเภทบ้าน, บ้านเลขที่, เหตุผล, จำนวนสมาชิก.
- [ ] **Step 4: Run; expect pass.**
- [ ] **Step 5: Commit** `feat: save calls and error words`

### Task 3: Made-up data can be saved

**Files:** Modify `src/data/mock.ts`, `src/data/demo.ts`, `src/data/mock.test.ts`

**Interfaces:** Consumes Task 2 types. Produces `mockSource` with `save`, `checkHouseNo`, `houseTypes`; `demoBackend.houseNumbers()` returns numbers saved in this page.

Rules: same results and error messages as Task 1 for `version_conflict`, `number_taken`, `cannot_share`, `number_locked`, `nothing_to_save`. Kept in memory, gone on reload. `house_type` of made-up households becomes `บ้านเดี่ยว`; `house_types` returns `['บ้านเดี่ยว', 'ห้องแถว']`.

- [ ] **Step 1: Failing tests:** `a saved member is returned, counted in the summary and found by search`; `an old version conflicts`; `a number given to a numberless house is listed by houseNumbers`; `sharing shows the same members on both houses`; `save needs a login` (demo backend, 42501).
- [ ] **Step 2: Run; expect failure.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run; expect pass.**
- [ ] **Step 5: Commit** `feat: saving in the made-up data`

### Task 4: Form model

**Files:** Create `src/ui/form-model.ts`, `src/ui/form-model.test.ts`

**Interfaces (Produces):**
```ts
export const COMMON_DISEASES = ['เบาหวาน', 'ความดันโลหิตสูง', 'ไขมันในเลือดสูง', 'โรคหัวใจ', 'โรคไต', 'หอบหืด'];
export type DraftMember = { id: string | null; name: string; sex: 'male' | 'female' | null; age: string; birthYear: string; // พ.ศ.
  diseases: string[]; otherDisease: string; disability: string; removed: RemoveReason | null };
export type Draft = { houseType: string; newNo: string; members: DraftMember[] };
export function draftFrom(h: Household): Draft;
export function blankMember(): DraftMember;
export function isDirty(h: Household, d: Draft): boolean;
export type Problem = { member: number; field: 'name' | 'sex' | 'age' | 'birth_year' | 'house_type' | 'house_no' | 'members'; text: string };
export function check(h: Household, d: Draft, thisYearBE: number): Problem[]; // member is 1-based, 0 = the house
export function toSave(h: Household, d: Draft, share: boolean | null): SaveInput;
```

Rules: a member with a birth year shows it (CE + 543) and an empty age box; otherwise the age box shows `age`. `age_changed` is true when either box differs from `draftFrom`, or the member is new. Both boxes filled: birth year wins. Diseases are joined with `', '`; a stored string is split on `,`, known words into `diseases`, the rest into `otherDisease`. A new member marked removed is dropped. A household with no data starts with one blank member; blank untouched members are ignored by `check` and `toSave`.

- [ ] **Step 1: Failing tests:** `an untouched draft is not dirty and saves age_changed false`; `an unknown disease survives a round trip`; `Thai digits become Arabic` (age `๔๕` → 45, birth year `๒๕๒๔` → 1981, number `๙๙/๑` → `99/1`); `name and sex are required, age is not`; `removing an existing member puts them in removed, not members`; `a house with no data needs a member or a number`.
- [ ] **Step 2: Run; expect failure.**
- [ ] **Step 3: Implement** (`normalizeNo` from `src/map/validate.ts` for numbers).
- [ ] **Step 4: Run; expect pass.**
- [ ] **Step 5: Commit** `feat: form model for a household`

### Task 5: The form

**Files:** Create `src/ui/house-form.ts`, `src/ui/house-form.test.ts`; Modify `src/ui/house-window.ts`, `src/ui/ui.css`

**Interfaces:**
- Consumes Tasks 2 and 4.
- `createHouseForm(house: Anchor, data: Household, source: Backend, on: { saved(h: Household): void; cancel(): void }): { element: HTMLElement; dirty(): boolean }`
- `createHouseWindow` takes a `Backend` and an added `onSaved(h: Household)`, and returns in addition `editing(): boolean`, `canLeave(): boolean` (true when not dirty, else the answer to `confirm('ยังไม่ได้บันทึก ทิ้งสิ่งที่กรอกไหม')`).

Behaviour: the spec's sketch and table. Heading `กำลังแก้: บ้านเลขที่ N` (or `กำลังเพิ่ม: …`); with `shared_house_ids.length > 1` the note `บ้านที่ใช้ข้อมูลเดียวกันจะเปลี่ยนตาม`. Number box only for a house with no number. A used number shows `เลขนี้มีบ้านอื่นใช้แล้ว` with radios `คนละครัวเรือน` (preselected) and `ครัวเรือนเดียวกัน` (disabled unless `can_share`), then `ยืนยันและบันทึก`. Remove asks for the reason on the card, fades it, offers `เอากลับ`. While saving the button is disabled and says `กำลังบันทึก...`. `version_conflict`: show the words, load the household again, redraw the form from the new data. Other failures keep the draft. On success the view returns with the green toast `บันทึกแล้ว` and a note `แก้ล่าสุดโดย <name> เมื่อ <วันที่ เวลา>`. Phone: the form fills the screen, the button row is stuck at the bottom above the keyboard (`--keys`). While editing, `open(sameId)`, `reload()` and resizes leave the form alone.

- [ ] **Step 1: Failing tests** (same DOM stand-in as `search-box.test.ts`): `two presses of save make one request`; `a failed save keeps what was typed`; `open of the same house while editing keeps the form`; `canLeave is true when nothing was typed`.
- [ ] **Step 2: Run; expect failure.**
- [ ] **Step 3: Implement**, replacing the "ยังใช้ไม่ได้ จะทำในเฟส 5" handlers.
- [ ] **Step 4: Run tests and `npx tsc --noEmit`; expect pass.**
- [ ] **Step 5: Commit** `feat: add and edit form`

### Task 6: Leaving, logging out and refreshing

**Files:** Modify `src/main.ts`, `src/ui/account.ts`, `src/ui/summary.ts`, `src/ui/labels.ts`, `src/ui/search-box.ts`

**Interfaces:** `mountSummary(...)` gains `refresh(): void`; `createLayer(...)` gains `setNumber(id: string, no: string): void`; `account.ask(onCancel?: () => void)`; `loggedOut` receives `{ forced: boolean; accountClosed: boolean }`.

Behaviour:
- `canLeave()` is asked before: ✕, Escape, tapping another house or empty map, the home button, opening the summary, a search choice, and the log out button. `beforeunload` warns while dirty.
- Forced logout while dirty and the account not closed: keep the form, say `ล็อกอินหมดอายุ กรุณาล็อกอินใหม่`, open the login. Same name logs in: form stays. Another name: discard and go home. Login cancelled: discard and go home. Account closed: discard.
- After a save: `summary.refresh()`; a new number goes to the drawn house, its anchor and its label; the search is forgotten so it runs fresh.

- [ ] **Step 1: Failing tests** for the logout decision as a pure function `afterLogin(before: string, now: string): 'keep' | 'discard'` and in `account` that `loggedOut` gets `forced: true` when `onSignedOut` fires without the button.
- [ ] **Step 2: Run; expect failure.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run tests, `npx tsc --noEmit`, and a demo build (both `VITE_SUPABASE_*` empty); expect pass and no `supabase.co` in the output.**
- [ ] **Step 5: Commit** `feat: keep typed data safe and refresh after saving`

### Task 7: Check in the browser and hand over

- [ ] **Step 1: In the demo build**, on desktop, tablet and phone sizes, walk every row of PLAN.md 6.1 and the spec's "ตอนกดบันทึก" table. Screenshot the form on each size.
- [ ] **Step 2: Update** `docs/superpowers/specs/2026-12-25-data-contract-design.md` section 4 with the new functions.
- [ ] **Step 3: Tell the user** in plain Thai the order for the real database: `npm run db:backup`, run `phase5.sql`, run `phase5-cron.sql`, try one made-up person on an empty house, then remove them. The phase ends when a real อสม. can do it alone.
- [ ] **Step 4: Commit** `docs: data contract and handover for editing`
