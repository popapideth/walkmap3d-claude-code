/**
 * The drawn layout above the main road: blocks between sois are widened, then houses are moved off
 * the roads and apart from each other. map.json itself is not changed.
 */
import { displayPoint, NORTH_STRETCH, placePoint, ROAD_V, spreadEast } from './layout.ts';
import { roundCorners } from './smooth.ts';
import { MAIN_ROAD_NAME, type House, type MapData, type Road } from './types.ts';

type XY = [number, number];
/** Only the part of the village the user marked: from just west of soi 4 eastwards. */
const FROM_U = 700;
const SOI41 = 'ซอยเทศบาล 4/1';
const SOI42 = 'ซอยเทศบาล 4/2';

/** y on a polyline of [x, y] sorted by x, carried on straight past both ends. */
function along(line: XY[], x: number) {
  const found = line.findIndex(([end]) => end >= x);
  const i = found === -1 ? line.length - 1 : Math.max(1, found);
  const [[x0, y0], [x1, y1]] = [line[i - 1], line[i]];
  return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
}

/** How far east each soi moves, in map pixels. Soi 4 and soi 6 stay. */
const SHIFT = { soi41: 16, soi42: 69, soi5: 30, soi7Top: 50 };
/** Soi 7 leans: its junction with the main road stays in line with the road below. */
const soi7Shift = (v: number) => SHIFT.soi7Top * Math.min(1, Math.max(0, (604 - v) / 450));

function widen(roads: Road[]) {
  const axis = (name: string) => {
    const line = roads.find((r) => r.name === name)!.points.map(([u, v]): XY => [v, u]);
    return (v: number) => along(line, Math.min(line[line.length - 1][0], Math.max(line[0][0], v)));
  };
  const axes: [(v: number) => number, (v: number) => number][] = [
    [axis('ซอยเทศบาล 4'), () => 0],
    [axis(SOI41), () => SHIFT.soi41],
    [axis(SOI42), () => SHIFT.soi42],
    [axis('ซอยเทศบาล 5'), () => SHIFT.soi5],
    [axis('ซอยเทศบาล 6'), () => 0],
    [axis('ซอยเทศบาล 7'), soi7Shift],
  ];
  return ([u, v]: XY): XY => {
    if (v >= ROAD_V) return [u, v];
    const knots = axes.map(([at, shift]): XY => [at(v), at(v) + shift(v)]);
    if (u <= knots[0][0]) return [u, v];
    const last = knots[knots.length - 1];
    return [u >= last[0] ? u + soi7Shift(v) : along(knots, u), v];
  };
}

/** Single houses the user asked to move, in map pixels, positive = east: 80/1 and 126. */
const NUDGE: Record<string, number> = { h148: 10, h126: -15,
  // 77/3, moved up beside 77/1.
  h035: -28,
  // The block by the banana grove, spread east up to its straightened road.
  h223: 18, h224: 24, h225: 27, h265: 33, h266: 36, h299: -1, h300: -1, h309: 42, h310: 43, h303: 0,
  // Beside the cane field.
  h336: -4, h351: -4, h352: -8, h353: -8, h354: -8,
  // 43, 71, 43/4, 43/2 and 43/1, a little further from the soi.
  h057: 5, h058: 5, h060: 5, h065: 5, h066: 5,
  // 91, a little to the left so the house in front hides less of it.
  h236: -5,
  // 204/1, to the left so 19 does not hide it, and 19 a little the same way.
  h096: -8,
  // 29, 27 and 27/2, over towards the road on their right.
  h085: 4, h091: 29, h093: 17,
  // 130, with 25/1 below it to the left, above and right of 25.
  h084: 8, h087: 15,
  // 17/3, out from behind the trees on its left, and 27/1 over to make room.
  h098: 18, h100: 9 };
