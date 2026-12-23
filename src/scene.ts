import * as THREE from 'three';
import { FIELD, HOUSES, MAIN_ROAD, RIVERBANK, ROADS, SCHOOL, SCHOOL_HALLS, SCHOOL_WINGS, TEMPLE, at, size } from './demo-scene.ts';

const mat = (color: string) => new THREE.MeshLambertMaterial({ color });

/** Flat shape on the ground. Layers sit at slightly different heights so they never flicker. */
function flat(points: { x: number; z: number }[], color: string, y: number) {
  const shape = new THREE.Shape(points.map((p) => new THREE.Vector2(p.x, -p.z)));
  const mesh = new THREE.Mesh(new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2), mat(color));
  mesh.position.y = y;
  return mesh;
}

function road(path: [number, number][], width: number, color: string, y: number) {
  const group = new THREE.Group();
  const material = mat(color);
  const pts = path.map(at);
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

export function buildScene() {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#8fd3f7');
  const sun = new THREE.DirectionalLight('#fff4dc', 2.2);
  sun.position.set(60, 100, 80);
  scene.add(sun, new THREE.HemisphereLight('#e6f6ff', '#86a86a', 1.8));

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(50000, 50000).rotateX(-Math.PI / 2), mat('#9ed36a'));
  scene.add(ground);

  const bank = RIVERBANK.map(at);
  const farBank = [...bank].reverse().map((p) => ({ x: p.x, z: p.z - 110 }));
  scene.add(flat([...bank, ...farBank], '#3fa9e0', 0.05));

  // Low hills on the far bank so the land does not run empty to the horizon.
  const hill = new THREE.SphereGeometry(1, 32, 16);
  const greens = [mat('#6fb556'), mat('#5da24d'), mat('#80c062')];
  for (let i = 0; i < 27; i++) {
    const mesh = new THREE.Mesh(hill, greens[i % 3]);
    const row = i % 3;
    mesh.position.set((i - 13) * 55, 0, -270 - row * 90);
    mesh.scale.set(75 + row * 20, 16 + row * 14 + (i % 5) * 3, 45);
    scene.add(mesh);
  }

  for (const path of ROADS) scene.add(road(path, size(18), '#b9b19a', 0.1));
  scene.add(road(MAIN_ROAD, size(75), '#5c6168', 0.15));
  scene.add(road(MAIN_ROAD, size(6), '#f4f1e4', 0.2));

  const roofs = ['#d9472f', '#e98a2b', '#2f78c9', '#c94f7c', '#5d6d7e'];
  HOUSES.forEach((h, i) => scene.add(building(at(h), 4.2, 2.6, 3.6, '#fdf0dc', roofs[i % roofs.length], 1.8)));

  const field = new THREE.Mesh(new THREE.PlaneGeometry(size(150), size(105)).rotateX(-Math.PI / 2), mat('#5fae48'));
  const f = at(FIELD);
  field.position.set(f.x, 0.1, f.z);
  scene.add(field);
  scene.add(building(at(SCHOOL), size(240), 7, size(90), '#ffe0a3', '#d92f2f', 4));
  for (const w of SCHOOL_WINGS) scene.add(building(at(w), size(78), 4, size(165), '#fbe3c0', '#e0662b', 2.5));
  for (const h of SCHOOL_HALLS) scene.add(building(at(h), size(125), 3, size(58), '#eef3f8', '#2468c9', 1.5));

  const temple = building(at(TEMPLE), size(230), 6, size(130), '#fffaf0', '#c8431f', 6);
  const spire = new THREE.Mesh(new THREE.ConeGeometry(2, 9, 8), mat('#e6b422'));
  spire.position.y = 15;
  temple.add(spire);
  scene.add(temple);
  return scene;
}
