import * as THREE from 'three';
import { LAND_END_Z, mapToWorld } from './camera/math.ts';
import { arrange, arrangedPoint } from './map/arrange.ts';
import { displayPoint } from './map/layout.ts';
import { bankZ, nearBank, RIVER_WIDTH, TREE_STRIP } from './map/river.ts';
import { aboveRoad, soiName } from './map/soi.ts';
import { castShadows, villageDetail } from './models/detail.ts';
import { CROWN_DARK, CROWN_GOLD, CROWN_POINTS, CROWN_SCALE, CROWN_TIPS } from './models/crown.ts';
import { painted } from './models/kit.ts';
import { mergeByColour } from './models/merge.ts';
import { ribbon } from './models/ribbon.ts';
import { STAR_COLOUR, starPoints } from './models/star.ts';
import { hasModel, styledHouses, villageModels } from './models/village.ts';
import { MAIN_ROAD_NAME, type House, type HouseType, type Landmark, type MapData } from './map/types.ts';

type XY = [number, number];
const world = (p: XY) => mapToWorld(...displayPoint(p));

const mat = (color: string) => new THREE.MeshLambertMaterial({ color });

/** Flat shape on the ground. Layers sit at slightly different heights so they never flicker. */
function flat(points: { x: number; z: number }[], color: string, y: number) {
  const shape = new THREE.Shape(points.map((p) => new THREE.Vector2(p.x, -p.z)));
  const mesh = new THREE.Mesh(new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2), mat(color));
  mesh.position.y = y;
  return mesh;
}

/** Where the village ends: straight on the left, along the user's red line on the right. Fields start there. */
const VILLAGE_LEFT = -102;
const villageRight = (z: number) => 101 + (LAND_END_Z - z) * 0.157;
/** The land, river and main road carry on this far, past the edge of any screen. */
const LAND_LEFT = -420;
const landRight = (_z: number) => 420;
const LAND_DEPTH = 3;
/** Plain grass past the near limit of the view, so the cut edge does not flash by while the camera moves. */
const LAND_NEAR = LAND_END_Z + 45;

/** The slab the village stands on: grass on top, earth on the cut sides. */
function land(far: { x: number; z: number }[]) {
  const corners = [[LAND_LEFT, LAND_NEAR], [landRight(LAND_NEAR), LAND_NEAR], ...far.map((p) => [p.x, p.z]).reverse()];
  const shape = new THREE.Shape(corners.map(([x, z]) => new THREE.Vector2(x, -z)));
  const slab = new THREE.ExtrudeGeometry(shape, { depth: LAND_DEPTH, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, -LAND_DEPTH, 0);
  return new THREE.Mesh(slab, [mat('#9ed36a'), mat('#a9784a')]);
}

/** Rice fields round the village, to the edge of any screen. Scenery only: nothing on the paper map. */
const FIELD_OUT = 310;
/** Rows of plots between the roads, as [far z, near z]. */
const FIELD_ROWS = [[-52, -36], [-34.5, -15], [-3, 12], [13.5, 30], [31.5, 48], [49.5, 74]];
const FIELD_COLOURS = ['#8cc63f', '#a3d048', '#7ab83a', '#b9d850', '#cfd95c'];
const ROW_LINES = '#6fa835';

/** The same numbers every visit, so the fields never move. */
const scatter = (a: number, b: number) => {
  const n = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return n - Math.floor(n);
};

function fields(lite: boolean) {
  const group = new THREE.Group();
  const plots = new Map<string, number[]>();
  const trees: [number, number, number][] = [];
  const quad = (colour: string, corners: number[][], y: number) => {
    if (!plots.has(colour)) plots.set(colour, []);
    const [a, b, c, d] = corners;
    for (const [x, z] of [a, c, b, a, d, c]) plots.get(colour)!.push(x, y, z);
  };
  FIELD_ROWS.forEach(([z0, z1], r) => {
    for (const side of [-1, 1]) {
      const x = (z: number, out: number) => (side < 0 ? VILLAGE_LEFT - out : villageRight(z) + out);
      let out = 3 + scatter(r, side) * 4;
      for (let i = 0; out < FIELD_OUT; i++) {
        const w = 16 + scatter(i, r * 7 + side) * 16;
        const colour = FIELD_COLOURS[Math.floor(scatter(i * 3 + r, side + 5) * FIELD_COLOURS.length)];
        quad(colour, [[x(z0, out), z0], [x(z0, out + w), z0], [x(z1, out + w), z1], [x(z1, out), z1]], 0.06);
        // rows of rice, as thin darker lines along the plot
        for (let z = z0 + 1.2; z < z1 - 0.6; z += 1.7) {
          quad(ROW_LINES, [[x(z, out + 0.6), z], [x(z, out + w - 0.6), z],
            [x(z, out + w - 0.6), z + 0.28], [x(z, out + 0.6), z + 0.28]], 0.09);
        }
        if (scatter(i + 9, r + side * 3) > 0.55) trees.push([x(z1, out - 0.8), z1 + 0.7, 1.1 + scatter(i, r) * 0.9]);
        if (scatter(i + 4, r + side * 8) > 0.7) trees.push([x(z1, out + w * 0.4), z1 + 0.7, 0.9 + scatter(i, r + 2) * 0.8]);
        out += w + 1.3;
      }
    }
  });
  for (const [colour, points] of plots) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    geometry.computeVertexNormals();
    const material = mat(colour);
    material.side = THREE.DoubleSide;
    group.add(new THREE.Mesh(geometry, material));
  }
  const crowns = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, lite ? 1 : 2), mat('#5da24d'), trees.length);
  const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.15, 0.2, 1, 6), mat('#8a5a34'), trees.length);
  const m = new THREE.Matrix4();
  trees.forEach(([x, z, s], i) => {
    crowns.setMatrixAt(i, m.makeScale(s, s * 1.1, s).setPosition(x, 0.7 + s, z));
    trunks.setMatrixAt(i, m.makeScale(1, 1.2, 1).setPosition(x, 0.6, z));
  });
  group.add(crowns, trunks);
  return group;
}

