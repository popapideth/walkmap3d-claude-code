/**
 * The new look (phase 2), turned on zone by zone so the user can check each one. Everything here is
 * built from code. Sizes: 10 map pixels = 1 world unit.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mapToWorld } from '../camera/math.ts';
import { bankZ, nearBank, RIVER_WIDTH } from '../map/river.ts';
import { zoneOf } from '../editor/zones.ts';
import { fromSegment } from '../map/arrange.ts';
import { displayPoint } from '../map/layout.ts';
import { bananaGrove, groveRect } from './banana.ts';
import { box, FRAME, gable, hip, paint, pane, sidePane, sign, slopes, solid, WOOD, world } from './kit.ts';
import { SCHOOL_PARTS, schoolModel } from './school.ts';
import { sugarcaneField } from './sugarcane.ts';
import { TEMPLE_GROUND, templeModel } from './temple.ts';
import { MAIN_ROAD_NAME, MAP_H, MAP_W, type House, type Landmark, type MapData } from '../map/types.ts';

type XY = [number, number];

/** Zones in the new look, the same A1-D3 grid the map was checked with. */
const DONE_ZONES = ['A1', 'A2', 'A3', 'B1', 'B2', 'B3', 'C1', 'C2', 'C3', 'D1', 'D2', 'D3'];
/** The first sample corner (bank and soi 4/1), accepted before the zone by zone work. */
const CORNER = { left: 830, right: 1200, bottom: 605 };
const inCorner = (u: number, v: number) => u > CORNER.left && u < CORNER.right && v < CORNER.bottom;
const styledAt = (u: number, v: number) => DONE_ZONES.includes(zoneOf(u, v)) || inCorner(u, v);

/**
 * Ids of the houses that get the new look. A zone goes by where the house is in map.json, the
 * corner by where it is drawn, so `source` is the map as stored and `drawn` the arranged one.
 */
export const styledHouses = (source: MapData, drawn: MapData) => new Set([
  ...source.houses.filter((h) => DONE_ZONES.includes(zoneOf(h.u, h.v))).map((h) => h.id),
  ...drawn.houses.filter((h) => inCorner(h.u, h.v)).map((h) => h.id),
]);

/** Landmarks drawn here instead of by the placeholder models in scene.ts. */
export const hasModel = (l: Landmark) =>
  l.type === 'bank' || (l.type === 'bridge' && DONE_ZONES.includes('A1')) || (l.type === 'school' && DONE_ZONES.includes('A3'))
  || (l.type === 'banana' && DONE_ZONES.includes('C2')) || (l.type === 'temple' && DONE_ZONES.includes('D2'))
  || (l.type === 'sugarcane' && DONE_ZONES.includes('D3'));

/** Tree clumps drawn on the paper map in the finished areas, in map pixels. */
const GROVES: XY[] = [
  // A1
  [197, 125], [219, 134], [239, 151], [279, 160], [299, 168], [322, 168], [353, 179], [379, 182], [402, 185],
  [274, 228], [293, 237], [342, 242], [328, 288], [328, 322], [282, 359], [311, 362], [333, 376], [368, 382],
  [319, 405], [330, 456],
  // A2
  [336, 491], [325, 574], [194, 941], [228, 938],
  // A3, among the school buildings
  [197, 986], [211, 980], [279, 971], [188, 1042], [185, 1103], [174, 1157], [313, 1023], [339, 1017],
  [345, 1049], [319, 1066], [350, 1080], [325, 1092], [345, 1111], [456, 1017], [484, 1014], [490, 1046],
  [464, 1063], [487, 1078], [470, 1089], [487, 1112], [416, 1172], [444, 1175], [484, 1158],
  // B1
  [577, 462],
  // B2
  [702, 752], [732, 749], [759, 754], [910, 857], [925, 857], [950, 826], [967, 829], [953, 843], [901, 871],
  [919, 869], [936, 869], [959, 871], [990, 855], [990, 871], [907, 883], [942, 886], [984, 897], [910, 905],
  [942, 907], [992, 791],
  // B3
  [594, 1013], [622, 1007], [631, 1036], [602, 1053], [636, 1065], [608, 1076], [631, 1099], [742, 1025],
  [739, 1062], [745, 1102], [748, 1136], [726, 1176], [765, 1182], [924, 976], [950, 979], [976, 967],
  [973, 1010], [990, 1013], [970, 1027], [970, 1050], [907, 1318], [907, 1335], [978, 1301], [978, 1318],
  [961, 1350], [915, 1372], [958, 1372], [893, 1389], [927, 1406], [958, 1401], [998, 1409],
  // the sample corner
  [872, 316], [923, 330], [883, 350], [946, 353], [923, 367], [863, 384], [877, 393],
  [894, 413], [929, 404], [957, 404], [869, 433], [909, 453], [940, 470], [960, 490],
  [1006, 334], [1037, 334], [1006, 351], [1040, 351], [1071, 334], [1103, 334],
];

/**
 * Clumps east of soi 4/1, where the drawn layout moves things: positions as on map.json, moved
 * along with the houses when the scene is built.
 */
