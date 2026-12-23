/**
 * Where a map point is drawn. The side above the main road is stretched towards the river, so the
 * crowded houses there get more room. map.json keeps the positions checked against the paper map.
 */
import type { MapData } from './types.ts';

export const ROAD_V = 610;
export const NORTH_STRETCH = 1.2;

export const displayPoint = ([u, v]: [number, number]): [number, number] => [
  u,
  v < ROAD_V ? ROAD_V - (ROAD_V - v) * NORTH_STRETCH : v,
];

/** The block east (right) of soi 6, above the main road, is widened to give its houses more room. */
export const EAST_STRETCH = 1.1;
/** Centre line of soi 6 as [v, u]: it stays put and everything east of it spreads away from it. */
const SOI6: [number, number][] = [[108, 1626], [598, 1630]];
/** The river-side road as [u, v]. It does not move, so moved points follow its slope. */
const RIVER_ROAD: [number, number][] = [[1626, 113], [1639, 118], [1772, 171], [1829, 190], [1943, 228], [2000, 245], [2060, 263]];

function along(line: [number, number][], x: number) {
  const found = line.findIndex(([end]) => end >= x);
  const i = found === -1 ? line.length - 1 : Math.max(1, found);
  const [[x0, y0], [x1, y1]] = [line[i - 1], line[i]];
  return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
}

export function spreadPoint([u, v]: [number, number]): [number, number] {
  const axis = along(SOI6, v);
  if (v >= ROAD_V || u <= axis) return [u, v];
  const east = axis + (u - axis) * EAST_STRETCH;
  // Keep the same place between the river-side road and the main road.
  const top = along(RIVER_ROAD, u);
  return [east, v + (along(RIVER_ROAD, east) - top) * ((ROAD_V - v) / (ROAD_V - top))];
}

/**
 * Soi 7 is drawn straight, carrying on the line of the road below the main road, and the block east
 * of it is widened once more. Houses west of it stay, unless the straightened road would run into them.
 */
export const BLOCK_STRETCH = 1.1;
const SOI7 = 'ซอยเทศบาล 7';
const SOI8 = 'ซอยเทศบาล 8';
/** Centre line of soi 7 in map.json as [v, u]. */
const SOI7_OLD: [number, number][] = [[194, 1832], [376, 1806], [604, 1775]];
/** Room a house needs from the middle of a soi: half the road and half the house. */
export const CLEARANCE = 19;

/**
 * Distance from soi 7 inside the block. The houses nearest the road get pushed onto the grass, the
 * far edge stays, and everything between shares the room in proportion.
 */
const NEAR = 10;
const FAR = 230;
const spaced = (off: number) => (off < FAR ? NEAR + off * ((FAR - NEAR) / FAR) : off);

/** u of the straightened soi 7 beside a map point of height v: the lower road's line, carried up. */
export const soi7At = (v: number) => 1764 + (644 - displayPoint([0, v])[1]) * (11 / 51);

export function placePoint([u, v]: [number, number]): [number, number] {
  const [east, down] = spreadPoint([u, v]);
  if (v >= ROAD_V) return [u, v];
  if (u <= along(SOI7_OLD, v)) return [Math.min(east, soi7At(down) - CLEARANCE), down];
  const [oldAxis] = spreadPoint([along(SOI7_OLD, v), v]);
  const next = soi7At(down) + spaced((east - oldAxis) * BLOCK_STRETCH);
  const top = along(RIVER_ROAD, east);
  return [next, down + (along(RIVER_ROAD, next) - top) * ((ROAD_V - down) / (ROAD_V - top))];
}

/** The straight soi 7, from the main road up to where it meets the river-side road. */
function straightSoi7(): [number, number][] {
  let top = 194;
  for (let i = 0; i < 8; i++) top = along(RIVER_ROAD, soi7At(top));
  return [[soi7At(top), top], [soi7At(604), 604]];
}

export function spreadEast(map: MapData): MapData {
  return {
    ...map,
    houses: map.houses.map((h) => {
      const [u, v] = placePoint([h.u, h.v]);
      return { ...h, u, v };
    }),
    roads: map.roads.map((r) => {
      if (r.name === SOI7) return { ...r, points: straightSoi7() };
      return r.name === SOI8 ? { ...r, points: r.points.map(placePoint) } : r;
    }),
  };
}
