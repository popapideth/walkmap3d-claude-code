import { MAP_H, MAP_W } from '../map/types.ts';

export const COLUMNS = ['A', 'B', 'C', 'D'];
export const ROWS = 3;

const cell = (value: number, size: number, count: number) => Math.min(count - 1, Math.max(0, Math.floor((value / size) * count)));

/** 4 columns A-D by 3 rows 1-3. */
export const zoneOf = (u: number, v: number) => `${COLUMNS[cell(u, MAP_W, COLUMNS.length)]}${cell(v, MAP_H, ROWS) + 1}`;
