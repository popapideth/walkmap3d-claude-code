/** Where each house is drawn: for labels, tapping and flying to it. Takes the arranged map. */
import { clampState, mapToWorld, pose, project, rayThrough, type Ndc, type Params, type State } from '../camera/math.ts';
import { HALF_DEPTH, halfWidth } from '../map/arrange.ts';
import { displayPoint } from '../map/layout.ts';
import type { HouseType, Mark, MapData } from '../map/types.ts';

export type Anchor = {
  id: string; no: string | null; type: HouseType; marks: Mark[];
  x: number; z: number; halfW: number; halfD: number; height: number; labelY: number;
};

/** How close a house is shown when flown to. */
const FLY_T = 0.85;
/** Walls and roof together. */
const HEIGHT = 3;

export const houseAnchors = (map: MapData): Anchor[] =>
  map.houses.map((h) => ({
    id: h.id, no: h.no, type: h.type, marks: h.marks,
    ...mapToWorld(...displayPoint([h.u, h.v])),
    halfW: halfWidth(h) / 10, halfD: HALF_DEPTH / 10, height: HEIGHT,
    // above the crown or the star that floats over the roof
    labelY: h.marks.includes('village_head') ? 6 : h.marks.includes('volunteer') ? 4.8 : HEIGHT,
  }));

export type Box = { left: number; top: number; right: number; bottom: number };

/** The house's outline on a screen of width x height. null = behind the camera. */
export function screenBox(a: Anchor, s: State, p: Params, width: number, height: number): Box | null {
  const box = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
  for (const x of [a.x - a.halfW, a.x + a.halfW]) {
    for (const y of [0, a.height]) {
      for (const z of [a.z - a.halfD, a.z + a.halfD]) {
        const n = project(s, p, width / height, { x, y, z });
        if (!n) return null;
        const [px, py] = [((n.nx + 1) / 2) * width, ((1 - n.ny) / 2) * height];
        box.left = Math.min(box.left, px);
        box.right = Math.max(box.right, px);
        box.top = Math.min(box.top, py);
        box.bottom = Math.max(box.bottom, py);
      }
    }
  }
  return box;
}

/** Roof ridge of an ordinary house: what really hides the house behind, lower than the box. */
const SOLID = 2.4;

/** How far along the line of sight it enters the house, or null if it misses. */
function hit(a: Anchor, from: number[], dir: number[]) {
  const lo = [a.x - a.halfW, 0, a.z - a.halfD];
  const hi = [a.x + a.halfW, SOLID, a.z + a.halfD];
  let [near, far] = [0, Infinity];
  for (let i = 0; i < 3; i++) {
    const t0 = (lo[i] - from[i]) / dir[i];
    const t1 = (hi[i] - from[i]) / dir[i];
    near = Math.max(near, Math.min(t0, t1));
    far = Math.min(far, Math.max(t0, t1));
  }
  return near <= far ? near : null;
}

/**
 * The house under a screen pixel: the one seen there. A tap just beside a house (roof tip, or a
 * finger on a tiny one) goes by its outline instead, the one in front of several.
 */
export function pickHouse(
  anchors: Anchor[], s: State, p: Params, width: number, height: number, px: number, py: number,
): string | null {
  const [nx, ny] = [(px / width) * 2 - 1, 1 - (py / height) * 2];
  const { position } = pose(s, p);
  const from = [position.x, position.y, position.z];
  const dir = rayThrough(s, p, nx, ny, width / height);
  let seen: { id: string; at: number } | null = null;
  let beside: Anchor | null = null;
  for (const a of anchors) {
    const at = hit(a, from, dir);
    if (at !== null && (!seen || at < seen.at)) seen = { id: a.id, at };
    if (seen || (beside && a.z <= beside.z)) continue;
    const b = screenBox(a, s, p, width, height);
    if (b && px >= b.left && px <= b.right && py >= b.top && py <= b.bottom) beside = a;
  }
  return seen?.id ?? beside?.id ?? null;
}

/**
 * The view that shows this house, close up, at `focus` on the screen. Kept within the map's limits,
 * unless that would leave the house where `covered` says something is on top of it.
 */
export function flyTo(
  a: Anchor, p: Params, aspect: number, focus: Ndc, covered?: (at: Ndc) => boolean, t = FLY_T,
): State {
  const s = { t, x: 0, z: 0 };
  // Where the line of sight through `focus` passes 1 unit above the ground, about mid house.
  const { position } = pose(s, p);
  const dir = rayThrough(s, p, focus.nx, focus.ny, aspect);
  const k = (1 - position.y) / dir[1];
  const exact = { t: s.t, x: a.x - dir[0] * k, z: a.z - (position.z + dir[2] * k) };
  const kept = clampState(exact, p, aspect);
  const at = covered && project(kept, p, aspect, { x: a.x, y: 1, z: a.z });
  return covered && (!at || covered(at)) ? exact : kept;
}
