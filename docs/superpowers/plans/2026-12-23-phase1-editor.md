# Phase 1 Map Editor Implementation Plan

> Added by the user: the draft includes all places and symbols (incl. banana grove, sugarcane, bridge); the editor edits places too (mode `สถานที่`, in Task 7); house ids never change under any edit; before the Task 8 check, report `mapStats` against roofs ≈ 353, unique numbers 302, อสม. 17, and list duplicates.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `public/data/map.json` holds every house, number, road and landmark on `docs/ref/map.jpg`, checked by the user in a dev-only `/editor`.

**Architecture:** Map types and validation are pure and shared by the site, the editor and the dev server. Claude drafts `map.json` from the image; the main page draws it as boxes; then a canvas editor loads and saves it through two endpoints that exist only in the Vite dev server.

**Tech Stack:** Vite 8, TypeScript, Three.js, Vitest. Editor uses canvas 2D and plain DOM. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-23-phase1-editor-design.md`, `docs/PLAN.md` §5.1, §5.2, §6

## Global Constraints
- Map space 2000 × 1414 px (`map.jpg` 3510×2482 scaled down); `mapToWorld` unchanged. Phase 0 camera unchanged.
- Never guess a house number. Unreadable or cut-off labels go on a list for the user.
- Two houses share a number only for: 54/1, 204/1, 91, 355. The 35/3 label on the temple is not a house.
- Rowhouse units, one entry each: 71/3, 71/5, 71/8, 71/9, 71/10, 5, 5/1, 5/2.
- ร้านข้าว, ร้านซ่อมรถ (232/1) and ประกันภัย have `type: 'shop'`.
- Temple, bank, school are landmarks, not houses.
- `id` is `h001`, `h002`, …; never reused.
- No person or health data anywhere. `map.jpg` and the editor are absent from `dist/`.
- Editor works on desktop and phone (same Wi-Fi). UI text in Thai.
- Tap vs drag: movement of 6 px or less is a tap.

## Review Focus
- Computer and phone both have the editor open; the older one saves → refused, nothing overwritten (Task 4).
- Number typed as `๖๙/๑`, ` 69 / 1 ` or `69-1` → first two become `69/1`, last is rejected (Task 1).
- Finger jitter or the end of a pinch on a phone → no house added or moved (Task 5).
- Save while the dev computer is unreachable → message, edits kept, still marked unsaved (Task 6).
- Undo after adding a house, then add again → a new `id`, never the old one (Task 5).

---

### Task 1: Map types and validation
**Files:** Create `src/map/types.ts`, `src/map/validate.ts`, `src/map/validate.test.ts`

**Produces:**
```ts
type HouseType = 'house'|'shop'|'rowhouse'|'clinic'|'salon'
type Mark = 'village_head'|'volunteer'
type House = { id: string; no: string|null; u: number; v: number; type: HouseType; marks: Mark[]; name?: string }
type Road = { name: string; points: [number, number][]; width: number }
type Landmark = { type: 'school'|'temple'|'bank'|'bridge'|'banana'|'sugarcane'; name: string; u: number; v: number; w?: number; h?: number }
type MapData = { nextId: number; houses: House[]; roads: Road[]; river: [number, number][]; landmarks: Landmark[] }
MAIN_ROAD_NAME = 'ถนนสายหลัก'
normalizeNo(input: string): string | null | undefined   // null = empty, undefined = invalid
validateMap(data: unknown): string[]                    // Thai problem messages; [] = valid
duplicateNumbers(houses: House[]): string[]             // sorted
mapStats(d: MapData): { roofs; uniqueNumbers; volunteers; duplicates: string[] }
```

- [ ] **Step 1: Write failing tests**
```ts
expect(normalizeNo(' 69 / 1 ')).toBe('69/1');
expect(normalizeNo('๖๙/๑')).toBe('69/1');
expect(normalizeNo('  ')).toBeNull();
for (const bad of ['69-1', 'ก12', '69/', '/1']) expect(normalizeNo(bad)).toBeUndefined();
```
`validateMap`: a minimal valid map returns `[]`; one case each returns a problem for: duplicate id, id not matching `/^h\d{3,}$/`, id number ≥ `nextId`, `no` not matching `/^\d+(\/\d+)?$/`, `u` outside 0..2000, `v` outside 0..1414, unknown `type` or mark, road with < 2 points or width ≤ 0, and non-object input (no throw).
`duplicateNumbers` ignores `null`.
- [ ] **Step 2:** `npm test` → FAIL, module not found
- [ ] **Step 3: Implement**
- [ ] **Step 4:** `npm test` → PASS
- [ ] **Step 5: Commit** `feat: map data types and validation`

### Task 2: Draft map.json from the map image
**Files:** Create `public/data/map.json`, `src/map/data.test.ts`, `docs/map-unclear.md`

**Consumes:** Task 1 types and functions. **Produces:** the real `map.json`.

`u,v` of a house = centre of its drawing (between roof and label). Widths: main road 65, other roads 16. Named roads: ซอยเทศบาล 3, ซอยร้านซ่อมโทรศัพท์, ซอยเทศบาล 4, 4/1, 4/2, 5, 6, 7, 8; unnamed roads have `name: ''`. ★ → `volunteer`, crown → `village_head` (69/1). `name` only for businesses named on the map.

- [ ] **Step 1: Write the failing data test**
```ts
expect(validateMap(map)).toEqual([]);
expect(duplicateNumbers(map.houses)).toEqual(['204/1', '355', '54/1', '91']);
for (const no of ['71/3','71/5','71/8','71/9','71/10','5','5/1','5/2'])
  expect(map.houses.filter(h => h.no === no && h.type === 'rowhouse')).toHaveLength(1);