const MOVED_GROVES: XY[] = [
  // C1
  [1436, 121], [1453, 113], [1467, 130], [1487, 127], [1433, 164], [1450, 156], [1484, 144], [1493, 147],
  [1410, 210], [1427, 224], [1419, 250], [1402, 278], [1456, 213], [1481, 218], [1499, 230], [1462, 244],
  [1479, 252], [1456, 275], [1473, 289], [1459, 307], [1487, 301], [1265, 270], [1308, 241], [1311, 267],
  [1282, 318], [1239, 375], [1291, 366], [1345, 352], [1265, 403], [1325, 383], [1274, 406], [1319, 415],
  [1305, 426], [1348, 432],
  // C2
  [1043, 735], [1043, 752], [1003, 792], [1031, 798], [1051, 783], [1034, 823], [1051, 826], [1060, 812],
  [1031, 849], [1046, 860], [1068, 846], [1017, 863], [1037, 875], [1060, 872], [1077, 877], [1003, 886],
  [1014, 892], [1043, 897], [1057, 892], [1026, 912], [1103, 912], [1080, 917], [1006, 932], [1026, 932],
  [1054, 926], [1487, 490], [1490, 507],
  // C3
  [1011, 965], [1060, 959], [1011, 985], [1060, 982], [1020, 1016], [1048, 1007], [1068, 1007], [1028, 1047],
  [1017, 1060], [1037, 1077], [1090, 1104], [1073, 1134], [1079, 1165], [1052, 1193], [1234, 1270], [1234, 1289],
  [1288, 1301], [1242, 1324], [1279, 1324], [1218, 1341], [1254, 1358], [1285, 1352], [1219, 1372], [1313, 1375],
  [1268, 1395], [1368, 1403], [1077, 1315], [1117, 1298], [1114, 1318], [1017, 1341], [1031, 1335], [1068, 1338],
  [1123, 1352], [1168, 1332], [1160, 1358], [1074, 1369], [1103, 1369], [1026, 1389], [1066, 1392], [1137, 1386],
  [1168, 1383], [1006, 1403], [1217, 1401],
  // D1
  [1649, 90], [1668, 87], [1656, 106], [1679, 108], [1702, 116], [1719, 112], [1738, 110], [1719, 126],
  [1738, 128], [1853, 178], [1869, 180], [1890, 195], [1909, 187], [1936, 195], [1956, 193], [1973, 199],
  [1991, 211], [1999, 201], [1505, 53], [1503, 137], [1524, 292], [1504, 446], [1517, 449], [1535, 458],
  [1677, 312], [1702, 312], [1677, 330], [1699, 332], [1687, 346], [1708, 349], [1726, 355], [1740, 358],
  [1696, 365], [1719, 375], [1736, 379], [1715, 391], [1739, 397], [1722, 405], [1719, 419], [1877, 251],
  [1888, 250], [1915, 267], [1893, 287], [1909, 287], [1886, 318], [1901, 318], [1921, 308], [1915, 346],
  [1930, 346], [1844, 372], [1879, 369], [1897, 382], [1907, 391], [1926, 392], [1888, 414], [1847, 440],
  [1860, 444], [1890, 439], [1905, 449], [1926, 463],
  // D2
  [1504, 492], [1525, 488], [1512, 507], [1531, 505], [1875, 494],
];
const MOVED_CLUMPS: XY[] = [
  [1359, 35], [1387, 38], [1456, 47], [1487, 47],
  // D3
  [1545, 1329], [1571, 1329], [1597, 1329], [1619, 1329], [1545, 1403], [1571, 1403], [1597, 1403], [1619, 1403],
];

/** Houses the user wants to see clearly: 71, 43/3, 41 and 51/2. Fewer plants around them. */
const OPEN_VIEW = ['h058', 'h067', 'h076', 'h079'];

/** 15/3, 13, 91 and 23: no tree in front of them. Unlike OPEN_VIEW, the plants further off stay. */
const CLEAR_VIEW = ['h233', 'h234', 'h236', 'h228'];

/** House 1: the trees in front of it are drawn small, so it shows over them. */
const SMALL_VIEW = 'h099';
const SMALL_SIZE = 0.5;

/** 19: no tree in front of it or beside it. */
const BARE_VIEW = 'h096';

/** Across the main road from the bank, between 182, 182/1, 102/7, 102/10 and 70: kept open, few trees. */
const THIN = { left: 860, right: 1135, top: 680, bottom: 1110 };
const thinned = ([u, v]: XY) => u > THIN.left && u < THIN.right && v > THIN.top && v < THIN.bottom;

/** Shrubs the paper map draws in clumps. */
const CLUMPS: XY[] = [[616, 197], [645, 197], [799, 174], [827, 174], [525, 370], [557, 370]];
/** Where the paper map writes the river's name. */
const RIVER_NAME: XY = [805, 68];

/** Houses the user asked to have bigger. */
const SIZE: Record<string, number> = { h035: 1.35 };
/** Drawn map pixels kept free of trees and bushes. */
const NO_PLANTS = [
  { left: 955, right: 1055, top: -40, bottom: 48 }, // around and between 77/1 and 77/3
  { left: 195, right: 690, top: 815, bottom: 1200 }, // the school and its field
];
/** Where the paper map draws the traffic light, at the junction by the left-hand road. */
const TRAFFIC_LIGHT: XY = [137, 572];

