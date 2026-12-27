import { isPhone } from './search-box.ts';

/** On a computer the boxes over the map, and all that is in them, shrink with the screen. */
const FULL = { width: 1366, height: 720 };
/** Below this the words are hard to read. */
const LEAST = 0.72;

export const uiScale = (width: number, height: number) =>
  Math.max(LEAST, Math.min(1, width / FULL.width, height / FULL.height));

/**
 * How many dots are drawn for each of the screen's. A phone's are too small to tell 1.5 from 2 by
 * much, and it has the least to draw with; a big screen has far more of them to fill than either.
 */
export const pixelRatio = (width: number, height: number, device: number) =>
  Math.min(device, isPhone(width, height) ? 1.5 : width > 1000 ? 1.25 : 2);

/** A tablet held upright (744x1133 to 1024x1366) or a large computer screen: the user's choice. */
export function screenKind(width: number, height: number): 'tablet' | 'wide' | '' {
  if (width > 700 && width <= 1024 && height >= 1000 && height > width) return 'tablet';
  // 850: a 1920x1080 screen less the browser's bars
  return width >= 1700 && height >= 850 ? 'wide' : '';
}

/** How much larger the house window is on an upright tablet or a large screen; ui.css says the same. */
export const windowScale = (width: number, height: number) => ({ tablet: 1.2, wide: 1.05, '': 1 })[screenKind(width, height)];
