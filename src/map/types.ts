/** Shape of public/data/map.json. Coordinates are map space, 2000 x 1414. No personal data. */
export const HOUSE_TYPES = ['house', 'shop', 'rowhouse', 'clinic', 'salon'] as const;
export const MARKS = ['village_head', 'volunteer'] as const;
export const LANDMARK_TYPES = ['school', 'temple', 'bank', 'bridge', 'banana', 'sugarcane'] as const;
export const MAIN_ROAD_NAME = 'ถนนสายหลัก';
export const MAP_W = 2000;
export const MAP_H = 1414;

export type HouseType = (typeof HOUSE_TYPES)[number];
export type Mark = (typeof MARKS)[number];
export type LandmarkType = (typeof LANDMARK_TYPES)[number];
export type House = { id: string; no: string | null; u: number; v: number; type: HouseType; marks: Mark[]; name?: string };
export type Road = { name: string; points: [number, number][]; width: number };
export type Landmark = { type: LandmarkType; name: string; u: number; v: number; w?: number; h?: number };
export type MapData = { nextId: number; houses: House[]; roads: Road[]; river: [number, number][]; landmarks: Landmark[] };
