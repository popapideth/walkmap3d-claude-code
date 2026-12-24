/** A flat band that follows a line on the ground through its bends without breaks. Points are [x, z]. */
import * as THREE from 'three';

type XY = [number, number];

/** Sideways direction at each point, long enough that the band keeps its width round the bend. */
function sides(points: XY[]): XY[] {
  const normals = points.slice(1).map(([x, z], i): XY => {
    const [dx, dz] = [x - points[i][0], z - points[i][1]];
    const length = Math.hypot(dx, dz) || 1;
    return [-dz / length, dx / length];
  });
  return points.map((_, i) => {
    const [a, b] = [normals[i - 1] ?? normals[i], normals[i] ?? normals[i - 1]];
    const k = Math.max(0.5, 1 + a[0] * b[0] + a[1] * b[1]);
    return [(a[0] + b[0]) / k, (a[1] + b[1]) / k];
  });
}

/**
 * The band between `from` and `to` to the right of the line (from < to), at height `y`. With a
 * `bottom` it also gets upright sides down to that height, as a kerb does.
 */
export function ribbon(points: XY[], from: number, to: number, y: number, bottom?: number) {
  const n = sides(points);
  const edge = (offset: number, height: number) =>
    points.map(([x, z], i) => [x + n[i][0] * offset, height, z + n[i][1] * offset]);
  const position: number[] = [];
  const join = (a: number[][], b: number[][]) => {
    for (let i = 1; i < a.length; i++) {
      position.push(...a[i - 1], ...b[i - 1], ...a[i], ...b[i - 1], ...b[i], ...a[i]);
    }
  };
  join(edge(from, y), edge(to, y));
  if (bottom !== undefined) {
    join(edge(from, bottom), edge(from, y));
    join(edge(to, y), edge(to, bottom));
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.computeVertexNormals();
  return geometry;
}
