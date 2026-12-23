import type { PerspectiveCamera } from 'three';
import { pose, type Params, type State } from './math.ts';

/** Copies the computed pose onto the one camera. */
export function applyPose(camera: PerspectiveCamera, s: State, p: Params, width: number, height: number) {
  const q = pose(s, p);
  camera.fov = q.fov;
  camera.aspect = width / height;
  camera.position.set(q.position.x, q.position.y, q.position.z);
  camera.rotation.set((-q.pitch * Math.PI) / 180, 0, 0);
  camera.setViewOffset(width, height, 0, q.shift * height, width, height); // also updates the projection
}
