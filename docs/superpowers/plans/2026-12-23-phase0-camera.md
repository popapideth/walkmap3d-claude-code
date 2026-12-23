# Phase 0 Camera Prototype Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** A page with a flat ground, simple landmarks and 20 boxes where the user tunes the camera and zoom.

**Architecture:** All camera math is pure (no DOM, no Three.js) and tested first. A thin layer copies it onto one `PerspectiveCamera`.

**Tech Stack:** Vite, TypeScript, Three.js (WebGLRenderer), Vitest. No UI framework.

**Spec:** `docs/superpowers/specs/2026-12-23-phase0-camera-design.md`, `docs/PLAN.md` §3

## Global Constraints
- One `PerspectiveCamera`, never swapped; no rotation. Screen top = W (-z), right = N (+x).
- t=0: FOV 45°, pitch 30°, horizon at 8% from top. t=1: FOV 12°, pitch 42°, no lens shift.
- `viewHeight` interpolates in log space; `distance = viewHeight / (2*tan(fov/2))`.
- Map space 2000 × 1414 px; `x=(u-1000)*0.1`, `z=(v-707)*0.1`.
- Tab title: `แผนที่ข้อมูลสุขภาพชุมชน บ้านท่าชัยใหม่ หมู่ที่ 11 โรงพยาบาลส่งเสริมสุขภาพตำบลท่าชัย`
- No house numbers, no personal data. Dev panel absent from production build.
- Works on desktop and mobile.

## Review Focus
- Rotate phone / resize window: picture stays undistorted, horizon stays put.
- Lift one finger after a pinch: no jump.
- Zoom with pointer on the sky: zooms around screen centre, no jump.
- Trackpad / line-mode wheel: comparable zoom speed.
- No WebGL: a Thai message instead of a blank page.

---

### Task 1: Scaffold and camera math
**Files:** `package.json`, `tsconfig.json`, `index.html`, `src/camera/math.ts`, `src/camera/math.test.ts`

**Produces:**
```ts
type Params = { fov0, fov1, pitch0, pitch1, viewH0, viewH1, horizon: number }
type State = { t: number; x: number; z: number }
DEFAULTS: Params            // 45,12,30,42,130,30,0.08
pose(s, p): { fov, pitch, distance, position:{x,y,z}, shift }  // shift = fraction of screen height (setViewOffset y / h)
screenToGround(s, p, nx, ny, aspect): {x,z} | null           // nx,ny in -1..1, ny up
zoomAt(s, p, newT, nx, ny, aspect): State                    // keeps ground point under pointer
panBy(s, p, from:{nx,ny}, to:{nx,ny}, aspect): State
clampState(s): State        // t 0..1, x ±100, z ±70
homeState(aspect): State    // aspect>=1: {0,0,26}; portrait: {t:0, x:-47, z:26}
wheelDelta(deltaY, deltaMode, ctrlKey): number               // change in t; positive = zoom in
```
- [ ] Write tests: `pose(t=0)` fov 45, pitch 30, horizon row = 0.08 (`0.5 - 0.5*tan(pitch)/tan(fov/2) - shift`); `pose(t=1)` shift 0, fov 12; viewHeight at t=.5 = sqrt(130*30); camera x equals target x and z is greater (faces -z); `screenToGround(..., ny above horizon)` is null; `zoomAt` keeps the ground point (±1e-6) and falls back to plain zoom when it is null; `panBy` moves the grabbed point to the new pointer; `clampState`; `homeState`; `wheelDelta` line mode ≈ pixel mode ×16, ctrl (pinch) scaled up.
- [ ] `npm test` fails → implement → passes. Commit.

### Task 2: Scene, controls, HUD, dev panel
**Files:** `src/demo-scene.ts`, `src/scene.ts`, `src/camera/apply.ts`, `src/controls.ts`, `src/controls.test.ts`, `src/hud.ts`, `src/devpanel.ts`, `src/main.ts`, `src/style.css`

**Consumes:** Task 1 signatures.
**Produces:** `buildScene(): THREE.Scene`; `applyPose(camera, state, params, width, height)`; `Gesture` class (pure: `down(id,x,y)`, `move(id,x,y)`, `up(id)` → `{pan?, zoom?}`) used by `attachControls`.
- [ ] Test `Gesture`: one finger pans by its delta; two fingers zoom about their midpoint; lifting one finger then moving the other pans only by the new delta. Red → green.
- [ ] Scene: sky colour, ground, river (top), main road, sois, school and temple blocks, 20 boxes with roofs at positions read off `docs/ref/map.jpg`; one sun + hemisphere light.
- [ ] Eased zoom toward pointer; home button eases back; static compass (W top, N right, E bottom, S left); render only when something changed; resize handler; WebGL failure message.
- [ ] Dev panel (`import.meta.env.DEV` dynamic import): sliders for every `Params` field and current t, collapsible, copy-values button.
- [ ] `npm test`, `npm run build` pass. Commit.

### Task 3: Browser check
- [ ] Add `.claude/launch.json`; check t=0 and t=1, desktop and 375×812, home button, console clean; tune `DEFAULTS` if school or horizon is off. Commit.