/**
 * What makes the river look like water: sandy edges, paler shallows, a darker middle, ripples, and
 * stones and reeds along both banks. `beside(back)` is a line that far behind the near bank.
 */
function riverDetails(shore: ReturnType<typeof nearBank>, beside: (back: number) => { x: number; z: number }[]) {
  const group = new THREE.Group();
  const strip = (from: number, to: number, colour: string, y: number) =>
    flat([...beside(from), ...beside(to).reverse()], colour, y);
  const far = RIVER_WIDTH;
  group.add(
    strip(0, 1.3, '#ecd9a0', 0.08), strip(far - 1.3, far, '#ecd9a0', 0.08),
    strip(1.3, 3.6, '#7fd3ec', 0.07), strip(far - 3.6, far - 1.3, '#7fd3ec', 0.07),
    strip(7, 14.5, '#2c92cf', 0.07),
  );

  const m = new THREE.Matrix4();
  const length = landRight(0) - LAND_LEFT;
  /** `count` copies of a shape along the river, each `back` from the near bank. */
  const along = (
    geometry: THREE.BufferGeometry, colour: string, count: number, salt: number,
    back: (n: number) => number, size: (n: number) => [number, number, number], y: number,
  ) => {
    const mesh = new THREE.InstancedMesh(geometry, mat(colour), count);
    for (let i = 0; i < count; i++) {
      const x = LAND_LEFT + ((i + scatter(i, salt)) / count) * length;
      const z = bankZ(shore, x) - back(scatter(i, salt + 1));
      mesh.setMatrixAt(i, m.makeScale(...size(scatter(i, salt + 2))).setPosition(x, y, z));
    }
    group.add(mesh);
  };
  // ripples: short pale dashes on the water
  along(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), '#d8f4ff', 520, 11,
    (n) => 3 + n * (far - 6), (n) => [1.2 + n * 2.6, 1, 0.22], 0.11);
  const stone = new THREE.DodecahedronGeometry(1, 0);
  const reed = new THREE.ConeGeometry(1, 1, 5).translate(0, 0.5, 0);
  for (const [salt, at] of [[21, 0.5], [31, far - 0.5]] as const) {
    along(stone, '#b9b4a6', 130, salt, (n) => at + n * 0.6 - 0.3, (n) => [0.25 + n * 0.4, 0.2 + n * 0.3, 0.25 + n * 0.3], 0.15);
    along(reed, '#4f9a3c', 260, salt + 5, (n) => at + n * 0.8 - 0.4, (n) => [0.18 + n * 0.16, 0.7 + n * 0.8, 0.18 + n * 0.16], 0);
  }
  return group;
}

/** A strip from one side of the land to the other, cut flush with both. For the main road, which is nearly level. */
function across(path: XY[], width: number, color: string, y: number) {
  const pts = path.map(world);
  const side = (dz: number) => {
    const [first, last] = [pts[0].z + dz, pts[pts.length - 1].z + dz];
    return [{ x: LAND_LEFT, z: first }, ...pts.map((p) => ({ x: p.x, z: p.z + dz })), { x: landRight(last), z: last }];
  };
  return flat([...side(width / 2), ...side(-width / 2).reverse()], color, y);
}

