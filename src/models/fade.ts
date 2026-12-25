/** A big building standing in front of the chosen house is seen through until the house is put away. */
import * as THREE from 'three';

/** Which of these stand on a line of sight from `eye` to one of the `targets`. */
export function inTheWay(buildings: THREE.Object3D[], eye: THREE.Vector3, targets: THREE.Vector3[]) {
  const ray = new THREE.Raycaster();
  return buildings.filter((building) => {
    building.updateWorldMatrix(true, true);
    return targets.some((target) => {
      const to = target.clone().sub(eye);
      ray.set(eye, to.clone().normalize());
      ray.far = to.length();
      return ray.intersectObject(building, true).length > 0;
    });
  });
}

/** Ground lower than this never hides a house. */
const FLAT = 0.5;

export function setFaded(building: THREE.Object3D, faded: boolean) {
  building.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    o.geometry.computeBoundingBox();
    if (o.geometry.boundingBox!.max.y < FLAT) return;
    const m = o.material as THREE.Material;
    // a sign is see-through round its letters to begin with
    m.userData.transparent ??= m.transparent;
    m.transparent = faded || m.userData.transparent;
    m.opacity = faded ? 0.25 : 1;
    m.depthWrite = !faded;
    m.needsUpdate = true;
  });
}

/** Points over a house from its foot at the front to its eaves. */
export const sightTargets = (a: { x: number; z: number; halfW: number; halfD: number; height: number }) =>
  [-a.halfW, 0, a.halfW].flatMap((dx) => [
    new THREE.Vector3(a.x + dx, 0, a.z + a.halfD),
    new THREE.Vector3(a.x + dx, a.height / 2, a.z),
    new THREE.Vector3(a.x + dx, a.height, a.z),
  ]);