/** The same, positive = south: 535, 14/3, 221, 91/2 and its neighbour, 21/2. */
const NUDGE_V: Record<string, number> = { h333: -8, h346: -8, h347: -8, h326: 8, h327: 8, h345: 8, h035: 3,
  // 91 and 6/4, up towards 23.
  h236: -10, h240: -10,
  // 19, 17/1 and 35, up and evenly spaced.
  h096: -14, h097: -9, h101: -5,
  // 29, 27 and 27/2, spread down so each shows below the one above.
  h085: 1, h091: 20, h093: 26,
  // 130, 25/1 and 17/3.
  h084: -11, h087: 4, h098: -8 };
/** The cane field is drawn smaller, inside the roads around it. */
const CANE = { u: 1846, v: 1346, w: 268, h: 122 };

/** The road east of that block runs straight, parallel to the road east of it, instead of bending round close to the houses. */
const BLOCK_ROAD_START: XY = [1661, 644];
const BLOCK_ROAD: XY[] = [[1718, 644], [1695, 772], [1630, 810]];
/** The banana grove is drawn smaller, clear of houses 68/2 and 38/4. */
const BANANA = { u: 1405, v: 955, w: 150, h: 180 };

/** The front row of the block between soi 4/1 and soi 4/2: 71/5 ... 62. */
const FRONT_ROW = ['h166', 'h167', 'h168', 'h169', 'h170', 'h171', 'h172', 'h173', 'h174', 'h175'];
const ROW_INSET = 14;

/** Draws a row in from both of its ends by `by`, keeping its middle and its spacing in proportion. */
function inset(row: House[], by: number) {
  const us = row.map((h) => h.u);
  const [left, right] = [Math.min(...us), Math.max(...us)];
  const mid = (left + right) / 2;
  for (const h of row) h.u = mid + (h.u - mid) * (1 - (2 * by) / (right - left));
}

export const halfWidth = (h: House) => (h.type === 'rowhouse' ? 7 : 12.5);
/** Shophouse units stand this far apart, wall against wall. */
export const UNIT_WIDTH = 14;
export const HALF_DEPTH = 10.5;

/** Distance from a point to a segment, and the unit direction from the segment to the point. */
export function fromSegment([x, y]: XY, [ax, ay]: XY, [bx, by]: XY) {
  const [dx, dy] = [bx - ax, by - ay];
  const t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
  const [ox, oy] = [x - ax - t * dx, y - ay - t * dy];
  const d = Math.hypot(ox, oy);
  return { d, nx: d ? ox / d : 1, ny: d ? oy / d : 0 };
}

/** How far a house centre must be from the middle of a road, seen from direction (nx, ny). */
export const roadRoom = (h: House, width: number, nx: number, ny: number) =>
  width / 2 + halfWidth(h) * Math.abs(nx) + HALF_DEPTH * Math.abs(ny) + 1;

/** Works on drawn (stretched) positions; `roads` and `bank` are already drawn positions. */
function settle(houses: House[], roads: Road[], bank: XY[]) {
  const moving = houses.filter((h) => h.u > FROM_U && h.v < ROAD_V);
  // each stretch with the box a house has to be in to be pushed by it: most are not
  const stretches = roads.flatMap((r) => r.points.slice(1).map((b, i) => {
    const a = r.points[i];
    const reach = r.width / 2 + 12.5 + HALF_DEPTH + 1; // the most roadRoom can ask for
    return { a, b, width: r.width,
      left: Math.min(a[0], b[0]) - reach, right: Math.max(a[0], b[0]) + reach,
      top: Math.min(a[1], b[1]) - reach, bottom: Math.max(a[1], b[1]) + reach };
  }));
  const offRoads = () => {
    for (const h of moving) {
      for (const s of stretches) {
        if (h.u < s.left || h.u > s.right || h.v < s.top || h.v > s.bottom) continue;
        const { d, nx, ny } = fromSegment([h.u, h.v], s.a, s.b);
        const push = roadRoom(h, s.width, nx, ny) - d;
        if (push > 0) [h.u, h.v] = [h.u + nx * push, h.v + ny * push];
      }
      h.v = Math.max(h.v, along(bank, h.u) + HALF_DEPTH + 2);
    }
  };
  let before = '';
  for (let pass = 0; pass < 300; pass++) {
    // a pass that left every house where the one before did means the rest would too
    const now = moving.map((h) => `${h.u},${h.v}`).join();
    if (now === before) break;
    before = now;
    offRoads();
    for (const a of moving) {
      for (const b of houses) {
        if (a === b) continue;
        const x = halfWidth(a) + halfWidth(b) + 1 - Math.abs(a.u - b.u);
        const y = 2 * HALF_DEPTH - Math.abs(a.v - b.v);
        if (x <= 0 || y <= 0) continue;
        const share = moving.includes(b) ? 0.25 : 0.5;
        if (x < y) {
          const s = (a.u < b.u ? -1 : 1) * x * share;
          a.u += s;
          if (moving.includes(b)) b.u -= s;
        } else {
          const s = (a.v < b.v ? -1 : 1) * y * share;
          a.v += s;
          if (moving.includes(b)) b.v -= s;
        }
      }
    }
  }
  offRoads();
}

