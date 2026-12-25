/** Which view shows a chosen house, or all the houses a search found. */
import { BOUNDS, clampState, onLand, project, screenToGround, type Ndc, type Params, type State } from '../camera/math.ts';
import { flyTo, type Anchor } from './anchors.ts';
import { ABOVE_SHEET, focusFor, groupZoom, isPhone, NARROW, selectZoom } from './search-box.ts';

/** The chosen house in the middle of what its window leaves free, without showing the end of the land. */
export function houseView(a: Anchor, p: Params, width: number, height: number, t = selectZoom(width, height)): State {
  // On a narrow screen the land may end behind the window. 20 px lower: its corners are round.
  const bottom = width <= NARROW ? 1 - 2 * (ABOVE_SHEET + 20 / height) : -1;
  return onLand(flyTo(a, p, width / height, focusFor(width, height), t), p, width / height, bottom);
}

export type Rect = { left: number; top: number; right: number; bottom: number };

/** What lies over the map while several houses are listed, down to `listBottom` and `under` px up from the bottom. */
export function coveredBy(width: number, height: number, listBottom: number, under = 60): Rect[] {
  if (width <= NARROW) {
    return [
      { left: 0, top: 0, right: width, bottom: listBottom }, // name and list
      { left: width - 80, top: 0, right: width, bottom: 220 }, // compass and buttons
      { left: 0, top: height - under, right: width, bottom: height }, // roof count, or a list
    ];
  }
  return [
    // name and symbol key: folded on a phone held sideways, open and under a larger name on a computer
    ...(isPhone(width, height)
      ? [{ left: 0, top: 0, right: 275, bottom: 145 }]
      : [{ left: 0, top: 0, right: 310, bottom: 110 }, { left: 0, top: 110, right: 220, bottom: 550 }]),
    { left: width - 380, top: 0, right: width, bottom: listBottom },
    { left: width - 80, top: 0, right: width, bottom: 220 },
    { left: 0, top: height - 60, right: 265, bottom: height },
  ];
}

/** Room kept round the middle of a house, for its walls and its number. */
const ROOM = { x: 24, y: 28 };
/** Places on the screen to try for the middle of the group, the best first. */
const MIDDLES = [0, 0.1, -0.1, 0.2, -0.2, 0.3].flatMap((nx) => [-0.1, -0.2, 0, -0.3, 0.1, -0.5, 0.3].map((ny) => ({ nx, ny })));

/** On a computer a search result's view stays where the map can be dragged: no empty land beside the village. */
function inVillage(s: State, p: Params, width: number, height: number): State {
  return isPhone(width, height) ? s : { ...s, x: clampState(s, p, width / height).x };
}

