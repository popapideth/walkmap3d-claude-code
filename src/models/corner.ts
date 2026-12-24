/**
 * SAMPLE (phase 2 style check): the new look for one corner of the village, around the bank and
 * soi 4/1. Everything here is built from code. Sizes: 10 map pixels = 1 world unit.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mapToWorld } from '../camera/math.ts';
import { fromSegment } from '../map/arrange.ts';
import { displayPoint } from '../map/layout.ts';
import type { House, Landmark, MapData } from '../map/types.ts';

type XY = [number, number];

const AREA = { left: 830, right: 1200, bottom: 605 };
export const inCorner = (p: { u: number; v: number }) => p.u > AREA.left && p.u < AREA.right && p.v < AREA.bottom;

/** Tree clumps drawn on the paper map in this corner, in map pixels. */
const GROVES: XY[] = [
  [872, 316], [923, 330], [883, 350], [946, 353], [923, 367], [863, 384], [877, 393],
  [894, 413], [929, 404], [957, 404], [869, 433], [909, 453], [940, 470], [960, 490],
  [1006, 334], [1037, 334], [1006, 351], [1040, 351], [1071, 334], [1103, 334],
];

/** Houses the user asked to have bigger. */
const SIZE: Record<string, number> = { h035: 1.35 };
/** Drawn map pixels kept free of trees and bushes: around and between 77/1 and 77/3. */
const NO_PLANTS = { left: 955, right: 1055, top: -40, bottom: 48 };

/** Same id, same look, on every load. */
const seed = (text: string) => [...text].reduce((n, c) => (Math.imul(n, 31) + c.charCodeAt(0)) >>> 0, 7);
const noise = (a: number, b: number) => {
  const s = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453;
  return s - Math.floor(s);
};

// ---- small geometry kit: every part carries its own colour, then parts are merged ----

function paint(geometry: THREE.BufferGeometry, colour: string) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  g.deleteAttribute('uv');
  const c = new THREE.Color(colour);
  const count = g.attributes.position.count;
  const colours = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) colours.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  return g;
}

const box = (w: number, h: number, d: number, colour: string, x = 0, y = 0, z = 0) =>
  paint(new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z), colour);

/** Triangle prism. Ridge along x; `turn` puts the triangle on the front instead. */
function gable(w: number, h: number, d: number, colour: string, y: number, turn = false, x = 0, z = 0) {
  const [span, depth] = turn ? [w, d] : [d, w];
  const tri = new THREE.Shape([
    new THREE.Vector2(-span / 2, 0), new THREE.Vector2(span / 2, 0), new THREE.Vector2(0, h),
  ]);
  const g = new THREE.ExtrudeGeometry(tri, { depth, bevelEnabled: false }).translate(0, 0, -depth / 2);
  if (!turn) g.rotateY(Math.PI / 2);
  return paint(g.translate(x, y, z), colour);
}

/** Roof that slopes on all four sides. */
function hip(w: number, h: number, d: number, colour: string, y: number) {
  const [x, z, r] = [w / 2, d / 2, Math.max(0.05, (w - d) / 2)];
  const [a, b, c, e, p, q] = [[-x, 0, z], [x, 0, z], [x, 0, -z], [-x, 0, -z], [-r, h, 0], [r, h, 0]];
  const faces = [a, b, q, a, q, p, b, c, q, c, e, p, c, p, q, e, a, p];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(faces.flat(), 3));
  g.computeVertexNormals();
  return paint(g.translate(0, y, 0), colour);
}

const GLASS = '#5fa8d8';
const FRAME = '#ffffff';
const WOOD = '#8a5a34';

/** A window with a white frame, on the front face at depth z. */
const pane = (x: number, y: number, z: number, w = 0.42, h = 0.42) => [
  box(w + 0.12, h + 0.12, 0.04, FRAME, x, y - 0.06, z),
  box(w, h, 0.04, GLASS, x, y, z + 0.02),
  box(0.04, h, 0.04, FRAME, x, y, z + 0.03),
];
/** A window on a side wall. */
const sidePane = (x: number, y: number, z = 0) => [
  box(0.04, 0.54, 0.56, FRAME, x, y - 0.06, z),
  box(0.07, 0.42, 0.44, GLASS, x, y, z),
];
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
    box(0.99, 0.12, 2.1, W).rotateZ(0.852).translate(-0.76, 1.93, 0),
    box(0.99, 0.12, 2.1, W).rotateZ(-0.852).translate(-0.04, 1.93, 0),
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

const rowUnit: Design = {
  walls: [box(1.3, 2.4, 1.7, W, 0, 0.05)],
  roof: [gable(1.36, 0.55, 1.9, W, 2.45)],
  trim: [
    box(0.95, 1.0, 0.04, '#6d7f8c', 0, 0.05, 0.86), box(1.3, 0.09, 0.4, FRAME, 0, 1.2, 0.98),
    ...pane(0, 1.65, 0.86, 0.6, 0.45), box(0.06, 2.4, 0.06, '#d9d4c7', -0.64, 0.05, 0.86),
  ],
};

const HOMES = [cottage, bungalow, wing, tall];
const WALLS = ['#fdf0d5', '#fbe0c3', '#e3f0f8', '#f6e8f0', '#e8f4dc', '#fff6b8'];
const ROOFS = ['#d9432f', '#d9432f', '#ec7a2c', '#ec7a2c', '#3d7fc4', '#6b7480', '#b5482f'];

