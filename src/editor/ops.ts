/** Every edit to the map, as a new MapData. House ids are never changed or reused. */
import { MAP_H, MAP_W, type House, type Landmark, type LandmarkType, type MapData, type Road } from '../map/types.ts';

type XY = [number, number];
/** Road index -1 means the river. */
export const RIVER = -1;

const inU = (u: number) => Math.round(Math.min(MAP_W, Math.max(0, u)));
const inV = (v: number) => Math.round(Math.min(MAP_H, Math.max(0, v)));

export function addHouse(d: MapData, u: number, v: number): { data: MapData; id: string } {
  const id = `h${String(d.nextId).padStart(3, '0')}`;
  const house: House = { id, no: null, u: inU(u), v: inV(v), type: 'house', marks: [] };
  return { id, data: { ...d, nextId: d.nextId + 1, houses: [...d.houses, house] } };
}

export function updateHouse(d: MapData, id: string, patch: Partial<Omit<House, 'id'>>): MapData {
  return {
    ...d,
    houses: d.houses.map((h) => {
      if (h.id !== id) return h;
      const next = { ...h, ...patch };
      next.u = inU(next.u);
      next.v = inV(next.v);
      if (!next.name) delete next.name;
      return next;
    }),
  };
}

export const removeHouse = (d: MapData, id: string): MapData => ({ ...d, houses: d.houses.filter((h) => h.id !== id) });

export function addLandmark(d: MapData, type: LandmarkType, u: number, v: number): MapData {
  const area = type === 'banana' || type === 'sugarcane' ? { w: 200, h: 150 } : {};
  return { ...d, landmarks: [...d.landmarks, { type, name: '', u: inU(u), v: inV(v), ...area }] };
}

export function updateLandmark(d: MapData, i: number, patch: Partial<Landmark>): MapData {
  return {
    ...d,
    landmarks: d.landmarks.map((l, k) => (k === i ? { ...l, ...patch, u: inU(patch.u ?? l.u), v: inV(patch.v ?? l.v) } : l)),
  };
}

export const removeLandmark = (d: MapData, i: number): MapData => ({ ...d, landmarks: d.landmarks.filter((_, k) => k !== i) });

export const addRoad = (d: MapData, points: XY[]): MapData =>
  points.length < 2 ? d : { ...d, roads: [...d.roads, { name: '', points, width: 16 }] };

export function updateRoad(d: MapData, i: number, patch: { name?: string; width?: number }): MapData {
  return {
    ...d,
    roads: d.roads.map((r, k) => {
      if (k !== i) return r;
      const width = patch.width !== undefined && patch.width > 0 ? patch.width : r.width;
      return { ...r, name: patch.name ?? r.name, width };
    }),
  };
}

export const removeRoad = (d: MapData, i: number): MapData => ({ ...d, roads: d.roads.filter((_, k) => k !== i) });

function withPoints(d: MapData, road: number, change: (points: XY[]) => XY[]): MapData {
  if (road === RIVER) return { ...d, river: change(d.river) };
  return { ...d, roads: d.roads.map((r, k) => (k === road ? { ...r, points: change(r.points) } : r)) };
}

/** Roads and the river may run off the picture, so their points are not clamped. */
export const movePoint = (d: MapData, road: number, i: number, u: number, v: number) =>
  withPoints(d, road, (p) => p.map((q, k) => (k === i ? [Math.round(u), Math.round(v)] : q)));

export const insertPoint = (d: MapData, road: number, after: number, u: number, v: number) =>
  withPoints(d, road, (p) => [...p.slice(0, after + 1), [Math.round(u), Math.round(v)], ...p.slice(after + 1)]);

export function removePoint(d: MapData, road: number, i: number): MapData {
  const points = road === RIVER ? d.river : d.roads[road].points;
  if (points.length <= 2) return road === RIVER ? d : removeRoad(d, road);
  return withPoints(d, road, (p) => p.filter((_, k) => k !== i));
}

export function nearestSegment(road: Pick<Road, 'points'>, u: number, v: number): { after: number; distance: number } {
  let best = { after: 0, distance: Infinity };
  for (let i = 0; i + 1 < road.points.length; i++) {
    const [ax, ay] = road.points[i];
    const [bx, by] = road.points[i + 1];
    const len = (bx - ax) ** 2 + (by - ay) ** 2 || 1;
    const t = Math.min(1, Math.max(0, ((u - ax) * (bx - ax) + (v - ay) * (by - ay)) / len));
    const distance = Math.hypot(u - ax - t * (bx - ax), v - ay - t * (by - ay));
    if (distance < best.distance) best = { after: i, distance };
  }
  return best;
}