/** Same id, same look, on every load. */
const seed = (text: string) => [...text].reduce((n, c) => (Math.imul(n, 31) + c.charCodeAt(0)) >>> 0, 7);
const noise = (a: number, b: number) => {
  const s = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453;
  return s - Math.floor(s);
};

const door = (x: number, z: number) => [
  box(0.52, 0.95, 0.04, FRAME, x, 0, z),
  box(0.4, 0.88, 0.05, WOOD, x, 0, z + 0.02),
  box(0.72, 0.1, 0.3, '#cfc9bd', x, 0, z + 0.14),
];

/** One house design: walls take the wall tint, roof the roof tint, trim keeps its own colours. */
type Design = { walls: THREE.BufferGeometry[]; roof: THREE.BufferGeometry[]; trim: THREE.BufferGeometry[] };

const W = '#ffffff'; // tinted per house
const BASE = '#b8a58c';

/** Gable roof facing the road, with a porch. */
const cottage: Design = {
  walls: [box(2.1, 1.45, 1.6, W, 0, 0.1)],
  roof: [gable(2.45, 1.0, 2.05, W, 1.5), box(0.9, 0.1, 0.55, W, -0.45, 1.12, 1.0)],
  trim: [
    box(2.2, 0.12, 1.7, BASE), ...door(-0.45, 0.81), ...pane(0.5, 0.55, 0.81),
    ...sidePane(1.06, 0.55), ...sidePane(-1.06, 0.55), box(0.22, 0.6, 0.22, '#a9573f', 0.6, 2.0, -0.3),
    box(0.06, 1.05, 0.06, FRAME, -0.86, 0.1, 1.2), box(0.06, 1.05, 0.06, FRAME, -0.04, 0.1, 1.2),
  ],
};

/** Hip roof. */
const bungalow: Design = {
  walls: [box(2.15, 1.35, 1.65, W, 0, 0.1)],
  roof: [hip(2.55, 1.0, 2.1, W, 1.45)],
  trim: [
    box(2.25, 0.12, 1.75, BASE), ...door(0, 0.83), ...pane(-0.68, 0.55, 0.83), ...pane(0.68, 0.55, 0.83),
    ...sidePane(1.09, 0.55), ...sidePane(-1.09, 0.55),
  ],
};

/** Front-facing gable with a lower side wing. */
const wing: Design = {
  walls: [box(1.4, 1.5, 1.8, W, -0.4, 0.1), box(0.8, 1.05, 1.4, W, 0.7, 0.1), gable(1.4, 0.8, 1.8, W, 1.6, true, -0.4)],
  roof: [
    // two slopes over the front gable, so the wall triangle stays visible
    slopes(0.73, 1.61, 2.44, 0.18, 2.1, W, -0.4),
    gable(1.0, 0.55, 1.7, W, 1.15, false, 0.75),
  ],
  trim: [
    box(1.5, 0.12, 1.9, BASE, -0.4), box(0.9, 0.12, 1.5, BASE, 0.7),
    ...pane(-0.4, 0.55, 0.91, 0.6), ...pane(-0.4, 1.68, 0.91, 0.26, 0.24), ...door(0.7, 0.71), ...sidePane(-1.11, 0.55),
  ],
};

/** Two storeys with a balcony. */
const tall: Design = {
  walls: [box(1.95, 2.3, 1.6, W, 0, 0.1)],
  roof: [gable(2.3, 0.85, 2.0, W, 2.4), box(2.05, 0.12, 0.45, W, 0, 1.18, 0.95)],
  trim: [
    box(2.05, 0.12, 1.7, BASE), ...door(-0.45, 0.81), ...pane(0.45, 0.5, 0.81),
    ...pane(-0.45, 1.6, 0.81), ...pane(0.45, 1.6, 0.81), ...sidePane(0.99, 1.6), ...sidePane(-0.99, 1.6),
    box(1.9, 0.06, 0.05, FRAME, 0, 1.66, 1.14),
    ...[-0.9, -0.45, 0, 0.45, 0.9].map((x) => box(0.05, 0.36, 0.05, FRAME, x, 1.3, 1.14)),
  ],
};

const awning = (w: number, colour: string, y: number, z: number) =>
  Array.from({ length: 6 }, (_, i) =>
    box(w / 6, 0.08, 0.6, i % 2 ? FRAME : colour).rotateX(0.35).translate(-w / 2 + (i + 0.5) * (w / 6), y, z));

const store = (accent: string): Design => ({
  walls: [box(2.2, 1.9, 1.6, W, 0, 0.05)],
  roof: [box(2.35, 0.16, 1.75, W, 0, 1.95), box(2.35, 0.2, 0.1, W, 0, 2.1, 0.82)],
  trim: [
    box(1.85, 0.95, 0.04, '#3d5566', 0, 0.05, 0.81), box(0.05, 0.95, 0.05, FRAME, -0.3, 0.05, 0.83),
    box(0.05, 0.95, 0.05, FRAME, 0.4, 0.05, 0.83), ...awning(2.3, accent, 1.18, 1.05),
    box(1.6, 0.4, 0.06, accent, 0, 1.45, 0.83), box(1.3, 0.14, 0.07, FRAME, 0, 1.58, 0.84),
  ],
});

