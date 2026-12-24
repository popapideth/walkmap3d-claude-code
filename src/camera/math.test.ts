import { describe, expect, it } from 'vitest';
import { DEFAULTS as P, LAND_EDGE_Z, clampState, homeState, mapToWorld, panBy, pose, screenToGround, wheelDelta, zoomAt } from './math.ts';

const rad = (d: number) => (d * Math.PI) / 180;
const S = { t: 0, x: 0, z: 26 };
const A = 1.5;
/** ground point in the middle column at a screen row (0 = top, 1 = bottom), opening view */
const groundAtRow = (row: number) => screenToGround(homeState(A), P, 0, 1 - 2 * row, A)!;

describe('pose', () => {
  it('overview: 45° lens, 32° pitch', () => {
    const q = pose(S, P);
    expect(q.fov).toBeCloseTo(45);
    expect(q.pitch).toBeCloseTo(32);
  });
  it('close up: 12° lens, 25° pitch, picture not lifted', () => {
    const q = pose({ ...S, t: 1 }, P);
    expect(q.fov).toBeCloseTo(12);
    expect(q.pitch).toBeCloseTo(25);
    expect(q.shift).toBeCloseTo(0);
  });
  it('interpolates view height in log space', () => {
    const q = pose({ ...S, t: 0.5 }, P);
    expect(2 * q.distance * Math.tan(rad(q.fov / 2))).toBeCloseTo(Math.sqrt(P.viewH0 * P.viewH1));
  });
  it('always faces -z', () => {
    const q = pose({ t: 0.3, x: 12, z: -5 }, P);
    expect(q.position.x).toBe(12);
    expect(q.position.z).toBeGreaterThan(-5);
  });
});

describe('screenToGround', () => {
  it('returns null above the horizon', () => {
    expect(screenToGround(S, P, 0, 3, A)).toBeNull();
  });
  it('hits the look target where it is drawn, above centre by the lift', () => {
    const g = screenToGround(S, P, 0, 2 * pose(S, P).shift, A)!;
    expect(g.x).toBeCloseTo(0);
    expect(g.z).toBeCloseTo(26);
  });
});

describe('opening view', () => {
  it('is close enough that no sky shows: the top of the screen is still land', () => {
    expect(groundAtRow(0.02).z).toBeGreaterThan(LAND_EDGE_Z);
  });
  it('gives the village most of the screen', () => {
    expect(groundAtRow(0.25).z).toBeLessThan(-20); // river bank near the top
    expect(groundAtRow(1).z).toBeGreaterThan(55); // the user's closer view: the lowest houses need a drag
  });
});

describe('zoomAt', () => {
  it('keeps the ground point under the pointer', () => {
    const from = { t: 0.6, x: 0, z: 0 };
    const before = screenToGround(from, P, 0.3, -0.4, A)!;
    const next = zoomAt(from, P, 0.8, 0.3, -0.4, A);
    const after = screenToGround(next, P, 0.3, -0.4, A)!;
    expect(next.t).toBe(0.8);
    expect(after.x).toBeCloseTo(before.x, 6);
    expect(after.z).toBeCloseTo(before.z, 6);
  });
  it('zooms in place when the pointer is on the sky', () => {
    expect(zoomAt(S, P, 0.4, 0.5, 3, A)).toEqual({ t: 0.4, x: 0, z: 26 });
  });
  it('clamps t', () => {
    expect(zoomAt(S, P, 2, 0, 0, A).t).toBe(1);
    expect(zoomAt(S, P, -1, 0, 0, A).t).toBe(0);
  });
});

describe('panBy', () => {
  const near = { t: 0.6, x: 0, z: 0 };
  it('moves the grabbed point with the pointer', () => {
    const grabbed = screenToGround(near, P, 0, -0.2, A)!;
    const next = panBy(near, P, { nx: 0, ny: -0.2 }, { nx: 0.1, ny: -0.1 }, A);
    const now = screenToGround(next, P, 0.1, -0.1, A)!;
    expect(now.x).toBeCloseTo(grabbed.x, 6);
    expect(now.z).toBeCloseTo(grabbed.z, 6);
  });
  it('does not jump when dragging the sky', () => {
    const next = panBy(homeState(A), P, { nx: 0, ny: 3 }, { nx: 0, ny: 2.98 }, A);
    expect(Math.abs(next.z - homeState(A).z)).toBeLessThan(5);
  });
});

describe('limits and home', () => {
  const clamp = (t: number, x: number, z: number, aspect = 16 / 9) => clampState({ t, x, z }, P, aspect);
  it('allows some slack at the top, less on the right and bottom, none on the left', () => {
    const view = P.viewH0;
    const tight = 100 - (view * (16 / 9)) / 2;
    expect(clamp(0, -500, 0).x).toBeCloseTo(-tight);
    expect(clamp(0, 500, 0).x).toBeCloseTo(tight + 0.15 * view * (16 / 9));
    expect(clamp(0, 0, -500).z).toBeCloseTo(Math.min(12, -100 + view * 1.12) - 0.2 * view);
    expect(clamp(0, 0, 500).z).toBeCloseTo(Math.max(12, 73 - view * 0.61) + 0.1 * view);
  });
  it('pans far enough up close to reach the edges of the map', () => {
    const c = clamp(3, 500, 500);
    expect(c.t).toBe(1);
    expect(c.x).toBeGreaterThan(70);
    expect(c.z).toBeGreaterThan(50);
    expect(clamp(1, 0, -500).z).toBeLessThan(-60);
  });
  it('still pans sideways across the village on a tall screen', () => {
    expect(clamp(0, 500, 12, 0.46).x).toBeGreaterThan(70);
  });
  it('never clamps the opening view', () => {
    for (const a of [0.46, 1, 1.33, 1.78, 2.2]) expect(clampState(homeState(a), P, a)).toEqual(homeState(a));
  });
  it('centres the map on wide screens and the school on tall ones', () => {
    expect(homeState(1.6)).toEqual({ t: 0, x: 0, z: 12 });
    expect(homeState(0.46)).toEqual({ t: 0, x: -47, z: 12 });
  });
  it('maps image pixels to the ground', () => {
    expect(mapToWorld(1000, 707)).toEqual({ x: 0, z: 0 });
    expect(mapToWorld(1100, 607)).toEqual({ x: 10, z: -10 });
  });
});

describe('wheelDelta', () => {
  it('scrolling up zooms in', () => {
    expect(wheelDelta(-100, 0, false)).toBeGreaterThan(0);
  });
  it('line mode matches pixel mode', () => {
    expect(wheelDelta(3, 1, false)).toBeCloseTo(wheelDelta(48, 0, false));
  });
  it('trackpad pinch (ctrl) is amplified', () => {
    expect(Math.abs(wheelDelta(-5, 0, true))).toBeGreaterThan(Math.abs(wheelDelta(-5, 0, false)) * 5);
  });
});

describe('defaults', () => {
  it('uses the values the user chose', () => {
    expect(P).toEqual({ fov0: 45, fov1: 12, pitch0: 32, pitch1: 25, viewH0: 76, viewH1: 23, lift: 0.07 });
  });
});