function road(path: XY[], width: number, color: string, y: number) {
  const group = new THREE.Group();
  const material = mat(color);
  const pts = path.map(world);
  const strip = new THREE.Mesh(ribbon(pts.map((p) => [p.x, p.z]), -width / 2, width / 2, y), material);
  group.add(strip);
  for (const p of [pts[0], pts[pts.length - 1]]) {
    const end = new THREE.Mesh(new THREE.CircleGeometry(width / 2, 16).rotateX(-Math.PI / 2), material);
    end.position.set(p.x, y, p.z);
    group.add(end);
  }
  return group;
}

/** A soi's name painted flat along the middle of its road. */
function soiSign(name: string, path: XY[], width: number) {
  const at = soiName(name, path.map(world), width);
  const words = painted(name, at.length, at.height);
  words.geometry.rotateX(-Math.PI / 2).rotateY(at.angle);
  words.position.set(at.x, 0.2, at.z);
  return words;
}

/** Gable roof: ridge runs along x, front slope faces the camera. */
function roofGeometry(w: number, h: number, d: number) {
  const tri = new THREE.Shape([new THREE.Vector2(-d / 2, 0), new THREE.Vector2(d / 2, 0), new THREE.Vector2(0, h)]);
  return new THREE.ExtrudeGeometry(tri, { depth: w, bevelEnabled: false }).translate(0, 0, -w / 2).rotateY(Math.PI / 2);
}

function building(p: { x: number; z: number }, w: number, h: number, d: number, wall: string, roof: string, roofH: number) {
  const group = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(wall));
  body.position.y = h / 2;
  const top = new THREE.Mesh(roofGeometry(w * 1.12, roofH, d * 1.2), mat(roof));
  top.position.y = h;
  group.add(body, top);
  group.position.set(p.x, 0, p.z);
  return group;
}

const ROOFS: Record<HouseType, string> = {
  house: '#d9472f', shop: '#e98a2b', rowhouse: '#5d6d7e', clinic: '#2e9d63', salon: '#c94f9c',
};

/** All houses as two instanced meshes (walls, roofs), so phones keep up. */
function houses(list: House[]) {
  const walls = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), mat('#fdf0dc'), list.length);
  const roofs = new THREE.InstancedMesh(roofGeometry(1, 1, 1), mat('#ffffff'), list.length);
  const m = new THREE.Matrix4();
  const colour = new THREE.Color();
  list.forEach((h, i) => {
    const { x, z } = world([h.u, h.v]);
    const w = h.type === 'rowhouse' ? 1.2 : 2.2;
    walls.setMatrixAt(i, m.makeScale(w, 1.6, 1.8).setPosition(x, 0, z));
    roofs.setMatrixAt(i, m.makeScale(w * 1.12, 1.1, 2.1).setPosition(x, 1.6, z));
    roofs.setColorAt(i, colour.set(h.marks.includes('village_head') ? '#f2b705' : ROOFS[h.type]));
  });
  return [walls, roofs];
}

/** A crown standing upright, facing the camera: gold on a darker rim, with balls and jewels. */
function crownGeometry(): [THREE.BufferGeometry, string][] {
  const outline = new THREE.Shape(CROWN_POINTS.map(([x, y]) => new THREE.Vector2(x, y)));
  const flat = (depth: number) => new THREE.ExtrudeGeometry(outline, { depth, bevelEnabled: false });
  const ball = (r: number, x: number, y: number, z: number) => new THREE.SphereGeometry(r, 12, 8).translate(x, y, z);
  return [
    [flat(0.3).translate(0, 0, -0.15), CROWN_GOLD],
    // the same shape a little larger behind, so the gold does not run into a gold roof
    [flat(0.1).translate(0, -0.875, 0).scale(1.14, 1.14, 1).translate(0, 0.875, -0.26), CROWN_DARK],
    [new THREE.BoxGeometry(2.05, 0.34, 0.44).translate(0, 0.17, 0), CROWN_DARK],
    ...CROWN_TIPS.map(([x, y]): [THREE.BufferGeometry, string] => [ball(0.24, x, y + 0.12, 0), CROWN_GOLD]),
    [ball(0.22, 0, 0.62, 0.2), '#d92f2f'],
    [ball(0.15, -0.55, 0.42, 0.2), '#2f7fd6'],
    [ball(0.15, 0.55, 0.42, 0.2), '#2f7fd6'],
  ];
}

