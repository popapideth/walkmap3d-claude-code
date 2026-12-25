/** The finer look over the whole village: real shadows, road markings, fences and shrubs. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { fromSegment } from '../map/arrange.ts';
import { aboveRoad, soiName, underName } from '../map/soi.ts';
import { MAIN_ROAD_NAME, type MapData } from '../map/types.ts';
import { box, solid, world } from './kit.ts';
import { ribbon } from './ribbon.ts';

/** The ground the village covers, in world units: what gets shadows and pavements. */
const VILLAGE = { left: -104, right: 122, top: -84, bottom: 74 };
const inside = (x: number, z: number) =>
  x > VILLAGE.left && x < VILLAGE.right && z > VILLAGE.top && z < VILLAGE.bottom;

type Road = { main: boolean; half: number; points: [number, number][] };
type Spot = { x: number; z: number; turn: number };

/** Turns the sun's shadows on over the village. */
export function castShadows(scene: THREE.Scene, sun: THREE.DirectionalLight) {
  const centre = new THREE.Vector3((VILLAGE.left + VILLAGE.right) / 2, 0, (VILLAGE.top + VILLAGE.bottom) / 2);
  sun.position.multiplyScalar(2).add(centre); // same direction as before, far enough to see it all
  sun.target.position.copy(centre);
  scene.add(sun.target);
  sun.castShadow = true;
  // a phone has less room for a big shadow picture
  const size = typeof innerWidth === 'number' && innerWidth > 1000 ? 4096 : 2048;
  sun.shadow.mapSize.set(size, size);
  sun.shadow.radius = 2;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.05;
  // fit the sun's view round the village
  const c = sun.shadow.camera;
  c.position.copy(sun.position);
  c.lookAt(centre);
  c.updateMatrixWorld();
  const seen = new THREE.Box3();
  for (const x of [VILLAGE.left, VILLAGE.right]) {
    for (const z of [VILLAGE.top, VILLAGE.bottom]) {
      for (const y of [0, 18]) seen.expandByPoint(new THREE.Vector3(x, y, z).applyMatrix4(c.matrixWorldInverse));
    }
  }
  [c.left, c.right, c.bottom, c.top] = [seen.min.x, seen.max.x, seen.min.y, seen.max.y];
  [c.near, c.far] = [-seen.max.z - 5, -seen.min.z + 5];
  c.updateProjectionMatrix();
  scene.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || !(o.material instanceof THREE.Material || Array.isArray(o.material))) return;
    if (o.material instanceof THREE.MeshBasicMaterial) return; // signs and the round shade under plants
    o.receiveShadow = true;
    o.geometry.computeBoundingBox();
    o.castShadow = o.geometry.boundingBox!.max.y > 0.5; // flat ground casts nothing
  });
}

/** Joins roads whose ends are the very same spot, so pavements and road lines run through the corner. */
function joinRoads(roads: Road[]) {
  const lines = [...roads];
  const ends = (r: Road) => [r.points[0], r.points[r.points.length - 1]];
  const same = ([x, z]: [number, number], [u, v]: [number, number]) => Math.hypot(x - u, z - v) < 0.05;
  for (let i = 0; i < lines.length; i++) {
    for (const end of ends(lines[i])) {
      const others = lines.filter((r, j) => j !== i && ends(r).some((p) => same(p, end)));
      if (lines[i].main || others.length !== 1 || others[0].main) continue;
      const a = lines[i].points;
      const b = others[0].points;
      const first = same(a[0], end) ? [...a].reverse() : a;
      const second = same(b[0], end) ? b : [...b].reverse();
      lines[i] = { ...lines[i], points: [...first, ...second.slice(1)] };
      lines.splice(lines.indexOf(others[0]), 1);
      i = -1; // start again: the joined line may carry on into another
      break;
    }
  }
  return lines;
}

/**
 * Whether a spot is on one of these roads (with `room` to spare, at most 1). It is asked tens of
 * thousands of times, so each stretch keeps the box outside which it cannot be.
 */