/** How far before and after a corner a road starts to bend, and how far a junction may shift. */
const BEND = 90;
const JOIN_SLACK = 4;

/** Where the bridge leaves the road, in map.json: the corner there has to stay. */
const BRIDGE_FOOT: XY = [125, 160];
const near = (a: XY, b: XY) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 6;
const endsOf = (r: Road) => [r.points[0], r.points[r.points.length - 1]];

/**
 * Curves every side road. Where one road simply runs on into another (two ends meeting, no third),
 * the two are curved as one line and cut apart again, so the corner between them bends too.
 */
function smoothRoads(roads: Road[]) {
  const points = roads.map((r) => r.points);
  const curved = new Set<number>();
  const side = roads.map((_, i) => i).filter((i) => roads[i].name !== MAIN_ROAD_NAME);
  const held = (but: number[]): XY[] =>
    [BRIDGE_FOOT, ...roads.filter((_, i) => !but.includes(i)).flatMap(endsOf)];
  for (const i of side) {
    for (const end of endsOf(roads[i])) {
      const others = side.filter((j) => j !== i && endsOf(roads[j]).some((p) => near(p, end)));
      const [j] = others;
      if (others.length !== 1 || j < i) continue;
      // turn both so that the first ends, and the second starts, at the meeting place
      const flipA = near(points[i][0], end);
      const flipB = !near(points[j][0], end);
      const a = flipA ? [...points[i]].reverse() : points[i];
      const b = flipB ? [...points[j]].reverse() : points[j];
      const line = roundCorners([...a, ...b.slice(1)], BEND, held([i, j]), JOIN_SLACK);
      const gap = line.map(([x, y]) => Math.hypot(x - end[0], y - end[1]));
      const cut = gap.indexOf(Math.min(...gap));
      const [first, second] = [line.slice(0, cut + 1), line.slice(cut)];
      points[i] = flipA ? first.reverse() : first;
      points[j] = flipB ? second.reverse() : second;
      curved.add(i).add(j);
    }
  }
  for (const i of side) if (!curved.has(i)) points[i] = roundCorners(points[i], BEND, held([i]), JOIN_SLACK);
  for (const i of side) {
    for (const at of [0, points[i].length - 1]) points[i] = points[i].map((p, k) => (k === at ? landed(p, i) : p));
  }
  return roads.map((r, i) => ({ ...r, points: points[i] }));

  /** A road end that stops a little short of another road, or runs a little past it, is put on its middle. */
  function landed([u, v]: XY, own: number): XY {
    let best = { d: Infinity, at: [u, v] as XY };
    roads.forEach((o, j) => {
      if (j === own) return;
      for (let k = 1; k < points[j].length; k++) {
        const { d, nx, ny } = fromSegment([u, v], points[j][k - 1], points[j][k]);
        if (d < o.width / 2 + 10 && d < best.d) best = { d, at: [u - nx * d, v - ny * d] };
      }
    });
    return best.at;
  }
}

