/** Small geometry kit shared by the models. Every part carries its own colour, then parts are merged. */
import * as THREE from 'three';
import { mapToWorld } from '../camera/math.ts';
import { displayPoint } from '../map/layout.ts';

export function paint(geometry: THREE.BufferGeometry, colour: string) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  g.deleteAttribute('uv');
  const c = new THREE.Color(colour);
  const count = g.attributes.position.count;
  const colours = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) colours.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  return g;
}

export const box = (w: number, h: number, d: number, colour: string, x = 0, y = 0, z = 0) =>
  paint(new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z), colour);

/** Triangle prism. Ridge along x; `turn` puts the triangle on the front instead. */
export function gable(w: number, h: number, d: number, colour: string, y: number, turn = false, x = 0, z = 0) {
  const [span, depth] = turn ? [w, d] : [d, w];
  const tri = new THREE.Shape([
    new THREE.Vector2(-span / 2, 0), new THREE.Vector2(span / 2, 0), new THREE.Vector2(0, h),
  ]);
  const g = new THREE.ExtrudeGeometry(tri, { depth, bevelEnabled: false }).translate(0, 0, -depth / 2);
  if (!turn) g.rotateY(Math.PI / 2);
  return paint(g.translate(x, y, z), colour);
}

/**
 * The two slopes of a front-facing gable in one piece, so they cannot part at the ridge.
 * `top` is the ridge, `eave` the height at half-width `half`, `thick` how deep the slab is, up and down.
 */
export function slopes(half: number, eave: number, top: number, thick: number, depth: number, colour: string, x = 0) {
  const at = (px: number, py: number) => new THREE.Vector2(px, py);
  const shape = new THREE.Shape([
    at(-half, eave), at(0, top), at(half, eave), at(half, eave - thick), at(0, top - thick), at(-half, eave - thick),
  ]);
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false }).translate(x, 0, -depth / 2);
  return paint(g, colour);
}

/** Road lettering: white with a dark edge and nothing behind it, to be laid flat on the tarmac. */
export function painted(text: string, w: number, h: number) {
  const canvas = document.createElement('canvas');
  canvas.height = 128;
  canvas.width = Math.round((128 * w) / h);
  const c = canvas.getContext('2d')!;
  c.font = `bold ${Math.round(canvas.height * 0.76)}px Kanit, Sarabun, sans-serif`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.lineJoin = 'round';
  c.lineWidth = 14;
  c.strokeStyle = '#1c2733';
  c.fillStyle = '#ffffff';
  const at = [canvas.width / 2, canvas.height * 0.56, canvas.width * 0.95] as const;
  c.strokeText(text, ...at);
  c.fillText(text, ...at);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8; // sharp although seen at a slant
  return new THREE.Mesh(
    new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false }),
  );
}

/** Roof that slopes on all four sides. */
export function hip(w: number, h: number, d: number, colour: string, y: number) {
  const [x, z, r] = [w / 2, d / 2, Math.max(0.05, (w - d) / 2)];
  const [a, b, c, e, p, q] = [[-x, 0, z], [x, 0, z], [x, 0, -z], [-x, 0, -z], [-r, h, 0], [r, h, 0]];
  const faces = [a, b, q, a, q, p, b, c, q, c, e, p, c, p, q, e, a, p];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(faces.flat(), 3));
  g.computeVertexNormals();
  return paint(g.translate(0, y, 0), colour);
}

export const GLASS = '#5fa8d8';
export const FRAME = '#ffffff';
export const WOOD = '#8a5a34';

/** A window with a white frame, on the front face at depth z. */
export const pane = (x: number, y: number, z: number, w = 0.42, h = 0.42) => [
  box(w + 0.12, h + 0.12, 0.04, FRAME, x, y - 0.06, z),
  box(w, h, 0.04, GLASS, x, y, z + 0.02),
  box(0.04, h, 0.04, FRAME, x, y, z + 0.03),
];
/** A window on a side wall. */
export const sidePane = (x: number, y: number, z = 0) => [
  box(0.04, 0.54, 0.56, FRAME, x, y - 0.06, z),
  box(0.07, 0.42, 0.44, GLASS, x, y, z),
];
export const world = (u: number, v: number) => mapToWorld(...displayPoint([u, v]));

export const solid = () => new THREE.MeshLambertMaterial({ vertexColors: true });

export function sign(text: string, w: number, h: number, back: string) {
  const canvas = document.createElement('canvas');
  canvas.height = 96;
  canvas.width = Math.round((96 * w) / h);
  const c = canvas.getContext('2d')!;
  c.fillStyle = back;
  c.fillRect(0, 0, canvas.width, canvas.height);
  c.fillStyle = '#ffffff';
  c.font = `bold ${Math.round(canvas.height * 0.7)}px Kanit, Sarabun, sans-serif`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(text, canvas.width / 2, canvas.height * 0.54, canvas.width * 0.94);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: texture }));
}
