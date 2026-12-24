/** The cane field: rows of jointed stalks with long narrow leaves. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Landmark } from '../map/types.ts';
import { box, paint, solid, world } from './kit.ts';

/** A long leaf leaving the top of a stalk: it rises, then bends down. */
function leaf(turn: number, y: number, colour: string) {
  const half = (length: number, out: number, up: number, tilt: number) =>
    paint(new THREE.ConeGeometry(0.11, length, 4).scale(1, 1, 0.35)
      .rotateZ(-Math.PI / 2 + tilt).translate(out, up, 0).rotateY(turn), colour);
  return [half(0.9, 0.32, y + 0.25, 0.7), half(0.85, 0.95, y + 0.32, -0.55)];
}

function stalk(x: number, z: number, height: number, turn: number) {
  const parts = [
    paint(new THREE.CylinderGeometry(0.09, 0.11, height, 5).translate(0, height / 2, 0), '#a9bd4e'),
    // the joints
    ...[0.3, 0.55, 0.8].map((at) => box(0.23, 0.07, 0.23, '#7d8f34', 0, height * at)),
    ...[0, 1, 2, 3].flatMap((i) => leaf(turn + i * 1.7, height - 0.25 - (i % 2) * 0.35, i % 2 ? '#5d9a2c' : '#79b93a')),
  ];
  return mergeGeometries(parts).translate(x, 0, z);
}

const clump = () => mergeGeometries([
  stalk(0, 0, 2.5, 0.2), stalk(0.42, 0.3, 2.0, 1.4), stalk(-0.38, 0.22, 2.2, 2.9),
]);

export function sugarcaneField(l: Landmark) {
  const group = new THREE.Group();
  const { x, z } = world(l.u, l.v);
  const [w, d] = [(l.w ?? 100) * 0.1, (l.h ?? 100) * 0.1];
  const soil = new THREE.Mesh(
    new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2),
    new THREE.MeshLambertMaterial({ color: '#b9c96a' }),
  );
  soil.position.set(x, 0.08, z);
  group.add(soil);

  const [cols, rows] = [Math.floor(w / 1.9), Math.floor(d / 1.9)];
  const mesh = new THREE.InstancedMesh(clump(), solid(), cols * rows);
  const m = new THREE.Matrix4();
  for (let i = 0; i < cols * rows; i++) {
    const [col, row] = [i % cols, Math.floor(i / cols)];
    const size = 0.85 + ((i * 7) % 5) * 0.07;
    mesh.setMatrixAt(i, m.compose(
      new THREE.Vector3(x - w / 2 + (col + 0.5) * (w / cols), 0, z - d / 2 + (row + 0.5) * (d / rows)),
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), (i * 2.4) % 6.28),
      new THREE.Vector3(size, size, size)));
  }
  group.add(mesh);
  return group;
}