const REPAIR_SHOP = 'ร้านซ่อมรถ';

/** A car standing front to back at [x, z], or side on with `turn`. */
const car = (colour: string, x: number, z: number, turn = false) =>
  [
    box(0.9, 0.34, 1.6, colour, 0, 0.18), box(0.8, 0.32, 0.8, colour, 0, 0.52, -0.1),
    box(0.82, 0.22, 0.6, '#3d5566', 0, 0.55, -0.1),
    ...[-0.46, 0.46].flatMap((wx) => [-0.5, 0.5].map((wz) => box(0.14, 0.34, 0.34, '#2b2e33', wx, 0.02, wz))),
  ].map((part) => part.rotateY(turn ? Math.PI / 2 : 0).translate(x, 0, z));

/** A repair garage: an open bay with a car in it, a second car waiting beside, and spare tyres. */
const garage: Design = {
  walls: [box(3.2, 2.1, 0.2, W, 0, 0.05, -0.8), box(0.2, 2.1, 1.7, W, -1.5, 0.05), box(1.1, 2.1, 1.7, W, 1.05, 0.05)],
  roof: [box(3.45, 0.2, 2.0, W, 0, 2.15), box(3.4, 0.62, 0.14, W, 0, 1.7, 0.86)],
  trim: [
    box(3.3, 0.08, 1.9, '#9aa0a8'), box(1.9, 1.65, 0.05, '#3d4450', -0.45, 0.1, -0.68),
    ...car('#2f6fc4', -0.45, 0.65), ...car('#d9342b', 2.6, 0.1, true),
    ...pane(1.05, 0.9, 0.86, 0.6, 0.5),
    ...[0.08, 0.3, 0.52].map((y) =>
      paint(new THREE.CylinderGeometry(0.28, 0.28, 0.18, 12).translate(1.75, y, 1.05), '#2b2e33')),
  ],
};

const rowUnit: Design = {
  walls: [box(1.4, 2.4, 1.7, W, 0, 0.05)], // as wide as UNIT_WIDTH, so units join
  roof: [gable(1.4, 0.55, 1.9, W, 2.45)],
  trim: [
    box(0.95, 1.0, 0.04, '#6d7f8c', 0, 0.05, 0.86), box(1.4, 0.09, 0.4, FRAME, 0, 1.2, 0.98),
    ...pane(0, 1.65, 0.86, 0.6, 0.45), box(0.06, 2.4, 0.06, '#d9d4c7', -0.69, 0.05, 0.86),
  ],
};

const HOMES = [cottage, bungalow, wing, tall];
const WALLS = ['#fdf0d5', '#fbe0c3', '#e3f0f8', '#f6e8f0', '#e8f4dc', '#fff6b8'];
const ROOFS = ['#d9432f', '#d9432f', '#ec7a2c', '#ec7a2c', '#3d7fc4', '#6b7480', '#b5482f'];

/** One instanced mesh per design and part, so hundreds of houses stay cheap on phones. */
function instanced(
  parts: THREE.BufferGeometry[],
  list: { x: number; z: number; scale?: number; turn?: number; tint?: string }[],
) {
  const mesh = new THREE.InstancedMesh(mergeGeometries(parts), solid(), list.length);
  const dummy = new THREE.Object3D();
  const colour = new THREE.Color();
  list.forEach((p, i) => {
    dummy.position.set(p.x, 0, p.z);
    dummy.scale.setScalar(p.scale ?? 1);
    dummy.rotation.y = p.turn ?? 0;
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    mesh.setColorAt(i, colour.set(p.tint ?? '#ffffff'));
  });
  return mesh;
}

/** Two white storeys with a red cross. */
const clinic: Design = {
  walls: [box(2.4, 2.3, 1.7, W, 0, 0.05)],
  roof: [box(2.55, 0.18, 1.85, W, 0, 2.35)],
  trim: [
    box(0.5, 0.95, 0.05, '#3d5566', 0, 0.05, 0.86), box(1.0, 0.08, 0.4, '#d9342b', 0, 1.1, 1.0),
    ...pane(-0.75, 0.45, 0.86), ...pane(0.75, 0.45, 0.86), ...pane(-0.75, 1.55, 0.86), ...pane(0.75, 1.55, 0.86),
    box(0.72, 0.72, 0.06, FRAME, 0, 1.45, 0.86), box(0.5, 0.17, 0.08, '#d9342b', 0, 1.72, 0.88),
    box(0.17, 0.5, 0.08, '#d9342b', 0, 1.56, 0.88),
  ],
};

/** Every design a house can be drawn with. */
export const DESIGNS: Record<string, Design> = {
  cottage, bungalow, wing, tall, store: store('#e8622c'), garage, rowUnit, clinic,
};

