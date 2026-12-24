/** The banana grove: clumps of broad drooping leaves, some with a bunch of fruit. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Landmark } from '../map/types.ts';
import { paint, solid, world } from './kit.ts';

/** The grove's ground in drawn map pixels, so that no other plant is put there. */
export const groveRect = (l: Landmark) => ({
  left: l.u - (l.w ?? 100) / 2, right: l.u + (l.w ?? 100) / 2,
  top: l.v - (l.h ?? 100) / 2, bottom: l.v + (l.h ?? 100) / 2,
});

/** One half of a leaf: a flat oval, `tilt` up from level, starting `out` from the stem. */
const blade = (turn: number, out: number, y: number, tilt: number, colour: string) =>
  paint(new THREE.SphereGeometry(1, 8, 6).scale(0.6, 0.05, 0.36).rotateZ(tilt)
    .translate(out, y, 0).rotateY(turn), colour);

const stem = paint(new THREE.CylinderGeometry(0.1, 0.18, 2.1, 6).translate(0, 1.05, 0), '#9bbb4a');
const leaves = [0, 1, 2, 3, 4, 5].flatMap((i) => {
  const turn = (i / 6) * Math.PI * 2 + 0.3;
  const colour = i % 2 ? '#4f9e2f' : '#66b53c';
  const lift = i % 2 ? 0.25 : 0;
  return [blade(turn, 0.45, 2.35 + lift, 0.6, colour), blade(turn, 1.3, 2.5 + lift, -0.35, colour)];
});
const fruit = [0, 1, 2, 3].map((i) =>
  paint(new THREE.SphereGeometry(0.17 - i * 0.02, 8, 6).translate(0.28, 1.85 - i * 0.2, 0.2), '#f2c417'));

export function bananaGrove(l: Landmark) {
  const group = new THREE.Group();
  const { x, z } = world(l.u, l.v);
  const [w, d] = [(l.w ?? 100) * 0.1, (l.h ?? 100) * 0.1];
  const soil = new THREE.Mesh(
    new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2),
    new THREE.MeshLambertMaterial({ color: '#86c257' }),
  );
  soil.position.set(x, 0.08, z);
  group.add(soil);

  const [cols, rows] = [Math.floor(w / 3.6), Math.floor(d / 3.6)];
  const plants = [mergeGeometries([stem, ...leaves]), mergeGeometries([stem, ...leaves, ...fruit])];
  const spots: THREE.Matrix4[][] = [[], []];
  for (let i = 0; i < cols * rows; i++) {
    const [col, row] = [i % cols, Math.floor(i / cols)];
    const size = 0.85 + ((i * 7) % 5) * 0.07;
    const at = new THREE.Vector3(
      x - w / 2 + (col + 0.5) * (w / cols) + (row % 2 ? 0.5 : -0.5), 0,
      z - d / 2 + (row + 0.5) * (d / rows));
    spots[i % 3 === 0 ? 1 : 0].push(new THREE.Matrix4().compose(
      at, new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), (i * 2.4) % 1.2 - 0.6),
      new THREE.Vector3(size, size, size)));
  }
  spots.forEach((list, kind) => {
    const mesh = new THREE.InstancedMesh(plants[kind], solid(), list.length);
    list.forEach((m, i) => mesh.setMatrixAt(i, m));
    group.add(mesh);
  });
  return group;
}
