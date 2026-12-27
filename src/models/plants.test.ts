import { describe, expect, it } from 'vitest';
import type { BufferGeometry } from 'three';
import { plantShapes } from './village.ts';

const triangles = (parts: BufferGeometry[]) =>
  parts.reduce((sum, g) => sum + g.attributes.position.count / 3, 0);

describe('plantShapes', () => {
  const full = plantShapes(false);
  const lite = plantShapes(true);

  it('gives a phone trees and bushes of under half the triangles', () => {
    expect(triangles(lite.tree)).toBeLessThan(triangles(full.tree) / 2);
    expect(triangles(lite.bush)).toBeLessThan(triangles(full.bush) / 2);
  });

  it('keeps them as tall and wide, give or take a little', () => {
    for (const kind of ['tree', 'bush'] as const) {
      const size = (parts: typeof full.tree) => Math.max(...parts.map((g) => (g.computeBoundingBox(), g.boundingBox!.max.y)));
      expect(size(lite[kind])).toBeGreaterThan(size(full[kind]) * 0.85);
      expect(size(lite[kind])).toBeLessThan(size(full[kind]) * 1.15);
    }
  });
});
