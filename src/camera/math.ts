/** Camera math for the map. Pure functions: no DOM, no Three.js. Angles in degrees. */

export type Params = {
  fov0: number;
  fov1: number;
  pitch0: number;
  pitch1: number;
  viewH0: number;
  viewH1: number;
  /** How far the overview picture is moved up, as a fraction of screen height. Thins the sky. */
  lift: number;
};
/** t: 0 = overview, 1 = close up. x, z: the ground point the camera looks at. */
export type State = { t: number; x: number; z: number };
export type Ndc = { nx: number; ny: number };

export const DEFAULTS: Params = {
  fov0: 45, fov1: 12, pitch0: 32, pitch1: 25, viewH0: 76, viewH1: 23, lift: 0.12,
};

/** Map image is treated as 2000 x 1414 px; 10 px = 1 world unit. */
export const mapToWorld = (u: number, v: number) => ({ x: (u - 1000) * 0.1, z: (v - 707) * 0.1 });
export const BOUNDS = { x: 100, z: 70 };
/** No land is drawn beyond this: the furthest point of the far bank and its trees. */
export const LAND_EDGE_Z = -118;
/** The near end of the land, just past the last road. The view never goes below it. */
export const LAND_END_Z = 73;
const SCHOOL_X = -37;
/** About where the far bank of the river is: nothing to see beyond it. */
const FAR_BANK_Z = -90;
/** How far past the village the view may be dragged, as a fraction of what is on screen. */
const SLACK = { top: 0.2, right: 0.15 };
/** The opening view, fitted to the picture the user chose: a little closer than the whole village. */
const HOME = { t: 0.27, x: -11.6, z: 15 };
/** Tall screens (phones) open a little further out: the user's choice. */
const HOME_T_TALL = 0.15;
/** The furthest house to the north (right of screen). A narrow screen stops just past it. */
const EAST_HOUSE = 106;

const rad = (d: number) => (d * Math.PI) / 180;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function pose(s: State, p: Params) {
  const fov = lerp(p.fov0, p.fov1, s.t);
  const pitch = lerp(p.pitch0, p.pitch1, s.t);
  const viewH = Math.exp(lerp(Math.log(p.viewH0), Math.log(p.viewH1), s.t));
  const distance = viewH / (2 * Math.tan(rad(fov / 2)));
  return {
    fov,
    pitch,
    distance,
    shift: p.lift * (1 - s.t),
    position: {
      x: s.x,
      y: distance * Math.sin(rad(pitch)),
      z: s.z + distance * Math.cos(rad(pitch)),
    },
  };
}

/** Direction of the line of sight through a screen position (nx, ny in -1..1, ny up), as [x, y, z]. */
export function rayThrough(s: State, p: Params, nx: number, ny: number, aspect: number) {
  const { fov, pitch, shift } = pose(s, p);
  const h = Math.tan(rad(fov / 2));
  const up = (ny - 2 * shift) * h;
  const sin = Math.sin(rad(pitch));
  const cos = Math.cos(rad(pitch));
  return [nx * h * aspect, -sin + up * cos, -cos - up * sin];
}

/** Ground point drawn at a screen position. null = sky. */
export function screenToGround(s: State, p: Params, nx: number, ny: number, aspect: number) {
  const { position } = pose(s, p);
  const [dirX, dirY, dirZ] = rayThrough(s, p, nx, ny, aspect);
  if (dirY > -1e-6) return null;
  const k = position.y / -dirY;
  return { x: position.x + k * dirX, z: position.z + k * dirZ };
}

/** Where a point is drawn, the other way round from screenToGround. null = behind the camera. */
export function project(s: State, p: Params, aspect: number, at: { x: number; y: number; z: number }): Ndc | null {
  const { fov, pitch, shift, position } = pose(s, p);
  const h = Math.tan(rad(fov / 2));
  const sin = Math.sin(rad(pitch));
  const cos = Math.cos(rad(pitch));
  const [dx, dy, dz] = [at.x - position.x, at.y - position.y, at.z - position.z];
  const depth = -dy * sin - dz * cos;
  if (depth <= 0) return null;
  return { nx: dx / (depth * h * aspect), ny: (dy * cos - dz * sin) / (depth * h) + 2 * shift };
}