const solid = () => new THREE.MeshLambertMaterial({ vertexColors: true });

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

const world = (u: number, v: number) => mapToWorld(...displayPoint([u, v]));

function homes(houses: House[]) {
  const groups = new Map<Design, { house: House; wall: string; roof: string }[]>();
  const shop = store('#e8622c');
  const salon = store('#d6489a');
  const clinic = store('#2e9d63');
  houses.forEach((house) => {
    const s = seed(house.id);
    const special = { house: null, shop, salon, clinic, rowhouse: rowUnit }[house.type];
    const design = special ?? HOMES[s % HOMES.length];
    const wall = house.type === 'salon' ? '#ffd9ec' : WALLS[(s >>> 3) % WALLS.length];
    const roof = house.marks.includes('village_head') ? '#f2b705'
      : house.type === 'rowhouse' ? '#c4432f'
      : house.type === 'salon' ? '#c94f9c'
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

const leaf = (r: number, colour: string, x: number, y: number, z: number) =>
  paint(new THREE.IcosahedronGeometry(r, 1).translate(x, y, z), colour);

const tree = [
  paint(new THREE.CylinderGeometry(0.14, 0.22, 1.0, 6).translate(0, 0.5, 0), '#8a5a34'),
  leaf(0.78, '#4f9e35', 0, 1.45, 0), leaf(0.55, '#62b13f', -0.5, 1.25, 0.25),
  leaf(0.55, '#5aa93a', 0.52, 1.3, 0.1), leaf(0.5, '#79c24c', 0.05, 1.95, 0.15),
];
const bush = [leaf(0.34, '#58a63a', 0, 0.24, 0), leaf(0.24, '#6fbb48', 0.3, 0.18, 0.1)];
const TINTS = ['#ffffff', '#e9f7d8', '#d6ecc8', '#fff6d0'];
const BLOSSOM = '#ffc3dd'; // tints a few crowns towards pink

/** Big clumps where the paper map has them, then little trees and bushes in the free gaps. */
function greenery(map: MapData, houses: House[], bank: Landmark) {
  const roads = map.roads.map((r) => ({ width: r.width, points: r.points.map(displayPoint) }));
  const homesAt = houses.map((h) => displayPoint([h.u, h.v]));
  const river = map.river.map(displayPoint);
  const [bankU, bankV] = displayPoint([bank.u, bank.v]);
  const clear = ([u, v]: XY, room: number) => {
    const shore = river.find(([end]) => end >= u) ?? river[river.length - 1];
    if (v < shore[1] + 14) return false;
    if (u > NO_PLANTS.left && u < NO_PLANTS.right && v > NO_PLANTS.top && v < NO_PLANTS.bottom) return false;
    if (Math.abs(u - bankU) < 45 + room && Math.abs(v - bankV) < 32 + room) return false;
    return roads.every((r) => r.points.every((b, i) => i === 0 || fromSegment([u, v], r.points[i - 1], b).d > r.width / 2 + room));
  };
  /** Room from houses; more in front of one (south), so a tree never hides it. */
  const free = ([u, v]: XY, side: number, front: number) =>
    homesAt.every(([hu, hv]) => Math.abs(u - hu) > side || v - hv > front || hv - v > 16);

  type Plant = { x: number; z: number; scale: number; turn: number; tint: string };
  const trees: Plant[] = [];
  const bushes: Plant[] = [];
  const plant = (list: Plant[], p: XY, scale: number, n: number) => {
    const tint = list === trees && n > 0.93 ? BLOSSOM : TINTS[Math.floor(n * TINTS.length) % TINTS.length];
    list.push({ ...mapToWorld(...p), scale, turn: n * 6.28, tint });
  };

  for (const g of GROVES) {
    const p = displayPoint(g);
    if (clear(p, 7) && free(p, 17, 26)) plant(trees, p, 1.15 + noise(...g) * 0.35, noise(g[1], g[0]) * 0.9);
  }
  const groves = [...trees];
  for (let v = 60; v < 600; v += 17) {
    for (let u = AREA.left; u < AREA.right; u += 17) {
      const n = noise(u, v);
      const p = displayPoint([u + noise(v, u) * 12 - 6, v + n * 12 - 6]);
      const at = mapToWorld(...p);
      if (groves.some((t) => Math.hypot(t.x - at.x, t.z - at.z) < 1.8)) continue;
      if (n > 0.86 && clear(p, 9) && free(p, 22, 30)) plant(trees, p, 0.6 + noise(u + 1, v) * 0.3, noise(u, v + 1));
      else if (n > 0.6 && clear(p, 4) && free(p, 15, 14)) plant(bushes, p, 0.8 + n * 0.5, noise(v, u + 2));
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

function sign(text: string, w: number, h: number, back: string) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = Math.round((256 * h) / w);
  const c = canvas.getContext('2d')!;
  c.fillStyle = back;
  c.fillRect(0, 0, canvas.width, canvas.height);
  c.fillStyle = '#ffffff';
  c.font = `bold ${Math.round(canvas.height * 0.7)}px Kanit, Sarabun, sans-serif`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(text, canvas.width / 2, canvas.height * 0.54);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: texture }));
}

export function bankModel(l: Landmark) {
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

export function cornerModels(map: MapData) {
  const houses = map.houses.filter(inCorner);
  const bank = map.landmarks.find((l) => l.type === 'bank')!;
  const group = new THREE.Group();
  group.add(...homes(houses), ...greenery(map, houses, bank), bankModel(bank));
  return group;
}
