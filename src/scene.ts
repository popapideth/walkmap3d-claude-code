import * as THREE from 'three';
import { LAND_EDGE_Z, mapToWorld } from './camera/math.ts';
import { arrange } from './map/arrange.ts';
import { displayPoint } from './map/layout.ts';
import { cornerModels, inCorner } from './models/corner.ts';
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

function road(path: XY[], width: number, color: string, y: number) {
  const group = new THREE.Group();
  const material = mat(color);
  const pts = path.map(world);
  pts.forEach((p, i) => {
    const joint = new THREE.Mesh(new THREE.CircleGeometry(width / 2, 16).rotateX(-Math.PI / 2), material);
    joint.position.set(p.x, y, p.z);
    group.add(joint);
    const q = pts[i + 1];
    if (!q) return;
    const len = Math.hypot(q.x - p.x, q.z - p.z);
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(len, width).rotateX(-Math.PI / 2), material);
    strip.position.set((p.x + q.x) / 2, y, (p.z + q.z) / 2);
    strip.rotation.y = -Math.atan2(q.z - p.z, q.x - p.x);
    group.add(strip);
  });
  return group;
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

/** Gold ring = village head, yellow gem = health volunteer. Stand-ins for the real symbols. */
function markers(list: House[]) {
  const group = new THREE.Group();
  const add = (h: House, geometry: THREE.BufferGeometry, colour: string, y: number) => {
    const mesh = new THREE.Mesh(geometry, mat(colour));
    const { x, z } = world([h.u, h.v]);
    mesh.position.set(x, y, z);
    group.add(mesh);
  };
  const star = new THREE.OctahedronGeometry(0.6);
  const crown = new THREE.CylinderGeometry(0.9, 0.6, 0.7, 6, 1, true);
  for (const h of list) {
    if (h.marks.includes('volunteer')) add(h, star, '#ffd21f', 3.8);
    if (h.marks.includes('village_head')) add(h, crown, '#ffb000', 5);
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
    group.add(bridge(world([125, 160]), LAND_EDGE_Z + 6, 0.42));
  } else if (l.type === 'banana') {
    const plant = new THREE.ConeGeometry(1.4, 2.6, 6).translate(0, 1.6, 0);
    group.add(plantation(l, '#7cbb52', '#4f9a2f', plant, 3.6));
  } else {
    const plant = new THREE.ConeGeometry(0.4, 2.4, 5).translate(0, 1.2, 0);
    group.add(plantation(l, '#b9c95a', '#8fae2f', plant, 1.7));
  }
  return group;
}

export function buildScene(source: MapData) {
  const map = arrange(source);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#8fd3f7');
  const sun = new THREE.DirectionalLight('#fff4dc', 2.2);
  sun.position.set(60, 100, 80);
  scene.add(sun, new THREE.HemisphereLight('#e6f6ff', '#86a86a', 1.8));

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(50000, 3000).rotateX(-Math.PI / 2), mat('#9ed36a'));
  ground.position.z = LAND_EDGE_Z + 1500;
  scene.add(ground);

  // The river and the main road carry on past the edges of the picture.
  const extend = (line: XY[]): XY[] => [[-5000, line[0][1]], ...line, [7300, line[line.length - 1][1]]];
  const bank = extend(map.river).map(world);
  // Water fills everything up to the tree line: no empty land across the river.
  const farZ = LAND_EDGE_Z + 8;
  const farBank = [{ x: bank[bank.length - 1].x, z: farZ }, { x: bank[0].x, z: farZ }];
  scene.add(flat([...bank, ...farBank], '#3fa9e0', 0.05));

  // A thin line of small trees at the edge of the land.
  const crown = new THREE.SphereGeometry(1, 12, 8);
  const greens = [mat('#5da24d'), mat('#6fb556')];
  for (let i = 0; i < 140; i++) {
    const tree = new THREE.Mesh(crown, greens[i % 2]);
    const r = 2.5 + (i % 3) * 0.6;
    tree.position.set((i - 70) * 5.2, r * 0.8, LAND_EDGE_Z + 4 + (i % 4));
    tree.scale.setScalar(r);
    scene.add(tree);
  }

  for (const r of map.roads) {
    if (r.name !== MAIN_ROAD_NAME) scene.add(road(r.points, r.width * 0.1 + 0.45, '#e9e4d3', 0.09), road(r.points, r.width * 0.1, '#8f949b', 0.12));
    else {
      scene.add(road(extend(r.points), r.width * 0.1, '#5c6168', 0.15));
      scene.add(road(extend(r.points), 0.5, '#f4f1e4', 0.2));
    }
  }
  // Phase 2 style sample: one corner uses the new models.
  scene.add(...houses(map.houses.filter((h) => !inCorner(h))), markers(map.houses), cornerModels(map));
  for (const l of map.landmarks) if (l.type !== 'bank') scene.add(landmark(l));
  return scene;
}