/** Edge of the pavement, from the middle of a road (scene.ts and detail.ts draw it this wide). */
export const pavementEdge = (r: Road) => r.width / 2 + (r.name === MAIN_ROAD_NAME ? 5.5 : 7.7);
/** Half of a house as the models draw it, roof included: east-west and north-south. */
const roofHalf = (h: House) => (h.type === 'rowhouse' ? 7 : 12.5) * (h.id === 'h035' ? 1.35 : 1);
const ROOF_DEPTH = 11;

/** Draws each block of shophouses as one straight row, every unit touching the next. */
function joinRows(houses: House[]) {
  const units = houses.filter((h) => h.type === 'rowhouse').sort((a, b) => a.u - b.u);
  const rows: House[][] = [];
  for (const unit of units) {
    const row = rows.find((r) => unit.u - r.at(-1)!.u < 30 && Math.abs(unit.v - r.at(-1)!.v) < 30);
    if (row) row.push(unit);
    else rows.push([unit]);
  }
  for (const row of rows) {
    const mean = (key: 'u' | 'v') => row.reduce((sum, h) => sum + h[key], 0) / row.length;
    const [u, v] = [mean('u'), mean('v')];
    row.forEach((h, i) => Object.assign(h, { u: u + (i - (row.length - 1) / 2) * UNIT_WIDTH, v }));
  }
}

/**
 * Moves every house whose walls or roof hang over a pavement straight back from that road, then
 * eases apart any neighbours this pushed together. Drawn positions; houses that are clear stay put.
 */
function clearPavements(houses: House[], roads: Road[]) {
  const start = new Map(houses.map((h) => [h, [h.u, h.v]]));
  const moved = new Set<House>();
  // each stretch with the box a house has to be in to be anywhere near it: most are not
  const stretches = roads.flatMap((r) => r.points.slice(1).map((b, i) => {
    const a = r.points[i];
    const reach = pavementEdge(r) + 30;
    return { a, b, edge: pavementEdge(r),
      left: Math.min(a[0], b[0]) - reach, right: Math.max(a[0], b[0]) + reach,
      top: Math.min(a[1], b[1]) - reach, bottom: Math.max(a[1], b[1]) + reach };
  }));
  /** Pushes houses off; says whether any had to move. */
  const offPavements = () => {
    let any = false;
    for (const h of houses) {
      for (const s of stretches) {
        if (h.u < s.left || h.u > s.right || h.v < s.top || h.v > s.bottom) continue;
        const { d, nx, ny } = fromSegment([h.u, h.v], s.a, s.b);
        const push = s.edge + roofHalf(h) * Math.abs(nx) + ROOF_DEPTH * Math.abs(ny) - d;
        if (push <= 0.3) continue;
        [h.u, h.v] = [h.u + nx * push, h.v + ny * push];
        moved.add(h);
        any = true;
      }
    }
    return any;
  };
  for (let pass = 0; pass < 60; pass++) {
    let changed = offPavements();
    for (const a of [...moved]) {
      for (const b of houses) {
        if (a === b) continue;
        const [au, av] = start.get(a)!;
        const [bu, bv] = start.get(b)!;
        // as close as they already were is fine
        const x = Math.min(halfWidth(a) + halfWidth(b), Math.abs(au - bu)) - Math.abs(a.u - b.u);
        const y = Math.min(2 * HALF_DEPTH, Math.abs(av - bv)) - Math.abs(a.v - b.v);
        const wide = halfWidth(a) + halfWidth(b) - Math.abs(a.u - b.u);
        const deep = 2 * HALF_DEPTH - Math.abs(a.v - b.v);
        if (wide <= 0 || deep <= 0 || (x <= 0.5 && y <= 0.5)) continue;
        const sideways = x > 0.5 && (y <= 0.5 || x < y);
        const push = (sideways ? x : y) / 2;
        const s = (sideways ? a.u - b.u : a.v - b.v) < 0 ? -push : push;
        if (sideways) [a.u, b.u] = [a.u + s, b.u - s];
        else [a.v, b.v] = [a.v + s, b.v - s];
        moved.add(b);
        changed = true;
      }
    }
    if (!changed) return;
  }
  offPavements();
}

