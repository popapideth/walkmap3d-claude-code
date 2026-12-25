/** Where a house is, in words, from the paper map: its soi, or what it is near. */
import type { MapData } from '../map/types.ts';

/** As far as a house stands from the soi it faces, in map image pixels. */
const BESIDE = 110;

type XY = [number, number];

function toSegment([px, py]: XY, [ax, ay]: XY, [bx, by]: XY) {
  const [dx, dy] = [bx - ax, by - ay];
  const length = dx * dx + dy * dy;
  const t = length ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / length)) : 0;
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}

/** The road beside it when the map names that road, else the nearest named landmark. Never a guess at a name. */
export function whereAbout(house: { u: number; v: number }, map: MapData): string {
  const at: XY = [house.u, house.v];
  let road: { far: number; name?: string } = { far: Infinity };
  for (const r of map.roads) {
    for (let i = 1; i < r.points.length; i++) {
      const far = toSegment(at, r.points[i - 1], r.points[i]);
      if (far < road.far) road = { far, name: r.name };
    }
  }
  if (road.name && road.far <= BESIDE) return road.name;
  let near = { far: Infinity, name: '' };
  for (const l of map.landmarks) {
    const far = Math.hypot(house.u - l.u, house.v - l.v);
    if (l.name && far < near.far) near = { far, name: l.name };
  }
  return near.name && `แถว${near.name}`;
}