function homes(houses: House[]) {
  const groups = new Map<Design, { house: House; wall: string; roof: string }[]>();
  const shop = store('#e8622c');
  const salon = store('#d6489a');
  houses.forEach((house) => {
    const s = seed(house.id);
    const special = { house: null, shop, salon, clinic, rowhouse: rowUnit }[house.type];
    const repair = house.name === REPAIR_SHOP;
    const design = repair ? garage : special ?? HOMES[s % HOMES.length];
    const wall = repair ? '#dfe6ec' : house.type === 'salon' ? '#ffd9ec' : WALLS[(s >>> 3) % WALLS.length];
    const roof = house.marks.includes('village_head') ? '#f2b705'
      : repair ? '#f2b705'
      : house.type === 'rowhouse' ? '#c4432f'
      : house.type === 'salon' ? '#c94f9c'
      : house.type === 'clinic' ? '#2e9d63'
      : ROOFS[(s >>> 6) % ROOFS.length];
    groups.set(design, [...(groups.get(design) ?? []), { house, wall, roof }]);
  });
  return [...groups].flatMap(([design, list]) => {
    const at = (tint: (item: (typeof list)[number]) => string | undefined) =>
      list.map((item) => ({ ...world(item.house.u, item.house.v), scale: SIZE[item.house.id], tint: tint(item) }));
    return [
      instanced(design.walls, at((i) => i.wall)),
      instanced(design.roof, at((i) => i.roof)),
      instanced(design.trim, at(() => undefined)),
    ];
  });
}

/** A ball of leaves. A phone gets one of a quarter of the triangles, shaded round all the same. */
function leaf(lite: boolean, r: number, colour: string, x: number, y: number, z: number) {
  // the coarse ball lies inside the fine one, so it is drawn a little larger
  const ball = new THREE.IcosahedronGeometry(lite ? r * 1.08 : r, lite ? 0 : 1);
  if (lite) {
    const { position, normal } = ball.attributes;
    const out = new THREE.Vector3();
    for (let i = 0; i < position.count; i++) {
      out.fromBufferAttribute(position, i).normalize();
      normal.setXYZ(i, out.x, out.y, out.z);
    }
  }
  return paint(ball.translate(x, y, z), colour);
}

export const plantShapes = (lite: boolean) => ({
  tree: [
    paint(new THREE.CylinderGeometry(0.14, 0.22, 1.0, 6).translate(0, 0.5, 0), '#8a5a34'),
    leaf(lite, 0.78, '#4f9e35', 0, 1.45, 0), leaf(lite, 0.55, '#62b13f', -0.5, 1.25, 0.25),
    leaf(lite, 0.55, '#5aa93a', 0.52, 1.3, 0.1), leaf(lite, 0.5, '#79c24c', 0.05, 1.95, 0.15),
  ],
  bush: [leaf(lite, 0.34, '#58a63a', 0, 0.24, 0), leaf(lite, 0.24, '#6fbb48', 0.3, 0.18, 0.1)],
});
/** How far each plant reaches from its middle at scale 1, in map pixels, and the white road edge. */
const REACH = { tree: 10.8, bush: 5.6 };
const EDGE = 2.5;
/** East of here the river slants steeply, so its shore is read between the river points. */
const SLANTED_SHORE = 1620;

const TINTS = ['#ffffff', '#e9f7d8', '#d6ecc8', '#fff6d0'];
const BLOSSOM = '#ffc3dd'; // tints a few crowns towards pink