const riverRoad = (map: MapData) => map.roads.find((r) => r.points.length > 10 && r.points[0][1] < 300)!;

/** Where a point of the spread-out map is drawn once the blocks between the sois are widened. */
function placer(map: MapData) {
  const move = widen(map.roads);
  const riverLine = riverRoad(map).points;
  /** After moving east, keep the same place between the river-side road and the main road. */
  return (p: XY): XY => {
    const [u, v] = move(p);
    if (u === p[0] || v >= ROAD_V) return [u, v];
    const top = along(riverLine, p[0]);
    if (v <= top) return [u, v + along(riverLine, u) - top];
    return [u, v + (along(riverLine, u) - top) * ((ROAD_V - v) / (ROAD_V - top))];
  };
}

/** The same move for anything else drawn from a place on map.json, such as a tree. */
export function arrangedPoint(source: MapData) {
  const place = placer(spreadEast(source));
  return (p: XY): XY => place(placePoint(p));
}

/** The page and the 3D scene ask for the same map: it is worked out once. */
const arranged = new WeakMap<MapData, MapData>();

export function arrange(source: MapData): MapData {
  const done = arranged.get(source) ?? layOut(source);
  arranged.set(source, done);
  return done;
}

function layOut(source: MapData): MapData {
  const map = spreadEast(source);
  const river = riverRoad(map);
  const place = placer(map);
  const roads = map.roads.map((r) => {
    if (r.name === MAIN_ROAD_NAME) return r;
    const [start] = r.points;
    if (start[0] === BLOCK_ROAD_START[0] && start[1] === BLOCK_ROAD_START[1])
      return { ...r, points: [...BLOCK_ROAD, ...r.points.slice(3)] };
    // The river-side road carries on to the top of soi 8, so sois 7 and 8 are joined along the top.
    if (r === river) {
      const soi8 = map.roads.find((o) => o.name === 'ซอยเทศบาล 8')!;
      return { ...r, points: [...r.points, place(soi8.points[0])] };
    }
    const points = r.points.map(place);
    // Soi 4/2 stopped short of the main road: carry it on until it joins.
    if (r.name === SOI42) points.push([points[points.length - 1][0] + 3, 618]);
    return { ...r, points };
  });
  const drawn = (points: XY[]) => points.map(displayPoint);
  const houses = map.houses.map((h) => {
    const [u, v] = displayPoint(place([h.u, h.v]));
    return { ...h, u, v };
  });
  settle(houses, roads.map((r) => ({ ...r, points: drawn(r.points) })), drawn(map.river));
  for (const h of houses) {
    h.u += NUDGE[h.id] ?? 0;
    h.v += NUDGE_V[h.id] ?? 0;
  }
  inset(houses.filter((h) => FRONT_ROW.includes(h.id)), ROW_INSET);
  const smooth = smoothRoads(roads);
  clearPavements(houses, smooth.map((r) => ({ ...r, points: drawn(r.points) })));
  joinRows(houses);
  // Back to map positions: the scene applies displayPoint itself.
  const undo = (v: number) => (v < ROAD_V ? ROAD_V - (ROAD_V - v) / NORTH_STRETCH : v);
  const landmarks = map.landmarks.map((l) => (l.type === 'banana' ? { ...l, ...BANANA } : l.type === 'sugarcane' ? { ...l, ...CANE } : l));
  return { ...map, roads: smooth, landmarks, houses: houses.map((h) => ({ ...h, v: undo(h.v) })) };
}