/** Over the roof: gold crown = village head, yellow star = health volunteer. */
function markers(list: House[]) {
  const group = new THREE.Group();
  const add = (h: House, geometry: THREE.BufferGeometry, colour: string, y: number) => {
    const mesh = new THREE.Mesh(geometry, mat(colour));
    const { x, z } = world([h.u, h.v]);
    mesh.position.set(x, y, z);
    group.add(mesh);
  };
  const outline = new THREE.Shape(starPoints(0.95, 0.43).map(([x, y]) => new THREE.Vector2(x, y)));
  const crownParts = crownGeometry();
  for (const [geometry] of crownParts) geometry.scale(CROWN_SCALE, CROWN_SCALE, CROWN_SCALE);
  const star = new THREE.ExtrudeGeometry(outline, { depth: 0.35, bevelEnabled: false }).translate(0, 0, -0.17);
  for (const h of list) {
    if (h.marks.includes('volunteer')) add(h, star, STAR_COLOUR, 3.8);
    if (h.marks.includes('village_head')) for (const [geometry, colour] of crownParts) add(h, geometry, colour, 5);
  }
  return group;
}

/** Banana grove or cane field: a patch of ground with rows of simple plants. */
function plantation(l: Landmark, ground: string, leaf: string, plant: THREE.BufferGeometry, gap: number) {
  const group = new THREE.Group();
  const { x, z } = world([l.u, l.v]);
  const w = (l.w ?? 100) * 0.1;
  const d = (l.h ?? 100) * 0.1;
  const patch = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), mat(ground));
  patch.position.set(x, 0.08, z);
  const cols = Math.max(1, Math.floor(w / gap));
  const rows = Math.max(1, Math.floor(d / gap));
  const plants = new THREE.InstancedMesh(plant, mat(leaf), cols * rows);
  const m = new THREE.Matrix4();
  for (let i = 0; i < cols * rows; i++) {
    plants.setMatrixAt(i, m.makeTranslation(
      x - w / 2 + ((i % cols) + 0.5) * (w / cols), 0,
      z - d / 2 + (Math.floor(i / cols) + 0.5) * (d / rows)));
  }
  group.add(patch, plants);
  return group;
}

/** From the road on the near bank to the far bank, leaning towards north as in the map. */
function bridge(start: { x: number; z: number }, endZ: number, lean: number) {
  const group = new THREE.Group();
  const length = (start.z - endZ) / Math.cos(lean);
  const deckY = 2.2;
  const box = (w: number, h: number, d: number, colour: string, x: number, y: number, z: number) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(colour));
    mesh.position.set(x, y, z);
    group.add(mesh);
    return mesh;
  };
  const ramp = 7;
  box(5, 0.7, length - ramp * 2, '#8b9099', 0, deckY, -length / 2);
  for (const [z, dir] of [[-ramp / 2, 1], [-length + ramp / 2, -1]] as const)
    box(5, 0.7, Math.hypot(ramp, deckY), '#8b9099', 0, deckY / 2, z).rotation.x = dir * Math.atan2(deckY, ramp);
  for (const x of [-2.4, 2.4]) box(0.3, 0.9, length - ramp * 2, '#c9ced6', x, deckY + 0.8, -length / 2);
  for (let d = ramp + 3; d < length - ramp; d += 10) box(1.6, deckY, 1.6, '#6f757e', 0, deckY / 2, -d);
  group.position.set(start.x, 0, start.z);
  group.rotation.y = -lean;
  return group;
}