const onMap = (g: { x: number; z: number } | null): g is { x: number; z: number } =>
  !!g && Math.abs(g.x) <= BOUNDS.x * 1.5 && Math.abs(g.z) <= BOUNDS.z * 1.5;

/**
 * Keeps the screen on the village: the more of it is visible, the less the view can move.
 * 1.12 is how far the screen reaches above the target, per unit of view height.
 * `from`: where the view is now. A view flown past a limit (to show a house beside the window) is not
 * pulled back by the next drag; it just cannot go any further out.
 */
export function clampState(s: State, p: Params, aspect: number, from?: State): State {
  const t = clamp(s.t, 0, 1);
  const viewH = Math.exp(lerp(Math.log(p.viewH0), Math.log(p.viewH1), t));
  const x = Math.max(0, BOUNDS.x - (viewH * aspect) / 2);
  // On a phone the village is wider far away than BOUNDS: go by the last house, plus a little ground.
  const half = (viewH * aspect) / 2;
  const right = aspect < 1 ? EAST_HOUSE + 1.5 - half : x + SLACK.right * viewH * aspect;
  const zMin = Math.min(HOME.z, FAR_BANK_Z + viewH * 1.12) - SLACK.top * viewH;
  // Down to where the bottom of the screen meets the end of the land, and no further.
  const reach = screenToGround({ t, x: 0, z: 0 }, p, 0, -1, aspect)!.z;
  const zMax = Math.max(HOME.z, LAND_END_Z - reach);
  const [fx, fz] = from ? [from.x, from.z] : [s.x, s.z];
  const within = (v: number, lo: number, hi: number, was: number) =>
    clamp(v, from ? Math.min(lo, was) : lo, from ? Math.max(hi, was) : hi);
  return { t, x: within(s.x, -x, right, fx), z: within(s.z, zMin, zMax, fz) };
}

/**
 * Moves the view just enough not to show past either end of the land: the cut edge below, the sky above.
 * `bottom`, `top`: the part of the screen that can be seen (ny), when something covers the rest.
 */
export function onLand(s: State, p: Params, aspect: number, bottom = -1, top = 1): State {
  const at = { t: s.t, x: 0, z: 0 };
  const max = Math.max(HOME.z, LAND_END_Z - screenToGround(at, p, 0, bottom, aspect)!.z);
  const far = screenToGround(at, p, 0, top, aspect);
  // Far out some sky always shows: there, go by how far the map may be dragged.
  const dragged = clampState({ ...at, z: -Infinity }, p, aspect).z;
  const min = far ? Math.min(dragged, LAND_EDGE_Z - far.z) : dragged;
  return { ...s, z: Math.min(max, Math.max(min, s.z)) };
}

/** Change zoom while the ground point under the pointer stays put. */
export function zoomAt(s: State, p: Params, newT: number, nx: number, ny: number, aspect: number): State {
  const next = { ...s, t: clamp(newT, 0, 1) };
  const a = screenToGround(s, p, nx, ny, aspect);
  const b = screenToGround(next, p, nx, ny, aspect);
  // Zooming out brings a flown-past view back within the limits.
  const from = next.t >= s.t ? s : undefined;
  // Sky, or ground far beyond the map: a tiny move there is a huge distance, so zoom in place.
  if (!onMap(a) || !b) return clampState(next, p, aspect, from);
  return clampState({ t: next.t, x: s.x + a.x - b.x, z: s.z + a.z - b.z }, p, aspect, from);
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
  return clampState({ t: s.t, x: s.x + a.x - b.x, z: s.z + a.z - b.z }, p, aspect, s);
}

/** Opening view: the school and the middle of the village on wide screens, the school on tall ones. */
export const homeState = (aspect: number): State =>
  aspect >= 1 ? { ...HOME } : { ...HOME, t: HOME_T_TALL, x: SCHOOL_X };

/** Wheel event to a change in t. Positive = zoom in. */
export function wheelDelta(deltaY: number, deltaMode: number, ctrlKey: boolean): number {
  const px = deltaY * (deltaMode === 1 ? 16 : deltaMode === 2 ? 400 : 1) * (ctrlKey ? 10 : 1);
  return clamp(-px * 0.0008, -0.25, 0.25);
}