/** Big clumps where the paper map has them, then little trees and bushes in the free gaps. */
function greenery(map: MapData, houses: House[], bank: Landmark, moved: (p: XY) => XY, lite: boolean) {
  const { tree, bush } = plantShapes(lite);
  const allHomes = map.houses.map((h) => displayPoint([h.u, h.v]));
  // The main road is drawn on past both edges of the map (scene.ts), so keep plants off all of it.
  const roads = map.roads.map((r) => {
    const points = r.points.map(displayPoint);
    if (r.name !== MAIN_ROAD_NAME) return { width: r.width, points };
    const [[, west], [, east]] = [points[0], points[points.length - 1]];
    return { width: r.width, points: [[-5000, west] as XY, ...points, [7300, east] as XY] };
  });
  const homesAt = houses.map((h) => displayPoint([h.u, h.v]));
  const river = map.river.map(displayPoint);
  const [bankU, bankV] = displayPoint([bank.u, bank.v]);
  const grove = map.landmarks.filter((l) => l.type === 'banana' || l.type === 'sugarcane').map(groveRect);
  /** Where the water ends at `u`. */
  const shoreAt = (u: number) => {
    const i = river.findIndex(([end]) => end >= u);
    if (i === -1) return river[river.length - 1][1];
    // West of SLANTED_SHORE the next river point stands for the shore, as in the zones already accepted.
    if (u < SLANTED_SHORE || i === 0) return river[i][1];
    const [[u0, v0], [u1, v1]] = [river[i - 1], river[i]];
    return v0 + ((v1 - v0) * (u - u0)) / (u1 - u0);
  };
  /** The garage keeps its forecourt, and the car beside it, clear. */
  const yard = houses.filter((h) => h.name === REPAIR_SHOP).map((h) => {
    const [u, v] = displayPoint([h.u, h.v]);
    return { left: u - 20, right: u + 36, top: v - 10, bottom: v + 20 };
  });
  /** Plants stand on grass only. `reach` is how far the plant spreads, `taken` what it stays off. */
  const clear = ([u, v]: XY, room: number, reach: number, taken = [...NO_PLANTS, ...SCHOOL_PARTS, TEMPLE_GROUND, ...grove, ...yard]) => {
    if (v < shoreAt(u) + Math.min(14, room + 4)) return false;
    if (taken.some((a) => u > a.left - reach && u < a.right + reach && v > a.top - reach && v < a.bottom + reach)) return false;
    if (Math.abs(u - bankU) < 45 + room && Math.abs(v - bankV) < 32 + room) return false;
    return roads.every((r) => r.points.every((b, i) => i === 0 || fromSegment([u, v], r.points[i - 1], b).d > r.width / 2 + room));
  };
  /** Moves a point sideways until it is `room` clear of every road. */
  const offRoads = (p: XY, room: number): XY => {
    let [u, v] = p;
    for (let pass = 0; pass < 3; pass++) {
      for (const r of roads) {
        for (let i = 1; i < r.points.length; i++) {
          const { d, nx, ny } = fromSegment([u, v], r.points[i - 1], r.points[i]);
          const push = r.width / 2 + room + 0.1 - d;
          if (push > 0) [u, v] = [u + nx * push, v + ny * push];
        }
      }
    }
    return [u, v];
  };
  /** Moves a point out of the school's buildings and field, to the nearest side. */
  const offSchool = ([u, v]: XY, reach: number): XY => {
    for (const a of SCHOOL_PARTS) {
      const [left, right, top, bottom] = [a.left - reach, a.right + reach, a.top - reach, a.bottom + reach];
      if (u <= left || u >= right || v <= top || v >= bottom) continue;
      const least = Math.min(u - left, right - u, v - top, bottom - v);
      if (least === u - left) u = left - 0.1;
      else if (least === right - u) u = right + 0.1;
      else if (least === v - top) v = top - 0.1;
      else v = bottom + 0.1;
    }
    return [u, v];
  };
  /** Room from houses; more in front of one (south), so a tree never hides it. */
  const free = ([u, v]: XY, side: number, front: number, back = 16) =>
    allHomes.every(([hu, hv]) => Math.abs(u - hu) > side || v - hv > front || hv - v > back);
  const open = map.houses.filter((h) => OPEN_VIEW.includes(h.id)).map((h) => displayPoint([h.u, h.v]));
  /** Whether a plant would stand in the view of one of those houses: most of all in front of it. */
  const hides = ([u, v]: XY, side: number, front: number) =>
    open.some(([hu, hv]) => Math.abs(u - hu) < side && v - hv < front && hv - v < 30);
  const nearOpen = ([u, v]: XY) => open.some(([hu, hv]) => Math.hypot(u - hu, v - hv) < 130);

  const clearView = map.houses.filter((h) => CLEAR_VIEW.includes(h.id)).map((h) => displayPoint([h.u, h.v]));
  /** Whether a tree would cover one of those, standing in front of it or close beside it. */
  const bareView = map.houses.filter((h) => h.id === BARE_VIEW).map((h) => displayPoint([h.u, h.v]));
  const covers = ([u, v]: XY) => clearView.some(([hu, hv]) => Math.abs(u - hu) < 40 && v - hv < 75 && hv - v < 20)
    || bareView.some(([hu, hv]) => Math.abs(u - hu) < 65 && v - hv < 75 && hv - v < 30);

  const smallView = map.houses.filter((h) => h.id === SMALL_VIEW).map((h) => displayPoint([h.u, h.v]));
  const sizeAt = ([u, v]: XY) =>
    (smallView.some(([hu, hv]) => Math.abs(u - hu) < 45 && v - hv < 80 && hv - v < 15) ? SMALL_SIZE : 1);

  type Plant = { x: number; z: number; scale: number; turn: number; tint: string };
  const trees: Plant[] = [];
  const bushes: Plant[] = [];
  const plant = (list: Plant[], p: XY, scale: number, n: number) => {
    const tint = list === trees && n > 0.93 ? BLOSSOM : TINTS[Math.floor(n * TINTS.length) % TINTS.length];
    list.push({ ...mapToWorld(...p), scale: list === trees ? scale * sizeAt(p) : scale, turn: n * 6.28, tint });
  };

  let inThin = 0;
  for (const [i, g] of [...GROVES, ...MOVED_GROVES.map(moved)].entries()) {
    const scale = 1.15 + noise(...g) * 0.35;
    const reach = REACH.tree * scale;
    const p = offRoads(offSchool(displayPoint(g), reach), EDGE + reach);
    // the big clumps may stand in the school yard, between its buildings
    // every other tree goes near the houses that have to show
    if (covers(p) || hides(p, 38, 65) || (nearOpen(p) && i % 2)) continue;
    if (clear(p, 2, reach, [NO_PLANTS[0], ...SCHOOL_PARTS, ...grove, ...yard]) && free(p, 17, 26)) {
      // there, one clump in four is enough
      if (thinned(p) && inThin++ % 4) continue;
      plant(trees, p, scale, noise(g[1], g[0]) * 0.9);
    }
  }
  const groves = [...trees];
  for (const c of [...CLUMPS, ...MOVED_CLUMPS.map(moved)]) {
    const reach = REACH.bush * 1.7;
    const p = offRoads(offSchool(displayPoint(c), reach), EDGE + reach);
    if (!hides(p, 32, 45) && clear(p, 2, reach) && free(p, 13 + reach, 11 + reach)) plant(bushes, p, 1.7, noise(...c) * 0.9);
  }
  // The grid starts where the sample corner's did, so its plants stay as they were.
  for (let v = 60; v < MAP_H; v += 17) {
    for (let u = CORNER.left - 17 * 48; u < MAP_W; u += 17) {
      if (!styledAt(u, v)) continue;
      const n = noise(u, v);
      const p = displayPoint([u + noise(v, u) * 12 - 6, v + n * 12 - 6]);
      const at = mapToWorld(...p);
      if (groves.some((t) => Math.hypot(t.x - at.x, t.z - at.z) < 1.8)) continue;
      const [small, low] = [0.6 + noise(u + 1, v) * 0.3, 0.8 + n * 0.5];
      const [wide, round] = [REACH.tree * small, REACH.bush * low];
      // near the houses that have to show: hardly any trees, shrubs a little thinner than elsewhere
      const sparse = nearOpen(p);
      if (sparse && hides(p, 24, 34)) continue;
      if (n > (sparse ? 0.93 : thinned(p) ? 0.97 : 0.86) && !covers(p) && !(sparse && hides(p, 38, 65)) && clear(p, EDGE + wide, wide) && free(p, 22, 30)) plant(trees, p, small, noise(u, v + 1));
      else if (n > (sparse ? 0.45 : thinned(p) ? 0.8 : 0.6) && clear(p, EDGE + round, round) && free(p, 13 + round, 11 + round, 11 + round)) plant(bushes, p, low, noise(v, u + 2));
    }
  }
  const shade = new THREE.InstancedMesh(
    new THREE.CircleGeometry(1, 16).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: '#1d3b12', transparent: true, opacity: 0.18, depthWrite: false }),
    trees.length + homesAt.length,
  );
  const m = new THREE.Matrix4();
  trees.forEach((t, i) => shade.setMatrixAt(i, m.makeScale(t.scale, 1, t.scale * 0.8).setPosition(t.x + 0.25, 0.19, t.z - 0.1)));
  homesAt.forEach((p, i) => {
    const { x, z } = mapToWorld(...p);
    const size = SIZE[houses[i].id] ?? 1;
    shade.setMatrixAt(trees.length + i, m.makeScale(1.5 * size, 1, 1.15 * size).setPosition(x + 0.25, 0.085, z - 0.1));
  });
  return [shade, instanced(tree, trees), instanced(bush, bushes)];
}