/** The closest view with none of these houses covered or off the screen. null = too far apart for this screen. */
export function fitView(houses: Anchor[], p: Params, width: number, height: number, covers: Rect[], closest = groupZoom(width, height), anywhere = false): State | null {
  const hold = (s: State) => (anywhere ? s : inVillage(s, p, width, height));
  const aspect = width / height;
  // On a narrow screen the list covers the top, so the river's far side may lie behind it.
  const top = width <= NARROW ? 1 - (2 * covers[0].bottom) / height : 1;
  const mean = (of: (a: Anchor) => number) => houses.reduce((sum, a) => sum + of(a), 0) / houses.length;
  const spots = (s: State) => houses.map((a) => project(s, p, aspect, { x: a.x, y: 1, z: a.z }));
  const clear = (n: Ndc | null) => {
    if (!n) return false;
    const [x, y] = [((n.nx + 1) / 2) * width, ((1 - n.ny) / 2) * height];
    return x > ROOM.x && x < width - ROOM.x && y > ROOM.y && y < height - ROOM.y && !covers.some(
      (c) => x > c.left - ROOM.x && x < c.right + ROOM.x && y > c.top - ROOM.y && y < c.bottom + ROOM.y,
    );
  };
  // Set once a view has all the houses on the screen, covered or not.
  let together = false;
  for (let t = closest; t > -0.001; t -= 0.02) {
    for (const middle of MIDDLES) {
      let s = hold({ t: Math.max(0, t), x: mean((a) => a.x), z: mean((a) => a.z) });
      // Far things look smaller, so the middle on the ground is not the middle on screen: a few steps get there.
      for (let i = 0; i < 4; i++) {
        const seen = spots(s).filter((n) => n !== null);
        if (!seen.length) break;
        const mid = (v: number[]) => (Math.min(...v) + Math.max(...v)) / 2;
        const is = screenToGround(s, p, mid(seen.map((n) => n.nx)), mid(seen.map((n) => n.ny)), aspect);
        const want = screenToGround(s, p, middle.nx, middle.ny, aspect);
        if (!is || !want) break;
        const moved = onLand({ t: s.t, x: s.x + is.x - want.x, z: s.z + is.z - want.z }, p, aspect, -1, top);
        s = hold(moved);
      }
      const seen = spots(s);
      if (seen.every(clear)) return s;
      together ||= seen.every((n) => n !== null && Math.abs(n.nx) <= 1 && Math.abs(n.ny) <= 1);
      // Wider than the screen, wherever its middle is: go further out at once.
      const wide = (v: number[]) => Math.max(...v) - Math.min(...v) > 2;
      if (seen.every((n) => n !== null) && (wide(seen.map((n) => n.nx)) || wide(seen.map((n) => n.ny)))) break;
    }
  }
  // Only a computer, and only houses that could share a screen at all, are worth looking everywhere for.
  if (isPhone(width, height) || houses.length < 2 || !together) return null;
  // Houses at opposite corners can have a view that the steps above walk past: try the whole village.
  for (let t = Math.floor(closest * 10) / 10; t > -0.001; t -= 0.1) {
    for (let x = -BOUNDS.x; x <= BOUNDS.x; x += 2) {
      for (let z = -BOUNDS.z; z <= BOUNDS.z; z += 2) {
        const s: State = { t: Math.max(0, t), x, z };
        if (!houses.every((a) => clear(project(s, p, aspect, { x: a.x, y: 1, z: a.z })))) continue;
        if (clampState(s, p, aspect).x === x && onLand(s, p, aspect, -1, top).z === z) return s;
      }
    }
  }
  return null;
}

/**
 * All the found houses, or, when they cannot share the screen, the first one that can be shown without
 * leaving the village, from as far out as leaves it in the clear. The others get an arrow.
 */
export function groupView(houses: Anchor[], p: Params, width: number, height: number, covers: Rect[]): State {
  const all = fitView(houses, p, width, height, covers);
  if (all) return all;
  const last = groupZoom(width, height);
  const one = (a: Anchor, anywhere: boolean) => {
    for (let t = 0; t < last; t += 0.1) {
      const s = fitView([a], p, width, height, covers, t, anywhere);
      if (s) return s;
    }
    return fitView([a], p, width, height, covers, last, anywhere);
  };
  // On a phone it is always the first one found.
  for (const a of isPhone(width, height) ? houses.slice(0, 1) : houses) {
    const s = one(a, false);
    if (s) return s;
  }
  return (isPhone(width, height) ? null : one(houses[0], true)) ?? houseView(houses[0], p, width, height, groupZoom(width, height));
}

export type Side = 'left' | 'up' | 'down' | 'right';

/** The houses outside the screen, grouped by the side they are on, the nearest first. */
export function offScreen(houses: Anchor[], s: State, p: Params, width: number, height: number) {
  const sides: Record<Side, { a: Anchor; far: number }[]> = { left: [], up: [], down: [], right: [] };
  for (const a of houses) {
    const n = project(s, p, width / height, { x: a.x, y: 1, z: a.z });
    if (!n) sides.down.push({ a, far: Infinity }); // behind the camera
    else {
      const [x, y] = [Math.abs(n.nx) - 1, Math.abs(n.ny) - 1];
      if (x <= 0 && y <= 0) continue;
      sides[x >= y ? (n.nx < 0 ? 'left' : 'right') : n.ny < 0 ? 'down' : 'up'].push({ a, far: Math.max(x, y) });
    }
  }
  return (Object.keys(sides) as Side[])
    .filter((side) => sides[side].length)
    .map((side) => ({ side, houses: sides[side].sort((a, b) => a.far - b.far).map(({ a }) => a) }));
}
