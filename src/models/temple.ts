/** วัดชัยสิทธาราม: a hall with tiered roofs facing the viewer, and a golden chedi beside it. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Landmark } from '../map/types.ts';
import { box, gable, hip, paint, sign, solid, world } from './kit.ts';

/** Where the hall and the chedi stand, east of the temple's point, in map pixels. */
const HALL_DU = 16;
const CHEDI_DU = -112;
/** As large as the green ground between the roads takes, without hiding the main road behind. */
const HALL_SIZE = 1;
const CHEDI_SIZE = 1.15;
/** How the two roads beside the temple lean on map.json: rise over run of each. */
const ROAD_BELOW = Math.atan2(26, 299); // soi 7 foot to the east edge
const ROAD_LEFT = Math.atan2(52, 336); // soi 7

/**
 * Turns the whole temple about its point so its front runs with the road below and its sides with
 * the road on the left. The two are not quite square to each other, so each direction has its own.
 */
function alignToRoads(group: THREE.Group, x: number, z: number) {
  const lean = new THREE.Matrix4().makeBasis(
    new THREE.Vector3(Math.cos(ROAD_BELOW), 0, Math.sin(ROAD_BELOW)),
    new THREE.Vector3(0, 1, 0),
    new THREE.Vector3(-Math.sin(ROAD_LEFT), 0, Math.cos(ROAD_LEFT)),
  );
  group.matrix.makeTranslation(x, 0, z).multiply(lean).multiply(new THREE.Matrix4().makeTranslation(-x, 0, -z));
  group.matrixAutoUpdate = false;
}

/** The ground of the temple (at 1880, 912) as a rectangle on the map, for keeping plants off it. */
export const TEMPLE_GROUND = { left: 1728, right: 1998, top: 815, bottom: 1025 };

const WHITE = '#fffaf0';
const STONE = '#e3ddd0';
const ROOF = '#d5482a';
const ROOF_EDGE = '#2f7d4a';
const GOLD = '#f0b92b';
const DARK_RED = '#8e2a1e';

/** Golden boards down both slopes of a front gable, with an upswept tip (ช่อฟ้า) on top. */
function trim(w: number, h: number, y: number, z: number) {
  const length = Math.hypot(w / 2, h);
  const slope = Math.atan2(h, w / 2);
  return [
    ...[-1, 1].map((side) => paint(new THREE.BoxGeometry(length, 0.32, 0.3)
      .rotateZ(-side * slope).translate((side * w) / 4, y + h / 2, z), GOLD)),
    ...[-1, 1].map((side) => paint(new THREE.ConeGeometry(0.24, 1.1, 6)
      .rotateZ(-side * 0.9).translate(side * (w / 2 + 0.25), y + 0.3, z), GOLD)),
    paint(new THREE.ConeGeometry(0.28, 2.2, 6).translate(0, y + h + 0.9, z), GOLD),
  ];
}

/** One tier of roof: green under-edge, orange tiles and the golden front. */
const tier = (w: number, h: number, d: number, y: number) => [
  gable(w + 0.7, h, d - 0.3, ROOF_EDGE, y - 0.2, true),
  gable(w, h, d, ROOF, y, true),
  gable(w * 0.62, h * 0.62, d + 0.12, GOLD, y + 0.15, true),
  gable(w * 0.3, h * 0.3, d + 0.2, DARK_RED, y + 0.5, true),
  ...trim(w + 0.4, h + 0.15, y, d / 2 + 0.05),
];

/** A gold-framed opening on the front wall. */
const opening = (x: number, y: number, z: number, w: number, h: number) => [
  box(w + 0.35, h + 0.2, 0.08, GOLD, x, y - 0.05, z),
  gable(w + 0.5, 0.8, 0.1, GOLD, y + h + 0.1, true, x, z),
  box(w, h, 0.1, DARK_RED, x, y, z + 0.03),
];

function hall() {
  const columns = [-5.6, -2.1, 2.1, 5.6].flatMap((x) => [
    box(0.55, 4.8, 0.55, WHITE, x, 1.2, 7.1),
    box(0.8, 0.35, 0.8, GOLD, x, 1.2, 7.1),
    box(0.8, 0.45, 0.8, GOLD, x, 5.6, 7.1),
  ]);
  return [
    // two-step base and the front stairs
    box(17.5, 0.6, 17, STONE), box(15.5, 0.6, 15.4, WHITE, 0, 0.6),
    ...[0, 1, 2].map((i) => box(4.4, 0.4 * (3 - i), 0.55, STONE, 0, 0, 8.75 + i * 0.55)),
    box(11.6, 5, 12, WHITE, 0, 1.2, -0.6),
    ...columns,
    ...opening(0, 1.2, 5.42, 1.8, 3),
    ...[-3.9, 3.9].flatMap((x) => opening(x, 2.2, 5.42, 1, 2)),
    // wide lower eaves, then three roofs stepping up and back
    hip(17, 2.2, 15.6, ROOF_EDGE, 5.9), hip(16.3, 2.3, 14.9, ROOF, 6.05),
    ...tier(12.6, 4.6, 15, 6.6),
    ...tier(10.4, 4.6, 12, 8.3),
    ...tier(8.2, 4.4, 9, 10),
  ];
}

function chedi() {
  const ring = (top: number, bottom: number, h: number, y: number) =>
    paint(new THREE.CylinderGeometry(top, bottom, h, 16).translate(0, y + h / 2, 0), GOLD);
  return [
    box(5, 0.7, 5, STONE), box(4, 0.7, 4, WHITE, 0, 0.7),
    ring(1.6, 1.9, 0.8, 1.4), ring(1.25, 1.55, 0.7, 2.2),
    // the bell, its collar and the long spire
    ring(0.65, 1.3, 2.2, 2.9), ring(0.75, 0.75, 0.5, 5.1),
    paint(new THREE.ConeGeometry(0.6, 4.2, 12).translate(0, 7.7, 0), GOLD),
    paint(new THREE.SphereGeometry(0.22, 8, 6).translate(0, 9.9, 0), GOLD),
  ];
}

export function templeModel(l: Landmark) {
  const group = new THREE.Group();
  const add = (parts: THREE.BufferGeometry[], du: number, size: number) => {
    const mesh = new THREE.Mesh(mergeGeometries(parts), solid());
    const { x, z } = world(l.u + du, l.v);
    mesh.position.set(x, 0, z);
    mesh.scale.setScalar(size);
    group.add(mesh);
  };
  add(hall(), HALL_DU, HALL_SIZE);
  add(chedi(), CHEDI_DU, CHEDI_SIZE);
  const name = sign(l.name, 11.5, 1.8, '#7a4a26');
  const { x, z } = world(l.u + HALL_DU, l.v);
  name.position.set(x, 1.3, z + 10.6 * HALL_SIZE);
  group.add(name);
  const centre = world(l.u, l.v);
  alignToRoads(group, centre.x, centre.z);
  return group;
}
