/** โรงเรียนท่าชัยวิทยา: main building with a clock, class halls, two pavilions and the football field. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Landmark } from '../map/types.ts';
import { box, FRAME, gable, hip, paint, pane, sidePane, sign, solid, WOOD, world } from './kit.ts';

/** Where each part stands, as offsets from the school's point on the map, in map pixels. */
const MAIN = { du: 0, dv: 20 };
const HALLS = [-390, -250, -110, 40].map((du) => ({ du, dv: 161 }));
const PAVILIONS = [-330, -50].map((du) => ({ du, dv: 275 }));
const FIELD = { du: -280, dv: 10 };
/** Paved walks: one along the north ends of the halls, a spur to each, and one up to the front steps. */
const PATHS = [
  { du: -175, dv: 89, w: 450, h: 14 },
  ...HALLS.map((p) => ({ du: p.du, dv: 102, w: 16, h: 14 })),
  { du: 0, dv: 72, w: 24, h: 22 },
];

/** The same parts as rectangles on the map (school at 621, 877), for keeping trees out of them. */
export const SCHOOL_PARTS = [
  { ...MAIN, w: 225, h: 85 }, ...HALLS.map((p) => ({ ...p, w: 70, h: 112 })),
  ...PAVILIONS.map((p) => ({ ...p, w: 120, h: 60 })), { ...FIELD, w: 210, h: 135 }, ...PATHS,
].map(({ du, dv, w, h }) => ({
  left: 621 + du - w / 2, right: 621 + du + w / 2, top: 877 + dv - h / 2, bottom: 877 + dv + h / 2,
}));

const CREAM = '#ffe8b8';
const RED = '#d9342b';
const BLUE = '#2f6fc4';

/** A hip roof whose ridge runs front to back. */
const longHip = (w: number, h: number, d: number, colour: string, y: number) =>
  hip(d, h, w, colour, 0).rotateY(Math.PI / 2).translate(0, y, 0);

const clock = (y: number, z: number) => [
  paint(new THREE.CylinderGeometry(0.85, 0.85, 0.1, 24).rotateX(Math.PI / 2).translate(0, y, z), '#6b4a2b'),
  paint(new THREE.CylinderGeometry(0.68, 0.68, 0.12, 24).rotateX(Math.PI / 2).translate(0, y, z + 0.02), '#ffffff'),
  box(0.09, 0.55, 0.05, '#222222', 0, y, z + 0.1), box(0.42, 0.09, 0.05, '#222222', 0.18, y - 0.04, z + 0.1),
];

function mainBuilding() {
  const windows = (xs: number[], z: number) => xs.flatMap((x) => [...pane(x, 0.8, z, 0.9, 1), ...pane(x, 3.2, z, 0.9, 1)]);
  return [
    box(20.4, 0.3, 7.4, '#cfc9bd'),
    // wings, blue roof on the left and red on the right
    box(6.4, 4.8, 5.6, CREAM, -6.6, 0.3), box(6.4, 4.8, 5.6, CREAM, 6.6, 0.3),
    hip(7.4, 2.4, 6.8, BLUE, 5.1).translate(-6.7, 0, 0), hip(7.4, 2.4, 6.8, RED, 5.1).translate(6.7, 0, 0),
    ...windows([-8.6, -6.6, -4.6, 4.6, 6.6, 8.6], 2.81),
    // the middle stands forward and taller, with the clock in its gable
    box(6.8, 6, 6.6, '#fff3d6', 0, 0.3), gable(7.8, 3.2, 7.2, RED, 6.3, true), gable(6.4, 2.5, 7.3, '#fff3d6', 6.3, true),
    ...clock(7.35, 3.68),
    ...windows([-2.3, 2.3], 3.31), ...pane(-0.6, 3.2, 3.31, 0.9, 1), ...pane(0.6, 3.2, 3.31, 0.9, 1),
    box(2.2, 2.2, 0.08, FRAME, 0, 0.3, 3.33), box(1.8, 2.0, 0.1, WOOD, 0, 0.3, 3.36), box(0.07, 2.0, 0.12, FRAME, 0, 0.3, 3.37),
    box(3.6, 0.18, 0.7, '#e3ddd0', 0, 0, 3.9), box(3.0, 0.18, 0.5, '#e3ddd0', 0, 0.18, 3.8),
    // flag pole with the Thai flag, on the ridge of the clock gable
    box(0.14, 2.6, 0.14, '#d7dbe0', 0, 9.2, 3.2),
    ...['#d9342b', '#ffffff', '#27408f', '#27408f', '#ffffff', '#d9342b'].map((c, i) =>
      box(1.7, 0.18, 0.06, c, 0.92, 11.6 - i * 0.18, 3.2)),
  ];
}