function roadTest(roads: Road[]) {
  const stretches = roads.flatMap((r) => r.points.slice(1).map((b, i) => {
    const a = r.points[i];
    const reach = r.half + 1;
    return { a, b, half: r.half,
      left: Math.min(a[0], b[0]) - reach, right: Math.max(a[0], b[0]) + reach,
      top: Math.min(a[1], b[1]) - reach, bottom: Math.max(a[1], b[1]) + reach };
  }));
  return (x: number, z: number, room: number) => stretches.some((s) =>
    x > s.left && x < s.right && z > s.top && z < s.bottom && fromSegment([x, z], s.a, s.b).d < s.half + room);
}

/**
 * Zebra crossings, only where side roads come to the main road from both sides: one pair of
 * stripes across the main road, and one across each of those side roads.
 */
function crossings(roads: Road[]) {
  const main = roads.find((r) => r.main)!;
  /** The main road's z at `x`: it is very nearly level. */
  const mainZ = (x: number) => {
    const i = Math.min(main.points.length - 1, Math.max(1, main.points.findIndex(([end]) => end >= x)));
    const [[x0, z0], [x1, z1]] = [main.points[i - 1], main.points[i]];
    return z0 + ((z1 - z0) * (x - x0)) / (x1 - x0);
  };
  /** A side road leaving the main road at `x`, towards `dir` (unit, in x and z). */
  type Arm = { x: number; half: number; dir: [number, number] };
  const arms: Arm[] = [];
  const add = (half: number, at: [number, number], next: [number, number]) => {
    const length = Math.hypot(next[0] - at[0], next[1] - at[1]);
    arms.push({ x: at[0], half, dir: [(next[0] - at[0]) / length, (next[1] - at[1]) / length] });
  };
  for (const road of roads.filter((r) => !r.main)) {
    const p = road.points;
    // ends that stop at the main road
    for (const [end, before] of [[0, 1], [p.length - 1, p.length - 2]]) {
      if (Math.abs(p[end][1] - mainZ(p[end][0])) < main.half + 0.5) add(road.half, p[end], p[before]);
    }
    // and places where the road runs straight across it
    for (let i = 1; i < p.length; i++) {
      const [a, b] = [p[i - 1], p[i]];
      const [da, db] = [a[1] - mainZ(a[0]), b[1] - mainZ(b[0])];
      if (da * db >= 0 || i === 1 && Math.abs(da) < main.half + 0.5 || i === p.length - 1 && Math.abs(db) < main.half + 0.5)
        continue;
      const t = da / (da - db);
      const at: [number, number] = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      add(road.half, at, a);
      add(road.half, at, b);
    }
  }
  arms.sort((a, b) => a.x - b.x);
  const groups: Arm[][] = [];
  for (const arm of arms) {
    const group = groups[groups.length - 1];
    if (group && arm.x - group[group.length - 1].x < 6) group.push(arm);
    else groups.push([arm]);
  }
  const stripes: Spot[] = [];
  /** Stripes across a road of half width `half`, centred on [x, z], the road running along [dx, dz]. */
  const zebra = (x: number, z: number, [dx, dz]: [number, number], half: number) => {
    for (let side = -half + 0.35; side < half - 0.2; side += 0.55)
      stripes.push({ x: x - dz * side, z: z + dx * side, turn: -Math.atan2(dz, dx) });
  };
  for (const group of groups) {
    if (!group.some((a) => a.dir[1] < 0) || !group.some((a) => a.dir[1] > 0)) continue;
    const [first, last] = [group[0], group[group.length - 1]];
    for (const x of [first.x - first.half - 1.3, last.x + last.half + 1.3]) zebra(x, mainZ(x), [1, 0], main.half);
    for (const arm of group) {
      const s = (main.half + 1.3) / Math.abs(arm.dir[1]);
      zebra(arm.x + arm.dir[0] * s, mainZ(arm.x) + arm.dir[1] * s, arm.dir, arm.half);
    }
  }
  return stripes;
}

