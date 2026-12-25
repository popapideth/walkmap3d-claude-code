import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { inTheWay, setFaded, sightTargets } from './fade.ts';

const building = (x: number, y: number, z: number) => {
  const group = new THREE.Group();
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(6, 6, 2), new THREE.MeshLambertMaterial());
  mesh.position.set(x, y, z);
  group.add(mesh);
  return group;
};
const eye = new THREE.Vector3(0, 10, 30);
const house = [new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 3, 0)];

describe('inTheWay', () => {
  it('picks the building between the camera and the chosen house, and no other', () => {
    const between = building(0, 3, 10);
    const behind = building(0, 0, -10);
    const aside = building(20, 3, 10);
    expect(inTheWay([between, behind, aside], eye, house)).toEqual([between]);
  });
});

describe('setFaded', () => {
  it('makes a building see-through and solid again', () => {
    const b = building(0, 0, 0);
    const material = (b.children[0] as THREE.Mesh).material as THREE.Material;
    setFaded(b, true);
    expect([material.transparent, material.opacity < 0.5, material.depthWrite]).toEqual([true, true, false]);
    setFaded(b, false);
    expect([material.transparent, material.opacity, material.depthWrite]).toEqual([false, 1, true]);
  });
  it('leaves flat ground such as the playing field as it is', () => {
    const b = building(0, 0, 0);
    const field = new THREE.Mesh(new THREE.BoxGeometry(20, 0.1, 13), new THREE.MeshLambertMaterial());
    b.add(field);
    setFaded(b, true);
    expect((field.material as THREE.Material).opacity).toBe(1);
  });
});

describe('sightTargets', () => {
  it('looks down to the foot of the house: a roof that hides only that still counts', () => {
    const at = sightTargets({ x: 5, z: 2, halfW: 1.2, halfD: 1, height: 3 });
    expect(at).toContainEqual(new THREE.Vector3(5, 0, 3));
    expect(at).toContainEqual(new THREE.Vector3(3.8, 3, 2));
    expect(at.length).toBe(9);
  });
});