/** A long class hall, seen end on. */
function hall() {
  return [
    box(5.6, 0.2, 10.4, '#cfc9bd'), box(5.2, 2.8, 10, '#fdf0d5', 0, 0.2), longHip(6.4, 2, 11, '#e8702a', 3.0),
    ...pane(-1.7, 0.9, 5.01, 0.9, 1.1), ...pane(1.7, 0.9, 5.01, 0.9, 1.1),
    // door with its own little roof, and a round vent in the gable end
    box(1.3, 1.8, 0.08, FRAME, 0, 0.2, 5.02), box(1.0, 1.65, 0.1, WOOD, 0, 0.2, 5.05),
    box(2.0, 0.14, 0.9, '#b5482f', 0, 2.2, 5.4), box(0.1, 2.0, 0.1, FRAME, -0.85, 0.2, 5.75),
    box(0.1, 2.0, 0.1, FRAME, 0.85, 0.2, 5.75), box(1.8, 0.14, 0.9, '#d8d3c7', 0, 0, 5.45),
    // a brown band round the foot of the walls, and a veranda with posts down one side
    box(5.3, 0.45, 10.1, '#c9a26b', 0, 0.2), box(1.0, 0.18, 10.2, '#d8d3c7', 3.1, 0),
    box(1.1, 0.14, 10.4, '#e8702a', 3.05, 2.35),
    ...[-4.9, -2.45, 0, 2.45, 4.9].map((z) => box(0.14, 2.2, 0.14, FRAME, 3.5, 0.15, z)),
    ...[-3.4, -1.1, 1.2, 3.5].flatMap((z) => [...sidePane(2.62, 1.2, z), ...sidePane(-2.62, 1.2, z)]),
  ];
}

/** An open shelter: posts and a blue roof. */
function pavilion() {
  return [
    box(11, 0.2, 5, '#d8d3c7'), hip(11.8, 1.6, 5.8, BLUE, 2.3),
    ...[-5.1, -1.7, 1.7, 5.1].flatMap((x) => [-2.1, 2.1].map((z) => box(0.22, 2.2, 0.22, FRAME, x, 0.2, z))),
    // long tables with a bench on each side
    ...[-3.4, 0, 3.4].flatMap((x) => [
      box(2.4, 0.1, 0.9, WOOD, x, 0.85), box(0.15, 0.65, 0.6, '#6b4a2b', x, 0.2),
      box(2.4, 0.1, 0.3, '#2f8f6a', x, 0.55, 0.85), box(2.4, 0.1, 0.3, '#2f8f6a', x, 0.55, -0.85),
    ]),
  ];
}

function field() {
  const line = (w: number, d: number, x: number, z: number) => box(w, 0.02, d, '#ffffff', x, 0.1, z);
  const goal = (x: number) => [
    box(0.12, 1.3, 0.12, FRAME, x, 0.1, -1.6), box(0.12, 1.3, 0.12, FRAME, x, 0.1, 1.6), box(0.12, 0.12, 3.32, FRAME, x, 1.4, 0),
  ];
  return [
    box(20, 0.1, 13, '#5fae48'), line(18.8, 0.14, 0, -5.9), line(18.8, 0.14, 0, 5.9), line(0.14, 11.8, -9.4, 0),
    line(0.14, 11.8, 9.4, 0), line(0.14, 11.8, 0, 0),
    paint(new THREE.RingGeometry(1.75, 1.9, 32).rotateX(-Math.PI / 2).translate(0, 0.13, 0), '#ffffff'),
    ...goal(-9.4), ...goal(9.4),
  ];
}

export function schoolModel(l: Landmark) {
  const group = new THREE.Group();
  const place = (parts: THREE.BufferGeometry[], at: { du: number; dv: number }[]) => {
    const mesh = new THREE.InstancedMesh(mergeGeometries(parts), solid(), at.length);
    const m = new THREE.Matrix4();
    at.forEach((p, i) => {
      const { x, z } = world(l.u + p.du, l.v + p.dv);
      mesh.setMatrixAt(i, m.makeTranslation(x, 0, z));
    });
    group.add(mesh);
  };
  place(mainBuilding(), [MAIN]);
  place(hall(), HALLS);
  place(pavilion(), PAVILIONS);
  place(field(), [FIELD]);
  for (const p of PATHS) {
    const { x, z } = world(l.u + p.du, l.v + p.dv);
    const walk = new THREE.Mesh(box(p.w / 10, 0.1, p.h / 10, '#ddd6c6'), solid());
    walk.position.set(x, 0, z);
    group.add(walk);
  }
  const name = sign(l.name, 11, 1.5, '#7a4a26');
  const { x, z } = world(l.u + MAIN.du, l.v + MAIN.dv);
  name.position.set(x, 5.6, z + 4.3);
  group.add(name);
  return group;
}