expect(map.houses.filter(h => h.no === '35/3')).toHaveLength(1);
expect(map.houses.filter(h => h.marks.includes('village_head')).map(h => h.no)).toEqual(['69/1']);
```
Add `resolveJsonModule` to `tsconfig.json` if `npm run build` needs it.
- [ ] **Step 2:** `npm test` → FAIL, `map.json` missing
- [ ] **Step 3: Draft.** Cut the image into overlapping tiles (about 600×500 original px, scratchpad only) and read every tile; convert to map space (× 2000/3510); drop repeats in the overlaps.
- [ ] **Step 4: Second pass.** Draw every point and number over `map.jpg` (Python/PIL, scratchpad), read the overlay tile by tile, fix misses, extras and wrong numbers. List doubtful labels with their position in `docs/map-unclear.md`.
- [ ] **Step 5:** `npm test` → PASS. Report house count against the eyeball count of 353 and explain any difference.
- [ ] **Step 6: Commit** `feat: draft map.json from the reference map`

### Task 3: Show the whole layout on the main page
**Files:** Modify `src/scene.ts`, `src/main.ts`; delete `src/demo-scene.ts`

**Produces:** `buildScene(map: MapData): THREE.Scene`

- [ ] **Step 1:** Build roads, river and houses from `map`. Houses: two `InstancedMesh` (bodies, roofs), about 3 × 2.2 × 2.6 world units, roof colour by `type`, village head's roof distinct. Keep phase 0's school, temple and tree-line stand-ins, placed from `landmarks` where one exists; add a bank block.
- [ ] **Step 2:** `main.ts` fetches `` `${import.meta.env.BASE_URL}data/map.json` ``; on failure show `#error` with `โหลดข้อมูลแผนที่ไม่ได้ ลองเปิดหน้านี้ใหม่`.
- [ ] **Step 3:** `npm test`, `npm run build` → pass. In the browser at desktop and mobile size: every house visible, none on a road or in the river, no console errors.
- [ ] **Step 4: Commit** `feat: draw the village layout from map.json`
- [ ] **Step 5: STOP.** Send the user the link and a screenshot; wait for their comments on the layout before Task 4.

### Task 4: Dev-server load and save
**Files:** Create `vite.config.ts`, `tools/editor-server.ts`, `tools/editor-server.test.ts`