export function villageDetail(map: MapData) {
  const drawn: Road[] = map.roads.map((r) => {
    const main = r.name === MAIN_ROAD_NAME;
    const points = r.points.map((p) => { const { x, z } = world(...p); return [x, z] as [number, number]; });
    // the main road is drawn on past the village (scene.ts), so its lines go with it
    if (main) points.unshift([-300, points[0][1]]), points.push([300, points[points.length - 1][1]]);
    return { main, half: (r.width * 0.1) / 2 + (main ? 0 : 0.22), points }; // side roads have a pale edge
  });
  const roads = joinRoads(drawn);
  // the centre line stops where a soi's name is painted
  const mainPoints = map.roads.find((r) => r.name === MAIN_ROAD_NAME)!.points;
  const names = map.roads.flatMap((r) => r.name && r.name !== MAIN_ROAD_NAME
    ? [soiName(r.name, aboveRoad(r.points, mainPoints).map((p) => world(...p)), r.width * 0.1)] : []);
  const homes = map.houses.map((h) => ({ ...h, ...world(h.u, h.v) }));
  const onRoad = roadTest(roads);
  const kerbs: THREE.BufferGeometry[] = [];
  const dashes: Spot[] = [];
  const stripes: Spot[] = [];
  for (const road of roads) {
    const blocked = roadTest(roads.filter((o) => o !== road));
    // how far along the road each of its points is
    const along = [0];
    for (let i = 1; i < road.points.length; i++) {
      const [[ax, az], [bx, bz]] = [road.points[i - 1], road.points[i]];
      along.push(along[i - 1] + Math.hypot(bx - ax, bz - az));
    }
    const total = along[along.length - 1];
    /** The spot `s` along the road and `side` to the right of its middle. */
    const at = (s: number, side: number) => {
      let i = 1;
      while (i < along.length - 1 && along[i] < s) i++;
      const [[ax, az], [bx, bz]] = [road.points[i - 1], road.points[i]];
      const length = along[i] - along[i - 1];
      const [dx, dz] = [(bx - ax) / length, (bz - az) / length];
      const t = s - along[i - 1];
      return { x: ax + dx * t - dz * side, z: az + dz * t + dx * side, turn: -Math.atan2(dz, dx) };
    };
    // pavements with a raised kerb down both sides, broken where another road comes in
    // its own road counts too, so the inside of a tight corner stays off the tarmac
    const open = (p: { x: number; z: number }) => inside(p.x, p.z) && !onRoad(p.x, p.z, 0.1);
    for (const side of [-1, 1]) {
      const spot = (s: number) => at(s, side * (road.half + 0.24));
      /** Where the kerb starts or stops between an open place and a closed one, found closely. */
      const edge = (from: number, to: number) => {
        for (let i = 0; i < 6; i++) {
          const mid = (from + to) / 2;
          if (open(spot(mid))) from = mid;
          else to = mid;
        }
        return spot(from);
      };
      let run: [number, number][] = [];
      let last: number | null = null; // the step before, if the kerb was there
      let gap: number | null = null; // the step before, if it was not
      const add = (p: { x: number; z: number }) => run.push([p.x, p.z]);
      const close = () => {
        if (run.length > 1) kerbs.push(ribbon(run, -0.25, 0.25, 0.14, 0));
        run = [];
      };
      for (let step = 0; step < total + 0.4; step += 0.4) {
        const s = Math.min(step, total);
        if (open(spot(s))) {
          if (gap !== null) add(edge(s, gap));
          add(spot(s));
          [last, gap] = [s, null];
        } else {
          if (last !== null) add(edge(last, s));
          close();
          [last, gap] = [null, s];
        }
      }
      close();
    }
    // a road that stops on the grass gets its pavement carried round the end
    for (const [end, before] of [[0, 1], [road.points.length - 1, road.points.length - 2]]) {
      const [[x, z], [px, pz]] = [road.points[end], road.points[before]];
      if (roads.some((o) => o !== road && o.points.some((b, i) =>
        i > 0 && fromSegment([x, z], o.points[i - 1], b).d < o.half + 0.6))) continue;
      const length = Math.hypot(x - px, z - pz);
      const [dx, dz] = [(x - px) / length, (z - pz) / length];
      const r = road.half + 0.24;
      const round = Array.from({ length: 13 }, (_, i): [number, number] => {
        const [c, o] = [Math.cos((Math.PI * i) / 12), Math.sin((Math.PI * i) / 12)];
        return [x + (-dz * c + dx * o) * r, z + (dx * c + dz * o) * r];
      });
      if (inside(x, z)) kerbs.push(ribbon(round, -0.25, 0.25, 0.14, 0));
    }
    // broken lines: the middle of a side road, the two lanes of the main road
    for (let s = 1.2; s < total; s += 2.6) {
      for (const side of road.main ? [-road.half / 2, road.half / 2] : [0]) {
        const p = at(s, side);
        if (!blocked(p.x, p.z, 1.4) && !names.some((n) => underName(p, n))) dashes.push(p);
      }
    }
  }
  stripes.push(...crossings(roads).filter((p) => inside(p.x, p.z)));

  const pickets: Spot[] = [];
  const rails: Spot[] = [];
  const paths: Spot[] = [];
  const shrubs: Spot[] = [];
  for (const h of homes) {
    if (h.type !== 'house' || !inside(h.x, h.z)) continue;
    // no yard where houses stand close together: the user's choice
    if (homes.some((o) => o.id !== h.id && Math.abs(o.x - h.x) < 3.8 && Math.abs(o.z - h.z) < 6.5)) continue;
    /** Free for a fence: not on a road. */
    const free = (x: number, z: number) => !onRoad(x, z, 0.65);
    const [w, back, front] = [1.65, -0.9, 1.9];
    const run = (x0: number, z0: number, x1: number, z1: number) => {
      const n = Math.round(Math.hypot(x1 - x0, z1 - z0) / 0.36);
      const turn = x0 === x1 ? Math.PI / 2 : 0;
      for (let i = 0; i <= n; i++) {
        const [x, z] = [x0 + ((x1 - x0) * i) / n, z0 + ((z1 - z0) * i) / n];
        // the gate, in front of the door
        if (z0 === front && z1 === front && Math.abs(x) < 0.5) continue;
        if (!free(h.x + x, h.z + z)) continue;
        pickets.push({ x: h.x + x, z: h.z + z, turn });
        rails.push({ x: h.x + x, z: h.z + z, turn });
      }
    };
    run(-w, back, -w, front);
    run(w, back, w, front);
    run(-w, front, w, front);
    for (let z = 1.1; z < front + 0.1; z += 0.4) if (free(h.x, h.z + z)) paths.push({ x: h.x, z: h.z + z, turn: 0 });
    for (const x of [-1.3, 1.3]) if (free(h.x + x, h.z + 0.8)) shrubs.push({ x: h.x + x, z: h.z + 0.8, turn: x });
  }
  // a clipped hedge along the front of the school's main building, open at the stairs
  const school = map.landmarks.find((l) => l.type === 'school');
  if (school) {
    for (let du = -105; du <= 105; du += 7) {
      if (Math.abs(du) > 24) shrubs.push({ ...world(school.u + du, school.v + 52), turn: du });
    }
  }

  const group = new THREE.Group();
  const scatter = (geometry: THREE.BufferGeometry, spots: Spot[], y: number) => {
    const mesh = new THREE.InstancedMesh(geometry, solid(), spots.length);
    const dummy = new THREE.Object3D();
    spots.forEach((p, i) => {
      dummy.position.set(p.x, y, p.z);
      dummy.rotation.y = p.turn;
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    group.add(mesh);
  };
  group.add(new THREE.Mesh(mergeGeometries(kerbs), new THREE.MeshLambertMaterial({ color: '#d9d3c4' })));
  scatter(box(1.2, 0.02, 0.16, '#ffffff'), dashes, 0.2);
  scatter(box(1.3, 0.02, 0.3, '#ffffff'), stripes, 0.21);
  scatter(box(0.12, 0.55, 0.08, '#ffffff'), pickets, 0);
  scatter(box(0.37, 0.08, 0.04, '#f1ede2'), rails, 0.3);
  scatter(box(0.55, 0.06, 0.38, '#e3d6bb'), paths, 0.02);
  scatter(mergeGeometries([
    box(0.55, 0.38, 0.45, '#4e9a34'), box(0.36, 0.14, 0.3, '#66b243', 0, 0.38),
  ]), shrubs, 0);
  return group;
}
