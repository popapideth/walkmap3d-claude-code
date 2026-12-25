import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { DESIGNS } from './village.ts';

const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });

describe('house roofs', () => {
  it('leave no wall showing through from above, on any design of house', () => {
    const down = new THREE.Vector3(0, -1, 0);
    const bad: string[] = [];
    for (const [name, design] of Object.entries(DESIGNS)) {
      const walls = design.walls.map((g) => new THREE.Mesh(g, material));
      const roof = design.roof.map((g) => new THREE.Mesh(g, material));
      const size = new THREE.Box3();
      for (const m of walls) size.expandByObject(m);
      // a fine comb across each house: a slit a few centimetres wide shows on screen as a torn roof
      for (let x = size.min.x + 0.005; x < size.max.x; x += 0.01) {
        for (const z of [-0.51, 0.02, 0.53]) {
          const ray = new THREE.Raycaster(new THREE.Vector3(x, 10, z), down);
          const [top] = ray.intersectObjects([...walls, ...roof]);
          if (top && (walls as THREE.Object3D[]).includes(top.object)) bad.push(`${name} ${x.toFixed(2)},${z}`);
        }
      }
    }
    expect(bad.slice(0, 8)).toEqual([]);
  });
});