/** Red, yellow and green on a post. */
function trafficLight() {
  const lamp = (colour: string, y: number) =>
    paint(new THREE.SphereGeometry(0.22, 10, 8).translate(0, y, 0.28), colour);
  const parts = [
    box(0.22, 2.6, 0.22, '#4a4f55'), box(0.75, 1.85, 0.5, '#2f3338', 0, 2.5),
    lamp('#ff3b30', 3.95), lamp('#ffcc00', 3.42), lamp('#34c759', 2.89),
  ];
  const mesh = new THREE.Mesh(mergeGeometries(parts), solid());
  const { x, z } = world(...TRAFFIC_LIGHT);
  mesh.position.set(x, 0, z);
  return mesh;
}

/** A name plate over each named shop or clinic in the finished zones. */
function nameSigns(houses: House[]) {
  const named = houses.filter((h) => h.name).sort((a, b) => a.u - b.u);
  let last = { u: -999, v: -999, y: 0 };
  return named.map((h) => {
    // the garage carries its name on its front, not on a board in the air
    if (h.name === REPAIR_SHOP) {
      const board = sign(h.name, 3.3, 0.85, '#b35a1f');
      const at = world(h.u, h.v);
      board.position.set(at.x, 1.9, at.z + 1.08); // just in front of the roof edge, so it covers none of the name
      return board;
    }
    const near = h.u - last.u < 60 && Math.abs(h.v - last.v) < 30;
    last = { u: h.u, v: h.v, y: near && last.y === 3.6 ? 5 : 3.6 };
    const plate = sign(h.name!, 2 + h.name!.length * 0.42, 1.2, '#b35a1f');
    const { x, z } = world(h.u, h.v);
    plate.position.set(x, last.y, z + 1);
    return plate;
  });
}

