/** On a computer the boxes over the map, and all that is in them, shrink with the screen. */
const FULL = { width: 1366, height: 720 };
/** Below this the words are hard to read. */
const LEAST = 0.72;

export const uiScale = (width: number, height: number) =>
  Math.max(LEAST, Math.min(1, width / FULL.width, height / FULL.height));

/** A tablet held upright (744x1133 to 1024x1366) or a large computer screen: the user's choice. */
export function screenKind(width: number, height: number): 'tablet' | 'wide' | '' {
  if (width > 700 && width <= 1024 && height >= 1000 && height > width) return 'tablet';
  // 850: a 1920x1080 screen less the browser's bars
  return width >= 1700 && height >= 850 ? 'wide' : '';
}

/** How much larger the house window is on an upright tablet or a large screen; ui.css says the same. */
export const windowScale = (width: number, height: number) => ({ tablet: 1.2, wide: 1.05, '': 1 })[screenKind(width, height)];
