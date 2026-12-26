/** Which view shows a chosen house, or all the houses a search found. */
import { BOUNDS, clampState, onLand, project, screenToGround, type Ndc, type Params, type State } from '../camera/math.ts';
import { flyTo, screenBox, type Anchor } from './anchors.ts';
import { ABOVE_SHEET, focusFor, groupZoom, isPhone, NARROW, selectZoom } from './search-box.ts';

/** The chosen house in the middle of what its window leaves free, without showing the end of the land. */
export function houseView(a: Anchor, p: Params, width: number, height: number, t = selectZoom(width, height)): State {
  // On a narrow screen the land may end behind the window. 20 px lower: its corners are round.
  const bottom = width <= NARROW ? 1 - 2 * (ABOVE_SHEET + 20 / height) : -1;
  return onLand(flyTo(a, p, width / height, focusFor(width, height), t), p, width / height, bottom);
}

export type Rect = { left: number; top: number; right: number; bottom: number };

/** Room for the yellow arrows, which stand on the list on a phone. */
const ARROWS = { width: 222, height: 58 };

/** What lies over the map while several houses are listed, down to `listBottom` and `under` px up from the bottom. */
export function coveredBy(width: number, height: number, listBottom: number, under = 70, arrows = true): Rect[] {
  if (width <= NARROW) {
    return [
      { left: 0, top: 0, right: width, bottom: listBottom }, // name and list
      { left: width - 80, top: 0, right: width, bottom: 220 }, // compass and buttons
      { left: 0, top: listBottom, right: 125, bottom: listBottom + 56 }, // symbol key, folded
      ...(arrows ? [{ left: width - ARROWS.width, top: height - under - ARROWS.height, right: width, bottom: height - under }] : []),
      { left: 0, top: height - under, right: width, bottom: height }, // roof count, or a list
    ];
  }
  return [
    // name and symbol key: folded on a phone held sideways, open and under a larger name on a computer
    ...(isPhone(width, height)
      ? [{ left: 0, top: 0, right: 275, bottom: 145 }]
      : [{ left: 0, top: 0, right: 310, bottom: 110 }, { left: 0, top: 110, right: 220, bottom: 550 }]),
    // the search box and its list: further in on a computer, where log in stands between them and home
    ...(isPhone(width, height)
      ? [{ left: width - 380, top: 0, right: width, bottom: listBottom }]
      : [{ left: width - 500, top: 0, right: width - 196, bottom: listBottom }, { left: width - 196, top: 0, right: width, bottom: 72 }]),
    { left: width - 80, top: 0, right: width, bottom: 220 },
    { left: 0, top: height - 72, right: 360, bottom: height },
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

/** Air round a house and its number: the glow. */
const GLOW = 8;
/** Height of a house number over the roof. */
const LABEL = 20;
/** Houses that cannot all share a phone's screen are shown from about as far out as the opening view. */
const OVERVIEW = 0.2;

/**
 * For a phone: the view that shows the most of these houses whole, none of them half behind the list,
 * the buttons or the edge of the screen, and as near the middle of the free part as can be.
 * One wholly under the list counts as off the screen: an arrow leads to it.
 * `first` has to be one of those shown: the house an arrow points at.
 */
export function bestView(
  houses: Anchor[], p: Params, width: number, height: number, covers: Rect[], first?: Anchor, closest = groupZoom(width, height),
): State {
  const aspect = width / height;
  const top = covers[0].bottom;
  const under = covers[covers.length - 1].top;
  const middle = { x: width / 2, y: (top + under) / 2 };
  const px = (n: Ndc) => [((n.nx + 1) / 2) * width, ((1 - n.ny) / 2) * height];
  /** 1 = whole and clear, 0 = not on the screen at all, -1 = cut or covered. */
  const look = (a: Anchor, s: State) => {
    const at = project(s, p, aspect, { x: a.x, y: 1, z: a.z });
    if (!at || Math.abs(at.nx) > 1.4 || Math.abs(at.ny) > 1.4) return { is: 0, x: 0, y: 0 };
    const b = screenBox(a, s, p, width, height)!;
    const label = project(s, p, aspect, { x: a.x, y: a.labelY, z: a.z })!;
    const [l, r, d] = [b.left - GLOW, b.right + GLOW, b.bottom + GLOW];
    const u = Math.min(b.top - GLOW, px(label)[1] - LABEL);
    const [x, y] = px(at);
    if (r < 0 || l > width || d < 0 || u > under) return { is: 0, x, y };
    const cut = l < 0 || r > width || u < 0 || d > height;
    return { is: cut || covers.some((c) => r > c.left && l < c.right && d > c.top && u < c.bottom) ? -1 : 1, x, y };
  };
  let best: { s: State; score: number[] } | null = null;
  const whole = () => best?.score[1] === houses.length;
  const try_ = (s: State) => {
    if (first && look(first, s).is !== 1) return;
    let [seen, hidden, x, y] = [0, 0, 0, 0];
    for (const a of houses) {
      const l = look(a, s);
      if (l.is < 0) hidden++;
      if (l.is > 0) [seen, x, y] = [seen + 1, x + l.x, y + l.y];
    }
    if (!seen) return;
    const off = Math.hypot(x / seen - middle.x, y / seen - middle.y);
    const score = [-hidden, seen, s.t, -off];
    const i = best ? score.findIndex((v, k) => Math.abs(v - best!.score[k]) > 1e-9) : 0;
    if (i >= 0 && (!best || score[i] > best.score[i])) best = { s, score };
  };
  // The end of the land may lie behind the list only when the house cannot be shown otherwise.
  const behind = 1 - (2 * (under + 20)) / height;
  for (const bottom of [-1, behind]) {
    const near = [closest, 0.52, 0.39, 0.3].filter((t) => t <= closest && t > OVERVIEW);
    // Closest first, as long as that shows them all; then the overview; then closer again, if that hides less.
    for (const [i, t] of [...near, OVERVIEW, 0.1, 0, ...near].entries()) {
      if (i > near.length + 2 && best && (best as { score: number[] }).score[0] === 0) break;
      const at = { t, x: 0, z: 0 };
      const hold = (x: number, z: number) => onLand({ ...at, x, z }, p, aspect, bottom, 1 - (2 * top) / height);
      const [left, right] = [clampState({ ...at, x: -Infinity }, p, aspect).x, clampState({ ...at, x: Infinity }, p, aspect).x];
      const [far, end] = [hold(0, -Infinity).z, hold(0, Infinity).z];
      const steps = (from: number, to: number) => {
        const n = Math.max(1, Math.ceil((to - from) / 3));
        return Array.from({ length: n + 1 }, (_, i) => from + ((to - from) * i) / n);
      };
      for (const x of steps(left - 6, right + 6)) for (const z of steps(far, end)) try_({ t, x, z });
      if (whole()) break;
      if (i < near.length) best = null;
    }
    if (best) break;
  }
  return best ? (best as { s: State }).s : houseView(first ?? houses[0], p, width, height, closest);
}

/**
 * All the found houses, or, when they cannot share the screen, the first one that can be shown without
 * leaving the village, from as far out as leaves it in the clear. The others get an arrow.
 */
export function groupView(houses: Anchor[], p: Params, width: number, height: number, covers: Rect[]): State {
  if (width <= NARROW) return bestView(houses, p, width, height, covers);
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

/** The houses outside the screen or under one of `covers`, grouped by the side they are on, the nearest first. */
export function offScreen(houses: Anchor[], s: State, p: Params, width: number, height: number, covers: Rect[] = []) {
  const sides: Record<Side, { a: Anchor; far: number }[]> = { left: [], up: [], down: [], right: [] };
  for (const a of houses) {
    const n = project(s, p, width / height, { x: a.x, y: 1, z: a.z });
    if (!n) sides.down.push({ a, far: Infinity }); // behind the camera
    else {
      const [x, y] = [Math.abs(n.nx) - 1, Math.abs(n.ny) - 1];
      if (x <= 0 && y <= 0) {
        const [px, py] = [((n.nx + 1) / 2) * width, ((1 - n.ny) / 2) * height];
        if (!covers.some((c) => px > c.left && px < c.right && py > c.top && py < c.bottom)) continue;
        const [top, bottom] = [covers[0].bottom, covers[covers.length - 1].top];
        sides[py < top ? 'up' : py > bottom ? 'down' : px < width / 2 ? 'left' : 'right'].push({ a, far: 0 });
        continue;
      }
      sides[x >= y ? (n.nx < 0 ? 'left' : 'right') : n.ny < 0 ? 'down' : 'up'].push({ a, far: Math.max(x, y) });
    }
  }
  return (Object.keys(sides) as Side[])
    .filter((side) => sides[side].length)
    .map((side) => ({ side, houses: sides[side].sort((a, b) => a.far - b.far).map(({ a }) => a) }));
}