**Produces:**
```ts
type Check = { passed: string[] }
loadEditorData(root: string): { map: MapData; check: Check; version: string }  // version = hash of both files
saveEditorData(root: string, body: unknown): { status: 200; version: string }
  | { status: 400; problems: string[] } | { status: 409 }                      // body = { map, check, version }
editorPlugin(): Plugin   // apply: 'serve'
```
Endpoints: `GET /__editor/data`, `POST /__editor/save`, `GET /__editor/map.jpg`. Files written: `public/data/map.json` (2-space) and `docs/map-check.json`, nothing else.

- [ ] **Step 1: Write failing tests** on a temp directory: load with no check file gives `passed: []`; save with the loaded version → 200 and file content equals the sent map; second save with the old version → 409 and file unchanged; invalid map → 400 and file unchanged.
- [ ] **Step 2:** `npm test` → FAIL
- [ ] **Step 3: Implement.** Reject POSTs whose `content-type` is not `application/json` or whose `Origin` host differs from `Host`. The server listens on the Wi-Fi (`--host`), so also set `server.fs.deny` to `['.env', '.env.*', '*.{crt,pem}', '**/.git/**', 'private/**', '*.xlsx']`.
- [ ] **Step 4:** `npm test` → PASS. With `npm run dev`: a dummy `private/probe.xlsx` requested over HTTP returns 403 (delete the probe after); saving does not reload an open page.
- [ ] **Step 5: Commit** `feat: dev-only load and save for the editor`

### Task 5: Editor logic (pure)
**Files:** Create `src/editor/ops.ts`, `history.ts`, `view.ts`, `zones.ts`, `tap.ts`, and `editor.test.ts`

**Produces:**
```ts
// ops.ts — each returns a new MapData
addHouse(d, u, v): { data: MapData; id: string }
updateHouse(d, id, patch: Partial<Omit<House,'id'>>): MapData
removeHouse(d, id): MapData
addLandmark(d, type, u, v), updateLandmark(d, i, patch), removeLandmark(d, i)
addRoad(d, points), updateRoad(d, i, {name?, width?}), removeRoad(d, i)
movePoint(d, road, i, u, v), insertPoint(d, road, after, u, v), removePoint(d, road, i)  // road with <2 points is removed
nearestSegment(road: Road, u, v): { after: number; distance: number }
// history.ts
class History { constructor(data: MapData); get data(); push(next: MapData); undo(): boolean; get dirty(); markSaved(saved: MapData) }
// view.ts
type View = { scale: number; x: number; y: number }
toScreen(view, u, v), toImage(view, sx, sy), zoomAbout(view, factor, sx, sy): View
hitTest(houses: House[], u, v, radius): string | null   // nearest within radius
// zones.ts
zoneOf(u, v): string   // 4 columns A-D × 3 rows 1-3, 'A1'..'D3'
// tap.ts
class TapTracker { down(id, x, y); move(id, x, y); up(id): boolean }  // true only for a tap
```

- [ ] **Step 1: Write failing tests**
  - `updateHouse`, `removeHouse`, `addHouse` and the landmark ops leave every other house `id` unchanged.
  - `addHouse` uses `nextId` (`h007` for 7), type `house`, `no: null`, input unchanged.
  - add → `undo` → add gives a different id (`History` keeps the highest `nextId`).
  - `dirty` is false at start, true after `push`, false after `markSaved(history.data)`, and stays true if `push` happened after the data passed to `markSaved`.
  - `TapTracker`: move of 6 px → tap; 7 px → not; out 20 px and back → not; two fingers down then lifted in either order → neither is a tap.
  - `zoomAbout` keeps the image point under `(sx, sy)` fixed; `hitTest` picks the nearer of two and returns `null` outside the radius; `zoneOf(0,0)='A1'`, `zoneOf(2000,1414)='D3'`.
- [ ] **Step 2:** `npm test` → FAIL
- [ ] **Step 3: Implement**
- [ ] **Step 4:** `npm test` → PASS
- [ ] **Step 5: Commit** `feat: editor operations, history and view math`