/** A white arched bridge from the near bank to the far one, leaning north as on the paper map. */
function bridgeModel(l: Landmark, river: XY[]) {
  const start = world(125, 160);
  const lean = 0.42;
  // Where the leaning deck reaches the far bank, just past the water's edge.
  const shore = nearBank(river);
  let endZ = bankZ(shore, start.x) - RIVER_WIDTH;
  for (let i = 0; i < 5; i++) endZ = bankZ(shore, start.x + (start.z - endZ) * Math.tan(lean)) - RIVER_WIDTH - 2;
  const length = (start.z - endZ) / Math.cos(lean);
  const steps = 24;
  const height = (i: number) => 0.3 + 3.2 * Math.sin((Math.PI * i) / steps);
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < steps; i++) {
    const [y0, y1, run] = [height(i), height(i + 1), length / steps];
    const slope = Math.atan2(y1 - y0, run);
    const span = Math.hypot(run, y1 - y0) + 0.05;
    const along = (w: number, h: number, colour: string, x: number, lift: number) =>
      box(w, h, span, colour, x, -h / 2).rotateX(slope).translate(0, (y0 + y1) / 2 + lift, -(i + 0.5) * run);
    parts.push(along(4.6, 0.5, '#8f949b', 0, 0));
    for (const x of [-2.4, 2.4]) {
      parts.push(along(0.35, 0.4, '#f4f1e4', x, 0.2), along(0.22, 0.2, '#ffffff', x, 1.35));
      parts.push(box(0.22, 1.1, 0.22, '#ffffff', x, y0 + 0.2, -i * run));
    }
    if (i % 4 === 2) parts.push(box(3.2, y0, 1.1, '#cfc9bd', 0, 0, -i * run));
  }
  const group = new THREE.Group();
  const span = new THREE.Mesh(mergeGeometries(parts), solid());
  span.position.set(start.x, 0, start.z);
  span.rotation.y = -lean;
  span.scale.set(0.4, 0.4, 1); // narrower and lower, to suit the river
  // across the head of the bridge, centred on the deck: the user's choice
  const name = sign(l.name, 17, 2.6, '#8a5a34');
  name.position.set(start.x + 2 * Math.tan(lean) + 2.3, 2.6, start.z - 2); // 2.3: the deck as the camera sees it behind the board
  // drawn over the trees beside the road, so none of the name is hidden
  name.material.depthTest = false;
  name.renderOrder = 1;
  group.add(span, name);
  return group;
}

function bankModel(l: Landmark) {
  const parts = [
    box(6.4, 0.3, 4.2, '#cfc9bd'), box(3.6, 3.6, 3.0, '#f4f8fa', 0, 0.3), box(1.5, 2.3, 2.8, '#e2eef4', -2.45, 0.3),
    box(1.5, 2.3, 2.8, '#e2eef4', 2.45, 0.3), box(3.9, 0.3, 3.3, '#1f8a70', 0, 3.9), box(1.7, 0.22, 3.0, '#1f8a70', -2.5, 2.6),
    box(1.7, 0.22, 3.0, '#1f8a70', 2.5, 2.6), box(3.4, 0.16, 0.9, '#1f8a70', 0, 1.6, 1.8),
    ...[-1.5, 1.5].map((x) => box(0.16, 1.35, 0.16, FRAME, x, 0.3, 2.1)),
    box(1.1, 1.2, 0.05, '#3d5566', 0, 0.3, 1.52), box(0.05, 1.2, 0.06, FRAME, 0, 0.3, 1.54),
    ...[-1.15, 0, 1.15].flatMap((x) => pane(x, 2.05, 1.52, 0.75, 0.7)),
    ...[-2.45, 2.45].flatMap((x) => pane(x, 0.9, 1.42, 0.85, 0.8)),
    paint(new THREE.CylinderGeometry(0.62, 0.62, 0.2, 24).rotateX(Math.PI / 2).translate(0, 4.85, 1.4), '#f6c13a'),
    paint(new THREE.CylinderGeometry(0.4, 0.4, 0.24, 24).rotateX(Math.PI / 2).translate(0, 4.85, 1.4), '#ffe08a'),
  ];
  const group = new THREE.Group();
  group.add(new THREE.Mesh(mergeGeometries(parts), solid()));
  const name = sign('ธ.ก.ส.', 2.6, 0.75, '#1f8a70');
  name.position.set(0, 3.35, 1.56);
  group.add(name);
  const { x, z } = world(l.u, l.v);
  group.position.set(x, 0, z);
  return group;
}

/** Marks a model that may be faded when it hides the chosen house. */
const building = (model: THREE.Group) => {
  model.userData.building = true;
  return model;
};

export function villageModels(map: MapData, styled: Set<string>, moved: (p: XY) => XY, lite = false) {
  const houses = map.houses.filter((h) => styled.has(h.id));
  const bank = map.landmarks.find((l) => l.type === 'bank')!;
  const group = new THREE.Group();
  group.add(...homes(houses), ...greenery(map, houses, bank, moved, lite), ...nameSigns(houses), building(bankModel(bank)));
  if (DONE_ZONES.includes('A2')) group.add(trafficLight());
  if (DONE_ZONES.includes('B1')) {
    const river = sign('แม่น้ำยม', 9, 2.2, '#1d5f99');
    const { x, z } = world(...RIVER_NAME);
    river.position.set(x, 1.2, z);
    group.add(river);
  }
  const school = map.landmarks.find((l) => l.type === 'school');
  if (school && hasModel(school)) group.add(building(schoolModel(school)));
  const temple = map.landmarks.find((l) => l.type === 'temple');
  if (temple && hasModel(temple)) group.add(building(templeModel(temple)));
  const cane = map.landmarks.find((l) => l.type === 'sugarcane');
  if (cane && hasModel(cane)) group.add(sugarcaneField(cane));
  const banana = map.landmarks.find((l) => l.type === 'banana');
  if (banana && hasModel(banana)) group.add(bananaGrove(banana));
  const bridge = map.landmarks.find((l) => l.type === 'bridge');
  if (bridge && hasModel(bridge)) group.add(bridgeModel(bridge, map.river));
  return group;
}
