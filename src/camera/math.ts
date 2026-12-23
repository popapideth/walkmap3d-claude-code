/** Camera math for the map. Pure functions: no DOM, no Three.js. Angles in degrees. */

export type Params = {
  fov0: number;
  fov1: number;
  pitch0: number;
  pitch1: number;
  viewH0: number;
  viewH1: number;
  /** Horizon height at t = 0, as a fraction of the screen from the top. */
  horizon: number;
};
/** t: 0 = overview, 1 = close up. x, z: the ground point the camera looks at. */
export type State = { t: number; x: number; z: number };
export type Ndc = { nx: number; ny: number };

export const DEFAULTS: Params = {
  fov0: 45, fov1: 12, pitch0: 30, pitch1: 42, viewH0: 115, viewH1: 30, horizon: 0.08,
};

/** Map image is treated as 2000 x 1414 px; 10 px = 1 world unit. */
export const mapToWorld = (u: number, v: number) => ({ x: (u - 1000) * 0.1, z: (v - 707) * 0.1 });
export const BOUNDS = { x: 100, z: 70 };
const SCHOOL_X = -47;

const rad = (d: number) => (d * Math.PI) / 180;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function pose(s: State, p: Params) {
  const fov = lerp(p.fov0, p.fov1, s.t);
  const pitch = lerp(p.pitch0, p.pitch1, s.t);
  const viewH = Math.exp(lerp(Math.log(p.viewH0), Math.log(p.viewH1), s.t));
  const distance = viewH / (2 * Math.tan(rad(fov / 2)));
  // Lens shift (fraction of screen height) that puts the horizon at p.horizon when t = 0.
  const shift0 = 0.5 - (0.5 * Math.tan(rad(p.pitch0))) / Math.tan(rad(p.fov0 / 2)) - p.horizon;
  return {
    fov,
    pitch,
    distance,
    shift: shift0 * (1 - s.t),
    position: {
      x: s.x,
      y: distance * Math.sin(rad(pitch)),
      z: s.z + distance * Math.cos(rad(pitch)),
    },
  };
}

/** Ground point drawn at a screen position (nx, ny in -1..1, ny up). null = sky. */
export function screenToGround(s: State, p: Params, nx: number, ny: number, aspect: number) {
  const { fov, pitch, shift, position } = pose(s, p);
  const h = Math.tan(rad(fov / 2));
  const up = (ny - 2 * shift) * h;
  const sin = Math.sin(rad(pitch));
  const cos = Math.cos(rad(pitch));
  const dirY = -sin + up * cos;
  if (dirY > -1e-6) return null;
  const k = position.y / -dirY;
  return { x: position.x + k * nx * h * aspect, z: position.z + k * (-cos - up * sin) };
}

const onMap = (g: { x: number; z: number } | null): g is { x: number; z: number } =>
  !!g && Math.abs(g.x) <= BOUNDS.x * 1.5 && Math.abs(g.z) <= BOUNDS.z * 1.5;

export const clampState = (s: State): State => ({
  t: clamp(s.t, 0, 1),
  x: clamp(s.x, -BOUNDS.x, BOUNDS.x),
  z: clamp(s.z, -BOUNDS.z, BOUNDS.z),
});

/** Change zoom while the ground point under the pointer stays put. */
export function zoomAt(s: State, p: Params, newT: number, nx: number, ny: number, aspect: number): State {
  const next = { ...s, t: clamp(newT, 0, 1) };
  const a = screenToGround(s, p, nx, ny, aspect);
  const b = screenToGround(next, p, nx, ny, aspect);
  // Sky, or ground far beyond the map: a tiny move there is a huge distance, so zoom in place.
  if (!onMap(a) || !b) return clampState(next);
  return clampState({ t: next.t, x: s.x + a.x - b.x, z: s.z + a.z - b.z });
}

export function panBy(s: State, p: Params, from: Ndc, to: Ndc, aspect: number): State {
  let a = screenToGround(s, p, from.nx, from.ny, aspect);
  let b = screenToGround(s, p, to.nx, to.ny, aspect);
  if (!onMap(a) || !onMap(b)) {
    // Dragging the sky: measure the same movement at the point the camera looks at instead.
    const ny = 2 * pose(s, p).shift;
    a = screenToGround(s, p, 0, ny, aspect);
    b = screenToGround(s, p, to.nx - from.nx, ny + to.ny - from.ny, aspect);
  }
  if (!a || !b) return s;
  return clampState({ t: s.t, x: s.x + a.x - b.x, z: s.z + a.z - b.z });
}

/** Opening view: the whole village on wide screens, the school in the middle on tall ones. */
export const homeState = (aspect: number): State => ({ t: 0, x: aspect >= 1 ? 0 : SCHOOL_X, z: 26 });

/** Wheel event to a change in t. Positive = zoom in. */
export function wheelDelta(deltaY: number, deltaMode: number, ctrlKey: boolean): number {
  const px = deltaY * (deltaMode === 1 ? 16 : deltaMode === 2 ? 400 : 1) * (ctrlKey ? 10 : 1);
  return clamp(-px * 0.0008, -0.25, 0.25);
}