### Task 6: Editor page, house mode
**Files:** Create `editor.html`, `src/editor/main.ts`, `draw.ts`, `panel.ts`, `api.ts`, `api.test.ts`, `editor.css`

**Consumes:** Tasks 4, 5; `Gesture` from `src/gesture.ts`.
**Produces:** `api.ts`: `loadData()`, `saveData(body): Promise<{ok:true; version} | {ok:false; message: string}>`

- [ ] **Step 1: Write failing tests** for `saveData` with a stubbed `fetch`: network error → `ok:false`, message `ยังไม่ได้บันทึก ต่อคอมไม่ได้ ลองกดบันทึกอีกครั้ง`; 409 → `มีการบันทึกจากอีกเครื่องแล้ว กรุณาโหลดหน้านี้ใหม่`; 400 → message contains the problems.
- [ ] **Step 2:** `npm test` → FAIL, then implement `api.ts` → PASS
- [ ] **Step 3: Build the page** (spec sketch):
  - Canvas: `map.jpg`, a dot per house, drafted number **above** the dot; no-number houses in another colour. Toggle to hide dots.
  - Drag background = pan; wheel or pinch = zoom; drag a dot = move (one undo step, on release).
  - Tap a dot = select. Tap empty = deselect if something is selected, else add.
  - Panel: number (invalid input shows `เลขบ้านไม่ถูกต้อง` and is not applied), type, อสม., ผู้ใหญ่บ้าน, shop name, `ลบบ้านนี้`; `บันทึก`, `ย้อน`.
  - Zone grid drawn on the map; `โซนนี้ผ่าน` for the zone at screen centre (tap again to untick); count `ตรวจแล้ว N/12 โซน`, total houses, list of duplicate numbers and no-number houses, number search; choosing one centres on it.
  - `beforeunload` warning while unsaved (zone ticks count as unsaved).
  - Width ≤ 700 px: panel is a collapsible bottom sheet; touch hit radius 24 CSS px, mouse 12.
- [ ] **Step 4:** Open `/editor` in the browser, desktop and mobile size: add, move, edit, delete, undo, tick a zone, save, reload and see it kept. Restore test edits with `git checkout -- public/data/map.json` (and remove `docs/map-check.json`).
- [ ] **Step 5: Commit** `feat: map editor, house mode`

### Task 7: Editor road mode
**Files:** Modify `src/editor/main.ts`, `draw.ts`, `panel.ts`

**Consumes:** road ops and `nearestSegment` from Task 5.

- [ ] **Step 1:** Mode switch `บ้าน` / `ถนน` (road mode also edits `river`, listed as `ริมแม่น้ำ`, which cannot be deleted). Tap a road = select; drag its points; tap its line = insert point; `ลบจุด`, `ลบเส้น`, `เพิ่มเส้นใหม่` (tap to place points, `เสร็จ`); edit name and width.
- [ ] **Step 2:** In the browser, desktop and mobile size: each action above, undo, save, reload. Restore test edits as in Task 6.
- [ ] **Step 3:** `npm test`, `npm run build` → pass
- [ ] **Step 4: Commit** `feat: map editor, road mode`

### Task 8: Final check and hand-over
**Files:** Modify `README.txt`

- [ ] **Step 1:** `npm test && npm run build` → pass; `dist/` has no `editor.html` and no `map.jpg`.
- [ ] **Step 2:** README, in plain Thai: start with `npm run dev`, open `http://localhost:5173/editor` (phone: the Network address + `/editor`), how to check a zone and save.
- [ ] **Step 3: Commit** `docs: how to check the map`
- [ ] **Step 4:** Report `mapStats` of `map.json` against ≈ 353 / 302 / 17 and the duplicate list; say where each difference comes from.
- [ ] **Step 5:** Ask the user to check all 12 zones with `docs/map-unclear.md` beside them. Phase 1 is done only when they confirm; then commit their `map.json` and `map-check.json`.