/** Placeholder models; phase 2 replaces them. Offsets and sizes are in map pixels. */
function landmark(l: Landmark) {
  const at = (du = 0, dv = 0) => world([l.u + du, l.v + dv]);
  const group = new THREE.Group();
  if (l.type === 'school') {
    group.add(building(at(0, 20), 20, 6, 7, '#ffe0a3', '#d92f2f', 3.5));
    for (const du of [-390, -250, -110, 40]) group.add(building(at(du, 161), 6, 3.5, 10.2, '#fbe3c0', '#e0662b', 2));
    for (const du of [-330, -50]) group.add(building(at(du, 275), 11, 2.5, 5, '#eef3f8', '#2468c9', 1.2));
    const field = new THREE.Mesh(new THREE.PlaneGeometry(20, 13).rotateX(-Math.PI / 2), mat('#5fae48'));
    const f = at(-280, 10);
    field.position.set(f.x, 0.09, f.z);
    group.add(field);
  } else if (l.type === 'temple') {
    const temple = building(at(), 22, 6, 12, '#fffaf0', '#c8431f', 6);
    const spire = new THREE.Mesh(new THREE.ConeGeometry(2, 9, 8), mat('#e6b422'));
    spire.position.y = 15;
    temple.add(spire);
    group.add(temple);
  } else if (l.type === 'bank') {
    group.add(building(at(), 7, 5, 4, '#cfe8f3', '#2f9e94', 1.5));
  } else if (l.type === 'bridge') {
    group.add(bridge(world([125, 160]), world([125, 160]).z - RIVER_WIDTH, 0.42));
  } else if (l.type === 'banana') {
    const plant = new THREE.ConeGeometry(1.4, 2.6, 6).translate(0, 1.6, 0);
    group.add(plantation(l, '#7cbb52', '#4f9a2f', plant, 3.6));
  } else {
    const plant = new THREE.ConeGeometry(0.4, 2.4, 5).translate(0, 1.2, 0);
    group.add(plantation(l, '#b9c95a', '#8fae2f', plant, 1.7));
  }
  return group;
}

/** `lite`: rounder shapes are built of fewer triangles, for a phone. */
export function buildScene(source: MapData, lite = false) {
  const map = arrange(source);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#8fd3f7');
  const sun = new THREE.DirectionalLight('#fff4dc', 2.2);
  sun.position.set(60, 100, 80);
  scene.add(sun, new THREE.HemisphereLight('#e6f6ff', '#86a86a', 1.8));

  // The river and the main road run on to the cut sides of the land.
  const shore = nearBank(map.river);
  const shoreEnd = shore[shore.length - 1].z;
  const bank = [{ x: LAND_LEFT, z: shore[0].z }, ...shore, { x: landRight(shoreEnd), z: shoreEnd }];
  // A line beside the near bank, `back` behind it, from one cut side to the other.
  const beside = (back: number) => [
    { x: LAND_LEFT, z: shore[0].z - back },
    ...shore.map((p) => ({ x: p.x, z: p.z - back })),
    { x: landRight(shoreEnd - back), z: shoreEnd - back },
  ];
  scene.add(land(beside(RIVER_WIDTH + TREE_STRIP)));
  scene.add(flat([...bank, ...beside(RIVER_WIDTH).reverse()], '#3fa9e0', 0.05), riverDetails(shore, beside));

  // A thin line of small trees along the far bank.
  const crown = new THREE.SphereGeometry(1, lite ? 8 : 12, lite ? 6 : 8);
  const count = Math.floor((landRight(shoreEnd) - LAND_LEFT - 6) / 3.4);
  const rows = ['#5da24d', '#6fb556'].map((c) => new THREE.InstancedMesh(crown, mat(c), Math.ceil((count + 1) / 2)));
  const m = new THREE.Matrix4();
  for (let i = 0; i <= count; i++) {
    const r = 1.5 + (i % 3) * 0.35;
    const x = LAND_LEFT + 3 + i * 3.4;
    const z = bankZ(shore, x) - RIVER_WIDTH - TREE_STRIP / 2 - (i % 3) * 0.6;
    rows[i % 2].setMatrixAt(Math.floor(i / 2), m.makeScale(r, r, r).setPosition(x, r * 0.8, z));
  }
  scene.add(...rows, fields(lite));

  const mainPoints = map.roads.find((r) => r.name === MAIN_ROAD_NAME)!.points;
  for (const r of map.roads) {
    if (r.name !== MAIN_ROAD_NAME) {
      scene.add(road(r.points, r.width * 0.1 + 0.45, '#e9e4d3', 0.09), road(r.points, r.width * 0.1, '#8f949b', 0.12));
      if (r.name) scene.add(soiSign(r.name, aboveRoad(r.points, mainPoints), r.width * 0.1));
    } else {
      scene.add(across(r.points, r.width * 0.1, '#5c6168', 0.15));
      scene.add(across(r.points, 0.5, '#f4f1e4', 0.2));
    }
  }
  // Phase 2: the finished zones use the new models, the rest are still plain boxes.
  const styled = styledHouses(source, map);
  scene.add(...houses(map.houses.filter((h) => !styled.has(h.id))), markers(map.houses), villageModels(map, styled, arrangedPoint(source), lite));
  for (const l of map.landmarks) if (!hasModel(l)) scene.add(landmark(l));
  scene.add(villageDetail(map));
  mergeByColour(scene);
  castShadows(scene, sun);
  return scene;
}
