import type { House } from '../map/types.ts';

/** screen = image * scale + (x, y) */
export type View = { scale: number; x: number; y: number };
export const MIN_SCALE = 0.15;
export const MAX_SCALE = 8;

export const toScreen = (view: View, u: number, v: number) => ({ x: u * view.scale + view.x, y: v * view.scale + view.y });
export const toImage = (view: View, sx: number, sy: number) => ({ u: (sx - view.x) / view.scale, v: (sy - view.y) / view.scale });

export function zoomAbout(view: View, factor: number, sx: number, sy: number): View {
  const scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, view.scale * factor));
  const k = scale / view.scale;
  return { scale, x: sx - (sx - view.x) * k, y: sy - (sy - view.y) * k };
}

export function hitTest(houses: House[], u: number, v: number, radius: number): string | null {
  let best: string | null = null;
  let distance = radius;
  for (const h of houses) {
    const d = Math.hypot(h.u - u, h.v - v);
    if (d <= distance) {
      best = h.id;
      distance = d;
    }
  }
  return best;
}

/** How close, in picture units, a tap has to be: fingers are wider than a mouse pointer. */
export const reach = (pointerType: string, scale: number) => (pointerType === 'mouse' ? 12 : 24) / scale;
/** A drag grabs less than a tap when zoomed far out, so looking around does not move things. */
export const grabReach = (pointerType: string, scale: number) => Math.min(reach(pointerType, scale), 20);
