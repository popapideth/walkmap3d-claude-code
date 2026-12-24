/** Joins the many small flat-coloured pieces (road stretches, plots) so each colour is drawn in one go. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export function mergeByColour(scene: THREE.Scene) {
  scene.updateMatrixWorld(true);
  const groups = new Map<string, { material: THREE.MeshLambertMaterial; meshes: THREE.Mesh[] }>();
  scene.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || o instanceof THREE.InstancedMesh) return;
    const m = o.material;
    if (!(m instanceof THREE.MeshLambertMaterial) || m.map || m.vertexColors || m.transparent) return;
    const key = `${m.color.getHexString()} ${m.side}`;
    if (!groups.has(key)) groups.set(key, { material: m, meshes: [] });
    groups.get(key)!.meshes.push(o);
  });
  for (const { material, meshes } of groups.values()) {
    if (meshes.length < 2) continue;
    const parts = meshes.map((mesh) => {
      const g = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
      for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal') g.deleteAttribute(name);
      g.clearGroups();
      return g.applyMatrix4(mesh.matrixWorld);
    });
    for (const mesh of meshes) mesh.removeFromParent();
    scene.add(new THREE.Mesh(mergeGeometries(parts), material));
  }
}
